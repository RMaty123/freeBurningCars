/**
 * App – the shared "context" of the screen: graphics, sound, players, settings and the running simulation.
 *
 * The parts of the game are "screens" (Screen) in the screens/ folder:
 *   lobby        players joining
 *   track        the track picker
 *   cars         the car picker
 *   race         the countdown, the race and the results
 * Another step (car picker, weapon picker…) = a new file in screens/ + a line in main.ts.
 * App switches between them and looks after what they share (the background simulation, sounds, toasts).
 */
import { AI_NAMES } from '../game/cars';
import { CAR_TYPES, carColor, secSlots } from '../game/content/cars';
import { GUNS } from '../game/content/guns';
import { SECONDARIES } from '../game/content/secondaries';
import { TRACKS } from '../game/content/tracks';
import { CarEntry, Sim, SimEvent } from '../game/sim';
import { Track, buildTrack } from '../game/track';
import { GameView } from '../render/gameView';
import { Showroom } from '../render/showroom';
import type { CtrlMsg, MenuInfo, Phase } from '../shared/protocol';
import { GameAudio } from './audio';
import { Hud } from './hud';
import { MirrorClient } from './mirrorClient';
import { MirrorHost } from './mirrorHost';
import { KBD, MirrorOptions, Player, RoomInfo, Session } from './session';

/** how many cars race when the player sets nothing */
export const TOTAL_CARS = 6;
/** the most cars on the grid (humans + AI) and the most AI rivals */
export const MAX_CARS = 8;
export const MAX_BOTS = 7;
export const DIFFS = [
  { name: 'easy', skill: 0.86 },
  { name: 'medium', skill: 0.93 },
  { name: 'hard', skill: 1.0 },
];

export const $ = (id: string) => document.getElementById(id)!;
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export type ScreenName = 'lobby' | 'track' | 'cars' | 'guns' | 'secs' | 'race';

export interface Screen {
  /** the screen has just been shown */
  enter(): void;
  exit(): void;
  /** a command from a controller */
  command(p: Player, m: CtrlMsg): void;
  /** a key on the PC (first press only, not auto-repeat) */
  key(e: KeyboardEvent): void;
  /** the list of players or the settings changed → redraw */
  refresh(): void;
  /**
   * PC mode only: the state came from the main screen, so pull what the screen keeps for itself
   * (which card is in the middle, where the catalogue cursor stands) back into line with it.
   */
  follow?(): void;
  /** every frame, after the simulation step */
  update(dt: number): void;
  /** every frame before the simulation step (e.g. player inputs into cars) */
  beforeStep?(dt: number): void;
  /** events from the simulation for this frame */
  events?(sim: Sim, events: SimEvent[]): void;
  /** custom drawing instead of the track (e.g. the garage in the car picker); return true if you drew */
  render?(): boolean;
  /** caption for the menu on the controller */
  menu?(): MenuInfo;
  /** a player joined / came back / disconnected during the game */
  playerJoined?(p: Player, isNew: boolean): void;
  /** return true if a disconnected player should stay in the list */
  playerLeft?(p: Player): boolean;
  onRoom?(info: RoomInfo): void;
}

/** secondary weapons you can attack with (the rest are used on yourself) */
const ATTACK_SECS = SECONDARIES.filter((s) => !s.self);
const SUPPORT_SECS = SECONDARIES.filter((s) => s.self);

/**
 * The keyboard player's nickname. It is kept in the browser so it does not have to be typed again –
 * a phone says its name when it joins, the PC has nowhere else to get one from.
 */
const NAME_KEY = 'fbc-name';

function loadName(): string {
  try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; }
}

export function saveName(name: string) {
  try {
    if (name) localStorage.setItem(NAME_KEY, name); else localStorage.removeItem(NAME_KEY);
  } catch { /* disabled storage is fine, the name lasts at least until the end of the session */ }
}

