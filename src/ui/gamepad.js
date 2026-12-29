// Standard-mapping controllers. In the dungeon the pad moves the party; in a
// panel or in town it moves the focus and presses what is focused.
import { FORWARD, BACK, STRAFE_LEFT, STRAFE_RIGHT } from '../engine/movement.js';

const A = 0, B = 1, X = 2, Y = 3, LB = 4, RB = 5, LT = 6, RT = 7, VIEW = 8, MENU = 9, LS = 10, RS = 11;
const UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
const REPEAT = { first: 0.32, next: 0.16 };

// The nearest focusable element in a direction, favouring the same row or column.
export function nearest(from, boxes, dir) {
  const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
  const mid = (r) => [r.left + r.width / 2, r.top + r.height / 2];
  const [fx, fy] = mid(from);
  let best = -1, score = Infinity;
  boxes.forEach((r, i) => {
    const [x, y] = mid(r), along = (x - fx) * dx + (y - fy) * dy, off = Math.abs((x - fx) * dy) + Math.abs((y - fy) * dx);
    if (along < 4) return;
    const s = along + off * 2.5;
    if (s < score) { score = s; best = i; }
  });
  return best;
}

export class Gamepad {
  constructor(ui) {
    this.ui = ui;
    this.held = new Map();   // input -> seconds until it repeats
  }

  // Pressed inputs this frame, with both sticks folded into directions.
  read(pad) {
    const on = new Set();
    pad.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.5) on.add(i); });
    const [lx = 0, ly = 0, rx = 0] = pad.axes;
    if (ly < -0.55) on.add(UP);
    if (ly > 0.55) on.add(DOWN);
    if (lx < -0.55) on.add(LEFT);
    if (lx > 0.55) on.add(RIGHT);
    if (rx < -0.55) on.add(LB);
    if (rx > 0.55) on.add(RB);
    return on;
  }

  update(dt) {
    const pad = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected && p.mapping === 'standard');
    if (!pad) { if (this.held.size) this.release(); return; }
    const on = this.read(pad);
    for (const k of [...this.held.keys()]) if (!on.has(k)) { this.held.delete(k); if (k === A) this.ui.game.stopStrike(); }
    for (const k of on) {
      const left = this.held.get(k);
      const directional = k >= UP || k === LB || k === RB;
      if (left === undefined) { this.held.set(k, REPEAT.first); this.press(k, false); }
      else if (directional && left - dt <= 0) { this.held.set(k, REPEAT.next); this.press(k, true); }
      else this.held.set(k, left - dt);
    }
  }

  release() { this.held.clear(); this.ui.game.stopStrike(); }

  press(k, repeated) {
    const { ui } = this, g = ui.game;
    ui.audio.unlock();
    if (ui.screens.current || g.mode !== 'dungeon') return this.navigate(k);
    const moves = { [UP]: { move: FORWARD }, [DOWN]: { move: BACK }, [LEFT]: { move: STRAFE_LEFT }, [RIGHT]: { move: STRAFE_RIGHT }, [LB]: { turn: -1 }, [RB]: { turn: 1 } };
    if (moves[k]) return g.command(moves[k]);
    if (repeated) return;
    if (k === A) { const a = g.action(); if (a?.target) g.holdStrike(a); else a?.run?.(); }
    if (k === B) g.guard();
    if (k === X) g.toggleRest();
    if (k === Y) ui.tool('kit');
    if (k === LT) ui.screens.spells(this.caster());
    if (k === RT) g.listen();
    if (k === LS) g.travel();
    if (k === RS) ui.tool('inv');
    if (k === VIEW) ui.tool('map');
    if (k === MENU) ui.tool('menu');
  }

  // The first hero with mana to spare.
  caster() {
    const { party } = this.ui.game;
    return Math.max(0, party.findIndex((c) => c.alive && c.mp > 0));
  }

  navigate(k) {
    const { ui } = this;
    const dir = { [UP]: 'up', [DOWN]: 'down', [LEFT]: 'left', [RIGHT]: 'right' }[k];
    const root = ui.screens.current ? document.querySelector('#panel') : document.querySelector('#app');
    const items = [...root.querySelectorAll('button, input, select')].filter((e) => !e.disabled && e.offsetParent && !e.closest('[inert]'));
    const at = document.activeElement;
    if (dir) {
      if (at?.matches('input[type=range]') && (dir === 'left' || dir === 'right')) {
        if (dir === 'left') at.stepDown(); else at.stepUp();
        at.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      if (at?.matches('select') && (dir === 'left' || dir === 'right')) {
        at.selectedIndex = Math.max(0, Math.min(at.options.length - 1, at.selectedIndex + (dir === 'left' ? -1 : 1)));
        at.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      const inside = items.includes(at);
      const i = inside ? nearest(at.getBoundingClientRect(), items.map((e) => e.getBoundingClientRect()), dir) : 0;
      items[i]?.focus();
      items[i]?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (k === A && items.includes(at)) at.click();
    if (k === B) {
      if (ui.screens.current) ui.screens.close();
      else if (ui.game.mode === 'town' && ui.town.place !== 'square') ui.town.visit('square');
    }
    if (k === MENU && ui.game.party.length) { if (ui.screens.current) ui.screens.close(); else ui.screens.menu(); }
  }
}
