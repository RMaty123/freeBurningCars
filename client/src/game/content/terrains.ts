/**
 * Track terrains – the landscape as pure maths (no THREE), so that both the simulation
 * and the renderer can compute from it. The key matches `TrackDef.terrain`.
 *
 * Every terrain says four things:
 *   natural()   how high the landscape is where no road runs through it
 *   surface()   what surface is where (sand, lava, water…) – the physics follows from it
 *   color()     the mesh colour per vertex
 *   obstacles() solid obstacles you can crash into (generated deterministically,
 *               so the physics and the models see exactly the same rocks)
 */
import type { Obstacle, SurfaceId, TerrainDef } from '../terrain';
import { OBSTACLES } from '../terrain';
import type { Track } from '../track';

// ---------------------------------------------------------------- the volcanic island
/** centre of the island */
export const ICX = 60, ICZ = 0;
/** centre of the volcano */
export const VCX = 525, VCZ = -20;
/** the caldera floor and the surface of the lava lake */
export const CRATER = 56, LAVA = 58.6;
/** sea level */
export const SEA = 0;
/** the surf line on the western beach (the track axis is at x = -378) */
export const WEST = -409;
/** the glowing gorge across the descent that the track flies over (its floor is full of lava) */
export const CHANNEL = { z: 307, half: 12, x0: 282, x1: 502 };
/** the edges of the gorge (z) and the height of its flat floor */
const GORGE = { a: 296, b: 334, near: 1, far: 16, floor: 22 };

const smoothstep = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const hash = (x: number, z: number) => {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return v - Math.floor(v);
};
/** smooth noise 0…1 with a given cell size */
export function noise(x: number, z: number, cell: number): number {
  const gx = Math.floor(x / cell), gz = Math.floor(z / cell);
  const fx = x / cell - gx, fz = z / cell - gz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash(gx, gz), b = hash(gx + 1, gz), c = hash(gx, gz + 1), d = hash(gx + 1, gz + 1);
  return (a + (b - a) * sx) * (1 - sz) + (c + (d - c) * sx) * sz;
}
const hill = (x: number, z: number, px: number, pz: number, r: number, hgt: number) =>
  hgt * smoothstep((r - Math.hypot(x - px, z - pz)) / r);

/**
 * Outline of the island: a rounded rectangle around the whole track, so that no road runs over water.
 * Returns the distance from the shore – positive on land, negative at sea (m).
 * To the east the island stretches out to make room for the volcano.
 */
export function inland(x: number, z: number): number {
  const W = -520, E = 800, N = -610, S = 540, R = 210;
  const cx = (W + E) / 2, cz = (N + S) / 2;
  const hx = (E - W) / 2 - R, hz = (S - N) / 2 - R;
  const qx = Math.abs(x - cx) - hx, qz = Math.abs(z - cz) - hz;
  const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - R;
  return -d + 46 * noise(x, z, 430) - 23;         // the coast undulates so it is not a rectangle
}

/**
 * Profile of the western beach: a flat strip of sand emerges from the sea and the dunes rise behind it.
 * This is the part of the track with no asphalt – so the width of the beach has to be right to the metre.
 * The track axis is at x = -378: it is 26 m left to the surf, 44 m right to the dunes.
 */
function beachShelf(x: number, z: number): number {
  return -5 + 6.6 * smoothstep((x + 430) / 40) + 9 * smoothstep((x + 334) / 54) + 1.1 * noise(x, z, 23);
}

/**
 * The lava flow: it runs down the eastern flank from the crater to the sea. Thanks to it the descent
 * over cooled lava sits on a real slope and not on an embankment.
 *
 * The profile is deliberately given as a list of points, not as a sum of functions – on a descent taken
 * at 180 km/h you have to see to the metre where a terrace is, where a steep pitch is and where the lip
 * above the gorge is. No section may be steeper than 23 %, otherwise on the terrain grid the car
 * builds up a speed it can no longer control and instead of a jump it buries itself in a wall.
 */
