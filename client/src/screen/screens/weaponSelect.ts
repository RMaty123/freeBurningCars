/**
 * Weapon picker – one screen for both steps: primary (FIRE 1) and secondary (FIRE 2).
 * Order: cars → FIRE 1 weapon → FIRE 2 weapon → race.
 *
 * The same logic as the car picker: on the phone a player taps a weapon in the grid and then CONFIRMS it,
 * on the screen every player has their own slice with a 3D model of the weapon.
 * Keyboard on the PC: ←/→ weapon, ENTER confirm, ESC one step back.
 *
 * The catalogues are built from game/content/guns.ts and game/content/secondaries.ts – adding an entry
 * to the list makes the weapon appear here and on the phone.
 */
import { PLAYER_COLORS, hexCss } from '../../game/cars';
import { secSlots } from '../../game/content/cars';
import { GUNS } from '../../game/content/guns';
import { SECONDARIES } from '../../game/content/secondaries';
import type { CtrlMsg, PickKind } from '../../shared/protocol';
import { $, App, Screen, ScreenName } from '../app';
import { KBD, Player } from '../session';

/** how long after the last player confirms it waits before moving on (s) */
const STEP_DELAY = 1.3;

interface Panel {
  pid: string;
  el: HTMLElement;
  /** what is written in the panel, so it is not rewritten for nothing */
  shown: string;
}

/** What the two steps differ in – the rest of the screen is shared. */
const STEP = {
  gun: {
    phase: 'guns' as const,
    title: 'PICK WEAPON · FIRE 1',
    count: () => GUNS.length,
    name: (i: number) => (GUNS[i] ?? GUNS[0]).name,
    back: 'cars' as ScreenName,
    next: 'secs' as ScreenName,
  },
  sec: {
    phase: 'secs' as const,
    title: 'PICK WEAPON · FIRE 2',
    count: () => SECONDARIES.length,
    name: (i: number) => (SECONDARIES[i] ?? SECONDARIES[0]).name,
    back: 'guns' as ScreenName,
    next: 'race' as ScreenName,
  },
};

export class WeaponSelectScreen implements Screen {
  private panels: Panel[] = [];
  private startT = -1;
  /** the cursor in the catalogue for the keyboard (with two slots you pick with SPACE) */
  private cursor = 0;

  constructor(private app: App, private kind: Exclude<PickKind, 'car'>) {}

  private get step() { return STEP[this.kind]; }

  /** How many weapons a player picks in this step (two for FIRE 2 on the junk cars). */
  private slots(p: Player): number {
    return this.kind === 'sec' ? secSlots(p.carIdx) : 1;
  }

  /** The player's chosen weapons in the order they tapped them. */
  private picks(p: Player): number[] {
    if (this.kind === 'gun') return [p.gunIdx];
    return p.secIdx2 >= 0 ? [p.secIdx, p.secIdx2] : [p.secIdx];
  }

  /** Index of the given player's selected weapon (the one shown on the model). */
  private idx(p: Player): number {
    return this.kind === 'gun' ? p.gunIdx : p.secIdx;
  }

  /**
   * Tapping a weapon. With one slot it simply switches the choice; with two the weapon is added or
   * removed and the oldest one drops out, so you can keep tapping without deselecting.
   */
  private toggle(p: Player, i: number) {
    if (this.kind === 'gun') { p.gunIdx = i; return; }
    if (this.slots(p) < 2) { p.secIdx = i; p.secIdx2 = -1; return; }
    const cur = this.picks(p);
    const at = cur.indexOf(i);
    if (at >= 0) {
      // removing: the other one stays (and if there was only one, it is left alone)
      const rest = cur.filter((x) => x !== i);
      p.secIdx = rest[0] ?? i;
      p.secIdx2 = -1;
      return;
    }
    if (cur.length < 2) { p.secIdx2 = cur.length === 1 ? i : -1; if (cur.length === 0) p.secIdx = i; return; }
    // both taken: the oldest one makes room for the new one
    p.secIdx = cur[1];
    p.secIdx2 = i;
  }

  /** Can the player confirm? With two slots only once both weapons are chosen. */
  private canReady(p: Player): boolean {
    return this.picks(p).length >= this.slots(p);
  }

