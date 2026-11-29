/**
 * Players and the connection to the controllers.
 * Session keeps the list of players, talks to the server (Socket.IO) and sends the phones their state.
 * It knows nothing about the game itself – what happens after a join / command is handled by App through "hooks".
 */
import { io, Socket } from 'socket.io-client';
import { PLAYER_COLORS, hexCss } from '../game/cars';
import { DEFAULT_GUN } from '../game/content/guns';
import { DEFAULT_SEC } from '../game/content/secondaries';
import { CAR_TYPES } from '../game/content/cars';
import { CtrlMsg, EMPTY_INPUT, HostMsg, InputState, MenuInfo, Phase, unpackInput } from '../shared/protocol';

export const MAX_PLAYERS = 4;
/** pid of the keyboard player on the PC */
export const KBD = 'keyboard';

export interface Player {
  pid: string;
  name: string;
  slot: number;
  carIdx: number;
  /** the chosen primary weapon (index into GUNS) */
  gunIdx: number;
  /** the chosen secondary weapon (index into SECONDARIES) */
  secIdx: number;
  /** the second FIRE 2 weapon (cars with two slots only), otherwise -1 */
  secIdx2: number;
  /** braking assist (cheat) – every player switches it on themselves, off by default */
  assist: boolean;
  /** the choice (car or weapon) is confirmed */
  ready: boolean;
  connected: boolean;
  input: InputState;
  points: number;
  /** joined during a race – will only race in the next one */
  waiting: boolean;
  lastBuzz: number;
}

/** One network card of the computer: the address for the phone and a ready-made QR code. */
export interface NetOption {
  ip: string;
  /** the name of the card, e.g. "Wi-Fi" */
  iface: string;
  url: string;
  qr: string;
  /** this is the one with the real gateway – it is offered first */
  primary: boolean;
  gateway?: string;
  source?: string;
}

export interface RoomInfo {
  room: string;
  nets: NetOption[];
}

export interface SessionHooks {
  phase(): Phase;
  laps(): number;
  bots(): number;
  /** control type: is the steering done by tilting the phone? */
  tilt(): boolean;
  cheats(): boolean;
  /** are we on the test ground (free drive)? */
  open(): boolean;
  /** caption for the menu on the controller (only in phases with a menu) */
  menu(): MenuInfo | undefined;
  onRoom(info: RoomInfo): void;
  /** a player joined (isNew = for the first time, otherwise a return after a dropout) */
  onJoin(p: Player, isNew: boolean): void;
  /** a player disconnected; return true if they should stay in the list (e.g. their car is in a running race) */
  onLeave(p: Player): boolean;
  onCommand(p: Player, m: CtrlMsg): void;
  /** the list of players changed → redraw */
  onChange(): void;
}

export class Session {
  readonly players = new Map<string, Player>();
  readonly socket: Socket;
  room = '';

  constructor(private hooks: SessionHooks) {
    this.socket = io({ transports: ['websocket', 'polling'] });
    const s = this.socket;

    s.on('connect', () => {
      // after a page reload we want the same room back, so the phones do not have to rejoin
      const wanted = sessionStorage.getItem('fbc-room') ?? '';
      s.emit('host:create', { room: wanted }, (r: RoomInfo) => {
        this.room = r.room;
        sessionStorage.setItem('fbc-room', r.room);
        hooks.onRoom(r);
      });
    });

    s.on('player:join', ({ pid, name }: { pid: string; name: string }) => {
      let p = this.players.get(pid);
      const isNew = !p;
      if (p) {
        p.connected = true;
        p.name = name;
      } else {
        const slot = this.freeSlot();
        if (slot < 0) {
          s.emit('host:to', { pid, m: { type: 'kicked', reason: `The game is full (max ${MAX_PLAYERS} players).` } satisfies HostMsg });
          return;
        }
        p = this.makePlayer(pid, name, slot);
        this.players.set(pid, p);
      }
      hooks.onJoin(p, isNew);
      this.changed();
    });

    s.on('player:leave', ({ pid }: { pid: string }) => {
      const p = this.players.get(pid);
      if (!p) return;
      p.connected = false;
      p.input = { ...EMPTY_INPUT };
      if (!hooks.onLeave(p)) this.players.delete(pid);
      this.changed();
    });

    s.on('i', (pid: string, n: number) => {
      const p = this.players.get(pid);
      if (p && typeof n === 'number') p.input = unpackInput(n);
    });

    s.on('player:msg', ({ pid, m }: { pid: string; m: CtrlMsg }) => {
      const p = this.players.get(pid);
      if (!p || !m) return;
      // latency is measured as close to the network as possible: we answer at once, without waiting for a game frame
      if (m.type === 'ping') { this.sendHud(p, { type: 'pong', t: m.t }); return; }
      hooks.onCommand(p, m);
    });
  }