export class App {
  /** PC mode: this page only mirrors another computer's game, it does not run it */
  readonly mirror: boolean;
  /** PC mode: the receiving side (null on the main screen) */
  readonly link: MirrorClient | null = null;
  /** the main screen: the sending side for the controllers that run on a computer */
  readonly mirrorHost: MirrorHost | null = null;
  readonly view: GameView;
  readonly hud = new Hud();
  readonly audio = new GameAudio();
  readonly session: Session;
  readonly settings = {
    trackIdx: 0, laps: 3, diff: 1, bots: TOTAL_CARS - 1, tilt: false, cheats: false,
    /** cheat: FIRE 2 never runs out of ammo (only has any effect while `cheats` is on) */
    infAmmo: false,
    /** cheat: every car carries two FIRE 2 weapons – and the keyboard four, because only it has the keys */
    twoSecs: false,
    kbdName: loadName(),
  };

  /** Are the extra cheats live? Both of them hang off CHEATS, so switching that off switches them off. */
  get cheatAmmo(): boolean { return this.settings.cheats && this.settings.infAmmo; }
  get cheatSecs(): boolean { return this.settings.cheats && this.settings.twoSecs; }

  /**
   * How many FIRE 2 slots a player really has. Normally what the car carries (`secSlots` in its stats).
   * With the two-weapon cheat on everybody gets at least two – and whoever plays on the keyboard gets
   * four, because the 3rd and 4th slot sit on T and F and a phone has no keys to give them.
   */
  secSlotsOf(pid: string, carIdx: number): number {
    const own = secSlots(carIdx);
    if (!this.cheatSecs) return own;
    return this.onKeyboard(pid) ? 4 : Math.max(2, own);
  }

  /**
   * Is this player playing on a computer? That is the keyboard player on this screen, anyone who has
   * switched their page into PC mode – and, on a mirror, the mirror itself, because that is this
   * computer's own player. A phone is not, which is why it stops at two FIRE 2 weapons.
   */
  onKeyboard(pid: string): boolean {
    if (pid === KBD) return true;
    if (this.link) return pid === this.link.pid;
    return !!this.mirrorHost?.isPC(pid);
  }
  /** the running simulation (a race, or the AI demo behind the menu) */
  sim: Sim | null = null;
  phase: Phase = 'lobby';
  /** the latest information about the room (QR, address) */
  roomInfo: RoomInfo | null = null;
  /** the track whose 3D world is loaded (-1 = none) */
  worldIdx = -1;
  /** the track the AI demo is running on (-1 = not running) */
  attractIdx = -1;
  autoQuality = true;
  /** the keys currently held on the PC */
  readonly keys = new Set<string>();

  private screens = {} as Record<ScreenName, Screen>;
  /** the screen currently shown (PC mode reaches for it when the state arrives) */
  current: Screen | null = null;
  /** its name – PC mode needs to tell whether it is already showing what the main screen shows */
  screenName: ScreenName | null = null;
  /** the cars the race laid its windows out for – the whole split screen, in order */
  raceViews: number[] = [];
  /** the H key: one window for the car driven on this computer instead of the split screen */
  solo = false;
  /** the garage for the car and weapon pickers – built on first use and shared by both screens */
  private showroomRef: Showroom | null = null;
  private trackCache = new Map<string, Track>();
  private toastTimer = 0;
  private fpsAcc = 0;
  private fpsN = 0;

  constructor(canvas: HTMLCanvasElement, mirror?: MirrorOptions) {
    this.mirror = !!mirror;
    this.view = new GameView(canvas);
    // the windows and the HUD over them are measured in pixels, so a resized window needs both redone.
    // It happens more often than it sounds: going full screen after the first keypress is a resize.
    this.view.onResize = () => this.applyViews();
    this.session = new Session({
      phase: () => this.phase,
      laps: () => this.settings.laps,
      bots: () => this.settings.bots,
      tilt: () => this.settings.tilt,
      cheats: () => this.settings.cheats,
      secSlotsOf: (p) => this.secSlotsOf(p.pid, p.carIdx),
      open: () => !!TRACKS[this.settings.trackIdx]?.open,
      menu: () => this.current?.menu?.(),
      onRoom: (info) => { this.applyRoom(info); this.mirrorHost?.room(); },
      onJoin: (p, isNew) => { if (isNew) this.audio.ui(); this.current?.playerJoined?.(p, isNew); },
      onLeave: (p) => { this.mirrorHost?.drop(p.pid); return this.current?.playerLeft?.(p) ?? false; },
      onCommand: (p, m) => {
        // "I am a controller on a computer" is not a game command – it switches the mirror stream on
        if (m.type === 'pc') { this.mirrorHost?.set(p.pid, m.on); return; }
        this.current?.command(p, m);
      },
      onChange: () => this.current?.refresh(),
      onPush: () => this.mirrorHost?.scene(),
      onHostMsg: (m) => this.link?.message(m),
    }, mirror);
    if (mirror) this.link = new MirrorClient(this, mirror.pid);
    else this.mirrorHost = new MirrorHost(this);
  }

