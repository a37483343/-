import { ToastViewport } from './components/ToastViewport';
import { WorkflowCanvas } from './components/WorkflowCanvas';

export default function App() {
  return (
    <main className="app-shell app-shell--canvas-first">
      <WorkflowCanvas />
      <ToastViewport />
    </main>
  );
}
