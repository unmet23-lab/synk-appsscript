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
 * 작업장부.md의 「## 한눈에」 표 정본 검사(검수 GA3 · GA4 · GA5 · GA6 · GA7 · GA11). 수제 GFM 주석 · 코드 스팬 파서 없이 결정론적 규칙만 쓴다.
 * 1. BOM을 떼고 줄끝(CRLF · CR · LF)을 LF로 통일한다.
 * 2. 문서 어디에든 '<!--'가 한 번이라도 있으면 실패한다(정본 장부는 HTML 주석을 쓰지 않는다 — 주석 우회를 한 줄로 막는다).
 * 3. 문서 어디에든 코드 펜스 표식(``` 또는 ~~~)이 한 번이라도 있으면 실패한다(정본 장부는 인라인 단일 백틱만 쓴다 — 펜스 짝맞추기 우회를 한 줄로 막는다, 검수 GA2 · GA3).
 * 4. 0~3칸 들여쓴 '<'로 시작하는 줄이 있으면 실패한다(<pre> · <script> · <?  · <![CDATA[ 같은 원시 HTML 블록이 GFM에서 제목 · 표를 삼키는 우회를 막는다, 검수 Fable P2).
 * 5. 「## 한눈에」 제목 바로 뒤의 6열 표(머리 · 구분선 · 연속 데이터 행)를 본다.
 */
function 작업장부표검사(글) {
  const 원글 = String(글 || '').replace(/^\uFEFF/, '').replace(/\r\n|\r/g, '\n');
  if (원글.includes('<!--')) return '작업장부에 HTML 주석(<!--)을 쓸 수 없다';
  // 코드 펜스는 짝을 맞추지 않고 문서 전체에서 금지한다(검수 GA2 · GA3: 목록 안 펜스와 목록 밖 펜스가 엇갈려 코드 예시 안 제목 · 표가 통과했다).
  if (원글.includes('```') || 원글.includes('~~~')) return '작업장부에 코드 펜스(``` 또는 ~~~)를 쓸 수 없다';
  const 줄들 = 원글.split('\n');
  if (줄들.some((l) => l !== null && /^[ ]{0,3}</.test(l))) return '작업장부에 원시 HTML 블록(< 시작 줄)을 쓸 수 없다';
  const 빈줄 = (l) => l !== null && /^[ \t]*$/.test(l);
  const 시작 = 줄들.findIndex((l) => l !== null && l.replace(/[ \t]+$/, '') === '## 한눈에');
  if (시작 < 0) return '「## 한눈에」 절이 없다';
  const 끝인덱스 = 줄들.findIndex((l, idx) => idx > 시작 && l !== null && /^##\s+/.test(l));
  const 절 = 줄들.slice(시작 + 1, 끝인덱스 < 0 ? 줄들.length : 끝인덱스);
  let i = 0;
  while (i < 절.length && 빈줄(절[i])) i += 1;
  const 행칸 = (k) => (절[k] == null ? null : 표행칸(절[k]));
  const 끝파이프 = (k) => 절[k] != null && /(?<!\\)\|[ \t]*$/.test(절[k]);
  const 머리칸 = 행칸(i);
  if (!머리칸 || !끝파이프(i)) return '「## 한눈에」 첫 줄이 왼쪽 정렬된 정본 표 머리 행이 아니다';
  if (머리칸.length !== 작업장부머리.length || !머리칸.every((c, idx) => c === 작업장부머리[idx])) {
    return `「## 한눈에」 머리 행이 정본 6열(${작업장부머리.join(' | ')})과 다르다`;
  }
  const 구분칸 = 행칸(i + 1);
  if (!구분칸 || !끝파이프(i + 1) || 구분칸.length !== 작업장부머리.length || !구분칸.every((c) => /^:?-{3,}:?$/.test(c))) {
    return '「## 한눈에」 머리 행 바로 아래 구분선이 6열(|---|) 꼴이 아니다';
  }
  const 첫칸 = 행칸(i + 2);
  if (!첫칸 || 첫칸.length !== 작업장부머리.length) return '「## 한눈에」 구분선 바로 아래 6열 데이터 행이 없다';
  let j = i + 2;
  while (j < 절.length && 절[j] !== null && !빈줄(절[j])) {
    const 칸 = 행칸(j);
    if (!칸 || 칸.length !== 작업장부머리.length) {
      return `「## 한눈에」 표 몸통 ${j - i - 1}번째 행이 ${작업장부머리.length}열이 아니다(실제 ${칸 ? 칸.length : 0}열)`;
    }
    j += 1;
  }
  for (let k = j; k < 절.length; k += 1) {
    if (절[k] !== null && /^[ \t]*\|/.test(절[k])) return '「## 한눈에」 표 중간에 빈 줄이 들어가 뒤 행이 표 밖으로 떨어졌다';
  }
  return null;
}

