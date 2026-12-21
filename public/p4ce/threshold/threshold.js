// PR6 · Threshold: three directions for the invitation entry, one page.
// A The Cut: a mist void; the code's characters stream into the insignia, a slab condenses round it, a cutter engraves
//   it under a turning light, the cut goes through, the piece falls away into light and you pass through your shape.
// B The Pour: still black liquid; each key drops into it, the insignia rises as liquid metal and sets, deep-blue wax
//   pours out across the surface and the metal presses into it, the impression fills with light.
// C The Exposure: dark, one slit of light; the slit scans a sheet in a developing tray, the insignia develops, the print
//   rises to stand as the door, and light burns through it from the lines outward.
// One camera looks at one plane: the shader traces each pixel's ray to the plane, so tilts, orbits and the push
// through the opening are real perspective. Particles are drawn on a second canvas with the same camera.
// Prototype only: nothing is sent anywhere. The real build keeps v18's invitation check (Supabase invitation_check).
import { INSIGNIA, glyph } from '../v18/js/insignia.js';
import { CELL, INKS, FROST, DOOR } from './organic.js';
import * as SND from './sound.js';

const $ = (s) => document.querySelector(s);
const cv = $('#gl'), gl = cv.getContext('webgl2', { antialias: false, premultipliedAlpha: false });
const fx = $('#fx'), g2 = fx.getContext('2d');
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SEALS = { '0047RSRV': 'ouroboros', '7K2MQ9DX': 'djed', R4VN81TC: 'scarab', H6PZ3W5L: 'shen' };
const ORDER = ['ouroboros', 'djed', 'scarab', 'shen'];
const NAMES = { g: 'door', d: 'cell', e: 'ink', f: 'frost', p: 'page', a: 'cut', b: 'pour', c: 'exposure' };
const ORG = { d: 1, e: 1, f: 1, g: 1 };                             // the organic directions (organic.js)
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const io = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const out3 = (k) => 1 - Math.pow(1 - k, 3);
const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);

// ------------------------------------------------------------------------------------------------ signed distance
// The insignia path drawn into a canvas, then an exact Euclidean distance transform (Felzenszwalb) on both sides.
const N = 512;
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
function edt(grid) {
  const f = new Float64Array(N), d = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1);
  for (let x = 0; x < N; x++) { for (let y = 0; y < N; y++) f[y] = grid[y * N + x]; edt1(f, N, d, v, z); for (let y = 0; y < N; y++) grid[y * N + x] = d[y]; }
  for (let y = 0; y < N; y++) { for (let x = 0; x < N; x++) f[x] = grid[y * N + x]; edt1(f, N, d, v, z); for (let x = 0; x < N; x++) grid[y * N + x] = d[x]; }
  return grid;
}
// where along the outline a point is: the same sweep the shader draws with (starts at twelve o'clock, clockwise)
const sweepKey = (x, y) => ((Math.atan2(y - 50, x - 50) / (2 * Math.PI) + 0.5 + 0.25) % 1);
const cache = {};
function sdfOf(id) {
  if (cache[id]) return cache[id];
  const c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d'); x.scale(N / 100, N / 100); x.fill(new Path2D(INSIGNIA[id].d), 'evenodd');
  const a = x.getImageData(0, 0, N, N).data, inF = new Float64Array(N * N), outF = new Float64Array(N * N);
  for (let i = 0; i < N * N; i++) { const on = a[i * 4 + 3] > 127; inF[i] = on ? 1e20 : 0; outF[i] = on ? 0 : 1e20; }
  edt(inF); edt(outF);
  const out = new Float32Array(N * N); let best = 0, bi = 0; const edge = [];
  for (let i = 0; i < N * N; i++) {
    const s = (Math.sqrt(outF[i]) - Math.sqrt(inF[i])) * 100 / N;   // units of the 100 box; negative inside
    out[i] = s; if (s < best) { best = s; bi = i; }
    if (Math.abs(s) < 0.3) edge.push(i);
  }
  // the outline as points, in the order the line is drawn
  const pts = edge.map((i) => { const px = ((i % N) + 0.5) * 100 / N, py = (Math.floor(i / N) + 0.5) * 100 / N; return [px, py, sweepKey(px, py)]; }).sort((p, q) => p[2] - q[2]);
  const step = Math.max(1, Math.floor(pts.length / 700)), outline = pts.filter((_, i) => i % step === 0);
  return (cache[id] = { data: out, outline, anchor: [((bi % N) + 0.5) * 100 / N, (Math.floor(bi / N) + 0.5) * 100 / N] });
}

// ------------------------------------------------------------------------------------------------ the shader
const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uT, uMode, uDpr;
uniform vec3 uRo; uniform mat3 uR; uniform float uF; uniform vec2 uPP;
uniform vec4 uDoor; uniform vec2 uAnchor;
uniform float uReveal, uSlab, uCarve, uCut, uFall, uPush, uLA, uSlitY, uPour, uSet, uScan, uFlare, uOpen;
uniform vec3 uPtr; uniform vec4 uRip[10];
uniform sampler2D uSdf;
out vec4 o;
const vec3 CHALK = vec3(.949,.953,.937), MIST = vec3(.792,.835,.855), STEEL = vec3(.443,.545,.604), INK = vec3(.09,.11,.122),
  DEEP = vec3(.247,.4,.561), SKY = vec3(.647,.78,.859), NIGHT = vec3(.043,.055,.063), ORANGE = vec3(.914,.522,.275);
const float TH = 10.;
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+1.), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++){ s += a*vn(p); p = p*2.03 + 17.1; a *= .5; } return s; }
float sdf(vec2 q){ vec2 uv = q/100.; float d = texture(uSdf, clamp(uv, 0., 1.)).r; vec2 e = max(abs(uv-.5)-.5, 0.)*100.; return d + length(e); }
float box(vec2 q, vec4 r){ vec2 c = (r.xy+r.zw)*.5, h = (r.zw-r.xy)*.5; vec2 d = abs(q-c)-h; return length(max(d,0.)) + min(max(d.x,d.y),0.); }
float key(vec2 q){ return fract(atan(q.y-50., q.x-50.)/6.2832 + .75); }
float sweep(vec2 q, float k){ float a = key(q); return smoothstep(a-.015, a+.015, k*1.03); }
vec2 rot(vec2 v, float a){ float c = cos(a), s = sin(a); return vec2(c*v.x - s*v.y, s*v.x + c*v.y); }

