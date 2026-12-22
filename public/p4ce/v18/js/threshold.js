// PR6 / Institute: the threshold (A01 to A06). The visitor arrives in a white void with almost nothing to go on:
// no label, no line, no slots. Typing anywhere writes the invitation code; only after a while of nothing does a
// single cue appear (a faint shadow on the floor and a slow caret). The code is checked by the invitation service.
// Then the room dims, a white door arrives (poured, assembled or crystallised), the visitor's insignia is drawn in the air, forged, heated
// and struck into the door. Light comes through the brand, the door swings open, and on the white beyond it the
// application asks five short questions and a password. The door ritual and the Keeper of the old alley are gone;
// the invitation's state still moves through the same steps (store.chooseDoor, store.keeperAnswer) so the rest of
// the service is unchanged.
// the ?v= changes whenever these change together with this file, so a browser never pairs a kept copy of one with a new
// copy of the other
import { FS, VS, sdfOf, N, sparksAt, maskOf } from './threshold-gl.js?v=2';
import * as SND from './threshold-sound.js';
import { INSIGNIA, glyph } from './insignia.js';
import { pose, BOX } from './insignia-motion.js?v=2';
import { store } from './store.js';
import { $, $$, esc } from './ui.js';

export const resume = (inv) => {
  if (!inv) return '#/';
  return { issued: '#/', validated: '#/', door: '#/apply', keeper: '#/apply', applied: '#/status', approved: '#/offer' }[inv.state] || '#/';
};
const norm = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
const fmt = (s) => (s.length > 4 ? s.slice(0, 4) + ' ' + s.slice(4) : s);
const lerp = (a, b, k) => a + (b - a) * k;
const io = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
// how the door arrives: 1 poured, 2 assembled, 3 crystallised. Any of them, by chance, but not the one this browser saw
// last. ?door= or window.PR6_DOOR asks for one by number
const anyDoor = () => {
  let last = 0; try { last = +localStorage.getItem('pr6.door') || 0; } catch { /* storage off: plain chance */ }
  const left = [1, 2, 3].filter((n) => n !== last), n = left[Math.floor(Math.random() * left.length)];
  try { localStorage.setItem('pr6.door', n); } catch { /* as above */ }
  return n;
};
const SET = -0.0495;                 // how far the iron is driven in: just into the face
const IRON = [28, 34, 37];           // cooled iron as the picture draws it, so the hand-over does not show
const out3 = (k) => 1 - Math.pow(1 - k, 3);
const RM = matchMedia('(prefers-reduced-motion: reduce)');

