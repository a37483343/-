import { describe, expect, it } from 'vitest';
import type { CanvasEdgeData, CanvasNodeData } from '../types';
import { collectGeneratorReferenceAssetIds } from './generatorInputSources';
import { PORTS } from './nodes/ports';

const target: CanvasNodeData = {
  id: 'target',
  type: 'video',
  title: 'Video',
  position: { x: 0, y: 0 },
  size: { width: 100, height: 100 },
  status: 'idle',
  createdAt: '2026-07-20T00:00:00.000Z',
  updatedAt: '2026-07-20T00:00:00.000Z',
};

function source(id: string, assetId: string): CanvasNodeData {
  return { ...target, id, assetId, type: id.startsWith('audio') ? 'audio' : 'video' };
}

function edge(id: string, fromNodeId: string, toPortId: string, fromPortId = 'out'): CanvasEdgeData {
  return {
    id,
    fromNodeId,
    fromHandle: 'output',
    fromPortId,
    toNodeId: target.id,
    toHandle: 'input',
    toPortId,
    type: 'reference',
  };
}

describe('collectGeneratorReferenceAssetIds', () => {
  it('collects connected video and audio assets for video generation nodes', () => {
    const ids = collectGeneratorReferenceAssetIds(
      target.id,
      [target, source('video-source', 'video-asset'), source('audio-source', 'audio-asset')],
      [edge('e1', 'video-source', 'sourceVideo'), edge('e2', 'audio-source', 'sourceAudio')],
      {
        generatorPromptIn: 'prompt',
        generatorReferencesIn: 'references',
        imageIn: 'source',
        videoIn: 'sourceVideo',
        audioIn: 'sourceAudio',
      },
    );

    expect(ids).toEqual(['video-asset', 'audio-asset']);
  });

  it('routes a video node last frame only through its image output port', () => {
    const videoSource: CanvasNodeData = {
      ...source('video-source', 'video-asset'),
      outputAssetIds: ['video-asset'],
      lastFrameAssetIds: ['last-frame-asset'],
    };
    const imageIds = collectGeneratorReferenceAssetIds(
      target.id,
      [target, videoSource],
      [edge('image-edge', 'video-source', 'references', PORTS.generatorImagesOut)],
      {
        generatorPromptIn: 'prompt',
        generatorReferencesIn: 'references',
        imageIn: 'source',
        videoIn: 'sourceVideo',
        audioIn: 'sourceAudio',
      },
    );
    const videoIds = collectGeneratorReferenceAssetIds(
      target.id,
      [target, videoSource],
      [edge('video-edge', 'video-source', 'sourceVideo', PORTS.generatorVideosOut)],
      {
        generatorPromptIn: 'prompt',
        generatorReferencesIn: 'references',
        imageIn: 'source',
        videoIn: 'sourceVideo',
        audioIn: 'sourceAudio',
      },
    );

    expect(imageIds).toEqual(['last-frame-asset']);
    expect(videoIds).toEqual(['video-asset']);
  });
});
