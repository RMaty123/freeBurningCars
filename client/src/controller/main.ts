/**
 * Free Burning Cars – the controller (phone).
 * In a race: the throttle is held by the game itself, buttons FIRE 1 (gun), DRIFT, FIRE 2 (rocket), LEFT, BRAKE, RIGHT.
 * The second control type ("tilt"): LEFT/RIGHT disappear, you steer by tilting the phone like a wheel
 * (see the "tilt steering" block below) and the pad has only FIRE 1 | FIRE 2 on top and DRIFT | BRAKE below.
 * In a menu (track picker…): LEFT / SELECT / RIGHT / back – what is being picked is said by the screen (HostMsg.menu).
 * Car and weapon picking (FIRE 1): the same screen – a bar (back | name | confirm) and a grid;
 * the catalogue with previews is sent by the screen. Tap to pick, the CONFIRM button confirms.
 * Button states are sent to the screen over Socket.IO.
 */
import { io } from 'socket.io-client';
import { packInput, type CtrlMsg, type HostMsg, type InputState, type Phase, type PickKind } from '../shared/protocol';
import { keepScreenAwake } from '../shared/wakeLock';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function store(key: string, value?: string): string {
  try {
    if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key) ?? '';
  } catch { return value ?? ''; }
}

const pid = store('fbc-pid') || store('fbc-pid', Math.random().toString(36).slice(2) + Date.now().toString(36));
// so the phone does not switch its screen off during a race
keepScreenAwake();

const params = new URLSearchParams(location.search);
const nameEl = $<HTMLInputElement>('name');
nameEl.value = store('fbc-name');
// the room code is never typed in – it either comes from the QR code or the only running game is used
let room = (params.get('room') ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

const socket = io({ transports: ['websocket', 'polling'] });
let joined = false;
let phase: Phase = 'lobby';
let isMaster = false;
let retryTimer = 0;

// ------------------------------------------------------------------ screens
type ScreenId = 's-join' | 's-lobby' | 's-menu' | 's-cars' | 's-pad' | 's-results';
function show(id: ScreenId) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('active', s.id === id);
  // 'landscape' = screens for landscape only (in portrait a prompt to turn the phone is shown)
  document.body.classList.toggle('landscape', id === 's-pad' || id === 's-menu' || id === 's-cars');
  // 'playing' = screens with buttons across the whole area (no finger-scrolling the page)
  document.body.classList.toggle('playing', id === 's-pad' || id === 's-menu');
  if (id !== 's-pad') resetInput();
  // on entering a race, remember how the player holds the phone (and try to start the sensor in case it waits for a touch)
  if (id === 's-pad') { void tiltEnable(false); tiltZeroNow(); if (!engineOn) setEngine(true); }
}

function send(m: CtrlMsg) { socket.emit('ctrl:msg', m); }

function join(auto = false) {
  const name = (nameEl.value.trim() || 'PLAYER').toUpperCase().slice(0, 12);
  store('fbc-name', name);
  $('join-err').textContent = auto ? '' : 'Connecting…';
  if (!socket.connected) socket.connect(); // after "Leave the game" the socket is disconnected (the message waits in the queue)
  socket.emit('ctrl:join', { room, pid, name }, (r: { ok: boolean; error?: string; room?: string }) => {
    if (r.ok) {
      room = r.room ?? room; // so that after a dropout we come back to the same game
      joined = true;
      $('menu-btn').hidden = false;
      armBack();
      $('offline').hidden = true;
      clearInterval(retryTimer); retryTimer = 0;
      $('join-err').textContent = '';
      if (document.querySelector('.screen.active')?.id === 's-join') show('s-lobby');
    } else if (!joined) {
      $('join-err').textContent = r.error ?? 'Could not connect.';
    }
  });
}

// ------------------------------------------------------------------ full screen
// The browser only allows it in response to a touch. Until the player leaves it themselves, we try to enter it on every touch.
// Once they switch it off (menu, Back gesture, system bar), we stop forcing it – it can be switched on again from the menu.
// iPhone (Safari) cannot do full screen for pages – there "Add to Home Screen" helps (manifest + apple meta in the HTML).
type FsDoc = Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };
const fsDoc = document as FsDoc;
const fsSupported = !!(document.documentElement.requestFullscreen || (document.documentElement as FsEl).webkitRequestFullscreen);
const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
let autoFs = true;
const isFs = () => !!(fsDoc.fullscreenElement || fsDoc.webkitFullscreenElement);

