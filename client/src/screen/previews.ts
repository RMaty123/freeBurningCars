/**
 * Track previews for the cards in the track picker.
 * Every track is really rendered once by the game engine (cars on the track) and the image is saved
 * to localStorage, so the next start generates nothing. A new track in content/tracks.ts
 * gets its preview by itself.
 */
import { TRACKS } from '../game/content/tracks';
import type { App } from './app';

/** Bump this when you change the look of the game and want the previews regenerated. */
const PREVIEW_VERSION = 4;

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function keyFor(i: number): string {
  const d = TRACKS[i];
  return `fbc-preview-${PREVIEW_VERSION}-${d.id}-${hash(JSON.stringify([d.theme, d.width, d.points, d.elevation]))}`;
}

/**
 * Returns the previews of all tracks (id → data URL). Missing ones are generated.
 * Track `keepIdx` is generated last, so its world stays loaded for the menu.
 */
export function loadPreviews(app: App, keepIdx: number): Map<string, string> {
  const out = new Map<string, string>();
  const missing: number[] = [];
  TRACKS.forEach((d, i) => {
    let url: string | null = null;
    try { url = localStorage.getItem(keyFor(i)); } catch { /* localStorage may be disabled */ }
    if (url) out.set(d.id, url); else missing.push(i);
  });
  missing.sort((a, b) => Number(a === keepIdx) - Number(b === keepIdx));
  for (const i of missing) {
    app.loadWorld(i);
    const sim = app.attractSim(i, 4242 + i);
    app.view.setSim(sim, []);
    const url = app.view.snapshot(sim);
    out.set(TRACKS[i].id, url);
    try { localStorage.setItem(keyFor(i), url); } catch { /* storage full – the preview will be generated again next time */ }
  }
  // clean up previews from older versions / deleted tracks
  try {
    const valid = new Set(TRACKS.map((_, i) => keyFor(i)));
    for (let k = localStorage.length - 1; k >= 0; k--) {
      const key = localStorage.key(k);
      if (key?.startsWith('fbc-preview-') && !valid.has(key)) localStorage.removeItem(key);
    }
  } catch { /* never mind */ }
  return out;
}
