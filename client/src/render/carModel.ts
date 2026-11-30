/**
 * Procedural 3D car models.
 *
 * The base is the side profile of the body extruded to width (ExtrudeGeometry) with rounded edges
 * and cut-outs for the wheels. Details are hung on it by `CarShape`: flared arches, side intakes,
 * a bonnet scoop, a splitter with a diffuser, a wing, lights, door handles, exhausts and spoked wheels.
 * Thanks to that every car in the list looks different, even though it is all made of a few geometries.
 *
 * The model points along +Z, the wheels are separate groups (they spin and the front ones steer).
 * All the parts are merged by material, so one car = eight draw calls.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AccentPart, CarShape } from '../game/cars';
import type { GunStats } from '../game/guns';
import type { SecStats } from '../game/secondary';

export interface CarVisual {
  root: THREE.Group;
  /** the body – it rolls in corners and under braking */
  body: THREE.Group;
  /** FL, FR, RL, RR */
  wheels: THREE.Group[];
  spins: THREE.Object3D[];
  paint: THREE.MeshPhysicalMaterial;
  /** the second colour (bonnet, roof, sills… by `shape.accent`) */
  accent: THREE.MeshPhysicalMaterial;
  caliper: THREE.MeshStandardMaterial;
  stripe: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  rearLights: THREE.MeshStandardMaterial;
  frontLights: THREE.MeshStandardMaterial;
  /** the glowing parts of the weapon (the laser lenses on the doors) */
  laser: THREE.MeshBasicMaterial;
  /** weapon muzzles in body coordinates (left to right) */
  muzzles: THREE.Vector3[];
  /** the barrel bundles of the rotary gun – they spin around their axis while firing */
  gunSpins: THREE.Group[];
  /** the muzzle of the hook launcher (in body coordinates), or null when the car has no hook */
  hookMuzzle: THREE.Vector3 | null;
  color: number;
  shape: CarShape;
  /** the height of the car's shoulders (where the gun, the smoke… go) */
  shoulder: number;
  roofY: number;
}

// ---------------------------------------------------------------- shared materials
const glassMat = new THREE.MeshStandardMaterial({ color: 0x1c2c3e, metalness: 0.55, roughness: 0.08, envMapIntensity: 1.3, emissive: 0x070d14 });
const darkMat = new THREE.MeshStandardMaterial({ color: 0x14161b, metalness: 0.4, roughness: 0.65 });
const gunMat = new THREE.MeshStandardMaterial({ color: 0x2b2e36, metalness: 0.9, roughness: 0.35 });
const tireMat = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, metalness: 0.0, roughness: 0.92 });
const hubMat = new THREE.MeshStandardMaterial({ color: 0x1b1d22, metalness: 0.6, roughness: 0.5 });
const plateMat = new THREE.MeshStandardMaterial({ color: 0xe9e9e2, roughness: 0.6 });
const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd4, metalness: 1, roughness: 0.18 });

// ---------------------------------------------------------------- helper geometries
function prep(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  // unifying the attributes for merging
  for (const name of Object.keys(out.attributes)) if (!['position', 'normal', 'uv'].includes(name)) out.deleteAttribute(name);
  return out;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, rx = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  return prep(g);
}

/** A box rotated around the vertical axis – slanted parts (intakes, louvres). */
function boxY(w: number, h: number, d: number, x: number, y: number, z: number, ry: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.rotateY(ry);
  g.translate(x, y, z);
  return prep(g);
}

/** A cylinder; `r2` narrows / widens the rear end (a cone, e.g. a muzzle). */
function cyl(r: number, len: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z', seg = 10, r2 = r): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r2, len, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return prep(g);
}

/** One wheel spoke: a box from the centre outwards, rotated by a given angle. */
function spoke(w: number, len: number, thick: number, ang: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, len, thick);
  g.translate(0, len / 2, 0);
  g.rotateX(ang);
  return prep(g);
}

/** The arch over a wheel; `wide` stretches it to width (a flared arch). */
function fender(r: number, tube: number, wide: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(r, tube, 5, 14, Math.PI);
  g.rotateY(Math.PI / 2); // the arch into the plane of the car's flank
  g.scale(wide, 1, 1);
  g.translate(x, y, z);
  return prep(g);
}

/**
 * A flat panel given by its plan (points [x, z]) – the bonnet, the engine cover, louvres.
 * `y` is the bottom of the panel, `rx` tilts it around the X axis passing through z = `zPivot`.
 */
function plate(pts: [number, number][], y: number, th: number, rx = 0, zPivot = 0): THREE.BufferGeometry {
  const sp = new THREE.Shape();
  pts.forEach(([px, pz], i) => (i ? sp.lineTo(px, pz) : sp.moveTo(px, pz)));
  sp.closePath();
  const g = new THREE.ExtrudeGeometry(sp, { depth: th, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(Math.PI / 2); // the plan lies down into the XZ plane and the thickness goes up
  g.translate(0, th, 0);
  if (rx) {
    g.translate(0, 0, -zPivot);
    g.rotateX(rx);
    g.translate(0, 0, zPivot);
  }
  g.translate(0, y, 0);
  return prep(g);
}

/** Extrudes the side profile [z, y] to width and rotates it so the car's length runs along Z. */
function sideExtrude(shape: THREE.Shape, width: number, bevel: number, grow = 0, offsetX = 0): THREE.BufferGeometry {
  const depth = width - 2 * bevel;
  // bevelOffset: the rounding goes inwards, so the outline of the profile matches the given dimensions exactly
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel + grow, bevelThickness: bevel, bevelSegments: 3, steps: 1, curveSegments: 12,
  });
  g.rotateY(-Math.PI / 2);
  g.translate(depth / 2 + offsetX, 0, 0);
  return prep(g);
}

function merged(list: THREE.BufferGeometry[], mat: THREE.Material, shadow = true): THREE.Mesh | null {
  if (!list.length) return null;
  const g = mergeGeometries(list, false)!;
  const m = new THREE.Mesh(g, mat);
  m.castShadow = shadow;
  m.receiveShadow = false;
  return m;
}

