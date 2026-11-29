/**
 * Computes the heights of a track's control points from the terrain – the road then lies on the landscape, not on an embankment.
 *
 * Run `npm run gen:elev` and copy the output into the `elevation` array of the `cinder` track
 * in game/content/tracks.ts. This is done every time the shape of the island changes.
 */
import { TRACKS } from '../client/src/game/content/tracks';
import { islandHeight } from '../client/src/game/content/terrains';
import { buildTrack } from '../client/src/game/track';

const def = TRACKS.find((t) => t.id === 'cinder')!;
const P = def.points;
const m = P.length;
const seg: number[] = [];
for (let i = 0; i < m; i++) {
  const a = P[i], b = P[(i + 1) % m];
  seg.push(Math.hypot(b[0] - a[0], b[1] - a[1]));
}
// where the asphalt ends – there the road has to lie exactly on the terrain, otherwise the roadway
// parts company with the ground and in the run-in to an open section the car sinks in or hangs in the air
const tr = buildTrack(def);
const wildAt = P.map(([x, z]) => {
  let best = Infinity, bi = 0;
  for (let i = 0; i < tr.n; i++) {
    const d = (tr.x[i] - x) ** 2 + (tr.z[i] - z) ** 2;
    if (d < best) { best = d; bi = i; }
  }
  return tr.wild[bi];
});

// 1) terrain height at a point (an average of a small neighbourhood, so it does not jump about with the noise)
let e = P.map(([x, z]) => {
  let s = 0, n = 0;
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    s += islandHeight(x + Math.cos(a) * 7, z + Math.sin(a) * 7, true); n++;
  }
  return s / n + 0.4;
});
// 2) smoothing around the loop
for (let pass = 0; pass < 4; pass++) {
  const o = e.slice();
  e = e.map((_, i) => (o[(i + m - 2) % m] + 2 * o[(i + m - 1) % m] + 3 * o[i] + 2 * o[(i + 1) % m] + o[(i + 2) % m]) / 9);
}
// 3) limiting the slope
for (let pass = 0; pass < 160; pass++) {
  let worst = 0;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const g = (e[j] - e[i]) / seg[i];
    if (Math.abs(g) <= 0.15) continue;
    worst = Math.max(worst, Math.abs(g));
    const fix = (Math.abs(g) - 0.15) * seg[i] * Math.sign(g) * 0.5;
    e[i] += fix; e[j] -= fix;
  }
  if (!worst) break;
}
// 4) in an open section (and in its run-in) we return exactly to the terrain (without the gorge – the track flies over that) – you drive on the ground there,
// so the ridge and the gorge at the jump are made by the landscape itself and the roadway must not lift off it
const nat = P.map(([x, z]) => {
  let s = 0;
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    s += islandHeight(x + Math.cos(a) * 7, z + Math.sin(a) * 7, true);
  }
  return s / 9 + 0.4;
});
e = e.map((v, i) => v + (nat[i] - v) * wildAt[i]);
// 5) a last gentle smoothing: limiting the slope leaves sharp kinks in the profile
//    and on those the car hops into the air unintentionally
for (let pass = 0; pass < 2; pass++) {
  const o = e.slice();
  e = e.map((_, i) => (o[(i + m - 1) % m] + 2 * o[i] + o[(i + 1) % m]) / 4);
}

const out = e.map((v) => Math.round(v * 100) / 100);
let line = '    ';
const rows: string[] = [];
out.forEach((v, i) => {
  line += String(v) + ', ';
  if (i % 8 === 7) { rows.push('  ' + line.trimEnd()); line = '    '; }
});
if (line.trim()) rows.push('  ' + line.trimEnd());
console.log(rows.join('\n'));
console.error('min', Math.min(...out).toFixed(1), 'max', Math.max(...out).toFixed(1));
