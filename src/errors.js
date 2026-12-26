// Keeps the last errors for the debug panel. Nothing is sent anywhere.
const MAX = 5;
const list = [];

export function reportError(message) {
  const text = String(message).slice(0, 160);
  if (list.at(-1) === text) return;
  list.push(text);
  if (list.length > MAX) list.shift();
}

export const lastErrors = () => list;

export function watchErrors(target) {
  target.addEventListener('error', (e) => reportError(e.message || 'load error'));
  target.addEventListener('unhandledrejection', (e) => reportError(e.reason?.message ?? e.reason));
}
