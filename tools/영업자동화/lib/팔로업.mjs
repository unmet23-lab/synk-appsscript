// 영업 동기화(설계 docs/설계_자동화_3대파이프라인_20261206.md 5.2 lib/팔로업.mjs, CA4 · CA6 · CA7 · CA9).
//   ① 읽기 전용 발송 · 회신 조회(준비한 초안 · 아는 스레드 · 운영자 등록 발송 기준) → 비공개 원장(연락함 · 답 옴 · 보낸 단계) + 회신 텔레그램 알림
//      (기관 · 시각 · 계정 별칭만. 잠금 안에서 notifyingReplyIds로 예약 → 성공하면 notifiedReplyIds, 실패하면 예약을 풀어 다음 회차에 다시)
//   ② N일 무응답 → 팔로업 초안을 미리 조립 · 검증하고 텔레그램액션 sales-followup 버튼
//      (지문: 마지막 발송 · 횟수 · 회신 수 · 단계 · 주소 · 제목 · 본문 해시 · 발신 주소 · 적재 계정 · 첨부 여부. meta에는 원문 제목 · 주소를 넣지 않는다)
//   ③ 승인 → 같은 보관함(vaultId)인지 → 잠금 안에서 최신 원장 · 승인 값 재검증 + 적재 예약 → .eml + (연결돼 있으면) Gmail 임시보관함 적재
//      → done · Gmail 호출 뒤 결과를 모르거나 마감을 못 하면 needs_reconciliation(미마감_초안.jsonl에 draftId 보존) · Gmail 호출 전 일시 실패는 다시(상한이면 failed + 답장)
//      · 영구 실패는 failed · 거절 → done_rejected
//   대상마다 그 대상이 기대는 메일 계정(실제 발송 계정 → 초안 적재 계정 → 보내는 주소)의 조회가 오류 없이 · 끝까지(절단 없이) 됐을 때만 ② · ③을 한다.
//   설정된 읽기 계정이 하나도 조회되지 않으면 ok: false(CLI 비-0 종료).
//   ④ --명단동기화: 원장 전체와 지금 명단을 견줘 다른 LAB · PATH 행을 origin/master 격리 detached worktree에서 고쳐 바로올리기.js로 올린다
//      (계산할 때 본 행 값 expectedRow와 지금 origin 행이 다르면 덮지 않고 skippedConflicts로 알린다)
// execute가 거짓이면 아무것도 쓰지 않는다(원장 · 텔레그램 · 초안 · 명단 모두). 메일을 내보내는 코드는 없다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { REPO, 전체대상읽기, 명단열쇠, 영업명단경로, 기관정규화 } from './파서.mjs';
import {
  보관폴더확인, 기본보관폴더, 프로필읽기, 연락처읽기, 원장읽기, 원장갱신, 항목다듬기, 영업명단표갱신상세, 이메일꼴, 전화꼴,
  기관맞춤검사, 적재예약, 적재마감, 초안막음, 보관함id, 보낸단계들, 링크막기, 단계들,
  유효연락처, 같은세대인가, 세대, 단계상태요약, 기본보관함인가, 발송회신지문,
} from './원장.mjs';
import { 초안문안조립, 체크리스트검사, 꾸러미만들기, 제안서첨부단계인가, 보내는주소정하기 } from './꾸러미.mjs';
import { 발송회신조회, 임시보관함적재, 임시보관함계정읽기, 읽기계정정리, 기본읽기계정, 발송금지오류인가, 스레드회신있음, 대조기준 } from './지메일.mjs';

const require = createRequire(import.meta.url);
export const 팔로업단계 = Object.freeze(['followup1', 'followup2']);
const 단계이름 = Object.freeze({ followup1: '2차(첫 팔로업)', followup2: '3차(마지막 팔로업)' });
const 하루ms = 86_400_000;
export const 재시도상한 = 3;
const 알림예약만료ms = 10 * 60_000;
const 오류 = (code, message, 더 = {}) => Object.assign(new Error(`${code}: ${message}`), { code, ...더 });

const 풀기 = (p) => { const q = path.resolve(p); return process.platform === 'win32' ? q.toLowerCase() : q; };
const 임시폴더안 = (p) => { const r = path.relative(풀기(os.tmpdir()), 풀기(p)); return !(r === '..' || r.startsWith(`..${path.sep}`) || path.isAbsolute(r)); };
export const 시험자리인가 = (dir, env = process.env) => Boolean(process.env.NODE_TEST_CONTEXT || env?.NODE_TEST_CONTEXT) || 임시폴더안(dir);

