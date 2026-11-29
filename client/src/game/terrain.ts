/**
 * The terrain under the track – shared maths for the simulation and for the renderer.
 *
 * The terrain used to be scenery only: the car drove along a strip of road and the hills around were a picture.
 * This module makes it part of the game. It knows the height at every point, knows what surface is where
 * (asphalt, sand, wet sand, cooled lava, grass, water, lava) and keeps the list of solid
 * obstacles. The simulation takes its physics from it, the renderer builds its mesh from it – so both
 * work with exactly the same landscape and nothing floats or sinks into the ground.
 *
 * The height comes from `natural(x, z)` – the landscape as if no road went through. Around the
 * roadway the terrain is levelled to its height so the road does not float. In open sections
 * (TrackDef.wild) a far wider strip is levelled: there you do not drive on a road but on a beach
 * or on a lava field and the car picks its own line.
 *
 * Mind the order: the heights are precomputed into a grid with the same step as the rendered
 * mesh. If the physics computed the height analytically and the graphics by triangles, the car would
 * drive half a metre above the ground on slopes, or inside it.
 */
import type { Track } from './track';

export type SurfaceId = 'road' | 'sand' | 'wet' | 'rock' | 'grass' | 'water' | 'lava';

export interface SurfaceDef {
  id: SurfaceId;
  /** the name for the HUD */
  name: string;
  /** multipliers relative to asphalt */
  grip: number; top: number; accel: number; brake: number;
  /** extra rolling resistance (m/s²) */
  roll: number;
  /** how much it shakes (m) – only the feel of the drive and the camera, it has no say in the physics */
  bump: number;
  /** how many particles per second at full speed (0 = none) */
  dust: number;
  /** particle colour */
  dustColor: number;
  /** the car dies here: 'drown' in the sea, 'burn' in lava */
  fatal?: 'drown' | 'burn';
}

/**
 * The numbers are tuned so that leaving the road only pays off sometimes. Sand is a third
 * slower, but a shortcut across the beach tends to be shorter – the difference is a few tenths and what decides it
 * is whether you find the line between the rocks.
 */
export const SURFACES: Record<SurfaceId, SurfaceDef> = {
  road:  { id: 'road',  name: 'asphalt',      grip: 1,    top: 1,    accel: 1,    brake: 1,    roll: 0,   bump: 0,    dust: 0,  dustColor: 0x9a8f80 },
  sand:  { id: 'sand',  name: 'sand',         grip: 0.62, top: 0.74, accel: 0.68, brake: 0.86, roll: 3.4, bump: 0.10, dust: 17, dustColor: 0xd6bf8a },
  wet:   { id: 'wet',   name: 'wet sand',     grip: 0.88, top: 0.82, accel: 0.84, brake: 1.02, roll: 2.3, bump: 0.05, dust: 13, dustColor: 0xbfe2e6 },
  rock:  { id: 'rock',  name: 'cooled lava',  grip: 0.82, top: 0.9,  accel: 0.9,  brake: 0.94, roll: 1.3, bump: 0.26, dust: 9,  dustColor: 0x4a423b },
  grass: { id: 'grass', name: 'grass',        grip: 0.56, top: 0.64, accel: 0.6,  brake: 0.82, roll: 4.2, bump: 0.14, dust: 11, dustColor: 0x6f7a4a },
  water: { id: 'water', name: 'water',        grip: 0.5,  top: 0.26, accel: 0.3,  brake: 1.2,  roll: 9,   bump: 0.06, dust: 18, dustColor: 0xcdeef2, fatal: 'drown' },
  lava:  { id: 'lava',  name: 'lava',         grip: 0.7,  top: 0.55, accel: 0.5,  brake: 1,    roll: 5,   bump: 0.3,  dust: 12, dustColor: 0xff7a30, fatal: 'burn' },
};

export type ObstacleKind = 'rock' | 'palm' | 'bush' | 'crate' | 'barrel' | 'wreck';

export interface ObstacleDef {
  /** collision radius (m) */
  r: number;
  /** how solid it is: 1 = a boulder (the car bounces off), 0.2 = a bush (it only slows you) */
  hard: number;
  /** how much health it takes on a full-speed impact */
  damage: number;
}

