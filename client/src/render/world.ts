/**
 * The world: the roadway, guardrails, the finish gate, the sky, lights and scenery by setting
 * (a desert canyon at sunset / a night city / an alpine forest).
 * Everything is generated procedurally from the track definition.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Track, ThemeId, distToTrack } from '../game/track';
import { mulberry } from '../game/sim';
import { buildTerrainField, type TerrainField } from '../game/terrain';
import { TERRAINS } from '../game/content/terrains';
import { CHANNEL, ICX, ICZ, LAVA, SEA, VCX, VCZ, channelLava, inChannel, lavaField } from '../game/content/terrains';
import { buildTerrainMesh } from './terrain';
import { PAD_TILE, arrowTexture, bannerTexture, buildingTexture, checkerTexture, garageWallTexture, groundTexture, hazardTexture, padTexture, roadTexture, wallTexture } from './textures';
import { makeGlowPoints } from './effects';

export interface Theme {
  night: boolean;
  skyTop: number; skyHorizon: number; skyBottom: number;
  sunColor: number; sunDir: THREE.Vector3; sunIntensity: number; sunDisc: number;
  hemiSky: number; hemiGround: number; hemiIntensity: number;
  fog: number; fogNear: number; fogFar: number;
  exposure: number; env: number;
  dust: number;
}

export const THEMES: Record<ThemeId, Theme> = {
  desert: {
    night: false,
    skyTop: 0x2b3478, skyHorizon: 0xffa25c, skyBottom: 0xd9824e,
    sunColor: 0xffb070, sunDir: new THREE.Vector3(-0.72, 0.3, -0.55).normalize(), sunIntensity: 3.4, sunDisc: 1.0,
    hemiSky: 0xffc9aa, hemiGround: 0x8a5a3c, hemiIntensity: 1.15,
    fog: 0xe9a06c, fogNear: 140, fogFar: 950,
    exposure: 1.0, env: 0.9, dust: 0xc79a6a,
  },
  city: {
    night: true,
    skyTop: 0x04050e, skyHorizon: 0x3a1f5e, skyBottom: 0x0c0a18,
    sunColor: 0xa9b8ff, sunDir: new THREE.Vector3(0.45, 0.62, 0.4).normalize(), sunIntensity: 1.5, sunDisc: 0.5,
    hemiSky: 0x8a90e8, hemiGround: 0x241a33, hemiIntensity: 1.5,
    fog: 0x1c1236, fogNear: 70, fogFar: 620,
    exposure: 1.15, env: 1.6, dust: 0x8a8a96,
  },
  forest: {
    night: false,
    skyTop: 0x2e7de0, skyHorizon: 0xd3e8ff, skyBottom: 0xa9c6da,
    sunColor: 0xfff3da, sunDir: new THREE.Vector3(0.5, 0.72, 0.38).normalize(), sunIntensity: 3.5, sunDisc: 0.8,
    hemiSky: 0xcfe2ff, hemiGround: 0x4f6f3f, hemiIntensity: 1.1,
    fog: 0xcfe3f6, fogNear: 160, fogFar: 1150,
    exposure: 1.0, env: 1.0, dust: 0x9a8f78,
  },
  island: {
    night: false,
    // Late afternoon in the tropics: the sun low over the sea, warm light, haze above the volcano.
    skyTop: 0x1f5fa8, skyHorizon: 0xf6b980, skyBottom: 0x7fb5d6,
    sunColor: 0xffd9a8, sunDir: new THREE.Vector3(-0.72, 0.34, 0.14).normalize(), sunIntensity: 3.1, sunDisc: 1.2,
    hemiSky: 0x9fd0f0, hemiGround: 0x6b5a42, hemiIntensity: 1.1,
    fog: 0xcfd9dd, fogNear: 300, fogFar: 1600,
    exposure: 0.98, env: 1.1, dust: 0xd8c7a8,
  },
  airport: {
    night: true,
    // a cold night over the airport: a blue-green horizon and no purple city below it
    skyTop: 0x010309, skyHorizon: 0x103540, skyBottom: 0x030a10,
    sunColor: 0xa9c6ff, sunDir: new THREE.Vector3(0.42, 0.66, 0.4).normalize(), sunIntensity: 1.2, sunDisc: 0.28,
    hemiSky: 0x35586a, hemiGround: 0x0b1014, hemiIntensity: 1.22,
    fog: 0x0a1721, fogNear: 100, fogFar: 780,
    exposure: 1.1, env: 1.5, dust: 0x7c8288,
  },
};

/**
 * The test ground has its own "weather": a clear blue day with the horizon visible far away.
 * The textures (asphalt, chequers, the gate) still follow the track's theme.
 */
const PAD_THEME: Theme = {
  night: false,
  skyTop: 0x1361cf, skyHorizon: 0xa6cdf2, skyBottom: 0x86a9c4,
  sunColor: 0xfff6e4, sunDir: new THREE.Vector3(0.42, 0.78, 0.46).normalize(), sunIntensity: 3.5, sunDisc: 0,
  hemiSky: 0xcde5ff, hemiGround: 0x4c525b, hemiIntensity: 1.2,
  fog: 0xbdd8ef, fogNear: 260, fogFar: 1600,
  exposure: 1.0, env: 1.0, dust: 0x9aa0a8,
};

export interface World {
  group: THREE.Group;
  theme: Theme;
  sun: THREE.DirectionalLight;
  sky: THREE.Mesh;
  /** on open tracks it moves the ground behind the camera (otherwise it does nothing) */
  follow(x: number, z: number): void;
  update(time: number): void;
  dispose(): void;
}

// ---------------------------------------------------------------- helpers

/**
 * A strip along the track between two lateral offsets (and heights above the roadway).
 * The roadway height is taken from the track, so the strips follow the climbs and descents by themselves.
 */
function strip(tr: Track, offA: number, yA: number, offB: number, yB: number, tile: number, alongU = false, scale?: (i: number) => number): THREE.BufferGeometry {
  const n = tr.n;
  const reps = Math.max(1, Math.round(tr.length / tile));
  const pos = new Float32Array((n + 1) * 6), uv = new Float32Array((n + 1) * 4);
  const idx: number[] = [];
  for (let r = 0; r <= n; r++) {
    const i = r % n;
    const v = (r / n) * reps;
    const base = tr.y[i];
    // `scale` can pull the strip down to zero on parts of the track – that is how the asphalt ends before the beach
    const k = scale ? scale(i) : 1;
    const a2 = offA * k, b2 = offB * k, ya = yA * k, yb = yB * k;
    pos.set([tr.x[i] + tr.nx[i] * a2, base + ya, tr.z[i] + tr.nz[i] * a2, tr.x[i] + tr.nx[i] * b2, base + yb, tr.z[i] + tr.nz[i] * b2], r * 6);
    if (alongU) uv.set([v, 0, v, 1], r * 4); else uv.set([0, v, 1, v], r * 4);
    // a strip narrowed to nothing is not drawn at all – otherwise a thin line of asphalt would stay on the track
    if (r < n && (!scale || (k > 0.03 && scale((r + 1) % n) > 0.03))) {
      const a = r * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * A strip along a chosen section of the track (from index i0 to i1) – the same geometry as `strip`,
 * but only for a piece of the track. Used for the walls and ceilings of the garage corridors, where a strip
 * across the whole track would make no sense.
 */
function trackRibbon(tr: Track, i0: number, i1: number, offA: number, yA: number, offB: number, yB: number, tile = 8, alongU = false, topFn?: (i: number) => number): THREE.BufferGeometry {
  const len = Math.max(2, i1 - i0 + 1);
  const reps = Math.max(1, (len * tr.step) / tile);
  const pos = new Float32Array(len * 6), uv = new Float32Array(len * 4);
  const idx: number[] = [];
  for (let k = 0; k < len; k++) {
    const i = i0 + k;
    const v = (k / (len - 1)) * reps;
    const base = tr.y[i];
    // topFn can lift the second edge of the strip to a fixed height (the walls of the hairpin shafts)
    const top = topFn ? topFn(i) : base + yB;
    pos.set([tr.x[i] + tr.nx[i] * offA, base + yA, tr.z[i] + tr.nz[i] * offA, tr.x[i] + tr.nx[i] * offB, top, tr.z[i] + tr.nz[i] * offB], k * 6);
    if (alongU) uv.set([v, 0, v, 1], k * 4); else uv.set([0, v, 1, v], k * 4);
    if (k < len - 1) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function paint(g: THREE.BufferGeometry, c: THREE.Color | number, fn?: (x: number, y: number, z: number, out: THREE.Color) => void): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  const p = out.attributes.position;
  const col = new Float32Array(p.count * 3);
  const base = c instanceof THREE.Color ? c : new THREE.Color(c);
  const tmp = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    tmp.copy(base);
    if (fn) fn(p.getX(i), p.getY(i), p.getZ(i), tmp);
    col.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

/** Deforms vertices by their position (shared vertices move the same way → no holes). */
function jitter(g: THREE.BufferGeometry, amount: number): THREE.BufferGeometry {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
    const k = 1 + ((h - Math.floor(h)) - 0.5) * 2 * amount;
    p.setXYZ(i, x * k, y * (1 + (k - 1) * 0.6), z * k);
  }
  g.computeVertexNormals();
  return g;
}

interface Inst { x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number; color?: THREE.Color }

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, items: Inst[], shadow: boolean): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geo, mat, items.length);
  const d = new THREE.Object3D();
  items.forEach((it, i) => {
    d.position.set(it.x, it.y, it.z);
    d.rotation.set(0, it.rot, 0);
    d.scale.set(it.sx, it.sy, it.sz);
    d.updateMatrix();
    m.setMatrixAt(i, d.matrix);
    if (it.color) m.setColorAt(i, it.color);
  });
  m.castShadow = shadow;
  m.receiveShadow = false;
  m.instanceMatrix.needsUpdate = true;
  // the instances are scattered over the whole map – culling the whole object would hide them
  m.frustumCulled = false;
  return m;
}

/** Random points in a band of distances from the track. */
function scatter(tr: Track, rnd: () => number, count: number, minD: number, maxD: number, cb: (x: number, z: number, d: number) => void) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < tr.n; i++) {
    minX = Math.min(minX, tr.x[i]); maxX = Math.max(maxX, tr.x[i]);
    minZ = Math.min(minZ, tr.z[i]); maxZ = Math.max(maxZ, tr.z[i]);
  }
  minX -= maxD; maxX += maxD; minZ -= maxD; maxZ += maxD;
  let placed = 0;
  for (let tries = 0; tries < count * 40 && placed < count; tries++) {
    const x = minX + rnd() * (maxX - minX), z = minZ + rnd() * (maxZ - minZ);
    const d = distToTrack(tr, x, z, 4);
    if (d < minD || d > maxD) continue;
    cb(x, z, d);
    placed++;
  }
}

function trackCenter(tr: Track): [number, number, number] {
  let cx = 0, cz = 0;
  for (let i = 0; i < tr.n; i++) { cx += tr.x[i]; cz += tr.z[i]; }
  cx /= tr.n; cz /= tr.n;
  let r = 0;
  for (let i = 0; i < tr.n; i++) r = Math.max(r, Math.hypot(tr.x[i] - cx, tr.z[i] - cz));
  return [cx, cz, r];
}

// ---------------------------------------------------------------- obloha

