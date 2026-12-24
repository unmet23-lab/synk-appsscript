// AI 선생님의 서버 묶음을 짓는다. 화면과 서버는 같은 원고의 지문(content_hash)을 견주어, 다르면 미리 쓴 길로 간다.
//   node experiences/synk-level/tools/build-teacher-bank.mjs                 지문만 보인다
//   node experiences/synk-level/tools/build-teacher-bank.mjs --talk <폴더>   SYNK-talk의 lib에 생성물 셋을 쓴다
// 생성물: world-teacher-bank.js(짧은 글 과제, 장면, 되살리기 물음), world-writing-level-items.js(53번 과제 둘), world-teacher-look.js(lib/write.mjs의 기계 검사 그대로)
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (p) => JSON.parse(fs.readFileSync(path.join(HERE, 'content', p), 'utf8'));
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
export const hashOf = (value) => createHash('sha256').update(JSON.stringify(sorted(value))).digest('hex').slice(0, 16);
const UNITS = ['u13', 'u14'];
const ko = (v) => (typeof v === 'string' ? v : v.ko);
const mustOf = (list, head) => list.map((m, i) => ({ id: `${head}m${i + 1}`, say: ko(m.say), any: m.any }));

/** 형용사에 동사의 끝을 붙인 틀린 꼴. 「높다」는 「높는다」, 「크다」는 「큰다」, 「새롭다」는 「새롭는다」. 「있다, 없다」도 같다 */
export function wrongForms(adjective) {
  const stem = adjective.slice(0, -1), code = stem.charCodeAt(stem.length - 1) - 0xac00;
  if (!adjective.endsWith('다') || code < 0 || code > 11171) throw new Error(`형용사가 아니다: ${adjective}`);
  const tail = code % 28, head = stem.slice(0, -1);
  if (tail === 0) return [`${head}${String.fromCharCode(0xac00 + code + 4)}다`];
  return [`${stem}는다`];
}

function names() {
  const all = new Set();
  for (const unit of UNITS) for (const who of Object.values(read(`${unit}/head.json`).cast)) all.add(who.name.ko.replace(/^(\S{2,}) (교수|조교)$/, '$1'));
  return [...all].sort();
}

function shortTask(unit, day, extra) {
  const made = read(`${unit}/day${day}.json`).make, id = `${unit}-${day}`, base = { id, unit, day, kind: made.kind, ask: ko(made.ask) };
  const task = made.kind === 'gap'
    ? { ...base, text: made.text, gaps: made.gaps.map((g, i) => ({ id: `b${i + 1}`, hint: ko(g.hint), must: mustOf(g.must, `b${i + 1}.`), models: g.models })) }
    : { ...base, facts: (made.facts ?? []).map(ko), table: made.table ?? null, ending: made.ending, least: made.least, most: made.most, must: mustOf(made.must, ''), models: made.models };
  const ids = (task.must ?? task.gaps.flatMap((g) => g.must)).map((m) => m.id);
  for (const x of extra.loose) if (!ids.includes(x)) throw new Error(`${id}에 없는 내용 번호: ${x}`);
  return { ...task, loose: extra.loose };
}

function essayItem(key, extra) {
  const [unit, day] = key.split('-'), made = read(`${unit}/day${day}.json`).make, t = made.table;
  // 동사로는 맞는 꼴이면 바른 글까지 버린다. 「적는다」는 글을 적는 것이고 「큰다」는 자라는 것이다
  const wrong = [...new Set(extra.adjectives.flatMap(wrongForms))].filter((w) => !['적는다', '큰다'].includes(w));
  return {
    id: extra.id, type: 53, exam: 'topik-ii', domain: 'writing', officialType: 'TII-W-53', skillId: 'ko2.writing.description',
    label: extra.label, instruction: ko(made.ask), points: '30점', style: 'plain', min: made.least, max: made.most,
    data: { source: '동아리 카페의 기록(가상 자료)',
      tables: [{ caption: `${ko(t.title)}(단위: ${ko(t.unit)})`, columns: t.columns.map(ko), rows: t.rows.map((r) => r.map((c) => (typeof c === 'number' ? `${c}${ko(t.unit)}` : ko(c)))) }],
      lists: [{ caption: '메모', items: made.facts.map(ko) }] },
    facts: made.must.map((m) => ({ label: ko(m.say), any: m.any })),
    model: made.models[0], modelLength: [...made.models[0]].length, check: extra.check, points_to_cover: extra.points, watch: extra.watch,
    wrongForms: wrong, review: { status: 'passed' },
  };
}

