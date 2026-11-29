/**
 * Free Burning Cars – ovladač (telefon).
 * V závodě: plyn drží hra sama, tlačítka FIRE 1 (kulomet), DRIFT, FIRE 2 (raketa), LEFT, BRAKE, RIGHT.
 * Druhý typ hry ("náklon"): LEFT/RIGHT zmizí, zatáčí se nakláněním telefonu jako volantem
 * (viz blok "zatáčení náklonem" níž) a pad má jen FIRE 1 | FIRE 2 nahoře a DRIFT | BRAKE dole.
 * V menu (výběr tratě…): LEFT / SELECT / RIGHT / zpět – co se vybírá, říká obrazovka (HostMsg.menu).
 * Výběr auta i zbraně (FIRE 1): stejná obrazovka – lišta (zpět | jméno | potvrzení) a mřížka;
 * nabídku s náhledy posílá obrazovka. Ťuknutím vybereš, tlačítkem POTVRDIT potvrdíš.
 * Stav tlačítek se posílá na obrazovku přes Socket.IO.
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
// ať telefon během závodu nezhasne obrazovku
keepScreenAwake();

const params = new URLSearchParams(location.search);
const nameEl = $<HTMLInputElement>('name');
nameEl.value = store('fbc-name');
// kód místnosti se nikde neopisuje – buď přijde z QR kódu, nebo se vezme jediná běžící hra
let room = (params.get('room') ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

const socket = io({ transports: ['websocket', 'polling'] });
let joined = false;
let phase: Phase = 'lobby';
let isMaster = false;
let retryTimer = 0;

// ------------------------------------------------------------------ obrazovky
type ScreenId = 's-join' | 's-lobby' | 's-menu' | 's-cars' | 's-pad' | 's-results';
function show(id: ScreenId) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('active', s.id === id);
  // 'landscape' = obrazovky jen na šířku (v režimu na výšku se ukáže výzva k otočení telefonu)
  document.body.classList.toggle('landscape', id === 's-pad' || id === 's-menu' || id === 's-cars');
  // 'playing' = obrazovky s tlačítky přes celou plochu (žádné posouvání stránky prstem)
  document.body.classList.toggle('playing', id === 's-pad' || id === 's-menu');
  if (id !== 's-pad') resetInput();
  // při vstupu do závodu si zapamatuj, jak hráč drží telefon (a zkus zapnout senzor, kdyby čekal na dotyk)
  if (id === 's-pad') { void tiltEnable(false); tiltZeroNow(); if (!engineOn) setEngine(true); }
}

function send(m: CtrlMsg) { socket.emit('ctrl:msg', m); }

function join(auto = false) {
  const name = (nameEl.value.trim() || 'HRÁČ').toUpperCase().slice(0, 12);
  store('fbc-name', name);
  $('join-err').textContent = auto ? '' : 'Připojuji…';
  if (!socket.connected) socket.connect(); // po "Odejít ze hry" je socket odpojený (zpráva počká ve frontě)
  socket.emit('ctrl:join', { room, pid, name }, (r: { ok: boolean; error?: string; room?: string }) => {
    if (r.ok) {
      room = r.room ?? room; // ať se po výpadku vracíme do té samé hry
      joined = true;
      $('menu-btn').hidden = false;
      armBack();
      $('offline').hidden = true;
      clearInterval(retryTimer); retryTimer = 0;
      $('join-err').textContent = '';
      if (document.querySelector('.screen.active')?.id === 's-join') show('s-lobby');
    } else if (!joined) {
      $('join-err').textContent = r.error ?? 'Nepodařilo se připojit.';
    }
  });
}

// ------------------------------------------------------------------ celá obrazovka
// Prohlížeč ji povolí jen jako reakci na dotyk. Dokud z ní hráč sám neodejde, zkoušíme ji zapnout při každém dotyku.
// Jakmile ji vypne (menu, gesto Zpět, systémová lišta), přestaneme ji vnucovat – zapnout jde zase v menu.
// iPhone (Safari) celou obrazovku pro stránky neumí – tam pomůže "Přidat na plochu" (manifest + apple meta v HTML).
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
        .catch(() => { /* nepovoleno – zkusí se při dalším dotyku */ });
    } else el.webkitRequestFullscreen?.();
  } catch { /* nevadí */ }
}
function exitFullscreen() {
  try {
    if (document.exitFullscreen && fsDoc.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else fsDoc.webkitExitFullscreen?.();
  } catch { /* nevadí */ }
}
function updateFsButton() {
  const b = $('m-fs');
  b.hidden = !fsSupported || standalone;
  b.textContent = isFs() ? 'ZRUŠIT CELOU OBRAZOVKU' : 'CELÁ OBRAZOVKA';
}
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) {
  document.addEventListener(ev, () => {
    if (!isFs()) autoFs = false; // hráč z ní odešel sám → už ji nevnucuj
    updateFsButton();
  });
}
// pointerup/touchend/click jsou podle prohlížečů "aktivační" události (pointerdown u dotyku ne)
const onTouch = () => {
  if (autoFs) goFullscreen();
  if (joined) armBack();
};
for (const ev of ['pointerup', 'touchend', 'click']) document.addEventListener(ev, onTouch, { passive: true });

