import {
  Component,
  ChangeDetectionStrategy,
  DestroyRef,
  ElementRef,
  NgZone,
  afterNextRender,
  inject,
  viewChildren,
} from '@angular/core';
import { Eye } from '../../../../shared/components/eye/eye';
import { PROFILE } from '../../../../shared/data/portfolio.data';
import { MONOGRAM_ASCII } from '../../../../shared/data/monogram';
import { startHeroParallax } from './hero-parallax';

@Component({
  selector: 'app-hero-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './hero-section.html',
  styleUrls: ['./hero-section.css'],
  imports: [Eye],
})
export class HeroSection {
  monogram = MONOGRAM_ASCII;

  name = PROFILE.shortName;
  // Keep the last two words ("Full Stack") from wrapping onto separate lines.
  role = PROFILE.role.replace(/ (?=\S+$)/, '\u00a0');
  tagline = PROFILE.tagline;
  availability = PROFILE.availability;
  resumeUrl = PROFILE.resumeUrl;

  private depthLayers = viewChildren<ElementRef<HTMLElement>>('depthLayer');

  constructor() {
    const zone = inject(NgZone);
    let stop: (() => void) | null = () => {};
    afterNextRender(() => {
      if (!stop) return;
      const layers = () => this.depthLayers().map((ref) => ref.nativeElement);
      stop = zone.runOutsideAngular(() => startHeroParallax(layers, window));
    });
    inject(DestroyRef).onDestroy(() => {
      stop?.();
      stop = null;
    });
  }
}
