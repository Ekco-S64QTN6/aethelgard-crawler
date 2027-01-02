import { DX, DY } from '../engine/grid.js';
import { directions, knownRoute, landmarks, samePoint, validWaypoint } from '../game/navigation.js';
import { h } from './dom.js';
import { icon, iconPath } from './icons.js';

const colors = {
  up: '#bbf3a5', down: '#bbf3a5', chest: '#ffe18a', loot: '#efffff', key: '#ffed8e',
  lock: '#ff9977', gate: '#efcca0', trap: '#ff9674', crystal: '#75f5ff', shrine: '#dcadff',
  button: '#ffdd80', lever: '#ffdd80', door: '#dacbae', lift: '#75f5ff', pit: '#ff9674',
};
const symbol = kind => kind === 'crystal' ? 'gem' : kind;
const paths = new Map();

// Fit the known part of the floor, so a first room doesn't get lost on a
// 49-tile map. The minimap and close-up stay centered on the party.
export function mapBounds(lv, p, fixed = 0) {
  if (fixed) return { ox: p.x - (fixed >> 1), oy: p.y - (fixed >> 1), span: fixed };
  let left = p.x, top = p.y, right = left, bottom = top;
  for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++) {
    if (!lv.seen[lv.idx(x, y)]) continue;
    left = Math.min(x, left); right = Math.max(x, right);
    top = Math.min(y, top); bottom = Math.max(y, bottom);
  }
  const span = Math.max(11, right - left + 3, bottom - top + 3);
  return { ox: Math.floor((left + right + 1 - span) / 2), oy: Math.floor((top + bottom + 1 - span) / 2), span };
}

function glyph(ctx, kind, x, y, scale, spent) {
  if (!paths.has(kind)) paths.set(kind, new Path2D(iconPath(symbol(kind))));
  const path = paths.get(kind);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale / 24, scale / 24);
  ctx.translate(-12, -12);
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#1a1109';
  ctx.stroke(path);
  ctx.lineWidth = 3;
  ctx.strokeStyle = spent ? '#8d8171' : colors[kind];
  ctx.stroke(path);
  ctx.restore();
}

// Different sides of the same wall can carry different controls. Keep the
// glyphs near their edges and use the same centers for hit testing.
function center(m) {
  const { x, y, dir } = m;
  return dir === undefined ? [x + 0.5, y + 0.5] : [x + 0.5 + DX[dir] * 0.68, y + 0.5 + DY[dir] * 0.68];
}

export function pointAt(marks, tx, ty) {
  const x = Math.floor(tx), y = Math.floor(ty);
  let point = { x, y }, best = Infinity;
  for (const m of marks) {
    if (m.dir === undefined || m.x + DX[m.dir] !== x || m.y + DY[m.dir] !== y) continue;
    const [cx, cy] = center(m);
    const distance = (cx - tx) ** 2 + (cy - ty) ** 2;
    if (distance < best) {
      best = distance;
      point = { x: m.x, y: m.y, dir: m.dir };
    }
  }
  return point;
}

