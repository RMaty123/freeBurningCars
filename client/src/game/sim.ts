/**
 * The game simulation – car physics, weapons, pickups, laps and positions.
 * No graphics: the renderer only reads the state (cars, bullets, rockets…) and the event queue (events).
 *
 * Coordinates: the X/Z plane, Y is up. A car's heading h: forward = (sin h, cos h).
 */
import { BARRIER_BITE, BARRIER_HEIGHT, barrierPose } from './barrier';
import { CarStats } from './cars';
import { BEAM_MIN_CHARGE, beamTime, type GunStats } from './guns';
import type { SecKind, SecStats } from './secondary';
import { Track, heightAt, lateral, locate, wrapIdx } from './track';
import { OBSTACLES, SURFACES, buildTerrainField, type Obstacle, type SurfaceId, type TerrainField } from './terrain';
import { TERRAINS } from './content/terrains';
import { aiThink, AIState, newAI } from './ai';

export interface CarInput {
  steer: number;    // -1 left … 1 right
  throttle: number; // 0…1
  brake: number;    // 0…1 (at a standstill = reverse)
  fire: boolean;
  secondary: boolean;
  /** the second FIRE 2 slot – only cars with `secSlots: 2` have it */
  secondary2: boolean;
  /** the 3rd FIRE 2 slot (T) – the keyboard cheat only, so it is optional everywhere else */
  secondary3?: boolean;
  /** the 4th FIRE 2 slot (F) – the keyboard cheat only */
  secondary4?: boolean;
  /** the DRIFT button – the tail steps out and the car turns faster */
  drift: boolean;
}

export type PickupKind = 'repair' | 'rocket' | 'nitro';

/** Which FIRE 2 slot a press belongs to: 0 = E, 1 = R, and 2 = T / 3 = F from the keyboard cheat. */
export type SecSlot = 0 | 1 | 2 | 3;

export interface Car {
  id: number;
  name: string;
  /** paint colour */
  color: number;
  /** colour of the name tag and the minimap */
  tagColor: number;
  typeIdx: number;
  stats: CarStats;
  /** is it driven by a human? (if not, or once they have finished, the AI drives) */
  human: boolean;
  pid: string | null;
  /** steers smoothly (phone tilt) */
  analog: boolean;
  /** engine off (test ground): the car does not accelerate, cannot reverse and makes no noise */
  engineOff: boolean;
  ai: AIState;
  input: CarInput;

  x: number; z: number; h: number;
  /** the roadway height under the car (m) – in the air, the car's own height */
  y: number;
  /** vertical speed (m/s) – positive up; in the air gravity drives it */
  vy: number;
  /** is the car flying? (a drop off a ramp, the lip of a hill) */
  air: boolean;
  /** how long it has been in the air (s) – for the landing effect */
  airT: number;
  /** longitudinal slope under the car (m/m); positive = uphill */
  grade: number;
  /** what the car is driving on right now (asphalt, sand, lava…) */
  surf: SurfaceId;
  /** how much the terrain shakes it (0…1) – only for the camera, the sound and the particles */
  rumble: number;
  /** how long the car has been in water or lava (s) */
  sink: number;
  vx: number; vz: number;
  /** forward and sideways speed (m/s) */
  speed: number;
  slip: number;
  steer: number;
  yawRate: number;
  /** forward acceleration (for the body pitch) */
  accel: number;

  ti: number;   // index of the track sample
  lat: number;  // lateral offset
  lap: number;  // -1 before crossing the finish line for the first time
  rank: number; // 1 = first
  wrongWay: number;

  hp: number;
  /** remaining time of the boost from the blue crate (s) */
  boost: number;
  /** remaining shield time (s) – the car takes no hits at all while it runs */
  guard: number;
  /** remaining time of the blocker behind the car (s) – nobody overtakes it while it runs */
  wall: number;
  /** remaining invisibility (s) – while it runs nobody sees the car and nothing can lock onto it */
  cloak: number;
  /** the id of the C4 charge this car has planted, -1 = none planted */
  c4: number;
  /** the boost as 0…1 (for the gauge) */
  nitro: number;
  nitroOn: boolean;
  drifting: boolean;
  /** the secondary weapon (FIRE 2) */
  sec: SecStats;
  secAmmo: number;
  /** the second secondary weapon – only on cars with two slots, otherwise null */
  sec2: SecStats | null;
  secAmmo2: number;
  secCd2: number;
  /**
   * FIRE 2 slots beyond the first two (the 3rd on T, the 4th on F). Only the keyboard cheat fills these,
   * so on every other car the three arrays are empty. They are deliberately kept out of the first two
   * slots: those two are what the phone, the bots, the HUD and the snapshot have always known.
   */
  secX: SecStats[];
  secXAmmo: number[];
  secXCd: number[];
  /** cheat: FIRE 2 never runs out of ammo for this car */
  infAmmo: boolean;
  /** the primary weapon (FIRE 1) */
  gun: GunStats;
  /** laser charge (s) – 0 for the other weapons */
  charge: number;
  /** FIRE 1 in the previous frame – to recognise a new press */
  firePrev: boolean;
  /** cheat: the braking assist switched on for this car (a player toggles it even mid-race) */
  assist: boolean;
  /** how much brake the assist is holding right now (0–1) – smoothed so it does not snatch; 0 = doing nothing */
  assistK: number;
  /** how much throttle the assist is taking away right now (0–1) */
  assistLift: number;
  /** jamming after an EMP hit: total time left, time until the arrow flips, the length of one arrow and its direction */
  jam: number; jamT: number; jamEvery: number; jamDir: number;
  /** how much longer the beam burns (s) */
  beam: number;
  /** how long it was meant to burn (for the gauge) */
  beamT: number;
  /** the length of each beam up to the first hit (m) – for drawing only */
  beamLen: number[];
  /** when the beam last hit which car (by id) – so one shot counts once */
  beamHitAt: number[];
  fireCd: number;
  secCd: number;
  gunSide: number;

  dead: boolean;
  deadT: number;
  invuln: number;
  hitFlash: number;
  lastHitBy: number;
  lastHitT: number;
  wallT: number;

  finished: boolean;
  finishTime: number;
  place: number;
  kills: number;
  deaths: number;
  bestLap: number;
  lapStart: number;
  /** AI speed scaling (difficulty + the "rubber band") */
  speedScale: number;
}

export interface Bullet { x: number; y: number; z: number; vx: number; vz: number; life: number; owner: number; ti: number; gun: GunStats; }
export interface Rocket { x: number; y: number; z: number; h: number; speed: number; life: number; owner: number; target: number; ti: number; id: number; }
/**
 * Something a car dropped on the track – a mine or a ball. It runs on the same code, differing only in the numbers
 * in `def` and in the fact that a ball keeps flying and rolling for a while after it is thrown (a mine has zero speeds).
 * `arm` has to tick down before it starts reacting (so a car does not throw it under itself),
 * `fuse` > 0 means somebody else's blast set it off and it will go off shortly too (a chain reaction).
 */
/**
 * The grappling hook. First it flies forward (`fly`), when it hits another car it latches on (`hold`)
 * and the rope pulls the shooter towards the hooked car – or, if the shooter brakes, drags the hooked
 * car back instead (see the rope brake in `stepHooks`). If it misses or time runs out, it reels back (`back`).
 * Every car may have only one in the air.
 */
/**
 * The EMP wave. It expands from the car in a ring and gives everyone it passes for the first time a hit
 * and scrambled steering. `hit` remembers who has already had it, so nobody takes it twice.
 */
export interface Wave {
  owner: number;
  x: number; z: number;
  /** the height of the firing point (m) – the wave stays in its own plane */
  y: number;
  /** how long it has been expanding (s) */
  t: number;
  /** current radius (m) */
  r: number;
  gun: GunStats;
  hit: number[];
  id: number;
}

export interface Hook {
  owner: number;
  /** id of the hooked car, or -1 while the hook is still flying / caught nothing */
  target: number;
  x: number; z: number;
  /** height of the head (m) */
  y: number; vx: number; vz: number;
  state: 'fly' | 'hold' | 'back';
  /** how far the hook has flown (m) – that is how you know it is at the end of its rope */
  flown: number;
  /** remaining pull time (s) */
  t: number;
  /**
   * How taut the rope is (0…1). It follows the shooter's brake pedal: let off and the rope only reels
   * you in, stand on it and it goes tight and starts dragging the other car back. The renderer draws
   * a tight rope differently and the hooked car's tyres smoke by it.
   */
  taut: number;
  /** has the 'anchor' message already gone out for this pull? (so it is sent once, not every frame) */
  strained: boolean;
  def: SecStats;
  id: number;
}

/**
 * A cloud of flammable smoke (the FUMES weapon). It swells for a moment after being dropped and then
 * just sits there. Nothing a car does sets it off – only a laser crossing it or a blast reaching it,
 * and then `fuse` counts the last fraction of a second down before it goes up.
 */
export interface Smoke {
  owner: number;
  x: number; z: number;
  /** the ground height it sits at (m) */
  y: number;
  /** how long it has been lying there (s) */
  t: number;
  /** current radius (m) – it swells to `rMax` in SMOKE_SWELL seconds */
  r: number;
  rMax: number;
  /** total life (s) */
  life: number;
  /** -1 = not lit; otherwise the seconds left before it goes up */
  fuse: number;
  gun: GunStats;
  id: number;
}

export interface Drop {
  x: number; z: number;
  /** height above the ground – a ball bounces, a mine lies at zero */
  y: number;
  /** roadway height where it was dropped (m); `y` is counted above it */
  gy: number;
  vx: number; vz: number; vy: number;
  /** for drawing only: how far the ball has rolled and in which direction */
  roll: number; yaw: number;
  owner: number; arm: number; life: number; fuse: number; def: SecStats; id: number;
}
export interface Pickup { x: number; y: number; z: number; kind: PickupKind; cooldown: number; id: number; }

/**
 * A volcanic bomb. It flies from the sky to a spot picked in advance near the track – before it lands, a ring
 * glows there on the ground, so it can be dodged. On impact it explodes and leaves a glowing crater behind.
 */
export interface Bomb {
  id: number;
  x: number; z: number; y: number;
  vy: number;
  /** terrain height at the target (m) */
  gy: number;
  /** how many seconds it is still falling (for the strength of the warning) */
  eta: number;
}

export type SimEvent =
  | { t: 'count'; n: number }
  | { t: 'go' }
  | { t: 'shot'; car: number; x: number; z: number; y?: number }
  | { t: 'hit'; car: number; x: number; z: number; y?: number }
  | { t: 'spark'; x: number; z: number; y?: number }
  | { t: 'wall'; car: number; x: number; z: number; force: number; y?: number }
  | { t: 'land'; car: number; x: number; z: number; y: number; force: number }
  | { t: 'crash'; a: number; b: number; x: number; z: number; force: number; y?: number }
  | { t: 'boom'; x: number; z: number; size: number; y?: number }
  /** the C4 went off – its own event, because it is less an explosion than an event in the race */
  | { t: 'nuke'; x: number; y: number; z: number; r: number; car: number }
  | { t: 'launch'; car: number; kind: SecKind }
  | { t: 'hooked'; car: number; x: number; z: number; y?: number }
  /** the rope went tight: `car` is being dragged back by `by`, who is standing on the brakes */
  | { t: 'anchor'; car: number; by: number }
  | { t: 'wave'; car: number; x: number; z: number; y?: number }
  | { t: 'charge'; car: number }
  | { t: 'jammed'; car: number }
  /** a canister of flammable smoke was dropped behind the car */
  | { t: 'fumes'; car: number; x: number; z: number; y: number }
  /** a cloud of smoke went up – `r` is the radius of the blast it leaves */
  | { t: 'flare'; x: number; z: number; y: number; r: number; car: number }
  /** the shield swallowed a hit – `x,z,y` is where it chimed against the field */
  | { t: 'guard'; car: number; x: number; z: number; y: number }
  /** a car leaned into somebody else's blocker from behind */
  | { t: 'barrier'; car: number; x: number; z: number; y: number; force: number }
  /** an eruption started – the volcano began throwing bombs */
  | { t: 'erupt' }
  /** a car went into the sea or into the lava */
  | { t: 'sunk'; car: number; x: number; z: number; y: number; lava: boolean }
  /** the laser fired – `len` is how long it will burn (s) */
  | { t: 'beam'; car: number; len: number }
  | { t: 'destroyed'; car: number; by: number }
  | { t: 'respawn'; car: number }
  | { t: 'pickup'; car: number; kind: PickupKind; x: number; z: number; y?: number }
  | { t: 'lap'; car: number; lap: number; time: number }
  | { t: 'finish'; car: number; place: number };

