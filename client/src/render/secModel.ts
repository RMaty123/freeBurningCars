/**
 * Procedural models of the secondary weapons (FIRE 2) – the rocket and the mine.
 * The same approach as for the cars and the guns: no files, just cylinders and boxes.
 *
 * `mineParts()` and `ballParts()` build the mine and the ball at game scale – the race uses them too
 * (gameView draws them instanced). `buildSec()` turns them into a menu model:
 * the item stands on a low pedestal and points along +Z.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SecStats } from '../game/secondary';

export interface SecVisual {
  root: THREE.Group;
  materials: THREE.Material[];
}

/** Parts sorted by material – the menu and the race both assemble the mine from them. */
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

/** A piece of an arc (a torus) – used for the flexible hose of the ball dispenser. */
function arc(r: number, tube: number, len: number, rotZ: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(r, tube, 6, Math.max(4, Math.round(len * 14)), len);
  g.rotateZ(rotZ);
  g.translate(x, y, z);
  return prep(g);
}

/** A hexagonal plate (a flat six-sided cylinder) – the base of a mine. */
const hex = (r: number, h: number, y: number, r2 = r) => cyl(r, h, 0, y, 0, 'y', 6, r2);

/** Part colours in the menu (rocket, ball dispenser) – light metal, dark trim, a red stripe. */
const PART_COLORS = { metal: 0xd9dde5, dark: 0x16181d, stripe: 0xc0392b };

/** The mine is black with a grey lid and a red light – nothing orange. */
export const MINE_COLORS = { metal: 0x515760, dark: 0x0e1013, stripe: 0x191c22, glow: 0xff1410 };

/**
 * The rocket is military olive with yellow warning rings and a black tip.
 * Every secondary weapon has its own colour (the rocket yellow, the mine red, the balls white),
 * so that they can be told apart at a glance in the HUD and on the track.
 */
export const ROCKET_COLORS = { metal: 0x6d7047, dark: 0x15171a, stripe: 0xf2c230 };

/** The shield: a grey projector with a light blue field – blue is the colour of protection in this game. */
export const SHIELD_COLORS = { metal: 0xaeb7c2, dark: 0x14171c, stripe: 0x2f7fa8 };

/** The blocker: a dark post with a purple field – purple does not clash with anything else. */
export const BLOCK_COLORS = { metal: 0x8e93a2, dark: 0x15131c, stripe: 0x7b3fb8 };

/** Invisibility: pale metal and a mint field, so it is not mistaken for the blue shield. */
export const CLOAK_COLORS = { metal: 0x9fb0ac, dark: 0x13191a, stripe: 0x2f9a85 };

/** The hook is steel with a blue winch – the blue sets it apart from the yellow rocket and the red mine. */
export const HOOK_COLORS = { metal: 0x9aa6b4, dark: 0x15181c, stripe: 0x2f7fa8 };

/** The tool box: grey sheet metal, a green lid – green belongs to repair in this game. */
export const REPAIR_COLORS = { metal: 0xb9c0c8, dark: 0x1a1d22, stripe: 0x2f9f58 };

/** The nitro can: a blue pressure bottle with a white stripe. */
export const NITRO_COLORS = { metal: 0x2f86c8, dark: 0x14181d, stripe: 0xe8eef5 };

/**
 * The hook head at game scale: a cone with three claws pointing back. It points along +Z.
 * The menu and the race both use it (gameView draws it instanced), so it is always the same piece of iron.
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

/** Mine radius (m) – the model and the shadow are built from it. */
export const MINE_R = 0.6;

/** The C4: half the length of the brick, and its colours – dirty putty, black tape, a red light. */
export const C4_R = 0.5;
export const C4_COLORS = { metal: 0x8d939c, dark: 0x101216, stripe: 0xcdb682, glow: 0xff3a12 };

/**
 * The C4 at game scale: two bricks of putty taped together, a detonator box on top with a stub
 * antenna and a light. The centre is on the axis, the bottom at y = 0 – the same as the mine.
 */
