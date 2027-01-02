#!/usr/bin/env node
// Film the trailer: the game itself, frame by frame on a clock this script turns, so a slow machine films as
// smoothly as a fast one. See README.md.
//
//   node tools/trailer/film.mjs [shots ...]     film those, or all that have no take yet
//   node tools/trailer/film.mjs --scout [...]   a few stills of each shot, in one picture
//   node tools/trailer/film.mjs --cut           join the takes, render the sound and write trailer.mp4
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'work/trailer');
const FPS = 60, PORT = 8141;
const flags = process.argv.slice(2).filter((a) => a.startsWith('--')), names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const scout = flags.includes('--scout'), cut = flags.includes('--cut');
const size = { width: 1920, height: 1080 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Before the page's own scripts: its clock, its timers and its dice are ours once `hold` is called.
const CLOCK = `(() => {
  const now0 = performance.now.bind(performance), raf = requestAnimationFrame.bind(window), later = setTimeout.bind(window);
  let held = false, now = 0, queue = [], timers = [], id = 1e6;
  const born = new Map();
  performance.now = () => held ? now : now0();
  window.requestAnimationFrame = (f) => held ? (queue.push(f), 0) : raf((t) => held ? queue.push(f) : f(t));
  window.setTimeout = (f, ms = 0, ...a) => held ? (timers.push([now + ms, () => f(...a), ++id]), id) : later(f, ms, ...a);
  const clear = window.clearTimeout.bind(window);
  window.clearTimeout = (i) => { timers = timers.filter((t) => t[2] !== i); clear(i); };
  let seed = 7;
  Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  window.__clock = {
    hold() { now = now0(); held = true; },
    step(ms) {
      now += ms;
      const due = timers.filter((t) => t[0] <= now);
      timers = timers.filter((t) => t[0] > now);
      for (const t of due) t[1]();
      const q = queue;
      queue = [];
      for (const f of q) f(now);
      for (const a of document.getAnimations()) {
        if (!born.has(a)) { born.set(a, now); a.pause(); }
        const at = now - born.get(a), end = a.effect.getComputedTiming().endTime;
        if (at >= end) { born.delete(a); a.finish(); } else a.currentTime = at;
      }
    },
  };
})()`;

async function browser() {
  const home = mkdtempSync(path.join(tmpdir(), 'crawler-film-'));
  const run = spawn('chromium', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${home}`, '--hide-scrollbars', '--no-first-run', '--mute-audio',
    '--force-color-profile=srgb', ...(process.env.GPU === '0' ? ['--disable-gpu'] : []), `--window-size=${size.width},${size.height}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((done, fail) => {
    let text = '';
    run.stderr.on('data', (d) => { text += d; const m = /ws:\/\/\S+/.exec(text); if (m) done(m[0]); });
    run.on('exit', () => fail(new Error('Chromium ended: ' + text)));
  });
  const list = await (await fetch(`http://${new URL(url).host}/json`)).json();
  const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((done) => { ws.onopen = done; });
  let id = 0;
  const open = new Map();
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const [done, fail] = open.get(m.id); open.delete(m.id); m.error ? fail(new Error(m.error.message)) : done(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') console.error('page:', m.params.exceptionDetails.exception?.description);
    else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) console.error('page:', ...m.params.args.map((a) => a.value ?? a.description));
  };
  const send = (method, params = {}) => new Promise((done, fail) => { open.set(++id, [done, fail]); ws.send(JSON.stringify({ id, method, params })); });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK });
  return {
    evaluate,
    shoot: async () => Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 97, optimizeForSpeed: true })).data, 'base64'),
    // A fresh game for every shot, so none depends on the one before.
    open: async () => {
      await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/?demo=1` });
      for (let i = 0; ; i++) {
        await wait(100);
        if (await evaluate('!!window.__aethelgard && document.querySelector("#boot")?.hidden === true').catch(() => false)) break;
        if (i > 200) throw new Error('The game did not start.');
      }
      await evaluate('import("/tools/trailer/stage.mjs").then((m) => { window.__stage = m; })');
    },
    close: async () => { await send('Browser.close').catch(() => {}); await wait(300); run.kill(); rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); },
  };
}

const ffmpeg = (args, input) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { input, maxBuffer: 1 << 28 });
  if (r.status) throw new Error(String(r.stderr));
  return r.stdout;
};

mkdirSync(path.join(OUT, 'takes'), { recursive: true });
const server = spawn(process.execPath, [path.join(ROOT, 'tools/serve.mjs'), String(PORT)], { stdio: 'ignore' });
await wait(400);
const b = await browser();
try {
  await b.open();
  const shots = await b.evaluate('__stage.SHOTS.map((s) => ({ name: s.name, seconds: s.seconds }))');
  const take = (n) => path.join(OUT, 'takes', n);
  const wanted = shots.filter((s) => (names.length ? names.some((n) => s.name.startsWith(n)) : scout || !existsSync(take(s.name + '.mp4'))));
  if (scout) {
    for (const s of wanted) {
      await b.open();
      await b.evaluate(`__stage.begin(${JSON.stringify(s.name)})`);
      const total = Math.round(s.seconds * 20), at = [0.12, 0.37, 0.62, 0.9].map((k) => Math.round(total * k));
      let n = 0;
      for (let f = 0; f <= total; f++) {
        await b.evaluate('__stage.step(50)');
        if (at.includes(f)) writeFileSync(take(`${s.name}_${n++}.jpg`), await b.shoot());
      }
      ffmpeg(['-i', take(`${s.name}_%d.jpg`), '-vf', 'scale=960:-1,tile=2x2', '-frames:v', '1', '-q:v', '3', path.join(OUT, `scout_${s.name}.jpg`)]);
      for (let i = 0; i < n; i++) rmSync(take(`${s.name}_${i}.jpg`));
      console.log(s.name, s.seconds, 's');
    }
  } else if (!cut) {
    for (const s of wanted) {
      const t = Date.now(), frames = Math.round(s.seconds * FPS);
      await b.open();
      await b.evaluate(`__stage.begin(${JSON.stringify(s.name)})`);
      const file = take(s.name + '.part.mp4');
      const enc = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12',
        '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p', file], { stdio: ['pipe', 'inherit', 'inherit'] });
      for (let f = 0; f < frames; f++) {
        await b.evaluate(`__stage.step(${1000 / FPS})`);
        if (!enc.stdin.write(await b.shoot())) await new Promise((done) => enc.stdin.once('drain', done));
      }
      enc.stdin.end();
      await new Promise((done) => enc.on('close', done));
      writeFileSync(take(s.name + '.json'), JSON.stringify(await b.evaluate('__stage.sounds()')));
      spawnSync('mv', [file, take(s.name + '.mp4')]);
      console.log(s.name, frames, 'frames', Math.round((Date.now() - t) / 1000), 's');
    }
  }
  if (cut) {
    let at = 0;
    const sounds = [];
    for (const s of shots) {
      for (const [t, ...rest] of JSON.parse(readFileSync(take(s.name + '.json')))) sounds.push([t + at, ...rest]);
      at += Math.round(s.seconds * FPS) / FPS;
    }
    writeFileSync(take('list.txt'), shots.map((s) => `file '${s.name}.mp4'`).join('\n'));
    const wav = await b.evaluate(`__stage.score(${JSON.stringify(sounds)}, ${at})`);
    writeFileSync(take('sound.wav'), Buffer.from(wav, 'base64'));
    ffmpeg(['-f', 'concat', '-safe', '0', '-i', take('list.txt'), '-i', take('sound.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17',
      '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-af', 'loudnorm=I=-15:TP=-1.5:LRA=14', '-ar', '48000', '-c:a', 'aac', '-b:a', '256k',
      '-movflags', '+faststart', path.join(OUT, 'trailer.mp4')]);
    console.log(path.join(OUT, 'trailer.mp4'), at.toFixed(1), 's');
  }
} finally {
  await b.close();
  server.kill();
}
