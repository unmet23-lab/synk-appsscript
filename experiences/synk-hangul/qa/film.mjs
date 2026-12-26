#!/usr/bin/env node
// 손으로 하는 모습을 소리까지 영상으로 남긴다: node qa/film.mjs <나갈 mp4> <너비x높이@곱기> <할 일,…> [주소 뒤] [초당 장수=30]
// 할 일: 숫자=밀리초, 글자=톡, >ㅂ=끌어 놓기, ~=돌리기, o=틀 한가운데를 톡(다시 부르기), @water=이야기가 거기 올 때까지, =ㅁ=그 글자가 줄에 걸릴 때까지, !코드=화면에서 부르기, *x/y=그 자리를 톡(골목 단위), ^업어요=문장 조각을 톡, ^이/를=앞 조각을 뒷 조각 자리로 끌기, #이름=한 장 찍기, +밥=그 말을 만들기(다른 글자만 바꿔 끼운다), %식=화면에서 그 식이 참이 될 때까지
// 시계를 멈추고 한 장씩 넘기며 찍고, 언제 무슨 소리가 났는지 적어 두었다가 같은 소리판으로 다시 섞는다. 그래서 이 PC가 바빠도 그림과 소리가 어긋나지 않는다.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { open } from './hand.mjs';
import { split } from '../app/hangul.mjs';

/** 적어 둔 소리를 다시 섞는다(화면 안에서 돈다) */
const remix = async ({ from, end }) => {
  const { sound } = globalThis.hangul, { aside } = sound, R = 44100, ctx = new OfflineAudioContext(1, Math.ceil(end * R), R), bus = ctx.createGain(), room = ctx.createGain(), guard = ctx.createDynamicsCompressor();
  guard.threshold.value = -7; guard.ratio.value = 5; guard.attack.value = 0.002; guard.release.value = 0.12; const out = ctx.createGain(); out.gain.value = 0.8; bus.connect(guard); guard.connect(out); out.connect(ctx.destination); room.connect(bus);
  const log = sound.log.map((q) => ({ ...q, t: q.t - from })).sort((a, b) => a.t - b.t), last = {};
  const node = (pack, mark, { t, gain, rate = 1, to, loop = false }) => { const s = ctx.createBufferSource(), g = ctx.createGain(), a = mark[0] + pack.lead; s.buffer = pack.b; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g); g.connect(to); const at = Math.max(0, t); if (loop) { s.loop = true; s.loopStart = a; s.loopEnd = a + mark[1]; s.start(at, a); } else s.start(at, a, mark[1]); return { s, g }; };
  const loops = {}, cut = (from, t) => { const w = last[from]; if (w && w.end > t) { w.g.gain.setTargetAtTime(0, t, 0.012); w.s.stop(t + 0.08); w.end = t; } }, duck = (t, long, to) => { room.gain.setTargetAtTime(to, t, 0.03); room.gain.setTargetAtTime(1, t + long, 0.12); band?.lull(t, long); }; sound.air(ctx, bus); let band = null;
  for (const q of log) {
    if (q.t > end) continue;
    if (q.song) { band ??= sound.tune(ctx, bus, Math.max(0, q.t)); band?.to(q.song, Math.max(0, q.t)); }
    else if (q.name === 'drum') { if (q.t >= 0) sound.drum(ctx, room, { gain: q.gain, rate: q.rate, at: q.t }); }
    else if (q.name) { const p = sound.packs.foley, m = p?.marks[q.name]; if (m && q.t >= 0) node(p, m, { t: q.t, gain: q.gain, rate: q.rate, to: room }); }
    else if (q.loop) {
      const p = sound.packs.foley, m = p?.marks[q.loop]; if (!m) continue; const l = loops[q.loop] ??= { ...node(p, m, { t: 0, gain: 0.0001, to: room, loop: true }), level: 0 }, t = Math.max(0, q.t);
      l.g.gain.setValueAtTime(Math.max(0.0001, l.level), t); l.g.gain.linearRampToValueAtTime(Math.max(0.0001, q.level), t + q.sec); l.level = q.level;
    } else if (q.say) {
      const p = sound.packs[q.from], m = p?.marks[q.say]; if (!m || q.t < 0) continue; const long = m[1] / q.rate, t = q.from === 'say' ? Math.max(q.t, last.syl?.end ?? 0) : q.t; if (last.say?.line) cut('say', q.t); cut(q.from, t);      // 앱과 같이 새 낱말이 나면 말하던 문장은 멎는다
      if (q.from === 'syl' && last.say?.end > t) { const g = last.say.g.gain; g.setTargetAtTime(0.22 * last.say.gain, t, 0.02); g.setTargetAtTime(last.say.gain, t + long, 0.08); }
      last[q.from] = { ...node(p, m, { t, gain: q.gain, rate: q.rate, to: bus }), gain: q.gain, end: t + long }; duck(t, long, aside[q.from]);
    } else if (q.speak) {
      const b = await sound.ready(q.speak); if (!b || q.t < 0) continue; cut('syl', q.t); cut('say', q.t); last.say = { ...node({ b, lead: 0 }, [0, b.duration], { t: q.t, gain: q.gain, to: bus }), gain: q.gain, end: q.t + b.duration, line: true }; duck(q.t, b.duration, aside.say);
    } else if (q.tone && q.t >= 0) {
      band?.lull(q.t, (q.long ?? 0.75) * 0.8, 0.35);
      for (const [k, g, m] of [[1, 1, 1], [3.93, 0.26, 0.28], [9.24, 0.07, 0.1]]) { const long = (q.long ?? 0.75) * m; if (q.tone * k > 14000) continue; const o = ctx.createOscillator(), v = ctx.createGain(); o.frequency.value = q.tone * k; v.gain.setValueAtTime(0.0001, q.t); v.gain.exponentialRampToValueAtTime(q.gain * g, q.t + 0.004); v.gain.exponentialRampToValueAtTime(0.0001, q.t + long); o.connect(v); v.connect(room); o.start(q.t); o.stop(q.t + long + 0.02); }
    }
  }
  const d = (await ctx.startRendering()).getChannelData(0), v = new Int16Array(d.length); for (let i = 0; i < d.length; i += 1) v[i] = Math.max(-1, Math.min(1, d[i])) * 32767;
  const b = new Uint8Array(v.buffer); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s);
};

