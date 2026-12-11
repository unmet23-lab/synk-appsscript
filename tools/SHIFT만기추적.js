#!/usr/bin/env node
'use strict';
/**
 * SHIFT D10 · D30 멱등 만기 추적 · 실증 강제 반박 게이트 · 4상태 전이 · 베이지안 고속 RSI · 판 다리 · 하루 3건 브리핑(2026-12-07 Wave 2B).
 * 정본: docs/오리진/SHIFT_수집판정_설계.md (2-2 · 3 · 4 · 5절). 원장은 tools/SHIFT적재분류.js와 같은 shift_state/ 폴더를 쓴다.
 *
 * 쓰는 법:
 *   node tools/SHIFT만기추적.js 점검 [--상태폴더 <dir>] [--오늘 YYYY-MM-DD] [--관측 <jsonl>] [--공개조회] [--관측없음확정] [--실행] [--json]
 *   node tools/SHIFT만기추적.js 반박 --기회 <id> --입력 <json> [--상태폴더 <dir>] [--오늘 YYYY-MM-DD] [--json]
 *   node tools/SHIFT만기추적.js 전이 --기회 <id> --상태 <관찰|저비용 비교 실험|제품 기획|기각> [--근거 <json>] [--상태폴더 <dir>] [--오늘 YYYY-MM-DD] [--json]
 *   node tools/SHIFT만기추적.js 브리핑 [--상태폴더 <dir>] [--오늘 YYYY-MM-DD] [--json]
 *   node tools/SHIFT만기추적.js rsi [--상태폴더 <dir>] [--실행] [--json]
 *
 * 종료: 0 성공 · 2 사용법/형식 거절(무효 반박 · 무효 해소 · 미래 --오늘 포함) · 3 전이 관문 거절 · 4 다른 실행이 원장을 쥠.
 * --오늘은 실제 오늘(KST)보다 뒤면 거절한다(NODE_ENV=test 또는 --시뮬레이션허용만 예외).
 * 원장 쓰기는 모두 shift_state.sqlite의 BEGIN IMMEDIATE 트랜잭션 하나로 하고, 커밋 뒤 .jsonl · _view.json을 투영한다(SHIFT적재분류.js 원장트랜잭션).
 *
 * 점검(--실행 없이는 무엇을 할지 보이기만 한다):
 *   ① due <= 오늘인 미처리 D10 · D30 전부를 (signal_id, 회차)당 한 번만 판정한다(서버가 며칠 멈춘 뒤에도 누락 · 중복 0건).
 *      관측 자료가 없거나 로그인 벽이면 「관측 불가」이고 D30에서 자동 보관한다. 「서랍행」은 해지 · 대체 · 반복 결함 · 유지 중단이 확인될 때만.
 *   ② 기각된 기회 가설의 구조화 reopen_trigger를 기각 뒤 들어온 신호의 돌파수치와 코드로 대조해 재개 후보로 올린다.
 *   ③ 7~10일 TTL이 지난 저비용 비교 실험을 표시하고, D30 서랍행 신호에 매인 제품 기획 가설은 의무 재심으로 표시한다.
 *   ④ 마지막 RSI 뒤 D10 판정이 3건 쌓였으면 RSI를 돌린다.
 * 관측 자료(--관측, 한 줄 JSON): { signal_id, 회차?:'D10'|'D30', 독립2차글: n | [{작성자역할…}], 실무정착: n, 일별: [{date,value}],
 *   마켓추세: '상승'|'유지'|'하락', 유료유지: bool, 요금제문서갱신: bool, 부정: { 해지, 대체, 반복결함, 유지중단 }, 로그인벽: bool }
 * 반박 입력(--입력 JSON): { 유형, 주장, 실증:[{종류:'대체재 비교'|'실패 원문'|'원가 역산', …}], 반증조건, 판정:'성립'|'불성립'|'못 찾음', 찾아본범위, 작성자 }
 *   또는 해소: { 해소: <rebuttal_id>, 근거: { url | 실험ID | 실측수치, 반증내용(10자 이상) } } — 일반론(「검토 완료」)은 INVALID_GENERIC_RESOLUTION.
 */

const fs = require('node:fs');
const path = require('node:path');
const 적재 = require('./SHIFT적재분류.js');
const 부서정의 = require('./lib/부서정의.cjs');

const {
  기본상태폴더, 뷰파일, 원장오류, 해시, 오늘KST, 날짜만, 날차, 동시실험상한, 실험TTL일,
  json쓰기, json읽기, 뷰짓기, 공개조회, 깃발풀기, 원장트랜잭션, 글정제, 요약정제, 작성자해시, 정제값, 미래날짜검사, 투영맞추기,
} = 적재;
const { 안전URL } = require('./lib/오리진스냅샷.cjs');
/** 쓰지 않는 실행(보기만)의 도구: 원장을 읽기만 하고 고유 키는 이번 실행 안에서만 센다. */
function 보기도구(폴더) {
  const 원장 = 적재.원장읽기(폴더);
  const 본 = new Set();
  const 한번 = (...k) => { const x = k.join('#'); if (본.has(x)) return false; 본.add(x); return true; };
  return { 원장: () => 원장, 덧붙이기: () => {}, 판정선점: 한번, 재심선점: 한번, 나중에던짐: (e) => { throw e; } };
}

const 글 = (v) => (v == null ? '' : String(v).normalize('NFKC').trim());
const 수인가 = (v) => typeof v === 'number' && Number.isFinite(v);
const URL식 = /^https?:\/\/[^\s]+\.[^\s]+/i;

/* ── D10 · D30 판정 ────────────────────────────────────────── */

/** 일별 값과 최초 공개일 → D7~D10 평균 / D1~D3 중앙값. 값이 모자라거나 분모가 0이면 측정 불가. */
function 시계열비율(일별, 공개일) {
  if (!Array.isArray(일별) || !일별.length) return { 상태: '측정 불가', 까닭: '일별 값 없음' };
  const 날값 = new Map();
  일별.forEach((d, i) => {
    if (수인가(d)) 날값.set(i, d);
    else if (d && 수인가(d.value) && 날짜만(d.date) && 공개일) 날값.set(날차(공개일, d.date), d.value);
  });
  const 초 = [1, 2, 3].map((n) => 날값.get(n)).filter(수인가);
  const 뒤 = [7, 8, 9, 10].map((n) => 날값.get(n)).filter(수인가);
  if (초.length < 3 || 뒤.length < 2) return { 상태: '측정 불가', 까닭: `값 부족(D1~D3 ${초.length}/3, D7~D10 ${뒤.length}/4)` };
  const 중앙 = [...초].sort((a, b) => a - b)[1];
  if (중앙 <= 0) return { 상태: '측정 불가', 까닭: 'D1~D3 중앙값 0(분모 없음)' };
  const 평균 = 뒤.reduce((a, b) => a + b, 0) / 뒤.length;
  const 비율 = 평균 / 중앙;
  return { 상태: '측정됨', 비율: Math.round(비율 * 1000) / 1000, D1_D3중앙: 중앙, D7_D10평균: 평균, 통과: 비율 >= 0.5 };
}

/**
 * 한 신호의 한 회차 판정. 숫자는 코드로만 세고, 못 잰 칸은 「측정 불가」로 둔다.
 * 긍정 프록시: ① 독립 2차 결과물 글 5건+ ② 실무 정착 강한 신호 ③ 시계열 유지 비율 0.5+ ④ 상용 추세 · 유료 유지 · 요금제 문서 갱신(합쳐 1건).
 * 생존(D10 생존 후보 · D30 살아남은 것)은 네 종류 가운데 통과한 종류 수가 2 이상일 때다(검수 P1-12: 실무 정착 1종만으로는 생존이 아니다).
 * 실무 정착의 2배 가중은 우선순위점수(점수)에만 쓴다.
 */
/** 목록 관측(독립2차글 · 실무정착 배열)의 유효 항목: 비어 있지 않은 글이거나 키가 1개 이상인 일반 객체(null · undefined · {}는 아니다 — 검수 Astra P1 · r5 P1-6). */
const 유효목록항목 = (y) => (typeof y === 'string' && y.trim() !== '') || Boolean(y && typeof y === 'object' && !Array.isArray(y) && Object.keys(y).length > 0);

function 판정하기(신호, 회차, 관측, 조회) {
  const 프록시 = {};
  const 벽 = !!관측?.로그인벽;
  const 수세기 = (x) => {
    if (Array.isArray(x)) {
      // [null, null, null, null, null]을 5건으로 세지 않는다. 유효 항목이 하나도 없으면 측정 불가.
      const 실 = x.filter(유효목록항목);
      if (실.length === 0) return null;
      return 실.filter((y) => !적재.이해관계자인가(y)).length;
    }
    return 수인가(x) ? x : null;
  };
  // 별칭 키도 실제로 읽는다(유효관측인가가 인정하는 키와 판정기가 읽는 키를 맞춘다).
  // 검수 Astra r2 P1 #5: 키마다 먼저 수세기로 평가한 뒤 폴백한다(기본 키가 빈 배열 []이어도 같은 줄의 유효한 별칭 수를 쓴다).
  const n1 = 벽 ? null : (수세기(관측?.독립2차글) ?? 수세기(관측?.독립2차글수));
  프록시.독립2차글 = n1 == null ? { 값: '측정 불가' } : { 값: n1, 기준: 5, 통과: n1 >= 5 };
  const n2 = 벽 ? null : (수세기(관측?.실무정착) ?? 수세기(관측?.실무정착언급수));
  프록시.실무정착 = n2 == null ? { 값: '측정 불가' } : { 값: n2, 기준: 1, 가중: 2, 통과: n2 >= 1 };
  const 일별 = 조회?.상태 === '측정됨' ? 조회.일별 : 관측?.일별;
  if (신호.관측창?.지표종류 === '시계열' || 일별) {
    const r = 벽 ? { 상태: '측정 불가', 까닭: '로그인 벽' } : 시계열비율(일별, 신호.first_published_at);
    프록시.시계열유지 = r.상태 === '측정됨' ? { 값: r.비율, 기준: 0.5, 통과: r.통과, 세부: r } : { 값: '측정 불가', 까닭: r.까닭 ?? 조회?.까닭 ?? null };
  } else 프록시.시계열유지 = { 값: '측정 불가', 까닭: '과거 시계열 조회 불가 지표' };
  // 빈 마켓추세('' · 공백)는 관측이 아니다(검수 r5 P1-6).
  const 비어있지않음 = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const 마켓추세 = 비어있지않음(관측?.마켓추세) ?? 비어있지않음(관측?.스토어추세);
  const 상용재료 = [마켓추세, 관측?.유료유지, 관측?.요금제문서갱신].filter((x) => x != null);
  프록시.상용 = 벽 || !상용재료.length ? { 값: '측정 불가' } : {
    값: { 마켓추세, 유료유지: 관측.유료유지 ?? null, 요금제문서갱신: 관측.요금제문서갱신 ?? null },
    통과: ['상승', '유지'].includes(마켓추세) || 관측.유료유지 === true || 관측.요금제문서갱신 === true,
  };
  let 점수 = 0; let 측정 = 0; let 통과종류 = 0;
  for (const p of Object.values(프록시)) {
    if (p.값 === '측정 불가') continue;
    측정 += 1;
    if (p.통과) { 점수 += p.가중 || 1; 통과종류 += 1; }
  }
  const 부정 = 관측?.부정 && typeof 관측.부정 === 'object' ? 관측.부정 : {};
  const 부정확인 = ['해지', '대체', '반복결함', '유지중단'].filter((k) => 부정[k] === true);
  let 결과; let 까닭; let 보관 = false;
  if (부정확인.length) { 결과 = '서랍행'; 까닭 = `이탈 확인: ${부정확인.join(', ')}`; }
  else if (통과종류 >= 2) { 결과 = 회차 === 'D30' ? '살아남은 것' : '생존 후보'; 까닭 = `긍정 프록시 ${통과종류}종 통과(2종 이상, 우선순위점수 ${점수})`; }
  else if (!관측 && 조회?.상태 !== '측정됨') { 결과 = '관측 불가'; 까닭 = '관측 자료 없음(무응답)'; }
  else if (벽) { 결과 = '관측 불가'; 까닭 = '로그인 벽'; }
  else if (측정 === 0) { 결과 = '관측 불가'; 까닭 = '모든 프록시 측정 불가'; }
  else { 결과 = 회차 === 'D30' ? '관측 불가' : '기준 미달'; 까닭 = `긍정 프록시 ${통과종류}종 통과(2종 미만, 우선순위점수 ${점수}), 이탈 확인 없음`; }
  if (회차 === 'D30' && 결과 === '관측 불가') 보관 = true;
  return { 결과, 까닭, 점수, 우선순위점수: 점수, 통과종류수: 통과종류, 프록시, 부정: 부정확인, 보관 };
}

