'use strict';
// 경고 정리 — 올리기 전 검사의 「확인할 것」을 화면에 보일 때만 세 칸으로 나눠 반복을 접는다(2026-12-04, 매일 SNS 검수 경량화 ②).
//
// 왜: 확인할 것이 한 번에 15~20줄 나와(지난 편 닮음 · 오마주 박자 · 시각 같은 운영 줄) 검사 누락 · 사실 · 미조치 기각 같은 꼭 볼 줄이
//   그 사이에 묻혔다(11-23 흠 장부: 넘긴 흠의 절반이 확인할 것으로 띄운 채 까닭 없이 지나감). 같은 영상을 다시 돌릴 때마다 같은 줄을
//   또 읽는 일도 많았다.
//
// 가장 중요한 약속: 이 모듈은 화면 글만 바꾼다. 「고칠것」 · 「확인할것」 · 「결과」 · 검사.json · 검사이력.jsonl · --json 출력 · 끝 코드는
//   한 글자도 바꾸지 않는다. 접는 것은 바로 앞 올리기 전 검사가 같은 영상 지문(판)일 때의 (a) 까닭 칸에 「…」: 본문까지 적힌 줄,
//   (b) 그 앞 실행에서 규칙 · 글까지 똑같이 뜬 줄(이력 글이 200자에서 잘린 줄은 뒤가 바뀌었는지 몰라 빼고)뿐이다.
//   새 렌더의 첫 실행은 까닭이 적힌 줄까지 하나도 접지 않는다. 검사 누락(-missing · -unmeasured · -failed …) · 사실(number-mismatch) · 그림 검사 ·
//   조치 없는 맹검 기각은 반복이어도 늘 펼친다.
// 되돌림: --경고모두 또는 환경 변수 SYNK_경고접기=끔이면 예전 꼴(「확인할 것 N」 + 줄마다 「  ? …」) 그대로 찍는다.
const path = require('node:path');

const 꼭볼코드 = /(?:-missing|-unmeasured|-failed|-unreliable|-unchecked|-skipped)$/;
const 꼭볼이름 = new Set(['number-mismatch', 'image-check']);
const 맹검기각 = new Set(['aesthetic-reject', 'aesthetic-fix']);
// 까닭 칸 이름 뒤 콜론과 본문이 있어야 적힌 것으로 본다 — 「맹검조치」를 적는다 같은 안내 글 속 낱말로 오판하지 않게
// 콜론 뒤가 「없음」 · 「미조치」 · 「미정」으로 시작하면 적힌 것이 아니다(조치하지 않았다는 자리 표시)
const 까닭적힘 = /「[^」]*(?:판단|조치|없음|못함|다르게)」:\s*(?!(?:없음|미조치|미정)(?:\s|$|[·.,]))\S/;
const 맹검조치적힘 = /「맹검(?:조치|판단)」:\s*(?!(?:없음|미조치|미정)(?:\s|$|[·.,]))\S/;
const 잘림경계 = 195;

// 이력 한 줄의 글 — tools/올리기전검사.js 이력남기기와 같은 꼴(까닭 「…판단」: …은 글 앞으로 옮긴다). 다듬기(경로 걷기 · 200자)는 검사이력.js가 한다
function 이력글(f) {
  const m까닭 = /^(.*?) · (「[^」]*판단」: .*)$/.exec(String((f && f.message) || ''));
  return m까닭 ? `${m까닭[2]} · ${f.where} · ${m까닭[1]}` : `${f && f.where} · ${f && f.message}`;
}

// 검사이력.jsonl에 남는 그대로의 { 규칙, 글 } — 앞 실행의 줄과 정확히 견주려고 검사이력.js 글다듬기(경로 · 줄바꿈 · 200자)를 그대로 쓴다
function 이력항목글(f) {
  const 이력 = require('./검사이력.js');
  return { 규칙: String((f && f.code) || '').trim() || '이름없음', 글: 이력.글다듬기(이력글(f)) };
}
const 열쇠of = (f) => { const x = 이력항목글(f); return `${x.규칙}\0${x.글}`; };

