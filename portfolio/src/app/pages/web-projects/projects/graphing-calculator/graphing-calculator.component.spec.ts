import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { GraphingCalculatorComponent } from './graphing-calculator.component';
import { evalExpression, evaluate } from './engine/evaluator';
import {
  buildShareHash,
  extractShareFragment,
  parseShareState,
  serializeShareState,
  type ShareState,
} from './state/share-state';
import { MAX_CURVE_ROWS, MAX_SLIDER_ROWS } from './models/calculator.models';
import { FUNCTION_COLORS } from './utils/color';
import { LIGHT_PALETTE } from './canvas/palette';
import { PEEK_SHEET_PX, UiLayoutState, sheetHeightPx } from './state/ui-layout.state';

describe('GraphingCalculatorComponent', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [GraphingCalculatorComponent],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  afterEach(() => {
    window.location.hash = '';
    localStorage.clear();
  });

  it('restores functions/viewport from an initial #s= share hash on load', () => {
    window.location.hash = buildShareHash({
      v: 1,
      functions: [{ raw: 'x^2-1', color: '#ff6b35', visible: true }],
      viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5 },
      tool: { active: null },
    });

    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;

    expect(comp.functions().length).toBe(1);
    expect(comp.functions()[0].raw).toBe('x^2-1');
    expect(comp.functions()[0].color).toBe('#ff6b35');
    // The shared region is fully visible (widened to keep x/y units equal on this
    // canvas's aspect ratio), centred where the sharer left it.
    const v = comp.viewport;
    expect(v.xMin).toBeLessThanOrEqual(-5);
    expect(v.xMax).toBeGreaterThanOrEqual(5);
    expect(v.yMin).toBeLessThanOrEqual(-5);
    expect(v.yMax).toBeGreaterThanOrEqual(5);
    expect((v.xMin + v.xMax) / 2).toBeCloseTo(0, 9);
    expect(Math.min(v.xMax - v.xMin, v.yMax - v.yMin)).toBeCloseTo(10, 9);
    // The fragment is applied once and dropped from the URL.
    expect(window.location.hash).toBe('');
  });

  it('ignores an invalid initial #s= share hash and shows a non-blocking notice', () => {
    window.location.hash = '#s=not-valid-base64!!!';

    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;

    expect(comp.functions().length).toBe(1);
    expect(comp.functions()[0].raw).toBe('sin(x)');
    expect(comp.shareNotice()).toContain('Ignored an invalid share link');
  });

  it('opens a link with a 1e16 viewport at the default view, keeping its rows', () => {
    window.location.hash = buildShareHash({
      v: 1,
      functions: [{ raw: 'x', color: '#ff6b35', visible: true }],
      viewport: { xMin: 1e16, xMax: 1e16 + 4, yMin: -1, yMax: 1 },
      tool: { active: null },
    });
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    expect(comp.functions()[0].raw).toBe('x');
    expect(comp.viewport.xMax).toBeLessThan(1e3);
    expect(comp.shareNotice()).not.toContain('Ignored');
    expect(window.location.hash).toBe('');
  });

  it('keeps the rows on reload after zooming out past a 1e9-wide view', () => {
    const first = TestBed.createComponent(GraphingCalculatorComponent);
    first.detectChanges();
    const comp = first.componentInstance;
    comp.updateExpression(0, 'x^2');
    comp.paramSliders.flush();
    for (let i = 0; i < 90; i++) comp.zoomOut();
    expect(comp.viewport.xMax - comp.viewport.xMin).toBeGreaterThan(2e9);
    (comp as unknown as { saveNow(): void }).saveNow();
    first.destroy();
    const again = TestBed.createComponent(GraphingCalculatorComponent);
    again.detectChanges();
    expect(again.componentInstance.functions()[0].raw).toBe('x^2');
    expect(again.componentInstance.viewport.xMax).toBeGreaterThan(1e9);
  });

  it('drops a malformed solid tool but still restores functions and binds the app', () => {
    window.location.hash = buildShareHash({
      v: 1,
      functions: [{ raw: 'x^2', color: 'url(https://evil/x.gif)', visible: true }],
      viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5 },
      tool: {
        active: 'solid',
        solid: { method: 'shell', curveIndices: 'nope', a: 1 },
      },
    } as never);
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    expect(comp.functions()[0].raw).toBe('x^2');
    expect(comp.functions()[0].color).toBe('#00ff88');
    expect(comp.showSolidTool()).toBe(false);
    expect(window.location.hash).toBe('');
  });

  it('should create', () => {
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should have one default function', () => {
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    expect(fixture.componentInstance.functions().length).toBe(1);
  });

  it('should add a function', () => {
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    const comp = fixture.componentInstance;
    comp.addFunction();
    expect(comp.functions().length).toBe(2);
  });

  it('caps curve rows at 10; slider rows do not count and have their own cap of 10', () => {
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    const comp = fixture.componentInstance;
    for (let i = 0; i < 12; i++) comp.addFunction();
    expect(comp.functions().length).toBe(MAX_CURVE_ROWS);
    // Turning a row into a slider frees a curve slot.
    comp.updateExpression(1, 'a = 1');
    expect(comp.functions()[1].mode).toBe('slider');
    comp.addFunction();
    expect(comp.functions().length).toBe(MAX_CURVE_ROWS + 1);
    comp.addFunction();
    expect(comp.functions().length).toBe(MAX_CURVE_ROWS + 1);
    // Slider chips ignore the curve cap and stop at the slider cap.
    const names = 'bcdefghijk';
    for (const n of names) comp.paramSliders.addSlider(n);
    const sliders = comp.functions().filter((f) => f.mode === 'slider').length;
    expect(sliders).toBe(MAX_SLIDER_ROWS);
    expect(comp.paramSliders.addSlider('z')).toBe(false);
  });

  it('keeps every row in the autosave when a slider is edited into an 11th curve', () => {
    const first = TestBed.createComponent(GraphingCalculatorComponent);
    first.detectChanges();
    const comp = first.componentInstance;
    comp.paramSliders.addSlider('a');
    while (comp.functions().length < 11) comp.addFunction();
    comp.updateExpression(1, 'x^2');
    expect(comp.functions().filter((f) => f.mode !== 'slider')).toHaveLength(11);
    comp.addFunction();
    expect(comp.functions()).toHaveLength(11);
    first.destroy();
    const again = TestBed.createComponent(GraphingCalculatorComponent);
    again.detectChanges();
    expect(again.componentInstance.functions()).toHaveLength(11);
    expect(again.componentInstance.functions()[1].raw).toBe('x^2');
  });

  it('flags unknown names in the branch of an if that is not evaluated, and in parametric rows', () => {
    const comp = TestBed.createComponent(GraphingCalculatorComponent).componentInstance;
    const error = (raw: string) => {
      comp.updateExpression(0, raw);
      return comp.functions()[0].error;
    };
    for (const raw of [
      'if(x>0, x, foo(x))',
      'if(x>0, x, y)',
      '(cos(t), foo(t))',
      '(t, y)',
      'x^2 + if(x>0, y, foo(y)) = 4',
      'x^2 {if(x>0, 1, foo(x)) > 0}',
    ]) {
      expect(error(raw), raw).toBeTruthy();
      comp.evalPoint.set('-1');
      expect(() => comp.evalResults(), raw).not.toThrow();
    }
    expect(error('if(x>0, x, -x)')).toBeNull();
    expect(error('(cos(t), sin(t))')).toBeNull();
  });

  it('moving a row keeps an area selection of one curve open; removing that row closes it', () => {
    const comp = TestBed.createComponent(GraphingCalculatorComponent).componentInstance;
    comp.addFunction();
    comp.addFunction();
    comp.activeMultiArea.set({ functionIndices: [0], a: 0, b: 1, overlapMode: 'pairwise' });
    comp.moveFunctionDown(0);
    expect(comp.activeMultiArea()?.functionIndices).toEqual([1]);
    comp.removeFunction(1);
    expect(comp.activeMultiArea()).toBeNull();
  });

  it('assigns palette colours 6-10 to new rows', () => {
    const comp = TestBed.createComponent(GraphingCalculatorComponent).componentInstance;
    for (let i = 0; i < 9; i++) comp.addFunction();
    expect(comp.functions().map((f) => f.color)).toEqual(FUNCTION_COLORS);
    expect(new Set(FUNCTION_COLORS).size).toBe(10);
  });

  it('should remove a function', () => {
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    const comp = fixture.componentInstance;
    comp.addFunction();
    expect(comp.functions().length).toBe(2);
    comp.removeFunction(0);
    expect(comp.functions().length).toBe(1);
  });

  it('draws a non-conic implicit curve that uses a slider parameter', () => {
    const comp = TestBed.createComponent(GraphingCalculatorComponent).componentInstance;
    comp.addFunction();
    comp.addFunction();
    comp.updateExpression(1, 'a = 2');
    comp.updateExpression(2, 'x^3+y^3=a');
    const diff = (comp as any).getImplicitDiffAst(comp.functions()[2]);
    expect(diff).not.toBeNull();
    // x^3 + y^3 - a at (1, 1) with a = 2
    expect(evaluate(diff, { x: 1, y: 1 })).toBeCloseTo(0, 10);
  });

  it('keeps the integral and value table on the same row when an earlier row is removed or moved', () => {
    const comp = TestBed.createComponent(GraphingCalculatorComponent).componentInstance;
    comp.addFunction();
    comp.addFunction();
    comp.updateExpression(0, 'x');
    comp.updateExpression(1, 'x^2');
    comp.updateExpression(2, 'x^3');
    comp.activeIntegral.set({ fnIndex: 1, a: 0, b: 1 });
    comp.tableOpenIndex.set(1);
    (comp as any).reorderFunction(0, 2);
    expect(comp.functions().map((f) => f.raw)).toEqual(['x^2', 'x^3', 'x']);
    expect(comp.activeIntegral()!.fnIndex).toBe(0);
    expect(comp.tableOpenIndex()).toBe(0);
    comp.removeFunction(2);
    expect(comp.activeIntegral()!.fnIndex).toBe(0);
    comp.removeFunction(0);
    expect(comp.activeIntegral()).toBeNull();
    expect(comp.tableOpenIndex()).toBeNull();
  });

  it('integrates a polar row as the area ½∫r² dθ, not as ∫r dθ', () => {
    const comp = TestBed.createComponent(GraphingCalculatorComponent).componentInstance;
    const area = (raw: string, b: number) => {
      comp.updateExpression(0, raw);
      comp.activeIntegral.set({ fnIndex: 0, a: 0, b });
      const row = comp.results().find((r) => r.label.includes('r² dθ'))!;
      return parseFloat(row.value);
    };
    expect(area('r = 2', 2 * Math.PI)).toBeCloseTo(4 * Math.PI, 3);
    expect(area('r = 4sin(t)', Math.PI)).toBeCloseTo(4 * Math.PI, 3);
    expect(area('r^2 = 4cos(2t)', 2 * Math.PI)).toBeCloseTo(4, 3);
  });

  it('keeps polar rows out of the area tool and seeds the integral with the θ range', () => {
    const comp = TestBed.createComponent(GraphingCalculatorComponent).componentInstance;
    comp.updateExpression(0, 'r = 1 + 2cos(t)');
    expect(comp.canUseWithTools(comp.functions()[0])).toBe(false);
    comp.activateMultiArea();
    expect(comp.activeMultiArea()!.functionIndices).toEqual([]);
    comp.activateIntegral();
    expect(comp.activeIntegral()).toMatchObject({ a: 0, b: 2 * Math.PI });
  });

  it('should toggle visibility', () => {
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    const comp = fixture.componentInstance;
    expect(comp.functions()[0].visible).toBe(true);
    comp.toggleVisibility(0);
    expect(comp.functions()[0].visible).toBe(false);
  });

  it('should activate integral mode', () => {
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    const comp = fixture.componentInstance;
    expect(comp.activeIntegral()).toBeNull();
    comp.activateIntegral();
    expect(comp.activeIntegral()).not.toBeNull();
  });

  it('should activate solid mode', () => {
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    const comp = fixture.componentInstance;
    expect(comp.showSolidTool()).toBe(false);
    comp.toggleSolidTool();
    expect(comp.showSolidTool()).toBe(true);
  });

  it('should update a function expression color', () => {
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    const comp = fixture.componentInstance;
    const original = comp.functions()[0].color;
    comp.updateColor(0, '#123456');
    expect(comp.functions()[0].color).toBe('#123456');
    expect(comp.functions()[0].color).not.toBe(original);
  });

  it('should render canvas element', () => {
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('canvas')).toBeTruthy();
  });

  it('should render the expressions panel', () => {
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.panel')).toBeTruthy();
  });

  it('should produce a single curve adapter for an implicit conic', () => {
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    const comp = fixture.componentInstance;
    comp.addFunction();
    comp.updateExpression(1, 'x^2+y^2-4=0');
    comp.toggleSolidTool();
    expect(comp.solidToolState.curveIndices()).toEqual([1]);
    comp.solidToolState.setA('-2');
    comp.solidToolState.setB('2');
    const spec = comp.solidToolState.spec();
    expect(spec).not.toBeNull();
    expect(spec!.curves.length).toBe(1);
    expect(spec!.curves[0].fn(0)).toBeCloseTo(2, 5);
    expect(spec!.curves[0].fn(2)).toBeCloseTo(0, 5);
  });

  it('should compute a solid result for a single conic curve', () => {
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    const comp = fixture.componentInstance;
    comp.addFunction();
    comp.updateExpression(1, 'x^2+y^2-4=0');
    comp.toggleSolidTool();
    expect(comp.solidToolState.curveIndices()).toEqual([1]);
    comp.solidToolState.setA('-2');
    comp.solidToolState.setB('2');
    const result = comp.solidToolState.result();
    expect(result).not.toBeNull();
    expect(result!.pieces.length).toBeGreaterThan(0);
  });

  it('keeps the same 2D canvas element across a 3D → 2D round trip', () => {
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    comp.addFunction();
    comp.updateExpression(1, 'x^2+y^2-4=0');
    comp.toggleSolidTool();
    comp.solidToolState.toggleCurve(1);
    comp.solidToolState.setA('-2');
    comp.solidToolState.setB('2');
    fixture.detectChanges();
    expect(comp.hasSolidResult()).toBe(true);
    const before = comp.canvasRef()?.nativeElement;
    expect(before).toBeTruthy();

    comp.show3DSolid.set(true);
    fixture.detectChanges();
    comp.show3DSolid.set(false);
    fixture.detectChanges();

    const after = comp.canvasRef()?.nativeElement;
    expect(after).toBe(before);
    expect(after!.isConnected).toBe(true);
  });

  it('pans the 2D view with a mouse drag on the canvas', () => {
    const fixture = TestBed.createComponent(GraphingCalculatorComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    const canvas = comp.canvasRef()!.nativeElement;
    const xMin = comp.viewport.xMin;

    const mouse = (type: string, x: number, y: number) =>
      canvas.dispatchEvent(
        new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true }),
      );
    mouse('mousedown', 100, 100);
    mouse('mousemove', 100, 100);
    mouse('mousemove', 160, 100);
    mouse('mouseup', 160, 100);

    expect(comp.viewport.xMin).toBeLessThan(xMin);
  });

  describe('detectMode', () => {
    it('should detect cos(t),sin(t) as parametric', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      expect((fixture.componentInstance as any).detectMode('cos(t),sin(t)')).toBe('parametric');
    });

    it('should detect t,t^2 as parametric', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      expect((fixture.componentInstance as any).detectMode('t,t^2')).toBe('parametric');
    });

    it('should detect x=cos(t),y=sin(t) as parametric', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      expect((fixture.componentInstance as any).detectMode('x=cos(t),y=sin(t)')).toBe('parametric');
    });

    it('should NOT detect x*y=t as parametric', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      expect((fixture.componentInstance as any).detectMode('x*y=t')).not.toBe('parametric');
    });

    it('should NOT detect x=y*t as parametric', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      expect((fixture.componentInstance as any).detectMode('x=y*t')).not.toBe('parametric');
    });

    it('should NOT detect sin(x)+cos(t) as parametric', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      expect((fixture.componentInstance as any).detectMode('sin(x)+cos(t)')).not.toBe('parametric');
    });

    it('should detect min(x,1)+t as explicit (comma inside parens)', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      expect((fixture.componentInstance as any).detectMode('min(x,1)+t')).toBe('explicit');
    });

    it('should detect x^2+y^2=1 as implicit', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      expect((fixture.componentInstance as any).detectMode('x^2+y^2=1')).toBe('implicit');
    });

    it('should detect y=x^2 as explicit', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      expect((fixture.componentInstance as any).detectMode('y=x^2')).toBe('explicit');
    });

    it('should detect x=y^2 as explicit-y', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      expect((fixture.componentInstance as any).detectMode('x=y^2')).toBe('explicit-y');
    });

    it('should keep x=y^2+x as implicit (rhs references x)', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      expect((fixture.componentInstance as any).detectMode('x=y^2+x')).toBe('implicit');
    });

    it('should keep a bare x=3 as implicit', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      expect((fixture.componentInstance as any).detectMode('x=3')).toBe('implicit');
    });
  });

  describe('explicit-y mode', () => {
    it('parses x=y^2 with an ast evaluable in y', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      comp.updateExpression(0, 'x=y^2');
      const fn = comp.functions()[0];
      expect(fn.mode).toBe('explicit-y');
      expect(fn.ast).not.toBeNull();
      expect(fn.error).toBeNull();
    });

    it('is excluded from canUseWithTools', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      comp.updateExpression(0, 'x=y^2');
      expect(comp.canUseWithTools(comp.functions()[0])).toBe(false);
    });

    it('is excluded from evalResults', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      comp.updateExpression(0, 'x=y^2');
      comp.evalPoint.set('1');
      expect(comp.evalResults().length).toBe(0);
    });
  });

  describe('inline expression errors', () => {
    it('sets a parse error message and clears the ast', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      comp.updateExpression(0, 'sin(x');
      expect(comp.functions()[0].ast).toBeNull();
      expect(comp.functions()[0].error).toBeTruthy();
    });

    it('clears the error once the expression becomes valid again', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      comp.updateExpression(0, 'sni(x)');
      expect(comp.functions()[0].error).toBeTruthy();
      comp.updateExpression(0, 'sin(x)');
      expect(comp.functions()[0].error).toBeNull();
      expect(comp.functions()[0].ast).not.toBeNull();
    });

    it('maps an unknown identifier followed by "(" to "Unknown function or variable"', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      comp.updateExpression(0, 'sni(x)');
      expect(comp.functions()[0].error).toBe("Unknown function or variable 'sni'");
    });

    it('starts with no error for the default row', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      expect(comp.functions()[0].error).toBeNull();
    });
  });

  describe('keyboard-accessible row reordering', () => {
    it('moveFunctionDown/moveFunctionUp reorder rows through the same path as drag-and-drop', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      comp.updateExpression(0, 'sin(x)');
      comp.addFunction();
      comp.updateExpression(1, 'cos(x)');
      expect(comp.functions().map((f) => f.raw)).toEqual(['sin(x)', 'cos(x)']);

      comp.moveFunctionDown(0);
      expect(comp.functions().map((f) => f.raw)).toEqual(['cos(x)', 'sin(x)']);
      expect(comp.moveAnnouncement()).toContain('Moved');

      comp.moveFunctionUp(1);
      expect(comp.functions().map((f) => f.raw)).toEqual(['sin(x)', 'cos(x)']);
    });

    it('calls solidToolState.handleFunctionMoved, same as drag-and-drop', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      comp.addFunction();
      const spy = vi.spyOn(comp.solidToolState, 'handleFunctionMoved');
      comp.moveFunctionDown(0);
      expect(spy).toHaveBeenCalledWith(0, 1);
    });

    it('does not move past the first or last row', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      expect(comp.canMoveFunctionUp(0)).toBe(false);
      expect(comp.canMoveFunctionDown(0)).toBe(false);
      comp.moveFunctionUp(0);
      expect(comp.functions().length).toBe(1);
    });

    it('Alt+ArrowDown on the row input triggers the same reorder', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      comp.addFunction();
      comp.updateExpression(0, 'sin(x)');
      comp.updateExpression(1, 'cos(x)');
      const event = new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true });
      const preventSpy = vi.spyOn(event, 'preventDefault');
      comp.onFnInputKeyDown(0, event);
      expect(preventSpy).toHaveBeenCalled();
      expect(comp.functions().map((f) => f.raw)).toEqual(['cos(x)', 'sin(x)']);
    });

    it('ignores arrow keys without Alt', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      comp.addFunction();
      const event = new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: false });
      comp.onFnInputKeyDown(0, event);
      expect(comp.functions().map((f) => f.raw)).toEqual(['sin(x)', '']);
    });
  });

  describe('canvas accessible description', () => {
    it('describes visible functions', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      comp.updateExpression(0, 'x^2');
      expect(comp.canvasDescription()).toContain('y = x^2');
    });

    it('omits hidden functions', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      comp.updateExpression(0, 'x^2');
      comp.toggleVisibility(0);
      expect(comp.canvasDescription()).toContain('No functions plotted');
    });

    it('reflects the active solid tool', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      comp.toggleSolidTool();
      expect(comp.canvasDescription()).toContain('Solid of revolution tool active');
    });

    it('updates reactively when a function changes', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      expect(comp.canvasDescription()).toContain('y = sin(x)');
      comp.updateExpression(0, 'cos(x)');
      expect(comp.canvasDescription()).toContain('y = cos(x)');
    });
  });

  describe('help modal focus return', () => {
    it('returns focus to the help button after onHelpClose', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      fixture.detectChanges();
      comp.showHelp.set(true);
      fixture.detectChanges();

      const helpButton = comp.helpBtn();
      const focusSpy = helpButton ? vi.spyOn(helpButton.nativeElement, 'focus') : null;

      comp.onHelpClose();

      expect(comp.showHelp()).toBe(false);
      if (focusSpy) expect(focusSpy).toHaveBeenCalled();
    });
  });

  describe('points of interest toggle', () => {
    it('hides points from click-to-pin when toggled off', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      fixture.detectChanges();

      // Default canvas size in jsdom is 300x150; with the default viewport
      // (-10..10, -7..7) the point (0, -1) lands at screen (150, ~85.7).
      comp.interactionState.setPoints([{ x: 0, y: -1, label: 'min of f1' }]);
      const click = new MouseEvent('click', { clientX: 150, clientY: 86 });

      expect(comp.interactionState.showPointsOfInterest()).toBe(true);
      comp.onCanvasClick(click);
      expect(comp.interactionState.pinnedPoints().length).toBe(1);

      comp.interactionState.clearPinned();
      comp.togglePointsOfInterest();
      expect(comp.interactionState.showPointsOfInterest()).toBe(false);

      comp.onCanvasClick(click);
      expect(comp.interactionState.pinnedPoints().length).toBe(0);
    });
  });

  describe('reactive canvas redraw', () => {
    /** Outlasts POI_RECOMPUTE_DELAY_MS (150 ms), the points-of-interest debounce. */
    const settlePoi = () => new Promise((resolve) => setTimeout(resolve, 200));

    it('schedules a render when the solid tool state changes (e.g. axis value)', async () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      fixture.detectChanges();
      await fixture.whenStable();

      comp.addFunction();
      comp.updateExpression(1, 'x^2+y^2-4=0');
      comp.toggleSolidTool();
      comp.solidToolState.toggleCurve(1);
      comp.solidToolState.setA('-2');
      comp.solidToolState.setB('2');
      fixture.detectChanges();
      await fixture.whenStable();

      const rafSpy = vi.spyOn(globalThis, 'requestAnimationFrame');
      (comp as any).renderRequested = false;
      rafSpy.mockClear();

      comp.solidToolState.setAxisValue('1');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(rafSpy).toHaveBeenCalled();
    });

    it('schedules a render and invalidates points of interest when a function changes', async () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      fixture.detectChanges();
      await fixture.whenStable();

      const spy = vi.spyOn(comp.interactionState, 'setPoints');
      comp.updateExpression(0, 'x^2-1');
      fixture.detectChanges();
      await fixture.whenStable();
      await settlePoi();

      expect(spy).toHaveBeenCalled();
    });

    it('a slider drag recomputes points of interest on its first tick and once it settles', async () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      fixture.detectChanges();
      comp.updateExpression(0, 'y = a*sin(x)');
      comp.addFunction();
      comp.updateExpression(1, 'a = 1');
      fixture.detectChanges();
      await settlePoi();

      const spy = vi.spyOn(comp.interactionState, 'setPoints');
      for (let i = 1; i <= 10; i++) {
        comp.paramSliders.setSliderValue(1, 1 + i / 10);
        comp.paramSliders.flush();
        fixture.detectChanges();
      }
      expect(spy).toHaveBeenCalledTimes(1);
      await settlePoi();
      expect(spy).toHaveBeenCalledTimes(2);
    });

    it('clears stale points of interest after replacing the function that produced them', async () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      const comp = fixture.componentInstance;
      fixture.detectChanges();
      await fixture.whenStable();

      comp.updateExpression(0, 'sin(x)');
      fixture.detectChanges();
      await fixture.whenStable();
      await settlePoi();
      const withSin = comp.interactionState.pointsOfInterest();
      expect(withSin.length).toBeGreaterThan(0);

      comp.updateExpression(0, 'sqrt(1-x^2)');
      fixture.detectChanges();
      await fixture.whenStable();
      await settlePoi();

      const afterReplace = comp.interactionState.pointsOfInterest();
      // sin(x) has a root near x = pi (~3.14) within the default viewport; that
      // should not still be reported once the function is sqrt(1-x^2), whose
      // domain (and every one of its critical points) is confined to [-1, 1].
      expect(afterReplace.some((p) => Math.abs(p.x - Math.PI) < 0.1)).toBe(false);
      expect(afterReplace.every((p) => Math.abs(p.x) < 1.01)).toBe(true);
    });
  });

  describe('piecewise rows (if) keep their top-level split points', () => {
    it.each<[string, string, string | undefined]>([
      ['y = if(x<0, -x, x)', 'explicit', undefined],
      ['if(x != 2, 3/(x-2), 4)', 'explicit', undefined],
      ['y < if(x<0, 1, 2)', 'implicit', '<'],
      ['(if(t<0, t, 0), t)', 'parametric', undefined],
      ['r = if(t<pi, 1, 2)', 'polar', undefined],
      ['1 < x^2+y^2 < 4', 'implicit', '>'],
    ])('%s', (raw, mode, op) => {
      const comp = TestBed.createComponent(GraphingCalculatorComponent).componentInstance;
      comp.updateExpression(0, raw);
      const fn = comp.functions()[0];
      expect(fn.error).toBeNull();
      expect(fn.mode).toBe(mode);
      expect(fn.inequalityOp).toBe(op);
      expect(mode === 'parametric' ? fn.paramX && fn.paramY : fn.ast).toBeTruthy();
    });
  });
  describe('free parameters (sliders)', () => {
    function setup(...rows: string[]) {
      const comp = TestBed.createComponent(GraphingCalculatorComponent).componentInstance;
      rows.forEach((raw, i) => {
        if (i > 0) comp.addFunction();
        comp.updateExpression(i, raw);
      });
      return comp;
    }

    it('y = a*x^2 with a = 2 evaluates to 2x², and moving a updates it', () => {
      const comp = setup('y = a*x^2', 'a = 2');
      const fn = () => comp.functions()[0];
      expect(fn().error).toBeNull();
      expect(evalExpression(fn().ast!, 3)).toBe(18);
      comp.paramSliders.setSliderValue(1, -0.5);
      comp.paramSliders.flush();
      expect(comp.functions()[1].raw).toBe('a = -0.5');
      expect(evalExpression(fn().ast!, 2)).toBe(-2);
      expect(comp.paramSliders.sliders()[1]).toEqual({
        name: 'a',
        value: -0.5,
        min: -10,
        max: 10,
        step: 0.1,
      });
    });

    it('a row without its slider gets missingParams and an add-slider error', () => {
      const comp = setup('y = a*x + b');
      expect(comp.functions()[0].missingParams).toEqual(['a', 'b']);
      expect(comp.functions()[0].error).toBe('Add sliders for a, b');
      expect(comp.functions()[0].ast).toBeNull();
      expect(comp.paramSliders.addSlider('a')).toBe(true);
      expect(comp.functions()[1].raw).toBe('a = 1');
      expect(comp.paramSliders.missing()[0]).toEqual(['b']);
      expect(comp.paramSliders.addSlider('a')).toBe(false);
    });

    it('a slider row is never drawn nor offered by the tools', () => {
      const comp = setup('a = 1', 'y = a*x');
      const slider = comp.functions()[0];
      expect(slider.mode).toBe('slider');
      expect(slider.ast).toBeNull();
      expect(comp.canUseWithTools(slider)).toBe(false);
      expect(comp.derivatives()[0].applicable).toBe(false);
      expect(comp.solidToolState.curveOptions().map((o) => o.index)).toEqual([1]);
      expect(comp.canvasDescription()).not.toContain('a = 1');
      comp.activateIntegral();
      expect(comp.activeIntegral()?.fnIndex).toBe(1);
      comp.activateIntegral();
      comp.activateMultiArea();
      expect(comp.activeMultiArea()?.functionIndices).toEqual([1]);
      comp.toggleMultiAreaFunction(0);
      expect(comp.activeMultiArea()?.functionIndices).toEqual([1]);
    });

    it('a second definition is an error and the first one wins', () => {
      const comp = setup('a = 2', 'a = 3', 'y = a');
      expect(comp.functions()[1].error).toBe('a is already defined');
      expect(evalExpression(comp.functions()[2].ast!, 0)).toBe(2);
      comp.removeFunction(0);
      expect(comp.functions()[0].error).toBeNull();
      expect(evalExpression(comp.functions()[1].ast!, 0)).toBe(3);
    });

    it('a typed value outside the range widens it; bounds edits clamp the value', () => {
      const comp = setup('k = 25');
      expect(comp.functions()[0].slider).toEqual({ min: -10, max: 25, step: 0.1 });
      expect(comp.paramSliders.setSliderBounds(0, { min: 5, max: 3 })).toBe(false);
      expect(comp.paramSliders.setSliderBounds(0, { max: 20, step: 0.5 })).toBe(true);
      expect(comp.functions()[0].raw).toBe('k = 20');
    });

    it('slider bounds round-trip through a share link', () => {
      window.location.hash = buildShareHash({
        v: 2,
        functions: [
          { raw: 'y = a*x', color: '#00ff88', visible: true },
          { raw: 'a = 3', color: '#ff6b35', visible: true, slider: { min: 0, max: 5, step: 0.5 } },
        ],
        viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5 },
        tool: { active: null },
      });
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      const comp = fixture.componentInstance;
      expect(evalExpression(comp.functions()[0].ast!, 2)).toBe(6);
      expect(comp.functions()[1].slider).toEqual({ min: 0, max: 5, step: 0.5 });
      const shared = (comp as unknown as { buildShareState(): unknown }).buildShareState();
      const parsed = parseShareState(extractShareFragment(buildShareHash(shared as never))!);
      expect(parsed?.functions[1].slider).toEqual({ min: 0, max: 5, step: 0.5 });
      expect(parsed?.functions[0].slider).toBeUndefined();
    });
  });

  describe('row parsing (parseRow)', () => {
    function row(raw: string, extra: string[] = []) {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      const comp = fixture.componentInstance;
      extra.forEach((r, i) => {
        comp.addFunction();
        comp.updateExpression(i + 1, r);
      });
      const idx = extra.length + 1;
      comp.addFunction();
      comp.updateExpression(idx, raw);
      return comp.functions()[idx];
    }

    it('reads explicit rows with or without a leading y=', () => {
      for (const raw of ['x^2', 'y = x^2']) {
        const fn = row(raw);
        expect(fn.mode).toBe('explicit');
        expect(fn.error).toBeNull();
        expect(evalExpression(fn.ast!, 3)).toBe(9);
      }
    });

    it('reads x = g(y) rows as explicit-y', () => {
      const fn = row('x = y^2');
      expect(fn.mode).toBe('explicit-y');
      expect(fn.error).toBeNull();
      expect(evaluate(fn.ast!, { y: 3 })).toBe(9);
    });

    it('reads polar rows (r = …)', () => {
      const fn = row('r = 2');
      expect(fn.mode).toBe('polar');
      expect(fn.error).toBeNull();
      expect(evaluate(fn.ast!, { x: 1, t: 1 })).toBe(2);
    });

    it('reads r^2 = f(θ) as polar with r = √f and flags the ± branch', () => {
      const fn = row('r^2 = 4cos(2t) {0 <= t <= pi}');
      expect(fn.mode).toBe('polar');
      expect(fn.error).toBeNull();
      expect(fn.polarSquared).toBe(true);
      expect(evaluate(fn.ast!, { x: 0, t: 0 })).toBeCloseTo(2, 12);
      expect(fn.thetaMax).toBe(String(Math.PI));
      expect(row('r = 2').polarSquared).toBe(false);
    });

    it('reads a parametric pair into paramX / paramY', () => {
      const fn = row('(cos(t), sin(t))');
      expect(fn.mode).toBe('parametric');
      expect(fn.error).toBeNull();
      expect(fn.paramX).not.toBeNull();
      expect(fn.paramY).not.toBeNull();
      expect(evaluate(fn.paramX!, { t: 0 })).toBeCloseTo(1, 12);
    });

    it('reads an implicit equation as an "=" node', () => {
      const fn = row('x^2 + y^2 = 4');
      expect(fn.mode).toBe('implicit');
      expect(fn.error).toBeNull();
      expect(fn.ast).toMatchObject({ type: 'BinaryOp', operator: '=' });
    });

    it('keeps the operator of a y-inequality and of an implicit one', () => {
      const a = row('y < x^2');
      expect(a.inequalityOp).toBe('<');
      expect(a.error).toBeNull();
      const b = row('x^2 + y^2 >= 1');
      expect(b.inequalityOp).toBe('>=');
      expect(b.error).toBeNull();
    });

    it('draws a chained inequality as an indicator (> 0)', () => {
      const fn = row('1 < x^2 + y^2 < 4');
      expect(fn.inequalityOp).toBe('>');
      expect(fn.error).toBeNull();
      expect(evaluate(fn.ast!, { x: 1.5, y: 0 })).toBeGreaterThan(0);
      expect(evaluate(fn.ast!, { x: 3, y: 0 })).toBe(0);
    });

    it('substitutes slider values into the row', () => {
      const fn = row('a*x', ['a = 3']);
      expect(fn.error).toBeNull();
      expect(evalExpression(fn.ast!, 2)).toBe(6);
    });

    it('substitutes slider values into an implicit equation', () => {
      const fn = row('x^3 + y^3 = a', ['a = 2']);
      expect(fn.error).toBeNull();
      expect(fn.ast).toMatchObject({ type: 'BinaryOp', operator: '=' });
    });

    it('reports an error and no AST for malformed rows', () => {
      for (const raw of ['x +', 'x^2 + y^2 = (', '(1, 2, 3)']) {
        const fn = row(raw);
        expect(fn.error ?? (fn.ast === null && fn.paramX === null ? 'empty' : null)).not.toBeNull();
      }
    });
  });

  describe('rows with a {cond} domain', () => {
    function setup(...rows: string[]) {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      const comp = fixture.componentInstance;
      rows.forEach((raw, i) => {
        if (i > 0) comp.addFunction();
        comp.updateExpression(i, raw);
      });
      return comp;
    }
    const poi = (comp: GraphingCalculatorComponent) => {
      (comp as unknown as { recomputePointsOfInterest(): void }).recomputePointsOfInterest();
      return comp.interactionState.pointsOfInterest();
    };

    it('an edit that breaks the domain drops the old body, so f′ is not offered', () => {
      const comp = setup('y = x^2');
      expect(comp.derivatives()[0].ast).not.toBeNull();
      for (const raw of ['y = x^2 {', 'y = x^2 {}']) {
        comp.updateExpression(0, raw);
        expect(comp.functions()[0].error).not.toBeNull();
        expect(comp.functions()[0].bodyAst).toBeNull();
        expect(comp.derivatives()[0].ast).toBeNull();
      }
    });

    it('f′ of a gated row differentiates the body', () => {
      const comp = setup('y = x^2 {0 <= x <= 1}');
      expect(evalExpression(comp.derivatives()[0].ast!, 3)).toBe(6);
    });

    it.each([
      ['r = 1', 'thetaMin', 'thetaMax'],
      ['(cos(t), sin(t))', 'tMin', 'tMax'],
    ] as const)('%s: removing the domain restores the default range', (body, minKey, maxKey) => {
      const comp = setup(`${body} {0 <= t <= pi}`);
      const fn = () => comp.functions()[0];
      expect(fn()[maxKey]).toBe(String(Math.PI));
      comp.updateExpression(0, body);
      expect(fn()[minKey]).toBeUndefined();
      expect(fn()[maxKey]).toBeUndefined();

      comp.updateExpression(0, `${body} {0 <= t <= pi}`);
      comp.updateExpression(0, `${body} {t >= 1}`);
      expect(fn()[minKey]).toBe('1');
      expect(fn()[maxKey]).toBeUndefined();

      comp.updateExpression(0, `${body} {0 <= t <= pi}`);
      comp.updateExpression(0, `${body} {0 <= t <= pi`);
      comp.updateExpression(0, body);
      expect(fn()[maxKey]).toBeUndefined();
    });

    it('keeps a range typed in the range inputs', () => {
      const comp = setup('r = 1');
      comp.updateParamRange(0, 'thetaMax', '3');
      comp.updateExpression(0, 'r = 2');
      expect(comp.functions()[0].thetaMax).toBe('3');
    });

    it('skips points at excluded (strict) domain endpoints, keeps closed ones', () => {
      const near0 = (pts: { x: number; label: string }[]) =>
        pts.filter((p) => Math.abs(p.x) < 1e-6).map((p) => p.label);
      expect(near0(poi(setup('y = x {x > 0}')))).toEqual([]);
      expect(near0(poi(setup('y = x {x > 0}', 'y = -x {x < 0}')))).toEqual([]);
      expect(near0(poi(setup('y = x^2-1 {-1 < x < 1}')))).toEqual(['min of f1']);
      expect(poi(setup('y = x^2-1 {-1 < x < 1}')).some((p) => p.label === 'root of f1')).toBe(
        false,
      );
      expect(near0(poi(setup('y = x {x >= 0}')))).toEqual(['root of f1']);
    });

    it('evaluates bounds in the current angle unit and re-reads them on toggle', () => {
      const comp = setup('y = x {0 <= x <= sin(30)}');
      expect(comp.functions()[0].error).toBe('The domain is empty');
      comp.toggleAngleUnit();
      expect(comp.functions()[0].error).toBeNull();
      expect(comp.functions()[0].domain?.hi).toBeCloseTo(0.5, 12);
    });

    it('parses a 499-character row with a domain', () => {
      const raw = `${' '.repeat(492)}x {x>0}`;
      expect(raw.length).toBe(499);
      expect(setup(raw).functions()[0].error).toBeNull();
    });

    it('names an unknown identifier and flags an empty domain', () => {
      const comp = setup('y = x {x < 1 or x > 3}', 'y = x^2 {3 <= x <= 1}');
      expect(comp.functions()[0].error).toBe("Unknown name 'or': the domain can only use x");
      expect(comp.functions()[1].error).toBe('The domain is empty');
      expect(comp.functions()[1].ast).toBeNull();
    });

    it('blames the domain only when the integral leaves it', () => {
      const note = (comp: GraphingCalculatorComponent) =>
        comp.results().some((r) => r.notes?.some((n) => n.includes('only exists')));
      const inside = setup('y = sqrt(x) {-5 <= x <= 5}');
      inside.activateIntegral();
      expect(inside.activeIntegral()).toMatchObject({ a: -5, b: 5 });
      expect(note(inside)).toBe(false);
      const outside = setup('y = ln(x) {1 <= x <= 2}');
      outside.activateIntegral();
      outside.updateIntegralA('-1');
      expect(note(outside)).toBe(true);
    });

    it('follows a slider in a bound, and a slider row cannot have a domain', () => {
      const comp = setup('y = x {0 <= x <= a}', 'a = 2');
      expect(comp.functions()[0].domain?.hi).toBe(2);
      comp.paramSliders.setSliderValue(1, 5);
      comp.paramSliders.flush();
      expect(comp.functions()[0].domain?.hi).toBe(5);
      expect(setup('y = x {0 <= x <= a}').functions()[0].error).toBe('Add a slider for a');
      expect(setup('a = 2 {x > 0}').functions()[0].error).toBe("Sliders can't have a domain");
    });

    it('a braced row survives a share link', () => {
      const comp = setup('y = x^2 {0 <= x <= 1}');
      const shared = (comp as unknown as { buildShareState(): unknown }).buildShareState();
      const parsed = parseShareState(extractShareFragment(buildShareHash(shared as never))!);
      expect(parsed?.functions[0].raw).toBe('y = x^2 {0 <= x <= 1}');
    });

    describe('washers through the solid tool', () => {
      it('a line and a parabola seed a, b from the domain and give 2π/15', () => {
        const comp = setup('y = x {0 <= x <= 1}', 'y = x^2');
        comp.toggleSolidTool();
        const st = comp.solidToolState;
        expect(st.curveIndices()).toEqual([0, 1]);
        expect([st.aText(), st.bText()]).toEqual(['0', '1']);
        expect(st.result()!.volume).toBeCloseTo((2 * Math.PI) / 15, 6);
        st.setA('0.5');
        st.toggleCurve(1);
        st.toggleCurve(1);
        expect(st.aText()).toBe('0.5');
      });

      it('a gated lower semicircle uses its live branch', () => {
        const comp = setup('x^2+y^2=4 {y <= 0}');
        expect(comp.canUseWithTools(comp.functions()[0])).toBe(true);
        comp.toggleSolidTool();
        const st = comp.solidToolState;
        expect(st.curveIndices()).toEqual([0]);
        st.setA('-2');
        st.setB('2');
        expect(st.spec()!.curves[0].fn(0)).toBeCloseTo(-2, 9);
        expect(st.result()!.volume).toBeCloseTo((32 * Math.PI) / 3, 4);
      });

      it('an x = g(y) row seeds a, b from its y-domain', () => {
        const comp = setup('x = sqrt(y) {0 <= y <= 4}');
        comp.toggleSolidTool();
        const st = comp.solidToolState;
        expect(st.curveIndices()).toEqual([0]);
        expect(st.variable()).toBe('y');
        expect([st.aText(), st.bText()]).toEqual(['0', '4']);
        expect(st.result()!.volume).toBeCloseTo(8 * Math.PI, 4);
        st.setB('1');
        st.toggleCurve(0);
        st.toggleCurve(0);
        expect(st.bText()).toBe('1');
      });
    });
  });

  describe('canvas theme and export', () => {
    it('the theme toggle sets data-theme, aria-pressed, the 3D colour and redraws', async () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      const comp = fixture.componentInstance;
      const el = fixture.nativeElement as HTMLElement;
      const button = el.querySelector('button[aria-label="Dark theme"]') as HTMLButtonElement;
      expect(button.getAttribute('aria-pressed')).toBe('true');
      const dark3d = comp.solid3dColor();
      const rafSpy = vi.spyOn(globalThis, 'requestAnimationFrame');
      (comp as unknown as { renderRequested: boolean }).renderRequested = false;
      rafSpy.mockClear();

      button.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.documentElement.dataset['theme']).toBe('light');
      expect(button.getAttribute('aria-pressed')).toBe('false');
      expect(comp.canvasTheme.palette()).toBe(LIGHT_PALETTE);
      expect(comp.solid3dColor()).toBe(LIGHT_PALETTE.curve(comp.solidColor()));
      expect(comp.solid3dColor()).not.toBe(dark3d);
      expect(rafSpy).toHaveBeenCalled();
      const shared = (comp as unknown as { buildShareState(): object }).buildShareState();
      expect(shared).not.toHaveProperty('theme');
    });

    it('says why Download PNG did nothing while the 3D view is not ready', () => {
      const comp = TestBed.createComponent(GraphingCalculatorComponent).componentInstance;
      comp.addFunction();
      comp.updateExpression(1, 'x^2+y^2-4=0');
      comp.toggleSolidTool();
      expect(comp.solidToolState.curveIndices()).toEqual([1]);
      comp.solidToolState.setA('-2');
      comp.solidToolState.setB('2');
      comp.show3DSolid.set(true);
      comp.exportPng();
      expect(comp.shareNotice()).toBe('The 3D view is not ready to export.');
    });
  });

  describe('undo, autosave and share links', () => {
    const AUTOSAVE_KEY = 'graphing-calculator:autosave';
    const stateWith = (raw: string) => ({
      v: 3,
      functions: [{ raw, color: '#ff6b35', visible: true }],
      viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5 },
      tool: { active: null },
    });
    const savedRaw = () => parseShareState(localStorage.getItem(AUTOSAVE_KEY)!)?.functions[0].raw;
    const saveNow = (comp: GraphingCalculatorComponent) =>
      (comp as unknown as { saveNow(): void }).saveNow();

    it('restores the autosave when there is no link', () => {
      localStorage.setItem(AUTOSAVE_KEY, serializeShareState(stateWith('x^3')));
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      expect(fixture.componentInstance.functions()[0].raw).toBe('x^3');
    });

    it('a link opens over the autosave as an undo step and does not overwrite it unchanged', () => {
      localStorage.setItem(AUTOSAVE_KEY, serializeShareState(stateWith('x^3')));
      window.location.hash = buildShareHash(stateWith('cos(x)'));
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      const comp = fixture.componentInstance;
      expect(comp.functions()[0].raw).toBe('cos(x)');
      expect(comp.shareNotice()).toContain('Undo brings back your previous work');

      saveNow(comp);
      expect(savedRaw()).toBe('x^3');

      fixture.detectChanges();
      expect(comp.history.canUndo()).toBe(true);
      comp.undo();
      expect(comp.functions()[0].raw).toBe('x^3');
      comp.redo();
      comp.updateExpression(0, 'cos(2x)');
      comp.paramSliders.flush();
      saveNow(comp);
      expect(savedRaw()).toBe('cos(2x)');
    });

    it('a link pasted while open is fitted to the canvas like the initial one', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      const { viewport } = fixture.componentInstance;
      window.location.hash = buildShareHash({
        ...stateWith('x^3'),
        viewport: { xMin: -2, xMax: 2, yMin: -50, yMax: 50 },
      } as never);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      expect(fixture.componentInstance.functions()[0].raw).toBe('x^3');
      const unitX = 300 / (viewport.xMax - viewport.xMin);
      const unitY = 150 / (viewport.yMax - viewport.yMin);
      expect(unitX).toBeCloseTo(unitY, 6);
    });

    it('saves an angle-unit change on leaving the page', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      fixture.componentInstance.angleUnit.set('deg');
      fixture.destroy();
      expect(parseShareState(localStorage.getItem(AUTOSAVE_KEY)!)?.angle).toBe('deg');
    });

    it('an invalid link keeps the autosave', () => {
      localStorage.setItem(AUTOSAVE_KEY, serializeShareState(stateWith('x^3')));
      window.location.hash = '#s=not-valid-base64!!!';
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      expect(fixture.componentInstance.functions()[0].raw).toBe('x^3');
      expect(fixture.componentInstance.shareNotice()).toContain('Ignored an invalid share link');
    });

    it('drops a share fragment the router writes back after navigating', async () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      // The test platform's router never touches the real URL: put the fragment back by hand.
      history.replaceState(null, '', buildShareHash(stateWith('x^3')));
      await TestBed.inject(Router).navigateByUrl('/');
      expect(window.location.hash).toBe('');
      expect(fixture.componentInstance.functions()[0].raw).toBe('sin(x)');
    });

    it('the Undo and Redo buttons step through changes', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      const comp = fixture.componentInstance;
      const el = fixture.nativeElement as HTMLElement;
      const button = (name: string) =>
        el.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
      expect(button('Undo').disabled).toBe(true);
      comp.updateExpression(0, 'x^2');
      comp.paramSliders.flush();
      fixture.detectChanges();
      expect(button('Undo').disabled).toBe(false);
      button('Undo').click();
      fixture.detectChanges();
      expect(comp.functions()[0].raw).toBe('sin(x)');
      button('Redo').click();
      expect(comp.functions()[0].raw).toBe('x^2');
    });
  });

  describe('row feedback', () => {
    it('hides a row error while typing and shows it on blur', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      const comp = fixture.componentInstance;
      const el = fixture.nativeElement as HTMLElement;
      comp.updateExpression(0, '2*');
      comp.paramSliders.flush();
      fixture.detectChanges();
      expect(comp.functions()[0].error).toBeTruthy();
      expect(el.querySelector('#fn-error-0')).toBeNull();
      comp.onInputBlur();
      fixture.detectChanges();
      expect(el.querySelector('#fn-error-0')?.textContent).toContain('incomplete');
    });

    it('offers examples while every row is empty', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      const comp = fixture.componentInstance;
      const el = fixture.nativeElement as HTMLElement;
      const examples = () =>
        el.querySelectorAll<HTMLButtonElement>('[aria-label="Examples"] button');
      expect(examples().length).toBe(0);
      comp.updateExpression(0, '');
      comp.paramSliders.flush();
      fixture.detectChanges();
      expect(examples().length).toBe(3);
      examples()[0].click();
      comp.paramSliders.flush();
      expect(comp.functions()[0].raw).toBe('x^2 + y^2 = 4');
    });

    it('the integral tool integrates the curve picked in its radio group', () => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      const comp = fixture.componentInstance;
      comp.updateExpression(0, 'y=x^2');
      comp.addFunction();
      comp.updateExpression(1, 'y=x+1');
      comp.paramSliders.flush();
      comp.activateIntegral();
      fixture.detectChanges();
      const radios = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>(
        '[aria-label="Curve to integrate"] input[type="radio"]',
      );
      expect(radios.length).toBe(2);
      expect(radios[0].checked).toBe(true);
      radios[1].click();
      expect(comp.activeIntegral()!.fnIndex).toBe(1);
    });

    it('the default end of a polar range follows the angle unit', () => {
      const comp = TestBed.createComponent(GraphingCalculatorComponent).componentInstance;
      expect(comp.turnText()).toBe('2*pi');
      comp.toggleAngleUnit();
      expect(comp.turnText()).toBe('360');
    });
  });

  describe('state and flow fixes', () => {
    const flush = (comp: GraphingCalculatorComponent) => comp.paramSliders.flush();
    const setup = (...raws: string[]) => {
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      const comp = fixture.componentInstance;
      raws.forEach((raw, i) => {
        if (i > 0) comp.addFunction();
        comp.updateExpression(i, raw);
      });
      flush(comp);
      fixture.detectChanges();
      return { fixture, comp };
    };
    const share = (comp: GraphingCalculatorComponent) =>
      (comp as unknown as { buildShareState(): ShareState }).buildShareState();

    it('θ/t ranges survive share links, autosave and undo/redo', () => {
      const { fixture, comp } = setup('r=t', '(cos(t), sin(t))');
      comp.updateParamRange(0, 'thetaMax', '10');
      comp.updateParamRange(1, 'tMin', '-pi');
      fixture.detectChanges();
      const shared = parseShareState(serializeShareState(share(comp)))!;
      expect(shared.functions[0].thetaMax).toBe('10');
      expect(shared.functions[1].tMin).toBe('-pi');

      comp.history.checkpoint();
      comp.addFunction();
      fixture.detectChanges();
      comp.undo();
      expect(comp.functions()[0].thetaMax).toBe('10');
      comp.redo();
      expect(comp.functions()[0].thetaMax).toBe('10');
      expect(comp.functions()[1].tMin).toBe('-pi');

      (comp as unknown as { saveNow(): void }).saveNow();
      fixture.destroy();
      const again = TestBed.createComponent(GraphingCalculatorComponent);
      again.detectChanges();
      expect(again.componentInstance.functions()[0].thetaMax).toBe('10');
    });

    it('a range edit is an undo step', () => {
      const { fixture, comp } = setup('r=t');
      comp.history.checkpoint();
      comp.updateParamRange(0, 'thetaMax', 'pi');
      fixture.detectChanges();
      expect(comp.history.canUndo()).toBe(true);
      comp.undo();
      expect(comp.functions()[0].thetaMax).toBeUndefined();
    });

    it('converts typed θ/t ranges with the angle unit, but not a brace domain', () => {
      const { comp } = setup('r=2cos(t)', '(cos(t), sin(t))', 'r=1 {0<=t<=pi}');
      comp.updateParamRange(0, 'thetaMax', 'pi');
      comp.updateParamRange(1, 'tMin', '-pi/2');
      comp.toggleAngleUnit();
      expect(comp.functions()[0].thetaMax).toBe('180');
      expect(comp.functions()[1].tMin).toBe('-90');
      expect(comp.functions()[2].thetaMax).not.toBe('180');
      comp.toggleAngleUnit();
      expect(comp.functions()[0].thetaMax).toBe('pi');
      expect(comp.functions()[1].tMin).toBe('-pi/2');
    });

    it('an invalid θ max shows an error and the default range is used', () => {
      const { comp } = setup('r=t');
      comp.updateParamRange(0, 'thetaMax', 'a*b*c');
      const fn = comp.functions()[0];
      expect(comp.paramRangeError(fn, 'thetaMax')).toContain('Enter a number');
      expect(comp.paramRangeError(fn, 'thetaMin')).toBeNull();
      expect((comp as any).evalRange(fn.thetaMax, 7)).toBe(7);
    });

    it('evaluates r(θ) for polar rows, skips implicit rows and flags an invalid point', () => {
      const { comp } = setup('r=1+cos(t)', 'x^2+y^2=1', 'x^2+1');
      expect(comp.evalResults()).toEqual([
        { fnIndex: 0, color: comp.functions()[0].color, label: 'f1: r(θ = 0)', value: '2' },
        { fnIndex: 2, color: comp.functions()[2].color, label: 'f3(0)', value: '1' },
      ]);
      expect(comp.evalPointError()).toBeNull();
      comp.evalPoint.set('a*b*c');
      expect(comp.evalResults()).toEqual([]);
      expect(comp.evalPointError()).toContain('Enter a number');
    });

    it('an invalid or empty integral bound hides the stale result', () => {
      const { comp } = setup('x^2');
      comp.activateIntegral();
      comp.updateIntegralA('0');
      comp.updateIntegralB('1');
      expect(comp.results().length).toBeGreaterThan(0);
      comp.updateIntegralB('x');
      expect(comp.results()).toEqual([]);
      expect(comp.limitError('integralB')).toBeTruthy();
      comp.updateIntegralB('');
      expect(comp.results()).toEqual([]);
      comp.updateIntegralB('3');
      expect(comp.results()[0].value).toContain('9');
    });

    it('an invalid area bound hides the stale result; a > b shows no centroid', () => {
      const { comp } = setup('x^2');
      comp.activateMultiArea();
      comp.updateMultiAreaA('1');
      comp.updateMultiAreaB('2');
      expect(comp.results().some((r) => r.label === 'Centroid')).toBe(true);
      comp.updateMultiAreaB('infinity');
      expect(comp.results()).toEqual([]);
      comp.updateMultiAreaB('0');
      expect(comp.results().some((r) => r.label === 'Centroid')).toBe(false);
    });

    it('identical curves give a zero-area centroid text, not "undefined"', () => {
      const { comp } = setup('x', 'x');
      comp.activateMultiArea();
      comp.updateMultiAreaA('0');
      comp.updateMultiAreaB('1');
      const c = comp.results().find((r) => r.label === 'Centroid');
      expect(c?.value).toBe('none (the region has zero area)');
    });

    it('the area tool says which branch of an implicit conic it uses', () => {
      const { comp } = setup('x^2+y^2=1');
      comp.activateMultiArea();
      const notes = comp.results()[0].notes ?? [];
      expect(notes.some((n) => /^f1 is an implicit curve: only its branch y = /.test(n))).toBe(
        true,
      );
    });

    it('a link that forces a curve type the text cannot take reads the text as typed', () => {
      window.location.hash = buildShareHash({
        v: 3,
        functions: [
          { raw: 'x^2+y^2=1', color: '#ff6b35', visible: true, mode: 'explicit' },
          { raw: 'x=y^2', color: '#00ff88', visible: true, mode: 'implicit' },
        ],
        viewport: { xMin: -5, xMax: 5, yMin: -5, yMax: 5 },
        tool: { active: null },
      });
      const fixture = TestBed.createComponent(GraphingCalculatorComponent);
      fixture.detectChanges();
      const [circle, forced] = fixture.componentInstance.functions();
      expect(circle.modeOverride).toBeUndefined();
      expect(circle.mode).toBe('implicit');
      expect(circle.error).toBeNull();
      expect(forced.modeOverride).toBe('implicit');
      expect(forced.mode).toBe('implicit');
    });

    it('editing a row resets the points-of-interest cursor', () => {
      const { fixture, comp } = setup('x^2-1');
      comp.interactionState.setPoints([
        { x: -1, y: 0, label: 'a' },
        { x: 0, y: -1, label: 'b' },
        { x: 1, y: 0, label: 'c' },
      ] as never);
      comp.interactionState.activeIndex.set(1);
      comp.updateExpression(0, '(x-1)*(x-2)*(x-3)');
      flush(comp);
      fixture.detectChanges();
      expect(comp.interactionState.activeIndex()).toBeNull();
    });

    it('drops the 3D view flag when the solid has no result', () => {
      const { fixture, comp } = setup('sqrt(x)');
      comp.toggleSolidTool();
      comp.solidToolState.setA('0');
      comp.solidToolState.setB('4');
      comp.show3DSolid.set(true);
      fixture.detectChanges();
      expect(comp.show3DSolid()).toBe(true);
      comp.solidToolState.setB('-5');
      fixture.detectChanges();
      expect(comp.show3DSolid()).toBe(false);
    });

    it('keeps the sheet-inset shift proportional to the canvas height on resize', () => {
      const { comp } = setup('x');
      const c = comp as any;
      const parent = c.canvasRef().nativeElement.parentElement as HTMLElement;
      const size = (w: number, h: number) => {
        Object.defineProperty(parent, 'clientWidth', { configurable: true, value: w });
        Object.defineProperty(parent, 'clientHeight', { configurable: true, value: h });
        c.measureCanvas();
      };
      size(390, 844);
      const v = comp.viewport;
      const u = 20 / 390;
      v.xMin = -10;
      v.xMax = 10;
      v.yMin = (-844 / 2) * u;
      v.yMax = (844 / 2) * u;
      v.shiftForBottomInset(0, 0.5, 390, 844);
      c.appliedInsetFrac = 0.5;
      c.targetInsetFrac = () => 0.5;
      size(844, 390);
      expect((v.yMin + v.yMax) / 2).toBeCloseTo(-(0.5 * 390 * u) / 2, 9);
      size(390, 844);
      expect((v.yMin + v.yMax) / 2).toBeCloseTo(-(0.5 * 844 * u) / 2, 9);
    });

    it('does not take the sheet inset as applied before the canvas has a size', () => {
      const comp = TestBed.createComponent(GraphingCalculatorComponent).componentInstance as any;
      comp.targetInsetFrac = () => 0.16;
      comp.syncSheetInset();
      expect(comp.appliedInsetFrac).toBe(0);
    });
  });
});

describe('bottom sheet geometry', () => {
  it('keeps the peek at a fixed height that fits the layout', () => {
    expect(sheetHeightPx('peek', 800)).toBe(PEEK_SHEET_PX);
    expect(sheetHeightPx('peek', 100)).toBe(100);
    expect(sheetHeightPx('half', 800)).toBe(400);
    expect(sheetHeightPx('full', 1000)).toBeCloseTo(920);
  });

  it('re-centres for the peek height and caps the larger snaps at half', () => {
    const ui = TestBed.runInInjectionContext(() => new UiLayoutState());
    expect(ui.sheetCoverFraction(PEEK_SHEET_PX * 4)).toBeCloseTo(0.25);
    expect(ui.sheetCoverFraction(0)).toBe(0);
    ui.setSheet('full');
    expect(ui.sheetCoverFraction(800)).toBe(0.5);
  });
});
