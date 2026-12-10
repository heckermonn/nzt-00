// PR6 / Institute: the air of the Atrium (Dec 2026). The room's light is baked, so it would otherwise stand perfectly
// still. Three slow things keep it alive, all tied to the one sun the bake used (blender/world.py atrium: travelling
// (0.80, 0.22, -0.62) in Blender's frame, through the long slot in the roof):
//   - cloud shadows: the baked sunlight on every surface is dimmed where a high cloud's shadow passes (in world.js,
//     BAKED_FS CLOUDS, so it costs one noise lookup per pixel);
//   - the shaft: the sunlight through the roof slot made visible as a faint slanted sheet of haze, streaked and drifting;
//   - dust: a few hundred motes that turn in the air of the shaft and catch its light, invisible in the shade.
// Nothing here moves when the visitor has asked for less movement: uTime stands still (world.js).
import * as THREE from 'three';

const SUN = [0.80, 0.22, -0.62];

const SHAFT_VS = /* glsl */`
varying vec2 vUv; varying vec3 vW;
void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const SHAFT_FS = (COMMON) => /* glsl */`
varying vec2 vUv; varying vec3 vW; uniform float uAmt, uHaze;
${COMMON}
void main(){
  float dist = length(cameraPosition - vW);
  // across the sheet (u) it is soft at both edges; down it (v: 0 at the roof) it is strongest under the slot and thins
  // as it falls; streaks run along the light and drift, and a cloud passing over the slot dims all of it
  float across = smoothstep(0., .35, vUv.x) * smoothstep(1., .65, vUv.x);
  float down = smoothstep(0., .06, vUv.y) * (1. - smoothstep(.35, 1., vUv.y));
  float streak = .55 + .45 * vnoise(vec2(vUv.x * 14. + uTime * .05, vUv.y * 1.6 - uTime * .015));
  float cloud = mix(.45, 1., smoothstep(.36, .62, fbm(vec2(vW.x, vW.z) * .028 + uTime * vec2(.010, .0035))));
  float a = across * down * streak * cloud * uAmt * (1. - smoothstep(60., 160., dist)) * (1. - uHaze);
  gl_FragColor = vec4(vec3(1., .985, .96) * a * uExpo * 1.6, 1.);
}`;

const DUST_VS = /* glsl */`
attribute vec3 seed;
uniform float uTime, uSize; uniform vec3 uTop, uDown, uSide;
varying float vA;
void main(){
  // each mote lives somewhere in the sheet of light (s down it, l across it, d its depth) and wanders slowly there
  float s = fract(seed.x + uTime * .0035 * (.5 + seed.z)), l = seed.y - .5, d = seed.z - .5;
  vec3 p = uTop + uDown * s + uSide * l + vec3(0., 0., 0.) + cross(normalize(uDown), normalize(uSide)) * d * 5.;
  p += .6 * vec3(sin(uTime * .21 + seed.x * 40.), sin(uTime * .17 + seed.y * 31.), sin(uTime * .19 + seed.z * 23.));
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  float twinkle = .55 + .45 * sin(uTime * (1.3 + seed.y) + seed.x * 60.);
  vA = twinkle * smoothstep(0., .08, s) * (1. - smoothstep(.55, .9, s)) * (1. - smoothstep(.25, .5, abs(l)));
  gl_PointSize = uSize * (1.5 + seed.z) / max(-mv.z, 1.);
  gl_Position = projectionMatrix * mv;
}`;
const DUST_FS = /* glsl */`
varying float vA; uniform float uExpo, uPass, uAmt;
void main(){ if (uPass > .5) discard; vec2 q = gl_PointCoord - .5; float r = dot(q, q); if (r > .25) discard;
  gl_FragColor = vec4(vec3(1., .98, .94) * vA * uAmt * (1. - r * 4.) * uExpo, 1.); }`;

/** Build the air of the Atrium into its zone. o: { Z, COMMON, common, haze }. Returns { update(dt, W) }. */
export function createAir(o) {
  const { Z, COMMON, common, haze } = o, d = (Z.man.anchors && Z.man.anchors.dims) || { FAR: 74, HH: 48, BACK: -17 };
  const b2t = (p) => new THREE.Vector3(p[0], p[2], -p[1]);
  const HH = d.HH, y0 = d.BACK, y1 = d.FAR, t = (HH - 0.5) / -SUN[2];
  const drop = [SUN[0] * t, SUN[1] * t, SUN[2] * t];            // from the roof slot down to the floor, along the light
  const root = new THREE.Group(); Z.group.add(root);
  // three sheets side by side across the slot's width give the light some body without a volume
  const sheets = [];
  for (const x of [-2.4, 0, 2.4]) {
    const top0 = [x, y0, HH - 0.5], top1 = [x, y1, HH - 0.5];
    const A = b2t(top0), B = b2t(top1), Cc = b2t([top1[0] + drop[0], top1[1] + drop[1], 0.2]), D = b2t([top0[0] + drop[0], top0[1] + drop[1], 0.2]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...A.toArray(), ...B.toArray(), ...Cc.toArray(), ...D.toArray()], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.ShaderMaterial({ vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS(COMMON), transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, uniforms: { ...common(), uAmt: { value: 0.05 }, uHaze: haze } });
    const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 6; mesh.frustumCulled = false; root.add(mesh); sheets.push(m);
  }
  // the motes, spread through the near part of the sheet (where a visitor can see them)
  const N = 700, seed = new Float32Array(N * 3);
  for (let i = 0; i < N * 3; i++) seed[i] = Math.random();
  const dg = new THREE.BufferGeometry(); dg.setAttribute('seed', new THREE.BufferAttribute(seed, 3)); dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  const near = [0, 6, HH - 0.5], far = [0, 46, HH - 0.5];
  const dm = new THREE.ShaderMaterial({ vertexShader: DUST_VS, fragmentShader: DUST_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...common(), uAmt: { value: 0.9 }, uSize: { value: 70 }, uTop: { value: b2t(near) }, uDown: { value: b2t(drop) }, uSide: { value: b2t([far[0] - near[0], far[1] - near[1], 0]) } } });
  const dust = new THREE.Points(dg, dm); dust.frustumCulled = false; dust.renderOrder = 7; root.add(dust);
  return {
    root,
    /** k: how much of it shows (0 to 1). */
    set(k) { for (const m of sheets) m.uniforms.uAmt.value = 0.05 * k; dm.uniforms.uAmt.value = 0.9 * k; root.visible = k > 0.001; },
  };
}
