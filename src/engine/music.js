// The score. Every scene is a short specification (tempo, mode, harmony and
// who plays) that this file turns into notes while the game runs, so there are
// no recordings to load and no loop to grow tired of. A phrase is composed
// from a motif, answered, contrasted and repeated, and then replaced.
//
// A second layer of drums and low strings follows the danger: it fades in when
// something can reach the party and grows heavier for a stair guardian.
import { Rng, hashStr } from '../core/rng.js';

const MODES = {
  major: [0, 2, 4, 5, 7, 9, 11], lydian: [0, 2, 4, 6, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10], minor: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11], hollow: [0, 1, 4, 6, 7, 9, 10], furnace: [0, 1, 4, 5, 7, 8, 10],
};

// `meter` counts eighth notes in a bar. `chords` are scale steps, one per bar.
// `lead` plays the melody; `sparse` is the share of the melody left silent.
export const SCENES = {
  title: { gain: 0.9, bpm: 66, meter: 8, root: 50, mode: 'minor', chords: [0, 5, 2, 6], lead: 'horn', sparse: 0.55, pad: 0.8, choir: 0.5, bass: 0.7, arp: 0.35, toll: 0.4 },
  town: { bpm: 96, meter: 6, root: 55, mode: 'dorian', chords: [0, 3, 0, 6, 2, 3, 6, 0], lead: 'flute', sparse: 0.42, pad: 0.4, bass: 0.6, arp: 0.9 },
  aeridor: { gain: 1.8, bpm: 58, meter: 8, root: 52, mode: 'lydian', chords: [0, 1, 5, 4], lead: 'glass', sparse: 0.55, pad: 0.8, arp: 0.35, arpVoice: 'glass' },
  tunnels: { gain: 1.2, bpm: 72, meter: 8, root: 48, mode: 'minor', chords: [0, 0, 5, 3], lead: 'pluck', sparse: 0.68, pad: 0.5, bass: 0.6, clink: 0.5 },
  bones: { gain: 1.4, bpm: 52, meter: 8, root: 45, mode: 'phrygian', chords: [0, 1, 0, 6], lead: 'glass', sparse: 0.74, choir: 1, bass: 0.5, toll: 0.9 },
  forge: { gain: 0.75, bpm: 98, meter: 8, root: 50, mode: 'harmonic', chords: [0, 0, 5, 4], lead: 'horn', sparse: 0.7, pad: 0.5, bass: 0.9, ostinato: 1, hammer: 0.7 },
  deep: { bpm: 46, meter: 8, root: 47, mode: 'hollow', chords: [0, 3, 1, 4], lead: 'glass', sparse: 0.8, pad: 1, choir: 0.4, sub: 0.8 },
  heart: { gain: 1.2, bpm: 60, meter: 8, root: 48, mode: 'furnace', chords: [0, 1, 0, 5], lead: 'horn', sparse: 0.76, choir: 0.9, sub: 0.6, pulse: 1 },
  victory: { gain: 0.8, bpm: 76, meter: 8, root: 50, mode: 'major', chords: [0, 4, 5, 3, 0, 4, 3, 0], lead: 'horn', sparse: 0.35, pad: 1, choir: 0.7, bass: 0.8, arp: 0.7, toll: 0.3 },
};

const freq = (midi) => 440 * 2 ** ((midi - 69) / 12);

function degree(spec, step) {
  const scale = MODES[spec.mode], n = scale.length;
  return spec.root + scale[((step % n) + n) % n] + 12 * Math.floor(step / n);
}

// One line of melody: [eighth, scale step, length in eighths], over `bars` bars.
function motif(rng, spec, from, bars) {
  const notes = [];
  let at = rng.pick([0, 2, 4, 7]);
  for (let bar = 0; bar < bars; bar++) {
    const chord = spec.chords[(from + bar) % spec.chords.length];
    for (let i = 0; i < spec.meter; i++) {
      const strong = i % (spec.meter === 6 ? 3 : 4) === 0;
      if (!rng.chance((1 - spec.sparse) * (strong ? 1.5 : i % 2 ? 0.35 : 0.85))) continue;
      at += rng.pick([-2, -1, -1, 1, 1, 2]);
      if (at > 9) at -= 3;
      if (at < -1) at += 3;
      // Settle on a note of the chord where the ear expects one.
      if (strong) {
        const tones = [0, 2, 4, 7, 9].map((t) => t + chord).flatMap((t) => [t, t - 7]);
        at = tones.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a));
      }
      notes.push([bar * spec.meter + i, at, strong ? 3 : 1.6]);
    }
  }
  return notes;
}

