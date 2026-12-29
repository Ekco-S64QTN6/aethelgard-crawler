// Sound: effects placed around the party, a drone for each theme, and the
// score (music.js). Each has its own volume, all behind one mute switch.
import { Music, SCENES } from './music.js';

export const MIX = { music: 0.6, sfx: 0.8, ambience: 0.6 };
const FULL = { music: 1.7, sfx: 0.75, ambience: 0.2 };   // gain at a slider's right end

// How a sound at (x, y) reaches the party: quieter with distance, to the side
// it comes from, and dulled once there is stone between.
export function placement(at, listener) {
  if (!at) return { gain: 1, pan: 0, dull: false };
  const dx = at.x - listener.x, dy = at.y - listener.y, d = Math.hypot(dx, dy);
  if (!d) return { gain: 1, pan: 0, dull: false };
  const a = listener.dir * Math.PI / 2;
  const side = (dx * Math.cos(a) + dy * Math.sin(a)) / d;
  return { gain: 1 / (1 + 0.09 * d * d), pan: side * Math.min(0.85, 0.35 + d * 0.15), dull: d > 3.5 };
}

const TREADS = { giant: 0.5, dragon: 0.5, construct: 0.55, beast: 1.25, insect: 1.7, ooze: 0.75, undead: 0.85, demon: 0.7 };

export class Audio {
  constructor() {
    this.ctx = null;
    this.buffers = new Map();
    this.sfxMap = {};
    this.volumes = { ...MIX };
    this.ambient = null;
    this.muted = false;
  }

  setMap(sfx) { this.sfxMap = sfx; }

  // Browsers start audio only after a user gesture.
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      // Several blows can land in one frame. Round the peaks off, don't clip.
      const limit = this.ctx.createDynamicsCompressor();
      limit.threshold.value = -9;
      limit.ratio.value = 8;
      limit.attack.value = 0.003;
      limit.release.value = 0.16;
      this.master.connect(limit).connect(this.ctx.destination);
      this.bus = {};
      for (const name of Object.keys(MIX)) {
        this.bus[name] = this.ctx.createGain();
        this.bus[name].gain.value = this.gainOf(name);
        this.bus[name].connect(this.master);
      }
      this.music = new Music(this.ctx, this.bus.music);
      if (this.theme) this.setAmbient(this.theme);
      if (this.scene) this.setScene(this.scene);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  // Hearing is not linear: square the slider.
  gainOf(name) { return this.volumes[name] ** 2 * FULL[name]; }

  setVolume(name, value) {
    this.volumes[name] = Math.max(0, Math.min(1, value));
    if (this.ctx) this.bus[name].gain.setTargetAtTime(this.gainOf(name), this.ctx.currentTime, 0.03);
    if (name === 'music') this.setScene(this.scene);
  }

  async buffer(src) {
    if (!this.ctx) return null;
    if (this.buffers.has(src)) return this.buffers.get(src);
    const p = fetch('assets/' + src).then((r) => r.arrayBuffer()).then((b) => this.ctx.decodeAudioData(b)).catch(() => null);
    this.buffers.set(src, p);
    return p;
  }

  async play(name, { vol = 1, rate = 1, at = null, listener = null, tread = null } = {}) {
    if (!this.ctx || this.muted || !this.volumes.sfx) return;
    const src = this.sfxMap[name];
    if (!src) return;
    const buf = await this.buffer(src);
    if (!buf) return;
    const { gain, pan, dull } = listener ? placement(at, listener) : placement(null);
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate * (TREADS[tread] || 1) * (0.95 + Math.random() * 0.1);
    const g = this.ctx.createGain();
    g.gain.value = vol * gain;
    let out = s;
    if (dull) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      out = out.connect(lp);
    }
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      out = out.connect(p);
    }
    out.connect(g).connect(this.bus.sfx);
    s.start();
  }

  // ── Music ─────────────────────────────────────────────────────────────────
  setScene(scene) {
    this.scene = SCENES[scene] ? scene : null;
    if (this.music) this.music.play(this.muted || !this.volumes.music ? null : this.scene);
  }

  setDanger(level) { if (this.music?.name) this.music.setDanger(level); }

  // ── Ambience ──────────────────────────────────────────────────────────────
  async setAmbient(theme) {
    const token = this.ambientToken = Symbol();
    this.theme = theme;
    if (!this.ctx) return;
    if (this.ambient) { const a = this.ambient; a.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4); setTimeout(() => a.s.stop(), 1500); this.ambient = null; }
    if (!theme || this.muted) return;
    const src = this.sfxMap['amb_' + theme];
    const buf = src && await this.buffer(src);
    if (!buf || this.ambientToken !== token || this.muted) return;
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(1, this.ctx.currentTime, 0.8);
    s.connect(g).connect(this.bus.ambience);
    s.start();
    this.ambient = { s, g };
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 1;
    if (!this.muted && this.theme && !this.ambient) this.setAmbient(this.theme);
    this.setScene(this.scene);
    return this.muted;
  }
}
