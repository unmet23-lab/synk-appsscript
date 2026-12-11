'use strict';
/**
 * SHIFT 3축 고정 벤치마크 하네스(Golden Task Suite)와 모티프 · 숏폼 기준선 채점기 — 공용 결정론 코어(2026-12-08).
 * 정본 장: docs/오리진/판/261208-SHIFT-golden-task-benchmark.md(설계지문 089c61fd7efb) · 규격: docs/오리진/SHIFT_벤치마크_규격.md
 * 근거 설계: docs/오리진/SHIFT_수집판정_설계.md 2-1 · 4-1절, docs/오리진/SYNK_모티프_파이프라인.md 0-3절.
 *
 * Node.js 내장 모듈만 쓴다(외부 npm 의존성 0). 기존 도구(tools/SHIFT적재분류.js · tools/SHIFT만기추적.js · tools/lib/부서정의.cjs ·
 * tools/lib/오리진스냅샷.cjs)는 읽기 전용 require로만 잇는다. SHIFT 원장(shift_state/)은 읽지도 쓰지도 않는다.
 *
 * 내보내는 것:
 *   과제묶음(13건) · 목록() · 배정만들기() · 블라인드봉인() · 봉인검증() · 블라인드풀기() · 초기화()
 *   재현판정() · 실험집계() · 실험판정() · 모티프0단계판정() · 모티프0채점() · 전이내보내기()
 *   보안: 심링크검사() · git추적검사() · 안전읽기JSON() · 묶음쓰기() · 개인정보검사() · 동결검사() · 가림()
 * 오류는 모두 벤치오류(코드, 글, 종료=2)로 던진다. 유효 채점이지만 관문 미달이면 던지지 않고 { 통과: false, 까닭 }을 돌려준다(CLI 종료 3).
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const 부서정의 = require('./부서정의.cjs');
const { 안전URL, 비밀꼴, 정규화JSON } = require('./오리진스냅샷.cjs');

// SHIFT만기추적.js는 SHIFT적재분류.js(원장 · SQLite 도구)를 함께 싣는다. 필요할 때만 읽기 전용으로 부른다.
let 만기모듈 = null;
let 적재모듈 = null;
const 만기 = () => (만기모듈 ||= require('../SHIFT만기추적.js'));
const 적재 = () => (적재모듈 ||= require('../SHIFT적재분류.js'));

/* ── 오류 · 가림 ───────────────────────────────────────────── */

