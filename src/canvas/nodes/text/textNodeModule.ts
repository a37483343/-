import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const textNodeModule = defineCanvasNodeModule({
  type: 'text',
  definition: {
    type: 'text',
    title: 'Text',
    ports: [
      { id: PORTS.textIn, name: 'Source', type: 'text', direction: 'input' },
      { id: PORTS.textOut, name: 'Text', type: 'text', direction: 'output' },
    ],
  },
  ui: {
    family: 'text',
    displayName: 'Text',
    chrome: {
      header: true,
      status: true,
      titleActions: true,
    },
  },
});
