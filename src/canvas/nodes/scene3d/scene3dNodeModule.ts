import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const scene3DNodeModule = defineCanvasNodeModule({
  type: 'scene3d',
  definition: {
    type: 'scene3d',
    title: '3D scene camera',
    ports: [
      { id: PORTS.imageOut, name: 'Camera reference', type: 'image', direction: 'output' },
    ],
  },
  ui: {
    family: 'image',
    displayName: '3D camera',
    chrome: {
      header: true,
      status: true,
      toolbar: true,
    },
  },
});
