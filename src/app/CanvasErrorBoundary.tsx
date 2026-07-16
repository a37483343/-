import { Component, type ErrorInfo, type ReactNode } from 'react';

interface CanvasErrorBoundaryProps {
  children: ReactNode;
  onBackToProjects: () => void;
  onResetViewport: () => void;
}

interface CanvasErrorBoundaryState {
  error?: Error;
}

export class CanvasErrorBoundary extends Component<CanvasErrorBoundaryProps, CanvasErrorBoundaryState> {
  state: CanvasErrorBoundaryState = {};

  static getDerivedStateFromError(error: Error): CanvasErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Canvas render failed', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <main className="canvas-recovery-screen">
        <section className="canvas-recovery-card">
          <h1>画布启动失败</h1>
          <p>当前项目里有一段旧画布状态无法渲染。项目数据没有被删除，可以先重置视口或回到项目工作台。</p>
          <small>{this.state.error.message}</small>
          <div>
            <button className="primary-button" type="button" onClick={this.props.onResetViewport}>重置视口并刷新</button>
            <button className="ghost-button" type="button" onClick={this.props.onBackToProjects}>返回项目工作台</button>
          </div>
        </section>
      </main>
    );
  }
}
