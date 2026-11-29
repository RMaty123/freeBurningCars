/**
 * The anti-overtaking energy blocker (FIRE 2 → BLOCKER).
 *
 * The wall stands across the track just behind the car that switched it on and travels with it.
 * Whoever is behind it does not get through – which is why its owner cannot be overtaken while
 * it runs. This file is pure maths with no THREE: the same numbers are used by the simulation
 * (which bounces cars off the wall) and by the renderer (which builds the surface from them),
 * so the wall really stands where you can see it.
 */
import type { Track } from './track';

/**
 * How far behind the car the wall stands (m). It is measured from the centre of the car, which
 * leaves just under two metres behind the rear bumper. Deliberately that tight: if it stood
 * further back, whoever is on your bumper right then would stay in front of it and sail past.
 */
export const BARRIER_GAP = 4.2;
/** how tall the wall is (m) – for drawing only */
export const BARRIER_HEIGHT = 5;
/**
 * How far past the face of the wall a car may get before it is pushed back (m).
 * The distance a car covers in one frame is added to it – otherwise, with a big speed
 * difference, a car would shoot through the wall between two frames.
 */
export const BARRIER_BITE = 2.5;

export interface BarrierPose {
  /** centre of the wall on the track axis */
  x: number; y: number; z: number;
  /** direction of travel at the wall (the wall normal – points forward) */
  tx: number; tz: number;
  /** sideways direction (along the wall) */
  nx: number; nz: number;
  /** half-width of the wall (m) */
  half: number;
}

/**
 * Where car `c`'s wall stands. The position is computed continuously (not per track sample),
 * otherwise the wall would jump along in two-metre steps behind a moving car.
 */
export function barrierPose(tr: Track, c: { x: number; z: number; ti: number }): BarrierPose {
  // how far the car is ahead of its own sample
  const ahead = (c.x - tr.x[c.ti]) * tr.tx[c.ti] + (c.z - tr.z[c.ti]) * tr.tz[c.ti];
  const f = c.ti + (ahead - BARRIER_GAP) / tr.step;
  const i0 = ((Math.floor(f) % tr.n) + tr.n) % tr.n;
  const i1 = (i0 + 1) % tr.n;
  const t = f - Math.floor(f);
  const mix = (a: Float32Array) => a[i0] + (a[i1] - a[i0]) * t;
  const tx = mix(tr.tx), tz = mix(tr.tz);
  const len = Math.hypot(tx, tz) || 1;
  return {
    x: mix(tr.x), y: mix(tr.y), z: mix(tr.z),
    tx: tx / len, tz: tz / len,
    nx: mix(tr.nx), nz: mix(tr.nz),
    // on the road it reaches to the guardrails, in an open section across the whole corridor
    half: Math.max(tr.wallDist, mix(tr.corridor)) + 1.5,
  };
}
