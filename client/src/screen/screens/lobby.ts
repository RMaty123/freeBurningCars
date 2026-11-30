/**
 * Lobby – players joining (QR code), the number of laps, the number of AI rivals and their difficulty.
 * The first player (or ENTER on the PC) moves on to the track picker.
 */
import { PLAYER_COLORS, hexCss } from '../../game/cars';
import type { CtrlMsg } from '../../shared/protocol';
import { $, App, DIFFS, MAX_BOTS, MAX_CARS, Screen, esc, saveName } from '../app';
import { KBD, MAX_PLAYERS, NetOption, Player, RoomInfo } from '../session';

/** how long one track runs as the backdrop on the title screen (s); 0 = do not cycle */
const BG_TIME = 60;

export class LobbyScreen implements Screen {
  /** which track is playing behind the windows and how much of it is left */
  private bgIdx = 0;
  private bgT = 0;
  /** the addresses the game can be reached on (one per network card) and which one is in the QR code */
  private nets: NetOption[] = [];
  private netIdx = 0;
  /** the expanded list of network cards under the QR code */
  private netOpen = false;
  /** the nickname field is wired up (once is enough) */
  private nameBound = false;

  constructor(private app: App) {}

  enter() {
    this.app.phase = 'lobby';
    // follow on from the track the players picked; the test ground is not backdrop material
    const pool = this.app.menuTracks();
    // after coming back from a menu follow on from the chosen track, otherwise take a random one (not the test ground)
    this.bgIdx = pool.includes(this.app.settings.trackIdx) ? this.app.settings.trackIdx : pool[Math.floor(Math.random() * pool.length)];
    this.bgT = BG_TIME;
    this.app.view.menuCam = true;
    this.app.startAttract(this.bgIdx);
    $('lobby').hidden = false;
    this.netOpen = false; // the network list always comes back collapsed
    this.showNet();
    this.refresh();
  }

  exit() {
    $('name-ask').hidden = true;
    $('lobby').hidden = true;
    this.app.view.menuCam = false;
  }

  update(dt: number) {
    // after a while the backdrop switches to the next track so the title screen does not fall asleep
    if (BG_TIME <= 0) return;
    this.bgT -= dt;
    if (this.bgT > 0) return;
    this.bgT = BG_TIME;
    const pool = this.app.menuTracks();
    if (pool.length < 2) return;
    this.bgIdx = pool[(pool.indexOf(this.bgIdx) + 1) % pool.length];
    this.app.startAttract(this.bgIdx);
  }

  onRoom(r: RoomInfo) {
    this.nets = r.nets;
    // stay on the same network card after a page reload, otherwise take the one with the gateway
    const keep = this.nets.findIndex((n) => n.ip === this.nets[this.netIdx]?.ip);
    this.netIdx = keep >= 0 ? keep : 0;
    this.showNet();
  }

  /** Switches the QR code and the address to another network card (the phone may be on a different network than the PC). */
  private pickNet(i: number) {
    if (this.nets.length < 2) return;
    this.netIdx = (i + this.nets.length) % this.nets.length;
    this.netOpen = false;
    this.showNet();
    this.app.audio.ui();
  }