// ------------------------------------------------------------------ menu + tlačítko Zpět
// Do historie vložíme jeden "falešný" krok. Zpět ho spotřebuje a místo opuštění stránky se otevře menu.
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
  // po obnovení stránky se nepřipojovat automaticky zpět
  history.replaceState(null, '', location.pathname);
  show('s-join');
  $('join-err').textContent = 'Odpojil ses ze hry. Připojit se jde znovu tlačítkem níž.';
}

$('menu-btn').addEventListener('click', openMenu);
$('m-resume').addEventListener('click', closeMenu);
$('m-fs').addEventListener('click', () => {
  if (isFs()) { autoFs = false; exitFullscreen(); }
  else { autoFs = true; goFullscreen(); }
  closeMenu();
});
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

// ------------------------------------------------------------------ zprávy z obrazovky
/**
 * Zmenší písmo, dokud se text vejde do své škatulky (dlouhé názvy tratí se tak neuseknou).
 * Měří se až po vykreslení – ve skryté obrazovce mají prvky nulovou šířku.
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
    $('l-slot').textContent = 'hráč ' + (m.slot + 1);
    $('l-laps').textContent = String(m.laps);
    $('l-bots').textContent = m.bots ? String(m.bots) : 'žádní';
    setTiltMode(m.tilt);
    // pomocné brzdy: nabídnou se jen se zapnutými cheaty a každý hráč si je přepíná sám
    $('p-assist').hidden = !m.cheats;
    $('p-assist-val').textContent = m.assist ? 'ZAP' : 'VYP';
    $('p-assist').classList.toggle('on', m.assist);
    if (!m.cheats && !m.open) { $('b-engine').hidden = true; if (!engineOn) setEngine(true); } // bez cheatů mimo plac motor vždycky jede
    $('t-name').textContent = m.name;
    $('master-box').style.display = m.master && !m.waiting ? '' : 'none';
    const wait = $('l-wait');
    wait.style.display = m.master && !m.waiting ? 'none' : '';
    wait.textContent = m.waiting ? 'Závod právě běží – naskočíš do dalšího.' : 'Čekej, až první hráč vybere trať…';
    $('continue').style.display = m.master ? '' : 'none';
    $('r-wait').style.display = m.master ? 'none' : '';
    if (m.menu) {
      $('mn-title').textContent = m.menu.title;
      $('mn-label').textContent = m.menu.label;
      fitText($('mn-label'));
      // kdo nevybírá, vidí místo podrobností, kdo právě vybírá
      $('mn-sub').textContent = m.master ? m.menu.sub : `vybírá ${m.menu.by}`;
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
    // na testovacím placu se nejezdí na kola – místo počitadla jsou zničená auta
    document.body.classList.toggle('free', m.kills !== undefined);
    const lapBox = $('p-lap').parentElement as HTMLElement;
    if (m.kills === undefined) { lapBox.innerHTML = 'KOLO <b id="p-lap"></b>'; $('p-lap').textContent = `${m.lap}/${m.laps}`; }
    else { lapBox.innerHTML = 'ZNIČENO <b id="p-lap"></b>'; $('p-lap').textContent = String(m.kills); }
    $('p-hp').style.transform = `scaleX(${m.hp})`;
    $('p-nitro').style.transform = `scaleX(${m.nitro})`;
    // FIRE 2: s jednou zbraní celé tlačítko, se dvěma se rozpůlí (vlevo první, vpravo druhá)
    secSplit = m.sec2 !== undefined;
    $('b-sec').classList.toggle('split', secSplit);
    if (secSplit) {
      $('sec-ammo-a').textContent = SEC_LABEL[m.sec] + ' ×' + m.ammo;
      $('sec-ammo-b').textContent = SEC_LABEL[m.sec2!] + ' ×' + (m.ammo2 ?? 0);
      $('sec-a').classList.toggle('empty', m.ammo === 0);
      $('sec-b').classList.toggle('empty', (m.ammo2 ?? 0) === 0);
      $('b-sec').classList.remove('empty');
    } else {
      $('sec-ammo').textContent = SEC_LABEL[m.sec] + ' ×' + m.ammo;
      $('b-sec').classList.toggle('empty', m.ammo === 0);
    }
    const chg = $('fire-chg');
    const lvl = m.beam > 0 ? m.beam : m.charge;
    chg.classList.toggle('on', lvl > 0.001);
    chg.classList.toggle('fire', m.beam > 0);
    chg.style.transform = `scaleX(${lvl})`;
    // vypínač motoru patří jen živému autu – u vraku by jen ležel přes nápis
    $('b-engine').hidden = !m.engineSw || m.dead || m.finished;
    $('p-assist').classList.toggle('now', !!m.braking); // svítí, zrovna když asistent brzdí
    // Stav motoru drží obrazovka (vrací ho třeba po respawnu), ale hned po ťuknutí má přednost
    // to, co hráč zrovna zmáčkl – jinak by starší zpráva "v letu" na chvilku přepsala nápis zpátky.
    if (m.engine !== engineOn && performance.now() - engineTapAt > 700) showEngine(m.engine);
    const ov = $('pad-overlay');
    ov.classList.toggle('show', m.dead || m.finished);
    ov.classList.toggle('fin', m.finished);
    ov.textContent = m.finished ? `CÍL · ${m.pos}. MÍSTO` : m.dead ? 'ZNIČEN!' : '';
  } else if (m.type === 'catalog') {
    catalogItem(m);
  } else if (m.type === 'pong') {
    pingShow(performance.now() - m.t);
  } else if (m.type === 'buzz') {
    try { navigator.vibrate?.(m.ms); } catch { /* iPhone vibrace neumí */ }
  } else if (m.type === 'kicked') {
    joined = false;
    closeMenu();
    $('menu-btn').hidden = true;
    show('s-join');
    $('join-err').textContent = m.reason;
  }
});

