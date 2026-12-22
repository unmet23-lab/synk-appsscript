// 몽골어 목소리: 무료 AI Studio gemini-3.8-flash-tts(mn-MN). 저장소 뿌리에서: node <이 파일> <편 폴더> [id,id]
// 가끔 연출 메모까지 읽거나 말을 지어내 20초가 넘게 나온다. 글자 수로 셈한 길이보다 1.6배 넘게 길면 버리고 다시 굽는다(현장노트 「Gemini TTS가 영어 지시문을 소리로 읽거나 없는 말을 지어낸다」).
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); const 정책 = require(path.resolve('tools/모델정책.js'));
const 편 = process.argv[2], only = (process.argv[3] || '').split(',').filter(Boolean);
const L = JSON.parse(fs.readFileSync(path.join(편, '음성/계획_mn.json'), 'utf8')); const out = path.join(편, 'remotion/public/vo_mn');
const run = (c, a) => { const r = spawnSync(c, a, { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr.slice(-300)); return r.stdout; };
const prompts = [
  (t) => `### DIRECTOR'S NOTES (never read these notes aloud)\nVoice: a warm, bright, friendly young woman hosting a fun short video.\nLanguage: Mongolian (Khalkha), native Ulaanbaatar pronunciation. Pace: lively and natural, no long pauses.\nRead only the transcript, exactly as written, one time.\n\n### TRANSCRIPT\n${t}`,
  (t) => t,
];
const wait = (ms) => new Promise((s) => setTimeout(s, ms));
for (const l of L.lines) {
  if (only.length && !only.includes(l.id)) continue;
  const limit = Math.max(1.6, ([...l.text].length / 14) * 1.6);
  let done = false;
  for (let k = 0; k < 8 && !done; k++) {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-tts:generateContent', { method: 'POST', headers: await 정책.제미나이헤더('글'), body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompts[k % 2](l.text) }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { languageCode: 'mn-MN', voiceConfig: { prebuiltVoiceConfig: { voiceName: L.voice } } } } }) });
    const t = await r.text();
    const part = r.ok ? JSON.parse(t).candidates?.[0]?.content?.parts?.find((p) => p.inlineData) : null;
    if (!part) { console.log(l.id, r.status, t.slice(0, 140).replace(/\s+/g, ' ')); await wait(4000 * (k + 1)); continue; }
    const raw = path.join(out, l.id + '.raw'); fs.writeFileSync(raw, Buffer.from(part.inlineData.data, 'base64'));
    const inp = /wav/i.test(part.inlineData.mimeType) ? ['-i', raw] : ['-f', 's16le', '-ar', '24000', '-ac', '1', '-i', raw];
    const wav = path.join(out, l.id + '.wav');
    run('ffmpeg', ['-y', '-v', 'error', ...inp, '-af', 'silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.05,areverse,loudnorm=I=-17:TP=-1.5:LRA=11', '-ar', '48000', '-ac', '1', wav]);
    fs.rmSync(raw);
    const d = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav]));
    done = d <= limit;
    console.log(l.id, `${k % 2 ? '대본만' : '메모'}`, d.toFixed(3), done ? '씀' : `버림(${limit.toFixed(1)}초 넘음)`);
  }
  if (!done) throw new Error(l.id + ' 알맞은 길이로 못 구웠다');
}