export const OBSTACLES: Record<ObstacleKind, ObstacleDef> = {
  rock:   { r: 2.6, hard: 1,    damage: 10 },
  palm:   { r: 0.9, hard: 0.85, damage: 7 },
  bush:   { r: 2.2, hard: 0.18, damage: 0 },
  crate:  { r: 2.4, hard: 0.7,  damage: 5 },
  barrel: { r: 1.1, hard: 0.3,  damage: 2 },
  wreck:  { r: 5,   hard: 1,    damage: 12 },
};

export interface Obstacle {
  x: number; z: number;
  kind: ObstacleKind;
  /** radius (from OBSTACLES, but it can be enlarged for big pieces) */
  r: number;
  /** for the model only: random rotation and size */
  rot: number; scale: number;
  /** terrain height under the obstacle (m) */
  y: number;
}

export interface TerrainDef {
  /** the height of the landscape as if no road went through */
  natural: (x: number, z: number) => number;
  /** the surface at a given spot off the roadway (y is the terrain height) */
  surface: (x: number, z: number, y: number) => SurfaceId;
  /** mesh vertex colour – out is [r, g, b] in 0…1 (no THREE, this runs in tests too) */
  color: (x: number, y: number, z: number, slope: number, out: [number, number, number]) => void;
  /** where not to level the terrain to the roadway (tunnels) */
  keep?: (x: number, z: number) => boolean;
  /** where to leave triangles out of the mesh */
  hole?: (x: number, z: number) => boolean;
  size: number; seg: number; cx: number; cz: number;
  /** the levelled strip beyond the verge and how long the terrain then takes to return (m) */
  flat: number; blend: number;
  /**
   * Leave the road hanging above the terrain when it is much higher (a bridge, a viaduct). True by default.
   * Tracks where the road follows the landscape everywhere switch it off – otherwise the roadway lifts off the ground
   * and you drive along an invisible bridge.
   */
  bridge?: boolean;
  /** solid obstacles; generated once and identically for the physics and for the models */
  obstacles?: (tr: Track, rnd: () => number, hAt: (x: number, z: number) => number) => Obstacle[];
}

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** A small deterministic generator – the same numbers in the simulation and in the graphics. */
export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const OBST_CELL = 24;

export class TerrainField {
  readonly def: TerrainDef;
  readonly track: Track;
  /** grid step (m) */
  readonly step: number;
  /** bottom-left corner of the grid */
  readonly x0: number; readonly z0: number;
  readonly seg: number;
  /** precomputed node heights ((seg+1)²) */
  readonly grid: Float32Array;
  obstacles: Obstacle[] = [];
  private obstBuckets = new Map<number, Obstacle[]>();

  constructor(tr: Track, def: TerrainDef) {
    this.track = tr;
    this.def = def;
    this.seg = def.seg;
    this.step = def.size / def.seg;
    this.x0 = def.cx - def.size / 2;
    this.z0 = def.cz - def.size / 2;

    // track samples into a grid, so the nearest piece of road is found quickly
    const CELL = 48;
    const buckets = new Map<number, number[]>();
    const key = (gx: number, gz: number) => gx * 8192 + gz;
    for (let i = 0; i < tr.n; i++) {
      const k = key(Math.floor(tr.x[i] / CELL), Math.floor(tr.z[i] / CELL));
      const list = buckets.get(k);
      if (list) list.push(i); else buckets.set(k, [i]);
    }
    /** the nearest track sample: distance, roadway height and how "wild" the section is */
    const nearRoad = (x: number, z: number): [number, number, number] => {
      const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
      let bd = Infinity, bi = 0;
      for (let r = 1; r <= 3; r++) {
        for (let ax = gx - r; ax <= gx + r; ax++) {
          for (let az = gz - r; az <= gz + r; az++) {
            const list = buckets.get(key(ax, az));
            if (!list) continue;
            for (const i of list) {
              const d = (tr.x[i] - x) ** 2 + (tr.z[i] - z) ** 2;
              if (d < bd) { bd = d; bi = i; }
            }
          }
        }
        if (bd < (r * CELL) ** 2) break;
      }
      return [Math.sqrt(bd), tr.y[bi], tr.wild[bi]];
    };

    /** the analytical height with the levelling near the road */
    const height = (x: number, z: number): number => {
      const nat = def.natural(x, z);
      if (def.keep?.(x, z)) return nat;
      const [d, ry, wild] = nearRoad(x, z);
      const inner = tr.wallDist + def.flat;
      const outer = inner + def.blend;
      if (d > outer) return nat;
      // a bridge / pier: the road does not cut into the terrain (only where the track asks for it)
      const bridge = def.bridge === false ? 0 : smooth((ry - nat - 3) / 6);
      // The terrain stops being levelled only at the very end of the run-in to an open section. Earlier it did
      // an ugly thing: the asphalt was still drawn, but the ground around it was already at its original height,
      // so the roadway disappeared into the hill.
      const open = smooth((wild - 0.7) / 0.3);
      const w = (1 - bridge) * (1 - open) * (1 - smooth((d - inner) / (outer - inner)));
      return nat * (1 - w) + (ry - 0.3) * w;
    };

    const seg = def.seg;
    const g = new Float32Array((seg + 1) * (seg + 1));
    for (let iz = 0; iz <= seg; iz++) {
      const z = this.z0 + iz * this.step;
      for (let ix = 0; ix <= seg; ix++) {
        g[iz * (seg + 1) + ix] = height(this.x0 + ix * this.step, z);
      }
    }
    this.grid = g;
  }