// ------------------------------------------------------------------ lobby tlačítka
const tap = (id: string, fn: () => void) => $(id).addEventListener('click', fn);
const vibe = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* iPhone vibrace neumí */ } };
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

// ------------------------------------------------------------------ menu (výběr tratě…)
tap('mn-left', () => send({ type: 'nav', dir: -1 }));
tap('mn-right', () => send({ type: 'nav', dir: 1 }));
tap('mn-select', () => send({ type: 'select' }));
tap('mn-back', () => send({ type: 'back' }));

// ------------------------------------------------------------------ výběr auta a zbraně
// Obojí vypadá a funguje stejně, jen jiná mřížka a jiný nadpis.
type CatalogMsg = Extract<HostMsg, { type: 'catalog' }>;
const KINDS: PickKind[] = ['car', 'gun', 'sec'];
/** jak se sekundární zbraň jmenuje na tlačítku FIRE 2 */
const SEC_LABEL: Record<string, string> = {
  rocket: 'rakety', mine: 'miny', ball: 'míčky', hook: 'hák', repair: 'oprava', nitro: 'nitro',
  shield: 'štít', block: 'zábrana',
};
const GRID: Record<PickKind, string> = { car: 'cs-grid', gun: 'gs-grid', sec: 'ss-grid' };
const TITLE: Record<PickKind, string> = { car: 'VYBER AUTO', gun: 'VYBER ZBRAŇ · FIRE 1', sec: 'VYBER ZBRAŇ · FIRE 2' };
const catalog: Record<PickKind, CatalogMsg[]> = { car: [], gun: [], sec: [] };
const picked: Record<PickKind, number> = { car: 0, gun: 0, sec: 0 };
/** druhá zbraň FIRE 2 (jen auta se dvěma sloty), -1 = žádná */
let picked2 = -1;
/** kolik zbraní FIRE 2 si vybrané auto veze */
let secSlots = 1;
let pickKind: PickKind = 'car'; // co se zrovna vybírá
let pickReady = false;          // už potvrzeno?

