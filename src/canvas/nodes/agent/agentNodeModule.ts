import { defineCanvasNodeModule } from '../types';

export const agentNodeModule = defineCanvasNodeModule({
  type: 'agent',
  definition: {
    type: 'agent',
    title: 'Agent',
    executable: true,
    ports: [
      { id: 'input', name: 'Input', type: 'text', direction: 'input', multiple: true },
      { id: 'output', name: 'Output', type: 'text', direction: 'output' },
    ],
  },
  ui: {
    family: 'agent',
    displayName: 'Agent',
    chrome: {
      header: true,
      status: true,
      toolbar: true,
    },
  },
});
