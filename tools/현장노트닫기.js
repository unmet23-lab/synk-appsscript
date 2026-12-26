#!/usr/bin/env node
'use strict';
/**
 * 현장 노트 닫기 — 거대 현장 노트(docs/현장노트/*.md)에서 오래되고 아무도 가리키지 않는 `###` 항목을
 * docs/현장노트/지난기록/<이름>.md 끝으로 옮긴다(2026-12-02, 문서 비대화 방지의 마지막 빈틈).
 *
 * 왜: 현장 노트는 하루에도 여러 항목이 붙는데 지난기록으로 옮기는 일은 사람이 했다. 다섯 노트가 1,500줄을 넘었다.
 *   판정이 필요 없는 항목만 옮긴다. 아래 넷을 모두 채운 `###` 절(바로 위 줄의 단독 `<a id|name>` 앵커와 함께)이다.
 *   ① 제목 날짜(YYYY-MM-DD · `(MM-DD` · M월 D일 — 연도 없는 것은 기준일 기준 가장 가까운 과거)가 기준일보다 일수(기본 30일) 넘게 지났다.
 *      제목에 날짜가 없으면 그 절의 줄을 마지막으로 고친 커밋의 날(git blame, 아래 표시 줄은 빼고)을 쓴다. 이력을 못 읽으면 남긴다.
 *      본문에 `- 막음: <도구 파일>` 줄이 있으면 도구가 이미 막는 함정이라 이레만 지나면 옮긴다.
 *   ② 그 절의 앵커(제목 슬러그 · 안쪽 제목 슬러그 · 본문 `<a id|name>`)를 아무도 가리키지 않는다 —
 *      현장 카드 원장의 `원문` 칸, 활성 문서 · 코드(docs · tools · .claude · tests · experiences · 뿌리의 *.md,
 *      지난기록 · 보관 · node_modules · .git · 2MB 넘는 파일 제외)와 보관에 있는 트랙 기다림 · 후속 장의 `<파일명>#<앵커>`,
 *      같은 파일에서 남는 줄(머리말 · 먼저 볼 것 · 남는 절)의 `](#앵커)` — 남는 절이 가리키면 그 절도 남는다(고정점 반복).
 *   ③ 본문(제목 포함)에 일수 안의 날짜가 없다 — 「- 11-25 덧붙임」 · 「2026-11-28 정정」 같은 후속 줄이 있으면 남긴다.
 *   ④ 유호님 말씀이 글자 그대로 든 줄이 없다 — 담당 원문에 옮겼는지는 사람이 보고, 옮겼으면 `- 말씀 원문: <자리>` 줄을 적어 풀어 준다.
 *   그 밖에 같은 파일에 같은 제목 슬러그가 여럿이면(빼면 뒤 앵커의 -1 · -2가 밀린다) 남긴다.
 *   지우는 것은 없다. 절은 글자 그대로 지난기록 끝에 붙고 상대 링크만 한 칸 아래에 맞춘다.
 *   지난기록과 docs/_ops/보관의 글이 옮긴 절을 가리키면 그 링크도 지난기록으로 돌린다.
 *   지난기록에 같은 `###` 제목 줄이 이미 있으면 다시 붙이지 않고 원본에서만 뺀다(쓰다 끊긴 회차를 다시 돌려도 두 번 붙지 않게).
 *   그 제목 아래 본문이 이번 절과 다르면 빼지 않고 남긴다(원본의 고친 글을 잃지 않게).
 *   남는 절도 접는다 — 날짜로 시작하는 덧붙임은 일수가 지나면(6KB를 넘는 절은 이레) 지난기록의 「<제목> (앞선 기록)」으로 가고,
 *   절 끝에 지난기록을 가리키는 줄이 붙는다. 유호님 말씀이나 누가 가리키는 앵커가 든 덧붙임은 남긴다.
 *
 *   node tools/현장노트닫기.js                     미리 보기 — 이 작업본에서 옮길 것
 *   node tools/현장노트닫기.js --실행              이 작업본의 파일을 고친다(올리지 않는다, 공용 작업본에서는 거절)
 *   node tools/현장노트닫기.js --올리기 [--실행]   origin 판에서 고쳐 올린다 — %LOCALAPPDATA%\synk\현장노트닫기의 잠깐 쓰는 sparse 사본에서
 *                                                  tools/lib/git-publish-core.cjs 올리기로. 옮길 절이 --최소(기본 1)보다 적으면 사본도 커밋도 없이 끝낸다.
 *                                                  사본에서 고친 뒤 현장 카드 점검(tools/현장주입.js 점검, 노트 확인 포함) 오류가 하나라도 있으면 올리지 않는다.
 *                                                  아침 점검(tools/아침점검.js)이 매일 09시에 부른다.
 *   공통: --일수 N(기본 30) · --최소 N(기본 1) · --오늘 YYYY-MM-DD(시험용) · --저장소 <폴더> · --json
 *
 * 되돌리기: 옮긴 커밋을 git revert 하거나, 지난기록의 그 절을 원래 파일의 맞는 절로 다시 붙인다(지난기록 쪽 링크는 ../ 하나가 더 붙어 있다).
 * 시험: node --test tests/현장노트닫기.test.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { 공용작업본 } = require('./lib/공용작업본.js');
const { 기다림, 후속 } = require('./lib/트랙파일.js');
const { 검산, 이어져있나, 잠그기 } = require('./기록닫기.js');

const 하루 = 86400000;
const 노트폴더 = 'docs/현장노트';
const 카드폴더 = 'docs/현장카드';
const 노트경로 = (이름) => `${노트폴더}/${이름}`;
const 보관경로 = (이름) => `${노트폴더}/지난기록/${이름}`;
const 보관폴더들 = [`${노트폴더}/지난기록`, 'docs/_ops/보관'];
const 기본일수 = 30;
const 막은일수 = 7;
const 큰절 = 6 * 1024;
const 기본최소 = 1;
const 다시한도 = 3;
const 큰파일 = 2 * 1024 * 1024;
/** 참조를 찾는 활성 자리 — 뿌리 바로 아래의 *.md(AGENTS · DESIGN …)도 본다. */
const 활성폴더 = ['docs', 'tools', '.claude', 'tests', 'experiences'];
const 뺄폴더 = new Set(['지난기록', '보관', 'node_modules', '.git']);
/** 글이 아닌 파일 — 훑기에서 바로 건너뛴다(그 밖은 NUL 글자로 한 번 더 거른다). */
const 그림확장자 = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.bmp', '.ico', '.tif', '.tiff', '.psd', '.heic',
  '.mp4', '.mov', '.webm', '.mkv', '.avi', '.m4v', '.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.opus',
  '.pdf', '.zip', '.7z', '.gz', '.tgz', '.rar', '.tar', '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.node', '.wasm', '.blend', '.glb', '.fbx', '.safetensors', '.ckpt', '.pt', '.onnx',
  '.npy', '.npz', '.db', '.sqlite', '.hwp', '.hwpx', '.docx', '.xlsx', '.pptx', '.key', '.jar', '.class', '.pyc']);

// ── 글 조각 ─────────────────────────────────────────────────────────────────

/** 오늘(YYYY-MM-DD) — 기록닫기와 같은 기준(이 PC의 달력 날짜). */
function 오늘문자(기준) {
  if (기준) { if (날값(기준) === null) throw new Error(`--오늘은 YYYY-MM-DD로 준다: ${기준}`); return 기준; }
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
/** 있는 날짜면 UTC 자정 값, 아니면 null(2월 30일 같은 것도 null). */
function 날짜값(y, m, d) {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const v = Date.UTC(y, m - 1, d);
  const t = new Date(v);
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? v : null;
}
function 날값(글) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(글 || ''));
  return m ? 날짜값(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}
/** 연도 없는 달-일 → 기준일에서 가장 가까운 과거(기준일 당일 포함). */
function 달일값(m, d, 오늘값) {
  const y = new Date(오늘값).getUTCFullYear();
  for (const 해 of [y, y - 1, y - 2]) {   // 2월 29일은 윤년까지 거슬러 간다
    const v = 날짜값(해, m, d);
    if (v !== null && v <= 오늘값) return v;
  }
  return null;
}

