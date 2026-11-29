/**
 * Terény tratí – krajina jako čistá matematika (žádné THREE), aby z ní mohla počítat
 * jak simulace, tak vykreslování. Klíč odpovídá `TrackDef.terrain`.
 *
 * Každý terén říká čtyři věci:
 *   natural()   jak vysoko je krajina, kdyby tudy nevedla cesta
 *   surface()   co je kde za povrch (písek, láva, voda…) – z toho plyne fyzika
 *   color()     barva sítě po vrcholech
 *   obstacles() pevné překážky, do kterých se dá narazit (generují se deterministicky,
 *               takže fyzika i modely vidí úplně stejné kameny)
 */
import type { Obstacle, SurfaceId, TerrainDef } from '../terrain';
import { OBSTACLES } from '../terrain';
import type { Track } from '../track';

// ---------------------------------------------------------------- sopečný ostrov
/** střed ostrova */
export const ICX = 60, ICZ = 0;
/** střed sopky */
export const VCX = 525, VCZ = -20;
/** dno kaldery a hladina lávového jezera */
export const CRATER = 56, LAVA = 58.6;
/** hladina moře */
export const SEA = 0;
/** čára příboje na západní pláži (osa trati je na x = -378) */
export const WEST = -409;
/** žhavá rokle napříč sjezdem, kterou trať přeletí (dno je plné lávy) */
export const CHANNEL = { z: 307, half: 12, x0: 282, x1: 502 };
/** hrany rokle (z) a výška jejího plochého dna */
const GORGE = { a: 296, b: 334, near: 1, far: 16, floor: 22 };

const smoothstep = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const hash = (x: number, z: number) => {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return v - Math.floor(v);
};
/** hladký šum 0…1 s danou velikostí buňky */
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
 * Obrys ostrova: zaoblený obdélník kolem celé trati, aby nikde nevedla cesta po vodě.
 * Vrací vzdálenost od pobřeží – kladná na pevnině, záporná v moři (m).
 * Na východ se ostrov natahuje, aby se tam vešla sopka.
 */
export function inland(x: number, z: number): number {
  const W = -520, E = 800, N = -610, S = 540, R = 210;
  const cx = (W + E) / 2, cz = (N + S) / 2;
  const hx = (E - W) / 2 - R, hz = (S - N) / 2 - R;
  const qx = Math.abs(x - cx) - hx, qz = Math.abs(z - cz) - hz;
  const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - R;
  return -d + 46 * noise(x, z, 430) - 23;         // pobřeží se vlní, ať to není obdélník
}

/**
 * Profil západní pláže: z moře se vynoří rovný pruh písku a za ním se zvednou duny.
 * Tohle je ta část trati, kde není žádný asfalt – šířka pláže proto musí sedět na metry.
 * Osa trati je na x = -378: do příboje je to 26 m vlevo, k dunám 44 m vpravo.
 */
function beachShelf(x: number, z: number): number {
  return -5 + 6.6 * smoothstep((x + 430) / 40) + 9 * smoothstep((x + 334) / 54) + 1.1 * noise(x, z, 23);
}

/**
 * Lávový proud: od kráteru stéká po východním boku dolů k moři. Díky němu sedí sjezd
 * po vychladlé lávě na skutečném svahu, a ne na náspu.
 *
 * Profil je schválně zadaný jako řada bodů, ne součet funkcí – u sjezdu, po kterém se
 * jede 180 km/h, musí být vidět na metry, kde je terasa, kde prudká pasáž a kde hrana
 * nad roklí. Žádný úsek nesmí být strmější než 23 %, jinak auto na mřížce terénu
 * nabere rychlost, kterou už neuřídí, a místo skoku se zapíchne do stěny.
 */
/**
 * Jak silně je dané místo lávovým proudem (0 = jungle, 1 = černá vychladlá láva).
 * Stejnou maskou se řídí výška, barva i rozhazování prasklin – aby pole mělo jasný tvar.
 */
export function lavaField(x: number, z: number): number {
  return smoothstep((150 - Math.abs(x - 392)) / 80)
    * smoothstep((z - 120) / 70) * smoothstep((520 - z) / 70);
}

