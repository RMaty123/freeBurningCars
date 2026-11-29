/**
 * Cars – types (handling + body shape) and colours.
 * The list of cars is in content/cars.ts; the body is generated procedurally in render/carModel.ts.
 */

/** Headlight style. */
export type LightStyle = 'slim' | 'round' | 'quad' | 'strip';
/** Paint: stripes over the bonnet and roof, twin stripes, a side flash, nothing. */
export type Livery = 'center' | 'twin' | 'flash' | 'none';
/** Rear wing. */
export type Wing = 0 | 1 | 2 | 3 | 4; // 0 none, 1 lip, 2 GT wing, 3 swan-neck wing, 4 tall straight wing on posts
/** Parts that get the second colour. */
export type AccentPart = 'hood' | 'roof' | 'flares' | 'wing' | 'mirrors' | 'lower' | 'bed' | 'spine';
/** Povrch laku. */
export type Finish = 'gloss' | 'matte' | 'metallic' | 'pearl';

/**
 * Body shape. The model builds itself from these numbers – by extruding the side profile
 * to width and adding details, so changing dimensions and switches is enough to get a very different car.
 */
export interface CarShape {
  /** length, width (m) */
  length: number;
  width: number;
  /** ride height and side height */
  ground: number;
  bodyH: number;
  /** cabin: start/end (0 = tail, 1 = nose) and height */
  cabinFrom: number;
  cabinTo: number;
  cabinH: number;
  /** rake of the windscreen / rear glass (0…1) */
  windshield: number;
  rearGlass: number;
  wheelR: number;
  wheelW: number;
  /** nose: 0 blunt and tall (van) … 1 low wedge (supercar) */
  nose: number;
  /** rear wing */
  spoiler: Wing;
  /** off-road kit: front frame, roll bar behind the cabin, light bar */
  rugged: boolean;

  // ---- optional extras
  /** wheels outside the body (buggy, formula) */
  openWheels?: boolean;
  /** no roof – just a roll bar (hot rod, formula) */
  roofless?: boolean;
  /** open bed at the back (pick-up) */
  bed?: boolean;
  /** spare wheel on the bed / on the tail */
  spare?: boolean;
  /** flared arches 0…1 */
  flares?: number;
  /** side intakes ahead of the rear wheels */
  intakes?: boolean;
  /** 0 nothing, 1 bonnet scoop, 2 supercharger sticking out of the bonnet */
  scoop?: 0 | 1 | 2;
  /** front splitter and rear diffuser with fins */
  splitter?: boolean;
  /** side exhausts behind the front wheels instead of rear ones */
  sideExhaust?: boolean;
  lights?: LightStyle;
  livery?: Livery;
  /** stripe colour (otherwise white / black depending on the paint) */
  liveryColor?: number;
  /** which parts get the second colour */
  accent?: AccentPart[];
  /** second colour (otherwise a darkened main one) */
  accentColor?: number;
  /** povrch laku */
  finish?: Finish;
  /** brake caliper colour (visible between the spokes) */
  caliperColor?: number;
  /** number of wheel spokes and their colour */
  rimSpokes?: number;
  rimColor?: number;
  /** centre cap in the car's colour */
  rimCap?: boolean;
  /** louvres on the engine cover behind the cabin */
  deckVents?: boolean;
  /** a spine (snorkel) on the roof running down onto the engine cover */
  roofScoop?: boolean;
}

export interface CarStats {
  /** permanent key (used for previews and the like) */
  id: string;
  name: string;
  tagline: string;
  /** the colour the car always runs in – the same for players and AI */
  color: number;
  /** top speed m/s */
  top: number;
  /** acceleration m/s² */
  accel: number;
  brake: number;
  /** how fast the car turns at low speed (rad/s) */
  turn: number;
  /** the speed (m/s) at which the car starts to understeer – the lower, the sooner it "fights back" */
  steerRef: number;
  /** lateral grip (higher = slides less) */
  grip: number;
  hp: number;
  mass: number;
  /**
   * How many FIRE 2 weapons this car carries (1 by default). Two of them are paid for with awful
   * handling – the FIRE 2 button on the controller then splits into two halves.
   */
  secSlots?: number;
  shape: CarShape;
}

/** Colours of the player slots in the lobby (before they pick a car). */
export const PLAYER_COLORS = [0xff2d2d, 0x1f8bff, 0xffc61a, 0x2fd35a];

/**
 * Paint palette for repainting a car. The order is deliberately shuffled
 * so that similar shades do not end up next to each other.
 */
export const CAR_COLORS: { name: string; hex: number }[] = [
  { name: 'red', hex: 0xe02d26 },
  { name: 'light blue', hex: 0x4fb6f0 },
  { name: 'yellow', hex: 0xf2b02a },
  { name: 'black', hex: 0x15161b },
  { name: 'mint', hex: 0x3fc08a },
  { name: 'orange', hex: 0xff6a13 },
  { name: 'white', hex: 0xecebe6 },
  { name: 'rally blue', hex: 0x1b5fd0 },
  { name: 'magenta', hex: 0xe0218a },
  { name: 'army green', hex: 0x5f6b3c },
  { name: 'maroon', hex: 0x7e1d22 },
  { name: 'graphite', hex: 0x3a3f47 },
];

export const AI_NAMES = [
  'BLAZE', 'REX', 'NOVA', 'DIESEL', 'VIXEN', 'GHOST',
  'TURBO', 'SMILEY', 'CRUSHER', 'ZIGGY', 'BANDIT', 'SHADOW',
];

/** Rim colours for content/cars.ts. */
export const RIM = { chrome: 0xd4d9e2, dark: 0x26282e, gold: 0xd9a93c, bronze: 0xa6713a, white: 0xeceae4, red: 0xb52a20 };
/** Named paint colours for the second colour and the stripes. */
export const PAINT = {
  carbon: 0x1b1d22, black: 0x101216, white: 0xf2f0ea, silver: 0xb9bec7, gunmetal: 0x4a4f58,
  gold: 0xd9a93c, orange: 0xff7a1a, red: 0xc0392b, blue: 0x1f6fd6, lime: 0x9ad42a, cream: 0xe8dcb5,
  graphite: 0x59626d,
};

export function hexCss(c: number): string {
  return '#' + c.toString(16).padStart(6, '0');
}
