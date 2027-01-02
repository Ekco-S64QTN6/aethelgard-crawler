// Oakhaven: the hub between descents. Services and NPCs from Kaiacord's !rpg
// (world.py LOCATION_DATA, npc_registry, quest_registry, alchemy, Hemlock's stock).
import { icon } from './icons.js';
import { h, $, folk } from './dom.js';
import { itemDef, itemKind, itemLook, describeItem, canEquip } from '../game/items.js';
import { maxHp, maxMp, addToPack, removeFromPack, packHas, mod, gainXp, exchangeItems } from '../game/party.js';
import { RUINS_FLOORS } from '../game/levelgen.js';
import { describeJob, dropJob, postJobs } from '../game/bounties.js';
import { caravanPrice, caravanSold, caravanStock, spareGear } from '../game/shop.js';

const TALKABLE = { elara: 'Elder Elara', hemlock: 'Old Man Hemlock', barkeep: 'Mira', hooded_figure: 'The Hooded Figure', guard: 'Watchtower Guard', maren: 'Sister Maren', bard: 'Caelindra' };

export class Town {
  constructor(game, ui) {
    this.g = game;
    this.ui = ui;
    this.root = $('#town');
    this.place = 'square';
    this.root.addEventListener('click', () => {
      if (this.g.mode === 'town') this.g.emit('save');
    });
    this.spawnable = null;
  }

  show() { this.root.hidden = false; this.render(); }
  hide() { this.root.hidden = true; }

  chaMod() { return Math.max(0, ...this.g.party.map((c) => mod(c.stats.cha))); }
  buyPrice(key, value = itemDef(key).value) { return Math.max(1, Math.round(value * (1 - Math.min(0.1, 0.02 * this.chaMod())))); }
  sellPrice(key) { return Math.max(1, Math.floor((itemDef(key).value || 0) * 0.5 * (1 + Math.min(0.1, 0.02 * this.chaMod())))); }

  // Monsters that can appear somewhere below, so kill quests stay achievable.
  canSpawn() {
    if (this.spawnable) return this.spawnable;
    const D = this.g.data, s = new Set();
    for (const f of Object.values(D.spine.floors)) for (const r of Object.values(f.rooms)) if (r.monster_key) s.add(r.monster_key);
    for (const k of Object.values(D.spine.stair_guardians)) s.add(k);
    for (const t of Object.values(D.dungeon.encounter_tables.aeridor_ruins)) for (const [k] of t) s.add(k);
    for (const [th] of D.dungeon.location_theme_weights.aeridor_ruins) {
      const T = D.dungeon.themes[th];
      for (const lv of ['1', '2', '3', '4']) for (const k of [...(T.pools[lv] || []), ...(T.boss_pools[lv] || [])]) s.add(k);
    }
    this.spawnable = s;
    return s;
  }

  questDoable(q) {
    return q.tasks.every((t) => {
      if (t.startsWith('talk_')) return TALKABLE[t.slice(5)];
      if (t.startsWith('kill_')) return this.canSpawn().has(t.slice(5));
      return ['pray_shrine', 'complete_dungeon', 'look_crystals'].includes(t);
    });
  }

  visit(place) {
    this.place = place;
    this.render();
    this.root.scrollTop = 0;
  }

  render() {
    const places = [
      ['square', 'Town Square', 'The muddy square. The Tricklebrook gurgles under the bridge planks.'],
      ['hearth', 'The Stone Hearth', 'Rest, drink, rumours. Mira, Caelindra, and the corner table.'],
      ['store', "Hemlock's General Store", 'Buy and sell. Hemlock buys Aeridor shards.'],
      ['shrine', 'Shrine of the Silent Ones', 'Pray, heal, raise the fallen. The flame and the altar.'],
      ['hut', "Sister Maren's Hut", 'Alchemy from what you carry.'],
      ['elara', 'Elder Elara', 'Quests, and things she will not say.'],
      ['tower', 'The Watchtower', 'The guard keeps his eyes on the treeline.'],
      ['descend', 'The Aeridor Ruins', 'Descend into the Shattered Spires or ride the Resonance Lift.'],
    ];
    const current = places.find(([id]) => id === this.place);
    const square = this.place === 'square';
    const banner = h('div', { class: 'panorama' },
      h('h2', {}, current[1]), square ? null : h('button', { onclick: () => this.visit('square') }, '‹ Town Square'));
    const nav = h('nav', { class: 'locations' },
      ...places.slice(1).map(([id, name, sub]) => h('button', {
        class: id === 'descend' ? 'ruins' : '', onclick: () => this.visit(id),
      }, icon(id), h('span', {}, name, h('small', {}, sub)))));
    this.root.classList.toggle('square', square);
    this.root.dataset.place = this.place;
    this.root.replaceChildren(banner, h('div', { class: 'town-content' },
      square ? nav : null, this[`p_${this.place}`]()));
  }

