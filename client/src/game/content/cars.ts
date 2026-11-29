/**
 * The list of cars. A new car is another entry in the CAR_TYPES array – it shows up in the car picker
 * on its own (the 3D model, the phone preview and the stat bars are all computed from this data).
 *
 * Handling:
 *   top        top speed (m/s; × 3.6 = km/h)
 *   accel      acceleration (m/s²), brake the brakes
 *   turn       how fast the car turns at low speed (rad/s) – most noticeable in tight corners
 *   steerRef   the speed at which the car starts to understeer. A low value = at high speed
 *              the car "fights back" and runs straight (a truck), a high one = it still turns at 150 (a formula)
 *   grip       lateral grip. Low = the tail steps out and the car drifts beautifully, but spins easily
 *   hp         durability, mass weight (a heavy car throws a light one aside in a crash)
 *   color      the colour the car always runs in – the same for players and AI
 *
 * The body shape is built by render/carModel.ts. Besides the dimensions:
 *   nose 0 = blunt tall nose (van) … 1 = low wedge (supercar)
 *   spoiler 0 none / 1 lip / 2 GT wing / 3 tall swan-neck wing
 *   flares   flared arches, intakes side intakes, scoop a bonnet scoop or supercharger,
 *   splitter front splitter and diffuser, sideExhaust side exhausts, rugged off-road frame and light bar,
 *   bed a pick-up bed, roofless an open cockpit, openWheels wheels outside the body,
 *   lights slim/round/quad/strip, livery center/twin/flash/none, rimSpokes and rimColor the wheels
 *
 * secSlots: 2 = the car carries two FIRE 2 weapons instead of one. It is paid for in handling –
 * these cars are deliberately the worst on the grid.
 */
import { PAINT, RIM, type CarStats } from '../cars';

