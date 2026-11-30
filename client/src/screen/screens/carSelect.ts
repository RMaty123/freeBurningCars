/**
 * Car picker – every player gets their own slice of the garage with a 3D car; below it the player name and the car stats.
 *
 * On the phone a player taps a car in the catalogue (it shows up on the screen right away) and then has to CONFIRM it –
 * tapping next to it is easy, hence two steps. A confirmation can be taken back. Once everyone has confirmed, the race starts.
 * Keyboard on the PC: ←/→ car, ENTER confirm, ESC back.
 *
 * The catalogue is built from game/content/cars.ts (there is no money or car unlocking yet).
 */
import { PLAYER_COLORS, hexCss } from '../../game/cars';
import { CAR_TYPES, carRatings, carColor } from '../../game/content/cars';
import type { CtrlMsg } from '../../shared/protocol';
import { $, App, Screen } from '../app';
import { KBD, Player } from '../session';

/** how long after the last player confirms the race waits before it starts (s) */
const START_DELAY = 1.3;

/** the stat rows under the name tag */
const STAT_ROWS: [keyof ReturnType<typeof carRatings>, string][] = [
  ['speed', 'SPEED'], ['armor', 'ARMOUR'], ['handling', 'HANDLING'],
];

interface Panel {
  pid: string;
  /** the panel = also the area the 3D car is drawn into */
  el: HTMLElement;
  /** what is written in the panel ("car index|confirmed"), so it is not rewritten for nothing */
  shown: string;
}

export class CarSelectScreen implements Screen {
  private panels: Panel[] = [];
  /** countdown to the start once everyone has confirmed (-1 = not running) */
  private startT = -1;

  constructor(private app: App) {}

  /** the garage shared with the weapon picker */
  private get room() {
    return this.app.showroom;
  }

  // ------------------------------------------------------------ player panels
  /** Builds the panels for the current players (only when the line-up changed). */
  private build() {
    const players = this.app.session.active();
    const same = players.length === this.panels.length && players.every((p, i) => this.panels[i].pid === p.pid);
    if (same) return;
    const stage = $('cs-stage');
    stage.innerHTML = '';
    stage.className = 'pick-stage n' + Math.min(4, players.length);
    this.panels = players.map((p) => {
      const el = document.createElement('article');
      el.className = 'cs-panel';
      el.style.setProperty('--pc', hexCss(PLAYER_COLORS[p.slot]));
      el.innerHTML = `
        <div class="cs-stamp">READY</div>
        <div class="cs-plate">
          <div class="cs-car"></div>
          <div class="cs-name"></div>
          <div class="cs-stats">${STAT_ROWS.map(([k, label]) => `<span>${label}</span><div class="cs-pips" data-k="${k}">${'<i></i>'.repeat(10)}</div>`).join('')}</div>
          <div class="cs-perk" hidden>2× FIRE 2</div>
          <div class="cs-status"></div>
        </div>`;
      (el.querySelector('.cs-name') as HTMLElement).textContent = p.name;
      stage.appendChild(el);
      return { pid: p.pid, el, shown: '' };
    });
    this.room.setCount(players.length);
  }

  /** Rewrites the panels and the cars in the garage to match what the players have picked. */
  private sync() {
    this.build();
    const players = this.app.session.active();
    // the car stands in the garage in the colour it will race in – the colour belongs to the car, not the player
    players.forEach((p, i) => {
      const panel = this.panels[i];
      const car = CAR_TYPES[p.carIdx];
      const color = carColor(p.carIdx);
      this.room.setCar(i, car, color);
      const key = `${p.carIdx}|${p.ready}|${color}`;
      if (panel.shown === key) return;
      panel.shown = key;
      const q = (s: string) => panel.el.querySelector(s) as HTMLElement;
      q('.cs-car').textContent = car.name;
      // the junk handles terribly but carries two FIRE 2 weapons – make that obvious right away
      q('.cs-perk').hidden = (car.secSlots ?? 1) < 2;
      const r = carRatings(car);
      panel.el.querySelectorAll<HTMLElement>('.cs-pips').forEach((row) => {
        const n = r[row.dataset.k as keyof typeof r];
        Array.from(row.children).forEach((pip, k) => pip.classList.toggle('on', k < n));
      });
      panel.el.classList.toggle('ready', p.ready);
      q('.cs-status').textContent = p.ready ? '✔ CONFIRMED' : this.app.local(p) ? '←/→ pick · ENTER confirm' : 'picking on the phone…';
    });
    const all = this.allReady();
    $('cs-banner').hidden = !all;
    if (all && this.startT < 0) this.startT = START_DELAY;
    if (!all) this.startT = -1;
    const waiting = players.filter((p) => !p.ready).map((p) => p.name);
    $('cs-hint').textContent = all ? 'EVERYONE CONFIRMED – NOW THE WEAPON!' : `CONFIRM YOUR CAR · WAITING FOR: ${waiting.join(', ')}`;
  }

