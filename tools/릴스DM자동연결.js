#!/usr/bin/env node
'use strict';
/**
 * 릴스 댓글 DM 자동 연결(2026-12-06, 설계 정본 docs/설계_자동화_3대파이프라인_20261206.md 3절 — CA3 · CA4 · CA5 · CA6 · CA9 · CA11 반영).
 *
 * SYNK 예약큐(tools/예약큐예약/run-hidden.py) ④단계가 부른다. 게시된 릴스의 댓글 키워드 DM을 Talk에 등록한다.
 *   2026-12-14부터 상시 승인(유호님 「응, 자동으로 바꿔」) — 버튼을 기다리지 않고 C단계 앞에서 승인으로 바꿔 같은 회차에 등록한다.
 *   SYNK_REELS_DM_STANDING_APPROVAL=off면 예전처럼 유호님 버튼 승인을 기다린다.
 *   A. 폴더 준비 — 기존 등록본이 있는 공용 폴더에 걸린 항목(resource_folder_in_use)에 항목 전용 Drive 폴더를 만들고 곁 파일 dm-폴더.json에 적는다
 *      (원고.json은 사람 소유라 1바이트도 쓰지 않는다 — 12-06 3차 GA10). 인프라 장애만 실패 상한에 세고, 실패 이력 없는 항목부터 돈다(GA4).
 *   B. 승인 요청 — 요청 장부 옆 발송 OS 잠금 안에서 릴스DM승인요청.run(since 필수)으로 승인 전 계획을 준비하고, 새 카드를 텔레그램 액션 버스로
 *      보낸 뒤 같은 계획 지문의 행에만 원자적으로 acknowledge한다(GA3)
 *   C. 승인 실행 — approved 건을 실행클레임 → 요청 장부 claimExecution(open → executing) → 계획 지문 · 의존 파일 재검증 → 현재 원고 재평가(GB2)
 *      → markCommitting → [곁 파일 잠금: 폴더 재대조 → approvePlan] → recordAndRegister → 게시결과 기록 → markApplied (GA2 · GA13 — 요청 장부 exec_status가 단일 심판)
 *      → 3중 확인 → 게시결과 후속 기록(편별 OS 잠금) → done. 실패 · 불확실은 다시 시도하지 않고 needs_reconciliation으로 마감한다.
 *      한 회차 시간 예산(기본 540초)에서 Talk 한 건(최대 420초)을 끝낼 시간이 없거나 --실행최대(기본 2)에 닿으면 다음 회차로 넘긴다.
 *   D. 거절 정리 — rejected 건을 거절클레임 → done_rejected
 *
 *   node tools/릴스DM자동연결.js [--미리보기 | --실행] [--시작 <ISO>] [--최대 <1~20>] [--실행최대 <1~5>] [--폴더준비안함] [--커밋안함]
 *     [--편 <이름>…] [--저장소 <폴더>] [--json]
 *
 * - 데이터 저장소(GB1): git 추적 파일(게시결과.json · 원고.json)과 새 계획 번들, 기록 올리기 대상은 코드가 도는 저장소(운영 사본이면 운영 사본)를
 *   그대로 쓴다 — ③단계가 방금 운영 사본에 적은 게시결과를 바로 본다. git 밖 파일(영상 최종.mp4 · 과거 .tmp/dm-* 등록본)만
 *   읽기 전용 보조 저장소(SYNK_SNS_MEDIA_FALLBACK_ROOT, 운영 사본이면 기본값 공용 작업본)에서 찾는다. --저장소를 주면 보조 저장소는 쓰지 않는다.
 * - 시험 자리나 운영 기본 저장소가 아닌 --저장소에서는 actionStateFile · requestFile을 모두 지정해야 하고, 아니면 코드 2로 시작하지 않는다(GB3).
 * - 운영 기본 저장소는 등록된 운영 사본이나 고정 공용 작업본 자리(~/Documents/SYNK-appsscript)뿐이다. 개발 워크트리 · 독립 복제본도
 *   위 격리 조건을 채워야 돈다(12-06 2차 GB2 · 3차 GA9). 텔레그램 답장에는 정형 문구만 싣는다(GA5).
 * - 잠금 획득 순서(N10): ① 발송 OS 잠금 → ② 편별 OS 잠금 → ③ 편 잠금(작업실_처리중.lock) → ④ 액션 상태 잠금 → ⑤ SQLite 트랜잭션(가장 안쪽).
 * - 승인 요청 발송 · 승인 실행 · 거절 정리는 이 사본의 계획 묶음 폴더 안 계획이고 --편 범위 안인 건만 다룬다(12-06 2차 GB1 · CB1).
 * - 게시결과 후속 기록은 편별 OS 잠금 + 작업실예약 편 잠금(게시/작업실_처리중.lock) 안에서, 읽은 원문이 그대로일 때만 쓴다.
 *   Talk 등록 뒤 이 기록이 막히면 done이 아니라 등록 코드와 함께 needs_reconciliation으로 남긴다(12-06 2차 GB5 · GB8).
 *
 * - SYNK_REELS_DM_AUTO=off면 아무것도 하지 않고 0으로 끝난다.
 * - --시작이 없으면 max(2026-11-30T00:00+09:00, 지금 − 14일)부터 본다(과거 편 폭주 차단, CA3). 한 회차 새 승인 요청 · 폴더 준비는 --최대(기본 2, 12-07 5에서 낮춤)건까지.
 * - 시험 자리(NODE_TEST_CONTEXT 또는 저장소가 OS 임시 폴더 아래)에서는 fetchImpl · actionStateFile · bindingFile · recordAndRegister ·
 *   장부올리기를 명시하지 않은 단계(텔레그램 · Drive · Talk · 커밋)를 건너뛴다(CA6).
 * - 종료 코드: 0 정상 · 2 사람이 볼 것(issues · needsReconciliation · 대조 필요 마감 · 격리 거절)이 있음 · 1 실행 오류.
 * 시험: node --test tests/릴스DM자동연결.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const { 공용임시 } = require('./lib/공용임시.js');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');

const 뿌리 = path.resolve(__dirname, '..');
const 하한시각 = Date.parse('2026-11-30T00:00:00+09:00');
const 기본기간ms = 14 * 86_400_000;
// 12-07 헤르메스 소음 정리 — 한 회차 새 승인 카드가 5통 연타로 쏟아지지 않게 기본을 2건으로 낮춘다(승인 경로는 그대로, --최대 1~20 유지)
const 기본최대 = 2;
const 종류 = 'reels-dm';
const 해시식 = /^[a-f0-9]{64}$/;
const 항목식 = /^\d{2}-[a-z0-9_-]{1,80}$/i;
const 게시물식 = /^[A-Za-z0-9_-]{1,100}$/;
const 코드식 = /^D\d{4,}$/;

const 늦게 = (이름) => { let m; return () => (m ||= require(이름)); };
const 기본승인요청 = 늦게('./릴스DM승인요청.js');
const 기본액션 = 늦게('./lib/텔레그램액션.js');
const 기본폴더준비 = 늦게('./lib/릴스DM폴더준비.js');
const 기본텔레그램보내기 = 늦게('./lib/텔레그램보내기.js');
const 기본게시 = 늦게('./lib/sns-publisher.js');
const 기본등록 = 늦게('./lib/sns-dm-registration.js');
const 기본운영사본 = 늦게('./운영사본.js');
const 기본장부올리기 = 늦게('./lib/장부올리기.js');
const 기본DM = 늦게('./lib/sns-dm.js');
const 기본공용작업본 = 늦게('./lib/공용작업본.js');

const 꺼짐인가 = (env = process.env) => String(env.SYNK_REELS_DM_AUTO || '').trim().toLowerCase() === 'off';
// 2026-12-14 유호님 「응, 자동으로 바꿔」 — 승인 버튼을 기다리지 않고 상시 승인으로 등록한다. SYNK_REELS_DM_STANDING_APPROVAL=off면 예전처럼 버튼을 기다린다
const 상시승인인가 = (env = process.env) => String(env.SYNK_REELS_DM_STANDING_APPROVAL || '').trim().toLowerCase() !== 'off';
const 상시승인출처 = 'standing-approval';
const 상시승인근거 = '상시 승인(유호님 2026-12-14 「응, 자동으로 바꿔」)';

function 임시폴더안(폴더) {
  const 풀기 = (p) => { let q; try { q = fs.realpathSync.native(p); } catch { q = path.resolve(p); } return process.platform === 'win32' ? q.toLowerCase() : q; };
  const r = path.relative(풀기(os.tmpdir()), 풀기(폴더));
  return !(r === '..' || r.startsWith(`..${path.sep}`) || path.isAbsolute(r));
}
const 시험자리인가 = (repo, env = process.env) => Boolean(process.env.NODE_TEST_CONTEXT || env.NODE_TEST_CONTEXT) || 임시폴더안(repo);

/** CA3 — --시작이 없으면 max(2026-11-30 00:00 KST, 지금 − 14일) */
function 기본시작(now = Date.now()) {
  return new Date(Math.max(하한시각, Number(now) - 기본기간ms)).toISOString();
}
function 최대검사(n) {
  const v = n === undefined || n === null ? 기본최대 : Number(n);
  if (!Number.isInteger(v) || v < 1 || v > 20) throw new Error('--최대는 1~20 사이의 정수예요.');
  return v;
}
function 시작검사(since) {
  if (typeof since !== 'string' || !/(?:Z|[+-]\d\d:\d\d)$/.test(since) || !Number.isFinite(Date.parse(since))) {
    throw new Error('--시작은 시간대가 있는 ISO 시각이에요(예: 2026-12-01T00:00:00+09:00).');
  }
  return since;
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const 안쪽 = (뿌리경로, 대상) => {
  const r = path.relative(뿌리경로, 대상);
  return Boolean(r) && !path.isAbsolute(r) && r !== '..' && !r.startsWith(`..${path.sep}`);
};
const 편검사 = (episode) => {
  if (typeof episode !== 'string' || !/^[\p{L}\p{N}_. -]+$/u.test(episode) || /^\.+$/.test(episode) || path.basename(episode) !== episode) {
    throw new Error('편 폴더 이름을 확인해 주세요.');
  }
  return episode;
};

// ── 원자 쓰기 · 기록 올리기 ──────────────────────────────────────────────────

function 원자쓰기(파일, 글) {
  const 임시 = `${파일}.${process.pid}.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.tmp`;
  fs.writeFileSync(임시, 글, { flag: 'wx' });
  try { fs.renameSync(임시, 파일); } finally { try { fs.rmSync(임시, { force: true }); } catch { /* 무시 */ } }
}

/** CA9 — 운영 사본이면 남은장부에 적어 운영 사본 갱신이 올리게 하고, 그 밖(공용 작업본)이면 장부올리기로 그 파일만 올린다 */
async function 기록올리기(repo, 경로들, 메시지, { 운영사본 = 기본운영사본(), 장부올리기 = 기본장부올리기().장부올리기 } = {}) {
  if (운영사본.운영사본인가(repo)) {
    운영사본.남은장부적기(경로들, { 결과: '남음', 이유: '릴스 DM 자동 연결 기록 — 운영 사본 갱신이 올린다' });
    return { 결과: '남은장부' };
  }
  return 장부올리기(경로들, 메시지, { 저장소: repo });
}

// ── 안내 카드 ────────────────────────────────────────────────────────────────

function 핸들찾기(repo, account) {
  try {
    const 계정 = readJson(path.join(repo, 'docs', '마케팅', 'sns-계정.json')).accounts?.[account];
    if (계정?.handle) return String(계정.handle).startsWith('@') ? 계정.handle : `@${계정.handle}`;
  } catch { /* 아래 추정으로 */ }
  return `@${String(account || '').replace(/-instagram$/, '')}`;
}

const 텔레그램한도 = 4096;
/**
 * 텔레그램 승인 카드 — 유호님이 버튼 하나로 판단할 수 있게 편 · 계정 · 릴스 · 키워드 · 자료 · DM 문구 전문 · 공개 답글 전문 · 계획 지문을 보인다.
 * GA12 · N9 — 승인할 문구를 자르지 않는다. parse_mode 없는 평문이라 이스케이프가 필요 없고, 텔레그램 한도(4,096자)를 넘으면 조용히 자르지 않고 거부한다.
 */
function 안내글(item, { handle } = {}) {
  const 자료 = (Array.isArray(item.resources) ? item.resources : []).filter((r) => /^https?:\/\//.test(String(r)));
  const 줄 = [
    '📩 릴스 댓글 DM 등록 승인 요청',
    '',
    `편: ${item.episode}`,
    `계정: ${handle || `@${String(item.account || '').replace(/-instagram$/, '')}`}`,
    `릴스: ${item.url}`,
    `댓글 키워드: 「${item.keyword}」`,
    '전달 자료:',
    ...(자료.length ? 자료.map((r) => `· ${r}`) : ['· (DM 문구 안의 안내만 보내요)']),
    `DM 문구: ${String(item.message ?? '')}`,
    ...(item.publicReply ? [`공개 답글: ${String(item.publicReply)}`] : []),
    `계획 지문: ${String(item.planHash || '').slice(0, 12)}`,
    '',
    '승인하시면 이 릴스에 댓글로 키워드를 남긴 분께 자료 DM이 자동으로 나가고, 최근 7일 댓글도 함께 확인해요.',
  ];
  const 글 = 줄.join('\n');
  if (글.length > 텔레그램한도) throw new Error(`안내 카드가 텔레그램 한도(${텔레그램한도}자)를 넘어요.`);
  // GB8 — 실제 발송 경로의 본문 다듬기(첨부 지시어 [[as_document]] · MEDIA: 무력화, 앞뒤 공백, 글 한도 자르기)가 카드를 바꾸면
  // 승인 화면과 승인할 문구가 달라지므로 보내지 않고 거부한다
  const { 본문다듬기 } = 기본텔레그램보내기();
  if (본문다듬기(글) !== 글) throw new Error('안내 카드에 텔레그램이 바꾸어 보내는 지시어나 길이가 있어요(승인 화면과 문구가 달라짐).');
  return 글;
}

/**
 * GA5 · N9 — 텔레그램 답장 정형 관문. 허용한 문구와 모양을 검사한 정형 칸(편 · 키워드 · 등록 코드 · 상태)만 조립한다.
 * 원시 예외 글(e.message · 등록기 오류 · 파일 경로 · 고객 이름)은 어떤 경로에서도 여기에 들어오지 않는다 — 진단 근거는 액션 state · 로컬 보고에만 남긴다.
 */
function 안전답장(종류, { episode, keyword, code, state } = {}) {
  const 편 = typeof episode === 'string' && /^[\p{L}\p{N}_. -]{1,120}$/u.test(episode) && !/^\.+$/.test(episode) ? episode : '?';
  const 키 = typeof keyword === 'string' && /^[a-z0-9가-힣_-]{1,30}$/i.test(keyword) ? keyword : '?';
  const 코드 = 코드식.test(String(code || '')) ? code : null;
  const 상태 = typeof state === 'string' && /^[a-z_]{1,40}$/.test(state) ? state : 'unknown';
  switch (종류) {
    case '시작안함':
      return `⚠️ 릴스 댓글 DM 등록을 시작하지 않았어요.\n· 편: ${편}\n승인하신 뒤 내용이 달라져 안전하게 멈췄어요. 변경된 원고·요청을 확인해 주세요.`;
    case '승인기록실패':
      return `⚠️ 릴스 댓글 DM 등록을 시작하지 못했어요.\n· 편: ${편}\n· 까닭: 승인 기록을 남기지 못했어요. 이 PC의 실행 로그를 확인해 주세요.`;
    case '등록불확실':
      return `⚠️ 릴스 댓글 DM 등록을 자동으로 끝내지 못했어요.\n· 편: ${편}\n· 키워드: ${키}\n· 상태: ${상태}\n같은 등록이 두 번 생기지 않게 여기서부터는 자동으로 다시 시도하지 않아요. 등록 기록을 대조한 뒤 마무리할게요.`;
    case '흔적실패':
      return `⚠️ 릴스 댓글 DM 등록은 마쳤지만 게시 기록에 등록 코드를 적지 못했어요.\n· 편: ${편}\n· 키워드: ${키}\n· 등록 코드: ${코드 || '?'} (최근 7일 댓글 소급 확인 완료)\n· 까닭: 게시결과 파일 기록에 실패했어요. 이 PC의 실행 로그를 확인해 주세요.\n등록은 그대로 유효해요. 게시 기록에 이 코드를 적는 일은 대조하면서 마무리할게요.`;
    case '완료':
      return `✅ 릴스 댓글 DM 등록을 마쳤어요!\n· 편: ${편}\n· 키워드: ${키}\n· 등록 코드: ${코드 || '?'} (최근 7일 댓글 소급 확인 완료)`;
    default:
      throw new Error('정해지지 않은 답장 종류예요.');
  }
}

// ── 게시결과 후속 기록 ───────────────────────────────────────────────────────

const 기본게시결과잠금폴더 = () => path.join(공용임시(), 'synk-reels-dm-locks');
/** 편별 게시결과 잠금 파일 — 저장소 밖(임시 잠금 폴더)에 두어 git 추적 폴더에 잠금 파일이 남지 않게 한다(GB4) */
function 게시결과잠금경로(repo, episode, 잠금폴더 = 기본게시결과잠금폴더()) {
  const 키 = createHash('sha256').update(`${실경로(repo)}\0${episode}`).digest('hex').slice(0, 32);
  return path.join(잠금폴더, `게시결과-${키}.lock.sqlite`);
}

/**
 * docs/마케팅/<episode>/게시/게시결과.json의 그 인스타 행 후속에 DM 등록 완료 흔적을 멱등으로 덧붙인다 → { changed, relPath }
 * 편별 OS 잠금 안에서 읽고-고치고-쓴다(동시 회차의 쓰기 손실 방지, GB4).
 */
function 게시결과흔적적기({ repo = 뿌리, episode, account, url, code, 잠금폴더, 기다림ms = 30_000 } = {}) {
  편검사(episode);
  if (!코드식.test(String(code || ''))) throw new Error('등록 코드를 확인해 주세요.');
  if (typeof account !== 'string' || !/^[a-z0-9_-]+$/i.test(account)) throw new Error('계정을 확인해 주세요.');
  const { instagramUrl } = 기본DM();
  const 주소 = instagramUrl(url);
  repo = path.resolve(repo);
  const 폴더 = path.resolve(잠금폴더 || 기본게시결과잠금폴더());
  const 잠금파일 = 게시결과잠금경로(repo, episode, 폴더);
  const 안쪽잠금 = path.relative(실경로(repo), 실경로(폴더));
  if (!(안쪽잠금.startsWith('..') || path.isAbsolute(안쪽잠금))) throw new Error('게시결과 잠금 파일은 저장소 밖에 두어야 해요.');
  // CB3 — 기본 잠금 폴더도 잠그기 전에 만든다
  fs.mkdirSync(폴더, { recursive: true });
  const { OS잠금 } = require('./lib/OS잠금.js');
  const 잠금 = OS잠금(잠금파일, { 기다림ms });
  if (잠금.busy) throw new Error('게시결과.json을 다른 회차가 고치고 있어요 — 다음 회차에 다시 적어요.');
  try {
    // GB5 — 작업실예약.js가 같은 편 게시결과를 고칠 때 쓰는 편 잠금(게시/작업실_처리중.lock, wx)도 함께 잡는다. 이미 있으면 양보한다
    const 작업실 = 작업실잠금잡기(repo, episode);
    try { return 흔적쓰기(repo, episode, account, url, code, 주소, instagramUrl, 잠금); } finally { 작업실.풀기(); }
  } finally { 잠금.풀기(); }
}

/**
 * 작업실예약.js withBundleLock과 같은 편 잠금 파일을 만든다 → { 풀기() }. 내가 만든 잠금(같은 토큰)만 지운다.
 * GA7 · N9 — 임시 파일에 잠금 내용을 끝까지 쓰고 fsync한 뒤 linkSync로 잠금 파일을 원자 생성한다. 쓰기 중 ENOSPC나 비정상 종료가 나도
 * 빈 작업실_처리중.lock이 남지 않는다(EEXIST면 이미 잠겨 있다). linkSync를 못 쓰는 파일시스템이면 wx로 만들고 쓰기 실패 시 지운다.
 */
function 작업실잠금잡기(repo, episode) {
  const 게시 = path.join(repo, 'docs', '마케팅', episode, '게시');
  const 파일 = path.join(게시, '작업실_처리중.lock');
  const 토큰 = `${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const 내용 = JSON.stringify({ pid: process.pid, 시작: new Date().toISOString(), 주인: '릴스DM자동연결', 토큰 });
  const 바쁨 = () => new Error('작업실 예약이 이 편 게시결과를 처리 중이에요 — 다음 회차에 다시 적어요.');
  const 끝까지쓰기 = (fd) => { fs.writeFileSync(fd, 내용); fs.fsyncSync(fd); };
  const 임시 = `${파일}.${process.pid}.${토큰}.tmp`;
  let 링크못씀 = false;
  try {
    const fd = fs.openSync(임시, 'wx');
    try { 끝까지쓰기(fd); } finally { fs.closeSync(fd); }
    try { fs.linkSync(임시, 파일); } catch (e) {
      if (e.code === 'EEXIST') throw 바쁨();
      if (!['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV', 'EMLINK'].includes(e.code)) throw e;
      링크못씀 = true;
    }
  } finally { try { fs.rmSync(임시, { force: true }); } catch { /* 무시 */ } }
  if (링크못씀) {
    let fd;
    try { fd = fs.openSync(파일, 'wx'); } catch (e) { if (e.code === 'EEXIST') throw 바쁨(); throw e; }
    try { 끝까지쓰기(fd); fs.closeSync(fd); fd = null; } catch (e) {
      if (fd != null) { try { fs.closeSync(fd); } catch { /* 무시 */ } }
      try { fs.unlinkSync(파일); } catch { /* 무시 */ }
      throw e;
    }
  }
  return {
    풀기() {
      try { if (JSON.parse(fs.readFileSync(파일, 'utf8')).토큰 === 토큰) fs.unlinkSync(파일); } catch { /* 남의 잠금은 지우지 않는다 */ }
    },
  };
}

function 흔적쓰기(repo, episode, account, url, code, 주소, instagramUrl, 잠금) {
  const 게시 = path.join(repo, 'docs', '마케팅', episode, '게시');
  const 파일 = path.join(게시, '게시결과.json');
  const 상태 = fs.lstatSync(파일);
  if (!상태.isFile() || 상태.isSymbolicLink()) throw new Error('게시결과.json이 일반 파일이 아니에요.');
  const 실게시 = fs.realpathSync(게시);
  if (실게시 !== path.join(fs.realpathSync(path.join(repo, 'docs', '마케팅')), episode, '게시') || fs.realpathSync(파일) !== path.join(실게시, '게시결과.json')) {
    throw new Error('게시결과.json의 실제 위치가 편 게시 폴더 밖이에요.');
  }
  const 초기원문 = fs.readFileSync(파일, 'utf8');
  const 원문 = 초기원문.replace(/^\uFEFF/, '');
  const 결과 = JSON.parse(원문);
  const 행들 = [...(Array.isArray(결과.판) ? 결과.판 : []), ...(Array.isArray(결과.추가게시) ? 결과.추가게시 : [])]
    .filter((row) => row && row.계정 === account && (() => { try { return instagramUrl(row.주소) === 주소; } catch { return false; } })());
  if (행들.length !== 1) throw new Error('게시결과에서 이 릴스의 행을 하나로 찾지 못했어요.');
  const [행] = 행들;
  const relPath = path.relative(repo, 파일).split(path.sep).join('/');
  if (행.후속 !== undefined && !Array.isArray(행.후속)) throw new Error('게시결과 행의 후속 칸이 목록이 아니에요.');
  const 후속 = 행.후속 || [];
  const 줄 = `DM 등록 완료: ${code} · registered · catchup_verified=true · ${url}`;
  if (후속.some((x) => typeof x === 'string' && new RegExp(`\\b${code}\\b`).test(x))) return { changed: false, relPath };
  const 다른코드 = 후속.some((x) => typeof x === 'string' && /\bD\d{4,}\b/.test(x));
  if (다른코드) throw new Error('이 릴스의 후속 기록에 다른 등록 코드가 있어요.');
  행.후속 = [...후속, 줄];
  const 들여쓰기 = /^\{\n( +)"/.exec(원문)?.[1].length || 2;
  잠금.지키기();
  // GB5 — 쓰기 직전 원문이 처음 읽은 그대로인지 다시 본다(잠금을 모르는 다른 작업이 같은 편의 다른 행을 고쳤으면 덮지 않는다)
  if (fs.readFileSync(파일, 'utf8') !== 초기원문) throw new Error('게시결과.json이 기록하는 동안 바뀌었어요 — 다음 회차에 다시 적어요.');
  원자쓰기(파일, `${JSON.stringify(결과, null, 들여쓰기)}\n`);
  return { changed: true, relPath, line: 줄 };
}

/** GB6 — 텔레그램 발송이 확정된 상태인가(sending은 확정 전, superseded는 내 발송이 밀려난 것) */
const 발송확정인가 = (status) => typeof status === 'string' && !['sending', 'superseded'].includes(status);

// ── 요청 장부 대조(읽기 전용) ─────────────────────────────────────────────────

function 요청대조(requestFile, { postId, episode, itemId, planHash, planFile, token, 카드받기 }) {
  const 파일 = requestFile || path.join(os.homedir(), 'SYNK_보안', '릴스DM승인요청', '요청.sqlite');
  if (!fs.existsSync(파일)) return '요청 장부가 없어요.';
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(파일, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout=15000');
    const rows = db.prepare('SELECT * FROM requests WHERE post=? OR (episode=? AND item=?)').all(postId, episode, itemId);
    if (rows.length !== 1) return '요청 장부에서 이 게시물을 하나로 찾지 못했어요.';
    const card = JSON.parse(rows[0].card);
    // GA7 — plan_hash가 빈 옛 행은 카드의 planHash로 인정한다(claimExecution의 계획지문SQL과 같은 판정)
    if (rows[0].post !== postId || rows[0].episode !== episode || rows[0].item !== itemId || card.planHash !== planHash || card.planFile !== planFile
        || (rows[0].plan_hash != null && rows[0].plan_hash !== '' && rows[0].plan_hash !== planHash)) {
      return '요청 장부의 게시물 · 계획 지문이 승인한 요청과 달라요.';
    }
    // GA2 — 실행 클레임을 잡은 이 실행(같은 토큰)의 executing 행이어야 한다
    if (token !== undefined && (rows[0].exec_status !== 'executing' || rows[0].exec_token !== token)) {
      return '요청 장부의 실행 상태가 이 승인 실행과 달라요.';
    }
    if (typeof 카드받기 === 'function') 카드받기(card);
    return null;
  } finally { db.close(); }
}

// ── 저장소 고르기 ────────────────────────────────────────────────────────────

const 실경로 = (p) => { let q; try { q = fs.realpathSync.native(p); } catch { q = path.resolve(p); } return process.platform === 'win32' ? q.toLowerCase() : q; };

/** GA9 · N11 — 공용 작업본의 고정 자리. 환경변수로 바꿀 수 없다 */
const 고정공용경로 = () => path.join(os.homedir(), 'Documents', 'SYNK-appsscript');
/** 실경로가 풀릴 때만 그 값(Windows 소문자), 못 풀면 null */
const 엄격실경로 = (p) => {
  try { const q = fs.realpathSync.native(p); return process.platform === 'win32' ? q.toLowerCase() : q; } catch { return null; }
};

/**
 * GB1 — 데이터 저장소(repo)와 읽기 전용 미디어 보조 저장소(mediaFallbackRoot)를 고른다 → { repo, mediaFallbackRoot, 기본저장소 }
 * - --저장소를 주면 그 폴더를 repo로 쓰고, 보조 저장소는 명시(opts.mediaFallbackRoot)하지 않는 한 쓰지 않는다(격리).
 * - 그 밖에는 코드 위치(뿌리)를 repo로 쓴다. 운영 사본이면 ③단계가 방금 적은 게시결과.json · 원고.json이 여기 있다.
 *   git 밖 파일(최종.mp4 · .tmp/dm-*)만 SYNK_SNS_MEDIA_FALLBACK_ROOT 또는 공용 작업본에서 읽기 전용으로 찾는다.
 * - GA9 · N11 — 운영 기본 저장소는 등록된 운영 사본이거나 고정 공용 작업본 자리(~/Documents/SYNK-appsscript, 실경로 비교)일 때뿐이다.
 *   임시 폴더 밖의 미등록 독립 .git 복제본이나 개발 워크트리는 공용작업본() 추정과 상관없이 기본 저장소가 아니다.
 */
function 저장소고르기(opts = {}, env = process.env) {
  const 정리 = (repo, fallback) => {
    const 보조 = fallback ? path.resolve(fallback) : null;
    return { repo, mediaFallbackRoot: 보조 && 실경로(보조) !== 실경로(repo) ? 보조 : null };
  };
  const 운영판 = opts.운영사본 || 기본운영사본();
  const 공용자리 = opts.고정공용경로 || 고정공용경로();
  const 운영사본임 = (p) => {
    let 진짜 = path.resolve(p);
    try { 진짜 = fs.realpathSync.native(p); } catch { /* 없는 폴더는 그대로 */ }
    try { return Boolean(운영판.운영사본인가(path.resolve(p)) || 운영판.운영사본인가(진짜)); } catch { return false; }
  };
  const 기본인가 = (p) => {
    if (운영사본임(p)) return true;
    const 나 = 엄격실경로(p), 공용 = 엄격실경로(공용자리);
    return Boolean(나 && 공용 && 나 === 공용);
  };
  if (opts.repo != null) {
    const repo = path.resolve(opts.repo);
    return { ...정리(repo, opts.mediaFallbackRoot ?? null), 기본저장소: 기본인가(repo) };
  }
  let 보조 = opts.mediaFallbackRoot;
  if (보조 === undefined) {
    if (env.SYNK_SNS_MEDIA_FALLBACK_ROOT) 보조 = env.SYNK_SNS_MEDIA_FALLBACK_ROOT;
    else 보조 = 운영사본임(뿌리) ? (opts.공용작업본 || 기본공용작업본().공용작업본)(뿌리) : null;
  }
  return { ...정리(뿌리, 보조), 기본저장소: 기본인가(뿌리) };
}

// ── 비밀값 가림 ──────────────────────────────────────────────────────────────

/** CB4 — 등록 오류 글을 상태 · 보고 · 답장에 남기기 전에 토큰 · 비밀값 모양을 가린다 */
function 비밀가림(글) {
  return String(글 ?? '')
    .replace(/\b(ya29\.)[\w.-]+/g, '$1***')
    .replace(/\b1\/\/[\w.-]{10,}/g, '1//***')
    .replace(/\bGOCSPX-[\w-]+/g, 'GOCSPX-***')
    .replace(/\b\d{6,}:[A-Za-z0-9_-]{30,}\b/g, '***:***')
    .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, '$1 ***')
    .replace(/\b(client_secret|refresh_token|access_token|id_token|api[_-]?key|token|password|secret)(["']?\s*[:=]\s*["']?)[^\s"',&}]+/gi, '$1$2***')
    .replace(/\s+/g, ' ').trim().slice(0, 300);
}

// ── 폴더 준비 장애 분류 · 발송 잠금 ────────────────────────────────────────────

const 코드오류 = (code, message) => Object.assign(new Error(message), { code });
/**
 * GA4 · N8 — Drive 네트워크 · HTTP · 인증 · 시간 초과 · 서버 5xx만 인프라 장애로 본다(서킷 브레이커가 센다).
 * duplicate_folder · drive_file_resource_unsupported · draft_* · folder_owner_mismatch 같은 항목 고유 오류는 세지 않는다.
 */
const 인프라코드 = new Set(['drive_network', 'drive_timeout', 'drive_unreachable', 'drive_forbidden', 'drive_error', 'drive_response_invalid',
  'drive_response_too_large', 'drive_scope_missing', 'drive_owner_mismatch', 'folder_create_failed', 'folder_create_unconfirmed',
  'ETIMEDOUT', 'ESOCKETTIMEDOUT', 'EAI_AGAIN', 'ENOTFOUND', 'EPIPE', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET']);
function 인프라장애인가(err) {
  const code = String(err?.code || err?.cause?.code || '');
  if (인프라코드.has(code) || /^drive_(?:http|auth|token|registry|connection)_?/.test(code) || /^ECONN/.test(code)) return true;
  if (code) return false;
  const 글 = String(err?.message || err || '');
  return /\bfetch failed\b|\bECONN[A-Z]+\b|\bETIMEDOUT\b|\bsocket hang up\b/i.test(글);
}

/** GA3 — 요청 장부 옆(저장소 밖) 발송 잠금 파일 */
function 발송잠금경로(요청파일) {
  const 파일 = path.resolve(요청파일 || path.join(os.homedir(), 'SYNK_보안', '릴스DM승인요청', '요청.sqlite'));
  return path.join(path.dirname(파일), `${path.basename(파일).replace(/\.sqlite$/i, '')}.발송.lock.sqlite`);
}
/** 12-14 — 「대조 필요」로 멈춘 편을 이어받을 때 두 회차가 같은 편을 함께 잡지 않게 하는 잠금(요청 장부 옆) */
function 이어받기잠금경로(요청파일) {
  const 파일 = path.resolve(요청파일 || path.join(os.homedir(), 'SYNK_보안', '릴스DM승인요청', '요청.sqlite'));
  return path.join(path.dirname(파일), `${path.basename(파일).replace(/\.sqlite$/i, '')}.이어받기.lock.sqlite`);
}

// ── 실행 ─────────────────────────────────────────────────────────────────────

const 기본예산ms = 540_000;
const 건당최대ms = 420_000;
const 기본실행최대 = 2;
// 12-14 — ④ Talk 등록이 한도 · 일시 오류로 끝나지 못한 편은 같은 승인으로 다음 회차가 이어서 부른다. 2시간 회차 기준 약 하루(12번) 이어 본 뒤에도
// 끝나지 않으면 사람이 본다. 사람사유는 다시 불러도 결과가 같은 상태(다른 등록 파일 · 등록 행 없는 catch-up 기록)라 바로 멈춘다
const 등록이어가기최대 = 12;
const 등록이어가기간격ms = 90 * 60_000;
const 이어갈상태 = new Set(['retry_later', 'awaiting_sync', 'pending_catchup', 'registration_locked', 'needs_reconciliation']);
const 사람사유 = new Set(['manifest_conflict', 'journal_without_registration']);
const 사유식 = /^[a-z][a-z0-9_]{2,59}$/;
// GB10 — 폴더 준비(A) 단계는 Drive 장애가 이어져도 승인 실행(C)을 밀지 않게 실패 시도와 시간을 묶는다
const 기본폴더실패최대 = 3;
// 12-14 — 전제가 덜 갖춰져 실패로 닫힌 승인을 같은 승인으로 다시 여는 상한
const 실패다시열기최대 = 3;
const 폴더준비예산ms = 120_000;
const 기록됨 = new Set(['올림', '올릴 것 없음', '남은장부', '건너뜀', '미룸']);

function 실행최대검사(n) {
  const v = n === undefined || n === null ? 기본실행최대 : Number(n);
  if (!Number.isInteger(v) || v < 1 || v > 5) throw new Error('--실행최대는 1~5 사이의 정수예요.');
  return v;
}

/**
 * 한 회차를 돈다 → 보고서 { mode, since, max, folders, notices, executed, rejected, needsReconciliation, issues, deferred, skipped?, refused? }
 * 주입: 승인요청({ run, acknowledge }) · 승인요청옵션(requestFile · registrationRoot · bundleRoot · historyFor) · 액션(텔레그램액션) · actionStateFile ·
 *   fetchImpl(텔레그램) · driveFetch · registry · bindingFile · ownerEmail · 폴더준비 · approvePlan · recordAndRegister · registerOptions ·
 *   verifyDependencies · 장부올리기 · 운영사본 · mediaFallbackRoot · 게시결과잠금폴더 · 예산ms · 실행최대 · 시계
 */
async function 실행(opts = {}) {
  const {
    write = false, now = Date.now(), env = process.env, episodes = [],
    폴더준비안함 = false, 커밋안함 = false, log = () => {},
    승인요청옵션 = {}, actionStateFile, fetchImpl, 대상: 받는곳, driveFetch, registry, bindingFile, registerOptions = {}, ownerEmail,
  } = opts;
  const 보고 = { mode: write ? '실행' : '미리보기', since: null, max: null, folders: [], notices: [], autoApproved: [], executed: [], rejected: [],
    needsReconciliation: [], deferred: [], retrying: [], resumed: [], reopened: [], issues: [] };
  if (꺼짐인가(env)) return { ...보고, skipped: 'SYNK_REELS_DM_AUTO=off' };

  const { repo, mediaFallbackRoot, 기본저장소 } = 저장소고르기(opts, env);
  const 승인요청 = opts.승인요청 || 기본승인요청();
  const 액션 = opts.액션 || 기본액션();
  const 폴더준비 = opts.폴더준비 || 기본폴더준비();
  const 운영 = opts.운영사본 || 기본운영사본();
  const approvePlan = opts.approvePlan || ((...a) => 기본게시().approvePlan(...a));
  const verifyDependencies = opts.verifyDependencies || ((...a) => 기본게시().verifyDependencies(...a));
  const recordAndRegister = opts.recordAndRegister || ((...a) => 기본등록().recordAndRegister(...a));
  const 문제 = (단계, 대상, 까닭) => { const reason = 비밀가림(까닭?.message || 까닭 || ''); 보고.issues.push({ 단계, ...대상, reason }); log(`⚠ ${단계}: ${reason}`); };

  const since = opts.since == null ? 기본시작(now) : 시작검사(opts.since);
  const 최대 = 최대검사(opts.최대);
  const 실행최대 = 실행최대검사(opts.실행최대);
  Object.assign(보고, { since, max: 최대 });
  for (const e of episodes) 편검사(e);

  // GB3 · CB7 — 시험 자리나 운영 기본 저장소가 아닌 별도 저장소에서는 운영 액션 state · 요청 장부를 건드리지 않는다
  const 시험 = 시험자리인가(repo, env);
  if ((시험 || !기본저장소) && (!actionStateFile || !승인요청옵션.requestFile)) {
    보고.refused = 'isolation_required';
    문제('시작', {}, `${시험 ? '시험 자리' : '별도 저장소'}에서는 actionStateFile과 requestFile을 모두 따로 지정해야 해요(운영 액션 · 요청 장부 보호).`);
    return 보고;
  }

  // CA6 — 시험 자리에서는 명시한 단계만 바깥(텔레그램 · Drive · Talk · git)을 부른다
  const 텔레그램됨 = !시험 || Boolean(actionStateFile && fetchImpl);
  const 드라이브됨 = !시험 || Boolean(driveFetch && bindingFile);
  const 톡됨 = !시험 || Boolean(opts.recordAndRegister || registerOptions.invoke);
  const 커밋됨 = !커밋안함 && (!시험 || Boolean(opts.장부올리기));
  const 올리기옵션 = { 운영사본: 운영, ...(opts.장부올리기 ? { 장부올리기: opts.장부올리기 } : {}) };
  const 액션옵션 = { env, ...(actionStateFile ? { 상태파일: actionStateFile } : {}) };
  const 요청파일 = 승인요청옵션.requestFile;
  const 묶음뿌리 = 승인요청옵션.bundleRoot || path.join(repo, '.tmp', '릴스DM승인요청');
  const 시계 = opts.시계 || (() => performance.now());
  const 시작시각 = 시계();
  const 예산ms = Number.isFinite(opts.예산ms) ? opts.예산ms : 기본예산ms;
  const 폴더실패최대 = Number.isInteger(opts.폴더실패최대) && opts.폴더실패최대 >= 1 ? opts.폴더실패최대 : 기본폴더실패최대;
  const 폴더예산ms = Math.min(폴더준비예산ms, 예산ms);
  // GB1 · CB1 — 이 사본이 만든 계획(묶음뿌리 안쪽)만 이 사본의 것이다. 다른 사본(운영 사본 ↔ 공용 작업본)의 승인 · 안내는 건드리지 않는다
  const 묶음실경로 = 실경로(묶음뿌리);
  const 묶음글경로 = process.platform === 'win32' ? path.resolve(묶음뿌리).toLowerCase() : path.resolve(묶음뿌리);
  const 내계획인가 = (planFile) => {
    if (typeof planFile !== 'string' || !path.isAbsolute(planFile)) return false;
    const 글경로 = process.platform === 'win32' ? path.resolve(planFile).toLowerCase() : path.resolve(planFile);
    return 안쪽(묶음실경로, 실경로(planFile)) || 안쪽(묶음글경로, 글경로);
  };
  const 고른편 = new Set(episodes);
  const 내항목인가 = (meta) => Boolean(meta && typeof meta === 'object') && (!고른편.size || 고른편.has(meta.episode)) && 내계획인가(meta.planFile);

  // GB8 · CB1 — 올리기 실패 · 멈춤은 문제로 남기고, 운영 사본이면 남은장부에 적어 다음 운영 사본 갱신이 다시 올리게 한다
  const 올리기 = async (경로들, 메시지, 대상 = {}) => {
    if (!커밋됨) return { 결과: 커밋안함 ? '커밋안함' : '시험 자리 — 올리지 않음' };
    let r;
    try { r = await 기록올리기(repo, 경로들, 메시지, 올리기옵션); } catch (e) { r = { 결과: '실패', 이유: e.message }; }
    if (!기록됨.has(r?.결과)) {
      문제('기록 올리기', { ...대상, paths: 경로들 }, `${r?.결과 || '알 수 없음'}${r?.이유 ? ` — ${r.이유}` : ''}`);
      let 운영사본임 = false;
      try { 운영사본임 = 운영.운영사본인가(repo); } catch { /* 가리지 못하면 적지 않는다 */ }
      if (운영사본임) {
        try { 운영.남은장부적기(경로들, { 결과: '남음', 이유: `릴스 DM 기록 올리기 ${r?.결과 || '실패'} — 운영 사본 갱신이 다시 올린다` }); r = { ...r, 남은장부: true }; }
        catch (e) { 문제('기록 올리기', { ...대상, paths: 경로들 }, `남은장부에도 적지 못했어요 — ${e.message}`); }
      }
    }
    return r;
  };
  // GB7 — 아직 실행하지 않은 요청의 원고가 바뀌면 새 계획으로 바꿔 새 승인 카드를 보낸다
  // GA1(r2) — 이 자동 경로는 곁 파일(dm-폴더.json)을 지금 원고 + 곁 파일로 푼 자료 폴더로 직접 대조하므로 구형 곁 파일 의존의 바이트 비교만 명시적으로 뺀다
  const 런옵션 = { ...승인요청옵션, repo, mediaFallbackRoot, allowUnappliedRefresh: true, ignoreLegacyDmFolderOverride: true };
  const 런 = (w) => 승인요청.run({ ...런옵션, episodes: episodes.length ? episodes : undefined, since, write: w });

  // 요청 장부 CAS · 실패 이력 함수 — 주입한 승인요청에 없으면 기본 모듈의 것을 쓴다(같은 요청파일)
  const 장부 = (이름) => (typeof 승인요청[이름] === 'function' ? 승인요청[이름] : 기본승인요청()[이름]);

  // ── A. 폴더 준비 ──
  const 점검 = 런(false);
  for (const i of 점검.issues || []) 보고.issues.push({ 단계: '점검', ...i });
  const 폴더실행 = write && !폴더준비안함 && 드라이브됨;
  // N8 — 매 회차 막힌 목록을 「실패 이력 없는 항목 먼저 → 오래된 실패 순」으로 돈다. 실패 이력 읽기 · 쓰기 오류는 A단계를 멈추지 않는다
  const 원래원고자료 = (r) => {
    try {
      if (!항목식.test(String(r.itemId))) return null;
      return readJson(path.join(repo, 'docs', '마케팅', 편검사(r.episode), '게시', r.itemId, '원고.json'))?.dm?.resource || null;
    } catch { return null; }
  };
  const 실패키 = (r, 자료) => `${r.episode}/${r.itemId}/${자료?.folder_id || '-'}`;
  let 실패이력 = new Map();
  try { 실패이력 = 장부('folderFailures')(요청파일); } catch (e) { 문제('폴더 실패 이력', {}, `읽지 못했어요 — ${e.message}`); }
  const 막힌 = (점검.results || []).filter((r) => r.state === 'resource_folder_in_use')
    .map((r, 차례) => { const 키 = 실패키(r, 원래원고자료(r)); return { r, 키, 차례, 이력: 실패이력.get(키) || null }; })
    .sort((a, b) => (a.이력 ? 1 : 0) - (b.이력 ? 1 : 0) || (a.이력?.lastFailedAt ?? 0) - (b.이력?.lastFailedAt ?? 0) || a.차례 - b.차례);
  const 이력쓰기 = (일, ...a) => {
    if (!폴더실행) return;
    try { 장부(일)(...a); } catch (e) { 문제('폴더 실패 이력', {}, `적지 못했어요 — ${e.message}`); }
  };
  // GB9 — 앞의 영구 오류 건이 뒤의 정상 후보를 굶기지 않게, 준비(또는 준비 예정)된 건수가 --최대에 닿을 때까지 전체를 돈다
  // GA4 — 서킷 브레이커(폴더실패최대)는 Drive 네트워크 · HTTP · 인증 · 시간 초과 같은 인프라 장애만 센다. 항목 고유 오류는 세지 않는다
  let 준비수 = 0, 폴더실패 = 0;
  for (const { r, 키 } of 막힌) {
    const 대상 = { episode: r.episode, itemId: r.itemId, postId: r.postId };
    if (준비수 >= 최대) { 보고.folders.push({ ...대상, state: '다음 회차(상한)' }); continue; }
    if (폴더실행) {
      if (폴더실패 >= 폴더실패최대) { 보고.folders.push({ ...대상, state: '다음 회차(실패 상한)' }); continue; }
      if (시계() - 시작시각 >= 폴더예산ms) { 보고.folders.push({ ...대상, state: '다음 회차(시간 예산)' }); continue; }
    }
    if (!write || 폴더준비안함) { 준비수++; 보고.folders.push({ ...대상, state: write ? '건너뜀(--폴더준비안함)' : '준비할 것' }); continue; }
    if (!드라이브됨) { 준비수++; 보고.folders.push({ ...대상, state: '건너뜀(시험 자리)' }); continue; }
    try {
      if (!항목식.test(String(r.itemId)) || !게시물식.test(String(r.postId))) throw 코드오류('draft_invalid', '원고 항목 또는 게시물 ID를 확인해 주세요.');
      let 원고;
      try { 원고 = readJson(path.join(repo, 'docs', '마케팅', 편검사(r.episode), '게시', r.itemId, '원고.json')); } catch (e) {
        throw 코드오류(e.code === 'ENOENT' ? 'draft_missing' : 'draft_invalid', e.code === 'ENOENT' ? '원고.json이 없어요.' : '원고.json을 읽지 못했어요.');
      }
      // 원고.json의 사람 값(자료함 · 원래 자료 폴더)을 기준으로 준비한다 — 전용 폴더는 곁 파일(dm-폴더.json)에만 적는다(GA10)
      const 자료 = 원고?.dm?.resource;
      if (!자료?.library_root || !자료?.folder_id) throw 코드오류('draft_invalid', '원고의 DM 자료함 설정이 없어요.');
      // GA1 — Drive 파일 자료는 폴더 ID만 바꾸면 Talk 검증이 깨진다
      (폴더준비.자료종류검사 || 기본폴더준비().자료종류검사)(자료);
      const 폴더 = await 폴더준비.전용폴더확보({ episode: r.episode, itemId: r.itemId, postId: r.postId, libraryRoot: 자료.library_root,
        previousFolderId: 자료.folder_id, registry, bindingFile, fetchImpl: driveFetch, now, ...(ownerEmail ? { ownerEmail } : {}) });
      // GA7 · GB5 — 준비 전에 읽은 자료함 · 자료 폴더를 넘겨, 그 사이 원고가 바뀌었으면 곁 파일을 쓰지 않는다
      const 갱신 = 폴더준비.원고폴더갱신({ repo, episode: r.episode, itemId: r.itemId, folderId: 폴더.folderId,
        expectedLibraryRoot: 자료.library_root, expectedPreviousFolderId: 자료.folder_id, now,
        ...(opts.게시결과잠금폴더 ? { 잠금폴더: opts.게시결과잠금폴더 } : {}) });
      const 기록 = { ...대상, state: 'folder_ready', folderId: 폴더.folderId, folderName: 폴더.folderName, reused: 폴더.reused, changed: 갱신.changed };
      if (갱신.changed) 기록.올림 = await 올리기([갱신.relPath], `chore(릴스DM): ${r.episode} ${r.itemId} 전용 자료 폴더 연결`, 대상);
      보고.folders.push(기록);
      준비수++;
      이력쓰기('clearFolderFailure', 키, 요청파일);
    } catch (e) {
      const 인프라 = 인프라장애인가(e);
      if (인프라) 폴더실패++;
      보고.folders.push({ ...대상, state: 'folder_failed', code: e.code || null, ...(인프라 ? { infra: true } : {}) });
      문제('폴더 준비', 대상, e.code ? `${e.code} — ${e.message}` : e);
      이력쓰기('recordFolderFailure', 키, e.code || (인프라 ? 'infra' : 'unknown'), 요청파일, { now: Date.now() });
    }
  }
  // GA5 · GA9(r2) — 편 단위로 뭉뚱그리지 않고, 이번 회차에 점검 오류 없이 실제로 검사 · 판정한 게시물 키(checkedKeys) 가운데 막힌 목록에 없는
  // 해결된 키만 지운다. --시작을 주어도 해결된 항목의 옛 실패는 정리되고, 기간 밖이라 판정하지 않은 같은 편 옛 릴스의 실패 이력은 남는다
  const 점검오류편 = new Set((점검.issues || []).map((i) => i?.episode).filter(Boolean));
  const 검사된키들 = [...new Set((점검.results || [])
    .filter((r) => r && typeof r.episode === 'string' && r.episode && 항목식.test(String(r.itemId))
      && !점검오류편.has(r.episode) && (!고른편.size || 고른편.has(r.episode)))
    .map((r) => 실패키(r, 원래원고자료(r))))];
  if (검사된키들.length) 이력쓰기('pruneFolderFailures', 막힌.map((x) => x.키), 요청파일, { checkedKeys: 검사된키들 });

  // ── B. 계획 준비 · 승인 요청 ──
  // GA3 · N7 — 준비 · 발송 · 안내 완료 전체를 요청 장부 옆(저장소 밖) OS 잠금 하나로 직렬화한다. 다른 회차가 쥐고 있으면 이번 회차 B단계는 건너뛴다
  // 12-14 — B단계가 본 지금 판정(C-0의 실패 다시 열기가 쓴다). B단계를 건너뛴 회차는 null이라 다시 열지 않는다
  let B판정 = null;
  let 발송잠금 = null;
  if (write) {
    const 잠금파일 = 발송잠금경로(요청파일);
    const 잠금상대 = path.relative(실경로(repo), 실경로(path.dirname(잠금파일)));
    if (!(잠금상대.startsWith('..') || path.isAbsolute(잠금상대))) throw new Error('발송 잠금은 저장소 밖(요청 장부 옆)에 두어야 해요.');
    const { OS잠금 } = require('./lib/OS잠금.js');
    발송잠금 = OS잠금(잠금파일, { 기다림ms: opts.발송잠금기다림ms ?? 5000 });
  }
  if (발송잠금?.busy) {
    보고.notices.push({ state: '다음 회차(발송 잠금)' });
  } else {
    try { await 승인요청단계(); } finally { 발송잠금?.풀기(); }
  }
  async function 승인요청단계() {
    const 준비 = 런(write);
    B판정 = 준비.results || [];
    if (write) for (const i of 준비.issues || []) if (!보고.issues.some((x) => x.단계 === '점검' && x.episode === i.episode && x.reason === i.reason)) 보고.issues.push({ 단계: '준비', ...i });
    // GB7 — 대조가 필요한 항목을 숨기지 않는다
    for (const r of 준비.results || []) {
      if (r.state === 'needs_reconciliation') 보고.needsReconciliation.push({ episode: r.episode, itemId: r.itemId, postId: r.postId, reason: r.reason || '' });
    }
    let 보낸수 = 0;
    for (const item of 준비.awaitingNotice || []) {
      const 대상 = { episode: item.episode, itemId: item.itemId, postId: item.postId, planHash: item.planHash };
      // CB1 — 다른 사본이 준비한 계획의 안내는 그 사본이 보낸다
      if (!내계획인가(item.planFile)) { 보고.notices.push({ ...대상, state: '건너뜀(다른 사본의 요청)' }); continue; }
      if (!write) { 보고.notices.push({ ...대상, state: '보낼 것' }); continue; }
      if (보낸수 >= 최대) { 보고.notices.push({ ...대상, state: '다음 회차(상한)' }); continue; }
      if (!텔레그램됨) { 보고.notices.push({ ...대상, state: '건너뜀(시험 자리)' }); continue; }
      try {
        // N7 — 보내기 직전 요청 장부가 아직 이 계획 지문의 실행 전(open) 요청인지 본다. 그 사이 새 계획으로 바뀌었으면 보내지 않는다
        const 지금 = 장부('requestState')(item.postId, 요청파일);
        if (!지금 || 지금.planHash !== item.planHash || 지금.execStatus !== 'open') { 보고.notices.push({ ...대상, state: 'stale_superseded' }); continue; }
        const text = 안내글(item, { handle: 핸들찾기(repo, item.account) });
        const r = await 액션.보내기({
          kind: 종류, refId: `${item.episode}/${item.itemId}/${item.postId}`, fingerprint: item.planHash, text,
          okLabel: '✅ DM 등록 승인', noLabel: '⏭️ 건너뛰기',
          meta: { episode: item.episode, itemId: item.itemId, account: item.account, postId: item.postId, url: item.url,
            keyword: item.keyword, planFile: item.planFile, planHash: item.planHash },
          ...액션옵션, ...(fetchImpl ? { fetchImpl } : {}), ...(받는곳 ? { 대상: 받는곳 } : {}),
        });
        if (!r.ok) { 보고.notices.push({ ...대상, state: 'send_failed' }); 문제('승인 요청', 대상, r.error || '보내지 못했어요'); continue; }
        if (!r.duplicate) 보낸수++;
        // GB6 — 발송이 확정된 요청(pending, 또는 이미 그 뒤 상태로 넘어간 중복)만 안내 완료로 적는다. sending · superseded는 미확정
        if (!발송확정인가(r.status)) { 보고.notices.push({ ...대상, state: 'send_unconfirmed', token: r.token, status: r.status || null }); continue; }
        const 확인 = 승인요청.acknowledge(item.postId, item.planHash, 요청파일);
        if (확인 && 확인.ok === false && 확인.stale) { 보고.notices.push({ ...대상, state: 'stale_superseded', token: r.token }); continue; }
        보고.notices.push({ ...대상, state: r.duplicate ? 'duplicate' : 'sent', token: r.token });
      } catch (e) {
        보고.notices.push({ ...대상, state: 'send_failed' });
        문제('승인 요청', 대상, e);
      }
    }
  }
  if (!write) return 보고;

  // ── C. 승인 실행 ──
  if (!텔레그램됨) return 보고;
  // C-0. 상시 승인(2026-12-14) — 버튼을 기다리지 않는다. 이 사본이 준비한 대기 요청 가운데 요청 장부가 아직 같은 계획 지문의
  // 실행 전(open)인 것만 승인으로 바꾼다. 실제 등록은 아래 C단계가 버튼 승인과 똑같은 검증(계획 지문 · 원고 재평가 · 자료 폴더 대조)을 거친다
  if (상시승인인가(env)) {
    if (typeof 액션.목록 !== 'function' || typeof 액션.외부결정적용 !== 'function') {
      문제('상시 승인', {}, '액션 모듈에 목록 · 외부결정적용이 없어 상시 승인을 하지 못했어요.');
    } else {
      for (const it of 액션.목록(액션옵션)) {
        if (!it || it.kind !== 종류 || it.status !== 'pending' || !내항목인가(it.meta)) continue;
        const 대상 = { token: it.token, refId: it.refId };
        try {
          const 지금 = 장부('requestState')(it.meta.postId, 요청파일);
          if (!지금 || 지금.planHash !== it.fingerprint || 지금.execStatus !== 'open') continue;
          const r = 액션.외부결정적용({ token: it.token, decision: 'approve', fingerprint: it.fingerprint, decidedAt: new Date(now).toISOString(),
            decidedBy: 상시승인근거, decisionId: `standing-${it.token}`, source: 상시승인출처 }, 액션옵션);
          if (r?.ok) 보고.autoApproved.push({ ...대상, episode: it.meta.episode, itemId: it.meta.itemId });
          else if (!r?.skipped) 문제('상시 승인', 대상, r?.error || r?.reason || '승인으로 바꾸지 못했어요');
        } catch (e) { 문제('상시 승인', 대상, e); }
      }
    }
    // C-0-1. 12-14 — 외부에 아무것도 쓰기 전에 전제(전용 자료 폴더 등)가 덜 갖춰져 failed로 닫힌 승인을, 전제가 갖춰진 뒤 같은 승인으로 다시 연다.
    // B단계의 지금 판정이 바로 그 계획 지문의 「준비됨(previously_prepared)」이고 요청 장부가 같은 지문의 실행 전(open)일 때만, 최대 3번.
    // 다시 연 승인도 아래 C단계에서 클레임 · 원고 재평가 · 자료 폴더 대조를 처음부터 다시 거친다.
    // 여러 편을 한꺼번에 본 B단계 판정은 같은 공용 폴더를 가리키는 다른 편의 계획을 가려 줄 수 있어, ① 재평가와 똑같이 그 편 하나만 다시 본다
    if (B판정 && typeof 액션.실패다시열기 === 'function' && typeof 액션.목록 === 'function') {
      const 항목들 = 액션.목록(액션옵션);
      for (const it of 항목들) {
        if (!it || it.kind !== 종류 || it.status !== 'failed' || !내항목인가(it.meta) || (Number(it.reopenCount) || 0) >= 실패다시열기최대) continue;
        // 같은 게시물에 그 뒤 새 카드가 있으면 그 카드가 맡는다
        if (항목들.some((x) => x && x !== it && x.kind === 종류 && x.refId === it.refId && (Number(x.seq) || 0) > (Number(it.seq) || 0))) continue;
        const m = it.meta, 대상 = { token: it.token, refId: it.refId };
        const 판정 = B판정.filter((r) => r.episode === m.episode && r.itemId === m.itemId && r.postId === m.postId);
        if (판정.length !== 1 || 판정[0].state !== 'previously_prepared' || 판정[0].planHash !== it.fingerprint) continue;
        try {
          const 지금 = 장부('requestState')(m.postId, 요청파일);
          if (!지금 || 지금.planHash !== it.fingerprint || 지금.execStatus !== 'open') continue;
          const 한편 = (승인요청.run({ ...런옵션, episodes: [m.episode], write: false }).results || [])
            .filter((r) => r.episode === m.episode && r.itemId === m.itemId && r.postId === m.postId);
          if (한편.length !== 1 || 한편[0].state !== 'previously_prepared' || 한편[0].planHash !== it.fingerprint) continue;
          const r = 액션.실패다시열기(it.token, { kind: 종류, refId: it.refId, fingerprint: it.fingerprint, 최대: 실패다시열기최대, ...액션옵션 });
          if (r?.ok) 보고.reopened.push({ ...대상, episode: m.episode, itemId: m.itemId, reopenCount: r.reopenCount });
          else if (!r?.busy) 문제('실패 다시 열기', 대상, r?.error || '다시 열지 못했어요');
        } catch (e) { 문제('실패 다시 열기', 대상, e); }
      }
    }
  }
  let 실행수 = 0;
  // GB10 · CB2 — Talk 한 건(최대 420초)을 끝낼 시간이 남지 않았거나 건수 상한이면 클레임하지 않고 다음 회차로 넘긴다
  const 예산남음 = (대상) => {
    const 남은ms = 예산ms - (시계() - 시작시각);
    if (실행수 < 실행최대 && 남은ms >= 건당최대ms) return true;
    보고.deferred.push({ ...대상, reason: 실행수 >= 실행최대 ? `한 회차 실행 상한(${실행최대}건)` : '회차 시간 예산 부족' });
    return false;
  };
  const 마감짓기 = (it, execId) => async (status, { summary = '', error = '', replyText = '' } = {}) => {
    const 대상 = { token: it.token, refId: it.refId }, m = it.meta || {};
    const 가린오류 = error ? 비밀가림(error) : '';
    const r = await 액션.실행완료(it.token, { execId, status, summary, error: 가린오류, replyText, ...액션옵션, ...(fetchImpl ? { fetchImpl } : {}) });
    보고.executed.push({ ...대상, episode: m.episode, itemId: m.itemId, status, ...(가린오류 ? { error: 가린오류 } : {}), closed: Boolean(r?.ok) });
    if (status !== 'done') 문제('승인 실행', 대상, `${status}${가린오류 ? ` — ${가린오류}` : ''}`);
    if (!r?.ok) 문제('승인 실행', 대상, `실행 결과를 액션 state에 닫지 못했어요 — ${r?.error || '알 수 없음'}`);
    return r;
  };
  // 12-14 — ④에 들어갔던 편을 이어서 등록하기 전 확인: 계획 파일이 준비 폴더 안에 그대로 있고 승인 기록이 남아 있어야 한다.
  // 승인 · 게시물이 처음 시도와 같은지는 등록기의 상태 지문이, 두 번째 등록 파일이 생기지 않는 것은 Talk 등록 도구가 지킨다
  const 이어서확인 = (it) => {
    const m = it.meta || {};
    편검사(m.episode);
    if (it.refId !== `${m.episode}/${m.itemId}/${m.postId}`) throw new Error('요청 대상과 정보가 달라요.');
    if (typeof m.planFile !== 'string' || !path.isAbsolute(m.planFile) || path.basename(m.planFile) !== '계획.json') throw new Error('계획 파일 경로가 달라요.');
    const 실계획 = fs.realpathSync(m.planFile);
    if (!fs.existsSync(묶음뿌리) || !안쪽(fs.realpathSync(묶음뿌리), 실계획) || !fs.lstatSync(m.planFile).isFile()) throw new Error('계획 파일이 준비 폴더 밖이에요.');
    const plan = readJson(실계획);
    if (!Array.isArray(plan.items) || plan.items.length !== 1 || plan.items[0].id !== m.itemId || !plan.items[0].approval) throw new Error('승인 기록이 있는 계획이 아니에요.');
  };
  const 장부가잇는편인가 = (it) => {
    let 지금 = null;
    try { 지금 = 장부('requestState')(it.meta?.postId, 요청파일); } catch { 지금 = null; }
    return 지금?.execStatus === 'committing' && 지금.token === it.token && 지금.planHash === it.fingerprint;
  };
  // ④ Talk 등록과 마무리 — 처음 실행과 이어서 등록이 같은 길을 탄다.
  // 12-14 재설계: 한도 · 일시 오류로 끝나지 못한 등록은 「대조 필요」로 굳히지 않고 같은 승인으로 다음 회차가 이어서 부른다(실행재시도).
  // Talk 등록 도구가 자료 폴더를 직접 읽어 우리 승인 등록 파일이면 잇고, 확실히 비었을 때만 다시 올리고, 다른 등록 파일이면 사람에게 넘긴다
  const 등록하고마무리 = async (it, execId, 마감) => {
    const 대상 = { token: it.token, refId: it.refId }, m = it.meta || {};
    let reg;
    try {
      reg = await recordAndRegister(m.planFile, m.itemId, m.url, it.decidedSource === 상시승인출처 ? `${상시승인근거} 후 릴스 댓글 DM 자동 등록` : '텔레그램 승인 후 릴스 댓글 DM 자동 등록',
        { repoRoot: repo, mediaFallbackRoot, ignoreLegacyDmFolderOverride: true, ...registerOptions });
    } catch (e) { reg = { dm: { ok: false, state: 'registration_blocked' }, error: e?.message || String(e) }; }
    const dm = reg?.dm;
    const 성공 = dm?.ok === true && dm.state === 'registered' && dm.catchup_verified === true && 코드식.test(dm.routing_code || '');
    if (!성공) {
      const state = String(dm?.state || 'unknown');
      const 사유 = 사유식.test(String(dm?.reason || '')) ? dm.reason : '';
      // CB4 — 예외 · 등록기 오류 글은 가려서 액션 state · 보고에만 남긴다. GA5 — 답장에는 정형 상태만 싣는다
      const 근거 = 비밀가림(reg?.error || dm?.error || '');
      const 오류글 = [state, 사유, 근거].filter(Boolean).join(' — ');
      const 이어갈만함 = 이어갈상태.has(state) && !사람사유.has(사유);
      const 횟수 = (Number(it.retryCount) || 0) + 1;
      if (이어갈만함 && 횟수 < 등록이어가기최대 && typeof 액션.실행재시도 === 'function') {
        const r = 액션.실행재시도(it.token, { execId, maxRetries: 등록이어가기최대, retryDelayMs: 등록이어가기간격ms, error: 오류글, ...액션옵션 });
        if (r?.ok && r.status === 'approved') {
          // 요청 장부는 committing 그대로 — 다음 회차가 ⓪~③을 건너뛰고 ④부터 잇는다
          보고.retrying.push({ ...대상, episode: m.episode, itemId: m.itemId, state, ...(사유 ? { reason: 사유 } : {}), retryCount: r.retryCount, nextRetryAt: r.nextRetryAt });
          return;
        }
        문제('승인 실행', 대상, `다음 회차로 넘기지 못했어요 — ${r?.error || r?.status || '알 수 없음'}`);
        await 마감('needs_reconciliation', { error: 오류글, replyText: 안전답장('등록불확실', { episode: m.episode, keyword: m.keyword, state }) });
        return;
      }
      // 사람이 봐야 하는 상태(다른 등록 파일 · 등록 전 확인 실패)이거나 하루 동안 이어 봐도 끝나지 않았다 — 자동으로 더 잇지 않는다
      await 마감('needs_reconciliation', { summary: JSON.stringify({ resumable: false, ...(이어갈만함 ? { attempts: 횟수 } : {}) }), error: 오류글,
        replyText: 안전답장('등록불확실', { episode: m.episode, keyword: m.keyword, state: 사유 || state }) });
      return;
    }
    const code = dm.routing_code;
    let 흔적 = null, 흔적오류 = null;
    try {
      흔적 = 게시결과흔적적기({ repo, episode: m.episode, account: m.account, url: m.url, code, 잠금폴더: opts.게시결과잠금폴더 });
    } catch (e) { 흔적오류 = e; 문제('게시결과 기록', 대상, e); }
    if (흔적?.changed) {
      try { 흔적.올림 = await 올리기([흔적.relPath], `chore(릴스DM): ${m.episode} DM 등록 완료 ${code}`, 대상); }
      catch (e) { 문제('기록 올리기', 대상, e); }
    }
    if (흔적오류) {
      // GB8 — Talk 등록은 끝났지만 게시결과에 코드를 적지 못했다. done으로 조용히 닫지 않고 코드와 함께 대조 필요로 남긴다(장부는 committing 그대로)
      await 마감('needs_reconciliation', { summary: JSON.stringify({ code, registered: true, trace: 'unrecorded' }),
        error: `registered ${code} — 게시결과 기록 실패: ${비밀가림(흔적오류.message || 흔적오류)}`,
        replyText: 안전답장('흔적실패', { episode: m.episode, keyword: m.keyword, code }) });
      const 끝 = 보고.executed.at(-1);
      끝.code = code; 끝.trace = { changed: false, error: 'unrecorded' };
      return;
    }
    // ⑤ committing → applied. GB7 — 실패하면 done으로 조용히 닫지 않고 코드와 함께 대조 필요로 남긴다
    let 적용오류 = null;
    try {
      const 적용 = 장부('markApplied')(m.postId, m.planHash, it.token, 요청파일);
      if (!적용?.ok) 적용오류 = `요청 장부를 applied로 바꾸지 못했어요(${적용?.reason || '알 수 없음'}).`;
    } catch (e) { 적용오류 = `요청 장부를 applied로 바꾸지 못했어요 — ${e.message}`; }
    if (적용오류) {
      await 마감('needs_reconciliation', { summary: JSON.stringify({ code, registered: true, ledger: 'unapplied' }),
        error: `registered ${code} — ${적용오류}`, replyText: 안전답장('등록불확실', { episode: m.episode, keyword: m.keyword, state: 'ledger_unapplied' }) });
      const 끝 = 보고.executed.at(-1);
      끝.code = code; 끝.trace = 흔적 ? { changed: 흔적.changed, 올림: 흔적.올림?.결과 } : null;
      return;
    }
    await 마감('done', { summary: JSON.stringify({ code }), replyText: 안전답장('완료', { episode: m.episode, keyword: m.keyword, code }) });
    const 끝 = 보고.executed.at(-1);
    끝.code = code; 끝.trace = 흔적 ? { changed: 흔적.changed, 올림: 흔적.올림?.결과 } : null;
  };
  const 이어서등록 = async (it, execId, 마감, via) => {
    const m = it.meta || {};
    try { 이어서확인(it); } catch (e) {
      await 마감('needs_reconciliation', { summary: JSON.stringify({ resumable: false }), error: `이어서 등록 전 확인 실패 — ${e.message}`,
        replyText: 안전답장('등록불확실', { episode: m.episode, keyword: m.keyword, state: 'resume_check_failed' }) });
      return;
    }
    보고.resumed.push({ token: it.token, refId: it.refId, episode: m.episode, itemId: m.itemId, via });
    await 등록하고마무리(it, execId, 마감);
  };

  // C-1. 12-14 — 이 재설계 전에 「대조 필요」로 멈춘 편(④ Talk 등록에 들어간 뒤 결과를 몰라 굳은 편)을 한 번 이어받아 ④부터 잇는다.
  // 요청 장부가 같은 지문 · 같은 토큰으로 committing이고, 한 번도 이어받은 적 없고, 사람이 봐야 한다고 닫은 기록(resumable:false)이 없는 편만
  if (typeof 액션.실행이어받기 === 'function' && typeof 액션.목록 === 'function') {
    for (const it0 of 액션.목록(액션옵션)) {
      if (!it0 || it0.kind !== 종류 || it0.status !== 'needs_reconciliation' || it0.resumedAt || !내항목인가(it0.meta)) continue;
      let 요약 = {};
      try { 요약 = JSON.parse(it0.result?.summary || '{}') || {}; } catch { 요약 = {}; }
      if (요약.resumable === false || !장부가잇는편인가(it0)) continue;
      const 대상 = { token: it0.token, refId: it0.refId };
      if (!예산남음(대상)) continue;
      // 두 회차가 같은 편을 동시에 이어받지 않게 고르기와 이어받기를 요청 장부 옆 잠금 하나로 묶는다
      let 잠금 = null, 받음 = null;
      if (write) {
        const { OS잠금 } = require('./lib/OS잠금.js');
        잠금 = OS잠금(이어받기잠금경로(요청파일), { 기다림ms: 2000 });
      }
      if (잠금?.busy) { 보고.deferred.push({ ...대상, reason: '다른 회차가 이어받는 중' }); continue; }
      try {
        const 지금항목 = typeof 액션.상태조회 === 'function' ? 액션.상태조회(it0.token, 액션옵션) : it0;
        if (지금항목?.status === 'needs_reconciliation' && !지금항목.resumedAt) {
          받음 = 액션.실행이어받기(it0.token, { kind: 종류, refId: it0.refId, fingerprint: it0.fingerprint, ...액션옵션 });
        }
      } finally { 잠금?.풀기?.(); }
      if (!받음) continue;
      if (!받음.ok) { 문제('이어서 등록', 대상, `이어받지 못했어요 — ${받음.error || '알 수 없음'}`); continue; }
      실행수++;
      const it = { ...it0, ...받음.item };
      await 이어서등록(it, 받음.execId, 마감짓기(it, 받음.execId), 'reconciliation');
    }
  }

  for (const it of 액션.승인목록(종류, 액션옵션)) {
    const 대상 = { token: it.token, refId: it.refId };
    // GB1 — --편 범위 밖이거나 이 사본이 만든 계획이 아니면 클레임하지 않는다(다른 편 · 다른 사본의 승인을 빼앗아 닫지 않게)
    if (!내항목인가(it.meta)) continue;
    if (!예산남음(대상)) continue;
    const 클레임 = 액션.실행클레임(it.token, { kind: 종류, refId: it.refId, fingerprint: it.fingerprint, ...액션옵션 });
    if (!클레임?.ok) { 문제('승인 실행', 대상, `클레임 실패 — ${클레임?.error || '클레임하지 못했어요'}`); continue; }
    실행수++;
    const { execId } = 클레임;
    const m = it.meta || {};
    const 마감 = 마감짓기(it, execId);
    // 12-14 — 앞 회차가 ④ Talk 등록에 들어갔다가 다음 회차로 넘긴 편은 ⓪~③(점유 · 재평가 · 승인 기록)을 다시 하지 않고 ④부터 잇는다
    if (장부가잇는편인가(it)) { await 이어서등록(it, execId, 마감, 'retry'); continue; }
    // ⓪ GA2 · GA13 · N1 — 검증 · 재평가 · approvePlan보다 먼저 요청 장부의 실행 상태를 open → executing으로 잡는다(단일 심판)
    let 점유됨 = false;
    try {
      const 점유 = 장부('claimExecution')(m.postId, m.planHash, it.token, 요청파일, { now: Date.now() });
      if (!점유?.ok) throw new Error(`요청 장부의 실행 상태를 잡지 못했어요(${점유?.reason || '알 수 없음'}).`);
      점유됨 = true;
    } catch (e) {
      await 마감('failed', { error: e.message, replyText: 안전답장('시작안함', { episode: m.episode }) });
      continue;
    }
    const 놓기 = () => {
      try {
        const r = 장부('releaseExecution')(m.postId, m.planHash, it.token, 요청파일);
        if (!r?.ok) 문제('승인 실행', 대상, `요청 장부의 실행 상태를 되돌리지 못했어요(${r?.reason || '알 수 없음'}).`);
      } catch (e) { 문제('승인 실행', 대상, `요청 장부의 실행 상태를 되돌리지 못했어요 — ${e.message}`); }
    };
    // ① 메타 · 계획 지문 재검증 · 현재 원고 재평가 — 하나라도 다르면 실행하지 않는다(외부 쓰기 전이라 executing을 놓고 failed)
    let plan;
    try {
      if (!m || typeof m !== 'object') throw new Error('요청 정보가 없어요.');
      편검사(m.episode);
      if (!항목식.test(String(m.itemId)) || !게시물식.test(String(m.postId))) throw new Error('원고 항목 또는 게시물 ID가 달라요.');
      if (it.refId !== `${m.episode}/${m.itemId}/${m.postId}`) throw new Error('요청 대상과 정보가 달라요.');
      if (!해시식.test(String(it.fingerprint)) || m.planHash !== it.fingerprint) throw new Error('계획 지문이 승인한 요청과 달라요.');
      if (기본DM().instagramUrl(m.url) !== `https://www.instagram.com/p/${m.postId}/`) throw new Error('릴스 주소가 게시물과 달라요.');
      if (typeof m.planFile !== 'string' || !path.isAbsolute(m.planFile) || path.basename(m.planFile) !== '계획.json') throw new Error('계획 파일 경로가 달라요.');
      const 실계획 = fs.realpathSync(m.planFile);
      if (!fs.existsSync(묶음뿌리) || !안쪽(fs.realpathSync(묶음뿌리), 실계획) || !fs.lstatSync(m.planFile).isFile()) throw new Error('계획 파일이 준비 폴더 밖이에요.');
      const bytes = fs.readFileSync(실계획);
      if (sha256(bytes) !== it.fingerprint) throw new Error('계획 파일이 승인한 뒤 바뀌었어요(지문 불일치).');
      let 장부카드 = null;
      const 대조 = 요청대조(요청파일, { postId: m.postId, episode: m.episode, itemId: m.itemId, planHash: m.planHash, planFile: m.planFile, token: it.token,
        카드받기: (c) => { 장부카드 = c; } });
      if (대조) throw new Error(대조);
      plan = JSON.parse(bytes);
      if (!Array.isArray(plan.items) || plan.items.length !== 1 || plan.items[0].id !== m.itemId || plan.items[0].approval) throw new Error('계획의 항목이 달라요.');
      // GA5 — 승인 화면(안내 카드)이 텔레그램 본문 다듬기로 바뀌는 카드였다면(이전 버전이 [[as_document]] 등을 가린 채 보낸 카드)
      // 승인 화면에 없던 문구가 Talk에 들어갈 수 있으므로 실행하지 않는다
      if (!장부카드 || typeof 장부카드 !== 'object') throw new Error('요청 장부의 승인 카드를 읽지 못했어요.');
      if (String(장부카드.message ?? '') !== String(plan.items[0].dm?.message ?? '')
          || String(장부카드.publicReply || '') !== String(plan.items[0].dm?.public_reply_text || '')) {
        throw new Error('승인 카드의 문구가 계획의 DM 문구와 달라요.');
      }
      const 카드글 = 안내글(장부카드, { handle: 핸들찾기(repo, 장부카드.account) });
      if (기본텔레그램보내기().본문다듬기(카드글) !== 카드글) throw new Error('승인 카드가 텔레그램에서 바뀌어 보이는 문구였어요.');
      // 계획에 실린 원본 파일(영상 등)의 변경 · 삭제를 잡는다. 곁 파일(dm-폴더.json)은 아래 자료 폴더 대조가 맡는다(GA1 · GA3)
      // GA4 · GA1(r2) — 구형 계획에 남은 곁 파일 의존(dm-folder-override)은 이 자동 경로만 명시 옵션으로 바이트 비교에서 뺀다(폴더 일치는 아래 대조 · 재평가가 본다)
      const 바뀜 = verifyDependencies(plan.items[0], { repoRoot: repo, mediaFallbackRoot, ignoreLegacyDmFolderOverride: true });
      if (바뀜.length) throw new Error(`계획의 원본 파일이 바뀌었어요: ${바뀜.slice(0, 3).join(', ')}`);
      // GA1 · GA3 — 곁 파일(dm-폴더.json)은 계획 의존 파일이 아니다. 지금 원고 + 곁 파일로 푼 자료 폴더가 승인한 계획과 같아야 한다
      // (곁 파일이 지워지거나 다른 폴더를 가리키면 여기서 멈춘다. 줄끝만 바뀐 곁 파일은 같은 폴더라 통과한다)
      let 지금원고;
      try { 지금원고 = readJson(path.join(repo, 'docs', '마케팅', m.episode, '게시', m.itemId, '원고.json')); } catch { throw new Error('현재 원고.json을 읽지 못했어요.'); }
      const 지금폴더 = 기본폴더준비().원고DM자료적용(repo, m.episode, m.itemId, 지금원고).draft?.dm?.resource?.folder_id;
      if (지금폴더 !== plan.items[0].dm?.resource?.folder_id) throw new Error('전용 자료 폴더 기록(dm-폴더.json)이 승인한 계획의 자료 폴더와 달라요.');
      // GB2 — 지금 원고 · 게시결과로 다시 평가해, 바로 이 게시물의 준비된 요청(같은 계획 지문)일 때만 진행한다
      const 재평가 = 승인요청.run({ ...런옵션, episodes: [m.episode], write: false });
      const 같은 = (재평가.results || []).filter((r) => r.itemId === m.itemId && r.postId === m.postId);
      if (같은.length !== 1 || 같은[0].state !== 'previously_prepared' || 같은[0].planHash !== m.planHash) {
        const 상태 = 같은.length === 1 ? `${같은[0].state}${같은[0].reason ? ` — ${같은[0].reason}` : ''}` : '현재 원고에서 이 게시물을 하나로 찾지 못함';
        throw new Error(`현재 원고 · 게시 기록이 승인한 요청과 달라요(${상태}).`);
      }
      if (!톡됨) throw new Error('시험 자리 — Talk 등록을 부르지 않았어요');
    } catch (e) {
      if (점유됨) 놓기();
      await 마감('failed', { error: e.message, replyText: e.message.startsWith('시험 자리') ? '' : 안전답장('시작안함', { episode: m.episode }) });
      continue;
    }
    // ② approvePlan 직전 executing → committing(N1). 실패하면 approvePlan · Talk 등록에 들어가지 않는다
    let 전환, 전환예외 = false;
    try { 전환 = 장부('markCommitting')(m.postId, m.planHash, it.token, 요청파일); } catch (e) { 전환 = { ok: false, reason: e.message }; 전환예외 = true; }
    if (!전환?.ok) {
      // CB1 — 예외로 끝났으면 외부 쓰기 전이므로 내 executing을 놓는다(다른 상태면 releaseExecution이 아무것도 바꾸지 않는다)
      if (전환예외) 놓기();
      await 마감('failed', { error: `요청 장부를 committing으로 바꾸지 못했어요(${전환?.reason || '알 수 없음'}).`, replyText: 안전답장('시작안함', { episode: m.episode }) });
      continue;
    }
    // GA3(r2) — ②-1 · ③이 실패해 Talk 등록(④)에 한 번도 들어가지 않았으면 내 committing을 open으로 되돌린다(승인 기록이 이미 있으면 되돌리지 않는다).
    // 그래야 다음 회차가 고친 원고 · 폴더로 새 계획을 준비할 수 있다. ④ 진입 뒤에는 절대 되돌리지 않는다
    const 커밋놓기 = () => {
      try {
        const r = 장부('releaseCommittingBeforeExternalWrite')(m.postId, m.planHash, it.token, 요청파일,
          승인요청옵션.registrationRoot ? { registrationRoot: 승인요청옵션.registrationRoot } : {});
        if (!r?.ok) 문제('승인 실행', 대상, `요청 장부의 committing을 되돌리지 않았어요(${r?.reason || '알 수 없음'}) — 사람이 대조해요.`);
        return Boolean(r?.ok);
      } catch (e) { 문제('승인 실행', 대상, `요청 장부의 committing을 되돌리지 못했어요 — ${e.message}`); return false; }
    };
    // ②-1 GA1 · ③ GA6(r2) — 곁 파일(dm-폴더.json)을 쓰는 것과 같은 편별 잠금 안에서 최종 자료 폴더 재대조와 승인 기록(approvePlan)을 함께 한다.
    // markCommitting 잠금을 기다리는 사이 곁 파일이나 원고가 바뀌어 자료 폴더가 달라졌으면 approvePlan · Talk 등록으로 가지 않고 멈춘다.
    // GB1 — 그 사이 계획.json이 바뀌었으면 approvePlan이 승인 기록 없이 멈춘다(expectedPlanHash)
    const 계획폴더 = plan.items[0].dm?.resource?.folder_id;
    let 앞단실패 = null, 확정폴더 = null, 승인함 = false;
    const 곁잠금으로 = 폴더준비.곁파일잠금으로 || 기본폴더준비().곁파일잠금으로;
    try {
      곁잠금으로({ repo, episode: m.episode, ...(opts.게시결과잠금폴더 ? { 잠금폴더: opts.게시결과잠금폴더 } : {}) }, (잠금) => {
        try {
          const 다시원고 = readJson(path.join(repo, 'docs', '마케팅', m.episode, '게시', m.itemId, '원고.json'));
          const 다시폴더 = 기본폴더준비().원고DM자료적용(repo, m.episode, m.itemId, 다시원고).draft?.dm?.resource?.folder_id;
          if (다시폴더 !== 계획폴더) throw new Error('승인 직전 전용 자료 폴더 기록(dm-폴더.json)이 승인한 계획의 자료 폴더와 달라졌어요.');
          잠금?.지키기?.();
        } catch (e) {
          앞단실패 = { error: e.message.startsWith('승인 직전') ? e.message : '승인 직전 현재 원고 · 자료 폴더를 다시 확인하지 못했어요.', 답: '시작안함' };
          return;
        }
        // ③ 승인 기록(로컬 쓰기만)
        try {
          approvePlan(m.planFile, [m.itemId], it.decidedSource === 상시승인출처
            ? `${상시승인근거}(릴스 댓글 DM 자동 연결 · token:${it.token})` : `텔레그램 버튼 승인(릴스 댓글 DM 자동 연결 · token:${it.token})`,
            { repoRoot: repo, mediaFallbackRoot, expectedPlanHash: it.fingerprint, ignoreLegacyDmFolderOverride: true });
          승인함 = true;
        } catch (e) {
          앞단실패 = { error: `승인 기록 실패 — ${e.message}`, 답: '승인기록실패' };
          return;
        }
        // ④가 쓸 자료 폴더를 승인된 계획.json의 값으로 고정한다
        try { 확정폴더 = readJson(m.planFile)?.items?.[0]?.dm?.resource?.folder_id; } catch { 확정폴더 = null; }
        if (확정폴더 !== 계획폴더) 앞단실패 = { error: '승인 기록 뒤 계획의 자료 폴더가 승인한 값과 달라요.', 답: '승인기록실패' };
      });
    } catch (e) {
      // 잠금을 잡지 못했거나(draft_busy 등) 잠금 정리에서 실패했다. 승인까지 마쳤으면 잠금 정리 실패만 문제로 남기고 계속한다
      if (!승인함 && !앞단실패) 앞단실패 = { error: `승인 직전 자료 폴더 잠금을 잡지 못했어요 — ${e.message}`, 답: '시작안함' };
      else 문제('승인 실행', 대상, `자료 폴더 잠금 정리 — ${e.message}`);
    }
    if (앞단실패) {
      const 놓음 = 커밋놓기();
      await 마감('failed', { error: 앞단실패.error, replyText: 안전답장(앞단실패.답, { episode: m.episode }) });
      if (놓음) 보고.executed.at(-1).released = true;
      continue;
    }
    // ④ 직전 — 잠금 밖에서도 승인된 계획.json의 자료 폴더가 고정한 값 그대로인지 본다(다르면 등록하지 않는다)
    let 직전폴더 = null;
    try { 직전폴더 = readJson(m.planFile)?.items?.[0]?.dm?.resource?.folder_id; } catch { 직전폴더 = null; }
    if (직전폴더 !== 확정폴더) {
      await 마감('failed', { error: 'Talk 등록 직전 계획의 자료 폴더가 승인한 값과 달라요.', replyText: 안전답장('승인기록실패', { episode: m.episode }) });
      continue;
    }
    // ④ Talk 등록 — 한도 · 일시 오류로 끝나지 못하면 같은 승인으로 다음 회차가 이어서 부른다(등록하고마무리)
    await 등록하고마무리(it, execId, 마감);
  }

  // ── D. 거절 정리 ──
  for (const it of 액션.거절목록(종류, 액션옵션)) {
    const 대상 = { token: it.token, refId: it.refId };
    if (!내항목인가(it.meta)) continue;
    const 클레임 = 액션.거절클레임(it.token, { kind: 종류, refId: it.refId, fingerprint: it.fingerprint, ...액션옵션 });
    if (!클레임?.ok) { 문제('거절 정리', 대상, `클레임 실패 — ${클레임?.error || '클레임하지 못했어요'}`); continue; }
    const r = await 액션.실행완료(it.token, { execId: 클레임.execId, status: 'done_rejected', summary: JSON.stringify({ skipped: true }), ...액션옵션, ...(fetchImpl ? { fetchImpl } : {}) });
    보고.rejected.push({ ...대상, status: 'done_rejected', closed: Boolean(r?.ok) });
  }
  return 보고;
}