export const CAR_TYPES: CarStats[] = [
  {
    id: 'viper',
    name: 'VIPER GT',
    tagline: 'A quick sports car. Holds its line, but cannot take much.',
    color: 0xe02d26, // red
    top: 64, accel: 27, brake: 46, turn: 2.55, steerRef: 46, grip: 9.5, hp: 90, mass: 1.0,
    shape: {
      length: 4.5, width: 1.97, ground: 0.19, bodyH: 0.5, cabinFrom: 0.26, cabinTo: 0.6, cabinH: 0.4,
      windshield: 0.75, rearGlass: 0.85, wheelR: 0.36, wheelW: 0.32, nose: 0.85, spoiler: 1, rugged: false,
      flares: 0.22, intakes: true, splitter: true, lights: 'slim', livery: 'center', rimSpokes: 5, rimColor: RIM.chrome,
      accent: ['hood', 'mirrors'], accentColor: PAINT.carbon, finish: 'gloss', caliperColor: PAINT.red,
    },
  },
  {
    id: 'brute',
    name: 'BRUTE V8',
    tagline: 'A muscle car. The tail steps out, but it pulls like a train.',
    color: 0x15161b, // black
    top: 61, accel: 29, brake: 40, turn: 2.35, steerRef: 38, grip: 7.2, hp: 120, mass: 1.35,
    shape: {
      length: 4.9, width: 2.04, ground: 0.24, bodyH: 0.62, cabinFrom: 0.18, cabinTo: 0.56, cabinH: 0.5,
      windshield: 0.55, rearGlass: 0.7, wheelR: 0.39, wheelW: 0.38, nose: 0.45, spoiler: 1, rugged: false,
      flares: 0.3, scoop: 1, lights: 'quad', livery: 'twin', rimSpokes: 5, rimColor: RIM.dark,
      accent: ['hood'], accentColor: PAINT.gunmetal, finish: 'matte', caliperColor: PAINT.red,
    },
  },
  {
    id: 'dune',
    name: 'DUNE RAT',
    tagline: 'A buggy. Turns on the spot, falls behind on the straight.',
    color: 0xf2b02a, // sand yellow
    top: 55, accel: 31, brake: 45, turn: 3.3, steerRef: 56, grip: 11.5, hp: 80, mass: 0.8,
    shape: {
      length: 3.8, width: 1.92, ground: 0.38, bodyH: 0.44, cabinFrom: 0.3, cabinTo: 0.66, cabinH: 0.5,
      windshield: 0.4, rearGlass: 0.2, wheelR: 0.46, wheelW: 0.38, nose: 0.4, spoiler: 0, rugged: true,
      openWheels: true, roofless: true, lights: 'round', livery: 'none', rimSpokes: 6, rimColor: RIM.white,
      accent: ['flares', 'lower'], accentColor: PAINT.carbon, finish: 'matte', caliperColor: PAINT.orange,
    },
  },
  {
    id: 'titan',
    name: 'TITAN',
    tagline: 'An armoured pick-up. Throws everyone aside, wooden in the corners.',
    color: 0x5f6b3c, // army green
    top: 53, accel: 22, brake: 40, turn: 2.15, steerRef: 33, grip: 8.0, hp: 170, mass: 1.95,
    shape: {
      length: 5.2, width: 2.14, ground: 0.42, bodyH: 0.7, cabinFrom: 0.42, cabinTo: 0.74, cabinH: 0.6,
      windshield: 0.3, rearGlass: 0.15, wheelR: 0.48, wheelW: 0.44, nose: 0.2, spoiler: 0, rugged: true,
      bed: true, spare: true, flares: 0.3, lights: 'round', livery: 'none', rimSpokes: 6, rimColor: RIM.dark,
      accent: ['lower', 'flares', 'bed'], accentColor: PAINT.gunmetal, finish: 'matte', caliperColor: PAINT.gunmetal,
    },
  },
  {
    id: 'needle',
    name: 'NEEDLE',
    tagline: 'A formula car. The most precise on track, but made of paper.',
    color: 0xff6a13, // racing orange
    top: 68, accel: 33, brake: 52, turn: 2.95, steerRef: 62, grip: 13, hp: 70, mass: 0.72,
    shape: {
      length: 4.7, width: 1.85, ground: 0.12, bodyH: 0.36, cabinFrom: 0.34, cabinTo: 0.58, cabinH: 0.34,
      windshield: 0.5, rearGlass: 0.1, wheelR: 0.34, wheelW: 0.36, nose: 1, spoiler: 3, rugged: false,
      openWheels: true, roofless: true, splitter: true, lights: 'strip', livery: 'center', rimSpokes: 10, rimColor: RIM.chrome,
      accent: ['wing', 'lower'], accentColor: PAINT.white, finish: 'gloss', caliperColor: PAINT.gold,
    },
  },
  {
    id: 'hauler',
    name: 'HAULER',
    tagline: 'A truck. Shoves everything out of the way, turns like a ship.',
    color: 0xecebe6, // white
    top: 50, accel: 20, brake: 36, turn: 1.95, steerRef: 29, grip: 6.2, hp: 200, mass: 2.4,
    shape: {
      length: 5.3, width: 2.22, ground: 0.34, bodyH: 1.12, cabinFrom: 0.62, cabinTo: 0.95, cabinH: 0.3,
      windshield: 0.25, rearGlass: 0.05, wheelR: 0.48, wheelW: 0.42, nose: 0.05, spoiler: 0, rugged: false,
      lights: 'quad', livery: 'twin', rimSpokes: 6, rimColor: RIM.dark,
      accent: ['lower', 'mirrors'], accentColor: PAINT.carbon, finish: 'gloss', caliperColor: PAINT.carbon,
    },
  },
  {
    id: 'pixie',
    name: 'PIXIE',
    tagline: 'A city runabout. Nimble and light, but slow.',
    color: 0x3fc08a, // mint
    top: 54, accel: 26, brake: 44, turn: 3.05, steerRef: 50, grip: 10.5, hp: 85, mass: 0.85,
    shape: {
      length: 3.6, width: 1.8, ground: 0.22, bodyH: 0.56, cabinFrom: 0.22, cabinTo: 0.7, cabinH: 0.52,
      windshield: 0.4, rearGlass: 0.25, wheelR: 0.32, wheelW: 0.28, nose: 0.3, spoiler: 0, rugged: false,
      lights: 'round', livery: 'flash', rimSpokes: 5, rimColor: RIM.white,
      accent: ['roof', 'mirrors'], accentColor: PAINT.white, finish: 'gloss', caliperColor: PAINT.blue,
    },
  },
  {
    id: 'roadking',
    name: 'ROADKING',
    tagline: 'A supercharged hot rod. Power and smoke, grip nowhere to be found.',
    color: 0x7e1d22, // maroon
    top: 62, accel: 32, brake: 38, turn: 2.15, steerRef: 35, grip: 6.3, hp: 100, mass: 1.2,
    shape: {
      length: 4.4, width: 2.0, ground: 0.26, bodyH: 0.58, cabinFrom: 0.24, cabinTo: 0.54, cabinH: 0.46,
      windshield: 0.3, rearGlass: 0.2, wheelR: 0.42, wheelW: 0.42, nose: 0.55, spoiler: 0, rugged: false,
      roofless: true, scoop: 2, sideExhaust: true, flares: 0.35, lights: 'round', livery: 'flash',
      rimSpokes: 5, rimColor: RIM.chrome,
      accent: ['flares', 'lower'], accentColor: PAINT.black, finish: 'metallic', caliperColor: PAINT.red,
    },
  },
  {
    id: 'trail',
    name: 'TRAILBLAZER',
    tagline: 'A rally four-wheel-drive. A bit of everything, bad at nothing.',
    color: 0x1b5fd0, // rally blue
    top: 57, accel: 25, brake: 43, turn: 2.6, steerRef: 44, grip: 10, hp: 130, mass: 1.5,
    shape: {
      length: 4.6, width: 2.02, ground: 0.36, bodyH: 0.7, cabinFrom: 0.26, cabinTo: 0.72, cabinH: 0.58,
      windshield: 0.42, rearGlass: 0.3, wheelR: 0.44, wheelW: 0.38, nose: 0.3, spoiler: 1, rugged: true,
      spare: true, flares: 0.35, lights: 'quad', livery: 'twin', rimSpokes: 5, rimColor: RIM.gold,
      accent: ['roof', 'flares'], accentColor: PAINT.white, finish: 'gloss', caliperColor: PAINT.gold,
    },
  },
  {
    id: 'specter',
    name: 'SPECTER',
    tagline: 'A night coupé. High speed and calm through fast corners.',
    color: 0x3a3f47, // graphite
    top: 66, accel: 28, brake: 48, turn: 2.45, steerRef: 52, grip: 10.8, hp: 95, mass: 1.05,
    shape: {
      length: 4.8, width: 2.0, ground: 0.17, bodyH: 0.48, cabinFrom: 0.3, cabinTo: 0.62, cabinH: 0.38,
      windshield: 0.8, rearGlass: 1, wheelR: 0.37, wheelW: 0.34, nose: 0.95, spoiler: 1, rugged: false,
      flares: 0.2, intakes: true, splitter: true, lights: 'strip', livery: 'none', rimSpokes: 6, rimColor: RIM.dark,
      accent: ['roof', 'hood'], accentColor: PAINT.silver, finish: 'pearl', caliperColor: PAINT.orange,
    },
  },
  {
    id: 'katana',
    name: 'KATANA',
    tagline: 'A tuned coupé with a huge wing. Turns sharply, drifts on command.',
    color: 0xe0218a, // magenta
    top: 63, accel: 30, brake: 47, turn: 2.7, steerRef: 50, grip: 11, hp: 95, mass: 1.0,
    shape: {
      length: 4.6, width: 2.0, ground: 0.18, bodyH: 0.5, cabinFrom: 0.28, cabinTo: 0.62, cabinH: 0.42,
      windshield: 0.7, rearGlass: 0.6, wheelR: 0.36, wheelW: 0.36, nose: 0.7, spoiler: 2, rugged: false,
      flares: 0.4, intakes: true, splitter: true, scoop: 1, lights: 'slim', livery: 'flash',
      rimSpokes: 10, rimColor: RIM.bronze,
      accent: ['hood', 'wing'], accentColor: PAINT.carbon, finish: 'gloss', caliperColor: PAINT.lime,
    },
  },
  {
    id: 'hyperion',
    name: 'HYPERION',
    tagline: 'A hypercar. The highest top speed and near the top in everything else.',
    color: 0x22abe6, // light blue
    top: 72, accel: 34, brake: 50, turn: 2.8, steerRef: 58, grip: 12.2, hp: 100, mass: 1.0,
    shape: {
      length: 4.86, width: 2.12, ground: 0.13, bodyH: 0.46, cabinFrom: 0.33, cabinTo: 0.545, cabinH: 0.3,
      windshield: 0.95, rearGlass: 0.5, wheelR: 0.38, wheelW: 0.4, nose: 1, spoiler: 4, rugged: false,
      flares: 0.3, intakes: true, splitter: true, lights: 'slim', livery: 'none',
      rimSpokes: 16, rimColor: RIM.gold, rimCap: true, deckVents: true, roofScoop: true,
      accent: ['spine', 'roof'], accentColor: PAINT.graphite, finish: 'pearl', caliperColor: PAINT.gold,
    },
  },
  // ---- junk with two FIRE 2 slots -------------------------------------------------
  // Three cars that drive terribly but carry two FIRE 2 weapons at once.
  // On handling they are below the whole rest of the field: slow, lazy and soft.
  {
    id: 'rustbox',
    name: 'RUST BOX',
    tagline: 'A rusty van full of crates. Drives like a sack, but carries two FIRE 2 weapons.',
    color: 0x7a6a4e, // rusty khaki
    top: 48, accel: 19, brake: 33, turn: 2.1, steerRef: 32, grip: 6.6, hp: 74, mass: 1.25,
    secSlots: 2,
    shape: {
      length: 4.7, width: 2.0, ground: 0.3, bodyH: 0.78, cabinFrom: 0.42, cabinTo: 0.92, cabinH: 0.66,
      windshield: 0.3, rearGlass: 0.1, wheelR: 0.36, wheelW: 0.3, nose: 0.08, spoiler: 0, rugged: false,
      spare: true, lights: 'round', livery: 'none', rimSpokes: 6, rimColor: RIM.dark,
      accent: ['lower', 'roof'], accentColor: PAINT.graphite, finish: 'matte', caliperColor: PAINT.gunmetal,
    },
  },
  {
    id: 'bubble',
    name: 'BUBBLE',
    tagline: 'A microcar with two weapon mounts. Fits anywhere, gets nowhere.',
    color: 0xe8dcb5, // cream
    top: 45, accel: 21, brake: 36, turn: 2.6, steerRef: 34, grip: 7.4, hp: 62, mass: 0.7,
    secSlots: 2,
    shape: {
      length: 3.1, width: 1.68, ground: 0.26, bodyH: 0.56, cabinFrom: 0.3, cabinTo: 0.86, cabinH: 0.62,
      windshield: 0.45, rearGlass: 0.35, wheelR: 0.3, wheelW: 0.24, nose: 0.2, spoiler: 0, rugged: false,
      lights: 'round', livery: 'center', liveryColor: PAINT.red, rimSpokes: 4, rimColor: RIM.white,
      accent: ['roof'], accentColor: PAINT.red, finish: 'gloss', caliperColor: PAINT.silver,
    },
  },
  {
    id: 'scrapper',
    name: 'SCRAPPER',
    tagline: 'A pickup from the scrapyard. Two weapon racks on the bed and rust everywhere else.',
    color: 0x5f6b3c, // army green
    top: 50, accel: 20, brake: 34, turn: 2.25, steerRef: 33, grip: 6.2, hp: 70, mass: 1.15,
    secSlots: 2,
    shape: {
      length: 5.0, width: 2.02, ground: 0.4, bodyH: 0.6, cabinFrom: 0.42, cabinTo: 0.78, cabinH: 0.56,
      windshield: 0.35, rearGlass: 0.3, wheelR: 0.44, wheelW: 0.36, nose: 0.15, spoiler: 0, rugged: true,
      bed: true, spare: true, flares: 0.18, lights: 'quad', livery: 'none',
      rimSpokes: 6, rimColor: RIM.bronze,
      accent: ['bed', 'flares'], accentColor: PAINT.carbon, finish: 'matte', caliperColor: PAINT.orange,
    },
  },
];