  talk(id) {
    const g = this.g, n = g.data.lore.npcs[id];
    const topics = n.topics.filter((t) => !t.startsWith('['));
    const line = topics[Math.floor(Math.random() * topics.length)];
    g.log(`${n.name}: "${line}"`, 'lore');
    // Talking completes a quest whose other tasks are done.
    for (const [qid, st] of Object.entries(g.flags.quests)) {
      if (st.state !== 'active') continue;
      const q = g.data.lore.quests[qid];
      const t = `talk_${id}`;
      if (!q.tasks.includes(t) || st.done.includes(t)) continue;
      const others = q.tasks.filter((x) => x !== t && !x.startsWith('talk_'));
      if (others.every((x) => st.done.includes(x))) {
        st.done.push(t);
        if (q.tasks.every((x) => st.done.includes(x)) && !g.completeQuest(qid)) st.done.pop();
      }
    }
    return h('div', { class: 'speech' }, folk(id), h('div', {},
      h('h3', {}, n.name), h('div', { class: 'muted' }, n.dialogue_hook || n.description), h('p', { class: 'lore' }, `“${line}”`)));
  }

  npcButtons(ids) {
    const out = h('div', {});
    return [h('div', { class: 'row' }, ...ids.map((id) => h('button', { class: 'person', onclick: () => out.replaceChildren(this.talk(id)) }, folk(id), h('span', {}, h('small', {}, 'Talk to'), TALKABLE[id])))), out];
  }

  p_square() {
    const g = this.g, board = postJobs(g);
    return h('div', { class: 'notice' }, h('h3', {}, 'Notice board'),
      h('div', { class: 'jobs' }, ...board.jobs.map((job) => {
        const { from, text, why, done } = describeJob(job);
        const pay = `${job.gold} gold · ${job.xp} XP each${job.item ? ` · ${itemDef(job.item).name}` : ''}`;
        return h('article', { class: done ? 'job done' : 'job', title: `${why} (${from})` },
          h('strong', {}, text), h('small', {}, `${from} · `, h('span', { class: 'pay' }, pay)),
          h('div', { class: 'row' },
            h('div', { class: 'meter progress' }, h('i', { style: { width: `${Math.min(1, job.have / job.n) * 100}%` } }), h('span', {}, `${job.have} / ${job.n}`)),
            done ? h('button', { class: 'primary', onclick: () => { g.claimJob(job.serial); this.ui.hud.updated = false; this.render(); } }, 'Collect')
              : h('button', { class: 'quiet', title: 'Take this posting down and read the next one', onclick: () => { dropJob(g, job.serial); this.render(); } }, 'Pass')));
      })));
  }

  p_hearth() {
    const g = this.g;
    const living = g.party.filter((c) => c.alive);
    const cost = 5 * living.length;
    return h('div', {}, h('p', { class: 'lore' }, 'Low beams, a fire that is always lit, ale that is always warm. The Hooded Figure sits in the same corner as every night.'),
      h('div', { class: 'row' },
        h('button', { disabled: g.gold < cost, onclick: () => {
          g.gold -= cost;
          for (const c of living) { c.hp = maxHp(c, g.data); c.mp = maxMp(c); for (const k of Object.keys(c.cond)) if (c.cond[k] !== Infinity) delete c.cond[k]; }
          g.log(`You rest at the Stone Hearth (${cost} gold). Everyone wakes whole.`, 'good'); this.render();
        } }, `Rest (${cost} gold)`),
        h('button', { disabled: g.gold < 2, onclick: () => { g.gold -= 2; for (const c of living) c.hp = Math.min(maxHp(c, g.data), c.hp + 3); g.log('Ale Warmth: +3 HP all round. Mira does not charge for the second one.', 'good'); this.render(); } }, 'Drink (2 gold)')),
      ...this.npcButtons(['barkeep', 'hooded_figure', 'bard']));
  }