function makeSky(theme: Theme, simple = false): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(theme.skyTop) },
      horizon: { value: new THREE.Color(theme.skyHorizon) },
      bottom: { value: new THREE.Color(theme.skyBottom) },
      sunColor: { value: new THREE.Color(theme.sunColor) },
      sunDir: { value: theme.sunDir.clone() },
      sunDisc: { value: theme.sunDisc },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunColor; uniform vec3 sunDir; uniform float sunDisc;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = mix(horizon, top, pow(clamp(d.y, 0.0, 1.0), 0.5));
        col = mix(col, bottom, clamp(-d.y * 5.0, 0.0, 1.0));
        #ifndef SIMPLE_SKY
        float s = max(dot(d, sunDir), 0.0);
        col += sunColor * (pow(s, 900.0) * 9.0 * sunDisc + pow(s, 40.0) * 0.55 * sunDisc + pow(s, 5.0) * 0.16);
        #endif
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  if (simple) mat.defines = { SIMPLE_SKY: '' }; // a bare gradient with no sun – the cheapest sky
  const m = new THREE.Mesh(new THREE.SphereGeometry(1800, simple ? 12 : 32, simple ? 6 : 16), mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

// ---------------------------------------------------------------- scenery

function addDesert(group: THREE.Group, tr: Track, rnd: () => number) {
  const stone = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0 });
  // balvany
  const rockGeo = paint(jitter(new THREE.IcosahedronGeometry(1, 1), 0.22), 0xffffff);
  const rocks: Inst[] = [];
  scatter(tr, rnd, 320, tr.wallDist + 3, 170, (x, z, d) => {
    const s = (1 + rnd() * 3) * (d > 60 ? 2.2 : 1);
    rocks.push({ x, y: s * 0.25, z, sx: s * (0.8 + rnd() * 0.7), sy: s * (0.5 + rnd() * 0.6), sz: s * (0.8 + rnd() * 0.7), rot: rnd() * 6.3, color: new THREE.Color().setHSL(0.05 + rnd() * 0.03, 0.45, 0.32 + rnd() * 0.16) });
  });
  group.add(instanced(rockGeo, stone, rocks, true));
  // mesas with layers
  const mesaBase = new THREE.CylinderGeometry(0.72, 1, 1, 10, 4);
  mesaBase.translate(0, 0.5, 0);
  const layers = [new THREE.Color(0x8f3f24), new THREE.Color(0xc0633a), new THREE.Color(0xa64b2c), new THREE.Color(0xd9824e), new THREE.Color(0xb2572f)];
  const mesaGeo = paint(jitter(mesaBase, 0.1), 0xffffff, (_x, y, _z, out) => out.copy(layers[Math.min(4, Math.floor(y * 5))]));
  const mesas: Inst[] = [];
  scatter(tr, rnd, 46, 70, 520, (x, z, d) => {
    const s = 22 + rnd() * 40 + d * 0.06;
    mesas.push({ x, y: -1, z, sx: s, sy: 16 + rnd() * 38 + d * 0.05, sz: s * (0.7 + rnd() * 0.6), rot: rnd() * 6.3 });
  });
  group.add(instanced(mesaGeo, stone, mesas, false));
  // kaktusy
  const green = 0x3f7a3a;
  const cactusGeo = mergeGeometries([
    paint(new THREE.CylinderGeometry(0.26, 0.3, 3.4, 7).translate(0, 1.7, 0), green),
    paint(new THREE.CylinderGeometry(0.17, 0.17, 1.0, 6).rotateZ(Math.PI / 2).translate(0.6, 1.7, 0), green),
    paint(new THREE.CylinderGeometry(0.17, 0.17, 1.3, 6).translate(1.05, 2.3, 0), green),
    paint(new THREE.CylinderGeometry(0.15, 0.15, 0.8, 6).rotateZ(Math.PI / 2).translate(-0.5, 1.2, 0), green),
    paint(new THREE.CylinderGeometry(0.15, 0.15, 0.9, 6).translate(-0.85, 1.6, 0), green),
  ])!;
  const cacti: Inst[] = [];
  scatter(tr, rnd, 170, tr.wallDist + 2, 90, (x, z) => {
    const s = 0.8 + rnd() * 0.9;
    cacti.push({ x, y: 0, z, sx: s, sy: s * (0.8 + rnd() * 0.5), sz: s, rot: rnd() * 6.3 });
  });
  group.add(instanced(cactusGeo, stone, cacti, true));
}

function addForest(group: THREE.Group, tr: Track, rnd: () => number) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0 });
  const g1 = 0x2f6b34, g2 = 0x3c7f3c, g3 = 0x4a9146;
  const pineGeo = mergeGeometries([
    paint(new THREE.CylinderGeometry(0.22, 0.32, 2.2, 6).translate(0, 1.1, 0), 0x5a3d24),
    paint(new THREE.ConeGeometry(2.1, 3.6, 8).translate(0, 3.4, 0), g1),
    paint(new THREE.ConeGeometry(1.6, 3.2, 8).translate(0, 5.3, 0), g2),
    paint(new THREE.ConeGeometry(1.05, 2.8, 8).translate(0, 7.1, 0), g3),
  ])!;
  const pines: Inst[] = [];
  scatter(tr, rnd, 900, tr.wallDist + 3.5, 200, (x, z) => {
    const s = 0.9 + rnd() * 1.3;
    pines.push({ x, y: 0, z, sx: s, sy: s * (0.85 + rnd() * 0.5), sz: s, rot: rnd() * 6.3, color: new THREE.Color().setHSL(0.3, 0.1, 0.72 + rnd() * 0.28) });
  });
  group.add(instanced(pineGeo, mat, pines, true));
  // balvany
  const rockGeo = paint(jitter(new THREE.IcosahedronGeometry(1, 1), 0.2), 0x8d9096);
  const rocks: Inst[] = [];
  scatter(tr, rnd, 130, tr.wallDist + 2.5, 80, (x, z) => {
    const s = 0.6 + rnd() * 1.8;
    rocks.push({ x, y: s * 0.2, z, sx: s, sy: s * 0.7, sz: s * (0.7 + rnd() * 0.6), rot: rnd() * 6.3 });
  });
  group.add(instanced(rockGeo, mat, rocks, true));
  // snow-capped mountains in a ring around the track
  const [cx, cz, r] = trackCenter(tr);
  const rock = new THREE.Color(0x66707c), snow = new THREE.Color(0xf4f8ff), base = new THREE.Color(0x3d5a3e);
  const mountGeo = paint(jitter(new THREE.ConeGeometry(1, 1, 9, 5).translate(0, 0.5, 0), 0.16), 0xffffff, (_x, y, _z, out) => {
    out.copy(y > 0.62 ? snow : y > 0.22 ? rock : base);
  });
  const mounts: Inst[] = [];
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + rnd() * 0.15;
    const dist = r + 330 + rnd() * 330;
    const s = 150 + rnd() * 170;
    mounts.push({ x: cx + Math.cos(a) * dist, y: -4, z: cz + Math.sin(a) * dist, sx: s, sy: 110 + rnd() * 170, sz: s, rot: rnd() * 6.3 });
  }
  const mm = instanced(mountGeo, mat, mounts, false);
  group.add(mm);
}

function addClouds(group: THREE.Group, tr: Track, rnd: () => number, color: number) {
  const [cx, cz] = trackCenter(tr);
  const mat = new THREE.MeshBasicMaterial({ color, fog: false, transparent: true, opacity: 0.9 });
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const items: Inst[] = [];
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2, dist = 500 + rnd() * 700, h = 190 + rnd() * 160;
    const bx = cx + Math.cos(a) * dist, bz = cz + Math.sin(a) * dist;
    const n = 3 + Math.floor(rnd() * 4);
    for (let k = 0; k < n; k++) {
      const s = 40 + rnd() * 50;
      items.push({ x: bx + (k - n / 2) * 55 + rnd() * 20, y: h + rnd() * 14, z: bz + rnd() * 40, sx: s * 1.5, sy: s * 0.42, sz: s, rot: rnd() * 6 });
    }
  }
  group.add(instanced(geo, mat, items, false));
}

function addCity(group: THREE.Group, tr: Track, rnd: () => number) {
  // --- buildings: merged boxes, UVs by dimensions (windows 3 × 3 m)
  const tints = ['#ffd58a', '#8ad8ff', '#ff8ad0'];
  const buckets = tints.map(() => ({ pos: [] as number[], uv: [] as number[], nor: [] as number[] }));
  const addBox = (b: (typeof buckets)[number], cx: number, cz: number, w: number, d: number, h: number, rot: number) => {
    const c = Math.cos(rot), s = Math.sin(rot);
    const P = (lx: number, y: number, lz: number) => [cx + lx * c + lz * s, y, cz - lx * s + lz * c];
    const face = (a: number[], bq: number[], cq: number[], dq: number[], nx: number, nz: number, uw: number, vh: number) => {
      // a,b at the bottom; c,d at the top
      const N = [nx * c + nz * s, 0, -nx * s + nz * c];
      b.pos.push(...a, ...bq, ...cq, ...a, ...cq, ...dq);
      b.uv.push(0, 0, uw, 0, uw, vh, 0, 0, uw, vh, 0, vh);
      for (let i = 0; i < 6; i++) b.nor.push(...N);
    };
    const uw = Math.max(1, Math.round(w / 3)) / 4, ud = Math.max(1, Math.round(d / 3)) / 4, vh = Math.max(1, Math.round(h / 3)) / 4;
    const x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2;
    face(P(x0, 0, z1), P(x1, 0, z1), P(x1, h, z1), P(x0, h, z1), 0, 1, uw, vh);
    face(P(x1, 0, z0), P(x0, 0, z0), P(x0, h, z0), P(x1, h, z0), 0, -1, uw, vh);
    face(P(x1, 0, z1), P(x1, 0, z0), P(x1, h, z0), P(x1, h, z1), 1, 0, ud, vh);
    face(P(x0, 0, z0), P(x0, 0, z1), P(x0, h, z1), P(x0, h, z0), -1, 0, ud, vh);
    // the roof (the dark corner of the texture)
    b.pos.push(...P(x0, h, z1), ...P(x1, h, z1), ...P(x1, h, z0), ...P(x0, h, z1), ...P(x1, h, z0), ...P(x0, h, z0));
    for (let i = 0; i < 6; i++) { b.uv.push(0.01, 0.01); b.nor.push(0, 1, 0); }
  };
  const antennas: { x: number; y: number; z: number; size: number; color: THREE.Color }[] = [];
  const GRID = 30;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < tr.n; i++) {
    minX = Math.min(minX, tr.x[i]); maxX = Math.max(maxX, tr.x[i]);
    minZ = Math.min(minZ, tr.z[i]); maxZ = Math.max(maxZ, tr.z[i]);
  }
  const M = 240;
  for (let gx = Math.floor((minX - M) / GRID); gx <= Math.ceil((maxX + M) / GRID); gx++) {
    for (let gz = Math.floor((minZ - M) / GRID); gz <= Math.ceil((maxZ + M) / GRID); gz++) {
      const x = gx * GRID + (rnd() - 0.5) * 6, z = gz * GRID + (rnd() - 0.5) * 6;
      const w = 14 + rnd() * 11, d = 14 + rnd() * 11;
      const dist = distToTrack(tr, x, z, 3);
      if (dist < tr.wallDist + 4 + Math.hypot(w, d) / 2) continue;
      if (dist > 70 && rnd() < 0.35) continue;
      const tall = rnd() < 0.18;
      const h = Math.round((12 + rnd() * 26 + (tall ? 40 + rnd() * 50 : 0) + Math.min(40, dist * 0.12)) / 3) * 3;
      const k = Math.floor(rnd() * tints.length);
      addBox(buckets[k], x, z, w, d, h, 0);
      if (tall) antennas.push({ x, y: h + 3, z, size: 6, color: new THREE.Color(3, 0.2, 0.2) });
    }
  }
  buckets.forEach((b, k) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    const t = buildingTexture(100 + k * 7, tints[k]);
    const mat = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 1.25, roughness: 0.55, metalness: 0.35 });
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    group.add(m);
  });

  // --- street lamps with light cones on the road
  const poles: Inst[] = [];
  const pools: Inst[] = [];
  const glows: { x: number; y: number; z: number; size: number; color: THREE.Color }[] = [...antennas];
  const warm = new THREE.Color(3.0, 1.9, 0.9);
  for (let i = 0, k = 0; i < tr.n; i += 13, k++) {
    const side = k % 2 ? 1 : -1;
    const off = side * (tr.wallDist + 1.3);
    const px = tr.x[i] + tr.nx[i] * off, pz = tr.z[i] + tr.nz[i] * off;
    const rot = Math.atan2(tr.nx[i] * -side, tr.nz[i] * -side); // the arm points over the road
    poles.push({ x: px, y: tr.y[i], z: pz, sx: 1, sy: 1, sz: 1, rot });
    const lx = tr.x[i] + tr.nx[i] * (off - side * 2.6), lz = tr.z[i] + tr.nz[i] * (off - side * 2.6);
    glows.push({ x: lx, y: tr.y[i] + 7.4, z: lz, size: 5.5, color: warm });
    pools.push({ x: tr.x[i] + tr.nx[i] * side * tr.halfWidth * 0.45, y: tr.y[i] + 0.07, z: tr.z[i] + tr.nz[i] * side * tr.halfWidth * 0.45, sx: 13, sy: 1, sz: 13, rot: 0 });
  }
  const poleGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.1, 0.14, 7.6, 6).translate(0, 3.8, 0),
    new THREE.BoxGeometry(0.12, 0.12, 2.8).translate(0, 7.55, 1.3),
    new THREE.BoxGeometry(0.34, 0.1, 0.7).translate(0, 7.46, 2.5),
  ])!;
  group.add(instanced(poleGeo, new THREE.MeshStandardMaterial({ color: 0x30333c, metalness: 0.8, roughness: 0.5 }), poles, false));
  // pools of light on the roadway
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g2 = c.getContext('2d')!;
  const gr = g2.createRadialGradient(64, 64, 2, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g2.fillStyle = gr; g2.fillRect(0, 0, 128, 128);
  const poolTex = new THREE.CanvasTexture(c);
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: 0xffb46a, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const pm = instanced(poolGeo, poolMat, pools, false);
  pm.renderOrder = 2;
  group.add(pm);
  group.add(makeGlowPoints(glows));

  // --- stars
  const stars: { x: number; y: number; z: number; size: number; color: THREE.Color; alpha: number }[] = [];
  for (let i = 0; i < 700; i++) {
    const a = rnd() * Math.PI * 2, e = 0.08 + rnd() * 1.4;
    stars.push({ x: Math.cos(a) * Math.cos(e) * 1500, y: Math.sin(e) * 1500, z: Math.sin(a) * Math.cos(e) * 1500, size: 7 + rnd() * 11, color: new THREE.Color(1.6, 1.7, 2.2), alpha: 0.4 + rnd() * 0.6 });
  }
  const sp = makeGlowPoints(stars);
  (sp.material as THREE.ShaderMaterial).fog = false;
  sp.renderOrder = -9;
  group.add(sp);
}

