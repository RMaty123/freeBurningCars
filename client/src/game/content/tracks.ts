/**
 * The list of tracks. A new track is another entry in the TRACKS array – it shows up in the track picker
 * on its own (the card, the preview and the outline are all generated from this data).
 *
 *   points     control points [x, z] in metres; the curve closes itself
 *   elevation  height of the points in metres (the same count as points); leave out = a flat track
 *   theme      setting: 'desert' | 'city' | 'forest' | 'airport' | 'island' (the look is in render/world.ts)
 *   terrain    hilly terrain under the track (content/terrains.ts); without it the world is flat
 *   wild       sections where the asphalt and the guardrails end and you drive on terrain
 *   hazard     a track hazard (falling volcanic bombs)
 *   lanes      how many lanes the road is split into by the markings (optional, 2 by default)
 *
 * Keep corners at a radius of at least ~25 m and individual sections at least ~40 m apart.
 * Keep height differences under ~10 % so the cars do not drive up stairs.
 */
import type { ThemeId, TrackDef } from '../track';

export const THEME_LABEL: Record<ThemeId, string> = {
  desert: 'Desert',
  city: 'Night city',
  forest: 'Mountains and forest',
  airport: 'Abandoned airport',
  island: 'Volcanic island',
};

/**
 * Points of a huge oval: two long straights joined by half-circles.
 * The start is at the beginning of the top straight so that cars launch in a straight line.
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
  line(-straight / 2, straight / 2, radius);   // top straight
  arc(straight / 2, Math.PI / 2);              // right-hand corner
  line(straight / 2, -straight / 2, -radius);  // bottom straight
  arc(-straight / 2, -Math.PI / 2);            // left-hand corner
  return pts;
}

export const TRACKS: TrackDef[] = [
  {
    id: 'canyon',
    name: 'SUNSET CANYON',
    tagline: 'Fast sweeping corners between the rocks at sunset.',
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
    tagline: 'The right-angled streets of a night city. Brake in time.',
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
    tagline: 'A flowing mountain track through the forest below snowy peaks.',
    theme: 'forest',
    width: 16,
    points: [
      [0, 0], [115, 8], [205, 60], [262, 150], [242, 252], [150, 292], [70, 244], [18, 172],
      [-62, 160], [-124, 222], [-212, 242], [-292, 182], [-302, 80], [-242, 10], [-150, 18], [-88, -28],
    ],
  },
  {
    /*
     * An abandoned airport at night. First you drive along a raised road to the terminal (10 m),
     * then the track enters a parking garage and climbs it floor by floor:
     *   floor 1 (10 m) a long straight one way → a 180° hairpin
     *   → floor 2 (16 m) a long straight back → a second 180° hairpin
     *   → floor 3 (22 m) a long straight to the exit → a ramp and a drop out of the building
     *   → the runway in the south → a gentle climb back to the terminal.
     * The floors are 6 m apart, so the hall has a high ceiling and you can see across the whole level.
     * The heights are in metres and there must be exactly as many of them as there are points.
     */
    id: 'airport',
    name: 'GHOST RUNWAY',
    tagline: 'A night airport. An open garage floor by floor, two hairpins, a drop off a ramp and a runway.',
    theme: 'airport',
    width: 22,
    lanes: 3,
    points: [
      // the approach to the terminal and the entry into the garage (10 m)
      [-80, 0], [40, 0], [130, -2], [158, -10], [174, -30], [180, -58],
      // the long straight on floor 1
      [180, -120], [180, -185],
      // hairpin 1: floor 1 → floor 2 (10 → 16 m)
      [185.9, -199.1], [200, -205], [214.1, -199.1], [220, -185],
      // the long straight on floor 2 back to the other side of the building
      [220, -140], [220, -100], [220, -81],
      // hairpin 2: floor 2 → floor 3 (16 → 22 m)
      [225.9, -66.9], [240, -61], [254.1, -66.9], [260, -81],
      // the long straight on floor 3 and the way out of the building
      [260, -130], [260, -175], [260, -205],
      [268, -225], [282, -236], [300, -240], [318, -236], [332, -225], [344, -208],
      // the launch ramp, the lip and the drop to the ground
      [344, -184], [344, -135], [344, -90], [344, -45],
      // the southern apron and the long runway
      [346, 20], [350, 120], [352, 220], [348, 310], [330, 375], [280, 408], [190, 418],
      [80, 415], [-40, 412], [-160, 411], [-270, 400],
      // the western loop and the climb back to the terminal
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
     * CINDER BAY – a volcanic island where most of the experience comes from the terrain, not the road.
     *
     *   beach (120–660 m):  no asphalt, a wide strip of sand. Surf on the left, dunes on the right.
     *                       By the water the sand is packed and faster – whoever dares closer goes better.
     *   village:            a narrow street on stilts above the water, garlands of lights
     *   jungle:             a climb past temple ruins and a waterfall
     *   caldera rim:        a run along the edge with the lava lake below, volcanic bombs land here
     *   lava field (1960–2215 m): cooled lava with no guardrails, glowing channels on both sides,
     *                       a ridge in the middle and a jump over a gorge behind it
     *   harbour and the southern beach: a pier with a crane, a shipwreck, back to the start
     *
     * The heights are not written by hand – they are computed from the terrain (npm run gen:elev), so the road
     * lies on the landscape. When the terrain changes, this array has to be recomputed too.
     */
    id: 'cinder',
    name: 'CINDER BAY',
    tagline: 'A beach with no asphalt, a lava field and a volcano that throws rocks at you.',
    theme: 'island',
    terrain: 'island',
    width: 17,
    wild: [
      { from: 120, to: 660, width: 70, surface: 'sand' },
      { from: 1996, to: 2215, width: 54, surface: 'rock' },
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
      4.98, 4.28, 3.64, 3.15, 2.83, 2.68, 2.62, 2.58,
      2.59, 2.56, 2.44, 2.37, 2.45, 2.57, 2.58, 2.51,
      2.48, 2.5, 2.49, 2.49, 2.54, 2.6, 2.57, 2.47,
      2.4, 2.44, 2.5, 2.49, 2.53, 2.65, 2.82, 3.06,
      3.45, 4.04, 4.81, 5.71, 6.66, 7.62, 8.6, 9.67,
      10.9, 12.39, 14.13, 16.11, 18.29, 20.68, 23.38, 26.47,
      29.85, 33.27, 36.6, 39.87, 43.19, 46.52, 49.66, 52.3,
      54.27, 55.72, 56.95, 58.11, 59.29, 60.48, 61.77, 63.41,
      65.63, 68.34, 71.27, 74.23, 77.18, 80.16, 83.25, 86.45,
      89.48, 91.89, 93.44, 94.28, 94.65, 94.64, 94.31, 93.68,
      92.82, 91.8, 90.63, 89.08, 86.89, 84.13, 81.12, 78.09,
      75.04, 71.91, 68.48, 64.64, 60.59, 56.55, 52.78, 49.68,
      46.9, 43.44, 39.09, 34.71, 31.28, 28.87, 26.66, 24.27,
      22.01, 20.01, 18.15, 16.35, 14.65, 13.11, 11.79, 10.81,
      10.27, 10.24, 10.69, 11.55, 12.64, 13.78, 14.79, 15.47,
      15.69, 15.37, 14.52, 13.28, 11.84, 10.44, 9.25, 8.34,
      7.71, 7.31, 7.06, 6.9, 6.75, 6.53, 6.17, 5.64,
    ],
  },
  {
    // the test ground – stays last in the menu
    id: 'teststrip',
    name: 'TEST STRIP',
    tagline: 'Endless asphalt in every direction, endless lanes. For trying cars out and shootouts.',
    theme: 'desert',
    width: 64,
    lanes: 8,
    open: true,
    points: oval(1300, 190),
  },
];
