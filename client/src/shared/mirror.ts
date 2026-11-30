/**
 * PC mode ("the mirror") – the contract between the main screen and a controller running on a computer.
 *
 * The phone only ever needs buttons, so it gets the small messages in protocol.ts. A controller on a
 * computer wants the same picture as the main screen, and for that it has to know the whole world.
 * It would be wasteful to send it a picture, so instead:
 *
 *   1. `MirrorSetup` says what the race is made of (track, laps, cars and their weapons). The mirror
 *      builds the very same Sim from it, so it owns the same track, the same cars and the same crates –
 *      the crate layout is computed from the track alone, so it comes out identical without being sent.
 *   2. `MirrorSnap` then carries only what moves, about twenty times a second. The mirror never steps the
 *      simulation, it just writes the numbers into its own cars and draws them with the usual renderer.
 *   3. `MirrorScene` is everything around the race – the phase, the players and the settings – so the
 *      lobby, the track picker and the weapon pickers look the same as on the main computer.
 *
 * Numbers are packed into flat arrays instead of objects: the same snapshot as JSON objects would be
 * three times bigger, and at twenty a second that is the difference between nothing and noticeable.
 */
import { GUNS } from '../game/content/guns';
import { SECONDARIES } from '../game/content/secondaries';
import type { Bomb, Bullet, Car, Drop, Hook, Rocket, SimEvent, Wave } from '../game/sim';
import type { SurfaceId } from '../game/terrain';
import type { Phase } from './protocol';

/** Surfaces in a fixed order, so one number is enough for them in a snapshot. */
export const SURF_IDS: SurfaceId[] = ['road', 'sand', 'wet', 'rock', 'grass', 'water', 'lava'];

/** How many snapshots a second the screen sends (interpolation smooths out the gaps). */
export const SNAP_HZ = 20;
/**
 * How far behind the newest snapshot the mirror draws the cars (s). Anything smaller and a late packet
 * leaves nothing to interpolate towards; anything bigger is just added latency for the picture.
 */
export const SNAP_DELAY = 0.09;

// ------------------------------------------------------------------ setup

/** One car of the race – only what never changes while it runs. */
export interface MirrorCar {
  /** name */
  n: string;
  /** paint colour */
  c: number;
  /** colour of the name tag and the minimap */
  t: number;
  /** index into CAR_TYPES */
  ty: number;
  /** index into GUNS */
  g: number;
  /** index into SECONDARIES */
  s: number;
  /** the second FIRE 2 weapon, -1 = none */
  s2: number;
  /** is a human driving? */
  h: boolean;
  /** the player's pid (null for a bot) */
  p: string | null;
}

export interface MirrorSetup {
  /** index into TRACKS */
  track: number;
  laps: number;
  cars: MirrorCar[];
  /** the car ids the main screen has in its split screen, in the same order */
  views: number[];
}

// ------------------------------------------------------------------ the world (a snapshot)

/**
 * One car in a snapshot. The order is fixed – packCar and applyCar have to be read side by side:
 *   0 x        1 z        2 y        3 h         4 vx       5 vz      6 vy      7 speed
 *   8 slip     9 steer   10 yawRate 11 accel    12 grade   13 rumble 14 surf   15 flags
 *  16 ti      17 lap     18 rank    19 hp       20 nitro   21 guard  22 wall   23 charge
 *  24 beam    25 beamT   26 fireCd  27 hitFlash 28 invuln  29 deadT  30 kills  31 secAmmo
 *  32 secAmmo2 33 assistK 34 throttle 35 wrongWay 36 place  37 bestLap 38 beamLen0 39 beamLen1
 *  40 cloak
 */
export const CAR_N = 41;

/** Flags of one car, so the booleans do not each take a whole number. */
const F_AIR = 1, F_DEAD = 2, F_NITRO = 4, F_DRIFT = 8, F_FIN = 16, F_ENGOFF = 32, F_BEAM1 = 64, F_BEAM2 = 128;

