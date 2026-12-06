import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const loopNodeModule = defineCanvasNodeModule({
  type: 'loop',
  definition: {
    type: 'loop',
    title: '循环节点',
    executable: true,
    ports: [
      { id: PORTS.imageIn, name: 'Images', type: 'image', direction: 'input', multiple: true },
      { id: PORTS.textIn, name: 'Prompt', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.imageOut, name: 'Sliced images', type: 'image', direction: 'output', multiple: true },
      { id: PORTS.textOut, name: 'Evaluated prompt', type: 'text', direction: 'output' },
    ],
  },
  ui: {
    family: 'tool',
    displayName: '循环节点',
    chrome: {
      header: true,
      status: true,
      toolbar: false,
    },
  },
});
