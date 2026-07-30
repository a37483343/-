import { defineCanvasNodeModule } from '../types';
import { PORTS } from '../ports';

export const audioNodeModule = defineCanvasNodeModule({
  type: 'audio',
  definition: {
    type: 'audio',
    title: 'Audio',
    ports: [
      { id: PORTS.audioOut, name: 'Audio', type: 'audio', direction: 'output' },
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