const kst날짜 = (t) => new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
const kst월일 = (t) => { const d = new Date(t + 9 * 3600_000); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
const 최소 = (a, b) => (!a ? b : !b ? a : (Date.parse(a) <= Date.parse(b) ? a : b));
const 최대 = (a, b) => (!a ? b : !b ? a : (Date.parse(a) >= Date.parse(b) ? a : b));
const 해시 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const 짧은해시 = (s) => (s ? 해시(String(s).trim().toLowerCase()).slice(0, 16) : null);
const kst시각 = (t) => { const d = new Date(t + 9 * 3600_000); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };

/**
 * 팔로업 승인 지문(GB4 · CB4 · GC3): 마지막 발송 · 보낸 수 · 회신 수 · 단계 · 받는 주소 · 제목 · 본문 해시 · 발신 주소(From) · Gmail 적재 계정 · 첨부 여부.
 * 그사이 연락이 생기거나 보내는 주소 · 적재 계정이 바뀌면 달라진다.
 */
export function 팔로업지문({ entry = {}, stage, to, subject, body, fromEmail = '', draftAccount = null, withPdf = false } = {}) {
  return 해시(JSON.stringify({
    v: 3, lastSentAt: entry.lastSentAt || null, sentCount: (entry.sentMessageIds || []).length, replyCount: Number(entry.replyCount) || 0,
    stage, to: String(to || '').trim().toLowerCase(), subject: String(subject || ''), bodyHash: 해시(body || ''),
    from: String(fromEmail || '').trim().toLowerCase(), draftAccount: String(draftAccount || '').trim().toLowerCase() || null, withPdf: Boolean(withPdf),
  }));
}

/** 텔레그램에 보일 글에서 메일 · 전화 꼴을 가린다(GB8) */
export const 연락처가리기 = (s) => String(s ?? '').replace(이메일꼴, '[메일]').replace(전화꼴, '[전화]');

/** 계정 별칭 — 주소를 그대로 보이지 않는다(GC10) */
export const 계정별칭 = (email, 별칭표 = new Map()) => 별칭표.get(email) || `${String(email || '').split('@')[0].slice(0, 3)}*** 메일함`;

/** 꾸러미 결과 → 원장 초안 기록(로컬) */
export function 초안기록(d, 꾸러미, now) {
  return {
    status: 'local', createdAt: new Date(now).toISOString(), preparedAt: new Date(now).toISOString(), subject: 꾸러미.subject,
    eml: path.relative(d, 꾸러미.emlPath).split(path.sep).join('/'), fingerprint: 꾸러미.fingerprint, hasPdf: Boolean(꾸러미.hasPdf),
    attachments: (꾸러미.attachments || []).map((a) => a.filename), draftId: null, messageId: null, account: null,
  };
}

export const 미마감파일 = '미마감_초안.jsonl';
/** Gmail 초안을 만든 뒤 원장 마감을 못 했을 때 draftId를 보관함 안 비상 기록(0600)에 남긴다(GC6) → 남겼는지 */
export function 미마감기록(dir, 값) {
  try {
    const f = path.join(dir, 미마감파일);
    링크막기(f);
    const fd = fs.openSync(f, 'a', 0o600);
    try { fs.writeSync(fd, `${JSON.stringify({ at: new Date().toISOString(), ...값 })}\n`); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    try { fs.chmodSync(f, 0o600); } catch { /* 무시 */ }
    return true;
  } catch { return false; }
}

/** 적재마감을 던지지 않게 감싼다 → null(마감함) 또는 실패 코드 */
function 마감시도(opts) {
  try {
    const r = 적재마감(opts);
    return r?.ok ? null : (r?.code || 'FINALIZE_FAILED');
  } catch (e) { return e?.code || 'FINALIZE_FAILED'; }
}

/**
 * 임시보관함 적재 한 번(GA1 · GC6): 잠금 안 예약(uploading, 검증 포함) → .eml 만들기 → Gmail drafts.create → 잠금 안 마감.
 *   이미 draftId · 적재 중(5분) · 불확실이면 예약 단계에서 거절한다(두 회차가 겹쳐도 Gmail은 한 번만 불린다).
 *   성공 → status ready + draftId. 불확실(5xx · 시간 초과 · 응답 끊김) → status uncertain(자동 재적재 없음).
 *   Gmail을 부른 뒤(성공 · 불확실) 마감을 못 하거나 예약 토큰이 바뀌었으면 던지지 않고 미마감_초안.jsonl에 draftId를 남긴 뒤
 *   { needsReconciliation: true }로 돌려준다 — 호출한 쪽은 절대 다시 시도하지 않는다.
 *   확실한 실패(4xx · 보내기 전 오류) → 실패시 'rollback'이면 이전 상태로 되돌리고, 'local'이면 이번 로컬 .eml 기록으로 둔다.
 *   만들기(build)가 던지면 예약을 되돌리고 다시 던진다(Gmail을 부르기 전이라 다시 해도 된다).
 */
export async function 초안적재({ dir, id, stage, target, build, account, fetchImpl = globalThis.fetch, now = Date.now(), force = false, upload = 임시보관함적재, 실패시 = 'rollback', 검증, orgEpoch, 적재전확인, 받는주소 } = {}) {
  if (!account) throw 오류('DRAFT_ACCOUNT_MISSING', '임시보관함이 연결되지 않았다 — node tools/영업자동화/cli.mjs 임시보관함연결 --실행');
  const { uploadToken, prev, prevDrafts = [], orgEpoch: 예약세대, snapshot } = 적재예약({ dir, id, stage, org: target?.org, orgEpoch, force, now, 검증 });
  let 꾸러미;
  try { 꾸러미 = await build(); } catch (e) { 마감시도({ dir, id, stage, uploadToken, 되돌림: true, prev }); throw e; }
  const 기본 = 초안기록(dir, 꾸러미, now);
  // GC2: Gmail을 부르기 직전(잠금 밖)에 원장을 다시 읽고(회신 · 보류 · 종료 · 기관 세대) 주입한 회신 확인(Gmail 스레드)까지 본다
  let 중단;
  try { 중단 = await 적재직전확인({ dir, id, stage, org: target?.org, orgEpoch: 예약세대, 적재전확인, uploadToken, snapshot, 받는주소, 검증 }); } catch (e) {
    // CB2: 원장 재읽기 자체가 실패(I/O · 잠금)했으면 회신으로 오인해 영구 실패로 닫지 않는다 — 예약을 되돌리고 일시 오류로 던진다(다시 시도 가능)
    마감시도({ dir, id, stage, uploadToken, 되돌림: true, prev });
    throw e;
  }
  if (중단) {
    const 문제 = 마감시도({ dir, id, stage, uploadToken, 되돌림: true, prev });
    return { ok: false, uncertain: false, aborted: true, code: 중단, 기록: prev, 꾸러미, ...(문제 ? { finalizeError: 문제 } : {}) };
  }
  let up;
  try { up = await upload({ emlBuffer: 꾸러미.eml, account, fetchImpl }); } catch (e) {
    if (발송금지오류인가(e)) { 마감시도({ dir, id, stage, uploadToken, 되돌림: true, prev }); throw e; }
    up = { ok: false, code: 'DRAFT_UPLOAD_THREW', uncertain: true };
  }
  if (up.ok || up.uncertain) {
    const 기록 = up.ok
      ? { ...기본, status: 'ready', draftId: up.draftId, messageId: up.messageId || null, account: account.email, ...(prev?.draftId ? { prevDraftId: prev.draftId } : {}), ...(prevDrafts.length ? { prevDrafts } : {}) }
      : { ...기본, status: 'uncertain', uncertain: true, uploadError: up.code, account: account.email, ...(prev?.draftId ? { prevDraftId: prev.draftId } : {}), ...(prevDrafts.length ? { prevDrafts } : {}) };
    // 그사이 답이 와 상태가 바뀌었으면(답 옴 · 연락함 …) 상태를 덮지 않는다 — 찾음 · 초안 준비일 때만 임시보관함으로
    const 갱신 = up.ok ? (x) => { if (stage === 'initial' && ['찾음', '초안 준비'].includes(x.status)) x.status = '임시보관함'; } : undefined;
    // GB6: 마감 잠금 안에서도 그사이 답 옴 · 보류 · 종료 · 기관 교체면 draftId를 적지 않는다(미마감 기록에만 남겨 사람이 지우게 한다)
    const 멈춤검사 = (x) => (!같은세대인가(x, { org: target?.org, orgEpoch: 예약세대 }) ? 'ORG_CHANGED' : 멈춤상태인가(x, stage) ? 'REPLY_RECEIVED_AFTER_UPLOAD' : null);
    const 문제 = 마감시도({ dir, id, stage, uploadToken, 기록, 갱신, orgEpoch: 예약세대, 멈춤검사 });
    if (문제) {
      const 남김 = 미마감기록(dir, { id, stage, draftId: up.draftId || null, uploadResult: up.ok ? 'created' : up.code, finalizeError: 문제, account: account.email, eml: 기본.eml });
      return { ok: false, uncertain: true, needsReconciliation: true, code: ['UPLOAD_TOKEN_MISMATCH', 'REPLY_RECEIVED_AFTER_UPLOAD'].includes(문제) ? 문제 : 'DRAFT_FINALIZE_FAILED', draftId: up.draftId || null, emergencyLogged: 남김, 기록: { ...기록, finalizeError: 문제 }, 꾸러미 };
    }
    return up.ok ? { ok: true, 기록, 꾸러미 } : { ok: false, uncertain: true, code: up.code, 기록, 꾸러미 };
  }
  if (실패시 === 'local') {
    const 기록 = { ...기본, local: true, uploadError: up.code };
    const 문제 = 마감시도({ dir, id, stage, uploadToken, 기록 });
    return { ok: false, uncertain: false, code: up.code, 기록, 꾸러미, ...(문제 ? { finalizeError: 문제 } : {}) };
  }
  const 문제 = 마감시도({ dir, id, stage, uploadToken, 되돌림: true, prev });
  return { ok: false, uncertain: false, code: up.code, 기록: prev, 꾸러미, ...(문제 ? { finalizeError: 문제 } : {}) };
}

/** 회신 · 보류 · 종료로 본 원장 상태 */
const 멈출상태 = new Set(['답 옴', '멈춤', '거절', '만남', '제안함', '계약']);
/**
 * Gmail 적재 직전 재검증(GC2) → null(계속) 또는 중단 코드.
 *   ① 원장을 다시 읽어 기관 세대가 바뀌었으면 ORG_CHANGED, 답 옴 · 보류 · 종료면 REPLY_RECEIVED_BEFORE_UPLOAD
 *   ② 적재전확인(entry)이 참이면(Gmail 스레드 최신 회신) REPLY_RECEIVED_BEFORE_UPLOAD. 확인 자체가 실패하면 막지 않는다(이번 회차 조회는 이미 끝까지 됐다)
 */
const 멈춤상태인가 = (x, stage) => (stage !== 'initial' ? (멈출상태.has(x.status) || Boolean(x.repliedAt)) : 멈출상태.has(x.status));
/** 원장 한 항목 다시 읽기 — 읽기 오류는 일시 오류(LEDGER_READ_FAILED · SALES_LOCK_BUSY · EBUSY …)로 던진다(CB2) */
function 항목다시읽기(dir, id) {
  try { return 항목다듬기(원장읽기({ dir }).entries[id]); } catch (e) {
    const code = 일시실패코드.has(e?.code) ? e.code : 'LEDGER_READ_FAILED';
    throw 오류(code, `원장을 다시 읽지 못했다(${e?.code || e?.message || '알 수 없음'})`, { transient: true });
  }
}
/** 연락처 한 곳 다시 읽기 — 읽기 오류는 일시 오류로 던진다(CB2) */
function 연락처다시읽기(dir, id) {
  try { return 연락처읽기({ dir }).contacts[id] || null; } catch (e) {
    const code = 일시실패코드.has(e?.code) ? e.code : 'LEDGER_READ_FAILED';
    throw 오류(code, `연락처를 다시 읽지 못했다(${e?.code || e?.message || '알 수 없음'})`, { transient: true });
  }
}
async function 적재직전확인({ dir, id, stage, org, orgEpoch, 적재전확인, uploadToken, snapshot, 받는주소, 검증 }) {
  // GA12 · GA13: 기관 세대 · 멈춤 상태에 더해 예약 토큰 · 추가 발송 · 회신 · 받는 주소 · 호출자 검증까지 최신 원장 · 연락처로 다시 본다
  const 판정 = (x) => {
    if (!같은세대인가(x, { org, orgEpoch })) return 'ORG_CHANGED';
    if (멈춤상태인가(x, stage)) return 'REPLY_RECEIVED_BEFORE_UPLOAD';
    if (uploadToken && x.drafts?.[stage]?.uploadToken !== uploadToken) return 'UPLOAD_TOKEN_MISMATCH';
    if (snapshot) {
      const 지금 = 발송회신지문(x);
      if (지금.replyCount !== snapshot.replyCount || 지금.repliedAt !== snapshot.repliedAt) return 'REPLY_RECEIVED_BEFORE_UPLOAD';
      if (지금.sentCount !== snapshot.sentCount || 지금.lastSentAt !== snapshot.lastSentAt) return 'SENT_CHANGED_BEFORE_UPLOAD';
    }
    if (받는주소 != null) {
      const c = 유효연락처(연락처다시읽기(dir, id), x);
      if (String(c?.to || '').trim().toLowerCase() !== String(받는주소).trim().toLowerCase()) return 'RECIPIENT_CHANGED';
    }
    if (typeof 검증 === 'function') {
      try { 검증(x); } catch (e) {
        if (e?.transient || 일시실패코드.has(e?.code)) throw e;
        return e?.code || 'VERIFY_FAILED';
      }
    }
    return null;
  };
  const 처음 = 판정(항목다시읽기(dir, id));
  if (처음) return 처음;
  if (typeof 적재전확인 === 'function') {
    let 회신 = false;
    try { 회신 = await 적재전확인(항목다시읽기(dir, id)); } catch (e) { if (e?.transient) throw e; 회신 = false; }
    if (회신 === true) return 'REPLY_RECEIVED_BEFORE_UPLOAD';
  }
  // GB6 · GA12: Gmail 스레드 확인(비동기)을 기다리는 사이 원장 · 연락처가 바뀌었을 수 있어 drafts.create 바로 전에 한 번 더 본다
  return 판정(항목다시읽기(dir, id));
}

/** 승인 요청의 대상 id · 단계 — meta 우선, 없으면 refId(새 꼴 vaultId/id/stage/eN · 옛 꼴 id:stage) */
export function 요청열쇠(it) {
  const m = it?.meta || {};
  if (typeof m.id === 'string' && typeof m.stage === 'string') return { id: m.id, stage: m.stage };
  const r = String(it?.refId || '');
  const 새 = /^([0-9a-f]{32}|novault)\/([^/]+)\/([a-z0-9]+)\/e(\d+)$/.exec(r);
  if (새) return { id: 새[2], stage: 새[3] };
  const 옛 = /^([^:/]+):([a-z0-9]+)$/.exec(r);
  return 옛 ? { id: 옛[1], stage: 옛[2] } : null;
}

/** 팔로업 요청 refId(GC6): 보관함 · 대상 · 단계 · 기관 세대 — 다른 보관함 · 옛 기관의 거절이 새 버튼을 막지 않는다 */
export const 팔로업refId = (vaultId, id, stage, orgEpoch) => `${vaultId || 'novault'}/${id}/${stage}/e${Number(orgEpoch) || 1}`;

/**
 * 다음 팔로업 단계 → 'followup1' | 'followup2' | null (GC7: 실제로 보낸 단계 sentStages 기준)
 *   앞 단계(첫 메일 · 1차 팔로업)를 보내지 않았으면 묻지 않는다. 이 단계 초안을 이미 만들었으면(보내기를 기다리는 중) 묻지 않는다.
 *   같은 스레드로 첫 메일 수정본을 다시 보냈다고 1차 팔로업을 보낸 것으로 치지 않는다.
 */
export function 다음단계(entry, maxFollowups = 2) {
  const 상한 = Math.max(0, Math.min(2, Number(maxFollowups) || 0));
  if ((entry.skippedStages || []).length) return null; // 건너뛰기를 고르신 곳은 더 묻지 않는다
  const 보냄 = 보낸단계들(entry);
  for (const [i, s] of 팔로업단계.slice(0, 상한).entries()) {
    if (보냄.has(s)) continue;
    const 앞 = i === 0 ? 'initial' : 팔로업단계[i - 1];
    if (!보냄.has(앞)) return null;
    if (entry.drafts?.[s] || entry.localDrafts?.[s]) return null;
    return s;
  }
  return null;
}

const 공개상태로 = Object.freeze({ 연락함: '연락함', '답 옴': '답 옴', 멈춤: '보류', 거절: '제외' });

/**
 * 공개 명단 행 값(정형 열만, GA5 화이트리스트 꼴) — 아직 연락하지 않은 항목(찾음 · 초안 준비 · 임시보관함)은 아무 칸도 바꾸지 않는다.
 *   보낸 것(GC7)은 실제로 보낸 단계(sentStages)로 정한다.
 */
export function 공개행값(entry, followupDays, now, maxFollowups = 2) {
  const 상태 = 공개상태로[entry.status];
  if (!상태 || !entry.firstSentAt) return {};
  const 값 = { status: 상태 };
  값.firstContact = kst날짜(Date.parse(entry.firstSentAt));
  값.sentItem = 단계상태요약(entry).sentItemLabel || '-'; // GC7: 기록된 단계만 조합
  const 마지막 = 최대(entry.lastSentAt, entry.repliedAt);
  if (마지막) 값.lastContact = kst날짜(Date.parse(마지막));
  if (상태 === '연락함' && entry.lastSentAt) {
    const stage = 다음단계(entry, maxFollowups);
    값.nextAction = stage ? `${kst날짜(Date.parse(entry.lastSentAt) + followupDays * 하루ms)} ${stage === 'followup1' ? '1차 팔로업' : '2차 팔로업'}` : '답장 확인';
  } else if (상태 === '답 옴') 값.nextAction = '답장 확인';
  else if (상태 === '보류') 값.nextAction = '보류';
  else if (상태 === '제외') 값.nextAction = '종료';
  return 값;
}

/** 기본 알림: 텔레그램 무음 아닌 글 하나 */
async function 기본알림({ text, fetchImpl, env, 대상 }) {
  const { 보내기, 기본대상 } = require('../../lib/텔레그램보내기.js');
  return 보내기(대상 || 기본대상, text, { fetchImpl: fetchImpl || fetch, env: env || process.env });
}

/**
 * 공개 명단 동기화 기본 구현(CA9 · GC8 · GC9) — origin/master에서 임시 detached worktree를 만들고, 그 안에서만 고쳐 바로올리기.js로 올린 뒤 지운다.
 *   updates의 expectedRow와 지금 origin 행이 다르면 그 행은 덮지 않고 skippedConflicts로 돌려준다.
 *   고친 문서는 명단 표 전체 · 문서 전체에 (@synk.im 밖의) 이메일 · 전화번호 꼴이 0건일 때만 올린다(PUBLIC_LIST_PII).
 * run(cmd, args, { cwd }) → { status, stdout, stderr } 주입 가능(시험). 올리기 단계만 따로 바꾸려면 올리기({ worktree, file, message }).
 */
export async function 공개명단동기화({ repo = REPO, updates, message = 'chore(영업): 영업 명단 발송·회신 상태 동기화', run, 올리기, remote = 'origin', branch = 'master' } = {}) {
  const 돌림 = run || ((cmd, args, opt) => spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024, timeout: 10 * 60_000, ...opt }));
  const git = (args, cwd = repo) => {
    const r = 돌림('git', args, { cwd });
    if (r.status !== 0) throw 오류('GIT_FAILED', `git ${args[0]} 실패: ${String(r.stderr || '').slice(0, 300)}`);
    return String(r.stdout || '');
  };
  git(['fetch', remote, branch]);
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-sales-list-'));
  const wt = path.join(자리, 'wt');
  let 붙임 = false;
  try {
    git(['worktree', 'add', '--detach', wt, `${remote}/${branch}`]);
    붙임 = true;
    const 파일 = path.join(wt, 영업명단경로);
    const 원문 = fs.readFileSync(파일, 'utf8');
    const { text: 새글, changed, skippedConflicts } = 영업명단표갱신상세(원문, updates);
    if (!changed) return { ok: true, changed: false, skippedConflicts };
    fs.writeFileSync(파일, 새글);
    if (올리기) {
      const r = await 올리기({ worktree: wt, file: 영업명단경로, message, text: 새글 });
      if (!r?.ok) throw 오류('PUSH_FAILED', r?.error || '올리기 실패');
    } else {
      const r = 돌림(process.execPath, [path.join(wt, 'tools', '바로올리기.js'), 영업명단경로.split(path.sep).join('/'), '-m', message, '--실행'], { cwd: wt });
      if (r.status !== 0) throw 오류('PUSH_FAILED', `바로올리기 실패: ${String(r.stderr || r.stdout || '').slice(-400)}`);
    }
    return { ok: true, changed: true, skippedConflicts };
  } finally {
    if (붙임) { try { git(['worktree', 'remove', '--force', wt]); } catch { /* 아래에서 지운다 */ } }
    try { fs.rmSync(자리, { recursive: true, force: true, maxRetries: 3 }); } catch { /* 무시 */ }
    if (붙임) { try { git(['worktree', 'prune']); } catch { /* 무시 */ } }
  }
}

