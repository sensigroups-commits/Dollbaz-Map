/**
 * The city itself: coastlines, roads, blocks and where each eggplant lives.
 * Pure data + drawing; knows nothing about input or the DOM.
 */

export const WORLD = { w: 2000, h: 2600 };

export const DISTRICTS = {
  chucholestan: {
    name: 'چوچولستان', angle: 0.34, sign: [1420, 250],
    land: '#3a1d5c', block: ['#4b2873', '#572f7f', '#432466'],
    shape: [[1010, 250], [1240, 110], [1520, 150], [1830, 300], [1880, 560], [1740, 720], [1800, 880], [1530, 960], [1300, 850], [1080, 880], [930, 660], [1060, 480]],
  },
  dolbazan: {
    name: 'دول بازان', angle: -0.17, sign: [800, 1090],
    land: '#31204f', block: ['#3f2a66', '#4a3276', '#392459'],
    shape: [[190, 920], [520, 780], [760, 920], [1040, 1010], [1400, 1080], [1780, 1140], [1850, 1450], [1700, 1560], [1760, 1800], [1480, 1900], [1180, 1740], [880, 1790], [560, 1680], [260, 1720], [120, 1420], [250, 1230]],
  },
  dudulestan: {
    name: 'دودولستان', angle: 0.12, sign: [610, 1960],
    land: '#1f3b3a', block: ['#2a524a', '#335f4f', '#244741'],
    shape: [[170, 2000], [420, 1850], [700, 1890], [880, 1990], [1210, 2010], [1420, 2170], [1330, 2390], [1050, 2350], [860, 2500], [520, 2470], [370, 2300], [140, 2260]],
  },
};

const PARKS = [[700, 1248, 88], [1270, 1525, 82], [1570, 420, 86], [580, 2180, 88]];

/** Central plaza of دول بازان: the trophy stands where the two avenues cross. */
export const TROPHY = { x: 990, y: 1380, r: 92 };

/*
 * Road network. Every avenue and bridge starts and ends ON a straight stretch of
 * another road, so there are no dead ends. Keep that rule when editing.
 */
const RINGS = [
  [[1180, 300], [1660, 320], [1700, 700], [1200, 760]],
  [[420, 1060], [1560, 1270], [1560, 1650], [420, 1540]],
  [[380, 2010], [1190, 2130], [1050, 2280], [420, 2300]],
];
const STREETS = [
  [[1420, 310], [1450, 730]], [[1190, 530], [1680, 510]],   // چوچولستان
  [[990, 1165], [990, 1595]], [[420, 1300], [1560, 1460]],  // دول بازان
  [[785, 2070], [735, 2290]],                               // دودولستان
  [[1450, 730], [1275, 1217.5]], [[1190, 530], [650, 1102.4]], [[650, 1562.2], [785, 2070]], // bridges
];

/* ---------- small deterministic helpers ---------- */
export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed) { // mulberry32
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function inside([x, y], poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
function polygon(points) {
  const p = new Path2D();
  points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
}
/** Closed polygon with rounded corners, returned as points so we can also measure it. */
function roundRing(corners, r = 90) {
  const out = [];
  corners.forEach((c, i) => {
    const toward = (other) => {
      const t = r / Math.hypot(other[0] - c[0], other[1] - c[1]);
      return [c[0] + (other[0] - c[0]) * t, c[1] + (other[1] - c[1]) * t];
    };
    const a = toward(corners.at(i - 1)), b = toward(corners[(i + 1) % corners.length]);
    for (let k = 0; k <= 10; k++) {
      const t = k / 10, u = 1 - t;
      out.push([0, 1].map((d) => u * u * a[d] + 2 * u * t * c[d] + t * t * b[d]));
    }
  });
  out.push(out[0]);
  return out;
}
function distToSegment([x, y], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}

/* ---------- pre-baked geometry ---------- */
const BLOCK_X = 118, BLOCK_Y = 92;

const GEOMETRY = Object.entries(DISTRICTS).map(([id, d]) => {
  const rand = rng(hashString(id));
  const cos = Math.cos(d.angle), sin = Math.sin(d.angle);
  const blocks = d.block.map(() => new Path2D());
  const windows = new Path2D();

  // Walk a rotated grid; keep cells whose centre is on land. Uneven sizes feel hand drawn.
  for (let gx = -18; gx <= 18; gx++) {
    for (let gy = -18; gy <= 18; gy++) {
      const x = 1000 + gx * BLOCK_X * cos - gy * BLOCK_Y * sin;
      const y = 1300 + gx * BLOCK_X * sin + gy * BLOCK_Y * cos;
      if (!inside([x, y], d.shape)) continue;
      const w = BLOCK_X - 20 - rand() * 14, h = BLOCK_Y - 18 - rand() * 12;
      const corners = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / (rand() > 0.8 ? 6 : 2)], [-w / 2, h / 2]]
        .map(([u, v]) => [x + u * cos - v * sin, y + u * sin + v * cos]);
      blocks[Math.floor(rand() * blocks.length)].addPath(polygon(corners));
      for (let k = 0; k < 3; k++) if (rand() > 0.55) windows.rect(x + (rand() - 0.5) * w * 0.6, y + (rand() - 0.5) * h * 0.6, 5, 5);
    }
  }
  return { id, d, path: polygon(d.shape), blocks, windows };
});

