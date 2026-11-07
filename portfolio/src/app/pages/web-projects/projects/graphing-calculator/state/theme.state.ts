import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

/** Same key as the pre-paint script in src/index.html. */
export const THEME_STORAGE_KEY = 'graphing-calculator:theme';

export const THEME_COLOR: Record<ResolvedTheme, string> = { dark: '#0a0a0f', light: '#f4f6f9' };

export function resolveTheme(preference: ThemePreference, systemDark: boolean): ResolvedTheme {
  if (preference !== 'system') return preference;
  return systemDark ? 'dark' : 'light';
}

/** One toggle, three states: choosing the theme the OS already asks for goes back to 'system',
 *  so an override never outlives the moment it matches the OS. */
export function nextPreference(current: ResolvedTheme, systemDark: boolean): ThemePreference {
  const target: ResolvedTheme = current === 'dark' ? 'light' : 'dark';
  return resolveTheme('system', systemDark) === target ? 'system' : target;
}

export function readPreference(storage: Pick<Storage, 'getItem'> | null): ThemePreference {
  try {
    const value = storage?.getItem(THEME_STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

export function writePreference(
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null,
  preference: ThemePreference,
): void {
  try {
    if (preference === 'system') storage?.removeItem(THEME_STORAGE_KEY);
    else storage?.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    /* Private mode or a full quota: the choice still applies for this visit. */
  }
}

function browserStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** Calculator colour theme: follows prefers-color-scheme until the user toggles it; the
 *  override is persisted. Prerender always resolves to dark (no matchMedia on the server). */
@Injectable({ providedIn: 'root' })
export class ThemeState {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly systemDark = signal(true);

  readonly preference = signal<ThemePreference>('system');
  readonly resolved = computed(() => resolveTheme(this.preference(), this.systemDark()));

  constructor() {
    if (!this.isBrowser) return;
    this.preference.set(readPreference(browserStorage()));
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia('(prefers-color-scheme: dark)');
    this.systemDark.set(query.matches);
    query.addEventListener?.('change', (e) => this.systemDark.set(e.matches));
  }

  toggle(): void {
    const next = nextPreference(this.resolved(), this.systemDark());
    this.preference.set(next);
    if (this.isBrowser) writePreference(browserStorage(), next);
  }
}
