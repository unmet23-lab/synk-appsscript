#!/usr/bin/env node
'use strict';
/**
 * 틱톡 9개 채널 댓글 수집 · 분류 · 초안 · 안전 답글(2026-12-08).
 *
 *   node tools/sns댓글소통/틱톡소통.js --드라이런 [--json]   Ego로 읽고 분류만 한다(원장 · LLM · 텔레그램 · 답글 없음)
 *   node tools/sns댓글소통/틱톡소통.js --초안만              생성 · 검증 · 원장에 초안(틱톡 답글 없음)
 *   node tools/sns댓글소통/틱톡소통.js --실행                실제 자동 답글 + 에스컬레이션
 *   공통: [--계정 synk.mn,synkbrief] [--시간 <N>](기본 72, --실행은 72 이하) [--최대 <N>](계정당 읽을 댓글, 기본 20, 1~100)
 *         [--작업실동기화](workspace.synk.im 수신함에 에스컬레이션 · 초안 항목을 겹치지 않게 만든다) [--json]
 *
 * 공용 모듈(페르소나 · 검증 · 생성 · 워크스페이스)의 불변식을 그대로 따른다:
 *   자기 댓글 무시 → 원장 종결 건 건너뜀 → 강제 에스컬레이션 → 스팸 → 72시간 창(시각을 못 읽으면 자동 게시 금지).
 *   답글을 누르기 직전에 원장에 sending을 원자 저장하고, 결과를 모르면 unknown으로 남겨 절대 다시 보내지 않는다.
 * 킬 스위치: SYNK_SNS_COMMENT_AUTO=off 또는 SYNK_TIKTOK_COMMENT_AUTO=off면 바로 0으로 끝난다.
 * 상태: SYNK_TIKTOK_COMMENT_STATE(없으면 SYNK_SNS_COMMENT_STATE, 그것도 없으면 %LOCALAPPDATA%/synk/sns-comment-auto)
 *   tiktok-state.json(원자 쓰기 원장) · tiktok-comment-auto.lock.sqlite(OS 배타 잠금).
 * 시험 자리(NODE_TEST_CONTEXT)에서는 stateDir · runEgoImpl · notifyImpl을 주입하지 않으면 코드 2로 거절한다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 페르소나 = require('./lib/페르소나.js');
const 검증 = require('./lib/검증.js');
const 생성 = require('./lib/생성.js');
const 워크 = require('./lib/워크스페이스.js');
const 틱톡 = require('./lib/틱톡.js');
const { ego실행감싸기 } = require('../lib/ego차례.js');
const { 한국이름캡션인가, 몽골이름답글만들기, 이름게시물거절인가 } = require('./lib/몽골이름답글.js');
const 다국어이름 = require('../lib/다국어이름한글.js');
const 이름답글 = require('./lib/이름답글.js');

const STATE_SCHEMA = 'synk-tiktok-comment-state/v1';
const STATE_FILE = 'tiktok-state.json';
const LOCK_FILE = 'tiktok-comment-auto.lock.sqlite';
const 시간 = 3_600_000;
const 보관일 = 45;
const 종결 = new Set(['sending', 'sent', 'unknown', 'escalated', 'hold', 'ignored', 'dm_owned']);
const 영구보존 = new Set(['sending', 'unknown']);
const 실패재시도상한 = 3;
// 틱톡 한도는 정본 기본값보다 넉넉해질 수 없다(채널당 1회 8건 · 1시간 15건 · 작성자 24시간 2건, 12-09 안전 상향)
const 한도상한 = { perRunPerChannel: 8, perChannelPerHour: 15, perAuthorPer24h: 2 };
// 명시했지만 음수 · 숫자 아님처럼 잘못된 한도는 상한이 아니라 이 보수 기본값으로 떨어진다(fail-closed)
const 한도보수 = { perRunPerChannel: 3, perChannelPerHour: 6, perAuthorPer24h: 2 };
const 카테고리글 = {
  refund_billing: '환불, 결제', business_inquiry: '가격, 견적, 협업 문의', legal_copyright: '저작권, 신고, 법적 문제', dispute_anger: '강한 불만',
  abuse_hate: '욕설, 혐오', personal_sensitive: '개인정보, 비자, 의료, 법률', politics_religion: '정치, 종교', self_harm: '자해 위험', minor_safety: '미성년 안전',
  content_error: '내용 오류 지적', content_request: '콘텐츠 제작 요청', needs_video_visual: '영상을 직접 봐야 함', uncertain: '판단이 애매함', unknown_reply: '답글 게시 결과 미확인',
};
const 카테고리우선순위 = {
  self_harm: 0, minor_safety: 0, legal_copyright: 1, refund_billing: 1, personal_sensitive: 1,
  dispute_anger: 2, business_inquiry: 2, content_error: 3, content_request: 4, unknown_reply: 3, needs_video_visual: 4, politics_religion: 4, abuse_hate: 5, uncertain: 5,
};
const 보류이유글 = {
  time_unknown: '댓글 작성 시각을 확인하지 못해 자동 답글을 보류함',
  older_than_window: '자동 답글 허용 시간(72시간)을 지나 보류함',
  tiktok_too_long: '틱톡 답글 150자 제한을 넘어 보류함',
  shadow_draft: '초안 전용(--초안만) 실행으로 저장함',
  per_author_limit: '같은 작성자 24시간 답글 한도에 도달해 보류함',
  auto_disabled: '자동 답글이 꺼져 있거나 보류 전용 채널이라 보류함',
};

// ───────── 인자 ─────────

function parseArgs(argv) {
  const 틀림 = (m) => { throw Object.assign(new Error(m), { code: 'USAGE' }); };
  const 알려진 = new Set(['--드라이런', '--초안만', '--실행', '--계정', '--시간', '--최대', '--작업실동기화', '--json']);
  const 값옵션 = new Set(['--계정', '--시간', '--최대']);
  const 값들 = new Map();
  const flags = new Set();
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (!알려진.has(tok)) 틀림(`모르는 인자: ${tok}`);
    if (값옵션.has(tok)) {
      if (값들.has(tok)) 틀림(`${tok} 옵션은 한 번만 준다`);
      const next = argv[i + 1];
      if (next === undefined || String(next).trim() === '' || String(next).startsWith('--')) {
        if (tok === '--계정') 틀림('--계정 뒤에 틱톡 핸들을 준다(쉼표로 여럿)');
        if (tok === '--시간') 틀림('--시간 뒤에 0보다 크고 720 이하인 수를 준다');
        틀림('--최대 뒤에 1 이상 100 이하인 정수를 준다');
      }
      값들.set(tok, next);
      i += 1;
    } else {
      flags.add(tok);
    }
  }
  const has = (f) => flags.has(f) || 값들.has(f);
  const val = (f) => 값들.get(f);
  const modes = [['--드라이런', 'dry'], ['--초안만', 'draft'], ['--실행', 'run']].filter(([f]) => has(f)).map(([, m]) => m);
  if (modes.length > 1) 틀림('--드라이런 · --초안만 · --실행 중 하나만 준다');
  const mode = modes[0] || 'dry';
  const hours = has('--시간') ? Number(val('--시간')) : 72;
  if (!Number.isFinite(hours) || hours <= 0 || hours > 720) 틀림('--시간은 0보다 크고 720 이하인 수');
  if (mode === 'run' && hours > 72) 틀림('--실행의 --시간은 72 이하(더 긴 창은 --드라이런 · --초안만 전용)');
  const max = has('--최대') ? Number(val('--최대')) : 20;
  if (!Number.isInteger(max) || max < 1 || max > 100) 틀림('--최대는 1 이상 100 이하인 정수');
  let accounts = null;
  if (has('--계정')) {
    const raw = val('--계정');
    accounts = [];
    for (const h of String(raw).split(',').map((x) => x.trim()).filter(Boolean)) {
      const p = 틱톡.resolveProfile(h);
      if (!p) 틀림(`정본에 없는 틱톡 계정: ${h}`);
      if (!accounts.includes(p.handle)) accounts.push(p.handle);
    }
    if (!accounts.length) 틀림('--계정 뒤에 틱톡 핸들을 준다(쉼표로 여럿)');
  }
  return { mode, hours, max, accounts, sync: has('--작업실동기화'), json: has('--json') };
}

// ───────── 원장 ─────────

function 기본상태폴더(env = process.env) {
  if (env.SYNK_TIKTOK_COMMENT_STATE) return path.resolve(env.SYNK_TIKTOK_COMMENT_STATE);
  if (env.SYNK_SNS_COMMENT_STATE) return path.resolve(env.SYNK_SNS_COMMENT_STATE);
  return path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'sns-comment-auto');
}

function 빈원장() { return { schema: STATE_SCHEMA, items: {}, channels: {}, authors: {}, escalations: { day: null, count: 0 }, alerts: {} }; }

function 원장읽기(stateDir) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(stateDir, STATE_FILE), 'utf8').replace(/^﻿/, ''));
    if (v?.schema !== STATE_SCHEMA) throw new Error('schema');
    const obj = (x, d) => (x && typeof x === 'object' && !Array.isArray(x) ? x : d);
    return { ...빈원장(), ...v, items: obj(v.items, {}), channels: obj(v.channels, {}), authors: obj(v.authors, {}), escalations: obj(v.escalations, { day: null, count: 0 }), alerts: obj(v.alerts, {}) };
  } catch (e) {
    if (e.code === 'ENOENT') return 빈원장();
    throw Object.assign(new Error(`틱톡 댓글 원장을 읽지 못함 — 손으로 확인하기 전에는 돌지 않는다(${e.message})`), { code: 'STATE_UNREADABLE' });
  }
}

function 원장쓰기(stateDir, state) {
  // 원장에는 작성자 핸들 · 답글이 들어 있다 — 폴더 0700 · 파일 0600
  fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  const file = path.join(stateDir, STATE_FILE);
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(state, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* 무시 */ }
    throw e;
  }
}

