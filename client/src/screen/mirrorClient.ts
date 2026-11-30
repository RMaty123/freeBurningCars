/**
 * PC mode, the mirror's side: this page shows the same thing as the main computer.
 *
 * The page is the very same one as the screen – the same lobby, the same pickers, the same split screen
 * and the same HUD – only the simulation is not ours. Instead of stepping it we write the numbers that
 * arrive from the main screen into our own cars (see shared/mirror.ts) and draw them with the usual renderer.
 *
 * Snapshots come about twenty times a second, which would be visibly choppy, so the picture is drawn a
 * fraction of a second behind the newest one and the cars are interpolated between the last two. The
 * keyboard then behaves exactly like the buttons on a phone: it sends commands and driving input,
 * and what comes back is what the main screen decided.
 */
import { CAR_TYPES, secSlots } from '../game/content/cars';
import { GUNS, gunAt } from '../game/content/guns';
import { SECONDARIES, secAt } from '../game/content/secondaries';
import { CarEntry, Sim, SimEvent } from '../game/sim';
import {
  CAR_N, CAR_S, DELAY_MAX, DELAY_MIN, DROP_DEFS, applyCar, applyCarSlow,
  type MirrorSetup, type MirrorSnap,
} from '../shared/mirror';
import { EMPTY_INPUT, packInput, type HostMsg, type InputState, type Phase } from '../shared/protocol';
import type { App, ScreenName } from './app';
import type { Player } from './session';

/** Which screen belongs to which phase – during a race all three phases live on the race screen. */
const SCREEN_OF: Record<Phase, ScreenName> = {
  lobby: 'lobby', track: 'track', cars: 'cars', guns: 'guns', secs: 'secs',
  countdown: 'race', race: 'race', results: 'race',
};

/** The hook is the only dropped thing whose own numbers the renderer never asks for. */
const HOOK_DEF = SECONDARIES.find((s) => s.id === 'hook')!;
const SMOKE_GUN = GUNS.find((g) => g.kind === 'smoke')!;

export class MirrorClient {
  /** the simulation built from the main screen's setup – only this one is driven by snapshots */
  private sim: Sim | null = null;
  /** the two newest snapshots; the picture lives between them */
  private older: MirrorSnap | null = null;
  private newer: MirrorSnap | null = null;
  /**
   * Keeping time with the main screen. We never run a clock of our own that could drift: the picture is
   * placed at `arrival time − offset − delay`, where the offset is how far this computer's clock sits
   * from the other one's (the smallest gap seen wins, since that packet was the least delayed), and the
   * delay is measured from how often snapshots really arrive and how evenly.
   */
  private offset = 0;
  private gap = 0.05;
  private jitter = 0.01;
  private lastArrive = 0;
  /** events that arrived with a snapshot and have not been handed to the game yet */
  private queue: SimEvent[] = [];
  /** the engine switch (we hold its state, the same as the button on a phone does) */
  private engine = true;
  /** the cursor in the catalogue – only cars with two FIRE 2 slots need it */
  private cursor = 0;
  private input: InputState = { ...EMPTY_INPUT };
  private lastSent = -1;
  private sentAt = 0;

  constructor(private app: App, readonly pid: string) {}

  /** Is this the simulation we drive from snapshots? (In a menu the backdrop demo runs locally.) */
  owns(sim: Sim): boolean {
    return this.sim === sim && !!this.newer;
  }

  private me(): Player | undefined {
    return this.app.session.players.get(this.pid);
  }

