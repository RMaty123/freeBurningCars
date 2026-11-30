/**
 * AI rivals. They drive along the track axis with a lateral offset (a "lane"), brake before corners by curvature,
 * dodge slower cars, fire in bursts and can get themselves unstuck.
 *
 * On open ground (TrackDef.open) they drive freely instead of following a track: the AI keeps a target – either the nearest car,
 * which it hunts, or a random point further away – and keeps shooting at each other.
 */
import { maxCornerSpeed, type Car, type Sim } from './sim';
import type { SecStats } from './secondary';
import { SURFACES } from './terrain';
import { wrapIdx } from './track';

export interface AIState {
  skill: number;
  lane: number;
  laneT: number;
  spread: number;
  stuckT: number;
  stuckCount: number;
  reverseT: number;
  burstT: number;
  pause: number;
  secT: number;
  /** free drive: the target being driven to now and how much time it has left */
  roamX: number;
  roamZ: number;
  roamT: number;
  /** how eagerly it goes hunting (0.5–1) */
  hunt: number;
  /** when the AI may use the second FIRE 2 slot again */
  secT2: number;
  /** in an open section: the chosen line (m from the axis) and when to look for it again */
  wildLane: number;
  wildT: number;
}

export function newAI(rnd: () => number, skill: number): AIState {
  return {
    skill: skill * (0.96 + rnd() * 0.06),
    lane: 0,
    laneT: 0,
    spread: 0.03 + rnd() * 0.03,
    stuckT: 0,
    stuckCount: 0,
    reverseT: 0,
    burstT: 0,
    pause: 0.7 + rnd() * 1.0,
    secT: 3 + rnd() * 5,
    roamX: 0,
    roamZ: 0,
    roamT: 0,
    hunt: 0.5 + rnd() * 0.5,
    wildLane: 0,
    wildT: 0,
    secT2: 0,
  };
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** a working array for finding obstacles – so a new one is not allocated every frame */
const OBST_BUF: import('./terrain').Obstacle[] = [];
function angDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

export function aiThink(sim: Sim, c: Car, dt: number) {
  const tr = sim.track, ai = c.ai, inp = c.input;
  if (c.dead) {
    inp.steer = 0; inp.throttle = 0; inp.brake = 0; inp.fire = false; inp.secondary = false; inp.secondary2 = false; inp.drift = false;
    return;
  }
  const cruising = c.finished;
  const fx = Math.sin(c.h), fz = Math.cos(c.h);
  if (tr.def.open) { aiRoam(sim, c, dt, fx, fz); return; }

  // --- volba pruhu
  ai.laneT -= dt;
  if (ai.laneT <= 0) {
    ai.laneT = 2 + sim.rnd() * 4;
    ai.lane = (sim.rnd() * 2 - 1) * tr.halfWidth * 0.6;
  }
  // Open section: the AI looks for the best line in the terrain – by the water the sand is packed and faster.
  ai.wildT -= dt;
  const wild = tr.wild[c.ti];
  if (wild > 0.4 && ai.wildT <= 0 && sim.terrain) {
    ai.wildT = 1.1;
    const half = (tr.corridor[c.ti] - 6) * 0.62;      // the AI does not go right to the edge
    let best = -9, bestLat = 0;
    for (let k = -3; k <= 3; k++) {
      const lat = (k / 3) * half;
      let score = sim.rnd() * 0.05 - Math.abs(lat) * 0.002;
      for (const ahead of [14, 30, 48]) {
        const i2 = wrapIdx(tr, c.ti + ahead);
        const x = tr.x[i2] + tr.nx[i2] * lat, z = tr.z[i2] + tr.nz[i2] * lat;
        const sfc = SURFACES[sim.terrain.surfaceAt(x, z)];
        score += sfc.fatal ? -5 : sfc.top / 3;
      }
      if (score > best) { best = score; bestLat = lat; }
    }
    ai.wildLane = bestLat;
  }
  let lane = wild > 0.4 ? ai.lane * (1 - wild) + ai.wildLane * wild : ai.lane;
  // dodge a slower car / a wreck ahead
  let block = Infinity;
  for (const o of sim.cars) {
    if (o === c) continue;
    const dx = o.x - c.x, dz = o.z - c.z;
    const ahead = dx * fx + dz * fz;
    if (ahead < 2 || ahead > 26 || ahead > block) continue;
    if (Math.abs(o.lat - c.lat) < 2.8 && (o.dead || o.speed < c.speed - 1)) {
      block = ahead;
      lane = o.lat + (o.lat > 0 ? -4.6 : 4.6);
    }
  }
  const laneMax = Math.max(tr.halfWidth, tr.corridor[c.ti] * 0.78) - 1.8;
  lane = clamp(lane, -laneMax, laneMax);

  // --- rocks and barrels in the terrain: the AI only watches them roughly, so it does not keep crashing into them
  if (wild > 0.3 && sim.terrain) {
    const i0 = c.ti;
    for (const o of sim.terrain.near(c.x + fx * 14, c.z + fz * 14, OBST_BUF)) {
      const dx = o.x - c.x, dz = o.z - c.z;
      const ahead = dx * fx + dz * fz;
      if (ahead < 1 || ahead > 9 + Math.abs(c.speed) * 0.55) continue;
      const ol = (o.x - tr.x[i0]) * tr.nx[i0] + (o.z - tr.z[i0]) * tr.nz[i0];
      const gap = o.r + 3.4;
      if (Math.abs(ol - lane) > gap) continue;
      lane = ol > lane ? ol - gap : ol + gap;
    }
  }

  // --- steering: aim at a point a little way ahead
  const la = 9 + Math.abs(c.speed) * 0.42;
  const i2 = wrapIdx(tr, c.ti + Math.round(la / tr.step));
  const px = tr.x[i2] + tr.nx[i2] * lane, pz = tr.z[i2] + tr.nz[i2] * lane;
  const diff = angDiff(Math.atan2(px - c.x, pz - c.z), c.h); // positive = the target is to the left
  let steer = clamp(-diff * 2.8, -1, 1);

  // --- speed: walk the curvature ahead and work out how fast you can still stop
  const sfc = SURFACES[c.surf];
  let target = c.stats.top * 1.5 * sfc.top;
  const aLat = 4.2 * c.stats.grip * ai.skill * sfc.grip; // how much lateral acceleration the AI allows itself (arcade-high)
  const dec = c.stats.brake * 0.75;
  const K = Math.round((24 + Math.abs(c.speed) * 2.2) / tr.step);
  for (let j = 1; j < K; j += 2) {
    const k = Math.abs(tr.curv[wrapIdx(tr, c.ti + j)]);
    if (k < 0.004) continue;
    // the car has to both hold the corner (grip) and be able to turn into it at all
    const vmax = Math.min(Math.sqrt(aLat / k), maxCornerSpeed(c.stats, k) * 0.94);
    const allow = Math.sqrt(vmax * vmax + 2 * dec * j * tr.step);
    if (allow < target) target = allow;
  }
  if (cruising) target = Math.min(target, 32);
  let throttle = c.speed < target ? 1 : 0;
  let brake = c.speed > target + 2 ? clamp((c.speed - target) / 8, 0.25, 1) : 0;
  if (Math.abs(diff) > 0.9 && c.speed > 12) throttle = 0.4;

  // --- getting unstuck
  if (Math.abs(c.speed) < 2.5 && sim.time > 1.5) ai.stuckT += dt;
  else ai.stuckT = Math.max(0, ai.stuckT - dt * 2);
  if (c.speed > 20) ai.stuckCount = 0;
  if (ai.reverseT > 0) {
    ai.reverseT -= dt;
    throttle = 0; brake = 1; steer = -steer;
  } else if (ai.stuckT > 1.1) {
    ai.stuckT = 0;
    if (++ai.stuckCount >= 3) { ai.stuckCount = 0; sim.respawn(c); }
    else ai.reverseT = 0.9;
  }

  // --- weapons
  let fire = false, sec = false, sec2 = false;
  if (!cruising && sim.phase === 'racing' && sim.time > 3) {
    ai.burstT -= dt;
    if (c.gun.kind === 'smoke') {
      // FUMES drops its clouds behind the car, so there is nothing to aim at: a bot lays them when
      // somebody is on its tail. The weapon's own drop cooldown paces it, so it can simply hold the button.
      fire = tailgater(sim, c, 70);
    } else if (sim.findTarget(c, 0.13, 70)) {
      if (ai.burstT < -ai.pause) ai.burstT = 0.4 + sim.rnd() * 0.8;
      fire = ai.burstT > 0;
    }
    ai.secT -= dt;
    if (hasSec(c, c.sec, c.secAmmo) && ai.secT <= 0 && wantSecondary(sim, c, c.sec, 0.22, 90)) {
      sec = true;
      ai.secT = secPause(sim, c.sec);
    }
    ai.secT2 -= dt;
    if (c.sec2 && hasSec(c, c.sec2, c.secAmmo2) && ai.secT2 <= 0 && wantSecondary(sim, c, c.sec2, 0.22, 90)) {
      sec2 = true;
      ai.secT2 = secPause(sim, c.sec2);
    }
  }

  // the rope brake: a bot with somebody on the hook stands on the brake and drags them back
  brake = Math.max(brake, anchorBrake(sim, c));

  inp.steer = steer; inp.throttle = throttle; inp.brake = brake;
  inp.fire = fire; inp.secondary = sec; inp.secondary2 = sec2; inp.drift = false;
}

/**
 * THE ROPE BRAKE from the bot's side: it has a car on the hook, so it stands on the brake and the rival
 * loses speed with it. It only does it on a straight and only against somebody placed ahead of it –
 * braking in a corner, or to spite a rival it is already beating, would only cost it the race itself.
 */
function anchorBrake(sim: Sim, c: Car): number {
  if (c.finished) return 0;
  const h = sim.hooks.find((k) => k.owner === c.id && k.state === 'hold');
  if (!h || h.target < 0) return 0;
  const tgt = sim.cars[h.target];
  if (!tgt || tgt.dead || tgt.finished || tgt.rank >= c.rank) return 0;  // rank 1 = first
  // not in a corner and not crawling – a rope brake is worth something only when there is speed to take
  if (Math.abs(c.speed) < c.stats.top * 0.4) return 0;
  const i = wrapIdx(sim.track, c.ti + 30);
  return Math.abs(sim.track.curv[i]) < 0.004 ? 0.85 : 0;
}

/**
 * Free drive on the open ground: no track, just a target and the throttle.
 * The nearest car within 220 m is hunted, otherwise it drives to a random point; it shoots along the way.
 */
function aiRoam(sim: Sim, c: Car, dt: number, fx: number, fz: number) {
  const ai = c.ai, inp = c.input;

  // --- who to hunt
  let prey: Car | null = null, pd = Infinity;
  for (const o of sim.cars) {
    if (o === c || o.dead || o.cloak > 0) continue;   // an invisible car is not hunted – it is not seen
    const d = Math.hypot(o.x - c.x, o.z - c.z);
    // humans are the more tempting target, so there is fun to be had
    const w = d * (o.human ? 0.7 : 1);
    if (w < pd) { pd = w; prey = o; }
  }
  ai.roamT -= dt;
  if (ai.roamT <= 0 || (ai.roamX === 0 && ai.roamZ === 0)) {
    // a new point further away – the ground is endless, so they roam around instead of going in circles
    const a = sim.rnd() * Math.PI * 2, r = 260 + sim.rnd() * 520;
    ai.roamX = c.x + Math.sin(a) * r; ai.roamZ = c.z + Math.cos(a) * r;
    ai.roamT = 10 + sim.rnd() * 12;
  }
  const chase = !!prey && pd < 90 * ai.hunt + 45 && sim.phase === 'racing';
  let tx = chase ? prey!.x : ai.roamX, tz = chase ? prey!.z : ai.roamZ;
  if (chase && prey) {
    // aim a little ahead of it, so it does not keep driving in its tracks
    const lead = Math.min(1.2, pd / 60);
    tx += prey.vx * lead; tz += prey.vz * lead;
  }
  if (!chase && Math.hypot(tx - c.x, tz - c.z) < 30) ai.roamT = 0;

  // --- dodge a car right in front (so they do not keep locking into each other)
  let dodge = 0;
  for (const o of sim.cars) {
    if (o === c) continue;
    const dx = o.x - c.x, dz = o.z - c.z;
    const ahead = dx * fx + dz * fz;
    if (ahead < 1.5 || ahead > 16) continue;
    const side = dz * fx - dx * fz;
    if (Math.abs(side) < 3 && (o.dead || o.speed < c.speed - 6)) dodge = side > 0 ? -0.55 : 0.55;
  }

  const diff = angDiff(Math.atan2(tx - c.x, tz - c.z), c.h);
  let steer = clamp(-diff * 2.4 + dodge, -1, 1);

  // --- throttle: flat out, back off in a tight corner, reverse when the target is behind
  const turn = Math.abs(diff);
  let target = c.stats.top * (chase ? 1.5 : 1.1) * ai.skill;
  if (turn > 1.1) target = Math.min(target, 22);
  else if (turn > 0.6) target = Math.min(target, 38);
  if (chase && pd < 12) target = Math.min(target, prey ? Math.abs(prey.speed) + 8 : target);
  let throttle = c.speed < target ? 1 : 0;
  let brake = c.speed > target + 3 ? clamp((c.speed - target) / 10, 0.25, 1) : 0;

  // --- getting unstuck
  if (Math.abs(c.speed) < 2.5 && sim.time > 1.5) ai.stuckT += dt;
  else ai.stuckT = Math.max(0, ai.stuckT - dt * 2);
  if (c.speed > 20) ai.stuckCount = 0;
  if (ai.reverseT > 0) {
    ai.reverseT -= dt;
    throttle = 0; brake = 1; steer = -steer;
  } else if (ai.stuckT > 1.1) {
    ai.stuckT = 0;
    ai.roamT = 0;
    if (++ai.stuckCount >= 3) { ai.stuckCount = 0; sim.respawn(c); }
    else ai.reverseT = 0.9;
  }

  // --- weapons
  let fire = false, sec = false, sec2 = false;
  if (sim.phase === 'racing' && sim.time > 3) {
    ai.burstT -= dt;
    if (sim.findTarget(c, 0.16, 85)) {
      if (ai.burstT < -ai.pause) ai.burstT = 0.5 + sim.rnd() * 0.9;
      fire = ai.burstT > 0;
    }
    ai.secT -= dt;
    if (hasSec(c, c.sec, c.secAmmo) && ai.secT <= 0 && wantSecondary(sim, c, c.sec, 0.24, 110)) {
      sec = true;
      ai.secT = secPause(sim, c.sec);
    }
    ai.secT2 -= dt;
    if (c.sec2 && hasSec(c, c.sec2, c.secAmmo2) && ai.secT2 <= 0 && wantSecondary(sim, c, c.sec2, 0.24, 110)) {
      sec2 = true;
      ai.secT2 = secPause(sim, c.sec2);
    }
  }

  inp.steer = steer; inp.throttle = throttle; inp.brake = brake;
  inp.fire = fire; inp.secondary = sec; inp.secondary2 = sec2; inp.drift = false;
}

/**
 * Should the AI press FIRE 2? A rocket goes at a target ahead, the hook at someone pulling away
 * (and far enough that reeling in is worth it), a mine and balls the other way round at whoever
 * sits on the rear bumper – otherwise it would just scatter them into thin air.
 */
/** Is there anything to press for? An empty magazine still leaves a planted C4 to set off. */
function hasSec(c: Car, g: SecStats, ammo: number): boolean {
  return ammo > 0 || (g.id === 'c4' && c.c4 >= 0);
}

function wantSecondary(sim: Sim, c: Car, g: SecStats, cone: number, range: number): boolean {
  // repair and nitro are not fired at people: repair when things are bad, nitro on a straight
  if (g.id === 'repair') return c.hp < c.stats.hp * 0.45;
  if (g.id === 'nitro') {
    if (c.boost > 0.2) return false;
    const i = wrapIdx(sim.track, c.ti + 40);
    return Math.abs(sim.track.curv[i]) < 0.004 && Math.abs(c.speed) > c.stats.top * 0.55;
  }
  if (g.id === 'shield') {
    // the shield goes on only when it is taking hits – otherwise it would burn out for nothing
    return c.guard <= 0.2 && (c.hp < c.stats.hp * 0.7 || sim.time - c.lastHitT < 2.5);
  }
  if (g.id === 'c4') {
    const r = g.radius;
    // nothing planted yet: put it down when somebody is close behind, they will be on it in a moment
    if (c.c4 < 0) return tailgater(sim, c, 60);
    const m = sim.drops.find((d) => d.id === c.c4);
    if (!m) return false;
    // never while we are still inside our own blast – a bot blowing itself up is not clever
    if (Math.hypot(c.x - m.x, c.z - m.z) < r * 0.75) return false;
    for (const o of sim.cars) {
      if (o === c || o.dead || o.finished) continue;
      if (Math.hypot(o.x - m.x, o.z - m.z) < r * 0.5) return true;
    }
    return false;
  }
  if (g.id === 'cloak') {
    // vanishing is worth it when it is being shot at or when somebody is sitting on its bumper
    if (c.cloak > 0.2) return false;
    return c.hp < c.stats.hp * 0.75 || sim.time - c.lastHitT < 2.5 || tailgater(sim, c, 30);
  }
  // the blocker only makes sense when somebody really is pressing from behind and there is somewhere to run
  if (g.id === 'block') return c.wall <= 0.2 && !c.finished && tailgater(sim, c, 26);
  if (g.id === 'mine' || g.id === 'ball') return tailgater(sim, c, 34);
  if (g.id === 'hook') {
    if (sim.hooks.some((h) => h.owner === c.id)) return false;   // one is already in the air
    const t = sim.findTarget(c, g.cone ?? 0.4, g.hookRange ?? 95);
    return !!t && Math.hypot(t.x - c.x, t.z - c.z) > 12;
  }
  const t = sim.findTarget(c, cone, range);
  return !!t && Math.hypot(t.x - c.x, t.z - c.z) > 14;
}

/**
 * How long the bot waits before the next use – mines and balls can be poured out, rockets and hooks are few.
 * The self-used ones go by how long their effect lasts, not by the rate of fire: a player may re-light the
 * shield the moment it drops, but a bot doing that would burn both charges in the first corner.
 */
function secPause(sim: Sim, g: SecStats): number {
  if (g.id === 'rocket') return 3 + sim.rnd() * 5;
  if (g.id === 'hook') return 2.5 + sim.rnd() * 3.5;
  if (g.self) return (g.guard ?? g.wall ?? g.hide ?? g.boost ?? 2) + 3 + sim.rnd() * 3;
  // the C4 checks often: once it is planted it is only waiting for the right moment to set it off
  if (g.id === 'c4') return 0.4;
  return 1.2 + sim.rnd() * 2.4;
}

/** Is somebody behind me (in a cone to the rear, within `dist` metres)? */
function tailgater(sim: Sim, c: Car, dist: number): boolean {
  const fx = Math.sin(c.h), fz = Math.cos(c.h);
  for (const o of sim.cars) {
    // an invisible car is not noticed in the mirror either, so no mines are laid for it
    if (o === c || o.dead || o.finished || o.cloak > 0) continue;
    const dx = o.x - c.x, dz = o.z - c.z;
    const d = Math.hypot(dx, dz);
    if (d > dist || d < 2) continue;
    if ((dx * fx + dz * fz) / d < -0.55) return true;
  }
  return false;
}
