/**
 * The race – the countdown, the driving itself and the results table.
 * enter() builds the race from the current settings (track, laps, players and their cars) and after the results it returns to the track picker.
 */
import { PLAYER_COLORS, hexCss } from '../../game/cars';
import { CAR_TYPES, carColor } from '../../game/content/cars';
import { gunAt } from '../../game/content/guns';
import { secAt } from '../../game/content/secondaries';
import { TRACKS } from '../../game/content/tracks';
import { CarEntry, Sim, SimEvent } from '../../game/sim';
import { CtrlMsg, EMPTY_INPUT, InputState } from '../../shared/protocol';
import { $, App, DIFFS, MAX_CARS, Screen, esc } from '../app';
import { KBD, Player } from '../session';

/** points for 1st–6th place (+1 for every car wrecked) */
const POINTS = [10, 8, 6, 5, 4, 3];
/** how long the results table stays before the game moves on by itself (s) */
const RESULTS_TIME = 30;

export class RaceScreen implements Screen {
  private resultsT = 0;
  private hudSendT = 0;
  /** is the results table already built? (PC mode may learn the race is over from two directions) */
  private resultsShown = false;

  constructor(private app: App) {}

  // ------------------------------------------------------------ start / end
  enter() {
    const { app } = this;
    // PC mode: the race is not ours to build – the mirror has already put the same simulation in place
    this.resultsShown = false;
    if (app.mirror) { app.phase = 'countdown'; $('results').hidden = true; return; }
    const humans = app.session.active();
    if (!humans.length) { queueMicrotask(() => app.show('lobby')); return; }

    const idx = app.settings.trackIdx;
    app.loadWorld(idx);
    // every car races in its own colour (even two identical cars); a player is told apart by the name tag and the HUD in their slot colour
    const entries: CarEntry[] = humans.map((p) => ({
      name: p.name, color: carColor(p.carIdx), tagColor: PLAYER_COLORS[p.slot],
      typeIdx: p.carIdx, stats: CAR_TYPES[p.carIdx], gun: gunAt(p.gunIdx), sec: secAt(p.secIdx),
      // how many FIRE 2 slots this player really has: the car's own, or what the cheat gives them
      sec2: app.secSlotsOf(p.pid, p.carIdx) > 1 && p.secIdx2 >= 0 ? secAt(p.secIdx2) : null,
      // the 3rd (T) and 4th (F) slot – the keyboard with the two-weapon cheat on, nobody else
      secX: [p.secIdx3, p.secIdx4]
        .slice(0, Math.max(0, app.secSlotsOf(p.pid, p.carIdx) - 2))
        .filter((i) => i >= 0)
        .map((i) => secAt(i)),
      infAmmo: app.cheatAmmo,
      assist: p.assist && app.settings.cheats, human: true, pid: p.pid,
      // phone tilt gives smooth values, the keyboard only ever -1/0/1
      analog: app.settings.tilt && p.pid !== KBD,
    }));
    // AI rivals: as many as the players set in the lobby (0 = humans only), as long as they fit on the grid
    const bots = Math.max(0, Math.min(app.settings.bots, MAX_CARS - humans.length));
    entries.push(...app.aiEntries(bots, Math.floor(Math.random() * 6)));
    const sim = new Sim(app.track(idx), entries, { laps: app.settings.laps, aiSkill: DIFFS[app.settings.diff].skill });
    app.sim = sim;
    app.attractIdx = -1;
    for (const p of humans) { p.waiting = false; p.input = { ...EMPTY_INPUT }; }
    const ids = humans.map((p) => sim.carByPid(p.pid)!.id);
    app.raceViews = ids;
    app.view.setSim(sim, ids);
    // whoever chose the full screen with H keeps it for the next race too
    app.applyViews();
    app.hud.show(true);
    app.audio.setEngines(ids);
    app.phase = 'countdown';
    $('results').hidden = true;
    // controllers running on a computer want the whole world, not just their HUD numbers
    app.mirrorHost?.start(sim, ids);
  }

  exit() {
    const { app } = this;
    $('results').hidden = true;
    $('countdown').innerHTML = '';
    app.hud.clear();
    app.hud.show(false);
    app.audio.setEngines([]);
    app.session.prune();
    app.raceViews = [];
    app.mirrorHost?.stop();
  }

  private finish() {
    const { app } = this;
    const sim = app.sim;
    if (!sim) return;
    this.resultsShown = true;
    app.phase = 'results';
    this.resultsT = RESULTS_TIME;
    app.audio.setEngines([]);
    app.hud.show(false);
    // behind the results table the cars coast around freely
    sim.attract = true;
    sim.phase = 'racing';

    // PC mode: the totals are the main screen's and arrive with the scene – adding them here would double them
    if (!app.mirror) {
      for (const c of sim.cars) {
        const p = c.pid ? app.session.players.get(c.pid) : undefined;
        if (p) p.points += (POINTS[c.place - 1] ?? 0) + c.kills;
      }
    }
    this.table();
    $('results').hidden = false;
    app.audio.finish();
    app.session.pushStates();
  }

