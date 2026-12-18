// The air handling unit: the Blender model (models/ahu.min.glb, Meshopt) and the airflow drawn through it.
// Coordinates (metres): +X is airflow (outdoor air damper at x -2.2, supply collar at x +2.3), +Y up, +Z the front.
import {
  Group, Mesh, Vector3, Color, MeshStandardMaterial, EdgesGeometry, LineSegments, LineBasicMaterial,
  BufferGeometry, BufferAttribute, ShaderMaterial, Points, AdditiveBlending, BoxGeometry, PlaneGeometry,
  CylinderGeometry, DoubleSide, WebGLRenderer, Scene, PerspectiveCamera, PMREMGenerator, DirectionalLight,
  HemisphereLight, ACESFilmicToneMapping, SRGBColorSpace,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import meta from '../models/ahu-parts.json';
import { softOk } from './util.js';

// the model file: ahu.min.glb is Meshopt-compressed (0.66 MB); 'ahu.glb' is the uncompressed fallback
const MODEL = new URL('../models/ahu.min.glb', import.meta.url).href;

let loading = null;
export function loadAHU() {
  if (!loading) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loading = loader.loadAsync(MODEL);
  }
  return loading;
}

const DEG = Math.PI / 180;

/* the controller is not part of the Blender model: a small enclosure on the frame post between the fan and
   discharge doors, built from primitives and named like a model part */
function makeControls() {
  const g = new Group(); g.name = 'controls_panel';
  const body = new MeshStandardMaterial({ color: 0x23262a, roughness: 0.5, metalness: 0.2, name: 'M_Controls_Body' });
  const face = new MeshStandardMaterial({ color: 0x34383d, roughness: 0.42, metalness: 0.3, name: 'M_Controls_Face' });
  const glow = new MeshStandardMaterial({ color: 0x1a1208, emissive: 0xffa24a, emissiveIntensity: 1.6, roughness: 0.3, name: 'M_Controls_Screen' });
  const steel = new MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.4, metalness: 1, name: 'M_Controls_Conduit' });
  const box = new Mesh(new BoxGeometry(0.25, 0.42, 0.11), body);
  const door = new Mesh(new BoxGeometry(0.21, 0.38, 0.012), face); door.position.z = 0.061;
  const screen = new Mesh(new PlaneGeometry(0.13, 0.075), glow); screen.position.set(0, 0.09, 0.0685);
  const led = [-0.04, 0, 0.04].map((x, i) => { const m = new Mesh(new PlaneGeometry(0.014, 0.014), glow); m.position.set(x, -0.03, 0.0685); return m; });
  const conduit = new Mesh(new CylinderGeometry(0.014, 0.014, 0.5, 10), steel); conduit.position.set(0.06, -0.46, -0.02);
  g.add(box, door, screen, ...led, conduit);
  g.position.set(1.43, 1.5, 1.075);
  return g;
}