const ROADS = [...RINGS.map((ring) => roundRing(ring)), ...STREETS];
const ROAD_NET = new Path2D();
ROADS.forEach((points) => points.forEach(([x, y], i) => (i ? ROAD_NET.lineTo(x, y) : ROAD_NET.moveTo(x, y))));

const onRoad = (p) => ROADS.some((pts) => pts.some((b, i) => i && distToSegment(p, pts[i - 1], b) < 27));
const onPlaza = ([x, y]) => Math.hypot(x - TROPHY.x, y - TROPHY.y) < TROPHY.r + 26;

/** Static layer. `detail` is switched off for the radar and when zoomed far out. */
export function drawCity(ctx, detail) {
  // sea contour lines
  ctx.lineWidth = 3;
  GEOMETRY.forEach(({ path }) => {
    for (const [width, alpha] of [[150, 0.05], [96, 0.07], [48, 0.12]]) {
      ctx.strokeStyle = `rgba(123,85,184,${alpha})`;
      ctx.lineJoin = 'round';
      ctx.lineWidth = width;
      ctx.stroke(path);
    }
  });

  GEOMETRY.forEach(({ d, path, blocks, windows }) => {
    ctx.save();
    ctx.translate(0, 18); // fake extrusion for depth
    ctx.fillStyle = '#0b0316';
    ctx.fill(path);
    ctx.restore();

    ctx.fillStyle = d.land;
    ctx.fill(path);
    ctx.save();
    ctx.clip(path);
    blocks.forEach((b, i) => { ctx.fillStyle = d.block[i]; ctx.fill(b); });
    if (detail) { ctx.fillStyle = 'rgba(196,176,232,0.3)'; ctx.fill(windows); }
    ctx.restore();
    ctx.strokeStyle = '#8f6acb';
    ctx.lineWidth = 7;
    ctx.stroke(path);
  });

  PARKS.forEach(([x, y, r]) => {
    ctx.fillStyle = '#2f7048';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.68, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#b8ff9e';
    ctx.lineWidth = 3;
    ctx.setLineDash([4, 14]);
    ctx.stroke();
    ctx.setLineDash([]);
  });

  // All casings first, then all asphalt: junctions merge instead of overlapping.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#12061f'; ctx.lineWidth = 34; ctx.stroke(ROAD_NET);
  ctx.strokeStyle = '#c4b0e8'; ctx.lineWidth = 22; ctx.stroke(ROAD_NET);
  if (detail) {
    ctx.strokeStyle = '#3b2163'; ctx.lineWidth = 3;
    ctx.setLineDash([18, 20]); ctx.stroke(ROAD_NET); ctx.setLineDash([]);
  }

  // roundabout plaza
  const { x, y, r } = TROPHY;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#2a1648'; ctx.fill();
  ctx.strokeStyle = '#12061f'; ctx.lineWidth = 34; ctx.stroke();
  ctx.strokeStyle = '#c4b0e8'; ctx.lineWidth = 22; ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r - 30, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffd66b'; ctx.lineWidth = 4; ctx.stroke();
}

/** Candidate homes on a jittered grid, tightened until everyone fits. */
function homes(shape, needed) {
  for (let step = 76; ; step *= 0.85) {
    const rand = rng(Math.round(step * 1000));
    const out = [];
    const xs = shape.map((p) => p[0]), ys = shape.map((p) => p[1]);
    for (let y = Math.min(...ys), row = 0; y < Math.max(...ys); y += step * 0.86, row++) {
      for (let x = Math.min(...xs) + (row % 2) * step * 0.5; x < Math.max(...xs); x += step) {
        const p = [x + (rand() - 0.5) * step * 0.45, y + (rand() - 0.5) * step * 0.45];
        const m = 30; // keep clear of the shore
        if ([[-m, 0], [m, 0], [0, -m], [0, m]].every(([dx, dy]) => inside([p[0] + dx, p[1] + dy], shape)) && !onRoad(p) && !onPlaza(p)) out.push(p);
      }
    }
    if (out.length >= needed * 1.15 || step < 12) return { points: out, step };
  }
}

/** Give every player a stable spot (same key, same place) inside their district. */
export function settle(players) {
  for (const [id, d] of Object.entries(DISTRICTS)) {
    const residents = players.filter((p) => p.district === id).sort((a, b) => a.key.localeCompare(b.key));
    const { points, step } = homes(d.shape, residents.length);
    const taken = new Array(points.length).fill(false);
    for (const p of residents) {
      let i = hashString(p.key) % points.length;
      for (let n = 0; taken[i] && n < points.length; n++) i = (i + 1) % points.length;
      taken[i] = true;
      [p.x, p.y] = points[i];
      p.scale = Math.min(1, step / 52);
    }
  }
  return players.sort((a, b) => a.y - b.y); // painter's order
}
