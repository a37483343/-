import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, FolderOpen, RotateCcw } from 'lucide-react';
import { projectRepository, writeCurrentScreen } from './appState';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  error?: Error;
}

function returnToProjectWorkspace() {
  projectRepository.writeCurrentView('projects');
  writeCurrentScreen('projects');
  window.location.reload();
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = {};

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application render failed', error, info);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <main className="app-recovery-screen" role="alert">
        <section className="app-recovery-card">
          <span className="app-recovery-card__icon" aria-hidden="true"><AlertTriangle size={22} /></span>
          <div>
            <p className="app-recovery-card__eyebrow">界面加载中断</p>
            <h1>运营工作台没有正常打开</h1>
            <p>项目和图片数据仍然保留。你可以重新加载，或先返回项目工作台再进入运营板块。</p>
          </div>
          <div className="app-recovery-card__actions">
            <button type="button" onClick={() => window.location.reload()}>
              <RotateCcw size={16} />重新加载
            </button>
            <button type="button" className="is-primary" onClick={returnToProjectWorkspace}>
              <FolderOpen size={16} />返回项目工作台
            </button>
          </div>
          <details>
            <summary>查看错误信息</summary>
            <code>{error.message || '未知的界面加载错误'}</code>
          </details>
        </section>
      </main>
    );
  }
}
