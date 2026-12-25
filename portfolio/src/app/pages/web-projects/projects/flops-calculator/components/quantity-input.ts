import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { count, parseQuantity, sci } from '../engine/format';

let nextId = 0;

/** Text field for large positive numbers: accepts 3.8e25, 405B, 15.6T or 1,000,000. Commits on change. */
@Component({
  selector: 'app-quantity-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="q-label" [for]="id">{{ label() }}</label>
    <input
      class="q-input"
      [id]="id"
      type="text"
      inputmode="decimal"
      autocomplete="off"
      spellcheck="false"
      [value]="text()"
      [attr.aria-invalid]="error() ? 'true' : null"
      [attr.aria-describedby]="id + '-hint'"
      (input)="text.set($any($event.target).value)"
      (change)="commit()"
      (keydown.enter)="commit()"
    />
    <span class="q-hint" [id]="id + '-hint'" [class.q-error]="error()">
      {{ error() ?? readable() }}
    </span>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 0.3rem;
      min-width: 0;
    }
    .q-label {
      font-size: var(--font-size-xs);
      line-height: 1.4;
      color: var(--color-text-muted);
    }
    .q-input {
      min-height: 44px;
      padding: 0 0.75rem;
      background: var(--color-bg-dark);
      color: var(--color-text);
      border: 1px solid var(--color-border-control);
      font: inherit;
      font-size: var(--font-size-base);
      width: 100%;
    }
    .q-input:hover {
      border-color: var(--color-text-muted);
    }
    .q-input[aria-invalid='true'] {
      border-color: var(--color-corruption);
    }
    .q-hint {
      font-size: var(--font-size-xs);
      color: var(--color-text-muted);
      overflow-wrap: anywhere;
      line-height: 1.4;
      align-self: start;
    }
    .q-error {
      color: #ff6b8a;
    }
  `,
})
export class QuantityInput {
  readonly label = input.required<string>();
  readonly value = input.required<number>();
  readonly min = input(Number.MIN_VALUE);
  readonly max = input(1e40);
  readonly unit = input('');
  readonly integer = input(false);
  readonly allowZero = input(false);
  readonly digits = input(6);
  readonly valueChange = output<number>();

  readonly id = `q-${nextId++}`;
  readonly text = signal('');
  readonly error = signal<string | null>(null);
  readonly readable = computed(() => {
    const v = this.value();
    if (v === 0 && this.allowZero()) return 'Off';
    if (v >= 0.01 && v < 1e4) return this.unit();
    const short = count(v);
    const long = sci(v, 3);
    const text = v < 1 || short === long ? long : `${short} = ${long}`;
    return `${text} ${this.unit()}`.trim();
  });

  private readonly shown = computed(() =>
    String(Number(this.value().toPrecision(this.digits()))).replace('e+', 'e'),
  );

  constructor() {
    effect(() => {
      this.value();
      this.text.set(this.shown());
      this.error.set(null);
    });
  }

  commit(): void {
    const raw = this.text().trim();
    // The shown text is rounded: committing it untouched would change the value.
    if (raw === this.shown()) {
      this.error.set(null);
      return;
    }
    if (this.allowZero() && (raw === '' || raw === '0')) {
      this.error.set(null);
      this.valueChange.emit(0);
      return;
    }
    const v = parseQuantity(raw);
    if (v === null) {
      this.error.set('Enter a positive number, such as 3.8e25, 405B or 15.6T.');
      return;
    }
    if (v < this.min() || v > this.max()) {
      this.error.set(`Enter a value between ${sci(this.min())} and ${sci(this.max())}.`);
      return;
    }
    this.error.set(null);
    this.valueChange.emit(this.integer() ? Math.round(v) : v);
  }
}