export function c4Parts(): SecParts {
  const p: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  p.stripe.push(box(0.9, 0.17, 0.48, 0, 0.085, 0));              // the lower brick
  p.stripe.push(box(0.84, 0.15, 0.44, 0, 0.245, 0));             // and the one taped on top of it
  p.dark.push(box(0.14, 0.37, 0.5, -0.24, 0.17, 0));             // the tape holding them together
  p.dark.push(box(0.14, 0.37, 0.5, 0.24, 0.17, 0));
  p.metal.push(box(0.32, 0.17, 0.28, 0.05, 0.4, 0));             // the detonator box
  p.dark.push(box(0.34, 0.04, 0.3, 0.05, 0.49, 0));              // its lid
  p.dark.push(cyl(0.014, 0.44, 0.19, 0.69, 0.08, 'y', 6));       // the antenna
  p.metal.push(cyl(0.022, 0.05, 0.19, 0.49, 0.08, 'y', 6));      // its base
  p.glow.push(cyl(0.05, 0.04, -0.07, 0.51, -0.04, 'y', 10));     // the light that says it is live
  // the wires from the detonator down into the putty
  p.dark.push(cyl(0.012, 0.16, -0.07, 0.4, 0.1, 'y', 5));
  p.dark.push(cyl(0.012, 0.16, 0.0, 0.4, -0.1, 'y', 5));
  return p;
}

/** The ball: the radius (it has to match BALL_R in sim.ts, the rolling is computed from it) and the colours. */
export const BALL_R = 0.17;
export const BALL_COLORS = { shell: 0xf4f6fa, band: 0xe01f16 };

/**
 * The ball: a red-and-white sphere – a red cap on top and bottom and a wide band around the equator,
 * so it is roughly half red and half white and can be recognised from any side.
 * The shell and the red parts are returned separately, so the race draws them with two instanced meshes.
 */
export function ballParts(): { shell: THREE.BufferGeometry[]; band: THREE.BufferGeometry[] } {
  // the red part = a slightly larger sphere segment, so the white shell does not show through from underneath
  const band = (from: number, to: number) =>
    prep(new THREE.SphereGeometry(BALL_R * 1.015, 14, 5, 0, Math.PI * 2, from, to - from));
  return {
    shell: [prep(new THREE.SphereGeometry(BALL_R, 14, 10))],
    band: [band(0, 0.72), band(1.28, 1.86), band(2.56, Math.PI)],
  };
}

/**
 * The mine at game scale: a black base with a black stripe, a grey hexagonal lid
 * and a raised boss with a red light in the middle. The centre is on the axis, the bottom at y = 0.
 */
export function mineParts(): SecParts {
  const p: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const R = MINE_R;
  p.dark.push(hex(R * 0.97, 0.07, 0.035));                       // the base
  p.stripe.push(hex(R, 0.06, 0.095));                            // a black stripe around the rim
  p.metal.push(hex(R * 0.96, 0.13, 0.19, R * 0.86));             // the grey lid (tapering towards the top)
  p.dark.push(hex(R * 0.55, 0.03, 0.262));                       // the shoulder under the boss
  p.metal.push(hex(R * 0.46, 0.09, 0.31, R * 0.4));              // the boss
  p.dark.push(cyl(R * 0.32, 0.035, 0, 0.357, 0, 'y', 14));       // the lens bezel
  p.glow.push(cyl(R * 0.25, 0.05, 0, 0.368, 0, 'y', 14));        // the glowing lens
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    p.metal.push(cyl(R * 0.07, 0.04, Math.cos(a) * R * 0.72, 0.265, Math.sin(a) * R * 0.72, 'y', 6)); // the bolts at the corners
  }
  return p;
}

/** Merges the parts of one material into a single geometry (or null when there are none). */
export function mergeParts(list: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  return list.length ? mergeGeometries(list, false) : null;
}

