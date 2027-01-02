// Short-lived combat effects painted over the dungeon view.
// They use the simulation clock so opening a panel also freezes the effects.
import { specialAttack } from '../game/monsters.js';

export class CombatEffects {
  constructor(game) {
    this.bursts = [];
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    game.on('mode', () => { this.bursts.length = 0; });
    game.on('impact', (m, value, kind, slot, crit) => {
      if (this.reduced.matches || game.monsterAhead(3) !== m) return;
      this.bursts.push({ m, kind, crit, miss: value === 'Miss', side: slot % 2 ? 1 : -1,
        start: game.time, dir: game.mover.dir, center: this.centers?.get(m) });
    });
    // A shot travels from the creature to the party's own square.
    game.on('shot', (m, special) => {
      if (this.reduced.matches || game.monsterAhead(3) !== m) return;
      this.bursts.push({ m, kind: 'shot', color: special?.color || '#ffb45e', start: game.time, dir: game.mover.dir, center: this.centers?.get(m) });
    });
  }

  // unit: canvas pixels to one pixel of the 480-wide view the sizes below are for.
  draw(ctx, game, sprites, unit = 1) {
    if (this.reduced.matches) return;
    this.centers = new Map();
    for (const s of sprites) if (s.kind === 'monster' && s.center) this.centers.set(s.ref, s.center.map((v) => v / unit));
    const foe = game.monsterAhead(3);
    const charging = foe?.windup && foe.held <= 0 && this.centers.has(foe);
    if (!charging && !this.bursts.length && game.guardUntil <= game.time) return;
    ctx.save();
    ctx.scale(unit, unit);
    const width = ctx.canvas.width / unit, height = ctx.canvas.height / unit;
    const now = game.time;
    if (charging) {
      const progress = 1 - foe.tAttack / foe.windup.duration;
      charge(ctx, ...this.centers.get(foe), progress, specialAttack(foe).color);
    }
    if (game.guardUntil > now) shield(ctx, width / 2, height, Math.min(1, (game.guardUntil - now) * 5));
    this.bursts = this.bursts.filter(b => {
      const t = now - b.start;
      if (t > 0.38 || b.dir !== game.mover.dir) return false;
      const block = b.kind === 'guard';
      const center = block ? [width / 2, height * 0.70, 125] : this.centers.get(b.m) || b.center;
      if (!center) return false;
      const [x, y, size] = center;
      if (b.kind === 'shot') { missile(ctx, b, t / 0.38, x, y, size, width, height); return true; }
      ctx.save();
      ctx.translate(Math.round(x), Math.round(y));
      ctx.scale(b.side, 1);
      ctx.globalCompositeOperation = 'lighter';
      const magic = block || b.kind === 'staff' || b.kind === 'spell';
      const color = magic ? '#6fcfc9' : b.crit ? '#e8743a' : '#d8b98c';
      if (t < 0.17 && !block) {
        const a = t / 0.17;
        ctx.globalAlpha = (1 - a * a) * (b.miss ? 0.38 : 0.86);
        ctx.fillStyle = color;
        if (b.kind === 'melee') {
          // A blade's arc: a thin crescent, sharp at both ends, drawn out as it passes.
          const r = size * 0.72, from = -0.62 + 0.3 * a, to = Math.min(0.42, from + 0.35 + 1.4 * a), wide = size * (b.crit ? 0.05 : 0.032) * (1 - 0.6 * a);
          const at = (k) => [r * k, r * (k * k - k * 0.85)];
          ctx.beginPath();
          for (let i = 0; i <= 24; i++) { const [px, py] = at(from + (to - from) * i / 24); ctx.lineTo(px, py - wide * Math.sin(Math.PI * i / 24)); }
          for (let i = 24; i >= 0; i--) { const [px, py] = at(from + (to - from) * i / 24); ctx.lineTo(px, py + wide * 0.35 * Math.sin(Math.PI * i / 24)); }
          ctx.fill();
        } else {
          // The trailing light contracts toward the point of impact.
          const len = (1 - a) * (height - y);
          ctx.strokeStyle = color;
          ctx.lineWidth = magic ? 3 : 1;
          ctx.beginPath();
          ctx.moveTo(len * 0.76, len);
          ctx.lineTo(0, 0);
          ctx.stroke();
        }
      }
      if (!b.miss) {
        const speed = Math.min(1.3, size / 110) * (b.crit ? 1.4 : 1);
        for (let i = 0; i < (b.crit || block ? 26 : 13); i++) {
          const angle = i * 2.4, dist = t * (60 + i * 43 % 140) * speed;
          const vx = Math.cos(angle), vy = Math.sin(angle), sx = vx * dist, sy = vy * dist + t * (280 * t - 55), tail = 5 * (1 - t / 0.38);
          ctx.globalAlpha = (1 - t / 0.38) ** 2;
          ctx.strokeStyle = i % 3 ? color : '#fff0cf';
          ctx.lineWidth = i % 3 ? 1.6 : 0.9;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx - vx * tail, sy - vy * tail - t * tail * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
      return true;
    });
    ctx.restore();
  }
}

function missile(ctx, b, t, x, y, size, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 7; i >= 0; i--) {
    const u = Math.min(1, t * 1.5) - i * 0.045;
    if (u < 0) continue;
    const k = u * u, r = Math.max(1, (2 + size * 0.03) * (1 + k * 5) * (1 - i * 0.1));
    const cx = x + (width / 2 - x) * k, cy = y + (height * 0.86 - y) * k, light = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 2.4);
    ctx.globalAlpha = (1 - i / 8) * Math.min(1, (1 - t) * 3);
    light.addColorStop(0, i ? b.color : '#fff6e0');
    light.addColorStop(0.35, b.color);
    light.addColorStop(1, 'transparent');
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// A broken ring contracts around the creature's feet as its attack gathers.
function charge(ctx, x, y, size, progress, color) {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y + size * 0.43));
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = ctx.strokeStyle = color;
  const radius = size * (0.49 - 0.15 * progress);
  ctx.globalAlpha = 0.35 + 0.6 * progress;
  ctx.lineWidth = Math.max(1, size / 125);
  for (let i = 0; i < 12; i++) {
    const angle = progress * 2 + i * Math.PI / 6;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius, radius * 0.21, 0, angle, angle + 0.4);
    ctx.stroke();
  }
  for (let i = 0; i < 24; i++) {
    const t = (i * 0.71 + progress * 1.6) % 1;
    const angle = i * 2.4 + progress;
    const dx = Math.cos(angle) * radius * (1 - 0.35 * t);
    const dy = Math.sin(angle) * radius * 0.21 - size * 0.74 * t;
    ctx.globalAlpha = Math.sin(t * Math.PI) * (0.45 + progress * 0.55);
    ctx.fillRect(Math.round(dx), Math.round(dy), size > 130 ? 2 : 1, 2 + Math.round(3 * t));
  }
  ctx.restore();
}

