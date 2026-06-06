import { ECOMMERCE_POSTER_NODE_TYPE } from '../../metaInstructionKinds';
import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const metaInstructionNodeModule = defineCanvasNodeModule({
  type: ECOMMERCE_POSTER_NODE_TYPE,
  definition: {
    type: ECOMMERCE_POSTER_NODE_TYPE,
    title: 'E-commerce poster universal node',
    executable: true,
    ports: [
      { id: PORTS.textIn, name: 'Requirement', type: 'text', direction: 'input', multiple: true },
      { id: PORTS.imageIn, name: 'Product image', type: 'image', direction: 'input', multiple: true },
      { id: PORTS.textOut, name: 'Poster prompts', type: 'text', direction: 'output' },
      { id: PORTS.generatorImagesOut, name: 'Generated images', type: 'image', direction: 'output', multiple: true },
    ],
  },
  ui: {
    family: 'meta',
    displayName: 'E-commerce poster',
    chrome: {
      header: true,
      status: true,
      toolbar: true,
    },
  },
});