// ------------------------------------------------------------------------------------------------ the picture
const U = ['uRes', 'uC', 'uT', 'uLight', 'uSdf', 'uCam', 'uF', 'uYaw', 'uDim', 'uScan', 'uArr', 'uGhost', 'uIron', 'uLift', 'uHeat', 'uSet', 'uMove', 'uMask', 'uBrand', 'uBurn', 'uSmoke', 'uFlash', 'uWave', 'uEmber', 'uLeak', 'uOpenA', 'uIronA', 'uRays', 'uSpk', 'uSpkT'];
const fresh = () => ({ yaw: 0, dim: 0, scan: 0, arr: 1, ghost: 0, key: 0, iron: 0, lift: 0.9, heat: 0, brand: 0, set: 0, move: 0, burn: 0, smoke: 0, flash: 0, wave: 0, ember: -1, leak: 0, open: 0, ironA: 0, rays: 0, light: 0, shake: 0, cam: [0, 0.05, -4.7] });
function createPicture(host) {
  const cv = document.createElement('canvas'); cv.className = 'thr-gl'; cv.setAttribute('aria-hidden', 'true'); host.prepend(cv);
  const gl = cv.getContext('webgl2', { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
  if (!gl) { cv.remove(); return null; }
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; for (const n of U) u[n] = gl.getUniformLocation(p, n);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, N, N, 0, gl.RED, gl.FLOAT, new Float32Array(N * N).fill(50));
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const seg = new Float32Array(56 * 4), spk = new Float32Array(56 * 2);
  const mask = maskOf(gl, BOX); mask.draw([]);
  let W = 0, H = 0, dpr = 1, q = 1, slow = 0;
  const resize = () => { W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2) * q; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); };
  resize();
  return {
    resize, pose: (paths) => mask.draw(paths),
    sign(id) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, N, N, 0, gl.RED, gl.FLOAT, sdfOf(id)); },
    // full Retina sharpness; only a device that keeps missing frames gives up a little resolution, never below 0.7
    pace(dt) { if (dt > 1 / 40) slow++; else slow = Math.max(0, slow - 1); if (slow > 24 && q > 0.72) { q = Math.max(0.7, q * 0.9); slow = 0; resize(); } },
    fresh() { slow = 0; if (q < 1) { q = 1; resize(); } },          // the arrival is the heaviest part: what follows gets its sharpness back
    draw(t, s) {
      gl.viewport(0, 0, cv.width, cv.height); gl.useProgram(p);
      gl.uniform2f(u.uRes, cv.width, cv.height); gl.uniform2f(u.uC, cv.width / 2, cv.height / 2); gl.uniform1f(u.uT, t);
      gl.uniform1i(u.uSdf, 0); gl.uniform1i(u.uMask, 1); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      const k = s.shake, c = s.cam;
      gl.uniform3f(u.uCam, c[0] + Math.sin(t * 83) * 0.02 * k, c[1] + Math.cos(t * 71) * 0.02 * k, c[2]);
      gl.uniform1f(u.uF, 0.95 * Math.min(W * 1.25, H) * dpr);
      for (const [n, v] of [['uLight', s.light], ['uYaw', s.yaw], ['uDim', s.dim], ['uScan', s.scan], ['uArr', s.arr], ['uGhost', s.ghost], ['uIron', s.iron], ['uLift', s.lift], ['uHeat', s.heat], ['uSet', s.set], ['uMove', s.move], ['uBrand', s.brand], ['uBurn', s.burn], ['uSmoke', s.smoke], ['uFlash', s.flash], ['uWave', s.wave], ['uEmber', s.ember], ['uLeak', s.leak], ['uOpenA', s.open], ['uIronA', s.ironA], ['uRays', s.rays]]) gl.uniform1f(u[n], v);
      if (s.ember >= 0 && s.ember < 2.2) { sparksAt(s.ember, c, s.yaw, 0.95 * Math.min(W * 1.25, H) * dpr, cv.width, cv.height, seg, spk); gl.uniform4fv(u.uSpk, seg); gl.uniform2fv(u.uSpkT, spk); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    gone() { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); cv.remove(); },
  };
}

