import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const directorNodeModule = defineCanvasNodeModule({
  type: 'director',
  definition: {
    type: 'director',
    title: 'Director desk',
    ports: [
      { id: PORTS.imageOut, name: 'Camera reference', type: 'image', direction: 'output' },
    ],
  },
  ui: {
    family: 'image',
    displayName: 'Director desk',
    chrome: {
      header: true,
      status: true,
      toolbar: true,
    },
  },
});
