import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { initRuntimeApiBase } from './services/api';
import { setGlassTempo } from './components/liquid-glass';
import './styles/tailwind-glass.css';
import './styles/design-system.css';
import './styles/motion-system.css';
import './styles/flagship-motion.css';

setGlassTempo('quick');

void initRuntimeApiBase()
  .catch(() => '')
  .finally(() => {
    ReactDOM.createRoot(document.getElementById('root')!).render(
      <React.StrictMode>
        <App />
      </React.StrictMode>
    );
  });