// ---------------------------------------------------------------- building the car
export function buildCar(shape: CarShape, color: number, gun?: GunStats, sec?: SecStats): CarVisual {
  const L = shape.length, W = shape.width, g = shape.ground, wr = shape.wheelR, ww = shape.wheelW;
  const open = !!shape.openWheels;   // buggy / formula: wheels outside the body
  const roofless = !!shape.roofless; // no roof, only a roll bar
  const bed = !!shape.bed;           // an open bed at the back
  const nose = shape.nose;           // 0 a blunt nose … 1 a low wedge
  const flares = shape.flares ?? 0;
  const lights = shape.lights ?? 'slim';
  const livery = shape.livery ?? 'center';
  const bodyW = open ? W - 2 * ww - 0.12 : W;
  const sh = open ? g + shape.bodyH : Math.max(g + shape.bodyH, 2 * wr + 0.12); // shoulder height
  const hB = sh - g;
  const zr = -L / 2, zf = L / 2;
  const axF = L * 0.31, axR = -L * 0.3;
  const zcr = zr + shape.cabinFrom * L, zcf = zr + shape.cabinTo * L;
  const ch = shape.cabinH;
  const cw = bodyW * (open ? 0.9 : 0.8);

  const paintGeo: THREE.BufferGeometry[] = [];
  const accentGeo: THREE.BufferGeometry[] = [];
  const stripeGeo: THREE.BufferGeometry[] = [];
  const glassGeo: THREE.BufferGeometry[] = [];
  const darkGeo: THREE.BufferGeometry[] = [];
  const gunGeo: THREE.BufferGeometry[] = [];
  const chromeGeo: THREE.BufferGeometry[] = [];
  const frontGeo: THREE.BufferGeometry[] = [];
  const rearGeo: THREE.BufferGeometry[] = [];

  // Two-tone paint: a part goes in the main colour, or in the second one if the car has it in `shape.accent`.
  const acc = new Set<AccentPart>(shape.accent ?? []);
  const put = (part: AccentPart, geo: THREE.BufferGeometry) => (acc.has(part) ? accentGeo : paintGeo).push(geo);
  /** lower parts (sills, bumpers, diffuser): dark, or in the second colour */
  const putLow = (geo: THREE.BufferGeometry) => (acc.has('lower') ? accentGeo : darkGeo).push(geo);

  // ---- the side profile of the body (anticlockwise)
  const s = new THREE.Shape();
  const zWind = zcf + shape.windshield * ch * 1.2;
  const bedTop = g + hB * 0.6;
  s.moveTo(zr + 0.1, g);
  if (!open) {
    // cut-outs for the wheels
    const ra = wr + 0.05;
    const phi = Math.asin(Math.max(-1, Math.min(1, (g - wr) / ra)));
    for (const zc of [axR, axF]) {
      s.lineTo(zc - ra * Math.cos(phi), g);
      s.absarc(zc, wr, ra, Math.PI - phi, phi, true);
    }
  }
  s.lineTo(zf - 0.06, g);
  // the nose: for nose = 0 an almost vertical wall (a van), for nose = 1 a long low wedge (a supercar)
  s.lineTo(zf, g + hB * (0.66 - 0.46 * nose));
  s.lineTo(Math.max(zWind + 0.16, zf - 0.04 - 0.3 * nose), g + hB * (0.95 - 0.3 * nose));
  s.lineTo(Math.max(zWind + 0.08, zf - 0.12 - 0.85 * nose), g + hB * (1 - 0.06 * nose));
  s.lineTo(zWind, sh);
  s.lineTo(zcr - 0.1, sh);
  if (bed) {
    // the bed: behind the cabin the body drops and the sides are added as separate parts
    s.lineTo(zcr - 0.2, bedTop);
    s.lineTo(zr + 0.12, bedTop);
    s.lineTo(zr, g + hB * 0.42);
  } else {
    s.lineTo(zr + 0.14, g + hB * (shape.spoiler ? 0.98 : 0.93));
    s.lineTo(zr, g + hB * 0.62);
  }
  s.closePath();
  paintGeo.push(sideExtrude(s, bodyW, 0.07));

  // ---- the raked front: the grille and the lights have to sit on the shell, not stick out of the wedge
  const noseA: [number, number] = [zf, g + hB * (0.66 - 0.46 * nose)];
  const noseB: [number, number] = [Math.max(zWind + 0.16, zf - 0.04 - 0.3 * nose), g + hB * (0.95 - 0.3 * nose)];
  const nd: [number, number] = [noseB[0] - noseA[0], noseB[1] - noseA[1]];
  const nLen = Math.hypot(nd[0], nd[1]);
  const nrm: [number, number] = [nd[1] / nLen, -nd[0] / nLen]; // the normal [z, y] out of the body
  const noseRx = -Math.atan2(nrm[1], nrm[0]);
  /** A point on the front: `t` = 0 at the bottom … 1 at the top, `out` = how far the part stands out. Returns [z, y]. */
  const noseAt = (t: number, out: number): [number, number] =>
    [noseA[0] + nd[0] * t + nrm[0] * out, noseA[1] + nd[1] * t + nrm[1] * out];

  // ---- the bonnet panel (only when it has a different colour – otherwise the bonnet is part of the body)
  if (acc.has('hood')) {
    const yA = sh, zA = zWind;
    const zB = Math.max(zWind + 0.1, zf - 0.14 - 0.85 * nose), yB = g + hB * (1 - 0.06 * nose);
    const len = Math.hypot(zB - zA, yA - yB);
    accentGeo.push(box(bodyW * 0.84, 0.05, len * 0.94, 0, (yA + yB) / 2 + 0.018, (zA + zB) / 2, Math.atan2(yA - yB, zB - zA)));
  }

  // ---- a dark spine: a wedge on the bonnet and the engine cover in the second colour (the hypercar)
  const yHood = g + hB * (1 - 0.06 * nose);
  const zHoodEnd = Math.max(zWind + 0.32, zf - 0.16 - 0.78 * nose);
  if (acc.has('spine')) {
    accentGeo.push(plate(
      [[-bodyW * 0.34, zWind - 0.05], [bodyW * 0.34, zWind - 0.05], [bodyW * 0.17, zHoodEnd], [-bodyW * 0.17, zHoodEnd]],
      (sh + yHood) / 2 - 0.012, 0.05, Math.atan2(sh - yHood, zHoodEnd - zWind), (zWind + zHoodEnd) / 2));
    if (!bed) {
      const zDeck = zr + 0.22;
      accentGeo.push(plate(
        [[-bodyW * 0.4, zcr + 0.06], [bodyW * 0.4, zcr + 0.06], [bodyW * 0.33, zDeck], [-bodyW * 0.33, zDeck]],
        sh - 0.038, 0.05));
    }
  }

  // ---- louvres on the engine cover
  if (shape.deckVents && !bed) {
    const zvF = zcr - 0.16, zvR = zr + 0.5;
    for (let k = 0; k < 3; k++) {
      const zz = zvF + (zvR - zvF) * ((k + 0.5) / 3);
      darkGeo.push(box(bodyW * 0.34, 0.05, 0.09, 0, sh + 0.02, zz, 0.42));
    }
  }

  // ---- paint: the stripes wrap around the bonnet and the tail (the same profile, only narrower and a touch bigger)
  if (livery === 'center') stripeGeo.push(sideExtrude(s, bodyW * 0.26, 0.02, 0.012));
  else if (livery === 'twin') {
    for (const sx of [-1, 1]) stripeGeo.push(sideExtrude(s, bodyW * 0.11, 0.02, 0.012, sx * bodyW * 0.1));
  } else if (livery === 'flash') {
    // a side flash across the doors
    for (const sx of [-1, 1]) {
      stripeGeo.push(boxY(0.05, hB * 0.2, (zcf - zcr) * 1.25, sx * (bodyW / 2 - 0.01), g + hB * 0.5, (zcf + zcr) / 2, 0));
      stripeGeo.push(boxY(0.05, hB * 0.3, hB * 0.5, sx * (bodyW / 2 - 0.01), g + hB * 0.62, zcr + 0.1, 0.5));
    }
  }

  // ---- flared arches
  if (flares > 0 && !open) {
    const wide = 1 + flares * 3.4;
    for (const sx of [-1, 1]) for (const zc of [axF, axR]) {
      put('flares', fender(wr + 0.1, 0.075, wide, sx * (bodyW / 2 - 0.03), wr, zc));
    }
  }

  // ---- the cabin: a glazed bubble, or an open cockpit with a roll bar
  let roofY: number;
  if (roofless) {
    roofY = sh + ch * 0.8;
    glassGeo.push(box(cw * 0.84, ch * 0.6, 0.05, 0, sh + ch * 0.28, zcf - 0.06, -0.32));
    for (const sx of [-1, 1]) {
      paintGeo.push(box(0.07, ch * 0.64, 0.07, sx * cw * 0.44, sh + ch * 0.3, zcf - 0.06));
      gunGeo.push(box(0.09, ch * 0.8, 0.09, sx * (cw / 2), sh + ch * 0.4, zcr + 0.08));
    }
    gunGeo.push(box(cw + 0.12, 0.09, 0.09, 0, sh + ch * 0.8, zcr + 0.08));
    darkGeo.push(box(cw * 0.46, ch * 0.5, 0.14, 0, sh + ch * 0.25, zcr + 0.26));          // the seat back
    darkGeo.push(box(cw * 0.52, 0.08, (zcf - zcr) * 0.5, 0, sh + 0.02, (zcf + zcr) / 2)); // vana kokpitu
  } else {
    const cs = new THREE.Shape();
    cs.moveTo(zcr - shape.rearGlass * ch * 1.5, sh - 0.03);
    cs.lineTo(zcf + shape.windshield * ch * 1.3, sh - 0.03);
    cs.lineTo(zcf, sh + ch);
    cs.lineTo(zcr, sh + ch);
    cs.closePath();
    glassGeo.push(sideExtrude(cs, cw, 0.08));
    roofY = sh + ch;
    // the roof and pillars in the car's colour
    put('roof', box(cw - 0.1, 0.06, zcf - zcr - 0.04, 0, roofY + 0.012, (zcf + zcr) / 2));
    if (livery === 'center') stripeGeo.push(box(bodyW * 0.26, 0.07, zcf - zcr - 0.02, 0, roofY + 0.014, (zcf + zcr) / 2));
    if (livery === 'twin') for (const sx of [-1, 1]) stripeGeo.push(box(bodyW * 0.11, 0.07, zcf - zcr - 0.02, sx * bodyW * 0.1, roofY + 0.014, (zcf + zcr) / 2));
    // mirrors
    for (const sx of [-1, 1]) {
      darkGeo.push(box(0.1, 0.05, 0.06, sx * (cw / 2 + 0.08), sh + 0.1, zcf + 0.06));
      put('mirrors', box(0.18, 0.09, 0.12, sx * (cw / 2 + 0.16), sh + 0.13, zcf + 0.08));
    }
    // the door line, the handle and the trim under the windows
    for (const sx of [-1, 1]) {
      darkGeo.push(box(0.03, hB * 0.42, 0.035, sx * (bodyW / 2), g + hB * 0.6, zcr + 0.06));
      darkGeo.push(box(0.04, 0.05, 0.22, sx * (bodyW / 2 + 0.01), sh - 0.15, (zcf + zcr) / 2 - 0.1));
      chromeGeo.push(box(0.035, 0.05, zcf - zcr + 0.22, sx * (cw / 2 + 0.015), sh - 0.02, (zcf + zcr) / 2));
    }
    // the interior: the dashboard and the seat backs, seen through the glass
    darkGeo.push(box(cw * 0.88, ch * 0.26, 0.1, 0, sh + ch * 0.16, zcf - 0.14));
    for (const sx of [-1, 1]) darkGeo.push(box(cw * 0.3, ch * 0.5, 0.09, sx * cw * 0.22, sh + ch * 0.3, zcr + 0.2));
  }

  // ---- korba pick-upu
  if (bed) {
    const wallH = hB * 0.38, zbR = zr + 0.12, zbF = zcr - 0.2;
    for (const sx of [-1, 1]) put('bed', box(0.1, wallH, zbF - zbR, sx * (bodyW / 2 - 0.05), bedTop + wallH / 2, (zbF + zbR) / 2));
    put('bed', box(bodyW, wallH, 0.1, 0, bedTop + wallH / 2, zbR));
    darkGeo.push(box(bodyW - 0.22, 0.05, zbF - zbR, 0, bedTop + 0.03, (zbF + zbR) / 2));
  }

  // ---- spodek, maska, prahy
  // filling the wheel wells: only as tall as needed to cover the cut-outs – otherwise it would break through the wedge nose
  const fz0 = axR - wr - 0.12, fz1 = axF + wr + 0.12;
  const fillTop = Math.min(g + hB - 0.08, wr + 0.16);
  darkGeo.push(box(bodyW - 0.5, fillTop - g, fz1 - fz0, 0, (g + fillTop) / 2, (fz0 + fz1) / 2));
  const [mz, my] = noseAt(0.34, 0.01);
  darkGeo.push(box(bodyW * 0.56, Math.min(hB * 0.26, nLen * 0.5), 0.08, 0, my, mz, noseRx)); // maska
  for (let i = 0; i < 3; i++) {
    const [lz, ly] = noseAt(0.26 + i * 0.08, 0.04);
    chromeGeo.push(box(bodyW * 0.44, 0.025, 0.05, 0, ly, lz, noseRx)); // the grille slats
  }
  if (!open) {
    const skirt = axF - axR - 2 * (wr + 0.12);
    for (const sx of [-1, 1]) putLow(box(0.09, hB * 0.22, skirt, sx * (bodyW / 2), g + hB * 0.1, (axF + axR) / 2));
  }
  darkGeo.push(box(bodyW * 0.34, hB * 0.2, 0.06, 0, g + hB * 0.6, zr + 0.01)); // the panel between the rear lights

  // ---- side intakes ahead of the rear wheels
  if (shape.intakes) {
    for (const sx of [-1, 1]) {
      const zi = axR + wr + 0.42;
      darkGeo.push(box(0.09, hB * 0.3, 0.5, sx * (bodyW / 2 - 0.02), g + hB * 0.5, zi));
      for (let k = 0; k < 3; k++) chromeGeo.push(box(0.05, 0.03, 0.42, sx * (bodyW / 2 + 0.01), g + hB * (0.42 + k * 0.08), zi));
    }
  }

  // ---- the bonnet scoop / supercharger
  const zHood = (zWind + zf) / 2;
  if (shape.scoop === 1) {
    darkGeo.push(box(bodyW * 0.34, 0.09, 0.42, 0, sh - 0.02, zHood, -0.1));
    paintGeo.push(box(bodyW * 0.42, 0.07, 0.5, 0, sh - 0.06, zHood, -0.1));
  } else if (shape.scoop === 2) {
    // a supercharger sticking out of the bonnet (hot rod)
    const hy = g + hB * 0.95;
    darkGeo.push(box(bodyW * 0.46, 0.26, 0.6, 0, hy + 0.12, zHood));
    chromeGeo.push(box(bodyW * 0.5, 0.08, 0.5, 0, hy + 0.28, zHood));
    for (const sx of [-1, 1]) chromeGeo.push(cyl(0.11, 0.26, sx * bodyW * 0.14, hy + 0.42, zHood, 'y', 10));
  }

  // ---- splitter a difuzor
  if (shape.splitter) {
    putLow(box(bodyW * 0.99, 0.05, 0.36, 0, g + 0.03, zf - 0.16));
    for (const sx of [-1, 1]) darkGeo.push(box(0.05, hB * 0.3, 0.3, sx * bodyW * 0.5, g + hB * 0.17, zf - 0.2));
    putLow(box(bodyW * 0.92, hB * 0.22, 0.3, 0, g + hB * 0.12, zr + 0.16));
    for (let k = -1.5; k <= 1.5; k++) darkGeo.push(box(0.05, hB * 0.26, 0.34, k * bodyW * 0.17, g + hB * 0.14, zr + 0.14));
  } else {
    putLow(box(bodyW * 0.96, 0.08, 0.34, 0, g + 0.02, zf - 0.1)); // the front splitter
    putLow(box(bodyW * 0.9, 0.1, 0.2, 0, g + 0.05, zr + 0.08));   // difuzor
  }

  // ---- exhausts
  if (shape.sideExhaust) {
    // a chrome pipe along the sill: the pipe, the silencer, the tip and the clamps
    const zA = axF - wr - 0.22, zB = axR + wr + 0.18, len = Math.max(0.8, zA - zB), zc = (zA + zB) / 2;
    for (const sx of [-1, 1]) {
      const ex = sx * (bodyW / 2 + 0.035), ey = g + hB * 0.26;
      chromeGeo.push(cyl(0.05, len, ex, ey, zc, 'z', 10));
      chromeGeo.push(box(0.15, 0.17, len * 0.42, ex + sx * 0.012, ey, zc - len * 0.08));
      chromeGeo.push(cyl(0.075, 0.2, ex, ey, zB + 0.02, 'z', 10));
      for (const t of [0.26, 0.74]) gunGeo.push(box(0.17, 0.055, 0.05, ex, ey, zB + len * t));
    }
  } else {
    const quad = shape.spoiler >= 2;
    for (const sx of [-1, 1]) {
      if (quad) {
        chromeGeo.push(cyl(0.055, 0.28, sx * (bodyW * 0.2), g + 0.12, zr + 0.02, 'z', 8));
        chromeGeo.push(cyl(0.055, 0.28, sx * (bodyW * 0.32), g + 0.12, zr + 0.02, 'z', 8));
      } else chromeGeo.push(cyl(0.065, 0.3, sx * bodyW * 0.28, g + 0.1, zr + 0.02, 'z', 8));
    }
  }

  // ---- the rear wing
  if (shape.spoiler === 1) {
    // a lip on the boot lid
    put('wing', box(bodyW * 0.92, 0.07, 0.26, 0, sh + 0.06, zr + 0.2, -0.3));
  } else if (shape.spoiler === 4) {
    // a tall straight wing on two posts – the hypercar
    const wd = 0.46, wy = sh + 0.33, wz = zr + 0.74;
    put('wing', box(bodyW * 1.0, 0.05, wd, 0, wy, wz, 0.13));
    put('wing', box(bodyW * 1.0, 0.09, 0.05, 0, wy + 0.045, wz - wd * 0.48, 0.13)); // the trailing edge
    for (const sx of [-1, 1]) {
      gunGeo.push(box(0.055, 0.34, 0.2, sx * bodyW * 0.29, sh + 0.17, wz + 0.03)); // stojka
      gunGeo.push(box(0.03, 0.19, wd + 0.06, sx * bodyW * 0.5, wy + 0.05, wz));    // the end plate
    }
  } else if (shape.spoiler >= 2) {
    const swan = shape.spoiler === 3;
    // a formula car carries its wing high, a hypercar low and elegantly, a tuner the highest it can
    const wingH = swan ? (open ? 0.72 : 0.3) : 0.5;
    const wingD = swan ? 0.5 : 0.44;
    const wy = sh + wingH, wz = zr + 0.24;
    put('wing', box(bodyW * (swan ? 1.06 : 0.96), 0.06, wingD, 0, wy, wz, -0.17));
    for (const sx of [-1, 1]) {
      if (swan) {
        // swan necks: a mount from above, cranked
        darkGeo.push(box(0.06, wingH * 0.6, 0.12, sx * bodyW * 0.3, wy - wingH * 0.3, wz + 0.1));
        darkGeo.push(box(0.06, 0.12, 0.34, sx * bodyW * 0.3, wy - wingH * 0.58, wz + 0.22, 0.5));
        put('wing', box(0.05, 0.3, wingD, sx * bodyW * 0.53, wy + 0.1, wz)); // the end plate
      } else {
        darkGeo.push(box(0.07, wingH, 0.22, sx * bodyW * 0.33, sh + wingH / 2, wz));
      }
    }
  }

  // ---- the spine on the roof running down onto the engine cover
  if (shape.roofScoop && !roofless && !bed) {
    darkGeo.push(box(cw * 0.15, 0.06, zcf - zcr - 0.24, 0, roofY + 0.035, (zcf + zcr) / 2 - 0.05));
    darkGeo.push(box(cw * 0.13, 0.06, 0.5, 0, roofY - 0.08, zcr - 0.21, -0.44));
  }

  // ---- lights
  const ry = g + hB * 0.62;
  if (lights === 'strip') {
    const [lz, ly] = noseAt(0.62, 0.015);
    frontGeo.push(box(bodyW * 0.86, hB * 0.08, 0.09, 0, ly, lz, noseRx));
    rearGeo.push(box(bodyW * 0.9, hB * 0.09, 0.08, 0, ry, zr + 0.02));
  } else if (lights === 'round' || lights === 'quad') {
    const n = lights === 'quad' ? 2 : 1;
    const lr = hB * (lights === 'quad' ? 0.11 : 0.15);
    const [lz, ly] = noseAt(0.5, 0.0);
    for (const sx of [-1, 1]) for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * lr * 2.4;
      frontGeo.push(cyl(lr, 0.1, sx * (bodyW * 0.3) + off, ly, lz + 0.03, 'z', 12));
      chromeGeo.push(cyl(lr * 1.22, 0.06, sx * (bodyW * 0.3) + off, ly, lz, 'z', 12));
      rearGeo.push(cyl(lr * 0.85, 0.08, sx * (bodyW * 0.3) + off, ry, zr + 0.02, 'z', 12));
    }
  } else {
    const [lz, ly] = noseAt(0.56, 0.015);
    for (const sx of [-1, 1]) {
      frontGeo.push(box(bodyW * 0.24, Math.min(hB * 0.14, nLen * 0.3), 0.12, sx * bodyW * 0.33, ly, lz, noseRx));
      rearGeo.push(box(bodyW * 0.27, hB * 0.15, 0.12, sx * bodyW * 0.31, ry, zr + 0.03));
    }
  }
  const plateGeo = [box(0.46, 0.13, 0.03, 0, g + hB * 0.42, zr - 0.02)];

  // ---- weapons: either two machine guns on the bonnet, or two lasers on the doors
  const gz = Math.min(zf - 0.75, zWind + 0.75);
  const laserGeo: THREE.BufferGeometry[] = [];
  /** where the weapon's muzzle is (in body coordinates) – the beams and flashes are drawn from here */
  const muzzles: THREE.Vector3[] = [];
  /** the spinning barrel bundles (minigun) – added to the body only when the meshes are built */
  const gunSpins: THREE.Group[] = [];
  /** where the hook rope flies out from (only when the car carries a hook) */
  let hookMuzzle: THREE.Vector3 | null = null;
  if (gun?.mount === 'side') {
    // a laser cannon bolted onto the outside of the door – it ends just behind the front wheel, pointing forward
    const zF = axF - wr - 0.28;
    const zR = Math.max(axR + wr + 0.12, zF - 1.15);
    const len = Math.max(0.6, zF - zR);
    const py = g + hB * 0.46;
    const ps = Math.min(1.3, Math.max(0.8, bodyW / 2.1)); // a smaller cannon on a formula car, a bigger one on a truck
    const px = bodyW / 2 + 0.085 * ps;
    for (const sx of [-1, 1]) {
      const x = sx * px;
      // two mounts into the body
      for (const t of [0.22, 0.68]) {
        const bz = zR + len * t;
        darkGeo.push(box(0.14 * ps, 0.13 * ps, 0.11 * ps, sx * (bodyW / 2 - 0.03), py, bz));
        gunGeo.push(box(0.13 * ps, 0.17 * ps, 0.1 * ps, sx * (bodyW / 2 + 0.04 * ps), py, bz));
      }
      chromeGeo.push(box(0.17 * ps, 0.19 * ps, len * 0.46, x, py, zR + len * 0.23));            // the cannon body
      darkGeo.push(box(0.185 * ps, 0.055 * ps, len * 0.32, x, py + 0.095 * ps, zR + len * 0.2)); // cooling fins
      darkGeo.push(box(0.19 * ps, 0.08 * ps, 0.06, x, py - 0.085 * ps, zR + len * 0.08));        // patka vzadu
      laserGeo.push(box(0.05 * ps, 0.045 * ps, len * 0.36, x + sx * 0.072 * ps, py + 0.075 * ps, zR + len * 0.2)); // the glowing strip
      chromeGeo.push(cyl(0.058 * ps, len * 0.58, x, py, zR + len * 0.72, 'z', 10));              // the barrel
      for (const t of [0.47, 0.78]) gunGeo.push(cyl(0.085 * ps, 0.055 * ps, x, py, zR + len * t, 'z', 12)); // the collars
      laserGeo.push(cyl(0.072 * ps, 0.045 * ps, x, py, zR + len * 0.63, 'z', 12));               // the light ring
      gunGeo.push(cyl(0.062 * ps, 0.16 * ps, x, py, zF - 0.07, 'z', 12, 0.095 * ps));            // the muzzle tapers forward
      laserGeo.push(cyl(0.052 * ps, 0.11 * ps, x, py, zF + 0.015, 'z', 12));                     // the glowing lens
      muzzles.push(new THREE.Vector3(x, py, zF + 0.06));
    }
  } else if (gun?.kind === 'emp') {
    // the EMP transmitter: one piece in the middle of the bonnet, a funnel with a glowing core and a cage at the back
    const R = 0.17, gy = sh + 0.085, z0 = gz - 0.22;
    gunGeo.push(box(0.26, 0.12, 0.2, 0, gy - 0.07, z0 - 0.04));                 // patka do kapoty
    darkGeo.push(cyl(R * 0.95, 0.07, 0, gy, z0 - 0.02, 'z', 14));               // the rear cover
    gunGeo.push(cyl(R * 0.55, 0.42, 0, gy, z0 + 0.3, 'z', 14, R));              // the funnel
    darkGeo.push(cyl(R * 1.02, 0.05, 0, gy, z0 + 0.12, 'z', 14));               // the hoop
    laserGeo.push(cyl(R * 0.4, 0.5, 0, gy, z0 + 0.3, 'z', 12));                 // the core (glows with charge)
    laserGeo.push(cyl(R * 0.62, 0.04, 0, gy, z0 + 0.53, 'z', 14));              // the glowing face
    chromeGeo.push(cyl(R * 0.72, 0.07, 0, gy, z0 + 0.5, 'z', 14, R * 0.8));     // the muzzle
    // the cage at the back suggested by six nodes around the rim
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      gunGeo.push(box(0.05, 0.05, 0.07, Math.sin(a) * R, gy + Math.cos(a) * R, z0 - 0.02));
    }
    muzzles.push(new THREE.Vector3(0, gy, z0 + 0.56));
  } else if (gun?.kind === 'smoke') {
    // the smoke dispenser: two short, wide canister mortars standing on the bonnet. They point up and
    // back, because the canisters are lobbed over the car and land behind it – nothing is aimed here.
    for (const sx of [-1, 1]) {
      const gx = sx * bodyW * 0.25, gy = sh + 0.01, z0 = gz - 0.08;
      gunGeo.push(box(0.22, 0.09, 0.3, gx, gy, z0));                            // the base plate on the bonnet
      darkGeo.push(cyl(0.082, 0.3, gx, gy + 0.16, z0, 'y', 12));                 // the tube
      for (const t of [0.09, 0.22]) gunGeo.push(cyl(0.095, 0.03, gx, gy + t, z0, 'y', 12)); // the bands
      chromeGeo.push(cyl(0.1, 0.045, gx, gy + 0.31, z0, 'y', 12, 0.085));        // the mouth, flared out
      laserGeo.push(cyl(0.07, 0.025, gx, gy + 0.295, z0, 'y', 12));              // the charge glowing inside
      gunGeo.push(box(0.18, 0.14, 0.13, gx, gy + 0.07, z0 - 0.21));              // the canister magazine behind
      darkGeo.push(box(0.19, 0.04, 0.14, gx, gy + 0.15, z0 - 0.21));             // its lid
    }
    muzzles.push(new THREE.Vector3(0, sh + 0.33, gz));
  } else if ((gun?.shape.barrels ?? 1) > 1) {
    // a rotary minigun on the bonnet – the same piece you see in the weapon picker
    const nb = gun!.shape.barrels!;
    const r = 0.018, rr = r * 2.4, cage = r * 3.6, len = 0.52;
    for (const sx of [-1, 1]) {
      const gx = sx * bodyW * 0.27, gy = sh + 0.055, z0 = gz - 0.1;
      const zF = z0 + 0.16; // the face of the housing, the barrels grow from here
      gunGeo.push(box(cage * 2.3, cage * 2.2, 0.32, gx, gy, z0));                    // the housing with the gearbox
      gunGeo.push(box(cage * 1.15, 0.025, 0.22, gx, gy + cage * 1.3, z0));           // madlo navrchu
      darkGeo.push(box(0.1, 0.12, 0.14, gx, gy - cage * 1.55, z0 - 0.02));           // the mount into the bonnet
      darkGeo.push(cyl(cage * 0.55, 0.08, gx, gy, z0 - 0.19, 'z', 8));               // the little motor at the back
      chromeGeo.push(cyl(cage * 0.95, 0.13, gx, gy, zF - 0.05, 'z', 12));            // kryt rotoru
      for (const t of [0.12, 0.52, 0.92]) gunGeo.push(cyl(cage, 0.035, gx, gy, zF + len * t, 'z', 12)); // the bundle collars
      // the barrel bundle is a separate group so it can be spun while firing
      const spin = new THREE.Group();
      spin.position.set(gx, gy, zF);
      const bars: THREE.BufferGeometry[] = [];
      for (let i = 0; i < nb; i++) {
        const a = (i / nb) * Math.PI * 2;
        bars.push(cyl(r, len, Math.cos(a) * rr, Math.sin(a) * rr, len / 2, 'z', 6));
      }
      const bundle = merged(bars, chromeMat, false);
      if (bundle) spin.add(bundle);
      gunSpins.push(spin);
      muzzles.push(new THREE.Vector3(gx, gy, zF + len + 0.04));
    }
  } else {
    for (const sx of [-1, 1]) {
      const gx = sx * bodyW * 0.27;
      gunGeo.push(box(0.14, 0.09, 0.34, gx, sh - 0.01, gz - 0.12));
      gunGeo.push(box(0.15, 0.035, 0.05, gx, sh + 0.035, gz + 0.06)); // the barrel collar
      for (const [ox, oy] of [[-0.032, 0], [0.032, 0], [0, 0.05]] as [number, number][]) {
        gunGeo.push(cyl(0.019, 0.52, gx + ox, sh + 0.02 + oy, gz + 0.26, 'z', 6));
      }
      chromeGeo.push(cyl(0.046, 0.08, gx, sh + 0.035, gz + 0.5, 'z', 8)); // the muzzle
      muzzles.push(new THREE.Vector3(gx, sh + 0.035, gz + 0.56));
    }
  }
  // the muzzles are stored left to right, so they match the order of the beams in the simulation
  muzzles.sort((a, b) => a.x - b.x);

  // ---- the hook launcher: it sits on the right of the bonnet, tube forward
  if (sec?.id === 'hook') {
    // the body points along +Z, so the driver's right-hand side is −X
    const hx = -bodyW * 0.3, hy = sh + 0.075, hz = gz - 0.16;
    gunGeo.push(box(0.2, 0.15, 0.32, hx, hy, hz));                          // the winch
    darkGeo.push(box(0.21, 0.04, 0.33, hx, hy + 0.09, hz));                 // the winch cover
    for (const sx of [-1, 1]) darkGeo.push(cyl(0.065, 0.03, hx + sx * 0.1, hy + 0.01, hz, 'x', 10)); // the spools on the sides
    darkGeo.push(box(0.14, 0.1, 0.1, hx, hy - 0.09, hz + 0.02));            // the foot into the bonnet
    gunGeo.push(cyl(0.055, 0.42, hx, hy + 0.03, hz + 0.3, 'z', 10));        // the guide tube
    chromeGeo.push(cyl(0.07, 0.07, hx, hy + 0.03, hz + 0.5, 'z', 10));      // the muzzle
    // the hook waits lodged in the tube; the rope is drawn from here
    chromeGeo.push(cyl(0.028, 0.14, hx, hy + 0.03, hz + 0.58, 'z', 8));
    hookMuzzle = new THREE.Vector3(hx, hy + 0.03, hz + 0.56);
  }

  // ---- off-road kit
  if (shape.rugged) {
    gunGeo.push(box(bodyW * 0.8, 0.07, 0.07, 0, g + hB * 0.75, zf + 0.12));
    gunGeo.push(box(bodyW * 0.8, 0.07, 0.07, 0, g + hB * 0.3, zf + 0.12));
    for (const sx of [-1, 1]) gunGeo.push(box(0.07, hB * 0.55, 0.07, sx * bodyW * 0.3, g + hB * 0.52, zf + 0.12));
    if (!roofless) {
      for (const sx of [-1, 1]) gunGeo.push(box(0.08, ch + 0.2, 0.08, sx * (cw / 2 + 0.02), sh + (ch + 0.2) / 2, zcr - 0.12));
      gunGeo.push(box(cw + 0.12, 0.08, 0.08, 0, sh + ch + 0.2, zcr - 0.12));
    }
  }
  if (shape.rugged && !open && !roofless) {
    for (let i = -1.5; i <= 1.5; i++) frontGeo.push(box(0.2, 0.12, 0.1, i * 0.3, roofY + 0.12, zcf - 0.1)); // the light bar
    gunGeo.push(box(1.3, 0.05, 0.1, 0, roofY + 0.05, zcf - 0.12));
  }
  if (shape.spare) {
    const sr = wr * 0.9;
    const sz = bed ? zcr - 0.42 : zr - 0.14;
    const sy = bed ? bedTop + sr : g + hB * 0.58;
    darkGeo.push(cyl(sr, 0.22, 0, sy, sz, 'z', 16));
    gunGeo.push(cyl(sr * 0.45, 0.26, 0, sy, sz, 'z', 10));
  }
  if (open) {
    // buggy / formula: the axles and little arches over the wheels
    for (const zc of [axF, axR]) {
      darkGeo.push(cyl(0.06, W - 0.2, 0, wr, zc, 'x', 6));
      for (const sx of [-1, 1]) put('flares', box(ww + 0.06, 0.05, wr * 1.5, sx * (W / 2 - ww / 2), wr * 2 + 0.08, zc));
    }
  }

  // ---------------------------------------------------------------- materials and assembly
  // the paint finish – from matte military to the pearl of a hypercar
  const F = {
    gloss: { metalness: 0.65, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.06 },
    matte: { metalness: 0.12, roughness: 0.8, clearcoat: 0.15, clearcoatRoughness: 0.6 },
    metallic: { metalness: 0.92, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.04 },
    pearl: { metalness: 0.45, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.02 },
  }[shape.finish ?? 'gloss'];
  const paint = new THREE.MeshPhysicalMaterial({ color, ...F });
  const accentHex = shape.accentColor ?? new THREE.Color(color).multiplyScalar(0.3).getHex();
  const accent = new THREE.MeshPhysicalMaterial({ color: accentHex, ...F });
  const caliper = new THREE.MeshStandardMaterial({ color: shape.caliperColor ?? 0xc0392b, metalness: 0.5, roughness: 0.35 });
  const pc = new THREE.Color(color);
  const light = 0.3 * pc.r + 0.6 * pc.g + 0.1 * pc.b > 0.45;
  const stripe = new THREE.MeshStandardMaterial({ color: shape.liveryColor ?? (light ? 0x16171b : 0xf4f4f0), metalness: 0.3, roughness: 0.4 });
  const rim = new THREE.MeshStandardMaterial({ color: shape.rimColor ?? 0xd4d9e2, metalness: 0.85, roughness: 0.3 });
  const frontLights = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff0c8, emissiveIntensity: 2.2, roughness: 0.3 });
  const rearLights = new THREE.MeshStandardMaterial({ color: 0x5a0808, emissive: 0xff1010, emissiveIntensity: 1.4, roughness: 0.3 });
  // the glowing parts of the weapon (the laser lenses) – exactly the colour of its rounds, unlit
  const laserMat = new THREE.MeshBasicMaterial({ color: gun?.color ?? 0x6ff0ff, toneMapped: false });

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  for (const [list, mat, shadow] of [
    [paintGeo, paint, true], [accentGeo, accent, true], [stripeGeo, stripe, false], [plateGeo, plateMat, false], [glassGeo, glassMat, true],
    [darkGeo, darkMat, true], [chromeGeo, chromeMat, false], [gunGeo, gunMat, true],
    [frontGeo, frontLights, false], [rearGeo, rearLights, false], [laserGeo, laserMat, false],
  ] as [THREE.BufferGeometry[], THREE.Material, boolean][]) {
    const m = merged(list, mat, shadow);
    if (m) body.add(m);
  }
  for (const sp of gunSpins) body.add(sp);

  // ---- spoked wheels
  const spokes = shape.rimSpokes ?? 5;
  const spokeTh = wr * Math.min(0.17, 1.5 / spokes); // many spokes = thin ones
  const tireGeo = mergeGeometries([cyl(wr, ww, 0, 0, 0, 'x', 20)])!;
  const rimParts = [cyl(wr * 0.52, ww + 0.02, 0, 0, 0, 'x', 16)];
  for (let i = 0; i < spokes; i++) rimParts.push(spoke(ww + 0.03, wr * 0.86, spokeTh, (i / spokes) * Math.PI * 2));
  const rimGeo = mergeGeometries(rimParts)!;
  // the hub, the inside of the rim and the brake disc (seen between the spokes)
  const hubGeo = mergeGeometries([
    cyl(wr * 0.22, ww + 0.06, 0, 0, 0, 'x', 10),
    cyl(wr * 0.9, ww * 0.5, 0, 0, 0, 'x', 16),
    cyl(wr * 0.66, ww * 0.26, 0, 0, 0, 'x', 20),
  ])!;
  const caliperGeo = box(ww * 0.42, wr * 0.52, wr * 0.26, 0, wr * 0.42, -wr * 0.34);
  const capGeo = shape.rimCap ? cyl(wr * 0.25, ww + 0.1, 0, 0, 0, 'x', 14) : null;
  const wheels: THREE.Group[] = [];
  const spins: THREE.Object3D[] = [];
  const wx = W / 2 - ww / 2 + (open ? 0 : 0.03);
  for (const [sx, az] of [[1, axF], [-1, axF], [1, axR], [-1, axR]] as [number, number][]) {
    const wgroup = new THREE.Group();
    wgroup.position.set(sx * wx, wr, az);
    const spin = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spin.add(tire, new THREE.Mesh(hubGeo, hubMat), new THREE.Mesh(rimGeo, rim));
    if (capGeo) spin.add(new THREE.Mesh(capGeo, paint)); // the cap in the car's colour
    wgroup.add(spin, new THREE.Mesh(caliperGeo, caliper)); // the caliper does not spin with the wheel
    root.add(wgroup);
    wheels.push(wgroup);
    spins.push(spin);
  }

  return {
    root, body, wheels, spins, paint, accent, caliper, stripe, rim, rearLights, frontLights,
    laser: laserMat, muzzles, gunSpins, hookMuzzle, color, shape, shoulder: sh, roofY,
  };
}

