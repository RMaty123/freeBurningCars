/**
 * Spočítá výšky řídicích bodů trati z terénu – silnice pak leží na krajině, ne na náspu.
 *
 * Spusť `npm run gen:elev`, zkopíruj výpis do pole `elevation` u trati `cinder`
 * v game/content/tracks.ts. Dělá se to pokaždé, když se změní tvar ostrova.
 */
import { TRACKS } from '../client/src/game/content/tracks';
import { islandHeight } from '../client/src/game/content/terrains';

const def = TRACKS.find((t) => t.id === 'cinder')!;
const P = def.points;
const m = P.length;
const seg: number[] = [];
for (let i = 0; i < m; i++) {
  const a = P[i], b = P[(i + 1) % m];
  seg.push(Math.hypot(b[0] - a[0], b[1] - a[1]));
}
// 1) výška terénu v bodě (průměr z malého okolí, ať to neskáče po šumu)
let e = P.map(([x, z]) => {
  let s = 0, n = 0;
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    s += islandHeight(x + Math.cos(a) * 7, z + Math.sin(a) * 7); n++;
  }
  return s / n + 0.4;
});
// 2) vyhlazení po smyčce
for (let pass = 0; pass < 4; pass++) {
  const o = e.slice();
  e = e.map((_, i) => (o[(i + m - 2) % m] + 2 * o[(i + m - 1) % m] + 3 * o[i] + 2 * o[(i + 1) % m] + o[(i + 2) % m]) / 9);
}
// 3) omezení sklonu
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
// (val a rokle u skoku se do výšek nepromítají – ve volném úseku jede auto po terénu,
// takže skok dělá sama krajina a tahle křivka je jen vodicí linka pro AI a minimapu)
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