function 다듬기(state, now) {
  const 창 = (arr, ms) => (Array.isArray(arr) ? arr.filter((t) => now - Date.parse(t) < ms) : []);
  for (const [k, ch] of Object.entries(state.channels)) {
    ch.sentAt = 창(ch.sentAt, 시간);
    if (ch.pausedUntil && Date.parse(ch.pausedUntil) <= now) delete ch.pausedUntil;
    if (!ch.sentAt.length && !ch.pausedUntil && !ch.pauseNotified) delete state.channels[k];
  }
  for (const [k, arr] of Object.entries(state.authors)) { const v = 창(arr, 24 * 시간); if (v.length) state.authors[k] = v; else delete state.authors[k]; }
  // 45일 보관 — sending · unknown(올라갔을 수 있는 건) · 미발송 카드 · 미동기화/미종결 갱신 건은 지우지 않고, 틱톡 화면에서 계속 보이는 항목은 lastSeenAt으로 유지한다
  for (const [k, it] of Object.entries(state.items)) {
    const decided = Date.parse(it?.decidedAt || '');
    const seen = Date.parse(it?.lastSeenAt || '');
    const latest = Math.max(Number.isFinite(decided) ? decided : -Infinity, Number.isFinite(seen) ? seen : -Infinity);
    if (Number.isFinite(latest) && now - latest > 보관일 * 24 * 시간 && !영구보존.has(it.status) && it.cardState !== 'card_pending' && it.syncPending !== true && it.resolvePending !== true) delete state.items[k];
  }
}

const 서울날 = (ms) => new Date(ms + 9 * 시간).toISOString().slice(0, 10);
// 틱톡 핸들은 점(.)과 밑줄(_)이 서로 다른 계정이므로 handleKey로 보존한다
const authorKeyOf = (chKey, author) => (틱톡.handleKey(author) ? `${chKey}|name:${틱톡.handleKey(author)}` : null);

// ───────── 몽골어 이름 무LLM 답글 ─────────

/**
 * lab-mn(synk.mn) 이름 요청을 LLM 없이 결정적으로 바꾼다(메타 채널과 같은 30종 문구 · 최근 답글 지문 반복 차단 공용 모듈).
 * 품질 검사를 통과하고 틱톡 150자 안에 드는 문구만 쓰며(자르지 않음), 이름 요청 영상 캡션이면 로마자 단독 이름도 바꾼다.
 * 이름 요청이 아니거나 30종 모두 떨어지면 null(기존 생성 흐름으로 넘긴다).
 */
function 몽골이름틱톡답글본({ persona, row, recentReplies = [], dmKeywords = [], config = {}, keyHash = '' } = {}) {
  return 몽골이름답글만들기({
    persona, row, recentReplies, dmKeywords, config, keyHash,
    // E6 · GE16: 몽골 이름 모집 영상(row.post.text 등 캡션)이면 라틴 단독 이름도 받는 이름게시물 모드로 바꾼다
    이름게시물: 틱톡이름게시물인가(row), maxCodePoints: 150,
    // E6: 틱톡은 후보 장부(requests.json)로 내보내지 않으니 「목록 · 아이디어에 적었다」는 몽골어 약속 문구도 고르지 않는다
    accept: (t) => 틱톡.fitsTikTokLimit(t) && !목록약속_RE.test(t),
  });
}

// 다국어 목록 약속과 과거 몽골어 문구가 들어오면 계속 걸러 낸다.
const 목록약속_RE = /danh sách|リスト|候補|ro'yxatiga|g'oyalariga|nossa lista|fila de ideias|handwriting list|idea queue|жагсаалт|санаанд\s*орууллаа|санаандаа\s*нэмлээ|тэмдэглэлдээ\s*авлаа/i;
/**
 * 틱톡 이름 모집 영상인가 — 명시 nameRequestPost가 먼저, 없으면 수집기가 넣는 row.post.text(영상 설명)를 맨 앞에 두고
 * 제목 · 캡션까지 몽골어 · 한국어 모집 정규식과 다섯 언어 모집 정규식(둘 다 부정 · 금지 문맥 가드)으로 본다(E6 · GE16).
 */
// GG7(2026-12-10): 캡션(영상 설명 · 제목)이 「이름을 남기지 말라」는 금지 모집글인가
function 틱톡금지캡션인가(row) {
  const 글 = [row?.post?.text, row?.post?.title, row?.videoDesc, row?.postCaption, row?.postTitle].filter((x) => typeof x === 'string' && x.trim()).join('\n');
  return Boolean(글) && (이름답글.금지모집글인가(이름답글.몽골이름게시물글_RE, 글) || 이름답글.금지모집글인가(이름답글.다국어이름게시물글_RE, 글));
}
// B1 · GB9: 이름 요청을 받지 않는다 · 마감했다는 캡션인가 — 명시 이름 영상 표시(nameRequestPost: true)가 있으면 거절로 보지 않는다
function 틱톡거절캡션인가(row) {
  if (row?.post?.nameRequestPost === true || row?.nameRequestPost === true) return false;
  return 이름게시물거절인가([row?.post?.text, row?.post?.title, row?.videoDesc, row?.postCaption, row?.postTitle].filter((x) => typeof x === 'string').join('\n'));
}
function 틱톡이름게시물인가(row) {
  // GG7 · r3 GA27: 금지 캡션 → 어느 쪽이든 명시 false → 그 밖의 명시 true 순서
  if (틱톡금지캡션인가(row)) return false;
  if (row?.post?.nameRequestPost === false || row?.nameRequestPost === false) return false;
  if (row?.post?.nameRequestPost === true || row?.nameRequestPost === true) return true;
  const 글 = [row?.post?.text, row?.post?.title, row?.videoDesc, row?.postCaption, row?.postTitle].filter((x) => typeof x === 'string' && x.trim()).join('\n');
  if (!글 || 틱톡거절캡션인가(row)) return false;
  return 이름답글.부정없이맞음(이름답글.몽골이름게시물글_RE, 글) || 이름답글.다국어이름게시물인가(글);
}

/**
 * 6개국 이름 요청 무LLM 답글(12-09 — 실행.js 이름답글시도와 같은 변환 · 문구). lab-mn은 위 몽골 30종 공용 모듈 그대로,
 * lab-vn · lab-jp · lab-uz · lab-br · lab-us는 다국어 확정 문구 가운데 품질 검사를 통과하고 틱톡 150자 안에 드는 문구만. 아니면 null.
 */
