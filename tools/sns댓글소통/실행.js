#!/usr/bin/env node
'use strict';
/**
 * 전 채널 SNS 댓글 자동 소통(2026-12-07, 설계 docs/설계_SNS댓글_자동소통_20261207.md).
 *
 *   node tools/sns댓글소통/실행.js --드라이런 [--json]      외부 쓰기 · LLM · 텔레그램 없이 대상 분류만
 *   node tools/sns댓글소통/실행.js --초안만                  생성 · 검증 · 워크스페이스 초안 저장(SNS 답글 POST 없음)
 *   node tools/sns댓글소통/실행.js --실행                    실제 자동 답글 + 에스컬레이션(앞서 unknown 재확인)
 *   node tools/sns댓글소통/실행.js --재확인                  원장의 unknown 전송 건을 10분 뒤 recheck로만 대사
 *   node tools/sns댓글소통/실행.js --계정켜기                토큰 · 권한이 확인된 꺼진 Meta 채널 수집을 한 번 켠다(수동)
 *   공통: [--시간 <N>](기본 72, UTC — --실행은 72 이하만, --드라이런 · --초안만은 720까지) [--채널 <id>](모든 모드에 적용) [--json]
 *
 * 정기 실행은 synk-auto-1 서버 한 곳(synk-auto-sns-comment.timer)만 한다. PC에서는 --드라이런 · --초안만 점검만.
 * 킬 스위치: SYNK_SNS_COMMENT_AUTO=off면 바로 0으로 끝난다.
 * 상태: SYNK_SNS_COMMENT_STATE(서버 /srv/synk-auto/state/sns-comment-auto) 또는 %LOCALAPPDATA%/synk/sns-comment-auto
 *   state.json(원자 쓰기 멱등 원장) · sns-comment-auto.lock.sqlite(OS 배타 잠금).
 * 시험 자리(NODE_TEST_CONTEXT)에서는 stateDir · fetchImpl(또는 client) · notifyImpl을 주입하지 않으면 코드 2로 거절한다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { sha256Hex } = require('../lib/cortex-common.cjs');
const 고유학습포집 = require('../lib/고유학습포집.js');

const 페르소나 = require('./lib/페르소나.js');
const 검증 = require('./lib/검증.js');
const 생성 = require('./lib/생성.js');
const 워크 = require('./lib/워크스페이스.js');
const { 한국이름인가 } = require('../lib/몽골이름한글.js');
const { 한국이름캡션인가, 몽골이름문구, 몽골이름지문목록, 과거몽골이름지문목록, 지문일치, 이름게시물거절인가, 몽골이름답글만들기 } = require('./lib/몽골이름답글.js');
const 다국어이름 = require('../lib/다국어이름한글.js');
const 이름답글 = require('./lib/이름답글.js');
const { 단독날짜댓글파싱, 날짜게시물거절메타인가, 몽골날짜답글만들기, 생일한국이름답글만들기 } = require('./lib/몽골날짜답글.js');

const STATE_SCHEMA = 'synk-sns-comment-state/v1';
const NAME_EXPORT_SCHEMA = 'synk-handwriting-export/v1';
const 이름내보내기상한 = 5000; // 손글씨이름수집.js 반영이력상한(5000)과 맞춘다
const 이름보관일 = 90;
const 시간 = 3_600_000;
/** 댓글 본문 지문(GC7) — deferred_safe 판정을 같은 본문에만 다시 쓴다 */
const 본문해시 = (text) => crypto.createHash('sha256').update(String(text ?? '')).digest('hex').slice(0, 16);
const 종결 = new Set(['sending', 'sent', 'unknown', 'unknown_unresolved', 'escalated', 'hold', 'ignored', 'dm_owned', 'spam_deleted', 'deleting_unknown_unresolved']);
const 포집상태 = new Set(['sent', 'hold', 'escalated', 'spam_deleted', 'ignored']);
const 실패재시도상한 = 3;
// unknown 재확인 상한: 6번 또는 24시간 넘게 결과를 모르면 종결(unknown_unresolved)하고 사람에게 한 번 알린다(CC2)
const 재확인상한 = 6;
const 재확인기한 = 24 * 3_600_000;
// 초안 저장 실패 중 다시 해도 소용없는(사람이 이미 처리 · 쓸 것이 없음) 사유 — 나머지는 일시 실패로 보고 다음 회차에 다시 한다(GC8)
// already_needs_human(GE6) — 사람 확인으로 이미 올라간 행에 낮은 자동 분류를 덮어쓰지 않았다. 다시 해도 소용없으니 종결한다.
const 초안저장_종결사유 = new Set(['human_draft_exists', 'already_handled', 'triage_only', 'empty_draft', 'nothing_to_save', 'already_needs_human']);
// GE7 — 응답이 끊긴(unknown) 삭제는 서버 정착 대기(SETTLE 10분)가 지날 때까지 다시 묻지 않는다
const 삭제정착대기 = 10 * 60_000;
// GE3 · GE5 · GA8 — 주소를 뺀 본문이 자연어 문장인지(공백 어절 3개 이상, 또는 일본어 · 중국어 · 태국어 등 띄어쓰기 없는 문자 2자 이상)
const 비공백문자_RE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/gu;
const 자연어문장인가 = (text) => {
  let rest = String(text ?? '');
  for (const u of 검증.findUrls(rest)) rest = rest.split(u).join(' ');
  if (rest.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length >= 3) return true;
  return (rest.match(비공백문자_RE) || []).length >= 2;
};
const 초안일시실패 = (saved) => saved?.saved !== true && !초안저장_종결사유.has(saved?.reason);
const 카테고리글 = {
  refund_billing: '환불, 결제', business_inquiry: '가격, 견적, 협업 문의', legal_copyright: '저작권, 신고, 법적 문제', dispute_anger: '강한 불만',
  abuse_hate: '욕설, 혐오', personal_sensitive: '개인정보, 비자, 의료, 법률', politics_religion: '정치, 종교', self_harm: '자해 위험', minor_safety: '미성년 안전',
  content_error: '내용 오류 지적', content_request: '콘텐츠 제작 요청', needs_video_visual: '영상을 직접 봐야 함', uncertain: '판단이 애매함',
};

// ───────── 인자 ─────────

function parseArgs(argv) {
  const has = (f) => argv.includes(f);
  const val = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : undefined; };
  const modes = [['--드라이런', 'dry'], ['--초안만', 'draft'], ['--실행', 'run'], ['--재확인', 'recheck'], ['--계정켜기', 'enable']].filter(([f]) => has(f)).map(([, m]) => m);
  if (modes.length > 1) throw Object.assign(new Error('--드라이런 · --초안만 · --실행 · --재확인 · --계정켜기 중 하나만 준다'), { code: 'USAGE' });
  const 틀림 = (m) => { throw Object.assign(new Error(m), { code: 'USAGE' }); };
  const mode = modes[0] || 'dry';
  const hours = val('--시간') === undefined ? 72 : Number(val('--시간'));
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24 * 30) 틀림('--시간은 0보다 크고 720 이하인 수');
  // 실제 게시는 UTC 72시간 안 댓글만(GA2) — 더 긴 창은 --드라이런 · --초안만 점검 전용
  if (mode === 'run' && hours > 72) 틀림('--실행의 --시간은 72 이하(더 긴 창은 --드라이런 · --초안만 전용)');
  let channel = null;
  if (has('--채널')) {
    channel = val('--채널');
    if (!channel || String(channel).startsWith('--')) 틀림('--채널 뒤에 채널 id를 준다');
  }
  return { mode, hours, channel, json: has('--json') };
}

// ───────── 원장 ─────────

function 기본상태폴더(env = process.env) {
  if (env.SYNK_SNS_COMMENT_STATE) return path.resolve(env.SYNK_SNS_COMMENT_STATE);
  return path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'sns-comment-auto');
}

/** 채널 원장 칸의 빈 꼴 — sentAt(답글) · deletedAt(스팸 삭제) · rateLimitHits */
const 빈채널 = () => ({ sentAt: [], deletedAt: [], rateLimitHits: [] });

function 빈원장() { return { schema: STATE_SCHEMA, items: {}, channels: {}, authors: {}, escalations: { day: null, count: 0 }, alerts: {}, nameQueue: {}, nameExport: { sha: null, updatedAt: null } }; }

function 원장읽기(stateDir) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(stateDir, 'state.json'), 'utf8').replace(/^﻿/, ''));
    if (v?.schema !== STATE_SCHEMA) throw new Error('schema');
    // r3 GA8: 큐가 객체가 아니면(42 · 배열) 빈 큐로 조용히 바꾸지 않는다 — 원래 값을 nameQueueCorrupt에 남겨
    // 내보내기가 사람이 고칠 때까지 NAME_QUEUE_CORRUPT로 멈추게 한다(빈 목록으로 requests.json을 덮지 않는다)
    // GA13: 이미 내보낸 적이 있는 원장(nameExport.sha)에서 큐가 null이거나 없어졌으면 그것도 손상이다 — 새 원장만 빈 큐로 시작한다
    const 큐손상 = v.nameQueue == null
      ? typeof v.nameExport?.sha === 'string' && v.nameExport.sha.trim() !== ''
      : typeof v.nameQueue !== 'object' || Array.isArray(v.nameQueue);
    return {
      ...빈원장(),
      ...v,
      ...(큐손상 ? { nameQueueCorrupt: { raw: v.nameQueue ?? null } } : {}),
      nameQueue: !큐손상 && v.nameQueue ? v.nameQueue : {},
      nameExport: v.nameExport && typeof v.nameExport === 'object' && !Array.isArray(v.nameExport) ? v.nameExport : { sha: null, updatedAt: null },
    };
  } catch (e) {
    if (e.code === 'ENOENT') return 빈원장();
    throw Object.assign(new Error(`원장을 읽지 못함 — 손으로 확인 전에는 돌지 않는다(${e.message})`), { code: 'STATE_UNREADABLE' });
  }
}

