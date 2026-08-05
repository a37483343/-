import { Moon, SunMedium } from 'lucide-react';
import { useAppThemeStore } from '../../theme/appTheme';

interface AppThemeToggleProps {
  className?: string;
  showLabel?: boolean;
}

export function AppThemeToggle({ className = '', showLabel = false }: AppThemeToggleProps) {
  const mode = useAppThemeStore((state) => state.mode);
  const toggleMode = useAppThemeStore((state) => state.toggleMode);
  const nextThemeLabel = mode === 'light' ? '深色模式' : '亮色模式';

  return (
    <button
      className={`app-theme-toggle ${className}`.trim()}
      data-testid="app-theme-toggle"
      data-theme-mode={mode}
      type="button"
      title={`切换到${nextThemeLabel}`}
      aria-label={`切换到${nextThemeLabel}`}
      onClick={toggleMode}
    >
      <span className="app-theme-toggle__icon" aria-hidden="true">
        {mode === 'light' ? <Moon size={17} /> : <SunMedium size={17} />}
      </span>
      {showLabel ? <span>{mode === 'light' ? '深色' : '亮色'}</span> : null}
    </button>
  );
}
