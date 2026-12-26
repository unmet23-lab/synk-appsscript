// TOPIK 실전 모의시험(experiences/topik-mock) 시험.
//   node --test tests/topik-mock.test.mjs
// 시험지: 꼴과 지문(formHash), 문항 수, 작성 기준 검사, 문항 은행 꼴, 유형 지도, 정답 자리, 보기 길이, 세트 일치, 금지어, 해설 세 언어, 대본 상한, 그림.
// 논리: 채점, 능력별 약점, 쓰기 스스로 매기기, 시계와 제출, 영역 차례, 듣기 방송, 저장과 되살리기, 창이 여럿일 때, 원고지 칸, 화면 글, CSP.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { SaxesParser } from 'saxes';
import { EXAMS, BLUEPRINT, scriptCap } from '../experiences/topik-mock/blueprint.mjs';
import { checkPart, BANNED, HEAVY } from '../experiences/topik-mock/tools/문항검사.mjs';
import { mockOutcome, scriptHash } from '../experiences/topik-mock/tools/지문.mjs';
import { buildForm, examItems, readParts } from '../experiences/topik-mock/tools/합치기.mjs';
import { cspCheck, CSP, pngSize } from '../experiences/topik-mock/build.mjs';
import { CARD, OG, cardModel, layoutCard, layoutOg, ogModel } from '../experiences/topik-mock/src/card.mjs';
import {
  itemsOf, pagesOf, newSession, currentSection, remainingMs, startClock, pauseClock, tick, submitSection, closedKey, advance, skipBreak, choose, setWriting,
  scoreSection, resultLeadKeys, weakness, missedTraps, wrongNotes, writingSelfScore, setSelfScore, levelPoints, broadcastPlan, broadcastStep, broadcastMs, roomTick, setFocus,
  serialize, restore, recordBook, createSeat, unanswered, nextUnanswered, isAnswered, WARN_MS, REPLAY_GAP_MS, ANSWER_GAP_MS, SECTION_ORDER, STORAGE_KEY,
} from '../experiences/topik-mock/src/exam.mjs';
import { manuscript, cellsOf, marks, sheetRows, checkMockWriting } from '../experiences/topik-mock/src/writing.mjs';
import { COPY, LANGS, BANNED_UI, PRACTICE_BANNED, t, chooseLang } from '../experiences/topik-mock/src/copy.mjs';
import { checkChart, chartTree, ticks } from '../experiences/topik-mock/src/chart.mjs';
import os from 'node:os';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MOCK = path.join(ROOT, 'experiences', 'topik-mock');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
const PARTS = readParts();
const FORMS = Object.fromEntries(Object.keys(EXAMS).map(exam => [exam, buildForm(exam, PARTS)]));
const ALL = Object.keys(EXAMS).flatMap(exam => examItems(exam, PARTS).items); // 검수 기록까지 있는 문항
const CHOICE = ALL.filter(item => item.section === 'listening' || item.section === 'reading');
const WRITING = ALL.filter(item => item.section === 'writing');
const TYPES = readJson(path.join(ROOT, 'strata', 'topik-types.json')).types;
const BANK = readJson(path.join(ROOT, 'experiences', 'topik-items', 'schema.json')).$defs.item;
const strings = (value, out = []) => {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach(v => strings(v, out));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) if (!['id', 'family', 'file', 'origin', 'review', 'reviewStatus', 'audio'].includes(k)) strings(v, out);
  return out;
};

// ── 시험지 ──
test('시험지 두 벌이 다 찼고, 영역 · 번호가 청사진대로이며, 검수 기록은 싣지 않는다', () => {
  for (const [exam, form] of Object.entries(FORMS)) {
    assert.deepEqual([form.schema, form.exam], ['topik-mock-1', exam]);
    assert.ok(form.items.every(item => !('review' in item) && !('reviewStatus' in item)), `${exam}: 검수 기록이 실렸다`);
    assert.deepEqual(form.sections.map(s => [s.id, s.minutes, s.items]), EXAMS[exam].sections.map(s => [s.id, s.minutes, s.items]));
    assert.equal(new Set(form.items.map(i => i.id)).size, form.items.length, `${exam}: id가 겹친다`);
    for (const section of EXAMS[exam].sections) {
      const numbers = itemsOf(form, section.id).map(i => i.number);
      // 실제 시험지 번호: TOPIK I 읽기는 듣기 30번 뒤 31번부터, TOPIK II 쓰기는 51번부터, 나머지는 1번부터.
      const first = exam === 'topik-i' && section.id === 'reading' ? 31 : section.id === 'writing' ? 51 : 1;
      assert.deepEqual(numbers, Array.from({ length: section.items }, (_, k) => first + k), `${exam} ${section.id}: 번호가 이어지지 않는다`);
    }
    assert.deepEqual(form.items.map(i => i.id), BLUEPRINT[exam].slice().sort((a, b) => SECTION_ORDER[exam].indexOf(a.section) - SECTION_ORDER[exam].indexOf(b.section) || a.number - b.number).map(r => r.id));
  }
});

test('모든 묶음이 작성 기준 검사(문항검사.mjs)를 통과한다', () => {
  const problems = PARTS.flatMap(({ name, data }) => checkPart(data, name));
  assert.deepEqual(problems, [], problems.slice(0, 10).join('\n'));
});

test('모든 문항이 지금 내용(mockHash)으로 AI 이중 검수(Opus · 카본, 엇갈리면 판정)를 통과했다', () => {
  const open = ALL.filter(item => mockOutcome(item) !== 'pass').map(item => `${item.id}(${mockOutcome(item)})`);
  assert.deepEqual(open, [], `검수를 통과하지 않은 문항 ${open.length}개: ${open.slice(0, 20).join(' ')}`);
  for (const item of ALL) assert.equal(item.reviewStatus, 'ai-reviewed', `${item.id}: reviewStatus ${item.reviewStatus}`);
});

test('선택 문항은 문항 은행 꼴(topik-items/schema.json)의 필수 칸과 값의 범위를 지킨다', () => {
  const extra = new Set(['number', 'points', 'kind', 'traps', 'choiceNotesI18n', 'media']);
  for (const item of CHOICE) {
    for (const key of BANK.required) assert.ok(key in item, `${item.id}: 필수 칸 ${key}가 없다`);
    for (const key of Object.keys(item)) assert.ok(key in BANK.properties || extra.has(key), `${item.id}: 은행 꼴에도 모의시험 확장에도 없는 칸 ${key}`);
    for (const key of ['exam', 'section', 'reviewStatus', 'difficulty', 'responseFormat', 'answer']) assert.ok(BANK.properties[key].enum.includes(item[key]), `${item.id}: ${key} ${item[key]}`);
    assert.equal(item.origin, BANK.properties.origin.const);
    assert.ok(Number.isInteger(item.targetGrade) && item.targetGrade >= 1 && item.targetGrade <= 6);
  }
});

test('유형 지도(strata/topik-types.json)의 유형 · 번호 범위 · 능력에 맞는다', () => {
  const byId = new Map(TYPES.map(type => [type.id, type]));
  for (const item of ALL) {
    const type = byId.get(item.officialType);
    assert.ok(type, `${item.id}: 유형 ${item.officialType}이 지도에 없다`);
    assert.equal(type.exam, item.exam);
    assert.ok(item.number >= type.numbers[0] && item.number <= type.numbers.at(-1), `${item.id}: ${item.number}번이 ${type.id}의 번호 범위 밖`);
    assert.ok(type.skills.includes(item.skillId), `${item.id}: ${item.skillId}가 ${type.id}의 능력이 아니다`);
  }
});

test('정답 자리: 영역마다 한 자리가 30%를 넘지 않고 네 자리를 다 쓴다', () => {
  for (const [exam, form] of Object.entries(FORMS)) {
    for (const section of ['listening', 'reading']) {
      const items = itemsOf(form, section);
      const counts = [0, 0, 0, 0];
      for (const item of items) counts[item.answer] += 1;
      for (const [k, n] of counts.entries()) {
        assert.ok(n > 0, `${exam} ${section}: ${k + 1}번 자리가 정답인 문항이 없다`);
        assert.ok(n / items.length <= 0.3, `${exam} ${section}: ${k + 1}번 자리가 ${n}/${items.length}`);
      }
    }
  }
});

test('보기 길이: 정답이 혼자 가장 긴 보기인 문항이 영역의 40%를 넘지 않는다', () => {
  for (const [exam, form] of Object.entries(FORMS)) {
    for (const section of ['listening', 'reading']) {
      const items = itemsOf(form, section).filter(item => !item.media?.choicePictures && !item.media?.choiceCharts && item.kind !== 'insert' && item.kind !== 'order');
      const longest = items.filter(item => {
        const lengths = item.choices.map(c => [...c].length);
        const max = Math.max(...lengths);
        return lengths[item.answer] === max && lengths.filter(n => n === max).length === 1;
      });
      assert.ok(longest.length / items.length <= 0.4, `${exam} ${section}: 정답이 가장 긴 보기 ${longest.length}/${items.length} (${longest.map(i => i.number).join(', ')})`);
    }
  }
});

test('세트 문항은 지문 · 대본 · 소리가 같고, 번호가 붙어 있으며, 같은 쪽에 함께 놓인다', () => {
  const sets = new Map();
  for (const item of CHOICE) if (item.set) { if (!sets.has(`${item.exam}:${item.set.id}`)) sets.set(`${item.exam}:${item.set.id}`, []); sets.get(`${item.exam}:${item.set.id}`).push(item); }
  assert.ok(sets.size > 0);
  for (const [id, members] of sets) {
    members.sort((a, b) => a.number - b.number);
    assert.ok(members.length >= 2, `${id}: 세트에 문항이 하나`);
    for (const key of ['passage', 'script', 'audio']) assert.equal(new Set(members.map(m => JSON.stringify(m[key] ?? null))).size, 1, `${id}: ${key}가 다르다`);
    members.forEach((m, k) => { assert.equal(m.set.order, k + 1, `${id}: order`); if (k) assert.equal(m.number, members[k - 1].number + 1, `${id}: 번호가 떨어져 있다`); });
    const page = pagesOf(itemsOf(FORMS[members[0].exam], members[0].section)).find(p => p.items.some(item => item.id === members[0].id));
    assert.deepEqual(page.items.map(item => item.id), members.map(m => m.id), `${id}: 화면의 한 쪽에 세트 문항만 함께 놓인다`);
  }
});

test('금지어(우리 이름 · 마스코트 · AI 도구 · 상표 · 학교)가 없고, TOPIK I에는 무거운 소재가 없다', () => {
  for (const item of ALL) {
    for (const s of strings(item)) {
      for (const re of BANNED) assert.ok(!re.test(s), `${item.id}: 금지어 ${re} 「${s.slice(0, 40)}」`);
      if (item.exam === 'topik-i') assert.ok(!HEAVY.test(s), `${item.id}: TOPIK I에 무거운 소재 「${s.match(HEAVY)?.[0]}」`);
    }
  }
});

test('모든 선택 문항에 한국어 · 영어 · 몽골어 해설과 보기 넷의 풀이가 있다', () => {
  for (const item of CHOICE) {
    const notes = { ko: item.choiceNotes, ...item.choiceNotesI18n };
    for (const lang of ['ko', 'en', 'mn']) {
      assert.ok(item.explanation?.[lang]?.trim(), `${item.id}: explanation.${lang}`);
      assert.deepEqual(notes[lang]?.map(note => Boolean(note?.trim())), [true, true, true, true], `${item.id}: 보기 풀이 ${lang}`);
    }
    for (const text of [item.explanation.mn, ...notes.mn]) assert.match(text, /[А-Яа-яӨөҮү]/, `${item.id}: 몽골어 글이 키릴 문자가 아니다`);
  }
});

