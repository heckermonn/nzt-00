// PR6 / Institute: the Formulary's vials and the cabinet's frosted doors (Dec 2026: the cold cabinet).
// Every record stands in its Series' bay on a stepped rack, rows of five, front tier first, the same places Blender used
// for the baked light (formulary.py slot(), dims in the room's manifest). They are real geometry, drawn as two instanced
// meshes (all the solid parts, then all the glass), lit by a small path-traced panorama of what a vial sees. Each carries
// its own record's printed label (one atlas, eight records to a row, in catalogue order).
// The record being read lifts a little and turns a quarter to face the reader; its neighbours dim. The glass doors are frosted with condensation; a
// door clears from the middle out, along the grain of the frost (never as a fade), when its bay is the one in hand.
import * as THREE from 'three';
import { SERIES, ALL } from './catalog.js';
const toneLin = (h) => [1, 3, 5].map((k) => { const c = parseInt(h.slice(k, k + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

const VS = /* glsl */`
attribute float part; attribute vec4 iCell; attribute vec3 iCap; attribute float iFoot, iDim;
varying vec3 vW; varying vec3 vN; varying vec3 vO; varying vec2 vUv; varying float vPart; varying vec4 vCell; varying vec3 vCap; varying float vFoot; varying float vDim;
void main(){
  vUv = uv; vPart = part; vO = position; vCell = iCell; vCap = iCap; vFoot = iFoot; vDim = iDim;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const ENV = /* glsl */`
uniform sampler2D tEnv, tEnvD; uniform float uEnvMax;
// the panorama looks out of the bay (towards +z here) at its centre
vec2 envUv(vec3 d){ return vec2(.5 + atan(-d.x, d.z) / 6.2831853, .5 + asin(clamp(d.y, -1., 1.)) / 3.1415927); }
vec3 env(vec3 d, float lod){ vec3 c = textureLod(tEnv, envUv(d), max(lod, 5. * smoothstep(.8, .98, abs(d.y)))).rgb; return c * c * uEnvMax; }
// the light that falls on a matt surface facing d
vec3 irr(vec3 d){ vec3 c = texture2D(tEnvD, envUv(d)).rgb; return c * c * 8.; }
// What the vials reflect: the photographer's set of blender/vialshot.py, not the dark room in front of the case. A pale
// surround, a tall soft window to the right, a narrow strip to the left, and dark flags beside them that draw the
// outline. b: how blurred (0 polished glass, 1 satin). peak: how bright the lamps are against the surround.
float lamp(float x, float w, float e){ return 1. - smoothstep(max(w - e, 0.), w + e, abs(x)); }
vec3 studio(vec3 d, float b, float peak){
  float az = atan(d.x, d.z), e = .02 + .42 * b;
  float v = mix(.34, .78, smoothstep(-.5, .75, d.y));
  v *= 1. - .62 * (lamp(az - 1.75, .34, .1 + .3 * b) + lamp(az + 1.85, .34, .1 + .3 * b)) * (1. - .4 * b);
  float up = smoothstep(-.42 - e, -.42 + e, d.y) * (1. - smoothstep(.72 - e, .72 + e, d.y));
  v += peak * up * (lamp(az - .72, .2 + .06 * b, e) + .75 * lamp(az + 1.12, .07 + .1 * b, e));
  return vec3(.975, .99, 1.) * v * (irr(vec3(0., .25, .97)) + .06);
}`;

const SOLID_FS = (COMMON) => /* glsl */`
varying vec3 vW; varying vec3 vN; varying vec3 vO; varying vec2 vUv; varying float vPart; varying vec4 vCell; varying vec3 vCap; varying float vFoot; varying float vDim;
uniform sampler2D tLabels; uniform float uHaze, uS;
${COMMON}
${ENV}
void main(){
  vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 v = toCam / dist;
  vec3 n = normalize(vN); bool back = dot(n, v) < 0.; if (back) n = -n;
  vec3 r = reflect(-v, n); float fr = pow(1. - max(dot(n, v), 0.), 5.);
  vec3 E = irr(n);
  vec3 col;
  float ndv = max(dot(n, v), 0.), form = .62 + .38 * ndv;                                       // round things fall off towards their outline
  // where on the part, life size in millimetres: round the axis, and up it
  vec2 mm = vec2(atan(vO.z, vO.x) * length(vO.xz), vO.y) / uS * 1000.;
  float near = clamp(3.5 / dist, 0., 1.);                                                         // fine texture is only drawn where it can be seen
  if (vPart < .5) {
    // the freeze-dried cake: a chalk-white sponge. Open pores, a finer tooth, and light that gets a little way in
    float pore = vnoise(mm * 4.2), tooth = vnoise(mm * 13.), lump = vnoise(mm * .5 + 9.);
    float tex = mix(1., .90 + .07 * pore + .05 * tooth + .06 * (lump - .5), near);
    float top = smoothstep(.55, .9, n.y);                                                         // its top catches the case's light; its side stands in the label's shade
    col = vec3(1.12, 1.125, 1.12) * (E * mix(.6, .78, top) * (.74 + .26 * ndv) + irr(-n) * .06) * tex;
  }
  else if (vPart < 1.5) col = vec3(.085, .092, .10) * E * form + studio(r, .55, 1.2) * (.02 + .10 * fr);          // the stopper: grey butyl, a dull sheen
  else if (vPart < 2.5) {
    // the aluminium seal, spun and satin: the lamps spread round it as broad soft bands, and its edges stay metal
    float ring = mix(1., .94 + .12 * vnoise(vec2(mm.y * 26., 3.)), near);
    vec3 a = studio(normalize(r + vec3(0., .12, 0.)), .5, .75) * .6 + studio(normalize(r - vec3(0., .16, 0.)), .85, .5) * .4;
    float lip = smoothstep(.0427, .0434, vO.y / uS) * mix(.78, 1., smoothstep(.0486, .0478, vO.y / uS));      // the rolled edge below, the fold above
    col = vec3(.93, .945, .96) * (a * 1.12 * ring + E * .10) * mix(.55, 1., lip);
  }
  else if (vPart < 3.5) {
    // the flip-off cap: moulded polypropylene in the Series colour, a soft sheen and a brighter rounded edge
    float tooth = mix(1., .96 + .08 * vnoise(mm * 9.), near);
    col = vCap * E * (.78 + .22 * ndv) * tooth + studio(r, .22, 2.4) * (.035 + .4 * fr);
  }
  else {                                                                                       // the label: print outside, bare paper seen from behind through the glass
    vec3 a = back ? vec3(.8, .81, .79) * .75 : toLin(texture2D(tLabels, vCell.xy + vUv * vCell.zw).rgb) * vec3(1.18, 1.19, 1.17);
    float fibre = mix(1., .975 + .05 * vnoise(vUv * vec2(900., 300.)), near);
    if (!back) { float s = dot(normalize(n.xz + 1e-4), normalize(v.xz)); a *= mix(.42, 1.06, smoothstep(.0, .85, s)); }      // paper round a cylinder: it falls into shade at both sides
    col = a * E * fibre + (back ? vec3(0.) : studio(r, .7, .8) * (.012 + .16 * fr));
  }
  // close to the rack the neighbours and the tier take some of the light
  col *= mix(.8, 1., smoothstep(0., .3, vW.y - vFoot)) * vDim;   // the rest of the bay steps back while one record is read
  col = mix(col, uFogC, uHaze);
  gl_FragColor = vec4(finish(col, dist), 1.);
}`;

const GLASS_VS = /* glsl */`
attribute float part;
varying vec3 vW; varying vec3 vN; varying vec3 vO; varying vec2 vUv; varying float vPart;
void main(){ vUv = uv; vPart = part; vO = position; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;

const GLASS_FS = (COMMON) => /* glsl */`
varying vec3 vW; varying vec3 vN; varying vec3 vO; varying vec2 vUv; varying float vPart;
uniform float uHaze;
${COMMON}
${ENV}
void main(){
  vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 v = toCam / dist;
  vec3 n = normalize(vN); float side = dot(n, v) < 0. ? -1. : 1.; n *= side;
  float ndv = max(dot(n, v), 0.);
  float F = .04 + .96 * pow(1. - ndv, 5.);
  // two surfaces reflect: the outside of the wall, sharp, and the inside a little way behind it, softer
  vec3 rd = reflect(-v, n);
  vec3 R = studio(rd, 0., 15.) + studio(normalize(rd + n * .09), .06, 7.) * .5;
  // the wall itself is clear. Only where it turns edge-on does it bend the light: first a dark line, then, at the very
  // outline, a bright one. The base and the shoulder are thick (vPart) and gather a grey-green of their own.
  float x = 1. - ndv, ink = smoothstep(.46, .78, x) * (1. - smoothstep(.84, .95, x)), rim = smoothstep(.86, .97, x);
  vec3 K = studio(vec3(0., .5, .86), 1., 0.);
  float at = .02 + .74 * ink + .5 * rim + vPart * (.10 + .5 * x);
  vec3 T = K * mix(vec3(1.05), vec3(.10, .125, .14), clamp(ink * 1.1 + vPart * .5, 0., 1.));
  T = mix(T, K * vec3(1.1, 1.15, 1.15), rim * .5);
  if (side < 0.) { at *= .35; F *= .3; }      // the far wall, seen through the near one
  at = clamp(at, 0., 1.);
  // a lamp's reflection is brighter than white, so it must cover what is behind it (the film curve comes before the blend)
  vec3 S = R * F; float a = clamp(max(at * (1. - F) + F, dot(S, vec3(.33)) * 1.15), 0., 1.);
  vec3 col = (T * at * (1. - F) + S) / max(a, 1e-3);
  col = mix(col, uFogC, uHaze);
  gl_FragColor = vec4(finish(col, dist), a);
}`;

const FOOT_VS = /* glsl */`
attribute float iLift; varying vec2 vQ; varying float vL; varying vec3 vW;
void main(){ vQ = uv * 2. - 1.; vL = iLift; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FOOT_FS = (COMMON) => /* glsl */`
varying vec2 vQ; varying float vL; varying vec3 vW; uniform float uHaze;
${COMMON}
${ENV}
void main(){
  float r = length(vQ), k = clamp(vL * 20., 0., 1.);
  float sh = mix(.62, .62, k) * (1. - smoothstep(mix(.55, .4, k), mix(.80, .95, k), r));
  vec3 col = irr(vec3(0., 1., 0.)) * vec3(.60, .615, .62) * (1. - sh);
  col = mix(col, uFogC, uHaze);
  gl_FragColor = vec4(finish(col, length(cameraPosition - vW)), 1. - smoothstep(.68, 1., r));
}`;

// A bay's glass door, frosted with condensation. uFrost 1: white with frost, the rack a soft shape behind it; 0: clear
// glass with a faint reflection. In between the frost is gone from the middle out along its own grain, so a door
// clears like breath leaving a window. The frost drifts very slowly.
const DOOR_VS = /* glsl */`
varying vec3 vW; varying vec2 vUv;
void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const DOOR_FS = (COMMON) => /* glsl */`
varying vec3 vW; varying vec2 vUv;
uniform float uFrost, uVeil, uHaze, uLit; uniform vec2 uSize;
${COMMON}
${ENV}
float dh1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float dvn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(dh1(i), dh1(i + vec2(1, 0)), f.x), mix(dh1(i + vec2(0, 1)), dh1(i + 1.), f.x), f.y); }
float dfbm(vec2 p){ float a = .5, s = 0.; for (int k = 0; k < 5; k++){ s += a * dvn(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
void main(){
  vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 v = toCam / dist;
  vec2 q = vUv * uSize;
  float n = dfbm(q * 2.4 + vec2(uTime * .012, uTime * .02)), nf = dfbm(q * 11. - uTime * .01);
  vec2 e2 = min(vUv, 1. - vUv) * uSize; float edge = 1. - smoothstep(0., .32, min(e2.x, e2.y));
  float low = 1. - smoothstep(0., .55, vUv.y);
  // what clears first: the middle, then out along the grain; the edges and the foot of the door hold on longest
  float d = length((vUv - vec2(.5, .56)) * vec2(uSize.x / uSize.y, 1.));
  float f = 1. - d * 1.5 + (n - .5) * .9 - edge * .55 - low * .35;
  float th = mix(-1.1, 1.25, uFrost);
  float m = (1. - smoothstep(th - .07, th + .07, f)) * uVeil;
  float dens = clamp(.5 + .45 * n + .2 * nf + .35 * edge + .2 * low, 0., 1.);
  // a few beads of water where the frost has gone thin
  vec2 g = q * 34.; vec2 gi = floor(g); float hb = dh1(gi); vec2 gc = gi + .2 + .6 * vec2(dh1(gi + 3.1), dh1(gi + 5.7));
  float bead = (1. - smoothstep(.0, .16 + .12 * hb, length(g - gc))) * step(.86, hb) * smoothstep(.05, .6, m) * (1. - smoothstep(.6, 1., m));
  float F = .04 + .96 * pow(1. - max(v.z, 0.), 5.);
  vec3 R = env(reflect(-v, vec3(0., 0., 1.)), 2.);
  vec3 frost = vec3(.88, .91, .93) * (irr(vec3(0., 0., 1.)) * .32 + uLit * .55);
  float a = m * (.42 + .48 * dens) + bead * .35;
  vec3 col = frost * m * (.42 + .48 * dens) + vec3(.95) * bead * .35 * (irr(vec3(0., .5, .8)) * .4);
  a += F * .5 + .025; col += R * (F * .5 + .025);
  col = mix(col / max(a, 1e-3), uFogC, uHaze);
  gl_FragColor = vec4(finish(col, dist), clamp(a, 0., .96));
}`;

const lathe = (prof, S, seg) => new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(Math.max(r, 1e-4) * S, z * S)), seg);
const withPart = (g, v) => { const n = g.attributes.position.count, a = new Float32Array(n).fill(v); g.setAttribute('part', new THREE.BufferAttribute(a, 1)); return g; };
function merge(list) {
  const out = new THREE.BufferGeometry(), idx = []; let base = 0; const acc = { position: [], normal: [], uv: [], part: [] };
  for (const g of list) {
    for (const k in acc) acc[k].push(...g.attributes[k].array);
    const ix = g.index ? g.index.array : [...Array(g.attributes.position.count).keys()];
    for (const i of ix) idx.push(i + base);
    base += g.attributes.position.count;
  }
  out.setAttribute('position', new THREE.Float32BufferAttribute(acc.position, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(acc.normal, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2)); out.setAttribute('part', new THREE.Float32BufferAttribute(acc.part, 1));
  out.setIndex(idx); return out;
}

/** Where vial k of n stands in bay i (0 to 8), Blender coordinates, from the room's manifest (formulary.py slot()). */
export function slotOf(d, i, k, n) {
  const r = Math.floor(i / 3), c = i % 3, x = (c - 1) * d.GX, z = d.Z0 + (2 - r) * d.GZ;
  const t = Math.floor(k / d.per), m = Math.min(d.per, n - t * d.per), j = k % d.per;
  return [x + (j - (m - 1) / 2) * d.pitch, d.YW + d.t0 + d.td * (t + 0.5), z - d.NH / 2 + d.bay_floor + t * d.th + 0.004];
}

/**
 * Build the vials and doors of the Formulary into its zone. o: { Z, COMMON, common (shared uniforms), haze, base, tex }.
 * Returns { set(n, k, now), by, drop, at(n), update(dt, motion, niche), ready, pos(n, k) }.
 */
export function createVials(o) {
  const { Z, COMMON, common, haze, base } = o;
  const A = Z.man.anchors, d = A.dims, S = d.vial_s;
  const b2t = (p) => new THREE.Vector3(p[0], p[2], -p[1]);
  // ---- one vial's geometry, shared by all
  const glass = lathe(d.body, S, 72);
  { // how thick the glass reads: the base and heel, the shoulder and the neck ring
    const pos = glass.attributes.position, a = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / S, r = Math.hypot(pos.getX(i), pos.getZ(i)) / S; a[i] = y < 0.0016 ? 0.55 : y > 0.0425 ? 0.5 : y > 0.031 ? 0.22 : r < 0.011 && y < 0.004 ? 0.4 : 0; }
    glass.setAttribute('part', new THREE.BufferAttribute(a, 1));
  }
  const [lr, l0, l1] = d.label;
  const label = new THREE.CylinderGeometry(lr * S, lr * S, (l1 - l0) * S, 48, 1, true, -Math.PI * d.label_arc, Math.PI * 2 * d.label_arc);
  label.translate(0, (l0 + l1) / 2 * S, 0);
  // round glass magnifies what is inside it: the cake and the stopper look as wide as the bore, so they are drawn so
  const cake = d.cake.map(([r, y]) => [r * 1.095, y]), plug = d.plug.map(([r, y]) => [y < 0.0425 ? r * 1.13 : r, y]);
  const solid = merge([withPart(lathe(cake, S, 64), 0), withPart(lathe(plug, S, 48), 1), withPart(lathe(d.crimp, S, 64), 2), withPart(lathe(d.cap, S, 64), 3), withPart(label, 4)]);
  const U = { tEnv: { value: null }, tEnvD: { value: null }, tLabels: { value: null }, uEnvMax: { value: 40 } };

  // ---- every record, in its bay
  const list = [];                 // { i, k, n, base: Vector3, lift, spin, goal }
  const cols = 8, rows = Math.ceil(ALL.length / cols);
  SERIES.forEach((s, i) => s.items.forEach((r, k) => list.push({ i, k, n: s.items.length, j: ALL.indexOf(r), base: b2t(slotOf(d, i, k, s.items.length)), lift: 0, spin: 0, sel: false, sw: 0, swv: 0, hop: 0, hv: 0 })));
  const N = list.length;
  const cell = new Float32Array(N * 4), cap = new Float32Array(N * 3), foot = new Float32Array(N);
  list.forEach((v, q) => {
    cell.set([(v.j % cols) / cols, 1 - (Math.floor(v.j / cols) + 1) / rows, 1 / cols, 1 / rows], q * 4);
    cap.set(toneLin(SERIES[v.i].tone), q * 3);
    foot[q] = v.base.y;
  });
  const solidG = solid.clone(); solidG.setAttribute('iCell', new THREE.InstancedBufferAttribute(cell, 4)); solidG.setAttribute('iCap', new THREE.InstancedBufferAttribute(cap, 3)); solidG.setAttribute('iFoot', new THREE.InstancedBufferAttribute(foot, 1));
  const dimA = new THREE.InstancedBufferAttribute(new Float32Array(N).fill(1), 1); dimA.setUsage(THREE.DynamicDrawUsage); solidG.setAttribute('iDim', dimA);
  const sm = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: SOLID_FS(COMMON), side: THREE.DoubleSide, uniforms: { ...common(), ...U, uHaze: haze, uS: { value: S } } });
  const gm = new THREE.ShaderMaterial({ vertexShader: GLASS_VS, fragmentShader: GLASS_FS(COMMON), side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { ...common(), ...U, uHaze: haze } });
  const solids = new THREE.InstancedMesh(solidG, sm, N), glasses = new THREE.InstancedMesh(glass, gm, N);
  solids.frustumCulled = false; glasses.frustumCulled = false; glasses.renderOrder = 3;
  // The bake holds a black print where each vial stood; a small patch of lit shelf covers it and carries a live contact
  // shadow that loosens as the vial lifts.
  const footG = new THREE.CircleGeometry(0.0180 * S, 40); footG.rotateX(-Math.PI / 2);
  const liftA = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); liftA.setUsage(THREE.DynamicDrawUsage); footG.setAttribute('iLift', liftA);
  const fm = new THREE.ShaderMaterial({ vertexShader: FOOT_VS, fragmentShader: FOOT_FS(COMMON), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40, uniforms: { ...common(), ...U, uHaze: haze } });
  const feet = new THREE.InstancedMesh(footG, fm, N); feet.frustumCulled = false; feet.renderOrder = 1;
  const root = new THREE.Group(); root.visible = false; Z.group.add(root); root.add(feet, solids, glasses);
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), QT = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), ZA = new THREE.Vector3(0, 0, 1), P = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
  const write = () => {
    list.forEach((v, q) => { Q.setFromAxisAngle(Y, v.spin); if (v.sw) Q.premultiply(QT.setFromAxisAngle(ZA, v.sw)); P.copy(v.base); P.y += v.lift + Math.max(0, v.hop); M4.compose(P, Q, ONE); solids.setMatrixAt(q, M4); glasses.setMatrixAt(q, M4); liftA.array[q] = v.lift + Math.max(0, v.hop); M4.makeTranslation(v.base.x, v.base.y - 0.002, v.base.z); feet.setMatrixAt(q, M4); });
    solids.instanceMatrix.needsUpdate = true; glasses.instanceMatrix.needsUpdate = true; feet.instanceMatrix.needsUpdate = true; liftA.needsUpdate = true;
  };
  write();

  // ---- the doors
  const doors = [];
  for (let i = 0; i < 9; i++) {
    const a = A['n' + (i + 1)]; if (!a) continue;
    const [p0, p1] = a.rect, w = Math.abs(p1[0] - p0[0]), h = Math.abs(p1[2] - p0[2]);
    const u = { ...common(), ...U, uHaze: haze, uFrost: { value: 1.6 }, uVeil: { value: 0.55 }, uLit: { value: 1 }, uSize: { value: new THREE.Vector2(w, h) } };
    const m = new THREE.ShaderMaterial({ vertexShader: DOOR_VS, fragmentShader: DOOR_FS(COMMON), transparent: true, depthWrite: false, uniforms: u });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); mesh.position.copy(b2t([(p0[0] + p1[0]) / 2, (d.YW ?? 0) - 0.022, (p0[2] + p1[2]) / 2])); mesh.renderOrder = 4;
    root.add(mesh); doors[i] = { mesh, u, goal: 0.75 };
  }

  const ready = Promise.all([
    new Promise((res) => new THREE.TextureLoader().load(base + 'formulary_env.webp', (t) => { t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; U.tEnv.value = t; res(); }, undefined, res)),
    new Promise((res) => new THREE.TextureLoader().load(base + 'formulary_envd.webp', (t) => { t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; U.tEnvD.value = t; res(); }, undefined, res)),
    new Promise((res) => new THREE.TextureLoader().load('assets/vials/labels.webp', (t) => { t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = o.maxAniso || 1; U.tLabels.value = t; res(); }, undefined, res)),
  ]).then(() => { if (U.tEnv.value && U.tEnvD.value && U.tLabels.value) root.visible = true; });

  const chosen = new Int16Array(9).fill(-1);
  const find = (n, k) => list.find((v) => v.i === n - 1 && v.k === k);
  const V = {
    ready, root,
    /** The record being read in bay n (1 to 9) is vial k: it lifts and turns to face the reader. k < 0: none. */
    set(n, k, now) {
      const i = n - 1; chosen[i] = k;
      for (const v of list) if (v.i === i) { v.sel = v.k === k; if (now) { v.lift = v.sel ? 0.03 : 0; if (!v.sel) v.spin = 0; } }
    },
    by() {}, drop(n) { return Math.max(0, chosen[n - 1]); },
    at(n) { return Math.max(0, chosen[n - 1]); },
    /** The rack of bay n has just been brought to a stop: its vials rock on their feet (sideways, a > 0 to the right) or hop (up). */
    jolt(n, a, up) {
      list.forEach((v, q) => { if (v.i !== n - 1) return; const r = 0.75 + 0.5 * Math.sin(q * 12.9898);
        if (up) v.hv += up * r * 0.9; else v.swv += a * r * 1.3; });
    },
    /** Where vial k of bay n stands (Blender coordinates, the room's frame). */
    pos(n, k) { const v = find(n, k); return v ? slotOf(d, v.i, v.k, v.n) : null; },
    update(dt, motion, niche, all) {
      const h = Math.min(dt, 0.05); let dirty = false;
      for (const v of list) {
        const gl = v.sel ? 0.03 : 0;
        if (!motion) { if (v.lift !== gl || (!v.sel && v.spin)) { v.lift = gl; if (!v.sel) v.spin = 0; dirty = true; } continue; }
        if (v.sw || v.swv) { v.swv += (-120 * v.sw - 4.2 * v.swv) * h; v.sw += v.swv * h; if (Math.abs(v.sw) < 1e-4 && Math.abs(v.swv) < 1e-3) { v.sw = 0; v.swv = 0; } dirty = true; }
        if (v.hop || v.hv) { v.hv -= 9.8 * h; v.hop += v.hv * h; if (v.hop <= 0) { v.hop = 0; v.hv = Math.abs(v.hv) > 0.25 ? -v.hv * 0.35 : 0; } dirty = true; }
        if (Math.abs(v.lift - gl) > 1e-4) { v.lift += (gl - v.lift) * (1 - Math.pow(0.001, h)); dirty = true; }
        if (v.sel) { const tgt = 0.21; if (Math.abs(tgt - v.spin) > 1e-3) { v.spin += (tgt - v.spin) * (1 - Math.pow(0.02, h)); dirty = true; } }
        else if (v.spin) { const tgt = Math.round(v.spin / (Math.PI * 2)) * Math.PI * 2; v.spin += (tgt - v.spin) * (1 - Math.pow(0.02, h)); if (Math.abs(tgt - v.spin) < 1e-3) v.spin = 0; dirty = true; }
      }
      // while a record is open, its neighbours in the bay dim a little
      let dd = false;
      list.forEach((v, q) => { const g = chosen[v.i] >= 0 && !v.sel ? 0.62 : 1, c = dimA.array[q]; if (Math.abs(c - g) > 1e-3) { dimA.array[q] = motion ? c + (g - c) * (1 - Math.pow(0.02, h)) : g; dd = true; } });
      if (dd) dimA.needsUpdate = true;
      if (dirty) write();
      // the door of the bay in hand clears; on the whole cabinet, every door holds a thin frost
      for (let i = 0; i < 9; i++) {
        const D = doors[i]; if (!D) continue;
        // closed doors are an even veil (full frost, never holed); only the bay in hand clears, from the middle out
        D.goal = niche && i === niche - 1 ? 0 : 1.6; const vg = niche ? 0.9 : 0.55;
        const u = D.u.uFrost, w = D.u.uVeil, k = motion ? 1 - Math.pow(0.08, h) : 1; u.value += (D.goal - u.value) * k; w.value += (vg - w.value) * k;
      }
    },
  };
  return V;
}