// ---------------------------------------------------------------- the airport

function addAirport(group: THREE.Group, tr: Track, rnd: () => number) {
  const concrete = new THREE.MeshStandardMaterial({ color: 0x53565c, roughness: 0.95, metalness: 0.03 });
  // the slabs of the parking garage: a different material for the floor and for the underside (the ceiling of the floor below).
  // The underside glows faintly, so the high ceiling above the roadway is not a black hole.
  const slabTopMat = new THREE.MeshStandardMaterial({ color: 0x5c5e61, roughness: 0.95, metalness: 0.03 });
  const slabBottomMat = new THREE.MeshStandardMaterial({ color: 0x7b786e, roughness: 0.95, metalness: 0.02, emissive: 0x4a463c, emissiveIntensity: 1 });
  const slabMats = [concrete, concrete, slabTopMat, slabBottomMat, concrete, concrete];
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x232830, roughness: 0.68, metalness: 0.55 });
  const glows: { x: number; y: number; z: number; size: number; color: THREE.Color; alpha?: number }[] = [];
  const pools: Inst[] = [];
  const warm = new THREE.Color(2.6, 1.45, 0.55);
  const cool = new THREE.Color(0.55, 0.85, 2.5);
  const red = new THREE.Color(3.4, 0.2, 0.1);
  const white = new THREE.Color(2.6, 2.2, 1.6);
  const box = new THREE.BoxGeometry(1, 1, 1);

  // --- the terminal: a long hall with lit windows and a sign
  const winTex = buildingTexture(311, '#ffb066');
  winTex.repeat.set(14, 2);
  const termMat = new THREE.MeshStandardMaterial({
    map: winTex, emissiveMap: winTex, emissive: 0xffffff, emissiveIntensity: 1.0,
    roughness: 0.6, metalness: 0.3,
  });
  // the hall lies west of the track, which runs past the terminal into the garage, so it does not drive into it
  const hall = new THREE.Mesh(new THREE.BoxGeometry(160, 15, 42), termMat);
  hall.position.set(-10, 7.5, -58);
  hall.castShadow = true;
  hall.receiveShadow = true;
  group.add(hall);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(168, 1.3, 49), darkMetal);
  roof.position.set(-10, 15.3, -58);
  roof.castShadow = true;
  group.add(roof);
  // the glazed ground floor and the sign above it
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x111820, emissive: 0xffc07a, emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.45 });
  const front = new THREE.Mesh(new THREE.BoxGeometry(148, 5.4, 0.8), glassMat);
  front.position.set(-10, 5.4, -36.4);
  group.add(front);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 5.5),
    new THREE.MeshBasicMaterial({ map: bannerTexture('RON BURBLE', 'AIRPORT · TERMINAL 2'), toneMapped: false }),
  );
  // the sign stands on the roof, so it can be seen over the raised approach road too
  sign.position.set(-10, 18.7, -36.2);
  group.add(sign);
  // the canopy in front of the hall + its posts
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(152, 0.55, 8), darkMetal);
  canopy.position.set(-10, 9.2, -31.4);
  canopy.castShadow = true;
  group.add(canopy);
  const posts: Inst[] = [];
  for (let x = -80; x <= 60; x += 20) posts.push({ x, y: 4.6, z: -28, sx: 0.45, sy: 9.2, sz: 0.45, rot: 0 });
  group.add(instanced(box, concrete, posts, false));
  for (let x = -75; x <= 65; x += 20) glows.push({ x, y: 9.7, z: -31, size: 2.6, color: warm });

  // --- the control tower (between the terminal and the parking garage)
  const towerX = 90, towerZ = -100;
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(7, 31, 7), concrete);
  shaft.position.set(towerX, 15.5, towerZ);
  shaft.castShadow = true;
  group.add(shaft);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(13, 5.5, 13), glassMat);
  cab.position.set(towerX, 33.7, towerZ);
  cab.castShadow = true;
  group.add(cab);
  const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.8, 14.4), darkMetal);
  cabRoof.position.set(towerX, 36.8, towerZ);
  group.add(cabRoof);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 7, 6), darkMetal);
  antenna.position.set(towerX, 40.7, towerZ);
  group.add(antenna);
  glows.push({ x: towerX, y: 44.6, z: towerZ, size: 4.2, color: red });
  glows.push({ x: towerX, y: 33.7, z: towerZ + 6.7, size: 2.4, color: cool });

  // --- the parking garage the track runs through: three open floors, two inner hairpins
  // and an exit onto the roof. The floors are 6 m apart, so the hall has a high ceiling.
  const gx0 = 150, gx1 = 290, gz0 = -228, gz1 = -42;
  const L1 = 10, L2 = 16, L3 = 22;
  const slab = (x0: number, x1: number, z0: number, z1: number, y: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.8, z1 - z0), slabMats);
    m.position.set((x0 + x1) / 2, y - 0.4, (z0 + z1) / 2);
    m.receiveShadow = true;
    m.castShadow = true;
    group.add(m);
  };
  // slabs with openings above the hairpins – so the ramp between floors never goes through a ceiling
  for (const y of [L1, L2]) {
    slab(gx0, gx1, gz0, -222, y);
    slab(gx0, 164, -222, -164, y);
    slab(236, gx1, -222, -164, y);
    slab(gx0, gx1, -164, gz1, y);
  }
  slab(gx0, gx1, gz0, -118, L3);
  slab(gx0, 204, -118, -45, L3);
  slab(276, gx1, -118, -45, L3);
  slab(gx0, gx1, -45, gz1, L3);

  // parapets all around, so you can see out into the night from a floor and the building holds its shape
  for (const y of [L1, L2, L3]) {
    for (const x of [gx0, gx1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.15, gz1 - gz0), concrete);
      wall.position.set(x, y + 0.58, (gz0 + gz1) / 2);
      group.add(wall);
    }
    for (const z of [gz0, gz1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(gx1 - gx0, 1.15, 0.4), concrete);
      wall.position.set((gx0 + gx1) / 2, y + 0.58, z);
      group.add(wall);
    }
  }

  // the facade: bands of slabs and pillars around the perimeter, so a multi-storey building is visible from afar.
  // Anything that would stand in the track's way is left out – the plan distance decides,
  // because the track runs through the building at several heights.
  const nearTrack = (x: number, z: number) => distToTrack(tr, x, z, 4) < 17;
  const facade: Inst[] = [];
  const faces: { x: number; z: number; alongX: boolean; from: number; to: number }[] = [
    { x: (gx0 + gx1) / 2, z: gz0, alongX: true, from: gx0, to: gx1 },
    { x: (gx0 + gx1) / 2, z: gz1, alongX: true, from: gx0, to: gx1 },
    { x: gx0, z: (gz0 + gz1) / 2, alongX: false, from: gz0, to: gz1 },
    { x: gx1, z: (gz0 + gz1) / 2, alongX: false, from: gz0, to: gz1 },
  ];
  for (const f of faces) {
    for (let t = f.from + 6; t < f.to; t += 12) {
      const px = f.alongX ? t : f.x, pz = f.alongX ? f.z : t;
      if (!nearTrack(px, pz)) facade.push({ x: px, y: (L3 + 1.6) / 2, z: pz, sx: f.alongX ? 0.9 : 1.4, sy: L3 + 1.6, sz: f.alongX ? 1.4 : 0.9, rot: 0 });
      for (const lvl of [L1 - 0.6, L2 - 0.6, L3 - 0.6]) {
        if (nearTrack(px, pz)) continue;
        facade.push({ x: px, y: lvl, z: pz, sx: f.alongX ? 11.4 : 0.7, sy: 1.05, sz: f.alongX ? 0.7 : 11.4, rot: 0 });
      }
      // light from inside, so you can see from outside that something is lit in the buildings
      for (const lvl of [L1 + 0.6, L2 + 0.6, L3 + 0.6]) {
        if (nearTrack(px, pz)) continue;
        glows.push({
          x: px - (f.alongX ? 0 : 2.5), y: lvl, z: pz - (f.alongX ? 2.5 : 0),
          size: 2.6, color: new THREE.Color(2.0, 1.6, 1.05), alpha: 0.45,
        });
      }
    }
  }
  group.add(instanced(box, concrete, facade, true));

  // the roof of the parking garage: air conditioning, vent stacks and a lift housing,
  // so it does not look like an empty concrete slab up there
  const roofUnits: Inst[] = [];
  const roofVents: { x: number; y: number; z: number }[] = [];
  for (let rx = 162; rx <= 284; rx += 17) {
    for (let rz = -218; rz <= -56; rz += 21) {
      if (nearTrack(rx, rz)) continue;
      const k = Math.abs(Math.sin(rx * 0.13 + rz * 0.07));
      if (k < 0.42) continue;
      roofUnits.push({ x: rx, y: L3 + 0.75, z: rz, sx: 3.2, sy: 1.5, sz: 2.4, rot: k * 1.2 });
      if (k > 0.72) roofVents.push({ x: rx + 4.5, y: L3 + 0.6, z: rz + 3.5 });
    }
  }
  group.add(instanced(box, darkMetal, roofUnits, true));
  if (roofVents.length) {
    const ventGeo = new THREE.CylinderGeometry(0.6, 0.6, 1.4, 10);
    const vents = new THREE.InstancedMesh(ventGeo, darkMetal, roofVents.length);
    const d = new THREE.Object3D();
    roofVents.forEach((v, i) => { d.position.set(v.x, v.y, v.z); d.updateMatrix(); vents.setMatrixAt(i, d.matrix); });
    group.add(vents);
  }
  // the stairwell housing on the roof
  const hut = new THREE.Mesh(new THREE.BoxGeometry(7, 3.2, 5), concrete);
  hut.position.set(166, L3 + 1.6, -66);
  hut.castShadow = true;
  group.add(hut);
  glows.push({ x: 166, y: L3 + 1.2, z: -68.6, size: 2.6, color: warm, alpha: 0.7 });

  // columns: only in the strips between the lanes, so the hall stays open to see through; they stand on the edges of the bays.
  // Nothing stands in the atrium of a hairpin – the hole in the slab is meant to stay open.
  const cols: Inst[] = [];
  const inAtrium = (x: number, z: number) =>
    (x > 162 && x < 238 && z > -224 && z < -162) || (x > 202 && x < 278 && z > -120 && z < -43);
  for (const cx of [158, 200, 240, 282]) {
    for (let cz = -214; cz <= -52; cz += 27) {
      if (nearTrack(cx, cz) || inAtrium(cx, cz)) continue;
      cols.push({ x: cx, y: (L3 + 0.6) / 2, z: cz, sx: 1.1, sy: L3 + 0.6, sz: 1.1, rot: 0 });
    }
  }
  group.add(instanced(box, concrete, cols, true));

  // ceiling strip lights in the high ceiling – only above the horizontal floors, the ceiling of floor 3 is the sky
  const fixtures: Inst[] = [];
  for (let i = 0; i < tr.n; i += 4) {
    const px = tr.x[i], pz = tr.z[i], py = tr.y[i];
    if (px < gx0 + 2 || px > gx1 - 2 || pz < gz0 + 2 || pz > gz1 - 2) continue;
    const lvl = Math.abs(py - L1) < 0.35 ? L1 : Math.abs(py - L2) < 0.35 ? L2 : 0;
    if (!lvl) continue;
    const y = lvl + 5.05;
    const rot = Math.atan2(tr.tx[i], tr.tz[i]);
    for (const s of [-5.2, 5.2]) {
      fixtures.push({ x: px + tr.nx[i] * s, y, z: pz + tr.nz[i] * s, sx: 0.3, sy: 0.12, sz: 4.2, rot });
      glows.push({
        x: px + tr.nx[i] * s, y: y - 0.14, z: pz + tr.nz[i] * s,
        size: 2.3, color: new THREE.Color(2.3, 2.0, 1.5), alpha: 0.65,
      });
    }
  }
  group.add(instanced(box, new THREE.MeshBasicMaterial({ color: 0xfff2d2, toneMapped: false }), fixtures, false));

  // red lights on the corners of the roof
  const beacons: Inst[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const bx = sx < 0 ? gx0 + 1 : gx1 - 1, bz = sz < 0 ? gz0 + 1 : gz1 - 1;
    beacons.push({ x: bx, y: L3 + 1.2, z: bz, sx: 0.35, sy: 3.0, sz: 0.35, rot: 0 });
    glows.push({ x: bx, y: L3 + 2.9, z: bz, size: 3.4, color: red });
  }
  group.add(instanced(box, darkMetal, beacons, false));

  // the lip of the drop ramp: warning lights, so you can see from afar where the track falls away
  let lipI = 0;
  for (let i = 0; i < tr.n; i++) if (tr.y[i] > tr.y[lipI]) lipI = i;
  const lipY = tr.y[lipI];
  for (const s of [-1, 1]) {
    glows.push({ x: tr.x[lipI] + s * 9.5, y: lipY + 0.8, z: tr.z[lipI], size: 4.2, color: red });
    glows.push({ x: tr.x[lipI] + s * 10.5, y: lipY + 0.1, z: tr.z[lipI] + 8, size: 3.0, color: warm });
  }
  // a hatched threshold on the lip of the ramp
  if (lipY > 5) {
    const stripe = new THREE.Mesh(
      new THREE.PlaneGeometry(tr.def.width - 1.5, 6).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: hazardTexture() }),
    );
    stripe.position.set(tr.x[lipI] - tr.tx[lipI] * 2.4, lipY + 0.05, tr.z[lipI] - tr.tz[lipI] * 2.4);
    stripe.rotation.y = Math.atan2(tr.tx[lipI], tr.tz[lipI]);
    stripe.renderOrder = 1;
    group.add(stripe);
  }

  // --- the open floors: low walls, pipework, arrows, bays and parked cars.
  // In the hairpins the walls stay up to the ceiling (on the second one above the roof), so the ramp really
  // runs inside the building. On the straights there is only a low wall and you can see across the whole floor.
  const inGarage = (i: number) =>
    tr.x[i] > gx0 + 1 && tr.x[i] < gx1 - 1 && tr.z[i] > gz0 + 1 && tr.z[i] < gz1 - 1 && tr.y[i] > 8.5;
  const runs: [number, number][] = [];
  for (let i = 0; i < tr.n; i++) {
    if (!inGarage(i)) continue;
    const last = runs[runs.length - 1];
    if (last && last[1] === i - 1) last[1] = i;
    else runs.push([i, i]);
  }
  const wallMat = new THREE.MeshStandardMaterial({
    map: garageWallTexture(), roughness: 0.94, metalness: 0.02, side: THREE.DoubleSide,
    emissive: 0x40382a, emissiveIntensity: 0.4,
  });
  const shaftTop = (i: number) => {
    const y = tr.y[i];
    if (y > L1 + 0.2 && y < L2 - 0.2) return L3 - 0.35;
    if (y > L2 + 0.2 && y < L3 - 0.2) return L3 + 0.95;
    return 0;
  };
  const ductMat = new THREE.MeshStandardMaterial({ color: 0x3c4046, roughness: 0.7, metalness: 0.4, side: THREE.DoubleSide });
  const arrowMat = new THREE.MeshBasicMaterial({ map: arrowTexture(), transparent: true, opacity: 0.42, depthWrite: false });
  const arrowGeo = new THREE.PlaneGeometry(3.4, 7.2).rotateX(-Math.PI / 2);

  // a pillar stands at the ends of the tall shaft walls, so a wall does not end in an open edge
  const shaftPier = (i: number, top: number) => {
    for (const s of [-1, 1]) {
      const off = s * (tr.wallDist + 0.12);
      const h = Math.max(1, top - tr.y[i]) + 0.25;
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.55, h, 1.3), concrete);
      p.position.set(tr.x[i] + tr.nx[i] * off, tr.y[i] + h / 2 - 0.1, tr.z[i] + tr.nz[i] * off);
      p.rotation.y = Math.atan2(tr.tx[i], tr.tz[i]);
      p.castShadow = true;
      group.add(p);
    }
  };

  for (const [a0, b0] of runs) {
    let a = a0;
    while (a <= b0) {
      const tall = shaftTop(a) > 0;
      let b = a;
      while (b + 1 <= b0 && (shaftTop(b + 1) > 0) === tall) b++;
      if (tall) {
        const top = shaftTop(a);
        for (const s of [-1, 1]) {
          const off = s * (tr.wallDist + 0.12);
          const wall = new THREE.Mesh(trackRibbon(tr, a, b, off, 0.15, off, 0, 9, true, () => top), wallMat);
          wall.receiveShadow = true;
          group.add(wall);
        }
        shaftPier(a, top);
        shaftPier(b, top);
      } else {
        for (const s of [-1, 1]) {
          const off = s * (tr.wallDist + 0.12);
          const wall = new THREE.Mesh(trackRibbon(tr, a, b, off, 0.1, off, 1.25, 9, true), wallMat);
          wall.receiveShadow = true;
          wall.castShadow = true;
          group.add(wall);
        }
      }
      a = b + 1;
    }

    // pipework under the ceiling and arrows on the floor only on the horizontal floors
    let k = a0;
    while (k <= b0) {
      const lvl = Math.abs(tr.y[k] - L1) < 0.4 ? L1 : Math.abs(tr.y[k] - L2) < 0.4 ? L2 : 0;
      if (!lvl) { k++; continue; }
      let e = k;
      while (e < b0 && Math.abs(tr.y[e + 1] - lvl) < 0.4) e++;
      if (e - k > 3) {
        for (const d of [-7.0, 7.0]) {
          const y0 = lvl + 4.5;
          group.add(new THREE.Mesh(trackRibbon(tr, k, e, d - 0.5, y0, d + 0.5, y0, 10), ductMat));
          for (const s of [-1, 1]) {
            group.add(new THREE.Mesh(trackRibbon(tr, k, e, d + s * 0.5, y0, d + s * 0.5, y0 + 0.55, 10), ductMat));
          }
        }
      }
      for (let i = k + 2; i <= e - 2; i += 9) {
        const arrow = new THREE.Mesh(arrowGeo, arrowMat);
        arrow.position.set(tr.x[i], tr.y[i] + 0.05, tr.z[i]);
        arrow.rotation.y = Math.atan2(tr.tx[i], tr.tz[i]) + Math.PI;
        arrow.renderOrder = 2;
        group.add(arrow);
      }
      k = e + 1;
    }
  }

  // --- parked cars and white bays on the first two floors.
  // The rows stand along the sides of the lanes (x = 158/200/240/282) and the cars face nose-in to the aisle.
  const nearTrackAt = (x: number, z: number, y: number) => {
    for (let i = 0; i < tr.n; i += 3) {
      if (Math.abs(tr.y[i] - y) > 3.2) continue;
      const dx = tr.x[i] - x, dz = tr.z[i] - z;
      if (dx * dx + dz * dz < 15.5 * 15.5) return true;
    }
    return false;
  };
  const stallGeo = new THREE.PlaneGeometry(5.2, 0.14).rotateX(-Math.PI / 2);
  const stallMat = new THREE.MeshBasicMaterial({ color: 0xd9d5c6, transparent: true, opacity: 0.32, depthWrite: false });
  const parkBodyGeo = new THREE.BoxGeometry(1.9, 0.92, 4.3).translate(0, 0.5, 0);
  const parkCabGeo = new THREE.BoxGeometry(1.66, 0.6, 2.1).translate(0, 1.22, -0.2);
  const parkBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.3 });
  const parkCabMat = new THREE.MeshStandardMaterial({ color: 0x161d24, roughness: 0.25, metalness: 0.5 });
  const stalls: Inst[] = [], parkBody: Inst[] = [], parkCab: Inst[] = [];
  const carColors = [0x8d1f22, 0x1c3a63, 0x3d444d, 0xb9b4a6, 0x2c4a34, 0x6a3c20, 0x9aa2ad];
  const slabHole = (y: number, x: number, z: number) =>
    (y === L1 || y === L2) && x > 164 && x < 236 && z > -222 && z < -164;
  for (const lvl of [L1, L2]) {
    for (const rx of [158, 200, 240, 282]) {
      for (let z = -214; z <= -54; z += 5.4) {
        if (slabHole(lvl, rx, z) || nearTrackAt(rx, z, lvl)) continue;
        stalls.push({ x: rx, y: lvl + 0.02, z, sx: 1, sy: 1, sz: 1, rot: 0 });
        const cz = z + 2.7;
        if (rnd() < 0.45) continue;
        if (slabHole(lvl, rx, cz) || nearTrackAt(rx, cz, lvl)) continue;
        const c = carColors[Math.floor(rnd() * carColors.length)];
        const rot = rnd() < 0.5 ? Math.PI / 2 : -Math.PI / 2;
        parkBody.push({ x: rx, y: lvl, z: cz, sx: 1, sy: 1, sz: 1, rot, color: new THREE.Color(c) });
        parkCab.push({ x: rx, y: lvl, z: cz, sx: 1, sy: 1, sz: 1, rot });
      }
    }
  }
  group.add(instanced(stallGeo, stallMat, stalls, false));
  group.add(instanced(parkBodyGeo, parkBodyMat, parkBody, true));
  group.add(instanced(parkCabGeo, parkCabMat, parkCab, false));

  // lights in the hairpin shafts – so you can see inside the building and the ramp is not a black hole
  for (let i = 0; i < tr.n; i += 4) {
    const y = tr.y[i];
    const inShaft = (y > L1 + 0.4 && y < L2 - 0.4) || (y > L2 + 0.4 && y < L3 - 0.4);
    if (!inShaft) continue;
    for (const s of [-1, 1]) {
      glows.push({
        x: tr.x[i] + tr.nx[i] * s * (tr.wallDist - 0.5), y: y + 2.7, z: tr.z[i] + tr.nz[i] * s * (tr.wallDist - 0.5),
        size: 2.4, color: new THREE.Color(2.1, 1.75, 1.2), alpha: 0.6,
      });
    }
  }

  // --- hangars in the inner area of the airport
  const hangarRoofMat = new THREE.MeshStandardMaterial({ color: 0x3a404a, roughness: 0.6, metalness: 0.5 });
  const bodyGeo = new THREE.BoxGeometry(70, 14, 44).translate(0, 7, 0);
  const roofGeo = new THREE.CylinderGeometry(22, 22, 70, 18).rotateZ(Math.PI / 2).scale(1, 0.62, 1).translate(0, 13.5, 0);
  for (const [hx, hz, rot] of [[-115, 240, 0.12], [-30, 280, -0.18], [-195, 330, 0.42]] as [number, number, number][]) {
    const h = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, darkMetal);
    body.castShadow = true; body.receiveShadow = true;
    const hroof = new THREE.Mesh(roofGeo, hangarRoofMat);
    hroof.castShadow = true;
    h.add(body, hroof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(40, 10, 0.7), new THREE.MeshStandardMaterial({ color: 0x171b21, roughness: 0.8, metalness: 0.3 }));
    door.position.set(0, 5, 22.4);
    h.add(door);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(42, 0.5, 0.4), new THREE.MeshBasicMaterial({ color: 0xffb266, toneMapped: false }));
    strip.position.set(0, 10.6, 22.6);
    h.add(strip);
    h.position.set(hx, 0, hz);
    h.rotation.y = rot;
    group.add(h);
    glows.push({ x: hx, y: 11, z: hz, size: 3.2, color: warm });
  }

  // --- parked-up airliners
  const planeMat = new THREE.MeshStandardMaterial({ color: 0xb9bec6, metalness: 0.45, roughness: 0.45 });
  const planeDark = new THREE.MeshStandardMaterial({ color: 0x3a3f48, metalness: 0.6, roughness: 0.4 });
  const windowMat = new THREE.MeshBasicMaterial({ color: 0xffcf88, toneMapped: false });
  const makePlane = (x: number, z: number, rot: number, s: number) => {
    const g = new THREE.Group();
    const fus = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 30, 14), planeMat);
    fus.rotation.x = Math.PI / 2;
    fus.castShadow = true;
    g.add(fus);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(2.2, 4.2, 14), planeMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 17.1;
    g.add(nose);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(2.2, 4.6, 14), planeMat);
    tail.rotation.x = -Math.PI / 2;
    tail.position.z = -17.2;
    g.add(tail);
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(17, 0.5, 7), planeMat);
      wing.position.set(sx * 9.2, -1.4, -1.5);
      wing.rotation.y = sx * 0.22;
      wing.castShadow = true;
      g.add(wing);
      const eng = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 4.2, 10).rotateX(Math.PI / 2), planeDark);
      eng.position.set(sx * 7.5, -2.4, 0.5);
      g.add(eng);
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 24), windowMat);
      win.position.set(sx * 2.16, 0.75, 0);
      g.add(win);
    }
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6.4, 5.4), planeMat);
    fin.position.set(0, 2.7, -12.8);
    g.add(fin);
    const stab = new THREE.Mesh(new THREE.BoxGeometry(11, 0.4, 3.2), planeMat);
    stab.position.set(0, 0.5, -15.8);
    g.add(stab);
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    g.scale.setScalar(s);
    group.add(g);
    glows.push({ x, y: 1.4, z, size: 2.6, color: white });
  };
  makePlane(185, 62, -0.15, 1);
  makePlane(-8, 566, 0.32, 1.12);

  // --- apron floodlight masts
  const mastGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.32, 0.5, 25, 8).translate(0, 12.5, 0),
    new THREE.BoxGeometry(5.2, 1.5, 1.4).translate(0, 25.2, 0),
  ])!;
  const masts: Inst[] = [];
  for (const [mx, mz, rot] of [[178, 18, 0.4], [-6, -18, -0.5], [150, 250, 0.2], [-150, 372, 1.2], [-330, 118, 2.1], [-64, 500, 0.8]] as [number, number, number][]) {
    masts.push({ x: mx, y: 0, z: mz, sx: 1, sy: 1, sz: 1, rot });
    glows.push({ x: mx, y: 25.6, z: mz, size: 9, color: warm });
    pools.push({ x: mx, y: 0.03, z: mz, sx: 46, sy: 1, sz: 46, rot: 0 });
  }
  group.add(instanced(mastGeo, darkMetal, masts, false));

  // --- runway / taxiway edge lights along the whole track
  for (let i = 0; i < tr.n; i += 4) {
    const side = (i / 4) % 2 ? 1 : -1;
    const off = side * (tr.wallDist + 0.7);
    const px = tr.x[i] + tr.nx[i] * off, pz = tr.z[i] + tr.nz[i] * off;
    const onRunway = tr.z[i] > 355 && tr.y[i] < 0.6;
    glows.push({
      x: px, y: tr.y[i] + 1.1, z: pz,
      size: onRunway ? 3.1 : 2.0,
      color: onRunway ? white : tr.y[i] > 1 ? cool : warm,
    });
  }

  // --- pools of light on the ground (the same technique as the night city)
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g2 = c.getContext('2d')!;
  const gr = g2.createRadialGradient(64, 64, 2, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g2.fillStyle = gr; g2.fillRect(0, 0, 128, 128);
  const poolTex = new THREE.CanvasTexture(c);
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: 0xffb46a, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const pm = instanced(poolGeo, poolMat, pools, false);
  pm.renderOrder = 2;
  group.add(pm);

  // --- the airport horizon: low terminals and hangars, a distant runway, beacons and aircraft.
  // Deliberately no tall buildings – those belong to the Night City, the airport has its own silhouette.
  const [ccx, ccz] = trackCenter(tr);
  const farMat = new THREE.MeshStandardMaterial({ color: 0x0a1219, roughness: 0.92, metalness: 0.08 });
  const far: Inst[] = [];
  for (let i = 0; i < 18; i++) {
    const a = 0.2 + (i / 18) * Math.PI * 2 + (rnd() - 0.5) * 0.12;
    const dist = 560 + rnd() * 330;
    const w = 70 + rnd() * 130, d = 34 + rnd() * 40, h = 7 + rnd() * 9;
    const bx = ccx + Math.cos(a) * dist, bz = ccz + Math.sin(a) * dist;
    far.push({ x: bx, y: 0, z: bz, sx: w, sy: h, sz: d, rot: a + Math.PI / 2 + (rnd() - 0.5) * 0.2 });
    // a lit band of windows on the side facing the track
    for (let k = -1; k <= 1; k++) {
      glows.push({
        x: bx - Math.sin(a) * k * w * 0.3, y: h * (0.45 + rnd() * 0.2), z: bz + Math.cos(a) * k * w * 0.3,
        size: 3 + rnd() * 2.5, color: new THREE.Color(1.8, 1.1, 0.5), alpha: 0.5,
      });
    }
  }
  group.add(instanced(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), farMat, far, false));

  // the distant landing strip to the north: two rows of white lights and blue taxi lines
  const runZ = ccz - 700;
  for (let x = ccx - 620; x <= ccx + 620; x += 22) {
    glows.push({ x, y: 1.2, z: runZ - 24, size: 3.0, color: white, alpha: 0.8 });
    glows.push({ x, y: 1.2, z: runZ + 24, size: 3.0, color: white, alpha: 0.8 });
    if (Math.round((x - ccx + 620) / 22) % 2 === 0) glows.push({ x, y: 0.9, z: runZ, size: 1.7, color: white, alpha: 0.55 });
  }
  for (let z = runZ - 26; z <= runZ + 26; z += 5) {
    glows.push({ x: ccx - 634, y: 1.3, z, size: 2.6, color: new THREE.Color(0.35, 2.0, 0.7), alpha: 0.8 });
    glows.push({ x: ccx + 634, y: 1.3, z, size: 2.6, color: new THREE.Color(2.2, 0.3, 0.22), alpha: 0.8 });
  }
  // blue lights along the distant taxiway to the east
  for (let z = ccz - 560; z <= ccz + 380; z += 26) {
    glows.push({ x: ccx + 720, y: 1.1, z, size: 2.4, color: new THREE.Color(0.3, 0.7, 2.4), alpha: 0.8 });
  }

  // a beacon on the horizon and red warning lights on the masts
  const farTowerX = ccx + 540, farTowerZ = ccz - 470;
  const towShaft = new THREE.Mesh(new THREE.BoxGeometry(15, 64, 15), farMat);
  towShaft.position.set(farTowerX, 32, farTowerZ);
  group.add(towShaft);
  const towCab = new THREE.Mesh(new THREE.BoxGeometry(27, 9, 27), new THREE.MeshBasicMaterial({ color: 0x22323c }));
  towCab.position.set(farTowerX, 68, farTowerZ);
  group.add(towCab);
  glows.push({ x: farTowerX, y: 80, z: farTowerZ, size: 5.5, color: red });
  glows.push({ x: farTowerX, y: 70, z: farTowerZ, size: 4.0, color: new THREE.Color(0.7, 1.4, 1.8) });
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2, d = 520 + rnd() * 320;
    glows.push({ x: ccx + Math.cos(a) * d, y: 14 + rnd() * 52, z: ccz + Math.sin(a) * d, size: 3.2, color: red, alpha: 0.75 });
  }

  // two aircraft on approach – a dark outline and mainly lights
  const addFarPlane = (x: number, y: number, z: number, rot: number) => {
    const fus = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 42, 8).rotateX(Math.PI / 2), farMat);
    fus.position.set(x, y, z);
    fus.rotation.y = rot;
    group.add(fus);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(54, 1, 9), farMat);
    wing.position.set(x, y, z);
    wing.rotation.y = rot;
    group.add(wing);
    glows.push({ x, y: y - 2.5, z, size: 4.2, color: white, alpha: 0.9 });
    glows.push({ x: x - Math.cos(rot) * 27, y, z: z + Math.sin(rot) * 27, size: 3.2, color: new THREE.Color(2.6, 0.2, 0.16) });
    glows.push({ x: x + Math.cos(rot) * 27, y, z: z - Math.sin(rot) * 27, size: 3.2, color: new THREE.Color(0.2, 2.6, 0.4) });
    glows.push({ x, y: y + 4.5, z, size: 3.0, color: red });
  };
  addFarPlane(ccx + 360, 95, ccz - 540, 0.45);
  addFarPlane(ccx - 610, 150, ccz - 780, -0.25);

  // --- stars
  const stars: { x: number; y: number; z: number; size: number; color: THREE.Color; alpha: number }[] = [];
  for (let i = 0; i < 700; i++) {
    const a = rnd() * Math.PI * 2, e = 0.06 + rnd() * 1.4;
    stars.push({ x: Math.cos(a) * Math.cos(e) * 1500, y: Math.sin(e) * 1500, z: Math.sin(a) * Math.cos(e) * 1500, size: 6 + rnd() * 9, color: new THREE.Color(1.5, 1.6, 2.1), alpha: 0.35 + rnd() * 0.55 });
  }
  const sp = makeGlowPoints(stars);
  (sp.material as THREE.ShaderMaterial).fog = false;
  sp.renderOrder = -9;
  group.add(sp);

  group.add(makeGlowPoints(glows));
}

