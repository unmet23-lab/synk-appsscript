'use strict';
// 예외 판단 — 관문이 「일부러 둔 자리」로 내려 주는 준비.json 까닭을 한곳에서 읽는다(2026-12-04, 매일 SNS 검수 경량화 ③).
//
// 왜: 관문마다 까닭 칸 이름이 달라(최종본판단 · 화면글판단 · 음악꺼짐판단 · 바탕소리판단 · 오디오청취판단 · 목소리속도판단 · 한구성판단)
//   만드는 세션이 어느 칸에 어떤 꼴로 적을지 매번 찾았다. 입력은 tools/예외적기.js 한 명령으로 모으고, 읽기는 이 모듈 하나로 모은다.
//
// 읽는 곳 두 가지:
//   1. 기존 칸(정본) — 「최종본판단」 같은 개별 칸. 있으면 늘 먼저 쓴다(지금까지 만든 편은 판정이 한 글자도 달라지지 않는다).
//   2. 통합 칸 「판단」 — {"최종본": {...}, "화면글": {...}, "음악꺼짐": "까닭" | {"까닭", "판"}, …}. 기존 칸에 없는 것만 보탠다.
//      값이 {"까닭": "…", "판": "<영상 지문>"}이면 지금 영상 지문과 같을 때만 쓴다 — 다시 렌더하면 까닭이 저절로 사라진다(만료).
//      지금 지문을 모르거나 못 재면 그 까닭도 만료로 본다(fail-closed). 기존 칸이 있으면 빈 글 ""이어도 통합 칸이 덮지 못한다.
//      컷 · 항목별 칸(최종본 · 화면글 · 한구성)에 자유 서술 글 한 줄을 넣어도 편 전체를 면제하지 않는다(꼴이 다르면 무시).
// 되돌림: 환경 변수 SYNK_통합판단=끔이면 「판단」을 읽지 않고 기존 칸만 읽는다.
const crypto = require('node:crypto');
const fs = require('node:fs');

// 분야 → 기존 칸 이름과 값의 꼴(글: 문자열 하나 · 표: {열쇠: 까닭} · 구간: {까닭, 구간})
const 분야표 = Object.freeze({
  최종본: Object.freeze({ 키: '최종본판단', 꼴: '표' }),
  화면글: Object.freeze({ 키: '화면글판단', 꼴: '표' }),
  음악꺼짐: Object.freeze({ 키: '음악꺼짐판단', 꼴: '글' }),
  바탕소리: Object.freeze({ 키: '바탕소리판단', 꼴: '글' }),
  오디오청취: Object.freeze({ 키: '오디오청취판단', 꼴: '글' }),
  목소리속도: Object.freeze({ 키: '목소리속도판단', 꼴: '글' }),
  한구성: Object.freeze({ 키: '한구성판단', 꼴: '구간' }),
});

const 꺼짐 = () => String(process.env.SYNK_통합판단 || '') === '끔';
const 객체인가 = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const 글 = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');
const 제것 = (o, k) => 객체인가(o) && Object.prototype.hasOwnProperty.call(o, k);
const 와일드값 = /^(?:\*|all|전체)$/i;          // 까닭 글 자체가 와일드카드면 까닭이 아니다
const 와일드열쇠 = /^(?:\*|all|전체)$|\*/i;     // 컷별 열쇠에 * 가 들면(컷* 등) 여러 컷을 덮는다

// 지문은 글이거나 글을 돌려주는 함수(올리기 전 검사는 영상 해시를 필요할 때만 잰다)
function 지문값(지문) {
  try {
    const v = typeof 지문 === 'function' ? 지문() : 지문;
    return typeof v === 'string' && v.trim() ? v.trim() : '';
  } catch { return ''; }
}

// 통합 칸 값 하나 → 까닭 글(만료 · 꼴 다름 · 와일드카드면 '')
// 「판」이 묶인 까닭은 지금 지문이 그 판과 같을 때만 쓴다. 지문을 모르거나 못 재면 만료로 본다(fail-closed — 다시 렌더한 영상에 옛 까닭이 붙지 않게).
function 까닭of(v, 지문) {
  if (typeof v === 'string') { const s = 글(v); return 와일드값.test(s) ? '' : s; }
  if (!객체인가(v)) return '';
  const 까닭 = 글(v.까닭);
  if (!까닭 || 와일드값.test(까닭)) return '';
  // 「판」 열쇠가 있으면 글이 비었든(""·" ") 꼴이 다르든(123 · null) 판이 묶인 것으로 본다 — 비거나 틀린 판은 만료(fail-closed)
  if (Object.prototype.hasOwnProperty.call(v, '판')) {
    const 판 = 글(v.판);
    if (!판) return '';
    const 지금 = 지문값(지문);
    if (!지금 || 지금 !== 판) return '';
  }
  return 까닭;
}

