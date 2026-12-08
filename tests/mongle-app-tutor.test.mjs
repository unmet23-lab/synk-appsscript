// 몽글의 하루 튜터 문장 표와 고르는 길 시험 (2026-12-08)
// 장: docs/오리진/판/261207-ACADEMY-mongle-first-three-weeks.md 완료 조건 3의 문장 표 몫
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  loadTutorLines, validateTutorLines, pickTutorLine, toMonologueRows, TutorLineError,
  REASONS, ENGINE_REASONS, PRODUCT_REASONS, LANGS, TUTORS, floorOf, TUTOR_LINES_PATH,
} from '../experiences/mongle-app/lib/tutor-lines.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const table = loadTutorLines();
const clone = (x) => JSON.parse(JSON.stringify(x));
const slotsFor = (reason, name = '가방') => (table.reasons[reason].slots.includes('name') ? { name } : {});
const isLineError = (e) => e instanceof TutorLineError;

// 혼잣말검사를 실제로 부른다: 정본 511줄에 튜터 줄을 더한 사본을 env로 넘긴다(검사기가 시험용으로 열어 둔 길).
function runMonologueCheck(rows) {
  const canon = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/캐릭터/혼잣말_정본.json'), 'utf8'));
  canon.문구.push(...rows);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mongle-tutor-'));
  const file = path.join(dir, '정본.json');
  fs.writeFileSync(file, JSON.stringify(canon));
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools/혼잣말검사.js')], {
    env: { ...process.env, SYNK_혼잣말_정본: file }, encoding: 'utf8',
  });
  fs.rmSync(dir, { recursive: true, force: true });
  return { code: r.status, out: `${r.stdout}\n${r.stderr}`, total: canon.문구.length };
}

test('표가 모든 규칙을 지난다', () => {
  assert.deepEqual(validateTutorLines(table), []);
});

test('엔진 까닭은 엔진 코드의 실제 이름이고, 제품 까닭 넷이 더해져 열이다', () => {
  const src = fs.readFileSync(path.join(ROOT, 'packages/atlas/src/reason/index.mjs'), 'utf8');
  for (const code of ENGINE_REASONS) assert.ok(src.includes(`'${code}'`), `엔진에 ${code}가 없다`);
  assert.equal(REASONS.length, 10);
  assert.deepEqual(Object.keys(table.lines).sort(), [...REASONS].sort());
  for (const r of PRODUCT_REASONS) assert.equal(table.reasons[r].from, 'product');
  for (const r of ENGINE_REASONS) assert.equal(table.reasons[r].from, 'engine');
});

test('모든 까닭 × 화면 언어 × 튜터 칸이 차 있고 바닥(날마다 둘은 15, 나머지 5)을 넘는다', () => {
  const counts = {};
  for (const reason of REASONS)
    for (const tutor of TUTORS)
      for (const lang of LANGS) {
        const n = table.lines[reason][tutor].filter((l) => typeof l[lang] === 'string' && l[lang].trim()).length;
        assert.ok(n >= floorOf(reason), `${reason} · ${tutor} · ${lang}: ${n}줄`);
        counts[`${reason}/${tutor}/${lang}`] = n;
      }
  assert.equal(Object.keys(counts).length, 10 * 2 * 2);
  assert.equal(floorOf('day.open'), 15);
  assert.equal(floorOf('day.close'), 15);
  assert.equal(floorOf('idle'), 5);
});

test('표 검사가 실제로 거른다: 바닥 아래 · 빈 언어 줄 · 근거 자리 어긋남 · 마린의 느낌표 · 자기를 말하지 않는 까몽 · 숫자와 재촉', () => {
  const t = clone(table);
  t.lines['day.open'].kkamong.pop();
  t.lines['idle'].marin[0].mn = '';
  t.lines['unit.due'].kkamong[0].en = 'Back again.';
  t.lines['unit.due'].marin[1].en = 'Report. ‘{name}’ is back!';
  t.lines['day.close'].marin[0].mn = 'Хурдан унт.';
  t.lines['week.card'].kkamong[0].en = 'You kept your 7 day streak.';
  const e = validateTutorLines(t).join('\n');
  assert.match(e, /day\.open · kkamong · ko: 14줄, 바닥 15줄보다 적다/);
  assert.match(e, /idle · marin · idle\.m01 · mn: 줄이 비었다/);
  assert.match(e, /due\.k01 · en: 근거 자리/);
  assert.match(e, /due\.k01 · en: 까몽은 자기를 말한다/);
  assert.match(e, /due\.m02 · en: 마린은 물음표/);
  assert.match(e, /close\.m01 · mn: 쓰지 않는 말/);
  assert.match(e, /week\.k01 · en: 쓰지 않는 말/);
});