function goFullscreen() {
  if (isFs() || standalone) return;
  const el = document.documentElement as FsEl;
  try {
    if (el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: 'hide' })
        .then(() => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
        .catch(() => { /* not allowed – will be tried on the next touch */ });
    } else el.webkitRequestFullscreen?.();
  } catch { /* never mind */ }
}
function exitFullscreen() {
  try {
    if (document.exitFullscreen && fsDoc.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else fsDoc.webkitExitFullscreen?.();
  } catch { /* never mind */ }
}
function updateFsButton() {
  const b = $('m-fs');
  b.hidden = !fsSupported || standalone;
  b.textContent = isFs() ? 'EXIT FULL SCREEN' : 'FULL SCREEN';
}
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) {
  document.addEventListener(ev, () => {
    if (!isFs()) autoFs = false; // the player left it themselves → stop forcing it
    updateFsButton();
  });
}
// pointerup/touchend/click are the "activation" events across browsers (pointerdown on touch is not)
const onTouch = () => {
  if (autoFs) goFullscreen();
  if (joined) armBack();
};
for (const ev of ['pointerup', 'touchend', 'click']) document.addEventListener(ev, onTouch, { passive: true });

// ------------------------------------------------------------------ menu + the Back button
// We push one "fake" step into the history. Back consumes it and opens the menu instead of leaving the page.
function armBack() {
  if ((history.state as { fbc?: string } | null)?.fbc !== 'menu') history.pushState({ fbc: 'menu' }, '');
}
window.addEventListener('popstate', () => {
  if (!joined) return;
  openMenu();
  armBack();
});

function openMenu() {
  resetInput();
  updateFsButton();
  $('menu').hidden = false;
}
function closeMenu() { $('menu').hidden = true; }

function leave() {
  closeMenu();
  joined = false;
  clearInterval(retryTimer); retryTimer = 0;
  resetInput();
  socket.disconnect();
  $('menu-btn').hidden = true;
  $('offline').hidden = true;
  autoFs = false;
  exitFullscreen();
  // after a page reload, do not reconnect automatically
  history.replaceState(null, '', location.pathname);
  show('s-join');
  $('join-err').textContent = 'You left the game. You can join again with the button below.';
}

// ------------------------------------------------------------------ PC mode (the P key)
/**
 * A controller opened on a computer has a keyboard and a big screen, so it does not have to make do
 * with six buttons: P swaps this page for the screen page in mirror mode (see screen/mirrorClient.ts).
 * It is the same picture as the main computer, driven by the keyboard – the identity (pid, name) is
 * kept in localStorage, so the player keeps their slot when switching between the two.
 */
function goPcMode() {
  const name = (nameEl.value.trim() || 'PLAYER').toUpperCase().slice(0, 12);
  store('fbc-name', name);
  location.href = '/?pc=1' + (room ? `&room=${room}` : '');
}
window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyP' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  // while typing a name the letter belongs to the field
  if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
  e.preventDefault();
  goPcMode();
});

$('menu-btn').addEventListener('click', openMenu);
$('m-resume').addEventListener('click', closeMenu);
$('m-fs').addEventListener('click', () => {
  if (isFs()) { autoFs = false; exitFullscreen(); }
  else { autoFs = true; goFullscreen(); }
  closeMenu();
});
$('m-pc').addEventListener('click', goPcMode);
$('m-leave').addEventListener('click', leave);

$('join').addEventListener('click', () => {
  autoFs = true;
  goFullscreen();
  join();
});
nameEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { nameEl.blur(); join(); } });

function rejoinLoop() {
  if (!joined) return;
  $('offline').hidden = false;
  if (!retryTimer) retryTimer = window.setInterval(() => join(true), 1500);
}

socket.on('connect', () => { if (joined) join(true); });
socket.on('disconnect', () => { if (joined) $('offline').hidden = false; });
updateFsButton();
socket.on('host:gone', rejoinLoop);
socket.on('host:back', () => join(true));

// ------------------------------------------------------------------ messages from the screen
/**
 * Shrinks the type until the text fits its box (so long track names are not cut off).
 * It is measured after rendering – in a hidden screen elements have zero width.
 */
function fitText(el: HTMLElement) {
  requestAnimationFrame(() => {
    el.style.fontSize = '';
    if (!el.clientWidth) return;
    const base = parseFloat(getComputedStyle(el).fontSize);
    for (let i = 1; i <= 10 && el.scrollWidth > el.clientWidth + 1; i++) {
      el.style.fontSize = `${base * (1 - i * 0.07)}px`;
    }
  });
}

