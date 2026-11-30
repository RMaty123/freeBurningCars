/**
 * Secondary weapon catalogue (FIRE 2).
 *
 * Adding a weapon = adding an entry to `SECONDARIES`. The simulation reads its numbers from here,
 * the PC and phone menus build themselves from it, and the menu model lives in render/secModel.ts.
 *
 * Balance:
 *   ROCKETS  2 rounds, a crate adds 3 (cap 6) – one hit nearly kills, but you get few shots
 *   MINES   20 rounds, a crate adds 6 (cap 20) – a weaker hit, but you can litter the track with them
 *   BALLS   15 volleys of eight, a crate adds 4 – one ball does a fifth of a mine, but eight of them lie there
 *   HOOK     4 shots, a crate adds 2 – kills nobody on its own, but reels you in to a rival
 *   REPAIR   2 uses, a crate adds 1 (cap 3) – patches 45 % of the bodywork, but takes ages to recharge
 *   NITRO    3 uses, a crate adds 2 (cap 5) – kicks the car for 3 s
 *   SHIELD   2 uses, a crate adds 1 (cap 3) – 4 s without taking a scratch, but you can't do anything either
 *   BLOCKER  2 uses, a crate adds 1 (cap 3) – for 5 s a wall stands behind you that nobody gets past
 *   INVISIBLE 2 uses, a crate adds 1 (cap 3) – for 5 s nobody sees you and nothing can lock onto you
 *
 * REPAIR, NITRO, SHIELD, BLOCKER and INVISIBLE are not weapons: they are used on yourself.
 * The first two do the same thing as the crates on the track and are deliberately weaker than a crate
 * (which patches 50 %), so that picking crates up still pays off. The other two hurt nobody – what you
 * buy with them is peace: the shield swallows everything thrown at you for a few seconds, the blocker
 * holds your place. That is why they recharge slowly and come in small numbers; otherwise you could
 * drive a whole race in safety. Invisibility is the third of that kind and the slowest to recharge:
 * the shield lets the shots through and swallows them, invisibility means they are never fired at you.
 */
import type { SecStats } from '../secondary';

export const SECONDARIES: SecStats[] = [
  {
    id: 'rocket',
    name: 'ROCKETS',
    tagline: 'A homing rocket straight ahead. Few rounds, but a proper bang.',
    color: 0xffc83c,
    ammo: 2, maxAmmo: 6, pickup: 3, cd: 0.7,
    dmg: 58, radius: 8.5,
  },
  {
    id: 'mine',
    name: 'MINES',
    tagline: 'Drops a mine behind the car. Whoever drives over it takes the hit.',
    color: 0xff2018,
    ammo: 20, maxAmmo: 20, pickup: 6, cd: 0.22,
    dmg: 46, radius: 6.5,
    arm: 0.8, life: 30, trigger: 2.2,
  },
  {
    id: 'ball',
    name: 'BALLS',
    tagline: 'Scatters eight red-and-white balls behind the car. Small, but they bite.',
    color: 0xf2f5fa,
    ammo: 15, maxAmmo: 15, pickup: 4, cd: 0.35, count: 8,
    // a fifth of a mine each: balls are small and harder to hit, so every one of them hurts more
    dmg: 9, radius: 2.2,
    arm: 0.5, life: 22, trigger: 1, spread: 7,
  },
  {
    id: 'hook',
    name: 'HOOK',
    tagline: 'Fires a rope with a lead on the target. Whatever it catches, it reels you in to.',
    color: 0x49d0ff,
    ammo: 4, maxAmmo: 6, pickup: 2, cd: 1.2,
    // does no harm by itself – its strength is that it puts you on a rival's bumper
    dmg: 0, radius: 0,
    hookSpeed: 120, hookRange: 95, grab: 6.5, pull: 30, hold: 2.4,
    // the launcher leads the target in a cone ahead of the car and fires where the target will be
    cone: 0.4, aimMax: 0.5,
  },
  {
    id: 'repair',
    name: 'REPAIR',
    tagline: 'Field repair: patches the bodywork on the move. Takes a long time to recharge.',
    color: 0x41d97a,
    ammo: 2, maxAmmo: 3, pickup: 1, cd: 7,
    dmg: 0, radius: 0,
    self: true, heal: 0.45,
  },
  {
    id: 'nitro',
    name: 'NITRO',
    tagline: 'A can of nitro. Kicks the car whenever you feel like it.',
    color: 0x49d0ff,
    ammo: 3, maxAmmo: 5, pickup: 2, cd: 4.5,
    dmg: 0, radius: 0,
    self: true, boost: 3,
  },
  {
    id: 'shield',
    name: 'SHIELD',
    tagline: 'A force field around the car. Four seconds that swallow everything flying at you.',
    color: 0x7cd2ff,
    ammo: 2, maxAmmo: 3, pickup: 1, cd: 9,
    dmg: 0, radius: 0,
    self: true, guard: 4,
  },
  {
    id: 'cloak',
    name: 'INVISIBLE',
    tagline: 'You vanish for five seconds. Nobody sees you and nothing can lock onto you.',
    color: 0x6fe3c4,
    ammo: 2, maxAmmo: 3, pickup: 1, cd: 11,
    dmg: 0, radius: 0,
    self: true, hide: 5,
  },
  {
    id: 'block',
    name: 'BLOCKER',
    tagline: 'Raises an energy wall behind the car. Five seconds nobody gets past you.',
    color: 0xc77bff,
    ammo: 2, maxAmmo: 3, pickup: 1, cd: 10,
    dmg: 0, radius: 0,
    self: true, wall: 5,
  },
];

/** The default secondary weapon (the one a player has before choosing). */
export const DEFAULT_SEC = 0;

/** Weapon by index – out of range returns the default (in case the phone sends nonsense). */
export function secAt(idx: number): SecStats {
  return SECONDARIES[idx] ?? SECONDARIES[DEFAULT_SEC];
}
