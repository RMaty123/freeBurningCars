/**
 * Messages between the screen (host) and the phone (controller).
 * The server only forwards them, so this file is the only "contract" between the two sides.
 */
import type { SecKind } from '../game/secondary';
import type { MirrorScene, MirrorSetup, MirrorSnap } from './mirror';

/** The controller state – sent on every change. The throttle is held by the game itself, the player only steers, brakes and shoots. */
export interface InputState {
  /** steering -1 (left) … 1 (right) */
  s: number;
  /** brake / reverse 0…1 */
  b: number;
  /** FIRE 1 – the gun */
  f: boolean;
  /** FIRE 2 – the secondary weapon (rockets / mines) */
  r: boolean;
  /** the second half of the FIRE 2 button – cars with two slots only */
  r2: boolean;
  /** the 3rd FIRE 2 slot (T) – only the keyboard with the cheat on has it */
  r3?: boolean;
  /** the 4th FIRE 2 slot (F) – only the keyboard with the cheat on has it */
  r4?: boolean;
  /** drift */
  d: boolean;
}

export const EMPTY_INPUT: InputState = { s: 0, b: 0, f: false, r: false, r2: false, d: false };

/**
 * The input is sent over the network as a single integer, not as an object – that saves most of the packet
 * (from ~60 bytes to ~14) and the JSON work on both sides. Bit layout:
 *   bit 0 = FIRE 1, bit 1 = FIRE 2, bit 2 = drift, bits 3-6 = brake 0-10,
 *   bits 7–14 = steering 0–200, bit 15 = the second half of FIRE 2,
 *   bit 16 = the 3rd FIRE 2 slot, bit 17 = the 4th (the keyboard cheat only – no phone sends these).
 */
export function packInput(i: InputState): number {
  const s = Math.round((Math.max(-1, Math.min(1, i.s)) + 1) * 100);   // 0…200
  const b = Math.round(Math.max(0, Math.min(1, i.b)) * 10);           // 0…10
  return (i.r4 ? 131072 : 0) | (i.r3 ? 65536 : 0) | (i.r2 ? 32768 : 0) | (s << 7) | (b << 3) | (i.d ? 4 : 0) | (i.r ? 2 : 0) | (i.f ? 1 : 0);
}

export function unpackInput(n: number): InputState {
  return {
    s: ((n >> 7) & 255) / 100 - 1,
    b: ((n >> 3) & 15) / 10,
    d: (n & 4) !== 0,
    r: (n & 2) !== 0,
    r2: (n & 32768) !== 0,
    r3: (n & 65536) !== 0,
    r4: (n & 131072) !== 0,
    f: (n & 1) !== 0,
  };
}

/**
 * Controller -> screen (reliable messages).
 * nav / select / back are generic menu commands (LEFT / SELECT / RIGHT / back) –
 * the track picker uses them and they will work for other pickers too (cars, weapons…).
 */
export type CtrlMsg =
  | { type: 'laps'; dir: 1 | -1 }
  /** switching the steering type (buttons / phone tilt) – the first player only */
  | { type: 'assist' }
  /** the number of AI rivals (0 = humans only) */
  | { type: 'bots'; dir: 1 | -1 }
  | { type: 'nav'; dir: 1 | -1 }
  | { type: 'select' }
  | { type: 'back' }
  /** car / weapon picker: tapping an entry in the catalogue (not confirmed yet) */
  | { type: 'pick'; idx: number }
  /** car / weapon picker: confirming / un-confirming */
  | { type: 'ready'; on: boolean }
  /** latency measurement: the screen sends the same `t` straight back (see 'pong') */
  | { type: 'ping'; t: number }
  /** switching the engine off / starting it (test ground only) */
  | { type: 'engine'; on: boolean }
  /**
   * PC mode: this controller runs on a computer and wants the same picture as the main screen,
   * so the screen starts sending it the whole world (see mirror.ts) instead of just the HUD numbers.
   */
  | { type: 'pc'; on: boolean };

/** lobby → track → cars → guns (FIRE 1) → secs (FIRE 2) → countdown → race → results → track … */
export type Phase = 'lobby' | 'track' | 'cars' | 'guns' | 'secs' | 'countdown' | 'race' | 'results';