socket.on('host:msg', (m: HostMsg) => {
  if (m.type === 'state') {
    phase = m.phase;
    isMaster = m.master;
    document.documentElement.style.setProperty('--pc', m.color);
    $('l-name').textContent = m.name;
    $('l-slot').textContent = 'player ' + (m.slot + 1);
    $('l-laps').textContent = String(m.laps);
    $('l-bots').textContent = m.bots ? String(m.bots) : 'none';
    setTiltMode(m.tilt);
    // braking assist: offered only with cheats on, and every player switches it on for themselves
    $('p-assist').hidden = !m.cheats;
    $('p-assist-val').textContent = m.assist ? 'ON' : 'OFF';
    $('p-assist').classList.toggle('on', m.assist);
    if (!m.cheats && !m.open) { $('b-engine').hidden = true; if (!engineOn) setEngine(true); } // without cheats off the test ground the engine always runs
    $('t-name').textContent = m.name;
    $('master-box').style.display = m.master && !m.waiting ? '' : 'none';
    const wait = $('l-wait');
    wait.style.display = m.master && !m.waiting ? 'none' : '';
    wait.textContent = m.waiting ? 'A race is running – you will join the next one.' : 'Wait for the first player to pick a track…';
    $('continue').style.display = m.master ? '' : 'none';
    $('r-wait').style.display = m.master ? 'none' : '';
    if (m.menu) {
      $('mn-title').textContent = m.menu.title;
      $('mn-label').textContent = m.menu.label;
      fitText($('mn-label'));
      // whoever is not picking sees who is picking instead of the details
      $('mn-sub').textContent = m.master ? m.menu.sub : `${m.menu.by} is picking`;
      $('s-menu').classList.toggle('locked', !m.master);
    }
    if (m.phase === 'lobby') show('s-lobby');
    else if (m.phase === 'track') show('s-menu');
    else if (m.phase === 'cars') { pickState('car', m.carIdx, m.ready, m.master, m.name); show('s-cars'); }
    else if (m.phase === 'guns') { pickState('gun', m.gunIdx, m.ready, m.master, m.name); show('s-cars'); }
    else if (m.phase === 'secs') { pickState('sec', m.secIdx, m.ready, m.master, m.name, m.secIdx2, m.secSlots); show('s-cars'); }
    else if (m.phase === 'results') show('s-results');
    else show('s-pad');
  } else if (m.type === 'hud') {
    $('p-pos').textContent = String(m.pos);
    $('p-total').textContent = '/' + m.total;
    // on the test ground there are no laps – instead of a counter there are wrecked cars
    document.body.classList.toggle('free', m.kills !== undefined);
    const lapBox = $('p-lap').parentElement as HTMLElement;
    if (m.kills === undefined) { lapBox.innerHTML = 'LAP <b id="p-lap"></b>'; $('p-lap').textContent = `${m.lap}/${m.laps}`; }
    else { lapBox.innerHTML = 'WRECKED <b id="p-lap"></b>'; $('p-lap').textContent = String(m.kills); }
    $('p-hp').style.transform = `scaleX(${m.hp})`;
    $('p-nitro').style.transform = `scaleX(${m.nitro})`;
    // FIRE 2: with one weapon the whole button, with two it splits (first on the left, second on the right)
    secSplit = m.sec2 !== undefined;
    $('b-sec').classList.toggle('split', secSplit);
    // a planted C4 reads SET instead of a round count: the magazine may be empty, but the press still
    // has something to do – and any spares from the crates are shown next to it
    const count = (n: number, set: boolean) => (set ? (n > 0 ? ' SET ×' + n : ' SET') : ' ×' + n);
    const setA = m.sec === 'c4' && !!m.set;
    const setB = m.sec2 === 'c4' && !!m.set;
    if (secSplit) {
      $('sec-ammo-a').textContent = SEC_LABEL[m.sec] + count(m.ammo, setA);
      $('sec-ammo-b').textContent = SEC_LABEL[m.sec2!] + count(m.ammo2 ?? 0, setB);
      $('sec-a').classList.toggle('empty', m.ammo === 0 && !setA);
      $('sec-b').classList.toggle('empty', (m.ammo2 ?? 0) === 0 && !setB);
      $('b-sec').classList.remove('empty');
    } else {
      $('sec-ammo').textContent = SEC_LABEL[m.sec] + count(m.ammo, setA);
      $('b-sec').classList.toggle('empty', m.ammo === 0 && !setA);
    }
    const chg = $('fire-chg');
    const lvl = m.beam > 0 ? m.beam : m.charge;
    chg.classList.toggle('on', lvl > 0.001);
    chg.classList.toggle('fire', m.beam > 0);
    chg.style.transform = `scaleX(${lvl})`;
    // the engine switch belongs to a live car only – on a wreck it would just lie across the caption
    $('b-engine').hidden = !m.engineSw || m.dead || m.finished;
    $('p-assist').classList.toggle('now', !!m.braking); // lit exactly while the assist is braking
    // The engine state is held by the screen (it sends it back after a respawn, say), but right after a tap
    // what the player just pressed wins – otherwise an older message "in flight" would briefly overwrite the caption.
    if (m.engine !== engineOn && performance.now() - engineTapAt > 700) showEngine(m.engine);
    const ov = $('pad-overlay');
    ov.classList.toggle('show', m.dead || m.finished);
    ov.classList.toggle('fin', m.finished);
    ov.textContent = m.finished ? `FINISH · PLACE ${m.pos}` : m.dead ? 'WRECKED!' : '';
  } else if (m.type === 'catalog') {
    catalogItem(m);
  } else if (m.type === 'pong') {
    pingShow(performance.now() - m.t);
  } else if (m.type === 'buzz') {
    try { navigator.vibrate?.(m.ms); } catch { /* iPhones cannot vibrate */ }
  } else if (m.type === 'kicked') {
    joined = false;
    closeMenu();
    $('menu-btn').hidden = true;
    show('s-join');
    $('join-err').textContent = m.reason;
  }
});

