#!/usr/bin/env node
'use strict';
/**
 * SHIFT 0일 적재 · 동결 차단 · 삼원화 라우팅 · 원장 관리(2026-12-07 Wave 2B).
 * 정본: docs/오리진/SHIFT_수집판정_설계.md (0 · 1 · 2-1 · 3 · 4-2절), docs/오리진/본질.md 「## SHIFT」, tools/lib/부서정의.cjs.
 *
 * 쓰는 법:
 *   node tools/SHIFT적재분류.js 적재 --입력 <jsonl> [--상태폴더 <dir>] [--날짜 YYYY-MM-DD] [--마른] [--공개조회] [--json]
 *   node tools/SHIFT적재분류.js 상태 [--상태폴더 <dir>] [--json]
 *
 * 원장 자리(설계 4-2절): docs/오리진/수집함/shift_state/ 아래에만 쓴다(기존 수집함/*.jsonl 스캔과 섞이지 않게).
 *   signals.jsonl        + signals_view.json        신호(signal_id). 동결 신호는 status: 'frozen_drop' 원본 흔적만 남는다.
 *   bottlenecks.jsonl    + bottlenecks_view.json    병목 줄(bottleneck_id). 증거 목록에서 2축 등급을 언제든 다시 계산한다.
 *   opportunities.jsonl  + opportunities_view.json  기회 가설(opportunity_id). 4상태 기계의 유일한 대상.
 *   policy_alerts.jsonl  + policy_alerts_view.json  당일 숏폼 정책 경보(10일 대기 없이 당일 점검 과제).
 *   observation_queue_view.json                     거품 검증 관찰 대기열(상한 30건, 밀려난 건도 원천 ID · 제외 이유).
 *   rsi.jsonl            + rsi_weights.json         베이지안 고속 RSI(SHIFT만기추적.js가 쓴다).
 *   과업사전.json(있으면)                              통제 어휘 「과업」 승인 목록 덮기. 새 낱말은 vocab_proposal로 제안만 남긴다.
 * 2026-12-07 검수 반영: 정본은 shift_state.sqlite(node:sqlite, WAL, busy_timeout 5000, BEGIN IMMEDIATE)의 events 표다.
 *   만기 판정은 checks 표의 UNIQUE(signal_id, stage), 의무 재심은 reviews 표의 UNIQUE(opportunity_id, signal_id, stage)로 한 번만 적는다.
 *   .jsonl과 _view.json은 커밋 뒤 SQLite에서 통째로 다시 짓는 투영(tmp → rename)이라, 중간에 끊겨도 다음 실행이 SQLite에서 다시 맞춘다.
 *   옛 .jsonl만 있는 폴더는 첫 쓰기 때 정제해 SQLite로 들인다. 원장 · 뷰 · --json에는 허용 칸만 정제해 남긴다(작성자 원문 대신 authorHash,
 *   원문 본문 · 원본 객체 · 메모 · 메일 · 토큰 없음, 주소는 인증 쿼리를 뗀 안전URL). 이 폴더의 런타임 파일은 .gitignore로 저장소에 오르지 않는다.
 *
 * 입력 줄(한 줄 JSON). 「종류」로 가른다(기본 신호). tools/수집/오리진원천수집.js의 줄({ 제목, 출처(주소), 날짜, 대상, 칭찬, 불만, 지표, 시험 })과
 * 영문 키 줄({ title, url, discovered_at, first_published_at, … })도 입력정규화()가 같은 꼴로 받는다.
 *   신호: { 종류:'신호', 제목, 본문, url, 제작사, first_published_at, discovered_at, 유형:'신제품'|'기술 돌파'|'숏폼 정책'|'메이저 모델 출시'|'사건',
 *           플랫폼, 출처, 원천id, 소규모출처, 작성자역할, 기술돌파, 재현근거, 흡수위험:{등급,근거유형,출처}, 지표종류:'시계열'|'스냅샷',
 *           패키지:{registry:'npm'|'pypi', name}, 프록시:{…D0 값}, 병목:{누가,막힌곳,과업}|bottleneck_id, 사용사건:[…], 우리해법,
 *           pred_d10_survive, pred_experiment_pass, 돌파수치:[{metric,value,unit}] }
 *   병목: { 종류:'병목', 누가, 막힌곳, 과업, 사건:{ 사건id, 조직, 작성자, 플랫폼, 출처구분:'외부'|'엔터', 부서, 확인, 로그인벽, 작성자역할, url, 날짜, 내용 } }
 *   기회: { 종류:'기회', 병목:{…}|bottleneck_id, signal_id, 우리해법, 제목 }   (솔리오 · 숏폼 · 모티프 3축 자체 등록 등)
 *
 * 바깥 네트워크: 기본은 열지 않는다. --공개조회일 때만 npm/PyPI 공개 내려받기 시계열을 부르고, 실패 · 오프라인은 「측정 불가」로 박제한다.
 * 시험: node --test tests/SHIFT_고속수집판정.test.js
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const 부서정의 = require('./lib/부서정의.cjs');
const { 안전URL, 비밀꼴 } = require('./lib/오리진스냅샷.cjs');

const 뿌리 = path.resolve(__dirname, '..');
const 상태상대 = ['docs', '오리진', '수집함', 'shift_state'];
/** 이 작업본의 SHIFT 원장 자리(고정 글). 기본 자리를 정할 때는 아래 기본상태폴더()를 쓴다. */
const 작업본상태폴더 = path.join(뿌리, ...상태상대);
const 원장있는곳 = (d) => ['shift_state.sqlite', 'opportunities.jsonl'].some((f) => fs.existsSync(path.join(d, f)));
/**
 * SHIFT 원장 자리의 단일 정본(검수 r3 P1-B). SHIFT적재분류.js · SHIFT만기추적.js · 오리진판.js · 오리진매일동기화.js가 모두 이 함수를 쓴다.
 *   1. 상태폴더(--상태폴더 · 명시 옵션)  2. env.SYNK_SHIFT_STATE_DIR  3. 명시 작업본 인자(<작업본>/docs/오리진/수집함/shift_state, 그대로 존중)
 *   4. 원장(shift_state.sqlite · opportunities.jsonl)이 있는 첫 자리: 먼저볼곳(오리진판의 판 폴더 옆 등) → 이 작업본(현재작업본 · SYNK_ORIGIN_WORKTREE_ROOT) → 공용 작업본
 *   5. 어디에도 없으면 먼저볼곳[0] → <공용 작업본>/docs/오리진/수집함/shift_state(새 워크트리가 빈 원장을 따로 만들어 공용 원장과 갈라지지 않게).
 *      단 시험 격리(node --test 안에서 공용 작업본을 따로 주지 않았을 때)는 실제 공용 작업본을 건드리지 않고 이 작업본 자리다.
 * 공용 작업본 = 옵션.공용작업본 > env.SYNK_ORIGIN_SHARED_ROOT > tools/lib/공용작업본.js.
 */
function 기본상태폴더(env = process.env, { 상태폴더 = null, 작업본 = null, 현재작업본 = null, 공용작업본: 공용옵션 = null, 먼저볼곳 = [] } = {}) {
  if (상태폴더) return path.resolve(상태폴더);
  if (env.SYNK_SHIFT_STATE_DIR) return path.resolve(env.SYNK_SHIFT_STATE_DIR);
  if (작업본) return path.resolve(작업본, ...상태상대);
  const 이곳 = path.resolve(현재작업본 || env.SYNK_ORIGIN_WORKTREE_ROOT || 뿌리, ...상태상대);
  let 공용뿌리 = 공용옵션 || env.SYNK_ORIGIN_SHARED_ROOT || null;
  const 공용명시 = Boolean(공용뿌리);
  if (!공용뿌리) { try { 공용뿌리 = require('./lib/공용작업본.js').공용작업본(뿌리); } catch { 공용뿌리 = null; } }
  const 공용 = 공용뿌리 ? path.resolve(공용뿌리, ...상태상대) : null;
  const 후보 = [...먼저볼곳.filter(Boolean).map((d) => path.resolve(d)), 이곳, ...(공용 ? [공용] : [])];
  const 있음 = 후보.find(원장있는곳);
  if (있음) return 있음;
  if (먼저볼곳.filter(Boolean).length) return path.resolve(먼저볼곳.filter(Boolean)[0]);
  if (!공용 || (env.NODE_TEST_CONTEXT && !공용명시)) return 이곳;
  return 공용;
}

const 파일 = Object.freeze({
  signals: 'signals.jsonl', bottlenecks: 'bottlenecks.jsonl', opportunities: 'opportunities.jsonl',
  policy: 'policy_alerts.jsonl', rsi: 'rsi.jsonl',
});
const 뷰파일 = Object.freeze({
  signals: 'signals_view.json', bottlenecks: 'bottlenecks_view.json', opportunities: 'opportunities_view.json',
  policy: 'policy_alerts_view.json', queue: 'observation_queue_view.json', rsi: 'rsi_weights.json',
});

/* ── 고정 Enum · 통제 어휘 ─────────────────────────────────── */

const 누가목록 = Object.freeze(['1인 사장님', '회사', 'AI 초보자', '어르신', '전 세대 개인', '엔터 부서']);
// 본질 「## SHIFT」: 사람과 AI 사이 당장 풀어야 할 병목은 손(복잡한 조작 · 세팅)과 맥락(매번 다시 설명).
const 막힌곳목록 = Object.freeze(['손', '맥락']);
const 기본과업사전 = Object.freeze([
  '숏폼 제작', '자막 편집', '영상 게시', '마스코트 영상', '업무 자동화 세팅', '고객 응대', '마케팅 콘텐츠', '회의 정리',
  '문서 작성', '일정 관리', '자료 정리', 'AI 재설명', '개인화 기억', '음성 대화', 'AI 사용법 학습', '여러 AI 전환',
]);
const 신호유형 = Object.freeze(['신제품', '기술 돌파', '숏폼 정책', '메이저 모델 출시', '사건']);
const 기술돌파값 = Object.freeze(['없음', '주장', '재현 통과']);
const 흡수위험값 = Object.freeze(['낮음', '중간', '높음']);
const 흡수근거유형 = Object.freeze(['공개 로드맵', '시험판', 'API 변경', '과거 사례']);
const 기회상태 = Object.freeze(['관찰', '저비용 비교 실험', '제품 기획', '기각']);
const 이해관계자역할 = Object.freeze(['제작자', '제작사', '투자자', '협찬', '제휴', '자기 말']);
const 관찰상한 = 30;
const 동시실험상한 = 2;
const 실험TTL일 = 10;
const 지연발견기준일 = 3;
const DB이름 = 'shift_state.sqlite';
const DB기다림ms = 5000;

const 숏폼플랫폼식 = /유튜브\s*쇼츠|youtube\s*shorts|\bshorts\b|쇼츠|인스타(?:그램)?\s*릴스|instagram\s*reels|\breels\b|릴스|틱톡|tiktok/i;
const 정책주제식 = /AI\s*슬롭|\bslop\b|노출|도달|추천|수익화|monetiz|라벨|표시\s*의무|AI\s*생성\s*(?:콘텐츠|표시)|정책|policy|가이드라인|guideline/i;
const 협찬식 = /#\s*(?:광고|협찬|ad|sponsored)(?![A-Za-z0-9_])|유료\s*광고\s*포함|제휴\s*링크|affiliate\s*link|sponsored\s*by/i;

/* ── 작은 도구 ─────────────────────────────────────────────── */

class 원장오류 extends Error {
  constructor(code, message, 종료 = 2) { super(message); this.code = code; this.종료 = 종료; }
}

const 해시 = (s, n = 12) => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, n);
const 날짜식 = /^\d{4}-\d{2}-\d{2}$/;
function 오늘KST() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }
/**
 * CLI의 날짜 깃발(--오늘 · --날짜)이 실제 오늘(KST)보다 뒤면 거절한다(종료 2). 미래 날짜로 실험 당일 승격 금지와 TTL을 우회하지 못하게.
 * 시험(NODE_ENV=test)과 일부러 미리 보는 --시뮬레이션허용만 예외다. 함수로 부르는 API는 막지 않는다(시험 · 재생이 쓴다).
 */
function 미래날짜검사(날, { 허용 = false, 이름 = '--오늘' } = {}) {
  if (!날 || 허용 || process.env.NODE_ENV === 'test') return;
  const 오늘 = 오늘KST();
  if (날 > 오늘) throw new 원장오류('FUTURE_DATE', `${이름} ${날}은 실제 오늘(KST ${오늘})보다 뒤라 받지 않는다. 미래 날짜로 실험 당일 승격 금지 · TTL을 우회하지 못한다(시험은 NODE_ENV=test, 일부러 미리 보려면 --시뮬레이션허용)`, 2);
}
function 날짜만(v) {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  if (날짜식.test(s.slice(0, 10)) && !Number.isNaN(Date.parse(`${s.slice(0, 10)}T00:00:00Z`))) return s.slice(0, 10);
  return null;
}
function 날더하기(날, n) {
  const t = Date.parse(`${날}T00:00:00Z`) + n * 86400e3;
  return new Date(t).toISOString().slice(0, 10);
}
function 날차(앞, 뒤) { return Math.round((Date.parse(`${뒤}T00:00:00Z`) - Date.parse(`${앞}T00:00:00Z`)) / 86400e3); }
const 글 = (v) => (v == null ? '' : String(v).normalize('NFKC').trim());
const 수인가 = (v) => typeof v === 'number' && Number.isFinite(v);
const 확률 = (v) => (수인가(v) && v >= 0 && v <= 1 ? v : null);

/**
 * 묶음 · 비교용 정규 주소. 안전URL이 거절한 주소(사용자 정보 · 인증 쿼리 등)는 원래 주소로 폴백하지 않고 null이다(검수 r2 P1-2):
 * 거절된 원문 주소가 묶음키 · url_norm에 남지 않게 하고, 묶음키는 제목으로 대신 짓는다.
 */
function 정규URL(u) {
  const s = 글(u);
  if (!s) return null;
  const 안전 = 안전URL(s);
  if (!안전) return null;
  try {
    const x = new URL(안전); // 인증 · 비밀 쿼리와 # 뒤는 묶음키에도 남기지 않는다
    const host = x.hostname.toLowerCase().replace(/^www\.|^m\./, '');
    const 뺄 = /^(utm_.*|ref|ref_src|fbclid|gclid|igshid|si|mc_cid|mc_eid|source|share)$/i;
    const q = [...x.searchParams.entries()].filter(([k]) => !뺄.test(k)).sort(([a], [b]) => a.localeCompare(b));
    const p = x.pathname.replace(/\/+$/, '') || '';
    return `${host}${p}${q.length ? `?${new URLSearchParams(q).toString()}` : ''}`;
  } catch { return null; }
}
const 제작사정규 = (v) => 글(v).toLowerCase().replace(/\s+/g, '');
/**
 * 묶음키 단 하나(검수 r5 P1-1): 적재()와 이관정제()가 같이 쓴다.
 * url이 없거나 거절되면 url_norm으로, 둘 다 없으면 신호에 저장되는 200자 정제 제목으로 짓는다. 제작사도 저장되는 120자 정제값 기준.
 */
