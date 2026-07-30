import { PORTS } from '../ports';
import { defineCanvasNodeModule } from '../types';

export const videoPreviewNodeModule = defineCanvasNodeModule({
  type: 'video',
  definition: {
    type: 'video',
    title: 'Video preview',
    executable: true,
    ports: [
      { id: PORTS.generatorPromptIn, name: 'Prompt', type: 'text', direction: 'input' },
      { id: PORTS.generatorReferencesIn, name: 'Reference images', type: 'image', direction: 'input', multiple: true },
      { id: PORTS.videoIn, name: 'Source', type: 'video', direction: 'input' },
      { id: PORTS.audioIn, name: 'Reference audio', type: 'audio', direction: 'input' },
      { id: PORTS.generatorVideosOut, name: 'Generated videos', type: 'video', direction: 'output', multiple: true },
      { id: PORTS.generatorImagesOut, name: 'Last frames', type: 'image', direction: 'output', multiple: true },
      { id: PORTS.videoOut, name: 'Video', type: 'video', direction: 'output' },
    ],
  },
  ui: {
    family: 'media',
    displayName: 'Video preview',
    chrome: {
      header: true,
      status: true,
      toolbar: true,
    },
  },
});
