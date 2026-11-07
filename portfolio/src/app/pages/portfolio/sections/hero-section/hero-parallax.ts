export const LAYER_SHIFT_PX = [6, 14, 26];
const EASE = 0.1;
const SETTLE_PX = 0.05;
const TILT_RANGE_DEG = 25;
const MAX_SHIFT_PX = Math.max(...LAYER_SHIFT_PX);

const clampUnit = (v: number) => Math.max(-1, Math.min(1, v));

export function startHeroParallax(getLayers: () => HTMLElement[], win: Window): () => void {
  if (
    typeof win.matchMedia !== 'function' ||
    win.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return () => {};
  }

  let targetX = 0;
  let targetY = 0;
  let x = 0;
  let y = 0;
  let rafId = 0;

  const paint = () => {
    getLayers().forEach((layer, i) => {
      const shift = LAYER_SHIFT_PX[i] ?? MAX_SHIFT_PX;
      layer.style.transform = `translate3d(${(-x * shift).toFixed(2)}px, ${(-y * shift).toFixed(2)}px, 0)`;
    });
  };
  const frame = () => {
    x += (targetX - x) * EASE;
    y += (targetY - y) * EASE;
    const settled =
      Math.abs(targetX - x) * MAX_SHIFT_PX < SETTLE_PX &&
      Math.abs(targetY - y) * MAX_SHIFT_PX < SETTLE_PX;
    if (settled) {
      x = targetX;
      y = targetY;
    }
    paint();
    rafId = settled ? 0 : win.requestAnimationFrame(frame);
  };
  const aim = (nx: number, ny: number) => {
    targetX = clampUnit(nx);
    targetY = clampUnit(ny);
    if (!rafId) rafId = win.requestAnimationFrame(frame);
  };

  const heroAway = () => win.scrollY > win.innerHeight;

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || heroAway()) return;
    aim((e.clientX / win.innerWidth) * 2 - 1, (e.clientY / win.innerHeight) * 2 - 1);
  };
  const onPointerLeave = () => aim(0, 0);

  let baseTilt: number | null = null;
  let lastAngle = 0;
  const onTilt = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null || heroAway()) return;
    const angle = win.screen?.orientation?.angle ?? 0;
    const [side, front] =
      angle === 90 ? [e.beta, -e.gamma] : angle === 270 ? [-e.beta, e.gamma] : [e.gamma, e.beta];
    if (angle !== lastAngle || baseTilt === null) {
      lastAngle = angle;
      baseTilt = front;
    }
    aim(side / TILT_RANGE_DEG, (front - baseTilt) / TILT_RANGE_DEG);
  };

  const doc = win.document.documentElement;
  const finePointer = win.matchMedia('(pointer: fine)').matches;

  if (finePointer) {
    win.addEventListener('pointermove', onPointerMove, { passive: true });
    doc.addEventListener('mouseleave', onPointerLeave);
  } else {
    // No requestPermission(): where tilt needs a prompt (iOS) events simply never arrive.
    win.addEventListener('deviceorientation', onTilt);
  }

  return () => {
    win.removeEventListener('pointermove', onPointerMove);
    doc.removeEventListener('mouseleave', onPointerLeave);
    win.removeEventListener('deviceorientation', onTilt);
    if (rafId) win.cancelAnimationFrame(rafId);
    rafId = 0;
  };
}
