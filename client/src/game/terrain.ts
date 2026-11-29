/**
 * Terén pod tratí – sdílená matematika pro simulaci i pro vykreslování.
 *
 * Dřív byl terén jenom kulisa: auto jezdilo po pásu silnice a kopce kolem byly obrázek.
 * Tenhle modul z něj dělá součást hry. Zná výšku v každém bodě, ví, co je kde za povrch
 * (asfalt, písek, mokrý písek, vychladlá láva, tráva, voda, láva) a drží seznam pevných
 * překážek. Simulace si z něj bere fyziku, vykreslování z něj staví síť – obojí tedy
 * počítá s úplně stejnou krajinou a nic nelevituje ani nemizí v zemi.
 *
 * Výška se bere z `natural(x, z)` – krajina, jako by tudy žádná cesta nevedla. Kolem
 * vozovky se terén srovná k její výšce, aby silnice nelevitovala. Ve volných úsecích
 * (TrackDef.wild) se srovnává mnohem širší pás: tam se nejede po silnici, ale po pláži
 * nebo po lávovém poli a auto si vybírá stopu samo.
 *
 * Pozor na pořadí: výšky se předpočítají do mřížky se stejným krokem, jaký má vykreslená
 * síť. Kdyby fyzika počítala výšku analyticky a grafika po trojúhelnících, auto by na
 * svazích jezdilo půl metru nad zemí nebo v ní.
 */
import type { Track } from './track';

export type SurfaceId = 'road' | 'sand' | 'wet' | 'rock' | 'grass' | 'water' | 'lava';

export interface SurfaceDef {
  id: SurfaceId;
  /** název do HUDu */
  name: string;
  /** násobiče proti asfaltu */
  grip: number; top: number; accel: number; brake: number;
  /** valivý odpor navíc (m/s²) */
  roll: number;
  /** jak moc to hází (m) – jen pocit z jízdy a kamera, do fyziky to nemluví */
  bump: number;
  /** kolik částic za sekundu při plné rychlosti (0 = žádné) */
  dust: number;
  /** barva částic */
  dustColor: number;
  /** tady auto umírá: 'drown' utopení v moři, 'burn' láva */
  fatal?: 'drown' | 'burn';
}

/**
 * Čísla jsou vyladěná tak, aby se vyjetí z cesty vyplatilo jen někdy. Písek je o třetinu
 * pomalejší, ale zkratka přes pláž bývá kratší – rozdíl je na pár desetin a rozhoduje,
 * jestli člověk trefí stopu mezi kameny.
 */
export const SURFACES: Record<SurfaceId, SurfaceDef> = {
  road:  { id: 'road',  name: 'asfalt',       grip: 1,    top: 1,    accel: 1,    brake: 1,    roll: 0,   bump: 0,    dust: 0,  dustColor: 0x9a8f80 },
  sand:  { id: 'sand',  name: 'písek',        grip: 0.62, top: 0.74, accel: 0.68, brake: 0.86, roll: 3.4, bump: 0.10, dust: 17, dustColor: 0xd6bf8a },
  wet:   { id: 'wet',   name: 'mokrý písek',  grip: 0.88, top: 0.82, accel: 0.84, brake: 1.02, roll: 2.3, bump: 0.05, dust: 13, dustColor: 0xbfe2e6 },
  rock:  { id: 'rock',  name: 'láva',         grip: 0.82, top: 0.9,  accel: 0.9,  brake: 0.94, roll: 1.3, bump: 0.26, dust: 9,  dustColor: 0x4a423b },
  grass: { id: 'grass', name: 'tráva',        grip: 0.56, top: 0.64, accel: 0.6,  brake: 0.82, roll: 4.2, bump: 0.14, dust: 11, dustColor: 0x6f7a4a },
  water: { id: 'water', name: 'voda',         grip: 0.5,  top: 0.26, accel: 0.3,  brake: 1.2,  roll: 9,   bump: 0.06, dust: 18, dustColor: 0xcdeef2, fatal: 'drown' },
  lava:  { id: 'lava',  name: 'láva',         grip: 0.7,  top: 0.55, accel: 0.5,  brake: 1,    roll: 5,   bump: 0.3,  dust: 12, dustColor: 0xff7a30, fatal: 'burn' },
};

export type ObstacleKind = 'rock' | 'palm' | 'bush' | 'crate' | 'barrel' | 'wreck';

export interface ObstacleDef {
  /** poloměr srážky (m) */
  r: number;
  /** jak moc je to pevné: 1 = balvan (auto se odrazí), 0.2 = keř (jen zabrzdí) */
  hard: number;
  /** kolik ubere životů při nárazu plnou rychlostí */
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
  /** poloměr (z OBSTACLES, ale jde zvětšit u velkých kusů) */
  r: number;
  /** jen pro model: náhodné otočení a velikost */
  rot: number; scale: number;
  /** výška terénu pod překážkou (m) */
  y: number;
}

