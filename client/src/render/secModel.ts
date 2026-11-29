/**
 * Procedurální modely sekundárních zbraní (FIRE 2) – raketa a mina.
 * Stejný přístup jako u aut a kulometů: žádné soubory, jen válce a krabice.
 *
 * `mineParts()` a `ballParts()` staví minu a míček v herním měřítku – používá je i závod
 * (gameView je kreslí instancovaně). `buildSec()` z toho udělá model do nabídky:
 * položka stojí na nízkém podstavci a míří do +Z.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SecStats } from '../game/secondary';

export interface SecVisual {
  root: THREE.Group;
  materials: THREE.Material[];
}

/** Díly roztříděné podle materiálu – minu z nich poskládá nabídka i závod. */
export interface SecParts {
  metal: THREE.BufferGeometry[];
  dark: THREE.BufferGeometry[];
  stripe: THREE.BufferGeometry[];
  glow: THREE.BufferGeometry[];
}

const prep = (g: THREE.BufferGeometry) => { g.deleteAttribute('uv'); return g; };

function cyl(r: number, len: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'y', seg = 12, r2 = r): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r2, len, seg, 1);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  else if (axis === 'x') g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return prep(g);
}

function box(w: number, h: number, d: number, x = 0, y = 0, z = 0, rz = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return prep(g);
}

/** Kus oblouku (torus) – používá se na ohebnou hadici vysypávače. */
function arc(r: number, tube: number, len: number, rotZ: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(r, tube, 6, Math.max(4, Math.round(len * 14)), len);
  g.rotateZ(rotZ);
  g.translate(x, y, z);
  return prep(g);
}

/** Šestiúhelníkový talíř (plochý válec o šesti stěnách) – základ miny. */
const hex = (r: number, h: number, y: number, r2 = r) => cyl(r, h, 0, y, 0, 'y', 6, r2);

/** Barvy dílů v nabídce (raketa, vysypávač míčků) – světlý kov, tmavé doplňky, červený pruh. */
const PART_COLORS = { metal: 0xd9dde5, dark: 0x16181d, stripe: 0xc0392b };

/** Mina je černá se šedým víkem a červeným světýlkem – nic oranžového. */
export const MINE_COLORS = { metal: 0x515760, dark: 0x0e1013, stripe: 0x191c22, glow: 0xff1410 };

/**
 * Raketa je vojensky olivová se žlutými výstražnými kroužky a černou špičkou.
 * Každá sekundární zbraň má vlastní barvu (raketa žlutá, mina červená, míčky bílé),
 * aby se v HUD i na trati poznaly od sebe na první pohled.
 */
export const ROCKET_COLORS = { metal: 0x6d7047, dark: 0x15171a, stripe: 0xf2c230 };

/** Štít: šedý projektor se světle modrým polem – modrá je ve hře barva ochrany. */
export const SHIELD_COLORS = { metal: 0xaeb7c2, dark: 0x14171c, stripe: 0x2f7fa8 };

/** Zábrana: tmavý sloupek s fialovým polem – fialová se nepotká s ničím jiným. */
export const BLOCK_COLORS = { metal: 0x8e93a2, dark: 0x15131c, stripe: 0x7b3fb8 };

/** Hák je ocelový s modrým naviják­em – modrá ho odliší od žluté rakety a červené miny. */
export const HOOK_COLORS = { metal: 0x9aa6b4, dark: 0x15181c, stripe: 0x2f7fa8 };

/** Bedna s nářadím: šedý plech, zelené víko – zelená patří ve hře opravě. */
export const REPAIR_COLORS = { metal: 0xb9c0c8, dark: 0x1a1d22, stripe: 0x2f9f58 };

/** Kanystr s nitrem: modrá tlaková láhev s bílým pruhem. */
export const NITRO_COLORS = { metal: 0x2f86c8, dark: 0x14181d, stripe: 0xe8eef5 };

/**
 * Hlavice háku v herním měřítku: kužel se třemi drápy dozadu. Míří do +Z.
 * Používá ji nabídka i závod (gameView ji kreslí instancovaně), ať je to pořád týž kus železa.
 */