function 묶음키({ url, url_norm, 제작사, first_published_at, 제목 }) {
  const 앞정규 = 글(url_norm);
  const u = 정규URL(url) || (앞정규 ? 정규URL(/^https?:\/\//i.test(앞정규) ? 앞정규 : `https://${앞정규}`) : null);
  const 정제목 = 글정제(제목, 200).toLowerCase().replace(/\s+/g, ' ');
  const 정제작사 = 제작사정규(글정제(제작사, 120));
  return 글정제(`${u || `제목:${정제목}`}|${정제작사}|${날짜만(first_published_at) || ''}`);
}

function 줄읽기(경로) {
  if (!fs.existsSync(경로)) return [];
  return 줄풀기(fs.readFileSync(경로, 'utf8'));
}
/** JSONL 글(또는 Buffer) → 줄 객체들. 한 번 읽은 같은 버퍼로 해시와 파싱을 함께 하려고 따로 둔다(검수 r4 P2-4). */
function 줄풀기(글) {
  const 결과 = [];
  // UTF-8 BOM(\uFEFF)으로 시작하는 옛 JSONL(메모장 저장 등)의 첫 행을 잃지 않게 전체 앞 · 각 줄 앞의 BOM을 떼고 푼다(검수 Astra P0-2).
  for (const 날줄 of (Buffer.isBuffer(글) ? 글.toString('utf8') : String(글 ?? '')).replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const 줄 = 날줄.replace(/^\uFEFF/, '');
    if (!줄.trim()) continue;
    try { 결과.push(JSON.parse(줄)); } catch { /* 깨진 줄은 건너뛴다(덧붙이기 도중 끊긴 마지막 줄) */ }
  }
  return 결과;
}
function 줄덧붙이기(경로, 줄들) {
  if (!줄들.length) return;
  fs.mkdirSync(path.dirname(경로), { recursive: true });
  fs.appendFileSync(경로, 줄들.map((x) => JSON.stringify(x)).join('\n') + '\n');
}
function json쓰기(경로, 값) {
  fs.mkdirSync(path.dirname(경로), { recursive: true });
  const 임시 = `${경로}.${process.pid}.tmp`;
  fs.writeFileSync(임시, JSON.stringify(값, null, 2) + '\n');
  fs.renameSync(임시, 경로);
}
function json읽기(경로, 기본) {
  try { return JSON.parse(fs.readFileSync(경로, 'utf8')); } catch { return 기본; }
}

/* ── 정제(원장 · 뷰 · --json에 남기는 허용 칸) ───────────────── */

const 메일식 = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const 비밀대입식 = /\b(?:bearer\s+[A-Za-z0-9._~+/=-]{8,}|(?:api[_-]?key|access[_-]?token|token|secret|password|passwd|pwd)\s*[:=]\s*\S+)/gi;
const 인용식 = /「[^」]*」|『[^』]*』|“[^”]*”|‘[^’]*’|"[^"]*"/g;
/** 글 한 칸: 메일 · 토큰 · 비밀값을 가리고 빈칸을 줄여 n자로 자른다. */
function 글정제(v, n = 2000) {
  if (v == null) return '';
  return String(v).normalize('NFKC').replace(new RegExp(비밀꼴.source, 'g'), '[가림]').replace(비밀대입식, '[가림]').replace(메일식, '[메일]')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
}
/** 짧은 정제 요약: 글정제에 더해 인용(「…」 “…” "…")을 빼고 n자(기본 120) 안으로. */
function 요약정제(v, n = 120) {
  return 글정제(String(v ?? '').normalize('NFKC').replace(인용식, ' '), 4000).replace(/\s+/g, ' ').trim().slice(0, n);
}
/** 작성자 원문 대신 남기는 지문(SHA-256 앞 16자). */
const 작성자해시 = (v) => { const s = 글(v); return s ? crypto.createHash('sha256').update(s).digest('hex').slice(0, 16) : null; };
// 원장에 남기지 않는 칸: 원문 본문 · 원본 객체 · 사람 메모 · 연락처 · 비밀.
const 금지칸 = new Set(['내용', '본문', '원본', '원문', 'note', 'notes', '메모', 'quote', '인용', 'raw', 'body', 'email', '이메일', '메일', 'phone', '전화',
  'password', '비밀번호', 'token', 'secret', 'cookie', 'authorization']);
/**
 * 값 하나를 깊이 정제한다: 금지칸은 버리고, 작성자 · author는 authorHash로 바꾸고, decision에서는 note를 빼고,
 * http(s) 글은 안전URL로(안 되면 null), 다른 글은 글정제로 바꾼다. 여러 번 해도 같은 값이 나온다.
 */
function 정제값(v, 깊이 = 0) {
  if (깊이 > 12) return null;
  if (Array.isArray(v)) return v.slice(0, 500).map((x) => 정제값(x, 깊이 + 1));
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) {
      if (금지칸.has(k) || 금지칸.has(k.toLowerCase())) continue;
      if (k === '작성자' || k === 'author') { const h = 작성자해시(x); if (h && o.authorHash == null) o.authorHash = h; continue; }
      if (k === 'authorHash') { if (/^[0-9a-f]{16}$/.test(String(x))) o.authorHash = String(x); continue; }
      // 중첩 화이트리스트(검수 r2 P1-1): 바깥 손님 근거와 기획 근거는 어디에 실려도 설계된 칸만 남긴다.
      if (k === '바깥손님근거' && Array.isArray(x)) { o[k] = 정제값(바깥손님근거정제(x), 깊이 + 1); continue; }
      if (k === '기획근거' && x && typeof x === 'object' && !Array.isArray(x)) { o[k] = 정제값(전이근거정제(x), 깊이 + 1); continue; }
      if (k === '재현근거') { o[k] = 정제값(재현근거정제(x), 깊이 + 1); continue; }
      o[k] = 정제값(x, 깊이 + 1);
    }
    return o;
  }
  if (typeof v === 'string') return /^\s*https?:\/\//i.test(v) ? 안전URL(v.trim()) : 글정제(v);
  return v;
}
/** 동결(frozen_drop) 사건의 꼴: { id, signal_id, 제목, url, 동결사유, 동결일, 상태 }(+ 사건 구분 칸). 원본은 남기지 않는다. */
function 동결기록(줄, { 원천id, 판정, 날짜 }) {
  const n = 줄 && typeof 줄 === 'object' ? 입력정규화(줄) : {};
  const 키 = 묶음키({ url: n.url, 제작사: n.제작사, first_published_at: 날짜만(n.first_published_at) || '', 제목: n.제목 });
  return {
    ev: 'frozen_drop', status: 'frozen_drop', 범주: 판정.범주 || 'long_term_hardware',
    id: 글정제(원천id, 120) || null, signal_id: `sg_${해시(글정제(키))}`, 제목: 요약정제(n.제목, 120) || null, url: 안전URL(글(n.url)) || null,
    동결사유: 글정제(판정.근거 || 판정.동결사유 || '', 120) || null, 동결일: 날짜만(날짜) || null, 상태: '동결 보관',
  };
}
/* ── 허용 칸 화이트리스트(검수 r2 P1-1): 금지칸 블랙리스트만 믿지 않고 사건 종류마다 설계된 칸만 남긴다(중첩까지) ── */

const 고르기 = (o, 키들) => {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const r = {};
  for (const k of 키들) if (o[k] !== undefined) r[k] = o[k];
  return r;
};
const 빈칸빼기 = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ''));
const 수만 = (v) => (수인가(v) ? v : null);
const 조직해시 = (v) => { const s = 글(v); return s ? `org_${crypto.createHash('sha256').update(s).digest('hex').slice(0, 16)}` : null; };
/** 바깥 손님 근거 하나 → { 조직해시, 출처유형, url(안전URL), 날짜, 확인상태 }. 첨부설명 · 원문 · 이메일 같은 임의 칸은 버린다. */
/** 실제 글(typeof string, 빈칸만 아님)일 때만 그 글, 아니면 null. 객체 {}를 String({})로 해시 · 글로 만들지 않는다(검수 r4 P1-C). */
const 참글 = (v) => (typeof v === 'string' && v.trim() ? v : null);
function 바깥손님근거정제(목록) {
  if (!Array.isArray(목록)) return [];
  return 목록.slice(0, 50).filter((e) => e && typeof e === 'object' && !Array.isArray(e)).map((e) => {
    const 해시앞 = 참글(e.조직해시);
    const 주소 = 참글(e.url) ?? (e.url == null ? 참글(e.출처) : null);
    return 빈칸빼기({
      조직해시: 해시앞 && /^org_[0-9a-f]{16}$/.test(해시앞) ? 해시앞 : (참글(e.조직) ? 조직해시(e.조직) : null),
      출처유형: 참글(e.출처유형) ? 글정제(e.출처유형, 30) || null : null,
      url: 주소 ? 안전URL(글(주소)) || null : null,
      날짜: 참글(e.날짜) ? 날짜만(e.날짜) : null,
      확인상태: 참글(e.확인상태) ? 글정제(e.확인상태, 20) || null : null,
    });
  }).filter((e) => Object.keys(e).length);
}
const 실험칸 = Object.freeze(['시작과업수', '승', '무', '패', '실험수정시간', '대안수정시간', '사람수정분_실험', '사람수정분_대안', '수정0회율']);
/** 실험 결과 → { 시작과업수, 승, 무, 패, 실험수정시간, 대안수정시간(+ 옛 이름 사람수정분_*), 수정0회율, 기준대안, 실험ID }. */
function 실험결과정제(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const o = {};
  for (const k of 실험칸) if (수인가(x[k])) o[k] = x[k];
  const 기준 = 글정제(x.기준대안, 60); if (기준) o.기준대안 = 기준;
  const id = 글정제(x.실험ID, 60); if (id) o.실험ID = id;
  return o;
}
function 재개조건정제(t) {
  if (!t || typeof t !== 'object') return null;
  return 빈칸빼기({ metric: 글정제(t.metric, 60) || null, operator: ['<', '<=', '>', '>=', '=='].includes(t.operator) ? t.operator : null, threshold: 수만(t.threshold), unit: 글정제(t.unit, 20) || null });
}
const 참거짓표 = (x, n = 10) => (x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).slice(0, n).filter(([, v]) => typeof v === 'boolean').map(([k, v]) => [글정제(k, 40), v])) : null);
/**
 * 전이 근거 → 설계된 칸만: { 수요등급, 기술등급, 실험결과(=실험), 기각잣대통과(=본질잣대), 엔터첫손님(부서), 바깥손님근거, reopen_trigger,
 *   사유(기각 사유 Enum 글), 사유요약(정제 160자), 판정일, 반박해소수, 경쟁실패빈틈 { signal_id, 빈틈 }, 유료결제 { 대상, 금액 } }
 *   (+ 0일 급행 자동 전이의 수요 · 기술돌파 · 반박병행 · TTL일). 미허용 임의 칸은 모두 버린다. 여러 번 해도 같은 값.
 */
function 전이근거정제(근거) {
  if (!근거 || typeof 근거 !== 'object' || Array.isArray(근거)) return {};
  const g = 근거;
  const o = {
    수요등급: 수만(g.수요등급), 기술등급: 글정제(g.기술등급, 20) || null,
    실험: 실험결과정제(g.실험), 실험결과: 실험결과정제(g.실험결과),
    기각잣대통과: 참거짓표(g.기각잣대통과) ?? (typeof g.기각잣대통과 === 'boolean' ? g.기각잣대통과 : null), 본질잣대: 참거짓표(g.본질잣대),
    엔터첫손님: 글정제(g.엔터첫손님, 30) || null, 엔터첫손님부서: 글정제(g.엔터첫손님부서, 30) || null,
    바깥손님근거: Array.isArray(g.바깥손님근거) ? 바깥손님근거정제(g.바깥손님근거) : null,
    reopen_trigger: 재개조건정제(g.reopen_trigger),
    사유: 글정제(g.사유, 40) || null, 사유요약: 요약정제(g.사유요약, 160) || null, 판정일: 날짜만(g.판정일), 반박해소수: Number.isInteger(g.반박해소수) && g.반박해소수 >= 0 ? g.반박해소수 : null,
    경쟁실패빈틈: g.경쟁실패빈틈 && typeof g.경쟁실패빈틈 === 'object' ? 빈칸빼기({ signal_id: 글정제(g.경쟁실패빈틈.signal_id, 40) || null, 빈틈: 요약정제(g.경쟁실패빈틈.빈틈, 160) || null }) : null,
    유료결제: 결제요청정제(g.유료결제),
    수요: 수만(g.수요), 기술돌파: 기술돌파값.includes(g.기술돌파) ? g.기술돌파 : null, 반박병행: typeof g.반박병행 === 'boolean' ? g.반박병행 : null, TTL일: 수만(g.TTL일),
  };
  return 빈칸빼기(o);
}
function 결제요청정제(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const o = 빈칸빼기({ 대상: 글정제(x.대상, 80) || null, 금액: 수인가(x.금액) ? x.금액 : (글정제(x.금액, 30) || null) });
  return Object.keys(o).length ? o : null;
}
const 신호칸 = Object.freeze(['묶음키', '제목', 'url', 'url_norm', '제작사', 'first_published_at', '최초공개일미상', 'discovered_at', '유형', '플랫폼', '출처', '원천id',
  '소규모출처', 'stakeholder', '기술돌파', '재현근거', '기술돌파메모', '흡수위험', '관측창', 'pred_d10_survive', 'pred_experiment_pass', 'd0_baseline', '패키지', '경로',
  '기획차단', 'bottleneck_ids', '돌파수치', '메이저']);
const 증거칸 = Object.freeze(['조직', 'authorHash', '플랫폼', '출처구분', '부서', '확인', '로그인벽', 'stakeholder', 'url', '날짜', '종류']);
const 반박칸 = Object.freeze(['rebuttal_id', '유형', '주장', '실증', '반증조건', '판정', '찾아본범위', 'authorHash', '기각권고']);
const 실증칸 = Object.freeze(['유형', '근거종류', 'url', '날짜', '비교요약', '단위비용', '실험ID', '반증조건']);
const 해소근거칸 = Object.freeze(['url', '실험ID', '실측수치', '반증내용']);
/**
 * 반박 실증의 단위비용(검수 r4 P1-1): 원시 숫자 · 짧은 정제 글, 또는 허용 칸만 든 객체.
 *   글 칸: 통화 · 단위 · 기준 · 요약 · api  /  수 칸: 금액 · 단가 · 건당사용량 · 건당원가 · 가격 · 소요시간분(유한수만).
 * 임의 설명 · 중첩 객체 · 미허용 키는 모두 버린다. 남는 것이 없으면 null.
 */