/** Vybrané zbraně FIRE 2 v pořadí, jak je hráč ťukal. */
function secPicks(): number[] {
  return picked2 >= 0 ? [picked.sec, picked2] : [picked.sec];
}

/** Přišla (nebo se změnila) jedna položka nabídky → vytvoř / aktualizuj dlaždici. */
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
      // hned zvýrazni (obrazovka to vzápětí potvrdí stavem); u dvou slotů se zbraně přepínají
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
    // dlaždice drž v pořadí podle indexu, i kdyby zprávy přišly napřeskáčku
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
  // o krok zpět může poprosit jen první hráč
  $('cs-back').style.visibility = master ? 'visible' : 'hidden';
  renderPick();
}

function renderPick() {
  const kind = pickKind;
  for (const k of KINDS) $(GRID[k]).hidden = k !== kind;
  const two = kind === 'sec' && secSlots > 1;
  const sel = two ? secPicks() : [picked[kind]];
  for (const t of $(GRID[kind]).children) t.classList.toggle('on', sel.includes(Number((t as HTMLElement).dataset.i)));
  // po potvrzení se nabídka zamkne: ostatní dlaždice zešednou a místo POTVRDIT je ZMĚNIT
  $('s-cars').classList.toggle('locked', pickReady);
  // se dvěma sloty se dá potvrdit až s oběma zbraněmi
  const full = sel.length >= (two ? 2 : 1);
  $('cs-confirm').hidden = pickReady;
  $('cs-confirm').classList.toggle('off', !full);
  $('cs-change').hidden = !pickReady;
  const names = sel.map((i) => catalog[kind][i]?.name).filter(Boolean);
  const label = $('cs-carname');
  label.classList.toggle('two', names.length > 1);
  label.textContent = names.length
    ? (pickReady ? '✔ ' : '') + names.join(' + ') + (two && !full ? ' · vyber ještě jednu' : '')
    : '—';
  // na tlačítkách FIRE ať je vidět, s čím se jede
  const gun = catalog.gun[picked.gun];
  if (gun) $('fire-name').textContent = gun.name.toLowerCase();
  const sec = catalog.sec[picked.sec];
  if (sec) $('sec-ammo').textContent = sec.name.toLowerCase();
}

tap('cs-confirm', () => {
  // bez obou zbraní tlačítko nic nedělá (je zašedlé)
  if (pickKind === 'sec' && secSlots > 1 && secPicks().length < 2) return;
  pickReady = true; renderPick(); send({ type: 'ready', on: true });
});
tap('cs-change', () => { pickReady = false; renderPick(); send({ type: 'ready', on: false }); });
tap('cs-back', () => send({ type: 'back' }));

