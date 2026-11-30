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

  /**
   * How many weapons a player picks in this step: one for FIRE 1, and for FIRE 2 what the car carries
   * (two on the junk cars) – or what the cheat gives them, which is four on the keyboard.
   */
  private slots(p: Player): number {
    return this.kind === 'sec' ? this.app.secSlotsOf(p.pid, p.carIdx) : 1;
  }

  /** The player's chosen weapons in the order they tapped them (the first is always filled). */
  private picks(p: Player): number[] {
    if (this.kind === 'gun') return [p.gunIdx];
    return [p.secIdx, p.secIdx2, p.secIdx3, p.secIdx4].filter((i) => i >= 0);
  }

  /** Writes the list back into the four fields; -1 means the slot is empty. */
  private setPicks(p: Player, list: number[]) {
    p.secIdx = list[0] ?? 0;
    p.secIdx2 = list[1] ?? -1;
    p.secIdx3 = list[2] ?? -1;
    p.secIdx4 = list[3] ?? -1;
  }

  /** What each slot is called in this player's hands: keys on the keyboard, button halves on a phone. */
  private slotLabels(p: Player, slots: number): string[] {
    if (p.pid === KBD) return ['E', 'R', 'T', 'F'].slice(0, slots);
    return slots > 2 ? ['1st', '2nd', '3rd', '4th'].slice(0, slots) : ['LEFT HALF', 'RIGHT HALF'];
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
    const slots = this.slots(p);
    if (slots < 2) { this.setPicks(p, [i]); return; }
    const cur = this.picks(p);
    const at = cur.indexOf(i);
    // tapping one that is already in: it comes out, and at least one weapon is always left behind
    if (at >= 0) {
      const rest = cur.filter((x) => x !== i);
      this.setPicks(p, rest.length ? rest : [i]);
      return;
    }
    // there is room: it goes on the end. Full: the oldest makes way, so tapping on never fails
    this.setPicks(p, cur.length < slots ? [...cur, i] : [...cur.slice(1), i]);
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
            <div class="ws-slot" data-s="0"><em></em><b>—</b></div>
            <div class="ws-slot" data-s="1"><em></em><b>—</b></div>
            <div class="ws-slot" data-s="2"><em></em><b>—</b></div>
            <div class="ws-slot" data-s="3"><em></em><b>—</b></div>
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
      q('.cs-car').textContent = two ? `${slots} FIRE 2 WEAPONS` : this.step.name(sel[0]);
      // On the junk cars you can see what sits in the left and in the right half of the FIRE 2 button,
      // and the whole catalogue with the cursor below it – so the choice reads at a glance.
      q('.ws-slots').hidden = !two;
      q('.ws-strip').hidden = !two;
      if (two) {
        const labels = this.slotLabels(p, slots);
        panel.el.querySelectorAll<HTMLElement>('.ws-slot').forEach((box, k) => {
          box.hidden = k >= slots;
          if (k >= slots) return;
          const pick = sel[k];
          (box.querySelector('em') as HTMLElement).textContent = labels[k] ?? '';
          (box.querySelector('b') as HTMLElement).textContent = pick === undefined ? '— empty —' : this.step.name(pick);
          box.classList.toggle('empty', pick === undefined);
        });
        panel.el.classList.toggle('four', slots > 2);
        const strip = q('.ws-strip');
        const cur = this.app.local(p) ? this.cursor : -1;
        const want = `${sel.join('+')}|${cur}`;
        if (strip.dataset.k !== want) {
          strip.dataset.k = want;
          strip.innerHTML = SECONDARIES.map((it, k) => {
            const at = sel.indexOf(k);
            const cls = ['ws-chip', at >= 0 ? 'on' : '', k === cur ? 'cur' : ''].filter(Boolean).join(' ');
            const mark = at >= 0 ? `<i>${labels[at] ? labels[at][0] : at + 1}</i>` : '';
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
    const most = Math.max(1, ...players.map((p) => this.slots(p)));
    const words = ['', 'ONE', 'TWO', 'THREE', 'FOUR'][most] ?? String(most);
    $('ws-title').textContent = most > 1 ? `PICK ${words} WEAPONS · FIRE 2` : this.step.title;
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
    const slots = this.slots(p);
    // whatever is already picked stays; the empty slots are filled with the next weapons in the
    // catalogue, each one different, so nobody ever drops into a race with an empty slot
    const list: number[] = [];
    for (const i of this.picks(p)) if (list.length < slots && !list.includes(i)) list.push(i);
    if (!list.length) list.push(p.secIdx >= 0 ? p.secIdx : 0);
    for (let step = 1; list.length < slots && step <= SECONDARIES.length; step++) {
      const i = (list[0] + step) % SECONDARIES.length;
      if (!list.includes(i)) list.push(i);
    }
    this.setPicks(p, list);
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
