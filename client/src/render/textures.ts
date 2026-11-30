/**
 * Procedural textures drawn into a canvas – the game needs no image files at all.
 */
import * as THREE from 'three';
import { mulberry } from '../game/sim';
import type { ThemeId } from '../game/track';
import type { PickupKind } from '../game/sim';
import type { SecKind } from '../game/secondary';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}

function tex(c: HTMLCanvasElement, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, rnd: () => number, light: number, dark: number, size = 2) {
  for (let i = 0; i < n; i++) {
    const v = rnd();
    g.fillStyle = v > 0.5 ? `rgba(255,255,255,${light * rnd()})` : `rgba(0,0,0,${dark * rnd()})`;
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * size, 1 + rnd() * size);
  }
}

/**
 * The roadway across the whole width of the corridor (from guardrail to guardrail):
 * verge | kerb | white line | asphalt with a dashed centre line | …
 * shoulderFrac = what share of the width the verge takes on each side.
 */
export function roadTexture(theme: ThemeId, shoulderFrac: number, lanes = 2): THREE.CanvasTexture {
  const W = 512, H = 512;
  const [c, g] = canvas(W, H);
  const rnd = mulberry(7);
  const asphalt = theme === 'city' ? '#23252c' : theme === 'desert' ? '#3a3531' : theme === 'airport' ? '#26282c' : theme === 'island' ? '#3c3a35' : '#34363a';
  g.fillStyle = asphalt;
  g.fillRect(0, 0, W, H);
  speckle(g, W, H, 9000, rnd, 0.09, 0.22);
  // worn tyre tracks
  for (const u of [0.3, 0.42, 0.58, 0.7]) {
    const gr = g.createLinearGradient(u * W - 22, 0, u * W + 22, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.16)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(u * W - 22, 0, 44, H);
  }
  // praskliny
  g.strokeStyle = 'rgba(0,0,0,0.3)';
  g.lineWidth = 1;
  for (let i = 0; i < 9; i++) {
    g.beginPath();
    let x = rnd() * W, y = rnd() * H;
    g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (rnd() - 0.5) * 50; y += (rnd() - 0.5) * 50; g.lineTo(x, y); }
    g.stroke();
  }
  const sh = shoulderFrac * W;
  const curb = sh * 0.62;
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 0 : W - sh;
    // the verge (gravel / concrete)
    g.fillStyle = theme === 'city' ? '#3b3e48' : theme === 'desert' ? '#8a6a48' : theme === 'airport' ? '#63645f' : '#5b5a4c';
    g.fillRect(x0, 0, sh, H);
    // the kerb: red and white (yellow and black in the city, yellow and black at the airport)
    const cx = side === 0 ? sh - curb : W - sh;
    const colors = theme === 'city' ? ['#f4c21a', '#17181c'] : theme === 'airport' ? ['#d8b437', '#24241f'] : ['#d92b2b', '#f1f1f1'];
    for (let k = 0; k < 4; k++) {
      g.fillStyle = colors[k % 2];
      g.fillRect(cx, (k * H) / 4, curb, H / 4);
    }
    // the white edge line
    g.fillStyle = 'rgba(240,240,235,0.92)';
    g.fillRect(side === 0 ? sh + 6 : W - sh - 14, 0, 8, H);
  }
  // dashed lines between the lanes (with lanes = 2 this comes out as exactly a centre line)
  g.fillStyle = theme === 'city' ? 'rgba(255,214,70,0.95)' : 'rgba(240,240,235,0.9)';
  const inner = W - 2 * sh;
  for (let k = 1; k < Math.max(2, Math.round(lanes)); k++) {
    g.fillRect(sh + (inner * k) / Math.max(2, Math.round(lanes)) - 4, 0, 8, H * 0.5);
  }
  speckle(g, W, H, 2500, rnd, 0.05, 0.12);
  return tex(c);
}

/** The edge of an asphalt tile on the test ground in metres (the ground shifts by it, so the area feels endless). */
export const PAD_TILE = 80;

