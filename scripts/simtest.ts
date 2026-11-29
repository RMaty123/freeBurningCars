/**
 * A headless simulation test (no graphics): on every track it runs a race of 6 AI-driven cars
 * and checks that the cars finish, that nothing gets stuck and that there are no NaNs in the state.
 *
 *   npm run test:sim
 */
import { buildTrack } from '../client/src/game/track';
import { TRACKS } from '../client/src/game/content/tracks';
import { CAR_TYPES } from '../client/src/game/content/cars';
import { GUNS } from '../client/src/game/content/guns';
import { SECONDARIES } from '../client/src/game/content/secondaries';
import { Sim, CarEntry } from '../client/src/game/sim';
import { aiThink } from '../client/src/game/ai';

let failed = false;
let offset = 0;
const fail = (msg: string) => { failed = true; console.log('  ✗ ' + msg); };

for (const def of TRACKS) {
  for (const withHuman of [false, true]) {
    const track = buildTrack(def);
    const entries: CarEntry[] = [];
    for (let i = 0; i < 6; i++) {
      // across the races every car type is cycled through, so each one gets driven at some point
      const t = (i + offset) % CAR_TYPES.length;
      // the weapons rotate too, so the test covers the machine gun, the laser, rockets and mines
      entries.push({
        name: 'AI' + i, color: CAR_TYPES[t].color, tagColor: CAR_TYPES[t].color, typeIdx: t, stats: CAR_TYPES[t],
        gun: GUNS[(i + offset) % GUNS.length], sec: SECONDARIES[(i + offset) % SECONDARIES.length],
        human: withHuman && i === 0, pid: null,
      });
    }
    offset += 6;
    const sim = new Sim(track, entries, { laps: 3, seed: 1234 + def.id.length });
    const dt = 1 / 60;
    const count: Record<string, number> = {};
    // on the open ground there are no laps – it drives 120 s of free driving and watches whether anything happens
    const free = !!def.open;
    const limit = free ? 60 * 120 : 60 * 400;
    const start = sim.cars.map((c) => [c.x, c.z] as [number, number]);
    const driven = sim.cars.map(() => 0);
    const farFromStart = sim.cars.map(() => 0);
    const prevPos = sim.cars.map((c) => [c.x, c.z] as [number, number]);
    let steps = 0, maxSpeed = 0;
    while ((free || sim.phase !== 'over') && steps < limit) {
      // the "human" in the test is also driven by the AI – that exercises the code paths for human players
      for (const c of sim.cars) if (c.human && !c.finished) aiThink(sim, c, dt);
      sim.step(dt);
      steps++;
      for (const e of sim.events) count[e.t] = (count[e.t] ?? 0) + 1;
      sim.events.length = 0;
      if (free) sim.cars.forEach((c, i) => {
        const d = Math.hypot(c.x - prevPos[i][0], c.z - prevPos[i][1]);
        if (d < 30) driven[i] += d; // a jump = a respawn, which does not count
        prevPos[i] = [c.x, c.z];
        farFromStart[i] = Math.max(farFromStart[i], Math.hypot(c.x - start[i][0], c.z - start[i][1]));
      });
      for (const c of sim.cars) {
        if (!Number.isFinite(c.x + c.z + c.h + c.vx + c.vz + c.hp)) { fail(`NaN in the state of car ${c.name}`); steps = 1e9; break; }
        // in open sections (the beach, the lava field) the corridor is much wider than the guardrails
        if (!track.def.open && Math.abs(c.lat) > track.corridor[c.ti] + 0.5) fail(`car ${c.name} is off the track (lat ${c.lat.toFixed(1)}, corridor ${track.corridor[c.ti].toFixed(1)})`);
        maxSpeed = Math.max(maxSpeed, c.speed);
      }
    }
    console.log(`\n${def.name} ${withHuman ? '(with a "human")' : '(AI only)'} – ${track.length.toFixed(0)} m, race time ${sim.time.toFixed(1)} s`);
    const res = [...sim.cars].sort((a, b) => a.place - b.place);
    for (const c of res) {
      console.log(`  ${c.place}. ${c.name.padEnd(4)} ${c.stats.name.padEnd(9)} laps ${Math.max(0, c.lap)}  best lap ${c.bestLap.toFixed(1)} s  wrecks ${c.kills}/${c.deaths}${c.human ? '  ← human' : ''}`);
    }
    console.log(`  events: ${Object.entries(count).map(([k, v]) => `${k}=${v}`).join(' ')}  max ${(maxSpeed * 3.6).toFixed(0)} km/h`);
    if (free) {
      // free driving: nobody may be left standing still and there should be some shooting
      sim.cars.forEach((c, i) => {
        if (driven[i] < 600) fail(`car ${c.name} barely moved on the ground (covered ${driven[i].toFixed(0)} m)`);
      });
      if (Math.max(...farFromStart) < 120) fail('the cars did not spread out over the ground (all of them stayed within 120 m of the start)');
      // insurance against the blocker: one car drives away from the guide line and nothing may stop it
      const probe = new Sim(track, [{ ...entries[0], human: true, pid: 'probe' }], { laps: 3, seed: 99 });
      const pc = probe.cars[0];
      for (let k = 0; k < 60 * 90; k++) {
        pc.input.throttle = 1;
        pc.input.steer = probe.time < 2 ? 1 : 0;
        probe.step(1 / 60);
        probe.events.length = 0;
      }
      if (!Number.isFinite(pc.x + pc.z) || Math.abs(pc.lat) < 1000) fail(`something is holding the cars near the track – after 90 s of driving away it is only ${Math.abs(pc.lat).toFixed(0)} m from the line`);
      console.log(`  no blocker: the car got ${Math.abs(pc.lat).toFixed(0)} m from the guide line`);
      if ((count.shot ?? 0) < 20) fail('there was almost no shooting on the ground');
      if (count.lap) fail('laps must not be counted on the open ground');
      console.log(`  free driving: covered ${driven.map((d) => (d / 1000).toFixed(1)).join('/')} km · furthest from the start ${Math.max(...farFromStart).toFixed(0)} m · furthest from the line ${Math.max(...sim.cars.map((c) => Math.abs(c.lat))).toFixed(0)} m`);
    } else {
      if (sim.phase !== 'over') fail('the race did not end within 400 s');
      if (res[0].lap < 3) fail('the winner did not complete 3 laps');
      // a car wrecked several times may be a lap and a bit back; less than 1 lap already means it is stuck
      const slow = res.filter((c) => c.lap < 1);
      if (slow.length) fail(`cars that did not manage even 1 lap: ${slow.map((c) => c.name).join(', ')}`);
    }
  }
}
console.log(failed ? '\nTEST FAILED' : '\nAll good ✓');
process.exit(failed ? 1 : 0);