/**
 * The bridge structure under a raised roadway: the bottom slab, the outer edges and the piers.
 * On flat tracks it bails out immediately, so the other maps never notice it.
 */
/**
 * The volcanic island – a map where most of the experience comes from the terrain, not the road.
 *
 * The heights come from the shared `TerrainField`, so a rock, a palm and a pier stand exactly where
 * they are for the physics too. Solid obstacles are not scattered here: they come from `field.obstacles`,
 * which is the very list the cars crash into.
 */
function addIsland(
  group: THREE.Group, tr: Track, rnd: () => number, ground: THREE.Mesh, field: TerrainField,
): (t: number, cx: number, cz: number) => void {
  ground.visible = false;                 // flat ground is no use here, the terrain does everything
  const box = new THREE.BoxGeometry(1, 1, 1);
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const glows: { x: number; y: number; z: number; size: number; color: THREE.Color; alpha?: number }[] = [];
  const hAt = (x: number, z: number) => field.heightAt(x, z);

  group.add(buildTerrainMesh(field));

  // ---------------------------------------------------------------- the sea
  const seaMat = new THREE.MeshStandardMaterial({
    color: 0x2e8ca6, roughness: 0.12, metalness: 0.5, transparent: true, opacity: 0.9,
  });
  const sea = new THREE.Mesh(new THREE.CircleGeometry(2800, 64).rotateX(-Math.PI / 2), seaMat);
  sea.position.set(ICX, SEA, ICZ);
  group.add(sea);
  // foam on the surf line – it is looked for where inland() changes sign
  {
    const pts: number[] = [];
    for (let k = 0; k < 1400; k++) {
      const a = (k / 1400) * Math.PI * 2;
      // we look for the surf line directly in the terrain heights, so the foam lies where the sand shows
      let lo = 200, hi = 1340;
      if (hAt(ICX + Math.cos(a) * lo, ICZ + Math.sin(a) * lo) < 0) continue;
      for (let it = 0; it < 20; it++) {
        const mid = (lo + hi) / 2;
        if (hAt(ICX + Math.cos(a) * mid, ICZ + Math.sin(a) * mid) > 0) lo = mid; else hi = mid;
      }
      const r = (lo + hi) / 2;
      pts.push(ICX + Math.cos(a) * r, 0.32, ICZ + Math.sin(a) * r);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    group.add(new THREE.Points(g, new THREE.PointsMaterial({
      color: 0xffffff, size: 4.2, transparent: true, opacity: 0.5, depthWrite: false,
    })));
  }

  // ---------------------------------------------------------------- the lava lake in the crater
  const lavaMat = new THREE.MeshStandardMaterial({
    color: 0x8a2505, emissive: 0xf74505, emissiveIntensity: 0.62, roughness: 0.72, metalness: 0,
  });
  const lake = new THREE.Mesh(new THREE.CircleGeometry(104, 40).rotateX(-Math.PI / 2), lavaMat);
  lake.position.set(VCX, LAVA, VCZ);
  group.add(lake);
  const crustMat = new THREE.MeshStandardMaterial({ color: 0x14100e, roughness: 1, flatShading: true });
  const crust: Inst[] = [];
  for (let k = 0; k < 54; k++) {
    const a = rnd() * Math.PI * 2, d = rnd() * 98;
    crust.push({ x: VCX + Math.cos(a) * d, y: LAVA + 0.12, z: VCZ + Math.sin(a) * d, sx: 12 + rnd() * 26, sy: 0.3, sz: 10 + rnd() * 22, rot: rnd() * 3 });
  }
  group.add(instanced(box, crustMat, crust, false));
  for (let k = 0; k < 26; k++) {
    const a = rnd() * Math.PI * 2, d = rnd() * 98;
    glows.push({ x: VCX + Math.cos(a) * d, y: LAVA + 2, z: VCZ + Math.sin(a) * d, size: 26 + rnd() * 20, color: new THREE.Color(3, 1.1, 0.25), alpha: 0.5 });
  }

  // ---------------------------------------------------------------- the glowing gorge under the jump
  const channelMat = new THREE.MeshStandardMaterial({
    color: 0x7d2104, emissive: 0xf03c04, emissiveIntensity: 0.55, roughness: 0.75,
  });
  {
    const c = CHANNEL;
    const slabs: Inst[] = [], scab: Inst[] = [];
    for (let x = c.x0; x < c.x1; x += 24) {
      const y = channelLava(x + 12);
      // the lava lies only where the gorge is really cut in: the floor below the surface and
      // the edges above it. At the sides the gorge fades out and a slab would hang in the jungle.
      const rim = Math.min(hAt(x + 12, c.z - 40), hAt(x + 12, c.z + 40));
      if (y > rim - 3 || y < 2 || hAt(x + 12, c.z) > y - 0.5) continue;
      if (inChannel(x + 12, c.z) <= 0) continue;   // the same gorge the physics sees
      slabs.push({ x: x + 12, y, z: c.z, sx: 25, sy: 1.2, sz: c.half * 1.7, rot: 0 });
      // hardened floes drift on the surface
      for (let k = 0; k < 2; k++) {
        scab.push({
          x: x + 4 + rnd() * 16, y: y + 0.7, z: c.z + (rnd() - 0.5) * c.half * 1.3,
          sx: 4 + rnd() * 9, sy: 0.5, sz: 3 + rnd() * 7, rot: rnd() * 3,
        });
      }
      glows.push({ x: x + 12, y: y + 3, z: c.z, size: 22, color: new THREE.Color(2.4, 0.9, 0.22), alpha: 0.4 });
    }
    group.add(instanced(box, channelMat, slabs, false));
    group.add(instanced(box, new THREE.MeshStandardMaterial({ color: 0x14100e, roughness: 1, flatShading: true }), scab, false));
  }

  // ---------------------------------------------------------------- solid obstacles (shared with the physics)
  {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x6d6257, roughness: 1, flatShading: true });
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x2b2724, roughness: 1, flatShading: true });
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x356b2c, roughness: 1, flatShading: true });
    const rustMat = new THREE.MeshStandardMaterial({ color: 0x9a5a35, roughness: 0.9, metalness: 0.2 });
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x8a6240, roughness: 0.95 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a6342, roughness: 1 });
    const rocks: Inst[] = [], darks: Inst[] = [], bushes: Inst[] = [], barrels: Inst[] = [], crates: Inst[] = [], trunks: Inst[] = [];
    for (const o of field.obstacles) {
      const s = o.r;
      if (o.kind === 'rock') (o.y > 12 ? darks : rocks).push({ x: o.x, y: o.y + s * 0.55, z: o.z, sx: s * 1.15, sy: s * 1.3, sz: s * 1.15, rot: o.rot });
      else if (o.kind === 'bush') bushes.push({ x: o.x, y: o.y + s * 0.8, z: o.z, sx: s * 1.2, sy: s * 1.5, sz: s * 1.2, rot: o.rot });
      else if (o.kind === 'barrel') barrels.push({ x: o.x, y: o.y + 0.75, z: o.z, sx: s, sy: 1.5, sz: s, rot: o.rot });
      else if (o.kind === 'crate') crates.push({ x: o.x, y: o.y + s * 0.7, z: o.z, sx: s * 1.4, sy: s * 1.4, sz: s * 1.4, rot: o.rot });
      else if (o.kind === 'palm') trunks.push({ x: o.x, y: o.y + 5, z: o.z, sx: 0.6, sy: 10, sz: 0.6, rot: o.rot });
    }
    group.add(instanced(ico, rockMat, rocks, true));
    group.add(instanced(ico, blackMat, darks, true));
    group.add(instanced(ico, bushMat, bushes, true));
    group.add(instanced(new THREE.CylinderGeometry(0.6, 0.6, 1, 8), rustMat, barrels, true));
    group.add(instanced(box, crateMat, crates, true));
    group.add(instanced(new THREE.CylinderGeometry(0.42, 0.62, 1, 6), trunkMat, trunks, true));
  }

  // ---------------------------------------------------------------- palms, bushes and rocks in the landscape
  const palmTrunk = new THREE.MeshStandardMaterial({ color: 0x7a6342, roughness: 1 });
  const palmLeaf = new THREE.MeshStandardMaterial({ color: 0x2f7a34, roughness: 0.9, side: THREE.DoubleSide });
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x356b2c, roughness: 1, flatShading: true });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6d6257, roughness: 1, flatShading: true });
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x262320, roughness: 1, flatShading: true });
  /** the nearest distance from the track axis including the corridor – nothing may stand in the way */
  const roadDist = (x: number, z: number) => {
    let best = Infinity, bi = 0;
    for (let i = 0; i < tr.n; i += 2) {
      const d = (tr.x[i] - x) ** 2 + (tr.z[i] - z) ** 2;
      if (d < best) { best = d; bi = i; }
    }
    return Math.sqrt(best) - tr.corridor[bi] + tr.wallDist;
  };
  // cracks in the cooled lava and clinker around the crater
  {
    const crackMat = new THREE.MeshStandardMaterial({ color: 0x8e2a04, emissive: 0xff5208, emissiveIntensity: 0.75, roughness: 0.8 });
    const cracks: Inst[] = [];
    for (let k = 0; k < 520; k++) {
      const x = 230 + rnd() * 330, z = 60 + rnd() * 440;
      const y = hAt(x, z);
      const rv = Math.hypot(x - VCX, z - VCZ);
      if (y < 4 || rv < 190 || rv > 440 || roadDist(x, z) < 11) continue;
      // on a slope a long flat patch would stick out into the air – cracks belong on level ground
      if (Math.abs(hAt(x + 7, z) - y) + Math.abs(hAt(x, z + 7) - y) > 2.6) continue;
      cracks.push({ x, y: y + 0.12, z, sx: 0.4 + rnd() * 1.3, sy: 0.08, sz: 5 + rnd() * 11, rot: rnd() * 3 });
      if (rnd() < 0.22) glows.push({ x, y: y + 0.8, z, size: 6, color: new THREE.Color(2.2, 0.7, 0.2), alpha: 0.4 });
    }
    group.add(instanced(box, crackMat, cracks, false));
    const cinderMat = new THREE.MeshStandardMaterial({ color: 0x15120f, roughness: 1, flatShading: true });
    const cind: Inst[] = [];
    for (let k = 0; k < 1100; k++) {
      const a = rnd() * Math.PI * 2, d = 190 + rnd() * 250;
      const x = VCX + Math.cos(a) * d, z = VCZ + Math.sin(a) * d;
      const y = hAt(x, z);
      if (y < 5 || roadDist(x, z) < 13) continue;
      cind.push({ x, y: y + 0.5, z, sx: 0.8 + rnd() * 2.4, sy: 0.6 + rnd() * 1.6, sz: 0.8 + rnd() * 2.4, rot: rnd() * 3 });
    }
    group.add(instanced(ico, cinderMat, cind, true));
  }

  {
    const trunks: Inst[] = [], leaves: Inst[] = [], bushes: Inst[] = [], stones: Inst[] = [], cinders: Inst[] = [];
    const leafGeo = new THREE.PlaneGeometry(9.5, 2.8).rotateX(Math.PI / 2).rotateZ(-0.22).translate(4.4, -0.5, 0);
    // two layers of greenery: sparse across the whole island and a dense band along the track, where it is in view
    const spots: [number, number][] = [];
    for (let k = 0; k < 6000; k++) spots.push([ICX - 1000 + rnd() * 2000, ICZ - 1000 + rnd() * 2000]);
    for (let k = 0; k < 9000; k++) {
      const i = Math.floor(rnd() * tr.n);
      const side = rnd() < 0.5 ? 1 : -1;
      const d = 22 + rnd() * rnd() * 150;
      spots.push([tr.x[i] + tr.nx[i] * d * side, tr.z[i] + tr.nz[i] * d * side]);
    }
    for (const [x, z] of spots) {
      const y = hAt(x, z);
      if (y < 1.4) continue;
      if (roadDist(x, z) < 20) continue;
      const rv = Math.hypot(x - VCX, z - VCZ);
      // on the volcano and on cooled lava only rocks grow – and nothing at all in the glowing gorge
      if (rv < 340 || lavaField(x, z) > 0.3) {
        if (rnd() < 0.3) cinders.push({ x, y: y + 0.8, z, sx: 1.4 + rnd() * 4, sy: 1 + rnd() * 2.6, sz: 1.4 + rnd() * 4, rot: rnd() * 3 });
        continue;
      }
      const slope = Math.abs(hAt(x + 6, z) - y) + Math.abs(hAt(x, z + 6) - y);
      if (slope > 8) { if (rnd() < 0.3) stones.push({ x, y: y + 1, z, sx: 2 + rnd() * 4, sy: 1.6 + rnd() * 3, sz: 2 + rnd() * 4, rot: rnd() * 3 }); continue; }
      if (y < 4.2 || rnd() < 0.42) {
        const hgt = 9 + rnd() * 8;
        trunks.push({ x, y: y + hgt / 2, z, sx: 0.55, sy: hgt, sz: 0.55, rot: (rnd() - 0.5) * 0.5 });
        for (let l = 0; l < 6; l++) leaves.push({ x, y: y + hgt, z, sx: 1, sy: 1, sz: 1, rot: (l / 6) * Math.PI * 2 + rnd() });
      } else {
        bushes.push({ x, y: y + 1.6 + rnd() * 2, z, sx: 3 + rnd() * 4, sy: 3 + rnd() * 5, sz: 3 + rnd() * 4, rot: rnd() * 3 });
      }
    }
    group.add(instanced(new THREE.CylinderGeometry(0.42, 0.62, 1, 6), palmTrunk, trunks, true));
    group.add(instanced(leafGeo, palmLeaf, leaves, false));
    group.add(instanced(ico, bushMat, bushes, true));
    group.add(instanced(ico, stoneMat, stones, true));
    group.add(instanced(ico, blackMat, cinders, true));
  }

  const wood = new THREE.MeshStandardMaterial({ color: 0x8a6240, roughness: 0.95 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x5b3f2a, roughness: 0.95 });
  const thatch = new THREE.MeshStandardMaterial({ color: 0xbe9a52, roughness: 1, flatShading: true });
  const metal = new THREE.MeshStandardMaterial({ color: 0x9aa2a8, roughness: 0.5, metalness: 0.6 });
  const rust = new THREE.MeshStandardMaterial({ color: 0x9a5a35, roughness: 0.9, metalness: 0.2 });
  const stoneOld = new THREE.MeshStandardMaterial({ color: 0x8b8a72, roughness: 1, flatShading: true });
  const warm = new THREE.Color(2.6, 1.7, 0.8);

  // ---------------------------------------------------------------- the beach: parasols, piers and a wreck
  {
    const umbrella = new THREE.ConeGeometry(3.4, 1.6, 8);
    const umbMats = [0xe8573f, 0xefc53f, 0x3fb0c8].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true }));
    const umbs: Inst[][] = umbMats.map(() => []);
    const loungers: Inst[] = [], poles: Inst[] = [], dinghy: Inst[] = [];
    let placed = 0;
    for (let k = 0; k < 2600 && placed < 70; k++) {
      const x = -520 + rnd() * 240, z = -470 + rnd() * 940;
      const y = hAt(x, z);
      if (y < 1 || y > 6 || roadDist(x, z) < 16) continue;
      umbs[k % umbMats.length].push({ x, y: y + 3.4, z, sx: 1, sy: 1, sz: 1, rot: rnd() });
      poles.push({ x, y: y + 1.7, z, sx: 0.16, sy: 3.4, sz: 0.16, rot: 0 });
      loungers.push({ x: x + 2.5, y: y + 0.35, z: z + 1.2, sx: 2.2, sy: 0.3, sz: 0.9, rot: rnd() * 3 });
      if (rnd() < 0.2) dinghy.push({ x: x - 6, y: y + 0.6, z: z + 4, sx: 5.5, sy: 1.3, sz: 2, rot: rnd() * 3 });
      placed++;
    }
    umbs.forEach((list, i) => list.length && group.add(instanced(umbrella, umbMats[i], list, true)));
    group.add(instanced(box, darkWood, poles, false));
    group.add(instanced(box, new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 0.9 }), loungers, true));
    group.add(instanced(box, wood, dinghy, true));

    // wooden groynes perpendicular to the water – they show where the fast line by the surf runs
    const groyne: Inst[] = [];
    for (let z = -430; z < 420; z += 96) {
      for (let k = 0; k < 16; k++) {
        const x = -400 - k * 1.7;
        const y = hAt(x, z);
        if (y < -2.5) break;
        groyne.push({ x, y: y + 0.9 - k * 0.02, z, sx: 0.5, sy: 2.4, sz: 0.5, rot: 0 });
      }
    }
    group.add(instanced(box, darkWood, groyne, false));

    // the lighthouse on the north-western headland
    const lx = -470, lz = -470;
    const ly = hAt(lx, lz);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 5, 26, 14), new THREE.MeshStandardMaterial({ color: 0xf0ece0, roughness: 0.9 }));
    tower.position.set(lx, ly + 13, lz);
    tower.castShadow = true;
    group.add(tower);
    for (let k = 0; k < 3; k++) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(3.9 - k * 0.25, 4.2 - k * 0.25, 3, 14), new THREE.MeshStandardMaterial({ color: 0xcf3b2a, roughness: 0.9 }));
      band.position.set(lx, ly + 4 + k * 8, lz);
      group.add(band);
    }
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 3.4, 12), new THREE.MeshStandardMaterial({ color: 0x2a2f33, roughness: 0.5, metalness: 0.6 }));
    lamp.position.set(lx, ly + 27.6, lz);
    group.add(lamp);
    const beacon = new THREE.Group();
    beacon.name = 'beacon';
    beacon.position.set(lx, ly + 27.6, lz);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(1.5, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xfff0c0, emissive: 0xffdd90, emissiveIntensity: 3 }),
    );
    bulb.position.set(1.6, 0, 0);
    beacon.add(bulb);
    group.add(beacon);
    glows.push({ x: lx, y: ly + 27.6, z: lz, size: 7, color: new THREE.Color(3, 2.6, 1.6) });

    // a shipwreck in the surf by the southern beach
    const wx = -404, wz = 300;
    const wreck = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(44, 11, 13), new THREE.MeshStandardMaterial({ color: 0x6d4a33, roughness: 1 }));
    hull.position.y = 3;
    const broken = new THREE.Mesh(new THREE.BoxGeometry(14, 9, 12), rust);
    broken.position.set(24, 4, 0);
    broken.rotation.z = 0.5;
    const mast2 = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 26, 6), darkWood);
    mast2.position.set(-6, 14, 0);
    mast2.rotation.z = 0.6;
    wreck.add(hull, broken, mast2);
    wreck.position.set(wx, hAt(wx, wz) + 1.5, wz);
    wreck.rotation.y = 1.25;
    wreck.rotation.z = 0.12;
    group.add(wreck);
  }

  // ---------------------------------------------------------------- the fishing village
  {
    const roofCols = [0xd7452f, 0x2f8fb8, 0xe0a52c, 0x3f9152, 0xc96bb0];
    const roofMats = roofCols.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, flatShading: true }));
    const roofs: Inst[][] = roofMats.map(() => []);
    const walls: Inst[] = [], stilts: Inst[] = [], stalls: Inst[] = [], barrels: Inst[] = [];
    let n = 0;
    for (let k = 0; k < 400 && n < 30; k++) {
      const x = -340 + rnd() * 250, z = -510 + rnd() * 150;
      const d = roadDist(x, z);
      if (d < 15 || d > 56) continue;
      const y = hAt(x, z);
      if (y < 1.5 || y > 30) continue;
      const w = 7 + rnd() * 5, dpt = 6 + rnd() * 4, hgt = 4 + rnd() * 2.5;
      const rot = rnd() * 3;
      walls.push({ x, y: y + hgt / 2 + 1.4, z, sx: w, sy: hgt, sz: dpt, rot });
      roofs[k % roofMats.length].push({ x, y: y + hgt + 2.4, z, sx: w * 0.82, sy: 2.6, sz: dpt * 0.82, rot });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        stilts.push({ x: x + sx * w * 0.35, y: y + 0.7, z: z + sz * dpt * 0.35, sx: 0.45, sy: 2.8, sz: 0.45, rot });
      }
      if (rnd() < 0.5) glows.push({ x, y: y + hgt + 1.2, z, size: 3.4, color: warm, alpha: 0.6 });
      if (rnd() < 0.5) {
        const sx2 = x + (rnd() - 0.5) * 14, sz2 = z + (rnd() - 0.5) * 14;
        stalls.push({ x: sx2, y: hAt(sx2, sz2) + 1.4, z: sz2, sx: 3.6, sy: 2.6, sz: 2.6, rot: rnd() * 3 });
        barrels.push({ x: sx2 + 2.5, y: hAt(sx2, sz2) + 0.7, z: sz2 + 1.5, sx: 1, sy: 1.4, sz: 1, rot: 0 });
      }
      n++;
    }
    group.add(instanced(box, wood, walls, true));
    group.add(instanced(box, darkWood, stilts, false));
    group.add(instanced(box, thatch, stalls, true));
    group.add(instanced(new THREE.CylinderGeometry(0.6, 0.6, 1, 8), rust, barrels, true));
    roofs.forEach((list, i) => list.length && group.add(instanced(new THREE.ConeGeometry(0.78, 1, 4), roofMats[i], list, true)));

    // garlands of lights above the street
    const lineMat = new THREE.MeshStandardMaterial({ color: 0x3a3630, roughness: 1 });
    for (let i = 0; i < tr.n; i++) {
      const x = tr.x[i], z = tr.z[i];
      if (x < -340 || x > -110 || z < -500 || z > -400) continue;
      if (i % 26) continue;
      const w = tr.wallDist + 3.4;
      const y = tr.y[i] + 6.4;
      for (const sgn of [1, -1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 7, 6), darkWood);
        pole.position.set(x + tr.nx[i] * w * sgn, tr.y[i] + 3.5, z + tr.nz[i] * w * sgn);
        group.add(pole);
      }
      const rope = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, w * 2), lineMat);
      rope.position.set(x, y, z);
      rope.rotation.y = Math.atan2(tr.tx[i], tr.tz[i]);
      group.add(rope);
      for (let b2 = -3; b2 <= 3; b2++) {
        const t = b2 / 3.4;
        glows.push({
          x: x + tr.nx[i] * w * t, y: y - 0.6 - 0.5 * (1 - t * t), z: z + tr.nz[i] * w * t,
          size: 2.2, color: new THREE.Color(2.8, 1.9 - Math.abs(b2) * 0.1, 0.9), alpha: 0.95,
        });
      }
    }
  }

  // ---------------------------------------------------------------- temple ruins and a waterfall in the jungle
  {
    const TX = -120, TZ = -300;
    const ty = hAt(TX, TZ);
    const steps: Inst[] = [], pillars: Inst[] = [], blocks: Inst[] = [];
    for (let k = 0; k < 5; k++) {
      const w = 34 - k * 6;
      steps.push({ x: TX, y: ty + 2 + k * 4, z: TZ, sx: w, sy: 4, sz: w, rot: 0.3 });
    }
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2, d = 30 + rnd() * 16;
      const px = TX + Math.cos(a) * d, pz = TZ + Math.sin(a) * d;
      if (roadDist(px, pz) < 16) continue;
      const hgt = 3 + rnd() * 6;
      pillars.push({ x: px, y: hAt(px, pz) + hgt / 2, z: pz, sx: 2, sy: hgt, sz: 2, rot: rnd() * 3 });
    }
    for (let k = 0; k < 40; k++) {
      const a = rnd() * Math.PI * 2, d = 24 + rnd() * 60;
      const px = TX + Math.cos(a) * d, pz = TZ + Math.sin(a) * d;
      if (roadDist(px, pz) < 15) continue;
      blocks.push({ x: px, y: hAt(px, pz) + 0.8, z: pz, sx: 2 + rnd() * 3, sy: 1.4, sz: 2 + rnd() * 3, rot: rnd() * 3 });
    }
    group.add(instanced(box, stoneOld, steps, true));
    group.add(instanced(box, stoneOld, pillars, true));
    group.add(instanced(box, stoneOld, blocks, true));
    glows.push({ x: TX, y: ty + 23, z: TZ, size: 5, color: warm, alpha: 0.6 });

    // a waterfall from the rock into a pool by the road
    const WX = 40, WZ = -300;
    const wy = hAt(WX, WZ);
    const fallMat = new THREE.MeshStandardMaterial({ color: 0xcfe6ee, roughness: 0.25, transparent: true, opacity: 0.65, side: THREE.DoubleSide });
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(13, 34), fallMat);
    fall.position.set(WX, wy + 6, WZ);
    group.add(fall);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(17, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3f9fae, roughness: 0.15, metalness: 0.4 }));
    pool.position.set(WX, wy - 10.4, WZ + 12);
    group.add(pool);
    for (let k = 0; k < 8; k++) {
      glows.push({ x: WX + (rnd() - 0.5) * 14, y: wy - 10 + rnd() * 5, z: WZ + 8 + rnd() * 8, size: 10, color: new THREE.Color(1.6, 1.9, 2), alpha: 0.2 });
    }
  }

  // ---------------------------------------------------------------- the harbour
  {
    for (let i = 0; i < tr.n; i += 9) {
      const x = tr.x[i], z = tr.z[i];
      if (z < 410 || z > 455 || x < -150 || x > 330) continue;
      const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 1.1, 8), metal);
      bollard.position.set(x + tr.nx[i] * (tr.wallDist + 4), tr.y[i] + 0.5, z + tr.nz[i] * (tr.wallDist + 4));
      group.add(bollard);
    }
    const crane = new THREE.Group();
    crane.position.set(120, hAt(120, 480), 480);
    const legs: Inst[] = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) legs.push({ x: sx * 7, y: 11, z: sz * 7, sx: 1.2, sy: 22, sz: 1.2, rot: 0 });
    crane.add(instanced(box, rust, legs, true));
    const boom = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 54), rust);
    boom.position.set(0, 23.5, 12);
    crane.add(boom);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(5, 4, 6), metal);
    cab.position.set(0, 21, -6);
    crane.add(cab);
    group.add(crane);
    glows.push({ x: 120, y: hAt(120, 480) + 26, z: 480, size: 3, color: new THREE.Color(2.8, 0.5, 0.4) });

    const contCols = [0xc0442e, 0x2f6fa8, 0x3f8d4e, 0xd8a33a];
    const contMats = contCols.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0.15 }));
    const conts: Inst[][] = contMats.map(() => []);
    for (let k = 0; k < 160; k++) {
      const x = -40 + rnd() * 320, z = 452 + rnd() * 46;
      if (roadDist(x, z) < 16 || hAt(x, z) < 1.5) continue;
      const lvl = rnd() < 0.4 ? 1 : 0;
      conts[k % contMats.length].push({ x, y: hAt(x, z) + 1.4 + lvl * 2.8, z, sx: 12, sy: 2.7, sz: 2.6, rot: rnd() < 0.5 ? 0 : 1.57 });
    }
    conts.forEach((list, i) => list.length && group.add(instanced(box, contMats[i], list, true)));

    // fishing boats in the bay
    for (let k = 0; k < 6; k++) {
      const bx = -40 + k * 62 + rnd() * 20, bz = 530 + rnd() * 50;
      if (hAt(bx, bz) > -1) continue;
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(18, 4, 6), k % 2 ? wood : new THREE.MeshStandardMaterial({ color: 0xdedad0, roughness: 0.8 }));
      const house = new THREE.Mesh(new THREE.BoxGeometry(5, 3.4, 4.4), thatch);
      house.position.set(-3, 3.6, 0);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 13, 6), darkWood);
      mast.position.set(3, 8, 0);
      boat.add(hull, house, mast);
      boat.position.set(bx, 0.6, bz);
      boat.rotation.y = rnd() * 0.6 - 0.3;
      group.add(boat);
      glows.push({ x: bx + 3, y: 13, z: bz, size: 2.4, color: new THREE.Color(2.6, 2.2, 1.4), alpha: 0.8 });
    }
  }

  // ---------------------------------------------------------------- the volcano: a column of smoke and steam from the vents
  const plume = new THREE.Group();
  {
    const smokeMat = new THREE.MeshStandardMaterial({ color: 0x8b847d, roughness: 1, transparent: true, opacity: 0.15, flatShading: true, depthWrite: false });
    for (let k = 0; k < 26; k++) {
      const t = k / 26;
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(14 + t * 70, 1), smokeMat);
      puff.position.set(VCX + (rnd() - 0.5) * 120 * t, LAVA + 24 + t * 230, VCZ + (rnd() - 0.5) * 120 * t);
      plume.add(puff);
    }
    group.add(plume);
    const steamMat = new THREE.MeshBasicMaterial({ color: 0xd8d2c8, transparent: true, opacity: 0.1, depthWrite: false });
    for (let k = 0; k < 16; k++) {
      const a = rnd() * Math.PI * 2, d = 190 + rnd() * 170;
      const sx2 = VCX + Math.cos(a) * d, sz2 = VCZ + Math.sin(a) * d;
      if (roadDist(sx2, sz2) < 14) continue;
      const col = new THREE.Mesh(new THREE.ConeGeometry(2.6, 20, 8, 1, true), steamMat);
      col.position.set(sx2, hAt(sx2, sz2) + 10, sz2);
      group.add(col);
    }
  }

  group.add(makeGlowPoints(glows));

  // ---------------------------------------------------------------- animace
  const beaconPivot = group.children.find((c) => c.name === 'beacon') as THREE.Group | undefined;
  return (t: number) => {
    sea.position.y = SEA + Math.sin(t * 0.6) * 0.18;
    lavaMat.emissiveIntensity = 0.55 + Math.sin(t * 1.7) * 0.16;
    channelMat.emissiveIntensity = 0.5 + Math.sin(t * 2.3 + 1) * 0.18;
    plume.children.forEach((c, i) => {
      const o = c as THREE.Mesh;
      o.position.y += 0.11 + i * 0.008;
      o.position.x += 0.08 + i * 0.014;
      if (o.position.y > LAVA + 270) { o.position.y = LAVA + 24; o.position.x = VCX + (rnd() - 0.5) * 30; }
    });
    if (beaconPivot) beaconPivot.rotation.y = t * 0.6;
  };
}


