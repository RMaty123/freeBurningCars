/**
 * Primary weapon catalogue (FIRE 1).
 *
 * Adding a weapon = adding an entry to `GUNS`. Nothing else needs changing:
 * the simulation reads its numbers from here, the PC and phone menus build themselves from it
 * and the menu model is assembled from `shape` (render/gunModel.ts).
 *
 * Balance (damage per second when everything lands):
 *   VULCAN   1.7 / 0.034 s ≈ 34 dps – rotary minigun: 20 rounds a second, small hits, shorter range
 *   BREAKER  13  / 0.40 s  ≈ 32 dps – few rounds, each one hurts, longer range, weaker leading
 *   PRISM    110 dmg per hit – two cannons on the doors, charged by holding. Range 58 m:
 *            measurements showed the beam never hits beyond 75 m anyway (90 % of hits within 56 m),
 *            so a longer range was just a number – now the weapon has to get closer to reach anything.
 *            One swipe of the beam is usually enough; heavy cars (120+ hp)
 *            survive it and go down to the second shot. But it has to be charged first.
 *   FUMES    0 dps on its own – and that is the point. It only drops clouds; a cloud waits for a laser
 *            or any blast and then goes up for 70 dmg across 17 m, and sets off the clouds next to it.
 *            So the weapon carries no damage of its own, it only puts it on the track: you lay a field
 *            and bring the spark with your FIRE 2 (a rocket, a mine, the C4) – or a rival brings it for you.
 *   PULSE    22 dmg in a 42 m ring – recharges itself in 5 s and scrambles the steering of hit cars for 1.5 s.
 *            On top of that every hit car has a 15 % chance of being torn apart outright – at 40 % the
 *            wave was almost as lethal as PRISM (13.6 vs 15.3 kills/min), and without any aiming.
 */
import type { GunStats } from '../guns';

export const GUNS: GunStats[] = [
  {
    id: 'vulcan',
    name: 'VULCAN',
    tagline: 'Rotary minigun. Spins up the barrels and buries the target in lead.',
    kind: 'bullet', mount: 'hood',
    color: 0xffe6a0,
    cd: 0.034, dmg: 1.7, speed: 165, range: 95, spread: 0.015, tracer: 1,
    cone: 0.16, aim: 1, aimMax: 0.17,
    shape: {
      metal: 0xd2d7df, accent: 0xc9a85a, body: [0.56, 0.22, 0.2],
      barrel: 1.02, bore: 0.038, barrels: 6, ammoBox: true, belt: true,
    },
  },
  {
    id: 'breaker',
    name: 'BREAKER',
    tagline: 'Slow heavy machine gun. Every round takes a proper bite.',
    kind: 'bullet', mount: 'hood',
    color: 0xffa23c,
    cd: 0.4, dmg: 13, speed: 125, range: 110, spread: 0.018, tracer: 1.7,
    cone: 0.12, aim: 0.8, aimMax: 0.1,
    shape: {
      metal: 0x9aa0a8, accent: 0x2a2d33, body: [0.66, 0.26, 0.24],
      barrel: 1.0, bore: 0.085, brake: true, ammoBox: true, belt: true,
    },
  },
  {
    id: 'prism',
    name: 'PRISM',
    tagline: 'Two cannons on the doors. Whoever the beam grazes is usually done.',
    kind: 'beam', mount: 'side', twin: true,
    color: 0x6ff0ff,
    cd: 0.8, dmg: 110, speed: 0, range: 58, spread: 0, tracer: 1,
    cone: 0, aim: 0, aimMax: 0,
    chargeMax: 5, beamPer: 1, beamR: 0.55, rehit: 0.7,
    shape: {
      // exactly the two cannons the car carries on its doors
      metal: 0xb6bcc4, accent: 0x23262c, body: [0.62, 0.22, 0.22],
      barrel: 0.6, bore: 0.1, pods: 2, glow: 0x6ff0ff,
    },
  },
  {
    // The one weapon that does not shoot. It drops canisters of flammable smoke behind the car and waits.
    // Nothing a car can do sets a cloud off – not driving through it, not bullets. Only a laser or a blast
    // does, and because a cloud going up is itself a blast, a laid line of them goes off one after another.
    id: 'fumes',
    name: 'FUMES',
    tagline: 'Drops clouds of flammable smoke. Harmless until a laser or a blast finds one.',
    kind: 'smoke', mount: 'hood',
    color: 0xb6e04a,
    // `range` here is the radius of the blast when a cloud goes up, not a barrel range.
    // `cd` is the drop rate: a cloud every 0.8 s is about one every 35 m at racing speed.
    cd: 0.8, dmg: 70, speed: 0, range: 17, spread: 0, tracer: 1,
    cone: 0, aim: 0, aimMax: 0,
    smokeR: 7, smokeLife: 14, smokeMax: 10,
    shape: {
      // two stubby canister mortars – wide mouth, no barrel to speak of
      metal: 0x7f8a6a, accent: 0x2b3122, body: [0.5, 0.3, 0.26],
      barrel: 0.3, bore: 0.15, rings: 2, ammoBox: true, glow: 0xb6e04a,
    },
  },
  {
    id: 'pulse',
    name: 'PULSE',
    tagline: 'An EMP wave in every direction. Scrambles the steering – and tears every other car apart.',
    kind: 'emp', mount: 'hood',
    color: 0x4fc3ff,
    // `range` here is the radius of the wave, not a barrel range; `cd` is only a short pause after firing
    cd: 0.6, dmg: 22, speed: 0, range: 42, spread: 0, tracer: 1,
    cone: 0, aim: 0, aimMax: 0,
    chargeMax: 5, jam: 3, jamStep: 0.5, waveTime: 0.55, kill: 0.15,
    shape: {
      metal: 0xc9d2dc, accent: 0x2a2f36, body: [0.5, 0.26, 0.26],
      barrel: 0.72, bore: 0.15, dish: true, glow: 0x4fc3ff,
    },
  },
];

/** The default weapon (the one a player has before choosing). */
export const DEFAULT_GUN = 0;

/** Weapon by index – out of range returns the default (in case the phone sends nonsense). */
export function gunAt(idx: number): GunStats {
  return GUNS[idx] ?? GUNS[DEFAULT_GUN];
}