// ------------------------------------------------------------------ lobby buttons
const tap = (id: string, fn: () => void) => $(id).addEventListener('click', fn);
const vibe = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* iPhones cannot vibrate */ } };
tap('laps-dec', () => send({ type: 'laps', dir: -1 }));
tap('laps-inc', () => send({ type: 'laps', dir: 1 }));
tap('bots-dec', () => send({ type: 'bots', dir: -1 }));
tap('bots-inc', () => send({ type: 'bots', dir: 1 }));
tap('start', () => send({ type: 'select' }));
tap('p-assist', () => send({ type: 'assist' }));
tap('tilt-allow', () => { tiltDenied = false; void tiltEnable(true); });
tap('t-zero', () => { tiltZeroNow(); vibe(30); });
tap('b-engine', () => setEngine(!engineOn));
tap('continue', () => send({ type: 'select' }));

// ------------------------------------------------------------------ menu (track picker…)
tap('mn-left', () => send({ type: 'nav', dir: -1 }));
tap('mn-right', () => send({ type: 'nav', dir: 1 }));
tap('mn-select', () => send({ type: 'select' }));
tap('mn-back', () => send({ type: 'back' }));

// ------------------------------------------------------------------ picking a car and a weapon
// Both look and work the same, only the grid and the heading differ.
type CatalogMsg = Extract<HostMsg, { type: 'catalog' }>;
const KINDS: PickKind[] = ['car', 'gun', 'sec'];
/** what the secondary weapon is called on the FIRE 2 button */
const SEC_LABEL: Record<string, string> = {
  rocket: 'rockets', mine: 'mines', ball: 'balls', hook: 'hook', repair: 'repair', nitro: 'nitro',
  shield: 'shield', block: 'blocker', cloak: 'invisible', c4: 'C4',
};
const GRID: Record<PickKind, string> = { car: 'cs-grid', gun: 'gs-grid', sec: 'ss-grid' };
const TITLE: Record<PickKind, string> = { car: 'PICK YOUR CAR', gun: 'PICK WEAPON · FIRE 1', sec: 'PICK WEAPON · FIRE 2' };
const catalog: Record<PickKind, CatalogMsg[]> = { car: [], gun: [], sec: [] };
const picked: Record<PickKind, number> = { car: 0, gun: 0, sec: 0 };
/** the second FIRE 2 weapon (cars with two slots only), -1 = none */
let picked2 = -1;
/** how many FIRE 2 weapons the chosen car carries */
let secSlots = 1;
let pickKind: PickKind = 'car'; // what is being picked right now
let pickReady = false;          // confirmed already?

/** The chosen FIRE 2 weapons in the order the player tapped them. */
function secPicks(): number[] {
  return picked2 >= 0 ? [picked.sec, picked2] : [picked.sec];
}

/** One catalogue entry arrived (or changed) → create / update its tile. */
function catalogItem(m: CatalogMsg) {
  const list = catalog[m.kind];
  list[m.idx] = m;
  list.length = m.total;
  const grid = $(GRID[m.kind]);
  let tile = grid.querySelector<HTMLElement>(`[data-i="${m.idx}"]`);
  if (!tile) {
    tile = document.createElement('button');
    tile.className = 'tile';
    tile.dataset.i = String(m.idx);
    tile.innerHTML = '<img alt="" /><span></span>';
    tile.addEventListener('click', () => {
      if (pickReady || pickKind !== m.kind) return;
      // highlight right away (the screen confirms it with a state message straight after); with two slots the weapons toggle
      if (m.kind === 'sec' && secSlots > 1) {
        const cur = secPicks();
        const at = cur.indexOf(m.idx);
        if (at >= 0) { const rest = cur.filter((x) => x !== m.idx); picked.sec = rest[0] ?? m.idx; picked2 = -1; }
        else if (cur.length < 2) { if (cur.length === 0) picked.sec = m.idx; else picked2 = m.idx; }
        else { picked.sec = cur[1]; picked2 = m.idx; }
      } else {
        picked[m.kind] = m.idx;
      }
      renderPick();
      send({ type: 'pick', idx: m.idx });
    });
    // keep the tiles in index order, even if the messages arrive out of order
    const after = [...grid.children].find((c) => Number((c as HTMLElement).dataset.i) > m.idx);
    grid.insertBefore(tile, after ?? null);
  }
  (tile.querySelector('img') as HTMLImageElement).src = m.img;
  (tile.querySelector('span') as HTMLElement).textContent = m.name;
  for (const c of [...grid.children]) if (Number((c as HTMLElement).dataset.i) >= m.total) c.remove();
  grid.classList.toggle('few', m.total <= 6);
  renderPick();
}

