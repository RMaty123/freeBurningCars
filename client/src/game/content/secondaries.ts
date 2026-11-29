/**
 * Nabídka sekundárních zbraní (FIRE 2).
 *
 * Přidat zbraň = přidat položku do `SECONDARIES`. Simulace si bere čísla odsud,
 * menu na PC i na telefonu si nabídku postaví samo a model do nabídky je v render/secModel.ts.
 *
 * Vyvážení:
 *   RAKETY  2 kusy, bedna přidá 3 (strop 6) – jedna rána skoro zabije, ale ran je málo
 *   MINY   20 kusů, bedna přidá 6 (strop 20) – slabší rána, zato se dají sypat po trati
 *   MÍČKY  15 dávek po osmi, bedna přidá 4 – jeden míček dá pětinu miny, ale leží jich tam osm
 *   HÁK     4 výstřely, bedna přidá 2 – sám nezabíjí, ale přitáhne tě k soupeři
 *   OPRAVA  2 kusy, bedna přidá 1 (strop 3) – spraví 45 % plechu, ale dlouho se nabíjí
 *   NITRO   3 kusy, bedna přidá 2 (strop 5) – nakopne auto na 3 s
 *   ŠTÍT    2 kusy, bedna přidá 1 (strop 3) – 4 s nedostaneš ani ránu, ale sám taky nic nezmůžeš
 *   ZÁBRANA 2 kusy, bedna přidá 1 (strop 3) – 5 s za tebou stojí stěna, přes kterou nikdo nepředjede
 *
 * OPRAVA, NITRO, ŠTÍT a ZÁBRANA nejsou zbraně: použijí se samy na sebe.
 * První dvě dělají to samé, co bedny na trati, a jsou úmyslně slabší než bedna (ta spraví 50 %),
 * aby se vyplatilo bedny po trati sbírat. Druhé dvě nikomu neubližují – kupuješ si za ně klid:
 * štít na pár vteřin zhasne všechno, co po tobě někdo pošle, zábrana ti podrží místo.
 * Proto mají dlouhé nabíjení a málo kusů; jinak by se s nimi dalo dojet celý závod v bezpečí.
 */
import type { SecStats } from '../secondary';

export const SECONDARIES: SecStats[] = [
  {
    id: 'rocket',
    name: 'RAKETY',
    tagline: 'Naváděná raketa dopředu. Málo kusů, ale pořádně to bouchne.',
    color: 0xffc83c,
    ammo: 2, maxAmmo: 6, pickup: 3, cd: 0.7,
    dmg: 58, radius: 8.5,
  },
  {
    id: 'mine',
    name: 'MINY',
    tagline: 'Pustí minu za auto. Kdo na ni najede, ten schytá ránu.',
    color: 0xff2018,
    ammo: 20, maxAmmo: 20, pickup: 6, cd: 0.22,
    dmg: 46, radius: 6.5,
    arm: 0.8, life: 30, trigger: 2.2,
  },
  {
    id: 'ball',
    name: 'MÍČKY',
    tagline: 'Vysype za auto osm červeno-bílých míčků. Malé, ale kousnou.',
    color: 0xf2f5fa,
    ammo: 15, maxAmmo: 15, pickup: 4, cd: 0.35, count: 8,
    // pětina miny na kus: míčky jsou malé a trefit se do nich je těžší, tak každý bolí víc
    dmg: 9, radius: 2.2,
    arm: 0.5, life: 22, trigger: 1, spread: 7,
  },
  {
    id: 'hook',
    name: 'HÁK',
    tagline: 'Vystřelí lano s předstihem na cíl. Co zahákne, k tomu tě přitáhne.',
    color: 0x49d0ff,
    ammo: 4, maxAmmo: 6, pickup: 2, cd: 1.2,
    // sám o sobě neubližuje – jeho síla je v tom, že tě dostane soupeři na nárazník
    dmg: 0, radius: 0,
    hookSpeed: 120, hookRange: 95, grab: 6.5, pull: 30, hold: 2.4,
    // vrhač si cíl v kuželu před autem doměří a střílí tam, kde cíl za letu bude
    cone: 0.4, aimMax: 0.5,
  },
  {
    id: 'repair',
    name: 'OPRAVA',
    tagline: 'Polní oprava: spraví kus plechu rovnou za jízdy. Nabíjí se dlouho.',
    color: 0x41d97a,
    ammo: 2, maxAmmo: 3, pickup: 1, cd: 7,
    dmg: 0, radius: 0,
    self: true, heal: 0.45,
  },
  {
    id: 'nitro',
    name: 'NITRO',
    tagline: 'Kanystr s nitrem. Nakopne auto, kdykoli si řekneš.',
    color: 0x49d0ff,
    ammo: 3, maxAmmo: 5, pickup: 2, cd: 4.5,
    dmg: 0, radius: 0,
    self: true, boost: 3,
  },
  {
    id: 'shield',
    name: 'ŠTÍT',
    tagline: 'Silové pole kolem auta. Čtyři vteřiny spolkne všechno, co po tobě letí.',
    color: 0x7cd2ff,
    ammo: 2, maxAmmo: 3, pickup: 1, cd: 9,
    dmg: 0, radius: 0,
    self: true, guard: 4,
  },
  {
    id: 'block',
    name: 'ZÁBRANA',
    tagline: 'Postaví za auto energetickou stěnu. Pět vteřin tě nikdo nepředjede.',
    color: 0xc77bff,
    ammo: 2, maxAmmo: 3, pickup: 1, cd: 10,
    dmg: 0, radius: 0,
    self: true, wall: 5,
  },
];

/** Výchozí sekundární zbraň (ta, kterou má hráč, než si vybere). */
export const DEFAULT_SEC = 0;

/** Zbraň podle indexu – mimo rozsah vrátí výchozí (přijde-li nesmysl z telefonu). */
export function secAt(idx: number): SecStats {
  return SECONDARIES[idx] ?? SECONDARIES[DEFAULT_SEC];
}