/**
 * How strongly a spot belongs to the lava flow (0 = jungle, 1 = black cooled lava).
 * The same mask drives the height, the colour and the scattering of the cracks – so the field has a clear shape.
 */
export function lavaField(x: number, z: number): number {
  return smoothstep((150 - Math.abs(x - 392)) / 80)
    * smoothstep((z - 120) / 70) * smoothstep((520 - z) / 70);
}

/** The axis of the flow: [z, height]. Between points it runs straight, the kinks are rounded afterwards. */
const FLOW: [number, number][] = [
  [100, 76], [130, 72], [175, 64.5], [215, 57.5], [238, 55.5], [262, 50],
  // the run-up to the jump: two gentle terraces, so the car flies forward and not nose-down
  [286, 48.3], [296, 47.8],
  // an imaginary line joins the two lips across the gorge – the track guide line lies on it too
  [334, 40], [375, 33], [405, 27], [440, 22], [520, 15],
];

function flowLine(z: number): number {
  if (z <= FLOW[0][0]) return FLOW[0][1];
  for (let i = 1; i < FLOW.length; i++) {
    const [z1, h1] = FLOW[i];
    if (z <= z1) {
      const [z0, h0] = FLOW[i - 1];
      return h0 + (h1 - h0) * ((z - z0) / (z1 - z0));
    }
  }
  return FLOW[FLOW.length - 1][1];
}

/** The kinks between terraces are rounded – on a sharp kink the car would hop into the air. */
function flowBase(z: number): number {
  return (flowLine(z - 7) + 2 * flowLine(z) + flowLine(z + 7)) / 4;
}

/**
 * How deep the gorge cuts in at a given z (0 = outside, 1 = the flat floor).
 * The near wall is vertical – that is the lip you fly off. The far one rises
 * more gently, so the landing on the other side is not into a wall.
 */
function gorgeCut(z: number): number {
  if (z <= GORGE.a || z >= GORGE.b) return 0;
  return Math.min(1, Math.min((z - GORGE.a) / GORGE.near, (GORGE.b - z) / GORGE.far));
}

/**
 * Height of the lava flow. `smooth` returns the profile without the gorge – the track guide line is laid
 * along it, so the road bridges the gorge instead of trying to climb down into it.
 */
function lavaFlow(x: number, z: number, smooth = false): number {
  const base = flowBase(z);
  // the noise is switched off around the jump, so the lip and the landing area are clean
  const rough = smoothstep((Math.abs(z - 315) - 24) / 28);
  const h = base + 1.4 * rough * (noise(x, z, 38) - 0.5) * 2;
  if (smooth) return h;
  const k = gorgeCut(z);
  return k > 0 ? h * (1 - k) + GORGE.floor * k : h;
}

