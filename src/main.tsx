import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register PWA service worker for offline caching without forcing a mid-splash page reload
registerSW({ immediate: false });

createRoot(document.getElementById('root')!).render(<App />);
