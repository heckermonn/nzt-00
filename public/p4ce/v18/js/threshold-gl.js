// PR6 / Institute: the threshold's picture. One fragment shader, ray traced: a white door in a white void, the
// visitor's insignia drawn in the air, forged, struck into the door, and the door opening on light. The insignia's
// distance field is built here in the browser from insignia.js (an exact Euclidean distance transform).
import { INSIGNIA } from './insignia.js';

export const N = 512;
function edt1(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}
function edt(g) {
  const f = new Float64Array(N), d = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1);
  for (let x = 0; x < N; x++) { for (let y = 0; y < N; y++) f[y] = g[y * N + x]; edt1(f, N, d, v, z); for (let y = 0; y < N; y++) g[y * N + x] = d[y]; }
  for (let y = 0; y < N; y++) { for (let x = 0; x < N; x++) f[x] = g[y * N + x]; edt1(f, N, d, v, z); for (let x = 0; x < N; x++) g[y * N + x] = d[x]; }
}
const cache = {};
/** The insignia's signed distance, N x N, in units of its 100-unit box, negative inside. */
export function sdfOf(id) {
  if (cache[id]) return cache[id];
  const c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d'); x.scale(N / 100, N / 100); x.fill(new Path2D(INSIGNIA[id].d), 'evenodd');
  const a = x.getImageData(0, 0, N, N).data, inF = new Float64Array(N * N), outF = new Float64Array(N * N);
  for (let i = 0; i < N * N; i++) { const k = a[i * 4 + 3] / 255, e = 0.5 - k; inF[i] = k === 1 ? 1e20 : k === 0 ? 0 : Math.max(0, -e) ** 2; outF[i] = k === 0 ? 1e20 : k === 1 ? 0 : Math.max(0, e) ** 2; }   // the outline's own softness places it between pixels
  edt(inF); edt(outF);
  const out = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) out[i] = (Math.sqrt(outF[i]) - Math.sqrt(inF[i])) * 100 / N;
  return (cache[id] = out);
}

export const VS = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;