// ------------------------------------------------------------------ zatáčení náklonem (gyroskop)
/*
 * Jak to funguje:
 *  1) senzor  – 'deviceorientation' dá beta/gamma; podle natočení obrazovky (screen.orientation.angle)
 *               z nich vybereme úhel, o který je telefon natočený kolem osy pohledu (jako volant).
 *  2) nula    – při zapnutí (a tlačítkem SROVNAT nebo na startu závodu) si zapamatujeme, jak hráč drží
 *               telefon; počítá se jen odchylka od téhle nuly, takže je jedno, jestli leží nebo stojí.
 *  3) křivka  – do mrtvé zóny (5°) se nezatáčí vůbec (klid v rukou), TILT_FULL = 46° je plný rejd
 *               a mezi tím mocninná křivka s jemnějším středem. Rozsah je natvrdo, nenastavuje se:
 *               46° je tak akorát na to, aby se dalo doma na gauči korigovat po malých kouscích
 *               a zároveň se telefonem nemuselo máchat.
 *  4) hlazení – adaptivní filtr (á la "1€"): když telefon leží v klidu, hladí silně (klid v ruce),
 *               jakmile s ním hneš, se otevře a skoro nezpožďuje. Pevný filtr by buď šuměl, nebo zpožďoval.
 *  5) odesílání – počítá se rovnou v obsluze senzoru (žádné čekání na časovač), hodnota se zaokrouhlí
 *               na 0,02 a pošle jen při změně – jeden malý paket, nejvýš tolikrát, kolikrát tiká senzor.
 *  6) pojistka – když do 1,8 s nepřijde ze senzoru nic (nepovolený přístup, chybí HTTPS, starý telefon),
 *               ovladač se sám vrátí k tlačítkům a napíše proč.
 */
const TILT_FULL = 46;       // o kolik stupňů se telefon nakloní na plný rejd (napevno)
const TILT_DEAD = 5;        // mrtvá zóna kolem nuly (°) – klid v rukou se nepočítá
const TILT_CURVE = 1.47;    // mocnina převodu: střed jemný, kraje rychlé
// Na kolik se zaokrouhluje posílaná hodnota. Paket unese 201 poloh volantu (0–200), tak ať se
// využijí všechny – jemnější krok nestojí ani bajt navíc a auto na něj v simulaci slyší.
const TILT_STEP = 1 / 100;
const TILT_CUT = 2.5;       // Hz – mez filtru v klidu (silnější hlazení)
const TILT_BETA = 0.06;     // o kolik se filtr otevře na každý °/s pohybu
const TILT_DCUT = 1.0;      // Hz – hlazení odhadu rychlosti

let tiltMode = false;       // typ hry zvolený na obrazovce
let tiltLive = false;       // senzor opravdu posílá data
let tiltListening = false;
let tiltRaw = 0;            // poslední úhel ze senzoru (°)
let tiltZero = 0;           // srovnaná nula
let tiltVal = 0;            // vyhlazený výstup -1…1
let tiltSeen = 0;           // čas posledního vzorku
let oeAng = 0, oeVel = 0, oeT = 0, oeReady = false; // stav adaptivního filtru
let tiltDenied = false;      // povolení senzoru zamítnuto – nezkoušíme to pak při každém ťuknutí

type OrientEvt = DeviceOrientationEvent;
type PermDOE = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

/** Úhel natočení telefonu kolem osy pohledu, přepočtený podle toho, jak je otočená obrazovka. */
function tiltAngle(e: OrientEvt): number | null {
  if (e.beta == null || e.gamma == null) return null;
  const a = screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0;
  if (a === 90) return e.beta;
  if (a === 270 || a === -90) return -e.beta;
  if (a === 180) return -e.gamma;
  return e.gamma;
}

/** Adaptivní filtr: v klidu hladí, při pohybu pouští signál skoro bez zpoždění. */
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
  if (!tiltLive) { tiltLive = true; applyPad(); tiltNote('náklon zapnutý ✓', 'ok'); }
  // hodnota se počítá i posílá hned tady – žádný časovač mezi senzorem a sítí
  const d = tiltFilter(ang, dt) - tiltZero; // smysl zatáčení je daný, nepřepíná se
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
  $('tilt-allow').hidden = tiltLive; // když senzor jede, není co povolovat
}