const 단위비용글칸 = Object.freeze({ 통화: 12, 단위: 20, 기준: 40, 요약: 120, api: 40 });
const 단위비용수칸 = Object.freeze(['금액', '단가', '건당사용량', '건당원가', '가격', '소요시간분']);
function 단위비용정제(x) {
  if (수인가(x)) return x;
  if (typeof x === 'string') return 요약정제(x, 60) || null;
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const o = {};
  for (const k of 단위비용수칸) if (수인가(x[k])) o[k] = x[k];
  if (typeof x.금액 === 'string' && o.금액 === undefined) { const g = 요약정제(x.금액, 30); if (g) o.금액 = g; }
  for (const [k, n] of Object.entries(단위비용글칸)) if (typeof x[k] === 'string') { const g = 요약정제(x[k], n); if (g) o[k] = g; }
  return Object.keys(o).length ? o : null;
}
/**
 * 만기 판정(check) 사건의 공개조회 하위 객체(검수 r4 P1-1): 허용 칸만.
 *   { 종류, 상태, 외부호출수, 측정가능, 기준값, 최근값, 유지비율, 조회일, 사유코드, 결과수 } (+ 판정 코드가 적는 주소(안전URL) · 까닭(짧은 요약)).
 * 중첩 객체 · 배열 · 미허용 키는 SQLite · JSONL · 뷰에 남지 않는다.
 */
function 만기공개조회정제(q) {
  if (!q || typeof q !== 'object' || Array.isArray(q)) return null;
  const 글칸 = { 종류: 30, 상태: 20, 사유코드: 40 };
  const o = {};
  for (const [k, n] of Object.entries(글칸)) if (typeof q[k] === 'string') { const g = 글정제(q[k], n); if (g) o[k] = g; }
  for (const k of ['외부호출수', '결과수']) if (Number.isInteger(q[k]) && q[k] >= 0) o[k] = q[k];
  for (const k of ['기준값', '최근값', '유지비율']) if (수인가(q[k])) o[k] = q[k];
  if (typeof q.측정가능 === 'boolean') o.측정가능 = q.측정가능;
  if (typeof q.조회일 === 'string' && 날짜만(q.조회일)) o.조회일 = 날짜만(q.조회일);
  if (typeof q.주소 === 'string') { const u = 안전URL(q.주소.trim()); if (u) o.주소 = u; }
  if (typeof q.까닭 === 'string') { const g = 요약정제(q.까닭, 160); if (g) o.까닭 = g; }
  return o;
}
const 공통칸 = ['ev', '날짜', 'at'];
/** 사건 종류(ev)마다 남기는 맨 위 칸. 신호 · 병목 · 기회 · 정책 · RSI 원장이 쓰는 꼴 그대로다. */
const 사건칸 = Object.freeze({
  frozen_drop: [...공통칸, 'status', '범주', 'id', 'signal_id', '제목', 'url', '동결사유', '동결일', '상태'],
  registered: [...공통칸, 'signal_id', '신호'],
  repost: [...공통칸, 'signal_id', '원천id', 'url', 'stakeholder'],
  check: [...공통칸, 'signal_id', '회차', 'key', 'due', '결과', '까닭', '점수', '우선순위점수', '통과종류수', '프록시', '부정', '보관', '공개조회'],
  opened: [...공통칸, 'bottleneck_id', '누가', '막힌곳', '과업'],
  evidence: [...공통칸, 'bottleneck_id', 'event_key', '원천id', 'signal_id', '증거', ...증거칸],
  lesson: [...공통칸, 'bottleneck_id', 'signal_id', '회차', '교훈'],
  link_signal: [...공통칸, 'bottleneck_id', 'signal_id'],
  status: [...공통칸, 'bottleneck_id', '상태', '원천id'],
  vocab_proposal: [...공통칸, '과업', '원천id'],
  created: [...공통칸, 'opportunity_id', 'bottleneck_id', 'signal_id', '우리해법', '제목', '기원', '급행', '반박병행', '급행대기'],
  transition: [...공통칸, 'opportunity_id', '부터', '으로', '경로', '근거', '사유', 'reopen_trigger', '반박병행', '엔터첫손님부서', '수요', '결제요청'],
  rebuttal: [...공통칸, 'opportunity_id', '반박'],
  rebuttal_invalid: [...공통칸, 'opportunity_id', '코드', '까닭', 'authorHash'],
  rebuttal_resolved: [...공통칸, 'opportunity_id', 'rebuttal_id', '근거'],
  reopen_candidate: [...공통칸, 'opportunity_id', 'signal_id', '값'],
  ttl_expired: [...공통칸, 'opportunity_id', '실험시작일'],
  review_required: [...공통칸, 'opportunity_id', 'signal_id', '회차', '까닭'],
  yuho_decision: [...공통칸, 'opportunity_id', '결정'],
  bridge: [...공통칸, 'opportunity_id', '경로'],
  rsi_run: [...공통칸, '변경', '보호', 'D10판정수'],
});
const 정책칸 = Object.freeze(['alert_id', 'signal_id', '날짜', 'at', '플랫폼', '주제', '제목', 'url', '공식확인', '담당', '과제', '후속']);
const 모르는사건칸 = Object.freeze([...공통칸, 'signal_id', 'bottleneck_id', 'opportunity_id', '원천id']);
/** 사건 하나의 허용 칸만 남긴다(중첩: 신호 · 증거 · 반박 · 실증 · 해소 근거 · 전이 근거 · 바깥 손님 근거 · 결제 요청 · reopen_trigger). */
function 허용칸만(ev) {
  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return ev;
  if (ev.ev == null && ev.alert_id != null) return 고르기(ev, 정책칸);
  const o = 고르기(ev, 사건칸[ev.ev] || 모르는사건칸);
  if (o.신호 !== undefined) o.신호 = 신호중첩정제(고르기(o.신호, 신호칸));
  if (o.증거 !== undefined) o.증거 = 고르기(o.증거, 증거칸);
  if (o.반박 !== undefined) {
    o.반박 = 고르기(o.반박, 반박칸);
    if (o.반박 && Array.isArray(o.반박.실증)) {
      o.반박.실증 = o.반박.실증.map((x) => 고르기(x, 실증칸)).filter(Boolean).map((x) => {
        if (x.단위비용 !== undefined) { const c = 단위비용정제(x.단위비용); if (c == null) delete x.단위비용; else x.단위비용 = c; }
        return x;
      });
    }
  }
  if (ev.ev === 'check' && o.공개조회 !== undefined) o.공개조회 = 만기공개조회정제(o.공개조회);
  if (ev.ev === 'rebuttal_resolved' && o.근거 !== undefined) o.근거 = 고르기(o.근거, 해소근거칸);
  if (ev.ev === 'transition') {
    if (o.근거 !== undefined) o.근거 = 전이근거정제(o.근거);
    if (o.reopen_trigger !== undefined) o.reopen_trigger = 재개조건정제(o.reopen_trigger);
    if (o.결제요청 !== undefined) o.결제요청 = 결제요청정제(o.결제요청);
  }
  return o;
}

/**
 * 원장에 쓰기 직전의 사건 하나 → 정제한 사건. 옛 원장의 원본 칸이 든 동결 사건은 동결기록 꼴로 다시 짓는다.
 * 구 JSONL 이관(옛원장들이기 · 옛원장읽기)도 이 길을 지나므로, 신호 · 병목 · 기회 사건마다 허용 칸만 SQLite · JSONL · 뷰로 넘어간다.
 */
function 사건정제(ev) {
  if (ev && ev.ev === 'frozen_drop' && (ev.원본 !== undefined || ev.동결일 === undefined)) {
    const 다시 = 동결기록(ev.원본 || {}, { 원천id: ev.id ?? ev.원천id, 판정: { 범주: ev.범주, 근거: ev.동결사유 ?? ev.근거 }, 날짜: ev.동결일 ?? ev.날짜 });
    return 정제값(허용칸만({ ...다시, 날짜: ev.날짜, at: ev.at }));
  }
  return 정제값(허용칸만(ev));
}

/* ── SQLite 정본 · 원자 트랜잭션 · 투영 ───────────────────────── */

function db있나(폴더) { return fs.existsSync(path.join(폴더, DB이름)); }

function db열기(폴더) {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(폴더, { recursive: true });
  const db = new DatabaseSync(path.join(폴더, DB이름), { timeout: DB기다림ms });
  db.exec(`PRAGMA busy_timeout = ${DB기다림ms};`);
  db.exec('PRAGMA journal_mode = WAL;');
  // WAL에서 NORMAL은 프로세스가 끊겨도 커밋된 트랜잭션을 잃지 않는다(전원이 나갈 때만 마지막 커밋이 빠질 수 있다). 매 커밋 fsync를 줄인다.
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec(`CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT, ledger TEXT NOT NULL, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS checks (signal_id TEXT NOT NULL, stage TEXT NOT NULL, UNIQUE(signal_id, stage));
    CREATE TABLE IF NOT EXISTS reviews (opportunity_id TEXT NOT NULL, signal_id TEXT NOT NULL, stage TEXT NOT NULL, UNIQUE(opportunity_id, signal_id, stage));
    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
    CREATE TABLE IF NOT EXISTS rsi_state (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_at TEXT);
    CREATE TABLE IF NOT EXISTS ingested_files (file_key TEXT PRIMARY KEY, sha256 TEXT, ingested_at TEXT);
    CREATE TABLE IF NOT EXISTS ingested_lines (file_key TEXT NOT NULL, line_hash TEXT NOT NULL, occ INTEGER NOT NULL, PRIMARY KEY (file_key, line_hash, occ));`);
  return db;
}

function DB원장읽기(db) {
  const 원장 = Object.fromEntries(Object.keys(파일).map((k) => [k, []]));
  for (const r of db.prepare('SELECT ledger, body FROM events ORDER BY seq').all()) {
    if (!원장[r.ledger]) continue;
    // 이미 이관된 구 SQLite 행도 읽을 때마다 이관정제(멱등: 허용 칸 · 안전URL 재검증 · 묶음키 재계산)를 지난다(검수 Astra r2 P1 #12):
    // 구버전 인코딩 이메일 주소가 투영 JSONL · 묶음키 · 판 다리 참고 주소로 새지 않게.
    try { const o = 이관정제(JSON.parse(r.body)); if (o) 원장[r.ledger].push(o); } catch { /* 깨진 행은 건너뛴다 */ }
  }
  return 원장;
}

const 잠김인가 = (e) => /database is locked|SQLITE_BUSY/i.test(String(e?.message || e));

/** 쓰기 도구(트랜잭션 안). 마른 · 보기만 실행에는 같은 꼴의 기억 도구를 준다. */
function 쓰기도구(db) {
  const 넣기 = db.prepare('INSERT INTO events (ledger, body) VALUES (?, ?)');
  return {
    원장: () => DB원장읽기(db),
    덧붙이기: (ledger, 줄들) => { if (!파일[ledger]) throw new Error(`모르는 원장: ${ledger}`); for (const x of 줄들 || []) 넣기.run(ledger, JSON.stringify(사건정제(x))); },
    판정선점: (signal_id, stage) => Number(db.prepare('INSERT OR IGNORE INTO checks (signal_id, stage) VALUES (?, ?)').run(String(signal_id), String(stage)).changes) > 0,
    재심선점: (opportunity_id, signal_id, stage) => Number(db.prepare('INSERT OR IGNORE INTO reviews (opportunity_id, signal_id, stage) VALUES (?, ?, ?)').run(String(opportunity_id), String(signal_id), String(stage)).changes) > 0,
    /** RSI 가중치 · 커서 같은 상태 값(검수 r3 P2-3): 같은 BEGIN IMMEDIATE 안에서 rsi_state에 적고 읽는다. JSON 투영은 COMMIT 뒤에만. */
    상태읽기: (k) => { const r = db.prepare('SELECT v FROM rsi_state WHERE k = ?').get(String(k)); try { return r ? JSON.parse(r.v) : null; } catch { return null; } },
    상태쓰기: (k, v) => {
      db.prepare('INSERT INTO rsi_state (k, v, updated_at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at').run(String(k), JSON.stringify(v), new Date().toISOString());
      // 단조 버전(검수 r4 P2-3): rsi_state를 고칠 때마다 1씩 올린다. 투영은 이 버전보다 낮은 값으로 rsi_weights.json을 되돌리지 않는다.
      if (String(k) === RSI상태키) db.prepare("INSERT INTO meta (k, v) VALUES ('rsi_version', '1') ON CONFLICT(k) DO UPDATE SET v = CAST(CAST(v AS INTEGER) + 1 AS TEXT)").run();
    },
    /** 같은 file_key를 앞서(어떤 sha256으로든) 적재한 적이 있나(읽기만, 검수 Astra r2 P1 #14). */
    파일기록있나: (file_key) => Boolean(db.prepare('SELECT 1 FROM ingested_files WHERE file_key = ?').get(String(file_key))),
    /** 그 file_key로 ingested_lines에 든 줄 수(읽기만, 검수 Astra r4 P1-8): 0이면 줄 단위 기록이 없던 구버전 적재다. */
    줄기록수: (file_key) => Number(db.prepare('SELECT COUNT(*) AS n FROM ingested_lines WHERE file_key = ?').get(String(file_key))?.n || 0),
    /** 적재 완료 파일 기록(검수 r3 P2-5): 같은 키 · 같은 sha256이면 false(이미 적재), 아니면 기록하고 true. 트랜잭션이 되돌려지면 기록도 함께 사라진다. */
    파일적재선점: (file_key, sha256) => {
      const 앞 = db.prepare('SELECT sha256 FROM ingested_files WHERE file_key = ?').get(String(file_key));
      if (앞 && 앞.sha256 === String(sha256)) return false;
      db.prepare('INSERT INTO ingested_files (file_key, sha256, ingested_at) VALUES (?, ?, ?) ON CONFLICT(file_key) DO UPDATE SET sha256 = excluded.sha256, ingested_at = excluded.ingested_at')
        .run(String(file_key), String(sha256), new Date().toISOString());
      return true;
    },
    /** 줄 단위 적재 기록(검수 Astra P1): 같은 파일의 같은 줄(원본 해시 · 파일 안 출현 순번)은 한 번만 든다. 새로 기록하면 true. */
    줄적재선점: (file_key, line_hash, occ) => Number(db.prepare('INSERT OR IGNORE INTO ingested_lines (file_key, line_hash, occ) VALUES (?, ?, ?)')
      .run(String(file_key), String(line_hash), Number(occ)).changes) > 0,
  };
}
/** 상태 값 이름: RSI 가중치 · 처리 커서(rsi_weights.json의 정본). */
const RSI상태키 = 'rsi_weights';
/** 원장 SQLite의 rsi_state 값 하나(읽기만). 원장이 없거나 표가 없으면 null. */
function 상태값읽기(폴더, k) {
  if (!db있나(폴더)) return null;
  const db = db열기(폴더);
  try { const r = db.prepare('SELECT v FROM rsi_state WHERE k = ?').get(String(k)); return r ? JSON.parse(r.v) : null; } catch { return null; } finally { db.close(); }
}
/** 적재 완료 파일 기록 보기(읽기만) → { sha256, ingested_at }이나 null. */
function 적재기록보기(폴더, file_key) {
  if (!db있나(폴더)) return null;
  const db = db열기(폴더);
  try { const r = db.prepare('SELECT sha256, ingested_at FROM ingested_files WHERE file_key = ?').get(String(file_key)); return r ? { sha256: r.sha256, ingested_at: r.ingested_at } : null; } finally { db.close(); }
}
/** 마른 실행용(읽기만): 그 줄이 이미 ingested_lines에 있나. */
function 줄적재있나(폴더, file_key, line_hash, occ) {
  if (!db있나(폴더)) return false;
  const db = db열기(폴더);
  try { return Boolean(db.prepare('SELECT 1 FROM ingested_lines WHERE file_key = ? AND line_hash = ? AND occ = ?').get(String(file_key), String(line_hash), Number(occ))); } catch { return false; } finally { db.close(); }
}
/** 마른 실행용(읽기만): 그 file_key로 ingested_lines에 든 줄 수(원장 · 표가 없으면 0). */
function 줄기록수보기(폴더, file_key) {
  if (!db있나(폴더)) return 0;
  const db = db열기(폴더);
  try { return Number(db.prepare('SELECT COUNT(*) AS n FROM ingested_lines WHERE file_key = ?').get(String(file_key))?.n || 0); } catch { return 0; } finally { db.close(); }
}
function 기억도구(폴더) {
  const 원장 = 원장읽기(폴더);
  const 판정 = new Set(); const 재심 = new Set(); const 줄 = new Set();
  return {
    원장: () => 원장,
    줄적재있나: (a, b, c) => 줄적재있나(폴더, a, b, c),
    파일기록있나: (a) => Boolean(적재기록보기(폴더, a)),
    줄기록수: (a) => 줄기록수보기(폴더, a),
    줄적재선점: (a, b, c) => { const k = `${a}#${b}#${c}`; if (줄.has(k) || 줄적재있나(폴더, a, b, c)) return false; 줄.add(k); return true; },
    덧붙이기: () => {},
    판정선점: (a, b) => { const k = `${a}#${b}`; if (판정.has(k)) return false; 판정.add(k); return true; },
    재심선점: (a, b, c) => { const k = `${a}#${b}#${c}`; if (재심.has(k)) return false; 재심.add(k); return true; },
  };
}

