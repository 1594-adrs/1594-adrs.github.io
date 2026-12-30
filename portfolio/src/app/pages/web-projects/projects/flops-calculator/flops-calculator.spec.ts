import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FlopsCalculator } from './flops-calculator';
import { defaultState } from './state/defaults';
import { buildShareHash } from './state/share';

class ObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('FlopsCalculator', () => {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', ObserverStub);
    vi.stubGlobal('ResizeObserver', ObserverStub);
    TestBed.configureTestingModule({ imports: [FlopsCalculator], providers: [provideRouter([])] });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    history.replaceState(null, '', location.pathname);
  });

  async function setup() {
    const fixture = TestBed.createComponent(FlopsCalculator);
    await fixture.whenStable();
    return { fixture, page: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  function pasteHash(hash: string) {
    history.replaceState(null, '', location.pathname + hash);
    window.dispatchEvent(new Event('hashchange'));
  }

  it('loads a link pasted while the page is open, then cleans the URL', async () => {
    const { page } = await setup();
    pasteHash(buildShareHash({ ...defaultState(), mode: 'params', params: 7e10 }));
    expect(page.fs.state().mode).toBe('params');
    expect(page.fs.plan().N / 7e10).toBeCloseTo(1, 10);
    expect(page.status()).toBe('Loaded the shared calculation.');
    expect(location.hash).toBe('');
  });

  it('keeps the current calculation when the pasted link is broken', async () => {
    const { page } = await setup();
    page.fs.patch({ compute: 5e24 });
    pasteHash('#s=broken');
    expect(page.fs.state().compute).toBe(5e24);
    expect(page.status()).toBe('The shared link could not be read.');
  });

  it('stops listening for links once the page is closed', async () => {
    const { fixture, page } = await setup();
    fixture.destroy();
    pasteHash(buildShareHash({ ...defaultState(), compute: 7e24 }));
    expect(page.fs.state().compute).toBe(defaultState().compute);
  });

  it('reports an invalid coefficient and accepts a valid one', async () => {
    const { fixture, page, el } = await setup();
    const field = el.querySelector<HTMLInputElement>('#loss .coefs input')!;
    const type = async (text: string) => {
      field.value = text;
      field.dispatchEvent(new Event('input'));
      field.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    await type('abc');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(el.querySelector('#loss .q-error')?.textContent).toContain('Enter a positive number');
    expect(page.fs.edited()).toBe(false);
    await type('1.8172');
    expect(field.getAttribute('aria-invalid')).toBeNull();
    expect(page.fs.edited()).toBe(false);
    await type('1.5');
    expect(field.getAttribute('aria-invalid')).toBeNull();
    expect(page.fs.edited()).toBe(true);
  });

  it('blames repeated data and excess parameters separately in the data-constrained result', async () => {
    const { fixture, page, el } = await setup();
    page.loadExample('gpt3');
    page.fs.patch({ uniqueTokens: 3e11 });
    await fixture.whenStable();
    const text = el.querySelector('#budget')!.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('1 epoch. ');
    expect(text).toMatch(/Effective parameters \S+ of 175B: excess parameters also decay/);
  });

  it('keeps a coefficient the field shows rounded when Enter is pressed without editing', async () => {
    const { fixture, page, el } = await setup();
    page.fs.patch({ lawId: 'muennighoff2023' });
    await fixture.whenStable();
    el.querySelector('#loss .coefs input')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter' }),
    );
    expect(page.fs.edited()).toBe(false);
  });
});
