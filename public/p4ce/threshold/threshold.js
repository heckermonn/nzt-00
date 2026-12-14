// PR6 · Threshold: three directions for the invitation entry, one page.
// A The Cut: a mist void; the code draws the insignia, a slab condenses round it, the insignia is cut through, you pass.
// B The Pour: a still black liquid; typing ripples it, the insignia rises as liquid metal, sets, and presses into wax.
// C The Exposure: dark, one slit of light; the insignia develops like a print, the print becomes the door, light bleeds.
// Prototype only: nothing is sent anywhere. The real build keeps v18's invitation check (Supabase invitation_check).
import { INSIGNIA, glyph } from '../v18/js/insignia.js';

const $ = (s) => document.querySelector(s);
const cv = $('#gl'), gl = cv.getContext('webgl2', { antialias: false, premultipliedAlpha: false });
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SEALS = { '0047RSRV': 'ouroboros', '7K2MQ9DX': 'djed', R4VN81TC: 'scarab', H6PZ3W5L: 'shen' };
const ORDER = ['ouroboros', 'djed', 'scarab', 'shen'];
const NAMES = { a: 'cut', b: 'pour', c: 'exposure' };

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
const cache = {};
function sdfOf(id) {
  if (cache[id]) return cache[id];
  const c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d'); x.scale(N / 100, N / 100); x.fill(new Path2D(INSIGNIA[id].d), 'evenodd');
  const a = x.getImageData(0, 0, N, N).data, inF = new Float64Array(N * N), outF = new Float64Array(N * N);
  for (let i = 0; i < N * N; i++) { const on = a[i * 4 + 3] > 127; inF[i] = on ? 1e20 : 0; outF[i] = on ? 0 : 1e20; }
  edt(inF); edt(outF);
  const out = new Float32Array(N * N); let best = 0, bi = 0;
  for (let i = 0; i < N * N; i++) {
    const s = (Math.sqrt(outF[i]) - Math.sqrt(inF[i])) * 100 / N;   // units of the 100 box; negative inside
    out[i] = s; if (s < best) { best = s; bi = i; }
  }
  return (cache[id] = { data: out, anchor: [((bi % N) + 0.5) * 100 / N, (Math.floor(bi / N) + 0.5) * 100 / N] });
}

// ------------------------------------------------------------------------------------------------ the shader
const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uT, uMode, uDpr;
uniform vec2 uC; uniform float uS; uniform vec4 uDoor; uniform vec2 uAnchor;
uniform float uReveal, uSlab, uCarve, uCut, uPush, uLA, uSlitY;
uniform vec3 uPtr; uniform vec3 uRip[8];
uniform sampler2D uSdf;
out vec4 o;
const vec3 CHALK = vec3(.949,.953,.937), MIST = vec3(.792,.835,.855), STEEL = vec3(.443,.545,.604), INK = vec3(.09,.11,.122),
  DEEP = vec3(.247,.4,.561), SKY = vec3(.647,.78,.859), NIGHT = vec3(.043,.055,.063), ORANGE = vec3(.914,.522,.275);
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+1.), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++){ s += a*vn(p); p = p*2.03 + 17.1; a *= .5; } return s; }
float sdf(vec2 q){ vec2 uv = q/100.; float d = texture(uSdf, clamp(uv, 0., 1.)).r; vec2 e = max(abs(uv-.5)-.5, 0.)*100.; return d + length(e); }
float box(vec2 q, vec4 r){ vec2 c = (r.xy+r.zw)*.5, h = (r.zw-r.xy)*.5; vec2 d = abs(q-c)-h; return length(max(d,0.)) + min(max(d.x,d.y),0.); }
float ang(vec2 q){ return atan(q.y-50., q.x-50.)/6.2832 + .5; }
float sweep(vec2 q, float k){ float a = fract(ang(q) + .25); return smoothstep(a-.02, a+.02, k*1.04); }
// relief: depth (units) of a cut that follows the insignia, with a bevel of b units
float relief(vec2 q, float depth, float b){ return -depth*smoothstep(0., b, -sdf(q)); }