export function hookHeadParts(): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [
    prep(new THREE.ConeGeometry(0.1, 0.34, 7).rotateX(Math.PI / 2).translate(0, 0, 0.1)),
    prep(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 7).rotateX(Math.PI / 2).translate(0, 0, -0.12)),
  ];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    out.push(prep(new THREE.BoxGeometry(0.035, 0.035, 0.26).rotateX(-0.5).translate(0, 0.1, -0.16).rotateZ(a)));
  }
  return out;
}

/** Poloměr miny (m) – podle něj se staví model i kreslí stín. */
export const MINE_R = 0.6;

/** Míček: poloměr (musí sedět s BALL_R v sim.ts, podle něj se počítá kutálení) a barvy. */
export const BALL_R = 0.17;
export const BALL_COLORS = { shell: 0xf4f6fa, band: 0xe01f16 };

/**
 * Míček: červeno-bílá koule – červená čepička nahoře i dole a široký pruh kolem rovníku,
 * takže je červené a bílé zhruba půl na půl a pozná se z každé strany.
 * Vrací se zvlášť skořápka a červené díly, ať se v závodě kreslí dvěma instancovanými sítěmi.
 */
export function ballParts(): { shell: THREE.BufferGeometry[]; band: THREE.BufferGeometry[] } {
  // červený díl = výseč koule o kousek větší, ať neprobleskuje bílá skořápka zpod ní
  const band = (from: number, to: number) =>
    prep(new THREE.SphereGeometry(BALL_R * 1.015, 14, 5, 0, Math.PI * 2, from, to - from));
  return {
    shell: [prep(new THREE.SphereGeometry(BALL_R, 14, 10))],
    band: [band(0, 0.72), band(1.28, 1.86), band(2.56, Math.PI)],
  };
}

/**
 * Mina v herním měřítku: černá podstava s černým pruhem, šedé šestiúhelníkové víko
 * a uprostřed vyvýšený terčík s červeným světýlkem. Střed je v ose, spodek v y = 0.
 */
export function mineParts(): SecParts {
  const p: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const R = MINE_R;
  p.dark.push(hex(R * 0.97, 0.07, 0.035));                       // podstava
  p.stripe.push(hex(R, 0.06, 0.095));                            // černý pruh po obvodu
  p.metal.push(hex(R * 0.96, 0.13, 0.19, R * 0.86));             // šedé víko (nahoře se zužuje)
  p.dark.push(hex(R * 0.55, 0.03, 0.262));                       // osazení pod terčíkem
  p.metal.push(hex(R * 0.46, 0.09, 0.31, R * 0.4));              // terčík
  p.dark.push(cyl(R * 0.32, 0.035, 0, 0.357, 0, 'y', 14));       // rámeček čočky
  p.glow.push(cyl(R * 0.25, 0.05, 0, 0.368, 0, 'y', 14));        // svítící čočka
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    p.metal.push(cyl(R * 0.07, 0.04, Math.cos(a) * R * 0.72, 0.265, Math.sin(a) * R * 0.72, 'y', 6)); // šrouby v rozích
  }
  return p;
}

/** Slije díly jednoho materiálu do jedné geometrie (nebo null, když žádné nejsou). */
export function mergeParts(list: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  return list.length ? mergeGeometries(list, false) : null;
}

