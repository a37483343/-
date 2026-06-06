import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const mediaPromptNodeModule = defineCanvasNodeModule({
  type: 'media-prompt',
  definition: {
    type: 'media-prompt',
    title: 'Media prompt node',
    ports: [
      { id: PORTS.optimizerInput, name: 'Input', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.textOut, name: 'Prompt', type: 'text', direction: 'output' },
    ],
  },
  ui: {
    family: 'text',
    displayName: 'Media prompt',
    chrome: {
      header: true,
      status: true,
    },
  },
});