// ── CLI ──────────────────────────────────────────────────────────────────────

function 인자(args) {
  const o = { write: false, episodes: [], json: false, 폴더준비안함: false, 커밋안함: false };
  let 모드 = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const 값 = () => { const v = args[++i]; if (v === undefined || v.startsWith('--')) throw new Error(`${a} 뒤에 값을 주세요.`); return v; };
    if (a === '--실행' || a === '--미리보기') {
      if (모드 && 모드 !== a) throw new Error('--실행과 --미리보기는 함께 쓸 수 없어요.');
      모드 = a; o.write = a === '--실행';
    } else if (a === '--시작') o.since = 시작검사(값());
    else if (a === '--최대') o.최대 = 최대검사(값());
    else if (a === '--실행최대') o.실행최대 = 실행최대검사(값());
    else if (a === '--폴더준비안함') o.폴더준비안함 = true;
    else if (a === '--커밋안함') o.커밋안함 = true;
    else if (a === '--편') o.episodes.push(편검사(값()));
    else if (a === '--저장소') {
      if (o.repo != null) throw new Error('--저장소는 한 번만 주세요.');
      const 폴더 = path.resolve(값());
      if (!fs.existsSync(path.join(폴더, 'docs', '마케팅'))) throw new Error(`--저장소에 docs/마케팅이 없어요: ${폴더}`);
      o.repo = 폴더;
    } else if (a === '--json') o.json = true;
    else throw new Error(`모르는 옵션: ${a}\n사용법: node tools/릴스DM자동연결.js [--미리보기 | --실행] [--시작 <ISO>] [--최대 <1~20>] [--실행최대 <1~5>] [--폴더준비안함] [--커밋안함] [--편 <이름>…] [--저장소 <폴더>] [--json]`);
  }
  return o;
}