function tiltFail(why: string) {
  tiltLive = false;
  tiltListening = false;
  window.removeEventListener('deviceorientation', onOrient);
  input.s = 0;
  tiltNote(why + ' Jedeš na tlačítka.', 'bad');
  applyPad();
}

/** Zapne poslouchání senzoru. Na iOS to jde jen jako reakce na dotyk, proto fromTap. */
async function tiltEnable(fromTap: boolean) {
  if (!tiltMode || tiltListening) return;
  const DOE = window.DeviceOrientationEvent as PermDOE | undefined;
  if (!DOE) { tiltFail('Telefon neumí číst náklon.'); return; }
  if (typeof DOE.requestPermission === 'function') {
    // prohlížeč se musí zeptat na povolení a smí to jen po dotyku
    if (!fromTap) { tiltNote('Ťukni na ZAPNOUT NÁKLON – telefon se zeptá na povolení.', ''); return; }
    try {
      if (await DOE.requestPermission() !== 'granted') { tiltDenied = true; tiltFail('Přístup k pohybovým senzorům je zakázaný.'); return; }
    } catch { tiltFail('Přístup k senzorům se nepodařilo vyžádat.'); return; }
  }
  tiltListening = true;
  tiltSeen = 0;
  window.addEventListener('deviceorientation', onOrient);
  tiltNote('zapínám náklon…', '');
  setTimeout(() => {
    if (tiltListening && !tiltSeen) {
      tiltFail(window.isSecureContext ? 'Telefon náklon neposílá.' : 'Prohlížeč pustí náklon jen přes HTTPS.');
    }
  }, 1800);
}

/** Zapamatuje si, jak hráč zrovna drží telefon – od téhle polohy se počítá zatáčení. */
function tiltZeroNow() {
  if (!tiltLive) return;
  tiltZero = tiltRaw;
  tiltVal = 0;
  oeReady = false; // filtr začne od nové polohy, ať se nula nepřitahuje ze starého stavu
}

// ------------------------------------------------------------------ vypínač motoru (testovací plac)
let engineOn = true;
let engineTapAt = 0;
/** Jen popisek tlačítka – nic neposílá (používá se i při zprávě z obrazovky). */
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
  // typ zatáčení se nastavuje jen na PC (klávesa T) – ovladač ho jen přijme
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

/** Pad má dvě podoby: klasickou (6 tlačítek) a náklonovou (4 tlačítka + ukazatel). */
function applyPad() {
  pad.classList.toggle('tilt', tiltOn());
  padBox = null; // jiné rozložení tlačítek = přeměřit při dalším doteku
  resetInput();
}

/** Jede se na náklon? (Jen když to obrazovka chce a senzor opravdu posílá data.) */
function tiltOn(): boolean {
  return tiltMode && tiltLive;
}

// hlídač: kdyby senzor zmlkl (vypnutá obrazovka, odepřené povolení), vrať se k tlačítkům
setInterval(() => {
  if (tiltOn() && performance.now() - tiltSeen > 1500) tiltFail('Senzor přestal posílat náklon.');
}, 500);

// ------------------------------------------------------------------ řízení (multi-touch)
type Key = 'f' | 'd' | 'r' | 'r2' | 'left' | 'b' | 'right';
/** jede se s autem, které má dvě zbraně FIRE 2? (tlačítko je pak rozpůlené) */
let secSplit = false;
const input: InputState = { s: 0, b: 0, f: false, r: false, r2: false, d: false };
let lastSent = -1;
let lastSentAt = 0;
const pointers = new Map<number, { x: number; y: number }>();
const pad = $('pad');
// pořadí = mřížka 3 × 2: nahoře FIRE 1 | DRIFT | FIRE 2, dole LEFT | BRAKE | RIGHT
const btns: { el: HTMLElement; key: Key }[] = [
  { el: $('b-fire'), key: 'f' }, { el: $('b-drift'), key: 'd' }, { el: $('b-sec'), key: 'r' },
  { el: $('b-left'), key: 'left' }, { el: $('b-brake'), key: 'b' }, { el: $('b-right'), key: 'right' },
];

