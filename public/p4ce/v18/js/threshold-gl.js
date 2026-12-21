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
  for (let i = 0; i < N * N; i++) { const on = a[i * 4 + 3] > 127; inF[i] = on ? 1e20 : 0; outF[i] = on ? 0 : 1e20; }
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
uniform vec3 uCam; uniform float uF, uYaw, uDim, uScan, uGhost, uIron, uLift, uHeat, uBrand, uBurn, uSmoke, uFlash, uWave, uEmber, uLeak, uOpenA, uIronA, uRays;
out vec4 o;
const vec3 CHALK = vec3(.949, .953, .937), MIST = vec3(.792, .835, .855), INK = vec3(.09, .11, .122), SKY = vec3(.647, .78, .859);
const vec3 DH = vec3(.5, 1.1, .045);
const vec2 SC = vec2(0., .2); const float SS = .34;
const vec3 LK = normalize(vec3(-.5, .6, -.65));
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * n2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }
float sig(vec2 q) { float d = texture(uSdf, vec2(q.x, -q.y) * .5 + .5).r / 50.; return d + length(max(abs(q) - 1., 0.)); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
// door space: the door turns on its left edge, away from you
vec3 toL(vec3 p) { p.x += DH.x; p.z += DH.z; p.xz = rot(uOpenA) * p.xz; p.x -= DH.x; p.z -= DH.z; return p; }
vec3 dirL(vec3 d) { d.xz = rot(uOpenA) * d.xz; return d; }
bool slab(vec3 ro, vec3 rd, out float t, out vec3 n) {
  vec3 m = 1. / rd, k = abs(m) * DH, a = -m * ro - k, b = -m * ro + k;
  float tn = max(max(a.x, a.y), a.z), tf = min(min(b.x, b.y), b.z);
  if (tn > tf || tf < 0.) return false;
  t = tn; n = -sign(rd) * step(a.yzx, a.xyz) * step(a.zxy, a.xyz); return true;
}
float keyOf(vec2 q) { return fract(atan(-q.y, q.x) / 6.2831853 + .75); }
float sweep(vec2 q, float f) { float l = clamp((f * 1.35 - keyOf(q)) / .35, 0., 1.); return l * l * (3. - 2. * l); }
vec3 RO, RD;
vec2 proj(vec3 p) { vec3 c = p - RO; c.xz = rot(-uYaw) * c.xz; return uC + uF * c.xy / max(c.z, .05); }
void main() {
  vec2 fc = gl_FragCoord.xy, uv = fc / uRes;
  vec3 rd = normalize(vec3((fc - uC) / uF, 1.)), ro = uCam;
  ro.xz = rot(uYaw) * ro.xz; rd.xz = rot(uYaw) * rd.xz; RO = ro; RD = rd;
  float open = smoothstep(.0, .7, uOpenA - .05);
  // the void: white; once the door is coming the room goes down to a cool grey, so light can be seen
  vec2 vq = (uv - .5) * vec2(uRes.x / uRes.y, 1.);
  vec3 room = mix(CHALK, mix(MIST * .93, vec3(.7, .74, .76), smoothstep(.2, 1.1, length(vq))), uDim);
  vec3 col = room + (fbm(uv * 2.2 + uT * .01) - .5) * .014;
  // the floor exists only as the shadow of what stands on it
  if (rd.y < 0.) {
    vec3 fp = ro + rd * ((-DH.y - ro.y) / rd.y);
    vec3 lp = toL(fp); vec2 bq = abs(lp.xz) - DH.xz; float bd = length(max(bq, 0.)) + min(max(bq.x, bq.y), 0.);
    float ao = exp(-max(bd, 0.) * 9.) * .22 + exp(-max(bd, 0.) * 2.2) * .07;
    float cst = smoothstep(.9, 0., length((fp.xz - vec2(.35, .7)) * vec2(1., .55)));
    col *= 1. - max(uScan, uGhost) * (ao + cst * .06 * uScan);
    // the scan's light on the floor, the strike's ring running out across it, the doorway's light pooling
    float r = length(fp.xz);
    col *= 1. - .22 * exp(-pow((r - uWave * 5.) * 5., 2.)) * (1. - uWave) * step(.001, uWave);
    col += vec3(.75, .9, 1.) * .3 * exp(-length(fp.xz) * 2.5) * smoothstep(0., .1, uScan) * (1. - smoothstep(.9, 1., uScan));
    col += open * .55 * smoothstep(1.2, 0., length((fp.xz - vec2(0., -.45)) * vec2(1.2, .8))) * step(fp.z, 0.);
    col += uLeak * .12 * smoothstep(.5, 0., length((fp.xz - vec2(0., -.1)) * vec2(1., 2.)));
  }
  // the doorway behind the door: light, and light leaking round the door's edges before it opens
  float tz = (-ro.z) / rd.z; vec3 zp = ro + rd * tz;
  float frame = step(abs(zp.x), DH.x) * step(abs(zp.y), DH.y) * step(0., tz);
  float outside = length(max(abs(zp.xy) - DH.xy, 0.));
  col = mix(col, vec3(1.08, 1.06, 1.02), frame * open);
  col += (open * .35 + uLeak * .25) * exp(-outside * 6.) * step(0., tz) * (1. - frame * open);
  // the door
  vec3 rl = toL(ro), dl = dirL(rd); float t = 1e9; vec3 n;
  bool hit = slab(rl, dl, t, n);
  if (hit) {
    vec3 p = rl + dl * t;
    // it is built by a line of light rising from the floor; above the line only its edges, like a drawing
    float hs = -DH.y + uScan * (2. * DH.y + .2) + (n2(p.xz * 20. + p.y) - .5) * .015;
    float below = smoothstep(.004, -.004, p.y - hs);
    vec3 ap = abs(p);
    vec3 e3 = DH - ap + abs(n) * 9.; float ed = min(e3.x, min(e3.y, e3.z));
    float px = 1.2 * t / uF;
    float wire = smoothstep(px * 1.5, 0., ed) * smoothstep(0., .02, uScan) * (1. - below);
    float band = exp(-pow((p.y - hs) * 38., 2.)) * step(.001, uScan) * (1. - smoothstep(.92, 1., uScan));
    vec3 nn = n;
    float face = step(.5, -n.z);
    vec2 q = (p.xy - SC) / SS; float d = sig(q);
    vec2 gr = vec2(sig(q + vec2(.006, 0.)) - d, sig(q + vec2(0., .006)) - d) / .006;
    float g = face * uBrand * smoothstep(.01, -.01, d);
    float wall = face * uBrand * smoothstep(.022, 0., abs(d + .006));
    nn.xy -= gr * wall * .8; nn = normalize(nn);
    float dif = max(dot(nn, LK), 0.);
    vec3 base = mix(vec3(.62, .66, .68), vec3(1.02), .15 + .85 * dif);
    base *= 1. - .14 * exp(-(p.y + DH.y) * 7.);
    // the brand: a scorched halo, a charred floor in the groove, the heat still in it, then light through it
    float scorch = face * uBrand * smoothstep(.1, 0., d) * (1. - g);
    base = mix(base, vec3(.62, .58, .54), scorch * .5 * (.6 + .4 * fbm(q * 9.)));
    base = mix(base, mix(INK * 1.15, vec3(.2, .15, .12), .4) * (.8 + .4 * fbm(q * 14.)), g * .94);
    vec3 hot = mix(vec3(1., .34, .06), vec3(1., .86, .6), uBurn * uBurn);
    base += hot * uBurn * (g * 1.5 + scorch * .35 * uBurn);
    base += vec3(1., .98, .95) * uLeak * (g * 1.4 + face * .5 * smoothstep(.14, 0., d) * (1. - g));
    // the iron's shadow, sharpening as it comes in
    if (uIronA > 0. && face > .5) {
      vec2 qs = q - vec2(.14, -.2) * uLift * 2.2; float ds = sig(qs) + (1. - sweep(qs, uIron)) * .25;
      base *= 1. - uIronA * .2 * smoothstep(.03 + uLift * .35, -.02, ds) * (1. - uBrand);
    }
    col = mix(col, base, below);
    col = mix(col, INK * .9, wire * .55);
    col += vec3(.8, .93, 1.) * band * 1.4;
  }
  // the iron, in the air in front of the door
  if (uIronA > 0.) {
    float zI = -DH.z - uLift;
    vec3 rl2 = rl, dl2 = dl; float ti = (zI - rl2.z) / dl2.z;
    if (ti > 0. && ti < t + .001) {
      vec3 pI = rl2 + dl2 * ti; vec2 q = (pI.xy - SC) / SS;
      float px = 1.6 * ti / (uF * SS);
      float s0 = sig(q), lf = sweep(q, uIron), di = s0 + (1. - lf) * .25;
      float F = min(1., uIron * 1.6);
      float lineF = sweep(q, F);
      float hair = smoothstep(px * 1.2, 0., abs(s0)) * lineF * (1. - smoothstep(.6, 1., uIron));
      // the point that draws it: a spark running ahead along the line
      float k = keyOf(q), hk = F * 1.35 - .14;
      float head = exp(-pow((k - hk) * 16., 2.)) * step(F, .999) * step(.001, uIron);
      float body = smoothstep(px, -px, di);
      vec2 gr = vec2(sig(q + vec2(.006, 0.)) - s0, sig(q + vec2(0., .006)) - s0) / .006;
      float bev = smoothstep(-.035, 0., s0);
      vec3 iron = INK * 1.25 + .55 * bev * pow(max(dot(normalize(-gr + 1e-5), normalize(LK.xy)), 0.), 3.) + .05 * fbm(q * 20.);
      vec3 heatC = mix(vec3(.85, .18, .03), vec3(1., .9, .72), uHeat * uHeat);
      iron = mix(iron, heatC * (1. + .4 * uHeat), uHeat * (.45 + .55 * smoothstep(0., -.04, s0)));
      float halo = uHeat * uIronA * smoothstep(.3, 0., di) * (1. - body);
      col += vec3(1., .45, .15) * halo * .45;
      col = mix(col, INK * 1.3, hair * uIronA * .8);
      col = mix(col, iron, body * uIronA);
      col += vec3(1., .92, .8) * head * (smoothstep(px * 5., 0., abs(s0)) * 1.4 + smoothstep(.2, 0., abs(s0)) * .35) * uIronA;
    }
  }
  // embers off the strike, and smoke rising and thinning
  if (uEmber >= 0. && uEmber < 2.4) {
    float a = 0.;
    for (int i = 0; i < 40; i++) {
      float fi = float(i), h1 = h21(vec2(fi, 3.1)), h2 = h21(vec2(fi, 7.7)), h3 = h21(vec2(fi, 1.3));
      float an = h1 * 6.2831853, r0 = .5 + .45 * h2;
      vec3 p0 = vec3(SC + SS * r0 * vec2(cos(an), sin(an)), -DH.z - .01);
      vec3 v = vec3(cos(an) * (.4 + 1.2 * h3), sin(an) * (.4 + .9 * h3) + .9, -(.6 + 1.6 * h2));
      float te = uEmber * (.7 + .6 * h3);
      vec3 pe = p0 + v * te + vec3(0., -1.9, 0.) * te * te;
      vec2 s = proj(pe); float life = 1. - te / 1.6;
      if (life > 0.) a += life * smoothstep(2.2 + 2. * h2, 0., length(fc - s)) + life * .25 * smoothstep(9., 0., length(fc - s));
    }
    col += vec3(1., .55, .2) * a;
  }
  if (uSmoke > 0.) {
    float tf = (-DH.z - ro.z) / rd.z; vec2 q = ((ro + rd * tf).xy - SC) / SS;
    vec2 sq = q - vec2(.1 * sin(q.y * 2. + uT), -uT * .35);
    float src = smoothstep(.55, -.05, sig(vec2(q.x, q.y - .35 * (1. - uSmoke) - .3 * fbm(q * 2. + uT * .3))));
    float dens = uSmoke * src * smoothstep(.3, .8, fbm(sq * 2.6));
    col = mix(col, vec3(.6, .63, .65), dens * .55);
  }
  // god rays out of the doorway once it opens
  if (uRays > 0.) {
    vec2 c = proj(vec3(0., .1, 0.)), dv = fc - c; float an = atan(dv.y, dv.x);
    float r = pow(fbm(vec2(an * 5., uT * .15)), 2.) * 1.6 + .2;
    col += vec3(1., .98, .94) * uRays * r * exp(-length(dv) / (uRes.y * .55)) * .7;
  }
  col = mix(col, vec3(1., .97, .92), uFlash);
  col = mix(col, CHALK, uLight);
  col += (h21(fc + fract(uT)) - .5) * .012;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;
