import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@medlink/shared/styles.css';
import '@medlink/shared/identity.css';
// The pharmacy panel wears the clinic panel's design system (same layout, cards and sheets), plus its own few rules.
import '../../clinic/src/clinic.css';
import './pharmacy.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