/** 옛 .jsonl만 있던 폴더: 첫 쓰기 트랜잭션에서 정제해 SQLite로 한 번 들인다(만기 판정 · 의무 재심의 고유 키도 함께). */
function 옛원장들이기(db, 폴더) {
  if (db.prepare("SELECT v FROM meta WHERE k = 'imported'").get()) return;
  const 넣기 = db.prepare('INSERT INTO events (ledger, body) VALUES (?, ?)');
  for (const [k, 이름] of Object.entries(파일)) {
    for (const ev of 줄읽기(path.join(폴더, 이름))) {
      넣기.run(k, JSON.stringify(이관정제(ev)));
      if (k === 'signals' && ev?.ev === 'check' && ev.signal_id && ev.회차) db.prepare('INSERT OR IGNORE INTO checks (signal_id, stage) VALUES (?, ?)').run(String(ev.signal_id), String(ev.회차));
      if (k === 'opportunities' && ev?.ev === 'review_required' && ev.opportunity_id && ev.signal_id) db.prepare('INSERT OR IGNORE INTO reviews (opportunity_id, signal_id, stage) VALUES (?, ?, ?)').run(String(ev.opportunity_id), String(ev.signal_id), 'D30');
    }
  }
  db.prepare("INSERT INTO meta (k, v) VALUES ('imported', ?)").run(new Date().toISOString());
}

function 줄들원자쓰기(경로, 줄들) {
  const 임시 = `${경로}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(임시, 줄들.length ? 줄들.map((x) => JSON.stringify(x)).join('\n') + '\n' : '');
  fs.renameSync(임시, 경로);
}

/** SQLite의 사건을 정제된 .jsonl과 _view.json으로 통째로 다시 쓴다. 투영끼리도 BEGIN IMMEDIATE로 차례를 지킨다. */
function 투영(db, 폴더) {
  // 아직 옛 JSONL을 들이지 않은(첫 이관이 되돌려진) DB는 비어 있다. 이를 투영하면 옛 .jsonl 원장을 0바이트로 덮어 잃는다(검수 Astra P0-1).
  if (!db.prepare("SELECT v FROM meta WHERE k = 'imported'").get()) return false;
  db.exec('BEGIN IMMEDIATE');
  try {
    const 원장 = DB원장읽기(db);
    for (const [k, 이름] of Object.entries(파일)) 줄들원자쓰기(path.join(폴더, 이름), 원장[k]);
    뷰쓰기(폴더, 뷰짓기(폴더, 원장));
    // RSI 가중치 · 커서의 정본은 rsi_state다. 커밋된 값만 rsi_weights.json으로 tmp → rename 투영한다(검수 r3 P2-3).
    // 이 BEGIN IMMEDIATE 안에서 DB의 최신 rsi_state와 버전을 다시 읽어 투영하므로, 먼저 커밋한 느린 실행이 나중 커밋의 값을 덮지 못한다(검수 r4 P2-3).
    const rsi상태 = db.prepare('SELECT v FROM rsi_state WHERE k = ?').get(RSI상태키);
    if (rsi상태) {
      const 버전 = Number(db.prepare("SELECT v FROM meta WHERE k = 'rsi_version'").get()?.v || 0);
      const 투영버전 = Number(db.prepare("SELECT v FROM meta WHERE k = 'rsi_projected_version'").get()?.v || 0);
      if (버전 >= 투영버전 || !fs.existsSync(path.join(폴더, 뷰파일.rsi))) {
        try {
          json쓰기(path.join(폴더, 뷰파일.rsi), JSON.parse(rsi상태.v));
          db.prepare("INSERT INTO meta (k, v) VALUES ('rsi_projected_version', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(String(버전));
        } catch { /* 다음 투영이 다시 맞춘다 */ }
      }
    }
    const 끝 = db.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM events').get().m;
    db.prepare("INSERT INTO meta (k, v) VALUES ('projected_seq', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(String(끝));
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* 이미 풀렸다 */ }
    throw e;
  }
}

/**
 * SHIFT 원장 쓰기 한 번: BEGIN IMMEDIATE 안에서 일(tx)을 돌리고 커밋한 뒤 투영한다. 던지면 되돌린다(아무것도 쓰지 않는다).
 * 일이 tx.나중에던짐(오류)을 부르면 커밋 · 투영을 마친 뒤 그 오류를 던진다(무효 반박 기록처럼 남기고 거절할 때).
 * 다른 실행이 5초 넘게 쥐고 있으면 LOCKED(종료 4).
 */
function 원장트랜잭션(폴더, 일) {
  let db;
  try { db = db열기(폴더); } catch (e) { if (잠김인가(e)) throw new 원장오류('LOCKED', `다른 실행이 SHIFT 원장을 쥐고 있다: ${폴더}`, 4); throw e; }
  let 결과; let 던질 = null; const 커밋뒤일 = [];
  try {
    try { db.exec('BEGIN IMMEDIATE'); } catch (e) { if (잠김인가(e)) throw new 원장오류('LOCKED', `다른 실행이 SHIFT 원장을 쥐고 있다: ${폴더}`, 4); throw e; }
    try {
      옛원장들이기(db, 폴더);
      const tx = { ...쓰기도구(db), 나중에던짐: (e) => { 던질 = e; }, 커밋뒤: (fn) => { 커밋뒤일.push(fn); } };
      결과 = 일(tx);
      db.exec('COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* 이미 풀렸다 */ }
      throw e;
    }
    투영(db, 폴더);
    // COMMIT이 된 뒤에만 도는 일(파일 투영 등). 실패해도 커밋된 원장은 그대로이고 다음 투영이 다시 맞춘다.
    for (const fn of 커밋뒤일) { try { fn(); } catch { /* 투영맞추기가 다시 맞춘다 */ } }
  } finally {
    db.close();
  }
  if (던질) throw 던질;
  return 결과;
}
/** 옛 이름(파일 잠금)은 SQLite 트랜잭션으로 바뀌었다. */
const 잠금 = 원장트랜잭션;

/** 투영이 SQLite보다 뒤처졌으면(중간에 끊긴 실행) 다시 짓는다. 읽기만 하는 명령이 부른다. */
function 투영맞추기(폴더) {
  if (!db있나(폴더)) return false;
  const db = db열기(폴더);
  try {
    // 미이관 DB(첫 이관 실패 뒤 빈 표만 남은 DB)는 투영하지 않는다 — 옛 JSONL을 비우지 않게(검수 Astra P0-1).
    if (!db.prepare("SELECT v FROM meta WHERE k = 'imported'").get()) return false;
    const 끝 = db.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM events').get().m;
    const 한것 = Number(db.prepare("SELECT v FROM meta WHERE k = 'projected_seq'").get()?.v ?? -1);
    if (한것 >= 끝) return false;
    투영(db, 폴더);
    return true;
  } catch (e) { if (잠김인가(e)) return false; throw e; } finally { db.close(); }
}

function 과업사전(폴더) {
  const 덮기 = json읽기(path.join(폴더, '과업사전.json'), null);
  const 승인 = Array.isArray(덮기?.승인) ? 덮기.승인.map(글).filter(Boolean) : [];
  return new Set([...기본과업사전, ...승인]);
}

/* ── 이해관계자 · 2축 등급 ─────────────────────────────────── */

function 이해관계자인가(x) {
  if (x == null) return false;
  if (x.stakeholder === true || x.이해관계자 === true) return true;
  const 역할 = 글(x.작성자역할 ?? x.role);
  if (이해관계자역할.includes(역할)) return true;
  return 협찬식.test(`${글(x.내용)} ${글(x.본문)} ${글(x.제목)}`);
}

/**
 * 증거 목록 → 2축의 수요 근거(0~3)와 집계. 설계 2-1절.
 *   0 화제뿐 · 1 확인된 독립 1곳(로그인 벽 미확인만 있어도 1이 상한) · 2 엔터 1곳 + 외부 1곳, 또는 외부 2곳(엔터 내부 실측만이면 상한 2)
 *   3 서로 다른 독립 고객 · 조직 3곳 이상. 이해관계자 증거는 세지 않는다. 한 사람 교차 게시는 사건 키(작성자 · 날짜)로 1건이 된다.
 */
function 수요등급(증거들) {
  const 실 = (증거들 || []).filter((e) => !e.stakeholder);
  const 외부 = new Set(); const 엔터 = new Set(); const 미확인 = new Set();
  const 사건 = new Set(); const 플랫폼 = new Set();
  for (const e of 실) {
    사건.add(e.event_key);
    if (e.플랫폼) 플랫폼.add(e.플랫폼);
    const 곳 = e.조직 || e.authorHash || e.작성자 || e.event_key;
    if (!e.확인) { 미확인.add(곳); continue; }
    if (e.출처구분 === '엔터') 엔터.add(e.부서 || 곳); else 외부.add(곳);
  }
  const E = 외부.size; const D = 엔터.size;
  let 등급 = 0;
  if (E >= 3) 등급 = 3;
  else if ((E >= 1 && D >= 1) || E >= 2 || D >= 2) 등급 = 2;
  else if (E >= 1 || D >= 1 || 미확인.size >= 1) 등급 = 1;
  const 확인상태 = !실.length ? '증거 없음' : 미확인.size === 0 ? '확인' : (E + D) ? '일부 미확인' : '미확인';
  return {
    수요: 등급, 독립사건수: 사건.size, 독립조직수: E + D, 외부조직수: E, 엔터부서수: D, 미확인곳수: 미확인.size,
    플랫폼수: 플랫폼.size, 확인상태, 이해관계자제외: (증거들 || []).length - 실.length,
  };
}

function 기술돌파정리(줄) {
  const 값 = 글(줄.기술돌파);
  const 근거 = 줄.재현근거 && typeof 줄.재현근거 === 'object' ? 줄.재현근거 : null;
  const 실측 = 근거 && ['비용', '시간', '수정량', '실패율'].some((k) => 수인가(근거[k]?.전) && 수인가(근거[k]?.후));
  if (값 === '재현 통과') {
    if (근거 && 글(근거.하네스) && 실측) return { 값: '재현 통과', 근거 };
    return { 값: '주장', 근거, 메모: '재현 근거(고정 벤치마크 하네스 이름과 비용 · 시간 · 수정량 · 실패율 전후 실측) 없음 → 주장으로 낮춤' };
  }
  if (기술돌파값.includes(값)) return { 값, 근거 };
  return { 값: 글(줄.유형) === '기술 돌파' || 글(줄.유형) === '메이저 모델 출시' ? '주장' : '없음', 근거 };
}

function 흡수위험정리(v) {
  if (!v || typeof v !== 'object') return { 등급: '미평가', 까닭: '근거 유형과 원문 출처 없음' };
  const 등급 = 글(v.등급); const 유형 = 글(v.근거유형); const 출처 = 글(v.출처);
  if (!흡수위험값.includes(등급)) return { 등급: '미평가', 까닭: `모르는 등급: ${등급 || '(없음)'}` };
  if (!흡수근거유형.includes(유형) || !/^https?:\/\//.test(출처)) return { 등급: '미평가', 까닭: '근거 유형(공개 로드맵 · 시험판 · API 변경 · 과거 사례)과 원문 출처 URL이 필요하다' };
  return { 등급, 근거유형: 유형, 출처: 안전URL(출처) || null };
}

/* ── 출시 시계 vs 관측 시계 ────────────────────────────────── */

/**
 * 시계열(과거 일자 조회 가능: npm · PyPI 내려받기, 커밋 · 이슈 생성일)은 최초 공개일 기준 D10 · D30으로 소급한다.
 * 스냅샷(현재 값만 보이는 지표)은 지연 발견(discovered_at > first_published_at + 3d)이면 억지 소급 없이
 * 「해당 구간 미측정」으로 닫고 discovered_at + 7d / +21d 관측 창을 준다(D25 발견 건도 D30 예약이 선다).
 */
function 관측창({ first_published_at, discovered_at, 지표종류 }) {
  const 발견 = 날짜만(discovered_at);
  const 공개 = 날짜만(first_published_at) || 발견;
  const 지연 = 날차(공개, 발견) > 지연발견기준일;
  if (지표종류 === '시계열') {
    return { 지표종류, 기준: '최초 공개일', 지연발견: 지연, d10_due: 날더하기(공개, 10), d30_due: 날더하기(공개, 30), 미측정구간: null, 소급: true };
  }
  if (지연) {
    return {
      지표종류, 기준: '발견일', 지연발견: true, d10_due: 날더하기(발견, 7), d30_due: 날더하기(발견, 21),
      미측정구간: { 부터: 공개, 까지: 발견, 표기: '해당 구간 미측정' }, 소급: false,
    };
  }
  return { 지표종류, 기준: '최초 공개일', 지연발견: false, d10_due: 날더하기(공개, 10), d30_due: 날더하기(공개, 30), 미측정구간: null, 소급: false };
}

/* ── 공개 프록시 조회(주입 가능한 어댑터) ───────────────────── */

/**
 * 패키지 { registry: 'npm'|'pypi', name } → { 상태: '측정됨'|'측정 불가', 일별: [{date, value}], 주소, 원본, 까닭 }.
 * fetch를 주지 않으면 네트워크를 열지 않고 「측정 불가(조회 꺼짐)」다. 숫자를 지어내지 않는다.
 */
async function 공개조회(패키지, { 부터, 까지, fetch: f } = {}) {
  // 외부호출수(검수 r4 P1-A): 실제 바깥 조회(fetch)를 몇 번 했는지. 미지원 등록소 · 조회 꺼짐 같은 조기 반환은 0이다.
  let 호출 = 0;
  const 불가 = (까닭, 주소 = null) => ({ 상태: '측정 불가', 까닭, 주소, 일별: null, 원본: null, 외부호출수: 호출 });
  if (!패키지 || !글(패키지.name)) return 불가('패키지 정보 없음');
  if (typeof f !== 'function') return 불가('공개 조회 꺼짐(오프라인 기본)');
  const reg = 글(패키지.registry).toLowerCase();
  let 주소;
  if (reg === 'npm') 주소 = `https://api.npmjs.org/downloads/range/${부터}:${까지}/${encodeURIComponent(패키지.name).replace('%40', '@')}`;
  else if (reg === 'pypi') 주소 = `https://pypistats.org/api/packages/${encodeURIComponent(패키지.name.toLowerCase())}/overall?mirrors=false`;
  else return 불가(`시계열 조회 경로가 없는 등록소: ${reg || '(없음)'}`);
  try {
    호출 += 1;
    const r = await f(주소, { headers: { 'user-agent': 'synk-shift-collector' } });
    if (!r || !r.ok) {
      const 코드 = r?.status;
      return 불가(코드 === 401 || 코드 === 403 ? '로그인 벽 · 접근 거부' : `응답 ${코드 ?? '없음'}`, 주소);
    }
    const 본문 = await r.json();
    let 일별 = [];
    if (reg === 'npm') 일별 = (본문?.downloads || []).map((d) => ({ date: d.day, value: d.downloads }));
    else 일별 = (본문?.data || []).filter((d) => !d.category || d.category === 'without_mirrors').map((d) => ({ date: d.date, value: d.downloads }));
    일별 = 일별.filter((d) => 날짜만(d.date) && 수인가(d.value) && (!부터 || d.date >= 부터) && (!까지 || d.date <= 까지));
    if (!일별.length) return 불가('응답에 해당 구간 값이 없다', 주소);
    return { 상태: '측정됨', 일별, 주소, 원본: JSON.stringify(본문).slice(0, 4000), 까닭: null, 외부호출수: 호출 };
  } catch (e) {
    return 불가(`조회 실패: ${e.message || e}`, 주소);
  }
}