/** The rocket for the menu: an olive body, a black tip, yellow rings and fins, lying in a cradle. */
function rocketParts(): SecParts {
  const p: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const y = 0.46, L = 1.0, r = 0.13, z0 = -0.06;
  const zN = z0 + L / 2, zR = z0 - L / 2;                         // the nose and the tail of the body
  p.metal.push(cyl(r, L, 0, y, z0, 'z', 14));                     // the body
  p.dark.push(cyl(0.012, 0.36, 0, y, zN + 0.18, 'z', 14, r));     // the black tip
  p.stripe.push(cyl(r * 1.04, 0.09, 0, y, zN - 0.12, 'z', 14));   // the yellow warning rings
  p.stripe.push(cyl(r * 1.04, 0.09, 0, y, zR + 0.26, 'z', 14));
  p.dark.push(cyl(r * 0.94, 0.11, 0, y, zR - 0.03, 'z', 14));     // the nozzle
  p.glow.push(cyl(r * 0.62, 0.05, 0, y, zR - 0.1, 'z', 12));      // the glowing nozzle
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const g = new THREE.BoxGeometry(0.035, 0.26, 0.32);
    g.translate(0, 0.15, 0);
    g.rotateZ(a);
    g.translate(0, y, zR + 0.18);
    p.dark.push(prep(g));                                         // the fins
  }
  // the cradle under the rocket
  for (const z of [zR + 0.3, zN - 0.16]) {
    p.dark.push(box(0.42, 0.06, 0.14, 0, 0.07, z));
    for (const sx of [-1, 1]) p.metal.push(box(0.06, 0.38, 0.12, sx * 0.16, 0.26, z, sx * 0.3));
  }
  return p;
}

/**
 * The ball dispenser for the menu: a hopper with a ribbed hose going down and three balls around it.
 * The shape comes from the dispenser in Burnin' Rubber – a boxy hopper, a hose and a warning stripe.
 */