  /** The rows of the table. Drawn again in PC mode, once the totals arrive from the main screen. */
  private table() {
    const { app } = this;
    const sim = app.sim;
    if (!sim) return;
    const rows = [...sim.cars].sort((a, b) => a.place - b.place);
    let html = '';
    rows.forEach((c, i) => {
      const pts = (POINTS[c.place - 1] ?? 0) + c.kills;
      const p = c.pid ? app.session.players.get(c.pid) : undefined;
      const best = c.bestLap ? c.bestLap.toFixed(2).replace('.', ',') + ' s' : '—';
      html += `<tr class="${c.pid ? 'human' : ''}" style="--pc:${hexCss(c.tagColor)};animation-delay:${i * 0.08}s">
        <td>${c.place}.</td><td class="name">${esc(c.name)}${c.pid ? '' : '<small>AI</small>'}</td><td>${c.stats.name}</td>
        <td>${best}</td><td>${c.kills}×</td><td>+${pts}${p ? `<small>total ${p.points}</small>` : ''}</td></tr>`;
    });
    $('results-body').innerHTML = html;
    $('results-track').textContent = `${sim.track.def.name} · ${sim.laps} ${sim.laps === 1 ? 'lap' : 'laps'}`;
  }

  /** After the results: the next track in order and back to the picker. */
  private next() {
    this.app.settings.trackIdx = (this.app.settings.trackIdx + 1) % TRACKS.length;
    this.app.show('track');
  }

  private abort() {
    this.app.toast('Race ended');
    this.app.show('track');
  }

  // ------------------------------------------------------------ Screen
  refresh() {
    // PC mode: the points totals belong to the main screen, so the table is redrawn when they arrive
    if (this.app.mirror && this.resultsShown && this.app.phase === 'results') this.table();
  }

  command(p: Player, m: CtrlMsg) {
    const sim = this.app.sim;
    // every player switches the braking assist for themselves, even mid-race
    if (m.type === 'assist') {
      if (!this.app.settings.cheats) return;
      p.assist = !p.assist;
      const car = sim?.carByPid(p.pid);
      if (car) car.assist = p.assist;
      this.app.audio.ui();
      this.app.session.changed();
      return;
    }
    // the engine switch – every player only switches their own car off
    if (m.type === 'engine' && this.engineSwitch()) {
      const car = sim?.carByPid(p.pid);
      if (car) car.engineOff = !m.on;
      return;
    }
    if (!this.app.session.isMaster(p)) return;
    if (this.app.phase === 'results' && (m.type === 'select' || m.type === 'back')) this.next();
  }

  /**
   * Can the engine be switched right now? Normally only on the test ground – with cheats on, everywhere.
   * The same rule applies to the phone button and to the X key.
   */
  private engineSwitch(): boolean {
    return !!this.app.sim?.track.def.open || this.app.settings.cheats;
  }

  key(e: KeyboardEvent) {
    // X = the engine switch (always on the test ground, elsewhere only with cheats on)
    // Y = braking assist for the keyboard player
    if (e.code === 'KeyY') {
      const kp = this.app.session.keyboard;
      if (kp && this.app.settings.cheats) this.command(kp, { type: 'assist' });
      return;
    }
    if (e.code === 'KeyX') {
      const car = this.app.sim?.carByPid(KBD);
      if (this.engineSwitch() && car && !car.dead) {
        car.engineOff = !car.engineOff;
        this.app.audio.ui();
      }
      return;
    }
    if (e.code === 'Escape') { if (this.app.phase === 'results') this.next(); else this.abort(); }
    else if (e.code === 'Enter' && this.app.phase === 'results') this.next();
  }

  playerJoined(p: Player, isNew: boolean) {
    // coming back to a running race: a human takes their car back; a new player waits for the next race
    const car = this.app.sim?.carByPid(p.pid);
    if (car) { car.human = true; p.waiting = false; }
    else if (isNew) p.waiting = true;
  }

  playerLeft(p: Player): boolean {
    const car = this.app.sim?.carByPid(p.pid);
    if (!car) return false;
    car.human = false; // until they come back, the AI drives for them
    return true;
  }

