import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const smartLayerNodeModule = defineCanvasNodeModule({
  type: 'smart-layer',
  definition: {
    type: 'smart-layer',
    title: 'Smart layer editor',
    executable: true,
    ports: [
      { id: PORTS.imageIn, name: 'Source image', type: 'image', direction: 'input', required: true },
      { id: PORTS.imageOut, name: 'Layered image', type: 'image', direction: 'output' },
    ],
  },
  ui: {
    family: 'image',
    displayName: 'Smart layer',
    chrome: {
      header: true,
      status: true,
      toolbar: true,
    },
  },
});

