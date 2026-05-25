import { useEffect, useRef } from 'react';
import {
  recordCanvasRender,
  recordCanvasRenderCommit,
  type CanvasRenderDiagnosticDetail,
} from '../../utils/canvasPerf';

export function useCanvasRenderDiagnostics(component: string, detail?: CanvasRenderDiagnosticDetail) {
  const renderCountRef = useRef(0);
  renderCountRef.current += 1;

  recordCanvasRender(component, renderCountRef.current, detail);

  useEffect(() => {
    recordCanvasRenderCommit(component, renderCountRef.current, detail);
  });
}
