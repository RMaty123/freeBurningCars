/**
 * Particle effects: fire, smoke, sparks, explosions, the glow of lights.
 * All the particles live in two THREE.Points objects (an additive "light" one and a normal "smoke" one),
 * so they cost only two draw calls however many there are.
 */
import * as THREE from 'three';

const VERT = /* glsl */ `
  attribute vec4 aColor;
  attribute float aSize;
  uniform float uScale;
  varying vec4 vColor;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min(1024.0, aSize * uScale / max(0.1, -mv.z));
  }
`;
const FRAG = /* glsl */ `
  varying vec4 vColor;
  uniform float uSoft;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = 1.0 - smoothstep(uSoft, 1.0, d);
    gl_FragColor = vec4(vColor.rgb, vColor.a * a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** A shared uniform: the point size conversion by the height of the screen slice being drawn. */
export const pointScale = { value: 400 };

function makeMaterial(additive: boolean, soft: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { uScale: pointScale, uSoft: { value: soft } },
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

/** Static glowing points (lamps, stars, neon dots). */
export function makeGlowPoints(items: { x: number; y: number; z: number; size: number; color: THREE.Color; alpha?: number }[]): THREE.Points {
  const n = items.length;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 4), size = new Float32Array(n);
  items.forEach((it, i) => {
    pos.set([it.x, it.y, it.z], i * 3);
    col.set([it.color.r, it.color.g, it.color.b, it.alpha ?? 1], i * 4);
    size[i] = it.size;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 4));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const p = new THREE.Points(g, makeMaterial(true, 0.0));
  p.frustumCulled = false;
  return p;
}

interface P {
  life: number; max: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  s0: number; s1: number;
  r: number; g: number; b: number;
  /** the colour at the end of life (for fire → smoke) */
  r1: number; g1: number; b1: number;
  a: number;
  drag: number; grav: number;
  /** how long to wait before this one comes to life (s) – a big explosion happens in stages */
  delay: number;
}

class Pool {
  points: THREE.Points;
  private ps: P[] = [];
  private pos: Float32Array; private col: Float32Array; private size: Float32Array;
  private next = 0;
  constructor(private cap: number, additive: boolean) {
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 4); this.size = new Float32Array(cap);
    for (let i = 0; i < cap; i++) this.ps.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 1, s1: 1, r: 1, g: 1, b: 1, r1: 1, g1: 1, b1: 1, a: 1, drag: 0, grav: 0, delay: 0 });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, makeMaterial(additive, additive ? 0.0 : 0.25));
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 11 : 10;
  }
  spawn(): P {
    const p = this.ps[this.next];
    this.next = (this.next + 1) % this.cap;
    p.drag = 0; p.grav = 0; p.a = 1; p.delay = 0;
    return p;
  }
  update(dt: number) {
    const { ps, pos, col, size } = this;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (p.life <= 0) { size[i] = 0; continue; }
      // waiting to be born: it is already in the pool but is not drawn and does not move yet
      if (p.delay > 0) { p.delay -= dt; size[i] = 0; continue; }
      p.life -= dt;
      const k = 1 - Math.max(0, p.life) / p.max; // 0 → 1
      if (p.drag) { const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d; p.vz *= d; }
      p.vy -= p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.05 && p.grav > 0) { p.y = 0.05; p.vy = -p.vy * 0.4; p.vx *= 0.7; p.vz *= 0.7; }
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      col[i * 4] = p.r + (p.r1 - p.r) * k; col[i * 4 + 1] = p.g + (p.g1 - p.g) * k; col[i * 4 + 2] = p.b + (p.b1 - p.b) * k;
      // a quick rise, a gentle fade
      col[i * 4 + 3] = p.a * Math.min(1, k * 12) * (1 - k) ** 1.2;
      size[i] = p.life > 0 ? p.s0 + (p.s1 - p.s0) * k : 0;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aColor.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
  }
  clear() { for (const p of this.ps) p.life = 0; }
}

const R = Math.random;
const rr = (a: number, b: number) => a + R() * (b - a);

export class Effects {
  // the pools have to hold a C4 blast whole: it alone is around six hundred particles
  private glow = new Pool(2200, true);
  private smoke = new Pool(1700, false);
  group = new THREE.Group();
  /** the colour of the smoke/dust by setting */
  dust = new THREE.Color(0.6, 0.55, 0.5);

  constructor() {
    this.group.add(this.smoke.points, this.glow.points);
  }

  update(dt: number) { this.glow.update(dt); this.smoke.update(dt); }
  clear() { this.glow.clear(); this.smoke.clear(); }

  private fire(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, hot = 1) {
    const p = this.glow.spawn();
    p.life = p.max = life; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.s0 = size * 0.5; p.s1 = size * 1.6;
    p.r = 3.2 * hot; p.g = 1.5 * hot; p.b = 0.35 * hot; p.r1 = 0.9; p.g1 = 0.12; p.b1 = 0.02;
    p.drag = 2.2; p.a = 0.9;
  }

  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, shade: number, alpha: number) {
    const p = this.smoke.spawn();
    p.life = p.max = life; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.s0 = size * 0.4; p.s1 = size * 2.2;
    p.r = p.g = p.b = shade; p.r1 = p.g1 = p.b1 = shade * 0.8;
    p.drag = 1.5; p.a = alpha;
  }

  sparks(x: number, y: number, z: number, n: number, speed = 9, cr = 3.0, cg = 2.0, cb = 0.7) {
    for (let i = 0; i < n; i++) {
      const p = this.glow.spawn();
      const a = R() * Math.PI * 2, e = R() * 1.2;
      const sp = speed * rr(0.3, 1);
      p.life = p.max = rr(0.25, 0.7);
      p.x = x; p.y = y; p.z = z;
      p.vx = Math.cos(a) * Math.cos(e) * sp; p.vy = Math.sin(e) * sp + 1.5; p.vz = Math.sin(a) * Math.cos(e) * sp;
      p.s0 = rr(0.14, 0.3); p.s1 = 0.04;
      p.r = cr; p.g = cg; p.b = cb; p.r1 = cr * 0.6; p.g1 = cg * 0.25; p.b1 = 0;
      p.grav = 16; p.drag = 0.6;
    }
  }

  flash(x: number, y: number, z: number, size: number, r = 3, g = 2.2, b = 1.2, life = 0.12) {
    const p = this.glow.spawn();
    p.life = p.max = life; p.x = x; p.y = y; p.z = z; p.vx = p.vy = p.vz = 0;
    p.s0 = size; p.s1 = size * 1.5; p.r = r; p.g = g; p.b = b; p.r1 = r; p.g1 = g * 0.6; p.b1 = b * 0.3; p.a = 0.75;
  }

  explosion(x: number, z: number, size: number, baseY = 0) {
    const y = baseY + 0.8;
    this.flash(x, y + 0.6, z, 16 * size, 3.2, 2.4, 1.4, 0.16);
    this.flash(x, y + 0.6, z, 34 * size, 1.2, 0.6, 0.2, 0.3);
    const nf = Math.round(26 * size);
    for (let i = 0; i < nf; i++) {
      const a = R() * Math.PI * 2, sp = rr(2, 13) * size;
      this.fire(x + rr(-0.6, 0.6), y + rr(0, 1.2), z + rr(-0.6, 0.6), Math.cos(a) * sp, rr(2, 11) * size, Math.sin(a) * sp, rr(2.4, 5) * size, rr(0.45, 1.0), rr(0.7, 1.2));
    }
    const ns = Math.round(16 * size);
    for (let i = 0; i < ns; i++) {
      const a = R() * Math.PI * 2, sp = rr(1, 7) * size;
      this.puff(x + rr(-1, 1), y + rr(0.5, 2), z + rr(-1, 1), Math.cos(a) * sp, rr(2.5, 7), Math.sin(a) * sp, rr(3, 6) * size, rr(1.2, 2.6), rr(0.05, 0.22), 0.75);
    }
    this.sparks(x, y, z, Math.round(34 * size), 24 * size);
  }

  /**
   * The C4. This is not a bigger explosion, it is a different one, and it is built in stages:
   *
   *   0.00  the core goes white – two flashes, one small and blinding, one the size of the blast
   *   0.00  the fireball: fire thrown out and up, fast enough to leave the flash behind
   *   0.00  the ground wave: rings of dust racing out one after another, so it reads as a front
   *   0.05  debris: embers flying far, with gravity, falling back down over the next two seconds
   *   0.10  the stem: a column of smoke rising out of the middle
   *   0.60  the cap: the head of the mushroom, spawned where the stem has got to and rolling outward
   *
   * `r` is the blast radius in metres; everything is measured against it, so the same code would do
   * for a charge half the size.
   */
  nuke(x: number, y: number, z: number, r: number) {
    const u = r / 130;                       // 1 at full size – everything scales from here

    // --- the core, white hot, and the glare around it
    this.flash(x, y + 6 * u, z, 26 * u, 7, 6.6, 6.0, 0.2);
    this.flash(x, y + 10 * u, z, 70 * u, 4.0, 1.9, 0.5, 0.5);
    this.flash(x, y + 14 * u, z, 130 * u, 1.6, 0.5, 0.12, 0.9);

    // --- the fireball: fire that outruns the flash
    for (let i = 0; i < 150; i++) {
      const a = R() * Math.PI * 2, e = R() * R() * 1.3;
      const sp = rr(18, 85) * u;
      const p = this.glow.spawn();
      p.life = p.max = rr(0.7, 1.9);
      p.delay = R() * 0.08;
      p.x = x + rr(-3, 3) * u; p.y = y + rr(0, 8) * u; p.z = z + rr(-3, 3) * u;
      p.vx = Math.cos(a) * Math.cos(e) * sp; p.vy = Math.sin(e) * sp + rr(6, 26) * u; p.vz = Math.sin(a) * Math.cos(e) * sp;
      p.s0 = rr(6, 16) * u; p.s1 = rr(26, 52) * u;
      p.r = 3.6; p.g = 1.7; p.b = 0.4; p.r1 = 0.55; p.g1 = 0.09; p.b1 = 0.02;
      p.drag = 1.4; p.a = 0.95;
    }

    // --- the ground wave: six rings let go one after another, which reads as one front racing out
    for (let ring = 0; ring < 6; ring++) {
      const n = 22 + ring * 4;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + R() * 0.2;
        const p = this.smoke.spawn();
        p.life = p.max = rr(2.6, 5.2);
        p.delay = ring * 0.055;
        p.x = x + Math.cos(a) * ring * 5 * u; p.y = y + rr(0.4, 3) * u; p.z = z + Math.sin(a) * ring * 5 * u;
        const sp = rr(95, 135) * u;
        p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = rr(1, 7) * u;
        p.s0 = rr(6, 12) * u; p.s1 = rr(36, 64) * u;
        const sh = rr(0.07, 0.2);
        p.r = p.g = p.b = sh; p.r1 = p.g1 = p.b1 = sh * 0.7;
        p.drag = 1.0; p.a = 0.8;
      }
    }

    // --- debris: embers thrown clear, falling back over the next couple of seconds
    for (let i = 0; i < 130; i++) {
      const a = R() * Math.PI * 2, e = rr(0.1, 1.35);
      const sp = rr(40, 125) * u;
      const p = this.glow.spawn();
      p.life = p.max = rr(1.2, 3.0);
      p.delay = R() * 0.1;
      p.x = x; p.y = y + 2 * u; p.z = z;
      p.vx = Math.cos(a) * Math.cos(e) * sp; p.vy = Math.sin(e) * sp; p.vz = Math.sin(a) * Math.cos(e) * sp;
      p.s0 = rr(0.5, 1.5) * u; p.s1 = rr(0.1, 0.4) * u;
      p.r = 3.4; p.g = 1.9; p.b = 0.5; p.r1 = 1.6; p.g1 = 0.3; p.b1 = 0.04;
      p.grav = 22; p.drag = 0.25;
    }

    // --- the stem: the column out of the middle, still burning low down
    for (let i = 0; i < 120; i++) {
      const a = R() * Math.PI * 2, rad = R() * R() * 16 * u;
      const p = this.smoke.spawn();
      p.life = p.max = rr(5, 9);
      p.delay = 0.08 + R() * 0.9;
      p.x = x + Math.cos(a) * rad; p.y = y + rr(1, 10) * u; p.z = z + Math.sin(a) * rad;
      p.vx = Math.cos(a) * rr(1, 7) * u; p.vz = Math.sin(a) * rr(1, 7) * u; p.vy = rr(14, 24) * u;
      p.s0 = rr(7, 14) * u; p.s1 = rr(30, 54) * u;
      const sh = rr(0.05, 0.16);
      p.r = p.g = p.b = sh; p.r1 = p.g1 = p.b1 = sh * 0.75;
      p.drag = 0.55; p.a = 0.92;
    }
    // fire riding up the bottom of the stem, so the column glows from inside for the first second
    for (let i = 0; i < 40; i++) {
      const a = R() * Math.PI * 2, rad = R() * 9 * u;
      const p = this.glow.spawn();
      p.life = p.max = rr(0.8, 1.8);
      p.delay = 0.1 + R() * 0.5;
      p.x = x + Math.cos(a) * rad; p.y = y + rr(2, 14) * u; p.z = z + Math.sin(a) * rad;
      p.vx = Math.cos(a) * rr(0, 4) * u; p.vz = Math.sin(a) * rr(0, 4) * u; p.vy = rr(14, 26) * u;
      p.s0 = rr(8, 16) * u; p.s1 = rr(18, 34) * u;
      p.r = 3.0; p.g = 1.2; p.b = 0.25; p.r1 = 0.4; p.g1 = 0.06; p.b1 = 0.01;
      p.drag = 0.8; p.a = 0.8;
    }

    // --- the cap: spawned where the stem has climbed to by then, and rolling outward from there
    for (let i = 0; i < 170; i++) {
      const a = R() * Math.PI * 2;
      const d = 0.5 + R() * 0.95;                       // when it appears decides how high it starts
      const p = this.smoke.spawn();
      p.life = p.max = rr(6, 11);
      p.delay = d;
      // the cap is kept low on purpose: seen from a car, a column a hundred metres up is off the top
      // of the screen, and a mushroom nobody can see is no mushroom at all
      const h = (16 + d * 16 + rr(-3, 6)) * u;
      const rad = rr(2, 16) * u;
      p.x = x + Math.cos(a) * rad; p.y = y + h; p.z = z + Math.sin(a) * rad;
      p.vx = Math.cos(a) * rr(14, 36) * u; p.vz = Math.sin(a) * rr(14, 36) * u; p.vy = rr(2, 9) * u;
      p.s0 = rr(11, 21) * u; p.s1 = rr(38, 72) * u;
      const sh = rr(0.06, 0.2);
      p.r = p.g = p.b = sh; p.r1 = p.g1 = p.b1 = sh * 0.8;
      p.drag = 0.85; p.a = 0.9;
    }
  }

  /** The canister going out the back: a short hiss of greenish smoke, nothing dramatic. */
  canister(x: number, y: number, z: number, vx: number, vz: number) {
    for (let i = 0; i < 5; i++) {
      const p = this.smoke.spawn();
      p.life = p.max = rr(0.5, 1.0); p.x = x + rr(-0.3, 0.3); p.y = y + rr(0.2, 0.7); p.z = z + rr(-0.3, 0.3);
      p.vx = vx * 0.1 + rr(-1.6, 1.6); p.vy = rr(0.8, 2.2); p.vz = vz * 0.1 + rr(-1.6, 1.6);
      p.s0 = 0.5; p.s1 = rr(2, 3.4);
      p.r = 0.42; p.g = 0.5; p.b = 0.26; p.r1 = 0.3; p.g1 = 0.34; p.b1 = 0.2;
      p.drag = 1.6; p.a = 0.4;
    }
  }

  /** The slow drift of a cloud that is just lying there – a trickle, so a track full of them still runs. */
  fumesDrift(x: number, y: number, z: number, r: number) {
    const a = R() * Math.PI * 2, d = R() * r * 0.8;
    const p = this.smoke.spawn();
    p.life = p.max = rr(1.8, 3.0);
    p.x = x + Math.cos(a) * d; p.y = y + rr(0.3, r * 0.7); p.z = z + Math.sin(a) * d;
    p.vx = Math.cos(a) * rr(0.2, 0.9); p.vy = rr(0.2, 0.8); p.vz = Math.sin(a) * rr(0.2, 0.9);
    p.s0 = r * 0.5; p.s1 = r * 1.1;
    p.r = 0.4; p.g = 0.47; p.b = 0.25; p.r1 = 0.26; p.g1 = 0.3; p.b1 = 0.17;
    p.drag = 1.1; p.a = 0.3;
  }

  /**
   * A cloud of flammable smoke going up. It is not a rocket's explosion: the gas catches across its whole
   * body at once, so it starts as a green flash, turns into a low fireball the size of the cloud, runs
   * outwards along the ground and then stands as a column of black smoke.
   *
   * `r` is the radius of the blast (not of the cloud), and everything is measured against it.
   */
  flare(x: number, y: number, z: number, r: number) {
    const u = r / 17;                               // 1 at the standard cloud
    // the gas lighting: a green flash first, then the white-hot core a moment later
    this.flash(x, y + 1.4, z, 20 * u, 1.4, 3.0, 0.9, 0.12);
    this.flash(x, y + 1.8, z, 42 * u, 2.8, 2.0, 0.7, 0.26);
    // the fireball: it fills the cloud rather than being thrown from a point, so it starts spread out
    for (let i = 0; i < Math.round(64 * u); i++) {
      const a = R() * Math.PI * 2, d = R() ** 0.6 * r * 0.75;
      this.fire(x + Math.cos(a) * d, y + rr(0.3, 3.2) * u, z + Math.sin(a) * d,
        Math.cos(a) * rr(1, 8) * u, rr(3, 13) * u, Math.sin(a) * rr(1, 8) * u,
        rr(2.6, 5.4) * u, rr(0.5, 1.1), rr(0.75, 1.15));
    }
    // it runs out along the ground: two rings of low fire, the second a touch behind the first
    for (const [ring, delay] of [[0, 0], [1, 0.07]] as [number, number][]) {
      const n = 20 + ring * 8;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + R() * 0.3, sp = rr(13, 20) * u * (1 + ring * 0.2);
        const p = this.glow.spawn();
        p.life = p.max = rr(0.4, 0.7); p.delay = delay;
        p.x = x + Math.cos(a) * r * 0.2; p.y = y + 0.5; p.z = z + Math.sin(a) * r * 0.2;
        p.vx = Math.cos(a) * sp; p.vy = rr(0.4, 2.2); p.vz = Math.sin(a) * sp;
        p.s0 = 1.6 * u; p.s1 = 4.4 * u;
        p.r = 3.0; p.g = 1.6; p.b = 0.4; p.r1 = 0.7; p.g1 = 0.1; p.b1 = 0.02;
        p.drag = 2.6; p.a = 0.85;
      }
    }
    // and what is left standing: thick black smoke, dark and nearly solid, the way burnt fuel looks
    for (let i = 0; i < Math.round(46 * u); i++) {
      const a = R() * Math.PI * 2, d = R() * r * 0.55;
      const p = this.smoke.spawn();
      p.life = p.max = rr(1.6, 3.4); p.delay = rr(0.05, 0.35);
      p.x = x + Math.cos(a) * d; p.y = y + rr(0.5, 4) * u; p.z = z + Math.sin(a) * d;
      p.vx = Math.cos(a) * rr(0.6, 3.4); p.vy = rr(2.6, 7) * u; p.vz = Math.sin(a) * rr(0.6, 3.4);
      p.s0 = 2.2 * u; p.s1 = rr(6, 10) * u;
      const sh = rr(0.06, 0.2);
      p.r = p.g = p.b = sh; p.r1 = p.g1 = p.b1 = sh * 0.6;
      p.drag = 1.3; p.a = rr(0.72, 0.9);
    }
    this.sparks(x, y + 1, z, Math.round(26 * u), 20 * u, 3.0, 2.0, 0.6);
  }

  muzzle(x: number, y: number, z: number, dx: number, dz: number) {
    this.flash(x + dx * 0.4, y, z + dz * 0.4, 1.5, 3.4, 2.6, 1.0, 0.05);
    const p = this.glow.spawn();
    p.life = p.max = 0.07; p.x = x + dx * 0.9; p.y = y; p.z = z + dz * 0.9;
    p.vx = dx * 14; p.vy = 0; p.vz = dz * 14;
    p.s0 = 0.9; p.s1 = 0.3; p.r = 3.4; p.g = 2.2; p.b = 0.6; p.r1 = 2; p.g1 = 0.6; p.b1 = 0; p.a = 0.9;
  }

  tireSmoke(x: number, z: number, vx: number, vz: number, baseY = 0) {
    this.puff(x + rr(-0.2, 0.2), baseY + 0.25, z + rr(-0.2, 0.2), vx * 0.15 + rr(-0.6, 0.6), rr(0.6, 1.6), vz * 0.15 + rr(-0.6, 0.6), rr(1.1, 1.8), rr(0.5, 0.95), rr(0.7, 0.86), 0.34);
  }

  dustPuff(x: number, z: number, vx: number, vz: number, baseY = 0) {
    const p = this.smoke.spawn();
    p.life = p.max = rr(0.6, 1.1); p.x = x; p.y = baseY + 0.2; p.z = z;
    p.vx = vx * 0.1 + rr(-0.8, 0.8); p.vy = rr(0.5, 1.4); p.vz = vz * 0.1 + rr(-0.8, 0.8);
    p.s0 = 0.8; p.s1 = rr(2.5, 4);
    p.r = this.dust.r; p.g = this.dust.g; p.b = this.dust.b; p.r1 = p.r; p.g1 = p.g; p.b1 = p.b;
    p.drag = 1.2; p.a = 0.28;
  }

  /**
   * Dust or spray from under the wheels. The colour comes from the surface – sand throws a yellow cloud,
   * shallows splash white water, cooled lava grey-black ash.
   */
  surfaceSpray(x: number, z: number, vx: number, vz: number, baseY: number, r: number, g: number, b: number, wet: boolean) {
    const p = this.smoke.spawn();
    p.life = p.max = wet ? rr(0.3, 0.55) : rr(0.5, 1.0);
    p.x = x + rr(-0.3, 0.3); p.y = baseY + 0.2; p.z = z + rr(-0.3, 0.3);
    p.vx = vx * (wet ? 0.3 : 0.12) + rr(-1, 1);
    p.vy = wet ? rr(1.6, 3.4) : rr(0.5, 1.6);
    p.vz = vz * (wet ? 0.3 : 0.12) + rr(-1, 1);
    p.s0 = wet ? 0.3 : 0.6; p.s1 = wet ? rr(0.8, 1.5) : rr(1.7, 2.8);
    p.r = r; p.g = g; p.b = b; p.r1 = r; p.g1 = g; p.b1 = b;
    p.drag = wet ? 2.6 : 1.4; p.a = wet ? 0.3 : 0.22;
  }

  /** Smoke (and fire with heavy damage) from the engine. */
  damageSmoke(x: number, y: number, z: number, vx: number, vz: number, severe: boolean) {
    this.puff(x + rr(-0.2, 0.2), y, z + rr(-0.2, 0.2), vx * 0.3 + rr(-0.5, 0.5), rr(1.5, 3), vz * 0.3 + rr(-0.5, 0.5), rr(1.0, 1.7), rr(0.6, 1.1), severe ? rr(0.04, 0.12) : rr(0.25, 0.4), severe ? 0.7 : 0.45);
    if (severe && R() < 0.6) this.fire(x + rr(-0.25, 0.25), y, z + rr(-0.25, 0.25), vx * 0.5, rr(1, 2.5), vz * 0.5, rr(0.8, 1.4), rr(0.2, 0.4));
  }

  wreckFire(x: number, y: number, z: number) {
    this.fire(x + rr(-0.8, 0.8), y, z + rr(-0.8, 0.8), rr(-0.5, 0.5), rr(2, 4.5), rr(-0.5, 0.5), rr(1.4, 2.6), rr(0.35, 0.7));
    if (R() < 0.5) this.puff(x + rr(-0.6, 0.6), y + 1, z + rr(-0.6, 0.6), rr(-0.5, 0.5), rr(2.5, 5), rr(-0.5, 0.5), rr(2, 3.4), rr(1.2, 2.2), rr(0.03, 0.1), 0.7);
  }

  /** The fiery trail behind a falling volcanic bomb. */
  bombTrail(x: number, y: number, z: number) {
    this.fire(x + rr(-0.8, 0.8), y, z + rr(-0.8, 0.8), rr(-1, 1), rr(1, 3), rr(-1, 1), rr(1.4, 2.4), rr(0.3, 0.6));
    if (R() < 0.5) this.puff(x, y + 1, z, rr(-0.6, 0.6), rr(1, 2.4), rr(-0.6, 0.6), 2.2, 3.4, 0.22, 0.5);
  }

  /** The flame from the exhaust on nitro. */
  nitroFlame(x: number, y: number, z: number, vx: number, vz: number) {
    const p = this.glow.spawn();
    p.life = p.max = rr(0.1, 0.2); p.x = x; p.y = y; p.z = z;
    p.vx = vx + rr(-0.6, 0.6); p.vy = rr(-0.2, 0.5); p.vz = vz + rr(-0.6, 0.6);
    p.s0 = 0.75; p.s1 = 0.15;
    p.r = 0.5; p.g = 1.6; p.b = 3.6; p.r1 = 0.3; p.g1 = 0.2; p.b1 = 2.2; p.a = 0.9;
  }

  rocketTrail(x: number, y: number, z: number, dx: number, dz: number) {
    this.fire(x - dx * 0.6, y, z - dz * 0.6, -dx * 6 + rr(-1, 1), rr(-0.5, 0.5), -dz * 6 + rr(-1, 1), 0.9, 0.16, 1.2);
    this.puff(x - dx * 1.0, y, z - dz * 1.0, rr(-0.6, 0.6), rr(0.2, 1), rr(-0.6, 0.6), 0.9, rr(0.5, 0.9), rr(0.6, 0.8), 0.4);
  }

  pickupBurst(x: number, z: number, c: THREE.Color, baseY = 0) {
    this.flash(x, baseY + 1.2, z, 7, c.r * 2.4, c.g * 2.4, c.b * 2.4, 0.22);
    this.sparks(x, baseY + 1.2, z, 14, 8, c.r * 3, c.g * 3, c.b * 3);
  }
}
