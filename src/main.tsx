import { createRoot } from 'react-dom/client';
import '@fontsource/michroma/400.css';
import '@fontsource-variable/sora/index.css';
import './styles/global.css';
import App from './App';
import { getState, setState } from './hooks/useWorldState';

// test hook for automated QA in development builds only
if (import.meta.env.DEV) (window as unknown as { __nexus: unknown }).__nexus = { getState, setState };

createRoot(document.getElementById('root')!).render(
  <App />,
);
