import { initData } from './telegram.js';

/** `?demo=1` shows fake players, for previewing outside Telegram. */
export const isDemo = new URLSearchParams(location.search).has('demo');

export async function loadMap() {
  if (isDemo) return demoData();
  const res = await fetch('/api/map', {
    headers: { authorization: `tma ${initData}` },
    signal: AbortSignal.timeout?.(12_000),
  });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  return res.json();
}

function demoData() {
  const names = ['آرش', 'کامی', 'پدرام', 'سامان', 'مهراد', 'نیما', 'بابک', 'شایان', 'رامین', 'فرزاد'];
  const players = Array.from({ length: 180 }, (_, i) => {
    const size = Math.round((110 * (1 - i / 180) ** 2.2 - 1) * 2) / 2;
    return {
      key: `demo-${(i * 7919) % 10007}`, name: `${names[i % names.length]} ${i + 1}`, size, rank: i + 1,
      vip: i % 17 === 0, me: i === 41,
      district: size >= 30 ? 'dolbazan' : size >= 5 ? 'dudulestan' : 'chucholestan',
    };
  });
  return { total: players.length, registered: true, players };
}