/**
 * 실제 관측 지표 키(검수 r4 P1-A). signal_id · 회차 · 날짜 같은 메타 키만 있는 빈 관측 줄은 유효한 관측이 아니다
 * (D10 · D30 UNIQUE를 소진하지 않고 관측대기로 둔다).
 */
// 판정하기가 실제로 읽는 키만 인정한다(검수 Astra P1 · Fable P2): 판정기가 안 읽는 키(npm비율 · 부정이탈수 · 직접실측 · 측정불가 · 검색무응답)만 든 관측은
// 「관측 불가」로 D10만 소진하므로 관측이 아니다.
const 관측지표키 = Object.freeze(['독립2차글', '독립2차글수', '실무정착', '실무정착언급수', '일별', '마켓추세', '스토어추세', '유료유지', '요금제문서갱신', '부정', '로그인벽']);
// 지표마다 값이 실제 관측인지 본다(검수 r5 P1-6): 빈 배열(일별: []) · null만 든 배열 · 빈 글 · 빈 객체 · false 깃발은 D10 · D30 기회를 소진하지 않는다.
const 객체인가 = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const 관측값검사 = Object.freeze({
  독립2차글: (v) => 수인가(v) || (Array.isArray(v) && v.some(유효목록항목)),
  실무정착: (v) => 수인가(v) || (Array.isArray(v) && v.some(유효목록항목)),
  독립2차글수: 수인가,
  실무정착언급수: 수인가,
  일별: (v) => Array.isArray(v) && v.some((d) => 수인가(d) || (d && typeof d === 'object' && 수인가(d.value) && 날짜만(d.date))),
  마켓추세: (v) => typeof v === 'string' && v.trim() !== '',
  스토어추세: (v) => typeof v === 'string' && v.trim() !== '',
  유료유지: (v) => typeof v === 'boolean',
  요금제문서갱신: (v) => typeof v === 'boolean',
  부정: (v) => 객체인가(v) && ['해지', '대체', '반복결함', '유지중단'].some((k) => v[k] === true),
  로그인벽: (v) => v === true,
});
function 유효관측인가(관) {
  if (!객체인가(관)) return false;
  return 관측지표키.some((k) => 관측값검사[k](관[k]));
}
/**
 * 관측 jsonl → Map(signal_id[#회차] → 관측). 기본관측일(원천 폴더 날)을 주면 각 줄에 관측일(줄의 관측일 · 날짜 → 기본관측일)을 붙인다(검수 Astra r2 P1 #13):
 * 14일 창으로 합쳐도 회차 없는 관측이 원래 날짜를 잃지 않아, 점검이 그 날 뒤에 도래하는 회차(D30 등)에 재사용하지 않는다.
 */
function 관측읽기(경로, { 기본관측일 = null } = {}) {
  const 표 = new Map();
  if (!경로) return 표;
  // 검수 Astra r3 P1-6: 기본관측일을 주지 않으면 <…>/YYYY-MM-DD/SHIFT_관측.jsonl의 상위 폴더 날을 기본관측일로 쓴다
  // (CLI 「점검 --관측 <폴더>/2026-11-13/SHIFT_관측.jsonl」이 11-13 관측으로 11-27 D30까지 확정하지 않게).
  if (!날짜만(기본관측일)) 기본관측일 = 날짜만(path.basename(path.dirname(path.resolve(String(경로))))) || null;
  return 관측합치기(표, 적재.줄읽기(경로), { 기본관측일 });
}

/**
 * 관측 줄들을 표(Map: signal_id[#회차] → 관측일 오름차순 배열)에 합친다(검수 Astra r4 P1-5). 관측읽기와 오리진매일동기화가 함께 쓴다.
 * 한 파일 · 여러 폴더에 든 같은 신호의 서로 다른 날짜 관측(11-13 생존 · 11-27 해지)을 모두 남기고, 같은 키 · 같은 관측일이면 나중 줄로 바꾼다.
 * 각 줄에는 관측일(줄의 관측일 · 날짜 → 기본관측일)을 붙인다. 관측일이 없는 줄끼리도 같은 날(없음)로 보고 나중 줄로 바꾼다.
 */
function 관측합치기(표, 줄들, { 기본관측일 = null } = {}) {
  for (const x of 줄들 || []) {
    if (!객체인가(x) || !x.signal_id) continue;
    const 관측일 = 날짜만(x.관측일 || x.날짜) || 날짜만(기본관측일) || null;
    const 줄 = 관측일 ? { ...x, 관측일 } : x;
    const 키 = x.회차 ? `${x.signal_id}#${x.회차}` : x.signal_id;
    const 앞 = 표.get(키);
    const 목록 = Array.isArray(앞) ? 앞.slice() : (앞 ? [앞] : []);
    const 같은날 = 목록.findIndex((y) => (날짜만(y?.관측일) || null) === 관측일);
    if (같은날 >= 0) 목록[같은날] = 줄; else 목록.push(줄);
    목록.sort((a, b) => {
      const 가 = 날짜만(a?.관측일), 나 = 날짜만(b?.관측일);
      return 가 && 나 ? 가.localeCompare(나) : 0;
    });
    표.set(키, 목록);
  }
  return 표;
}

function 재개조건맞나(t, 값) {
  if (!수인가(값)) return false;
  switch (t.operator) {
    case '<': return 값 < t.threshold;
    case '<=': return 값 <= t.threshold;
    case '>': return 값 > t.threshold;
    case '>=': return 값 >= t.threshold;
    case '==': return 값 === t.threshold;
    default: return false;
  }
}

/**
 * 점검. 관측: Map(signal_id[#회차] → 관측) 또는 jsonl 경로. fetch를 주면 패키지 신호의 시계열을 공개 경로로 조회한다.
 * D10 · D30 판정을 확정(UNIQUE(signal_id, 회차) 소진)하는 것은 그 신호에 ① 명시 관측이 있거나 ② 외부 조회(fetch)가 실제로 돌아 응답 · 실패를 받았거나
 * ③ 관측없음확정: true일 때뿐이다(검수 r3 신규 P1-A). 셋 다 아니면 「관측 불가」로 확정하지 않고 관측대기 목록으로만 돌려준다 —
 * 관측 자료 없이 도는 일일 점검이 D10을 소진해 뒤에 들어온 진짜 관측(독립 2차 글 5건 + 실무 정착 1건)이 막히지 않게.
 */
/**
 * (신호, 회차, due)에 쓸 관측 하나(없으면 null). 명시 회차 키(signal_id#회차)가 최우선이다.
 * 회차 없는 관측(단일 객체 또는 관측일 오름차순 배열)은 회차 창 안의 유효 관측 가운데 가장 나중 것을 쓴다:
 * D10은 [d10_due, d30_due), D30은 [d30_due, ∞). 관측일이 없는 관측은 창을 따지지 않는다.
 */
function 회차관측고르기(관측표, s, 회차, due, 오늘 = null) {
  const 펼침 = (항목) => (Array.isArray(항목) ? 항목 : (항목 ? [항목] : []))
    .map((x, i) => ({ x, i, 일: 객체인가(x) ? 날짜만(x.관측일) : null }))
    .sort((a, b) => (a.일 && b.일 ? a.일.localeCompare(b.일) : 0) || a.i - b.i);
  // 검수 Astra r4 P1-7: 실행일(오늘)보다 뒤 날짜의 관측은 아직 일어나지 않은 관측이라 쓰지 않는다(명시 회차 줄 · 회차 없는 줄 모두).
  const 미래 = (일) => Boolean(일 && 날짜만(오늘) && 일 > 오늘);
  // 명시 회차 키(signal_id#회차)가 최우선이다. 날짜별 배열이면 실행일까지의 유효 관측 가운데 가장 나중 것을 쓴다(검수 Astra r4 P1-5).
  const 회차목록 = 펼침(관측표.get(`${s.signal_id}#${회차}`));
  if (회차목록.length) {
    const 맞음 = 회차목록.filter(({ x, 일 }) => !미래(일) && 유효관측인가(x));
    if (맞음.length) return 맞음[맞음.length - 1].x;
    // 검수 Astra r5 P1-2: 명시 회차 줄이 모두 미래 · 무효면 null로 끝내지 않고 회차 없는 관측 목록으로 폴백한다.
  }
  const 목록 = 펼침(관측표.get(s.signal_id));
  const d30 = 회차 === 'D10' ? (s.관측창?.d30_due || null) : null;
  const 맞음 = 목록.filter(({ x, 일 }) => !x.회차 && !미래(일) && 유효관측인가(x) && (!일 || (일 >= due && (!d30 || 일 < d30))));
  return 맞음.length ? 맞음[맞음.length - 1].x : null;
}

