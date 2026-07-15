import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/tokens.css';
import './styles/glass.css';
import './styles/theme.css';
import './styles/appModes.css';
import './styles/canvasMiro.css';
import './styles/canvasPerformance.css';
import './styles/imageEditWorkspace.css';
import './styles/codexSidecar.css';
import './styles/agentNode.css';
import './styles/daylightBlue.css';
import './styles/canvasAnnotations.css';
import './styles/canvasWorkflowTemplate.css';
import './styles/canvasWorkspace.css';
import './styles/workspaceUtility.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
