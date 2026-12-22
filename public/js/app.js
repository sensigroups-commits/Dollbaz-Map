import { WORLD, DISTRICTS, TROPHY, drawCity, settle } from './world.js';
import { createCamera } from './camera.js';
import { loadMap, isDemo } from './api.js';
import { boot, haptic, backButton } from './telegram.js';

const $ = (sel) => document.querySelector(sel);
const fa = (n) => new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 1 }).format(n);
// Names come from users: drop emoji (the UI is icon-only) and tidy whitespace.
const clean = (s) => String(s ?? '').replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\u200D]/gu, '').trim() || 'بی‌نام';
// Persian/Arabic letter variants should match each other in search.
const fold = (s) => s.toLocaleLowerCase('fa').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, '');

// Same ladder as the bot's titles.js, minus the emoji.
const TITLES = [[1, 'بوبول'], [5, 'دول موشی'], [10, 'بهمن دول'], [15, 'دول عروسکی'], [20, 'دول کفتری'], [30, 'دول کلفت'], [40, 'چول'], [50, 'دول دراگون'], [60, 'دول کاگانی'], [70, 'دول موشکی'], [80, 'دول خر'], [90, 'دول سینز'], [100, 'سالار']];
const titleOf = (size) => (TITLES.findLast(([min]) => size >= min) ?? TITLES[0])[1];

const canvas = $('#map');
const ctx = canvas.getContext('2d');
const radar = $('#radar');
const radarCtx = radar.getContext('2d');
const radarBase = document.createElement('canvas');

const sprites = Object.fromEntries(['eggplant', 'eggplant-vip', 'eggplant-me'].map((name) => {
  const img = new Image();
  img.src = `/icons/${name}.svg`;
  return [name, img];
}));
const trophy = new Image();
trophy.src = '/icons/trophy.svg';
let trophyScale = 1; // follows the eggplants of دول بازان so it stays a bit larger
const trophySize = () => Math.max(48 * trophyScale * 1.4, 22 / camera.z);
const hitsTrophy = (sx, sy) => {
  const [x, y] = camera.toWorld(sx, sy);
  return Math.hypot(x - TROPHY.x, y - TROPHY.y) < Math.max(trophySize() * 0.6, 24 / camera.z);
};

const spriteOf = (p) => (p.me ? 'eggplant-me' : p.vip ? 'eggplant-vip' : 'eggplant');

let players = [];
let selected = null;
let dirty = true;
let dpr = 1;

/* ---------- camera + rendering ---------- */
const invalidate = () => {
  if (dirty) return;
  dirty = true;
  requestAnimationFrame(render);
};

const camera = createCamera(canvas, WORLD, {
  onChange: invalidate,
  onTap: (x, y) => {
    if (hitsTrophy(x, y)) return openBoard();
    const hit = pick(x, y);
    if (hit) select(hit);
    else closeSheets();
  },
  onHover: (x, y) => canvas.classList.toggle('is-hovering', hitsTrophy(x, y) || Boolean(pick(x, y))),
});

/** Eggplant height in world units; never smaller than 13px on screen. */
const sizeOf = (p) => Math.max(48 * p.scale, 13 / camera.z) * (p.me ? 1.45 : 1);

function pick(sx, sy) {
  const [x, y] = camera.toWorld(sx, sy);
  let best = null, bestD = Infinity;
  for (const p of players) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < Math.max(sizeOf(p) * 0.6, 18 / camera.z) && d < bestD) [best, bestD] = [p, d];
  }
  return best;
}

function render() {
  dirty = false;
  const { width, height, z } = camera;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#1a0b2e';
  ctx.fillRect(0, 0, width, height);

  ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (width / 2 - camera.x * z), dpr * (height / 2 - camera.y * z));
  drawCity(ctx, z > 0.35);

  const [left, top] = camera.toWorld(-60, -60);
  const [right, bottom] = camera.toWorld(width + 60, height + 60);
  ctx.textAlign = 'center';
  ctx.direction = 'rtl';

  for (const p of players) {
    if (p.x < left || p.x > right || p.y < top || p.y > bottom) continue;
    const s = sizeOf(p);
    if (p === selected || p.me) {
      ctx.strokeStyle = '#b8ff9e';
      ctx.lineWidth = 3 / z;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + s * 0.36, s * 0.55, s * 0.24, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.drawImage(sprites[spriteOf(p)], p.x - s / 2, p.y - s / 2, s, s);

    // name tags only when there is room for them
    if (z * p.scale > 1.25 || p === selected) {
      ctx.font = `${13 / z}px DolYekan, Tahoma, sans-serif`;
      ctx.lineWidth = 4 / z;
      ctx.strokeStyle = '#12061f';
      ctx.fillStyle = p.me ? '#b8ff9e' : '#f5efff';
      const label = p.me ? 'تو' : p.name.slice(0, 18);
      ctx.strokeText(label, p.x, p.y + s * 0.5 + 14 / z);
      ctx.fillText(label, p.x, p.y + s * 0.5 + 14 / z);
    }
  }

  const t = trophySize();
  ctx.imageSmoothingEnabled = false; // keep the pixel art crisp
  ctx.drawImage(trophy, TROPHY.x - t / 2, TROPHY.y - t / 2, t, t);
  ctx.imageSmoothingEnabled = true;

  placeSigns();
  drawRadar();
}