/** Osa proudu: [z, výška]. Mezi body se jede po přímce, zlomy se pak zaoblí. */
const FLOW: [number, number][] = [
  [100, 76], [130, 72], [175, 64.5], [215, 57.5], [238, 55.5], [262, 50],
  // rozjezd ke skoku: dvě mírné terasy, ať auto letí dopředu a ne nosem dolů
  [286, 48.3], [296, 47.8],
  // přes rokli vede myšlená spojnice hran – po ní leží i vodicí linka trati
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

/** Zlomy mezi terasami se zaoblí – na hraně zlomu by auto vyskakovalo do vzduchu. */
function flowBase(z: number): number {
  return (flowLine(z - 7) + 2 * flowLine(z) + flowLine(z + 7)) / 4;
}

/**
 * Jak hluboko se v daném z zařezává rokle (0 = mimo, 1 = ploché dno).
 * Blízká stěna je svislá – to je ta hrana, ze které se letí. Odvrácená stoupá
 * mírněji, aby dopad na druhé straně nebyl do zdi.
 */
function gorgeCut(z: number): number {
  if (z <= GORGE.a || z >= GORGE.b) return 0;
  return Math.min(1, Math.min((z - GORGE.a) / GORGE.near, (GORGE.b - z) / GORGE.far));
}

/**
 * Výška lávového proudu. `smooth` vrátí profil bez rokle – podle něj se pokládá vodicí
 * linka trati, takže silnice rokli přemostí a nesnaží se do ní slézt.
 */
function lavaFlow(x: number, z: number, smooth = false): number {
  const base = flowBase(z);
  // šum se u skoku vypne, ať je hrana i dopadová plocha čistá
  const rough = smoothstep((Math.abs(z - 315) - 24) / 28);
  const h = base + 1.4 * rough * (noise(x, z, 38) - 0.5) * 2;
  if (smooth) return h;
  const k = gorgeCut(z);
  return k > 0 ? h * (1 - k) + GORGE.floor * k : h;
}

export function islandHeight(x: number, z: number, smooth = false): number {
  const s = inland(x, z);
  // u břehu se dno zvedne k nule přesně tam, kde inland() říká pobřeží
  const base = s >= 0 ? 2.6 * smoothstep(s / 34) : -26 * smoothstep(-s / 150);
  const land = smoothstep(s / 45);
  // sopka: kužel s kalderou nahoře (okraj je přesně tam, kudy vede trať)
  // sopka: od vrcholu se k západu táhne dlouhá zástěra, na jihozápad kratší (tam je nížina s přístavem)
  const rv = Math.hypot(x - VCX, z - VCZ);
  const av = Math.atan2(z - VCZ, x - VCX);
  const reach = 800 + 170 * Math.cos(av + 0.9);
  let cone = 84 * smoothstep((reach - rv) / (reach - 150));
  cone -= 30 * smoothstep((182 - rv) / 56);        // strmá vnitřní stěna kaldery
  const hills =
    hill(x, z, -60, -330, 270, 32) + hill(x, z, 150, -110, 300, 26) +
    hill(x, z, -190, 150, 250, 30) + hill(x, z, -60, 330, 190, 20) +
    hill(x, z, 60, -470, 180, 14);
  // přístavní zátoka: do pevniny u mola se zakousne voda, aby u něj mohly kotvit lodě
  const bay = -30 * smoothstep((130 - Math.hypot(x - 110, z - 545)) / 110);
  const valley = -20 * smoothstep((110 - Math.abs((x - 20) * 0.82 + (z + 40) * 0.57)) / 110)
    * smoothstep((330 - Math.hypot(x - 20, z + 40)) / 280);
  // na sopce se šum skoro vypne – jinak by kolem kráteru vyrostl val a dolů by vidět nebylo
  const rough = 0.18 + 0.82 * smoothstep((rv - 240) / 160);
  const bumps = rough * (7 * noise(x, z, 130) + 3.4 * noise(x + 400, z - 200, 48) + 1.2 * noise(x, z, 17));
  let h = base + land * (cone + hills + valley + bumps) + bay;
  // dno kaldery je ploché, ať se v něm šum nepere s hladinou lávy
  if (rv < 178) {
    const k = smoothstep((178 - rv) / 26);
    h = h * (1 - k) + (CRATER + 1.2 * noise(x, z, 24)) * k;
  }
  if (s > 70 && bay > -1) h = Math.max(h, 3.5);    // vnitrozemí nesmí spadnout pod hladinu
  // západní pláž: rovný pruh písku mezi příbojem a dunami
  const bk = smoothstep((430 - Math.abs(z)) / 70) * smoothstep((-250 - x) / 90);
  if (bk > 0) h = h * (1 - bk) + beachShelf(x, z) * bk;
  // východní bok: lávový proud od kráteru k moři
  const fk = lavaField(x, z);
  if (fk > 0) h = h * (1 - fk) + lavaFlow(x, z, smooth) * fk;
  return h;
}

/** Jak hluboko je bod v žhavém kanálu pod skokem (0 = mimo, 1 = uprostřed). */
export function inChannel(x: number, z: number): number {
  const c = CHANNEL;
  if (x < c.x0 || x > c.x1) return 0;
  // rokle existuje jen tam, kde je lávové pole – po stranách se vytrácí i s ním
  if (lavaField(x, z) < 0.5) return 0;
  return Math.max(0, 1 - Math.abs(z - c.z) / c.half);
}

/** Hladina lávy v rokli (dno + pár metrů). */
export function channelLava(_x: number): number {
  return GORGE.floor + 2.2;
}

function islandSurface(x: number, z: number, y: number): SurfaceId {
  if (y < SEA - 1.1) return 'water';        // hluboká voda – tam se auto utopí
  const rv = Math.hypot(x - VCX, z - VCZ);
  if (rv < 104 && y < LAVA + 6) return 'lava';          // jezero v kaldeře
  // kanál pod skokem – ale jen u dna, na stěnách rokle se dá ještě jezdit
  if (inChannel(x, z) > 0 && y < channelLava(x) + 5) return 'lava';
  if (y < 0.9) return 'wet';                            // příboj a mokrý písek
  if (rv < 400 && y > 12) return 'rock';                // vychladlá láva na sopce
  // lávové pole je černý basalt i pod koly – a sahá dál než sám kužel sopky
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
    // pás mokrého písku u vody je znát i pohledem – právě tam se jede nejrychleji
    set(out, SAND); mix(out, WETSAND, 1 - smoothstep((y - 0.1) / 1.7));
    mix(out, JUNGLE, smoothstep((y - 2.2) / 2.4) * 0.5);
  } else if (rv < 400) {
    set(out, BASALT); mix(out, SCORCH, smoothstep((rv - 150) / 230) * (0.35 + n * 0.65));
    if (rv < 190) mix(out, ASH, 0.6 - n * 0.3);
    if (rv > 330) mix(out, JUNGLE, smoothstep((rv - 330) / 70) * 0.6);
  } else if (slope > 0.5) { set(out, ROCKC); mix(out, BASALT, n * 0.5); }
  else { set(out, JUNGLE); mix(out, JUNGLE_HI, n); }
  // lávový proud po východním boku je černý až dolů k moři
  const fk = lavaField(x, z);
  if (fk > 0 && y > 1.5) mix(out, BASALT, fk * 0.97);
  const k = 0.88 + n * 0.24;
  out[0] *= k; out[1] *= k; out[2] *= k;
}

