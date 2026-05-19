import { Plus } from 'lucide-react';
import { MODEL_PRESETS, useApiStore } from '../store/apiStore';

interface ModelSelectorProps {
  providerId: string;
  model: string;
  modelList: string[];
}

export function ModelSelector({ providerId, model, modelList }: ModelSelectorProps) {
  const updateProvider = useApiStore((state) => state.updateProvider);
  const addModelToProvider = useApiStore((state) => state.addModelToProvider);
  const models = Array.from(new Set([...modelList, ...MODEL_PRESETS]));

  return (
    <div className="field-stack">
      <label htmlFor="modelSelect">Model</label>
      <div className="split-control">
        <select
          id="modelSelect"
          value={model}
          onChange={(event) => updateProvider(providerId, { model: event.target.value })}
        >
          {models.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <button
          className="icon-button"
          type="button"
          title="加入模型列表"
          onClick={() => addModelToProvider(providerId, model)}
        >
          <Plus size={18} />
        </button>
      </div>
      <input
        aria-label="手动输入模型"
        value={model}
        onChange={(event) => updateProvider(providerId, { model: event.target.value })}
        placeholder="输入模型名称，例如 gpt-4o"
      />
    </div>
  );
}
