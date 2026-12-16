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
uniform vec4 uBall[12]; uniform int uN;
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
  return d + .02 * (n3(p * 3.2 + vec3(0, 0, uT * .4)) - .5) + .01 * sin(p.x * 8. + uT * 1.4) * sin(p.y * 7. - uT * 1.1);
}
vec3 nrm(vec3 p) { vec2 e = vec2(.003, -.003);
  return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx)); }
vec3 env(vec3 r) {                                                       // a soft white studio: a high window, a low bounce
  vec3 c = mix(MIST * .9, vec3(1.), smoothstep(-.3, .9, r.y));
  c += 1.3 * smoothstep(.93, .985, dot(r, normalize(vec3(-.45, .75, -.5))));
  c += .5 * smoothstep(.9, .99, dot(r, normalize(vec3(.8, .1, -.6))));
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
  if (ro.z < 1.) {
    float s = map(vec3(P.xy + vec2(.18, .26), 0.));
    col *= 1. - .15 * smoothstep(.55, -.15, s);
    col += vec3(.86, .93, 1.) * .16 * smoothstep(-.04, -.24, map(vec3(P.xy + vec2(.12, .17), 0.)));   // light the gel gathers onto the page
  }
  float t = 0., d = 0.; bool hit = false;
  float inside = step(map(ro), 0.);
  if (inside < .5) for (int i = 0; i < 110; i++) { vec3 p = ro + rd * t; d = map(p); if (d < .001 + .0012 * t) { hit = true; break; } t += d * mix(.85, .55, uOpen); if (t > 9.) break; }
  if (hit) {
    vec3 p = ro + rd * t, n = nrm(p);
    // how much gel the light goes through, and whether it passes the nucleus
    float th = 0., nu = 0.;
    for (int i = 1; i < 15; i++) { vec3 q = p + rd * (float(i) * .055); if (map(q) < 0.) th += .055;
      vec3 qn = q; qn.xz = rot(uRot) * qn.xz; nu += step(length(qn - uBall[0].xyz), uBall[0].w * .42) * .055; }
    vec3 rf = refract(rd, n, .75);
    vec2 off = rf.xy * (.04 + th * .1);
    vec3 behind = vec3(page(uv + off).r, page(uv + off * 1.07).g, page(uv + off * 1.15).b);   // a touch of dispersion
    vec3 sigma = vec3(1.15, .8, .52) * 1.9 * uThin;                     // deep blue where it is thick, clear where thin
    vec3 c = behind * exp(-sigma * th);
    c = mix(c, DEEP * .62, (1. - exp(-nu * 7.)) * uNuc);
    c += mix(SKY, DEEP, .4) * (1. - exp(-th * 1.2)) * .1;
    float fr = pow(1. - max(dot(n, -rd), 0.), 3.);
    vec3 L = normalize(vec3(-.45, .65, -.62));
    float sp = pow(max(dot(reflect(rd, n), L), 0.), 70.) + .35 * pow(max(dot(reflect(rd, n), normalize(vec3(.6, .2, -.8))), 0.), 30.);
    c = mix(c, env(reflect(rd, n)), .06 + fr * .6) + sp * .5;
    col = c;
  }
  if (!hit && inside < .5) col = mix(col, vec3(1.), uOpen * uOpen * .45 * smoothstep(.65, 0., length((uv - .5) * vec2(uRes.x / uRes.y, 1.))));   // light beyond the opening
  if (inside > .5) col = mix(page(uv) * exp(-vec3(1.05, .62, .32) * 1.1 * uThin), DEEP, .18);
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