/* one unit for one scene: a clone of the model with its own materials, and a handle on every part */
export function makeUnit(gltf) {
  const root = gltf.scene.clone(true);
  const ahu = root.getObjectByName('AHU') || root;
  ahu.add(makeControls());
  const list = [...meta.parts, { name: 'controls_panel', explode: [0, 0.1, 0.75], order: 2 }];
  const parts = {};
  for (const m of list) {
    const node = root.getObjectByName(m.name);
    if (!node) continue;
    const mats = [];
    node.traverse(o => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.material.userData.base = o.material.color.clone();
      o.material.userData.env = 1;
      mats.push(o.material);
    });
    parts[m.name] = {
      name: m.name, node, mats, home: node.position.clone(), explode: new Vector3(...m.explode), order: m.order,
      fade: !!m.fade_out, centre: new Vector3(), dim: 0,
    };
  }
  const blades = { outdoor: [], ret: [] };
  root.traverse(o => {
    if (/^damper_blade_/.test(o.name)) blades.outdoor.push(o);
    else if (/^damper_return_blade_/.test(o.name)) blades.ret.push(o);
  });
  const unit = {
    root, parts, blades, fan: parts.fan_wheel.node,
    /* amount per order group, 0 assembled .. 1 fully apart; `scale` shortens the vectors on small screens */
    explode(a0, a1, a2, scale = 1) {
      for (const p of Object.values(parts)) {
        const a = p.order === 0 ? a0 : p.order === 1 ? a1 : a2;
        p.node.position.copy(p.home).addScaledVector(p.explode, a * scale);
        if (p.fade) {
          const o = 1 - a0;
          for (const m of p.mats) { m.transparent = o < 1; m.opacity = o; m.depthWrite = o > 0.6; }
          p.node.visible = o > 0.01;
        }
      }
    },
    /* damper blades: 0 closed .. 1 open */
    dampers(outdoor, ret) {
      for (const b of blades.outdoor) b.rotation.z = outdoor * 90 * DEG;
      for (const b of blades.ret) b.rotation.z = -ret * 90 * DEG;
    },
    /* dim a part toward the ground (k 0..1) so the part in focus stands alone */
    dim(name, k) {
      const p = parts[name]; if (!p || p.dim === k) return;
      p.dim = k;
      const f = 1 - 0.86 * k;
      for (const m of p.mats) {
        m.color.copy(m.userData.base).multiplyScalar(f);
        m.envMapIntensity = f;
        if (m.emissive && m.userData.glow) m.emissiveIntensity = m.userData.glow * (1 - k);
      }
    },
    /* the world position of a part's origin as it stands now */
    at(name, out = new Vector3()) { return parts[name].node.getWorldPosition(out); },
    /* the front panel and the doors as glass with drawn edges, so the inside shows (the hero) */
    glassFront(opacity = 0.07) {
      const line = new LineBasicMaterial({ color: 0xf2f2f2, transparent: true, opacity: 0.2, depthWrite: false });
      for (const name of ['casing_front', 'access_door_01', 'access_door_02', 'access_door_03']) {
        const p = parts[name]; if (!p) continue;
        p.node.traverse(o => {
          if (!o.isMesh) return;
          const dark = o.material.name === 'M_Frame_Graphite';
          o.material.transparent = true; o.material.depthWrite = false;
          o.material.opacity = dark ? 0.32 : opacity;
          o.material.roughness = 0.25;
          o.renderOrder = 2;
          if (!dark) { const e = new LineSegments(new EdgesGeometry(o.geometry, 30), line); e.renderOrder = 3; o.add(e); }
        });
      }
    },
    /* the coil tubes lit by what runs in them: heating amber, cooling blue (k 0..1) */
    coilGlow(k) {
      /* copper under a blue glow reads lavender, so the chilled tubes also lose their copper colour as they light */
      const set = (name, hex, base) => {
        for (const m of parts[name].mats) if (m.name === 'M_Pipe_Copper') {
          m.emissive = m.emissive || new Color(); m.emissive.set(hex); m.userData.glow = 1.4; m.emissiveIntensity = 1.4 * k * (1 - parts[name].dim);
          if (base !== undefined) { m.userData.base = m.userData.base || m.color.clone(); m.color.copy(m.userData.base).lerp(tmpColor.set(base), k); }
        }
      };
      set('coil_heating', 0xff6a1f); set('coil_cooling', 0x1673ff, 0x0b2440);
    },
  };
  return unit;
}

const tmpColor = new Color();

/* ------------------------------------------------------------------ the air
   Every particle is a function of time and its own four random numbers, computed in the vertex shader: no
   state, no readback, so it runs the same forwards and backwards (the scroll story scrubs uTime).
   Outdoor air (kind 0) enters the damper at the left; return air (kind 1) drops through the top damper;
   both mix, cross the filters and coils, squeeze through the fan and leave by the supply collar. */
