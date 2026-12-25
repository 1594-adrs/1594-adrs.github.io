import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  Mesh,
  Color,
  AmbientLight,
  DirectionalLight,
  PointLight,
  GridHelper,
  AxesHelper,
  MeshPhongMaterial,
  Material,
  DoubleSide,
  Spherical,
  LineDashedMaterial,
  Line,
  Plane,
  Vector3,
  BufferGeometry,
  Box3,
  Sphere,
  EdgesGeometry,
  LineSegments,
  LineBasicMaterial,
} from 'three';
import type { AxisLine } from '../../engine/solids/solid.types';
import { DARK_PALETTE, type ScenePalette } from '../palette';

/** Normal + constant of a THREE.Plane, kept DOM/three-agnostic at the call site. */
interface SweepClip {
  normal: [number, number, number];
  constant: number;
}

function disposeMaterial(material: Material | Material[]): void {
  if (Array.isArray(material)) {
    for (const m of material) m.dispose();
  } else {
    material.dispose();
  }
}

export class SolidScene {
  private scene: Scene;
  private camera: PerspectiveCamera;
  private renderer: WebGLRenderer;
  private grid: GridHelper;
  private readonly axes: AxesHelper;
  private readonly ambient: AmbientLight;
  private readonly key: DirectionalLight;
  private readonly rim: PointLight;
  private palette: ScenePalette = DARK_PALETTE.scene;
  private isDisposed = false;

  // "solids by integration" (spec-driven) pipeline.
  private solidPieceMeshes: Mesh[] = [];
  private sliceMesh: Mesh | null = null;
  private axisLine: Line | null = null;
  private readonly clipPlane = new Plane(new Vector3(-1, 0, 0), 0);
  private clipActive = false;

  // Camera framing: orbit target, zoom limits and the radius the camera was last fitted to.
  private readonly target = new Vector3(0, 0, 0);
  private minDist = 2;
  private maxDist = 20;
  private framedRadius = 0;
  /** Fraction of the canvas height covered at the bottom (mobile sheet); the solid is framed in the rest. */
  private bottomInset = 0;
  /** Half-size of the helper axes / grid, scaled to the solid so they never dwarf it. */
  private extent = 10;
  private axisOrientation: 'horizontal' | 'vertical' | null = null;
  private canvasSize = { w: 1, h: 1 };

  /** `createRenderer` exists so tests can run without a WebGL context. */
  constructor(
    canvas: HTMLCanvasElement,
    createRenderer: (canvas: HTMLCanvasElement) => WebGLRenderer = (c) =>
      new WebGLRenderer({ canvas: c, antialias: true }),
  ) {
    this.scene = new Scene();
    this.scene.background = new Color(this.palette.background);

    this.canvasSize = { w: canvas.width || 1, h: canvas.height || 1 };
    this.camera = new PerspectiveCamera(50, canvas.width / canvas.height, 0.1, 1000);
    this.camera.position.set(4, 3, 4);
    this.camera.lookAt(0, 0, 0);

    this.renderer = createRenderer(canvas);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(canvas.width, canvas.height);
    this.renderer.localClippingEnabled = true;

    this.ambient = new AmbientLight(this.palette.ambient.color, this.palette.ambient.intensity);
    this.scene.add(this.ambient);

    this.key = new DirectionalLight(this.palette.key.color, this.palette.key.intensity);
    this.key.position.set(5, 10, 7);
    this.scene.add(this.key);

    this.rim = new PointLight(this.palette.rim.color, this.palette.rim.intensity);
    this.rim.position.set(-5, 5, -5);
    this.scene.add(this.rim);

    this.grid = this.createGrid();
    this.scene.add(this.grid);

    this.axes = new AxesHelper(10);
    this.scene.add(this.axes);
  }

  private createGrid(): GridHelper {
    return new GridHelper(20, 20, this.palette.gridCenter, this.palette.grid);
  }

  setPalette(palette: ScenePalette): void {
    if (palette === this.palette || this.isDisposed) return;
    this.palette = palette;
    this.scene.background = new Color(palette.background);
    this.ambient.color.setHex(palette.ambient.color);
    this.ambient.intensity = palette.ambient.intensity;
    this.key.color.setHex(palette.key.color);
    this.key.intensity = palette.key.intensity;
    this.rim.color.setHex(palette.rim.color);
    this.rim.intensity = palette.rim.intensity;
    this.scene.remove(this.grid);
    this.grid.geometry.dispose();
    disposeMaterial(this.grid.material);
    this.grid = this.createGrid();
    this.scene.add(this.grid);
    this.axes.setColors(...palette.axes);
    if (this.axisLine) {
      (this.axisLine.material as LineDashedMaterial).color.setHex(palette.revolutionAxis);
    }
    if (this.sliceMesh) {
      (this.sliceMesh.material as MeshPhongMaterial).color.set(palette.slice);
    }
    this.applyExtent();
  }

