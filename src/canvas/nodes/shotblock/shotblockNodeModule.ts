import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const shotblockNodeModule = defineCanvasNodeModule({
  type: 'shotblock',
  definition: {
    type: 'shotblock',
    title: 'Shotblock 3D shot planner',
    ports: [
      { id: PORTS.textOut, name: 'AI prompts / shot list', type: 'text', direction: 'output' },
    ],
  },
  ui: {
    family: 'tool',
    displayName: 'Shotblock 3D shot planner',
    chrome: {
      header: true,
      status: true,
      toolbar: false,
    },
  },
});