function placeSigns() {
  const scale = Math.min(1, Math.max(0.62, camera.z * 1.8));
  for (const sign of document.querySelectorAll('.sign')) {
    let [x, y] = camera.toScreen(...DISTRICTS[sign.dataset.district].sign);
    y -= sign.offsetHeight * scale + 16;
    // keep a sign readable while any part of its district is near the screen
    if (x > -40 && x < camera.width + 40) {
      const half = (sign.offsetWidth * scale) / 2;
      x = Math.min(camera.width - half - 6, Math.max(half + 6, x));
    }
    sign.style.transform = `translate(${x - sign.offsetWidth / 2}px, ${y}px) scale(${scale})`;
  }
}

/* ---------- radar ---------- */
function paintRadarBase() {
  const { clientWidth: w, clientHeight: h } = radar;
  if (!w) return;
  for (const c of [radar, radarBase]) { c.width = w * dpr; c.height = h * dpr; }
  const b = radarBase.getContext('2d');
  b.fillStyle = '#12061f';
  b.fillRect(0, 0, radarBase.width, radarBase.height);
  b.scale(radarBase.width / WORLD.w, radarBase.height / WORLD.h);
  drawCity(b, false);
  b.fillStyle = '#b8ff9e';
  players.forEach((p) => b.fillRect(p.x - 9, p.y - 9, 18, 18));
}

function drawRadar() {
  if (!radar.width) return;
  const sx = radar.width / WORLD.w, sy = radar.height / WORLD.h;
  radarCtx.drawImage(radarBase, 0, 0);
  const [l, t] = camera.toWorld(0, 0);
  const [r, b] = camera.toWorld(camera.width, camera.height);
  radarCtx.strokeStyle = '#fff';
  radarCtx.lineWidth = 1.5 * dpr;
  radarCtx.strokeRect(l * sx, t * sy, (r - l) * sx, (b - t) * sy);
  radarCtx.drawImage(trophy, TROPHY.x * sx - 6 * dpr, TROPHY.y * sy - 6 * dpr, 12 * dpr, 12 * dpr);
  const me = players.find((p) => p.me);
  if (me) {
    radarCtx.fillStyle = '#ffd66b';
    radarCtx.beginPath();
    radarCtx.arc(me.x * sx, me.y * sy, 3.5 * dpr, 0, Math.PI * 2);
    radarCtx.fill();
  }
}

radar.addEventListener('pointerdown', (e) => {
  const r = radar.getBoundingClientRect();
  camera.flyTo(((e.clientX - r.left) / r.width) * WORLD.w, ((e.clientY - r.top) / r.height) * WORLD.h, Math.max(camera.z, 0.6));
  haptic();
});

/* ---------- sheets ---------- */
const setBack = backButton(() => closeSheets());

function openSheet(id) {
  closeSheets();
  $(id).hidden = false;
  setBack(true);
}

function closeSheets() {
  $('#card').hidden = $('#search').hidden = $('#top').hidden = true;
  selected = null;
  setBack(false);
  invalidate();
}

function select(p) {
  openSheet('#card');
  selected = p;
  $('#cardName').textContent = p.name;
  $('#cardIcon').src = sprites[spriteOf(p)].src;
  $('#cardTitle').textContent = p.size === null ? 'سایز محرمانه' : titleOf(p.size);
  $('#cardCrown').toggleAttribute('hidden', !p.vip);
  const size = $('#cardSize');
  if (p.size === null) size.textContent = '؟';
  else {
    const unit = document.createElement('small');
    unit.textContent = 'سانت';
    size.replaceChildren(fa(p.size), unit);
  }
  $('#cardRank').textContent = fa(p.rank);
  $('#cardDistrict').textContent = DISTRICTS[p.district].name;
  haptic('select');
  invalidate();
}

/** Top 50 by size, the same ordering as the bot's /top. */
function openBoard() {
  openSheet('#top');
  const span = (cls, text) => Object.assign(document.createElement('span'), { className: cls, textContent: text });
  const rows = players.filter((p) => p.rank <= 50).sort((a, b) => a.rank - b.rank).map((p) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.className = `is-${p.rank}${p.me ? ' is-me' : ''}`;
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `/icons/sprite.svg#${p.rank <= 3 ? 'crown' : 'cap'}`);
    icon.setAttribute('aria-hidden', 'true');
    icon.append(use);
    btn.append(span('board__rank', fa(p.rank)), icon, span('board__name', p.name), span('board__size', p.size === null ? '' : `${fa(p.size)} سانت`));
    btn.onclick = () => focusOn(p);
    li.append(btn);
    return li;
  });
  $('#board').replaceChildren(...rows);
  $('#board').scrollTop = 0;
  haptic('medium');
}