const [out, size, todo, url = '', rate = '30'] = process.argv.slice(2), FPS = Number(rate), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hangul-film-')), t0 = Date.now();
const [, w, h, d] = size.match(/(\d+)x(\d+)@?([\d.]+)?/), small = Number(w) < 900;
const hand = await open({ w: Number(w), h: Number(h), dpr: Number(d ?? 2), url, before: (page) => page.clock.install() }), { page } = hand;
try {
  await page.evaluate(() => { const g = globalThis.hangul; g.freeze(1); g.sound.log = []; const e = document.createElement('div'); e.id = 'finger'; e.style.cssText = 'position:fixed;z-index:99999;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(255,255,255,.34);pointer-events:none;opacity:0;left:0;top:0'; document.body.append(e); });
  await page.waitForFunction(() => { const s = globalThis.hangul.sound.packs; return s.foley && s.syl && s.say; }, null, { timeout: 40_000 });
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 2000));      // 바쁜 컴퓨터에서는 멈추라는 말이 닿기까지 1초가 넘기도 한다
  let n = 0, owed = 0; const from = await page.evaluate(() => performance.now() / 1000);
  const frame = async () => { owed += 1000 / FPS; const ms = Math.floor(owed); owed -= ms; await page.clock.runFor(ms); await page.screenshot({ path: path.join(dir, `${String(n += 1).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92, animations: 'allow' }); };
  const wait = async (ms) => { for (let i = Math.max(1, Math.round(ms * FPS / 1000)); i > 0; i -= 1) await frame(); };
  const finger = (on) => page.evaluate(([x, y, o]) => { const e = document.getElementById('finger'); e.style.left = `${x}px`; e.style.top = `${y}px`; e.style.opacity = o; }, [...hand.pos, on && small ? 1 : 0]);
  const down = async (x, y) => { await hand.down(x, y); await finger(true); }, up = async () => { await hand.up(); await finger(false); }, move = async (x, y) => { await hand.move(x, y); await finger(true); await frame(); };
  const glide = async (a, b, ms) => { const m = Math.max(4, Math.round(ms * FPS / 1000)); for (let i = 1; i <= m; i += 1) { const t = i / m, e = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2; await move(a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e); } };
  const hold = async (test, arg, most = 20) => { for (let i = 0; i < most * FPS; i += 1) { if (await page.evaluate(test, arg)) return true; await frame(); } console.log('기다리다 말았다', arg, n); return false; };
  /** 글자 하나를 집어 틀의 그 자리에 놓는다 */
  const carry = async (ch, slot) => { await hold((c) => globalThis.hangul.letters.list.some((l) => l.ch === c && l.state === 'line' && l.born <= 0), ch, 8); const p = await hand.letter(ch), o = await hand.hoop(); await down(p[0], p[1]); await wait(110); await glide(p, [o[0], o[1] + { a: -0.24, v: 0, b: 0.24 }[slot] * o[2] + (small ? 0.19 : 0.05) * await page.evaluate(() => globalThis.hangul.view().k)], 480); await wait(80); await up(); await wait(420); };
  const make = async (word) => {
    const [a, v, b] = split(word), want = { a, v, b: b || undefined };
    for (const k of ['a', 'v', 'b']) { const parts = await page.evaluate(() => globalThis.hangul.letters.parts()); if (want[k] && parts[k] !== want[k]) await carry(want[k], k); else if (!want[k] && parts[k]) { const l = await page.evaluate(() => { const { letters: L, view } = globalThis.hangul, w = view(), q = L.slots.b, r = document.querySelector('canvas').getBoundingClientRect(); return [r.left + (q.at[0] - w.left) * w.k, r.top + (w.top - q.at[1]) * w.k]; }); await down(...l); await wait(110); await glide(l, [l[0] + 150, l[1] + 54], 420); await up(); await wait(300); } }
  };
  for (const q of todo.split(',')) {
    if (/^\d+$/.test(q)) await wait(Number(q));
    else if (q[0] === '#') { await hand.shot(`${out.replace(/\.mp4$/, '')}_${q.slice(1)}.png`); console.log(q, n, JSON.stringify(await hand.state())); }
    else if (q[0] === '@') await hold((a) => globalThis.hangul.story.now?.at === a, q.slice(1));
    else if (q[0] === '=') await hold((c) => globalThis.hangul.letters.list.some((l) => l.ch === c && l.state === 'line' && Math.abs(l.t.x - l.t.to) < 0.02), q.slice(1));
    else if (q[0] === '!') await page.evaluate(q.slice(1));
    else if (q[0] === '%') await hold((c) => Boolean((0, eval)(c)), q.slice(1), 40);
    else if (q[0] === '+') { console.log(q, (n / FPS).toFixed(1)); await make(q.slice(1)); }
    else if (q[0] === '*') { const [x, y] = q.slice(1).split('/').map(Number), p = await page.evaluate(([a, b]) => { const v = globalThis.hangul.view(), r = document.querySelector('canvas').getBoundingClientRect(); return [r.left + (a - v.left) * v.k, r.top + (v.top - b) * v.k]; }, [x, y]); await down(...p); await wait(70); await up(); }
    else if (q[0] === '^') { const [a, b] = q.slice(1).split('/'), at = (w) => page.evaluate((k) => { const g = globalThis.hangul, { B } = g[g.menu.here], v = g.view(), r = document.querySelector('canvas').getBoundingClientRect(), o = [...B.row, ...B.racks.flat()].find((t) => t.word === k); return o && [r.left + (o.x.x - v.left) * v.k, r.top + (v.top - o.y.x) * v.k]; }, w), p = await at(a); if (!p) { console.log('없는 조각', q); continue; } await down(...p); await wait(110); if (b) { await glide(p, await at(b), 620); await wait(100); } await up(); }
    else if (q === 'o') { const [x, y] = await hand.hoop(); await down(x, y); await wait(80); await up(); }
    else if (q === '~') { const [x, y, D] = await hand.hoop(), r = D * 0.52, m = Math.round(1.15 * FPS), at = (a) => [x + r * Math.cos(a), y + r * Math.sin(a)]; await down(...at(-0.4)); await wait(120); for (let i = 1; i <= m; i += 1) { const t = i / m, e = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2; await move(...at(-0.4 + Math.PI * e)); } await wait(80); await up(); }
    else if (q[0] === '>') { const p = await hand.letter(q[1]), o = await hand.hoop(), flat = 'ㅏㅗㅜㅣ'.includes(q[1]), dy = q[2] === 'v' ? 0.24 : flat ? 0 : -0.24; await down(p[0], p[1]); await wait(130); await glide(p, [o[0], o[1] + dy * o[2] + (small ? 0.19 : 0.05) * await page.evaluate(() => globalThis.hangul.view().k)], 620); await wait(100); await up(); }
    else { const p = await hand.letter(q); if (!p) { console.log('없는 글자', q); continue; } await down(p[0], p[1]); await wait(80); await up(); }
  }
  const end = await page.evaluate(() => performance.now() / 1000) - from;
  fs.writeFileSync(path.join(dir, 's.pcm'), Buffer.from(await page.evaluate(remix, { from, end }), 'base64')); fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%05d.jpg'), '-f', 's16le', '-ar', '44100', '-ac', '1', '-i', path.join(dir, 's.pcm'), '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', out]);
  console.log(out, n, '장', (n / FPS).toFixed(1), '초', '걸린 때', Math.round((Date.now() - t0) / 1000), hand.bad.length ? `흠 ${[...new Set(hand.bad)].join(' / ')}` : '흠 없음');
} finally { await hand.close(); fs.rmSync(dir, { recursive: true, force: true }); }