/* ── 사건 → 파생 뷰 ────────────────────────────────────────── */

/** 원장 읽기: SQLite가 있으면 그것이 정본이다. 없으면(옛 폴더 · 아직 쓴 적 없음) .jsonl을 읽어 정제한다. 파일을 만들지 않는다. */
function 원장읽기(폴더) {
  if (db있나(폴더)) {
    const db = db열기(폴더);
    try {
      // 아직 옛 .jsonl을 들이지 않은 DB(만들다 끊김)는 .jsonl을 함께 본다.
      if (!db.prepare("SELECT v FROM meta WHERE k = 'imported'").get()) return 옛원장읽기(폴더);
      return DB원장읽기(db);
    } finally { db.close(); }
  }
  return 옛원장읽기(폴더);
}
function 옛원장읽기(폴더) {
  return Object.fromEntries(Object.entries(파일).map(([k, 이름]) => [k, 줄읽기(path.join(폴더, 이름)).map(이관정제)]));
}
/**
 * 정제된 신호에서 묶음키를 다시 짓는다(검수 r4 P1-2). 적재()가 짓는 꼴과 같다:
 *   `${url_norm(정규URL 통과값) || 제목:…}|${제작사정규}|${최초공개일(미상이면 '')}` → 글정제.
 * 구 원장의 묶음키에 남은 SAMLResponse 같은 인증 쿼리를 버리고, 정제된 주소를 다시 적재해도 같은 키로 묶인다.
 */
function 묶음키재계산(신호) {
  const 날 = 신호.최초공개일미상 === true ? '' : (날짜만(신호.first_published_at) || '');
  return 묶음키({ url: 신호.url, url_norm: 신호.url_norm, 제작사: 신호.제작사, first_published_at: 날, 제목: 신호.제목 });
}
/** 구 JSONL 원장 이관 한 줄: 사건정제 뒤 registered 신호의 묶음키를 정제된 url_norm 기준으로 반드시 새로 짓는다. */
function 이관정제(ev) {
  const o = 사건정제(ev);
  if (o && o.ev === 'registered' && o.신호 && typeof o.신호 === 'object') o.신호.묶음키 = 묶음키재계산(o.신호);
  return o;
}

function 병목뷰짓기(사건들) {
  const 병목 = new Map();
  const 제안 = [];
  for (const ev of 사건들) {
    if (ev.ev === 'opened') {
      if (!병목.has(ev.bottleneck_id)) {
        병목.set(ev.bottleneck_id, {
          bottleneck_id: ev.bottleneck_id, 누가: ev.누가, 막힌곳: ev.막힌곳, 과업: ev.과업, 상태: '열림',
          열린날: ev.날짜, 증거: [], 교훈: [], 연결신호: [],
        });
      }
    } else if (ev.ev === 'evidence') {
      const b = 병목.get(ev.bottleneck_id);
      if (b && !b.증거.some((e) => e.event_key === ev.event_key)) b.증거.push(ev.증거 ? { ...ev.증거, event_key: ev.event_key } : ev);
    } else if (ev.ev === 'lesson') {
      const b = 병목.get(ev.bottleneck_id);
      if (b && !b.교훈.some((x) => x.signal_id === ev.signal_id && x.회차 === ev.회차)) b.교훈.push({ signal_id: ev.signal_id, 회차: ev.회차, 교훈: ev.교훈, 날짜: ev.날짜 });
    } else if (ev.ev === 'link_signal') {
      const b = 병목.get(ev.bottleneck_id);
      if (b && !b.연결신호.includes(ev.signal_id)) b.연결신호.push(ev.signal_id);
    } else if (ev.ev === 'status') {
      const b = 병목.get(ev.bottleneck_id);
      if (b && ['열림', '시장 해결됨'].includes(ev.상태)) b.상태 = ev.상태;
    } else if (ev.ev === 'vocab_proposal') {
      제안.push({ 과업: ev.과업, 날짜: ev.날짜, 원천id: ev.원천id ?? null });
    }
  }
  for (const b of 병목.values()) {
    const g = 수요등급(b.증거);
    b.증거요약 = g;
    b.등급 = { 수요: g.수요 };
  }
  return { 병목, 제안 };
}

function 신호뷰짓기(사건들, 병목) {
  const 신호 = new Map();
  const 동결 = [];
  for (const ev of 사건들) {
    if (ev.ev === 'frozen_drop') { 동결.push({ 날짜: ev.동결일 ?? ev.날짜, 원천id: ev.id ?? ev.원천id ?? null, signal_id: ev.signal_id ?? null, 근거: ev.동결사유 ?? ev.근거 ?? null, 제목: ev.제목 ?? null, url: ev.url ?? null, 상태: ev.상태 ?? '동결 보관' }); continue; }
    if (ev.ev === 'registered') {
      if (신호.has(ev.signal_id)) continue;
      신호.set(ev.signal_id, { ...ev.신호, signal_id: ev.signal_id, 등록일: ev.날짜, 전재수: 0, 전재원천: [], 점검: {}, 최종: null });
    } else if (ev.ev === 'repost') {
      const s = 신호.get(ev.signal_id);
      if (s) { s.전재수 += 1; if (ev.원천id != null) s.전재원천.push(ev.원천id); }
    } else if (ev.ev === 'check') {
      const s = 신호.get(ev.signal_id);
      if (s && !s.점검[ev.회차]) {
        s.점검[ev.회차] = { 결과: ev.결과, 점수: ev.점수, 날짜: ev.날짜, 까닭: ev.까닭 ?? null, 보관: ev.보관 ?? false };
        if (ev.회차 === 'D30') s.최종 = ev.결과;
      }
    }
  }
  for (const s of 신호.values()) {
    const 등급들 = (s.bottleneck_ids || []).map((id) => 병목.get(id)?.등급?.수요 ?? 0);
    s.연결수요 = 등급들.length ? Math.max(...등급들) : 0;
    s.꼬리표 = s.최종 || (s.점검.D10 ? `D10 ${s.점검.D10.결과}` : '추적중');
  }
  return { 신호, 동결 };
}

function 기회뷰짓기(사건들) {
  const 기회 = new Map();
  for (const ev of 사건들) {
    const o = 기회.get(ev.opportunity_id);
    if (ev.ev === 'created') {
      if (o) continue;
      기회.set(ev.opportunity_id, {
        opportunity_id: ev.opportunity_id, bottleneck_id: ev.bottleneck_id ?? null, signal_id: ev.signal_id ?? null,
        우리해법: ev.우리해법, 제목: ev.제목 ?? null, 상태: '관찰', 기원: ev.기원, 급행: !!ev.급행, 급행대기: !!ev.급행대기,
        반박병행: !!ev.반박병행, 기획전반박필수: true, 생성일: ev.날짜, 실험시작일: null, 기각일: null, 기각사유: null, reopen_trigger: null,
        반박: [], 무효반박: 0, 재개후보: [], ttl만료: [], 재심필요: false, 유호님결정: null, 결제요청: null, 판다리: null, 이력: [],
      });
      continue;
    }
    if (!o) continue;
    if (ev.ev === 'transition') {
      o.이력.push({ 부터: ev.부터, 으로: ev.으로, 날짜: ev.날짜, 경로: ev.경로 ?? null });
      o.상태 = ev.으로;
      if (ev.으로 === '저비용 비교 실험') { o.실험시작일 = ev.날짜; o.급행대기 = false; }
      if (ev.으로 === '기각') { o.기각일 = ev.날짜; o.기각사유 = ev.사유; o.reopen_trigger = ev.reopen_trigger; }
      if (ev.으로 === '관찰') { o.재개후보 = ev.부터 === '기각' ? [] : o.재개후보; }
      if (ev.으로 === '제품 기획') { o.유호님결정 = '대기'; o.기획근거 = ev.근거 ?? null; o.재심필요 = false; }
      if (ev.결제요청) o.결제요청 = ev.결제요청;
    } else if (ev.ev === 'rebuttal') {
      o.반박.push({ ...ev.반박, 날짜: ev.날짜, 해소: false });
    } else if (ev.ev === 'rebuttal_invalid') {
      o.무효반박 += 1;
    } else if (ev.ev === 'rebuttal_resolved') {
      const r = o.반박.find((x) => x.rebuttal_id === ev.rebuttal_id);
      if (r) { r.해소 = true; r.해소근거 = ev.근거; }
    } else if (ev.ev === 'reopen_candidate') {
      if (!o.재개후보.some((x) => x.signal_id === ev.signal_id)) o.재개후보.push({ signal_id: ev.signal_id, 값: ev.값, 날짜: ev.날짜 });
    } else if (ev.ev === 'ttl_expired') {
      o.ttl만료.push({ 실험시작일: ev.실험시작일, 날짜: ev.날짜 });
    } else if (ev.ev === 'review_required') {
      o.재심필요 = true; o.재심까닭 = ev.까닭;
    } else if (ev.ev === 'yuho_decision') {
      o.유호님결정 = ev.결정;
    } else if (ev.ev === 'bridge') {
      o.판다리 = { 경로: ev.경로, 날짜: ev.날짜 };
    }
  }
  for (const o of 기회.values()) o.미해소성립 = o.반박.filter((r) => r.판정 === '성립' && !r.해소).length;
  return 기회;
}

/** 거품 검증 관찰 대기열: 병목 수요 등급 × 최신성 순, 상한 30건. 밀려난 건도 원천 ID와 제외 이유를 남긴다. */
function 대기열짓기(신호) {
  const 후보 = [...신호.values()].filter((s) => s.경로 === '거품 검증' && !s.최종);
  후보.sort((a, b) => (b.연결수요 - a.연결수요) || String(b.discovered_at).localeCompare(String(a.discovered_at)) || a.signal_id.localeCompare(b.signal_id));
  const 올림 = 후보.slice(0, 관찰상한).map((s, i) => ({ 순위: i + 1, signal_id: s.signal_id, 원천id: s.원천id ?? null, 연결수요: s.연결수요, discovered_at: s.discovered_at }));
  const 제외 = 후보.slice(관찰상한).map((s) => ({
    signal_id: s.signal_id, 원천id: s.원천id ?? null,
    제외이유: `관찰 대기열 ${관찰상한}건 상한(병목 수요 ${s.연결수요} · 발견 ${s.discovered_at}가 상위 ${관찰상한}건보다 낮다)`,
  }));
  return { 상한: 관찰상한, 올림, 제외 };
}

function 뷰짓기(폴더, 원장 = 원장읽기(폴더)) {
  const { 병목, 제안 } = 병목뷰짓기(원장.bottlenecks);
  const { 신호, 동결 } = 신호뷰짓기(원장.signals, 병목);
  // 공식 확인된 정책 경보가 붙은 신호는 경로를 정책 경보로 맞춘다(검수 Astra r2 P1 #15: 미확인으로 먼저 들어 거품 검증이던 신호의 뒤늦은 공식 확인).
  for (const a of 원장.policy || []) if (a?.공식확인 === true && 신호.has(a.signal_id)) 신호.get(a.signal_id).경로 = '정책 경보';
  const 기회 = 기회뷰짓기(원장.opportunities);
  const 대기열 = 대기열짓기(신호);
  const 제외id = new Set(대기열.제외.map((x) => x.signal_id));
  for (const s of 신호.values()) s.대기열제외 = 제외id.has(s.signal_id);
  for (const o of 기회.values()) {
    const b = o.bottleneck_id ? 병목.get(o.bottleneck_id) : null;
    const s = o.signal_id ? 신호.get(o.signal_id) : null;
    o.등급 = { 수요: b?.등급?.수요 ?? 0, 기술돌파: s?.기술돌파 ?? '없음', 흡수위험: s?.흡수위험?.등급 ?? '미평가' };
  }
  return { 원장, 병목, 제안, 신호, 동결, 기회, 대기열, 정책: 원장.policy };
}

/** 뷰 파일 다섯을 쓴다. 원장 쓰기는 원장트랜잭션의 투영이 부르고, 뷰는 정제된 사건에서만 짓는다. */
function 뷰쓰기(폴더, v = 뷰짓기(폴더)) {
  json쓰기(path.join(폴더, 뷰파일.signals), { 만든때: new Date().toISOString(), 동결수: v.동결.length, 동결: v.동결, 신호: [...v.신호.values()] });
  json쓰기(path.join(폴더, 뷰파일.bottlenecks), { 만든때: new Date().toISOString(), 과업제안: v.제안, 병목: [...v.병목.values()] });
  json쓰기(path.join(폴더, 뷰파일.opportunities), { 만든때: new Date().toISOString(), 기회: [...v.기회.values()] });
  json쓰기(path.join(폴더, 뷰파일.policy), { 만든때: new Date().toISOString(), 경보: v.정책 });
  json쓰기(path.join(폴더, 뷰파일.queue), { 만든때: new Date().toISOString(), ...v.대기열 });
  return v;
}

/* ── 적재 ──────────────────────────────────────────────────── */