const json읽기 = (파일) => JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, ''));

/** 맞춤요청.json 값이 tools/오리진수집연계.js 큐읽기와 같은 정본 꼴인가({ version: 1, requests: [객체…] }). 걸린 까닭 또는 null. */
function 맞춤요청검사(v) {
  if (!객체인가(v)) return '맞춤요청.json이 JSON 객체가 아니다';
  if (v.version !== 1) return '맞춤요청.json의 version이 1이 아니다';
  if (!Array.isArray(v.requests)) return '맞춤요청.json의 requests가 배열이 아니다';
  if (!v.requests.every(객체인가)) return '맞춤요청.json의 requests에 객체가 아닌 항목이 있다';
  return null;
}

/** 폴더 바로 아래 모든 *.json이 파싱되는가. 걸린 것 목록(빈 배열이면 통과). */
function json파일검사(폴더) {
  if (!fs.existsSync(폴더)) return [];
  return fs.readdirSync(폴더).filter((f) => f.endsWith('.json')).sort().flatMap((f) => {
    try { json읽기(path.join(폴더, f)); return []; } catch (e) { return [`${f} — JSON이 아니다(${e.message})`]; }
  });
}

/** 이관표 값이 정본 꼴인가(version 1 · appliedAt 날짜 · migratedItems 배열). 걸린 까닭 또는 null. */
function 이관표검사(v) {
  if (!객체인가(v)) return '이관표가 JSON 객체가 아니다';
  if (v.version !== 1) return '이관표의 version이 1이 아니다';
  if (typeof v.appliedAt !== 'string') return '이관표의 appliedAt이 문자열이 아니다';
  const 날 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.appliedAt);
  if (!날) return '이관표의 appliedAt이 날짜가 아니다';
  const [y, m, day] = 날.slice(1).map(Number);
  const d = new Date(0);
  d.setUTCFullYear(y, m - 1, day); // 0~99년도 그대로 본다(Date.UTC는 0~99를 1900년대로 바꾼다, 검수 GA9)
  if (!(d.getUTCFullYear() === y && d.getUTCMonth() === m - 1 && d.getUTCDate() === day)) return '이관표의 appliedAt이 실제 달력 날짜가 아니다';
  if (!Array.isArray(v.migratedItems)) return '이관표의 migratedItems가 배열이 아니다';
  return null;
}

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
  // 기준 이관표(2026-12-07 개편)는 다른 이관표가 남아 있어도 반드시 있어야 한다(검수 GB7).
  const 기준 = path.join(상태폴더, '이관표_20261207.json');
  assert.ok(fs.existsSync(기준), '이관표_20261207.json이 없다');
  const 기준오류 = 이관표검사(json읽기(기준));
  assert.equal(기준오류, null, 기준오류 || '');
});

