/**
 * Track geometry (the individual track definitions are in content/tracks.ts). Pure maths without Three.js – used by the simulation and the renderer
 * (a taky headless test v scripts/simtest.ts).
 *
 * A track is a closed curve (Catmull-Rom through the control points) resampled every STEP metres.
 * Cars remember the index of their nearest sample; position, laps and guardrail impacts are computed from it.
 */

import type { SurfaceId } from './terrain';

export type ThemeId = 'desert' | 'city' | 'forest' | 'airport' | 'island';

/**
 * A section where the asphalt and the guardrails end and you drive on terrain (a beach, a lava field).
 * `from`/`to` are metres along the track from the start, `width` is the width of the corridor you can
 * still drive in – although the real boundary is usually made by the landscape itself (sea, lava, rocks).
 */
export interface WildZone {
  from: number;
  to: number;
  width: number;
  surface: SurfaceId;
}

/** A hazard tied to a track – for now only bombs from the volcano over a given section. */
export interface Hazard {
  kind: 'volcano';
  /** the section of track (m) the bombs fall on */
  from: number;
  to: number;
  /** how often an eruption comes and how long it lasts (s) */
  every: number;
  length: number;
}

export interface TrackDef {
  id: string;
  name: string;
  /** short tagline on the card in the track picker */
  tagline: string;
  theme: ThemeId;
  /** road width (m) */
  width: number;
  /** how many lanes the road is split into by the markings (2 = an ordinary road with a centre line) */
  lanes?: number;
  /**
   * An open area: no guardrails, no scenery and the ground carries on forever.
   * The track itself stays as a guide line (AI, laps, position, minimap), it just does not hold the cars inside.
   */
  open?: boolean;
  /** control points [x, z] in metres; the curve closes itself */
  points: [number, number][];
  /** the terrain under the track (a key into content/terrains.ts); when missing, the world is flat */
  terrain?: string;
  /** sections with no asphalt and no guardrails */
  wild?: WildZone[];
  /** track hazards */
  hazard?: Hazard;
  /**
   * Height of the control points in metres (the same count as `points`). When missing, the track is flat.
   * Between the points the height is smoothed by the same Catmull-Rom curve as the plan, so ramps
   * have no kinks. Negative values work too, but the ground under the track is at zero – for
   * underpasses a positive height is usually better (a flyover, a garage floor).
   */
  elevation?: number[];
}

export interface Track {
  def: TrackDef;
  /** number of samples */
  n: number;
  /** distance between samples (m) */
  step: number;
  length: number;
  x: Float32Array;
  z: Float32Array;
  /** roadway height at every sample (m) – 0 = a flat track */
  y: Float32Array;
  /** longitudinal slope (m/m); positive = uphill in the direction of travel */
  grade: Float32Array;
  /** tangent (direction of travel) */
  tx: Float32Array;
  tz: Float32Array;
  /** normal pointing left */
  nx: Float32Array;
  nz: Float32Array;
  /** signed curvature (1/radius), positive = a left-hand corner */
  curv: Float32Array;
  halfWidth: number;
  /** distance of the guardrails from the centre */
  wallDist: number;
  /** 0 = a normal road with guardrails, 1 = open terrain (it changes smoothly in between) */
  wild: Float32Array;
  /** half-width of the corridor you can drive in (m) */
  corridor: Float32Array;
  /** roadway surface at a given sample */
  surf: SurfaceId[];
}

/** how long the run-in and run-out of an open section is (m) – so the asphalt does not end abruptly */
export const WILD_RAMP = 34;

const STEP = 2;