  // ------------------------------------------------------------ messages from the main screen
  message(m: HostMsg) {
    switch (m.type) {
      case 'room': this.app.applyRoom(m.info); break;
      case 'scene': this.applyScene(m); break;
      case 'setup': this.build(m.s); break;
      case 'snap': {
        // an older packet that overtook a newer one on the way has nothing to add
        if (this.newer && m.s.t <= this.newer.t) break;
        const now = performance.now() / 1000;
        if (this.lastArrive) {
          const g = now - this.lastArrive;
          this.gap += (g - this.gap) * 0.12;
          this.jitter += (Math.abs(g - this.gap) - this.jitter) * 0.12;
        }
        this.lastArrive = now;
        // the least delayed packet sets the offset; it is allowed to drift back up slowly, so a single
        // lucky packet cannot pin the picture too far forward for the rest of the race
        const off = now - m.s.t;
        this.offset = this.offset === 0 ? off : Math.min(off, this.offset + 0.003);
        // what is left out of a snapshot has not changed since the last one
        if (!m.s.d) m.s.d = this.newer?.d;
        if (!m.s.m) m.s.m = this.newer?.m;
        if (!m.s.u) m.s.u = this.newer?.u;
        if (!m.s.s) m.s.s = this.newer?.s;
        this.older = this.newer ?? m.s;
        this.newer = m.s;
        for (const e of m.s.e) this.queue.push(e);
        break;
      }
      case 'kicked': this.app.toast(m.reason, 6000); break;
      default: break; // state / hud / catalog / buzz / pong belong to a phone
    }
  }

  private applyScene(m: Extract<HostMsg, { type: 'scene' }>) {
    const { app } = this;
    const s = m.s;
    app.session.room = s.room;
    app.session.applyPlayers(s.players);
    // the settings are the main screen's; here they are only drawn
    app.settings.trackIdx = s.trackIdx;
    app.settings.laps = s.laps;
    app.settings.diff = s.diff;
    app.settings.bots = s.bots;
    app.settings.tilt = s.tilt;
    app.settings.cheats = s.cheats;
    app.settings.infAmmo = s.infAmmo;
    app.settings.twoSecs = s.twoSecs;
    app.phase = s.phase;
    const racing = s.phase === 'countdown' || s.phase === 'race' || s.phase === 'results';
    // back out of a race: the snapshots stop and the local menu backdrop takes over again
    if (!racing && this.sim) { this.sim = null; this.older = this.newer = null; this.queue.length = 0; app.raceViews = []; }
    const want = SCREEN_OF[s.phase];
    // a race is only shown once its setup has arrived – without a simulation there would be nothing to draw
    if (want === 'race' && !this.sim) return;
    // Switch only when we are not already there. Showing the same screen again would run its exit(),
    // and the race screen clears the HUD on the way out – the race would then be drawn without panels.
    if (app.screenName !== want) app.show(want);
    else this.redraw();
  }

  /** A race started on the main screen – build the same one here. */
  private build(s: MirrorSetup) {
    const { app } = this;
    app.settings.trackIdx = s.track;
    app.loadWorld(s.track);
    const entries: CarEntry[] = s.cars.map((m) => ({
      name: m.n, color: m.c, tagColor: m.t, typeIdx: m.ty, stats: CAR_TYPES[m.ty] ?? CAR_TYPES[0],
      gun: gunAt(m.g), sec: secAt(m.s), sec2: m.s2 >= 0 ? secAt(m.s2) : null,
      human: m.h, pid: m.p,
    }));
    const sim = new Sim(app.track(s.track), entries, { laps: s.laps });
    this.sim = sim;
    app.raceViews = s.views.filter((id) => id >= 0 && id < sim.cars.length);
    this.older = this.newer = null;
    this.queue.length = 0;
    this.offset = 0; this.gap = 0.05; this.jitter = 0.01; this.lastArrive = 0;
    this.engine = true;
    app.sim = sim;
    app.attractIdx = -1;
    app.show('race');
    app.view.setSim(sim, app.raceViews);
    app.applyViews();
    app.hud.show(true);
    app.audio.setEngines(app.raceViews);
  }

