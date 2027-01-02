// Party panel (2x2 grid: front rank over back rank), message log, status line.
import { h, $, portrait } from './dom.js';
import { maxHp, maxMp, addToPack, klass, reach } from '../game/party.js';
import { itemDef, itemLook } from '../game/items.js';
import { knownSpells, SPELLS, bleedLabel } from '../game/magic.js';
import { GUARD_WINDOW, GUARD_COOLDOWN, CAMP_SPEED } from '../game/game.js';
import { canStrike, specialAttack, onTarget } from '../game/monsters.js';
import { DIR_NAMES } from '../engine/grid.js';

import { drawMap } from './map.js';
import { icon } from './icons.js';

function label(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

const seconds = t => (Math.ceil(Math.max(0, t) * 10) / 10).toFixed(1) + 's';

const COND_LABEL = {
  blessed: ['Blessed', 'buff'], fortified: ['Fortified', 'buff'], embered: ['Embered', 'buff'], lucky: ['Lucky', 'buff'],
  attuned: ['Attuned', 'buff'], tree_memory: ['Tree Memory', 'buff'], xp_boost: ['XP+', 'buff'], hunters_focus: ['Focus', 'buff'],
  torchlit: ['Torch', 'buff'], wisp_ward: ['Wisp Ward', 'buff'], mirror_resolve: ['Resolve', 'buff'],
  silenced: ['Silenced', 'debuff'], poisoned: ['Poisoned', 'debuff'], weakened: ['Weakened', 'debuff'],
};

export class Hud {
  constructor(game, ui) {
    this.g = game;
    this.ui = ui;
    this.cards = [];
    this.logEl = $('#log');
    for (const [id, name] of Object.entries({ inv: 'bag', kit: 'medicine', map: 'map', codex: 'book', menu: 'menu' })) {
      $(`[data-ui="${id}"]`).prepend(icon(name));
    }
    for (const [id, name] of Object.entries({ compass: 'compass', ley: 'gem', gold: 'gold', travel: 'descend', quests: 'elara' })) {
      const root = $('#' + id);
      root.replaceChildren(icon(name), h('span', {}, root.textContent));
    }
    $('#guard').prepend(icon('shield'));
    game.on('hint', hint => {
      const { x, y } = game.mover;
      this.hint = { ...hint, x, y, until: game.time + 5 };
    });
    game.on('impact', (m, value, style, slot, crit) => {
      if (m !== game.monsterAhead(3)) return;
      const el = h('b', { class: 'impact ' + (crit ? 'critical' : style) },
        typeof value === 'number' ? (crit ? 'Crit ' : '−') + value : value);
      if (slot % 2 === 0) el.classList.add('left');
      $('#view-wrap').append(el);
      setTimeout(() => el.remove(), 800);
    });
    game.on('banner', (title, sub, text) => this.banner(title, sub, text));
    game.on('mode', (mode) => {
      this.updated = false;
      this.met = null;
      $('#banner').hidden = true;
      $('[data-ui="map"]').disabled = mode !== 'dungeon';
      this.hint = null;
      $('#encounter').hidden = $('#flank').hidden = $('#bearing').hidden = true;
      for (const el of document.querySelectorAll('.impact')) el.remove();
      this.mapKey = null;
      if (mode === 'town') label($('#deepest'), game.deepest ? 'Deepest floor · ' + game.levelInfo(game.deepest).name : 'The Shattered Spires await your party.');
    });
    game.on('log', (m, cls) => this.log(m, cls));
  }

  log(msg, cls = '') {
    const li = h('li', { class: cls }, msg);
    this.logEl.append(li);
    while (this.logEl.children.length > 80) this.logEl.firstChild.remove();
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  // A floor's name on arrival, a stair guardian's when it first bars the way.
  banner(title, sub = '', text = '', cls = '') {
    const el = $('#banner');
    el.className = cls;
    el.replaceChildren(h('small', {}, sub), h('strong', {}, title), text ? h('span', {}, text) : '');
    el.hidden = false;
    el.style.animation = 'none';
    void el.offsetWidth;   // restart the fade
    el.style.animation = '';
    clearTimeout(this.bannerOut);
    this.bannerOut = setTimeout(() => { el.hidden = true; }, 4200);
  }

  icon(kind) { return this.ui.assets.iconUrl(kind, this.ui.manifest); }

  buildParty() {
    const root = $('#party');
    root.replaceChildren();
    this.cards = [];
    this.g.party.forEach((c, i) => {
      if (i === 0) root.append(h('div', { class: 'rank' }, 'Front rank'));
      if (i === 2) root.append(h('div', { class: 'rank' }, 'Back rank'));
      const pic = portrait(c.portrait);
      const name = h('div', { class: 'name' });
      const cls = h('div', { class: 'cls' });
      const hp = h('div', { class: 'meter hp', title: 'Hit points' }, h('i'), h('span'));
      const mp = h('div', { class: 'meter mp', title: 'Mana' }, h('i'), h('span'));
      const chips = h('div', { class: 'chips' });
      const wIcon = h('img', { alt: '' });
      const atk = h('button', { class: 'act', onclick: () => {
        if (i >= 2 && reach(c) === 'melee') this.ui.screens.inventory(i);
        else this.g.attack(i);
      } }, h('span', { class: 'key' }, String(i + 1)), wIcon, h('span', { class: 'lbl' }, 'Attack'), h('div', { class: 'cd' }));
      const spell = h('button', { class: 'act', title: `Spells (Shift+${i + 1} recasts the last one)`, onclick: () => this.ui.screens.spells(i) },
        h('span', { class: 'key' }, `⇧${i + 1}`), h('span', { class: 'lbl' }, 'Cast'), h('div', { class: 'cd' }));
      const top = h('button', { class: 'top', title: 'Open inventory, or stow the held item', onclick: () => this.clickPortrait(i) },
        pic, h('div', { class: 'who' }, name, cls));
      const card = h('div', { class: 'card' }, top, hp, mp, chips, h('div', { class: 'acts' }, atk, spell));
      root.append(card);
      this.cards.push({ card, name, cls, hp, mp, chips, atk, spell, wIcon, wKey: null, chipKey: '' });
    });
  }

  clickPortrait(i) {
    const g = this.g, c = g.party[i];
    if (g.hand) {
      if (addToPack(c, g.hand.key, g.hand.n)) {
        g.log(`${c.name} stows ${itemDef(g.hand.key).name}.`);
        g.notePage(g.hand.key);
        g.hand = null;
        g.emit('hand');
      } else g.log(`${c.name}'s pack is full.`);
      return;
    }
    this.ui.screens.inventory(i);
  }

  update() {
    this.updated = true;
    const g = this.g, D = g.data;
    g.party.forEach((c, i) => {
      const e = this.cards[i];
      if (!e) return;
      label(e.name, c.name);
      label(e.cls, `${klass(c)} · Lv ${c.level}`);
      const mh = maxHp(c, D), mm = maxMp(c);
      e.hp.firstChild.style.width = `${Math.max(0, (c.hp / mh) * 100)}%`;
      label(e.hp.lastChild, c.alive ? `HP  ${Math.ceil(c.hp)} / ${mh}` : 'Fallen');
      e.mp.style.visibility = mm ? 'visible' : 'hidden';
      e.card.classList.toggle('plain', !mm);
      if (mm) { e.mp.firstChild.style.width = `${(c.mp / mm) * 100}%`; label(e.mp.lastChild, `MP  ${Math.floor(c.mp)} / ${mm}`); }
      e.card.classList.toggle('dead', !c.alive);
      e.card.classList.toggle('hit', c.flash > 0.2);
      e.card.classList.toggle('wounded', c.alive && c.hp <= mh * 0.3);
      const wk = c.equip.weapon || 'fist';
      if (e.wKey !== wk) {
        e.wKey = wk;
        const blocked = i >= 2 && reach(c) === 'melee';
        e.wIcon.src = this.icon(c.equip.weapon ? itemLook(c.equip.weapon) : 'weapon');
        label(e.atk.querySelector('.lbl'), blocked ? 'Rearm' : 'Attack');
        e.atk.querySelector('.key').hidden = blocked;
        e.atk.title = blocked ? 'Equip a ranged weapon or swap ranks'
          : `Attack with ${c.equip.weapon ? itemDef(c.equip.weapon).name : 'bare hands'} (${i + 1})`;
      }
      const left = Math.max(0, c.ready - g.time);
      const frac = c.alive ? Math.min(1, left / (c.cdTotal || 1)) : 1;
      e.atk.querySelector('.cd').style.height = `${frac * 100}%`;
      e.spell.querySelector('.cd').style.height = `${frac * 100}%`;
      e.atk.disabled = !c.alive || left > 0;
      e.spell.disabled = !c.alive || left > 0 || !knownSpells(c).length;
      e.spell.hidden = !mm;
      const timers = k => COND_LABEL[k]?.[1] === 'debuff' && Number.isFinite(c.cond[k]) ? ` ${Math.ceil(c.cond[k])}s` : '';
      const ck = Object.keys(c.cond).map(k => k + timers(k)).join(',') + (c.statPending ? '|s' : '') + (c.advPending ? '|a' : '');
      if (ck !== e.chipKey) {
        e.chipKey = ck;
        const chips = Object.keys(c.cond).filter((k) => COND_LABEL[k]).map((k) => h('span', { class: 'chip ' + COND_LABEL[k][1] }, COND_LABEL[k][0] + timers(k)));
        if (c.advPending) chips.push(h('span', { class: 'chip alert' }, 'Advance!'));
        if (c.statPending) chips.push(h('span', { class: 'chip alert' }, '+Stat'));
        e.chips.replaceChildren(...chips);
      }
    });
    $('[data-ui="kit"]').classList.toggle('urgent', g.party.some(c => !c.alive || c.cond.poisoned || c.hp <= maxHp(c, D) * 0.3));
    label($('#where'), g.floorLabel());
    label($('#gold span'), `${g.gold} gold`);
    if (g.mode === 'dungeon') this.updateDungeon();
    const hint = $('#hand-hint');
    if (g.hand) { hint.hidden = false; label(hint, `Holding ${itemDef(g.hand.key).name}${g.hand.n > 1 ? ' ×' + g.hand.n : ''}. Choose a portrait to stow it or the floor to drop it.`); }
    else hint.hidden = true;
  }

  updateDungeon() {
    const g = this.g, p = g.mover, lv = g.level;
    const f = g.bleedHere();
    label($('#compass span'), `${g.compass()} · Listen`);
    label($('#ley span'), `Ley-Bleed · ${bleedLabel(f)} (${f.toFixed(2)})`);
    const guardian = lv.monsters.find((m) => m.guardian);
    const goal = lv.meta.finalBossId ? 'Slay the Mountain Heart' : guardian?.alive ? 'Defeat the stair guardian' : 'Find the stairs down';
    const action = g.action();
    label($('#action span'), action?.label || 'Interact');
    $('#action').disabled = !action?.run && !action?.target;
    label($('#action kbd'), action?.target ? 'Hold Space' : 'Space');
    label($('#rest span'), g.resting ? 'Break camp' : 'Rest');
    // Refresh after movement and while mechanisms and map features change.
    const mapKey = [p.x, p.y, p.dir, Math.floor(g.time * 4)].join();
    if (mapKey !== this.mapKey) {
      const { name, guide, next } = drawMap($('#mini'), g, { mini: true });
      const arrow = next === undefined ? '' : ['↑', '→', '↓', '←'][(next - p.dir) & 3] + ' ';
      this.route = guide && name + ' · ' + arrow + guide;
      this.mapKey = mapKey;
    }
    const objective = $('#objective');
    objective.classList.toggle('pinned', !!this.route && !g.resting);
    label(objective, g.resting ? `Resting · time ×${CAMP_SPEED}` : this.route ? (g.travelling ? 'Walking · ' : '') + this.route : goal);

    const enemy = g.monsterAhead(3);
    const incoming = enemy && canStrike(lv, enemy, p) && onTarget(enemy, p) && enemy.held <= 0;
    const urgent = incoming && enemy.tAttack <= GUARD_WINDOW;
    const guarding = g.guardUntil > g.time;
    const cooldown = Math.max(0, g.guardReady - g.time);
    const guard = $('#guard');
    guard.hidden = !(incoming || guarding);
    $('#rest').hidden = !guard.hidden;
    guard.disabled = cooldown > 0;
    guard.classList.toggle('ready', !!urgent && !cooldown);
    guard.classList.toggle('active', guarding);
    guard.style.setProperty('--cooldown', 100 * cooldown / GUARD_COOLDOWN + '%');
    label($('#guard span'), guarding ? 'Guarding' : cooldown ? seconds(cooldown) : 'Guard');
    $('#encounter').hidden = !enemy;
    if (enemy?.guardian && this.met !== enemy.id) {
      this.met = enemy.id;
      this.banner(enemy.name, lv.meta.finalBossId === enemy.id ? 'At the bottom of the world' : 'Stair guardian', '', 'foe');
    }
    if (enemy) {
      const distance = Math.abs(p.x - enemy.x) + Math.abs(p.y - enemy.y);
      label($('#enemy-name'), enemy.name);
      label($('#enemy-hp'), `${enemy.hp} / ${enemy.maxHp}`);
      $('#encounter i').style.width = (enemy.hp / enemy.maxHp * 100) + '%';
      const special = enemy.windup && enemy.held <= 0;
      const open = enemy.exposed > 0;
      const prefix = open ? `Exposed +25% (${seconds(enemy.exposed)}) · ` : enemy.ward ? `Ward ${enemy.ward}% · ` : enemy.guardian ? 'Guardian · ' : '';
      let status;
      if (special) {
        const prompt = !incoming ? 'Stay clear' : guarding ? 'Guarding' : cooldown > enemy.tAttack ? 'Step away' : 'Step or guard';
        status = `${specialAttack(enemy).name} · ${seconds(enemy.tAttack)} · ${prompt}`;
      } else {
        status = prefix + (enemy.held > 0 ? `Held · ${seconds(enemy.held)}` : !incoming ? `${distance} steps · ranged`
          : `${distance > 1 ? 'Bolt' : 'Attack'} in ${seconds(enemy.tAttack)}`);
      }
      label($('#enemy-info'), status);
      $('#encounter').classList.toggle('exposed', open || !!(special && !incoming));
      $('#encounter').classList.toggle('danger', !!urgent);
      $('#encounter').classList.toggle('guarding', guarding);
      $('#windup').hidden = !(incoming || special);
      if (incoming || special) $('#windup i').style.width = Math.max(0, 1 - enemy.tAttack / (enemy.windup?.duration || enemy.atkCd)) * 100 + '%';
    }
    const sides = ['Right', 'Behind', 'Left'].flatMap((side, i) => {
      const m = g.monsterAhead(3, i + 1);
      if (!m || !canStrike(lv, m, p) || !onTarget(m, p)) return [];
      return m.windup && m.held <= 0 ? [`${side} · ${specialAttack(m).name} ${seconds(m.tAttack)}`] : [side];
    });
    $('#flank').hidden = !sides.length;
    if (sides.length) label($('#flank'), 'Enemy · ' + sides.join(' / '));
    const hint = this.hint;
    if (hint && (p.x !== hint.x || p.y !== hint.y || g.time >= hint.until || enemy || sides.length)) this.hint = null;
    const bearing = $('#bearing');
    const track = !this.hint && this.route && !enemy && !sides.length && !g.resting;
    bearing.classList.toggle('tracking', !!track);
    bearing.hidden = (!this.hint && !track) || !!g.hand;
    if (track) label(bearing, this.route);
    else if (!bearing.hidden) {
      const goal = { lever: 'Lever', key: 'Key', lock: 'Lock', carrier: 'Key bearer', guardian: 'Guardian', stairs: 'Stairs' }[hint.kind];
      const dir = ['↑', '→', '↓', '←'][(hint.dir - p.dir) & 3];
      label(bearing, !hint.steps && hint.kind === 'key' ? 'Key at your feet' : `${goal}  ·  ${dir}  ${DIR_NAMES[hint.dir]}`);
    }
  }
}

export function spellSummary(c) {
  return knownSpells(c).map((id) => ({ id, ...SPELLS[id] }));
}

export { klass };