export function buildBank() {
  const extra = read('teacher/tasks.json'), asks = read('teacher/asks.json');
  const tasks = Object.entries(extra.short).map(([key, x]) => shortTask(...key.split('-'), x)).map((t) => ({ ...t, day: Number(t.day) }));
  const scenes = asks.scenes.map((s) => {
    const turns = read(`${s.unit}/day${s.day}.json`).make.turns;
    return { id: s.id, unit: s.unit, day: s.day, about: s.about, facts: s.facts, polite: s.day === 5 ? 'nida' : 'yo',
      asks: s.asks.map((a) => ({ id: a.id, say: a.say, easy: a.easy, open: a.open === true, models: a.from ? turns[a.from - 1].models : a.models })) };
  });
  const items = [], rules = [];
  for (const unit of UNITS) for (const it of read(`${unit}/items.json`)) {
    const two = asks.recall[unit][it.id];
    items.push({ id: `${unit}/${it.id}`, unit, ko: it.ko, kind: it.kind, asks: two.map((q, i) => ({ id: `${unit}/${it.id}-${i + 1}`, say: q.say, easy: q.easy, model: q.model, skip: q.skip ?? [] })) });
    // 풀이 카드는 단원 원고의 문형 풀이를 그대로 쓴다. 두 검수를 이미 마친 글이다
    if (it.kind === 'form') rules.push({ id: `${unit}/${it.id}`, ko: it.show ?? it.ko, how: ko(it.how) });
  }
  const teacher = { version: 'synk-level-teacher-1', names: names(), tasks, scenes, items, rules };
  const essays = Object.entries(extra.essay).map(([key, x]) => essayItem(key, x));
  return { teacher, hash: hashOf(teacher), essays, essayHash: hashOf(essays) };
}

/** 화면의 기계 검사를 서버에서도 똑같이 돌린다. 원본의 글자를 그대로 옮기고 import와 export만 바꾼다 */
export function lookModule() {
  const src = (f) => fs.readFileSync(path.join(HERE, 'lib', f), 'utf8').replace(/\r\n/g, '\n');
  const split = /export const splitAfter = .*;/.exec(src('text.mjs'))[0].replace('export ', '');
  const body = src('write.mjs').replace(/^import .*\n/m, '').replace(/^export /gm, '');
  if (/^\s*(import|export) /m.test(body)) throw new Error('lib/write.mjs에 옮기지 못하는 import가 생겼다');
  return `'use strict';\n${MADE('lib/write.mjs')}${split}\n${body}\nmodule.exports = { look, lengthOf, sentencesOf, endingOf };\n`;
}
const MADE = (from) => `// 생성물. SYNK-appsscript experiences/synk-level/tools/build-teacher-bank.mjs가 ${from}에서 만든다. 손으로 고치지 않는다.\n`;

export function modules() {
  const { teacher, hash, essays, essayHash } = buildBank();
  return {
    'world-teacher-bank.js': `'use strict';\n${MADE('content/')}const CONTENT_HASH = ${JSON.stringify(hash)};\nconst BANK = ${JSON.stringify(teacher)};\nmodule.exports = { CONTENT_HASH, BANK };\n`,
    'world-writing-level-items.js': `'use strict';\n${MADE('content/')}const LEVEL_BANK_HASH = ${JSON.stringify(essayHash)};\nconst LEVEL_ITEMS = ${JSON.stringify(essays)};\nmodule.exports = { LEVEL_BANK_HASH, LEVEL_ITEMS };\n`,
    'world-teacher-look.js': lookModule(),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--talk'), { hash, essayHash } = buildBank();
  console.log(`선생님 ${hash} · 53번 과제 ${essayHash}`);
  if (at > 0) {
    const dir = path.join(path.resolve(process.argv[at + 1] ?? ''), 'lib');
    if (!fs.existsSync(path.join(dir, 'world-writing-runtime.js'))) throw new Error('--talk 다음에 SYNK-talk 폴더를 주세요');
    for (const [name, text] of Object.entries(modules())) { fs.writeFileSync(path.join(dir, name), text); console.log(`썼다 lib/${name}`); }
  }
}
