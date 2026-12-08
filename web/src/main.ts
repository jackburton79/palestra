import { mount } from 'svelte';
import { registerSW } from 'virtual:pwa-register';
import App from './App.svelte';
import './app.css';
import { sync } from './lib/sync.svelte';

registerSW({ immediate: true });
navigator.storage?.persist?.();
sync.init();

export default mount(App, { target: document.getElementById('app')! });
