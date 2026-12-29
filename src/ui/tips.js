// One-time hints, shown beside the view the first time their moment comes.
// They never pause the game and never repeat, for any party.
import { canStrike } from '../game/monsters.js';
import { maxHp } from '../game/party.js';

const face = (g) => {
  const [x, y] = g.mover.target(0);
  return g.level.face(x, y, (g.mover.dir + 2) & 3)?.kind;
};
const ahead = (g) => g.level.cell(...g.mover.target(0));

// First match wins, so danger comes before furniture.
export const TIPS = [
  ['special', (g) => g.monsterAhead(3)?.windup, 'A named attack is gathering on your square. Step away until it lands, or face it and Guard (F) when the bar turns red.'],
  ['shooter', (g) => { const m = g.monsterAhead(3); return m?.shooter && canStrike(g.level, m, g.mover) && !g.monsterAhead(1); }, 'This one attacks from range and holds its ground. Close in, or slip around a corner.'],
  ['strike', (g) => g.monsterAhead(1), 'Hold Space to strike with every hero who is ready. 1–4 attacks with one of them.'],
  ['hurt', (g) => g.party.some((c) => c.alive && c.hp < maxHp(c, g.data) * 0.4), 'Open the field kit (H) to use medicine from any pack, or make camp (R) when nothing is near.'],
  ['bleed', (g) => g.bleedHere() > 0.55 && g.party.some((c) => c.alive && c.mp > 5), 'Strong Ley-Bleed here. Spells hit harder, and are likelier to go wrong.'],
  ['lift', (g) => face(g) === 'lift', 'The Resonance Lift goes up to Oakhaven and to every stop you have found. It will not move while enemies are close.'],
  ['pit', (g) => ahead(g)?.pit, 'A pit drops you to the next floor past its guardian. The fall hurts, but never kills.'],
  ['gate', (g) => ahead(g)?.gate && !ahead(g).gate.target, 'A lever somewhere on this side raises the portcullis. Listen (L) for its chain.'],
  ['lock', (g) => ahead(g)?.door?.locked, 'The key is on this side of the door, on the floor or carried by a creature. Listen (L) for it.'],
  ['crystal', (g) => face(g) === 'crystal', 'Fractured crystal feeds the Ley-Bleed. The Shrine in Oakhaven holds the way to silence it.'],
  ['shrine', (g) => face(g) === 'shrine', 'Shrines close wounds once. A sealed one wants a certain symbol.'],
  ['map', (g) => (g.flags.stats?.steps || 0) > 40, 'Open the map (M) to pin a destination, then press T to walk there over ground you know.'],
];

export class Tips {
  constructor(ui, el) {
    this.ui = ui;
    this.el = el;
    this.next = 0;
    this.until = 0;
  }

  update() {
    const { game: g, prefs } = this.ui;
    if (!this.el.hidden && (g.time >= this.until || g.mode !== 'dungeon')) this.el.hidden = true;
    if (!prefs.tips || g.demo || g.mode !== 'dungeon' || g.time < this.next || !this.el.hidden) return;
    this.next = g.time + 0.25;
    const tip = TIPS.find(([id, when]) => !prefs.seenTips.includes(id) && when(g));
    if (!tip) return;
    prefs.seenTips.push(tip[0]);
    this.ui.savePreferences();
    this.el.textContent = tip[2];
    this.el.hidden = false;
    this.until = g.time + 9;
    this.next = g.time + 14;
  }

  reset() { this.next = this.until = 0; this.el.hidden = true; }
}