const FLOW = /* glsl */`
uniform float uTime, uMode, uTrail;
attribute vec4 aSeed;
attribute float aKind, aLag;
varying vec3 vCol;
varying float vA;
vec3 ramp(float t) {
  vec3 c0 = vec3(0.20, 0.58, 1.0), c1 = vec3(0.52, 0.80, 1.0), c2 = vec3(0.93, 0.93, 0.95), c3 = vec3(1.0, 0.68, 0.30), c4 = vec3(1.0, 0.33, 0.10);
  vec3 c = mix(c0, c1, smoothstep(0.0, 0.3, t));
  c = mix(c, c2, smoothstep(0.3, 0.5, t));
  c = mix(c, c3, smoothstep(0.5, 0.75, t));
  return mix(c, c4, smoothstep(0.75, 1.0, t));
}
vec3 flow(float s, out float temp, out float fade) {
  float x, lift = 0.0, join = 1.0;
  if (aKind < 0.5) { x = mix(-4.1, 4.1, s); }
  else {
    float u = clamp((s - 0.05) / 0.95, 0.0, 1.0);
    x = mix(-1.76, 4.1, pow(u, 1.2)) + aSeed.x * 0.2 * (1.0 - smoothstep(0.0, 0.3, s));
    float d = 1.0 - smoothstep(0.0, 0.2, s);
    lift = 1.25 * d * sqrt(d);
    join = smoothstep(0.02, 0.26, s);
  }
  float a = smoothstep(-4.1, -2.25, x);
  float hh = mix(1.2, 0.74, a), hz = mix(1.35, 0.82, a);
  float b = smoothstep(-0.36, 0.30, x);
  hh = mix(hh, 0.23, b); hz = mix(hz, 0.23, b);
  float c = smoothstep(0.42, 0.98, x);
  hh = mix(hh, 0.72, c); hz = mix(hz, 0.80, c);
  float d2 = smoothstep(1.5, 2.2, x);
  hh = mix(hh, 0.43, d2); hz = mix(hz, 0.53, d2);
  float e = smoothstep(2.5, 4.1, x);
  hh = mix(hh, 0.52, e); hz = mix(hz, 0.66, e);
  vec2 q = aSeed.xy;
  float rnd = b * (1.0 - d2);
  vec2 disc = q * max(abs(q.x), abs(q.y)) / max(length(q), 1e-4);
  q = mix(q, disc, rnd);
  float sw = 2.6 * c * exp(-max(x - 0.5, 0.0) * 0.85) + 0.5 * b * (1.0 - c);
  float cs = cos(sw), sn = sin(sw);
  q = mat2(cs, -sn, sn, cs) * q;
  float wob = 0.035 * (1.0 - b * (1.0 - c));
  float y = 1.09 + q.y * hh * mix(0.35, 1.0, join) + lift + wob * sin(x * 4.0 + aSeed.w * 40.0 + uTime * 0.7);
  float z = q.x * hz * mix(0.8, 1.0, join) + wob * cos(x * 3.3 + aSeed.z * 31.0 + uTime * 0.6);
  // temperature 0 cold .. 1 hot. heating mode: cold outdoor air, room-warm return air, the heating coil lifts both.
  // cooling mode: hot outdoor air, the cooling coil drops both.
  float t0 = aKind < 0.5 ? mix(0.04, 0.97, uMode) : mix(0.60, 0.58, uMode);
  float mixed = mix(0.30, 0.76, uMode);
  float t = mix(t0, mixed, 0.78 * smoothstep(-1.7, -1.05, x));
  float coilAt = mix(-0.92, -0.52, uMode);
  t = mix(t, mix(0.86, 0.14, uMode), smoothstep(coilAt - 0.1, coilAt + 0.16, x));
  temp = clamp(t + (aSeed.w - 0.5) * 0.08, 0.0, 1.0);
  fade = smoothstep(0.0, 0.07, s) * (1.0 - smoothstep(0.86, 1.0, s));
  return vec3(x, y, z);
}
float phase() { return fract(aSeed.z + uTime * (0.050 + 0.028 * aSeed.w)); }
`;
const POINT_VS = FLOW + /* glsl */`
uniform float uSize;
void main() {
  float temp, fade;
  vec3 p = flow(phase(), temp, fade);
  vCol = ramp(temp); vA = fade;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.6 + 0.8 * fract(aSeed.w * 7.3)) / -mv.z;
}`;
const POINT_FS = /* glsl */`
uniform float uFade;
varying vec3 vCol; varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.05, d);
  a *= a * vA * uFade;
  gl_FragColor = vec4(vCol * a, a);
}`;
const LINE_VS = FLOW + /* glsl */`
void main() {
  float temp, fade;
  float s = max(phase() - aLag * uTrail, 0.0);
  vec3 p = flow(s, temp, fade);
  vCol = ramp(temp); vA = fade * (1.0 - aLag);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const LINE_FS = /* glsl */`