test('② 수집함 최상위 · shift_state의 모든 .json이 파싱되고 맞춤요청.json은 운영 큐 꼴이다', () => {
  const 걸림 = [...json파일검사(수집함), ...json파일검사(path.join(수집함, 'shift_state')).map((x) => `shift_state/${x}`)];
  assert.deepEqual(걸림, [], 걸림.join('\n'));
  const 큐 = path.join(수집함, '맞춤요청.json');
  if (fs.existsSync(큐)) {
    const 오류 = 맞춤요청검사(json읽기(큐));
    assert.equal(오류, null, 오류 || '');
  }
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

test('③ 손상된 맞춤요청 · 깨진 .json · 빠지거나 틀린 기준 이관표 · 주석에 숨긴 한눈에 표는 걸린다', (t) => {
  // B2 · GB6: requests가 배열이 아닌 큐는 운영 큐읽기처럼 거절한다
  for (const 나쁜 of [{ version: 1, requests: null }, { version: 1 }, { version: 2, requests: [] }, { version: 1, requests: [1] }, [], null]) {
    assert.notEqual(맞춤요청검사(나쁜), null, JSON.stringify(나쁜));
  }
  assert.equal(맞춤요청검사({ version: 1, requests: [] }), null);
  assert.equal(맞춤요청검사({ version: 1, requests: [{ cardId: 'a', status: 'open' }] }), null);
  // GB6: 수집함 · shift_state 아래 깨진 .json은 걸린다
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), '오리진기록정본-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  fs.writeFileSync(path.join(임시, '맞춤요청.json'), '{"version":1,"requests":null}', 'utf8');
  fs.writeFileSync(path.join(임시, '깨짐.json'), '{"version":1,', 'utf8');
  assert.deepEqual(json파일검사(임시).map((x) => x.split(' ')[0]), ['깨짐.json']);
  assert.notEqual(맞춤요청검사(json읽기(path.join(임시, '맞춤요청.json'))), null, '{"version":1,"requests":null}이 통과했다');
  // GB7: 기준 이관표 꼴
  assert.equal(이관표검사(json읽기(path.join(수집함, 'shift_state', '이관표_20261207.json'))), null);
  for (const 나쁜 of [{}, { version: 1, appliedAt: '2026-12-07' }, { version: 1, appliedAt: '어제', migratedItems: [] }, [],
    { version: 1, appliedAt: ['2026-12-07'], migratedItems: [] }, { version: 1, appliedAt: '2026-02-30', migratedItems: [] }, { version: 1, appliedAt: '2026-13-01', migratedItems: [] }]) {
    assert.notEqual(이관표검사(나쁜), null, JSON.stringify(나쁜));
  }
  // GB5: 「## 한눈에」와 표를 HTML 주석으로 감추면 걸린다
  const 표 = ['## 한눈에', '', '| 날짜 | 회차 | 부서 | 한 일 | 지금 상태 | 유호님 차례 |', '|---|---|---|---|---|---|', '| 12-08 | 총괄 | 전체 | 요약 | 정상 | 없음 |'];
  assert.equal(작업장부표검사(['# 장부', '', ...표, ''].join('\n')), null);
  assert.notEqual(작업장부표검사(['# 장부', '', '<!--', ...표, '-->', ''].join('\n')), null, '주석으로 감싼 「## 한눈에」가 통과했다');
  assert.notEqual(작업장부표검사(['# 장부', '', `<!-- ${표[0]} -->`, ...표.slice(1), ''].join('\n')), null, '주석 한 줄 안 제목이 통과했다');
  assert.notEqual(작업장부표검사(['# 장부', '', 표[0], '', '<!--', ...표.slice(2), '-->', ''].join('\n')), null, '주석으로 감싼 표가 통과했다');
  assert.equal(이관표검사({ version: 1, appliedAt: '2028-02-29', migratedItems: [] }), null, '윤년 2월 29일은 실제 날짜다');
});

test('③ [검수 GA3 · GA4 · GA5 · GA6 · GA7 · GA11] 문서 전체 <!-- · 코드 펜스(``` · ~~~) 금지: 주석 · 펜스 우회는 걸리고 정상 코드 스팬 문단 뒤 장부는 LF · CRLF 모두 통과한다', () => {
  const 머리 = '| 날짜 | 회차 | 부서 | 한 일 | 지금 상태 | 유호님 차례 |';
  const 구분 = '|---|---|---|---|---|---|';
  const 행 = '| 12-08 | 총괄 | 전체 | 요약 | 정상 | 없음 |';
  const 장부 = (...줄) => ['# 장부', '', ...줄, ''].join('\n');
  const 정상 = ['## 한눈에', '', 머리, 구분, 행];
  const 줄끝들 = (글) => [['LF', 글], ['CRLF', 글.replace(/\n/g, '\r\n')], ['CR', 글.replace(/\n/g, '\r')], ['BOM+CRLF', `\uFEFF${글.replace(/\n/g, '\r\n')}`]];
  for (const [끝, 글] of 줄끝들(장부(...정상))) assert.equal(작업장부표검사(글), null, `정상 장부(${끝})가 실패했다`);
  const 주석 = /HTML 주석\(<!--\)을 쓸 수 없다/;
  for (const [이름, 글] of [
    ['닫힌 주석(표 뒤)', 장부(...정상, '', '<!-- 메모 -->')],
    ['닫히지 않은 <!--', 장부('<!--', ...정상)],
    ['줄 앞 주석이 붙은 제목', 장부('<!-- 메모 -->## 한눈에', '', 머리, 구분, 행)],
    ['셀 안 주석의 |', 장부('## 한눈에', '', 머리, 구분, '| 12-08 | 총괄 <!-- a | b --> | 전체 | 요약 | 정상 | 없음 |')],
    ['구분선 셀 주석', 장부('## 한눈에', '', 머리, '|---<!-- 메모 -->|---|---|---|---|---|', 행)],
    ['첫 제목 끝 백틱 + 다음 줄 <!-- 교차', 장부('# 장부 `', '<!--', '`', ...정상)],
    ['코드 스팬 안 <!--', 장부('주의: `<!--` 는 주석 시작이다.', '', ...정상)],
    ['펜스 안 <!--', 장부('```html', '<!-- 펜스 안', '```', '', ...정상)],
  ]) {
    for (const [끝, 꾸민] of 줄끝들(글)) assert.match(String(작업장부표검사(꾸민)), 주석, `${이름}(${끝})이 통과했다`);
  }
  // 코드 펜스 표식(``` · ~~~)은 짝맞추기 없이 문서 어디에 있든 걸린다(GA4 · 검수 GA2 · GA3 — 펜스 예시 뒤 실제 장부도 정본 규칙상 실패)
  const 펜스 = /코드 펜스\(``` 또는 ~~~\)를 쓸 수 없다/;
  for (const [이름, 글] of [
    ['백틱 펜스 안 제목 · 표', 장부('```', ...정상, '```')],
    ['물결 펜스 안 제목 · 표', 장부('~~~', ...정상, '~~~')],
    ['들여쓴 긴 백틱 펜스 안 제목 · 표', 장부('   ````md', ...정상, '````')],
    ['닫히지 않은 펜스 안 제목 · 표', 장부('~~~~', ...정상)],
    ['짧은 닫는 펜스는 닫지 못한다', 장부('````', '```', ...정상, '````')],
    ['다른 글자 펜스는 닫지 못한다', 장부('```', '~~~', ...정상, '```')],
    ['펜스 밖 제목 + 펜스 안 표', 장부('## 한눈에', '', '```', 머리, 구분, 행, '```')],
    ['아스트라 반례: 목록 안 펜스와 목록 밖 펜스 엇갈림', 장부('- ~~~text', '  ~~~', '~~~', ...정상)],
    ['펜스 예시 뒤 실제 장부', 장부('```', '## 한눈에', 머리, '```', '', ...정상)],
    ['물결 펜스 예시 뒤 실제 장부', 장부('~~~', '## 한눈에', '~~~', '', ...정상, '', '## 다음 절')],
    ['표 뒤 문단 가운데 ```', 장부(...정상, '', '예: ```js 는 쓰지 않는다')],
    ['표 뒤 문단 가운데 ~~~', 장부(...정상, '', '물결 ~~~ 세 개')],
  ]) {
    for (const [끝, 꾸민] of 줄끝들(글)) assert.match(String(작업장부표검사(꾸민)), 펜스, `${이름}(${끝})이 통과했다`);
  }
  // 정상 통과: 일반 단일 백틱 코드 스팬이 든 두 줄 문단 뒤 실제 장부 표(GA7 · GA6 · GA11)
  for (const [이름, 글] of [
    ['코드 스팬 두 줄 문단 뒤 장부', 장부('표는 `node tools/오리진판.js` 로 본다.', '`## 한눈에` 아래 6열이다.', '', ...정상)],
    ['제목 끝 백틱 · 다음 줄 백틱 문단 뒤 장부', 장부('# 장부 `', '`', '', ...정상)],
  ]) {
    for (const [끝, 꾸민] of 줄끝들(글)) assert.equal(작업장부표검사(꾸민), null, `${이름}(${끝})이 오탐으로 걸렸다`);
  }
});

