// Boot, main loop, input, and the bridge from game state to the renderer.
import { loadData, browserReader } from './game/data.js';
import { initItems, itemLook } from './game/items.js';
import { Game, DEATH_TIME, LID_TIME } from './game/game.js';
import { Renderer } from './engine/renderer.js';
import { Assets, loadManifests, resolveManifest, manifestSources, themeTextures, illustratedSprites } from './engine/assets.js';
import { Audio } from './engine/audio.js';
import { CombatEffects } from './engine/effects.js';
import { Motes } from './engine/motes.js';
import { monsterSprite, creatureEffects } from './engine/bestiary.js';
import { FORWARD, BACK, STRAFE_LEFT, STRAFE_RIGHT } from './engine/movement.js';
import { Hud } from './ui/hud.js';
import { Screens } from './ui/screens.js';
import { Town } from './ui/town.js';
import { loadPrefs, savePrefs, applyPrefs } from './ui/settings.js';
import { Tips } from './ui/tips.js';
import { Gamepad } from './ui/gamepad.js';
import { saveToStorage } from './game/save.js';
import { $ } from './ui/dom.js';
import { ckey } from './engine/grid.js';

const MONSTER_H = { trivial: 0.62, easy: 0.73, medium: 0.81, hard: 0.88, deadly: 0.94, boss: 0.98 };
// The colour a creature crumbles in (ABGR).
const EMBERS = { undead: 0xffb4c878, ooze: 0xff3ca078, plant: 0xff3c8cb4, construct: 0xffbeb478, horror: 0xffc8648c, demon: 0xff2846f0 };

class UI {
  async boot() {
    this.desktop = location.protocol === 'aethelgard:';
    const data = await loadData(browserReader);
    initItems(data);
    this.manifests = await loadManifests();
    const prefs = this.prefs = loadPrefs();
    applyPrefs(prefs);
    this.useClassic = prefs.classic && !!this.manifests.classic;
    this.assets = new Assets();
    this.audio = new Audio();
    this.audio.muted = prefs.muted;
    for (const bus of Object.keys(this.audio.volumes)) this.audio.volumes[bus] = prefs[bus];
    await this.applyManifest();
    this.game = new Game(data);
    this.game.queries = { visibleCells: () => this.renderer.visibleCells };
    this.canvas = $('#view');
    this.fitView();
    this.effects = new CombatEffects(this.game);
    this.motes = new Motes();
    this.hud = new Hud(this.game, this);
    this.screens = new Screens(this.game, this);
    this.town = new Town(this.game, this);
    this.tips = new Tips(this, $('#tip'));
    this.pad = new Gamepad(this);
    this.wire();
    $('#boot').hidden = true;
    this.screens.title();
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    // The desktop window requests a save here before closing. Also used by tools/shoot.sh.
    window.__aethelgard = this;
    const q = new URLSearchParams(location.search);
    if (q.get('demo')) await this.demo(q);
  }

