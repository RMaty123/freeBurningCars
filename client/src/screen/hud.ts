/**
 * The HUD over the 3D image (plain HTML): position, lap, speed, health, nitro, weapon, messages and the minimap.
 * Every player has their own panel exactly above their slice of the screen.
 */
import { hexCss } from '../game/cars';
import type { Car, Sim } from '../game/sim';
import type { ViewRect } from '../render/gameView';
import { drawPickupIcon } from '../render/textures';

interface Panel {
  carId: number;
  el: HTMLElement;
  pos: HTMLElement; total: HTMLElement; lap: HTMLElement; speed: HTMLElement;
  hp: HTMLElement; nitro: HTMLElement; laser: HTMLElement; laserBar: HTMLElement; ammo: HTMLElement; icon: HTMLCanvasElement;
  /** the second FIRE 2 weapon – shown only on cars that have it */
  sec2: HTMLElement; ammo2: HTMLElement; icon2: HTMLCanvasElement; lastSec2: string;
  /** the 3rd and 4th FIRE 2 counters – only the keyboard cheat ever shows these */
  secX: { box: HTMLElement; ammo: HTMLElement; icon: HTMLCanvasElement; last: string; shown: number }[];
  msg: HTMLElement; warn: HTMLElement; dmg: HTMLElement; flash: HTMLElement; flashT: number;
  /** the player's own radar (open ground only – every window has one) */
  radar: HTMLCanvasElement | null; rctx: CanvasRenderingContext2D | null;
  msgT: number; lastSec: string; lastHp: number;
  /** the last written values – the DOM is only touched on change */
  shown: { pos: number; lap: number; speed: number; ammo: number; ammo2: number; hp: number; nitro: number };
}

// every secondary weapon has its own colour, so the HUD icons do not get mixed up
const SEC_COLORS: Record<string, string> = {
  rocket: '#ffc83c', mine: '#ff2a20', ball: '#f2f5fa', hook: '#49d0ff', repair: '#41d97a', nitro: '#49d0ff',
  shield: '#7cd2ff', block: '#c77bff', cloak: '#6fe3c4', c4: '#ff5a2b',
};

export class Hud {
  private root: HTMLElement;
  private panels: Panel[] = [];
  private mini: HTMLCanvasElement;
  private mctx: CanvasRenderingContext2D;
  private feedEl: HTMLElement;
  private miniBounds = { minX: 0, minZ: 0, scale: 1, ox: 0, oz: 0 };
  /** on a circuit there is one shared minimap, on open ground every player has a radar in their own window */
  private sharedMini = true;
  private frame = 0;

  constructor() {
    this.root = document.getElementById('hud')!;
    this.mini = document.getElementById('minimap') as HTMLCanvasElement;
    this.mctx = this.mini.getContext('2d')!;
    this.feedEl = document.getElementById('feed')!;
  }

  clear() {
    for (const p of this.panels) p.el.remove();
    this.panels = [];
    this.feedEl.innerHTML = '';
  }

  show(on: boolean) {
    this.root.style.display = on ? '' : 'none';
    this.mini.style.display = on && this.sharedMini ? '' : 'none';
    this.feedEl.style.display = on ? '' : 'none';
  }

