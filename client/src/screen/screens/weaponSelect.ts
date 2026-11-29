/**
 * Výběr zbraní – jedna obrazovka pro oba kroky: primární (FIRE 1) a sekundární (FIRE 2).
 * Pořadí: auta → zbraň FIRE 1 → zbraň FIRE 2 → závod.
 *
 * Stejná logika jako výběr aut: na telefonu si hráč ťukne na zbraň v mřížce a pak ji POTVRDÍ,
 * na obrazovce má každý hráč svůj výřez s 3D modelem zbraně.
 * Klávesnice na PC: ←/→ zbraň, ENTER potvrdit, ESC o krok zpět.
 *
 * Nabídky se staví z game/content/guns.ts a game/content/secondaries.ts – přidáním položky
 * do seznamu se zbraň objeví tady i na telefonu.
 */
import { PLAYER_COLORS, hexCss } from '../../game/cars';
import { secSlots } from '../../game/content/cars';
import { GUNS } from '../../game/content/guns';
import { SECONDARIES } from '../../game/content/secondaries';
import type { CtrlMsg, PickKind } from '../../shared/protocol';
import { $, App, Screen, ScreenName } from '../app';
import { KBD, Player } from '../session';

/** jak dlouho po potvrzení posledního hráče se čeká, než se jde dál (s) */
const STEP_DELAY = 1.3;

interface Panel {
  pid: string;
  el: HTMLElement;
  /** co je v panelu vypsané, ať se nepřepisuje zbytečně */
  shown: string;
}

/** Čím se oba kroky liší – zbytek obrazovky je společný. */
const STEP = {
  gun: {
    phase: 'guns' as const,
    title: 'VYBER ZBRAŇ · FIRE 1',
    count: () => GUNS.length,
    name: (i: number) => (GUNS[i] ?? GUNS[0]).name,
    back: 'cars' as ScreenName,
    next: 'secs' as ScreenName,
  },
  sec: {
    phase: 'secs' as const,
    title: 'VYBER ZBRAŇ · FIRE 2',
    count: () => SECONDARIES.length,
    name: (i: number) => (SECONDARIES[i] ?? SECONDARIES[0]).name,
    back: 'guns' as ScreenName,
    next: 'race' as ScreenName,
  },
};

export class WeaponSelectScreen implements Screen {
  private panels: Panel[] = [];
  private startT = -1;
  /** kurzor v nabídce pro klávesnici (u dvou slotů se vybírá MEZERNÍKEM) */
  private cursor = 0;

  constructor(private app: App, private kind: Exclude<PickKind, 'car'>) {}

  private get step() { return STEP[this.kind]; }

  /** Kolik zbraní si hráč v tomhle kroku vybírá (FIRE 2 u šrotu dvě). */
  private slots(p: Player): number {
    return this.kind === 'sec' ? secSlots(p.carIdx) : 1;
  }

  /** Vybrané zbraně hráče v pořadí, v jakém je ťukal. */
  private picks(p: Player): number[] {
    if (this.kind === 'gun') return [p.gunIdx];
    return p.secIdx2 >= 0 ? [p.secIdx, p.secIdx2] : [p.secIdx];
  }

  /** Index vybrané zbraně daného hráče (ta, co se ukazuje na modelu). */
  private idx(p: Player): number {
    return this.kind === 'gun' ? p.gunIdx : p.secIdx;
  }

  /**
   * Ťuknutí na zbraň. U jednoho slotu prostě přepne výběr; u dvou se zbraň přidá nebo
   * odebere a nejstarší vypadne, takže se dá klikat dokola bez odznačování.
   */
  private toggle(p: Player, i: number) {
    if (this.kind === 'gun') { p.gunIdx = i; return; }
    if (this.slots(p) < 2) { p.secIdx = i; p.secIdx2 = -1; return; }
    const cur = this.picks(p);
    const at = cur.indexOf(i);
    if (at >= 0) {
      // odebrání: zůstane ta druhá (a pokud byla jen jedna, nechá se být)
      const rest = cur.filter((x) => x !== i);
      p.secIdx = rest[0] ?? i;
      p.secIdx2 = -1;
      return;
    }
    if (cur.length < 2) { p.secIdx2 = cur.length === 1 ? i : -1; if (cur.length === 0) p.secIdx = i; return; }
    // obě obsazené: nejstarší pustí místo nové
    p.secIdx = cur[1];
    p.secIdx2 = i;
  }

  /** Může hráč potvrdit? U dvou slotů až když má vybrané obě zbraně. */
  private canReady(p: Player): boolean {
    return this.picks(p).length >= this.slots(p);
  }