/** Raketa do nabídky: olivový trup, černá špička, žluté kroužky a křidélka, leží v kolébce. */
function rocketParts(): SecParts {
  const p: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const y = 0.46, L = 1.0, r = 0.13, z0 = -0.06;
  const zN = z0 + L / 2, zR = z0 - L / 2;                         // nos a záď trupu
  p.metal.push(cyl(r, L, 0, y, z0, 'z', 14));                     // trup
  p.dark.push(cyl(0.012, 0.36, 0, y, zN + 0.18, 'z', 14, r));     // černá špička
  p.stripe.push(cyl(r * 1.04, 0.09, 0, y, zN - 0.12, 'z', 14));   // žluté výstražné kroužky
  p.stripe.push(cyl(r * 1.04, 0.09, 0, y, zR + 0.26, 'z', 14));
  p.dark.push(cyl(r * 0.94, 0.11, 0, y, zR - 0.03, 'z', 14));     // tryska
  p.glow.push(cyl(r * 0.62, 0.05, 0, y, zR - 0.1, 'z', 12));      // žhavé ústí
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const g = new THREE.BoxGeometry(0.035, 0.26, 0.32);
    g.translate(0, 0.15, 0);
    g.rotateZ(a);
    g.translate(0, y, zR + 0.18);
    p.dark.push(prep(g));                                         // křidélka
  }
  // kolébka pod raketou
  for (const z of [zR + 0.3, zN - 0.16]) {
    p.dark.push(box(0.42, 0.06, 0.14, 0, 0.07, z));
    for (const sx of [-1, 1]) p.metal.push(box(0.06, 0.38, 0.12, sx * 0.16, 0.26, z, sx * 0.3));
  }
  return p;
}

/**
 * Vysypávač míčků do nabídky: zásobník s žebrovanou hadicí dolů a tři míčky kolem.
 * Tvar vychází z vysypávače v Burnin' Rubber – hranatá bedna, hadice a výstražný pruh.
 */
function ballPreviewParts(): SecParts {
  const out: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const top = 0.3;                        // výška tácku nad podlahou
  out.metal.push(cyl(0.32, 0.05, 0, 0.025, 0, 'y', 6));
  out.dark.push(cyl(0.11, top - 0.05, 0, (top - 0.05) / 2 + 0.05, 0, 'y', 10));
  out.dark.push(cyl(0.72, 0.05, 0, top - 0.025, 0, 'y', 6));
  out.metal.push(cyl(0.74, 0.03, 0, top, 0, 'y', 6));

  // zásobník: hranatá bedna s rámem navrchu a výstražným pruhem vepředu
  const bw = 0.5, bh = 0.6, bd = 0.5;
  const bx = -0.42, by = top + bh / 2, bz = -0.04;
  const right = bx + bw / 2;
  out.metal.push(box(bw, bh, bd, bx, by, bz));
  out.dark.push(box(bw + 0.03, 0.08, bd + 0.03, bx, by + bh / 2 - 0.02, bz));
  for (const sx of [-1, 1]) out.metal.push(box(0.06, 0.22, bd - 0.04, bx + sx * (bw / 2 - 0.04), by + bh / 2 + 0.1, bz));
  out.metal.push(box(bw - 0.04, 0.06, 0.09, bx, by + bh / 2 + 0.19, bz - 0.2));
  out.dark.push(box(0.3, 0.1, 0.03, bx, by + 0.12, bz + bd / 2));    // mřížka
  out.stripe.push(box(bw - 0.06, 0.09, 0.03, bx, by - 0.16, bz + bd / 2)); // výstražný pruh

  // ohebná hadice: čtvrtoblouk z boku bedny dolů na tácek, se žebry
  const r = 0.34, hy = top + 0.42 - r, hz = bz + 0.14;
  out.metal.push(arc(r, 0.08, Math.PI / 2, 0, right, hy, hz));
  for (let i = 1; i < 6; i++) out.dark.push(arc(r, 0.092, 0.11, (i / 6) * (Math.PI / 2), right, hy, hz));
  out.metal.push(box(0.16, 0.2, 0.22, right + r + 0.02, hy - 0.02, hz));   // ústí
  out.dark.push(box(0.17, 0.08, 0.23, right + r + 0.02, hy - 0.11, hz));

  // tři míčky, jako by zrovna vypadly z hadice
  const bp = ballParts();
  const put = (x: number, y: number, z: number, sc: number) => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.7, 0.4, 0)),
      new THREE.Vector3(sc, sc, sc),
    );
    for (const g of bp.shell) out.metal.push(g.clone().applyMatrix4(m));
    for (const g of bp.band) out.stripe.push(g.clone().applyMatrix4(m));
  };
  put(0.52, top + 0.24, 0.3, 0.88);
  put(0.8, top + 0.16, -0.08, 0.66);
  put(0.34, top + 0.14, -0.4, 0.58);
  return out;
}

