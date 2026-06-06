import { defineCanvasNodeModule } from '../types';

export const apiNodeModule = defineCanvasNodeModule({
  type: 'api',
  definition: {
    type: 'api',
    title: 'API settings',
    ports: [],
  },
  ui: {
    family: 'system',
    displayName: 'API settings',
    chrome: {
      header: true,
      status: false,
      toolbar: false,
    },
  },
});
