import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { importCarry } from './carry';
import { loadContent } from './content';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
// The admin page shows the site beside its form, at /look. Visitors never open that address.
if (location.pathname === '/look') import('./admin/look').then((look) => look.start(root));
else {
  if (location.hash.startsWith('#carry=')) {
    try { importCarry(location.hash, localStorage); } catch { /* Saved data can be blocked. The site still opens. */ }
    history.replaceState(null, '', location.pathname + location.search);
  }
  loadContent().then(() => root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  ));
}