export interface CarEntry {
  name: string;
  /** paint colour (the car's colour) */
  color: number;
  /** colour of the name tag, the minimap and the results – for players their slot colour */
  tagColor: number;
  typeIdx: number;
  stats: CarStats;
  /** the chosen primary weapon */
  gun: GunStats;
  /** the chosen secondary weapon */
  sec: SecStats;
  /** the second secondary weapon (cars with two slots only) */
  sec2?: SecStats | null;
  /** the 3rd and 4th FIRE 2 weapons – the keyboard cheat only */
  secX?: SecStats[];
  /** cheat: FIRE 2 ammo is never used up */
  infAmmo?: boolean;
  /** cheat: the braking assist – the car scrubs off speed before a corner by itself (per player) */
  assist?: boolean;
  human: boolean;
  pid: string | null;
  /** smooth steering (phone tilt) – the wheel may then turn faster than with buttons */
  analog?: boolean;
}

export interface SimOptions {
  laps: number;
  /** the endless demo drive behind the menu */
  attract?: boolean;
  /** 0.85 easy … 1.0 hard */
  aiSkill?: number;
  seed?: number;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/**
 * Where to fire the hook so that it meets a moving target in flight – the classic "leading" of a target.
 * It solves the quadratic |D + V·t| = speed·t, where D is the vector to the target and V its velocity.
 * Returns the direction to the predicted spot, or null when the target runs away faster than the hook flies.
 */
function interceptDir(ox: number, oz: number, t: Car, speed: number): number | null {
  const dx = t.x - ox, dz = t.z - oz;
  const a = t.vx * t.vx + t.vz * t.vz - speed * speed;
  const b = 2 * (dx * t.vx + dz * t.vz);
  const cc = dx * dx + dz * dz;
  let time: number;
  if (Math.abs(a) < 1e-4) {
    if (Math.abs(b) < 1e-6) return null;
    time = -cc / b;
  } else {
    const disc = b * b - 4 * a * cc;
    if (disc < 0) return null;
    const r = Math.sqrt(disc);
    const t1 = (-b + r) / (2 * a), t2 = (-b - r) / (2 * a);
    time = Math.min(...[t1, t2].filter((v) => v > 0));
  }
  if (!Number.isFinite(time) || time <= 0) return null;
  return Math.atan2(dx + t.vx * time, dz + t.vz * time);
}

/** Where the hook launcher sits on the car – on the right of the bonnet, just ahead of the windscreen. */
function hookMuzzle(c: Car): { x: number; z: number } {
  const fx = Math.sin(c.h), fz = Math.cos(c.h);
  // the car points along (sin h, cos h); to the driver's right is therefore (−cos h, sin h)
  const rx = -fz, rz = fx;
  const fwd = c.stats.shape.length * 0.42, side = c.stats.shape.width * 0.3;
  return { x: c.x + fx * fwd + rx * side, z: c.z + fz * fwd + rz * side };
}
export function angDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}
function approach(v: number, target: number, maxStep: number): number {
  return v < target ? Math.min(target, v + maxStep) : Math.max(target, v - maxStep);
}

/** A small deterministic random number generator (so races can be reproduced in a test). */
export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const COUNTDOWN_TIME = 3.6;
/** The most things (mines and balls) that may lie on the track at once – no more are dropped. */
export const MAX_DROPS = 420;
/** How many smoke clouds may lie on the whole track at once (per car it is `smokeMax` on the weapon). */
export const MAX_SMOKES = 72;
/** How long a cloud takes to swell from the canister to its full size (s). */
export const SMOKE_SWELL = 0.7;
/** Ball physics: rolling resistance (1/s), gravity (m/s²) and how much speed is left after a bounce. */
const BALL_DRAG = 1.9, BALL_G = 20, BALL_BOUNCE = 0.42, BALL_R = 0.17;
const BEAM_TWIN: readonly number[] = [-1, 1];
const BEAM_SINGLE: readonly number[] = [0];
const CAR_R = 1.12;       // radius of a car's collision circles (two: front and rear)
const CAR_OFF = 1.0;

/** Gravity for drops off a ramp (m/s²). A touch more than 9.81, so jumps are shorter and easier to read. */
const AIR_G = 17;
/** reach and power of a volcanic bomb */
const BOMB_R = 11;
const BOMB_DAMAGE = 30;
/** How far the roadway under the car has to drop away for the car to lift off (m). */
const AIR_LIFT = 0.035;
/** Over how long a stretch the run-up slope before a jump is measured (m) */
const EDGE_BACK = 4;
/** How far the slope under the car has to break downwards against the run-up for it to count as a lip */
const EDGE_BREAK = 0.45;
/** Cap on the vertical speed the terrain can give a car (m/s) – so a lip does not make a rocket */
const LAUNCH_VY = 13;

/**
 * Arcade steering: the wheel only works fully up to the car's "steerRef" speed,
 * above it the effect drops off – the car understeers and runs straight. STEER_FALLOFF says how sharply.
 * Thanks to that the difference between cars really shows: a formula car still turns at two hundred,
 * a truck just fights back in the same corner.
 */
export const STEER_MULT = 1.08;
export const STEER_FALLOFF = 1.5;

/** Crashing into another car: from what force it takes any health at all, and how little. */
const RAM_MIN = 10;
const RAM_DAMAGE = 0.25;

/** How fast a car turns at a given speed with full lock (rad/s). */
export function yawAt(st: CarStats, v: number): number {
  const sf = clamp(Math.abs(v) / 6, 0, 1);
  return (st.turn * STEER_MULT * sf) / (1 + Math.pow(Math.abs(v) / st.steerRef, STEER_FALLOFF));
}

/** The highest speed at which a car still gets through a corner of curvature k (1/m). Used by the AI. */
export function maxCornerSpeed(st: CarStats, k: number): number {
  if (k < 1e-4) return Infinity;
  // yawAt falls with speed, k*v rises – we find the crossing point by bisection
  let lo = 0, hi = st.top * 1.7;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (yawAt(st, mid) >= k * mid) lo = mid; else hi = mid;
  }
  return lo;
}
/** the blue crate: speeds the car up BOOST_SPEED× for BOOST_TIME seconds */
export const BOOST_TIME = 5;
export const BOOST_SPEED = 1.7;

export class Sim {
  track: Track;
  cars: Car[] = [];
  bullets: Bullet[] = [];
  rockets: Rocket[] = [];
  /** mines and balls lying on the track */
  drops: Drop[] = [];
  /** grappling hooks in the air or latched on */
  hooks: Hook[] = [];
  /** expanding EMP waves */
  waves: Wave[] = [];
  /** clouds of flammable smoke lying on the track */
  smokes: Smoke[] = [];
  pickups: Pickup[] = [];
  /** bombs falling from the volcano (only on tracks with a hazard) */
  bombs: Bomb[] = [];
  /** how many seconds the eruption still lasts (0 = quiet) and how long until the next one */
  erupt = 0;
  eruptIn = 0;
  /** the terrain under the track – when null, the world is flat and you only drive on the roadway */
  readonly terrain: TerrainField | null;
  private bombT = 0;
  private obstBuf: Obstacle[] = [];
  events: SimEvent[] = [];
  /** a working array for sorting the positions – so a new one is not allocated every frame */
  private rankBuf: Car[] = [];

  phase: 'countdown' | 'racing' | 'over' = 'countdown';
  countdown = COUNTDOWN_TIME;
  time = 0;         // race time since "GO"
  laps: number;
  attract: boolean;
  finishCount = 0;
  /** the time the first human finished – 30 s later the race ends for everyone */
  firstHumanFinish = -1;
  rnd: () => number;
  private nextId = 1;
  private lastCount = 4;

  constructor(track: Track, entries: CarEntry[], opts: SimOptions) {
    this.track = track;
    const tdef = track.def.terrain ? TERRAINS[track.def.terrain] : undefined;
    this.terrain = tdef ? buildTerrainField(track, tdef) : null;
    if (track.def.hazard) this.eruptIn = track.def.hazard.every * 0.6;
    this.laps = opts.laps;
    this.attract = !!opts.attract;
    this.rnd = mulberry(opts.seed ?? (Math.random() * 1e9) | 0);
    const skill = opts.aiSkill ?? 0.93;

    // The starting grid: pairs behind each other before the finish line. AI in front, humans at the back (more overtaking).
    const order = [...entries].sort((a, b) => Number(a.human) - Number(b.human));
    order.forEach((e, k) => {
      const row = Math.floor(k / 2);
      const ti = wrapIdx(track, track.n - 5 - row * 5);
      const side = k % 2 === 0 ? 1 : -1;
      const off = side * Math.min(track.halfWidth * 0.42, 4.5); // on a wide track keep the grid together
      const car: Car = {
        id: entries.indexOf(e),
        name: e.name, color: e.color, tagColor: e.tagColor, typeIdx: e.typeIdx, stats: e.stats,
        human: e.human, pid: e.pid, analog: !!e.analog, engineOff: false,
        ai: newAI(this.rnd, skill),
        input: { steer: 0, throttle: 0, brake: 0, fire: false, secondary: false, secondary2: false, drift: false },
        x: track.x[ti] + track.nx[ti] * off,
        z: track.z[ti] + track.nz[ti] * off,
        y: track.y[ti],
        vy: 0, air: false, airT: 0,
        grade: track.grade[ti],
        surf: track.surf[ti], rumble: 0, sink: 0,
        h: Math.atan2(track.tx[ti], track.tz[ti]),
        vx: 0, vz: 0, speed: 0, slip: 0, steer: 0, yawRate: 0, accel: 0,
        ti, lat: off, lap: -1, rank: k + 1, wrongWay: 0,
        hp: e.stats.hp, boost: 0, guard: 0, wall: 0, cloak: 0, c4: -1, nitro: 0, nitroOn: false, drifting: false,
        sec: e.sec, secAmmo: e.infAmmo ? e.sec.maxAmmo : e.sec.ammo, sec2: e.sec2 ?? null,
        secAmmo2: e.sec2 ? (e.infAmmo ? e.sec2.maxAmmo : e.sec2.ammo) : 0, secCd2: 0, gun: e.gun, assist: !!e.assist, assistK: 0, assistLift: 0, charge: 0, firePrev: false,
        // the extra slots, and the endless-ammo cheat: with it on every magazine starts full, and
        // because nothing is ever taken out of it the counter simply stands still at that number
        secX: e.secX ? [...e.secX] : [], secXAmmo: (e.secX ?? []).map((g) => (e.infAmmo ? g.maxAmmo : g.ammo)),
        secXCd: (e.secX ?? []).map(() => 0), infAmmo: !!e.infAmmo,
        jam: 0, jamT: 0, jamEvery: 0.5, jamDir: 1, beam: 0, beamT: 0, beamLen: [], beamHitAt: [],
        fireCd: 0, secCd: 0, gunSide: 1,
        dead: false, deadT: 0, invuln: 0, hitFlash: 0, lastHitBy: -1, lastHitT: -99, wallT: 0,
        finished: false, finishTime: 0, place: 0, kills: 0, deaths: 0, bestLap: 0, lapStart: 0,
        speedScale: 1,
      };
      if (this.attract) { car.lap = 0; }
      this.cars.push(car);
    });
    this.cars.sort((a, b) => a.id - b.id);
    this.placePickups();
    if (this.attract) { this.phase = 'racing'; this.countdown = 0; }
  }

  /** Crates: along the track in rows of three (on open ground in a grid around the start). */
  private placePickups() {
    const tr = this.track;
    if (tr.def.open) {
      const kinds: PickupKind[] = ['rocket', 'repair', 'nitro'];
      const [cx, cz] = [tr.x[0], tr.z[0]];
      let k = 0;
      for (let gx = -4; gx <= 4; gx++) {
        for (let gz = -4; gz <= 4; gz++) {
          this.pickups.push({ x: cx + gx * 90, y: 0, z: cz + gz * 90, kind: kinds[k++ % kinds.length], cooldown: 0, id: this.nextId++ });
        }
        k++;
      }
      return;
    }
    const rows = Math.max(6, Math.round(tr.length / 150));
    const kinds: PickupKind[] = ['rocket', 'repair', 'nitro'];
    let k = 0;
    for (let r = 0; r < rows; r++) {
      const ti = wrapIdx(tr, Math.round(((r + 0.45) / rows) * tr.n));
      for (const lane of [-1, 0, 1]) {
        const off = lane * tr.halfWidth * 0.55;
        this.pickups.push({
          x: tr.x[ti] + tr.nx[ti] * off,
          y: tr.y[ti],
          z: tr.z[ti] + tr.nz[ti] * off,
          kind: kinds[k++ % kinds.length],
          cooldown: 0,
          id: this.nextId++,
        });
      }
      k++; // shift along, so the rows are not identical
    }
  }

  carByPid(pid: string): Car | undefined {
    return this.cars.find((c) => c.pid === pid);
  }

