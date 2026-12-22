#!/usr/bin/env node
// 단원의 소리를 만든다: node experiences/synk-level/tools/bake-unit.mjs u13 [이름,…] [--굽기] [--다시]
//   무엇을 읽을지는 pack-units.mjs의 soundsOf가, 누가 읽을지는 아래 VOICES가 정한다. 줄마다 굽는 일은 tools/나레이션굽기.mjs(Typecast)가 하고,
//   여기서는 줄을 이어 장면이나 듣기 하나로 만들고 줄마다의 시각(cues)을 content/<단원>/audio.json에 적는다.
//   --굽기가 없으면 새로 살 글자만 알려 준다. 산 줄은 저장소 밖 캐시에 남아 다시 사지 않는다. 대본이 그대로면 소리도 그대로 둔다.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { loadUnit } from './check-unit.mjs';
import { scriptOf, soundsOf } from './pack-units.mjs';

const ROOT = path.resolve(import.meta.dirname, '../../..'), CONTENT = path.join(import.meta.dirname, '../content');
const VOICES = { // tools/minigame-voice-casting.json에서 나이와 말투를 재어 고른 목소리. 하나와 진희는 유호님이 귀로 고르셨다
  word: ['하나', 'tc_61659cc118732016a95fe7c6'], me: ['하나', 'tc_61659cc118732016a95fe7c6'], prof: ['진희', 'tc_6731b2b2478a48710ecc9158'],
  taeo: ['태민', 'tc_66c6ce224dadfe518fbbdef2'], minjae: ['원우', 'tc_686dc43ebd6351e06ee64d74'], assist: ['이준', 'tc_662a05b17419f60500ac5630'],
  harin: ['예진', 'tc_67c90ad544cf859417f2fc3a'], subin: ['다은', 'tc_692799c46508f6b9468c54c7'],
};
const TEMPO = { word: 0.9 }, NORMAL = 0.96; // 0.8 아래로 늦추지 않는다(목소리가 늘어져 깨진다)
const SEED = { 'u13/w01-01': 1007, 'u13/s32-04': 1007 }; // 음이 튀어 다른 씨앗으로 다시 산 줄
const LEAD = 0.12, GAP = 0.5, TAIL = 0.25; // 줄 사이는 한 줄만 다시 들을 때 옆 줄이 새지 않을 만큼 둔다

const args = process.argv.slice(2), buy = args.includes('--굽기'), [name, only] = args.filter((a) => !a.startsWith('--'));
const unit = loadUnit(name), out = path.join(CONTENT, name, 'audio'), listFile = path.join(CONTENT, name, 'audio.json'), work = path.join(ROOT, '.tmp/synk-level-audio', name);
const list = fs.existsSync(listFile) ? JSON.parse(fs.readFileSync(listFile, 'utf8')) : {}, sounds = soundsOf(unit);
const todo = sounds.filter((s) => (only ? only.split(',').includes(s.key) : true) && (args.includes('--다시') || list[s.key]?.script !== scriptOf(s) || !fs.existsSync(path.join(out, list[s.key].file))));

function readWav(file) {
  const b = fs.readFileSync(file);
  let at = 12, rate = 0, channels = 0, bits = 0;
  while (at < b.length) {
    const id = b.toString('latin1', at, at + 4), size = b.readUInt32LE(at + 4), from = at + 8;
    if (id === 'fmt ') { channels = b.readUInt16LE(from + 2); rate = b.readUInt32LE(from + 4); bits = b.readUInt16LE(from + 14); }
    if (id === 'data') { if (channels !== 1 || bits !== 16) throw new Error(`한 채널 16비트가 아니다: ${file}`); return { rate, data: b.subarray(from, from + size) }; }
    at = from + size + (size % 2);
  }
  throw new Error(`소리를 못 읽는다: ${file}`);
}

if (!todo.length) { console.log(`${name}: 새로 만들 소리가 없다`); process.exit(0); }
const lines = todo.flatMap((s) => s.lines.map((l, i) => {
  const voice = VOICES[l.who];
  if (!voice) throw new Error(`목소리를 정하지 않은 사람: ${l.who}`);
  const id = `${s.key}-${String(i).padStart(2, '0')}`, seed = SEED[`${name}/${id}`];
  return { id, text: l.ko.replace(/[‘’“”]/g, ''), voice: { id: voice[1], name: voice[0] }, tempo: TEMPO[l.who] ?? NORMAL, ...(seed && { seed }) };
}));
fs.mkdirSync(work, { recursive: true });
const plan = path.join(work, 'plan.json');
fs.writeFileSync(plan, JSON.stringify({ defaults: { model: 'ssfm-v30', lang: 'ko', emotion: 'normal', intensity: 1, tempo: NORMAL, seed: 1003, lufs: -18 }, out: 'vo', trim: 'both', lines }, null, 1));
console.log(`${name}: 소리 ${todo.length}개, 줄 ${lines.length}개, ${lines.reduce((n, l) => n + l.text.length, 0)}자`);
execFileSync(process.execPath, [path.join(ROOT, 'tools/나레이션굽기.mjs'), plan, ...(buy ? ['--굽기', '--최대', '12000'] : [])], { stdio: 'inherit' });
if (!buy) process.exit(0);

fs.mkdirSync(out, { recursive: true });
for (const s of todo) {
  const parts = [], cues = [];
  let t = LEAD, rate = 0;
  s.lines.forEach((_, i) => {
    const wav = readWav(path.join(work, 'vo', `${s.key}-${String(i).padStart(2, '0')}.wav`));
    rate = wav.rate;
    if (!i) parts.push(Buffer.alloc(Math.round(LEAD * rate) * 2));
    const long = wav.data.length / 2 / rate;
    cues.push([Math.max(0, t - 0.06), t + long + 0.12].map((x) => Math.round(x * 100) / 100));
    parts.push(wav.data, Buffer.alloc(Math.round((i === s.lines.length - 1 ? TAIL : GAP) * rate) * 2));
    t += long + GAP;
  });
  const file = `${s.key}.mp3`;
  execFileSync(process.env.SYNK_FFMPEG_EXE || 'ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 's16le', '-ar', String(rate), '-ac', '1', '-i', 'pipe:0', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '64k', path.join(out, file)], { input: Buffer.concat(parts), maxBuffer: 1 << 28 });
  list[s.key] = { script: scriptOf(s), file, cues };
}
const known = new Set(sounds.map((s) => s.key));
fs.writeFileSync(listFile, `${JSON.stringify(Object.fromEntries(Object.entries(list).filter(([k]) => known.has(k)).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1)}\n`);
console.log(`${name}: ${todo.length}개를 content/${name}/audio/에 두었다`);