test('쓰기 51~54: 모범 답, 빈칸 둘, 공식 채점 영역과 배점, 원고지 분량을 지킨다', () => {
  const official = { 53: [7, 7, 16], 54: [12, 12, 26] };
  const areas = ['내용 및 과제 수행', '글의 전개 구조', '언어 사용'];
  for (const item of WRITING) {
    for (const lang of ['ko', 'en', 'mn']) assert.ok(item.explanation?.[lang]?.trim(), `${item.id}: explanation.${lang}`);
    if (item.number <= 52) {
      assert.equal(item.points, 10);
      assert.deepEqual(item.blanks.map(b => [b.id, b.mark]), [['a', '㉠'], ['b', '㉡']]);
      for (const blank of item.blanks) assert.ok(blank.model?.trim() && blank.accept?.trim(), `${item.id} ${blank.mark}: 모범 답 · 인정 범위`);
      const result = checkMockWriting(item, { a: item.blanks[0].model, b: item.blanks[1].model });
      assert.ok(!result.items.some(e => e.id === 'empty'), `${item.id}: 모범 답이 빈칸으로 읽힌다`);
    } else {
      assert.deepEqual(item.rubric.map(r => r.area), areas, `${item.id}: 채점 영역`);
      assert.deepEqual(item.rubric.map(r => r.points), official[item.number], `${item.id}: 영역 배점`);
      for (const area of item.rubric) assert.equal(area.levels.length, 4);
      const used = cellsOf(item.model);
      assert.ok(used >= item.min && used <= item.max, `${item.id}: 모범 답 ${used}칸이 ${item.min}~${item.max} 밖`);
      const result = checkMockWriting(item, item.model);
      assert.ok(!result.items.some(e => e.id === 'short' || e.id === 'long'), `${item.id}: 모범 답이 분량 점검에 걸린다`);
    }
  }
  assert.deepEqual(WRITING.map(i => i.points), [10, 10, 30, 50]);
  assert.deepEqual([WRITING[2].min, WRITING[2].max, WRITING[3].min, WRITING[3].max], [200, 300, 600, 700]);
});

test('듣기 대본은 한글로 읽히고 유형별 상한 안이며, 횟수는 TOPIK I 두 번 · TOPIK II 1~20번 한 번 · 21~50번 두 번이다', () => {
  for (const item of CHOICE.filter(i => i.section === 'listening')) {
    const length = item.script.reduce((n, line) => n + [...line.text].length, 0);
    assert.ok(length <= scriptCap(item.exam, item.number), `${item.id}: 대본 ${length}자`);
    for (const line of item.script) assert.ok(!/[0-9A-Za-z]/.test(line.text), `${item.id}: 대본에 숫자 · 영문 「${line.text.slice(0, 20)}」`);
    const want = item.exam === 'topik-i' ? 2 : item.number <= 20 ? 1 : 2;
    assert.equal(item.audio.plays, want, `${item.id}: 들려주는 횟수`);
  }
});

test('듣기 소리: 모든 단위가 지금 대본으로 구워졌고(대본 지문 일치), 파일이 그때 구운 그 소리이며, 세트는 소리 하나를 함께 쓴다', () => {
  const units = new Map();
  for (const item of ALL.filter(i => i.section === 'listening')) {
    const unit = item.set?.id || item.id;
    assert.equal(item.audio?.file, `audio/${unit}.mp3`, `${item.id}: 소리 파일 이름`);
    assert.equal(item.audio.status, 'ready', `${item.id}: 아직 굽지 않았다(tools/소리굽기.mjs 굽기)`);
    assert.equal(item.audio.scriptHash, scriptHash(item.script), `${item.id}: 대본이 구운 뒤 바뀌었다(다시 굽는다)`);
    const pace = item.script.map(line => line.text).join('').replace(/[^가-힣]/g, '').length / item.audio.seconds;
    assert.ok(pace > 2 && pace < 7.5, `${item.id}: 1초에 ${pace.toFixed(1)}글자를 읽는다(끊겼거나 빈 소리)`);
    assert.deepEqual(item.audio.voices, { 남자: '범수', 여자: '하나' }, `${item.id}: 승인 목소리 짝`);
    const file = path.join(MOCK, item.audio.file);
    assert.ok(fs.existsSync(file) && fs.statSync(file).size > 10_000, `${item.id}: ${item.audio.file}가 없다`);
    if (!units.has(unit)) assert.equal(createHash('sha256').update(fs.readFileSync(file)).digest('hex'), item.audio.sha256, `${item.id}: ${item.audio.file}이 그때 구운 소리가 아니다`);
    units.set(unit, (units.get(unit) || 0) + 1);
  }
  assert.equal(units.size, 62, '소리 단위 수(TOPIK I 듣기 · TOPIK II 듣기, 세트는 하나)');
});