uniform float uFade;
varying vec3 vCol; varying float vA;
void main() { float a = vA * uFade * 0.62; gl_FragColor = vec4(vCol * a, a); }`;

export function makeAir({ points = 6000, trails = 2600, returnShare = 0.24 } = {}) {
  const uniforms = { uTime: { value: 0 }, uMode: { value: 0 }, uTrail: { value: 0.03 }, uSize: { value: 60 }, uFade: { value: 1 } };
  const rnd = (n, make) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = make(i); return a; };
  const group = new Group(); group.name = 'air';
  const opts = { uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false };

  const seedP = new Float32Array(points * 4), kindP = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    seedP.set([Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random(), Math.random()], i * 4);
    kindP[i] = Math.random() < returnShare ? 1 : 0;
  }
  const gp = new BufferGeometry();
  gp.setAttribute('position', new BufferAttribute(new Float32Array(points * 3), 3));
  gp.setAttribute('aSeed', new BufferAttribute(seedP, 4));
  gp.setAttribute('aKind', new BufferAttribute(kindP, 1));
  gp.setAttribute('aLag', new BufferAttribute(new Float32Array(points), 1));
  const pts = new Points(gp, new ShaderMaterial({ ...opts, vertexShader: POINT_VS, fragmentShader: POINT_FS }));
  pts.frustumCulled = false; pts.renderOrder = 1;

  const seedL = new Float32Array(trails * 8), kindL = new Float32Array(trails * 2), lagL = new Float32Array(trails * 2);
  for (let i = 0; i < trails; i++) {
    const s = [Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random(), Math.random()], k = Math.random() < returnShare ? 1 : 0;
    seedL.set(s, i * 8); seedL.set(s, i * 8 + 4);
    kindL[i * 2] = kindL[i * 2 + 1] = k; lagL[i * 2 + 1] = 1;
  }
  const gl = new BufferGeometry();
  gl.setAttribute('position', new BufferAttribute(new Float32Array(trails * 6), 3));
  gl.setAttribute('aSeed', new BufferAttribute(seedL, 4));
  gl.setAttribute('aKind', new BufferAttribute(kindL, 1));
  gl.setAttribute('aLag', new BufferAttribute(lagL, 1));
  const lines = new LineSegments(gl, new ShaderMaterial({ ...opts, vertexShader: LINE_VS, fragmentShader: LINE_FS }));
  lines.frustumCulled = false; lines.renderOrder = 1;
  group.add(lines, pts);
  /* draw only a share of the air (a slower GPU) */
  const thin = share => { gp.setDrawRange(0, Math.floor(points * share)); gl.setDrawRange(0, Math.floor(trails * share) * 2); };
  return { group, uniforms, thin };
}

/* ------------------------------------------------------------------ the stage: renderer, lights, ground */
const FLOOR_FS = /* glsl */`
varying vec2 vUv;
uniform float uFade;
void main() {
  vec2 p = (vUv - 0.5) * vec2(16.0, 9.0);
  float pool = exp(-dot(p * vec2(0.34, 0.62), p * vec2(0.34, 0.62)));
  vec2 b = abs(p) - vec2(2.25, 0.95);
  float sd = length(max(b, 0.0));
  float shade = 1.0 - 0.9 * exp(-sd * 2.2);
  vec3 tint = mix(vec3(0.55, 0.75, 1.0), vec3(1.0, 0.78, 0.55), smoothstep(-4.0, 4.0, p.x));
  float a = pool * shade * 0.105 * uFade;
  gl_FragColor = vec4(tint * a, a);
}`;

export function makeStage(canvas, { phone = false, low = false, onFail } = {}) {
  let failed = false;
  const fail = why => { if (failed) return; failed = true; onFail && onFail(why); };
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: !phone && !low, alpha: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !softOk });
  } catch (e) { fail('no webgl'); return null; }
  renderer.debug.onShaderError = () => fail('shader');
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); fail('lost'); });

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  pmrem.dispose();

  const key = new DirectionalLight(0xfff0e0, 2.3); key.position.set(-2.5, 5, 6);
  const cool = new DirectionalLight(0x6fb0ff, 1.3); cool.position.set(-7, 2.5, -3);
  const warm = new DirectionalLight(0xffa868, 0.95); warm.position.set(7, 2.2, -2.5);
  scene.add(key, cool, warm, new HemisphereLight(0xdfe8f2, 0x1a1512, 0.35));

  const floor = new Mesh(new PlaneGeometry(16, 9), new ShaderMaterial({
    uniforms: { uFade: { value: 1 } }, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: FLOOR_FS,
  }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.0; floor.renderOrder = -1;
  scene.add(floor);

  const camera = new PerspectiveCamera(26, 2, 0.1, 60);
  const target = new Vector3(0, 1.05, 0);
  const stage = {
    renderer, scene, camera, floor, target, pixelCap: low ? 1.3e6 : 3.4e6,
    get failed() { return failed; },
    /* the camera on a sphere round `target`: azimuth from the front (+Z) toward +X, elevation up, in degrees */
    orbit(az, el, dist) {
      const a = az * DEG, e = el * DEG;
      camera.position.set(target.x + dist * Math.sin(a) * Math.cos(e), target.y + dist * Math.sin(e), target.z + dist * Math.cos(a) * Math.cos(e));
      camera.lookAt(target);
    },
    /* the distance at which a box of half-width hw and half-height hh fits the view */
    fit(hw, hh) {
      const t = Math.tan(camera.fov * DEG / 2);
      return Math.max(hh / t, hw / (t * camera.aspect));
    },
    resize(maxDpr) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return false;
      let dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      const px = w * h * dpr * dpr, cap = stage.pixelCap;
      if (px > cap) dpr *= Math.sqrt(cap / px);
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      return true;
    },
    render() { if (!failed) renderer.render(scene, camera); return !failed; },
    destroy() { try { renderer.dispose(); renderer.forceContextLoss(); } catch { /* gone */ } },
  };
  return stage;
}
export { Vector3 };