const 병목id = ({ 누가, 막힌곳, 과업 }) => `bn_${해시(`${누가}|${막힌곳}|${과업}`)}`;
const 기회id = ({ bottleneck_id, signal_id, 우리해법 }) => `op_${해시(`${bottleneck_id || ''}|${signal_id || ''}|${글(우리해법)}`)}`;
const 동결글 = (줄) => ['제목', '본문', '요약', '대상', '과업', '우리해법', '내용'].map((k) => 글(줄[k])).concat(글(줄.사건?.내용)).filter(Boolean).join('\n');

function 증거만들기(사건, 날짜) {
  const e = 사건 || {};
  const 작성자 = 글(e.작성자) || null;
  const 사건날 = 날짜만(e.날짜) || 날짜;
  const 내용키 = 글(e.과업 || e.내용).slice(0, 60);
  const event_key = 글(e.사건id) || `ev_${해시(`${작성자 || 글(e.url)}|${사건날}|${내용키}`)}`;
  const 엔터부서 = 부서정의.옛부서정규화(글(e.부서)) || null;
  const 출처구분 = 글(e.출처구분) === '엔터' || (엔터부서 && 부서정의.줄기목록.enter.includes(엔터부서)) ? '엔터' : '외부';
  // 작성자 원문과 내용(원문 본문)은 남기지 않는다: 사건 키 · 이해관계자 판정에만 쓰고 authorHash만 둔다.
  return {
    event_key,
    증거: {
      조직: 글정제(e.조직, 120) || null, authorHash: 작성자해시(작성자), 플랫폼: 글정제(e.플랫폼, 60) || null, 출처구분, 부서: 출처구분 === '엔터' ? (엔터부서 || 글정제(e.부서, 30) || null) : null,
      확인: e.로그인벽 ? false : e.확인 !== false, 로그인벽: !!e.로그인벽, stakeholder: 이해관계자인가(e),
      url: 안전URL(글(e.url)) || null, 날짜: 사건날, 종류: 글정제(e.종류, 30) || null,
    },
  };
}

/**
 * 입력 줄들 → 사건 덧붙이기. 순서: ① 모든 줄 동결 판정 ② 병목 증거 ③ 신호(삼원화 라우팅) ④ 기회 줄.
 * 반환: { 사건: { signals, bottlenecks, opportunities, policy }, 요약 }. 마른이면 쓰지 않는다.
 */
/**
 * 입력 줄 하나를 한 꼴로: 오리진원천수집.js의 한글 키 줄({ 제목, 출처(주소), 날짜, 대상, 칭찬, 불만, 지표, 시험 })과
 * 영문 키 줄({ title, url, discovered_at, first_published_at, … })을 잃지 않고 SHIFT 신호 칸으로 옮긴다.
 *   url = url || 출처 || source || link(주소 꼴인 것), discovered_at = discovered_at || 날짜 || date, 제목 = 제목 || title.
 *   SHIFT의 「출처」는 출처 이름(RSI 출처 가중치의 열쇠)이라, 출처 칸에 주소가 오면 수집 이름이나 주소의 호스트로 바꾼다.
 *   대상 · 칭찬 · 불만 · 지표 · 시험 · summary는 동결 · 정책 판정용 본문으로만 쓰고 원장에는 남기지 않는다.
 */
function 입력정규화(줄) {
  if (!줄 || typeof 줄 !== 'object' || Array.isArray(줄)) return 줄;
  const 주소꼴 = (v) => typeof v === 'string' && /^\s*https?:\/\//i.test(v);
  const n = { ...줄 };
  if (!글(n.제목) && 글(줄.title)) n.제목 = 줄.title;
  const 주소 = [줄.url, 줄.출처, 줄.source, 줄.link].find(주소꼴);
  if (!글(n.url) && 주소) n.url = 주소.trim();
  if (주소꼴(n.출처) || (n.출처 == null && (n.source != null || n.수집 != null))) {
    const 이름 = [줄.source, 줄.수집].find((v) => typeof v === 'string' && v.trim() && !주소꼴(v));
    let 호스트 = null;
    try { 호스트 = n.url ? new URL(n.url).hostname.replace(/^www\./, '') : null; } catch { /* 주소가 아니다 */ }
    n.출처 = 글(이름) || 호스트 || '미상';
  }
  if (!날짜만(n.discovered_at)) { const d = [줄.날짜, 줄.date, 줄.discoveredAt].find((x) => 날짜만(x)); if (d) n.discovered_at = d; }
  if (!날짜만(n.first_published_at)) { const d = [줄.published_at, 줄.publishedAt, 줄.firstPublishedAt].find((x) => 날짜만(x)); if (d) n.first_published_at = d; }
  if (!글(n.제작사)) { const m = [줄.maker, 줄.organizer, 줄.company].find((x) => 글(x)); if (m) n.제작사 = m; }
  if (!글(n.본문)) {
    const 덧 = [줄.summary, 줄.description, 줄.대상, 줄.칭찬, 줄.불만, 줄.지표, 줄.시험].filter((x) => typeof x === 'string' && x.trim());
    if (덧.length) n.본문 = 덧.join(' / ');
  }
  if (!글(n.유형) && 글(줄.type)) n.유형 = 줄.type;
  if (n.원천id == null && 글(줄.수집카드)) n.원천id = 줄.수집카드;
  return n;
}

/**
 * 재현 근거 → 설계된 칸만(검수 r3 P1-1): { 하네스, 비용: { 전, 후, 금액, 통화, 단위, 요약 }, 시간 · 수정량: { 전, 후 }, 실패율(수나 { 전, 후 }),
 *   소요분, 수정률, url(안전URL), 날짜, 요약(정제 160자) }. 첨부설명 같은 미허용 중첩 칸은 모두 버린다. 여러 번 해도 같은 값이다.
 */
