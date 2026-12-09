/* 오리진 기록 정본 — 기록 전용 경로(docs/오리진/수집함/** · docs/오리진/판/** · docs/오리진/작업장부.md)만 바꾼 push는
 * 무거운 검사(syntax-check.yml)를 건너뛰므로, records-check.yml에서 이 시험이 판 점검과 수집함 정본을 대신 본다(2026-12-09).
 * 실제 판 · 수집함 · 작업장부를 읽고, 꾸민 깨진 장 · 깨진 JSONL · 깨진 기각색인 · 깨진 작업장부 표와 두 워크플로의 경로 경계를 함께 잰다. */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const 오리진판 = require(path.join(ROOT, 'tools', '오리진판.js'));
const { 기각색인풀기 } = require(path.join(ROOT, 'tools', 'lib', '오리진RSI.js'));
const { 부서들 } = require(path.join(ROOT, 'tools', 'lib', '부서정의.cjs'));
const { 푸시필터, 걸리나 } = require(path.join(ROOT, 'tools', '원격ci.js'));

const 오리진 = path.join(ROOT, 'docs', '오리진');
const 판폴더 = path.join(오리진, '판');
const 수집함 = path.join(오리진, '수집함');

const 객체인가 = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const 작업장부머리 = Object.freeze(['날짜', '회차', '부서', '한 일', '지금 상태', '유호님 차례']);

/** JSONL 파일의 비어 있지 않은 모든 줄이 JSON 객체인가. 걸린 것 목록 [「파일:줄 — 까닭」](빈 배열이면 통과). */
function jsonl검사(파일) {
  const 걸림 = [];
  const 줄들 = fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
  줄들.forEach((줄, i) => {
    if (!줄.trim()) return;
    let v;
    try { v = JSON.parse(줄); } catch (e) { 걸림.push(`${path.basename(파일)}:${i + 1} — JSON이 아니다(${e.message})`); return; }
    if (!객체인가(v)) 걸림.push(`${path.basename(파일)}:${i + 1} — 객체가 아니다`);
  });
  return 걸림;
}

/** 수집함 폴더의 6부서 필수 파일 존재와 모든 *.jsonl 줄 정본을 검사한다. { 파일수, 걸림 } */
function 수집함검사(폴더, { 필수부서 = 부서들 } = {}) {
  const 파일들 = fs.readdirSync(폴더).filter((f) => f.endsWith('.jsonl')).sort();
  const 걸림 = [];
  for (const 부서 of 필수부서) {
    const 이름 = `${부서}.jsonl`;
    if (!파일들.includes(이름)) 걸림.push(`${이름} — 필수 부서 수집함 파일이 없다`);
  }
  for (const f of 파일들) 걸림.push(...jsonl검사(path.join(폴더, f)));
  return { 파일수: 파일들.length, 걸림 };
}

/**
 * 마크다운 표 행에서 셀 배열을 뽑는다(cmark-gfm 표 스캐너와 동일하게 바로 앞 문자가 '\'인 파이프(\|)는 열 구분자로 세지 않고,
 * 줄 끝 공백은 ASCII 공백 · 탭([ \t])만 떼어 U+00A0 같은 비분리 공백 셀 내용을 보존한다).
 * 왼쪽 들여쓰기가 있거나 '|'로 시작하지 않으면 null.
 */
function 표행칸(줄) {
  const t = 줄.replace(/[ \t]+$/, '');
  if (!/^\|/.test(t) || t.length < 2) return null;
  const 안 = /(?<!\\)\|$/.test(t) ? t.slice(1, -1) : t.slice(1);
  return 안.split(/(?<!\\)\|/).map((s) => s.replace(/^[ \t]+|[ \t]+$/g, ''));
}

/**
 * 작업장부.md의 「## 한눈에」 표 정본 검사.
 * GFM 줄 끝(CRLF · CR · LF)과 ASCII 빈 줄([ \t]*) 기준으로 고정 6열 머리 행 · 6열 구분선 · 빈 줄 없는 3줄 연속성 ·
 * 모든 데이터 행의 6열 일치 · 표 몸통 빈 줄 차단 · 왼쪽 들여쓰기 차단을 본다.
 */
