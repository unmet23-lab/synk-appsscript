// 영업 메일 꾸러미(설계 docs/설계_자동화_3대파이프라인_20261206.md 5.1-3 · 5.2).
//   체크리스트 하드 가드 → 본문 조립 → (SHIFT) shift-ops 맞춤 제안서 HTML/PDF → RFC 2822 multipart/mixed .eml → 미리보기.json
// 이 모듈은 메일을 내보내지 않는다. 결과는 비공개 보관 폴더의 파일이고, Gmail 임시보관함 적재는 lib/지메일.mjs가 따로 한다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { buildProposalData, renderProposalHtml } from '../../shift-ops/lib/proposal.mjs';
import { renderPdfFromHtml } from '../../shift-ops/lib/html-pdf.mjs';
import { lectureById, todayKst, LINKS } from '../../shift-ops/lib/catalog.mjs';
import { 원자쓰기, 단계들, 안전하위폴더, 링크막기, 초안막음 } from './원장.mjs';

const require = createRequire(import.meta.url);
const { addressOK, subjectOK, bodyOK, encodeSubject } = require('../../../desktop/src/office-auto-reply-mail-send.cjs');

export const 첨부상한 = 10 * 1024 * 1024;
export const 알려진자리표시자 = Object.freeze(['[강사 이름 입력]', '[강사 연락처 입력]', '[센터 이름]', '[상인회 이름]', '[파일럿 결과 한 줄]', '[공식 누리집에서 확인]', '[시청 담당 부서에서 확인]', '(공통 서명)']);
// 정본의 자리표시자는 「…입력 · …이름 · …한 줄 · …확인」으로 끝나는 대괄호다. 제목 머리표([강사 소개] · [협력 강사 등록 문의])는 해당하지 않는다.
const 자리표시자꼴 = /\[[^\[\]\n]{1,40}(?:입력|이름|한 줄|확인|채움|적기)\]|\(공통 서명\)|_{4,}/g;
const 헤더금지 = /[\x00-\x1f\x7f-\x9f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/;

const 오류 = (code, message, 더 = {}) => Object.assign(new Error(`${code}: ${message}`), { code, ...더 });

export function 자리표시자찾기(...글들) {
  const 찾음 = new Set();
  for (const 글 of 글들) {
    const s = String(글 ?? '');
    for (const p of 알려진자리표시자) if (s.includes(p)) 찾음.add(p);
    for (const m of s.matchAll(자리표시자꼴)) 찾음.add(m[0]);
  }
  return [...찾음];
}

const kst날 = (iso) => {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return '';
  const d = new Date(t + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
};

/** 서명 — 공통 서명 정본 꼴. 이름 · 연락처가 비면 자리표시자가 남아 체크리스트가 막는다 */
export function 서명만들기(profile = {}, target = {}) {
  if (typeof profile.서명 === 'string' && profile.서명.trim()) return profile.서명.trim();
  const 이름 = String(profile.강사이름 || '').trim() || '[강사 이름 입력]';
  const 연락처 = String(profile.강사연락처 || '').trim() || '[강사 연락처 입력]';
  if (target.brand && target.brand !== 'SHIFT') return [`${이름} 드림`, `SYNK 대표`, 연락처, 'https://synk.im/'].join('\n');
  return [`${이름} 드림`, String(profile.직함 || '').trim() || 'SYNK SHIFT 강사, SYNK 대표', 연락처, `AI 강의 대표 과정 6개와 시간표: ${LINKS.lectures}`].join('\n');
}

/** 기관 표시 이름: 비공개 orgDisplay가 먼저다 */
const 기관이름 = (target, contact) => String(contact?.orgDisplay || '').trim() || String(target?.org || '').trim();

/** 자리표시자 바로 앞 낱말이 값의 머리와 겹치면 떼어 낸다(「소상공인시장진흥공단 [센터 이름]」 + 「소상공인시장진흥공단 서울 지역 센터」) */
function 자리채우기(글, 자리, 값) {
  return 글.split(자리).map((조각, i, 모두) => {
    if (i === 모두.length - 1) return 조각;
    const 앞말 = /(\S+)\s$/.exec(조각)?.[1];
    return 조각 + (앞말 && 값.startsWith(`${앞말} `) ? 값.slice(앞말.length + 1) : 값);
  }).join('');
}

const 하루과정 = Object.freeze({ automation: '「사무직 AI 문서와 업무 자동화 하루 완성」 과정', maker: '「비개발자 바이브코딩과 AI 에이전트 하루 완성」 과정' });

export function 과정이름(target) {
  if (target?.brand !== 'SHIFT' || !target.shiftLecture) return `SYNK ${target?.brand || ''} 안내`.replace(/\s+/g, ' ').trim();
  if (target.duration === 'day') return 하루과정[target.shiftLecture] || `「${lectureById(target.shiftLecture).title}」 하루 7시간 과정`;
  const l = lectureById(target.shiftLecture);
  return `「${l.title}」 ${target.duration === '4h' ? '4시간' : '2시간'} 과정`;
}

const 머리표떼기 = (s) => String(s || '').replace(/^\s*\[[^\]]{1,30}\]\s*/, '').trim();

// 첨부 약속(GA7 · GB9 · CA4): 본문이 「붙입니다 · 첨부합니다」라고 말하면 .eml에 그 파일이 실제로 있어야 한다.
// 이 도구가 붙이는 파일은 SHIFT 맞춤 제안서 PDF 하나뿐이라, 허용하는 약속 문장도 그 둘뿐이다(강사 소개서 · 강의계획서는 붙이지 않는다).
// GB11 · CB4: 현재 · 과거 · 격식 표현을 모두 본다. 「덧붙입니다」처럼 첨부가 아닌 말은 뺀다.
//   문장은 줄 단위로 나누고(GB12 · CB1), 마침표 · 물음표 · 느낌표(뒤 따옴표 · 괄호 포함)는 뒤가 공백 · 줄끝일 때 끝으로 본다.
//   SHIFT-101. · https://synk.im/shift. · 010-0000-0000. · 했습니다.") 뒤 문장은 나뉘고, synk.im/a.b · 3.5시간(뒤가 공백 아님)과
//   2026. 12. 6.의 가운데 점(숫자 뒤 점 + 공백 + 숫자, 한국식 날짜)은 나뉘지 않는다. 「…붙입니다. 3.5시간…」처럼 숫자로 시작하는 다음 문장은 나뉜다.
export const 첨부약속말꼴 = /(?<!덧)(?:붙입니다|붙여\s?드립니다|붙여\s?드렸습니다|붙였습니다|붙여\s?놓았습니다)|첨부(?:합니다|하였습니다|했습니다|해\s?드립니다|해\s?드렸습니다|드립니다|드렸습니다|해\s?두었습니다|해\s?놓았습니다)|동봉(?:합니다|했습니다|하였습니다|해\s?드립니다|해\s?드렸습니다|드립니다|드렸습니다)|함께\s?드립니다/;
// GA6: 한국식 날짜(2026. 12. 6.)는 안쪽 두 점만 잠시 보호하고 나눈다 — 날짜 끝 점 뒤에 숫자로 시작하는 새 문장이 와도 두 문장으로 갈린다.
//   일자 뒤 점은 선택이다(「2026. 12. 6 기준 …」처럼 끝 점이 없어도 안쪽 두 점에서 문장이 잘리지 않는다)
const 문장끝꼴 = /([.!?]["'”’)\]]*)(?=\s|$)/;
const 날짜꼴 = /\b(\d{4})\.(\s*)(\d{1,2})\.(\s*)(\d{1,2}\.?)/g;
const 점보호 = '\uE000';
const 보호풀기 = (x) => x.split(점보호).join('.');
/** 글 → 줄마다 문장 조각 [{ 앞칸, 문장, 끝 }] (다시 이으면 원문) */
function 문장들(글) {
  return String(글 ?? '').split('\n').map((줄) => {
    const 보호 = 줄.includes(점보호) ? 줄 : 줄.replace(날짜꼴, `$1${점보호}$2$3${점보호}$4$5`);
    const 조각 = 보호.split(문장끝꼴).map(보호풀기);
    const out = [];
    for (let i = 0; i < 조각.length; i += 2) out.push({ 글: 조각[i], 끝: 조각[i + 1] || '' });
    return out;
  });
}
export const 제안서첨부문장 = '맞춤 제안서 PDF를 붙입니다.';
export const 제안서다시첨부문장 = '맞춤 제안서 PDF를 다시 함께 붙여 드립니다.';
export const 자료문의문장 = '검토하시는 데 맞춤 제안서나 추가 안내 자료가 필요하시면 편하게 말씀해 주세요.';
const 첫메일자료문의 = '맞춤 제안서나 강사 소개 자료가 필요하시면 바로 보내 드리겠습니다.';
const 허용약속 = new Set([제안서첨부문장, 제안서다시첨부문장]);

/** 본문의 첨부 약속 문장들 */
export const 첨부약속찾기 = (body) => 문장들(body).flat().map((x) => `${x.글}${x.끝}`.trim()).filter((x) => x && 첨부약속말꼴.test(x));

/** 제안서 PDF를 붙이는 단계인지 — SHIFT의 첫 메일 · 첫 팔로업만(마지막 팔로업은 첨부 없이 짧게) */
export const 제안서첨부단계인가 = (target, stage) => target?.brand === 'SHIFT' && (stage === 'initial' || stage === 'followup1');

/** 첨부 약속과 실제 첨부가 맞는지 → 어긋난 문장 배열(빈 배열이면 맞다). PDF를 붙이는데 본문이 말하지 않아도 어긋남이다 */
export function 첨부약속검사(body, hasPdf) {
  const 약속 = 첨부약속찾기(body);
  const 틀림 = 약속.filter((문장) => !hasPdf || !허용약속.has(문장));
  if (hasPdf && !약속.some((문장) => 허용약속.has(문장))) 틀림.push('(붙인 제안서 PDF를 본문이 말하지 않는다)');
  return 틀림;
}

/** SHIFT 정본 틀의 첨부 약속 문장을 실제 첨부에 맞춘다(첫 문장만 바꾸고 나머지 약속 문장은 뺀다) */
function 첨부약속맞추기(글, hasPdf) {
  let 처음 = true;
  if (hasPdf && !첨부약속찾기(글).length) return 글.replace('(공통 서명)', `${제안서첨부문장}\n\n(공통 서명)`);
  return 문장들(글).map((줄) => 줄.map((x) => {
    const 문장 = `${x.글}${x.끝}`;
    if (!첨부약속말꼴.test(문장)) return 문장;
    if (!처음) return '';
    처음 = false;
    return /^\s*/.exec(x.글)[0] + (hasPdf ? 제안서첨부문장 : 첫메일자료문의);
  }).join('')).join('\n').replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ');
}

/**
 * 단계별 초안 문안 → { subject, body, bodyWithoutSignature, hasPdf }.
 *   hasPdf: 이 .eml에 SHIFT 맞춤 제안서 PDF가 실제로 붙는지 — 첨부를 말하는 문장은 이 값에 따라서만 쓴다.
 *   bodyWithoutSignature: 서명(이름 · 연락처)을 붙이기 전 본문 — 텔레그램 미리보기용(GB8).
 */
export function 초안문안조립({ target, contact = {}, profile = {}, stage = 'initial', firstSentAt = null, hasPdf = false } = {}) {
  if (!단계들.includes(stage)) throw 오류('INVALID_STAGE', `stage는 ${단계들.join(' · ')} 중 하나다`);
  const pdf = Boolean(hasPdf) && 제안서첨부단계인가(target, stage);
  const 서명 = 서명만들기(profile, target);
  const 기관 = 기관이름(target, contact);
  const 첫제목 = target.brand === 'SHIFT' ? target.subject : String(contact.customSubject || '');
  if (stage === 'initial') {
    const 틀 = target.brand === 'SHIFT' ? target.bodyTemplate : String(contact.customBody || '');
    if (!틀.trim() || !첫제목.trim()) throw 오류('NO_TEMPLATE', `${target.id}의 첫 메일 틀이 없다 — LAB · PATH는 비공개 연락처.json에 customSubject · customBody를 넣는다`);
    let body = 틀.replace(/\r\n?/g, '\n');
    // SHIFT 정본은 「강사 소개서를 붙입니다」처럼 이 도구가 붙이지 않는 파일을 말한다 — 실제 첨부에 맞춰 바꾼다. 비공개 맞춤 본문은 고치지 않고 체크리스트가 막는다.
    if (target.brand === 'SHIFT') body = 첨부약속맞추기(body, pdf);
    for (const 자리 of ['[센터 이름]', '[상인회 이름]']) if (body.includes(자리) && 기관 && !/^\[.*\]$/.test(기관)) body = 자리채우기(body, 자리, 기관);
    const 파일럿 = String(profile.파일럿결과한줄 || '').replace(/[\r\n]+/g, ' ').trim();
    body = 파일럿
      ? body.split('[파일럿 결과 한 줄]').join(파일럿)
      : body.split('\n').filter((l) => l.trim() !== '[파일럿 결과 한 줄]').join('\n').replace(/\n{3,}/g, '\n\n');
    const 서명앞 = body.split('(공통 서명)').join('').replace(/\n{3,}/g, '\n\n').trim();
    body = body.split('(공통 서명)').join(서명).replace(/\n{3,}/g, '\n\n').trim();
    return { subject: 첫제목.trim(), body: `${body}\n`, bodyWithoutSignature: `${서명앞}\n`, hasPdf: pdf };
  }
  const 날 = kst날(firstSentAt);
  const 과정 = 과정이름(target);
  const 처음 = `${날 ? `${날}에` : '지난번에'} ${과정} 관련해 보내 드린 메일을 보셨는지 여쭙고자 다시 연락드립니다.`;
  const 둘째 = stage === 'followup1'
    ? `${pdf ? 제안서다시첨부문장 : 자료문의문장} 담당 부서가 따로 있다면 알려 주시면 그쪽으로 연락드리겠습니다.`
    : '이번이 마지막으로 여쭙는 연락입니다. 지금은 계획이 없으시더라도 짧게 답을 주시면 정리하겠고, 나중에 필요하실 때 편하게 연락 주시면 반갑게 준비하겠습니다.';
  const subject = `${stage === 'followup1' ? '[다시 여쭙니다]' : '[마지막으로 여쭙니다]'} ${머리표떼기(첫제목) || 과정}`;
  const 앞 = [`안녕하세요, ${기관} 담당자님.`, '', `${처음} 바쁘신 중에 번거롭게 해 드려 죄송합니다.`, '', 둘째].join('\n');
  return { subject, body: `${앞}\n\n${서명}\n`, bodyWithoutSignature: `${앞}\n`, hasPdf: pdf };
}
/** 예전 이름(같은 함수) */
export const 메일본문조립 = 초안문안조립;

/** 보내는 주소: 프로필 보내는이메일 → (비면) fromEmail(검증된 임시보관함 계정) → { from } 또는 { code } */
export function 보내는주소정하기(profile = {}, fromEmail = '') {
  const 프로필값 = String(profile?.보내는이메일 || '').trim();
  if (프로필값) return addressOK(프로필값) ? { from: 프로필값 } : { code: 'INVALID_FROM' };
  const 연결값 = String(fromEmail || '').trim();
  if (연결값 && addressOK(연결값)) return { from: 연결값.toLowerCase() };
  return { code: 'FROM_EMAIL_MISSING' };
}

/**
 * 체크리스트 하드 가드 → { ok, problems: [{ code, message }] }
 *   ① 받는 주소 RFC 5322 ② 「확인 필요」 기관은 confirmed + https sourceUrl ③ 제목 · 본문 헤더 인젝션 ④ 보내는 주소(From) 필수
 *   ⑤ 미치환 자리표시자 ⑥ 첨부 약속 = 실제 첨부 ⑦ 같은 단계 Gmail 초안 · 적재 중 · 불확실 · 이미 보낸 첫 메일(GA6)
 */
export function 체크리스트검사({ target, contact = {}, profile = {}, subject, body, stage = 'initial', ledgerEntry = null, force = false, hasPdf = false, fromEmail = '', now = Date.now() } = {}) {
  const problems = [];
  const 막음 = (code, message) => problems.push({ code, message });
  if (!target || typeof target !== 'object') 막음('NO_TARGET', '대상이 없다');
  if (!단계들.includes(stage)) 막음('INVALID_STAGE', `stage는 ${단계들.join(' · ')} 중 하나다`);
  if (!addressOK(contact?.to)) 막음('INVALID_TO', '받는 주소가 없거나 RFC 5322 주소가 아니다(비공개 연락처.json의 to)');
  if (target?.verifyStatus === '확인 필요') {
    let https = false;
    try { const u = new URL(String(contact?.sourceUrl || '')); https = u.protocol === 'https:' && !!u.hostname; } catch { /* 아님 */ }
    if (contact?.confirmed !== true || !https) 막음('UNVERIFIED_TARGET', '「확인 필요」 기관은 공식 누리집에서 확인한 뒤 confirmed: true와 https:// sourceUrl을 남겨야 한다');
  }
  if (typeof subject !== 'string' || 헤더금지.test(subject) || !subjectOK(subject)) 막음('HEADER_INJECTION', '제목에 줄바꿈 · 제어 글자가 있거나 비었다');
  if (typeof body !== 'string' || !bodyOK(body)) 막음('INVALID_BODY', '본문이 비었거나 제어 글자가 있거나 3,000자를 넘는다');
  const 보냄 = 보내는주소정하기(profile, fromEmail);
  if (보냄.code === 'INVALID_FROM') 막음('INVALID_FROM', '프로필의 보내는이메일이 RFC 5322 주소가 아니다');
  else if (보냄.code) 막음('FROM_EMAIL_MISSING', '보내는 주소가 없다 — 프로필.json의 보내는이메일을 채우거나 임시보관함 계정을 연결한다');
  const 남은 = 자리표시자찾기(subject, body);
  if (/^\[.*\]$/.test(String(target?.org || '').trim()) && !String(contact?.orgDisplay || '').trim()) 남은.push(String(target.org));
  if (남은.length) 막음('UNRESOLVED_PLACEHOLDER', `치환하지 않은 자리표시자가 남았다: ${남은.join(', ')}`);
  const 어긋남 = 첨부약속검사(body, hasPdf);
  if (어긋남.length) 막음('ATTACHMENT_PROMISE_MISMATCH', `본문이 붙이지 않는 파일을 붙인다고 말한다: ${어긋남.join(' / ').slice(0, 120)}`);
  if (ledgerEntry) {
    const 초안 = 초안막음(ledgerEntry, stage, { now, force });
    if (초안) 막음(초안.code, 초안.message);
  }
  if (!force && stage !== 'initial') {
    if (!ledgerEntry?.firstSentAt) 막음('NOT_SENT_YET', '첫 메일을 보낸 기록이 없어 팔로업을 만들지 않는다');
    if (ledgerEntry?.repliedAt) 막음('ALREADY_REPLIED', '이미 답이 와서 팔로업을 만들지 않는다');
  }
  return { ok: problems.length === 0, problems };
}

/** SHIFT 맞춤 제안서 HTML(+PDF) → { htmlPath, pdfPath, pdfError } 또는 null(SHIFT가 아니면) */
export function 제안서생성({ target, contact = {}, outDir, withPdf = false, renderPdf = null, issuedAt } = {}) {
  if (target?.brand !== 'SHIFT') return null;
  const 기관 = 기관이름(target, contact).replace(/^\[|\]$/g, '');
  const data = buildProposalData({ lecture: target.shiftLecture, org: 기관, audience: target.audience, duration: target.duration, issuedAt: issuedAt || todayKst() });
  const htmlPath = path.join(outDir, `제안서_${target.id}.html`);
  원자쓰기(htmlPath, renderProposalHtml(data));
  let pdfPath = null, pdfError = null;
  if (withPdf) {
    const want = path.join(outDir, `제안서_${target.id}.pdf`);
    링크막기(want);
    let r;
    try { r = (renderPdf || renderPdfFromHtml)(htmlPath, want, { force: true }); } catch (e) { r = { ok: false, error: e?.message || String(e) }; }
    if (r?.ok) { pdfPath = r.pdfPath || want; try { fs.chmodSync(pdfPath, 0o600); } catch { /* 무시 */ } } else pdfError = r?.error || 'PDF를 만들지 못했다';
  }
  return { htmlPath, pdfPath, pdfError };
}

// ── RFC 2822 multipart/mixed ───────────────────────────────────────────────

const b64줄 = (buf) => Buffer.from(buf).toString('base64').replace(/.{1,76}/g, '$&\r\n').trimEnd();
const 머리안전 = (v, 이름) => { if (typeof v !== 'string' || 헤더금지.test(v)) throw 오류('HEADER_INJECTION', `${이름} 머리에 줄바꿈 · 제어 글자가 있다`); return v; };

/** 첨부 파일 이름 → Content-Type/Disposition 머리 꼴(ASCII면 그대로, 아니면 RFC 2231 + encoded-word 둘 다) */
function 파일이름머리(name) {
  const n = 머리안전(String(name || 'attachment'), '첨부 이름').replace(/["\\]/g, '_');
  if (/^[\x20-\x7e]+$/.test(n)) return { type: `name="${n}"`, disp: `filename="${n}"` };
  const ew = encodeSubject(n).replace(/\r\n /g, ' ');
  const rfc2231 = `UTF-8''${encodeURIComponent(n).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
  return { type: `name="${ew}"`, disp: `filename="${ew}";\r\n filename*=${rfc2231}` };
}

/**
 * RFC 2822 글(Buffer). attachments: [{ filename, content(Buffer), contentType }] (총 10MB 상한).
 * 첨부가 없어도 multipart/mixed로 짓는다(본문 한 칸).
 */
export function eml만들기({ from = '', to, subject, body, attachments = [], date = Date.now(), messageIdDomain = 'synk.im' } = {}) {
  if (!String(from || '').trim()) throw 오류('FROM_EMAIL_MISSING', 'From 머리(보내는 주소)가 없다 — 모든 .eml에는 유효한 From이 있어야 한다');
  if (!addressOK(to) || !addressOK(from)) throw 오류('INVALID_TO', '받는 · 보내는 주소가 RFC 5322 주소가 아니다');
  if (typeof subject !== 'string' || 헤더금지.test(subject) || !subjectOK(subject)) throw 오류('HEADER_INJECTION', '제목에 줄바꿈 · 제어 글자가 있다');
  if (!bodyOK(body)) throw 오류('INVALID_BODY', '본문이 비었거나 제어 글자가 있다');
  const 총 = attachments.reduce((n, a) => n + Buffer.byteLength(a.content || ''), 0);
  if (총 > 첨부상한) throw 오류('ATTACHMENT_TOO_LARGE', `첨부 합계가 10MB를 넘는다(${총}바이트)`);
  const when = new Date(date);
  if (!Number.isFinite(when.getTime())) throw 오류('INVALID_DATE', '날짜가 틀리다');
  const boundary = `=_synk_${crypto.randomBytes(12).toString('hex')}`;
  const 머리 = [
    `From: ${from}`, `To: ${to}`, `Subject: ${encodeSubject(subject.trim())}`,
    `Date: ${when.toUTCString().replace(/ GMT$/, ' +0000')}`, `Message-ID: <${crypto.randomUUID()}@${messageIdDomain}>`,
    'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${boundary}"`,
  ];
  const text = body.replace(/\r\n?/g, '\n').replace(/\n/g, '\r\n');
  const 칸들 = [
    [`--${boundary}`, 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', b64줄(Buffer.from(text, 'utf8'))].join('\r\n'),
  ];
  for (const a of attachments) {
    const ct = 머리안전(a.contentType || 'application/pdf', 'Content-Type');
    if (!/^[a-z]+\/[a-z0-9.+-]+$/i.test(ct)) throw 오류('HEADER_INJECTION', '첨부 Content-Type 꼴이 틀리다');
    const f = 파일이름머리(a.filename);
    칸들.push([`--${boundary}`, `Content-Type: ${ct}; ${f.type}`, `Content-Disposition: attachment; ${f.disp}`, 'Content-Transfer-Encoding: base64', '', b64줄(a.content)].join('\r\n'));
  }
  return Buffer.from(`${머리.join('\r\n')}\r\n\r\n${칸들.join('\r\n')}\r\n--${boundary}--\r\n`, 'utf8');
}

/**
 * 꾸러미 하나: 체크리스트 → 제안서 → .eml → 미리보기.json → 결과.
 * outDir 아래 <id>/<stage>/에 쓴다(칸마다 링크 · 정션 거절, 실경로가 privateRoot 안 · 저장소 밖인지 확인 — GA3).
 * 체크리스트가 막으면 code가 붙은 오류를 던진다(problems 포함).
 *   withPdf: SHIFT면 맞춤 제안서 PDF를 반드시 붙인다 — 못 만들면 PDF_RENDER_FAILED(조용히 첨부 없이 만들지 않는다, CA5).
 *            LAB · PATH와 마지막 팔로업은 제안서를 붙이지 않아 무시하고(pdfIgnored) 본문도 첨부 없는 문안으로 맞춘다.
 *   fromEmail: 프로필 보내는이메일이 비었을 때 쓸 검증된 임시보관함 계정. 둘 다 없으면 FROM_EMAIL_MISSING(GA8).
 */
export function 꾸러미만들기({ target, contact = {}, profile = {}, stage = 'initial', outDir, privateRoot = null, withPdf = false, ledgerEntry = null, force = false, renderPdf = null, fromEmail = '', now = Date.now() } = {}) {
  if (!outDir) throw 오류('NO_OUT_DIR', 'outDir이 없다');
  const 뿌리 = path.resolve(privateRoot || outDir);
  const 사이 = path.relative(뿌리, path.resolve(outDir));
  if (사이 === '..' || 사이.startsWith(`..${path.sep}`) || path.isAbsolute(사이)) throw 오류('PRIVATE_PATH_ESCAPE', 'outDir이 비공개 보관 폴더 밖이다');
  const hasPdf = Boolean(withPdf) && 제안서첨부단계인가(target, stage);
  const pdfIgnored = Boolean(withPdf) && !hasPdf;
  let 글;
  try { 글 = 초안문안조립({ target, contact, profile, stage, firstSentAt: ledgerEntry?.firstSentAt, hasPdf }); } catch (e) {
    throw 오류(e.code || 'BUILD_FAILED', e.message, { problems: [{ code: e.code || 'BUILD_FAILED', message: e.message }] });
  }
  const 검사 = 체크리스트검사({ target, contact, profile, subject: 글.subject, body: 글.body, stage, ledgerEntry, force, hasPdf, fromEmail, now });
  if (!검사.ok) throw 오류(검사.problems[0].code, 검사.problems.map((p) => p.message).join(' / '), { problems: 검사.problems });
  const { from } = 보내는주소정하기(profile, fromEmail);
  // GB5: 시도마다 고유 하위 폴더(<시각>-<랜덤 4바이트>)에 쓴다 — 원장이 가리키는 이전 .eml · 미리보기 · PDF는 1바이트도 바뀌지 않는다
  const 시도 = `${new Date(Number.isFinite(now) ? now : Date.now()).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}-${crypto.randomBytes(4).toString('hex')}`;
  const 단계폴더 = 안전하위폴더(뿌리, ...(사이 ? 사이.split(path.sep) : []), target.id, stage);
  if (fs.existsSync(path.join(단계폴더, 시도))) throw 오류('PACKAGE_ATTEMPT_EXISTS', '같은 시도 폴더가 이미 있다 — 다시 실행해 주세요');
  const 폴더 = 안전하위폴더(뿌리, ...(사이 ? 사이.split(path.sep) : []), target.id, stage, 시도);
  try {
    return 꾸러미쓰기({ target, contact, 글, stage, 폴더, hasPdf, pdfIgnored, renderPdf, now, from });
  } catch (e) {
    try { fs.rmSync(폴더, { recursive: true, force: true }); } catch { /* 이번 시도 폴더만 지운다 */ }
    throw e;
  }
}

function 꾸러미쓰기({ target, contact, 글, stage, 폴더, hasPdf, pdfIgnored, renderPdf, now, from }) {
  const 제안서 = 제안서생성({ target, contact, outDir: 폴더, withPdf: hasPdf, renderPdf, issuedAt: todayKst(now) });
  if (hasPdf && !제안서?.pdfPath) throw 오류('PDF_RENDER_FAILED', `맞춤 제안서 PDF를 만들지 못했다(${String(제안서?.pdfError || '원인 모름').slice(0, 200)}) — 첨부 없이 만들지 않는다. PDF 없이 만들려면 --pdf를 빼고 다시`);
  const attachments = [];
  if (hasPdf) {
    링크막기(제안서.pdfPath);
    const content = fs.readFileSync(제안서.pdfPath);
    attachments.push({ filename: path.basename(제안서.pdfPath), content, contentType: 'application/pdf' });
  }
  if (attachments.length !== (hasPdf ? 1 : 0)) throw 오류('ATTACHMENT_PROMISE_MISMATCH', '본문의 첨부 약속과 실제 첨부 수가 다르다');
  const eml = eml만들기({ from, to: contact.to, subject: 글.subject, body: 글.body, attachments, date: now });
  const emlPath = path.join(폴더, `${target.id}_${stage}.eml`);
  원자쓰기(emlPath, eml);
  const fingerprint = crypto.createHash('sha256').update(`${글.subject}\n${글.body}\n${contact.to}`).digest('hex');
  const 미리보기 = {
    id: target.id, brand: target.brand, org: target.org, stage, subject: 글.subject, body: 글.body, hasPdf, pdfIgnored,
    attachments: attachments.map((a) => ({ filename: a.filename, bytes: a.content.length })),
    proposalHtml: 제안서?.htmlPath ? path.basename(제안서.htmlPath) : null,
    fingerprint, createdAt: new Date(now).toISOString(),
  };
  const previewPath = path.join(폴더, '미리보기.json');
  원자쓰기(previewPath, `${JSON.stringify(미리보기, null, 2)}\n`);
  return {
    ok: true, id: target.id, stage, subject: 글.subject, body: 글.body, bodyWithoutSignature: 글.bodyWithoutSignature, from, hasPdf, pdfIgnored,
    emlPath, previewPath, eml, fingerprint, proposal: 제안서, attachments: 미리보기.attachments, attemptDir: 폴더,
  };
}
