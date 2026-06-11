import type { Project } from '../types';
import { PROJECTS_KEY } from './projectRepository';

export const CANVAS_PROJECT_SYNC_CHANNEL = 'dark-ai-canvas-project-sync-v1';

export type CanvasProjectSyncMessage =
  | {
      type: 'project-saved';
      projectId: string;
      revision?: number;
      updatedAt: number;
      sourceClientId: string;
    }
  | {
      type: 'projects-changed';
      updatedAt: number;
      sourceClientId: string;
    };

type CanvasProjectSyncListener = (message: CanvasProjectSyncMessage) => void;

const clientId = `canvas-client-${Date.now()}-${Math.random().toString(16).slice(2)}`;
let channel: BroadcastChannel | undefined;

function getProjectSyncChannel() {
  if (typeof BroadcastChannel === 'undefined') {
    return undefined;
  }
  if (!channel) {
    channel = new BroadcastChannel(CANVAS_PROJECT_SYNC_CHANNEL);
  }
  return channel;
}

export function currentCanvasProjectSyncClientId() {
  return clientId;
}

export function broadcastProjectSaved(project: Project) {
  const message: CanvasProjectSyncMessage = {
    type: 'project-saved',
    projectId: project.id,
    revision: project.revision,
    updatedAt: project.updatedAt,
    sourceClientId: clientId,
  };
  getProjectSyncChannel()?.postMessage(message);
}

export function broadcastProjectsChanged() {
  const message: CanvasProjectSyncMessage = {
    type: 'projects-changed',
    updatedAt: Date.now(),
    sourceClientId: clientId,
  };
  getProjectSyncChannel()?.postMessage(message);
}

export function subscribeCanvasProjectSync(listener: CanvasProjectSyncListener) {
  const syncChannel = getProjectSyncChannel();
  const handleMessage = (event: MessageEvent<CanvasProjectSyncMessage>) => {
    const message = event.data;
    if (!message || message.sourceClientId === clientId) {
      return;
    }
    listener(message);
  };
  const handleStorage = (event: StorageEvent) => {
    if (event.key !== PROJECTS_KEY) {
      return;
    }
    listener({
      type: 'projects-changed',
      updatedAt: Date.now(),
      sourceClientId: 'storage-event',
    });
  };

  syncChannel?.addEventListener('message', handleMessage);
  window.addEventListener('storage', handleStorage);
  return () => {
    syncChannel?.removeEventListener('message', handleMessage);
    window.removeEventListener('storage', handleStorage);
  };
}