  /** Clears the spec-driven meshes (solid pieces, slice, axis line), e.g. when spec becomes null. */
  clearSpecMesh(): void {
    this.disposeSolidPieces();
    this.updateSliceMesh(null, this.palette.slice);
    this.updateAxisLine(null);
    this.frameSolid();
  }

  /** Replaces the spec-driven solid mesh with one Mesh per piece geometry. */
  updateSolidPieces(geometries: BufferGeometry[], color: string): void {
    this.disposeSolidPieces();
    const baseColor = new Color(color);
    for (const geometry of geometries) {
      const material = new MeshPhongMaterial({
        color: baseColor,
        transparent: true,
        opacity: 0.5,
        side: DoubleSide,
        clippingPlanes: this.clipActive ? [this.clipPlane] : [],
      });
      const mesh = new Mesh(geometry, material);
      this.scene.add(mesh);
      this.solidPieceMeshes.push(mesh);
    }
    this.frameSolid();
  }

  /**
   * Fits the camera to the pieces' bounding sphere (or back to the default view when there is
   * nothing to show). Keeps the viewing direction; skipped when the solid's size is within 25%
   * of the last fit, so tweaking a bound does not undo the user's zoom.
   */
  private frameSolid(force = false): void {
    const box = new Box3();
    for (const mesh of this.solidPieceMeshes) box.expandByObject(mesh);
    const sphereRadius = box.isEmpty() ? NaN : box.getBoundingSphere(new Sphere()).radius;
    const hasBounds = Number.isFinite(sphereRadius);
    const radius = hasBounds ? Math.max(sphereRadius, 0.5) : 0;
    this.extent = hasBounds ? Math.max(radius * 2.5, 2) : 10;
    this.applyExtent();
    const ratio = this.framedRadius > 0 ? radius / this.framedRadius : 0;
    if (!force && this.framedRadius > 0 && ratio > 0.8 && ratio < 1.25) return;

    const dir = this.camera.position.clone().sub(this.target);
    if (!(dir.lengthSq() > 0 && Number.isFinite(dir.lengthSq()))) dir.set(4, 3, 4);
    dir.normalize();
    if (!hasBounds) {
      this.target.set(0, 0, 0);
      this.minDist = 2;
      this.maxDist = 20;
      this.framedRadius = 0;
      this.camera.position.copy(dir.multiplyScalar(Math.hypot(4, 3, 4)));
      this.camera.lookAt(this.target);
      return;
    }
    box.getCenter(this.target);
    const vFov = (this.camera.fov * Math.PI) / 180;
    const visible = 1 - this.bottomInset;
    const fitHalf = Math.atan(Math.tan(vFov / 2) * Math.min(visible, this.camera.aspect || 1));
    const dist = (radius / Math.sin(fitHalf)) * 1.15;
    this.minDist = Math.max(0.5, dist * 0.15);
    this.maxDist = dist * 5;
    this.framedRadius = radius;
    this.camera.position.copy(this.target).addScaledVector(dir, dist);
    this.camera.lookAt(this.target);
    this.camera.far = Math.max(1000, this.maxDist * 4);
    this.camera.updateProjectionMatrix();
  }

  /** Scales the helper axes, grid and axis-of-revolution line to the solid's size. */
  private applyExtent(): void {
    const k = this.extent / 10;
    this.axes.scale.setScalar(k);
    this.grid.scale.setScalar(k);
    if (this.axisLine && this.axisOrientation) {
      const along = this.extent / 12;
      if (this.axisOrientation === 'horizontal') this.axisLine.scale.set(along, 1, 1);
      else this.axisLine.scale.set(1, along, 1);
    }
  }

  /** Reserves the bottom `fraction` of the canvas (mobile sheet): the solid is re-fitted into
   *  the remaining area and the view is shifted up so it is centred there. */
  setBottomInset(fraction: number): void {
    const f = Math.min(Math.max(fraction, 0), 0.8);
    if (f === this.bottomInset) return;
    this.bottomInset = f;
    this.updateViewOffset();
    this.frameSolid(true);
  }

  private updateViewOffset(): void {
    const { w, h } = this.canvasSize;
    if (this.bottomInset > 0) {
      this.camera.setViewOffset(w, h, 0, (this.bottomInset * h) / 2, w, h);
    } else {
      this.camera.clearViewOffset();
    }
    this.camera.updateProjectionMatrix();
  }

  /** Updates the color of the existing spec-driven solid pieces without touching geometry. */
  setSolidColor(color: string): void {
    const baseColor = new Color(color);
    for (const mesh of this.solidPieceMeshes) {
      (mesh.material as MeshPhongMaterial).color.copy(baseColor);
    }
  }

