import { useEffect } from 'react';
import { AppScreenRouter } from './app/AppScreenRouter';
import { useAppController } from './app/useAppController';
import { refreshManagedAiCatalog } from './features/business/managedAiCatalog';

export default function App() {
  const controller = useAppController();

  useEffect(() => {
    void refreshManagedAiCatalog();
  }, []);

  return <AppScreenRouter controller={controller} />;
}