  // ------------------------------------------------------------ one frame
  /**
   * Writes the state from the snapshots into our cars and returns the events to be played.
   * Called from App.frame instead of a simulation step.
   */
  apply(sim: Sim, dt: number): SimEvent[] {
    const b = this.newer;
    if (!b) return [];
    const a = this.older ?? b;
    // about a gap and a half behind, plus room for how unevenly the packets have been arriving
    const delay = Math.max(DELAY_MIN, Math.min(DELAY_MAX, this.gap * 1.5 + this.jitter * 2));
    const at = performance.now() / 1000 - this.offset - delay;
    const span = b.t - a.t;
    const k = span > 1e-4 ? Math.max(0, Math.min(1, (at - a.t) / span)) : 1;
    const pairs = a.c.length === b.c.length;

    for (let i = 0; i < sim.cars.length; i++) {
      const at = i * CAR_N;
      if (at + CAR_N > b.c.length) break;
      applyCar(sim.cars[i], pairs ? a.c : b.c, b.c, at, k);
    }

    if (b.s) for (let i = 0; i < sim.cars.length && (i + 1) * CAR_S <= b.s.length; i++) applyCarSlow(sim.cars[i], b.s, i * CAR_S);

    // how far past the newest snapshot the picture already is – things that fly are carried on by it
    const ahead = Math.max(0, Math.min(0.12, at + delay - b.t));
    this.bullets(sim, b, ahead);
    this.rockets(sim, b, ahead);
    this.hooks(sim, b);
    this.waves(sim, b);
    if (b.d) this.drops(sim, b.d);
    if (b.m) this.bombs(sim, b.m);
    if (b.f) this.smokes(sim, b.f);
    if (b.u) {
      const taken = new Set(b.u);
      for (const p of sim.pickups) p.cooldown = taken.has(p.id) ? 1 : 0;
    }
    sim.phase = b.p === 0 ? 'countdown' : b.p === 1 ? 'racing' : 'over';

    const ev = this.queue;
    this.queue = [];
    return ev;
  }

  /** Grows or shrinks a list without throwing the objects away (a race drops a lot of things). */
  private fit<T>(list: T[], n: number, make: () => T): T[] {
    while (list.length < n) list.push(make());
    if (list.length > n) list.length = n;
    return list;
  }

