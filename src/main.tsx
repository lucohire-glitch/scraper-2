import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Activate deferred main stylesheet without inline onload JS (strict nonce CSP)
if (typeof document !== 'undefined') {
  for (const id of ['luco-main-css']) {
    const link = document.getElementById(id) as HTMLLinkElement | null;
    if (link) {
      if (link.sheet) {
        link.media = 'all';
      } else {
        link.addEventListener(
          'load',
          () => {
            link.media = 'all';
          },
          { once: true }
        );
        setTimeout(() => {
          if (link.media !== 'all') link.media = 'all';
        }, 50);
      }
    }
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