function 사람글(r) {
  if (r.skipped) return `릴스 댓글 DM 자동 연결을 건너뛰었어요(${r.skipped}).`;
  const 줄 = [`릴스 댓글 DM 자동 연결(${r.mode}) — ${r.since}부터, 한 회차 ${r.max}건까지`];
  if (r.refused) 줄.push(`  ⛔ 시작하지 않았어요(${r.refused}).`);
  for (const f of r.folders) 줄.push(`  폴더 ${f.episode}/${f.itemId}: ${f.state}${f.folderName ? ` (${f.folderName})` : ''}${f.code ? ` — ${f.code}` : ''}`);
  for (const n of r.notices) 줄.push(n.episode ? `  승인 요청 ${n.episode}/${n.itemId}: ${n.state}` : `  승인 요청: ${n.state}`);
  for (const a of r.autoApproved || []) 줄.push(`  상시 승인 ${a.refId}`);
  for (const e of r.executed) 줄.push(`  등록 ${e.refId}: ${e.status}${e.code ? ` ${e.code}` : ''}${e.error ? ` — ${e.error}` : ''}`);
  for (const x of r.rejected) 줄.push(`  건너뛰기 ${x.refId}: ${x.status}`);
  for (const x of r.reopened || []) 줄.push(`  다시 연 승인 ${x.refId} — ${x.reopenCount}번째`);
  for (const x of r.resumed || []) 줄.push(`  이어서 등록 ${x.refId}`);
  for (const x of r.retrying || []) 줄.push(`  다음 회차에 이어서 ${x.refId}: ${x.state}${x.reason ? ` (${x.reason})` : ''} — ${x.retryCount}번째`);
  for (const x of r.deferred || []) 줄.push(`  다음 회차로 ${x.refId}: ${x.reason}`);
  for (const x of r.needsReconciliation || []) 줄.push(`  🔍 대조 필요 ${x.episode}/${x.itemId}: ${x.reason || '기록을 대조해 주세요'}`);
  for (const i of r.issues) 줄.push(`  ⚠ ${i.단계} ${i.episode || i.refId || ''}: ${i.reason}`);
  if (줄.length === 1) 줄.push('  할 일이 없어요.');
  return 줄.join('\n');
}

