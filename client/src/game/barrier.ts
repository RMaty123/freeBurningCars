/**
 * Energetická zábrana proti předjíždění (FIRE 2 → ZÁBRANA).
 *
 * Stěna stojí napříč tratí kousek za autem, které ji zapnulo, a jede s ním.
 * Kdo je za ní, ten se přes ni nedostane – proto se po dobu jejího běhu nedá
 * majitele předjet. Tenhle soubor je čistá matematika bez THREE: stejné čísla
 * si z něj bere simulace (odráží o ni auta) i vykreslování (staví z nich plochu),
 * takže stěna je vidět přesně tam, kde opravdu je.
 */
import type { Track } from './track';

/** jak daleko za autem stěna stojí (m) – aby nedřela o zadní nárazník */
export const BARRIER_GAP = 7;
/** jak je stěna vysoká (m) – jen pro vykreslení */
export const BARRIER_HEIGHT = 5;
/** jak hluboko za stěnu smí auto zajet, než ho vytlačí zpátky (m) */
export const BARRIER_BITE = 2.5;

export interface BarrierPose {
  /** střed stěny na ose trati */
  x: number; y: number; z: number;
  /** směr jízdy v místě stěny (normála stěny – ukazuje dopředu) */
  tx: number; tz: number;
  /** příčný směr (podél stěny) */
  nx: number; nz: number;
  /** poloviční šířka stěny (m) */
  half: number;
}

/**
 * Kde stojí stěna auta `c`. Poloha se počítá spojitě (ne po vzorcích trati),
 * jinak by stěna za jedoucím autem poskakovala po dvou metrech.
 */
export function barrierPose(tr: Track, c: { x: number; z: number; ti: number }): BarrierPose {
  // o kolik je auto před svým vzorkem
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
    // na silnici sahá ke svodidlům, ve volném úseku přes celý koridor
    half: Math.max(tr.wallDist, mix(tr.corridor)) + 1.5,
  };
}
