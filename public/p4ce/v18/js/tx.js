// PR6 / Institute: how the picture moves between screens.
// Three styles were reviewed (Dec 2026) beside the one the site had; C is the site's style. Pick one with ?tx=a|b|c|now, or the chip that
// shows in the preview; the choice is kept in this browser.
//   now  the Nov build: every room change is a full camera flight through the openings (1.6 to 5 s, slow in and out)
//   a    Wipe cut: the sheet that slides between Shop and Dispatches also covers a change of room; the camera cuts
//        behind it. About 0.7 s, no flight at all.
//   b    Express flight: the same flights, at most 1.3 s, leaving at speed and landing softly, with a short lens
//        breath; the page arrives with the move instead of after it.
//   c    Dive: the camera pushes into the room it is leaving while the sheet sweeps over, and settles back into the
//        next room as the sheet draws off. About 0.9 s.
const KEY = 'pr6.tx';
const q = new URLSearchParams(location.search).get('tx');
const bez = (x1, y1, x2, y2) => (t) => {
  // a CSS cubic-bezier, solved for x by Newton's method
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  let u = t;
  for (let i = 0; i < 6; i++) { const x = ((ax * u + bx) * u + cx) * u - t, d = (3 * ax * u + 2 * bx) * u + cx; if (Math.abs(d) < 1e-6) break; u -= x / d; }
  u = Math.min(1, Math.max(0, u));
  return ((ay * u + by) * u + cy) * u;
};
export const EASE = {
  express: bez(0.3, 0, 0.12, 1),   // gets going at once, spends most of its time arriving
  settle: bez(0.16, 1, 0.3, 1),
  dive: (t) => t * t * t,
};
export const TX = {
  now: { k: 'now', label: 'Now', room: null, out: 1, through: 5.4, fadeOut: 0.45, fadeIn: 0.45 },
  a: { k: 'a', label: 'A', cut: 'wipe', cover: 0.3, uncover: 0.5, room: 0.6, out: 0.65, through: 3.4, fadeOut: 0.14, fadeIn: 0.28 },
  b: { k: 'b', label: 'B', room: 0.7, out: 0.65, through: 3.4, fadeOut: 0.14, fadeIn: 0.3, fly: (L) => Math.min(1.3, Math.max(0.8, 0.55 + L / 110)), kick: 7 },
  c: { k: 'c', label: 'C', cut: 'dive', cover: 0.34, uncover: 0.55, settle: 0.8, room: 0.6, out: 0.65, through: 3.4, fadeOut: 0.14, fadeIn: 0.3 },
};
// lu picked C, the Dive (Dec 10 2026). The others stay reachable with ?tx= for comparison.
export const DEFAULT = window.PR6_TX && TX[window.PR6_TX] ? window.PR6_TX : 'c';
if (q && TX[q]) { try { localStorage.setItem(KEY, q); } catch (e) { /* ignore */ } }
export function txMode() {
  let v = null;
  try { v = localStorage.getItem(KEY); } catch (e) { v = TX[q] ? q : null; }
  return TX[v] || TX[DEFAULT];
}
export function setTx(k) { try { localStorage.setItem(KEY, k); } catch (e) { /* ignore */ } }
/** The review chip: Now / A / B / C. Shown in the preview, or when the address names a style. */
export function txChip(onPick) {
  if (!(window.PR6_TXCHIP || q)) return;
  const el = document.createElement('div'); el.id = 'txchip'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Transition style (review)');
  const draw = () => {
    const cur = txMode().k;
    el.innerHTML = '<span>Transitions</span>' + Object.values(TX).map((m) => `<button type="button" data-tx="${m.k}" aria-pressed="${m.k === cur}">${m.label}</button>`).join('');
  };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-tx]'); if (!b) return; setTx(b.dataset.tx); draw(); if (onPick) onPick(b.dataset.tx); });
  draw(); document.body.appendChild(el);
}
