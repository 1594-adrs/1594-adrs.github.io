import { formatValue } from '../../utils/format-value';
import { exponentNote } from '../../utils/result-format';
import { Component, ChangeDetectionStrategy, computed, inject } from '@angular/core';
import { MathInput } from '../math-input/math-input';
import { IntegralFormulaComponent } from '../integral-formula/integral-formula.component';
import { SolidToolState } from '../../state/solid-tool.state';
import { CanvasThemeState } from '../../state/canvas-theme.state';
import type { CrossSectionShape, SolidMethod } from '../../engine/solids/solid.types';

const METHOD_GUIDANCE: Record<SolidMethod, string> = {
  'disk-washer':
    'Slices perpendicular to the axis. Use when the axis is parallel to the variable (y = k with f(x)).',
  shell:
    'Cylindrical shells parallel to the axis. Use when the axis is perpendicular to the variable (x = k with f(x)).',
  'cross-section': 'Known shapes standing on the region. V = ∫ A(x) dx.',
};

const SHAPE_LABELS: Record<CrossSectionShape, string> = {
  square: 'Square',
  rectangle: 'Rectangle',
  'equilateral-triangle': 'Equilateral triangle',
  'right-isosceles-leg': 'Right isosceles (leg on base)',
  'right-isosceles-hypotenuse': 'Right isosceles (hypotenuse on base)',
  semicircle: 'Semicircle',
};

/**
 * Tool panel for "solids by integration": method selection, curve/bounds/axis inputs, inline
 * validation, the volume result, and the sweep (Play/Pause/Reset) controls. Reads/writes
 * everything through the injected SolidToolState (provided by the calculator component).
 */
@Component({
  selector: 'app-solid-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IntegralFormulaComponent, MathInput],
  templateUrl: './solid-panel.component.html',
  styleUrl: './solid-panel.component.css',
})
export class SolidPanelComponent {
  state = inject(SolidToolState);
  limitNote = computed(() => exponentNote(this.state.aText(), this.state.bText()));
  private theme = inject(CanvasThemeState, { optional: true });

  curveColor(color: string): string {
    return this.theme?.palette().curve(color) ?? color;
  }

  methods: SolidMethod[] = ['disk-washer', 'shell', 'cross-section'];
  shapes: CrossSectionShape[] = [
    'square',
    'rectangle',
    'equilateral-triangle',
    'right-isosceles-leg',
    'right-isosceles-hypotenuse',
    'semicircle',
  ];

  methodGuidance(method: SolidMethod): string {
    return METHOD_GUIDANCE[method];
  }

  shapeLabel(shape: CrossSectionShape): string {
    return SHAPE_LABELS[shape];
  }

  formatVolume(v: number): string {
    return formatValue(v);
  }

  axisPrefix(): string {
    return this.state.axisOrientation() === 'horizontal' ? 'y =' : 'x =';
  }

  sweepValueText(): string {
    const t = this.state.sweepT();
    const variable = this.state.variable();
    const area = this.state.sweepArea();
    if (t === null) return 'not set';
    const areaText = area === null ? 'undefined' : formatValue(area);
    return `${variable} = ${formatValue(t)}, A = ${areaText}`;
  }

  onSweepInput(value: string): void {
    const num = parseFloat(value);
    if (!Number.isNaN(num)) this.state.setSweepT(num);
  }

  togglePlay(): void {
    if (this.state.playing()) this.state.pause();
    else this.state.play();
  }
}