export function setWrecked(v: CarVisual, wrecked: boolean) {
  if (wrecked) {
    v.paint.color.setHex(0x161616);
    v.paint.roughness = 0.95; v.paint.clearcoat = 0; v.paint.metalness = 0.2;
    v.accent.userData.c ??= v.accent.color.getHex();
    v.accent.color.setHex(0x101010);
    v.accent.roughness = 0.95; v.accent.clearcoat = 0; v.accent.metalness = 0.2;
    v.stripe.userData.c ??= v.stripe.color.getHex();
    v.stripe.color.setHex(0x1d1d1d);
    v.frontLights.emissiveIntensity = 0;
    v.rearLights.emissiveIntensity = 0;
  } else {
    v.paint.color.setHex(v.color);
    v.paint.roughness = 0.42; v.paint.clearcoat = 1; v.paint.metalness = 0.65;
    if (v.accent.userData.c !== undefined) v.accent.color.setHex(v.accent.userData.c);
    v.accent.roughness = v.paint.roughness; v.accent.clearcoat = 1; v.accent.metalness = v.paint.metalness;
    if (v.stripe.userData.c !== undefined) v.stripe.color.setHex(v.stripe.userData.c);
    v.frontLights.emissiveIntensity = 2.2;
    v.rearLights.emissiveIntensity = 1.4;
  }
}

export function disposeCar(v: CarVisual) {
  v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.geometry.dispose();
  });
  v.paint.dispose(); v.accent.dispose(); v.caliper.dispose(); v.stripe.dispose(); v.rim.dispose();
  v.frontLights.dispose(); v.rearLights.dispose(); v.laser.dispose();
}