// the liquid's surface height (B): ripples that travel out from each keystroke, and a slow swell
float ripples(vec2 p){
  float h = (fbm(p*.004 + uT*.03) - .5)*1.2;
  for (int i = 0; i < 8; i++){
    vec3 r = uRip[i]; if (r.z < 0.) continue;
    float age = uT - r.z, d = length(p - r.xy)/uDpr, front = age*230.;
    h += sin(d*.07 - age*7.)*exp(-age*.9)*exp(-abs(d-front)/70.)*2.2;
  }
  return h;
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float Z = exp(uPush*uPush*8.);
  vec2 qs = (p - uC)/uS*100. + 50.;
  vec2 q = uAnchor + (qs - uAnchor)/Z, q0 = q;
  float upx = 100./uS/Z;
  float d = sdf(q);
  float grain = (h21(p + fract(uT*7.)*91.) - .5);
  vec3 col;

  if (uMode < .5) {
    // ---------------------------------------------------------------- A · The Cut
    float fog = fbm(p/uDpr*.0032 + vec2(uT*.018, uT*.011));
    float clear = uPtr.z*exp(-dot(p-uPtr.xy, p-uPtr.xy)/(2.*pow(170.*uDpr, 2.)));
    col = mix(CHALK, MIST, .28 + .45*fog*(1. - .7*clear));
    vec2 g = abs(fract(p/uDpr/48.) - .5)*48.; float gl = 1. - smoothstep(0., 1., min(g.x, g.y));
    vec2 t = abs(fract(p/uDpr/48.) - .5)*48.; float tick = (1. - smoothstep(0., 1., abs(t.x))) * step(t.y, 3.) + (1. - smoothstep(0., 1., abs(t.y))) * step(t.x, 3.);
    col = mix(col, STEEL, (gl*.1 + tick*.35)*clear*(1. - uSlab));
    // the slab condenses out of the mist
    float bd = box(q0, uDoor);
    float sn = fbm(q0*.045 + 3.);
    float slab = smoothstep(sn - .07, sn + .07, uSlab*1.25 - .12) * (1. - smoothstep(-.5*upx, .5*upx, bd));
    col *= 1. - .16*uSlab*exp(-max(bd, 0.)/14.)*step(0., bd);
    vec3 stone = mix(MIST*.93, STEEL, .2 + .18*fbm(q0*.35)) + (vn(q0*2.2) - .5)*.035;
    float depth = 5.*uCarve;
    float local = clamp(uCarve*1.6 - fract(ang(q) + .25)*.6, 0., 1.);
    float e = max(.35, upx*1.2);
    float hx = relief(q + vec2(e,0), depth*local, 2.4) - relief(q - vec2(e,0), depth*local, 2.4);
    float hy = relief(q + vec2(0,e), depth*local, 2.4) - relief(q - vec2(0,e), depth*local, 2.4);
    vec3 n = normalize(vec3(-hx/(2.*e), -hy/(2.*e), 1.));
    vec3 L = normalize(vec3(cos(uLA), sin(uLA), .42));
    float dif = dot(n, L);
    float floorAO = 1. - .3*local*smoothstep(0., 3., -d);
    vec3 cs = stone*(.62 + .5*dif)*floorAO;
    float edgeTop = smoothstep(-1.6, 0., bd)*(1. - step(0., bd));
    cs += .08*edgeTop;
    col = mix(col, cs, slab);
    // the insignia: first a drawn hairline in the air, then the line the cutter follows
    float w = abs(d)/upx, line = 1. - smoothstep(.55, 1.6, w);
    col = mix(col, INK, line*sweep(q, uReveal)*(1. - .85*smoothstep(.2, .7, uCarve))*.9);
    col = mix(col, DEEP, .07*uReveal*(1. - uSlab)*step(d, 0.));
    // the cutter's spark, where the cut is being made
    float fa = clamp(uCarve*1.6/0.6, 0., 1.);
    float spark = exp(-pow(abs(fract(ang(q) + .25) - fa*.999), 1.)*120.)*exp(-abs(d)/.8)*step(.001, uCarve)*step(uCarve, .62);
    col += ORANGE*spark*.8;
    // through: the floor of the cut falls away and the light beyond shows
    float cn = fbm(q*.16 + 9.);
    float thru = smoothstep(cn - .08, cn + .08, uCut*1.3 - .15)*step(d, 0.);
    float wall = smoothstep(-1.4, -.2, d);
    vec3 beyond = mix(SKY*1.06, vec3(1.), smoothstep(0., 5., -d)*.8 + .2*uPush);
    col = mix(col, mix(beyond, INK*1.4, wall*(1. - uPush)), thru);
    col += SKY*.22*uCut*exp(-max(d, 0.)/7.)*step(0., d)*slab;
    col = mix(col, CHALK, smoothstep(.82, 1., uPush));
    col += grain*.028;
  } else if (uMode < 1.5) {
    // ---------------------------------------------------------------- B · The Pour
    float set = smoothstep(.55, 1., uReveal), rise = smoothstep(0., .55, uReveal);
    float wob = (fbm(q*.07 + uT*.6) - .5)*10.*(1. - set);
    float dd = d + wob*rise;
    float raised = 3.2*rise*smoothstep(0., 2.6, -dd);
    float press = smoothstep(0., 1., uCarve);
    float bd = box(q0, uDoor), wax = (1. - smoothstep(-.5*upx, .5*upx, bd))*smoothstep(0., 1., uSlab);
    // height: liquid + metal before the press; wax with the impression and a pushed-up lip after
    float lip = press*1.4*exp(-max(dd, 0.)/2.2)*step(0., dd);
    float hM = mix(raised, -3.*press*smoothstep(0., 2.2, -dd), press) + lip;
    float e = 1.5*uDpr;
    float hl = ripples(p)*(1. - wax);
    float hlx = ripples(p + vec2(e, 0))*(1. - wax), hly = ripples(p + vec2(0, e))*(1. - wax);
    float ue = max(.35, upx*1.2);
    float dx = sdf(q + vec2(ue, 0)) + wob*rise, dy = sdf(q + vec2(0, ue)) + wob*rise;
    float hMx = mix(3.2*rise*smoothstep(0., 2.6, -dx), -3.*press*smoothstep(0., 2.2, -dx), press) + press*1.4*exp(-max(dx, 0.)/2.2)*step(0., dx);
    float hMy = mix(3.2*rise*smoothstep(0., 2.6, -dy), -3.*press*smoothstep(0., 2.2, -dy), press) + press*1.4*exp(-max(dy, 0.)/2.2)*step(0., dy);
    vec3 n = normalize(vec3(-(hlx - hl)/e*2.2 - (hMx - hM)/ue, -(hly - hl)/e*2.2 - (hMy - hM)/ue, 1.));
    vec3 V = vec3(0, 0, 1), R = reflect(-V, n);
    // a long soft strip light above, and a low sky fill
    float strip = smoothstep(.15, .0, abs(R.y + .35 + .05*sin(uT*.3)))*smoothstep(-.9, .2, R.z - .1);
    float key = pow(max(dot(R, normalize(vec3(-.5, -.6, .65))), 0.), 30.);
    float fres = pow(1. - max(n.z, 0.), 2.);
    vec3 liquid = NIGHT*.8 + STEEL*(strip*.7 + key*1.2 + .12*smoothstep(.9, -.6, R.y)) + SKY*fres*.35;
    float metalM = smoothstep(.2, -.6, dd)*rise*(1. - press);
    vec3 metal = mix(STEEL*.55, CHALK, clamp(strip*1.2 + key*1.5 + .25*smoothstep(.6, -.6, R.y), 0., 1.)) + SKY*fres*.5;
    col = mix(liquid, metal, metalM);
    vec3 waxC = DEEP*(.55 + .45*dot(n, normalize(vec3(-.4, -.5, .75)))) + CHALK*key*.25;
    waxC *= 1. - .35*press*smoothstep(0., 2.2, -dd);
    col = mix(col, waxC, wax);
    col *= 1. - .5*wax*0. ;
    col += SKY*.3*uCut*smoothstep(0., -2., dd)*wax;
    float cn = fbm(q*.16 + 9.);
    float thru = smoothstep(cn - .08, cn + .08, uCut*1.3 - .15)*step(dd, 0.);
    col = mix(col, mix(SKY, vec3(1.), smoothstep(0., 5., -dd)), thru);
    col = mix(col, CHALK, smoothstep(.82, 1., uPush));
    col += grain*.03;
  } else {
    // ---------------------------------------------------------------- C · The Exposure
    col = NIGHT*.55;
    float sy = abs(p.y - uSlitY)/uDpr;
    float slitOn = 1. - smoothstep(.0, .25, uReveal);
    col += mix(SKY, vec3(1.), .6)*(exp(-sy/1.2)*.9 + exp(-sy/26.)*.1)*smoothstep(0., .7, 1. - abs(p.x/uRes.x - .5)*2.)*slitOn;
    // the print: the door-sized sheet of paper, catching a dim safelight, then fully lit
    float bd = box(q0, uDoor);
    float paper = (1. - smoothstep(-.5*upx, .5*upx, bd));
    float sil = h21(floor(p/(1.6*uDpr)));                    // silver grain
    float dev = uReveal*1.25 - .25 + (-d)*.05;
    float dens = smoothstep(sil - .25, sil + .25, dev)*step(d, .6);
    // first the insignia develops as light out of the dark (a negative)
    vec3 neg = mix(col, CHALK*.9, dens*(1. - uSlab));
    neg += SKY*.25*exp(-abs(d)/3.)*uReveal*(1. - uSlab);
    // then the sheet becomes a print: chalk paper, the insignia in ink
    float pd = smoothstep(sil - .3, sil + .3, uSlab*1.9 - .6 + fbm(q0*.05)*.2);
    vec3 print = mix(CHALK*.94, INK*1.3, step(d, 0.)*(1. - smoothstep(-.6, .6, d + .0)));
    print = mix(CHALK*.94, INK*1.2, 1. - smoothstep(-.4, .4, d));
    print += (vn(q0*3.) - .5)*.03;
    col = mix(neg, print, paper*pd);
    col *= 1. - .25*smoothstep(0., 30., bd)*uSlab*0.;
    // light bleeds through the lines of the insignia, out across the print
    float a = atan(q.y - uAnchor.y, q.x - uAnchor.x);
    float rays = .55 + .45*vn(vec2(a*18., uT*.4));
    float bleed = uCut*smoothstep(.4, -.4, d);
    col = mix(col, vec3(1.), bleed);
    col += mix(SKY, vec3(1.), .5)*uCut*exp(-max(d, 0.)/(4. + 40.*uCut))*rays*.9;
    col = mix(col, CHALK, smoothstep(.75, 1., uPush));
    col += grain*(.05 - .03*uSlab);
  }
  o = vec4(clamp(col, 0., 1.), 1.);
}`;

function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
let prog = null, U = {}, tex = null;
if (gl) {
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  for (const n of ['uRes', 'uT', 'uMode', 'uDpr', 'uC', 'uS', 'uDoor', 'uAnchor', 'uReveal', 'uSlab', 'uCarve', 'uCut', 'uPush', 'uLA', 'uSlitY', 'uPtr', 'uRip', 'uSdf']) U[n] = gl.getUniformLocation(prog, n);
  tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}
function setInsignia(id) {
  const s = sdfOf(id); st.anchor = s.anchor;
  if (gl) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, N, N, 0, gl.RED, gl.FLOAT, s.data); }
}

// ------------------------------------------------------------------------------------------------ state + layout
const st = { mode: 'a', reveal: 0, slab: 0, carve: 0, cut: 0, push: 0, la: 2.6, anchor: [50, 50], ptr: [0, 0, 0], rips: [], phase: 'void', id: null };
let W = 0, H = 0, dpr = 1, L = {};
function layout() {
  dpr = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const narrow = W < 700;
  const dh = H * (narrow ? 0.74 : 0.84), dw = Math.min(dh * 0.46, W * 0.82), S = dw * 0.95;
  const cx = W / 2, top = (H - dh) / 2 + (narrow ? H * 0.02 : 0), cy = top + dh * 0.36;
  const u = 100 / S;
  L = { S, cx, cy, door: [50 - dw / 2 * u, 50 - (cy - top) * u, 50 + dw / 2 * u, 50 - (cy - top) * u + dh * u] };
  // where the hairline sits: A somewhere off to one side, B on the water below the centre, C inside the slit
  const f = $('#field');
  const at = st.mode === 'a' ? (narrow ? [W * 0.5, H * 0.7] : [W * 0.68, H * 0.66]) : st.mode === 'b' ? [W * 0.5, H * 0.7] : [W * 0.5, H * 0.62];
  L.field = at; f.style.left = at[0] + 'px'; f.style.top = at[1] + 'px';
  const who = $('#who'); who.style.left = cx + 'px'; who.style.top = (cy + S * 0.42) + 'px';
}
addEventListener('resize', layout);

function draw(t) {
  if (!gl) return;
  gl.viewport(0, 0, cv.width, cv.height);
  gl.uniform2f(U.uRes, cv.width, cv.height); gl.uniform1f(U.uT, t); gl.uniform1f(U.uDpr, dpr);
  gl.uniform1f(U.uMode, { a: 0, b: 1, c: 2 }[st.mode]);
  gl.uniform2f(U.uC, L.cx * dpr, L.cy * dpr); gl.uniform1f(U.uS, L.S * dpr); gl.uniform4f(U.uDoor, ...L.door);
  gl.uniform2f(U.uAnchor, ...st.anchor);
  gl.uniform1f(U.uReveal, st.reveal); gl.uniform1f(U.uSlab, st.slab); gl.uniform1f(U.uCarve, st.carve); gl.uniform1f(U.uCut, st.cut); gl.uniform1f(U.uPush, st.push);
  gl.uniform1f(U.uLA, st.la); gl.uniform1f(U.uSlitY, L.field[1] * dpr);
  gl.uniform3f(U.uPtr, st.ptr[0] * dpr, st.ptr[1] * dpr, st.ptr[2]);
  const r = new Float32Array(24).fill(-1);
  st.rips.slice(-8).forEach((x, i) => { r[i * 3] = x[0] * dpr; r[i * 3 + 1] = x[1] * dpr; r[i * 3 + 2] = x[2]; });
  gl.uniform3fv(U.uRip, r);
  gl.uniform1i(U.uSdf, 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ------------------------------------------------------------------------------------------------ the clock
let clock = 0, last = performance.now(), ptrWant = 0;
const tweens = new Set();
const tween = (sec, fn, e = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)) => new Promise((res) => {
  if (RM || skipping) { fn(1); res(); return; }
  tweens.add({ t0: clock, sec, fn, e, res });
});
const wait = (sec) => (RM || skipping ? Promise.resolve() : new Promise((res) => tweens.add({ t0: clock, sec, fn: () => {}, e: (k) => k, res })));
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
  for (const tw of [...tweens]) { const k = Math.min(1, (clock - tw.t0) / tw.sec); tw.fn(tw.e(k)); if (k >= 1) { tweens.delete(tw); tw.res(); } }
  st.ptr[2] += (ptrWant - st.ptr[2]) * (1 - Math.pow(0.02, dt));
  // the hairline answers the pointer as it comes near (A); B and C show it from the start
  if (st.mode === 'a' && st.phase === 'void') {
    const dx = st.ptr[0] - L.field[0], dy = st.ptr[1] - L.field[1], near = Math.max(0, 1 - Math.hypot(dx, dy) / 340) * st.ptr[2];
    const v = Math.max(near, document.activeElement === $('#code') ? 1 : 0, touch ? 0.6 : 0);
    $('#field').style.setProperty('--near', (0.14 + 0.86 * v).toFixed(3)); $('#field').style.setProperty('--nearx', (0.3 + 0.7 * v).toFixed(3));
  }
  draw(clock);
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------------------------------------ input
let touch = false;
addEventListener('pointermove', (e) => { st.ptr[0] = e.clientX; st.ptr[1] = e.clientY; ptrWant = 1; if (e.pointerType === 'touch') touch = true; });
document.addEventListener('pointerleave', () => { ptrWant = 0; });
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') touch = true; });
const code = $('#code'), field = $('#field'), msg = $('#msg');
// a keystroke anywhere writes on the line: the field does not have to be found first
addEventListener('keydown', (e) => {
  if (st.phase !== 'void' || e.metaKey || e.ctrlKey || e.altKey) return;
  if (document.activeElement !== code && /^[a-z0-9]$/i.test(e.key)) code.focus();
});
// a tap on the empty space finds the line on a phone
document.addEventListener('click', (e) => { if (st.phase === 'void' && !e.target.closest('button, a, input, .app')) code.focus(); });
const norm = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
const fmt = (s) => (s.length > 4 ? s.slice(0, 4) + ' ' + s.slice(4) : s);
code.addEventListener('input', () => {
  const c = norm(code.value).slice(0, 8); code.value = fmt(c); field.classList.remove('bad'); msg.textContent = '';
  if (st.mode === 'b') { const r = code.getBoundingClientRect(); st.rips.push([r.left + r.width / 2 + (c.length - 4) * 22, r.top + r.height / 2 + 30, clock]); }
  if (c.length === 8) present(c);
});
field.addEventListener('submit', (e) => { e.preventDefault(); const c = norm(code.value); if (c.length === 8) present(c); else bad('Eight characters, as written inside your invitation.'); });
function bad(t) { field.classList.add('bad'); msg.textContent = t; }

// ------------------------------------------------------------------------------------------------ the sequence
let run = 0, skipping = false;
const skipB = $('#skip');
skipB.addEventListener('click', () => { skipping = true; for (const tw of [...tweens]) { tw.fn(1); tweens.delete(tw); tw.res(); } });
async function present(c) {
  // prototype: the four sample codes carry their own insignia; any other code borrows one
  const id = SEALS[c] || ORDER[[...c].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 4];
  const my = ++run, alive = () => my === run;
  st.id = id; st.phase = 'reveal'; setInsignia(id); code.blur();
  field.classList.add('gone');
  $('#nm').textContent = INSIGNIA[id].name; $('#mn').textContent = INSIGNIA[id].meaning;
  skipB.classList.add('on');
  const m = st.mode;
  // 1 · the insignia appears
  await tween(m === 'c' ? 2.4 : 1.9, (k) => { st.reveal = k; }, m === 'b' ? (k) => 1 - Math.pow(1 - k, 2) : undefined);
  if (!alive()) return;
  $('#who').classList.add('on');
  await wait(1.6); if (!alive()) return;
  $('#who').classList.remove('on');
  // 2 · the door: a slab condenses (A), wax pours under the metal (B), the print grows into a sheet (C)
  await tween(1.5, (k) => { st.slab = k; }); if (!alive()) return;
  // 3 · engraved (A: the cutter runs the line under a turning light; B: the metal presses; C: a held breath)
  if (m === 'a') await tween(2.6, (k) => { st.carve = k; st.la = 2.6 + k * 1.6; }, (k) => k);
  else if (m === 'b') await tween(1.0, (k) => { st.carve = k; }, (k) => k * k * (3 - 2 * k));
  else await wait(0.7);
  if (!alive()) return;
  await wait(0.5); if (!alive()) return;
  // 4 · through
  await tween(m === 'c' ? 1.6 : 1.3, (k) => { st.cut = k; }); if (!alive()) return;
  document.body.classList.remove('dark'); document.body.classList.add('lit');
  await tween(1.6, (k) => { st.push = k; }, (k) => k * k); if (!alive()) return;
  skipB.classList.remove('on'); skipping = false;
  st.phase = 'apply'; application(id);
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
  run++; skipping = false; for (const tw of [...tweens]) { tweens.delete(tw); tw.res(); }
  Object.assign(st, { reveal: 0, slab: 0, carve: 0, cut: 0, push: 0, la: 2.6, rips: [], phase: 'void' });
  document.body.classList.toggle('dark', st.mode !== 'a'); document.body.classList.remove('lit');
  $('#app').classList.remove('on'); $('#app').innerHTML = ''; $('#who').classList.remove('on'); skipB.classList.remove('on');
  field.classList.remove('gone', 'bad'); code.value = ''; msg.textContent = '';
  field.style.setProperty('--near', st.mode === 'a' ? '.14' : '.5'); field.style.setProperty('--nearx', st.mode === 'a' ? '.3' : '1');
  setInsignia(st.id || 'ouroboros'); layout();
  if (!touch) setTimeout(() => code.focus({ preventScroll: true }), 50);
}
document.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => {
  st.mode = b.dataset.d; document.querySelectorAll('[data-d]').forEach((x) => x.setAttribute('aria-pressed', x === b));
  history.replaceState(null, '', location.pathname + location.search.replace(/[?&]d=[abc]/, '') + '#' + NAMES[st.mode]); reset();
}));
$('#replay').addEventListener('click', reset);
$('#signin').addEventListener('click', (e) => { e.preventDefault(); msg.textContent = 'Members sign in with their email and password (prototype: not wired here).'; });

const q = new URLSearchParams(location.search);
const fromHash = Object.keys(NAMES).find((k) => '#' + NAMES[k] === location.hash);
if (fromHash || /^[abc]$/.test(q.get('d') || '')) { st.mode = fromHash || q.get('d'); document.querySelectorAll('[data-d]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.d === st.mode)); }
if (!gl) document.body.insertAdjacentHTML('beforeend', '<p style="position:fixed;top:50px;left:18px;font-size:13px">This preview needs WebGL 2.</p>');
reset();
requestAnimationFrame((t) => { last = t; frame(t); });
// review hooks: ?at=<code> runs the sequence at once; window.PR6T steps the clock for screenshots
if (q.get('at')) setTimeout(() => { code.value = q.get('at'); code.dispatchEvent(new Event('input')); }, 200);
window.PR6T = { st, set: (o) => Object.assign(st, o), draw: () => draw(clock), present, reset };