/**
 * Pevné překážky. Rozhazují se jen kolem volných úseků – jinam auto nedojede a kámen
 * uprostřed džungle by stejně nikdo netrefil. Fyzika i modely čtou tenhle jeden seznam.
 */
function islandObstacles(tr: Track, rnd: () => number, hAt: (x: number, z: number) => number): Obstacle[] {
  const out: Obstacle[] = [];
  const add = (x: number, z: number, kind: Obstacle['kind'], scale: number) => {
    out.push({ x, z, kind, r: OBSTACLES[kind].r * scale, rot: rnd() * Math.PI * 2, scale, y: hAt(x, z) });
  };
  for (let i = 0; i < tr.n; i++) {
    // jen v plně otevřené části – v náběhu je koridor ještě úzký a kámen by stál v cestě
    if (tr.wild[i] < 0.8) continue;
    if (i % 3) continue;
    const half = tr.corridor[i];
    /** vnitřní polovina koridoru zůstává čistá, ať se dá projet i naslepo */
    const clear = Math.max(8, half * 0.5);
    for (let k = 0; k < 3; k++) {
      if (rnd() > 0.34) continue;
      const lat = (rnd() * 2 - 1) * half;
      if (Math.abs(lat) < clear) continue;
      const x = tr.x[i] + tr.nx[i] * lat, z = tr.z[i] + tr.nz[i] * lat;
      // rozjezd ke skoku, hrana a dopadová plocha zůstanou čisté – balvan na hraně
      // rokle je jen zlomyslnost, ne výzva
      if (z > 276 && z < 348 && x > CHANNEL.x0 && x < CHANNEL.x1) continue;
      const y = hAt(x, z);
      if (y < 0.6) continue;                                 // v moři ne
      const s = islandSurface(x, z, y);
      if (s === 'lava' || s === 'water') continue;
      // na lávovém poli jsou jen kameny, na pláži k nim přibydou sudy a keře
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