function addSupports(group: THREE.Group, tr: Track) {
  // On tracks with terrain the road follows the landscape – a bridge on piers would only cover it
  // (and above the gorge at the jump there is emptiness on purpose).
  if (tr.def.terrain) return;
  let raised = false;
  for (let i = 0; i < tr.n; i += 3) if (tr.y[i] > 0.8) { raised = true; break; }
  if (!raised) return;
  const concrete = new THREE.MeshStandardMaterial({ color: 0x565a60, roughness: 0.94, metalness: 0.04, side: THREE.DoubleSide });
  const wd = tr.wallDist;
  const deck = mergeGeometries([
    strip(tr, wd, -0.72, -wd, -0.72, 16),
    strip(tr, wd + 0.72, 0, wd + 0.72, -0.72, 12, true),
    strip(tr, -wd - 0.72, 0, -wd - 0.72, -0.72, 12, true),
  ])!;
  const dm = new THREE.Mesh(deck, concrete);
  dm.castShadow = true;
  dm.receiveShadow = true;
  group.add(dm);

  const cols: Inst[] = [], caps: Inst[] = [];
  const airport = tr.def.theme === 'airport';
  for (let i = 0; i < tr.n; i += 6) {
    const h = tr.y[i];
    if (h < 0.9) continue;
    // the parking garage has columns of its own – bridge piers would run down the middle of the corridor
    if (airport && tr.x[i] > 145 && tr.x[i] < 295 && tr.z[i] > -232 && tr.z[i] < -38) continue;
    const rot = Math.atan2(tr.tx[i], tr.tz[i]);
    const off = tr.halfWidth * 0.72;
    for (const side of [-1, 1]) {
      const px = tr.x[i] + tr.nx[i] * off * side, pz = tr.z[i] + tr.nz[i] * off * side;
      const ph = h - 0.72;
      if (ph < 0.3) continue;
      cols.push({ x: px, y: ph / 2, z: pz, sx: 0.9, sy: ph, sz: 0.9, rot });
      caps.push({ x: px, y: ph + 0.1, z: pz, sx: 1.7, sy: 0.32, sz: 1.1, rot });
    }
  }
  const box = new THREE.BoxGeometry(1, 1, 1);
  group.add(instanced(box, concrete, cols, true));
  group.add(instanced(box, concrete, caps, false));
}


