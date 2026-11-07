import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CanvasThemeState } from './canvas-theme.state';
import {
  THEME_STORAGE_KEY,
  ThemeState,
  nextPreference,
  readPreference,
  resolveTheme,
  writePreference,
} from './theme.state';

type Listener = (e: { matches: boolean }) => void;

function mockSystem(dark: boolean) {
  const listeners: Listener[] = [];
  const query = {
    matches: dark,
    addEventListener: (_: string, l: Listener) => listeners.push(l),
  };
  vi.stubGlobal('matchMedia', () => query);
  return {
    change(next: boolean) {
      query.matches = next;
      listeners.forEach((l) => l({ matches: next }));
    },
  };
}

describe('theme helpers', () => {
  it('resolves system against the OS and keeps explicit choices', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('toggles to an override, and back to system when the target matches the OS', () => {
    expect(nextPreference('dark', true)).toBe('light');
    expect(nextPreference('light', true)).toBe('system');
    expect(nextPreference('light', false)).toBe('dark');
    expect(nextPreference('dark', false)).toBe('system');
  });

  it('reads only valid stored values and survives a throwing storage', () => {
    expect(readPreference({ getItem: () => 'light' })).toBe('light');
    expect(readPreference({ getItem: () => 'dark' })).toBe('dark');
    expect(readPreference({ getItem: () => 'sepia' })).toBe('system');
    expect(readPreference({ getItem: () => null })).toBe('system');
    expect(readPreference(null)).toBe('system');
    const throwing = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(readPreference(throwing)).toBe('system');
    expect(() => writePreference(throwing, 'dark')).not.toThrow();
  });

  it('writes overrides and clears the key for system', () => {
    const store = new Map<string, string>();
    const storage = {
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    writePreference(storage, 'light');
    expect(store.get(THEME_STORAGE_KEY)).toBe('light');
    writePreference(storage, 'system');
    expect(store.has(THEME_STORAGE_KEY)).toBe(false);
  });
});

describe('ThemeState', () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('follows prefers-color-scheme until toggled, then persists the override', () => {
    const os = mockSystem(false);
    const theme = TestBed.inject(ThemeState);
    expect(theme.preference()).toBe('system');
    expect(theme.resolved()).toBe('light');

    os.change(true);
    expect(theme.resolved()).toBe('dark');

    theme.toggle();
    expect(theme.resolved()).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');

    os.change(false);
    theme.toggle();
    expect(theme.resolved()).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('restores a stored override over the OS preference', () => {
    mockSystem(true);
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    expect(TestBed.inject(ThemeState).resolved()).toBe('light');
  });

  it('clears the stored key when toggling back to the OS theme', () => {
    mockSystem(true);
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    TestBed.inject(ThemeState).toggle();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });
});

@Component({ template: '', providers: [CanvasThemeState] })
class CalculatorHost {
  readonly canvasTheme = inject(CanvasThemeState);
}

describe('CanvasThemeState', () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
    delete document.documentElement.dataset['theme'];
  });

  it('puts data-theme on <html> while mounted and removes it on destroy', () => {
    mockSystem(true);
    const fixture = TestBed.createComponent(CalculatorHost);
    fixture.detectChanges();
    const state = fixture.componentInstance.canvasTheme;
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(state.palette().theme).toBe('dark');

    state.toggle();
    TestBed.tick();
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(state.isLight()).toBe(true);
    expect(state.palette().background).toBe('#ffffff');

    fixture.destroy();
    expect(document.documentElement.dataset['theme']).toBeUndefined();
  });
});