function pickState(kind: PickKind, idx: number, ready: boolean, master: boolean, name: string, idx2 = -1, slots = 1) {
  pickKind = kind;
  picked[kind] = idx;
  if (kind === 'sec') { picked2 = idx2; secSlots = slots; }
  pickReady = ready;
  $('cs-player').textContent = name;
  $('cs-what').textContent = TITLE[kind];
    // only the first player can ask for a step back
  $('cs-back').style.visibility = master ? 'visible' : 'hidden';
  renderPick();
}

function renderPick() {
  const kind = pickKind;
  for (const k of KINDS) $(GRID[k]).hidden = k !== kind;
  const two = kind === 'sec' && secSlots > 1;
  const sel = two ? secPicks() : [picked[kind]];
  for (const t of $(GRID[kind]).children) t.classList.toggle('on', sel.includes(Number((t as HTMLElement).dataset.i)));
    // after confirming, the catalogue locks: the other tiles grey out and CONFIRM becomes CHANGE
  $('s-cars').classList.toggle('locked', pickReady);
    // one weapon is enough to confirm; the second slot stays on offer until the race starts
  const full = sel.length >= 1;
  $('cs-confirm').hidden = pickReady;
  $('cs-confirm').classList.toggle('off', !full);
  $('cs-change').hidden = !pickReady;
  const names = sel.map((i) => catalog[kind][i]?.name).filter(Boolean);
  const label = $('cs-carname');
  label.classList.toggle('two', names.length > 1);
  label.textContent = names.length
    ? (pickReady ? '✔ ' : '') + names.join(' + ') + (two && names.length < 2 ? ' · you may add one more' : '')
    : '—';
    // let the FIRE buttons show what you are running
  const gun = catalog.gun[picked.gun];
  if (gun) $('fire-name').textContent = gun.name.toLowerCase();
  const sec = catalog.sec[picked.sec];
  if (sec) $('sec-ammo').textContent = sec.name.toLowerCase();
}

tap('cs-confirm', () => {
  // one weapon is enough – the second slot is there to be used, not to be filled in
  if (pickKind === 'sec' && !secPicks().length) return;
  pickReady = true; renderPick(); send({ type: 'ready', on: true });
});
tap('cs-change', () => { pickReady = false; renderPick(); send({ type: 'ready', on: false }); });
tap('cs-back', () => send({ type: 'back' }));

// ------------------------------------------------------------------ tilt steering (gyroscope)
/*
 * How it works:
 *  1) sensor   – 'deviceorientation' gives beta/gamma; from the screen rotation (screen.orientation.angle)
 *                we pick the angle by which the phone is rotated around the viewing axis (like a wheel).
 *  2) zero     – on switching on (and with the LEVEL button or at the start of a race) we remember how the player
 *                holds the phone; only the deviation from this zero counts, so it makes no difference whether it lies flat or upright.
 *  3) curve    – inside the dead zone (5°) there is no steering at all (steady hands), TILT_FULL = 46° is full lock
 *                and in between a power curve with a gentler middle. The range is fixed, it is not configurable:
 *                46° is just right for making small corrections on the sofa at home
 *                while not having to wave the phone around.
 *  4) smoothing – an adaptive filter (à la "1€"): when the phone lies still it smooths hard (steady hands),
 *                as soon as you move it, it opens up and barely lags. A fixed filter would either hiss or lag.
 *  5) sending  – computed right in the sensor handler (no waiting for a timer), the value is rounded
 *                to 0.02 and sent only on change – one small packet, at most as often as the sensor ticks.
 *  6) fallback – if nothing arrives from the sensor within 1.8 s (permission refused, no HTTPS, an old phone),
 *                the controller falls back to buttons on its own and says why.
 */
