import React from 'react';
import { Composition } from 'remotion';
import { CanvasPromo30 } from './CanvasPromo30';

export const Root: React.FC = () => (
  <Composition
    id="CanvasPromo30"
    component={CanvasPromo30}
    durationInFrames={900}
    fps={30}
    width={1920}
    height={1080}
  />
);