function 작업장부표검사(글) {
  const 줄들 = String(글 || '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const 빈줄 = (l) => /^[ \t]*$/.test(l);
  const 시작 = 줄들.findIndex((l) => l.replace(/[ \t]+$/, '') === '## 한눈에');
  if (시작 < 0) return '「## 한눈에」 절이 없다';
  const 끝인덱스 = 줄들.findIndex((l, idx) => idx > 시작 && /^##\s+/.test(l));
  const 절 = 줄들.slice(시작 + 1, 끝인덱스 < 0 ? 줄들.length : 끝인덱스);
  let i = 0;
  while (i < 절.length && 빈줄(절[i])) i += 1;
  const 머리줄 = 절[i] ?? '';
  const 구분줄 = 절[i + 1] ?? '';
  const 첫행 = 절[i + 2] ?? '';
  const 머리칸 = 표행칸(머리줄);
  if (!머리칸 || !/(?<!\\)\|[ \t]*$/.test(머리줄)) return '「## 한눈에」 첫 줄이 왼쪽 정렬된 정본 표 머리 행이 아니다';
  if (머리칸.length !== 작업장부머리.length || !머리칸.every((c, idx) => c === 작업장부머리[idx])) {
    return `「## 한눈에」 머리 행이 정본 6열(${작업장부머리.join(' | ')})과 다르다`;
  }
  const 구분칸 = 표행칸(구분줄);
  if (!구분칸 || !/(?<!\\)\|[ \t]*$/.test(구분줄) || 구분칸.length !== 작업장부머리.length || !구분칸.every((c) => /^:?-{3,}:?$/.test(c))) {
    return '「## 한눈에」 머리 행 바로 아래 구분선이 6열(|---|) 꼴이 아니다';
  }
  const 첫칸 = 표행칸(첫행);
  if (!첫칸 || 첫칸.length !== 작업장부머리.length) return '「## 한눈에」 구분선 바로 아래 6열 데이터 행이 없다';
  let j = i + 2;
  while (j < 절.length && !빈줄(절[j])) {
    const 칸 = 표행칸(절[j]);
    if (!칸 || 칸.length !== 작업장부머리.length) {
      return `「## 한눈에」 표 몸통 ${j - i - 1}번째 행이 ${작업장부머리.length}열이 아니다(실제 ${칸 ? 칸.length : 0}열)`;
    }
    j += 1;
  }
  for (let k = j; k < 절.length; k += 1) {
    if (/^[ \t]*\|/.test(절[k])) return '「## 한눈에」 표 중간에 빈 줄이 들어가 뒤 행이 표 밖으로 떨어졌다';
  }
  return null;
}

const json읽기 = (파일) => JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, ''));

/* ── ① 실제 판 전수 점검 ─────────────────────────────────────────────── */

test('① 실제 docs/오리진/판의 모든 장이 점검을 통과한다', () => {
  const r = 오리진판.점검({ 폴더: 판폴더 });
  const 걸린 = r.장.filter((x) => !x.통과).map((x) => `${x.id}: ${x.까닭.join(' / ')}`);
  assert.ok(r.장수 >= 1, '판에 장이 하나도 없다');
  assert.equal(r.걸린수, 0, `점검에 걸린 장:\n${걸린.join('\n')}`);
});

/* ── ② 실제 수집함 · 작업장부 정본 ─────────────────────────────────────── */

test('② 수집함에 6부서 파일이 모두 있고 모든 JSONL 줄이 JSON 객체다', () => {
  const { 파일수, 걸림 } = 수집함검사(수집함);
  assert.ok(파일수 >= 부서들.length, '수집함에 필수 부서 JSONL이 모자란다');
  assert.deepEqual(걸림, [], 걸림.join('\n'));
});

test('② 기각색인.json(운영 파서 기준)과 shift_state 이관표가 정본이다', () => {
  const 원문 = fs.readFileSync(path.join(수집함, '기각색인.json'), 'utf8');
  const 색인 = 기각색인풀기(원문);
  assert.ok(색인 !== null, '기각색인.json이 운영 파서(기각색인풀기) 기준에 맞지 않는다');
  const 상태폴더 = path.join(수집함, 'shift_state');
  const 이관표 = fs.readdirSync(상태폴더).filter((f) => /^이관표_.*\.json$/.test(f));
  for (const f of 이관표) assert.ok(객체인가(json읽기(path.join(상태폴더, f))), `${f}가 JSON 객체가 아니다`);
});

test('② 작업장부.md의 「## 한눈에」 표가 정본 6열 머리 · 구분선 · 연속 6열 데이터 행까지 온전하다', () => {
  const 글 = fs.readFileSync(path.join(오리진, '작업장부.md'), 'utf8');
  assert.ok(글.trim().length > 0, '작업장부.md가 비었다');
  const 오류 = 작업장부표검사(글);
  assert.equal(오류, null, 오류 || '');
});

/* ── ③ 꾸민 깨진 장 · 깨진 수집함 · 깨진 색인 · 깨진 장부는 걸린다 ─────── */