/** What is being picked – the catalogue on the phone is the same for everything. */
export type PickKind = 'car' | 'gun' | 'sec';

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

/** What the server answers the screen with when it creates a room. */
export interface RoomInfo {
  room: string;
  nets: NetOption[];
}

/** What the controller should show on the menu screen (LEFT / SELECT / RIGHT). */
export interface MenuInfo {
  /** the heading, e.g. "TRACK PICKER" */
  title: string;
  /** the currently selected entry */
  label: string;
  /** an extra line, e.g. "2 / 3 · 1.7 km" */
  sub: string;
  /** the name of the player who is picking */
  by: string;
}

/** Screen -> controller. */
export type HostMsg =
  | {
      type: 'state';
      phase: Phase;
      slot: number;
      color: string;
      name: string;
      /** the chosen car and weapons (indices into the catalogues) and whether the choice is confirmed */
      carIdx: number;
      gunIdx: number;
      secIdx: number;
      /** the second FIRE 2 weapon (cars with two slots), otherwise -1 */
      secIdx2: number;
      /** how many FIRE 2 weapons this car picks (1 or 2) */
      secSlots: number;
      ready: boolean;
      master: boolean;
      /** joined during a race and is waiting for the next one */
      waiting: boolean;
      laps: number;
      /** how many AI rivals will race */
      bots: number;
      /** control type: true = steering by tilting the phone, false = the LEFT/RIGHT buttons */
      tilt: boolean;
      /** cheats on (set on the PC only): the engine switch everywhere and the braking assist on offer */
      cheats: boolean;
      /** this player's braking assist – everyone switches it on themselves, off by default */
      assist: boolean;
      /** test ground: free drive with no laps, the controller gains an engine switch */
      open: boolean;
      /** filled in during phases with a menu (track picker…) */
      menu?: MenuInfo;
    }
  | {
      type: 'hud';
      pos: number;
      total: number;
      lap: number;
      laps: number;
      /** on open ground instead of laps: how many cars the player has wrecked (otherwise missing) */
      kills?: number;
      /** is the engine running? (the switch on the test ground – the state is held by the screen) */
      engine: boolean;
      /** the braking assist is braking right now (the controller shows it on the BRAKE button) */
      braking?: boolean;
      hp: number;
      /** remaining boost 0…1 */
      nitro: number;
      /** can the engine be switched right now? (the test ground, or cheats on) */
      engineSw: boolean;
      /** which secondary weapon (the HUD icon on the phone) */
      sec: SecKind;
      ammo: number;
      /** the second FIRE 2 weapon, when the car has one – the button then splits into two halves */
      sec2?: SecKind;
      ammo2?: number;
      /** a C4 charge is planted and waiting – the next press sets it off, so the button is not dead */
      set?: boolean;
      dead: boolean;
      finished: boolean;
      /** laser charge 0…1 (0 for the other weapons) */
      charge: number;
      /** remaining beam 0…1 */
      beam: number;
    }
  /** one catalogue entry (cars or weapons) – sent entry by entry when a picker opens */
  | {
      type: 'catalog';
      kind: PickKind;
      idx: number;
      total: number;
      name: string;
      tagline: string;
      /** preview (data URL) */
      img: string;
      /** the 1-10 stat bars, each with a label saying what it is */
      ratings: { l: string; v: number }[];
    }
  | { type: 'buzz'; ms: number }
  /** the answer to 'ping' – the phone computes the round-trip latency from it */
  | { type: 'pong'; t: number }
  | { type: 'kicked'; reason: string }
  // ---- PC mode only (see mirror.ts); a phone never asks for these ----
  /** what the race is made of – the mirror builds the same world from it */
  | { type: 'setup'; s: MirrorSetup }
  /** what moves, about twenty times a second */
  | { type: 'snap'; s: MirrorSnap }
  /** the phase, the players and the settings, so the menus look the same as on the main screen */
  | { type: 'scene'; s: MirrorScene }
  /** the addresses and QR codes of the game, for the same lobby picture */
  | { type: 'room'; info: RoomInfo };
