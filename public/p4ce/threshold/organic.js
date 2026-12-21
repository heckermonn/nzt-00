// PR6 · Threshold, the organic directions. Three fragment shaders that share the insignia's distance field with the
// rest of the page (threshold.js uploads it as an R16F texture, in units of the 100-unit box, negative inside).
// D The Cell: a living gel cell, ray-marched as a distance field. Each character buds a daughter cell; with the code
//   they gather on the insignia's outline and fuse into it, and it dilates open as the door you pass through.
// E Ink bloom: deep blue blooming in the chalk like ink in water. The code's drop blooms into tendrils that settle into
//   the insignia, then the ink thins to mist and you go through it.
// F Frost: the page is frosted glass that your cursor breathes clear. The code crystallises the frost into the insignia,
//   which thaws open from the inside into light.

const COMMON = `#version 300 es
precision highp float;
uniform vec2 uRes, uC; uniform float uT, uS, uLight;
uniform sampler2D uSdf;
out vec4 o;
const vec3 CHALK = vec3(.949, .953, .937), MIST = vec3(.792, .835, .855), STEEL = vec3(.443, .545, .604);
const vec3 DEEP = vec3(.247, .4, .561), SKY = vec3(.647, .78, .859), INK = vec3(.09, .11, .122), NIGHT = vec3(.043, .055, .063);
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * n2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); float n = i.x + i.y * 57. + i.z * 113.;
  #define HH(o) fract(sin(n + o) * 43758.5453)
  return mix(mix(mix(HH(0.), HH(1.), f.x), mix(HH(57.), HH(58.), f.x), f.y), mix(mix(HH(113.), HH(114.), f.x), mix(HH(170.), HH(171.), f.x), f.y), f.z); }
float smin(float a, float b, float k) { float h = clamp(.5 + .5 * (b - a) / k, 0., 1.); return mix(b, a, h) - k * h * (1. - h); }
// the insignia, in sign units: x and y from -1 to 1 across its box, y up; distance in the same units
float sig(vec2 q) { float d = texture(uSdf, vec2(q.x, -q.y) * .5 + .5).r / 50.; return d + length(max(abs(q) - 1., 0.)); }
vec2 toSign(vec2 fc) { return (fc - uC) / (uS * .5); }
`;

