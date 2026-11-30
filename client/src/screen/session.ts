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
// the addresses and QR codes come straight from the server, so they live with the rest of the contract
export type { NetOption, RoomInfo } from '../shared/protocol';
import type { RoomInfo } from '../shared/protocol';
import type { MirrorPlayer } from '../shared/mirror';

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
  /** the 3rd and 4th FIRE 2 weapons – only the keyboard with the two-weapon cheat on, otherwise -1 */
  secIdx3: number;
  secIdx4: number;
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

export interface SessionHooks {
  phase(): Phase;
  laps(): number;
  bots(): number;
  /** control type: is the steering done by tilting the phone? */
  tilt(): boolean;
  cheats(): boolean;
  /** how many FIRE 2 slots this player really has (the car's own, or more with the cheat on) */
  secSlotsOf(p: Player): number;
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
  /** every controller has just been sent its state – PC mode hangs its own stream on this */
  onPush?(): void;
  /** a message arrived for a mirror (PC mode) instead of for the screen */
  onHostMsg?(m: HostMsg): void;
}

/** PC mode: the screen page runs as a mirror of another computer, so it joins as a controller. */
export interface MirrorOptions {
  pid: string;
  name: string;
  /** the room from the link; empty = the only game running on the network */
  room: string;
}

export class Session {
  readonly players = new Map<string, Player>();
  readonly socket: Socket;
  room = '';

  /** PC mode: we are not hosting the game, we are only watching somebody else's and driving in it. */
  readonly mirror: MirrorOptions | null;

  constructor(private hooks: SessionHooks, mirror?: MirrorOptions) {
    this.mirror = mirror ?? null;
    this.socket = io({ transports: ['websocket', 'polling'] });
    const s = this.socket;

    if (this.mirror) {
      const me = this.mirror;
      // a mirror is an ordinary controller for the server – it only asks for the whole picture on top
      const joinAgain = () => s.emit('ctrl:join', { room: me.room, pid: me.pid, name: me.name },
        (r: { ok: boolean; room?: string; error?: string }) => {
          if (!r?.ok) {
            // the same message a phone would get (the game is full, nothing is running…)
            hooks.onHostMsg?.({ type: 'kicked', reason: r?.error ?? 'Could not connect to the game.' });
            return;
          }
          this.room = r.room ?? me.room;
          s.emit('ctrl:msg', { type: 'pc', on: true } satisfies CtrlMsg);
        });
      s.on('connect', joinAgain);
      // the screen reloaded, or came back – ask for the stream again
      s.on('host:back', joinAgain);
      s.on('host:msg', (m: HostMsg) => { if (m) hooks.onHostMsg?.(m); });
      return;
    }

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
    return { pid, name, slot, carIdx: slot % CAR_TYPES.length, gunIdx: DEFAULT_GUN, secIdx: DEFAULT_SEC, secIdx2: -1, secIdx3: -1, secIdx4: -1, assist: false, ready: false, connected: true, input: { ...EMPTY_INPUT }, points: 0, waiting: false, lastBuzz: 0 };
  }

  // ------------------------------------------------------------ queries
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

  /**
   * PC mode: the player list is not ours, it comes from the screen that owns the game.
   * Existing records are updated, so nothing that only lives here (the last input) is thrown away.
   */
  applyPlayers(list: MirrorPlayer[]) {
    const seen = new Set<string>();
    for (const m of list) {
      seen.add(m.pid);
      const p = this.players.get(m.pid) ?? this.makePlayer(m.pid, m.name, m.slot);
      p.name = m.name; p.slot = m.slot; p.carIdx = m.carIdx; p.gunIdx = m.gunIdx;
      p.secIdx = m.secIdx; p.secIdx2 = m.secIdx2; p.secIdx3 = m.secIdx3; p.secIdx4 = m.secIdx4;
      p.assist = m.assist; p.ready = m.ready;
      p.connected = m.connected; p.points = m.points; p.waiting = m.waiting;
      this.players.set(m.pid, p);
    }
    for (const pid of [...this.players.keys()]) if (!seen.has(pid)) this.players.delete(pid);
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
      secSlots: this.hooks.secSlotsOf(p),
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
    if (this.mirror) return;
    for (const p of this.players.values()) {
      if (p.pid === KBD || !p.connected) continue;
      this.socket.emit('host:to', { pid: p.pid, m: this.stateFor(p) });
    }
    this.hooks.onPush?.();
  }

  /**
   * A message straight to one pid. PC mode uses it: a mirror is not always in the player list
   * (the game may be full) and it still has to get its stream.
   */
  sendTo(pid: string, m: HostMsg) {
    if (this.mirror) return;
    this.socket.emit('host:to', { pid, m });
  }

  /** A command from the mirror's keyboard to the screen that owns the game (PC mode only). */
  sendCtrl(m: CtrlMsg) {
    if (this.mirror) this.socket.emit('ctrl:msg', m);
  }

  /** The mirror's driving input – the same single number a phone sends. */
  sendInput(n: number) {
    if (this.mirror) this.socket.volatile.emit('i', n);
  }

  /** A reliable message to one controller. */
  send(p: Player, m: HostMsg) {
    if (this.mirror || p.pid === KBD || !p.connected) return;
    this.socket.emit('host:to', { pid: p.pid, m });
  }

  /** Continuous state during a race (position, health…) – it may well get lost. */
  sendHud(p: Player, m: HostMsg) {
    if (this.mirror || p.pid === KBD || !p.connected) return;
    this.socket.volatile.emit('host:to', { pid: p.pid, m });
  }

  buzz(p: Player | undefined, ms: number) {
    if (this.mirror || !p || p.pid === KBD || !p.connected) return;
    const now = performance.now();
    if (now - p.lastBuzz < 180) return;
    p.lastBuzz = now;
    this.socket.emit('host:to', { pid: p.pid, m: { type: 'buzz', ms } satisfies HostMsg });
  }
}
