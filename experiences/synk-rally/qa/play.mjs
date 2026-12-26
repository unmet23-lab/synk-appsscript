// 로봇이 달리는 모습을 소리까지 담아 영상으로 뽑는다. 화면도 소리도 같은 시각표로 셈하므로 어긋나지 않는다.
//   node qa/play.mjs <나갈 mp4> <초> [폭x높이@곱기] [초당 장수=30] [주소 덧말]
//   나갈 이름이 .wav이면 그림 없이 소리만 낸다. STEM=music|car|fx|voice를 주면 그 갈래만 낸다.
//   주소 덧말의 보기: "bot=know&seed=1&at=1500&known=2"
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { rmSync, writeFileSync } from 'node:fs';
const { open } = createRequire(import.meta.url)('./open.cjs'), [out, sec = '20', size = '390x844@2', fps = '30', query = 'bot=know&seed=1'] = process.argv.slice(2), dry = out.endsWith('.wav'), wav = out.replace(/\.mp4$/, '.wav'), quiet = out.replace(/\.mp4$/, '.v.mp4'), N = Math.round(+sec * +fps);
const run = async (args, feed) => { const f = spawn('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: ['pipe', 'inherit', 'inherit'] }); if (feed) await feed(f.stdin); f.stdin.end(); const [c] = await once(f, 'close'); if (c) throw new Error(`ffmpeg ${c}`); };

await open({ size, query, film: +sec + 0.5 }, async (p) => {
  const t0 = Date.now(), log = [];
  const pass = (i) => p.evaluate(([dt, i, stem]) => { const r = window.rally, f = window.film; f.t = i * dt; if (i === Math.round(0.8 / dt)) { r.go(); if (stem) r.sound.solo(stem); } r.frame(dt); return { phase: r.phase, s: Math.round(r.g.s), v: +r.g.v.toFixed(1), said: r.g.talk?.take ?? '' }; }, [1 / +fps, i, process.env.STEM ?? '']), note = (st, i) => { if (log.at(-1)?.said !== st.said || log.at(-1)?.phase !== st.phase) log.push({ t: +(i / +fps).toFixed(2), ...st }); };
  if (dry) { await p.evaluate(() => { window.rally.view.draw = () => ({}); }); for (let i = 0; i < N; i++) note(await pass(i), i); }
  else await run(['-f', 'image2pipe', '-framerate', fps, '-c:v', 'mjpeg', '-i', '-', '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-pix_fmt', 'yuv420p', quiet], async (pipe) => {
    for (let i = 0; i < N; i++) {
      note(await pass(i), i); const pic = await p.screenshot({ type: 'jpeg', quality: 94 }); if (!pipe.write(pic)) await once(pipe, 'drain');
    }
  });
  const b64 = await p.evaluate(async () => { const b = await window.film.ctx.startRendering(), n = b.length, L = b.getChannelData(0), R = b.getChannelData(1), o = new Int16Array(n * 2); for (let i = 0; i < n; i++) { o[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; o[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; } const u = new Uint8Array(o.buffer), out = []; for (let i = 0; i < u.length; i += 32768) out.push(String.fromCharCode(...u.subarray(i, i + 32768))); return btoa(out.join('')); });
  const pcm = Buffer.from(b64, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40); writeFileSync(wav, Buffer.concat([h, pcm]));
  if (!dry) await run(['-i', quiet, '-i', wav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', String(N / +fps), '-movflags', '+faststart', out]); if (!dry) rmSync(quiet); console.log(out, `${N}장 ${((Date.now() - t0) / 1000).toFixed(0)}초`); for (const l of log) console.log(JSON.stringify(l));
});