/** Vrhač háku do nabídky: naviják s cívkami, vodicí trubka a hlavice, co z ní kouká. */
function hookPreviewParts(): SecParts {
  const out: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const top = 0.3;
  out.metal.push(cyl(0.32, 0.05, 0, 0.025, 0, 'y', 6));
  out.dark.push(cyl(0.11, top - 0.05, 0, (top - 0.05) / 2 + 0.05, 0, 'y', 10));
  out.dark.push(cyl(0.72, 0.05, 0, top - 0.025, 0, 'y', 6));
  out.metal.push(cyl(0.74, 0.03, 0, top, 0, 'y', 6));

  // naviják: tělo s cívkami po stranách a navinutým lanem
  const y = top + 0.26, z0 = -0.2;
  out.metal.push(box(0.4, 0.34, 0.46, 0, y, z0));
  out.dark.push(box(0.42, 0.06, 0.48, 0, y + 0.18, z0));
  for (const sx of [-1, 1]) {
    out.stripe.push(cyl(0.17, 0.07, sx * 0.21, y, z0, 'x', 14));     // modrá cívka
    out.dark.push(cyl(0.11, 0.09, sx * 0.25, y, z0, 'x', 12));       // navinuté lano
  }
  out.dark.push(box(0.26, 0.1, 0.12, 0, y - 0.2, z0 - 0.02));        // patka

  // vodicí trubka dopředu a hlavice háku, co z ní kouká
  out.metal.push(cyl(0.085, 0.5, 0, y + 0.03, z0 + 0.48, 'z', 12));
  out.stripe.push(cyl(0.095, 0.07, 0, y + 0.03, z0 + 0.68, 'z', 12));
  const head = new THREE.Matrix4().compose(
    new THREE.Vector3(0, y + 0.03, z0 + 0.86),
    new THREE.Quaternion(),
    new THREE.Vector3(1.25, 1.25, 1.25),
  );
  for (const gm of hookHeadParts()) out.metal.push(gm.clone().applyMatrix4(head));
  // kus lana, který visí z trubky dolů
  for (let i = 0; i < 4; i++) {
    out.dark.push(cyl(0.022, 0.12, 0.02 * i, y - 0.04 - i * 0.055, z0 + 0.62 + i * 0.03, 'y', 6));
  }
  return out;
}

/** Postaví model sekundární zbraně do nabídky. Střed modelu je na podlaze, zbraň míří do +Z. */
export function buildSec(sec: SecStats): SecVisual {
  const p = sec.id === 'mine' ? minePreviewParts()
    : sec.id === 'ball' ? ballPreviewParts()
    : sec.id === 'hook' ? hookPreviewParts()
    : sec.id === 'repair' ? repairPreviewParts()
    : sec.id === 'nitro' ? nitroPreviewParts()
    : sec.id === 'shield' ? shieldPreviewParts()
    : sec.id === 'block' ? blockPreviewParts()
    : rocketParts();
  // mina a raketa mají vlastní paletu, vysypávač míčků jede na společné
  const pal = sec.id === 'mine' ? MINE_COLORS
    : sec.id === 'rocket' ? ROCKET_COLORS
    : sec.id === 'hook' ? HOOK_COLORS
    : sec.id === 'repair' ? REPAIR_COLORS
    : sec.id === 'nitro' ? NITRO_COLORS
    : sec.id === 'shield' ? SHIELD_COLORS
    : sec.id === 'block' ? BLOCK_COLORS
    : PART_COLORS;
  const metal = new THREE.MeshStandardMaterial({ color: pal.metal, metalness: 0.85, roughness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: pal.dark, metalness: 0.5, roughness: 0.6 });
  const stripe = new THREE.MeshStandardMaterial({ color: pal.stripe, metalness: 0.3, roughness: 0.5 });
  const glow = new THREE.MeshBasicMaterial({ color: sec.color, toneMapped: false });

  const root = new THREE.Group();
  const materials: THREE.Material[] = [metal, dark, stripe, glow];
  for (const [parts, mat] of [[p.metal, metal], [p.dark, dark], [p.stripe, stripe], [p.glow, glow]] as const) {
    const geo = mergeParts(parts as THREE.BufferGeometry[]);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = mat !== glow;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  return { root, materials };
}

/** Mina do nabídky: dva kusy vedle sebe (jeden ležící, jeden opřený) na nízkém podstavci. */
function minePreviewParts(): SecParts {
  const out: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const put = (p: SecParts, m: THREE.Matrix4) => {
    for (const k of ['metal', 'dark', 'stripe', 'glow'] as const) {
      for (const g of p[k]) out[k].push(g.clone().applyMatrix4(m));
    }
  };
  const S = 0.85, top = 0.33; // výška podstavce – zbraň má v nabídce vyjít do stejné výšky jako kulomety
  // ležící mina vpravo
  put(mineParts(), new THREE.Matrix4().compose(
    new THREE.Vector3(0.26, top, 0.12), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.5, 0)), new THREE.Vector3(S, S, S),
  ));
  // druhá opřená dozadu, ať je vidět i profil
  put(mineParts(), new THREE.Matrix4().compose(
    new THREE.Vector3(-0.38, top + 0.2, -0.2), new THREE.Quaternion().setFromEuler(new THREE.Euler(1.12, -0.25, -0.08)), new THREE.Vector3(S, S, S),
  ));
  pedestal(out, top);
  return out;
}