  private makePlayer(pid: string, name: string, slot: number): Player {
    return { pid, name, slot, carIdx: slot % CAR_TYPES.length, gunIdx: DEFAULT_GUN, secIdx: DEFAULT_SEC, secIdx2: -1, assist: false, ready: false, connected: true, input: { ...EMPTY_INPUT }, points: 0, waiting: false, lastBuzz: 0 };
  }

  // ------------------------------------------------------------ dotazy
  freeSlot(): number {
    for (let s = 0; s < MAX_PLAYERS; s++) if (![...this.players.values()].some((p) => p.slot === s)) return s;
    return -1;
  }

  /** all players by slot */
  sorted(): Player[] {
    return [...this.players.values()].sort((a, b) => a.slot - b.slot);
  }

  /** connected players by slot */
  active(): Player[] {
    return this.sorted().filter((p) => p.connected);
  }

  /** the first connected player – controls the menu and starts the race */
  master(): Player | undefined {
    return this.active()[0];
  }

  isMaster(p: Player): boolean {
    return this.master()?.pid === p.pid;
  }

  get keyboard(): Player | undefined {
    return this.players.get(KBD);
  }

  // ------------------------------------------------------------ changes
  addKeyboard(name?: string): Player | undefined {
    const slot = this.freeSlot();
    if (this.keyboard || slot < 0) return undefined;
    const p = this.makePlayer(KBD, name?.trim() || 'PLAYER ' + (slot + 1), slot);
    this.players.set(KBD, p);
    this.changed();
    return p;
  }

  /** Renames the keyboard player (an empty name restores the default PLAYER n). */
  renameKeyboard(name: string) {
    const p = this.keyboard;
    if (!p) return;
    p.name = name.trim() || 'PLAYER ' + (p.slot + 1);
    this.changed();
  }

  removeKeyboard() {
    if (this.players.delete(KBD)) this.changed();
  }

  /** After a race: drops disconnected players and lets the waiting ones into the game. */
  prune() {
    for (const [pid, p] of this.players) {
      if (!p.connected) this.players.delete(pid);
      else p.waiting = false;
    }
  }

  /** Redraws the screen and sends every controller the current state. */
  changed() {
    this.hooks.onChange();
    this.pushStates();
  }

  // ------------------------------------------------------------ messages to the controllers
  private stateFor(p: Player): HostMsg {
    const phase = this.hooks.phase();
    const racing = phase === 'countdown' || phase === 'race' || phase === 'results';
    const waiting = p.waiting && racing;
    return {
      type: 'state',
      phase: waiting ? 'lobby' : phase,
      slot: p.slot,
      color: hexCss(PLAYER_COLORS[p.slot]),
      name: p.name,
      carIdx: p.carIdx,
      gunIdx: p.gunIdx,
      secIdx: p.secIdx,
      secIdx2: p.secIdx2,
      secSlots: CAR_TYPES[p.carIdx]?.secSlots ?? 1,
      ready: p.ready,
      master: this.isMaster(p),
      waiting,
      laps: this.hooks.laps(),
      bots: this.hooks.bots(),
      tilt: this.hooks.tilt(),
      cheats: this.hooks.cheats(),
      assist: p.assist,
      open: this.hooks.open(),
      menu: this.hooks.menu(),
    };
  }

  pushStates() {
    for (const p of this.players.values()) {
      if (p.pid === KBD || !p.connected) continue;
      this.socket.emit('host:to', { pid: p.pid, m: this.stateFor(p) });
    }
  }

  /** A reliable message to one controller. */
  send(p: Player, m: HostMsg) {
    if (p.pid === KBD || !p.connected) return;
    this.socket.emit('host:to', { pid: p.pid, m });
  }

  /** Continuous state during a race (position, health…) – it may well get lost. */
  sendHud(p: Player, m: HostMsg) {
    if (p.pid === KBD || !p.connected) return;
    this.socket.volatile.emit('host:to', { pid: p.pid, m });
  }

  buzz(p: Player | undefined, ms: number) {
    if (!p || p.pid === KBD || !p.connected) return;
    const now = performance.now();
    if (now - p.lastBuzz < 180) return;
    p.lastBuzz = now;
    this.socket.emit('host:to', { pid: p.pid, m: { type: 'buzz', ms } satisfies HostMsg });
  }
}
