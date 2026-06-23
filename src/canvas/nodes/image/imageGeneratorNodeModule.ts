import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const imageGeneratorNodeModule = defineCanvasNodeModule({
  type: 'generator',
  definition: {
    type: 'generator',
    title: 'Generator',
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
    displayName: 'Generator',
    chrome: {
      header: true,
      status: true,
      toolbar: true,
    },
  },
});