  private kbdInput(): InputState {
    const keys = this.app.keys;
    const k = (...c: string[]) => c.some((x) => keys.has(x));
    return {
      s: (k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0),
      b: k('ArrowDown', 'KeyS') ? 1 : 0,
      // Q and W are the main ones (the left hand rests on Q W A S D), SPACE and SHIFT stay as the alternative
      f: k('KeyQ', 'Space'),
      // F used to be a second key for the first slot; with four slots it is the fourth one's own key
      r: k('KeyE'),
      // the 2nd slot is on cars that carry two weapons, the 3rd and 4th only with the cheat on –
      // on every other car these keys simply do nothing
      r2: k('KeyR'),
      r3: k('KeyT'),
      r4: k('KeyF'),
      d: k('KeyW', 'ShiftLeft', 'ShiftRight'),
    };
  }

  /** Player inputs → cars. */
  beforeStep() {
    const { app } = this;
    const sim = app.sim;
    if (!sim || app.phase === 'results') return;
    const kp = app.session.keyboard;
    if (kp) kp.input = this.kbdInput();
    for (const p of app.session.players.values()) {
      const car = sim.carByPid(p.pid);
      if (!car || !car.human || car.finished) continue;
      const i = p.input;
      car.input.steer = +i.s || 0;
      car.input.brake = +i.b || 0;
      // the throttle is held by the game itself; it only lets go while braking (then reverse works too) and not at all with the engine off
      car.input.throttle = car.engineOff || car.input.brake > 0 ? 0 : 1;
      car.input.fire = !!i.f;
      car.input.secondary = !!i.r;
      car.input.secondary2 = !!i.r2;
      car.input.secondary3 = !!i.r3;
      car.input.secondary4 = !!i.r4;
      car.input.drift = !!i.d;
    }
  }

  update(dt: number) {
    const { app } = this;
    const sim = app.sim;
    if (!sim) return;
    // PC mode: the end of the race is the main screen's call, and we hear it in the snapshot
    if (app.mirror && sim.phase === 'over' && !this.resultsShown) this.finish();
    if (app.phase === 'results') {
      this.resultsT -= dt;
      const m = app.session.master();
      $('results-hint').textContent = !m || app.local(m) ? `ENTER = continue (${Math.ceil(this.resultsT)})` : `${m.name}: press CONTINUE (${Math.ceil(this.resultsT)})`;
      // PC mode: moving on is the main screen's call, we only wait for it to say so
      if (this.resultsT <= 0 && !app.mirror) this.next();
      return;
    }
    app.hud.update(sim, dt);
    for (const p of app.session.players.values()) {
      const car = sim.carByPid(p.pid);
      if (car) app.audio.updateEngine(car.id, car.speed, car.stats.top, car.input.throttle, car.nitroOn, car.dead || car.engineOff);
    }
    // state for the controller display
    this.hudSendT -= dt;
    if (this.hudSendT <= 0) {
      this.hudSendT = 0.25;
      for (const p of app.session.players.values()) {
        const car = sim.carByPid(p.pid);
        if (!car) continue;
        app.session.sendHud(p, {
          type: 'hud', pos: car.rank, total: sim.cars.length, lap: Math.min(sim.laps, Math.max(1, car.lap + 1)), laps: sim.laps,
          kills: sim.track.def.open ? car.kills : undefined,
          engine: !car.engineOff, engineSw: this.engineSwitch(), braking: car.assistK > 0.05,
          hp: Math.max(0, car.hp / car.stats.hp), nitro: car.nitro, sec: car.sec.id, ammo: car.secAmmo,
          sec2: car.sec2?.id, ammo2: car.sec2 ? car.secAmmo2 : undefined, set: car.c4 >= 0 || undefined,
          dead: car.dead, finished: car.finished,
          charge: car.gun.chargeMax ? car.charge / car.gun.chargeMax : 0,
          beam: car.beamT > 0 ? car.beam / car.beamT : 0,
        });
      }
    }
    // insurance: the phase follows the simulation, even if a 'go' event got lost somewhere
    if (app.phase === 'countdown' && sim.phase !== 'countdown') { app.phase = 'race'; app.session.pushStates(); }
    if (sim.phase === 'over' && app.phase === 'race') this.finish();
  }

  // ------------------------------------------------------------ events from the simulation
  private playerOf(s: Sim, carId: number): Player | undefined {
    const pid = s.cars[carId]?.pid;
    return pid ? this.app.session.players.get(pid) : undefined;
  }

  private count(text: string, go = false) {
    $('countdown').innerHTML = `<span class="${go ? 'go' : ''}">${text}</span>`;
  }

