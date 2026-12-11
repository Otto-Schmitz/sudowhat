import './styles.css';
import { mountApp } from './ui/app';

const root = document.querySelector<HTMLElement>('#app');
if (root) mountApp(root);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