test('한국어 원문 모든 줄이 tools/혼잣말검사.js(세 줄 규칙 포함)를 실제로 지난다', () => {
  const rows = toMonologueRows(table);
  assert.equal(rows.length, (15 * 2 + 5 * 8) * 2);
  const r = runMonologueCheck(rows);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, new RegExp(`정합 OK \\(${r.total}문구 · 위반 0\\)`));
});

test('혼잣말검사는 어긴 튜터 줄을 실제로 잡는다(마린의 물음표 · 자기를 말하지 않는 까몽)', () => {
  const rows = toMonologueRows(table);
  rows.find((x) => x.id === '튜터.open.m01').문구 = '좋은 아침이야?';
  rows.find((x) => x.id === '튜터.open.k01').문구 = '왔구나. 오늘도 간판 읽자.';
  const r = runMonologueCheck(rows);
  assert.equal(r.code, 1);
  assert.match(r.out, /튜터\.open\.m01 마린\/아침: 세 줄 규칙/);
  assert.match(r.out, /튜터\.open\.k01 까몽\/아침: 세 줄 규칙/);
});

test('한 바퀴 안에 같은 줄이 다시 나오지 않고, 다 쓴 뒤에야 처음 줄로 돌아온다', () => {
  for (const reason of REASONS)
    for (const tutor of TUTORS)
      for (const lang of LANGS) {
        const cell = table.lines[reason][tutor];
        const used = [];
        for (let i = 0; i < cell.length; i += 1) used.push(pickTutorLine({ reason, lang, tutor, used, slots: slotsFor(reason) }).id);
        assert.equal(new Set(used).size, cell.length, `${reason} · ${tutor} · ${lang}`);
        const again = pickTutorLine({ reason, lang, tutor, used, slots: slotsFor(reason) }).id;
        assert.equal(again, cell[0].id);
        // 둘째 바퀴도 겹치지 않는다
        used.push(again);
        for (let i = 1; i < cell.length; i += 1) used.push(pickTutorLine({ reason, lang, tutor, used, slots: slotsFor(reason) }).id);
        assert.equal(new Set(used.slice(cell.length)).size, cell.length);
      }
});

test('기록에 섞인 다른 까닭 · 다른 튜터 · 표에 없는 id는 바퀴를 흔들지 않고, 화면 언어를 바꿔도 바퀴가 이어진다', () => {
  const used = ['open.m01', 'close.k01', 'gone.k99', 'open.k01', 'open.m02'];
  assert.equal(pickTutorLine({ reason: 'day.open', lang: 'mn', tutor: 'kkamong', used }).id, 'open.k02');
  const a = pickTutorLine({ reason: 'day.close', lang: 'en', tutor: 'marin', used: [] });
  const b = pickTutorLine({ reason: 'day.close', lang: 'mn', tutor: 'marin', used: [a.id] });
  assert.notEqual(a.id, b.id);
});

test('빈 기록이나 null 기록은 첫 줄을 낸다', () => {
  assert.equal(pickTutorLine({ reason: 'idle', lang: 'en', tutor: 'marin', used: [] }).id, 'idle.m01');
  assert.equal(pickTutorLine({ reason: 'idle', lang: 'en', tutor: 'marin', used: null }).id, 'idle.m01');
  assert.equal(pickTutorLine({ reason: 'idle', lang: 'en', tutor: 'marin' }).id, 'idle.m01');
});

test('빈 칸이면 기본 줄로 물러서지 않고 오류다', () => {
  const t = clone(table);
  t.lines.idle.marin = [];
  assert.throws(() => pickTutorLine({ reason: 'idle', lang: 'mn', tutor: 'marin' }, t), (e) => isLineError(e) && /빈 칸: idle · marin/.test(e.message));
  delete t.lines['day.return'];
  assert.throws(() => pickTutorLine({ reason: 'day.return', lang: 'en', tutor: 'kkamong' }, t), /빈 칸/);
  const u = clone(table);
  u.lines['unit.new'].kkamong[0].mn = '';
  assert.throws(() => pickTutorLine({ reason: 'unit.new', lang: 'mn', tutor: 'kkamong', slots: { name: '가' } }, u), /빈 칸: unit\.new · kkamong · mn/);
  // 영어 줄은 그대로라 영어는 나온다(언어끼리도 물러서지 않는다)
  assert.match(pickTutorLine({ reason: 'unit.new', lang: 'en', tutor: 'kkamong', slots: { name: '가' } }, u).text, /‘가’/);
});

