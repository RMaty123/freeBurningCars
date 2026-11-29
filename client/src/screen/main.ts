/**
 * Free Burning Cars – the screen (PC / TV). The whole game runs here; the phones only send inputs through the server.
 *
 * This file just wires everything together: it creates the App, registers the screens and starts the main loop.
 *   app.ts        the shared context (graphics, sound, the background simulation, switching screens)
 *   session.ts    players and the connection to the controllers
 *   screens/      lobby → track → cars → FIRE 1 weapon → FIRE 2 weapon → race (+ results) → track …
 */
import { keepScreenAwake } from '../shared/wakeLock';
import { $, App } from './app';
import { loadPreviews } from './previews';
import { CarSelectScreen } from './screens/carSelect';
import { WeaponSelectScreen } from './screens/weaponSelect';
import { LobbyScreen } from './screens/lobby';
import { RaceScreen } from './screens/race';
import { TrackSelectScreen } from './screens/trackSelect';

const app = new App($('game') as HTMLCanvasElement);
// while playing, neither the mouse nor the keyboard moves – so the computer does not blank the screen
keepScreenAwake();
const trackSelect = new TrackSelectScreen(app);
app.register('lobby', new LobbyScreen(app));
app.register('track', trackSelect);
app.register('cars', new CarSelectScreen(app));
app.register('guns', new WeaponSelectScreen(app, 'gun'));
app.register('secs', new WeaponSelectScreen(app, 'sec'));
app.register('race', new RaceScreen(app));

// track previews (rendered the first time, then taken from the browser's storage)
trackSelect.previews = loadPreviews(app, app.settings.trackIdx);
app.show('lobby');
$('boot').remove();

// ------------------------------------------------------------------ keyboard
const SCROLL_KEYS = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace'];
window.addEventListener('keydown', (e) => {
  app.audio.unlock();
  // while typing into a field (nickname), the keys belong to it and not to the game
  if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
  if (e.code !== 'Escape' && e.code !== 'F11') goFullscreen();
  if (SCROLL_KEYS.includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  app.keys.add(e.code);

  // these apply everywhere
  if (e.code === 'KeyG') {
    app.view.setQuality(app.view.quality === 'high' ? 'low' : 'high');
    app.autoQuality = false;
    app.toast('Graphics: ' + (app.view.quality === 'high' ? 'high (shadows)' : 'low (faster)'));
  }
  if (e.code === 'KeyM') app.toast(app.audio.toggleMute() ? 'Sound off' : 'Sound on');
  // the rest is handled by the screen currently shown
  app.key(e);
});
window.addEventListener('keyup', (e) => app.keys.delete(e.code));
window.addEventListener('blur', () => app.keys.clear());
window.addEventListener('pointerdown', () => { app.audio.unlock(); goFullscreen(); });

// ------------------------------------------------------------------ full screen
// The browser only allows going full screen after a click / keypress,
// so we try it on every interaction until we are in full screen.
function isFullscreen(): boolean {
  // F11 in the browser does not set fullscreenElement, but the window is then as big as the monitor
  return !!document.fullscreenElement || (window.innerHeight >= screen.height - 2 && window.innerWidth >= screen.width - 2);
}
function goFullscreen() {
  if (isFullscreen() || !document.documentElement.requestFullscreen) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { /* without an interaction the browser will not allow it */ });
}
function updateFsHint() { $('fs-hint').style.display = isFullscreen() ? 'none' : ''; }
document.addEventListener('fullscreenchange', updateFsHint);
window.addEventListener('resize', updateFsHint);
updateFsHint();

// ------------------------------------------------------------------ the main loop
let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (dt > 0) app.frame(dt);
}
requestAnimationFrame(frame);

// for debugging from the browser console: fbc.sim, fbc.view, fbc.session.players, fbc.show('track')…
(window as unknown as Record<string, unknown>).fbc = app;
