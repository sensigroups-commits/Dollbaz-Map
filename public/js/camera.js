/** Pan / zoom camera with inertia, pinch, wheel, keyboard and tap detection. */

const MAX_ZOOM = 3;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function createCamera(el, world, { onChange, onTap, onHover }) {
  const cam = { x: world.w / 2, y: world.h / 2, z: 0.3, min: 0.15, width: 1, height: 1 };
  const pointers = new Map();
  let velocity = [0, 0], moved = 0, lastMove = 0, anim = 0;

  function apply() {
    cam.z = clamp(cam.z, cam.min, MAX_ZOOM);
    cam.x = clamp(cam.x, 0, world.w);
    cam.y = clamp(cam.y, 0, world.h);
    onChange();
  }
  const local = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const stop = () => cancelAnimationFrame(anim);

  cam.toWorld = (sx, sy) => [(sx - cam.width / 2) / cam.z + cam.x, (sy - cam.height / 2) / cam.z + cam.y];
  cam.toScreen = (wx, wy) => [(wx - cam.x) * cam.z + cam.width / 2, (wy - cam.y) * cam.z + cam.height / 2];

  cam.resize = (width, height) => {
    cam.width = width; cam.height = height;
    cam.min = Math.min(width / world.w, height / world.h) * 0.9;
    apply();
  };

  /** Zoom keeping the screen point (sx, sy) pinned. */
  function zoomAt(factor, sx = cam.width / 2, sy = cam.height / 2) {
    const [wx, wy] = cam.toWorld(sx, sy);
    cam.z = clamp(cam.z * factor, cam.min, MAX_ZOOM);
    cam.x = wx - (sx - cam.width / 2) / cam.z;
    cam.y = wy - (sy - cam.height / 2) / cam.z;
    apply();
  }
  cam.zoomBy = (factor) => { stop(); cam.flyTo(cam.x, cam.y, clamp(cam.z * factor, cam.min, MAX_ZOOM), 260); };

  cam.flyTo = (x, y, z, ms = 750) => {
    stop();
    const from = { x: cam.x, y: cam.y, z: cam.z };
    const start = performance.now();
    const instant = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tick = (now) => {
      const t = instant ? 1 : clamp((now - start) / ms, 0, 1);
      const k = 1 - (1 - t) ** 3;
      cam.x = from.x + (x - from.x) * k;
      cam.y = from.y + (y - from.y) * k;
      cam.z = from.z * (z / from.z) ** k; // geometric, so zoom feels even
      apply();
      if (t < 1) anim = requestAnimationFrame(tick);
    };
    anim = requestAnimationFrame(tick);
  };

  function glide() {
    velocity = velocity.map((v) => v * 0.93);
    cam.x -= velocity[0] / cam.z;
    cam.y -= velocity[1] / cam.z;
    apply();
    if (Math.hypot(...velocity) > 0.3) anim = requestAnimationFrame(glide);
  }

  el.addEventListener('pointerdown', (e) => {
    stop();
    el.setPointerCapture(e.pointerId);
    if (!pointers.size) { moved = 0; velocity = [0, 0]; }
    pointers.set(e.pointerId, local(e));
    el.classList.add('is-dragging');
  });

  el.addEventListener('pointermove', (e) => {
    const now = local(e);
    const prev = pointers.get(e.pointerId);
    if (!prev) return onHover?.(...now);

    if (pointers.size === 1) {
      const dx = now[0] - prev[0], dy = now[1] - prev[1];
      moved += Math.hypot(dx, dy);
      velocity = [dx, dy];
      cam.x -= dx / cam.z;
      cam.y -= dy / cam.z;
      pointers.set(e.pointerId, now);
      apply();
    } else {
      const other = [...pointers].find(([id]) => id !== e.pointerId)[1];
      const before = Math.hypot(prev[0] - other[0], prev[1] - other[1]);
      const after = Math.hypot(now[0] - other[0], now[1] - other[1]);
      const midX = (now[0] + other[0]) / 2, midY = (now[1] + other[1]) / 2;
      cam.x -= (now[0] - prev[0]) / 2 / cam.z;
      cam.y -= (now[1] - prev[1]) / 2 / cam.z;
      pointers.set(e.pointerId, now);
      moved += 99; // a pinch is never a tap
      if (before > 0) zoomAt(after / before, midX, midY);
    }
    lastMove = performance.now();
  });

  function release(e) {
    if (!pointers.delete(e.pointerId) || pointers.size) return;
    el.classList.remove('is-dragging');
    if (e.type === 'pointercancel') return;
    if (moved < 8) onTap(...local(e));
    else if (performance.now() - lastMove < 60) anim = requestAnimationFrame(glide);
  }
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);

  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    stop();
    zoomAt(Math.exp(-e.deltaY * 0.0015), ...local(e));
  }, { passive: false });

  el.addEventListener('dblclick', (e) => zoomAt(1.7, ...local(e)));

  el.addEventListener('keydown', (e) => {
    const step = 60 / cam.z;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) { cam.x += moves[e.key][0]; cam.y += moves[e.key][1]; apply(); }
    else if (e.key === '+' || e.key === '=') cam.zoomBy(1.4);
    else if (e.key === '-') cam.zoomBy(1 / 1.4);
    else return;
    e.preventDefault();
  });

  return cam;
}
