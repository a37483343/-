import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const promptNodeModule = defineCanvasNodeModule({
  type: 'prompt',
  definition: {
    type: 'prompt',
    title: 'Prompt node',
    ports: [
      { id: PORTS.textOut, name: 'Text', type: 'text', direction: 'output' },
    ],
  },
  ui: {
    family: 'text',
    displayName: 'Prompt',
    chrome: {
      header: true,
      status: true,
      titleActions: true,
    },
  },
});

