// Dust, embers and spores hanging in the air. Each mote has a fixed place in
// a small box of world space that repeats around the camera, so the party
// walks past them; the depth buffer hides those behind walls and creatures.
import { hashStr } from '../core/rng.js';
import { CAM_BACK } from './renderer.js';

const BOX = 7;
// rise: squares per second (negative falls). sway: sideways drift.
// size: pixels at one square in a view 480 pixels wide. blink: how strongly the light pulses.
const KINDS = {
  aeridor: { n: 46, rise: 0.02, sway: 0.1, size: 1.6, blink: 0.8, colors: [[120, 236, 255], [205, 246, 255]] },
  tunnels: { n: 50, rise: -0.05, sway: 0.05, size: 1.4, blink: 0.2, colors: [[190, 160, 118], [130, 108, 80]] },
  bones: { n: 54, rise: -0.07, sway: 0.12, size: 1.6, blink: 0.15, colors: [[206, 198, 176], [148, 140, 122]] },
  forge: { n: 64, rise: 0.22, sway: 0.16, size: 1.9, blink: 0.6, colors: [[255, 158, 58], [255, 92, 28], [255, 214, 120]] },
  deep: { n: 52, rise: 0.035, sway: 0.14, size: 1.8, blink: 1, colors: [[190, 116, 255], [116, 84, 226]] },
  heart: { n: 58, rise: 0.06, sway: 0.2, size: 2, blink: 0.9, colors: [[255, 78, 96], [196, 30, 62], [255, 156, 128]] },
};
const wrap = (v, n) => ((v % n) + n) % n;
const TAU = Math.PI * 2;

export class Motes {
  setTheme(theme) {
    if (theme === this.theme) return;
    this.theme = theme;
    this.kind = KINDS[theme];
    const r = (i, k) => (hashStr(`${theme}:${i}:${k}`) % 10007) / 10007;
    this.list = Array.from({ length: this.kind?.n || 0 }, (_, i) => ({
      x: r(i, 'x') * BOX, y: r(i, 'y') * BOX, z: r(i, 'z'), phase: r(i, 'p') * TAU, speed: 0.6 + r(i, 's') * 0.8,
      color: this.kind.colors[Math.floor(r(i, 'c') * this.kind.colors.length)],
    }));
  }

  draw(R, cam, time) {
    if (!this.kind || R.backdrop) return;
    const { W, H, buf, depth, focal, horizon } = R, fine = focal / 240, { rise, sway, size, blink } = this.kind;
    const dirX = Math.sin(cam.ca), dirY = -Math.cos(cam.ca), plX = Math.cos(cam.ca), plY = Math.sin(cam.ca);
    const px = cam.cx - dirX * CAM_BACK, py = cam.cy - dirY * CAM_BACK;
    for (const m of this.list) {
      const t = time * m.speed + m.phase * 5;
      const dx = wrap(m.x + Math.sin(t * 0.7) * sway - px + BOX / 2, BOX) - BOX / 2;
      const dy = wrap(m.y + Math.cos(t * 0.53) * sway - py + BOX / 2, BOX) - BOX / 2;
      const dep = dx * dirX + dy * dirY;
      if (dep < 0.35 || dep > 3.4) continue;
      const lat = dx * plX + dy * plY;
      const z = wrap(m.z + t * rise, 1);
      const sx = Math.round(W / 2 + (lat / dep) * focal), sy = Math.round(horizon + ((0.5 - z) * focal) / dep);
      const s = Math.min(3 * fine, Math.max(1, Math.round(size * fine / dep)));
      // Fade at the floor and ceiling, in the distance and between blinks.
      const edge = Math.min(1, z * 7, (1 - z) * 7), far = Math.min(1, (3.4 - dep) * 0.9);
      const a = edge * far * (1 - blink * (0.5 + 0.5 * Math.sin(t * 2.3))) * 0.8;
      if (a < 0.05) continue;
      for (let y = Math.max(0, sy); y < Math.min(H, sy + s); y++) for (let x = Math.max(0, sx); x < Math.min(W, sx + s); x++) {
        const i = y * W + x;
        if (depth[i] <= dep) continue;
        const v = buf[i];
        const mix = (c, k) => { const o = (v >>> k) & 255; return Math.min(255, Math.round(o + (c - o * 0.4) * a)); };
        buf[i] = (0xff000000 | (mix(m.color[2], 16) << 16) | (mix(m.color[1], 8) << 8) | mix(m.color[0], 0)) >>> 0;
      }
    }
  }
}
