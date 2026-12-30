import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GraphingCalculatorComponent } from './graphing-calculator.component';
import { buildShareHash, parseShareState, type ShareState } from './state/share-state';

const AUTOSAVE_KEY = 'graphing-calculator:autosave';
const DEFAULT_VIEW = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

const open = () => {
  const fixture = TestBed.createComponent(GraphingCalculatorComponent);
  fixture.detectChanges();
  return { fixture, comp: fixture.componentInstance as any };
};
const snapshot = (comp: any): string =>
  JSON.stringify({ ...(comp.buildShareState() as ShareState), viewport: null });
const saved = () => parseShareState(localStorage.getItem(AUTOSAVE_KEY)!)!;
const type = (comp: any, raw: string, index = 0) => {
  comp.updateExpression(index, raw);
  comp.paramSliders.flush();
};
const linkTo = (raw: string) =>
  buildShareHash({
    v: 3,
    functions: [{ raw, color: '#ff6b35', visible: true }],
    viewport: DEFAULT_VIEW,
    tool: { active: null },
  } as never);
const canvasOf = (fixture: ReturnType<typeof open>['fixture']) =>
  (fixture.nativeElement as HTMLElement).querySelector('canvas')!;

const setup = (tool: 'none' | 'integral' | 'area' | 'solids' | 'calculus') => {
  const { fixture, comp } = open();
  ['x+1', 'x+2', 'x^2'].forEach((raw, i) => {
    comp.addFunction();
    comp.updateExpression(i + 1, raw);
  });
  if (tool !== 'none') comp.selectTool(tool);
  if (tool === 'solids') {
    comp.solidToolState.curveIndices.set([2, 3]);
    comp.solidToolState.setA('0');
    comp.solidToolState.setB('2');
    comp.solidToolState.setAxisValue('-3');
  }
  if (tool === 'integral') {
    comp.setIntegralCurve(2);
    comp.integralExtras.riemannRule.set('mid');
  }
  if (tool === 'area') {
    comp.activeMultiArea.update((a: object) => ({ ...a, functionIndices: [2, 3], b: 5 }));
  }
  if (tool === 'calculus') comp.calculusState.select(2);
  comp.gridMode.set('polar');
  comp.tableOpenIndex.set(3);
  fixture.detectChanges();
  return { fixture, comp };
};