function 재현근거정제(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const 전후 = (x) => (x && typeof x === 'object' && !Array.isArray(x) && (수인가(x.전) || 수인가(x.후)) ? { 전: 수만(x.전), 후: 수만(x.후) } : null);
  const o = { 하네스: 글정제(r.하네스, 120) || null };
  if (r.비용 && typeof r.비용 === 'object' && !Array.isArray(r.비용)) {
    const 비용 = 빈칸빼기({
      전: 수만(r.비용.전), 후: 수만(r.비용.후), 금액: 수만(r.비용.금액), 통화: 글정제(r.비용.통화, 10) || null, 단위: 글정제(r.비용.단위, 20) || null, 요약: 요약정제(r.비용.요약, 160) || null,
    });
    if (Object.keys(비용).length) o.비용 = { ...(수인가(r.비용.전) || 수인가(r.비용.후) ? { 전: 수만(r.비용.전), 후: 수만(r.비용.후) } : {}), ...비용 };
  }
  for (const k of ['시간', '수정량']) { const v = 전후(r[k]); if (v) o[k] = v; }
  if (수인가(r.실패율)) o.실패율 = r.실패율; else { const v = 전후(r.실패율); if (v) o.실패율 = v; }
  for (const k of ['소요분', '수정률']) if (수인가(r[k])) o[k] = r[k];
  const url = 안전URL(글(r.url)); if (url) o.url = url;
  const 날 = 날짜만(r.날짜); if (날) o.날짜 = 날;
  const 요 = 요약정제(r.요약, 160); if (요) o.요약 = 요;
  return o;
}
const 흡수위험칸 = Object.freeze(['등급', '근거유형', '출처', '까닭']);
/** 신호 안의 중첩 객체(재현근거 · 흡수위험 · 관측창 · d0_baseline · 패키지 · 돌파수치)와 주소(url · url_norm)를 설계된 꼴로만 다시 짓는다. */
function 신호중첩정제(신호) {
  if (!신호 || typeof 신호 !== 'object') return 신호;
  const o = { ...신호 };
  if (o.재현근거 !== undefined) o.재현근거 = 재현근거정제(o.재현근거);
  if (o.흡수위험 !== undefined) {
    const h = 고르기(o.흡수위험, 흡수위험칸);
    o.흡수위험 = h ? 빈칸빼기({ 등급: 글정제(h.등급, 20) || null, 근거유형: 글정제(h.근거유형, 30) || null, 출처: 안전URL(글(h.출처)) || null, 까닭: 요약정제(h.까닭, 160) || null }) : null;
  }
  if (o.관측창 !== undefined) {
    const c = 고르기(o.관측창, ['지표종류', '기준', '지연발견', 'd10_due', 'd30_due', '미측정구간', '소급']);
    if (c && c.미측정구간 !== undefined) c.미측정구간 = 고르기(c.미측정구간, ['부터', '까지', '표기']);
    o.관측창 = c;
  }
  if (o.d0_baseline !== undefined) {
    const d = 고르기(o.d0_baseline, ['값', '공개조회', '박제일']);
    if (d) {
      d.값 = d.값 && typeof d.값 === 'object' && !Array.isArray(d.값)
        ? Object.fromEntries(Object.entries(d.값).slice(0, 50).map(([k, v]) => [글정제(k, 40), 수인가(v) || typeof v === 'boolean' ? v : '측정 불가'])) : {};
      if (d.공개조회 != null) {
        const q = 고르기(d.공개조회, ['상태', '까닭', '주소', '일별']);
        if (q) {
          q.주소 = q.주소 == null ? null : 안전URL(글(q.주소)) || null;
          q.일별 = Array.isArray(q.일별) ? q.일별.slice(0, 400).filter((x) => x && 수인가(x.value)).map((x) => ({ date: 날짜만(x.date), value: x.value })) : null;
        }
        d.공개조회 = q;
      }
    }
    o.d0_baseline = d;
  }
  if (o.패키지 !== undefined && o.패키지 !== null) o.패키지 = 고르기(o.패키지, ['registry', 'name']);
  if (o.돌파수치 !== undefined) o.돌파수치 = Array.isArray(o.돌파수치) ? o.돌파수치.filter((x) => 글(x?.metric) && 수인가(x?.value)).map((x) => ({ metric: 글정제(x.metric, 60), value: x.value, unit: 글정제(x.unit, 20) })) : [];
  // 주소(검수 r3 P1-2): 구 원장의 url · url_norm에 남은 SAMLResponse 같은 인증 쿼리는 안전URL · 정규URL로 다시 뗀다. 거절되면 null(원문으로 폴백하지 않는다).
  if (o.제목 !== undefined) o.제목 = 글정제(o.제목, 200);
  if (o.제작사 !== undefined) o.제작사 = 글정제(o.제작사, 120) || null;
  if (o.url !== undefined) o.url = o.url == null ? null : 안전URL(글(o.url)) || null;
  if (o.url !== undefined || o.url_norm !== undefined) {
    const 앞 = 글(o.url_norm);
    o.url_norm = o.url ? 정규URL(o.url) : 앞 ? 정규URL(/^https?:\/\//i.test(앞) ? 앞 : `https://${앞}`) : null;
  }
  return o;
}

/**
 * 적재. 파일기록 { file_key, sha256 }을 주면(검수 r3 P2-5) 같은 BEGIN IMMEDIATE 안에서 ingested_files를 먼저 확인 · 기록한다:
 * 같은 파일 · 같은 sha256이 이미 적재됐으면 아무것도 쓰지 않고 { 건너뜀: true }(동시 호출 두 번째도 여기서 막힌다).
 */
async function 적재(줄들, { 상태폴더 = 기본상태폴더(), 날짜 = 오늘KST(), 경보날짜 = null, 마른 = false, fetch: f = null, 파일기록 = null, 이전적재있음 = false, spoolDir } = {}) {
  if (!날짜만(날짜)) throw new 원장오류('BAD_DATE', `날짜 꼴이 틀렸다: ${날짜}`);
  // 정책 경보 날짜(검수 Astra r4 P1-9): 실제 처리일. 매일 동기화가 전날 원천 파일을 다시 읽을 때 오늘 날을 넘긴다(기본은 원천 날짜).
  const 경보일 = 날짜만(경보날짜) || 날짜;
  const 원줄들 = Array.isArray(줄들) ? 줄들.filter((줄) => !부서정의.수집전용부서인가(줄?.부서)) : [];
  // 줄 단위 기록 열쇠(검수 Astra P1): 원본 줄의 해시와 같은 파일 안에서 몇 번째 나온 같은 줄인지(1부터).
  const 줄열쇠 = (() => { const 셈 = new Map(); return 원줄들.map((x) => { const h = 해시(JSON.stringify(x), 32); const n = (셈.get(h) || 0) + 1; 셈.set(h, n); return { h, occ: n }; }); })();
  줄들 = 원줄들.map(입력정규화);
  const 지금 = new Date().toISOString();
  // 공개 조회는 잠금 밖에서 먼저 한다(네트워크를 기다리며 원장을 쥐지 않게).
  const 조회결과 = new Map();
  if (f) {
    for (const [i, 줄] of 줄들.entries()) {
      if (!줄?.패키지 || 동결판정(줄).동결) continue;
      const 발견 = 날짜만(줄.discovered_at) || 날짜;
      const 공개 = 날짜만(줄.first_published_at) || 발견;
      조회결과.set(i, await 공개조회(줄.패키지, { 부터: 공개, 까지: 발견, fetch: f }));
    }
  }
  const 일 = (tx) => {
    // 같은 file_key를 앞서 처리한 적이 있나(검수 Astra r2 P1 #14): 구버전 ingested_files 행 또는 호출 쪽이 아는 옛 적재기록.json.
    // 파일적재선점이 이번 sha256을 적기 전에 본다.
    const 이전파일 = Boolean(파일기록?.file_key) && (이전적재있음 === true || Boolean(tx.파일기록있나?.(파일기록.file_key)));
    if (파일기록 && !마른 && tx.파일적재선점 && !tx.파일적재선점(파일기록.file_key, 파일기록.sha256)) {
      return { 사건: { signals: [], bottlenecks: [], opportunities: [], policy: [] }, 요약: { 입력: 줄들.length, 거절: [] }, 마른, 건너뜀: true };
    }
    const v = 뷰짓기(상태폴더, tx.원장());
    const 사전 = 과업사전(상태폴더);
    const 새 = { signals: [], bottlenecks: [], opportunities: [], policy: [] };
    // 구버전 재읽기(검수 Astra r4 P1-8): 앞서 처리한 파일인데 ingested_lines에 그 파일 줄이 하나도 없을 때(구 DB · 옛 적재기록.json)만
    // 원장 사건으로 중복을 가리는 폴백을 켠다. 현행 DB는 ingested_lines가 이미 든 줄을 정확히 건너뛰므로, 새로 덧붙은 줄
    // (같은 원천의 열림 → 시장 해결됨 → 열림 재개 등)은 폴백에 막히지 않고 그대로 처리된다. ingested_lines INSERT 직전에 잰다.
    const 레거시재읽기 = Boolean(파일기록?.file_key && 이전파일 && tx.줄기록수?.(파일기록.file_key) === 0);
    // 같은 날 원천 파일에 줄이 덧붙어 다시 적재할 때, 이미 든 줄은 건너뛰고 새 줄만 처리한다(전재수가 다시 늘지 않게, 검수 Astra P1).
    const 기적재 = new Set();
    if (파일기록?.file_key && (tx.줄적재선점 || tx.줄적재있나)) {
      for (const [i, k] of 줄열쇠.entries()) {
        const 새줄 = tx.줄적재선점 ? tx.줄적재선점(파일기록.file_key, k.h, k.occ) : !tx.줄적재있나(파일기록.file_key, k.h, k.occ);
        if (!새줄) 기적재.add(i);
      }
    }
    const 요약 = { 입력: 줄들.length, 기적재건너뜀: 기적재.size, 동결: 0, 신호새로: 0, 전재묶음: 0, 병목새로: 0, 증거새로: 0, 증거중복: 0, 과업제안: 0, 정책경보: 0, 급행실험: 0, 급행대기: 0, 거품검증: 0, 기회새로: 0, 거절: [] };
    const 사건키있음 = new Set(); for (const b of v.병목.values()) for (const e of b.증거) 사건키있음.add(`${b.bottleneck_id}#${e.event_key}`);
    const 병목열림 = new Set(v.병목.keys());
    const 신호키 = new Map([...v.신호.values()].map((s) => [s.묶음키, s.signal_id]));
    const 기회있음 = new Set(v.기회.keys());
    let 실험수 = [...v.기회.values()].filter((o) => o.상태 === '저비용 비교 실험').length;
    const 병목증거 = new Map([...v.병목.values()].map((b) => [b.bottleneck_id, [...b.증거]]));
    const 기 = (ev) => ({ ...ev, 날짜, at: 지금 });
    // 구버전 재읽기 판별(검수 Astra r2 P1 #14): ingested_lines가 없던 때 이미 처리한 같은 파일을 다시 읽으면, 이번 실행 이전 원장에
    // 같은 (signal_id, 원천id, 날짜)의 registered · repost(동결이면 frozen_drop)가 이미 있다. 그런 줄은 전재 · 동결 흔적을 다시 적지 않고 기적재로 센다.
    // 파일기록 없는 직접 적재 · 다른 날짜 · 다른 원천id 전재는 예전처럼 센다.
    const 옛신호사건 = 레거시재읽기 ? (v.원장?.signals || []) : [];
    const 같은id = (a, b) => a != null && b != null && String(a) === String(b);
    // 검수 Astra r5 P1-3: 옛 사건은 Set이 아니라 「기존 기록 횟수」 Map으로 센다. 다시 읽은 줄은 남은 횟수만큼만 건너뛰고(1씩 차감),
    // 같은 원천으로 새로 덧붙은 진짜 추가 줄(남은 횟수 0)은 구 DB 첫 재동기화에서도 정상 기록한다.
    const 횟수표 = (키들) => { const m = new Map(); for (const k of 키들) m.set(k, (m.get(k) || 0) + 1); return m; };
    const 소진 = (m, k) => { const n = m.get(k) || 0; if (n <= 0) return false; m.set(k, n - 1); return true; };
    const 이전신호원천 = 횟수표(옛신호사건.filter((e) => e && e.날짜 === 날짜 && (e.ev === 'registered' || e.ev === 'repost'))
      .map((e) => `${e.signal_id}|${String(e.ev === 'registered' ? e.신호?.원천id : e.원천id)}|${날짜}`));
    const 이전동결원천 = 횟수표(옛신호사건.filter((e) => e && e.ev === 'frozen_drop' && (e.날짜 ?? e.동결일) === 날짜)
      .map((e) => `${e.signal_id}|${String(e.id)}|${날짜}`));
    const 기적재신호인가 = (sid, 원천id) => 원천id != null && 소진(이전신호원천, `${sid}|${String(원천id)}|${날짜}`);
    const 기적재동결인가 = (기록) => 기록.id != null && 소진(이전동결원천, `${기록.signal_id}|${String(기록.id)}|${날짜}`);
    // 구버전 재읽기의 병목 줄(검수 Astra r3 P1-8): 같은 (bottleneck_id, 상태, 원천id, 날짜)의 status와 같은 (과업 · bottleneck_id, 원천id, 날짜)의
    // opened · vocab_proposal이 이미 있으면 다시 적지 않는다(그새 「시장 해결됨」이 된 병목을 「열림」으로 되돌리지 않게).
    const 옛병목사건 = 레거시재읽기 ? (v.원장?.bottlenecks || []) : [];
    const 이전병목상태 = 횟수표(옛병목사건.filter((e) => e && e.ev === 'status' && e.날짜 === 날짜).map((e) => `${e.bottleneck_id}|${e.상태}|${e.원천id}|${날짜}`));
    const 이전과업제안 = 횟수표(옛병목사건.filter((e) => e && e.ev === 'vocab_proposal' && e.날짜 === 날짜).map((e) => `${e.과업}|${e.원천id ?? ''}|${날짜}`));
    // 이미 공식 정책 경보가 있는 신호(검수 Astra r2 P1 #15).
    const 정책있음 = new Set((v.정책 || []).filter((a) => a && a.공식확인 !== false).map((a) => a.signal_id));

    const 병목해석 = (줄, 원천id) => {
      if (글(줄.bottleneck_id)) return 병목열림.has(글(줄.bottleneck_id)) ? 글(줄.bottleneck_id) : null;
      const b = 줄.병목 && typeof 줄.병목 === 'object' ? 줄.병목 : 줄;
      const 누가 = 글(b.누가); const 막힌곳 = 글(b.막힌곳 ?? b['막힌 곳']); const 과업 = 글(b.과업);
      if (!누가 && !막힌곳 && !과업) return null;
      if (!누가목록.includes(누가)) { 요약.거절.push({ 원천id, 까닭: `누가 Enum 밖: ${누가 || '(없음)'}` }); return null; }
      if (!막힌곳목록.includes(막힌곳)) { 요약.거절.push({ 원천id, 까닭: `막힌 곳 Enum 밖: ${막힌곳 || '(없음)'}` }); return null; }
      if (!사전.has(과업)) {
        if (소진(이전과업제안, `${과업}|${원천id ?? ''}|${날짜}`)) return null; // 구버전 재읽기로 다시 든 같은 제안(검수 Astra r3 P1-8)
        새.bottlenecks.push(기({ ev: 'vocab_proposal', 과업, 원천id }));
        요약.과업제안 += 1;
        요약.거절.push({ 원천id, 까닭: `과업 「${과업}」은 통제 어휘에 없다(제안으로 남김, 승인 뒤 과업사전.json에 올린다)` });
        return null;
      }
      const id = 병목id({ 누가, 막힌곳, 과업 });
      if (!병목열림.has(id)) {
        새.bottlenecks.push(기({ ev: 'opened', bottleneck_id: id, 누가, 막힌곳, 과업 }));
        병목열림.add(id); 병목증거.set(id, []); 요약.병목새로 += 1;
      }
      return id;
    };
    const 증거넣기 = (bid, 사건, 원천id, signal_id = null) => {
      const { event_key, 증거 } = 증거만들기(사건, 날짜);
      const 키 = `${bid}#${event_key}`;
      if (사건키있음.has(키)) { 요약.증거중복 += 1; return; }
      사건키있음.add(키);
      새.bottlenecks.push(기({ ev: 'evidence', bottleneck_id: bid, event_key, 원천id, signal_id, 증거 }));
      병목증거.get(bid).push({ ...증거, event_key });
      요약.증거새로 += 1;
    };
    const 등급 = (bid) => 수요등급(병목증거.get(bid) || []).수요;
    // 당일 정책 경보 한 건(공식 확인된 숏폼 정책 신호만 부른다).
    const 정책경보만들기 = (줄, signal_id) => ({
      alert_id: `pa_${해시(`${signal_id}|${경보일}`)}`, signal_id, 날짜: 경보일, at: 지금, 플랫폼: 글(줄.플랫폼) || (`${글(줄.제목)}`.match(숏폼플랫폼식) || [null])[0],
      주제: (`${글(줄.제목)} ${글(줄.본문)}`.match(/AI\s*슬롭|slop|노출|도달|추천|수익화|monetiz\w*|라벨/i) || ['정책'])[0],
      제목: 글정제(줄.제목, 200), url: 안전URL(글(줄.url)) || null, 공식확인: true,
      담당: ['CONTENTS', 'SHIFT 숏폼 자동 제작'], 과제: '당일 점검(우리 숏폼 제작 규칙 · 게시 대기열 영향)', 후속: ['D10', 'D30'],
    });
    const 기회만들기 = (ev) => {
      if (기회있음.has(ev.opportunity_id)) return false;
      기회있음.add(ev.opportunity_id);
      새.opportunities.push(기(ev));
      요약.기회새로 += 1;
      return true;
    };

    // ① 동결 차단: 입구에서 가장 먼저. 걸린 줄은 signals.jsonl에 원본 흔적만 남기고 다른 원장 · 대기열 · 브리핑에 올리지 않는다.
    const 통과 = [];
    for (const [i, 줄] of 줄들.entries()) {
      if (기적재.has(i)) continue; // 이미 적재한 같은 파일의 줄
      const 원천id = 줄?.원천id ?? 줄?.id ?? `줄${i + 1}`;
      if (!줄 || typeof 줄 !== 'object') { 요약.거절.push({ 원천id, 까닭: 'JSON 객체가 아니다' }); continue; }
      const 판정 = 동결판정(줄);
      if (판정.동결) {
        // 원본은 남기지 않는다: 짧은 정제 제목 · 안전URL · 동결 사유만(설계 0절 「동결 보관」).
        const 동결줄 = 동결기록(줄, { 원천id, 판정, 날짜 });
        if (기적재동결인가(동결줄)) { 요약.기적재건너뜀 += 1; continue; } // 구버전 재읽기로 다시 든 같은 동결 줄
        새.signals.push(기(동결줄));
        요약.동결 += 1;
        continue;
      }
      통과.push({ 줄, i, 원천id });
    }
    const 종류 = (줄) => { const k = 글(줄.종류); return k === '병목' || k === 'bottleneck' ? '병목' : k === '기회' || k === 'opportunity' ? '기회' : '신호'; };

    // ② 병목 증거
    for (const { 줄, 원천id } of 통과.filter((x) => 종류(x.줄) === '병목')) {
      const 앞사건수 = 새.bottlenecks.length, 앞거절수 = 요약.거절.length;
      const bid = 병목해석(줄, 원천id);
      if (bid) {
        if (줄.사건) 증거넣기(bid, 줄.사건, 원천id);
        const 상태 = 글(줄.상태);
        // 구버전 재읽기로 다시 든 같은 status 줄은 다시 적지 않는다(검수 Astra r3 P1-8).
        if (['열림', '시장 해결됨'].includes(상태) && !소진(이전병목상태, `${bid}|${상태}|${원천id}|${날짜}`)) 새.bottlenecks.push(기({ ev: 'status', bottleneck_id: bid, 상태, 원천id }));
      }
      // 이전에 처리한 파일을 다시 읽어 이 병목 줄이 새로 적은 사건(opened · evidence · status · vocab_proposal)이 없으면 기적재로 센다.
      // (Enum 밖 등으로 새로 거절된 줄은 기적재가 아니다.)
      if (레거시재읽기 && 새.bottlenecks.length === 앞사건수 && 요약.거절.length === 앞거절수) 요약.기적재건너뜀 += 1;
    }

    // ③ 신호: 묶음키 중복 제거 → 삼원화 라우팅
    for (const { 줄, i, 원천id } of 통과.filter((x) => 종류(x.줄) === '신호')) {
      const 발견 = 날짜만(줄.discovered_at) || 날짜;
      const 공개 = 날짜만(줄.first_published_at);
      const 키 = 글정제(묶음키({ ...줄, first_published_at: 공개 || '' }));
      const bids = [];
      const 대상병목 = 줄.병목 || 줄.bottleneck_id ? 병목해석(줄.병목 ? { 병목: 줄.병목 } : { bottleneck_id: 줄.bottleneck_id }, 원천id) : null;
      if (대상병목) bids.push(대상병목);
      // 독립 사용 사건은 전재여도 병목 증거로 따로 쌓는다.
      for (const 사건 of Array.isArray(줄.사용사건) ? 줄.사용사건 : []) if (대상병목) 증거넣기(대상병목, 사건, 원천id);
      const 유형 = 신호유형.includes(글(줄.유형)) ? 글(줄.유형) : '신제품';
      // 공식 확인(공식: true · 공식확인: true)된 줄만 당일 정책 경보로 직행한다(검수 Astra P1). 개인 예상 · 루머는 거품 검증으로 간다.
      // 이미 든 신호의 재적재에서도 보도록 묶음 판정보다 앞에서 계산한다(검수 Astra r2 P1 #15).
      const { 정책인가 } = 정책판정(줄, 유형);
      if (신호키.has(키)) {
        const sid = 신호키.get(키);
        // 미확인으로 먼저 든 정책 신호를 뒤에 공식 확인으로 다시 넣으면 그때 당일 정책 경보를 낸다(한 신호에 한 번, 검수 Astra r2 P1 #15).
        // 같은 원천id로 뒤늦게 든 공식 확인도 놓치지 않게 구버전 재읽기 건너뛰기보다 먼저 본다(검수 Astra r3 P1-9).
        let 경보냄 = false;
        if (정책인가 && !정책있음.has(sid)) {
          새.policy.push(정책경보만들기(줄, sid));
          정책있음.add(sid);
          요약.정책경보 += 1;
          경보냄 = true;
        }
        if (기적재신호인가(sid, 원천id)) { // 구버전 재읽기로 다시 든 같은 줄(검수 Astra r2 P1 #14)
          if (!경보냄) 요약.기적재건너뜀 += 1; // 새 공식 확인을 처리한 줄은 기적재가 아니다
          continue;
        }
        새.signals.push(기({ ev: 'repost', signal_id: sid, 원천id, url: 안전URL(글(줄.url)) || null, stakeholder: 이해관계자인가(줄) }));
        for (const bid of bids) 새.bottlenecks.push(기({ ev: 'link_signal', bottleneck_id: bid, signal_id: sid }));
        요약.전재묶음 += 1;
        continue;
      }
      const signal_id = `sg_${해시(키)}`;
      신호키.set(키, signal_id);
      const 패키지 = 줄.패키지 && 글(줄.패키지.name) ? { registry: 글(줄.패키지.registry).toLowerCase(), name: 글(줄.패키지.name) } : null;
      const 지표종류 = ['시계열', '스냅샷'].includes(글(줄.지표종류)) ? 글(줄.지표종류) : (패키지 && ['npm', 'pypi'].includes(패키지.registry) ? '시계열' : '스냅샷');
      const 창 = 관측창({ first_published_at: 공개 || 발견, discovered_at: 발견, 지표종류 });
      const 돌파 = 기술돌파정리(줄);
      const d0 = {};
      for (const [k, x] of Object.entries(줄.프록시 && typeof 줄.프록시 === 'object' ? 줄.프록시 : {})) d0[k] = 수인가(x) || typeof x === 'boolean' ? x : '측정 불가';
      const 조회 = 조회결과.get(i) || (패키지 ? { 상태: '측정 불가', 까닭: '공개 조회 꺼짐(오프라인 기본)' } : null);
      const 급행가능 = 돌파.값 === '재현 통과' && bids.some((b) => 등급(b) >= 2);
      const 경로 = 정책인가 ? '정책 경보' : 급행가능 ? '0일 급행' : '거품 검증';
      const 신호 = {
        묶음키: 키, 제목: 글정제(줄.제목, 200), url: 안전URL(글(줄.url)) || null, url_norm: 정규URL(줄.url), 제작사: 글정제(줄.제작사, 120) || null,
        first_published_at: 공개 || 발견, 최초공개일미상: !공개, discovered_at: 발견, 유형, 플랫폼: 글(줄.플랫폼) || null,
        출처: 글(줄.출처) || '미상', 원천id, 소규모출처: !!줄.소규모출처, stakeholder: 이해관계자인가(줄),
        기술돌파: 돌파.값, 재현근거: 재현근거정제(돌파.근거), 기술돌파메모: 돌파.메모 ?? null, 흡수위험: 흡수위험정리(줄.흡수위험),
        관측창: 창, pred_d10_survive: 확률(줄.pred_d10_survive), pred_experiment_pass: 확률(줄.pred_experiment_pass),
        d0_baseline: { 값: d0, 공개조회: 조회 ? { 상태: 조회.상태, 까닭: 조회.까닭 ?? null, 주소: 조회.주소 ?? null, 일별: 조회.일별 ?? null } : null, 박제일: 날짜 },
        패키지, 경로, 기획차단: true, bottleneck_ids: bids, 돌파수치: Array.isArray(줄.돌파수치) ? 줄.돌파수치.filter((x) => 글(x?.metric) && 수인가(x?.value)).map((x) => ({ metric: 글(x.metric), value: x.value, unit: 글(x.unit) })) : [],
        메이저: 유형 === '메이저 모델 출시',
      };
      새.signals.push(기({ ev: 'registered', signal_id, 신호 }));
      for (const bid of bids) 새.bottlenecks.push(기({ ev: 'link_signal', bottleneck_id: bid, signal_id }));
      요약.신호새로 += 1;

      if (경로 === '정책 경보') {
        새.policy.push(정책경보만들기(줄, signal_id));
        정책있음.add(signal_id);
        요약.정책경보 += 1;
      } else if (경로 === '0일 급행') {
        for (const bid of bids.filter((b) => 등급(b) >= 2)) {
          const 해법 = 글(줄.우리해법) || `「${글(줄.제목)}」 돌파로 이 병목 풀기(실험 설계 전)`;
          const oid = 기회id({ bottleneck_id: bid, signal_id, 우리해법: 해법 });
          const 자리 = 실험수 < 동시실험상한;
          const 만듦 = 기회만들기({ ev: 'created', opportunity_id: oid, bottleneck_id: bid, signal_id, 우리해법: 해법, 제목: 글(줄.제목), 기원: '0일', 급행: true, 반박병행: true, 급행대기: !자리 });
          if (!만듦) continue;
          if (자리) {
            새.opportunities.push(기({ ev: 'transition', opportunity_id: oid, 부터: '관찰', 으로: '저비용 비교 실험', 경로: '0일 급행', 근거: { 수요: 등급(bid), 기술돌파: '재현 통과', 반박병행: true, TTL일: 실험TTL일 } }));
            실험수 += 1; 요약.급행실험 += 1;
          } else 요약.급행대기 += 1;
        }
      } else {
        요약.거품검증 += 1;
        if (글(줄.우리해법)) {
          for (const bid of bids) {
            기회만들기({ ev: 'created', opportunity_id: 기회id({ bottleneck_id: bid, signal_id, 우리해법: 줄.우리해법 }), bottleneck_id: bid, signal_id, 우리해법: 글(줄.우리해법), 제목: 글(줄.제목), 기원: '0일', 급행: false });
          }
        }
      }
    }

    // ④ 기회 줄(3축 자체 등록 등)
    for (const { 줄, 원천id } of 통과.filter((x) => 종류(x.줄) === '기회')) {
      const bid = 병목해석(줄.병목 ? { 병목: 줄.병목 } : 줄, 원천id);
      if (!글(줄.우리해법)) { 요약.거절.push({ 원천id, 까닭: '기회 가설에는 우리해법이 있어야 한다' }); continue; }
      const sid = 글(줄.signal_id) || null;
      기회만들기({ ev: 'created', opportunity_id: 기회id({ bottleneck_id: bid, signal_id: sid, 우리해법: 줄.우리해법 }), bottleneck_id: bid, signal_id: sid, 우리해법: 글(줄.우리해법), 제목: 글(줄.제목) || null, 기원: '등록', 급행: false });
    }

    if (!마른) for (const k of ['signals', 'bottlenecks', 'opportunities', 'policy']) tx.덧붙이기(k, 새[k]);
    // 돌려주는 사건 · 요약도 원장과 같은 정제를 거친다(--json에 원문이 새지 않게).
    return { 사건: Object.fromEntries(Object.entries(새).map(([k, 줄]) => [k, 줄.map(사건정제)])), 요약: 정제값(요약), 마른 };
  };
  if (마른) return 일(기억도구(상태폴더));
  const 결과 = 원장트랜잭션(상태폴더, 일);
  // 원장 잠금을 푼 뒤 새 사건이나 판정이 있는 회차만 포집한다.
  try {
    const 입력줄들 = Array.isArray(줄들) ? 줄들 : [];
    const { 요약 } = 결과;
    const frozenCount = 요약.동결 ?? 0, rejectedCount = 요약.거절.length, policyAlertCount = 요약.정책경보 ?? 0;
    const 처리수 = 요약.입력 - (요약.기적재건너뜀 ?? 0);
    const 차단수 = frozenCount + rejectedCount;
    const 사건있음 = Object.values(결과?.사건 || {}).some(arr => Array.isArray(arr) && arr.length > 0);
    if (!입력줄들.length || 처리수 <= 0 || (!사건있음 && !차단수 && !policyAlertCount)) return 결과;

    const stateSnapshot = {
      totalInputs: 요약.입력, newSignals: 요약.신호새로 ?? 0,
      newBottlenecks: 요약.병목새로 ?? 0, newOpportunities: 요약.기회새로 ?? 0,
    };
    // 한 줄의 병목만 거절되고 신호나 기회는 등록될 수 있어 거절 건수로만 전체 차단을 판단하지 않는다.
    const 등록있음 = 요약.신호새로 || 요약.전재묶음 || 요약.병목새로 || 요약.기회새로 || 요약.증거새로;
    let route = 'admit_active';
    if (policyAlertCount) route = policyAlertCount === 처리수 && !차단수 ? 'policy_alert' : 'mixed_batch';
    else if (차단수) route = 등록있음 || 차단수 < 처리수 ? 'mixed_batch' : 'frozen_or_rejected';
    const chosenAction = { route, frozenCount, policyAlertCount, fastTrackCount: 요약.급행실험 ?? 0, rejectedCount };
    const 원천해시 = 입력줄들.map((줄, i) => 해시(줄?.원천id ?? 줄?.id ?? `줄${i + 1}`, 64)).sort();
    const 수치 = Object.keys(요약).filter(k => Number.isFinite(요약[k])).sort().map(k => [k, 요약[k]]);
    await require('./lib/고유학습포집.js').captureDecisionTrace({
      spoolDir, source: 'shift_signal_triage', businessUnit: 'SHIFT', taskSignature: 'motif.shift_triage.verdict',
      executionLayer: 'L0_CODE', provider: 'shift-deterministic-triage', stateSnapshot,
      candidateActions: ['admit_active', 'frozen_or_rejected', 'policy_alert', 'mixed_batch'], chosenAction,
      seed: `motif:shift_triage:${날짜만(날짜)}:${해시(JSON.stringify([수치, rejectedCount, 원천해시]), 64)}`,
    });
  } catch { /* 포집 실패와 무관하게 확정된 적재 결과를 돌려준다. */ }
  return 결과;
}

function 동결판정(줄) { return 부서정의.동결판정(동결글(줄)); }
/** 줄 · 유형 → { 공식인가, 정책인가 }: 공식 확인(공식: true · 공식확인: true)된 숏폼 정책 신호만 당일 정책 경보다(검수 Astra P1 · r2 P1 #15). */
function 정책판정(줄, 유형) {
  const 공식인가 = 줄.공식 === true || 줄.공식확인 === true;
  const 본 = `${글(줄.제목)} ${글(줄.본문)}`;
  const 정책인가 = 공식인가 && (유형 === '숏폼 정책' || (숏폼플랫폼식.test(`${글(줄.플랫폼)} ${글(줄.제목)}`) && 정책주제식.test(본) && /정책|policy|가이드라인|guideline/i.test(본)));
  return { 공식인가, 정책인가 };
}

function 상태요약(상태폴더 = 기본상태폴더()) {
  const v = 뷰짓기(상태폴더);
  const 셈 = (arr, f) => arr.reduce((m, x) => { const k = f(x); m[k] = (m[k] || 0) + 1; return m; }, {});
  const 신호들 = [...v.신호.values()];
  return {
    상태폴더,
    신호: { 전체: 신호들.length, 경로별: 셈(신호들, (s) => s.경로), 꼬리표별: 셈(신호들, (s) => s.꼬리표) },
    동결: v.동결.length,
    병목: { 전체: v.병목.size, 수요별: 셈([...v.병목.values()], (b) => String(b.등급.수요)), 과업제안: v.제안.length },
    기회: { 전체: v.기회.size, 상태별: 셈([...v.기회.values()], (o) => o.상태) },
    관찰대기열: { 올림: v.대기열.올림.length, 제외: v.대기열.제외.length, 상한: v.대기열.상한 },
    정책경보: v.정책.length,
  };
}

/* ── 명령 줄 ───────────────────────────────────────────────── */

const 사용법 = `쓰는 법:
  node tools/SHIFT적재분류.js 적재 --입력 <jsonl> [--상태폴더 <dir>] [--날짜 YYYY-MM-DD] [--마른] [--공개조회] [--시뮬레이션허용] [--json]
  node tools/SHIFT적재분류.js 상태 [--상태폴더 <dir>] [--json]`;

function 깃발풀기(argv, 값깃발, 참깃발) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (값깃발.includes(a)) { if (argv[i + 1] == null) throw new 원장오류('USAGE', `${a}에 값이 없다\n${사용법}`); o[a.slice(2)] = argv[++i]; }
    else if (참깃발.includes(a)) o[a.slice(2)] = true;
    else if (a.startsWith('--')) throw new 원장오류('USAGE', `모르는 깃발: ${a}\n${사용법}`);
    else o._.push(a);
  }
  return o;
}

