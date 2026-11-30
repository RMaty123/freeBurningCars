/**
 * PC mode, the screen's side: it feeds the controllers that run on a computer.
 *
 * A phone only wants six numbers for its HUD; a controller on a computer wants the same picture as this
 * screen, so it gets the whole world instead (see shared/mirror.ts). The screen stays the only place the
 * game is actually simulated – a mirror never computes anything, it only draws what arrives.
 *
 * Nothing is sent when no mirror is connected, so a game played only on phones costs exactly as much as before.
 */
import { GUNS } from '../game/content/guns';
import { SECONDARIES } from '../game/content/secondaries';
import { MAX_DROPS, MAX_SMOKES, type Sim, type SimEvent } from '../game/sim';
import {
  SNAP_HZ, packBombs, packBullets, packCar, packCarSlow, packDrops, packHooks, packRockets, packSmokes, packWaves,
  type MirrorScene, type MirrorSetup, type MirrorSnap,
} from '../shared/mirror';
import type { App } from './app';

/** Caps per snapshot – the same ones the renderer draws with, so nothing is sent that nobody would see. */
const MAX_BULLETS = 400, MAX_ROCKETS = 24, MAX_HOOKS = 8, MAX_WAVES = 8, MAX_BOMBS = 24;

export class MirrorHost {
  /** pids of the controllers in PC mode */
  private pcs = new Set<string>();
  /** what the last race was made of – a mirror that joins late gets it straight away */
  private setup: MirrorSetup | null = null;
  /**
   * When the race started, by the wall clock. Snapshots are stamped with real elapsed time, not with
   * the simulation's own: when the screen's frame rate dips the simulation falls behind real time, and
   * a mirror pacing its picture by those stamps would keep running out of future and stutter.
   */
  private t0 = 0;
  private wait = 0;
  /** the last of each of these that went out – what has not changed is not sent again */
  private sent: { s: string; d: string; m: string; u: string; f: string } = { s: '', d: '', m: '', u: '', f: '' };
  /** events since the last snapshot – they travel with it */
  private pending: SimEvent[] = [];

  constructor(private app: App) {}

  /** Is this player sitting at a computer (PC mode), and so has the keys for the extra FIRE 2 slots? */
  isPC(pid: string): boolean { return this.pcs.has(pid); }

  /** A controller switched PC mode on or off. */
  set(pid: string, on: boolean) {
    if (!on) { this.pcs.delete(pid); return; }
    this.pcs.add(pid);
    // it must not wait for the next change – hand it everything that is going on right now
    const info = this.app.roomInfo;
    if (info) this.app.session.sendTo(pid, { type: 'room', info });
    // the setup goes first, exactly as when a race starts: the mirror builds the world and the scene
    // that follows then puts it in the right phase (a mirror joining mid-race would otherwise show a countdown)
    if (this.setup) this.app.session.sendTo(pid, { type: 'setup', s: this.setup });
    this.app.session.sendTo(pid, { type: 'scene', s: this.sceneData() });
  }

  /** The controller disconnected for good. */
  drop(pid: string) { this.pcs.delete(pid); }

  // ------------------------------------------------------------ around the race
  private sceneData(): MirrorScene {
    const { app } = this;
    return {
      phase: app.phase,
      room: app.session.room,
      trackIdx: app.settings.trackIdx,
      laps: app.settings.laps,
      diff: app.settings.diff,
      bots: app.settings.bots,
      tilt: app.settings.tilt,
      cheats: app.settings.cheats,
      infAmmo: app.settings.infAmmo,
      twoSecs: app.settings.twoSecs,
      players: app.session.sorted().map((p) => ({
        pid: p.pid, name: p.name, slot: p.slot, carIdx: p.carIdx, gunIdx: p.gunIdx,
        secIdx: p.secIdx, secIdx2: p.secIdx2, secIdx3: p.secIdx3, secIdx4: p.secIdx4, assist: p.assist, ready: p.ready,
        connected: p.connected, points: p.points, waiting: p.waiting,
      })),
    };
  }

  /** The phase, the players or the settings changed → the mirrors redraw their menus. */
  scene() {
    if (!this.pcs.size) return;
    const s = this.sceneData();
    for (const pid of this.pcs) this.app.session.sendTo(pid, { type: 'scene', s });
  }

  room() {
    const info = this.app.roomInfo;
    if (!info || !this.pcs.size) return;
    for (const pid of this.pcs) this.app.session.sendTo(pid, { type: 'room', info });
  }

  // ------------------------------------------------------------ the race itself
  /** A race started: this is what it is made of. The crate layout follows from the track, so it is not sent. */
  start(sim: Sim, views: number[]) {
    this.setup = {
      track: this.app.settings.trackIdx,
      laps: sim.laps,
      views: [...views],
      cars: sim.cars.map((c) => ({
        n: c.name, c: c.color, t: c.tagColor, ty: c.typeIdx,
        g: GUNS.indexOf(c.gun), s: SECONDARIES.indexOf(c.sec),
        s2: c.sec2 ? SECONDARIES.indexOf(c.sec2) : -1,
        h: c.human, p: c.pid,
      })),
    };
    this.t0 = performance.now();
    this.wait = 0;
    this.pending.length = 0;
    this.sent = { s: '', d: '', m: '', u: '', f: '' };
    for (const pid of this.pcs) this.app.session.sendTo(pid, { type: 'setup', s: this.setup });
  }

  /** The race ended – from now on the mirrors run their own menu backdrop again. */
  stop() {
    this.setup = null;
    this.pending.length = 0;
  }

  /** One frame of the race. Events are collected and travel with the next snapshot. */
  tick(sim: Sim, events: SimEvent[], dt: number) {
    if (!this.setup || !this.pcs.size) return;
    for (const e of events) this.pending.push(e);
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 1 / SNAP_HZ;
    const s = this.snapshot(sim);
    for (const pid of this.pcs) this.app.session.sendTo(pid, { type: 'snap', s });
    this.pending.length = 0;
  }

  /** Leaves out whatever is the same as last time – a mine lying still has nothing new to say. */
  private fresh(key: 's' | 'd' | 'm' | 'u' | 'f', list: number[]): number[] | undefined {
    const text = list.join(',');
    if (this.sent[key] === text) return undefined;
    this.sent[key] = text;
    return list;
  }

  private snapshot(sim: Sim): MirrorSnap {
    const cars: number[] = [];
    for (const c of sim.cars) packCar(c, cars);
    const slow: number[] = [];
    for (const c of sim.cars) packCarSlow(c, slow);
    const taken: number[] = [];
    for (const p of sim.pickups) if (p.cooldown > 0) taken.push(p.id);
    return {
      t: Math.round((performance.now() - this.t0)) / 1000,
      p: sim.phase === 'countdown' ? 0 : sim.phase === 'racing' ? 1 : 2,
      c: cars,
      b: packBullets(sim.bullets, MAX_BULLETS),
      r: packRockets(sim.rockets, MAX_ROCKETS),
      k: packHooks(sim.hooks, MAX_HOOKS),
      w: packWaves(sim.waves, MAX_WAVES),
      s: this.fresh('s', slow),
      d: this.fresh('d', packDrops(sim.drops, MAX_DROPS)),
      m: this.fresh('m', packBombs(sim.bombs, MAX_BOMBS)),
      f: this.fresh('f', packSmokes(sim.smokes, MAX_SMOKES)),
      u: this.fresh('u', taken),
      e: this.pending.slice(),
    };
  }
}