test('③ 머리의 상태 줄을 지운 장은 점검에 걸린다', (t) => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), '오리진기록정본-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  const 원본 = fs.readdirSync(판폴더).filter((f) => /^\d{6}-.+\.md$/.test(f)).sort()
    .map((f) => ({ f, 글: fs.readFileSync(path.join(판폴더, f), 'utf8') }))
    .find((x) => /^- 상태:/m.test(x.글));
  assert.ok(원본, '머리에 「- 상태:」 줄이 있는 장이 없다');
  const 임시판 = path.join(임시, '판');
  fs.mkdirSync(임시판);
  const 깨진 = 원본.글.replace(/^- 상태:.*(?:\r?\n)/m, '');
  assert.notEqual(깨진, 원본.글);
  fs.writeFileSync(path.join(임시판, 원본.f), 깨진, 'utf8');
  const r = 오리진판.점검({ 폴더: 임시판 });
  assert.ok(r.걸린수 >= 1, `상태 줄을 지운 장이 점검을 통과했다: ${JSON.stringify(r.장)}`);
});

test('③ 깨진 JSON 줄이나 빠진 필수 부서 수집함은 걸린다', (t) => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), '오리진기록정본-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  for (const 부서 of 부서들) fs.writeFileSync(path.join(임시, `${부서}.jsonl`), '{"id":"ok"}\n', 'utf8');
  fs.writeFileSync(path.join(임시, 'SHIFT.jsonl'), '{"id":"a"}\n{"id": 깨짐\n\n[1,2]\nnull\n', 'utf8');
  const { 파일수, 걸림 } = 수집함검사(임시);
  assert.equal(파일수, 부서들.length);
  assert.equal(걸림.length, 3, 걸림.join('\n'));
  assert.match(걸림[0], /SHIFT\.jsonl:2 — JSON이 아니다/);
  assert.match(걸림[1], /SHIFT\.jsonl:4 — 객체가 아니다/);
  assert.match(걸림[2], /SHIFT\.jsonl:5 — 객체가 아니다/);
  // 필수 부서 파일 하나 삭제 시 걸림(GA3)
  fs.rmSync(path.join(임시, 'SHIFT.jsonl'));
  const 빠짐 = 수집함검사(임시);
  assert.ok(빠짐.걸림.some((x) => x.includes('SHIFT.jsonl — 필수 부서 수집함 파일이 없다')), 빠짐.걸림.join('\n'));
});