  /** The addresses and QR codes of the game (the lobby draws them; PC mode gets them from the main screen). */
  applyRoom(info: RoomInfo) {
    this.roomInfo = info;
    for (const s of Object.values(this.screens)) s.onRoom?.(info);
  }

  register(name: ScreenName, screen: Screen) {
    this.screens[name] = screen;
  }

  /** Switches to another screen. */
  show(name: ScreenName) {
    this.current?.exit();
    this.current = this.screens[name];
    this.screenName = name;
    this.current.enter();
    this.session.changed();
  }

  /** A scene with a model (car / weapon) for the picker screens. */
  get showroom(): Showroom {
    return (this.showroomRef ??= new Showroom(this.view.renderer));
  }

  get racing(): boolean {
    return this.phase === 'countdown' || this.phase === 'race' || this.phase === 'results';
  }

  /**
   * Is this the player sitting at this computer? On the main screen that is the keyboard player,
   * in PC mode the player this mirror belongs to – either way, the one the hints are written for.
   */
  local(p: Player | undefined): boolean {
    if (!p) return false;
    return this.link ? p.pid === this.link.pid : p.pid === KBD;
  }

  /**
   * Which car is driven on this computer: the keyboard player on the main screen, the player this
   * mirror belongs to in PC mode. With nobody driving here but a single human in the race, that is
   * clearly the one meant – a television with one phone player is the common case.
   */
  private myCar(sim: Sim): number {
    const pid = this.link ? this.link.pid : KBD;
    const mine = sim.cars.find((c) => c.pid === pid);
    if (mine) return mine.id;
    const humans = sim.cars.filter((c) => c.pid);
    return humans.length === 1 ? humans[0].id : -1;
  }

  /** Lays the windows out: the whole split screen, or only mine. */
  applyViews() {
    const sim = this.sim;
    if (!sim || !this.raceViews.length) return;
    const mine = this.solo ? this.myCar(sim) : -1;
    this.view.setViews(mine >= 0 ? [mine] : this.raceViews);
    this.hud.layout(this.view.getRects(), sim);
  }

  /**
   * The H key, and it works the same on every computer the game is driven from – the main screen and
   * a controller in PC mode alike: the car you are driving fills the whole window instead of sharing
   * it with everybody else. Press it again for the split screen.
   */
  toggleSolo() {
    const sim = this.sim;
    if (!sim || !this.raceViews.length) return;
    if (!this.solo && this.myCar(sim) < 0) {
      this.toast('No car of your own on this computer – there is nothing to blow up');
      return;
    }
    this.solo = !this.solo;
    this.applyViews();
    this.audio.ui();
    this.toast(this.solo ? 'Full screen · H = back to the split screen' : 'Split screen · H = only my car');
  }

  key(e: KeyboardEvent) {
    // the same key everywhere, so it does not have to be learned twice
    if (e.code === 'KeyH') { this.toggleSolo(); return; }
    // PC mode: any other key decides nothing here, it is sent to the screen that owns the game
    if (this.link) { this.link.key(e); return; }
    this.current?.key(e);
  }

  // ------------------------------------------------------------ tracks and the background demo
  track(i: number): Track {
    const def = TRACKS[i];
    let t = this.trackCache.get(def.id);
    if (!t) { t = buildTrack(def); this.trackCache.set(def.id, t); }
    return t;
  }