describe('calculator session', () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = '';
    TestBed.configureTestingModule({
      imports: [GraphingCalculatorComponent],
      providers: [provideRouter([])],
    });
  });

  for (const tool of ['integral', 'area', 'solids', 'calculus'] as const) {
    it(`reloading keeps the ${tool} tool, the grid and the table`, () => {
      const { fixture, comp } = setup(tool);
      const before = snapshot(comp);
      fixture.destroy();
      expect(snapshot(open().comp)).toBe(before);
    });
  }

  it('Ctrl+Z after removing a row restores every reference to it and keeps the view', () => {
    const { fixture, comp } = setup('solids');
    const before = snapshot(comp);
    comp.viewport.pan(50, 0, 300, 150);
    const { xMin } = comp.viewport;
    comp.removeFunction(0);
    fixture.detectChanges();
    expect(comp.solidToolState.curveIndices()).toEqual([1, 2]);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }));
    fixture.detectChanges();
    expect(snapshot(comp)).toBe(before);
    expect(comp.viewport.xMin).toBe(xMin);
  });

  it('the calculus tool follows its row when rows are removed or moved', () => {
    const { comp } = setup('calculus');
    comp.removeFunction(0);
    expect(comp.calculusState.fnIndex()).toBe(1);
    comp.moveFunctionDown(1);
    expect(comp.calculusState.fnIndex()).toBe(2);
  });

  it('saves on pagehide, and after a delay without leaving the page', () => {
    vi.useFakeTimers();
    try {
      const { fixture, comp } = open();
      type(comp, 'x^3');
      fixture.detectChanges();
      vi.advanceTimersByTime(5000);
      expect(saved().functions[0].raw).toBe('x^3');
      localStorage.clear();
      type(comp, 'x^4');
      window.dispatchEvent(new Event('pagehide'));
      expect(saved().functions[0].raw).toBe('x^4');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a tab nobody touched does not overwrite what another tab saved', () => {
    const idle = open();
    const busy = open();
    type(busy.comp, 'x^2+1');
    busy.comp.saveNow();
    idle.comp.saveNow();
    expect(saved().functions[0].raw).toBe('x^2+1');
    type(idle.comp, 'x^5');
    idle.comp.saveNow();
    expect(saved().functions[0].raw).toBe('x^5');
  });

  it('a link pasted while open saves the current work first and announces the undo', () => {
    const { comp } = open();
    type(comp, 'x^2+1');
    window.location.hash = linkTo('cos(x)');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(comp.functions()[0].raw).toBe('cos(x)');
    expect(comp.shareNotice()).toContain('Undo brings back your previous work');
    comp.saveNow();
    expect(saved().functions[0].raw).toBe('x^2+1');
  });

  it('reloading on a phone keeps the view centred where it was', () => {
    vi.spyOn(GraphingCalculatorComponent.prototype as any, 'targetInsetFrac').mockReturnValue(0.4);
    const centre = () => (saved().viewport.yMin + saved().viewport.yMax) / 2;
    for (let i = 0; i < 3; i++) {
      const { fixture, comp } = open();
      expect(comp.appliedInsetFrac).toBe(0.4);
      fixture.destroy();
      expect(centre()).toBeCloseTo(0, 9);
    }
    const { comp } = open();
    window.location.hash = linkTo('cos(x)');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    const { yMin, yMax } = comp.buildShareState().viewport;
    expect((yMin + yMax) / 2).toBeCloseTo(0, 9);
    vi.restoreAllMocks();
  });

  it('a slow pinch zooms as much as a fast one', () => {
    const { fixture, comp } = open();
    const at = (d: number) =>
      ({
        touches: [
          { clientX: 150 - d, clientY: 75 },
          { clientX: 150 + d, clientY: 75 },
        ],
        preventDefault: () => {},
      }) as unknown as TouchEvent;
    const width = () => comp.viewport.xMax - comp.viewport.xMin;
    const before = width();
    comp.onCanvasTouchStart(at(60));
    for (let d = 60.5; d <= 120; d += 0.5) comp.onCanvasTouchMove(at(d));
    expect(width() / before).toBeCloseTo(0.5, 1);
    fixture.destroy();
  });

  it('the wheel zooms the view', () => {
    const { fixture, comp } = open();
    const before = comp.viewport.xMax - comp.viewport.xMin;
    canvasOf(fixture).dispatchEvent(
      new WheelEvent('wheel', { deltaY: -100, clientX: 10, clientY: 10, cancelable: true }),
    );
    expect(comp.viewport.xMax - comp.viewport.xMin).toBeLessThan(before);
  });

  it('Ctrl+Z works from a slider and is left to the browser in a text field', () => {
    const { fixture, comp } = open();
    type(comp, 'x^2');
    fixture.detectChanges();
    const pressIn = (inputType: string) => {
      const input = document.createElement('input');
      input.type = inputType;
      fixture.nativeElement.append(input);
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    };
    pressIn('text');
    expect(comp.functions()[0].raw).toBe('x^2');
    pressIn('range');
    expect(comp.functions()[0].raw).toBe('sin(x)');
  });

  it('graph keys act alone and leave browser shortcuts alone', () => {
    const { comp } = open();
    const view = () => [comp.viewport.xMin, comp.viewport.xMax];
    const press = (key: string, init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', { key, cancelable: true, ...init });
      comp.onCanvasKeyDown(event);
      return event.defaultPrevented;
    };
    expect(press('ArrowLeft')).toBe(true);
    const moved = view();
    expect(moved[0]).not.toBe(-10);
    expect(press('r', { ctrlKey: true })).toBe(false);
    expect(press('+', { metaKey: true })).toBe(false);
    expect(press('ArrowLeft', { altKey: true })).toBe(false);
    expect(view()).toEqual(moved);
  });

  it('switching tools drops a half-typed limit along with its error', () => {
    const { comp } = open();
    comp.selectTool('integral');
    comp.limitTexts.set({ 'integral-b': 'abc' });
    comp.selectTool('area');
    expect(comp.limitTexts()).toEqual({});
  });

  it('removing a row from the keyboard moves the focus to the next remove button', async () => {
    const { fixture, comp } = setup('none');
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    const buttons = () => host.querySelectorAll<HTMLElement>('.action-btn.delete');
    buttons()[3].focus();
    buttons()[3].click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(buttons()[2]);
    while (comp.functions().length) {
      buttons()[0].focus();
      buttons()[0].click();
      await fixture.whenStable();
    }
    expect(document.activeElement).toBe(host.querySelector('.add-expression-btn'));
  });

  it('Escape closes the shortcuts from their button, and closing returns the focus there', () => {
    const { fixture, comp } = open();
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    const button = host.querySelector<HTMLElement>('.canvas-ctrl-shortcuts-anchor > button')!;
    const escape = () => new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    button.click();
    fixture.detectChanges();
    button.dispatchEvent(escape());
    expect(comp.uiLayout.showShortcuts()).toBe(false);
    button.click();
    fixture.detectChanges();
    host.querySelector('app-shortcuts-popover')!.dispatchEvent(escape());
    expect(comp.uiLayout.showShortcuts()).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it('Shift+Tab right after opening the help stays inside it', () => {
    const { fixture, comp } = open();
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    comp.showHelp.set(true);
    fixture.detectChanges();
    const modal = host.querySelector<HTMLElement>('.modal-content')!;
    expect(document.activeElement).toBe(modal);
    modal.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).not.toBe(modal);
    expect(modal.contains(document.activeElement)).toBe(true);
  });
});
