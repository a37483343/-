import { useEffect } from 'react';
import { AppScreenRouter } from './app/AppScreenRouter';
import { useAppController } from './app/useAppController';
import { useBusinessAuth } from './features/business/BusinessAuthContext';
import { refreshManagedAiCatalog } from './features/business/managedAiCatalog';

export default function App() {
  const controller = useAppController();
  const { ready, user } = useBusinessAuth();

  useEffect(() => {
    if (!ready) return;
    void refreshManagedAiCatalog();
  }, [ready, user?.id, user?.role]);

  return <AppScreenRouter controller={controller} />;
}