// ------------------------------------------------------------------------------------------------ the threshold
export async function entry(app) {
  const ok = app.live(), inv0 = store.invitation();
  if (inv0 && !['issued', 'validated'].includes(inv0.state)) { app.go(resume(inv0)); return null; }
  await app.scene({ layout: 'off', theme: 'inside' }); if (!ok()) return null;
  app.view.innerHTML = '<h1 class="sr">PR6. Enter the code from your invitation.</h1>';
  const host = document.createElement('div'); host.id = 'thr';
  host.innerHTML = `
    <form class="thr-field" id="thr-f" novalidate autocomplete="off">
      <i class="thr-bone" aria-hidden="true"></i>
      <label class="sr" for="thr-code">Invitation code, eight characters</label>
      <input id="thr-code" type="text" maxlength="9" autocapitalize="characters" autocorrect="off" spellcheck="false" inputmode="text" aria-describedby="thr-msg">
      <i class="thr-hair" aria-hidden="true"></i>
      <p class="thr-msg" id="thr-msg" role="status"></p>
      <div class="thr-auth" id="thr-auth" hidden>
        <label class="sr" for="thr-em">Email you applied with</label><input id="thr-em" type="email" autocomplete="email" placeholder="Email you applied with">
        <label class="sr" for="thr-pw">Password</label><input id="thr-pw" type="password" autocomplete="current-password" placeholder="Password">
        <button class="thr-go" type="submit">Continue</button>
      </div>
    </form>
    <div class="thr-who" id="thr-who" aria-live="polite"><p class="nm"></p><p class="mn"></p></div>
    <section class="thr-app" id="thr-app" aria-live="polite"></section>
    <div class="thr-carry" id="thr-carry" aria-hidden="true"></div>
    <button class="thr-skip" type="button" id="thr-skip">Skip</button>
    <div class="thr-foot"><a href="#/sign-in">Member sign-in</a><button type="button" id="thr-snd" aria-pressed="true">Sound on</button></div>`;
  document.body.appendChild(host); document.body.classList.add('thr-on');
  let G = null;
  try { G = createPicture(host); } catch (e) { console.warn(e); G = null; }
  const s = fresh();
  const narrow = () => innerWidth < innerHeight;
  const place = () => { s.cam[2] = narrow() ? -3.5 : -4.7; };
  place();
  const code = $('#thr-code', host), form = $('#thr-f', host), msg = $('#thr-msg', host), auth = $('#thr-auth', host), skipB = $('#thr-skip', host);
  const sndB = $('#thr-snd', host);
  sndB.addEventListener('click', () => { SND.wake(); SND.setOn(!SND.isOn()); sndB.setAttribute('aria-pressed', SND.isOn()); sndB.textContent = SND.isOn() ? 'Sound on' : 'Sound off'; });

  // ---- clock and tweens (our own, so the sequence keeps its timing whatever the rest of the site does)
  let clock = 0, phase = 'void', idle = 0, dead = false, skipping = false;
  const tweens = new Set();
  const tween = (sec, fn, e = io) => new Promise((res) => { if (skipping) { fn(1); res(); return; } tweens.add({ t0: clock, sec, fn, e, res }); });
  const to = (props, sec, e = io) => { const from = {}; for (const k in props) from[k] = s[k]; return tween(sec, (k) => { for (const n in props) s[n] = lerp(from[n], props[n], k); }, e); };
  const wait = (sec) => tween(sec, () => {}, (k) => k);
  const alive = () => !dead && ok();

  // ---- the code
  let tries = 0, holdUntil = 0, pending = null, last = 0;
  addEventListener('keydown', onKey);
  function onKey(e) {
    if (phase !== 'void' || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.activeElement !== code && !auth.contains(document.activeElement) && /^[a-z0-9]$/i.test(e.key)) code.focus();
  }
  host.addEventListener('click', (e) => { if (phase === 'void' && !pending && !e.target.closest('button, a, input, .thr-app')) code.focus(); });
  code.addEventListener('input', () => {
    idle = 0;
    const c = norm(code.value).slice(0, 8); code.value = fmt(c); form.classList.remove('bad'); msg.textContent = '';
    SND.wake(); if (c.length > last) SND.plip(c.length); else if (c.length < last) SND.unplip();
    last = c.length; s.key = c.length / 8;
    if (c.length === 8 && !pending) present(c);
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (pending) return signInPending();
    const c = norm(code.value); if (c.length === 8) present(c); else bad('Eight characters.');
  });
  const bad = (t) => { form.classList.remove('bad'); void form.offsetWidth; form.classList.add('bad'); msg.textContent = t; };
  async function present(c) {
    if (Date.now() < holdUntil) return bad('Too many attempts. Wait a moment.');
    code.readOnly = true;
    const r = await store.validate(c);
    if (!alive()) return;
    code.readOnly = false;
    if (!r.ok && r.reason === 'server') return bad(r.message || 'The invitation service did not answer. Try again.');
    if (!r.ok) {
      if (r.reason === 'unknown' && ++tries >= 5) { tries = 0; holdUntil = Date.now() + 30000; }
      return bad({ unknown: 'Not recognised.', revoked: 'This invitation has been withdrawn.', used: 'This invitation has been used. Members sign in below.' }[r.reason] || 'Not recognised.');
    }
    tries = 0;
    if (r.needsAuth) {
      pending = r.code; code.readOnly = true; auth.hidden = false; form.classList.add('typed', 'authing');
      msg.textContent = 'This invitation already has an application. Sign in to it.'; $('#thr-em', host).focus(); return;
    }
    const inv = store.invitation();
    if (!['issued', 'validated'].includes(inv.state)) return app.go(resume(inv));
    run(inv);
  }
  async function signInPending() {
    const r = await store.openApplication(pending, $('#thr-em', host).value, $('#thr-pw', host).value);
    if (!alive()) return;
    if (!r.ok) return bad(r.message && !/invalid login/i.test(r.message) ? r.message : 'That email and password do not match the application on this invitation.');
    if (r.member) return app.go('#/atrium');
    app.go(resume(r.inv));
  }

  // ---- the insignia that comes with you: black iron lifts off the door, is ink by the time the room is white, and
  // settles as the seal at the head of the application
  const carry = $('#thr-carry', host);
  let cr = null;
  const paintCarry = (r, glow, inkK, o) => {
    const c = (a, b) => Math.round(lerp(a, b, inkK));
    carry.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.w}px;opacity:${o};color:rgb(${c(IRON[0], 23)},${c(IRON[1], 28)},${c(IRON[2], 31)});`
      + (glow > 0.01 ? `filter:drop-shadow(0 0 ${(glow * 3).toFixed(1)}px rgba(255,250,240,${glow.toFixed(2)})) drop-shadow(0 0 ${(glow * 18).toFixed(1)}px rgba(255,240,215,${(glow * 0.9).toFixed(2)}))` : '');
  };
  // where the brand sits on screen, with the camera as it is (the door's face, the sign's centre and size)
  const brandRect = () => {
    const F = 0.95 * Math.min(innerWidth * 1.25, innerHeight), cx = 0 - s.cam[0], cy = 0.2 - s.cam[1], cz = -0.044 - s.cam[2], w = 2 * 0.34 * F / cz;
    return { x: innerWidth / 2 + F * cx / cz - w / 2, y: innerHeight / 2 - F * cy / cz - w / 2, w };
  };
  const smooth = (a, b, k) => { const x = Math.min(1, Math.max(0, (k - a) / (b - a))); return x * x * (3 - 2 * x); };
  function land(seal) {
    if (!cr || !seal) return;
    const from = cr; cr = null;
    seal.style.visibility = 'hidden';
    const r = seal.getBoundingClientRect(), to = { x: r.left, y: r.top, w: r.width };
    const e4 = (k) => 1 - Math.pow(1 - k, 4);
    tween(1.25, (k) => {
      // it travels on a slight curve, as if set down by hand
      const b = Math.sin(k * Math.PI) * 0.06 * innerHeight;
      paintCarry({ x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k) - b, w: lerp(from.w, to.w, k) }, 0, 1, 1);
      if (k >= 1) { seal.style.visibility = ''; carry.style.opacity = 0; }
    }, e4);
  }

  // ---- the sequence
  const who = $('#thr-who', host);
  const showWho = async (sym, sec) => {
    $('.nm', who).textContent = INSIGNIA[sym].name; $('.mn', who).textContent = INSIGNIA[sym].meaning;
    who.classList.add('on'); app.announce(`${INSIGNIA[sym].name}. ${INSIGNIA[sym].meaning}`); await wait(sec); who.classList.remove('on');
  };
  // the invitation moves through the steps the service expects: the door is the visitor's own, and the Keeper's
  // question is no longer asked
  const admit = () => { if (store.lock()) store.clearLock(); const inv = store.invitation(); if (inv.state === 'validated') store.chooseDoor(inv.side); store.keeperAnswer(null); };
  async function run(inv) {
    const alive = () => !dead && ok() && phase === 'run';                              // Skip ends it here, wherever it had got to
    phase = 'run'; code.blur(); form.classList.add('gone');
    const sym = inv.symbol;
    s.arr = +(window.PR6_DOOR || new URLSearchParams(location.search).get('door')) || anyDoor();
    if (G) G.sign(sym);
    skipB.classList.add('on');
    if (!G || RM.matches) { admit(); s.dim = 0; s.scan = 1; s.brand = 1; s.open = 1.45; s.light = 1; return application(inv); }
    // the lights go down; a white door arrives; the camera comes round to face it
    SND.hum(3.2); SND.scan(2.8);
    to({ dim: 1 }, 1.4, out3); to({ ghost: 0 }, 0.6);
    s.yaw = 0.55; to({ yaw: 0.1 }, 5.2, io);
    await wait(0.5); if (!alive()) return;
    await to({ scan: 1 }, 3.6, (k) => k); if (!alive()) return;
    G.fresh();
    // the insignia is drawn in the air by a spark, a hairline first, then forged iron along it
    const z0 = s.cam[2];
    tween(4.4, (k) => { s.cam = [0, lerp(0.05, 0.15, k), lerp(z0, z0 * 0.86, k)]; }, io);
    to({ yaw: 0 }, 3.4, io);
    s.ironA = 1; s.lift = 0.95; to({ lift: 0.55 }, 3.2, io);
    await to({ iron: 1 }, 2.2, io); if (!alive()) return;
    // it heats
    SND.heat(1.4);
    await to({ heat: 1 }, 1.2, (k) => k * k); if (!alive()) return;
    await wait(0.3); if (!alive()) return;
    // and strikes
    await to({ lift: SET }, 0.2, (k) => k * k * k); if (!alive()) return;
    SND.brand(); admit();
    Object.assign(s, { brand: 1, set: 1, ironA: 0, burn: 1, shake: 1, flash: 0.75, ember: 0 });
    to({ flash: 0 }, 0.6, out3); to({ wave: 1 }, 1.6, out3); to({ smoke: 1 }, 0.4, out3);
    await wait(0.45); if (!alive()) return;
    // the insignia does not go away again: it has been driven into the door, flush with it, and it cools there
    // from white through orange to black iron while its name is read
    to({ heat: 0 }, 2.8, (k) => 1 - Math.pow(1 - k, 1.6));
    to({ burn: 0 }, 3.0, (k) => 1 - Math.pow(1 - k, 2)); to({ smoke: 0 }, 3.6, io);
    await wait(0.8); if (!alive()) return;
    // and it moves, still hot, in the way its meaning asks (insignia-motion.js), while that meaning is read
    G.pose(pose(sym, 1, 0)); to({ move: 1 }, 0.15);
    const moving = tween(4.2, (k) => { if (phase === 'run') G.pose(pose(sym, 1, k)); }, (k) => k);
    await showWho(sym, 2.4); if (!alive()) return;
    // light comes round the edges of the door and of the insignia, which stands black against it. As the latch gives, the
    // insignia comes free: it stays with you, facing you, while the door swings away with its lit print
    SND.chime();
    const r0 = brandRect(); cr = r0; carry.innerHTML = glyph(sym); const svg = carry.firstElementChild; svg.style.overflow = 'visible';
    await Promise.all([to({ leak: 1 }, 1.4, io), moving]); if (!alive()) return;
    to({ move: 0 }, 0.15);
    await tween(0.35, (k) => paintCarry(r0, 0.5 * k, 0, k), (k) => k); if (!alive()) return;
    s.set = 0;
    await to({ open: 0.05 }, 0.32, out3); if (!alive()) return;                       // the latch gives; a breath; then it swings
    const c1 = [...s.cam];
    SND.air(3.4);
    to({ open: 1.45 }, 2.6, io); to({ rays: 1 }, 2.0, io);
    // it comes a little towards you as the light takes the room, never out of sight
    const mid = { x: innerWidth / 2, y: innerHeight * 0.46 };
    tween(3.8, (k) => {
      const g = 1 + 0.32 * io(k), w = r0.w * g, cx = lerp(r0.x + r0.w / 2, mid.x, io(k) * 0.6), cy = lerp(r0.y + r0.w / 2, mid.y, io(k) * 0.6);
      const ink = smooth(0, 0.35, k);
      cr = { x: cx - w / 2, y: cy - w / 2, w };
      paintCarry(cr, 0.5 * (1 - s.light), ink, 1);
      svg.innerHTML = pose(sym, 2, Math.min(1, k * 1.12)).map((d) => `<path fill-rule="evenodd" d="${d}"/>`).join('');       // once more, as it comes free; still again before it lands
    }, (k) => k);
    await wait(1.1); if (!alive()) return;
    tween(2.5, (k) => { s.cam = [c1[0], lerp(c1[1], 0, k), lerp(c1[2], 0.5, k * k * k)]; }, (k) => k);
    // the white takes the room before the camera reaches the frame, so you go through light, not through the jamb
    await wait(1.25); if (!alive()) return;
    await to({ light: 1 }, 1.2, (k) => k * k * (3 - 2 * k)); if (!alive()) return;
    application(inv);
  }
  skipB.addEventListener('click', async () => {
    if (phase !== 'run') return; skipping = true;
    for (const tw of [...tweens]) { tw.fn(1); tweens.delete(tw); tw.res(); }
    const inv = store.invitation(); admit(); Object.assign(s, { light: 1, ironA: 0, set: 0, move: 0, flash: 0, smoke: 0, ember: -1 });
    who.classList.remove('on'); cr = null; carry.style.opacity = 0; application(inv);
  });

  // ---- the application, on the white beyond the door
  let done = false;
  function application(inv) {
    if (done) return; done = true; phase = 'app'; skipping = false; skipB.classList.remove('on');
    const seal = applicationForm(app, $('#thr-app', host), inv, alive);
    if (cr) land(seal); else carry.style.opacity = 0;
  }

  // ---- the frame
  let lastT = null, frozen = false, rested = false;
  // review hook (?thrtest): freeze the clock and step it, for repeatable screenshots
  if (/[?&]thrtest\b/.test(location.search)) window.PR6THR = { s, freeze: () => { frozen = true; }, step: (sec) => { for (let k = 0; k < Math.round(sec * 30); k++) advance(1 / 30); } };
  const ro = () => { if (G) { G.resize(); place(); } };
  addEventListener('resize', ro);
  return {
    title: 'Invitation', noFocus: true,
    tick: (t) => {
      if (lastT === null) lastT = t;
      const d = Math.min(0.1, t - lastT); lastT = t;
      if (!frozen) advance(d);
      const rest = phase === 'app' && s.light >= 1;                                    // on the white page the picture rests
      if (G && !(rest && rested)) { G.pace(frozen ? 0 : d); G.draw(clock, s); rested = rest; }
    },
    leave: () => { dead = true; removeEventListener('keydown', onKey); removeEventListener('resize', ro); if (G) G.gone(); host.remove(); document.body.classList.remove('thr-on'); },
  };
  function advance(d) {
      clock += d; idle += d;
      for (const tw of [...tweens]) { const k = Math.min(1, (clock - tw.t0) / tw.sec); tw.fn(tw.e(k)); if (k >= 1) { tweens.delete(tw); tw.res(); } }
      // the cue: only after a while of nothing, and only while nothing is typed
      const empty = !norm(code.value).length, bone = phase === 'void' && empty && !pending && idle > (matchMedia('(pointer: coarse)').matches ? 3.5 : 6);
      form.classList.toggle('bone', bone); form.classList.toggle('typed', !empty);
      if (phase === 'void') { const want = Math.max(s.key * 0.55, bone ? 0.12 + 0.08 * Math.sin(clock * 2.2) : 0); s.ghost += (want - s.ghost) * (1 - Math.pow(0.02, d)); }
      s.shake *= Math.pow(0.002, d); if (s.ember >= 0) s.ember += d;
  }
}

// ------------------------------------------------------------------------------------------------ the application
// One question at a time, five of them, then a password. Department, role, website, a reference and the rest are
// asked only if the reviewer needs them; the institution is guessed from the email's domain; one statement stands
// for the eligibility and consent boxes.
const KNOWN = { 'utoronto.ca': 'University of Toronto', 'mcgill.ca': 'McGill University', 'ubc.ca': 'University of British Columbia', 'uwaterloo.ca': 'University of Waterloo', 'mcmaster.ca': 'McMaster University', 'queensu.ca': "Queen's University", 'ualberta.ca': 'University of Alberta', 'ucalgary.ca': 'University of Calgary', 'uottawa.ca': 'University of Ottawa', 'umontreal.ca': 'Université de Montréal', 'yorku.ca': 'York University', 'torontomu.ca': 'Toronto Metropolitan University', 'uwo.ca': 'Western University', 'uhn.ca': 'University Health Network', 'sickkids.ca': 'The Hospital for Sick Children', 'sunnybrook.ca': 'Sunnybrook Health Sciences Centre', 'nrc-cnrc.gc.ca': 'National Research Council Canada', 'dal.ca': 'Dalhousie University', 'usask.ca': 'University of Saskatchewan', 'umanitoba.ca': 'University of Manitoba', 'sfu.ca': 'Simon Fraser University', 'uvic.ca': 'University of Victoria', 'concordia.ca': 'Concordia University', 'ulaval.ca': 'Université Laval', 'carleton.ca': 'Carleton University', 'uoguelph.ca': 'University of Guelph', 'unb.ca': 'University of New Brunswick', 'mun.ca': 'Memorial University of Newfoundland', 'mail.mcgill.ca': 'McGill University' };
// TESTING (Dec 21, lu): personal addresses are accepted for now. Set back to false to require a work address again.
const ALLOW_PERSONAL = true;
// TESTING (Dec 22, lu): the institution question is left out for now; the email's domain stands in for it. Set back
// to true to ask it again.
const ASK_INSTITUTION = false;
const FREEMAIL = /@(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|proton|protonmail|pm|gmx|mail|zoho|fastmail|hey|duck)\.[a-z.]+$/i;
const SETTINGS = ['In vitro assays', 'Analytical method work', 'Cell culture', 'Formulation or stability', 'Something else'];
function applicationForm(app, box, inv, alive) {
  const a = { name: '', email: '', inst: '', setting: '', use: '', password: '', agree: false };
  const steps = ['name', 'email', ...(ASK_INSTITUTION ? ['inst'] : []), 'use', 'password', 'agree'];
  const fromDomain = () => { const dom = (a.email.split('@')[1] || '').toLowerCase(); return KNOWN[dom] || KNOWN[dom.split('.').slice(-2).join('.')] || dom; };
  let i = 0, sending = false;
  // the seal stays put from question to question; a hairline closes round it as the application is completed
  box.innerHTML = `<div class="thr-head"><div class="sealbox">${glyph(inv.symbol, 'seal')}<svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle class="bg" cx="50" cy="50" r="48"/><circle class="fg" cx="50" cy="50" r="48" pathLength="1"/></svg></div><p class="step"></p></div><div class="thr-body"></div>`;
  const sealbox = $('.sealbox', box), ring = $('.ring .fg', box), stepT = $('.step', box), slot = $('.thr-body', box);
  const progress = (f) => { ring.style.strokeDashoffset = String(1 - f); };
  progress(0);
  const paint = () => {
    const st = steps[i];
    stepT.textContent = `${i + 1} / ${steps.length}`;
    requestAnimationFrame(() => progress(i / steps.length));
    const back = i ? '<button type="button" class="bk" id="ta-bk">Back</button>' : '';
    let body = '';
    if (st === 'name') body = `<h2>Your name.</h2><label class="sr" for="ta-v">Full name</label><input id="ta-v" type="text" autocomplete="name" value="${esc(a.name)}">`;
    if (st === 'email') body = `<h2>Your work email.</h2><label class="sr" for="ta-v">Work email</label><input id="ta-v" type="email" autocomplete="email" value="${esc(a.email)}"><p class="note">The address at your institution. It is how we confirm where you work, and where we write to you.</p>`;
    if (st === 'inst') {
      const dom = (a.email.split('@')[1] || '').toLowerCase(), guess = KNOWN[dom] || KNOWN[dom.split('.').slice(-2).join('.')] || '';
      if (!a.inst && guess) a.inst = guess;
      body = `<h2>Your institution.</h2><label class="sr" for="ta-v">Institution or laboratory</label><input id="ta-v" type="text" autocomplete="organization" value="${esc(a.inst)}"><p class="note">${guess ? `Filled in from ${esc(dom)}. Change it if it is wrong.` : 'The organisation the materials are for.'}</p>`;
    }
    if (st === 'use') body = `<h2>What is the research?</h2><div class="chips" role="group" aria-label="Setting">${SETTINGS.map((x) => `<button type="button" class="chip" aria-pressed="${a.setting === x}">${x}</button>`).join('')}</div><label class="sr" for="ta-v">The work, in a sentence</label><input id="ta-v" type="text" placeholder="The work, in a sentence" value="${esc(a.use)}">`;
    if (st === 'password') body = `<h2>A password.</h2><label class="sr" for="ta-v">Choose a password</label><input id="ta-v" type="password" autocomplete="new-password" minlength="10" value="${esc(a.password)}"><p class="note">At least 10 characters. You will use it with your email to come back to this application.</p>`;
    if (st === 'agree') body = `<h2>One statement, then it is sent.</h2><label class="check"><input type="checkbox" id="ta-v" ${a.agree ? 'checked' : ''}><span>I am of age and can order for ${esc(a.inst || 'this institution')}, in Canada. The materials are for laboratory research only: not for use in people or animals, and not for resale. I agree to the application terms and the privacy notice.</span></label>
      <details class="more"><summary>Privacy notice</summary><p class="note">We use your name, work email and institution to verify this application and to write to you about it. We may contact the institution to confirm them. You can ask to see, correct or delete what we hold at any time through Support.</p></details>
      <p class="note">A person verifies every application. Department, role and a reference are asked only if the reviewer needs them.</p>`;
    slot.innerHTML = `<form id="ta-f" novalidate>${body}<p class="err" id="ta-er" role="alert"></p><div class="row"><button class="go" type="submit" id="ta-go">${st === 'agree' ? 'Submit application' : 'Continue'}</button>${back}</div></form>`;
    box.classList.add('on');
    const v = $('#ta-v', box); if (v && v.type !== 'checkbox') v.focus({ preventScroll: true });
    $$('.chip', box).forEach((b) => b.addEventListener('click', () => { a.setting = b.textContent; $$('.chip', box).forEach((x) => x.setAttribute('aria-pressed', x === b)); v.focus(); }));
    const bk = $('#ta-bk', box); if (bk) bk.addEventListener('click', () => { i--; paint(); });
    $('#ta-f', box).addEventListener('submit', async (e) => {
      e.preventDefault(); const er = $('#ta-er', box), val = v.type === 'checkbox' ? v.checked : v.type === 'password' ? v.value : v.value.trim();
      er.textContent = '';
      if (st === 'name') { if (val.length < 2) return (er.textContent = 'Your full name, please.'); a.name = val; }
      if (st === 'email') { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val)) return (er.textContent = 'An address we can write to.'); if (!ALLOW_PERSONAL && FREEMAIL.test(val)) return (er.textContent = 'An address at your institution, not a personal one.'); if (val !== a.email) a.inst = ''; a.email = val; if (!ASK_INSTITUTION) a.inst = fromDomain(); }
      if (st === 'inst') { if (val.length < 2) return (er.textContent = 'The institution or laboratory.'); a.inst = val; }
      if (st === 'use') { if (!a.setting) return (er.textContent = 'Choose the closest setting.'); if ((a.setting + '. ' + val).length < 40 || val.length < 12) return (er.textContent = 'A few more words about the work.'); a.use = val; }
      if (st === 'password') { if (val.length < 10) return (er.textContent = 'At least 10 characters.'); if (/^\d[\d\s]*$/.test(val)) return (er.textContent = 'Digits alone are too easy to guess.'); a.password = val; }
      if (st === 'agree') { if (!val) return (er.textContent = 'The statement needs to be true to apply.'); a.agree = true; return send(er); }
      i++; paint();
    });
  };
  const send = async (er) => {
    if (sending) return; sending = true;
    const go = $('#ta-go', box); go.disabled = true; go.textContent = 'Sending';
    const r = await store.apply({
      name: a.name, email: a.email, password: a.password, passkey: false, interests: '',
      consents: { terms: true, ruo: true, compass: false, at: Date.now() },
      inst: { name: a.inst, type: '', dept: '', role: '', site: '', ref: '', use: `${a.setting}. ${a.use}` },
    });
    sending = false;
    if (!alive()) return;
    if (!r.ok) { go.disabled = false; go.textContent = 'Submit application'; er.textContent = r.message || 'The application could not be sent. Try again.'; return; }
    // the ring closes and the seal is pressed once, then on to the status page
    progress(1); sealbox.classList.add('sealed');
    await new Promise((r) => setTimeout(r, 1100));
    if (!alive()) return;
    app.proto(); app.go('#/status');
  };
  paint();
  return $('.seal', box);
}

/** '#/apply': an invitation that has already passed the door (a returning visitor) goes straight to the questions. */
export async function apply(app) {
  const inv = store.invitation(), ok = app.live();
  if (!['door', 'keeper'].includes(inv.state)) { app.go(resume(inv)); return null; }
  await app.scene({ layout: 'off', theme: 'inside' }); if (!ok()) return null;
  if (inv.state === 'door') store.keeperAnswer(null);
  app.view.innerHTML = '<h1 class="sr">Application</h1>';
  const host = document.createElement('div'); host.id = 'thr'; host.className = 'white';
  host.innerHTML = '<section class="thr-app" id="thr-app" aria-live="polite"></section><div class="thr-foot"><a href="#/support">Help</a></div>';
  document.body.appendChild(host); document.body.classList.add('thr-on');
  let dead = false;
  applicationForm(app, $('#thr-app', host), inv, () => !dead && ok());
  return { title: 'Application', noFocus: true, leave: () => { dead = true; host.remove(); document.body.classList.remove('thr-on'); } };
}
