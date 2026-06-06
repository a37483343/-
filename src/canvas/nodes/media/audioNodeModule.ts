import { defineCanvasNodeModule } from '../types';

export const audioNodeModule = defineCanvasNodeModule({
  type: 'audio',
  definition: {
    type: 'audio',
    title: 'Audio',
    ports: [
      { id: 'audio', name: 'Audio', type: 'audio', direction: 'output' },
    ],
  },
  ui: {
    family: 'media',
    displayName: 'Audio',
    chrome: {
      header: true,
      status: true,
    },
  },
});
