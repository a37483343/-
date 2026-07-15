import type { CanvasNodeDefinition, CanvasNodeType } from '../../types';

export type CanvasNodeModuleFamily =
  | 'agent'
  | 'generator'
  | 'image'
  | 'media'
  | 'meta'
  | 'result'
  | 'system'
  | 'text'
  | 'tool';

export interface CanvasNodeChromeContract {
  header: boolean;
  status: boolean;
  titleActions?: boolean;
  toolbar?: boolean;
}

export interface CanvasNodeModule<TType extends CanvasNodeType = CanvasNodeType> {
  type: TType;
  definition: CanvasNodeDefinition & { type: TType };
  ui: {
    family: CanvasNodeModuleFamily;
    displayName: string;
    chrome: CanvasNodeChromeContract;
  };
}

export function defineCanvasNodeModule<TType extends CanvasNodeType>(module: CanvasNodeModule<TType>) {
  return module;
}
