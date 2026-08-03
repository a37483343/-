import { Check } from 'lucide-react';

interface ImageSkillTaskProgressProps {
  inputReady: boolean;
  hasPromptVariants: boolean;
  running: boolean;
  resultCount: number;
  queuedTaskCount: number;
}

const steps = [
  '输入',
  'Prompt 方案',
  '生成',
];

export function ImageSkillTaskProgress({
  inputReady,
  hasPromptVariants,
  running,
  resultCount,
  queuedTaskCount,
}: ImageSkillTaskProgressProps) {
  const activeStep = running
    ? 3
    : hasPromptVariants || inputReady
      ? 2
      : 1;

  const statusLabel = running
    ? `生成中${queuedTaskCount ? ` · ${queuedTaskCount} 个批次排队` : ''}`
    : resultCount > 0
      ? `已生成 ${resultCount} 张，可继续生成下一批`
      : hasPromptVariants
        ? '请选择要生成的方向'
        : inputReady
          ? '可以生成 Prompt 方案'
          : '先填写需求或添加素材';

  return (
    <nav className="image-skill-task-progress" aria-label={`生图任务状态：${statusLabel}`}>
      <ol>
        {steps.map((label, index) => {
          const step = index + 1;
          const done = step < activeStep;
          const active = step === activeStep;
          return (
            <li
              key={label}
              className={done ? 'is-done' : active ? 'is-active' : ''}
              aria-current={active ? 'step' : undefined}
            >
              <span>{done ? <Check size={12} aria-hidden="true" /> : step}</span>
              {label}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
