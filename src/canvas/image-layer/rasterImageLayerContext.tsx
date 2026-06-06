import { createContext, useContext, type ReactNode } from 'react';

const CanvasRasterImageLayerEnabledContext = createContext(false);

export function CanvasRasterImageLayerProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  return (
    <CanvasRasterImageLayerEnabledContext.Provider value={enabled}>
      {children}
    </CanvasRasterImageLayerEnabledContext.Provider>
  );
}

export function useCanvasRasterImageLayerEnabled() {
  return useContext(CanvasRasterImageLayerEnabledContext);
}
