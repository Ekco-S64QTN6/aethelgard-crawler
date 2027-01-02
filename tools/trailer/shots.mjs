// The trailer, shot by shot, and the plan of its music. A bar of the first part is 4 seconds, of the second 2.5 and of
// the third 2: every shot is whole bars or even parts of one, so the cuts fall on the beat.
const calm = { bpm: 60, meter: 8, root: 50, mode: 'minor', chords: [0, 5, 3, 4], lead: 'horn', sparse: 0.6, pad: 0.9, choir: 0.7, bass: 0.7, toll: 0.7 };
const march = { bpm: 96, meter: 8, root: 50, mode: 'harmonic', chords: [0, 0, 5, 4], lead: 'horn', sparse: 0.55, pad: 0.6, choir: 0.5, bass: 0.9, ostinato: 1, arp: 0.5, hammer: 0.35 };
const storm = { bpm: 120, meter: 8, root: 50, mode: 'harmonic', chords: [0, 5, 3, 4], lead: 'horn', sparse: 0.4, pad: 0.5, choir: 1, bass: 1, ostinato: 1, hammer: 0.8 };
const heart = { bpm: 60, meter: 8, root: 50, mode: 'furnace', chords: [0, 1], lead: 'glass', sparse: 0.97, choir: 0.5, sub: 1, pulse: 1 };
const end = { bpm: 60, meter: 8, root: 50, mode: 'minor', chords: [0, 5, 0, 0], lead: 'horn', sparse: 0.5, pad: 1, choir: 1, bass: 0.8, toll: 1.2 };
// Each part starts with a shot.
const PARTS = [
  { from: '01_gate', spec: calm, seed: 3, gain: 1, rise: 1.5 },
  { from: '04_spires', spec: march, seed: 5, gain: 1, danger: 1 },
  { from: '16_rat', spec: storm, seed: 2, gain: 1, danger: 2, tail: 0.5 },
  { from: '25_heart', spec: heart, seed: 1, gain: 1.1 },
  { from: '26_title', spec: end, seed: 4, gain: 1, tail: 1.2 },
];

const roam = (name, L, place, options = {}) => ({
  name, seconds: options.seconds || 2.5, run(s) {
    s.bare();
    s.floor(L, options);
    const hall = s.halls(options.min || 6)[options.pick || 0];
    s.stand(...hall);
    s.along(hall, options.from ?? 0.2, options.to ?? 2.6, options.sway ?? 0.14);
    if (place) s.place(place);
    options.more?.(s, hall);
  },
});

// A creature that steps out of the dark and strikes.
const foe = (name, L, key, options = {}) => ({
  name, seconds: options.seconds || 1, run(s, shot) {
    s.bare();
    s.floor(L, options);
    const [x, y, d] = s.halls(options.min || 5)[options.pick || 0], far = options.far || 2;
    s.stand(x, y, d);
    const m = s.creature(key, x + s.DX[d] * far, y + s.DY[d] * far, { held: 1e9 });
    const k = (v) => [x + 0.5 + s.DX[d] * v, y + 0.5 + s.DY[d] * v, d];
    s.glide([[0, ...k(far - 1.75)], [shot.seconds, ...k(far - 0.72)]]);
    s.at(shot.seconds * 0.42, () => { m.attackAnim = 0.35; m.held = 0; m.tAttack = 1e9; s.g.shake = 0.6; });
    s.sound(shot.seconds * 0.1, options.cry || 'growl', 1, options.pitch || 0.8);
  },
});

const HEROES = [['dwarf_warrior', 'Brannoc', 'Warrior', 0, 0], ['human_cleric', 'Edda', 'Cleric', 1, 1], ['silvani_ranger', 'Sylith', 'Ranger', 2, 2], ['veiled_mage', 'Ilvane', 'Mage', 1, 3]];

const LOOT = ['iron_battle_axe', 'steel_dagger', 'elixir', 'torch', 'aeridor_shard', 'topaz', 'silver_moss'];

