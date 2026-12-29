// Waypoints use the party's own map. The optional Listen hint is independent
// and can still lead the party into unexplored passages.
import { DX, DY, DIR_NAMES, opposite } from '../engine/grid.js';
import { itemDef } from './items.js';

function seen(lv, x, y) {
  return lv.inBounds(x, y) && !!lv.seen[lv.idx(x, y)];
}

export function validWaypoint(lv, point) {
  if (!point) return false;
  const { x, y, dir } = point;
  if (!Number.isInteger(x) || !Number.isInteger(y) || !seen(lv, x, y) || lv.isSolid(x, y)) return false;
  if (dir === undefined) return true;
  if (![0, 1, 2, 3].includes(dir)) return false;
  const wx = x + DX[dir], wy = y + DY[dir];
  return seen(lv, wx, wy) && !!lv.face(wx, wy, opposite(dir));
}

export function samePoint(a, b) {
  return !!a && !!b && a.x === b.x && a.y === b.y && a.dir === b.dir;
}

// A wall landmark is addressed from its usable side. A single cell can have
// several faces, including different mechanisms on opposite walls.
export function landmarks(lv) {
  const out = [];
  for (const [pos, c] of lv.cells) {
    const [x, y] = pos.split(',').map(Number);
    if (!seen(lv, x, y) || lv.isSolid(x, y)) continue;
    const add = (kind, name) => out.push({ x, y, kind, name });
    if (c.stairs) add(c.stairs, c.stairs === 'up' ? 'Stairs up' : 'Stairs down');
    if (c.door?.locked) add('lock', 'Locked door');
    if (c.gate && !c.gate.target) add('gate', 'Portcullis');
    if (c.chest && !c.chest.opened) add('chest', 'Unopened chest');
    if (c.plate?.armed && !c.plate.hidden) add('trap', 'Pressure plate');
    if (c.pit) add('pit', 'Pit to the next floor');
    if (c.items.length) {
      const key = c.items.find(it => itemDef(it.key)?.slot === 'key');
      if (key) add('key', itemDef(key.key).name);
      else add('loot', c.items.length === 1 ? itemDef(c.items[0].key)?.name || 'Loot' : 'Loot pile');
    }
  }
  for (const [pos, face] of lv.faces) {
    const [wx, wy, side] = pos.split(',').map(Number);
    const x = wx + DX[side], y = wy + DY[side], dir = opposite(side);
    if (!seen(lv, x, y) || !seen(lv, wx, wy)) continue;
    const name = { lever: 'Lever', button: 'Wall button', shrine: 'Shrine', crystal: 'Ley crystal', lift: 'Resonance Lift' }[face.kind];
    if (!name) continue;
    const spent = face.used || face.on || (face.kind === 'crystal' && face.sealed);
    out.push({ x, y, dir, name, kind: face.kind, spent: !!spent });
  }
  return out;
}

// Trace a shortest path over known ground. Stairs, locks, lowered gates
// and discovered traps can be destinations, never intermediate steps.
// A closed ordinary door can be opened along the route.
export function knownRoute(lv, p, point) {
  if (!validWaypoint(lv, point)) return null;
  const dist = lv.bfs(point.x, point.y, (x, y) => {
    if (x === p.x && y === p.y) return true;
    if (!seen(lv, x, y) || lv.isSolid(x, y)) return false;
    const c = lv.cell(x, y);
    return !c?.stairs && !c?.pit && !c?.door?.locked && !(c?.gate && !c.gate.target)
      && !(c?.plate?.armed && !c.plate.hidden);
  });
  let { x, y } = p;
  let left = dist[lv.idx(x, y)];
  if (left < 0) return null;
  const path = [];
  while (left > 0) {
    const next = lv.openNeighbors(x, y).find(([nx, ny]) => dist[lv.idx(nx, ny)] === left - 1);
    if (!next) return null;
    const [nx, ny, dir] = next;
    path.push({ x: nx, y: ny, dir });
    x = nx; y = ny; left--;
  }
  return path;
}

export function directions(point, path) {
  if (!path) return 'No clear route on your map';
  if (!path.length) return point.dir === undefined ? 'You are here' : 'Face ' + DIR_NAMES[point.dir];
  return DIR_NAMES[path[0].dir] + ' · ' + path.length + (path.length === 1 ? ' step' : ' steps');
}
