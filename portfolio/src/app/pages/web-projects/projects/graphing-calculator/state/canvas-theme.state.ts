import {
  DestroyRef,
  DOCUMENT,
  Injectable,
  PLATFORM_ID,
  computed,
  effect,
  inject,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { paletteFor, type CanvasTheme } from '../canvas/palette';
import { THEME_COLOR, ThemeState } from './theme.state';

/** Provided by the calculator component, so it lives exactly as long as the calculator route:
 *  it puts `data-theme` on <html> (the MathLive keyboard lives in <body>) and removes it on leave,
 *  which keeps the rest of the portfolio on its dark CRT tokens. */
@Injectable()
export class CanvasThemeState {
  private readonly themeState = inject(ThemeState);

  readonly theme = computed<CanvasTheme>(() => this.themeState.resolved());
  readonly palette = computed(() => paletteFor(this.theme()));
  readonly isLight = computed(() => this.theme() === 'light');

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const root = inject(DOCUMENT).documentElement;
    const themeColor = root.ownerDocument.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    );
    const apply = (theme: CanvasTheme) => {
      root.dataset['theme'] = theme;
      themeColor?.setAttribute('content', THEME_COLOR[theme]);
    };
    apply(this.theme());
    effect(() => apply(this.theme()));
    inject(DestroyRef).onDestroy(() => {
      delete root.dataset['theme'];
      themeColor?.setAttribute('content', THEME_COLOR.dark);
    });
  }

  toggle(): void {
    this.themeState.toggle();
  }
}