/** Podstavec, na kterém v nabídce stojí všechny kusy – aby vyšly do stejné výšky. */
function pedestal(out: SecParts, top: number) {
  out.metal.push(cyl(0.3, 0.05, 0, 0.025, 0, 'y', 6));
  out.dark.push(cyl(0.1, top - 0.05, 0, (top - 0.05) / 2 + 0.05, 0, 'y', 10));
  out.dark.push(cyl(0.66, 0.05, 0, top - 0.025, 0, 'y', 6));
  out.metal.push(cyl(0.68, 0.03, 0, top, 0, 'y', 6));
}

/** OPRAVA: plechová bedna s nářadím, zeleným víkem, křížem na víku a klíčem navrchu. */
function repairPreviewParts(): SecParts {
  const out: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const top = 0.33;
  const lid = top + 0.52;
  // tělo bedny a víko
  out.metal.push(box(1.06, 0.46, 0.66, 0, top + 0.25, 0));
  out.stripe.push(box(1.1, 0.14, 0.7, 0, lid - 0.05, 0));
  out.dark.push(box(1.12, 0.05, 0.12, 0, top + 0.47, 0));
  // přezky na čele
  for (const sx of [-1, 1]) out.dark.push(box(0.12, 0.16, 0.05, sx * 0.3, top + 0.42, 0.34));
  // držadlo nad víkem
  for (const sx of [-1, 1]) out.dark.push(box(0.07, 0.14, 0.07, sx * 0.19, lid + 0.07, -0.16));
  out.dark.push(box(0.45, 0.06, 0.06, 0, lid + 0.13, -0.16));
  // svítící kříž na víku – vidět ho ze všech stran
  out.glow.push(box(0.34, 0.04, 0.1, 0, lid + 0.03, 0.12));
  out.glow.push(box(0.1, 0.04, 0.34, 0, lid + 0.03, 0.12));
  // nohy, ať bedna nesedí přímo na tácku
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.dark.push(box(0.12, 0.05, 0.12, sx * 0.42, top + 0.025, sz * 0.24));
  // montážní klíč položený přes víko
  const wr = new THREE.Matrix4().compose(
    new THREE.Vector3(0.1, lid + 0.07, 0.3),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0.42)),
    new THREE.Vector3(1, 1, 1),
  );
  out.metal.push(prep(box(0.08, 0.6, 0.06)).applyMatrix4(wr));
  out.metal.push(prep(box(0.22, 0.15, 0.06, 0, 0.32, 0)).applyMatrix4(wr));
  out.dark.push(prep(box(0.1, 0.08, 0.07, 0, 0.35, 0)).applyMatrix4(wr));
  pedestal(out, top);
  return out;
}