const TILT_FULL = 46;       // how many degrees of tilt mean full lock (fixed)
const TILT_DEAD = 5;        // dead zone around zero (°) – steady hands do not count
const TILT_CURVE = 1.47;    // the exponent of the mapping: gentle in the middle, quick at the edges
// What the sent value is rounded to. A packet carries 201 wheel positions (0–200), so let all of them
// be used – a finer step does not cost a single byte more and the simulation can hear it.
const TILT_STEP = 1 / 100;
const TILT_CUT = 2.5;       // Hz – the filter cutoff at rest (stronger smoothing)
const TILT_BETA = 0.06;     // how much the filter opens up per °/s of movement
const TILT_DCUT = 1.0;      // Hz – smoothing of the speed estimate

let tiltMode = false;       // the control type chosen on the screen
let tiltLive = false;       // the sensor really is sending data
let tiltListening = false;
let tiltRaw = 0;            // the last angle from the sensor (°)
let tiltZero = 0;           // the levelled zero
let tiltVal = 0;            // the smoothed output -1…1
let tiltSeen = 0;           // time of the last sample
let oeAng = 0, oeVel = 0, oeT = 0, oeReady = false; // state of the adaptive filter
let tiltDenied = false;      // sensor permission refused – do not try again on every tap

type OrientEvt = DeviceOrientationEvent;
type PermDOE = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

/** The angle the phone is rotated around the viewing axis, converted for the screen orientation. */
function tiltAngle(e: OrientEvt): number | null {
  if (e.beta == null || e.gamma == null) return null;
  const a = screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0;
  if (a === 90) return e.beta;
  if (a === 270 || a === -90) return -e.beta;
  if (a === 180) return -e.gamma;
  return e.gamma;
}

/** Adaptive filter: smooths at rest, passes the signal almost without lag while moving. */
function tiltFilter(raw: number, dt: number): number {
  const a = (cut: number) => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
  if (!oeReady) { oeReady = true; oeAng = raw; oeVel = 0; return raw; }
  const vel = (raw - oeAng) / dt;
  oeVel += a(TILT_DCUT) * (vel - oeVel);
  oeAng += a(TILT_CUT + TILT_BETA * Math.abs(oeVel)) * (raw - oeAng);
  return oeAng;
}

function onOrient(e: OrientEvt) {
  const ang = tiltAngle(e);
  if (ang == null) return;
  const now = performance.now();
  if (!tiltSeen) { tiltZero = ang; oeReady = false; tiltNote('', ''); }
  const dt = Math.min(0.1, Math.max(0.004, (now - oeT) / 1000 || 0.016));
  oeT = now;
  tiltSeen = now;
  tiltRaw = ang;
  if (!tiltLive) { tiltLive = true; applyPad(); tiltNote('tilt on ✓', 'ok'); }
  // the value is computed and sent right here – no timer between the sensor and the network
  const d = tiltFilter(ang, dt) - tiltZero; // the steering direction is fixed, it does not toggle
  const mag = Math.min(1, Math.max(0, Math.abs(d) - TILT_DEAD) / (TILT_FULL - TILT_DEAD));
  tiltVal = Math.sign(d) * Math.pow(mag, TILT_CURVE);
  const q = Math.round(tiltVal / TILT_STEP) * TILT_STEP;
  if (q !== input.s) {
    input.s = q;
    flush(false);
    $('t-bubble').style.transform = `translateX(${(q * 230).toFixed(1)}%)`;
  }
}

function tiltNote(text: string, cls: 'ok' | 'bad' | '') {
  const l = $('tilt-note'), p = $('t-note');
  l.textContent = text; l.className = 'wait ' + cls;
  p.textContent = cls === 'bad' ? text : '';
  $('tilt-allow').hidden = tiltLive; // with the sensor running there is nothing to allow
}

function tiltFail(why: string) {
  tiltLive = false;
  tiltListening = false;
  window.removeEventListener('deviceorientation', onOrient);
  input.s = 0;
  tiltNote(why + ' Back to buttons.', 'bad');
  applyPad();
}

/** Starts listening to the sensor. On iOS this only works in response to a touch, hence fromTap. */
async function tiltEnable(fromTap: boolean) {
  if (!tiltMode || tiltListening) return;
  const DOE = window.DeviceOrientationEvent as PermDOE | undefined;
  if (!DOE) { tiltFail('This phone cannot read tilt.'); return; }
  if (typeof DOE.requestPermission === 'function') {
    // the browser has to ask for permission and may only do so after a touch
    if (!fromTap) { tiltNote('Tap ENABLE TILT – the phone will ask for permission.', ''); return; }
    try {
      if (await DOE.requestPermission() !== 'granted') { tiltDenied = true; tiltFail('Access to the motion sensors is blocked.'); return; }
    } catch { tiltFail('Could not request sensor access.'); return; }
  }
  tiltListening = true;
  tiltSeen = 0;
  window.addEventListener('deviceorientation', onOrient);
  tiltNote('starting tilt…', '');
  setTimeout(() => {
    if (tiltListening && !tiltSeen) {
      tiltFail(window.isSecureContext ? 'The phone is not sending tilt.' : 'The browser only allows tilt over HTTPS.');
    }
  }, 1800);
}

