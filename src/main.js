import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/pages.css';
import { initLayout } from './components/layout.js';
import { startRouter } from './router.js';
import { bindProductCards } from './components/product-card.js';
import { showToast } from './components/toast.js';

initLayout();
bindProductCards(document);
startRouter();

window.addEventListener('offline', () => showToast('You are offline. Some pages may not load until you reconnect.', 'warning'));
window.addEventListener('online', () => showToast('Back online.', 'success'));

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Service worker not registered:', err));
  });
}
