import { useRef, useState } from 'react';
import {
  downloadText,
  openPrintableSheet,
  promptBundleMarkdown,
  promptForShot,
  storyboardSheetHTML,
} from '../../lib/exporters';
import { TARGET_MODELS, type TargetModel } from '../../lib/prompt';
import { useStore } from '../../state/store';

export function ExportDialog() {
  const shots = useStore((s) => s.shots);
  const scene = useStore((s) => s.scene);
  const setExportOpen = useStore((s) => s.setExportOpen);
  const serialize = useStore((s) => s.serialize);
  const loadProject = useStore((s) => s.loadProject);
  const [model, setModel] = useState<TargetModel>(scene.targetModel);
  const [copied, setCopied] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1400);
    } catch {
      // clipboard denied — selection fallback omitted intentionally
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => setExportOpen(false)}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
        style={{ position: 'relative' }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          className="modal-close"
          autoFocus
          onClick={() => setExportOpen(false)}
          aria-label="关闭"
        >
          ✕
        </button>
        <h2 id="export-title">
          导出 <b>{shots.length}</b> 个镜头
        </h2>

        <div className="export-section">
          <h3>AI 提示词</h3>
          <div className="field-row" style={{ marginBottom: 10 }}>
            {TARGET_MODELS.map((m) => (
              <button
                key={m.id}
                className={`chip ${model === m.id ? 'active' : ''}`}
                onClick={() => setModel(m.id)}
              >
                {m.name}
              </button>
            ))}
            <button
              className="btn"
              style={{ marginLeft: 'auto' }}
              onClick={() => copy('all', promptBundleMarkdown(shots, scene, model))}
            >
              {copied === 'all' ? '✓ 已复制' : '复制全部'}
            </button>
            <button
              className="btn"
              onClick={() =>
                downloadText(
                  `shotblock-prompts-${model}.md`,
                  promptBundleMarkdown(shots, scene, model),
                  'text/markdown',
                )
              }
            >
              ⬇ .md
            </button>
          </div>
          {shots.length === 0 && <p className="inspector-empty">请先捕捉镜头。</p>}
          {shots.map((shot) => {
            const { prompt, negativePrompt } = promptForShot(shot, scene, model);
            return (
              <div key={shot.id} className="prompt-block">
                <div className="prompt-block-head">
                  {shot.code} · {shot.shotSize} · {shot.camera.focal}mm · {shot.durationSec}s
                  <button className="btn" onClick={() => copy(shot.id, prompt)}>
                    {copied === shot.id ? '✓' : '复制'}
                  </button>
                </div>
                {prompt}
                {negativePrompt && (
                  <div style={{ marginTop: 6, opacity: 0.65 }}>negative: {negativePrompt}</div>
                )}
              </div>
            );
          })}
        </div>

        <div className="export-section">
          <h3>分镜表</h3>
          <div className="field-row">
            <button
              className="btn btn-accent"
              disabled={shots.length === 0}
              onClick={() => openPrintableSheet(storyboardSheetHTML(shots, scene, model))}
            >
              ⎙ 打开可打印 6 格分镜表（打印 → PDF）
            </button>
          </div>
        </div>

        <div className="export-section">
          <h3>项目</h3>
          <div className="field-row">
            <button
              className="btn"
              onClick={() =>
                downloadText('shotblock-project.json', serialize(), 'application/json')
              }
            >
              ⬇ 保存项目 .json
            </button>
            <button className="btn" onClick={() => fileRef.current?.click()}>
              ⬆ 载入项目
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              hidden
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const ok = loadProject(await file.text());
                if (ok) setExportOpen(false);
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
