import { Check } from 'lucide-react';

interface ImageSkillTaskProgressProps {
  inputReady: boolean;
  running: boolean;
  resultCount: number;
}

const steps = [
  '准备素材',
  '确认需求',
  'AI 生成',
  '处理结果',
];

export function ImageSkillTaskProgress({
  inputReady,
  running,
  resultCount,
}: ImageSkillTaskProgressProps) {
  const activeStep = resultCount > 0 && !running
    ? 4
    : running
      ? 3
      : inputReady
        ? 2
        : 1;

  return (
    <ol className="image-skill-task-progress" aria-label="生图任务进度">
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
  );
}