export interface MirrorSnap {
  /** the screen's time when the snapshot was taken (s) */
  t: number;
  /** 0 = countdown, 1 = racing, 2 = over */
  p: number;
  /** cars, CAR_N numbers each */
  c: number[];
  /** bullets: x, y, z, vx, vz, gun */
  b: number[];
  /** rockets: x, y, z, h, speed */
  r: number[];
  /** mines and balls: x, y, z, gy, roll, yaw, arm, fuse, id, 0 = mine / 1 = ball */
  d: number[];
  /** hooks: owner, x, y, z, id */
  k: number[];
  /** EMP waves: x, y, z, t, r, gun */
  w: number[];
  /** volcanic bombs: x, y, z, gy, eta */
  m: number[];
  /** ids of the crates that are picked up right now (the rest are standing) */
  u: number[];
  /** what happened since the last snapshot – the mirror plays the sounds and effects from it */
  e: SimEvent[];
}

/** Rounding: two decimals are a centimetre, and that is finer than anything you can see. */
const q = (v: number) => Math.round(v * 100) / 100;
/** Where one decimal is plenty (speeds, timers). */
const q1 = (v: number) => Math.round(v * 10) / 10;

export function packCar(c: Car, out: number[]) {
  const flags = (c.air ? F_AIR : 0) | (c.dead ? F_DEAD : 0) | (c.nitroOn ? F_NITRO : 0)
    | (c.drifting ? F_DRIFT : 0) | (c.finished ? F_FIN : 0) | (c.engineOff ? F_ENGOFF : 0)
    | (c.beamLen.length >= 1 ? F_BEAM1 : 0) | (c.beamLen.length >= 2 ? F_BEAM2 : 0);
  out.push(
    q(c.x), q(c.z), q(c.y), q(c.h), q1(c.vx), q1(c.vz), q1(c.vy), q1(c.speed),
    q(c.slip), q(c.steer), q(c.yawRate), q1(c.accel), q(c.grade), q(c.rumble), SURF_IDS.indexOf(c.surf), flags,
    c.ti, c.lap, c.rank, q1(c.hp), q(c.nitro), q(c.guard), q(c.wall), q(c.charge),
    q(c.beam), q(c.beamT), q(c.fireCd), q(c.hitFlash), q(c.invuln), q(c.deadT), c.kills, c.secAmmo,
    c.secAmmo2, q(c.assistK), q(c.input.throttle), q(c.wrongWay), c.place, q(c.bestLap),
    q(c.beamLen[0] ?? 0), q(c.beamLen[1] ?? 0), q(c.cloak),
  );
}

/** The shortest way round a circle – a car turning past north must not spin the long way about. */
function lerpAngle(a: number, b: number, k: number): number {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * k;
}

/**
 * Writes a car's state into the mirror's own car. `a` is the older snapshot and `b` the newer one;
 * `k` says how far between them we are. Only what the eye follows is interpolated – the position and
 * which way the car points. Everything else is taken from the newer snapshot, because a health bar
 * does not have to be smooth.
 */