  /** Creates the panels for the current screen split. */
  layout(rects: ViewRect[], sim: Sim) {
    this.clear();
    const humans = rects.filter((r) => r.carId >= 0);
    // free drive: a shared minimap makes no sense, every player gets their own radar in their window
    const open = !!sim.track.def.open;
    this.sharedMini = !open;
    this.mini.style.display = open ? 'none' : '';
    this.root.classList.toggle('radar', open);
    rects.forEach((r, idx) => {
      const el = document.createElement('div');
      // a class by slice position: the HUD moves aside around the minimap
      el.className = 'view' + (r.carId < 0 ? ' tv' : '') + (rects.length === 4 ? ' q' + idx : rects.length === 2 ? ' h' + idx : '');
      el.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;--u:${Math.min(r.h, r.w * 0.62) / 100}px`;
      if (r.carId < 0) {
        el.innerHTML = humans.length ? `<div class="tv-label">● LIVE</div>` : '';
        this.root.appendChild(el);
        this.panels.push({ carId: -1, el } as unknown as Panel);
        return;
      }
      const c = sim.cars[r.carId];
      el.style.setProperty('--pc', hexCss(c.tagColor));
      el.innerHTML = `
        <div class="v-pos"><b class="n">1</b><span class="of">/<span class="t">${sim.cars.length}</span></span></div>
        <div class="v-top"><div class="v-name"></div><div class="v-lap">${sim.track.def.open ? 'WRECKED <b>0</b>' : `LAP <b>1</b>/${sim.laps}`}</div></div>
        <div class="v-speed"><b>0</b><span>km/h</span></div>
        <div class="v-bars">
          <div class="bar hp"><i></i><em>HEALTH</em></div>
          <div class="bar nitro"><i></i><em>BOOST</em></div>
          <div class="bar laser hide"><i></i><em>LASER</em></div>
        </div>
        <div class="v-weapon"><canvas width="64" height="64"></canvas><b>×0</b></div>
        <div class="v-weapon two" hidden><canvas width="64" height="64"></canvas><b>×0</b></div>
        <div class="v-weapon three" hidden><canvas width="64" height="64"></canvas><b>×0</b></div>
        <div class="v-weapon four" hidden><canvas width="64" height="64"></canvas><b>×0</b></div>
        ${open ? '<canvas class="v-radar" width="200" height="200"></canvas>' : ''}
        <div class="v-msg"></div>
        <div class="v-warn">◀ WRONG WAY ▶</div>
        <div class="v-dmg"></div>
        <div class="v-flash"></div>`;
      this.root.appendChild(el);
      const q = (s: string) => el.querySelector(s) as HTMLElement;
      q('.v-name').textContent = c.name;
      const radar = (el.querySelector('.v-radar') as HTMLCanvasElement | null) ?? null;
      this.panels.push({
        carId: r.carId, el,
        pos: q('.v-pos .n'), total: q('.v-pos .t'), lap: q('.v-lap b'), speed: q('.v-speed b'),
        hp: q('.bar.hp i'), nitro: q('.bar.nitro i'), laser: q('.bar.laser i'), laserBar: q('.bar.laser'),
        ammo: q('.v-weapon b'), icon: q('.v-weapon canvas') as HTMLCanvasElement,
        sec2: q('.v-weapon.two'), ammo2: q('.v-weapon.two b'),
        icon2: q('.v-weapon.two canvas') as HTMLCanvasElement,
        secX: ['three', 'four'].map((cls) => ({
          box: q('.v-weapon.' + cls),
          ammo: q(`.v-weapon.${cls} b`),
          icon: q(`.v-weapon.${cls} canvas`) as HTMLCanvasElement,
          last: '', shown: -1,
        })),
        msg: q('.v-msg'), warn: q('.v-warn'), dmg: q('.v-dmg'), flash: q('.v-flash'), flashT: 0,
        radar, rctx: radar ? radar.getContext('2d') : null,
        lastSec2: '',
        shown: { pos: -1, lap: -1, speed: -1, ammo: -1, ammo2: -1, hp: -1, nitro: -1 },
        msgT: 0, lastSec: '', lastHp: c.hp,
      });
    });
    // minimap: in the corner for one player, in the middle on split screen
    this.mini.className = humans.length <= 1 ? 'corner' : humans.length === 2 ? 'mid-right' : 'center';
    const tr = sim.track;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < tr.n; i++) {
      minX = Math.min(minX, tr.x[i]); maxX = Math.max(maxX, tr.x[i]);
      minZ = Math.min(minZ, tr.z[i]); maxZ = Math.max(maxZ, tr.z[i]);
    }
    const S = this.mini.width, pad = 16;
    const scale = Math.min((S - pad * 2) / (maxX - minX), (S - pad * 2) / (maxZ - minZ));
    this.miniBounds = { minX, minZ, scale, ox: (S - (maxX - minX) * scale) / 2, oz: (S - (maxZ - minZ) * scale) / 2 };
  }

  /** A C4 went off in sight: white out this player's window, hardest for whoever was closest. */
  flash(carId: number, k: number) {
    const p = this.panels.find((x) => x.carId === carId);
    if (p) p.flashT = Math.max(p.flashT, Math.min(1, k));
  }

  message(carId: number, text: string, cls = '', dur = 1.8) {
    const p = this.panels.find((x) => x.carId === carId);
    if (!p || !p.msg) return;
    p.msg.textContent = text;
    p.msg.className = 'v-msg show ' + cls;
    p.msgT = dur;
  }

  feed(html: string) {
    const d = document.createElement('div');
    d.innerHTML = html;
    this.feedEl.appendChild(d);
    while (this.feedEl.children.length > 4) this.feedEl.firstChild!.remove();
    setTimeout(() => d.remove(), 4500);
  }

  update(sim: Sim, dt: number) {
    this.frame++;
    for (const p of this.panels) {
      if (p.carId < 0) continue;
      const c = sim.cars[p.carId];
      if (!c) continue;
      const sh = p.shown;
      if (c.rank !== sh.pos) { sh.pos = c.rank; p.pos.textContent = String(c.rank); }
      const lapVal = sim.track.def.open ? c.kills : Math.min(sim.laps, Math.max(1, c.lap + 1));
      if (lapVal !== sh.lap) { sh.lap = lapVal; p.lap.textContent = String(lapVal); }
      const kmh = Math.round(Math.abs(c.speed) * 3.6);
      if (kmh !== sh.speed) { sh.speed = kmh; p.speed.textContent = String(kmh); }
      // bars: two decimal places are enough, below that the eye cannot tell and it saves a style write
      const hk = Math.round(Math.max(0, c.hp / c.stats.hp) * 100) / 100;
      if (hk !== sh.hp) {
        sh.hp = hk;
        p.hp.style.transform = `scaleX(${hk})`;
        p.hp.className = hk < 0.3 ? 'low' : '';
      }
      const nk = Math.round(c.nitro * 100) / 100;
      if (nk !== sh.nitro) { sh.nitro = nk; p.nitro.style.transform = `scaleX(${nk})`; }
      p.nitro.className = c.nitroOn ? 'on' : '';
      // charging: for the laser while it charges and then the beam running out, for the EMP the progress to a full charge
      const charged = c.gun.kind !== 'bullet';
      p.laserBar.classList.toggle('hide', !charged);
      if (charged) {
        const full = c.gun.chargeMax ?? 1;
        const k = c.beam > 0 ? (c.beamT ? c.beam / c.beamT : 0) : c.charge / full;
        p.laser.style.transform = `scaleX(${k})`;
        p.laser.className = c.beam > 0 ? 'fire' : c.charge >= full ? 'full' : '';
      }
      // the C4 shows SET while the charge is lying out there, plus the spares still waiting in the bag
      const planted = c.sec.id === 'c4' && c.c4 >= 0;
      const show = planted ? -1 - c.secAmmo : c.secAmmo;
      if (show !== sh.ammo) {
        sh.ammo = show;
        p.ammo.textContent = planted ? (c.secAmmo > 0 ? 'SET ×' + c.secAmmo : 'SET') : '×' + c.secAmmo;
      }
      p.el.classList.toggle('armed', planted);
      if (p.lastSec !== c.sec.id) {
        p.lastSec = c.sec.id;
        const g = p.icon.getContext('2d')!;
        g.clearRect(0, 0, 64, 64);
        drawPickupIcon(g, c.sec.id, 32, 32, 22, SEC_COLORS[c.sec.id]);
      }
      // the second FIRE 2 slot (junk) – its own icon and counter below the first one
      p.sec2.hidden = !c.sec2;
      if (c.sec2) {
        const planted2 = c.sec2.id === 'c4' && c.c4 >= 0;
        const show2 = planted2 ? -1 - c.secAmmo2 : c.secAmmo2;
        if (show2 !== sh.ammo2) {
          sh.ammo2 = show2;
          p.ammo2.textContent = planted2 ? (c.secAmmo2 > 0 ? 'SET ×' + c.secAmmo2 : 'SET') : '×' + c.secAmmo2;
        }
        if (p.lastSec2 !== c.sec2.id) {
          p.lastSec2 = c.sec2.id;
          const g = p.icon2.getContext('2d')!;
          g.clearRect(0, 0, 64, 64);
          drawPickupIcon(g, c.sec2.id, 32, 32, 22, SEC_COLORS[c.sec2.id]);
        }
        p.sec2.classList.toggle('noammo', c.secAmmo2 === 0 && !planted2);
      }
      // the extra FIRE 2 slots (T and F, the cheat only): the same counter, just smaller and stacked above
      for (let k = 0; k < p.secX.length; k++) {
        const box = p.secX[k];
        const g = c.secX[k];
        box.box.hidden = !g;
        if (!g) continue;
        const ammo = c.secXAmmo[k] ?? 0;
        const set = g.id === 'c4' && c.c4 >= 0;
        const show = set ? -1 - ammo : ammo;
        if (show !== box.shown) {
          box.shown = show;
          box.ammo.textContent = set ? (ammo > 0 ? 'SET ×' + ammo : 'SET') : '×' + ammo;
        }
        if (box.last !== g.id) {
          box.last = g.id;
          const ctx = box.icon.getContext('2d')!;
          ctx.clearRect(0, 0, 64, 64);
          drawPickupIcon(ctx, g.id, 32, 32, 22, SEC_COLORS[g.id]);
        }
        box.box.classList.toggle('noammo', ammo === 0 && !set);
      }
      // with three or four counters on top of each other they are drawn smaller, so the window stays readable
      p.el.classList.toggle('manysec', c.secX.length > 0);
      p.el.classList.toggle('noammo', c.secAmmo === 0 && !planted);
      p.warn.classList.toggle('on', c.wrongWay > 1);
      // a red flash on damage
      if (c.hp < p.lastHp - 0.5) { p.dmg.style.transition = 'none'; p.dmg.style.opacity = String(Math.min(0.85, 0.25 + (p.lastHp - c.hp) * 0.03)); }
      else if (p.dmg.style.opacity !== '0') { p.dmg.style.transition = 'opacity .5s'; p.dmg.style.opacity = '0'; }
      p.lastHp = c.hp;
      // the white-out of a C4 going off nearby
      if (p.flashT > 0) {
        p.flashT = Math.max(0, p.flashT - dt * 1.9);
        p.flash.style.opacity = String(p.flashT ** 1.6);
      }
      p.el.classList.toggle('dead', c.dead);
      if (p.msgT > 0) { p.msgT -= dt; if (p.msgT <= 0) p.msg.className = 'v-msg'; }
    }
    if (this.frame % 2 === 0) this.drawMini(sim);
  }

  private drawMini(sim: Sim) {
    if (sim.track.def.open) {
      // every window has its own radar with its own car in the middle
      for (const p of this.panels) if (p.carId >= 0 && p.rctx) this.drawRadar(p, sim);
      return;
    }
    const g = this.mctx, tr = sim.track, b = this.miniBounds, S = this.mini.width;
    const X = (x: number) => b.ox + (x - b.minX) * b.scale, Z = (z: number) => b.oz + (z - b.minZ) * b.scale;
    g.clearRect(0, 0, S, S);
    g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i < tr.n; i += 2) { if (i === 0) g.moveTo(X(tr.x[i]), Z(tr.z[i])); else g.lineTo(X(tr.x[i]), Z(tr.z[i])); }
    g.closePath();
    g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 12; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 5; g.stroke();
    // the finish line
    g.fillStyle = '#fff';
    g.fillRect(X(tr.x[0]) - 4, Z(tr.z[0]) - 4, 8, 8);
    const order = [...sim.cars].sort((a, c) => Number(a.human) - Number(c.human));
    for (const c of order) this.dot(g, c, X(c.x), Z(c.z));
  }

  /**
   * Free drive: instead of the track outline, a radar around the player (their heading is always up).
   * Cars beyond range stick to the rim, so you can see where they will come from.
   */
  private drawRadar(p: Panel, sim: Sim) {
    const g = p.rctx!, S = p.radar!.width, R = S / 2;
    const me = sim.cars[p.carId];
    g.clearRect(0, 0, S, S);
    if (!me) return;
    const rim = R - 9, range = 420, k = rim / range; // the radar's reach in metres
    g.save();
    g.translate(R, R);
    g.lineJoin = 'round';
    // the range ring + the crosshair
    g.beginPath(); g.arc(0, 0, rim, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 11; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 4; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 2;
    g.beginPath(); g.arc(0, 0, rim / 2, 0, Math.PI * 2); g.stroke();
    g.beginPath();
    g.moveTo(-rim, 0); g.lineTo(rim, 0); g.moveTo(0, -rim); g.lineTo(0, rim);
    g.stroke();
    // The other cars. The map rotates by (h + π) so that the heading points up – which is why both
    // components carry a minus sign; with a plain (dx·cos − dz·sin) the radar would be mirrored.
    const ch = Math.cos(me.h), sh = Math.sin(me.h);
    for (const c of sim.cars) {
      if (c === me || c.dead) continue;
      const dx = c.x - me.x, dz = c.z - me.z;
      let px = -(dx * ch - dz * sh) * k, py = -(dx * sh + dz * ch) * k;
      const d = Math.hypot(px, py);
      const out = d > rim - 6;
      if (out && d > 0) { px = (px / d) * (rim - 6); py = (py / d) * (rim - 6); }
      g.globalAlpha = out ? 0.55 : 1;
      this.dot(g, c, px, py);
    }
    g.globalAlpha = 1;
    // me in the middle
    g.beginPath();
    g.moveTo(0, -14); g.lineTo(10, 10); g.lineTo(0, 4.5); g.lineTo(-10, 10);
    g.closePath();
    g.fillStyle = hexCss(me.tagColor); g.fill();
    g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke();
    g.restore();
  }

  private dot(g: CanvasRenderingContext2D, c: Car, x: number, y: number) {
    // an invisible car is off the minimap too – otherwise the dot would say exactly where it is
    if (c.dead || c.cloak > 0) return;
    g.beginPath();
    g.arc(x, y, c.human ? 8 : 5.5, 0, Math.PI * 2);
    g.fillStyle = hexCss(c.tagColor);
    g.fill();
    g.lineWidth = c.human ? 3 : 1.5;
    g.strokeStyle = c.human ? '#fff' : 'rgba(0,0,0,0.7)';
    g.stroke();
  }
}
