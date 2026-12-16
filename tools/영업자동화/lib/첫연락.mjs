// 영업 원장 첫 연락 승인 묶음(2026-12-14). 설계 docs/마케팅/마케팅봇_첫연락_구현설계_20261214.md
//   하루 한 번 첫 연락 카드(10장까지)와 5일 무답 팔로업 카드를 운영 승인함에 세우고, 유호님이 승인한 카드만 회사 메일 중계로 보낸다.
//   받는 사람 주소는 비공개 보관함(첫연락.json, 연락처.json)에만 있다. 버스 항목과 승인함에는 기관, 창구, 메일 도메인과 보낼 글만 싣는다.
//   보내기는 회사 서버(POST /api/ops-approvals/outreach/send)가 승인 기록과 글을 다시 맞춰 본 뒤에만 한다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { 전체대상읽기, 기관정규화 } from './파서.mjs';
import {
  기본보관폴더, 보관폴더확인, 기본보관함인가, 경로들, 연락처읽기, 원장읽기, 프로필읽기, 보관함id, 항목다듬기, 세대, 단계상태요약,
  공용도메인인가, 잠금안, JSON쓰기, 개인정보찾기, 연락처메일인가, 유효연락처,
} from './원장.mjs';

const require = createRequire(import.meta.url);
const { OS잠금 } = require('../../lib/OS잠금.js');
const 기본액션 = () => require('../../lib/텔레그램액션.js');
const 동기모듈 = () => require('../../lib/워크스페이스승인동기.js');

export const 종류 = 'sales-outreach';
export const 하루첫연락 = 10;
export const 하루팔로업 = 10;
export const 팔로업날 = 5;
export const 확인일한도 = 60;
export const 멈춤날 = 2;
export const 맞추기날 = 7;
const 하루ms = 86_400_000;
const 재시도ms = 30 * 60_000;
const 모름재시도ms = 60 * 60_000;
// 버스 실행재시도는 횟수로 닫지 않는다(설계 7.2). 끝은 판정 표와 7일 규칙만 정한다
const 큰재시도 = 1_000_000;
export const 기록파일이름 = '첫연락.json';
export const 실행잠금이름 = '첫연락.run.lock.sqlite';
export const 글틀파일 = fileURLToPath(new URL('../글/첫연락글.json', import.meta.url));
export const 승인함주소 = 'https://workspace.synk.im/?tab=ops-approvals';
export const 끝나지않음 = Object.freeze(['open', 'revise', 'sending', 'needs_reconciliation']);
const 답이후상태 = Object.freeze(['답 옴', '만남', '제안함', '계약', '멈춤', '거절']);
const 고를상태 = Object.freeze(['찾음', '초안 준비', '임시보관함']);
export const 단계이름 = Object.freeze({ initial: '첫 연락', followup1: '첫 팔로업', followup2: '마지막 팔로업' });
const 앞단계 = Object.freeze({ followup1: 'initial', followup2: 'followup1' });
const 다음단계 = Object.freeze({ initial: 'followup1', followup1: 'followup2' });
export const 갈래들 = Object.freeze(['hrd', 'startup', 'korean', 'study']);
export const 갈래이름 = Object.freeze({ hrd: '교육회사와 HRD', startup: '창업과 소상공인 지원기관', korean: '한국어 학습', study: '유학' });
// synk.im/ai/ 공개 쪽의 과정 이름(experiences/synk-home-v2/public/ai/index.html). 공개 쪽에 없는 과정(literacy)은 대표 과정으로 부른다
export const 과정이름 = Object.freeze({
  talk: '비개발자를 위한 실전 AI 업무 활용', report: 'AI 문서와 보고서', automation: 'AI 업무 자동화 입문',
  maker: '코딩 없이 내 도구 만들기', video: 'AI 브랜드 광고 영상 제작', promo: '소상공인 AI 마케팅 콘텐츠 제작',
});
const 길 = Object.freeze({ hrd: '/ai/', startup: '/ai/', korean: '/korean/', study: '/study-abroad/' });
// 아직 사실이 아닌 말(장의 「하지 않을 것」). 글틀과 고쳐 쓴 글 모두 이 말이 있으면 카드를 세우지 않는다
export const 금지말 = Object.freeze(['강사 다수 보유', '다수의 강사', '강사진 보유', '업계 1위', '국내 1위', '합격을 보장', '합격 보장', '100% 합격']);

const 오류 = (code, message, 더 = {}) => Object.assign(new Error(`${code}: ${message}`), { code, ...더 });
const sha = (s) => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
const 한줄 = (v, n = 200) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const 때 = (ms) => new Date(ms).toISOString();

// ── 한국 날짜 ───────────────────────────────────────────────────────────────
const KST = 9 * 3_600_000;
export const 한국날 = (ms) => new Date(ms + KST).toISOString().slice(0, 10);
export const 날더하기 = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 하루ms).toISOString().slice(0, 10);
export const 날차 = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 하루ms);
const 한국분 = (ms) => { const d = new Date(ms + KST); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const 날말 = (day) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;
const 월일 = (ms) => 날말(한국날(ms));
const 다음한국자정 = (ms) => Date.parse(`${날더하기(한국날(ms), 1)}T00:00:00Z`) - KST;
const 날꼴 = /^\d{4}-\d\d-\d\d$/;

// ── 대상 · 글 ───────────────────────────────────────────────────────────────
export function 갈래(t) {
  if (t?.brand === 'SHIFT') return t.group === '교육회사·HRD' ? 'hrd' : t.group === '창업·소상공인 지원기관' ? 'startup' : null;
  if (t?.brand === 'LAB') return 'korean';
  if (t?.brand === 'PATH') return 'study';
  return null;
}
/** 글에 부를 기관 이름 — 연락처의 표시 이름이 있으면 그것, 없으면 목록 이름에서 끝 괄호(약칭)를 뗀다 */
export const 기관말 = (t, c) => {
  const 원 = 한줄(c?.orgDisplay || t?.org, 120);
  return 원.replace(/\s*\([^()]*\)\s*$/, '').trim() || 원;
};
/** 받는 분 호칭 — 「기관 창구 담당자님」. 「대표 문의」처럼 창구가 따로 없거나 기관 이름에 이미 든 창구는 기관 이름만 */
export function 받는분(t, c) {
  const 기관 = 기관말(t, c);
  const 창 = 한줄(c?.window, 80).replace(/\s*문의$/, '').replace(/\s*대표$/, '').trim();
  if (!창 || 창 === '대표' || 기관.replace(/\s/g, '').includes(창.replace(/\s/g, ''))) return `${기관} 담당자님`;
  return `${기관} ${창} 담당자님`;
}
export const 과정 = (t) => 과정이름[t?.shiftLecture] || 과정이름.talk;
/** 본문 링크 — 유입 길 표시는 ?from=out-<대상 id 소문자>(팔로업은 -f1 · -f2). 승인함 가림이 남기는 꼴과 같다 */
export function 링크(t, stage) {
  const c = 갈래(t);
  if (!c) throw 오류('NO_CATEGORY', `${t?.id}는 첫 연락 갈래가 아니다`);
  const 꼬리 = stage === 'followup1' ? '-f1' : stage === 'followup2' ? '-f2' : '';
  return `https://synk.im${길[c]}?from=out-${String(t.id).toLowerCase()}${꼬리}`;
}
export function 서명(profile) {
  const 이름 = 한줄(profile?.강사이름, 40);
  const 직함 = 한줄(profile?.직함, 60);
  if (!이름) throw 오류('PROFILE_INCOMPLETE', '비공개 프로필에 강사 이름이 없다');
  return 직함 ? `${이름} 드림\n${직함}` : `${이름} 드림`;
}
/** 글 첫머리의 보내는 사람 — 「SYNK 대표 양유호」처럼 비공개 프로필의 직함과 이름(서명과 같은 값) */
export function 보내는분(profile) {
  const 이름 = 한줄(profile?.강사이름, 40);
  if (!이름) throw 오류('PROFILE_INCOMPLETE', '비공개 프로필에 강사 이름이 없다');
  return [한줄(profile?.직함, 60), 이름].filter(Boolean).join(' ');
}

/** 카드 상세에서 보낼 글을 꺼낸다 — 회사 서버의 outreachLetter와 같은 꼴(「…\n\n제목\n<한 줄>\n\n본문\n<끝까지>」).
 *  승인하는 사람이 읽은 제목 칸과 본문 칸 전체가 곧 보낼 글이라, 일부만 맞는 글은 세우지도 보내지도 않는다(12-14 GPT GA1) */
export function 상세편지(상세) {
  if (typeof 상세 !== 'string') return null;
  const 머리 = '\n\n제목\n', 사이 = '\n\n본문\n', at = 상세.indexOf(머리);
  if (at < 0) return null;
  const 시작 = at + 머리.length, 끝 = 상세.indexOf('\n', 시작);
  if (끝 < 0 || 상세.slice(끝, 끝 + 사이.length) !== 사이) return null;
  const subject = 상세.slice(시작, 끝), body = 상세.slice(끝 + 사이.length);
  return subject && body ? { subject, body } : null;
}
const 같은편지 = (상세, card) => { const 편지 = 상세편지(상세); return Boolean(편지 && 편지.subject === card.subject && 편지.body === card.body); };

export function 글틀읽기(파일 = 글틀파일) {
  let v;
  try { v = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^﻿/, '')); } catch { throw 오류('TEMPLATES_BROKEN', '첫연락글.json을 읽지 못했다'); }
  if (v?.schema !== 'synk-sales-outreach-templates/v1' || !v.templates || typeof v.templates !== 'object') throw 오류('TEMPLATES_BROKEN', '첫연락글.json의 꼴이 틀리다');
  for (const c of 갈래들) for (const s of Object.keys(단계이름)) {
    const t = v.templates[c]?.[s];
    if (typeof t?.subject !== 'string' || typeof t?.body !== 'string' || !t.subject.trim() || !t.body.trim()) throw 오류('TEMPLATES_BROKEN', `${c} ${s} 글이 없다`);
  }
  return v.templates;
}

/** 글틀에 자리표시를 채운다 → { subject, body, link, 서명 } */
export function 글짓기({ target, contact, profile, stage, 글틀 }) {
  const t = 글틀?.[갈래(target)]?.[stage];
  if (!t) throw 오류('NO_TEMPLATE', `${target?.id} ${stage} 글틀이 없다`);
  const 값 = { 받는분: 받는분(target, contact), 기관: 기관말(target, contact), 링크: 링크(target, stage), 과정: 과정(target), 서명: 서명(profile), 보내는분: 보내는분(profile) };
  const 채움 = (s) => String(s).replace(/\{(받는분|기관|링크|과정|서명|보내는분)\}/g, (_, k) => 값[k]);
  return { subject: `[SYNK] ${한줄(채움(t.subject), 200)}`, body: 채움(t.body).replace(/\r\n?/g, '\n').trim(), link: 값.링크, 서명: 값.서명 };
}

