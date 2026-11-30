/**
 * Rendering the game: the scene, cars, projectiles, crates, cameras and split screen.
 * It only reads the simulation – it changes nothing in it.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BARRIER_HEIGHT, barrierPose } from '../game/barrier';
import { hexCss } from '../game/cars';
import { MAX_DROPS, MAX_SMOKES, type Car, type PickupKind, type Sim, type SimEvent } from '../game/sim';
import type { Track } from '../game/track';
import { SURFACES, type SurfaceId } from '../game/terrain';
import { buildCar, CarVisual, disposeCar, setWrecked } from './carModel';
import { ballParts, BALL_COLORS, BALL_R, C4_COLORS, c4Parts, HOOK_COLORS, hookHeadParts, mergeParts, MINE_COLORS, mineParts, ROCKET_COLORS } from './secModel';
import { Effects, pointScale } from './effects';
import { barrierTexture, headlightTexture, nameTagTexture, PICKUP_HEX, pickupTexture, scorchTexture, blobTexture } from './textures';
import { buildWorld, World } from './world';

export interface ViewRect { x: number; y: number; w: number; h: number; carId: number; }

interface CarView {
  v: CarVisual;
  tag: THREE.Sprite;
  headlight: THREE.Mesh | null;
  blob: THREE.Mesh;
  wrecked: boolean;
  roll: number; pitch: number;
  smokeAcc: number; tireAcc: number; fireAcc: number; dustAcc: number;
  /** revs of the minigun barrel bundle (rad/s) – it spins up while firing and then winds down */
  gunSpin: number;
}

/** A C4 blast in progress: the meshes and how far through it is. */
interface Blast {
  ball: THREE.Mesh; ring: THREE.Mesh; wall: THREE.Mesh; scorch: THREE.Mesh;
  t: number; r: number; x: number; y: number; z: number;
}

interface Rig {
  cam: THREE.PerspectiveCamera;
  carId: number; // -1 = the TV camera
  heading: number;
  fov: number;
  shake: number;
  init: boolean;
  rect: { x: number; y: number; w: number; h: number };
}

function angDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** types of TV shot */
const SHOT_CHASE = 0, SHOT_FLYBY = 1, SHOT_CRANE = 2;
/** How many hooks are drawn at once – the simulation allows no more than one per car. */
const MAX_HOOKS = 8;
/** dust colours by surface – computed once and then only read */
const SURF_COLORS = new Map<SurfaceId, THREE.Color>();
function surfColor(id: SurfaceId): THREE.Color {
  let c = SURF_COLORS.get(id);
  if (!c) { c = new THREE.Color(SURFACES[id].dustColor); SURF_COLORS.set(id, c); }
  return c;
}
/** the most volcanic bombs in the air at once */
const MAX_BOMBS = 28;
/** radius of a bomb's warning ring (m) – a little more than the blast reaches */
const BOMB_MARK_R = 10;
/** The axis the rope and the hook head are built along. */
const FWD = new THREE.Vector3(0, 0, 1);

export class GameView {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  effects = new Effects();
  world: World | null = null;
  private track: Track | null = null;
  /** in a menu (lobby, track picker) the camera only drifts slowly above the track instead of TV direction */
  menuCam = false;
  private droneS = 0;
  quality: 'high' | 'low' = 'high';

  private cars: CarView[] = [];
  private carGroup = new THREE.Group();
  private rigs: Rig[] = [];
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;

  private bullets: THREE.InstancedMesh;
  /** laser beams – one per car, built only when needed */
  private beams: THREE.Mesh[] = [];
  private beamGeo: THREE.BufferGeometry | null = null;
  private tmpColor = new THREE.Color();
  private tmpVec = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private tmpVec2 = new THREE.Vector3();
  private rockets: THREE.InstancedMesh;
  /** mines: the body, the warning stripe and the glowing lens – one instanced mesh per material */
  private mines: THREE.InstancedMesh[] = [];
  /** the glowing one of them – every mine blinks its own colour in it */
  private mineLight: THREE.InstancedMesh | null = null;
  /** balls: the shell and the red stripes */
  private balls: THREE.InstancedMesh[] = [];
  /** planted C4 charges – at most one per car, so a handful */
  private c4s: THREE.InstancedMesh[] = [];
  private c4Light: THREE.InstancedMesh | null = null;
  /** the marker above your own charge: nobody else's window shows it */
  private c4Marks: { g: THREE.Group; owner: number }[] = [];
  private c4MarkN = 0;
  /** expanding EMP waves: a ring at car height and another along the ground (one pair per wave) */
  private waves: THREE.Mesh[] = [];
  private waveRings: THREE.Mesh[] = [];
  private waveGeo: THREE.BufferGeometry | null = null;
  private waveRingGeo: THREE.BufferGeometry | null = null;
  /** clouds of flammable smoke: three lumpy blobs per cloud, one draw call for the lot */
  private fumes: THREE.InstancedMesh;
  /** when each cloud was first seen (s) – kept locally, so the swelling and the fading cost no bandwidth */
  private fumeSeen = new Map<number, number>();
  private fumeAcc = 0;
  /** hook heads in the air and the ropes to them (one per car) */
  private hookHeads: THREE.InstancedMesh;
  /** volcanic bombs and their warning rings on the ground */
  private bombRocks: THREE.InstancedMesh;
  private bombMarks: THREE.InstancedMesh;
  private ropes: THREE.Mesh[] = [];
  /** the shield force field (one per car that has it on) */
  private guards: THREE.Group[] = [];
  private guardGeo: THREE.BufferGeometry | null = null;
  /** C4 blasts in progress: the parts of them too big to be made of particles */
  private blasts: Blast[] = [];
  private nukeGeo: { ball: THREE.BufferGeometry; ring: THREE.BufferGeometry; wall: THREE.BufferGeometry; disc: THREE.BufferGeometry } | null = null;
  private scorchTex: THREE.Texture | null = null;
  /** invisibility: the ids of the cars that are cloaked right now, and the shimmer each one gets */
  private cloaked: number[] = [];
  private cloaks: THREE.Mesh[] = [];
  private cloakGeo: THREE.BufferGeometry | null = null;
  /** the energy walls of the anti-overtaking blockers */
  private barriers: THREE.Mesh[] = [];
  private barrierTex: THREE.Texture | null = null;
  private pickupGroup = new THREE.Group();
  private pickupMeshes = new Map<number, THREE.Group>();
  private pickupMats = new Map<PickupKind, THREE.MeshStandardMaterial>();
  private pickupGeo = new THREE.BoxGeometry(1.5, 1.5, 1.5);
  private ringGeo = new THREE.RingGeometry(1.1, 1.5, 24).rotateX(-Math.PI / 2);
  private headTex = headlightTexture();
  private blobTex = blobTexture();
  private dummy = new THREE.Object3D();
  private time = 0;
  /** distance of the TV camera from the car */
  tvDist = 12.5;
  private tvTarget = 0;
  private tvSwitch = 0;
  /** the TV camera: shot type, time left, the fixed point (fly-by / crane) and the smoothed position */
  private tvShot = SHOT_CHASE;
  private tvShotT = 0;
  private tvCut = true;
  private tvAnchor = new THREE.Vector3();
  private tvPos = new THREE.Vector3();
  private tvLook = new THREE.Vector3();
  private tvFov = 52;
  private width = 1; private height = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.pmrem = new THREE.PMREMGenerator(this.renderer);

    this.scene.add(this.carGroup, this.pickupGroup, this.effects.group);