function 통합칸(prep, 분야) {
  if (꺼짐() || !객체인가(prep) || !객체인가(prep.판단)) return undefined;
  return 제것(prep.판단, 분야) ? prep.판단[분야] : undefined;
}

// 분야의 값 — 기존 칸과 같은 꼴로 돌려준다(관문은 지금까지처럼 그 값을 읽는다). 없으면 undefined.
// 기존 칸이 있으면(빈 글 ""이어도 — 운영자가 일부러 비운 것) 통합 칸이 덮지 못한다.
function 판단값(prep, 분야, { 지문 } = {}) {
  if (!Object.prototype.hasOwnProperty.call(분야표, 분야)) throw new Error(`모르는 분야: ${분야}`);
  const 칸 = 분야표[분야];
  const 옛있음 = 제것(prep, 칸.키) && prep[칸.키] !== undefined;
  const 옛 = 옛있음 ? prep[칸.키] : undefined;
  const 새 = 통합칸(prep, 분야);
  if (칸.꼴 === '글') {
    if (옛있음) return 옛;
    const 까닭 = 새 === undefined ? '' : 까닭of(새, 지문);
    return 까닭 || undefined;
  }
  if (칸.꼴 === '표') {
    if (!객체인가(새)) return 옛;              // 통합 칸이 없거나 꼴이 다르면(글 한 줄 · 목록) 기존 칸 그대로
    if (옛있음 && !객체인가(옛)) return 옛;     // 기존 칸이 있는데 꼴이 다르면("" · null · 목록) 운영자가 둔 값 — 통합 표로 바꾸지 않는다
    const 보탬 = {};
    for (const [k, v] of Object.entries(새)) {
      if (!k.trim() || 와일드열쇠.test(k.trim())) continue;   // 와일드카드(* · all · 전체 · 컷*)로 컷별 항목을 덮지 않는다
      if (제것(옛, k)) continue;                              // 같은 열쇠는 기존 칸이 이긴다(값이 ""여도)
      const 까닭 = 까닭of(v, 지문);
      if (까닭) 보탬[k] = 까닭;
    }
    if (!Object.keys(보탬).length) return 옛;
    return 객체인가(옛) ? { ...보탬, ...옛 } : 보탬;
  }
  // 구간(한구성)
  if (옛있음) return 옛;
  if (!객체인가(새)) return undefined;
  const 까닭 = 까닭of(새, 지문);
  if (!까닭 || !Array.isArray(새.구간)) return undefined;
  return { 까닭, 구간: 새.구간 };
}

// 관문 입구에서 한 번 — 통합 칸을 기존 칸 자리로 펼친 준비.json 사본. 통합 칸이 없거나 꺼졌으면 받은 객체를 그대로 돌려준다(하위 호환).
function 펼침(prep, 지문) {
  if (꺼짐() || !객체인가(prep) || !객체인가(prep.판단)) return prep;
  const out = { ...prep };
  for (const [분야, 칸] of Object.entries(분야표)) {
    const v = 판단값(prep, 분야, { 지문 });
    if (v !== undefined) out[칸.키] = v;
  }
  return out;
}

function 파일해시(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.allocUnsafe(1024 * 1024);
  try {
    for (;;) {
      const n = fs.readSync(fd, buf, 0, buf.length, null);
      if (!n) break;
      h.update(buf.subarray(0, n));
    }
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

// 영상 판 지문 — 올리기 전 검사가 검사이력에 남기는 「판」과 같은 셈(「<경로>:<sha256>」 줄들의 SHA-256 앞 12자)
function 판지문of(항목들) {
  const 이력 = require('./검사이력.js');
  return 이력.지문([].concat(항목들 || []).map((x) => `${x.경로}:${x.sha256 || x.바이트 || ''}`));
}

module.exports = { 분야표, 판단값, 펼침, 까닭of, 지문값, 파일해시, 판지문of };