async function 점검({ 상태폴더 = 기본상태폴더(), 오늘 = 오늘KST(), 실행 = false, 관측 = null, fetch: f = null, 관측없음확정 = false } = {}) {
  if (!날짜만(오늘)) throw new 원장오류('BAD_DATE', `오늘 꼴이 틀렸다: ${오늘}`);
  const 관측표 = 관측 instanceof Map ? 관측 : 관측읽기(관측);
  const 만기목록 = (v) => {
    const 일감 = [];
    for (const s of v.신호.values()) {
      if (s.대기열제외) continue;
      for (const 회차 of ['D10', 'D30']) {
        const due = 회차 === 'D10' ? s.관측창?.d10_due : s.관측창?.d30_due;
        if (due && due <= 오늘 && !s.점검[회차]) 일감.push({ s, 회차, due });
      }
    }
    return 일감.sort((a, b) => a.due.localeCompare(b.due) || a.s.signal_id.localeCompare(b.s.signal_id) || a.회차.localeCompare(b.회차));
  };
  // 공개 조회는 잠금 밖에서 먼저.
  const 조회표 = new Map();
  if (f) {
    for (const { s, 회차, due } of 만기목록(뷰짓기(상태폴더))) {
      if (!s.패키지) continue;
      조회표.set(`${s.signal_id}#${회차}`, await 공개조회(s.패키지, { 부터: s.first_published_at, 까지: due, fetch: f }));
    }
  }
  // 한 BEGIN IMMEDIATE 트랜잭션 안에서: 만기 판정(UNIQUE(signal_id, stage)) · 재개 대조 · 실험 TTL · D30 서랍행에 매인 제품 기획의 의무 재심
  // (UNIQUE(opportunity_id, signal_id, stage))을 함께 적는다. 앞 실행이 판정만 적고 끊겼어도 재심 쓸기가 빠진 재심을 다시 채운다.
  const 일 = (tx) => {
    const v = 뷰짓기(상태폴더, tx.원장());
    const 지금 = new Date().toISOString();
    const 새 = { signals: [], bottlenecks: [], opportunities: [] };
    const 처리 = [];
    const 관측대기 = [];
    const 서랍D30 = new Set([...v.신호.values()].filter((s) => s.점검.D30?.결과 === '서랍행').map((s) => s.signal_id));
    for (const { s, 회차, due } of 만기목록(v)) {
      // 회차를 밝힌 관측이 먼저다. 회차 없는 관측은 관측일이 그 회차의 due보다 앞서면 쓰지 않는다(검수 Astra r2 P1 #13):
      // 11-13에 D10용으로 쓴 회차 없는 관측 1줄이 11-27 D30(due 11-27)까지 살아남은 것으로 확정하지 않게 한다.
      // 검수 Astra r3 P1-7: 밀린 두 회차를 한 번에 동기화하면 회차 없는 관측이 날짜별 배열로 온다. 회차 창([D10 due, D30 due) · [D30 due, ∞))에 맞는 관측을 고른다.
      const 관 = 회차관측고르기(관측표, s, 회차, due, 오늘); // 메타 키만 든 빈 관측 줄은 관측이 아니다(검수 r4 P1-A)
      const 조 = 조회표.get(`${s.signal_id}#${회차}`) || null;
      // 외부 호출이 0회였던 조기 반환(미지원 등록소 · 패키지 정보 없음)은 실제 외부 조회가 아니다.
      const 실조회 = Boolean(조 && 조.외부호출수 !== 0);
      // 명시 관측도, 실제 외부 조회도, 관측없음확정도 없으면 판정을 확정하지 않는다(고유 키를 소진하지 않고 관측대기로만).
      if (!관 && !실조회 && 관측없음확정 !== true) {
        관측대기.push({ signal_id: s.signal_id, 제목: s.제목, 회차, due, 늦음일: 날차(due, 오늘) });
        continue;
      }
      if (!tx.판정선점(s.signal_id, 회차)) continue; // 다른 실행이 먼저 판정했다(고유 키)
      const r = 판정하기(s, 회차, 관, 조);
      새.signals.push({ ev: 'check', signal_id: s.signal_id, 회차, key: `${s.signal_id}#${회차}`, due, 날짜: 오늘, at: 지금, ...r, 공개조회: 조 ? { 상태: 조.상태, 주소: 조.주소, 까닭: 조.까닭, 외부호출수: Number.isInteger(조.외부호출수) ? 조.외부호출수 : null } : null });
      처리.push({ signal_id: s.signal_id, 제목: s.제목, 회차, due, 결과: r.결과, 까닭: r.까닭, 늦음일: 날차(due, 오늘) });
      if (r.결과 === '서랍행') {
        // 부정 신호는 신호의 서랍행 근거일 뿐, 연결된 병목은 열림 그대로 두고 교훈만 붙인다.
        for (const bid of s.bottleneck_ids || []) {
          새.bottlenecks.push({ ev: 'lesson', bottleneck_id: bid, signal_id: s.signal_id, 회차, 교훈: `「${s.제목}」 ${회차} 서랍행: ${r.까닭}`, 날짜: 오늘, at: 지금 });
        }
        if (회차 === 'D30') 서랍D30.add(s.signal_id);
      }
    }
    // 의무 재심 쓸기: D30 서랍행 신호에 매인 제품 기획 가설마다 한 번(고유 키). 이번 판정과 앞서 적힌 판정을 함께 본다.
    for (const sid of 서랍D30) {
      for (const o of v.기회.values()) {
        if (o.signal_id !== sid || o.상태 !== '제품 기획' || o.재심필요) continue;
        if (!tx.재심선점(o.opportunity_id, sid, 'D30')) continue;
        새.opportunities.push({ ev: 'review_required', opportunity_id: o.opportunity_id, signal_id: sid, 회차: 'D30', 까닭: `연결 신호 ${sid} D30 서랍행(기획 유지 조건 재심)`, 날짜: 오늘, at: 지금 });
      }
    }
    // 재개 대조
    const 재개 = [];
    for (const o of v.기회.values()) {
      if (o.상태 !== '기각' || !o.reopen_trigger) continue;
      const t = o.reopen_trigger;
      for (const s of v.신호.values()) {
        if (s.discovered_at < o.기각일 || o.재개후보.some((x) => x.signal_id === s.signal_id)) continue;
        const 맞음 = (s.돌파수치 || []).find((x) => x.metric === t.metric && x.unit === t.unit && 재개조건맞나(t, x.value));
        if (!맞음) continue;
        새.opportunities.push({ ev: 'reopen_candidate', opportunity_id: o.opportunity_id, signal_id: s.signal_id, 값: 맞음, 날짜: 오늘, at: 지금 });
        재개.push({ opportunity_id: o.opportunity_id, signal_id: s.signal_id, 값: 맞음, 조건: t });
      }
    }
    // 실험 TTL
    const ttl = [];
    for (const o of v.기회.values()) {
      if (o.상태 !== '저비용 비교 실험' || !o.실험시작일) continue;
      if (날차(o.실험시작일, 오늘) < 실험TTL일 || o.ttl만료.some((x) => x.실험시작일 === o.실험시작일)) continue;
      새.opportunities.push({ ev: 'ttl_expired', opportunity_id: o.opportunity_id, 실험시작일: o.실험시작일, 날짜: 오늘, at: 지금 });
      ttl.push({ opportunity_id: o.opportunity_id, 실험시작일: o.실험시작일 });
    }
    for (const k of ['signals', 'bottlenecks', 'opportunities']) tx.덧붙이기(k, 새[k]);
    // 자동 RSI(검수 r2 P2-3): D10 표본 3건 도달 확인 · 가중치 갱신 · 표본 커서(rsi_run.D10판정수) 기록을 판정과 같은 BEGIN IMMEDIATE 안에서 한다.
    // 동시에 도는 두 점검은 차례로만 이 자리에 들어오고, 뒤 실행은 앞 실행이 적은 커서를 보고 같은 D10 표본에 RSI를 다시 걸지 않는다.
    let 자동rsi = null;
    if (실행) {
      const 미리 = rsi계산(상태폴더, tx.원장(), { tx });
      if (미리.점검때) 자동rsi = rsi적용(상태폴더, 미리, tx);
    }
    return { 오늘, 실행, 처리: 정제값(처리), 관측대기: 정제값(관측대기), 재개후보: 정제값(재개), TTL만료: ttl, 재심: 새.opportunities.filter((x) => x.ev === 'review_required').map((x) => x.opportunity_id), rsi: 자동rsi };
  };
  if (!실행) return 일(보기도구(상태폴더));
  return 원장트랜잭션(상태폴더, 일);
}

/* ── 실증 강제 적대적 반박 게이트 ──────────────────────────── */

const 반박유형 = Object.freeze(['과대광고', '더 싼 대안', '빅테크 흡수', '유지 실패', '플랫폼 정책·규제']);
const 반박판정 = Object.freeze(['성립', '불성립', '못 찾음']);
const 실증종류 = Object.freeze({ '대체재 비교': '대체재 비교', '대체재 가격·시간 비교': '대체재 비교', '실패 원문': '실패 원문', '실사용자 실패 원문': '실패 원문', '원가 역산': '원가 역산', 'API 단위 원가 역산': '원가 역산' });

/** 정제한 글에서 가린 비밀 · 메일 자리([가림] · [메일])를 뺀 실제 내용(검수 Astra P1: 비밀만 든 값은 정제 뒤 내용이 없다). */
const 실글 = (s) => String(s || '').replace(/\[(?:가림|메일)\]/g, ' ').replace(/\s+/g, ' ').trim();
/** 가림표([가림] · [메일])와 공백을 모두 뺀 실제 글자 수(검수 Astra r2 P1 #11: 「가[메일]나다」는 3자다). */
// 검수 Astra r3 P1-4: UTF-16 길이가 아니라 실제 글자 · 숫자 코드포인트 수로 센다(「📉📉」 「----」 → 0).
const 실질길이 = (s) => (String(s || '').replace(/\[(?:가림|메일)\]/g, '').match(/[\p{L}\p{N}]/gu) || []).length;
/**
 * 원장에 저장된 반박 하나가 지금의 반박검증 기준으로도 완료 반박인가(검수 Astra r4 P1-4).
 * 반증조건 실질 4자 이상 + 정제 기준을 지나는 실증 1건 이상(실패 원문 · 대체재 비교는 안전URL을 지나는 url, 원가 역산은 단가 · 건당사용량 · 건당원가 숫자)
 * + 「못 찾음」이면 찾아본범위 실질 1자 이상.
 */
function 저장반박유효(r) {
  if (!r || typeof r !== 'object') return false;
  // 검수 Astra r6 P1-1: 반박검증과 같이 유형 · 판정도 허용 목록 안이어야 한다(구 JSONL의 판정 누락 · 모르는 유형 반박은 완료 반박이 아니다).
  if (typeof r.유형 !== 'string' || !반박유형.includes(r.유형)) return false;
  if (typeof r.판정 !== 'string' || !반박판정.includes(r.판정)) return false;
  if (typeof r.반증조건 !== 'string' || 실질길이(r.반증조건) < 4) return false;
  if (!Array.isArray(r.실증) || r.실증.length === 0) return false;
  const 실증유효 = (e) => {
    if (!e || typeof e !== 'object') return false;
    const 종류 = e.유형 || Object.keys(근거종류표).find((k) => 근거종류표[k] === e.근거종류) || null;
    // 검수 Astra r5 P1-1 · r6 P1-2: 신규 입력의 실증검사와 같은 기준(실패 원문은 날짜 필수, 대체재 비교는 비교요약 + 가격·시간 숫자,
    // 원가 역산은 API · 단위 + 음수 아닌 숫자 3개 + 곱셈 정합)으로 본다.
    // 검수 Astra r7 P1-1: 글 칸(비교요약 · api · 단위 · 찾아본범위)은 실증검사 · 반박검증과 같은 실글(...) 기준이다(「$」 「₩」 단위도 통과).
    if (종류 === '실패 원문') return typeof e.url === 'string' && Boolean(안전URL(e.url)) && Boolean(날짜만(e.날짜));
    if (종류 === '대체재 비교') {
      return typeof e.url === 'string' && Boolean(안전URL(e.url)) && typeof e.비교요약 === 'string' && Boolean(실글(e.비교요약))
        && Boolean(e.단위비용 && (수인가(e.단위비용.가격) || 수인가(e.단위비용.소요시간분)));
    }
    if (종류 === '원가 역산') {
      const u = e.단위비용;
      return Boolean(u && typeof u.api === 'string' && Boolean(실글(u.api)) && typeof u.단위 === 'string' && Boolean(실글(u.단위))
        && [u.단가, u.건당사용량, u.건당원가].every((n) => 수인가(n) && n >= 0)
        && Math.abs(u.단가 * u.건당사용량 - u.건당원가) <= Math.max(1e-9, Math.abs(u.건당원가) * 0.01));
    }
    return false;
  };
  if (!r.실증.some(실증유효)) return false;
  if (r.판정 === '못 찾음' && !(typeof r.찾아본범위 === 'string' && Boolean(실글(r.찾아본범위)))) return false;
  return true;
}
/** 글 칸은 글일 때만 받는다(검수 Astra r2 P1 #11): {} · [] · 참거짓 · 수가 String()으로 「[object Object]」가 되어 지나가지 않게. */
const 문자열만 = (v) => (typeof v === 'string' ? 글(v) : '');

function 실증검사(x) {
  const 종류 = 실증종류[문자열만(x?.종류)];
  if (!종류) return { 유효: false, 까닭: `모르는 실증 종류: ${문자열만(x?.종류) || '(없음)'}` };
  if (종류 === '대체재 비교') {
    // 정제한 뒤에도 남는지로 본다(검수 Astra P1): 인용 · 비밀만 든 이름이나 안전URL이 지우는 주소는 실증이 아니다.
    if (!문자열만(x.대체재) || !실글(요약정제(문자열만(x.대체재), 60))) return { 유효: false, 까닭: '대체재 이름이 없다(정제 뒤 빈 값 포함)' };
    if (!수인가(x.가격) && !수인가(x.소요시간분)) return { 유효: false, 까닭: '대체재 가격이나 소요 시간(분) 숫자가 없다' };
    if (!URL식.test(문자열만(x.출처)) || !안전URL(문자열만(x.출처))) return { 유효: false, 까닭: '대체재 비교의 출처 URL이 없거나 안전URL 검사를 지나지 못한다' };
  } else if (종류 === '실패 원문') {
    if (!URL식.test(문자열만(x.url)) || !안전URL(문자열만(x.url))) return { 유효: false, 까닭: '실사용자 실패 원문 URL이 없거나 안전URL 검사를 지나지 못한다' };
    if (!날짜만(x.날짜)) return { 유효: false, 까닭: '실패 원문 날짜(YYYY-MM-DD)가 없다' };
  } else {
    if (!문자열만(x.api) || !문자열만(x.단위) || !실글(요약정제(문자열만(x.api), 40)) || !실글(요약정제(문자열만(x.단위), 20))) return { 유효: false, 까닭: '원가 역산에 API와 단위가 없다(정제 뒤 빈 값 포함)' };
    if (![x.단가, x.건당사용량, x.건당원가].every((n) => 수인가(n) && n >= 0)) return { 유효: false, 까닭: '단가 · 건당사용량 · 건당원가 숫자가 모두 있어야 한다' };
    const 계산 = x.단가 * x.건당사용량;
    if (Math.abs(계산 - x.건당원가) > Math.max(1e-9, Math.abs(x.건당원가) * 0.01)) return { 유효: false, 까닭: `원가 역산이 맞지 않는다(단가×사용량=${계산}, 적은 값 ${x.건당원가})` };
  }
  return { 유효: true, 종류 };
}

const 근거종류표 = Object.freeze({ '대체재 비교': '대체재 가격·시간 비교', '실패 원문': '실사용자 실패 원문', '원가 역산': 'API 단위 원가 역산' });
const 수나없음 = (v) => (수인가(v) ? v : null);
/**
 * 검사를 지난 실증 하나 → 원장에 남기는 허용 칸만: { 유형, 근거종류, url(안전URL), 날짜, 비교요약(짧은 정제 요약), 단위비용, 실험ID, 반증조건 }.
 * 그 밖의 임의 칸(메일 · 토큰 · 원문 본문 등)은 버린다.
 */