// travelling rings from each keystroke or impact (units, born at t0, with an amplitude)
float ripples(vec2 q){
  float h = 0.;
  for (int i = 0; i < 10; i++){
    vec4 r = uRip[i]; if (r.z < 0.) continue;
    float age = uT - r.z; if (age < 0.) continue;
    float d = length(q - r.xy), front = age*42.;
    h += sin(d*.85 - age*9.)*exp(-age*.8)*exp(-abs(d-front)/9.)*r.w;
  }
  return h;
}
// ---- A: the engraving's depth into the slab (units), deepening to the slab's thickness when it is cut through
float carveDepth(vec2 q){
  float d = sdf(q);
  float local = clamp(uCarve*1.6 - key(q)*.6, 0., 1.);
  return (4.5*local + (TH - 4.5)*uCut) * smoothstep(0., 2.2, -d);
}
// ---- B: the surface's height toward the camera (units)
float waxMask(vec2 q){
  float r = length((q - vec2(50., 52.))*vec2(1., .72)) + (fbm(q*.06 + 4.) - .5)*16.;
  return 1. - smoothstep(uPour*150. - 3., uPour*150. + 3., r);
}
float metalH(vec2 q, float wob){
  float rise = smoothstep(0., .55, uReveal), press = uCarve;
  float dd = sdf(q) + wob*rise;
  float raised = 3.4*rise*smoothstep(0., 2.6, -dd);
  float sunk = -2.8*smoothstep(0., 2., -dd);
  float lip = 1.3*exp(-max(dd, 0.)/2.)*step(0., dd);
  return mix(raised, sunk + lip, press);
}
float surfB(vec2 q){
  float wob = (fbm(q*.07 + uT*.7) - .5)*12.*(1. - uSet);
  float w = waxMask(q);
  return ripples(q)*(1. - .85*w) + metalH(q, wob) + w*(.6 + 1.6*exp(-abs(length((q - vec2(50., 52.))*vec2(1., .72)) - uPour*150.)/3.)*(1. - uSet*.0));
}
vec3 envB(vec3 R){
  float strip = smoothstep(.14, .0, abs(R.y + .28 + .08*sin(uLA)))*smoothstep(.1, -.5, R.z);
  float k1 = pow(max(dot(R, normalize(vec3(-.45 + .3*sin(uLA), -.5, -.75))), 0.), 36.);
  float k2 = pow(max(dot(R, normalize(vec3(.6, .2, -.8))), 0.), 12.)*.35;
  return NIGHT + STEEL*strip*1.1 + CHALK*k1*1.3 + SKY*k2 + SKY*.12*smoothstep(-.2, -.95, R.z);
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec3 rd = normalize(uR * vec3((p - uPP)/uF, 1.));
  float tt = -uRo.z/rd.z;
  vec2 q = (uRo + rd*tt).xy;
  float upx = max(length(fwidth(q))*.7, 1e-3);
  vec2 pr = rd.xy/rd.z;                                     // how far the ray drifts per unit of depth
  float d = sdf(q);
  float grain = h21(p + fract(uT*7.)*91.) - .5;
  vec2 ps = p/uDpr;
  vec3 col;
  // the light beyond the door, and the shafts it throws back across the surface
  vec3 beyond = mix(SKY*1.08, vec3(1.), .55 + .45*uPush);

  if (uMode < .5) {
    // ================================================================ A · The Cut
    vec2 sw = vec2(fbm(ps*.0021 + uT*.045), fbm(ps*.0021 - uT*.038 + 7.));
    float fog = fbm(ps*.0032 + vec2(uT*.03, uT*.017) + sw*.9);
    float clear = uPtr.z*exp(-dot(p-uPtr.xy, p-uPtr.xy)/(2.*pow(170.*uDpr, 2.)));
    clear = max(clear, uOpen*exp(-dot(q-50., q-50.)/(2.*pow(70., 2.))));
    col = mix(CHALK, MIST, .22 + .55*fog*(1. - .75*clear));
    vec2 g = abs(fract(q/16.) - .5)*16.; float gl = 1. - smoothstep(0., 1.4*upx, min(g.x, g.y));
    col = mix(col, STEEL, gl*.16*clear*(1. - uSlab));
    // the slab condenses out of the mist, in the plane
    float bd = box(q, uDoor);
    float sn = fbm(q*.045 + 3.);
    float slab = smoothstep(sn - .06, sn + .06, uSlab*1.25 - .12)*(1. - smoothstep(-upx, upx, bd));
    col *= 1. - .22*uSlab*exp(-max(bd, 0.)/9.)*step(0., bd);
    // the engraving, seen with parallax: two steps along the ray into the cut
    float d0 = carveDepth(q); vec2 q1 = q + pr*d0; float d1 = carveDepth(q1); vec2 q2 = q + pr*d1; float dz = carveDepth(q2);
    float e = max(.3, upx);
    float gx = carveDepth(q2 + vec2(e, 0)) - carveDepth(q2 - vec2(e, 0)), gy = carveDepth(q2 + vec2(0, e)) - carveDepth(q2 - vec2(0, e));
    vec3 n = normalize(vec3(gx/(2.*e), gy/(2.*e), -1.));
    vec3 L = normalize(vec3(cos(uLA), sin(uLA), -.42));
    float dif = max(dot(n, L), 0.);
    vec3 stone = mix(MIST*.93, STEEL, .2 + .2*fbm(q2*.35)) + (vn(q2*2.2) - .5)*.04;
    float spec = pow(max(dot(reflect(-L, n), -rd), 0.), 24.)*.25;
    vec3 cs = stone*(.5 + .62*dif)*(1. - .35*smoothstep(0., 6., dz)) + spec;
    cs += .07*smoothstep(-1.6, 0., bd)*(1. - step(0., bd));
    col = mix(col, cs, slab);
    // the insignia: first a line drawn in the air, then the path the cutter follows
    float line = 1. - smoothstep(.5, 1.5, abs(d)/upx);
    col = mix(col, INK, line*sweep(q, uReveal)*(1. - .9*smoothstep(.15, .6, uCarve))*.92);
    col = mix(col, DEEP, .06*uReveal*(1. - uSlab)*step(d, 0.));
    // the cut goes through: a crack of light round the line, then the piece falls back into the light and tumbles
    float crack = exp(-abs(d)/(.35 + upx))*uCut*(1. - uFall);
    col += (SKY + .6)*crack*.9*slab;
    if (d < 0. && uFall > 0.) {
      vec2 qb = q + pr*TH;
      if (sdf(qb) > 0.) {
        col = mix(INK*1.3, STEEL*.8, .35) + beyond*.25*smoothstep(-2., 0., -sdf(qb));     // the inner wall
      } else {
        float zp = TH + uFall*uFall*320.;
        vec2 qp = (uRo + rd*((zp - uRo.z)/rd.z)).xy;
        qp = uAnchor + rot(qp - uAnchor, uFall*uFall*1.1);
        float dp = sdf(qp), fw = max(length(fwidth(qp)), 1e-3);
        float piece = (1. - smoothstep(-fw, fw, dp))*(1. - smoothstep(.55, 1., uFall));
        vec3 pc = INK*.9 + SKY*.25*exp(-abs(dp)/1.2);                                         // backlit, with a rim
        col = mix(beyond, pc, piece);
      }
    }
    // shafts: light from the opening, streaked across the slab
    if (uFall > 0. && d > 0.) {
      float acc = 0.;
      for (int i = 1; i <= 14; i++){ float s = float(i)/14.; acc += step(sdf(mix(q, uAnchor, s*.85)), 0.)*(1. - s*.5); }
      col += beyond*acc/14.*.55*uFall*(1. - uPush)*(.4 + .6*slab)*exp(-max(d, 0.)/45.);
    }
    col = mix(col, CHALK, smoothstep(.8, 1., uPush));
    col += grain*.026;
  } else if (uMode < 1.5) {
    // ================================================================ B · The Pour
    float e = max(.35, upx*1.4);
    float h = surfB(q), hx = surfB(q + vec2(e, 0)), hy = surfB(q + vec2(0, e));
    vec3 n = normalize(vec3(-(hx - h)/e*1.6, -(hy - h)/e*1.6, -1.));
    vec3 R = reflect(rd, n);
    float fres = pow(1. - abs(dot(n, -rd)), 3.);
    vec3 env = envB(R);
    float wob = (fbm(q*.07 + uT*.7) - .5)*12.*(1. - uSet);
    float dd = d + wob*smoothstep(0., .55, uReveal);
    float rise = smoothstep(0., .55, uReveal);
    vec3 liquid = NIGHT*.7 + env*(.18 + .82*fres);
    vec3 metal = mix(STEEL*.35, vec3(1.), clamp((env.r - .05)*1.1, 0., 1.)) + SKY*fres*.35;
    metal += vec3(1.)*.5*exp(-pow((q.x + q.y*.4 - 40. - uSet*120. + 40.), 2.)/60.)*uSet*(1. - uSlab);   // the glint as it sets
    float metalM = smoothstep(.3, -.6, dd)*rise*(1. - uCarve);
    col = mix(liquid, metal, metalM);
    float w = waxMask(q)*(1. - smoothstep(-upx, upx, box(q, uDoor) - 12.));
    vec3 L = normalize(vec3(-.4, -.5, -.75));
    vec3 wax = DEEP*(.45 + .6*max(dot(n, L), 0.)) + env*.22*fres + CHALK*pow(max(dot(R, L), 0.), 30.)*.4;
    wax *= 1. - .4*uCarve*smoothstep(0., 2., -dd);
    col = mix(col, wax, w);
    // the impression fills with light, then opens
    col += (SKY + .4)*.8*uCut*smoothstep(.4, -1.5, dd)*w*(1. - uFall);
    if (dd < 0. && uFall > 0.) col = mix(col, beyond, smoothstep(0., .5, uFall));
    if (uFall > 0. && dd > 0.) {
      float acc = 0.;
      for (int i = 1; i <= 12; i++){ float s = float(i)/12.; acc += step(sdf(mix(q, uAnchor, s*.85)), 0.); }
      col += beyond*acc/12.*.4*uFall*(1. - uPush)*exp(-max(dd, 0.)/30.);
    }
    col = mix(col, CHALK, smoothstep(.8, 1., uPush));
    col += grain*.03;
  } else {
    // ================================================================ C · The Exposure
    col = NIGHT*.5;
    // the slit: a line of light in the dark, which opens into a scan across the sheet
    float sy = abs(p.y - uSlitY)/uDpr;
    float slitOn = 1. - smoothstep(0., .2, uScan);
    col += mix(SKY, vec3(1.), .6)*(exp(-sy/(1.1 + uFlare*2.))*(.9 + uFlare) + exp(-sy/26.)*(.1 + .3*uFlare))*smoothstep(0., .7, 1. - abs(p.x/uRes.x - .5)*2.)*slitOn;
    float bd = box(q, uDoor), paper = 1. - smoothstep(-upx, upx, bd);
    float scanY = mix(uDoor.y - 20., uDoor.w + 20., uScan);
    float scanned = smoothstep(scanY + 6., scanY - 6., q.y);
    float beam = exp(-abs(q.y - scanY)/2.)*step(.001, uScan)*step(uScan, .999);
    // developer moving over the sheet
    float rip = ripples(q)*.6 + (fbm(q*.12 + uT*.4) - .5)*.8;
    float shimmer = pow(max(0., rip), 2.)*.35*(1. - uSlab);
    float sil = h21(floor(q*3.2) + floor(uT*12.)*.0) ;
    float boil = (vn(q*1.6 + uT*2.) - .5)*.25*(1. - uReveal);
    float dev = uReveal*1.3 - .3 + (-d)*.04 + boil;
    float dens = smoothstep(sil - .22, sil + .22, dev)*step(d, .5)*scanned;
    vec3 sheet = mix(NIGHT*1.4, STEEL*.18, scanned*.6);
    vec3 neg = mix(sheet, CHALK*.95, dens) + SKY*.28*exp(-abs(d)/2.5)*uReveal*scanned + STEEL*shimmer;
    float pd = smoothstep(sil - .3, sil + .3, uSlab*1.9 - .6 + fbm(q*.05)*.2);
    vec3 print = mix(CHALK*.95, INK*1.15, 1. - smoothstep(-.4*upx - .2, .4*upx + .2, d)) + (vn(q*3.) - .5)*.03;
    vec3 face = mix(neg, print, pd);
    col = mix(col, face, paper*max(scanned*.999, step(.999, uScan)));
    col += vec3(1.)*beam*paper*.9 + SKY*exp(-abs(q.y - scanY)/14.)*.25*paper*step(.001, uScan)*step(uScan, .999);
    // light bleeds through the lines, then burns the print away from them
    float bleed = uCut*(1. - smoothstep(-.4, .6, d));
    col = mix(col, vec3(1.), bleed*paper);
    float burn = smoothstep(uFall*70. + 2., uFall*70. - 2., d + (fbm(q*.15) - .5)*10.)*step(.001, uFall);
    col = mix(col, beyond, burn*paper);
    float a = atan(q.y - uAnchor.y, q.x - uAnchor.x);
    float rays = .5 + .5*vn(vec2(a*16., uT*.35));
    col += mix(SKY, vec3(1.), .5)*uCut*exp(-max(d, 0.)/(4. + 50.*uCut + 60.*uFall))*rays*.75;
    col = mix(col, CHALK, smoothstep(.75, 1., uPush));
    col += grain*(.05 - .03*uSlab);
  }
  o = vec4(clamp(col, 0., 1.), 1.);
}`;

function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
let prog = null, tex = null; const U = {};
const UNI = ['uRes', 'uT', 'uMode', 'uDpr', 'uRo', 'uR', 'uF', 'uPP', 'uDoor', 'uAnchor', 'uReveal', 'uSlab', 'uCarve', 'uCut', 'uFall', 'uPush', 'uLA', 'uSlitY', 'uPour', 'uSet', 'uScan', 'uFlare', 'uOpen', 'uPtr', 'uRip', 'uSdf'];
if (gl) {
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  for (const n of UNI) U[n] = gl.getUniformLocation(prog, n);
  tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

// the organic programs share the full-screen triangle and the insignia texture
const OP = {};
if (gl) {
  const base = ['uRes', 'uC', 'uT', 'uS', 'uLight', 'uSdf'];
  const mk = (fs, extra) => {
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (const n of [...base, ...extra]) u[n] = gl.getUniformLocation(p, n); return { p, u };
  };
  OP.d = mk(CELL, ['uCam', 'uF', 'uForm', 'uOpen', 'uThin', 'uNuc', 'uRot', 'uBall', 'uN', 'uMag', 'uSpk', 'uSpkAll']);
  OP.e = mk(INKS, ['uDrop', 'uNd', 'uGather', 'uThinI', 'uZoom', 'uZc']);
  OP.g = mk(DOOR, ['uCam', 'uF', 'uDoor', 'uGhost', 'uIron', 'uLift', 'uHeat', 'uBrand', 'uBurn', 'uSmoke', 'uOpenA', 'uIronA']);
  OP.f = mk(FROST, ['uBreath', 'uField', 'uKeys', 'uGrow', 'uIce', 'uThaw']);
}
const org = { mag: [0, 0], spk: 0, spkAll: 0.12, kick: 0, balls: [], form: 0, open: 0, thin: 1, nuc: 1, rot: 0, cam: [0, 0, -4.2], cy: 0.44, light: 0, calm: 0,
  drops: [], gather: 0, thinI: 1, zoom: 1, zc: [0, 0], breath: [], keys: 0, grow: 0, ice: 0, thaw: 0, lastBreath: 0 };

// ------------------------------------------------------------------------------------------------ state + camera
const st = {
  mode: 'd', id: 'ouroboros', phase: 'void', outline: [], anchor: [50, 50],
  reveal: 0, slab: 0, carve: 0, cut: 0, fall: 0, push: 0, la: 2.6, pour: 0, set: 0, scan: 0, flare: 0, open: 0,
  ptr: [0, 0, 0], rips: [], shake: 0,
};
// the camera: orbit angles round the insignia's centre, distance, and a push that carries it through the opening
const cam = { yaw: 0, pitch: 0, roll: 0, D: 260, tx: 0, ty: 0, drift: 1 };
const D0 = 260;
let R = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], ro = [50, 50, -D0], F = 1;
const mul = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
const mv = (M, v) => M.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
function solveCamera(t) {
  const dr = cam.drift * (1 - st.push), sk = st.shake;
  const yaw = cam.yaw + dr * 0.05 * Math.sin(t * 0.21) + sk * 0.02 * Math.sin(t * 71);
  const pitch = cam.pitch + dr * 0.035 * Math.sin(t * 0.17 + 1) + sk * 0.02 * Math.sin(t * 57 + 2);
  const roll = cam.roll + sk * 0.012 * Math.sin(t * 63);
  const cx = Math.cos(pitch), sx = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cz = Math.cos(roll), sz = Math.sin(roll);
  R = mul(mul([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]], [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]), [[1, 0, 0], [0, cx, -sx], [0, sx, cx]]);
  const fwd = mv(R, [0, 0, 1]), T = [50 + cam.tx, 50 + cam.ty, 0];
  const a = T.map((v, i) => v - fwd[i] * cam.D);
  const k = st.push * st.push, A = [st.anchor[0], st.anchor[1], 0].map((v, i) => v - fwd[i] * 0.6);
  ro = a.map((v, i) => lerp(v, A[i], k));
}
// plane point → screen (css px), and back
function project(P) {
  const v = [P[0] - ro[0], P[1] - ro[1], P[2] - ro[2]];
  const c = [R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2], R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2], R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2]];
  if (c[2] < 0.5) return null;
  return [L.cx + F * c[0] / c[2], L.cy + F * c[1] / c[2], c[2]];
}
function unproject(sx, sy) {
  const dir = mv(R, [(sx - L.cx) / F, (sy - L.cy) / F, 1]); const t = -ro[2] / dir[2];
  return [ro[0] + dir[0] * t, ro[1] + dir[1] * t, 0];
}

let quality = 1, slow = 0;                               // the organic shaders drop resolution if a device struggles
let W = 0, H = 0, dpr = 1, L = { cx: 0, cy: 0, S: 1, door: [0, 0, 1, 1], field: [0, 0] };
function layout() {
  dpr = Math.min(devicePixelRatio || 1, ORG[st.mode] ? 1.25 : 2) * (ORG[st.mode] ? quality : 1); W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); fx.width = cv.width; fx.height = cv.height;
  const narrow = W < 700;
  const dh = H * (narrow ? 0.74 : 0.84), dw = Math.min(dh * 0.46, W * 0.82), S = dw * 0.95;
  const cx = W / 2, top = (H - dh) / 2 + (narrow ? H * 0.02 : 0), cy = top + dh * 0.36, u = 100 / S;
  L = { S, cx, cy, door: [50 - dw / 2 * u, 50 - (cy - top) * u, 50 + dw / 2 * u, 50 - (cy - top) * u + dh * u] };
  F = S * D0 / 100;
  L.oc = [W * 0.5, H * 0.44]; L.oS = Math.min(W * 0.72, H * 0.46);
  const at = ORG[st.mode] ? [W * 0.5, H * (W < 700 ? 0.8 : 0.82)] : st.mode === 'p' ? [W * 0.5, H * 0.5] : st.mode === 'a' ? (narrow ? [W * 0.5, H * 0.72] : [W * 0.7, H * 0.68]) : st.mode === 'b' ? [W * 0.5, H * 0.72] : [W * 0.5, H * 0.6];
  L.field = at; const f = $('#field'); f.style.left = at[0] + 'px'; f.style.top = at[1] + 'px';
  const who = $('#who'); who.style.left = cx + 'px'; who.style.top = (cy + S * 0.42) + 'px';
  if (ORG[st.mode]) { who.style.top = (L.oc[1] + L.oS * 0.56) + 'px'; }
  if (st.mode === 'g') { org.gz = W < H ? -3.4 : -4.7; who.style.top = (H * 0.5 + 1.25 / (-org.gz * 0.88) * 0.95 * Math.min(W, H) + 14) + 'px'; if (st.phase === 'void') org.gcam = [0, 0.05, org.gz]; }
}
addEventListener('resize', layout);
function setInsignia(id) {
  const s = sdfOf(id); st.anchor = s.anchor; st.outline = s.outline; st.id = id;
  if (gl) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, N, N, 0, gl.RED, gl.FLOAT, s.data); }
}

// ------------------------------------------------------------------------------------------------ particles
// Every particle lives in the plane's units (x, y on the plane, z toward the camera is negative) and is drawn through
// the same camera, so sparks, droplets and motes move with the picture.
const parts = [];
const MAXP = 1600;
const add = (p) => { if (parts.length < MAXP) parts.push({ age: 0, vx: 0, vy: 0, vz: 0, g: [0, 0, 0], drag: 0, size: 0.5, a: 1, add: false, ...p }); };
function stepParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.age += dt;
    p.px = p.x; p.py = p.y; p.pz = p.z;
    if (p.k === 'stream') {
      const u = (p.age - p.delay) / p.dur;
      if (u < 0) { p.hide = true; continue; } p.hide = false;
      const v = clamp(u), e = io(v), b = (A, B, C) => (1 - e) * (1 - e) * A + 2 * (1 - e) * e * B + e * e * C;
      p.x = b(p.s[0], p.c[0], p.e[0]); p.y = b(p.s[1], p.c[1], p.e[1]); p.z = b(p.s[2], p.c[2], p.e[2]);
      if (u > 1 && !p.landed) { p.landed = true; if (p.onLand) p.onLand(p); }
      p.a = u > 1 ? Math.max(0, 1 - (u - 1) * p.dur / 0.35) : Math.min(1, u * 4);
      if (u > 1 + 0.35 / p.dur) parts.splice(i, 1);
      continue;
    }
    p.vx += p.g[0] * dt; p.vy += p.g[1] * dt; p.vz += p.g[2] * dt;
    const dk = Math.exp(-p.drag * dt); p.vx *= dk; p.vy *= dk; p.vz *= dk;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.k === 'drop' && p.z >= 0) { st.rips.push([p.x, p.y, clock, 1.4]); splash(p.x, p.y, 10, '#CAD5DA'); parts.splice(i, 1); continue; }
    if (p.floor && p.z > 0) { p.z = 0; p.vz *= -0.3; p.vx *= 0.6; p.vy *= 0.6; }
    if (p.age > p.life) parts.splice(i, 1);
  }
}
function drawParts() {
  g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, W, H);
  g2.lineCap = 'round';
  for (const p of parts) {
    if (p.hide) continue;
    const a = project([p.x, p.y, p.z]); if (!a) continue;
    const b = p.px !== undefined ? project([p.px, p.py, p.pz]) : a;
    const fade = p.k === 'stream' ? p.a : Math.max(0, 1 - p.age / p.life) * p.a;
    if (fade <= 0.01) continue;
    const w = Math.max(0.6, p.size * F / a[2]);
    g2.globalCompositeOperation = p.add ? 'lighter' : 'source-over';
    g2.globalAlpha = fade; g2.strokeStyle = p.col; g2.lineWidth = w;
    g2.beginPath(); g2.moveTo(b ? b[0] : a[0], b ? b[1] : a[1]); g2.lineTo(a[0] + 0.01, a[1]); g2.stroke();
  }
  g2.globalAlpha = 1; g2.globalCompositeOperation = 'source-over';
}
function splash(x, y, n, col) {
  for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), s = rnd(10, 34); add({ k: 'splash', x, y, z: 0, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: -rnd(25, 60), g: [0, 0, 260], life: rnd(0.4, 0.8), size: rnd(0.25, 0.5), col, floor: true }); }
}
// where the typed characters sit on screen, one per character
function charPoints() {
  const r = $('#code').getBoundingClientRect(), v = $('#code').value, n = v.length || 1, adv = 22.4;
  const pts = []; for (let i = 0; i < n; i++) if (v[i] !== ' ') pts.push([r.left + r.width / 2 + (i - (n - 1) / 2) * adv, r.top + r.height / 2]);
  return pts;
}
// the code's characters come apart and stream into the insignia's outline, in the order the line is drawn
function streamToOutline(sec, col, size, add_, lift) {
  const chars = charPoints().map(([x, y]) => unproject(x, y)), O = st.outline, n = O.length;
  for (let i = 0; i < n; i += 2) {
    const [ex, ey, k] = O[i], s = chars[Math.min(chars.length - 1, Math.floor(k * chars.length))];
    const sx = s[0] + rnd(-1.5, 1.5), sy = s[1] + rnd(-2, 2);
    add({ k: 'stream', s: [sx, sy, -rnd(0, 4)], c: [(sx + ex) / 2 + rnd(-18, 18), (sy + ey) / 2 + rnd(-14, 6), -rnd(lift * 0.5, lift)], e: [ex, ey, 0], delay: k * sec * 0.86, dur: rnd(0.55, 0.9), size, col, add: add_ });
  }
}

// ------------------------------------------------------------------------------------------------ drawing + clock
function draw(t) {
  if (!gl || st.mode === 'p') return;                     // The Page is a blank page: nothing to draw
  if (ORG[st.mode]) return drawOrg(t);
  gl.useProgram(prog);
  gl.viewport(0, 0, cv.width, cv.height);
  gl.uniform2f(U.uRes, cv.width, cv.height); gl.uniform1f(U.uT, t); gl.uniform1f(U.uDpr, dpr);
  gl.uniform1f(U.uMode, { p: 0, a: 0, b: 1, c: 2 }[st.mode]);
  gl.uniform3f(U.uRo, ...ro);
  gl.uniformMatrix3fv(U.uR, false, [R[0][0], R[1][0], R[2][0], R[0][1], R[1][1], R[2][1], R[0][2], R[1][2], R[2][2]]);
  gl.uniform1f(U.uF, F * dpr); gl.uniform2f(U.uPP, L.cx * dpr, L.cy * dpr);
  gl.uniform4f(U.uDoor, ...L.door); gl.uniform2f(U.uAnchor, ...st.anchor);
  for (const k of ['reveal', 'slab', 'carve', 'cut', 'fall', 'push', 'pour', 'set', 'scan', 'flare', 'open']) gl.uniform1f(U['u' + k[0].toUpperCase() + k.slice(1)], st[k]);
  gl.uniform1f(U.uLA, st.la); gl.uniform1f(U.uSlitY, L.field[1] * dpr);
  gl.uniform3f(U.uPtr, st.ptr[0] * dpr, st.ptr[1] * dpr, st.ptr[2]);
  const r = new Float32Array(40).fill(-1);
  st.rips.slice(-10).forEach((x, i) => r.set(x, i * 4));
  gl.uniform4fv(U.uRip, r);
  gl.uniform1i(U.uSdf, 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
let clock = 0, last = performance.now(), ptrWant = 0, frozen = false;
const tweens = new Set();
let skipping = false;
const tween = (sec, fn, e = io) => new Promise((res) => {
  if (RM || skipping || sec <= 0) { fn(1); res(); return; }
  tweens.add({ t0: clock, sec, fn, e, res });
});
const wait = (sec) => (RM || skipping ? Promise.resolve() : new Promise((res) => tweens.add({ t0: clock, sec, fn: () => {}, e: (k) => k, res })));
const every = new Set();                                  // per-frame emitters while a stage runs
function tick(dt) {
  clock += dt;
  for (const tw of [...tweens]) { const k = Math.min(1, (clock - tw.t0) / tw.sec); tw.fn(tw.e(k)); if (k >= 1) { tweens.delete(tw); tw.res(); } }
  for (const f of every) f(dt);
  st.ptr[2] += (ptrWant - st.ptr[2]) * (1 - Math.pow(0.02, dt));
  st.flare *= Math.pow(0.02, dt); st.shake *= Math.pow(0.004, dt);
  if ((st.mode === 'a' || st.mode === 'p' || ORG[st.mode]) && st.phase === 'void') {
    const dx = st.ptr[0] - L.field[0], dy = st.ptr[1] - L.field[1], near = Math.max(0, 1 - Math.hypot(dx, dy) / 340) * st.ptr[2];
    const v = Math.max(near, document.activeElement === $('#code') ? 1 : 0, touch ? 0.6 : 0);
    $('#field').style.setProperty('--near', (0.14 + 0.86 * v).toFixed(3)); $('#field').style.setProperty('--nearx', (0.3 + 0.7 * v).toFixed(3));
  }
  // the bone: only after a while of nothing, and only while nothing is typed
  st.idle = (st.idle || 0) + dt;
  const empty = !norm(code.value).length;
  st.bone = st.phase === 'void' && empty && st.idle > (touch ? 3.5 : 6);
  field.classList.toggle('bone', st.bone); field.classList.toggle('typed', !empty);
  stepParts(dt);
  if (ORG[st.mode]) orgStep(dt);
  solveCamera(clock);
}
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!frozen) tick(dt);
  if (!frozen && ORG[st.mode] && document.visibilityState === 'visible') {
    slow = dt > 0.026 ? slow + dt : Math.max(0, slow - dt * 0.5);
    if (slow > 1.2 && quality > 0.55) { quality *= 0.85; slow = 0; layout(); }
  }
  draw(clock); drawParts();
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------------------------------------ input
let touch = false;
addEventListener('pointermove', (e) => { st.idle = 0; st.ptr[0] = e.clientX; st.ptr[1] = e.clientY; ptrWant = 1; if (e.pointerType === 'touch') touch = true; breathe(e.clientX, e.clientY); });
document.addEventListener('pointerleave', () => { ptrWant = 0; });
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') touch = true; });
const code = $('#code'), field = $('#field'), msg = $('#msg');
addEventListener('keydown', (e) => {
  if (st.phase !== 'void' || e.metaKey || e.ctrlKey || e.altKey) return;
  if (document.activeElement !== code && /^[a-z0-9]$/i.test(e.key)) code.focus();
});
document.addEventListener('click', (e) => { if (st.phase === 'void' && !e.target.closest('button, a, input, .app')) code.focus(); });
const norm = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
const fmt = (s) => (s.length > 4 ? s.slice(0, 4) + ' ' + s.slice(4) : s);
let lastLen = 0;
code.addEventListener('input', () => {
  st.idle = 0;
  const c = norm(code.value).slice(0, 8); code.value = fmt(c); field.classList.remove('bad'); msg.textContent = '';
  if (c.length > lastLen) keystroke();
  else if (c.length < lastLen) unkey();
  lastLen = c.length;
  if (c.length === 8) present(c);
});
// each character answers: an ink breath in the mist (A), a drop into the liquid (B), the slit flares (C)
function keystroke() {
  if (ORG[st.mode]) return orgKey();
  const pts = charPoints(), [sx, sy] = pts[pts.length - 1] || L.field, P = unproject(sx, sy);
  if (st.mode === 'a') for (let i = 0; i < 14; i++) add({ k: 'dust', x: P[0] + rnd(-1, 1), y: P[1] + rnd(-1, 1), z: -rnd(0, 2), vx: rnd(-6, 6), vy: -rnd(4, 14), vz: -rnd(0, 6), drag: 1.2, life: rnd(0.8, 1.6), size: rnd(0.2, 0.45), col: '#171C1F', a: 0.5 });
  if (st.mode === 'b') { const Q = unproject(sx, sy - 6); add({ k: 'drop', x: Q[0], y: Q[1], z: -90, vz: 220, g: [0, 0, 300], life: 2, size: 0.55, col: '#E9ECE8' }); }
  if (st.mode === 'c') { st.flare = 1; for (let i = 0; i < 18; i++) add({ k: 'mote', x: P[0] + rnd(-25, 25), y: P[1] + rnd(-0.5, 0.5), z: -rnd(0, 3), vx: rnd(-20, 20), vy: rnd(-3, 3), drag: 2, life: rnd(0.5, 1.1), size: rnd(0.15, 0.35), col: '#A5C7DB', add: true }); }
}
field.addEventListener('submit', (e) => { e.preventDefault(); const c = norm(code.value); if (c.length === 8) present(c); else bad('Eight.'); });
function bad(t) { field.classList.add('bad'); msg.textContent = t; }

// ------------------------------------------------------------------------------------------------ the sequences
let run = 0;
const skipB = $('#skip');
skipB.addEventListener('click', () => { skipping = true; every.clear(); for (const tw of [...tweens]) { tw.fn(1); tweens.delete(tw); tw.res(); } });
const cut = (o) => Object.assign(cam, o);
const move = (sec, to, e = io) => { const from = {}; for (const k in to) from[k] = cam[k]; return tween(sec, (k) => { for (const n in to) cam[n] = lerp(from[n], to[n], k); }, e); };
const go = (sec, key, to, e = io) => { const from = st[key]; return tween(sec, (k) => { st[key] = lerp(from, to, k); }, e); };

// B and C play a simulated, path-traced take (Blender: Mantaflow liquid, cloth, Cycles light). Rendered for the
// ouroboros seal only in this preview; the live site would carry one take per seal. ?live=1 keeps the shader versions.
const FILMS = { p: 'films/page', b: 'films/pour', c: 'films/exposure' };
const filmOn = () => FILMS[st.mode] && q.get('live') !== '1' && !window.PR6T_NOFILM;
const filmV = $('#film');
function preloadFilm() {
  const src = FILMS[st.mode]; if (!src || !filmOn() || filmV.src.includes(src)) return;
  filmV.src = src + (filmV.canPlayType('video/webm; codecs="vp9"') ? '.webm' : '.mp4'); filmV.load();     // fetched while the code is typed
}
async function seqFilm(alive, fallback) {
  const v = filmV, src = FILMS[st.mode];
  const ok = v.readyState >= 4 && v.src.includes(src) ? true : await new Promise((res) => {
    const t = setTimeout(() => res(false), 8000);
    v.oncanplaythrough = () => { clearTimeout(t); res(true); }; v.onerror = () => { clearTimeout(t); res(false); };
    if (!v.src.includes(src)) preloadFilm();
  });
  if (!alive()) return;
  if (!ok) return fallback(alive);
  const page = st.mode === 'p';
  if (page) { code.blur(); field.classList.add('sink'); v.classList.add('cut'); setTimeout(() => alive() && document.body.classList.add('dark'), 2600); }
  else { leaveField(); await wait(0.35); if (!alive()) return; }
  v.currentTime = 0; v.classList.remove('out'); v.classList.add('on');
  try { await v.play(); } catch (e) { v.classList.remove('on'); return fallback(alive); }
  const whoAt = { p: 6.6, b: 4.4, c: 5.6 }[st.mode];
  await new Promise((res) => {
    const tk = () => {
      if (!alive() || skipping) return res();
      if (v.currentTime > whoAt && !$('#who').classList.contains('on') && !v.dataset.who) { v.dataset.who = 1; showWho(alive, 1.6); }
      if (v.ended || v.currentTime >= v.duration - 0.05) return res();
      requestAnimationFrame(tk);
    };
    tk();
  });
  delete v.dataset.who;
  if (!alive()) return;
  if (skipping) v.pause();
  $('#who').classList.remove('on'); v.classList.remove('cut'); leaveField();
  document.body.classList.remove('dark'); document.body.classList.add('lit', 'filmed');
  v.classList.add('out'); setTimeout(() => { v.classList.remove('on', 'out'); }, 1200);
}

async function present(c) {
  const id = filmOn() ? 'ouroboros' : SEALS[c] || ORDER[[...c].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 4];
  const my = ++run, alive = () => my === run;
  setInsignia(id); st.phase = 'reveal';
  $('#nm').textContent = INSIGNIA[id].name; $('#mn').textContent = INSIGNIA[id].meaning;
  skipB.classList.add('on');
  const seq = { g: seqDoor, d: seqCell, e: seqInk, f: seqFrost, p: async () => { leaveField(); await wait(0.6); }, a: seqCut, b: seqPour, c: seqExposure }[st.mode];
  if (filmOn()) await seqFilm(alive, seq); else await seq(alive);
  if (!alive()) return;
  every.clear(); skipB.classList.remove('on'); skipping = false;
  document.body.classList.remove('dark'); document.body.classList.add('lit');
  st.phase = 'apply'; application(id);
}
const leaveField = () => { code.blur(); code.style.color = 'transparent'; field.classList.add('gone'); };
const showWho = async (alive, sec = 1.5) => { $('#who').classList.add('on'); await wait(sec); $('#who').classList.remove('on'); return alive(); };

// ---- A · The Cut
async function seqCut(alive) {
  streamToOutline(1.9, '#171C1F', 0.32, false, 40); leaveField();
  go(2.2, 'open', 1);
  await go(2.0, 'reveal', 1, (k) => k); if (!alive()) return;
  move(5, { yaw: 0.12, pitch: -0.05, D: 240 });
  if (!(await showWho(alive, 1.3))) return;
  // the slab condenses while the camera swings round to a three-quarter view
  move(1.8, { yaw: 0.5, pitch: -0.12, roll: 0.03, D: 225, ty: 8 });
  await go(1.6, 'slab', 1); if (!alive()) return;
  // the cutter runs the line: sparks off the tool, dust off the stone, a light that turns while it works
  const O = st.outline; let carryS = 0, carryD = 0;
  const emit = (dt) => {
    const lap = clamp(st.carve * 1.6 / 0.6);
    if (lap < 1) {
      carryS += dt * 320;
      const i = Math.min(O.length - 1, Math.floor(lap * O.length)), j = Math.min(O.length - 1, i + 3), [x, y] = O[i];
      const tx = O[j][0] - x, ty = O[j][1] - y, tl = Math.hypot(tx, ty) || 1;
      while (carryS > 1) { carryS--; const s = rnd(30, 90); add({ k: 'spark', x, y, z: -0.3, vx: tx / tl * s + rnd(-25, 25), vy: ty / tl * s + rnd(-35, 10), vz: -rnd(15, 70), g: [0, 150, 0], drag: 0.6, life: rnd(0.25, 0.7), size: rnd(0.22, 0.5), col: Math.random() < 0.3 ? '#ffffff' : '#E98546' }); }
    }
    carryD += dt * 26;
    while (carryD > 1) { carryD--; const [x, y] = O[Math.floor(rnd(0, Math.max(1, lap) * O.length)) % O.length]; add({ k: 'dust', x, y, z: -0.5, vx: rnd(-4, 4), vy: rnd(2, 10), vz: -rnd(2, 8), drag: 0.8, life: rnd(1.2, 2.4), size: rnd(0.6, 1.4), col: '#9AAAB3', a: 0.22 }); }
  };
  every.add(emit);
  move(3.2, { yaw: -0.34, pitch: -0.08, roll: -0.02, D: 230, ty: 6 }, (k) => k);
  await tween(3.2, (k) => { st.carve = k; st.la = 2.4 + k * 2.2; }, (k) => k); every.delete(emit); if (!alive()) return;
  // through: the crack of light, a jolt, then the piece drops away into the light as the camera squares up
  st.shake = 0.8;
  await go(0.7, 'cut', 1, out3); if (!alive()) return;
  for (let i = 0; i < 70; i++) { const [x, y] = O[Math.floor(rnd(0, O.length))]; add({ k: 'chip', x, y, z: -0.5, vx: rnd(-30, 30), vy: rnd(-30, 20), vz: -rnd(30, 110), g: [0, 120, 0], drag: 0.4, life: rnd(0.6, 1.3), size: rnd(0.3, 0.8), col: Math.random() < 0.5 ? '#718B9A' : '#CAD5DA' }); }
  move(1.9, { yaw: 0, pitch: 0, roll: 0, D: 250, ty: 0 });
  go(1.8, 'fall', 1, (k) => k * k);
  await wait(1.2); if (!alive()) return;
  await go(1.6, 'push', 1, (k) => k * k);
}

// ---- B · The Pour
async function seqPour(alive) {
  leaveField();
  // the characters melt to droplets that run to the centre and fall in
  const chars = charPoints().map(([x, y]) => unproject(x, y));
  chars.forEach((s, ci) => { for (let i = 0; i < 12; i++) add({ k: 'stream', s: [s[0] + rnd(-1, 1), s[1] + rnd(-2, 2), -rnd(0, 3)], c: [lerp(s[0], 50, 0.5) + rnd(-10, 10), lerp(s[1], 52, 0.5) - rnd(5, 25), -rnd(30, 60)], e: [50 + rnd(-6, 6), 52 + rnd(-6, 6), 0], delay: ci * 0.07 + i * 0.02, dur: rnd(0.7, 1.0), size: rnd(0.35, 0.6), col: '#E9ECE8', onLand: (p) => { if (Math.random() < 0.25) st.rips.push([p.e[0], p.e[1], clock, 0.9]); } }); });
  move(2.6, { pitch: 0.62, yaw: 0.22, D: 235, ty: 4 });
  await wait(1.1); if (!alive()) return;
  // the insignia rises out of the liquid, molten, ringing the surface as it comes
  let rc = 0; const ring = (dt) => { rc += dt; if (rc > 0.32) { rc = 0; st.rips.push([50 + rnd(-3, 3), 50 + rnd(-3, 3), clock, 1.2]); } };
  every.add(ring);
  await go(2.2, 'reveal', 1, out3); every.delete(ring); if (!alive()) return;
  // it sets: the wobble stills and a light runs over the metal
  go(1.2, 'la', st.la + 2.2);
  await go(1.0, 'set', 1); if (!alive()) return;
  move(2.0, { pitch: 0.38, yaw: -0.3, D: 230 });
  if (!(await showWho(alive, 1.2))) return;
  // wax pours out from under it, across the surface to the edges of the door
  st.rips.push([50, 52, clock, 1.6]);
  await go(1.8, 'pour', 1, (k) => 1 - Math.pow(1 - k, 2)); if (!alive()) return;
  move(0.5, { pitch: 0, yaw: 0, D: 250, ty: 0 });
  await wait(0.35); if (!alive()) return;
  // the press: the metal drives into the wax; the lip rises, the room shakes, wax spits
  await go(0.28, 'carve', 1, (k) => k * k); if (!alive()) return;
  st.shake = 1.2;
  for (let i = 0; i < 90; i++) { const [x, y] = st.outline[Math.floor(rnd(0, st.outline.length))]; const a = Math.atan2(y - 50, x - 50) + rnd(-0.5, 0.5), s = rnd(15, 55); add({ k: 'splash', x, y, z: -0.2, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: -rnd(30, 90), g: [0, 0, 240], life: rnd(0.4, 0.9), size: rnd(0.25, 0.55), col: '#3F668F', floor: true }); }
  await wait(0.9); if (!alive()) return;
  await go(1.1, 'cut', 1); if (!alive()) return;
  go(1.0, 'fall', 1);
  await wait(0.5); if (!alive()) return;
  await go(1.6, 'push', 1, (k) => k * k);
}

// ---- C · The Exposure
async function seqExposure(alive) {
  // the characters slide away along the slit as light, and the slit opens into a scan over a sheet in a tray
  const chars = charPoints().map(([x, y]) => unproject(x, y));
  chars.forEach((s) => { for (let i = 0; i < 16; i++) add({ k: 'mote', x: s[0], y: s[1], z: -rnd(0, 2), vx: rnd(-60, 60), vy: rnd(-2, 2), drag: 1.5, life: rnd(0.6, 1.2), size: rnd(0.15, 0.35), col: '#ffffff', add: true }); });
  leaveField(); st.flare = 1.5;
  cut({ pitch: 0.95, yaw: 0.25, roll: -0.04, D: 250, ty: 20 });
  await wait(0.5); if (!alive()) return;
  move(5.2, { pitch: 0.7, yaw: 0.08, roll: -0.02, D: 220, ty: 10 }, (k) => k);
  await go(1.8, 'scan', 1, (k) => k); if (!alive()) return;
  // it develops: grain gathers into the insignia while the developer moves over the sheet
  let rc = 0; const rock = (dt) => { rc += dt; if (rc > 0.7) { rc = 0; st.rips.push([rnd(20, 80), rnd(10, 110), clock, 0.8]); } };
  every.add(rock);
  streamToOutline(2.0, '#ffffff', 0.2, true, 10);
  await go(2.6, 'reveal', 1, (k) => k * k * (3 - 2 * k)); if (!alive()) return;
  every.delete(rock);
  if (!(await showWho(alive, 1.1))) return;
  // the print lifts out of the tray and stands: it becomes the door
  move(2.4, { pitch: 0, yaw: 0, roll: 0, D: 255, ty: 0 });
  await go(2.2, 'slab', 1); if (!alive()) return;
  await wait(0.3); if (!alive()) return;
  // light bleeds through the lines, motes hang in the beams, then it burns the print away from the lines outward
  const motes = (dt) => { if (Math.random() < dt * 60) { const [x, y] = st.outline[Math.floor(rnd(0, st.outline.length))]; const a = Math.atan2(y - st.anchor[1], x - st.anchor[0]); add({ k: 'mote', x, y, z: -rnd(2, 30), vx: Math.cos(a) * rnd(4, 14), vy: Math.sin(a) * rnd(4, 14), vz: rnd(-3, 3), life: rnd(1.5, 3), size: rnd(0.15, 0.4), col: '#E9ECE8', add: true, a: 0.7 }); } };
  every.add(motes);
  move(2.8, { D: 225 });
  await go(1.4, 'cut', 1); if (!alive()) return;
  await go(1.4, 'fall', 1, (k) => k * k); if (!alive()) return;
  await go(1.4, 'push', 1, (k) => k * k);
  every.delete(motes);
}
// ------------------------------------------------------------------------------------------------ the organic three
const to = (obj, sec, props, e = io) => { const from = {}; for (const k in props) from[k] = obj[k]; return tween(sec, (k) => { for (const n in props) obj[n] = lerp(from[n], props[n], k); }, e); };
const toSignU = (x, y) => [(x - L.oc[0]) / (L.oS / 2), -(y - L.oc[1]) / (L.oS / 2)];          // CSS px to sign units
const outlineAt = (f) => { const O = st.outline, p = O[Math.floor(((f % 1) + 1) % 1 * O.length)]; return [(p[0] - 50) / 50, -(p[1] - 50) / 50]; };
// the opening to go through: the widest clear point near the middle (the ouroboros' ring), else the thickest part
function holeOf() {
  const d = sdfOf(st.id).data; let best = 0, bx = 50, by = 50;
  for (let y = 0; y < N; y += 4) for (let x = 0; x < N; x += 4) { const u = x * 100 / N, v = y * 100 / N; if (Math.hypot(u - 50, v - 50) > 30) continue; const s = d[y * N + x]; if (s > best) { best = s; bx = u; by = v; } }
  return best > 4 ? [(bx - 50) / 50, -(by - 50) / 50] : [(st.anchor[0] - 50) / 50, -(st.anchor[1] - 50) / 50];
}
function orgReset() {
  Object.assign(org, { spk: 0, spkAll: 0.12, kick: 0, form: 0, open: 0, thin: 1, nuc: 1, rot: 0, cam: [0, 0, -4.2], cy: 0.44, light: 0, calm: 0, gather: 0, thinI: 1, zoom: 1, zc: [0, 0], keys: 0, grow: 0, ice: 0, thaw: 0,
    gDoor: 0, gGhost: 0, gIron: 0, gLift: 0.9, gHeat: 0, gBrand: 0, gBurn: 0, gSmoke: 0, gOpen: -0.24, gIronA: 0, gShake: 0, gcam: [0, 0.05, org.gz || -4.1] });
  org.balls = [{ x: 0, y: 0, z: 0, r: 0.05, tx: 0, ty: 0, tz: 0, tr: 0.36, ph: 0 }];
  org.drops = []; org.breath = [];
}
function orgKey() {
  const n = norm(code.value).length;
  SND.wake(); SND.plip(n);
  if (st.mode === 'd') {
    const m = org.balls[0], a = n * 2.39996 + 0.6, rr = rnd(0.56, 0.78), dx = Math.cos(a), dy = Math.sin(a);
    m.tr = Math.max(0.26, 0.36 - n * 0.012); m.pulse = 0.05; org.kick = 0.7; m.vx = (m.vx || 0) - dx * 0.6; m.vy = (m.vy || 0) - dy * 0.6;
    org.balls.push({ x: m.x + dx * m.r * 0.6, y: m.y + dy * m.r * 0.6, z: 0, r: 0.06, vx: dx * 2.2, vy: dy * 2.2, k: 26,
      tx: dx * rr, ty: dy * rr * 0.78, tz: rnd(-0.25, 0.25), tr: rnd(0.13, 0.19), ph: rnd(0, 9) });
  }
  if (st.mode === 'e') {
    const [fx_, fy_] = toSignU(L.field[0], L.field[1]);
    const x = fx_ + (n - 4.5) * 0.16 + rnd(-0.05, 0.05);
    org.drops.push([x * 0.8, fy_ + 0.42 + rnd(-0.05, 0.05), clock, rnd(0.13, 0.18)]);
  }
  if (st.mode === 'f') { to(org, 0.5, { keys: n }, out3); }
  if (st.mode === 'g') { org.gKey = n / 8; }                                     // each character: the shadow of something about to stand there
}
function unkey() {
  SND.unplip();
  if (st.mode === 'd' && org.balls.length > 1) { const b = org.balls[org.balls.length - 1]; b.tx = org.balls[0].x; b.ty = org.balls[0].y; b.tr = 0; setTimeout(() => { if (b.tr === 0) org.balls.splice(org.balls.indexOf(b), 1); }, 700); }
  if (st.mode === 'e') org.drops.pop();
  if (st.mode === 'f') to(org, 0.4, { keys: norm(code.value).length });
}
function breathe(x, y) {
  if (st.mode !== 'f' || st.phase !== 'void' || clock - org.lastBreath < 0.07) return;
  org.lastBreath = clock; org.breath.push([x * dpr, (H - y) * dpr, clock, 70 * dpr]); if (org.breath.length > 10) org.breath.shift();
}
const keyOf = (x, y) => (((Math.atan2(-y, x) / (2 * Math.PI) + 0.75) % 1) + 1) % 1;      // same as the shader's sweep
function orgStep(dt) {
  if (st.mode === 'g') {
    const want = st.phase === 'void' ? Math.max((org.gKey || 0) * 0.55, st.bone ? 0.1 + 0.08 * Math.sin(clock * 2.2) : 0) : 0;
    if (st.phase === 'void') org.gGhost += (want - org.gGhost) * (1 - Math.pow(0.02, dt));
    org.gShake *= Math.pow(0.002, dt);
    return;
  }
  if (st.mode !== 'd') return;
  const w = 1 - org.calm, h = Math.min(dt, 1 / 30);
  // the cursor is a magnet held just in front of the glass
  const Fp = 0.95 * Math.min(W, H), dz = -org.cam[2];
  const [px, py] = st.bone ? L.field : st.ptr;                                   // idle: the spikes point to where you write
  let mx = (px - W * 0.5) * dz / Fp, my = -(py - H * org.cy) * dz / Fp;
  if (st.bone) { const l = Math.hypot(mx, my) || 1; mx = mx / l * 0.62; my = my / l * 0.62; }   // held just under the drop's skin
  org.mag[0] += (mx - org.mag[0]) * (1 - Math.pow(0.002, dt)); org.mag[1] += (my - org.mag[1]) * (1 - Math.pow(0.002, dt));
  const want = st.phase === 'void' ? (st.bone ? 0.75 + 0.35 * Math.sin(clock * 2.6) : st.ptr[2] * 1.1) + org.kick : 0;
  org.spk += (want - org.spk) * (1 - Math.pow(want > org.spk ? 0.05 : 0.15, dt));
  org.kick *= Math.pow(0.08, dt);
  const lean = st.phase === 'void' ? [(st.ptr[0] / W - 0.5) * 0.35 * st.ptr[2], -(st.ptr[1] / H - 0.44) * 0.35 * st.ptr[2]] : [0, 0];
  org.balls.forEach((b, i) => {
    if (b.next && clock >= b.at) { [b.tx, b.ty] = b.next; b.next = null; }
    if (org.form > 0 && i && !b.gone && org.form * 1.35 - keyOf(b.tx, b.ty) > 0.25) { b.gone = true; b.tr = 0.05; }
    const wx = Math.sin(clock * 0.55 + b.ph) * 0.07 * w + (i ? 0 : lean[0]), wy = Math.cos(clock * 0.47 + b.ph * 1.3) * 0.06 * w + (i ? 0 : lean[1]), wz = Math.sin(clock * 0.4 + b.ph * 2) * 0.08 * w;
    // springs, a little under-damped: buds overshoot and settle, like something alive
    const K = b.k || 34, D = 6.5;
    b.vx = b.vx || 0; b.vy = b.vy || 0; b.vz = b.vz || 0; b.vr = b.vr || 0;
    b.vx = (b.vx || 0) + ((b.tx + wx - b.x) * K - b.vx * D) * h; b.vy = (b.vy || 0) + ((b.ty + wy - b.y) * K - b.vy * D) * h; b.vz = (b.vz || 0) + ((b.tz + wz - b.z) * K - b.vz * D) * h;
    b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
    const rt = b.tr * (1 + 0.04 * Math.sin(clock * 1.7 + b.ph) * w) + (b.pulse || 0);
    b.vr = (b.vr || 0) + ((rt - b.r) * 60 - b.vr * 7) * h; b.r = Math.max(0, b.r + b.vr * h);
    if (b.pulse) b.pulse *= Math.pow(0.02, dt);
  });
}
function drawOrg(t) {
  const P = OP[st.mode]; if (!P) return; const u = P.u;
  gl.useProgram(P.p); gl.viewport(0, 0, cv.width, cv.height);
  gl.uniform2f(u.uRes, cv.width, cv.height); gl.uniform1f(u.uT, t); gl.uniform1f(u.uLight, org.light);
  gl.uniform1f(u.uS, L.oS * dpr);
  gl.uniform1i(u.uSdf, 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
  if (st.mode === 'd') {
    gl.uniform2f(u.uC, W * 0.5 * dpr, H * (1 - org.cy) * dpr);
    gl.uniform3f(u.uCam, ...org.cam); gl.uniform1f(u.uF, 0.95 * Math.min(W, H) * dpr);
    for (const n of ['form', 'open', 'thin', 'nuc', 'rot']) gl.uniform1f(u['u' + n[0].toUpperCase() + n.slice(1)], org[n]);
    gl.uniform3f(u.uMag, org.mag[0], org.mag[1], -1); gl.uniform1f(u.uSpk, org.spk); gl.uniform1f(u.uSpkAll, org.spkAll);
    const b = new Float32Array(48); org.balls.slice(0, 12).forEach((x, i) => b.set([x.x, x.y, x.z, x.r], i * 4));
    gl.uniform4fv(u.uBall, b); gl.uniform1i(u.uN, Math.min(12, org.balls.length));
  } else if (st.mode === 'g') {
    gl.uniform2f(u.uC, W * 0.5 * dpr, H * 0.5 * dpr);
    const k = org.gShake, c = org.gcam;
    gl.uniform3f(u.uCam, c[0] + Math.sin(clock * 83) * 0.012 * k, c[1] + Math.cos(clock * 71) * 0.012 * k, c[2]); gl.uniform1f(u.uF, 0.95 * Math.min(W, H) * dpr);
    for (const n of ['Door', 'Ghost', 'Iron', 'Lift', 'Heat', 'Brand', 'Burn', 'Smoke', 'IronA']) gl.uniform1f(u['u' + n], org['g' + n]);
    gl.uniform1f(u.uOpenA, org.gOpen);
  } else {
    gl.uniform2f(u.uC, L.oc[0] * dpr, (H - L.oc[1]) * dpr);
  }
  if (st.mode === 'e') {
    const d = new Float32Array(48).fill(-1); org.drops.slice(-12).forEach((x, i) => d.set(x, i * 4));
    gl.uniform4fv(u.uDrop, d); gl.uniform1i(u.uNd, Math.min(12, org.drops.length));
    gl.uniform1f(u.uGather, org.gather); gl.uniform1f(u.uThinI, org.thinI); gl.uniform1f(u.uZoom, org.zoom); gl.uniform2f(u.uZc, ...org.zc);
  }
  if (st.mode === 'f') {
    const b = new Float32Array(40).fill(-1); org.breath.forEach((x, i) => b.set(x, i * 4));
    gl.uniform4fv(u.uBreath, b); gl.uniform2f(u.uField, L.field[0] * dpr, (H - L.field[1]) * dpr);
    gl.uniform1f(u.uKeys, org.keys); gl.uniform1f(u.uGrow, org.grow); gl.uniform1f(u.uIce, org.ice); gl.uniform1f(u.uThaw, org.thaw);
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
const toApp = () => { document.body.classList.add('lit'); };

// ---- D The Cell
async function seqCell(alive) {
  leaveField(); org.calm = 1;
  const n = org.balls.length;
  // each cell finds its place on the outline, one after another, in the order the line runs
  org.balls.forEach((b, i) => { const [x, y] = outlineAt((i + 0.5) / n); b.next = [x, y]; b.at = clock + i * 0.09; b.tz = 0; b.tr = i ? 0.17 : 0.2; b.k = 22; });
  to(org, 4.2, { rot: 0.5 }, (k) => Math.sin(k * Math.PI) * Math.sin(k * Math.PI) * 0.9);
  await wait(1.2); if (!alive()) return;
  // they fuse: the sign grows along its line behind them, and the nucleus dissolves into it
  to(org, 1.6, { nuc: 0 });
  to(org, 1.2, { spkAll: 0 });
  SND.swell(2.2);
  await to(org, 2.0, { form: 1 }, io); if (!alive()) return;
  SND.shimmer(1.6);
  org.balls.forEach((b) => { b.tr = 0.05; });
  to(org, 0.5, { spkAll: 0.8 }, out3).then(() => to(org, 1.4, { spkAll: 0.32 }));      // the sign takes the field: it crowns
  to(org, 3.0, { rot: 0.55 }, (k) => Math.sin(k * Math.PI) ** 2);                    // and turns, so the spikes read in profile
  if (!(await showWho(alive, 2.0))) return;
  // it dilates, and you go through the opening into the light beyond it
  const [hx, hy] = holeOf();
  to(org, 0.8, { cy: 0.5 });
  const c0 = [...org.cam];
  tween(2.8, (k) => { org.cam = [lerp(c0[0], hx * 1.6, io(k)), lerp(c0[1], hy * 1.6, io(k)), lerp(c0[2], 1.2, k * k * k)]; }, (k) => k);
  SND.air(2.8); to(org, 2.8, { open: 1, thin: 0.5 }, (k) => k * k); to(org, 1.2, { spkAll: 0 });
  await wait(2.0); if (!alive()) return;
  await to(org, 0.8, { light: 0.6 }, out3); if (!alive()) return;
  toApp(); await to(org, 1.1, { light: 0 }, io);
}
// ---- G The Brand
async function seqDoor(alive) {
  leaveField(); org.gKey = 0;
  // a white door condenses out of the white, from the floor up
  to(org, 0.6, { gGhost: 0 });
  SND.hum(2.6);
  await to(org, 2.6, { gDoor: 1 }, (k) => k * (2 - k)); if (!alive()) return;
  // the insignia is drawn in the air in front of it, a hairline first, then forged iron along the line
  const z0 = org.gcam[2];
  tween(4.2, (k) => { org.gcam = [0, lerp(0.05, 0.15, k), lerp(z0, z0 * 0.88, k)]; }, io);
  org.gIronA = 1; org.gLift = 0.9;
  to(org, 3.0, { gLift: 0.55 }, io);
  await to(org, 2.0, { gIron: 1 }, io); if (!alive()) return;
  // it heats
  SND.heat(1.3);
  await to(org, 1.1, { gHeat: 1 }, (k) => k * k); if (!alive()) return;
  await wait(0.25); if (!alive()) return;
  // and strikes
  await to(org, 0.2, { gLift: 0 }, (k) => k * k * k); if (!alive()) return;
  SND.brand(); org.gBrand = 1; org.gBurn = 1; org.gShake = 1; to(org, 0.4, { gSmoke: 1 }, out3);
  await wait(0.45); if (!alive()) return;
  to(org, 0.8, { gLift: 0.6, gIronA: 0, gHeat: 0 }, io);
  to(org, 2.8, { gBurn: 0 }, (k) => 1 - Math.pow(1 - k, 2)); to(org, 3.4, { gSmoke: 0 }, io);
  await wait(1.0); if (!alive()) return;
  if (!(await showWho(alive, 2.0))) return;
  // the door swings away from a doorway full of light, and you go through
  const c1 = [...org.gcam];
  to(org, 2.4, { gOpen: 1.45 }, io); setTimeout(() => SND.air(3), 900);
  await wait(1.0); if (!alive()) return;
  tween(2.4, (k) => { org.gcam = [c1[0], lerp(c1[1], 0, k), lerp(c1[2], 0.4, k * k * k)]; }, (k) => k);
  await wait(1.9); if (!alive()) return;
  await to(org, 0.7, { light: 0.9 }, out3); if (!alive()) return;
  toApp(); await to(org, 1.0, { light: 0 }, io);
}
// ---- E Ink bloom
async function seqInk(alive) {
  leaveField();
  // the code's own drop, into the middle: it blooms out through the chalk
  org.drops.unshift([0, 0.05, clock, 1.25]);
  await wait(2.4); if (!alive()) return;
  // the currents calm and the ink settles into the insignia
  await to(org, 2.6, { gather: 1 }, io); if (!alive()) return;
  if (!(await showWho(alive, 1.8))) return;
  // the ink thins to mist and you go into it
  org.zc = holeOf();
  to(org, 2.6, { zoom: 9 }, (k) => k * k * k);
  await to(org, 2.2, { thinI: 0 }, (k) => k * k); if (!alive()) return;
  await to(org, 0.6, { light: 0.6 }); if (!alive()) return;
  toApp(); await to(org, 0.9, { light: 0 });
}
// ---- F Frost
async function seqFrost(alive) {
  leaveField();
  org.breath = [];
  // the glass crystallises out from where the code was written
  await to(org, 2.4, { grow: 1 }, (k) => k * (2 - k)); if (!alive()) return;
  // the frost gathers into the insignia as thick ice
  await to(org, 1.4, { ice: 1 }, out3); if (!alive()) return;
  if (!(await showWho(alive, 1.8))) return;
  // it thaws from inside, and light comes through
  await to(org, 2.6, { thaw: 1 }, (k) => k * k); if (!alive()) return;
  await to(org, 0.8, { light: 0.85 }, out3); if (!alive()) return;
  toApp(); await to(org, 1.0, { light: 0 }, io);
  org.grow = 0; org.ice = 0; org.thaw = 0;
}

// ------------------------------------------------------------------------------------------------ the application
// One question at a time. Department, role, website, a reference and the rest wait until after approval; the
// institution is guessed from the email's domain; one statement replaces five tick boxes.
const KNOWN = { 'utoronto.ca': 'University of Toronto', 'mcgill.ca': 'McGill University', 'ubc.ca': 'University of British Columbia', 'uwaterloo.ca': 'University of Waterloo', 'mcmaster.ca': 'McMaster University', 'queensu.ca': "Queen's University", 'ualberta.ca': 'University of Alberta', 'ucalgary.ca': 'University of Calgary', 'uottawa.ca': 'University of Ottawa', 'umontreal.ca': 'Université de Montréal', 'yorku.ca': 'York University', 'torontomu.ca': 'Toronto Metropolitan University', 'westernu.ca': 'Western University', 'uhn.ca': 'University Health Network', 'sickkids.ca': 'The Hospital for Sick Children', 'sunnybrook.ca': 'Sunnybrook Health Sciences Centre', 'nrc-cnrc.gc.ca': 'National Research Council Canada', 'dal.ca': 'Dalhousie University', 'usask.ca': 'University of Saskatchewan', 'umanitoba.ca': 'University of Manitoba', 'sfu.ca': 'Simon Fraser University', 'uvic.ca': 'University of Victoria', 'concordia.ca': 'Concordia University', 'ulaval.ca': 'Université Laval' };
const FREEMAIL = /@(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|proton|protonmail|pm|gmx|mail|zoho|fastmail|hey|duck)\.[a-z.]+$/i;
const SETTINGS = ['In vitro assays', 'Analytical method work', 'Cell culture', 'Formulation or stability', 'Something else'];
function application(id) {
  const box = $('#app'), a = { name: '', email: '', inst: '', setting: '', use: '', agree: false };
  const steps = ['name', 'email', 'inst', 'use', 'agree'];
  let i = 0;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const paint = () => {
    const s = steps[i], n = `${i + 1} / ${steps.length}`;
    const head = `${glyph(id, 'seal')}<p class="step">${n}</p>`;
    const back = i ? '<button type="button" class="bk" id="bk">Back</button>' : '';
    let body = '';
    if (s === 'name') body = `<h2>Your name.</h2><label class="sr" for="v">Full name</label><input id="v" type="text" autocomplete="name" value="${esc(a.name)}">`;
    if (s === 'email') body = `<h2>Your work email.</h2><label class="sr" for="v">Work email</label><input id="v" type="email" autocomplete="email" value="${esc(a.email)}"><p class="note">The address at your institution. It is how we confirm where you work, and where we write to you.</p>`;
    if (s === 'inst') {
      const dom = (a.email.split('@')[1] || '').toLowerCase(), guess = KNOWN[dom] || KNOWN[dom.split('.').slice(-2).join('.')] || '';
      if (!a.inst && guess) a.inst = guess;
      body = `<h2>Your institution.</h2><label class="sr" for="v">Institution or laboratory</label><input id="v" type="text" autocomplete="organization" value="${esc(a.inst)}"><p class="note">${guess ? `Filled in from ${esc(dom)}. Change it if it is wrong.` : 'The organisation the materials are for.'}</p>`;
    }
    if (s === 'use') body = `<h2>What is the research?</h2><div class="chips" role="group" aria-label="Setting">${SETTINGS.map((x) => `<button type="button" class="chip" aria-pressed="${a.setting === x}">${x}</button>`).join('')}</div><label class="sr" for="v">In a sentence</label><input id="v" type="text" placeholder="In a sentence" value="${esc(a.use)}">`;
    if (s === 'agree') body = `<h2>One statement, then it is sent.</h2><label class="check"><input type="checkbox" id="v" ${a.agree ? 'checked' : ''}><span>I am of age and can order for ${esc(a.inst || 'this institution')}, in Canada. The materials are for laboratory research only: not for use in people or animals, and not for resale. I agree to the application terms and privacy notice.</span></label><p class="note">Department, role and a reference are asked only if the reviewer needs them. Nothing else is required now.</p>`;
    box.innerHTML = `${head}<form id="af" novalidate>${body}<p class="err" id="er" role="alert"></p><div class="row"><button class="go" type="submit">${s === 'agree' ? 'Submit application' : 'Continue'}</button>${back}</div></form>`;
    box.classList.add('on');
    const v = $('#v'); if (v && v.type !== 'checkbox') v.focus({ preventScroll: true });
    box.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => { a.setting = b.textContent; box.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', x === b)); $('#v').focus(); }));
    const bk = $('#bk'); if (bk) bk.addEventListener('click', () => { i--; paint(); });
    $('#af').addEventListener('submit', (e) => {
      e.preventDefault(); const er = $('#er'), val = v.type === 'checkbox' ? v.checked : v.value.trim();
      if (s === 'name') { if (val.length < 2) return (er.textContent = 'Your full name, please.'); a.name = val; }
      if (s === 'email') { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val)) return (er.textContent = 'An address we can write to.'); if (FREEMAIL.test(val)) return (er.textContent = 'An address at your institution, not a personal one.'); if (val !== a.email) a.inst = ''; a.email = val; }
      if (s === 'inst') { if (val.length < 2) return (er.textContent = 'The institution or laboratory.'); a.inst = val; }
      if (s === 'use') { if (!a.setting) return (er.textContent = 'Choose the closest setting.'); if (val.length < 12) return (er.textContent = 'A few more words about the work.'); a.use = val; }
      if (s === 'agree') { if (!val) return (er.textContent = 'The statement needs to be true to apply.'); a.agree = true; return done(); }
      i++; paint();
    });
  };
  const done = () => {
    box.innerHTML = `${glyph(id, 'seal')}<p class="step">Received</p><h2>Thank you, ${esc(a.name.split(/\s+/)[0])}.</h2><p class="note">A person now confirms ${esc(a.inst)}. We have written to ${esc(a.email)}: open the link there and choose a password, and the review begins. (Prototype: nothing was sent.)</p><div class="row"><button class="go" type="button" id="again">Replay the threshold</button></div>`;
    $('#again').addEventListener('click', reset);
  };
  paint();
}


// ------------------------------------------------------------------------------------------------ reset + switch
function reset() {
  run++; skipping = false; every.clear(); parts.length = 0; for (const tw of [...tweens]) { tweens.delete(tw); tw.res(); }
  Object.assign(st, { reveal: 0, slab: 0, carve: 0, cut: 0, fall: 0, push: 0, la: 2.6, pour: 0, set: 0, scan: 0, flare: 0, open: 0, rips: [], shake: 0, phase: 'void' });
  Object.assign(cam, { yaw: 0, pitch: 0, roll: 0, D: 260, tx: 0, ty: 0, drift: 1 });
  if (st.mode === 'b') Object.assign(cam, { pitch: 0.12 });
  document.body.classList.toggle('dark', st.mode === 'b' || st.mode === 'c'); document.body.classList.toggle('page', st.mode === 'p'); field.classList.remove('sink'); document.body.classList.remove('lit');
  filmV.pause(); filmV.classList.remove('on', 'out'); document.body.classList.remove('filmed');
  $('#app').classList.remove('on'); $('#app').innerHTML = ''; $('#who').classList.remove('on'); skipB.classList.remove('on');
  field.classList.remove('gone', 'bad', 'typed', 'bone'); st.idle = 0; code.value = ''; code.style.color = ''; msg.textContent = ''; lastLen = 0;
  const faint = st.mode === 'a' || st.mode === 'p' || ORG[st.mode]; field.style.setProperty('--near', faint ? '.14' : '.5'); field.style.setProperty('--nearx', faint ? '.3' : '1');
  setInsignia(st.id || 'ouroboros'); layout(); solveCamera(clock); orgReset();
  preloadFilm();
  if (!touch) setTimeout(() => code.focus({ preventScroll: true }), 50);
}
document.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => {
  st.mode = b.dataset.d; document.querySelectorAll('[data-d]').forEach((x) => x.setAttribute('aria-pressed', x === b));
  history.replaceState(null, '', location.pathname + location.search.replace(/[?&]d=[gdefpabc]/, '') + '#' + NAMES[st.mode]); reset();
}));
$('#replay').addEventListener('click', reset);
$('#snd').addEventListener('click', (e) => { SND.wake(); SND.setOn(!SND.isOn()); e.currentTarget.setAttribute('aria-pressed', SND.isOn()); e.currentTarget.textContent = SND.isOn() ? 'Sound on' : 'Sound off'; });
$('#signin').addEventListener('click', (e) => { e.preventDefault(); msg.textContent = 'Members sign in with their email and password (prototype: not wired here).'; });

const q = new URLSearchParams(location.search);
const fromHash = Object.keys(NAMES).find((k) => '#' + NAMES[k] === location.hash);
if (fromHash || /^[gdefpabc]$/.test(q.get('d') || '')) { st.mode = fromHash || q.get('d'); document.querySelectorAll('[data-d]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.d === st.mode)); }
if (!gl) document.body.insertAdjacentHTML('beforeend', '<p style="position:fixed;top:50px;left:18px;font-size:13px">This preview needs WebGL 2.</p>');
reset();
requestAnimationFrame((t) => { last = t; frame(t); });
// review hooks: ?at=<code> runs the sequence at once; PR6T.freeze() + PR6T.step(sec) drive the clock for screenshots
if (q.get('at')) setTimeout(() => { code.value = q.get('at'); code.dispatchEvent(new Event('input')); }, 200);
window.PR6T = { st, cam, set: (o) => Object.assign(st, o), freeze: (v = true) => { frozen = v; }, step: (sec, fps = 30) => { for (let i = 0; i < sec * fps; i++) tick(1 / fps); }, present, reset, parts };