function 이름틱톡답글(opts = {}) {
  const { persona, row, recentReplies = [], dmKeywords = [], config = {}, keyHash = '' } = opts;
  const 언어 = 이름답글.이름페르소나언어[persona?.id];
  if (!언어) return null;
  const 한국이름거절 = row?.post?.koreanNamePost === false || row?.koreanNamePost === false;
  if (!한국이름거절 && (row?.post?.koreanNamePost === true || row?.koreanNamePost === true || 한국이름캡션인가(row))) return null;
  // GE3: 문서 허용 언어(doc.autoAllowedLanguages → config.autoAllowedLanguages) 밖이면 무LLM 이름 답글을 쓰지 않는다
  if (!이름답글.자동허용언어인가(config, 언어)) return null;
  // GG7: 금지 캡션 영상이면 사전 이름에도 무LLM 이름 답글을 쓰지 않는다
  if (틱톡금지캡션인가(row) || 틱톡거절캡션인가(row)) return null;
  if (언어 === 'mn') return 몽골이름틱톡답글본(opts);
  // GD7: 이름 모집 영상(명시 nameRequestPost 또는 영상 설명 · 캡션 · 제목의 모집 문구 — 부정 · 금지 문맥 제외)이면 이름게시물로 넘긴다
  const res = 다국어이름.변환하기(row?.text, { 언어, 이름게시물: 틱톡이름게시물인가(row) });
  if (!res || res.허용 !== true) return null;
  // GD8: 틱톡은 후보 장부(requests.json)로 내보내지 않으니 「목록에 적었다」는 문구(확정 문구표 0 · 6번 등)는 고르지 않는다
  const text = 이름답글.문구고르기({ 언어, 결과: res, persona, row, recentReplies, dmKeywords, config, keyHash,
    accept: (t) => 틱톡.fitsTikTokLimit(t) && !목록약속_RE.test(t) });
  if (!text) return null;
  return {
    action: 'reply', reason: 'multilingual_name_auto', replyText: text, replyLanguage: 언어, detectedLanguage: 언어,
    commentKo: `${언어} 이름 ${res.이름} 한글 표기 요청(${res.한글})`, reasonKo: '이름 한글 표기 자동 변환', confidence: 1, source: 'multilingual_name_auto', model: 'deterministic:multilingual_name_auto',
  };
}
// 예전 이름(lab-mn 전용이던 함수) — 6개국 공용과 같다
const 몽골이름틱톡답글 = 이름틱톡답글;

// ───────── 텔레그램 ─────────