// ---------------------------------------------------------------------------------------------------- D The Cell
export const CELL = COMMON + `
uniform vec3 uCam; uniform float uF, uForm, uOpen, uThin, uNuc, uRot;
uniform vec4 uBall[12]; uniform int uN; uniform vec3 uMag; uniform float uSpk, uSpkAll;
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float map(vec3 p) {
  p.xz = rot(uRot) * p.xz;
  float d = 1e3;
  for (int i = 0; i < 12; i++) { if (i >= uN) break; vec4 b = uBall[i]; if (b.w <= 0.) continue; d = smin(d, length(p - b.xyz) - b.w, .2); }
  if (uForm > 0.) {
    float sc = 1. + uOpen * 1.6;
    vec3 q = p / sc;
    vec2 w = vec2(sig(q.xy) + .03, abs(q.z) - .12);
    float key = fract(atan(-q.y, q.x) / 6.2831853 + .75);                 // where along the line, as the cells were placed
    float lf = clamp((uForm * 1.35 - key) / .35, 0., 1.);
    lf = lf * lf * (3. - 2. * lf);
    float ds = (min(max(w.x, w.y), 0.) + length(max(w, 0.)) - .075) * sc + (1. - lf) * .7;
    d = smin(d, ds, .16);
  }
  d += .012 * (n3(p * 3.2 + vec3(0, 0, uT * .4)) - .5);
  // ferrofluid: where the field is, the surface rises in a lattice of spikes toward the magnet (in front of the glass)
  float fld = uSpkAll + uSpk * exp(-dot(p.xy - uMag.xy, p.xy - uMag.xy) * 1.6);
  if (fld > .01 && d < .2) {
    vec2 lean = (uMag.xy - p.xy) * .12 * uSpk;
    vec2 g = (p.xy + lean * p.z) * 6.2, i = floor(g), f = fract(g); float md = 8.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = vec2(x, y), o = .5 + .16 * (vec2(h21(i + c), h21(i + c + 9.1)) - .5); md = min(md, length(c + o - f)); }
    float h = pow(max(0., 1. - md / .44), 1.35);          // cones, not bristles
    d -= h * .3 * smoothstep(.12, .7, fld) * smoothstep(.1, -.03, d) * smoothstep(.25, -.15, p.z);
  }
  return d;
}
vec3 nrm(vec3 p) { vec2 e = vec2(.003, -.003);
  return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx)); }
vec3 env(vec3 r) {                                                       // a studio round the page: grey walls, three softboxes, the chalk below
  vec3 c = mix(CHALK * .85, mix(STEEL * .55, MIST * .9, smoothstep(-.1, .8, r.y)), smoothstep(-.25, .05, r.y));
  c += 1.6 * smoothstep(.965, .99, dot(r, normalize(vec3(-.45, .75, -.5))));
  c += 1.1 * smoothstep(.02, .0, abs(r.x - .55 + r.y * .2)) * smoothstep(-.4, .3, r.y) * step(r.z, .2);   // a tall strip, right
  c += .7 * smoothstep(.94, .985, dot(r, normalize(vec3(.1, .95, .1))));
  return c;
}
vec3 page(vec2 uv) {
  float m = fbm(uv * 2.4 + vec2(uT * .015, -uT * .01));
  vec2 c = uv - .5;
  return mix(mix(CHALK, MIST, clamp(dot(c, c) * .5 + (m - .5) * .16, 0., 1.)), vec3(1.), uLight);
}
void main() {
  vec2 fc = gl_FragCoord.xy, uv = fc / uRes;
  vec3 ro = uCam, rd = normalize(vec3((fc - uC) / uF, 1.));
  vec3 col = page(uv);
  // the page sits behind the cell; the cell's shadow falls on it, soft
  vec3 P = ro + rd * ((1.1 - ro.z) / rd.z);
  if (ro.z < 1.) { float s = map(vec3(P.xy + vec2(.16, .24), 0.)); col *= 1. - .2 * smoothstep(.5, -.12, s); }
  float t = 0., d = 0.; bool hit = false;
  float inside = step(map(ro), 0.);
  if (inside < .5) for (int i = 0; i < 140; i++) { vec3 p = ro + rd * t; d = map(p); if (d < .001 + .0012 * t) { hit = true; break; } t += d * mix(.6, .5, uOpen); if (t > 9.) break; }
  if (hit) {
    vec3 p = ro + rd * t, n = nrm(p), r = reflect(rd, n);
    // black mirror: almost all of what you see is the studio, darkened head-on, full at grazing angles
    float fr = .05 + .95 * pow(1. - max(dot(n, -rd), 0.), 5.);
    vec3 e = env(r);
    col = INK * .35 * (.4 + .6 * max(n.y, 0.)) + e * mix(.16, .95, fr);
    col += .35 * pow(max(dot(r, normalize(vec3(-.45, .75, -.5))), 0.), 220.);
  }
  if (!hit && inside < .5) col = mix(col, vec3(1.), uOpen * uOpen * .45 * smoothstep(.65, 0., length((uv - .5) * vec2(uRes.x / uRes.y, 1.))));   // light beyond the opening
  if (inside > .5) col = INK * .6;
  col += (h21(fc + fract(uT)) - .5) * .012;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;

// ---------------------------------------------------------------------------------------------------- E Ink bloom
export const INKS = COMMON + `
uniform vec4 uDrop[12]; uniform int uNd; uniform float uGather, uThinI, uZoom; uniform vec2 uZc;
vec2 flow(vec2 p, float t) { return vec2(fbm(p * 1.3 + vec2(0, t * .05)), fbm(p * 1.3 + vec2(5.2, 1.3 - t * .04))) - .5; }
float bloom(vec2 p, vec4 dr) {
  float age = max(uT - dr.z, 0.); if (dr.z < 0.) return 0.;
  float r = dr.w * (1. - exp(-age * .7)) + .02 * age;
  vec2 q = p - dr.xy;
  // smoke, not blots: the drop's shape is carried twice by slow currents, and feathered by finer ones
  vec2 w1 = flow(p * 1.7 + dr.xy * 5., uT), w2 = flow(p * 3.4 + w1 * 1.6, uT * 1.3);
  vec2 qq = q + (w1 * 1.1 + w2 * .55) * r;
  float d = length(qq) / max(r, 1e-3);
  float wisp = fbm(qq * 6. / max(r, .25) + dr.xy * 9. + uT * .04);
  float body = exp(-d * d * 2.) * (.35 + 1.1 * wisp * wisp);
  body *= smoothstep(1.7, .5, d + (wisp - .5) * .6);
  return body * (.65 + .35 * exp(-age * .3)) * smoothstep(0., .1, age);
}
void main() {
  vec2 fc = gl_FragCoord.xy, uv = fc / uRes;
  vec2 q = toSign(fc);
  q = uZc + (q - uZc) / uZoom;
  float dens = 0.;
  for (int i = 0; i < 12; i++) { if (i >= uNd) break; dens += bloom(q, uDrop[i]) * (i == 0 ? 1. : 1. - uGather * .9); }
  // the ink settles into the insignia: the shape's edge is pulled by the same currents until they calm
  vec2 w = flow(q * 2.6, uT) * (1. - uGather) * .5;
  float sd = sig(q + w * .35) + (fbm(q * 9. + uT * .1) - .5) * .05 * (1.2 - uGather);
  float shape = smoothstep(.07, -.05, sd) * (.7 + .55 * fbm(q * 7. + flow(q * 3., uT) * 1.5 + uT * .03));   // still ink, not a stamp
  dens = mix(dens, max(dens * .25, shape * 1.15), uGather);
  dens = max(dens, 0.);
  dens *= uThinI;
  // paper, then ink that pools darker at its own edges like ink drying on chalk
  float paper = fbm(fc * .9 / 6.) * .5 + fbm(fc * .9 / 1.7) * .5;
  vec3 col = mix(CHALK, MIST, .12 + (paper - .5) * .12);
  float a = 1. - exp(-dens * 1.7);
  float rim = smoothstep(.05, .3, a) * smoothstep(.75, .3, a);
  vec3 ink = mix(SKY, DEEP, smoothstep(.0, .55, a));
  ink = mix(ink, INK * .9 + DEEP * .3, smoothstep(.65, 1., a));
  col = mix(col, ink, a * .96);
  col = mix(col, DEEP * .75, rim * .1 * (1. - uGather * .6));
  // the mist you go through at the end
  col = mix(col, mix(SKY, vec3(1.), .55), (1. - uThinI) * .7 * smoothstep(2., .0, length(q - uZc)));
  col = mix(col, vec3(1.), uLight);
  col += (h21(fc + fract(uT)) - .5) * .014;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;

// ---------------------------------------------------------------------------------------------------- F Frost
export const FROST = COMMON + `
uniform vec4 uBreath[10]; uniform vec2 uField; uniform float uKeys, uGrow, uIce, uThaw;
// the world behind the glass: a cool room in slow, soft light
vec3 beyond(vec2 uv) {
  vec3 c = mix(NIGHT * 1.6 + DEEP * .25, STEEL * .9, smoothstep(-.1, 1.2, uv.y));
  c += SKY * .55 * smoothstep(.45, 0., length((uv - vec2(.28 + .04 * sin(uT * .1), .72)) * vec2(1.6, 1.)));
  c += DEEP * .5 * smoothstep(.5, 0., length(uv - vec2(.8, .3 + .04 * cos(uT * .12))));
  c += MIST * .2 * smoothstep(.02, 0., abs(uv.x - .62 - .01 * sin(uT * .2))) * smoothstep(.2, .9, uv.y);   // a far upright
  return c;
}
// frost ferns: thin bright ridges that branch
float fern(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * (1. - abs(n2(p) * 2. - 1.)); p = mat2(1.7, 1.1, -1.1, 1.7) * p; a *= .55; } return pow(s, 9.); }
void main() {
  vec2 fc = gl_FragCoord.xy, uv = fc / uRes, q = toSign(fc);
  float px = 1. / uS;
  // frost: full, less where breath has wiped it, and growing back
  float frost = 1.;
  for (int i = 0; i < 10; i++) { vec4 b = uBreath[i]; if (b.z < 0.) continue; float age = uT - b.z;
    float r = b.w * (1. + age * .05); float clear = smoothstep(r, r * .25, length(fc - b.xy) + (fbm(fc / 40. + float(i)) - .5) * 50.);
    frost -= clear * exp(-age * .3) * .9; }
  frost = clamp(frost, 0., 1.);
  vec3 back = beyond(uv);
  // frosted glass: the room scattered to a cool milk, a fine grain, rare glints
  float grain = fbm(fc / 3.) - .5;
  vec3 frosted = mix(back, CHALK, .86) + grain * .025;
  frosted += step(.9996, h21(floor(fc / 3.))) * .25 * (.5 + .5 * sin(uT * 2. + h21(floor(fc / 3.) + 3.) * 30.));
  vec3 col = mix(back, frosted, frost);
  // each character: the frost thickens round the field
  vec2 fq = (fc - uField) / uS;
  float feather = smoothstep(.0, .6, uKeys) * smoothstep(.5 * (.4 + uKeys * .12), 0., length(fq * vec2(.42, 1.)) + (fbm(fq * 10.) - .5) * .25);
  col = mix(col, vec3(1.), feather * .35 * (1. - uGrow) * (.6 + .4 * fern(fc / uS * 18.)));
  // crystallising: ferns race out from the field across the glass, and the glass goes white
  float front = uGrow * 2.8 - length((fc - uField) / uS) - (fbm(fc / uS * 3.) - .5) * 1.1;
  float cry = smoothstep(0., .35, front);
  float edgeF = smoothstep(.0, .15, front) * smoothstep(.6, .15, front);
  float f2 = fern(fc / uS * 34. + vec2(0, uGrow));
  col = mix(col, mix(CHALK, vec3(1.), .5), cry * .85);
  col += vec3(1.) * f2 * (.1 * cry + .45 * edgeF); col -= (1. - f2) * cry * .025;
  col -= (1. - cry) * edgeF * .05;
  // the insignia as thick ice: relief, facets catching a turning light
  float sd = sig(q);
  float ice = smoothstep(.02, -.02, sd) * uIce;
  vec2 g = vec2(sig(q + vec2(px * 3., 0.)) - sd, sig(q + vec2(0., px * 3.)) - sd);
  float fac = n2(fc / uS * 30.);
  vec3 n = normalize(vec3(-g * 150. + (vec2(fac, n2(fc / uS * 30. + 4.)) - .5) * .5 * ice, 1.));
  float sh = pow(max(dot(reflect(vec3(0, 0, -1), n), normalize(vec3(cos(uT * .4) * .7, .45, .55))), 0.), 26.);
  vec3 iceC = mix(SKY * .65 + .22, vec3(1.), .3 + .45 * n.y);
  col = mix(col, iceC + sh * .8, ice);
  col = mix(col, DEEP * .85, ice * smoothstep(.0, -.015, sd) * smoothstep(-.05, -.015, sd) * .3);
  // the thaw: an opening that starts inside the ice and spreads out through the glass, light pouring in
  float k = uThaw * uThaw;
  float e = sd + .06 - k * 2.4 - (fbm(q * 3. + uT * .05) - .5) * .35 * k;
  float open = smoothstep(.02, -.02, e) * step(.0001, uThaw);
  float rim = smoothstep(.035, .0, abs(e - .02)) * step(.0001, uThaw);
  float melt = smoothstep(.12, .02, e) * (1. - open) * step(.0001, uThaw);              // wet, clearing glass just outside
  vec3 light = mix(back * 1.15, vec3(.97, .99, 1.), smoothstep(.15, 1., k));
  light += vec3(.9, .96, 1.) * .5 * smoothstep(.4, -.3, e) * k;
  col = mix(col, mix(col, back, .45), melt);
  col = mix(col, light, open);
  col = mix(col, vec3(1.), rim * .7 * (1. - k * .7));
  col = mix(col, vec3(1.), uLight);
  col += (h21(fc + fract(uT)) - .5) * .01;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;

// ---------------------------------------------------------------------------------------------------- G The Brand
// A white void. With the code a white door condenses out of it, rising from the floor. The insignia is drawn in the
// air in front of it as a hairline, fills into a forged iron, heats, and strikes: it brands itself into the door,
// leaving a burnt, glowing deboss that cools to ink. Then the door swings away from a doorway full of light.
export const DOOR = COMMON + `
uniform vec3 uCam; uniform float uF, uDoor, uGhost, uIron, uLift, uHeat, uBrand, uBurn, uSmoke, uOpenA, uIronA;
const vec3 DH = vec3(.5, 1.1, .045);
const vec2 SC = vec2(0., .2); const float SS = .34;
const vec3 LK = normalize(vec3(-.5, .6, -.65));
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
// the iron fills along its line, the way the hairline was drawn
float sweep(vec2 q, float f) { float key = fract(atan(-q.y, q.x) / 6.2831853 + .75); float l = clamp((f * 1.35 - key) / .35, 0., 1.); return l * l * (3. - 2. * l); }
void main() {
  vec2 fc = gl_FragCoord.xy, uv = fc / uRes;
  vec3 ro = uCam, rd = normalize(vec3((fc - uC) / uF, 1.));
  float open = smoothstep(.0, .7, uOpenA - .05);
  vec3 col = CHALK + (fbm(uv * 2.2 + uT * .01) - .5) * .014;
  // the floor exists only as the shadow of what stands on it
  if (rd.y < 0.) {
    vec3 fp = ro + rd * ((-DH.y - ro.y) / rd.y);
    vec3 lp = toL(fp); vec2 bq = abs(lp.xz) - DH.xz; float bd = length(max(bq, 0.)) + min(max(bq.x, bq.y), 0.);
    float ao = exp(-max(bd, 0.) * 9.) * .2 + exp(-max(bd, 0.) * 2.2) * .07;
    float cst = smoothstep(.9, 0., length((fp.xz - vec2(.35, .7)) * vec2(1., .55)));   // long and soft, away from the key
    col *= 1. - max(uDoor, uGhost) * (ao + cst * .05 * uDoor);
    // light from the doorway pools on the floor in front of it
    col += open * .25 * smoothstep(.9, 0., length((fp.xz - vec2(0., -.35)) * vec2(1.3, .9))) * step(fp.z, 0.);
  }
  col *= 1. - .1 * open;
  // the doorway behind the door: light
  float tz = (-ro.z) / rd.z; vec3 zp = ro + rd * tz;
  float frame = step(abs(zp.x), DH.x) * step(abs(zp.y), DH.y) * step(0., tz);
  if (frame > 0.) col = mix(col, vec3(1.02), open);
  col += open * .12 * exp(-length(max(abs(zp.xy) - DH.xy, 0.)) * 4.) * step(0., tz);
  // the door
  vec3 rl = toL(ro), dl = dirL(rd); float t = 1e9; vec3 n;
  bool hit = slab(rl, dl, t, n);
  if (hit) {
    vec3 p = rl + dl * t;
    float rise = (p.y + DH.y) / (2. * DH.y);
    float m = uDoor * 1.4 - (rise * .85 + fbm(p.xy * 3.5 + 7.) * .5);
    float vis = smoothstep(0., .05, m);
    float front = smoothstep(.03, 0., abs(m)) * step(.001, uDoor) * (1. - smoothstep(.9, 1., uDoor));
    vec3 nn = n;
    float face = step(.5, -n.z);
    vec2 q = (p.xy - SC) / SS; float d = sig(q);
    vec2 gr = vec2(sig(q + vec2(.006, 0.)) - d, sig(q + vec2(0., .006)) - d) / .006;
    float g = face * uBrand * smoothstep(.01, -.01, d);
    float wall = face * uBrand * smoothstep(.022, 0., abs(d + .006));
    nn.xy -= gr * wall * .8; nn = normalize(nn);
    float dif = max(dot(nn, LK), 0.);
    vec3 base = mix(vec3(.76, .79, .8), vec3(1.), .2 + .8 * dif);
    base *= 1. - .12 * exp(-(p.y + DH.y) * 7.);
    base *= 1. - .1 * face * smoothstep(.06, 0., DH.x - abs(p.x)) * 0.;
    // the brand: a scorched halo, a charred floor in the groove, and the heat still in it
    float scorch = face * uBrand * smoothstep(.1, 0., d) * (1. - g);
    base = mix(base, vec3(.66, .62, .58), scorch * .45 * (.6 + .4 * fbm(q * 9.)));
    base = mix(base, mix(INK * 1.15, vec3(.2, .15, .12), .4) * (.8 + .4 * fbm(q * 14.)), g * .94);
    vec3 hot = mix(vec3(1., .36, .08), vec3(1., .84, .58), uBurn * uBurn);
    base += hot * uBurn * (g * 1.3 + scorch * .3 * uBurn);
    // the iron's shadow, sharpening as it comes in
    if (uIronA > 0. && face > .5) {
      vec2 qs = q - vec2(.14, -.2) * uLift * 2.2; float ds = sig(qs) + (1. - sweep(qs, uIron)) * .25;
      base *= 1. - uIronA * .16 * smoothstep(.03 + uLift * .35, -.02, ds) * (1. - uBrand);
    }
    base = mix(base, INK * 1.4, front * .55);
    col = mix(col, base, vis);
  }
  // the iron, in the air in front of the door
  if (uIronA > 0.) {
    float zI = -DH.z - uLift; float ti = (zI - ro.z) / rd.z;
    if (ti > 0. && ti < t + .001) {
      vec3 pI = ro + rd * ti; vec2 q = (pI.xy - SC) / SS;
      float px = 1.6 * ti / (uF * SS);
      float s0 = sig(q), lf = sweep(q, uIron), di = s0 + (1. - lf) * .25;
      float lineF = sweep(q, min(1., uIron * 1.6));                          // the hairline runs ahead of the metal
      float hair = smoothstep(px * 1.2, 0., abs(s0)) * lineF * (1. - smoothstep(.6, 1., uIron));
      float body = smoothstep(px, -px, di);
      vec2 gr = vec2(sig(q + vec2(.006, 0.)) - s0, sig(q + vec2(0., .006)) - s0) / .006;
      float bev = smoothstep(-.035, 0., s0);
      vec3 iron = INK * 1.25 + .5 * bev * pow(max(dot(normalize(-gr + 1e-5), normalize(LK.xy)), 0.), 3.) + .04 * fbm(q * 20.);
      vec3 heatC = mix(vec3(.85, .2, .04), vec3(1., .9, .72), uHeat * uHeat);
      iron = mix(iron, heatC, uHeat * (.45 + .55 * smoothstep(0., -.04, s0)));
      float halo = uHeat * uIronA * smoothstep(.22, 0., di) * (1. - body);
      col *= mix(vec3(1.), vec3(1., .78, .6), halo * .55);
      col = mix(col, INK * 1.3, hair * uIronA * .8);
      col = mix(col, iron, body * uIronA);
    }
  }
  // smoke off the brand, rising and thinning
  if (uSmoke > 0.) {
    float tf = (-DH.z - ro.z) / rd.z; vec2 q = ((ro + rd * tf).xy - SC) / SS;
    vec2 sq = q - vec2(.1 * sin(q.y * 2. + uT), -uT * .35);
    float src = smoothstep(.5, -.05, sig(vec2(q.x, q.y - .35 * (1. - uSmoke) - .25 * fbm(q * 2. + uT * .3))));
    float dens = uSmoke * src * smoothstep(.35, .8, fbm(sq * 2.6));
    col = mix(col, vec3(.7, .72, .73), dens * .55);
  }
  col = mix(col, vec3(1.), uLight);
  col += (h21(fc + fract(uT)) - .5) * .01;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;
