import type { CSSProperties } from 'react';
import mascotOrbitImage from '../../assets/ai-assistant/assistant-mascot-orbit-transparent.png';
import './AssistantMascot.css';

export type AssistantMascotExpression =
  | 'idle'
  | 'happy'
  | 'excited'
  | 'thinking'
  | 'surprised'
  | 'angry'
  | 'sleepy'
  | 'worried'
  | 'sad'
  | 'wink';

interface AssistantMascotProps {
  expression?: AssistantMascotExpression;
  active?: boolean;
  size?: number;
  className?: string;
  style?: CSSProperties;
}

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ');
}

export function AssistantMascot({
  expression = 'idle',
  active = false,
  size = 40,
  className,
  style,
}: AssistantMascotProps) {
  const mascotStyle = {
    ...style,
    '--assistant-mascot-size': `${size}px`,
  } as CSSProperties;

  return (
    <span
      aria-hidden="true"
      className={cx('assistant-mascot', `assistant-mascot--${expression}`, active && 'is-active', className)}
      data-expression={expression}
      style={mascotStyle}
    >
      <span className="assistant-mascot__motion-frame">
        <img className="assistant-mascot__image" src={mascotOrbitImage} alt="" draggable={false} />
      </span>
    </span>
  );
}