function 원장쓰기(stateDir, state) {
  // 원장에는 댓글 원문 · 답글이 들어 있다 — synk-auto 사용자만 읽고 쓰게 폴더 0700 · 파일 0600(GC1)
  fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  const file = path.join(stateDir, 'state.json');
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

/**
 * 기본 한도와 플랫폼에 따로 적은 한도 가운데 낮은 쪽.
 * 따로 적은 값이 없거나 비었거나(null, 빈 글) 숫자가 아니면 기본 한도를 쓴다. Number(null)과 Number('')이 0이라 그냥 바꾸면 답글이 모두 멈춘다.
 */
function 낮은한도(기본, 따로) {
  const 값 = typeof 따로 === 'string' && 따로.trim() ? Number(따로) : 따로;
  return Number.isFinite(값) ? Math.min(기본, 값) : 기본;
}

/**
 * 72시간이 지났어도 답하기로 유호님이 정하신 묵은 이름 댓글의 허락(config.lateNameReplies, 12-25).
 * 적힌 게시물에 before 전에 달렸고 답글이 실패했거나 결과를 모르는 채 끝난 원댓글에만, startAt부터 이름 답글을 한 번 더 단다.
 * approvedAt 뒤로 채널이 24시간 쉬었으면 모두 멈추고, 묵은 답글이 다섯 번 잇따라 실패한 게시물은 그 게시물만 멈춘다. 적은 꼴이 틀리면 허락하지 않는다.
 * → null | { 허락, 전, perRun, posts(아직 답할 게시물), 멈춤: [{ 표, 까닭, 글 }] }
 */
const 늦은답글상태 = new Set(['failed', 'unknown_unresolved']);
const 늦은답글연속실패 = 5;
const 늦은답글마감 = 10 * 60_000;
function 늦은이름답글허락(config, channel, state, now) {
  const 값 = config?.lateNameReplies?.[channel?.platform];
  if (!값 || !Array.isArray(값.posts) || !(값.perRun > 0)) return null;
  const [허락, 시작, 전] = [값.approvedAt, 값.startAt, 값.before].map((x) => Date.parse(x));
  if (![허락, 시작, 전].every(Number.isFinite) || now < 시작) return null;
  const 표 = (x) => `${channel.id} ${x} ${값.approvedAt}`;
  const 쉼 = state.channelPauses?.[channel.id];
  if (Date.parse(쉼?.at) >= 허락) return { 허락, 전, perRun: 값.perRun, posts: new Set(), 멈춤: [{ 표: 표('channel'), 까닭: `채널이 쉰 적이 있어요(${쉼.reason})`, 글: null }] };
  const 글들 = new Map(값.posts.map((x) => [워크.postUrlKey(x), x]).filter(([k]) => k));
  const 해본것 = Object.values(state.items)
    .filter((it) => it.channelId === channel.id && Date.parse(it.lateNameReplyAt) >= 허락)
    .sort((a, b) => String(b.decidedAt).localeCompare(String(a.decidedAt)));
  // 편마다 따로 센다. 막힌 편의 댓글이 먼저 나와도 다른 편 손님에게는 이어서 답한다(12-25 검수)
  const 막힘 = (글) => {
    const 최근 = 해본것.filter((it) => it.lateNamePost === 글).slice(0, 늦은답글연속실패);
    return 최근.length === 늦은답글연속실패 && 최근.every((it) => it.status === 'failed');
  };
  const 멈춘글 = [...글들.keys()].filter(막힘);
  return { 허락, 전, perRun: 값.perRun, posts: new Set([...글들.keys()].filter((x) => !멈춘글.includes(x))),
    멈춤: 멈춘글.map((x) => ({ 표: 표(x), 까닭: `이 게시물에서 답글이 ${늦은답글연속실패}번 잇따라 실패했어요`, 글: x, 주소: 글들.get(x) })) };
}
/** 재확인에서 올라가지 않은 것이 확인된 답글. 묵은 이름 답글은 끝난 댓글로 둔 채 세 번째까지만 다시 연다(12-25 검수) */
function 재확인실패(it, errorCode) {
  Object.assign(it, { status: 'failed', errorCode: errorCode || 'REPLY_NOT_POSTED', failures: (it.failures || 0) + 1 });
  if (!it.lateNameReplyAt) return;
  const 번 = (it.lateNameTries || 0) + 1;
  it.failures = Math.max(it.failures, 실패재시도상한);
  if (번 < 실패재시도상한) { it.lateNameTries = 번; delete it.lateNameReplyAt; }
}
// 한 번 허락에 댓글마다 한 번만 답해 본다
const 늦은이름답글대상 = (row, entry, 허락) => Boolean(허락) && 늦은답글상태.has(entry.status) && !(Date.parse(entry.lateNameReplyAt) >= 허락.허락)
  && !row.parentExternalId && Date.parse(row.createdAt) < 허락.전 && 허락.posts.has(워크.postUrlKey(row.post?.url));

function 다듬기(state, now) {
  const 창 = (arr, ms) => (Array.isArray(arr) ? arr.filter((t) => now - Date.parse(t) < ms) : []);
  for (const [k, ch] of Object.entries(state.channels)) {
    ch.sentAt = 창(ch.sentAt, 시간);
    // 스팸 · 광고 삭제 시각(채널당 시간당 삭제 한도, 12-08)
    ch.deletedAt = 창(ch.deletedAt, 시간);
    ch.rateLimitHits = 창(ch.rateLimitHits, 24 * 시간);
    ch.unavailableHits = 창(ch.unavailableHits, 시간);
    if (ch.pausedUntil && Date.parse(ch.pausedUntil) <= now) delete ch.pausedUntil;
    if (!ch.sentAt.length && !ch.deletedAt.length && !ch.rateLimitHits.length && !ch.unavailableHits.length && !ch.pausedUntil) delete state.channels[k];
  }
  for (const [k, arr] of Object.entries(state.authors)) { const v = 창(arr, 24 * 시간); if (v.length) state.authors[k] = v; else delete state.authors[k]; }
  // 원장 항목은 45일 보관(unknown · sending · 카드 대기는 남긴다)
  for (const [k, it] of Object.entries(state.items)) {
    const at = Date.parse(it.decidedAt || '');
    if (Number.isFinite(at) && now - at > 45 * 24 * 시간 && !['unknown', 'sending', 'unknown_unresolved'].includes(it.status) && it.cardState !== 'card_pending') delete state.items[k];
  }
  // 익명 이름 후보 원장은 90일 보관(개인정보 없음)
  if (state.nameQueue && typeof state.nameQueue === 'object') {
    for (const [k, it] of Object.entries(state.nameQueue)) {
      const at = Date.parse(it?.recordedAt || '');
      if (Number.isFinite(at) && now - at > 이름보관일 * 24 * 시간) delete state.nameQueue[k];
    }
  }
}

const keyOf = (row) => `${row.platform}:${row.sourceAccountId || '-'}:${row.externalId}`;
const keyHashOf = (key) => crypto.createHash('sha256').update(String(key)).digest('hex').slice(0, 16);
/** 내보내기용 불투명 무작위 요청 ID(16-hex) — 원댓글 ID · 작성자와 역추적 · 대조가 불가능하다 */
function 이름요청키발급(state, existingId = null) {
  if (typeof existingId === 'string' && /^[0-9a-f]{16}$/.test(existingId)) return existingId;
  const q = state?.nameQueue || {};
  for (let i = 0; i < 8; i += 1) {
    const id = crypto.randomBytes(8).toString('hex');
    if (!q[id]) return id;
  }
  return crypto.randomBytes(8).toString('hex');
}

/**
 * 이름 한글 표기 게시물인가(12-08) — 다음 둘 중 하나일 때만 true(GB7):
 *   1. 게시물 제목 · 본문에 이름 표기 요청 안내(「нэрийг солонгос…」 · 「нэрээ коммент」 · 「이름을 한글로」 · 「손글씨 이름」)가 있다.
 *   2. 같은 게시물에 이 계정이 단 답글 중 「이름 변환 안내 문구」(Нэрсийн жагсаалтдаа · Гоё нэр байна · Хангылаар яг ингэж бичигддэг …)가 2건 이상이다.
 * 「сайн уу → 안녕하세요」 같은 일반 표현 답글의 「→」 · 「Хангылаар」만으로는 이름 게시물이 아니다.
 * 이름 게시물에서만 라틴 문자 단독 이름(「Hongorzul」)도 변환한다(몽골이름한글 이름게시물 옵션).
 */
// GC8 — 제목 · 본문 패턴(이름게시물문구인가)은 lib/몽골이름답글.js에 있고 모든 갈래에 이름 낱말(нэр · 이름)을 요구한다.
// 답글 패턴은 이름 변환 전용 안내 문구만 본다(「Хангылаар 안녕하세요 гэж бичнэ」 같은 일반 학습 답글은 아니다).
// GA3 · GA4 · GA11 · R7-GA3/GA4/GA7 — 시청자에게 이름을 남겨 달라는 요청·명령(어미 없는 үлдээ!/бич! 포함)·조건만 허용.
// 「миний · түүний · найзынхаа」 같은 1·3인칭 소유격 서술과 과거형(харлаа · бичлээ · өгсөн)은 구조적으로 제외한다.
// 몽골어 · 한국어 이름 모집 정규식은 lib/몽골이름답글.js가 정본이고 lib/이름답글.js(몽골이름게시물글_RE)를 거쳐 틱톡소통.js와 같이 쓴다(E6)
const 이름게시물글_RE = 이름답글.몽골이름게시물글_RE;
const 이름안내답글_RE = 이름답글.몽골이름안내답글_RE;
// GB5 · B1 · CB1 · GC2: 이름 낱말 없는 일반 한글 칭찬 표현이 일반 학습 게시물을 오판하지 않도록,
// 이름 전용 정규식 밖의 30종 템플릿 지문은 실제 이름 변환 표기(「… → 한글」)가 함께 있을 때만 인정한다.
const 이름안내답글인가 = (text) => {
  const s = String(text || '');
  if (이름안내답글_RE.test(s)) return true;
  if (!/\S+\s*→\s*[가-힣]/.test(s)) return false;
  const norm = 검증.normalize(s);
  const 일치 = (parts) => 지문일치(norm, parts);
  return 몽골이름지문목록.some(일치) || 과거몽골이름지문목록.some(일치);
};
const 게시물열쇠 = (row) => row?.post?.id || row?.post?.url || null;
// 같은 결과를 여러 번 쓰는 익명 댓글은 한 번만 센다. 작성자가 확인된 결과와도 중복하지 않는다.
function 한국이름결과여럿인가(행들) {
  const 댓글 = new Set(), 작성자 = new Set(), 기명결과 = new Set(), 익명결과 = new Set();
  for (const r of 행들) {
    if (r.parentExternalId || r.isOwnComment || r.isAccountReply) continue;
    const id = r.id || r.externalId;
    if (id && 댓글.has(id)) continue;
    if (id) 댓글.add(id);
    if (!한국이름인가(r.text)) continue;
    const 결과 = r.text.toLowerCase().replace(/[^\p{L}]/gu, '');
    const key = authorKeyOf(r);
    if (key) {
      작성자.add(key);
      기명결과.add(결과);
      if (작성자.size >= 2) return true;
    } else 익명결과.add(결과);
  }
  for (const 결과 of 기명결과) 익명결과.delete(결과);
  return 작성자.size + 익명결과.size >= 2;
}

function 한국이름게시물정보(row, rows = [], cache = null) {
  const pk = 게시물열쇠(row);
  // 같은 수신함 배열에서 이미 검사한 행만 캐시를 쓴다.
  const 이전 = pk && cache?.get(pk);
  if (이전 && 이전.rows === rows && 이전.검사한행.has(row)) return 이전;
  const 행들 = pk && Array.isArray(rows) ? rows.filter((r) => 게시물열쇠(r) === pk) : [];
  if (row && !행들.includes(row)) 행들.push(row);
  const 활성 = !행들.some((r) => r.post?.koreanNamePost === false) && (
    행들.some((r) => r.post?.koreanNamePost === true || 한국이름캡션인가(r)) ||
    Boolean(pk && 한국이름결과여럿인가(행들))
  );
  const 표들 = 활성 ? new Set(행들.map((r) => r.post?.birthdayKoreanNameTable).filter(Boolean)) : new Set();
  const info = { 활성, 표들, rows, 검사한행: new Set(행들) };
  if (pk && cache) cache.set(pk, info);
  return info;
}
function 한국이름게시물인가(row, rows = [], cache = null) {
  return 한국이름게시물정보(row, rows, cache).활성;
}

// 같은 게시물(pk)의 다른 행 가운데 캡션이 판정(금지 · 마감)에 걸리는 행이 있나. 캐시가 있으면 게시물마다 한 번만 훑는다(걸리면 캐시의 'forbidden' · 'rejected'가 막는다).
const 형제훑기 = (판정) => {
  const 확인함 = new WeakMap();
  return (pk, row, rows = [], cache = null) => {
    let 본 = null;
    if (cache) {
      본 = 확인함.get(cache);
      if (!본) { 본 = new Set(); 확인함.set(cache, 본); }
      if (본.has(pk)) return false;
    }
    const hit = (Array.isArray(rows) ? rows : []).some((r) => r !== row && 게시물열쇠(r) === pk && 판정(r));
    if (본 && !hit) 본.add(pk);
    return hit;
  };
};
const 형제금지인가 = 형제훑기((r) => 캡션금지인가(r));
const 형제거절인가 = 형제훑기((r) => 캡션거절인가(r));
function 이름게시물인가(row, rows = [], cache = null) {
  // GE14: 캡션이 「이름을 남기지 말라」는 명시 금지(모집 꼴은 맞지만 부정 · 금지 문맥)면 예전 이름 안내 답글이 몇 건이든 이름 게시물이 아니다
  // r3 GA16: 캐시는 3상태(true · 'forbidden' · false) — 금지 게시물은 캡션을 뺀 같은 게시물 행에서도 금지로 읽힌다
  // r6 GA3: 금지는 명시 메타(nameRequestPost)보다 먼저 보고 적는다
  // r3 GA4 · GA5: 캐시는 금지('forbidden' — 명시 메타보다 우선)와 단순 마감('rejected' — nameRequestPost: true가 우선)을 나눈다.
  // 금지는 같은 게시물의 형제 행에서도 먼저 찾아, 행을 어느 순서로 처리해도 같은 답이 나오게 한다.
  const pk = 게시물열쇠(row);
  if (캡션금지인가(row)) {
    if (cache && pk) cache.set(pk, 'forbidden');
    return false;
  }
  if (cache && pk && cache.get(pk) === 'forbidden') return false;
  if (pk && 형제금지인가(pk, row, rows, cache)) {
    if (cache) cache.set(pk, 'forbidden');
    return false;
  }
  // 명시적 메타(nameRequestPost)가 있으면 그다음으로 따른다(12-09). 미지정일 때만 레거시 캡션·답글 추측으로 물러난다.
  if (row?.post?.nameRequestPost === true) return true;
  // B1 · GB2 · CB1: 명시적 거절 · 마감 문구가 캡션에 있으면 과거 답글 2건 추론으로 넘어가지 않는다(명시 이름 게시물 표시만 예외 — GB9)
  if (캡션거절인가(row)) {
    if (cache && pk) cache.set(pk, 'rejected');
    return false;
  }
  if (cache && pk && cache.get(pk) === 'rejected') return false;
  // GA11 · A1: 캡션이 빈 행이 마감 캡션 행보다 먼저 와도 같은 답이 나오게 마감도 형제 행에서 먼저 찾는다
  if (pk && 형제거절인가(pk, row, rows, cache)) {
    if (cache) cache.set(pk, 'rejected');
    return false;
  }
  if (row?.post?.nameRequestPost === false) return false;
  const 게시글 = `${row?.post?.title || ''}\n${row?.post?.text || ''}`;
  // 몽골어 · 한국어 안내(기존 정규식 그대로) + 다섯 언어 안내(12-09 — vi · ja · uz · pt-BR · en)
  // GD3: 「do not comment your name」 같은 부정 · 금지 문맥의 매치는 모집글로 보지 않는다
  // r5 GA6: 위에서 금지를 먼저 봤다 — 한국어 모집 제목 + 일본어 금지 본문처럼 언어가 섞여도 금지가 이긴다
  if (이름답글.부정없이맞음(이름게시물글_RE, 게시글) || 이름답글.다국어이름게시물인가(게시글)) return true;
  if (!pk) return false;
  if (cache && cache.has(pk)) return cache.get(pk) === true;
  let n = 0;
  for (const r of rows) {
    if (게시물열쇠(r) !== pk || !(r.isOwnComment === true || r.isAccountReply === true)) continue;
    if (이름안내답글인가(r.text) || 이름답글.다국어이름안내답글인가(r.text)) n += 1;
    if (n >= 2) break;
  }
  if (cache) cache.set(pk, n >= 2);
  return n >= 2;
}

/**
 * lab-mn 순수 숫자 날짜 댓글(「9/25」 · 「0326」)을 무LLM 날짜 답글로 허용할 게시물인가(Fable 5.2 설계 확정).
 * 자연어 캡션 · 소수 평점 추론과 자가 답글 메아리(신호 2)를 쓰지 않고, 오직 두 가지 비모호 근거만 본다:
 *   - 거절 우선: row 또는 같은 게시물(pk 비어 있지 않음) 형제에 dateRequestPost 거절(false · "FALSE" · 0 · off · no)이 있으면 false.
 *   - 근거 1: row 또는 같은 게시물(pk 비어 있지 않음) 형제에 명시 메타 dateRequestPost === true.
 *   - 근거 2: 같은 게시물(pk 비어 있지 않음)의 최상위 · 남의 댓글 중 댓글 ID 중복을 걷고 서로 다른 작성자(작성자 미제공 댓글은 작성자 있는 댓글과 겹치지 않는 서로 다른 날짜만 더한다) 2건 이상의 명시적 날짜(「6сарын6」 · 「10 sarin 21」 · 「6월 6일」).
 * pk가 비어 있으면 형제 묶음도 캐시도 하지 않고 row 자신의 메타만 본다(Fable 통과 조건 3).
 */
function 날짜게시물인가(row, rows = [], cache = null) {
  const pk = 게시물열쇠(row);
  if (날짜게시물거절메타인가(row?.post?.dateRequestPost)) {
    if (cache && pk) cache.set(pk, 'rejected');
    return false;
  }
  if (!pk) return row?.post?.dateRequestPost === true;
  if (cache && cache.has(pk)) return cache.get(pk) === true;
  let 명시활성 = row?.post?.dateRequestPost === true;
  const 본댓글 = new Set();
  const 작성자들 = new Set();
  const 작성자날짜들 = new Set();
  const 익명날짜들 = new Set();
  for (const r of Array.isArray(rows) ? rows : []) {
    if (게시물열쇠(r) !== pk) continue;
    if (날짜게시물거절메타인가(r?.post?.dateRequestPost)) {
      if (cache) cache.set(pk, 'rejected');
      return false;
    }
    if (r?.post?.dateRequestPost === true) 명시활성 = true;
    if (r?.parentExternalId || r?.isOwnComment === true || r?.isAccountReply === true) continue;
    const cid = r?.id || r?.externalId;
    if (cid) {
      if (본댓글.has(cid)) continue;
      본댓글.add(cid);
    }
    const p = 단독날짜댓글파싱(r?.text);
    if (p?.kind !== 'explicit') continue;
    const dk = `${p.month}/${p.day}`;
    const ak = authorKeyOf(r);
    if (ak) {
      작성자들.add(ak);
      작성자날짜들.add(dk);
    } else {
      익명날짜들.add(dk);
    }
  }
  // 익명 댓글은 작성자 있는 댓글과 같은 사람일 수 있다 — 다 모은 뒤에 겹치지 않는 날짜만 더해 행 순서와 무관하게 센다(GA1)
  let 순수익명수 = 0;
  for (const dk of 익명날짜들) if (!작성자날짜들.has(dk)) 순수익명수 += 1;
  const hit = 명시활성 || (작성자들.size + 순수익명수 >= 2);
  if (cache) cache.set(pk, hit);
  return hit;
}

/**
 * lab-mn 몽골어 이름 요청 무LLM 결정적 답글 시도.
 * preFilterComment 이후(강제 에스컬레이션 · DM 소유 · 이미 답함 뒤)에만 부르며, 기존 품질 검사(checkReplyQuality)를
 * 반드시 통과한 문구만 채택한다. 최근 답글과 문구 지문이 겹치지 않는 템플릿을 먼저 고르고, 30종 모두 떨어지거나 이름 요청이 아니면 null.
 */
function 몽골이름답글시도본({ persona, row, recentReplies = [], dmKeywords = [], config = {}, keyHash = '', 이름게시물 = false } = {}) {
  return 몽골이름답글만들기({ persona, row, recentReplies, dmKeywords, config, keyHash, 이름게시물: 이름게시물 === true });
}

/**
 * 이름 요청 무LLM 결정적 답글(12-09 — 6개국: lab-mn · lab-vn · lab-jp · lab-uz · lab-br · lab-us).
 * lab-mn은 예전 몽골어 30종 그대로(몽골이름답글시도본), 나머지는 tools/lib/다국어이름한글.js로 바꾸고 확정 다국어 문구(lib/이름답글.js) 가운데
 * 최근 답글과 지문이 안 겹치고 checkReplyQuality를 통과한 문구만 쓴다. 이름 요청이 아니거나(안전 필터 · 언어 판정 모호) 문구가 모두 떨어지면 null —
 * 그 댓글은 기존 안전 경로(Claude 생성 · 보류)로 간다(fail-closed).
 */
// GF1(2026-12-10): 캡션이 「이름을 남기지 말라」는 금지 모집글인가 — 그러면 사전 이름(Emma)에도 무LLM 이름 답글 · 후보 수집을 하지 않는다
function 캡션금지인가(row) {
  const 게시글 = `${row?.post?.title || ''}\n${row?.post?.text || ''}`;
  return 이름답글.금지모집글인가(이름게시물글_RE, 게시글) || 이름답글.금지모집글인가(이름답글.다국어이름게시물글_RE, 게시글);
}
// 이름 요청을 받지 않는다 · 마감했다는 캡션(B1 · GB9) — 명시 이름 게시물 표시(nameRequestPost: true)가 있으면 거절로 보지 않는다
const 캡션거절인가 = (row) => row?.post?.nameRequestPost !== true && 이름게시물거절인가(`${row?.post?.title || ''}\n${row?.post?.text || ''}`);
// 단순 마감('rejected')은 명시 이름 게시물 표시(nameRequestPost: true)가 이긴다 — 금지('forbidden')만 무조건 막는다(r3 GA5)
const 금지모집글인가 = (row, cache = null) => {
  if (캡션금지인가(row) || 캡션거절인가(row)) return true;
  const 캐시 = cache && 게시물열쇠(row) ? cache.get(게시물열쇠(row)) : undefined;
  return 캐시 === 'forbidden' || (캐시 === 'rejected' && row?.post?.nameRequestPost !== true);
};
const 대댓글반응어 = new Set(['баярлалаа', 'баярлаа', 'баярласан', 'гоё', 'сайхан', 'сайн', 'тийм', 'үгүй', 'за', 'мөн',
  'thanks', 'thank', 'merci', '감사', '감사합니다', '고마워', '고마워요', 'hello', 'hi', 'ok', 'okay', 'yes', 'no', 'wow', 'nice']);
// 체험과 사전예약 입구의 실제 공개를 확인한 다음에만 이 변경을 운영에 넣는다.
// 답글 자체의 기존 판정을 유지하고 승인된 두 채널의 새 이름 답글에만 한 줄을 붙인다.
function 이름카드안내(기존, { persona, channel, row, config, recentReplies, dmKeywords }) {
  if (기존?.source !== 'mongolian_name_auto' || 기존.action !== 'reply' || persona?.id !== 'lab-mn' ||
      !channel || !row || row.channelId !== channel.id || row.platform !== channel.platform) return 기존;
  const 명시핸들 = String(channel.handle || channel.externalHandle || '').trim().toLowerCase().replace(/^@/, '');
  const 계정주소 = String(channel.url || '').trim().toLowerCase();
  const 핸들 = 명시핸들 || (row.platform === 'facebook' && /^https:\/\/(?:www\.)?facebook\.com\/synkworld\/?$/.test(계정주소) ? 'synkworld' :
    row.platform === 'instagram' && /^https:\/\/(?:www\.)?instagram\.com\/synk\.mn\/?$/.test(계정주소) ? 'synk.mn' : '');
  const 페북 = row.platform === 'facebook' && 핸들 === 'synkworld';
  const 인스타 = row.platform === 'instagram' && 핸들 === 'synk.mn';
  if (!페북 && !인스타) return 기존;
  const 주소 = 'https://synk.im/korean/name/';
  const 안내 = 페북
    ? 'Дагаж бичээд карт болгон хадгалаарай. ' + 주소
    : 'Профайл дахь линкээс Хангыль нэрийн карт хэсгийг олж, дагаж бичээд карт болгон хадгалаарай.';
  const replyText = 기존.replyText + '\n' + 안내;
  // 원래 검사를 통과한 본문에 사용자 정보가 없는 고정 주소 하나만 추가한다.
  // 공통 허용 목록과 일반 생성 답글, 다른 채널의 검사에는 영향을 주지 않는다.
  if (검증.findUrls(기존.replyText).length) return 기존;
  const q = 검증.checkReplyQuality(replyText, {
    persona: 페북 ? { ...persona, allowedLinks: [주소] } : persona,
    comment: row, replyLanguage: 'mn', config, recentReplies, dmKeywords,
  });
  if (!q.ok) return 기존;
  const 후보 = { ...기존, replyText };
  if (인스타 && row.parentExternalId &&
      대댓글답장검사(후보, row, { persona, config, recentReplies, dmKeywords }).action !== 'reply') return 기존;
  return 후보;
}

function 이름답글시도(opts = {}) {
  if (opts.row?.parentExternalId) {
    const text = (opts.strippedText ?? opts.row.text ?? '').trim();
    const word = text.normalize('NFC').replace(/^[^\p{L}\p{N}@]+|[^\p{L}\p{N}@]+$/gu, '');
    if (!opts.이름게시물 || !/^\p{L}[\p{L}\p{M}~～〜·•‧・∙‐‑-]*$/u.test(word) || 대댓글반응어.has(word.toLowerCase())) return null;
    opts = { ...opts, row: { ...opts.row, text } };
  }
  const { persona, row, recentReplies = [], dmKeywords = [], config = {}, keyHash = '', 이름게시물 = false, 게시물캐시 = null } = opts;
  const 언어 = 이름답글.이름페르소나언어[persona?.id];
  if (!언어) return null;
  if (금지모집글인가(row, 게시물캐시)) return null;
  if (한국이름게시물인가(row, opts.rows, opts.한국이름캐시)) return null;
  // GE3: 문서 허용 언어(doc.autoAllowedLanguages → config.autoAllowedLanguages) 밖이면 무LLM 이름 답글을 쓰지 않는다
  if (!이름답글.자동허용언어인가(config, 언어)) return null;
  if (언어 === 'mn') return 이름카드안내(몽골이름답글시도본(opts), opts);
  const res = 다국어이름.변환하기(row?.text, { 언어, 이름게시물: 이름게시물 === true });
  if (!res || res.허용 !== true) return null;
  // GE15 · GD9: 읽기가 둘 이상인 한자 이름(陽菜 → 히나 / 하루나)은 후보 장부에 쌓지 않는다 — 문구를 고르기 전에 정해
  // 「목록에 적었다」는 약속 문구(확정 문구표 0 · 6번)를 빼고 고른다(거짓 안내 방지)
  const 후보저장함 = !(Array.isArray(res.후보) && res.후보.length > 1 && /[一-龯]/.test(String(res.원래이름 || res.이름 || '')));
  const 약속문구 = new Set(후보저장함 ? [] : 이름답글.다국어이름문구[언어].filter((_, i) => i === 0 || i === 6).map((fn) => fn(res)));
  const chosen = 이름답글.문구고르기({ 언어, 결과: res, persona, row, recentReplies, dmKeywords, config, keyHash, accept: (t) => !약속문구.has(t) });
  if (!chosen) return null;
  return {
    action: 'reply',
    reason: 'multilingual_name_auto',
    replyText: chosen,
    replyLanguage: 언어,
    detectedLanguage: 언어,
    commentKo: `${언어} 이름 ${res.이름} 한글 표기 요청(${res.한글})`,
    reasonKo: '이름 한글 표기 자동 변환',
    confidence: 1,
    source: 'multilingual_name_auto',
    model: 'deterministic:multilingual_name_auto',
    // GD9: 읽기가 둘 이상인 한자 이름(陽菜 → 히나 / 하루나)은 답글에는 둘 다 보이되, 확인 없이 한 읽기로 후보 장부에 쌓지 않는다
    nameCandidate: 후보저장함 ? { 언어, 이름: res.이름, 한글: res.한글, 음절: res.음절 } : null,
  };
}
// 예전 이름(lab-mn 전용이던 함수) — 이제 6개국 공용 이름답글시도와 같다
const 몽골이름답글시도 = 이름답글시도;
const 이름모델 = (g) => g?.model || 'deterministic:mongolian_name_auto';
/**
 * lab-mn 생일 · 날짜만 적은 댓글(「6сарын6」 · 「9/25」 · 「0326」) → 한국어 날짜 읽기 무LLM 결정적 답글 | null(12-11).
 * 이름 후보 큐(nameQueue)와는 상관없고, mn이 자동 허용 언어일 때만 만든다. 숫자만 있는 날짜는 날짜게시물이 참일 때만 읽고,
 * dateRequestPost 거절 메타가 있는 게시물(형제 행에서 찾은 거절은 게시물캐시의 'rejected', 캐시에 그 게시물이 없으면 rows에서 찾는다)에서는 명시적 날짜에도 답하지 않는다.
 */
function 몽골날짜답글시도(opts = {}) {
  const { persona, rows = null, config = {}, 게시물캐시 = null } = opts;
  let { row } = opts;
  if (persona?.id !== 'lab-mn' || !이름답글.자동허용언어인가(config, 'mn')) return null;
  const { 활성, 표들 } = 한국이름게시물정보(row, rows, opts.한국이름캐시);
  if (row?.parentExternalId) {
    if (활성 !== true) return null;
    const text = opts.strippedText ?? row.text;
    if (!표들.size || !단독날짜댓글파싱(text, { 날짜게시물: true })) return null;
    row = { ...row, text };
    opts = { ...opts, row };
  }
  if (활성) return 생일한국이름답글만들기({ ...opts, 표들 });
  // Fable 5.2 조건 4: 거절 메타(false · "FALSE" · 0 · off · no)는 명시적 날짜(「6сарын6」)까지 막는다
  if (날짜게시물거절메타인가(row?.post?.dateRequestPost)) return null;
  const pk = 게시물열쇠(row);
  if (pk) {
    if (게시물캐시 && 게시물캐시.has(pk)) {
      if (게시물캐시.get(pk) === 'rejected') return null;
    } else if (Array.isArray(rows) && rows.some((r) => 게시물열쇠(r) === pk && 날짜게시물거절메타인가(r?.post?.dateRequestPost))) {
      if (게시물캐시) 게시물캐시.set(pk, 'rejected');
      return null;
    }
  }
  return 몽골날짜답글만들기({ ...opts, 날짜게시물: opts.날짜게시물 === true });
}

/** 익명 몽골어 이름 후보 내보내기 목록 생성 + 내용 지문(PII 0건 — 작성자 · 핸들 · 원댓글 · 원댓글 ID 절대 미포함). */
function 이름후보목록(nameQueue) {
  // r3 GA8: 큐 자체가 객체가 아니면(42 · "x" · 배열) 통째로 손상이다 — 빈 목록으로 보고 기존 requests.json을 덮지 않게 한다
  if (nameQueue != null && (typeof nameQueue !== 'object' || Array.isArray(nameQueue))) {
    return { items: [], sha: crypto.createHash('sha256').update('[]').digest('hex'), 손상: 1 };
  }
  const 원본 = Object.values(nameQueue || {})
    .filter((x) => x && /^[0-9a-f]{16}$/.test(String(x.keyHash || '')) && /^\d{4}-\d{2}-\d{2}$/.test(String(x.date || '')) && typeof x.이름 === 'string' && x.이름);
  // GE5: 언어 칸은 지원 6개 언어 문자열만(손상된 비문자열 · 미허용 값 항목은 내보내지 않는다 — fail-closed)
  // GF3(2026-12-10): 칸이 아예 없을 때(undefined)만 옛 mn — null도 손상으로 센다
  const 언어맞음 = (x) => { const l = x.언어 !== undefined ? x.언어 : x.lang; return l === undefined || (typeof l === 'string' && 다국어이름.지원언어.includes(l)); };
  const all = 원본.filter(언어맞음)
    .sort((a, b) => {
      const ta = String(a.recordedAt || a.date || '');
      const tb = String(b.recordedAt || b.date || '');
      return ta < tb ? -1 : ta > tb ? 1 : a.keyHash < b.keyHash ? -1 : a.keyHash > b.keyHash ? 1 : 0;
    });
  // r5 A6 · A9: 날짜 · 열쇠 · 이름 · 언어 어느 칸이든 걸러진 항목은 모두 손상으로 센다(내보내기 상한으로 잘린 정상 항목은 손상이 아니다)
  const 손상 = Object.keys(nameQueue || {}).length - all.length;
  const items = all.slice(-이름내보내기상한).map((x) => ({
    keyHash: x.keyHash,
    date: x.date,
    이름: x.이름,
    한글: String(x.한글 || ''),
    음절: Array.isArray(x.음절) ? x.음절.map(String) : Array.from(String(x.한글 || '')),
    // 언어(12-09) — mn 밖 항목만 적는다(없으면 mn: 기존 5키 내보내기와 받는 쪽 검증을 그대로 지킨다)
    ...((x.언어 ?? x.lang ?? 'mn') !== 'mn' ? { lang: x.언어 ?? x.lang } : {}),
  }));
  const sha = crypto.createHash('sha256').update(JSON.stringify(items)).digest('hex');
  return { items, sha, 손상 };
}

/** 익명 몽골어 이름 후보 내보내기(PII 0건 — 작성자 · 핸들 · 원댓글 · ID 절대 미포함). */
function 이름후보내보내기(exportDir, nameQueue, now) {
  const { items, sha, 손상 } = 이름후보목록(nameQueue);
  // GF3 · r5 A6: 손상 항목이 1건이라도 있으면 기존 requests.json을 줄이거나 비워 덮지 않고 멈춘다(fail-closed)
  if (손상 > 0) throw Object.assign(new Error(`이름 후보 ${손상}건이 손상됐다 — 내보내기를 멈춘다`), { code: 'NAME_QUEUE_CORRUPT' });
  const payload = { schema: NAME_EXPORT_SCHEMA, updatedAt: new Date(now).toISOString(), items };
  fs.mkdirSync(exportDir, { recursive: true });
  const target = path.join(exportDir, 'requests.json');
  const tmp = `${target}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const mode = process.platform === 'win32' ? 0o600 : 0o640;
  try {
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2) + '\n', { mode });
    if (process.platform !== 'win32') { try { fs.chmodSync(tmp, mode); } catch { /* 무시 */ } }
    fs.renameSync(tmp, target);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* 무시 */ }
    throw e;
  }
  return { file: target, count: items.length, sha };
}
/** 작성자 한도 열쇠 — 플랫폼 작성자 id가 있으면 그것(동명이인 분리), 없으면 이름, 둘 다 없으면 null(남과 합산하지 않음, GC5) */
const authorKeyOf = (row) => (row.authorExternalId ? `${row.channelId}|id:${row.authorExternalId}`
  : 검증.normalize(row.author) ? `${row.channelId}|name:${검증.normalize(row.author)}` : null);

const 대댓글종결코드 = new Set(['THREAD_REPLY_LIMIT', 'CHILD_ALREADY_ANSWERED', 'CHILD_PARENT_UNANSWERED',
  'CHILD_MENTIONS_OTHER', 'DUPLICATE_THREAD_REPLY', 'NESTED_REPLY_UNSUPPORTED', 'OWN_COMMENT_PROTECTED']);
const 댓글시각값 = r => Date.parse((Object.hasOwn(r, 'remoteCreatedAt') ? r.remoteCreatedAt : r.createdAt) || '');

function 대댓글자격(row, { rows = [], state = {}, channel = {}, doc = {} } = {}) {
  let target;
  const 거절 = reason => target ? { ok: false, reason, threadTargetId: target } : { ok: false, reason };
  const direct = row.parentExternalId;
  if (!direct || direct === row.externalId || !['instagram', 'facebook'].includes(row.platform)) return 거절('nested_reply');
  const parent = rows.find(r => r.channelId === row.channelId && r.externalId === direct);
  if (!parent || parent.deleted) return 거절('child_parent_unavailable');
  let root = parent;
  if (parent.parentExternalId) {
    if (row.platform !== 'facebook') return 거절('child_parent_unavailable');
    root = rows.find(r => r.channelId === row.channelId && r.externalId === parent.parentExternalId);
    if (!root || root.deleted || root.parentExternalId || root.externalId === row.externalId) return 거절('child_parent_unavailable');
  }
  target = root.externalId;
  if (root !== parent && parent.isOwnComment !== true) return 거절('child_parent_not_own');
  const childAt = 댓글시각값(row);
  if (!Number.isFinite(childAt)) return 거절('child_timestamp_unavailable');
  const selfCtx = { channelHandles: [channel.handle, channel.name].filter(Boolean), officialHandles: doc.officialHandles || [] };
  if (검증.isSelfComment(row, selfCtx)) return 거절('self_comment');
  const handles = [...selfCtx.channelHandles, ...selfCtx.officialHandles]
    .map(검증.handleKey).filter(h => /^[a-z0-9._]{1,64}$/.test(h));
  const l1Ids = new Set(rows.filter(r => r.channelId === row.channelId && r.parentExternalId === target).map(r => r.externalId));
  const siblings = rows.filter(r => r.channelId === row.channelId && (r.parentExternalId === target
    || r.rootExternalId === target || (r.parentExternalId && l1Ids.has(r.parentExternalId))));
  const own = siblings.filter(r => !r.deleted && 검증.isSelfComment(r, selfCtx));
  const ids = new Set(own.map(r => r.externalId));
  const inboxIds = new Set([root.id, ...siblings.map(r => r.id)].filter(Boolean));
  let latestOwnReply = null;
  let answered = own.some(r => 댓글시각값(r) >= childAt);
  const 참고 = r => {
    if (r.text && 댓글시각값(r) < childAt && (!latestOwnReply || 댓글시각값(r) > 댓글시각값(latestOwnReply))) latestOwnReply = r;
  };
  for (const r of own) 참고(r);
  for (const [key, item] of Object.entries(state.items || {})) {
    if (item.channelId !== row.channelId || !['sent', 'unknown', 'sending'].includes(item.status)) continue;
    const thread = item.threadTargetId || item.parentExternalId || item.externalId;
    const sameThread = thread
      ? thread === target || thread === direct || (item.parentExternalId && l1Ids.has(item.parentExternalId))
      : inboxIds.has(item.inboxId) || key === keyOf(root);
    if (!sameThread) continue;
    ids.add(item.remoteReplyId || 'attempt:' + (item.attemptId || key));
    const at = item.sentAt || item.decidedAt;
    if (Date.parse(at) >= childAt) answered = true;
    if (item.status === 'sent') 참고({ text: item.replyText, createdAt: at, externalId: item.remoteReplyId });
  }
  if (ids.size >= 2) return 거절('thread_reply_limit');
  if (answered) return 거절('child_already_answered');
  const mentions = 검증.extractMentions(row.text);
  if (mentions.some(m => !handles.includes(검증.handleKey(m)))) return 거절('child_mentions_other');
  const body = String(row.text || '').trim();
  const withoutMentions = body.replace(/(^|[^\p{L}\p{N}_.])@[A-Za-z0-9._]{1,64}(?![A-Za-z0-9._])/gu, '$1');
  if (/@[A-Za-z0-9._]/.test(withoutMentions)) return 거절('child_mentions_other');
  // 원문의 @언급을 모두 검사한 뒤 빈 댓글 판정과 이름, 날짜 파서에서만 자동 페이지명을 뺀다.
  const parentIsOwn = parent.isOwnComment === true || 검증.isSelfComment(parent, selfCtx);
  const pageName = row.platform === 'facebook' && parentIsOwn ? String(channel.name || '').trim() : '';
  const prefix = pageName && new RegExp('^' + pageName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=$|[\\s\\p{P}\\p{S}])', 'iu');
  const 페이지명제거 = text => prefix ? text.replace(prefix, '').trimStart() : text;
  if (!/[\p{L}\p{N}👏😍🙌👍💛❤💖💕🥰😊😄😁😀🔥✨🎉💪🌸🙏🫶🤩]/u.test(페이지명제거(withoutMentions))) return 거절('empty_mention_only');
  if (root === parent && !parentIsOwn) {
    if (!own.some(r => 댓글시각값(r) < childAt)) return 거절('child_parent_unanswered');
    if (!mentions.length) {
      if (!authorKeyOf(row) || authorKeyOf(row) !== authorKeyOf(parent)) return 거절('child_not_addressed');
      // 작성자 한도용 열쇠는 구두점을 지우므로 핸들로만 대조할 때는 점과 밑줄도 확인한다.
      if (!row.authorExternalId && 검증.handleKey(row.author) !== 검증.handleKey(parent.author)) return 거절('child_not_addressed');
    }
  }
  // 공식 계정이 양끝에 있을 때만 이름과 날짜 파서에 넘기는 사본에서 지운다.
  const strippedText = 페이지명제거(body).replace(/^(?:@[A-Za-z0-9._]{1,64}(?=\s|$)\s*)+/, '')
    .replace(/(?:\s+@[A-Za-z0-9._]{1,64})+$/, '').trim();
  const threadContext = { parentText: root.text, ourPriorReply: root === parent ? latestOwnReply?.text || '' : parent.text };
  return { ok: true, parent, latestOwnReply, strippedText, threadTargetId: target, threadContext };
}

function 대댓글답장검사(g, row, options) {
  if (!row.parentExternalId || row.platform !== 'instagram' || !/^[A-Za-z0-9._]{1,30}$/.test(row.author || '')) return g;
  const prefix = '@' + row.author + ' ';
  const author = row.author.replaceAll('.', '\\.');
  const leading = new RegExp('^@' + author + '(?=[\\s,.:;!?]|$)[\\s,.:;!?]*', 'i');
  const replyText = prefix + g.replyText.trimStart().replace(leading, '');
  const quality = 검증.checkReplyQuality(replyText, { ...options, comment: row, replyLanguage: g.replyLanguage, allowReplyToAuthor: row.author });
  return quality.ok ? { ...g, replyText } : { ...g, action: 'hold', reason: 'child_reply_quality', issues: quality.issues, replyText };
}
const 서울날 = (ms) => new Date(ms + 9 * 시간).toISOString().slice(0, 10);

// ───────── 텔레그램 카드 ─────────

function 카드글({ persona, channel, row, decision }) {
  const 줄 = (s, n = 300) => { const t = 검증.maskPii(String(s || '')).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const lines = [
    `[SNS 댓글 사람 확인] ${persona?.personaName || channel?.name || '채널'} (${row.platform})`,
    `댓글(${줄(row.author, 40) || '작성자 모름'}): ${줄(row.text)}`,
  ];
  if (decision.commentKo && decision.commentKo.trim() && decision.commentKo.trim() !== String(row.text || '').trim()) lines.push(`번역: ${줄(decision.commentKo)}`);
  lines.push(`곤란한 이유: ${카테고리글[decision.category] || decision.category || '판단 필요'}${decision.reasonKo ? ` (${줄(decision.reasonKo, 120)})` : ''}`);
  if (decision.suggestedReply) lines.push(`추천 답장: ${줄(decision.suggestedReply)}`);
  lines.push(`바로 가기: ${워크.deepLink(row.id)}`);
  const text = lines.join('\n');
  return text.length > 3800 ? `${text.slice(0, 3799)}…` : text;
}

function 기본알림(env) {
  const 텔레그램 = require('../lib/텔레그램보내기.js');
  return (text, { silent = true } = {}) => 텔레그램.보내기(텔레그램.기본대상, text, { silent, env });
}

// ───────── 실행 ─────────

const 포집범주 = new Set([...Object.keys(카테고리글), ...검증.SPAM_TYPES, 'general', 'spam_ad', 'none']);
const 포집사유 = new Set([
  ...포집상태, 'ok', 'self_comment', 'empty_or_spam', 'model_skip', 'spam_protected_not_spam',
  'content_truncated', 'older_than_window', 'low_confidence', 'unverified_language', 'unverified_comment_language',
  'invalid_output', 'invalid_decision', 'name_transliteration_mismatch', 'pii_in_comment', 'child_reply_quality',
  'quality_failed_twice', 'multilingual_name_auto', 'mongolian_name_auto', 'mongolian_date_auto', 'korean_birthday_name_auto',
]);
const 포집코드 = (목록, 값) => 목록.has(값) ? 값 : 'other';
const 이름날짜출처 = new Set([
  'name_rule', 'date_rule', 'multilingual_name_auto', 'mongolian_name_auto',
  'mongolian_date_auto', 'korean_birthday_name_auto',
]);
const 댓글규칙출처 = new Set([...이름날짜출처, 'rule']);
const 댓글규칙인가 = fields => 댓글규칙출처.has(fields.source) &&
  (fields.model == null || (typeof fields.model === 'string' && fields.model.startsWith('deterministic:'))) &&
  (fields.executionLayer == null || fields.executionLayer === 'L0_CODE');

const 댓글결과 = Object.freeze({ __proto__: null,
  sent: 'auto_reply', spam_deleted: 'spam_deleted', escalated: 'escalated',
  hold: 'hold_review', ignored: 'hold_review', failed: 'hold_review',
  unknown_unresolved: 'hold_review', deleting_unknown_unresolved: 'hold_review',
});

function 확정댓글결과(fields) {
  if (!fields || !댓글규칙인가(fields) || (fields.status === 'failed' && fields.reason === 'triage_save_retry')) return;
  return 댓글결과[fields.status];
}

function 포집댓글판정(key, row, persona, fields, pre, spoolDir) {
  const { status, reason } = fields ?? {};
  const safety = status === 'escalated' || status === 'spam_deleted' || reason === 'spam_suspect';
  // 실행 경로는 사전 무시에도 rule을 붙인다. 결과의 hold_review에는 무시 사유가 남지 않는다.
  const preIgnored = status === 'ignored' && fields.source === 'rule' && pre?.action === 'ignore';
  if (!safety && !preIgnored && 확정댓글결과(fields)) {
    return Promise.resolve({ ok: true, skipped: true, reason: 'covered_by_comment_outcome' });
  }
  return 고유학습포집.capturePrivateDecision(() => {
    const { safeAsciiToken } = 고유학습포집;
    const rule = 댓글규칙인가(fields) || (!fields.source && pre?.action === 'ignore');
    const deterministic = rule && 이름날짜출처.has(fields.source);
    return {
      source: 'sns_comment_auto', businessUnit: 'MARKETING',
      taskSignature: safety ? 'guard.sns_comment.safety' : 'fluency.sns_comment.triage',
      executionLayer: rule ? 'L0_CODE' : 'L2_SYSTEM2_LLM',
      provider: rule ? 'internal-comment-rule' : 'claude-comment-triage',
      stateSnapshot: {
        commentDigest: sha256Hex(String(key)), platform: safeAsciiToken(row.platform || 'unknown'),
        persona: safeAsciiToken(persona?.id || 'unknown'), isChildReply: Boolean(row.parentExternalId),
      },
      candidateActions: safety ? ['safe_pass', 'spam_deleted', 'spam_suspect', 'escalated']
        : ['auto_reply', 'deterministic_name_or_date', 'hold_review', 'ignore'],
      chosenAction: safety ? {
        verdict: status === 'escalated' ? 'escalated' : status === 'spam_deleted' ? 'spam_deleted' : 'spam_suspect',
        category: 포집코드(포집범주, fields.category || fields.spamType || 'general'), urgent: fields.urgent === true,
      } : {
        verdict: deterministic ? 'deterministic_name_or_date' : status === 'sent' ? 'auto_reply' : status === 'hold' ? 'hold_review' : 'ignore',
        reasonCode: 포집코드(포집사유, reason || status),
      },
      seed: `sns_comment:${key}:${status}:${row.revision ?? 0}`,
    };
  }, spoolDir);
}

// SYNK-Fluency-1 그림자 자문은 한 줄로 이어 차례대로 기록한다. 통계 잠금을 서로 다투지 않고, 회차 끝에서 모두 기다린다.
let 댓글자문사슬 = Promise.resolve();

function 자문설정(advisoryOpts) {
  if (advisoryOpts === false) return null;
  if (advisoryOpts && typeof advisoryOpts === 'object') return advisoryOpts;
  // 시험이 명시하지 않으면 이 PC의 실제 텔레메트리를 오염시키지 않는다.
  if (process.env.NODE_TEST_CONTEXT && !process.env.SYNK_FLUENCY_ADVISORY_STATS) return null;
  return { env: process.env };
}

const 자문기본시간 = 2000;

/** 약속을 유한 시간 안에 끝낸다. 시간이 지나면 FLUENCY_ADVISORY_TIMEOUT으로 거절하고, 끝나면 시계를 치운다. */
function 시간안에(약속, timeoutMs) {
  const ms = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 자문기본시간;
  let 시계;
  const 넘침 = new Promise((_, 거절) => {
    시계 = setTimeout(() => 거절(Object.assign(new Error('FLUENCY_ADVISORY_TIMEOUT'), { code: 'FLUENCY_ADVISORY_TIMEOUT' })), ms);
  });
  // unref하지 않는다: 끝나지 않는 약속이어도 제한 시간까지 이벤트 루프를 지켜 놓침(miss)을 반드시 남긴다. 정상 끝은 finally가 바로 치운다.
  return Promise.race([Promise.resolve(약속), 넘침]).finally(() => clearTimeout(시계));
}

/**
 * 확정 결과 하나에 고유 엔진 예측을 대조해 적중 통계만 남긴다(던지지 않는다). 특징은 네 닫힌 값만 넘긴다.
 * 판단기가 끝나지 않아도 timeoutMs(기본 2초) 뒤 놓침으로 세어 사슬 · 잠금 풀기 · 학습 포집 비우기가 멈추지 않는다.
 */
async function 평가댓글고유자문(seedKey, verdict, features, advisoryOpts) {
  try {
    const { env = process.env, statsFile, 연결, sovereignManifest, sovereignPack, nowMs, now } = advisoryOpts;
    const 진단 = require('../lib/댓글고유진단.js');
    let advisory;
    try {
      advisory = await 시간안에(진단.댓글고유예측({ ...features, env, ...(연결 ? { 연결 } : {}),
        sovereignManifest, sovereignPack, nowMs }), advisoryOpts.timeoutMs ?? 자문기본시간);
    } catch { advisory = { ok: false, fallback: true, reason: 'TIMEOUT' }; }
    return 진단.기록댓글자문통계({ key: seedKey, actualVerdict: verdict, advisory, statsFile, env,
      ...(now !== undefined ? { now: typeof now === 'function' ? now() : now } : {}) });
  } catch { return { ok: false }; }
}

/** 아직 기록 중인 그림자 자문을 모두 기다린다(던지지 않는다). */
function 기다리기댓글자문() {
  return 댓글자문사슬;
}

// 초안이나 모델의 추천은 정답이 아니다. 발송, 삭제, 사람 확인 등 처리 상태가 확정된 뒤에만 부른다.
function 포집댓글결과(key, row, persona, fields, spoolDir, advisoryOpts) {
  try {
    const verdict = 확정댓글결과(fields);
    if (!verdict) return;
    const { closedToken, captureOutcomePair } = 고유학습포집;
    const features = {
      platform: closedToken('platform', row.platform) || closedToken('platform', key.split(':')[0]) || 'unknown',
      lang: closedToken('lang', row.lang ?? row.language) || closedToken('lang', persona?.language) || 'unknown',
      category: closedToken('category', fields.category || fields.spamType || 'general') || 'other',
      isChildReply: Boolean(row.parentExternalId),
    };
    const id = [key, row.triageRevision ?? row.revision ?? 0, ...(fields.attemptId ? [fields.attemptId] : []), verdict];
    const success = verdict === 'auto_reply' || verdict === 'spam_deleted';
    const seed = 'comment_outcome:' + sha256Hex(JSON.stringify(id));
    try {
      const 설정 = 자문설정(advisoryOpts);
      if (설정) {
        const 특징 = { ...features };
        댓글자문사슬 = 댓글자문사슬.then(() => 평가댓글고유자문(seed, verdict, 특징, 설정)).catch(() => {});
      }
    } catch { /* 그림자 자문은 처리 결과와 분리한다. */ }
    return captureOutcomePair({ provider: 'internal-comment-outcome', spoolDir, features, verdict,
      seed,
      baseUnhintedScore: success ? 1 : verdict === 'escalated' ? 0.5 : 0,
      penaltyScore: fields.status === 'failed' ? 1 : 0 });
  } catch { /* 확정된 처리 결과는 그대로 둔다. */ }
}

/**
 * 한 회차 → { code, report }. deps(시험 · 서버): stateDir · fetchImpl · client · notifyImpl · callClaudeImpl · keyOptions · now · personasDoc · dmIndex · env · log
 * 판정 원본(learningSpoolDir)과 실제 사후 결과(outcomeSpoolDir)는 따로 주입할 수 있다. 운영 기본값은 같은 원장 스풀이다.
 */
async function run(opts, deps = {}) {
  const env = deps.env || process.env;
  const log = deps.log || (() => {});
  const report = { mode: opts.mode, startedAt: null, counts: {}, items: [], notes: [] };
  const 세기 = (k) => { report.counts[k] = (report.counts[k] || 0) + 1; };
  if (String(env.SYNK_SNS_COMMENT_AUTO || '').toLowerCase() === 'off') return { code: 0, report: { ...report, status: 'off' } };
  if (env.NODE_TEST_CONTEXT && (!deps.stateDir || !(deps.fetchImpl || deps.client) || !deps.notifyImpl)) {
    return { code: 2, report: { ...report, status: 'refused', reason: '시험 자리에서는 stateDir · fetchImpl(또는 client) · notifyImpl을 주입해야 한다' } };
  }
  const nowFn = typeof deps.now === 'function' ? deps.now : () => (Number.isFinite(deps.now) ? deps.now : Date.now());
  const now = nowFn();
  report.startedAt = new Date(now).toISOString();
  const stateDir = deps.stateDir || 기본상태폴더(env);
  const notify = deps.notifyImpl || 기본알림(env);
  const doc = deps.personasDoc || 페르소나.loadPersonas();
  // GE3: 문서 허용 언어를 cfg로 넘겨 무LLM 이름 답글 경로도 같은 허용 언어를 따른다
  const cfg = { ...doc.defaults, autoAllowedLanguages: doc.autoAllowedLanguages, maxGenerationsPerRun: 25, maxStaleDraftsPerRun: 5, ...(deps.config || {}) };
  // 명백한 스팸 · 광고 자동 삭제 킬 스위치(SYNK_SNS_SPAM_DELETE=off, 12-08)
  const 스팸삭제켬 = String(env.SYNK_SNS_SPAM_DELETE || '').toLowerCase() !== 'off';
  const sleep = deps.sleepImpl || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const dry = opts.mode === 'dry';

  let 잠금 = null;
  if (!dry) {
    const { OS잠금 } = require('../lib/OS잠금.js');
    잠금 = OS잠금(path.join(stateDir, 'sns-comment-auto.lock.sqlite'));
    if (잠금.busy) return { code: 0, report: { ...report, status: 'locked' } };
  }
  try {
    const state = 원장읽기(stateDir);
    다듬기(state, now);
    const 저장 = () => { if (!dry) 원장쓰기(stateDir, state); };
    // 그림자 자문: 시험은 deps.fluencyAdvisory로만 켠다(false면 끈다). 운영은 실행 환경 그대로 쓴다.
    const 자문옵션 = deps.fluencyAdvisory !== undefined ? deps.fluencyAdvisory
      : (process.env.NODE_TEST_CONTEXT || env.NODE_TEST_CONTEXT)
        ? ((env.SYNK_FLUENCY_ADVISORY_STATS || process.env.SYNK_FLUENCY_ADVISORY_STATS) ? { env } : false)
        : { env };
    const 재확인결과 = (key, it) => 포집댓글결과(key, it,
      doc.personas?.find(p => p.id === it.personaId), it, deps.outcomeSpoolDir, 자문옵션);
    const client = deps.client || await 워크.connect({ fetchImpl: deps.fetchImpl, env });

    if (opts.mode === 'enable') {
      const ws = await client.getWorkspace();
      report.enabled = await 워크.enableReadyMetaChannels(client, ws, { log, channelId: opts.channel || null });
      return { code: 0, report: { ...report, status: 'ok' } };
    }

    const 이름내보내기실행 = () => {
      const nameExportDir = deps.nameExportDir || env.SYNK_HANDWRITING_EXPORT_DIR || null;
      if (dry || !nameExportDir) return;
      // 원장에서 손상된 큐를 읽었으면 그 원래 값으로 판정한다(사람이 nameQueueCorrupt를 지울 때까지 멈춤)
      // 원래 값이 null(GA13)이면 「아직 큐가 없음」으로 읽히지 않게 손상 표식으로 바꿔 넘긴다
      const 큐 = state.nameQueueCorrupt && typeof state.nameQueueCorrupt === 'object' && 'raw' in state.nameQueueCorrupt ? state.nameQueueCorrupt.raw ?? '큐 없음' : state.nameQueue;
      const { items, sha, 손상 } = 이름후보목록(큐);
      const target = path.join(nameExportDir, 'requests.json');
      const 파일없음 = !fs.existsSync(target);
      if (!items.length && !손상 && !state.nameExport?.sha) return;
      // r3 GA9: 손상이 있으면 지문이 같아도 건너뛰지 않는다 — 이름후보내보내기가 NAME_QUEUE_CORRUPT를 남긴다
      if (손상 === 0 && sha === state.nameExport?.sha && !파일없음) return;
      try {
        const exp = 이름후보내보내기(nameExportDir, 큐, nowFn());
        state.nameExport = { sha: exp.sha, updatedAt: new Date(nowFn()).toISOString() };
        저장();
        report.nameExport = { ok: true, count: exp.count };
      } catch (e) {
        report.nameExport = { ok: false, error: String(e?.code || e?.message || 'EXPORT_FAILED').slice(0, 120) };
        report.notes.push(`이름 후보 내보내기 실패(비차단): ${report.nameExport.error}`);
      }
    };

    // unknown 재확인(--재확인 · --실행) — 절대 다시 보내지 않고 recheck만 한다
    if (opts.mode === 'recheck' || opts.mode === 'run') {
      const 종결알림 = async (it) => {
        const text = `[SNS 댓글 자동 답글] 보낸 답글의 결과를 ${it.recheckAttempts || 0}번 재확인해도 알 수 없어 자동 재확인을 멈췄어요. SNS에서 답글이 올라갔는지 직접 확인해 주세요.\n바로 가기: ${워크.deepLink(it.inboxId)}`;
        let r;
        try { r = await notify(text, { silent: true }); } catch (e) { r = { ok: false, error: e.message }; }
        // 못 보냈으면 카드로 남겨 다음 회차 카드 단계가 다시 보낸다(하루 상한에 막지 않음)
        if (r?.ok) { it.cardState = 'card_sent'; it.cardSentAt = new Date(nowFn()).toISOString(); } else { it.cardState = 'card_pending'; it.card = { text, silent: true }; }
      };
      // 보낸 답글의 수신함 resolved · auto_replied 복구(GC10) — 사람이 상태를 바꿨거나 행이 없으면 더 하지 않는다
      const 해결복구 = async (it) => {
        let r;
        try { r = await 워크.markResolved(client, it.inboxId, { autoTriage: { state: 'auto_replied', personaId: it.personaId || '' } }); } catch (e) { r = { saved: false, reason: e.code || 'error' }; }
        if (r?.saved === true || ['human_status_changed', 'row_missing'].includes(r?.reason)) {
          it.resolved = true;
          if (r?.saved !== true) it.resolvedNote = r.reason;
        } else {
          it.resolved = false;
          it.resolveAttempts = (it.resolveAttempts || 0) + 1;
        }
        return r;
      };
      // recheck(또는 409 뒤 수신함 대조)로 올라간 것이 확인된 시도를 sent로 확정한다
      const 보낸것확정 = async (it, remoteReplyId) => {
        const iso = new Date(now).toISOString();
        Object.assign(it, { status: 'sent', remoteReplyId: remoteReplyId || it.remoteReplyId || null, sentAt: iso });
        if (it.pendingNameCandidate && !state.nameQueue[it.pendingNameCandidate.keyHash]) {
          const p = it.pendingNameCandidate;
          state.nameQueue[p.keyHash] = { keyHash: p.keyHash, date: p.date, 이름: p.이름, 한글: p.한글, 음절: p.음절, ...(p.언어 && p.언어 !== 'mn' ? { 언어: p.언어 } : {}), recordedAt: iso };
          it.nameRequestId = p.keyHash;
        }
        delete it.pendingNameCandidate;
        // unknown 때 한도에 넣지 않은 옛 항목만 지금 보탠다(중복 산입 방지)
        if (!it.countedInRateLimit) {
          const ch = state.channels[it.channelId] || (state.channels[it.channelId] = 빈채널());
          ch.sentAt = [...(ch.sentAt || []), iso];
          if (it.authorKey) state.authors[it.authorKey] = [...(state.authors[it.authorKey] || []), iso];
          it.countedInRateLimit = true;
        }
        it.resolveAttempts = 0;
        await 해결복구(it);
      };
      for (const [key, it] of Object.entries(state.items)) {
        if (it.status !== 'sent' || it.resolved === true || (it.resolveAttempts || 0) >= 3) continue;
        if (opts.channel && it.channelId !== opts.channel) continue;
        await 해결복구(it);
        세기(it.resolved === true ? 'resolve_recovered' : 'resolve_retry_failed');
        report.items.push({ key, action: 'resolve_retry', status: it.status, resolved: it.resolved === true });
        저장();
      }
      // 에스컬레이션 때 수신함 needs_human 저장만 일시 실패한 건 복구(GA20) — 카드는 이미 갔거나 대기 중이니 텔레그램은 절대 다시 보내지 않고,
      // 원장에 남겨 둔 추천 답장 · 분류 메타로 초안 · autoTriage 저장만 최대 3번 다시 한다.
      for (const [key, it] of Object.entries(state.items)) {
        if (it.status !== 'escalated' || it.needsTriageRetry !== true || (it.triageAttempts || 0) >= 3) continue;
        if (opts.channel && it.channelId !== opts.channel) continue;
        let r;
        try {
          r = await 워크.saveEscalationOrHoldDraft(client, it.inboxId, it.suggestedReply || '', { knownRevision: Number.isFinite(it.triageRevision) ? it.triageRevision : null, autoTriage: it.triage || null });
        } catch (e) { r = { saved: false, reason: e.code || 'error' }; }
        it.triageAttempts = (it.triageAttempts || 0) + 1;
        // 사람이 행을 바꿨으면(human_changed) 다시 해도 소용없다 — 종결 사유와 같이 정리한다
        const 끝 = r?.saved === true || r?.triageSaved === true || 초안저장_종결사유.has(r?.reason) || r?.reason === 'human_changed';
        if (끝) { it.needsTriageRetry = false; it.draftSaved = r?.saved === true || it.draftSaved === true; }
        세기(끝 ? 'triage_recovered' : 'triage_retry_failed');
        report.items.push({ key, action: 'triage_retry', status: it.status, saved: 끝 });
        저장();
        if (끝 && it.cardState !== 'card_sent') 재확인결과(key, it);
      }
      for (const [key, it] of Object.entries(state.items)) {
        // sending은 send 도중 멈춘 회차다 — 결과를 모르니 unknown처럼 recheck로만 본다
        if (!['unknown', 'sending'].includes(it.status)) continue;
        if (opts.channel && it.channelId !== opts.channel) continue;
        if (!it.attemptId) {
          Object.assign(it, { status: 'unknown_unresolved', unresolvedReason: 'no_attempt_id', unresolvedAt: new Date(now).toISOString() });
          await 종결알림(it); 세기('recheck_unresolved');
          report.items.push({ key, action: 'recheck', status: it.status }); 저장(); 재확인결과(key, it); continue;
        }
        const since = Date.parse(it.unknownAt || it.decidedAt || 0);
        if (now - since < 10 * 60_000) { 세기('recheck_wait'); continue; }
        let 모름 = false;
        try {
          const attempt = (await client.recheck(it.attemptId))?.attempt;
          if (attempt?.status === 'sent') {
            await 보낸것확정(it, attempt.remoteReplyId);
            세기('recheck_sent');
          } else if (attempt?.status === 'failed') {
            재확인실패(it, attempt.errorCode);
            세기('recheck_failed');
          } else { 모름 = true; 세기('recheck_still_unknown'); }
        } catch (e) {
          if (e.status === 409) {
            // RECHECK_NOT_NEEDED 등 409 — 서버가 이미 끝낸 시도다. 수신함 행의 outboundSent는 운영자 수동 답장으로도 켜지고
            // 원댓글이 바뀌면 안 켜질 수도 있어 믿지 않는다(GA2 · GA18). 작업실이 돌려주는 바로 그 시도(replies.attempts)의 상태로만 가른다.
            let att = null;
            try {
              const ws = await client.getWorkspace();
              att = (Array.isArray(ws?.replies?.attempts) ? ws.replies.attempts : []).find((a) => a && a.id === it.attemptId) || null;
            } catch { /* 모름으로 둔다 */ }
            if (att?.status === 'sent') { await 보낸것확정(it, att.remoteReplyId || null); 세기('recheck_sent'); } else if (att?.status === 'failed') {
              재확인실패(it, att.errorCode);
              세기('recheck_failed');
            } else { 모름 = true; 세기('recheck_ambiguous'); }
          } else { 모름 = true; 세기('recheck_error'); }
        }
        if (모름) {
          it.recheckAttempts = (it.recheckAttempts || 0) + 1;
          if (it.recheckAttempts >= 재확인상한 || (Number.isFinite(since) && now - since > 재확인기한)) {
            Object.assign(it, { status: 'unknown_unresolved', unresolvedReason: it.recheckAttempts >= 재확인상한 ? 'recheck_attempts' : 'recheck_timeout', unresolvedAt: new Date(now).toISOString() });
            await 종결알림(it);
            세기('recheck_unresolved');
          }
        }
        report.items.push({ key, action: 'recheck', status: it.status });
        저장();
        재확인결과(key, it);
      }
      if (opts.mode === 'recheck') { 이름내보내기실행(); return { code: 0, report: { ...report, status: 'ok' } }; }
    }

    const ws = await client.getWorkspace();
    const channels = 워크.buildChannels(ws).filter((c) => !opts.channel || c.id === opts.channel);
    const chanById = new Map(channels.map((c) => [c.id, c]));
    // 폭주 적체 해소(12-09) — 72시간 창 안 댓글을 오래된 순(FIFO)으로 먼저 처리해 24~48시간 지난 댓글이 만료로 밀려나지 않게 한다.
    // 창 밖(초안 전용) 댓글은 그 뒤에 최신순(유효 시각 우선), 동점은 id로 결정적으로 가른다.
    const 창경계 = now - (Number(opts.hours) > 0 ? Number(opts.hours) : 72) * 시간;
    const 행시각 = (r) => Date.parse(r.remoteCreatedAt || r.createdAt || '');
    const rows = 워크.normalizeRows(ws).filter((r) => chanById.has(r.channelId))
      .sort((a, b) => {
        const ta = 행시각(a), tb = 행시각(b);
        const ia = Number.isFinite(ta) && ta >= 창경계, ib = Number.isFinite(tb) && tb >= 창경계;
        if (ia !== ib) return ia ? -1 : 1;
        if (ia) { if (ta !== tb) return ta - tb; }
        else {
          const fa = Number.isFinite(ta), fb = Number.isFinite(tb);
          if (fa !== fb) return fa ? -1 : 1;
          if (fa && ta !== tb) return tb - ta;
        }
        return String(a.id || '').localeCompare(String(b.id || ''));
      });
    // 공통 행 변환에서 빠지는 Facebook 원댓글 ID를 복원해 부모가 이번 수집에 없어도 보존한다.
    const roots = new Map();
    for (const item of Array.isArray(ws.inbox) ? ws.inbox : []) {
      if (item?.source === 'api:facebook' && item.rootExternalId) roots.set(item.id, item.rootExternalId);
    }
    for (const row of rows) if (row.platform === 'facebook' && roots.has(row.id)) row.rootExternalId = roots.get(row.id);
    const dmIndex = deps.dmIndex || 검증.loadDmCampaignIndex(deps.dmIndexOptions || {});
    // 계정 낱말 파일이 깨졌으면 낱말 댓글에 공개 답글이 겹칠 수 있다. 회차 기록에 남긴다(비차단).
    if (dmIndex.accountWordsError) report.notes.push(`계정 낱말 파일을 읽지 못함(비차단): ${String(dmIndex.accountWordsError).slice(0, 120)}`);
    const 이번채널 = new Map();
    let 생성수 = 0, 묵은초안수 = 0, 키소진 = false, 쓰기수 = 0;
    const 이름게시물캐시 = new Map();
    const 날짜게시물캐시 = new Map();
    const 한국이름캐시 = new Map();
    // 이번 회차에 삭제 · 공용 속도 제한 · 답글 전용 로컬 예산(150/시간)이 걸린 채널(GC13 · GB1 · GC4)
    const 삭제일시중지채널 = new Set();
    const 공용속도제한채널 = new Set();
    const 답글예산소진채널 = new Set();
    const 쓰로틀안내채널 = new Set();
    const THROTTLE_RANK = { normal: 0, slow: 1, pause: 2 };
    // CC3 · GC1: 회차 도중 쓰로틀 단계는 단조 상향만 허용하고(slow → normal 하향 금지), 같은 Meta 앱 그룹(metaAppGroup)에 공용 앱 사용량 승격을 전파한다.
    const 쓰로틀올리기 = (target, level, usage) => {
      if (!target || THROTTLE_RANK[level] === undefined) return;
      const cur = THROTTLE_RANK[target.throttleLevel] ?? 0;
      const next = THROTTLE_RANK[level];
      if (next > cur) target.throttleLevel = level;
      if (usage !== undefined && next >= cur) target.metaUsage = usage;
    };
    const 쓰로틀갱신 = (channel, metaThrottle) => {
      if (!channel || !metaThrottle || typeof metaThrottle !== 'object') return;
      쓰로틀올리기(channel, metaThrottle.level, metaThrottle.usage);
      // GA4: 서버 응답이 appGroup 키를 명시하면(null 포함) 그대로 덮어써 재연결로 앱 그룹에서 빠진 채널이 옛 형제 채널을 오염시키지 않게 한다.
      if (Object.hasOwn(metaThrottle, 'appGroup')) {
        channel.metaAppGroup = typeof metaThrottle.appGroup === 'string' && metaThrottle.appGroup ? metaThrottle.appGroup : null;
      }
      const appGroup = channel.metaAppGroup || null;
      const appLevel = THROTTLE_RANK[metaThrottle.appLevel] !== undefined
        ? metaThrottle.appLevel
        : (metaThrottle.usage?.source === 'app' && THROTTLE_RANK[metaThrottle.level] !== undefined ? metaThrottle.level : null);
      const appUsage = metaThrottle.appUsage !== undefined ? metaThrottle.appUsage : (metaThrottle.usage?.source === 'app' ? metaThrottle.usage : undefined);
      if (appGroup && appLevel && THROTTLE_RANK[appLevel] > 0) {
        for (const sib of channels) {
          if (sib.id !== channel.id && sib.metaAppGroup === appGroup) 쓰로틀올리기(sib, appLevel, appUsage);
        }
      }
    };
    const 쓰로틀메모 = (channel, level, cap = null) => {
      const noteKey = channel ? `${channel.id}:${level}` : '';
      if (!channel || 쓰로틀안내채널.has(noteKey)) return;
      쓰로틀안내채널.add(noteKey);
      const rawPct = channel.metaUsage?.pct;
      const pctNum = rawPct != null && rawPct !== '' && Number.isFinite(Number(rawPct)) ? Math.round(Number(rawPct)) : null;
      const pctValid = pctNum != null && ((level === 'pause' && pctNum >= 80) || (level === 'slow' && pctNum >= 60));
      const pct = pctValid ? `${pctNum}%` : '높음';
      if (level === 'pause') report.notes.push(`채널 ${channel.id} Meta 사용량(${pct})으로 자동 처리 일시 유예`);
      else if (level === 'slow') report.notes.push(`채널 ${channel.id} Meta 사용량(${pct}) 감속 모드(회차당 ${cap}건)`);
    };
    // 연속 SNS 쓰기(답글 · 삭제) 사이 안전 간격 — 두 번째 쓰기부터 replyDelayMs(기본 1초, slow 시 2배) 쉰다(12-09)
    const 쓰기간격 = async (channel = null) => {
      // GB3: Meta(Instagram · Facebook)만 설정값을 그대로 쓰고, Threads · YouTube 등과 플랫폼 불명은 최소 1.5초 간격을 지킨다(basePerRun · basePerHour 보수 분기와 같음).
      const rawMs = Number(cfg.replyDelayMs ?? 1000);
      const isMetaThrottled = channel?.platform === 'instagram' || channel?.platform === 'facebook';
      const baseMs = isMetaThrottled ? rawMs : (rawMs > 0 ? Math.max(rawMs, 1500) : 0);
      const ms = channel?.throttleLevel === 'slow' ? baseMs * 2 : baseMs;
      if (쓰기수 > 0 && Number.isFinite(ms) && ms > 0) await sleep(ms);
      쓰기수 += 1;
    };
    const 이름후보항목만들기 = (row, g, existingId = null) => {
      if (!g?.nameCandidate) return null;
      const reqId = 이름요청키발급(state, existingId);
      const rawTs = Date.parse(row.remoteCreatedAt || row.createdAt || '');
      return {
        keyHash: reqId,
        date: 서울날(Number.isFinite(rawTs) ? rawTs : nowFn()),
        이름: g.nameCandidate.이름,
        한글: g.nameCandidate.한글,
        음절: g.nameCandidate.음절,
        ...(g.nameCandidate.언어 && g.nameCandidate.언어 !== 'mn' ? { 언어: g.nameCandidate.언어 } : {}),
        recordedAt: new Date(nowFn()).toISOString(),
      };
    };
    /** 메모리 상의 state.nameQueue에 바로 얹는다 — 직후 기록()의 단일 원자 쓰기로 함께 저장된다(중단 유실 방지) */
    const 이름후보준비 = (entry, row, g) => {
      if (dry || !g?.nameCandidate) return null;
      const item = 이름후보항목만들기(row, g, entry?.nameRequestId || entry?.pendingNameCandidate?.keyHash);
      if (!item) return null;
      if (!state.nameQueue[item.keyHash]) state.nameQueue[item.keyHash] = item;
      return item.keyHash;
    };

    const 기록 = (key, row, persona, fields, pre) => {
      const prev = state.items[key] || {};
      // 앞 회차의 규칙 출처와 시도 ID를 새 모델 답장이나 이관에 물려주지 않는다.
      state.items[key] = { ...prev, key, inboxId: row.id, channelId: row.channelId, externalId: row.externalId,
        lang: row.lang ?? row.language ?? null, platform: row.platform, revision: row.triageRevision ?? row.revision ?? 0,
        source: fields.source, attemptId: fields.attemptId, triageRevision: row.triageRevision, reason: fields.reason,
        threadTargetId: row.threadTargetId || row.rootExternalId || prev.threadTargetId || row.parentExternalId || row.externalId, parentExternalId: row.parentExternalId || null,
        authorKey: authorKeyOf(row), personaId: persona?.id || null, model: 댓글규칙인가(fields) ? 'deterministic:' + fields.source : 생성.MODEL,
        promptVersion: doc.promptVersion, decidedAt: new Date(nowFn()).toISOString(),
        ...fields };
      저장();
      // 수신함 저장과 알림이 모두 미결이면 이관이 확정된 시점에만 포집한다.
      if (opts.mode === 'run' && !fields.needsTriageRetry) 포집댓글결과(key, row, persona, fields, deps.outcomeSpoolDir, 자문옵션);
      if (!dry && prev.status !== fields.status && 포집상태.has(fields.status)) {
        포집댓글판정(key, row, persona, fields, pre, deps.learningSpoolDir);
      }
      return state.items[key];
    };
    const 최근답글 = (channelId) => Object.values(state.items)
      .filter((it) => it.channelId === channelId && it.replyText && ['sent', 'hold'].includes(it.status))
      .sort((a, b) => String(b.decidedAt).localeCompare(String(a.decidedAt))).slice(0, cfg.recentRepliesWindow || 20).map((it) => it.replyText);
    const 낱말계정 = (channel, row) => ({ key: channel.accountId, platform: channel.platform, handle: channel.handle, url: channel.url || channel.accountUrl, pageId: row.sourceAccountId });
    const 키워드들 = (row, channel, persona) => {
      const s = new Set(검증.dmKeywordsFor(row, dmIndex));
      for (const id of [channel.accountId, ...(persona?.match?.accountIds || [])].filter(Boolean)) for (const k of dmIndex.keywordsByAccount?.get(id) || []) s.add(k);
      // 작업실 채널은 제 id를 쓰므로, 댓글을 거를 때와 같은 채널 정보로도 계정 낱말을 찾는다.
      for (const k of 검증.accountWordsFor(dmIndex, 낱말계정(channel, row))) s.add(k);
      return [...s];
    };
    // extra: 에스컬레이션 후속 추천 답장은 { skipSystem1Triage: true }로 같은 댓글의 선트리아지를 다시 부르지 않는다.
    const 생성인자 = (persona, row, channel, extra = {}) => ({
      persona, comment: { text: row.text, author: row.author, createdAt: row.createdAt }, post: { url: row.post?.url || '', title: row.post?.title || '', text: row.post?.text || '' },
      recentReplies: 최근답글(row.channelId), dmKeywords: 키워드들(row, channel, persona), allowedLanguages: doc.autoAllowedLanguages, config: cfg,
      callClaudeImpl: deps.callClaudeImpl, keyOptions: deps.keyOptions, isNamePost: 이름게시물인가(row, rows, 이름게시물캐시),
      system1TriageImpl: typeof deps.system1TriageImpl === 'function' ? deps.system1TriageImpl : null, ...extra,
    });
    const 생성하기 = async (persona, row, channel, extra = {}) => {
      생성수 += 1;
      return 생성.generateReply(생성인자(persona, row, channel, extra));
    };
    // 키 소진 회차의 System 1 위험 선트리아지(설정 enableSystem1Triage 또는 deps.system1TriageImpl일 때만).
    // Claude는 부르지 않는다(소진 오류를 바로 던지는 호출을 넘긴다) — 생성 예산도 쓰지 않고, 위험으로 판정된 댓글만 사람에게 올린다.
    const 선트리아지켜짐 = cfg.enableSystem1Triage === true || typeof deps.system1TriageImpl === 'function';
    const 소진호출 = () => { throw Object.assign(new Error('클로드 키 모두 소진(이번 회차)'), { code: '클로드키_모두소진' }); };
    const 키소진선트리아지 = async (persona, row, channel) => {
      if (!선트리아지켜짐) return null;
      try {
        const g = await 생성.generateReply(생성인자(persona, row, channel, { callClaudeImpl: 소진호출 }));
        return g?.action === 'escalate' ? g : null;
      } catch { return null; }
    };
    // 분류 메타(autoTriage)는 초안이 없거나 사람이 쓴 초안이 있어도 남긴다 — 사람이 수신함에서 왜 넘어왔는지 바로 본다.
    const 분류 = (state, persona, d = {}) => ({ state, reasonKo: d.reasonKo || d.reason || '', commentKo: d.commentKo || '', category: d.category || '', personaId: persona?.id || '' });
    const 초안저장 = async (row, draft, triage = null) => {
      if (!draft && !triage) return { saved: false, reason: 'empty_draft' };
      try { return await 워크.saveEscalationOrHoldDraft(client, row.id, draft, { knownRevision: row.revision, autoTriage: triage }); } catch (e) { return { saved: false, reason: e.code || 'error' }; }
    };
    // hold 기록 — 초안 저장이 일시 실패면 종결 hold 대신 failed로 남겨 다음 회차에 다시 한다(GC8)
    const 보류 = (key, row, persona, entry, saved, fields) => {
      const 항목 = { key, inboxId: row.id, channelId: row.channelId, personaId: persona?.id || null };
      if (초안일시실패(saved)) {
        기록(key, row, persona, { status: 'failed', reason: `draft_save_failed:${saved?.reason || 'error'}`, holdReason: fields.reason, failures: (entry?.failures || 0) + 1 });
        report.items.push({ ...항목, action: 'error', reason: 'draft_save_failed' }); 세기('error');
        return;
      }
      기록(key, row, persona, { status: 'hold', draftSaved: saved?.saved === true, ...fields });
      report.items.push({ ...항목, action: 'hold', reason: fields.reason }); 세기('hold');
    };
    const 에스컬레이션 = async (key, row, persona, channel, decision, pre) => {
      let d = decision;
      let source = pre?.action === 'escalate' ? 'rule' : 'model';
      // 사전 분류에서 잡힌 건은 번역 · 추천 답장을 한 번 받아 붙인다(실패해도 사람에게는 넘긴다). 결과로 게시하지는 않는다.
      if (!d.suggestedReply && !키소진 && 생성수 < cfg.maxGenerationsPerRun) {
        source = 'model';
        const g = await 생성하기(persona, row, channel, { skipSystem1Triage: true });
        if (g && g.keysExhausted) 키소진 = true;
        d = { ...d, commentKo: g.commentKo || d.commentKo, suggestedReply: g.action === 'error' ? '' : (g.suggestedReply || g.replyText || '') };
        // 추천 답장만 얻으려 부른 것이다 — 정상 답글의 까닭이 원래 에스컬레이션 사유를 덮지 않는다(12-10).
        // translated_*는 모델이 정상 답글이라 했는데 우리 낱말 규칙이 올린 것이라 모델의 까닭을 쓰지 않는다.
        const 모델사유 = g.action === 'escalate' && !String(g.reason || '').startsWith('translated_') ? g.reasonKo : '';
        // 낱말 검사로 범주가 합쳐져 올라갔을 뿐 모델이 다른 범주(business_inquiry)를 설명한 사유는 어느 쪽 카드에도 쓰지 않는다
        const 범주맞는사유 = g.modelCategory === undefined || g.modelCategory === g.category ? 모델사유 : '';
        const 격상 = g.action !== 'error' && d.urgent !== true && (g.urgent === true || 검증.URGENT_CATEGORIES.has(g.category));
        // 모델이 최종 범주와 다른 범주(minor_safety 건에 business_inquiry)를 판단하고 쓴 추천 답장은 그 상황에 맞지 않는다 — 저장하지 않는다(r3 GA6 · GA13)
        const 최종범주 = 격상 ? (g.category || d.category) : d.category;
        const 모델범주 = g.modelCategory && g.modelCategory !== 'none' ? g.modelCategory : (g.category || '');
        // 긴급이든 아니든 에스컬레이션 행은 모델이 최종 범주와 같은 위험으로 직접 escalate한 추천만 남긴다 — reply/none의 일반 답글 초안을 카드에 싣지 않는다(r4 GA2 · GA4 · GA5, r5 GA1 · GA2)
        const 같은범주추천 = g.action === 'escalate' && (모델범주 === 최종범주 || ((!모델범주 || 모델범주 === 'none') && g.reason === 'model_escalate' && 최종범주 === 'uncertain'));
        if (!같은범주추천) d = { ...d, suggestedReply: '' };
        // 후속 분류가 더 높은 위험(긴급)이면 격상하고, 카드의 사유도 격상된 위험에 맞춘다(GC7 · 12-10 GA11)
        if (격상) d = { ...d, urgent: true, category: g.category || d.category, reasonKo: 범주맞는사유 || g.reason || d.reasonKo };
        // 격상하지 않았으면 원래 사유를 지킨다 — 같은 범주이고 원래 사유가 비었을 때만 모델 사유로 채운다(r3 GA6: minor_safety 카드에 business_inquiry 사유 금지)
        else d = { ...d, reasonKo: d.reasonKo || (g.category === d.category ? 범주맞는사유 : '') || d.reason };
      }
      const triage = 분류('needs_human', persona, d);
      const draft = await 초안저장(row, d.suggestedReply, triage);
      // 초안도 분류 메타도 못 남긴 일시 실패(conflict · error)는 표시해 둔다 — 카드까지 하루 상한에 막히면 다음 회차에 다시 분류하고(GC7),
      // 카드가 갔으면 다음 회차 시작 때 저장만 다시 한다(GA20). 그때 쓸 추천 답장 · 분류 메타 · 처음 본 revision을 원장에 같이 남긴다.
      const needsTriageRetry = draft.saved !== true && draft.triageSaved !== true && 초안일시실패(draft);
      const 복구자료 = needsTriageRetry ? { suggestedReply: String(d.suggestedReply || ''), triage, triageRevision: row.triageRevision ?? row.revision, triageAttempts: 0 } : {};
      기록(key, row, persona, { status: 'escalated', source, category: d.category, urgent: d.urgent === true, reason: d.reason, draftSaved: draft.saved === true, needsTriageRetry, ...복구자료,
        cardState: 'card_pending', card: { text: 카드글({ persona, channel, row, decision: d }), silent: d.urgent !== true } }, pre);
      세기('escalated');
    };

    /**
     * 스팸 · 광고 처리(12-08). 실제 삭제는 --실행 · 킬 스위치 켬 · 서버 canDelete가 false 아님 · 채널 시간당 삭제 한도(기본 30) 안일 때만.
     * 그 밖(초안 모드 · 꺼짐 · 삭제 권한 없음)과 확신이 모자란 모델 판정(suspectOnly)은 지우지 않고 광고 의심(spam_suspect)으로 사람에게 남긴다(텔레그램 0).
     * 삭제 한도를 넘으면 원장에 적지 않고 미뤄 다음 회차에 다시 본다. 보호 거절(자기 댓글 · 이미 답함)은 ignored로 끝내 다시 하지 않는다.
     */
    const 스팸처리 = async (key, row, persona, entry, info, 보고, suspectOnly = false) => {
      const ch = state.channels[row.channelId] || (state.channels[row.channelId] = 빈채널());
      // 옛 삭제 요청의 spamSource만으로는 외국어 모델 검사 여부를 알 수 없다.
      const 이어삭제 = ['deleting', 'deleting_unknown'].includes(entry?.status);
      const source = 이어삭제 && entry.source !== info.source ? undefined : info.source;
      const 까닭 = String(info.reasonKo || '').trim() || '스팸·광고 댓글 삭제';
      const 의심 = async (why) => {
        const saved = await 초안저장(row, '', 분류('spam_suspect', persona, { reasonKo: info.reasonKo || '광고·스팸 의심 — 사람 확인 필요', commentKo: info.commentKo || '', category: 'spam_ad' }));
        보류(key, row, persona, entry, saved, { source, reason: 'spam_suspect', holdWhy: why, spamType: info.spamType || null, spamSource: info.source || null });
      };
      if (suspectOnly) return 의심('low_confidence');
      // GE7 — 응답이 끊긴(unknown) 삭제는 서버의 정착 대기(10분) 동안 다시 묻지 않는다(서버가 canDelete:false를 내려줘도 spam_suspect로 덮지 않는다). 그 뒤에는 같은 요청 키로만 읽기 재확인한다.
      const 결과모름 = entry?.status === 'deleting_unknown';
      if (결과모름) {
        if (row.deleted === true) {
          기록(key, row, persona, { status: 'spam_deleted', source, reason: entry.reason || 'spam', spamType: entry.spamType || null, spamSource: entry.spamSource || null, deleteOutcome: 'already_deleted', attemptId: entry.attemptId || null, deletedAt: new Date(nowFn()).toISOString() });
          보고('spam_deleted', 'already_deleted'); return;
        }
        if (opts.mode !== 'run') { 보고('defer', 'delete_unknown_wait'); return; }
        // GE1 · GA3 — deleting_unknown은 전용 읽기 확인 경로(/moderation/recheck)로만 조회한다(새 DELETE 불가 · 구판 404).
        // 그래서 킬 스위치(SYNK_SNS_SPAM_DELETE=off)나 페르소나 잠금 상태에서도 10분 뒤 답장 차단을 안전하게 해제할 수 있다.
        const at = Date.parse(entry.unknownAt || '');
        if (!Number.isFinite(at) || now - at < 삭제정착대기) { 보고('defer', 'delete_unknown_wait'); return; }
      } else if (opts.mode !== 'run' || !스팸삭제켬 || !persona?.autoEnabled || row.replyPermission?.canDelete === false) {
        // GE5 — 자동 처리가 꺼진(hold_only · autoEnabled false) 페르소나는 스팸도 지우지 않고 사람에게 남긴다
        return 의심(opts.mode !== 'run' ? 'shadow_draft' : !스팸삭제켬 ? 'spam_delete_off' : !persona?.autoEnabled ? 'auto_disabled' : 'cannot_delete');
      }
      if (ch.pausedUntil && Date.parse(ch.pausedUntil) > now) { 보고('defer', 'channel_paused'); return; }
      const liveChannel = chanById.get(row.channelId);
      if (opts.mode === 'run' && liveChannel?.throttleLevel === 'pause') { 쓰로틀메모(liveChannel, 'pause'); 보고('defer', 'meta_usage_throttled'); return; }
      // 이번 회차에 삭제 제한이나 공용 Meta 속도 제한(429 · 쿨다운)이 걸린 채널은 더 지우지 않고 미룬다 — 답글 전용 로컬 예산(150/시간)은 스팸 삭제를 막지 않는다(GC13 · GB1 · GC4)
      if (삭제일시중지채널.has(row.channelId) || 공용속도제한채널.has(row.channelId)) { 보고('defer', 'spam_delete_rate_limited'); return; }
      // 지난 회차가 삭제 요청 중(deleting)에 끊겼거나 결과를 모르면(deleting_unknown) 같은 요청 키로 다시 물어 서버 원장의 결과를 받는다
      const 이어묻기 = 이어삭제 && typeof entry.attemptId === 'string' && entry.attemptId ? entry.attemptId : null;
      // GC4 — 이어묻기라도 그때 산입한 시각이 지금 시간창(ch.deletedAt)에 남아 있을 때만 한도 검사를 건너뛴다.
      // 1시간이 지나 산입 기록이 정리됐으면 한도를 새로 보고 다시 산입한다(31번째 삭제 방지).
      // GE7 — 결과모름(deleting_unknown)의 같은 키 재조회는 새 DELETE가 아니라 서버의 읽기 전용 확인이다 — 한도에 다시 넣지 않는다.
      const 이미이번시간산입 = Boolean(이어묻기 && (결과모름 || (entry.deleteLimitCountedAt && Number.isFinite(Date.parse(entry.deleteLimitCountedAt)) && now - Date.parse(entry.deleteLimitCountedAt) < 시간 && (ch.deletedAt || []).includes(entry.deleteLimitCountedAt))));
      if (!이미이번시간산입 && (ch.deletedAt || []).length >= (cfg.perChannelDeletePerHour || 30)) { 보고('defer', 'spam_delete_limit'); return; }
      await 쓰기간격(liveChannel);
      // GB4 — 실제 삭제 호출 직전에 한도(ch.deletedAt)에 먼저 넣고 원장에 deleting을 원자 저장한다. 응답이 끊기거나 프로세스가 멈춰도
      // 이 삭제는 시간당 한도에 남는다(31번째 삭제 방지). 원격에 나가지 않은 것이 확실한 거절(보호 · 사전 4xx)만 되돌린다.
      let 산입시각 = null;
      const 산입되돌리기 = () => {
        if (!산입시각) return;
        const i = (ch.deletedAt || []).lastIndexOf(산입시각);
        if (i >= 0) ch.deletedAt = [...ch.deletedAt.slice(0, i), ...ch.deletedAt.slice(i + 1)];
        산입시각 = null;
      };
      const r = await 워크.deleteSpamSafely(client, row, {
        reason: 까닭,
        ...(이어묻기 ? { idempotencyKey: 이어묻기 } : {}),
        ...(결과모름 ? { recheckOnly: true } : {}),
        onBeforeDelete: async ({ attemptId }) => {
          if (!이미이번시간산입) { 산입시각 = new Date(nowFn()).toISOString(); ch.deletedAt = [...(ch.deletedAt || []), 산입시각]; }
          // 결과모름 재조회는 deleting_unknown 상태(unknownAt · recheckAttempts)를 그대로 두고 저장하지 않는다 — 끊겨도 다음 회차가 같은 키로 다시 묻는다
          if (결과모름) return null;
          기록(key, row, persona, { status: 'deleting', source, attemptId, countedInDeleteLimit: true, ...(산입시각 ? { deleteLimitCountedAt: 산입시각 } : {}), reason: info.reason || 'spam', spamType: info.spamType || null, spamSource: info.source || null, failures: entry?.failures || 0 });
          return null;
        },
      });
      const iso = new Date(nowFn()).toISOString();
      쓰로틀갱신(liveChannel, r.metaThrottle);
      if (r.outcome === 'deleted' || r.outcome === 'already_deleted') {
        // 이미 지워져 있던 건(원격 404)은 삭제 호출이 없었다 — 한도에는 실제로 지운 것만 센다
        if (r.outcome === 'already_deleted') 산입되돌리기();
        기록(key, row, persona, { status: 'spam_deleted', source, reason: info.reason || 'spam', spamType: info.spamType || null, spamSource: info.source || null, deleteOutcome: r.outcome, attemptId: r.attemptId || null, deletedAt: r.deletedAt || iso });
        보고('spam_deleted', info.reason || info.spamType || 'spam'); return;
      }
      if (r.outcome === 'protected') {
        산입되돌리기();
        기록(key, row, persona, { status: 'ignored', source, reason: `delete_protected:${r.errorCode || 'PROTECTED'}`, spamType: info.spamType || null });
        보고('ignore', `delete_protected:${r.errorCode || 'PROTECTED'}`); return;
      }
      // 원격에 나가지 않은 것이 확실한 거절(사전 4xx · 삭제 경로 없음)만 한도에서 뺀다. unknown · 서버가 받은 뒤의 실패는 한도에 남긴다.
      if (r.preAttempt === true) 산입되돌리기();
      // GB1 — 회차 도중 Meta 실시간 사용량이 80%를 넘어 차단(META_USAGE_THROTTLED)되면 이 채널을 즉시 유예로 전환하고 실패로 세지 않는다
      if (r.outcome === 'failed' && r.errorCode === 'META_USAGE_THROTTLED') {
        if (liveChannel) { liveChannel.throttleLevel = 'pause'; 쓰로틀메모(liveChannel, 'pause'); }
        산입되돌리기();
        if (entry) state.items[key] = entry; else delete state.items[key];
        저장();
        보고('defer', 'meta_usage_throttled'); return;
      }
      // GC13 — 삭제 API 속도 제한(429)이면 이번 회차의 이 채널 삭제를 멈추고, 임시 deleting 원장을 되돌려 실패로 세지 않고 미룬다
      if (r.outcome === 'failed' && (r.httpStatus === 429 || /RATE_LIMIT|DAILY_LIMIT|HTTP_429/.test(String(r.errorCode || '')))) {
        삭제일시중지채널.add(row.channelId);
        산입되돌리기();
        if (entry) state.items[key] = entry; else delete state.items[key];
        저장();
        보고('defer', r.errorCode || 'spam_delete_rate_limited'); return;
      }
      // GA1 — deleting_unknown 재확인 경로가 아직 없는 구판 서버(404 / DELETE_RECHECK_UNSUPPORTED)에서는 deleting_unknown 원장을 덮지 않고 미룬다
      if (결과모름 && r.outcome === 'failed' && (r.httpStatus === 404 || r.errorCode === 'DELETE_RECHECK_UNSUPPORTED')) {
        보고('defer', 'delete_recheck_unsupported'); return;
      }
      // 구판 서버(삭제 경로 없음 404) · 삭제 미지원 플랫폼(Threads 등)은 지우지 않고 사람에게 남긴다
      if (r.outcome === 'failed' && (r.httpStatus === 404 || r.errorCode === 'UNSUPPORTED_PLATFORM')) return 의심('delete_unsupported');
      // GE7 — 결과를 모르면(응답 끊김 · 서버 unknown) 실패로 세지 않고 deleting_unknown으로 같은 요청 키를 남긴다. 다음 회차는 10분 정착 대기 뒤
      // 같은 키로만 다시 물어(새 DELETE · 한도 산입 없음) 서버의 already_deleted · DELETE_NOT_APPLIED 확정을 받는다. 재확인 상한에 닿으면 종결.
      if (r.outcome === 'unknown') {
        const recheckAttempts = (entry?.recheckAttempts || 0) + (이어묻기 ? 1 : 0);
        const 상한 = 결과모름 && recheckAttempts >= 재확인상한;
        기록(key, row, persona, { status: 상한 ? 'deleting_unknown_unresolved' : 'deleting_unknown', source, reason: info.reason || entry?.reason || 'spam', errorCode: r.errorCode || null,
          spamType: info.spamType || entry?.spamType || null, spamSource: info.source || entry?.spamSource || null, attemptId: r.attemptId || 이어묻기 || null,
          unknownAt: (결과모름 && entry?.unknownAt) || iso, recheckAttempts, deleteLimitCountedAt: 산입시각 || entry?.deleteLimitCountedAt || null, failures: entry?.failures || 0,
          ...(상한 ? { unresolvedAt: iso } : {}) });
        보고(상한 ? 'failed' : 'defer', 상한 ? 'delete_unknown_unresolved' : 'delete_unknown'); return;
      }
      기록(key, row, persona, { status: 'failed', source, reason: `spam_delete_${r.outcome}`, errorCode: r.errorCode || null, spamType: info.spamType || null, attemptId: r.attemptId || null, failures: (entry?.failures || 0) + 1 });
      보고('failed', r.errorCode || `spam_delete_${r.outcome}`);
    };

    const 한도산입 = (ch, authorKey, channelId, iso) => {
      ch.sentAt = [...(ch.sentAt || []), iso];
      if (authorKey) state.authors[authorKey] = [...(state.authors[authorKey] || []), iso];
      이번채널.set(channelId, (이번채널.get(channelId) || 0) + 1);
    };

    const 늦은허락들 = new Map(opts.mode === 'draft' ? [] : channels.map((c) => [c.id, 늦은이름답글허락(cfg, c, state, now)]));
    const 늦은답글수 = new Map();
    // 묵은 이름 답글이 스스로 멈추면 까닭을 한 번 알린다. 다시 열지는 유호님이 정하신다(12-25)
    for (const [channelId, 늦은] of opts.mode === 'run' ? 늦은허락들 : []) for (const { 표, 까닭, 글, 주소 } of 늦은?.멈춤 || []) {
      if (state.alerts.lateNameStopped?.[표]) continue;
      const 답한수 = Object.values(state.items).filter((it) => it.channelId === channelId && it.status === 'sent' && it.lateNameReplyAt && (!글 || it.lateNamePost === 글)).length;
      const 글귀 = `${chanById.get(channelId)?.name || channelId}의 묵은 이름 댓글 답글을 멈췄어요. ${까닭}. 지금까지 ${답한수}건에 답했어요.`;
      report.notes.push(글귀);
      let r;
      try { r = await notify(`[SNS 댓글 자동 답글] ${글귀} 새 댓글에는 하던 대로 답해요. 다시 시작할지 정해 주세요.${주소 ? `\n${주소}` : ''}`, { silent: true }); } catch { r = null; }
      if (r?.ok) { state.alerts.lateNameStopped = { ...(state.alerts.lateNameStopped || {}), [표]: new Date(nowFn()).toISOString() }; 저장(); }
    }

    for (const row of rows) {
      const key = keyOf(row);
      const entry = state.items[key];
      const channel = chanById.get(row.channelId);
      const persona = 페르소나.resolvePersona(channel, doc);
      const 보고 = (action, reason) => { report.items.push({ key, inboxId: row.id, channelId: row.channelId, personaId: persona?.id || null, action, reason }); 세기(action); };
      const 끝난댓글 = Boolean(entry && (종결.has(entry.status) || (entry.status === 'failed' && (entry.failures || 0) >= 실패재시도상한)));
      // 늦게라도 답하기로 한 묵은 이름 댓글은 새 댓글을 다 본 뒤(창 밖 정렬) 회차 몫만큼만 한 번 더 연다(12-25)
      const 늦은허락 = 끝난댓글 ? 늦은허락들.get(row.channelId) : null;
      const 늦은답글 = 늦은이름답글대상(row, entry, 늦은허락) && (늦은답글수.get(row.channelId) || 0) < 늦은허락.perRun;
      if (끝난댓글 && !늦은답글) { 보고('already_processed', entry.status); continue; }
      if (!persona) { 보고('skip', 'no_persona'); continue; }
      const child = row.parentExternalId ? 대댓글자격(row, { rows, state, channel, doc }) : null;
      const threadContext = child?.ok ? child.threadContext : null;
      if (child?.threadTargetId) row.threadTargetId = child.threadTargetId;
      const strippedText = child?.ok ? child.strippedText : undefined;
      const 답장검사 = g => child?.ok ? 대댓글답장검사(g, row, {
        persona, config: cfg, recentReplies: 최근답글(row.channelId), dmKeywords: 키워드들(row, channel, persona),
      }) : g;
      const pre = 검증.preFilterComment(row, { allowChildReply: child?.ok === true, channelHandles: [channel.handle, channel.name].filter(Boolean), officialHandles: doc.officialHandles || [], dmIndex, account: 낱말계정(channel, row), ledgerEntry: 늦은답글 ? null : entry, now, maxAgeHours: 늦은답글 ? 24 * 365 : opts.hours, allowedLinks: persona.allowedLinks || [] });
      if (pre.reason === 'nested_reply' && child?.reason) {
        pre.reason = child.reason;
        if (child.reason === 'empty_mention_only') pre.action = 'ignore';
      }
      // 묵은 댓글에는 이름 답글만 단다. 위험, 스팸, 이름이 아닌 댓글은 다시 분류하지 않고 끝난 상태 그대로 둔다
      if (늦은답글 && (pre.action !== 'candidate' || !이름답글시도({ persona, channel, row, rows, strippedText, 한국이름캐시, config: cfg, 이름게시물: 이름게시물인가(row, rows, 이름게시물캐시), 게시물캐시: 이름게시물캐시 }))) { 보고('already_processed', entry.status); continue; }
      if (dry) { 보고(pre.action, pre.reason); continue; }
      // GE7 — 결과를 모르는 삭제(deleting_unknown)는 다시 분류하지 않고 같은 요청 키 재조회(10분 정착 대기 뒤)로만 이어 간다
      if (entry?.status === 'deleting_unknown') {
        await 스팸처리(key, row, persona, entry, { reason: entry.reason || 'spam', spamType: entry.spamType || null, reasonKo: entry.reasonKo || '', source: entry.spamSource }, 보고);
        continue;
      }

      if (pre.action === 'hold_truncated') {
        const saved = await 초안저장(row, '', 분류('hold', persona, { reason: 'content_truncated', reasonKo: '원댓글이 길어 일부만 수집돼 자동으로 삭제하거나 답장하지 않고 사람 확인으로 남겼어요.' }));
        보류(key, row, persona, entry, saved, { source: 'rule', reason: 'content_truncated' });
        continue;
      }
      if (pre.action === 'delete_spam') {
        const info = { reason: pre.reason, spamType: pre.spamType, reasonKo: pre.reasonKo, source: 'rule' };
        // GE3 — 외국어 자연어 문장(주소를 뺀 3어절 이상, 순수 주소 봇 스팸 아님)은 지우기 전에 독립 번역 · 위험 판정을 받는다.
        // 「This casino ruined me. …」처럼 스팸 낱말이 든 위험 댓글을 지우지 않고 사람에게 올린다. 확인하지 못하면(예산 · 키 · 오류) 지우지 않고 미룬다(fail-closed).
        if (pre.spamType !== 'bot_spam' && 검증.hasNonHangulLetters(row.text) && 자연어문장인가(row.text)) {
          if (키소진 || 생성수 >= cfg.maxGenerationsPerRun) { 보고('defer', 'spam_translate_budget'); continue; }
          생성수 += 1;
          let t;
          try {
            t = await 생성.inspectForeignRisk({ text: row.text, callClaudeImpl: deps.callClaudeImpl, keyOptions: deps.keyOptions });
          } catch (e) {
            if (e?.code === '클로드키_모두소진') { 키소진 = true; 보고('defer', 'keys_exhausted'); } else 보고('defer', 'spam_translate_failed');
            continue;
          }
          const hardKo = t.hard || 검증.detectHardEscalation(t.commentKo);
          if (t.risk.length > 0 || hardKo) {
            const cats = [...(hardKo ? [hardKo.category] : []), ...t.risk];
            const category = cats.find((c) => 검증.URGENT_CATEGORIES.has(c)) || cats[0];
            const urgent = 검증.URGENT_CATEGORIES.has(category) || (hardKo?.category === category && hardKo.urgent === true);
            const reason = hardKo && hardKo.category === category ? `translated_${hardKo.reason}` : `translated_risk_${category}`;
            await 에스컬레이션(key, row, persona, channel, { category, urgent, reason, commentKo: t.commentKo });
            보고('escalate', reason); continue;
          }
          info.source = 'model';
          info.commentKo = t.commentKo;
        }
        await 스팸처리(key, row, persona, entry, info, 보고); continue;
      }
      if (pre.action === 'ignore') { 기록(key, row, persona, { status: 'ignored', source: 'rule', reason: pre.reason }, pre); 보고('ignore', pre.reason); continue; }
      if (pre.action === 'skip') {
        if (pre.reason === 'dm_owned') 기록(key, row, persona, { status: 'dm_owned', reason: 'dm_owned' });
        보고('skip', pre.reason); continue;
      }
      if (pre.action === 'escalate') { await 에스컬레이션(key, row, persona, channel, { category: pre.category, urgent: pre.urgent, reason: pre.reason }, pre); 보고('escalate', pre.reason); continue; }
      if (pre.action === 'hold_stale') {
        // 72시간 넘은 댓글은 자동 게시하지 않고 초안만(텔레그램 0). 무LLM 이름 초안도 회차당 묵은 초안 한도를 지킨다.
        if (묵은초안수 >= cfg.maxStaleDraftsPerRun) { 보고('defer', 'stale_budget'); continue; }
        // 무LLM 결정적 초안: 이름 요청이 먼저, 아니면 lab-mn 생일 · 날짜 읽기(12-11)
        const 규칙초안 = 이름답글시도({ persona, row, rows, strippedText, 한국이름캐시, recentReplies: 최근답글(row.channelId), dmKeywords: 키워드들(row, channel, persona), config: cfg, keyHash: keyHashOf(key), 이름게시물: 이름게시물인가(row, rows, 이름게시물캐시), 게시물캐시: 이름게시물캐시 })
          || (persona?.id === 'lab-mn' && 이름답글.자동허용언어인가(cfg, 'mn')
            ? 몽골날짜답글시도({ persona, row, rows, strippedText, 한국이름캐시, recentReplies: 최근답글(row.channelId), dmKeywords: 키워드들(row, channel, persona), config: cfg, keyHash: keyHashOf(key), 날짜게시물: 날짜게시물인가(row, rows, 날짜게시물캐시), 게시물캐시: 날짜게시물캐시 })
            : null);
        if (!규칙초안 && (키소진 || 생성수 >= cfg.maxGenerationsPerRun)) {
          // GC21 — 72시간 지난 댓글도 키 소진이면 미루기 전에 선트리아지로 고위험 댓글을 사람에게 올린다
          const 구제 = 키소진 ? await 키소진선트리아지(persona, row, channel) : null;
          if (구제) { await 에스컬레이션(key, row, persona, channel, 구제); 보고('escalate', 구제.reason); continue; }
          보고('defer', 'stale_budget'); continue;
        }
        묵은초안수 += 1;
        let g = 규칙초안 || await 생성하기(persona, row, channel, { threadContext });
        // 소진 표시는 행동(error · escalate …)과 상관없이 먼저 반영한다 — 에스컬레이션 안에서 생성을 다시 부르지 않게(GA18)
        if (g && g.keysExhausted) 키소진 = true;
        if (g.action === 'error' && g.keysExhausted) { 보고('defer', 'keys_exhausted'); continue; }
        if (g.action === 'error') { 기록(key, row, persona, { status: 'failed', reason: g.reason, failures: (entry?.failures || 0) + 1 }); 보고('error', g.reason); continue; }
        // 오래된 댓글이라도 후속 분류가 위험이면 사람에게 넘긴다
        if (g.action === 'escalate') { await 에스컬레이션(key, row, persona, channel, g); 보고('escalate', g.reason); continue; }
        if (g.action === 'delete_spam' || g.reason === 'spam_suspect') { await 스팸처리(key, row, persona, entry, { ...g, source: 'model' }, 보고, g.action !== 'delete_spam'); continue; }
        const draftText = g.replyText || g.suggestedReply || '';
        if (child?.ok && draftText) g = 답장검사({ ...g, replyText: draftText });
        const reason = g.reason === 'child_reply_quality' ? g.reason : 'older_than_window';
        const replyText = g.replyText || draftText;
        const saved = await 초안저장(row, replyText, 분류('hold', persona, { ...g, reason,
          reasonKo: reason === 'child_reply_quality' ? '작성자 표시를 포함한 답장 문구를 확인해 주세요.' : '72시간이 지난 댓글이라 자동으로 올리지 않고 초안만 남겼어요.' }));
        보류(key, row, persona, entry, saved, { reason, replyText, category: g.category || null,
          ...(g.issues ? { issues: g.issues } : {}), ...(규칙초안 ? { source: g.source, model: 이름모델(g) } : {}) });
        continue;
      }

      // candidate
      const ch = state.channels[row.channelId] || (state.channels[row.channelId] = 빈채널());
      if (ch.pausedUntil && Date.parse(ch.pausedUntil) > now) { if (늦은답글) 늦은답글수.set(row.channelId, Infinity); 보고('defer', 'channel_paused'); continue; }
      const authorKey = authorKeyOf(row);
      let 작성자한도 = false;
      let 채널한도 = null;
      if (opts.mode === 'run') {
        // GB3 · CB6: 높은 한도(20/150)는 Meta(Instagram · Facebook)만. Threads · YouTube는 10건/회 · 60건/시간 상한을 넘지 않는다.
        const isMetaThrottled = row.platform === 'instagram' || row.platform === 'facebook';
        const rawPerRun = Number.isFinite(Number(cfg.perRunPerChannel)) ? Number(cfg.perRunPerChannel) : 20;
        // 플랫폼마다 더 낮게 묶을 한도는 정본 JSON의 platformLimits에 적는다(12-25). 페이스북은 여섯 시간에 748건쯤 답한 직후 페이지 활동이 두 번 막혔다.
        const 플랫폼한도 = cfg.platformLimits?.[row.platform];
        const basePerRun = 낮은한도(isMetaThrottled ? rawPerRun : Math.min(rawPerRun, 10), 플랫폼한도?.perRunPerChannel);
        const rawPerHour = Number.isFinite(Number(cfg.perChannelPerHour)) ? Number(cfg.perChannelPerHour) : 150;
        const basePerHour = 낮은한도(isMetaThrottled ? rawPerHour : Math.min(rawPerHour, 60), 플랫폼한도?.perChannelPerHour);
        const effectivePerRun = channel?.throttleLevel === 'slow'
          ? (basePerRun > 0 ? Math.max(1, Math.floor(basePerRun / 2)) : 0)
          : basePerRun;
        // GB2 · GB3: pause 상태에서도 위험 댓글 분류 · 에스컬레이션은 멈추지 않고, 안전 답글과 스팸 삭제만 유예한다(0건 설정 보존).
        if (channel?.throttleLevel === 'pause') {
          쓰로틀메모(channel, 'pause');
          채널한도 = 'meta_usage_throttled';
        } else {
          if (channel?.throttleLevel === 'slow') 쓰로틀메모(channel, 'slow', effectivePerRun);
          if (공용속도제한채널.has(row.channelId)) 채널한도 = 'rate_limit_cooldown';
          else if (답글예산소진채널.has(row.channelId)) 채널한도 = 'local_write_budget';
          else if ((이번채널.get(row.channelId) || 0) >= effectivePerRun) 채널한도 = 'per_run_limit';
          else if ((ch.sentAt || []).length >= basePerHour) 채널한도 = 'per_hour_limit';
        }
        // 작성자 한도에 걸려도 분류는 한다 — 긴급 에스컬레이션을 막지 않고, 일반 답글만 게시 없이 hold(GC6)
        작성자한도 = Boolean(authorKey) && (state.authors[authorKey] || []).length >= cfg.perAuthorPer24h;
      }
      // lab-mn 몽골어 이름 요청은 Claude 호출 없이 결정적으로 변환한다(키 소진 · 생성 예산 무관, 품질 검사 통과 시만)
      const 이름결정 = 이름답글시도({ persona, channel, row, rows, strippedText, 한국이름캐시, recentReplies: 최근답글(row.channelId), dmKeywords: 키워드들(row, channel, persona), config: cfg, keyHash: keyHashOf(key), 이름게시물: 이름게시물인가(row, rows, 이름게시물캐시), 게시물캐시: 이름게시물캐시 });
      if (늦은답글 && !이름결정) { 보고('already_processed', entry.status); continue; }
      // lab-mn 생일 · 날짜만 적은 댓글도 Claude 없이 결정적으로 답한다(12-11). 이름 후보 큐에는 넣지 않는다.
      // 게시물 판별은 행 전체를 훑으므로 lab-mn이고 이름 답글이 없을 때만 부른다(GA6)
      const 날짜결정 = !이름결정 && persona?.id === 'lab-mn' && 이름답글.자동허용언어인가(cfg, 'mn')
        ? 몽골날짜답글시도({ persona, row, rows, strippedText, 한국이름캐시, recentReplies: 최근답글(row.channelId), dmKeywords: 키워드들(row, channel, persona), config: cfg, keyHash: keyHashOf(key), 날짜게시물: 날짜게시물인가(row, rows, 날짜게시물캐시), 게시물캐시: 날짜게시물캐시 })
        : null;
      const 규칙결정 = 이름결정 || 날짜결정;
      const 규칙정보 = 규칙결정 ? { source: 규칙결정.source, model: 이름모델(규칙결정), ...(늦은답글 ? { lateNameReplyAt: new Date(now).toISOString(), lateNamePost: 워크.postUrlKey(row.post?.url), recheckAttempts: undefined } : {}) } : {};
      // GB5 — 채널 한도(회차 · 시간)에 걸린 댓글:
      //   ① 결정적 이름 요청(위험 아님)이거나 ② 이미 한 번 분류해 안전(deferred_safe)으로 적어 둔 댓글은 Claude 없이 바로 미룬다.
      //   그 밖의 새 댓글은 생성 예산 안에서 한 번만 분류한다 — 사전 분류가 못 잡은 위험(「이 영상 제가 만든 거랑 똑같네요」)은 바로 사람에게 올리고,
      //   스팸은 삭제 한도 안에서 지우고, 일반 답글은 deferred_safe로 적어 다음 회차에 Claude를 다시 부르지 않는다.
      // GC7 — 안전 판정은 그때의 본문 · revision에만 유효하다. 편집으로 본문이 바뀌었으면 다시 분류한다.
      const 안전미룸유효 = (entry?.status === 'deferred_safe' || Boolean(entry?.deferredSafeAt)) && entry?.deferredSafeTextHash === 본문해시(row.text) && (entry?.deferredSafeRevision == null || row.revision == null || entry.deferredSafeRevision === row.revision);
      // 채널 몫이 찼으면 이번 회차에는 묵은 댓글을 더 살피지 않는다(수천 행을 다시 셈하지 않게)
      if (채널한도 && 늦은답글) 늦은답글수.set(row.channelId, Infinity);
      if (채널한도 && (규칙결정 || 안전미룸유효)) { 보고('defer', 채널한도); continue; }
      let g = 규칙결정;
      if (!g) {
        if (키소진 || 생성수 >= cfg.maxGenerationsPerRun) {
          // 키 소진으로 미루기 전에 System 1 선트리아지로 고위험 댓글만 바로 사람에게 올린다(기본 설정에서는 꺼짐).
          const 구제 = 키소진 ? await 키소진선트리아지(persona, row, channel) : null;
          if (구제) { await 에스컬레이션(key, row, persona, channel, 구제); 보고('escalate', 구제.reason); continue; }
          보고('defer', 채널한도 || (작성자한도 ? 'per_author_limit' : 키소진 ? 'keys_exhausted' : 'generation_budget')); continue;
        }
        g = await 생성하기(persona, row, channel, { threadContext });
        // 소진 표시는 행동(error · escalate …)과 상관없이 먼저 반영한다 — { action: 'escalate', keysExhausted: true }가 와도
        // 에스컬레이션 안에서 번역 · 추천 답장을 받으려고 생성을 다시 부르지 않게 한다(GA18)
        if (g && g.keysExhausted) 키소진 = true;
      }
      // 키 소진은 이 댓글 탓이 아니다 — 실패 횟수를 올리지 않고 미룬다(GC9)
      if (g.action === 'error' && g.keysExhausted) { 보고('defer', 'keys_exhausted'); continue; }
      if (g.action === 'error') {
        기록(key, row, persona, { status: 'failed', reason: g.reason, failures: (entry?.failures || 0) + 1 });
        보고('error', g.reason); continue;
      }
      if (g.action === 'skip') { 기록(key, row, persona, { status: 'ignored', reason: g.reason }); 보고('ignore', g.reason); continue; }
      if (g.action === 'escalate') { await 에스컬레이션(key, row, persona, channel, g); 보고('escalate', g.reason); continue; }
      if (g.action === 'delete_spam' || (g.action === 'hold' && g.reason === 'spam_suspect')) { await 스팸처리(key, row, persona, entry, { ...g, source: 'model' }, 보고, g.action !== 'delete_spam'); continue; }
      if (g.action === 'reply') g = 답장검사(g);
      if (g.action === 'hold') {
        const draftText = g.replyText || g.suggestedReply || '';
        const saved = await 초안저장(row, draftText, 분류('hold', persona, g));
        보류(key, row, persona, entry, saved, { reason: g.reason, replyText: draftText, issues: g.issues || null, ...규칙정보 });
        continue;
      }
      // g.action === 'reply' — 채널 한도면 hold로 끝내지 않고 미뤄 다음 회차에 자동 게시한다. 안전 판정만 원장에 남기고(답글 문구는
      // 캐시하지 않는다) 한도가 열린 회차에 정상 게시 경로로 다시 만든다(GB5).
      if (채널한도) {
        기록(key, row, persona, { status: 'deferred_safe', reason: 채널한도, deferredSafeAt: new Date(nowFn()).toISOString(), deferredSafeRevision: row.revision ?? null, deferredSafeTextHash: 본문해시(row.text), failures: entry?.failures || 0 });
        보고('defer', 채널한도); continue;
      }
      if (늦은답글 && (작성자한도 || row.replyPermission?.canReply === false || !persona.autoEnabled)) { 보고('defer', 'late_cannot_reply'); continue; }
      if (opts.mode === 'draft' || 작성자한도 || row.replyPermission?.canReply === false || !persona.autoEnabled) {
        const why = opts.mode === 'draft' ? 'shadow_draft' : 작성자한도 ? 'per_author_limit' : row.replyPermission?.canReply === false ? 'cannot_reply' : 'auto_disabled';
        const saved = await 초안저장(row, g.replyText, 분류('hold', persona, { ...g, reason: why, reasonKo: '' }));
        let nameRequestId;
        if (이름결정 && why === 'shadow_draft' && !초안일시실패(saved)) { nameRequestId = 이름후보준비(entry, row, g); 세기('name_auto_drafted'); }
        보류(key, row, persona, entry, saved, { reason: why, replyText: g.replyText, ...규칙정보, ...(nameRequestId ? { nameRequestId } : {}) });
        continue;
      }
      // 생성하는 동안(GC5) · preview를 기다리는 동안(GA19) 창(기본 72시간)을 넘겼으면 보내지 않고 초안만
      const 댓글시각 = Date.parse(row.createdAt || '');
      const 마감시각 = 늦은답글 ? nowFn() + 늦은답글마감 : 댓글시각 + opts.hours * 시간;
      const 창넘김 = () => !Number.isFinite(마감시각) || nowFn() > 마감시각;
      const 창넘김보류 = async () => {
        const saved = await 초안저장(row, g.replyText, 분류('hold', persona, { ...g, reason: 'older_than_window', reasonKo: '답글을 만드는 동안 72시간이 지나 자동으로 올리지 않고 초안만 남겼어요.' }));
        보류(key, row, persona, entry, saved, { reason: 'older_than_window', replyText: g.replyText, ...규칙정보 });
      };
      if (창넘김()) { await 창넘김보류(); continue; }
      const 보류이름후보 = 이름결정 ? 이름후보항목만들기(row, g, entry?.nameRequestId || entry?.pendingNameCandidate?.keyHash) : null;
      if (늦은답글) 늦은답글수.set(row.channelId, (늦은답글수.get(row.channelId) || 0) + 1);
      await 쓰기간격(channel);
      const sendResult = await 워크.sendReplySafely(client, row, g.replyText, {
        autoTriage: 분류('auto_replied', persona, { ...g, reasonKo: '' }),
        // 서버가 검증하는 동안에도 창 마감을 지키도록 마감 시각을 넘긴다 — 넘기면 409 REPLY_WINDOW_EXPIRED → older_than_window(GC6)
        deadlineAt: new Date(마감시각).toISOString(),
        onBeforeSend: async ({ attemptId }) => {
          // preview 뒤 send 직전에 창을 다시 본다 — 넘겼으면 sending을 적지 않고 멈춘다(GA19)
          if (창넘김()) return { abort: 'older_than_window' };
          기록(key, row, persona, { status: 'sending', attemptId, replyText: g.replyText, ...규칙정보, ...(이름결정 ? { pendingNameCandidate: 보류이름후보 } : {}) });
          return null;
        },
      });
      if (sendResult.outcome === 'not_sent' && sendResult.reason === 'older_than_window') {
        if (늦은답글) { state.items[key] = entry; 저장(); 보고('defer', 'late_deadline'); } else await 창넘김보류();
        continue;
      }
      쓰로틀갱신(channel, sendResult.metaThrottle);
      const iso = new Date(nowFn()).toISOString();
      // 한도 카운터와 익명 이름 후보를 메모리에서 먼저 올린 뒤 원장 항목과 함께 한 번에 원자 쓰기한다(GC9 · 중단 유실 방지)
      if (sendResult.outcome === 'sent') {
        한도산입(ch, authorKey, row.channelId, iso);
        ch.unavailableHits = [];
        let nameRequestId;
        if (이름결정) {
          const item = 보류이름후보 || 이름후보항목만들기(row, g, entry?.nameRequestId);
          if (item && !state.nameQueue[item.keyHash]) state.nameQueue[item.keyHash] = item;
          nameRequestId = item?.keyHash;
        }
        기록(key, row, persona, { status: 'sent', remoteReplyId: sendResult.remoteReplyId, attemptId: sendResult.attemptId, replyText: g.replyText, sentAt: iso, resolved: sendResult.resolved?.saved === true, countedInRateLimit: true, pendingNameCandidate: undefined, ...규칙정보, ...(nameRequestId ? { nameRequestId } : {}) });
        if (늦은답글) 세기('late_name_replied');
        if (이름결정) 세기('name_auto_replied');
        else if (날짜결정) 세기('date_auto_replied');
        보고('sent', 규칙결정 ? g.source : 'ok'); continue;
      }
      if (sendResult.outcome === 'unknown') {
        // 올라갔을 수도 있다 — 한도에 바로 넣고(GC4), recheck에서 sent로 확정돼도 다시 넣지 않는다.
        // 이름 후보는 pendingNameCandidate로 남겨 두고, sent로 확정될 때만 큐에 넣는다.
        한도산입(ch, authorKey, row.channelId, iso);
        // 결과를 모르는 시도가 끼면 COMMENT_UNAVAILABLE 「연속」이 끊긴 것이다 — 연속 3번으로 오판하지 않게 비운다(GA6)
        ch.unavailableHits = [];
        기록(key, row, persona, { status: 'unknown', attemptId: sendResult.attemptId, replyText: g.replyText, unknownAt: iso, countedInRateLimit: true, ...규칙정보, ...(이름결정 ? { pendingNameCandidate: 보류이름후보 } : {}) });
        if (이름결정) 세기('name_auto_unknown');
        보고('unknown', sendResult.reason || 'unknown'); continue;
      }
      // failed · not_sent — 정책 차단(368) · 반복 429는 채널을 24시간 쉰다
      const code = String(sendResult.errorCode || sendResult.code || sendResult.reason || '');
      if (대댓글종결코드.has(code)) {
        기록(key, row, persona, { status: 'ignored', reason: code, errorCode: code, attemptId: sendResult.attemptId || null, pendingNameCandidate: undefined, ...규칙정보 });
        보고('ignore', code); continue;
      }
      // GB1 — 회차 도중 Meta 사용량 차단(META_USAGE_THROTTLED)은 실패 · 24시간 정지가 아니라 즉시 일시 유예로 전환한다
      if (code === 'META_USAGE_THROTTLED') {
        if (channel) { channel.throttleLevel = 'pause'; 쓰로틀메모(channel, 'pause'); }
        if (entry) state.items[key] = entry; else delete state.items[key];
        저장();
        보고('defer', 'meta_usage_throttled'); continue;
      }
      const 정책 = /\b368\b|POLICY|SPAM|BLOCK/i.test(`${code} ${sendResult.message || ''}`);
      const 한도 = /RATE_LIMIT|HTTP_429/.test(code) || sendResult.httpStatus === 429 || sendResult.status === 429;
      // GB1 · GC4 · GA5 — 서버 로컬 쿨다운(retryAt)과 공용 읽기 예산(budgetScope: 'read')은 공용 제한으로, 답글 전용 쓰기 예산(150/시간)은 답글만 유예해 스팸 삭제를 막지 않는다
      if (한도 && (sendResult.localCooldown === true || sendResult.localBudgetLimit === true)) {
        if (sendResult.localCooldown === true || sendResult.budgetScope === 'read') 공용속도제한채널.add(row.channelId);
        else 답글예산소진채널.add(row.channelId);
        if (entry) state.items[key] = entry; else delete state.items[key];
        저장();
        보고('defer', (sendResult.localCooldown === true || sendResult.budgetScope === 'read') ? 'rate_limit_cooldown' : 'local_write_budget'); continue;
      }
      if (한도) {
        공용속도제한채널.add(row.channelId);
        ch.rateLimitHits = [...(ch.rateLimitHits || []), iso];
      }
      // Meta 368(정책 차단)이 COMMENT_UNAVAILABLE로 뭉쳐 올 수 있다 — 1시간 안에 연속 3번이면 정책 차단과 같이 쉰다(GC8)
      // 묵은 이름 댓글은 그사이 손님이 지웠을 수 있어 이 셈에 넣지 않는다. 잇따라 실패하면 묵은 답글만 멈추고 새 댓글 답글은 이어 간다(12-25)
      if (늦은답글) { /* 채널의 연속 실패 셈을 건드리지 않는다 */ }
      else if (/COMMENT_UNAVAILABLE/i.test(code)) ch.unavailableHits = [...(ch.unavailableHits || []).filter((t) => nowFn() - Date.parse(t) < 시간), iso];
      else ch.unavailableHits = [];
      const 연속없음 = !늦은답글 && (ch.unavailableHits || []).length >= 3;
      if (정책 || 연속없음 || (ch.rateLimitHits || []).length >= 2) {
        const 까닭 = 정책 ? '정책 차단' : 연속없음 ? 'COMMENT_UNAVAILABLE 연속' : '반복 429';
        ch.pausedUntil = new Date(now + (cfg.pauseHoursOnPolicyBlock || 24) * 시간).toISOString();
        // 쉬는 때가 끝나면 pausedUntil은 지워지므로, 막힌 적이 있는지는 따로 남긴다(묵은 이름 답글이 이것을 보고 멈춘다)
        state.channelPauses = { ...(state.channelPauses || {}), [row.channelId]: { at: iso, reason: 까닭 } };
        report.notes.push(`채널 ${row.channelId} 24시간 정지(${까닭})`);
        if (!ch.pauseNotified || Date.parse(ch.pauseNotified) < now - 24 * 시간) {
          ch.pauseNotified = iso;
          const 알림까닭 = 정책 ? '플랫폼 정책 차단' : 연속없음 ? '1시간 안에 댓글을 찾을 수 없음(COMMENT_UNAVAILABLE) 3번 연속 — 정책 차단일 수 있음' : '요청 한도 반복';
          try { await notify(`[SNS 댓글 자동 답글] ${persona.personaName} 채널을 24시간 쉬어요(${알림까닭}). 워크스페이스 수신함에서 상태를 봐 주세요.`, { silent: true }); } catch { /* 다음 회차 */ }
        }
      }
      // 올라가지 않은 것이 분명한 잠깐의 오류(요청 한도, 조회 5xx)로는 묵은 댓글의 한 번을 쓰지 않는다. 세 번째까지 다음 회차에 다시 한다(12-25 검수)
      if (늦은답글 && (한도 || (sendResult.preAttempt === true && sendResult.httpStatus >= 500)) && (entry.lateNameTries || 0) + 1 < 실패재시도상한) {
        state.items[key] = { ...entry, lateNameTries: (entry.lateNameTries || 0) + 1 };
        저장();
        보고('defer', 'late_retry'); continue;
      }
      // 묵은 답글은 한 번 실패하면 끝난 댓글이다. 결과를 모르던 댓글은 실패 횟수가 비어 있어, 그대로 두면 다음 회차에 새 댓글처럼 다시 분류된다
      const 실패수 = (entry?.failures || 0) + 1;
      기록(key, row, persona, { status: 'failed', attemptId: sendResult.attemptId || null, errorCode: code || null, replyText: g.replyText, failures: 늦은답글 ? Math.max(실패수, 실패재시도상한) : 실패수, ...규칙정보, ...(늦은답글 ? { lateNameTries: undefined } : {}) });
      보고('failed', code || 'failed');
    }

    // 드라이런은 텔레그램 · 익명 이름 내보내기를 절대 쓰지 않는다 — 원장에 남은 대기 카드 · 키 소진 알림도 건드리지 않고 끝낸다(GC2)
    if (dry) return { code: 0, report: { ...report, status: 'ok' } };

    // 익명 몽골어 이름 후보 내보내기(비차단 — 이전 실패 · 90일 정리도 지문 비교로 자동 재시도)
    이름내보내기실행();

    // 에스컬레이션 카드 — escalate만(hold는 0통). 긴급 카드(법적 · 신고 · 자해 등)를 먼저 보내고 하루 상한에 막지 않는다.
    // 하루 상한 5통은 비긴급 카드에만 걸고, 비긴급 카드를 보냈을 때만 센다(긴급 경보가 일상 슬롯을 먹지 않게).
    const 오늘 = 서울날(now);
    if (state.escalations.day !== 오늘) state.escalations = { day: 오늘, count: 0 };
    // --채널을 주면 그 채널 카드만 보낸다(GC4)
    const 대기카드 = Object.values(state.items).filter((it) => it.cardState === 'card_pending' && it.card && (!opts.channel || it.channelId === opts.channel));
    대기카드.sort((a, b) => (a.urgent === true ? 0 : 1) - (b.urgent === true ? 0 : 1));
    for (const it of 대기카드) {
      const 긴급 = it.urgent === true;
      // 재확인 종결(unknown_unresolved) 안내는 운영 알림이라 하루 상한에 막지도 세지도 않는다
      const 운영안내 = it.status === 'unknown_unresolved';
      if (!긴급 && !운영안내 && state.escalations.count >= (cfg.escalationsPerDay || 5)) {
        it.cardState = 'card_suppressed'; 세기('card_suppressed');
        // 수신함 needs_human 저장도 못 했고 카드도 막혔으면 escalated로 묻지 않는다 — 다음 회차에 다시 분류 · 저장한다(GC7)
        if (it.needsTriageRetry === true && it.status === 'escalated') {
          Object.assign(it, { status: 'failed', reason: 'triage_save_retry', failures: (it.failures || 0) + 1 });
          세기('triage_retry');
        }
        저장();
        continue;
      }
      let r;
      try { r = await notify(it.card.text, { silent: it.card.silent !== false }); } catch (e) { r = { ok: false, error: e.message }; }
      if (r?.ok) { it.cardState = 'card_sent'; it.cardSentAt = new Date(nowFn()).toISOString(); if (!긴급 && !운영안내) state.escalations.count += 1; 세기('card_sent'); } else 세기('card_failed');
      저장();
      if (opts.mode === 'run' && r?.ok && it.status === 'escalated' && it.needsTriageRetry) 재확인결과(it.key, it);
    }
    if (키소진 && state.alerts.keyExhaustedDay !== 오늘) {
      state.alerts.keyExhaustedDay = 오늘;
      try { await notify('[SNS 댓글 자동 답글] Claude 무료 크레딧 키가 모두 소진돼 답글 생성을 멈췄어요. 키가 풀리면 다음 회차부터 이어서 해요.', { silent: true }); } catch { /* 다음 날 */ }
      저장();
    }
    return { code: 0, report: { ...report, status: 'ok' } };
  } finally {
    // 그림자 자문은 잠금 안에서 끝내야 다음 회차와 겹치지 않는다. 실패해도 처리 결과는 바뀌지 않는다.
    try { await 기다리기댓글자문(); } catch { /* 통계 기록 실패는 댓글 처리와 분리한다. */ }
    잠금?.풀기?.();
    try { await 고유학습포집.flushLearningCaptures(); } catch { /* 판정 기록 실패는 댓글 처리와 분리한다. */ }
  }
}

async function main(argv = process.argv.slice(2)) {
  let opts;
  try { opts = parseArgs(argv); } catch (e) { console.error(e.message); return 2; }
  try {
    const { code, report } = await run(opts);
    if (opts.json) console.log(JSON.stringify(report, null, 2));
    else console.log(`SNS 댓글 자동 소통(${opts.mode}): ${report.status}${report.reason ? ` — ${report.reason}` : ''} ${JSON.stringify(report.counts || {})}`);
    return code;
  } catch (e) {
    console.error(`SNS 댓글 자동 소통 실패: ${String(e?.code || '')} ${String(e?.message || e).slice(0, 300)}`);
    return 1;
  }
}

if (require.main === module) main().then((code) => { process.exitCode = code; });

module.exports = { parseArgs, run, main, 포집댓글판정, 포집댓글결과, 평가댓글고유자문, 기다리기댓글자문, 원장읽기, 원장쓰기, 카드글, keyOf, keyHashOf, authorKeyOf, 대댓글자격, 이름안내답글인가, 기본상태폴더, STATE_SCHEMA, NAME_EXPORT_SCHEMA, 몽골이름문구, 몽골이름답글시도, 몽골날짜답글시도, 이름답글시도, 이름후보내보내기, 이름후보목록, 이름게시물인가, 한국이름게시물인가, 날짜게시물인가 };
