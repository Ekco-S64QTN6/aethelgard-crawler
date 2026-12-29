// Overlay screens: title, party setup, inventory, spells, automap, codex,
// menu, advancement, blackout, victory.
import { h, $, portrait, setPortrait } from './dom.js';
import { icon } from './icons.js';
import { mapPanel } from './map.js';
import { Rng } from '../core/rng.js';
import { monsterSprite } from '../engine/bestiary.js';
import { specialAttack } from '../game/monsters.js';
import {
  BASE_CLASSES, DEFAULT_PARTY, createCharacter, rollStats, maxHp, maxMp, attackMod, defense, critThreshold, attackCooldown, reach,
  equipFromPack, compareGear, unequip, addToPack, klass, raiseStat, xpFor, mod, SLOTS, PACK_SLOTS,
} from '../game/party.js';
import { itemDef, itemKind, describeItem, canEquip, isStackable, weaponReach } from '../game/items.js';
import { knownSpells, SPELLS, feedbackRisk, mitigation, bleedLabel, spellRange, amplification } from '../game/magic.js';
import { DIFFICULTIES } from '../game/game.js';
import { describeJob } from '../game/bounties.js';
import { settingsPanel } from './settings.js';
import { serialize, deserialize, saveToStorage, loadFromStorage, savedParties, latestParty } from '../game/save.js';