// Both maps use the same projection, landmarks and known-ground route.
export function drawMap(canvas, game, { mini = false, close = false, marks = landmarks(game.level) } = {}) {
  const lv = game.level, p = game.mover, point = lv.waypoint;
  const bounds = mapBounds(lv, p, mini ? 11 : close ? 15 : 0);
  const { ox, oy, span } = bounds;
  const size = mini ? 18 : Math.ceil(1000 / span);
  canvas.width = canvas.height = span * size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0d0906';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(size, size);
  ctx.translate(-ox, -oy);
  ctx.lineJoin = ctx.lineCap = 'round';
  for (let y = oy; y < oy + span; y++) for (let x = ox; x < ox + span; x++) {
    if (!mini) {
      ctx.fillStyle = '#130e0a';
      ctx.fillRect(x, y, 0.98, 0.98);
    }
    if (!lv.inBounds(x, y) || !lv.seen[lv.idx(x, y)]) continue;
    if (lv.isSolid(x, y)) {
      ctx.fillStyle = '#3b2f23';
      ctx.fillRect(x, y, 0.98, 0.98);
      ctx.fillStyle = '#54442f';
      ctx.fillRect(x, y, 0.98, 0.07);
      continue;
    }
    const ley = Math.min(1, lv.ley[lv.idx(x, y)]);
    ctx.fillStyle = `rgb(${124 - ley * 34},${104 + ley * 42},${76 + ley * 68})`;
    ctx.fillRect(x, y, 0.96, 0.96);
    const c = lv.cell(x, y);
    if (c?.door && !c.door.locked) glyph(ctx, 'door', x + 0.5, y + 0.5, 0.83, c.door.open >= 1);
  }

  const path = point && knownRoute(lv, p, point);
  if (path?.length) {
    ctx.beginPath();
    ctx.moveTo(p.x + 0.5, p.y + 0.5);
    for (const cell of path) ctx.lineTo(cell.x + 0.5, cell.y + 0.5);
    ctx.strokeStyle = '#1c130b';
    ctx.lineWidth = 0.24;
    ctx.stroke();
    ctx.setLineDash([0.2, 0.3]);
    ctx.strokeStyle = '#ffe68e';
    ctx.lineWidth = 0.15;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  for (const mark of marks) {
    const { dir, kind, spent } = mark;
    const wall = dir !== undefined;
    const [cx, cy] = center(mark);
    if (wall && mini) {
      ctx.fillStyle = spent ? '#8d8171' : colors[kind];
      ctx.fillRect(cx - 0.18, cy - 0.18, 0.36, 0.36);
    } else glyph(ctx, kind, cx, cy, wall ? 0.48 : 0.86, spent);
  }
  if (point) {
    ctx.strokeStyle = '#ffda75';
    ctx.lineWidth = 0.095;
    ctx.strokeRect(point.x + 0.03, point.y + 0.03, 0.9, 0.9);
  }
  // Leave the warning on the original square when the party steps away.
  for (const m of lv.monsters) {
    if (!m.alive || !m.windup) continue;
    const { x, y } = m.windup;
    ctx.fillStyle = '#bd301ccb';
    ctx.fillRect(x, y, 1, 1);
    ctx.strokeStyle = '#ff9774';
    ctx.lineWidth = 0.11;
    ctx.strokeRect(x + 0.04, y + 0.04, 0.92, 0.92);
  }
  ctx.translate(p.x + 0.5, p.y + 0.5);
  ctx.rotate(p.dir * Math.PI / 2);
  ctx.fillStyle = '#ffda75';
  ctx.lineWidth = 0.08;
  ctx.strokeStyle = '#462d0e';
  ctx.beginPath();
  ctx.moveTo(0, -0.55);
  ctx.lineTo(0.43, 0.42);
  ctx.lineTo(0, 0.22);
  ctx.lineTo(-0.43, 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  const name = marks.find(m => samePoint(m, point))?.name || 'Waypoint';
  return { ...bounds, name, guide: point ? directions(point, path) : null, next: path?.[0]?.dir };
}

export function mapPanel(game, onChange, onTravel) {
  const lv = game.level;
  const marks = landmarks(lv);
  const canvas = h('canvas', { id: 'automap', 'aria-label': 'Explored ground, north up. Select a tile to pin it.' });
  const title = h('strong'), status = h('div', { class: 'muted', role: 'status' });
  const clear = h('button', { onclick: () => select(null) }, 'Clear');
  const zoom = h('button', { onclick: () => { close = !close; paint(); } });
  const walk = h('button', { class: 'primary', title: 'Walk the marked route (T)', onclick: onTravel }, 'Walk there');
  const controls = h('div', { class: 'row' }, walk, zoom, clear);
  const list = h('div', { class: 'landmarks' });
  const rows = [];
  let close = false, view;

  function paint() {
    view = drawMap(canvas, game, { marks, close });
    title.textContent = lv.waypoint ? view.name : 'Set a waypoint';
    status.textContent = view.guide || 'Choose a known tile or landmark.';
    clear.hidden = !lv.waypoint;
    walk.hidden = !lv.waypoint || !knownRoute(lv, game.mover, lv.waypoint)?.length;
    zoom.textContent = close ? 'Fit map' : 'Zoom in';
    zoom.hidden = mapBounds(lv, game.mover).span <= 15;
    controls.hidden = zoom.hidden && clear.hidden;
    for (const { row, point } of rows) {
      const selected = samePoint(point, lv.waypoint);
      row.classList.toggle('on', selected);
      row.setAttribute('aria-pressed', String(selected));
    }
  }

  function select(point) {
    if (point && !validWaypoint(lv, point)) {
      status.textContent = 'Choose explored ground or a marked wall.';
      return;
    }
    lv.waypoint = point && !samePoint(lv.waypoint, point) ? point : null;
    close = false;
    paint();
    onChange();
  }

  canvas.onclick = e => {
    const rect = canvas.getBoundingClientRect();
    const x = view.ox + (e.clientX - rect.left) * view.span / rect.width;
    const y = view.oy + (e.clientY - rect.top) * view.span / rect.height;
    select(pointAt(marks, x, y));
  };

  const priority = ['down', 'key', 'lock', 'lever', 'gate', 'chest', 'lift', 'shrine', 'button', 'pit', 'up', 'loot', 'crystal', 'trap'];
  const active = marks.filter(m => !m.spent).sort((a, b) => priority.indexOf(a.kind) - priority.indexOf(b.kind));
  for (const { x, y, dir, kind, name } of active) {
    const point = dir === undefined ? { x, y } : { x, y, dir };
    const row = h('button', { onclick: () => select(point) }, icon(symbol(kind)), h('span', {}, name), h('small', {}, `${x}, ${y}`));
    row.style.setProperty('--marker', colors[kind]);
    rows.push({ row, point });
    list.append(row);
  }
  paint();
  return h('div', { class: 'map-panel' },
    h('div', { class: 'chart' }, canvas, h('span', { class: 'north' }, '↑ N')),
    h('div', { class: 'map-notes' },
      h('div', { class: 'map-destination' }, icon('pin'), h('div', {}, title, status)),
      controls,
      h('h3', {}, 'Landmarks'), list,
      active.length ? null : h('div', { class: 'muted' }, 'No landmarks in sight yet.'),
      h('small', { class: 'muted' }, 'Gold marks your route. Cyan ground means stronger Ley-Bleed. Routes avoid known traps, locks and lowered gates.')));
}