function ballPreviewParts(): SecParts {
  const out: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const top = 0.3;                        // the height of the tray above the floor
  out.metal.push(cyl(0.32, 0.05, 0, 0.025, 0, 'y', 6));
  out.dark.push(cyl(0.11, top - 0.05, 0, (top - 0.05) / 2 + 0.05, 0, 'y', 10));
  out.dark.push(cyl(0.72, 0.05, 0, top - 0.025, 0, 'y', 6));
  out.metal.push(cyl(0.74, 0.03, 0, top, 0, 'y', 6));

  // the hopper: a boxy bin with a frame on top and a warning stripe at the front
  const bw = 0.5, bh = 0.6, bd = 0.5;
  const bx = -0.42, by = top + bh / 2, bz = -0.04;
  const right = bx + bw / 2;
  out.metal.push(box(bw, bh, bd, bx, by, bz));
  out.dark.push(box(bw + 0.03, 0.08, bd + 0.03, bx, by + bh / 2 - 0.02, bz));
  for (const sx of [-1, 1]) out.metal.push(box(0.06, 0.22, bd - 0.04, bx + sx * (bw / 2 - 0.04), by + bh / 2 + 0.1, bz));
  out.metal.push(box(bw - 0.04, 0.06, 0.09, bx, by + bh / 2 + 0.19, bz - 0.2));
  out.dark.push(box(0.3, 0.1, 0.03, bx, by + 0.12, bz + bd / 2));    // the grille
  out.stripe.push(box(bw - 0.06, 0.09, 0.03, bx, by - 0.16, bz + bd / 2)); // the warning stripe

  // the flexible hose: a quarter arc from the side of the bin down to the tray, with ribs
  const r = 0.34, hy = top + 0.42 - r, hz = bz + 0.14;
  out.metal.push(arc(r, 0.08, Math.PI / 2, 0, right, hy, hz));
  for (let i = 1; i < 6; i++) out.dark.push(arc(r, 0.092, 0.11, (i / 6) * (Math.PI / 2), right, hy, hz));
  out.metal.push(box(0.16, 0.2, 0.22, right + r + 0.02, hy - 0.02, hz));   // the mouth
  out.dark.push(box(0.17, 0.08, 0.23, right + r + 0.02, hy - 0.11, hz));

  // three balls, as if they had just dropped out of the hose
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

/** The hook launcher for the menu: a winch with spools, a guide tube and the head peeking out of it. */
function hookPreviewParts(): SecParts {
  const out: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const top = 0.3;
  out.metal.push(cyl(0.32, 0.05, 0, 0.025, 0, 'y', 6));
  out.dark.push(cyl(0.11, top - 0.05, 0, (top - 0.05) / 2 + 0.05, 0, 'y', 10));
  out.dark.push(cyl(0.72, 0.05, 0, top - 0.025, 0, 'y', 6));
  out.metal.push(cyl(0.74, 0.03, 0, top, 0, 'y', 6));

  // the winch: a body with spools on the sides and the rope wound on
  const y = top + 0.26, z0 = -0.2;
  out.metal.push(box(0.4, 0.34, 0.46, 0, y, z0));
  out.dark.push(box(0.42, 0.06, 0.48, 0, y + 0.18, z0));
  for (const sx of [-1, 1]) {
    out.stripe.push(cyl(0.17, 0.07, sx * 0.21, y, z0, 'x', 14));     // the blue spool
    out.dark.push(cyl(0.11, 0.09, sx * 0.25, y, z0, 'x', 12));       // the wound rope
  }
  out.dark.push(box(0.26, 0.1, 0.12, 0, y - 0.2, z0 - 0.02));        // patka

  // the guide tube forward and the hook head peeking out of it
  out.metal.push(cyl(0.085, 0.5, 0, y + 0.03, z0 + 0.48, 'z', 12));
  out.stripe.push(cyl(0.095, 0.07, 0, y + 0.03, z0 + 0.68, 'z', 12));
  const head = new THREE.Matrix4().compose(
    new THREE.Vector3(0, y + 0.03, z0 + 0.86),
    new THREE.Quaternion(),
    new THREE.Vector3(1.25, 1.25, 1.25),
  );
  for (const gm of hookHeadParts()) out.metal.push(gm.clone().applyMatrix4(head));
  // the piece of rope hanging down from the tube
  for (let i = 0; i < 4; i++) {
    out.dark.push(cyl(0.022, 0.12, 0.02 * i, y - 0.04 - i * 0.055, z0 + 0.62 + i * 0.03, 'y', 6));
  }
  return out;
}

/** Builds the model of a secondary weapon for the menu. The centre of the model is on the floor, the weapon points along +Z. */
export function buildSec(sec: SecStats): SecVisual {
  const p = sec.id === 'mine' ? minePreviewParts()
    : sec.id === 'ball' ? ballPreviewParts()
    : sec.id === 'hook' ? hookPreviewParts()
    : sec.id === 'repair' ? repairPreviewParts()
    : sec.id === 'nitro' ? nitroPreviewParts()
    : sec.id === 'shield' ? shieldPreviewParts()
    : sec.id === 'block' ? blockPreviewParts()
    : sec.id === 'cloak' ? cloakPreviewParts()
    : sec.id === 'c4' ? c4PreviewParts()
    : rocketParts();
  // the mine and the rocket have their own palette, the ball dispenser runs on the shared one
  const pal = sec.id === 'mine' ? MINE_COLORS
    : sec.id === 'rocket' ? ROCKET_COLORS
    : sec.id === 'hook' ? HOOK_COLORS
    : sec.id === 'repair' ? REPAIR_COLORS
    : sec.id === 'nitro' ? NITRO_COLORS
    : sec.id === 'shield' ? SHIELD_COLORS
    : sec.id === 'block' ? BLOCK_COLORS
    : sec.id === 'cloak' ? CLOAK_COLORS
    : sec.id === 'c4' ? C4_COLORS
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

/** The mine for the menu: two of them side by side (one lying, one propped up) on a low pedestal. */
function minePreviewParts(): SecParts {
  const out: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const put = (p: SecParts, m: THREE.Matrix4) => {
    for (const k of ['metal', 'dark', 'stripe', 'glow'] as const) {
      for (const g of p[k]) out[k].push(g.clone().applyMatrix4(m));
    }
  };
  const S = 0.85, top = 0.33; // the pedestal height – in the menu the weapon should reach the same height as the guns
  // the lying mine on the right
  put(mineParts(), new THREE.Matrix4().compose(
    new THREE.Vector3(0.26, top, 0.12), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.5, 0)), new THREE.Vector3(S, S, S),
  ));
  // the second one propped up at the back, so the profile shows too
  put(mineParts(), new THREE.Matrix4().compose(
    new THREE.Vector3(-0.38, top + 0.2, -0.2), new THREE.Quaternion().setFromEuler(new THREE.Euler(1.12, -0.25, -0.08)), new THREE.Vector3(S, S, S),
  ));
  pedestal(out, top);
  return out;
}

