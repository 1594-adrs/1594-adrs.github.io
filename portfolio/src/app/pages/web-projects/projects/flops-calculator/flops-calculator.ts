import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  PLATFORM_ID,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { fromEvent } from 'rxjs';
import { IconComponent } from '../../../../shared/icons/icon.component';
import { ArchitectureSection } from './sections/architecture-section';
import { BudgetSection } from './sections/budget-section';
import { LearningRateSection } from './sections/learning-rate-section';
import { LossSection } from './sections/loss-section';
import { MethodSection } from './sections/method-section';
import { RunSection } from './sections/run-section';
import { count, duration, money, sci } from './engine/format';
import { EXAMPLES } from './state/examples';
import { FlopsState } from './state/flops-state';
import { buildShareHash, extractShareFragment, parseShareState } from './state/share';
import { TOUR } from './state/tour';

/** Rules every section uses: unscoped, so the page carries them once instead of once per section. */
@Component({
  selector: 'app-flops-shared-styles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  styleUrl: './flops-shared.css',
  encapsulation: ViewEncapsulation.None,
})
export class FlopsSharedStyles {}

@Component({
  selector: 'app-flops-calculator',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    IconComponent,
    FlopsSharedStyles,
    BudgetSection,
    LossSection,
    ArchitectureSection,
    RunSection,
    LearningRateSection,
    MethodSection,
  ],
  providers: [FlopsState],
  templateUrl: './flops-calculator.html',
  styleUrl: './flops-calculator.css',
})
export class FlopsCalculator {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly fs = inject(FlopsState);
  readonly examples = EXAMPLES;
  readonly tour = TOUR;
  readonly tourStep = signal<number | null>(null);
  readonly status = signal('');
  readonly sections = [
    { id: 'budget', label: 'Budget' },
    { id: 'loss', label: 'Loss' },
    { id: 'architecture', label: 'Architecture' },
    { id: 'run', label: 'Hardware and cost' },
    { id: 'learning-rate', label: 'Learning rate' },
    { id: 'method', label: 'Method' },
  ];

  readonly active = signal('budget');
  private readonly toc = viewChild<ElementRef<HTMLElement>>('toc');

  readonly plan = computed(() => {
    const { N, D, C } = this.fs.plan();
    const run = this.fs.run();
    const loss = this.fs.planLoss();
    return [
      { label: 'Params', value: count(N), extra: false },
      { label: 'Tokens', value: count(D), extra: false },
      { label: 'FLOP', value: sci(C), extra: false },
      { label: 'Loss', value: loss > 0 ? sci(loss, 3) : '—', extra: true },
      { label: 'Time', value: duration(run.seconds), extra: true },
      { label: 'Cost', value: money(run.cost), extra: false },
    ];
  });

  /** Read before the router can rewrite the URL. */
  private readonly sharedFragment = this.isBrowser ? extractShareFragment(location.hash) : null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const spy = new IntersectionObserver(
        (entries) => {
          const hit = entries.find((e) => e.isIntersecting);
          if (hit) this.setActive(hit.target.id);
        },
        { rootMargin: '-25% 0px -74% 0px' },
      );
      for (const s of this.sections) {
        const el = document.getElementById(s.id);
        if (el) spy.observe(el);
      }
      destroyRef.onDestroy(() => spy.disconnect());
    });
    const router = inject(Router);
    afterNextRender(() => {
      this.restore(this.sharedFragment);
      fromEvent(window, 'hashchange')
        .pipe(takeUntilDestroyed(destroyRef))
        .subscribe(() => this.restore(extractShareFragment(location.hash)));
      // The router writes the URL back, fragment included, after a hash change.
      router.events.pipe(takeUntilDestroyed(destroyRef)).subscribe((e) => {
        if (e instanceof NavigationEnd && extractShareFragment(location.hash)) this.clearHash();
      });
    });
  }

  private restore(fragment: string | null): void {
    if (!fragment) return;
    const restored = parseShareState(fragment);
    if (restored) this.fs.state.set(restored);
    this.status.set(
      restored ? 'Loaded the shared calculation.' : 'The shared link could not be read.',
    );
    this.clearHash();
  }

  private clearHash(): void {
    history.replaceState(history.state, '', location.pathname + location.search);
  }

  /** Marks the section in view and keeps its link visible in the scrolling bar on phones. */
  private setActive(id: string): void {
    this.active.set(id);
    const nav = this.toc()?.nativeElement;
    const link = nav?.querySelector<HTMLElement>(`[href="#${id}"]`);
    if (nav && link) nav.scrollTo({ left: link.offsetLeft - nav.offsetLeft - 16 });
  }

  loadExample(id: string): void {
    const ex = this.examples.find((e) => e.id === id);
    if (!ex) return;
    this.fs.reset();
    this.fs.patch(ex.patch());
    this.status.set(`Loaded ${ex.label}.`);
  }

  reset(): void {
    this.fs.reset();
    this.tourStep.set(null);
    this.status.set('Reset to the defaults.');
  }

  goTo(id: string): void {
    if (!this.isBrowser) return;
    const el = document.getElementById(id);
    const content = el?.closest('.content');
    // The estimated heights of sections not rendered yet would make the jump miss its target.
    content?.classList.add('jumping');
    addEventListener('scrollend', () => content?.classList.remove('jumping'), { once: true });
    (el?.querySelector<HTMLElement>('h2') ?? el)?.focus({ preventScroll: true });
    // Two frames: the charts just rendered measure their width and change height in the first one.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => el?.scrollIntoView({ block: 'start' })),
    );
  }

  startTour(): void {
    this.fs.reset();
    this.showStep(0);
  }

  showStep(i: number): void {
    const step = this.tour[i];
    if (!step) return;
    if (step.patch) this.fs.patch(step.patch());
    this.tourStep.set(i);
    this.goTo(step.target);
  }

  endTour(): void {
    this.tourStep.set(null);
  }

  async copyLink(): Promise<void> {
    if (!this.isBrowser) return;
    const url = location.origin + location.pathname + buildShareHash(this.fs.state());
    try {
      await navigator.clipboard.writeText(url);
      this.status.set('Link copied to the clipboard.');
    } catch {
      window.prompt('Copy this link:', url);
    }
  }
}
