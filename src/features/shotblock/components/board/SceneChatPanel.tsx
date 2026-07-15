import { useState } from 'react';
import { SCENE_CHAT_EXAMPLES } from '../../lib/sceneChat';
import { KEY_LIGHT_PRESETS, LIGHTING_LABELS, LIGHTING_PRESETS, STYLE_LABELS, STYLE_PRESETS, TARGET_MODELS, type TargetModel } from '../../lib/prompt';
import { useStore } from '../../state/store';

/** Scene meta + deterministic text-to-scene builder (no API, fully local). */
export function SceneChatPanel() {
  const scene = useStore((s) => s.scene);
  const setScene = useStore((s) => s.setScene);
  const buildFromChat = useStore((s) => s.buildFromChat);
  const [text, setText] = useState('');

  return (
    <div className="chat-panel">
      <div className="chat-col">
        <h3 className="panel-h">✨ 场景生成 — 一句话描述，自动摆台</h3>
        <textarea
          rows={3}
          value={text}
          placeholder="例如：深夜厨房里两个朋友在争吵…"
          aria-label="待生成的场景描述"
          onChange={(e) => setText(e.target.value)}
        />
        <div className="field-row">
          <button
            className="btn btn-accent"
            disabled={!text.trim()}
            onClick={() => buildFromChat(text)}
          >
            ⚙ 生成场景
          </button>
        </div>
        <div className="chat-examples">
          {SCENE_CHAT_EXAMPLES.map((ex) => (
            <button key={ex.slice(0, 24)} className="chat-example" onClick={() => setText(ex)}>
              {ex}
            </button>
          ))}
        </div>
        <p className="inspector-hint">
          根据描述生成角色、家具和灯光 — 会替换当前舞台（机位保留）。
        </p>
      </div>

      <div className="chat-col">
        <h3 className="panel-h">场景与提示词设置</h3>
        <div className="field">
          <label htmlFor="meta-project">项目</label>
          <input
            id="meta-project"
            value={scene.projectName}
            onChange={(e) => setScene({ projectName: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="meta-scene">场景标头</label>
          <input
            id="meta-scene"
            value={scene.sceneName}
            onChange={(e) => setScene({ sceneName: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="meta-desc">环境设定</label>
          <input
            id="meta-desc"
            value={scene.description}
            placeholder="环境描述（英文）— 会写入每条提示词"
            onChange={(e) => setScene({ description: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="meta-light">光线氛围</label>
          <select
            id="meta-light"
            value={scene.lightingKey}
            onChange={(e) => setScene({ lightingKey: e.target.value })}
          >
            {Object.keys(LIGHTING_PRESETS).map((k) => (
              <option key={k} value={k}>
                {LIGHTING_LABELS[k] ?? k}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="meta-keylight">主光位</label>
          <select
            id="meta-keylight"
            title="经典主光位 — 视口实时预览，并写入每条提示词"
            value={scene.keyLightKey}
            onChange={(e) => setScene({ keyLightKey: e.target.value })}
          >
            {Object.entries(KEY_LIGHT_PRESETS).map(([k, p]) => (
              <option key={k} value={k}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="meta-style">画面风格</label>
          <select
            id="meta-style"
            value={scene.styleKey}
            onChange={(e) => setScene({ styleKey: e.target.value })}
          >
            {Object.keys(STYLE_PRESETS).map((k) => (
              <option key={k} value={k}>
                {STYLE_LABELS[k] ?? k}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="meta-target">目标 AI 模型</label>
          <select
            id="meta-target"
            value={scene.targetModel}
            onChange={(e) => setScene({ targetModel: e.target.value as TargetModel })}
          >
            {TARGET_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
