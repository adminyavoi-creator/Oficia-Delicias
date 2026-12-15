import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../App';
import { shouldShowLaunchIntro } from './paymentReturn';
import { IntroContext } from './introContext';
import { LaunchVideo } from './components/LaunchVideo';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('No se encontró el punto de inicio de Oficia.');

function Launch() {
  const [visible, setVisible] = useState(() => shouldShowLaunchIntro(window.location.search, window.location.hash));
  return <><div className="app-shell" inert={visible} aria-hidden={visible || undefined}><IntroContext.Provider value={visible}><App /></IntroContext.Provider></div>{visible ? <LaunchVideo onComplete={() => setVisible(false)} /> : null}</>;
}
createRoot(root).render(<Launch />);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // La PWA sigue disponible en línea aunque el navegador no admita service workers.
    });
  }, { once: true });
}