export const FS = `#version 300 es
precision highp float;
uniform vec2 uRes, uC; uniform float uT, uLight;
uniform sampler2D uSdf;
uniform sampler2D uMask; uniform vec4 uSpk[56]; uniform vec2 uSpkT[56]; uniform vec3 uCam; uniform float uF, uYaw, uDim, uScan, uGhost, uIron, uLift, uHeat, uBrand, uSet, uMove, uBurn, uSmoke, uFlash, uWave, uEmber, uLeak, uOpenA, uIronA, uRays;
out vec4 o;
const vec3 CHALK = vec3(.949, .953, .937), MIST = vec3(.792, .835, .855), INK = vec3(.09, .11, .122), SKY = vec3(.647, .78, .859);
// the door and its frame, in metres: the door stands on the floor at y = -1.1, its face toward you at z = -DH.z
const vec3 DH = vec3(.496, 1.096, .038);
const float FLOOR = -1.1, JW = .07, FZ = .06;
const vec2 SC = vec2(0., .2); const float SS = .34;
const vec3 LK = normalize(vec3(-.55, .72, -.62));
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * n2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }
float sig(vec2 q) { float d = texture(uSdf, vec2(q.x, -q.y) * .5 + .5).r / 50.; return d + length(max(abs(q) - 1., 0.)); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float box(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
// the insignia as it moves: a drawn mask, sharp in x and softened in y (four taps, so the soft one has no grid in it)
vec2 moved(vec2 q, float pw) {
  vec2 u = vec2(q.x, -q.y) / 2.8 + .5; float e = 5. / 512.;
  float b = textureLod(uMask, u + vec2(e, e), 3.).r + textureLod(uMask, u + vec2(-e, e), 3.).r + textureLod(uMask, u + vec2(e, -e), 3.).r + textureLod(uMask, u - vec2(e, e), 3.).r;
  return vec2(textureLod(uMask, u, max(0., log2(pw * 512. / 2.8) - .3)).r, b * .25);
}
float keyOf(vec2 q) { return fract(atan(-q.y, q.x) / 6.2831853 + .75); }
float sweep(vec2 q, float f) { float l = clamp((f * 1.35 - keyOf(q)) / .35, 0., 1.); return l * l * (3. - 2. * l); }
// door space: it turns on its left edge, at the back, away from you
vec3 toL(vec3 p) { p.x += DH.x; p.z -= DH.z; p.xz = rot(uOpenA) * p.xz; p.x -= DH.x; p.z += DH.z; return p; }
float scanH() { return FLOOR + uScan * 2.45; }
// the scene: frame, door (with the brand cut into its face), and the iron in the air. id: 1 frame, 2 door, 3 iron
float frameD(vec3 p) {
  vec3 c = vec3(0., (FLOOR + DH.y + JW + FLOOR) * .5 + (DH.y + JW - (-FLOOR)) * 0., 0.);
  float far = max(max(abs(p.x) - DH.x - JW - .035, p.y - DH.y - JW - .035), abs(p.z) - .08); if (far > .14) return far;      // well clear of it: no need for the detail
  far = min(DH.x - .02 - abs(p.x), min(DH.y - .02 - p.y, p.y - FLOOR - .012)); if (far > .14) return far;           // and in the middle of the opening
  float outer = box(p - vec3(0., .5 * (DH.y + JW + FLOOR), 0.), vec3(DH.x + JW, .5 * (DH.y + JW - FLOOR), FZ), .008);
  float inner = box(p - vec3(0., -.2, 0.), vec3(DH.x + .004, DH.y + .204, 1.), .0);
  // an architrave steps forward round the outside, and the door, which opens away from you, shuts against a stop in front of it
  float cas = box(p - vec3(0., .5 * (DH.y + JW + .035 + FLOOR), -.012), vec3(DH.x + JW + .035, .5 * (DH.y + JW + .035 - FLOOR), FZ + .010), .006);
  float hole = box(p - vec3(0., -.2, 0.), vec3(DH.x + JW - .012, DH.y + JW - .012 + .2, 1.), .0);
  float stop = max(box(p - vec3(0., .5 * (DH.y + FLOOR), -DH.z - .011), vec3(DH.x + .02, .5 * (DH.y - FLOOR) + .02, .0095), .002), -box(p - vec3(0., -.2, 0.), vec3(DH.x - .018, DH.y + .182, 1.), .0));
  float sill = box(p - vec3(0., FLOOR + .004, 0.), vec3(DH.x, .005, FZ), .002);
  return min(min(max(outer, -inner), max(cas, -hole)), min(stop, sill));
}
// the door's metalwork, in the door's own space: two patch pivots on the hinge side and a slim upright pull
float fitD(vec3 l) {
  float py = abs(l.y) - (DH.y - .074);
  float piv = box(vec3(l.x + DH.x - .084, py, l.z + DH.z), vec3(.060, .034, .006), .003);
  float pin = max(length(vec2(l.x + DH.x - .048, py)) - .011, abs(l.z + DH.z + .006) - .004);
  float bar = length(vec2(l.x - DH.x + .062, l.z + DH.z + .040)) - .0085; bar = max(bar, abs(l.y + .10) - .17);
  float leg = max(length(vec2(abs(l.y + .10) - .135, l.x - DH.x + .062)) - .006, abs(l.z + DH.z + .018) - .020);
  return min(min(piv, pin), min(bar, leg));
}
float doorD(vec3 p) {
  vec3 l = toL(p);
  float d = box(l, DH, .005);
  if (uBrand > uSet && l.z < -DH.z + .03) {                                    // while the iron is still in it, the cut is full
    vec2 q = (l.xy - SC) / SS;
    if (abs(q.x) < 1.15 && abs(q.y) < 1.15) {
      float g = max(sig(q) * SS * .9, abs(l.z + DH.z) - .011 * uBrand);       // the brand, cut about a centimetre deep
      d = max(d, -g + .0015);
    }
  }
  return d;
}
float ironD(vec3 p) {
  if (uIronA < .01) return 1e3;
  float zc = -DH.z - uLift - .028;
  vec2 q = (p.xy - SC) / SS;
  float s = (sig(q) + (1. - sweep(q, uIron)) * .3) * SS * .92;
  return max(s, abs(p.z - zc) - .024) - .0035;
}
float map(vec3 p, out float id) {
  float f = frameD(p), d = doorD(p), i = ironD(p), h = d > .30 ? d - .07 : fitD(toL(p));        // the metalwork is only measured close to the leaf
  id = 1.; float m = f;
  if (d < m) { m = d; id = 2.; }
  if (h < m) { m = h; id = 2.5; }
  if (i < m) { m = i; id = 3.; }
  return m;
}
float mapS(vec3 p) { float id; return map(p, id); }
vec3 nrm(vec3 p) { vec2 e = vec2(.0007, -.0007);
  return normalize(e.xyy * mapS(p + e.xyy) + e.yyx * mapS(p + e.yyx) + e.yxy * mapS(p + e.yxy) + e.xxx * mapS(p + e.xxx)); }
// march inside the scene's bounds; hits above the scan line are not there yet
bool bounds(vec3 ro, vec3 rd, out float t0, out float t1) {
  vec3 c = vec3(0., .05, .45), b = vec3(1.25, 1.35, 1.25), m = 1. / rd, k = abs(m) * b, a = -m * (ro - c) - k, bb = -m * (ro - c) + k;
  t0 = max(max(a.x, a.y), a.z); t1 = min(min(bb.x, bb.y), bb.z); return t1 > max(t0, 0.);
}
bool march(vec3 ro, vec3 rd, int N, out float t, out float id) {
  float t0, t1; id = 0.; t = 1e9;
  if (!bounds(ro, rd, t0, t1)) return false;
  float s = max(t0, 0.);
  for (int i = 0; i < 110; i++) {
    if (i >= N) break;
    vec3 p = ro + rd * s; float d = map(p, id);
    if (d < .0004 * (1. + s)) {
      if (id < 2.8 && p.y > scanH()) { s += .01; continue; }
      t = s; return true;
    }
    s += d * .9; if (s > t1) break;
  }
  return false;
}
float shadow(vec3 p, vec3 l) {
  float r = 1., s = .01;
  for (int i = 0; i < 22; i++) { float id; float d = map(p + l * s, id); if (id < 2.8 && (p + l * s).y > scanH()) d = max(d, .05);
    if (id < 2.8) r = min(r, max(9. * d / s, smoothstep(.07, .13, d)));   // beyond that the scene only reports a safe step, not a distance
    s += clamp(d, .01, .2); if (r < .01 || s > 3.) break; }
  return clamp(r, 0., 1.);
}
// the iron's own shadow on the door: the insignia again, wide and faint while it hangs back, drawing in under the iron
// and darkening as it comes to the face
float ironSh(vec3 l) {
  if (uIronA < .01) return 1.;
  vec2 q = (l.xy - SC - vec2(.10, -.15) * uLift) / SS; float b = .035 + .55 * uLift;
  float s = sig(q);
  return 1. - uIronA * smoothstep(.2, 1., uIron) * step(-.03, uLift) * mix(.62, .10, smoothstep(0., .7, uLift)) * (1. - smoothstep(-b * .4, b, s));
}
float ao(vec3 p, vec3 n) { float a = 0., w = 1.; for (int i = 1; i <= 4; i++) { float h = .008 * float(i * i); a += w * (h - mapS(p + n * h)); w *= .6; } return clamp(1. - a * 9., 0., 1.); }
// a soft studio all round: what the lacquer and the floor reflect
vec3 studio(vec3 r) {
  vec3 c = mix(mix(MIST * .82, CHALK, smoothstep(-.3, .3, r.y)), vec3(1.02), smoothstep(.3, .95, r.y));
  c += .5 * smoothstep(.93, .99, dot(r, LK)) + .25 * smoothstep(.02, 0., abs(r.x + .8)) * step(0., r.y);
  return mix(c, c * vec3(.86, .89, .92), uDim * .6);
}
vec3 RO, RD;
vec2 proj(vec3 p) { vec3 c = p - RO; c.xz = rot(-uYaw) * c.xz; return uC + uF * c.xy / max(c.z, .05); }
vec3 room(vec2 uv) {
  vec2 vq = (uv - .5) * vec2(uRes.x / uRes.y, 1.);
  return mix(CHALK, mix(MIST * .93, vec3(.7, .74, .76), smoothstep(.2, 1.1, length(vq))), uDim) + (fbm(uv * 2.2 + uT * .01) - .5) * .012;
}
float openK() { return smoothstep(.0, .22, uOpenA - .012); }
// what is seen through the doorway: the room, and once the door opens, light
vec3 beyond(vec3 ro, vec3 rd, vec3 bg) {
  float tz = -ro.z / rd.z; if (tz < 0.) return bg;
  vec3 zp = ro + rd * tz;
  float inside = step(abs(zp.x), DH.x) * step(FLOOR, zp.y) * step(zp.y, DH.y);
  return mix(bg, vec3(1.08, 1.06, 1.02), inside * openK());
}
vec3 shade(vec3 p, vec3 rd, float id, out vec3 n) {
  n = nrm(p);
  vec3 l = toL(p);
  float sh = shadow(p + n * .002, LK), a = ao(p, n);
  float dif = max(dot(n, LK), 0.) * sh, amb = .55 + .45 * n.y;
  float fr = .04 + .96 * pow(1. - max(dot(n, -rd), 0.), 5.);
  vec3 r = reflect(rd, n);
  vec3 col;
  if (id > 2.4 && id < 2.6) {
    // satin steel
    return vec3(.60, .62, .64) * (.30 * amb * a + .35 * dif) + studio(r) * .52 * a + .6 * pow(max(dot(r, LK), 0.), 40.) * sh;
  }
  if (id > 2.8) {
    // the iron: forged dark steel, glowing as it heats, hottest along its edges
    vec2 q = (l.xy - SC) / SS; float s = sig(q);
    vec3 alb = INK * 1.1 + .03 * fbm(q * 30.);
    col = alb * (.35 * amb + 1.1 * dif) + studio(r) * mix(.12, .7, fr) * a;
    vec3 hc = mix(vec3(.9, .2, .03), vec3(1.05, .92, .74), uHeat * uHeat);
    col = mix(col, hc * (1.2 + .6 * uHeat), uHeat * (.35 + .65 * smoothstep(-.06, 0., s)));
    return col;
  }
  // white lacquer: soft diffuse, a clear coat that takes the studio at grazing angles
  vec3 alb = id < 1.5 ? vec3(.9, .91, .91) : vec3(.95, .955, .95);
  float fill = max(dot(n, normalize(vec3(.5, .25, -1.))), 0.);
  col = alb * (.5 * amb * a + .78 * dif + .22 * fill * a) + studio(r) * fr * .55 * a + .5 * pow(max(dot(r, LK), 0.), 90.) * sh;
  if (id > 1.5) {
    // light falls off down the leaf, so the flat of it is never one tone
    col *= mix(.90, 1.02, smoothstep(-1.1, 1., l.y)) * mix(1.015, .955, smoothstep(-.5, .5, l.x));
    if (l.z < -DH.z + .01) {
      // a fine line routed round the face, a hand's width in: a dark cut with a lit lower lip, never thinner than a pixel
      vec2 rq = abs(l.xy) - (DH.xy - .105); float rl = length(max(rq, 0.)) + min(max(rq.x, rq.y), 0.), pw = 1.2 * length(p - RO) / uF, hw = max(.0026, pw * .6);
      col *= 1. - .5 * min(1., .0026 / hw + .35) * (1. - smoothstep(hw - pw * .5, hw + pw * .5, abs(rl)));
      col += .05 * (1. - smoothstep(0., pw, abs(rl - hw - pw * .5)));
      col *= ironSh(l);
    }
    col += vec3(1.05, 1.02, .97) * openK() * .55 * smoothstep(-DH.x, DH.x, l.x) * smoothstep(-DH.z, DH.z, l.z);
    // before it opens: a thread of light round the edge
    vec2 eg = DH.xy - abs(l.xy); col += vec3(1., .98, .95) * uLeak * .9 * exp(-min(eg.x, eg.y) * 60.);
  }
  if (id > 1.5 && uBrand > 0.) {
    vec2 q = (l.xy - SC) / SS; float s = sig(q);
    float g = smoothstep(.006, -.006, s) * uBrand * step(l.z, -DH.z + .02);
    float scorch = smoothstep(.12, 0., s) * (1. - g) * uBrand * step(l.z, -DH.z + .002);
    col = mix(col, col * vec3(.82, .78, .74), scorch * .55 * (.6 + .4 * fbm(q * 9.)));
    col = mix(col, mix(INK * 1.2, vec3(.2, .15, .12), .45) * (.75 + .5 * fbm(q * 16.)) * (.6 + .4 * dif + .2), g * .95 * (1. - .8 * max(uLeak, uMove)));       // where the iron has moved off its print, the print is pale
    vec3 hot = mix(vec3(1., .32, .05), vec3(1., .86, .6), uBurn * uBurn);
    col += hot * uBurn * (g * 1.6 + scorch * .3 * uBurn);
    col += vec3(1., .98, .95) * uLeak * (g * 1.5 + .5 * smoothstep(.14, 0., s) * (1. - g) * step(l.z, -DH.z + .002));
    if (uSet > 0. && l.z < -DH.z + .002) {
      // the iron itself, driven in flush: drawn on the face so its edge is as sharp as print, with a narrow bevel that
      // takes the light. It cools from white through orange to black; the bevel dies away as the light comes round it
      float pw = length(p - RO) / uF / SS; vec2 e = vec2(.012, 0.);
      vec2 mv = uMove > 0. ? moved(q, pw) : vec2(0.);
      float in1 = mix(smoothstep(pw * .7, -pw * .7, s), mv.x, uMove), si = mix(s, .10 * (.5 - mv.y) - .01, uMove);     // its edge, and roughly how deep inside it we are
      vec2 sl = vec2(sig(q + e.xy) - sig(q - e.xy), sig(q + e.yx) - sig(q - e.yx)) / .024;
      float bev = smoothstep(-.035, -.005, s) * dot(sl, normalize(vec2(-.55, .8))) * (1. - uLeak) * (1. - uMove);
      vec3 ir = INK * (1.25 + .5 * (fbm(q * 30.) - .5) * (1. - uLeak)) + vec3(.16, .17, .18) * max(bev, 0.) - .03 * max(-bev, 0.);
      vec3 hc = mix(vec3(.9, .2, .03), vec3(1.05, .92, .74), uHeat * uHeat);
      ir = mix(ir, hc * (1.2 + .6 * uHeat), uHeat * (.7 + .3 * smoothstep(-.09, 0., si)));
      // the glow it throws on the door travels with it: its own heat, then the light behind
      float hl = mv.y * (1. - in1) * uMove * uSet; col += mix(vec3(1., .32, .05), vec3(1., .86, .6), uHeat * uHeat) * hl * uHeat * .9; col += vec3(1., .98, .95) * hl * uLeak * .5;
      col = mix(col, ir, uSet * in1);
    }
  }
  return col;
}
void main() {
  vec2 fc = gl_FragCoord.xy, uv = fc / uRes;
  vec3 rd = normalize(vec3((fc - uC) / uF, 1.)), ro = uCam;
  ro.xz = rot(uYaw) * ro.xz; rd.xz = rot(uYaw) * rd.xz; RO = ro; RD = rd;
  float open = openK();
  vec3 bg = room(uv);
  vec3 col = bg;
  float t, id; bool hit = march(ro, rd, 110, t, id);
  float tf = rd.y < 0. ? (FLOOR - ro.y) / rd.y : 1e9;
  if (hit && t < tf) {
    vec3 n; col = shade(ro + rd * t, rd, id, n);
  } else if (tf < 1e8) {
    // the floor: satin, a soft reflection of the door, its shadow and the light that comes under it
    vec3 fp = ro + rd * tf;
    vec3 fl = bg * mix(1., .93, uDim);
    float sh = mix(1., shadow(fp + vec3(0., .001, 0.), LK), max(uScan, uGhost));
    float bd = min(frameD(fp + vec3(0., .02, 0.)), doorD(fp + vec3(0., .02, 0.)));
    float cont = exp(-max(bd, 0.) * 22.) * .3 + exp(-max(bd, 0.) * 4.) * .08;
    fl *= (1. - cont * max(uScan, uGhost)) * (.82 + .18 * sh);
    // a ghost of the shadow, before anything stands there
    vec2 gq = abs(fp.xz) - vec2(.56, .06); float gd = length(max(gq, 0.));
    fl *= 1. - uGhost * (1. - uScan) * (exp(-gd * 14.) * .3);
    vec3 rr = reflect(rd, vec3(0., 1., 0.)); rr.xz += (vec2(n2(fp.xz * 7.), n2(fp.xz * 7. + 7.)) - .5) * .006 + (vec2(h21(fc + fract(uT)), h21(fc.yx + 3.7)) - .5) * .010 * clamp(length(fp.xz), .1, 1.2);
    float rt, rid; vec3 rc = beyond(fp, rr, studio(rr) * .95);
    if (march(fp + vec3(0., .001, 0.), rr, 56, rt, rid)) { vec3 rn; rc = shade(fp + rr * rt, rr, rid, rn); }
    float fres = .08 + .5 * pow(1. - max(-rd.y, 0.), 4.);
    fl = mix(fl, rc, fres * mix(.55, .8, uDim) * mix(1., .35, smoothstep(.2, 2.2, length(fp.xz))));
    // the strike's ring across the floor, the doorway's light, the leak under the door
    float r = length(fp.xz);
    fl *= 1. - .25 * exp(-pow((r - uWave * 5.) * 5., 2.)) * (1. - uWave) * step(.001, uWave);
    fl += vec3(.75, .9, 1.) * .3 * exp(-abs(fp.z) * 6.) * exp(-abs(fp.x) * 2.) * smoothstep(0., .1, uScan) * (1. - smoothstep(.9, 1., uScan));
    fl += open * .6 * smoothstep(1.4, 0., length((fp.xz - vec2(0., -.5)) * vec2(1.1, .75))) * smoothstep(.12, -.10, fp.z);
    fl += uLeak * .2 * smoothstep(.35, 0., length((fp.xz - vec2(0., -.06)) * vec2(.9, 3.)));
    col = mix(fl, bg, smoothstep(14., 40., tf));
    if (fp.z > 0.) col = beyond(ro, rd, col);          // floor seen through the doorway is lost in the light too
  }
  if (!(hit && t < tf)) col = (rd.y >= 0. || tf > 1e8) ? beyond(ro, rd, col) : col;
  if (!(hit && t < tf) && rd.y >= 0.) col = beyond(ro, rd, bg);
  // the line of light that builds the frame and the door, and the drawing of their edges above it
  if (uScan > 0. && uScan < 1.) {
    float tz = (-DH.z - ro.z) / rd.z; vec3 zp = ro + rd * tz;
    float hs = scanH(), inW = step(abs(zp.x), DH.x + JW);
    float band = exp(-pow((zp.y - hs) * 34., 2.)) * inW * step(FLOOR, zp.y) * step(zp.y, DH.y + JW);
    col += vec3(.82, .94, 1.) * band * 1.5;
    col += vec3(.75, .9, 1.) * exp(-pow((zp.y - hs) * 6., 2.)) * smoothstep(.9, 0., abs(zp.x)) * .12 * inW;
    float px = 1.4 * tz / uF;
    vec2 e = abs(zp.xy - vec2(0., .5 * (DH.y + JW + FLOOR))) - vec2(DH.x + JW, .5 * (DH.y + JW - FLOOR));
    float edge = min(abs(e.x), abs(e.y)); float rect = step(max(e.x, e.y), px);
    vec2 e2 = abs(zp.xy - vec2(0., .5 * (DH.y + FLOOR))) - vec2(DH.x, .5 * (DH.y - FLOOR));
    float edge2 = min(abs(e2.x), abs(e2.y)); float rect2 = step(max(e2.x, e2.y), px) * step(FLOOR + .001, zp.y);
    float wire = (smoothstep(px * 1.3, 0., edge) * rect + smoothstep(px * 1.3, 0., edge2) * rect2) * step(hs, zp.y);
    col = mix(col, INK * .9, wire * .5 * smoothstep(0., .05, uScan));
  }
  // the iron's hairline and the spark that draws it
  if (uIronA > 0. && uIron < .999) {
    float zI = -DH.z - uLift - .028 - .024, ti = (zI - ro.z) / rd.z;
    if (ti > 0.) {
      vec2 q = ((ro + rd * ti).xy - SC) / SS; float px = 1.5 * ti / (uF * SS);
      float s0 = sig(q), F = min(1., uIron * 1.6), k = keyOf(q);
      float hair = smoothstep(px * 1.2, 0., abs(s0)) * sweep(q, F) * (1. - smoothstep(.55, .95, uIron));
      float dk = abs(k - (F * 1.35 - .14)); dk = min(dk, abs(1. - dk)); float head = exp(-pow(dk * 16., 2.)) * step(F, .999) * step(.001, uIron);
      col = mix(col, INK, hair * .75);
      col += vec3(1., .9, .75) * head * (smoothstep(px * 5., 0., abs(s0)) * 1.6 + smoothstep(.22, 0., abs(s0)) * .4);
    }
  }
  // heat haze round the hot iron
  if (uIronA > 0. && uHeat > 0.) {
    float zI = -DH.z - uLift - .028, ti = (zI - ro.z) / rd.z; vec2 q = ((ro + rd * ti).xy - SC) / SS;
    float hal = smoothstep(.45, 0., sig(q) + (1. - sweep(q, uIron)) * .3);
    col += vec3(1., .45, .14) * hal * uHeat * uIronA * .35;
  }
  // sparks off the strike. No two alike: a few heavy ones that arc and bounce, many fine ones that die quickly. Each is a
  // bright head with a tail that thins, white when it leaves the iron, then orange, then a dull red
  if (uEmber >= 0. && uEmber < 2.2) {
    vec3 sum = vec3(0.);
    for (int i = 0; i < 56; i++) {
      vec4 sg = uSpk[i]; vec2 sh = uSpkT[i]; if (sh.x <= 0.) continue;       // both ends of the streak on screen; its width and its age (sparksAt)
      vec2 pa = fc - sg.xy, ba = sg.zw - sg.xy, s1 = sg.zw; float th = sh.x, k = sh.y, br = pow(1. - k, .9) * (.85 + .15 * sin(uT * 40. + float(i) * 7.));
      float hh = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-3), 0., 1.), d = length(pa - ba * hh);
      if (d > th * 32.) continue;
      float line = exp(-pow(d / (th * mix(.45, 1., hh)), 2.)) * hh * hh, glow = exp(-length(fc - s1) / (5. * th)) * .3;
      vec3 hue = mix(vec3(1., .96, .86), vec3(1., .56, .16), smoothstep(0., .4, k)); hue = mix(hue, vec3(.75, .16, .04), smoothstep(.45, 1., k));
      sum += hue * br * (line * 2.2 + glow);
    }
    // on a pale room light alone would vanish: the spark covers what is behind it
    float cov = clamp(max(sum.r, max(sum.g, sum.b)), 0., 1.);
    col = mix(col, sum / max(cov, .001) * min(1., cov * 1.2 + .4), cov);
  }
  // smoke off the brand, thin and slow
  if (uSmoke > 0.) {
    float tf2 = (-DH.z - ro.z) / rd.z; vec2 q = ((ro + rd * tf2).xy - SC) / SS;
    vec2 w = q * 1.6 + vec2(0., -uT * .45); w += .5 * vec2(fbm(w + uT * .1), fbm(w + 3.3 - uT * .1));
    float src = smoothstep(.7, -.1, sig(vec2(q.x, q.y - .5 * (1. - uSmoke) * 0. - .35 * clamp(q.y, 0., 2.))));
    float dens = uSmoke * src * smoothstep(.45, .85, fbm(w * 1.8)) * smoothstep(-1., .2, q.y);
    col = mix(col, vec3(.72, .74, .75), dens * .45);
  }
  if (uRays > 0.) {
    vec2 c = proj(vec3(0., .1, 0.)), dv = fc - c; float an = atan(dv.y, dv.x);
    float r = pow(fbm(vec2(an * 5., uT * .15)), 2.) * 1.6 + .2;
    col += vec3(1., .98, .94) * uRays * r * exp(-length(dv) / (uRes.y * .55)) * .7;
  }
  col = mix(col, vec3(1., .97, .92), uFlash);
  col = mix(col, CHALK, uLight);
  col += (h21(fc + fract(uT)) - .5) * .008;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;

/** Where the strike's sparks are, t seconds after it: fills seg (tail x, y, head x, y in pixels) and st (width, age 0 to 1). */
const rnd = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
export function sparksAt(t, cam, yaw, F, w, h, seg, st) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), px = h / 900;
  const ro = [cy * cam[0] - -sy * cam[2], cam[1], -sy * cam[0] + cy * cam[2]];
  for (let i = 0; i < 56; i++) {
    const h1 = rnd(i, 1), h2 = rnd(i, 2), h3 = rnd(i, 3), heavy = rnd(i, 4) > 0.8, te = t - 0.1 * h2 * h2, span = heavy ? 1.1 + 0.8 * h3 : 0.3 + 0.6 * h3, k = te / span;
    st[i * 2] = 0; if (te <= 0 || k >= 1) continue;
    const an = h1 * Math.PI * 2, sp = heavy ? 1 + 1.3 * h3 : 1.2 + 3.4 * h3 * h3, drag = heavy ? 0.7 : 3.2, r = 0.34 * (0.5 + 0.3 * h2);
    const v = [Math.cos(an) * sp, Math.sin(an) * sp * 0.8 + 0.55, -(0.3 + 1.6 * h2) * (heavy ? 0.7 : 1)], tb = Math.max(te - (heavy ? 0.03 : 0.04) * (1 - 0.5 * k), 0);
    const at = (s) => {
      const e = (1 - Math.exp(-drag * s)) / drag; let y = 0.2 + r * Math.sin(an) + v[1] * e - 2.6 * s * s; if (y < -1.1) y = -1.1 + (-1.1 - y) * 0.22;      // it bounces, low, off the floor
      const c = [r * Math.cos(an) + v[0] * e - ro[0], y - ro[1], -0.048 + v[2] * e - ro[2]];
      const x = cy * c[0] - sy * c[2], z = Math.max(sy * c[0] + cy * c[2], 0.05); return [w / 2 + F * x / z, h / 2 + F * c[1] / z];
    };
    const a = at(tb), b = at(te); seg.set([a[0], a[1], b[0], b[1]], i * 4); st[i * 2] = px * (heavy ? 2.1 : 1.05) * (0.6 + 0.6 * h2); st[i * 2 + 1] = k;
  }
}

/** The moving insignia as a mask the picture can read: the pose is drawn on a small canvas and handed over with its mipmaps. */
export function maskOf(gl, box) {
  const M = 512, c = document.createElement('canvas'); c.width = c.height = M;
  const x = c.getContext('2d'), tex = gl.createTexture(), k = M / box;
  return {
    tex,
    draw(paths) {
      x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#000'; x.fillRect(0, 0, M, M);
      x.setTransform(k, 0, 0, k, k * (box - 100) / 2, k * (box - 100) / 2); x.fillStyle = '#fff';
      for (const d of paths) x.fill(new Path2D(d), 'evenodd');
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.activeTexture(gl.TEXTURE0);
    },
  };
}
