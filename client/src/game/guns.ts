/**
 * Types for the primary weapons (FIRE 1).
 * The numbers and models for each weapon live in `content/guns.ts` – this is only the "shape" of the data,
 * so weapons can be added without touching the simulation or the menu.
 */

/**
 * `bullet` = fires projectiles,
 * `beam`   = charges while held and then holds a beam,
 * `emp`    = after a tap it charges for a long time and releases a ring wave at full charge,
 * `smoke`  = drops a cloud of flammable smoke behind the car. It does nothing on its own – it waits
 *            for a laser or any blast to set it off, and then it goes up and takes everyone in range.
 */
export type GunKind = 'bullet' | 'beam' | 'emp' | 'smoke';

/** Where the weapon is mounted on the car – it also fires from there. */
export type GunMount = 'hood' | 'side';

/** What the menu model of a weapon is built from (render/gunModel.ts). */
export interface GunShape {
  /** colour of the metal and of the trim (stock, covers) */
  metal: number;
  accent: number;
  /** weapon body: length × height × width */
  body: [number, number, number];
  /** barrel: length and radius */
  barrel: number;
  bore: number;
  /** more barrels = a rotary minigun: gearbox housing, a bundle of barrels in collars,
   *  a grip, a feeder and a support leg – and on the car the bundle spins while firing */
  barrels?: number;
  /** perforated cooling shroud around the barrel */
  jacket?: boolean;
  /** muzzle brake at the end of the barrel */
  brake?: boolean;
  /** ammo box next to the body */
  ammoBox?: boolean;
  /** belt of rounds feeding into the weapon */
  belt?: boolean;
  /** rings around the barrel (energy weapons) */
  rings?: number;
  /** a pair (trio…) of identical cannons side by side – exactly the ones the car carries on its doors */
  pods?: number;
  /** glowing core / barrel in this colour */
  glow?: number;
  /** a funnel with a ring cage and a glowing core (EMP) */
  dish?: boolean;
}

export interface GunStats {
  id: string;
  name: string;
  /** short description for the menu */
  tagline: string;
  kind: GunKind;
  /** where the weapon sits on the car: 'hood' = on the bonnet, 'side' = two of them on the doors */
  mount: GunMount;
  /** fires from both sides at once – two rounds per volley, or two beams */
  twin?: boolean;
  /** colour of the rounds, the beam and the muzzle flash */
  color: number;

  /** delay between shots (s); for a beam, the delay after it burns out */
  cd: number;
  /** damage of one hit – for a beam too, all of it at once on every hit */
  dmg: number;
  /** projectile speed (m/s) – not used for a beam */
  speed: number;
  /** range (m) */
  range: number;
  /** player spread (rad) */
  spread: number;
  /** size of the tracer (1 = machine gun) */
  tracer: number;

  /** the cone in which the weapon looks for a target to lead (rad); 0 = aims straight down the nose */
  cone: number;
  /** how much of the correction towards the target the weapon takes (0 = none, 1 = aims fully) */
  aim: number;
  /** largest aim correction away from the car's heading (rad) */
  aimMax: number;

  /** `beam` only: how long it can be charged (s) */
  chargeMax?: number;
  /** `beam` only: how many seconds of beam one second of charging buys */
  beamPer?: number;
  /** `beam` only: how far from the beam axis a car still takes the hit (m, on top of the car radius) */
  beamR?: number;
  /** `beam` only: how soon the beam can hit the same car again (s) */
  rehit?: number;

  /** `emp` only: how many random arrows a hit car gets */
  jam?: number;
  /** `emp` only: how long one random arrow lasts (s) */
  jamStep?: number;
  /** `emp` only: how long the wave takes to expand to full range (s) */
  waveTime?: number;
  /** `emp` only: chance 0–1 that a hit car blows up outright (instead of taking a normal hit) */
  kill?: number;

  /** `smoke` only: radius of the cloud itself (m) – how big a thing a laser or a blast has to touch */
  smokeR?: number;
  /** `smoke` only: how long a cloud lingers before it drifts apart by itself (s) */
  smokeLife?: number;
  /** `smoke` only: how many clouds of one car may lie on the track at once (the oldest gives way) */
  smokeMax?: number;

  shape: GunShape;
}

/** A beam never burns longer than this (s) – however long it was charged. */
export const BEAM_MAX = 5;

/** The shortest charge that still fires (s) – so the laser cannot be "tapped". */
export const BEAM_MIN_CHARGE = 0.25;

/** How long the beam will burn after charging for `charge` seconds (1 : 1 on PRISM). */
export function beamTime(g: GunStats, charge: number): number {
  return Math.min(BEAM_MAX, charge * (g.beamPer ?? 1));
}