/** Remembers how the player is holding the phone right now – steering is measured from this position. */
function tiltZeroNow() {
  if (!tiltLive) return;
  tiltZero = tiltRaw;
  tiltVal = 0;
  oeReady = false; // the filter starts from the new position so the zero is not dragged from the old state
}

// ------------------------------------------------------------------ engine switch (test ground)
let engineOn = true;
let engineTapAt = 0;
/** Only the button caption – it sends nothing (also used for a message from the screen). */
function showEngine(on: boolean) {
  engineOn = on;
  const el = $('b-engine');
  el.classList.toggle('off', !on);
  (el.querySelector('b') as HTMLElement).textContent = on ? 'STOP' : 'START';
}
function setEngine(on: boolean) {
  engineTapAt = performance.now();
  showEngine(on);
  send({ type: 'engine', on });
  vibe(25);
}

function setTiltMode(on: boolean) {
  // the steering type is set on the PC only (the T key) – the controller just receives it
  $('tilt-box').hidden = !on;
  if (on === tiltMode) { if (on) void tiltEnable(false); return; }
  tiltMode = on;
  if (on) void tiltEnable(false);
  else {
    tiltListening = false;
    tiltLive = false;
    window.removeEventListener('deviceorientation', onOrient);
    tiltNote('', '');
  }
  applyPad();
}

/** The pad has two shapes: the classic one (6 buttons) and the tilt one (4 buttons + a gauge). */
function applyPad() {
  pad.classList.toggle('tilt', tiltOn());
  padBox = null; // a different button layout = measure again on the next touch
  resetInput();
}

/** Are we on tilt? (Only when the screen wants it and the sensor really is sending data.) */
function tiltOn(): boolean {
  return tiltMode && tiltLive;
}

// watchdog: if the sensor goes quiet (screen off, permission refused), fall back to buttons
setInterval(() => {
  if (tiltOn() && performance.now() - tiltSeen > 1500) tiltFail('The sensor stopped sending tilt.');
}, 500);

// ------------------------------------------------------------------ controls (multi-touch)
type Key = 'f' | 'd' | 'r' | 'r2' | 'left' | 'b' | 'right';
/** are we driving a car with two FIRE 2 weapons? (the button is then split in half) */
let secSplit = false;
const input: InputState = { s: 0, b: 0, f: false, r: false, r2: false, d: false };
let lastSent = -1;
let lastSentAt = 0;
const pointers = new Map<number, { x: number; y: number }>();
const pad = $('pad');
// order = a 3 × 2 grid: FIRE 1 | DRIFT | FIRE 2 on top, LEFT | BRAKE | RIGHT below
const btns: { el: HTMLElement; key: Key }[] = [
  { el: $('b-fire'), key: 'f' }, { el: $('b-drift'), key: 'd' }, { el: $('b-sec'), key: 'r' },
  { el: $('b-left'), key: 'left' }, { el: $('b-brake'), key: 'b' }, { el: $('b-right'), key: 'right' },
];

/** The tilt pad has four quadrants: FIRE 1 | FIRE 2 on top, DRIFT | BRAKE below. */
const TILT_KEYS: Key[] = ['f', 'r', 'd', 'b'];

/**
 * Button sizes are read from the layout, which forces the browser to recompute the page. While a finger
 * is dragging that would happen several times a frame, so we keep them and refresh them only on a new touch,
 * a phone rotation or a change of the pad shape.
 */
let padBox: DOMRect | null = null;
let btnBox: DOMRect[] = [];
/** the vertical divider of the split FIRE 2 button */
function secMid(): number {
  const r = btnBox[2] ?? $('b-sec').getBoundingClientRect();
  return r.left + r.width / 2;
}
function measurePad() {
  padBox = pad.getBoundingClientRect();
  btnBox = btns.map((b) => b.el.getBoundingClientRect());
}
window.addEventListener('resize', () => { padBox = null; });
window.addEventListener('orientationchange', () => { padBox = null; });