  events(s: Sim, events: SimEvent[]) {
    const { app } = this;
    const { hud, audio, session } = app;
    if (app.phase === 'results') return;
    for (const e of events) {
      switch (e.t) {
        case 'count': this.count(String(e.n)); audio.beep(false); break;
        case 'go':
          this.count('GO!', true); audio.beep(true);
          app.phase = 'race';
          session.pushStates();
          break;
        case 'hit': session.buzz(this.playerOf(s, e.car), 25); break;
        case 'crash': for (const id of [e.a, e.b]) session.buzz(this.playerOf(s, id), 60); break;
        case 'wall': if (e.force > 5) session.buzz(this.playerOf(s, e.car), 50); break;
        case 'barrier':
          // I hit someone else's blocker – make it clear why it suddenly stopped going
          if (e.force > 6 && s.cars[e.car].pid) {
            hud.message(e.car, 'BLOCKER', 'bad small', 0.9);
            session.buzz(this.playerOf(s, e.car), 45);
          }
          break;
        case 'anchor':
          // the rope brake: one of them is standing on the brakes, the other is losing speed by it
          if (s.cars[e.car].pid) {
            hud.message(e.car, 'DRAGGED BACK', 'bad small', 1.4);
            session.buzz(this.playerOf(s, e.car), 70);
          }
          if (s.cars[e.by].pid) hud.message(e.by, 'ANCHORED', 'gold small', 1.4);
          break;
        case 'launch':
          if ((e.kind === 'shield' || e.kind === 'block' || e.kind === 'cloak') && s.cars[e.car].pid) {
            hud.message(e.car, e.kind === 'shield' ? 'SHIELD' : e.kind === 'block' ? 'BLOCKER' : 'INVISIBLE', 'gold small', 1.1);
          }
          if (e.kind === 'c4' && s.cars[e.car].pid) {
            hud.message(e.car, 'C4 PLANTED · PRESS AGAIN', 'gold small', 2.2);
            app.session.buzz(app.session.players.get(s.cars[e.car].pid!), 40);
          }
          break;
        case 'nuke': {
          // every window gets the white-out, hardest for whoever was closest to it
          for (const c of s.cars) {
            if (!c.pid) continue;
            const k = 1 - Math.min(1, Math.hypot(c.x - e.x, c.z - e.z) / (e.r * 1.5));
            if (k > 0) hud.flash(c.id, 0.25 + k * 0.75);
          }
          if (s.cars[e.car].pid) {
            hud.message(e.car, 'FIRE IN THE HOLE', 'gold', 2.2);
            app.session.buzz(app.session.players.get(s.cars[e.car].pid!), 220);
          }
          break;
        }
        case 'pickup':
          if (s.cars[e.car].pid) {
            const label = { repair: '+ REPAIR', rocket: '+ ROCKETS', nitro: 'BOOST ×1.7' }[e.kind];
            hud.message(e.car, label, e.kind === 'nitro' ? 'gold small' : 'good small', 1.1);
          }
          break;
        case 'erupt':
          // the volcano woke up – a warning for every player and a buzz on the phone
          audio.boom(0.8, 3);
          for (const c of s.cars) {
            if (!c.pid) continue;
            hud.message(c.id, 'THE VOLCANO IS WAKING', 'bad', 2.6);
            session.buzz(this.playerOf(s, c.id), 220);
          }
          hud.feed('<span style="color:#ff8a3a">volcano</span><span class="x">▲</span>rocks are falling');
          break;
        case 'sunk':
          hud.message(e.car, e.lava ? 'BURNED IN THE LAVA' : 'DROWNED', 'bad', 2.2);
          break;
        case 'destroyed': {
          const victim = s.cars[e.car], killer = e.by >= 0 ? s.cars[e.by] : null;
          hud.message(e.car, 'WRECKED!', 'bad', 2.2);
          session.buzz(this.playerOf(s, e.car), 400);
          if (killer) {
            hud.message(killer.id, `YOU WRECKED ${victim.name}`, 'gold small', 2);
            hud.feed(`<span style="color:${hexCss(killer.tagColor)}">${esc(killer.name)}</span><span class="x">✖</span><span style="color:${hexCss(victim.tagColor)}">${esc(victim.name)}</span>`);
          } else {
            const what = victim.surf === 'water' ? 'the sea' : victim.surf === 'lava' ? 'the lava' : 'the terrain';
            hud.feed(`<span style="color:${hexCss(victim.tagColor)}">${esc(victim.name)}</span><span class="x">✖</span>${what}`);
          }
          break;
        }
        case 'lap':
          if (s.cars[e.car].pid) {
            audio.lap();
            const last = e.lap === s.laps;
            hud.message(e.car, last ? 'FINAL LAP!' : `LAP ${e.lap}/${s.laps}`, last ? 'gold' : '', 2);
          }
          break;
        case 'finish': {
          const c = s.cars[e.car];
          if (c.pid) { audio.finish(); hud.message(e.car, `FINISH · PLACE ${e.place}`, 'gold', 6); }
          hud.feed(`🏁 <span style="color:${hexCss(c.tagColor)}">${esc(c.name)}</span> – place ${e.place}`);
          break;
        }
      }
    }
  }
}
