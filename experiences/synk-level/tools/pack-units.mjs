// 단원을 공개 묶음에 싣는 꼴로 잇는다(build-synk-level.mjs와 소리 굽는 도구가 쓴다).
//   6일의 문항은 문항 창고에서 꺼낸다. 소리는 녹음 목록(content/<단원>/audio.json)에 있고 대본이 그대로일 때만 붙인다.
//   검수 기록(content/<단원>/review.json)은 그때 본 내용의 지문에 묶인다. 한 글자라도 고치면 통과가 풀려 공개 묶음이 지어지지 않는다.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PUBLISHED } from '../../topik-items/bank.mjs';
import { loadUnit } from './check-unit.mjs';

const CONTENT = path.join(import.meta.dirname, '../content'), ITEMS = path.join(import.meta.dirname, '../../topik-items/audio');
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}` : JSON.stringify(v ?? null));
const json = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };

/** 단원 내용 전체의 지문 */
export const hashOf = (unit) => sha(canonical(unit)).slice(0, 16);
/** 이 지문의 내용을 서로 다른 둘 이상이 통과시켰는지. 줄: { by, of: 지문, pass, at, note } */
export function judge(hash, rows) {
  const now = new Map();
  for (const r of rows) if (r.of === hash) {
    const by = typeof r.by === 'string' ? r.by.trim() : '';
    now.set(by, by !== '' && r.pass === true); // 같은 사람은 마지막 말을 본다. 누가 봤는지 적지 않은 줄은 통과가 아니다
  }
  return { hash, pass: [...now.values()].filter(Boolean).length >= 2 && [...now.values()].every(Boolean), by: [...now.keys()] };
}
export const reviewOf = (name) => judge(hashOf(loadUnit(name)), json(path.join(CONTENT, name, 'review.json'))?.rows ?? []);
/** 공개 묶음에 실을 수 없으면 그 까닭을, 실어도 되면 null을 준다 */
export const notReady = (name, { silent }, { pass }) => (!pass ? `${name}: 지금 내용을 통과시킨 검수가 둘이 아니다` : silent.length ? `${name}: 소리가 없거나 대본과 다르다: ${silent.join(', ')}` : null);

/** 이 단원이 부르는 장소 사진의 이름 */
export const roomsOf = (unit) => [...new Set(unit.days.flatMap((d) => [...(d.scenes ?? []), d.take, d.make]).map((x) => x?.place).filter(Boolean))];

const spoken = (text) => text.replace(/\[\[([^\]]+)\]\]/g, '$1');
/** 녹음할 것 전부: 이름, 읽을 줄(누가, 글). 'me'는 학생 자신이다 */
export function soundsOf(unit) {
  const out = [];
  for (const item of unit.items) if (item.line?.ko) out.push({ key: item.id, lines: [...(item.kind === 'word' ? [{ who: 'word', ko: item.show ?? item.ko }] : []), { who: 'word', ko: spoken(item.line.ko) }] });
  for (const d of unit.days) {
    for (const scene of d.scenes ?? []) out.push({ key: scene.id.slice(4), lines: scene.lines.map(({ who, ko }) => ({ who, ko })) });
    if (d.take?.kind === 'listen') out.push({ key: `t${d.day}`, lines: d.take.lines.map(({ who, ko }) => ({ who, ko })) });
    if (d.make?.kind === 'speak') out.push({ key: `p${d.day}`, lines: d.make.turns.flatMap((t) => [{ who: t.who, ko: t.ko }, ...t.models.map((ko) => ({ who: 'me', ko }))]) });
  }
  return out;
}
export const scriptOf = (sound) => sha(canonical(sound.lines)).slice(0, 12);

/**
 * 답: { data 화면이 쓰는 단원, files [{ to 묶음 속 자리, from 원본 }], silent 아직 소리가 없는 이름 }
 */
export function packUnit(name) {
  const unit = structuredClone(loadUnit(name)), bank = new Map(PUBLISHED.map((x) => [x.id, x])), files = [], silent = [];
  const list = json(path.join(CONTENT, name, 'audio.json')) ?? {}, sounds = new Map();
  for (const s of soundsOf(unit)) {
    const got = list[s.key], from = got && path.join(CONTENT, name, 'audio', got.file);
    if (!got || got.script !== scriptOf(s) || !fs.existsSync(from)) { silent.push(s.key); continue; }
    const to = `audio/${name}/${got.file}`;
    files.push({ to, from });
    sounds.set(s.key, { url: `./${to}?v=${sha(fs.readFileSync(from)).slice(0, 12)}`, cues: got.cues });
  }
  const give = (thing, key) => { if (thing && sounds.has(key)) thing.sound = sounds.get(key); };
  for (const item of unit.items) give(item, item.id);
  for (const d of unit.days) {
    for (const scene of d.scenes ?? []) give(scene, scene.id.slice(4));
    if (d.take?.kind === 'listen') give(d.take, `t${d.day}`);
    if (d.make?.kind === 'speak') give(d.make, `p${d.day}`);
    for (const key of ['listen', 'read']) if (d[key]) d[key] = d[key].map((id) => {
      const x = bank.get(id);
      if (!x) throw new Error(`${name} 6일: 은행에 없는 문항 ${id}`);
      const q = { id, ask: x.question, options: [...x.choices], answer: x.answer, why: x.explanation, ...(x.passage ? { passage: x.passage } : {}), ...(x.set ? { set: x.set.id } : {}) };
      if (x.audio) {
        const from = path.join(ITEMS, path.basename(x.audio.file)), to = `audio/items/${path.basename(x.audio.file)}`;
        if (!files.some((f) => f.to === to)) files.push({ to, from });
        q.sound = { url: `./${to}?v=${sha(fs.readFileSync(from)).slice(0, 12)}` };
        q.script = x.script.map((l) => ({ who: l.speaker, ko: l.text }));
      }
      return q;
    });
  }
  return { data: unit, files, silent };
}
