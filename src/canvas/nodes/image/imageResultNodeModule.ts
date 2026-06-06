import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const imageResultNodeModule = defineCanvasNodeModule({
  type: 'result',
  definition: {
    type: 'result',
    title: 'Result node',
    ports: [
      { id: PORTS.imageIn, name: 'Source', type: 'image', direction: 'input' },
      { id: PORTS.imageOut, name: 'Image', type: 'image', direction: 'output' },
    ],
  },
  ui: {
    family: 'result',
    displayName: 'Result',
    chrome: {
      header: true,
      status: true,
    },
  },
});
