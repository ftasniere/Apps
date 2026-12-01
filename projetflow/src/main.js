import { createApp } from './app.js';

createApp({ root: document.getElementById('app') })
  .start()
  .catch((error) => console.error(error));
