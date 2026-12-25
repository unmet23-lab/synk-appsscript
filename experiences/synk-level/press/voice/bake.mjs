#!/usr/bin/env node
// 물음을 맞히면 들려줄 완성된 문장의 소리: node experiences/synk-level/press/voice/bake.mjs <u13|u14> [--굽기]
//   읽을 글은 묶은 단원(dist/units)의 물음에서 뽑고, 줄마다 굽는 일은 tools/나레이션굽기.mjs(Typecast)가 한다. 산 줄은 저장소 밖 캐시에 남아 다시 사지 않는다.
//   한 말의 물음 셋을 서로 다른 사람이 읽는다. 여러 목소리로 들은 말이 더 잘 들린다.
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const HERE = import.meta.dirname, ROOT = path.resolve(HERE, '../../../..'), [name] = process.argv.slice(2), buy = process.argv.includes('--굽기'), run = promisify(execFile);
const VOICES = [['하나', 'tc_61659cc118732016a95fe7c6'], ['태민', 'tc_66c6ce224dadfe518fbbdef2'], ['다은', 'tc_692799c46508f6b9468c54c7'], ['이준', 'tc_662a05b17419f60500ac5630']]; // 단원의 대화와 낱말을 읽는 그 목소리들
export const plain = (q) => { const word = q.kind === 'pick' ? q.options[q.answer] : q.kind === 'type' ? q.accept[0] : null; return (word === null ? q.ko.replace(/\[\[|\]\]/g, '') : q.ko.replace(/\[\[\s*\]\]/g, word)).replace(/\s+/g, ' ').trim(); };

const unit = JSON.parse(fs.readFileSync(path.join(ROOT, `experiences/synk-level/dist/units/${name}.json`), 'utf8')), all = new Map(), work = path.join(ROOT, '.tmp/synk-level-press-voice', name);
for (const q of [...unit.recall, ...(unit.fill ?? []), ...unit.days.flatMap((d) => d.drill ?? [])]) if (['mean', 'pick', 'type'].includes(q.kind) && !all.has(q.id)) all.set(q.id, q);
const turn = new Map(), lines = [...all.values()].map((q, i) => { const key = q.item ?? q.id, n = turn.get(key) ?? i; turn.set(key, n + 1); const [who, id] = VOICES[n % VOICES.length]; return { id: q.id, text: plain(q).replace(/[‘’“”]/g, ''), voice: { id, name: who } }; });
fs.mkdirSync(work, { recursive: true }); const plan = path.join(work, 'plan.json');
fs.writeFileSync(plan, JSON.stringify({ defaults: { model: 'ssfm-v30', lang: 'ko', emotion: 'normal', intensity: 1, tempo: .98, seed: 1003, lufs: -18 }, out: 'vo', trim: 'both', lines }, null, 1));
console.log(`${name}: 문장 ${lines.length}개, ${lines.reduce((n, l) => n + l.text.length, 0)}자`);
execFileSync(process.execPath, [path.join(ROOT, 'tools/나레이션굽기.mjs'), plan, ...(buy ? ['--굽기', '--최대', '9000'] : [])], { stdio: 'inherit' });
if (!buy) process.exit(0);

const out = path.join(HERE, name), long = {}; fs.mkdirSync(out, { recursive: true });
const queue = [...lines]; await Promise.all(Array.from({ length: 4 }, async () => {
  for (let l = queue.shift(); l; l = queue.shift()) {
    const to = path.join(out, `${l.id}.mp3`); await run(process.env.SYNK_FFMPEG_EXE || 'ffmpeg', ['-y', '-v', 'error', '-i', path.join(work, 'vo', `${l.id}.wav`), '-af', 'apad=pad_dur=0.12', '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '56k', to]);
    long[l.id] = Math.round(Number((await run(process.env.SYNK_FFPROBE_EXE || 'ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', to])).stdout) * 100) / 100;
  }
}));
const file = path.join(HERE, 'list.json'), had = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
had[name] = Object.fromEntries(Object.entries(long).sort(([a], [b]) => (a < b ? -1 : 1))); fs.writeFileSync(file, `${JSON.stringify(had, null, 1)}\n`);
console.log(`${name}: ${lines.length}개를 press/voice/${name}/에 두었다. 모두 ${Math.round(Object.values(long).reduce((a, b) => a + b, 0))}초`);
