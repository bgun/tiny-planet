import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

declare global {
  interface Window {
    /** Set up by the inline script in index.html. */
    __splash?: { done: () => void };
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Hide the splash once React has painted its first frame.
requestAnimationFrame(() => requestAnimationFrame(() => window.__splash?.done()));
