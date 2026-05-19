import { useMemo, useRef, useState } from 'react';
import { isProviderRunnable, useApiStore } from '../store/apiStore';
import { useToastStore } from '../store/toastStore';
import { useWorkflowStore } from '../store/workflowStore';
import type { QueueMode, QueueProgress, ShotRecord } from '../types';
import { createRunLog, polishShotWithLLM, splitShotsWithLLM } from '../services/workflowRunner';

export type RunScope = 'all' | 'selected' | 'failed';

function sleep(ms: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function clampInt(value: number, min: number, max: number) {
  if (Number.isNaN(value)) {
    return min;
  }
  return Math.min(Math.max(Math.round(value), min), max);
}

export function getQueueProgress(shots: ShotRecord[]): QueueProgress {
  const total = shots.length;
  const completed = shots.filter((shot) => shot.status === 'done').length;
  const failed = shots.filter((shot) => shot.status === 'failed').length;
  const running = shots.filter((shot) => shot.status === 'splitting' || shot.status === 'polishing').length;
  const finished = completed + failed;

  return {
    total,
    completed,
    failed,
    running,
    percent: total > 0 ? Math.round((finished / total) * 100) : 0,
  };
}

function getRunnableShots(scope: RunScope, freshShots: ShotRecord[]) {
  const state = useWorkflowStore.getState();

  if (scope === 'all') {
    return freshShots;
  }

  if (scope === 'selected') {
    const selected = new Set(state.selectedShotIds);
    return state.shots.filter((shot) => selected.has(shot.id));
  }

  return state.shots.filter((shot) => shot.status === 'failed');
}

export function useTaskQueue() {
  const providers = useApiStore((state) => state.providers);
  const activeProviderId = useApiStore((state) => state.activeProviderId);
  const director = useWorkflowStore((state) => state.director);
  const modelCall = useWorkflowStore((state) => state.modelCall);
  const shots = useWorkflowStore((state) => state.shots);
  const setShots = useWorkflowStore((state) => state.setShots);
  const updateShot = useWorkflowStore((state) => state.updateShot);
  const addLog = useWorkflowStore((state) => state.addLog);
  const setNodeStatus = useWorkflowStore((state) => state.setNodeStatus);
  const pushToast = useToastStore((state) => state.pushToast);
  const [mode, setMode] = useState<QueueMode>('idle');
  const modeRef = useRef<QueueMode>('idle');

  const progress = useMemo(() => getQueueProgress(shots), [shots]);

  function setQueueMode(nextMode: QueueMode) {
    modeRef.current = nextMode;
    setMode(nextMode);
  }

  async function waitWhilePaused() {
    while (modeRef.current === 'paused') {
      await sleep(180);
    }
  }

  function isStopped() {
    return modeRef.current === 'stopped';
  }

  function markInitialNodeState(apiReady: boolean, hasScript: boolean) {
    setNodeStatus('api', apiReady ? 'success' : 'failed');
    setNodeStatus('script', hasScript ? 'success' : 'failed');
    setNodeStatus('split', 'idle');
    setNodeStatus('polish', 'idle');
    setNodeStatus('output', 'idle');
  }

  async function start(scope: RunScope = 'all') {
    if (modeRef.current === 'running' || modeRef.current === 'paused') {
      return;
    }

    const provider = providers.find((item) => item.id === activeProviderId) ?? providers[0];
    const hasScript = Boolean(director.projectBrief.trim() && director.visualGoal.trim());
    markInitialNodeState(provider?.status === 'success', hasScript);

    if (!isProviderRunnable(provider)) {
      pushToast({
        tone: 'error',
        title: 'API 未连接',
        detail: '请先在 API 设置里填写 Key，并完成连接测试。',
      });
      return;
    }

    if (!hasScript) {
      pushToast({
        tone: 'error',
        title: '脚本信息不足',
        detail: '请先填写项目说明和分镜目标。',
      });
      return;
    }

    setQueueMode('running');
    setNodeStatus('split', scope === 'all' ? 'running' : useWorkflowStore.getState().shots.length ? 'success' : 'running');

    let runShots = getRunnableShots(scope, useWorkflowStore.getState().shots);
    if (scope === 'all') {
      const splitStartedAt = new Date().toISOString();
      addLog(createRunLog(provider, {
        nodeId: 'split',
        status: 'started',
        message: '开始拆分镜头',
        startedAt: splitStartedAt,
      }));

      const splitStartTime = performance.now();
      const splitResult = await splitShotsWithLLM(provider, director);
      const splitDuration = Math.round(performance.now() - splitStartTime);

      if (modeRef.current === 'stopped') {
        setNodeStatus('split', 'failed');
        setQueueMode('stopped');
        return;
      }

      if (!splitResult.ok) {
        setNodeStatus('split', 'failed');
        setQueueMode('completed');
        addLog(createRunLog(provider, {
          nodeId: 'split',
          status: 'failed',
          message: '镜头拆分失败',
          startedAt: splitStartedAt,
          endedAt: new Date().toISOString(),
          durationMs: splitDuration,
          error: splitResult.error,
        }));
        pushToast({ tone: 'error', title: '镜头拆分失败', detail: splitResult.error });
        return;
      }

      const nextShots = splitResult.shots.map((shot) => ({ ...shot, status: 'pending' as const }));
      setShots(nextShots);
      runShots = nextShots;
      setNodeStatus('split', 'success');
      addLog(createRunLog(provider, {
        nodeId: 'split',
        status: 'success',
        message: `已生成 ${nextShots.length} 个镜头`,
        startedAt: splitStartedAt,
        endedAt: new Date().toISOString(),
        durationMs: splitDuration,
      }));
    }

    if (runShots.length === 0) {
      setQueueMode('completed');
      pushToast({
        tone: 'error',
        title: '没有可运行的镜头',
        detail: scope === 'selected' ? '请先选择镜头。' : '请先运行完整流程生成镜头。',
      });
      return;
    }

    setNodeStatus('polish', 'running');
    pushToast({
      tone: 'info',
      title: '导演工作流开始运行',
      detail: `本次处理 ${runShots.length} 个镜头。`,
    });

    const concurrency = clampInt(modelCall.concurrency, 1, 4);
    let nextIndex = 0;

    async function worker() {
      while (nextIndex < runShots.length) {
        if (isStopped()) {
          return;
        }

        await waitWhilePaused();

        if (isStopped()) {
          return;
        }

        const shot = runShots[nextIndex];
        nextIndex += 1;
        const startedAt = new Date().toISOString();
        const startedMs = performance.now();

        updateShot(shot.id, { status: 'polishing', error: undefined });
        addLog(createRunLog(provider, {
          nodeId: 'polish',
          shotId: shot.id,
          status: 'started',
          message: `开始润色 ${shot.title}`,
          startedAt,
        }));

        const result = await polishShotWithLLM(provider, director, shot);
        const durationMs = Math.round(performance.now() - startedMs);

        if (result.ok) {
          updateShot(shot.id, { status: 'done', polishedPrompt: result.prompt, error: undefined });
          addLog(createRunLog(provider, {
            nodeId: 'polish',
            shotId: shot.id,
            status: 'success',
            message: `${shot.title} 润色完成`,
            startedAt,
            endedAt: new Date().toISOString(),
            durationMs,
          }));
        } else {
          updateShot(shot.id, { status: 'failed', error: result.error });
          addLog(createRunLog(provider, {
            nodeId: 'polish',
            shotId: shot.id,
            status: 'failed',
            message: `${shot.title} 润色失败`,
            startedAt,
            endedAt: new Date().toISOString(),
            durationMs,
            error: result.error,
          }));
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, runShots.length) }, () => worker()));

    const finalShots = useWorkflowStore.getState().shots;
    const hasFailure = finalShots.some((shot) => shot.status === 'failed');
    const hasOutput = finalShots.some((shot) => shot.polishedPrompt);

    if (modeRef.current === 'stopped') {
      setNodeStatus('polish', 'failed');
      setNodeStatus('output', hasOutput ? 'success' : 'failed');
      setQueueMode('stopped');
      pushToast({ tone: 'error', title: '工作流已停止' });
      return;
    }

    setNodeStatus('polish', hasFailure ? 'failed' : 'success');
    setNodeStatus('output', hasOutput ? 'success' : 'idle');
    setQueueMode('completed');
    pushToast({
      tone: hasFailure ? 'error' : 'success',
      title: hasFailure ? '运行完成，但存在失败镜头' : '运行完成',
      detail: `完成 ${finalShots.filter((shot) => shot.status === 'done').length} 个，失败 ${
        finalShots.filter((shot) => shot.status === 'failed').length
      } 个。`,
    });
  }

  function pause() {
    if (modeRef.current === 'running') {
      setQueueMode('paused');
      pushToast({ tone: 'info', title: '工作流已暂停' });
    }
  }

  function resume() {
    if (modeRef.current === 'paused') {
      setQueueMode('running');
      pushToast({ tone: 'info', title: '工作流继续运行' });
    }
  }

  function stop() {
    if (modeRef.current === 'running' || modeRef.current === 'paused') {
      setQueueMode('stopped');
      setNodeStatus('polish', 'failed');
    }
  }

  return {
    mode,
    progress,
    start,
    pause,
    resume,
    stop,
  };
}
