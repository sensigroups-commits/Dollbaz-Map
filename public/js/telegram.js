/** Thin, version-safe wrapper around the Telegram WebApp SDK. */

const tg = window.Telegram?.WebApp;
const atLeast = (v) => Boolean(tg?.isVersionAtLeast?.(v));

export const initData = tg?.initData ?? '';

export function boot() {
  if (!tg) return;
  tg.ready();
  tg.expand();
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--violet-800').trim();
  if (atLeast('6.1')) { tg.setHeaderColor(bg); tg.setBackgroundColor(bg); }
  if (atLeast('7.10')) tg.setBottomBarColor(bg);
  if (atLeast('7.7')) tg.disableVerticalSwipes(); // map panning must not close the app
}

export function haptic(kind = 'light') {
  if (!atLeast('6.1')) return;
  if (kind === 'select') tg.HapticFeedback.selectionChanged();
  else tg.HapticFeedback.impactOccurred(kind);
}

export function backButton(onBack) {
  if (!atLeast('6.1')) return () => {};
  tg.BackButton.onClick(onBack);
  return (visible) => (visible ? tg.BackButton.show() : tg.BackButton.hide());
}
