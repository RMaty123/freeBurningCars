/**
 * Procedural weapon models for the menu (the same approach as for the cars: no files, just boxes and cylinders).
 * The weapon stands on a small stand and points along +Z. Used in the garage and for the previews in the phone menu.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GunShape } from '../game/guns';

export interface GunVisual {
  root: THREE.Group;
  materials: THREE.Material[];
}

const prep = (g: THREE.BufferGeometry) => { g.deleteAttribute('uv'); return g; };

function box(w: number, h: number, d: number, x = 0, y = 0, z = 0, rx = 0, ry = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return prep(g);
}

/** A cylinder along the `axis` (by default standing along Y). */
function cyl(r: number, len: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'z', seg = 12, r2 = r): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r2, len, seg, 1);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  else if (axis === 'x') g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return prep(g);
}

/** A cylinder pointing out of the barrel (a hole in the cooling shroud) – the angle `a` is around the Z axis. */
function radial(r: number, depth: number, rad: number, a: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, depth, 8, 1);
  g.rotateZ(a - Math.PI / 2);
  g.translate(Math.cos(a) * rad, y + Math.sin(a) * rad, z);
  return prep(g);
}

function ring(r: number, tube: number, z: number, seg = 14): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(r, tube, 6, seg);
  g.translate(0, 0, z);
  return prep(g);
}

const merged = (parts: THREE.BufferGeometry[]) => (parts.length ? mergeGeometries(parts, false) : null);

/**
 * The cannon a car carries on its doors: a chrome body with fins, a barrel with collars and a glowing lens.
 * It draws into the lists it is given, so several of them can be built side by side.
 */
function podCannon(
  out: { metal: THREE.BufferGeometry[]; dark: THREE.BufferGeometry[]; glow: THREE.BufferGeometry[] },
  x: number, y: number, zR: number, len: number, w: number,
) {
  const zF = zR + len;
  out.metal.push(box(w, w * 1.1, len * 0.46, x, y, zR + len * 0.23));                 // the body
  out.dark.push(box(w * 1.08, w * 0.32, len * 0.32, x, y + w * 0.56, zR + len * 0.2)); // the cooling fins
  out.dark.push(box(w * 1.1, w * 0.45, len * 0.1, x, y - w * 0.5, zR + len * 0.08));   // patka
  out.glow.push(box(w * 0.3, w * 0.26, len * 0.36, x + w * 0.42, y + w * 0.44, zR + len * 0.2)); // the glowing strip
  out.metal.push(cyl(w * 0.34, len * 0.58, x, y, zR + len * 0.72, 'z', 12));           // the barrel
  for (const t of [0.47, 0.78]) out.dark.push(cyl(w * 0.5, w * 0.32, x, y, zR + len * t, 'z', 12)); // the collars
  out.glow.push(cyl(w * 0.42, w * 0.26, x, y, zR + len * 0.63, 'z', 12));              // the light ring
  out.dark.push(cyl(w * 0.36, w * 0.95, x, y, zF - 0.07, 'z', 12, w * 0.56));          // the muzzle
  out.glow.push(cyl(w * 0.3, w * 0.65, x, y, zF + 0.015, 'z', 12));                    // the lens
}