const 일시실패코드 = new Set(['PDF_RENDER_FAILED', 'SALES_LOCK_BUSY', 'LEDGER_READ_FAILED', 'DRAFT_UPLOAD_IN_PROGRESS', 'EBUSY', 'EPERM', 'EAGAIN', 'EMFILE', 'ENFILE', 'ETIMEDOUT']);
const 공개열들 = Object.freeze(['firstContact', 'sentItem', 'lastContact', 'status', 'nextAction']);

/**
 * 승인 meta와 최신 원장 항목이 그대로인지(GB4 · GC2) → null 또는 까닭 코드
 *   상태 연락함 · 회신 없음 · 마지막 발송 · 보낸 수 · 회신 수가 승인 때와 같고, 팔로업 날이 지났어야 한다.
 */
function 승인그대로인가(e, 약속, { now, 일 }) {
  if (e.status !== '연락함' || e.repliedAt || !e.lastSentAt) return 'STALE_FOLLOWUP';
  if (!약속.lastSentAt || e.lastSentAt !== 약속.lastSentAt) return 'STALE_FOLLOWUP';
  if ((e.sentMessageIds || []).length !== Number(약속.sentCount)) return 'STALE_FOLLOWUP';
  if ((Number(e.replyCount) || 0) !== Number(약속.replyCount)) return 'STALE_FOLLOWUP';
  if (now - Date.parse(e.lastSentAt) < 일 * 하루ms) return 'STALE_FOLLOWUP';
  return null;
}