export interface TerrainDef {
  /** výška krajiny, kdyby tudy nevedla žádná cesta */
  natural: (x: number, z: number) => number;
  /** povrch v daném místě mimo vozovku (y je výška terénu) */
  surface: (x: number, z: number, y: number) => SurfaceId;
  /** barva vrcholu sítě – out je [r, g, b] v 0…1 (žádné THREE, tohle běží i v testech) */
  color: (x: number, y: number, z: number, slope: number, out: [number, number, number]) => void;
  /** kde terén nesrovnávat k vozovce (tunely) */
  keep?: (x: number, z: number) => boolean;
  /** kde v síti vynechat trojúhelníky */
  hole?: (x: number, z: number) => boolean;
  size: number; seg: number; cx: number; cz: number;
  /** srovnaný pás za krajnicí a jak dlouho se pak terén vrací (m) */
  flat: number; blend: number;
  /**
   * Nechat silnici viset nad terénem, když je o hodně výš (most, estakáda). Výchozí je true.
   * Tratě, kde silnice všude kopíruje krajinu, to vypnou – jinak se vozovka od země odlepí
   * a jede se po neviditelném mostě.
   */
  bridge?: boolean;
  /** pevné překážky; generují se jednou a stejně pro fyziku i pro modely */
  obstacles?: (tr: Track, rnd: () => number, hAt: (x: number, z: number) => number) => Obstacle[];
}

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Malý deterministický generátor – stejná čísla v simulaci i v grafice. */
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
  /** krok mřížky (m) */
  readonly step: number;
  /** levý dolní roh mřížky */
  readonly x0: number; readonly z0: number;
  readonly seg: number;
  /** předpočítané výšky uzlů ((seg+1)²) */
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

    // vzorky trati do mřížky, ať se nejbližší kus cesty hledá rychle
    const CELL = 48;
    const buckets = new Map<number, number[]>();
    const key = (gx: number, gz: number) => gx * 8192 + gz;
    for (let i = 0; i < tr.n; i++) {
      const k = key(Math.floor(tr.x[i] / CELL), Math.floor(tr.z[i] / CELL));
      const list = buckets.get(k);
      if (list) list.push(i); else buckets.set(k, [i]);
    }
    /** nejbližší vzorek trati: vzdálenost, výška vozovky a jak moc je úsek "divoký" */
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

    /** analytická výška se srovnáním u cesty */
    const height = (x: number, z: number): number => {
      const nat = def.natural(x, z);
      if (def.keep?.(x, z)) return nat;
      const [d, ry, wild] = nearRoad(x, z);
      const inner = tr.wallDist + def.flat;
      const outer = inner + def.blend;
      if (d > outer) return nat;
      // most / molo: silnice se do terénu nezařezává (jen tam, kde to trať chce)
      const bridge = def.bridge === false ? 0 : smooth((ry - nat - 3) / 6);
      // Terén se přestane srovnávat až úplně na konci náběhu volného úseku. Dřív to dělalo
      // ošklivou věc: asfalt se ještě kreslil, ale země kolem už byla v původní výšce,
      // takže vozovka mizela v kopci.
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
   * Výška terénu – počítá se po trojúhelnících, přesně jak je síť vykreslená.
   *
   * Pozor na detail, který stál pár hodin ladění: bilineární průměr čtyř rohů NENÍ to samé
   * jako plocha dvou trojúhelníků, ze kterých je buňka složená. Na svazích se obojí lišilo
   * až o dva metry a auto se podle toho buď brodilo v zemi, nebo nad ní viselo.
   * PlaneGeometry dělí buňku úhlopříčkou z rohu (ix, iz+1) do (ix+1, iz) – a přesně tak se
   * tady výška skládá.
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

  /** Výška uzlu mřížky (pro stavbu sítě). */
  node(ix: number, iz: number): number {
    return this.grid[iz * (this.seg + 1) + ix];
  }

  /** Sklon terénu v místě (0 = rovina, 1 = kolmá stěna). */
  slopeAt(x: number, z: number): number {
    const s = this.step, y = this.heightAt(x, z);
    return Math.min(1, (Math.abs(this.heightAt(x + s, z) - y) + Math.abs(this.heightAt(x, z + s) - y)) / (s * 1.1));
  }

  surfaceAt(x: number, z: number): SurfaceId {
    return this.def.surface(x, z, this.heightAt(x, z));
  }

  /** Vygeneruje překážky a zatřídí je do mřížky (volá se jednou po postavení terénu). */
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

  /** Překážky v okolí bodu (prohledá 3×3 buňky). */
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