/** Builds the model of a weapon on its stand. The centre of the model is the centre of the stand, the weapon points along +Z. */
export function buildGun(shape: GunShape): GunVisual {
  const metalGeo: THREE.BufferGeometry[] = [];
  const accentGeo: THREE.BufferGeometry[] = [];
  const darkGeo: THREE.BufferGeometry[] = [];
  const glowGeo: THREE.BufferGeometry[] = [];

  const [bl, bh, bw] = shape.body;
  const y = 0.34;            // the weapon axis above the pedestal
  const nb = shape.barrels ?? 1;
  const mini = nb > 1;                            // a rotary gun: its own housing, a barrel bundle, a grip and a leg
  const cage = shape.bore * 3.5;                  // the radius of the collars around the bundle
  const hw = mini ? Math.max(bw, cage * 2.1) : bw; // the width of the housing
  // the body a little behind the centre, the barrel balances the length (a minigun is longer, so it moves further back)
  const zBody = mini ? -shape.barrel * 0.33 : -bl * 0.1;

  // ---- the stand: a post and four struts in an X
  metalGeo.push(cyl(0.075, y - 0.14, 0, (y - 0.14) / 2 + 0.06, 0, 'y', 10));
  metalGeo.push(box(0.17, 0.09, 0.17, 0, y - 0.07, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    metalGeo.push(box(0.075, 0.05, 0.38, sx * 0.14, 0.055, sz * 0.14, 0, sx * sz * 0.72));
    metalGeo.push(box(0.1, 0.035, 0.1, sx * 0.26, 0.04, sz * 0.26));
  }
  // the joint the weapon sits on
  darkGeo.push(cyl(0.055, hw + 0.08, 0, y - 0.03, zBody, 'x', 10));

  // ---- the body
  if (shape.dish) {
    // the EMP transmitter: a funnel with a glowing core, a ring cage at the back and bent frames on the sides
    const R = shape.bore * 2.4;                  // the cage radius
    const zB = zBody - bl * 0.1;                 // the rear end of the funnel
    const zF = zB + shape.barrel;                // the front edge (the mouth)

    glowGeo.push(cyl(shape.bore * 0.72, shape.barrel * 1.12, 0, y, zB + shape.barrel * 0.5, 'z', 14)); // the core
    metalGeo.push(cyl(R * 0.52, shape.barrel * 0.62, 0, y, zF - shape.barrel * 0.3, 'z', 16, R * 0.95)); // the funnel
    darkGeo.push(cyl(R * 0.56, 0.06, 0, y, zF - shape.barrel * 0.6, 'z', 16));                           // the funnel hoop
    metalGeo.push(cyl(R * 0.5, 0.1, 0, y, zF + 0.03, 'z', 16, R * 0.56));                                // the mouth
    glowGeo.push(cyl(R * 0.36, 0.05, 0, y, zF + 0.07, 'z', 14));                                         // the glowing face

    // the cage: a ring with spokes, as in the picture
    metalGeo.push(ring(R, 0.045, 0).translate(0, y, zB - 0.05));
    darkGeo.push(ring(R * 0.99, 0.02, 0, 10).translate(0, y, zB - 0.05));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const g2 = new THREE.BoxGeometry(0.035, R * 0.86, 0.05);
      g2.translate(0, R * 0.52, 0);
      g2.rotateZ(a);
      g2.translate(0, y, zB - 0.05);
      metalGeo.push(prep(g2));
    }
    metalGeo.push(cyl(shape.bore * 1.1, 0.16, 0, y, zB - 0.12, 'z', 12));   // the hub of the cage
    darkGeo.push(cyl(shape.bore * 1.35, 0.07, 0, y, zB - 0.22, 'z', 12));   // the rear cover

    // a ring around the mouth and four ribs along the shroud – nothing hangs in mid-air
    metalGeo.push(ring(R * 0.62, 0.035, 0).translate(0, y, zF - 0.02));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const sx = Math.cos(a), sy = Math.sin(a);
      const g3 = new THREE.BoxGeometry(0.045, 0.045, shape.barrel * 0.9);
      g3.rotateX(sy >= 0 ? -0.2 : 0.2);
      g3.rotateZ(a + Math.PI / 2);
      g3.translate(sx * R * 0.74, y + sy * R * 0.74, zB + shape.barrel * 0.46);
      metalGeo.push(prep(g3));
    }
  } else if (mini) {
    // the rotary gun: a housing with a gearbox, a barrel bundle in collars, a grip, a feeder and a support leg
    const hl = bl * 1.15;              // the length of the housing
    const hh = bh * 1.5;               // the height of the housing
    const zF = zBody + hl / 2;         // the face of the housing – the barrels grow from here
    const zM = zF + shape.barrel;      // the muzzle
    const rr = shape.bore * 2.35;      // the radius the barrels sit on

    metalGeo.push(box(hw, hh, hl, 0, y, zBody));                                            // the housing
    metalGeo.push(cyl(cage * 0.97, hl * 0.46, 0, y, zF - hl * 0.2, 'z', 16));               // kryt rotoru
    darkGeo.push(box(hw * 1.03, hh * 0.3, hl * 0.42, 0, y + hh * 0.52, zBody - hl * 0.1));  // the fins on top
    darkGeo.push(cyl(cage * 0.62, 0.14, 0, y, zBody - hl / 2 - 0.05, 'z', 12));             // the little motor at the back
    metalGeo.push(cyl(cage * 0.3, 0.1, 0, y, zBody - hl / 2 - 0.15, 'z', 10));              // the shaft
    accentGeo.push(box(hw * 0.42, bh * 0.8, hl * 0.2, 0, y - hh * 0.72, zBody - hl * 0.24)); // the pistol grip with the trigger
    darkGeo.push(box(hw * 0.52, bh * 0.28, hl * 0.17, 0, y - hh * 0.5, zBody - hl * 0.12));  // the trigger guard

    // madlo navrchu
    metalGeo.push(box(hw * 0.3, 0.05, hl * 0.8, 0, y + hh * 0.95, zBody));
    for (const t of [-0.34, 0.34]) metalGeo.push(box(hw * 0.26, hh * 0.4, 0.06, 0, y + hh * 0.75, zBody + hl * t));

    // the barrel bundle with brass muzzles
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * Math.PI * 2 + Math.PI / nb;
      const bx = Math.cos(a) * rr, by = y + Math.sin(a) * rr;
      metalGeo.push(cyl(shape.bore, shape.barrel, bx, by, zF + shape.barrel / 2, 'z', 10));
      accentGeo.push(cyl(shape.bore * 1.08, 0.08, bx, by, zM - 0.04, 'z', 10));
      darkGeo.push(cyl(shape.bore * 0.55, 0.05, bx, by, zM + 0.012, 'z', 8));
    }
    for (const t of [0.1, 0.45, 0.8]) darkGeo.push(cyl(cage, 0.07, 0, y, zF + shape.barrel * t, 'z', 16)); // the bundle collars
    metalGeo.push(cyl(cage * 1.05, 0.055, 0, y, zF + shape.barrel * 0.96, 'z', 16));                       // the front ring

    // the support leg under the bundle
    const legZ = zF + shape.barrel * 0.45;
    metalGeo.push(box(0.07, 0.17, 0.07, 0, y - cage - 0.085, legZ));
    metalGeo.push(box(0.27, 0.045, 0.21, 0, y - cage - 0.18, legZ));
    for (const sx of [-1, 1]) darkGeo.push(box(0.06, 0.05, 0.07, sx * 0.1, y - cage - 0.2, legZ + 0.065));

    // the feeder: an ammo box on the left and a belt running into the throat
    if (shape.ammoBox) {
      const ax = -(hw * 0.5 + 0.065);
      metalGeo.push(box(0.13, hh * 0.8, hl * 0.6, ax, y + hh * 0.08, zBody - hl * 0.04)); // the feeder cover
      darkGeo.push(box(0.135, 0.03, hl * 0.62, ax, y + hh * 0.49, zBody - hl * 0.04));
      metalGeo.push(box(0.1, hh * 0.3, 0.09, ax + 0.07, y + hh * 0.05, zBody + hl * 0.18));  // the throat into the housing
    }
    if (shape.belt) {
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        accentGeo.push(box(0.042, 0.06, 0.04, -(hw * 0.5 + 0.055 + t * 0.07), y - hh * (0.3 + t * 0.42), zBody - hl * 0.04, 0, 0.18));
      }
    }
  } else {
    metalGeo.push(box(bw, bh, bl, 0, y, zBody));
    metalGeo.push(box(bw * 0.72, bh * 0.42, bl * 0.5, 0, y + bh * 0.6, zBody - bl * 0.1)); // the extension on top
    darkGeo.push(box(bw + 0.03, bh * 0.3, bl * 0.22, 0, y - bh * 0.1, zBody - bl * 0.42)); // the rear cover
    accentGeo.push(box(bw * 0.4, bh * 0.5, bl * 0.3, 0, y - bh * 0.5, zBody - bl * 0.2));  // the grip / trigger
  }

  // ---- the pair of cannons from the car doors (the laser weapon's own model)
  if (shape.pods) {
    const n = shape.pods, w = bw, len = bl + shape.barrel, gap = w * 3.1;
    const base = { metal: metalGeo, dark: darkGeo, glow: glowGeo };
    const barY = y - w * 0.92, barZ = -len * 0.2;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * gap;
      podCannon(base, x, y, -len * 0.42, len, w);
      metalGeo.push(box(0.08, w * 0.9, 0.16, x, (y + barY) / 2 - w * 0.2, barZ)); // the foot to the crossbar
    }
    // the crossbar the cannons sit on
    metalGeo.push(box(gap * (n - 1) + w * 1.4, 0.08, 0.17, 0, barY, barZ));
    const materials0: THREE.Material[] = [];
    const metal0 = new THREE.MeshStandardMaterial({ color: shape.metal, metalness: 0.9, roughness: 0.34 });
    const dark0 = new THREE.MeshStandardMaterial({ color: 0x1b1d22, metalness: 0.6, roughness: 0.5 });
    const glow0 = new THREE.MeshBasicMaterial({ color: shape.glow ?? 0x6ff0ff, toneMapped: false });
    const root0 = new THREE.Group();
    for (const [parts, mat] of [[metalGeo, metal0], [darkGeo, dark0], [glowGeo, glow0]] as const) {
      const geo = merged(parts as THREE.BufferGeometry[]);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = mat !== glow0;
      mesh.receiveShadow = true;
      root0.add(mesh);
    }
    materials0.push(metal0, dark0, glow0);
    return { root: root0, materials: materials0 };
  }

  // ---- the barrel (the rotary gun built its own higher up)
  const zMuzzle = zBody + bl / 2 + shape.barrel;
  if (!mini && !shape.dish) {
    metalGeo.push(cyl(shape.bore, shape.barrel, 0, y, zBody + bl / 2 + shape.barrel / 2, 'z', 12));
  }

  // the cooling shroud with holes
  if (shape.jacket && !mini) {
    const jr = shape.bore * 2.6, jl = shape.barrel * 0.78;
    const jz = zBody + bl / 2 + jl / 2 + 0.02;
    metalGeo.push(cyl(jr, jl, 0, y, jz, 'z', 16));
    metalGeo.push(cyl(jr * 1.12, 0.05, 0, y, jz - jl / 2 + 0.02, 'z', 16)); // the collar at the back
    metalGeo.push(cyl(jr * 1.12, 0.05, 0, y, jz + jl / 2 - 0.02, 'z', 16)); // the collar at the front
    for (let i = 0; i < 6; i++) for (let k = 0; k < 5; k++) {
      const z = jz - jl / 2 + 0.1 + (i * (jl - 0.2)) / 5;
      darkGeo.push(radial(jr * 0.3, jr * 0.5, jr * 0.8, (k / 5) * Math.PI * 2 + i * 0.1, y, z));
    }
  }

  // the muzzle brake
  if (shape.brake && !mini) {
    metalGeo.push(cyl(shape.bore * 1.7, 0.2, 0, y, zMuzzle - 0.06, 'z', 12));
    for (let i = 0; i < 3; i++) darkGeo.push(box(shape.bore * 4, 0.035, 0.03, 0, y, zMuzzle - 0.14 + i * 0.06));
  }
  if (!mini && !shape.dish) darkGeo.push(cyl(shape.bore * 0.62, 0.05, 0, y, zMuzzle + 0.01, 'z', 10)); // the muzzle

  // ---- the ammo box and the belt (the minigun has its own feeder)
  if (shape.ammoBox && !mini) {
    accentGeo.push(box(bw * 1.05, bh * 1.15, bl * 0.8, -(bw * 0.95), y - bh * 0.25, zBody - bl * 0.1));
    darkGeo.push(box(bw * 1.1, 0.04, bl * 0.84, -(bw * 0.95), y + bh * 0.35, zBody - bl * 0.1));
  }
  if (shape.belt && !mini) {
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      accentGeo.push(box(0.055, 0.075, 0.05, -bw * (0.2 + t * 0.75), y + bh * (0.36 - t * 0.12), zBody + bl * 0.08, 0, 0.25));
    }
  }

  // ---- energy rings and a glowing core
  if (shape.rings) {
    const z0 = zBody + bl / 2;
    // a glowing rod instead of a barrel, dark rings around it and an emitter at the front
    glowGeo.push(cyl(shape.bore * 1.15, shape.barrel * 0.98, 0, y, z0 + shape.barrel / 2, 'z', 12));
    for (let i = 0; i < shape.rings; i++) {
      const z = z0 + shape.barrel * ((i + 0.7) / (shape.rings + 0.5));
      metalGeo.push(ring(shape.bore * 1.55, 0.045, 0).translate(0, y, z));
      darkGeo.push(ring(shape.bore * 1.55, 0.016, 0, 10).translate(0, y, z));
    }
    metalGeo.push(cyl(shape.bore * 1.25, 0.14, 0, y, z0 + shape.barrel - 0.03, 'z', 14, shape.bore * 1.9)); // emitor
    metalGeo.push(cyl(shape.bore * 1.4, 0.1, 0, y, z0 + 0.04, 'z', 14)); // the collar at the body
    // heat sinks on the sides of the body and a strip that glows the same as the beam
    for (const sx of [-1, 1]) {
      metalGeo.push(box(0.05, bh * 1.2, bl * 0.5, sx * (bw / 2 + 0.03), y + bh * 0.2, zBody, 0, sx * 0.12));
    }
    glowGeo.push(box(bw * 0.34, 0.035, bl * 0.4, 0, y + bh * 0.82, zBody - bl * 0.08));
  }

  // ---- materials
  const metal = new THREE.MeshStandardMaterial({ color: shape.metal, metalness: 0.9, roughness: 0.34 });
  const accent = new THREE.MeshStandardMaterial({ color: shape.accent, metalness: 0.45, roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1d22, metalness: 0.6, roughness: 0.5 });
  const glow = new THREE.MeshBasicMaterial({ color: shape.glow ?? 0xffffff, toneMapped: false });

  const root = new THREE.Group();
  const materials: THREE.Material[] = [metal, accent, dark, glow];
  for (const [parts, mat] of [[metalGeo, metal], [accentGeo, accent], [darkGeo, dark], [glowGeo, glow]] as const) {
    const geo = merged(parts as THREE.BufferGeometry[]);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = mat !== glow;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  return { root, materials };
}

export function disposeGun(v: GunVisual) {
  v.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  for (const m of v.materials) m.dispose();
}