/** V náklonovém padu jsou čtyři kvadranty: FIRE 1 | FIRE 2 nahoře, DRIFT | BRAKE dole. */
const TILT_KEYS: Key[] = ['f', 'r', 'd', 'b'];

/**
 * Rozměry tlačítek se čtou z layoutu, což prohlížeč nutí dopočítat stránku. Při tažení prstem
 * by to bylo několikrát za snímek, takže si je držíme a obnovujeme jen při novém doteku,
 * otočení telefonu nebo změně podoby padu.
 */
let padBox: DOMRect | null = null;
let btnBox: DOMRect[] = [];
/** svislá dělicí čára rozpůleného tlačítka FIRE 2 */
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
    // hranice vede středem mezery mezi řadami, takže nikde není hluché místo
    const rowY = (btnBox[0].bottom + btnBox[1].top) / 2, colX = box.left + box.width / 2;
    for (const p of pointers.values()) {
      if (p.y < box.top) continue;
      const key = TILT_KEYS[(p.y < rowY ? 0 : 2) + (p.x < colX ? 0 : 1)];
      down[key === 'r' && secSplit && p.x > secMid() ? 'r2' : key] = true;
    }
    // input.s drží náklon, tlačítka do zatáčení nemluví
  } else {
    const rects = btnBox;
    // hranice sloupců a řádků leží uprostřed mezer, takže mezi tlačítky není hluché místo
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
  // u rozpůleného FIRE 2 se rozsvěcí jen zmáčknutá půlka, ne celé tlačítko
  btns.forEach((b) => b.el.classList.toggle('on', b.key === 'r' && secSplit ? false : down[b.key]));
  if (secSplit) {
    $('sec-a').classList.toggle('on', down.r);
    $('sec-b').classList.toggle('on', down.r2);
  }
  flush(false);
}

function flush(force: boolean) {
  if (!joined || (phase !== 'race' && phase !== 'countdown')) return;
  // celý stav ovladače je jedno číslo – nic se nestringifikuje a paket je pár bajtů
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
  if (joined) socket.emit('i', lastSent); // puštěná tlačítka se musí doručit vždycky
}

pad.addEventListener('pointerdown', (e) => {
  // SROVNAT / ⇄ uprostřed jsou normální tlačítka, ne část volantu
  if ((e.target as HTMLElement).closest('.tilt-ui, .padbtn')) return;
  e.preventDefault();
  if (!pointers.size) measurePad(); // první prst v padu: přeměř, layout se mohl změnit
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

// iOS pustí senzory jen po ťuknutí – zkusíme to při prvním dotyku kdekoli
document.addEventListener('pointerdown', () => { if (tiltMode && !tiltListening && !tiltDenied) void tiltEnable(true); }, { capture: true });

// Pojistka proti ztracenému paketu – a zároveň drží Wi-Fi rádio telefonu "teplé".
// Když ovladač chvíli mlčí, telefon uspí rádio a další paket pak čeká na probuzení (klidně desítky ms).
setInterval(() => { if (performance.now() - lastSentAt > 35) flush(true); }, 20);

// ------------------------------------------------------------------ měření odezvy (ping)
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

// zákaz zoomu, výběru textu a kontextového menu při hraní
for (const ev of ['contextmenu', 'gesturestart', 'dblclick']) document.addEventListener(ev, (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => { if (document.body.classList.contains('playing')) e.preventDefault(); }, { passive: false });
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') resetInput(); });

// jméno už známe (z minula) → připoj se rovnou, ať se nikde neťuká
if (nameEl.value) socket.once('connect', () => join(true));
