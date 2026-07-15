import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const directorNodeModule = defineCanvasNodeModule({
  type: 'director',
  definition: {
    type: 'director',
    title: 'Deprecated node',
    ports: [
      { id: PORTS.imageOut, name: 'Legacy output', type: 'image', direction: 'output' },
    ],
  },
  ui: {
    family: 'image',
    displayName: '已停用节点',
    chrome: {
      header: true,
      status: true,
      toolbar: false,
    },
  },
});
