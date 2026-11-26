/**
 * Seznam tratí. Novou trať přidáš dalším záznamem do pole TRACKS – ve výběru tratě se objeví sama
 * (karta, náhled i obrys se generují z těchhle dat).
 *
 *   points     řídicí body [x, z] v metrech; křivka se sama uzavře
 *   elevation  výška bodů v metrech (stejný počet jako points); vynech = rovná trať
 *   theme      prostředí: 'desert' | 'city' | 'forest' | 'airport' | 'island' (vzhled je v render/world.ts)
 *   terrain    kopcovitý terén pod tratí (content/terrains.ts); bez něj je svět placatý
 *   wild       úseky, kde končí asfalt i svodidla a jede se po terénu
 *   hazard     nebezpečí trati (padající sopečné pumy)
 *   lanes      na kolik pruhů se vozovka rozdělí čarami (nepovinné, výchozí 2)
 *
 * Zatáčky drž s poloměrem aspoň ~25 m a jednotlivé úseky aspoň ~40 m od sebe.
 * Výškové rozdíly drž do ~10 %, ať auta nejezdí po schodech.
 */
import type { ThemeId, TrackDef } from '../track';

export const THEME_LABEL: Record<ThemeId, string> = {
  desert: 'Poušť',
  city: 'Noční město',
  forest: 'Hory a les',
  airport: 'Opuštěné letiště',
  island: 'Sopečný ostrov',
};

/**
 * Body obrovského oválu: dvě dlouhé rovinky spojené půlkruhy.
 * Start je na začátku horní rovinky, aby se vyjíždělo rovně.
 */
function oval(straight: number, radius: number, arcPts = 8): [number, number][] {
  const pts: [number, number][] = [];
  const line = (x0: number, x1: number, z: number) => {
    for (let i = 0; i <= 4; i++) pts.push([x0 + ((x1 - x0) * i) / 4, z]);
  };
  const arc = (cx: number, from: number) => {
    for (let i = 1; i < arcPts; i++) {
      const a = from - (i / arcPts) * Math.PI;
      pts.push([cx + Math.cos(a) * radius, Math.sin(a) * radius]);
    }
  };
  line(-straight / 2, straight / 2, radius);   // horní rovinka
  arc(straight / 2, Math.PI / 2);              // pravá zatáčka
  line(straight / 2, -straight / 2, -radius);  // dolní rovinka
  arc(-straight / 2, -Math.PI / 2);            // levá zatáčka
  return pts;
}