test('없는 까닭 · 없는 언어 · 없는 튜터 · 배열이 아닌 기록은 오류다', () => {
  const base = { reason: 'day.open', lang: 'mn', tutor: 'marin' };
  assert.throws(() => pickTutorLine({ ...base, reason: 'day.capped' }), /없는 까닭/);
  assert.throws(() => pickTutorLine({ ...base, reason: 'constructor' }), /없는 까닭/);
  assert.throws(() => pickTutorLine({ ...base, reason: undefined }), /없는 까닭/);
  assert.throws(() => pickTutorLine({ ...base, lang: 'ko' }), /없는 화면 언어/);
  assert.throws(() => pickTutorLine({ ...base, lang: 'vi' }), /없는 화면 언어/);
  assert.throws(() => pickTutorLine({ ...base, tutor: 'mongle' }), /없는 튜터/);
  assert.throws(() => pickTutorLine({ ...base, tutor: 'default' }), /없는 튜터/);
  assert.throws(() => pickTutorLine({ ...base, used: 'open.m01' }), /배열/);
  assert.throws(() => pickTutorLine(), /없는 까닭/);
});

test('근거 자리 표시가 다 채워진다(모든 줄 · 모든 언어)', () => {
  for (const reason of REASONS)
    for (const tutor of TUTORS)
      for (const lang of LANGS) {
        const used = [];
        for (const _ of table.lines[reason][tutor]) {
          const { id, text } = pickTutorLine({ reason, lang, tutor, used, slots: slotsFor(reason, '빵') });
          used.push(id);
          assert.doesNotMatch(text, /[{}]/, `${id} ${lang}`);
          if (table.reasons[reason].slots.includes('name')) assert.ok(text.includes('빵'), `${id} ${lang}: ${text}`);
        }
      }
});

test('근거 값이 없거나 비면 오류이고, 아주 긴 값 · 이모지 섞인 값 · 중괄호 든 값은 그대로 한 번만 끼운다', () => {
  const base = { reason: 'unit.retry', lang: 'mn', tutor: 'kkamong' };
  assert.throws(() => pickTutorLine({ ...base }), /근거 칸 「name」가 비었다/);
  assert.throws(() => pickTutorLine({ ...base, slots: { name: '   ' } }), /비었다/);
  assert.throws(() => pickTutorLine({ ...base, slots: { name: 7 } }), /비었다/);
  assert.throws(() => pickTutorLine({ ...base, slots: null }), /비었다/);
  const long = '가'.repeat(5000);
  assert.ok(pickTutorLine({ ...base, slots: { name: long } }).text.includes(`«${long}»`));
  const emoji = '빵🍞집';
  assert.ok(pickTutorLine({ ...base, lang: 'en', slots: { name: emoji } }).text.includes(`‘${emoji}’`));
  const brace = '{name}';
  const out = pickTutorLine({ ...base, lang: 'en', slots: { name: brace } }).text;
  assert.equal(out.split('{name}').length, 2);
  // 표가 선언하지 않은 자리 표시가 줄에 섞여도 빈 글로 끼우지 않고 오류다
  const t2 = clone(table);
  t2.lines['day.open'].marin[0].en = 'Wake-up confirmed. Target: ‘{name}’.';
  assert.throws(() => pickTutorLine({ reason: 'day.open', lang: 'en', tutor: 'marin' }, t2), /근거 칸 「name」가 비었다/);
  // 근거 칸이 없는 까닭은 칸 없이도 나오고, 엔진이 더 실은 칸(날 수 · 놓친 수)은 문장에 나오지 않는다
  assert.ok(pickTutorLine({ reason: 'idle', lang: 'en', tutor: 'kkamong' }).text);
  const t = pickTutorLine({ reason: 'unit.shaky', lang: 'en', tutor: 'marin', slots: { name: '방', days: 8, misses: 3, reviews: 4 } }).text;
  assert.doesNotMatch(t, /[0-9]/);
});

test('손님 기록에 따라 말투가 바뀌는 분기가 없다: 같은 다섯 입력이면 다른 칸을 더해도 같은 줄이다', () => {
  const args = { reason: 'day.open', lang: 'en', tutor: 'kkamong', used: ['open.k01'] };
  const plain = pickTutorLine(args);
  for (const extra of [{ record: { misses: 99 } }, { progress: { day: 20 } }, { streak: 0 }, { style: 'night-owl' }])
    assert.deepEqual(pickTutorLine({ ...args, ...extra }), plain);
});

test('고르는 길은 LLM · 네트워크 · 한글 단계 진도를 쓰지 않는다', () => {
  const src = fs.readFileSync(path.join(ROOT, 'experiences/mongle-app/lib/tutor-lines.mjs'), 'utf8');
  assert.doesNotMatch(src, /fetch\(|https?:\/\/|anthropic|openai|gemini|XMLHttpRequest/i);
  assert.doesNotMatch(src, /hangul-stage|synk\.hangul-stage\.v1|STEPS/);
  assert.equal(path.relative(ROOT, TUTOR_LINES_PATH).split(path.sep).join('/'), 'experiences/mongle-app/tutor/lines.json');
});