async function 주(argv) {
  const 명령 = argv[0];
  if (명령 === '적재') {
    const o = 깃발풀기(argv.slice(1), ['--입력', '--상태폴더', '--날짜'], ['--마른', '--json', '--공개조회', '--시뮬레이션허용']);
    if (o.날짜 && !날짜만(o.날짜)) throw new 원장오류('USAGE', `--날짜 꼴이 틀렸다: ${o.날짜}`);
    미래날짜검사(o.날짜, { 허용: !!o.시뮬레이션허용, 이름: '--날짜' });
    if (!o.입력) throw new 원장오류('USAGE', `--입력이 필요하다\n${사용법}`);
    if (!fs.existsSync(o.입력)) throw new 원장오류('USAGE', `입력 파일이 없다: ${o.입력}`);
    const 줄들 = []; let 깨짐 = 0;
    // UTF-8 BOM(\uFEFF)은 파일 앞과 각 줄 앞에서 떼고 푼다(검수 Astra r2 추가 P1 · Fable r2 P2-3: 첫 신호가 깨진 줄로 빠지지 않게).
    for (const 날줄 of fs.readFileSync(o.입력, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
      const 줄 = 날줄.replace(/^\uFEFF/, '');
      if (!줄.trim()) continue;
      try { 줄들.push(JSON.parse(줄)); } catch { 깨짐 += 1; }
    }
    const r = await 적재(줄들, {
      상태폴더: 기본상태폴더(process.env, { 상태폴더: o.상태폴더 }), 날짜: o.날짜 || 오늘KST(), 마른: !!o.마른,
      fetch: o.공개조회 ? globalThis.fetch : null,
    });
    try { await require('./lib/고유학습포집.js').flushLearningCaptures(); } catch {}
    r.요약.깨진줄 = 깨짐;
    if (o.json) console.log(JSON.stringify({ 요약: r.요약, 마른: r.마른 }, null, 2));
    else {
      const s = r.요약;
      console.log(`${r.마른 ? '[마른 실행] ' : ''}입력 ${s.입력}줄: 동결 ${s.동결} · 새 신호 ${s.신호새로} · 전재 묶음 ${s.전재묶음} · 정책 경보 ${s.정책경보} · 0일 급행 실험 ${s.급행실험}(대기 ${s.급행대기}) · 거품 검증 ${s.거품검증}`);
      console.log(`병목 새로 ${s.병목새로} · 증거 새로 ${s.증거새로}(중복 ${s.증거중복}) · 기회 새로 ${s.기회새로} · 과업 제안 ${s.과업제안}${깨짐 ? ` · 깨진 줄 ${깨짐}` : ''}`);
      for (const x of s.거절) console.log(`  거절 ${x.원천id}: ${x.까닭}`);
    }
    return 0;
  }
  if (명령 === '상태') {
    const o = 깃발풀기(argv.slice(1), ['--상태폴더'], ['--json']);
    const 폴더 = 기본상태폴더(process.env, { 상태폴더: o.상태폴더 });
    투영맞추기(폴더); // 중간에 끊긴 실행이 남긴 뒤처진 .jsonl · 뷰를 SQLite에서 다시 맞춘다
    const r = 상태요약(폴더);
    if (o.json) console.log(JSON.stringify(r, null, 2));
    else {
      console.log(`SHIFT 원장(${path.relative(process.cwd(), r.상태폴더) || '.'})`);
      console.log(`신호 ${r.신호.전체}건 ${JSON.stringify(r.신호.경로별)} · 동결 흔적 ${r.동결}건`);
      console.log(`병목 ${r.병목.전체}줄 수요별 ${JSON.stringify(r.병목.수요별)} · 과업 제안 ${r.병목.과업제안}`);
      console.log(`기회 가설 ${r.기회.전체}건 ${JSON.stringify(r.기회.상태별)}`);
      console.log(`관찰 대기열 ${r.관찰대기열.올림}/${r.관찰대기열.상한}(밀려남 ${r.관찰대기열.제외}) · 정책 경보 ${r.정책경보}건`);
    }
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
  기본상태폴더, 작업본상태폴더, 원장있는곳, 파일, 뷰파일, 누가목록, 막힌곳목록, 기본과업사전, 신호유형, 기술돌파값, 기회상태, 관찰상한, 동시실험상한, 실험TTL일,
  원장오류, 줄풀기, 해시, 오늘KST, 날짜만, 날더하기, 날차, 정규URL, 묶음키, 수요등급, 관측창, 공개조회, 이해관계자인가, 동결판정,
  줄읽기, 줄덧붙이기, json쓰기, json읽기, 잠금, 원장읽기, 뷰짓기, 뷰쓰기, 적재, 상태요약, 깃발풀기, 주,
  DB이름, 원장트랜잭션, 투영맞추기, 입력정규화, 정제값, 글정제, 요약정제, 작성자해시, 사건정제, 동결기록, 미래날짜검사,
  허용칸만, 전이근거정제, 바깥손님근거정제, 단위비용정제, 만기공개조회정제, 묶음키재계산, 이관정제, 실험결과정제, 재현근거정제, 신호중첩정제, RSI상태키, 상태값읽기, 적재기록보기,
};