  /** Loads a track's 3D world (does nothing if it is loaded already). */
  loadWorld(i: number) {
    if (this.worldIdx === i) return;
    this.view.setTrack(this.track(i));
    this.worldIdx = i;
  }

  /**
   * Bots get their weapons in rotation. Attacking ones in the main slot, repair and nitro
   * only in the second – a bot that could only repair would bother nobody in a race.
   */
  aiEntries(n: number, startAt = 0): CarEntry[] {
    const out: CarEntry[] = [];
    for (let i = 0; i < n; i++) {
      const k = (i + startAt) % AI_NAMES.length;
      const typeIdx = (i + startAt + 1) % CAR_TYPES.length;
      const color = carColor(typeIdx);
      // bots take their weapons in rotation, so everything shows up in a race
      const gun = GUNS[(i + startAt) % GUNS.length];
      // only attacking weapons belong in the first slot – otherwise a bot with a repair kit would threaten nobody
      const sec = ATTACK_SECS[(i + startAt) % ATTACK_SECS.length];
      // the junk with two slots takes repair / nitro in the second one, so that shows up in a race too
      const sec2 = (CAR_TYPES[typeIdx].secSlots ?? 1) > 1
        ? SUPPORT_SECS[(i + startAt) % SUPPORT_SECS.length]
        : null;
      out.push({ name: AI_NAMES[k], color, tagColor: color, typeIdx, stats: CAR_TYPES[typeIdx], gun, sec, sec2, human: false, pid: null });
    }
    return out;
  }

  /** A simulation for the demo / preview: all AI, an endless race, wound on a little. */
  attractSim(i: number, seed?: number): Sim {
    const sim = new Sim(this.track(i), this.aiEntries(TOTAL_CARS), { laps: 999, attract: true, aiSkill: 0.95, seed });
    // on the open ground let the cars get going first, so the preview is not just a heap at the start gate
    const warm = TRACKS[i].open ? 900 : 240;
    for (let k = 0; k < warm; k++) sim.step(1 / 30);
    sim.events.length = 0;
    return sim;
  }

  /** The AI demo drive behind the menu. */
  /** Tracks allowed to run as the backdrop on the title screen (the test ground is not one of them). */
  menuTracks(): number[] {
    return TRACKS.map((_, i) => i).filter((i) => !TRACKS[i].open);
  }

  startAttract(i = this.settings.trackIdx) {
    if (this.attractIdx === i) return;
    this.loadWorld(i);
    this.sim = this.attractSim(i);
    this.view.setSim(this.sim, []);
    this.hud.clear();
    this.hud.show(false);
    this.audio.setEngines([]);
    this.attractIdx = i;
  }