/** Centre on a player, nudged up so the card does not cover them. */
function focusOn(p) {
  const z = Math.min(3, 1.5 / p.scale);
  camera.flyTo(p.x, p.y + (camera.height * 0.16) / z, z);
  select(p);
}

function search() {
  const q = fold($('#query').value.trim());
  const hits = players.filter((p) => !q || fold(p.name).includes(q)).sort((a, b) => a.rank - b.rank).slice(0, 30);
  const items = hits.map((p) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    const name = document.createElement('span');
    const rank = document.createElement('span');
    name.textContent = p.name;
    rank.textContent = `رتبه ${fa(p.rank)}`;
    btn.append(name, rank);
    btn.onclick = () => focusOn(p);
    li.append(btn);
    return li;
  });
  if (!items.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'کسی با این اسم توی شهر نیست.';
    items.push(li);
  }
  $('#results').replaceChildren(...items);
}

let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3200);
}

/* ---------- controls ---------- */
// Leaves headroom at the top so the northern sign clears the title slab.
const overview = (ms) => {
  const z = Math.min(camera.width / WORLD.w, (camera.height - 130) / WORLD.h);
  camera.flyTo(WORLD.w / 2, WORLD.h / 2 - 50 / z, z, ms);
};
const on = (sel, fn) => $(sel).addEventListener('click', () => { haptic(); fn(); });

on('#btnIn', () => camera.zoomBy(1.5));
on('#btnOut', () => camera.zoomBy(1 / 1.5));
on('#btnAll', () => { closeSheets(); overview(); });
on('#btnRefresh', () => refresh(false));
on('#btnSearch', () => { openSheet('#search'); search(); $('#query').focus(); });
on('#btnMe', () => {
  const me = players.find((p) => p.me);
  if (me) focusOn(me);
  else toast('هنوز بادمجون نداری! توی ربات /start رو بزن.');
});
on('#retry', () => refresh(true));
$('#query').addEventListener('input', search);
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeSheets));
document.querySelectorAll('.sign').forEach((s) => s.addEventListener('click', () => {
  closeSheets();
  const shape = DISTRICTS[s.dataset.district].shape;
  const xs = shape.map((p) => p[0]), ys = shape.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  camera.flyTo(Math.min(...xs) + w / 2, Math.min(...ys) + h / 2, Math.min(camera.width / w, camera.height / h) * 0.9);
  haptic('medium');
}));
addEventListener('keydown', (e) => e.key === 'Escape' && closeSheets());

/* Parallax on the HUD + specular highlight that follows the finger. */
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  addEventListener('pointermove', (e) => {
    const root = document.documentElement.style;
    root.setProperty('--px', ((e.clientX / innerWidth - 0.5) * -0.6).toFixed(3));
    root.setProperty('--py', ((e.clientY / innerHeight - 0.5) * -0.6).toFixed(3));
    const glass = e.target.closest?.('.glass');
    if (glass) {
      const r = glass.getBoundingClientRect();
      glass.style.setProperty('--mx', `${e.clientX - r.left}px`);
      glass.style.setProperty('--my', `${e.clientY - r.top}px`);
    }
  }, { passive: true });
}

/* ---------- startup ---------- */
function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = canvas.clientWidth * dpr;
  canvas.height = canvas.clientHeight * dpr;
  camera.resize(canvas.clientWidth, canvas.clientHeight);
  paintRadarBase();
  invalidate();
}

async function refresh(first) {
  const loader = $('#loader');
  $('#retry').hidden = true;
  if (first) $('#loaderText').textContent = 'در حال کاشتن بادمجون‌ها…';
  try {
    const data = await loadMap();
    data.players.forEach((p) => (p.name = clean(p.name)));
    closeSheets();
    players = settle(data.players);
    trophyScale = players.find((p) => p.district === 'dolbazan')?.scale ?? 1;
    $('#total').textContent = `${fa(data.total)} بادمجون در شهر`;
    for (const sign of document.querySelectorAll('.sign')) {
      const n = players.filter((p) => p.district === sign.dataset.district).length;
      sign.querySelector('.sign__count').textContent = `${fa(n)} نفر`;
    }
    paintRadarBase();
    invalidate();
    loader.classList.add('is-done');
    if (first) overview(1100);
    else toast('نقشه تازه شد.');
  } catch (err) {
    console.error(err);
    const message = err.status === 401
      ? 'نقشه فقط از داخل تلگرام باز می‌شه. برنامه رو ببند و دوباره از ربات باز کن.'
      : 'نقشه بارگذاری نشد. اینترنتت رو چک کن و دوباره امتحان کن.';
    if (first) {
      $('#loaderText').textContent = message;
      $('#retry').hidden = false;
    } else toast(message);
  }
}

boot();
$('#demoBadge').hidden = !isDemo;
dirty = false;
new ResizeObserver(resize).observe(canvas);
resize();
camera.z = camera.min * 2;
Promise.all([trophy, ...Object.values(sprites)].map((img) => img.decode().catch(() => {})))
  .then(() => refresh(true));
document.fonts?.load('1rem DolYekan').then(invalidate).catch(() => {});
