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

const PARKS = [[470, 1010, 120], [1500, 1700, 135], [1650, 420, 105], [520, 2330, 100]];

const ROADS = [ // highways linking the islands
  [[520, 780], [560, 1120], [900, 1300], [1330, 1320], [1620, 1500], [1500, 1900], [1100, 2130], [700, 2180], [330, 2090]],
  [[1420, 300], [1370, 720], [1200, 1060], [930, 1280], [610, 1470], [520, 1760], [590, 2040], [820, 2440]],
  [[120, 1420], [500, 1330], [900, 1300]],
  [[1330, 1320], [1850, 1270]],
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
function curve(points) {
  const p = new Path2D();
  p.moveTo(...points[0]);
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i], [nx, ny] = points[i + 1];
    p.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  }
  p.lineTo(...points.at(-1));
  return p;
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

const ROAD_PATHS = ROADS.map(curve);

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

  // bridges go under the land, so only the over-water part shows
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#7b55b8';
  ctx.lineWidth = 36;
  ROAD_PATHS.forEach((p) => ctx.stroke(p));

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

  ROAD_PATHS.forEach((p) => {
    ctx.strokeStyle = '#12061f'; ctx.lineWidth = 28; ctx.stroke(p);
    ctx.strokeStyle = '#c4b0e8'; ctx.lineWidth = 15; ctx.stroke(p);
    if (detail) {
      ctx.strokeStyle = '#4fae3c'; ctx.lineWidth = 3;
      ctx.setLineDash([22, 20]); ctx.stroke(p); ctx.setLineDash([]);
    }
  });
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
        if ([[-m, 0], [m, 0], [0, -m], [0, m]].every(([dx, dy]) => inside([p[0] + dx, p[1] + dy], shape))) out.push(p);
      }
    }
    if (out.length >= needed * 1.15 || step < 14) return { points: out, step };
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