  // ------------------------------------------------------------ shared
  toast(text: string, ms = 2600) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), ms);
  }

  /** Volume by distance to the nearest human player (in a menu only quietly). */
  volAt(x: number, z: number): number {
    if (!this.sim || !this.racing) return 0.12;
    let best = Infinity;
    for (const c of this.sim.cars) if (c.pid) best = Math.min(best, Math.hypot(c.x - x, c.z - z));
    return 1 / (1 + (best / 26) ** 2);
  }

  /** Sounds that are the same in a race and in the background demo. */
  private sounds(s: Sim, events: SimEvent[]) {
    const a = this.audio;
    for (const e of events) {
      switch (e.t) {
        case 'shot': a.shot(this.volAt(e.x, e.z)); break;
        case 'hit': a.hit(this.volAt(e.x, e.z)); break;
        case 'boom': a.boom(this.volAt(e.x, e.z), e.size); break;
        case 'nuke': {
          // the usual falloff would turn a quarter of the map going up into a pop two streets away,
          // so this one is measured against the blast's own radius and never drops below a rumble
          let d = Infinity;
          for (const c of s.cars) if (c.pid) d = Math.min(d, Math.hypot(c.x - e.x, c.z - e.z));
          a.nuke(Number.isFinite(d) ? Math.max(0.3, 1 / (1 + (d / (e.r * 0.75)) ** 2)) : 0.3);
          break;
        }
        case 'crash': a.crash(this.volAt(e.x, e.z) * Math.min(1, e.force / 14)); break;
        case 'wall': a.crash(this.volAt(e.x, e.z) * Math.min(1, e.force / 16)); break;
        case 'pickup': a.pickup(this.volAt(e.x, e.z)); break;
        case 'wave': {
          a.wave(this.volAt(e.x, e.z));
          this.view.effects.flash(e.x, 1.0, e.z, 1.6, 2.2, 4.4, 7, 0.22);
          break;
        }
        case 'charge': {
          a.charge(0.6);
          break;
        }
        case 'jammed': {
          const c = s.cars[e.car];
          this.view.effects.sparks(c.x, 1.0, c.z, 10, 14, 2.6, 4.2, 5);
          break;
        }
        case 'hooked': {
          a.hook(this.volAt(e.x, e.z));
          this.view.effects.sparks(e.x, 0.8, e.z, 6, 10, 2.2, 3.4, 4.2);
          break;
        }
        case 'fumes': {
          const v = this.volAt(e.x, e.z);
          a.fumes(v);
          this.view.effects.canister(e.x, e.y + 0.5, e.z, 0, 0);
          break;
        }
        case 'flare': {
          const v = this.volAt(e.x, e.z);
          a.flare(v);
          this.view.effects.flare(e.x, e.y, e.z, e.r);
          break;
        }
        case 'anchor': {
          // the rope took the strain – the groan and the screech come from the car being dragged
          const c = s.cars[e.car];
          a.anchor(this.volAt(c.x, c.z));
          this.view.effects.sparks(c.x, 0.5, c.z, 8, 7, 2.4, 2.4, 2.6);
          break;
        }
        case 'launch': {
          const c = s.cars[e.car];
          const v = this.volAt(c.x, c.z);
          if (e.kind === 'rocket') a.launch(v);
          else if (e.kind === 'shield') a.guard(v);
          else if (e.kind === 'block') a.barrier(v);
          else if (e.kind === 'cloak') a.cloak(v);
          else a.mine(v);
          break;
        }
        case 'guard': {
          a.guardHit(this.volAt(e.x, e.z));
          break;
        }
        case 'barrier': {
          if (e.force > 6) a.barrierHit(this.volAt(e.x, e.z));
          break;
        }
        case 'respawn': { const c = s.cars[e.car]; a.respawn(this.volAt(c.x, c.z)); break; }
        case 'beam': { const c = s.cars[e.car]; a.beam(this.volAt(c.x, c.z), e.len); break; }
      }
    }
  }

  // ------------------------------------------------------------ one frame
  frame(dt: number) {
    const cur = this.current;
    this.link?.tick();
    cur?.beforeStep?.(dt);
    const sim = this.sim;
    if (sim) {
      let events: SimEvent[];
      // PC mode: a mirrored race is not simulated here, the state is written in from the snapshots.
      // The backdrop demo behind the menu is ours, so that one is stepped as usual.
      if (this.link?.owns(sim)) {
        events = this.link.apply(sim, dt);
      } else {
        const steps = dt > 0.034 ? 2 : 1;
        for (let i = 0; i < steps; i++) sim.step(dt / steps);
        events = sim.events.splice(0);
      }
      this.view.handleEvents(sim, events);
      this.sounds(sim, events);
      cur?.events?.(sim, events);
      this.mirrorHost?.tick(sim, events, dt);
      this.view.update(sim, dt);
    }
    cur?.update(dt);
    if (!cur?.render?.()) this.view.render(this.sim);

    // a weaker computer? after a few seconds below 30 fps switch the shadows off automatically
    this.fpsAcc += dt; this.fpsN++;
    if (this.fpsAcc > 4) {
      const fps = this.fpsN / this.fpsAcc;
      this.fpsAcc = 0; this.fpsN = 0;
      if (this.autoQuality && fps < 30 && this.view.quality === 'high' && document.visibilityState === 'visible') {
        this.autoQuality = false;
        this.view.setQuality('low');
        this.toast('Low FPS – switching to faster graphics (G = back)', 4000);
      }
    }
  }
}
