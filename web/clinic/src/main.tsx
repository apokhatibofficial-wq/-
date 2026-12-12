import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@medlink/shared/styles.css';
import '@medlink/shared/identity.css';
import './clinic.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
