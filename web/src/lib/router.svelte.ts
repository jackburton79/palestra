function parse() {
  const h = location.hash.replace(/^#/, '') || '/';
  return h.split('/').filter(Boolean);
}

class Router {
  parts = $state<string[]>(parse());
  constructor() {
    window.addEventListener('hashchange', () => (this.parts = parse()));
  }
  get page() {
    return this.parts[0] ?? 'home';
  }
  get param() {
    return this.parts[1] ?? '';
  }
}

export const router = new Router();

export function go(path: string) {
  location.hash = path;
}