export function groundTexture(theme: ThemeId): THREE.CanvasTexture {
  const S = 512;
  const [c, g] = canvas(S, S);
  const rnd = mulberry(21);
  const base = theme === 'desert' ? '#b9824f' : theme === 'city' ? '#1a1c22' : theme === 'airport' ? '#191c1f' : theme === 'island' ? '#d9c79a' : '#3f6b32';
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  const blobs = theme === 'desert' ? ['#c9955d', '#a8703f', '#d0a070'] : theme === 'city' ? ['#20232b', '#15171c', '#262a33'] : theme === 'airport' ? ['#20242a', '#131619', '#2a2e33'] : ['#4a7a38', '#35602b', '#5a8a3e'];
  for (let i = 0; i < 260; i++) {
    g.fillStyle = blobs[i % blobs.length];
    g.globalAlpha = 0.25 + rnd() * 0.3;
    g.beginPath();
    g.ellipse(rnd() * S, rnd() * S, 8 + rnd() * 40, 6 + rnd() * 26, rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  speckle(g, S, S, 14000, rnd, 0.1, 0.16);
  if (theme === 'city' || theme === 'airport') {
    // paving / the joints of concrete slabs
    g.strokeStyle = theme === 'city' ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.035)';
    for (let i = 0; i <= 8; i++) {
      g.beginPath(); g.moveTo((i * S) / 8, 0); g.lineTo((i * S) / 8, S); g.stroke();
      g.beginPath(); g.moveTo(0, (i * S) / 8); g.lineTo(S, (i * S) / 8); g.stroke();
    }
  }
  return tex(c);
}

/**
 * The test ground: asphalt with dashed lines across the whole area (endless lanes).
 * A tile is 80 m: a lane 8 m, a dash 4 m + a 6 m gap – both divide 80 exactly, so the joins are invisible.
 */
export function padTexture(): THREE.CanvasTexture {
  const S = 1024, M = S / PAD_TILE; // pixels per metre
  const [c, g] = canvas(S, S);
  const rnd = mulberry(33);
  g.fillStyle = '#34373e';
  g.fillRect(0, 0, S, S);
  speckle(g, S, S, 26000, rnd, 0.08, 0.2);
  // cracks and blotchy patches, so the asphalt is not just a surface
  g.globalAlpha = 0.5;
  for (let i = 0; i < 70; i++) {
    g.fillStyle = rnd() > 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.035)';
    g.beginPath();
    g.ellipse(rnd() * S, rnd() * S, 20 + rnd() * 90, 14 + rnd() * 60, rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  g.strokeStyle = 'rgba(0,0,0,0.3)';
  g.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) {
    g.beginPath();
    let x = rnd() * S, y = rnd() * S;
    g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (rnd() - 0.5) * 90; y += (rnd() - 0.5) * 90; g.lineTo(x, y); }
    g.stroke();
  }
  // lines between the lanes (horizontal = along the straights); every fifth one is solid, so you can see where you are going
  const lane = 8 * M, dash = 4 * M, gap = 6 * M, th = Math.max(2, 0.22 * M);
  for (let k = 0; k * lane <= S; k++) {
    const y = k * lane - th / 2;
    const solid = k % 5 === 0;
    g.fillStyle = solid ? 'rgba(245,245,238,0.75)' : 'rgba(240,240,235,0.9)';
    if (solid) g.fillRect(0, y, S, th);
    else for (let x = 0; x < S; x += dash + gap) g.fillRect(x, y, dash, th);
  }
  return tex(c);
}

/** A guardrail – concrete blocks with a coloured stripe. */
export function wallTexture(theme: ThemeId): THREE.CanvasTexture {
  const W = 256, H = 64;
  const [c, g] = canvas(W, H);
  const rnd = mulberry(5);
  g.fillStyle = theme === 'city' ? '#2c2f3a' : theme === 'airport' ? '#7f7e76' : '#b9b6ad';
  g.fillRect(0, 0, W, H);
  speckle(g, W, H, 1500, rnd, 0.12, 0.2);
  const colors = theme === 'city' ? ['#11131a', '#11131a'] : theme === 'desert' ? ['#d9412b', '#f2efe6'] : theme === 'airport' ? ['#d8b437', '#26251f'] : theme === 'island' ? ['#17a39b', '#f4eddc'] : ['#1f6fd6', '#f2efe6'];
  g.fillStyle = colors[0]; g.fillRect(0, 8, W / 2, 26);
  g.fillStyle = colors[1]; g.fillRect(W / 2, 8, W / 2, 26);
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.fillRect(0, 0, 3, H); g.fillRect(W / 2, 0, 3, H);
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(0, H - 8, W, 8);
  return tex(c);
}