export function applyCar(c: Car, a: number[], b: number[], at: number, k: number) {
  const p = (i: number) => a[at + i] + (b[at + i] - a[at + i]) * k;
  c.x = p(0); c.z = p(1); c.y = p(2);
  c.h = lerpAngle(a[at + 3], b[at + 3], k);
  c.vx = b[at + 4]; c.vz = b[at + 5]; c.vy = b[at + 6]; c.speed = b[at + 7];
  c.slip = b[at + 8]; c.steer = b[at + 9]; c.yawRate = b[at + 10]; c.accel = b[at + 11];
  c.grade = b[at + 12]; c.rumble = b[at + 13];
  c.surf = SURF_IDS[b[at + 14]] ?? 'road';
  const f = b[at + 15];
  c.air = !!(f & F_AIR); c.dead = !!(f & F_DEAD); c.nitroOn = !!(f & F_NITRO);
  c.drifting = !!(f & F_DRIFT); c.finished = !!(f & F_FIN); c.engineOff = !!(f & F_ENGOFF);
  c.ti = b[at + 16]; c.lap = b[at + 17]; c.rank = b[at + 18]; c.hp = b[at + 19];
  c.nitro = b[at + 20]; c.guard = b[at + 21]; c.wall = b[at + 22]; c.charge = b[at + 23];
  c.beam = b[at + 24]; c.beamT = b[at + 25]; c.fireCd = b[at + 26]; c.hitFlash = b[at + 27];
  c.invuln = b[at + 28]; c.deadT = b[at + 29]; c.kills = b[at + 30]; c.secAmmo = b[at + 31];
  c.secAmmo2 = b[at + 32]; c.assistK = b[at + 33];
  c.input.throttle = b[at + 34];
  c.wrongWay = b[at + 35]; c.place = b[at + 36]; c.bestLap = b[at + 37];
  // the laser draws one beam per muzzle, so the count matters as much as the lengths
  const n = f & F_BEAM2 ? 2 : f & F_BEAM1 ? 1 : 0;
  c.beamLen.length = n;
  for (let i = 0; i < n; i++) c.beamLen[i] = b[at + 38 + i];
  c.cloak = b[at + 40];
}

// ------------------------------------------------------------------ the rest of the world

export function packBullets(list: Bullet[], max: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < list.length && i < max; i++) {
    const b = list[i];
    out.push(q(b.x), q(b.y), q(b.z), q1(b.vx), q1(b.vz), GUNS.indexOf(b.gun));
  }
  return out;
}

export function packRockets(list: Rocket[], max: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < list.length && i < max; i++) {
    const r = list[i];
    out.push(q(r.x), q(r.y), q(r.z), q(r.h), q1(r.speed));
  }
  return out;
}

export function packDrops(list: Drop[], max: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < list.length && i < max; i++) {
    const d = list[i];
    out.push(q(d.x), q(d.y), q(d.z), q(d.gy), q(d.roll), q(d.yaw), q(d.arm), q(d.fuse), d.id, d.def.id === 'ball' ? 1 : 0);
  }
  return out;
}

export function packHooks(list: Hook[], max: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < list.length && i < max; i++) {
    const h = list[i];
    out.push(h.owner, q(h.x), q(h.y), q(h.z), h.id);
  }
  return out;
}

export function packWaves(list: Wave[], max: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < list.length && i < max; i++) {
    const w = list[i];
    out.push(q(w.x), q(w.y), q(w.z), q(w.t), q(w.r), GUNS.indexOf(w.gun));
  }
  return out;
}

export function packBombs(list: Bomb[], max: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < list.length && i < max; i++) {
    const b = list[i];
    out.push(q(b.x), q(b.y), q(b.z), q(b.gy), q(b.eta));
  }
  return out;
}

/** The mine and the ball differ only in their numbers, and those live in the weapon list. */
export const DROP_DEFS = {
  mine: SECONDARIES.find((s) => s.id === 'mine')!,
  ball: SECONDARIES.find((s) => s.id === 'ball')!,
};

// ------------------------------------------------------------------ everything around the race

/** One player as the lobby, the pickers and the results table need them. */
export interface MirrorPlayer {
  pid: string;
  name: string;
  slot: number;
  carIdx: number;
  gunIdx: number;
  secIdx: number;
  secIdx2: number;
  assist: boolean;
  ready: boolean;
  connected: boolean;
  points: number;
  waiting: boolean;
}

export interface MirrorScene {
  phase: Phase;
  players: MirrorPlayer[];
  /** the room code, so the mirror can show the same thing in the corner */
  room: string;
  /** the settings the main screen holds (laps, rivals, difficulty, steering, cheats) */
  trackIdx: number;
  laps: number;
  diff: number;
  bots: number;
  tilt: boolean;
  cheats: boolean;
}
