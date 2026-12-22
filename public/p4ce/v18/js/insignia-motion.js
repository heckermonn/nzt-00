// PR6 / Institute: how each insignia moves. One idea each, taken from what the sign stands for:
//   ouroboros  continuity     takes its tail in its mouth and slithers round itself, back to where it began
//   djed       endurance      its courses lift apart and are set down again one by one, from the foundation up
//   scarab     beginnings     walks, and rolls the sun up; then opens its wing cases
//   shen       encirclement   the cord runs once round the ring and is tied off again
// pose(id, act, k) gives the outline at k (0 to 1) of an act, in the sign's own 100-unit box. Both acts begin and end
// on the sign exactly as drawn. Act 1 plays in the door while the name is read; act 2 as the door swings away.
import { INSIGNIA } from './insignia.js';

const { sin, cos, PI, min, max, hypot, atan2, sqrt } = Math, TAU = 2 * PI, D = PI / 180;
const lerp = (a, b, k) => a + (b - a) * k;
const sm = (a, b, x) => { const k = min(1, max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const hump = (k, a = 0.2, b = 0.8) => sm(0, a, k) * (1 - sm(b, 1, k));                       // in, hold, out

// the drawn outline as closed runs of points, close enough together to bend
const runs = {};
function runsOf(id) {
  return runs[id] ||= INSIGNIA[id].d.split('M').filter(Boolean).map((r) => {
    const p = r.replace('Z', '').split('L').map((q) => q.trim().split(/[ ,]+/).map(Number)), out = [];
    p.forEach((a, i) => { const b = p[(i + 1) % p.length], n = max(1, Math.ceil(hypot(b[0] - a[0], b[1] - a[1]) / 1.5)); for (let j = 0; j < n; j++) out.push([lerp(a[0], b[0], j / n), lerp(a[1], b[1], j / n)]); });
    return out;
  });
}
const path = (pts) => 'M' + pts.map((p) => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join('L') + 'Z';
const bend = (id, f) => [runsOf(id).map((r, i) => path(r.map((p) => f(p[0], p[1], i, r)))).join('')];
const turn = (x, y, cx, cy, a) => { const c = cos(a), s = sin(a), u = x - cx, v = y - cy; return [cx + u * c - v * s, cy + u * s + v * c]; };

function ouroboros(act, k) {
  const cx = 51, cy = 50.5, go = lerp(k, sm(0, 1, k), 0.75) * TAU, wave = hump(k, 0.22, 0.74) * (act === 1 ? 3 : 2.4), bite = hump(k, 0.14, 0.88);
  // the wave stands still and the body runs through it, which is how a snake moves; two lengths of wave, slowly drifting,
  // so it never settles into a pattern
  const at = (th) => wave * (0.9 * sin(4 * th + 0.6 + 1.6 * k) + 0.32 * sin(7 * th - 2.2 * k));
  const nod = 6 * D - go, tip = (at(nod + 0.1) - at(nod - 0.1)) / 0.2 / 30, hx = cx + 31 * sin(nod), hy = cy - 31 * cos(nod);
  return bend('ouroboros', (x, y) => {
    let a = atan2(x - cx, cy - y) / D, r = hypot(x - cx, y - cy); if (a < 0) a += 360;       // clockwise from the top: neck, body, tail
    if (a < 336) { const w = sm(215, 327, a); a += 17 * w * bite; r += 1.6 * w * bite; }      // the tail reaches into the mouth
    // the head keeps its shape and turns with the neck, and the tip of the tail goes with it
    const th = a * D - go, h = a > 336 ? 1 : a > 180 ? sm(285, 327, a) * bite : 1 - sm(16, 42, a), q = r + at(th);
    const B = [cx + q * sin(th), cy - q * cos(th)]; if (!h) return B;
    const H = turn(cx + r * sin(th), cy - r * cos(th), hx, hy, -tip), o = at(nod);
    return [lerp(B[0], H[0] + o * sin(nod), h), lerp(B[1], H[1] - o * cos(nod), h)];
  });
}

const COURSE = [[4.3, 11], [11.6, 18.8], [20.2, 27.4], [28.8, 36], [37.4, 44.6], [46, 91.6]];  // cap, four courses, the shaft on its foot
function fall(t) {                                                                             // let go at 0, lands at 1, two small bounces
  if (t <= 0) return 1; if (t < 1) return 1 - t * t;
  if (t < 1.7) { const u = (t - 1.35) / 0.35; return 0.10 * (1 - u * u); } if (t < 2.1) { const u = (t - 1.9) / 0.2; return 0.025 * (1 - u * u); } return 0;
}
function djed(act, k) {
  const up = [], wide = [];
  for (let i = 0; i < 6; i++) {
    const n = 5 - i;                                                                           // how far up from the shaft
    if (act === 1) {
      const t = (k - 0.40 - 0.075 * n) / 0.10;
      up[i] = n * 3.7 * sm(0.02 * i, 0.26 + 0.02 * i, k) * fall(t);
      wide[i] = 1 + (t > 1 ? 0.10 * Math.exp(-(t - 1) * 1.8) * cos((t - 1) * 5) : 0) * (1 - sm(0.9, 1, k)) - 0.10 * min(1, up[i] / 8);
    } else { up[i] = n * 1.5 * hump(k, 0.35, 0.5); const w = sin(PI * sm(0.10 + 0.07 * n, 0.45 + 0.07 * n, k)); wide[i] = 1 + 0.13 * w; }
  }
  if (act === 2) wide[5] = 1;
  return bend('djed', (x, y) => {
    let i = 0; while (i < 5 && y > COURSE[i][1] + 0.01) i++;
    let d = up[i], w = wide[i];
    if (y < COURSE[i][0] - 0.01 && i) { const f = (y - COURSE[i - 1][1]) / (COURSE[i][0] - COURSE[i - 1][1]); d = lerp(up[i - 1], up[i], f); w = 1; }
    if (abs50(x) < 5.6) w = 1;
    if (i === 5) w = lerp(1, w, sm(80, 91, y));                                                // the foot takes the weight
    return [50 + (x - 50) * w, y - d];
  });
}
const abs50 = (x) => Math.abs(x - 50);

function scarab(act, k) {
  const on = hump(k, 0.15, 0.82), ph = k * TAU * (act === 1 ? 4 : 2), open = act === 2 ? hump(k, 0.35, 0.68) : 0;
  const rise = act === 1 ? on * (4.5 + 1.2 * sin(ph * 2)) : 8 * open, big = 1 + (act === 1 ? 0.06 : 0.22) * on;
  const sway = on * 1.6 * D * sin(ph), climb = on * (act === 1 ? 1.2 * sin(ph * 2 + 1) - 0.5 : 0);
  return bend('scarab', (x, y, i) => {
    if (i === 0) return [50 + (x - 50) * big + on * (act === 1 ? 1.2 * sin(ph) : 0), 14.5 + (y - 14.5) * big - rise];
    const side = x < 50 ? -1 : 1, o = abs50(x), front = i === 1 && y < 46;
    if (front) {
      const w = sm(10.5, 15, o) * on; [x, y] = turn(x, y, 50 + side * 11, 41, w * (10 * D * sin(ph) - side * (act === 1 ? 3 : -7) * D));
      y -= w * 1.5;
    } else if (y > 50) {
      const mid = y < 67, w = sm(13.8, 17.5, o) * on, s = mid ? -1 : 1;                        // opposite legs step together
      [x, y] = turn(x, y, 50 + side * (mid ? 14.5 : 13.5), mid ? 58 : 75, w * 15 * D * s * sin(ph));
      if (open) [x, y] = turn(x, y, 50 + side * 3, 52, -side * 17 * D * open);                 // the wing cases part
    }
    [x, y] = turn(x, y, 50, 55, sway); return [x, y - climb];
  });
}

function shen(act, k) {
  const go = lerp(k, sm(0, 1, k), 0.8) * TAU, h = 17 * D * hump(k, 0.10, 0.90), R = 24.75 + (act === 1 ? 1.8 : 2.6) * sin(PI * k) ** 2;
  const cy = 66.75 - R, a0 = PI + go + h, len = TAU - 2 * h, n = 160, o = [], inn = [];
  const pull = k > 0.86 ? sin(PI * (k - 0.86) / 0.14) : 0;                                     // the knot is drawn tight
  for (let i = 0; i <= n; i++) {
    const f = i / n, a = a0 + len * f, e = min(f, 1 - f) * len * R, c = 4.25 * min(1, h / (6 * D));
    let t = 4.25 * (c > 0.01 && e < c ? sqrt(max(0, 1 - (1 - e / c) ** 2)) : 1);
    t *= 1 + 0.26 * min(1, h / (10 * D)) * Math.exp(-((((1 - f) * len * R - 7) / 6) ** 2));      // the leading end, a little fuller
    o.push([50 + (R + t) * sin(a), cy - (R + t) * cos(a)]); inn.push([50 + (R - t) * sin(a), cy - (R - t) * cos(a)]);
  }
  const w = 9.5 + 3 * pull, b = 37.8 + 2 * pull, box = (x, y0, y1) => path([[50 - x, y0], [50 + x, y0], [50 + x, y1], [50 - x, y1]]);
  const bar = path([[50 - b, 77.9], [50 - b + 0.7, 77.2], [50 + b - 0.7, 77.2], [50 + b, 77.9], [50 + b, 85.6], [50 + b - 0.7, 86.3], [50 - b + 0.7, 86.3], [50 - b, 85.6]]);
  const ring = k > 0 && k < 1 ? [path(o.concat(inn.reverse()))] : [path(o) + path(inn)];
  return [...ring, box(6.5 - 0.8 * pull, 63.2, 77.4), box(w, 72.2, 74.6), bar];
}

const MOVES = { ouroboros, djed, scarab, shen };
/** The outline at k of an act: a list of path strings, each filled even-odd. */
export const pose = (id, act, k) => (k <= 0 || k >= 1 || !MOVES[id] ? [INSIGNIA[id].d] : MOVES[id](act, k));
/** The box the picture's moving mask covers, in the sign's units: a margin of 20 all round. */
export const BOX = 140;
