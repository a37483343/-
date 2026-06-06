import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const imagePreviewNodeModule = defineCanvasNodeModule({
  type: 'image',
  definition: {
    type: 'image',
    title: 'Image preview',
    ports: [
      { id: PORTS.imageIn, name: 'Source', type: 'image', direction: 'input' },
      { id: PORTS.imageOut, name: 'Image', type: 'image', direction: 'output' },
    ],
  },
  ui: {
    family: 'image',
    displayName: 'Image preview',
    chrome: {
      header: true,
      status: true,
      toolbar: true,
    },
  },
});
