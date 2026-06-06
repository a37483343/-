import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { canvasClassNames } from '../../ui';

interface NodeActionToolbarProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
}

export function NodeActionToolbar({ className, children, ...props }: NodeActionToolbarProps) {
  return (
    <div className={canvasClassNames('node-ui-action-toolbar', className)} {...props}>
      {children}
    </div>
  );
}

interface NodeActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
}

export function NodeActionButton({ children, type = 'button', ...props }: NodeActionButtonProps) {
  return (
    <button type={type} {...props}>
      {children}
    </button>
  );
}