/**
 * The wall of a garage corridor: light blocks on top, a dark plinth and a yellow stripe at the floor.
 * The texture repeats along the wall; up in the map is the top of the image.
 */
export function garageWallTexture(): THREE.CanvasTexture {
  const W = 256, H = 256;
  const [c, g] = canvas(W, H);
  const rnd = mulberry(13);
  g.fillStyle = '#a9a190';
  g.fillRect(0, 0, W, H);
  // blocks only in the upper part (the lower band is the dark plinth)
  const bh = 24;
  for (let row = 0; row * bh < H * 0.62; row++) {
    const off = row % 2 ? 42 : 0;
    for (let x = -42 + off; x < W; x += 84) {
      const v = 175 + rnd() * 40;
      g.fillStyle = `rgb(${v | 0},${(v * 0.96) | 0},${(v * 0.86) | 0})`;
      g.fillRect(x + 1, row * bh + 1, 82, bh - 2);
    }
  }
  g.strokeStyle = 'rgba(52,48,40,0.35)';
  g.lineWidth = 1;
  for (let y = 0; y <= H * 0.62; y += bh) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  // the dark plinth with smears
  const dark = H * 0.6;
  g.fillStyle = '#2a2d33';
  g.fillRect(0, dark, W, H - dark);
  for (let i = 0; i < 300; i++) {
    g.fillStyle = `rgba(0,0,0,${0.1 + rnd() * 0.25})`;
    g.fillRect(rnd() * W, dark + rnd() * (H - dark), 2 + rnd() * 16, 1 + rnd() * 8);
  }
  // the yellow stripe at the floor
  g.fillStyle = '#d8b437';
  g.fillRect(0, H - 9, W, 6);
  g.fillStyle = 'rgba(0,0,0,0.5)';
  g.fillRect(0, H - 3, W, 3);
  speckle(g, W, H, 2200, rnd, 0.08, 0.16);
  return tex(c);
}

/** A big white arrow for the garage floor, the tip pointing down (in the game along the direction of travel). */
export function arrowTexture(): THREE.CanvasTexture {
  const W = 128, H = 256;
  const [c, g] = canvas(W, H);
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(238,238,228,0.95)';
  g.beginPath();
  g.moveTo(W / 2, H - 8);
  g.lineTo(W - 12, H * 0.5);
  g.lineTo(W * 0.67, H * 0.5);
  g.lineTo(W * 0.67, 8);
  g.lineTo(W * 0.33, 8);
  g.lineTo(W * 0.33, H * 0.5);
  g.lineTo(12, H * 0.5);
  g.closePath();
  g.fill();
  return tex(c, false);
}

