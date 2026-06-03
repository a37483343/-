import type { CanvasCommand } from '../core/CanvasCommandBus';
import type { CanvasPrefs } from '../../types';

export function updateCanvasPrefsCommand(patch: Partial<CanvasPrefs>): CanvasCommand<void> {
  return {
    type: 'prefs.update',
    label: 'Update canvas preferences',
    execute: ({ workflow }) => workflow.updateCanvasPrefs(patch),
  };
}
