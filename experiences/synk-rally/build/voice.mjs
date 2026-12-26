// 길잡이의 목소리. 저장소 뿌리에서 부른다.
//   node experiences/synk-rally/build/voice.mjs 계획 <일할 폴더>                       → <폴더>/plan.json. 줄마다 말투는 tone.mjs가 정한다
//   node experiences/synk-rally/build/voice.mjs 말투 <일할 폴더>                       → 줄마다 다른 말투 셋을 더 굽는 계획. 들어 보고 tone.mjs에 옮긴다
//   node tools/나레이션굽기.mjs <폴더>/plan.json --굽기                                 → <폴더>/vo/*.wav
//   node experiences/synk-rally/build/voice.mjs 잇기 <일할 폴더>                        → assets/voice.mp3 한 장과 자리표 voice.json
// 끝에 level을 붙이면 SYNK LEVEL의 문장(level/calls.mjs)을 level/assets에 짓는다
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [what, dir, skin] = process.argv.slice(2), ASSETS = fileURLToPath(new URL(skin === 'level' ? '../level/assets/' : '../assets/', import.meta.url)), RATE = 44100, GAP = 0.12;
const { lines } = await import(skin === 'level' ? '../level/calls.mjs' : '../say.mjs'), { tone, say, TONES } = await import('./tone.mjs');
if (what === '말투') {
  mkdirSync(dir, { recursive: true }); const more = lines().filter((l) => l.character !== '노야').flatMap((l) => TONES.map((k) => ({ ...l, id: `${l.id}-${k}`, ...say(l.id, k) })));
  writeFileSync(join(dir, 'plan.json'), JSON.stringify({ character: '유주', defaults: { emotion: 'normal', intensity: 1, seed: 1225 }, trim: 'both', out: 'vo', lines: more }, null, 1)); console.log('줄', more.length, '글자', more.reduce((a, l) => a + l.text.length, 0));
} else if (what === '계획') {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'plan.json'), JSON.stringify({ ...(skin ? {} : { character: '유주' }), defaults: { ...(skin ? { model: 'ssfm-v30', lang: 'ko' } : {}), emotion: 'normal', intensity: 1, seed: 1225 }, trim: 'both', out: 'vo', lines: lines().map((l) => ({ ...l, ...(skin ? {} : tone(l.id)) })) }, null, 1)); console.log('줄', lines().length, '글자', lines().reduce((a, l) => a + l.text.length, 0));
} else if (what === '잇기') {
  const vo = join(dir, 'vo'), files = readdirSync(vo), mark = {}, parts = []; let at = 0;
  const pcm = (f) => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-ar', String(RATE), '-'], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  for (const l of lines()) {
    const f = files.find((n) => n === `${l.id}.wav` || n === `${l.id}.mp3`); if (!f) { console.log('빠진 줄', l.id, l.text); continue; }
    let a = pcm(join(vo, f)), peak = 0; for (const v of a) peak = Math.max(peak, Math.abs(v));
    let i = 0, j = a.length - 1; while (i < a.length && Math.abs(a[i]) < peak * 0.02) i++; while (j > i && Math.abs(a[j]) < peak * 0.012) j--;          // 앞뒤의 빈자리를 바짝 자른다
    i = Math.max(0, i - Math.round(0.012 * RATE)); j = Math.min(a.length, j + Math.round(0.05 * RATE)); a = a.slice(i, j); const e = Math.round(0.03 * RATE); for (let k = 0; k < e; k++) a[a.length - 1 - k] *= k / e;
    let r = 0; for (const v of a) r += v * v; r = Math.sqrt(r / a.length); const g = Math.min(0.135 / r, 0.92 / peak); a = a.map((v) => v * g);                         // 말마다 크기를 고르게
    const words = files.includes(`${l.id}.json`) ? JSON.parse(readFileSync(join(vo, `${l.id}.json`), 'utf8')).words ?? [] : [], cut = i / RATE;                    // 낱말이 끝나는 때. 알아들을 수 있는 순간을 여기서 잰다
    mark[l.id] = { t: +(at / RATE).toFixed(4), d: +(a.length / RATE).toFixed(3), ko: l.text, w: words.map((q) => [q.text.replace(/[.,!?]/g, ''), +Math.max(0, q.start - cut).toFixed(2), +Math.min(a.length / RATE, Math.max(0, q.end - cut)).toFixed(2)]) }; parts.push(a, new Float32Array(Math.round(GAP * RATE))); at += a.length + Math.round(GAP * RATE);
  }
  const all = new Float32Array(at); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  const mp3 = join(ASSETS, 'voice.mp3'); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ac', '1', '-ar', String(RATE), '-i', '-', '-c:a', 'libmp3lame', ...(skin ? ['-ar', '32000', '-b:a', '56k'] : ['-b:a', '72k']), '-map_metadata', '-1', mp3], { input: Buffer.from(all.buffer) });
  writeFileSync(join(ASSETS, 'voice.json'), JSON.stringify(mark)); console.log('줄', Object.keys(mark).length, '길이', (at / RATE).toFixed(1), '초', Math.round(statSync(mp3).size / 1024), 'KB');
} else console.log('계획 | 잇기');