/** Warning hatching (yellow/black) for the lip of the drop ramp. */
export function hazardTexture(): THREE.CanvasTexture {
  const W = 256, H = 64;
  const [c, g] = canvas(W, H);
  g.fillStyle = '#1c1b18';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#e8c33a';
  const s = 34;
  for (let x = -H; x < W + H; x += s * 2) {
    g.beginPath();
    g.moveTo(x, H);
    g.lineTo(x + s, H);
    g.lineTo(x + s + H, 0);
    g.lineTo(x + H, 0);
    g.closePath();
    g.fill();
  }
  const rnd = mulberry(23);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(0,0,0,${0.05 + rnd() * 0.2})`;
    g.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 8, 1 + rnd() * 3);
  }
  return tex(c);
}

/** A facade with windows. The same texture also serves as the emissive map, so the lit windows glow. */export function buildingTexture(seed: number, tint: string): THREE.CanvasTexture {
  const S = 256;
  const [c, g] = canvas(S, S);
  const rnd = mulberry(seed);
  g.fillStyle = '#05060a';
  g.fillRect(0, 0, S, S);
  const cols = 4, rows = 4;
  const cw = S / cols, rh = S / rows;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const lit = rnd();
      if (lit < 0.42) { g.fillStyle = '#0a0d14'; }
      else {
        const b = 0.5 + rnd() * 0.5;
        g.fillStyle = tint;
        g.globalAlpha = b;
      }
      g.fillRect(k * cw + cw * 0.18, r * rh + rh * 0.22, cw * 0.64, rh * 0.5);
      g.globalAlpha = 1;
    }
  }
  return tex(c);
}

export function checkerTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 32);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 16; x++) {
    g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4';
    g.fillRect(x * 16, y * 16, 16, 16);
  }
  const t = tex(c, false);
  return t;
}

export function bannerTexture(title: string, sub: string): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 128);
  const gr = g.createLinearGradient(0, 0, 1024, 0);
  gr.addColorStop(0, '#ff3d00'); gr.addColorStop(0.5, '#ffb300'); gr.addColorStop(1, '#ff3d00');
  g.fillStyle = '#0c0d12';
  g.fillRect(0, 0, 1024, 128);
  g.fillStyle = gr;
  g.fillRect(0, 0, 1024, 10); g.fillRect(0, 118, 1024, 10);
  g.font = 'italic 900 70px Impact, "Arial Black", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = gr;
  g.fillText(title, 512, 56);
  g.font = '700 22px "Segoe UI", Arial, sans-serif';
  g.fillStyle = '#e8e8e8';
  g.fillText(sub, 512, 100);
  return tex(c, false);
}

const PICKUP_COLORS: Record<PickupKind, string> = { repair: '#27d45a', rocket: '#ff3b2f', nitro: '#22b8ff' };
export const PICKUP_HEX: Record<PickupKind, number> = { repair: 0x27d45a, rocket: 0xff3b2f, nitro: 0x22b8ff };

/** The icon on a crate (a wrench / a rocket / a bolt). */
export function pickupTexture(kind: PickupKind): THREE.CanvasTexture {
  const S = 128;
  const [c, g] = canvas(S, S);
  g.fillStyle = '#12141b';
  g.fillRect(0, 0, S, S);
  g.strokeStyle = PICKUP_COLORS[kind];
  g.lineWidth = 10;
  g.strokeRect(5, 5, S - 10, S - 10);
  drawPickupIcon(g, kind, S / 2, S / 2, S * 0.3, PICKUP_COLORS[kind]);
  return tex(c, false);
}

export function drawPickupIcon(g: CanvasRenderingContext2D, kind: PickupKind | SecKind, cx: number, cy: number, r: number, color: string) {
  g.save();
  g.translate(cx, cy);
  g.fillStyle = color; g.strokeStyle = color;
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (kind === 'repair') {
    g.fillRect(-r * 0.28, -r, r * 0.56, r * 2);
    g.fillRect(-r, -r * 0.28, r * 2, r * 0.56);
  } else if (kind === 'nitro') {
    g.beginPath();
    g.moveTo(r * 0.25, -r * 1.1); g.lineTo(-r * 0.6, r * 0.15); g.lineTo(-r * 0.05, r * 0.15);
    g.lineTo(-r * 0.3, r * 1.1); g.lineTo(r * 0.6, -r * 0.25); g.lineTo(r * 0.05, -r * 0.25);
    g.closePath(); g.fill();
  } else if (kind === 'hook') {
    // the hook: a trident on a rope
    g.lineWidth = r * 0.22;
    g.beginPath();
    g.moveTo(-r * 0.75, r * 0.85);
    g.quadraticCurveTo(-r * 0.2, r * 0.1, 0, -r * 0.25);
    g.stroke();
    g.beginPath();
    g.arc(0, -r * 0.3, r * 0.5, Math.PI * 0.15, Math.PI * 0.85, true);
    g.stroke();
    g.beginPath();
    g.moveTo(0, -r * 0.8);
    g.lineTo(0, -r * 0.2);
    g.stroke();
    for (const sx of [-1, 1]) {
      g.beginPath();
      g.moveTo(sx * r * 0.48, -r * 0.14);
      g.lineTo(sx * r * 0.68, -r * 0.5);
      g.stroke();
    }
  } else if (kind === 'ball') {
    // the balls: three little spheres side by side
    for (const [ox, oy, rr] of [[-0.5, 0.35, 0.42], [0.52, 0.42, 0.36], [0.06, -0.45, 0.46]] as [number, number, number][]) {
      g.beginPath();
      g.arc(ox * r, oy * r, rr * r, 0, Math.PI * 2);
      g.lineWidth = r * 0.2;
      g.stroke();
      g.beginPath();
      g.arc(ox * r, oy * r, rr * r * 0.4, 0, Math.PI * 2);
      g.fill();
    }
  } else if (kind === 'shield') {
    // the shield: a crest with a glossy band
    g.lineWidth = r * 0.24;
    g.beginPath();
    g.moveTo(0, -r);
    g.lineTo(r * 0.82, -r * 0.62);
    g.lineTo(r * 0.82, r * 0.16);
    g.quadraticCurveTo(r * 0.72, r * 0.82, 0, r * 1.05);
    g.quadraticCurveTo(-r * 0.72, r * 0.82, -r * 0.82, r * 0.16);
    g.lineTo(-r * 0.82, -r * 0.62);
    g.closePath();
    g.stroke();
    g.globalAlpha = 0.45;
    g.fill();
    g.globalAlpha = 1;
  } else if (kind === 'c4') {
    // a brick with a detonator and the signal going to it
    g.lineWidth = r * 0.19;
    g.strokeRect(-r * 0.92, -r * 0.1, r * 1.3, r * 0.82);
    g.beginPath();
    g.moveTo(-r * 0.5, -r * 0.1);
    g.lineTo(-r * 0.5, r * 0.72);
    g.moveTo(-r * 0.02, -r * 0.1);
    g.lineTo(-r * 0.02, r * 0.72);
    g.stroke();
    // the aerial and the waves coming in to it
    g.beginPath();
    g.moveTo(r * 0.2, -r * 0.1);
    g.lineTo(r * 0.44, -r * 0.78);
    g.stroke();
    for (let i = 1; i <= 3; i++) {
      g.globalAlpha = 1 - i * 0.22;
      g.beginPath();
      g.arc(r * 0.44, -r * 0.78, i * r * 0.24, -Math.PI * 0.95, -Math.PI * 0.05);
      g.stroke();
    }
    g.globalAlpha = 1;
  } else if (kind === 'cloak') {
    // invisibility: the outline of a car that is only half there – the front half dashed away
    g.lineWidth = r * 0.2;
    const w = r * 0.9, h = r * 0.5;
    const body = (from: number, to: number) => {
      g.beginPath();
      g.moveTo(-w + from * 2 * w, h);
      g.lineTo(-w + to * 2 * w, h);
      g.stroke();
    };
    // the roof and the sills, drawn in pieces so the shape reads as fading out
    for (const [a, b] of [[0, 0.12], [0.26, 0.42], [0.58, 0.74], [0.88, 1]] as [number, number][]) body(a, b);
    g.beginPath();
    g.moveTo(-w, h);
    g.lineTo(-w * 0.62, -h * 0.2);
    g.lineTo(-w * 0.1, -h * 0.75);
    g.lineTo(w * 0.42, -h * 0.6);
    g.lineTo(w, h * 0.1);
    g.stroke();
    g.globalAlpha = 0.3;
    for (const sx of [-0.52, 0.52]) {
      g.beginPath();
      g.arc(sx * w, h * 1.3, r * 0.26, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;
  } else if (kind === 'block') {
    // the blocker: three horizontal bars of energy between two posts
    g.lineWidth = r * 0.22;
    for (const sx of [-1, 1]) {
      g.beginPath();
      g.moveTo(sx * r * 0.82, -r * 0.95);
      g.lineTo(sx * r * 0.82, r * 0.95);
      g.stroke();
    }
    for (const oy of [-0.5, 0, 0.5]) {
      g.globalAlpha = oy === 0 ? 1 : 0.55;
      g.beginPath();
      g.moveTo(-r * 0.6, oy * r);
      g.lineTo(r * 0.6, oy * r);
      g.stroke();
    }
    g.globalAlpha = 1;
  } else if (kind === 'mine') {
    // the mine: a hexagon with a boss in the middle
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (i) g.lineTo(px, py); else g.moveTo(px, py);
    }
    g.closePath();
    g.lineWidth = r * 0.26;
    g.stroke();
    g.beginPath();
    g.arc(0, 0, r * 0.34, 0, Math.PI * 2);
    g.fill();
  } else {
    // raketa
    g.rotate(-Math.PI / 4);
    g.beginPath();
    g.moveTo(r * 1.15, 0); g.lineTo(r * 0.5, -r * 0.34); g.lineTo(-r * 0.7, -r * 0.34);
    g.lineTo(-r * 1.1, -r * 0.7); g.lineTo(-r * 0.9, 0); g.lineTo(-r * 1.1, r * 0.7);
    g.lineTo(-r * 0.7, r * 0.34); g.lineTo(r * 0.5, r * 0.34);
    g.closePath(); g.fill();
  }
  g.restore();
}

/**
 * The energy wall of the blocker: a vertical grid with bars that can be scrolled.
 * White on black – the colour comes from the material, so the same texture can be used
 * for a field of any colour.
 */
/**
 * The scorch the C4 leaves behind: black in the middle, ragged at the rim so it does not read as a
 * drawn circle. It lies on the ground for a long while after the smoke has gone.
 */
export function scorchTexture(): THREE.CanvasTexture {
  const S = 256;
  const [c, g] = canvas(S, S);
  g.clearRect(0, 0, S, S);
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(8,6,6,0.95)');
  grd.addColorStop(0.45, 'rgba(14,10,9,0.82)');
  grd.addColorStop(0.78, 'rgba(26,18,14,0.45)');
  grd.addColorStop(1, 'rgba(30,20,15,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
  // a torn edge and a few darker patches, so no two blasts look stamped from the same die
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 90; i++) {
    const a = Math.random() * Math.PI * 2, r = S * (0.34 + Math.random() * 0.17);
    g.beginPath();
    g.arc(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, S * (0.02 + Math.random() * 0.06), 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = 'rgba(0,0,0,0.5)';
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2, r = S * Math.random() * 0.3;
    g.beginPath();
    g.arc(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, S * (0.02 + Math.random() * 0.05), 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function barrierTexture(): THREE.CanvasTexture {
  const W = 128, H = 128;
  const [c, g] = canvas(W, H);
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  // the horizontal bars of energy
  for (let y = 6; y < H; y += 16) {
    const grd = g.createLinearGradient(0, y - 5, 0, y + 5);
    grd.addColorStop(0, 'rgba(255,255,255,0)');
    grd.addColorStop(0.5, 'rgba(255,255,255,0.85)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, y - 5, W, 10);
  }
  // sparser vertical bars, so you can see the wall stands across
  g.fillStyle = 'rgba(255,255,255,0.28)';
  for (let x = 0; x < W; x += 32) g.fillRect(x, 0, 3, H);
  // the edges darken, so the wall does not end abruptly
  const fade = g.createLinearGradient(0, 0, 0, H);
  fade.addColorStop(0, 'rgba(0,0,0,0.85)');
  fade.addColorStop(0.35, 'rgba(0,0,0,0)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, W, H);
  return tex(c);
}

/** Jmenovka nad autem. */
export function nameTagTexture(name: string, color: string): THREE.CanvasTexture {
  const [c, g] = canvas(256, 64);
  g.font = '900 34px "Segoe UI", Arial, sans-serif';
  const w = Math.min(240, g.measureText(name).width + 34);
  g.fillStyle = 'rgba(8,9,14,0.72)';
  g.beginPath();
  g.roundRect(128 - w / 2, 10, w, 44, 10);
  g.fill();
  g.fillStyle = color;
  g.fillRect(128 - w / 2, 48, w, 6);
  g.fillStyle = '#fff';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(name, 128, 31, 220);
  return tex(c, false);
}

/** A soft cone of light on the road ahead of the car (a night track). */
export function headlightTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 256);
  // three soft blobs: narrow and bright by the car, wider and weaker further away (v=0 is by the car)
  const blob = (y: number, r: number, a: number) => {
    const gr = g.createRadialGradient(64, y, 0, 64, y, r);
    gr.addColorStop(0, `rgba(255,244,214,${a})`);
    gr.addColorStop(1, 'rgba(255,244,214,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 256);
  };
  blob(215, 38, 0.9);
  blob(150, 56, 0.5);
  blob(80, 62, 0.28);
  return tex(c, false);
}

/** A soft shadow under the car (a cheap stand-in when shadows are off). */
export function blobTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(64, 64);
  const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return tex(c, false);
}