/**
 * A car's colour is fixed by its type – even if two players pick the same car,
 * both run in its colour. Players tell each other apart by the name tag and the HUD colour.
 */
export function carColor(typeIdx: number): number {
  return CAR_TYPES[typeIdx].color;
}

/** Car rating 1–10 for the stat bars in the car picker. */
export interface CarRatings { speed: number; accel: number; handling: number; armor: number }

/**
 * One number for "HANDLING": it combines turn rate, resistance to understeer
 * and grip – so the bar matches how the car actually behaves in a corner.
 */
function cornering(c: CarStats): number {
  return c.turn * 0.55 + c.steerRef * 0.022 + c.grip * 0.055;
}

/** Compares a car with the others in the list: the weakest gets 3, the best 10. */
export function carRatings(car: CarStats): CarRatings {
  const rate = (get: (c: CarStats) => number) => {
    const all = CAR_TYPES.map(get);
    const lo = Math.min(...all), hi = Math.max(...all);
    return hi > lo ? Math.round(3 + (7 * (get(car) - lo)) / (hi - lo)) : 7;
  };
  return { speed: rate((c) => c.top), accel: rate((c) => c.accel), handling: rate(cornering), armor: rate((c) => c.hp) };
}

/** How many FIRE 2 weapons a car carries (1, or 2 for the junk). */
export function secSlots(typeIdx: number): number {
  return CAR_TYPES[typeIdx]?.secSlots ?? 1;
}
