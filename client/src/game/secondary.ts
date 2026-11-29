/**
 * Typy pro sekundární zbraně (FIRE 2).
 * Čísla jednotlivých zbraní jsou v `content/secondaries.ts` – tady je jen "tvar" dat,
 * aby šly zbraně přidávat bez sahání do simulace a do menu (stejně jako u primárních zbraní).
 */

/**
 * `rocket` = naváděná raketa dopředu,
 * `mine`   = mina položená za auto,
 * `ball`   = dávka míčků, které se za autem rozletí a rozkutálí,
 * `hook`   = lanový hák, který se zahákne do cizího auta a přitáhne k němu to tvoje,
 * `repair` = polní oprava: spraví kus plechu na místě (to samé, co bedna se zdravím),
 * `nitro`  = kanystr s nitrem: nakopne auto (to samé, co bedna s nitrem),
 * `shield` = silové pole kolem auta: chvíli spolkne každý zásah,
 * `block`  = energetická stěna napříč tratí za autem: kdo je za ní, ten nepředjede.
 *
 * Poslední čtyři na nikoho nestřílí – používají se samy na sebe. V datech je pozná `self`.
 */
export type SecKind = 'rocket' | 'mine' | 'ball' | 'hook' | 'repair' | 'nitro' | 'shield' | 'block';

export interface SecStats {
  id: SecKind;
  name: string;
  /** krátký popis do nabídky */
  tagline: string;
  /** barva ikony v HUD a náhledu */
  color: number;

  /** kolik kusů má auto na startu a po respawnu */
  ammo: number;
  /** kolik se jich vejde do zásobníku (strop pro bedny s municí) */
  maxAmmo: number;
  /** kolik kusů přidá bedna s municí */
  pickup: number;
  /** prodleva mezi dvěma použitími (s) */
  cd: number;
  /** kolik kusů vypadne na jedno použití (míčky po osmi; jinak 1) */
  count?: number;

  /** poškození uprostřed výbuchu */
  dmg: number;
  /** poloměr výbuchu (m) */
  radius: number;

  /** použije se sám na sebe (oprava, nitro) – nic nevystřelí a nikoho netrefí */
  self?: boolean;
  /** `repair`: kolik životů to spraví, jako podíl z maxima (0,45 = 45 %) */
  heal?: number;
  /** `nitro`: na kolik sekund to auto nakopne */
  boost?: number;
  /** `shield`: na kolik sekund se kolem auta rozsvítí štít, který spolkne zásahy */
  guard?: number;
  /** `block`: na kolik sekund se za auto postaví stěna, přes kterou nejde předjet */
  wall?: number;

  /** `mine` a `ball`: za jak dlouho se náboj natáhne a začne reagovat (s) */
  arm?: number;
  /** `mine` a `ball`: jak dlouho leží na trati, než sám zmizí (s) */
  life?: number;
  /** `mine` a `ball`: na jakou vzdálenost od středu auta to bouchne (m) */
  trigger?: number;
  /** jen `ball`: jak rychle se míčky rozletí (m/s) */
  spread?: number;

  /** jen `hook`: jak rychle letí hák (m/s) */
  hookSpeed?: number;
  /** jen `hook`: jak daleko hák doletí, než se vrátí (m) */
  hookRange?: number;
  /** jen `hook`: jak silně lano přitahuje (m/s²) */
  pull?: number;
  /** jen `hook`: jak dlouho lano táhne, než se samo pustí (s) */
  hold?: number;
  /** jen `hook`: na jakou vzdálenost se hák chytí auta (m) */
  grab?: number;
  /** jen `hook`: jak široký kužel před autem se prohledává po cíli (rad) */
  cone?: number;
  /** jen `hook`: o kolik se výstřel smí srovnat na předpověď cíle (rad) */
  aimMax?: number;
}
