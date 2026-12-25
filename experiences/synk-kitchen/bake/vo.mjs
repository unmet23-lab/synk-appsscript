// 손님의 말을 녹음할 계획표를 쓴다: node bake/vo.mjs [--묶기]
// 계획표는 .work/vo/plan.json. 굽기는 공용 도구로 한다: node ../../tools/나레이션굽기.mjs .work/vo/plan.json --굽기
// --묶기: 구운 줄을 가볍게 줄여 assets/vo에 두고, 길이와 낱말 시각을 assets/vo.json에 적는다. 이번에 굽지 않은 줄(.work/vo/out에 없는 것)은 앞서 묶은 것을 그대로 둔다
// 「하나, 둘, 셋」 세는 말(n1~n8)은 계획표에 넣지 않는다. 한 숨에 이어 센 녹음을 bake/count.py가 갈라 .work/vo/out에 쓴다
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { CALL_LINES } from '../core/calls.mjs';
import { LINES, linesOf } from '../core/orders.mjs';

const here = fileURLToPath(new URL('../', import.meta.url)), work = here + '.work/vo/', out = here + 'assets/vo/';
// 목소리의 결: 매운 말과 신난 말만 감정을 따로 준다
const MOOD = { hot: { emotion: 'toneup', intensity: 1 }, tears: { emotion: 'sad', intensity: 0.9 }, ok: { emotion: 'happy', intensity: 1 }, bye: { emotion: 'happy', intensity: 0.8 } };
const lines = Object.entries(LINES).filter(([who]) => who !== 'moru').flatMap(([who, set]) => linesOf(who).map((key) => [key, set[key]]).map(([key, text]) => ({ id: `${who}.${key}`, voice: who, text, ...(who === 'noya' ? {} : MOOD[key] ?? {}) })));
// 전화로 시키는 세 사람. SYNK LEVEL이 쓰는 목소리와 말 빠르기 그대로다
const CALLER = { assist: { id: 'tc_662a05b17419f60500ac5630', name: '이준' }, harin: { id: 'tc_67c90ad544cf859417f2fc3a', name: '예진' }, minjae: { id: 'tc_686dc43ebd6351e06ee64d74', name: '원우' } }, TONE = { hot: { emotion: 'toneup', intensity: 0.9 }, ok: { emotion: 'happy', intensity: 0.7 }, thanks: { emotion: 'happy', intensity: 0.7 } };
for (const [who, set] of Object.entries(CALL_LINES)) for (const [key, text] of Object.entries(set)) { const at = lines.findIndex((l) => l.id === `${who}.${key}`), line = { id: `${who}.${key}`, voice: CALLER[who], text, tempo: 0.96, seed: 1003, ...(TONE[key] ?? {}) }; if (at < 0) lines.push(line); else lines[at] = line; }
mkdirSync(work, { recursive: true });
writeFileSync(work + 'plan.json', JSON.stringify({ defaults: { model: 'ssfm-v30', lang: 'ko', lufs: -17 }, out: 'out', trim: 'both', lines: lines.filter((l) => !/\.n\d$/.test(l.id)) }, null, 1));
console.log(`${lines.length}줄, ${lines.reduce((a, l) => a + [...l.text].length, 0)}자`);

if (process.argv.includes('--묶기')) {
  mkdirSync(out, { recursive: true }); const list = {}, got = readdirSync(work + 'out'), todo = [...lines], run = promisify(execFile), was = existsSync(here + 'assets/vo.json') ? JSON.parse(readFileSync(here + 'assets/vo.json', 'utf8')) : {};
  const one = async (l) => {
    const name = l.id.replace('.', '-') + '.mp3', src = got.find((f) => f.startsWith(l.id + '.') && /\.(wav|mp3)$/.test(f)); if (!src) { if (was[l.id] && existsSync(out + name)) list[l.id] = was[l.id]; else console.log('없음', l.id); return; }
    const done = existsSync(out + name) && statSync(out + name).mtimeMs > statSync(work + 'out/' + src).mtimeMs; if (!done) await run('ffmpeg', ['-v', 'error', '-y', '-i', work + 'out/' + src, '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '56k', '-map_metadata', '-1', out + name]);
    const sec = Number((await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out + name], { encoding: 'utf8' })).stdout), info = JSON.parse(readFileSync(`${work}out/${l.id}.json`, 'utf8'));
    if (info.text !== l.text) console.log('글이 달라졌다(다시 굽는다):', l.id, '|', info.text, '|', l.text);
    // 낱말마다의 시작과 끝(초). 글을 빈칸으로 가른 조각과 차례가 같다
    list[l.id] = { s: Math.round(sec * 1000) / 1000, ...(info.words?.length === l.text.split(' ').length && { w: info.words.flatMap((w) => [Math.round(w.start * 100) / 100, Math.round(w.end * 100) / 100]) }) };
  };
  await Promise.all(Array.from({ length: 6 }, async () => { while (todo.length) await one(todo.shift()); }));
  const keep = new Set(Object.keys(list).map((id) => id.replace('.', '-') + '.mp3')); for (const f of readdirSync(out)) if (!keep.has(f)) { rmSync(out + f); console.log('쓰지 않는 소리를 뺐다', f); }
  writeFileSync(here + 'assets/vo.json', JSON.stringify(Object.fromEntries(lines.filter((l) => list[l.id]).map((l) => [l.id, list[l.id]])))); console.log(Object.keys(list).length, '줄을 묶었다');
}
