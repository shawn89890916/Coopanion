// Vitest preserves Node's storage globals; browser tests use their jsdom window's storage.
declare const jsdom: { window: { localStorage: unknown; sessionStorage: unknown; Element: { prototype: object } } } | undefined;
if (typeof jsdom !== 'undefined') {
  for (const key of ['localStorage', 'sessionStorage'] as const) {
    Object.defineProperty(globalThis, key, { value: jsdom.window[key], configurable: true, writable: true });
  }
  // jsdom has no Web Animations: an element there runs no animation
  const element = jsdom.window.Element.prototype;
  if (!('getAnimations' in element)) Object.defineProperty(element, 'getAnimations', { value: () => [], configurable: true, writable: true });
}

// Console integration tests use the built-in rates and loopback services only.
const realFetch = globalThis.fetch;
if (realFetch) globalThis.fetch = (input, init) => {
  const address = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, 'http://127.0.0.1/');
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(address.hostname)) return Promise.reject(new Error('Offline test'));
  return realFetch(input, init);
};
