import type { CanvasCommand, CanvasCommandContext } from '../core/CanvasCommandBus';
import type { CanvasViewport } from '../../types';

export type SetViewportOptions = Parameters<CanvasCommandContext['workflow']['setViewport']>[1];

export function setViewportCommand(
  viewport: CanvasViewport,
  options?: SetViewportOptions,
): CanvasCommand<void> {
  return {
    type: 'viewport.set',
    label: 'Set canvas viewport',
    execute: ({ workflow }) => workflow.setViewport(viewport, options),
  };
}

export function commitViewportCommand(viewport: CanvasViewport): CanvasCommand<void> {
  return {
    type: 'viewport.commit',
    label: 'Commit canvas viewport',
    execute: ({ workflow }) => workflow.commitViewport(viewport),
  };
}

export function resetViewportCommand(): CanvasCommand<void> {
  return {
    type: 'viewport.reset',
    label: 'Reset canvas viewport',
    execute: ({ workflow }) => workflow.resetViewport(),
  };
}
