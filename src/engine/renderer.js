// First-person step-frustum renderer.
//
// The view is rendered in software into a framebuffer. Walls are found per screen
// column with a grid DDA that stops at the view-distance field (VIEW_DEPTH
// cells deep); nothing beyond it is drawn, it fades into the level's fog.
// Because the camera only yaws, every wall projects to a vertical strip, so
// interpolated 90-degree turns and steps render with the same code as rest.
import { DX, DY } from './grid.js';

export const VIEW_DEPTH = 4;   // cells of corridor visible ahead
const CAM_H = 0.5;             // eye height (walls are 1.0 tall)
// The eye sits near the back of the party's square, looking slightly down
// (horizon above centre), so the front half of the party's own square, and
// whatever lies on it, is in view, as in the classic blobbers.
export const CAM_BACK = 0.4;
const HORIZON = 0.42;
const MAX_DIST = VIEW_DEPTH + 0.5 + CAM_BACK;

export function textureFromImage(img) {
  const c = typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(img.width, img.height)
    : Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, img.width, img.height);
  return { w: img.width, h: img.height, px: new Uint32Array(d.data.buffer.slice(0)) };
}

// Solid-colour texture (used before images load and in tests).
export function flatTexture(r, g, b, a = 255, w = 8, h = 8) {
  const px = new Uint32Array(w * h).fill(((a << 24) | (b << 16) | (g << 8) | r) >>> 0);
  return { w, h, px };
}

export function scaleTexture(tex, w, h) {
  const px = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) {
    const ty = Math.min(tex.h - 1, Math.floor(y * tex.h / h));
    for (let x = 0; x < w; x++) px[y * w + x] = tex.px[ty * tex.w + Math.min(tex.w - 1, Math.floor(x * tex.w / w))];
  }
  return { w, h, px };
}

// Smaller copies of a texture, each half the size of the one before. Distant
// stone is read from a small one, so it neither shimmers nor crawls.
export function withMips(tex) {
  if (!tex || tex.mips) return tex;
  tex.mips = [tex];
  for (let t = tex; t.w > 32 && t.h > 32 && !(t.w & 1) && !(t.h & 1);) {
    const w = t.w >> 1, h = t.h >> 1, px = new Uint32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * 2 * t.w + x * 2;
      let r = 0, g = 0, b = 0, a = 0;
      for (const c of [t.px[i], t.px[i + 1], t.px[i + t.w], t.px[i + t.w + 1]]) {
        const k = c >>> 24;
        a += k; r += (c & 255) * k; g += ((c >>> 8) & 255) * k; b += ((c >>> 16) & 255) * k;
      }
      px[y * w + x] = a ? (((a >> 2) << 24) | (Math.round(b / a) << 16) | (Math.round(g / a) << 8) | Math.round(r / a)) >>> 0 : 0;
    }
    tex.mips.push(t = { w, h, px });
  }
  return tex;
}

// The copy whose texels are about the size of a pixel (scale: texels per pixel).
function mip(tex, scale) {
  const m = tex.mips;
  return !m || scale < 1.5 ? tex : m[Math.min(m.length - 1, Math.round(Math.log2(scale)))];
}

// Damp, soot and wear over the stone: soft blotches, wider than a block, that
// repeat only every few blocks. Without them every block is the same block.
const GRIME = 128;
const grime = (() => {
  const out = new Float32Array(GRIME * GRIME);
  const hash = (x, y) => ((Math.imul(x * 374761393 + y * 668265263, 1274126177) ^ (x * 7919)) >>> 8) % 1024 / 1023;
  for (const [cells, weight] of [[6, 0.5], [13, 0.3], [31, 0.2]]) {
    const at = (x, y) => hash((x % cells) + cells * 17, (y % cells) + cells * 5);
    for (let y = 0; y < GRIME; y++) for (let x = 0; x < GRIME; x++) {
      const fx = x * cells / GRIME, fy = y * cells / GRIME, x0 = Math.floor(fx), y0 = Math.floor(fy);
      const u = fx - x0, v = fy - y0, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
      out[y * GRIME + x] += weight * ((at(x0, y0) * (1 - a) + at(x0 + 1, y0) * a) * (1 - b) + (at(x0, y0 + 1) * (1 - a) + at(x0 + 1, y0 + 1) * a) * b);
    }
  }
  return out.map((v) => Math.min(1.1, 0.4 + 1.15 * v));
})();
const GRIME_SCALE = 24, GM = GRIME - 1;