export function buildWorld(tr: Track): World {
  const themeId = tr.def.theme;
  const open = !!tr.def.open; // the open ground: no guardrails and no scenery, the ground runs to infinity
  const theme = open ? PAD_THEME : THEMES[themeId];
  const group = new THREE.Group();
  let camX = 0, camZ = 0; // the last camera position (the ash and the waves move with it)
  const rnd = mulberry(tr.def.id.length * 977 + tr.n);
  // the terrain (when the track has one) – the same data the physics computes from
  const tdef = tr.def.terrain ? TERRAINS[tr.def.terrain] : undefined;
  const field = tdef ? buildTerrainField(tr, tdef) : null;

  // sky + lights
  const sky = makeSky(theme, open);
  group.add(sky);
  const hemi = new THREE.HemisphereLight(theme.hemiSky, theme.hemiGround, theme.hemiIntensity);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(theme.sunColor, theme.sunIntensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -48; sc.right = 48; sc.top = 48; sc.bottom = -48; sc.near = 10; sc.far = 320;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  group.add(sun, sun.target);

  // the ground
  // On the open ground the ground is not terrain but roadway outright – asphalt with markings carrying on forever.
  const GTILE = open ? PAD_TILE : 4400 / 110;
  const gt = open ? padTexture() : groundTexture(themeId);
  gt.repeat.setScalar(4400 / GTILE);
  // The ground is split into smaller squares (huge triangles give imprecise depth on some GPUs)
  // and polygonOffset keeps it safely below the roadway.
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(4400, 4400, 64, 64).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: gt, roughness: open ? 0.85 : 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 }),
  );
  const [ccx, ccz] = trackCenter(tr);
  // When we move the ground by whole texture tiles, the seams are invisible and an area with a radius of 2200 m
  // is always further away than the fog → the ground feels endless in every direction.
  ground.position.set(open ? 0 : ccx, -0.08, open ? 0 : ccz);
  ground.receiveShadow = true;
  group.add(ground);

  // the roadway from guardrail to guardrail (on the open ground the whole ground is the roadway)
  if (!open) {
    const shoulder = (tr.wallDist - tr.halfWidth) / (2 * tr.wallDist);
    const roadMat = new THREE.MeshStandardMaterial({ map: roadTexture(themeId, shoulder, tr.def.lanes), roughness: themeId === 'city' ? 0.55 : 0.85, metalness: themeId === 'city' ? 0.25 : 0.0 });
    // In an open section the asphalt simply runs out – the strip narrows away to nothing and beyond it there is only terrain.
    const road = new THREE.Mesh(strip(tr, tr.wallDist, 0, -tr.wallDist, 0, 12, false, (i) => 1 - tr.wild[i]), roadMat);
    road.receiveShadow = true;
    group.add(road);
    addSupports(group, tr);
  }

  // guardrails (the profile of a concrete block) – the open ground has none
  const wd = tr.wallDist;
  const neon: { m: THREE.MeshBasicMaterial; c: THREE.Color }[] = [];
  if (!open) {
    // in an open section the guardrails disappear (the boundary there is made by the sea, the lava and the rocks)
    const sw = (i: number) => 1 - tr.wild[i];
    const wallGeo = mergeGeometries([
      strip(tr, wd, 0, wd + 0.16, 1.05, 8, true, sw), strip(tr, wd + 0.16, 1.05, wd + 0.56, 1.05, 8, true, sw), strip(tr, wd + 0.56, 1.05, wd + 0.72, 0, 8, true, sw),
      strip(tr, -wd, 0, -wd - 0.16, 1.05, 8, true, sw), strip(tr, -wd - 0.16, 1.05, -wd - 0.56, 1.05, 8, true, sw), strip(tr, -wd - 0.56, 1.05, -wd - 0.72, 0, 8, true, sw),
    ])!;
    const wall = new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({ map: wallTexture(themeId), roughness: 0.9, side: THREE.DoubleSide }));
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    if (theme.night) {
      // neon strips on the guardrails; the airport has warm sodium and blue-white
      const mk = (side: number, color: THREE.Color) => {
        const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false, side: THREE.DoubleSide });
        neon.push({ m: mat, c: color });
        group.add(new THREE.Mesh(strip(tr, side * (wd + 0.1), 0.72, side * (wd + 0.15), 0.98, 8, true), mat));
      };
      if (themeId === 'airport') {
        mk(1, new THREE.Color(1.0, 0.58, 0.2));
        mk(-1, new THREE.Color(0.45, 0.68, 1.0));
      } else {
        mk(1, new THREE.Color(1.0, 0.1, 0.75));
        mk(-1, new THREE.Color(0.1, 0.9, 1.0));
      }
    }
  }

  // the finish gate + chequers
  const gate = new THREE.Group();
  gate.position.set(tr.x[0], tr.y[0], tr.z[0]);
  gate.rotation.y = Math.atan2(tr.tx[0], tr.tz[0]);
  const span = (wd + 1.4) * 2;
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a2d36, metalness: 0.85, roughness: 0.4 });
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.7, 8.6, 0.7), metal);
    p.position.set((sx * span) / 2, 4.3, 0);
    p.castShadow = true;
    gate.add(p);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 0.7, 1.9, 0.5), metal);
  beam.position.y = 7.9;
  beam.castShadow = true;
  gate.add(beam);
  const bt = bannerTexture('FREE BURNIN’N CARS', 'START  ·  FINISH');
  const bannerMat = new THREE.MeshBasicMaterial({ map: bt, toneMapped: false });
  for (const dir of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(span - 0.4, 1.7), bannerMat);
    b.position.set(0, 7.9, dir * 0.27);
    if (dir < 0) b.rotation.y = Math.PI;
    gate.add(b);
  }
  const checker = new THREE.Mesh(
    new THREE.PlaneGeometry(tr.halfWidth * 2, 2.4).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
  );
  checker.position.y = 0.03;
  checker.receiveShadow = true;
  gate.add(checker);
  group.add(gate);

  // scenery (none on the open ground – a bare area and a simple sky cost nothing).
  // A theme may return a function that is called every frame (the beacon, the lava, the sea).
  let themeTick: ((time: number, camX: number, camZ: number) => void) | null = null;
  if (open) { /* nothing */ }
  else if (themeId === 'desert') { addDesert(group, tr, rnd); addClouds(group, tr, rnd, 0xffc0a0); }
  else if (themeId === 'forest') { addForest(group, tr, rnd); addClouds(group, tr, rnd, 0xffffff); }
  else if (themeId === 'airport') { addAirport(group, tr, rnd); }
  else if (themeId === 'island' && field) { themeTick = addIsland(group, tr, rnd, ground, field); addClouds(group, tr, rnd, 0xfff1dc); }
  else { addCity(group, tr, rnd); }

  return {
    group, theme, sun, sky,
    follow(x: number, z: number) {
      camX = x;
      camZ = z;
      if (!open) return;
      ground.position.x = Math.round(x / GTILE) * GTILE;
      ground.position.z = Math.round(z / GTILE) * GTILE;
    },
    update(time: number) {
      // the neons pulse gently
      neon.forEach((n, i) => {
        const k = 0.85 + 0.15 * Math.sin(time * 3 + i * 2);
        n.m.color.copy(n.c).multiplyScalar(k);
      });
      themeTick?.(time, camX, camZ);
    },
    dispose() {
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
        for (const mat of mats) {
          for (const v of Object.values(mat as unknown as Record<string, unknown>)) {
            if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose();
          }
          mat.dispose();
        }
      });
      sun.shadow.map?.dispose();
    },
  };
}