/** 비차단 워크스페이스 동기화 함수(시험 자리면 null — 모듈도 불러오지 않는다) */
function 워크스페이스동기(env = process.env) {
  if (process.env.NODE_TEST_CONTEXT || env?.NODE_TEST_CONTEXT) return null;
  return async () => { try { return await require('./lib/워크스페이스승인동기.js').비차단동기화({ env }); } catch (e) { return { ok: false, error: String(e?.message || e).slice(0, 200) }; } };
}

async function main(args = process.argv.slice(2), { env = process.env, out = console.log } = {}) {
  if (꺼짐인가(env)) { out('SYNK_REELS_DM_AUTO=off — 릴스 댓글 DM 자동 연결을 건너뛰어요.'); return 0; }
  const o = 인자(args);
  // 워크스페이스 운영 승인함(12-07) — 실제 --실행 회차의 앞(최신 결정 받기) · 뒤(새 대기 카드 · 완료 결과 올리기). 미리보기 · 시험 자리는 0회, 실패해도 막지 않는다
  //   운영 기본 저장소(운영 사본 · 공용 작업본)의 회차에서만 — 별도 저장소 · 격리 거절 회차는 운영 상태 폴더도 만들지 않는다
  let 기본저장소 = false;
  if (o.write) { try { 기본저장소 = 저장소고르기({ repo: o.repo }, env).기본저장소 === true; } catch { 기본저장소 = false; } }
  const 동기 = o.write && 기본저장소 ? 워크스페이스동기(env) : null;
  const 동기경고 = (이름, v) => { try { const 글 = require('./lib/워크스페이스승인동기.js').동기화경고(이름, v); if (글) console.warn(글); } catch { /* 경고만 못 남긴다 */ } };
  const 앞동기 = 동기 ? await 동기() : null;
  동기경고('릴스 DM 앞', 앞동기);
  const 보고 = await 실행({ ...o, env });
  const 뒤동기 = 동기 && !보고.refused && !보고.skipped ? await 동기() : null;
  동기경고('릴스 DM 뒤', 뒤동기);
  // 앞뒤 동기화 결과를 보고에 함께 남긴다(기존 키는 그대로) — 동기화를 부른 회차에만
  if (동기) 보고.workspaceSync = { before: 앞동기, after: 뒤동기 };
  out(o.json ? JSON.stringify(보고, null, 2) : 사람글(보고));
  const 볼것 = 보고.issues.length || 보고.needsReconciliation?.length || 보고.executed.some((e) => e.status !== 'done');
  return 볼것 ? 2 : 0;
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(e?.message || e); process.exitCode = 1; });
}

module.exports = { 실행, 게시결과흔적적기, 게시결과잠금경로, 안내글, 기본시작, 최대검사, 실행최대검사, 시작검사, 기록올리기, 요청대조, 시험자리인가,
  꺼짐인가, 상시승인인가, 인자, main, 사람글, 저장소고르기, 비밀가림, 발송확정인가, 안전답장, 인프라장애인가, 발송잠금경로, 고정공용경로, 작업실잠금잡기 };