  private disposeSolidPieces(): void {
    for (const mesh of this.solidPieceMeshes) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as Material).dispose();
    }
    this.solidPieceMeshes = [];
  }

  /**
   * Sets (or clears) the sweep clipping plane used to reveal only the part of the solid already
   * swept from a to t. Updates the existing piece materials in place — no mesh regeneration.
   */
  setSweepClip(clip: SweepClip | null): void {
    this.clipActive = clip !== null;
    if (clip) {
      this.clipPlane.normal.set(clip.normal[0], clip.normal[1], clip.normal[2]);
      this.clipPlane.constant = clip.constant;
    }
    for (const mesh of this.solidPieceMeshes) {
      (mesh.material as MeshPhongMaterial).clippingPlanes = this.clipActive ? [this.clipPlane] : [];
    }
  }

  /** Shows (or hides, when geometry is null) the representative slice in a highlight color. */
  updateSliceMesh(geometry: BufferGeometry | null, color: string): void {
    if (this.sliceMesh && geometry) {
      // Same mesh: a new material would recompile its shader on every sweep frame.
      this.sliceMesh.geometry.dispose();
      this.sliceMesh.geometry = geometry;
      (this.sliceMesh.material as MeshPhongMaterial).color.set(color);
      return;
    }
    if (this.sliceMesh) {
      this.scene.remove(this.sliceMesh);
      this.sliceMesh.geometry.dispose();
      (this.sliceMesh.material as Material).dispose();
      this.sliceMesh = null;
    }
    if (!geometry) return;
    const material = new MeshPhongMaterial({
      color: new Color(color),
      side: DoubleSide,
    });
    this.sliceMesh = new Mesh(geometry, material);
    this.scene.add(this.sliceMesh);
  }

  /** Draws (or clears, when axis is null) the 3D line of revolution. */
  updateAxisLine(axis: AxisLine | null): void {
    if (this.axisLine) {
      this.scene.remove(this.axisLine);
      this.axisLine.geometry.dispose();
      (this.axisLine.material as Material).dispose();
      this.axisLine = null;
    }
    this.axisOrientation = axis ? axis.orientation : null;
    if (!axis) return;

    const length = 24;
    const points =
      axis.orientation === 'horizontal'
        ? [new Vector3(-length / 2, axis.value, 0), new Vector3(length / 2, axis.value, 0)]
        : [new Vector3(axis.value, -length / 2, 0), new Vector3(axis.value, length / 2, 0)];

    const geometry = new BufferGeometry().setFromPoints(points);
    const material = new LineDashedMaterial({
      color: this.palette.revolutionAxis,
      dashSize: 0.3,
      gapSize: 0.2,
    });
    const line = new Line(geometry, material);
    line.computeLineDistances();
    this.scene.add(line);
    this.axisLine = line;
    this.applyExtent();
  }

  render(): void {
    if (this.isDisposed) return;
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * PNG data URL of a print view: a fixed three-quarter camera with the axis of revolution
   * running across the image, the whole solid opaque on white and no grid. The interactive view
   * is restored, also when the render fails. Null when the GPU cannot deliver the image.
   */
  snapshotPng(width: number, height: number): string | null {
    const gl = this.renderer.getContext();
    if (this.isDisposed || gl.isContextLost()) return null;

    const position = this.camera.position.clone();
    const target = this.target.clone();
    const { minDist, maxDist, framedRadius, extent, bottomInset } = this;
    const { far } = this.camera;
    const pixelRatio = this.renderer.getPixelRatio();
    const background = this.scene.background;
    const materials = this.solidPieceMeshes.map((m) => m.material as MeshPhongMaterial);
    const saved = materials.map((m) => ({
      opacity: m.opacity,
      color: m.color.clone(),
      clippingPlanes: m.clippingPlanes,
    }));
    const axisScale = this.axisLine?.scale.clone();
    const axisColor = (this.axisLine?.material as LineDashedMaterial | undefined)?.color;
    const savedAxisColor = axisColor?.getHex();
    const wireMaterial = new LineBasicMaterial({
      color: 0x1d2129,
      transparent: true,
      opacity: 0.7,
    });
    const wires = this.solidPieceMeshes.map(
      (m) => new LineSegments(new EdgesGeometry(m.geometry, 25), wireMaterial),
    );
    const headlight = new DirectionalLight(0xffffff, 0.8);

    try {
      this.scene.background = new Color(0xffffff);
      axisColor?.setHex(0x1d2129);
      this.grid.visible = false;
      this.axes.visible = false;
      if (this.sliceMesh) this.sliceMesh.visible = false;
      for (const m of materials) {
        m.opacity = 1;
        m.color.setHex(0x8db4e6);
        m.clippingPlanes = [];
      }
      for (const w of wires) this.scene.add(w);
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(width, height, false);
      this.camera.aspect = width / height;
      this.bottomInset = 0;
      this.updateViewOffset();
      const dir =
        this.axisOrientation === 'vertical' ? new Vector3(1, 0.35, 0.6) : new Vector3(0.35, 0.6, 1);
      this.camera.position.copy(this.target).add(dir.normalize());
      this.frameSolid(true);
      if (this.axisLine) {
        const along = (3 * this.framedRadius) / 24;
        if (this.axisOrientation === 'horizontal') {
          this.axisLine.scale.set(along, 1, 1);
          this.axisLine.position.setX(this.target.x);
        } else {
          this.axisLine.scale.set(1, along, 1);
          this.axisLine.position.setY(this.target.y);
        }
      }
      headlight.position.copy(this.camera.position);
      headlight.target.position.copy(this.target);
      this.scene.add(headlight, headlight.target);
      this.render();
      const complete =
        !gl.isContextLost() && gl.drawingBufferWidth === width && gl.drawingBufferHeight === height;
      return complete ? this.renderer.domElement.toDataURL('image/png') : null;
    } catch {
      return null;
    } finally {
      this.scene.remove(headlight, headlight.target);
      headlight.dispose();
      for (const w of wires) {
        this.scene.remove(w);
        w.geometry.dispose();
      }
      wireMaterial.dispose();
      this.scene.background = background;
      if (savedAxisColor !== undefined) axisColor?.setHex(savedAxisColor);
      this.grid.visible = true;
      this.axes.visible = true;
      if (this.sliceMesh) this.sliceMesh.visible = true;
      materials.forEach((m, i) => {
        m.opacity = saved[i].opacity;
        m.color.copy(saved[i].color);
        m.clippingPlanes = saved[i].clippingPlanes;
      });
      this.target.copy(target);
      Object.assign(this, { minDist, maxDist, framedRadius, extent, bottomInset });
      this.applyExtent();
      if (axisScale) this.axisLine?.scale.copy(axisScale);
      this.axisLine?.position.set(0, 0, 0);
      this.camera.far = far;
      this.camera.position.copy(position);
      this.camera.lookAt(this.target);
      this.renderer.setPixelRatio(pixelRatio);
      this.resize(this.canvasSize.w, this.canvasSize.h);
      if (!gl.isContextLost()) this.render();
    }
  }

  private readonly _spherical = new Spherical();

  rotateCamera(deltaX: number, deltaY: number): void {
    this._spherical.setFromVector3(this.camera.position.clone().sub(this.target));
    this._spherical.theta -= deltaX * 0.01;
    this._spherical.phi -= deltaY * 0.01;
    this._spherical.phi = Math.max(0.1, Math.min(Math.PI - 0.1, this._spherical.phi));
    this.camera.position.setFromSpherical(this._spherical).add(this.target);
    this.camera.lookAt(this.target);
  }

  resetView(): void {
    this.camera.position.copy(this.target).add(new Vector3(4, 3, 4));
    this.frameSolid(true);
  }

  /** Positive delta (wheel down, '-', pinch in) moves the camera away. */
  zoomCamera(delta: number): void {
    const offset = this.camera.position.clone().sub(this.target);
    const dist = offset.length();
    // Step scales with distance so zooming feels the same for small and large solids.
    const step = delta * 0.01 * (dist / Math.hypot(4, 3, 4));
    const newDist = Math.max(this.minDist, Math.min(this.maxDist, dist + step));
    this.camera.position.copy(this.target).add(offset.normalize().multiplyScalar(newDist));
  }

  resize(width: number, height: number): void {
    this.canvasSize = { w: width || 1, h: height || 1 };
    this.camera.aspect = width / height;
    this.updateViewOffset();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  /**
   * Releases every GPU resource. `renderer.dispose()` alone frees buffers but keeps the WebGL
   * context alive until GC, and browsers cap live contexts (~16): opening/closing the 3D view
   * repeatedly made them evict older ones. `forceContextLoss()` hands the context back at once.
   */
  dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.disposeSolidPieces();
    if (this.sliceMesh) {
      this.sliceMesh.geometry.dispose();
      (this.sliceMesh.material as Material).dispose();
      this.sliceMesh = null;
    }
    if (this.axisLine) {
      this.axisLine.geometry.dispose();
      (this.axisLine.material as Material).dispose();
      this.axisLine = null;
    }
    this.grid.geometry.dispose();
    disposeMaterial(this.grid.material);
    this.axes.geometry.dispose();
    disposeMaterial(this.axes.material);
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