// A raised shield of dark iron with a worn brass rim and a crystal boss.
function shield(ctx, x, y, amount) {
  ctx.save();
  ctx.translate(x, y + Math.round(40 * (1 - amount)));
  ctx.globalAlpha = amount;
  const shade = ctx.createLinearGradient(0, -85, 0, 0);
  shade.addColorStop(0, '#3b322be0');
  shade.addColorStop(1, '#0a0807f4');
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(0, -96);
    ctx.lineTo(24, -79);
    ctx.lineTo(76, -68);
    ctx.lineTo(99, -75);
    ctx.lineTo(87, 0);
    ctx.lineTo(0, 0);
    ctx.fillStyle = shade;
    ctx.fill();
    for (const [color, width] of [['#0b0908', 9], ['#6a5132', 5], ['#b99662', 1.5]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    ctx.strokeStyle = '#8d744b88';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(8, -68);
    ctx.lineTo(20, -61);
    ctx.lineTo(80, -49);
    ctx.lineTo(73, -4);
    ctx.stroke();
    ctx.fillStyle = '#a98a58';
    for (const i of [33, 56, 79]) ctx.fillRect(i, -75 + i / 5, 3, 3);
    ctx.restore();
  }
  ctx.beginPath();
  ctx.moveTo(0, -78);
  ctx.lineTo(13, -51);
  ctx.lineTo(0, -21);
  ctx.lineTo(-13, -51);
  ctx.closePath();
  ctx.fillStyle = '#1c5258';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#8ccfca';
  ctx.stroke();
  ctx.fillStyle = '#dff6f2';
  ctx.fillRect(-2, -62, 4, 22);
  ctx.restore();
}