// Brightness to pixel value. Stone beside a torch keeps its texture: above
// 190 the light is squeezed instead of cut off at white.
const TONE = new Uint8Array(2048).map((_, v) => (v <= 190 ? v : 255 - 4225 / (v - 125)));

// b over a, by alpha.
function blend(a, b, t) {
  const u = 1 - t;
  return (0xff000000 | (((a >>> 16 & 255) * u + (b >>> 16 & 255) * t) << 16) | (((a >>> 8 & 255) * u + (b >>> 8 & 255) * t) << 8) | ((a & 255) * u + (b & 255) * t)) >>> 0;
}

// The light of this frame, set once by render() for the pixel loops below.
let torchR = 1, torchG = 1, torchB = 1, tintR = 1, tintG = 1, tintB = 1, fogR = 0, fogG = 0, fogB = 0;

// A texel in the party's own light (k) and that of the fittings nearby.
function lit(c, k, warm, cool) {
  const r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255, haze = k < 1 ? 1 - k : 0;
  const R = (r * (k * torchR + warm) + cool * 2 + warm * 16) * tintR + fogR * haze;
  const G = (g * (k * torchG + warm * 0.56 + cool * 0.74) + warm * 7 + cool * 13) * tintG + fogG * haze;
  const B = (b * (k * torchB + warm * 0.2 + cool * 0.95) + cool * 18) * tintB + fogB * haze;
  return (0xff000000 | (TONE[B > 2047 ? 2047 : B | 0] << 16) | (TONE[G > 2047 ? 2047 : G | 0] << 8) | TONE[R > 2047 ? 2047 : R | 0]) >>> 0;
}

// Smooth noise, 0 to 1 and evenly spread, 128 x 128 and repeating: how a burning body goes.
const ASH = (() => {
  const hash = (x, y) => (Math.imul(x * 374761393 + y * 668265263, 1274126177) >>> 8) % 4096 / 4095;
  const out = new Float32Array(128 * 128), soft = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    for (const [cells, part] of [[8, 0.5], [20, 0.3], [64, 0.2]]) {
      const fx = x * cells / 128, fy = y * cells / 128, ix = Math.floor(fx), iy = Math.floor(fy), u = soft(fx - ix), v = soft(fy - iy);
      const at = (i, j) => hash((i % cells) + cells * 31, (j % cells) + cells * 7);
      out[y * 128 + x] += part * ((at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v);
    }
  }
  const order = [...out.keys()].sort((a, b) => out[a] - out[b]);
  order.forEach((k, n) => { out[k] = n / order.length; });
  return out;
})();

export class Renderer {
  // focal: half the width of the 90 degrees ahead, in pixels. A wider picture
  // shows more to either side without moving anything in the middle.
  constructor(width = 320, height = 200, focal = width / 2) {
    this.W = width;
    this.H = height;
    this.focal = focal;
    this.spread = width / (2 * focal);
    this.horizon = Math.round(height * HORIZON);
    this.buf = new Uint32Array(width * height);
    this.depth = new Float32Array(width * height);
    this.colDepth = new Float32Array(width);
    this.fog = [0, 0, 0];
    this.tint = [1, 1, 1];                // whole-view tint (Ley-Bleed effects)
    this.textures = null;
    this.backdrop = null;
    this.visibleCells = new Set();        // cells inside the step frustum this frame
    this.torchlit = false;
    this.gain = 1;                        // the player's brightness setting
    this.steady = false;                  // no flicker (reduced motion)
    this.time = 0;
  }

  setTextures(t) {
    this.textures = t;
    this.backdrop = t.backdrop ? scaleTexture(t.backdrop, this.W, this.H) : null;
    this.fog = t.fog || [0, 0, 0];
    this.torch = t.torch || [1.06, 0.95, 0.8];
    for (const tex of [t.wall, t.floor, t.ceil, ...(t.walls || []), ...(t.floors || []), ...Object.values(t.doors || {}), ...Object.values(t.decor || {})]) withMips(tex);
  }

  // The party's own light: a small warm circle that dies away within a few
  // blocks, and a fade to nothing at the edge of the view field.
  light(dist) {
    const reach = this.torchlit ? 0.55 : 1;
    let k = this.glow * 1.24 / (1 + reach * (dist * 0.2 + dist * dist * 0.2));
    if (dist > MAX_DIST - 0.9) k *= Math.max(0, (MAX_DIST - dist) / 0.9);
    return k;
  }