  p_store() {
    const g = this.g, D = g.data;
    const stock = Object.values(D.items.shop).flat().filter((k) => itemDef(k));
    const sellRows = [], spare = spareGear(g), worth = spare.reduce((sum, s) => sum + s.n * this.sellPrice(s.key), 0);
    for (const c of g.party) c.pack.forEach((it, i) => {
      if (!it || !itemDef(it.key)?.value || it.key.startsWith('lore:')) return;
      sellRows.push(h('button', { onclick: () => { g.gold += this.sellPrice(it.key); removeFromPack(c, it.key, 1); g.log(`Sold ${itemDef(it.key).name} for ${this.sellPrice(it.key)} gold.`); this.render(); } },
        this.picture(it.key), `${itemDef(it.key).name}${it.n > 1 ? ' x' + it.n : ''}`, h('small', {}, `${c.name} · sell for ${this.sellPrice(it.key)}`)));
    });
    return h('div', {}, h('p', { class: 'lore' }, 'Cluttered shelves, dried herbs and iron. Something sealed in wax on the top shelf. He does not look up when you enter.'),
      ...this.npcButtons(['hemlock']),
      ...this.caravan(),
      h('h3', { style: { marginTop: '12px' } }, 'On the shelves'),
      h('div', { class: 'grid-btns' }, ...stock.map((k) => h('button', { disabled: g.gold < this.buyPrice(k), onclick: () => {
        const to = g.party.find((c) => canEquip(c, k) && addToPack(c, k, 1)) || g.party.find((c) => addToPack(c, k, 1));
        if (!to) return g.log('Every pack is full.', 'bad');
        g.gold -= this.buyPrice(k); g.log(`Bought ${itemDef(k).name} (${to.name}).`); this.render();
      }, title: describeItem(k) }, this.picture(k), `${itemDef(k).name} · ${this.buyPrice(k)}g`, h('small', {}, describeItem(k, g.party))))),
      h('div', { class: 'row', style: { marginTop: '12px' } }, h('h3', { style: { margin: '0' } }, 'Sell'),
        spare.length ? h('button', { title: spare.map((s) => itemDef(s.key).name).join(', '), onclick: () => {
          for (const s of spare) removeFromPack(s.c, s.key, s.n);
          g.gold += worth;
          g.log(`Sold ${spare.length} outclassed ${spare.length > 1 ? 'pieces' : 'piece'} for ${worth} gold.`, 'good');
          this.render();
        } }, `Outclassed gear (${spare.length}) · ${worth}g`) : null),
      sellRows.length ? h('div', { class: 'grid-btns' }, ...sellRows) : h('p', { class: 'muted' }, 'Nothing to sell.'));
  }

  // What it is, beside its name.
  picture(key) {
    return h('img', { class: 'ware', alt: '', src: this.ui.assets.iconUrl(itemLook(key), this.ui.manifest) });
  }

  // Show who gains from each crate, so a price is never a guess.
  caravan() {
    const g = this.g, crates = caravanStock(g);
    if (g.deepest < 2) return [];
    return [h('h3', { style: { marginTop: '12px' } }, 'Off the caravan'),
      h('p', { class: 'muted' }, crates.length ? 'Salvage from the Deep. New crates come in when you reach a new floor.' : 'Every crate is sold. More will come once you have been deeper.'),
      h('div', { class: 'grid-btns' }, ...crates.map((k) => {
        const price = this.buyPrice(k, caravanPrice(k)), d = itemDef(k);
        const better = g.party.filter((c) => canEquip(c, k) && (c.equip[d.slot] ? itemDef(c.equip[d.slot]).tier : 0) < d.tier).map((c) => c.name);
        return h('button', { disabled: g.gold < price, onclick: () => {
          const to = g.party.find((c) => canEquip(c, k) && addToPack(c, k, 1)) || g.party.find((c) => addToPack(c, k, 1));
          if (!to) return g.log('Every pack is full.', 'bad');
          g.gold -= price;
          caravanSold(g, k);
          g.log(`Bought ${d.name} (${to.name}).`, 'good');
          this.render();
        } }, this.picture(k), `${d.name} · ${price}g`, h('small', {}, describeItem(k, g.party)), better.length ? h('small', { class: 'gain' }, `A step up for ${better.join(', ')}`) : null);
      }))];
  }