  /** One simulation step. dt in seconds (max ~1/30). */
  step(dt: number) {
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown - 0.6);
      if (n !== this.lastCount && n >= 1 && n <= 3) { this.lastCount = n; this.events.push({ t: 'count', n }); }
      if (this.countdown <= 0.6 && this.phase === 'countdown') {
        this.phase = 'racing';
        this.events.push({ t: 'go' });
        for (const c of this.cars) c.lapStart = 0;
      }
      return;
    }
    this.time += dt;

    this.updateRubberBand();

    for (const c of this.cars) {
      if (!c.human || c.finished) aiThink(this, c, dt);
      this.stepCar(c, dt);
    }
    this.collideCars();
    this.stepBarriers(dt);
    this.stepVolcano(dt);
    this.stepWeapons(dt);
    this.stepPickups(dt);
    this.updateRanks();

    if (this.phase === 'racing' && !this.attract) {
      let humans = 0, humansDone = 0, anyFinished = false;
      for (const c of this.cars) {
        if (c.human) { humans++; if (c.finished) humansDone++; }
        if (c.finished) anyFinished = true;
      }
      const timeout = this.firstHumanFinish >= 0 && this.time - this.firstHumanFinish > 30;
      if ((humans > 0 && humansDone === humans) || timeout || (humans === 0 && anyFinished)) this.endRace();
    }
  }

  /**
   * The anti-overtaking blockers. Every car with its blocker on has a wall behind it
   * across the track; whoever is behind it does not get through. It is resolved after all the cars have moved,
   * so the wall stands where the car really ended up.
   */
  private stepBarriers(dt: number) {
    if (this.phase !== 'racing') return;
    for (const owner of this.cars) {
      if (owner.wall <= 0 || owner.dead || owner.finished) continue;
      const b = barrierPose(this.track, owner);
      for (const o of this.cars) {
        if (o === owner || o.dead || o.finished) continue;
        // Only what the car gains on the wall is measured – the wall travels with its owner.
        // Whoever moves away from it (driving ahead or reversing) is not affected; that is why
        // the race order does not have to be checked and the wall works on the open ground too.
        const vn = (o.vx - owner.vx) * b.tx + (o.vz - owner.vz) * b.tz;
        if (vn <= 0) continue;
        // how deep the car is past the face of the wall and how far from its axis
        const s = (o.x - b.x) * b.tx + (o.z - b.z) * b.tz;
        // the window widens by the distance covered in one frame, so nobody shoots through the wall between two steps
        if (s <= 0 || s > BARRIER_BITE + vn * dt) continue;
        const lat = (o.x - b.x) * b.nx + (o.z - b.z) * b.nz;
        if (Math.abs(lat) > b.half) continue;
        if (Math.abs(o.y - b.y) > BARRIER_HEIGHT) continue;   // the wall can be flown over
        o.x -= b.tx * s; o.z -= b.tz * s;
        // Whoever flies into the wall matches the owner's speed and carries on behind them –
        // they do not come to a stop and, above all, they are not bounced backwards.
        o.vx -= b.tx * vn * 1.1; o.vz -= b.tz * vn * 1.1;
        // only a proper impact is reported – leaning on the wall with the throttle makes no sparks
        if (vn > 4) this.events.push({ t: 'barrier', car: o.id, x: o.x, z: o.z, y: o.y + 0.9, force: vn });
      }
    }
  }

  /** Ends the race; whoever has not finished gets a place by the current order. */
  endRace() {
    if (this.phase === 'over') return;
    const rest = this.cars.filter((c) => !c.finished).sort((a, b) => a.rank - b.rank);
    for (const c of rest) {
      c.finished = true;
      c.place = ++this.finishCount;
      c.finishTime = 0;
    }
    this.phase = 'over';
  }

  private updateRubberBand() {
    if (this.track.def.open) {
      for (const c of this.cars) c.speedScale = c.human ? 1 : c.ai.skill;
      return;
    }
    // The AI slows down a little when it runs away from the humans and pushes when it falls behind – the race stays close.
    let best = -Infinity;
    for (const c of this.cars) if (c.human && !c.finished) best = Math.max(best, this.progress(c));
    for (const c of this.cars) {
      if (c.human && !c.finished) { c.speedScale = 1; continue; }
      let s = c.ai.skill;
      if (best > -Infinity) {
        const gap = (this.progress(c) - best) * this.track.step; // metres ahead of the best human
        if (gap > 40) s *= 1 - clamp((gap - 40) / 400, 0, 0.1);
        else if (gap < -60) s *= 1 + clamp((-gap - 60) / 500, 0, 0.07);
      }
      c.speedScale = s;
    }
  }

  progress(c: Car): number {
    return c.lap * this.track.n + c.ti;
  }

  private updateRanks() {
    const buf = this.rankBuf;
    buf.length = 0;
    for (const c of this.cars) buf.push(c);
    if (this.track.def.open) {
      // free drive: the order is by cars wrecked (a tie is decided by who died less)
      buf.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.id - b.id);
    } else {
      buf.sort((a, b) => {
        if (a.finished && b.finished) return a.place - b.place;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return this.progress(b) - this.progress(a);
      });
    }
    for (let i = 0; i < buf.length; i++) buf[i].rank = i + 1;
  }

  // ------------------------------------------------------------------ car
  private stepCar(c: Car, dt: number) {
    const tr = this.track;
    const st = c.stats;
    c.fireCd -= dt; c.secCd -= dt; c.secCd2 -= dt;
    for (let i = 0; i < c.secXCd.length; i++) c.secXCd[i] -= dt;
    c.invuln = Math.max(0, c.invuln - dt);
    c.hitFlash = Math.max(0, c.hitFlash - dt);
    c.wallT = Math.max(0, c.wallT - dt);

    if (c.dead) {
      // the wreck keeps sliding for a while
      const k = Math.exp(-1.6 * dt);
      c.vx *= k; c.vz *= k;
      c.x += c.vx * dt; c.z += c.vz * dt;
      c.h += c.yawRate * dt;
      c.yawRate *= Math.exp(-1.2 * dt);
      c.speed = 0; c.accel = 0; c.nitroOn = false; c.drifting = false;
      const prevDead = c.ti;
      this.keepInside(c, dt, true);
      c.air = false; c.vy = 0;
      c.y = this.groundUnder(c);
      c.grade = tr.grade[c.ti];
      this.lapCheck(c, prevDead); // even a wreck that slides across the line gets its lap counted
      c.deadT -= dt;
      if (c.deadT <= 0) this.respawn(c);
      return;
    }

    // ---- the surface under the wheels: sand drives differently from asphalt
    const sd = SURFACES[this.surfaceUnder(c)];
    c.surf = sd.id;
    c.rumble = approach(c.rumble, c.air ? 0 : sd.bump * clamp(Math.abs(c.speed) / 20, 0, 1), 6 * dt);
    this.stepFatal(c, sd.fatal, dt);
    if (c.dead) return;

    const inp = c.input;
    let steerIn = clamp(inp.steer, -1, 1);
    // EMP: for a while the car listens to random arrows instead of the player (each one holds for `jamEvery` seconds)
    if (c.jam > 0) {
      c.jam -= dt;
      c.jamT -= dt;
      if (c.jamT <= 0) { c.jamT = c.jamEvery; c.jamDir = this.rnd() < 0.5 ? -1 : 1; }
      steerIn = c.jamDir;
    }
    // The wheel: with buttons it turns into a corner more slowly and back faster (a button only gives -1/0/1,
    // so the ramp does the smoothing for the player). Phone tilt is smooth by itself, so it only damps
    // the jumps after a lost packet – otherwise the ramp would add up to two tenths of a second of lag.
    const sr = c.analog ? 24 : Math.abs(steerIn) < Math.abs(c.steer) || steerIn * c.steer < 0 ? 8 : 5;
    c.steer = approach(c.steer, steerIn, sr * dt);

    let fx = Math.sin(c.h), fz = Math.cos(c.h);
    let vf = c.vx * fx + c.vz * fz;

    // the boost from the blue crate – no button, it simply runs until it expires
    c.boost = Math.max(0, c.boost - dt);
    c.guard = Math.max(0, c.guard - dt);
    c.wall = Math.max(0, c.wall - dt);
    c.cloak = Math.max(0, c.cloak - dt);
    c.nitroOn = c.boost > 0;
    c.nitro = c.boost / BOOST_TIME;
    let throttle = clamp(inp.throttle, 0, 1);
    let brake = clamp(inp.brake, 0, 1);
    // BRAKE ASSIST (cheat): whoever has it on gets the car braking for them before a corner.
    // A drift is intentional and EMP jamming is a weapon – the assist has no say in either.
    if (c.assist && !inp.drift && c.jam <= 0) this.brakeAssist(c, dt);
    else { c.assistK = approach(c.assistK, 0, 5 * dt); c.assistLift = 0; }
    if (c.assistK > 0) brake = Math.max(brake, c.assistK);
    if (c.assistLift > 0) throttle = Math.min(throttle, 1 - c.assistLift);

    c.drifting = inp.drift && vf > 8;

    const top = st.top * c.speedScale * (c.nitroOn ? BOOST_SPEED : 1) * sd.top;
    const acc = st.accel * c.speedScale * (c.nitroOn ? 2.2 : 1) * sd.accel;
    let a = 0;
    if (throttle > 0) {
      const r = vf / top;
      a += r < 1 ? acc * throttle * (1 - r * r * r) : -acc * (r - 1) * 2.5;
    }
    if (brake > 0) {
      if (vf > 0.5) a -= st.brake * sd.brake * brake * (c.drifting ? 0.3 : 1);
      // with the engine off the brake only brakes – you cannot reverse
      else if (throttle < 0.1 && !c.engineOff) a -= 15 * brake * (1 + Math.max(-1, vf / 16)); // reverse up to ~16 m/s
      else if (c.engineOff && vf < 0) a += st.brake * brake;
    }
    a -= vf * 0.1;
    // rolling resistance of the surface: in sand and in water it drags the car down by itself
    if (sd.roll > 0 && Math.abs(vf) > 0.3) a -= Math.sign(vf) * sd.roll * clamp(Math.abs(vf) / 5, 0.25, 1);
    if (throttle === 0 && brake === 0) a -= Math.sign(vf) * 2.2;
    // gravity by slope: uphill the car loses, downhill it picks up (not in the air)
    if (!c.air && (Math.abs(vf) > 1 || throttle > 0.05 || brake > 0.05)) a -= 9.81 * c.grade;
    c.accel = a;

    // ---- turning (see yawAt: nothing at a standstill, understeer at high speed by steerRef)
    let yaw = -c.steer * yawAt(st, vf) * (vf >= 0 ? 1 : -1);
    if (c.drifting) yaw *= 1.5; // drift: the tail steps out and the car turns far more
    c.yawRate = yaw;
    c.h += yaw * dt;

    fx = Math.sin(c.h); fz = Math.cos(c.h);
    c.vx += fx * a * dt; c.vz += fz * a * dt;

    // ---- lateral grip
    const rx = -fz, rz = fx;
    vf = c.vx * fx + c.vz * fz;
    let vl = c.vx * rx + c.vz * rz;
    let grip = st.grip * sd.grip;
    grip *= 1 - 0.4 * clamp(Math.abs(vl) / 14, 0, 1);               // a slide that has started holds on for a while
    if (throttle > 0.5 && Math.abs(vf) > 14) grip *= 0.86;          // full throttle unsettles the tail
    if (c.drifting) grip *= 0.2;
    vl *= Math.exp(-grip * dt);
    if (Math.abs(vf) < 0.15 && throttle === 0 && brake === 0) vf = 0;
    c.vx = fx * vf + rx * vl; c.vz = fz * vf + rz * vl;
    c.speed = vf; c.slip = Math.abs(vl);

    // ---- straightening out of a slide: as soon as the player lets go of the wheel, the car turns itself into the direction of travel.
    // Without this help you could barely get out of a slide with buttons on a phone.
    if (!c.drifting && vf > 5) {
      const slipAng = angDiff(Math.atan2(c.vx, c.vz), c.h);
      if (Math.abs(slipAng) > 0.12) {
        const k = (1 - Math.abs(c.steer)) * 2.4 * clamp(Math.abs(slipAng) / 0.4, 0, 1);
        c.h += clamp(slipAng, -0.9, 0.9) * k * dt;
      }
    }

    c.x += c.vx * dt; c.z += c.vz * dt;

    const prev = c.ti;
    this.keepInside(c, dt, false);
    this.hitObstacles(c);
    this.updateHeight(c, dt);

    if (!tr.def.open) {
      this.lapCheck(c, prev);
      // wrong way
      const along = fx * tr.tx[c.ti] + fz * tr.tz[c.ti];
      if (along < -0.3 && vf > 4) c.wrongWay += dt; else c.wrongWay = 0;
    }

    // weapons
    if (!c.finished && this.phase === 'racing') {
      if (c.gun.kind === 'beam') this.stepCharge(c, inp.fire, dt);
      else if (c.gun.kind === 'emp') this.stepEmp(c, inp.fire && !c.firePrev, dt);
      // the smoke dispenser can be held down – what paces it is the drop cooldown, nothing else
      else if (c.gun.kind === 'smoke') { if (inp.fire && c.fireCd <= 0) this.dropSmoke(c); }
      else if (inp.fire && c.fireCd <= 0) this.fireGun(c);
      if (inp.secondary) this.pressSecondary(c, c.sec, 0);
      if (inp.secondary2 && c.sec2) this.pressSecondary(c, c.sec2, 1);
      // the extra slots: only a keyboard with the cheat on ever sends these
      if (inp.secondary3 && c.secX[0]) this.pressSecondary(c, c.secX[0], 2);
      if (inp.secondary4 && c.secX[1]) this.pressSecondary(c, c.secX[1], 3);
    } else if (c.gun.kind !== 'bullet') {
      c.charge = 0;
    }
    c.firePrev = inp.fire;
  }

  /**
   * EMP: the transmitter charges itself from the start of the race and once it is full,
   * a tap on FIRE 1 lets the wave go. A charge that is not full cannot be fired.
   */
  private stepEmp(c: Car, pressed: boolean, dt: number) {
    const g = c.gun;
    const full = g.chargeMax ?? 5;
    if (c.fireCd > 0) return;
    if (c.charge < full) {
      // the transmitter charges itself, all the time – the player just waits for it to be full
      c.charge = Math.min(full, c.charge + dt);
      if (c.charge >= full && c.human) this.events.push({ t: 'charge', car: c.id }); // beeps that it is charged
      return;
    }
    // charged – waiting to be let go; a bot fires once it has somebody to hit
    if (pressed || (!c.human && this.someoneNear(c, g.range * 0.75))) this.fireWave(c);
  }

  /**
   * BRAKE ASSIST: how much the assist brakes and lifts off (written into `c.assistK` / `c.assistLift`).
   *
   * Three layers, the strictest one always wins:
   *  1. **The corner ahead** – it walks the curvature of the track out to the distance the car can still
   *     stop from, and for every spot computes the speed it can be taken at (lateral grip +
   *     how sharply the car can turn at all, and along a wider line, because a track is not a thread).
   *     Then it asks the question backwards: *if I braked from now on / only lifted off, how much speed
   *     would I carry there?* The braking distance includes air drag, so it holds at the top end too.
   *  2. **Just lift off** – when coasting is enough for the corner, the assist does not brake at all,
   *     it only lifts off. Most gentle corners are dealt with that way without the player noticing.
   *  3. **"I am not getting round this"** – it plays forward where the car would end up even with full lock
   *     right now. If it still cannot hold the track, it brakes by how far it would run wide. This
   *     layer catches what the track axis cannot see: a bad entry, being thrown off after a hit, or a slide.
   *
   * The result is smoothed – it comes on quickly and releases gently – so the car does not snatch and the player still
   * feels they are driving. The assist has no say in a drift or in EMP jamming and does nothing on open ground.
   */
  private brakeAssist(c: Car, dt: number) {
    const tr = this.track;
    const st = c.stats;
    const v = c.speed;
    if (tr.def.open || v < 12) {
      c.assistK = approach(c.assistK, 0, 5 * dt);
      c.assistLift = 0;
      return;
    }
    // the deceleration depends on speed (air drag): over a stretch v→vmax the average is enough
    const brakeDec = (vmax: number) => st.brake + 0.05 * (v + vmax);
    const coastDec = (vmax: number) => 2.2 + 0.05 * (v + vmax);

    // the track is wide – a corner can be taken on a gentler arc than the axis has
    const useW = Math.max(0, tr.wallDist - 2.6) * 0.9;
    const aLat = 5.4 * st.grip;
    // it looks exactly as far as the braking distance (+ a little for reaction)
    const scan = Math.min(260, Math.round((v * v / (2 * (st.brake + 0.1 * v)) + 16) / tr.step));
    let wantBrake = 0, wantLift = 0;
    for (let j = 1; j <= scan; j++) {
      const k0 = Math.abs(tr.curv[wrapIdx(tr, c.ti + j)]);
      if (k0 < 0.0035) continue;
      const k = 1 / (1 / k0 + useW);
      const vmax = Math.min(Math.sqrt(aLat / k), maxCornerSpeed(st, k));
      if (vmax >= v) continue;
      const d = Math.max(0, j * tr.step - 3); // a margin, so it does not brake at the last moment
      const vb = Math.sqrt(Math.max(0, v * v - 2 * brakeDec(vmax) * d));
      const vc = Math.sqrt(Math.max(0, v * v - 2 * coastDec(vmax) * d));
      // a gentle corner is handled by lifting off alone – but only when it is close, so you do not run at half throttle for nothing
      if (vc > vmax + 0.8 && j * tr.step < 45) wantLift = Math.max(wantLift, clamp((vc - vmax) / 6, 0, 0.6));
      if (vb > vmax + 0.4) wantBrake = Math.max(wantBrake, clamp((vb - vmax) / 7, 0.12, 1));
      if (wantBrake >= 1) break; // it cannot brake any harder, the remaining corners are not worth computing
    }
    wantBrake = Math.max(wantBrake, this.escapeRisk(c));

    // come on briskly, release gently – otherwise it would snatch in a corner
    c.assistK = approach(c.assistK, wantBrake, (wantBrake > c.assistK ? 9 : 3.5) * dt);
    if (c.assistK < 0.02) c.assistK = 0;
    c.assistLift = Math.max(wantLift, c.assistK);
  }

  /**
   * "Am I still getting round?" It computes how sharp an arc the car would have to describe now to get back to
   * its line (aiming at a point a little way ahead along the track axis) and compares it with how sharply it can
   * turn at this speed at all. When it cannot, it returns 0–1 by how much it is short.
   *
   * This catches situations the curvature ahead cannot see: entering a corner from the inside out,
   * being thrown off after a hit or a crash, a tail that has stepped out.
   */
  private escapeRisk(c: Car): number {
    const tr = this.track;
    const v = c.speed;
    const kCap = yawAt(c.stats, v) / v; // the sharpest arc the car has at this speed
    if (kCap <= 0) return 0;
    const L = clamp(v * 0.62, 9, 26); // how far it looks (m)
    const j = wrapIdx(tr, c.ti + Math.round(L / tr.step));
    const dx = tr.x[j] - c.x, dz = tr.z[j] - c.z;
    const d = Math.hypot(dx, dz);
    if (d < 1) return 0;
    // the angle between the car's nose and the line to the aim point → the arc curvature needed (pure pursuit)
    let a = Math.atan2(dx, dz) - c.h;
    while (a > Math.PI) a -= 2 * Math.PI;
    while (a < -Math.PI) a += 2 * Math.PI;
    const kNeed = (2 * Math.abs(Math.sin(a))) / d;
    const ratio = kNeed / kCap;
    return ratio <= 0.85 ? 0 : clamp((ratio - 0.85) / 0.4, 0.2, 1);
  }

  /** Is anybody in range? (a bot times its EMP by this) */
  private someoneNear(c: Car, r: number): boolean {
    const r2 = r * r;
    for (const o of this.cars) {
      if (o === c || o.dead || o.finished) continue;
      if (Math.abs(o.y - c.y) > 6) continue;
      if ((o.x - c.x) ** 2 + (o.z - c.z) ** 2 < r2) return true;
    }
    return false;
  }

  private fireWave(c: Car) {
    const g = c.gun;
    c.charge = 0;
    c.fireCd = g.cd;
    this.waves.push({ owner: c.id, x: c.x, z: c.z, y: c.y, t: 0, r: 0, gun: g, hit: [], id: this.nextId++ });
    this.events.push({ t: 'wave', car: c.id, x: c.x, z: c.z, y: c.y });
  }

  /** Waves: they expand from the firing point and whoever they pass first gets a hit and scrambled steering. */
  private stepWaves(dt: number) {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      const g = w.gun;
      const span = g.waveTime ?? 0.55;
      w.t += dt;
      w.r = Math.min(g.range, (w.t / span) * g.range);
      for (const c of this.cars) {
        if (c.id === w.owner || c.dead || c.finished || w.hit.includes(c.id)) continue;
        // the wave only spreads within its own height band – a garage above an underpass is not the same place
        if (Math.abs(c.y - w.y) > 6) continue;
        if ((c.x - w.x) ** 2 + (c.z - w.z) ** 2 > w.r * w.r) continue;
        w.hit.push(c.id);
        // every car hit has a chance of being torn apart outright; otherwise it just takes the hit
        if (g.kill && this.rnd() < g.kill) this.damage(c, 1e4, w.owner);
        else this.damage(c, g.dmg, w.owner);
        if (c.dead || c.guard > 0) continue;   // the shield swallows the steering jamming too, not just the hit
        c.jamEvery = g.jamStep ?? 0.5;
        c.jam = (g.jam ?? 3) * c.jamEvery;
        c.jamT = 0;                       // the first arrow is drawn right away
        this.events.push({ t: 'jammed', car: c.id });
      }
      if (w.t >= span) this.waves.splice(i, 1);
    }
  }

  /** Did the car cross the finish line? (prev = the track sample index before the move) */
  private lapCheck(c: Car, prev: number) {
    if (this.track.def.open) return; // free drive: no finish line, no laps
    const n = this.track.n;
    const d = c.ti - prev;
    if (d < -n / 2) {
      c.lap++;
      if (!this.attract && c.lap >= 1 && !c.finished) {
        const lapTime = this.time - c.lapStart;
        c.lapStart = this.time;
        if (!c.bestLap || lapTime < c.bestLap) c.bestLap = lapTime;
        if (c.lap >= this.laps) {
          c.finished = true;
          c.finishTime = this.time;
          c.place = ++this.finishCount;
          if (c.human && this.firstHumanFinish < 0) this.firstHumanFinish = this.time;
          this.events.push({ t: 'finish', car: c.id, place: c.place });
        } else {
          this.events.push({ t: 'lap', car: c.id, lap: c.lap + 1, time: lapTime });
        }
      } else if (c.lap === 0) c.lapStart = this.time;
    } else if (d > n / 2) c.lap--;
  }

  /**
   * What the car has under its wheels. On the roadway (and in an open section on its "line") the track decides,
   * as soon as the car drives further out we ask the terrain. In the air the surface is not considered.
   */
  private surfaceUnder(c: Car): SurfaceId {
    const tr = this.track;
    if (c.air) return 'road';
    const t = this.terrain;
    if (!t) return tr.surf[c.ti];
    // in an open section there is no roadway, so the terrain applies even on the track line –
    // without that you could drive through a gorge full of lava and the car thought it was on rock
    if (tr.wild[c.ti] < 0.5 && Math.abs(c.lat) <= tr.halfWidth + 1.2) return tr.surf[c.ti];
    return t.surfaceAt(c.x, c.z);
  }

  /**
   * Ground height: the road on the roadway, the terrain outside it (blended in between).
   * In an open section you drive on the terrain even in the middle of the line – the track is only a guide there,
   * so the ridge and the gorge at the jump come straight from the landscape.
   */
  private groundXZ(ti: number, lat: number, x: number, z: number): number {
    const tr = this.track;
    const road = heightAt(tr, ti, x, z);
    const t = this.terrain;
    if (!t) return road;
    // the weight has to match how the terrain is levelled to the roadway (TerrainField.height),
    // otherwise in the run-in to an open section the car drives a metre away from where the ground is seen
    const k = Math.max(tr.wild[ti], clamp((Math.abs(lat) - tr.wallDist) / 7, 0, 1));
    if (k <= 0) return road;
    return road + (t.heightAt(x, z) - road) * k;
  }

  private groundUnder(c: Car): number {
    return this.groundXZ(c.ti, c.lat, c.x, c.z);
  }

  /** Deep water and lava: survivable for a moment, then the car is gone. */
  private stepFatal(c: Car, fatal: 'drown' | 'burn' | undefined, dt: number) {
    if (!fatal || c.air || c.invuln > 0) { c.sink = Math.max(0, c.sink - dt * 2); return; }
    c.sink += dt;
    if (fatal === 'burn') this.damage(c, 70 * dt, -1, true);
    if (c.dead) return;
    if (c.sink > (fatal === 'burn' ? 1.6 : 1.1)) {
      this.events.push({ t: 'sunk', car: c.id, x: c.x, z: c.z, y: c.y, lava: fatal === 'burn' });
      c.sink = 0;
      this.destroy(c);
    }
  }

  /**
   * Hitting a solid obstacle in the terrain. A boulder bounces the car off and takes health, a bush only slows it.
   * It takes the obstacles from the same list the models are built from – nothing invisible.
   */
  private hitObstacles(c: Car) {
    const t = this.terrain;
    if (!t || c.air || t.obstacles.length === 0) return;
    for (const o of t.near(c.x, c.z, this.obstBuf)) {
      const dx = c.x - o.x, dz = c.z - o.z;
      const rr = o.r + CAR_R;
      const d2 = dx * dx + dz * dz;
      if (d2 > rr * rr) continue;
      if (c.y - o.y > 2.5) continue;                 // flew over it
      const def = OBSTACLES[o.kind];
      const d = Math.sqrt(d2) || 0.001;
      const nx = dx / d, nz = dz / d;
      // a standing car is pushed all the way out, so it does not wedge against a boulder and hang there
      const push = (rr - d) * (Math.abs(c.speed) < 3 ? 1 : def.hard);
      c.x += nx * push;
      c.z += nz * push;
      const vn = -(c.vx * nx + c.vz * nz);           // the speed it is driving into it at
      if (vn <= 0) continue;
      // The impact mainly stops the movement into the obstacle and bounces only a little. It used to add
      // twice the impact speed, so a boulder shot the car backwards faster than it arrived –
      // the rock was a trampoline.
      const take = Math.min(vn, 40) * (1 + 0.2 * def.hard) * def.hard;
      c.vx += nx * take;
      c.vz += nz * take;
      const slow = 1 - 0.45 * (1 - def.hard);        // soft bushes mainly slow you down
      c.vx *= slow; c.vz *= slow;
      if (vn > 5 && c.wallT <= 0) {
        c.wallT = 0.14;
        if (def.damage > 0 && !c.dead) this.damage(c, def.damage * clamp(vn / 26, 0.35, 1.4), -1);
        this.events.push({ t: 'wall', car: c.id, x: o.x, z: o.z, y: c.y, force: vn * def.hard });
      }
    }
  }

  /**
   * The volcano. Every so often it wakes up and starts raining rocks on a given stretch of track. Every bomb
   * announces itself with a ring on the ground first, so it can be dodged – whoever drives blind takes it.
   */
  private stepVolcano(dt: number) {
    const h = this.track.def.hazard;
    const tr = this.track;
    if (h && this.phase === 'racing') {
      if (this.erupt > 0) {
        this.erupt -= dt;
        this.bombT -= dt;
        while (this.bombT <= 0) {
          this.bombT += 0.5;
          const d = h.from + this.rnd() * (h.to - h.from);
          const i = wrapIdx(tr, Math.round(d / tr.step));
          const lat = (this.rnd() * 2 - 1) * Math.max(2, tr.corridor[i] - 2.5);
          const x = tr.x[i] + tr.nx[i] * lat, z = tr.z[i] + tr.nz[i] * lat;
          const gy = this.groundXZ(i, lat, x, z);
          this.bombs.push({ id: this.nextId++, x, z, y: gy + 74, vy: -8, gy, eta: 2.4 });
        }
      } else {
        this.eruptIn -= dt;
        if (this.eruptIn <= 0) {
          this.erupt = h.length;
          this.eruptIn = h.every;
          this.bombT = 0;
          this.events.push({ t: 'erupt' });
        }
      }
    }
    for (let k = this.bombs.length - 1; k >= 0; k--) {
      const b = this.bombs[k];
      b.vy -= AIR_G * dt;
      b.y += b.vy * dt;
      b.eta = Math.max(0, (b.y - b.gy) / Math.max(1, -b.vy));
      if (b.y > b.gy) continue;
      this.bombs.splice(k, 1);
      this.events.push({ t: 'boom', x: b.x, z: b.z, y: b.gy, size: 2.4 });
      for (const c of this.cars) {
        if (c.dead || c.finished) continue;
        const dx = c.x - b.x, dz = c.z - b.z;
        const d = Math.hypot(dx, dz);
        if (d > BOMB_R) continue;
        const f = 1 - d / BOMB_R;
        this.damage(c, BOMB_DAMAGE * f, -1);
        if (c.guard > 0) continue;                   // the bomb shatters against the shield
        const nx = d > 0.3 ? dx / d : 0, nz = d > 0.3 ? dz / d : 1;
        c.vx += nx * 13 * f; c.vz += nz * 13 * f;
        if (!c.air) { c.air = true; c.airT = 0; c.vy = 5 * f; }
      }
    }
  }

  /**
   * Keeps the car on the roadway and handles drops. When the roadway under the car falls away faster
   * than the car would fall by itself (the lip of a ramp, a sharp break), the car lifts off, flies a ballistic
   * arc and lands where the ground catches up with it. The vertical speed on the ground comes from the track slope.
   */
  private updateHeight(c: Car, dt: number) {
    const tr = this.track;
    const g = this.groundUnder(c);
    // The slope is measured right under the wheels, not from the track centre – in terrain the car follows the hillside.
    // It looks exactly as far as the car travels in one frame. A longer look-ahead did
    // an unpleasant thing: the vertical speed matched a descent that was still to come, so
    // the car hopped through the air on every downhill instead of staying on the ground.
    const fxh = Math.sin(c.h), fzh = Math.cos(c.h);
    const look = Math.max(0.6, Math.abs(c.speed) * dt);
    const slope = this.terrain
      ? clamp((this.groundXZ(c.ti, c.lat, c.x + fxh * look, c.z + fzh * look) - g) / look, -1.2, 1.2)
      : tr.grade[c.ti];
    if (c.air) {
      c.airT += dt;
      c.vy -= AIR_G * dt;
      c.y += c.vy * dt;
      if (c.y <= g) {
        const impact = -c.vy;
        c.y = g;
        c.air = false;
        // After landing the car sticks to the slope it is driving on straight away. With zero it would
        // take off again at once on a descent (the ground falls away faster than gravity can pull it down)
        // and the whole hill would be driven hopping a metre above the roadway.
        c.vy = Math.min(0, c.speed * slope);
        // a hard landing slows it a little, but does not break the car – this is an arcade game
        if (impact > 10) { c.vx *= 0.94; c.vz *= 0.94; }
        if (c.airT > 0.18) this.events.push({ t: 'land', car: c.id, x: c.x, z: c.z, y: g, force: impact });
        c.airT = 0;
      }
    } else {
      // The lip of a jump ramp on flat tracks (the airport ramp). On tracks
      // with terrain this is not used: there the take-off comes out of how fast the ground
      // falls away – and this estimate would throw the car into the air constantly on a rolling descent.
      if (!this.terrain && this.jumpEdge(c, g)) {
        c.air = true;
        c.airT = 0;
        c.vy = this.rampLaunchSpeed(c);
        c.y = g + Math.max(0, c.vy) * dt;
      } else if (this.terrain) {
        // In terrain the take-off is decided by the break in slope: as long as the hillside flows, the car
        // drives on it, even on a steep descent. Comparing free fall with the ground falling away does not work –
        // on a -20 % descent at 200 km/h the ground drops 11 m/s and gravity never catches it,
        // so the car flew the whole hill two metres above the ground.
        // the run-up slope is measured over four metres behind the car: over a metre under the wheels
        // the slope of the wall itself would come out at the lip and the car would dive nose-first
        const back = this.slopeBehind(c, g, EDGE_BACK);
        if (Math.abs(c.speed) > 6 && slope < back - EDGE_BREAK) {
          // the lip of a gorge or a dune: it carries the vertical speed from the run-up, not from the wall
          c.air = true;
          c.airT = 0;
          c.y = g;
          c.vy = clamp(c.speed * back, -LAUNCH_VY, LAUNCH_VY);
        } else {
          c.y = g;
          c.vy = clamp(c.speed * slope, -LAUNCH_VY, LAUNCH_VY);
        }
      } else {
        const yFly = c.y + c.vy * dt - 0.5 * AIR_G * dt * dt;
        if (yFly > g + AIR_LIFT && slope < -0.02) {
          // a lip: we carry the vertical speed from the ramp and fly
          c.air = true;
          c.airT = 0;
          c.y = yFly;
          c.vy -= AIR_G * dt;
        } else {
          c.y = g;
          c.vy = c.speed * slope;
        }
      }
    }
    // in the air the body pitches by the flight, on the ground by the roadway slope
    c.grade = c.air ? clamp(c.vy / Math.max(8, Math.abs(c.speed)), -0.45, 0.45) : clamp(slope, -0.6, 0.6);
  }

  /** The slope the car has just driven up (measured behind it, not ahead of it). */
  private slopeBehind(c: Car, g: number, dist: number): number {
    const fx = Math.sin(c.h) * Math.sign(c.speed || 1), fz = Math.cos(c.h) * Math.sign(c.speed || 1);
    return clamp((g - this.groundXZ(c.ti, c.lat, c.x - fx * dist, c.z - fz * dist)) / dist, -1.2, 1.2);
  }

  /**
   * Is the car on the lip of a jump ramp? Three things have to be true: it is heading downhill right now,
   * it came onto the lip up a climb and a little way past the lip the roadway is already metres short.
   * That way a drop is recognised on other tracks too and gentle humps are not mistaken for one.
   */
  private jumpEdge(c: Car, g: number): boolean {
    const tr = this.track;
    if (Math.abs(c.speed) < 9) return false;
    if (tr.grade[c.ti] > -0.05) return false;
    let gUp = 0;
    for (let k = 1; k <= 18; k++) gUp = Math.max(gUp, tr.grade[wrapIdx(tr, c.ti - k)]);
    if (gUp < 0.03) return false;
    return g - tr.y[wrapIdx(tr, c.ti + 12)] > 2.6;
  }

  /** The vertical speed the car gets at the lip of a ramp (from the run-up slope). */
  private rampLaunchSpeed(c: Car): number {
    const tr = this.track;
    let gUp = 0;
    for (let k = 1; k <= 18; k++) gUp = Math.max(gUp, tr.grade[wrapIdx(tr, c.ti - k)]);
    return Math.min(12, Math.abs(c.speed) * gUp);
  }

  /** Guardrails: the car must not leave the track corridor. */
  private keepInside(c: Car, dt: number, wreck: boolean) {
    const tr = this.track;
    c.ti = locate(tr, c.x, c.z, c.ti);
    const i = c.ti;
    c.lat = lateral(tr, i, c.x, c.z);
    if (tr.def.open) return; // free drive: no guardrails and no boundary, the ground never ends
    const wildK = tr.wild[i];
    const limit = tr.corridor[i] - 1.05;
    if (Math.abs(c.lat) <= limit) return;
    const sgn = Math.sign(c.lat);
    const nx = tr.nx[i] * sgn, nz = tr.nz[i] * sgn; // the outward direction
    const pen = Math.abs(c.lat) - limit;
    c.x -= nx * pen; c.z -= nz * pen;
    c.lat = sgn * limit;
    const vn = c.vx * nx + c.vz * nz;
    if (vn > 0) {
      c.vx -= nx * vn * 1.25; c.vz -= nz * vn * 1.25;
      const fr = 1 - Math.min(0.35, vn * 0.012);
      c.vx *= fr; c.vz *= fr;
      if (!wreck && wildK < 0.5) {
        // The car only scrapes along the guardrails – no damage, just lost speed and sparks.
        if (vn > 2.5 && c.wallT <= 0) {
          c.wallT = 0.12;
          this.events.push({ t: 'wall', car: c.id, x: c.x + nx * 1.0, z: c.z + nz * 1.0, y: c.y, force: vn });
        }
      }
    }
    if (!wreck && wildK < 0.5) {
      // arcade help: line the car up along the wall so it does not wedge nose-first into the guardrail
      const fx = Math.sin(c.h), fz = Math.cos(c.h);
      const dir = fx * tr.tx[i] + fz * tr.tz[i] >= -0.2 ? 1 : -1;
      const target = Math.atan2(tr.tx[i] * dir, tr.tz[i] * dir);
      c.h += angDiff(target, c.h) * Math.min(1, 3.2 * dt);
    }
  }

  private collideCars() {
    const cs = this.cars;
    for (let i = 0; i < cs.length; i++) {
      for (let j = i + 1; j < cs.length; j++) {
        const a = cs[i], b = cs[j];
        if (Math.abs(a.y - b.y) > 4) continue;
        const dx0 = b.x - a.x, dz0 = b.z - a.z;
        if (dx0 * dx0 + dz0 * dz0 > 36) continue;
        // two circles per car (nose/tail)
        let best = 0, bnx = 0, bnz = 0;
        for (const sa of [-1, 1]) for (const sb of [-1, 1]) {
          const ax = a.x + Math.sin(a.h) * CAR_OFF * sa, az = a.z + Math.cos(a.h) * CAR_OFF * sa;
          const bx = b.x + Math.sin(b.h) * CAR_OFF * sb, bz = b.z + Math.cos(b.h) * CAR_OFF * sb;
          const dx = bx - ax, dz = bz - az;
          const d = Math.hypot(dx, dz);
          const pen = CAR_R * 2 - d;
          if (pen > best) { best = pen; bnx = d > 1e-4 ? dx / d : 1; bnz = d > 1e-4 ? dz / d : 0; }
        }
        if (best <= 0) continue;
        const ma = a.dead ? a.stats.mass * 0.6 : a.stats.mass, mb = b.dead ? b.stats.mass * 0.6 : b.stats.mass;
        const tot = ma + mb;
        a.x -= bnx * best * (mb / tot); a.z -= bnz * best * (mb / tot);
        b.x += bnx * best * (ma / tot); b.z += bnz * best * (ma / tot);
        const rv = (b.vx - a.vx) * bnx + (b.vz - a.vz) * bnz;
        if (rv < 0) {
          const jimp = (-(1 + 0.5) * rv) / (1 / ma + 1 / mb); // throws them properly apart (a heavy car throws a light one)
          a.vx -= (jimp / ma) * bnx; a.vz -= (jimp / ma) * bnz;
          b.vx += (jimp / mb) * bnx; b.vz += (jimp / mb) * bnz;
          const force = -rv;
          if (force > 5) {
            // A crash mainly throws cars apart. It takes health only symbolically – you destroy with weapons.
            if (!a.dead && !b.dead && force > RAM_MIN) {
              this.damage(a, (force - RAM_MIN) * RAM_DAMAGE * (mb / tot), b.id);
              this.damage(b, (force - RAM_MIN) * RAM_DAMAGE * (ma / tot), a.id);
            }
            this.events.push({ t: 'crash', a: a.id, b: b.id, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, y: (a.y + b.y) / 2, force });
          }
        }
      }
    }
  }

  // ------------------------------------------------------------------ weapons
  /**
   * The nearest rival in a cone ahead of the car (for gentle automatic aiming).
   * An invisible car is not offered at all – everything that aims goes through here, so the gun's
   * leading, the hook and the rocket's lock all lose it at once.
   */
  findTarget(c: Car, cone: number, range: number): Car | null {
    let best: Car | null = null, bs = Infinity;
    for (const o of this.cars) {
      if (o === c || o.dead || o.finished || o.cloak > 0) continue;
      // no truce with a car a floor above / below
      if (Math.abs(o.y - c.y) > 7) continue;
      const dx = o.x - c.x, dz = o.z - c.z;
      const d = Math.hypot(dx, dz);
      if (d > range || d < 2) continue;
      const a = Math.abs(angDiff(Math.atan2(dx, dz), c.h));
      if (a > cone) continue;
      const score = a * 60 + d;
      if (score < bs) { bs = score; best = o; }
    }
    return best;
  }

  private fireGun(c: Car) {
    const g = c.gun;
    c.fireCd = g.cd;
    c.gunSide = -c.gunSide;
    const fx = Math.sin(c.h), fz = Math.cos(c.h);
    // where it comes from: from the bonnet alternating left and right, from the sides out of both doors at once
    const side = g.mount === 'side';
    const lat = side ? 1.02 : 0.5, fwd = side ? 0.5 : 1.6;
    const sides = g.twin ? [-1, 1] : [c.gunSide];
    // aiming is done once from the centre of the car and both rounds then fly in parallel
    const mx = c.x + fx * fwd, mz = c.z + fz * fwd;
    let dir = c.h;
    const tgt = g.cone > 0 && g.aim > 0 ? this.findTarget(c, g.cone, g.range) : null;
    if (tgt) {
    // leading the target – but only part of the correction and by at most `aimMax`
      const d = Math.hypot(tgt.x - mx, tgt.z - mz);
      const tt = d / (g.speed + Math.max(0, c.speed));
      const want = Math.atan2(tgt.x + tgt.vx * tt - mx, tgt.z + tgt.vz * tt - mz);
      dir = c.h + clamp(angDiff(want, c.h) * g.aim, -g.aimMax, g.aimMax);
    }
    const spread = c.human ? g.spread : Math.max(g.spread, c.ai.spread);
    dir += (this.rnd() - 0.5) * 2 * spread;
    const sp = g.speed + Math.max(0, c.speed);
    for (const sgn of sides) {
      const sx = mx - fz * lat * sgn, sz = mz + fx * lat * sgn;
      this.bullets.push({
        x: sx, y: c.y + 0.85, z: sz, vx: Math.sin(dir) * sp, vz: Math.cos(dir) * sp,
        life: g.range / sp, owner: c.id, ti: c.ti, gun: g,
      });
      this.events.push({ t: 'shot', car: c.id, x: sx, z: sz, y: c.y });
    }
  }

  /**
   * The laser: holding FIRE 1 charges it, releasing fires it.
   * The longer it charged, the longer the beam burns (at most BEAM_MAX seconds).
   */
  private stepCharge(c: Car, held: boolean, dt: number) {
    const g = c.gun;
    if (c.beam > 0 || c.fireCd > 0) { c.charge = 0; return; } // it does not charge during a beam or a cooldown
    if (held) {
      c.charge = Math.min(g.chargeMax ?? 1, c.charge + dt);
      // a bot does not hold forever – once it is full, it fires
      if (!c.human && c.charge >= (g.chargeMax ?? 1)) this.fireBeam(c);
    } else if (c.charge > 0) {
      if (c.charge >= BEAM_MIN_CHARGE) this.fireBeam(c);
      else c.charge = 0; // a tap is not enough
    }
  }

  private fireBeam(c: Car) {
    c.beamT = beamTime(c.gun, c.charge);
    c.beam = c.beamT;
    c.beamLen = this.beamSides(c).map(() => c.gun.range); // only on firing, not every frame
    c.beamHitAt = [];
    c.charge = 0;
    this.events.push({ t: 'beam', car: c.id, len: c.beamT });
  }

  /** How many places the car fires from: a twin weapon from the left and the right, otherwise only from the centre. */
  private beamSides(c: Car): readonly number[] {
    return c.gun.twin ? BEAM_TWIN : BEAM_SINGLE;
  }

  /**
   * Beams: they fire straight ahead from where the weapon sits on the car (for PRISM out of both doors),
   * and each one finds the first car in its path.
   *
   * A hit is a **single blow**, not damage dripping away: one swipe of the beam across somebody
   * and they take the whole of `g.dmg` at once. While the beam holds on a car, the next blow comes only after
   * `g.rehit` seconds – and because it is counted per car (not per beam), both cannons together
   * do not add up to double.
   */
  private stepBeams(dt: number) {
    for (const c of this.cars) {
      if (c.beam <= 0) continue;
      const g = c.gun;
      if (c.dead || c.finished || this.phase !== 'racing') { c.beam = 0; c.fireCd = g.cd; continue; }
      c.beam = Math.max(0, c.beam - dt);
      if (c.beam <= 0) { c.fireCd = g.cd; continue; }
      const fx = Math.sin(c.h), fz = Math.cos(c.h);
      const side = g.mount === 'side';
      const lat = side ? c.stats.shape.width * 0.48 : 0.45;
      const fwd = side ? 0.9 : 1.6;
      const reach = g.beamR ?? 0.55;
      this.beamSides(c).forEach((sgn, k) => {
        const ox = c.x + fx * fwd - fz * lat * sgn, oz = c.z + fz * fwd + fx * lat * sgn;
        let hit: Car | null = null, hitT = g.range;
        for (const o of this.cars) {
          if (o === c || o.dead || o.finished) continue;
          const dx = o.x - ox, dz = o.z - oz;
          const t = dx * fx + dz * fz;                    // how far along the beam
          if (t < 0 || t > hitT) continue;
          // perpendicular offset: measured from the side of the car, not from its centre, so a graze counts too
          if (Math.abs(dx * fz - dz * fx) > reach + CAR_R) continue;
          hit = o; hitT = t;
        }
        c.beamLen[k] = hitT;
        // a laser crossing a cloud of flammable smoke lights it – the beam itself goes straight through,
        // it is only stopped by a car, and a cloud behind that car is safe
        for (const sm of this.smokes) {
          if (sm.fuse >= 0) continue;
          if (Math.abs(sm.y - c.y) > 6) continue;
          const dx = sm.x - ox, dz = sm.z - oz;
          const t = dx * fx + dz * fz;
          if (t < -sm.r || t > hitT + sm.r) continue;
          if (Math.abs(dx * fz - dz * fx) > sm.r) continue;
          sm.fuse = 0.05 + this.rnd() * 0.1;
        }
        if (!hit) return;
        const last = c.beamHitAt[hit.id] ?? -99;
        if (this.time - last < (g.rehit ?? 0.7)) return;  // this car has already taken the blow
        c.beamHitAt[hit.id] = this.time;
      // the AI fires a weaker beam at humans, so it is not frustrating
        this.damage(hit, g.dmg * (!c.human && hit.human ? 0.55 : 1), c.id);
        this.events.push({ t: 'hit', car: hit.id, x: ox + fx * hitT, z: oz + fz * hitT, y: hit.y + 0.9 });
      });
    }
  }

  /**
   * Is it worth using right now? This is the only thing that holds the five self-used weapons back
   * apart from an empty magazine: while the effect is running, pressing the button does nothing and
   * keeps the charge. The moment it runs out you can light it again – there is no wait on top.
   * A repair at full health and nitro while nitro is running are not wasted either.
   */
  private secUseful(c: Car, g: SecStats): boolean {
    if (g.id === 'repair') return c.hp < c.stats.hp - 0.5;
    if (g.id === 'nitro') return c.boost <= 0.2;
    if (g.id === 'shield') return c.guard <= 0.2;
    if (g.id === 'cloak') return c.cloak <= 0.2;
    if (g.id === 'block') return c.wall <= 0.2;
    // the C4 is planted only while we have none of ours already lying somewhere
    if (g.id === 'c4') return c.c4 < 0;
    return true;
  }

  /**
   * One press of FIRE 2. Everything that holds the weapon back lives here: the rate of fire, an empty
   * magazine and an effect that is already running. The C4 is the one that needs two presses – and the
   * second one, the one that sets it off, costs no charge, because the charge is already in the ground.
   */
  private pressSecondary(c: Car, g: SecStats, slot: SecSlot) {
    if (this.secCdOf(c, slot) > 0) return;
    if (g.id === 'c4' && c.c4 >= 0) { this.blowC4(c, slot); return; }
    if (this.secAmmoOf(c, slot) <= 0 || !this.secUseful(c, g)) return;
    this.fireSecondary(c, slot);
  }

  /*
   * The four FIRE 2 slots in one place. Slots 0 and 1 are the two every car has always had, and that is
   * why they keep their own fields: the phone, the bots, the HUD and the snapshot all read them by name.
   * Slots 2 and 3 come from the keyboard cheat and live in the arrays. Nothing else needs to know which
   * is which – the firing code just asks for a slot.
   */
  private secGunOf(c: Car, slot: SecSlot): SecStats | null {
    return slot === 0 ? c.sec : slot === 1 ? c.sec2 : c.secX[slot - 2] ?? null;
  }
  private secAmmoOf(c: Car, slot: SecSlot): number {
    return slot === 0 ? c.secAmmo : slot === 1 ? c.secAmmo2 : c.secXAmmo[slot - 2] ?? 0;
  }
  private secAmmoSet(c: Car, slot: SecSlot, v: number) {
    if (slot === 0) c.secAmmo = v; else if (slot === 1) c.secAmmo2 = v; else c.secXAmmo[slot - 2] = v;
  }
  private secCdOf(c: Car, slot: SecSlot): number {
    return slot === 0 ? c.secCd : slot === 1 ? c.secCd2 : c.secXCd[slot - 2] ?? 0;
  }
  private secCdSet(c: Car, slot: SecSlot, v: number) {
    if (slot === 0) c.secCd = v; else if (slot === 1) c.secCd2 = v; else c.secXCd[slot - 2] = v;
  }

  /** The second press: what this car planted goes up, and takes a quarter of the map with it. */
  private blowC4(c: Car, slot: SecSlot) {
    const i = this.drops.findIndex((d) => d.id === c.c4);
    c.c4 = -1;
    if (i < 0) return;
    const m = this.drops[i];
    this.drops.splice(i, 1);
    const g = m.def;
    this.secCdSet(c, slot, g.cd);
    this.events.push({ t: 'nuke', x: m.x, y: m.gy, z: m.z, r: g.radius, car: c.id });
    // a blast this size throws cars rather than nudges them, and its falloff is gentler, so that
    // the far edge of it is still something nobody walks away from
    this.explode(m.x, m.gy, m.z, g.radius, g.dmg, c.id, { kick: 115, lift: 20, falloff: 0.6, quiet: true });
  }

  /** Room for one more drop. The oldest goes – but never a planted C4, that one is irreplaceable. */
  private trimDrops() {
    while (this.drops.length >= MAX_DROPS) {
      const i = this.drops.findIndex((d) => d.def.id !== 'c4');
      if (i < 0) return;
      this.drops.splice(i, 1);
    }
  }

  private fireSecondary(c: Car, slot: SecSlot) {
    const g = this.secGunOf(c, slot)!;
    // with the endless-ammo cheat nothing comes out of the magazine; the rate of fire still holds
    if (!c.infAmmo) this.secAmmoSet(c, slot, this.secAmmoOf(c, slot) - 1);
    this.secCdSet(c, slot, g.cd);
    const fx = Math.sin(c.h), fz = Math.cos(c.h);
    if (g.self) {
      // repair and nitro fire nothing – they do the same thing as a crate on the track
      if (g.heal) c.hp = Math.min(c.stats.hp, c.hp + c.stats.hp * g.heal);
      if (g.boost) c.boost = g.boost;
      if (g.guard) c.guard = g.guard;
      if (g.wall) c.wall = g.wall;
      if (g.hide) c.cloak = g.hide;
      // the shield, the blocker and invisibility get their own message, repair and nitro are reported as a crate
      if (g.guard || g.wall || g.hide) this.events.push({ t: 'launch', car: c.id, kind: g.id });
      else this.events.push({ t: 'pickup', car: c.id, kind: g.id === 'repair' ? 'repair' : 'nitro', x: c.x, z: c.z, y: c.y });
      return;
    }
    if (g.id === 'hook') {
      // the hook flies from the launcher on the right of the bonnet; only one may be in the air
      const i = this.hooks.findIndex((h) => h.owner === c.id);
      if (i >= 0) this.hooks.splice(i, 1);
      const o = hookMuzzle(c);
      const sp = g.hookSpeed ?? 120;
      // the launcher leads its target: it aims where the target will be by the time the hook gets there
      let dir = c.h;
      const tgt = this.findTarget(c, g.cone ?? 0.4, g.hookRange ?? 95);
      if (tgt) {
        const lead = interceptDir(o.x, o.z, tgt, sp);
        const max = g.aimMax ?? 0.5;
        if (lead !== null) dir = c.h + clamp(angDiff(lead, c.h), -max, max);
      }
      this.hooks.push({
        owner: c.id, target: -1, x: o.x, z: o.z, y: c.y + 0.9, vx: Math.sin(dir) * sp, vz: Math.cos(dir) * sp,
        state: 'fly', flown: 0, t: g.hold ?? 2.4, taut: 0, strained: false, def: g, id: this.nextId++,
      });
    } else if (g.id === 'c4') {
      // planted just behind the rear bumper, and there it stays: nothing drives it off, nothing times
      // it out and no other blast sets it off. The only thing that matters is the owner's second press.
      const back = c.stats.shape.length / 2 + 1.1;
      this.trimDrops();
      const id = this.nextId++;
      this.drops.push({
        x: c.x - fx * back, z: c.z - fz * back, y: 0, gy: c.y,
        vx: 0, vz: 0, vy: 0, roll: 0, yaw: c.h,
        owner: c.id, arm: g.arm ?? 0.3, life: g.life ?? 1e9, fuse: -1, def: g, id,
      });
      c.c4 = id;
    } else if (g.id === 'mine' || g.id === 'ball') {
      // it is dropped just behind the rear bumper; it arms for a moment so the car does not throw it under itself
      const back = c.stats.shape.length / 2 + 0.9;
      const n = g.count ?? 1;
      const spread = g.spread ?? 0;
      for (let i = 0; i < n; i++) {
        this.trimDrops();
        // the balls fly out in a fan to the rear and take some of the car's speed, so they roll further
        const a = spread ? c.h + Math.PI + (i / n - 0.5) * 2.2 + (this.rnd() - 0.5) * 0.5 : 0;
        const sp = spread ? spread * (0.55 + this.rnd() * 0.75) : 0;
        this.drops.push({
          x: c.x - fx * back, z: c.z - fz * back, y: spread ? 0.45 : 0, gy: c.y,
          vx: spread ? Math.sin(a) * sp + c.vx * 0.3 : 0,
          vz: spread ? Math.cos(a) * sp + c.vz * 0.3 : 0,
          vy: spread ? 1.4 + this.rnd() * 2.2 : 0,
          roll: 0, yaw: a,
          owner: c.id, arm: g.arm ?? 0.8, life: g.life ?? 30, fuse: -1, def: g, id: this.nextId++,
        });
      }
    } else {
      const tgt = this.findTarget(c, 0.5, 130);
      this.rockets.push({
        x: c.x + fx * 2, y: c.y + 0.95, z: c.z + fz * 2, h: c.h, speed: Math.max(35, c.speed + 25),
        life: 3.2, owner: c.id, target: tgt ? tgt.id : -1, ti: c.ti, id: this.nextId++,
      });
    }
    this.events.push({ t: 'launch', car: c.id, kind: g.id });
  }

  private stepWeapons(dt: number) {
    const tr = this.track;
    this.stepBeams(dt);
    // --- kulky
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      const ox = b.x, oz = b.z;
      b.x += b.vx * dt; b.z += b.vz * dt;
      b.life -= dt;
      let gone = b.life <= 0;
      if (!gone) {
        const mx = (ox + b.x) / 2, mz = (oz + b.z) / 2;
        for (const c of this.cars) {
          if (c.id === b.owner || c.dead) continue;
          const d1 = (c.x - b.x) ** 2 + (c.z - b.z) ** 2, d2 = (c.x - mx) ** 2 + (c.z - mz) ** 2;
          if (d1 < 3.0 || d2 < 3.0) {
            const owner = this.cars[b.owner];
            // the AI shoots at humans with a slightly smaller calibre, so it is not frustrating
            const dmg = b.gun.dmg * (owner && !owner.human && c.human ? 0.55 : 1);
            this.damage(c, dmg, b.owner);
            this.events.push({ t: 'hit', car: c.id, x: b.x, z: b.z, y: b.y });
            gone = true;
            break;
          }
        }
      }
      if (!gone && !tr.def.open) {
        b.ti = locate(tr, b.x, b.z, b.ti, 5);
        b.y = heightAt(tr, b.ti, b.x, b.z) + 0.85;
        if (Math.abs(lateral(tr, b.ti, b.x, b.z)) > tr.wallDist) {
          gone = true;
          this.events.push({ t: 'spark', x: b.x, z: b.z, y: b.y });
        }
      }
      if (gone) { this.bullets[i] = this.bullets[this.bullets.length - 1]; this.bullets.pop(); }
    }
    // --- rakety
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.speed = Math.min(105, r.speed + 90 * dt);
      const tgt = r.target >= 0 ? this.cars[r.target] : null;
      // a target that goes invisible shakes the rocket off: it stops steering and flies straight on
      if (tgt && !tgt.dead && tgt.cloak <= 0) {
        const want = Math.atan2(tgt.x - r.x, tgt.z - r.z);
        r.h += clamp(angDiff(want, r.h), -2.2 * dt, 2.2 * dt);
      }
      r.x += Math.sin(r.h) * r.speed * dt; r.z += Math.cos(r.h) * r.speed * dt;
      r.life -= dt;
      let boom = r.life <= 0;
      for (const c of this.cars) {
        if (c.id === r.owner || c.dead) continue;
        if ((c.x - r.x) ** 2 + (c.z - r.z) ** 2 < 5.3) { boom = true; break; }
      }
      if (!boom && !tr.def.open) {
        r.ti = locate(tr, r.x, r.z, r.ti, 5);
        r.y = heightAt(tr, r.ti, r.x, r.z) + 0.95;
        if (Math.abs(lateral(tr, r.ti, r.x, r.z)) > tr.wallDist - 0.2) boom = true;
      }
      if (boom) {
        const g = this.cars[r.owner]?.sec;
        this.explode(r.x, r.y, r.z, g?.radius ?? 8.5, g?.dmg ?? 58, r.owner);
        this.rockets.splice(i, 1);
      }
    }
    this.stepDrops(dt);
    this.stepSmokes(dt);
    this.stepHooks(dt);
    this.stepWaves(dt);
  }

  /**
   * Hooks: the flight forward, latching onto the nearest other car and then the pull along the rope.
   * The pull is added to the velocity only after the car's step, so lateral grip does not eat it –
   * the car really does get going along the rope instead of just scraping in place.
   */
  private stepHooks(dt: number) {
    for (let i = this.hooks.length - 1; i >= 0; i--) {
      const h = this.hooks[i];
      const me = this.cars[h.owner];
      const g = h.def;
      if (!me || me.dead || me.finished) { this.hooks.splice(i, 1); continue; }
      const o = hookMuzzle(me);

      if (h.state === 'fly') {
        h.x += h.vx * dt; h.z += h.vz * dt;
        h.flown += Math.hypot(h.vx, h.vz) * dt;
        const grab = (g.grab ?? 3.4) ** 2;
        for (const c of this.cars) {
          if (c.id === h.owner || c.dead || c.finished) continue;
          if (c.cloak > 0) continue;   // it cannot catch what it cannot see – the hook flies straight through
          if (Math.abs(c.y - h.y) > 5) continue;
          if ((c.x - h.x) ** 2 + (c.z - h.z) ** 2 > grab) continue;
          if (c.guard > 0) {
            // the hook does not catch on the shield – it bounces off and reels back
            h.state = 'back';
            this.events.push({ t: 'guard', car: c.id, x: h.x, z: h.z, y: h.y });
            break;
          }
          h.state = 'hold';
          h.target = c.id;
          this.events.push({ t: 'hooked', car: h.owner, x: h.x, z: h.z, y: h.y });
          break;
        }
        if (h.state === 'fly' && h.flown > (g.hookRange ?? 95)) h.state = 'back';
      } else if (h.state === 'hold') {
        const tgt = this.cars[h.target];
        if (!tgt || tgt.dead || tgt.finished) { h.state = 'back'; continue; }
        // going invisible slips the rope: there is nothing left for the hook to hold on to
        if (tgt.cloak > 0) { h.state = 'back'; continue; }
        // a shield that comes up snaps the rope, even if the hook latched on before it
        if (tgt.guard > 0) {
          h.state = 'back';
          this.events.push({ t: 'guard', car: tgt.id, x: tgt.x, z: tgt.z, y: tgt.y + 0.9 });
          continue;
        }
        h.x = tgt.x; h.z = tgt.z; h.y = tgt.y + 0.9;
        const dx = tgt.x - me.x, dz = tgt.z - me.z;
        const d = Math.hypot(dx, dz) || 1;
        h.t -= dt;
        // the rope lets go when we are close, time runs out or the rival breaks away beyond range
        if (h.t <= 0 || d < 5.5 || d > (g.hookRange ?? 95) * 1.25) { h.state = 'back'; continue; }
        const ux = dx / d, uz = dz / d;
        const pull = g.pull ?? 30;

        /*
         * ---- THE ROPE BRAKE ------------------------------------------------------------------
         * The rope has two ends, so it works both ways. Let the brake pedal alone and the hook does
         * what it always did: it reels the shooter in to the rival. Stand on the brake and the roles
         * swap – the shooter digs in and becomes an anchor, and the rival's speed goes with them.
         *
         * It is the driver's own pedal that counts, not the brake assist: an anchor is something you
         * decide to be, not something a cheat does for you around a corner.
         *
         * `taut` is the rope tightening instead of snapping tight in one frame: fast when the pedal
         * goes down, slower when it comes up, because the other car is still being dragged.
         */
        const want = clamp(me.input.brake, 0, 1);
        h.taut = approach(h.taut, want, (want > h.taut ? 8 : 4) * dt);
        if (h.taut > 0.35 && !h.strained) {
          h.strained = true;
          this.events.push({ t: 'anchor', car: tgt.id, by: me.id });
        } else if (h.taut < 0.18) h.strained = false;

        // standing on the brakes digs the shooter in: the rope stops reeling them in so eagerly
        const reel = pull * (1 - 0.55 * h.taut);
        me.vx += ux * reel * dt; me.vz += uz * reel * dt;

        // the rope pulls the other side too – weakly while it hangs slack, hard once it is tight
        const haul = pull * (0.22 + 0.28 * h.taut);
        tgt.vx -= ux * haul * dt; tgt.vz -= uz * haul * dt;

        if (h.taut > 0.02) {
          // the brake itself: it takes the rival's speed away wherever they are pointing, and the
          // weight of the two cars decides how much of it gets through
          const w = clamp(me.stats.mass / tgt.stats.mass, 0.6, 1.5);
          const dec = (g.ropeBrake ?? 26) * h.taut * w;
          const tv = Math.hypot(tgt.vx, tgt.vz);
          if (tv > 0.5) {
            // never more than the speed they have – the rope slows them down, it does not reverse them
            const cut = Math.min(tv, dec * dt);
            tgt.vx -= (tgt.vx / tv) * cut; tgt.vz -= (tgt.vz / tv) * cut;
          }
          // a rope under strain does not hold as long: a full anchor burns the 2.4 s in about 1.3 s
          h.t -= dt * h.taut * 0.8;
        }

        // and it turns the shooter's nose along the rope, so it does not drag them sideways
        const da = angDiff(Math.atan2(ux, uz), me.h);
        me.h += clamp(da, -1.6 * dt, 1.6 * dt);
      } else {
        // reeling back to the launcher – there is nothing on the end of it any more, so the rope hangs
        h.taut = 0;
        const dx = o.x - h.x, dz = o.z - h.z;
        const d = Math.hypot(dx, dz);
        if (d < 2.5) { this.hooks.splice(i, 1); continue; }
        const sp = (g.hookSpeed ?? 120) * 1.3;
        h.x += (dx / d) * sp * dt; h.z += (dz / d) * sp * dt;
        h.y += ((me.y + 0.9) - h.y) * Math.min(1, 10 * dt);
      }
    }
  }

  /**
   * FUMES: drops a canister of flammable smoke just behind the rear bumper. The cloud carries no damage
   * with it – it only waits. The drop cooldown on the weapon is the only thing pacing it, so the button
   * can be held down and a line of clouds laid along the track.
   *
   * Each car may only have `smokeMax` of them out; the oldest gives way, so laying new ones never fails.
   */
  private dropSmoke(c: Car) {
    const g = c.gun;
    c.fireCd = g.cd;
    // the oldest of mine goes first, then, if the whole track is full, the oldest of anyone's
    let mine = 0;
    for (const s of this.smokes) if (s.owner === c.id) mine++;
    if (mine >= (g.smokeMax ?? 10)) {
      const i = this.smokes.findIndex((s) => s.owner === c.id);
      if (i >= 0) this.smokes.splice(i, 1);
    }
    while (this.smokes.length >= MAX_SMOKES) this.smokes.shift();
    const back = c.stats.shape.length / 2 + 1.4;
    const x = c.x - Math.sin(c.h) * back, z = c.z - Math.cos(c.h) * back;
    this.smokes.push({
      owner: c.id, x, z, y: c.y, t: 0, r: 0.9, rMax: g.smokeR ?? 7,
      life: g.smokeLife ?? 14, fuse: -1, gun: g, id: this.nextId++,
    });
    this.events.push({ t: 'fumes', car: c.id, x, z, y: c.y });
  }

  /** The clouds: they swell, they wait, and if something lit one, it goes up a fraction of a second later. */
  private stepSmokes(dt: number) {
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i];
      s.t += dt;
      s.r = s.rMax * Math.min(1, 0.13 + (s.t / SMOKE_SWELL) * 0.87);
      if (s.fuse >= 0) {
        s.fuse -= dt;
        if (s.fuse <= 0) {
          this.smokes.splice(i, 1);
          this.igniteSmoke(s);
        }
        continue;
      }
      if (s.t >= s.life) this.smokes.splice(i, 1);
    }
  }

  /** A cloud goes up: its own fireball, and because that is a blast, the clouds next to it catch as well. */
  private igniteSmoke(s: Smoke) {
    const g = s.gun;
    this.events.push({ t: 'flare', x: s.x, z: s.z, y: s.y, r: g.range, car: s.owner });
    // quiet: the 'flare' event draws the fireball itself, a second 'boom' on top would only muddy it
    this.explode(s.x, s.y, s.z, g.range, g.dmg, s.owner, { kick: 34, lift: 5, falloff: 0.7, quiet: true });
  }

  /**
   * Mines and balls: they arm, then wait for another car. Somebody else's blast sets them off too (a chain
   * reaction). A ball also bounces off the ground and rolls until friction stops it.
   */
  private stepDrops(dt: number) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const m = this.drops[i];
      if (m.vx || m.vz || m.vy || m.y > 0) this.stepBall(m, dt);
      if (m.arm > 0) m.arm -= dt;
      m.life -= dt;
      let boom = false;
      if (m.fuse > 0) {
        m.fuse -= dt;
        boom = m.fuse <= 0;
      } else if (m.arm <= 0) {
        const r2 = (m.def.trigger ?? 2.2) ** 2;
        for (const c of this.cars) {
          if (c.dead || c.id === m.owner || c.finished) continue;
          if (Math.abs(c.y - m.gy) > 4) continue;
          if ((c.x - m.x) ** 2 + (c.z - m.z) ** 2 < r2) { boom = true; break; }
        }
      }
      if (!boom && m.life > 0) continue;
      // out of the list first, so its own blast does not set it off again
      this.drops[i] = this.drops[this.drops.length - 1];
      this.drops.pop();
      if (boom) this.explode(m.x, m.gy, m.z, m.def.radius, m.def.dmg, m.owner);
    }
  }

  /** The flight and roll of one ball. Nothing complicated: gravity, a bounce off the ground and friction. */
  private stepBall(m: Drop, dt: number) {
    m.x += m.vx * dt; m.z += m.vz * dt;
    m.y += m.vy * dt;
    m.vy -= BALL_G * dt;
    if (m.y <= 0) {
      m.y = 0;
      if (m.vy < -0.6) m.vy = -m.vy * BALL_BOUNCE; else m.vy = 0;
      // the bounce off the ground also takes some of the horizontal speed
      m.vx *= 0.88; m.vz *= 0.88;
    }
    const k = Math.max(0, 1 - BALL_DRAG * dt);
    m.vx *= k; m.vz *= k;
    const sp = Math.hypot(m.vx, m.vz);
    if (sp < 0.25 && m.y <= 0) { m.vx = 0; m.vz = 0; }
    else { m.roll += (sp * dt) / BALL_R; m.yaw = Math.atan2(m.vx, m.vz); }
  }

  /**
   * A blast at a point. `opts` is what tells a rocket from the C4:
   *   kick     how hard it throws a car (a rocket nudges, the C4 launches)
   *   lift     how far up it throws it – above zero the car leaves the ground
   *   falloff  how much of the damage is lost out at the edge (0.75 = a quarter left there)
   *   quiet    no 'boom' event: the caller is drawing something of its own
   * The height it reaches up and down grows with the radius, otherwise a blast that covers a quarter
   * of the map would politely stop at a car parked two metres higher up the hill.
   */
  explode(x: number, y: number, z: number, radius: number, dmg: number, owner: number,
          opts: { kick?: number; lift?: number; falloff?: number; quiet?: boolean } = {}) {
    const kick = opts.kick ?? 16, lift = opts.lift ?? 0, falloff = opts.falloff ?? 0.75;
    const reach = Math.max(5, radius * 0.5);
    if (!opts.quiet) this.events.push({ t: 'boom', x, z, y, size: radius / 8 });
    // mines and balls in range are set off too – they go off with a small delay one after another.
    // A planted C4 is not: somebody else's bang must not waste the one charge of the race.
    for (const m of this.drops) {
      if (m.def.id === 'c4') continue;
      if (Math.abs(m.gy - y) > reach) continue;
      if (m.fuse < 0 && (m.x - x) ** 2 + (m.z - z) ** 2 < radius * radius) m.fuse = 0.06 + this.rnd() * 0.1;
    }
    // and so is every cloud of flammable smoke the blast reaches – the cloud counts as touched when the
    // blast gets inside it, not only when it reaches its middle, so a laid line goes up one cloud after another
    for (const sm of this.smokes) {
      if (sm.fuse >= 0) continue;
      if (Math.abs(sm.y - y) > reach) continue;
      const rr = radius + sm.r;
      if ((sm.x - x) ** 2 + (sm.z - z) ** 2 < rr * rr) sm.fuse = 0.08 + this.rnd() * 0.12;
    }
    for (const c of this.cars) {
      if (c.dead) continue;
      if (Math.abs(c.y - y) > reach) continue;
      const dx = c.x - x, dz = c.z - z;
      const d = Math.hypot(dx, dz);
      if (d > radius) continue;
      const f = 1 - (d / radius) * falloff;
      // behind the shield the whole blast scatters – it does not even throw the car
      if (c.guard <= 0) {
        const imp = (kick * f) / c.stats.mass;
        const l = d > 0.01 ? d : 1;
        c.vx += (dx / l) * imp; c.vz += (dz / l) * imp;
        if (lift > 0) {
          c.vy += lift * f;
          c.air = true;
          c.airT = 0;
        }
      }
      const ownerCar = this.cars[owner];
      let amount = dmg * f * (c.id === owner ? 0.4 : 1);
      if (ownerCar && !ownerCar.human && c.human) amount *= 0.7;
      this.damage(c, amount, owner);
    }
  }

  /**
   * `env` = damage from the track (lava). The shield does not swallow that: the shield is against attacks,
   * not permission to stand in lava.
   */
  damage(c: Car, amount: number, by: number, env = false) {
    if (c.dead || c.invuln > 0 || c.finished || this.phase !== 'racing' || amount <= 0) return;
    if (c.guard > 0 && !env) {
      this.events.push({ t: 'guard', car: c.id, x: c.x, z: c.z, y: c.y + 0.9 });
      return;
    }
    c.hp -= amount;
    c.hitFlash = 0.25;
    if (by >= 0 && by !== c.id) { c.lastHitBy = by; c.lastHitT = this.time; }
    if (c.hp <= 0) this.destroy(c);
  }

  private destroy(c: Car) {
    c.hp = 0;
    c.dead = true;
    c.deadT = 2.6;
    c.deaths++;
    c.yawRate = (this.rnd() - 0.5) * 9;
    let by = -1;
    if (c.lastHitBy >= 0 && this.time - c.lastHitT < 6) {
      by = c.lastHitBy;
      const k = this.cars[by];
      if (k) k.kills++;
    }
    this.events.push({ t: 'boom', x: c.x, z: c.z, y: c.y, size: 1.5 });
    this.events.push({ t: 'destroyed', car: c.id, by });
  }

  respawn(c: Car) {
    const tr = this.track;
    if (tr.def.open) return this.respawnFree(c);
    const ti = c.ti;
    // find a free lane
    let off = 0;
    for (const cand of [0, 4, -4, 6.5, -6.5]) {
      const px = tr.x[ti] + tr.nx[ti] * cand, pz = tr.z[ti] + tr.nz[ti] * cand;
      if (this.cars.every((o) => o === c || o.dead || (o.x - px) ** 2 + (o.z - pz) ** 2 > 16)) { off = cand; break; }
    }
    c.x = tr.x[ti] + tr.nx[ti] * off; c.z = tr.z[ti] + tr.nz[ti] * off;
    c.y = tr.y[ti];
    c.vy = 0; c.air = false; c.airT = 0;
    c.grade = tr.grade[ti];
    c.h = Math.atan2(tr.tx[ti], tr.tz[ti]);
    c.vx = tr.tx[ti] * 14; c.vz = tr.tz[ti] * 14;
    c.speed = 14; c.steer = 0; c.yawRate = 0;
    c.hp = c.stats.hp;
    c.dead = false;
    c.engineOff = false;
    c.invuln = 2.5;
    c.guard = 0;
    c.wall = 0;
    c.cloak = 0;
    c.lastHitBy = -1;
    c.sink = 0;
    c.surf = tr.surf[ti];
    c.ai.stuckT = 0;
    this.events.push({ t: 'respawn', car: c.id });
  }

  /** Free drive: the car comes back where it ended – nobody flies across half the ground. */
  private respawnFree(c: Car) {
    const a = this.rnd() * Math.PI * 2;
    let x = c.x, z = c.z;
    for (let k = 0; k < 6; k++) {
      const d = 6 + k * 4;
      x = c.x + Math.sin(a + k) * d; z = c.z + Math.cos(a + k) * d;
      if (this.cars.every((o) => o === c || o.dead || (o.x - x) ** 2 + (o.z - z) ** 2 > 30)) break;
    }
    c.x = x; c.z = z;
    c.h = a;
    c.vx = Math.sin(a) * 10; c.vz = Math.cos(a) * 10;
    c.speed = 10; c.steer = 0; c.yawRate = 0;
    c.hp = c.stats.hp;
    c.dead = false;
    c.engineOff = false; // after being wrecked the car comes back with the engine running
    c.invuln = 2.5;
    c.guard = 0;
    c.wall = 0;
    c.cloak = 0;
    c.lastHitBy = -1;
    c.ai.stuckT = 0;
    c.ti = locate(this.track, c.x, c.z, c.ti, 40);
    c.y = heightAt(this.track, c.ti, c.x, c.z);
    c.vy = 0; c.air = false; c.airT = 0;
    c.grade = this.track.grade[c.ti];
    this.events.push({ t: 'respawn', car: c.id });
  }

  // ------------------------------------------------------------------ crates
  private stepPickups(dt: number) {
    for (const p of this.pickups) {
      if (p.cooldown > 0) { p.cooldown -= dt; continue; }
      for (const c of this.cars) {
        if (c.dead || c.finished) continue;
        if ((c.x - p.x) ** 2 + (c.z - p.z) ** 2 > 6.8) continue;
        if (p.kind === 'repair') {
          if (c.hp >= c.stats.hp) continue; // full health = leave the crate to the others
          c.hp = Math.min(c.stats.hp, c.hp + c.stats.hp * 0.5);
        } else if (p.kind === 'nitro') {
          c.boost = BOOST_TIME;
        } else {
          // an ammo crate refills both secondary weapons the player is running
          c.secAmmo = Math.min(c.sec.maxAmmo, c.secAmmo + c.sec.pickup);
          if (c.sec2) c.secAmmo2 = Math.min(c.sec2.maxAmmo, c.secAmmo2 + c.sec2.pickup);
          for (let k = 0; k < c.secX.length; k++) c.secXAmmo[k] = Math.min(c.secX[k].maxAmmo, c.secXAmmo[k] + c.secX[k].pickup);
        }
        p.cooldown = 7;
        this.events.push({ t: 'pickup', car: c.id, kind: p.kind, x: p.x, z: p.z, y: p.y });
        break;
      }
    }
  }
}