function 실증정제(x, 종류) {
  const 요약 = 종류 === '대체재 비교'
    ? `${요약정제(문자열만(x.대체재), 60)}${수인가(x.가격) ? ` 가격 ${x.가격}` : ''}${수인가(x.소요시간분) ? ` · ${x.소요시간분}분` : ''}`
    : 종류 === '실패 원문' ? `실사용자 실패 원문(${날짜만(x.날짜)})` : `${요약정제(문자열만(x.api), 40)} ${x.단가}×${x.건당사용량}=${x.건당원가} (${요약정제(문자열만(x.단위), 20)})`;
  const o = {
    유형: 종류, 근거종류: 근거종류표[종류], url: 안전URL(문자열만(x.출처) || 문자열만(x.url)) || null, 날짜: 날짜만(x.날짜), 비교요약: 요약정제(요약, 120) || null,
    단위비용: 종류 === '원가 역산' ? { api: 요약정제(문자열만(x.api), 40), 단위: 요약정제(문자열만(x.단위), 20), 단가: x.단가, 건당사용량: x.건당사용량, 건당원가: x.건당원가 }
      : 종류 === '대체재 비교' ? { 가격: 수나없음(x.가격), 소요시간분: 수나없음(x.소요시간분) } : null,
    실험ID: 글정제(문자열만(x.실험ID), 60) || null, 반증조건: 요약정제(문자열만(x.반증조건), 200) || null,
  };
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== ''));
}

/** 반박 입력 → { 유효, 코드?, 까닭?, 반박? }. 실증 없는 일반론은 INVALID_GENERIC_REBUTTAL. */
function 반박검증(입력) {
  const x = 입력 && typeof 입력 === 'object' ? 입력 : {};
  const 유형 = 문자열만(x.유형).replace(/\s*[·/]\s*/g, '·');
  if (!반박유형.includes(유형)) return { 유효: false, 코드: 'INVALID_TYPE', 까닭: `반박 유형은 ${반박유형.join(' / ')} 가운데 하나다: ${문자열만(x.유형) || '(없음)'}` };
  const 실증들 = Array.isArray(x.실증) ? x.실증 : [];
  const 검사 = 실증들.map(실증검사);
  const 유효실증 = [];
  실증들.forEach((e, i) => {
    if (!검사[i].유효) return;
    const 정제 = 실증정제(e, 검사[i].종류);
    // 정제 뒤에도 대체재 비교 · 실패 원문은 url이 남아야 유효 실증이다(안전URL이 지운 주소로 반박을 세우지 않는다).
    if ((검사[i].종류 === '대체재 비교' || 검사[i].종류 === '실패 원문') && !정제.url) return;
    유효실증.push(정제);
  });
  if (!유효실증.length) {
    return {
      유효: false, 코드: 'INVALID_GENERIC_REBUTTAL',
      까닭: `실증(대체재 가격 · 시간 비교 / 실사용자 실패 원문 URL · 날짜 / API 단위 원가 역산) 가운데 하나도 성립하지 않는 일반론이다${검사.length ? `: ${검사.map((c) => c.까닭).join('; ')}` : ''}`,
    };
  }
  // 정제한 뒤의 값으로 검사한다(검수 Astra P1): 인용 · 비밀만 든 반증조건은 정제 뒤 빈 글이 되어 유효 반박이 아니다.
  // 가림표 · 공백을 뺀 실제 글자로 4자 이상이어야 한다(검수 Astra r2 P1 #11).
  const 반증조건 = 요약정제(문자열만(x.반증조건), 200);
  if (실질길이(반증조건) < 4) return { 유효: false, 코드: 'INVALID_NO_FALSIFIER', 까닭: '반증 조건(무엇이 확인되면 이 반박이 무너지는가)이 정제한 뒤에도 4자 이상이어야 한다' };
  const 판정 = 문자열만(x.판정);
  if (!반박판정.includes(판정)) return { 유효: false, 코드: 'INVALID_VERDICT', 까닭: `판정은 ${반박판정.join(' / ')} 가운데 하나다` };
  if (판정 === '못 찾음') {
    const 찾아본범위 = 요약정제(문자열만(x.찾아본범위), 200);
    if (!실글(찾아본범위)) return { 유효: false, 코드: 'INVALID_SCOPE', 까닭: '「못 찾음」은 찾아본 범위를 함께 적는다(지어내기 금지 · 정제 뒤 빈 값 포함)' };
  }
  // 원장에 남는 반박도 정제한다: 작성자는 authorHash(반박 AI 채점의 열쇠), 주장 · 반증조건 · 찾아본범위는 짧은 정제 요약.
  const authorHash = 작성자해시(문자열만(x.작성자) || '미상');
  return {
    유효: true,
    반박: {
      rebuttal_id: `rb_${해시(JSON.stringify([유형, 유효실증, 반증조건, 판정, authorHash]))}`,
      유형, 주장: 요약정제(문자열만(x.주장), 200) || null, 실증: 유효실증, 반증조건, 판정, 찾아본범위: 요약정제(문자열만(x.찾아본범위), 200) || null,
      authorHash, 기각권고: 판정 === '성립' && 유형 === '더 싼 대안',
    },
  };
}

function 기회찾기(v, id) {
  const o = v.기회.get(id);
  if (!o) throw new 원장오류('NOT_FOUND', `기회 가설이 없다: ${id}`);
  return o;
}

// 일반론 해소 문장(「검토 완료」 「확인함」 등): 반증 내용으로 받지 않는다.
const 일반론해소식 = /^(?:(?:검토|확인|해소|처리|반영|점검)\s*(?:완료|함|했음|했다|됨|끝)?|ok|done|resolved|n\/a|없음)[.!。\s]*$/i;
// 상투어(검수 r3 P1-9): 이 말들과 빈칸 · 구두점을 모두 지운 뒤 남은 실질 내용(수치 · 대상 · 변화 · 비교)이 6자 미만이면 일반론이다.
// 긴 말부터 지운다(「했음」을 「함」보다 먼저).
const 상투어들 = ['했습니다', '하였음', '했음', '했다', '검토', '확인', '완료', '처리', '통과', '문제', '없음', '이슈', '반영', '정상', '이상', '승인', '진행', '예정', '해소', '점검',
  'ok', 'done', 'resolved', 'n/a', '및', '후', '됨', '함'];
