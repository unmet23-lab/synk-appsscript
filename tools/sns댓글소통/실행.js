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

const 페르소나 = require('./lib/페르소나.js');
const 검증 = require('./lib/검증.js');
const 생성 = require('./lib/생성.js');
const 워크 = require('./lib/워크스페이스.js');
const { 변환하기 } = require('../lib/몽골이름한글.js');

const STATE_SCHEMA = 'synk-sns-comment-state/v1';
const NAME_EXPORT_SCHEMA = 'synk-handwriting-export/v1';
const 이름내보내기상한 = 500;
const 이름보관일 = 90;
const 몽골이름표시 = (r) => `${r.원래이름 || r.이름} → ${(Array.isArray(r.후보) && r.후보.length ? r.후보 : [r.한글]).slice(0, 2).join(' / ')}`;
const 몽골이름문구 = Object.freeze([
  (r) => `${몽골이름표시(r)} ✨ Нэрсийн жагсаалтдаа тэмдэглээд авлаа!`,
  (r) => `${몽골이름표시(r)} ✍️ Солонгосоор ингэж бичдэг шүү.`,
  (r) => `${몽골이름표시(r)} 😊 Хангылаар яг ингэж бичигддэг юм.`,
  (r) => `${몽골이름표시(r)} ✨ Гоё нэр байна, ингэж дуудагдана шүү.`,
  (r) => `${몽골이름표시(r)} ✍️ Хадгалаад аваад өөрөө бичээд үзээрэй.`,
  (r) => `${몽골이름표시(r)} 😊 Солонгос найзууд чинь ингэж дуудна шүү.`,
  (r) => `${몽골이름표시(r)} ✨ Дараа гар бичмэлээр хийх санаанд орууллаа!`,
  (r) => `${몽골이름표시(r)} ✍️ Хангылаар маш эвтэйхэн харагдаж байна.`,
  (r) => `${몽골이름표시(r)} 😊 Энэ дуудлагаараа солонгосоор их гоё сонсогддог.`,
  (r) => `${몽골이름표시(r)} ✨ Дарааллыг нь дагаад дэвтэртээ туршаад үзээрэй.`,
]);
const 시간 = 3_600_000;
const 종결 = new Set(['sending', 'sent', 'unknown', 'unknown_unresolved', 'escalated', 'hold', 'ignored', 'dm_owned']);
const 실패재시도상한 = 3;
// unknown 재확인 상한: 6번 또는 24시간 넘게 결과를 모르면 종결(unknown_unresolved)하고 사람에게 한 번 알린다(CC2)
const 재확인상한 = 6;
const 재확인기한 = 24 * 3_600_000;
// 초안 저장 실패 중 다시 해도 소용없는(사람이 이미 처리 · 쓸 것이 없음) 사유 — 나머지는 일시 실패로 보고 다음 회차에 다시 한다(GC8)
const 초안저장_종결사유 = new Set(['human_draft_exists', 'already_handled', 'triage_only', 'empty_draft', 'nothing_to_save']);
const 초안일시실패 = (saved) => saved?.saved !== true && !초안저장_종결사유.has(saved?.reason);
const 카테고리글 = {
  refund_billing: '환불, 결제', business_inquiry: '가격, 견적, 협업 문의', legal_copyright: '저작권, 신고, 법적 문제', dispute_anger: '강한 불만',
  abuse_hate: '욕설, 혐오', personal_sensitive: '개인정보, 비자, 의료, 법률', politics_religion: '정치, 종교', self_harm: '자해 위험', minor_safety: '미성년 안전',
  content_error: '내용 오류 지적', needs_video_visual: '영상을 직접 봐야 함', uncertain: '판단이 애매함',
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

function 빈원장() { return { schema: STATE_SCHEMA, items: {}, channels: {}, authors: {}, escalations: { day: null, count: 0 }, alerts: {}, nameQueue: {}, nameExport: { sha: null, updatedAt: null } }; }

function 원장읽기(stateDir) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(stateDir, 'state.json'), 'utf8').replace(/^﻿/, ''));
    if (v?.schema !== STATE_SCHEMA) throw new Error('schema');
    return {
      ...빈원장(),
      ...v,
      nameQueue: v.nameQueue && typeof v.nameQueue === 'object' && !Array.isArray(v.nameQueue) ? v.nameQueue : {},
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

function 다듬기(state, now) {
  const 창 = (arr, ms) => (Array.isArray(arr) ? arr.filter((t) => now - Date.parse(t) < ms) : []);
  for (const [k, ch] of Object.entries(state.channels)) {
    ch.sentAt = 창(ch.sentAt, 시간);
    ch.rateLimitHits = 창(ch.rateLimitHits, 24 * 시간);
    ch.unavailableHits = 창(ch.unavailableHits, 시간);
    if (ch.pausedUntil && Date.parse(ch.pausedUntil) <= now) delete ch.pausedUntil;
    if (!ch.sentAt.length && !ch.rateLimitHits.length && !ch.unavailableHits.length && !ch.pausedUntil) delete state.channels[k];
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
 * lab-mn 몽골어 이름 요청 무LLM 결정적 답글 시도.
 * preFilterComment 이후(강제 에스컬레이션 · DM 소유 · 이미 답함 뒤)에만 부르며, 기존 품질 검사(checkReplyQuality)를
 * 반드시 통과한 문구만 채택한다. 10종 모두 떨어지거나 이름 요청이 아니면 null(기존 Claude 흐름으로 넘긴다).
 */
function 몽골이름답글시도({ persona, row, recentReplies = [], dmKeywords = [], config = {}, keyHash = '' } = {}) {
  if (persona?.id !== 'lab-mn') return null;
  const res = 변환하기(row?.text);
  if (!res || res.허용 !== true) return null;
  const seed = Number.parseInt(String(keyHash || '0').slice(0, 8), 16);
  const start = Number.isFinite(seed) ? Math.abs(seed) % 몽골이름문구.length : 0;
  let chosen = null;
  for (let i = 0; i < 몽골이름문구.length; i += 1) {
    const text = 몽골이름문구[(start + i) % 몽골이름문구.length](res);
    const q = 검증.checkReplyQuality(text, {
      persona,
      comment: { text: row?.text || '', author: row?.author || '' },
      replyLanguage: 'mn',
      recentReplies,
      dmKeywords,
      config,
    });
    if (q.ok) { chosen = text; break; }
  }
  if (!chosen) return null;
  return {
    action: 'reply',
    reason: 'mongolian_name_auto',
    replyText: chosen,
    replyLanguage: 'mn',
    detectedLanguage: 'mn',
    commentKo: `몽골 이름 ${res.이름} 한글 표기 요청(${res.한글})`,
    reasonKo: '몽골어 이름 한글 표기 자동 변환',
    confidence: 1,
    source: 'mongolian_name_auto',
    nameCandidate: { 이름: res.이름, 한글: res.한글, 음절: res.음절 },
  };
}

/** 익명 몽골어 이름 후보 내보내기 목록 생성 + 내용 지문(PII 0건 — 작성자 · 핸들 · 원댓글 · 원댓글 ID 절대 미포함). */
function 이름후보목록(nameQueue) {
  const all = Object.values(nameQueue || {})
    .filter((x) => x && /^[0-9a-f]{16}$/.test(String(x.keyHash || '')) && /^\d{4}-\d{2}-\d{2}$/.test(String(x.date || '')) && typeof x.이름 === 'string' && x.이름)
    .sort((a, b) => {
      const ta = String(a.recordedAt || a.date || '');
      const tb = String(b.recordedAt || b.date || '');
      return ta < tb ? -1 : ta > tb ? 1 : a.keyHash < b.keyHash ? -1 : a.keyHash > b.keyHash ? 1 : 0;
    });
  const items = all.slice(-이름내보내기상한).map((x) => ({
    keyHash: x.keyHash,
    date: x.date,
    이름: x.이름,
    한글: String(x.한글 || ''),
    음절: Array.isArray(x.음절) ? x.음절.map(String) : Array.from(String(x.한글 || '')),
  }));
  const sha = crypto.createHash('sha256').update(JSON.stringify(items)).digest('hex');
  return { items, sha };
}

/** 익명 몽골어 이름 후보 내보내기(PII 0건 — 작성자 · 핸들 · 원댓글 · ID 절대 미포함). */
function 이름후보내보내기(exportDir, nameQueue, now) {
  const { items, sha } = 이름후보목록(nameQueue);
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

/**
 * 한 회차 → { code, report }. deps(시험 · 서버): stateDir · fetchImpl · client · notifyImpl · callClaudeImpl · keyOptions · now · personasDoc · dmIndex · env · log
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
  const cfg = { ...doc.defaults, maxGenerationsPerRun: 15, maxStaleDraftsPerRun: 5, ...(deps.config || {}) };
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
    const client = deps.client || await 워크.connect({ fetchImpl: deps.fetchImpl, env });

    if (opts.mode === 'enable') {
      const ws = await client.getWorkspace();
      report.enabled = await 워크.enableReadyMetaChannels(client, ws, { log, channelId: opts.channel || null });
      return { code: 0, report: { ...report, status: 'ok' } };
    }

    const 이름내보내기실행 = () => {
      const nameExportDir = deps.nameExportDir || env.SYNK_HANDWRITING_EXPORT_DIR || null;
      if (dry || !nameExportDir) return;
      const { items, sha } = 이름후보목록(state.nameQueue);
      const target = path.join(nameExportDir, 'requests.json');
      const 파일없음 = !fs.existsSync(target);
      if (!items.length && !state.nameExport?.sha) return;
      if (sha === state.nameExport?.sha && !파일없음) return;
      try {
        const exp = 이름후보내보내기(nameExportDir, state.nameQueue, nowFn());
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
          state.nameQueue[p.keyHash] = { keyHash: p.keyHash, date: p.date, 이름: p.이름, 한글: p.한글, 음절: p.음절, recordedAt: iso };
          it.nameRequestId = p.keyHash;
        }
        delete it.pendingNameCandidate;
        // unknown 때 한도에 넣지 않은 옛 항목만 지금 보탠다(중복 산입 방지)
        if (!it.countedInRateLimit) {
          const ch = state.channels[it.channelId] || (state.channels[it.channelId] = { sentAt: [], rateLimitHits: [] });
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
      }
      for (const [key, it] of Object.entries(state.items)) {
        // sending은 send 도중 멈춘 회차다 — 결과를 모르니 unknown처럼 recheck로만 본다
        if (!['unknown', 'sending'].includes(it.status)) continue;
        if (opts.channel && it.channelId !== opts.channel) continue;
        if (!it.attemptId) {
          Object.assign(it, { status: 'unknown_unresolved', unresolvedReason: 'no_attempt_id', unresolvedAt: new Date(now).toISOString() });
          await 종결알림(it); 세기('recheck_unresolved');
          report.items.push({ key, action: 'recheck', status: it.status }); 저장(); continue;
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
            Object.assign(it, { status: 'failed', errorCode: attempt.errorCode || 'REPLY_NOT_POSTED', failures: (it.failures || 0) + 1 });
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
              Object.assign(it, { status: 'failed', errorCode: att.errorCode || 'REPLY_NOT_POSTED', failures: (it.failures || 0) + 1 });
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
      }
      if (opts.mode === 'recheck') { 이름내보내기실행(); return { code: 0, report: { ...report, status: 'ok' } }; }
    }

    const ws = await client.getWorkspace();
    const channels = 워크.buildChannels(ws).filter((c) => !opts.channel || c.id === opts.channel);
    const chanById = new Map(channels.map((c) => [c.id, c]));
    const rows = 워크.normalizeRows(ws).filter((r) => chanById.has(r.channelId))
      .sort((a, b) => (Date.parse(b.createdAt || 0) || 0) - (Date.parse(a.createdAt || 0) || 0));
    const dmIndex = deps.dmIndex || 검증.loadDmCampaignIndex(deps.dmIndexOptions || {});
    const 이번채널 = new Map();
    let 생성수 = 0, 묵은초안수 = 0, 키소진 = false;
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

    const 기록 = (key, row, persona, fields) => {
      const prev = state.items[key] || {};
      state.items[key] = { ...prev, key, inboxId: row.id, channelId: row.channelId, authorKey: authorKeyOf(row), personaId: persona?.id || null, model: 생성.MODEL, promptVersion: doc.promptVersion, decidedAt: new Date(nowFn()).toISOString(), ...fields };
      저장();
      return state.items[key];
    };
    const 최근답글 = (channelId) => Object.values(state.items)
      .filter((it) => it.channelId === channelId && it.replyText && ['sent', 'hold'].includes(it.status))
      .sort((a, b) => String(b.decidedAt).localeCompare(String(a.decidedAt))).slice(0, cfg.recentRepliesWindow || 10).map((it) => it.replyText);
    const 키워드들 = (row, channel, persona) => {
      const s = new Set(검증.dmKeywordsFor(row, dmIndex));
      for (const id of [channel.accountId, ...(persona?.match?.accountIds || [])].filter(Boolean)) for (const k of dmIndex.keywordsByAccount?.get(id) || []) s.add(k);
      return [...s];
    };
    const 생성하기 = async (persona, row, channel) => {
      생성수 += 1;
      return 생성.generateReply({
        persona, comment: { text: row.text, author: row.author, createdAt: row.createdAt }, post: { url: row.post?.url || '', title: row.post?.title || '', text: row.post?.text || '' },
        recentReplies: 최근답글(row.channelId), dmKeywords: 키워드들(row, channel, persona), allowedLanguages: doc.autoAllowedLanguages, config: cfg,
        callClaudeImpl: deps.callClaudeImpl, keyOptions: deps.keyOptions,
      });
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
    const 에스컬레이션 = async (key, row, persona, channel, decision) => {
      let d = decision;
      // 사전 분류에서 잡힌 건은 번역 · 추천 답장을 한 번 받아 붙인다(실패해도 사람에게는 넘긴다). 결과로 게시하지는 않는다.
      if (!d.suggestedReply && !키소진 && 생성수 < cfg.maxGenerationsPerRun) {
        const g = await 생성하기(persona, row, channel);
        if (g.keysExhausted) 키소진 = true;
        d = { ...d, commentKo: g.commentKo || d.commentKo, suggestedReply: g.action === 'error' ? '' : (g.suggestedReply || g.replyText || ''), reasonKo: g.reasonKo || d.reasonKo };
        // 후속 분류가 더 높은 위험(긴급)이면 격상한다(GC7)
        if (g.action !== 'error' && d.urgent !== true && (g.urgent === true || 검증.URGENT_CATEGORIES.has(g.category))) d = { ...d, urgent: true, category: g.category || d.category };
      }
      const triage = 분류('needs_human', persona, d);
      const draft = await 초안저장(row, d.suggestedReply, triage);
      // 초안도 분류 메타도 못 남긴 일시 실패(conflict · error)는 표시해 둔다 — 카드까지 하루 상한에 막히면 다음 회차에 다시 분류하고(GC7),
      // 카드가 갔으면 다음 회차 시작 때 저장만 다시 한다(GA20). 그때 쓸 추천 답장 · 분류 메타 · 처음 본 revision을 원장에 같이 남긴다.
      const needsTriageRetry = draft.saved !== true && draft.triageSaved !== true && 초안일시실패(draft);
      const 복구자료 = needsTriageRetry ? { suggestedReply: String(d.suggestedReply || ''), triage, triageRevision: row.revision, triageAttempts: 0 } : {};
      기록(key, row, persona, { status: 'escalated', category: d.category, urgent: d.urgent === true, reason: d.reason, draftSaved: draft.saved === true, needsTriageRetry, ...복구자료,
        cardState: 'card_pending', card: { text: 카드글({ persona, channel, row, decision: d }), silent: d.urgent !== true } });
      세기('escalated');
    };

    const 한도산입 = (ch, authorKey, channelId, iso) => {
      ch.sentAt = [...(ch.sentAt || []), iso];
      if (authorKey) state.authors[authorKey] = [...(state.authors[authorKey] || []), iso];
      이번채널.set(channelId, (이번채널.get(channelId) || 0) + 1);
    };

    for (const row of rows) {
      const key = keyOf(row);
      const entry = state.items[key];
      const channel = chanById.get(row.channelId);
      const persona = 페르소나.resolvePersona(channel, doc);
      const 보고 = (action, reason) => { report.items.push({ key, inboxId: row.id, channelId: row.channelId, personaId: persona?.id || null, action, reason }); 세기(action); };
      if (entry && (종결.has(entry.status) || (entry.status === 'failed' && (entry.failures || 0) >= 실패재시도상한))) { 보고('already_processed', entry.status); continue; }
      if (!persona) { 보고('skip', 'no_persona'); continue; }
      const pre = 검증.preFilterComment(row, { channelHandles: [channel.handle, channel.name].filter(Boolean), officialHandles: doc.officialHandles || [], dmIndex, ledgerEntry: entry, now, maxAgeHours: opts.hours });
      if (dry) { 보고(pre.action, pre.reason); continue; }

      if (pre.action === 'ignore') { 기록(key, row, persona, { status: 'ignored', reason: pre.reason }); 보고('ignore', pre.reason); continue; }
      if (pre.action === 'skip') {
        if (pre.reason === 'dm_owned') 기록(key, row, persona, { status: 'dm_owned', reason: 'dm_owned' });
        보고('skip', pre.reason); continue;
      }
      if (pre.action === 'escalate') { await 에스컬레이션(key, row, persona, channel, { category: pre.category, urgent: pre.urgent, reason: pre.reason }); 보고('escalate', pre.reason); continue; }
      if (pre.action === 'hold_stale') {
        // 72시간 넘은 댓글은 자동 게시하지 않고 초안만(텔레그램 0). 무LLM 이름 초안도 회차당 묵은 초안 한도를 지킨다.
        if (묵은초안수 >= cfg.maxStaleDraftsPerRun) { 보고('defer', 'stale_budget'); continue; }
        const 이름초안 = 몽골이름답글시도({ persona, row, recentReplies: 최근답글(row.channelId), dmKeywords: 키워드들(row, channel, persona), config: cfg, keyHash: keyHashOf(key) });
        if (이름초안) {
          묵은초안수 += 1;
          const saved = await 초안저장(row, 이름초안.replyText, 분류('hold', persona, { ...이름초안, reason: 'older_than_window', reasonKo: '72시간이 지난 댓글이라 자동으로 올리지 않고 초안만 남겼어요.' }));
          보류(key, row, persona, entry, saved, { reason: 'older_than_window', replyText: 이름초안.replyText, category: null, source: 이름초안.source, model: 'deterministic:mongolian_name_auto' });
          continue;
        }
        if (키소진 || 생성수 >= cfg.maxGenerationsPerRun) { 보고('defer', 'stale_budget'); continue; }
        묵은초안수 += 1;
        const g = await 생성하기(persona, row, channel);
        if (g.action === 'error' && g.keysExhausted) { 키소진 = true; 보고('defer', 'keys_exhausted'); continue; }
        if (g.action === 'error') { 기록(key, row, persona, { status: 'failed', reason: g.reason, failures: (entry?.failures || 0) + 1 }); 보고('error', g.reason); continue; }
        // 오래된 댓글이라도 후속 분류가 위험이면 사람에게 넘긴다
        if (g.action === 'escalate') { await 에스컬레이션(key, row, persona, channel, g); 보고('escalate', g.reason); continue; }
        const draftText = g.replyText || g.suggestedReply || '';
        const saved = await 초안저장(row, draftText, 분류('hold', persona, { ...g, reason: 'older_than_window', reasonKo: '72시간이 지난 댓글이라 자동으로 올리지 않고 초안만 남겼어요.' }));
        보류(key, row, persona, entry, saved, { reason: 'older_than_window', replyText: draftText, category: g.category || null });
        continue;
      }

      // candidate
      const ch = state.channels[row.channelId] || (state.channels[row.channelId] = { sentAt: [], rateLimitHits: [] });
      if (ch.pausedUntil && Date.parse(ch.pausedUntil) > now) { 보고('defer', 'channel_paused'); continue; }
      const authorKey = authorKeyOf(row);
      let 작성자한도 = false;
      let 채널한도 = null;
      if (opts.mode === 'run') {
        // 채널 한도에 걸려도 생성 예산이 남으면 분류 · 번역은 한다 — 긴급 댓글은 바로 사람에게, 일반 답글만 게시 없이 defer(다음 회차에 게시, GC6)
        if ((이번채널.get(row.channelId) || 0) >= cfg.perRunPerChannel) 채널한도 = 'per_run_limit';
        else if ((ch.sentAt || []).length >= cfg.perChannelPerHour) 채널한도 = 'per_hour_limit';
        // 작성자 한도에 걸려도 분류는 한다 — 긴급 에스컬레이션을 막지 않고, 일반 답글만 게시 없이 hold(GC6)
        작성자한도 = Boolean(authorKey) && (state.authors[authorKey] || []).length >= cfg.perAuthorPer24h;
      }
      // lab-mn 몽골어 이름 요청은 Claude 호출 없이 결정적으로 변환한다(키 소진 · 생성 예산 무관, 품질 검사 통과 시만)
      const 이름결정 = 몽골이름답글시도({ persona, row, recentReplies: 최근답글(row.channelId), dmKeywords: 키워드들(row, channel, persona), config: cfg, keyHash: keyHashOf(key) });
      let g = 이름결정;
      if (!g) {
        if (키소진 || 생성수 >= cfg.maxGenerationsPerRun) { 보고('defer', 채널한도 || (작성자한도 ? 'per_author_limit' : 키소진 ? 'keys_exhausted' : 'generation_budget')); continue; }
        g = await 생성하기(persona, row, channel);
      }
      // 키 소진은 이 댓글 탓이 아니다 — 실패 횟수를 올리지 않고 미룬다(GC9)
      if (g.action === 'error' && g.keysExhausted) { 키소진 = true; 보고('defer', 'keys_exhausted'); continue; }
      if (g.action === 'error') {
        기록(key, row, persona, { status: 'failed', reason: g.reason, failures: (entry?.failures || 0) + 1 });
        보고('error', g.reason); continue;
      }
      if (g.action === 'skip') { 기록(key, row, persona, { status: 'ignored', reason: g.reason }); 보고('ignore', g.reason); continue; }
      if (g.action === 'escalate') { await 에스컬레이션(key, row, persona, channel, g); 보고('escalate', g.reason); continue; }
      if (g.action === 'hold') {
        const draftText = g.replyText || g.suggestedReply || '';
        const saved = await 초안저장(row, draftText, 분류('hold', persona, g));
        보류(key, row, persona, entry, saved, { reason: g.reason, replyText: draftText, issues: g.issues || null });
        continue;
      }
      // g.action === 'reply' — 채널 한도면 hold로 끝내지 않고 미뤄 다음 회차에 자동 게시한다
      if (채널한도) { 보고('defer', 채널한도); continue; }
      if (opts.mode === 'draft' || 작성자한도 || row.replyPermission?.canReply === false || !persona.autoEnabled) {
        const why = opts.mode === 'draft' ? 'shadow_draft' : 작성자한도 ? 'per_author_limit' : row.replyPermission?.canReply === false ? 'cannot_reply' : 'auto_disabled';
        const saved = await 초안저장(row, g.replyText, 분류('hold', persona, { ...g, reason: why, reasonKo: '' }));
        let nameRequestId;
        if (이름결정 && why === 'shadow_draft' && !초안일시실패(saved)) { nameRequestId = 이름후보준비(entry, row, g); 세기('name_auto_drafted'); }
        보류(key, row, persona, entry, saved, { reason: why, replyText: g.replyText, ...(이름결정 ? { source: g.source, model: 'deterministic:mongolian_name_auto', ...(nameRequestId ? { nameRequestId } : {}) } : {}) });
        continue;
      }
      // 생성하는 동안(GC5) · preview를 기다리는 동안(GA19) 창(기본 72시간)을 넘겼으면 보내지 않고 초안만
      const 댓글시각 = Date.parse(row.createdAt || '');
      const 창넘김 = () => !Number.isFinite(댓글시각) || nowFn() - 댓글시각 > opts.hours * 시간;
      const 창넘김보류 = async () => {
        const saved = await 초안저장(row, g.replyText, 분류('hold', persona, { ...g, reason: 'older_than_window', reasonKo: '답글을 만드는 동안 72시간이 지나 자동으로 올리지 않고 초안만 남겼어요.' }));
        보류(key, row, persona, entry, saved, { reason: 'older_than_window', replyText: g.replyText, ...(이름결정 ? { source: g.source, model: 'deterministic:mongolian_name_auto' } : {}) });
      };
      if (창넘김()) { await 창넘김보류(); continue; }
      const 보류이름후보 = 이름결정 ? 이름후보항목만들기(row, g, entry?.nameRequestId || entry?.pendingNameCandidate?.keyHash) : null;
      const sendResult = await 워크.sendReplySafely(client, row, g.replyText, {
        autoTriage: 분류('auto_replied', persona, { ...g, reasonKo: '' }),
        onBeforeSend: async ({ attemptId }) => {
          // preview 뒤 send 직전에 창을 다시 본다 — 넘겼으면 sending을 적지 않고 멈춘다(GA19)
          if (창넘김()) return { abort: 'older_than_window' };
          기록(key, row, persona, { status: 'sending', attemptId, replyText: g.replyText, ...(이름결정 ? { source: g.source, model: 'deterministic:mongolian_name_auto', pendingNameCandidate: 보류이름후보 } : {}) });
          return null;
        },
      });
      if (sendResult.outcome === 'not_sent' && sendResult.reason === 'older_than_window') { await 창넘김보류(); continue; }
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
        기록(key, row, persona, { status: 'sent', remoteReplyId: sendResult.remoteReplyId, attemptId: sendResult.attemptId, replyText: g.replyText, sentAt: iso, resolved: sendResult.resolved?.saved === true, countedInRateLimit: true, pendingNameCandidate: undefined, ...(이름결정 ? { source: g.source, model: 'deterministic:mongolian_name_auto', ...(nameRequestId ? { nameRequestId } : {}) } : {}) });
        if (이름결정) 세기('name_auto_replied');
        보고('sent', 이름결정 ? 'mongolian_name_auto' : 'ok'); continue;
      }
      if (sendResult.outcome === 'unknown') {
        // 올라갔을 수도 있다 — 한도에 바로 넣고(GC4), recheck에서 sent로 확정돼도 다시 넣지 않는다.
        // 이름 후보는 pendingNameCandidate로 남겨 두고, sent로 확정될 때만 큐에 넣는다.
        한도산입(ch, authorKey, row.channelId, iso);
        // 결과를 모르는 시도가 끼면 COMMENT_UNAVAILABLE 「연속」이 끊긴 것이다 — 연속 3번으로 오판하지 않게 비운다(GA6)
        ch.unavailableHits = [];
        기록(key, row, persona, { status: 'unknown', attemptId: sendResult.attemptId, replyText: g.replyText, unknownAt: iso, countedInRateLimit: true, ...(이름결정 ? { source: g.source, model: 'deterministic:mongolian_name_auto', pendingNameCandidate: 보류이름후보 } : {}) });
        if (이름결정) 세기('name_auto_unknown');
        보고('unknown', sendResult.reason || 'unknown'); continue;
      }
      // failed · not_sent — 정책 차단(368) · 반복 429는 채널을 24시간 쉰다
      const code = String(sendResult.errorCode || sendResult.reason || '');
      const 정책 = /\b368\b|POLICY|SPAM|BLOCK/i.test(`${code} ${sendResult.message || ''}`);
      const 한도 = /RATE_LIMIT|HTTP_429/.test(code) || sendResult.httpStatus === 429 || sendResult.status === 429;
      if (한도) ch.rateLimitHits = [...(ch.rateLimitHits || []), iso];
      // Meta 368(정책 차단)이 COMMENT_UNAVAILABLE로 뭉쳐 올 수 있다 — 1시간 안에 연속 3번이면 정책 차단과 같이 쉰다(GC8)
      if (/COMMENT_UNAVAILABLE/i.test(code)) ch.unavailableHits = [...(ch.unavailableHits || []).filter((t) => nowFn() - Date.parse(t) < 시간), iso];
      else ch.unavailableHits = [];
      const 연속없음 = (ch.unavailableHits || []).length >= 3;
      if (정책 || 연속없음 || (ch.rateLimitHits || []).length >= 2) {
        const 까닭 = 정책 ? '정책 차단' : 연속없음 ? 'COMMENT_UNAVAILABLE 연속' : '반복 429';
        ch.pausedUntil = new Date(now + (cfg.pauseHoursOnPolicyBlock || 24) * 시간).toISOString();
        report.notes.push(`채널 ${row.channelId} 24시간 정지(${까닭})`);
        if (!ch.pauseNotified || Date.parse(ch.pauseNotified) < now - 24 * 시간) {
          ch.pauseNotified = iso;
          const 알림까닭 = 정책 ? '플랫폼 정책 차단' : 연속없음 ? '1시간 안에 댓글을 찾을 수 없음(COMMENT_UNAVAILABLE) 3번 연속 — 정책 차단일 수 있음' : '요청 한도 반복';
          try { await notify(`[SNS 댓글 자동 답글] ${persona.personaName} 채널을 24시간 쉬어요(${알림까닭}). 워크스페이스 수신함에서 상태를 봐 주세요.`, { silent: true }); } catch { /* 다음 회차 */ }
        }
      }
      기록(key, row, persona, { status: 'failed', attemptId: sendResult.attemptId || null, errorCode: code || null, replyText: g.replyText, failures: (entry?.failures || 0) + 1 });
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
        저장(); continue;
      }
      let r;
      try { r = await notify(it.card.text, { silent: it.card.silent !== false }); } catch (e) { r = { ok: false, error: e.message }; }
      if (r?.ok) { it.cardState = 'card_sent'; it.cardSentAt = new Date(nowFn()).toISOString(); if (!긴급 && !운영안내) state.escalations.count += 1; 세기('card_sent'); } else 세기('card_failed');
      저장();
    }
    if (키소진 && state.alerts.keyExhaustedDay !== 오늘) {
      state.alerts.keyExhaustedDay = 오늘;
      try { await notify('[SNS 댓글 자동 답글] Claude 무료 크레딧 키가 모두 소진돼 답글 생성을 멈췄어요. 키가 풀리면 다음 회차부터 이어서 해요.', { silent: true }); } catch { /* 다음 날 */ }
      저장();
    }
    return { code: 0, report: { ...report, status: 'ok' } };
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
    else console.log(`SNS 댓글 자동 소통(${opts.mode}): ${report.status}${report.reason ? ` — ${report.reason}` : ''} ${JSON.stringify(report.counts || {})}`);
    return code;
  } catch (e) {
    console.error(`SNS 댓글 자동 소통 실패: ${String(e?.code || '')} ${String(e?.message || e).slice(0, 300)}`);
    return 1;
  }
}

if (require.main === module) main().then((code) => { process.exitCode = code; });

module.exports = { parseArgs, run, main, 원장읽기, 원장쓰기, 카드글, keyOf, keyHashOf, authorKeyOf, 기본상태폴더, STATE_SCHEMA, NAME_EXPORT_SCHEMA, 몽골이름답글시도, 이름후보내보내기 };