  private showNet() {
    const net = this.nets[this.netIdx];
    const qr = $('qr') as HTMLImageElement;
    const toggle = $('net-toggle'), list = $('net-switch'), warn = $('net-warn');
    if (!net) {
      qr.removeAttribute('src');
      $('join-url').textContent = 'the PC is not connected to a network';
      toggle.hidden = list.hidden = true;
      warn.hidden = false;
      warn.textContent = 'The PC is not connected to a network – no phone will reach it. Connect the PC to Wi-Fi and reload the page.';
      return;
    }
    qr.src = net.qr;
    $('join-url').textContent = net.url.replace(/^http:\/\//, '').replace(/\?room=.*/, '');
    warn.hidden = true;
    // with a single network card there is nothing to switch – the switch is not shown at all
    toggle.hidden = this.nets.length < 2;
    toggle.textContent = (this.netOpen ? 'another network ▴' : 'another network ▾');
    toggle.onclick = () => { this.netOpen = !this.netOpen; this.showNet(); };
    list.hidden = !this.netOpen || this.nets.length < 2;
    if (list.hidden) return;
    list.innerHTML = '<p class="net-head">NETWORK FOR THE QR CODE</p>' + this.nets.map((n, i) => `
      <button class="net-opt${i === this.netIdx ? ' on' : ''}" data-i="${i}">
        <span class="net-dot"></span>
        <b>${esc(n.iface)}</b>
        <small>${esc(n.ip)}</small>
      </button>`).join('') + '<p class="net-foot">the <kbd>N</kbd> key switches them too</p>';
    for (const el of list.querySelectorAll<HTMLElement>('.net-opt')) {
      el.onclick = () => this.pickNet(Number(el.dataset.i));
    }
  }

  command(p: Player, m: CtrlMsg) {
    const { app } = this;
    const isMaster = app.session.isMaster(p);
    if (m.type === 'laps' && isMaster) {
      app.settings.laps = Math.max(1, Math.min(9, app.settings.laps + m.dir));
      app.audio.ui();
    } else if (m.type === 'bots' && isMaster) {
      app.settings.bots = Math.max(0, Math.min(this.maxBots(), app.settings.bots + m.dir));
      app.audio.ui();
      this.refresh();
    } else if (m.type === 'select' && isMaster) {
      this.proceed();
      return;
    }
    app.session.changed();
  }

  /** Wires up the nickname field (once per screen lifetime). */
  private bindName() {
    if (this.nameBound) return;
    this.nameBound = true;
    const input = $('name-input') as HTMLInputElement;
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); this.closeName(true); }
      else if (e.key === 'Escape') { e.preventDefault(); this.closeName(false); }
    });
    input.addEventListener('blur', () => { if (!$('name-ask').hidden) this.closeName(true); });
  }

  /** Opens the nickname field (the N key). The game stops listening to keys meanwhile. */
  private askName() {
    const { app } = this;
    this.bindName();
    const input = $('name-input') as HTMLInputElement;
    input.value = app.settings.kbdName;
    $('name-ask').hidden = false;
    // focus only after this keypress is done, so it does not land in the field
    setTimeout(() => { input.focus(); input.select(); }, 0);
  }

  private closeName(save: boolean) {
    const { app } = this;
    const input = $('name-input') as HTMLInputElement;
    $('name-ask').hidden = true;
    input.blur();
    if (!save) return;
    const name = input.value.trim().slice(0, 12);
    app.settings.kbdName = name;
    saveName(name);
    // the keyboard player may not be in the game yet – then the name brings them straight in
    if (app.session.keyboard) app.session.renameKeyboard(name);
    else if (app.session.addKeyboard(name)) app.audio.ui();
    app.audio.ui();
    app.session.changed();
  }

  key(e: KeyboardEvent) {
    const { app } = this;
    const s = app.session, kp = s.keyboard;
    // without preventDefault the "n" that opened it would be typed into the field
    if (e.code === 'KeyN') { e.preventDefault(); this.askName(); return; }
    if (e.code === 'Enter') {
      // the first ENTER adds the keyboard player, the next one moves on to the track picker
      if (!kp) {
        if (s.addKeyboard(app.settings.kbdName)) { app.audio.ui(); app.toast('Keyboard connected · N nickname · ENTER to go to the track picker'); }
      } else this.proceed();
    } else if (e.code === 'Escape') {
      s.removeKeyboard();
    } else if (e.code === 'KeyL') {
      app.settings.laps = app.settings.laps >= 5 ? 1 : app.settings.laps + 1;
      app.audio.ui();
      s.changed();
    } else if (e.code === 'KeyB') {
      // B = the number of AI rivals, cycling (down to 0, when only humans race)
      const max = this.maxBots();
      app.settings.bots = app.settings.bots >= max ? 0 : app.settings.bots + 1;
      app.audio.ui();
      s.changed();
    } else if (e.code === 'KeyT') {
      // T = how you steer: buttons on the phone, or tilting the phone
      app.settings.tilt = !app.settings.tilt;
      app.audio.ui();
      this.refresh();
      s.changed();
    } else if (e.code === 'KeyC') {
      // C = cheats: the engine switch on every map, BRAKE ASSIST and the two extras below (U, I)
      app.settings.cheats = !app.settings.cheats;
      app.audio.ui();
      this.refresh();
      s.changed();
    } else if (e.code === 'KeyU' && app.settings.cheats) {
      // U = endless FIRE 2 ammo (a cheat under a cheat – it does nothing with CHEATS off)
      app.settings.infAmmo = !app.settings.infAmmo;
      app.audio.ui();
      this.refresh();
      s.changed();
    } else if (e.code === 'KeyI' && app.settings.cheats) {
      // I = two FIRE 2 weapons for everybody (and four for the keyboard)
      app.settings.twoSecs = !app.settings.twoSecs;
      app.audio.ui();
      this.refresh();
      s.changed();
    } else if (e.code === 'KeyN') {
      this.pickNet(this.netIdx + 1); // the next network card in the QR code
    } else if (e.code === 'KeyO') {
      app.settings.diff = (app.settings.diff + 1) % DIFFS.length;
      app.audio.ui();
      this.refresh();
    }
  }

  /** How many AI still fit on the grid next to the connected players. */
  private maxBots(): number {
    return Math.max(0, Math.min(MAX_BOTS, MAX_CARS - Math.max(1, this.app.session.active().length)));
  }

  private proceed() {
    if (this.app.session.active().length) this.app.show('track');
  }

  refresh() {
    const { app } = this;
    const sorted = app.session.sorted();
    const m = app.session.master();
    let html = '';
    for (let s = 0; s < MAX_PLAYERS; s++) {
      const p = sorted.find((x) => x.slot === s);
      if (!p) {
        html += `<li class="empty" style="--pc:${hexCss(PLAYER_COLORS[s])}"><div class="badge">${s + 1}</div><div class="who"><b>free slot</b><small>scan the QR code</small></div><div class="tagr"></div></li>`;
        continue;
      }
      html += `<li style="--pc:${hexCss(PLAYER_COLORS[s])}">
        <div class="badge">${s + 1}</div>
        <div class="who"><b>${esc(p.name)}</b><small>${p.pid === KBD ? 'keyboard' : p.connected ? 'phone' : 'disconnected'}${app.settings.cheats && p.assist ? ' · braking assist' : ''}${p.points ? ` · ${p.points} pts` : ''}</small></div>
        <div class="tagr">${m?.pid === p.pid ? '<span class="master">★ controls the menu</span>' : ''}</div>
      </li>`;
    }
    $('slots').innerHTML = html;
    $('laps').textContent = String(app.settings.laps);
    $('steer-mode').textContent = app.settings.tilt ? 'phone tilt' : 'buttons';
    $('cheats').textContent = app.settings.cheats ? 'on' : 'off';
    $('cheats').classList.toggle('on', app.settings.cheats);
    // the two extra cheats are only shown while CHEATS is on, so they are not in the way the rest of the time
    $('cheat-more').hidden = !app.settings.cheats;
    for (const [id, on] of [['ch-ammo', app.settings.infAmmo], ['ch-two', app.settings.twoSecs]] as [string, boolean][]) {
      $(id).textContent = on ? 'on' : 'off';
      $(id).classList.toggle('on', on);
    }
    $('ch-two-kbd').textContent = app.settings.twoSecs ? ' · PC: 4 (E R T F)' : '';
    $('ai-level').textContent = DIFFS[app.settings.diff].name;
    // the grid shrinks as more players join
    app.settings.bots = Math.min(app.settings.bots, this.maxBots());
    const bots = app.settings.bots;
    $('ai-count').textContent = bots ? `${bots} AI` : 'none';
    $('ai-hint').textContent = bots ? '' : ' · players only';
    const sh = $('start-hint');
    if (!sorted.length) { sh.textContent = 'Waiting for players…'; sh.classList.remove('ready'); }
    else {
      sh.textContent = app.local(m) ? 'ENTER = TRACK PICKER' : `${m?.name ?? 'Player 1'}: press PICK A TRACK`;
      sh.classList.add('ready');
    }
  }
}
