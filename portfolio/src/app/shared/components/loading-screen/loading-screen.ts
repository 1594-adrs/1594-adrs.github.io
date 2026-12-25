import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  PLATFORM_ID,
  inject,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export const BOOT_LOADER_ID = 'boot-loader';
export const BOOT_LOADING_CLASS = 'boot-loading';
export const BOOT_READY_EVENT = 'boot-loader-ready';

// The inline script in index.html owns the static #boot-loader; this only reports app readiness.
@Component({
  selector: 'app-loading-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
export class LoadingScreen {
  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const doc = inject(DOCUMENT);
    if (!doc.documentElement.classList.contains(BOOT_LOADING_CLASS)) {
      doc.getElementById(BOOT_LOADER_ID)?.remove();
      return;
    }
    inject(ApplicationRef)
      .whenStable()
      .then(() => doc.dispatchEvent(new Event(BOOT_READY_EVENT)));
  }
}