const span = (s) => { const m = Math.floor(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const STAT_NAMES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export class Screens {
  constructor(game, ui) {
    this.g = game;
    this.ui = ui;
    this.overlay = $('#overlay');
    this.panel = $('#panel');
    this.current = null;
    this.invChar = 0;
  }

  open(name, ...kids) {
    this.g.stopStrike();
    if (this.overlay.hidden) this.previousFocus = document.activeElement;
    this.g.input.length = 0;
    $('#app').inert = true;
    this.overlay.dataset.screen = name;
    if (this.current !== name) this.panel.scrollTop = 0;
    this.current = name;
    this.panel.replaceChildren(...kids.filter((k) => k !== null && k !== undefined && k !== false));
    this.overlay.hidden = false;
    const f = this.panel.querySelector('button:not(:disabled), input, select');
    if (f) f.focus({ preventScroll: true });
  }

  close() {
    if (['create', 'help-title', 'parties', 'settings-title'].includes(this.current)) return this.title();
    if (this.current === 'title' || this.current === 'blackout' || this.current === 'victory') return;
    if (this.g.mode === 'town' && this.current === 'inventory') this.g.emit('save');
    this.dismiss();
  }

  dismiss() {
    this.current = null;
    this.overlay.hidden = true;
    $('#app').inert = false;
    this.previousFocus?.focus({ preventScroll: true });
    this.g.emit('hand');
  }

  closeBtn() { return h('button', { class: 'close', onclick: () => this.close(), 'aria-label': 'Close' }, '✕'); }

  icon(key) {
    const k = itemKind(key);
    return this.ui.assets.iconUrl(k, this.ui.manifest);
  }

  // ── Title ─────────────────────────────────────────────────────────────────
  title() {
    const slots = savedParties();
    const latest = latestParty(slots);
    const free = slots.find(s => s.empty);
    const m = this.ui.manifest;
    this.ui.audio.setAmbient(null);
    this.ui.audio.setDanger(0);
    this.ui.audio.setScene('title');
    $('#cursor-item').hidden = true;
    const command = (symbol, text, onclick, main) => h('button', { class: main ? 'primary' : '', onclick },
      icon(symbol), text, h('span', { 'aria-hidden': true }, '◆'));
    const sound = h('button', { onclick: () => { this.ui.toggleMute(); updateSound(); } });
    const updateSound = () => {
      const muted = this.ui.audio.muted;
      sound.replaceChildren(icon(muted ? 'mute' : 'music'), muted ? 'Sound off' : 'Sound on');
    };
    updateSound();
    this.open('title', h('div', { class: 'title-screen' },
      h('img', { class: 'crest', alt: '', src: 'assets/art/crest.svg' }),
      h('h1', {}, h('span', {}, 'Aethelgard'), ' ', h('small', {}, 'Crawler')),
      h('p', { class: 'sub' }, 'A descent beneath the Aeridor Ruins'),
      h('nav', { class: 'title-commands' },
        latest && command('play', h('div', {}, 'Continue', h('div', { class: 'resume' },
          latest.party[0].name, ' · ', latest.floor ? `Floor ${latest.floor}` : 'Oakhaven')), () => this.resume(latest.slot), true),
        slots.some(s => !s.empty) && command('bag', 'Saved parties', () => this.parties()),
        command('sword', 'New party', () => free ? this.create(free.slot) : this.parties('create'), !latest),
        command('load', 'Import save', () => free ? this.importSave(free.slot) : this.parties('import')),
        command('book', 'How to play', () => this.help(true))),
      h('div', { class: 'settings' }, sound,
        h('button', { onclick: () => this.settings(true) }, icon('gear'), 'Settings')),
      m.credits ? h('p', { class: 'credits' }, m.credits) : null,
    ));
  }

  parties(action = 'load') {
    const slots = savedParties();
    const recent = latestParty(slots);
    const cards = slots.map(({ slot, party, savedAt, floor, gold, deepest, time, difficulty, won, invalid, empty }) => {
      const replace = action !== 'load' || invalid;
      const select = () => {
        if (action === 'import') return this.importSave(slot);
        if (empty || replace) return this.create(slot);
        this.resume(slot);
      };
      const label = empty ? 'New party' : replace ? 'Replace…' : 'Continue';
      return h('article', { class: 'save-row' },
        h('div', { class: 'save-faces' }, party ? party.map(c => portrait(c.portrait)) : icon('sword')),
        h('div', { class: 'save-info' },
          h('small', {}, `Slot ${slot + 1}`, recent?.slot === slot ? ' · Last played' : ''),
          h('h3', {}, party ? party.map(c => c.name).join(' · ') : invalid ? 'Unreadable save' : 'Open slot'),
          party && h('div', {}, floor ? `Floor ${floor}` : 'Oakhaven', ` · Deepest ${deepest || 0} · ${gold} gold`),
          party && h('small', { class: 'muted' }, [DIFFICULTIES[difficulty]?.name, time && span(time), won && 'Mountain Heart slain'].filter(Boolean).join(' · ')),
          savedAt && h('small', { class: 'muted' }, new Date(savedAt).toLocaleString())),
        h('div', { class: 'save-actions' },
          h('button', { class: recent?.slot === slot && !replace ? 'primary' : '', onclick: select }, label),
          !empty && h('button', { onclick: () => this.exportSave(loadFromStorage(slot)) }, 'Export')));
    });
    this.open('parties', this.closeBtn(), h('h2', {}, action === 'load' ? 'Saved parties' : 'Choose a slot to replace'),
      h('div', { class: 'save-list' }, ...cards));
  }

  resume(slot) {
    const saved = loadFromStorage(slot);
    if (saved) this.loadGame(saved, slot);
    else alert('This save is no longer available.');
  }

  exportSave(json) {
    if (!json) return;
    const blob = new Blob([json], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'aethelgard-save.json' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  importSave(slot = savedParties().find(s => s.empty)?.slot ?? this.g.saveSlot) {
    const inp = h('input', { type: 'file', accept: '.json,application/json', onchange: async () => {
      if (!inp.files[0]) return;
      if (!this.g.demo && loadFromStorage(slot) && !confirm(`Replace the saved party in slot ${slot + 1} with this file?`)) return;
      if (this.current === 'menu' && slot !== this.g.saveSlot && !this.ui.saveOnClose()
          && !confirm('Could not save the current party. Continue importing anyway?')) return;
      try { this.loadGame(await inp.files[0].text(), slot); }
      catch (error) { alert(`Could not read the file: ${error.message}`); }
    } });
    inp.click();
  }

  loadGame(save, slot) {
    try {
      deserialize(this.g, save, slot);
      this.dismiss();
      this.ui.onPartyReady();
      // Town saves on entry. An imported dungeon should survive an immediate reload too.
      if (this.g.mode === 'dungeon') this.g.emit('save');
    } catch (e) { alert(`Could not load the save: ${e.message}`); }
  }

  // ── Party setup ───────────────────────────────────────────────────────────
  create(slot = 0) {
    const D = this.g.data;
    const races = Object.keys(D.classes.races);
    const rng = new Rng((Math.random() * 2 ** 31) | 0);
    const portraitsFor = (race) => this.ui.manifest.portraits.filter((p) => p.race === race || p.race === 'any').map((p) => p.src);
    const slots = DEFAULT_PARTY.map((d, i) => ({ ...d, stats: rollStats(rng, d.race, D), pi: i }));
    const cols = slots.map((s, i) => {
      const img = portrait();
      const statBox = h('div', { class: 'stats' });
      const info = h('div', { class: 'muted', style: { fontSize: '12px' } });
      const paint = () => {
        const ps = portraitsFor(s.race);
        s.portrait = ps[((s.pi % ps.length) + ps.length) % ps.length];
        setPortrait(img, s.portrait);
        statBox.replaceChildren(...STAT_NAMES.map((k) => h('span', {}, `${k.toUpperCase()} ${String(s.stats[k]).padStart(2)}`)));
        const bonus = Object.entries(D.classes.races[s.race]).map(([k, v]) => `${k.toUpperCase()} +${v}`).join(', ');
        info.textContent = `${s.race}: ${bonus}. ${s.cls}: attacks with ${D.classes.attack_stat[s.cls].toUpperCase()}, ${D.classes.hp_per_level[s.cls]} HP/level.`;
      };
      const race = h('select', { 'aria-label': 'Race', onchange: (e) => { s.race = e.target.value; s.stats = rollStats(rng, s.race, D); s.pi = 0; paint(); } },
        ...races.map((r) => h('option', { value: r, selected: r === s.race }, r)));
      const cls = h('select', { 'aria-label': 'Class', onchange: (e) => { s.cls = e.target.value; paint(); } },
        ...BASE_CLASSES.map((c) => h('option', { value: c, selected: c === s.cls }, c)));
      const name = h('input', { value: s.name, maxlength: 16, 'aria-label': 'Name', oninput: (e) => { s.name = e.target.value || `Hero ${i + 1}`; } });
      paint();
      return h('div', { class: 'pc' },
        h('div', { class: 'muted', style: { fontSize: '11px', letterSpacing: '.1em' } }, i < 2 ? `FRONT RANK ${i + 1}` : `BACK RANK ${i - 1}`),
        h('div', { class: 'row', style: { justifyContent: 'center' } },
          h('button', { onclick: () => { s.pi--; paint(); }, 'aria-label': 'Previous portrait' }, '‹'), img,
          h('button', { onclick: () => { s.pi++; paint(); }, 'aria-label': 'Next portrait' }, '›')),
        name, race, cls, statBox,
        h('button', { onclick: () => { s.stats = rollStats(rng, s.race, D); paint(); }, title: 'Roll four dice and drop the lowest' }, 'Reroll attributes'),
        info);
    });
    let difficulty = 'adventurer';
    const note = h('span', { class: 'muted' }, DIFFICULTIES[difficulty].desc);
    const level = h('select', { 'aria-label': 'Difficulty', onchange: (e) => { difficulty = e.target.value; note.textContent = DIFFICULTIES[difficulty].desc; } },
      ...Object.entries(DIFFICULTIES).map(([id, d]) => h('option', { value: id, selected: id === difficulty }, d.name)));
    this.open('create',
      h('h2', {}, 'Your party', !this.g.demo && ` · Slot ${slot + 1}`),
      h('p', { class: 'muted' }, 'The front rank fights hand to hand. The back rank needs bows, wands, staves or spells. Every class can advance at level 5.'),
      h('div', { class: 'create' }, ...cols),
      h('div', { class: 'row difficulty' }, h('strong', {}, 'Difficulty'), level, note),
      h('div', { class: 'row', style: { marginTop: '14px', justifyContent: 'space-between' } },
        h('button', { onclick: () => this.title() }, 'Back'),
        h('button', { class: 'primary', onclick: () => {
          if (!this.g.demo && loadFromStorage(slot) && !confirm(`Replace the saved party in slot ${slot + 1}?`)) return;
          const party = slots.map((s) => createCharacter({ name: s.name.trim() || 'Nameless', race: s.race, cls: s.cls, portrait: s.portrait, stats: s.stats }, D, rng));
          this.g.seed = (Math.random() * 2 ** 31) | 0;
          this.g.startNew(party, slot, difficulty);
          this.dismiss();
          this.ui.onPartyReady();
        } }, 'Enter Oakhaven')));
  }

  kit(selected, message) {
    const g = this.g, stock = g.supplies();
    const keys = [...stock.keys()];
    const useful = key => g.party.some(c => g.supplyEffect(key, c));
    const priority = key => key === 'phoenix_feather' ? -2 : key === 'antidote' ? -1 : itemDef(key).hp_restore || 500;
    const choices = keys.filter(useful).sort((a, b) => priority(a) - priority(b));
    this.medicine = selected === undefined ? choices[0] || keys[0] : selected;
    const key = this.medicine;
    const supplies = h('div', { class: 'kit-stock' }, ...keys.map(id =>
      h('button', { class: id === key ? 'on' : '', 'aria-pressed': String(id === key), onclick: () => this.kit(id) },
        h('img', { src: this.icon(id), alt: '' }), itemDef(id).name, h('b', {}, '×' + stock.get(id)))));
    if (!keys.length) supplies.append(h('p', { class: 'muted' }, 'Out of supplies. Hemlock sells medicines in Oakhaven.'));
    const heroes = g.party.map((c, i) => {
      const effect = key && g.supplyEffect(key, c);
      const meter = (kind, n, max) => h('div', { class: 'meter ' + kind },
        h('i', { style: { width: n / max * 100 + '%' } }), h('span', {}, `${kind.toUpperCase()} ${n} / ${max}`));
      return h('button', { class: 'kit-hero', disabled: !effect, onclick: () => this.treat(i) },
        h('div', { class: 'kit-name' }, portrait(c.portrait),
          h('div', {}, h('div', { class: 'name' }, c.name),
            h('small', {}, !c.alive ? 'Fallen' : c.cond.poisoned ? 'Poisoned' : klass(c))), h('kbd', {}, i + 1)),
        meter('hp', Math.ceil(c.hp), maxHp(c, g.data)),
        maxMp(c) > 0 && meter('mp', Math.floor(c.mp), maxMp(c)),
        h('strong', {}, effect || '—'));
    });
    this.open('kit', this.closeBtn(), h('h2', {}, 'Field kit'),
      h('p', { class: 'muted' }, 'Choose a supply from any pack, then a hero. Use ← → and 1–4, or click. Press H to return.'),
      h('div', { class: 'kit-layout' }, supplies, h('div', { class: 'kit-party' }, ...heroes)),
      h('p', { class: 'kit-note', role: 'status' }, message || (key === 'phoenix_feather' ? 'Reserved for a fallen hero.' : key && itemDef(key).description)));
    supplies.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }

  cycleSupply(step) {
    const keys = [...this.g.supplies().keys()];
    if (!keys.length) return;
    const index = keys.indexOf(this.medicine);
    this.kit(keys[(index + step + keys.length) % keys.length]);
  }

  treat(i) {
    const g = this.g, c = g.party[i], key = this.medicine;
    if (!key) return;
    const effect = g.supplyEffect(key, c);
    if (g.useSupply(key, c)) {
      this.ui.hud.updated = false;
      // Leave nothing selected after the last dose, so a second tap can't spend another item.
      this.kit(g.supplies().has(key) ? key : null, `${c.name} · ${itemDef(key).name} · ${effect}`);
    }
  }

  // ── Inventory ─────────────────────────────────────────────────────────────
  inventory(i = this.invChar) {
    this.invChar = i;
    const g = this.g, D = g.data, c = g.party[i];
    const tip = h('div', { class: 'tip muted' }, g.hand ? `Holding ${itemDef(g.hand.key).name}. Select a slot to place it.`
      : 'Select an item to move, equip or use it. Double-click or right-click for quick use.');
    const showTip = (key) => {
      if (!key) return;
      const d = itemDef(key);
      tip.replaceChildren(h('div', { class: 'details' },
        h('strong', { style: { color: 'var(--gold)' } }, d.name), h('div', {}, describeItem(key)),
        d.description || d.desc ? h('div', { class: 'lore' }, d.description || d.desc) : null,
        d.value ? h('div', { class: 'muted' }, `Worth ${d.value} gold.`) : null));
    };
    const refresh = () => this.inventory(i);
    const equipOptions = (key, idx) => {
      const slot = itemDef(key).slot;
      const choices = g.party.map((p, j) => {
        const changes = compareGear(p, key, D);
        if (!changes) return null;
        const old = p.equip[slot];
        const blocked = slot === 'weapon' && j >= 2 && weaponReach(key) === 'melee';
        return h('button', { class: 'equip-choice', onclick: () => {
          const error = equipFromPack(p, idx, D, c);
          g.log(error || `${p.name} equips ${itemDef(key).name}.`, error ? 'bad' : 'good');
          refresh();
        } }, h('strong', {}, 'Equip · ' + p.name),
        h('small', {}, old ? 'Replaces ' + itemDef(old).name : 'Empty slot'),
        h('div', { class: 'changes' }, ...changes.map(({ name, delta }) => {
          const speed = name === 'Swing';
          return h('span', { class: (speed ? delta < 0 : delta > 0) ? 'gain' : 'loss' },
            `${name} ${delta > 0 ? '+' : ''}${delta}${speed ? 's' : ''}`);
        })),
        blocked ? h('small', { class: 'loss' }, 'Cannot strike from the back rank') : null);
      }).filter(Boolean);
      return choices.length ? h('div', { class: 'equip-options' }, ...choices) : h('p', { class: 'loss' }, 'No one can equip this.');
    };
    const slotEl = (it, label, onClick, onUse, idx) => h('button', {
      class: 'slot', title: it ? itemDef(it.key).name : label || 'Empty slot',
      onclick: (e) => {
        if (g.hand) return onClick();
        if (!it) return;
        this.panel.querySelector('.slot.on')?.classList.remove('on');
        e.currentTarget.classList.add('on');
        showTip(it.key);
        const gear = !label && SLOTS.includes(itemDef(it.key).slot);
        const problem = !gear && !label && g.itemProblem(c, it.key);
        if (gear) tip.append(equipOptions(it.key, idx));
        const details = tip.querySelector('.details');
        if (problem) details.append(h('div', { class: 'loss' }, problem));
        details.prepend(h('div', { class: 'row' }, gear ? null :
          h('button', { class: 'primary', onclick: onUse, disabled: !!problem }, label ? 'Unequip' : 'Use'),
          h('button', { onclick: onClick }, 'Pick up')));
      },
      oncontextmenu: (e) => { e.preventDefault(); if (!g.hand && it) onUse(); },
      ondblclick: () => { if (!g.hand && it) onUse(); },
      onmouseenter: () => { if (it && !g.hand && !this.panel.querySelector('.slot.on')) showTip(it.key); },
    }, label ? h('span', { class: 'lbl' }, label) : null, it ? h('img', { alt: '', src: this.icon(it.key) }) : null, it && it.n > 1 ? h('span', { class: 'n' }, it.n) : null);

    const equipEls = SLOTS.map((s) => slotEl(c.equip[s] ? { key: c.equip[s], n: 1 } : null, s, () => {
      if (g.hand) {
        const d = itemDef(g.hand.key);
        if (d.slot !== s) return g.log(`${d.name} doesn't go there.`);
        if (!canEquip(c, g.hand.key)) return g.log(`${c.name} (${klass(c)}) can't use ${d.name}.`);
        const old = c.equip[s];
        c.equip[s] = g.hand.key;
        g.hand = old ? { key: old, n: 1 } : null;
      } else if (c.equip[s]) { g.hand = { key: c.equip[s], n: 1 }; c.equip[s] = null; }
      c.hp = Math.min(c.hp, maxHp(c, D)); c.mp = Math.min(c.mp, maxMp(c));
      g.emit('hand'); refresh();
    }, () => { const e = unequip(c, s, D); if (e) g.log(e); refresh(); }));

    const packEls = c.pack.map((it, pi) => slotEl(it, null, () => {
      if (g.hand) {
        if (it && it.key === g.hand.key && isStackable(it.key)) { it.n += g.hand.n; g.hand = null; }
        else { c.pack[pi] = g.hand; g.hand = it; }
        if (c.pack[pi]) g.notePage(c.pack[pi].key);
      } else if (it) { g.hand = it; c.pack[pi] = null; }
      g.emit('hand'); refresh();
    }, () => {
      if (!it) return;
      const d = itemDef(it.key);
      if (SLOTS.includes(d.slot)) { const e = equipFromPack(c, pi, D); if (e) g.log(e); }
      else g.useItem(c, pi);
      refresh();
    }, pi));

    const next = c.level < 15 ? xpFor(c.level + 1, D) : null;
    const w = c.equip.weapon && itemDef(c.equip.weapon);
    const stats = h('div', { class: 'statgrid' },
      ...STAT_NAMES.flatMap((s) => [h('span', { class: 'muted' }, s.toUpperCase()), h('span', {}, `${c.stats[s]} (${mod(c.stats[s]) >= 0 ? '+' : ''}${mod(c.stats[s])})`,
        c.statPending ? h('button', { style: { padding: '0 6px', marginLeft: '6px' }, onclick: () => { raiseStat(c, s, D); refresh(); } }, '+') : null)]),
      h('span', { class: 'muted' }, 'HP'), h('span', {}, `${Math.ceil(c.hp)}/${maxHp(c, D)}`),
      h('span', { class: 'muted' }, 'Mana'), h('span', {}, maxMp(c) ? `${Math.floor(c.mp)}/${maxMp(c)}` : '-'),
      h('span', { class: 'muted' }, 'Attack'), h('span', {}, `${attackMod(c, D) >= 0 ? '+' : ''}${attackMod(c, D)} · d${w?.damage_die || 4} · crit ${critThreshold(c, D)}+`),
      h('span', { class: 'muted' }, 'Defense'), h('span', {}, String(defense(c, D))),
      h('span', { class: 'muted' }, 'Swing'), h('span', {}, `${attackCooldown(c).toFixed(1)}s, ${reach(c)}`),
      h('span', { class: 'muted' }, 'XP'), h('span', {}, next ? `${c.xp} / ${next}` : `${c.xp} (max)`));

    const others = g.party.map((p, j) => j === i ? null : h('button', { onclick: () => { [g.party[i], g.party[j]] = [g.party[j], g.party[i]]; this.ui.hud.buildParty(); this.inventory(j); } }, p.name)).filter(Boolean);

    this.open('inventory', this.closeBtn(),
      h('div', { class: 'tabs' }, ...g.party.map((p, j) => h('button', { class: j === i ? 'on' : '', onclick: () => this.inventory(j) }, p.name))),
      h('div', { class: 'inv' },
        h('div', {},
          h('div', { class: 'row' }, portrait(c.portrait),
            h('div', {}, h('div', {}, c.name), h('div', { class: 'muted' }, `${c.race} ${g.charTitle(c)}`), h('div', { class: 'muted' }, `Level ${c.level}`))),
          h('h3', { style: { marginTop: '12px' } }, 'Equipped'),
          h('div', { class: 'equip' }, ...equipEls),
          c.advPending ? h('button', { style: { marginTop: '10px' }, onclick: () => this.advance(i) }, 'Choose advancement') : null,
          h('div', { class: 'muted', style: { fontSize: '12px', marginTop: '12px' } }, 'Swap rank with:'),
          h('div', { class: 'row' }, ...others)),
        h('div', {}, h('h3', {}, 'Pack'), h('div', { class: 'slots' }, ...packEls)),
        h('div', {}, h('h3', {}, 'Statistics'), stats,
          c.statPending ? h('p', { class: 'muted' }, `${c.statPending} stat point(s) to spend.`) : null),
        tip));
  }

  advance(i) {
    const g = this.g, c = g.party[i], D = g.data;
    const opts = D.classes.advanced[c.cls];
    this.open('advance', this.closeBtn(), h('h2', {}, `${c.name}: the path forward`),
      h('p', { class: 'lore' }, '"If you\'re choosing a path forward, come back and speak to me first. Some paths have aftereffects." Sister Maren'),
      h('div', { class: 'grid-btns' }, ...Object.entries(opts).map(([name, o]) => h('button', { onclick: () => { g.advanceChar(c, name); this.inventory(i); } },
        o.is_stay ? `Stay a ${name}` : name, h('small', {}, o.description), h('small', {}, Object.entries(o.bonuses).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(', '))))));
  }

  // ── Spells ────────────────────────────────────────────────────────────────
  spells(slot) {
    const g = this.g, c = g.party[slot];
    if (!c) return;
    const ids = knownSpells(c);
    const field = g.mode === 'dungeon' ? g.bleedHere() : 0;
    const mit = mitigation(c, g.partyHasSymbol());
    this.open('spells', this.closeBtn(), h('h2', {}, `${c.name}: spells`),
      h('p', { class: 'muted' }, `${bleedLabel(field)} Ley-Bleed · +${Math.round((amplification(field) - 1) * 100)}% power · ${Math.round(mit * 100)}% mitigation. Estimates include local power, before wards, vulnerabilities or feedback.`),
      ids.length ? h('div', { class: 'grid-btns' }, ...ids.map((id) => {
        const s = SPELLS[id];
        const risk = feedbackRisk(field, s.power, mit);
        const problem = g.spellProblem(slot, s);
        const estimate = s.dice ? spellRange(c, s, field, g.data).join('–') + (s.kind.startsWith('heal') ? ' HP' : ' damage')
          : (s.dur * amplification(field)).toFixed(1) + 's';
        return h('button', { class: 'spell-choice', disabled: !!problem, onclick: () => { this.close(); g.cast(slot, id); } },
          `${s.name} · ${s.mp} mana`, h('small', {}, s.desc),
          h('small', { style: { color: 'var(--ley)' } }, `${estimate} · ${Math.round(risk * 100)}% feedback risk`),
          problem ? h('small', { class: 'loss' }, problem) : null);
      })) : h('p', {}, `${c.name} knows no spells yet.`));
  }

  // ── Automap ───────────────────────────────────────────────────────────────
  map() {
    const g = this.g;
    if (g.mode !== 'dungeon') return;
    this.open('map', this.closeBtn(), h('h2', {}, g.level.meta.name),
      mapPanel(g, () => { this.ui.hud.mapKey = null; }, () => { this.close(); g.travel(); }));
  }

  // ── The Resonance Lift ────────────────────────────────────────────────────
  lift() {
    const g = this.g;
    if (g.mode !== 'dungeon') return;
    const blocked = g.threatNear();
    this.open('lift', this.closeBtn(), h('h2', {}, 'The Resonance Lift'),
      h('p', { class: 'lore' }, 'A brass cage hung on a single sustained note. The Guild never learned what was singing it.'),
      blocked ? h('p', { class: 'loss' }, 'It will not close its doors with enemies this near.') : null,
      h('div', { class: 'grid-btns' }, ...g.liftRoutes().map((L) => h('button', {
        class: L ? '' : 'primary', disabled: blocked, onclick: () => { this.dismiss(); g.rideLift(L); },
      }, L ? g.levelInfo(L).name : 'Up to Oakhaven', h('small', {}, L ? (L > g.L ? 'Down' : 'Up') : 'Rest, trade, collect your pay and ride back to this floor.')))));
  }

  settings(fromTitle = false) {
    this.open(fromTitle ? 'settings-title' : 'settings', this.closeBtn(), h('h2', {}, 'Settings'),
      settingsPanel(this.ui, () => this.settings(fromTitle)),
      this.ui.manifests.classic ? h('div', { class: 'row' }, h('button', { onclick: () => this.ui.toggleClassic().then(() => this.settings(fromTitle)) },
        `Art pack: ${this.ui.manifest.packName}`), h('small', { class: 'muted' }, 'Original art or the Dungeon Hack+ classic pack.')) : null);
  }

  chronicle() {
    const g = this.g, s = g.flags.stats || {}, n = (k) => Math.round(s[k] || 0).toLocaleString();
    const top = Object.entries(g.flags.kills).sort((a, b) => b[1] - a[1])[0];
    const rows = [
      ['Time below', span(s.time || 0)], ['Deepest floor', g.deepest ? g.levelInfo(g.deepest).name : 'None yet'], ['Difficulty', g.hardship.name], g.cycle && ['Descent', String(g.cycle + 1)],
      ['Steps taken', n('steps')], ['Creatures slain', n('kills')], ['Stair guardians', n('guardians')], ['Damage dealt', n('dealt')], ['Damage taken', n('taken')],
      ['Heroes fallen', n('falls')], ['Blackouts', n('blackouts')], ['Spells cast', n('spells')], ['Ley-Bleeds', n('bleeds')],
      ['Crystals silenced', n('sealed')], ['Chests opened', n('chests')], ['Hidden niches', n('niches')], ['Pits', n('pits')],
      ['Lore pages', `${g.flags.pagesFound.length} / ${Object.keys(g.data.lore.pages).length}`], ['Jobs paid', String(g.flags.bounties?.paid || 0)],
      top && ['Favourite quarry', `${g.data.monsters[top[0]]?.name || top[0]} (${top[1]})`],
      g.flags.victory && ['Mountain Heart', `Slain after ${span(g.flags.victory.time)} on ${DIFFICULTIES[g.flags.victory.difficulty]?.name || 'Adventurer'}`],
    ].filter(Boolean);
    return h('dl', { class: 'chronicle' }, ...rows.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))));
  }

  // ── Codex ─────────────────────────────────────────────────────────────────
  codex(tab = 'lore') {
    const g = this.g, D = g.data;
    const tabs = h('div', { class: 'tabs' }, ...[['lore', 'Lore Codex'], ['bestiary', 'Bestiary'], ['quests', 'Quests'], ['chronicle', 'Chronicle']].map(([k, n]) => h('button', { class: k === tab ? 'on' : '', onclick: () => this.codex(k) }, n)));
    let body;
    if (tab === 'lore') {
      body = h('div', {}, ...Object.entries(D.lore.sets).map(([set, [name]]) => {
        const pages = Object.entries(D.lore.pages).filter(([, p]) => p[0] === set);
        return h('div', { style: { marginBottom: '14px' } }, h('h3', {}, `${name} (${pages.filter(([id]) => g.flags.pagesFound.includes(id)).length}/${pages.length})${g.flags.setsDone.includes(set) ? ' ✓' : ''}`),
          ...pages.map(([id, p]) => g.flags.pagesFound.includes(id) ? h('p', {}, h('b', {}, p[1]), ' ', h('span', { class: 'lore' }, p[2])) : h('p', { class: 'muted' }, '???')));
      }));
    } else if (tab === 'bestiary') {
      const seen = Object.keys(g.flags.seenMonsters).filter(k => D.monsters[k]).reverse();
      const entries = h('div', { class: 'bestiary' });
      const count = h('span', { class: 'muted' });
      const search = h('input', { type: 'search', placeholder: 'Find a creature…', 'aria-label': 'Find a creature', hidden: !seen.length });
      const filter = () => {
        const term = search.value.trim().toLowerCase();
        let matches = 0;
        for (const row of entries.children) {
          row.hidden = !row.dataset.name.includes(term);
          if (!row.hidden) matches++;
        }
        labelCount(matches, term);
      };
      const labelCount = (n, term) => {
        count.textContent = term ? `${n} matching creatures` : `${seen.length} of ${Object.keys(D.monsters).length} creatures recorded`;
      };
      for (const k of seen) {
        const m = D.monsters[k];
        const special = specialAttack({ key: k, family: m.family });
        const tex = monsterSprite(this.ui.assets, this.ui.manifest, k, m.family);
        const preview = h('canvas', { width: tex?.w || 1, height: tex?.h || 1, 'aria-hidden': true });
        if (tex) preview.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(tex.px.buffer), tex.w, tex.h), 0, 0);
        entries.append(h('article', { 'data-name': `${m.name} ${m.family} ${m.tier} ${special.name}`.toLowerCase() }, preview,
          h('div', {}, h('h3', {}, m.name), h('small', {}, `${m.family} · ${m.tier} · ${g.flags.kills[k] || 0} slain`),
            h('p', {}, h('b', { style: { color: special.color } }, special.name + ' '), special.detail),
            h('p', { class: 'lore' }, m.desc))));
      }
      search.oninput = filter;
      labelCount(seen.length, '');
      body = h('div', {}, h('div', { class: 'row' }, search, count), entries,
        !seen.length ? h('p', { class: 'lore' }, 'Creatures you encounter in the dungeon will appear here.') : null);
    } else if (tab === 'chronicle') {
      body = this.chronicle();
    } else {
      const qs = Object.entries(g.flags.quests), jobs = g.flags.bounties?.jobs || [];
      body = h('div', {}, jobs.length ? h('h3', {}, 'From the notice board') : null,
        ...jobs.map((job) => { const { from, text, done } = describeJob(job); return h('p', {}, h('b', {}, text), ` ${job.have} / ${job.n}`, done ? ' ✓' : '', h('br'), h('span', { class: 'muted' }, done ? 'Collect your pay in the Town Square.' : `Posted by ${from}. Pays ${job.gold} gold.`)); }),
        h('h3', {}, 'Quests'), qs.length ? null : h('p', { class: 'muted' }, 'No quests yet. Speak with people in Oakhaven.'),
        ...qs.map(([id, st]) => { const q = D.lore.quests[id]; return h('p', {}, h('b', {}, q.name), st.state === 'done' ? ' (complete)' : '', h('br'), h('span', { class: 'lore' }, q.description), h('br'),
          h('span', { class: 'muted' }, q.tasks.map((t) => `${st.done.includes(t) ? '✓' : '○'} ${t.replace(/_/g, ' ')}`).join('  '))); }));
    }
    this.open('codex', this.closeBtn(), tabs, body);
  }

  // ── Menu, help ────────────────────────────────────────────────────────────
  menu() {
    const g = this.g;
    this.open('menu', this.closeBtn(), h('h2', {}, 'Menu', !g.demo && ` · Slot ${g.saveSlot + 1}`),
      h('div', { class: 'grid-btns' },
        h('button', { disabled: g.demo, onclick: () => { saveToStorage(g) ? g.log('Game saved.', 'good') : g.log('Saving failed (storage unavailable).', 'bad'); this.close(); } }, 'Save', h('small', {}, g.demo ? 'Disabled in demo mode.' : 'Also saves every minute, on every stair and in town.')),
        h('button', { disabled: g.demo || !loadFromStorage(g.saveSlot), onclick: () => this.resume(g.saveSlot) }, 'Load last save'),
        h('button', { onclick: () => this.exportSave(serialize(g)) }, 'Export save file'),
        h('button', { onclick: () => this.importSave() }, 'Import save file'),
        h('button', { onclick: () => this.settings() }, 'Settings', h('small', {}, 'Sound, text size, step speed, difficulty.')),
        h('button', { onclick: () => this.help() }, 'How to play', h('small', {}, 'Keys, controller, and how the Deep works.')),
        h('button', { onclick: () => {
          if (this.ui.desktop && !this.ui.saveOnClose() && !confirm('Saving failed. Return to the title anyway?')) return;
          this.title();
        } }, this.ui.desktop ? 'Save & return to title' : 'Quit to title')));
  }

  help(fromTitle = false) {
    this.open(fromTitle ? 'help-title' : 'help', h('button', { class: 'close', onclick: () => (fromTitle ? this.title() : this.close()) }, '✕'),
      h('h2', {}, 'How to play'),
      h('table', { class: 'keys' }, ...[
        ['W / ↑', 'step forward'], ['S / ↓', 'step back'], ['A / D', 'strafe left / right'], ['Q / E, ← / →', 'turn 90°'],
        ['1 - 4', 'attack with party member 1-4 (each has its own cooldown)'], ['Shift + 1 - 4', 'recast that member\'s last spell'],
        ['Space', 'interact or strike once. Hold Space or the Strike button to keep attacking the same foe'],
        ['F', 'guard against one attack from ahead for 0.65 seconds. Guard recovers in 4 seconds'],
        ['H', 'open the field kit. Choose medicine with the left and right arrows and a hero with 1–4.'],
        ...(this.ui.desktop ? [['F11 / Alt + Enter', 'toggle fullscreen'], ['Ctrl + Q', 'save and quit. Switching windows pauses combat.']] : []),
        ['L', 'listen for a direction toward the next lever, key, guardian or stair'],
        ['R', 'make or break camp. Time passes four times faster while resting'], ['I', 'inventory'], ['M', 'automap'], ['T', 'walk to the waypoint pinned on the map. Any key, or a creature, stops you'],
        ['C', 'Lore Codex, bestiary, quests and chronicle'], ['Esc', 'menu / close'],
        ['Controller', 'left stick moves, shoulders turn. A interact or strike, B guard, X rest, Y field kit, LT spells, RT listen, left stick click travels, View opens the map'],
      ].map(([k, v]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, v)))),
      h('p', {}, 'Click things in the view to use them: levers, wall buttons, keyholed doors, shrines, crystals, inscriptions, chests, and items on the floor in front of you. Picked-up items ride on the cursor: click a portrait to stow them or the floor to drop them.'),
      h('p', {}, 'Only the front rank can melee. Bows, wands, staves and spells work from the back. Monsters strike whichever rank faces them. Opening a panel pauses the dungeon.'),
      h('p', {}, 'Watch the bar below a foe’s health. Use Guard when it turns red. Awakened guardians can fire back up to three steps along a clear corridor. Duck around a corner to break their line of sight.'),
      h('p', {}, 'Named attacks target your square. Step away until the attack lands or face the attacker and guard. The enemy is then exposed for 1.5 seconds and takes 25% extra damage from weapons and spells. Check the Bestiary for each creature’s attack.'),
      h('p', {}, 'Select a tile or landmark on the map to pin a route through explored ground. Each floor remembers its own waypoint. Listen for a hint beyond the edge of the map.'),
      h('p', {}, h('b', {}, 'The Ley-Bleed. '), 'Aeridor’s crystal network is cracked. Check the reading beside the minimap before casting. Stronger spells can trigger surges, backlash, silence, quakes or blight. Blessings and attunement steady a caster. Study the flame and altar at Oakhaven’s shrine to learn how to silence a cracked crystal for good.'),
      h('p', {}, h('b', {}, 'The way home. '), 'The Resonance Lift stops at Ironvein Deep 1, 5, 10 and every fifth floor after. Its brass door is close to the arrival stairs: ride it up to Oakhaven to rest, trade and collect pay from the notice board, then back down to any stop you have found. A pit drops you one floor past its guardian, at the price of some bruises.'),
      h('p', {}, 'Every floor\'s stairs down are guarded. Levers raise portcullises; keys open locked doors; wall buttons hide niches. If the whole party falls, they wake at the Oakhaven Shrine, poorer.'));
  }

  blackout() {
    this.open('blackout', h('h2', {}, 'Blackout'),
      h('p', { class: 'lore' }, 'Darkness. Then the smell of wax and old flowers. You wake on the cold floor of the Shrine of the Silent Ones in Oakhaven, with one breath of life apiece and lighter purses.'),
      h('p', { class: 'muted' }, 'Lost 10% of XP and 5% of gold.'),
      h('button', { onclick: () => { this.dismiss(); this.g.goTown(); } }, 'Get up'));
  }

  victory() {
    this.open('victory', h('h2', {}, 'The Mountain Heart is still'),
      h('p', { class: 'lore' }, 'The heartbeat in the stone falters, and stops. For the first time in a thousand years the Spine of the World is quiet. Somewhere far above, the flame at the Oakhaven Shrine burns an ordinary yellow.'),
      h('p', { class: 'lore' }, '"It is done. The bones of Aeridor can finally rest. And so can we." Elder Elara'),
      h('h3', {}, 'The chronicle of ', this.g.party.map((c) => c.name).join(', ')), this.chronicle(),
      h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => { this.dismiss(); this.g.goTown('You return to Oakhaven as the ones who went all the way down.'); } }, 'Return to Oakhaven')));
  }
}

export { addToPack, PACK_SLOTS };
