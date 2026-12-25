import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BoxGeometry, Color, Vector3, type Mesh, type Scene, type WebGLRenderer } from 'three';

// jsdom has no WebGL: inject a recording fake renderer; every other three.js class stays real.
const fake = { instances: [] as FakeRenderer[] };

class FakeRenderer {
  domElement: HTMLCanvasElement;
  localClippingEnabled = false;
  dispose = vi.fn();
  forceContextLoss = vi.fn();
  render = vi.fn();
  gl = { isContextLost: () => false, drawingBufferWidth: 1200, drawingBufferHeight: 900 };
  getContext = vi.fn(() => this.gl);
  getPixelRatio = vi.fn(() => 2);
  setPixelRatio = vi.fn();
  setSize = vi.fn();
  constructor(canvas: HTMLCanvasElement) {
    this.domElement = canvas;
    fake.instances.push(this);
  }
}

const createFake = (canvas: HTMLCanvasElement) =>
  new FakeRenderer(canvas) as unknown as WebGLRenderer;

import { SolidScene } from './solid-scene';
import { LIGHT_PALETTE } from '../palette';

describe('SolidScene.dispose', () => {
  let canvas: HTMLCanvasElement;
  let host: HTMLDivElement;

  beforeEach(() => {
    fake.instances.length = 0;
    host = document.createElement('div');
    canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 200;
    host.appendChild(canvas);
  });

  it('loses the WebGL context and detaches the canvas', () => {
    const scene = new SolidScene(canvas, createFake);
    scene.dispose();
    const [renderer] = fake.instances;
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(renderer.forceContextLoss).toHaveBeenCalledTimes(1);
    expect(canvas.isConnected).toBe(false);
    expect(host.contains(canvas)).toBe(false);
  });

  it('disposes the geometry of pieces, slice and axis line', () => {
    const scene = new SolidScene(canvas, createFake);
    const piece = new BoxGeometry();
    const slice = new BoxGeometry();
    const pieceSpy = vi.spyOn(piece, 'dispose');
    const sliceSpy = vi.spyOn(slice, 'dispose');
    scene.updateSolidPieces([piece], '#00ff88');
    scene.updateSliceMesh(slice, '#ffcc00');
    scene.updateAxisLine({ orientation: 'horizontal', value: 0 });
    scene.dispose();
    expect(pieceSpy).toHaveBeenCalledTimes(1);
    expect(sliceSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps the slice mesh and its material while the sweep moves', () => {
    const scene = new SolidScene(canvas, createFake);
    const inner = scene as unknown as { sliceMesh: Mesh | null };
    const first = new BoxGeometry();
    const disposed = vi.spyOn(first, 'dispose');
    scene.updateSliceMesh(first, '#ffcc00');
    const { sliceMesh } = inner;
    const material = sliceMesh?.material;
    const second = new BoxGeometry();
    scene.updateSliceMesh(second, '#ffcc00');
    expect(inner.sliceMesh).toBe(sliceMesh);
    expect(inner.sliceMesh?.material).toBe(material);
    expect(inner.sliceMesh?.geometry).toBe(second);
    expect(disposed).toHaveBeenCalledTimes(1);
    scene.updateSliceMesh(null, '#ffcc00');
    expect(inner.sliceMesh).toBeNull();
  });

  it('is idempotent and stops rendering afterwards', () => {
    const scene = new SolidScene(canvas, createFake);
    scene.dispose();
    scene.dispose();
    scene.render();
    const [renderer] = fake.instances;
    expect(renderer.forceContextLoss).toHaveBeenCalledTimes(1);
    expect(renderer.render).not.toHaveBeenCalled();
  });
});

describe('SolidScene.setPalette', () => {
  it('repaints the background and disposes the replaced grid', () => {
    fake.instances.length = 0;
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 200;
    const scene = new SolidScene(canvas, createFake);
    const inner = scene as unknown as { scene: Scene; grid: { geometry: BoxGeometry } };
    const oldGrid = inner.grid.geometry;
    const disposeSpy = vi.spyOn(oldGrid, 'dispose');
    scene.setPalette(LIGHT_PALETTE.scene);
    expect((inner.scene.background as Color).getHex()).toBe(0xffffff);
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(inner.grid.geometry).not.toBe(oldGrid);
  });
});

describe('SolidScene camera', () => {
  const make = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 200;
    const scene = new SolidScene(canvas, createFake);
    const camera = (scene as unknown as { camera: { position: Vector3 } }).camera;
    const dist = () => camera.position.length();
    return { scene, camera, dist };
  };

  it('moves away on a positive delta (wheel down, "-") and closer on a negative one', () => {
    const { scene, dist } = make();
    const start = dist();
    scene.zoomCamera(100);
    expect(dist()).toBeGreaterThan(start);
    scene.zoomCamera(-200);
    expect(dist()).toBeLessThan(start);
  });

  it('recovers a finite camera after a solid whose bounds overflow to NaN', () => {
    const { scene, camera } = make();
    const bad = new BoxGeometry();
    (bad.getAttribute('position').array as Float32Array)[0] = NaN;
    scene.updateSolidPieces([bad], '#00ff88');
    expect(Number.isFinite(camera.position.x)).toBe(true);
    camera.position.set(NaN, NaN, NaN);
    scene.updateSolidPieces([new BoxGeometry(2, 2, 2)], '#00ff88');
    expect([camera.position.x, camera.position.y, camera.position.z].every(Number.isFinite)).toBe(
      true,
    );
  });
});