  // ------------------------------------------------------------ panely hráčů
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
        <div class="cs-stamp">PŘIPRAVEN</div>
        <div class="cs-plate">
          <div class="cs-car"></div>
          <div class="ws-slots" hidden>
            <div class="ws-slot" data-s="0"><em>LEVÁ PŮLKA</em><b>—</b></div>
            <div class="ws-slot" data-s="1"><em>PRAVÁ PŮLKA</em><b>—</b></div>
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
      // na modelu je to, co má hráč pod kurzorem (na telefonu poslední ťuknutá zbraň)
      const show = slots > 1 && p.pid === KBD ? this.cursor : sel[sel.length - 1];
      if (this.kind === 'gun') this.app.showroom.setGun(i, GUNS[this.idx(p)] ?? GUNS[0]);
      else this.app.showroom.setSec(i, SECONDARIES[show] ?? SECONDARIES[0]);
      const key = `${sel.join('+')}|${slots}|${show}|${p.ready}`;
      if (panel.shown === key) return;
      panel.shown = key;
      const q = (s: string) => panel.el.querySelector(s) as HTMLElement;
      const two = slots > 1;
      panel.el.classList.toggle('two', two);
      q('.cs-car').textContent = two ? 'DVĚ ZBRANĚ FIRE 2' : this.step.name(sel[0]);
      // U šrotu je vidět, co sedí v levé a co v pravé půlce tlačítka FIRE 2,
      // a pod tím celá nabídka s kurzorem – ať je výběr čitelný na první pohled.
      q('.ws-slots').hidden = !two;
      q('.ws-strip').hidden = !two;
      if (two) {
        panel.el.querySelectorAll<HTMLElement>('.ws-slot').forEach((box, k) => {
          const pick = sel[k];
          (box.querySelector('b') as HTMLElement).textContent = pick === undefined ? '— prázdné —' : this.step.name(pick);
          box.classList.toggle('empty', pick === undefined);
        });
        const strip = q('.ws-strip');
        const cur = p.pid === KBD ? this.cursor : -1;
        const want = `${sel.join('+')}|${cur}`;
        if (strip.dataset.k !== want) {
          strip.dataset.k = want;
          strip.innerHTML = SECONDARIES.map((it, k) => {
            const at = sel.indexOf(k);
            const cls = ['ws-chip', at >= 0 ? 'on' : '', k === cur ? 'cur' : ''].filter(Boolean).join(' ');
            const mark = at >= 0 ? `<i>${at === 0 ? 'L' : 'P'}</i>` : '';
            return `<span class="${cls}">${mark}${it.name}</span>`;
          }).join('');
        }
      }
      panel.el.classList.toggle('ready', p.ready);
      const need = slots - sel.length;
      q('.cs-status').textContent = p.ready ? '✔ POTVRZENO'
        : p.pid !== KBD ? (need > 0 ? `vyber ještě ${need} · na telefonu` : 'vybírá na telefonu…')
          : two ? '←/→ kurzor · MEZERNÍK přidá / ubere · ENTER potvrď'
            : '←/→ vyber · ENTER potvrď';
    });
    const all = this.allReady();
    $('ws-banner').hidden = !all;
    if (all && this.startT < 0) this.startT = STEP_DELAY;
    if (!all) this.startT = -1;
    const waiting = players.filter((p) => !p.ready).map((p) => p.name);
    const btn = this.kind === 'gun' ? 'FIRE 1' : 'FIRE 2';
    const anyTwo = players.some((p) => this.slots(p) > 1);
    $('ws-title').textContent = anyTwo ? 'VYBER DVĚ ZBRANĚ · FIRE 2' : this.step.title;
    $('ws-hint').textContent = all
      ? 'VŠICHNI POTVRDILI!'
      : `POTVRĎTE ZBRAŇ (TLAČÍTKO ${btn}) · ČEKÁ SE NA: ${waiting.join(', ')}`;
  }

  private allReady(): boolean {
    const players = this.app.session.active();
    return players.length > 0 && players.every((p) => p.ready);
  }

  /** Dvěma sloty se musí při vstupu doplnit druhá zbraň, ať hráč nestojí před prázdnem. */
  private fillSlots(p: Player) {
    if (this.kind !== 'sec') return;
    if (this.slots(p) < 2) { p.secIdx2 = -1; return; }
    if (p.secIdx2 < 0 || p.secIdx2 === p.secIdx) {
      p.secIdx2 = (p.secIdx + 1) % SECONDARIES.length;
    }
  }

  /** Pošle hráči nabídku i s náhledy. */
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
      if (m.on && !this.canReady(p)) return;    // bez obou zbraní se potvrdit nedá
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
    // u dvou slotů jezdí šipky kurzorem a MEZERNÍK zbraň přidává; u jednoho šipky rovnou vybírají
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
