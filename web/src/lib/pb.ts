import PocketBase from 'pocketbase';

const URL_KEY = 'palestra.serverUrl';

/** Di default la PWA si aspetta PocketBase sulla stessa origine (servita da pb_public o dietro
 *  lo stesso reverse proxy). Si può cambiare dalle Impostazioni. */
export function defaultServerUrl(): string {
  return import.meta.env.VITE_PB_URL || location.origin;
}

export function getServerUrl(): string {
  return localStorage.getItem(URL_KEY) || defaultServerUrl();
}

export let pb = new PocketBase(getServerUrl());
pb.autoCancellation(false);

export function setServerUrl(url: string) {
  const clean = url.trim().replace(/\/+$/, '');
  if (clean && clean !== defaultServerUrl()) localStorage.setItem(URL_KEY, clean);
  else localStorage.removeItem(URL_KEY);
  pb.authStore.clear();
  pb = new PocketBase(getServerUrl());
  pb.autoCancellation(false);
}