  private bullets(sim: Sim, s: MirrorSnap, ahead: number) {
    const n = (s.b.length / 6) | 0;
    const list = this.fit(sim.bullets, n, () => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, life: 1, owner: 0, ti: 0, gun: GUNS[0] }));
    for (let i = 0; i < n; i++) {
      const o = i * 6, b = list[i];
      b.vx = s.b[o + 3]; b.vz = s.b[o + 4];
      // a tracer covers metres between snapshots, so it is carried on along its own flight
      b.x = s.b[o] + b.vx * ahead;
      b.y = s.b[o + 1];
      b.z = s.b[o + 2] + b.vz * ahead;
      b.gun = gunAt(s.b[o + 5]);
    }
  }

  private rockets(sim: Sim, s: MirrorSnap, ahead: number) {
    const n = (s.r.length / 5) | 0;
    const list = this.fit(sim.rockets, n, () => ({ x: 0, y: 0, z: 0, h: 0, speed: 0, life: 1, owner: 0, target: -1, ti: 0, id: 0 }));
    for (let i = 0; i < n; i++) {
      const o = i * 5, r = list[i];
      r.h = s.r[o + 3]; r.speed = s.r[o + 4];
      r.x = s.r[o] + Math.sin(r.h) * r.speed * ahead;
      r.y = s.r[o + 1];
      r.z = s.r[o + 2] + Math.cos(r.h) * r.speed * ahead;
      r.id = i;
    }
  }

  private drops(sim: Sim, d: number[]) {
    const s = { d };
    const n = (s.d.length / 10) | 0;
    const list = this.fit(sim.drops, n, () => ({ x: 0, z: 0, y: 0, gy: 0, vx: 0, vz: 0, vy: 0, roll: 0, yaw: 0, owner: 0, arm: 0, life: 1, fuse: 0, def: DROP_DEFS[0], id: 0 }));
    for (let i = 0; i < n; i++) {
      const o = i * 10, d = list[i];
      d.x = s.d[o]; d.y = s.d[o + 1]; d.z = s.d[o + 2]; d.gy = s.d[o + 3];
      d.roll = s.d[o + 4]; d.yaw = s.d[o + 5]; d.arm = s.d[o + 6]; d.fuse = s.d[o + 7];
      d.id = s.d[o + 8];
      d.def = DROP_DEFS[s.d[o + 9]] ?? DROP_DEFS[0];
    }
  }

  private smokes(sim: Sim, f: number[]) {
    const n = (f.length / 6) | 0;
    const list = this.fit(sim.smokes, n, () => ({
      owner: 0, x: 0, z: 0, y: 0, t: 0, r: 0, rMax: SMOKE_GUN.smokeR ?? 7,
      life: SMOKE_GUN.smokeLife ?? 14, fuse: -1, gun: SMOKE_GUN, id: 0,
    }));
    for (let i = 0; i < n; i++) {
      const o = i * 6, s = list[i];
      s.x = f[o]; s.y = f[o + 1]; s.z = f[o + 2]; s.r = f[o + 3]; s.owner = f[o + 4]; s.id = f[o + 5];
    }
  }

  private hooks(sim: Sim, s: MirrorSnap) {
    const n = (s.k.length / 7) | 0;
    const list = this.fit(sim.hooks, n, () => ({
      owner: 0, target: -1, x: 0, z: 0, y: 0, vx: 0, vz: 0, state: 'fly' as const,
      flown: 0, t: 0, taut: 0, strained: false, def: HOOK_DEF, id: 0,
    }));
    for (let i = 0; i < n; i++) {
      const o = i * 7, h = list[i];
      h.owner = s.k[o]; h.x = s.k[o + 1]; h.y = s.k[o + 2]; h.z = s.k[o + 3]; h.id = s.k[o + 4];
      // the target and how tight the rope is: the mirror draws the strain and the smoking tyres by them
      h.target = s.k[o + 5]; h.taut = s.k[o + 6];
    }
  }

  private waves(sim: Sim, s: MirrorSnap) {
    const n = (s.w.length / 6) | 0;
    const list = this.fit(sim.waves, n, () => ({ owner: 0, x: 0, z: 0, y: 0, t: 0, r: 0, gun: GUNS[0], hit: [] as number[], id: 0 }));
    for (let i = 0; i < n; i++) {
      const o = i * 6, w = list[i];
      w.x = s.w[o]; w.y = s.w[o + 1]; w.z = s.w[o + 2]; w.t = s.w[o + 3]; w.r = s.w[o + 4];
      w.gun = gunAt(s.w[o + 5]);
      w.id = i;
    }
  }

  private bombs(sim: Sim, m: number[]) {
    const s = { m };
    const n = (s.m.length / 5) | 0;
    const list = this.fit(sim.bombs, n, () => ({ id: 0, x: 0, z: 0, y: 0, vy: 0, gy: 0, eta: 0 }));
    for (let i = 0; i < n; i++) {
      const o = i * 5, b = list[i];
      b.x = s.m[o]; b.y = s.m[o + 1]; b.z = s.m[o + 2]; b.gy = s.m[o + 3]; b.eta = s.m[o + 4];
      b.id = i;
    }
  }

  // ------------------------------------------------------------ driving input
  /**
   * The keyboard is read and sent exactly like the buttons on a phone: one small packet,
   * only on change, with a keep-alive so a lost one cannot leave a button stuck down.
   */
  tick() {
    const { app } = this;
    const racing = app.phase === 'countdown' || app.phase === 'race';
    const keys = app.keys;
    const k = (...c: string[]) => racing && c.some((x) => keys.has(x));
    const i = this.input;
    i.s = (k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0);
    i.b = k('ArrowDown', 'KeyS') ? 1 : 0;
    i.f = k('KeyQ', 'Space');
    i.r = k('KeyE');
    i.r3 = k('KeyT');
    i.r4 = k('KeyF');
    i.r2 = k('KeyR');
    i.d = k('KeyW', 'ShiftLeft', 'ShiftRight');
    const n = packInput(i);
    const now = performance.now();
    if (n === this.lastSent && now - this.sentAt < 35) return;
    this.lastSent = n;
    this.sentAt = now;
    app.session.sendInput(n);
  }

  // ------------------------------------------------------------ keyboard
  /** Everything the keyboard does here is sent to the main screen – nothing is decided locally. */
  key(e: KeyboardEvent): void {
    const { app } = this;
    const s = app.session;
    const code = e.code;
    if (code === 'KeyP') { this.leave(); return; }
    if (code === 'Equal' || code === 'NumpadAdd') { this.app.toggleSolo(); return; }   // the same as H
    switch (app.phase) {
      case 'lobby':
        if (code === 'Enter' || code === 'Space') s.sendCtrl({ type: 'select' });
        else if (code === 'KeyL') s.sendCtrl({ type: 'laps', dir: 1 });
        else if (code === 'KeyB') s.sendCtrl({ type: 'bots', dir: 1 });
        break;
      case 'track':
        if (code === 'ArrowLeft' || code === 'KeyA') s.sendCtrl({ type: 'nav', dir: -1 });
        else if (code === 'ArrowRight' || code === 'KeyD') s.sendCtrl({ type: 'nav', dir: 1 });
        else if (code === 'Enter' || code === 'Space') s.sendCtrl({ type: 'select' });
        else if (code === 'Escape' || code === 'Backspace') s.sendCtrl({ type: 'back' });
        break;
      case 'cars': this.pick(code, CAR_TYPES.length, this.me()?.carIdx ?? 0, false); break;
      case 'guns': this.pick(code, GUNS.length, this.me()?.gunIdx ?? 0, false); break;
      case 'secs': {
        // the mirror is a keyboard too, so with the cheat on it picks the same four slots
        const me = this.me();
        const two = (me ? this.app.secSlotsOf(me.pid, me.carIdx) : 1) > 1;
        this.pick(code, SECONDARIES.length, two ? this.cursor : me?.secIdx ?? 0, two);
        break;
      }
      case 'countdown':
      case 'race':
        // X = the engine switch, Y = the braking assist – the same two the phone has
        if (code === 'KeyX') { this.engine = !this.engine; s.sendCtrl({ type: 'engine', on: this.engine }); }
        else if (code === 'KeyY') s.sendCtrl({ type: 'assist' });
        break;
      case 'results':
        if (code === 'Enter' || code === 'Space' || code === 'Escape') s.sendCtrl({ type: 'select' });
        break;
    }
  }

  /**
   * The pickers. With one slot the arrows pick straight away, with two they only move the cursor and
   * SPACE adds or removes a weapon – exactly as it works on the main computer.
   */
  private pick(code: string, n: number, at: number, two: boolean) {
    const s = this.app.session;
    const step = (dir: number) => {
      this.cursor = (at + dir + n) % n;
      this.app.audio.ui();
      if (two) this.redraw();
      else s.sendCtrl({ type: 'pick', idx: this.cursor });
    };
    if (code === 'ArrowLeft' || code === 'KeyA') step(-1);
    else if (code === 'ArrowRight' || code === 'KeyD') step(1);
    else if (two && code === 'Space') s.sendCtrl({ type: 'pick', idx: this.cursor });
    else if (code === 'Enter') s.sendCtrl({ type: 'ready', on: !this.me()?.ready });
    else if (code === 'Escape' || code === 'Backspace') {
      if (this.me()?.ready) s.sendCtrl({ type: 'ready', on: false });
      else s.sendCtrl({ type: 'back' });
    }
  }

  /** The screen keeps a little of its own (the card in the middle, the cursor) – bring it back into line. */
  private redraw() {
    this.app.current?.follow?.();
    this.app.current?.refresh();
  }

  /** Where the catalogue cursor stands – the two-slot picker draws it. */
  get cursorIdx(): number { return this.cursor; }

  /** Back to the phone-style controller (the P key again). */
  private leave() {
    const room = this.app.session.room;
    location.href = '/controller.html' + (room ? `?room=${room}` : '');
  }
}