describe('SolidScene.snapshotPng', () => {
  it('renders an opaque print view at the requested size and restores the live view', () => {
    fake.instances.length = 0;
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 200;
    vi.spyOn(canvas, 'toDataURL').mockReturnValue('data:image/png;base64,AAAA');
    const scene = new SolidScene(canvas, createFake);
    scene.updateSolidPieces([new BoxGeometry()], '#00ff88');
    const internals = scene as unknown as {
      grid: { visible: boolean };
      solidPieceMeshes: { material: { opacity: number } }[];
      camera: { position: Vector3 };
    };
    const before = internals.camera.position.clone();

    expect(scene.snapshotPng(1200, 900)).toBe('data:image/png;base64,AAAA');

    const [renderer] = fake.instances;
    expect(renderer.setSize).toHaveBeenCalledWith(1200, 900, false);
    expect(renderer.setSize).toHaveBeenLastCalledWith(300, 200);
    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(2);
    expect(internals.grid.visible).toBe(true);
    expect(internals.solidPieceMeshes[0].material.opacity).toBe(0.5);
    expect(internals.camera.position.distanceTo(before)).toBeLessThan(1e-9);
    scene.dispose();
  });

  const setup = () => {
    fake.instances.length = 0;
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 900;
    const toDataURL = vi.spyOn(canvas, 'toDataURL').mockReturnValue('data:image/png;base64,AAAA');
    const scene = new SolidScene(canvas, createFake);
    scene.updateSolidPieces([new BoxGeometry(2, 2, 2)], '#00ff88');
    scene.updateSolidPieces([new BoxGeometry(2, 2, 2).translate(3, 0, 0)], '#00ff88');
    const inner = scene as unknown as {
      scene: Scene;
      grid: { visible: boolean };
      target: Vector3;
      maxDist: number;
      framedRadius: number;
    };
    const live = () => ({
      target: inner.target.toArray(),
      maxDist: inner.maxDist,
      framedRadius: inner.framedRadius,
      grid: inner.grid.visible,
      background: (inner.scene.background as Color).getHex(),
      children: inner.scene.children.length,
    });
    return { scene, live, toDataURL, renderer: fake.instances[0] };
  };

  it('keeps the orbit target and zoom limits of a solid that moved without a re-fit', () => {
    const { scene, live } = setup();
    const before = live();
    expect(before.target).toEqual([0, 0, 0]);
    scene.snapshotPng(1200, 900);
    expect(live()).toEqual(before);
  });

  it('returns null and restores the live view when the export throws', () => {
    const { scene, live, toDataURL } = setup();
    const before = live();
    toDataURL.mockImplementation(() => {
      throw new Error('out of memory');
    });
    expect(scene.snapshotPng(1200, 900)).toBeNull();
    expect(live()).toEqual(before);
  });

  it('returns null instead of a blank image when the GPU cannot deliver it', () => {
    const { scene, renderer } = setup();
    renderer.gl.drawingBufferWidth = 800;
    expect(scene.snapshotPng(1200, 900)).toBeNull();
    renderer.gl.isContextLost = () => true;
    expect(scene.snapshotPng(1200, 900)).toBeNull();
  });
});