const 상투어식 = new RegExp(상투어들.map((w) => w.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|'), 'gi');
const 실질최소 = 6;
/** 상투어 · 빈칸 · 구두점을 지운 실질 내용. */
const 실질내용 = (s) => String(s).replace(상투어식, '').replace(/[\s\p{P}\p{S}]+/gu, '');
/**
 * 반박 해소 근거 → 원장에 남길 정제 근거. 실제 반증 근거가 있어야 한다:
 *   { url(안전URL을 지나는 주소) | 실험ID | 실측수치(숫자 또는 { 값, 단위 }) } 가운데 하나 + 반증내용 10자 이상(일반론 문장 아님).
 * 반증내용 · 실험ID · url은 글(string)이어야 한다(검수 r3 P1-9: {} · [] · 참거짓은 「[object Object]」로 저장되지 않게 즉시 거절).
 * 상투어(검토 · 확인 · 완료 · 처리 · 통과 · 문제 · 없음 …)를 지운 실질 내용이 6자 미만이면 거절한다(「검토 완료 및 확인 완료」).
 * 아니면 INVALID_GENERIC_RESOLUTION(종료 2). 글 하나만 준 옛 꼴(「검토 완료」 따위)도 거절한다.
 */
function 해소근거검증(근거) {
  const 못 = (까닭) => { throw new 원장오류('INVALID_GENERIC_RESOLUTION', `무효(INVALID_GENERIC_RESOLUTION): ${까닭}`, 2); };
  if (!근거 || typeof 근거 !== 'object' || Array.isArray(근거)) 못('해소 근거는 { url | 실험ID | 실측수치, 반증내용 } 객체여야 한다(일반론 한 줄은 받지 않는다)');
  for (const k of ['반증내용', '실험ID', 'url']) {
    if (근거[k] !== undefined && 근거[k] !== null && typeof 근거[k] !== 'string') 못(`${k}는 글이어야 한다(받은 꼴: ${Array.isArray(근거[k]) ? '배열' : typeof 근거[k]})`);
  }
  if (typeof 근거.반증내용 !== 'string') 못('반증내용(반증 조건이 실제로 확인된 사실)이 글로 있어야 한다');
  const url = 근거.url != null ? 안전URL(글(근거.url)) : null;
  if (근거.url != null && !(url && URL식.test(url))) 못('해소 근거 url이 공개해도 되는 http(s) 주소가 아니다');
  const 실험ID = 글정제(근거.실험ID, 60) || null;
  const 실측 = 수인가(근거.실측수치) ? 근거.실측수치
    : (근거.실측수치 && typeof 근거.실측수치 === 'object' && !Array.isArray(근거.실측수치) && 수인가(근거.실측수치.값)) ? { 값: 근거.실측수치.값, 단위: 요약정제(근거.실측수치.단위, 20) || null } : null;
  if (!url && !실험ID && 실측 === null) 못('실제 반증 근거(url · 실험ID · 실측수치 가운데 하나)가 없다');
  // 검수 r2 P1-8: 인용 · 비밀 · 제어 문자를 먼저 정제한 뒤의 글로 길이와 일반론을 잰다(「"검토 완료 확인 처리"」처럼 따옴표로 감싸 정제 뒤 빈칸이 되는 우회 차단).
  const 반증 = 요약정제(글(근거.반증내용), 300);
  const 잴글 = 반증.replace(/\[(?:가림|메일)\]/g, ' ').replace(/\s+/g, ' ').trim(); // 가린 비밀 · 메일 자리는 내용으로 세지 않는다
  if (잴글.length < 10 || 일반론해소식.test(잴글) || 일반론해소식.test(잴글.replace(/\s+/g, ''))) 못('반증내용(반증 조건이 실제로 확인된 사실)이 정제한 뒤에도 10자 이상의 구체 문장이어야 한다');
  if (실질내용(잴글).length < 실질최소) 못(`반증내용에서 상투어(검토 · 확인 · 완료 · 처리 · 통과 …)를 뺀 실질 내용(수치 · 대상 · 변화 · 비교)이 ${실질최소}자 미만이다`);
  return Object.fromEntries(Object.entries({ url, 실험ID, 실측수치: 실측, 반증내용: 반증 }).filter(([, v]) => v !== null && v !== ''));
}

function 반박({ 상태폴더 = 기본상태폴더(), 기회: id, 입력, 오늘 = 오늘KST() }) {
  return 원장트랜잭션(상태폴더, (tx) => {
    const v = 뷰짓기(상태폴더, tx.원장());
    const o = 기회찾기(v, id);
    const 지금 = new Date().toISOString();
    const 쓰기 = (ev) => tx.덧붙이기('opportunities', [{ ...ev, opportunity_id: id, 날짜: 오늘, at: 지금 }]);
    if (입력 && 입력.해소) {
      const r = o.반박.find((x) => x.rebuttal_id === 입력.해소);
      if (!r) throw new 원장오류('NOT_FOUND', `반박이 없다: ${입력.해소}`);
      if (r.판정 !== '성립' || r.해소) throw new 원장오류('NOT_NEEDED', '해소할 것은 미해소 「성립」 반박뿐이다');
      const 근거 = 해소근거검증(입력.근거);
      쓰기({ ev: 'rebuttal_resolved', rebuttal_id: r.rebuttal_id, 근거 });
      return { 해소: r.rebuttal_id, 근거 };
    }
    if (!['관찰', '저비용 비교 실험'].includes(o.상태)) throw new 원장오류('WRONG_STATE', `반박 게이트는 0일 급행(병행)과 승격 직전에만 연다. 지금 상태: ${o.상태}`, 3);
    const r = 반박검증(입력);
    if (!r.유효) {
      // 무효 기록은 남기고(커밋) 거절한다.
      쓰기({ ev: 'rebuttal_invalid', 코드: r.코드, 까닭: r.까닭, authorHash: 작성자해시(글(입력?.작성자) || '미상') });
      tx.나중에던짐(new 원장오류(r.코드, `무효(${r.코드}): ${r.까닭}`, 2));
      return null;
    }
    if (o.반박.some((x) => x.rebuttal_id === r.반박.rebuttal_id)) return { 반박: r.반박, 중복: true };
    쓰기({ ev: 'rebuttal', 반박: r.반박 });
    return { 반박: r.반박 };
  });
}

/* ── 유호님 결정 ───────────────────────────────────────────── */

const 유호님결정값 = Object.freeze(['승인', '대기', '보류', '기각']);

/**
 * 제품 기획 기회에 유호님 결정을 남긴다(검수 Astra P1): { ev: 'yuho_decision', opportunity_id, 결정, 날짜, at }.
 * 오리진판.js는 결정이 「승인」인 제품 기획 기회만 기획됨으로 올린다(그 밖은 설계중 초안까지만).
 */
function 유호님결정({ 상태폴더 = 기본상태폴더(), 기회: id, 결정, 오늘 = 오늘KST() } = {}) {
  const 값 = 글(결정);
  if (!유호님결정값.includes(값)) throw new 원장오류('USAGE', `--결정은 ${유호님결정값.join(', ')} 가운데 하나다: ${값 || '(빈 값)'}`);
  return 원장트랜잭션(상태폴더, (tx) => {
    const v = 뷰짓기(상태폴더, tx.원장());
    const o = 기회찾기(v, id);
    tx.덧붙이기('opportunities', [{ ev: 'yuho_decision', opportunity_id: id, 결정: 값, 날짜: 오늘, at: new Date().toISOString() }]);
    return { 기회: id, 상태: o.상태, 앞결정: o.유호님결정 ?? null, 결정: 값 };
  });
}

/* ── 4상태 전이 ────────────────────────────────────────────── */

const 기각사유 = Object.freeze(['기존 대안으로 충분', '비교 실험 실패', '수정 수고 미개선', '흡수 확정']);
const 비교연산 = Object.freeze(['<', '<=', '>', '>=', '==']);
const 본질잣대 = Object.freeze(['단계와 수정 시간 감소', '최선 대비 동등 이상 품질', '겉포장만 바꾼 것 아님', '다음 제품 자산 축적']);

function 재개조건검사(t) {
  if (!t || typeof t !== 'object') return 'reopen_trigger { metric, operator, threshold, unit }가 없다';
  if (!글(t.metric)) return 'reopen_trigger.metric이 없다';
  if (!비교연산.includes(t.operator)) return `reopen_trigger.operator는 ${비교연산.join(' ')} 가운데 하나다`;
  if (!수인가(t.threshold)) return 'reopen_trigger.threshold는 숫자여야 한다';
  if (!글(t.unit)) return 'reopen_trigger.unit이 없다';
  return null;
}

/** 실험 결과의 정규 칸과 받는 별칭(검수 r3 P1-8). 저장은 정규 이름만 한다. */
const 실험별칭 = Object.freeze({ 사람수정분_실험: ['사람수정분_실험', '실험수정시간'], 사람수정분_대안: ['사람수정분_대안', '대안수정시간'] });
const 실험정수칸 = Object.freeze(['시작과업수', '승', '무', '패']);
const 실험없음 = Symbol('실험 결과 없음');
/**
 * 실험 결과 수치(검수 r2 P1-9 · r3 P1-8): 근거.실험과 근거.실험결과, 그 안의 사람수정분_실험 · 실험수정시간, 사람수정분_대안 · 대안수정시간 —
 * 입력에 있는 모든 별칭 칸을 하나도 빼지 않고 검사한다. 어느 하나라도 불가능한 값(음수 · 비정수 · 분모 0 · 승 + 무 > 시작과업수)이거나
 * 두 별칭 값이 서로 다르면 즉시 INVALID_EXPERIMENT(종료 2). 통과하면 정규 구조 하나
 *   { 시작과업수, 승, 무, 패, 사람수정분_실험, 사람수정분_대안, 수정0회율, 기준대안, 실험ID }(있는 칸만)를 돌려준다(미검증 별칭 키는 버린다).
 * 실험 결과가 아예 없으면 {}(관문 까닭 · 종료 3으로 알린다).
 */
function 실험정규화(근거) {
  const 못 = (까닭) => { throw new 원장오류('INVALID_EXPERIMENT', `무효(INVALID_EXPERIMENT): ${까닭}`, 2); };
  const 원들 = [['실험', 근거?.실험], ['실험결과', 근거?.실험결과]].filter(([, v]) => v !== undefined && v !== null);
  if (!원들.length) return {};
  const 모음 = new Map(); // 정규 칸 → [{ 어디, 값 }]
  const 넣기 = (칸, 어디, 값) => { if (!모음.has(칸)) 모음.set(칸, []); 모음.get(칸).push({ 어디, 값 }); };
  for (const [이름, 원] of 원들) {
    if (typeof 원 !== 'object' || Array.isArray(원)) 못(`${이름}은 객체여야 한다`);
    for (const k of 실험정수칸) {
      if (원[k] === undefined || 원[k] === null) continue;
      if (!(Number.isInteger(원[k]) && 원[k] >= 0)) 못(`${이름}.${k}는 0 이상의 정수여야 한다: ${JSON.stringify(원[k])}`);
      넣기(k, `${이름}.${k}`, 원[k]);
    }
    for (const 별칭 of 실험별칭.사람수정분_실험) {
      if (원[별칭] === undefined || 원[별칭] === null) continue;
      if (!(Number.isFinite(원[별칭]) && 원[별칭] >= 0)) 못(`${이름}.${별칭}(실험수정시간)은 0 이상의 유한수여야 한다: ${JSON.stringify(원[별칭])}`);
      넣기('사람수정분_실험', `${이름}.${별칭}`, 원[별칭]);
    }
    for (const 별칭 of 실험별칭.사람수정분_대안) {
      if (원[별칭] === undefined || 원[별칭] === null) continue;
      if (!(Number.isFinite(원[별칭]) && 원[별칭] > 0)) 못(`${이름}.${별칭}(대안수정시간)은 0보다 큰 유한수여야 한다: ${JSON.stringify(원[별칭])}`);
      넣기('사람수정분_대안', `${이름}.${별칭}`, 원[별칭]);
    }
    if (원.수정0회율 !== undefined && 원.수정0회율 !== null) {
      if (!(Number.isFinite(원.수정0회율) && 원.수정0회율 >= 0 && 원.수정0회율 <= 100)) 못(`${이름}.수정0회율은 0 이상 100 이하의 유한수여야 한다(백분율): ${JSON.stringify(원.수정0회율)}`);
      넣기('수정0회율', `${이름}.수정0회율`, 원.수정0회율);
    }
    for (const k of ['기준대안', '실험ID']) {
      if (원[k] === undefined || 원[k] === null) continue;
      if (typeof 원[k] !== 'string') 못(`${이름}.${k}는 글이어야 한다`);
      넣기(k, `${이름}.${k}`, 원[k]);
    }
    // 객체마다 제 안의 셈도 맞아야 한다(한쪽만 오염돼도 거절).
    if (원.시작과업수 !== undefined && 원.시작과업수 !== null) {
      if (원.시작과업수 < 1) 못(`${이름}.시작과업수는 1 이상이어야 한다(분모 0)`);
      const 합 = (원.승 ?? 0) + (원.무 ?? 0);
      if (합 > 원.시작과업수) 못(`${이름}: 승 + 무(${합})가 시작한 과업 수(${원.시작과업수})보다 많다`);
      if (원.패 !== undefined && 원.패 !== null && 합 + 원.패 > 원.시작과업수) 못(`${이름}: 승 + 무 + 패(${합 + 원.패})가 시작한 과업 수(${원.시작과업수})보다 많다`);
    }
  }
  const x = {};
  for (const [칸, 값들] of 모음) {
    const 다른 = 값들.find((v) => v.값 !== 값들[0].값);
    if (다른) 못(`${값들[0].어디}(${JSON.stringify(값들[0].값)})와 ${다른.어디}(${JSON.stringify(다른.값)})가 서로 다르다(별칭 모순)`);
    x[칸] = 값들[0].값;
  }
  if (x.시작과업수 !== undefined) {
    if (x.시작과업수 < 1) 못('실험.시작과업수는 1 이상이어야 한다');
    const 합 = (x.승 ?? 0) + (x.무 ?? 0);
    if (합 > x.시작과업수) 못(`승 + 무(${합})가 시작한 과업 수(${x.시작과업수})보다 많다`);
    if (x.패 !== undefined && 합 + x.패 > x.시작과업수) 못(`승 + 무 + 패(${합 + x.패})가 시작한 과업 수(${x.시작과업수})보다 많다`);
  }
  return x;
}
/** 옛 이름: 관문이 쓰는 실험 수치(정규 구조). */
function 실험수치(근거) { return 실험정규화(근거); }
/**
 * 원장에 남길 전이 근거(검수 r3 P1-8 · P1-C): 실험 · 실험결과는 검증한 정규 구조 하나(실험)로만, 바깥손님근거는 정제 뒤 유효한 항목만 남긴다.
 */
function 저장근거(근거) {
  const g = { ...(근거 || {}) };
  if (g.실험 !== undefined || g.실험결과 !== undefined) {
    const x = 실험정규화(g);
    delete g.실험결과;
    if (Object.keys(x).length) g.실험 = x; else delete g.실험;
  }
  if (g.바깥손님근거 !== undefined) g.바깥손님근거 = 유효바깥손님근거(g.바깥손님근거);
  return g;
}
/**
 * 바깥 손님 근거(검수 r3 신규 P1-C): 판정 전에 허용 칸 + 안전URL로 먼저 정제하고, 정제 뒤에도 식별 근거
 * (url이 남았거나 출처유형 · 조직해시 · 날짜가 모두 있음)가 남은 항목만 돌려준다. 안전URL이 거절한 주소 하나뿐이면 빈 배열이다([{}] 승격 차단).
 */
function 유효바깥손님근거(목록) {
  return 적재.바깥손님근거정제(Array.isArray(목록) ? 목록 : []).filter((e) => (e.url != null && URL식.test(e.url)) || (e.출처유형 && e.조직해시 && e.날짜));
}

/** 관문 판정만(쓰지 않는다). 통과면 { 통과: true, 경로, 덧붙일 }, 아니면 { 통과: false, 까닭: [...] }. */
function 전이판정(v, o, 으로, 근거 = {}, 오늘 = 오늘KST()) {
  const 까닭 = [];
  const 부터 = o.상태;
  const b = o.bottleneck_id ? v.병목.get(o.bottleneck_id) : null;
  const s = o.signal_id ? v.신호.get(o.signal_id) : null;
  const 수요 = b?.등급?.수요 ?? 0;
  const 실험중 = [...v.기회.values()].filter((x) => x.상태 === '저비용 비교 실험' && x.opportunity_id !== o.opportunity_id).length;
  // 검수 Astra r4 P1-4: 구버전 원장에 남은 무효 반박(반증조건 「----」 · 실증 없음 등)은 완료 반박으로 세지 않는다(지금 반박검증 기준으로 다시 본다).
  const 유효반박 = o.반박.filter(저장반박유효).length;
  if (부터 === 으로) return { 통과: false, 까닭: [`이미 ${으로}이다`] };
  if (!적재.기회상태.includes(으로)) return { 통과: false, 까닭: [`모르는 상태: ${으로}`] };

  if (으로 === '기각') {
    if (!기각사유.includes(글(근거.사유))) 까닭.push(`기각 사유는 ${기각사유.join(' / ')} 가운데 하나다(경쟁 제품 해지는 신호 꼬리표이지 기각 사유가 아니다)`);
    const e = 재개조건검사(근거.reopen_trigger);
    if (e) 까닭.push(e);
    return 까닭.length ? { 통과: false, 까닭 } : { 통과: true, 경로: '기각', 덧붙일: { 사유: 글(근거.사유), reopen_trigger: { metric: 글(근거.reopen_trigger.metric), operator: 근거.reopen_trigger.operator, threshold: 근거.reopen_trigger.threshold, unit: 글(근거.reopen_trigger.unit) } } };
  }
  if (으로 === '저비용 비교 실험') {
    if (부터 === '제품 기획') {
      if (!o.재심필요) 까닭.push('제품 기획 → 저비용 비교 실험은 의무 재심 표시가 있을 때만 간다');
    } else if (부터 !== '관찰') 까닭.push(`${부터} → 저비용 비교 실험은 관문 밖이다`);
    if (실험중 >= 동시실험상한) 까닭.push(`동시 저비용 비교 실험 상한 ${동시실험상한}건이 찼다`);
    if (부터 === '관찰') {
      const 급행 = 수요 >= 2 && s?.기술돌파 === '재현 통과';
      if (급행) return 까닭.length ? { 통과: false, 까닭 } : { 통과: true, 경로: '0일 급행(반박 병행)', 덧붙일: { 반박병행: true } };
      const 병목열림 = b && b.상태 === '열림';
      const 생존 = s && (s.점검.D10?.결과 === '생존 후보' || s.최종 === '살아남은 것');
      let 빈틈 = false;
      const g = 근거.경쟁실패빈틈;
      if (g && 글(g.빈틈)) {
        const 경쟁 = v.신호.get(g.signal_id);
        빈틈 = !!(경쟁 && (경쟁.점검.D10?.결과 === '서랍행' || 경쟁.최종 === '서랍행') && (경쟁.bottleneck_ids || []).includes(o.bottleneck_id));
        if (!빈틈) 까닭.push('경쟁실패빈틈은 같은 병목에 매인 신호가 서랍행으로 판정된 것이어야 한다');
      }
      if (!병목열림) 까닭.push('열린 병목 줄에 매여 있지 않다');
      if (수요 < 1) 까닭.push(`병목 수요 근거 ${수요}(1 이상 필요)`);
      if (!생존 && !빈틈) 까닭.push('D10 공개 프록시 2개 이상 생존(또는 경쟁 신호 실패로 드러난 구체 빈틈)이 없다');
      if (!유효반박) 까닭.push('승격 직전 실증 반박이 없다(불성립 또는 못 찾음이 있어야 한다)');
      if (o.미해소성립) 까닭.push(`반박 「성립」 미해소 ${o.미해소성립}건`);
    }
    return 까닭.length ? { 통과: false, 까닭 } : { 통과: true, 경로: 부터 === '제품 기획' ? '의무 재심' : '10일 승격' };
  }
  if (으로 === '제품 기획') {
    if (부터 !== '저비용 비교 실험') return { 통과: false, 까닭: [`제품 기획은 저비용 비교 실험을 거쳐야만 간다(0일 원천 직행 차단). 지금: ${부터}`] };
    if (!o.실험시작일 || o.실험시작일 >= 오늘) 까닭.push('실험을 시작한 당일에는 승격하지 않는다(실험 결과가 쌓인 뒤)');
    // 기회 ID 종단 바인딩: 근거에 기회가 실려 있으면(SHIFT벤치마크.js 전이내보내기) 대상 기회와 정확히 같아야 한다(기회 A 근거로 기회 B 승격 차단).
    if (근거.기회 !== undefined && 근거.기회 !== null && (typeof 근거.기회 !== 'string' || 글(근거.기회) !== o.opportunity_id)) {
      까닭.push(`전이 근거의 기회 ID(${typeof 근거.기회 === 'string' ? 글(근거.기회) : typeof 근거.기회})가 대상 기회(${o.opportunity_id})와 다르다`);
    }
    const x = 실험수치(근거);
    const 시작 = x.시작과업수;
    if (!수인가(시작) || 시작 < 1) 까닭.push('실험.시작과업수(시작한 과업 전체 분모)가 없다');
    else {
      const 승 = 수인가(x.승) ? x.승 : 0; const 무 = 수인가(x.무) ? x.무 : 0;
      if (승 + 무 > 시작) 까닭.push('승 + 무가 시작한 과업 수보다 많다');
      const 승률 = (승 + 0.5 * 무) / 시작;
      if (승률 < 0.5) 까닭.push(`블라인드 쌍대 승률 ${(승률 * 100).toFixed(1)}%(50% 이상 필요, 분모 = 시작한 과업 ${시작})`);
    }
    if (!수인가(x.사람수정분_실험) || !수인가(x.사람수정분_대안) || x.사람수정분_대안 <= 0) 까닭.push('사람 수정 시간(실험 · 대안, 재생성 · 실패 · 수습 포함 분)이 없다');
    else if (x.사람수정분_실험 / x.사람수정분_대안 > 0.5) 까닭.push(`사람 수정 시간 비율 ${(x.사람수정분_실험 / x.사람수정분_대안 * 100).toFixed(1)}%(50% 이하 필요)`);
    if (!유효반박) 까닭.push('반박 완료 기록이 없다(기획 승격 전 반박 완료 필수)');
    if (o.미해소성립) 까닭.push(`반박 「성립」 미해소 ${o.미해소성립}건`);
    const 잣대 = 근거.본질잣대 || {};
    const 빠짐 = 본질잣대.filter((k) => 잣대[k] !== true);
    if (빠짐.length) 까닭.push(`본질 기각 잣대 미통과: ${빠짐.join(', ')}`);
    const 부서 = 부서정의.부서정규화(글(근거.엔터첫손님부서));
    if (!부서 || !부서정의.줄기목록.enter.includes(부서)) 까닭.push('엔터 첫 손님 부서(ARTIST · CONTENTS · ACADEMY · LIFE · MARKETING)가 지정되지 않았다');
    // 정제 뒤의 유효 항목으로 센다(검수 r3 신규 P1-C): 안전URL이 거절한 주소만 있으면 0건이다.
    const 바깥 = 유효바깥손님근거(근거.바깥손님근거);
    if (!바깥.length) 까닭.push('동종 바깥 손님 근거가 1건 이상 있어야 한다(정제 뒤 url이나 출처유형 · 조직 · 날짜가 남은 것)');
    return 까닭.length ? { 통과: false, 까닭 } : { 통과: true, 경로: '실험 통과', 덧붙일: { 엔터첫손님부서: 부서, 수요: 수요 } };
  }
  // → 관찰
  if (부터 === '기각') {
    if (!o.재개후보.length) return { 통과: false, 까닭: ['기각 → 관찰은 reopen_trigger 자동 대조가 낸 재개 후보가 있을 때만 간다'] };
    return { 통과: true, 경로: '재개' };
  }
  if (부터 === '저비용 비교 실험') return { 통과: true, 경로: '실험 중단(관찰 복귀)' };
  return { 통과: false, 까닭: [`${부터} → 관찰은 관문 밖이다`] };
}

function 전이({ 상태폴더 = 기본상태폴더(), 기회: id, 상태: 으로, 근거 = {}, 오늘 = 오늘KST() }) {
  // 관문 판정(동시 실험 2건 상한 포함)과 전이 기록이 한 BEGIN IMMEDIATE 안이라, 두 실행이 함께 셋째 실험을 열지 못한다.
  return 원장트랜잭션(상태폴더, (tx) => {
    const v = 뷰짓기(상태폴더, tx.원장());
    const o = 기회찾기(v, id);
    // 실험 별칭은 어느 전이에서든 모두 검사한다(오염 값은 판정 전에 종료 2). 저장은 정규 구조 · 유효 바깥 손님 근거만.
    const 남길근거 = 저장근거(근거 || {});
    const r = 전이판정(v, o, 으로, 근거 || {}, 오늘);
    if (!r.통과) throw new 원장오류('GATE_REFUSED', `거절(${o.상태} → ${으로}): ${r.까닭.join(' / ')}`, 3);
    const 지금 = new Date().toISOString();
    // 검수 r2 P1-1: 근거는 설계된 칸만(중첩 실험결과 · 바깥손님근거 · reopen_trigger까지) 남긴다. 첨부설명 · 원문 · 이메일 같은 임의 칸은 버린다.
    const ev = { ev: 'transition', opportunity_id: id, 부터: o.상태, 으로, 경로: r.경로, 근거: 적재.전이근거정제(남길근거), 날짜: 오늘, at: 지금, ...(r.덧붙일 || {}) };
    if (근거?.유료결제 && typeof 근거.유료결제 === 'object') ev.결제요청 = 적재.전이근거정제({ 유료결제: 근거.유료결제 }).유료결제 ?? null;
    tx.덧붙이기('opportunities', [ev]);
    let 다리 = null;
    if (으로 === '제품 기획') {
      const v2 = 뷰짓기(상태폴더, tx.원장());
      다리 = 정제값(판다리(v2, id, 오늘));
      const 경로 = path.join(상태폴더, '판다리', `${id}.json`);
      json쓰기(경로, 다리);
      tx.덧붙이기('opportunities', [{ ev: 'bridge', opportunity_id: id, 경로: path.relative(상태폴더, 경로), 날짜: 오늘, at: 지금 }]);
    }
    return { 부터: o.상태, 으로, 경로: r.경로, 판다리: 다리 };
  });
}

/**
 * 판 다리: 제품 기획으로 실험 관문을 통과한 기회 가설만 오리진판.js 「새로」 입력 초안으로 바꾼다.
 * 이 도구는 오리진판.js를 부르지 않는다. 0일 원천(관찰 · 실험 · 기각 상태)은 BLOCK_D0_DIRECT로 막는다.
 */
function 판다리(v, id, 오늘 = 오늘KST()) {
  const o = 기회찾기(v, id);
  const 통과줄 = o.이력.find((h) => h.으로 === '제품 기획' && h.부터 === '저비용 비교 실험');
  if (o.상태 !== '제품 기획' || !통과줄) throw new 원장오류('BLOCK_D0_DIRECT', `판 다리는 저비용 비교 실험을 통과해 제품 기획인 가설만 연다(지금: ${o.상태}). 0일 원천의 오리진판.js 직행은 막는다`, 3);
  const b = o.bottleneck_id ? v.병목.get(o.bottleneck_id) : null;
  const s = o.signal_id ? v.신호.get(o.signal_id) : null;
  const 근 = o.기획근거 || {};
  const x = 근.실험 || 근.실험결과 || {};
  const 승률 = 수인가(x.시작과업수) ? ((x.승 || 0) + 0.5 * (x.무 || 0)) / x.시작과업수 : null;
  const slug = `shift-${id.replace(/^op_/, '').slice(0, 10)}`;
  const 제목 = o.제목 || o.우리해법;
  return {
    기회: id, 만든날: 오늘, 유호님결정: o.유호님결정 || '대기',
    // --기회ID를 붙여 오리진판.js가 이 기회가 실험을 통과해 제품 기획인지 원장에서 다시 확인하게 한다(0일 신호 직행 차단).
    명령: ['node', 'tools/오리진판.js', '새로', 'SHIFT', slug, '--제목', 제목, '--크기', '중간', '--상태', '설계중', '--누가', 'SHIFT만기추적 판 다리', '--기회ID', id],
    장초안: {
      '한 문장': `${b ? `${b.누가}가 ${b.과업}에서 ${b.막힌곳 === '손' ? '복잡한 조작에' : '다시 설명하는 데'} 막힌 자리를` : ''} ${o.우리해법}로 푼다.`.trim(),
      근거: [
        `병목 ${o.bottleneck_id ?? '(없음)'}: 수요 근거 ${b?.등급?.수요 ?? 0}, 독립 조직 ${b?.증거요약?.독립조직수 ?? 0}곳, 플랫폼 ${b?.증거요약?.플랫폼수 ?? 0}곳`,
        `신호 ${o.signal_id ?? '(없음)'}: 기술 돌파 ${s?.기술돌파 ?? '없음'}, 흡수 위험 ${s?.흡수위험?.등급 ?? '미평가'}, 꼬리표 ${s?.꼬리표 ?? '없음'}`,
        `비교 실험: 쌍대 승률 ${승률 == null ? '측정 불가' : `${(승률 * 100).toFixed(1)}%`}(시작 과업 ${x.시작과업수 ?? '?'}건 분모), 사람 수정 시간 ${x.사람수정분_실험 ?? '?'}분 / 대안 ${x.사람수정분_대안 ?? '?'}분`,
        `반박: ${o.반박.map((r) => `${r.유형} ${r.판정}${r.해소 ? '(해소)' : ''}`).join(', ') || '없음'}`,
      ],
      // 판 다리 참고 주소도 안전URL로 한 번 더 거른다(검수 Astra r2 P1 #12).
      '참고할 최고 사례': (s?.url && 안전URL(s.url)) ? [안전URL(s.url)] : [],
      '만들 것': [o.우리해법],
      '하지 않을 것': ['장기 하드웨어(동결 범주)', '유료 결제 · 대외 발송은 유호님 확인 전 하지 않는다'],
      '완료 조건': [`엔터 첫 손님 부서 ${근.엔터첫손님부서 ?? '(미지정)'} 30일 재사용 실측`, '블라인드 쌍대 승률 50% 이상 + 사람 수정 시간 절반 이하 유지'],
      '재는 값': ['쌍대 승률', '사람 수정 시간', '수정 0회 달성률', '30일 재사용'],
    },
    주의: '초안이다. 유호님 결정 뒤 기획 역할이 다듬어 오리진판.js 새로로 올린다. 이 도구는 오리진판.js를 직접 부르지 않는다.',
  };
}

/* ── 베이지안 고속 RSI ─────────────────────────────────────── */

const RSI최소표본 = 8;
const RSI상한 = 0.10;
const 소규모몫 = 0.15;
const RSI박자 = 3;

/**
 * RSI 가중치 · 커서 읽기. 정본은 shift_state.sqlite의 rsi_state(검수 r3 P2-3)이고, 트랜잭션 안이면 그 tx로 읽는다.
 * rsi_state가 아직 없으면(옛 원장) rsi_weights.json 투영을 읽는다.
 */
function 가중치읽기(폴더, { tx = null } = {}) {
  let w = null;
  if (tx && typeof tx.상태읽기 === 'function') w = tx.상태읽기(적재.RSI상태키);
  else w = 적재.상태값읽기(폴더, 적재.RSI상태키);
  if (!w) w = json읽기(path.join(폴더, 뷰파일.rsi), null);
  w = w || {};
  return {
    출처: w.출처 && typeof w.출처 === 'object' ? w.출처 : {},
    범주: w.범주 && typeof w.범주 === 'object' ? w.범주 : { frozen_drop: { 가중치: 0, 잠금: true, 메모: '동결 범주 가중치는 RSI가 바꾸지 않는다' } },
    반박AI: w.반박AI && typeof w.반박AI === 'object' ? w.반박AI : {},
    마지막실행: w.마지막실행 || { D10판정수: 0, 날짜: null },
  };
}

/**
 * 미리 계산(쓰지 않는다). 점검때 = 마지막 실행 뒤 D10 판정이 3건 이상 쌓였는가.
 * 검수 P1-14 · P2-3:
 *   목표 가중치는 절대 기준 1.0 × (사후 평균 / 0.5)이다(이전 가중치에 곱하지 않아 회마다 복리로 불어나지 않는다). 이전 가중치에서는 회당 ±10%만 움직인다.
 *   표본 8건 미만 출처의 저장 가중치는 절대 바꾸지 않는다.
 *   소규모 출처 15% 탐색 몫은 저장 가중치를 건드리지 않고 따로 탐색할당비율(추출 · 표본 단계의 몫)로 낸다.
 *   마지막에 불변식(표본 < 8이면 가중치 = 이전, 표본 >= 8이면 이전의 ±10% 안)을 다시 걸어 보장한다.
 */
function rsi계산(폴더 = 기본상태폴더(), 원장 = undefined, { tx = null } = {}) {
  const v = 뷰짓기(폴더, 원장);
  const 옛 = 가중치읽기(폴더, { tx });
  // 표본 커서: rsi_weights.json과 SQLite 원장의 rsi_run 사건 가운데 큰 쪽(json이 늦거나 지워져도 같은 표본에 다시 걸지 않는다).
  const 원장커서 = Math.max(0, ...(v.원장.rsi || []).filter((e) => e?.ev === 'rsi_run' && 수인가(e.D10판정수)).map((e) => e.D10판정수));
  if (원장커서 > (옛.마지막실행.D10판정수 || 0)) 옛.마지막실행 = { ...옛.마지막실행, D10판정수: 원장커서 };
  const 표본 = new Map();
  const 넣기 = (출처, 소규모, 예측, 실제) => {
    if (!표본.has(출처)) 표본.set(출처, { 소규모: false, 목록: [] });
    const t = 표본.get(출처);
    t.소규모 = t.소규모 || 소규모;
    if (예측 != null && 실제 != null) t.목록.push({ 예측, 실제 });
  };
  let D10판정수 = 0;
  for (const s of v.신호.values()) {
    if (s.점검.D10) D10판정수 += 1;
    // 접근 장애(관측 불가 · 기준 미달)는 실제 실패와 갈라 표본에서 뺀다.
    const 결과 = s.최종 && s.최종 !== '관측 불가' ? s.최종 : s.점검.D10?.결과;
    const 실제생존 = 결과 === '살아남은 것' || 결과 === '생존 후보' ? 1 : 결과 === '서랍행' ? 0 : null;
    넣기(s.출처, !!s.소규모출처, s.pred_d10_survive, 실제생존);
    const 기 = [...v.기회.values()].filter((o) => o.signal_id === s.signal_id);
    for (const o of 기) {
      const 실제통과 = o.상태 === '제품 기획' ? 1 : (o.상태 === '기각' && ['비교 실험 실패', '수정 수고 미개선', '기존 대안으로 충분'].includes(o.기각사유)) ? 0 : null;
      넣기(s.출처, !!s.소규모출처, s.pred_experiment_pass, 실제통과);
    }
  }
  const 새출처 = {};
  const 변경 = [];
  const 범위 = (이전) => [이전 * (1 - RSI상한), 이전 * (1 + RSI상한)];
  for (const [출처, t] of 표본) {
    const 이전 = 수인가(옛.출처[출처]?.가중치) ? 옛.출처[출처].가중치 : 1;
    const n = t.목록.length;
    const 적중 = t.목록.filter((x) => (x.예측 >= 0.5 ? 1 : 0) === x.실제).length;
    const 브라이어 = n ? t.목록.reduce((a, x) => a + (x.예측 - x.실제) ** 2, 0) / n : null;
    const 사후 = (2 + 적중) / (4 + n); // Beta(2, 2) 사전분포의 사후 평균
    let 다음 = 이전; let 메모 = null; let 목표 = null;
    if (n < RSI최소표본) 메모 = `표본 ${n}건(최소 ${RSI최소표본}건 전에는 바꾸지 않는다)`;
    else {
      목표 = 1.0 * (사후 / 0.5); // 절대 기준(이전 가중치에 곱하지 않는다)
      const [아래, 위] = 범위(이전);
      다음 = Math.min(위, Math.max(아래, 목표));
      메모 = `사후 평균 ${사후.toFixed(3)} → 목표 ${목표.toFixed(3)}(절대 기준), 회당 ±${RSI상한 * 100}% 상한`;
    }
    새출처[출처] = { 가중치: 다음, 이전, 소규모: t.소규모 || !!옛.출처[출처]?.소규모, 표본: n, 적중, 사후평균: 사후, 목표, 브라이어, 메모 };
  }
  for (const [출처, w] of Object.entries(옛.출처)) if (!새출처[출처]) 새출처[출처] = { ...w, 가중치: 수인가(w.가중치) ? w.가중치 : 1, 이전: 수인가(w.가중치) ? w.가중치 : 1, 표본: 0, 메모: '이번 표본 없음' };
  // 불변식: 표본 < 8은 그대로, 표본 >= 8은 이전의 ±10% 안.
  for (const w of Object.values(새출처)) {
    if (!((w.표본 ?? 0) >= RSI최소표본)) w.가중치 = w.이전;
    else { const [아래, 위] = 범위(w.이전); w.가중치 = Math.min(위, Math.max(아래, w.가중치)); }
  }
  // 소규모 출처 최소 15% 탐색 몫: 저장 가중치와 따로, 추출 · 표본 단계의 할당 비율로만 낸다.
  const 전체 = Object.values(새출처).reduce((a, w) => a + Math.max(0, w.가중치), 0);
  const 소 = Object.entries(새출처).filter(([, w]) => w.소규모);
  const 소합 = 소.reduce((a, [, w]) => a + Math.max(0, w.가중치), 0);
  let 보호 = null;
  for (const w of Object.values(새출처)) w.탐색할당비율 = 전체 > 0 ? Math.max(0, w.가중치) / 전체 : 0;
  if (소.length && 전체 > 0 && 소합 / 전체 < 소규모몫) {
    const 큰합 = 전체 - 소합;
    for (const [, w] of Object.entries(새출처)) {
      if (w.소규모) w.탐색할당비율 = 소합 > 0 ? 소규모몫 * (Math.max(0, w.가중치) / 소합) : 소규모몫 / 소.length;
      else w.탐색할당비율 = 큰합 > 0 ? (1 - 소규모몫) * (Math.max(0, w.가중치) / 큰합) : 0;
    }
    보호 = { 전: 소합 / 전체, 후: 소규모몫, 방식: '탐색할당비율(저장 가중치는 그대로)' };
  }
  for (const [출처, w] of Object.entries(새출처)) if (Math.abs(w.가중치 - (w.이전 ?? 1)) > 1e-12) 변경.push({ 출처, 이전: w.이전 ?? 1, 다음: w.가중치 });
  // 반박 AI 채점: 성립 = 실패 예측. 실험 통과(제품 기획)면 틀림, 기각이면 맞음. 열쇠는 작성자 지문(authorHash)이다.
  const 반박AI = {};
  for (const o of v.기회.values()) {
    const 실제실패 = o.상태 === '기각' ? 1 : o.상태 === '제품 기획' ? 0 : null;
    for (const r of o.반박) {
      if (실제실패 == null || r.판정 === '못 찾음') continue;
      const a = (반박AI[r.authorHash || '미상'] ||= { 표본: 0, 적중: 0 });
      a.표본 += 1; if ((r.판정 === '성립' ? 1 : 0) === 실제실패) a.적중 += 1;
    }
  }
  for (const a of Object.values(반박AI)) a.사후평균 = (2 + a.적중) / (4 + a.표본);
  return {
    출처: 새출처, 범주: 옛.범주, 반박AI, 변경, 보호, D10판정수,
    점검때: D10판정수 - (옛.마지막실행.D10판정수 || 0) >= RSI박자, 마지막실행: 옛.마지막실행,
  };
}

/**
 * RSI 적용(검수 r3 P2-3 · r4 P2-3): 가중치와 처리 커서를 같은 BEGIN IMMEDIATE 안에서 rsi_state에 적고(rsi_run 사건도 함께), rsi_weights.json은
 * COMMIT이 된 뒤 원장트랜잭션의 투영()만 BEGIN IMMEDIATE · 단조 버전 아래 다시 짓는다(두 번째 쓰기 없음). 커밋이 실패하면 DB D10 판정과 함께 커서도 되돌려져 JSON만 앞서 나가지 않는다.
 */
function rsi적용(폴더, 미리, tx) {
  const 옛 = 가중치읽기(폴더, { tx });
  const 날짜 = 오늘KST();
  const 저장 = { 출처: 미리.출처, 범주: 옛.범주, 반박AI: 미리.반박AI, 마지막실행: { D10판정수: 미리.D10판정수, 날짜, at: new Date().toISOString() } };
  tx.덧붙이기('rsi', [{ ev: 'rsi_run', 날짜, at: 저장.마지막실행.at, 변경: 미리.변경, 보호: 미리.보호, D10판정수: 미리.D10판정수 }]);
  if (typeof tx.상태쓰기 === 'function') tx.상태쓰기(적재.RSI상태키, 저장);
  // rsi_weights.json은 여기서 따로 쓰지 않는다(검수 r4 P2-3): 커밋 뒤 SHIFT적재분류.js 투영() 한 곳만 SQLite rsi_state에서 단조 버전으로 투영한다.
  return { ...미리, 적용: true };
}

function rsi({ 상태폴더 = 기본상태폴더(), 실행 = false } = {}) {
  if (!실행) return { ...rsi계산(상태폴더), 적용: false };
  return 원장트랜잭션(상태폴더, (tx) => rsi적용(상태폴더, rsi계산(상태폴더, tx.원장(), { tx }), tx));
}

/* ── 하루 3건 브리핑 ───────────────────────────────────────── */

const 브리핑상한 = 3;

function 브리핑({ 상태폴더 = 기본상태폴더(), 오늘 = 오늘KST() } = {}) {
  const v = 뷰짓기(상태폴더);
  const 등급글 = (o) => ({ 수요: o.등급.수요, 기술돌파: o.등급.기술돌파, 흡수위험: o.등급.흡수위험 });
  const 반박글 = (o) => (o.반박.length ? o.반박.map((r) => `${r.유형} ${r.판정}${r.해소 ? '(해소)' : ''}`).join(', ') : '아직 없음');
  const 병목글 = (id) => { const b = id ? v.병목.get(id) : null; return b ? `${b.누가} · ${b.막힌곳} · ${b.과업}` : '(연결 병목 없음)'; };
  const 항목 = [];
  const 기회항목 = (o, 우선, 다음, 구분, 까닭) => 항목.push({
    우선, 구분, 까닭, 기회가설: o.opportunity_id, 제목: o.제목 || o.우리해법, 병목줄: 병목글(o.bottleneck_id), 등급: 등급글(o), 반박결과: 반박글(o), 다음행동: 다음,
  });
  for (const o of v.기회.values()) {
    if (o.상태 === '제품 기획' && o.유호님결정 === '대기') 기회항목(o, 0, '제품 기획 승격 결정(판 다리 초안 확인)', '유호님 결정 필요', '실험 관문 통과');
    if (o.결제요청 && o.상태 !== '기각') 기회항목(o, 0, `유료 결제 결정: ${글(o.결제요청.대상)} ${글(o.결제요청.금액)}`, '유호님 결정 필요', '유료 결제 요청');
    if (o.상태 === '저비용 비교 실험' && o.실험시작일 === 오늘) 기회항목(o, 2, o.급행 ? '반박 병행하며 비교 실험(기획 승격 전 반박 완료)' : '비교 실험 시작', '보고(실험 자율)', o.급행 ? '0일 급행 실험 발화' : '실험 발화');
    if (o.재심필요) 기회항목(o, 1, '연결 신호 D30 서랍행: 기획 유지 조건 재심', '보고(실험 자율)', '의무 재심');
    for (const r of o.재개후보.filter((x) => x.날짜 === 오늘)) 기회항목(o, 3, `재개 후보: ${r.값.metric} ${r.값.value}${r.값.unit}`, '보고(실험 자율)', 'reopen_trigger 충족');
    for (const t of o.ttl만료.filter((x) => x.날짜 === 오늘)) 기회항목(o, 4, '실험 TTL 지남: 결과 정리 후 승격 · 관찰 복귀 · 기각', '보고(실험 자율)', 'TTL 만료');
    if (o.급행대기 && o.생성일 === 오늘) 기회항목(o, 4, '동시 실험 2건 상한으로 대기', '보고(실험 자율)', '0일 급행 대기');
  }
  for (const s of v.신호.values()) {
    for (const 회차 of ['D10', 'D30']) {
      const c = s.점검[회차];
      if (!c || c.날짜 !== 오늘 || !['생존 후보', '살아남은 것', '서랍행'].includes(c.결과)) continue;
      항목.push({ 우선: 5, 구분: '보고(실험 자율)', 까닭: `${회차} ${c.결과}`, 신호: s.signal_id, 제목: s.제목, 병목줄: (s.bottleneck_ids || []).map(병목글).join(' / ') || '(연결 병목 없음)', 등급: { 수요: s.연결수요, 기술돌파: s.기술돌파, 흡수위험: s.흡수위험?.등급 ?? '미평가' }, 반박결과: '해당 없음', 다음행동: c.결과 === '서랍행' ? '병목은 열림 유지, 교훈 기록' : '승격 직전 실증 반박 발동' });
    }
  }
  // 긴급 예외 1건: 당일 숏폼 정책 변경 또는 메이저 모델 출시. 나머지 경보는 일반 항목으로 겨룬다.
  const 긴급후보 = [
    ...v.정책.filter((a) => a.날짜 === 오늘).map((a) => ({ 우선: 1, 구분: '보고(실험 자율)', 까닭: '당일 숏폼 정책 변경', 신호: a.signal_id, 제목: a.제목, 병목줄: '(정책 경보)', 등급: null, 반박결과: '해당 없음', 다음행동: `${a.담당.join(', ')} 당일 점검: ${a.과제}` })),
    ...[...v.신호.values()].filter((s) => s.메이저 && s.등록일 === 오늘).map((s) => ({ 우선: 1, 구분: '보고(실험 자율)', 까닭: '메이저 모델 출시', 신호: s.signal_id, 제목: s.제목, 병목줄: (s.bottleneck_ids || []).map(병목글).join(' / ') || '(연결 병목 없음)', 등급: { 수요: s.연결수요, 기술돌파: s.기술돌파, 흡수위험: s.흡수위험?.등급 ?? '미평가' }, 반박결과: '해당 없음', 다음행동: '고정 벤치마크 하네스 48시간 내 재현 검증' })),
  ];
  const 긴급 = 긴급후보.length ? { ...긴급후보[0], 긴급: true } : null;
  항목.push(...긴급후보.slice(1));
  항목.sort((a, b) => a.우선 - b.우선);
  const 고름 = 항목.slice(0, 브리핑상한);
  const 전부 = [...(긴급 ? [긴급] : []), ...고름];
  return {
    오늘, 상한: 브리핑상한, 긴급예외: 긴급 ? 1 : 0, 건수: 전부.length, 남김: 항목.length - 고름.length,
    보고: 전부.filter((x) => x.구분 === '보고(실험 자율)'), 유호님결정필요: 전부.filter((x) => x.구분 === '유호님 결정 필요'), 항목: 전부,
  };
}

function 브리핑글(r) {
  const 줄 = [`SHIFT 브리핑 ${r.오늘} (${r.건수}건${r.긴급예외 ? ', 긴급 1건 포함' : ''})`];
  if (!r.건수) { 줄.push('오늘 올릴 것이 없습니다.'); return 줄.join('\n'); }
  const 한건 = (x, i) => {
    const 등 = x.등급 ? `수요 ${x.등급.수요}, 기술 돌파 ${x.등급.기술돌파}, 흡수 위험 ${x.등급.흡수위험}` : '등급 해당 없음';
    return `${i + 1}. ${x.긴급 ? '[긴급] ' : ''}${x.제목} (${x.까닭})\n   병목: ${x.병목줄} / ${등} / 반박: ${x.반박결과}\n   다음 행동: ${x.다음행동}`;
  };
  if (r.유호님결정필요.length) { 줄.push('', '유호님 결정 필요'); r.유호님결정필요.forEach((x, i) => 줄.push(한건(x, i))); }
  if (r.보고.length) { 줄.push('', '보고(실험은 오리진 자율)'); r.보고.forEach((x, i) => 줄.push(한건(x, i))); }
  if (r.남김) 줄.push('', `그 밖의 ${r.남김}건은 원장(opportunities_view.json · signals_view.json)에 있습니다.`);
  return 줄.join('\n');
}

/* ── 명령 줄 ───────────────────────────────────────────────── */

/**
 * --상태폴더가 없을 때의 원장 자리 — SHIFT적재분류.js의 단일 정본 기본상태폴더(env)를 그대로 쓴다(검수 r3 P1-B):
 * SYNK_SHIFT_STATE_DIR → 원장이 있는 첫 자리(이 작업본 → 공용 작업본) → 공용 작업본 자리(시험 격리면 이 작업본).
 */
function 기본SHIFT상태폴더(env = process.env, 옵션 = {}) { return 적재.기본상태폴더(env, 옵션); }

const 사용법 = `쓰는 법:
  node tools/SHIFT만기추적.js 점검 [--상태폴더 <dir>] [--오늘 YYYY-MM-DD] [--관측 <jsonl>] [--공개조회] [--관측없음확정] [--실행] [--json]
  node tools/SHIFT만기추적.js 반박 --기회 <id> --입력 <json> [--상태폴더 <dir>] [--오늘 YYYY-MM-DD] [--json]
  node tools/SHIFT만기추적.js 전이 --기회 <id> --상태 <관찰|저비용 비교 실험|제품 기획|기각> [--근거 <json>] [--상태폴더 <dir>] [--오늘 YYYY-MM-DD] [--json]
  node tools/SHIFT만기추적.js 브리핑 [--상태폴더 <dir>] [--오늘 YYYY-MM-DD] [--json]
  node tools/SHIFT만기추적.js 결정 --기회 <id> --결정 <승인|대기|보류|기각> [--상태폴더 <dir>] [--오늘 YYYY-MM-DD] [--json]
  node tools/SHIFT만기추적.js rsi [--상태폴더 <dir>] [--실행] [--json]`;

function json입력(v, 이름) {
  if (v == null) return {};
  const s = fs.existsSync(v) ? fs.readFileSync(v, 'utf8') : v;
  try { return JSON.parse(s); } catch { throw new 원장오류('USAGE', `${이름}은 JSON 파일 경로나 JSON 글이어야 한다`); }
}

async function 주(argv) {
  const 명령 = argv[0];
  const 공통값 = ['--상태폴더', '--오늘'];
  const 폴더 = (o) => 적재.기본상태폴더(process.env, { 상태폴더: o.상태폴더 });
  const 날 = (o) => {
    if (o.오늘 && !날짜만(o.오늘)) throw new 원장오류('USAGE', `--오늘 꼴이 틀렸다: ${o.오늘}`);
    미래날짜검사(o.오늘, { 허용: !!o.시뮬레이션허용, 이름: '--오늘' }); // 미래 날짜로 실험 당일 승격 금지 · TTL 우회 차단
    return o.오늘 || 오늘KST();
  };
  const 내기 = (o, 값, 글함수) => console.log(o.json ? JSON.stringify(값, null, 2) : 글함수(값));
  if (명령 === '점검') {
    const o = 깃발풀기(argv.slice(1), [...공통값, '--관측'], ['--실행', '--json', '--공개조회', '--시뮬레이션허용', '--관측없음확정']);
    const r = await 점검({ 상태폴더: 폴더(o), 오늘: 날(o), 실행: !!o.실행, 관측: o.관측 || null, fetch: o.공개조회 ? globalThis.fetch : null, 관측없음확정: !!o.관측없음확정 });
    내기(o, r, (x) => [
      `${x.실행 ? '' : '[보기만] '}만기 점검 ${x.오늘}: 처리 ${x.처리.length}건 · 관측대기 ${x.관측대기.length}건 · 재개 후보 ${x.재개후보.length} · 실험 TTL 만료 ${x.TTL만료.length} · 의무 재심 ${x.재심.length}${x.rsi ? ' · RSI 실행' : ''}`,
      ...x.처리.map((p) => `  ${p.회차} ${p.signal_id} ${p.결과}${p.늦음일 > 0 ? `(만기 ${p.늦음일}일 지남)` : ''}: ${p.까닭}`),
    ].join('\n'));
    return 0;
  }
  if (명령 === '반박') {
    const o = 깃발풀기(argv.slice(1), [...공통값, '--기회', '--입력'], ['--json', '--시뮬레이션허용']);
    if (!o.기회 || !o.입력) throw new 원장오류('USAGE', `--기회와 --입력이 필요하다\n${사용법}`);
    const r = 반박({ 상태폴더: 폴더(o), 기회: o.기회, 입력: json입력(o.입력, '--입력'), 오늘: 날(o) });
    내기(o, r, (x) => (x.해소 ? `반박 해소: ${x.해소}` : `반박 기록${x.중복 ? '(이미 있음)' : ''}: ${x.반박.rebuttal_id} ${x.반박.유형} ${x.반박.판정}${x.반박.기각권고 ? ' → 더 싼 대안이 충분하면 기각 권고' : ''}`));
    return 0;
  }
  if (명령 === '전이') {
    const o = 깃발풀기(argv.slice(1), [...공통값, '--기회', '--상태', '--근거'], ['--json', '--시뮬레이션허용']);
    if (!o.기회 || !o.상태) throw new 원장오류('USAGE', `--기회와 --상태가 필요하다\n${사용법}`);
    const r = 전이({ 상태폴더: 폴더(o), 기회: o.기회, 상태: o.상태, 근거: json입력(o.근거, '--근거'), 오늘: 날(o) });
    내기(o, r, (x) => `전이: ${x.부터} → ${x.으로} (${x.경로})${x.판다리 ? `\n판 다리 초안: ${x.판다리.명령.join(' ')} (유호님 결정 ${x.판다리.유호님결정})` : ''}`);
    return 0;
  }
  if (명령 === '결정') {
    const o = 깃발풀기(argv.slice(1), [...공통값, '--기회', '--결정'], ['--json', '--시뮬레이션허용']);
    if (!o.기회 || !o.결정) throw new 원장오류('USAGE', `--기회와 --결정이 필요하다\n${사용법}`);
    const r = 유호님결정({ 상태폴더: 폴더(o), 기회: o.기회, 결정: o.결정, 오늘: 날(o) });
    내기(o, r, (x) => `유호님 결정: ${x.기회} ${x.앞결정 || '미정'} → ${x.결정} (지금 ${x.상태})`);
    return 0;
  }
  if (명령 === '브리핑') {
    const o = 깃발풀기(argv.slice(1), 공통값, ['--json', '--시뮬레이션허용']);
    투영맞추기(폴더(o));
    내기(o, 브리핑({ 상태폴더: 폴더(o), 오늘: 날(o) }), 브리핑글);
    return 0;
  }
  if (명령 === 'rsi') {
    const o = 깃발풀기(argv.slice(1), ['--상태폴더'], ['--실행', '--json']);
    const r = rsi({ 상태폴더: 폴더(o), 실행: !!o.실행 });
    내기(o, r, (x) => [
      `${x.적용 ? '' : '[보기만] '}SHIFT 고속 RSI: D10 판정 ${x.D10판정수}건 · 출처 ${Object.keys(x.출처).length}곳 · 바뀜 ${x.변경.length}${x.보호 ? ' · 소규모 15% 보호 발동' : ''}`,
      ...Object.entries(x.출처).map(([k, w]) => `  ${k}${w.소규모 ? '(소규모)' : ''}: ${(w.이전 ?? 1).toFixed(3)} → ${w.가중치.toFixed(3)} · 표본 ${w.표본 ?? 0} · ${w.메모 || ''}`),
    ].join('\n'));
    return 0;
  }
  throw new 원장오류('USAGE', `${명령 ? `모르는 명령: ${명령}\n` : ''}${사용법}`);
}

if (require.main === module) {
  주(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => {
    console.error(e instanceof 원장오류 ? e.message : (e.stack || e));
    process.exitCode = e instanceof 원장오류 ? e.종료 : 1;
  });
}

module.exports = {
  관측합치기, 저장반박유효,
  시계열비율, 판정하기, 점검, 반박검증, 반박, 전이판정, 전이, 판다리, rsi계산, rsi적용, rsi, 브리핑, 브리핑글, 재개조건맞나,
  반박유형, 반박판정, 기각사유, 본질잣대, RSI최소표본, RSI상한, 소규모몫, 브리핑상한, 주, 실험수치, 해소근거검증, 기본SHIFT상태폴더,
  실험정규화, 저장근거, 유효바깥손님근거, 실질내용, 가중치읽기, 유효관측인가, 유효목록항목, 유호님결정, 유호님결정값, 관측읽기, 회차관측고르기,
};