/** 보낼 글 검사 → 문제 코드 목록(빈 목록이면 통과) */
export function 글검사({ subject, body, link, 서명: 서명글 }) {
  const 문제 = [];
  const s = String(subject ?? ''), b = String(body ?? '');
  if (!s.startsWith('[SYNK] ') || s.length <= 7) 문제.push('SUBJECT_HEAD');
  if (s.length > 150) 문제.push('SUBJECT_LONG');
  if (/[\u0000-\u001f\u007f]/.test(s)) 문제.push('SUBJECT_CONTROL');
  if (!b.trim() || b.length > 4000) 문제.push('BODY_LENGTH');
  if (/[\u0000-\u0009\u000b-\u001f\u007f]/.test(b)) 문제.push('BODY_CONTROL');
  if (/\{[^{}\n]{1,20}\}/.test(`${s}\n${b}`)) 문제.push('PLACEHOLDER_LEFT');
  const 링크들 = `${s}\n${b}`.match(/https?:\/\/[^\s<>"')]+/g) || [];
  if (링크들.length !== 1 || 링크들[0] !== link) 문제.push('LINK');
  if (개인정보찾기(`${s}\n${b}`).length) 문제.push('CONTACT_INFO');
  if (금지말.some((x) => `${s}\n${b}`.includes(x))) 문제.push('NOT_YET_TRUE');
  if (서명글 && !b.endsWith(서명글)) 문제.push('SIGNATURE');
  // 승인함 가림을 거쳐도 글이 그대로여야 한다(가림에 걸리면 보인 글과 보낼 글이 달라진다)
  const 모습 = 동기모듈().상세모습;
  if (모습(s) !== s || 모습(b) !== b) 문제.push('MASK_CHANGES_TEXT');
  return 문제;
}

// ── 비공개 첫 연락 기록 ────────────────────────────────────────────────────
const 빈기록 = () => ({ schema: 'synk-sales-outreach/v1', vaultId: null, builtOn: null, cards: {}, stops: {}, stall: null });
export function 기록읽기(dir) {
  const 파일 = path.join(dir, 기록파일이름);
  let t;
  try { t = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return 빈기록(); throw e; }
  let v;
  try { v = JSON.parse(t.replace(/^﻿/, '')); } catch { throw 오류('OUTREACH_FILE_BROKEN', '첫연락.json이 깨져 있다'); }
  const 객체 = (x) => x && typeof x === 'object' && !Array.isArray(x);
  if (v?.schema !== 'synk-sales-outreach/v1' || !객체(v.cards) || !객체(v.stops)) throw 오류('OUTREACH_FILE_BROKEN', '첫연락.json의 꼴이 틀리다');
  return v;
}
/** 원장과 같은 OS 잠금(원장.lock.sqlite) 안에서 기록을 고친다 */
export function 기록갱신(dir, fn) {
  return 잠금안({ dir }, (d, 잠금) => {
    const v = 기록읽기(d);
    const r = fn(v);
    잠금.지키기();
    JSON쓰기(path.join(d, 기록파일이름), v);
    return r;
  });
}
/** 원장과 기록을 한 잠금 안에서 함께 고친다(원장을 먼저 쓴다. 기록 쓰기 전에 끊기면 다음 회차가 원장의 같은 열쇠로 맞춘다) */
function 함께갱신(dir, fn) {
  return 잠금안({ dir }, (d, 잠금) => {
    const 원장 = 원장읽기({ dir: d });
    const 기록 = 기록읽기(d);
    const r = fn(원장, 기록);
    잠금.지키기();
    JSON쓰기(경로들(d).원장, 원장);
    JSON쓰기(path.join(d, 기록파일이름), 기록);
    return r;
  });
}

export const refId만들기 = (vaultId, id, stage, epoch) => `${vaultId}/${id}/${stage}/e${epoch}`;
const 아이디 = (refId) => String(refId || '').split('/')[1] || '';
export const 주소해시 = (to) => sha(String(to ?? '').trim().toLowerCase()).slice(0, 16);
export const 글해시 = (subject, body) => sha(`${subject}\u0000${body}`);
/** 카드 지문 — 종류, refId, 세움 차례(gen), 받는 주소, 제목, 본문. 같은 곳 같은 단계를 다시 세우면(고쳐 씀, 풀고 다시) 차례가 올라 새 지문이 된다 */
export const 카드지문 = (card) => sha([종류, card.refId, String(card.gen || 1), card.to, card.subject, card.body].join('\u0000')).slice(0, 32);
/** 중계 열쇠 — 같은 카드 같은 글이면 같은 열쇠다(중계는 같은 열쇠를 7일 동안 한 번만 보낸다) */
export const 열쇠 = (card) => `sales-outreach:${card.id.toLowerCase()}${(card.gen || 1) > 1 ? `-g${card.gen}` : ''}:${card.stage}:e${card.orgEpoch}:${card.mailHash.slice(0, 12)}`;

// ── 원장 판정 ───────────────────────────────────────────────────────────────
/** 어떤 흐름으로든 이곳에 보낸 적이 있는가 */
export const 보낸적있음 = (e) => Boolean(e?.firstSentAt || e?.lastSentAt || (e?.sentMessageIds || []).length
  || Object.keys(e?.sentStages || {}).length || (e?.manualSent || []).length);
/** 이곳에 보낸 것이 모두 회사 메일 중계로 보낸 것인가(옛 Gmail 흐름으로 보낸 곳의 팔로업은 이 흐름이 맡지 않는다) */
export const 중계만보냄 = (e) => !(e?.sentMessageIds || []).length && Object.values(e?.sentStages || {}).every((v) => v?.channel === 'relay')
  && (e?.manualSent || []).every((m) => m?.channel === 'relay');
/** 다음 팔로업 단계(중계로 보낸 앞 단계가 있고 이 단계를 아직 안 보낸 곳) */
export function 다음팔로업(e) {
  const s = e?.sentStages || {};
  const 요약 = 단계상태요약(e);
  if (s.initial?.channel === 'relay' && !s.followup1 && !요약.hasSent('followup1')) return 'followup1';
  if (s.followup1?.channel === 'relay' && !s.followup2 && !요약.hasSent('followup2')) return 'followup2';
  return null;
}
/** 자동 첫 연락에 쓸 수 있는 연락처인가 → 문제 코드(빈 글이면 통과) */
export function 연락처문제(contact, entry, { now, 확인일보기 = false, target = null } = {}) {
  if (!contact || !연락처메일인가(contact)) return 'CONTACT_NOT_MAIL';
  if (contact.confirmed !== true) return 'CONTACT_UNCONFIRMED';
  if (contact.personal === true) return 'CONTACT_PERSONAL';
  if ((contact.lang || 'ko') !== 'ko') return 'CONTACT_LANG';
  if (!진짜날(String(contact.checkedOn || ''))) return 'CONTACT_UNCHECKED';
  const 도메인 = String(contact.to).trim().toLowerCase().split('@')[1] || '';
  if (!도메인 || 공용도메인인가(도메인)) return 'CONTACT_PUBLIC_DOMAIN';
  if (!유효연락처(contact, entry)) return 'CONTACT_ORG_CHANGED';
  // 같은 번호에 다른 기관이 오른 대상 목록은 옛 기관의 연락처를 쓰지 않는다(12-14 GPT GB3). 어느 기관의 연락처인지 적혀 있지 않아도 쓰지 않는다(12-14 GPT 다시 Q10)
  if (target) { const 기관 = 기관문제(target, contact, entry); if (기관) return 기관; }
  if (확인일보기) {
    const 차 = 날차(한국날(now), contact.checkedOn);
    if (차 < 0) return 'CONTACT_CHECKED_FUTURE';
    if (차 > 확인일한도) return 'CONTACT_STALE';
  }
  return '';
}
const 진짜날 = (s) => 날꼴.test(s) && Number.isFinite(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
/** 대상 목록의 기관과 연락처 · 원장에 적힌 기관을 맞춘다 → '' | 'CONTACT_ORG_UNKNOWN'(어디에도 기관이 적혀 있지 않음) | 'TARGET_ORG_CHANGED' */
function 기관문제(target, contact, entry) {
  const 목록 = 기관정규화(String(target?.org || ''));
  if (!목록) return 'TARGET_ORG_CHANGED';
  const 적힌 = [contact?.org, entry?.org].map((o) => String(o || '').trim()).filter(Boolean);
  if (!적힌.length) return 'CONTACT_ORG_UNKNOWN';
  return 적힌.every((o) => 기관정규화(o) === 목록) ? '' : 'TARGET_ORG_CHANGED';
}
/** 이미 쓴 받는 주소(해시) — 보냈거나 보내는 중이거나 나갔을 수 있는 카드의 주소, 그리고 어떤 흐름으로든 연락한 곳의 지금 주소(12-14 GPT GB1) */
function 쓴주소들(기록, 원장, 연락처들, { 빼고 = '' } = {}) {
  const s = new Set(Object.values(기록.cards).filter((c) => c && c.id !== 빼고 && (c.state === 'sent' || 끝나지않음.includes(c.state) || c.maybeSent)).map((c) => c.toHash));
  for (const [id, e] of Object.entries(원장.entries || {})) {
    const c = 연락처들[id];
    if (id !== 빼고 && c && 연락처메일인가(c) && (보낸적있음(e) || e?.drafts?.initial)) s.add(주소해시(c.to));
  }
  return s;
}
/** 카드 상세의 출처 — 받는 주소가 섞이지 않게 쿼리와 조각을 떼고 메일 주소 꼴은 가린다(12-14 GPT GB6). 길에 %40으로 적힌 주소도 가린다(12-14 GPT 다시 Q13) */
const 주소가림 = (s) => String(s || '').replace(/[^\s@()<>]+(?:@|%40)[^\s@()<>]+/gi, '(메일 주소 가림)');
function 출처말(contact) {
  let 주소 = '';
  try {
    const u = new URL(String(contact?.sourceUrl || ''));
    let 길 = u.pathname;
    try { 길 = decodeURIComponent(길); } catch { /* 풀 수 없는 길은 그대로 가린다 */ }
    주소 = `${u.origin}${길}`;
  } catch { 주소 = ''; }
  return 주소가림(한줄(주소, 300)) || 주소가림(한줄(contact?.sourceNote, 200)) || '출처 기록 없음';
}
const 끝안난카드있음 = (기록, id) => Object.values(기록.cards).some((c) => c?.id === id && 끝나지않음.includes(c.state));
/** 원장에 중계 발송을 적는다(같은 열쇠로 두 번 적어도 한 번 적은 것과 같다, 설계 4.1) */
export function 원장에보냄적기(원장, card, at, key) {
  const e = 항목다듬기(원장.entries[card.id]);
  if (!e.sentStages[card.stage]) e.sentStages[card.stage] = { at, channel: 'relay', key, subject: card.subject };
  if (!e.manualSent.some((m) => m?.key === key)) e.manualSent.push({ stage: card.stage, subject: card.subject, messageId: null, threadId: null, registeredAt: at, channel: 'relay', key });
  if (!e.firstSentAt) e.firstSentAt = at;
  if (!e.lastSentAt || Date.parse(at) > Date.parse(e.lastSentAt)) e.lastSentAt = at;
  if (고를상태.includes(e.status)) e.status = '연락함';
  원장.entries[card.id] = e;
}

// ── 카드 ────────────────────────────────────────────────────────────────────
/** 승인함 카드 상세. 받는 사람 주소는 싣지 않는다(메일 도메인만) */
export function 카드글({ target, contact, card, 앞보낸날 = '' }) {
  const 도메인 = String(card.to).split('@')[1] || '';
  const 창구 = 주소가림(한줄(contact?.window, 80));
  const 왜 = 주소가림(한줄(target?.brand === 'SHIFT' ? target.type : target?.contactRole, 200)) || '대상 목록에 올린 곳';
  const 출처 = 출처말(contact);
  const 확인 = 날꼴.test(String(contact?.checkedOn || '')) ? `${날말(contact.checkedOn)} 확인` : '확인일 없음';
  const 다음 = card.stage === 'followup2' ? '이 메일이 마지막이에요. 답이 없어도 더 보내지 않아요.'
    : `오늘 보내면 ${날말(날더하기(card.batch, 팔로업날))}까지 답이 없을 때 ${단계이름[다음단계[card.stage]]} 카드가 올라와요.`;
  return [
    `받는 곳: ${기관말(target, contact)}${창구 ? ` ${창구}` : ''} (메일 도메인 ${도메인})`,
    `왜 이곳인지: ${왜}`,
    `연락처 출처: ${출처} (${확인})`,
    `갈래와 단계: ${갈래이름[card.category]}, ${단계이름[card.stage]}`,
    ...(앞보낸날 ? [`앞서 보낸 날: ${앞보낸날}`] : []),
    `다음 따라갈 날: ${다음}`,
    ...(card.feedback ? [`고친 까닭: ${한줄(card.feedback, 300)}`] : []),
    '',
    '제목',
    card.subject,
    '',
    '본문',
    card.body,
  ].join('\n');
}

/** 하루 상한 — 오늘(한국 날짜) 중계로 보낸 것과 지금 보내는 중인 것을 단계 묶음(첫 연락, 팔로업)별로 센다 */
export function 상한참(기록, stage, now) {
  const 오늘 = 한국날(now);
  const 같은묶음 = (s) => (stage === 'initial' ? s === 'initial' : s !== 'initial');
  const n = Object.values(기록.cards).filter((c) => c && 같은묶음(c.stage)
    && ((c.state === 'sent' && c.sentAt && 한국날(Date.parse(c.sentAt)) === 오늘) || c.state === 'sending')).length;
  return n >= (stage === 'initial' ? 하루첫연락 : 하루팔로업);
}

// ── 바깥 의존(시험이 바꿔 넣는다) ───────────────────────────────────────────
export async function 기본고쳐쓰기({ 앞제목, 앞본문, 고칠점, 갈래말, 단계말, 링크: 링크값, 서명: 서명글 }) {
  const { 부르기 } = require('../../lib/제미나이구독호출.js');
  const 틀 = { type: 'object', properties: { subject: { type: 'string' }, body: { type: 'string' } }, required: ['subject', 'body'] };
  const 지시 = [
    '너는 SYNK 대표가 기관 담당자에게 보내는 영업 메일을 다듬는 작가다. 아래 앞 글을 대표가 남긴 고칠 점 한 줄에 맞춰 고쳐 써라.',
    '지킬 것:',
    '1. 앞 글에 있는 사실만 쓴다. 새 숫자, 실적, 기관 이름, 약속을 지어내지 않는다.',
    `2. 본문의 주소는 이 링크 하나만 글자 그대로 한 줄에 둔다: ${링크값}`,
    '3. 메일 주소와 전화번호를 넣지 않는다.',
    `4. 본문 맨 끝은 「감사합니다.」 다음 줄부터 이 서명을 글자 그대로 둔다:\n${서명글}`,
    '5. 제목은 [SYNK] 머리 없이 60자 안, 본문은 1,500자 안이다. 담당자에게 말하듯 자연스러운 한국어로 쓰고 가운뎃점과 줄표를 쓰지 않는다.',
    '6. 받는 분 호칭과 첫인사는 앞 글 그대로 둔다.',
    '',
    `갈래: ${갈래말}, 단계: ${단계말}`,
    `고칠 점: ${고칠점}`,
    '',
    `앞 제목: ${앞제목}`,
    '앞 본문:',
    앞본문,
    '',
    'JSON {"subject": "...", "body": "..."} 하나만 답한다.',
  ].join('\n');
  // 12-16 유호님 「이것도 전부 옮겨」: 카본은 Gemini Ultra 웹이 먼저 받고(같은 답 꼴), 막히면 agy로 한 번 넘긴다.
  const 답 = await 부르기({ model: 'gemini-4-carbon', thinking: 'high', 역할: '기본', timeoutMs: 6 * 60_000, schema: 틀, prompt: 지시, 웹먼저: true });
  const 글 = typeof 답?.text === 'string' ? 답.text : JSON.stringify(답 ?? null);
  const v = JSON.parse(글.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
  return { subject: String(v?.subject ?? ''), body: String(v?.body ?? '') };
}
async function 기본회신조회(o) { return (await import('./지메일.mjs')).발송회신조회(o); }
async function 기본반송찾기(o) { return (await import('./지메일.mjs')).반송조회(o); }
async function 기본읽기계정() { return (await import('./지메일.mjs')).기본읽기계정(); }
async function 기본주고받음조회(o) { return (await import('./지메일.mjs')).주고받음조회(o); }

const 같은경로 = (a, b) => {
  const 풀기 = (p) => { const q = path.resolve(String(p || '')); return process.platform === 'win32' ? q.toLowerCase() : q; };
  return 풀기(a) === 풀기(b);
};

// ── 회차 ────────────────────────────────────────────────────────────────────
/**
 * 첫 연락 회차 → 결과 요약(받는 주소 없음)
 *   명령 '첫연락': 받은 결정 처리, 그날 첫 회차(08:30 이후)면 묶음 만들기. '첫연락결정': 결정 처리만.
 *   실행이 아니면(미리 보기) 아무것도 쓰거나 보내지 않고 고를 곳만 보인다.
 * deps: ws(작업실 연결 손잡이를 돌려주는 함수), 동기화(승인함 동기화 함수), 액션 · 액션상태파일 · 액션환경(승인 버스), 대상들, 글틀,
 *       고쳐쓰기, 회신조회, 반송찾기, 주고받음조회, 읽기계정, now(숫자나 함수), 운영자리시험(시험에서 운영 자리처럼 다룰 때)
 */
export async function 첫연락회차({
  dir, 명령 = '첫연락', 실행 = false, env = process.env, now, 대상들, 글틀, 액션: 주입액션, 액션상태파일, 액션환경, ws, 동기화,
  고쳐쓰기 = 기본고쳐쓰기, 회신조회 = 기본회신조회, 반송찾기 = 기본반송찾기, 주고받음조회 = 기본주고받음조회, 읽기계정 = 기본읽기계정, 운영자리시험, 묶음강제 = false,
} = {}) {
  if (!['첫연락', '첫연락결정'].includes(명령)) throw 오류('BAD_COMMAND', `모르는 명령: ${명령}`);
  const d = 보관폴더확인(dir || 기본보관폴더(env));
  const 지금 = () => (typeof now === 'function' ? now() : (now ?? Date.now()));
  const 액션 = 주입액션 || 기본액션();
  const 액션옵션 = { env: 액션환경 || env, ...(액션상태파일 ? { 상태파일: 액션상태파일 } : {}) };
  // 운영 자리 판정: 보관함과 승인 버스가 둘 다 운영 기본 자리이거나 둘 다 따로 둔 자리여야 한다(운영 카드를 남의 기록으로 보내지 않게)
  const 버스파일 = 액션.상태경로(액션옵션.env, 액션상태파일);
  const 버스운영 = 액션.운영기본상태경로들(액션옵션.env).some((p) => 같은경로(p, 버스파일));
  const 원장운영 = 기본보관함인가(d, env);
  const 시험운영 = Boolean(env.NODE_TEST_CONTEXT) && typeof 운영자리시험 === 'boolean';
  if (실행 && !시험운영 && 원장운영 !== 버스운영) {
    throw 오류('ISOLATION_MISMATCH', 원장운영 ? '운영 보관함은 운영 승인 버스로만 돌린다' : '따로 둔 보관함은 따로 둔 승인 버스로만 돌린다', { exitCode: 2 });
  }
  if (env.NODE_TEST_CONTEXT && 실행 && (!ws || !(액션상태파일 || 액션옵션.env.SYNK_TELEGRAM_ACTIONS_STATE))) {
    throw 오류('TEST_ISOLATION', '시험 자리에서는 작업실 연결(ws)과 승인 버스 state를 주입해야 한다', { exitCode: 2 });
  }
  const 대상목록 = 대상들 || 전체대상읽기();
  const ctx = {
    d, 지금, 액션, 액션옵션, 액션상태파일, ws, 동기화, 고쳐쓰기, 회신조회, 반송찾기, 주고받음조회, 대상목록,
    대상표: new Map(대상목록.map((t) => [t.id, t])),
    글틀: () => 글틀 || 글틀읽기(),
    읽기계정: (() => { let 값 = null; return async () => { if (!값) { try { 값 = (await 읽기계정()) || []; } catch { 값 = []; } } return 값; }; })(),
  };
  if (!실행) return 미리보기(ctx, 명령);

  const 잠금 = OS잠금(path.join(d, 실행잠금이름), { 기다림ms: 0 });
  if (잠금.busy) return { ok: true, busy: true, 명령, 말: '다른 회차가 돌고 있어요. 이번 회차는 쉬어요.' };
  try {
    ctx.vaultId = 보관함id({ dir: d });
    기록갱신(d, (기록) => {
      if (!기록.vaultId) 기록.vaultId = ctx.vaultId;
      else if (기록.vaultId !== ctx.vaultId) throw 오류('VAULT_MISMATCH', '첫연락.json이 다른 보관함의 기록이다');
    });
    const 프로필 = 프로필읽기({ dir: d });
    ctx.우리주소 = [프로필.보내는이메일, 'hello@synk.im'].map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);
    const out = { ok: true, 명령, 결정: 빈결정(), 묶음: null };
    await 결정처리(ctx, out);
    if (명령 === '첫연락') {
      const 기록 = 기록읽기(d);
      const 오늘 = 한국날(지금());
      if (기록.builtOn !== 오늘 && (묶음강제 || 한국분(지금()) >= 8 * 60 + 30)) await 묶음만들기(ctx, out, 프로필);
    }
    return out;
  } finally { 잠금.풀기(); }
}

const 빈결정 = () => ({ 보냄: [], 막힘: [], 미룸: [], 건너뜀: [], 고칠점: [], 확인필요: [], 상한대기: [] });
const 내것 = (ctx) => (it) => it?.kind === 종류 && typeof it.refId === 'string' && it.refId.startsWith(`${ctx.vaultId}/`);

async function 결정처리(ctx, out) {
  const { 액션, 액션옵션, 지금 } = ctx;
  const 고름 = 내것(ctx);
  // ① 끊긴 실행 이어받기(앞 회차가 보내는 도중 끊김). 실행 잠금을 쥔 이 회차만 한다
  const 기록 = 기록읽기(ctx.d);
  for (const it of 액션.목록({ ...액션옵션, 지금: 지금() }).filter(고름).filter((x) => ['executing', 'needs_reconciliation'].includes(x.status))) {
    const card = 기록.cards[it.refId];
    if (!card || card.token !== it.token || !['open', 'sending', 'sent'].includes(card.state)) continue;
    const r = 액션.실행이어받기(it.token, { kind: 종류, refId: it.refId, fingerprint: it.fingerprint, ...액션옵션, 지금: 지금() });
    if (r?.ok) await 보내기처리(ctx, out, { item: r.item, execId: r.execId, 이어받음: true });
  }
  // ② 거절(건너뛰기, 고칠 점)
  for (const it of 액션.거절목록(종류, { ...액션옵션, 지금: 지금() }).filter(고름)) await 거절처리(ctx, out, it);
  // ③ 승인 — 오래된 결정부터
  const 승인들 = 액션.승인목록(종류, { ...액션옵션, 지금: 지금() }).filter(고름)
    .sort((a, b) => (Date.parse(a.decidedAt || '') || 0) - (Date.parse(b.decidedAt || '') || 0) || (a.seq || 0) - (b.seq || 0));
  if (승인들.length && !ctx.ws) { out.결정.미룸.push({ id: '', code: 'ISOLATED_NO_SEND' }); return; }
  for (const it of 승인들) {
    const 지금기록 = 기록읽기(ctx.d);
    const card = 지금기록.cards[it.refId];
    // 새로 보내는 카드(open)는 클레임 전에 하루 상한을 본다. 버스의 승인은 시간이 지나도 남으니 다음 날 오래된 것부터 나간다
    if (card && card.token === it.token && card.state === 'open' && 상한참(지금기록, card.stage, 지금())) { out.결정.상한대기.push(card.id); continue; }
    const c = 액션.실행클레임(it.token, { kind: 종류, refId: it.refId, fingerprint: it.fingerprint, ...액션옵션, 지금: 지금() });
    if (c?.ok) await 보내기처리(ctx, out, { item: c.item, execId: c.execId, 이어받음: false });
  }
}

async function 거절처리(ctx, out, it) {
  const { 액션, 액션옵션, 지금 } = ctx;
  const c = 액션.거절클레임(it.token, { kind: 종류, refId: it.refId, fingerprint: it.fingerprint, ...액션옵션, 지금: 지금() });
  if (!c?.ok) return;
  const 고칠점 = typeof c.item?.feedback === 'string' ? 한줄(c.item.feedback, 600) : '';
  const id = 아이디(it.refId);
  let 글 = '건너뛰었어요. 이곳에는 다시 보내지 않아요.';
  try {
    기록갱신(ctx.d, (기록) => {
      const card = 기록.cards[it.refId];
      if (!card || card.token !== it.token || card.state !== 'open') { 글 = '정리했어요.'; return; }
      const t = 때(지금());
      if (고칠점) {
        card.state = 'revise'; card.feedback = 고칠점; card.updatedAt = t;
        글 = '고칠 점을 받았어요. 다음 묶음에 다시 써서 올려요.';
        out.결정.고칠점.push(id);
      } else {
        card.state = 'skipped'; card.closedAt = t; card.reason = 'skip';
        기록.stops[card.id] = { reason: 'skip', stage: card.stage, at: t };
        out.결정.건너뜀.push(id);
      }
    });
  } catch { return; } // 기록을 못 적으면 거절 정리를 마감하지 않는다(버스가 정리 한도 뒤 거절로 되돌려 다음 회차가 다시 한다)
  await 액션.실행완료(it.token, { execId: c.execId, status: 'done_rejected', summary: 글, replyText: 글, ...액션옵션 });
}

const 막음 = (code, 말, reason = 'blocked') => ({ ok: false, code, 말, reason });
/** 보내기 직전 재확인 가운데 보관 폴더만 읽는 것(설계 7.2의 3~5). 조회와 연결을 기다린 뒤 부르기 직전에 한 번 더 부른다 */
function 동기확인(ctx, card) {
  const { d } = ctx;
  const target = ctx.대상표.get(card.id);
  if (!target) return 막음('TARGET_GONE', '대상 목록에서 빠진 곳이에요');
  // 3. 연락처가 그대로 쓸 수 있다
  const 원장 = 원장읽기({ dir: d });
  const entry = 항목다듬기(원장.entries[card.id]);
  const 연락처들 = 연락처읽기({ dir: d }).contacts || {};
  const contact = 연락처들[card.id];
  const 연락처막음 = 연락처문제(contact, entry, { target });
  if (연락처막음) return 막음(연락처막음, '연락처가 바뀌었거나 이 흐름에 쓸 수 없어요');
  if (String(contact.to).trim().toLowerCase() !== String(card.to).trim().toLowerCase()) return 막음('CONTACT_CHANGED', '카드를 만든 뒤 받는 주소가 바뀌었어요');
  if (세대(entry) !== card.orgEpoch) return 막음('ORG_EPOCH', '카드를 만든 뒤 기관 정보가 바뀌었어요');
  if (!card.org || 기관정규화(String(card.org)) !== 기관정규화(String(target.org || ''))) return 막음('TARGET_ORG_CHANGED', '카드를 만든 뒤 대상 목록의 기관이 바뀌었어요');
  // 4. 그 단계를 보낸 기록이 없다(옛 Gmail 흐름 포함)
  if (단계상태요약(entry).hasSent(card.stage)) return 막음('ALREADY_SENT', '이 단계는 이미 보냈어요');
  // 옛 흐름은 Gmail 초안을 올리는 순간 원장에 초안 기록을 남긴다. 그 단계의 초안이 있는 곳은 Gmail에서 보냈을 수 있어 보내지 않는다(12-14 GPT 다시 2)
  if (entry.drafts?.[card.stage]) return 막음('OLD_DRAFT', '옛 Gmail 흐름으로 이 단계의 초안을 만든 곳이에요');
  if (card.stage === 'initial' && 보낸적있음(entry)) return 막음('ALREADY_CONTACTED', '이곳에는 이미 보낸 메일이 있어요');
  if (card.stage === 'initial' && 쓴주소들(기록읽기(d), 원장, 연락처들, { 빼고: card.id }).has(card.toHash)) return 막음('SAME_ADDRESS', '같은 주소로 다른 곳에 이미 보냈거나 보내는 중이에요');
  if (card.stage !== 'initial') {
    if (entry.sentStages?.[앞단계[card.stage]]?.channel !== 'relay') return 막음('NO_PREVIOUS', '앞 단계 메일을 회사 메일로 보낸 기록이 없어요');
    if (!중계만보냄(entry)) return 막음('OTHER_CHANNEL_SENT', '다른 길로 보낸 메일이 있는 곳이에요');
  }
  // 5. 답이 오거나 멈춘 곳이 아니다
  if (답이후상태.includes(entry.status) || entry.repliedAt) return 막음('REPLIED_OR_CLOSED', '답이 왔거나 멈춘 곳이에요', 'replied');
  if (기록읽기(d).stops[card.id]) return 막음('STOPPED', '멈춘 곳이에요');
  return { ok: true, target, contact, entry };
}

/** 보내기 직전 재확인(설계 7.2의 1~6) → { ok } | { ok: false, code, 말, reason } | { 미룸: true, code } */
async function 재확인(ctx, { item, card }) {
  // 1. 운영 승인함에서 승인한 카드이고, 승인함에 보인 상세의 제목 칸과 본문 칸이 보낼 글 그대로다
  if (item.channel !== 'workspace' || item.decidedSource !== 'workspace') return 막음('NOT_WORKSPACE', '운영 승인함에서 승인한 카드가 아니에요');
  const 보임 = 동기모듈().상세보임(item.displayText || '');
  if (!같은편지(보임, card)) return 막음('DETAIL_MISMATCH', '승인함에 보인 글과 보낼 글이 달라요');
  const 앞 = 동기확인(ctx, card);
  if (!앞.ok) return 앞;
  // 6. 팔로업이면 그곳의 회신과 반송, 다른 길로 보낸 메일을 지금 본다(읽기 전용)
  if (card.stage !== 'initial') {
    const r = await 실시간조회(ctx, { target: 앞.target, contact: 앞.contact, entry: 앞.entry, to: card.to, stage: card.stage });
    if (!r.ok) return { 미룸: true, code: r.code };
    if (r.replied) return 막음('REPLIED', '답장이 와 있어요', 'replied');
    if (r.bounced) return 막음('BOUNCED', '앞서 보낸 메일이 반송됐어요', 'bounced');
    if (r.다른길) return 막음('OTHER_CHANNEL_SENT', '다른 길로 보낸 메일이 있는 곳이에요');
  } else if (!card.maybeSent) {
    // 첫 연락도 원장 동기화 전에 Gmail로 이 곳의 등록 주소와 주고받은 메일이 있는지 지금 본다(읽기 전용, 12-14 GPT 다시 r3 GA1 · GA2).
    // 나갔을 수도 있는 카드를 다시 부를 때는 서버가 같은 열쇠로 거르므로 보지 않는다(우리 중계가 보낸 메일을 다른 길로 오인하지 않게)
    const r = await 주고받음확인(ctx, { target: 앞.target, contact: 앞.contact });
    if (!r.ok) return { 미룸: true, code: r.code };
    if (r.exchanged) return 막음('MAIL_EXCHANGED', '최근 30일 안에 이 곳의 등록 주소와 주고받은 메일이 있어요');
  }
  return { ok: true };
}

/** 첫 연락 직전: 등록 주소와 최근 30일 안에 주고받은 메일이 있는지 → { ok, exchanged, code } (읽기 계정 하나라도 실패하면 ok: false) */
async function 주고받음확인(ctx, { target, contact }) {
  const 계정 = await ctx.읽기계정();
  if (!계정.length) return { ok: false, code: 'NO_READ_ACCOUNTS' };
  let r;
  try { r = await ctx.주고받음조회({ accounts: 계정, target, contact, sinceDays: 30, now: ctx.지금() }); } catch { return { ok: false, code: 'MAIL_READ_FAILED' }; }
  const 상태들 = Object.values(r?.accountStatus || {});
  if (r?.ok !== true || (r?.errors || []).length || !상태들.length || 상태들.some((s) => !s?.ok)) return { ok: false, code: 'MAIL_READ_FAILED' };
  return { ok: true, exchanged: r.exchanged === true };
}

/** 한 곳의 회신과 반송을 지금 찾는다 → { ok, replied, bounced, code } (읽기 계정 하나라도 실패하거나 덜 읽으면 ok: false) */
async function 실시간조회(ctx, { target, contact, entry, to, stage }) {
  const 계정 = await ctx.읽기계정();
  if (!계정.length) return { ok: false, code: 'NO_READ_ACCOUNTS' };
  let r;
  try {
    r = await ctx.회신조회({ accounts: 계정, targets: [target], contacts: { [target.id]: contact }, ledger: { [target.id]: entry }, sinceDays: 30, now: ctx.지금(), ownAddresses: ctx.우리주소 || [] });
  } catch { return { ok: false, code: 'MAIL_READ_FAILED' }; }
  const 상태들 = Object.values(r?.accountStatus || {});
  if ((r?.errors || []).length || !상태들.length || 상태들.some((s) => !s?.ok || s?.truncated)) return { ok: false, code: 'MAIL_READ_FAILED' };
  const replied = (r?.results?.[target.id]?.replies || []).length > 0;
  // 원장 동기화 전에 Gmail로 이 단계나 앞 단계 뒤의 영업 메일을 보냈으면 다른 길로 보낸 것이다(12-14 GPT GB2)
  const 앞때 = Date.parse(entry?.sentStages?.[앞단계[stage]]?.at || '');
  const 다른길 = (r?.results?.[target.id]?.sent || []).some((s) => s?.stage === stage || (Number.isFinite(앞때) && Date.parse(s?.date || '') > 앞때));
  let b;
  try { b = await ctx.반송찾기({ accounts: 계정, to, since: Date.parse(entry.firstSentAt || ''), now: ctx.지금() }); } catch { return { ok: false, code: 'BOUNCE_READ_FAILED' }; }
  if (!b?.ok) return { ok: false, code: 'BOUNCE_READ_FAILED' };
  return { ok: true, replied, bounced: b.bounced === true, 다른길 };
}

/** 서버 보내기 요청의 오류를 판정한다 → { outcome: not_sent | refused | maybe, code } */
function 요청오류판정(e) {
  const s = Number(e?.status);
  if ([401, 403, 404, 405, 429].includes(s)) return { outcome: 'not_sent', code: `http_${s}` };
  if (s >= 400 && s < 500) return { outcome: 'refused', code: 한줄(e?.data?.code, 60) || `http_${s}` };
  return { outcome: 'maybe', code: s ? `http_${s}` : 'network' };
}

async function 보내기처리(ctx, out, { item, execId, 이어받음 }) {
  const { d, 액션, 액션옵션, 지금 } = ctx;
  const id = 아이디(item.refId);
  const 마감 = (status, 글, 까닭 = '') => 액션.실행완료(item.token, { execId, status, summary: 글, ...(까닭 ? { error: 까닭 } : {}), replyText: 글, ...액션옵션 });
  const 미룸 = (ms, 까닭) => { out.결정.미룸.push({ id, code: 까닭 }); return 액션.실행재시도(item.token, { execId, maxRetries: 큰재시도, error: 까닭, retryDelayMs: ms, ...액션옵션, 지금: 지금() }); };
  const 카드고침 = (fn) => 기록갱신(d, (기록) => { const c = 기록.cards[item.refId]; if (c && c.token === item.token) fn(c, 기록); return c ? { ...c } : null; });
  const 닫기 = (state, { stop, code } = {}) => 카드고침((c, 기록) => {
    const t = 때(지금());
    c.state = state; c.closedAt = t; c.reason = code || stop || state;
    if (stop) 기록.stops[c.id] = { reason: stop, stage: c.stage, at: t, ...(code ? { code } : {}) };
  });

  let card = 기록읽기(d).cards[item.refId];
  // 2. 비공개 카드가 있고 버스 지문과 기록으로 다시 계산한 지문이 같다
  if (!card || card.token !== item.token || card.fingerprint !== item.fingerprint || 카드지문(card) !== card.fingerprint || 글해시(card.subject, card.body) !== card.mailHash) {
    out.결정.막힘.push({ id, code: 'CARD_MISMATCH' });
    // 같은 토큰의 비공개 카드는 닫아 그곳과 하루 자리를 푼다. 보내기를 시작했던 카드는 확인 필요로 둔다(12-14 GPT GB13)
    if (card && card.token === item.token && 끝나지않음.includes(card.state)) {
      const 모름 = card.state === 'sending' || card.maybeSent === true;
      try { 닫기(모름 ? 'needs_reconciliation' : 'blocked', { stop: 모름 ? 'reconcile' : 'blocked', code: 'CARD_MISMATCH' }); } catch { /* 다음 회차가 다시 본다 */ }
    }
    await 마감('failed', '보내지 않았어요: 이 카드의 비공개 기록이 맞지 않아요', 'CARD_MISMATCH');
    return;
  }
  if (card.state === 'sent') { await 마감('done', `${월일(Date.parse(card.sentAt))} 보냄`); return; }
  if (!['open', 'sending'].includes(card.state)) { await 마감('failed', '보내지 않았어요: 이미 닫힌 카드예요', `CARD_${String(card.state).toUpperCase()}`); return; }
  const key = 열쇠(card);
  if (card.sendKey && card.sendKey !== key) { out.결정.막힘.push({ id, code: 'KEY_CHANGED' }); 닫기('needs_reconciliation', { stop: 'reconcile', code: 'KEY_CHANGED' }); await 마감('needs_reconciliation', '보냈는지 확인이 필요해요', 'KEY_CHANGED'); return; }
  // 원장에 같은 열쇠로 보낸 기록이 있으면 이미 나간 것이다(원장을 적은 뒤 기록을 적기 전에 끊긴 회차)
  const 원장앞 = 항목다듬기(원장읽기({ dir: d }).entries[card.id]);
  const 적힌 = 원장앞.sentStages?.[card.stage];
  if (card.sendKey && 적힌?.key === card.sendKey) {
    try { 카드고침((c) => { c.state = 'sent'; c.sentAt = 적힌.at; c.closedAt = 때(지금()); }); } catch { await 미룸(재시도ms, 'RECORD_WRITE'); return; }
    out.결정.보냄.push({ id, stage: card.stage });
    await 마감('done', `${월일(Date.parse(적힌.at))} 보냄`);
    return;
  }
  // 보내는 중으로 남은 카드는 앞 호출이 나갔을 수도 있다(이어받은 회차든, 결과를 적지 못한 회차든, 12-14 GPT GB12)
  if (card.state === 'sending' && !card.maybeSent) {
    try { card = 카드고침((c) => { c.maybeSent = true; c.firstMaybeAt = c.firstMaybeAt || 때(지금()); }) || card; } catch { await 미룸(재시도ms, 'RECORD_WRITE'); return; }
  }
  // 7일 규칙 — 나갔는지 모르는 채 7일이 지나면 더 부르지 않고 사람에게 넘긴다
  if (card.maybeSent && card.sendingAt && 지금() - Date.parse(card.sendingAt) > 맞추기날 * 하루ms) {
    try { 닫기('needs_reconciliation', { stop: 'reconcile', code: 'MAYBE_7D' }); } catch { await 미룸(재시도ms, 'RECORD_WRITE'); return; }
    out.결정.확인필요.push(id);
    await 마감('needs_reconciliation', '보냈는지 확인이 필요해요. 회사 메일 보낸 기록을 봐 주세요.', 'MAYBE_7D');
    return;
  }
  // 상한(이어받은 open 카드도 상한을 지킨다)
  if (card.state === 'open' && 상한참(기록읽기(d), card.stage, 지금())) { out.결정.상한대기.push(id); await 액션.실행재시도(item.token, { execId, maxRetries: 큰재시도, error: 'DAILY_CAP', retryDelayMs: Math.max(60_000, 다음한국자정(지금()) + 5 * 60_000 - 지금()), ...액션옵션, 지금: 지금() }); return; }

  // 나갔을 수도 있는 카드는 sent 아니면 확인 필요로만 끝난다
  const 막힘처리 = async (판정) => {
    if (card.maybeSent) {
      try { 닫기('needs_reconciliation', { stop: 'reconcile', code: 판정.code }); } catch { await 미룸(재시도ms, 'RECORD_WRITE'); return; }
      out.결정.확인필요.push(id);
      await 마감('needs_reconciliation', `보냈는지 확인이 필요해요: ${판정.말}`, 판정.code);
      return;
    }
    try { 닫기('blocked', { stop: ['replied', 'bounced'].includes(판정.reason) ? 판정.reason : 'blocked', code: 판정.code }); } catch { await 미룸(재시도ms, 'RECORD_WRITE'); return; }
    out.결정.막힘.push({ id, code: 판정.code });
    await 마감('failed', `보내지 않았어요: ${판정.말}`, 판정.code);
  };
  const 판정 = await 재확인(ctx, { item, card });
  if (판정.미룸) { await 미룸(재시도ms, 판정.code); return; }
  if (!판정.ok) { await 막힘처리(판정); return; }

  // 회사 서버에 먼저 잇고, 이은 뒤 연락처 · 원장 · 멈춤을 한 번 더 본다(조회와 연결을 기다리는 사이 바뀐 것은 보내지 않는다, 12-14 GPT GB4)
  let 손잡이 = null;
  try { 손잡이 = await ctx.ws(); } catch { 손잡이 = null; }
  if (!손잡이) { await 미룸(재시도ms, 'connect'); return; }

  // 보내기 — 마지막 확인과 열쇠 · 보내는 중 표시를 원장과 같은 잠금 안에서 함께 한다. 그 사이에 다른 작업이 연락처나 원장을 바꾸지 못한다(12-14 GPT 다시 Q11)
  let 다시 = 막음('CARD_MISMATCH', '이 카드의 비공개 기록이 맞지 않아요');
  try {
    card = 카드고침((c) => {
      다시 = 동기확인(ctx, c);
      if (!다시.ok) return;
      c.sendKey = key; c.state = 'sending'; c.attempts = (Number(c.attempts) || 0) + 1; c.sendingAt = c.sendingAt || 때(지금());
    }) || card;
  } catch { await 미룸(재시도ms, 'RECORD_WRITE'); return; }
  if (!다시.ok) { await 막힘처리(다시); return; }
  let 답;
  try {
    답 = await 손잡이.post('/api/ops-approvals/outreach/send', { approvalId: card.approvalId, fingerprint: card.fingerprint, key, to: card.to, subject: card.subject, body: card.body, confirmSend: true });
  } catch (e) { 답 = 요청오류판정(e); }
  const outcome = ['sent', 'not_sent', 'maybe', 'rejected', 'refused'].includes(답?.outcome) ? 답.outcome : 'maybe';
  const code = 한줄(답?.code, 60);
  if (outcome === 'sent') {
    const at = Number.isFinite(Date.parse(답.sentAt || '')) ? 때(Date.parse(답.sentAt)) : 때(지금());
    let 세대바뀜 = false;
    try {
      함께갱신(d, (원장, 기록) => {
        // 보내는 사이 기관이 바뀌었으면(--기관바꿈) 새 기관 원장에는 적지 않고 카드에만 보냄으로 남긴다(12-14 GPT GB5)
        세대바뀜 = 세대(항목다듬기(원장.entries[card.id])) !== card.orgEpoch;
        if (!세대바뀜) 원장에보냄적기(원장, card, at, key);
        const c = 기록.cards[item.refId];
        if (c && c.token === item.token) { c.state = 'sent'; c.sentAt = at; c.closedAt = 때(지금()); if (세대바뀜) c.reason = 'ORG_EPOCH_AFTER_SEND'; }
      });
    } catch {
      // 메일은 나갔다. 다음 회차가 같은 열쇠로 다시 부르면 서버가 「이미 보냄」으로 답하고 그때 원장을 적는다
      try { 카드고침((c) => { c.maybeSent = true; c.firstMaybeAt = c.firstMaybeAt || 때(지금()); }); } catch { /* 다음 회차가 이어받는다 */ }
      await 미룸(재시도ms, 'LEDGER_WRITE');
      return;
    }
    out.결정.보냄.push({ id, stage: card.stage, ...(세대바뀜 ? { code: 'ORG_EPOCH_AFTER_SEND' } : {}) });
    await 마감('done', 세대바뀜 ? `${월일(Date.parse(at))} 보냄(보내는 사이 기관 정보가 바뀌어 새 기관 원장에는 적지 않았어요)` : `${월일(Date.parse(at))} 보냄`);
    return;
  }
  if (outcome === 'not_sent') {
    try { if (!card.maybeSent) 카드고침((c) => { c.state = 'open'; }); } catch { /* 보내는 중으로 남아도 같은 열쇠로만 이어 간다 */ }
    const 다음날 = code === 'server_cap' || 답?.retryNextDay === true;
    await 미룸(다음날 ? Math.max(60_000, 다음한국자정(지금()) + 5 * 60_000 - 지금()) : 재시도ms, code || 'not_sent');
    return;
  }
  if (outcome === 'maybe') {
    try { 카드고침((c) => { c.maybeSent = true; c.firstMaybeAt = c.firstMaybeAt || 때(지금()); }); } catch { /* 다음 회차가 이어받으며 붙인다 */ }
    await 미룸(모름재시도ms, code || 'maybe');
    return;
  }
  if (outcome === 'rejected') {
    // 중계가 이 글을 거절했다. 같은 열쇠는 앞에서도 나가지 않았다(나갔다면 「이미 보냄」으로 답한다)
    try { 닫기('failed', { stop: 'failed', code: code || 'relay_rejected' }); } catch { await 미룸(재시도ms, 'RECORD_WRITE'); return; }
    out.결정.막힘.push({ id, code: code || 'relay_rejected' });
    await 마감('failed', '보내지 않았어요: 회사 메일이 이 글을 받지 않았어요', code || 'relay_rejected');
    return;
  }
  // refused: 서버가 승인 기록과 맞지 않는다며 부르지 않았다
  try {
    if (card.maybeSent) 닫기('needs_reconciliation', { stop: 'reconcile', code: code || 'server_refused' });
    else 닫기('blocked', { stop: 'blocked', code: code || 'server_refused' });
  } catch { await 미룸(재시도ms, 'RECORD_WRITE'); return; }
  if (card.maybeSent) { out.결정.확인필요.push(id); await 마감('needs_reconciliation', '보냈는지 확인이 필요해요', code || 'server_refused'); return; }
  out.결정.막힘.push({ id, code: code || 'server_refused' });
  await 마감('failed', '보내지 않았어요: 회사 서버가 승인 기록과 맞지 않는다고 했어요', code || 'server_refused');
}

// ── 묶음 ────────────────────────────────────────────────────────────────────
async function 동기화부르기(ctx, 시간제한ms) {
  if (typeof ctx.동기화 !== 'function') return null;
  try {
    const r = await ctx.동기화({ env: ctx.액션옵션.env, ...(ctx.액션상태파일 ? { 액션상태파일: ctx.액션상태파일 } : {}), 시간제한ms });
    return { ok: r?.ok === true, ...(r?.skipped ? { skipped: true } : {}), ...(r?.timeout ? { timeout: true } : {}) };
  } catch { return { ok: false }; }
}

async function 카드세우기(ctx, 묶음, { target, contact, entry, stage, 글, 앞카드, feedback = null, 앞보낸날 = '', revisions = 0 }) {
  const { d, 액션, 액션옵션, 지금 } = ctx;
  const 오늘 = 한국날(지금());
  const epoch = 세대(entry);
  const refId = refId만들기(ctx.vaultId, target.id, stage, epoch);
  const card = {
    refId, id: target.id, stage, orgEpoch: epoch, org: target.org, category: 갈래(target), to: String(contact.to).trim(), toHash: 주소해시(contact.to),
    mailHash: 글해시(글.subject, 글.body), subject: 글.subject, body: 글.body, link: 글.link, batch: 오늘, createdAt: 때(지금()),
    gen: (Number(앞카드?.gen) || 0) + 1, fingerprint: '', token: null, approvalId: null, state: 'open', feedback, revisions,
    sendKey: null, sendingAt: null, maybeSent: false, attempts: 0, sentAt: null, closedAt: null, reason: null,
  };
  card.fingerprint = 카드지문(card);
  const 상세 = 카드글({ target, contact, card, 앞보낸날 });
  const 보임 = 동기모듈().상세보임(상세);
  if (상세.length > 4500) { 묶음.못세움.push({ id: target.id, stage, code: 'DETAIL_LONG' }); return null; }
  if (!같은편지(보임, card)) { 묶음.못세움.push({ id: target.id, stage, code: 'DETAIL_MASK' }); return null; }
  const 기관 = 기관말(target, contact);
  const r = await 액션.보내기({
    kind: 종류, refId, fingerprint: card.fingerprint, text: 상세, okLabel: '이대로 보내기', noLabel: '건너뛰기',
    meta: {
      cardTitle: `${단계이름[stage]}: ${기관}`,
      cardSummary: `${갈래이름[card.category]} 갈래의 ${단계이름[stage]} 메일이에요.`,
      stage, batch: 오늘, nextOn: stage === 'followup2' ? '' : 날더하기(오늘, 팔로업날), toHash: card.toHash, mailHash: card.mailHash,
    },
    // 첫 연락은 다른 종류의 채널 설정과 상관없이 운영 승인함에만 올린다
    env: { ...(액션옵션.env || process.env), SYNK_OPS_APPROVAL_CHANNEL: 'workspace' },
    ...(액션옵션.상태파일 ? { 상태파일: 액션옵션.상태파일 } : {}),
  });
  if (!r?.ok || r.status !== 'pending' || !/^[0-9a-f]{10}$/.test(String(r.token || ''))) {
    묶음.못세움.push({ id: target.id, stage, code: r?.duplicate ? 'SAME_CARD_CLOSED' : 'BUS_SEND_FAILED' });
    return null;
  }
  card.token = r.token;
  card.approvalId = `act:${r.token}`;
  기록갱신(d, (기록) => { 기록.cards[refId] = card; });
  return card;
}

async function 묶음만들기(ctx, out, 프로필) {
  const { d, 액션, 액션옵션, 지금 } = ctx;
  const 오늘 = 한국날(지금());
  const 묶음 = out.묶음 = { 오늘, 멈춤: false, 고쳐씀: [], 팔로업: [], 첫연락: [], 못세움: [], 동기화: null };
  // 1. 승인함 동기화를 기다려 결정을 받고 결정 처리를 한 번 더 한다
  if (ctx.동기화) {
    묶음.동기화앞 = await 동기화부르기(ctx, 60_000);
    // 결정을 받아 오지 못했으면(일시 네트워크 오류 · 시간 초과 · 잠금) 낡은 대기로 멈춤과 남은 자리를 셈하지 않는다. 오늘 묶음을 만든 것으로도
    // 적지 않아 다음 30분 회차가 다시 해 본다(12-15 카본 끝판 C). 동기화를 끈 자리(건너뜀)는 ok로 와서 그대로 간다
    if (묶음.동기화앞 && 묶음.동기화앞.ok !== true) { 묶음.못세움.push({ id: '', stage: '', code: 'SYNC_BEFORE_FAILED' }); return; }
    await 결정처리(ctx, out);
  }
  // 2. 멈춤 — 결정 없이 기다리는 카드 가운데 묶음 날이 오늘보다 이틀 이상 앞선 것이 있으면 새 카드(첫 연락, 팔로업)를 만들지 않는다
  const 대기 = 액션.목록({ ...액션옵션, 지금: 지금() }).filter(내것(ctx)).filter((it) => it.status === 'pending');
  const 오래된 = 대기.filter((it) => 날꼴.test(String(it.meta?.batch || '')) && 날차(오늘, it.meta.batch) >= 멈춤날);
  묶음.멈춤 = 오래된.length > 0;
  기록갱신(d, (기록) => { 기록.stall = 묶음.멈춤 ? { since: 기록.stall?.since || 때(지금()), cards: 오래된.length } : null; });
  let 글틀;
  try { 글틀 = ctx.글틀(); 서명(프로필); } catch (e) { 묶음.못세움.push({ id: '', stage: '', code: e.code || 'TEMPLATES_BROKEN' }); return; }
  // 끊겼다가 다시 도는 회차도 오늘 이미 세운 카드를 센다(12-14 GPT GB14)
  const 오늘카드 = Object.values(기록읽기(d).cards).filter((c) => c?.batch === 오늘);
  const 세움 = { initial: 오늘카드.filter((c) => c.stage === 'initial').length, followup: 오늘카드.filter((c) => c.stage !== 'initial').length };

  // 3. 고칠 점 카드 다시 쓰기(멈춤이어도 한다. 새 곳을 늘리지 않는다)
  for (const card of Object.values(기록읽기(d).cards).filter((c) => c?.state === 'revise')) {
    const 묶음칸 = card.stage === 'initial' ? 'initial' : 'followup';
    if (세움[묶음칸] >= (묶음칸 === 'initial' ? 하루첫연락 : 하루팔로업)) continue;
    const target = ctx.대상표.get(card.id);
    const 원장 = 원장읽기({ dir: d });
    const entry = 항목다듬기(원장.entries[card.id]);
    const contact = 연락처읽기({ dir: d }).contacts?.[card.id];
    const 닫음 = (code, reason = 'blocked') => 기록갱신(d, (기록) => {
      const c = 기록.cards[card.refId]; if (!c || c.token !== card.token) return;
      const t = 때(지금()); c.state = 'blocked'; c.closedAt = t; c.reason = code;
      기록.stops[c.id] = { reason, stage: c.stage, at: t, code };
    });
    let 막힘 = !target ? 'TARGET_GONE' : 연락처문제(contact, entry, { target }) || (String(contact.to).trim().toLowerCase() !== card.to.toLowerCase() ? 'CONTACT_CHANGED' : '')
      || (세대(entry) !== card.orgEpoch ? 'ORG_EPOCH' : '')
      // 카드를 세운 뒤 대상 목록의 기관이 바뀌었거나 옛 흐름이 초안을 만들었으면 다시 쓰지 않는다(12-14 GPT 다시 Q10 · 다시 2)
      || (!card.org || 기관정규화(String(card.org)) !== 기관정규화(String(target.org || '')) ? 'TARGET_ORG_CHANGED' : '')
      || (단계상태요약(entry).hasSent(card.stage) ? 'ALREADY_SENT' : '') || (entry.drafts?.[card.stage] ? 'OLD_DRAFT' : '')
      || (답이후상태.includes(entry.status) || entry.repliedAt ? 'REPLIED_OR_CLOSED' : '') || (기록읽기(d).stops[card.id] ? 'STOPPED' : '');
    // 고쳐 쓰는 팔로업도 보통 팔로업처럼 앞 단계와 다른 길을 본다(12-14 GPT GB11)
    if (!막힘 && card.stage !== 'initial') {
      if (entry.sentStages?.[앞단계[card.stage]]?.channel !== 'relay') 막힘 = 'NO_PREVIOUS';
      else if (!중계만보냄(entry)) 막힘 = 'OTHER_CHANNEL_SENT';
    }
    if (막힘) { 닫음(막힘); 묶음.못세움.push({ id: card.id, stage: card.stage, code: 막힘 }); continue; }
    if (card.stage !== 'initial') {
      // 회신 · 반송을 지금 보고, 읽지 못하면 다음 회차에 다시 본다
      const r = await 실시간조회(ctx, { target, contact, entry, to: card.to, stage: card.stage });
      if (!r.ok) { 묶음.못세움.push({ id: card.id, stage: card.stage, code: r.code }); continue; }
      if (r.replied || r.bounced) { const reason = r.replied ? 'replied' : 'bounced'; 닫음(reason.toUpperCase(), reason); 묶음.못세움.push({ id: card.id, stage: card.stage, code: reason.toUpperCase() }); continue; }
      if (r.다른길) { 닫음('OTHER_CHANNEL_SENT'); 묶음.못세움.push({ id: card.id, stage: card.stage, code: 'OTHER_CHANNEL_SENT' }); continue; }
    }
    let 새글;
    try {
      const 서명글 = 서명(프로필);
      const v = await ctx.고쳐쓰기({ 앞제목: card.subject, 앞본문: card.body, 고칠점: card.feedback || '', 갈래말: 갈래이름[card.category], 단계말: 단계이름[card.stage], 링크: card.link, 서명: 서명글 });
      새글 = { subject: `[SYNK] ${한줄(String(v?.subject || '').replace(/^\s*\[SYNK\]\s*/, ''), 200)}`, body: String(v?.body || '').replace(/\r\n?/g, '\n').trim(), link: card.link, 서명: 서명글 };
    } catch { 묶음.못세움.push({ id: card.id, stage: card.stage, code: 'REWRITE_FAILED' }); continue; }
    // 고쳐 쓴 글이 앞 글과 같아도 새 차례로 다시 올려 사람이 정한다(설계 6.3, 12-14 GPT GB10)
    const 문제 = 글검사(새글);
    if (문제.length) { 묶음.못세움.push({ id: card.id, stage: card.stage, code: 문제[0] }); continue; }
    const 앞 = card.stage === 'initial' ? null : entry.sentStages?.[앞단계[card.stage]];
    const 새카드 = await 카드세우기(ctx, 묶음, { target, contact, entry, stage: card.stage, 글: 새글, 앞카드: card, feedback: card.feedback, revisions: (Number(card.revisions) || 0) + 1, 앞보낸날: 앞?.at ? `${월일(Date.parse(앞.at))} ${단계이름[앞단계[card.stage]]}` : '' });
    if (새카드) { 세움[묶음칸] += 1; 묶음.고쳐씀.push({ id: card.id, stage: card.stage }); }
  }

  if (!묶음.멈춤) {
    // 4. 팔로업 — 중계로 보낸 앞 단계에서 5일(한국 날짜) 지났고 답이 없는 곳. 한 곳에 두 번까지, 하루 10장까지
    for (const target of ctx.대상목록) {
      if (세움.followup >= 하루팔로업) break;
      const 기록 = 기록읽기(d);
      const 원장 = 원장읽기({ dir: d });
      const entry = 항목다듬기(원장.entries[target.id]);
      const stage = 다음팔로업(entry);
      if (!stage || !갈래(target)) continue;
      if (기록.stops[target.id] || 답이후상태.includes(entry.status) || entry.repliedAt || !중계만보냄(entry)) continue;
      const 앞 = entry.sentStages[앞단계[stage]];
      if (!Number.isFinite(Date.parse(앞?.at || '')) || 날차(오늘, 한국날(Date.parse(앞.at))) < 팔로업날) continue;
      if (끝안난카드있음(기록, target.id)) continue;
      const contact = 연락처읽기({ dir: d }).contacts?.[target.id];
      const 연락처막음 = 연락처문제(contact, entry, { target });
      if (연락처막음) { 묶음.못세움.push({ id: target.id, stage, code: 연락처막음 }); continue; }
      const 앞카드 = 기록.cards[refId만들기(ctx.vaultId, target.id, 앞단계[stage], 세대(entry))];
      if (!앞카드 || 앞카드.state !== 'sent' || 앞카드.toHash !== 주소해시(contact.to)) { 묶음.못세움.push({ id: target.id, stage, code: 'CONTACT_CHANGED' }); continue; }
      const r = await 실시간조회(ctx, { target, contact, entry, to: contact.to, stage });
      if (!r.ok) { 묶음.못세움.push({ id: target.id, stage, code: r.code }); continue; }
      // 답이나 반송이 보이면 다른 길로 보낸 메일이 함께 있어도 남은 팔로업을 멈춘다(멈춤부터 적는다, 12-14 GPT 다시 3)
      if (r.replied || r.bounced) {
        const reason = r.replied ? 'replied' : 'bounced';
        기록갱신(d, (기록) => { 기록.stops[target.id] = { reason, stage, at: 때(지금()) }; });
        묶음.못세움.push({ id: target.id, stage, code: reason.toUpperCase() });
        continue;
      }
      if (r.다른길) { 묶음.못세움.push({ id: target.id, stage, code: 'OTHER_CHANNEL_SENT' }); continue; }
      let 글;
      try { 글 = 글짓기({ target, contact, profile: 프로필, stage, 글틀 }); } catch (e) { 묶음.못세움.push({ id: target.id, stage, code: e.code || 'BUILD_FAILED' }); continue; }
      const 문제 = 글검사(글);
      if (문제.length) { 묶음.못세움.push({ id: target.id, stage, code: 문제[0] }); continue; }
      const 지금카드 = 기록.cards[refId만들기(ctx.vaultId, target.id, stage, 세대(entry))];
      const card = await 카드세우기(ctx, 묶음, { target, contact, entry, stage, 글, 앞카드: 지금카드, 앞보낸날: `${월일(Date.parse(앞.at))} ${단계이름[앞단계[stage]]}` });
      if (card) { 세움.followup += 1; 묶음.팔로업.push({ id: target.id, stage }); }
    }

    // 5. 새 첫 연락 — 10에서 끝나지 않은 첫 연락 카드 수를 뺀 만큼, 갈래 넷을 차례로 돌며 목록 순서대로 하나씩
    const 기록 = 기록읽기(d);
    const 끝안난첫연락 = Object.values(기록.cards).filter((c) => c?.stage === 'initial' && 끝나지않음.includes(c.state)).length;
    let 남은 = Math.max(0, 하루첫연락 - 끝안난첫연락);
    const 원장 = 원장읽기({ dir: d });
    const 연락처들 = 연락처읽기({ dir: d }).contacts || {};
    const 쓴주소 = 쓴주소들(기록, 원장, 연락처들);
    const 큐 = Object.fromEntries(갈래들.map((c) => [c, []]));
    for (const t of ctx.대상목록) {
      const c = 갈래(t);
      if (!c) continue;
      const entry = 항목다듬기(원장.entries[t.id]);
      const contact = 연락처들[t.id];
      if (연락처문제(contact, entry, { now: 지금(), 확인일보기: true, target: t })) continue;
      if (!고를상태.includes(entry.status) || 보낸적있음(entry) || entry.drafts?.initial) continue;
      if (기록.stops[t.id] || 끝안난카드있음(기록, t.id)) continue;
      큐[c].push({ t, entry, contact });
    }
    let 돌았음 = true;
    while (남은 > 0 && 돌았음) {
      돌았음 = false;
      for (const c of 갈래들) {
        if (남은 <= 0) break;
        while (큐[c].length) {
          const { t, entry, contact } = 큐[c].shift();
          const h = 주소해시(contact.to);
          if (쓴주소.has(h)) { 묶음.못세움.push({ id: t.id, stage: 'initial', code: 'SAME_ADDRESS' }); continue; }
          let 글;
          try { 글 = 글짓기({ target: t, contact, profile: 프로필, stage: 'initial', 글틀 }); } catch (e) { 묶음.못세움.push({ id: t.id, stage: 'initial', code: e.code || 'BUILD_FAILED' }); continue; }
          const 문제 = 글검사(글);
          if (문제.length) { 묶음.못세움.push({ id: t.id, stage: 'initial', code: 문제[0] }); continue; }
          const 앞카드 = 기록.cards[refId만들기(ctx.vaultId, t.id, 'initial', 세대(entry))];
          const card = await 카드세우기(ctx, 묶음, { target: t, contact, entry, stage: 'initial', 글, 앞카드 });
          if (!card) continue;
          쓴주소.add(h); 남은 -= 1; 세움.initial += 1; 돌았음 = true;
          묶음.첫연락.push({ id: t.id, category: c });
          break;
        }
      }
    }
  }

  // 6. 세운 카드를 승인함에 올리고(비차단) 오늘 묶음을 만든 것으로 적는다
  if ((세움.initial || 세움.followup) && ctx.동기화) 묶음.동기화 = await 동기화부르기(ctx, 30_000);
  기록갱신(d, (기록) => { 기록.builtOn = 오늘; });
}

// ── 미리 보기 ───────────────────────────────────────────────────────────────
function 미리보기(ctx, 명령) {
  const { d, 지금 } = ctx;
  const 오늘 = 한국날(지금());
  const 기록 = 기록읽기(d);
  const 원장 = 원장읽기({ dir: d });
  const 연락처들 = 연락처읽기({ dir: d }).contacts || {};
  let vaultId = null;
  try { vaultId = 원장.vaultId || null; } catch { vaultId = null; }
  const 버스 = (() => { try { return ctx.액션.목록({ ...ctx.액션옵션, 읽기전용: true, 지금: 지금() }); } catch { return []; } })()
    .filter((it) => it?.kind === 종류 && vaultId && String(it.refId || '').startsWith(`${vaultId}/`));
  const 대기 = 버스.filter((it) => it.status === 'pending');
  const 멈춤 = 대기.some((it) => 날꼴.test(String(it.meta?.batch || '')) && 날차(오늘, it.meta.batch) >= 멈춤날);
  const 끝안난첫연락 = Object.values(기록.cards).filter((c) => c?.stage === 'initial' && 끝나지않음.includes(c.state)).length;
  const 쓴주소 = 쓴주소들(기록, 원장, 연락처들);
  const 큐 = Object.fromEntries(갈래들.map((c) => [c, []]));
  const 뺌 = {};
  for (const t of ctx.대상목록) {
    const c = 갈래(t);
    if (!c) continue;
    const entry = 항목다듬기(원장.entries[t.id]);
    const 문제 = 연락처문제(연락처들[t.id], entry, { now: 지금(), 확인일보기: true, target: t })
      || (!고를상태.includes(entry.status) || 보낸적있음(entry) || entry.drafts?.initial ? 'SENT_OR_CLOSED' : '')
      || (기록.stops[t.id] ? 'STOPPED' : '') || (끝안난카드있음(기록, t.id) ? 'CARD_OPEN' : '');
    if (문제) { 뺌[문제] = (뺌[문제] || 0) + 1; continue; }
    큐[c].push(t);
  }
  const 고름 = [];
  let 남은 = 멈춤 ? 0 : Math.max(0, 하루첫연락 - 끝안난첫연락);
  let 돌았음 = true;
  while (남은 > 0 && 돌았음) {
    돌았음 = false;
    for (const c of 갈래들) {
      if (남은 <= 0) break;
      while (큐[c].length) {
        const t = 큐[c].shift();
        const h = 주소해시(연락처들[t.id].to);
        if (쓴주소.has(h)) { 뺌.SAME_ADDRESS = (뺌.SAME_ADDRESS || 0) + 1; continue; }
        쓴주소.add(h); 고름.push({ id: t.id, org: t.org, category: c }); 남은 -= 1; 돌았음 = true;
        break;
      }
    }
  }
  // 팔로업 후보도 묶음 4단계와 같은 자격으로 고른다(답 옴 · 멈춤 · 열린 카드 · 다른 길 · 연락처 · 앞 단계 시각, 12-14 카본 CB3)
  const 팔로업 = ctx.대상목록.map((t) => ({ t, e: 항목다듬기(원장.entries[t.id]) }))
    .map(({ t, e }) => ({ t, e, id: t.id, stage: 다음팔로업(e), 앞: Date.parse(e.sentStages?.[앞단계[다음팔로업(e)]]?.at || '') }))
    .filter(({ t, e, id, stage, 앞 }) => stage && 갈래(t) && Number.isFinite(앞) && 날차(오늘, 한국날(앞)) >= 팔로업날 && !기록.stops[id]
      && !답이후상태.includes(e.status) && !e.repliedAt && 중계만보냄(e) && !끝안난카드있음(기록, id) && !연락처문제(연락처들[id], e, { target: t }));
  return {
    ok: true, 미리보기: true, 명령, 오늘, 묶음만듦: 기록.builtOn === 오늘, 대기: 대기.length, 멈춤,
    첫연락: 고름, 팔로업후보: 멈춤 ? [] : 팔로업.map((x) => ({ id: x.id, stage: x.stage })), 뺀까닭: 뺌,
    확인필요: Object.values(기록.cards).filter((c) => c?.state === 'needs_reconciliation').length,
  };
}

// ── 풀기 · 아침 점검 ────────────────────────────────────────────────────────
/** 멈춘 곳을 푼다(사람만 한다). 확인 필요 카드는 닫아서 다음 묶음이 새 카드로 다시 세울 수 있게 한다 */
export function 멈춤풀기({ dir, id, 실행 = false, env = process.env, now = Date.now() } = {}) {
  if (!/^(?:SHIFT-[AB]\d{1,2}|LIST-[0-9a-f]{8})$/.test(String(id || ''))) throw 오류('BAD_ID', `대상 id 꼴이 아니다: ${id}`, { exitCode: 2 });
  const d = 보관폴더확인(dir || 기본보관폴더(env));
  const 본 = 기록읽기(d);
  const 있던것 = 본.stops[id] ? { ...본.stops[id] } : null;
  const 확인필요 = Object.values(본.cards).filter((c) => c?.id === id && c.state === 'needs_reconciliation').length;
  if (!실행) return { ok: true, 미리보기: true, id, 멈춤: 있던것, 확인필요 };
  기록갱신(d, (기록) => {
    delete 기록.stops[id];
    for (const c of Object.values(기록.cards)) if (c?.id === id && c.state === 'needs_reconciliation') { c.state = 'released'; c.closedAt = 때(now); }
  });
  return { ok: true, id, 풀었음: Boolean(있던것), 멈춤: 있던것, 확인필요 };
}

/** 아침 점검 줄(읽기 전용) → { 이벤트들 } */
export function 아침점검줄({ dir, env = process.env, 상태파일, 지금 = Date.now(), 액션 = null } = {}) {
  const d = 보관폴더확인(dir || 기본보관폴더(env));
  const 버스 = 액션 || 기본액션();
  let vaultId = null;
  try { vaultId = 원장읽기({ dir: d }).vaultId || null; } catch { vaultId = null; }
  const 기록 = 기록읽기(d);
  const 이벤트들 = [];
  const 우리카드 = 버스.목록({ env, ...(상태파일 ? { 상태파일 } : {}), 읽기전용: true, 지금 })
    .filter((it) => it?.kind === 종류 && vaultId && String(it.refId || '').startsWith(`${vaultId}/`));
  const 대기 = 우리카드.filter((it) => it.status === 'pending');
  if (대기.length) {
    이벤트들.push({ id: 'sales-outreach-today', kind: 'sales_outreach', needs_attention: true, notify: true,
      title: `오늘 보낼 것 ${대기.length}건`, detail: `운영 승인함에서 첫 연락 카드를 보고 「모두 승인」을 눌러 주세요. ${승인함주소}` });
  }
  // 이틀 멈춤은 멈춘 지 하루 안에 한 번 싣는다. 그사이 밀린 카드를 모두 정했으면(묶음 날이 이틀 넘게 앞선 대기가 없으면) 싣지 않는다(12-15 카본 끝판 C)
  const 아직밀림 = 대기.some((it) => 날꼴.test(String(it.meta?.batch || '')) && 날차(한국날(지금), it.meta.batch) >= 멈춤날);
  if (기록.stall?.since && 지금 - Date.parse(기록.stall.since) < 하루ms && 아직밀림) {
    이벤트들.push({ id: 'sales-outreach-stall', kind: 'sales_outreach', needs_attention: true, notify: true,
      title: '첫 연락 묶음이 이틀 넘게 그대로라 새 카드를 멈췄어요', detail: `밀린 카드를 정하면 다음 날 아침부터 다시 세워요. ${승인함주소}` });
  }
  // 승인했는데 하루 넘게 나가지 않은 카드(글 탓이 아닌 막힘은 닫지 않고 다시 시도한다). 하루 상한으로 미룬 것(12-14 GPT GA6)과,
  // 보내는 중이거나 나갔는지 모르는 카드(아래 두 줄이 따로 알린다)는 빼서 두 번 세지 않는다(12-14 GPT 다시 5)
  const 못보냄 = 우리카드.filter((it) => {
    if (it.status !== 'approved' || !(지금 - Date.parse(it.decidedAt || '') > 하루ms)) return false;
    if (['DAILY_CAP', 'server_cap'].includes(String(it.lastError || ''))) return false;
    const c = 기록.cards[it.refId];
    return !(c && (c.state === 'sending' || c.state === 'needs_reconciliation' || c.maybeSent === true));
  });
  if (못보냄.length) {
    const 까닭 = [...new Set(못보냄.map((it) => String(it.lastError || '').trim()).filter(Boolean))].slice(0, 3).join(', ');
    이벤트들.push({ id: 'sales-outreach-unsent', kind: 'sales_outreach', needs_attention: true, notify: true,
      title: `승인했지만 하루 넘게 나가지 않은 첫 연락 ${못보냄.length}건`,
      detail: `다음 회차가 같은 카드를 다시 보내 보고 있어요${까닭 ? `(마지막 까닭: ${까닭})` : ''}. 같은 까닭이 이어지면 회사 메일 설정과 메일함 읽기 연결을 봐 주세요.` });
  }
  const 확인 = Object.values(기록.cards).filter((c) => c?.state === 'needs_reconciliation');
  if (확인.length) {
    이벤트들.push({ id: 'sales-outreach-reconcile', kind: 'sales_outreach', needs_attention: true, notify: true,
      title: `보냈는지 확인이 필요한 첫 연락 ${확인.length}건`, detail: '회사 메일 보낸 기록을 보고, 나가지 않았으면 node tools/영업자동화/cli.mjs 첫연락 --풀기 <id> --실행으로 풀어 주세요.' });
  }
  // 하루 넘게 보내는 중인 카드는 자동으로 같은 열쇠를 다시 묻는 중이다(풀 것이 아니다, 12-14 GPT GB18)
  const 오래보냄 = Object.values(기록.cards).filter((c) => c?.state === 'sending' && 지금 - Date.parse(c.sendingAt || '') > 하루ms);
  if (오래보냄.length) {
    이벤트들.push({ id: 'sales-outreach-sending', kind: 'sales_outreach', needs_attention: true, notify: true,
      title: `하루 넘게 보내는 중인 첫 연락 ${오래보냄.length}건`, detail: '회사 메일 중계의 답을 기다리며 같은 열쇠로 다시 묻고 있어요. 7일이 지나도 모르면 확인 필요로 넘어와요.' });
  }
  return { 이벤트들 };
}
