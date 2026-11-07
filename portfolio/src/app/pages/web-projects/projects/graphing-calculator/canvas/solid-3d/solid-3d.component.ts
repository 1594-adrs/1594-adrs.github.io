import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  viewChild,
  AfterViewInit,
  OnDestroy,
  NgZone,
  inject,
  input,
  effect,
  signal,
  PLATFORM_ID,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { SolidScene } from './solid-scene';
import { buildSolidGeometry, solidMeshNotice, type SolidMeshNotice } from './solid-mesh-builder';
import { buildSliceGeometry } from './slice-geometry';
import type { SolidPiece, SolidSpec } from '../../engine/solids/solid.types';
import { DARK_PALETTE, type ScenePalette } from '../palette';

@Component({
  selector: 'app-solid-3d',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<canvas
      #threeCanvas
      class="solid-3d-canvas"
      tabindex="0"
      aria-label="3D solid view"
      (keydown)="onKeyDown($event)"
    ></canvas>
    @if (webglUnavailable()) {
      <p class="solid-3d-fallback" role="status">
        The 3D view needs WebGL, which isn't available in this browser.
      </p>
    } @else if (meshNotice() === 'too-large') {
      <p class="solid-3d-fallback" role="status">
        This solid is too large to draw in 3D. Narrow the bounds to see it.
      </p>
    } @else if (meshNotice() === 'under-resolved') {
      <p class="solid-3d-notice" role="status">
        The curve oscillates faster than the 3D mesh can follow, so the shape is simplified.
      </p>
    }`,
  styles: [
    `
      :host {
        position: relative;
        display: block;
        width: 100%;
        height: 100%;
      }
      .solid-3d-canvas {
        width: 100%;
        height: 100%;
        display: block;
        touch-action: none;
      }
      .solid-3d-fallback {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        margin: 0;
        padding: 1rem;
        text-align: center;
        font-size: 0.85rem;
        color: var(--color-text-subtle);
      }
      .solid-3d-notice {
        position: absolute;
        top: 0.5rem;
        left: 0.5rem;
        right: 0.5rem;
        margin: 0;
        text-align: center;
        font-size: 0.8rem;
        color: var(--color-text-subtle);
        pointer-events: none;
      }
    `,
  ],
})
export class Solid3DComponent implements AfterViewInit, OnDestroy {
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private ngZone = inject(NgZone);

  canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('threeCanvas');

  color = input('#00ff88');
  visible = input(false);
  /** Fraction (0..1) of the canvas height covered at the bottom by the mobile sheet. */
  bottomInset = input(0);
  palette = input<ScenePalette>(DARK_PALETTE.scene);

  /** Spec-driven "solids by integration" inputs. */
  spec = input<SolidSpec | null>(null);
  pieces = input<SolidPiece[]>([]);
  sweepT = input<number | null>(null);

  /** Set when the WebGL context can't be created (old devices, disabled GPU, jsdom). */
  webglUnavailable = signal(false);
  meshNotice = signal<SolidMeshNotice>(null);

  private scene: SolidScene | null = null;
  private pinchDistance: number | null = null;
  private isDragging = false;
  private lastMouse = { x: 0, y: 0 };
  private resizeObserver: ResizeObserver | null = null;

  private onMouseDown = (e: MouseEvent) => {
    this.isDragging = true;
    this.lastMouse = { x: e.clientX, y: e.clientY };
  };
  private onMouseMove = (e: MouseEvent) => {
    if (!this.isDragging || !this.scene) return;
    const dx = e.clientX - this.lastMouse.x;
    const dy = e.clientY - this.lastMouse.y;
    this.scene.rotateCamera(dx, dy);
    this.scene.render();
    this.lastMouse = { x: e.clientX, y: e.clientY };
  };
  private onMouseUp = () => {
    this.isDragging = false;
  };
  private onMouseLeave = () => {
    this.isDragging = false;
  };
  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.scene?.zoomCamera(e.deltaY);
    this.scene?.render();
  };

  // three.js re-initialises its GL state on restore, but this view only renders on demand.
  private onContextRestored = () => this.scene?.render();

  private onTouchStart = (e: TouchEvent) => {
    if (e.touches.length === 1) {
      this.isDragging = true;
      this.pinchDistance = null;
      this.lastMouse = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    } else if (e.touches.length === 2) {
      this.isDragging = false;
      this.pinchDistance = touchDistance(e.touches);
    }
  };
  private onTouchMove = (e: TouchEvent) => {
    if (!this.scene) return;
    e.preventDefault();
    if (e.touches.length === 2 && this.pinchDistance !== null) {
      const d = touchDistance(e.touches);
      // Fingers apart → zoom in (negative delta), same sign convention as the wheel.
      this.scene.zoomCamera((this.pinchDistance - d) * 2);
      this.pinchDistance = d;
      this.scene.render();
    } else if (e.touches.length === 1 && this.isDragging) {
      const t = e.touches[0];
      this.scene.rotateCamera(t.clientX - this.lastMouse.x, t.clientY - this.lastMouse.y);
      this.lastMouse = { x: t.clientX, y: t.clientY };
      this.scene.render();
    }
  };
  private onTouchEnd = (e: TouchEvent) => {
    if (e.touches.length === 1) {
      // Lifting one finger of a pinch continues as a rotate from the remaining one.
      this.isDragging = true;
      this.pinchDistance = null;
      this.lastMouse = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    } else if (e.touches.length === 0) {
      this.isDragging = false;
      this.pinchDistance = null;
    }
  };

  constructor() {
    this.ngZone.runOutsideAngular(() => {
      // Mesh rebuild — only on spec/pieces change (color handled separately below).
      effect(() => {
        const spec = this.spec();
        const pieces = this.pieces();
        if (!spec) {
          this.meshNotice.set(null);
          this.scene?.clearSpecMesh();
          return;
        }
        this.rebuildSolidMesh(spec, pieces);
      });

      // Re-frame the solid in the area not covered by the sheet.
      effect(() => {
        // Read the signal first: `scene?.f(signal())` would skip the read (no dependency) while
        // the scene is still null.
        const inset = this.bottomInset();
        this.scene?.setBottomInset(inset);
        this.scene?.render();
      });

      effect(() => {
        const palette = this.palette();
        this.scene?.setPalette(palette);
        this.scene?.render();
      });

      // Color updates, independent of geometry rebuilds.
      effect(() => {
        const spec = this.spec();
        const color = this.color();
        if (spec) this.scene?.setSolidColor(color);
      });

      // Sweep clipping + representative slice — independent of the geometry rebuild above.
      effect(() => {
        const spec = this.spec();
        const pieces = this.pieces();
        const t = this.sweepT();
        this.updateSweep(spec, pieces, t);
      });
    });
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;

    const parent = canvas.parentElement;
    if (parent) {
      canvas.width = parent.clientWidth;
      canvas.height = parent.clientHeight;
    }

    try {
      this.scene = new SolidScene(canvas);
    } catch {
      this.webglUnavailable.set(true);
      return;
    }

    if (parent && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!canvas || !parent || !this.scene) return;
        canvas.width = parent.clientWidth;
        canvas.height = parent.clientHeight;
        this.scene.resize(canvas.width, canvas.height);
        this.scene.render();
      });
      this.resizeObserver.observe(parent);
    }

    canvas.addEventListener('mousedown', this.onMouseDown);
    canvas.addEventListener('mousemove', this.onMouseMove);
    canvas.addEventListener('mouseup', this.onMouseUp);
    canvas.addEventListener('mouseleave', this.onMouseLeave);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('touchstart', this.onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', this.onTouchMove, { passive: false });
    canvas.addEventListener('touchend', this.onTouchEnd);
    canvas.addEventListener('touchcancel', this.onTouchEnd);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);

    this.ngZone.runOutsideAngular(() => {
      this.scene?.setBottomInset(this.bottomInset());
      this.scene?.setPalette(this.palette());
      const spec = this.spec();
      if (spec) this.rebuildSolidMesh(spec, this.pieces());
      this.updateSweep(spec, this.pieces(), this.sweepT());
      this.scene?.render();
    });
  }

  /** Renders one fresh frame and returns the underlying canvas, for PNG export. */
  exportCanvas(): HTMLCanvasElement | null {
    if (!this.scene) return null;
    this.scene.render();
    return this.canvasRef()?.nativeElement ?? null;
  }

  private rebuildSolidMesh(spec: SolidSpec, pieces: SolidPiece[]): void {
    if (!this.scene) return;
    const notice = solidMeshNotice(spec, pieces);
    this.meshNotice.set(notice);
    const geometries = notice === 'too-large' ? [] : buildSolidGeometry(spec, pieces);
    this.scene.updateSolidPieces(geometries, this.color());
    this.scene.updateAxisLine(spec.axis ?? null);
    this.scene.render();
  }

  private updateSweep(spec: SolidSpec | null, pieces: SolidPiece[], t: number | null): void {
    if (!this.scene) return;
    if (!spec || t === null || !Number.isFinite(t) || this.meshNotice() === 'too-large') {
      this.scene.setSweepClip(null);
      this.scene.updateSliceMesh(null, this.palette().slice);
      this.scene.render();
      return;
    }
    const normal: [number, number, number] = spec.variable === 'x' ? [-1, 0, 0] : [0, -1, 0];
    this.scene.setSweepClip({ normal, constant: t });
    const sliceGeometry = buildSliceGeometry(spec, pieces, t);
    this.scene.updateSliceMesh(sliceGeometry, this.palette().slice);
    this.scene.render();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    const canvas = this.canvasRef()?.nativeElement;
    if (canvas) {
      canvas.removeEventListener('mousedown', this.onMouseDown);
      canvas.removeEventListener('mousemove', this.onMouseMove);
      canvas.removeEventListener('mouseup', this.onMouseUp);
      canvas.removeEventListener('mouseleave', this.onMouseLeave);
      canvas.removeEventListener('wheel', this.onWheel);
      canvas.removeEventListener('touchstart', this.onTouchStart);
      canvas.removeEventListener('touchmove', this.onTouchMove);
      canvas.removeEventListener('touchend', this.onTouchEnd);
      canvas.removeEventListener('touchcancel', this.onTouchEnd);
      canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    }
    this.scene?.dispose();
    this.scene = null;
  }

  /** Positive delta moves the camera away (the canvas zoom-out button, '-'). */
  zoomBy(delta: number): void {
    this.scene?.zoomCamera(delta);
    this.scene?.render();
  }

  resetView(): void {
    this.scene?.resetView();
    this.scene?.render();
  }

  onKeyDown(event: KeyboardEvent): void {
    if (!this.scene) return;
    switch (event.key) {
      case '+':
      case '=':
        this.scene.zoomCamera(-50);
        break;
      case '-':
      case '_':
        this.scene.zoomCamera(50);
        break;
      case 'ArrowLeft':
        this.scene.rotateCamera(-20, 0);
        break;
      case 'ArrowRight':
        this.scene.rotateCamera(20, 0);
        break;
      case 'ArrowUp':
        this.scene.rotateCamera(0, 20);
        break;
      case 'ArrowDown':
        this.scene.rotateCamera(0, -20);
        break;
      default:
        return;
    }
    event.preventDefault();
    this.scene.render();
  }
}

function touchDistance(touches: TouchList): number {
  return Math.hypot(
    touches[0].clientX - touches[1].clientX,
    touches[0].clientY - touches[1].clientY,
  );
}