/** NITRO: tlaková láhev s ventilem a druhá opřená za ní. */
function nitroPreviewParts(): SecParts {
  const out: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const top = 0.33;
  const bottle = (m: THREE.Matrix4) => {
    out.metal.push(prep(cyl(0.2, 0.72, 0, 0.36, 0)).applyMatrix4(m));
    out.metal.push(prep(cyl(0.2, 0.12, 0, 0.78, 0, 'y', 12, 0.11)).applyMatrix4(m));
    out.dark.push(prep(cyl(0.07, 0.12, 0, 0.9, 0)).applyMatrix4(m));
    out.dark.push(prep(cyl(0.13, 0.04, 0, 0.97, 0, 'y', 8)).applyMatrix4(m));
    out.stripe.push(prep(cyl(0.205, 0.1, 0, 0.5, 0)).applyMatrix4(m));
    out.stripe.push(prep(cyl(0.205, 0.1, 0, 0.26, 0)).applyMatrix4(m));
    out.glow.push(prep(box(0.16, 0.16, 0.03, 0, 0.38, 0.2)).applyMatrix4(m));
  };
  const I = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  bottle(new THREE.Matrix4().compose(new THREE.Vector3(0.22, top, 0.1), I, one));
  bottle(new THREE.Matrix4().compose(
    new THREE.Vector3(-0.34, top + 0.08, -0.18),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0.22, 0.4, 0.3)), new THREE.Vector3(0.88, 0.88, 0.88),
  ));
  // hadice přes podstavec
  out.dark.push(cyl(0.045, 0.5, 0.0, top + 0.05, 0.3, 'x', 8));
  pedestal(out, top);
  return out;
}

/**
 * Štít do nabídky: projektor s kopulí silového pole nad ním.
 * Kopule je z `glow`, takže svítí barvou zbraně – stejně jako pole v závodě.
 */
function shieldPreviewParts(): SecParts {
  const out: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const top = 0.33;
  // projektor: podstava, prstenec a tři vysílače po obvodu
  out.metal.push(cyl(0.33, 0.12, 0, top + 0.06, 0, 'y', 10));
  out.dark.push(cyl(0.36, 0.05, 0, top + 0.14, 0, 'y', 10));
  out.stripe.push(cyl(0.2, 0.1, 0, top + 0.2, 0, 'y', 10));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    out.dark.push(cyl(0.05, 0.22, Math.cos(a) * 0.26, top + 0.24, Math.sin(a) * 0.26, 'y', 6));
    out.glow.push(cyl(0.065, 0.05, Math.cos(a) * 0.26, top + 0.37, Math.sin(a) * 0.36 * 0.72, 'y', 6));
  }
  // kopule pole – půlkoule posazená na projektoru
  const dome = new THREE.SphereGeometry(0.44, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.deleteAttribute('uv');
  dome.translate(0, top + 0.26, 0);
  out.glow.push(dome);
  pedestal(out, top);
  return out;
}

/** Zábrana do nabídky: dva sloupky a mezi nimi svítící mříž. */
function blockPreviewParts(): SecParts {
  const out: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const top = 0.33;
  for (const sx of [-1, 1]) {
    const x = sx * 0.44;
    out.dark.push(box(0.16, 0.86, 0.16, x, top + 0.43, 0));
    out.metal.push(box(0.26, 0.08, 0.26, x, top + 0.04, 0));
    out.metal.push(box(0.22, 0.1, 0.22, x, top + 0.88, 0));
    out.stripe.push(box(0.17, 0.08, 0.17, x, top + 0.6, 0));
    // vysílač míří dovnitř, do pole
    out.glow.push(box(0.05, 0.5, 0.05, x - sx * 0.09, top + 0.45, 0));
  }
  // samotné pole: vodorovné pruhy mezi sloupky (mříž, ne plný panel – ať je vidět skrz)
  for (let k = 0; k < 5; k++) out.glow.push(box(0.78, 0.05, 0.035, 0, top + 0.25 + k * 0.1, 0));
  pedestal(out, top);
  return out;
}

export function disposeSec(v: SecVisual) {
  v.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  for (const m of v.materials) m.dispose();
}