export const SHOTS = [
  // I. What happened, and who goes down
  { name: '01_gate', seconds: 8, run(s) {
    s.paint('descend', [1.0, 0, 1], [1.22, 0, -2]);
    s.card('The mountain swallowed Aeridor whole', 2.2, 7.6);
    s.fade(2, 0.5);
    s.sound(0.2, 'quake', 0.5, 0.6);
  } },
  { name: '02_town', seconds: 4, run(s) {
    s.paint('square', [1.16, 2, 0], [1.1, -2, 0]);
    s.card('Oakhaven still sends people after it', 0.4, 3.9);
    s.fade(0.5, 0.35);
  } },
  { name: '03_party', seconds: 8, run(s) {
    s.add('dark');
    const back = s.paint('hearth', [1.1, 0, 0], [1.2, 0, 1]);
    back.style.filter = 'brightness(.34) blur(5px)';
    HEROES.forEach(([, name, cls, col, row], i) => {
      const el = s.add('hero', `<b class="face"></b><strong>${name}</strong><small>${cls}</small>`);
      Object.assign(el.style, { left: 90 + i * 440 + 'px', top: '215px', width: '420px', textAlign: 'center' });
      Object.assign(el.children[0].style, { display: 'block', width: '420px', height: '420px', background: `url(/assets/art/heroes.webp) ${col * 100 / 3}% ${row * 100 / 3}% / 400%`, boxShadow: '0 18px 70px #000' });
      Object.assign(el.children[0].appendChild(document.createElement('i')).style, { display: 'block', width: '452px', height: '452px', margin: '0 -16px', translate: '0 -16px', boxSizing: 'border-box', border: '64px solid transparent', borderImage: 'url(/assets/art/frame.webp) 128 round' });
      Object.assign(el.children[1].style, { display: 'block', font: '600 52px var(--display)', color: '#ecdcba', marginTop: '34px', letterSpacing: '.05em' });
      Object.assign(el.children[2].style, { display: 'block', font: '28px var(--display)', color: '#a98f68', letterSpacing: '.2em', marginTop: '6px' });
      s.each((t) => { const k = Math.max(0, Math.min(1, (t - i * 1.5 - 0.2) / 0.9)), e = 1 - (1 - k) ** 3; el.style.opacity = e; el.style.transform = `translateY(${(1 - e) * 46}px) scale(${1 + (t - i * 1.5) * 0.004})`; });
      s.sound(i * 1.5 + 0.2, ['hit', 'seal', 'swing', 'cast'][i], 0.5, 0.7);
    });
    s.fade(0.4, 0.5);
  } },

  // II. The way down
  roam('04_spires', 2, 'The Shattered Spires', { seconds: 5, to: 4.2, min: 7 }),
  roam('05_tunnels', 9, 'The Working Tunnels'),
  roam('06_bones', 26, 'The Bone Warrens'),
  roam('07_forge', 40, 'The Sunken Forge'),
  roam('08_deep', 56, 'The Deep Dark'),
  { name: '09_fight', seconds: 7.5, run(s) {
    s.quiet();
    s.safe();
    s.floor(5, { level: 4 });
    const [x, y, d] = s.halls(6)[0];
    s.stand(x, y, d);
    s.steps([[0.1, 'f'], [0.75, 'f']]);
    const at = (n) => [x + s.DX[d] * n, y + s.DY[d] * n];
    const a = s.creature('skeleton', ...at(4), { tAttack: 1.1, def: 0, hp: 20, maxHp: 20 }), b = s.creature('dire_wolf', ...at(5), { tAttack: 1, def: 0, hp: 30, maxHp: 30 });
    a.tMove = 0.9; b.tMove = 1.2;
    for (const [t, i] of [[1.9, 0], [2.3, 1], [2.9, 2], [3.5, 3], [4.1, 0], [4.5, 1], [5.1, 2], [5.6, 3], [6.1, 0], [6.5, 1]]) s.at(t, () => s.g.attack(i));
  } },
  { name: '10_guard', seconds: 5, run(s) {
    s.quiet();
    s.floor(24, { level: 9 });
    const [x, y, d] = s.halls(6)[0];
    s.stand(x, y, d);
    const m = s.creature('death_knight', x + s.DX[d], y + s.DY[d], { guardian: true, tAttack: 1.9, awake: true, def: 0, hp: 90, maxHp: 90 });
    s.card('Read the blow. Meet it. Strike back.', 0.5, 4.8, '16%');
    s.at(1.55, () => s.g.guard());
    for (const [t, i] of [[2.6, 0], [2.9, 1], [3.3, 2], [3.7, 3]]) s.at(t, () => s.g.attack(i));
    s.at(2.3, () => { m.tAttack = 9; });
  } },
  { name: '11_lever', seconds: 5, run(s) {
    s.quiet();
    s.floor(12);
    // the floor square before the lever, and a look at the gate it opens
    const [wx, wy, side] = s.before('lever'), [x, y, d] = [wx + s.DX[side], wy + s.DY[side], (side + 2) & 3];
    s.stand(x, y, d);
    s.card('Every wall may be a door', 0.4, 4.8, '16%');
    s.at(0.9, () => s.g.clickFace({ x: wx, y: wy, face: side, u: 0.5, v: 0.5 }));
    const [gx, gy] = s.g.level.face(wx, wy, side).target.split(',').map(Number), gate = s.g.level.cell(gx, gy).gate;
    s.at(2, () => {
      const into = s.g.level.openNeighbors(gx, gy).map(([nx, ny, nd]) => [nx, ny, (nd + 2) & 3])[0];
      gate.open = 0;
      gate.target = 0;
      s.stand(...into);
    });
    s.at(2.5, () => { gate.target = 1; s.g.sfx('gate'); });
  } },
  { name: '12_ley', seconds: 5, run(s) {
    s.quiet();
    s.floor(2, { level: 8 });
    const [x, y, d] = s.halls(5)[0];
    s.stand(x, y, d);
    s.card('Magic answers. Not always kindly.', 0.4, 4.8, '16%');
    s.creature('crystal_golem', x + s.DX[d] * 2, y + s.DY[d] * 2, { hp: 200, maxHp: 200, awake: true });
    for (const t of [1, 2.9]) s.at(t, () => s.g.cast(3, 'arcane_surge'));
  } },
  { name: '13_town', seconds: 2.5, run(s) { s.quiet(); s.ui.town.place = 'hearth'; s.ui.town.render(); s.push([1.06, 0, 2], [1.22, 0, 5]); } },
  { name: '14_pack', seconds: 2.5, run(s) {
    s.quiet();
    s.floor(5, { level: 6 });
    const c = s.g.party[0];
    for (const key of LOOT) s.pack(c, key);
    document.body.classList.add('close');
    s.ui.screens.inventory(0);
    s.at(1.25, () => { s.ui.screens.inventory(3); s.g.sfx('pickup'); });
    s.push([1, 0, 0], [1.1, 1, 2]);
  } },
  { name: '15_map', seconds: 2.5, run(s) { s.quiet(); s.floor(5, { level: 6 }); s.g.level.seen.fill(1); document.body.classList.add('close'); s.ui.screens.map(); s.push([1.02, 0, 0], [1.25, 6, 3]); } },

  // III. What lives there
  foe('16_rat', 5, 'giant_rat'),
  foe('17_spider', 30, 'bone_weaver_spider'),
  foe('18_ghoul', 30, 'ghoul'),
  foe('19_troll', 9, 'cave_troll'),
  foe('20_lich', 32, 'lich'),
  foe('21_automaton', 44, 'iron_golem'),
  foe('22_hydra', 58, 'hydra'),
  foe('23_reaver', 62, 'thought_reaver_elder'),
  { name: '24_dragon', seconds: 8, run(s) {
    s.quiet();
    s.safe();
    s.floor(44, { level: 14 });
    const [x, y, d] = s.halls(6)[0];
    s.stand(x, y, d);
    const dragon = s.creature('red_dragon', x + s.DX[d], y + s.DY[d], { guardian: true, tAttack: 1.8, awake: true, def: 0, hp: 400, maxHp: 400 });
    for (const [t, i] of [[0.6, 2], [1.2, 3], [2.3, 0], [2.8, 1], [3.4, 2], [3.9, 3], [4.6, 0], [5, 1], [6, 2], [6.15, 3], [6.3, 0]]) s.at(t, () => s.g.attack(i));
    s.at(5.95, () => { dragon.hp = 1; });
  } },

  // IV. The bottom
  { name: '25_heart', seconds: 8, run(s, shot) {
    s.bare();
    s.floor(80, { empty: false });
    const m = s.g.level.monsters.find((v) => v.key === 'the_mountain_heart');
    s.g.level.monsters = [m];
    m.held = 1e9;
    const run = s.halls(3).map(([x, y, d, n]) => ({ x, y, d, n, k: (m.x - x) * s.DX[d] + (m.y - y) * s.DY[d], off: Math.abs((m.x - x) * s.DY[d]) + Math.abs((m.y - y) * s.DX[d]) })).filter((h) => !h.off && h.k > 2 && h.k < h.n).sort((a, b) => b.k - a.k)[0];
    const k = (v) => [run.x + 0.5 + s.DX[run.d] * v, run.y + 0.5 + s.DY[run.d] * v, run.d];
    s.stand(run.x, run.y, run.d);
    s.glide([[0, ...k(run.k - 3)], [shot.seconds, ...k(run.k - 0.85)]]);
    for (const [at, f] of s.g.level.faces) if (f.kind === 'shrine') s.g.level.faces.delete(at);
    s.card('Eighty floors down, something is still beating', 1.2, 7.2, '80%');
    s.fade(0.8, 0.25);
  } },
  { name: '26_title', seconds: 9, run(s) {
    s.paint('title', [1.12, 1, 1], [1.02, 0, 0]);
    const el = s.add('logo', `<img src="/assets/art/crest.webp"><h1>Aethelgard</h1><h2>Crawler</h2><p>On Linux, Windows and in the browser</p>`);
    Object.assign(el.style, { left: '50px', top: '190px', width: '860px', textAlign: 'center' });
    const look = document.createElement('style');
    look.textContent = `#film .logo img { width: 400px; } #film .logo h1 { font: 600 128px/1.1 var(--display); margin: 26px 0 0; background: linear-gradient(#f4ead6 12%, #cdbb9a 45%, #8b7350 78%, #4a3620 95%); -webkit-background-clip: text; color: transparent; filter: drop-shadow(0 6px 14px #000); }
      #film .logo h2 { font: 400 50px var(--display); letter-spacing: .5em; margin: 6px 0 0 .5em; color: #cbb58c; } #film .logo p { font: 27px var(--display); letter-spacing: .12em; color: #e2d3b2; margin-top: 70px; text-shadow: 0 2px 6px #000, 0 0 24px #000, 0 0 40px #000; }`;
    document.head.append(look);
    s.each((t) => { el.style.opacity = Math.max(0, Math.min(1, (t - 0.9) / 1.4)); });
    s.fade(1.2, 1.6);
  } },
];

export const PLAN = PARTS.map((p, i) => {
  const start = (name) => SHOTS.slice(0, name ? SHOTS.findIndex((s) => s.name === name) : SHOTS.length).reduce((n, s) => n + s.seconds, 0);
  return { ...p, at: start(p.from), seconds: start(PARTS[i + 1]?.from) - start(p.from) };
});
