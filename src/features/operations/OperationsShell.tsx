import {
  History,
  Image,
  LayoutDashboard,
  Video,
  WalletCards,
  WandSparkles,
  Workflow,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { businessRequest } from '../business/businessApi';
import type { BusinessSkillRun } from '../business/businessTypes';

export type OperationsRouteView = 'home' | 'skills' | 'history';

interface OperationsShellProps {
  activeView: OperationsRouteView;
  projectName?: string;
  onNavigate: (view: OperationsRouteView) => void;
  onOpenImage: () => void;
  onOpenVideo: () => void;
  onOpenCanvas: () => void;
  onOpenAccount: () => void;
}

function statusLabel(status: BusinessSkillRun['status']) {
  if (status === 'succeeded') return '已完成';
  if (status === 'partially_succeeded') return '部分完成';
  if (status === 'failed') return '失败';
  if (status === 'cancelled') return '已取消';
  if (status === 'expired') return '已过期';
  if (status === 'quoted') return '待确认';
  return '执行中';
}

export function OperationsShell({
  activeView,
  projectName,
  onNavigate,
  onOpenImage,
  onOpenVideo,
  onOpenCanvas,
  onOpenAccount,
}: OperationsShellProps) {
  const [runs, setRuns] = useState<BusinessSkillRun[]>([]);
  const [historyError, setHistoryError] = useState('');

  useEffect(() => {
    if (activeView !== 'history') return;
    void businessRequest<{ runs: BusinessSkillRun[] }>('/api/ai/skill-runs')
      .then((result) => {
        setRuns(result.runs);
        setHistoryError('');
      })
      .catch((error) => setHistoryError(error instanceof Error ? error.message : '任务历史加载失败。'));
  }, [activeView]);

  const navigation = [
    { id: 'home' as const, label: '总览', icon: LayoutDashboard },
    { id: 'skills' as const, label: 'Skill', icon: WandSparkles },
    { id: 'history' as const, label: '任务历史', icon: History },
  ];

  return (
    <main className="operations-shell">
      <aside className="operations-shell__sidebar">
        <div className="operations-shell__brand"><Workflow aria-hidden="true" /><strong>运营工作台</strong></div>
        <nav aria-label="运营工作台导航">
          {navigation.map((item) => {
            const Icon = item.icon;
            return <button type="button" className={activeView === item.id ? 'is-active' : ''} key={item.id} onClick={() => onNavigate(item.id)}><Icon aria-hidden="true" />{item.label}</button>;
          })}
        </nav>
        <div className="operations-shell__sidebar-footer">
          <button type="button" onClick={onOpenCanvas}><Workflow aria-hidden="true" />自由画布</button>
          <button type="button" onClick={onOpenAccount}><WalletCards aria-hidden="true" />账户与积分</button>
        </div>
      </aside>

      <section className="operations-shell__workspace">
        <header className="operations-shell__header">
          <div><small>{projectName ?? '当前项目'}</small><h1>{activeView === 'home' ? '运营总览' : activeView === 'skills' ? 'Skill 工作区' : '任务历史'}</h1></div>
        </header>

        {activeView === 'home' ? (
          <div className="operations-shell__launchers">
            <button type="button" onClick={onOpenImage}><Image aria-hidden="true" /><span><strong>生图运营</strong><small>商品图、详情页与图片编辑</small></span></button>
            <button type="button" onClick={onOpenVideo}><Video aria-hidden="true" /><span><strong>视频运营</strong><small>视频方案、分镜与批量生成</small></span></button>
          </div>
        ) : null}

        {activeView === 'skills' ? (
          <div className="operations-shell__skill-list">
            <button type="button" onClick={onOpenImage}><Image aria-hidden="true" /><span><strong>图片运营 Skill</strong><small>进入图片工作台选择并执行已发布 Skill</small></span></button>
            <button type="button" onClick={onOpenVideo}><Video aria-hidden="true" /><span><strong>视频运营 Skill</strong><small>进入视频工作台选择并执行已发布 Skill</small></span></button>
          </div>
        ) : null}

        {activeView === 'history' ? (
          <div className="operations-shell__history">
            {historyError ? <p className="business-error" role="alert">{historyError}</p> : null}
            <div className="operations-shell__history-head"><span>任务</span><span>状态</span><span>报价</span><span>实扣</span><span>退款</span><span>时间</span></div>
            {runs.map((run) => (
              <div className="operations-shell__history-row" key={run.id}>
                <strong>{run.reference_key}</strong>
                <span data-status={run.status}>{statusLabel(run.status)}</span>
                <span>{run.quoted_points}</span>
                <span>{run.charged_points}</span>
                <span>{run.refunded_points}</span>
                <time>{new Date(run.created_at ?? run.expires_at).toLocaleString('zh-CN')}</time>
              </div>
            ))}
            {!runs.length && !historyError ? <p className="operations-shell__empty">暂无运营任务</p> : null}
          </div>
        ) : null}
      </section>
    </main>
  );
}