  p_shrine() {
    const g = this.g, D = g.data;
    const dead = g.party.filter((c) => !c.alive);
    const out = h('div', {});
    const lookFlame = () => { g.flags.flame = true; g.log('The flame moves in three interlocked spirals. The pattern stays with you after you look away.', 'lore'); this.checkSymbol(); this.render(); };
    const lookAltar = () => { g.flags.altar = true; g.log('Carved in a ring around the altar: flame - stone - silence - flame - stone - silence. The three-flame seal.', 'lore'); this.checkSymbol(); this.render(); };
    return h('div', {}, h('p', { class: 'lore' }, 'Crumbling stone, carvings worn smooth. Forest sounds stop at the threshold. Someone left fresh flowers this morning.'),
      h('div', { class: 'grid-btns' },
        h('button', { onclick: () => {
          for (const c of g.party) if (c.alive) { c.cond.blessed = 180; c.cond.attuned = 600; }
          g.questEvent('pray_shrine');
          g.log('You pray. The flame burns white-blue. The party is Blessed and Attuned (steadier against the Ley-Bleed).', 'good'); this.render();
        } }, 'Pray', h('small', {}, 'Blessed (+2 to hit) and Attuned: Ley feedback risk is lower.')),
        h('button', { disabled: g.flags.fountainUsed, onclick: () => { g.flags.fountainUsed = true; for (const c of g.party) if (c.alive) { c.hp = maxHp(c, D); c.mp = maxMp(c); } g.log('The sacred spring. Full health, once per visit.', 'good'); this.render(); } }, 'Drink from the fountain', h('small', {}, g.flags.fountainUsed ? 'Used this visit.' : 'Full heal, once per visit.')),
        h('button', { onclick: lookFlame }, 'Look at the flame', h('small', {}, g.flags.flame ? 'You carry its pattern.' : '')),
        h('button', { onclick: lookAltar }, 'Look at the altar', h('small', {}, g.flags.altar ? 'You read the inscription.' : '')),
        ...dead.map((c) => h('button', { disabled: g.gold < 25 * c.level, onclick: () => { g.gold -= 25 * c.level; c.alive = true; c.hp = Math.ceil(maxHp(c, D) / 2); g.log(`${c.name} returns, gasping. (${25 * c.level} gold)`, 'good'); this.ui.hud.buildParty(); this.render(); } }, `Raise ${c.name}`, h('small', {}, `${25 * c.level} gold`))),
        h('button', { disabled: g.gold < 100, onclick: () => { g.gold -= 100; for (const c of g.party) for (const m of gainXp(c, 60, D)) g.log(m, 'good'); g.log('You leave 100 gold in the offering bowl, beside the old copper coin and the tooth. (+60 XP each)'); this.render(); } }, 'Offer 100 gold', h('small', {}, '+60 XP each'))),
      out);
  }

  checkSymbol() {
    const g = this.g;
    if (g.flags.flame && g.flags.altar && !g.flags.symbolGiven) {
      if (!g.addItemToParty('symbol_of_the_silent_ones')) return g.log('Make room in a pack and examine the altar again.', 'bad');
      g.flags.symbolGiven = true;
      g.log('Flame and altar: the same pattern. You understand the three-flame seal. (Symbol of the Silent Ones: opens sealed shrines, silences cracked crystals, steadies casters against the Ley-Bleed.)', 'good');
    }
  }

