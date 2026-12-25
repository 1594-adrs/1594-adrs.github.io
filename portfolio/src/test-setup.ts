// Node >= 25 ships its own empty `localStorage` global, which hides the jsdom one from the specs.
const { jsdom } = globalThis as unknown as { jsdom: { window: Window } };

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: jsdom.window.localStorage,
});

// Spec files share one window: drop the partial matchMedia stubs an earlier file left behind.
Reflect.deleteProperty(globalThis, 'matchMedia');