export const TRACKS: TrackDef[] = [
  {
    id: 'canyon',
    name: 'SUNSET CANYON',
    tagline: 'Rychlé táhlé zatáčky mezi skalami při západu slunce.',
    theme: 'desert',
    width: 17,
    points: [
      [0, 0], [120, 0], [220, -12], [292, -72], [300, -165], [240, -228], [150, -212], [96, -150],
      [28, -128], [-42, -180], [-62, -270], [-150, -305], [-242, -252], [-262, -150], [-204, -78],
      [-212, 8], [-130, 42],
    ],
  },
  {
    id: 'neon',
    name: 'NEON CITY',
    tagline: 'Pravoúhlé ulice nočního města. Brzdi včas.',
    theme: 'city',
    width: 16,
    points: [
      [0, 0], [170, 0], [262, 0], [300, -38], [300, -128], [262, -166], [176, -166], [138, -204],
      [138, -296], [100, -334], [-70, -334], [-108, -296], [-108, -226], [-146, -188], [-236, -188],
      [-274, -150], [-274, -38], [-236, 0], [-120, 0],
    ],
  },
  {
    id: 'alpine',
    name: 'ALPINE RUSH',
    tagline: 'Plynulá horská trať lesem pod zasněženými štíty.',
    theme: 'forest',
    width: 16,
    points: [
      [0, 0], [115, 8], [205, 60], [262, 150], [242, 252], [150, 292], [70, 244], [18, 172],
      [-62, 160], [-124, 222], [-212, 242], [-292, 182], [-302, 80], [-242, 10], [-150, 18], [-88, -28],
    ],
  },
  {
    /*
     * Opuštěné letiště v noci. Nejdřív se jede po vyvýšené cestě k terminálu (10 m),
     * pak trať vjede do parkovacího domu a stoupá v něm po patrech:
     *   patro 1 (10 m) dlouhá rovinka na jednu stranu → 180° otočka
     *   → patro 2 (16 m) dlouhá rovinka zpátky → druhá 180° otočka
     *   → patro 3 (22 m) dlouhá rovinka k výjezdu → rampa a seskok z budovy dolů
     *   → runway na jihu → pozvolný výjezd zpátky k terminálu.
     * Patra jsou od sebe 6 m, takže je v hale vysoký strop a je vidět přes celé podlaží.
     * Výšky jsou v metrech a musí jich být přesně tolik co bodů.
     */
    id: 'airport',
    name: 'GHOST RUNWAY',
    tagline: 'Noční letiště. Otevřená garáž po patrech, dvě otočky, seskok z rampy a runway.',
    theme: 'airport',
    width: 22,
    lanes: 3,
    points: [
      // příjezd k terminálu a vjezd do garáže (10 m)
      [-80, 0], [40, 0], [130, -2], [158, -10], [174, -30], [180, -58],
      // dlouhá rovinka v 1. patře
      [180, -120], [180, -185],
      // 1. otočka: patro 1 → patro 2 (10 → 16 m)
      [185.9, -199.1], [200, -205], [214.1, -199.1], [220, -185],
      // dlouhá rovinka ve 2. patře zpátky na druhou stranu budovy
      [220, -140], [220, -100], [220, -81],
      // 2. otočka: patro 2 → patro 3 (16 → 22 m)
      [225.9, -66.9], [240, -61], [254.1, -66.9], [260, -81],
      // dlouhá rovinka ve 3. patře a výjezd z budovy
      [260, -130], [260, -175], [260, -205],
      [268, -225], [282, -236], [300, -240], [318, -236], [332, -225], [344, -208],
      // rozjezdová rampa, hrana a seskok na zem
      [344, -184], [344, -135], [344, -90], [344, -45],
      // jižní apron a dlouhá runway
      [346, 20], [350, 120], [352, 220], [348, 310], [330, 375], [280, 408], [190, 418],
      [80, 415], [-40, 412], [-160, 411], [-270, 400],
      // západní objezd a výjezd zpátky k terminálu
      [-325, 355], [-332, 300], [-332, 250], [-320, 195], [-292, 145], [-250, 95],
      [-200, 55], [-150, 25], [-115, 8],
    ],
    elevation: [
      10, 10, 10, 10, 10, 10,
      10, 10,
      11.5, 13, 14.5, 16,
      16, 16, 16,
      17.5, 19, 20.5, 22,
      22, 22, 22,
      22.5, 23, 23.6, 24.2, 24.7, 25.1,
      25.6, 9.5, 2.6, 0.4,
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      0.5, 1.5, 3, 5, 7, 9, 10, 10, 10,
    ],
  },
  {
    /**
     * CINDER BAY – sopečný ostrov, kde většinu zážitku dělá terén, ne vozovka.
     *
     *   pláž (120–660 m):   žádný asfalt, široký pás písku. Vlevo příboj, vpravo duny.
     *                       U vody je písek udusaný a rychlejší – kdo si troufne blíž, jede líp.
     *   vesnice:            úzká ulice na kůlech nad vodou, girlandy světel
     *   džungle:            stoupání kolem chrámových ruin a vodopádu
     *   okraj kaldery:      jízda po hraně s lávovým jezerem pod sebou, sem padají sopečné pumy
     *   lávové pole (1960–2215 m): vychladlá láva bez svodidel, po stranách žhavé kanály,
     *                       uprostřed val a za ním skok přes rokli
     *   přístav a jižní pláž: molo s jeřábem, vrak lodi, zpátky na start
     *
     * Výšky nejsou psané ručně – jsou spočítané z terénu (npm run gen:elev), takže silnice
     * leží na krajině. Když se změní terén, musí se přepočítat i tohle pole.
     */
    id: 'cinder',
    name: 'CINDER BAY',
    tagline: 'Pláž bez asfaltu, lávové pole a sopka, která po tobě hází kameny.',
    theme: 'island',
    terrain: 'island',
    width: 17,
    wild: [
      { from: 120, to: 660, width: 70, surface: 'sand' },
      { from: 1960, to: 2215, width: 54, surface: 'rock' },
    ],
    hazard: { kind: 'volcano', from: 1430, to: 2215, every: 38, length: 13 },
    points: [
      [-377.7, 389], [-377.7, 366.2], [-377.7, 343.5], [-377.7, 320.7],
      [-377.7, 297.9], [-377.7, 275.1], [-377.7, 252.3], [-377.7, 229.6],
      [-377.7, 206.8], [-377.7, 184], [-377.7, 161.3], [-377.7, 138.5],
      [-377.7, 115.8], [-377.7, 93], [-377.7, 70.2], [-377.7, 47.4],
      [-377.7, 24.6], [-377.7, 1.8], [-377.7, -20.9], [-377.7, -43.7],
      [-377.7, -66.4], [-377.7, -89.2], [-377.7, -112], [-377.7, -134.7],
      [-377.7, -157.5], [-377.7, -180.3], [-377.7, -203.1], [-377.7, -225.9],
      [-377.7, -248.6], [-377.7, -271.4], [-377.7, -294.2], [-377.7, -316.9],
      [-377.7, -339.7], [-377.7, -362.4], [-377.7, -385.2], [-374.3, -407.3],
      [-364.2, -427.1], [-348.3, -442.9], [-328.5, -453], [-306.5, -456.5],
      [-282.7, -456.5], [-259, -456.5], [-235.2, -456.5], [-217.8, -452.6],
      [-203.7, -441.8], [-189.5, -430.9], [-172, -427], [-148.3, -427],
      [-124.5, -427], [-100.8, -427], [-79.8, -423.1], [-61.6, -412],
      [-44.9, -396.9], [-28.2, -381.9], [-11.5, -366.9], [5.2, -351.8],
      [23.4, -340.6], [44.4, -336.7], [63.5, -331.8], [77.7, -318],
      [83.4, -299.1], [84.2, -275.4], [85, -251.7], [85.8, -227.9],
      [91.5, -209], [105.7, -195.3], [124.8, -190.2], [144.5, -190.2],
      [164.2, -190.2], [183.9, -190.2], [203.6, -190.2], [225.9, -187.3],
      [246.7, -178.7], [264.6, -165], [278.3, -147.1], [286.9, -126.3],
      [289.8, -104], [291, -83.9], [294.7, -64.1], [300.8, -44.9],
      [309.1, -26.5], [319, -8], [328.8, 10.5], [338.7, 29.1],
      [348.6, 47.6], [358.5, 66.2], [366.8, 84.5], [372.9, 103.7],
      [376.5, 123.5], [377.7, 143.7], [377.7, 165.5], [377.7, 187.4],
      [377.7, 209.3], [377.7, 231.1], [377.7, 253], [377.7, 274.9],
      [377.7, 295.5], [377.7, 316.2], [377.7, 342.4], [377.7, 368.7],
      [372.9, 393], [359.1, 413.7], [338.4, 427.5], [314, 432.4],
      [291.8, 432.4], [269.6, 432.4], [247.4, 432.4], [225.2, 432.4],
      [203, 432.4], [180.8, 432.4], [158.6, 432.4], [136.4, 432.4],
      [114.3, 432.4], [92.1, 432.4], [69.9, 432.4], [47.7, 432.4],
      [25.5, 432.4], [3.3, 432.4], [-18.9, 432.4], [-41.1, 432.4],
      [-63.3, 432.4], [-85.5, 432.4], [-107.7, 432.4], [-131.1, 435.4],
      [-152.7, 444.4], [-174.4, 453.4], [-197.7, 456.5], [-220.2, 456.5],
      [-242.7, 456.5], [-265.2, 456.5], [-287.7, 456.5], [-310.2, 456.5],
      [-331.1, 453.2], [-349.9, 443.6], [-364.8, 428.7], [-374.4, 409.8],
    ],
    elevation: [
      5, 4.24, 3.56, 3.06, 2.76, 2.62, 2.57, 2.55,
      2.54, 2.52, 2.5, 2.49, 2.49, 2.5, 2.51, 2.51,
      2.51, 2.51, 2.51, 2.52, 2.52, 2.52, 2.51, 2.5,
      2.49, 2.49, 2.5, 2.54, 2.58, 2.65, 2.76, 2.97,
      3.35, 3.94, 4.74, 5.69, 6.67, 7.63, 8.57, 9.57,
      10.77, 12.25, 14.01, 16.01, 18.21, 20.56, 23.11, 26.28,
      29.85, 33.4, 36.61, 39.81, 43.18, 46.55, 49.92, 52.79,
      54.5, 55.81, 56.95, 58.09, 59.28, 60.48, 61.67, 62.95,
      65.35, 68.31, 71.27, 74.23, 77.18, 80.14, 83.09, 86.46,
      89.84, 92.5, 93.73, 94.48, 94.83, 94.81, 94.46, 93.8,
      92.9, 91.84, 88.92, 85.75, 82.59, 79.41, 76.37, 73.33,
      70.28, 67.21, 63.91, 60.6, 57.28, 53.98, 50.67, 47.36,
      44.24, 41.12, 37.17, 33.21, 29.49, 25.75, 22.02, 18.65,
      17.96, 17.26, 16.41, 15.35, 14.12, 12.81, 11.56, 10.56,
      10, 9.97, 10.48, 11.42, 12.61, 13.85, 14.95, 15.71,
      15.98, 15.66, 14.74, 13.38, 11.81, 10.32, 9.08, 8.19,
      7.6, 7.23, 7.02, 6.89, 6.78, 6.6, 6.26, 5.72,
    ],
  },
  {
    // testovací plac – zůstává poslední v nabídce
    id: 'teststrip',
    name: 'TEST STRIP',
    tagline: 'Nekonečný asfalt do všech stran, nekonečně pruhů. Na zkoušení aut a přestřelky.',
    theme: 'desert',
    width: 64,
    lanes: 8,
    open: true,
    points: oval(1300, 190),
  },
];
