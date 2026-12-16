import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { setGlassTempo } from './components/liquid-glass';
import './styles/tailwind-glass.css';
import './styles/design-system.css';
import './styles/motion-system.css';
import './styles/flagship-motion.css';

setGlassTempo('quick');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