// 이력 글이 200자에서 잘렸나(또는 잘림 경계에 닿았나) — 잘렸으면 뒤쪽 글이 바뀌어도 앞 실행과 같아 보이므로 반복으로 접지 않는다
function 잘린글인가(f) {
  const 원문 = 이력글(f);
  const 다듬은 = 이력항목글(f).글;
  return 원문.length > 200 || 다듬은.length >= 잘림경계 || 다듬은.endsWith('…');
}

// 가장 마지막 올리기 전 검사 한 줄 → 그 줄이 지금 영상 지문과 같을 때만 그 줄의 「확인」 항목 열쇠 Set.
// 지문이 다르거나(다시 렌더 — A→B→A로 돌아와도 바로 앞은 B) 기록이 없으면(새 렌더 첫 실행) null
function 이전경고읽기(bundleDir, currentFingerprint) {
  try {
    if (!bundleDir || !currentFingerprint) return null;
    const 이력 = require('./검사이력.js');
    const 줄들 = 이력.줄들읽기(path.join(bundleDir, '게시', 이력.HISTORY));
    const 앞 = 줄들.reverse().find((x) => x && x.눈 === '올리기전검사');
    if (!앞 || 앞.판 !== currentFingerprint) return null;
    return new Set([].concat(앞.걸림 || []).filter((x) => x && x.등급 === '확인').map((x) => `${x.규칙}\0${x.글}`));
  } catch {
    return null;
  }
}

function 꼭볼인가(f) {
  const code = String((f && f.code) || '');
  if (꼭볼코드.test(code) || 꼭볼이름.has(code)) return true;
  if (맹검기각.has(code) && !맹검조치적힘.test(String(f.message || ''))) return true;
  return false;
}

// prevSet이 null(새 렌더 첫 실행)이면 하나도 접지 않는다. 같은 렌더의 재실행일 때만 까닭 적힌 줄과 앞 실행과 똑같은 줄(잘리지 않은 글)을 접는다
function 경고분류(looks, prevSet) {
  const out = { 꼭볼것: [], 새로뜸: [], 접힘: [] };
  for (const f of [].concat(looks || [])) {
    if (!f) continue;
    if (꼭볼인가(f)) { out.꼭볼것.push(f); continue; }
    if (!prevSet) { out.새로뜸.push(f); continue; }
    const 반복 = !잘린글인가(f) && prevSet.has(열쇠of(f));
    if (까닭적힘.test(String(f.message || '')) || 반복) out.접힘.push(f);
    else out.새로뜸.push(f);
  }
  return out;
}

const 줄글 = (f) => `  ? ${f.where} · ${f.message}`;

// 찍을 줄 목록(console.log 한 번에 한 줄). 확인할 것이 없으면 빈 목록
function 경고출력줄(looks, prevSet, opts = {}) {
  const xs = [].concat(looks || []).filter(Boolean);
  if (!xs.length) return [];
  if (opts.showAll || String(process.env.SYNK_경고접기 || '') === '끔') return [`확인할 것 ${xs.length}`, ...xs.map(줄글)];
  const { 꼭볼것, 새로뜸, 접힘 } = 경고분류(xs, prevSet);
  const out = [];
  if (꼭볼것.length) out.push(`확인할 것 — 꼭 볼 것(검사 누락 · 사실 · 미조치) ${꼭볼것.length}`, ...꼭볼것.map(줄글));
  if (새로뜸.length) out.push(`확인할 것 — 새로 뜸 ${새로뜸.length}`, ...새로뜸.map(줄글));
  if (접힘.length) {
    const 셈 = new Map();
    for (const f of 접힘) 셈.set(f.code, (셈.get(f.code) || 0) + 1);
    out.push(`확인할 것 — 반복 · 까닭 적힘 ${접힘.length}건 (접힘 · 전체 보기: --경고모두)`, `  · ${[...셈].map(([c, n]) => `${c} ×${n}`).join(' · ')}`);
  }
  return out;
}

module.exports = { 이력글, 이력항목글, 이전경고읽기, 경고분류, 경고출력줄, 꼭볼인가, 잘린글인가 };