  // ------------------------------------------------------------ player panels
  private build() {
    const players = this.app.session.active();
    const same = players.length === this.panels.length && players.every((p, i) => this.panels[i].pid === p.pid);
    if (same) return;
    const stage = $('ws-stage');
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
          <div class="ws-slots" hidden>
            <div class="ws-slot" data-s="0"><em>LEFT HALF</em><b>—</b></div>
            <div class="ws-slot" data-s="1"><em>RIGHT HALF</em><b>—</b></div>
          </div>
          <div class="ws-strip" hidden></div>
          <div class="cs-name"></div>
          <div class="cs-status"></div>
        </div>`;
      (el.querySelector('.cs-name') as HTMLElement).textContent = p.name;
      stage.appendChild(el);
      return { pid: p.pid, el, shown: '' };
    });
    this.app.showroom.setCount(players.length);
  }

  private sync() {
    this.build();
    const players = this.app.session.active();
    players.forEach((p, i) => {
      const panel = this.panels[i];
      const sel = this.picks(p);
      const slots = this.slots(p);
      // the model shows what the player has under the cursor (on the phone the last weapon tapped)
      const show = slots > 1 && this.app.local(p) ? this.cursor : sel[sel.length - 1];
      if (this.kind === 'gun') this.app.showroom.setGun(i, GUNS[this.idx(p)] ?? GUNS[0]);
      else this.app.showroom.setSec(i, SECONDARIES[show] ?? SECONDARIES[0]);
      const key = `${sel.join('+')}|${slots}|${show}|${p.ready}`;
      if (panel.shown === key) return;
      panel.shown = key;
      const q = (s: string) => panel.el.querySelector(s) as HTMLElement;
      const two = slots > 1;
      panel.el.classList.toggle('two', two);
      q('.cs-car').textContent = two ? 'TWO FIRE 2 WEAPONS' : this.step.name(sel[0]);
      // On the junk cars you can see what sits in the left and in the right half of the FIRE 2 button,
      // and the whole catalogue with the cursor below it – so the choice reads at a glance.
      q('.ws-slots').hidden = !two;
      q('.ws-strip').hidden = !two;
      if (two) {
        panel.el.querySelectorAll<HTMLElement>('.ws-slot').forEach((box, k) => {
          const pick = sel[k];
          (box.querySelector('b') as HTMLElement).textContent = pick === undefined ? '— empty —' : this.step.name(pick);
          box.classList.toggle('empty', pick === undefined);
        });
        const strip = q('.ws-strip');
        const cur = this.app.local(p) ? this.cursor : -1;
        const want = `${sel.join('+')}|${cur}`;
        if (strip.dataset.k !== want) {
          strip.dataset.k = want;
          strip.innerHTML = SECONDARIES.map((it, k) => {
            const at = sel.indexOf(k);
            const cls = ['ws-chip', at >= 0 ? 'on' : '', k === cur ? 'cur' : ''].filter(Boolean).join(' ');
            const mark = at >= 0 ? `<i>${at === 0 ? 'L' : 'R'}</i>` : '';
            return `<span class="${cls}">${mark}${it.name}</span>`;
          }).join('');
        }
      }
      panel.el.classList.toggle('ready', p.ready);
      const need = slots - sel.length;
      q('.cs-status').textContent = p.ready ? '✔ CONFIRMED'
        : !this.app.local(p) ? (need > 0 ? `pick ${need} more · on the phone` : 'picking on the phone…')
          : two ? '←/→ cursor · SPACE adds / removes · ENTER confirm'
            : '←/→ pick · ENTER confirm';
    });
    const all = this.allReady();
    $('ws-banner').hidden = !all;
    if (all && this.startT < 0) this.startT = STEP_DELAY;
    if (!all) this.startT = -1;
    const waiting = players.filter((p) => !p.ready).map((p) => p.name);
    const btn = this.kind === 'gun' ? 'FIRE 1' : 'FIRE 2';
    const anyTwo = players.some((p) => this.slots(p) > 1);
    $('ws-title').textContent = anyTwo ? 'PICK TWO WEAPONS · FIRE 2' : this.step.title;
    $('ws-hint').textContent = all
      ? 'EVERYONE CONFIRMED!'
      : `CONFIRM YOUR WEAPON (THE ${btn} BUTTON) · WAITING FOR: ${waiting.join(', ')}`;
  }

  private allReady(): boolean {
    const players = this.app.session.active();
    return players.length > 0 && players.every((p) => p.ready);
  }

  /** With two slots the second weapon has to be filled in on entry, so the player is not left with nothing. */
  private fillSlots(p: Player) {
    if (this.kind !== 'sec') return;
    if (this.slots(p) < 2) { p.secIdx2 = -1; return; }
    if (p.secIdx2 < 0 || p.secIdx2 === p.secIdx) {
      p.secIdx2 = (p.secIdx + 1) % SECONDARIES.length;
    }
  }

  /** Sends the player the catalogue with previews. */
  private sendCatalog(p: Player) {
    if (p.pid === KBD) return;
    const list = this.kind === 'gun' ? GUNS : SECONDARIES;
    list.forEach((it, idx) => {
      this.app.session.send(p, {
        type: 'catalog', kind: this.kind, idx, total: list.length, name: it.name, tagline: it.tagline,
        img: this.kind === 'gun' ? this.app.showroom.gunThumbnail(GUNS[idx]) : this.app.showroom.secThumbnail(SECONDARIES[idx]),
        ratings: [],
      });
    });
  }

  // ------------------------------------------------------------ Screen
  enter() {
    const { app } = this;
    app.phase = this.step.phase;
    this.startT = -1;
    for (const p of app.session.players.values()) { p.ready = false; this.fillSlots(p); }
    this.cursor = app.session.keyboard ? this.idx(app.session.keyboard) : 0;
    this.panels = [];
    $('ws-title').textContent = this.step.title;
    $('weaponselect').hidden = false;
    this.sync();
    for (const p of app.session.active()) this.sendCatalog(p);
  }

  exit() {
    $('weaponselect').hidden = true;
    $('ws-banner').hidden = true;
  }

  refresh() {
    if (this.app.phase === this.step.phase) this.sync();
  }

  /** PC mode: the cursor in the catalogue belongs to the mirror's keyboard. */
  follow() {
    const link = this.app.link;
    if (link) this.cursor = link.cursorIdx;
  }

  playerJoined(p: Player) {
    p.ready = false;
    this.fillSlots(p);
    this.sendCatalog(p);
  }

  update(dt: number) {
    const { app } = this;
    if (!app.session.active().length) { app.show('lobby'); return; }
    app.showroom.update(dt);
    if (this.startT >= 0) {
      this.startT -= dt;
      if (this.startT <= 0) { this.startT = -1; if (this.allReady()) app.show(this.step.next); }
    }
  }

  render(): boolean {
    this.app.showroom.render(this.panels.map((p) => {
      const r = p.el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    }));
    return true;
  }

  command(p: Player, m: CtrlMsg) {
    const { app } = this;
    if (m.type === 'pick') {
      if (p.ready || !Number.isInteger(m.idx) || m.idx < 0 || m.idx >= this.step.count()) return;
      this.toggle(p, m.idx);
      app.audio.ui();
    } else if (m.type === 'ready') {
      if (m.on && !this.canReady(p)) return;    // without both weapons it cannot be confirmed
      p.ready = !!m.on;
      if (p.ready) app.audio.lap(); else app.audio.ui();
    } else if (m.type === 'back') {
      if (p.ready) p.ready = false;
      else { app.show(this.step.back); return; }
    } else return;
    app.session.changed();
  }

  key(e: KeyboardEvent) {
    const kp = this.app.session.keyboard;
    if (e.code === 'Escape' || e.code === 'Backspace') {
      if (kp?.ready) this.command(kp, { type: 'ready', on: false });
      else this.app.show(this.step.back);
      return;
    }
    if (!kp) return;
    const n = this.step.count();
    const i = this.cursor % n;
    // with two slots the arrows move a cursor and SPACE adds a weapon; with one the arrows pick directly
    const two = this.slots(kp) > 1;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      this.cursor = (i + n - 1) % n;
      if (!two) this.command(kp, { type: 'pick', idx: this.cursor }); else this.app.session.changed();
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      this.cursor = (i + 1) % n;
      if (!two) this.command(kp, { type: 'pick', idx: this.cursor }); else this.app.session.changed();
    } else if (e.code === 'Space' && two) {
      this.command(kp, { type: 'pick', idx: this.cursor });
    } else if (e.code === 'Enter' || e.code === 'Space') {
      this.command(kp, { type: 'ready', on: !kp.ready });
    }
  }
}