export function islandHeight(x: number, z: number, smooth = false): number {
  const s = inland(x, z);
  // near the shore the floor rises to zero exactly where inland() says the coast is
  const base = s >= 0 ? 2.6 * smoothstep(s / 34) : -26 * smoothstep(-s / 150);
  const land = smoothstep(s / 45);
  // the volcano: a cone with a caldera on top (the rim is exactly where the track runs)
  // the volcano: a long apron stretches west from the summit, a shorter one southwest (where the harbour lowland is)
  const rv = Math.hypot(x - VCX, z - VCZ);
  const av = Math.atan2(z - VCZ, x - VCX);
  const reach = 800 + 170 * Math.cos(av + 0.9);
  let cone = 84 * smoothstep((reach - rv) / (reach - 150));
  cone -= 30 * smoothstep((182 - rv) / 56);        // the steep inner wall of the caldera
  const hills =
    hill(x, z, -60, -330, 270, 32) + hill(x, z, 150, -110, 300, 26) +
    hill(x, z, -190, 150, 250, 30) + hill(x, z, -60, 330, 190, 20) +
    hill(x, z, 60, -470, 180, 14);
  // the harbour bay: water bites into the land by the pier so that ships can moor there
  const bay = -30 * smoothstep((130 - Math.hypot(x - 110, z - 545)) / 110);
  const valley = -20 * smoothstep((110 - Math.abs((x - 20) * 0.82 + (z + 40) * 0.57)) / 110)
    * smoothstep((330 - Math.hypot(x - 20, z + 40)) / 280);
  // on the volcano the noise is almost switched off – otherwise a ridge would grow around the crater and block the view down
  const rough = 0.18 + 0.82 * smoothstep((rv - 240) / 160);
  const bumps = rough * (7 * noise(x, z, 130) + 3.4 * noise(x + 400, z - 200, 48) + 1.2 * noise(x, z, 17));
  let h = base + land * (cone + hills + valley + bumps) + bay;
  // the caldera floor is flat, so the noise does not fight the lava surface there
  if (rv < 178) {
    const k = smoothstep((178 - rv) / 26);
    h = h * (1 - k) + (CRATER + 1.2 * noise(x, z, 24)) * k;
  }
  if (s > 70 && bay > -1) h = Math.max(h, 3.5);    // the interior must not drop below the surface
  // the western beach: a flat strip of sand between the surf and the dunes
  const bk = smoothstep((430 - Math.abs(z)) / 70) * smoothstep((-250 - x) / 90);
  if (bk > 0) h = h * (1 - bk) + beachShelf(x, z) * bk;
  // the eastern flank: the lava flow from the crater to the sea
  const fk = lavaField(x, z);
  if (fk > 0) h = h * (1 - fk) + lavaFlow(x, z, smooth) * fk;
  return h;
}

/** How deep a point is in the glowing channel under the jump (0 = outside, 1 = in the middle). */
export function inChannel(x: number, z: number): number {
  const c = CHANNEL;
  if (x < c.x0 || x > c.x1) return 0;
  // the gorge only exists where the lava field is – it fades out at the sides along with it
  if (lavaField(x, z) < 0.5) return 0;
  return Math.max(0, 1 - Math.abs(z - c.z) / c.half);
}

/** The lava surface in the gorge (the floor + a couple of metres). */
export function channelLava(_x: number): number {
  return GORGE.floor + 2.2;
}

function islandSurface(x: number, z: number, y: number): SurfaceId {
  if (y < SEA - 1.1) return 'water';        // deep water – the car drowns there
  const rv = Math.hypot(x - VCX, z - VCZ);
  if (rv < 104 && y < LAVA + 6) return 'lava';          // the lake in the caldera
  // the channel under the jump – but only near the floor, the gorge walls can still be driven on
  if (inChannel(x, z) > 0 && y < channelLava(x) + 5) return 'lava';
  if (y < 0.9) return 'wet';                            // the surf and wet sand
  if (rv < 400 && y > 12) return 'rock';                // cooled lava on the volcano
  // the lava field is black basalt underfoot too – and it reaches further than the cone of the volcano itself
  if (y > 4.2 && lavaField(x, z) > 0.35) return 'rock';
  if (y < 4.2) return 'sand';
  return 'grass';
}

type RGB = [number, number, number];
const mix = (out: RGB, c: RGB, t: number) => {
  out[0] += (c[0] - out[0]) * t; out[1] += (c[1] - out[1]) * t; out[2] += (c[2] - out[2]) * t;
};
const set = (out: RGB, c: RGB) => { out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; };
const SAND: RGB = [0.66, 0.58, 0.42], WETSAND: RGB = [0.46, 0.44, 0.38];
const JUNGLE: RGB = [0.247, 0.478, 0.2], JUNGLE_HI: RGB = [0.373, 0.604, 0.235];
const ROCKC: RGB = [0.33, 0.29, 0.26], BASALT: RGB = [0.024, 0.022, 0.021], SCORCH: RGB = [0.072, 0.038, 0.028];
const SEABED: RGB = [0.247, 0.49, 0.573], ASH: RGB = [0.028, 0.022, 0.019];