/** 제목 날짜 — YYYY-MM-DD, `(MM-DD`, M월 D일 가운데 가장 늦은 것. 못 읽으면 null. */
function 제목날짜(제목, 오늘값) {
  const 값들 = [];
  for (const m of 제목.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) { const v = 날짜값(+m[1], +m[2], +m[3]); if (v !== null) 값들.push(v); }
  for (const m of 제목.matchAll(/\((\d{1,2})-(\d{1,2})(?![\d])/g)) { const v = 달일값(+m[1], +m[2], 오늘값); if (v !== null) 값들.push(v); }
  for (const m of 제목.matchAll(/(?<!\d)(\d{1,2})월\s*(\d{1,2})일/g)) { const v = 달일값(+m[1], +m[2], 오늘값); if (v !== null) 값들.push(v); }
  return 값들.length ? Math.max(...값들) : null;
}

/** 한 줄에 든 모든 날짜(후속 덧붙임 찾기) — YYYY-MM-DD · YYYYMMDD · MM-DD(두 자리) · M월 D일. */
function 줄날짜들(줄, 오늘값) {
  const 값들 = [];
  for (const m of 줄.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) { const v = 날짜값(+m[1], +m[2], +m[3]); if (v !== null) 값들.push(v); }
  for (const m of 줄.matchAll(/(?<!\d)(20\d{2})(\d{2})(\d{2})(?!\d)/g)) { const v = 날짜값(+m[1], +m[2], +m[3]); if (v !== null) 값들.push(v); }
  for (const m of 줄.matchAll(/(?<![\d-])(\d{2})-(\d{2})(?![\d-])/g)) { const v = 달일값(+m[1], +m[2], 오늘값); if (v !== null) 값들.push(v); }
  for (const m of 줄.matchAll(/(?<!\d)(\d{1,2})월\s*(\d{1,2})일/g)) { const v = 달일값(+m[1], +m[2], 오늘값); if (v !== null) 값들.push(v); }
  return 값들;
}

const 줄들로 = (글) => String(글).split('\n');
const 맨줄 = (줄) => 줄.replace(/\r$/, '');
/** 그 글의 줄끝 — 줄의 절반 넘게 CRLF면 CRLF. */
const 줄끝 = (글) => { const 다 = (글.match(/\n/g) || []).length, cr = (글.match(/\r\n/g) || []).length; return cr > 다 - cr ? '\r' : ''; };
const 울타리줄 = (l) => /^\s*(?:```+|~~~+)[^`]*$/.test(l);
const 제목줄 = (l) => /^(#{1,6})[ \t]+(.*?)[ \t]*$/.exec(l);
const 앵커줄 = (l) => /^\s*(?:<a\s+(?:id|name)\s*=\s*["'][^"']+["'][^>]*>\s*<\/a>\s*)+$/i.test(l);
const 막음줄 = (l) => /^\s*- (?:\*\*)?막음:/.test(l);
const 말씀줄 = (l) => /유호님[^「」]{0,30}「[^」]+」/.test(l);
const 말씀원문줄 = (l) => /^\s*- (?:\*\*)?말씀 원문:/.test(l);
const 덧붙임줄 = (l) => /^- (?:<a [^>]*><\/a>\s*)*(?:\*\*)?(?:덧붙임|더함|정정|다시 겪음|\d{4}-\d{2}-\d{2}|\d{1,2}-\d{1,2}(?!\d)|\d{1,2}월 \d{1,2}일)/.test(l);
const 접은줄 = (이름) => `- 앞선 기록은 [지난기록](지난기록/${이름})에 있다.`;
const 앵커들뽑기 = (l) => [...l.matchAll(/<a\s+(?:[^>]*?\s)?(?:id|name)\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);

/** 깃허브 꼴 제목 슬러그(중복 번호 전). */
function 슬러그(제목) {
  return 제목.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').trim().toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\s-]/gu, '').replace(/\s/g, '-');
}
/** 느슨한 앵커 — 글자 · 숫자만 남긴다. 슬러그 계산이 깃허브와 붙임표 · 기호 하나 다르게 나와도 가리킴을 놓치지 않게(더 많이 지키는 쪽). */
const 느슨 = (앵커) => { let s = String(앵커 || ''); try { s = decodeURIComponent(s); } catch { /* 그대로 */ } return s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); };

/**
 * 옮긴 줄의 상대 링크를 지난기록 폴더(한 칸 아래)에 맞춘다. 백틱 안은 건드리지 않는다(기록닫기 링크맞추기와 같은 규칙).
 *   http: · mailto: · C:\ · /뿌리 → 그대로 / #앵커 → ../<원본>#앵커 / 지난기록/X → X / ./X → ../X / 그 밖 → ../ + 그대로
 */
function 링크맞추기(줄, 원본이름) {
  return 줄.split('`').map((조각, i) => (i % 2 ? 조각 : 조각.replace(/\]\((<?)([^)\s>]*)/g, (전부, 꺾쇠, 곳) => {
    if (!곳) return 전부;
    if (/^([a-zA-Z][a-zA-Z0-9+.-]*:|\/|\\)/.test(곳)) return 전부;
    if (곳[0] === '#') return `](${꺾쇠}../${원본이름}${곳}`;
    if (곳.startsWith('지난기록/')) return `](${꺾쇠}${곳.slice('지난기록/'.length)}`;
    if (곳.startsWith('./')) return `](${꺾쇠}../${곳.slice(2)}`;
    return `](${꺾쇠}../${곳}`;
  }))).join('`');
}

/** 지난기록 줄에서 원본의 앵커를 가리키던 링크 가운데, 그 앵커도 지난기록으로 온 것은 이 파일 안의 앵커로 바꾼다. 앵커들을 주지 않으면 모두 바꾼다. */
const 앵커돌리기 = (줄, 이름, 앵커들) => 줄.split('`').map((조각, i) => (i % 2 ? 조각 : 조각.replace(/\]\((<?)([^)#\s>]+)#([^)\s>]+)/g, (전부, 꺾쇠, 파일, 앵커) => {
  let 곳 = 파일;
  try { 곳 = decodeURIComponent(파일); } catch { /* 그대로 */ }
  return 곳 === `../${이름}` && (!앵커들 || 앵커들.has(느슨(앵커))) ? `](${꺾쇠}#${앵커}` : 전부;
}))).join('`');
/** 지난기록 글 전체에서 앵커를 돌린다. 코드 울타리 안과 줄끝은 그대로 둔다. */
function 보관앵커돌리기(글, 이름, 앵커들) {
  if (!글 || !앵커들.size) return 글;
  const 줄 = 줄들로(글), { 울타리안 } = 노트읽기(줄.map(맨줄));
  return 줄.map((l, i) => (울타리안[i] ? l : 앵커돌리기(l, 이름, 앵커들))).join('\n');
}

/** 보관 글(자리)에서 노트의 옮긴 앵커를 가리키는 링크를 그 노트의 지난기록으로 돌린다. 옮긴: Map<노트 이름, Set<느슨한 앵커>> */
function 보관링크돌리기(글, 자리, 옮긴) {
  const 방 = path.posix.dirname(자리), 줄 = 줄들로(글), { 울타리안 } = 노트읽기(줄.map(맨줄));
  return 줄.map((l, i) => (울타리안[i] ? l : l.split('`').map((조각, k) => (k % 2 ? 조각 : 조각.replace(/\]\((<?)([^)#\s>:]+)#([^)\s>]+)/g, (전부, 꺾쇠, 파일, 앵커) => {
    let 곳 = 파일;
    try { 곳 = decodeURIComponent(파일); } catch { /* 그대로 */ }
    const 노트 = path.posix.join(방, 곳), 이름 = path.posix.basename(노트);
    return 노트 === 노트경로(이름) && 옮긴.get(이름)?.has(느슨(끝다듬기(앵커))) ? `](${꺾쇠}${path.posix.relative(방, 보관경로(이름))}#${앵커}` : 전부;
  }))).join('`'))).join('\n');
}

/** 같은 파일 안 가리킴 — `](#앵커)` · `](<#앵커>)` · href="#앵커". */
function 안쪽가리킴(줄, 모음) {
  for (const m of 줄.matchAll(/\]\(<?#([^)\s>]+)/g)) 모음.add(느슨(끝다듬기(m[1])));
  for (const m of 줄.matchAll(/href\s*=\s*["']#([^"']+)["']/gi)) 모음.add(느슨(m[1]));
}
const 끝다듬기 = (s) => s.replace(/[.,:;!?。、’”*]+$/u, '');

// ── 한 노트 ─────────────────────────────────────────────────────────────────

/**
 * 노트 글 → 제목들과 `###` 절들. 코드 울타리 안의 제목은 제목이 아니다.
 * 절: { 제목, 제목번호, 시작(앞 앵커 줄 포함), 끝(다음 덩어리 시작), 절이름(위 ## 제목), 슬러그들 }
 */
function 노트읽기(맨) {
  const 제목들 = [];
  let 울타리 = false;
  const 울타리안 = new Array(맨.length).fill(false);
  for (let i = 0; i < 맨.length; i++) {
    if (울타리줄(맨[i])) { 울타리안[i] = true; 울타리 = !울타리; continue; }
    if (울타리) { 울타리안[i] = true; continue; }
    const h = 제목줄(맨[i]);
    if (h) 제목들.push({ 줄: i, 깊이: h[1].length, 글: h[2], 슬러그: 슬러그(h[2]) });
  }
  // 덩어리 시작 — 깊이 3 이하 제목(바로 위 단독 앵커 줄들 포함)
  const 시작자리 = (h) => {
    let s = h.줄;
    for (let i = s - 1; i >= 0 && !울타리안[i] && (앵커줄(맨[i]) || !맨[i].trim()); i--) if (맨[i].trim()) s = i;
    return s;
  };
  const 경계 = 제목들.filter((h) => h.깊이 <= 3).map((h) => ({ h, 시작: 시작자리(h) }));
  const 절들 = [];
  let 절이름 = '';
  for (let k = 0; k < 경계.length; k++) {
    const { h, 시작 } = 경계[k];
    if (h.깊이 <= 2) { if (h.깊이 === 2) 절이름 = h.글; continue; }
    const 끝 = k + 1 < 경계.length ? 경계[k + 1].시작 : 맨.length;
    const 안제목 = 제목들.filter((x) => x.줄 >= h.줄 && x.줄 < 끝);
    절들.push({ 제목: h.글, 제목줄: h.줄, 시작, 끝, 절이름, 안제목 });
  }
  return { 제목들, 절들, 울타리안 };
}

/**
 * 한 노트에서 옮길 절을 골라 원본 · 지난기록 새 글을 만든다(순수 함수 — 파일을 읽고 쓰지 않는다).
 * 바깥가리킴: Set<느슨한 앵커> — 카드 원장 · 활성 문서가 이 파일을 가리키는 앵커.
 * 고친날: () => [줄마다 마지막으로 고친 때] | null — 제목에 날짜가 없는 절이 있을 때만 부른다.
 * 돌려주는 것: { 문, 보관글(안 바꾸면 null), 옮김: [{제목, 절, 날짜, 붙임}], 남김: [{제목, 까닭}], 옮긴줄, 붙은줄, 붙인줄, 셈 }
 */
function 노트넘기기(문, 보관글, { 이름, 오늘, 일수 = 기본일수, 바깥가리킴 = new Set(), 고친날 = () => null } = {}) {
  const 날 = 오늘문자(오늘);
  const 오늘값 = 날값(날);
  const 셈 = { 절: 0, 날짜없음: 0, 기간안: 0, 최근덧붙임: 0, 말씀: 0, 같은제목: 0, 가리킴: 0, 안쪽가리킴: 0, 본문다름: 0, 옮김: 0 };
  const 빈 = { 문, 보관글: null, 옮김: [], 남김: [], 옮긴줄: [], 붙은줄: [], 붙인줄: [], 셈 };
  if (문 === null || 문 === undefined) return { ...빈, 멈춤: `${이름}을 읽지 못했다` };
  const 줄 = 줄들로(문), 맨 = 줄.map(맨줄);
  const { 제목들, 절들, 울타리안 } = 노트읽기(맨);
  셈.절 = 절들.length;
  const 슬러그수 = new Map();
  for (const h of 제목들) 슬러그수.set(h.슬러그, (슬러그수.get(h.슬러그) || 0) + 1);

  const 보관맨 = 보관글 === null || 보관글 === undefined ? [] : 줄들로(보관글).map(맨줄);
  const 보관제목 = new Set(보관맨.filter((l) => /^###\s/.test(l)));
  const 견줄보관 = 보관맨.map((l) => 앵커돌리기(l, 이름));
  const 남김 = [];
  const 후보 = [];
  let 줄날;
  for (const s of 절들) {
    const 절줄 = 맨.slice(s.제목줄, s.끝);
    let 날짜 = 제목날짜(s.제목, 오늘값);
    if (날짜 === null) {
      if (줄날 === undefined) 줄날 = 고친날();
      const 날들 = 줄날 ? 절줄.map((l, i) => (!l.trim() || 막음줄(l) || 말씀원문줄(l) ? 0 : 줄날[s.제목줄 + i])) : [undefined];
      if (날들.includes(undefined)) { 셈.날짜없음++; continue; }
      날짜 = Math.max(...날들);
    }
    const 기한 = 절줄.some(막음줄) ? Math.min(막은일수, 일수) : 일수;
    const 안지남 = (v) => Math.floor((오늘값 - v) / 하루) <= 기한;
    if (안지남(날짜)) { 셈.기간안++; continue; }
    // 후속 덧붙임 — 제목과 본문의 어느 줄에든 일수 안(앞날 포함)의 날짜가 있으면 남긴다
    if (절줄.some((l) => 줄날짜들(l, 오늘값).some(안지남))) { 셈.최근덧붙임++; continue; }
    if (절줄.some(말씀줄) && !절줄.some(말씀원문줄)) { 셈.말씀++; continue; }
    if (s.안제목.some((h) => 슬러그수.get(h.슬러그) > 1)) { 셈.같은제목++; 남김.push({ 제목: s.제목, 까닭: '같은 제목 슬러그가 파일에 여럿이다(빼면 뒤 앵커 번호가 밀린다)' }); continue; }
    const 앵커 = new Set(s.안제목.map((h) => 느슨(h.슬러그)));
    for (let i = s.시작; i < s.끝; i++) for (const a of 앵커들뽑기(맨[i])) 앵커.add(느슨(a));
    앵커.delete('');
    s.앵커 = 앵커;
    if ([...앵커].some((a) => 바깥가리킴.has(a))) { 셈.가리킴++; continue; }
    후보.push(s);
  }

  // 남는 줄이 가리키는 후보는 남긴다 — 남긴 후보의 줄도 남는 줄이 되니 바뀌지 않을 때까지 되풀이한다
  let 고른 = 후보;
  for (;;) {
    const 뺄 = new Set();
    for (const s of 고른) for (let i = s.시작; i < s.끝; i++) 뺄.add(i);
    const 안 = new Set();
    for (let i = 0; i < 맨.length; i++) if (!뺄.has(i)) 안쪽가리킴(맨[i], 안);
    const 다음 = 고른.filter((s) => ![...s.앵커].some((a) => 안.has(a)));
    셈.안쪽가리킴 += 고른.length - 다음.length;
    if (다음.length === 고른.length) break;
    고른 = 다음;
  }

  // 지난기록에 같은 제목 줄이 이미 있으면: 본문까지 이어져 있으면 원본에서만 빼고, 다르면 남긴다
  const 붙일덩이 = [];
  const 최종 = [];
  for (const s of 고른) {
    const 원 = [];
    for (let i = s.시작; i < s.끝; i++) 원.push(울타리안[i] ? 맨[i] : 링크맞추기(맨[i], 이름));
    while (원.length && 원[원.length - 1].trim() === '') 원.pop();
    const 제목글 = 링크맞추기(맨[s.제목줄], 이름);
    let 붙임 = true;
    if (보관제목.has(제목글)) {
      if (!이어져있나(견줄보관, 원.map((l) => 앵커돌리기(l, 이름)))) { 셈.본문다름++; 남김.push({ 제목: s.제목, 까닭: '같은 제목이 지난기록에 있는데 본문이 다르다(손으로 합친다)' }); continue; }
      붙임 = false;
    }
    s.옮길글 = 원; s.제목글 = 제목글; s.붙임 = 붙임;
    최종.push(s);
    if (붙임) 붙일덩이.push(s);
  }
  셈.옮김 = 최종.length;
  if (!최종.length) return { ...빈, 남김 };
  const 간앵커 = new Set(최종.flatMap((s) => [...s.앵커]));
  for (const s of 최종) {
    s.옮길글 = s.옮길글.map((l, k) => (울타리안[s.시작 + k] ? l : 앵커돌리기(l, 이름, 간앵커)));
    s.제목글 = 앵커돌리기(s.제목글, 이름, 간앵커);
  }
  const 앞보관 = 보관앵커돌리기(보관글, 이름, 간앵커);

  // 원본에서 뺀다 — 줄끝은 줄에 붙은 그대로 남는다
  const 뺄 = new Set();
  for (const s of 최종) for (let i = s.시작; i < s.끝; i++) 뺄.add(i);
  const 새 = [];
  for (let i = 0; i < 줄.length; i++) if (!뺄.has(i)) 새.push(줄[i]);
  let 새문 = 새.join('\n');
  // 끝 줄바꿈은 원본 그대로 — 마지막 절을 빼서 끝 줄바꿈이 사라지거나 앞줄의 \r만 남지 않게
  if (문.endsWith('\n')) { if (새문.length && !새문.endsWith('\n')) 새문 += 새문.endsWith('\r') ? '\n' : (줄끝(문) ? '\r\n' : '\n'); }
  else if (새문.endsWith('\r')) 새문 = 새문.slice(0, -1);

  // 지난기록 끝에 붙인다 — 원래 ## 절 이름으로 묶는다. 줄끝은 지난기록 것(새 파일이면 원본 것)을 따른다
  let 새보관 = 앞보관 === 보관글 ? null : 앞보관;
  const 붙인줄 = [];
  if (붙일덩이.length) {
    const 덩어리 = [];
    let 앞절 = null;
    for (const s of 붙일덩이) {
      if (s.절이름 !== 앞절) {
        if (덩어리.length) 덩어리.push('');
        덩어리.push(`## ${s.절이름 || '현장 노트'}에서 (${날} 자동 이관 · ${일수}일 지남)`, '');
        앞절 = s.절이름;
      } else 덩어리.push('');
      덩어리.push(...s.옮길글);
      붙인줄.push(...s.옮길글);
    }
    const 있음 = 보관글 !== null && 보관글 !== undefined;
    const cr = 있음 ? 줄끝(보관글) : 줄끝(문);
    let 앞;
    if (있음) 앞 = 줄들로(앞보관);
    else {
      const 큰제목 = 맨.find((l) => /^#\s/.test(l));
      const 이름만 = 이름.replace(/\.md$/, '');
      앞 = [`${큰제목 ? 큰제목.trim() : `# 현장 노트 · ${이름만}`} · 지난 기록`, '',
        `> [${이름만}](../${이름})에서 옮긴 항목이다(글은 그대로, 상대 링크만 이 폴더에 맞춤). 같은 증상을 다시 겪으면 그 항목을 원래 파일의 맞는 절로 되돌리고 고친다.`]
        .map((l) => l + cr);
    }
    while (앞.length && 맨줄(앞[앞.length - 1]) === '') 앞.pop();
    const 뒤 = ['', ...덩어리, ''];
    새보관 = [...앞, ...뒤.map((l, i) => (i === 뒤.length - 1 ? l : l + cr))].join('\n');
  }
  return {
    문: 새문, 보관글: 새보관,
    옮김: 최종.map((s) => ({ 제목: s.제목, 절: s.절이름, 붙임: s.붙임 })),
    남김, 옮긴줄: [...뺄].sort((a, b) => a - b).map((i) => 줄[i]),
    붙은줄: 최종.flatMap((s) => s.옮길글), 붙인줄, 제목글들: 최종.map((s) => s.제목글), 앞보관, 간앵커, 셈,
  };
}

/** 절 안의 글머리 덩이들 [시작, 끝) — 위에 붙은 앵커 줄과 아래 들여 쓴 줄, 이어진 코드 울타리를 함께 묶는다. */
function 덩이들(맨, 울타리안, 앞, 끝) {
  const 글머리 = (i) => !울타리안[i] && /^(?:[-*]|\d+\.) /.test(맨[i]);
  const 묶음 = [];
  for (let i = 앞; i < 끝; i++) {
    if (!글머리(i)) continue;
    let 뒤 = i + 1;
    for (; 뒤 < 끝 && !글머리(뒤); 뒤++) {
      if (울타리안[뒤]) continue;
      if (/^(?:<a |\||#)/.test(맨[뒤])) break;
      if (맨[뒤].trim()) continue;
      let 다음 = 뒤;
      while (다음 < 끝 && !맨[다음].trim()) 다음++;
      if (다음 >= 끝 || !/^\s/.test(맨[다음])) break;
    }
    let 처음 = i;
    while (처음 > 앞 && 앵커줄(맨[처음 - 1])) 처음--;
    묶음.push([처음, 뒤]);
    i = 뒤 - 1;
  }
  return 묶음;
}

/**
 * 남는 절에서 오래된 덧붙임을 접는다(순수 함수). 고쳐 쓰는 도구의 이력이 절 하나에 몇십 KB씩 쌓이지 않게 한다.
 * 돌려주는 것: { 문, 검산문(가리키는 줄을 넣기 전), 보관글(안 바꾸면 null), 접음: [제목], 옮긴줄, 붙은줄, 붙인줄 }
 */
function 절접기(문, 보관글, { 이름, 오늘, 일수 = 기본일수, 바깥가리킴 = new Set() } = {}) {
  const 날 = 오늘문자(오늘), 오늘값 = 날값(날);
  const 줄 = 줄들로(문), 맨 = 줄.map(맨줄);
  const { 절들, 울타리안 } = 노트읽기(맨);
  const 가리킨 = new Set(바깥가리킴);
  for (const l of 맨) 안쪽가리킴(l, 가리킨);
  // 덧붙임의 나이는 줄 머리에 적힌 날짜로만 잰다(「- 10-01 덧붙임:」, 「- 덧붙임(10-01):」). 본문의 날짜와 숫자는 다시 볼 날이거나 「10-20초」일 수 있다
  const 머리날들 = (l) => 줄날짜들(/^- (?:<a [^>]*><\/a>\s*)*(?:[^:：\n]{0,60}(?=[:：])|(?:\*\*)?(?:(?:덧붙임|더함|정정|다시 겪음)\s*[(（]?)?\s*(?:\d{1,2}월 ?\d{1,2}일|(?:20\d{2}-)?\d{1,2}-\d{1,2}(?![\d-]|\s*[분초시개명장건회편자줄%])))/.exec(l)?.[0] || '', 오늘값);
  const 지남 = (글, 기한) => {
    const 머리 = 머리날들(글.find((l) => !앵커줄(l)));
    return 머리.length > 0 && [...머리, ...글.flatMap((l) => 줄날짜들(l, 오늘값))].every((x) => Math.floor((오늘값 - x) / 하루) > 기한);
  };
  const 보관맨 = 보관글 === null || 보관글 === undefined ? [] : 줄들로(보관글).map(맨줄);
  const 뺄 = new Set(), 넣을 = new Map(), 접음 = [], 옮긴줄 = [], 붙은줄 = [], 붙인줄 = [], 덩어리 = [], 간앵커 = new Set();
  for (const s of 절들) {
    const 절줄 = 맨.slice(s.제목줄, s.끝);
    const 기한 = Buffer.byteLength(절줄.join('\n')) > 큰절 ? Math.min(막은일수, 일수) : 일수;
    // 덧붙임 줄 뒤에 이어진 증상 · 고침 줄은 그 덧붙임의 것이다. 절에 처음 나오는 이름표면 절의 것이라 남긴다
    const 덧붙임들 = [], 이름표들 = new Set();
    let 묶음 = null;
    for (const [a, b] of 덩이들(맨, 울타리안, s.제목줄 + 1, s.끝)) {
      const 첫 = 맨.slice(a, b).find((l) => !앵커줄(l));
      const 이름표 = /^- (?:\*\*)?(증상|원인|고침|다시 확인|막음|말씀 원문)/.exec(첫)?.[1];
      if (덧붙임줄(첫)) 덧붙임들.push(묶음 = [[a, b]]);
      else if (묶음 && 첫 !== 접은줄(이름) && !(이름표 && !이름표들.has(이름표))) 묶음.push([a, b]);
      else { 묶음 = null; if (이름표) 이름표들.add(이름표); }
    }
    const 접을 = 덧붙임들.filter((덩) => {
      const 글 = 덩.flatMap(([a, b]) => 맨.slice(a, b));
      const 뒷줄 = 맨.slice(덩.at(-1)[1], s.끝).find((l) => l.trim());
      if (/^\|/.test(뒷줄 || '')) return false;   // 들여 쓰지 않은 표가 이어지면 표만 남는다
      return 지남(글, 기한) && !글.some((l) => 말씀줄(l) || 앵커들뽑기(l).some((x) => 가리킨.has(느슨(x))));
    }).flat();
    if (!접을.length) continue;
    const 원 = 접을.flatMap(([a, b]) => { const 글 = []; for (let i = a; i < b; i++) { 뺄.add(i); 글.push(울타리안[i] ? 맨[i] : 링크맞추기(맨[i], 이름)); } return 글; });
    접음.push(s.제목);
    for (const l of 원) for (const a of 앵커들뽑기(l)) 간앵커.add(느슨(a));
    붙은줄.push(...원);
    if (!이어져있나(보관맨, 원)) {
      const 제목글 = `${링크맞추기(맨[s.제목줄], 이름)} (앞선 기록)`;
      덩어리.push('', 제목글, ...원);
      붙인줄.push(제목글, ...원);
    }
    if (!절줄.includes(접은줄(이름))) {
      let 끝줄 = s.끝 - 1;
      while (끝줄 > s.제목줄 && (뺄.has(끝줄) || !맨[끝줄].trim())) 끝줄--;
      넣을.set(끝줄, 접은줄(이름));
    }
  }
  if (!접음.length) return { 문, 검산문: 문, 보관글: null, 접음, 옮긴줄, 붙은줄, 붙인줄 };
  const cr = 줄끝(문), 새 = [], 검산새 = [];
  줄.forEach((l, i) => {
    if (뺄.has(i)) { 옮긴줄.push(l); return; }
    새.push(l); 검산새.push(l);
    if (넣을.has(i)) 새.push(넣을.get(i) + cr);
  });
  const 앞보관 = 보관앵커돌리기(보관글, 이름, 간앵커);
  let 새보관 = 앞보관 === 보관글 ? null : 앞보관;
  if (덩어리.length) {
    const 보관cr = 줄끝(보관글 ?? 문);
    const 앞 = 줄들로(앞보관 ?? `# 현장 노트 · ${이름.replace(/\.md$/, '')} · 지난 기록${보관cr}\n`);
    while (앞.length && 맨줄(앞[앞.length - 1]) === '') 앞.pop();
    새보관 = [...앞, ...['', `## 남은 항목의 앞선 기록 (${날} 자동 이관)`, ...덩어리].map((l) => l + 보관cr), ''].join('\n');
  }
  return { 문: 새.join('\n'), 검산문: 검산새.join('\n'), 보관글: 새보관, 앞보관, 간앵커, 접음, 옮긴줄, 붙은줄, 붙인줄 };
}

/** 지난기록의 옛 글에서 바뀐 것이 링크 주소뿐인지 보고 바꾼 글을 돌려준다. */
function 앵커만바뀜(이름, 옛보관, 앞보관) {
  const 주소빼기 = (글) => String(글 ?? '').replace(/\]\([^)\n]*\)/g, '](…)');
  if (주소빼기(옛보관) !== 주소빼기(앞보관)) throw new Error(`${이름}: 보관의 옛 내용이 바뀌었다`);
  return 앞보관;
}

/** 쓰기 전 검산 — 줄 단위(기록닫기 검산)에 더해, 빠진 절의 제목 줄이 모두 새 지난기록에 있는지 본다. 어긋나면 던진다. */
function 노트검산(이름, 옛문, r, 옛보관) {
  const 뒤보관 = r.보관글 === null ? 옛보관 : r.보관글;
  검산(이름, 옛문, r.문, r.옮긴줄, [[앵커만바뀜(이름, 옛보관, r.앞보관), 뒤보관, r.붙은줄, r.붙인줄]]);
  const 든 = new Set(줄들로(뒤보관 || '').map(맨줄));
  const 빠짐 = r.제목글들.filter((t) => !든.has(t));
  if (빠짐.length) throw new Error(`${이름}: 옮긴 절의 제목 ${빠짐.length}개가 지난기록에 없다 — 「${[...빠짐[0]].slice(0, 40).join('')}」`);
}

// ── 가리킴 모으기 ────────────────────────────────────────────────────────────

/** 파일 이름이 글에 나타날 수 있는 꼴 — 그대로 · 퍼센트 인코딩(대문자 · 소문자). */
const 이름꼴들 = (이름) => { const e = encodeURIComponent(이름); return [...new Set([이름, e, e.replace(/%[0-9A-F]{2}/g, (x) => x.toLowerCase())])]; };
const 바늘들 = (이름들) => 이름들.flatMap((n) => 이름꼴들(n).map((꼴) => `${꼴}#`));
const 지난기록앞 = /(?:지난기록|%EC%A7%80%EB%82%9C%EA%B8%B0%EB%A1%9D)[/\\]$/i;

/** 글에서 `<노트 이름>#<앵커>`를 뽑아 모음(Map<이름, Set<느슨한 앵커>>)에 더한다. 지난기록/<이름>#…은 지난기록을 가리키므로 뺀다. */
function 가리킴뽑기(글, 이름들, 모음) {
  for (const 이름 of 이름들) {
    for (const 꼴 of 이름꼴들(이름)) {
      const 바늘 = `${꼴}#`;
      for (let i = 글.indexOf(바늘); i >= 0; i = 글.indexOf(바늘, i + 1)) {
        if (지난기록앞.test(글.slice(Math.max(0, i - 48), i))) continue;
        const m = /^[^\s)\]>"'`|,;{}]+/.exec(글.slice(i + 바늘.length, i + 바늘.length + 600));
        if (!m) continue;
        const a = 느슨(끝다듬기(m[0]));
        if (!a) continue;
        if (!모음.has(이름)) 모음.set(이름, new Set());
        모음.get(이름).add(a);
      }
    }
  }
}

/** 카드 원장의 `원문` 칸에서 docs/현장노트/<이름>#<앵커>를 뽑는다. 읽지 못한 원장은 글 그대로 훑는다(더 많이 지키는 쪽). */
function 카드가리킴(글, 이름들, 모음) {
  let 내용;
  try { 내용 = JSON.parse(String(글).replace(/^\uFEFF/, '')); } catch { 가리킴뽑기(String(글), 이름들, 모음); return; }
  for (const c of Array.isArray(내용 && 내용.카드) ? 내용.카드 : []) {
    const 원문 = String((c && c.원문) || '').trim().replace(/\\/g, '/');
    const k = 원문.indexOf('#');
    if (k < 0) continue;
    const 파일 = 원문.slice(0, k), 앵커 = 원문.slice(k + 1);
    for (const 이름 of 이름들) if (파일 === 노트경로(이름) || 파일 === `./${노트경로(이름)}`) {
      if (!모음.has(이름)) 모음.set(이름, new Set());
      모음.get(이름).add(느슨(앵커));
    }
  }
}

/** 보기(작업본 · origin 판)에서 바깥 가리킴을 모은다 → Map<이름, Set<느슨한 앵커>>. */
function 바깥가리킴모으기(보기, 이름들) {
  const 모음 = new Map();
  for (const p of 보기.카드목록()) { const 글 = 보기.읽기(p); if (글 !== null) 카드가리킴(글, 이름들, 모음); }
  for (const [, 글] of 보기.참조글들(바늘들(이름들))) 가리킴뽑기(글, 이름들, 모음);
  // 아직 열린 일을 적는 두 장은 보관 폴더에 있어 활성 자리를 훑을 때 빠진다
  for (const p of [기다림, 후속]) { const 글 = 보기.읽기(p); if (글 !== null) 가리킴뽑기(글, 이름들, 모음); }
  return 모음;
}

// ── 보기: 작업본(파일) · origin 판(git) ─────────────────────────────────────

const 읽기 = (파일) => { try { return fs.readFileSync(파일, 'utf8'); } catch (e) { if (e.code === 'ENOENT' || e.code === 'EISDIR') return null; throw e; } };
const 자리 = (뿌리, p) => path.join(뿌리, ...p.split('/'));

/** git grep에 넘길 활성 자리 — 뿌리의 *.md와 활성 폴더, 지난기록 · 보관 · node_modules 제외. */
const 활성무늬 = () => [...활성폴더, ':(glob)*.md', ':(exclude,glob)**/지난기록/**', ':(exclude,glob)**/보관/**', ':(exclude,glob)**/node_modules/**'];

/** 뿌리가 git 작업 사본의 꼭대기면 git grep으로 훑어 바늘이 든 파일 목록을 준다. 아니면 null.
 *  작업트리: 추적 파일과 무시 안 된 새 파일. 안꺼냄: 가벼운(sparse) 사본이 꺼내지 않은 파일 — 색인에만 있다. */
function 깃후보들(뿌리, 바늘) {
  if (!fs.existsSync(path.join(뿌리, '.git'))) return null;
  try {
    const 꼭대기 = git부르기(뿌리, ['rev-parse', '--show-toplevel'], { 허용: null });
    const 실 = (p) => { try { return fs.realpathSync.native(p).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); } };
    if (꼭대기.status !== 0 || 실(꼭대기.stdout.trim()) !== 실(뿌리)) return null;
    const 찾기 = (어디) => git부르기(뿌리, ['grep', '-l', '-z', '-I', '-F', 어디, ...바늘.flatMap((b) => ['-e', b]), '--', ...활성무늬()], { 허용: [0, 1] })
      .stdout.split('\0').filter(Boolean);
    return { 작업트리: 찾기('--untracked'), 안꺼냄: 찾기('--cached').filter((p) => !fs.existsSync(자리(뿌리, p))) };
  } catch { return null; }
}

/**
 * 작업본 파일을 읽는 보기. 참조 훑기는 git 작업 사본이면 git grep(작업 트리와, 꺼내지 않은 파일은 색인)으로, 아니면 활성 폴더를 걸으며
 * 지난기록 · 보관 · node_modules · 다른 작업 사본(.git이 있는 폴더)을 건너뛴다. 어느 쪽이든 2MB 넘는 파일과 글이 아닌 파일은 뺀다.
 */
function 파일보기(뿌리) {
  const 목록 = (폴더, 끝) => { try { return fs.readdirSync(자리(뿌리, 폴더), { withFileTypes: true }).filter((d) => d.isFile() && d.name.endsWith(끝)).map((d) => `${폴더}/${d.name}`).sort(); } catch { return []; } };
  return {
    읽기: (p) => 읽기(자리(뿌리, p)),
    고친날: (p) => 줄고친날(뿌리, null, p),
    노트목록: () => 목록(노트폴더, '.md').map((p) => p.slice(노트폴더.length + 1)).filter((n) => n !== 'README.md'),
    카드목록: () => 목록(카드폴더, '.json'),
    보관글들: () => 보관폴더들.flatMap((f) => 목록(f, '.md')).map((p) => [p, 읽기(자리(뿌리, p))]),
    *참조글들(바늘) {
      if (!바늘.length) return;
      const 깃후보 = 깃후보들(뿌리, 바늘);
      const 걷기 = function* (상대) {
        let 항목;
        try { 항목 = fs.readdirSync(자리(뿌리, 상대), { withFileTypes: true }); } catch { return; }
        for (const d of 항목) {
          const p = `${상대}/${d.name}`;
          if (d.isDirectory()) {
            if (뺄폴더.has(d.name) || fs.existsSync(path.join(자리(뿌리, p), '.git'))) continue;
            yield* 걷기(p);
          } else if (d.isFile()) yield p;
        }
      };
      let 파일들 = 깃후보?.작업트리;
      if (!파일들) {
        파일들 = [];
        try { for (const d of fs.readdirSync(뿌리, { withFileTypes: true })) if (d.isFile() && d.name.endsWith('.md')) 파일들.push(d.name); } catch { /* 뿌리 없음 */ }
        for (const 폴더 of 활성폴더) if (fs.existsSync(자리(뿌리, 폴더))) for (const p of 걷기(폴더)) 파일들.push(p);
      }
      for (const p of 파일들) {
        if (그림확장자.has(path.extname(p).toLowerCase())) continue;
        let 버퍼;
        try { const st = fs.statSync(자리(뿌리, p)); if (st.size > 큰파일) continue; 버퍼 = fs.readFileSync(자리(뿌리, p)); } catch { continue; }
        if (버퍼.subarray(0, 8000).includes(0)) continue;
        const 글 = 버퍼.toString('utf8');
        if (바늘.some((b) => 글.includes(b))) yield [p, 글];
      }
      for (const [p, 글] of 판일괄읽기(뿌리, '', 깃후보?.안꺼냄 || [], { 크기한도: 큰파일 })) if (글 !== null) yield [p, 글];
    },
  };
}

function git부르기(폴더, 인자, { 허용 = [0], 입력, 버퍼 = false } = {}) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', ...인자], {
    cwd: 폴더, encoding: 버퍼 ? 'buffer' : 'utf8', windowsHide: true, maxBuffer: 1 << 30, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
    input: typeof 입력 === 'string' ? Buffer.from(입력, 'utf8') : 입력,
  });
  if (r.error) throw r.error;
  if (허용 && !허용.includes(r.status)) throw new Error(`git ${인자.join(' ')} 실패(${r.status}): ${String(r.stderr || '').trim().slice(0, 400)}`);
  return r;
}

/** 줄마다 마지막으로 고친 때(밀리초). 판을 주지 않으면 작업본 파일을 보고, 커밋하지 않은 줄은 지금으로 친다. 이력이 없으면 null. */
function 줄고친날(뿌리, 판, 경로) {
  const r = git부르기(뿌리, ['blame', '--incremental', ...(판 ? [판] : []), '--', 경로], { 허용: null });
  if (r.status !== 0) return null;
  const 때 = new Map(), 날 = [];
  let 덩이 = null;
  for (const l of r.stdout.split('\n')) {
    const 머리 = /^([0-9a-f]{40,64}) \d+ (\d+) (\d+)$/.exec(l);
    const 시각 = /^author-time (\d+)$/.exec(l);
    if (머리) 덩이 = { 커밋: 머리[1], 줄: 머리[2] - 1, 수: +머리[3] };
    else if (시각) 때.set(덩이.커밋, 시각[1] * 1000);
    else if (l.startsWith('filename ')) for (let i = 0; i < 덩이.수; i++) 날[덩이.줄 + i] = 때.get(덩이.커밋);
  }
  return 날;
}

/** 여러 파일을 한 번에 읽는다(git cat-file --batch) → Map<경로, 글 | null>. 판이 빈 글이면 색인에서 읽는다. 크기한도를 넘는 것은 null. */
function 판일괄읽기(뿌리, 판, 경로들, { 크기한도 = Infinity } = {}) {
  const 결과 = new Map();
  if (!경로들.length) return 결과;
  const 출력 = git부르기(뿌리, ['cat-file', '--batch'], { 입력: 경로들.map((p) => `${판}:${p}`).join('\n') + '\n', 버퍼: true }).stdout;
  let 자리값 = 0;
  for (const p of 경로들) {
    const 줄끝자리 = 출력.indexOf(0x0a, 자리값);
    if (줄끝자리 < 0) { 결과.set(p, null); continue; }
    const 머리 = 출력.subarray(자리값, 줄끝자리).toString('utf8');
    자리값 = 줄끝자리 + 1;
    const m = /^[0-9a-f]+ (\w+) (\d+)$/.exec(머리);
    if (!m) { 결과.set(p, null); continue; }   // missing
    const 크기 = Number(m[2]);
    const 몸 = 출력.subarray(자리값, 자리값 + 크기);
    자리값 += 크기 + 1;
    결과.set(p, m[1] === 'blob' && 크기 <= 크기한도 ? 몸.toString('utf8') : null);
  }
  return 결과;
}

/** origin 판(커밋)을 읽는 보기 — 작업본 파일을 건드리지 않는다. 참조 훑기는 git grep. */
function 판보기(뿌리, 판) {
  const 캐시 = new Map(), 날캐시 = new Map();
  const 나무 = (폴더) => (git부르기(뿌리, ['ls-tree', '-z', 판, '--', `${폴더}/`], { 허용: null }).stdout || '').split('\0').filter(Boolean)
    .map((l) => { const t = l.indexOf('\t'); return { 종류: l.slice(0, t).split(' ')[1], 경로: l.slice(t + 1) }; });
  return {
    읽기: (p) => {
      if (!캐시.has(p)) { const s = git부르기(뿌리, ['show', `${판}:${p}`], { 허용: null }); 캐시.set(p, s.status === 0 ? s.stdout : null); }
      return 캐시.get(p);
    },
    고친날: (p) => { if (!날캐시.has(p)) 날캐시.set(p, 줄고친날(뿌리, 판, p)); return 날캐시.get(p); },
    노트목록: () => 나무(노트폴더).filter((x) => x.종류 === 'blob' && x.경로.endsWith('.md')).map((x) => x.경로.slice(노트폴더.length + 1)).filter((n) => !n.includes('/') && n !== 'README.md').sort(),
    카드목록: () => 나무(카드폴더).filter((x) => x.종류 === 'blob' && x.경로.endsWith('.json')).map((x) => x.경로).sort(),
    보관글들: () => 판일괄읽기(뿌리, 판, 보관폴더들.flatMap(나무).filter((x) => x.종류 === 'blob' && x.경로.endsWith('.md')).map((x) => x.경로)),
    *참조글들(바늘) {
      if (!바늘.length) return;
      const r = git부르기(뿌리, ['grep', '-l', '-z', '-I', '-F', ...바늘.flatMap((b) => ['-e', b]), 판, '--', ...활성무늬()], { 허용: [0, 1] });
      const 경로들 = (r.stdout || '').split('\0').filter(Boolean).map((x) => (x.startsWith(`${판}:`) ? x.slice(판.length + 1) : x));
      const 글들 = 판일괄읽기(뿌리, 판, 경로들, { 크기한도: 큰파일 });
      for (const [p, 글] of 글들) if (글 !== null) yield [p, 글];
    },
  };
}

// ── 한 작업본에서 ────────────────────────────────────────────────────────────

/**
 * 모든 노트에서 옮길 것을 정하고 검산한다(쓰지 않는다).
 * 돌려주는 것: { 오늘, 일수, 파일별: [{이름, 옮김, 남김, 셈}], 쓸: Map<상대 경로, 새 글>, 바뀐경로, 옮긴총수, 카드원문: [경로] }
 */
function 닫기계산(보기, { 오늘, 일수 = 기본일수 } = {}) {
  const 날 = 오늘문자(오늘);
  const 이름들 = 보기.노트목록();
  const 바깥 = 바깥가리킴모으기(보기, 이름들);
  const 쓸 = new Map(), 파일별 = [], 옮긴앵커 = new Map();
  for (const 이름 of 이름들) {
    const 문 = 보기.읽기(노트경로(이름));
    const 옛보관 = 보기.읽기(보관경로(이름));
    const 바깥가리킴 = 바깥.get(이름) || new Set();
    const r = 노트넘기기(문, 옛보관, { 이름, 오늘: 날, 일수, 바깥가리킴, 고친날: () => 보기.고친날(노트경로(이름)) });
    if (r.멈춤) { 파일별.push({ 이름, 옮김: [], 접음: [], 남김: [], 셈: r.셈, 멈춤: r.멈춤 }); continue; }
    const 넘긴보관 = r.보관글 ?? 옛보관;
    const c = 절접기(r.문, 넘긴보관, { 이름, 오늘: 날, 일수, 바깥가리킴 });
    const 새보관 = c.보관글 ?? 넘긴보관;
    if (r.옮김.length) 노트검산(이름, 문, r, 옛보관);
    if (c.접음.length) 검산(이름, r.문, c.검산문, c.옮긴줄, [[앵커만바뀜(이름, 넘긴보관, c.앞보관), 새보관, c.붙은줄, c.붙인줄]]);
    if (새보관 !== 옛보관) 쓸.set(보관경로(이름), 새보관);
    if (c.문 !== 문) 쓸.set(노트경로(이름), c.문);
    const 간것 = new Set([...(r.간앵커 || []), ...(c.간앵커 || [])]);
    if (간것.size) 옮긴앵커.set(이름, 간것);
    파일별.push({ 이름, 옮김: r.옮김, 접음: c.접음, 남김: r.남김, 셈: r.셈 });
  }
  // 다른 노트의 지난기록과 트랙, 결정 보관에서 옮긴 항목을 가리키던 링크도 새 자리로 돌린다
  if (옮긴앵커.size) for (const [p, 옛] of 보기.보관글들()) {
    const 글 = 쓸.get(p) ?? 옛;
    if (글 === null) continue;
    const 돌린 = 보관링크돌리기(글, p, 옮긴앵커);
    if (돌린 !== 글) 쓸.set(p, 앵커만바뀜(p, 글, 돌린));
  }
  const 카드원문 = new Set();
  for (const p of 보기.카드목록()) {
    try { for (const c of JSON.parse(String(보기.읽기(p) || '').replace(/^\uFEFF/, '')).카드 || []) { const f = String((c && c.원문) || '').split('#')[0].trim().replace(/\\/g, '/'); if (f) 카드원문.add(f); } } catch { /* 점검이 잡는다 */ }
  }
  return { 오늘: 날, 일수, 파일별, 쓸, 바뀐경로: [...쓸.keys()], 옮긴총수: 파일별.reduce((s, f) => s + f.옮김.length + f.접음.length, 0), 카드원문: [...카드원문].sort() };
}

/** 한 작업본(뿌리)에서 닫기계산을 하고, 실행이면 그 작업본의 파일을 고친다(올리지 않는다). 보기를 주면 그 보기로 계산한다. */
function 닫기(뿌리, { 오늘, 일수, 실행 = false, 보기 } = {}) {
  const r = 닫기계산(보기 || 파일보기(뿌리), { 오늘, 일수 });
  if (실행) {
    // 지난기록을 먼저 쓴다 — 중간에 끊겨도 원본에 절이 남아 있고, 다시 돌리면 이미 붙은 절은 원본에서만 뺀다
    const 순서 = [...r.쓸.keys()].sort((x, y) => Number(y.includes('/지난기록/')) - Number(x.includes('/지난기록/')));
    for (const p of 순서) { fs.mkdirSync(path.dirname(자리(뿌리, p)), { recursive: true }); fs.writeFileSync(자리(뿌리, p), r.쓸.get(p)); }
  }
  return r;
}

// ── origin 판에서 고쳐 올리기 ────────────────────────────────────────────────

/** 잠깐 쓰는 사본과 잠금을 둘 자리. %TEMP% 밖에 둔다(임시 폴더 청소가 도는 중인 사본을 건드리지 않게). */
const 사본자리 = () => path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', '현장노트닫기');
/** sparse 무늬 — 노트 · 지난기록 · 트랙과 결정의 보관 · 카드 원장과, 카드 점검(노트 확인)이 있는지 보는 카드 원문 파일. */
const 무늬글 = (p) => `/${p.replace(/([\\*?[\]!# ])/g, '\\$1')}`;
const 사본무늬 = (카드원문) => [`/${노트폴더}/*.md`, ...보관폴더들.map((f) => `/${f}/*.md`), `/${카드폴더}/*.json`, ...카드원문.map(무늬글)];

/** 앞 회차가 끊겨 남긴 사본을 치운다 — 우리 자리 아래에 등록된 사본만. prune은 부르지 않는다. */
function 남은사본치우기(뿌리, 사본폴더) {
  const 목록 = git부르기(뿌리, ['worktree', 'list', '--porcelain'], { 허용: null }).stdout || '';
  const 밑 = path.resolve(사본폴더).toLowerCase() + path.sep;
  for (const l of 목록.split(/\r?\n/)) {
    if (!l.startsWith('worktree ')) continue;
    const p = path.resolve(l.slice(9));
    if (p.toLowerCase().startsWith(밑) && fs.existsSync(p)) git부르기(뿌리, ['worktree', 'remove', '--force', p], { 허용: null });
  }
}

class 움직임 extends Error {}
const 옮긴모습 = (r) => JSON.stringify(r.파일별.map((f) => [f.이름, f.옮김.map((x) => x.제목), f.접음]));
const 옮긴수글 = (f) => [f.옮김.length && `${f.옮김.length}절`, f.접음.length && `앞선 기록 ${f.접음.length}절`].filter(Boolean).join(', ');

/**
 * origin/master 판에서 옮길 절을 세고, 실행이고 --최소 이상이면 작은 sparse 사본에서 고쳐 올린다. 사본은 끝나면 치운다.
 * 계산한 판과 올리는 바탕이 같을 때만 올린다(기록닫기 올려닫기와 같은 길). 그새 origin이 움직였으면 새 판에서 처음부터 한다.
 * 옵션.마감(밀리초 시각)을 넘기면 새 시도를 시작하지 않고 { 미룸: true }를 준다.
 * 옵션.올리기함수 · 옵션.카드점검함수는 시험용이다(기본은 git-publish-core 올리기 · 현장주입 점검).
 */
async function 올려닫기(옵션 = {}) {
  const 뿌리 = 공용작업본(옵션.저장소 || path.resolve(__dirname, '..'));
  const 자리폴더 = 옵션.사본자리 || 사본자리();
  const 잠금폴더 = 옵션.잠금폴더 || 자리폴더;
  const 최소 = Number.isInteger(옵션.최소) ? 옵션.최소 : 기본최소;
  const 일수 = Number.isInteger(옵션.일수) ? 옵션.일수 : 기본일수;
  const 풀기 = 옵션.실행 ? 잠그기(잠금폴더) : () => {};
  if (!풀기) return { 멈춤: '다른 회차가 돌고 있다' };
  const 오늘 = 오늘문자(옵션.오늘);
  const 지금머리 = () => git부르기(뿌리, ['rev-parse', '--verify', 'refs/remotes/origin/master^{commit}']).stdout.trim();
  try {
    let 결과 = null, 앞답 = null;
    for (let 번 = 1; 번 <= 다시한도; 번++) {
      // 부르는 쪽의 한도가 가까우면 새 시도를 시작하지 않는다. 다음 회차가 이어 하니 멈춤이 아니다.
      if (옵션.마감 && Date.now() > 옵션.마감) { 결과 = { ...결과, 미룸: true }; delete 결과.멈춤; break; }
      const 받음 = git부르기(뿌리, ['fetch', '-q', 'origin', '+refs/heads/master:refs/remotes/origin/master'], { 허용: null });
      if (받음.status !== 0) { 결과 = { 멈춤: `fetch 실패 — ${String(받음.stderr).trim().slice(0, 200)}` }; break; }
      const 머리 = 지금머리();
      // origin 판의 글만 읽어 계산한다 — 옮길 것이 모자라거나 미리 보기면 사본을 만들지 않는다
      const 판 = 판보기(뿌리, 머리);
      const 미리 = 닫기계산(판, { 오늘, 일수 });
      결과 = { 오늘: 미리.오늘, 일수, 최소, 바탕: 머리.slice(0, 9), 파일별: 미리.파일별, 바뀐경로: 미리.바뀐경로, 옮긴총수: 미리.옮긴총수, 올림: null,
        ...(번 > 1 ? { 다시한수: 번 - 1 } : {}), ...(앞답 ? { 앞시도: 앞답 } : {}) };
      if (!옵션.실행 || !미리.바뀐경로.length) break;
      if (미리.옮긴총수 < 최소) { 결과.건너뜀 = true; break; }

      const 사본 = path.join(자리폴더, `wt-${Date.now()}-${process.pid}`);
      let 만듦 = false, 올린 = null, 움직였다 = false, 점검멈춤 = null;
      try {
        fs.mkdirSync(자리폴더, { recursive: true });
        남은사본치우기(뿌리, 자리폴더);
        git부르기(뿌리, ['worktree', 'add', '--detach', '--no-checkout', 사본, 머리]);
        만듦 = true;
        git부르기(사본, ['sparse-checkout', 'set', '--no-cone', '--stdin'], { 입력: `${사본무늬(미리.카드원문).join('\n')}\n` });
        git부르기(사본, ['checkout', '--detach', '-q', 머리]);
        // 노트 · 지난기록 · 카드는 사본 파일로, 사본에 안 꺼낸 글과 고친 날은 같은 판의 git으로 본다
        const 파일 = 파일보기(사본);
        const r = 닫기(사본, { 오늘, 일수, 실행: true, 보기: { ...파일, 읽기: (p) => 파일.읽기(p) ?? 판.읽기(p), 고친날: 판.고친날, 참조글들: 판.참조글들 } });
        if (옮긴모습(r) !== 옮긴모습(미리)) throw new Error('사본에서 다시 계산한 옮길 절이 origin 판에서 계산한 것과 다르다');
        const 점검 = (옵션.카드점검함수 || require('./현장주입.js').점검)({ 뿌리: 사본, 기준일: 오늘, 노트확인: true });
        const 오류 = (점검 && Array.isArray(점검.오류)) ? 점검.오류 : ['현장 카드 점검 결과를 읽지 못했다'];
        if (오류.length) 점검멈춤 = `현장 카드 점검 오류 ${오류.length}건이라 올리지 않았다 — ${String(오류[0]).slice(0, 160)}`;
        else {
          const 올리기 = 옵션.올리기함수 || require('./lib/git-publish-core.cjs').올리기;
          const 메시지 = `chore(현장 노트 닫기): ${일수}일 지난 항목과 덧붙임 ${r.옮긴총수}절을 지난기록으로\n\n`
            + `${r.파일별.filter(옮긴수글).map((f) => `${f.이름} ${옮긴수글(f)}`).join(' · ')}\n`
            + '카드 원장 · 활성 문서 · 같은 파일의 남는 줄이 가리키지 않고 최근 덧붙임이 없는 절만 글자 그대로 옮겼다(tools/현장노트닫기.js, 아침 점검).';
          try {
            올린 = await 올리기({
              저장소: 사본, 경로들: r.바뀐경로, 메시지, 실행: true, 공용안따라감: true,
              시험고리: { push직전: () => { if (지금머리() !== 머리) throw new 움직임('origin이 그새 움직였다'); } },
            });
          } catch (e) {
            if (e instanceof 움직임) 움직였다 = true;
            else 올린 = { 결과: '실패', 이유: e.이유 || e.message };
          }
          if (올린 && 올린.결과 !== '올림' && 지금머리() !== 머리) 움직였다 = true;
        }
      } finally {
        if (만듦) git부르기(뿌리, ['worktree', 'remove', '--force', 사본], { 허용: null });
      }
      if (점검멈춤) { 결과.멈춤 = 점검멈춤; break; }
      if (움직였다) {
        if (올린) 앞답 = { 결과: 올린.결과, 이유: 올린.이유 || null, 커밋: 올린.머리 ? String(올린.머리).slice(0, 9) : null };
        결과.멈춤 = `origin이 계속 움직여 ${다시한도}번 모두 올리지 못했다${앞답 ? ` — 마지막으로 올리기가 준 답: ${앞답.결과}${앞답.이유 ? `(${앞답.이유})` : ''}` : ''}`;
        if (앞답) 결과.앞시도 = 앞답;
        continue;
      }
      결과.올림 = { 결과: 올린.결과, 이유: 올린.이유 || null, 커밋: 올린.머리 ? String(올린.머리).slice(0, 9) : null };
      if (올린.결과 !== '올림') { 결과.멈춤 = `올리지 못했다 — ${올린.결과}${올린.이유 ? `: ${올린.이유}` : ''}`; break; }
      delete 결과.멈춤;
      break;
    }
    return 결과;
  } finally {
    풀기();
  }
}

// ── 화면 ────────────────────────────────────────────────────────────────────

function 글로(r, { 실행 = false, 올리기 = false } = {}) {
  if (r.멈춤 && !r.파일별) return `[멈춤] ${r.멈춤}`;
  const 한일 = 실행
    ? (올리기 ? (r.올림 && r.올림.결과 === '올림' ? `[올림] ${r.올림.커밋 || ''}` : r.건너뜀 ? '[건너뜀]' : r.바뀐경로.length ? '[멈춤]' : '[옮길 것 없음]') : '[고침 — 올리지 않음]')
    : '[미리 보기]';
  const 줄 = [`${한일} 현장 노트 닫기 · ${r.오늘} · ${r.일수 || 기본일수}일 기준${r.바탕 ? ` · origin ${r.바탕}` : ''}${r.다시한수 ? ` · origin이 움직여 ${r.다시한수}번 다시` : ''}`];
  for (const f of r.파일별) {
    const s = f.셈;
    if (f.멈춤) { 줄.push(`  ${f.이름}: ${f.멈춤}`); continue; }
    const 남은까닭 = [['날짜 없음', s.날짜없음], ['기간 안', s.기간안], ['최근 덧붙임', s.최근덧붙임], ['유호님 말씀', s.말씀], ['가리킴', s.가리킴], ['안쪽 가리킴', s.안쪽가리킴], ['같은 제목', s.같은제목], ['지난기록 본문 다름', s.본문다름]]
      .filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(' · ');
    줄.push(`  ${f.이름}: 절 ${s.절}개 가운데 ${f.옮김.length}절을 지난기록으로${f.접음.length ? `, 남은 ${f.접음.length}절은 앞선 기록만` : ''}${남은까닭 ? ` — 남김: ${남은까닭}` : ''}`);
    for (const x of f.옮김.slice(0, 8)) 줄.push(`    옮김${x.붙임 ? '' : '(이미 지난기록에 있음 — 원본에서만 뺌)'}: ${[...x.제목].slice(0, 70).join('')}`);
    if (f.옮김.length > 8) 줄.push(`    … 그 밖에 ${f.옮김.length - 8}절`);
    for (const x of f.남김.slice(0, 5)) 줄.push(`    남김: ${[...x.제목].slice(0, 50).join('')} — ${x.까닭}`);
  }
  줄.push(`  모두 ${r.옮긴총수}절${올리기 && r.최소 ? ` · 자동으로 올리는 최소 ${r.최소}절` : ''}`);
  if (r.건너뜀) 줄.push(`  옮길 절이 최소 ${r.최소}절보다 적어 사본도 커밋도 만들지 않았다`);
  if (r.앞시도) 줄.push(`  버린 앞 시도의 올리기 답: ${r.앞시도.결과}${r.앞시도.이유 ? ` — ${r.앞시도.이유}` : ''}`);
  if (r.멈춤) 줄.push(`  멈춤: ${r.멈춤}`);
  if (!실행 && r.바뀐경로.length) 줄.push(`  실제로 하려면 ${올리기 ? '--올리기 --실행' : '--실행'}`);
  return 줄.join('\n');
}

const 쓰는법 = '쓰는 법: node tools/현장노트닫기.js [--실행] [--올리기] [--일수 30] [--최소 1] [--오늘 YYYY-MM-DD] [--저장소 <폴더>] [--json]';

function 인자읽기(argv) {
  const o = { 실행: false, 올리기: false, json: false, 일수: undefined, 최소: undefined, 오늘: undefined, 저장소: undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const 값 = () => { if (i + 1 >= argv.length) throw new Error(`${a} 뒤에 값이 없다\n${쓰는법}`); return argv[++i]; };
    if (a === '--실행') o.실행 = true;
    else if (a === '--올리기') o.올리기 = true;
    else if (a === '--json') o.json = true;
    else if (a === '--일수') { o.일수 = Number(값()); if (!Number.isInteger(o.일수) || o.일수 < 1) throw new Error('--일수는 1 이상의 정수다'); }
    else if (a === '--최소') { o.최소 = Number(값()); if (!Number.isInteger(o.최소) || o.최소 < 0) throw new Error('--최소는 0 이상의 정수다'); }
    else if (a === '--오늘') o.오늘 = 오늘문자(값());
    else if (a === '--저장소') o.저장소 = path.resolve(값());
    else throw new Error(`모르는 선택지: ${a}\n${쓰는법}`);
  }
  return o;
}

async function 실행(argv) {
  const o = 인자읽기(argv);
  const 여기 = o.저장소 || path.resolve(__dirname, '..');
  let r;
  if (o.올리기) r = await 올려닫기(o);
  else {
    // 공용 작업본에는 다른 세션이 쓰는 중인 노트가 있다 — 거기서는 파일을 고치지 않는다
    if (o.실행 && path.resolve(공용작업본(여기)) === path.resolve(여기)) return { 코드: 1, 글: '[멈춤] 공용 작업본에서는 파일을 고치지 않는다 — --올리기 --실행을 쓴다(origin 판에서 고쳐 올린다)' };
    r = 닫기(여기, o);
  }
  const 간추림 = r.파일별 ? { ...r, 쓸: undefined } : r;
  return { 코드: r.멈춤 ? 1 : 0, 글: o.json ? JSON.stringify(간추림) : 글로(r, o) };
}

if (require.main === module) {
  실행(process.argv.slice(2)).then((r) => { process.stdout.write(`${r.글}\n`); process.exitCode = r.코드; })
    .catch((e) => { process.stderr.write(`${e.message}\n`); process.exitCode = 1; });
}

module.exports = {
  노트넘기기, 절접기, 노트읽기, 노트검산, 제목날짜, 줄날짜들, 슬러그, 느슨, 링크맞추기, 가리킴뽑기, 카드가리킴, 바깥가리킴모으기,
  파일보기, 판보기, 닫기계산, 닫기, 올려닫기, 글로, 인자읽기, 실행, 쓰는법, 기본일수, 기본최소,
};