  // The view fills its frame. The party's portraits stand over its sides on a
  // wide window, so the 90 degrees ahead fit between them and what lies beyond
  // runs on behind. Large windows are drawn smaller and scaled up, and smaller
  // still on a slow machine (frame() sets sharp).
  fitView() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement;
    const scale = w && h ? Math.min(1, Math.sqrt(620000 / (w * h))) * (this.sharp || 1) : 1;
    const W = 2 * Math.round((w || 800) * scale / 2), H = 2 * Math.round((h || 500) * scale / 2);
    const sides = matchMedia('(min-width: 961px)').matches ? 2 * (document.querySelector('#party .card')?.offsetWidth || 0) + 40 : 0;
    const focal = Math.round(Math.min(Math.max(w - sides, w * 0.5) / 2 * scale || W / 2, Math.max(H / 1.25, W / 3)));
    if (this.renderer?.H === H && this.renderer.W === W && this.renderer.focal === focal) return;
    const old = this.renderer;
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');
    this.renderer = new Renderer(W, H, focal);
    this.image = new ImageData(new Uint8ClampedArray(this.renderer.buf.buffer), W, H);
    if (old?.textures) this.renderer.setTextures(old.textures);
    this.floorMap = null;   // repaint, also behind an open panel
  }

  // ?demo=1&seed=7&L=5&script=ffrf&ui=map&classic=1: a scripted start used for
  // screenshots. f/b forward/back, l/r turn, L/R strafe, 1-4 attack.
  async demo(q) {
    if (q.get('classic') && this.manifests.classic && !this.useClassic) await this.toggleClassic();
    const { Rng } = await import('./core/rng.js');
    const { DEFAULT_PARTY, createCharacter } = await import('./game/party.js');
    const g = this.game, D = g.data, rng = new Rng(42);
    g.demo = true;
    const ports = (race) => this.manifest.portraits.filter((p) => p.race === race || p.race === 'any');
    const party = DEFAULT_PARTY.map((hero, i) => {
      const portraits = ports(hero.race);
      return createCharacter({ ...hero, portrait: portraits[i % portraits.length].src }, D, rng);
    });
    g.seed = Number(q.get('seed') || 7);
    g.startNew(party);
    this.screens.dismiss();
    this.onPartyReady();
    const L = Number(q.get('L') || 0);
    if (L) {
      g.enterLevel(L, 'up');
      if (q.get('px')) g.mover.place(Number(q.get('px')), Number(q.get('py')), Number(q.get('pd') || 0));
      if (q.get('at') === 'lift' && g.level.meta.lift) g.mover.place(g.level.meta.lift.x, g.level.meta.lift.y, g.level.meta.lift.dir);
      if (q.get('at') === 'pit') {
        const spot = [...g.level.cells].find(([, c]) => c.pit)?.[0].split(',').map(Number);
        if (spot) { const [x, y, d] = g.level.openNeighbors(...spot)[0]; g.mover.place(x, y, (d + 2) & 3); }
      }
      if (q.get('god')) for (const c of g.party) { c.baseHp = 9999; c.hp = 9999; }
      for (const ch of q.get('script') || '') {
        const cmd = { f: { move: FORWARD }, b: { move: BACK }, L: { move: STRAFE_LEFT }, R: { move: STRAFE_RIGHT }, l: { turn: -1 }, r: { turn: 1 } }[ch];
        if (cmd) { g.runCommand(cmd); g.mover.update(1); } else if ('1234'.includes(ch)) g.attack(Number(ch) - 1);
      }
      g.markSeen();
    }
    const ui = q.get('ui');
    if (ui === 'inv') this.screens.inventory(0);
    if (ui === 'map') this.screens.map();
    if (ui === 'codex') this.screens.codex();
    if (ui === 'spells') this.screens.spells(3);
    if (ui === 'title') this.screens.title();
    if (ui === 'create') this.screens.create();
    if (ui === 'settings') this.screens.settings();
    if (ui === 'lift') this.screens.lift();
    if (ui === 'chronicle') this.screens.codex('chronicle');
    if (ui === 'victory') g.victory();
    if (q.get('town')) { this.town.place = q.get('town'); this.town.render(); }
  }

  async applyManifest() {
    this.manifest = resolveManifest(this.manifests, this.useClassic);
    await Promise.all([this.assets.loadAll(manifestSources(this.manifest)), this.useClassic ? null : this.assets.loadArt()]);
    illustratedSprites(this.assets, this.manifest);
    this.audio.setMap(this.manifest.sfx);
    this.themeCache = new Map();
  }

  async toggleClassic() {
    this.useClassic = !this.useClassic;
    this.savePreferences();
    await this.applyManifest();
    if (this.game.level) this.setTheme(this.game.level.meta.theme);
    if (this.game.party.length) this.hud.buildParty();
  }

  savePreferences() {
    this.prefs.classic = this.useClassic;
    this.prefs.muted = this.audio.muted;
    savePrefs(this.prefs);
  }

  toggleMute() {
    const muted = this.audio.toggleMute();
    this.savePreferences();
    return muted;
  }

  saveOnClose() {
    const g = this.game;
    if (g.demo || !g.party.length || g.mode === 'title' || ['title', 'parties', 'create', 'help-title', 'settings-title'].includes(this.screens.current)) return true;
    return saveToStorage(g);
  }

  setTheme(theme) {
    if (!this.themeCache.has(theme)) this.themeCache.set(theme, themeTextures(this.assets, this.manifest, theme));
    this.renderer.setTextures(this.themeCache.get(theme));
    this.motes.setTheme(theme);
    this.theme = theme;
  }

  onPartyReady() {
    this.updateCursor();
    this.hud.buildParty();
    if (this.game.mode === 'town') this.town.show(); else this.town.hide();
  }

  wire() {
    const g = this.game;
    g.on('sfx', (n, at, opts) => this.audio.play(n, { at, listener: g.mover, ...opts, vol: opts?.tread ? 0.5 : 1 }));
    g.on('ambient', (t) => this.audio.setAmbient(t));
    g.on('save', () => {
      if (!g.demo && !saveToStorage(g)) g.log('Autosave failed. Use Menu → Export save file to keep your progress.', 'bad');
    });
    g.on('hand', () => this.updateCursor());
    g.on('inventory', i => this.screens.inventory(i));
    g.on('lift', () => this.screens.lift());
    g.on('reset', () => {
      $('#log').replaceChildren();
      this.screens.invChar = 0;
      this.updateCursor();
    });
    g.on('mode', (m) => {
      $('#app').dataset.mode = m;
      this.tips.reset();
      this.danger = 0;
      this.audio.setScene(m === 'dungeon' ? g.level.meta.theme : m === 'blackout' ? null : m);
      this.audio.setDanger(0);
      if (m === 'town' || m === 'dungeon') {
        const log = $('#log');
        log.scrollTop = log.scrollHeight;
        if (window.innerWidth <= 960) window.scrollTo(0, 0);
      }
      if (m === 'town') { this.town.place = 'square'; this.town.show(); this.hud.buildParty(); g.emit('save'); }
      if (m === 'dungeon') {
        this.town.hide();
        this.fitView();
        this.setTheme(g.level.meta.theme);
        this.floorMap = null;
        this.renderer.visibleCells.clear();
        this.sprites = [];
      }
      if (m === 'blackout') this.screens.blackout();
      if (m === 'victory') this.screens.victory();
    });
    // Town hides the canvas; its frame then has the size of the town, not of a view.
    // A new size empties the canvas, so it is taken up by the next frame, which fills it again.
    new ResizeObserver(() => { this.resized = true; }).observe(this.canvas.parentElement);
    document.addEventListener('pointerdown', () => this.audio.unlock(), { once: false });
    document.addEventListener('keydown', (e) => this.key(e));
    document.addEventListener('keyup', (e) => { if (e.key === ' ') g.stopStrike(); });
    window.addEventListener('blur', () => {
      g.stopStrike();
      if (this.desktop && !this.screens.current && g.mode === 'dungeon') this.screens.menu();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && !this.screens.current && g.mode === 'dungeon') this.screens.menu();
      if (document.hidden) this.audio.ctx?.suspend(); else this.audio.ctx?.resume();
    });
    this.canvas.addEventListener('click', (e) => this.clickView(e));
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousemove', (e) => { const c = $('#cursor-item'); if (!c.hidden) { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; } });
    const cmds = { fw: { move: FORWARD }, bk: { move: BACK }, sl: { move: STRAFE_LEFT }, sr: { move: STRAFE_RIGHT }, tl: { turn: -1 }, tr: { turn: 1 } };
    for (const b of document.querySelectorAll('#nav button')) b.addEventListener('click', () => g.command(cmds[b.dataset.cmd]));
    for (const b of document.querySelectorAll('#tools button')) b.addEventListener('click', () => this.tool(b.dataset.ui));
    $('#rest').onclick = () => g.toggleRest();
    $('#guard').onpointerdown = e => { if (e.button === 0) g.guard(); };
    $('#guard').onclick = e => { if (!e.detail) g.guard(); };
    $('#compass').onclick = () => g.listen();
    const action = $('#action');
    let strikePointer = null;
    action.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary) return;
      const a = g.action();
      strikePointer = a?.target ? e.pointerId : null;
      if (strikePointer === null) return;
      action.setPointerCapture(e.pointerId);
      g.holdStrike(a);
    };
    action.onlostpointercapture = (e) => {
      if (strikePointer === e.pointerId) g.stopStrike();
    };
    action.onclick = (e) => {
      // A mouse/touch strike fired on press. Its release may now be over loot.
      if (e.detail && strikePointer !== null) return;
      g.action()?.run?.();
    };
    $('#map-link').onclick = () => this.screens.map();
    $('#quests').onclick = () => this.screens.codex('quests');
    $('#travel').onclick = () => this.town.visit('descend');
  }

  tool(name) {
    if (!this.game.party.length) return;
    if (name === 'inv') this.screens.inventory();
    if (name === 'kit') this.screens.kit();
    if (name === 'map') this.screens.map();
    if (name === 'codex') this.screens.codex();
    if (name === 'menu') this.screens.menu();
  }

  key(e) {
    const g = this.game;
    this.audio.unlock();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (k === 'Escape') {
      if (e.repeat) return;
      if (this.screens.current) this.screens.close(); else if (g.party.length) this.screens.menu();
      e.preventDefault();
      return;
    }
    if (e.target.matches('input, select, textarea')) return;
    if (this.screens.current) {
      if (e.repeat) return;
      if (this.screens.current === 'kit') {
        if (k.toLowerCase() === 'h') this.screens.close();
        if (/^[1-4]$/.test(k)) this.screens.treat(Number(k) - 1);
        if (k === 'ArrowLeft' || k === 'ArrowRight') {
          e.preventDefault();
          this.screens.cycleSupply(k === 'ArrowLeft' ? -1 : 1);
        }
        return;
      }
      if (k.toLowerCase() === 'i' && this.screens.current === 'inventory') this.screens.close();
      if (k.toLowerCase() === 'm' && this.screens.current === 'map') this.screens.close();
      if (k.toLowerCase() === 'c' && this.screens.current === 'codex') this.screens.close();
      return;
    }
    const map = {
      w: { move: FORWARD }, arrowup: { move: FORWARD }, s: { move: BACK }, arrowdown: { move: BACK },
      a: { move: STRAFE_LEFT }, d: { move: STRAFE_RIGHT }, q: { turn: -1 }, arrowleft: { turn: -1 }, e: { turn: 1 }, arrowright: { turn: 1 },
    };
    const low = k.toLowerCase();
    if (k === ' ' && g.mode === 'dungeon') {
      e.preventDefault();
      if (!e.repeat) {
        const a = g.action();
        if (a?.target) g.holdStrike(a);
        else a?.run?.();
      }
      return;
    }
    if (map[low] && !e.ctrlKey && !e.metaKey) { g.command(map[low]); e.preventDefault(); return; }
    const digit = e.code && e.code.startsWith('Digit') ? Number(e.code.slice(5)) : NaN;
    if (digit >= 1 && digit <= 4 && g.mode === 'dungeon') {
      const slot = digit - 1;
      if (e.shiftKey) { const c = g.party[slot]; if (c?.lastSpell) g.cast(slot, c.lastSpell); else this.screens.spells(slot); }
      else g.attack(slot);
      e.preventDefault();
      return;
    }
    if (e.repeat) return;
    if (low === 'f') g.guard();
    if (low === 'l' && g.mode === 'dungeon') g.listen();
    if (low === 'r') g.toggleRest();
    if (low === 't') g.travel();
    if (low === 'i') this.tool('inv');
    if (low === 'h') this.tool('kit');
    if (low === 'm') this.tool('map');
    if (low === 'c') this.tool('codex');
  }

  clickView(e) {
    const g = this.game;
    if (g.mode !== 'dungeon') return;
    const r = this.canvas.getBoundingClientRect();
    const { W, H } = this.renderer;
    const sx = (e.clientX - r.left) * W / r.width, sy = (e.clientY - r.top) * H / r.height;
    if (sx < 0 || sy < 0 || sx >= W || sy >= H) return;
    const hit = this.renderer.pick(g.level, g.mover, sx, sy, this.sprites || []);
    g.interact(hit);
    this.updateCursor();
  }

  updateCursor() {
    const g = this.game, c = $('#cursor-item');
    if (g.hand) {
      const k = itemLook(g.hand.key);
      c.style.backgroundImage = `url(${this.assets.iconUrl(k, this.manifest)})`;
      c.style.backgroundSize = 'contain';
      c.hidden = false;
    } else c.hidden = true;
  }

  buildSprites() {
    const g = this.game, lv = g.level, M = this.manifest, A = this.assets;
    const out = [];
    for (const m of lv.monsters) {
      if (!m.alive && !(m.dying > 0)) continue;
      const tex = monsterSprite(A, M, m.key, m.family, m.attackAnim > 0, m.variant);
      if (!tex) continue;
      const reduced = this.effects.reduced.matches;
      const { lift, glow } = this.useClassic ? { lift: 0 } : creatureEffects(m, reduced ? 0 : g.time);
      // Lunge at the party, or rock back from its last blow.
      const lunge = reduced || m.key === 'the_mountain_heart' ? 0
        : 0.17 * Math.sin(Math.PI * m.attackAnim / 0.35) - 0.1 * (m.recoil || 0);
      const x = m.vx ?? m.x + 0.5, y = m.vy ?? m.y + 0.5;
      const breath = reduced || m.held > 0 ? 0 : Math.sin(g.time * 2.2 + m.id * 1.7);
      const stride = reduced || lift ? 0 : 0.035 * Math.abs(Math.sin(g.time * 13)) * Math.min(1, Math.hypot(m.x + 0.5 - x, m.y + 0.5 - y) * 5);
      out.push({ kind: 'monster', ref: m, x: x + Math.sign(g.mover.x - m.x) * lunge,
        y: y + Math.sign(g.mover.y - m.y) * lunge, tex, lift: lift + stride, glow,
        h: Math.min(MONSTER_H[m.tier] || 0.8, lift ? 0.85 : 1) * (1 + 0.013 * breath), wScale: 1 - 0.009 * breath,
        dissolve: m.alive ? 0 : 1 - m.dying / DEATH_TIME, ember: EMBERS[m.family],
        tint: m.rareDrop ? m.tint : this.useClassic ? null : m.tint.map((v) => (1 + v) / 2), flash: m.flash, pickable: m.alive });
      if (!m.alive) continue;
      if (!g.flags.seenMonsters[m.key] && this.renderer.visibleCells.has(ckey(m.x, m.y))) {
        g.flags.seenMonsters[m.key] = true;
        g.log(`${m.name}: ${m.desc}`, 'lore');
      }
    }
    // Loot lies in a row across the view, on the near side of whatever shares
    // its square. In the party's own square it lies in the visible front half.
    const fx = Math.sin(g.mover.ca), fy = -Math.cos(g.mover.ca);
    for (const [k, c] of lv.cells) {
      if (!c.chest && !c.items.length) continue;
      const [x, y] = k.split(',').map(Number);
      const lid = c.chest?.opened && g.lid?.x === x && g.lid.y === y ? g.time - g.lid.at : Infinity;
      const shown = c.chest && (!c.chest.opened || lid < LID_TIME + DEATH_TIME);
      if (shown) {
        const { opened } = c.chest;
        out.push({ kind: 'chest', cx: x, cy: y, x: x + 0.5, y: y + 0.5, h: 0.42, pickable: !opened, ember: 0xff7ad8ff,
          dissolve: opened ? Math.max(0, (lid - LID_TIME) / DEATH_TIME) : 0,
          tex: M.chests?.[opened ? 1 : 0] || A.t(opened ? M.objects.chest_open : M.objects.chest) });
      }
      const own = x === g.mover.x && y === g.mover.y;
      const items = c.items.slice(-5), n = items.length;
      items.forEach((it, i) => {
        const side = (i - (n - 1) / 2) * Math.min(0.24, 0.66 / n);
        const near = (own ? -0.28 : shown ? 0.32 : 0.12) + (i % 2 ? 0.05 : 0);
        out.push({ kind: 'item', ref: it, cx: x, cy: y, x: x + 0.5 - fx * near - fy * side, y: y + 0.5 - fy * near + fx * side,
          tex: A.icon(itemLook(it.key), M), h: 0.22, pickable: true });
      });
    }
    return out;
  }

  // The score follows what can reach the party, and lingers after a fight.
  listenForDanger(dt) {
    const g = this.game;
    this.dangerIn = (this.dangerIn || 0) - dt;
    if (this.dangerIn > 0) return;
    this.dangerIn = 0.25;
    const foe = [0, 1, 2, 3].map((i) => g.monsterAhead(3, i)).filter((m) => m?.awake);
    const now = foe.some((m) => m.guardian || m.boss) ? 2 : foe.length || g.threatNear() ? 1 : 0;
    if (now >= (this.danger || 0)) { this.danger = now; this.calmAt = g.time + 3.5; }
    else if (g.time >= this.calmAt) this.danger = now;
    this.audio.setDanger(this.danger);
  }

  // Draw fewer pixels when a frame takes too long, and more again once it does not.
  pace() {
    const sharp = this.sharp || 1, next = this.cost > 13 ? Math.max(0.55, sharp * 0.85) : this.cost < 5 ? Math.min(1, sharp / 0.85) : sharp;
    if (next === sharp) return;
    this.sharp = next;
    this.cost = 8;
    this.fitView();
  }

  frame(t) {
    const real = Math.max(0, (t - this.last) / 1000), dt = Math.min(0.05, real);
    this.last = t;
    const g = this.game;
    this.pad.update(Math.min(0.1, real));
    const paused = this.screens.current || document.hidden;
    if (!paused) g.update(dt);
    if (this.resized && g.mode === 'dungeon') { this.resized = false; this.fitView(); }
    if (g.mode === 'dungeon' && g.level && (!paused || !this.floorMap)) {
      if (this.theme !== g.level.meta.theme) this.setTheme(g.level.meta.theme);
      this.pace();
      if (!this.floorMap || g.floorMapDirty) { this.floorMap = Renderer.floorMap(g.level); g.floorMapDirty = false; }
      this.renderer.time = g.time;
      this.renderer.torchlit = g.party.some((c) => c.alive && c.cond.torchlit);
      this.renderer.tint = g.viewTint ? g.viewTint.rgb : [1, 1, 1];
      this.sprites = this.buildSprites();
      this.renderer.gain = this.prefs.brightness;
      this.renderer.steady = this.effects.reduced.matches;
      const began = performance.now();
      this.renderer.render(g.level, g.mover, this.sprites, this.floorMap);
      this.cost = (this.cost ?? 8) * 0.97 + (performance.now() - began) * 0.03;
      if (this.prefs.motes && !this.effects.reduced.matches) this.motes.draw(this.renderer, g.mover, g.time);
      this.ctx.putImageData(this.image, 0, 0);
      this.effects.draw(this.ctx, g, this.sprites, this.renderer.focal / 240);
      g.markSeen(this.renderer.visibleCells);
      if (!paused) { this.listenForDanger(dt); this.tips.update(); }
      const s = this.effects.reduced.matches || !this.prefs.shake ? 0 : g.shake;
      this.canvas.style.transform = s > 0.01 ? `translate(${(Math.random() - 0.5) * 8 * s}px, ${(Math.random() - 0.5) * 6 * s}px)` : '';
      const hurt = Math.max(0, ...g.party.map((c) => c.flash));
      $('#view-fx').style.background = hurt > 0.05 ? `radial-gradient(ellipse at center, transparent 50%, rgba(170,20,10,${hurt * 0.55}))` : 'transparent';
    }
    if (g.party.length && (!paused || !this.hud.updated)) this.hud.update();
    requestAnimationFrame((tt) => this.frame(tt));
  }
}

new UI().boot().catch((e) => {
  console.error(e);
  $('#boot').textContent = `Failed to start: ${e.message}`;
});