  private allReady(): boolean {
    const players = this.app.session.active();
    return players.length > 0 && players.every((p) => p.ready);
  }

  /** Sends the player the car catalogue – every car previewed in its own colour. */
  private sendCatalog(p: Player) {
    if (p.pid === KBD) return;
    CAR_TYPES.forEach((car, idx) => {
      const r = carRatings(car);
      this.app.session.send(p, {
        type: 'catalog', kind: 'car', idx, total: CAR_TYPES.length, name: car.name,
        tagline: car.tagline + ((car.secSlots ?? 1) > 1 ? ' · TWO FIRE 2 WEAPONS' : ''),
        img: this.room.thumbnail(car, car.color),
        ratings: [{ l: 'SPEED', v: r.speed }, { l: 'ACCELERATION', v: r.accel }, { l: 'HANDLING', v: r.handling }, { l: 'ARMOUR', v: r.armor }],
      });
    });
  }

  // ------------------------------------------------------------ Screen
  enter() {
    const { app } = this;
    app.phase = 'cars';
    this.startT = -1;
    for (const p of app.session.players.values()) p.ready = false;
    this.panels = [];
    $('carselect').hidden = false;
    this.sync();
    for (const p of app.session.active()) this.sendCatalog(p);
  }

  exit() {
    $('carselect').hidden = true;
    $('cs-banner').hidden = true;
  }

  refresh() {
    if (this.app.phase === 'cars') this.sync();
  }

  playerJoined(p: Player) {
    p.ready = false;
    this.sendCatalog(p);
  }

  update(dt: number) {
    const { app } = this;
    if (!app.session.active().length) { app.show('lobby'); return; }
    this.room.update(dt);
    if (this.startT >= 0) {
      this.startT -= dt;
      if (this.startT <= 0) { this.startT = -1; if (this.allReady()) app.show('guns'); }
    }
  }

  /** Instead of a track, the garage is drawn – one slice per panel. */
  render(): boolean {
    this.room.render(this.panels.map((p) => {
      const r = p.el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    }));
    return true;
  }

  command(p: Player, m: CtrlMsg) {
    const { app } = this;
    if (m.type === 'pick') {
      // a confirmed car cannot be switched by accident – the confirmation has to be taken back first
      if (p.ready || !Number.isInteger(m.idx) || m.idx < 0 || m.idx >= CAR_TYPES.length) return;
      p.carIdx = m.idx;
      app.audio.ui();
    } else if (m.type === 'ready') {
      p.ready = !!m.on;
      if (p.ready) app.audio.lap(); else app.audio.ui();
    } else if (m.type === 'back') {
      if (p.ready) p.ready = false;
      else if (app.session.isMaster(p)) { app.show('track'); return; }
      else return;
    } else return;
    app.session.changed();
  }

  key(e: KeyboardEvent) {
    const kp = this.app.session.keyboard;
    if (e.code === 'Escape' || e.code === 'Backspace') {
      if (kp?.ready) this.command(kp, { type: 'ready', on: false });
      else this.app.show('track');
      return;
    }
    if (!kp) return;
    const n = CAR_TYPES.length;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.command(kp, { type: 'pick', idx: (kp.carIdx + n - 1) % n });
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') this.command(kp, { type: 'pick', idx: (kp.carIdx + 1) % n });
    else if (e.code === 'Enter' || e.code === 'Space') this.command(kp, { type: 'ready', on: !kp.ready });
  }
}