/** The pedestal every piece stands on in the menu – so they all reach the same height. */
function pedestal(out: SecParts, top: number) {
  out.metal.push(cyl(0.3, 0.05, 0, 0.025, 0, 'y', 6));
  out.dark.push(cyl(0.1, top - 0.05, 0, (top - 0.05) / 2 + 0.05, 0, 'y', 10));
  out.dark.push(cyl(0.66, 0.05, 0, top - 0.025, 0, 'y', 6));
  out.metal.push(cyl(0.68, 0.03, 0, top, 0, 'y', 6));
}

/** REPAIR: a sheet-metal tool box with a green lid, a cross on the lid and a wrench on top. */
function repairPreviewParts(): SecParts {
  const out: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const top = 0.33;
  const lid = top + 0.52;
  // the box body and the lid
  out.metal.push(box(1.06, 0.46, 0.66, 0, top + 0.25, 0));
  out.stripe.push(box(1.1, 0.14, 0.7, 0, lid - 0.05, 0));
  out.dark.push(box(1.12, 0.05, 0.12, 0, top + 0.47, 0));
  // the catches on the front
  for (const sx of [-1, 1]) out.dark.push(box(0.12, 0.16, 0.05, sx * 0.3, top + 0.42, 0.34));
  // the handle above the lid
  for (const sx of [-1, 1]) out.dark.push(box(0.07, 0.14, 0.07, sx * 0.19, lid + 0.07, -0.16));
  out.dark.push(box(0.45, 0.06, 0.06, 0, lid + 0.13, -0.16));
  // the glowing cross on the lid – visible from every side
  out.glow.push(box(0.34, 0.04, 0.1, 0, lid + 0.03, 0.12));
  out.glow.push(box(0.1, 0.04, 0.34, 0, lid + 0.03, 0.12));
  // the feet, so the box does not sit straight on the tray
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.dark.push(box(0.12, 0.05, 0.12, sx * 0.42, top + 0.025, sz * 0.24));
  // a spanner laid across the lid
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

/** NITRO: a pressure bottle with a valve and a second one propped behind it. */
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
  // the hose across the pedestal
  out.dark.push(cyl(0.045, 0.5, 0.0, top + 0.05, 0.3, 'x', 8));
  pedestal(out, top);
  return out;
}

/**
 * The shield for the menu: a projector with a dome of force field above it.
 * The dome is `glow`, so it shines in the weapon's colour – just like the field in the race.
 */
function shieldPreviewParts(): SecParts {
  const out: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const top = 0.33;
  // the projector: the base, a ring and three emitters around the rim
  out.metal.push(cyl(0.33, 0.12, 0, top + 0.06, 0, 'y', 10));
  out.dark.push(cyl(0.36, 0.05, 0, top + 0.14, 0, 'y', 10));
  out.stripe.push(cyl(0.2, 0.1, 0, top + 0.2, 0, 'y', 10));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    out.dark.push(cyl(0.05, 0.22, Math.cos(a) * 0.26, top + 0.24, Math.sin(a) * 0.26, 'y', 6));
    out.glow.push(cyl(0.065, 0.05, Math.cos(a) * 0.26, top + 0.37, Math.sin(a) * 0.36 * 0.72, 'y', 6));
  }
  // the dome of the field – a hemisphere sitting on the projector
  const dome = new THREE.SphereGeometry(0.44, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.deleteAttribute('uv');
  dome.translate(0, top + 0.26, 0);
  out.glow.push(dome);
  pedestal(out, top);
  return out;
}

/**
 * Invisibility for the menu: an emitter with a car above it that is halfway gone.
 * The back of it is still solid metal, the front is only a few glowing slices – what is left of a car
 * that has just vanished.
 */