test('③ 기각색인 오류와 작업장부 표 변조 · 데이터 행 열 수 깨짐 · 빈 줄 · 들여쓰기는 걸리고 유효 변형은 통과한다', () => {
  // 기각색인(GA2): 운영 파서 기각색인풀기가 둘 다 null로 거절
  assert.equal(기각색인풀기(JSON.stringify({ version: 2, seq: 0, ids: [], urlSha256: [] })), null);
  assert.equal(기각색인풀기(JSON.stringify({ version: 1, seq: 0, ids: [] })), null);
  // 실제 장부 행 교체·보관에 흔들리지 않도록 고정 6열 표본으로 회귀 검증(r4 GA2)
  const 장부표본 = [
    '# 오리진 작업 장부',
    '',
    '## 한눈에',
    '',
    '| 날짜 | 회차 | 부서 | 한 일 | 지금 상태 | 유호님 차례 |',
    '|---|---|---|---|---|---|',
    '| 12-08 | 총괄 | 전체 · ACADEMY | 요약 1 | 정상 | 없음 |',
    '| 12-07 | 총괄 | 전체 · SHIFT | 요약 2 | 정상 | 없음 |',
    '',
    '## 2026-12-09 · 총괄',
    '',
    '- 기록',
    '',
  ].join('\n');
  assert.equal(작업장부표검사(장부표본), null);
  const 바꿈 = (표식, 대치, 이름) => {
    const 결과 = 장부표본.replace(표식, 대치);
    assert.notEqual(결과, 장부표본, `${이름} 꾸미기 실패`);
    return 결과;
  };
  for (const [이름, 꾸민글] of [
    ['머리 행 삭제', 바꿈('| 날짜 | 회차 | 부서 | 한 일 | 지금 상태 | 유호님 차례 |\n', '', '머리 행 삭제')],
    ['머리 행 \\| 변조', 바꿈('| 날짜 | 회차 |', '| 날짜 \\| 회차 |', '머리 행 \\|')],
    ['머리 행 \\\\| 변조', 바꿈('| 날짜 | 회차 |', '| 날짜 \\\\| 회차 |', '머리 행 \\\\|')],
    ['머리 행 복합 \\\\| + \\| 변조', 바꿈('| 부서 | 한 일 | 지금 상태 |', '| 부서 \\\\| 한 일 | 지금 상태 \\| 검토 |', '복합 변조')],
    ['머리 행 끝 정본 문구 불일치(\\|)', 바꿈('| 유호님 차례 |', '| 유호님 차례 \\|', '끝 문구 불일치')],
    ['구분선 5칸', 바꿈('|---|---|---|---|---|---|', '|---|---|---|---|---|', '구분선 5칸')],
    ['구분선 7칸', 바꿈('|---|---|---|---|---|---|', '|---|---|---|---|---|---|---|', '구분선 7칸')],
    ['머리~구분선 사이 빈 줄', 바꿈('유호님 차례 |\n|---', '유호님 차례 |\n\n|---', '머리~구분선 빈 줄')],
    ['구분선~첫 행 사이 빈 줄', 바꿈('|---|---|---|---|---|---|\n| 12-08', '|---|---|---|---|---|---|\n\n| 12-08', '구분선~첫행 빈 줄')],
    ['데이터 행 중간 빈 줄', 바꿈('\n| 12-07 |', '\n\n| 12-07 |', '데이터 행 중간 빈 줄')],
    ['머리 행 앞 공백 네 칸', 바꿈('| 날짜 | 회차 |', '    | 날짜 | 회차 |', '머리 행 들여쓰기')],
    ['데이터 행 이스케이프 안 된 파이프(7열 밀림, r4 GA1)', 바꿈('전체 · ACADEMY', '전체 | ACADEMY', '데이터 7열')],
    ['데이터 행 5열 부족', 바꿈('| 12-07 | 총괄 | 전체 · SHIFT | 요약 2 | 정상 | 없음 |', '| 12-07 | 총괄 | 전체 · SHIFT | 요약 2 | 정상 |', '데이터 5열')],
    ['데이터 행 단독 CR 줄 깨짐(r5 GA1)', 바꿈('| 없음 |\n| 12-07', '|\r없음\n| 12-07', '단독 CR 깨짐')],
  ]) {
    assert.ok(작업장부표검사(꾸민글) !== null, `${이름}이 작업장부 표 검사를 통과했다`);
  }
  // 통과해야 하는 유효 변형들: 공백 있는 6열 구분선 · 데이터 셀 안 \| · \\| · 끝 \| · U+00A0 셀(r5 GA2) · CRLF
  assert.equal(작업장부표검사(바꿈('|---|---|---|---|---|---|', '| --- | --- | --- | --- | --- | --- |', '공백 구분선')), null);
  assert.equal(작업장부표검사(바꿈('전체 · ACADEMY', '전체 \\| ACADEMY', '데이터 \\|')), null);
  assert.equal(작업장부표검사(바꿈('전체 · ACADEMY', '전체 \\\\| ACADEMY', '데이터 \\\\|')), null);
  assert.equal(작업장부표검사(바꿈('| 없음 |', '| 없음 \\|', '데이터 끝 \\|')), null);
  assert.equal(작업장부표검사(바꿈('| 없음 |\n| 12-07', '| \u00A0\n| 12-07', 'U+00A0 끝 셀')), null);
  assert.equal(작업장부표검사(장부표본.replace(/\n/g, '\r\n')), null, '정상 장부의 CRLF판이 실패했다');
});

/* ── ④ 기록 전용 경로 경계 ─────────────────────────────────────────── */

test('④ 오리진 기록 세 경로 각각과 묶음은 syntax-check를 건너뛰고 records-check만 돈다', () => {
  const 워크플로 = (f) => 푸시필터(fs.readFileSync(path.join(ROOT, '.github', 'workflows', f), 'utf8'));
  const 무거운 = 워크플로('syntax-check.yml'), 기록 = 워크플로('records-check.yml');
  assert.equal(무거운.종류, 'paths-ignore');
  assert.equal(기록.종류, 'paths');
  const 기록만 = ['docs/오리진/수집함/SHIFT.jsonl', 'docs/오리진/판/261208-ALL-retro-skip-program-sessions.md', 'docs/오리진/작업장부.md'];
  // 세 경로 각각을 단독으로 검사해 어느 하나라도 빠지면 즉시 실패한다(GA6).
  for (const 경로 of 기록만) {
    assert.equal(걸리나(무거운, [경로]), false, `${경로}만 바꾼 push에 syntax-check가 뜬다`);
    assert.equal(걸리나(기록, [경로]), true, `${경로}만 바꾼 push에 records-check가 안 뜬다`);
  }
  assert.equal(걸리나(무거운, 기록만), false);
  assert.equal(걸리나(기록, 기록만), true);
  for (const 섞임 of ['docs/오리진/본질.md', 'tools/오리진판.js']) {
    assert.equal(걸리나(무거운, [...기록만, 섞임]), true, `${섞임}가 섞였는데 syntax-check가 안 돈다`);
  }
});