// 그림 SVG에 있으면 안 되는 것: 글자 · 그림 · 스크립트 · 꾸밈(style) 요소, 사건 · 꾸밈 속성, href류, 파일 안을 가리키지 않는 url(), SVG가 아닌 뿌리.
function svgProblems(svg) {
  const found = [], parser = new SaxesParser({ xmlns: true });
  const urls = text => { if (/@import|url\((?!\s*['"]?\s*#)/i.test(text)) found.push(`바깥 참조 ${text.trim()}`); };
  parser.on('error', error => found.push(error.message));
  parser.on('text', urls);
  parser.on('cdata', urls);
  let root = null;
  parser.on('opentag', tag => {
    root ??= tag;
    if (/^(text|image|script|foreignObject|style)$/i.test(tag.local)) found.push(`<${tag.local}>`);
    for (const { local, value } of Object.values(tag.attributes)) {
      if (/^(href|src|on.*|style)$/i.test(local)) found.push(`${local}=${value}`);
      urls(value);
    }
  });
  parser.write(svg).close();
  // 뿌리는 SVG 이름공간의 <svg>여야 그림으로 읽힌다.
  if (root?.local !== 'svg' || root.uri !== 'http://www.w3.org/2000/svg') found.push(`뿌리가 SVG가 아니다(${root?.name ?? '없음'})`);
  return found;
}

test('그림 보기는 파일이 있고, 사람 · 글자 · 바깥 참조가 없는 평면 SVG다', () => {
  const pictures = CHOICE.filter(item => item.media?.choicePictures);
  assert.equal(pictures.length, 4, 'TOPIK I 15 · 16, TOPIK II 1 · 2');
  for (const item of pictures) {
    for (const pic of item.media.choicePictures) {
      assert.match(pic.file || '', /^img\/[\w-]+\.svg$/, `${item.id}: 그림 파일 칸`);
      assert.deepEqual(svgProblems(fs.readFileSync(path.join(MOCK, pic.file), 'utf8')), [], `${pic.file}: 글자 · 그림 · 스크립트 · 바깥 참조`);
      for (const lang of ['ko', 'en', 'mn']) assert.ok(pic.alt?.[lang]?.trim(), `${pic.file}: alt.${lang}`);
    }
  }
  const svg = body => svgProblems(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${body}</svg>`);
  for (const inner of ['url(#wood)', "url('#wood')", 'url( #wood )']) assert.deepEqual(svg(`<rect fill="${inner}"/>`), [], `파일 안의 무늬는 된다: ${inner}`);
  for (const [bad, count] of [
    ['<use href = "https://example.invalid/a.svg#x"/>', 1], ['<a xlink:href\n="//example.invalid"/>', 1], ['<rect style="fill: url( \'//example.invalid/a.png\' )"/>', 2],
    ['<style>rect { fill: url(https://example.invalid/a.svg) }</style>', 2], ['<style><![CDATA[@import "a.css";]]></style>', 2], ['<rect onclick="x()"/>', 1], ['<text>가</text>', 1],
    ['<rect style="fill:#000"/>', 1], ['<style>rect { fill: #000 }</style>', 1],
  ]) assert.equal(svg(bad).length, count, bad);
  for (const bad of ['<not-svg/>', '<svg/>', '<svg xmlns="http://www.w3.org/1999/xhtml"/>']) assert.ok(svgProblems(bad).some(problem => problem.startsWith('뿌리가 SVG가 아니다')), bad);
  assert.deepEqual(svg('<rect width="4" height="4" fill="#161513"/>'), []);
});

test('그래프 자료(듣기 · 읽기 · 쓰기 53)가 그리기 검사를 통과한다', () => {
  const charts = [
    ...CHOICE.flatMap(item => [item.media?.chart, ...(item.media?.choiceCharts || [])].filter(Boolean).map(spec => [item.id, spec])),
    ...WRITING.flatMap(item => (item.data?.charts || []).map(spec => [item.id, spec])),
  ];
  assert.ok(charts.length >= 3);
  for (const [id, spec] of charts) assert.deepEqual(checkChart(spec), [], `${id}: ${spec.title}`);
});

// ── 채점 ──
const allAnswered = (form, pick) => {
  let state = { ...newSession(form, { mode: 'real' }), stage: 'section' };
  for (const id of state.order) {
    state = { ...state, current: state.order.indexOf(id), stage: 'section' };
    for (const item of itemsOf(form, id)) if (item.section !== 'writing') state = choose(state, item, pick(item));
  }
  return state;
};

test('채점: 맞힌 문항과 틀리거나 비운 문항이 섞이면 맞힌 문항의 배점만 더한다', () => {
  for (const form of Object.values(FORMS)) {
    for (const section of SECTION_ORDER[form.exam].filter(id => id !== 'writing')) {
      const items = itemsOf(form, section), start = newSession(form, { mode: 'real' });
      let state = { ...start, stage: 'section', current: start.order.indexOf(section) };
      items.forEach((item, i) => { if (i % 3 !== 2) state = choose(state, item, i % 3 === 0 ? item.answer : (item.answer + 1) % 4); });
      const got = scoreSection(form, state, section), want = items.filter((item, i) => i % 3 === 0).reduce((sum, item) => sum + item.points, 0);
      assert.ok(want > 0 && want < 100, `${form.exam} ${section}: 섞인 답안`);
      assert.equal(got.points, want, `${form.exam} ${section}: 맞힌 문항의 배점 합`);
      assert.deepEqual([got.wrong.length, got.missed.length], [items.filter((item, i) => i % 3 === 1).length, items.filter((item, i) => i % 3 === 2).length], `${form.exam} ${section}: 틀린 문항과 비운 문항`);
    }
  }
});

test('채점: 영역마다 만점이 100점이고, 다 맞히면 100점, 다 틀리면 0점이다', () => {
  for (const form of Object.values(FORMS)) {
    const right = allAnswered(form, item => item.answer);
    const wrong = allAnswered(form, item => (item.answer + 1) % 4);
    for (const section of SECTION_ORDER[form.exam].filter(id => id !== 'writing')) {
      const top = scoreSection(form, right, section), low = scoreSection(form, wrong, section);
      assert.equal(top.max, 100, `${form.exam} ${section}: 만점`);
      assert.equal(top.points, 100);
      assert.equal(low.points, 0);
      assert.equal(low.wrong.length, itemsOf(form, section).length);
      const empty = scoreSection(form, newSession(form), section);
      assert.equal(empty.points, 0);
      assert.equal(empty.missed.length, itemsOf(form, section).length);
    }
  }
});

test('능력별 약점: 한 능력만 다 틀리면 그 능력이 가장 많이 놓친 능력이고, 세 문제 미만 푼 능력은 견주지 않는다', () => {
  const form = FORMS['topik-ii'];
  const items = itemsOf(form, 'reading');
  const skill = item => item.skillId.split('.').pop();
  const counts = new Map();
  for (const item of items) counts.set(skill(item), (counts.get(skill(item)) || 0) + 1);
  const target = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  let state = { ...newSession(form, { scope: 'reading' }), stage: 'section' };
  for (const item of items) state = choose(state, item, skill(item) === target ? (item.answer + 1) % 4 : item.answer);
  const w = weakness(form, state, 'reading');
  assert.deepEqual(w.weakest, [target]);
  assert.equal(w.rows.find(r => r.skill === target).correct, 0);
  assert.equal(w.allCorrect, false);
  const few = weakness(form, { ...state, answers: { [items[0].id]: items[0].answer } }, 'reading');
  assert.equal(few.nothingToCompare, true);
  assert.deepEqual(few.weakest, []);
});

test('자주 놓친 정보와 오답 노트: 고른 오답의 함정이 두 번 이상이면 모이고, 틀린 문항과 못 푼 문항을 나눈다', () => {
  const form = FORMS['topik-i'];
  const items = itemsOf(form, 'reading');
  let state = { ...newSession(form, { scope: 'reading' }), stage: 'section' };
  const trapItems = items.filter(item => item.traps.some(code => code === 'detail')).slice(0, 3);
  for (const item of trapItems) state = choose(state, item, item.traps.indexOf('detail'));
  const traps = missedTraps(form, state, ['reading']);
  assert.deepEqual(traps.find(row => row.code === 'detail'), { code: 'detail', count: trapItems.length });
  const notes = wrongNotes(form, state, ['reading']);
  assert.equal(notes.wrong.length, trapItems.length);
  assert.equal(notes.missed.length, items.length - trapItems.length);
});

test('쓰기 스스로 매기기: 다 최고 단계면 100점, 단계 점수는 영역 배점의 1 · 0.7 · 0.4 · 0.1배다', () => {
  const form = FORMS['topik-ii'];
  let state = newSession(form);
  state = { ...state, writing: Object.fromEntries(WRITING.map(item => [item.id, item.number <= 52 ? { a: '가', b: '나' } : { text: '글을 썼다.' }])) };
  for (const item of WRITING) state = setSelfScore(state, item, item.number <= 52 ? { a: 5, b: 5 } : { 0: 0, 1: 0, 2: 0 });
  assert.deepEqual(writingSelfScore(form, state), { points: 100, running: 100, started: 4, max: 100, scored: 4, total: 4 });
  assert.deepEqual([0, 1, 2, 3].map(level => levelPoints(26, level)), [26, 18, 10, 3]);
  const half = setSelfScore(state, WRITING[3], { 2: undefined });
  assert.equal(writingSelfScore(form, half).scored, 3, '영역 하나를 안 매기면 그 문항은 점수에 넣지 않는다');
  assert.ok(writingSelfScore(form, half).running > writingSelfScore(form, half).points, '매기는 화면의 합계는 고른 만큼 바로 오른다');
  const blank = setSelfScore(newSession(form), WRITING[0], { a: 5, b: 5 });
  assert.deepEqual(writingSelfScore(form, blank), { points: 0, running: 0, started: 0, max: 100, scored: 4, total: 4 }, '비운 답은 매길 것 없이 0점이다');
});

// ── 시계 · 영역 차례 ──
test('시계: 시작 전에는 흐르지 않고, 멈추면 굳고, 5분 남으면 알리고, 0이 되면 그 영역을 닫는다', () => {
  const form = FORMS['topik-i'];
  let state = newSession(form, { mode: 'real' });
  assert.equal(state.stage, 'guide');
  state = advance(advance(state));
  assert.equal(state.stage, 'section');
  const total = 40 * 60000;
  assert.equal(remainingMs(state.sections.listening, 999999), total, '시작 전에는 흐르지 않는다');
  state = startClock(state, 1000);
  assert.equal(startClock(state, 5000), state, '두 번 시작해도 같다');
  state = pauseClock(state, 61000);
  assert.equal(state.sections.listening.remainingMs, total - 60000);
  assert.equal(state.sections.listening.spentMs, 60000);
  assert.equal(remainingMs(state.sections.listening, 9e9), total - 60000, '멈춘 동안 흐르지 않는다');
  state = startClock(state, 100000);
  const warn = tick(state, 100000 + total - 60000 - WARN_MS);
  assert.equal(warn.warn, true);
  assert.equal(warn.expired, false);
  const end = tick(state, 100000 + total);
  assert.equal(end.expired, true);
  assert.equal(end.state.stage, 'closed');
  assert.equal(end.state.sections.listening.closedBy, 'time');
  assert.equal(end.state.sections.listening.remainingMs, 0);
  assert.equal(choose(end.state, itemsOf(form, 'listening')[0], 1), end.state, '닫힌 영역에는 표시할 수 없다');
});

test('제출은 두 번 눌러도 한 번이고, TOPIK II는 쓰기 뒤 쉬는 시간을 거쳐 읽기로, 끝에는 결과로 간다', () => {
  const form = FORMS['topik-ii'];
  let state = startClock(advance(advance(newSession(form, { mode: 'real' }))), 0);
  const once = submitSection(state, 1000);
  assert.equal(submitSection(once, 2000), once);
  assert.equal(once.sections.listening.closedBy, 'submit');
  state = advance(once);
  assert.deepEqual([currentSection(state), state.stage], ['writing', 'ready']);
  state = submitSection(startClock(advance(state), 0), 10);
  state = advance(state);
  assert.deepEqual([currentSection(state), state.stage], ['reading', 'break']);
  assert.equal(skipBreak(state).stage, 'ready');
  assert.equal(skipBreak(state).breakSkipped, true);
  state = submitSection(startClock(advance(skipBreak(state)), 0), 10);
  assert.equal(advance(state).stage, 'result');
});

test('연습은 시계가 없고, 고르면 바로 해설이 열리며, 쓰기 칸은 실전 영역이 열려 있을 때만 받는다', () => {
  const form = FORMS['topik-ii'];
  const practice = newSession(form, { mode: 'practice' });
  assert.equal(practice.stage, 'section');
  assert.equal(startClock(practice, 0), practice);
  assert.equal(tick(practice, 9e9).expired, false);
  const item = itemsOf(form, 'reading')[0];
  const chosen = choose(practice, item, 2);
  assert.equal(chosen.revealed[item.id], true);
  assert.equal(choose(chosen, item, 1), chosen, '해설이 열린 뒤에는 바꿀 수 없다');
  const real = advance(advance(newSession(form, { mode: 'real' })));
  assert.equal(setWriting(real, WRITING[0], { a: '가' }), real, '듣기 영역 중에는 쓰기 칸을 받지 않는다');
  const open = startClock(advance(advance(newSession(form, { scope: 'writing' }))), 0);
  const end = form.sections.find(x => x.id === 'writing').minutes * 60000;
  const first = setWriting(open, WRITING[0], { a: '가' }, 1000);
  assert.deepEqual(setWriting(first, WRITING[0], { b: '나' }, end - 1).writing[WRITING[0].id], { a: '가', b: '나' }, '마감 직전까지 앞서 쓴 칸에 이어 저장한다');
  assert.equal(setWriting(first, WRITING[0], { b: '나' }, end), first, '마감 시각부터는 받지 않는다');
});

test('안 푼 문제: 지금 번호 뒤에서 먼저 찾고, 없으면 앞에서 찾는다', () => {
  const form = FORMS['topik-i']; // 읽기는 31~70번
  const left = (...numbers) => itemsOf(form, 'reading').filter(item => !numbers.includes(item.number))
    .reduce((state, item) => choose(state, item, 0), { ...newSession(form, { scope: 'reading' }), stage: 'section' });
  assert.deepEqual(unanswered(left(33, 50), form, 'reading'), [33, 50]);
  assert.equal(nextUnanswered(left(33, 50), form, 'reading', 40), 50, '앞뒤에 다 있으면 뒤가 먼저다');
  assert.equal(nextUnanswered(left(33, 50), form, 'reading', 50), 33, '마지막 안 푼 문제에서는 앞으로 되돌아간다');
  assert.equal(nextUnanswered(left(33), form, 'reading', 40), 33);
  assert.equal(nextUnanswered(left(), form, 'reading', 40), null);
});

// ── 듣기 방송 ──
test('방송 계획은 듣기 번호를 한 번씩 차례로 덮고, 세트는 소리 하나로 묶는다', () => {
  for (const form of Object.values(FORMS)) {
    const plan = broadcastPlan(form);
    assert.deepEqual(plan.flatMap(unit => unit.numbers), itemsOf(form, 'listening').map(i => i.number));
    for (const unit of plan) {
      const items = unit.numbers.map(n => itemsOf(form, 'listening').find(i => i.number === n));
      assert.equal(new Set(items.map(i => i.set?.id ?? i.id)).size, 1, `${form.exam} ${unit.numbers}: 한 소리에 다른 문항`);
      // 재생 횟수는 문항 원천과 공식 규칙(TOPIK I 모두 두 번, TOPIK II 1~20번 한 번, 21~50번 두 번)에 맞는다.
      for (const item of items) assert.equal(unit.plays, item.audio?.plays, `${form.exam} ${item.number}: 원천의 재생 횟수`);
      assert.equal(unit.plays, form.exam === 'topik-i' || unit.numbers[0] >= 21 ? 2 : 1, `${form.exam} ${unit.numbers}: 공식 재생 횟수`);
    }
    const sets = plan.map(unit => itemsOf(form, 'listening').find(i => i.number === unit.numbers[0]).set?.id).filter(Boolean);
    assert.equal(new Set(sets).size, sets.length, `${form.exam}: 한 세트가 여러 소리로 나뉘었다`);
  }
});

test('방송 단계: 두 번 틀기 · 쉼 · 답할 틈 · 다음 소리, 끊기면 한 번만 다시, 시간이 끝나면 멈춘다', () => {
  const plan = [{ plays: 2, numbers: [1] }, { plays: 1, numbers: [2, 3] }];
  let b = { idx: 0, play: 0, phase: 'idle', retried: false, gapLeftMs: 0 };
  b = broadcastStep(b, plan, 'start');
  assert.deepEqual([b.phase, b.play], ['playing', 0]);
  const retry = broadcastStep(b, plan, 'error');
  assert.deepEqual([retry.phase, retry.play, retry.retried, retry.restart], ['playing', 0, true, 1]);
  assert.equal(broadcastStep(retry, plan, 'error').phase, 'replayGap', '두 번째로 끊기면 들려준 것으로 친다');
  b = broadcastStep(b, plan, 'ended');
  assert.deepEqual([b.phase, b.gapLeftMs], ['replayGap', REPLAY_GAP_MS]);
  b = broadcastStep(b, plan, 'gapDone');
  assert.deepEqual([b.phase, b.play], ['playing', 1]);
  b = broadcastStep(b, plan, 'ended');
  assert.deepEqual([b.phase, b.gapLeftMs], ['answerGap', ANSWER_GAP_MS]);
  b = broadcastStep(b, plan, 'gapDone');
  assert.deepEqual([b.idx, b.phase, b.play], [1, 'playing', 0]);
  b = broadcastStep(b, plan, 'ended');
  assert.deepEqual([b.phase, b.gapLeftMs], ['answerGap', ANSWER_GAP_MS * 2], '세트는 문항 수만큼 답할 틈');
  assert.equal(broadcastStep(b, plan, 'gapDone').phase, 'done');
  assert.equal(broadcastStep({ ...b, phase: 'playing' }, plan, 'timeUp').phase, 'done');
});

test('지금 문항은 새 묶음이 시작될 때만 옮기고, 다시 들려주거나 방송이 끝날 때는 학생이 보던 문항을 그대로 둔다', () => {
  const form = FORMS['topik-ii'], plan = broadcastPlan(form);
  const idx = plan.findIndex(unit => unit.numbers.length > 1 && unit.plays === 2);
  const [first, second] = plan[idx].numbers;
  const open = startClock(advance(advance(newSession(form))), 0);
  // number를 보던 학생이 쉼이 끝난 순간 보게 되는 문항
  const after = (number, broadcast) => roomTick(setFocus({ ...open, broadcast: { ...open.broadcast, gapLeftMs: 1, ...broadcast } }, 'listening', number), plan, 10, 0).state.focus.listening;
  const before = { idx: idx - 1, play: plan[idx - 1].plays - 1, phase: 'answerGap' }, again = { idx, phase: 'replayGap' }, last = { idx: plan.length - 1, phase: 'answerGap' };
  assert.equal(after(first - 1, before), first, '새 묶음이 시작되면 그 첫 문항으로');
  assert.equal(after(second, before), second, '미리 그 묶음을 보고 있었으면 그대로');
  assert.equal(after(second, again), second, '두 번째 문항을 풀던 중 다시 들려줘도 그대로');
  assert.equal(after(second + 1, again), second + 1, '다음 문항을 미리 읽던 중 다시 들려줘도 그대로');
  assert.equal(after(first, last), first, '방송이 끝나도 그대로');
});

test('듣기 방송이 구운 소리로도 합성 음성으로도 영역 시간 안에 끝난다(합성 음성은 한 줄 0.6초 + 1초에 네 글자로 어림)', () => {
  for (const form of Object.values(FORMS)) {
    const listening = itemsOf(form, 'listening');
    const baked = broadcastPlan(form);
    const synth = baked.map(unit => {
      const item = listening.find(i => i.number === unit.numbers[0]);
      const syllables = item.script.reduce((n, line) => n + [...line.text.replace(/\s/g, '')].length, 0);
      return { ...unit, seconds: syllables / 4 + item.script.length * 0.6 };
    });
    const minutes = form.sections.find(s => s.id === 'listening').minutes;
    for (const [name, plan] of [['합성 음성', synth], ['구운 소리', baked.map((unit, i) => ({ ...unit, seconds: unit.seconds ?? synth[i].seconds }))]]) {
      assert.ok(broadcastMs(plan) <= minutes * 60000, `${form.exam} ${name}: 방송 ${(broadcastMs(plan) / 60000).toFixed(1)}분 > ${minutes}분`);
    }
  }
});

test('듣기의 쉼과 영역 시간이 함께 끝나면 다음 소리를 틀지 않고 영역을 닫는다', () => {
  const form = FORMS['topik-i'], plan = broadcastPlan(form);
  const open = startClock(advance(advance(newSession(form))), 0);
  const state = { ...open, broadcast: { ...open.broadcast, phase: 'answerGap', gapLeftMs: 1000 } };
  const end = remainingMs(open.sections.listening, 0);
  const seen = beat => [beat.step, beat.state.stage, beat.state.broadcast.phase, beat.state.broadcast.idx];
  assert.deepEqual(seen(roomTick(state, plan, end, end - 1000)), [null, 'closed', 'done', 0]);
  assert.deepEqual(seen(roomTick(state, plan, end - 1, end - 1001)), ['play', 'section', 'playing', 1], '1ms라도 남았으면 다음 소리다');
  assert.equal(roomTick(state, plan, 5000, 4750).state.broadcast.gapLeftMs, 750, '쉼은 지난 시간만큼 준다');
  const last = { ...state, broadcast: { ...state.broadcast, idx: plan.length - 1 } };
  assert.deepEqual(seen(roomTick(last, plan, 5000, 4000)), ['done', 'section', 'done', plan.length - 1]);
});

// ── 저장 ──
test('저장과 되살리기: 흐르던 시계는 멈춘 채로 되살아나고, 시험지가 바뀌면 지우고, 깨진 기록은 버린다', () => {
  const form = FORMS['topik-i'];
  let state = startClock(advance(advance(newSession(form, { mode: 'real' }))), 0);
  state = choose(state, itemsOf(form, 'listening')[0], 2);
  const raw = serialize(state, 30000);
  const back = restore(raw, form);
  assert.equal(back.notice, null);
  assert.equal(back.state.sections.listening.runningSince, null);
  assert.equal(back.state.sections.listening.remainingMs, 40 * 60000 - 30000);
  assert.equal(back.state.answers[itemsOf(form, 'listening')[0].id], 2);
  assert.equal(restore(raw, { ...form, formHash: 'other' }).notice, 'mismatch');
  assert.equal(restore('{not json', form).notice, 'broken');
  const blocked = { getItem: () => { throw new Error('막힘'); } };
  assert.equal(recordBook(blocked).load(form, 'real').notice, 'blocked');
  const key = `${STORAGE_KEY}.topik-i`;
  for (const [record, notice] of [[raw.replace(form.formHash, 'other'), 'mismatch'], ['{"v":2}', 'broken']]) {
    const keep = { [`${key}.practice`]: 'ㄱ', [`${STORAGE_KEY}.topik-ii`]: 'ㄴ', [`${STORAGE_KEY}.lang`]: 'mn' };
    const { storage, data } = drawer({ ...keep, [key]: record });
    assert.deepEqual(recordBook(storage).load(form, 'real'), { state: null, notice });
    assert.deepEqual(Object.fromEntries(data), keep, `${notice}: 그 기록만 지운다`);
  }
  // 옛 시험지의 기록을 읽은 바로 뒤에 다른 창이 적은 답은 지우지도, 읽은 것으로 치지도 않는다.
  for (const [old, notice] of [[raw.replace(form.formHash, 'other'), 'mismatch'], [raw, null]]) {
    const { storage, data } = drawer({ [key]: old }), fresh = serialize(choose(state, itemsOf(form, 'listening')[1], 3), 0);
    const slow = recordBook({ ...storage, getItem(name) { const value = storage.getItem(name); if (value === old) data.set(key, fresh); return value; } });
    assert.equal(slow.load(form, 'real').notice, notice);
    assert.deepEqual([slow.save(state, 0), data.get(key)], ['changed', fresh], String(notice));
  }
});

test('시험지 지문(formHash)은 문항 하나만 바뀌어도 달라지고, 옛 지문으로 저장한 기록은 불일치로 본다', () => {
  const form = FORMS['topik-i'], first = form.items[0];
  const bent = PARTS.map(({ name, data }) => ({ name, data: { ...data, items: data.items.map(item => (item.id === first.id ? { ...item, explanation: { ...item.explanation, ko: `${item.explanation.ko} 덧붙임` } } : item)) } }));
  const other = buildForm('topik-i', bent);
  assert.notEqual(other.formHash, form.formHash);
  assert.equal(buildForm('topik-i', PARTS).formHash, form.formHash, '같은 원천으로 다시 지으면 지문도 같다');
  const raw = serialize(choose(startClock(advance(advance(newSession(form))), 0), itemsOf(form, 'listening')[0], 2), 0);
  assert.deepEqual([restore(raw, form).notice, restore(raw, other).notice], [null, 'mismatch']);
});

// 서랍 하나(localStorage 흉내).
function drawer(start = {}) {
  const data = new Map(Object.entries(start));
  return { data, storage: { getItem: key => data.get(key) ?? null, setItem: (key, value) => { data.set(key, String(value)); }, removeItem: key => { data.delete(key); } } };
}

test('시험의 모든 단계와 연습은 저장했다 열어도 그대로고, 차례 · 시계 · 답 칸 · 방송 자리가 어긋난 저장본은 깨진 기록이다', () => {
  for (const form of Object.values(FORMS)) {
    for (const scope of ['all', ...SECTION_ORDER[form.exam]]) {
      const through = [newSession(form, { scope, mode: 'practice' }), newSession(form, { scope })];
      // 한 번 넘길 때마다 단계나 영역이 앞으로 가야 하고, 영역 수에 맞는 횟수 안에 결과에 닿아야 한다.
      for (let state = through[1], steps = 0; state.stage !== 'result'; through.push(state)) {
        assert.ok((steps += 1) <= 4 + 3 * state.order.length, `${form.exam} ${scope}: 결과에 닿지 못한다(${state.stage})`);
        const next = state.stage === 'section' ? submitSection(startClock(state, 0), 10) : advance(state);
        assert.ok(next.stage !== state.stage || next.current !== state.current, `${form.exam} ${scope}: ${state.stage}에서 앞으로 가지 않는다`);
        state = next;
      }
      for (const state of through) assert.deepEqual(restore(serialize(state, 10), form), { state: JSON.parse(serialize(state, 10)), notice: null }, `${form.exam} ${scope} ${state.mode} ${state.stage}`);
    }
  }
  const form = FORMS['topik-ii'];
  const good = serialize(startClock(advance(advance(newSession(form, { scope: 'listening' }))), 0), 10);
  for (const [what, bend] of [
    ['없는 영역을 가리킨다', value => { value.current = 1; }],
    ['다른 영역의 차례다', value => { value.order = ['reading']; }],
    ['남은 시간이 없다', value => { delete value.sections.listening.remainingMs; }],
    ['시험장인데 닫힌 영역이다', value => { value.sections.listening.closed = true; }],
    ['답 칸이 없다', value => { value.answers = null; }],
    ['없는 단계다', value => { value.stage = 'lobby'; }],
    ['없는 소리를 가리킨다', value => { value.broadcast.idx = 999; }],
  ]) {
    const value = JSON.parse(good);
    bend(value);
    assert.equal(restore(JSON.stringify(value), form).notice, 'broken', what);
  }
});

test('기록장: 실전과 연습은 따로 남고, 다른 창이 바꾼 기록은 덮어쓰지도 지우지도 않는다', () => {
  const form = FORMS['topik-i'], item = itemsOf(form, 'listening')[0];
  const { storage, data } = drawer({ [`${STORAGE_KEY}.topik-i.owner`]: 'a.1' });
  const a = recordBook(storage), b = recordBook(storage);
  const real = choose(advance(advance(newSession(form))), item, 2), practice = newSession(form, { mode: 'practice' });
  assert.deepEqual([a.save(real, 0), a.remove('topik-i', 'practice'), a.save(practice, 0)], ['saved', true, 'saved']);
  assert.equal(a.load(form, 'real').state.answers[item.id], 2, '연습을 시작해도 실전 답안은 그대로다');
  assert.deepEqual([b.peek('topik-i', 'real'), b.peek('topik-i', 'practice'), b.peek('topik-ii', 'real')], ['open', 'open', null]);

  const result = { ...submitSection(startClock(real, 0), 10), stage: 'result' };
  a.save({ ...real, ...result, current: 1, sections: { ...result.sections, reading: { ...result.sections.reading, closed: true } } }, 0);
  assert.equal(b.remove('topik-i', 'real'), false, '화면이 보여 준 미완료 기록이 아니면 지우지 않는다');
  assert.equal(b.save(real, 0), 'changed', '옛 답으로 덮지도 않는다');
  assert.equal(b.peek('topik-i', 'real'), 'result', '첫 화면을 다시 그리면 지금 기록을 본다');
  assert.equal(b.remove('topik-i', 'real'), true);
  assert.deepEqual([a.save(real, 0), a.load(form, 'real').state], ['changed', null], '지운 기록은 멈춘 창에서 되살아나지 않는다');
  assert.deepEqual([a.save(newSession(form), 0), b.remove('topik-i', 'real')], ['saved', true], '그사이 생겼어도 답이 하나도 없는 기록은 지우고 새로 시작한다');

  data.clear();
  assert.equal(b.save(practice, 0), 'saved', '사이트 자료를 통째로 지운 뒤에는 이어서 적는다');
  const full = { ...storage, setItem() { throw new Error('가득 참'); } };
  assert.equal(recordBook(full).save(newSession(FORMS['topik-ii']), 0), 'blocked');
});

test('기록장: 쓰기 빈칸과 본문에 적은 글을 저장했다 열면 적은 그대로다', () => {
  const form = FORMS['topik-ii'], [w51, , w53] = itemsOf(form, 'writing');
  const { storage } = drawer();
  let state = startClock(advance(advance(newSession(form, { scope: 'writing' }))), 0);
  const blanks = Object.fromEntries(w51.blanks.map((blank, i) => [blank.id, `빈칸 ${i + 1}에 쓴 말입니다.`]));
  const body = '첫 문단입니다.\n둘째 문단: 줄을 바꿔 썼다.';
  state = setWriting(setWriting(state, w51, blanks), w53, { text: body });
  assert.equal(recordBook(storage).save(state, 0), 'saved');
  const back = recordBook(storage).load(form, 'real').state;
  assert.deepEqual(w51.blanks.map(blank => back.writing[w51.id]?.[blank.id]), Object.values(blanks), '51번 빈칸');
  assert.equal(back.writing[w53.id]?.text, body, '53번 본문');
});

test('기록장: 다른 창이 답을 비운 채 끝낸 결과는 이 창이 앞서 본 풀던 기록을 지우려 해도 남는다', () => {
  const form = FORMS['topik-i'];
  const { storage } = drawer();
  const a = recordBook(storage), b = recordBook(storage);
  const open = advance(advance(newSession(form)));
  assert.equal(b.save(open, 0), 'saved');
  assert.equal(a.peek('topik-i', 'real'), 'open');
  assert.equal(b.save({ ...submitSection(startClock(open, 0), 10), stage: 'result' }, 0), 'saved');
  assert.equal(a.remove('topik-i', 'real'), false, '답이 비었어도 끝낸 결과는 지우지 않는다');
  assert.equal(a.peek('topik-i', 'real'), 'result');
});

// ── 창이 여럿일 때 ──
// 잠금(Web Locks)의 네 가지를 흉내 낸다: 차례로 기다리기, ifAvailable, signal, steal(빼앗긴 창은 그 소식을 조금 늦게 듣는다).
function fakeLocks() {
  const holders = new Map(), queue = [];
  const next = name => {
    if (holders.has(name)) return;
    const i = queue.findIndex(wait => wait.name === name);
    if (i >= 0) queue.splice(i, 1)[0].grant();
  };
  return {
    request: (name, { ifAvailable, signal, steal } = {}, job) => new Promise((resolve, reject) => {
      // 이미 취소된 요청은 대기열이나 주인을 바꾸기 전에 거절한다.
      if (signal?.aborted) { reject(signal.reason); return; }
      const grant = () => {
        const me = { reject };
        holders.set(name, me);
        setImmediate(async () => {
          try { resolve(await job({ name })); } catch (error) { reject(error); }
          if (holders.get(name) === me) { holders.delete(name); next(name); }
        });
      };
      if (steal) { setTimeout(holders.get(name)?.reject ?? (() => {}), 50, new DOMException('빼앗겼다', 'AbortError')); grant(); return; }
      if (!holders.has(name)) { grant(); return; }
      if (ifAvailable) { setImmediate(async () => { try { resolve(await job(null)); } catch (error) { reject(error); } }); return; }
      const wait = { name, grant };
      queue.push(wait);
      signal?.addEventListener('abort', () => { if (queue.includes(wait)) { queue.splice(queue.indexOf(wait), 1); reject(signal.reason); } });
    }),
  };
}

// 같은 브라우저의 창들: 저장소와 잠금을 나눠 쓴다. 값이 실제로 바뀌면 적은 창을 뺀 나머지 가운데 얼어 있지 않은 창에 storage 사건이 간다.
function browser(locks, { waitMs = 40, settleMs = 60 } = {}) {
  const windows = [], { data, storage } = drawer(), clock = { now: 0 };
  const open = tab => {
    const w = { state: null, frozen: false, left: [] };
    const write = job => (key, value) => {
      const before = data.get(key);
      job(key, value);
      if (data.get(key) !== before) setImmediate(() => windows.forEach(other => { if (other !== w && !other.frozen) other.seat.heard(); }));
    };
    const mine = { getItem: storage.getItem, setItem: write(storage.setItem), removeItem: write(storage.removeItem) };
    w.book = recordBook(mine);
    w.seat = createSeat({ tab, storage: mine, locks, waitMs, settleMs, now: () => clock.now, onLeave: (exam, { last }) => { w.left.push(last); if (last && w.state) w.book.save(w.state, 0); } });
    // 화면이 늘 하듯 자리를 확인한 뒤에만 적는다.
    w.save = () => (w.seat.keep(w.state.exam) ? w.book.save(w.state, 0) : 'out');
    windows.push(w);
    return w;
  };
  return { open, clock };
}

// 잠금 흉내가 실제 잠금(Node의 navigator.locks)과 같게 답하는지 같은 입력으로 견준다.
for (const [name, makeLocks] of [['흉내', fakeLocks], ...(globalThis.navigator?.locks ? [['Node', () => globalThis.navigator.locks]] : [])]) {
  test(`잠금 ${name}: 신호 없이 기다리는 요청은 차례가 오면 돌고, 잡지 못한 ifAvailable 콜백의 오류는 요청의 거절이 되고, 이미 취소된 요청은 콜백 없이 거절된다`, async () => {
    const locks = makeLocks(), key = `topik-mock-test-${name}-${process.pid}-${Date.now()}`, ran = [];
    let free, first;
    await new Promise(held => { first = locks.request(key, {}, () => new Promise(done => { free = done; held(); })); });
    const second = locks.request(key, {}, async () => { ran.push('second'); return 2; });
    await assert.rejects(locks.request(key, { ifAvailable: true }, lock => { throw new Error(`잡지 못함 ${lock}`); }), /잡지 못함 null/);
    free(1);
    assert.deepEqual([await first, await second, ran], [1, 2, ['second']]);
    const stop = new AbortController();
    stop.abort();
    let called = false;
    await assert.rejects(locks.request(`${key}.b`, { signal: stop.signal }, () => { called = true; }), { name: 'AbortError' });
    assert.equal(called, false);
  });
}

test('창 둘, 잠금이 있는 브라우저: 앞 창이 새 창의 기다림 안에서 늦게 들어도 잠금을 쥔 동안이면 마지막 답까지 저장하고 비킨다', async () => {
  const form = FORMS['topik-i'], exam = form.exam, [one] = itemsOf(form, 'listening');
  const { open, clock } = browser(fakeLocks(), { waitMs: 600, settleMs: 300 });
  const a = open('a'), b = open('b');
  assert.equal(await a.seat.take(exam), true);
  a.state = newSession(form, { mode: 'practice' });
  assert.equal(a.save(), 'saved');
  a.state = choose(a.state, one, 2); // 아직 저장하지 않은 답
  a.frozen = true;
  const taking = b.seat.take(exam);
  await new Promise(done => { setImmediate(done); }); // 부름은 갔지만 앞 창은 바빠 아직 듣지 못했다
  clock.now += 200;
  a.frozen = false;
  a.seat.heard();
  assert.equal(await taking, true);
  assert.equal(a.left.at(-1), true, '0.2초 늦게 들었어도 새 창이 잠금을 기다리는 중이라 마지막 답을 저장한다');
  assert.equal(b.book.load(form, 'practice').state.answers[one.id], 2);
});

for (const [name, makeLocks] of [['잠금(Web Locks)이 있는 브라우저', fakeLocks], ['잠금이 없는 브라우저', () => null]]) {
  test(`창 둘, ${name}: 주인은 늘 하나고, 새 창은 앞 창의 마지막 답까지 읽으며, 얼어 있던 창은 깨어나도 적지 못한다`, async () => {
    const form = FORMS['topik-i'], exam = form.exam, [one, two, three] = itemsOf(form, 'listening');
    const { open, clock } = browser(makeLocks());
    const a = open('a'), b = open('b'), c = open('c');
    const owners = () => [a, b, c].filter(w => w.seat.keep(exam));

    assert.equal((await Promise.all([a.seat.take(exam), b.seat.take(exam)])).filter(Boolean).length, 1, '동시에 열어도 한 창만 연다');
    assert.equal(owners().length, 1);

    assert.equal(await a.seat.take(exam), true);
    assert.deepEqual(owners(), [a]);
    a.state = newSession(form, { mode: 'practice' });
    assert.equal(a.save(), 'saved');
    a.state = choose(a.state, one, 2); // 아직 저장하지 않은 답

    assert.equal(await b.seat.take(exam), true);
    assert.deepEqual([owners(), a.left.at(-1)], [[b], true]);
    b.state = b.book.load(form, 'practice').state;
    assert.equal(b.state.answers[one.id], 2, '앞 창이 마지막 답까지 저장하고 비켰다');

    b.frozen = true; // 얼어 있는 창은 부름을 듣지 못한다
    b.state = choose(b.state, two, 1);
    assert.equal(await c.seat.take(exam), true);
    c.state = c.book.load(form, 'practice').state;
    // 새 창이 저장본을 읽고 아직 한 번도 적지 않았을 때, 깨어난 창이 미뤄 둔 저장을 한다.
    clock.now += 1000;
    b.frozen = false;
    assert.deepEqual([b.save(), b.left.at(-1)], ['out', false], '깨어난 창은 제 자리가 아님을 알고 적지 않는다');
    assert.deepEqual(owners(), [c]);
    c.state = choose(c.state, three, 3);
    assert.equal(c.save(), 'saved');
    assert.deepEqual(Object.keys(c.book.load(form, 'practice').state.answers), [one.id, three.id], '얼어 있던 창의 옛 답이 새 답을 덮지 않았다');
  });
}

// ── 원고지 ──
test('결과의 「자주 놓친 정보」 횟수는 문항 번호와 다른 말이고, 숫자만 따로 감쌀 때도 영어 단수 · 복수가 맞다', () => {
  assert.notEqual(t('ko', 'result.trapCount', { n: 3 }), t('ko', 'result.question', { n: 3 }));
  assert.deepEqual([1, 2].map(count => t('en', 'result.trapCount', { n: '#', count })), ['# time', '# times']);
  assert.equal(t('en', 'result.trapCount', { n: 1 }), '1 time');
});

test('원고지 칸: 문단 첫 칸 비움, 띄어쓰기 한 칸, 숫자 · 영문 소문자 두 자 한 칸, 줄 첫 마침표는 윗줄 끝 칸', () => {
  assert.equal(cellsOf('가나'), 3);
  assert.equal(cellsOf('가 나'), 4);
  assert.deepEqual(['갔다. 그', '비, 눈', '때: 밤'].map(text => cellsOf(text)), [5, 4, 4], '마침표 · 쉼표 · 쌍점 뒤는 비우지 않고 이어 쓴다(국립국제교육원 「원고지 사용법」)');
  assert.deepEqual(['왜? 그', '와! 또'].map(text => cellsOf(text)), [5, 5], '물음표와 느낌표 뒤는 한 칸 비운다');
  assert.equal(cellsOf('2025년'), 4, '숫자 두 자가 한 칸');
  assert.equal(cellsOf('abc'), 3, '영문 소문자 두 자가 한 칸');
  assert.equal(cellsOf('첫 문단\n둘째'), 25 + 3, '새 문단은 새 줄 첫 칸을 비운다');
  const colon = manuscript('이 문제에는 두 가지 원인이 있다고 판단한다: 첫째');
  assert.deepEqual([colon.used, colon.cells.find(cell => cell.row === 0 && cell.col === 24)?.text], [27, '다:'], '줄 첫머리에 올 쌍점도 윗줄 끝 칸에 함께 쓴다');
  assert.deepEqual(['가―나', '가—나'].map(text => cellsOf(text)), [5, 5], '줄표는 두 칸');
  const dash = manuscript(`${'가'.repeat(23)}―나`);
  assert.deepEqual(dash.cells.filter(cell => /^dash/.test(cell.kind)).map(cell => [cell.row, cell.col, cell.kind]), [[1, 0, 'dash'], [1, 1, 'dash-end']], '한 칸만 남은 줄에서는 다음 줄에서 두 칸을 긋는다');
  assert.deepEqual(manuscript('가—나').cells.filter(cell => /^dash/.test(cell.kind)).map(cell => [cell.kind, cell.text]), [['dash', '—'], ['dash-end', '']], '줄표 하나는 두 칸에 걸친 선 하나로 그린다(글자는 앞 칸에만)');
  const hung = manuscript(`(${'가'.repeat(21)}—)`).cells.at(-1);
  assert.deepEqual([hung.col, hung.kind, hung.text, hung.hang], [24, 'dash-end', ')', true], '줄 끝 줄표 뒤의 닫는 괄호는 줄표 뒤 칸에 매달리고, 화면은 그 칸에서 선을 괄호 앞에서 끊는다');
  const line = '가'.repeat(24) + '.';
  const sheet = manuscript(line);
  assert.equal(sheet.used, 25);
  const hang = manuscript('가'.repeat(23) + '나.');
  assert.equal(hang.rows, 1, '줄 첫머리에 올 마침표는 윗줄 끝 칸에 함께 쓴다');
  assert.equal(hang.cells.at(-1).text, '나.');
  for (const [left, right] of ['《》', '〈〉', '「」', '{}']) {
    assert.equal(cellsOf(`${left}한국에서 처음 만난 사람들과 보낸 어느 날${right}`), 25, `${right}도 줄 끝 칸에 함께 쓴다`);
  }
  assert.deepEqual(marks(12).map(m => [m.row, m.value]), [[1, 50], [3, 100], [5, 150], [7, 200], [9, 250], [11, 300]]);
  assert.equal(sheetRows(0, 300), 12);
  assert.equal(sheetRows(320, 300), 13);
  const item53 = WRITING[2];
  const short = checkMockWriting(item53, '아침 식사를 하는 사람이 줄었다.');
  assert.ok(short.items.some(e => e.id === 'short' && e.far), '분량이 절반도 안 되면 짚는다');
});

// ── 화면 글 ──
test('화면 글: 모든 열쇠가 세 언어로 있고, 급수 · 합격 · 등수 · 연속 같은 말과 가운뎃점 · 줄표가 없다', () => {
  for (const [key, entry] of Object.entries(COPY)) {
    for (const lang of LANGS) {
      for (const n of [1, 2]) {
        const value = entry[lang], text = value && typeof value === 'object' ? value[n === 1 ? 'one' : 'other'] : value;
        assert.ok(typeof text === 'string' && text.trim(), `${key}.${lang}가 비었다(${n}개일 때)`);
        assert.equal(t(lang, key, { n }), text.replaceAll('{n}', n), `${key}.${lang}: ${n}개일 때의 글`);
        assert.ok(!BANNED_UI[lang].test(text), `${key}.${lang}: 「${String(text).match(BANNED_UI[lang])?.[0]}」`);
        assert.ok(!/[·—]/.test(text), `${key}.${lang}: 가운뎃점 · 줄표`);
        if (key.startsWith('practice.')) assert.ok(!PRACTICE_BANNED[lang].test(text), `${key}.${lang}: 연습 화면에 시간 · 점수`);
      }
    }
  }
  assert.deepEqual([1, 2].map(n => t('en', 'entry.items', { n })), ['1 question', '2 questions']);
});

test('화면 코드가 부르는 글 열쇠가 모두 있다', () => {
  // 어떻게 부르든(줄바꿈, 조건식, 변수) 코드에 적힌 「갈래.이름」 글자는 모두 화면 글에 있어야 한다.
  const families = Object.keys(COPY).map(key => key.split('.')[0]);
  const missing = code => [...code.matchAll(/(['"`])(([a-z]+)\.[\w.]+)\1/g)].filter(([, , key, family]) => families.includes(family) && !(key in COPY)).map(([, , key]) => key);
  for (const name of ['app.mjs', 'exam.mjs', 'card.mjs']) assert.deepEqual(missing(fs.readFileSync(path.join(MOCK, 'src', name), 'utf8')), [], name);
  assert.deepEqual(missing("T(\n  'entry.gone', { n })\nT(a(b) ? 'entry.lost' : 'entry.resume')"), ['entry.gone', 'entry.lost']);
  // T(…)에 넘기는 글자는 갈래 이름을 잘못 써도 걸린다: 괄호 안의 「낱말.낱말」 글자를 모두 화면 글과 대 본다.
  const passed = code => [...code.matchAll(/\bT\(/g)].flatMap(({ index }) => {
    let depth = 0, end = index + 1;
    for (; end < code.length; end++) { if (code[end] === '(') depth += 1; else if (code[end] === ')' && (depth -= 1) === 0) break; }
    return [...code.slice(index + 2, end).matchAll(/(['"`])([a-z]\w*\.[\w.]+)\1/g)].map(([, , key]) => key);
  });
  const unknown = code => passed(code).filter(key => !(key in COPY));
  for (const name of ['app.mjs', 'exam.mjs', 'card.mjs']) assert.deepEqual(unknown(fs.readFileSync(path.join(MOCK, 'src', name), 'utf8')), [], `${name}: T(…)의 열쇠`);
  assert.deepEqual(unknown("T('entyr.resume')\nT(\n  a(b) ? 'reslut.lead' : 'entry.resume', { n: f(x) })"), ['entyr.resume', 'reslut.lead']);
  for (const family of ['section.listening', 'section.reading', 'section.writing', 'notice.noVoice', 'notice.blocked', 'notice.mismatch', 'notice.broken', 'notice.otherTab', 'notice.gone', 'notice.changed']) assert.ok(family in COPY, family);
  for (const item of CHOICE) {
    assert.ok(`skill.${item.skillId.split('.').pop()}` in COPY, `${item.id}: 능력 이름 글`);
    for (const code of item.traps.filter(Boolean)) assert.ok(`trap.${code}` in COPY, `${item.id}: 함정 이름 글 ${code}`);
  }
});

// ── CSP ──
test('엄격한 CSP: 화면 원천에 innerHTML류 · style 속성 · 인라인 스크립트 · 바깥 주소가 없다', () => {
  assert.deepEqual(cspCheck(path.join(MOCK, 'src')), []);
  const html = fs.readFileSync(path.join(MOCK, 'src', 'index.html'), 'utf8');
  assert.match(html, /default-src 'none'; script-src 'self'; style-src 'self'/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topik-mock-csp-'));
  try {
    fs.writeFileSync(path.join(dir, 'index.html'), html.replace(`content="${CSP}"`, `content="${CSP.replace("style-src 'self'", "style-src 'self' https:")}"`));
    fs.writeFileSync(path.join(dir, 'a.css'), "@font-face { src: url(//example.invalid/f.woff2); }\n.x { background: url('fonts/ok.png'); }\n");
    const problems = cspCheck(dir);
    assert.ok(problems.some(p => p.startsWith('index.html: CSP')), 'CSP를 넓히면 걸린다');
    assert.ok(problems.some(p => p.startsWith('a.css:1')), '프로토콜 상대 url()도 걸린다');
    assert.ok(!problems.some(p => p.startsWith('a.css:2')), '상대 경로 url()은 지나간다');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ── 성적표 카드 · 공개 쪽 알림 · 방문 측정 자리(12-09 흑백 개편) ──
// 브라우저 없이 배치를 재는 넉넉한 가짜 자: 한글 1em, 키릴 0.64em, 그 밖 0.6em에 굵기와 자간을 곱한다(실제 글꼴보다 넓게 잡는다).
const wideMeasure = (text, f) => [...String(text)].reduce((sum, ch) => sum + (/[가-힣]/.test(ch) ? 1 : /[\u0400-\u04FF]/.test(ch) ? 0.64 : /\s/.test(ch) ? 0.3 : 0.6), 0)
  * f.size * (1 + (f.weight - 400) / 1600) * (1 + (f.spacing || 0));
const CARD_SAMPLES = [
  { exam: 'topik-ii', rows: [{ section: 'listening', period: 1, points: 72, max: 100 }, { section: 'reading', period: 2, points: 64, max: 100 }], self: { points: 58, max: 100 }, weakSkill: 'inference' },
  { exam: 'topik-i', rows: [{ section: 'listening', period: 1, points: 100, max: 100 }, { section: 'reading', period: 1, points: 88, max: 100 }] },
  { exam: 'topik-ii', rows: [{ section: 'listening', period: 1, skipped: true }, { section: 'reading', period: 2, points: 46, max: 100 }], weakSkill: 'structure' },
  { exam: 'topik-ii', rows: [], self: { points: 40, max: 100 } },
  // 긴 능력 이름(영어 · 몽골어에서 가장 긴 셋)과 줄이 가장 빽빽한 카드
  { exam: 'topik-ii', rows: [{ section: 'listening', period: 1, points: 100, max: 100 }, { section: 'reading', period: 2, points: 100, max: 100 }], self: { points: 100, max: 100 }, weakSkill: 'attitude' },
  { exam: 'topik-i', rows: [{ section: 'listening', period: 1, points: 4, max: 100 }, { section: 'reading', period: 1, points: 0, max: 100 }], weakSkill: 'response' },
  { exam: 'topik-ii', rows: [{ section: 'listening', period: 1, skipped: true }, { section: 'reading', period: 2, skipped: true }], self: { points: 12, max: 100 }, weakSkill: 'negation' },
];
test('성적표 카드는 1080x1350이고, 세 말 모두 글이 안쪽 여백을 넘지 않고 바닥 글과 겹치지 않으며 사람 정보는 싣지 않는다', () => {
  assert.deepEqual(CARD, { width: 1080, height: 1350 });
  for (const lang of LANGS) {
    for (const sample of CARD_SAMPLES) {
      const model = cardModel(lang, sample);
      assert.deepEqual(Object.keys(model).sort(), ['exam', 'lang', 'note', 'rows', 'self', 'title', 'weak'], '시험 이름 · 점수 · 약점 · 안내 글만');
      const { width, height, ops } = layoutCard(model, wideMeasure);
      assert.deepEqual([width, height], [1080, 1350]);
      const lines = ops.filter(op => op.type === 'line'), foot = lines[lines.length - 1], footAt = ops.indexOf(foot);
      const texts = ops.filter(op => op.type === 'text');
      const box = op => { const w = Math.min(wideMeasure(op.text, op.font), op.maxWidth ?? Infinity); return op.align === 'right' ? [op.x - w, op.x] : [op.x, op.x + w]; };
      for (const op of texts) {
        // 캔버스의 maxWidth는 글을 옆으로 눌러 맞추므로, 실제 폭이 그 자리보다 15% 넘게 길면 글자가 일그러진다.
        const real = wideMeasure(op.text, op.font), [left] = box(op), w = Math.min(real, op.maxWidth ?? Infinity);
        const where = `${lang} ${sample.exam} 「${op.text}」`;
        if (op.maxWidth) assert.ok(real <= op.maxWidth / 0.85, `${where}이 ${Math.round(real)}px인데 자리는 ${Math.round(op.maxWidth)}px라 많이 눌린다`);
        // 같은 줄에서 왼쪽 글과 오른쪽 끝에 맞춘 점수가 겹치지 않는다.
        for (const other of texts) {
          if (other === op || op.align === 'right' || other.align !== 'right' || Math.abs(other.y - op.y) > 60) continue;
          assert.ok(box(op)[1] + 8 <= box(other)[0], `${where}이 같은 줄의 「${other.text}」와 겹친다`);
        }
        assert.ok(left >= 96 - 6 && left + w <= 1080 - 96 + 1, `${where} 가로 ${Math.round(left)}~${Math.round(left + w)}`);
        assert.ok(op.y - op.font.size * 0.8 >= 96 && op.y <= 1350 - 96, `${where} 세로 ${op.y}`);
        if (ops.indexOf(op) < footAt) assert.ok(op.y + op.font.size * 0.25 <= foot.y, `${where}이 바닥 글 줄(${foot.y})까지 내려왔다: ${op.y}`);
      }
      assert.ok(model.rows.every(row => row.skipped || Number.isInteger(row.points)), lang);
    }
  }
  assert.equal(cardModel('ko', CARD_SAMPLES[2]).rows[0].skipped, true, '건너뛴 영역은 점수 없이');
  assert.equal(cardModel('en', CARD_SAMPLES[0]).weak.name, t('en', 'skill.inference'));
});

test('링크 미리 보기 그림은 1200x630이고 세 말 모두 안쪽 여백 안에 든다', () => {
  assert.deepEqual(OG, { width: 1200, height: 630 });
  for (const lang of LANGS) {
    const { ops } = layoutOg(ogModel(lang), wideMeasure);
    for (const op of ops.filter(op => op.type === 'text')) {
      const w = wideMeasure(op.text, op.font), left = op.align === 'right' ? op.x - w : op.x;
      assert.ok(left >= 72 - 6 && left + w <= 1200 - 72 + 1 && op.y <= 630 - 72, `${lang} 「${op.text}」`);
    }
  }
  assert.deepEqual(pngSize(fs.readFileSync(path.join(MOCK, 'src', 'og.png'))), { width: 1200, height: 630 });
});

test('첫 쪽은 링크 미리 보기 · 대표 주소 · 파비콘(PNG 먼저, SVG 다음) · 구조화 자료를 갖추고 주소는 synk.im 공개 자리만 쓴다', () => {
  const html = fs.readFileSync(path.join(MOCK, 'src', 'index.html'), 'utf8');
  const meta = name => html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`))?.[1];
  const HOME = 'https://synk.im/korean/topik-mock/';
  assert.equal(meta('og:url'), HOME);
  assert.equal(meta('og:image'), `${HOME}og.png`);
  assert.equal(meta('twitter:image'), `${HOME}og.png`);
  assert.deepEqual([meta('og:image:width'), meta('og:image:height'), meta('twitter:card')], ['1200', '630', 'summary_large_image']);
  assert.equal(meta('og:title'), t('ko', 'app.title'));
  assert.match(html, new RegExp(`<link rel="canonical" href="${HOME}">`));
  assert.deepEqual([...html.matchAll(/<link rel="icon" href="([^"]+)" type="([^"]+)"/g)].map(m => [m[1], m[2]]), [['brand/favicon-32.png', 'image/png'], ['brand/favicon.svg', 'image/svg+xml']]);
  assert.match(html, /<link rel="apple-touch-icon" href="brand\/apple-touch-icon\.png"/);
  assert.doesNotMatch(html, /href="icon\.svg"/, '옛 아이콘은 걷어냈다');
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const app = ld['@graph'].find(node => node['@type'] === 'WebApplication');
  assert.deepEqual([app.url, app.name, app.inLanguage, app.isAccessibleForFree], [HOME, t('ko', 'app.title'), LANGS, true]);
});

test('방문 측정 핵심 행동(topik_mock_complete)은 실전 결과가 처음 열리는 한 곳에서만 부르고, 앱은 서버로 보내지 않는다', () => {
  const code = fs.readFileSync(path.join(MOCK, 'src', 'app.mjs'), 'utf8');
  assert.match(code, /const CORE_ACTION = 'topik_mock_complete';/);
  assert.match(code, /^function markComplete\(\) \{\r?\n {2}window\.dispatchEvent\(new CustomEvent\('synk:core-action'/m);
  assert.equal(code.match(/\bmarkComplete\(\)/g).length, 2, '정의 하나와 부르는 곳 하나');
  // 다른 창에 자리를 내준 창(ui.paused)에서는 부르지 않는다(Fable 12-10). 앱 안 모드(EMBED)도 부르지 않는다: 앱은 /world/에서 따로 세고,
  // 앱의 틀이 여는 embed.html에는 방문 셈이 없다(12-18, 앱 안에서 푼 회가 웹 시험장의 완주로 세지 않게).
  assert.match(code, /if \(last && !ui\.paused && !EMBED && ui\.state\?\.stage === 'result' && ui\.state\.mode === 'real'\) markComplete\(\);/);
  for (const name of ['app.mjs', 'card.mjs']) assert.doesNotMatch(fs.readFileSync(path.join(MOCK, 'src', name), 'utf8'), /\bfetch\(\s*['"`]http|sendBeacon|XMLHttpRequest/, name);
});

// ── 검수 반영 되돌림 시험(topik-mock-code-r1 · topik-mock-screen-r1) ──
test('시간이 0이 된 뒤에는 다음 시계 점검 전이라도 답을 받지 않고, 그때 누른 제출은 시간 끝으로 닫힌다(GB2)', () => {
  const form = FORMS['topik-i'];
  let state = advance(advance(newSession(form, { mode: 'real', scope: 'reading' })));
  state = startClock(state, 0);
  const item = itemsOf(form, 'reading')[0];
  const end = form.sections.find(x => x.id === 'reading').minutes * 60000;
  assert.equal(choose(state, item, 1, end - 1).answers[item.id], 1);
  assert.equal(choose(state, item, 1, end + 1), state, '만료 1ms 뒤의 선택은 받지 않는다');
  assert.equal(submitSection(state, end + 1).sections.reading.closedBy, 'time');
  assert.equal(submitSection(state, end - 1).sections.reading.closedBy, 'submit');
  assert.deepEqual([end + 1, end - 1].map(now => closedKey(submitSection(state, now))), ['closed.time', 'closed.submit'], '영역 끝 화면과 낭독이 같은 까닭을 말한다');
});

test('결과 머리글은 점수를 매긴 영역만 말한다(쓰기가 없는 시험, 한 영역만 푼 때, 듣기를 건너뛴 때)', () => {
  const lead = (exam, scope, skip = false) => {
    const state = newSession(FORMS[exam], { scope });
    if (skip) state.sections.listening.closedBy = 'skip';
    return resultLeadKeys(state).map(key => key.replace('result.lead', ''));
  };
  assert.deepEqual([lead('topik-i', 'all'), lead('topik-ii', 'all'), lead('topik-ii', 'reading'), lead('topik-ii', 'writing')], [['Both'], [''], ['One'], ['WritingOnly']]);
  assert.deepEqual([lead('topik-i', 'all', true), lead('topik-ii', 'all', true), lead('topik-ii', 'listening', true)], [['One'], ['One', 'Writing'], ['None']]);
});

test('51 · 52번은 빈칸을 다 채워야 푼 문항이다(GB8)', () => {
  const form = FORMS['topik-ii'];
  const item = WRITING.find(x => x.number === 51);
  const base = newSession(form);
  assert.equal(isAnswered({ ...base, writing: { [item.id]: { a: '가' } } }, item), false);
  assert.equal(isAnswered({ ...base, writing: { [item.id]: { a: '가', b: '나' } } }, item), true);
  const essay = WRITING.find(x => x.number === 54);
  assert.equal(isAnswered({ ...base, writing: { [essay.id]: { text: '글' } } }, essay), true);
});

test('능력 견주기: 견주지 못한 능력의 오답이 있으면 「놓친 능력 없음」이 아니고, 견줄 능력이 하나뿐이면 가장 약한 능력을 고르지 않는다(GB10 · C1)', () => {
  const form = FORMS['topik-ii'];
  const items = itemsOf(form, 'reading');
  const skill = item => item.skillId.split('.').pop();
  const bySkill = Object.groupBy(items, skill);
  const [big, small] = Object.entries(bySkill).sort((a, b) => b[1].length - a[1].length);
  let state = { ...newSession(form, { scope: 'reading' }), stage: 'section' };
  for (const item of big[1].slice(0, 3)) state = choose(state, item, item.answer);
  state = choose(state, small[1][0], (small[1][0].answer + 1) % 4);
  const w = weakness(form, state, 'reading');
  assert.equal(w.allCorrect, false, '견주지 못한 능력의 오답도 오답이다');
  assert.equal(w.nothingToCompare, true, '세 문제 이상 푼 능력이 하나뿐이다');
  let one = { ...newSession(form, { scope: 'reading' }), stage: 'section' };
  for (const [i, item] of big[1].slice(0, 4).entries()) one = choose(one, item, i ? item.answer : (item.answer + 1) % 4);
  assert.deepEqual(weakness(form, one, 'reading').weakest, [], '견줄 능력이 하나뿐이면 가장 많이 놓친 능력이라고 부르지 않는다');
});

test('원고지: 곧은 따옴표가 여는 자리에 오면 여는 부호로 한 칸에 쓴다(GC9)', () => {
  const lead = '나는 잠시 생각하고 나서 친구에게도 말했다.';
  const sheet = manuscript(`${lead} "곧 출발하자."`);
  const quote = sheet.cells.find(cell => cell.text.startsWith('"'));
  assert.ok(quote, '여는 따옴표가 제 칸에 있다');
  assert.equal(quote.hang, undefined, '여는 따옴표를 윗줄 끝에 매달지 않는다');
  assert.deepEqual([quote.row, quote.col], [1, 0], '줄이 찬 뒤의 여는 따옴표는 다음 줄 첫 칸');
  assert.deepEqual(manuscript('그는 "네"라고 했다.').cells.filter(cell => cell.text === '"').map(cell => cell.kind), ['char', 'closing'], '여는 따옴표와 닫는 따옴표를 가른다');
});

test('저장본의 영역 칸이 비었으면 이어 풀기에서 멈추지 않고 깨진 기록으로 알린다(GB13)', () => {
  const form = FORMS['topik-ii'];
  const raw = JSON.parse(serialize(newSession(form), 0));
  raw.sections.reading = null;
  assert.equal(restore(JSON.stringify(raw), form).notice, 'broken');
});

const nodesOf = node => (node && typeof node === 'object' ? [node, ...(node.children || []).flatMap(nodesOf)] : []);
test('그래프: 계열이 배열이 아니어도 문제 목록을 돌려주고, 한 가름이 100%인 원은 온 원으로 그린다(GB14 · GB15)', () => {
  const base = { type: 'pie', title: '가상 자료', unit: '%', categories: ['가', '나'] };
  assert.ok(checkChart({ ...base, series: {} }).includes('계열이 없다'));
  assert.ok(checkChart({ ...base, series: [null] }).includes('계열 꼴이 아니다'));
  const paths = nodesOf(chartTree({ ...base, series: [{ name: '비율', values: [100, 0] }] })).filter(node => node.tag === 'path').map(node => node.attrs.d);
  assert.equal(paths.length, 1, '0%인 가름은 그리지 않는다');
  const arcs = [...paths[0].matchAll(/ a ([\d.]+) ([\d.]+) 0 [01] ([01]) (-?[\d.]+) (-?[\d.]+)/g)].map(m => m.slice(1).map(Number));
  assert.equal(arcs.length, 2, '100%인 가름은 반원 둘이다');
  for (const [rx, ry, , dx, dy] of arcs) assert.deepEqual([ry, Math.hypot(dx, dy)], [rx, 2 * rx], '원호 하나가 꼭 반 바퀴다');
  assert.deepEqual([arcs[0][2], arcs[0][3] + arcs[1][3], arcs[0][4] + arcs[1][4]], [arcs[1][2], 0, 0], '같은 쪽으로 돌아 처음 자리로 온다');
});

test('그래프: 아주 작은 값도 제 비율로 그리고, 원 그래프의 범례에 단위를 쓴다', () => {
  const base = { title: '가상 자료', categories: ['가', '나'] };
  const bar = { ...base, type: 'bar', unit: 'g', series: [{ name: '무게', values: [1e-8, 2e-8] }] };
  assert.deepEqual(checkChart(bar), []);
  const bars = nodesOf(chartTree(bar)).filter(node => node.tag === 'rect').map(node => node.attrs.height);
  assert.equal(bars.length, 2);
  assert.ok(Math.abs(bars[1] / bars[0] - 2) < 1e-6, `막대 높이 ${bars}`);
  const pie = nodesOf(chartTree({ ...base, type: 'pie', unit: '명', series: [{ name: '사람', values: [30, 70] }] }));
  assert.deepEqual(pie.filter(node => node.attrs?.class?.includes('ch-val')).map(node => node.children.join('')), ['30명', '70명']);
});

test('그래프: 두 계열 꺾은선은 같은 가름에서 높은 값을 점 위, 낮은 값을 점 아래에 적고, 보기로 그린 작은 그래프에도 단위를 적는다', () => {
  const line = { type: 'line', title: '가상 자료', unit: '%', categories: ['가', '나', '다'], series: [{ name: '갑', values: [20, 50, 30] }, { name: '을', values: [27, 60, 30] }] };
  assert.deepEqual(checkChart(line), []);
  const labels = nodesOf(chartTree(line)).filter(node => node.attrs?.class === 'ch-num ch-val').map(node => node.attrs);
  for (const a of labels) for (const b of labels) if (a !== b && a.x === b.x) assert.ok(Math.abs(a.y - b.y) >= 14, `같은 가름의 두 값 글이 겹친다(x ${a.x}: ${a.y} · ${b.y})`);
  const small = nodesOf(chartTree(line, { compact: true })).filter(node => node.tag === 'text').map(node => node.children.join(''));
  assert.ok(small.includes('(단위: %)'), '보기로 그린 작은 그래프에도 단위를 적는다');
  // 원 그래프는 단위와 상관없이 값의 합이 0이면 그릴 것이 없다.
  assert.ok(checkChart({ type: 'pie', title: '가상 자료', unit: '명', categories: ['가', '나'], series: [{ name: '사람', values: [0, 0] }] }).includes('원 그래프 값의 합이 0이다'));
});

test('그래프: 바닥에 닿는 낮은 값의 글은 가로축 항목 이름이나 다른 값의 글과 겹치지 않는다', () => {
  const texts = spec => nodesOf(chartTree(spec)).filter(node => node.tag === 'text' && /\bch-(val|cat)\b/.test(node.attrs.class)).map(node => ({ ...node.attrs, text: node.children.join('') }));
  const box = a => {
    const w = [...a.text].reduce((sum, c) => sum + (c.charCodeAt(0) > 255 ? 12 : 7), 0);
    const x0 = a['text-anchor'] === 'start' ? a.x : a['text-anchor'] === 'end' ? a.x - w : a.x - w / 2;
    return [x0, x0 + w, a.y - 12, a.y];
  };
  const hit = (p, q) => p[0] < q[1] && q[0] < p[1] && p[2] < q[3] && q[2] < p[3];
  // 자릿수가 긴 두 값이 바닥 가까이 붙은 경우(GPT r6 GA3)와, 그런 짝이 마지막 가름에 와서 왼쪽으로 비키는 경우까지 본다.
  const wide = [[20000, 21000, 22000, 23000, 24000, 25000, 1000], [26000, 27000, 28000, 29000, 30000, 31000, 1200]];
  for (const series of [[[0, 20], [30, 40]], [[0, 20], [1, 40]], [[30, 40], [0, 20]], [[0, 0], [0, 5]], [[12000, 400000], [12001, 300000]], [[1000, 20000], [1200, 25000]], [[20000, 1000], [25000, 1200]], wide]) {
    const spec = { type: 'line', title: '가상 자료', unit: '%', categories: ['가', '나', '다', '라', '마', '바', '사'].slice(0, series[0].length), series: series.map((values, k) => ({ name: k ? '을' : '갑', values })) };
    assert.deepEqual(checkChart(spec), [], JSON.stringify(series));
    const all = texts(spec);
    for (const a of all) for (const b of all) if (a !== b) assert.ok(!hit(box(a), box(b)), `${JSON.stringify(series)}: 「${a.text}」(${a.x}, ${a.y})와 「${b.text}」(${b.x}, ${b.y})가 겹친다`);
  }
});

test('그래프: 수가 아닌 값은 0으로 바꾸지 않고 짚고, 마지막 눈금은 늘 최댓값을 덮는다', () => {
  const bar = values => ({ type: 'bar', title: '가상 자료', categories: ['가', '나'], series: [{ values }] });
  for (const value of [null, false, '3', NaN, -1]) assert.match(checkChart(bar([value, 1])).join(), /수가 아닌 값/, String(value));
  for (const max of [100, 100.01, 99, 0.3, 7, 5e-324]) {
    const scale = ticks(max);
    assert.ok(scale.at(-1) >= max && scale.length >= 2 && scale.length <= 6, `최댓값 ${max}: 눈금 ${scale}`);
  }
});

test('첫 화면 말: #mn 조각이 저장된 말과 기기 말보다 먼저이고 저장되며, 조각이 없으면 전과 같다(12-18 몽골어 댓글 DM 링크)', () => {
  for (const saved of [null, 'ko', 'en', 'mn', 'xx']) {
    for (const nav of ['ko-KR', 'en-US', 'mn-MN', 'ja-JP', '']) {
      assert.deepEqual(chooseLang({ hash: '#mn', saved, nav }), { lang: 'mn', save: true }, `${saved} ${nav}`);
      const 전 = LANGS.includes(saved) ? saved : (LANGS.includes(String(nav || 'ko').slice(0, 2)) ? String(nav || 'ko').slice(0, 2) : 'ko');
      for (const hash of ['', '#', '#top', '#mn-x', '#jp']) assert.deepEqual(chooseLang({ hash, saved, nav }), { lang: 전, save: false }, `${hash} ${saved} ${nav}`);
    }
  }
  assert.deepEqual(chooseLang({ hash: '#MN', saved: 'ko', nav: 'ko-KR' }), { lang: 'mn', save: true });
  assert.deepEqual(chooseLang({ hash: '#en', saved: 'mn', nav: 'mn-MN' }), { lang: 'en', save: true });
  assert.deepEqual(chooseLang(), { lang: 'ko', save: false });
  // 앱이 저장을 맡는다: 조각으로 고른 말만 저장하고, 앱 안 모드(EMBED)는 pickLang을 부르지 않는다.
  const app = fs.readFileSync(path.join(MOCK, 'src', 'app.mjs'), 'utf8');
  assert.match(app, /lang: EMBED \? 'ko' : pickLang\(\)/);
  assert.match(app, /if \(!save\) return lang;/);
  // 12-18 Fable F1: 조각으로 고른 말을 기기에 적었으면 주소에서 조각을 지워, 화면에서 말을 바꾼 뒤 새로 고쳐도 조각 말로 되돌아가지 않는다.
  const code = /function pickLang\(\) \{[\s\S]*?\n\}\r?\nfunction dropHash\(\) \{[\s\S]*?\n\}/.exec(app)[0];
  const open = ({ hash = '', saved = null, told = null, blocked = false }) => {
    const box = new Map(saved ? [['lang', saved]] : []), location = { hash, pathname: '/korean/topik-mock/', search: '?a=1' };
    const history = { state: null, replaceState: (_state, _title, url) => { assert.equal(url, '/korean/topik-mock/?a=1'); location.hash = ''; } };
    const storage = { getItem: key => box.get(key) ?? null, setItem: (key, value) => { box.set(key, value); } };
    const run = new Function('window', 'navigator', 'storage', 'store', 'me', 'chooseLang', 'LANG_KEY', `${code}\nreturn pickLang();`);
    return [run({ location, history }, { language: 'ko-KR' }, storage, blocked ? null : storage, told && { lang: () => told }, chooseLang, 'lang'), box.get('lang') ?? null, location.hash];
  };
  assert.deepEqual(open({ saved: 'en' }), ['en', 'en', '']);
  assert.deepEqual(open({ hash: '#mn', saved: 'ko' }), ['mn', 'mn', ''], '조각으로 고른 말을 기기에 적고 주소에서 지운다');
  assert.deepEqual(open({ hash: '#mn', blocked: true }), ['mn', 'mn', '#mn'], '기기에 적지 못했으면 조각을 남긴다');
  // 12-25: 다른 SYNK 앱에서 나중에 고르신 말이 이 앱에 남은 말보다 먼저다. 주소로 온 말은 그보다 먼저이고, 새로 고쳐도 같은 말로 열리게 조각을 남긴다.
  assert.deepEqual(open({ saved: 'ko', told: 'mn' }), ['mn', 'ko', '']);
  assert.deepEqual(open({ hash: '#mn', saved: 'ko', told: 'en' }), ['mn', 'mn', '#mn']);
  assert.deepEqual(open({ hash: '#mn', saved: 'ko', told: 'mn' }), ['mn', 'mn', '']);
  assert.equal((app.match(/history\.replaceState/g) || []).length, 1, '주소를 바꾸는 곳은 언어 고르기 한 곳뿐이다');
});
