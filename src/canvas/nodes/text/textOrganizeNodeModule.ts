import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const textOrganizeNodeModule = defineCanvasNodeModule({
  type: 'text-organize',
  definition: {
    type: 'text-organize',
    title: 'Text organize node',
    ports: [
      { id: PORTS.optimizerInput, name: 'Input', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.textOut, name: 'Text', type: 'text', direction: 'output' },
    ],
  },
  ui: {
    family: 'text',
    displayName: 'Text organize',
    chrome: {
      header: true,
      status: true,
    },
  },
});