  /**
   * Terrain height – computed by triangles, exactly as the mesh is drawn.
   *
   * Mind the detail that cost a few hours of tuning: the bilinear average of four corners is NOT the same
   * as the plane of the two triangles the cell is made of. On slopes the two differed by
   * up to two metres and the car was either wading through the ground or hanging above it.
   * PlaneGeometry splits a cell along the diagonal from (ix, iz+1) to (ix+1, iz) – and the height here
   * is assembled exactly that way.
   */
  heightAt(x: number, z: number): number {
    const seg = this.seg, s = this.step;
    let fx = (x - this.x0) / s, fz = (z - this.z0) / s;
    if (fx < 0) fx = 0; else if (fx > seg) fx = seg;
    if (fz < 0) fz = 0; else if (fz > seg) fz = seg;
    const ix = Math.min(seg - 1, Math.floor(fx)), iz = Math.min(seg - 1, Math.floor(fz));
    const tx = fx - ix, tz = fz - iz;
    const w = seg + 1;
    const h00 = this.grid[iz * w + ix], h10 = this.grid[iz * w + ix + 1];
    const h01 = this.grid[(iz + 1) * w + ix], h11 = this.grid[(iz + 1) * w + ix + 1];
    return tx + tz <= 1
      ? h00 + (h10 - h00) * tx + (h01 - h00) * tz
      : h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
  }

  /** Height of a grid node (for building the mesh). */
  node(ix: number, iz: number): number {
    return this.grid[iz * (this.seg + 1) + ix];
  }

  /** Terrain slope at a spot (0 = flat, 1 = a vertical wall). */
  slopeAt(x: number, z: number): number {
    const s = this.step, y = this.heightAt(x, z);
    return Math.min(1, (Math.abs(this.heightAt(x + s, z) - y) + Math.abs(this.heightAt(x, z + s) - y)) / (s * 1.1));
  }

  surfaceAt(x: number, z: number): SurfaceId {
    return this.def.surface(x, z, this.heightAt(x, z));
  }

  /** Generates the obstacles and sorts them into the grid (called once after the terrain is built). */
  buildObstacles(seed = 1337) {
    if (!this.def.obstacles) return;
    this.obstacles = this.def.obstacles(this.track, mulberry(seed), (x, z) => this.heightAt(x, z));
    this.obstBuckets.clear();
    for (const o of this.obstacles) {
      const k = Math.floor(o.x / OBST_CELL) * 8192 + Math.floor(o.z / OBST_CELL);
      const list = this.obstBuckets.get(k);
      if (list) list.push(o); else this.obstBuckets.set(k, [o]);
    }
  }

  /** Obstacles around a point (searches 3×3 cells). */
  near(x: number, z: number, out: Obstacle[]): Obstacle[] {
    out.length = 0;
    const gx = Math.floor(x / OBST_CELL), gz = Math.floor(z / OBST_CELL);
    for (let ax = gx - 1; ax <= gx + 1; ax++) {
      for (let az = gz - 1; az <= gz + 1; az++) {
        const list = this.obstBuckets.get(ax * 8192 + az);
        if (list) for (const o of list) out.push(o);
      }
    }
    return out;
  }
}

export function buildTerrainField(tr: Track, def: TerrainDef, seed = 1337): TerrainField {
  const f = new TerrainField(tr, def);
  f.buildObstacles(seed);
  return f;
}