  p_hut() {
    const g = this.g, D = g.data;
    const have = (k) => g.party.some((c) => packHas(c, k));
    const recipes = Object.entries(D.items.alchemy.recipes);
    return h('div', {}, h('p', { class: 'lore' }, 'A lean-to behind the shrine, thick with drying herbs. Her ledger has margin notes in an older, shakier hand.'),
      ...this.npcButtons(['maren']), this.questBoard('maren'),
      h('div', { class: 'grid-btns', style: { marginTop: '10px' } }, ...recipes.map(([id, r]) => {
        const ok = r.ingredients.every(have);
        return h('button', { disabled: !ok, onclick: () => {
          if (!exchangeItems(g.party, r.ingredients, [r.result])) return g.log('Make room for the brew first.', 'bad');
          g.log(`Brewed ${itemDef(r.result)?.name || r.name}.`, 'good'); this.render();
        } }, this.picture(r.result), r.name, h('small', {}, r.ingredients.map((k) => `${have(k) ? '✓' : '○'} ${itemDef(k)?.name || k}`).join(' + ')), h('small', {}, r.description));
      })));
  }

  questBoard(npc) {
    const g = this.g, D = g.data;
    const lvl = Math.max(...g.party.map((c) => c.level));
    const rows = Object.entries(D.lore.quests).filter(([, q]) => q.npc === npc && this.questDoable(q)).map(([id, q]) => {
      const st = g.flags.quests[id];
      const req = q.requirements?.level || 1;
      if (st?.state === 'done') return h('p', { class: 'muted' }, `${q.name}: complete.`);
      if (st) return h('p', {}, h('b', {}, q.name), ' (active) ', h('span', { class: 'muted' }, q.tasks.map((t) => `${st.done.includes(t) ? '✓' : '○'} ${t.replace(/_/g, ' ')}`).join('  ')));
      return h('div', { class: 'errand' }, h('button', { disabled: lvl < req, onclick: () => { g.flags.quests[id] = { state: 'active', done: [] }; g.log(`Quest accepted: ${q.name}.`, 'good'); this.render(); } }, `Accept: ${q.name}`),
        h('span', { class: 'lore' }, q.description), lvl < req ? h('span', { class: 'muted' }, `(level ${req})`) : null);
    });
    return rows.length ? h('div', { style: { marginTop: '10px' } }, h('h3', {}, 'Quests'), ...rows) : null;
  }

  p_elara() {
    return h('div', {}, h('p', { class: 'lore' }, 'A weary woman with silver-streaked hair and careful eyes. Her hands are folded on the table.'), ...this.npcButtons(['elara']), this.questBoard('elara'));
  }

  p_tower() {
    return h('div', {}, h('p', { class: 'lore' }, 'Rickety stairs, a view of the Whisperwood canopy. The guard does not turn from the window.'), ...this.npcButtons(['guard']), this.questBoard('guard'), this.questBoard('hooded_figure'));
  }

  p_descend() {
    const g = this.g;
    const stops = g.liftStops();
    return h('div', {}, h('p', { class: 'lore' }, 'Two days east through the Whisperwood, the Aeridor Ruins. Stone older than memory. The ground hums. Beneath them, the white spires lie toppled in the dark, and below the spires the Ironvein Deep goes down into the Spine of the World.'),
      h('div', { class: 'grid-btns' }, ...stops.map((L) => h('button', { class: 'primary', onclick: () => g.enterLevel(L, L === 1 ? 'up' : 'lift') },
        L === 1 ? 'Enter the Shattered Spires' : `Resonance Lift: ${g.levelInfo(L).name}`,
        h('small', {}, L === 1 ? (g.cycle ? `Descent ${g.cycle + 1}: new halls, and stronger things in them.` : 'The ruins, from the top.') : 'The lift stops at every fifth floor you have reached. Board it down there to ride home.')))),
      g.flags.victory ? h('div', { class: 'again' }, h('p', { class: 'lore' }, 'Elder Elara will not meet your eyes. “It is quiet. It was quiet the last time, too.”'),
        h('button', { onclick: () => {
          if (confirm('Begin a new descent? The party keeps its levels, gear, gold and codex. The dungeon is made anew, with stronger creatures, and this one is gone.')) { g.descendAgain(); this.visit('descend'); }
        } }, `Begin descent ${g.cycle + 2}`, h('small', {}, 'Keep the party. A new dungeon, a harder mountain.'))) : null);
  }
}

export { RUINS_FLOORS, itemKind };