test('③ [검수 Fable P2] 원시 HTML 블록(< 시작 줄)으로 제목 · 표를 감싸면 걸리고, 실제 작업장부는 그대로 통과한다', () => {
  const 머리 = '| 날짜 | 회차 | 부서 | 한 일 | 지금 상태 | 유호님 차례 |';
  const 구분 = '|---|---|---|---|---|---|';
  const 행 = '| 12-08 | 총괄 | 전체 | 요약 | 정상 | 없음 |';
  const 장부 = (...줄) => ['# 장부', '', ...줄, ''].join('\n');
  const 정상 = ['## 한눈에', '', 머리, 구분, 행];
  const 원시 = /원시 HTML 블록\(< 시작 줄\)을 쓸 수 없다/;
  for (const [이름, 글] of [
    ['<pre> 감쌈', 장부('<pre>', ...정상, '', '</pre>')],
    ['<script> 감쌈', 장부('<script>', ...정상, '', '</script>')],
    ['<style> 감쌈', 장부('<style>', ...정상, '', '</style>')],
    ['<textarea> 감쌈', 장부('<textarea>', ...정상, '', '</textarea>')],
    ['<? 처리 명령', 장부('<?', ...정상, '', '?>')],
    ['<![CDATA[ 감쌈', 장부('<![CDATA[', ...정상, '', ']]>')],
    ['<!X 선언', 장부('<!X', ...정상, '', '>')],
    ['세 칸 들여쓴 <div>', 장부('   <div>', '', ...정상, '', '   </div>')],
    ['표 뒤 원시 HTML', 장부(...정상, '', '<pre>', '메모', '</pre>')],
  ]) {
    for (const 꾸민 of [글, 글.replace(/\n/g, '\r\n')]) assert.match(String(작업장부표검사(꾸민)), 원시, `${이름}이 통과했다`);
  }
  // 펜스로 감싼 < 시작 줄은 펜스 금지로 먼저 걸리고, 줄 가운데 <는 그대로 통과한다
  assert.match(String(작업장부표검사(장부('```html', '<pre>', '```', '', ...정상))), /코드 펜스/, '펜스로 감싼 <가 통과했다');
  assert.equal(작업장부표검사(장부('a < b 비교', '', ...정상)), null, '줄 가운데 <가 오탐으로 걸렸다');
  const 실제 = fs.readFileSync(path.join(__dirname, '..', 'docs', '오리진', '작업장부.md'), 'utf8');
  assert.equal(실제.split(/\r?\n/).filter((l) => /^[ ]{0,3}</.test(l)).length, 0, '실제 작업장부에 < 시작 줄이 있다');
  assert.equal(작업장부표검사(실제), null, '실제 작업장부가 실패했다');
});

test('③ [검수 GA9] 이관표 appliedAt은 0~99년 네 자리 날짜도 실제 달력으로 보고 없는 날 · 배열은 거절한다', () => {
  assert.equal(이관표검사({ version: 1, appliedAt: '0099-12-07', migratedItems: [] }), null, '0099-12-07이 거절되었다');
  assert.equal(이관표검사({ version: 1, appliedAt: '0004-02-29', migratedItems: [] }), null, '0004년 윤일이 거절되었다');
  assert.notEqual(이관표검사({ version: 1, appliedAt: '0099-02-29', migratedItems: [] }), null, '0099-02-29가 통과했다');
  assert.notEqual(이관표검사({ version: 1, appliedAt: '2026-02-30', migratedItems: [] }), null, '2026-02-30이 통과했다');
  assert.notEqual(이관표검사({ version: 1, appliedAt: ['2026-12-07'], migratedItems: [] }), null, '배열 appliedAt이 통과했다');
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
