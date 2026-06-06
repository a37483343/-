import { defineCanvasNodeModule } from '../types';

export const videoNodeModule = defineCanvasNodeModule({
  type: 'video',
  definition: {
    type: 'video',
    title: 'Video',
    ports: [
      { id: 'video', name: 'Video', type: 'video', direction: 'output' },
    ],
  },
  ui: {
    family: 'media',
    displayName: 'Video',
    chrome: {
      header: true,
      status: true,
    },
  },
});
