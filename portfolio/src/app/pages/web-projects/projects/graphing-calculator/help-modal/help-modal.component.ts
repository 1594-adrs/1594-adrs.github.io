import {
  Component,
  ChangeDetectionStrategy,
  output,
  ElementRef,
  inject,
  AfterViewInit,
  viewChild,
} from '@angular/core';

@Component({
  selector: 'app-help-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'onEscapeKey()',
    '(document:keydown.tab)': 'onTabKey($event)',
    '(document:keydown.shift.tab)': 'onTabKey($event)',
  },
  template: `
    <div
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      (click)="close.emit()"
    >
      <div
        class="modal-content"
        aria-labelledby="modal-title"
        tabindex="-1"
        (click)="$event.stopPropagation()"
        #modalContent
      >
        <button class="modal-close" (click)="close.emit()" aria-label="Close help">&times;</button>
        <h2 class="modal-title" id="modal-title">Help</h2>

        <section class="help-section">
          <h3>Getting started</h3>
          <p>
            Type one expression per row. The calculator detects the curve type and shows it on the
            letter button of the row: y = x^2 (y), x = y^2 (x), x^2 + y^2 = 4 (=), (cos(t), sin(t))
            (t) and r = 1 + cos(θ) (r). Tap that button to force another type.
          </p>
          <p>
            Your work is saved in this browser as you go. Opening a shared link replaces it, and
            Undo brings your previous graph back.
          </p>
        </section>

        <section class="help-section">
          <h3>Toolbar</h3>
          <dl class="help-grid">
            <dt>Undo, Redo</dt>
            <dd>Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y. Removing a row can be undone too.</dd>
            <dt>rad, deg</dt>
            <dd>Angle unit for sin, cos, tan and their inverses. f′ needs rad.</dd>
            <dt>Keyboard</dt>
            <dd>Opens the math keyboard (powers, roots, π, θ, piecewise cases).</dd>
            <dt>Copy link</dt>
            <dd>Copies a link with the rows, the view and the open tool.</dd>
            <dt>Sun, moon</dt>
            <dd>
              Light or dark theme, next to Help. It follows your system until you pick one, and
              remembers your choice. Downloaded PNGs use the current theme.
            </dd>
          </dl>
        </section>

        <section class="help-section">
          <h3>Rows</h3>
          <dl class="help-grid">
            <dt>Dot</dt>
            <dd>Shows or hides the curve. The square next to it changes its colour.</dd>
            <dt>Arrows</dt>
            <dd>Move the row (also Alt+↑ / Alt+↓, or drag the row with a mouse).</dd>
            <dt>f′</dt>
            <dd>Plots the derivative of a y = f(x) row as a dashed curve, with its formula.</dd>
            <dt>Table</dt>
            <dd>Table of values for the row.</dd>
            <dt>a = 1</dt>
            <dd>
              Makes a slider. Other letters in a row (not x, y, t, r, e, θ) become parameters, with
              an "add slider" button.
            </dd>
          </dl>
          <p>
            Domain: end a row with one condition in braces and the curve only exists there, for
            every tool: y = 3+2x-x^2 &#123;-1 &lt;= x &lt;= 3&#125;. Polar and parametric rows read
            it as the θ or t range.
          </p>
        </section>

        <section class="help-section">
          <h3>Tools</h3>
          <dl class="help-grid">
            <dt>Integral</dt>
            <dd>
              Definite integral of the curve you pick in the list, between a and b. Includes Riemann
              sums. Polar rows give ½∫ r² dθ.
            </dd>
            <dt>Area</dt>
            <dd>Area between the ticked curves, with each region and intersection listed.</dd>
            <dt>Solids</dt>
            <dd>
              Volume by disk / washer, shell or cross-sections, with the formula and a 2D or 3D
              view.
            </dd>
            <dt>Conics</dt>
            <dd>
              Builds a circle, ellipse, parabola or hyperbola. A typed conic such as x^2/4 + y^2 = 1
              is recognised and gets its properties listed.
            </dd>
            <dt>Calculus</dt>
            <dd>
              Limits (also at inf, -inf and one-sided), Newton's method, Taylor polynomials,
              differential equations y′ = f(x, y) and series.
            </dd>
          </dl>
          <p>Bounds accept expressions: pi, e/2, sqrt(2), 2*pi.</p>
        </section>

        <section class="help-section">
          <h3>Graph</h3>
          <dl class="help-grid">
            <dt>+ / −</dt>
            <dd>Zoom (or pinch, or the scroll wheel).</dd>
            <dt>Arrow keys</dt>
            <dd>Pan (or drag).</dd>
            <dt>R</dt>
            <dd>Reset the view.</dd>
            <dt>P</dt>
            <dd>Cycle points of interest: roots, extrema, intersections.</dd>
            <dt>T, N</dt>
            <dd>Tangent and normal line at the traced point.</dd>
            <dt>Esc</dt>
            <dd>Clear pinned labels.</dd>
          </dl>
          <p>
            Hover a curve with a mouse, or hold a finger on it, to trace it. In the 3D view, drag to
            rotate and scroll or pinch to zoom.
          </p>
        </section>

        <section class="help-section">
          <h3>Functions and constants</h3>
          <p class="help-mono">
            sin cos tan sec csc cot, asin acos atan, sinh cosh tanh and inverses, sqrt cbrt abs, ln
            log (base 10), floor ceil round sign, min max mod (2 arguments), pi π e
          </p>
          <p>
            if(c, a, b) is a where c holds and b elsewhere; if(c, a) leaves a gap. Conditions use
            &lt; &lt;= &gt; &gt;= == != and can be chained: if(0 &lt;= x &lt; 1, x^2, 1). The cases
            key in the "x y" keyboard tab builds a piecewise block.
          </p>
        </section>
      </div>
    </div>
  `,
  styles: [
    `
      .modal-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.6);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: var(--z-nav);
      }
      .modal-content {
        background: var(--color-bg-card);
        color: var(--color-text);
        border: 1px solid var(--color-border-control);
        border-radius: 10px;
        box-shadow: 0 12px 40px var(--color-shadow);
        max-width: 560px;
        width: calc(100% - 24px);
        max-height: min(85vh, 85dvh);
        overflow-y: auto;
        padding: 1.25rem 1.5rem 1.5rem;
        font-family:
          Inter,
          -apple-system,
          BlinkMacSystemFont,
          'Segoe UI',
          sans-serif;
        font-size: 13px;
        line-height: 1.5;
      }
      .modal-content:focus {
        outline: none;
      }
      .modal-close {
        position: sticky;
        float: right;
        top: 0;
        width: 32px;
        height: 32px;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 0;
        background: var(--color-bg-card);
        border: 1px solid var(--color-border-control);
        border-radius: 50%;
        color: var(--color-text-muted);
        font-size: 18px;
        line-height: 1;
        cursor: pointer;
      }
      .modal-close:hover {
        color: var(--color-text);
        border-color: var(--color-text-muted);
      }
      .modal-close:focus-visible {
        outline: 2px solid var(--color-primary);
        outline-offset: 2px;
      }
      .modal-title {
        margin: 0 0 0.75rem;
        font-size: 16px;
        font-weight: 600;
      }
      .help-section {
        margin-top: 1rem;
        padding-top: 0.75rem;
        border-top: 1px solid var(--color-border);
      }
      .help-section h3 {
        margin: 0 0 0.5rem;
        font-size: 13px;
        font-weight: 600;
        color: var(--color-primary);
      }
      .help-section p {
        margin: 0.5rem 0 0;
        color: var(--color-text-muted);
        max-width: 68ch;
      }
      .help-grid {
        display: grid;
        grid-template-columns: max-content 1fr;
        gap: 0.35rem 1rem;
        margin: 0;
      }
      .help-grid dt {
        color: var(--color-text);
        font-family: var(--font-family);
        font-size: 12px;
        padding-top: 1px;
      }
      .help-grid dd {
        margin: 0;
        color: var(--color-text-muted);
      }
      .help-mono {
        font-family: var(--font-family);
        font-size: 12px;
      }
      @media (pointer: coarse) {
        .modal-close {
          width: 44px;
          height: 44px;
        }
      }
      @media (max-width: 420px) {
        .modal-content {
          padding: 1rem;
        }
        .help-grid {
          grid-template-columns: 1fr;
          gap: 0 0;
        }
        .help-grid dd {
          margin-bottom: 0.4rem;
        }
      }
    `,
  ],
})
export class HelpModalComponent implements AfterViewInit {
  close = output<void>();

  private modalContent = viewChild<ElementRef<HTMLElement>>('modalContent');
  private el = inject(ElementRef);

  ngAfterViewInit(): void {
    const modal = this.modalContent()?.nativeElement;
    if (modal) {
      modal.focus();
    }
  }

  onEscapeKey(): void {
    this.close.emit();
  }

  onTabKey(event: Event): void {
    const keyboardEvent = event as KeyboardEvent;
    const modal = this.el.nativeElement.querySelector('.modal-content') as HTMLElement | null;
    if (!modal) return;
    const focusable = modal.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (keyboardEvent.shiftKey) {
      if (document.activeElement === first || document.activeElement === modal) {
        keyboardEvent.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last) {
        keyboardEvent.preventDefault();
        first.focus();
      }
    }
  }
}