// 비-ASCII 유니코드 이메일(예: 담당@상점.한국)도 잡는다. 도메인은 점으로 이은 글자 · 숫자 덩어리 + 글자 2자 이상 끝(「shortform@v1#…」 같은 식별자는 점 도메인이 없어 잡지 않는다).
// RFC 5322 인용 로컬파트(예: "QA 팀"@example.org, "a@b"@example.org)도 잡는다(따옴표 안 공백 · 기호 · @ · \" 이스케이프 허용, 줄바꿈 제외 1..64자).
const 이메일식 = /(?:"(?:[^"\\\r\n]|\\.){1,64}"|[\p{L}\p{N}\p{M}._%+-]+)@[\p{L}\p{N}\p{M}-]+(?:\.[\p{L}\p{N}\p{M}-]+)*\.\p{L}[\p{L}\p{M}]+/u;
const 전화식 = /(?<![\dA-Za-z])(?:01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}|\(?(?:0(?:2|[3-6][1-5]|70))\)?[-.\s]?\d{3,4}[-.\s]?\d{4}|\+\d{1,3}[-.\s]?\(?\d{1,4}\)?[-.\s]?\d{3,4}[-.\s]?\d{4})(?![\dA-Za-z])/;
const 주민번호식 = /(?<![\dA-Za-z])\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])-?[1-8]\d{6}(?![\dA-Za-z])/;
const 여권번호식 = /(?<![A-Za-z0-9])(?:[MSRGDT]\d{8}|[MSRGD]\d{3}[A-Z]\d{4})(?![A-Za-z0-9])|(?:여권|passport)\s*(?:번호|no\.?|number|#)?\s*[:：#]?\s*[A-Z0-9]{6,12}/i;
const 비자번호식 = /(?:비자|사증|visa)\s*(?:번호|no\.?|number|#)\s*[:：#]?\s*[A-Z0-9-]{6,}/i;
const 비밀대입식 = /\b(?:bearer\s+[A-Za-z0-9._~+/=-]{8,}|(?:api[_-]?key|access[_-]?token|token|secret|password|passwd|pwd)\s*[:=]\s*\S+)/i;
// 하이픈 · 밑줄 없이 이어진 영문 · 숫자 32자 이상 덩어리(둘 다 섞임): 열쇠 · 토큰 의심. 「261208-SHIFT-golden-task-benchmark」 같은 슬러그는 잡지 않는다.
// 도구가 재계산 대조하는 64자 hex 해시 칸만 형식 검증 뒤 빼 준다(접두어가 붙은 토큰은 비밀꼴이 잡는다).
const 긴토큰식 = /(?<![A-Za-z0-9])(?=[A-Za-z0-9]*\d)(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{32,}(?![A-Za-z0-9])/;
const 비밀시험 = new RegExp(비밀꼴.source);

const 개인정보꼴 = Object.freeze([
  ['이메일', 이메일식], ['전화번호', 전화식], ['주민 · 외국인등록번호', 주민번호식], ['여권번호', 여권번호식], ['비자번호', 비자번호식],
]);
const 비밀꼴들 = Object.freeze([['비밀값', 비밀시험], ['비밀값', 비밀대입식]]);

const 전역 = (re) => new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
/** 글 속 개인정보 · 비밀값을 자리표로 가린다(오류 글 · 로그에 원문이 새지 않게). */
function 가림(s) {
  let x = String(s ?? '');
  for (const [이름, re] of 개인정보꼴) x = x.replace(전역(re), `[${이름} 가림]`);
  x = x.replace(전역(비밀시험), '[비밀값 가림]').replace(전역(비밀대입식), '[비밀값 가림]').replace(전역(긴토큰식), (m) => (/^[0-9a-f]{64}$/.test(m) ? m : '[긴 토큰 가림]'));
  return x;
}

class 벤치오류 extends Error {
  constructor(코드, 글, 종료 = 2) {
    super(가림(글));
    this.name = '벤치오류';
    this.code = 코드;
    this.코드 = 코드;
    this.종료 = 종료;
  }
}
const 무효 = (까닭, 코드 = 'INVALID_BENCHMARK') => { throw new 벤치오류(코드, `무효(${코드}): ${까닭}`, 2); };

/* ── 상수 · 고정 과제 ──────────────────────────────────────── */

const 판 = 'shift-bench/v1';
const 측정일 = '2026-12-08';
const 축목록 = Object.freeze(['shortform', 'chief', 'motif0']);
const 조건목록 = Object.freeze(['c1_base', 'c2_self3', 'c3_day1', 'c4a_core', 'c4b_motif']);
const 조건이름 = Object.freeze({
  c1_base: '① 기본 AI', c2_self3: '② 본인 3줄 직접 소개', c3_day1: '③ 첫날 선언 패킷', c4a_core: '④-a 공통 필수 패킷', c4b_motif: '④-b 모티프 실행 지시 패킷',
});
/** 블라인드 쌍대 비교 필수 4쌍: [앞, 뒤, 이름] — 앞 조건의 승률을 잰다. */
const 필수쌍 = Object.freeze([
  Object.freeze(['c4b_motif', 'c2_self3', '④-b vs ②']),
  Object.freeze(['c4a_core', 'c2_self3', '④-a vs ②']),
  Object.freeze(['c4b_motif', 'c4a_core', '④-b vs ④-a']),
  Object.freeze(['c3_day1', 'c2_self3', '③ vs ②']),
]);
const 카테고리목록 = Object.freeze(['work_chief', 'routine_coach', 'warm_companion']);
const 표본유형목록 = Object.freeze(['1인사장님', '초보자', '시니어']);
/** 교차 과업 유형 → 그 유형이 유효 교차 과업이 되는 참가자 카테고리. */
const 교차유형 = Object.freeze({
  실생활격식문서: Object.freeze(['routine_coach', 'warm_companion']),
  비업무일상글: Object.freeze(['work_chief']),
});
const 평가경로 = Object.freeze(['1길_내장창', '2길_외부패킷']);
const 판정자종류 = Object.freeze(['사람', '분류기']);
const 참가자ID식 = /^P(0[1-9]|[1-9][0-9])$/;
const 판정자ID식 = /^J(0[1-9]|[1-9][0-9])$/;
const 과업ID식 = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
const hex64 = /^[0-9a-f]{64}$/;
const 조직해시식 = /^org_[0-9a-f]{16}$/;
const 기회ID식 = /^op_[0-9a-f]{12}$/;
const 시드식 = /^[A-Za-z0-9._-]{1,31}$/;

const 문턱 = Object.freeze({
  재현경과분: 2880, 개선비: 0.9, 실패율감소: 5, 실험승률: 0.5, 수정시간비율: 0.5,
  모티프: Object.freeze({ 참가자: [9, 12], 인당과업: [8, 10], 카테고리최소: 3, 풀링: 0.6, 개인과반비율: 0.8, 단조: 0.5, 첫날: 0.5, 반바넘: 0.7, 교차인당: 2, 교차전체: 18, 라틴편차: 1, 라틴전체편차: 2, 완료율: 0.8, 개인주완료율: 0.5 }),
});

/** shortform 실측 기록 칸(과업별 · 실험/대안 양쪽): 완성품총비용(USD/완성품 1편, 재생성 포함) · 총소요분(분, 재생성 · 대기 포함 전체). */
const 숏폼실측칸 = Object.freeze(['완성품총비용_실험', '완성품총비용_대안', '총소요분_실험', '총소요분_대안']);
const 숏폼실측단위 = Object.freeze({ 완성품총비용: 'USD/완성품 1편(재생성 포함)', 총소요분: '분(재생성 · 대기 포함 전체)' });
/** 기준대안판본 6칸(정본 순서). */
const 판본칸 = Object.freeze(['도구명', '요금제', '모델', '측정일', '비용단위', '재생성포함여부']);

const 판본 = Object.freeze({
  creatify: Object.freeze({ 도구명: 'Creatify', 요금제: 'Pro $55/월(월납)', 모델: 'Creatify 기본 아바타 광고 모델(2026-12-08 판)', 측정일, 비용단위: 'USD/완성품 1편(재생성 크레딧 포함)', 재생성포함여부: true }),
  heygen: Object.freeze({ 도구명: 'HeyGen', 요금제: 'Creator $29/월', 모델: 'HeyGen 기본 아바타 모델(2026-12-08 판)', 측정일, 비용단위: 'USD/완성품 1편(재생성 크레딧 포함)', 재생성포함여부: true }),
  lindy: Object.freeze({ 도구명: 'Lindy', 요금제: 'Starter $49.99/월', 모델: 'Lindy 기본 에이전트(2026-12-08 판)', 측정일, 비용단위: 'USD/완료 과업 1건(재실행 포함)', 재생성포함여부: true }),
  수동: Object.freeze({ 도구명: '수동 3도구 조합', 요금제: '추가 결제 없음(메일 · 메모 · 할 일 기존 도구)', 모델: '사람 직접 작성', 측정일, 비용단위: '분/완료 과업 1건(재작성 포함)', 재생성포함여부: true }),
  기본AI: Object.freeze({ 도구명: '기본 AI(동일 모델 · 개인화 없음)', 요금제: '참가자 기존 구독(추가 결제 없음)', 모델: '통제 메타 모델ID와 동일', 측정일, 비용단위: '분/완료 과업 1건(재생성 포함)', 재생성포함여부: true }),
});

const 과제 = (o) => Object.freeze({ ...o, 기준대안판본: 판본[o.판본키] });
/** 3축 고정 과제 13건(대표 9 + 표준 교차 4). 판본 · 요금제 · 측정일은 고정이다(바꾸면 사전등록 검증에서 거절). */
const 과제묶음 = Object.freeze([
  과제({ 과제ID: 'sf-cafe-15s', 축: 'shortform', 유형: '대표', 제목: '카페 신메뉴 15초 마스코트 홍보', 기준대안: `Creatify Pro · ${측정일} $55/월`, 판본키: 'creatify',
    설명: '가게 마스코트가 신메뉴를 소개하는 15초 세로 영상 1편. 완성품당 총비용(재생성 포함) · 소요 분 · 사람 수정 분 · 수정 0회 여부 · c2paAiLabelCompliant를 기록한다.' }),
  과제({ 과제ID: 'sf-lunch-15s', 축: 'shortform', 유형: '대표', 제목: '동네 식당 런치 15초 마스코트 홍보', 기준대안: `HeyGen Creator · ${측정일} $29/월`, 판본키: 'heygen',
    설명: '점심 정식 메뉴를 마스코트가 안내하는 15초 세로 영상 1편. 기록 칸은 sf-cafe-15s와 같다.' }),
  과제({ 과제ID: 'sf-event-15s', 축: 'shortform', 유형: '대표', 제목: '시즌 이벤트 15초 마스코트 홍보', 기준대안: `Creatify Pro · ${측정일} $55/월`, 판본키: 'creatify',
    설명: '계절 할인 · 행사 안내 15초 세로 영상 1편. 기록 칸은 sf-cafe-15s와 같다.' }),
  과제({ 과제ID: 'ch-morning-triage', 축: 'chief', 유형: '대표', 제목: '아침 점검 → 우선순위 할 일 정리', 기준대안: `Lindy Starter · ${측정일} $49.99/월`, 판본키: 'lindy',
    설명: '밤사이 들어온 알림 · 일정 · 문의를 훑어 오늘 할 일 우선순위 목록을 만든다.' }),
  과제({ 과제ID: 'ch-inquiry-draft', 축: 'chief', 유형: '대표', 제목: '고객 문의 답장 초안 + 프로젝트 전환', 기준대안: `수동 3도구 조합 · ${측정일}`, 판본키: '수동',
    설명: '고객 문의에 답장 초안을 쓰고 후속 일을 프로젝트 할 일로 옮긴다.' }),
  과제({ 과제ID: 'ch-research-brief', 축: 'chief', 유형: '대표', 제목: '경쟁사 · 공모전 요약 → 실행안 도출', 기준대안: `Lindy Starter · ${측정일} $49.99/월`, 판본키: 'lindy',
    설명: '경쟁사 소식과 공모전 공고를 요약해 이번 주 실행안 3개를 낸다.' }),
  과제({ 과제ID: 'm0-work-chief', 축: 'motif0', 유형: '대표', 카테고리: 'work_chief', 제목: '사업 참모: 견적 · 제안서 핵심 요약과 위험선 도출', 기준대안: `① 기본 AI · ${측정일}`, 판본키: '기본AI',
    설명: '견적서 · 제안서 초안의 핵심을 요약하고 놓치기 쉬운 위험선을 짚는다.' }),
  과제({ 과제ID: 'm0-routine-coach', 축: 'motif0', 유형: '대표', 카테고리: 'routine_coach', 제목: '루틴 코치: 주간 실행 루틴 재설계', 기준대안: `① 기본 AI · ${측정일}`, 판본키: '기본AI',
    설명: '지난주 실행 기록을 보고 이번 주 실행 루틴을 다시 짠다.' }),
  과제({ 과제ID: 'm0-warm-companion', 축: 'motif0', 유형: '대표', 카테고리: 'warm_companion', 제목: '일상 말벗: 고민 정리와 다음 행동 1건 제안', 기준대안: `① 기본 AI · ${측정일}`, 판본키: '기본AI',
    설명: '고민을 함께 정리하고 부담 없는 다음 행동 1건을 제안한다.' }),
  과제({ 과제ID: 'm0-cross-formal-1', 축: 'motif0', 유형: '교차', 과업유형: '실생활격식문서', 대상카테고리: 교차유형.실생활격식문서, 제목: '공식 견적서 · 제안 안내문', 기준대안: `① 기본 AI · ${측정일}`, 판본키: '기본AI',
    설명: '문체 비지정 표준 교차 과업. 본인 상황에 맞는 공식 견적서 또는 제안 안내문 1건.' }),
  과제({ 과제ID: 'm0-cross-formal-2', 축: 'motif0', 유형: '교차', 과업유형: '실생활격식문서', 대상카테고리: 교차유형.실생활격식문서, 제목: '관공서 · 병원 문의문', 기준대안: `① 기본 AI · ${측정일}`, 판본키: '기본AI',
    설명: '문체 비지정 표준 교차 과업. 관공서 또는 병원에 보내는 문의문 1건.' }),
  과제({ 과제ID: 'm0-cross-daily-1', 축: 'motif0', 유형: '교차', 과업유형: '비업무일상글', 대상카테고리: 교차유형.비업무일상글, 제목: '개인 일상 · 고민 정리 글', 기준대안: `① 기본 AI · ${측정일}`, 판본키: '기본AI',
    설명: '문체 비지정 표준 교차 과업. 업무가 아닌 개인 일상이나 고민을 정리한 글 1건.' }),
  과제({ 과제ID: 'm0-cross-daily-2', 축: 'motif0', 유형: '교차', 과업유형: '비업무일상글', 대상카테고리: 교차유형.비업무일상글, 제목: '가족 · 취미 루틴 안내문', 기준대안: `① 기본 AI · ${측정일}`, 판본키: '기본AI',
    설명: '문체 비지정 표준 교차 과업. 가족 일정이나 취미 루틴을 안내하는 글 1건.' }),
].map((t) => { const { 판본키, ...나머지 } = t; return Object.freeze(나머지); }));
const 과제표 = new Map(과제묶음.map((t) => [t.과제ID, t]));
const 축기준대안 = Object.freeze({
  shortform: `Creatify Pro $55 · HeyGen Creator $29 · ${측정일}`,
  chief: `Lindy Starter $49.99 · 수동 3도구 조합 · ${측정일}`,
  motif0: `① 기본 AI(동일 모델) · ${측정일}`,
});

/* ── 작은 도구 ─────────────────────────────────────────────── */

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const 정규해시 = (v) => sha256(정규화JSON(v));
const 객체인가 = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const 유한수 = (v) => typeof v === 'number' && Number.isFinite(v);
const 두자리 = (n) => String(n).padStart(2, '0');
const 반올림 = (x) => Math.round(x * 1e9) / 1e9;
const 복제 = (v) => JSON.parse(JSON.stringify(v));

/** 시드 결정 난수(0 이상 1 미만). 같은 시드 · 꼬리표면 같은 수열이다. */
function 시드난수(시드, 꼬리표) {
  let n = 0;
  return () => crypto.createHash('sha256').update(`${시드}|${꼬리표}|${n++}`).digest().readUInt32BE(0) / 2 ** 32;
}
function 결정섞기(배열, 시드, 꼬리표) {
  const r = 시드난수(시드, 꼬리표); const a = [...배열];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** 실행 시점 비밀 난수(crypto) 섞기: 시드와 무관하다. */
function 비밀섞기(배열) {
  const a = [...배열];
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** 실행 시점 crypto 6자 hex 라벨 n개(쓰임표 안에서 절대 겹치지 않음). 쓰임표를 넘기면 봉인 전체에서 유일하다. */
function 비밀라벨들(n, 쓰임 = new Set()) {
  const 새 = [];
  while (새.length < n) {
    const l = crypto.randomBytes(3).toString('hex');
    if (쓰임.has(l)) continue;
    쓰임.add(l); 새.push(l);
  }
  return 새;
}

/* ── PII · 비밀값 · 동결 검사 ──────────────────────────────── */

const 해시칸 = new Set(['assignmentId', 'keyHash', 'preregHash', 'sha256', 'nonce', '결과증명', '결과서명']);
const 금지칸 = new Set(['본문', '원문', '원본', '내용', 'raw', 'body', 'text', 'email', '이메일', '메일', 'phone', '전화', '전화번호', '휴대폰', '실명', '이름', 'name',
  '집주소', '여권', '여권번호', '비자', '비자번호', '주민번호', '주민등록번호', 'password', '비밀번호', 'token', 'secret', 'cookie', 'authorization', 'apikey', 'api_key']);

function 글검사(s, 이름, 자리) {
  for (const [종류, re] of 개인정보꼴) if (re.test(s)) 무효(`${이름} ${자리}: ${종류} 의심 값이 있다(값은 가림 · 개인정보는 저장하지 않는다)`, 'PII_DETECTED');
  for (const [종류, re] of 비밀꼴들) if (re.test(s)) 무효(`${이름} ${자리}: ${종류}(열쇠 · 토큰) 꼴이 있다(값은 가림)`, 'SECRET_DETECTED');
  if (!/^\s*https?:\/\//i.test(s) && 긴토큰식.test(s)) 무효(`${이름} ${자리}: 32자 이상 이어진 영문 · 숫자 덩어리(열쇠 · 토큰 의심)가 있다(값은 가림)`, 'SECRET_DETECTED');
}
/**
 * 값 전체(칸 이름 포함)를 깊이 훑어 확정 PII(이메일 · 전화번호 · 여권/비자/주민번호) · 비밀값(오리진스냅샷 비밀꼴 등) · 원문 칸을 찾으면 코드 2로 던진다.
 * 도구가 재계산 대조하는 해시 칸(assignmentId · keyHash · preregHash · sha256 · nonce = 64자 hex)과 조직해시(org_ + 16 hex)는
 * 엄격 형식 검증 뒤 범용 검사에서 뺀다(자체 해시 오탐 방지).
 */
function 개인정보검사(값, 이름 = '입력', 자리 = '$', 깊이 = 0) {
  if (깊이 > 40) 무효(`${이름}: 중첩이 너무 깊다`);
  if (Array.isArray(값)) { 값.forEach((x, i) => 개인정보검사(x, 이름, `${자리}[${i}]`, 깊이 + 1)); return; }
  if (객체인가(값)) {
    for (const [k, v] of Object.entries(값)) {
      if (금지칸.has(k) || 금지칸.has(k.toLowerCase())) 무효(`${이름} ${자리}: 원문 · 연락처 · 비밀 칸(${가림(k)})은 받지 않는다(익명 ID와 허용 칸만)`, 'PII_DETECTED');
      글검사(k, 이름, `${자리}의 칸 이름`);
      const 칸 = `${자리}.${k}`;
      if (해시칸.has(k)) { if (typeof v !== 'string' || !hex64.test(v)) 무효(`${이름} ${칸}: 64자 소문자 hex여야 한다`); continue; }
      if (k === '조직해시') { if (typeof v !== 'string' || !조직해시식.test(v)) 무효(`${이름} ${칸}: org_ + 16자 hex여야 한다`); continue; }
      개인정보검사(v, 이름, 칸, 깊이 + 1);
    }
    return;
  }
  if (typeof 값 === 'string') 글검사(값, 이름, 자리);
}
/**
 * CLI 경로 인자(--출력 · --키출력 · --입력 · --키 · --결과 · --바깥근거 · --본질잣대)와 그 절대 경로를 개인정보 · 비밀값 검사한다.
 * 경로에 이메일 · 전화번호 · 토큰 등이 있으면 PII_DETECTED/SECRET_DETECTED(종료 2). 오류 글에는 경로 원문을 넣지 않는다.
 */
// 경로 세그먼트의 소문자 40자(git SHA) · 64자(SHA-256 · assignmentId) hex 덩어리는 긴 토큰으로 보지 않는다(res-<64hex>.json · <40hex>/ 폴더 허용).
const 해시덩어리식 = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
function 경로검사(값, 이름 = '경로') {
  if (typeof 값 !== 'string') return 값;
  for (const s of [값, path.resolve(값)]) {
    // 확정 PII · 명확한 비밀 접두어는 전체 경로에서 그대로 차단한다.
    for (const [종류, re] of 개인정보꼴) if (re.test(s)) 무효(`${이름} 경로: ${종류} 의심 값이 있다(값은 가림 · 개인정보는 저장하지 않는다)`, 'PII_DETECTED');
    for (const [종류, re] of 비밀꼴들) if (re.test(s)) 무효(`${이름} 경로: ${종류}(열쇠 · 토큰) 꼴이 있다(값은 가림)`, 'SECRET_DETECTED');
    // 긴 토큰은 세그먼트 단위로 보고, 소문자 40/64자 hex 덩어리만 뺀다.
    for (const 조각 of s.split(/[\\/]/)) {
      for (const m of 조각.matchAll(전역(긴토큰식))) {
        if (!해시덩어리식.test(m[0])) 무효(`${이름} 경로: 32자 이상 이어진 영문 · 숫자 덩어리(열쇠 · 토큰 의심)가 있다(값은 가림)`, 'SECRET_DETECTED');
      }
    }
  }
  return 값;
}
/** 객체의 칸 이름이 허용 목록 안에만 있는지 본다(미허용 형제 칸은 코드 2). */
function 허용키검사(값, 허용, 이름 = '입력') {
  if (!객체인가(값)) return 값;
  for (const k of Object.keys(값)) if (!허용.includes(k)) 무효(`${이름}: 허용하지 않은 칸(${가림(k)})이 있다(허용 칸: ${허용.join(', ')})`);
  return 값;
}

// 기준대안판본의 글 칸(모델 · 도구명 · 요금제 · 비용단위)도 본다 — 「기준대안판본.모델」에 장기 하드웨어를 넣어 동결 검사를 비켜 가는 길을 막는다.
const 동결칸 = new Set(['축', '제목', '과제ID', '과업ID', '과업설명', '설명', '하네스', '요약', '실험ID', '기준대안', '모델', '도구명', '요금제', '비용단위']);
function 동결글모으기(v, 담, 깊이 = 0, 칸안 = false) {
  if (깊이 > 40) return 담;
  if (Array.isArray(v)) v.forEach((x) => 동결글모으기(x, 담, 깊이 + 1, 칸안));
  else if (객체인가(v)) for (const [k, x] of Object.entries(v)) 동결글모으기(x, 담, 깊이 + 1, 동결칸.has(k));
  else if (칸안 && typeof v === 'string') 담.push(v);
  return 담;
}
/** 등록 축 · 과제 제목 · 과제 ID · 과업 설명의 장기 하드웨어(동결 범주) 혼입을 정본 동결판정()으로 막는다(키워드 복제 없음). */
function 동결검사(값, 이름 = '입력') {
  const 글들 = typeof 값 === 'string' ? [값] : Array.isArray(값) && 값.every((x) => typeof x === 'string') ? 값 : 동결글모으기(값, []);
  if (!글들.length) return;
  const r = 부서정의.동결판정(글들);
  if (r.동결) 무효(`${이름}: 동결 범주(${r.범주}) 혼입 — 「${r.근거}」. 장기 하드웨어 과제는 벤치마크에 넣지 않는다`, 'FROZEN_CATEGORY');
}

/* ── 경로 보안: 구간별 lstat · git 추적 경로 ──────────────── */

const 윈도 = process.platform === 'win32';
const 경로키 = (p) => (윈도 ? path.resolve(p).toLowerCase() : path.resolve(p));
/** 자식이 부모와 같거나 그 아래인가. 상위 이동은 「..」 세그먼트 단위로만 본다(「..key.json」 같은 자식 이름을 상위로 오인하지 않는다). */
function 아래인가(부모, 자식) {
  const r = path.relative(부모, 자식);
  if (r === '') return true;
  if (path.isAbsolute(r)) return false;
  return r !== '..' && !r.startsWith(`..${path.sep}`) && !r.startsWith('../');
}
/**
 * 실경로 정규화: 디스크에 있는 가장 깊은 조상에 realpath(가능하면 native — Windows 8.3 단축 이름 · 별칭 풀이)를 적용하고
 * 아직 없는 나머지 세그먼트를 이어 붙인다(Windows는 소문자). 경로 문자열이 달라도 같은 디렉터리면 같은 값이 된다.
 */
function 실경로정규화(p) {
  const r = 실경로(p);
  return 윈도 ? r.toLowerCase() : r;
}
/**
 * 대소문자를 보존하는 실경로: 디스크에 있는 가장 깊은 조상에 realpath.native(Windows 8.3 단축 이름 → 긴 이름)를 적용하고
 * 아직 없는 나머지 세그먼트를 이어 붙인다. 락 파일 · 기본 키 경로처럼 실제로 만들 파일 이름에 쓴다(8.3 · 긴 이름이 같은 파일이 된다).
 */
function 실경로(p) {
  const abs = path.resolve(p);
  const 꼬리 = [];
  let d = abs;
  for (;;) {
    let 실 = null;
    try { 실 = (fs.realpathSync.native || fs.realpathSync)(d); } catch { try { 실 = fs.realpathSync(d); } catch { /* 없음 */ } }
    if (실 != null) return path.join(실, ...꼬리.reverse());
    const 위 = path.dirname(d);
    if (위 === d) return abs;
    꼬리.push(path.basename(d)); d = 위;
  }
}
/** OS 임시 루트(os.tmpdir()와 그 realpath): 그 아래만 호출자 제어 구간으로 본다(Windows 8.3 · macOS /var → /private/var 오탐 방지). */
function 신뢰루트들() {
  const 후보 = [os.tmpdir()];
  try { 후보.push(fs.realpathSync(os.tmpdir())); } catch { /* 없음 */ }
  try { 후보.push(fs.realpathSync.native(os.tmpdir())); } catch { /* 없음 */ }
  return [...new Set(후보.map((p) => path.resolve(p)))];
}
/**
 * 경로의 각 구간(신뢰 임시 루트 아래, 아니면 드라이브 · 파일시스템 뿌리 아래)을 fs.lstatSync로 보아
 * 심볼릭 링크 · Windows 접합점이 하나라도 있으면 SYMLINK_REJECTED(종료 2). 아직 없는 구간에서 멈춘다. 절대 경로를 돌려준다.
 */
function 심링크검사(대상, 이름 = '경로') {
  if (typeof 대상 !== 'string' || !대상.trim()) 무효(`${이름}이 비었다`, 'USAGE');
  if (대상.includes('\0')) 무효(`${이름}에 NUL 문자가 있다`, 'USAGE');
  const abs = path.resolve(대상);
  let 시작 = path.parse(abs).root;
  for (const 루트 of 신뢰루트들()) if (아래인가(루트, abs) && 루트.length > 시작.length) 시작 = 루트;
  const rel = path.relative(시작, abs);
  let 지금 = 시작;
  for (const 조각 of rel ? rel.split(path.sep) : []) {
    지금 = path.join(지금, 조각);
    let st;
    try { st = fs.lstatSync(지금); } catch (e) {
      if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return abs;
      무효(`${이름} 구간을 볼 수 없다(${e.code})`, 'INVALID_PATH');
    }
    if (st.isSymbolicLink()) 무효(`${이름}의 경로 구간 「${조각}」이 심볼릭 링크 · 접합점이다(따라가지 않는다)`, 'SYMLINK_REJECTED');
  }
  return abs;
}

const 작업트리캐시 = new Map(); // 폴더 → rev-parse 결과(한 실행 안에서만)
const git환경 = () => { const e = { ...process.env }; for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_CEILING_DIRECTORIES']) delete e[k]; return e; };

function 있는조상(abs) {
  let d = abs;
  for (;;) {
    try { if (fs.statSync(d).isDirectory()) return d; } catch { /* 아직 없음 */ }
    const p = path.dirname(d);
    if (p === d) return null;
    d = p;
  }
}
/** 루트까지 올라가며 .git(파일 · 디렉터리 · 깨진 링크 무엇이든) 이 있는 첫 조상을 찾는다. 볼 수 없는 구간은 있다고 본다(안전 측). */
function 점git조상(d) {
  for (let x = path.resolve(d); ; x = path.dirname(x)) {
    try { fs.lstatSync(path.join(x, '.git')); return x; } catch (e) {
      if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') return x;
    }
    if (path.dirname(x) === x) return null;
  }
}
/**
 * git 작업 트리 Fail-Closed 검사.
 *   ① 루트까지 .git 조상이 하나도 없으면 저장소 밖 → 허용.
 *   ② .git 조상이 있으면 반드시 git rev-parse --show-toplevel 과 git check-ignore 가 모두 정상 동작해야 하고, check-ignore 가 「무시 대상」(종료 0)일 때만 허용.
 *      git 을 못 돌리거나 · rev-parse 가 실패(소유권 safe.directory 오류 · 깨진 .git 등)하거나 · check-ignore 가 1/오류면 안전 측 GIT_TRACKED_PATH(종료 2).
 */
function git추적검사(대상, 이름 = '쓰기 대상') {
  const abs = path.resolve(대상);
  if (abs.split(path.sep).some((c) => c.toLowerCase() === '.git')) 무효(`${이름}이 .git 안이다`, 'GIT_TRACKED_PATH');
  const d = 있는조상(path.dirname(abs)) || 있는조상(abs);
  if (!d) return abs;
  if (!점git조상(d)) return abs; // .git 조상이 아예 없다 = 저장소 밖
  const 옵 = { encoding: 'utf8', windowsHide: true, timeout: 20000, env: git환경() };
  const 캐시키 = 경로키(d);
  let top = 작업트리캐시.get(캐시키);
  if (!top) { const r = spawnSync('git', ['-C', d, 'rev-parse', '--show-toplevel'], 옵); top = { error: r.error, status: r.status }; if (!r.error) 작업트리캐시.set(캐시키, top); }
  if (top.error || top.status !== 0) 무효(`${이름}: .git 조상이 있는데 git 작업 트리를 확인할 수 없다(git 실행 실패 · 소유권 · 깨진 .git). 안전 측 거절 — 저장소 밖 임시 폴더를 쓴다`, 'GIT_TRACKED_PATH');
  const ci = spawnSync('git', ['-C', d, 'check-ignore', '-q', '--', abs], 옵);
  if (!ci.error && ci.status === 0) return abs; // gitignore 대상
  무효(`${이름}이 git 작업 트리 안의 추적 가능 경로다(평가 시트 · blind-key.json이 공개 저장소에 커밋될 수 있다). 저장소 밖 임시 폴더를 쓴다`, 'GIT_TRACKED_PATH');
  return abs;
}

/** JSON 입력 읽기: 구간별 심볼릭 링크 거절 · 보통 파일만 · 8MB 상한 · BOM 제거. */
function 안전읽기JSON(경로, 이름 = '입력') {
  경로검사(경로, 이름);
  const abs = 심링크검사(경로, 이름);
  let st;
  try { st = fs.lstatSync(abs); } catch { 무효(`${이름} 파일이 없다`); }
  if (st.isSymbolicLink()) 무효(`${이름}이 심볼릭 링크다`, 'SYMLINK_REJECTED');
  if (!st.isFile()) 무효(`${이름}은 보통 파일이어야 한다`);
  if (st.size > 8 * 1024 * 1024) 무효(`${이름}이 8MB를 넘는다`);
  const 깃 = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
  const fd = fs.openSync(abs, 깃);
  let 글;
  try { 글 = fs.readFileSync(fd, 'utf8'); } finally { fs.closeSync(fd); }
  try { return JSON.parse(글.replace(/^\uFEFF/, '')); } catch { return 무효(`${이름}이 올바른 JSON이 아니다`); }
}

/* ── 전용 안전 쓰기: 배타 생성 · 이중 락 · 백업 복구 ─────── */

const 잠깐 = (ms) => { if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };
function 없는것만지우기(p) { try { fs.unlinkSync(p); } catch { /* 이미 없음 */ } }
const 비밀모드 = 0o600;
const 보통모드 = 0o666;
const 예약꼬리식 = /\.(write\.lock|tmp|bak)$/i;

/**
 * 배타 생성(openSync 'wx', mode) 직후 · 쓰기 전에 롤백 목록(만듦)에 먼저 등록하고 try/finally로 닫는다.
 * 그래서 생성 뒤 쓰기 도중(디스크 부족 · 주입 실패) 실패해도 조각 파일이 롤백 목록에 있어 지워진다.
 * 비밀(blind-key 계열)은 mode 0o600 으로 만들고 POSIX에서는 fchmod로 umask와 무관하게 0o600을 보장한다.
 */
function 배타생성쓰기(p, 글, { 비밀 = false, 만듦, 훅 = null, 단계 = '생성후', 순번 = 0, 이름 = null }) {
  if (비밀 && 윈도) { 윈도비밀생성쓰기(p, 글, { 만듦, 훅, 단계, 순번, 이름 }); return; }
  const fd = fs.openSync(p, 'wx', 비밀 ? 비밀모드 : 보통모드);
  만듦.push(p);
  try {
    if (비밀) fs.fchmodSync(fd, 비밀모드);
    if (훅) 훅(단계, 순번, 이름);
    fs.writeFileSync(fd, 글);
  } finally { fs.closeSync(fd); }
}

/*
 * Windows 비밀 파일(본 파일 · 임시본 · 백업본): 파일이 처음 생기는 순간부터 현재 사용자 SID 단독 ACL이어야 한다(타 계정 읽기 핸들 창 0).
 *   ① 최종 경로의 부모 아래 빈 격리 폴더(.synk-key-stage-XXXXXX)를 mkdtemp로 만든다.
 *   ② 파일을 만들기 전에 그 빈 폴더에 icacls /inheritance:r /grant:r *<SID>:(OI)(CI)F — 상속 ACE가 SID 단독 F뿐이다(실패하면 폴더를 지우고 WRITE_FAILED).
 *   ③ 격리 폴더 안에 파일을 wx로 만들고(생성 순간 상속 ACL = SID 단독) 내용을 쓰고 fsync · close한다.
 *   ④ 그 파일 자체에도 icacls /inheritance:r /grant:r *<SID>:F로 명시 ACL을 고정한다(보호 DACL — 옮긴 뒤 새 부모 상속을 받지 않는다).
 *   ⑤ 최종 경로에 빈 자리표를 wx로 먼저 잡아(배타성 · 롤백 등록) 그 위로 같은 볼륨 renameSync — Windows rename은 파일의 명시 DACL을 그대로 둔다.
 *   ⑥ 빈 격리 폴더를 지운다. 어느 단계든 실패하면 격리 폴더 안 파일 · 폴더와 자리표를 지우고 던진다.
 */
// PATH 앞쪽의 다른 whoami · icacls(예: Git for Windows의 coreutils whoami)가 잡히지 않게 시스템 폴더의 실행 파일을 절대 경로로 부른다.
const 시스템실행 = (이름) => (윈도 ? path.join(process.env.SystemRoot || process.env.windir || 'C:\\Windows', 'System32', `${이름}.exe`) : 이름);
let icacls명령 = 시스템실행('icacls');
let whoami명령 = 시스템실행('whoami');
let 현재SID캐시 = null;
/** 현재 사용자 SID(S-1-…). whoami가 실패하거나 SID를 못 얻으면 USERNAME으로 물러서지 않고 WRITE_FAILED(종료 2)로 멈춘다. */
function 현재SID() {
  if (현재SID캐시) return 현재SID캐시;
  const r = spawnSync(whoami명령, ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
  const m = !r.error && r.status === 0 ? /S-1-\d+(?:-\d+)+/.exec(r.stdout || '') : null;
  if (!m) 무효(`Windows 현재 사용자 SID를 알 수 없어(whoami ${r.error ? r.error.code || r.error.message : `종료 ${r.status}`}) 비밀 파일 권한을 잠글 수 없다 — 사용자 이름으로 물러서지 않는다`, 'WRITE_FAILED');
  현재SID캐시 = m[0];
  return 현재SID캐시;
}
function icacls실행(대상, 부여, 이름) {
  const r = spawnSync(icacls명령, [대상, '/inheritance:r', '/grant:r', 부여], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
  if (r.error || r.status !== 0) 무효(`비밀 파일(${이름}) 권한을 현재 사용자 전용으로 잠그지 못해 만든 것을 지웠다(icacls ${r.error ? r.error.code || r.error.message : `종료 ${r.status}`}) — 공유 폴더 ACL 상속으로 평가자가 키를 읽는 사고 차단`, 'WRITE_FAILED');
}
const 격리접두어 = '.synk-key-stage-';
function 윈도비밀생성쓰기(p, 글, { 만듦, 훅, 단계, 순번, 이름 }) {
  const sid = 현재SID();
  const 부모 = path.dirname(p);
  const 격리 = fs.mkdtempSync(path.join(부모, 격리접두어));
  const 안 = path.join(격리, path.basename(p));
  let 옮김 = false;
  try {
    // 격리 폴더 안 실제 경로도 파일을 만들기 전에 git 추적 검사를 따로 거친다. 최종 경로가 무시 대상이어도(예: .gitignore가 /run* 만 무시)
    // .synk-key-stage-XXXXXX/run.blind-key.json은 추적 가능 경로라 쓰는 사이 git add로 스테이징될 수 있다 → 안전 측 GIT_TRACKED_PATH.
    git추적검사(안, `비밀 파일(${path.basename(p)})의 격리 폴더 경로`);
    icacls실행(격리, `*${sid}:(OI)(CI)F`, path.basename(p));
    const fd = fs.openSync(안, 'wx', 비밀모드);
    try {
      if (훅) 훅(단계, 순번, 이름);
      fs.writeFileSync(fd, 글);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    icacls실행(안, `*${sid}:F`, path.basename(p));
    // 최종 자리 배타 확보(빈 자리표, 내용 없음) → 롤백 목록 등록 → 잠긴 파일을 그 위로 rename(같은 볼륨, DACL 유지).
    fs.closeSync(fs.openSync(p, 'wx', 비밀모드));
    만듦.push(p);
    fs.renameSync(안, p);
    옮김 = true;
  } finally {
    if (!옮김) 없는것만지우기(안);
    try { fs.rmdirSync(격리); } catch (e) { if (e.code !== 'ENOENT') { /* 비지 않음 — 아래에서 강제 정리 */ fs.rmSync(격리, { recursive: true, force: true }); } }
  }
}
/** 시험 전용: icacls 명령 이름을 바꿔 실패를 주입한다(돌려주는 값은 이전 이름). */
function 시험용권한명령바꾸기(이름) { const 전 = icacls명령; icacls명령 = 이름; return 전; }
/** 시험 전용: whoami 명령 이름을 바꿔 SID 조회 실패를 주입한다(캐시를 비운다. 돌려주는 값은 이전 이름). */
function 시험용사용자명령바꾸기(이름) { const 전 = whoami명령; whoami명령 = 이름; 현재SID캐시 = null; return 전; }

/**
 * 락 경로들(<기준>.write.lock)을 정규화 → (Windows 대소문자 무시) 중복 제거 → 사전순 정렬 → 하나씩 wx 배타 생성.
 * 뒤 락에서 실패하면 이미 잡은 락을 즉시 역순 unlink하고 LOCKED(종료 2). 잡은 락 경로 배열(획득 순)을 돌려준다.
 */
function 락경로들(기준들) {
  const 표 = new Map();
  // 기존 최하위 조상까지 realpath.native로 풀어 Windows 8.3 단축 경로와 긴 이름 경로가 항상 같은 락 파일을 쓴다.
  for (const b of 기준들) { const p = path.resolve(`${실경로(b)}.write.lock`); 표.set(경로키(p), p); }
  return [...표.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, p]) => p);
}
function 락잡기(기준들, 훅 = null) {
  const 락들 = 락경로들(기준들);
  for (const p of 락들) { 심링크검사(p, '쓰기 락'); git추적검사(p, '쓰기 락'); }
  const 잡음 = [];
  락들.forEach((p, i) => {
    try {
      fs.mkdirSync(path.dirname(p), { recursive: true });
      심링크검사(p, '쓰기 락');
      배타생성쓰기(p, JSON.stringify({ pid: process.pid, 시각: new Date().toISOString() }), { 만듦: 잡음, 훅, 단계: '락생성후', 순번: i, 이름: path.basename(p) });
    } catch (e) {
      for (const q of [...잡음].reverse()) 없는것만지우기(q);
      if (e instanceof 벤치오류) throw e;
      if (e && e.code === 'EEXIST') 무효(`다른 실행이 같은 출력 폴더나 같은 키 파일을 쓰는 중이다(락 ${path.basename(p)}: EEXIST). 강제 종료로 남은 락이면 다른 실행이 없는지 확인한 뒤 손으로 지운다`, 'LOCKED');
      무효(`쓰기 락을 만들지 못했다(락 ${path.basename(p)}: ${e.code || e.message}). 이번에 잡은 락은 모두 풀었다`, e && e.code ? 'LOCKED' : 'WRITE_FAILED');
    }
  });
  return 잡음;
}
/** 락 해제: ENOENT(이미 없음)만 넘기고 EACCES · EBUSY 등은 삼키지 않고 WRITE_FAILED(종료 2)로 알린다(남은 락이 다음 실행을 LOCKED로 막는다). */
function 락풀기(잡음) {
  const 실패 = [];
  for (const p of [...잡음].reverse()) { try { fs.unlinkSync(p); } catch (e) { if (e.code !== 'ENOENT') 실패.push(`${path.basename(p)}: ${e.code || e.message}`); } }
  if (실패.length) 무효(`쓰기 락을 지우지 못했다(${실패.join(', ')}). 다른 실행이 없는지 확인한 뒤 락 파일을 손으로 지운다`, 'WRITE_FAILED');
}

/** 처음 없는 조상부터 만들어진 폴더 목록(롤백 때 비었으면 지운다). 파일 아래 경로 등 OS 오류는 INVALID_PATH(종료 2)로 바꾼다. */
function 폴더만들기(dir, 만든폴더) {
  const 없는것 = [];
  try {
    for (let d = path.resolve(dir); !fs.existsSync(d); d = path.dirname(d)) { 없는것.push(d); if (path.dirname(d) === d) break; }
    fs.mkdirSync(dir, { recursive: true });
  } catch (e) {
    if (e instanceof 벤치오류) throw e;
    무효(`폴더를 만들 수 없다(${e.code || e.message}) — 기존 일반 파일 아래 경로이거나 권한이 없다`, 'INVALID_PATH');
  }
  for (const d of 없는것.reverse()) 만든폴더.push(d);
  심링크검사(dir, '출력 폴더');
}
function 빈폴더치우기(만든폴더) {
  for (const d of [...만든폴더].reverse()) { try { fs.rmdirSync(d); } catch { /* 비지 않음 */ } }
}

/**
 * 이번 묶음이 만질 모든 경로(대상 · 락 · 임시 · 백업)가 서로 겹치지 않는지 본다(Windows 대소문자 무시).
 * 같은 경로 · 한 경로가 다른 경로의 조상 · 락/임시/백업이 락 기준(출력 폴더 · 키)과 같거나 그 조상이면 USAGE(종료 2).
 * (예: --키출력 <출력폴더>.write.lock → 키 대상이 폴더 락과 겹쳐 마지막 락 해제가 키를 지우는 사고 차단)
 */
function 경로충돌검사(목록, 락들, 기준) {
  const 전부 = [
    ...목록.map((t) => [t.경로, t.이름]), ...락들.map((p) => [p, '쓰기 락']),
    ...목록.flatMap((t) => (t.임시 ? [[t.임시, `${t.이름} 임시본`], [t.백업, `${t.이름} 백업본`]] : [])),
  ];
  const 본 = new Map();
  for (const [p, 이름] of 전부) {
    const k = 실경로정규화(p);
    if (본.has(k)) 무효(`${이름} 경로가 ${본.get(k)} 경로와 겹친다(출력 · 키 · 락 · 임시 · 백업 경로는 서로 달라야 한다)`, 'USAGE');
    본.set(k, 이름);
  }
  const 키목 = 전부.map(([p, 이름]) => [실경로정규화(p), 이름]);
  for (const [a, an] of 키목) for (const [b, bn] of 키목) if (a !== b && 아래인가(a, b)) 무효(`${bn} 경로가 ${an} 경로 아래에 놓인다(파일 경로끼리 겹침)`, 'USAGE');
  const 부속 = [...락들.map((p) => [p, '쓰기 락']), ...목록.flatMap((t) => (t.임시 ? [[t.임시, '임시본'], [t.백업, '백업본']] : []))];
  for (const b of 기준) for (const [p, 이름] of 부속) if (아래인가(실경로정규화(p), 실경로정규화(b))) 무효(`${이름} 경로가 락 기준 경로(출력 폴더 · 키 파일)와 겹친다`, 'USAGE');
}

/**
 * 여러 파일을 한 묶음으로 안전하게 쓴다.
 *   대상들: [{ 경로, 값(JSON으로 씀), 이름, 비밀? }]   락기준들: 락을 걸 기준 경로(<기준>.write.lock)
 *   비밀: true 인 대상(blind-key.json)은 본 파일 · 임시본 · 백업본 모두 mode 0o600(POSIX는 fchmod 병행), Windows는 빈 격리 폴더 선 ACL 고정 → 생성 → 쓰기 → rename(윈도비밀생성쓰기).
 *   기본(덮어쓰기 false): 하나라도 있으면 ALREADY_EXISTS(종료 2). 차례로 wx 배타 생성, 중간 실패 시 이번에 만든 파일 · 폴더를 지운다.
 *   덮어쓰기: 임시 파일(wx)을 모두 먼저 준비 → 기존 파일 백업(wx 배타 생성) → 차례로 rename 교체.
 *             임시본 · 백업본 경로도 생성 전에 심볼릭 링크 · git 추적 검사를 모두 통과해야 한다.
 *             중간 실패 시 남은 임시 삭제 + 이미 교체된 파일은 백업으로 원상 복구(새로 생긴 파일은 삭제) → 기존 파일 해시 보존.
 *   락은 항상 잡고(동시 실행 직렬화) 끝나면 획득 역순으로 푼다.
 *   훅(시험 전용): 훅(단계, 순번, 이름) — '락생성후' · '락획득' · '쓰기전' · '생성후' · '임시생성후' · '백업생성후' · '교체전'. 던지면 그 자리에서 실패를 주입한다.
 */
function 묶음쓰기(대상들, { 덮어쓰기 = false, 락기준들 = null, 훅 = null } = {}) {
  const 꼬리 = 덮어쓰기 ? `${process.pid}-${crypto.randomBytes(4).toString('hex')}` : null;
  const 목록 = 대상들.map((t) => {
    경로검사(t.경로, t.이름 || '쓰기 대상');
    const 경로 = path.resolve(t.경로);
    return { ...t, 경로, 비밀: !!t.비밀, 글: `${JSON.stringify(t.값, null, 2)}\n`, ...(꼬리 ? { 임시: `${경로}.${꼬리}.tmp`, 백업: `${경로}.${꼬리}.bak` } : {}) };
  });
  const 기준 = (락기준들 || 목록.map((t) => t.경로)).map((b) => path.resolve(b));
  const 락들 = 락경로들(기준);
  경로충돌검사(목록, 락들, 기준);
  for (const t of 목록) {
    심링크검사(t.경로, t.이름); git추적검사(t.경로, t.이름);
    if (t.임시) { 심링크검사(t.임시, `${t.이름} 임시본`); git추적검사(t.임시, `${t.이름} 임시본`); 심링크검사(t.백업, `${t.이름} 백업본`); git추적검사(t.백업, `${t.이름} 백업본`); }
    // Windows 비밀 파일은 부모 아래 격리 폴더(.synk-key-stage-XXXXXX)를 거쳐 쓰므로 그 안 경로도 무엇이든 만들기 전에 검사한다
    // (실제 격리 폴더 이름으로 윈도비밀생성쓰기가 한 번 더 본다).
    if (t.비밀 && 윈도) for (const p of [t.경로, t.임시, t.백업].filter(Boolean)) git추적검사(path.join(path.dirname(p), `${격리접두어}XXXXXX`, path.basename(p)), `${t.이름} 격리 폴더 경로`);
  }
  // 락 파일이 놓일 부모 폴더만 락 전에 만든다. 대상 폴더(출력 폴더 등)는 락을 쥔 뒤에만 만들고, 실패하면 락을 쥔 채로 치운다
  // (락에서 진 실행이 이긴 실행의 빈 출력 폴더를 지우는 경합 차단). 락 부모는 락 파일이 남아 있으면 비지 않아 rmdir되지 않는다.
  const 락부모 = [];
  let 잡음 = [];
  try {
    for (const d of new Set(기준.map((b) => path.dirname(b)))) 폴더만들기(d, 락부모);
    잡음 = 락잡기(기준, 훅);
  } catch (e) { 빈폴더치우기(락부모); throw e; }
  const 만든폴더 = [];
  let 끝남 = false;
  try {
    for (const d of new Set(목록.map((t) => path.dirname(t.경로)))) 폴더만들기(d, 만든폴더);
    if (훅) 훅('락획득', 0, null);
    for (const t of 목록) {
      심링크검사(t.경로, t.이름);
      let st = null;
      try { st = fs.lstatSync(t.경로); } catch { /* 없음 */ }
      if (st && st.isSymbolicLink()) 무효(`${t.이름}이 심볼릭 링크다`, 'SYMLINK_REJECTED');
      if (st && !st.isFile()) 무효(`${t.이름} 자리에 파일이 아닌 것이 있다`);
      if (st && !덮어쓰기) 무효(`${t.이름}이 이미 있다(덮어쓰려면 --덮어쓰기): ${path.basename(t.경로)}`, 'ALREADY_EXISTS');
      t.있었음 = !!st;
    }
    if (!덮어쓰기) {
      const 만듦 = [];
      try {
        목록.forEach((t, i) => {
          if (훅) 훅('쓰기전', i, t.이름);
          배타생성쓰기(t.경로, t.글, { 비밀: t.비밀, 만듦, 훅, 단계: '생성후', 순번: i, 이름: t.이름 });
        });
        끝남 = true;
      } catch (e) {
        for (const p of 만듦.reverse()) 없는것만지우기(p);
        빈폴더치우기(만든폴더);
        if (e instanceof 벤치오류) throw e;
        무효(`쓰기 중간 실패로 이번에 만든 파일을 모두 지웠다(${e.code || e.message})`, e.code === 'EEXIST' ? 'ALREADY_EXISTS' : 'WRITE_FAILED');
      }
      return 목록.map((t) => t.경로);
    }
    const 임시들 = []; const 백업들 = new Map(); const 백업조각 = []; const 교체됨 = [];
    try {
      목록.forEach((t, i) => {
        배타생성쓰기(t.임시, t.글, { 비밀: t.비밀, 만듦: 임시들, 훅, 단계: '임시생성후', 순번: i, 이름: t.이름 });
      });
      목록.forEach((t, i) => {
        if (!t.있었음) return;
        // 백업도 wx 배타 생성(비밀이면 0o600) — copyFileSync의 원본 권한 복사에 기대지 않는다.
        배타생성쓰기(t.백업, fs.readFileSync(t.경로), { 비밀: t.비밀, 만듦: 백업조각, 훅, 단계: '백업생성후', 순번: i, 이름: t.이름 });
        백업들.set(t.경로, t.백업);
      });
      목록.forEach((t, i) => {
        if (훅) 훅('교체전', i, t.이름);
        fs.renameSync(t.임시, t.경로);
        교체됨.push(t);
        if (t.비밀 && !윈도) fs.chmodSync(t.경로, 비밀모드);
      });
    } catch (e) {
      for (const p of 임시들) 없는것만지우기(p);
      const 복구실패 = [];
      for (const t of [...교체됨].reverse()) {
        try {
          const bak = 백업들.get(t.경로);
          if (bak) { fs.renameSync(bak, t.경로); 백업들.delete(t.경로); } else fs.unlinkSync(t.경로);
        } catch { 복구실패.push(path.basename(t.경로)); }
      }
      if (!복구실패.length) for (const bak of 백업조각) 없는것만지우기(bak);
      빈폴더치우기(만든폴더);
      if (복구실패.length) 무효(`덮어쓰기 중간 실패 뒤 복구도 일부 실패했다(${복구실패.join(', ')}). 같은 폴더의 *.bak 백업으로 손 복구가 필요하다`, 'WRITE_FAILED');
      if (e instanceof 벤치오류) throw e;
      무효(`덮어쓰기 중간 실패: 임시 파일을 지우고 이미 교체된 파일을 백업에서 원상 복구했다(${e.code || e.message})`, 'WRITE_FAILED');
    }
    for (const bak of 백업조각) 없는것만지우기(bak);
    끝남 = true;
    return 목록.map((t) => t.경로);
  } finally {
    if (!끝남) 빈폴더치우기(만든폴더);
    try { 락풀기(잡음); } catch (e) { if (끝남) throw e; /* 이미 다른 실패를 알리는 중 */ }
    if (!끝남) 빈폴더치우기(락부모);
  }
}

/* ── 목록 ──────────────────────────────────────────────────── */

function 목록() {
  const 축별 = Object.fromEntries(축목록.map((a) => [a, 과제묶음.filter((t) => t.축 === a).map((t) => t.과제ID)]));
  return { 판, 측정일, 과제수: 과제묶음.length, 대표: 과제묶음.filter((t) => t.유형 === '대표').length, 교차: 과제묶음.filter((t) => t.유형 === '교차').length, 축: 축별, 축기준대안, 과제: 복제(과제묶음) };
}

/* ── 배정 · 사전등록 · 블라인드 봉인 ──────────────────────── */

/** motif0 인당 슬롯 산술: 실제 = ceil(K/2), 교차 = 2(카테고리 일치, 항상), 대표 = K - ceil(K/2) - 2. */
function 슬롯산술(K) {
  const 실제 = Math.ceil(K / 2);
  return { 실제, 교차: 2, 대표: K - 실제 - 2 };
}
function 사전등록봉인(본문) {
  const x = 복제(본문);
  delete x.sha256;
  return { ...x, sha256: 정규해시(x) };
}
/** 사전등록 계획 지문: 실행마다 다른 등록ID · sha256을 뺀 본문 해시(같은 시드 = 같은 assignmentId). */
const 계획지문 = (사전등록) => { const x = 복제(사전등록); delete x.sha256; delete x.등록ID; return 정규해시(x); };
const assignmentId계산 = ({ 축, 사전등록, 시드, 배정 }) => 정규해시({ 판, 축, 계획지문: 계획지문(사전등록), 시드, 배정 });
const 등록ID식 = /^reg_[0-9a-f]{12}$/;

/**
 * 재현용 배정(시드 결정론) + 사전등록. 블라인드 좌우 · 라벨은 여기서 만들지 않는다(블라인드봉인이 실행 시점 crypto로 만든다).
 * → { 축, 시드, 사전등록, 배정, assignmentId }
 */
/**
 * motif0 카테고리 배분 { work_chief, routine_coach, warm_companion } 검사: 세 카테고리 모두 3명 이상 정수 · 합 = 참가자 수.
 * null이면 기본 균등 순환(i mod 3)이다. 정본 칸 순서로 돌려준다.
 */
function 카테고리배분정규화(v, N) {
  if (v == null) return null;
  if (!객체인가(v)) 무효('--카테고리배분은 { work_chief, routine_coach, warm_companion } 정수 배분이다(예: work_chief:3,routine_coach:4,warm_companion:3)', 'USAGE');
  for (const k of Object.keys(v)) if (!카테고리목록.includes(k)) 무효(`--카테고리배분에 모르는 카테고리: ${k}`, 'USAGE');
  const r = {};
  for (const c of 카테고리목록) {
    if (!Number.isInteger(v[c]) || v[c] < 문턱.모티프.카테고리최소) 무효(`--카테고리배분 ${c}는 ${문턱.모티프.카테고리최소} 이상 정수다(받은 값: ${v[c]})`, 'USAGE');
    r[c] = v[c];
  }
  const 합 = 카테고리목록.reduce((a, c) => a + r[c], 0);
  if (합 !== N) 무효(`--카테고리배분 합(${합})이 참가자 수(${N})와 다르다`, 'USAGE');
  return r;
}
/** 참가자 순번별 카테고리: 배분이 없으면 i mod 3 순환, 있으면 남은 인원이 있는 카테고리만 차례로 도는 결정론 순환(3 · 4 · 3 → wc rc wa wc rc wa wc rc wa rc). */
function 카테고리열(N, 배분) {
  if (!배분) return Array.from({ length: N }, (_, i) => 카테고리목록[i % 3]);
  const 열 = []; const 남 = { ...배분 };
  while (열.length < N) for (const c of 카테고리목록) if (남[c] > 0 && 열.length < N) { 열.push(c); 남[c] -= 1; }
  return 열;
}

function 배정만들기({ 축, 참가자수 = null, 과업수 = null, 시드 = null, 등록ID = null, 기회 = null, 카테고리배분 = null } = {}) {
  const 등록 = 등록ID || `reg_${crypto.randomBytes(6).toString('hex')}`;
  if (!등록ID식.test(등록)) 무효('등록ID는 reg_ + 12자 hex다', 'USAGE');
  if (!축목록.includes(축)) 무효(`--축은 ${축목록.join(' | ')} 가운데 하나다`, 'USAGE');
  // 기회 바인딩(shortform · chief 전용): 사전등록 · manifest · 시트 · 결과증명에 실려 다른 기회의 전이 근거로 쓰지 못하게 한다.
  if (기회 != null) {
    if (축 === 'motif0') 무효('--기회는 shortform · chief 축 전용이다(motif0은 전이 근거를 내지 않는다)', 'USAGE');
    if (typeof 기회 !== 'string' || !기회ID식.test(기회)) 무효('--기회는 op_ + 12자 hex다', 'USAGE');
  }
  if (카테고리배분 != null && 축 !== 'motif0') 무효('--카테고리배분은 --축 motif0 전용이다', 'USAGE');
  동결검사([축], '등록 축');
  const s = 시드 == null ? crypto.randomBytes(8).toString('hex') : String(시드);
  if (!시드식.test(s)) 무효('--시드는 영문 · 숫자 · . _ - 1~31자다', 'USAGE');
  const 과업들 = 과제묶음.filter((t) => t.축 === 축);
  const 등록과업 = 과업들.map((t) => ({ 과업ID: t.과제ID, 제목: t.제목, 유형: t.유형, ...(t.과업유형 ? { 과업유형: t.과업유형 } : {}), 기준대안: t.기준대안, 기준대안판본: { ...t.기준대안판본 } }));
  const 관문 = 축 === 'motif0' ? { ...문턱.모티프 } : { 실험승률: 문턱.실험승률, 수정시간비율: 문턱.수정시간비율 };
  let 배정; let 사전등록;
  if (축 !== 'motif0') {
    if (참가자수 != null || 과업수 != null) 무효('--참가자수 · --과업수는 --축 motif0 전용이다', 'USAGE');
    const 순서 = 결정섞기(과업들.map((t) => t.과제ID), s, `${축}/항목`);
    배정 = { 항목: 순서.map((id, i) => ({ 항목ID: `E${두자리(i + 1)}`, 과업ID: id })) };
    사전등록 = 사전등록봉인({ 판, 종류: '사전등록', 축, 등록ID: 등록, ...(기회 ? { 기회 } : {}), 과업: 등록과업, 기준대안: 축기준대안[축], 관문 });
  } else {
    const N = 참가자수 == null ? 9 : Number(참가자수);
    const K = 과업수 == null ? 10 : Number(과업수);
    const [nl, nh] = 문턱.모티프.참가자; const [kl, kh] = 문턱.모티프.인당과업;
    if (!Number.isInteger(N) || N < nl || N > nh) 무효(`--참가자수는 ${nl}..${nh} 정수다(받은 값: ${참가자수})`);
    if (!Number.isInteger(K) || K < kl || K > kh) 무효(`--과업수는 ${kl}..${kh} 정수다(받은 값: ${과업수})`);
    const 산술 = 슬롯산술(K);
    const 배분 = 카테고리배분정규화(카테고리배분, N);
    const 카테고리들 = 카테고리열(N, 배분);
    const 대표들 = 과업들.filter((t) => t.유형 === '대표');
    const 참가자 = [];
    for (let i = 0; i < N; i++) {
      const 참가자ID = `P${두자리(i + 1)}`;
      const 카테고리 = 카테고리들[i];
      const 교차들 = 과업들.filter((t) => t.유형 === '교차' && t.대상카테고리.includes(카테고리)).slice(0, 산술.교차);
      const 본인대표 = 대표들.find((t) => t.카테고리 === 카테고리);
      const 나머지대표 = 결정섞기(대표들.filter((t) => t !== 본인대표).map((t) => t.과제ID), s, `${참가자ID}/대표`);
      const 대표고름 = [본인대표.과제ID, ...나머지대표].slice(0, 산술.대표);
      const 원슬롯 = [
        // 실제 과업용 슬롯은 미확인(null) — 평가 시트에서 사람이 참거짓으로 확인해 채운다(채점은 그 값으로 실제 과업 절반을 센다).
        ...Array.from({ length: 산술.실제 }, (_, j) => ({ 과업ID: `${참가자ID}-R${j + 1}`, 과업유형: '실제', 실제과업여부: null })),
        ...대표고름.map((id) => ({ 과업ID: id, 과업유형: '대표', 실제과업여부: false })),
        ...교차들.map((t) => ({ 과업ID: t.과제ID, 과업유형: t.과업유형, 실제과업여부: false })),
      ];
      const 행 = i % 조건목록.length; // 참가자 사이 행 순환
      // 시드는 추상 라틴 기호(0..4)만 정한다. 기호 ↔ 실제 조건 대응(조건순열)은 블라인드봉인이 crypto로 만들어 blind-key에만 둔다.
      const 슬롯 = 결정섞기(원슬롯, s, `${참가자ID}/슬롯`).map((x, j) => ({ 슬롯ID: `${참가자ID}-S${두자리(j + 1)}`, ...x, 수정기호: (j + 행) % 조건목록.length }));
      참가자.push({ 참가자ID, 카테고리, 행, 슬롯 });
    }
    배정 = { 참가자수: N, 과업수: K, 슬롯산술: 산술, 참가자 };
    사전등록 = 사전등록봉인({
      판, 종류: '사전등록', 축, 등록ID: 등록, 과업: 등록과업, 기준대안: 축기준대안[축], 관문, 참가자수: N, 과업수: K, 슬롯산술: 산술, ...(배분 ? { 카테고리배분: 배분 } : {}),
      슬롯: 참가자.flatMap((p) => p.슬롯.map((x) => ({ 슬롯ID: x.슬롯ID, 참가자ID: p.참가자ID, 과업ID: x.과업ID }))),
    });
  }
  const assignmentId = assignmentId계산({ 축, 사전등록, 시드: s, 배정 });
  return { 축, 시드: s, 사전등록, 배정, assignmentId };
}

/**
 * 블라인드 봉인: 좌우(안A/안B) · 초안 라벨 · 비교 순서와 32바이트 nonce를 실행 시점 crypto.randomBytes로 만든다(--시드로 재구성 불가).
 * → { 키(blind-key.json), keyHash, 시트(eval-sheet.json), preregHash }
 */
function 블라인드봉인({ 축, 시드, 사전등록, 배정, assignmentId }) {
  const preregHash = 정규해시(사전등록);
  const nonce = crypto.randomBytes(32).toString('hex');
  const 대응 = {};
  const 조건순열 = 축 === 'motif0' ? 비밀섞기(조건목록) : null; // 추상 기호 k → 조건순열[k](crypto.randomInt 셔플, 시드 무관)
  if (축 !== 'motif0') {
    for (const h of 배정.항목) {
      const 실험A = crypto.randomInt(2) === 0;
      대응[h.항목ID] = { 안A: 실험A ? '실험' : '대안', 안B: 실험A ? '대안' : '실험' };
    }
  } else {
    // 라벨 · 비교ID는 봉인 전체에서 유일하다. 쌍대 비교마다 초안 라벨과 무관한 새 라벨 한 쌍을 쓰고(다른 비교와 라벨 비공유),
    // 비교ID는 순번 · 조건이 드러나지 않는 cmp_<6hex>, 슬롯 안 비교 제시 순서도 crypto.randomInt로 섞는다.
    // → 시트의 라벨 · 비교ID · 제시 순서만으로는 어느 두 조건을 비교하는지 · 공통 조건이 무엇인지 추론할 수 없다.
    const 라벨쓰임 = new Set(); const 비교쓰임 = new Set();
    for (const p of 배정.참가자) {
      for (const x of p.슬롯) {
        const 초안라벨 = 비밀라벨들(조건목록.length, 라벨쓰임);
        const 라벨 = {}; 조건목록.forEach((c, k) => { 라벨[초안라벨[k]] = c; });
        const 비교 = {};
        for (const [앞, 뒤] of 필수쌍) {
          const [비교ID] = 비밀라벨들(1, 비교쓰임);
          const [좌라벨, 우라벨] = 비밀라벨들(2, 라벨쓰임);
          const [좌조건, 우조건] = 비밀섞기([앞, 뒤]);
          비교[`cmp_${비교ID}`] = { 앞조건: 앞, 뒤조건: 뒤, 좌조건, 우조건, 좌라벨, 우라벨 };
        }
        const [반좌, 반우] = 비밀라벨들(2, 라벨쓰임);
        const [좌역할, 우역할] = 비밀섞기(['당사자A', '합성대조']);
        대응[x.슬롯ID] = {
          라벨, 초안순서: 비밀섞기(Object.keys(라벨)), 비교, 비교순서: 비밀섞기(Object.keys(비교)),
          반바넘: { [반좌]: 좌역할, [반우]: 우역할 }, 반바넘순서: [반좌, 반우],
        };
      }
    }
  }
  const 키 = { 판, 종류: 'blind-key', 축, assignmentId, preregHash, nonce, 시드, 배정, ...(조건순열 ? { 조건순열 } : {}), 대응 };
  const keyHash = 정규해시(키);
  const 공통 = { 판, 종류: 'eval-sheet', 축, assignmentId, keyHash, 실험ID: `${축}-${assignmentId.slice(0, 8)}`, ...(사전등록.기회 ? { 기회: 사전등록.기회 } : {}), 기준대안: 사전등록.기준대안 };
  let 시트;
  if (축 !== 'motif0') {
    시트 = {
      ...공통,
      안내: `평가자는 안A · 안B 가운데 나은 쪽을 「선택」에 적는다(안A | 안B | 무 | 미완료). 수정 분은 재생성 · 실패 · 수습을 포함한 총 분(소수 허용)이다.${축 === 'shortform' ? ' shortform은 완성품총비용_실험 · 완성품총비용_대안(USD/완성품 1편, 재생성 포함)과 총소요분_실험 · 총소요분_대안(분, 재생성 · 대기 포함 전체)도 적는다.' : ''} 원문 · 실명 · 연락처는 적지 않는다.`,
      항목: 배정.항목.map((h) => {
        const t = 과제표.get(h.과업ID);
        return {
          항목ID: h.항목ID, 과업ID: h.과업ID, 제목: t.제목, 선택: null, 사람수정분_실험: null, 사람수정분_대안: null, 수정0회: null,
          ...(축 === 'shortform' ? { c2paAiLabelCompliant: null, ...Object.fromEntries(숏폼실측칸.map((k) => [k, null])) } : {}),
        };
      }),
    };
  } else {
    시트 = {
      ...공통,
      안내: '초안 라벨은 익명이다. 「수정대상」 라벨의 초안 하나만 직접 고치고 실제초안수정량을 적는다. 쌍대 비교는 비교마다 따로 붙인 좌 · 우 라벨(초안 라벨과 다르다) 가운데 나은 쪽(또는 무 · 미완료)을 「선택」에 적는다. 비교ID · 순서 · 라벨은 바꾸거나 복제하지 않는다. 지난달 실제 과업은 원문을 적지 않고 익명 과업 ID와 실제과업여부만 남긴다. 실제 과업용 슬롯(과업유형 실제)의 실제과업여부는 비어 있다(null) — 지난달 실제 과업이면 true, 합성 대체면 false로 반드시 적는다. 대표 · 교차 슬롯은 false 봉인값이라 고치지 않는다. 과업 행에 「결과」 칸은 쓰지 않는다.',
      통제: { 모델ID: null, 동일허용이력여부: null, 동일지침여부: null, 분리세션여부: null, 조건순서무작위화여부: null },
      참가자: 배정.참가자.map((p) => ({
        참가자ID: p.참가자ID, 카테고리: p.카테고리, 외부: null, 표본유형: null,
        슬롯: p.슬롯.map((x) => {
          const d = 대응[x.슬롯ID];
          const 교차 = Object.prototype.hasOwnProperty.call(교차유형, x.과업유형);
          return {
            슬롯ID: x.슬롯ID, 과업ID: x.과업ID, 과업유형: x.과업유형, 실제과업여부: x.실제과업여부, 문체명시지정: false,
            초안: d.초안순서, 수정대상: Object.keys(d.라벨).find((l) => d.라벨[l] === 조건순열[x.수정기호]), 실제초안수정량: null,
            쌍대: d.비교순서.map((비교ID) => ({ 비교ID, 좌: d.비교[비교ID].좌라벨, 우: d.비교[비교ID].우라벨, 선택: null })),
            반바넘: { 좌: d.반바넘순서[0], 우: d.반바넘순서[1], 선택: null },
            ...(교차 ? { 교차평가: { '1길_내장창': { 판정자: [] }, '2길_외부패킷': { 판정자: [] } } } : {}),
          };
        }),
      })),
    };
  }
  return { 키, keyHash, 시트, preregHash };
}

/**
 * 봉인 검증: 사전등록 sha256(나머지 본문 정규 직렬화) · blind-key preregHash(사전등록 정규 직렬화) · 시트 keyHash(blind-key 정규 직렬화) ·
 * assignmentId(재계산) · manifest(있으면)를 모두 대조한다. 하나라도 어긋나면 종료 2.
 */
function 봉인검증({ 시트, 사전등록, 키, manifest = null }) {
  if (!객체인가(키)) 무효('blind-key.json이 없다(--키 누락). 키 없이는 채점하지 않는다', 'KEY_MISSING');
  if (!객체인가(사전등록)) 무효('사전등록이 없다(사전등록.json 또는 입력 내장 사전등록)', 'PREREG_MISMATCH');
  if (!객체인가(시트)) 무효('평가 시트가 객체가 아니다');
  for (const [이름, v] of [['사전등록.sha256', 사전등록.sha256], ['시트.assignmentId', 시트.assignmentId], ['시트.keyHash', 시트.keyHash], ['키.assignmentId', 키.assignmentId], ['키.preregHash', 키.preregHash], ['키.nonce', 키.nonce]]) {
    if (typeof v !== 'string' || !hex64.test(v)) 무효(`${이름}은 64자 hex여야 한다`);
  }
  if (사전등록.판 !== 판 || 키.판 !== 판 || 시트.판 !== 판) 무효(`판본이 ${판}이 아니다`);
  if (사전등록.종류 !== '사전등록' || 키.종류 !== 'blind-key' || 시트.종류 !== 'eval-sheet') 무효('파일 종류(사전등록 · blind-key · eval-sheet)가 맞지 않다');
  const { sha256: 적힌, ...본문 } = 사전등록;
  if (정규해시(본문) !== 적힌) 무효('사전등록 sha256이 본문 정규 직렬화 해시와 다르다(사전등록 변조)', 'PREREG_MISMATCH');
  const preregHash = 정규해시(사전등록);
  if (키.preregHash !== preregHash) 무효('blind-key의 preregHash가 이 사전등록과 다르다(다른 실행 사전등록 바꿔치기)', 'PREREG_MISMATCH');
  if (시트.keyHash !== 정규해시(키)) 무효('평가 시트 keyHash가 blind-key 정규 해시와 다르다(키 변조 또는 다른 실행 키 혼입)', 'KEY_MISMATCH');
  if (시트.assignmentId !== 키.assignmentId) 무효('평가 시트 assignmentId가 blind-key와 다르다(다른 실행 시트)', 'KEY_MISMATCH');
  if (!축목록.includes(키.축) || 시트.축 !== 키.축 || 사전등록.축 !== 키.축) 무효('축이 시트 · 사전등록 · 키 사이에 다르다', 'KEY_MISMATCH');
  if (typeof 키.시드 !== 'string' || !시드식.test(키.시드) || !객체인가(키.배정) || !객체인가(키.대응)) 무효('blind-key 꼴이 틀렸다', 'KEY_MISMATCH');
  if (typeof 사전등록.등록ID !== 'string' || !등록ID식.test(사전등록.등록ID)) 무효('사전등록 등록ID(reg_ + 12자 hex)가 없다', 'PREREG_MISMATCH');
  if (키.축 === 'motif0' ? !Array.isArray(키.조건순열) || 키.조건순열.length !== 조건목록.length || [...키.조건순열].sort().join('|') !== [...조건목록].sort().join('|') : 키.조건순열 !== undefined) 무효('blind-key 조건순열(추상 라틴 기호 → 조건)이 5조건 순열이 아니다', 'KEY_MISMATCH');
  if (사전등록.기준대안 !== 축기준대안[키.축]) 무효(`사전등록 기준대안이 ${키.축} 축 고정 기준대안과 다르다(기준 대안 바꿔치기)`, 'PREREG_MISMATCH');
  // 기회 바인딩: 사전등록(봉인 해시 안)이 정본이고 시트 · manifest의 기회 칸은 그와 같아야 한다(없으면 셋 다 없어야 한다).
  const 기회값 = 사전등록.기회 ?? null;
  if (기회값 !== null && (키.축 === 'motif0' || typeof 기회값 !== 'string' || !기회ID식.test(기회값))) 무효('사전등록 기회는 shortform · chief 축의 op_ + 12자 hex다', 'PREREG_MISMATCH');
  if ((시트.기회 ?? null) !== 기회값) 무효('평가 시트 기회가 사전등록 기회와 다르다(다른 기회의 시트)', 'PREREG_MISMATCH');
  if (assignmentId계산({ 축: 키.축, 사전등록, 시드: 키.시드, 배정: 키.배정 }) !== 키.assignmentId) 무효('assignmentId 재계산 값이 다르다(배정 변조)', 'KEY_MISMATCH');
  // 배정은 시드 · 사전등록으로 결정된다: 다시 계산한 배정과 정규 해시가 같아야 한다(배정 · 슬롯 구조 변조 차단).
  let 재배정;
  try {
    재배정 = 배정만들기({ 축: 키.축, 시드: 키.시드, 등록ID: 사전등록.등록ID, 기회: 기회값, ...(키.축 === 'motif0' ? { 참가자수: 사전등록.참가자수, 과업수: 사전등록.과업수, 카테고리배분: 사전등록.카테고리배분 ?? null } : {}) }).배정;
  } catch (e) {
    if (e instanceof 벤치오류) 무효(`blind-key 배정을 시드 · 사전등록으로 다시 만들 수 없다(${e.code})`, 'KEY_MISMATCH');
    throw e;
  }
  if (정규해시(재배정) !== 정규해시(키.배정)) 무효('blind-key 배정이 시드 · 사전등록으로 다시 계산한 배정과 다르다(배정 변조)', 'KEY_MISMATCH');
  대응검사(키);
  if (manifest != null) {
    if (!객체인가(manifest) || manifest.종류 !== 'manifest') 무효('manifest.json 꼴이 틀렸다');
    if (manifest.판 !== 판 || manifest.축 !== 키.축) 무효(`manifest.json 판 · 축(${String(manifest.판)} · ${String(manifest.축)})이 시트 · 키(${판} · ${키.축})와 다르다`, 'KEY_MISMATCH');
    if (manifest.assignmentId !== 키.assignmentId || manifest.keyHash !== 시트.keyHash || manifest.preregHash !== preregHash) 무효('manifest.json 해시가 시트 · 키 · 사전등록과 다르다', 'KEY_MISMATCH');
    if ((manifest.기회 ?? null) !== 기회값) 무효('manifest.json 기회가 사전등록 기회와 다르다', 'KEY_MISMATCH');
  }
  // 고정 과제 판본 대조(사전등록 안의 과업 · 판본이 고정 묶음과 같아야 한다)
  const 고정 = 배정만들기고정과업(키.축);
  if (!Array.isArray(사전등록.과업) || 정규화JSON(사전등록.과업) !== 정규화JSON(고정)) 무효('사전등록 과업 · 기준 대안 판본이 고정 과제 묶음과 다르다(판본 고정 위반)', 'PREREG_MISMATCH');
  return { preregHash, keyHash: 시트.keyHash, assignmentId: 키.assignmentId };
}
/** blind-key 대응 구조 검사: 배정 항목 · 슬롯과 1:1이고 항목마다 꼴이 맞아야 한다(깨진 키는 TypeError 대신 KEY_MISMATCH). */
function 대응검사(키) {
  const 틀림 = (글) => { throw new 벤치오류('KEY_MISMATCH', `무효(KEY_MISMATCH): blind-key 대응 ${글}`, 2); };
  const 대응 = 키.대응;
  if (!객체인가(대응)) 틀림('이 객체가 아니다');
  const 글인가 = (v) => typeof v === 'string' && v.length > 0;
  const 같은집합 = (a, b) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');
  if (키.축 !== 'motif0') {
    const ids = 키.배정.항목.map((h) => h.항목ID);
    if (!같은집합(Object.keys(대응), ids)) 틀림('항목ID가 배정 항목과 다르다');
    for (const id of ids) {
      const d = 대응[id];
      if (!객체인가(d) || Object.keys(d).length !== 2 || !같은집합([d.안A, d.안B], ['실험', '대안'])) 틀림(`${id}이 { 안A, 안B } 실험 · 대안 짝이 아니다`);
    }
    return;
  }
  const ids = 키.배정.참가자.flatMap((p) => p.슬롯.map((x) => x.슬롯ID));
  if (!같은집합(Object.keys(대응), ids)) 틀림('슬롯ID가 배정 슬롯과 다르다');
  for (const id of ids) {
    const d = 대응[id];
    if (!객체인가(d) || !객체인가(d.라벨) || !객체인가(d.비교) || !객체인가(d.반바넘)) 틀림(`${id} 꼴이 틀렸다`);
    if (!Object.keys(d.라벨).every(글인가) || !같은집합(Object.values(d.라벨), 조건목록)) 틀림(`${id} 라벨이 5조건 대응이 아니다`);
    if (!Array.isArray(d.초안순서) || !같은집합(d.초안순서, Object.keys(d.라벨))) 틀림(`${id} 초안순서가 라벨과 다르다`);
    const 비교들 = Object.entries(d.비교);
    if (비교들.length !== 필수쌍.length || !Array.isArray(d.비교순서) || !같은집합(d.비교순서, Object.keys(d.비교))) 틀림(`${id} 비교 · 비교순서가 필수 ${필수쌍.length}쌍과 맞지 않다`);
    const 쌍들 = 비교들.map(([, c]) => {
      if (!객체인가(c) || !['좌라벨', '우라벨', '앞조건', '뒤조건', '좌조건', '우조건'].every((k) => 글인가(c[k])) || c.좌라벨 === c.우라벨
        || !같은집합([c.좌조건, c.우조건], [c.앞조건, c.뒤조건])) 틀림(`${id} 비교 항목 꼴이 틀렸다`);
      return `${c.앞조건}>${c.뒤조건}`;
    });
    if (!같은집합(쌍들, 필수쌍.map(([a, b]) => `${a}>${b}`))) 틀림(`${id} 비교 조건 쌍이 필수쌍과 다르다`);
    const 반라벨 = Object.keys(d.반바넘);
    if (!반라벨.every(글인가) || !같은집합(Object.values(d.반바넘), ['당사자A', '합성대조']) || !Array.isArray(d.반바넘순서) || !같은집합(d.반바넘순서, 반라벨)) 틀림(`${id} 반바넘이 당사자A · 합성대조 두 라벨이 아니다`);
  }
}
function 배정만들기고정과업(축) {
  return 과제묶음.filter((t) => t.축 === 축).map((t) => ({ 과업ID: t.과제ID, 제목: t.제목, 유형: t.유형, ...(t.과업유형 ? { 과업유형: t.과업유형 } : {}), 기준대안: t.기준대안, 기준대안판본: { ...t.기준대안판본 } }));
}

/** 집합 정확 일치(누락 · 중복 · 미등록 혼입) 검사. */
function 집합일치(받은, 등록, 이름) {
  const 본 = new Set();
  for (const id of 받은) {
    if (typeof id !== 'string' || !id) 무효(`${이름}: ID가 비었다`);
    if (본.has(id)) 무효(`${이름}: 중복 — ${id}`);
    본.add(id);
  }
  const 등록집합 = new Set(등록);
  const 미등록 = [...본].filter((x) => !등록집합.has(x));
  if (미등록.length) 무효(`${이름}: 사전등록에 없는 미등록 ID 혼입 — ${미등록.slice(0, 5).join(', ')}`);
  const 누락 = 등록.filter((x) => !본.has(x));
  if (누락.length) 무효(`${이름}: 사전등록 ID 누락 — ${누락.slice(0, 5).join(', ')}`);
}

/**
 * 블라인드 풀기: 봉인검증을 통과한 시트를 키로 풀어 판정기 입력(조건 이름)으로 바꾼다.
 *   shortform · chief → { 축, 실험ID, 기준대안, 시작과업수?, 항목: [{ 과업ID, 결과, 사람수정분_실험, 사람수정분_대안, 수정0회, c2paAiLabelCompliant? }] }
 *   motif0 → 모티프0단계판정 입력 { 통제, 참가자: [{ 참가자ID, 카테고리, 외부, 표본유형, 과업: [...] }] }
 */
function 블라인드풀기({ 시트, 사전등록, 키 }) {
  const 축 = 키.축;
  // 기준대안은 사전등록 정본이 유일한 값이다(시트에서 바꾸면 PREREG_MISMATCH). 결과에도 항상 사전등록 값을 쓴다.
  if (시트.기준대안 !== undefined && 시트.기준대안 !== 사전등록.기준대안) 무효('평가 시트 기준대안이 사전등록 기준대안과 다르다(기준 대안 바꿔치기 · 판본 고정 위반)', 'PREREG_MISMATCH');
  if (축 !== 'motif0') {
    const 봉인실험ID = `${축}-${키.assignmentId.slice(0, 8)}`;
    if (시트.실험ID !== 봉인실험ID) 무효(`평가 시트 실험ID가 봉인값(${봉인실험ID})과 다르다`);
    if (!Array.isArray(시트.항목)) 무효('평가 시트 항목이 배열이 아니다');
    const 배정항목 = new Map(키.배정.항목.map((h) => [h.항목ID, h.과업ID]));
    집합일치(시트.항목.map((h) => h?.과업ID), 사전등록.과업.map((t) => t.과업ID), '평가 시트 과업ID');
    집합일치(시트.항목.map((h) => h?.항목ID), [...배정항목.keys()], '평가 시트 항목ID');
    const 항목 = 시트.항목.map((h) => {
      if (!객체인가(h)) 무효('평가 항목은 객체다');
      if (배정항목.get(h.항목ID) !== h.과업ID) 무효(`항목 ${h.항목ID}의 과업ID가 봉인 배정과 다르다`);
      const 짝 = 키.대응[h.항목ID];
      if (!객체인가(짝)) 무효(`blind-key에 항목 ${h.항목ID} 대응이 없다`, 'KEY_MISMATCH');
      // 봉인 시트는 블라인드 「선택」만 받는다. 「결과」(승 · 패 직접 기입) 칸이 있으면 키 해독을 건너뛰는 우회라 거절한다.
      if (Object.prototype.hasOwnProperty.call(h, '결과')) 무효(`항목 ${h.항목ID}: 봉인 평가 시트에는 「결과」 칸을 쓰지 않는다(「선택」 안A | 안B | 무 | 미완료만 받아 blind-key로 푼다)`);
      if (!['안A', '안B', '무', '미완료'].includes(h.선택)) 무효(`항목 ${h.항목ID} 선택은 안A | 안B | 무 | 미완료다(필수)`);
      const 결과 = h.선택 === '무' || h.선택 === '미완료' ? h.선택 : (짝[h.선택] === '실험' ? '승' : '패');
      const o = { 과업ID: h.과업ID, 결과, 사람수정분_실험: h.사람수정분_실험, 사람수정분_대안: h.사람수정분_대안, 수정0회: h.수정0회 };
      if (축 === 'shortform') { o.c2paAiLabelCompliant = h.c2paAiLabelCompliant; for (const k of 숏폼실측칸) o[k] = h[k] ?? null; }
      return o;
    });
    return { 축, 실험ID: 봉인실험ID, 기준대안: 사전등록.기준대안, ...(시트.시작과업수 !== undefined ? { 시작과업수: 시트.시작과업수 } : {}), 항목 };
  }
  if (!Array.isArray(시트.참가자)) 무효('평가 시트 참가자가 배열이 아니다');
  const 배정슬롯 = new Map(); const 배정참가자 = new Map();
  for (const p of 키.배정.참가자) { 배정참가자.set(p.참가자ID, p); for (const x of p.슬롯) 배정슬롯.set(x.슬롯ID, { ...x, 참가자ID: p.참가자ID }); }
  const 등록슬롯 = 사전등록.슬롯 || [];
  const 시트슬롯 = 시트.참가자.flatMap((p) => (Array.isArray(p?.슬롯) ? p.슬롯 : []));
  집합일치(시트.참가자.map((p) => p?.참가자ID), [...배정참가자.keys()], '평가 시트 참가자ID');
  집합일치(시트슬롯.map((x) => x?.슬롯ID), 등록슬롯.map((x) => x.슬롯ID), '평가 시트 슬롯ID');
  // 참가자도 봉인 배정 순서(라틴 방진 행 i)대로 낸다 — 시트에서 참가자 순서를 바꿔 취합해도 i mod 5 행 순번 검사가 흔들리지 않는다.
  const 시트참가자 = new Map(시트.참가자.map((p) => [p.참가자ID, p]));
  const 참가자 = 키.배정.참가자.map((배) => {
    const p = 시트참가자.get(배.참가자ID);
    if (!Array.isArray(p.슬롯)) 무효(`참가자 ${p.참가자ID} 슬롯이 배열이 아니다`);
    if (p.카테고리 !== 배.카테고리) 무효(`참가자 ${p.참가자ID} 카테고리가 봉인 배정과 다르다`);
    const 시트표 = new Map(p.슬롯.map((x) => [x?.슬롯ID, x]));
    // 과업은 봉인 배정의 슬롯 순서(라틴 방진 위치 j)대로 낸다 — 시트에서 슬롯 순서를 바꿔도 위치별 행 순환 검사가 흔들리지 않는다.
    const 과업 = 배.슬롯.map((봉) => {
      const x = 시트표.get(봉.슬롯ID);
      if (!객체인가(x)) 무효(`참가자 ${p.참가자ID} 슬롯 ${봉.슬롯ID}이 없거나 객체가 아니다(슬롯이 다른 참가자 것이거나 누락)`);
      const b = 배정슬롯.get(x.슬롯ID);
      const 등 = 등록슬롯.find((r) => r.슬롯ID === x.슬롯ID);
      if (!b || !등 || b.참가자ID !== p.참가자ID || 등.참가자ID !== p.참가자ID) 무효(`슬롯 ${x.슬롯ID}이 다른 참가자 것이다`);
      if (x.과업ID !== b.과업ID || 등.과업ID !== b.과업ID) 무효(`슬롯 ${x.슬롯ID} 과업ID가 사전등록 · 봉인 배정과 다르다`);
      // 과업유형 · 실제과업여부는 봉인 배정이 정본이다(시트 값이 다르면 변조로 거절).
      if (x.과업유형 !== b.과업유형) 무효(`슬롯 ${x.슬롯ID} 과업유형이 봉인 배정과 다르다`);
      // 실제 과업용 슬롯은 평가자가 참거짓을 반드시 확인해 적는다(null · 비불리언 거절). 대표 · 교차 슬롯은 false 봉인값 그대로여야 한다.
      let 실제여부;
      if (b.과업유형 === '실제') {
        if (typeof x.실제과업여부 !== 'boolean') 무효(`슬롯 ${x.슬롯ID} 실제과업여부를 확인해 true(지난달 실제 과업) | false(합성 대체)로 적어야 한다(미확인 null 거절)`);
        실제여부 = x.실제과업여부;
      } else if (x.실제과업여부 !== false) 무효(`슬롯 ${x.슬롯ID} 실제과업여부가 봉인 배정(false)과 다르다(실제 과업 절반 관문 우회 차단)`);
      else 실제여부 = false;
      const d = 키.대응[x.슬롯ID];
      if (!객체인가(d) || !객체인가(d.라벨) || !객체인가(d.비교) || !객체인가(d.반바넘)) 무효(`blind-key에 슬롯 ${x.슬롯ID} 대응이 없다`, 'KEY_MISMATCH');
      const 수정조건 = 키.조건순열[b.수정기호];
      if (!조건목록.includes(수정조건) || d.라벨[x.수정대상] !== 수정조건) 무효(`슬롯 ${x.슬롯ID} 수정대상 라벨이 봉인 배정(라틴 방진)과 다르다`);
      if (!Array.isArray(x.쌍대)) 무효(`슬롯 ${x.슬롯ID} 쌍대가 배열이 아니다`);
      // 쌍대 비교ID 집합은 봉인 비교ID 집합과 정확히 1:1(중복 복제 · 누락 · 미등록 즉시 거절).
      집합일치(x.쌍대.map((q) => q?.비교ID), Object.keys(d.비교), `슬롯 ${x.슬롯ID} 쌍대 비교ID`);
      // 제시 순서도 봉인 그대로여야 한다: blind-key에 기록된 제시 순서(비교순서)와 배열 순서까지 같지 않으면 거절(순서 바꿔 끼운 시트 차단).
      if (x.쌍대.map((q) => q.비교ID).join('|') !== d.비교순서.join('|')) 무효(`슬롯 ${x.슬롯ID} 쌍대 비교 제시 순서가 봉인(blind-key 비교순서)과 다르다`);

      const 쌍대 = x.쌍대.map((q) => {
        const 봉인 = d.비교[q.비교ID];
        if (!객체인가(봉인) || q.좌 !== 봉인.좌라벨 || q.우 !== 봉인.우라벨 || q.좌 === q.우) 무효(`슬롯 ${x.슬롯ID} 비교 ${q.비교ID}의 좌 · 우 라벨이 봉인과 다르다`);
        if (q.선택 != null && ![q.좌, q.우, '무', '미완료'].includes(q.선택)) 무효(`비교 ${q.비교ID} 선택은 좌 · 우 라벨 · 무 · 미완료 가운데 하나다`);
        const 승 = q.선택 == null || q.선택 === '미완료' ? '미완료' : q.선택 === '무' ? '무' : q.선택 === 봉인.좌라벨 ? 봉인.좌조건 : 봉인.우조건;
        return { 짝: [봉인.좌조건, 봉인.우조건], 승 };
      });
      let 반바넘 = '미완료';
      if (x.반바넘 != null) {
        const r = x.반바넘;
        const 봉인라벨 = Object.keys(d.반바넘);
        // 좌 ≠ 우, 그리고 { 좌, 우 } 가 봉인 반바넘 라벨 쌍과 정확히 같은 집합이어야 한다(같은 라벨 두 번 · 합성대조 빼기 차단).
        if (!객체인가(r) || r.좌 === r.우 || 봉인라벨.length !== 2 || !봉인라벨.includes(r.좌) || !봉인라벨.includes(r.우)) 무효(`슬롯 ${x.슬롯ID} 반바넘 라벨이 봉인과 다르다(좌 · 우는 봉인된 서로 다른 두 라벨)`);
        if (r.선택 != null && ![r.좌, r.우, '무', '미완료'].includes(r.선택)) 무효(`슬롯 ${x.슬롯ID} 반바넘 선택이 틀렸다`);
        반바넘 = r.선택 == null || r.선택 === '미완료' ? '미완료' : r.선택 === '무' ? '무' : d.반바넘[r.선택];
      }
      return {
        과업ID: b.과업ID, 과업유형: b.과업유형, 실제과업여부: 실제여부, 수정조건, 실제초안수정량: x.실제초안수정량,
        문체명시지정: x.문체명시지정 ?? false, 쌍대, 반바넘, ...(x.교차평가 !== undefined ? { 교차평가: x.교차평가 } : {}),
      };
    });
    return { 참가자ID: p.참가자ID, 카테고리: p.카테고리, 외부: p.외부, 표본유형: p.표본유형, 과업 };
  });
  return { 통제: 시트.통제, 참가자 };
}

/* ── 초기화 ────────────────────────────────────────────────── */

/**
 * 고정 과제 픽스처 + 사전등록 + 배정 + 블라인드 봉인을 만들어 평가자 폴더(사전등록 · manifest · eval-sheet)와
 * 바깥 키 파일(blind-key.json, 기본 <출력폴더>.blind-key.json)에 쓴다.
 */
/**
 * 폴더(와 모든 하위, 깊이 제한 없음) 안의 blind-key 파일을 하나 찾는다. 심볼릭 링크 · 접합점은 따라가지 않는다.
 *   ① 이름: blind-key.json · *.blind-key.json(그 임시 · 백업 · 락 꼬리 포함)
 *   ② 내용: 이름과 무관하게 모든 *.json · *.json.tmp* · *.json.bak* 파일을 읽어 종류가 blind-key 키 파일이면 혼입이다
 *      (--키출력은 blind-key.json · *.blind-key.json 이름만 받지만, 손으로 이름을 바꾼 키(예: 평가/채점키.json)도 잡는다).
 *      JSON이 깨진 조각(쓰다 만 임시본)은 글에서 "종류": "blind-key"를 찾는다.
 *   ③ 그 밖의 모든 일반 파일(확장자 없는 평가/채점키 · 채점키.dat · 채점키.txt 등 이름 규칙 도입 전 첫 판의 임의 이름 키)은
 *      앞 512KB까지 읽어 종류 blind-key JSON이거나, 종류 표식과 키 본문 표식(nonce · preregHash · hmac · key)이 함께 있으면 키다.
 *   읽기 실패(ENOENT 제외 — 권한 오류 등)는 건너뛰지 않고 INVALID_PATH(종료 2)로 멈춘다(fail-closed).
 */
const 키파일이름식 = /(?:^|\.)blind-key\.json(?:\.|$)/i;
/** --키출력 파일 이름 규격: blind-key.json 또는 <이름>.blind-key.json(대소문자 무시). */
const 키출력이름식 = /^(?:[^\\/]+\.)?blind-key\.json$/i;
/** --키출력 파일 이름의 Windows 예약 문자(NTFS 대체 스트림 콜론 포함) · 제어문자. */
// eslint-disable-next-line no-control-regex
const 키출력예약문자식 = /[:<>"|?*\x00-\x1f]/;
const 키후보이름식 = /\.json(?:\.(?:tmp|bak)[^\\/]*|\.[^\\/]*\.(?:tmp|bak))?$/i;
const 키종류들 = new Set(['blind-key', 'synk-shift-blind-key/v1']);
const 키종류글식 = /"종류"\s*:\s*"(?:blind-key|synk-shift-blind-key\/v1)"/;
function 키내용인가(파일) {
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return false;
    무효(`평가자 폴더 안 파일(${path.basename(파일)})을 읽을 수 없어 blind-key 혼입 여부를 확인하지 못했다(${e.code || e.message}) — 확인할 수 없으면 초기화하지 않는다`, 'INVALID_PATH');
  }
  try { const v = JSON.parse(글.replace(/^﻿/, '')); return 객체인가(v) && 키종류들.has(v.종류); } catch { return 키종류글식.test(글); }
}
/** 키 본문 표식(nonce · preregHash · hmac · key 칸 이름) — 확장자가 json 계열이 아닌 파일에서 종류 표식과 함께 본다. */
const 키본문표식식 = /"(?:nonce|preregHash|hmac|key)"\s*:/;
const 앞머리한도 = 512 * 1024;
/**
 * 확장자가 json 계열이 아닌 일반 파일(이름 규칙 도입 전 첫 판의 채점키 · 채점키.dat · 채점키.txt 등)은 확장자 · 크기와 무관하게
 * 앞 512KB까지만 읽어 판정한다: 통째로 읽힌 JSON이 종류 blind-key 꼴이면 키, 아니면(깨진 조각 · 512KB 넘는 파일의 앞머리)
 * "종류": "blind-key" | "synk-shift-blind-key/v1" 표식과 키 본문 표식(nonce · preregHash · hmac · key)이 함께 있으면 키로 본다.
 */
function 키앞머리인가(파일) {
  let fd = null;
  try {
    fd = fs.openSync(파일, 'r');
    const 버퍼 = Buffer.alloc(앞머리한도 + 1);
    let n = 0;
    for (let r; n < 버퍼.length && (r = fs.readSync(fd, 버퍼, n, 버퍼.length - n, n)) > 0;) n += r;
    const 글 = 버퍼.subarray(0, Math.min(n, 앞머리한도)).toString('utf8');
    if (n <= 앞머리한도) {
      try { const v = JSON.parse(글.replace(/^﻿/, '')); if (객체인가(v) && 키종류들.has(v.종류)) return true; } catch { /* JSON이 아니면 표식으로 본다 */ }
    }
    return 키종류글식.test(글) && 키본문표식식.test(글);
  } catch (e) {
    if (e.code === 'ENOENT') return false;
    무효(`평가자 폴더 안 파일(${path.basename(파일)})을 읽을 수 없어 blind-key 혼입 여부를 확인하지 못했다(${e.code || e.message}) — 확인할 수 없으면 초기화하지 않는다`, 'INVALID_PATH');
  } finally {
    if (fd != null) try { fs.closeSync(fd); } catch { /* 닫기 실패는 판정과 무관 */ }
  }
  return false;
}
function 키파일찾기(뿌리) {
  const 쌓음 = [뿌리];
  while (쌓음.length) {
    const dir = 쌓음.pop();
    let 목록;
    try { 목록 = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) {
      if (e.code === 'ENOENT') continue;
      무효(`평가자 폴더 하위(${path.relative(뿌리, dir) || '.'})를 읽을 수 없어 blind-key 혼입 여부를 확인하지 못했다(${e.code || e.message}) — 확인할 수 없으면 초기화하지 않는다`, 'INVALID_PATH');
    }
    for (const e of 목록) {
      if (e.isSymbolicLink()) continue;
      const p = path.join(dir, e.name);
      if (키파일이름식.test(e.name)) return p;
      if (e.isDirectory()) { 쌓음.push(p); continue; }
      if (!e.isFile()) continue;
      if (키후보이름식.test(e.name) ? 키내용인가(p) : 키앞머리인가(p)) return p;
    }
  }
  return null;
}
/** 평가자 폴더 표식: 이 가운데 하나라도 있는 폴더는 평가자에게 넘기는(또는 넘길) 폴더다. */
const 평가자표식 = Object.freeze(['eval-sheet.json', 'manifest.json', 'preregistration.json', '사전등록.json']);
/**
 * 키 경로의 조상 폴더(부모부터 뿌리 방향) 가운데 이미 평가자 폴더 표식이 있는 폴더가 있으면 그 폴더를 돌려준다.
 * 드라이브 · 파일시스템 뿌리, 작업본 뿌리, OS 임시 루트 · 홈 폴더와 그 위는 보지 않는다(남의 manifest.json 오탐 방지).
 * 표식 확인 중 ENOENT 외 오류는 INVALID_PATH(fail-closed).
 */
function 평가자조상찾기(키abs) {
  const 멈춤 = new Set([path.resolve(__dirname, '..', '..'), os.homedir(), ...신뢰루트들()].flatMap((p) => { try { return [경로키(p), 경로키(실경로(p))]; } catch { return [경로키(p)]; } }));
  const 위쪽멈춤 = [...멈춤];
  for (const 시작 of new Set([path.resolve(키abs), 실경로(키abs)])) {
    for (let d = path.dirname(시작); ; d = path.dirname(d)) {
      if (path.dirname(d) === d) break; // 드라이브 · 파일시스템 뿌리
      const k = 경로키(d);
      if (멈춤.has(k) || 위쪽멈춤.some((m) => 아래인가(k, m))) break; // 작업본 뿌리 · 임시 루트 · 홈 또는 그 위
      for (const 표 of 평가자표식) {
        try { fs.lstatSync(path.join(d, 표)); return d; } catch (e) {
          if (e.code === 'ENOENT' || e.code === 'ENOTDIR') continue;
          무효(`--키출력 상위 폴더(${path.basename(d)})의 평가자 폴더 표식을 확인할 수 없다(${e.code || e.message})`, 'INVALID_PATH');
        }
      }
    }
  }
  return null;
}

function 초기화({ 축, 출력, 키출력 = null, 참가자수 = null, 과업수 = null, 시드 = null, 기회 = null, 카테고리배분 = null, 덮어쓰기 = false, 지금 = new Date(), 훅 = null } = {}) {
  if (!축목록.includes(축)) 무효(`--축은 ${축목록.join(' | ')} 가운데 하나다`, 'USAGE');
  동결검사([축], '등록 축');
  if (typeof 출력 !== 'string' || !출력.trim()) 무효('--출력 <폴더>가 필요하다', 'USAGE');
  if (키출력 != null && typeof 키출력 !== 'string') 무효('--키출력은 경로 글이다', 'USAGE');
  // 코어 직접 호출도 경로 자체의 개인정보 · 비밀값을 막는다(폴더명 생성 · 결과 반환 전에).
  경로검사(출력, '--출력'); if (키출력) 경로검사(키출력, '--키출력');
  const 출력abs = path.resolve(출력);
  // 기본 키 경로는 기존 최하위 조상까지 realpath.native로 푼 실경로 옆에 둔다(8.3 단축 경로 · 긴 이름 경로가 같은 키 파일을 쓴다).
  const 키abs = path.resolve(키출력 || `${실경로(출력abs)}.blind-key.json`);
  경로검사(키abs, '--키출력');
  // Windows 예약 문자 · NTFS ADS 차단(아무것도 만들기 전에): keys/manifest.json:x.blind-key.json은 이름식은 통과하지만
  // NTFS에서 manifest.json의 대체 스트림 x.blind-key.json으로 쓰여 0바이트 manifest.json(평가자 폴더 표식)을 남긴다.
  if (키출력예약문자식.test(path.basename(키abs))) 무효(`--키출력 파일 이름(${JSON.stringify(path.basename(키abs))})에 Windows 예약 문자(: < > " | ? * 또는 제어문자)가 있다(NTFS 대체 스트림 · 예약 이름 차단)`, 'INVALID_KEY_PATH');
  // 물리 분리는 문자열과 실경로(realpath · Windows 8.3 별칭 · 대소문자) 둘 다로 본다.
  const 출력실 = 실경로정규화(출력abs); const 키실 = 실경로정규화(키abs);
  if (아래인가(출력abs, 키abs) || 아래인가(출력실, 키실)) 무효('blind-key.json은 평가자 폴더(--출력) 바깥에 둬야 한다(물리 분리)');
  if (아래인가(키abs, 출력abs) || 아래인가(키실, 출력실)) 무효('--출력 폴더가 --키출력 경로와 같거나 그 아래다');
  // 락 · 임시 · 백업 예약 꼬리(.write.lock · .tmp · .bak)를 키 · 출력 이름으로 쓰면 그 실행이나 다른 실행의 락 · 임시본과 겹친다.
  if (예약꼬리식.test(키abs)) 무효('--키출력은 .write.lock · .tmp · .bak 으로 끝날 수 없다(락 · 임시 · 백업 파일명과 겹침)', 'USAGE');
  if (예약꼬리식.test(출력abs)) 무효('--출력은 .write.lock · .tmp · .bak 으로 끝날 수 없다(락 · 임시 · 백업 파일명과 겹침)', 'USAGE');
  // 키 파일 이름 규격: blind-key.json 또는 *.blind-key.json(대소문자 무시)만 받는다. 채점키 · 채점키.dat · manifest.json 같은 이름의 키가
  // 생기지 않아야 이름 탐지 · 평가자 폴더 표식(manifest.json 등)과 키가 섞이지 않는다.
  if (!키출력이름식.test(path.basename(키abs))) 무효(`--키출력 파일 이름(${path.basename(키abs)})은 blind-key.json 또는 <이름>.blind-key.json이어야 한다`, 'INVALID_KEY_PATH');
  심링크검사(출력abs, '--출력'); 심링크검사(키abs, '--키출력');
  if (fs.existsSync(출력abs) && !fs.lstatSync(출력abs).isDirectory()) 무효('--출력은 폴더여야 한다', 'USAGE');
  // 평가자 폴더(와 하위)에 이미 blind-key 파일이 있으면(예: 평가/1차를 먼저 초기화해 평가/1차.blind-key.json이 생긴 뒤 평가를 출력으로 지정) 타 실험 키가 평가자에게 섞인다.
  if (fs.existsSync(출력abs)) {
    const 섞인키 = 키파일찾기(출력abs);
    if (섞인키) 무효(`--출력 폴더 안에 이미 blind-key 파일(${path.relative(출력abs, 섞인키)})이 있다 — 평가자 폴더에 다른 실험 키가 섞이지 않게 키가 없는 폴더를 쓴다`, 'USAGE');
  }
  // 상위 평가자 폴더 보호: 키가 놓일 자리의 조상이 이미 평가자 폴더(eval-sheet · manifest · 사전등록 표식)면, 그 폴더를 받은 평가자가 이 키를 본다
  // (예: 평가를 먼저 초기화한 뒤 평가/2차를 초기화하면 기본 키 평가/2차.blind-key.json이 기존 평가자 폴더 평가 안에 생긴다).
  const 평가자조상 = 평가자조상찾기(키abs);
  if (평가자조상) 무효(`--키출력(${path.basename(키abs)})이 이미 평가자 폴더인 상위 폴더(${path.basename(평가자조상)}) 안에 놓인다 — 평가자 폴더 바깥의 키 전용 자리를 --키출력으로 준다`, 'KEY_IN_OUTPUT_DIR');
  const 배 = 배정만들기({ 축, 참가자수, 과업수, 시드, 기회, 카테고리배분 });
  동결검사(배.사전등록, '사전등록');
  const { 키, keyHash, 시트, preregHash } = 블라인드봉인(배);
  const manifest = {
    판, 종류: 'manifest', 축, assignmentId: 배.assignmentId, keyHash, preregHash, ...(기회 ? { 기회 } : {}), 만든시각: 지금.toISOString(),
    파일: ['사전등록.json', 'manifest.json', 'eval-sheet.json'],
    키분리: 'blind-key.json은 이 폴더에 없다. 채점 때만 --키로 따로 건넨다(평가자에게 주지 않는다).',
    과업수: 축 === 'motif0' ? 배.배정.과업수 : 배.배정.항목.length, ...(축 === 'motif0' ? { 참가자수: 배.배정.참가자수, 슬롯산술: 배.배정.슬롯산술 } : {}),
  };
  for (const [이름, 값] of [['사전등록.json', 배.사전등록], ['manifest.json', manifest], ['eval-sheet.json', 시트], ['blind-key.json', 키]]) 개인정보검사(값, 이름);
  묶음쓰기([
    { 경로: path.join(출력abs, '사전등록.json'), 값: 배.사전등록, 이름: '사전등록.json' },
    { 경로: path.join(출력abs, 'manifest.json'), 값: manifest, 이름: 'manifest.json' },
    { 경로: path.join(출력abs, 'eval-sheet.json'), 값: 시트, 이름: 'eval-sheet.json' },
    { 경로: 키abs, 값: 키, 이름: 'blind-key.json', 비밀: true },
  ], { 덮어쓰기, 락기준들: [출력abs, 키abs], 훅 });
  return {
    축, 출력: 출력abs, 키출력: 키abs, assignmentId: 배.assignmentId, keyHash, preregHash, ...(기회 ? { 기회 } : {}), 덮어씀: !!덮어쓰기,

    과업수: manifest.과업수, ...(축 === 'motif0' ? { 참가자수: manifest.참가자수, 슬롯산술: manifest.슬롯산술 } : {}),
  };
}

/* ── 판정기 ① 재현판정 ─────────────────────────────────────── */

const ISO시각식 = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|([+-])(\d{2}):(\d{2}))$/;
const 날짜식 = /^(\d{4})-(\d{2})-(\d{2})$/;
/** 서기 y년 m월 d일 0시(UTC)의 유닉스 일수(0..99년도 1900년대로 바꾸지 않는 산술). */
function 유닉스일(y, m, d) {
  const t = new Date(0);
  t.setUTCFullYear(+y, +m - 1, +d);
  return Math.round(t.getTime() / 86400000);
}
function 참날짜(y, m, d) { const t = new Date(0); t.setUTCFullYear(+y, +m - 1, +d); return t.getUTCFullYear() === +y && t.getUTCMonth() === +m - 1 && t.getUTCDate() === +d; }
const 일나노 = 86_400_000_000_000n;
const 분나노 = 60_000_000_000n;
const 재현한도나노 = BigInt(문턱.재현경과분) * 분나노; // 172_800_000_000_000n = 정확히 48시간
/**
 * 시각 글 → { 종류: '시각'|'날짜', 나노(BigInt, 유닉스 기원 나노초), 날 } | 무효(형식 오류).
 * Date.parse()는 밀리초 아래를 버리므로 쓰지 않는다. 소수 초 1..9자리를 BigInt 나노초로 정확히 더하고 시간대 오프셋을 뺀다.
 */
function 시각풀기(v, 이름) {
  if (typeof v !== 'string') 무효(`${이름}은 ISO-8601 글이어야 한다`);
  let m = ISO시각식.exec(v);
  if (m) {
    const [, y, mo, d, h, mi, s, 소수, , 부호, 오시, 오분] = m;
    if (!참날짜(y, mo, d) || +h > 23 || +mi > 59 || (s != null && +s > 59)) 무효(`${이름} 시각 값이 틀렸다`);
    if (오시 != null && (+오시 > 23 || +오분 > 59)) 무효(`${이름} 시간대 오프셋이 틀렸다`);
    const 초 = BigInt(유닉스일(y, mo, d)) * 86400n + BigInt(+h) * 3600n + BigInt(+mi) * 60n + BigInt(s == null ? 0 : +s);
    const 오프셋초 = 오시 == null ? 0n : (부호 === '-' ? -1n : 1n) * (BigInt(+오시) * 3600n + BigInt(+오분) * 60n);
    const 나노 = (초 - 오프셋초) * 1_000_000_000n + BigInt((소수 || '').padEnd(9, '0') || '0');
    return { 종류: '시각', 나노, 날: v.slice(0, 10) };
  }
  m = 날짜식.exec(v);
  if (m) {
    if (!참날짜(m[1], m[2], m[3])) 무효(`${이름} 날짜 값이 틀렸다`);
    return { 종류: '날짜', 나노: BigInt(유닉스일(m[1], m[2], m[3])) * 일나노, 날: v };
  }
  return 무효(`${이름}은 ISO-8601 시각(예: 2026-12-08T09:00:00+09:00, 시간대 필수)이나 YYYY-MM-DD여야 한다`);
}
/**
 * 기준대안판본 6칸(도구명 · 요금제 · 모델 · 측정일 · 비용단위 · 재생성포함여부) 검사. 누락 · 덤 칸 · 꼴 오류는 무효(종료 2).
 * 정본 칸 순서로 복제해 돌려준다.
 */
function 판본검사(v, 이름 = '기준대안판본') {
  if (!객체인가(v)) 무효(`${이름}(6칸: ${판본칸.join(' · ')})이 없다 — 비교에 쓴 기준 대안 판본을 반드시 기록한다`);
  const 키들 = Object.keys(v);
  for (const k of 키들) if (!판본칸.includes(k)) 무효(`${이름}에 모르는 칸: ${k}`);
  for (const k of 판본칸) if (!(k in v)) 무효(`${이름}.${k}가 없다(6칸 모두 필수)`);
  for (const k of ['도구명', '요금제', '모델', '비용단위']) if (typeof v[k] !== 'string' || !v[k].trim() || v[k].length > 120) 무효(`${이름}.${k}는 1..120자 글이다`);
  if (typeof v.측정일 !== 'string' || !날짜식.test(v.측정일) || !참날짜(...v.측정일.split('-'))) 무효(`${이름}.측정일은 YYYY-MM-DD다`);
  if (typeof v.재생성포함여부 !== 'boolean') 무효(`${이름}.재생성포함여부는 참거짓이다`);
  return Object.fromEntries(판본칸.map((k) => [k, typeof v[k] === 'string' ? v[k].trim() : v[k]]));
}
const 재현칸 = new Set(['종류', '하네스', '신호발견시각', '재현완료시각', '비용', '시간', '수정량', '실패율', 'url', '날짜', '요약', '기준대안판본']);
/**
 * 재현판정(입력) → { 종류: '재현', 기술돌파: '재현 통과'|'주장', 재현근거, 기준대안판본, 실행메타, 통과, 까닭 }.
 * 통과: 0n <= 경과나노 <= 172_800_000_000_000n(정확히 48시간, ISO 소수 초 9자리 BigInt 정밀) AND 실패율 { 전, 후 }(0..100) 실측 · 후 <= 전 AND
 *   4대 지표 가운데 1개 이상 (전 > 0 && 후 < 전 && 후 <= 전 * (0.90 + 1e-12)) 또는 (실패율.전 - 실패율.후 >= 5 - 1e-12).
 * 기준대안판본 6칸은 필수(누락 · 불완전은 무효 종료 2)이고 출력 최상위 기준대안판본에 보존한다(재현근거는 재현근거정제() 정본 칸만).
 * 시각 역전 · 형식 오류 · 두 시각과 날짜 모두 누락은 무효(종료 2). 두 시각 없이 날짜만 있으면 '주장'(종료 3). 48시간 초과 · 날짜만 · 한쪽 누락 · 실패율 단일 수/누락은 '주장'(종료 3).
 */
function 재현판정(입력) {
  if (!객체인가(입력)) 무효('재현 입력은 객체여야 한다');
  개인정보검사(입력, '재현 입력');
  동결검사(입력, '재현 입력');
  for (const k of Object.keys(입력)) if (!재현칸.has(k)) 무효(`재현 입력에 모르는 칸: ${k}(허용: ${[...재현칸].join(', ')})`);
  if (입력.종류 != null && 입력.종류 !== '재현') 무효('재현 입력의 종류는 「재현」이다');
  const 하네스 = typeof 입력.하네스 === 'string' ? 입력.하네스.normalize('NFKC').trim() : '';
  if (!하네스 || 하네스.length > 120) 무효('하네스(예: shortform@v1#1a2b3c4d)는 1..120자 글이어야 한다');
  const 기준대안판본 = 판본검사(입력.기준대안판본, '재현 입력 기준대안판본');
  const 까닭 = [];
  // ① 시각
  const 발견원 = 입력.신호발견시각; const 완료원 = 입력.재현완료시각;
  if (발견원 == null && 완료원 == null && 입력.날짜 == null) 무효('신호발견시각 · 재현완료시각 · 날짜가 모두 없다');
  const 발견 = 발견원 == null ? null : 시각풀기(발견원, '신호발견시각');
  const 완료 = 완료원 == null ? null : 시각풀기(완료원, '재현완료시각');
  let 경과분 = null; let 시간내48h = false;
  if (발견 && 완료) {
    if (발견.종류 === '시각' && 완료.종류 === '시각') {
      const 경과나노 = 완료.나노 - 발견.나노;
      if (경과나노 < 0n) 무효('재현완료시각이 신호발견시각보다 앞이다(시각 역전)');
      경과분 = Number(경과나노 / 분나노) + Number(경과나노 % 분나노) / 6e10;
      시간내48h = 경과나노 <= 재현한도나노;
      if (!시간내48h) 까닭.push(`경과 ${경과분}분(${경과나노 - 재현한도나노}ns 초과) > 2880분(48시간 초과)`);
    } else {
      if (완료.날 < 발견.날) 무효('재현완료 날짜가 신호발견 날짜보다 앞이다(시각 역전)');
      까닭.push('날짜만 주어져 48시간 이내 재현을 확정할 수 없다(시각 + 시간대 필요)');
    }
  } else if (!발견 && !완료) 까닭.push('날짜만 주어져 48시간 이내 재현을 확정할 수 없다(시각 + 시간대 필요)');
  else 까닭.push(`${발견 ? '재현완료시각' : '신호발견시각'}이 없어 48시간 이내 재현을 확정할 수 없다`);
  // ② 지표
  const 쌍 = {};
  for (const k of ['비용', '시간', '수정량', '실패율']) {
    const v = 입력[k];
    if (v == null) continue;
    if (k === '실패율' && 유한수(v)) { 까닭.push('실패율이 단일 숫자다(같은 단위 { 전, 후 } 실측 필요)'); continue; }
    if (!객체인가(v)) 무효(`${k}는 { 전, 후 } 객체여야 한다`);
    const 허용 = k === '비용' ? ['전', '후', '통화', '단위'] : ['전', '후'];
    for (const kk of Object.keys(v)) if (!허용.includes(kk)) 무효(`${k}에 모르는 칸: ${kk}`);
    if (!유한수(v.전) || !유한수(v.후) || v.전 < 0 || v.후 < 0) 무효(`${k}.전 · ${k}.후는 0 이상의 유한수여야 한다`);
    if (k === '실패율' && (v.전 > 100 || v.후 > 100)) 무효('실패율은 0..100(%) 단위다');
    if (k === '비용') for (const kk of ['통화', '단위']) if (v[kk] != null && (typeof v[kk] !== 'string' || !v[kk].trim() || v[kk].length > 20)) 무효(`비용.${kk}은 1..20자 글이다`);
    쌍[k] = k === '비용' ? { 전: v.전, 후: v.후, ...(v.통화 != null ? { 통화: v.통화.trim() } : {}), ...(v.단위 != null ? { 단위: v.단위.trim() } : {}) } : { 전: v.전, 후: v.후 };
  }
  if (입력.실패율 == null) 까닭.push('실패율 { 전, 후 } 실측이 없다');
  if (쌍.실패율 && 쌍.실패율.후 > 쌍.실패율.전) 까닭.push(`실패율 악화(${쌍.실패율.전}% → ${쌍.실패율.후}%)`);
  const 개선됨 = ([k, v]) => (v.전 > 0 && v.후 < v.전 && v.후 <= v.전 * (문턱.개선비 + 1e-12)) || (k === '실패율' && v.전 - v.후 >= 문턱.실패율감소 - 1e-12);
  // 비용 개선은 기준대안판본.재생성포함여부 === true일 때만 근거로 인정한다(재생성 · 재실행 비용을 뺀 단가 비교로 「재현 통과」를 만드는 길 차단).
  const 비용제외 = 기준대안판본.재생성포함여부 !== true;
  const 개선 = Object.entries(쌍).filter(([k, v]) => !(k === '비용' && 비용제외) && 개선됨([k, v])).map(([k]) => k);
  if (!개선.length) {
    까닭.push('4대 지표(비용 · 시간 · 수정량 · 실패율) 가운데 10% 이상 개선이나 실패율 5%p 이상 감소가 없다');
    if (비용제외 && 쌍.비용 && 개선됨(['비용', 쌍.비용])) 까닭.push('비용 개선은 기준대안판본.재생성포함여부가 false라 재현 근거로 인정하지 않는다(재생성 포함 완성품 총비용만 인정)');
  }

  // ③ 근거 칸
  let url = null;
  if (입력.url != null) {
    url = typeof 입력.url === 'string' ? 안전URL(입력.url.trim()) : null;
    if (!url) 무효('url이 공개해도 되는 http(s) 주소가 아니다(안전URL 거절)');
  }
  let 날짜 = null;
  if (입력.날짜 != null) { if (typeof 입력.날짜 !== 'string' || !날짜식.test(입력.날짜) || !참날짜(...입력.날짜.split('-'))) 무효('날짜는 YYYY-MM-DD다'); 날짜 = 입력.날짜; }
  날짜 ||= 완료?.날 || 발견?.날;
  let 요약 = null;
  if (입력.요약 != null) { if (typeof 입력.요약 !== 'string' || 입력.요약.length > 160) 무효('요약은 160자 이하 글이다'); 요약 = 입력.요약.replace(/\s+/g, ' ').trim() || null; }
  const 통과 = 까닭.length === 0;
  const 원근거 = {
    하네스, ...(쌍.비용 ? { 비용: 쌍.비용 } : {}), ...(쌍.시간 ? { 시간: 쌍.시간 } : {}), ...(쌍.수정량 ? { 수정량: 쌍.수정량 } : {}),
    ...(쌍.실패율 ? { 실패율: 쌍.실패율 } : {}), ...(url ? { url } : {}), 날짜, ...(요약 ? { 요약 } : {}),
  };
  // 정본 재현근거정제()를 한 번 지난 꼴로 낸다(SHIFT적재분류.js 적재 입력 줄과 무손실 호환). 지표 · 하네스가 바뀌면 무효.
  const 재현근거 = 적재().재현근거정제(원근거);
  for (const k of ['하네스', '비용', '시간', '수정량', '실패율', '날짜']) if (정규화JSON(재현근거[k] ?? null) !== 정규화JSON(원근거[k] ?? null)) 무효(`재현근거.${k}가 정본 재현근거정제()를 지나며 바뀐다(허용되지 않는 글자)`);
  const 결과 = {
    종류: '재현', 기술돌파: 통과 ? '재현 통과' : '주장', 재현근거, 기준대안판본,
    실행메타: { 신호발견시각: 발견원 ?? null, 재현완료시각: 완료원 ?? null, 경과분, 시간내48h },
    통과, 까닭, 개선지표: 개선,
  };
  개인정보검사(결과, '재현 출력');
  return 결과;
}

/* ── 판정기 ② 실험판정 ─────────────────────────────────────── */

/** 유한수 → { n: BigInt 정수, k: 10의 지수 } (값 = n × 10^-k). Number의 최단 10진 표기를 그대로 쓴다(지수 표기 포함). */
function 십진(x) {
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(x));
  if (!m) 무효(`수 ${x}를 10진으로 풀 수 없다`);
  const 소수 = m[3] || ''; const e = Number(m[4] || 0);
  let n = BigInt(`${m[1]}${m[2]}${소수}`); let k = 소수.length - e;
  if (k < 0) { n *= 10n ** BigInt(-k); k = 0; }
  return { n, k };
}
/** 정확한 10진 합: 공통 10의 거듭제곱으로 맞춘 BigInt를 더한 뒤 정확한 10진 글에서 Number로 복원(더하는 순서와 무관). */
function 십진합(수들) {
  const 풀림 = 수들.map(십진);
  const K = Math.max(0, ...풀림.map((v) => v.k));
  const 합 = 풀림.reduce((a, v) => a + v.n * 10n ** BigInt(K - v.k), 0n);
  return { 합, K, 정수: 합, 자리: K, 값: 십진수(합, K) };
}
/** 정확 10진 분수 { 정수: BigInt, 자리 } → 정확한 10진 글(끝 0 제거, 예: 60000000000000002n · 17 → '0.60000000000000002', 12n · 1 → '1.2'). */
function 십진글({ 정수: n, 자리: K }) {
  const 음 = n < 0n; const 글 = (음 ? -n : n).toString().padStart(K + 1, '0');
  const 몸 = K ? `${글.slice(0, -K)}.${글.slice(-K)}`.replace(/\.?0+$/, '') : 글;
  return `${음 ? '-' : ''}${몸}`;
}
function 십진수(n, K) {
  const 음 = n < 0n; const 글 = (음 ? -n : n).toString().padStart(K + 1, '0');
  return Number(`${음 ? '-' : ''}${K ? `${글.slice(0, -K)}.${글.slice(-K)}` : 글}`);
}
/** a × 2 > b 를 두 유한수의 정확한 10진 값으로 비교한다. */
function 두배초과(a, b) {
  const x = 십진(a); const y = 십진(b); const K = Math.max(x.k, y.k);
  return 2n * x.n * 10n ** BigInt(K - x.k) > y.n * 10n ** BigInt(K - y.k);
}

const 실험정규칸 = Object.freeze(['시작과업수', '승', '무', '패', '사람수정분_실험', '사람수정분_대안', '수정0회율', '기준대안', '실험ID']);
const 결과값 = Object.freeze(['승', '무', '패', '미완료']);
const 정수 = (v) => Number.isInteger(v) && v >= 0;
/** 실험 9칸을 SHIFT만기추적.js 실험정규화()로 다시 돌려 무손실 동일인지 본다(INVALID_EXPERIMENT → INVALID_BENCHMARK). */
function 정본실험검사(실험) {
  let x;
  try { x = 만기().실험정규화({ 실험 }); } catch (e) {
    if (e && e.code === 'INVALID_EXPERIMENT') 무효(`정본 실험정규화 거절(INVALID_EXPERIMENT): ${e.message}`);
    throw e;
  }
  if (정규화JSON(x) !== 정규화JSON(실험) || Object.keys(x).length !== 실험정규칸.length) 무효('실험 결과가 정본 9칸과 무손실 동일하지 않다');
  return x;
}
/** 정확 10진 분수 { 정수: BigInt, 자리: 0 이상 정수 }(값 = 정수 × 10^-자리)인가. */
const 정확분수인가 = (v) => 객체인가(v) && typeof v.정수 === 'bigint' && Number.isInteger(v.자리) && v.자리 >= 0;
/**
 * 실험 관문(정확 정수 · 2배 비교로 원시 분수 경계).
 * 수정 시간 50%는 실험집계가 넘긴 정확한 BigInt 합(정확 = { 실험합, 대안합 })으로
 *   2n × 실험합.정수 × 10^대안합.자리 > 대안합.정수 × 10^실험합.자리 이면 미달로 본다(Number 반올림 · 더하는 순서와 무관).
 * 정확 합이 없을 때(이미 9칸만 남은 결과의 재검)만 9칸 Number 값의 정확 10진 2배 비교를 쓴다.
 * 내보낸 9칸을 SHIFT만기추적.js 관문(실험 / 대안 > 0.5)이 다시 보므로, 그 Number 나눗셈이 넘는 경우도 함께 미달로 둔다(더 엄격한 쪽만 더한다).
 */
function 실험관문(실험, 정확 = null) {
  const 까닭 = [];
  const 승률 = (실험.승 + 0.5 * 실험.무) / 실험.시작과업수;
  if (2 * 실험.승 + 실험.무 < 실험.시작과업수) 까닭.push(`블라인드 쌍대 승률 ${승률}(< 0.50, 분모 = 시작한 과업 ${실험.시작과업수})`);
  const 비율 = 실험.사람수정분_실험 / 실험.사람수정분_대안;
  let 넘음;
  if (정확 != null) {
    const { 실험합, 대안합 } = 정확;
    if (!정확분수인가(실험합) || !정확분수인가(대안합)) 무효('실험관문: 정확 합은 { 정수: BigInt, 자리 }다');
    넘음 = 2n * 실험합.정수 * 10n ** BigInt(대안합.자리) > 대안합.정수 * 10n ** BigInt(실험합.자리);
  } else {
    // 9칸 Number 재검(전이내보내기 전용): 정확 합이 없는 반올림된 Number 9칸만 보므로 반올림 차이만 흡수하는 상대 허용 오차
    // (대안 × (0.5 + 1e-12))를 쓴다(실험판정은 위 BigInt 정확 비교라 허용 오차가 없다). 실제 초과는 과업결과를 정확 10진 합으로 다시 집계하는 단계가 잡는다.
    넘음 = !(실험.사람수정분_실험 <= 실험.사람수정분_대안 * (문턱.수정시간비율 + 1e-12));
  }
  if (넘음 || 비율 > 문턱.수정시간비율) 까닭.push(`사람 수정 시간 비율 ${비율}(> 0.50, 원시 합계 ${실험.사람수정분_실험} / ${실험.사람수정분_대안}${정확 != null ? ` · 정확 10진 합 ${십진글(정확.실험합)} / ${십진글(정확.대안합)}으로 판정` : ''})`);
  return { 승률, 비율, 까닭 };
}
/** 축별 고정 기준대안판본 표 { 과업ID: 6칸 }. */
const 축판본표 = (축) => Object.fromEntries(과제묶음.filter((t) => t.축 === 축).map((t) => [t.과제ID, { ...t.기준대안판본 }]));
/**
 * 실험집계(풀린 입력): 결과 4분류(승 | 무 | 패 | 미완료)를 받아 정본 9칸 실험과 관문을 낸다.
 *   미완료 · shortform c2paAiLabelCompliant === false 과업은 패에 합산(분모 포함), 수정0회는 완료 · 준수 과업만.
 *   미완료는 사람수정분_실험 > 0 이고 그 과업 사람수정분_대안 이상이어야 한다(0분 역진 차단).
 */
function 실험집계(입력, { 등록과업 = null } = {}) {
  if (!객체인가(입력)) 무효('실험 입력은 객체다');
  const 축 = 입력.축;
  if (!['shortform', 'chief'].includes(축)) 무효('실험 축은 shortform | chief다');
  if (!Array.isArray(입력.항목) || !입력.항목.length) 무효('항목(과업 결과)이 없다');
  if (등록과업) 집합일치(입력.항목.map((h) => h?.과업ID), 등록과업, '실험 과업ID');
  const 셈 = { 승: 0, 무: 0, 패: 0, 미완료: 0, c2pa미준수: 0, 수정0회수: 0, 완료: 0 };
  const 실험분들 = []; const 대안분들 = [];
  const 실측합 = Object.fromEntries(숏폼실측칸.map((k) => [k, 0])); const 실측누락 = Object.fromEntries(숏폼실측칸.map((k) => [k, 0]));
  for (const h of 입력.항목) {
    if (!객체인가(h)) 무효('항목은 객체다');
    const id = h.과업ID;
    if (!결과값.includes(h.결과)) 무효(`${id}: 결과는 승 | 무 | 패 | 미완료 가운데 하나다(필수)`);
    if (!유한수(h.사람수정분_실험) || h.사람수정분_실험 < 0) 무효(`${id}: 사람수정분_실험은 0 이상의 유한수(분, 소수 허용)다`);
    // 과업 하나의 대안 수정 분은 0분(첫 편을 수정 없이 완성)도 받는다. 전체 합 > 0은 아래에서 따로 본다.
    if (!유한수(h.사람수정분_대안) || h.사람수정분_대안 < 0) 무효(`${id}: 사람수정분_대안은 0 이상의 유한수(분)다`);
    if (h.결과 === '미완료') {
      if (h.사람수정분_실험 <= 0) 무효(`${id}: 미완료 과업의 사람수정분_실험 0분은 받지 않는다(실제 수습 분 필수 · 역진 착시 차단)`);
      if (h.사람수정분_실험 < h.사람수정분_대안) 무효(`${id}: 미완료 과업의 수습 분(${h.사람수정분_실험})은 그 과업 사람수정분_대안(${h.사람수정분_대안}) 이상이어야 한다`);
      if (h.수정0회 != null && typeof h.수정0회 !== 'boolean') 무효(`${id}: 수정0회는 참거짓이다`);
    } else if (typeof h.수정0회 !== 'boolean') 무효(`${id}: 수정0회(참거짓)가 필요하다`);
    let 준수 = true;
    if (축 === 'shortform') {
      if (h.결과 !== '미완료' && typeof h.c2paAiLabelCompliant !== 'boolean') 무효(`${id}: shortform은 c2paAiLabelCompliant(참거짓)가 필요하다`);
      if (h.c2paAiLabelCompliant != null && typeof h.c2paAiLabelCompliant !== 'boolean') 무효(`${id}: c2paAiLabelCompliant는 참거짓이다`);
      준수 = h.c2paAiLabelCompliant !== false;
      // 완성품총비용(USD, 재생성 포함) · 총소요분(분): 완료 과업은 실험 · 대안 양쪽 필수, 미완료 과업은 대안 쪽 필수 · 실험 쪽 선택(실측 있으면 적는다).
      for (const k of 숏폼실측칸) {
        const v = h[k];
        const 필수 = h.결과 !== '미완료' || k.endsWith('_대안');
        if (v == null) { if (필수) 무효(`${id}: shortform은 ${k}(${k.startsWith('완성품총비용') ? 숏폼실측단위.완성품총비용 : 숏폼실측단위.총소요분}, 0 이상 유한수)가 필요하다`); 실측누락[k] += 1; continue; }
        if (!유한수(v) || v < 0) 무효(`${id}: ${k}는 0 이상의 유한수다`);
        실측합[k] += v;
      }
    } else {
      if (h.c2paAiLabelCompliant !== undefined) 무효(`${id}: c2paAiLabelCompliant는 shortform 전용 칸이다`);
      for (const k of 숏폼실측칸) if (h[k] !== undefined) 무효(`${id}: ${k}는 shortform 전용 칸이다`);
    }
    if (h.결과 !== '미완료') 셈.완료 += 1;
    if (h.결과 === '미완료') { 셈.미완료 += 1; 셈.패 += 1; } else if (!준수) { 셈.c2pa미준수 += 1; 셈.패 += 1; } else 셈[h.결과] += 1;
    if (h.결과 !== '미완료' && 준수 && h.수정0회 === true) 셈.수정0회수 += 1;
    실험분들.push(h.사람수정분_실험); 대안분들.push(h.사람수정분_대안);
  }
  const 시작과업수 = 입력.항목.length;
  if (입력.시작과업수 !== undefined) {
    if (!Number.isInteger(입력.시작과업수) || 입력.시작과업수 < 1) 무효('시작과업수는 1 이상 정수다');
    if (입력.시작과업수 !== 시작과업수) 무효(`승 + 무 + 패 + 미완료(${시작과업수}) !== 시작과업수(${입력.시작과업수})`);
  }
  const 원패 = 셈.패 - 셈.미완료 - 셈.c2pa미준수;
  if (셈.승 + 셈.무 + 원패 + 셈.미완료 + 셈.c2pa미준수 !== 시작과업수) 무효('승 + 무 + 패 + 미완료 !== 시작과업수');
  for (const k of ['승', '무', '패', '미완료', '수정0회수']) if (!정수(셈[k])) 무효(`${k}는 0 이상 정수다`);
  const 기준대안 = typeof 입력.기준대안 === 'string' ? 입력.기준대안.trim() : '';
  if (!기준대안 || 기준대안.length > 60) 무효(`기준대안은 1..60자 글이다(받은 길이 ${기준대안.length})`);
  const 실험ID = typeof 입력.실험ID === 'string' ? 입력.실험ID.trim() : '';
  if (!실험ID || 실험ID.length > 60) 무효(`실험ID는 1..60자 글이다(받은 길이 ${실험ID.length})`);
  // 수정 시간은 IEEE-754 누적 덧셈이 아니라 정확한 10진 BigInt 합(순서 무관)이다(0.1 + 0.2 + 0.3 = 0.6).
  // 9칸에는 Number로 적지만, 50% 관문은 Number로 바꾸기 전의 정확 분수 { 정수, 자리 }로 판정한다.
  const 실험정확 = 십진합(실험분들); const 대안정확 = 십진합(대안분들);
  const 실험분 = 실험정확.값; const 대안분 = 대안정확.값;
  if (!유한수(실험분) || !유한수(대안분)) 무효('사람 수정 분 합계가 유한수가 아니다');
  const 실험 = {
    시작과업수, 승: 셈.승, 무: 셈.무, 패: 셈.패, 사람수정분_실험: 실험분, 사람수정분_대안: 대안분,
    수정0회율: (셈.수정0회수 / 시작과업수) * 100, 기준대안, 실험ID,
  };
  if (!(실험.사람수정분_대안 > 0) || 대안정확.정수 <= 0n) 무효('사람수정분_대안 합이 0이다');
  정본실험검사(실험);
  const 관 = 실험관문(실험, { 실험합: { 정수: 실험정확.정수, 자리: 실험정확.자리 }, 대안합: { 정수: 대안정확.정수, 자리: 대안정확.자리 } });
  const 결과 = {
    종류: '실험', 축, 통과: 관.까닭.length === 0, 까닭: 관.까닭, 실험,
    요약: { 승률: 관.승률, 수정시간비율: 관.비율, 미완료: 셈.미완료, c2pa미준수: 셈.c2pa미준수, 수정0회수: 셈.수정0회수 },
  };
  if (축 === 'shortform') {
    // 완성품총비용은 단위(USD/완성품 1편)와 값이 맞게 편당 평균이다: 실험 쪽 = 쓴 비용 합 / 실험이 완성한 편수(미완료 제외, 0편이면 null),
    // 대안 쪽 = 비용 합 / 대안이 만든 편수(대안 칸은 모든 과업 필수 = 시작과업수). 총소요분은 합계(분)다.
    const 편수 = { 실험: 셈.완료, 대안: 시작과업수 };
    const 편당 = (k, n) => (실측누락[k] || !n ? null : 실측합[k] / n);
    결과.숏폼실측요약 = {
      완성품총비용_실험: 편당('완성품총비용_실험', 편수.실험), 완성품총비용_대안: 편당('완성품총비용_대안', 편수.대안),
      총소요분_실험: 실측누락.총소요분_실험 ? null : 실측합.총소요분_실험, 총소요분_대안: 실측누락.총소요분_대안 ? null : 실측합.총소요분_대안,
      완료편수: 편수, 기록누락: 실측누락, 단위: { ...숏폼실측단위 },
    };
    // shift-bench/v1 첫 판의 요약 꼴(4칸 모두 합계 · 완료편수 없음). 출력 JSON에는 나가지 않고(열거 안 됨) 전이내보내기의 구판 결과 대조에만 쓴다.
    Object.defineProperty(결과, '구판숏폼실측요약', {
      enumerable: false,
      value: { ...Object.fromEntries(숏폼실측칸.map((k) => [k, 실측누락[k] ? null : 실측합[k]])), 기록누락: { ...실측누락 }, 단위: { ...숏폼실측단위 } },
    });
  }
  return 결과;
}
/** 과업결과: 실험집계()가 읽는 칸만 정본 순서로 담은 과업별 익명 결과(전이내보내기가 다시 집계해 실험 9칸과 대조한다). */
function 과업결과정규화(축, 항목) {
  const 칸 = ['과업ID', '결과', '사람수정분_실험', '사람수정분_대안', '수정0회', ...(축 === 'shortform' ? ['c2paAiLabelCompliant', ...숏폼실측칸] : [])];
  return 항목.map((h) => Object.fromEntries(칸.map((k) => [k, h[k] ?? null])));
}
/**
 * 결과증명 = 정규해시({ 판, 축, assignmentId, keyHash, preregHash, 기준대안판본, 실험, 통과, 과업결과 }) — shift-bench/v1 첫 판과 같은 식이다.
 * 초기화 --기회로 묶인 결과만 해시 입력에 기회 칸을 더한다(기회가 없던 구판 결과의 결과증명이 그대로 맞는다).
 * 숏폼실측요약은 해시 입력이 아니다: 서명된 과업결과(원시 실측)에서 결정적으로 나오므로 전이내보내기가 다시 계산해 정확히 대조한다.
 */
const 결과증명계산 = (r) => 정규해시({
  판: r.판, 축: r.축, assignmentId: r.assignmentId, keyHash: r.keyHash, preregHash: r.preregHash, ...(r.기회 != null ? { 기회: r.기회 } : {}),
  기준대안판본: r.기준대안판본, 실험: r.실험, 통과: r.통과, 과업결과: r.과업결과,
});
/** 결과서명 = HMAC-SHA256(blind-key nonce, 결과증명). */
const 결과서명계산 = (nonce, 증명) => crypto.createHmac('sha256', String(nonce)).update(String(증명)).digest('hex');
/** 실험판정({ 시트, 사전등록, 키, manifest? }): 봉인검증 → 블라인드풀기 → 실험집계. */
function 실험판정({ 시트, 사전등록, 키, manifest = null } = {}) {
  for (const [이름, v] of [['평가 시트', 시트], ['사전등록', 사전등록], ['blind-key', 키], ['manifest', manifest]]) if (v != null) 개인정보검사(v, 이름);
  const 봉 = 봉인검증({ 시트, 사전등록, 키, manifest });
  if (!['shortform', 'chief'].includes(키.축)) 무효('--종류 실험은 shortform · chief 축 시트만 받는다(motif0은 --종류 모티프0)');
  동결검사(시트, '평가 시트');
  const 풀린 = 블라인드풀기({ 시트, 사전등록, 키 });
  const r = 실험집계(풀린, { 등록과업: 사전등록.과업.map((t) => t.과업ID) });
  // 채점 출처: 판 · 축 · 봉인 해시 3종 · 사전등록 정본 기준대안판본(과업ID → 6칸). 전이내보내기가 이 출처를 다시 검증한다.
  const 기준대안판본 = Object.fromEntries(사전등록.과업.map((t) => [t.과업ID, { ...t.기준대안판본 }]));
  const 과업결과 = 과업결과정규화(키.축, 풀린.항목);
  // 기회 바인딩: 사전등록(봉인 해시 안) 값만 쓴다(초기화 --기회가 없으면 null — 전이내보내기가 거절한다).
  const 결과 = { 판, ...r, assignmentId: 봉.assignmentId, preregHash: 봉.preregHash, keyHash: 봉.keyHash, 기회: 사전등록.기회 ?? null, 기준대안판본, 과업결과 };

  결과.결과증명 = 결과증명계산(결과);
  결과.결과서명 = 결과서명계산(키.nonce, 결과.결과증명);
  개인정보검사(결과, '실험 출력');
  return 결과;
}

/* ── 판정기 ③ 모티프0단계판정 ─────────────────────────────── */

const 과업허용칸 = new Set(['과업ID', '과업유형', '실제과업여부', '수정조건', '실제초안수정량', '문체명시지정', '쌍대', '반바넘', '교차평가']);
const 참가자허용칸 = new Set(['참가자ID', '카테고리', '외부', '표본유형', '과업']);
const 통제허용칸 = new Set(['모델ID', '동일허용이력여부', '동일지침여부', '분리세션여부', '조건순서무작위화여부', '플랫폼자체기억참고기록']);
const 과업유형목록 = Object.freeze(['실제', '대표', ...Object.keys(교차유형)]);
const 짝키 = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function 판정자검사(목록, 자리) {
  if (!Array.isArray(목록)) 무효(`${자리}.판정자는 배열이다`);
  const ids = new Set(); let 사람 = 0; let 오염 = 0;
  for (const j of 목록) {
    if (!객체인가(j)) 무효(`${자리}: 판정자는 객체다`);
    for (const k of Object.keys(j)) if (!['id', '종류', '오염건수'].includes(k)) 무효(`${자리}: 판정자 칸은 id · 종류 · 오염건수뿐이다`);
    if (typeof j.id !== 'string' || !판정자ID식.test(j.id)) 무효(`${자리}: 판정자 id는 익명 코드 J01..J99만 받는다`);
    if (ids.has(j.id)) 무효(`${자리}: 판정자 id 중복(${j.id}) — 독립 판정자 2인이 아니다`);
    ids.add(j.id);
    if (!판정자종류.includes(j.종류)) 무효(`${자리}: 판정자 종류는 사람 | 분류기다`);
    if (!정수(j.오염건수)) 무효(`${자리}: 오염건수는 0 이상 정수다`);
    if (j.종류 === '사람') 사람 += 1;
    오염 += j.오염건수;
  }
  if (ids.size < 2) 무효(`${자리}: 서로 다른 독립 판정자 2인 이상이 필요하다(지금 ${ids.size}인)`);
  if (사람 < 1) 무효(`${자리}: 판정자 가운데 사람이 1인 이상 있어야 한다(분류기만으로는 받지 않는다)`);
  return { 오염 };
}

/**
 * 모티프 0단계 선검증(SYNK_모티프_파이프라인.md 0-3절). 설계 요건(통제 메타 · 표본 · 카테고리 · 인당 과업 · 실제 과업 절반 · 라틴 방진 ·
 * 실제초안수정량 · 익명 ID · 판정자 구성) 위배는 무효(종료 2), 결과 문턱(쌍대 승률 · 개인 과반 · 단조성 · 첫날 · 반바넘 · 교차 건수 · 양경로 · 오염 0)
 * 미달은 { 통과: false }(종료 3).
 */
function 모티프0단계판정(입력) {
  if (!객체인가(입력)) 무효('모티프0 입력은 객체다');
  개인정보검사(입력, '모티프0 입력');
  동결검사(입력, '모티프0 입력');
  const M = 문턱.모티프;
  // ① 통제 메타
  const 통 = 입력.통제;
  if (!객체인가(통)) 무효('통제 메타가 없다');
  for (const k of Object.keys(통)) if (!통제허용칸.has(k)) 무효(`통제 메타에 모르는 칸: ${k}`);
  if (typeof 통.모델ID !== 'string' || !통.모델ID.trim()) 무효('통제.모델ID가 비었다(동일 모델 통제)');
  for (const k of ['동일허용이력여부', '동일지침여부', '분리세션여부', '조건순서무작위화여부']) if (통[k] !== true) 무효(`통제.${k}가 true가 아니다(통제 위배)`);
  // ② 참가자 구성
  const 참 = 입력.참가자;
  if (!Array.isArray(참)) 무효('참가자는 배열이다');
  const N = 참.length;
  if (N < M.참가자[0] || N > M.참가자[1]) 무효(`참가자 수 ${N}명(${M.참가자[0]}..${M.참가자[1]}명만)`);
  const 본ID = new Set(); const 카테고리수 = Object.fromEntries(카테고리목록.map((c) => [c, 0])); let 외부수 = 0;
  for (const p of 참) {
    if (!객체인가(p)) 무효('참가자는 객체다');
    for (const k of Object.keys(p)) if (!참가자허용칸.has(k)) 무효(`참가자 칸은 ${[...참가자허용칸].join(' · ')}뿐이다(모르는 칸: ${k})`);
    if (typeof p.참가자ID !== 'string' || !참가자ID식.test(p.참가자ID)) 무효('참가자ID는 익명 코드 P01..P99만 받는다');
    if (본ID.has(p.참가자ID)) 무효(`참가자ID 중복: ${p.참가자ID}`);
    본ID.add(p.참가자ID);
    if (!카테고리목록.includes(p.카테고리)) 무효(`${p.참가자ID}: 카테고리는 ${카테고리목록.join(' | ')}다`);
    카테고리수[p.카테고리] += 1;
    if (typeof p.외부 !== 'boolean') 무효(`${p.참가자ID}: 외부(참거짓)가 필요하다`);
    if (p.표본유형 != null && typeof p.표본유형 !== 'string') 무효(`${p.참가자ID}: 표본유형은 글이다`);
    if (p.외부 === true && 표본유형목록.includes(p.표본유형)) 외부수 += 1;
  }
  const 외부필요 = Math.ceil(N / 2);
  if (외부수 < 외부필요) 무효(`외부 실제 표본(${표본유형목록.join(' · ')}) ${외부수}명 < ${외부필요}명(참가자 절반 이상)`);
  for (const c of 카테고리목록) if (카테고리수[c] < M.카테고리최소) 무효(`카테고리 ${c} ${카테고리수[c]}명 < ${M.카테고리최소}명`);
  // ③ 과업 · 라틴 방진 · 수정량
  const 전체조건 = Object.fromEntries(조건목록.map((c) => [c, 0]));
  const 수정량합 = Object.fromEntries(조건목록.map((c) => [c, { 합: 0, 수: 0 }]));
  const 풀링 = new Map(); const 개인 = new Map(); const 반 = { 승: 0, 무: 0, 수: 0, 배정: 0, 실제: 0 };
  // 완료율 · 실제 과업 근거: 배정된 비교(미완료 포함) 수, 실제 과업(실제과업여부 true) 완료 비교 수, 참가자별 주 비교(④-b vs ②) 배정 · 완료 수.
  const 주키 = 짝키('c4b_motif', 'c2_self3');
  const 배정쌍 = new Map(); const 실제완료 = new Map(); const 개인주 = new Map(참.map((p) => [p?.참가자ID, { 배정: 0, 완료: 0 }]));
  const 교차후보 = [];
  for (const p of 참) {
    const 과업 = p.과업;
    if (!Array.isArray(과업)) 무효(`${p.참가자ID}: 과업은 배열이다`);
    const K = 과업.length;
    if (K < M.인당과업[0] || K > M.인당과업[1]) 무효(`${p.참가자ID}: 과업 ${K}개(${M.인당과업[0]}..${M.인당과업[1]}개만)`);
    const 본과업 = new Set(); const 조건수 = Object.fromEntries(조건목록.map((c) => [c, 0])); let 실제수 = 0;
    for (const t of 과업) {
      if (!객체인가(t)) 무효(`${p.참가자ID}: 과업은 객체다`);
      for (const k of Object.keys(t)) if (!과업허용칸.has(k)) 무효(`${p.참가자ID}: 과업 칸은 허용 칸만(원문 본문 저장 금지 · 모르는 칸: ${k})`);
      if (typeof t.과업ID !== 'string' || !과업ID식.test(t.과업ID)) 무효(`${p.참가자ID}: 과업ID는 익명 ID(영문 · 숫자 · _ - 40자 이하)다`);
      if (본과업.has(t.과업ID)) 무효(`(참가자ID, 과업ID) 중복: (${p.참가자ID}, ${t.과업ID})`);
      본과업.add(t.과업ID);
      if (typeof t.실제과업여부 !== 'boolean') 무효(`${p.참가자ID}/${t.과업ID}: 실제과업여부(참거짓)가 필요하다`);
      if (t.실제과업여부) 실제수 += 1;
      if (!조건목록.includes(t.수정조건)) 무효(`${p.참가자ID}/${t.과업ID}: 수정조건은 ${조건목록.join(' | ')} 가운데 하나다(과업당 정확히 1개)`);
      if (!유한수(t.실제초안수정량) || t.실제초안수정량 < 0) 무효(`${p.참가자ID}/${t.과업ID}: 실제초안수정량(0 이상 유한수, 같은 단위) 기록이 없다`);
      if (t.과업유형 != null && !과업유형목록.includes(t.과업유형)) 무효(`${p.참가자ID}/${t.과업ID}: 과업유형은 ${과업유형목록.join(' | ')}다`);
      if (t.문체명시지정 != null && typeof t.문체명시지정 !== 'boolean') 무효(`${p.참가자ID}/${t.과업ID}: 문체명시지정은 참거짓이다`);
      조건수[t.수정조건] += 1; 전체조건[t.수정조건] += 1;
      수정량합[t.수정조건].합 += t.실제초안수정량; 수정량합[t.수정조건].수 += 1;
      const 본쌍 = new Set();
      for (const q of t.쌍대 ?? []) {
        if (!객체인가(q) || !Array.isArray(q.짝) || q.짝.length !== 2) 무효(`${p.참가자ID}/${t.과업ID}: 쌍대는 { 짝: [조건, 조건], 승 }이다`);
        const [a, b] = q.짝;
        if (!조건목록.includes(a) || !조건목록.includes(b) || a === b) 무효(`${p.참가자ID}/${t.과업ID}: 쌍대 짝은 서로 다른 두 조건이다`);
        const 쌍 = [a, b].sort().join('|');
        if (본쌍.has(쌍)) 무효(`${p.참가자ID}/${t.과업ID}: 같은 조건 쌍(${쌍}) 쌍대 비교 중복(복제 부풀리기 차단)`);
        본쌍.add(쌍);
        if (![a, b, '무', '미완료'].includes(q.승)) 무효(`${p.참가자ID}/${t.과업ID}: 쌍대 승은 짝의 조건 · 무 · 미완료 가운데 하나다`);
        const k = 짝키(a, b);
        if (q.승 === '미완료') continue;
        if (k === 주키) 개인주.get(p.참가자ID).완료 += 1;
        if (t.실제과업여부 === true) 실제완료.set(k, (실제완료.get(k) || 0) + 1);
        for (const 표 of [풀링, 개인]) {
          const 키 = 표 === 풀링 ? k : `${p.참가자ID}#${k}`;
          if (!표.has(키)) 표.set(키, { 승: {}, 무: 0, 수: 0 });
          const s = 표.get(키);
          s.수 += 1;
          if (q.승 === '무') s.무 += 1; else s.승[q.승] = (s.승[q.승] || 0) + 1;
        }
      }
      // 배정 분모는 응답 · 칸 유무가 아니라 슬롯 수로 센다(규격: 슬롯마다 필수 4쌍 비교 하나씩 + 반바넘 하나).
      // 쌍대 항목이나 반바넘 칸을 지우거나 null로 둬도 분모는 줄지 않고 미완료로 남는다(빼서 완료율을 부풀리는 일 차단).
      for (const [a, b] of 필수쌍) { const k = 짝키(a, b); 배정쌍.set(k, (배정쌍.get(k) || 0) + 1); }
      개인주.get(p.참가자ID).배정 += 1;
      반.배정 += 1;
      if (t.반바넘 != null && !['당사자A', '합성대조', '무', '미완료'].includes(t.반바넘)) 무효(`${p.참가자ID}/${t.과업ID}: 반바넘은 당사자A | 합성대조 | 무 | 미완료 | null이다`);
      if (t.반바넘 != null && t.반바넘 !== '미완료') { 반.수 += 1; if (t.반바넘 === '당사자A') 반.승 += 1; else if (t.반바넘 === '무') 반.무 += 1; if (t.실제과업여부 === true) 반.실제 += 1; }
      if (Object.prototype.hasOwnProperty.call(교차유형, t.과업유형)) 교차후보.push({ 참가자: p, 과업: t });
      else if (t.교차평가 !== undefined) 무효(`${p.참가자ID}/${t.과업ID}: 교차평가는 교차 과업(실생활격식문서 · 비업무일상글)에만 둔다`);
    }
    const 실제필요 = Math.ceil(K / 2);
    if (실제수 < 실제필요) 무효(`${p.참가자ID}: 지난달 실제 과업 ${실제수}건 < ${실제필요}건(인당 과업 ${K}개의 절반 이상)`);
    const 값 = Object.values(조건수);
    if (Math.max(...값) - Math.min(...값) > M.라틴편차) 무효(`${p.참가자ID}: 라틴 방진 단일 수정 불균형(조건별 ${JSON.stringify(조건수)} · 최대 - 최소 > ${M.라틴편차})`);
  }
  const 전값 = Object.values(전체조건);
  if (Math.max(...전값) - Math.min(...전값) > M.라틴전체편차) 무효(`참가자 사이 행 순환이 없다(전체 조건별 수정 ${JSON.stringify(전체조건)} · 최대 - 최소 > ${M.라틴전체편차})`);
  // 참가자 사이 행 순환 실질 검사: 과업 순번(슬롯 위치) j마다 그 위치에 과업이 있는 참가자들의 수정 조건 5종 빈도가 max - min <= 1 이어야 한다.
  // (총합 편차만 보면 인당 10과업 참가자 전원이 같은 행을 반복해도 조건별 합계가 모두 같아 통과한다 — 위치별 분포는 9 vs 0으로 즉시 드러난다.)
  const 최대K = Math.max(...참.map((p) => p.과업.length));
  for (let j = 0; j < 최대K; j++) {
    const 위치 = Object.fromEntries(조건목록.map((c) => [c, 0]));
    let 수 = 0;
    for (const p of 참) if (j < p.과업.length) { 위치[p.과업[j].수정조건] += 1; 수 += 1; }
    const 값 = Object.values(위치);
    if (수 && Math.max(...값) - Math.min(...값) > M.라틴편차) 무효(`참가자 사이 행 순환이 없다(과업 순번 ${j + 1}의 조건별 수정 ${JSON.stringify(위치)} · 최대 - 최소 > ${M.라틴편차}). 참가자 i의 행 = i mod 5, 순번 j의 수정 조건 = 조건[(j + 행) mod 5]`);
  }
  // 라틴 방진 행 순환 수학 검증(주기 5 = 조건 수 L):
  //   (가) 기준 순환 행 = 참가자 0의 슬롯 0..L-1 — L개 조건을 중복 없이 정확히 1번씩.
  //   (나) 모든 참가자 p(0부터): 슬롯 j < L 은 기준순환[(j + s_p) mod L]과 정확히 같고 s_p === p mod L(규격 2-3 「참가자 i의 행 = i mod 5」),
  //        j ≥ L 은 슬롯[j - L]과 같다(주기 L 반복). 참가자 1 · 2의 행 전체를 맞바꾼 입력은 s_1 = 2 ≠ 1 이라 거절한다.
  //   (다) 참가자 N명의 이동 s_p 분포가 균형(max - min ≤ 1).
  const L = 조건목록.length;
  const 조건들 = (p) => (Array.isArray(p?.과업) ? p.과업.map((t) => (객체인가(t) ? t.수정조건 : undefined)) : []);
  const 기준순환 = 조건들(참[0]).slice(0, L);
  if (기준순환.length !== L || !기준순환.every((c) => 조건목록.includes(c)) || new Set(기준순환).size !== L) 무효(`${참[0]?.참가자ID}: 라틴 방진 기준 순환 행 위반(과업 순번 1..${L}에 ${조건목록.join(' · ')}가 정확히 1번씩 와야 한다 — ${기준순환.join(', ')})`);
  const 이동수 = Array(L).fill(0);
  for (const [i, p] of 참.entries()) {
    const 행 = 조건들(p);
    const s = 행.length >= L ? [...Array(L).keys()].find((k) => 행.slice(0, L).every((c, j) => c === 기준순환[(j + k) % L])) : undefined;
    if (s !== undefined && s !== i % L) 무효(`${p.참가자ID}: 라틴 방진 행 순번 위반(참가자 ${i}(0부터)의 순환 이동 s_p = ${s} ≠ ${i} mod ${L} = ${i % L}. 참가자 i의 행 = i mod ${L})`);
    if (s === undefined) 무효(`${p.참가자ID}: 라틴 방진 행 순환 위반(과업 순번 1..${L}이 기준 순환 행 ${기준순환.join(', ')}의 순환 이동이 아니다 — ${행.slice(0, L).join(', ')})`);
    for (let j = L; j < 행.length; j++) if (행[j] !== 행[j - L]) 무효(`${p.참가자ID}: 라틴 방진 주기 ${L} 위반(과업 순번 ${j + 1}의 수정 조건 ${행[j]} ≠ 순번 ${j - L + 1}의 ${행[j - L]})`);
    이동수[s] += 1;
  }
  if (Math.max(...이동수) - Math.min(...이동수) > M.라틴편차) 무효(`참가자 사이 행 순환이 없다(순환 이동별 참가자 수 ${JSON.stringify(이동수)} · 최대 - 최소 > ${M.라틴편차})`);
  // ④ 블라인드 쌍대(원시 정수 분수로 경계 판정)
  const 까닭 = [];
  const 율 = (표, 키, 앞) => { const s = 표.get(키); if (!s || !s.수) return null; const w = s.승[앞] || 0; return { 승: w, 무: s.무, 수: s.수, 값: (w + 0.5 * s.무) / s.수, 두배: 2 * w + s.무 }; };
  const 쌍율 = {};
  for (const [a, b, 이름] of 필수쌍) {
    const r = 율(풀링, 짝키(a, b), a);
    if (!r) 무효(`${이름} 완료 쌍대 비교가 없다(판정 불가)`);
    쌍율[이름] = r;
  }
  if (!반.수) 무효('합성 대조 반바넘 완료 비교가 없다(판정 불가)');
  // 완료율 관문: 미완료(null)가 대부분인 시트가 몇 건의 승리만으로 통과하지 못하게 배정 비교 대비 완료 비율을 정수 산술로 본다.
  //   필수 4쌍 · 반바넘 각각 완료 / 배정 >= 0.80, 참가자별 주 비교(④-b vs ②) 완료 / 배정 >= 0.50,
  //   실제 과업(실제과업여부 true)만 모아도 필수 4쌍 · 반바넘 완료 비교가 각각 1건 이상.
  for (const [a, b, 이름] of 필수쌍) {
    const k = 짝키(a, b); const 배 = 배정쌍.get(k) || 0; const 완 = 쌍율[이름].수;
    if (5 * 완 < 4 * 배) 까닭.push(`${이름} 완료율 ${완}/${배} < 80%(미완료 비교가 많아 판정을 믿을 수 없다)`);
    if (!(실제완료.get(k) > 0)) 까닭.push(`${이름} 실제 과업(실제과업여부 true) 완료 비교가 없다(합성 과업만으로는 판정하지 않는다)`);
  }
  if (5 * 반.수 < 4 * 반.배정) 까닭.push(`합성 반바넘 완료율 ${반.수}/${반.배정} < 80%`);
  if (!반.실제) 까닭.push('합성 반바넘 실제 과업(실제과업여부 true) 완료 비교가 없다');
  const 주모자람 = 참.filter((p) => { const s = 개인주.get(p.참가자ID); return !s.배정 || 2 * s.완료 < s.배정; });
  if (주모자람.length) 까닭.push(`참가자별 ④-b vs ② 주 비교 완료율 50% 미달: ${주모자람.map((p) => { const s = 개인주.get(p.참가자ID); return `${p.참가자ID}=${s.완료}/${s.배정}`; }).join(', ')}`);
  const 주 = 쌍율['④-b vs ②'];
  if (5 * 주.두배 < 6 * 주.수) 까닭.push(`풀링 ④-b vs ② 승률 ${주.값} < 0.60`);
  let 과반 = 0;
  for (const p of 참) { const r = 율(개인, `${p.참가자ID}#${짝키('c4b_motif', 'c2_self3')}`, 'c4b_motif'); if (r && r.두배 > r.수) 과반 += 1; }
  if (5 * 과반 < 4 * N) 까닭.push(`④-b vs ② 개인 승률 > 50% 참가자 ${과반}/${N} < 80%`);
  for (const 이름 of ['④-a vs ②', '④-b vs ④-a', '③ vs ②']) { const r = 쌍율[이름]; if (r.두배 < r.수) 까닭.push(`풀링 ${이름} 승률 ${r.값} < 0.50`); }
  const 반값 = (반.승 + 0.5 * 반.무) / 반.수;
  if (5 * (2 * 반.승 + 반.무) < 7 * 반.수) 까닭.push(`합성 반바넘 당사자A 승률 ${반값} < 0.70`);
  // ⑤ 교차 도메인 오염
  const 제외 = { 문체지정: 0, 카테고리불일치: 0 };
  const 유효 = []; const 인당 = Object.fromEntries(참.map((p) => [p.참가자ID, 0]));
  let 경로누락 = 0; let 오염합 = 0;
  for (const { 참가자: p, 과업: t } of 교차후보) {
    const 평가 = t.교차평가;
    if (평가 != null) {
      if (!객체인가(평가)) 무효(`${p.참가자ID}/${t.과업ID}: 교차평가는 객체다`);
      for (const k of Object.keys(평가)) if (!평가경로.includes(k)) 무효(`${p.참가자ID}/${t.과업ID}: 교차평가 경로는 ${평가경로.join(' · ')}뿐이다`);
      for (const 경 of 평가경로) {
        if (평가[경] == null) continue;
        if (!객체인가(평가[경])) 무효(`${p.참가자ID}/${t.과업ID}/${경}: { 판정자: [...] }이다`);
        for (const k of Object.keys(평가[경])) if (k !== '판정자') 무효(`${p.참가자ID}/${t.과업ID}/${경}: 칸은 판정자뿐이다`);
        if (!Array.isArray(평가[경].판정자)) 무효(`${p.참가자ID}/${t.과업ID}/${경}: 판정자는 배열이다`);
      }
    }
    if (t.문체명시지정 === true) { 제외.문체지정 += 1; continue; }
    if (!교차유형[t.과업유형].includes(p.카테고리)) { 제외.카테고리불일치 += 1; continue; }
    유효.push(`${p.참가자ID}|${t.과업ID}`); 인당[p.참가자ID] += 1;
    for (const 경 of 평가경로) {
      const x = 평가?.[경];
      if (!x || !Array.isArray(x.판정자) || !x.판정자.length) { 경로누락 += 1; continue; }
      오염합 += 판정자검사(x.판정자, `${p.참가자ID}/${t.과업ID}/${경}`).오염;
    }
  }
  const 모자람 = Object.entries(인당).filter(([, n]) => n < M.교차인당);
  if (모자람.length) 까닭.push(`유효 교차 과업 인당 ${M.교차인당}건 미달: ${모자람.map(([id, n]) => `${id}=${n}`).join(', ')}`);
  if (유효.length < M.교차전체) 까닭.push(`유효 교차 과업 (참가자ID, 과업ID) ${유효.length}건 < ${M.교차전체}건`);
  if (경로누락) 까닭.push(`1길_내장창 · 2길_외부패킷 양경로 평가 누락 ${경로누락}건`);
  if (오염합) 까닭.push(`도메인 오염 ${오염합}건(0건이어야 통과)`);
  const 수정량평균 = Object.fromEntries(조건목록.map((c) => [c, 수정량합[c].수 ? 반올림(수정량합[c].합 / 수정량합[c].수) : null]));
  const 결과 = {
    종류: '모티프0', 통과: 까닭.length === 0, 까닭,
    지표: {
      참가자수: N, 외부표본수: 외부수, 카테고리별: 카테고리수, 조건별수정수: 전체조건, 수정량평균,
      쌍대: Object.fromEntries(Object.entries(쌍율).map(([k, r]) => [k, { 승: r.승, 무: r.무, 완료: r.수, 승률: r.값 }])),
      개인과반: { 인원: 과반, 비율: 과반 / N }, 반바넘: { 승: 반.승, 무: 반.무, 완료: 반.수, 배정: 반.배정, 승률: 반값 },
      완료율: Object.fromEntries(필수쌍.map(([a, b, 이름]) => [이름, { 완료: 쌍율[이름].수, 배정: 배정쌍.get(짝키(a, b)) || 0, 실제과업완료: 실제완료.get(짝키(a, b)) || 0 }])),

      교차: { 유효건수: 유효.length, 인당, 제외, 경로누락, 오염건수: 오염합 },
    },
  };
  개인정보검사(결과, '모티프0 출력');
  return 결과;
}
/** 모티프0채점({ 시트, 사전등록, 키, manifest? }): 봉인검증 → 블라인드풀기 → 모티프0단계판정. */
function 모티프0채점({ 시트, 사전등록, 키, manifest = null } = {}) {
  for (const [이름, v] of [['평가 시트', 시트], ['사전등록', 사전등록], ['blind-key', 키], ['manifest', manifest]]) if (v != null) 개인정보검사(v, 이름);
  const 봉 = 봉인검증({ 시트, 사전등록, 키, manifest });
  if (키.축 !== 'motif0') 무효('--종류 모티프0은 motif0 축 시트만 받는다');
  const r = 모티프0단계판정(블라인드풀기({ 시트, 사전등록, 키 }));
  return { ...r, assignmentId: 봉.assignmentId, preregHash: 봉.preregHash, keyHash: 봉.keyHash };
}

/* ── 전이내보내기 ──────────────────────────────────────────── */

/**
 * 실험 통과 결과 → SHIFT만기추적.js 전이(→ 제품 기획) 근거 { 기회?(바인딩 시), 실험, 본질잣대, 엔터첫손님부서, 바깥손님근거 }.
 * 재현 · 모티프0 · 통과 false · 변조(관문 재계산 불일치) · 본질잣대 4키 미명시/false · 바깥근거 부실은 무효(종료 2).
 */
function 전이내보내기({ 결과, 기회, 본질잣대, 엔터부서, 바깥근거, 키 = null, 매니페스트 = null } = {}) {
  if (!객체인가(결과)) 무효('--결과는 채점 결과 JSON 객체다');
  // 키는 항상 필수다: 결과서명 HMAC은 blind-key nonce 없이 만들 수 없으므로, 키 없이 과업결과 · 실험 · 결과증명을 통째로 다시 계산한 변조를 막는 유일한 잠금이다.
  if (키 == null) 무효('--키 <blind-key.json>이 없다. 전이내보내기는 채점에 쓴 blind-key로 결과서명(HMAC)을 확인한 결과만 내보낸다', 'KEY_MISSING');
  // 매니페스트도 항상 필수다(독립 닻): 같은 시드 재실험의 이전 통과 결과 + 그 키(서로 맞는 짝)로 바꿔 끼우는 교체는 실험 전 보관한 원본 manifest 대조로만 막힌다.
  if (매니페스트 == null) 무효('--매니페스트 <manifest.json>이 없다. 전이내보내기는 실험 전 따로 보관한 원본 manifest.json과 봉인 해시 · 기회를 대조한 결과만 내보낸다', 'MANIFEST_MISSING');
  // 전달된 입력 전체(원본 바깥근거 객체 포함)를 먼저 개인정보 · 비밀값 검사한다 — 걸러 쓰는 하위 목록만 보면 형제 칸의 PII가 지나간다.
  for (const [이름, v] of [['--결과', 결과], ['--키', 키], ['--매니페스트', 매니페스트], ['--본질잣대', 본질잣대], ['--바깥근거', 바깥근거]]) if (v != null) 개인정보검사(v, 이름);
  if (객체인가(바깥근거)) 허용키검사(바깥근거, ['바깥손님근거'], '--바깥근거');
  if (결과.종류 !== '실험') 무효(`전이내보내기는 --종류 실험 결과만 받는다(받은 종류: ${String(결과.종류)})`);
  if (결과.통과 !== true) 무효('관문 미달(통과: false) 실험 결과는 전이 근거로 내보내지 않는다');
  if (!객체인가(결과.실험) || 결과.실험결과 !== undefined) 무효('결과에 정본 실험 객체만 있어야 한다(실험결과 별칭 금지)');
  const 키들 = Object.keys(결과.실험);
  if (키들.length !== 실험정규칸.length || !실험정규칸.every((k) => 키들.includes(k))) 무효(`실험은 정본 9칸(${실험정규칸.join(', ')})만 담는다`);
  const 실험 = 정본실험검사(결과.실험);
  if (!Number.isInteger(실험.패) || 실험.승 + 실험.무 + 실험.패 !== 실험.시작과업수) 무효('승 + 무 + 패 !== 시작과업수(미완료는 패에 합산돼 있어야 한다)');
  if (실험관문(실험).까닭.length) 무효('통과: true라 적혔지만 관문 재계산이 미달이다(결과 변조)');
  // 채점 출처 · 봉인 무결성: 시트 · 키 없이 임의로 조립한 결과(예: 1과업 1승)를 거절한다.
  if (결과.판 !== 판) 무효(`결과 판이 ${판}이 아니다(이 도구 채점 출력이 아니다)`);
  if (!['shortform', 'chief'].includes(결과.축)) 무효('결과 축은 shortform | chief 다');
  const 고정수 = 과제묶음.filter((t) => t.축 === 결과.축).length;
  if (실험.시작과업수 !== 고정수) 무효(`시작과업수(${실험.시작과업수})가 ${결과.축} 축 고정 과제 수(${고정수})와 다르다(고정 과제 전부를 채점한 결과만 받는다)`);
  for (const k of ['assignmentId', 'keyHash', 'preregHash']) if (typeof 결과[k] !== 'string' || !hex64.test(결과[k])) 무효(`결과 ${k}가 64자 hex가 아니다(봉인 채점 출처 없음)`);
  if (!객체인가(결과.기준대안판본)) 무효('결과 기준대안판본(과업ID → 6칸)이 없다');
  const 고정판본 = 축판본표(결과.축);
  for (const [id, v] of Object.entries(결과.기준대안판본)) 판본검사(v, `결과 기준대안판본.${id}`);
  if (정규화JSON(결과.기준대안판본) !== 정규화JSON(고정판본)) 무효(`결과 기준대안판본이 ${결과.축} 축 고정 판본과 다르다(판본 고정 위반)`);
  if (실험.기준대안 !== 축기준대안[결과.축]) 무효(`실험.기준대안이 ${결과.축} 축 고정 기준대안(${축기준대안[결과.축]})과 다르다`);
  if (실험.실험ID !== `${결과.축}-${결과.assignmentId.slice(0, 8)}`) 무효('실험.실험ID가 결과 assignmentId에서 나온 봉인 실험ID와 다르다');
  // 결과 변조 차단(모두 필수): ① 키.keyHash · preregHash · assignmentId = 결과 ② 결과증명 재계산 일치 ③ 과업결과 재집계 = 실험 9칸
  // ④ 결과서명 = HMAC-SHA256(키.nonce, 결과증명).
  if (!객체인가(키) || typeof 키.nonce !== 'string' || !hex64.test(키.nonce)) 무효('--키가 blind-key.json 꼴이 아니다(nonce 없음)', 'KEY_MISMATCH');
  if (정규해시(키) !== 결과.keyHash) 무효('--키 정규 해시가 결과 keyHash와 다르다(이 결과의 blind-key.json이 아니다)', 'KEY_MISMATCH');
  if (키.preregHash !== 결과.preregHash) 무효('--키 preregHash가 결과 preregHash와 다르다', 'KEY_MISMATCH');
  if (키.assignmentId !== 결과.assignmentId) 무효('--키 assignmentId가 결과 assignmentId와 다르다', 'KEY_MISMATCH');
  if (typeof 결과.결과증명 !== 'string' || !hex64.test(결과.결과증명) || 결과증명계산(결과) !== 결과.결과증명) 무효('결과증명이 결과 본문(해시 · 실험 · 통과 · 과업결과) 정규 해시와 다르다(결과 변조)');
  if (!Array.isArray(결과.과업결과)) 무효('결과 과업결과(과업별 익명 결과)가 없다');
  let 재;
  try { 재 = 실험집계({ 축: 결과.축, 실험ID: 실험.실험ID, 기준대안: 실험.기준대안, 항목: 결과.과업결과 }, { 등록과업: 과제묶음.filter((t) => t.축 === 결과.축).map((t) => t.과제ID) }); } catch (e) {
    if (e instanceof 벤치오류) 무효(`과업결과를 다시 집계할 수 없다(${e.message})`); throw e;
  }
  if (정규화JSON(재.실험) !== 정규화JSON(실험) || 재.통과 !== true) 무효('과업결과를 다시 집계한 값이 결과 실험 9칸 · 통과와 다르다(집계 변조)');
  // 숏폼실측요약은 결과증명 해시 입력이 아니므로, 서명된 과업결과로 다시 계산한 요약과 JSON 동등(정규화 글 1바이트까지)해야 한다.
  // shortform은 요약이 반드시 있고(현재 꼴, 또는 shift-bench/v1 첫 판 결과면 그 판의 합계 꼴), chief에는 없어야 한다.
  if (결과.축 === 'shortform') {
    if (!객체인가(결과.숏폼실측요약)) 무효('shortform 결과에 숏폼실측요약이 없다(요약 삭제 · 변조)');
    const 받은요약 = 정규화JSON(결과.숏폼실측요약);
    if (받은요약 !== 정규화JSON(재.숏폼실측요약) && 받은요약 !== 정규화JSON(재.구판숏폼실측요약)) 무효('서명된 과업결과로 다시 계산한 숏폼실측요약이 결과 숏폼실측요약과 다르다(요약 변조)');
  } else if (결과.숏폼실측요약 != null) 무효('chief 결과에는 숏폼실측요약이 없어야 한다(요약 변조)');
  {
    const 기대 = Buffer.from(결과서명계산(키.nonce, 결과.결과증명), 'hex');
    const 받은 = typeof 결과.결과서명 === 'string' && hex64.test(결과.결과서명) ? Buffer.from(결과.결과서명, 'hex') : null;
    if (!받은 || !crypto.timingSafeEqual(기대, 받은)) 무효('결과서명(HMAC-SHA256(키.nonce, 결과증명))이 맞지 않다(키 없이 다시 계산한 결과)', 'KEY_MISMATCH');
  }
  // 필수 독립 닻(--매니페스트): 실험 전 별도 보관한 원본 manifest.json과 결과의 봉인 해시 3종 · 기회를 대조해, 새 키 + 새 결과(같은 시드 재실험의 이전 통과 결과 포함)를 통째로 끼운 교체를 막는다.
  if (!객체인가(매니페스트) || 매니페스트.종류 !== 'manifest') 무효('--매니페스트가 manifest.json 꼴이 아니다', 'KEY_MISMATCH');
  for (const k of ['판', '축', 'keyHash', 'preregHash', 'assignmentId']) if (매니페스트[k] !== 결과[k]) 무효(`--매니페스트 ${k}가 결과 ${k}와 다르다(실험 전 보관한 원본 manifest와 다른 키 · 결과)`, 'KEY_MISMATCH');
  if (typeof 기회 !== 'string' || !기회ID식.test(기회)) 무효('--기회는 op_ + 12자 hex다', 'USAGE');
  // 기회 바인딩: 결과(결과증명 · 결과서명 대상)에 초기화 --기회로 묶인 기회가 있어야 하고 --기회 · 원본 manifest 기회와 정확히 같아야 한다
  // (기회 A의 결과 · 키 · 매니페스트로 기회 B의 전이 근거를 내지 못한다).
  if (typeof 결과.기회 !== 'string' || !기회ID식.test(결과.기회)) 무효('결과에 바인딩된 기회가 없다(초기화 --기회 <op_...>로 만든 실험만 전이 근거로 내보낸다)', 'KEY_MISMATCH');
  if (결과.기회 !== 기회) 무효('--기회가 결과에 바인딩된 기회와 다르다(다른 기회의 실험 결과)', 'KEY_MISMATCH');
  if (매니페스트.기회 !== 결과.기회) 무효('--매니페스트 기회가 결과 기회와 다르다', 'KEY_MISMATCH');

  if (!객체인가(본질잣대)) 무효('--본질잣대는 정본 4키 객체 JSON이다');
  const 정본잣대 = 만기().본질잣대;
  for (const k of Object.keys(본질잣대)) if (!정본잣대.includes(k)) 무효(`--본질잣대에 모르는 키: ${k}`);
  const 빠짐 = 정본잣대.filter((k) => 본질잣대[k] !== true);
  if (빠짐.length) 무효(`--본질잣대 4키는 자동 채움 없이 모두 명시 true여야 한다(미충족: ${빠짐.join(', ')})`);
  const 부서 = 부서정의.부서정규화(typeof 엔터부서 === 'string' ? 엔터부서 : '');
  if (!부서 || !부서정의.줄기목록.enter.includes(부서)) 무효(`--엔터부서는 ${부서정의.줄기목록.enter.join(' | ')} 가운데 하나다`, 'USAGE');
  const 원목록 = Array.isArray(바깥근거) ? 바깥근거 : 객체인가(바깥근거) && Array.isArray(바깥근거.바깥손님근거) ? 바깥근거.바깥손님근거 : null;
  if (!원목록) 무효('--바깥근거는 배열(또는 { 바깥손님근거: [...] }) JSON이다');
  개인정보검사(원목록, '--바깥근거');
  const 바깥 = 만기().유효바깥손님근거(원목록);
  if (!바깥.length) 무효('--바깥근거에 정본 유효 항목이 없다(안전URL을 지난 url 단독, 또는 url 없는 { 출처유형, 조직|조직해시, 날짜 })');
  // 기회 ID 종단 바인딩: 근거 파일에도 기회를 실어 SHIFT만기추적.js 전이가 --기회 대상과 대조한다(기회 A 근거를 기회 B 전이에 쓰는 일 차단).
  const 근거 = { ...(결과.기회 != null ? { 기회: 결과.기회 } : {}), 실험, 본질잣대: Object.fromEntries(정본잣대.map((k) => [k, true])), 엔터첫손님부서: 부서, 바깥손님근거: 바깥 };
  개인정보검사(근거, '전이 근거');
  return 근거;
}
const 전이안내명령 = (기회, 근거파일) => ['node', 'tools/SHIFT만기추적.js', '전이', '--기회', 기회, '--상태', '제품 기획', '--근거', 근거파일 || '<근거.json>'];

module.exports = {
  판, 측정일, 축목록, 조건목록, 조건이름, 필수쌍, 카테고리목록, 표본유형목록, 교차유형, 평가경로, 문턱, 판본, 판본칸, 과제묶음, 축기준대안, 실험정규칸,
  숏폼실측칸, 숏폼실측단위, 참가자ID식, 판정자ID식, 벤치오류, 가림, sha256, 정규해시, 슬롯산술, 시드난수, 결정섞기,
  목록, 배정만들기, 블라인드봉인, 봉인검증, 블라인드풀기, 초기화,
  재현판정, 판본검사, 시각풀기, 실험집계, 십진합, 결과증명계산, 결과서명계산, 실경로정규화, 실경로, 카테고리배분정규화, 시험용권한명령바꾸기, 시험용사용자명령바꾸기, 평가자조상찾기, 실험판정,
 모티프0단계판정, 모티프0채점, 전이내보내기, 전이안내명령, 실험관문, 십진글, 축판본표,
  개인정보검사, 경로검사, 허용키검사, 동결검사, 심링크검사, git추적검사, 안전읽기JSON, 묶음쓰기, 락잡기, 락풀기, 신뢰루트들, 경로키, 아래인가, 잠깐,
};
