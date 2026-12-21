import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { registerServiceWorker } from './lib/pwa';
import { trackViewportHeight } from './lib/viewport';
import TermsGate from './screens/Terms';
// Yazı tipi kendi sunucumuzdan gelir (Google Fonts'a istek yok: oyuncuların IP'si üçüncü tarafa gitmez).
import '@fontsource/baloo-2/latin-500.css';
import '@fontsource/baloo-2/latin-ext-500.css';
import '@fontsource/baloo-2/latin-700.css';
import '@fontsource/baloo-2/latin-ext-700.css';
import '@fontsource/baloo-2/latin-800.css';
import '@fontsource/baloo-2/latin-ext-800.css';
import './styles/index.css';

registerServiceWorker();
trackViewportHeight();

const root = document.getElementById('root');
if (!root) throw new Error('#root bulunamadı');

createRoot(root).render(
  <StrictMode>
    <TermsGate>
      <App />
    </TermsGate>
  </StrictMode>,
);