  // Light the floor and the vertical faces in the same world coordinates.
  // Only the small number of lights near the camera can affect this frame.
  prepareLights(level, px, py, sprites) {
    this.lights = [];
    for (const [key, f] of level.faces) {
      const cool = (f.kind === 'crystal' && !f.sealed) || f.kind === 'lift';
      if (!cool && f.kind !== 'sconce' && !(f.kind === 'shrine' && !f.used)) continue;
      const [mx, my, d] = key.split(',').map(Number);
      const x = mx + 0.5 + DX[d] * 0.64, y = my + 0.5 + DY[d] * 0.64;
      if (Math.abs(x - px) > 7 || Math.abs(y - py) > 7) continue;
      const phase = mx * 3 + my * 5 + this.time * (cool ? 2 : 9);
      const power = f.kind === 'lift' ? 0.5 + 0.05 * Math.sin(phase) : cool ? 0.96 + 0.09 * Math.sin(phase) : 1 + 0.08 * Math.sin(phase) + 0.05 * Math.sin(phase * 3.6);
      this.lights.push({ x, y, dx: DX[d], dy: DY[d], cool, power });
    }
    for (const { x, y, glow } of sprites) {
      if (!glow || Math.abs(x - px) > 6 || Math.abs(y - py) > 6) continue;
      const power = 0.65 + 0.12 * Math.sin(this.time * 4 + x + y);
      this.lights.push({ x, y, dx: 0, dy: 0, cool: glow === 'cool', power });
    }
  }