function islandColor(x: number, y: number, z: number, slope: number, out: RGB) {
  const n = noise(x, z, 26);
  const rv = Math.hypot(x - VCX, z - VCZ);
  if (y < -1.2) { set(out, SEABED); mix(out, SAND, smoothstep((y + 14) / 13)); }
  else if (y < 3.8) {
    // the strip of wet sand by the water is visible too – that is exactly where you go fastest
    set(out, SAND); mix(out, WETSAND, 1 - smoothstep((y - 0.1) / 1.7));
    mix(out, JUNGLE, smoothstep((y - 2.2) / 2.4) * 0.5);
  } else if (rv < 400) {
    set(out, BASALT); mix(out, SCORCH, smoothstep((rv - 150) / 230) * (0.35 + n * 0.65));
    if (rv < 190) mix(out, ASH, 0.6 - n * 0.3);
    if (rv > 330) mix(out, JUNGLE, smoothstep((rv - 330) / 70) * 0.6);
  } else if (slope > 0.5) { set(out, ROCKC); mix(out, BASALT, n * 0.5); }
  else { set(out, JUNGLE); mix(out, JUNGLE_HI, n); }
  // the lava flow down the eastern flank is black all the way to the sea
  const fk = lavaField(x, z);
  if (fk > 0 && y > 1.5) mix(out, BASALT, fk * 0.97);
  const k = 0.88 + n * 0.24;
  out[0] *= k; out[1] *= k; out[2] *= k;
}

/**
 * Solid obstacles. They are scattered only around the open sections – the car never reaches anywhere else and a rock
 * in the middle of the jungle would never be hit anyway. The physics and the models read this one list.
 */
function islandObstacles(tr: Track, rnd: () => number, hAt: (x: number, z: number) => number): Obstacle[] {
  const out: Obstacle[] = [];
  const add = (x: number, z: number, kind: Obstacle['kind'], scale: number) => {
    out.push({ x, z, kind, r: OBSTACLES[kind].r * scale, rot: rnd() * Math.PI * 2, scale, y: hAt(x, z) });
  };
  for (let i = 0; i < tr.n; i++) {
    // only in the fully open part – in the run-in the corridor is still narrow and a rock would stand in the way
    if (tr.wild[i] < 0.8) continue;
    if (i % 3) continue;
    const half = tr.corridor[i];
    /** the inner half of the corridor stays clear, so it can be driven blind */
    const clear = Math.max(8, half * 0.5);
    for (let k = 0; k < 3; k++) {
      if (rnd() > 0.34) continue;
      const lat = (rnd() * 2 - 1) * half;
      if (Math.abs(lat) < clear) continue;
      const x = tr.x[i] + tr.nx[i] * lat, z = tr.z[i] + tr.nz[i] * lat;
      // the run-up to the jump, the lip and the landing area stay clear – a boulder on the lip
      // of the gorge is just spite, not a challenge
      if (z > 276 && z < 348 && x > CHANNEL.x0 && x < CHANNEL.x1) continue;
      const y = hAt(x, z);
      if (y < 0.6) continue;                                 // not at sea
      const s = islandSurface(x, z, y);
      if (s === 'lava' || s === 'water') continue;
      // on the lava field there are only rocks, on the beach barrels and bushes join them
      if (s === 'rock') add(x, z, 'rock', 0.6 + rnd() * 0.7);
      else if (y > 3.6) add(x, z, rnd() < 0.5 ? 'bush' : 'rock', 0.7 + rnd() * 0.7);
      else add(x, z, rnd() < 0.5 ? 'rock' : rnd() < 0.55 ? 'barrel' : rnd() < 0.5 ? 'bush' : 'crate', 0.6 + rnd() * 0.7);
    }
  }
  return out;
}

export const ISLAND: TerrainDef = {
  natural: islandHeight,
  surface: islandSurface,
  color: islandColor,
  size: 2700, seg: 270, cx: 90, cz: 20,
  flat: 4, blend: 32, bridge: false,
  obstacles: islandObstacles,
};

export const TERRAINS: Record<string, TerrainDef> = { island: ISLAND };
