/**
 * Types for the secondary weapons (FIRE 2).
 * The numbers for each weapon live in `content/secondaries.ts` – this is only the "shape" of the data,
 * so weapons can be added without touching the simulation or the menu (same as the primary weapons).
 */

/**
 * `rocket` = a homing rocket straight ahead,
 * `mine`   = a mine dropped behind the car,
 * `ball`   = a volley of balls that scatter and roll behind the car,
 * `hook`   = a grappling rope that latches onto another car and reels yours in to it,
 * `repair` = field repair: patches some bodywork on the spot (same as the health crate),
 * `nitro`  = a can of nitro: kicks the car (same as the nitro crate),
 * `shield` = a force field around the car: swallows every hit for a while,
 * `block`  = an energy wall across the track behind the car: whoever is behind it does not get past,
 * `cloak`  = invisibility: for a few seconds nobody sees the car and nothing can lock onto it,
 * `c4`     = a demolition charge: the first press plants it, the second takes out a quarter of the map;
 *            only one lies armed at a time, the spares wait in the bag.
 *
 * Five of them shoot at nobody – they are used on yourself. In the data, `self` marks them.
 */
export type SecKind = 'rocket' | 'mine' | 'ball' | 'hook' | 'repair' | 'nitro' | 'shield' | 'block' | 'cloak' | 'c4';

export interface SecStats {
  id: SecKind;
  name: string;
  /** short description for the menu */
  tagline: string;
  /** icon colour in the HUD and the preview */
  color: number;

  /** how many rounds a car starts with and respawns with */
  ammo: number;
  /** how many fit in the magazine (the cap for ammo crates) */
  maxAmmo: number;
  /** how many rounds an ammo crate adds */
  pickup: number;
  /** delay between two uses (s) */
  cd: number;
  /** how many rounds come out per use (balls in eights; otherwise 1) */
  count?: number;

  /** damage at the centre of the blast */
  dmg: number;
  /** blast radius (m) */
  radius: number;

  /** used on yourself (repair, nitro) – fires nothing and hits nobody */
  self?: boolean;
  /** `repair`: how much health it patches, as a share of the maximum (0.45 = 45 %) */
  heal?: number;
  /** `nitro`: how many seconds it kicks the car for */
  boost?: number;
  /** `shield`: how many seconds the shield that swallows hits stays lit around the car */
  guard?: number;
  /** `block`: how many seconds the wall that cannot be overtaken stands behind the car */
  wall?: number;
  /** `cloak`: how many seconds the car stays invisible */
  hide?: number;

  /** `mine` and `ball`: how long the round takes to arm and start reacting (s) */
  arm?: number;
  /** `mine` and `ball`: how long it lies on the track before it disappears on its own (s) */
  life?: number;
  /** `mine` and `ball`: how close to the centre of a car it goes off (m) */
  trigger?: number;
  /** `ball` only: how fast the balls scatter (m/s) */
  spread?: number;

  /** `hook` only: how fast the hook flies (m/s) */
  hookSpeed?: number;
  /** `hook` only: how far the hook reaches before it comes back (m) */
  hookRange?: number;
  /** `hook` only: how hard the rope pulls (m/s²) */
  pull?: number;
  /** `hook` only: how long the rope pulls before it lets go (s) */
  hold?: number;
  /**
   * `hook` only: the ROPE BRAKE – how hard the shooter's brake pedal reaches through the rope and
   * slows the hooked car (m/s², with the pedal all the way down). Scaled by the weight of the two
   * cars, so a truck anchoring a hatchback is not the same as a hatchback anchoring a truck.
   */
  ropeBrake?: number;
  /** `hook` only: how close to a car the hook latches on (m) */
  grab?: number;
  /** `hook` only: how wide a cone ahead of the car is searched for a target (rad) */
  cone?: number;
  /** `hook` only: how far the shot may be lined up onto the target prediction (rad) */
  aimMax?: number;
}