function recompute() {
  const down: Record<Key, boolean> = { f: false, d: false, r: false, r2: false, left: false, b: false, right: false };
  if (!padBox) measurePad();
  const box = padBox!;
  if (tiltOn()) {
    // the boundary runs through the middle of the gap between the rows, so there is no dead spot anywhere
    const rowY = (btnBox[0].bottom + btnBox[1].top) / 2, colX = box.left + box.width / 2;
    for (const p of pointers.values()) {
      if (p.y < box.top) continue;
      const key = TILT_KEYS[(p.y < rowY ? 0 : 2) + (p.x < colX ? 0 : 1)];
      down[key === 'r' && secSplit && p.x > secMid() ? 'r2' : key] = true;
    }
    // input.s holds the tilt, the buttons have no say in steering
  } else {
    const rects = btnBox;
    // the column and row boundaries lie in the middle of the gaps, so there is no dead spot between buttons
    const colA = (rects[0].right + rects[1].left) / 2, colB = (rects[1].right + rects[2].left) / 2;
    const rowY = (rects[1].bottom + rects[4].top) / 2;
    for (const p of pointers.values()) {
      if (p.y < box.top) continue;
      const col = p.x < colA ? 0 : p.x < colB ? 1 : 2;
      const row = p.y < rowY ? 0 : 1;
      const key = btns[row * 3 + col].key;
      down[key === 'r' && secSplit && p.x > secMid() ? 'r2' : key] = true;
    }
    input.s = (down.right ? 1 : 0) - (down.left ? 1 : 0);
  }
  input.b = down.b ? 1 : 0;
  input.f = down.f; input.r = down.r; input.r2 = down.r2; input.d = down.d;
  // on a split FIRE 2 only the pressed half lights up, not the whole button
  btns.forEach((b) => b.el.classList.toggle('on', b.key === 'r' && secSplit ? false : down[b.key]));
  if (secSplit) {
    $('sec-a').classList.toggle('on', down.r);
    $('sec-b').classList.toggle('on', down.r2);
  }
  flush(false);
}

function flush(force: boolean) {
  if (!joined || (phase !== 'race' && phase !== 'countdown')) return;
  // the whole controller state is a single number – nothing is stringified and the packet is a few bytes
  const n = packInput(input);
  if (!force && n === lastSent) return;
  lastSent = n;
  lastSentAt = performance.now();
  socket.volatile.emit('i', n);
}

function resetInput() {
  pointers.clear();
  input.s = 0; input.b = 0; input.f = false; input.r = false; input.r2 = false; input.d = false;
  tiltVal = 0;
  btns.forEach((b) => b.el.classList.remove('on'));
  $('sec-a').classList.remove('on');
  $('sec-b').classList.remove('on');
  lastSent = packInput(input);
  if (joined) socket.emit('i', lastSent); // released buttons must always be delivered
}

pad.addEventListener('pointerdown', (e) => {
  // LEVEL / ⇄ in the middle are normal buttons, not part of the wheel
  if ((e.target as HTMLElement).closest('.tilt-ui, .padbtn')) return;
  e.preventDefault();
  if (!pointers.size) measurePad(); // first finger on the pad: measure again, the layout may have changed
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  recompute();
});
pad.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  p.x = e.clientX; p.y = e.clientY;
  recompute();
});
const up = (e: PointerEvent) => { pointers.delete(e.pointerId); recompute(); };
pad.addEventListener('pointerup', up);
pad.addEventListener('pointercancel', up);
pad.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') up(e); });

// iOS only releases the sensors after a tap – we try it on the first touch anywhere
document.addEventListener('pointerdown', () => { if (tiltMode && !tiltListening && !tiltDenied) void tiltEnable(true); }, { capture: true });

// Insurance against a lost packet – and it also keeps the phone's Wi-Fi radio "warm".
// When the controller goes quiet for a while, the phone puts the radio to sleep and the next packet waits for it to wake (tens of ms).
setInterval(() => { if (performance.now() - lastSentAt > 35) flush(true); }, 20);

// ------------------------------------------------------------------ latency measurement (ping)
let pingAvg = 0;
function pingShow(ms: number) {
  pingAvg = pingAvg ? pingAvg * 0.7 + ms * 0.3 : ms;
  const el = $('p-ping');
  el.hidden = false;
  el.textContent = Math.round(pingAvg) + ' ms';
  el.className = 'tb-ping' + (pingAvg > 80 ? ' bad' : pingAvg > 35 ? ' mid' : '');
}
setInterval(() => {
  if (joined && (phase === 'race' || phase === 'countdown')) send({ type: 'ping', t: performance.now() });
}, 1000);

// no zooming, text selection or context menu while playing
for (const ev of ['contextmenu', 'gesturestart', 'dblclick']) document.addEventListener(ev, (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => { if (document.body.classList.contains('playing')) e.preventDefault(); }, { passive: false });
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') resetInput(); });

// we already know the name (from last time) → connect right away so nothing has to be tapped
if (nameEl.value) socket.once('connect', () => join(true));
