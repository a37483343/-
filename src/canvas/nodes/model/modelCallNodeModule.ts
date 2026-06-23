import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const modelCallNodeModule = defineCanvasNodeModule({
  type: 'model-call',
  definition: {
    type: 'model-call',
    title: 'Model call node',
    executable: true,
    ports: [
      { id: PORTS.generatorPromptIn, name: 'Prompt', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.generatorReferencesIn, name: 'References', type: 'image', direction: 'input', multiple: true },
      { id: PORTS.generatorImagesOut, name: 'Generated images', type: 'image', direction: 'output', multiple: true },
      { id: PORTS.generatorVideosOut, name: 'Generated videos', type: 'video', direction: 'output', multiple: true },
      { id: PORTS.generatorTextOut, name: 'Generated text', type: 'text', direction: 'output' },
    ],
  },
  ui: {
    family: 'generator',
    displayName: 'Model call',
    chrome: {
      header: true,
      status: true,
      toolbar: true,
    },
  },
});