function 카드글({ persona, profile, row, decision, inboxId = null }) {
  const 줄 = (s, n = 300) => { const t = 검증.maskPii(String(s || '')).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const lines = [
    `[틱톡 댓글 사람 확인] ${persona?.personaName || profile.handle} (@${profile.handle})`,
    `댓글(${줄(row.author, 40) || '작성자 모름'}): ${줄(row.text)}`,
  ];
  if (decision.commentKo && decision.commentKo.trim() && decision.commentKo.trim() !== String(row.text || '').trim()) lines.push(`번역: ${줄(decision.commentKo)}`);
  lines.push(`곤란한 이유: ${카테고리글[decision.category] || decision.category || '판단 필요'}${decision.reasonKo ? ` (${줄(decision.reasonKo, 120)})` : ''}`);
  if (decision.suggestedReply) lines.push(`추천 답장: ${줄(decision.suggestedReply)}`);
  lines.push(`바로 가기: ${inboxId ? 워크.deepLink(inboxId) : 틱톡.STUDIO_COMMENT_URL}`);
  const text = lines.join('\n');
  return text.length > 3800 ? `${text.slice(0, 3799)}…` : text;
}

function 기본알림(env) {
  const 텔레그램 = require('../lib/텔레그램보내기.js');
  return (text, { silent = true } = {}) => 텔레그램.보내기(텔레그램.기본대상, text, { silent, env });
}

// ───────── 실행 ─────────

/**
 * 한 회차 → { code, report }.
 * deps(시험 · 운영): stateDir · runEgoImpl(script, meta) · egoSlotImpl(fn) · notifyImpl · callClaudeImpl · keyOptions · client · fetchImpl · now · personasDoc · dmIndex · env · config · log
 */
async function run(opts, deps = {}) {
  const env = deps.env || process.env;
  const log = deps.log || (() => {});
  const report = { mode: opts.mode, startedAt: null, counts: {}, accounts: [], items: [], notes: [] };
  const 세기 = (k) => { report.counts[k] = (report.counts[k] || 0) + 1; };
  if (['SYNK_SNS_COMMENT_AUTO', 'SYNK_TIKTOK_COMMENT_AUTO'].some((k) => String(env[k] || '').trim().toLowerCase() === 'off')) return { code: 0, report: { ...report, status: 'off' } };
  if (env.NODE_TEST_CONTEXT && (!deps.stateDir || typeof deps.runEgoImpl !== 'function' || typeof deps.notifyImpl !== 'function')) {
    return { code: 2, report: { ...report, status: 'refused', reason: '시험 자리에서는 stateDir · runEgoImpl · notifyImpl을 주입해야 한다' } };
  }
  const nowFn = typeof deps.now === 'function' ? deps.now : () => (Number.isFinite(deps.now) ? deps.now : Date.now());
  const now = nowFn();
  report.startedAt = new Date(now).toISOString();
  const stateDir = deps.stateDir || 기본상태폴더(env);
  const notify = deps.notifyImpl || 기본알림(env);
  const doc = deps.personasDoc || 페르소나.loadPersonas();
  // GE3: 문서 허용 언어를 cfg로 넘겨 무LLM 이름 답글 경로도 같은 허용 언어를 따른다
  const cfg = { ...doc.defaults, autoAllowedLanguages: doc.autoAllowedLanguages, maxGenerationsPerRun: 15, maxStaleDraftsPerRun: 5, ...(deps.config || {}) };
  // GB5: 명시한 0 한도가 falsy 대체로 상한값(8/15/2)으로 치환되지 않도록 0 이상 유한 숫자만 그대로 상한 적용한다.
  // 미지정(undefined · null · '')만 상한값을 쓰고, 음수 · 숫자 아님처럼 잘못 적힌 값은 보수 기본값(3/6/2)으로 닫는다.
  const 한도 = Object.fromEntries(Object.entries(한도상한).map(([k, v]) => {
    const raw = cfg[k];
    if (raw === undefined || raw === null || raw === '') return [k, v];
    const n = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : NaN;
    return [k, Number.isFinite(n) && n >= 0 ? Math.min(n, v) : Math.min(한도보수[k], v)];
  }));
  const dry = opts.mode === 'dry';
  // 답글 발송의 ego 자리 감싸기(GA5) — 운영(실제 ego)은 ego실행감싸기, 시험은 egoSlotImpl로 대기를 흉내 낸다. runEgoImpl만 준 기존 시험은 그대로 지난다.
  const 슬롯감싸기 = typeof deps.egoSlotImpl === 'function'
    ? deps.egoSlotImpl
    : (!deps.runEgoImpl && !env.NODE_TEST_CONTEXT ? (fn) => ego실행감싸기({ tag: 'tiktok-comment', env }, fn) : null);
  const runEgo = async (script, meta) => {
    try {
      const r = deps.runEgoImpl
        ? await deps.runEgoImpl(script, meta)
        : await ego실행감싸기({ tag: 'tiktok-comment', env }, () => 틱톡.runEgoScript(script, { timeoutMs: meta.timeoutMs }));
      return r && typeof r === 'object' ? r : { ok: false, errorCode: 'NO_RESULT', uncertain: true };
    } catch (e) {
      return { ok: false, errorCode: e?.code === 'ETIMEDOUT' ? 'EGO_TIMEOUT' : 'EGO_ERROR', uncertain: true, message: String(e?.message || e).slice(0, 200) };
    }
  };

  let 잠금 = null;
  if (!dry) {
    const { OS잠금 } = require('../lib/OS잠금.js');
    잠금 = OS잠금(path.join(stateDir, LOCK_FILE));
    if (잠금.busy) return { code: 0, report: { ...report, status: 'locked' } };
  }
  try {
    const state = 원장읽기(stateDir);
    다듬기(state, now);
    const 저장 = () => { if (dry) return; 잠금?.지키기?.(); 원장쓰기(stateDir, state); };
    const dmIndex = deps.dmIndex || 검증.loadDmCampaignIndex(deps.dmIndexOptions || {});

    // 작업실 동기화(선택) — 실패해도 틱톡 쪽 일은 계속한다
    let sync = null;
    if (opts.sync) {
      if (dry) report.notes.push('드라이런에서는 작업실 동기화를 하지 않는다');
      else {
        try {
          const client = deps.client || await 워크.connect({ fetchImpl: deps.fetchImpl, env });
          const ws = await client.getWorkspace();
          const byHandle = new Map();
          const 후보 = [...워크.buildChannels(ws), ...(Array.isArray(ws?.channels) ? ws.channels : [])];
          for (const c of 후보) {
            if (!c || String(c.platform || '').toLowerCase() !== 'tiktok' || !c.id) continue;
            for (const h of [c.handle, c.url].filter(Boolean).map(페르소나.핸들정규)) {
              const p = 틱톡.resolveProfile(h);
              if (p && !byHandle.has(p.handle)) byHandle.set(p.handle, c.id);
            }
          }
          sync = { client, byHandle, inbox: Array.isArray(ws?.inbox) ? ws.inbox.slice() : [] };
        } catch (e) {
          report.notes.push(`작업실 동기화를 못 했다(${e?.code || 'error'}) — 틱톡 처리는 계속한다`);
          세기('sync_unavailable');
        }
      }
    }
    const 미러 = async (profile, row, { replyDraft = '', triage = null, keyHash = '', itemKey = '' } = {}) => {
      if (!opts.sync) return null;
      if (!sync) return { created: false, inboxId: null, failed: true };
      const channelId = sync.byHandle.get(profile.handle);
      if (!channelId) { 세기('sync_no_channel'); return { created: false, inboxId: null, failed: true, noChannel: true }; }
      const safeText = 검증.maskPii(String(row.text || '')).trim();
      const safeDraft = 검증.maskPii(String(replyDraft || '')).slice(0, 10_000);
      const itemUrl = keyHash ? `${틱톡.STUDIO_COMMENT_URL}#key=${keyHash}` : 틱톡.STUDIO_COMMENT_URL;
      const fullKey = itemKey || (keyHash ? `tiktok:${profile.handle}:${keyHash}` : '');
      const 같음 = (r) => {
        if (!r || r.channelId !== channelId) return false;
        const m = /#key=([0-9a-f]{16})\b/.exec(String(r.url || ''));
        if (m && keyHash) return m[1] === keyHash;
        if (m && !keyHash) return false;
        // #key= 없는 구형 수신함 항목은 이번 회차와 영구 원장(state.items) 양쪽에서 다른 댓글 키가 쓰지 않았을 때만 매칭한다
        if (keyHash && r._claimedKey && r._claimedKey !== keyHash) return false;
        if (fullKey && r.id && Object.values(state.items).some((it) => it && it.inboxId === r.id && it.key !== fullKey)) return false;
        return 틱톡.handleKey(r.author) === 틱톡.handleKey(row.author) && String(r.text || '').trim() === safeText;
      };
      const 있던 = sync.inbox.find(같음);
      if (있던) {
        if (keyHash && !/#key=[0-9a-f]{16}\b/.test(String(있던.url || ''))) 있던._claimedKey = keyHash;
        세기('sync_duplicate');
        return { created: false, inboxId: 있던.id || null, failed: false };
      }
      const safeTriage = triage ? { ...triage, commentKo: 검증.maskPii(String(triage.commentKo || '')), reasonKo: 검증.maskPii(String(triage.reasonKo || '')) } : null;
      const autoTriage = 워크.triageMeta(safeTriage, nowFn());
      const body = {
        channelId, kind: 'comment', author: row.author, text: safeText, url: itemUrl, status: 'open',
        replyDraft: safeDraft, ...(autoTriage ? { autoTriage } : {}),
      };
      try {
        const res = await sync.client.post('/api/social/inbox', body);
        const inboxId = res?.item?.id || res?.inbox?.id || res?.id || null;
        sync.inbox.push({ id: inboxId, channelId, author: row.author, text: safeText, url: itemUrl });
        세기('sync_created');
        return { created: true, inboxId, failed: false };
      } catch (e) {
        세기('sync_failed');
        report.notes.push(`작업실 수신함 만들기 실패(${e?.code || 'error'})`);
        return { created: false, inboxId: null, failed: true };
      }
    };

    const targets = 틱톡.TIKTOK_PROFILES.filter((p) => !opts.accounts || opts.accounts.includes(p.handle));
    // 이전 회차에서 작업실 POST 또는 승격 resolved 갱신이 실패했던 대기 건을 먼저 재시도한다
    if (opts.sync && sync) {
      const targetChKeys = new Set(targets.map((p) => `tiktok:${p.handle}`));
      for (const it of Object.values(state.items)) {
        if (!it || !targetChKeys.has(it.channelId)) continue;
        if (it.resolvePending === true && it.inboxId && typeof sync.client?.updateInbox === 'function') {
          try {
            const pObj = doc.personas.find((x) => x.id === it.personaId) || null;
            const rr = await 워크.markResolved(sync.client, it.inboxId, { autoTriage: { state: 'auto_replied', reasonKo: '틱톡 자동 답글 게시 완료', commentKo: '', category: '', personaId: pObj?.id || it.personaId || '' } });
            if (rr?.saved || rr?.reason === 'already_resolved' || rr?.reason === 'row_missing') { it.resolvePending = false; 저장(); }
          } catch { /* 다음 회차 */ }
        }
        if (it.status === 'sent' && it.syncPending === true) {
          it.syncPending = false;
          delete it.syncPayload;
          저장();
          continue;
        }
        if (it.syncPending !== true || !it.syncPayload) continue;
        const prof = targets.find((p) => `tiktok:${p.handle}` === it.channelId);
        if (!prof) continue;
        const m = await 미러(prof, { author: it.syncPayload.author, text: it.syncPayload.text }, { replyDraft: it.syncPayload.draft, triage: it.syncPayload.triage, keyHash: it.syncPayload.keyHash, itemKey: it.key });
        if (m && m.failed === false) {
          it.syncPending = false;
          delete it.syncPayload;
          if (m.inboxId) {
            it.inboxId = m.inboxId;
            if (it.cardState === 'card_pending' && it.card && typeof it.card.text === 'string') {
              it.card.text = it.card.text.replace(틱톡.STUDIO_COMMENT_URL, 워크.deepLink(m.inboxId));
            }
          }
          저장();
        }
      }
    }
    let 생성수 = 0, 묵은초안수 = 0, 키소진 = false;

    const 기록 = (key, row, persona, fields) => {
      const prev = state.items[key] || {};
      const isoNow = new Date(nowFn()).toISOString();
      state.items[key] = { ...prev, key, channelId: row.channelId, authorKey: authorKeyOf(row.channelId, row.author), personaId: persona?.id || null, model: 생성.MODEL, promptVersion: doc.promptVersion, decidedAt: isoNow, lastSeenAt: isoNow, ...fields };
      저장();
      return state.items[key];
    };
    const 최근답글 = (chKey) => Object.values(state.items)
      .filter((it) => it.channelId === chKey && it.replyText && ['sent', 'hold', 'unknown'].includes(it.status))
      .sort((a, b) => String(b.decidedAt).localeCompare(String(a.decidedAt))).slice(0, cfg.recentRepliesWindow || 20).map((it) => it.replyText);
    const 전송중수 = (chKey, authorKey = null) => {
      const curNow = nowFn();
      const win = authorKey ? 24 * 시간 : 시간;
      return Object.values(state.items).filter((it) => it && it.status === 'sending' && it.channelId === chKey && (!authorKey || it.authorKey === authorKey) && curNow - Date.parse(it.attemptAt || '') < win).length;
    };
    const 키워드들 = (row, persona) => {
      const s = new Set(검증.dmKeywordsFor(row, dmIndex));
      for (const id of persona?.match?.accountIds || []) for (const k of dmIndex?.keywordsByAccount?.get?.(id) || []) s.add(k);
      return [...s];
    };
    const 생성하기 = async (persona, row) => {
      생성수 += 1;
      // 시험 자리에서는 진짜 Claude 키를 절대 부르지 않는다
      if (env.NODE_TEST_CONTEXT && !deps.callClaudeImpl) return { action: 'error', reason: 'test_no_llm' };
      return 생성.generateReply({
        persona, comment: { text: row.text, author: row.author, createdAt: row.createdAt }, post: { url: row.post.url, title: '', text: row.post.text },
        recentReplies: 최근답글(row.channelId), dmKeywords: 키워드들(row, persona), allowedLanguages: doc.autoAllowedLanguages, config: cfg,
        callClaudeImpl: deps.callClaudeImpl, keyOptions: deps.keyOptions, isNamePost: 틱톡이름게시물인가(row),
      });
    };
    const 분류 = (st, persona, d = {}) => ({
      state: st,
      reasonKo: 검증.maskPii(String(d.reasonKo || d.reason || '')),
      commentKo: 검증.maskPii(String(d.commentKo || '')),
      category: d.category || '',
      personaId: persona?.id || '',
    });
    const 종결여부 = (entry) => {
      if (!entry) return false;
      if (opts.mode === 'run' && entry.status === 'hold' && entry.reason === 'shadow_draft') return false;
      return 종결.has(entry.status) || (entry.status === 'failed' && (entry.failures || 0) >= 실패재시도상한);
    };

    // 에스컬레이션 카드 — 긴급 먼저, 비긴급은 위험 범주 우선으로 하루 5통까지(보낸 것만 센다 · 발송 시각 기준 날짜 사용).
    // GA10 · GA4: 회차는 2패스다. 1패스가 모든 계정을 수집하고 위험 댓글만 먼저 기록한 뒤, 어떤 계정의 일반 답글 브라우저 호출보다 앞서
    // 전역으로 한 번(retryUrgentOnFail: true) 모든 계정의 위험 카드를 계정 간 우선순위와 하루 5통 상한대로 보낸다. 2패스가 끝나면 한 번 더 부른다
    // (card_sent · card_suppressed는 다시 보내지 않는다). 첫 플러시에서 실패한 긴급 카드만 이번회차시도카드에 넣지 않아 회차 끝에 딱 한 번 더 시도한다.
    const 이번회차시도카드 = new Set(); // 이번 회차에 이미 시도한 카드(실패 · 로컬 억제 포함)는 다시 세거나 보내지 않는다
    const 대기카드보내기 = async ({ retryUrgentOnFail = false } = {}) => {
      const 대기카드 = Object.values(state.items).filter((it) => it.cardState === 'card_pending' && it.card && !이번회차시도카드.has(it) && (!opts.accounts || opts.accounts.some((h) => it.channelId === `tiktok:${h}`)));
      const 우선 = (it) => (it.urgent === true ? -1 : (카테고리우선순위[it.category] ?? 4));
      대기카드.sort((a, b) => 우선(a) - 우선(b));
      for (const it of 대기카드) {
        const 긴급 = it.urgent === true;
        if (!(retryUrgentOnFail && 긴급)) 이번회차시도카드.add(it);
        const cardNow = nowFn();
        const cardDay = 서울날(cardNow);
        if (state.escalations.day !== cardDay) state.escalations = { day: cardDay, count: 0 };
        if (!긴급 && state.escalations.count >= (cfg.escalationsPerDay || 5)) {
          // 작업실에 미러된 건은 수신함에서 볼 수 있어 억제하고, 작업실 없이 로컬만 돌 때는 다음 날 이어서 보낸다
          if (it.inboxId) it.cardState = 'card_suppressed';
          세기('card_suppressed');
          저장();
          continue;
        }
        let r;
        try { r = await notify(it.card.text, { silent: it.card.silent !== false }); } catch (e) { r = { ok: false, error: e.message }; }
        if (r?.ok) {
          const sentNow = nowFn();
          const sentDay = 서울날(sentNow);
          if (state.escalations.day !== sentDay) state.escalations = { day: sentDay, count: 0 };
          it.cardState = 'card_sent';
          it.cardSentAt = new Date(sentNow).toISOString();
          if (!긴급) state.escalations.count += 1;
          이번회차시도카드.add(it);
          세기('card_sent');
        } else 세기('card_failed');
        저장();
      }
    };

    // GA10: 댓글 한 건 처리(1패스 위험 댓글 · 2패스 일반 댓글 · 드라이런 공용). 'break'를 돌려주면 그 계정의 남은 댓글을 멈춘다.
    const 항목처리 = async (ctx, item) => {
      const { profile, persona, chKey, ch, acct, 미확인보호찾기 } = ctx;
      const { c, key, keyHash, row, entry, authorKey, th, pre, createdAt, caption } = item;
      const isEscalate = pre.action === 'escalate';
      // GB4: 위험 댓글은 상한과 무관하게 모두 처리하되 처리 수에는 넣어, 일반 댓글이 --최대를 넘치지 않게 한다
      if (!isEscalate && ctx.새처리수 >= opts.max) return 'break';
      const 보고 = (action, reason) => { report.items.push({ key, handle: profile.handle, personaId: persona.id, action, reason }); 세기(action); };
      // GB2 · CB1: 같은 회차 앞 댓글의 발송이 sending · unknown으로 남았으면 같은 (작성자, 본문) 후속 댓글은 바로 막는다
      const 회차보호 = 미확인보호찾기(authorKey, th);
      if (회차보호) { 보고('already_processed', `${회차보호.status}_guard`); return; }
      ctx.새처리수 += 1;
      if (dry) { 보고(pre.action, pre.reason); return; }

      const 보류 = async (fields, draftText = '', d = {}) => {
        const holdReasonKo = fields.reason === 'older_than_window'
          ? `자동 답글 허용 시간(${opts.hours}시간)을 지나 보류함`
          : (보류이유글[fields.reason] || fields.reason || '');
        const triage = 분류('hold', persona, { ...d, reasonKo: holdReasonKo, reason: fields.reason });
        const m = await 미러(profile, row, { replyDraft: draftText, triage, keyHash, itemKey: key });
        const syncFields = m?.failed ? { syncPending: true, syncPayload: { author: row.author, text: 검증.maskPii(row.text), draft: 검증.maskPii(draftText), keyHash, triage } } : { syncPending: false };
        기록(key, row, persona, { status: 'hold', replyText: draftText || null, ...(m?.inboxId ? { inboxId: m.inboxId } : {}), ...syncFields, ...fields });
        보고('hold', fields.reason);
      };
      const 에스컬레이션 = async (d) => {
        const triage = 분류('needs_human', persona, d);
        const m = await 미러(profile, row, { replyDraft: d.suggestedReply || '', triage, keyHash, itemKey: key });
        const syncFields = m?.failed ? { syncPending: true, syncPayload: { author: row.author, text: 검증.maskPii(row.text), draft: 검증.maskPii(d.suggestedReply || ''), keyHash, triage } } : { syncPending: false };
        기록(key, row, persona, {
          status: 'escalated', category: d.category || null, urgent: d.urgent === true, reason: d.reason || null, ...(m?.inboxId ? { inboxId: m.inboxId } : {}), ...syncFields,
          cardState: 'card_pending', card: { text: 카드글({ persona, profile, row, decision: d, inboxId: m?.inboxId || null }), silent: d.urgent !== true },
        });
        보고('escalate', d.reason || d.category);
      };

      if (pre.action === 'ignore' || pre.action === 'delete_spam') { 기록(key, row, persona, { status: 'ignored', reason: pre.reason }); 보고('ignore', pre.reason); return; }
      if (pre.action === 'hold_truncated') { await 보류({ reason: pre.reason || 'content_truncated' }); return; }
      if (pre.action === 'skip') {
        if (pre.reason === 'dm_owned') 기록(key, row, persona, { status: 'dm_owned', reason: 'dm_owned' });
        보고('skip', pre.reason); return;
      }
      if (pre.action === 'escalate') { await 에스컬레이션({ category: pre.category, urgent: pre.urgent, reason: pre.reason }); return; }
      const 이름시도 = () => 이름틱톡답글({ persona, row, recentReplies: 최근답글(chKey), dmKeywords: 키워드들(row, persona), config: cfg, keyHash });

      if (pre.action === 'hold_stale') {
        // 72시간이 지났거나 시각을 못 읽은 댓글 — 자동 게시는 절대 하지 않고 초안만 남긴다(텔레그램 0)
        if (묵은초안수 >= cfg.maxStaleDraftsPerRun) { 보고('defer', 'stale_budget'); return; }
        const 이유 = createdAt === null ? 'time_unknown' : 'older_than_window';
        const 이름초안 = 이름시도();
        if (이름초안) { 묵은초안수 += 1; await 보류({ reason: 이유, source: 이름초안.source, model: 이름초안.model || 'deterministic:mongolian_name_auto' }, 이름초안.replyText, 이름초안); return; }
        if (키소진 || 생성수 >= cfg.maxGenerationsPerRun) { 보고('defer', 키소진 ? 'keys_exhausted' : 'generation_budget'); return; }
        묵은초안수 += 1;
        const g = await 생성하기(persona, row);
        if (g.action === 'error' && g.keysExhausted) { 키소진 = true; 보고('defer', 'keys_exhausted'); return; }
        if (g.action === 'error') { 기록(key, row, persona, { status: 'failed', reason: g.reason, failures: (entry?.failures || 0) + 1 }); 보고('error', g.reason); return; }
        if (g.action === 'escalate') { await 에스컬레이션(g); return; }
        const draft = g.replyText || g.suggestedReply || '';
        await 보류({ reason: 이유 }, 틱톡.fitsTikTokLimit(draft) ? draft : '', g);
        return;
      }

      // candidate
      let 작성자한도 = false;
      if (opts.mode === 'run') {
        if (ctx.보내기멈춤) { 보고('defer', ctx.보내기멈춤); return; }
        if (ctx.보낸이번 >= 한도.perRunPerChannel) { 보고('defer', 'per_run_limit'); return; }
        if ((ch.sentAt || []).length + 전송중수(chKey) >= 한도.perChannelPerHour) { 보고('defer', 'per_hour_limit'); return; }
        작성자한도 = Boolean(authorKey) && ((state.authors[authorKey] || []).length + 전송중수(chKey, authorKey)) >= 한도.perAuthorPer24h;
      }
      const 이름결정 = 이름시도();
      let g = 이름결정;
      if (!g) {
        if (키소진 || 생성수 >= cfg.maxGenerationsPerRun) { 보고('defer', 키소진 ? 'keys_exhausted' : 'generation_budget'); return; }
        g = await 생성하기(persona, row);
      }
      if (g.action === 'error' && g.keysExhausted) { 키소진 = true; 보고('defer', 'keys_exhausted'); return; }
      if (g.action === 'error') { 기록(key, row, persona, { status: 'failed', reason: g.reason, failures: (entry?.failures || 0) + 1 }); 보고('error', g.reason); return; }
      if (g.action === 'skip') { 기록(key, row, persona, { status: 'ignored', reason: g.reason }); 보고('ignore', g.reason); return; }
      if (g.action === 'escalate') { await 에스컬레이션(g); return; }
      const 이름표 = 이름결정 ? { source: g.source, model: g.model || 'deterministic:mongolian_name_auto' } : {};
      if (g.action === 'hold') { await 보류({ reason: g.reason, issues: g.issues || null }, g.replyText || g.suggestedReply || '', g); return; }
      // reply — 150자를 넘으면 자르지 않는다(문장이 깨진 채 올라가는 사고 차단)
      if (!틱톡.fitsTikTokLimit(g.replyText)) { await 보류({ reason: 'tiktok_too_long', ...이름표 }, g.replyText, g); return; }
      if (opts.mode === 'draft' || 작성자한도 || !persona.autoEnabled || 페르소나.isLockedPersona(persona)) {
        const why = opts.mode === 'draft' ? 'shadow_draft' : 작성자한도 ? 'per_author_limit' : 'auto_disabled';
        await 보류({ reason: why, ...이름표 }, g.replyText, g);
        return;
      }
      // 생성하는 동안 창을 넘겼거나 상대 시각의 보수적 상한 나이가 창을 넘으면 보내지 않는다
      const at = Date.parse(row.createdAt || '');
      const 창밖이유 = () => {
        const maxAgeMs = 틱톡.parseMaxAgeMs(c.timeRaw, nowFn());
        if (!Number.isFinite(at) || maxAgeMs === null || nowFn() - at >= opts.hours * 시간 || maxAgeMs > opts.hours * 시간) return maxAgeMs === null ? 'time_unknown' : 'older_than_window';
        return null;
      };
      const 창밖 = 창밖이유();
      if (창밖) {
        await 보류({ reason: 창밖, ...이름표 }, g.replyText, g);
        return;
      }
      let replyScript;
      try {
        replyScript = 틱톡.buildReplyScript({ profileId: profile.profileId, handle: profile.handle, author: row.author, text: row.text, videoCaptionPrefix: caption.slice(0, 60), replyText: g.replyText, maxAgeHours: opts.hours, createdAtMs: at });
      } catch (e) { await 보류({ reason: `script_${e.code || 'error'}`, ...이름표 }, g.replyText, g); return; }
      // write-ahead: 브라우저를 열기 직전에 sending을 디스크에 남긴다 — 도중에 죽어도 다음 회차가 다시 보내지 않는다
      const 보내기 = () => {
        기록(key, row, persona, { status: 'sending', replyText: g.replyText, textHash: th, attemptAt: new Date(nowFn()).toISOString(), ...이름표 });
        return runEgo(replyScript, { kind: 'reply', profileId: profile.profileId, handle: profile.handle, author: row.author, text: row.text, replyText: g.replyText, timeoutMs: 틱톡.DEFAULT_TIMEOUT_MS });
      };
      let r;
      if (슬롯감싸기) {
        // 운영: ego 자리(최대 15분)를 먼저 잡고, 기다린 뒤 창을 다시 본 다음에야 sending을 쓴다(GA5) — 기다리다 죽어도 sending 고아가 남지 않고,
        // 창을 넘겼으면 보내지 않고 보류한다. 안쪽 runEgo의 ego실행감싸기는 같은 흐름의 재진입이라 다시 줄을 서지 않는다.
        const 결과 = await 슬롯감싸기(async () => {
          const 늦음 = 창밖이유();
          if (늦음) return { 창밖: 늦음 };
          return { r: await 보내기() };
        });
        if (결과?.창밖) { await 보류({ reason: 결과.창밖, ...이름표 }, g.replyText, g); return; }
        r = 결과?.r;
      } else {
        r = await 보내기();
      }
      const curNow = nowFn();
      const iso = new Date(curNow).toISOString();
      const code = String(r?.errorCode || '');
      const 산입 = () => {
        ch.sentAt = [...(ch.sentAt || []), iso];
        if (authorKey) state.authors[authorKey] = [...(state.authors[authorKey] || []), iso];
        ctx.보낸이번 += 1;
      };
      const 정책 = /POLICY|BLOCK|SPAM|RATE_LIMIT|TOO_FAST/i.test(code);
      const 쉬기 = async () => {
        const pauseNow = nowFn();
        const pauseIso = new Date(pauseNow).toISOString();
        ch.pausedUntil = new Date(pauseNow + (cfg.pauseHoursOnPolicyBlock || 24) * 시간).toISOString();
        ctx.보내기멈춤 = 'channel_paused';
        report.notes.push(`@${profile.handle} 24시간 정지(${code})`);
        if (!ch.pauseNotified || Date.parse(ch.pauseNotified) < pauseNow - 24 * 시간) {
          try {
            const nr = await notify(`[틱톡 댓글 자동 답글] @${profile.handle} 채널을 24시간 쉬어요(정책 차단이나 속도 제한 징후). 틱톡 스튜디오에서 계정 상태를 봐 주세요.`, { silent: true });
            if (nr?.ok) ch.pauseNotified = pauseIso;
          } catch { /* 다음 회차 */ }
        }
      };
      if (r?.ok === true && r.verified === true) {
        산입();
        let resolvePending = false;
        if (entry?.inboxId) {
          if (sync && typeof sync.client?.updateInbox === 'function') {
            try {
              const rr = await 워크.markResolved(sync.client, entry.inboxId, { autoTriage: 분류('auto_replied', persona, { reasonKo: '틱톡 자동 답글 게시 완료' }) });
              if (!rr?.saved && rr?.reason !== 'already_resolved' && rr?.reason !== 'row_missing') resolvePending = true;
            } catch { resolvePending = true; }
          } else if (opts.sync) {
            resolvePending = true;
          }
        }
        const savedSent = 기록(key, row, persona, { status: 'sent', replyText: g.replyText, textHash: th, sentAt: iso, errorCode: null, countedInRateLimit: true, syncPending: false, resolvePending, ...이름표 });
        if (savedSent && 'syncPayload' in savedSent) { delete savedSent.syncPayload; 저장(); }
        if (이름결정) 세기('name_auto_replied');
        보고('sent', 이름결정 ? g.source : 'ok');
        return;
      }
      if (r?.ok === true || r?.uncertain !== false) {
        // 올라갔을 수도 있다 — 한도에 넣고 절대 다시 보내지 않으며, 운영자가 놓치지 않도록 확인 카드를 남긴다
        산입();
        const errCode = code || (r?.ok ? 'NOT_VERIFIED' : 'UNKNOWN');
        const unkDecision = { category: 'unknown_reply', reasonKo: `틱톡 답글 게시 결과 미확인(${errCode}) — 중복 발송 방지를 위해 자동 재전송을 멈췄어요`, suggestedReply: g.replyText };
        const m = await 미러(profile, row, { replyDraft: g.replyText, triage: 분류('needs_human', persona, unkDecision), keyHash, itemKey: key });
        const syncFields = m?.failed ? { syncPending: true, syncPayload: { author: row.author, text: 검증.maskPii(row.text), draft: 검증.maskPii(g.replyText), keyHash, triage: 분류('needs_human', persona, unkDecision) } } : { syncPending: false };
        const cardFields = 정책 ? {} : {
          cardState: 'card_pending',
          card: { text: 카드글({ persona, profile, row, decision: unkDecision, inboxId: m?.inboxId || null }), silent: true },
        };
        기록(key, row, persona, { status: 'unknown', category: 'unknown_reply', replyText: g.replyText, textHash: th, unknownAt: iso, errorCode: errCode, countedInRateLimit: true, ...(m?.inboxId ? { inboxId: m.inboxId } : {}), ...syncFields, ...cardFields, ...이름표 });
        보고('unknown', code || 'not_verified');
        if (정책) await 쉬기();
        저장();
        return;
      }
      // 발송 직전 화면에서 72시간 창을 넘겼거나 시각을 못 읽으면 실패가 아니라 보류로 전환한다
      if (code === 'OLDER_THAN_WINDOW' || code === 'TIME_UNKNOWN') {
        await 보류({ reason: code === 'TIME_UNKNOWN' ? 'time_unknown' : 'older_than_window', ...이름표 }, g.replyText, g);
        return;
      }
      // 확실히 안 올라간 실패
      ctx.실패이번 += 1;
      기록(key, row, persona, { status: 'failed', errorCode: code || 'FAILED', replyText: g.replyText, failures: (entry?.failures || 0) + 1, ...이름표 });
      보고('failed', code || 'failed');
      if (정책) await 쉬기();
      else if (code === 'ACCOUNT_MISMATCH' || code === 'NOT_LOGGED_IN') {
        ctx.보내기멈춤 = 'account_check_failed';
        acct.status = 'skipped_auth';
        acct.errorCode = code;
        세기('skipped_auth');
      } else if (ctx.실패이번 >= 실패재시도상한) ctx.보내기멈춤 = 'too_many_failures';
      저장();
    };

    const 대기계정목록 = []; // 1패스에서 위험 댓글을 끝낸 계정의 남은 일반 댓글과 계정 컨텍스트

    for (const profile of targets) {
      const chKey = `tiktok:${profile.handle}`;
      const acct = { handle: profile.handle, profileId: profile.profileId, status: 'ok', collected: 0 };
      report.accounts.push(acct);
      const 매핑 = doc.personas.find((p) => p.id === profile.personaId) || null;
      // 잠금 페르소나(hold_only)가 이 핸들에 걸리면 그쪽이 이긴다 — 자동 답글이 새는 쪽보다 보류가 안전하다
      const 매칭 = 페르소나.resolvePersona({ id: chKey, name: '', platform: 'tiktok', handle: `@${profile.handle}` }, doc);
      const persona = 매칭 && 페르소나.isLockedPersona(매칭) ? 매칭 : 매핑;
      if (!persona) { acct.status = 'no_persona'; 세기('no_persona'); continue; }
      const ch = state.channels[chKey] || (state.channels[chKey] = { sentAt: [] });
      // GB2 · CB1: 같은 작성자 · 같은 본문의 발송 중(sending) · 결과 미확인(unknown) 건이 있으면 다른 영상의 같은 댓글에도 다시 보내지 않는다
      const 미확인보호찾기 = (authorKey, th) => Object.values(state.items).find((it) => it && it.channelId === chKey && it.authorKey === authorKey && it.textHash === th && (it.status === 'sending' || it.status === 'unknown'));
      if (!dry && opts.mode === 'run' && ch.pausedUntil && Date.parse(ch.pausedUntil) > nowFn()) {
        // 이전 회차에서 정지 알림 전송이 실패했다면 여기서 재시도한다(브라우저 자동 접속은 계정 보호를 위해 계속 멈춘다)
        const curNow = nowFn();
        if (!ch.pauseNotified || Date.parse(ch.pauseNotified) < curNow - 24 * 시간) {
          try {
            const nr = await notify(`[틱톡 댓글 자동 답글] @${profile.handle} 채널을 24시간 쉬어요(정책 차단이나 속도 제한 징후). 틱톡 스튜디오에서 계정 상태를 봐 주세요.`, { silent: true });
            if (nr?.ok) { ch.pauseNotified = new Date(curNow).toISOString(); 저장(); }
          } catch { /* 다음 회차 */ }
        }
        acct.status = 'paused'; 세기('channel_paused'); continue;
      }

      // 이미 답글이 달린 sent는 미답변 화면에서 사라지므로 제외하고, 최근 본 순으로 정렬해 최근 미답변 보류·에스컬레이션이 우선 건너뛰어지게 한다
      const skipHashes = Object.values(state.items)
        .filter((it) => it && it.channelId === chKey && it.status !== 'sent' && it.syncPending !== true && 종결여부(it))
        .sort((a, b) => Math.max(Date.parse(b.lastSeenAt || 0), Date.parse(b.decidedAt || 0)) - Math.max(Date.parse(a.lastSeenAt || 0), Date.parse(a.decidedAt || 0)))
        .map((it) => String(it.key || '').slice(String(it.key || '').lastIndexOf(':') + 1))
        .filter((h) => /^[0-9a-f]{16}$/.test(h));
      let script;
      // GB3: FIFO 정렬 전 미답변 목록 앞쪽 최신 댓글에 72시간 만료 임박 댓글이 가리지 않도록 수집 창을 넓힌다(최대 100건, 실제 처리는 opts.max · perRunPerChannel 준수).
      const 수집상한 = Math.max(opts.max, Math.min(100, opts.max * 4));
      try { script = 틱톡.buildCollectScript({ profileId: profile.profileId, handle: profile.handle, maxComments: 수집상한, onlyUnreplied: true, skipHashes }); } catch (e) { acct.status = 'bad_profile'; 세기('collect_failed'); continue; }
      const got = await runEgo(script, { kind: 'collect', profileId: profile.profileId, handle: profile.handle, timeoutMs: 틱톡.DEFAULT_TIMEOUT_MS });
      if (!got || got.ok !== true) {
        const code = String(got?.errorCode || 'COLLECT_FAILED');
        if (code === 'ACCOUNT_MISMATCH' || code === 'NOT_LOGGED_IN') { acct.status = 'skipped_auth'; acct.errorCode = code; 세기('skipped_auth'); } else { acct.status = 'collect_failed'; acct.errorCode = code; if (got?.detail || got?.message) acct.detail = String(got.detail || got.message).slice(0, 200); 세기('collect_failed'); }
        log(`@${profile.handle}: ${acct.status}(${code})`);
        continue;
      }
      if (Array.isArray(got.skippedHashes) && got.skippedHashes.length) {
        const seenIso = new Date(nowFn()).toISOString();
        let touched = false;
        for (const h of got.skippedHashes) {
          const it = state.items[`tiktok:${profile.handle}:${h}`];
          if (it && !dry) { it.lastSeenAt = seenIso; touched = true; }
        }
        if (touched) 저장();
        report.counts.already_processed = (report.counts.already_processed || 0) + got.skippedHashes.length;
      } else if (Number.isFinite(got.skippedCount) && got.skippedCount > 0) {
        report.counts.already_processed = (report.counts.already_processed || 0) + got.skippedCount;
      }
      // 「답글 없음」 필터가 걸린 게 확인되지 않으면 이미 답한 댓글이 섞일 수 있다 — 초안 · 실행은 건너뛰고 드라이런은 상태를 표시한 채 분류만 보여 준다
      if (got.filterApplied !== true) {
        acct.status = 'filter_unavailable';
        if (got.filterReason) acct.filterReason = got.filterReason;
        세기('filter_unavailable');
        report.notes.push(dry
          ? `@${profile.handle}: 답글 없음 필터를 확인하지 못해 미답변 여부 미확정(드라이런 분류만 표시)`
          : `@${profile.handle}: 답글 없음 필터를 확인하지 못해 건너뛰었다`);
        if (!dry) continue;
      }
      // 폭주 적체 해소(12-09) + GB4 + GB1 — 수집한 전 댓글에 순수 메모리 사전 분류(preFilterComment)를 먼저 적용해
      // 위험 댓글(escalate)을 일반 FIFO 댓글과 --최대 상한보다 항상 최우선 처리하고, 그다음 보수적 상한(parseMaxAgeMs <= 창)까지
      // 통과하는 창 안 댓글을 오래된 순(FIFO)으로, 창 밖 · 시각 미상은 뒤로 둔다(동점은 수집 순서 유지).
      const 정렬시각 = nowFn();
      const 창ms = (Number(opts.hours) > 0 ? Number(opts.hours) : 72) * 시간;
      const 원본목록 = Array.isArray(got.comments) ? got.comments : [];
      acct.collected = 원본목록.length;
      const 후보목록 = [];
      const 봤음 = new Set();
      for (let i = 0; i < 원본목록.length; i += 1) {
        const c = 원본목록[i];
        if (!c || typeof c.author !== 'string' || typeof c.text !== 'string' || !c.author.trim() || !c.text.trim()) { 세기('malformed'); continue; }
        const caption = typeof c.caption === 'string' ? c.caption : '';
        const key = 틱톡.commentKey(profile.handle, c.author, c.text, caption);
        if (봤음.has(key)) continue;
        봤음.add(key);
        const keyHash = key.slice(key.lastIndexOf(':') + 1);
        const createdAt = 틱톡.parseRelativeTime(c.timeRaw, 정렬시각);
        const row = {
          id: key, channelId: chKey, platform: 'tiktok', externalId: key, parentExternalId: null,
          author: c.author.trim().replace(/^@+/, ''), text: c.text.trim(), createdAt, remoteCreatedAt: createdAt,
          post: { url: 틱톡.STUDIO_COMMENT_URL, title: '', text: caption },
        };
        const entry = state.items[key];
        const 보고선행 = (action, reason) => { report.items.push({ key, handle: profile.handle, personaId: persona.id, action, reason }); 세기(action); };
        if (종결여부(entry)) {
          if (!dry && entry) entry.lastSeenAt = new Date(nowFn()).toISOString();
          보고선행('already_processed', entry.status);
          continue;
        }
        const authorKey = authorKeyOf(chKey, row.author);
        const th = 틱톡.textHash(row.text);
        const 미확인보호 = 미확인보호찾기(authorKey, th);
        if (미확인보호) {
          보고선행('already_processed', `${미확인보호.status}_guard`);
          continue;
        }
        const pre = 검증.preFilterComment(row, { channelHandles: [`@${profile.handle}`], officialHandles: doc.officialHandles || [], dmIndex, ledgerEntry: entry, now: 정렬시각, maxAgeHours: opts.hours });
        const t = createdAt ? Date.parse(createdAt) : NaN;
        const maxAgeMs = 틱톡.parseMaxAgeMs(c.timeRaw, 정렬시각);
        const 창안 = Number.isFinite(t) && maxAgeMs !== null && 정렬시각 - t < 창ms && maxAgeMs <= 창ms;
        후보목록.push({ c, i, t, 창안, key, keyHash, row, entry, authorKey, th, pre, createdAt, caption });
      }
      후보목록.sort((a, b) => {
        const ae = a.pre.action === 'escalate', be = b.pre.action === 'escalate';
        if (ae !== be) return ae ? -1 : 1;
        if (a.창안 !== b.창안) return a.창안 ? -1 : 1;
        if (a.창안 && a.t !== b.t) return a.t - b.t;
        return a.i - b.i;
      });

      const ctx = { profile, persona, chKey, ch, acct, 미확인보호찾기, 보낸이번: 0, 실패이번: 0, 보내기멈춤: null, 새처리수: 0 };
      if (dry) {
        for (const item of 후보목록) if ((await 항목처리(ctx, item)) === 'break') break;
        continue;
      }
      // GA10: 1패스는 정렬된 앞부분의 위험 댓글만 기록하고, 일반 댓글은 전역 알림 플러시 뒤 2패스로 넘긴다
      let 위험끝 = 0;
      while (위험끝 < 후보목록.length && 후보목록[위험끝].pre.action === 'escalate') { await 항목처리(ctx, 후보목록[위험끝]); 위험끝 += 1; }
      대기계정목록.push({ ctx, 남은후보: 후보목록.slice(위험끝) });
    }

    if (!dry) {
      // GA10 · GA4: 모든 계정의 위험 카드를 어떤 계정의 일반 답글 브라우저 호출보다 먼저 한 번에 보낸다
      await 대기카드보내기({ retryUrgentOnFail: true });
      // 2패스 — 남은 일반 댓글
      for (const { ctx, 남은후보 } of 대기계정목록) {
        for (const item of 남은후보) if ((await 항목처리(ctx, item)) === 'break') break;
      }
    }

    const 전체실패 = report.accounts.length > 0 && report.accounts.every((a) => !['ok', 'paused'].includes(a.status));
    const 결과상태 = report.accounts.every((a) => a.status === 'ok') ? 'ok' : 전체실패 ? 'failed' : 'partial';
    if (dry) return { code: 0, report: { ...report, status: 결과상태 } };

    await 대기카드보내기({ retryUrgentOnFail: false });
    const alertDay = 서울날(nowFn());
    if (키소진 && state.alerts.keyExhaustedDay !== alertDay) {
      try {
        const nr = await notify('[틱톡 댓글 자동 답글] Claude 무료 크레딧 키가 모두 소진돼 답글 생성을 멈췄어요. 키가 풀리면 다음 회차부터 이어서 해요.', { silent: true });
        if (nr?.ok) state.alerts.keyExhaustedDay = alertDay;
      } catch { /* 다음 회차 */ }
      저장();
    }
    저장();
    return { code: 전체실패 ? 1 : 0, report: { ...report, status: 결과상태 } };
  } finally {
    잠금?.풀기?.();
  }
}

async function main(argv = process.argv.slice(2)) {
  let opts;
  try { opts = parseArgs(argv); } catch (e) { console.error(e.message); return 2; }
  try {
    const { code, report } = await run(opts);
    if (opts.json) console.log(JSON.stringify(report, null, 2));
    else {
      console.log(`틱톡 댓글 소통(${opts.mode}): ${report.status}${report.reason ? ` — ${report.reason}` : ''} ${JSON.stringify(report.counts || {})}`);
      for (const a of report.accounts || []) if (a.status !== 'ok') console.log(`  @${a.handle}: ${a.status}${a.errorCode ? `(${a.errorCode})` : ''}`);
    }
    return code;
  } catch (e) {
    console.error(`틱톡 댓글 소통 실패: ${String(e?.code || '')} ${String(e?.message || e).slice(0, 300)}`);
    return 1;
  }
}

if (require.main === module) main().then((code) => { process.exitCode = code; });

module.exports = { 틱톡이름게시물인가, 목록약속_RE, parseArgs, run, main, 원장읽기, 원장쓰기, 몽골이름틱톡답글, 이름틱톡답글, STATE_SCHEMA, 기본상태폴더, 카드글 };