/**
 * 하루 한 번 동기화 → { ok, execute, warnings, scanned, errors, accountStatus, mailScanSkippedOrFailed, sentDetected, repliesDetected, notified,
 *   followupRequests, blocked, executed, rejected, publicList }
 */
export async function 동기화({
  repo = REPO, dir, sinceDays = 30, defaultFollowupDays = 5, maxFollowups = 2, execute = false, syncPublicList = false, withPdf = false,
  fetchImpl, store, readAccounts, actionEnv, actionStateFile, notify, pushPublicList, now = Date.now(), 액션: 액션모듈, renderPdf, targets: 주입대상, actionTarget,
  clock, allowLegacyNoVaultId = false,
} = {}) {
  // GC9: 예약 시각은 실제로 예약한 때(주입 now에서 흐른 시간만큼 더한 값, 또는 주입 clock)를 쓴다
  const 시작실시각 = Date.now();
  const 시계 = typeof clock === 'function' ? clock : () => now + (Date.now() - 시작실시각);
  const d = 보관폴더확인(dir || 기본보관폴더(), { repo });
  const 시험 = 시험자리인가(d);
  // CA6 · GA3: 시험 자리에서는 가짜 fetch와 별도 액션 상태를 둘 다 주지 않으면 운영 Gmail · 텔레그램을 부르지 않는다
  if (시험 && (!fetchImpl || !actionStateFile)) throw 오류('TEST_ISOLATION', '시험 자리(NODE_TEST_CONTEXT 또는 임시 폴더)에서는 fetchImpl과 actionStateFile을 주입해야 한다', { exitCode: 2 });
  const 액션 = 액션모듈 || require('../../lib/텔레그램액션.js');
  const 액션옵션 = { ...(actionEnv ? { env: actionEnv } : {}), ...(actionStateFile ? { 상태파일: actionStateFile } : {}) };
  const 시각옵션 = { ...액션옵션, 지금: now };
  const 망 = fetchImpl ? { fetchImpl } : {};
  const 보관 = store || (시험 ? null : (await import('../../자동화서버/메일연결.mjs')).보관소);

  const targets = 주입대상 || 전체대상읽기({ repo });
  const 대상표 = new Map(targets.map((t) => [t.id, t]));
  const profile = 프로필읽기({ dir: d });
  // GB1 · GB3: 원장과 세대가 맞는 연락처만 쓴다(옛 기관 연락처는 조회 · 초안 · 동기화 대상에서 빠진다)
  const 원장앞 = 원장읽기({ dir: d });
  const 연락처원본 = 연락처읽기({ dir: d }).contacts;
  const contacts = {};
  for (const [cid, c] of Object.entries(연락처원본 || {})) { const v = 유효연락처(c, 원장앞.entries[cid]); if (v) contacts[cid] = v; }
  const out = {
    ok: true, execute, warnings: [], scanned: [], errors: [], accountStatus: {}, mailScanSkippedOrFailed: false, sentDetected: [], repliesDetected: [], notified: [],
    followupRequests: [], blocked: [], executed: [], rejected: [], publicList: null,
  };

  // 읽기 계정(founder 제외)과 초안 계정 대응(CA7)
  let 읽기원 = [];
  try { 읽기원 = readAccounts ? await readAccounts() : null; } catch (e) { out.errors.push({ account: null, code: e.code || 'READ_ACCOUNTS_FAILED' }); }
  let 읽기계정 = [];
  try { 읽기계정 = readAccounts ? 읽기계정정리(읽기원) : (보관 ? 기본읽기계정(보관) : []); } catch (e) { out.errors.push({ account: null, code: e.code || 'READ_ACCOUNTS_FAILED' }); }
  const 별칭표 = new Map((Array.isArray(읽기원) ? 읽기원 : (읽기원?.accounts || [])).filter((a) => a?.alias || a?.label).map((a) => [String(a.email || '').toLowerCase(), String(a.alias || a.label).slice(0, 30)]));
  let 초안계정 = null, 초안계정고장 = false;
  // CC1: 자격이 깨졌으면 null로 계속 돌려 대기 버튼을 FINGERPRINT_CHANGED로 닫지 않고, 경고만 남기고 이번 회차 ② · ③을 건너뛴다
  try { 초안계정 = 보관 ? 임시보관함계정읽기(보관) : null; } catch (e) { out.warnings.push({ code: e.code || 'DRAFT_ACCOUNT_BROKEN' }); 초안계정고장 = true; }
  const 보내는이메일 = String(profile.보내는이메일 || '').trim().toLowerCase();
  const 읽기주소 = new Set(읽기계정.map((a) => a.email));
  for (const account of new Set([초안계정?.email, 보내는이메일].filter(Boolean))) {
    if (!읽기주소.has(account)) out.warnings.push({ code: 'DRAFT_ACCOUNT_NOT_IN_READ_ACCOUNTS', account });
  }
  const 발신주소 = 보내는주소정하기(profile, 초안계정?.email).from || '';
  const 적재계정 = 초안계정?.email || null;

  // 기관 바인딩(GB2 · CB6): 비공개 연락처 · 원장의 기관이 지금 명단과 다르면 그 대상은 조회 · 팔로업 · 명단에서 뺀다
  const vaultId = execute ? 보관함id({ dir: d }) : (원장앞.vaultId || null);
  // GC3: 조회 시작 때 대상마다 기관 · 세대를 찍어 두고, 결과를 합칠 때(잠금 안) 바뀌었으면 그 대상 결과를 버린다(A→B→A 복귀도 세대가 달라 막힌다)
  const 세대표 = new Map(Object.entries(원장앞.entries).map(([eid, e]) => [eid, { org: e?.org || null, orgEpoch: 세대(e) }]));
  const 세대그대로 = (eid, 지금) => {
    const 찍음 = 세대표.get(eid) || { org: null, orgEpoch: 1 };
    if (!같은세대인가(지금, 찍음)) return false;
    const t = 대상표.get(eid);
    return !(지금?.org && t?.org && 기관정규화(지금.org) !== 기관정규화(t.org));
  };
  const 기관틀림 = new Set();
  for (const t of targets) {
    if (기관맞춤검사(t, contacts[t.id], 원장앞.entries[t.id])) { 기관틀림.add(t.id); out.blocked.push({ id: t.id, stage: null, codes: ['ORG_MISMATCH'] }); }
  }
  const 맞는대상 = targets.filter((t) => !기관틀림.has(t.id));

  // ① 발송 · 회신 조회
  const 조회 = 읽기계정.length
    ? await 발송회신조회({ accounts: 읽기계정, targets: 맞는대상, contacts, ledger: 원장앞.entries, sinceDays, fetchImpl: fetchImpl || globalThis.fetch, now, ownAddresses: [적재계정, 보내는이메일].filter(Boolean) })
    : { results: {}, scanned: [], errors: [], accountStatus: {} };
  out.scanned = 조회.scanned;
  out.accountStatus = 조회.accountStatus || {};
  out.errors.push(...조회.errors);
  const 조회됨 = 조회.scanned.length > 0;
  if (!조회됨) { out.mailScanSkippedOrFailed = true; out.ok = false; } // GB3 · GC1: 원장이 낡았을 수 있어 팔로업을 묻지도 만들지도 않는다
  const 완전조회 = (email) => Boolean(out.accountStatus[email]?.ok && !out.accountStatus[email]?.truncated);
  /** 이 대상이 기대는 메일 계정(GC1): 실제 발송 계정 → 초안 적재 계정 → 보내는 주소 · 연결 계정 */
  const 의존계정 = (e) => {
    if ((e.sentAccounts || []).length) return [...new Set(e.sentAccounts)];
    const 적재 = Object.values(e.drafts || {}).map((x) => String(x?.account || '').toLowerCase()).filter(Boolean);
    if (적재.length) return [...new Set(적재)];
    return [...new Set([보내는이메일, 적재계정].filter(Boolean))];
  };
  const 대상조회됨 = (e) => { const 계정 = 의존계정(e); return 계정.length > 0 && 계정.every(완전조회); };

  const 세대바뀜 = new Set();
  const 반영 = (원장) => {
    out.sentDetected = []; out.repliesDetected = [];
    for (const [id, r] of Object.entries(조회.results)) {
      if (!세대그대로(id, 원장.entries[id])) { 세대바뀜.add(id); continue; }
      const e = 항목다듬기(원장.entries[id]);
      if (!e.org && 대상표.get(id)?.org) e.org = 대상표.get(id).org;
      // GC1: 이미 아는 발송이라도 단계 · 계정이 비어 있으면 채운다(옛 원장 · 앞 회차에 단계를 몰랐던 발송)
      let 보강 = false;
      for (const s of r.sent) {
        if (!e.sentMessageIds.includes(s.messageId)) continue;
        const 이미단계 = Object.values(e.sentStages).some((v) => v?.messageId === s.messageId);
        if (s.stage && 단계들.includes(s.stage) && !e.sentStages[s.stage] && !이미단계) { e.sentStages[s.stage] = { at: s.date, messageId: s.messageId }; 보강 = true; }
        if (s.account && !e.sentAccounts.includes(s.account)) { e.sentAccounts.push(s.account); 보강 = true; }
        if (s.threadId && !e.sentThreadIds.includes(s.threadId)) { e.sentThreadIds.push(s.threadId); 보강 = true; }
      }
      const 새발송 = r.sent.filter((s) => !e.sentMessageIds.includes(s.messageId)).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
      // 옛 원장(sentStages 없음)에 보낸 기록이 있으면 그것을 첫 메일로 먼저 적는다
      if (새발송.length && !Object.keys(e.sentStages).length && e.sentMessageIds.length) e.sentStages.initial = { at: e.firstSentAt, messageId: e.sentMessageIds[0], inferred: true };
      for (const s of 새발송) {
        const stage = s.stage || (!Object.keys(e.sentStages).length && !e.sentMessageIds.length ? 'initial' : null);
        e.sentMessageIds.push(s.messageId);
        if (s.threadId && !e.sentThreadIds.includes(s.threadId)) e.sentThreadIds.push(s.threadId);
        if (s.account && !e.sentAccounts.includes(s.account)) e.sentAccounts.push(s.account);
        if (stage && 단계들.includes(stage) && !e.sentStages[stage]) e.sentStages[stage] = { at: s.date, messageId: s.messageId };
        e.firstSentAt = 최소(e.firstSentAt, s.date);
        e.lastSentAt = 최대(e.lastSentAt, s.date);
      }
      if (새발송.length && ['찾음', '초안 준비', '임시보관함'].includes(e.status)) e.status = '연락함';
      const 새회신 = r.replies.filter((x) => !e.replyMessageIds.includes(x.messageId));
      for (const x of 새회신) {
        e.replyMessageIds.push(x.messageId);
        e.replyLog.push({ messageId: x.messageId, date: x.date, account: x.account });
        e.replyCount = (Number(e.replyCount) || 0) + 1;
        e.repliedAt = 최대(e.repliedAt, x.date);
      }
      if (새회신.length && ['찾음', '초안 준비', '임시보관함', '연락함'].includes(e.status)) e.status = '답 옴';
      if (조회됨) e.lastCheckedAt = new Date(now).toISOString();
      if (새발송.length) out.sentDetected.push({ id, count: 새발송.length });
      if (새회신.length) out.repliesDetected.push({ id, replies: 새회신.map((x) => ({ date: x.date })) });
      if (새발송.length || 새회신.length || 조회됨 || 보강) 원장.entries[id] = e;
    }
    for (const id of 세대바뀜) if (!out.blocked.some((b) => b.id === id && b.codes.includes('ORG_CHANGED'))) out.blocked.push({ id, stage: null, codes: ['ORG_CHANGED'] });
  };
  let 원장;
  if (execute && Object.keys(조회.results).length) 원장 = 원장갱신({ dir: d }, (w) => { 반영(w); return w; });
  else { 원장 = JSON.parse(JSON.stringify(원장앞)); 반영(원장); }

  // 회신 알림(GB7 · GB10 · CB5 · GC13) — 잠금 안에서 notifyingReplyIds로 먼저 예약하고, 성공하면 notifiedReplyIds로, 실패하면 예약을 푼다
  if (execute) {
    const 예약 = 원장갱신({ dir: d }, (w) => {
      const 목록 = [];
      for (const [id, raw] of Object.entries(w.entries)) {
        const t = 대상표.get(id);
        if (!t || 기관틀림.has(id) || 세대바뀜.has(id)) continue;
        const x = 항목다듬기(raw);
        let 바뀜 = false;
        // 오래된 예약(알림 도중 멈춘 회차)은 풀어서 다시 알린다
        const 살아있음 = x.notifyingReplyIds.filter((r) => r && 시계() - (Date.parse(r.at || '') || 0) < 알림예약만료ms);
        if (살아있음.length !== x.notifyingReplyIds.length) { x.notifyingReplyIds = 살아있음; 바뀜 = true; }
        for (const r of x.replyLog) {
          if (x.notifiedReplyIds.includes(r.messageId) || x.notifyingReplyIds.some((n) => n.messageId === r.messageId)) continue;
          // GA14: 예약마다 고유 식별자(notifyToken)를 둔다 — 정리할 때 내 예약만 지운다
          const notifyToken = crypto.randomUUID();
          x.notifyingReplyIds.push({ messageId: r.messageId, at: new Date(시계()).toISOString(), notifyToken });
          // GB8: 알림을 예약한 때의 기관 세대 · 기관을 함께 들고 간다
          목록.push({ id, org: t.org, ...r, notifyToken, 알림세대: 세대(x), 알림기관: x.org || t.org });
          바뀜 = true;
        }
        if (바뀜) w.entries[id] = x;
      }
      return 목록;
    });
    const 결과들 = [];
    for (const x of 예약) {
      const text = `📬 영업 회신이 왔어요\n기관: ${x.org}\n회신 시각: ${kst시각(Date.parse(x.date))}\n계정: ${계정별칭(x.account, 별칭표)}\n받은편지함에서 확인해 주세요.`;
      let 결과;
      try { 결과 = notify ? await notify({ text, id: x.id }) : await 기본알림({ text, fetchImpl, env: actionEnv, 대상: actionTarget }); } catch (err) { 결과 = { ok: false, error: err?.message }; }
      out.notified.push({ id: x.id, ok: 결과?.ok === true });
      결과들.push({ id: x.id, messageId: x.messageId, notifyToken: x.notifyToken, ok: 결과?.ok === true, 알림세대: x.알림세대, 알림기관: x.알림기관 });
    }
    if (결과들.length) {
      원장 = 원장갱신({ dir: d }, (w) => {
        for (const r of 결과들) {
          const x = 항목다듬기(w.entries[r.id]);
          // GB8: 알림을 보내는 사이 --기관바꿈이 일어났으면 새 기관 원장에 옛 회신 id를 적지 않는다
          if (세대(x) !== r.알림세대 || 기관정규화(x.org || r.알림기관 || '') !== 기관정규화(r.알림기관 || '')) continue;
          // GA14: 내 예약(notifyToken 일치)만 지운다 — 내 예약이 만료된 뒤 다른 회차가 새로 잡은 예약은 그대로 둔다
          x.notifyingReplyIds = x.notifyingReplyIds.filter((n) => !(n?.messageId === r.messageId && n?.notifyToken === r.notifyToken));
          if (r.ok && !x.notifiedReplyIds.includes(r.messageId)) x.notifiedReplyIds.push(r.messageId);
          w.entries[r.id] = x;
        }
        return w;
      });
    } else 원장 = 원장읽기({ dir: d });
  }

  // ② 무응답 팔로업 승인 요청(GB5: 실행 회차에서는 ④ 거절 정리 → ③ 승인 실행 뒤에 최신 원장 · 연락처로 평가한다)
  const 팔로업일 = (id) => contacts[id]?.followupDays ?? 대상표.get(id)?.followupDays ?? defaultFollowupDays;
  const 초안꼴 = (t, stage, pdf) => Boolean(pdf) && 제안서첨부단계인가(t, stage);
  const 팔로업요청 = async (원장, 연락처지금) => {
    if (조회됨 && !초안계정고장) {
      for (const [id, raw] of Object.entries(원장.entries)) {
        const e = 항목다듬기(raw);
        const t = 대상표.get(id);
        if (!t || 기관틀림.has(id) || 세대바뀜.has(id) || e.status !== '연락함' || e.repliedAt || !e.lastSentAt) continue;
        // GA4: 회차 도중 기관이 바뀌었으면(최신 원장의 기관명 · 세대가 회차 시작 때 대상과 다름) 버튼을 내지 않는다 —
        //   카드의 기관명과 본문 인사가 언제나 같은 최신 기관을 가리키게 한다
        const 원장기관 = e.orgName || e.org;
        if ((원장기관 && 기관정규화(원장기관) !== 기관정규화(t.org)) || !세대그대로(id, raw)) {
          if (!out.blocked.some((b) => b.id === id && b.codes.includes('ORG_CHANGED'))) out.blocked.push({ id, stage: null, codes: ['ORG_CHANGED'] });
          continue;
        }
        const 일 = 팔로업일(id);
        if (now - Date.parse(e.lastSentAt) < 일 * 하루ms) continue;
        // 12-14: 회사 메일 중계로 보낸 단계가 있는 곳은 새 첫 연락 흐름(첫연락.mjs)이 팔로업까지 맡는다(Gmail 초안 카드를 겹쳐 내지 않는다)
        if (Object.values(e.sentStages || {}).some((v) => v?.channel === 'relay')) continue;
        const stage = 다음단계(e, maxFollowups);
        if (!stage) continue;
        if (!대상조회됨(e)) { out.blocked.push({ id, stage, codes: ['MAIL_SCAN_INCOMPLETE'] }); continue; }
        const contact = 유효연락처(연락처지금[id], e) || {};
        const hasPdf = 초안꼴(t, stage, withPdf);
        let 글;
        try { 글 = 초안문안조립({ target: t, contact, profile, stage, firstSentAt: e.firstSentAt, hasPdf }); } catch (err) { out.blocked.push({ id, stage, codes: [err.code || 'BUILD_FAILED'] }); continue; }
        const 검사 = 체크리스트검사({ target: t, contact, profile, subject: 글.subject, body: 글.body, stage, ledgerEntry: e, hasPdf, fromEmail: 초안계정?.email, now });
        if (!검사.ok) { out.blocked.push({ id, stage, codes: 검사.problems.map((p) => p.code) }); continue; }
        const fingerprint = 팔로업지문({ entry: e, stage, to: contact.to, subject: 글.subject, body: 글.body, fromEmail: 발신주소, draftAccount: 적재계정, withPdf: hasPdf });
        const 경과 = Math.floor((now - Date.parse(e.lastSentAt)) / 하루ms);
        const 미리 = 연락처가리기(글.bodyWithoutSignature).trim(); // 서명(이름 · 연락처) 없는 본문, 메일 · 전화 가림
        const text = [`📨 영업 팔로업 초안을 만들까요?`, `기관: ${t.org}`, `단계: ${단계이름[stage]}`, `첫 연락: ${kst월일(Date.parse(e.firstSentAt))} · 마지막 연락 뒤 ${경과}일 무응답`, `제목: ${연락처가리기(글.subject)}`, '', 미리, '', '승인하시면 Gmail 임시보관함에 초안만 넣어요. 보내기는 직접 해 주세요.'].join('\n');
        const refId = 팔로업refId(vaultId, id, stage, e.orgEpoch);
        const 요청 = { id, stage, refId, fingerprint };
        if (!execute) { out.followupRequests.push({ ...요청, preview: true }); continue; }
        // GA11: 같은 대상 · 단계의 대기 중 버튼(옛 refId 꼴 · 처리 대기 승인 포함)이 이미 있으면 새 refId로 또 묻지 않는다
        const 기존 = 대기버튼찾기(id, stage, refId, e);
        if (기존) { out.followupRequests.push({ ...요청, ok: false, duplicate: true, status: 기존.status, code: 'PENDING_REQUEST_EXISTS' }); continue; }
        const r = await 액션.보내기({
          kind: 'sales-followup', refId, fingerprint, text, okLabel: '📝 팔로업 임시보관함 생성', noLabel: '⏭️ 건너뛰기',
          // GC10 · CC4: 원문 제목 · 주소는 넣지 않는다(해시와 안전한 값만). org · orgEpoch(GC3 · GC4)로 승인 · 거절 때 기관 세대를 대조한다
          meta: {
            id, org: t.org, orgEpoch: e.orgEpoch, stage, vaultId, withPdf: hasPdf, lastSentAt: e.lastSentAt, sentCount: e.sentMessageIds.length, replyCount: Number(e.replyCount) || 0,
            fromEmailHash: 짧은해시(발신주소), draftAccountHash: 짧은해시(적재계정),
          },
          ...(actionTarget ? { 대상: actionTarget } : {}), ...망, ...액션옵션,
        });
        out.followupRequests.push({ ...요청, ok: Boolean(r?.ok), duplicate: Boolean(r?.duplicate), status: r?.status || null, ...(r?.ok ? {} : { error: r?.error }) });
      }
    }
  };
  if (!execute) { await 팔로업요청(원장, 연락처원본); return out; }

  // ③ 승인된 팔로업 실행(이 보관함의 요청이고, 그 대상의 메일 계정 조회가 끝까지 된 회차만)
  const 꾸러미폴더 = path.join(d, '꾸러미');
  const 기본보관함 = 기본보관함인가(d);
  /**
   * 이 보관함의 요청인지(GC5 · GC6) → 'ok' | 'other'(건드리지 않음) | 'stale-legacy'(옛 기관 때 발급한 구버전 버튼 — 안전 종결)
   *   vaultId가 없는 구버전 버튼은 기본 운영 보관함(또는 allowLegacyNoVaultId)이고, 발급 시각이 기관을 바꾼 시각보다 앞서지 않을 때만 받는다.
   */
  const 보관함판정 = (it, entry) => {
    const v = it?.meta?.vaultId;
    if (v != null) {
      if (!(vaultId && v === vaultId)) return 'other';
      // GB4: 세대(orgEpoch) 없이 발급된 직전 버전 버튼도 기관을 바꾼 시각보다 앞서 발급됐으면 옛 기관 것으로 본다(A→B→A 복귀 대비)
      if (it?.meta?.orgEpoch != null) return 'ok';
    } else if (!vaultId || !(기본보관함 || allowLegacyNoVaultId)) return 'other';
    const 바뀜 = Date.parse(entry?.orgChangedAt || '');
    if (!Number.isFinite(바뀜)) return 'ok';
    const 발급 = Date.parse(it.createdAt || it.sentAt || '');
    return Number.isFinite(발급) && 발급 >= 바뀜 ? 'ok' : 'stale-legacy';
  };
  /**
   * 같은 대상 · 단계의 아직 끝나지 않은 버튼(GA11) → 액션 항목 또는 null.
   *   대기(sending · pending) · 처리 대기(approved · executing)이고, 이 보관함 것이며(구버전 버튼은 발급 시각이 기관 교체 뒤),
   *   세대가 적혀 있으면 지금 세대와 같아야 한다(옛 세대 버튼은 승인 때 ORG_CHANGED로 닫히므로 새 세대 버튼을 막지 않는다).
   */
  const 대기버튼찾기 = (id, stage, refId, e) => {
    if (typeof 액션.목록 !== 'function') return null;
    let 목록 = [];
    try { 목록 = 액션.목록(시각옵션) || []; } catch { return null; }
    return 목록.find((it) => {
      if (!it || it.kind !== 'sales-followup' || it.refId === refId || !['sending', 'pending', 'approved', 'executing'].includes(it.status)) return false;
      const 열쇠 = 요청열쇠(it);
      if (!열쇠 || 열쇠.id !== id || 열쇠.stage !== stage) return false;
      if (보관함판정(it, e) !== 'ok') return false;
      return it.meta?.orgEpoch == null || Number(it.meta.orgEpoch) === 세대(e);
    }) || null;
  };
  // ④ 거절 정리(GB5): 거절(건너뛰기)을 먼저 원장 skippedStages에 반영한 뒤 승인 실행 · 새 버튼을 평가한다
  for (const it of 액션.거절목록('sales-followup', 시각옵션)) {
    const 약속 = it.meta || {};
    const 열쇠 = 요청열쇠(it);
    if (!열쇠) continue;
    const { id, stage } = 열쇠;
    const 판정 = 보관함판정(it, 원장읽기({ dir: d }).entries[id]);
    if (판정 === 'other') continue; // GC5
    const 클레임 = 액션.거절클레임(it.token, { kind: 'sales-followup', refId: it.refId, fingerprint: it.fingerprint, ...시각옵션 });
    if (!클레임?.ok) continue;
    // GC4: 거절한 버튼이 옛 기관(세대) 것이면 새 기관 원장에 skippedStages를 적지 않고 액션만 정리한다
    const 적음 = 원장갱신({ dir: d }, (w) => {
      const x = 항목다듬기(w.entries[id]);
      // GA10: 구버전 버튼의 발급 시각 대조를 잠금 안 최신 원장으로 다시 한다
      if (판정 === 'stale-legacy' || 보관함판정(it, x) !== 'ok' || !같은세대인가(x, { org: 약속.org, orgEpoch: 약속.orgEpoch })) return false;
      x.skippedStages = [...new Set([...(x.skippedStages || []), stage])];
      w.entries[id] = x;
      return true;
    });
    await 액션.실행완료(it.token, { execId: 클레임.execId, status: 'done_rejected', summary: JSON.stringify({ id, stage, skipped: 적음, ...(적음 ? {} : { code: 'ORG_CHANGED' }) }), ...망, ...액션옵션 });
    out.rejected.push({ id, stage, ...(적음 ? {} : { orgChanged: true }) });
  }

  for (const it of (조회됨 && !초안계정고장) ? 액션.승인목록('sales-followup', 시각옵션) : []) {
    const 약속 = it.meta || {};
    const 열쇠 = 요청열쇠(it);
    if (!열쇠) continue;
    const { id, stage } = 열쇠;
    const 지금항목 = 항목다듬기(원장읽기({ dir: d }).entries[id]);
    const 판정 = 보관함판정(it, 지금항목);
    if (판정 === 'other') continue; // GC5: 다른 보관함의 요청은 건드리지 않는다
    const 세대틀림 = 판정 === 'stale-legacy' || !같은세대인가(지금항목, { org: 약속.org, orgEpoch: 약속.orgEpoch });
    if (!세대틀림 && !대상조회됨(지금항목)) { out.blocked.push({ id, stage, codes: ['MAIL_SCAN_INCOMPLETE'] }); continue; } // approved로 둔다
    const 클레임 = 액션.실행클레임(it.token, { kind: 'sales-followup', refId: it.refId, fingerprint: it.fingerprint, ...시각옵션 });
    if (!클레임?.ok) continue;
    const 마감 = (status, summary, replyText, error = '') => 액션.실행완료(it.token, { execId: 클레임.execId, status, summary: JSON.stringify(summary), error, replyText, ...망, ...액션옵션 });
    const t = 대상표.get(id);
    if (세대틀림) {
      // GC3 · GC4: 승인 뒤 기관이 바뀌었다 — 외부 적재 없이 failed로 끝내 다시 시도하지 않는다
      await 마감('failed', { id, stage, code: 'ORG_CHANGED' }, `⚠️ ${t?.org || id} 팔로업: 승인하신 뒤 기관이 바뀌어 초안을 만들지 않았어요.`, 'ORG_CHANGED');
      out.executed.push({ id, stage, status: 'failed', code: 'ORG_CHANGED' });
      continue;
    }
    if (!t || !팔로업단계.includes(stage)) { await 마감('failed', { id, stage }, '', 'UNKNOWN_TARGET'); out.executed.push({ id, stage, status: 'failed', code: 'UNKNOWN_TARGET' }); continue; }
    const 이름 = `${t.org} ${단계이름[stage]}`;
    const 영구실패 = async (code, 글 = `⚠️ ${이름} 초안을 만들지 못했어요(${code}). 원인을 확인한 뒤 CLI로 다시 준비해 주세요.`) => {
      await 마감('failed', { id, stage, code }, 글, code);
      out.executed.push({ id, stage, status: 'failed', code });
    };
    /** Gmail을 부르기 전의 일시 실패 — 상한 전이면 다시, 마지막 시도면 실패 답장과 함께 마감(CC3) */
    const 일시실패 = async (code) => {
      if ((Number(it.retryCount) || 0) + 1 >= 재시도상한) {
        await 영구실패(code, `⚠️ ${이름} 초안을 ${재시도상한}번 시도했지만 만들지 못했어요(${code}). 원인을 확인한 뒤 CLI로 다시 준비해 주세요.`);
        return;
      }
      const rr = 액션.실행재시도(it.token, { execId: 클레임.execId, error: code, maxRetries: 재시도상한, ...시각옵션 });
      if (rr?.status === 'failed') {
        const text = `⚠️ ${이름} 초안을 여러 번 시도했지만 만들지 못했어요(${code}). 원인을 확인한 뒤 CLI로 다시 준비해 주세요.`;
        try { await (notify ? notify({ text, id }) : 기본알림({ text, fetchImpl, env: actionEnv, 대상: actionTarget })); } catch { /* 알림 실패는 결과에만 */ }
      }
      out.executed.push({ id, stage, status: rr?.status === 'approved' ? 'retry' : (rr?.status || 'failed'), code });
    };
    const 그사이글 = `⚠️ ${이름}: 그사이 새 연락이나 회신이 확인되어 팔로업 초안 생성을 취소했어요.`;
    const 건너뜀글 = `⚠️ ${이름}: 이 단계는 건너뛰기로 정리되어 팔로업 초안을 만들지 않았어요.`;
    // GB7: 회차 시작 때의 연락처가 아니라 실행 직전 최신 연락처로 만든다(그사이 주소가 바뀌면 지문이 달라 멈춘다)
    let 최신연락처;
    try { 최신연락처 = 연락처읽기({ dir: d }).contacts[id]; } catch (err) { await 일시실패(일시실패코드.has(err?.code) ? err.code : 'LEDGER_READ_FAILED'); continue; }
    const contact = 유효연락처(최신연락처, 지금항목) || {};
    const 받는주소 = String(contact.to || '').trim().toLowerCase();
    const e = 지금항목;
    if (기관틀림.has(id) || 기관맞춤검사(t, contact, e)) { await 영구실패('ORG_MISMATCH'); continue; }
    // GB5: 이미 건너뛰기로 정리된 단계는 승인이 남아 있어도 적재하지 않는다
    if ((e.skippedStages || []).includes(stage)) { await 영구실패('FOLLOWUP_SKIPPED', 건너뜀글); continue; }
    const 일 = 팔로업일(id);
    if (승인그대로인가(e, 약속, { now, 일 })) { await 영구실패('STALE_FOLLOWUP', 그사이글); continue; }
    // GC4: 승인 요청 때의 첨부 여부로 다시 만든다(지금 CLI의 --pdf가 아니라)
    const hasPdf = 초안꼴(t, stage, 약속.withPdf);
    const 만들기 = () => 꾸러미만들기({ target: t, contact, profile, stage, outDir: 꾸러미폴더, privateRoot: d, withPdf: hasPdf, ledgerEntry: e, renderPdf, fromEmail: 초안계정?.email, now });
    let 결과, code = null;
    try {
      const 글 = 초안문안조립({ target: t, contact, profile, stage, firstSentAt: e.firstSentAt, hasPdf });
      const 지문 = (x) => 팔로업지문({ entry: x, stage, to: contact.to, subject: 글.subject, body: 글.body, fromEmail: 발신주소, draftAccount: 적재계정, withPdf: hasPdf });
      if (지문(e) !== it.fingerprint) throw 오류('FINGERPRINT_CHANGED', '승인하신 뒤 초안 내용 · 보내는 주소 · 적재 계정이 바뀌었다');
      // GC2: 예약과 같은 잠금 안에서 최신 원장을 다시 본다(그사이 회신 · 추가 발송 · 지문 변화면 예약하지 않는다)
      const 약속세대 = 약속.orgEpoch ?? 지금항목.orgEpoch;
      const 검증 = (x) => {
        // GA10: 세대 없는 구버전 버튼은 발급 시각 · 기관 교체 시각 대조를 잠금 안 최신 원장으로 다시 한다(A→B→A 경합)
        if (보관함판정(it, x) !== 'ok') throw 오류('ORG_CHANGED', '승인하신 버튼이 기관을 바꾸기 전에 발급됐다');
        if (!같은세대인가(x, { org: 약속.org || t.org, orgEpoch: 약속세대 })) throw 오류('ORG_CHANGED', '승인 뒤 기관이 바뀌었다');
        if ((x.skippedStages || []).includes(stage)) throw 오류('FOLLOWUP_SKIPPED', '이 단계는 건너뛰기로 정리됐다');
        if (승인그대로인가(x, 약속, { now, 일 })) throw 오류('STALE_FOLLOWUP', '승인 뒤 새 연락이나 회신이 기록됐다');
        if (지문(x) !== it.fingerprint) throw 오류('FINGERPRINT_CHANGED', '승인하신 뒤 원장이 바뀌었다');
        // GB7: 잠금 안에서 연락처도 다시 읽어 받는 주소가 그대로인지 본다
        const 지금연락처 = 유효연락처(연락처읽기({ dir: d }).contacts[id], x) || {};
        if (String(지금연락처.to || '').trim().toLowerCase() !== 받는주소) throw 오류('FINGERPRINT_CHANGED', '승인하신 뒤 받는 주소가 바뀌었다');
      };
      if (초안계정) {
        // GC2: 적재 직전에 그 대상 스레드의 최신 회신을 읽기 계정으로 다시 본다(잠금 밖)
        const 기준 = 대조기준(t, contact);
        const 적재전확인 = 읽기계정.length ? (x) => 스레드회신있음({
          accounts: 읽기계정, threadIds: x.sentThreadIds, since: Date.parse(x.lastSentAt || ''), ownAddresses: [적재계정, 보내는이메일].filter(Boolean), 기준, fetchImpl: fetchImpl || globalThis.fetch,
        }) : undefined;
        결과 = await 초안적재({ dir: d, id, stage, target: t, build: 만들기, account: 초안계정, fetchImpl: fetchImpl || globalThis.fetch, now, 실패시: 'local', 검증, orgEpoch: 약속세대, 적재전확인, 받는주소 });
        if (결과.aborted) {
          const 중단글 = {
            ORG_CHANGED: `⚠️ ${이름}: 승인하신 뒤 기관이 바뀌어 초안을 만들지 않았어요.`,
            RECIPIENT_CHANGED: `⚠️ ${이름}: 승인하신 뒤 받는 주소가 바뀌어 초안을 만들지 않았어요. 주소를 확인한 뒤 다시 승인해 주세요.`,
            FINGERPRINT_CHANGED: `⚠️ ${이름}: 승인하신 뒤 초안 내용이나 받는 주소가 바뀌어 초안을 만들지 않았어요.`,
            UPLOAD_TOKEN_MISMATCH: `⚠️ ${이름}: 다른 작업이 같은 초안을 다루고 있어 이번에는 만들지 않았어요.`,
            FOLLOWUP_SKIPPED: 건너뜀글,
          }[결과.code];
          await 영구실패(결과.code, 중단글 || 그사이글);
          continue;
        }
      } else {
        // 연결이 없으면 로컬 .eml만 — 같은 잠금 안에서 검증 · 막음 확인 뒤 기록한다
        const 꾸러미 = 만들기();
        const 기록 = { ...초안기록(d, 꾸러미, now), local: true };
        원장갱신({ dir: d }, (w) => {
          const x = 항목다듬기(w.entries[id]);
          검증(x);
          const 막음 = 초안막음(x, stage, { now });
          if (막음) throw 오류(막음.code, 막음.message);
          x.drafts[stage] = 기록; if (!x.org) x.org = t.org; w.entries[id] = x;
        });
        결과 = { ok: false, local: true, 기록, 꾸러미 };
      }
    } catch (err) {
      if (발송금지오류인가(err)) throw err;
      code = err.code || 'BUILD_FAILED';
      if (code === 'STALE_FOLLOWUP') { await 영구실패(code, 그사이글); continue; }
      if (code === 'ORG_CHANGED') { await 영구실패(code, `⚠️ ${이름}: 승인하신 뒤 기관이 바뀌어 초안을 만들지 않았어요.`); continue; }
      if (code === 'FOLLOWUP_SKIPPED') { await 영구실패(code, 건너뜀글); continue; }
      // Gmail을 부르기 전의 일시 실패(원장 재읽기 실패 CB2 포함)만 여기로 온다
      if (일시실패코드.has(code)) await 일시실패(code);
      else await 영구실패(code);
      continue;
    }
    const 기록 = 결과.기록 || {};
    const eml = 기록.eml || '';
    let status = 'done', 답장;
    if (결과.ok) 답장 = `📝 ${이름} 초안을 Gmail 임시보관함(${계정별칭(초안계정.email, 별칭표)})에 넣었어요. 읽어 보시고 직접 보내 주세요.`;
    else if (결과.local) 답장 = `📝 ${이름} 초안을 로컬 .eml(${eml})로 만들었어요. 임시보관함이 연결되지 않아 넣지 못했어요 — node tools/영업자동화/cli.mjs 임시보관함연결 --실행`;
    else if (결과.uncertain || 결과.needsReconciliation) {
      status = 'needs_reconciliation'; code = 결과.code;
      // GA7: draftId가 없으면(503 등 불확실) 초안이 만들어졌는지 모른다 — 있을 수 있다고만 안내한다
      const 초안있음 = Boolean(기록.draftId || 결과.draftId);
      답장 = 결과.code === 'REPLY_RECEIVED_AFTER_UPLOAD'
        ? (초안있음
          ? `⚠️ ${이름} 초안을 넣는 사이 회신 · 보류가 기록되어 원장에 적지 않았어요. 임시보관함에 들어간 이 초안은 보내지 말고 지워 주세요. 로컬 초안: ${eml}`
          : `⚠️ ${이름} 초안을 넣는 사이 회신 · 보류가 기록되어 원장에 적지 않았어요. 임시보관함에 초안이 만들어졌을 수 있으니 확인 후 정리해 주세요(보내지 마세요). 로컬 초안: ${eml}`)
        : `⚠️ ${이름} 초안을 임시보관함에 넣는 중 결과를 확인하지 못했어요(${결과.code}). 중복을 막으려고 다시 시도하지 않아요. 임시보관함을 확인해 주세요. 로컬 초안: ${eml}`;
    } else {
      status = 'failed'; code = 결과.code;
      답장 = `⚠️ ${이름} 초안을 임시보관함에 넣지 못했어요(${결과.code}). 로컬 초안 ${eml}은 만들어 두었어요. 원인을 확인한 뒤 CLI(임시보관함적재)로 다시 넣어 주세요.`;
    }
    await 마감(status, { id, stage, draftId: 기록.draftId || 결과.draftId || null, local: !결과.ok }, 답장, code || '');
    out.executed.push({ id, stage, status, draftId: 기록.draftId || 결과.draftId || null, local: !결과.ok, ...(code ? { code } : {}) });
  }
  // ② 새 팔로업 버튼(GB5): 거절 · 승인을 반영한 최신 원장과 연락처로 묻는다
  await 팔로업요청(원장읽기({ dir: d }), 연락처읽기({ dir: d }).contacts);

  // ④ 공개 명단 동기화(GB5 · CB1 · GC8): 원장 전체와 지금 명단 칸을 견줘 다른 LAB · PATH 행을 모두(계산 때 본 행 값을 expectedRow로 함께)
  if (syncPublicList) {
    const 최신 = 원장읽기({ dir: d });
    const updates = {};
    for (const [id, raw] of Object.entries(최신.entries)) {
      const t = 대상표.get(id);
      if (!t || !['LAB', 'PATH'].includes(t.brand) || 기관틀림.has(id) || 기관맞춤검사(t, 유효연락처(연락처원본[id], raw), raw)) continue;
      const 값 = 공개행값(항목다듬기(raw), 팔로업일(id), now, maxFollowups);
      if (Object.entries(값).some(([k, v]) => v !== undefined && v !== t[k])) {
        updates[명단열쇠(t.brand, t.org)] = { ...값, expectedRow: Object.fromEntries(공개열들.map((k) => [k, String(t[k] ?? '')])) };
      }
    }
    if (!Object.keys(updates).length) out.publicList = { ok: true, changed: false };
    else {
      try {
        out.publicList = pushPublicList ? await pushPublicList({ repo, updates }) : await 공개명단동기화({ repo, updates });
      } catch (err) { out.publicList = { ok: false, code: err.code || 'PUBLIC_LIST_FAILED', error: String(err.message).slice(0, 300) }; out.ok = false; }
    }
  }
  return out;
}