// Statement, answer, contrast, return. The answer keeps the statement's rhythm.
export function compose(rng, spec) {
  const bars = 4, len = bars * spec.meter;
  const a = motif(rng, spec, 0, bars);
  const answer = a.map(([t, s, d], i) => [t, i > a.length * 0.6 ? s + rng.pick([-2, -1, 1, 2]) : s, d]);
  const b = motif(rng, { ...spec, sparse: Math.min(0.9, spec.sparse + 0.1) }, bars, bars).map(([t, s, d]) => [t, s + 2, d]);
  const form = [a, answer, b, a, null];
  const song = new Map();
  form.forEach((part, i) => {
    for (const [t, s, d] of part || []) {
      const at = i * len + t;
      if (!song.has(at)) song.set(at, []);
      song.get(at).push([s, d]);
    }
  });
  return { song, length: form.length * len };
}

export class Music {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(out);
    // A stone hall: decaying noise, darker as it fades.
    this.hall = ctx.createConvolver();
    this.hall.buffer = this.impulse(2.8);
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    this.hall.connect(wet).connect(this.out);
    this.danger = ctx.createGain();
    this.danger.gain.value = 0;
    this.danger.connect(this.out);
    this.noise = this.whiteNoise();
    this.level = 0;
    this.name = null;
    this.count = 0;
  }

  impulse(seconds) {
    const { ctx } = this, n = Math.floor(ctx.sampleRate * seconds), rng = new Rng(77);
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        low += (rng.next() * 2 - 1 - low) * (0.65 - 0.55 * t);
        d[i] = low * (1 - t) ** 3;
      }
    }
    return buf;
  }

  whiteNoise() {
    const { ctx } = this, rng = new Rng(5), buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rng.next() * 2 - 1;
    return buf;
  }

  // Crossfade to a scene, or to silence.
  play(name, seed = Date.now()) {
    if (name === this.name) return;
    this.name = name;
    clearInterval(this.timer);
    const now = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setTargetAtTime(0, now, 0.35);
    this.setDanger(0);
    if (!name) return;
    this.begin(name, seed, now + 1.1);
    this.out.gain.setTargetAtTime(this.spec.gain || 1, now + 1.1, 0.7);
    this.timer = setInterval(() => this.pump(), 90);
  }

  begin(name, seed, at) {
    this.spec = SCENES[name];
    this.rng = new Rng(hashStr(name + seed));
    this.tick = 0;
    this.score = compose(this.rng, this.spec);
    this.next = at;
  }

  // Notes are booked a little ahead of the clock. After a stall, skip the
  // missed ones instead of playing them all at once.
  pump(ahead = 0.4) {
    const now = this.ctx.currentTime;
    if (this.next < now - 0.2) this.next = now + 0.05;
    while (this.next < now + ahead) {
      this.eighth(this.tick, this.next);
      this.next += 30 / (this.spec.bpm * (this.level === 2 ? 1.12 : 1));
      this.tick++;
    }
  }

  // 0 calm, 1 a fight, 2 a stair guardian.
  setDanger(level) {
    if (level === this.level) return;
    this.level = level;
    const g = this.danger.gain, now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(level ? 0.75 + level * 0.2 : 0, now, level ? 0.25 : 1.4);
  }

  eighth(tick, t) {
    const s = this.spec, beat = 30 / s.bpm;
    if (tick && tick % this.score.length === 0) this.score = compose(this.rng, s);
    const pos = tick % s.meter, bar = Math.floor(tick / s.meter);
    const chord = s.chords[bar % s.chords.length];
    const barTime = beat * s.meter;
    const note = (step) => freq(degree(s, step));
    if (!pos) {
      const triad = [chord, chord + 2, chord + 4];
      if (s.pad) for (const c of triad) this.pad(note(c), t, barTime * 1.25, 0.05 * s.pad);
      if (s.choir) for (const c of triad) this.choir(note(c + (c < 3 ? 7 : 0)), t, barTime * 1.2, 0.042 * s.choir);
      if (s.bass) this.bass(note(chord) / 2, t, barTime * 0.8, 0.17 * s.bass);
      if (s.sub) this.sub(note(chord) / 4, t, barTime, 0.2 * s.sub);
      if (s.toll && bar % 2 === 0) this.bell(note(chord) / 2, t, 0.09 * s.toll, 5);
    }
    if (s.arp && this.rng.chance(0.85)) {
      const shape = s.meter === 6 ? [0, 4, 7, 9, 7, 4] : [0, 4, 7, 4, 9, 7, 4, 2];
      this[s.arpVoice || 'pluck'](note(chord + shape[pos]), t, 0.06 * s.arp);
    }
    if (s.ostinato) this.bass(note(chord + (pos === 3 || pos === 7 ? 1 : 0)) / 2, t, beat * 0.8, 0.085 * s.ostinato);
    if (s.hammer && (pos === 0 || (pos === 5 && bar % 2) || (pos === 6 && bar % 4 === 3))) this.metal(t, 0.07 * s.hammer, 320);
    if (s.clink && this.rng.chance(0.045)) this.metal(t + this.rng.next() * beat, 0.03 * s.clink, 1900 + this.rng.int(900));
    // The Mountain Heart beats twice, then waits.
    if (s.pulse && pos % 4 === 0) { this.drum(t, 52, 0.5 * s.pulse, this.out); this.drum(t + 0.24, 46, 0.32 * s.pulse, this.out); }
    for (const [step, d] of this.score.song.get(tick % this.score.length) || []) this[s.lead](note(step + 7), t, s.lead === 'horn' ? 0.075 : 0.1, d * beat);
    if (this.level) this.fight(pos, bar, t, beat, note, chord);
  }

  fight(pos, bar, t, beat, note, chord) {
    const boss = this.level === 2, m = this.spec.meter;
    const hits = m === 6 ? [1, 0, 0.5, 0.8, 0, 0.5] : [1, 0, 0.45, 0.7, 0, 0.8, 0.45, 0];
    if (hits[pos]) this.drum(t, 78, 0.5 * hits[pos], this.danger);
    if (boss && pos % 2) this.drum(t, 118, 0.2, this.danger);
    if (bar % 4 === 3 && pos >= m - 2) { this.drum(t, 104, 0.35, this.danger); this.drum(t + beat / 2, 92, 0.35, this.danger); }
    this.bass(note(chord + (pos % 4 === 3 ? 1 : 0)) / 2, t, beat * 0.62, 0.13, this.danger);
    if (boss && (pos === 0 || pos === 3)) for (const s of [0, 4, 7]) this.brass(note(chord + s) / 2, t, beat * (pos ? 1.4 : 2.4), 0.05);
  }

  // ── Voices ────────────────────────────────────────────────────────────────
  voice(type, f, t, end, to, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    o.connect(to);
    o.start(t);
    o.stop(end);
    return o;
  }

  env(t, attack, hold, release, peak, ...to) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(peak, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
    for (const node of to) g.connect(node);
    return g;
  }

  filter(type, f, q, to) {
    const n = this.ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    n.connect(to);
    return n;
  }

  pad(f, t, d, v) {
    const g = this.env(t, d * 0.35, d * 0.25, d * 0.4, v, this.out, this.hall);
    const lp = this.filter('lowpass', Math.min(1500, f * 3), 0.4, g);
    this.voice('sawtooth', f, t, t + d, lp, -7);
    this.voice('triangle', f, t, t + d, lp, 6);
  }

  choir(f, t, d, v) {
    const g = this.env(t, d * 0.4, d * 0.15, d * 0.45, v, this.out, this.hall);
    const vib = this.ctx.createOscillator(), depth = this.ctx.createGain();
    vib.frequency.value = 4.6;
    depth.gain.value = f * 0.006;
    vib.connect(depth);
    vib.start(t);
    vib.stop(t + d);
    for (const [formant, q] of [[520, 4], [1080, 7]]) {
      const bp = this.filter('bandpass', formant, q, g);
      for (const cents of [-9, 8]) depth.connect(this.voice('sawtooth', f, t, t + d, bp, cents).frequency);
    }
  }

  bass(f, t, d, v, to = this.out) {
    const g = this.env(t, 0.015, d * 0.3, d * 0.7, v, to);
    const lp = this.filter('lowpass', 420, 0.7, g);
    this.voice('triangle', f, t, t + d + 0.05, lp);
    this.voice('sawtooth', f, t, t + d + 0.05, lp, 4);
  }

  sub(f, t, d, v) {
    const g = this.env(t, d * 0.4, 0, d * 0.6, v, this.out);
    const o = this.voice('sine', Math.max(36, f), t, t + d, g);
    o.frequency.setTargetAtTime(Math.max(33, f * 0.94), t + d * 0.4, d * 0.3);
  }

  pluck(f, t, v) {
    const g = this.env(t, 0.004, 0, 0.95, v, this.out, this.hall);
    const lp = this.filter('lowpass', 2600, 0.8, g);
    lp.frequency.setTargetAtTime(500, t, 0.16);
    this.voice('triangle', f, t, t + 1, lp);
    this.voice('sawtooth', f, t, t + 1, lp, 5);
  }

  glass(f, t, v) {
    this.bell(f * 2, t, v * 0.62, 2.6);
  }

  bell(f, t, v, d) {
    for (const [ratio, amp, life] of [[1, 1, 1], [2.01, 0.45, 0.6], [2.76, 0.3, 0.42], [5.4, 0.12, 0.2]]) {
      const g = this.env(t, 0.003, 0, d * life, v * amp, this.out, this.hall);
      this.voice('sine', f * ratio, t, t + d * life + 0.05, g);
    }
  }

  flute(f, t, v, d) {
    const g = this.env(t, 0.06, d * 0.5, d * 0.7, v * 0.8, this.out, this.hall);
    const vib = this.voice('sine', 5.1, t, t + d * 1.3, this.ctx.createGain());
    const depth = this.ctx.createGain();
    depth.gain.value = f * 0.005;
    vib.connect(depth);
    for (const [type, k, a] of [['sine', 1, 1], ['triangle', 2, 0.14]]) {
      const part = this.ctx.createGain();
      part.gain.value = a;
      part.connect(g);
      depth.connect(this.voice(type, f * k, t, t + d * 1.3, part).frequency);
    }
  }

  horn(f, t, v, d) {
    const g = this.env(t, 0.12, d * 0.5, d * 0.8, v, this.out, this.hall);
    const lp = this.filter('lowpass', 500, 0.9, g);
    lp.frequency.setTargetAtTime(1300, t, 0.12);
    for (const cents of [-5, 5]) this.voice('sawtooth', f / 2, t, t + d * 1.6, lp, cents);
  }

  brass(f, t, d, v) {
    const g = this.env(t, 0.03, d * 0.35, d * 0.6, v, this.danger, this.hall);
    const lp = this.filter('lowpass', 900, 1.2, g);
    for (const cents of [-8, 0, 8]) this.voice('sawtooth', f, t, t + d + 0.05, lp, cents);
  }

  drum(t, f, v, to) {
    const g = this.env(t, 0.002, 0, 0.34, v, to);
    const o = this.voice('sine', f * 1.9, t, t + 0.4, g);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.07);
    this.hit(t, 0.05, v * 0.35, 'lowpass', 900, to);
  }

  metal(t, v, f) {
    for (const ratio of [1, 1.51, 2.37, 3.1]) {
      const g = this.env(t, 0.001, 0, 0.5 / ratio, v / ratio, this.out, this.hall);
      this.voice('square', f * ratio, t, t + 0.6 / ratio, this.filter('bandpass', f * ratio, 6, g));
    }
    this.hit(t, 0.04, v * 0.8, 'highpass', 2500, this.hall);
  }

  hit(t, d, v, type, f, to) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.connect(this.filter(type, f, 0.7, this.env(t, 0.001, 0, d, v, to)));
    s.start(t, (this.count++ * 0.137) % 0.8, d + 0.1);
  }
}
