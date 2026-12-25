import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ApplicationRef, PLATFORM_ID } from '@angular/core';
import {
  BOOT_LOADER_ID,
  BOOT_LOADING_CLASS,
  BOOT_READY_EVENT,
  LoadingScreen,
} from './loading-screen';

describe('LoadingScreen', () => {
  let loader: HTMLElement;
  let readySpy: ReturnType<typeof vi.fn<(e: Event) => void>>;
  const root = document.documentElement;

  function mountStaticLoader(showing = true): void {
    loader = document.createElement('div');
    loader.id = BOOT_LOADER_ID;
    document.body.appendChild(loader);
    root.classList.toggle(BOOT_LOADING_CLASS, showing);
  }

  async function create(platform = 'browser') {
    await TestBed.configureTestingModule({
      imports: [LoadingScreen],
      providers: [{ provide: PLATFORM_ID, useValue: platform }],
    }).compileComponents();
    const fixture = TestBed.createComponent(LoadingScreen);
    fixture.detectChanges();
    await TestBed.inject(ApplicationRef).whenStable();
    await Promise.resolve();
    return fixture;
  }

  beforeEach(() => {
    readySpy = vi.fn<(e: Event) => void>();
    document.addEventListener(BOOT_READY_EVENT, readySpy);
  });

  afterEach(() => {
    document.removeEventListener(BOOT_READY_EVENT, readySpy);
    loader?.remove();
    root.classList.remove(BOOT_LOADING_CLASS);
  });

  it('reports readiness to the inline loader script once the app is stable', async () => {
    mountStaticLoader();
    await create();
    expect(readySpy).toHaveBeenCalledTimes(1);
    expect(loader.isConnected).toBe(true);
  });

  it('removes the static markup when the inline script decided not to show it', async () => {
    mountStaticLoader(false);
    await create();
    expect(loader.isConnected).toBe(false);
    expect(readySpy).not.toHaveBeenCalled();
  });

  it('does nothing on the server', async () => {
    mountStaticLoader();
    await create('server');
    expect(loader.isConnected).toBe(true);
    expect(readySpy).not.toHaveBeenCalled();
  });
});