function cloakPreviewParts(): SecParts {
  const out: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const top = 0.33;
  // the emitter: the same family as the shield projector, so the two read as a pair
  out.metal.push(cyl(0.3, 0.1, 0, top + 0.05, 0, 'y', 10));
  out.dark.push(cyl(0.33, 0.04, 0, top + 0.12, 0, 'y', 10));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    out.glow.push(cyl(0.04, 0.05, Math.cos(a) * 0.22, top + 0.16, Math.sin(a) * 0.22, 'y', 6));
  }
  // slices across a car, from the solid tail to the front that is no longer there
  const y = top + 0.34;
  const slices: [number, number, number, 'solid' | 'fade'][] = [
    [-0.46, 0.5, 0.2, 'solid'], [-0.3, 0.56, 0.26, 'solid'], [-0.12, 0.58, 0.3, 'solid'],
    [0.08, 0.54, 0.26, 'fade'], [0.26, 0.46, 0.2, 'fade'], [0.44, 0.34, 0.14, 'fade'],
  ];
  for (const [z, w, h, kind] of slices) {
    const g = box(w, h, 0.07, 0, y + h / 2 - 0.06, z);
    if (kind === 'solid') out.stripe.push(g);
    else out.glow.push(g);
  }
  // the wheels are the last thing to go, so only the rear pair is left
  for (const sx of [-1, 1]) out.dark.push(cyl(0.12, 0.07, sx * 0.26, y + 0.06, -0.34, 'x', 10));
  pedestal(out, top);
  return out;
}

/**
 * The C4 for the menu: the charge itself, scaled up so it reads on a tile, with the plunger-style
 * detonator standing next to it. One charge, two presses – that is the whole weapon.
 */
function c4PreviewParts(): SecParts {
  const out: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const top = 0.33;
  // the charge, lying across the plinth at a slight angle
  const s = 1.15;
  const put = (src: SecParts) => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(-0.16, top, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.42, 0)), new THREE.Vector3(s, s, s));
    for (const k of ['metal', 'dark', 'stripe', 'glow'] as const) for (const g of src[k]) out[k].push(g.clone().applyMatrix4(m));
  };
  put(c4Parts());
  // the detonator box beside it, with the plunger up and ready
  const bx = 0.42, by = top;
  out.metal.push(box(0.34, 0.26, 0.3, bx, by + 0.13, 0));
  out.dark.push(box(0.36, 0.04, 0.32, bx, by + 0.28, 0));
  out.metal.push(cyl(0.025, 0.2, bx, by + 0.38, 0, 'y', 8));      // the plunger rod
  out.stripe.push(cyl(0.11, 0.05, bx, by + 0.5, 0, 'y', 12));     // the handle on top of it
  out.glow.push(cyl(0.035, 0.03, bx - 0.11, by + 0.29, 0.08, 'y', 8));
  pedestal(out, top);
  return out;
}

/** The blocker for the menu: two posts with a glowing grid between them. */
function blockPreviewParts(): SecParts {
  const out: SecParts = { metal: [], dark: [], stripe: [], glow: [] };
  const top = 0.33;
  for (const sx of [-1, 1]) {
    const x = sx * 0.44;
    out.dark.push(box(0.16, 0.86, 0.16, x, top + 0.43, 0));
    out.metal.push(box(0.26, 0.08, 0.26, x, top + 0.04, 0));
    out.metal.push(box(0.22, 0.1, 0.22, x, top + 0.88, 0));
    out.stripe.push(box(0.17, 0.08, 0.17, x, top + 0.6, 0));
    // the emitter points inwards, into the field
    out.glow.push(box(0.05, 0.5, 0.05, x - sx * 0.09, top + 0.45, 0));
  }
  // the field itself: horizontal bars between the posts (a grid, not a solid panel – so you can see through)
  for (let k = 0; k < 5; k++) out.glow.push(box(0.78, 0.05, 0.035, 0, top + 0.25 + k * 0.1, 0));
  pedestal(out, top);
  return out;
}

export function disposeSec(v: SecVisual) {
  v.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  for (const m of v.materials) m.dispose();
}