const smoothK = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export function buildTrack(def: TrackDef): Track {
  const P = def.points;
  const m = P.length;
  if (def.elevation && def.elevation.length !== m) {
    throw new Error(`Track ${def.id}: elevation has ${def.elevation.length} values, but points has ${m}.`);
  }
  // 1) a dense polyline (plan and height)
  const fine: [number, number][] = [];
  const fineY: number[] = [];
  const E = def.elevation;
  const SUB = 60;
  for (let i = 0; i < m; i++) {
    const p0 = P[(i + m - 1) % m], p1 = P[i], p2 = P[(i + 1) % m], p3 = P[(i + 2) % m];
    const e0 = E ? E[(i + m - 1) % m] : 0, e1 = E ? E[i] : 0;
    const e2 = E ? E[(i + 1) % m] : 0, e3 = E ? E[(i + 2) % m] : 0;
    for (let k = 0; k < SUB; k++) {
      const t = k / SUB;
      fine.push([catmull(p0[0], p1[0], p2[0], p3[0], t), catmull(p0[1], p1[1], p2[1], p3[1], t)]);
      fineY.push(E ? catmull(e0, e1, e2, e3, t) : 0);
    }
  }
  // 2) length and even resampling
  const cum = [0];
  for (let i = 0; i < fine.length; i++) {
    const a = fine[i], b = fine[(i + 1) % fine.length];
    cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[fine.length];
  const n = Math.round(length / STEP);
  const step = length / n;
  const x = new Float32Array(n), z = new Float32Array(n), y = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const d = i * step;
    while (cum[j + 1] < d) j++;
    const a = fine[j], b = fine[(j + 1) % fine.length];
    const t = (d - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]);
    x[i] = a[0] + (b[0] - a[0]) * t;
    z[i] = a[1] + (b[1] - a[1]) * t;
    const ya = fineY[j], yb = fineY[(j + 1) % fineY.length];
    y[i] = ya + (yb - ya) * t;
  }
  // 3) tangents, normals, curvature
  const tx = new Float32Array(n), tz = new Float32Array(n), nx = new Float32Array(n), nz = new Float32Array(n);
  const ang = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n;
    let dx = x[b] - x[a], dz = z[b] - z[a];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    tx[i] = dx; tz[i] = dz;
    nx[i] = dz; nz[i] = -dx; // to the left (seen from above, Y axis up)
    ang[i] = Math.atan2(dx, dz);
  }
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i + n - 2) % n, b = (i + 2) % n;
    let d = ang[b] - ang[a];
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    raw[i] = d / (4 * step);
  }
  const curv = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = -3; k <= 3; k++) s += raw[(i + k + n) % n];
    curv[i] = s / 7;
  }
  // 4) slope – the derivative of height along the distance travelled, smoothed so the car does not hop on bumps
  const rawGrade = new Float32Array(n);
  for (let i = 0; i < n; i++) rawGrade[i] = (y[(i + 1) % n] - y[(i + n - 1) % n]) / (2 * step);
  const grade = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = -2; k <= 2; k++) s += rawGrade[(i + k + n) % n];
    grade[i] = s / 5;
  }
  const halfWidth = def.width / 2;
  const wallDist = halfWidth + 1.6;
  // 5) open sections: where the asphalt ends, where the guardrails disappear and how far you may drive
  const wild = new Float32Array(n);
  const corridor = new Float32Array(n);
  const surf: SurfaceId[] = new Array(n).fill('road');
  for (let i = 0; i < n; i++) corridor[i] = wallDist;
  for (const w of def.wild ?? []) {
    for (let i = 0; i < n; i++) {
      const d = i * step;
      // how deep the sample is inside the zone (positive) or how far before it (negative); the track is a loop
      const ring = (a: number, b: number) => {
        const raw = Math.abs(a - b);
        return Math.min(raw, length - raw);
      };
      const inside = d >= w.from && d <= w.to;
      const edge = inside ? Math.min(d - w.from, w.to - d) : -Math.min(ring(d, w.from), ring(d, w.to));
      const k = edge >= WILD_RAMP ? 1 : edge <= -WILD_RAMP ? 0 : smoothK((edge + WILD_RAMP) / (2 * WILD_RAMP));
      if (k <= wild[i]) continue;
      wild[i] = k;
      corridor[i] = wallDist + (w.width / 2 - wallDist) * k;
      if (k > 0.5) surf[i] = w.surface;
    }
  }
  return { def, n, step, length, x, z, y, grade, tx, tz, nx, nz, curv, halfWidth, wallDist, wild, corridor, surf };
}

/**
 * Roadway height at a point (x, z), given the nearest sample `i`.
 * Between samples it is filled in linearly by the position along the tangent – without that the car
 * would hop along two-metre steps.
 */
export function heightAt(tr: Track, i: number, px: number, pz: number): number {
  const n = tr.n;
  const dx = px - tr.x[i], dz = pz - tr.z[i];
  const s = (dx * tr.tx[i] + dz * tr.tz[i]) / tr.step; // -1…1 mezi sousedy
  if (s >= 0) {
    const j = (i + 1) % n;
    return tr.y[i] + (tr.y[j] - tr.y[i]) * Math.min(1, s);
  }
  const j = (i + n - 1) % n;
  return tr.y[i] + (tr.y[j] - tr.y[i]) * Math.min(1, -s);
}

/** Finds the nearest sample in a window around "hint" (cars only move a little between steps). */
export function locate(tr: Track, px: number, pz: number, hint: number, win = 12): number {
  const n = tr.n;
  let best = hint, bd = Infinity;
  for (let k = -win; k <= win; k++) {
    const i = (((hint + k) % n) + n) % n;
    const dx = px - tr.x[i], dz = pz - tr.z[i];
    const d = dx * dx + dz * dz;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** The nearest sample from the whole track (slow – only at the start / for scenery). */
export function locateGlobal(tr: Track, px: number, pz: number): number {
  let best = 0, bd = Infinity;
  for (let i = 0; i < tr.n; i++) {
    const dx = px - tr.x[i], dz = pz - tr.z[i];
    const d = dx * dx + dz * dz;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** Lateral offset from the track centre (positive = to the left). */
export function lateral(tr: Track, i: number, px: number, pz: number): number {
  return (px - tr.x[i]) * tr.nx[i] + (pz - tr.z[i]) * tr.nz[i];
}

/** Distance of a point from the track axis (for scattering scenery). */
export function distToTrack(tr: Track, px: number, pz: number, stride = 3): number {
  let bd = Infinity;
  for (let i = 0; i < tr.n; i += stride) {
    const dx = px - tr.x[i], dz = pz - tr.z[i];
    const d = dx * dx + dz * dz;
    if (d < bd) bd = d;
  }
  return Math.sqrt(bd);
}

export function wrapIdx(tr: Track, i: number): number {
  return ((i % tr.n) + tr.n) % tr.n;
}