  illuminate(x, y) {
    let warm = this.torchlit ? 0.16 : 0, cool = 0;
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i], dx = x - l.x, dy = y - l.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 6.2 || dx * l.dx + dy * l.dy < -0.16) continue;
      const amount = l.power * (1 - d2 / 6.2) / (1 + d2 * 1.9);
      if (l.cool) cool += amount; else warm += amount;
    }
    this.warm = Math.min(1.5, warm * 1.15);
    this.cool = Math.min(1.3, cool * 1.0);
  }

  // Precompute floor-feature lookup (0 none, 1 plate, 2 pit) for the floor caster.
  static floorMap(level) {
    const m = new Uint8Array(level.w * level.h);
    for (const [k, c] of level.cells) {
      if (!c.plate && !c.pit) continue;
      const [x, y] = k.split(',').map(Number);
      m[y * level.w + x] = c.pit ? 2 : (c.plate && !c.plate.hidden ? 1 : 0);
    }
    return m;
  }

  render(level, cam, sprites = [], floorMap = null) {
    const { W, H, buf, depth, focal, spread } = this;
    const hz = this.horizon;
    const T = this.textures;
    const dirX = Math.sin(cam.ca), dirY = -Math.cos(cam.ca);
    const plX = Math.cos(cam.ca) * spread, plY = Math.sin(cam.ca) * spread;
    const px = cam.cx - dirX * CAM_BACK, py = cam.cy - dirY * CAM_BACK;
    this.prepareLights(level, px, py, sprites);
    this.glow = this.gain * (this.steady ? 1 : 1 + 0.03 * Math.sin(this.time * 8.3) + 0.022 * Math.sin(this.time * 21.7));
    [torchR, torchG, torchB] = this.torch || [1, 1, 1];
    [tintR, tintG, tintB] = this.tint;
    [fogR, fogG, fogB] = this.fog;
    const fogPix = lit(0, 0, 0, 0);
    this.visibleCells.clear();

    // ── Floor and ceiling ───────────────────────────────────────────────
    const bd = this.backdrop;
    if (bd) buf.set(bd.px); else buf.fill(fogPix);
    depth.fill(1e9);
    const floors = T.floors?.length ? T.floors : [T.floor], { plate, pit } = T;
    const any = this.lights.length > 0 || this.torchlit, STEP = 8;
    for (let y = Math.ceil(hz); y < H; y++) {
      const rowDist = (CAM_H * focal) / (y + 0.5 - hz);
      if (rowDist > MAX_DIST) continue;
      const k = this.light(rowDist);
      const lx0 = dirX - plX, ly0 = dirY - plY;
      const stepX = (2 * plX * rowDist) / W, stepY = (2 * plY * rowDist) / W;
      let wx = px + lx0 * rowDist + stepX * 0.5, wy = py + ly0 * rowDist + stepY * 0.5;
      const cy = 2 * Math.ceil(hz) - 1 - y; // ceiling row at the same distance, mirrored about the horizon
      const rowF = y * W, rowC = cy * W;
      // Texels per pixel, between the row's length and its foreshortened depth.
      const scale = 0.6 * Math.sqrt((rowDist * 2 * spread / W) * (rowDist * rowDist / (CAM_H * focal)));
      const ce = mip(T.ceil, scale * T.ceil.w), rows = floors.map((f) => mip(f, scale * f.w));
      let fl = rows[0], lastX = NaN, lastY = NaN, feat = 0, wallN = false, wallE = false, wallS = false, wallW = false;
      let warm = 0, cool = 0, warmStep = 0, coolStep = 0;
      for (let x = 0; x < W; x++, wx += stepX, wy += stepY) {
        if (any && x % STEP === 0) {
          // The fittings' light changes slowly: work it out every few pixels.
          if (x === 0) { this.illuminate(wx, wy); warm = this.warm; cool = this.cool; } else { warm = this.warm; cool = this.cool; }
          this.illuminate(wx + stepX * STEP, wy + stepY * STEP);
          warmStep = (this.warm - warm) / STEP; coolStep = (this.cool - cool) / STEP;
        }
        const cx = Math.floor(wx), cyy = Math.floor(wy);
        const fx = wx - cx, fy = wy - cyy;
        if (cx !== lastX || cyy !== lastY) {
          lastX = cx; lastY = cyy;
          feat = floorMap && cx >= 0 && cyy >= 0 && cx < level.w && cyy < level.h ? floorMap[cyy * level.w + cx] : 0;
          wallN = level.isSolid(cx, cyy - 1); wallS = level.isSolid(cx, cyy + 1);
          wallW = level.isSolid(cx - 1, cyy); wallE = level.isSolid(cx + 1, cyy);
          if (rows.length > 1) fl = rows[(Math.imul(cx * 73 + cyy * 179, 2654435761) >>> 17) % rows.length];
        }
        // Shadow gathers where the floor meets a wall.
        let gap = 1;
        if (wallN && fy < gap) gap = fy;
        if (wallS && 1 - fy < gap) gap = 1 - fy;
        if (wallW && fx < gap) gap = fx;
        if (wallE && 1 - fx < gap) gap = 1 - fx;
        const shut = gap < 0.3 ? 0.42 + 1.93 * gap : 1;
        const worn = grime[((wy * GRIME_SCALE) & GM) * GRIME + ((wx * GRIME_SCALE) & GM)];
        let v = -1;
        if (feat) {
          const ot = feat === 2 ? pit : plate;
          const o = ot.px[Math.floor(fy * ot.h) * ot.w + Math.floor(fx * ot.w)];
          if ((o >>> 24) > 128) v = o;
        }
        if (v === -1 && !bd) v = fl.px[Math.floor(fy * fl.h) * fl.w + Math.floor(fx * fl.w)];
        const dim = shut * worn;
        if (v !== -1) { buf[rowF + x] = lit(v, k * dim, warm * dim, cool * dim); depth[rowF + x] = rowDist + 0.02; }
        if (!bd && cy >= 0) {
          const c = ce.px[Math.floor(fy * ce.h) * ce.w + Math.floor(fx * ce.w)];
          buf[rowC + x] = lit(c, k * 0.52 * shut, warm * 0.5 * shut, cool * 0.5 * shut);
          depth[rowC + x] = rowDist + 0.02;
        }
        warm += warmStep; cool += coolStep;
      }
    }

    // ── Walls, doors, gates (per column DDA up to the view field) ────────
    for (let x = 0; x < W; x++) {
      const camX = (2 * (x + 0.5)) / W - 1;
      const rdx = dirX + plX * camX, rdy = dirY + plY * camX;
      let mx = Math.floor(px), my = Math.floor(py);
      const ddx = rdx === 0 ? 1e30 : Math.abs(1 / rdx);
      const ddy = rdy === 0 ? 1e30 : Math.abs(1 / rdy);
      const sx = rdx < 0 ? -1 : 1, sy = rdy < 0 ? -1 : 1;
      let sdx = rdx < 0 ? (px - mx) * ddx : (mx + 1 - px) * ddx;
      let sdy = rdy < 0 ? (py - my) * ddy : (my + 1 - py) * ddy;
      const layers = []; // see-through layers, nearest last
      let opaque = null;
      // What the party sees and maps is the 90 degrees ahead, whatever the shape of the window.
      const ahead = Math.abs(camX * spread) <= 1;
      if (ahead) this.visibleCells.add(mx + ',' + my);
      for (let i = 0; i < 64; i++) {
        let side;
        if (sdx < sdy) { sdx += ddx; mx += sx; side = 0; } else { sdy += ddy; my += sy; side = 1; }
        const perp = side === 0 ? sdx - ddx : sdy - ddy;
        if (perp > MAX_DIST) break;
        if (!level.inBounds(mx, my)) break;
        const cell = level.cell(mx, my);
        const solid = level.isSolid(mx, my);
        if (solid || (cell && cell.stairs)) {
          const face = side === 0 ? (sx > 0 ? 3 : 1) : (sy > 0 ? 0 : 2);
          let u = side === 0 ? py + perp * rdy : px + perp * rdx;
          u -= Math.floor(u);
          if (face === 1 || face === 0) u = 1 - u;
          opaque = { perp, u, side, mx, my, face, cell, wx: px + perp * rdx, wy: py + perp * rdy };
          break;
        }
        if (ahead) this.visibleCells.add(mx + ',' + my);
        const bar = cell && (cell.door || cell.gate);
        if (bar && bar.open < 1) {
          // Panel across the middle of the cell, perpendicular to the passage.
          let t, u, flip;
          if (bar.axis === 'x') { t = (my + 0.5 - py) / rdy; u = px + rdx * t - mx; flip = rdy > 0; }
          else { t = (mx + 0.5 - px) / rdx; u = py + rdy * t - my; flip = rdx < 0; }
          if (t > 0 && u >= 0 && u < 1) {
            if (flip) u = 1 - u;
            const hit = { perp: t, u, side: bar.axis === 'x' ? 1 : 0, mx, my, bar, cell, wx: px + t * rdx, wy: py + t * rdy };
            if (!cell.gate && bar.open <= 0) { opaque = hit; break; }
            layers.push(hit);
          }
        }
      }
      this.colDepth[x] = opaque ? opaque.perp : MAX_DIST;
      if (opaque) this.drawWallColumn(x, opaque, level);
      for (let j = layers.length - 1; j >= 0; j--) this.drawWallColumn(x, layers[j], level);
    }

    // ── Sprites (monsters, chests, floor items) ─────────────────────────
    // Farthest first: soft edges blend with what is behind them.
    const depthOf = (s) => (s.x - px) * dirX + (s.y - py) * dirY;
    for (const s of sprites.length > 1 ? [...sprites].sort((a, b) => depthOf(b) - depthOf(a)) : sprites) this.drawSprite(s, px, py, dirX, dirY, plX / spread, plY / spread);
    return buf;
  }

  drawWallColumn(x, hit, level) {
    const { W, H, buf, depth, focal } = this;
    const hz = this.horizon;
    const T = this.textures;
    const perp = Math.max(0.05, hit.perp);
    const top = hz - ((1 - CAM_H) * focal) / perp;
    const bot = hz + (CAM_H * focal) / perp;
    const y0 = Math.max(0, Math.floor(top)), y1 = Math.min(H, Math.ceil(bot));
    const k = this.light(perp);
    const sideMul = hit.side === 1 ? 0.84 : 1.0;
    this.illuminate(hit.wx, hit.wy);
    let tex, deco = null, vOff = 0, cut = 1, alphaTest = false;
    if (hit.bar) {
      const b = hit.bar;
      tex = T.doors[b.tex] || T.wall;
      if (b.deco) deco = T.decor[b.deco];
      alphaTest = !!hit.cell.gate;
      vOff = b.open;          // panel slides up into the ceiling
      cut = 1 - b.open;       // visible fraction from the top
    } else if (hit.cell && hit.cell.stairs) {
      tex = T.decor[hit.cell.stairs === 'down' ? 'stairs_down' : 'stairs_up'] || T.wall;
    } else {
      tex = T.wall;
      const f = level.face(hit.mx, hit.my, hit.face);
      if (T.walls?.length) {
        // Stable per block, including on revisits and during camera turns.
        const hash = Math.imul(hit.mx * 331 + hit.my * 883 + hit.face * 31 + (level.meta.L || 0), 2654435761) >>> 0;
        const count = f ? Math.min(2, T.walls.length) : T.walls.length;
        tex = T.walls[(hash >>> 16) % count];
      }
      if (f && f.tex) deco = T.decor[f.tex] || null;
      if (f && f.wallTex && T.decor[f.wallTex]) tex = T.decor[f.wallTex];
    }
    const span = bot - top;
    const glow = deco && (deco === T.decor.sconce || deco === T.decor.crystal || deco === T.decor.crystal_cracked);
    tex = mip(tex, tex.h / span);
    if (deco) deco = mip(deco, deco.h / span);
    const tu = Math.min(tex.w - 1, Math.floor(hit.u * tex.w));
    const du = deco ? Math.min(deco.w - 1, Math.floor(hit.u * deco.w)) : 0;
    // Shadow in the corner where another wall meets this one.
    let corner = 1;
    if (!hit.bar && hit.face !== undefined) {
      const fx = hit.mx + DX[hit.face], fy = hit.my + DY[hit.face], side = (hit.face + 3) & 3;
      const near = Math.min(level.isSolid(fx + DX[side], fy + DY[side]) ? hit.u : 1, level.isSolid(fx - DX[side], fy - DY[side]) ? 1 - hit.u : 1);
      if (near < 0.26) corner = 0.5 + 1.92 * near;
    }
    const { warm, cool } = this;
    const along = ((hit.side === 0 ? hit.wy : hit.wx) * GRIME_SCALE) & GM, row = hit.mx * 37 + hit.my * 59;
    for (let y = y0; y < y1; y++) {
      const i = y * W + x;
      if (depth[i] <= perp) continue;
      const v = (y + 0.5 - top) / span;
      if (v < 0) continue;
      if (v > cut) break;
      const c = tex.px[Math.min(tex.h - 1, Math.floor((v + vOff) * tex.h)) * tex.w + tu];
      if (alphaTest && (c >>> 24) < 128) continue;
      // Dark at the foot and under the ceiling, and blotched with damp between.
      const edge = Math.min(1, 0.4 + 3.1 * Math.min(v, 1 - v));
      const dim = sideMul * corner * edge * grime[((v * GRIME_SCALE + row) & GM) * GRIME + along];
      const local = dim * Math.max(0.25, 1.4 - 3.4 * (v - 0.42) ** 2);
      let out = lit(c, k * dim, warm * local, cool * local);
      if (deco) {
        const d = deco.px[Math.min(deco.h - 1, Math.floor((v + vOff) * deco.h)) * deco.w + du], a = d >>> 24;
        if (a > 12) {
          const f = glow ? lit(d, Math.max(0.5, k) * 1.5, 0.12, 0.12) : lit(d, k * 1.1 * corner, warm * 0.5, cool * 0.5);
          out = a > 243 ? f : blend(out, f, a / 255);
        }
      }
      buf[i] = out;
      depth[i] = perp;
    }
  }

  // Project a contact shadow onto visible floor pixels. Compare against
  // the floor depth so the shadow cannot paint walls, bars or other sprites.
  shadow(cx, bottom, radius, dep) {
    const ry = Math.max(1, radius * 0.34 / dep);
    const y0 = Math.max(this.horizon, Math.floor(bottom - ry)), y1 = Math.min(this.H, bottom + ry);
    const x0 = Math.max(0, Math.floor(cx - radius)), x1 = Math.min(this.W, cx + radius);
    for (let y = y0; y < y1; y++) {
      const floor = (CAM_H * this.focal) / (y + 0.5 - this.horizon) + 0.02;
      const dy = ((y + 0.5 - bottom) / ry) ** 2;
      for (let x = x0; x < x1; x++) {
        const i = y * this.W + x;
        if (Math.abs(floor - this.depth[i]) > 0.001) continue;
        const d2 = dy + ((x + 0.5 - cx) / radius) ** 2;
        if (d2 >= 1) continue;
        const v = this.buf[i], a = 0.27 + 0.73 * d2;
        this.buf[i] = 0xff000000 | (((v >> 16 & 255) * a) << 16) | (((v >> 8 & 255) * a) << 8) | ((v & 255) * a);
      }
    }
  }

  // Darken what stands behind a creature, softly, so that its outline is read.
  gloom(cx, cy, radius, dep, gone) {
    const { W, H, buf, depth } = this, deep = 0.62 * (1 - gone);
    const x0 = Math.max(0, Math.floor(cx - radius)), x1 = Math.min(W, cx + radius);
    for (let y = Math.max(0, Math.floor(cy - radius)), y1 = Math.min(H, cy + radius); y < y1; y++) {
      const dy = ((y + 0.5 - cy) / radius) ** 2;
      for (let x = x0, i = y * W + x0; x < x1; x++, i++) {
        const d2 = dy + ((x + 0.5 - cx) / radius) ** 2;
        if (d2 >= 1 || depth[i] <= dep) continue;
        const v = buf[i], a = 1 - deep * (1 - d2);
        buf[i] = (0xff000000 | (((v >> 16 & 255) * a) << 16) | (((v >> 8 & 255) * a) << 8) | ((v & 255) * a)) >>> 0;
      }
    }
  }

  drawSprite(s, px, py, dirX, dirY, plX, plY) {
    const { W, H, buf, depth, focal } = this;
    const hz = this.horizon;
    const dx = s.x - px, dy = s.y - py;
    const dep = dx * dirX + dy * dirY;
    if (dep < 0.25 || dep > MAX_DIST) return;
    const lat = dx * plX + dy * plY;
    const scx = W / 2 + (lat / dep) * focal;
    const hgt0 = (s.h * focal) / dep, tex = mip(withMips(s.tex), s.tex.h / hgt0);
    const hgt = hgt0;
    const wid = hgt * (tex.w / tex.h) * (s.wScale || 1);
    const bottom = hz + ((CAM_H - (s.lift || 0)) * focal) / dep;
    const top = bottom - hgt;
    const x0 = Math.max(0, Math.ceil(scx - wid / 2 - 0.5)), x1 = Math.min(W, Math.ceil(scx + wid / 2 - 0.5));
    const y0 = Math.max(0, Math.ceil(top - 0.5)), y1 = Math.min(H, Math.ceil(bottom - 0.5));
    if (x0 >= x1 || y0 >= y1) return;
    if (s.kind === 'monster') s.center = [scx, top + hgt * 0.52, hgt];
    // It catches the torch a little more than the stone, and the dark gathers behind it.
    const beast = s.kind === 'monster';
    const k = Math.max(0.2, this.light(dep)) * (beast ? 1.72 : 1.35);
    if (beast && !this.backdrop) this.gloom(scx, top + hgt * 0.5, Math.max(wid, hgt) * 0.72, dep, s.dissolve || 0);
    if (!this.backdrop) this.shadow(scx, hz + CAM_H * focal / dep - hgt * 0.025, wid * (s.lift ? 0.32 : 0.47), dep);
    this.illuminate(s.x, s.y);
    const [tr, tg, tb] = [torchR, torchG, torchB];
    if (beast) [torchR, torchG, torchB] = [(1 + tr) / 2, (1 + tg) / 2, (1 + tb) / 2];   // its own colours hold against the torch
    const warm = this.warm * 0.6, cool = this.cool * 0.6, ash = 128 / tex.h;
    const tint = s.tint || null, flash = s.flash || 0;
    // A slain creature burns away to nothing: first charred, then a thin line of
    // embers, then gone.
    const gone = s.dissolve ? s.dissolve * 1.12 : 0;
    for (let x = x0; x < x1; x++) {
      const u = Math.min(tex.w - 1, Math.floor(((x + 0.5 - (scx - wid / 2)) / wid) * tex.w));
      const uu = s.mirror ? tex.w - 1 - u : u;
      for (let y = y0; y < y1; y++) {
        const i = y * W + x;
        if (depth[i] <= dep) continue;
        const v = Math.min(tex.h - 1, Math.floor(((y + 0.5 - top) / hgt) * tex.h));
        let c = tex.px[v * tex.w + uu];
        const a = c >>> 24;
        if (a < 20) continue;
        if (gone) {
          const near = ASH[(v * ash & 127) * 128 + (uu * ash & 127)] * 0.72 + (v / tex.h) * 0.28 - gone;
          if (near < 0) continue;
          if (near < 0.022) { buf[i] = blend(buf[i], s.ember || 0xff3c82f0, 0.9); depth[i] = dep; continue; }
          if (near < 0.15) c = blend(0xff060403, c, near / 0.15) | c & 0xff000000;
        }
        if (tint || flash) {
          let r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255;
          if (tint) { r *= tint[0]; g *= tint[1]; b *= tint[2]; }
          // A struck body flares up, the lit parts far more than the dark ones.
          if (flash) { const f = 1 + 2.2 * flash; r = r * f + 46 * flash; g = g * f + 16 * flash; b = b * f * 0.94 + 8 * flash; }
          c = (0xff000000 | (Math.min(255, b) << 16) | (Math.min(255, g) << 8) | Math.min(255, r)) >>> 0;
        }
        const out = lit(c, k, warm, cool);
        buf[i] = a > 243 ? out : blend(buf[i], out, a / 255);
        if (a >= 128) depth[i] = dep;
      }
    }
    [torchR, torchG, torchB] = [tr, tg, tb];
  }

  // Click raycast: which grid object is under view pixel (sx, sy)?
  // Returns {type:'face'|'door'|'gate'|'stairs'|'floor'|'sprite', ...} or null.
  pick(level, cam, sx, sy, sprites = []) {
    sx = Math.floor(sx); sy = Math.floor(sy);
    const { W, focal, spread } = this;
    const hz = this.horizon;
    const dirX = Math.sin(cam.ca), dirY = -Math.cos(cam.ca);
    const plX = Math.cos(cam.ca), plY = Math.sin(cam.ca);
    const px = cam.cx - dirX * CAM_BACK, py = cam.cy - dirY * CAM_BACK;
    // Sprites first (they stand in front of whatever wall the ray reaches).
    let best = null;
    for (const s of sprites) {
      if (!s.pickable) continue;
      const dx = s.x - px, dy = s.y - py;
      const dep = dx * dirX + dy * dirY;
      if (dep < 0.25 || dep > MAX_DIST) continue;
      const lat = dx * plX + dy * plY;
      const scx = W / 2 + (lat / dep) * focal;
      const hgt = (s.h * focal) / dep, wid = hgt * (s.tex.w / s.tex.h) * (s.wScale || 1);
      const bottom = hz + ((CAM_H - (s.lift || 0)) * focal) / dep;
      const u = Math.floor((sx + 0.5 - scx + wid / 2) * s.tex.w / wid);
      const v = Math.floor((sy + 0.5 - bottom + hgt) * s.tex.h / hgt);
      if (u >= 0 && u < s.tex.w && v >= 0 && v < s.tex.h
          && (s.tex.px[v * s.tex.w + (s.mirror ? s.tex.w - 1 - u : u)] >>> 24) >= 128) {
        if (!best || dep < best.dist) best = { type: 'sprite', sprite: s, dist: dep };
      }
    }
    const camX = ((2 * (sx + 0.5)) / W - 1) * spread;
    const rdx = dirX + plX * camX, rdy = dirY + plY * camX;
    let mx = Math.floor(px), my = Math.floor(py);
    const ddx = rdx === 0 ? 1e30 : Math.abs(1 / rdx), ddy = rdy === 0 ? 1e30 : Math.abs(1 / rdy);
    const stx = rdx < 0 ? -1 : 1, sty = rdy < 0 ? -1 : 1;
    let sdx = rdx < 0 ? (px - mx) * ddx : (mx + 1 - px) * ddx;
    let sdy = rdy < 0 ? (py - my) * ddy : (my + 1 - py) * ddy;
    let hit = null;
    for (let i = 0; i < 64 && !hit; i++) {
      let side;
      if (sdx < sdy) { sdx += ddx; mx += stx; side = 0; } else { sdy += ddy; my += sty; side = 1; }
      const perp = side === 0 ? sdx - ddx : sdy - ddy;
      if (perp > MAX_DIST || !level.inBounds(mx, my)) break;
      const cell = level.cell(mx, my);
      const vAt = (d) => (sy + 0.5 - (hz - ((1 - CAM_H) * focal) / d)) / (focal / d);
      if (level.isSolid(mx, my) || (cell && cell.stairs)) {
        const face = side === 0 ? (stx > 0 ? 3 : 1) : (sty > 0 ? 0 : 2);
        let u = side === 0 ? py + perp * rdy : px + perp * rdx;
        u -= Math.floor(u);
        if (face === 1 || face === 0) u = 1 - u;
        hit = cell && cell.stairs
          ? { type: 'stairs', x: mx, y: my, dist: perp }
          : { type: 'face', x: mx, y: my, face, u, v: vAt(perp), dist: perp };
        break;
      }
      const bar = cell && (cell.door || cell.gate);
      if (bar && bar.open < 1) {
        let t, u;
        if (bar.axis === 'x') { t = (my + 0.5 - py) / rdy; u = px + rdx * t - mx; }
        else { t = (mx + 0.5 - px) / rdx; u = py + rdy * t - my; }
        const v = vAt(t);
        if (t > 0 && u >= 0 && u < 1 && v >= 0 && v <= 1 - bar.open) {
          hit = { type: cell.gate ? 'gate' : 'door', x: mx, y: my, u, v, dist: t };
        }
      }
    }
    // Floor under the cursor, if nearer than the wall.
    if (sy > hz) {
      const rowDist = (CAM_H * focal) / (sy + 0.5 - hz);
      if (rowDist <= MAX_DIST && (!hit || rowDist < hit.dist)) {
        const wx = px + rdx * rowDist, wy = py + rdy * rowDist;
        const f = { type: 'floor', x: Math.floor(wx), y: Math.floor(wy), dist: rowDist };
        if (!best || rowDist < best.dist) return f;
      }
    }
    if (best && (!hit || best.dist < hit.dist)) return best;
    return hit?.type === 'face' && hit.v < 0 ? null : hit;
  }
}

export { DX, DY };
