import { AppScreenRouter } from './app/AppScreenRouter';
import { useAppController } from './app/useAppController';

export default function App() {
  const controller = useAppController();

  return <AppScreenRouter controller={controller} />;
}