    // projectiles
    const bulletGeo = new THREE.BoxGeometry(0.1, 0.1, 2.8);
    this.bullets = new THREE.InstancedMesh(bulletGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 400);
    const rocketGeo = mergeGeometries([
      new THREE.CylinderGeometry(0.14, 0.14, 1.1, 8).rotateX(Math.PI / 2),
      new THREE.ConeGeometry(0.14, 0.4, 8).rotateX(Math.PI / 2).translate(0, 0, 0.75),
      new THREE.BoxGeometry(0.5, 0.04, 0.3).translate(0, 0, -0.45),
      new THREE.BoxGeometry(0.04, 0.5, 0.3).translate(0, 0, -0.45),
    ])!;
    // an olive body, the engine glowing at the back – the same colour as the rocket in the menu
    this.rockets = new THREE.InstancedMesh(rocketGeo, new THREE.MeshStandardMaterial({ color: ROCKET_COLORS.metal, metalness: 0.5, roughness: 0.45, emissive: 0x3a2a04 }), 24);
    // mines lie on the ground: the same model as in the menu, only drawn instanced
    const mp = mineParts();
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const mineMats: [THREE.BufferGeometry[], THREE.Material][] = [
      [mp.metal, new THREE.MeshStandardMaterial({ color: MINE_COLORS.metal, metalness: 0.8, roughness: 0.34 })],
      [mp.dark, new THREE.MeshStandardMaterial({ color: MINE_COLORS.dark, metalness: 0.5, roughness: 0.6 })],
      [mp.stripe, new THREE.MeshStandardMaterial({ color: MINE_COLORS.stripe, metalness: 0.3, roughness: 0.5 })],
      [mp.glow, lightMat],
    ];
    for (const [parts, mat] of mineMats) {
      const geo = mergeParts(parts);
      if (!geo) continue;
      const im = new THREE.InstancedMesh(geo, mat, MAX_DROPS);
      im.castShadow = mat !== lightMat;
      if (mat === lightMat) this.mineLight = im;
      this.mines.push(im);
    }
    // the C4: there are never more than eight of them, one per car
    const cp = c4Parts();
    const c4Mats: [THREE.BufferGeometry[], THREE.Material][] = [
      [cp.metal, new THREE.MeshStandardMaterial({ color: C4_COLORS.metal, metalness: 0.75, roughness: 0.4 })],
      [cp.dark, new THREE.MeshStandardMaterial({ color: C4_COLORS.dark, metalness: 0.4, roughness: 0.7 })],
      [cp.stripe, new THREE.MeshStandardMaterial({ color: C4_COLORS.stripe, metalness: 0.05, roughness: 0.85 })],
      [cp.glow, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })],
    ];
    for (const [parts, mat] of c4Mats) {
      const geo = mergeParts(parts);
      if (!geo) continue;
      const im = new THREE.InstancedMesh(geo, mat, 8);
      im.castShadow = !(mat instanceof THREE.MeshBasicMaterial);
      if (mat instanceof THREE.MeshBasicMaterial) this.c4Light = im;
      this.c4s.push(im);
    }
    // the clouds of flammable smoke: a lumpy low-poly ball, three of them per cloud, slowly turning.
    // Transparent and without depth writing, so you can drive into one and still see out of it.
    this.fumes = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({
        color: 0x8e9a62, roughness: 1, metalness: 0,
        transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide,
      }),
      MAX_SMOKES * 3,
    );
    this.fumes.count = 0;
    this.fumes.frustumCulled = false;
    this.scene.add(this.fumes);
    // balls: there are many of them and they are small, so no shadows – otherwise they would needlessly cost a frame
    const bp = ballParts();
    const ballMats: [THREE.BufferGeometry[], THREE.Material][] = [
      [bp.shell, new THREE.MeshStandardMaterial({ color: BALL_COLORS.shell, metalness: 0.25, roughness: 0.45 })],
      [bp.band, new THREE.MeshStandardMaterial({ color: BALL_COLORS.band, metalness: 0.2, roughness: 0.5 })],
    ];
    for (const [parts, mat] of ballMats) {
      const geo = mergeParts(parts);
      if (geo) this.balls.push(new THREE.InstancedMesh(geo, mat, MAX_DROPS));
    }
    // volcanic bombs: a red-hot lump of basalt and a ring on the ground where it will land
    this.bombRocks = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(2.6, 0),
      new THREE.MeshStandardMaterial({ color: 0x2a1a14, emissive: 0xff5208, emissiveIntensity: 2.4, roughness: 1, flatShading: true }),
      MAX_BOMBS,
    );
    this.bombMarks = new THREE.InstancedMesh(
      mergeGeometries([
        new THREE.RingGeometry(0.62, 1, 32).rotateX(-Math.PI / 2),
        new THREE.CircleGeometry(0.62, 32).rotateX(-Math.PI / 2).translate(0, -0.05, 0),
      ])!,
      new THREE.MeshBasicMaterial({ color: 0xff6a18, toneMapped: false, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
      MAX_BOMBS,
    );

    // the hook head: the same piece of iron as in the menu
    const hookGeo = mergeParts(hookHeadParts())!;
    this.hookHeads = new THREE.InstancedMesh(hookGeo, new THREE.MeshStandardMaterial({ color: HOOK_COLORS.metal, metalness: 0.85, roughness: 0.3 }), MAX_HOOKS);
    this.hookHeads.castShadow = true;
    for (const m of [this.bullets, this.rockets, ...this.mines, ...this.balls, ...this.c4s, this.hookHeads, this.bombRocks, this.bombMarks]) {
      m.count = 0;
      m.frustumCulled = false;
      this.scene.add(m);
    }
    this.rockets.castShadow = true;

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /**
   * Called after the window changes size. The HUD is plain HTML placed at pixel positions worked out
   * from the windows, so it has to be laid out again – otherwise it stays where the old window was.
   */
  onResize: (() => void) | null = null;

  resize() {
    this.width = window.innerWidth; this.height = window.innerHeight;
    // On a 4K TV a pixelRatio of 2 means four times the pixels and therefore a longer frame – and a longer frame
    // is control latency outright (input is processed between frames). 1.5 is a sensible cap.
    this.renderer.setPixelRatio(this.quality === 'high' ? Math.min(window.devicePixelRatio || 1, 1.5) : 1);
    this.renderer.setSize(this.width, this.height, false);
    this.onResize?.();
  }

  setQuality(q: 'high' | 'low') {
    this.quality = q;
    this.renderer.shadowMap.enabled = q === 'high';
    if (this.world) this.world.sun.castShadow = q === 'high';
    for (const c of this.cars) c.blob.visible = q === 'low';
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
    this.resize();
  }

  // ------------------------------------------------------------ track / world
  setTrack(track: Track) {
    this.track = track;
    this.droneS = 0;
    this.tvCut = true;
    if (this.world) { this.scene.remove(this.world.group); this.world.dispose(); }
    this.world = buildWorld(track);
    this.scene.add(this.world.group);
    const th = this.world.theme;
    this.scene.fog = new THREE.Fog(th.fog, th.fogNear, th.fogFar);
    this.renderer.toneMappingExposure = th.exposure;
    this.effects.dust.setHex(th.dust);
    this.world.sun.castShadow = this.quality === 'high';

    // paint reflections: an environment map from the sky (plus a few "neons" at night)
    const envScene = new THREE.Scene();
    const sky = this.world.sky.clone();
    envScene.add(sky);
    if (th.night) {
      // the colours of the "neons" in the paint reflections: the airport has sodium orange and cold runway blue
      const cards: [number, number, number, number][] = this.track.def.theme === 'airport'
        ? [[0xffa23c, 300, 120, 0], [0x6fa8ff, -300, 100, 80], [0xff7a2a, 0, 160, -320], [0xe8f2ff, 80, 90, 320]]
        : [[0xff2bd0, 300, 120, 0], [0x22e0ff, -300, 100, 80], [0xffb060, 0, 160, -320], [0x8060ff, 80, 90, 320]];
      for (const [c, x, y, z] of cards) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(260, 110), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2.2), side: THREE.DoubleSide }));
        m.position.set(x, y, z);
        m.lookAt(0, 0, 0);
        envScene.add(m);
      }
    }
    this.envRT?.dispose();
    this.envRT = this.pmrem.fromScene(envScene, 0, 1, 4000);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = th.env;
  }

  // ------------------------------------------------------------ a new race
  setSim(sim: Sim, viewCarIds: number[]) {
    for (const c of this.cars) { this.carGroup.remove(c.v.root); disposeCar(c.v); (c.tag.material as THREE.SpriteMaterial).map?.dispose(); c.tag.material.dispose(); }
    this.cars = [];
    this.effects.clear();
    for (const b of this.blasts) {
      for (const o of [b.ball, b.ring, b.wall, b.scorch]) { this.scene.remove(o); (o.material as THREE.Material).dispose(); }
    }
    this.blasts.length = 0;
    const night = !!this.world?.theme.night;
    for (const c of sim.cars) {
      const v = buildCar(c.stats.shape, c.color, c.gun, c.sec);
      const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTagTexture(c.name, hexCss(c.tagColor)), depthWrite: false, transparent: true, fog: false }));
      tag.scale.set(3.0, 0.75, 1);
      tag.position.y = v.roofY + 1.15;
      tag.renderOrder = 20;
      v.root.add(tag);
      let headlight: THREE.Mesh | null = null;
      if (night) {
        headlight = new THREE.Mesh(
          new THREE.PlaneGeometry(9, 20).rotateX(-Math.PI / 2).rotateY(Math.PI),
          new THREE.MeshBasicMaterial({ map: this.headTex, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, color: 0xfff0d0 }),
        );
        headlight.position.set(0, 0.08, c.stats.shape.length / 2 + 7.5);
        headlight.renderOrder = 3;
        v.root.add(headlight);
      }
      const blob = new THREE.Mesh(
        new THREE.PlaneGeometry(c.stats.shape.width * 1.7, c.stats.shape.length * 1.5).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: this.blobTex, transparent: true, depthWrite: false, opacity: 0.9 }),
      );
      blob.position.y = 0.05;
      blob.visible = this.quality === 'low';
      v.root.add(blob);
      this.carGroup.add(v.root);
      this.cars.push({ v, tag, headlight, blob, wrecked: false, roll: 0, pitch: 0, smokeAcc: 0, tireAcc: 0, fireAcc: 0, dustAcc: 0, gunSpin: 0 });
    }
    // crates
    this.pickupGroup.clear();
    this.pickupMeshes.clear();
    for (const p of sim.pickups) {
      let mat = this.pickupMats.get(p.kind);
      if (!mat) {
        const t = pickupTexture(p.kind);
        mat = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 1.3, roughness: 0.4, metalness: 0.3 });
        this.pickupMats.set(p.kind, mat);
      }
      const g = new THREE.Group();
      const boxM = new THREE.Mesh(this.pickupGeo, mat);
      boxM.castShadow = true;
      const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: PICKUP_HEX[p.kind], transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      ring.position.y = 0.07;
      g.add(boxM, ring);
      g.position.set(p.x, p.y, p.z);
      this.pickupGroup.add(g);
      this.pickupMeshes.set(p.id, g);
    }
    this.setViews(viewCarIds);
  }

  /** Screen split: 1 player = the whole screen, 2 = above each other, 3–4 = a 2×2 grid (with 3 players the fourth window is the TV camera). */
  setViews(carIds: number[]) {
    const n = carIds.length;
    const ids = n === 0 ? [-1] : n === 3 ? [...carIds, -1] : carIds.slice(0, 4);
    const rects =
      ids.length === 1 ? [{ x: 0, y: 0, w: 1, h: 1 }]
      : ids.length === 2 ? [{ x: 0, y: 0, w: 1, h: 0.5 }, { x: 0, y: 0.5, w: 1, h: 0.5 }]
      : [{ x: 0, y: 0, w: 0.5, h: 0.5 }, { x: 0.5, y: 0, w: 0.5, h: 0.5 }, { x: 0, y: 0.5, w: 0.5, h: 0.5 }, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }];
    this.rigs = ids.map((carId, i) => ({
      cam: new THREE.PerspectiveCamera(62, 1, 0.5, 4000),
      carId, heading: 0, fov: 62, shake: 0, init: false, rect: rects[i],
    }));
  }

  /** The rectangles of the individual views in CSS pixels (for the HUD). */
  getRects(): ViewRect[] {
    return this.rigs.map((r) => ({ x: r.rect.x * this.width, y: r.rect.y * this.height, w: r.rect.w * this.width, h: r.rect.h * this.height, carId: r.carId }));
  }

  /** The beam mesh for car `i` (a cylinder along the Z axis of unit length). */
  private beam(i: number): THREE.Mesh {
    let m = this.beams[i];
    if (m) return m;
    this.beamGeo ??= new THREE.CylinderGeometry(1, 1, 1, 8, 1).rotateX(Math.PI / 2);
    m = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false, fog: false,
    }));
    m.frustumCulled = false;
    this.scene.add(m);
    this.beams[i] = m;
    return m;
  }

  /**
   * EMP wave `i`: two thin rings (one along the ground, the other at car height) that race outwards.
   * Deliberately not a sphere or a transparent wall – the camera is often in the wave's way and a surface across half
   * the screen would wash the image out with additive blending. Two rings are cheap and readable.
   */
  private wave(i: number): [THREE.Mesh, THREE.Mesh] {
    if (this.waves[i]) return [this.waves[i], this.waveRings[i]];
    // an annulus: when scaled up it stays relatively thin, however big the wave gets
    this.waveGeo ??= new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2);
    this.waveRingGeo ??= new THREE.RingGeometry(0.965, 1, 48).rotateX(-Math.PI / 2);
    const mat = () => new THREE.MeshBasicMaterial({
      color: 0x4fc3ff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide,
    });
    const high = new THREE.Mesh(this.waveGeo, mat());
    const ground = new THREE.Mesh(this.waveRingGeo, mat());
    for (const m of [high, ground]) { m.frustumCulled = false; this.scene.add(m); }
    this.waves[i] = high;
    this.waveRings[i] = ground;
    return [high, ground];
  }

  /** The rope mesh for hook `i` (the same cylinder as the beam, only dark and thin). */
  private rope(i: number): THREE.Mesh {
    let m = this.ropes[i];
    if (m) return m;
    this.beamGeo ??= new THREE.CylinderGeometry(1, 1, 1, 8, 1).rotateX(Math.PI / 2);
    m = new THREE.Mesh(this.beamGeo, new THREE.MeshStandardMaterial({ color: 0x59616e, metalness: 0.5, roughness: 0.6 }));
    m.frustumCulled = false;
    this.scene.add(m);
    this.ropes[i] = m;
    return m;
  }

  /**
   * Shield bubble `i`: a solid sphere with a wire net over it, both additive –
   * it stays visible from inside and outside and does not hide the car.
   */
  private guard(i: number): THREE.Group {
    let g = this.guards[i];
    if (g) return g;
    this.guardGeo ??= new THREE.IcosahedronGeometry(1, 2);
    const skin = new THREE.MeshBasicMaterial({
      color: 0x7cd2ff, transparent: true, opacity: 0.13, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
    });
    const mesh = new THREE.MeshBasicMaterial({
      color: 0x8fd8ff, transparent: true, opacity: 0.3, depthWrite: false, wireframe: true,
      blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    });
    g = new THREE.Group();
    g.add(new THREE.Mesh(this.guardGeo, skin));
    const net = new THREE.Mesh(this.guardGeo, mesh);
    net.scale.setScalar(1.03);
    g.add(net);
    g.frustumCulled = false;
    this.scene.add(g);
    this.guards[i] = g;
    return g;
  }

  /**
   * The beacon over a planted charge: a column of light, a ring on the ground and a slowly turning
   * marker above it. Only the car that planted it ever sees this – render() decides that per window –
   * because a charge everybody could see would never catch anybody.
   */
  private c4Mark(i: number): { g: THREE.Group; owner: number } {
    let mk = this.c4Marks[i];
    if (mk) return mk;
    const mat = (o: number) => new THREE.MeshBasicMaterial({
      color: C4_COLORS.glow, transparent: true, opacity: o, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false, fog: false, side: THREE.DoubleSide,
    });
    const g = new THREE.Group();
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 9, 8, 1, true), mat(0.26));
    col.position.y = 4.6;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.78, 1.05, 30).rotateX(-Math.PI / 2), mat(0.5));
    ring.position.y = 0.25;
    const top = new THREE.Mesh(new THREE.OctahedronGeometry(0.5), mat(0.85));
    top.position.y = 9.5;
    for (const o of [col, ring, top]) { o.frustumCulled = false; o.renderOrder = 12; }
    g.add(col, ring, top);
    g.visible = false;
    this.scene.add(g);
    mk = { g, owner: -1 };
    this.c4Marks[i] = mk;
    return mk;
  }

  /** Places a beacon over every planted charge; whose window each belongs in is settled in render(). */
  private markC4(sim: Sim, t: number) {
    let n = 0;
    for (const m of sim.drops) {
      if (m.def.id !== 'c4' || n >= 8) continue;
      const mk = this.c4Mark(n);
      mk.owner = m.owner;
      mk.g.position.set(m.x, m.gy, m.z);
      const beat = 0.5 + 0.5 * Math.sin(t * 3.4 + m.id);
      const [col, ring, top] = mk.g.children as THREE.Mesh[];
      (col.material as THREE.MeshBasicMaterial).opacity = 0.14 + 0.16 * beat;
      const rs = 1 + beat * 0.5;
      ring.scale.set(rs, 1, rs);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - beat * 0.6);
      top.rotation.set(t * 0.9, t * 1.3, 0);
      top.position.y = 9.5 + Math.sin(t * 2.2 + m.id) * 0.35;
      n++;
    }
    for (let i = n; i < this.c4Marks.length; i++) this.c4Marks[i].g.visible = false;
    this.c4MarkN = n;
  }

  /**
   * A C4 blast. The particles do the fire and the smoke; these four meshes do what particles cannot:
   *   ball    the fireball itself – a sphere that swells and burns down from white to dark red
   *   ring    the shock front along the ground, racing out to the full radius
   *   wall    the same front seen from the side: a low wall of lit dust running outward with it
   *   scorch  what is left when it is all over, and it stays
   */
  private addBlast(x: number, y: number, z: number, r: number) {
    this.nukeGeo ??= {
      ball: new THREE.IcosahedronGeometry(1, 3),
      ring: new THREE.RingGeometry(0.82, 1, 72).rotateX(-Math.PI / 2),
      wall: new THREE.CylinderGeometry(1, 1, 1, 72, 1, true),
      disc: new THREE.CircleGeometry(1, 56).rotateX(-Math.PI / 2),
    };
    this.scorchTex ??= scorchTexture();
    const g = this.nukeGeo;
    const lit = (geo: THREE.BufferGeometry, color: number, side: THREE.Side = THREE.FrontSide) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 1, depthWrite: false, side,
        blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
      }));
      m.frustumCulled = false;
      m.renderOrder = 12;
      this.scene.add(m);
      return m;
    };
    const ball = lit(g.ball, 0xffffff);
    const ring = lit(g.ring, 0xffc070, THREE.DoubleSide);
    const wall = lit(g.wall, 0xff8a3c, THREE.DoubleSide);
    const scorch = new THREE.Mesh(g.disc, new THREE.MeshBasicMaterial({
      map: this.scorchTex, transparent: true, opacity: 0, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: true,
    }));
    scorch.frustumCulled = false;
    scorch.renderOrder = 3;
    scorch.position.set(x, y + 0.12, z);
    scorch.scale.setScalar(r * 0.34);
    this.scene.add(scorch);
    this.blasts.push({ ball, ring, wall, scorch, t: 0, r, x, y, z });
  }

  /** One frame of every blast still running. */
  private stepBlasts(dt: number) {
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i];
      b.t += dt;
      const t = b.t, r = b.r, u = r / 130;

      // the fireball: almost instant, then it burns down and drifts up as it goes dark
      const ballLife = 1.6;
      if (t < ballLife) {
        const k = t / ballLife;
        const rad = r * 0.3 * (1 - Math.exp(-t * 8)) * (1 + k * 0.5);
        b.ball.visible = true;
        b.ball.position.set(b.x, b.y + 8 * u + k * 34 * u, b.z);
        b.ball.scale.setScalar(Math.max(0.01, rad));
        const m = b.ball.material as THREE.MeshBasicMaterial;
        // white → yellow → orange → a dull red that the smoke swallows
        m.color.setRGB(1, Math.max(0.07, 1 - k * 1.5), Math.max(0.02, 1 - k * 3.4));
        m.opacity = t < 0.08 ? 1 : Math.max(0, 1 - ((t - 0.08) / (ballLife - 0.08)) ** 1.4);
      } else b.ball.visible = false;

      // the shock front, along the ground and standing up from it – both reach the full radius
      const waveLife = 1.15;
      if (t < waveLife) {
        const k = t / waveLife;
        const rad = Math.max(0.01, r * k ** 0.62);
        const fade = (1 - k) ** 1.5;
        b.ring.visible = true;
        b.ring.position.set(b.x, b.y + 0.5, b.z);
        b.ring.scale.set(rad, 1, rad);
        (b.ring.material as THREE.MeshBasicMaterial).opacity = 0.85 * fade;
        b.wall.visible = true;
        const h = (3 + k * 26) * u;
        b.wall.position.set(b.x, b.y + h / 2, b.z);
        b.wall.scale.set(rad, h, rad);
        (b.wall.material as THREE.MeshBasicMaterial).opacity = 0.3 * fade;
      } else { b.ring.visible = false; b.wall.visible = false; }

      // the scorch comes up quickly and then sits there for half a minute
      const sm = b.scorch.material as THREE.MeshBasicMaterial;
      sm.opacity = t < 0.5 ? (t / 0.5) * 0.85 : 0.85 * Math.max(0, 1 - (t - 0.5) / 34);

      if (t > 35) {
        for (const o of [b.ball, b.ring, b.wall, b.scorch]) {
          this.scene.remove(o);
          (o.material as THREE.Material).dispose();
        }
        this.blasts.splice(i, 1);
      }
    }
  }

  /**
   * The shimmer of invisibility `i`: a bare wire shell. It is shown only in the window of the car
   * that is cloaked – the others must see nothing at all, otherwise the glow would give it away.
   */
  private cloakShell(i: number): THREE.Mesh {
    let m = this.cloaks[i];
    if (m) return m;
    this.cloakGeo ??= new THREE.IcosahedronGeometry(1, 1);
    m = new THREE.Mesh(this.cloakGeo, new THREE.MeshBasicMaterial({
      color: 0x6fe3c4, transparent: true, opacity: 0.22, depthWrite: false, wireframe: true,
      blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    }));
    m.frustumCulled = false;
    this.scene.add(m);
    this.cloaks[i] = m;
    return m;
  }

  /** Blocker wall `i`: a vertical surface across the track with a scrolling grid. */
  private barrier(i: number): THREE.Mesh {
    let m = this.barriers[i];
    if (m) return m;
    this.barrierTex ??= barrierTexture();
    m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: this.barrierTex, color: 0xc77bff, transparent: true, opacity: 0.45, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
    }));
    m.frustumCulled = false;
    this.scene.add(m);
    this.barriers[i] = m;
    return m;
  }

  // ------------------------------------------------------------ events → effects
  handleEvents(sim: Sim, events: SimEvent[]) {
    const fx = this.effects;
    for (const e of events) {
      switch (e.t) {
        case 'shot': {
          const c = sim.cars[e.car];
          fx.muzzle(e.x, (e.y ?? 0) + this.cars[e.car].v.shoulder + 0.08, e.z, Math.sin(c.h), Math.cos(c.h));
          break;
        }
        case 'hit':
          fx.sparks(e.x, (e.y ?? 0) + 0.9, e.z, 5, 8);
          this.shakeCar(e.car, 0.12);
          break;
        case 'spark': fx.sparks(e.x, (e.y ?? 0) + 0.7, e.z, 4, 7); break;
        case 'guard':
          // the shot scattered against the shield – a blue flash, the car did not even twitch
          fx.flash(e.x, e.y, e.z, 2.4, 1.1, 2.4, 3.4, 0.14);
          fx.sparks(e.x, e.y, e.z, 5, 7, 1.0, 2.2, 3.4);
          break;
        case 'barrier':
          // the car leaned into somebody else's wall – purple sparks and a camera jolt
          fx.sparks(e.x, e.y, e.z, 6, 8, 2.6, 1.2, 3.4);
          if (e.force > 12) this.shakeCar(e.car, Math.min(0.3, e.force * 0.012));
          break;
        case 'beam': {
          const cv = this.cars[e.car];
          cv.v.body.updateWorldMatrix(true, false);
          for (const mz of cv.v.muzzles) {
            const o = cv.v.body.localToWorld(this.tmpVec.copy(mz));
            fx.flash(o.x, o.y, o.z, 1.8, 1.2, 2.4, 3.2, 0.18);
          }
          break;
        }
        case 'wall':
          fx.sparks(e.x, (e.y ?? 0) + 0.6, e.z, Math.min(16, 4 + e.force), 6 + e.force * 0.4);
          this.shakeCar(e.car, Math.min(0.7, e.force * 0.04));
          break;
        case 'land': {
          // a landing from the drop ramp: dust off the wheels and a light shake
          const n = Math.min(14, 3 + Math.round(e.force * 0.4));
          for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2;
            fx.dustPuff(e.x + Math.sin(a) * 1.6, e.z + Math.cos(a) * 1.6, Math.sin(a) * 5, Math.cos(a) * 5, e.y);
          }
          this.shakeCar(e.car, Math.min(0.9, e.force * 0.05));
          break;
        }
        case 'crash':
          fx.sparks(e.x, (e.y ?? 0) + 0.8, e.z, Math.min(20, 5 + e.force), 8 + e.force * 0.4);
          this.shakeCar(e.a, Math.min(0.8, e.force * 0.05));
          this.shakeCar(e.b, Math.min(0.8, e.force * 0.05));
          break;
        case 'nuke': {
          // The C4. Everybody feels this one: the ground wave carries far beyond what it can reach,
          // so even a car on the other side of the map gets a shove of the camera.
          this.addBlast(e.x, e.y, e.z, e.r);
          fx.nuke(e.x, e.y, e.z, e.r);
          for (const r of this.rigs) {
            if (r.carId < 0) continue;
            const c = sim.cars[r.carId];
            const k = Math.max(0, 1 - Math.hypot(c.x - e.x, c.z - e.z) / (e.r * 1.8));
            if (k > 0) r.shake = Math.max(r.shake, 0.3 + 2 * k * k);
          }
          break;
        }
        case 'flare': {
          // a cloud going up: a flat, wide shove rather than the crack of a shell
          this.addBlast(e.x, e.y, e.z, e.r * 0.62);
          for (const r of this.rigs) {
            if (r.carId < 0) continue;
            const c = sim.cars[r.carId];
            const k = Math.max(0, 1 - Math.hypot(c.x - e.x, c.z - e.z) / (e.r * 2.2));
            if (k > 0) r.shake = Math.max(r.shake, 1.5 * k * k);
          }
          break;
        }
        case 'boom':
          fx.explosion(e.x, e.z, e.size, e.y ?? 0);
          for (const r of this.rigs) {
            if (r.carId < 0) continue;
            const c = sim.cars[r.carId];
            const d = Math.hypot(c.x - e.x, c.z - e.z);
            if (d < 45) r.shake = Math.max(r.shake, (1 - d / 45) * 1.3 * e.size);
          }
          break;
        case 'pickup':
          fx.pickupBurst(e.x, e.z, new THREE.Color(PICKUP_HEX[e.kind]), e.y ?? 0);
          break;
        case 'respawn': {
          const c = sim.cars[e.car];
          fx.flash(c.x, c.y + 1, c.z, 9, 0.8, 1.6, 3.0, 0.3);
          break;
        }
      }
    }
  }

  private shakeCar(carId: number, amount: number) {
    for (const r of this.rigs) if (r.carId === carId) r.shake = Math.max(r.shake, amount);
  }

  // ------------------------------------------------------------ syncing with the simulation
  update(sim: Sim, dt: number) {
    this.time += dt;
    const fx = this.effects;
    const t = this.time;
    this.stepBlasts(dt);

    sim.cars.forEach((c, i) => {
      const cv = this.cars[i];
      if (!cv) return;
      const v = cv.v;
      const fxd = Math.sin(c.h), fzd = Math.cos(c.h);
      v.root.position.set(c.x, c.y, c.z);
      v.root.rotation.y = c.h;

      if (c.dead !== cv.wrecked) { cv.wrecked = c.dead; setWrecked(v, c.dead); }
      cv.tag.visible = !c.dead;
      if (cv.headlight) cv.headlight.visible = !c.dead;

      if (c.dead) {
        // the wreck bounces and burns
        const k = 2.6 - c.deadT;
        v.root.position.y = c.y + Math.max(0, 7 * k - 9.5 * k * k);
        v.body.rotation.x = Math.min(0.5, k * 1.2) * 0.4;
        v.body.rotation.z = 0.12;
        cv.fireAcc += dt * 26;
        while (cv.fireAcc > 1) { cv.fireAcc--; fx.wreckFire(c.x, v.root.position.y + 0.9, c.z); }
        v.root.visible = true;
        return;
      }
      v.root.visible = c.invuln <= 0 || Math.floor(t * 14) % 2 === 0;

      // body roll – the roadway slope is added to acceleration/braking
      const rollT = THREE.MathUtils.clamp(c.yawRate * c.speed * 0.0017, -0.1, 0.1);
      const pitchT = THREE.MathUtils.clamp(-c.accel * 0.0032, -0.05, 0.07) - Math.atan(c.grade);
      const k = Math.min(1, dt * 9);
      cv.roll += (rollT - cv.roll) * k; cv.pitch += (pitchT - cv.pitch) * k;
      v.body.rotation.z = cv.roll;
      v.body.rotation.x = cv.pitch;
      v.body.position.y = Math.abs(c.speed) > 3 ? Math.sin(t * 31 + i) * 0.006 : Math.sin(t * 22 + i) * 0.004; // engine vibration
      // the light cone tilts with the roadway on a slope, so it does not drive into the hill
      if (cv.headlight) {
        const ga = Math.atan(c.grade);
        cv.headlight.rotation.x = -ga;
        cv.headlight.position.y = 0.08 + Math.tan(ga) * (c.stats.shape.length / 2 + 7.5);
      }

      // wheels
      const spin = (c.speed * dt) / c.stats.shape.wheelR;
      for (let w = 0; w < 4; w++) v.spins[w].rotation.x += spin;
      v.wheels[0].rotation.y = v.wheels[1].rotation.y = -c.steer * 0.42;

      // minigun: the barrel bundle spins up while firing and winds down after the trigger is released
      if (v.gunSpins.length) {
        const want = c.fireCd > 0 ? 34 : 0;
        cv.gunSpin += (want - cv.gunSpin) * Math.min(1, dt * (want ? 9 : 2.4));
        if (cv.gunSpin > 0.02) for (const g of v.gunSpins) g.rotation.z += cv.gunSpin * dt;
      }

      // lights + a flash when hit
      v.rearLights.emissiveIntensity = Math.max(c.input.brake, c.assistK) > 0.1 ? 4.5 : 1.4;
      const fl = c.hitFlash * 3;
      v.paint.emissive.setRGB(fl, fl * 0.8, fl * 0.6);

      // particles
      const rearX = c.x - fxd * (c.stats.shape.length / 2), rearZ = c.z - fzd * (c.stats.shape.length / 2);
      if (c.nitroOn) {
        for (const sx of [-0.5, 0.5]) {
          fx.nitroFlame(rearX - fzd * sx, c.y + v.shape.ground + 0.14, rearZ + fxd * sx, c.vx - fxd * 9, c.vz - fzd * 9);
        }
      }
      if ((c.drifting || c.slip > 5.5) && Math.abs(c.speed) > 8) {
        cv.tireAcc += dt * 46;
        while (cv.tireAcc > 1) { cv.tireAcc--; const sx = Math.random() < 0.5 ? -0.8 : 0.8; fx.tireSmoke(rearX - fzd * sx + fxd * 0.6, rearZ + fxd * sx + fzd * 0.6, c.vx, c.vz, c.y); }
      }
      // dust and spray by surface – sand pours, shallows splash
      const sd = SURFACES[c.surf];
      if (!c.air && sd.dust > 0 && Math.abs(c.speed) > 5) {
        const hard = c.drifting || c.slip > 4 ? 1.9 : 1;
        cv.dustAcc += dt * sd.dust * Math.min(1, Math.abs(c.speed) / 26) * hard;
        if (cv.dustAcc > 6) cv.dustAcc = 6;
        const col = surfColor(c.surf);
        const wet = c.surf === 'wet' || c.surf === 'water';
        while (cv.dustAcc > 1) {
          cv.dustAcc--;
          const sx = Math.random() < 0.5 ? -0.85 : 0.85;
          fx.surfaceSpray(rearX - fzd * sx, rearZ + fxd * sx, c.vx, c.vz, c.y, col.r, col.g, col.b, wet);
        }
      }
      const hpK = c.hp / c.stats.hp;
      if (hpK < 0.5) {
        cv.smokeAcc += dt * (hpK < 0.25 ? 30 : 14);
        while (cv.smokeAcc > 1) { cv.smokeAcc--; fx.damageSmoke(c.x + fxd * 1.2, c.y + v.shoulder + 0.1, c.z + fzd * 1.2, c.vx, c.vz, hpK < 0.25); }
      }
    });

    // projectiles
    const d = this.dummy;
    let n = 0;
    for (const b of sim.bullets) {
      if (n >= 400) break;
      d.position.set(b.x, b.y, b.z);
      d.rotation.set(0, Math.atan2(b.vx, b.vz), 0);
      // the heavier machine gun has a bigger and longer tracer
      d.scale.set(b.gun.tracer, b.gun.tracer, 0.7 + b.gun.tracer * 0.5);
      d.updateMatrix();
      this.bullets.setMatrixAt(n, d.matrix);
      this.bullets.setColorAt(n, this.tmpColor.setHex(b.gun.color));
      n++;
    }
      // we only send to the GPU when there is something to draw (or it has just been emptied)
    const hadBullets = this.bullets.count;
    this.bullets.count = n;
    if (n || hadBullets) {
      this.bullets.instanceMatrix.needsUpdate = true;
      if (this.bullets.instanceColor) this.bullets.instanceColor.needsUpdate = true;
    }

    // volcanic bombs: a red-hot rock falls and a ring blinks on the ground below it
    let nbomb = 0;
    for (const b of sim.bombs) {
      if (nbomb >= MAX_BOMBS) break;
      d.position.set(b.x, b.y, b.z);
      d.rotation.set(b.y * 0.21, b.y * 0.13, 0);
      d.scale.setScalar(1);
      d.updateMatrix();
      this.bombRocks.setMatrixAt(nbomb, d.matrix);
      // the ring shrinks and blinks faster as the impact approaches
      const k = Math.max(0, Math.min(1, 1 - b.eta / 2.8));
      const blink = 0.55 + 0.45 * Math.sin(this.time * (6 + k * 26));
      const r = BOMB_MARK_R * (1.9 - 0.9 * k) * (0.88 + 0.12 * blink);
      d.position.set(b.x, b.gy + 0.45, b.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(r, 1, r);
      d.updateMatrix();
      this.bombMarks.setMatrixAt(nbomb, d.matrix);
      nbomb++;
      fx.bombTrail(b.x, b.y - 1.5, b.z);
    }
    const hadBombs = this.bombRocks.count;
    this.bombRocks.count = nbomb;
    this.bombMarks.count = nbomb;
    if (nbomb || hadBombs) {
      this.bombRocks.instanceMatrix.needsUpdate = true;
      this.bombMarks.instanceMatrix.needsUpdate = true;
    }

    // laser beams: they run from the weapon muzzles (for PRISM out of both doors) and end where they reached
    this.beams.forEach((m) => (m.visible = false));
    sim.cars.forEach((c, i) => {
      const cv = this.cars[i];
      if (!cv) return;
      // the weapon lenses glow by charge, so you can see on the car that it is about to fire
      if (c.gun.kind !== 'bullet') {
        const k = c.beam > 0 ? 1 : c.charge / (c.gun.chargeMax ?? 1);
        // on a fully charged EMP the core still pulses, so you can tell it can be fired
        const pulse = c.gun.kind === 'emp' && k >= 1 ? 1.15 + Math.sin(t * 9) * 0.35 : 0.3 + 0.7 * k;
        cv.v.laser.color.setHex(c.gun.color).multiplyScalar(c.gun.kind === 'emp' ? pulse : 0.3 + 0.7 * k);
      }
      if (c.beam <= 0 || c.dead) return;
      const fade = Math.min(1, c.beam * 3);                     // it fades out at the end
      const fx2 = Math.sin(c.h), fz2 = Math.cos(c.h);
      cv.v.body.updateWorldMatrix(true, false);
      c.beamLen.forEach((raw, k) => {
        const m = this.beam(i * 2 + k);
        const len = Math.max(0.8, raw);
        const r = (0.15 + Math.sin(t * 48 + i + k) * 0.015) * fade; // it pulses a little
        // the start of the beam is exactly at the muzzle
        const mz = cv.v.muzzles[Math.min(k, cv.v.muzzles.length - 1)];
        const o = mz ? cv.v.body.localToWorld(this.tmpVec.copy(mz)) : this.tmpVec.set(c.x + fx2 * 1.6, c.y + cv.v.shoulder, c.z + fz2 * 1.6);
        const ox = o.x, oy = o.y, oz = o.z;
        m.visible = true;
        m.position.set(ox + fx2 * (len / 2), oy, oz + fz2 * (len / 2));
        m.rotation.set(0, c.h, 0);
        m.scale.set(r, r, len);
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.color.setHex(c.gun.color);
        mat.opacity = 0.5 + 0.35 * fade;
        fx.flash(ox + fx2 * 0.3, oy, oz + fz2 * 0.3, 0.85 * fade, 1.4, 2.6, 3.0, 0.06);
        if (raw < c.gun.range - 0.5) fx.sparks(ox + fx2 * len, oy, oz + fz2 * len, 2, 6, 1.6, 2.6, 3.2);
      });
    });

    n = 0;
    for (const r of sim.rockets) {
      if (n >= 24) break;
      d.position.set(r.x, r.y, r.z);
      d.rotation.set(0, r.h, t * 9);
      d.updateMatrix();
      this.rockets.setMatrixAt(n++, d.matrix);
      fx.rocketTrail(r.x, r.y, r.z, Math.sin(r.h), Math.cos(r.h));
    }
    const hadRockets = this.rockets.count;
    this.rockets.count = n;
    if (n || hadRockets) this.rockets.instanceMatrix.needsUpdate = true;

    // mines and balls lie in one list, but each is drawn with its own set of meshes
    n = 0;
    let nb = 0;
    let nc = 0;
    for (const m of sim.drops) {
      if (m.def.id === 'c4') {
        if (nc >= 8) continue;
        d.position.set(m.x, m.gy, m.z);
        d.rotation.set(0, m.yaw, 0);
        // it settles into place in the first moment after being planted
        d.scale.setScalar(m.arm > 0 ? 0.8 + 0.2 * (1 - m.arm / (m.def.arm ?? 0.3)) : 1);
        d.updateMatrix();
        for (const im of this.c4s) im.setMatrixAt(nc, d.matrix);
        // the light blinks slowly, the way something live and waiting does
        const bl = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 4.5 + m.id));
        this.c4Light?.setColorAt(nc, this.tmpColor.setHex(C4_COLORS.glow).multiplyScalar(0.3 + 1.1 * bl));
        nc++;
        continue;
      }
      if (m.def.id === 'ball') {
        if (nb >= MAX_DROPS) continue;
        d.position.set(m.x, m.gy + m.y + BALL_R, m.z);
        d.rotation.set(m.roll, m.yaw, 0, 'YXZ');  // it rolls in the direction it flies
        d.updateMatrix();
        for (const im of this.balls) im.setMatrixAt(nb, d.matrix);
        nb++;
        continue;
      }
      if (n >= MAX_DROPS) continue;
      // mine: unarmed it only smoulders, armed it pulses slowly, triggered it blinks at full
      d.position.set(m.x, m.gy, m.z);
      d.rotation.set(0, m.id * 1.37, 0);
      d.scale.setScalar(m.arm > 0 ? 0.75 + 0.25 * (1 - m.arm / (m.def.arm ?? 0.8)) : 1); // it "settles" when dropped
      d.updateMatrix();
      for (const im of this.mines) im.setMatrixAt(n, d.matrix);
      const blink = m.fuse > 0 ? 1 : m.arm > 0 ? 0.2 : 0.45 + Math.sin(t * 5 + m.id) * 0.4;
      this.mineLight?.setColorAt(n, this.tmpColor.setHex(MINE_COLORS.glow).multiplyScalar(0.35 + 0.8 * blink));
      d.scale.setScalar(1);
      n++;
    }
    const hadMines = this.mines[0]?.count ?? 0;
    if (n || hadMines) {
      for (const im of this.mines) { im.count = n; im.instanceMatrix.needsUpdate = true; }
      if (this.mineLight?.instanceColor) this.mineLight.instanceColor.needsUpdate = true;
    }
    const hadBalls = this.balls[0]?.count ?? 0;
    if (nb || hadBalls) for (const im of this.balls) { im.count = nb; im.instanceMatrix.needsUpdate = true; }
    const hadC4 = this.c4s[0]?.count ?? 0;
    if (nc || hadC4) {
      for (const im of this.c4s) { im.count = nc; im.instanceMatrix.needsUpdate = true; }
      if (this.c4Light?.instanceColor) this.c4Light.instanceColor.needsUpdate = true;
    }
    this.markC4(sim, t);

    // the clouds of flammable smoke. Three blobs each, turning slowly so a cloud is never a plain ball;
    // the age is kept here rather than sent, so the swelling and the drifting apart cost no bandwidth.
    let nf = 0;
    const seen = this.fumeSeen;
    for (const sm of sim.smokes) {
      if (nf >= MAX_SMOKES * 3) break;
      let born = seen.get(sm.id);
      if (born === undefined) { born = t; seen.set(sm.id, t); }
      const age = t - born;
      // it drifts apart over its last second and a half instead of simply vanishing
      const left = Math.max(0, sm.life - age);
      const fade = left < 1.5 ? Math.max(0.12, left / 1.5) : 1;
      for (let k = 0; k < 3; k++) {
        const a = t * (0.21 + k * 0.07) + sm.id * 1.7 + k * 2.1;
        const off = sm.r * 0.33;
        const rad = sm.r * (k === 0 ? 0.78 : 0.58) * fade;
        d.position.set(
          sm.x + Math.cos(a) * off * (k ? 1 : 0.3),
          sm.y + sm.r * (0.45 + 0.1 * Math.sin(a * 1.3)) + (k === 2 ? sm.r * 0.3 : 0),
          sm.z + Math.sin(a) * off * (k ? 1 : 0.3),
        );
        d.rotation.set(a * 0.3, a * 0.5, a * 0.2);
        d.scale.set(rad, rad * 0.82, rad);
        d.updateMatrix();
        this.fumes.setMatrixAt(nf++, d.matrix);
      }
      // a thin trickle of drifting smoke keeps a cloud from looking like a prop, but only while it is young
      if (age < sm.life - 1.5 && age > 0.1) {
        this.fumeAcc += dt * 1.6;
        if (this.fumeAcc > 1) { this.fumeAcc--; fx.fumesDrift(sm.x, sm.y, sm.z, sm.r); }
      }
    }
    if (nf || this.fumes.count) {
      this.fumes.count = nf;
      this.fumes.instanceMatrix.needsUpdate = true;
      this.fumes.visible = nf > 0;
    }
    d.scale.setScalar(1);   // the hook heads below share this dummy and want it at its own size
    if (seen.size > sim.smokes.length * 2 + 8) {
      const live = new Set(sim.smokes.map((sm) => sm.id));
      for (const id of seen.keys()) if (!live.has(id)) seen.delete(id);
    }

    // hooks: the head in the air and the taut rope from the launcher on the bonnet
    this.ropes.forEach((m) => (m.visible = false));
    let nh = 0;
    for (const h of sim.hooks) {
      if (nh >= MAX_HOOKS) break;
      const cv = this.cars[h.owner];
      if (!cv) continue;
      cv.v.body.updateWorldMatrix(true, false);
      const mz = cv.v.hookMuzzle;
      const o = mz
        ? cv.v.body.localToWorld(this.tmpVec.copy(mz))
        : this.tmpVec.set(sim.cars[h.owner].x, sim.cars[h.owner].y + cv.v.shoulder, sim.cars[h.owner].z);
      const ox = o.x, oy = o.y, oz = o.z;
      const hy = h.y;
      const dx = h.x - ox, dy = hy - oy, dz = h.z - oz;
      const len = Math.max(0.4, Math.hypot(dx, dy, dz));
      this.tmpDir.set(dx / len, dy / len, dz / len);
      // the head points along the rope away from the car
      d.position.set(h.x, hy, h.z);
      d.quaternion.setFromUnitVectors(FWD, this.tmpDir);
      d.rotation.z += h.id;                        // so the claws are not all the same
      d.updateMatrix();
      this.hookHeads.setMatrixAt(nh, d.matrix);
      // the rope. While the shooter stands on the brake it goes tight: it thickens and heats up,
      // so anyone watching can see which of the two is anchoring the other.
      const taut = h.target >= 0 ? Math.max(0, Math.min(1, h.taut)) : 0;
      const rope = this.rope(nh);
      rope.visible = true;
      rope.position.set(ox + dx / 2, oy + dy / 2, oz + dz / 2);
      rope.quaternion.setFromUnitVectors(FWD, this.tmpDir);
      const th = 0.05 + 0.06 * taut;
      rope.scale.set(th, th, len);
      const rm = rope.material as THREE.MeshStandardMaterial;
      rm.color.setRGB(0.35 + 0.45 * taut, 0.38 + 0.14 * taut, 0.43);
      rm.emissive.setRGB(1.2 * taut, 0.4 * taut, 0.1 * taut);
      // and the car on the other end drags its wheels along the asphalt
      const tc = sim.cars[h.target];
      const tv = tc && this.cars[h.target];
      if (taut > 0.12 && tc && tv && !tc.air && Math.hypot(tc.vx, tc.vz) > 4) {
        const tfx = Math.sin(tc.h), tfz = Math.cos(tc.h);
        const bx = tc.x - tfx * (tc.stats.shape.length / 2), bz = tc.z - tfz * (tc.stats.shape.length / 2);
        tv.tireAcc += dt * 52 * taut;
        while (tv.tireAcc > 1) {
          tv.tireAcc--;
          const sx = Math.random() < 0.5 ? -0.8 : 0.8;
          fx.tireSmoke(bx - tfz * sx + tfx * 0.5, bz + tfx * sx + tfz * 0.5, tc.vx * 0.6, tc.vz * 0.6, tc.y);
        }
      }
      nh++;
    }
    const hadHooks = this.hookHeads.count;
    if (nh || hadHooks) { this.hookHeads.count = nh; this.hookHeads.instanceMatrix.needsUpdate = true; }

    // shields around the cars and the blockers behind them
    this.guards.forEach((g) => (g.visible = false));
    this.barriers.forEach((m) => (m.visible = false));
    this.cloaks.forEach((m) => (m.visible = false));
    this.cloaked.length = 0;
    let ng = 0, nw = 0;
    for (const c of sim.cars) {
      if (c.dead) continue;
      if (c.cloak > 0) {
        // the shell is only placed here – render() decides whose window it shows up in
        const sh = c.stats.shape;
        const m = this.cloakShell(this.cloaked.length);
        this.cloaked.push(c.id);
        const r = Math.max(sh.length, sh.width) * 0.5;
        m.position.set(c.x, c.y + sh.ground + r * 0.4, c.z);
        m.scale.set(r, r * 0.6, r);
        m.rotation.y = -t * 0.8;
        // the last second blinks, the same as the shield does, so you can tell it is running out
        const dim = c.cloak < 1 && Math.floor(t * 13) % 2 === 0 ? 0.35 : 1;
        (m.material as THREE.MeshBasicMaterial).opacity = (0.16 + Math.sin(t * 5 + c.id) * 0.06) * dim;
      }
      if (c.guard > 0) {
        const sh = c.stats.shape;
        const g = this.guard(ng++);
        g.visible = true;
        const r = Math.max(sh.length, sh.width) * 0.55;
        g.position.set(c.x, c.y + sh.ground + r * 0.5, c.z);
        g.scale.set(r, r * 0.72, r);
        g.rotation.y = t * 0.5;
        // the last second blinks, so you can tell the field is running out
        const dim = c.guard < 1 && Math.floor(t * 13) % 2 === 0 ? 0.3 : 1;
        const pulse = 1 + Math.sin(t * 6.5 + c.id) * 0.22;
        (g.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.opacity = 0.13 * pulse * dim;
        (g.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.opacity = 0.3 * pulse * dim;
      }
      if (c.wall > 0) {
        const b = barrierPose(sim.track, c);
        const m = this.barrier(nw++);
        m.visible = true;
        m.position.set(b.x, b.y + BARRIER_HEIGHT * 0.42, b.z);
        m.scale.set(b.half * 2, BARRIER_HEIGHT, 1);
        // the wall stands facing the direction of travel
        m.rotation.set(0, Math.atan2(b.tx, b.tz), 0);
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.opacity = (c.wall < 1 ? 0.45 * c.wall : 0.45) * (1 + Math.sin(t * 9) * 0.12);
        if (mat.map) {
          mat.map.repeat.set(Math.max(1, Math.round(b.half / 3)), 1);
          mat.map.offset.y = (t * 0.45) % 1;
        }
      }
    }

    // EMP waves: a wall that races outwards from the car and fades along the way
    this.waves.forEach((m) => (m.visible = false));
    this.waveRings.forEach((m) => (m.visible = false));
    sim.waves.forEach((w, i) => {
      if (i >= 8) return;
      const [high, ground] = this.wave(i);
      const k = Math.min(1, w.t / (w.gun.waveTime ?? 0.55));
      const fade = (1 - k) ** 0.7;
      high.visible = ground.visible = true;
      high.position.set(w.x, w.y + 1.4, w.z);
      high.scale.set(w.r * 0.93, 1, w.r * 0.93);     // the upper ring a little behind, like the face of the wave
      ground.position.set(w.x, w.y + 0.06, w.z);
      ground.scale.set(w.r, 1, w.r);
      for (const [m, o] of [[high, 0.8], [ground, 1]] as const) {
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.color.setHex(w.gun.color);
        mat.opacity = o * fade;
      }
    });

    // crates
    for (const p of sim.pickups) {
      const g = this.pickupMeshes.get(p.id);
      if (!g) continue;
      g.visible = p.cooldown <= 0;
      const boxM = g.children[0];
      boxM.rotation.y = t * 1.6 + p.id;
      boxM.rotation.x = 0.35;
      boxM.position.y = 1.35 + Math.sin(t * 2.6 + p.id) * 0.22;
      const s = 1 + Math.sin(t * 4 + p.id) * 0.08;
      g.children[1].scale.set(s, 1, s);
    }

    fx.update(dt);
    this.world?.update(t);
    this.updateCameras(sim, dt);
  }

  private updateCameras(sim: Sim, dt: number) {
    const t = this.time;
    // the TV camera: it circles the car and now and then cuts to another one
    this.tvSwitch -= dt;
    if (this.tvSwitch <= 0 || !sim.cars[this.tvTarget] || sim.cars[this.tvTarget].dead) {
      this.tvSwitch = 11;
      const alive = sim.cars.filter((c) => !c.dead);
      const lead = alive.sort((a, b) => a.rank - b.rank)[Math.floor(Math.random() * Math.min(3, alive.length))];
      this.tvTarget = lead ? lead.id : 0;
      this.tvShotT = 0; // a new car = a new shot
    }
    for (const r of this.rigs) {
      const cam = r.cam;
      const c = sim.cars[r.carId >= 0 ? r.carId : this.tvTarget];
      if (!c) continue;
      r.shake = Math.max(0, r.shake - dt * 2.4);
      // on top of the impacts there is shaking by surface – on sand and lava the camera trembles
      const sh = r.shake * r.shake + c.rumble * 1.8;
      const sx = (Math.random() - 0.5) * sh, sy = (Math.random() - 0.5) * sh;

      if (r.carId < 0) {
        if (this.menuCam) this.droneCamera(r, cam, sim, t, dt);
        else this.tvCamera(r, cam, c, t, dt);
      } else {
      // behind the car: the camera direction eases towards the direction of travel (in a drift you see the car's flank)
        let want = c.h;
        const sp = Math.hypot(c.vx, c.vz);
        if (sp > 6 && c.speed > 0 && !c.dead) want = c.h + angDiff(Math.atan2(c.vx, c.vz), c.h) * 0.55;
        if (!r.init) { r.heading = want; r.init = true; }
      // the camera eases in briskly – slow easing feels like control lag
        r.heading += angDiff(want, r.heading) * (1 - Math.exp(-(c.dead ? 1 : 11) * dt));
        const dx = Math.sin(r.heading), dz = Math.cos(r.heading);
        const speedK = THREE.MathUtils.clamp(Math.abs(c.speed) / 70, 0, 1);
        const dist = (c.dead ? 9.5 : 5.5 + speedK * 1.3) + c.stats.shape.length * 0.22;
        const hgt = c.dead ? 4.0 : 2.35 + c.stats.shape.cabinH;
        cam.position.set(c.x - dx * dist + sx, c.y + hgt + sy, c.z - dz * dist + sx);
        cam.lookAt(c.x + dx * 5, c.y + 1.25 + sy * 0.5, c.z + dz * 5);
        const fovT = 60 + speedK * 13 + (c.nitroOn ? 9 : 0);
        r.fov += (fovT - r.fov) * Math.min(1, dt * 8);
      }
    }
  }

  /**
   * The menu camera: a slow "drone" that drifts above the track, always forward, swaying gently sideways
   * and in height. No cuts – in the lobby and the track picker the backdrop is only an underlay, so nothing
   * happens abruptly and the action stays near the top and bottom edges, where the cards do not cover it.
   */
  private droneCamera(r: Rig, cam: THREE.PerspectiveCamera, sim: Sim, t: number, dt: number) {
    const tr = this.track;
    if (!tr) return;
    const L = tr.length;
    // on a circuit the drone keeps a little way behind the leading car, so there is always something happening in shot
    const lead = sim.cars.find((c) => !c.dead && c.rank === 1);
    let step = 17 * dt;
    if (lead && !tr.def.open) {
      let d = lead.ti * tr.step - 120 - this.droneS;
      d = ((d % L) + L) % L;
      if (d > L / 2) d -= L;
      step = THREE.MathUtils.clamp(d, 9 * dt, 46 * dt); // always forward and never jerky
    }
    this.droneS = (this.droneS + step + L) % L;
    const i = Math.floor(this.droneS / tr.step) % tr.n;
    const j = (i + Math.round(75 / tr.step)) % tr.n;
    const side = Math.sin(t * 0.055) * 13;
    const hgt = 17 + Math.sin(t * 0.041) * 5;
    const want = this.tmpVec.set(tr.x[i] + tr.nx[i] * side, tr.y[i] + hgt, tr.z[i] + tr.nz[i] * side);
    const look = this.tmpVec2.set(tr.x[j], tr.y[j] + 0.6, tr.z[j]);
    if (this.tvCut) { this.tvPos.copy(want); this.tvLook.copy(look); this.tvFov = 46; this.tvCut = false; }
    else {
      this.tvPos.lerp(want, 1 - Math.exp(-3 * dt));
      this.tvLook.lerp(look, 1 - Math.exp(-2 * dt));
    }
    cam.position.copy(this.tvPos);
    cam.lookAt(this.tvLook);
    r.fov = 46;
    r.init = true;
  }

  /**
   * The TV camera in a window with no player: it alternates three shot types
   * (a low chase behind the car, a fly-by past a standing camera, a crane from above) and cuts between them.
   * Within a shot the position is smoothed, so the camera "flies" and does not snatch.
   */
  private tvCamera(r: Rig, cam: THREE.PerspectiveCamera, c: Car, t: number, dt: number) {
    const fx = Math.sin(c.h), fz = Math.cos(c.h);
    const sp = Math.abs(c.speed), speedK = THREE.MathUtils.clamp(sp / 70, 0, 1);
    this.tvShotT -= dt;
    // a fly-by ends as soon as the car drives past the camera
    if (this.tvShot === SHOT_FLYBY && (c.x - this.tvAnchor.x) * fx + (c.z - this.tvAnchor.z) * fz > 26) this.tvShotT = 0;
    if (this.tvShotT <= 0) this.pickTvShot(c, fx, fz, sp);

    const want = this.tmpVec.set(0, 0, 0);
    let lookX = c.x, lookY = c.y + 1.1, lookZ = c.z, fov = 52, k = 6;
    if (this.tvShot === SHOT_FLYBY) {
      // the camera stands by the track and the car passes it
      want.copy(this.tvAnchor);
      fov = 44;
      k = 2.5;
    } else if (this.tvShot === SHOT_CRANE) {
      // crane: it descends from above behind the car
      const p = THREE.MathUtils.clamp(1 - this.tvShotT / 7, 0, 1);
      want.set(c.x - fx * (30 - p * 12), c.y + 24 - p * 11, c.z - fz * (30 - p * 12));
      fov = 48;
      k = 3;
    } else {
      // a low chase behind the car (it keeps close, so the car does not run away)
      const dist = 8 + speedK * 3;
      want.set(c.x - fx * dist, c.y + 1.5 + Math.sin(t * 0.4) * 0.25, c.z - fz * dist);
      lookX = c.x + fx * 7; lookZ = c.z + fz * 7; lookY = c.y + 1.3;
      fov = 62 + speedK * 10;
      k = 9;
    }
    if (this.tvCut) { this.tvPos.copy(want); this.tvLook.set(lookX, lookY, lookZ); this.tvFov = fov; this.tvCut = false; }
    else {
      const a = 1 - Math.exp(-k * dt);
      this.tvPos.lerp(want, a);
      this.tvLook.lerp(this.tmpVec2.set(lookX, lookY, lookZ), 1 - Math.exp(-5 * dt));
      this.tvFov += (fov - this.tvFov) * Math.min(1, dt * 3);
    }
    cam.position.copy(this.tvPos);
    cam.lookAt(this.tvLook);
    r.fov = this.tvFov;
    r.init = true;
  }

  /** Picks the next shot type (never the same one twice in a row) and prepares its fixed point. */
  private pickTvShot(c: Car, fx: number, fz: number, sp: number) {
    // a fly-by only makes sense for a moving car – a standing one would never reach the camera
    const opts = sp > 14 ? [SHOT_CHASE, SHOT_FLYBY, SHOT_CRANE] : [SHOT_CHASE, SHOT_CRANE];
    const pool = opts.filter((o) => o !== this.tvShot);
    this.tvShot = pool[Math.floor(Math.random() * pool.length)] ?? SHOT_CHASE;
    this.tvShotT = this.tvShot === SHOT_FLYBY ? 7 : 6 + Math.random() * 3;
    this.tvCut = true;
    if (this.tvShot === SHOT_FLYBY) {
      // a point a little ahead of the car and to the side – the car will drive past it
      const side = Math.random() < 0.5 ? 1 : -1;
      const ahead = 36 + sp * 0.9;
      this.tvAnchor.set(c.x + fx * ahead + fz * side * 10, c.y + 2.2, c.z + fz * ahead - fx * side * 10);
    }
  }

  // ------------------------------------------------------------ track preview
  /**
   * Renders a single frame of the current scene and returns it as a JPEG (data URL).
   * Used for the images on the cards in the track picker. Call after setTrack() + setSim(sim, []).
   */
  snapshot(sim: Sim, width = 640, height = 360): string {
    this.update(sim, 1 / 60);
    const rig = this.rigs[0];
    const order = [...sim.cars].sort((a, b) => a.rank - b.rank);
    const c = order[Math.min(1, order.length - 1)];
    if (rig && c) {
      // the camera at an angle from the front onto the second car in the order, so both the car and a bit of track are in shot
      const a = c.h + 0.55;
      rig.cam.position.set(c.x + Math.sin(a) * 9.5, c.y + 2.6, c.z + Math.cos(a) * 9.5);
      rig.cam.lookAt(c.x - Math.sin(c.h) * 4, c.y + 1.1, c.z - Math.cos(c.h) * 4);
      rig.fov = 58;
      this.tvTarget = c.id;
    }
    this.render(sim);
    const src = this.renderer.domElement;
    const out = document.createElement('canvas');
    out.width = width; out.height = height;
    const g = out.getContext('2d')!;
    // crop to the preview aspect ratio
    const k = Math.min(src.width / width, src.height / height);
    const sw = width * k, sh = height * k;
    g.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, width, height);
    return out.toDataURL('image/jpeg', 0.82);
  }

  // ------------------------------------------------------------ drawing
  render(sim: Sim | null) {
    const rn = this.renderer;
    const W = this.width, H = this.height;
    rn.setScissorTest(false);
    rn.setViewport(0, 0, W, H);
    rn.setClearColor(0x000000, 1);
    rn.clear();
    rn.setScissorTest(true);
    const world = this.world;
    // invisibility is decided per window, so the state a cloaked car came in with (it blinks while
    // it is invulnerable) has to be kept aside – otherwise the first window would switch it off for good
    const cloakWas = this.cloaked.map((id) => this.cars[id]?.v.root.visible ?? false);
    for (const r of this.rigs) {
      const x = Math.round(r.rect.x * W), w = Math.round(r.rect.w * W), h = Math.round(r.rect.h * H);
      const y = H - Math.round(r.rect.y * H) - h; // WebGL has its origin at the bottom left
      rn.setViewport(x, y, w, h);
      rn.setScissor(x, y, w, h);
      const cam = r.cam;
      cam.aspect = w / h;
      // in a wide/low window we keep the horizontal field of view sensible
      cam.fov = cam.aspect > 2.4 ? r.fov * 0.8 : r.fov;
      cam.updateProjectionMatrix();
      pointScale.value = (h * rn.getPixelRatio()) / (2 * Math.tan((cam.fov * Math.PI) / 360));
      if (world) {
        // shadows: the light "follows" the place this camera is looking at
        const c = sim?.cars[r.carId >= 0 ? r.carId : this.tvTarget];
        const fxp = c ? c.x + Math.sin(c.h) * 18 : cam.position.x, fzp = c ? c.z + Math.cos(c.h) * 18 : cam.position.z;
        world.sun.target.position.set(fxp, c ? c.y : 0, fzp);
        world.sun.position.set(fxp + world.theme.sunDir.x * 160, (c ? c.y : 0) + world.theme.sunDir.y * 160, fzp + world.theme.sunDir.z * 160);
        world.sky.position.copy(cam.position).setY(0);
        world.follow(cam.position.x, cam.position.z); // open ground: the ground travels with the camera
      }
      // you do not see your own name tag in your own window (it would block the view)
      const own = r.carId >= 0 ? this.cars[r.carId] : null;
      const was = own ? own.tag.visible : false;
      if (own) own.tag.visible = false;
      // invisibility: a cloaked car is drawn only in its own window. Everybody else sees empty road –
      // and because the whole car goes, so do its name tag, its headlights and its shadow.
      for (let i = 0; i < this.cloaked.length; i++) {
        const mine = this.cloaked[i] === r.carId;
        const cv = this.cars[this.cloaked[i]];
        if (cv) cv.v.root.visible = mine && cloakWas[i];
        const sh = this.cloaks[i];
        if (sh) sh.visible = mine;
      }
      // the beacon over a planted charge belongs to whoever planted it, and to nobody else
      for (let i = 0; i < this.c4MarkN; i++) this.c4Marks[i].g.visible = this.c4Marks[i].owner === r.carId;
      rn.render(this.scene, cam);
      if (own) own.tag.visible = was;
    }
    for (let i = 0; i < this.c4MarkN; i++) this.c4Marks[i].g.visible = false;
    // put the cloaked cars back, so a window drawn outside this loop (a preview) is not left with holes
    for (let i = 0; i < this.cloaked.length; i++) {
      const cv = this.cars[this.cloaked[i]];
      if (cv) cv.v.root.visible = cloakWas[i];
    }
    rn.setScissorTest(false);
  }
}
