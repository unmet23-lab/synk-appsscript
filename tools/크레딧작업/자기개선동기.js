#!/usr/bin/env node
'use strict';
/**
 * 자기 개선 계기판을 워크스페이스 「시스템 건강」에 올린다(2026-12-02). 서버 계약은
 * docs/마케팅/온라인마케팅지도/engagement/company/RSI-HEALTH.md.
 *
 *   node tools/크레딧작업/자기개선동기.js [--실행] [--조용히] [--rsi방 <경로>]
 *
 * --실행이 없으면 올리지 않고(원격 호출 0) 판 요약과 서버 검사 결과만 보인다.
 * --실행이면 %LOCALAPPDATA%\synk\rsi\의 최신 스냅샷과 최근 14일 추이, 최근 실행 기록 20건, 멈춤 · 꺼둠 표시, 교훈 10건,
 * 재설계 제안(최신 스냅샷의 후보.재설계와 실행 기록의 제안들)을 판 하나로 묶어 POST /api/rsi-health/snapshot으로 올린다.
 * 서버가 돌려준 판단은 같은 방의 workspace-decisions.json에 임시 파일을 거쳐 바꿔 넣는다. 자기개선.js 사전확인이 「안 함」 제안을 걸러 낸다.
 * 이 파일은 PC 앱(desktop/src/rsi-health.cjs)도 쓰므로 둘 다 workspace-decisions.json.lock을 잡은 채 읽고 합치고 바꿔 넣는다.
 * 올릴 때는 워크스페이스에서 발급한 업로드 전용 토큰 하나만 Authorization: Bearer로 싣는다. 계정 로그인, 쿠키, 로그아웃이 없고,
 * 이 토큰으로는 보기 · 판단 · 토큰 관리를 하지 못한다(서버가 막는다). 토큰은 SYNK_RSI_UPLOAD_TOKEN 또는 Windows 자격 보관소
 * SYNK/RSI/workspace-upload-token({ origin, token })에서 읽고, 저장은 「토큰저장」으로 한다:
 *
 *   node tools/크레딧작업/자기개선동기.js 토큰저장 [--주소 <워크스페이스 주소>] [--표준입력]
 *
 * 모든 글은 시스템건강.다듬기로 홈 경로 · 사용자 이름 · 토큰 · 이메일을 가리고, 남은 PC 절대 경로와 비밀값 꼴도 가린다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const 시스템건강 = require('../시스템건강.js');

const 판단파일이름 = 'workspace-decisions.json';
const 업로드자격이름 = 'SYNK/RSI/workspace-upload-token';
const 기본출처 = 'https://workspace.synk.im';
const 자격스크립트경로 = path.join(__dirname, '..', 'sns-자격.ps1');
// 서버(rsi-health.mjs)의 RSI_UPLOAD_TOKEN_SHAPE와 같은 꼴: 공백 · 제어 문자 없는 ASCII 32~200자.
const 토큰꼴 = /^[!-~]{32,200}$/;
const 토큰없음글 = '시스템 건강 업로드 전용 토큰이 없어요. 워크스페이스 「시스템 건강」에서 토큰을 발급해 저장해 주세요.';
const 서버모듈 = path.join(__dirname, '..', '..', 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company', 'rsi-health.mjs');
const 기록꼴 = /^\d{12}-[0-9a-f]{6}$/;
const 날꼴 = /^\d{4}-\d{2}-\d{2}$/;
// 서버(rsi-health.mjs)의 RSI_PROPOSAL_ID와 같은 꼴: 공식 해시 16자리 또는 영문 · 숫자 · 콜론 · 밑줄 · 붙임표 4~64자. 마침표는 받지 않는다.
const 아이디꼴 = /^(?:[0-9a-f]{16}|[A-Za-z0-9:_-]{4,64})$/;
const 금지열쇠 = new Set(['__proto__', 'constructor', 'prototype']);
const 하루ms = 24 * 3600000;
const 한도 = Object.freeze({ 추이: 14, 후보: 12, 제안: 30, 실행: 20, 교훈: 10, 파일: 5 });
// 공유 파일 잠금(desktop/src/rsi-health.cjs와 같은 규칙): <파일>.lock을 wx로 만들고 30ms씩 50번까지 기다린다.
// 30초 넘은 잠금은 <파일>.lock.reclaim을 wx로 잡은 한 쪽만 치운다. 120초 넘게 남은 회수 잠금은 끊긴 쪽이 남긴 것으로 본다.
const 잠금규칙 = Object.freeze({ 기다림ms: 30, 횟수: 50, 낡음ms: 30000, 회수낡음ms: 120000 });
// 서버(rsi-health.mjs)의 RSI_PC_PATH · RSI_SECRET과 같은 꼴. 가린 뒤에도 남으면 그 글을 통째로 버린다.
const PC경로 = /(?:^|[^A-Za-z0-9])[A-Za-z]:[\\/]|\\\\[A-Za-z0-9.$_-]+\\|(?:^|[\s"'(=])\/(?:Users|home|root)\/|(?:^|\s)~[\\/]|%(?:LOCALAPPDATA|APPDATA|USERPROFILE|HOMEPATH|TEMP)%|\bAppData[\\/]/i;
// 이메일은 끝 마디가 영문 두 글자 이상일 때만 본다(node@22.11.0 같은 꾸러미@판 표기는 이메일이 아니다).
// 사용자 이름은 한글 같은 유니코드 글자와 숫자도 받는다(홍길동@example.com).
const 메일꼴 = /[\p{L}\p{N}._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/giu;
// 인증 머리말의 Bearer 토큰. 공백 · 따옴표 · 괄호 앞까지 한 덩이로 보아 !#$%@ 같은 글자가 섞여도 통째로 가린다
const 베어러꼴 = /\bBearer\s+[^\s"'<>()[\]{}]{8,}/gi;
const 비밀꼴 = /[\p{L}\p{N}._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b|\bBearer\s+[^\s"'<>()[\]{}]{8,}|\bsk-(?:ant-)?[A-Za-z0-9_-]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bAKIA[0-9A-Z]{16}\b|\bxox[abprs]-[A-Za-z0-9-]{10,}|\bAIza[0-9A-Za-z_-]{30,}|\b(?:password|passwd|secret|token)\s*[:=]|비밀번호\s*[:=]/iu;
// 계기판 재설계 후보에는 「얻는 것」이 없다. 영역마다 유호님이 얻는 것을 한 줄로 붙인다.
const 영역이득 = Object.freeze({
  지침: '핵심 문서가 짧아져 AI가 규칙을 빠뜨리지 않고 따라요.',
  관문: '반응이 큰 편이 관문에 막히지 않고 제때 나가요.',
  완성도: '같은 흠을 사람이 다시 잡지 않아도 돼요.',
  수집: '끊긴 수집이 다시 돌아 참고 자료가 제때 쌓여요.',
  속도: '같은 검수를 여러 번 돌리는 시간이 줄어요.',
});
const 주의상태 = Object.freeze({ 되돌림: '자동 되돌림', 되돌리기실패: '되돌리기 실패', 끊김: '끊긴 실행', 수동되돌림: '직접 되돌림', 미검증종료: '검증 못 한 개선' });
const 판단상태 = ['승인', '보류', '안 함'];
const 워크스페이스출처 = '워크스페이스';
const 솔리오출처 = '솔리오';

function 기본RSI방(env = process.env) {
  return env.SYNK_RSI_DIR
    || path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'rsi');
}
// 앞에 붙은 UTF-8 BOM은 지우고 읽는다. 정규식에는 눈에 안 보이는 글자를 그대로 넣지 않고 ASCII 이스케이프로 쓴다.
function JSON읽기(파일) {
  try { return JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; }
}
const 때ms = (v) => { const ms = Date.parse(typeof v === 'string' ? v : ''); return Number.isFinite(ms) ? ms : -Infinity; };
// 비었거나 참거짓이거나 0 이하의 수는 때가 아니다(new Date(null)이 1970-01-01이 되지 않게).
const KST날 = (때) => {
  if (때 == null || 때 === '' || typeof 때 === 'boolean' || (typeof 때 === 'number' && 때 <= 0)) return '';
  const ms = new Date(때).getTime();
  return Number.isFinite(ms) ? new Date(ms + 9 * 3600000).toISOString().slice(0, 10) : '';
};
// 없는 날(2026-13-01, 2026-12-32)도 예외 없이 거짓이다.
const 실제날 = (v) => {
  if (typeof v !== 'string' || !날꼴.test(v)) return false;
  const ms = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === v;
};
const 수 = (v) => (Number.isSafeInteger(v) && v >= 0 && v <= 1000000 ? v : null);
const 백분율 = (v) => (Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : null);
/** 제안 id로 쓸 수 있는 값인가: 꼴이 맞고, 객체 열쇠 이름이 아니고, 비밀값이나 PC 경로처럼 보이지 않는다. */
const 아이디맞나 = (v) => typeof v === 'string' && 아이디꼴.test(v) && !금지열쇠.has(v) && !비밀꼴.test(v) && !PC경로.test(v);
/** 제목 맞대기용 정규화(띄어쓰기 차이와 한글 조합 차이를 같은 제목으로 본다). 제안 id 공식에는 쓰지 않는다. */
const 제목정규 = (v) => String(v ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();

/** 글을 n 코드 단위까지 자르되, 이모지 같은 대리 쌍을 반쪽으로 남기지 않는다. */
function 안전하게자르기(글, n) {
  let s = String(글 ?? '').slice(0, Math.max(0, n));
  const 끝 = s.charCodeAt(s.length - 1);
  if (끝 >= 0xD800 && 끝 <= 0xDBFF) s = s.slice(0, -1);
  return s.toWellFormed();
}

/** PC 절대 경로를 가린다. 띄어쓰기가 든 폴더 이름(D:\Client Work\…)도 경로 끝까지 한 덩이로 가린다. */
function 경로가리기(글) {
  return 글
    // 따옴표로 감싼 절대 경로는 띄어쓰기가 있어도 통째로 가린다. 큰따옴표 안의 작은따옴표(Kim's PC)에서 끊기지 않게 두 따옴표를 따로 본다
    .replace(/"(?:[A-Za-z]:[\\/]|\\\\[A-Za-z0-9.$_-]+\\)[^"\r\n]*"|'(?:[A-Za-z]:[\\/]|\\\\[A-Za-z0-9.$_-]+\\)[^'\r\n]*'/g, (m) => `${m[0]}<경로>${m[0]}`)
    .replace(/"\/(?:Users|home|root)\/[^"\r\n]*"|'\/(?:Users|home|root)\/[^'\r\n]*'/gi, (m) => `${m[0]}<집>${m[0]}`)
    // 따옴표 없는 역빗금 경로는 띄어쓰기가 든 중간 폴더까지 마지막 역빗금 뒤 이름 끝까지 가린다. 마디 사이는 역빗금만 본다.
    // 빗금(/)을 마디로 보지 않아야 「C:\Users\x\synk 에서 docs/현장노트/AI_CLI.md 정리」의 한글 문장과 저장소 상대 경로를 먹지 않는다.
    .replace(/(^|[^A-Za-z0-9])[A-Za-z]:\\(?:[^\r\n"'<>|;,:\/]*\\)*[^\s"'<>|\/]*/g, '$1<경로>')
    .replace(/\\\\[A-Za-z0-9.$_-]+\\(?:[^\r\n"'<>|;,:\/]*\\)*[^\s"'<>|\/]*/g, '<경로>')
    // 따옴표 없는 빗금 경로는 띄어쓰기 앞까지만 가린다(띄어쓰기 뒤가 폴더인지 문장인지 가를 수 없다. 따옴표로 감싼 경로는 위에서 통째로 가렸다)
    .replace(/(^|[^A-Za-z0-9])[A-Za-z]:\/[^\s"'<>|]*/g, '$1<경로>')
    .replace(/(^|[\s"'(=])\/(?:Users|home|root)\/[^\s"'<>|]*/gi, '$1<집>')
    .replace(/(^|\s)~[\\/][^\s"'<>|]*/g, '$1<집>')
    .replace(/%(?:LOCALAPPDATA|APPDATA|USERPROFILE|HOMEPATH|TEMP)%[^\s"'<>|]*/gi, '<경로>')
    .replace(/\bAppData[\\/][^\s"'<>|]*/gi, '<경로>');
}

/** 이메일(한글 사용자 이름 포함)과 Bearer 토큰을 가린다. */
const 메일토큰가리기 = (글) => 글.replace(메일꼴, '<메일>').replace(베어러꼴, 'Bearer [가림]');

/**
 * 글 하나를 서버로 보낼 꼴로 가린다. 다듬기가 홈 폴더만 <집>으로 바꾸고 뒤 폴더를 남기지 않게 경로는 다듬기 앞에서 먼저 가린다.
 * 이메일도 다듬기 앞에서 가린다. 다듬기는 영문 사용자 이름만 이메일로 보아, 「김유호123@…」의 한글 이름을 남긴 채 뒤만 가린다.
 * 다듬기 뒤에 남은 PC 절대 경로와 비밀값 꼴도 가린다. 그래도 남으면 비운다.
 */
function 가리기(값, n = 200) {
  let 글 = 시스템건강.다듬기(메일토큰가리기(경로가리기(String(값 ?? '').slice(0, 4000))), Math.max(n * 2, 400));
  글 = 메일토큰가리기(경로가리기(글))
    .replace(/\b(?:sk-(?:ant-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{30,})/g, '[가림]')
    .replace(/\b(password|passwd|secret|token)\s*[:=]\s*\S*/gi, '$1 [가림]')
    .replace(/비밀번호\s*[:=]\s*\S*/g, '비밀번호 [가림]')
    .replace(/\s+/g, ' ').trim();
  if (PC경로.test(글) || 비밀꼴.test(글)) return '';
  return 안전하게자르기(글, n).trim();
}

/** 저장소 안의 상대 경로만 남긴다. 절대 경로나 「..」가 있으면 버린다. */
function 저장소경로(값) {
  if (typeof 값 !== 'string') return '';
  const p = 값.replace(/\\/g, '/').replace(/^\.\/+/, '').trim();
  if (!p || p.length > 200 || /^[A-Za-z]:/.test(p) || p.startsWith('/') || p.includes(':') || /[\u0000-\u001f\u007f]/.test(p)) return '';
  if (p.split('/').some((x) => x === '..' || x === '.' || x === '')) return '';
  if (PC경로.test(p) || 비밀꼴.test(p) || !p.isWellFormed()) return '';
  return p;
}
const 파일들 = (목록) => [...new Set((Array.isArray(목록) ? 목록 : []).map(저장소경로).filter(Boolean))].slice(0, 한도.파일);

/**
 * 제안의 안정적인 id. 제안에 쓸 만한 id가 있으면 그대로, 없으면 sha256(영역:제목)의 앞 16자.
 * 객체 열쇠 이름(__proto__ 등)이나 비밀값 · PC 경로처럼 보이는 id는 쓰지 않고 해시로 만든다.
 */
function 제안아이디(제안 = {}, 제목) {
  const x = typeof 제안 === 'string' ? { 영역: 제안, 제목 } : (제안 || {});
  if (아이디맞나(x.id)) return x.id;
  const 정규 = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  return crypto.createHash('sha256').update(`${정규(x.영역 || '제안')}:${정규(x.제목)}`, 'utf8').digest('hex').slice(0, 16);
}

function 스냅샷들(RSI방) {
  const 방 = path.join(RSI방, 'snapshots');
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(방).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n) && 실제날(n.slice(0, 10))).sort(); } catch { return []; }
  return 이름들.map((n) => ({ 날: n.slice(0, 10), 값: JSON읽기(path.join(방, n)) })).filter((x) => x.값 && typeof x.값 === 'object');
}

function 실행기록들(RSI방, 개수 = 한도.실행) {
  const 방 = path.join(RSI방, 'runs');
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(방).filter((n) => 기록꼴.test(n)); } catch { return []; }
  return 이름들.sort().reverse().map((id) => ({ id, ...(JSON읽기(path.join(방, id, '기록.json')) || {}) }))
    .filter((r) => r.version === 1).slice(0, 개수);
}

function 교훈들(RSI방, 개수 = 한도.교훈) {
  try {
    return fs.readFileSync(path.join(RSI방, 'lessons.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((x) => x && typeof x === 'object').slice(-개수);
  } catch { return []; }
}

const 실행날 = (r) => { const d = KST날(r.시작); return 실제날(d) ? d : `${r.id.slice(0, 4)}-${r.id.slice(4, 6)}-${r.id.slice(6, 8)}`; };
const 커밋8 = (v) => (typeof v === 'string' && /^[0-9a-f]{8,40}$/i.test(v) ? v.slice(0, 8).toLowerCase() : '');

function 숫자칸(s) {
  const 지침 = s?.지침 || {}, 완성도 = s?.완성도 || {}, 고르심 = s?.고르심 || {}, 수집 = s?.수집 || {}, 속도 = s?.속도 || {};
  const 낡은 = 지침.낡은곳?.상태 === '측정됨' ? 수((지침.낡은곳.저장소물러남수 || 0) + (지침.낡은곳.저장소사라짐수 || 0)) : null;
  return {
    finish: { bloatedDocs: Array.isArray(지침.비만문서) ? 수(지침.비만문서.length) : null, staleSpots: 낡은 },
    quality: { firstPassRate: 완성도.상태 === '측정됨' ? 백분율(완성도.평균첫판통과율) : null, slipAfterBlock: 완성도.상태 === '측정됨' ? 수(완성도.막기뒤넘김) : null },
    picks: { hitRate: 고르심.상태 === '측정됨' ? 백분율(고르심.전체적중률) : null, collectIssues: 수집.상태 === '측정됨' ? 수(수집.문제수) : null },
    speed: {
      gateMisses: 속도.관문대조?.상태 === '측정됨' ? 수(속도.관문대조.못넘음3배이상) : null,
      reviewChains: 속도.검수반복?.상태 === '측정됨' ? 수(속도.검수반복.사슬2회이상) : null,
    },
  };
}

/** 실행 기록이 마지막으로 바뀐 때: 수동 되돌림 때 · 판정 때 · 끝 · 시작 가운데 읽을 수 있는 가장 늦은 때. */
const 실행최근ms = (r) => Math.max(...[r?.되돌림?.때, r?.판정때, r?.끝, r?.시작].map(때ms));

function 상태보기(RSI방, 최신, 실행들, 지금) {
  if (fs.existsSync(path.join(RSI방, '꺼둠'))) return { status: '꺼둠', pauseReason: '' };
  if (fs.existsSync(path.join(RSI방, '멈춤.json'))) {
    const v = JSON읽기(path.join(RSI방, '멈춤.json'));
    return { status: '멈춤', pauseReason: 가리기(v?.까닭 || '이전 자동 개선이 되돌려져 멈췄어요', 200) };
  }
  const 오늘ms = Date.parse(`${KST날(지금)}T00:00:00Z`);
  if (!최신) return { status: '주의', pauseReason: '아직 계기판 판이 없어요' };
  if (오늘ms - Date.parse(`${최신.날}T00:00:00Z`) >= 2 * 하루ms) return { status: '주의', pauseReason: `마지막 계기판 판이 ${최신.날}이에요` };
  if (최신.값.원격미확인) return { status: '주의', pauseReason: '오늘 판은 원격 기준을 확인하지 못한 채 재었어요' };
  const 이레전 = new Date(지금).getTime() - 7 * 하루ms;
  // 오래전에 반영한 커밋을 어제 손으로 되돌렸으면 그 되돌림 때로 7일을 센다
  const 걸림 = 실행들.find((r) => 주의상태[r.상태] && 실행최근ms(r) >= 이레전);
  if (걸림) return { status: '주의', pauseReason: `최근 7일 안에 ${주의상태[걸림.상태]} 기록이 있어요` };
  return { status: '정상', pauseReason: '' };
}

/** RSI 방에서 서버로 올릴 판 하나를 묶는다(원격 호출 없음). */
function 스냅샷묶기({ RSI방 = 기본RSI방(), 지금 = new Date() } = {}) {
  const 모든판 = 스냅샷들(RSI방);
  const 최신 = 모든판.at(-1) || null;
  const s = 최신?.값 || null;
  const 실행들 = 실행기록들(RSI방);
  const 교훈 = 교훈들(RSI방);
  const 최신날 = 실제날(s?.기준날) ? s.기준날 : 최신?.날 || null;

  // 최근 14일은 달력으로 센다: KST 오늘과 그 앞 13일 안의 판만 싣는다(빠진 날이 있어도 더 옛 판을 끌어오지 않는다).
  const 오늘ms = Date.parse(`${KST날(지금)}T00:00:00Z`);
  const trend = 모든판.filter(({ 날 }) => {
    const ms = Date.parse(`${날}T00:00:00Z`);
    return Number.isFinite(오늘ms) && ms >= 오늘ms - (한도.추이 - 1) * 하루ms && ms <= 오늘ms;
  }).map(({ 날, 값 }) => {
    const m = 숫자칸(값);
    return { date: 날, staleSpots: m.finish.staleSpots, bloatedDocs: m.finish.bloatedDocs, firstPassRate: m.quality.firstPassRate, hitRate: m.picks.hitRate };
  });

  const candidates = [];
  for (const c of (Array.isArray(s?.후보?.자동고침) ? s.후보.자동고침 : [])) {
    const p = 저장소경로(c?.경로);
    if (!p || candidates.some((x) => x.path === p)) continue;
    candidates.push({
      path: p,
      expired: 수(Array.isArray(c.만료줄) ? c.만료줄.length : 0) ?? 0,
      stale: 수(Array.isArray(c.낡은줄) ? c.낡은줄.length : 0) ?? 0,
      broken: 수(Array.isArray(c.깨진길) ? c.깨진길.length : 0) ?? 0,
      duplicate: 수(c.중복수 || 0) ?? 0,
    });
    if (candidates.length >= 한도.후보) break;
  }

  const proposals = [];
  // 계기판 제안의 정규화 제목 → id. 실행 기록이 id 없이 같은 제목을 다시 내면 새 카드를 만들지 않고 계기판 제안과 합친다.
  const 계기판제목 = new Map();
  const 넣기 = (raw, { 영역, 출처, 날 }) => {
    if (proposals.length >= 한도.제안 || !raw || typeof raw !== 'object') return;
    const title = 가리기(raw.제목, 160);
    if (!title) return;
    const area = 가리기(raw.영역 || 영역, 20);
    const 같은제목 = 출처 === '실행' && !아이디맞나(raw.id) ? 계기판제목.get(제목정규(raw.제목)) : undefined;
    const id = 같은제목 || 제안아이디({ id: raw.id, 영역: raw.영역 || 영역, 제목: raw.제목 });
    if (출처 === '계기판' && !계기판제목.has(제목정규(raw.제목))) 계기판제목.set(제목정규(raw.제목), id);
    if (proposals.some((x) => x.id === id)) return;
    proposals.push({
      id, area, title,
      gain: 가리기(raw.이득 || 영역이득[raw.영역 || 영역] || '', 300),
      evidence: 가리기(raw.근거 || '', 300),
      question: 가리기(raw.질문 || '이 재설계를 진행할까요?', 300),
      source: 출처,
      seenAt: 실제날(날) ? 날 : KST날(지금),
    });
  };
  for (const x of (Array.isArray(s?.후보?.재설계) ? s.후보.재설계 : [])) 넣기(x, { 영역: x?.영역 || '제안', 출처: '계기판', 날: 최신날 });
  for (const r of 실행들) {
    const 목록 = Array.isArray(r.제안들) ? r.제안들 : Array.isArray(r.제안) ? r.제안 : [];
    for (const x of 목록) 넣기(x, { 영역: '제안', 출처: '실행', 날: 실행날(r) });
  }

  const runs = 실행들.map((r) => {
    const 커밋 = 커밋8(r.커밋);
    const 배운것 = 교훈.find((l) => l?.원본커밋 && r.커밋 && l.원본커밋 === r.커밋);
    const lesson = 배운것 ? 가리기(배운것.걸린기준, 300) : r.상태 === '되돌림' ? 가리기(r.판정까닭 || '', 300) : '';
    // 옛 기록은 후보경로를 글 한 줄로 적었다. 글자마다 쪼개지 않게 목록으로 감싼다.
    const 후보경로 = typeof r.후보경로 === 'string' ? [r.후보경로] : r.후보경로;
    return {
      id: r.id,
      date: 실행날(r),
      state: 가리기(r.상태, 20) || '모름',
      files: 파일들(r.경로들?.length ? r.경로들 : r.시도경로들?.length ? r.시도경로들 : 후보경로),
      commit: 커밋,
      summary: 가리기(r.무엇 || r.까닭 || r.후 || '', 300),
      lesson,
    };
  });

  const lessons = 교훈.map((l) => ({
    date: 실제날(KST날(l.때)) ? KST날(l.때) : KST날(지금),
    files: 파일들(l.경로들),
    reason: 가리기(l.걸린기준 || '', 300),
    commit: 커밋8(l.원본커밋 || l.커밋),
  }));

  return {
    version: 1,
    generatedAt: new Date(지금).toISOString(),
    ...상태보기(RSI방, 최신, 실행들, 지금),
    latestDate: 최신날,
    metrics: 숫자칸(s),
    trend,
    candidates,
    proposals,
    runs,
    lessons,
  };
}

/** 서버의 검사(rsi-health.mjs rsiHealthSnapshotInput)를 그대로 돌린다. 걸리면 던진다. */
async function 검증(판) {
  const { rsiHealthSnapshotInput } = await import(pathToFileURL(서버모듈).href);
  rsiHealthSnapshotInput(판);
  return true;
}

/** 이름 바꾸기가 백신이나 다른 읽기로 잠깐 막히거나 잠금을 기다릴 때 잠시 쉰다. */
function 쉬기(ms) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch { /* 쉬지 못해도 다시 해 본다 */ } }

// 이 프로세스가 지금 잡고 있는 잠금(같은 프로세스 안에서 겹쳐 부르면 다시 잡지 않고 그대로 쓴다).
const 잡은잠금 = new Map();
/** 잠금 파일에 적힌 pid. PC 앱의 JSON 꼴({"pid":…})과 예전 꼴(「pid 표 때」)을 모두 읽고, 못 읽으면 null. */
function 잠금pid(글) {
  try { const v = JSON.parse(글); if (Number.isSafeInteger(v?.pid)) return v.pid; } catch { /* 예전 꼴 */ }
  const m = /^\s*(\d+)(?:\s|$)/.exec(String(글 ?? ''));
  return m ? Number(m[1]) : null;
}
function pid살아있나(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
}
/** 만들기(wx)로 파일을 쥔다. 이미 있으면 false, 쥘 수 없는 자리면 던진다. */
function 만들어쥐기(파일, 글) {
  try { fs.writeFileSync(파일, 글, { encoding: 'utf8', flag: 'wx' }); return true; } catch (e) {
    if (e?.code !== 'EEXIST') throw e;
    return false;
  }
}
/** 잠금이 지금 어떤가: '사라짐' · '새것'(30초 안) · '살아있음'(30초 넘었지만 적힌 프로세스가 산다) · '낡음' · '모름'(읽지 못함) */
function 잠금상태(잠금파일) {
  let 상태;
  try { 상태 = fs.statSync(잠금파일); } catch (e) { return e?.code === 'ENOENT' ? '사라짐' : '모름'; }
  if (Date.now() - 상태.mtimeMs <= 잠금규칙.낡음ms) return '새것';
  let 글;
  try { 글 = fs.readFileSync(잠금파일, 'utf8'); } catch (e) { return e?.code === 'ENOENT' ? '사라짐' : '모름'; }
  return pid살아있나(잠금pid(글)) ? '살아있음' : '낡음';
}
/**
 * 낡은 잠금을 치우고 그 자리에서 새 잠금을 쥔다. 돌려주는 값: '쥠' · '사라짐'(그사이 풀렸다, 바로 다시 쥐어 본다) · '기다림'.
 * 치우는 쪽은 <잠금>.reclaim을 wx로 쥔 한 쪽뿐이다. 그 안에서 잠금을 다시 보고, 여전히 30초 넘었고 적힌 pid가 살아 있지 않을 때만 지운 뒤
 * .reclaim을 놓기 전에 새 잠금을 wx로 쥔다. 그래서 같은 낡은 잠금을 본 두 쪽이 차례로 지우다 남이 막 쥔 새 잠금까지 지우는 일이 없다.
 */
function 낡은잠금회수(잠금파일, 표) {
  const 처음 = 잠금상태(잠금파일);
  if (처음 === '사라짐') return '사라짐';
  if (처음 !== '낡음') return '기다림';
  const 회수파일 = `${잠금파일}.reclaim`;
  const 회수표 = `${JSON.stringify({ pid: process.pid, at: new Date().toISOString(), token: crypto.randomBytes(6).toString('hex') })}\n`;
  let 쥠 = false;
  try { 쥠 = 만들어쥐기(회수파일, 회수표); } catch { return '기다림'; }
  if (!쥠) {
    // 다른 쪽이 치우는 중이다. 120초 넘게 남은 회수 잠금만 끊긴 쪽이 남긴 것으로 보고 치운다(다음 차례에 다시 쥐어 본다).
    try { if (Date.now() - fs.statSync(회수파일).mtimeMs > 잠금규칙.회수낡음ms) fs.unlinkSync(회수파일); } catch { /* 그사이 풀렸다 */ }
    return '기다림';
  }
  try {
    const 다시 = 잠금상태(잠금파일);
    if (다시 === '낡음') {
      try { fs.unlinkSync(잠금파일); } catch (e) { if (e?.code !== 'ENOENT') return '기다림'; }
    } else if (다시 !== '사라짐') return '기다림';
    return 만들어쥐기(잠금파일, 표) ? '쥠' : '기다림';
  } finally {
    try { if (fs.readFileSync(회수파일, 'utf8') === 회수표) fs.unlinkSync(회수파일); } catch { /* 이미 치워졌다 */ }
  }
}
/**
 * 공유 파일 잠금 안에서 fn을 돌린다(동기). 잠금 파일은 wx로 만들고, 다른 쪽이 잡고 있으면 30ms씩 50번까지 기다린다.
 * 30초 넘게 남은 잠금은 적힌 프로세스가 끝났을 때만 회수 잠금(.reclaim) 안에서 치우고 곧바로 새로 쥔다(낡은잠금회수).
 * 끝나면 내 표(token)가 그대로 적힌 잠금만 지운다.
 */
function 파일잠금실행(잠금파일, fn) {
  const 열쇠 = path.resolve(잠금파일);
  if (잡은잠금.has(열쇠)) return fn();
  fs.mkdirSync(path.dirname(열쇠), { recursive: true });
  const 표 = `${JSON.stringify({ pid: process.pid, at: new Date().toISOString(), token: crypto.randomBytes(6).toString('hex') })}\n`;
  for (let i = 0; ; i++) {
    if (만들어쥐기(열쇠, 표)) break;
    const 회수 = 낡은잠금회수(열쇠, 표);
    if (회수 === '쥠') break;
    if (i >= 잠금규칙.횟수) throw Object.assign(new Error(`${path.basename(열쇠)}를 다른 쪽이 잡고 있어 기다리다 멈췄다`), { code: 'LOCKED' });
    if (회수 !== '사라짐') 쉬기(잠금규칙.기다림ms);
  }
  잡은잠금.set(열쇠, 표);
  try { return fn(); } finally {
    잡은잠금.delete(열쇠);
    try { if (fs.readFileSync(열쇠, 'utf8') === 표) fs.unlinkSync(열쇠); } catch { /* 이미 치워졌다 */ }
  }
}

/** 임시 파일을 쓴 뒤 이름 바꾸기로 바꿔 넣는다. Windows에서 잠깐 막히면(EPERM · EACCES · EBUSY) 조금 쉬었다 다시 한다. */
function 바꿔넣기(파일, 글) {
  const 임시 = `${파일}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(임시, 글, { encoding: 'utf8', flag: 'wx' });
    for (let i = 0; ; i++) {
      try { fs.renameSync(임시, 파일); break; } catch (e) {
        if (i >= 4 || !['EPERM', 'EACCES', 'EBUSY'].includes(e?.code)) throw e;
        쉬기(40 * (i + 1));
      }
    }
  } catch (e) {
    try { fs.rmSync(임시, { force: true }); } catch { /* 남은 임시 파일은 다음 저장이 덮지 않는다 */ }
    throw e;
  }
}

/** 판단 파일의 내용 → { 받은때, 판단 } 또는 null(꼴이 아님). 처음 설계의 맵 꼴({ [id]: { status, note, decidedAt } })도 읽는다. */
function 판단꼴(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  if ('판단' in v && !Array.isArray(v.판단)) return null;
  const 줄들 = Array.isArray(v.판단) ? v.판단
    : Object.entries(v).filter(([, d]) => d && typeof d === 'object' && !Array.isArray(d)).map(([id, d]) => ({ id, status: d.status, decidedAt: d.decidedAt, 제목: '', 출처: '맵', ...(typeof d.note === 'string' ? { note: d.note } : {}) }));
  return { 받은때: typeof v.받은때 === 'string' ? v.받은때 : null, 판단: 줄들.filter((d) => d && typeof d.id === 'string' && typeof d.status === 'string') };
}

/** 바꿔 넣기 전의 엄격한 읽기: 파일이 없을 때만 null이다. 막힘(EBUSY · EPERM)이나 깨진 JSON은 던져서 솔리오 판단을 지우지 않는다. */
function 판단파일읽기엄격(파일) {
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) {
    if (e?.code === 'ENOENT') return null;
    throw Object.assign(new Error(`${판단파일이름}을 읽지 못해 그대로 둔다(${e?.code || e?.message})`), { code: 'DECISIONS_UNREADABLE' });
  }
  let 값;
  try { 값 = JSON.parse(글.replace(/^\uFEFF/, '')); } catch {
    throw Object.assign(new Error(`${판단파일이름}이 깨져 있어 그대로 둔다`), { code: 'DECISIONS_UNREADABLE' });
  }
  const 판 = 판단꼴(값);
  if (!판) throw Object.assign(new Error(`${판단파일이름}의 꼴이 맞지 않아 그대로 둔다`), { code: 'DECISIONS_UNREADABLE' });
  return 판;
}

/**
 * 받은 판단을 RSI 방에 쓴다. 잠금을 잡은 채 읽고 합친 뒤 임시 파일을 거쳐 바꿔 넣어, PC 앱이 같은 때 쓴 결정을 잃지 않는다.
 * 이 파일은 PC 앱(desktop/src/rsi-health.cjs)도 「출처: 솔리오」 줄로 쓴다. PC에서 내린 판단은 서버가 모르므로 지우지 않고 남기며,
 * 같은 제안을 두 곳에서 골랐으면 나중에 고른 쪽을 남긴다. 워크스페이스에서 온 줄(출처가 워크스페이스이거나 없는 줄)은 서버 답으로 갈아 끼운다.
 * 솔리오의 「지우기」는 status ''인 줄(지움 표시)로 남는다. 서버의 같은 판단보다 늦으면 지움 표시가 이겨 옛 웹 판단이 되살아나지 않고,
 * 서버에서도 지워졌으면 지움 표시는 할 일을 마쳤으니 버린다. 처음 설계의 맵 꼴 줄(출처 맵)도 서버가 더 새로우면 서버가 이긴다.
 */
function 판단쓰기(RSI방, decisions, 지금 = new Date(), 판 = null) {
  const 파일 = path.join(RSI방, 판단파일이름);
  return 파일잠금실행(`${파일}.lock`, () => {
    const 앞판 = 판단파일읽기엄격(파일);
    const 제목 = new Map((판?.proposals || []).map((p) => [p.id, p.title]));
    const 앞 = new Map((앞판?.판단 || []).map((d) => [d.id, d.제목]));
    const 서버 = (Array.isArray(decisions) ? decisions : [])
      .filter((d) => d && 아이디맞나(d.id) && 판단상태.includes(d.status))
      .map((d) => ({ id: d.id, status: d.status, decidedAt: typeof d.decidedAt === 'string' ? d.decidedAt : null, 제목: 제목.get(d.id) || 앞.get(d.id) || '', 출처: 워크스페이스출처 }));
    const 판단 = [...서버];
    for (const d of (앞판?.판단 || [])) {
      if (!d.출처 || d.출처 === 워크스페이스출처) continue;
      const 지움 = d.출처 === 솔리오출처 && d.status === '';
      if (!지움 && !판단상태.includes(d.status)) continue;
      const i = 판단.findIndex((x) => x.id === d.id);
      if (지움) {
        if (i >= 0 && 때ms(d.decidedAt) > 때ms(판단[i].decidedAt)) 판단[i] = d;
        continue;
      }
      if (i < 0) 판단.push(d);
      else if (때ms(d.decidedAt) > 때ms(판단[i].decidedAt)) 판단[i] = d;
    }
    바꿔넣기(파일, JSON.stringify({ version: 1, 받은때: new Date(지금).toISOString(), 판단 }, null, 2) + '\n');
    return 파일;
  });
}

/**
 * RSI 방의 workspace-decisions.json → { 받은때, 판단: [{id, status, decidedAt, 제목, 출처?, note?}] } 또는 null.
 * 처음 설계의 맵 꼴({ [id]: { status, note, decidedAt } })도 읽는다. 읽지 못하면 null이다(판정용 읽기).
 */
function 판단읽기(RSI방 = 기본RSI방()) {
  return 판단꼴(JSON읽기(path.join(RSI방, 판단파일이름)));
}

/** 「안 함」으로 정한 제안 id들(솔리오 지움 표시 status ''는 빠진다) */
function 안함아이디들(RSI방 = 기본RSI방()) {
  return new Set((판단읽기(RSI방)?.판단 || []).filter((d) => d.status === '안 함').map((d) => d.id));
}

/** 서버 답이 판 올리기의 답 꼴인지 본다. HTML 200이나 판단 목록이 빠진 답으로 판단 파일을 바꾸지 않는다. */
function 판단답확인(답) {
  const 평범 = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const 맞음 = 평범(답) && typeof 답.stored === 'boolean' && Array.isArray(답.decisions)
    && 답.decisions.every((d) => 평범(d) && 아이디맞나(d.id) && 판단상태.includes(d.status));
  if (!맞음) throw Object.assign(new Error('시스템 건강 서버 답의 꼴이 맞지 않아 판단 파일을 그대로 뒀다'), { code: 'BAD_RESPONSE' });
  return 답;
}

// ── 업로드 전용 토큰 ──
// 워크스페이스 「시스템 건강」에서 관리자가 발급한 토큰 하나로 판만 올린다. 작업실 계정 로그인, 쿠키, 로그아웃이 없다.
// 토큰은 Windows 자격 보관소의 SYNK/RSI/workspace-upload-token에 { origin, token } JSON으로 둔다(tools/sns-자격.ps1).

/** 워크스페이스 출처를 맞춘다. https 출처만(시험용 127.0.0.1 · localhost는 http도) 받고, 길 · 쿼리 · 사용자 정보가 붙으면 null이다. */
function 출처맞춤(값) {
  if (typeof 값 !== 'string' || !값.trim()) return null;
  let u;
  try { u = new URL(값.trim()); } catch { return null; }
  const 로컬 = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && 로컬)) return null;
  if (u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '')) return null;
  return u.origin;
}
const 주소오류 = () => Object.assign(new Error('워크스페이스 주소를 확인해 주세요. https 출처(예: https://workspace.synk.im)만 받아요.'), { code: 'BAD_ORIGIN' });

/** tools/sns-자격.ps1로 업로드 토큰 자격을 읽거나 쓴다. 값은 표준 입력으로만 넘기고 명령줄에 싣지 않는다. */
function 자격스크립트(mode, input) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 자격스크립트경로, mode, 업로드자격이름],
    { input, encoding: 'utf8', windowsHide: true, maxBuffer: 1024 * 1024 });
  if (mode === 'get' && r.status === 3) return null;
  if (r.error || r.status !== 0) throw Object.assign(new Error(`Windows 자격 보관소 ${mode} 실패: ${String(r.stderr || '').trim() || r.error?.message || r.status}`), { code: 'CREDENTIAL_STORE' });
  return String(r.stdout || '');
}
function 보관소읽기() {
  if (process.platform !== 'win32') return null;
  const 글 = 자격스크립트('get');
  if (!글) return null;
  try { return JSON.parse(글); } catch { return { 깨짐: true }; }
}
function 보관소쓰기(값) {
  if (process.platform !== 'win32') throw Object.assign(new Error('업로드 토큰은 Windows 자격 보관소에만 저장해요. 다른 PC에서는 SYNK_RSI_UPLOAD_TOKEN 환경 변수를 써 주세요.'), { code: 'CREDENTIAL_STORE' });
  자격스크립트('set', 값);
}

/** 서버 토큰 파일(SYNK_RSI_UPLOAD_TOKEN_FILE → $CREDENTIALS_DIRECTORY/rsi-upload-token.json) → { origin?, token } 또는 null. JSON이나 토큰 한 줄. */
function 파일자격(env = process.env) {
  const 자리 = env.CREDENTIALS_DIRECTORY && path.join(env.CREDENTIALS_DIRECTORY, 'rsi-upload-token.json');
  const 파일 = env.SYNK_RSI_UPLOAD_TOKEN_FILE || (자리 && fs.existsSync(자리) ? 자리 : '');
  if (!파일) return null;
  const 틀림 = () => Object.assign(new Error('업로드 토큰 파일을 읽지 못했거나 꼴이 맞지 않아요.'), { code: 'NO_CREDENTIAL' });
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8').trim(); } catch { throw 틀림(); } // trim은 앞에 붙은 BOM도 지운다
  if (!글.startsWith('{')) return { token: 글 };
  try { const v = JSON.parse(글); return { origin: v.origin, token: v.token }; } catch { throw 틀림(); }
}

/**
 * 올릴 때 쓸 { origin, token }. 토큰은 인자 > SYNK_RSI_UPLOAD_TOKEN > 서버 토큰 파일 > 자격 보관소, 출처는 인자 > SYNK_WORKSPACE_ORIGIN > 토큰과 함께 둔 출처 > 기본값 순이다.
 * 토큰이 없거나 꼴이 틀리면 NO_CREDENTIAL(종료 코드 3)이다. 평문은 어떤 글에도 싣지 않는다.
 */
function 업로드자격({ 토큰, 주소, env = process.env, 자격읽기 = 보관소읽기 } = {}) {
  const 글 = (v) => (typeof v === 'string' ? v.trim() : '');
  const 준토큰 = 글(토큰) || 글(env.SYNK_RSI_UPLOAD_TOKEN);
  const 보관 = 준토큰 ? null : (파일자격(env) || 자격읽기());
  const 쓸토큰 = 준토큰 || 글(보관?.token);
  if (!쓸토큰) throw Object.assign(new Error(토큰없음글), { code: 'NO_CREDENTIAL' });
  if (!토큰꼴.test(쓸토큰)) throw Object.assign(new Error(`업로드 토큰의 꼴이 맞지 않아요. ${토큰없음글}`), { code: 'NO_CREDENTIAL' });
  const origin = 출처맞춤(글(주소) || 글(env.SYNK_WORKSPACE_ORIGIN) || 글(보관?.origin) || 기본출처);
  if (!origin) throw 주소오류();
  return { origin, token: 쓸토큰 };
}

/**
 * 판 하나를 POST /api/rsi-health/snapshot으로 올리고 서버 답(JSON)을 돌려준다. Authorization: Bearer 하나만 싣는다.
 * HTTP 오류, JSON이 아닌 답, 읽지 못한 JSON은 던진다(판단 파일은 부른 쪽이 건드리지 않는다). 401은 UPLOAD_TOKEN_REFUSED다.
 */
const 잠깐재시도상태 = new Set([502, 503, 504]);
const 기본재시도간격 = () => (process.env.NODE_TEST_CONTEXT ? [0, 0] : [1500, 4500]);
const 기본쉬기 = (ms) => new Promise((풀림) => setTimeout(풀림, ms));

// 다시 해 볼 만한 잠깐의 실패인가(엄격 화이트리스트, 2026-12-19 r2 GA1 · GA5). 명시한 일시 네트워크 · 시간 초과 코드만 다시 한다.
// redirect: 'error'로 막힌 이동, 토큰 거절 · 꼴 틀린 답 · HTTP 실패, 압축 손상(Z_*)은 다시 하지 않는다.
// 원인을 알 수 없는 TypeError('terminated')도 다시 하지 않는다(손상된 gzip 등 비일시 원인이 감춰질 수 있다).
const 일시네트워크코드 = new Set(['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'UND_ERR_SOCKET', 'UND_ERR_ABORTED']);
const 거절코드 = new Set(['UPLOAD_TOKEN_REFUSED', 'BAD_RESPONSE', 'UPLOAD_FAILED']);
function 재시도할오류인가(e, { 본문읽기 = false } = {}) {
  if (!e || typeof e !== 'object') return false;
  const 사슬 = [];
  for (let x = e, 깊이 = 0; x && typeof x === 'object' && 깊이 < 6; x = x.cause, 깊이++) 사슬.push(x);
  if (사슬.some((x) => {
    const 코드 = String(x.code || '');
    return 거절코드.has(코드) || /redirect/i.test(코드) || /redirect/i.test(String(x.message || '')) || /^Z_[A-Z_]+$/.test(코드);
  })) return false;
  if (사슬.some((x) => x.name === 'TimeoutError' || x.name === 'AbortError')) return true;
  if (사슬.some((x) => 일시네트워크코드.has(x.code))) return true;
  // 원인 없는 TypeError('fetch failed')(시험의 모의 끊김)만 받는다. 본문 읽기 중에는 받지 않는다.
  if (!본문읽기 && e.name === 'TypeError' && e.message === 'fetch failed' && e.cause == null) return true;
  return false;
}

async function 판올리기({ origin, token, 판, fetchImpl = globalThis.fetch, retryDelaysMs, sleepImpl = 기본쉬기 }) {
  // 502 · 503 · 504와 연결 · 시간 초과처럼 잠깐의 실패만 다시 한다(어떤 간격 배열을 넣어도 최대 두 번, 모두 세 번 시도).
  // 401 · 403 · 500 · 이동(redirect) · 꼴 틀린 답은 바로 던진다.
  const 간격 = (Array.isArray(retryDelaysMs) ? retryDelaysMs.filter((n) => Number.isFinite(n) && n >= 0) : 기본재시도간격()).slice(0, 2);
  const 본문 = JSON.stringify(판);
  const 꼴아님 = () => Object.assign(new Error('시스템 건강 서버 답이 JSON이 아니라 판단 파일을 그대로 뒀다'), { code: 'BAD_RESPONSE' });
  const JSON답인가 = (답) => String(답?.headers?.get?.('content-type') || '').split(';')[0].trim().toLowerCase() === 'application/json';
  let r;
  for (let 시도 = 0; ; 시도++) {
    const 남음 = 시도 < 간격.length;
    try {
      r = await fetchImpl(`${origin}/api/rsi-health/snapshot`, {
        method: 'POST',
        redirect: 'error',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json' },
        body: 본문,
        signal: AbortSignal.timeout(30000),
      });
    } catch (e) {
      if (!남음 || !재시도할오류인가(e)) throw e;
      await sleepImpl(간격[시도]);
      continue;
    }
    if (남음 && 잠깐재시도상태.has(r?.status)) {
      try { await r.body?.cancel?.(); } catch { /* 다시 하기 전에 읽지 않은 답을 버린다 */ }
      await sleepImpl(간격[시도]);
      continue;
    }
    if (r?.ok && JSON답인가(r)) {
      // 200 JSON 답의 본문을 읽다 시간이 지나거나 끊기면 남은 횟수 안에서 다시 한다. 다 읽었는데 JSON이 아니면 바로 BAD_RESPONSE.
      let 글;
      try { 글 = await r.text(); } catch (e) {
        // 손상된 gzip(Z_DATA_ERROR) · 원인 모를 끊김 같은 비일시 실패는 다시 하지 않고 바로 BAD_RESPONSE(판단 파일 불변).
        if (!재시도할오류인가(e, { 본문읽기: true })) throw 꼴아님();
        if (!남음) throw e;
        await sleepImpl(간격[시도]);
        continue;
      }
      try { return JSON.parse(글); } catch { throw 꼴아님(); }
    }
    break;
  }
  const JSON답 = JSON답인가(r);
  const 버리기 = async () => { try { await r.body?.cancel?.(); } catch { /* 읽지 않은 답은 버린다 */ } };
  if (!r.ok) {
    let 값 = null;
    if (JSON답) { try { 값 = await r.json(); } catch { 값 = null; } } else await 버리기();
    const 까닭 = typeof 값?.error === 'string' ? 가리기(값.error, 200) : '';
    const 거절 = r.status === 401;
    throw Object.assign(new Error(`시스템 건강 올리기 실패(${r.status})${까닭 ? `: ${까닭}` : ''}${거절 ? ' 워크스페이스 「시스템 건강」에서 새 토큰을 발급해 토큰저장으로 다시 저장해 주세요.' : ''}`),
      { status: r.status, code: 거절 ? 'UPLOAD_TOKEN_REFUSED' : 'UPLOAD_FAILED', serverCode: typeof 값?.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(값.code) ? 값.code : null });
  }
  // 여기 오면 성공 답인데 JSON이 아니다.
  await 버리기();
  throw 꼴아님();
}

/** 화면에 보이지 않게 토큰을 받아(Read-Host -AsSecureString) 자격 보관소에 둔다. 토큰은 PowerShell 안에서만 다룬다. */
function 대화형토큰저장(출처) {
  if (process.platform !== 'win32') throw Object.assign(new Error('업로드 토큰은 Windows 자격 보관소에만 저장해요. 다른 PC에서는 SYNK_RSI_UPLOAD_TOKEN 환경 변수를 써 주세요.'), { code: 'CREDENTIAL_STORE' });
  const 따옴 = (s) => `'${String(s).replace(/'/g, "''")}'`;
  const script = [
    "$ErrorActionPreference='Stop'",
    "$secure=Read-Host '시스템 건강 업로드 토큰(입력은 화면에 보이지 않아요)' -AsSecureString",
    '$bstr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)',
    'try{$plain=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)}',
    '$plain=$plain.Trim()',
    "if($plain -notmatch '^[!-~]{32,200}$'){[Console]::Error.WriteLine('토큰 꼴이 맞지 않아 저장하지 않았어요.');exit 2}",
    `$json=@{origin=${따옴(출처)};token=$plain} | ConvertTo-Json -Compress`,
    `$json | & powershell.exe -NoProfile -ExecutionPolicy Bypass -File ${따옴(자격스크립트경로)} set ${따옴(업로드자격이름)} | Out-Null`,
    'if($LASTEXITCODE -ne 0){exit 1}',
    `Write-Host ${따옴(`저장했어요. 다음 동기화부터 이 토큰으로 ${출처}에 올려요.`)}`,
  ].join('; ');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], { stdio: 'inherit' });
  if (r.status === 2) throw Object.assign(new Error('토큰 꼴이 맞지 않아 저장하지 않았어요.'), { code: 'USAGE' });
  if (r.error || r.status !== 0) throw Object.assign(new Error('업로드 토큰을 저장하지 못했어요.'), { code: 'CREDENTIAL_STORE' });
}

function 표준입력전부() {
  return new Promise((풀림, 거절) => {
    const 조각 = [];
    process.stdin.on('data', (c) => 조각.push(Buffer.from(c)));
    process.stdin.on('end', () => 풀림(Buffer.concat(조각).toString('utf8')));
    process.stdin.on('error', 거절);
  });
}

/**
 * 「토큰저장」: 토큰을 자격 보관소에 { origin, token }으로 둔다. --표준입력이면 표준 입력의 첫 줄을, 아니면 화면에 보이지 않는 입력 창을 쓴다.
 * 토큰 평문은 표준 출력과 표준 오류 어디에도 쓰지 않는다. 도구는 시험이 바꿔 끼운다.
 */
async function 토큰저장명령({ 주소, 표준입력 }, { 표준입력읽기 = 표준입력전부, 자격쓰기 = 보관소쓰기, 대화형 = 대화형토큰저장, env = process.env } = {}) {
  const 출처 = 출처맞춤(주소 ?? (typeof env.SYNK_WORKSPACE_ORIGIN === 'string' && env.SYNK_WORKSPACE_ORIGIN.trim() ? env.SYNK_WORKSPACE_ORIGIN : 기본출처));
  if (!출처) { console.error(`${주소오류().message}\n${쓰는법}`); return 2; }
  if (!표준입력) {
    try { 대화형(출처); } catch (e) { if (e?.code === 'USAGE') { console.error(e.message); return 2; } throw e; }
    return 0;
  }
  const 토큰 = String((await 표준입력읽기()) ?? '').split(/\r?\n/)[0].trim();
  if (!토큰꼴.test(토큰)) { console.error('토큰 꼴이 맞지 않아 저장하지 않았어요. 워크스페이스에서 받은 토큰 한 줄을 그대로 넣어 주세요.'); return 2; }
  자격쓰기(JSON.stringify({ origin: 출처, token: 토큰 }));
  console.log(`업로드 토큰을 Windows 자격 보관소(${업로드자격이름})에 저장했어요. 주소: ${출처}`);
  return 0;
}

/**
 * 판을 묶어 업로드 전용 토큰으로 올리고 판단을 받아 적는다. 토큰이 없으면 판을 묶기 전에 NO_CREDENTIAL로 멈춘다.
 * 연결은 시험이 바꿔 끼우는 대역(post 하나)이다. 연결을 주면 토큰을 읽지 않고 그 post로 올린다.
 */
async function 동기화({ env, RSI방 = 기본RSI방(env), 연결, 지금 = new Date(), 토큰, 주소, fetchImpl, 자격읽기, retryDelaysMs, sleepImpl } = {}) {
  const 자격 = 연결 ? null : 업로드자격({ 토큰, 주소, 자격읽기, env });
  const 판 = 스냅샷묶기({ RSI방, 지금 });
  await 검증(판);
  const 받은답 = 연결 ? await (await 연결({})).post('/api/rsi-health/snapshot', 판) : await 판올리기({ ...자격, 판, fetchImpl, retryDelaysMs, sleepImpl });
  const 답 = 판단답확인(받은답);
  const 파일 = 판단쓰기(RSI방, 답.decisions, 지금, 판);
  return { 됨: true, 저장: 답.stored, 바뀜: 답.changed === true, 받은때: typeof 답.receivedAt === 'string' ? 답.receivedAt : null, 판단: 답.decisions.length, 제안: 판.proposals.length, 상태: 판.status, 판단파일: 파일 };
}

function 요약(판) {
  return `상태 ${판.status}${판.pauseReason ? `(${판.pauseReason})` : ''}, 기준날 ${판.latestDate || '없음'}, 추이 ${판.trend.length}일, 정리 후보 ${판.candidates.length}, 제안 ${판.proposals.length}, 실행 ${판.runs.length}, 교훈 ${판.lessons.length}`;
}

const 쓰는법 = [
  '쓰는 법: node tools/크레딧작업/자기개선동기.js [--실행] [--조용히] [--rsi방 <경로>]',
  '         node tools/크레딧작업/자기개선동기.js 토큰저장 [--주소 <워크스페이스 주소>] [--표준입력]',
].join('\n');
// 모르는 인자는 옵션처럼 보이는 짧은 글만 되풀이한다. 잘못 붙여 넣은 토큰을 화면에 다시 찍지 않는다.
const 인자보이기 = (a) => (typeof a === 'string' && /^--[A-Za-z가-힣0-9-]{1,20}$/.test(a) ? a : '(가림)');

/** 인자를 앞에서부터 하나씩 읽는다. 경로로 먹은 값은 다시 옵션으로 읽지 않는다. 틀리면 { 오류 }. 첫 인자가 「토큰저장」이면 그 명령의 옵션만 읽는다. */
function 인자읽기(argv) {
  if (argv[0] === '토큰저장') {
    const 옵션 = { 명령: '토큰저장', 주소: null, 표준입력: false };
    for (let i = 1; i < argv.length; i++) {
      const a = argv[i];
      if (a === '--표준입력') 옵션.표준입력 = true;
      else if (a === '--주소') {
        const v = argv[++i];
        if (typeof v !== 'string' || !v.trim() || v.startsWith('--')) return { 오류: '--주소 뒤에 워크스페이스 주소를 주세요.' };
        옵션.주소 = v;
      } else return { 오류: `모르는 인자: ${인자보이기(a)}. 토큰은 인자로 주지 말고 입력 창이나 --표준입력으로 넣어 주세요.` };
    }
    return 옵션;
  }
  const 옵션 = { 실행: false, 조용히: false, RSI방: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--실행') 옵션.실행 = true;
    else if (a === '--조용히') 옵션.조용히 = true;
    else if (a === '--rsi방') {
      const v = argv[++i];
      if (typeof v !== 'string' || !v.trim() || v.startsWith('--')) return { 오류: '--rsi방 뒤에 RSI 방 경로를 주세요.' };
      옵션.RSI방 = v;
    } else return { 오류: `모르는 인자: ${인자보이기(a)}` };
  }
  return 옵션;
}

async function main(argv, 도구 = {}) {
  const 옵션 = 인자읽기(argv);
  if (옵션.오류) { console.error(`${옵션.오류}\n${쓰는법}`); return 2; }
  if (옵션.명령 === '토큰저장') return 토큰저장명령(옵션, 도구);
  const RSI방 = path.resolve(옵션.RSI방 ?? 기본RSI방(도구.env));
  if (!옵션.실행) {
    const 판 = 스냅샷묶기({ RSI방 });
    try { await 검증(판); } catch (e) { console.error(`서버 검사에 걸림: ${e.message}`); return 1; }
    console.log(`올리지 않음(--실행 없음). 서버 검사 통과. ${요약(판)}`);
    if (!옵션.조용히) console.log(JSON.stringify(판, null, 1));
    return 0;
  }
  const r = await 동기화({ RSI방, fetchImpl: 도구.fetchImpl, 자격읽기: 도구.자격읽기, env: 도구.env });
  if (!옵션.조용히) console.log(JSON.stringify(r));
  return 0;
}

if (require.main === module) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => {
    console.error(시스템건강.다듬기(e.stack || e.message, 2000));
    // 3: 사람이 토큰을 발급해 저장해야 함(없음 · 거절), 2: 쓰는 법이나 주소가 틀림, 1: 그 밖
    process.exitCode = ['NO_CREDENTIAL', 'UPLOAD_TOKEN_REFUSED'].includes(e.code) ? 3 : ['USAGE', 'BAD_ORIGIN'].includes(e.code) ? 2 : 1;
  });
}

module.exports = {
  스냅샷묶기, 동기화, 판단읽기, 제안아이디, 검증, 판단쓰기, 안함아이디들, 가리기, 저장소경로, 기본RSI방, 판단파일이름,
  안전하게자르기, 파일잠금실행, 판단답확인, 인자읽기, 제목정규, 아이디맞나, 실제날, KST날, main,
  업로드자격, 판올리기, 재시도할오류인가, 출처맞춤, 업로드자격이름, 기본출처,
};
