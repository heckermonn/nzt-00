// PR6 / Institute: the white space. Every page outside the Institute (sign-in, the application's status, the offer,
// support for visitors) stands here instead of the old alley: a pale, endless room with no walls, a floor you only
// know by its reflections, sheets of frosted glass hanging and turning slowly in the air, motes, and far off the
// visitor's own door, its brand lit from behind. One fragment shader, drawn small and calm behind the page.
import { sdfOf, N } from './threshold-gl.js';

const VS = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uT, uHasSign, uIn; uniform vec2 uPar; uniform sampler2D uSdf;
out vec4 o;
const vec3 CHALK = vec3(.949, .953, .937), MIST = vec3(.792, .835, .855), STEEL = vec3(.443, .545, .604), SKY = vec3(.647, .78, .859), INK = vec3(.09, .11, .122);
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * n2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }
float sig(vec2 q) { float d = texture(uSdf, vec2(q.x, -q.y) * .5 + .5).r / 50.; return d + length(max(abs(q) - 1., 0.)); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
// the room before anything stands in it: white above, a floor below that only shows what is above it, faintly
vec3 sky(vec3 rd) {
  float h = rd.y;
  vec3 c = mix(mix(MIST * 1.02, CHALK, smoothstep(-.02, .35, h)), vec3(.985), smoothstep(.35, 1., h));
  c += .05 * SKY * exp(-abs(h) * 40.);                                            // a cool line where the floor meets nothing
  return c;
}
// the door, far off: white, its brand cut through and lit from behind; or, with no insignia yet, an empty frame of light
vec4 door(vec3 ro, vec3 rd) {
  vec3 c0 = vec3(0., 0., 11.); float t = (c0.z - ro.z) / rd.z; if (t < 0.) return vec4(0.);
  vec3 p = ro + rd * t; vec2 q = p.xy - vec2(0., 1.1);
  vec2 b = abs(q) - vec2(.5, 1.1);
  float inside = step(max(b.x, b.y), 0.), glow = exp(-max(max(b.x, b.y), 0.) * 9.);
  vec3 col = vec3(1.); float a = 0.;
  if (uHasSign > .5) {
    float d = sig((q - vec2(0., .2)) / .34);
    float cut = smoothstep(.02, -.02, d) * inside;
    col = mix(vec3(.93, .94, .94), vec3(1.15, 1.12, 1.05), cut);
    a = inside * .9 + glow * .5 * (1. - inside);
    col = mix(col, vec3(1.1), (1. - inside));
  } else { col = vec3(1.12, 1.1, 1.05); a = inside * .85 + glow * .5 * (1. - inside); }
  return vec4(col, a);
}
void main() {
  vec2 fc = gl_FragCoord.xy, uv = fc / uRes;
  float F = .95 * min(uRes.x, uRes.y);
  vec3 ro = vec3(sin(uT * .05) * .35 + uPar.x * .25, 1.35 + uPar.y * .12, -6. + sin(uT * .04) * .4);
  vec3 rd = normalize(vec3((fc - uRes * vec2(.5, .56)) / F, 1.));
  rd.xz = rot(sin(uT * .03) * .06) * rd.xz;
  vec3 col = sky(rd);
  // the floor: a soft mirror, so the door and the light stand on it
  float tf = -ro.y / rd.y;
  vec4 dr = door(ro, rd);
  if (rd.y < 0. && tf > 0.) {
    vec3 fp = ro + rd * tf, rr = reflect(rd, vec3(0., 1., 0.));
    vec4 rdr = door(fp, rr);
    vec3 refl = mix(sky(rr), rdr.rgb, rdr.a * .5);
    float caust = pow(fbm(fp.xz * .55 + vec2(uT * .04, -uT * .03)), 3.) * 1.6;      // slow light lying on the floor
    col = mix(MIST * .97, refl, .55) + caust * .05 + (fbm(fp.xz * 2.) - .5) * .02;
    col = mix(col, sky(rd), smoothstep(10., 60., tf));
    col = mix(col, dr.rgb, dr.a * step((11. - ro.z) / rd.z, tf));          // the door stands on the floor
  } else col = mix(col, dr.rgb, dr.a);
  // veils of mist drifting through at different depths, each catching a little cool colour at its edge
  vec2 sp = uv * vec2(uRes.x / uRes.y, 1.);
  for (int k = 0; k < 3; k++) {
    float z = 1. + float(k) * .8, fk = float(k);
    vec2 w = sp * (1.1 + fk * .45) + uPar * .05 * z + vec2(uT * (.012 + fk * .006), fk * 3.1);
    w += .55 * vec2(fbm(w * .8 + uT * .01), fbm(w * .8 + 4.7 - uT * .012));
    float v = fbm(w * 1.3);
    float veil = smoothstep(.48, .78, v) * (.32 - fk * .06);
    float rim = smoothstep(.46, .5, v) * smoothstep(.56, .5, v);
    col = mix(col, vec3(.99, .995, 1.), veil);
    col += mix(SKY, vec3(.85, .8, .95), .5 + .5 * sin(fk * 2. + uT * .05)) * rim * .03;
  }
  // light falling from above in slow, wide shafts
  vec2 dir = normalize(vec2(.35, 1.));
  float sh = fbm(vec2(dot(sp, vec2(dir.y, -dir.x)) * 3.2 + uT * .02, uT * .03));
  col += vec3(1., .995, .98) * smoothstep(.45, .8, sh) * .09 * smoothstep(-.1, .9, uv.y);
  // motes, drifting at three depths
  for (int k = 0; k < 3; k++) {
    float z = 1. + float(k) * 1.2;
    vec2 g = (uv * vec2(uRes.x / uRes.y, 1.) + uPar * .02 * z + vec2(uT * .004 * z, uT * .006)) * (14. + float(k) * 10.);
    vec2 id = floor(g), f = fract(g) - .5; float r = h21(id + float(k) * 13.);
    if (r > .93) { vec2 o2 = vec2(h21(id + 3.), h21(id + 7.)) - .5; float dd = length(f - o2 * .6); col = mix(col, vec3(1.), smoothstep(.06, .0, dd) * .5); col = mix(col, STEEL, smoothstep(.04, .0, dd) * .12); }
  }
  col += (h21(fc + fract(uT)) - .5) * .012;
  o = vec4(mix(CHALK, clamp(col, 0., 1.), uIn), 1.);
}`;

let cv = null, gl = null, P = null, u = {}, tex = null, raf = 0, on = false, fade = 0, sym = null, t0 = performance.now(), claimed = 0, epoch = 0;
const par = [0, 0], parT = [0, 0];
addEventListener('pointermove', (e) => { parT[0] = (e.clientX / innerWidth - 0.5) * 2; parT[1] = -(e.clientY / innerHeight - 0.5) * 2; }, { passive: true });
function init() {
  cv = document.createElement('canvas'); cv.id = 'space'; cv.setAttribute('aria-hidden', 'true'); const vw = document.getElementById('view'); if (vw) vw.before(cv); else document.body.appendChild(cv);
  gl = cv.getContext('webgl2', { antialias: false, preserveDrawingBuffer: /[?&]thrtest\b/.test(location.search) });
  if (!gl) return false;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  P = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS)); gl.bindAttribLocation(P, 0, 'p'); gl.linkProgram(P);
  for (const n of ['uRes', 'uT', 'uHasSign', 'uIn', 'uPar', 'uSdf']) u[n] = gl.getUniformLocation(P, n);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, N, N, 0, gl.RED, gl.FLOAT, new Float32Array(N * N).fill(50));
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return true;
}
let q = 1, last = 0, slow = 0, frozen = false, clock = 0;
function size() { const d = Math.min(devicePixelRatio || 1, 2) * q; cv.width = Math.round(innerWidth * d); cv.height = Math.round(innerHeight * d); }
function frame(ms) {
  raf = 0;
  const dt = Math.min(0.1, last ? (ms - last) / 1000 : 0.016); last = ms;
  if (!frozen) clock += dt;
  fade += ((on ? 1 : 0) - fade) * (1 - Math.pow(0.02, dt));
  cv.style.opacity = fade.toFixed(3);
  if (!on && fade < 0.01) { cv.style.display = 'none'; last = 0; return; }
  if (dt > 1 / 35) slow++; else slow = Math.max(0, slow - 1);
  if (slow > 30 && q > 0.62) { q = Math.max(0.6, q * 0.88); slow = 0; size(); }
  par[0] += (parT[0] - par[0]) * (1 - Math.pow(0.1, dt)); par[1] += (parT[1] - par[1]) * (1 - Math.pow(0.1, dt));
  if (!document.hidden) {
    gl.viewport(0, 0, cv.width, cv.height); gl.useProgram(P);
    gl.uniform2f(u.uRes, cv.width, cv.height); gl.uniform1f(u.uT, clock); gl.uniform1f(u.uHasSign, sym ? 1 : 0); gl.uniform1f(u.uIn, 1);
    gl.uniform2f(u.uPar, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : par[0], matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : par[1]);
    gl.uniform1i(u.uSdf, 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  raf = requestAnimationFrame(frame);
}
addEventListener('resize', () => { if (cv && gl) size(); });

export const space = {
  /** Called by main.js before each page: a page that wants the space claims it during its own load. */
  begin() { epoch++; },
  /** After the page has loaded: the space leaves unless the page claimed it. */
  end() { if (claimed !== epoch) this.hide(); },
  /** Stand this page in the white space; symbol (an insignia id) puts the visitor's door far off. */
  show(symbol = null) {
    claimed = epoch;
    try { if (!cv && !init()) return; } catch (e) { console.warn(e); return; }
    if (!gl) return;
    if (symbol !== sym) { sym = symbol; gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, N, N, 0, gl.RED, gl.FLOAT, symbol ? sdfOf(symbol) : new Float32Array(N * N).fill(50)); }
    on = true; document.body.classList.add('in-space'); cv.style.display = ''; size();
    if (!raf) raf = requestAnimationFrame(frame);
  },
  hide() { on = false; document.body.classList.remove('in-space'); },
  // review hooks
  freeze() { frozen = true; }, step(s) { clock += s; },
};
if (/[?&]thrtest\b/.test(location.search)) window.PR6SPACE = space;
