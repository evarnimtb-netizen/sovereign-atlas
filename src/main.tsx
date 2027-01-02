import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/atlas.css';
import './styles/hud-chrome.css';
import './styles/econ-panels.css';
import './styles/politics-diplo.css';
import './styles/folios-modals.css';
import './styles/game-chrome.css';
import './styles/ornate-chrome.css';
import './styles/world-life.css';
import { App } from './App.tsx';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
