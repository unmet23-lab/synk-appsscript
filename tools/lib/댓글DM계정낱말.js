'use strict';
/**
 * 계정 낱말 줄 — Meta Business Suite 「메시지에 댓글 달기」 자동화로 계정 전체 댓글에 거는 낱말 하나(12-18, 장 261214-MARKETING-mn-comment-dm-doors).
 *
 * 정본: docs/마케팅/댓글DM_계정낱말.json. 이 파일 하나를 세 곳이 읽는다.
 *   - tools/메타댓글자동화.js --L L0001  : 승인한 날이 있는 줄만 손으로 고른 실행에서 건다(예약 회차는 이 파일을 읽지 않는다).
 *   - tools/lib/지금걸주소.js comment_word : 끝줄 켜짐이고 게시 예정 시각이 기한 안이면 캡션 끝줄을 주소 대신 낱말 줄로 낸다.
 *   - tools/sns댓글소통/lib/검증.js        : 자동화가 걸려 있는 동안 그 계정의 낱말 든 댓글은 길이와 상관없이 DM 몫으로 가린다.
 * 줄의 두 상태는 따로 적는다. 「걸어도 됨」은 approvedOn, 「끝줄 켜짐」은 captionOn(자동화를 걸고 실제 수신 시험을 통과한 뒤에만 켠다).
 * 자동화가 걸려 있는 동안은 automationOn이 있고 automationOff가 없을 때다. 계정 id와 페이지 id는 이 파일에 적지 않는다.
 * liveWord와 liveHash는 메타에 실제로 등록한 낱말과 지문(낱말 · DM · 공개 답글, 걸기 도구 장부의 지문과 같은 꼴)이고 automationOn과 함께 적는다.
 * 건 뒤에 word나 문구를 고치면 다시 걸고 확인할 때까지 서버는 liveWord로 거르고, 끝줄은 지금 줄의 지문이 liveHash와 같을 때만 낸다(12-18 아스트라 GA1).
 * liveCaptionLine은 자동화를 걸 때 liveWord · liveHash와 함께 고정하는, 실제로 내는 끝줄이다(건 날이 있으면 끈 뒤에도 남는다). 끝줄은 captionLine이 이 줄과 같을 때만 나가고, 이 줄이 captionLine과 다르면
 * retiredCaptionLines에 있어야 파일을 읽어 준다 — 문구를 바꾸면 옛 문구가 목록에 남는다. 원고주소가 그 목록으로 옛 끝줄이 남은 원고를 알아보고 새 판을 멈춘다(12-18 아스트라 넷째 판 GA1).
 * originCard(있으면)는 아침 점검이 사흘마다 낱말 댓글 셈을 적는 오리진 장 id다(tools/댓글낱말점검.mjs).
 * 파일이 없거나 한 줄이라도 틀리면 { ok: false }다 — 부르는 쪽이 각자 실패 방향(주소 줄 · 종료 3)을 정한다.
 */
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const { 페이지계정들, 빠진계정들 } = require('./메타페이지대응.js');

const 기본파일 = path.join(__dirname, '..', '..', 'docs', '마케팅', '댓글DM_계정낱말.json');
const 파일자리 = (파일) => 파일 || process.env.SYNK_ACCOUNT_WORDS_FILE || 기본파일;
const 칸들 = ['id', 'accountKeys', 'captionFor', 'word', 'lang', 'link', 'dmText', 'publicReply', 'captionLine',
  'approvedOn', 'automationOn', 'automationOff', 'liveWord', 'liveHash', 'captionOn', 'captionUntil', 'liveCaptionLine', 'retiredCaptionLines', 'originCard'];
const 글자수 = (s) => [...String(s)].length;
// 서버 댓글 거르기(검증.js normalize)와 같은 꼴: NFKC · 소문자 · 폭 없는 문자와 빈칸 · 문장부호 · 기호 지움.
const 폭없음 = /[\u200B-\u200D\u2060\uFEFF]/;
const 낱말꼴 = (w) => String(w).normalize('NFKC').toLowerCase().replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').replace(/[\u02BB\u02BC]/g, '').replace(/[\s\p{P}\p{S}]+/gu, '');
const 낱말틀림 = (w) => typeof w !== 'string' || !w || w !== w.trim() || /\s/.test(w) || 폭없음.test(w) || w !== w.normalize('NFKC') || 글자수(낱말꼴(w)) < 2 || 글자수(w) > 30;
// 주소는 스킴 대소문자와 상관없이 스킴부터 빈칸까지 한 토큰으로 먼저 세고(https://https://… 도 한 토큰), 나머지 글에서
// 스킴 없는 도메인(synk.im/…)과 IP 주소를 더 센다(12-18 아스트라 GA5 · 재검수 GA1).
const 스킴주소꼴 = /[a-z][a-z0-9+.-]*:\/\/\S+/giu;
const 맨주소꼴 = /(?:\d{1,3}(?:\.\d{1,3}){3}|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})(?::\d+)?(?:[/?#]\S*)?/giu;
const 주소들 = (s) => {
  const 글 = String(s);
  return [...(글.match(스킴주소꼴) || []), ...(글.replace(스킴주소꼴, ' ').match(맨주소꼴) || [])];
};
// 메타 「메시지에 댓글 달기」 키워드는 대소문자를 가린다(12-18 수신 시험: 「ТЕСТ」만 DM이 가고 「Тест」 · 「тест」는 15분이 지나도 아무것도 없었다).
// 서버 댓글 거르기는 대소문자를 가리지 않고 낱말 댓글을 DM 몫으로 비워 두므로, 휴대폰 자판이 첫 글자를 키운 댓글은 DM도 답글도 못 받는다.
// 그래서 낱말 그대로, 소문자, 첫 글자만 대문자, 대문자를 겹침 없이 키워드로 함께 건다(메타 상한 10개).
/** 계정 낱말 하나 → 메타에 함께 거는 키워드 꼴들(낱말 그대로가 맨 앞). */
const 메타낱말들 = (w) => {
  const 낱말 = String(w ?? '');
  const 작게 = 낱말.toLowerCase();
  const [첫 = '', ...나머지] = Array.from(작게);
  return [...new Set([낱말, 작게, 첫.toUpperCase() + 나머지.join(''), 낱말.toUpperCase()])].filter(Boolean);
};
/** 메타에 거는 키워드 꼴들과 두 문구의 지문. tools/메타댓글자동화.js가 L 줄 장부에 적는 지문과 같다. 키워드 꼴이 바뀌면 지문도 바뀐다. */
const 등록지문 = (r) => crypto.createHash('sha256').update(String(JSON.stringify([메타낱말들(r.word), r.dmText, r.publicReply]))).digest('hex').slice(0, 16);
const DM상한 = 120; // 첫 메시지는 끝 한 줄과 링크까지 넣어 120자 아래(장의 설계 · 업체 자료의 짧은 첫 메시지)

function 날짜인가(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === v;
}
const 빈날짜또는날짜 = (v) => v === null || 날짜인가(v);

/** 한국 날짜 하나가 시작하는 순간(그날 00:00 KST)의 ms. */
function 날시작(날) {
  if (!날짜인가(날)) return NaN;
  return Date.parse(`${날}T00:00:00Z`) - 9 * 3600_000;
}

/** 한국 날짜 하나가 끝나는 순간(다음 날 00:00 KST)의 ms. 지금걸주소의 expiresOn과 같은 규칙이다. */
function 날끝(날) {
  if (!날짜인가(날)) return NaN;
  return Date.parse(`${날}T00:00:00Z`) + 15 * 3600_000;
}

function 줄틀림(r, i) {
  const 곳 = `rows[${i}]`;
  if (!r || typeof r !== 'object' || Array.isArray(r)) return `${곳}가 객체가 아니다`;
  const 남는칸 = Object.keys(r).filter((k) => !칸들.includes(k));
  if (남는칸.length) return `${곳}에 모르는 칸(${남는칸.join(', ')})`;
  if (typeof r.id !== 'string' || !/^L\d{4}$/.test(r.id)) return `${곳}.id는 L0001 꼴이어야 한다`;
  if (!Array.isArray(r.accountKeys) || !r.accountKeys.length || r.accountKeys.some((k) => typeof k !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(k))
    || new Set(r.accountKeys).size !== r.accountKeys.length) return `${r.id}.accountKeys가 틀렸다`;
  if (!Array.isArray(r.captionFor) || r.captionFor.some((c) => !c || typeof c !== 'object' || Object.keys(c).sort().join() !== 'brand,channel,lang'
    || ![c.brand, c.channel, c.lang].every((x) => typeof x === 'string' && /^[a-z0-9_-]{1,20}$/.test(x)))) return `${r.id}.captionFor가 틀렸다`;
  if (낱말틀림(r.word)) return `${r.id}.word가 틀렸다`;
  if (typeof r.lang !== 'string' || !/^[a-z]{2}$/.test(r.lang)) return `${r.id}.lang이 틀렸다`;
  if (typeof r.link !== 'string' || !/^https:\/\/synk\.im\/[^\s?]*$/.test(r.link) || r.link.length > 200) return `${r.id}.link는 쿼리 없는 https://synk.im 주소여야 한다`;
  if (typeof r.dmText !== 'string' || !r.dmText.trim()) return `${r.id}.dmText가 비었다`;
  if (글자수(r.dmText) >= DM상한) return `${r.id}.dmText가 ${글자수(r.dmText)}자라 ${DM상한}자 아래가 아니다`;
  const 링크들 = 주소들(r.dmText);
  if (링크들.length !== 1 || 링크들[0] !== r.link) return `${r.id}.dmText에는 link 하나만 있어야 한다`;
  if (r.lang !== 'ko' && /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(r.dmText + r.publicReply + r.captionLine)) return `${r.id}의 글에 한국어가 섞였다`;
  if (typeof r.publicReply !== 'string' || !r.publicReply.trim() || 글자수(r.publicReply) > 500 || /https?:\/\//i.test(r.publicReply) || 주소들(r.publicReply).length) return `${r.id}.publicReply가 틀렸다`;
  // 공개 답글에 낱말이 들면 그 글이 다시 DM을 부르는 말이 된다. 서버도 그런 답글은 보내지 않는다.
  const 낮춤 = (x) => x.normalize('NFKC').toLowerCase();
  if ([r.word, r.liveWord].some((w) => !낱말틀림(w) && 낮춤(r.publicReply).includes(낮춤(w)))) return `${r.id}.publicReply에 DM을 부르는 낱말이 들었다`;
  if (typeof r.captionLine !== 'string' || !r.captionLine.trim() || r.captionLine !== r.captionLine.trim() || /[\r\n]/.test(r.captionLine) || 글자수(r.captionLine) > 200
    || /https?:\/\/|synk\.im/i.test(r.captionLine) || 주소들(r.captionLine).length || !r.captionLine.includes(r.word)) return `${r.id}.captionLine은 낱말이 든 주소 없는 한 줄이어야 한다`;
  for (const k of ['approvedOn', 'automationOn', 'automationOff', 'captionUntil']) if (!빈날짜또는날짜(r[k])) return `${r.id}.${k}는 null이나 YYYY-MM-DD여야 한다`;
  if (r.retiredCaptionLines !== undefined && (!Array.isArray(r.retiredCaptionLines) || r.retiredCaptionLines.length > 20
    || r.retiredCaptionLines.some((x) => typeof x !== 'string' || !x.trim() || x !== x.trim() || /[\r\n]/.test(x) || 글자수(x) > 200 || x === r.captionLine))) return `${r.id}.retiredCaptionLines는 지금 끝줄이 아닌 한 줄 글의 목록이어야 한다`;
  if (typeof r.captionOn !== 'boolean') return `${r.id}.captionOn은 true나 false여야 한다`;
  // originCard는 셈 기록을 적을 오리진 장 id다(tools/댓글낱말점검.mjs, 12-19). 없으면 셈을 알림으로 보낸다.
  if (r.originCard !== undefined && (typeof r.originCard !== 'string' || !/^\d{6}-[A-Z]+-[a-z0-9-]+$/.test(r.originCard))) return `${r.id}.originCard는 YYMMDD-부서-slug 꼴 장 id여야 한다`;
  // 상태는 차례대로만 선다: 승인 → 자동화 건 날 → 끝줄 켜짐(기한과 함께). 끈 날은 건 날이 있어야 적는다.
  if (r.automationOn && !r.approvedOn) return `${r.id}: 승인한 날 없이 자동화 건 날이 있다`;
  if (r.automationOff && !r.automationOn) return `${r.id}: 자동화 건 날 없이 끈 날이 있다`;
  if (r.captionOn && (!r.automationOn || !r.captionUntil)) return `${r.id}: 끝줄을 켜려면 자동화 건 날과 끝줄 끝나는 날이 있어야 한다`;
  const 등록낱말 = r.liveWord ?? null;
  const 등록지문값 = r.liveHash ?? null;
  if ((r.automationOn === null) !== (등록낱말 === null) || (r.automationOn === null) !== (등록지문값 === null)) return `${r.id}: 자동화 건 날과 메타에 등록한 낱말 · 지문(liveWord · liveHash)은 함께 적는다`;
  if (등록낱말 !== null && 낱말틀림(등록낱말)) return `${r.id}.liveWord가 틀렸다`;
  if (등록지문값 !== null && (typeof 등록지문값 !== 'string' || !/^[0-9a-f]{16}$/.test(등록지문값))) return `${r.id}.liveHash는 16자리 지문이어야 한다`;
  // 날짜는 차례대로만 선다: 승인 ≤ 건 날 ≤ 끈 날, 건 날 ≤ 끝줄 끝나는 날(12-18 아스트라 GA8).
  if (r.automationOn && r.automationOn < r.approvedOn) return `${r.id}: 자동화 건 날이 승인한 날보다 앞이다`;
  if (r.automationOff && r.automationOff < r.automationOn) return `${r.id}: 자동화 끈 날이 건 날보다 앞이다`;
  if (r.automationOn && r.captionUntil && r.captionUntil < r.automationOn) return `${r.id}: 끝줄 끝나는 날이 자동화 건 날보다 앞이다`;
  // 실제로 내는 끝줄은 고정하고, 문구를 바꾸면 옛 문구를 물린 목록에 남긴다(12-18 아스트라 넷째 판 GA1).
  const 낸끝줄 = r.liveCaptionLine ?? null;
  // 건 날 · 등록한 낱말 · 지문 · 낸 끝줄은 한 묶음이다. 자동화를 끈 뒤에도 지우지 않아, 한 번이라도 걸었던 줄은 낸 끝줄 기록을 늘 갖는다(12-18 아스트라 다섯째 판 GA1 · GA2).
  if ((r.automationOn === null) !== (낸끝줄 === null)) return `${r.id}: 자동화 건 날과 낸 끝줄(liveCaptionLine)은 함께 적는다`;
  if (낸끝줄 !== null && (typeof 낸끝줄 !== 'string' || !낸끝줄.trim() || 낸끝줄 !== 낸끝줄.trim() || /[\r\n]/.test(낸끝줄))) return `${r.id}.liveCaptionLine은 한 줄 글이어야 한다`;
  if (낸끝줄 !== null && 낸끝줄 !== r.captionLine && !(r.retiredCaptionLines || []).includes(낸끝줄)) return `${r.id}: 낸 끝줄(liveCaptionLine)이 지금 끝줄과 다르면 retiredCaptionLines에 옮겨 둔다`;
  return null;
}

/** 검사를 통과하지 못한 파일에서도 이 판의 끝줄 후보(captionLine · liveCaptionLine · retiredCaptionLines)를 느슨하게 모은다 → { 줄들, 기록없음 }.
 *  파일이 틀린 동안에는 낱말 줄을 낼 수 없으니, 원고에 옛 끝줄이 남았는지만 알아보는 데 쓴다. 건 날이 있는데 낸 끝줄 기록이 없으면 기록없음이 참이다
 *  — 그때는 옛 끝줄을 알아볼 수 없다. JSON부터 깨졌으면 빈 목록이다. */
function 판끝줄후보(파일, { brand, channel, lang } = {}) {
  let 원;
  try { 원 = JSON.parse(fs.readFileSync(파일자리(파일), 'utf8').replace(/^﻿/, '')); } catch { return { 줄들: [], 기록없음: false }; }
  const 줄들 = Array.isArray(원 && 원.rows) ? 원.rows : [];
  const 글들 = [];
  let 기록없음 = false;
  for (const r of 줄들) {
    if (!r || typeof r !== 'object' || !Array.isArray(r.captionFor)) continue;
    if (!r.captionFor.some((c) => c && c.brand === brand && c.channel === channel && c.lang === lang)) continue;
    if (r.automationOn && !(typeof r.liveCaptionLine === 'string' && r.liveCaptionLine.trim())) 기록없음 = true;
    for (const x of [r.captionLine, r.liveCaptionLine, ...(Array.isArray(r.retiredCaptionLines) ? r.retiredCaptionLines : [])]) if (typeof x === 'string' && x.trim()) 글들.push(x.trim());
  }
  return { 줄들: [...new Set(글들)], 기록없음 };
}

const 계정열쇠인가 = (k) => typeof k === 'string' && Boolean(k.trim());
/** 다른 칸이 틀렸어도 메타에 무엇이 어느 계정에 걸려 있는지는 알 수 있는 줄인가. */
const 걸린줄인가 = (r) => Boolean(r && typeof r === 'object' && Array.isArray(r.accountKeys) && r.accountKeys.some(계정열쇠인가)
  && 날짜인가(r.automationOn) && !r.automationOff && !낱말틀림(r.liveWord));

/** 파일 → { ok: true, rows } | { ok: false, 까닭, 걸린줄? }
 *  맨 위에 모르는 칸이 있으면 줄 안에 적을 끄기 설정을 잘못 둔 것일 수 있어 거부한다. 파일이 틀려도 메타에 건 자동화는 그대로 돌므로,
 *  JSON만 읽히면 걸린 낱말을 알아볼 수 있는 줄을 걸린줄로 돌려준다 — 끝줄은 내지 않되 그 낱말의 댓글은 서버가 계속 DM 몫으로 비워 둔다. */
function 읽기(파일) {
  const 자리 = 파일자리(파일);
  let 원;
  try { 원 = JSON.parse(fs.readFileSync(자리, 'utf8').replace(/^﻿/, '')); } catch (e) {
    return { ok: false, 까닭: e && e.code === 'ENOENT' ? '파일 없음' : 'JSON이 깨졌다' };
  }
  if (!원 || !Array.isArray(원.rows)) return { ok: false, 까닭: 'version 1과 rows 목록이 아니다' };
  const 거부 = (까닭) => ({ ok: false, 까닭, 걸린줄: 원.rows.filter(걸린줄인가).map((r) => ({ ...r, accountKeys: r.accountKeys.filter(계정열쇠인가) })) });
  if (원.version !== 1) return 거부('version 1과 rows 목록이 아니다');
  for (let i = 0; i < 원.rows.length; i++) {
    const 틀림 = 줄틀림(원.rows[i], i);
    if (틀림) return 거부(틀림);
  }
  if (new Set(원.rows.map((r) => r.id)).size !== 원.rows.length) return 거부('같은 id가 둘이다');
  const 남는칸 = Object.keys(원).filter((k) => k !== 'version' && k !== 'rows');
  if (남는칸.length) return 거부(`파일 맨 위에 모르는 칸(${남는칸.join(', ')})`);
  return { ok: true, rows: 원.rows };
}

/** 자동화가 걸려 있는 동안인가(건 날이 있고 끈 날이 없다). 끝줄 켜짐과는 따로 본다. */
const 자동화켜짐 = (r) => Boolean(r && r.automationOn && !r.automationOff);

/** 이 계정열쇠에 지금 걸려 있는 낱말들 — 메타에 실제로 등록한 낱말(liveWord)이다. 두 글자 아래 낱말은 엉뚱한 댓글을 다 가리므로 뺀다.
 *  자동화는 페이지의 모든 채널에 걸리므로, 줄의 accountKeys에서 빠졌어도 같은 페이지의 계정이면 걸려 있는 것으로 본다. */
function 계정낱말들(rows, 계정열쇠) {
  if (!계정열쇠) return [];
  return rows.filter((r) => 자동화켜짐(r) && 페이지계정들(r.accountKeys).includes(계정열쇠) && typeof r.liveWord === 'string' && 글자수(낱말꼴(r.liveWord)) >= 2).map((r) => r.liveWord);
}

/** 캡션 판(brand · channel · lang)에 맞는 줄. 하나가 아니면 null(어느 줄을 낼지 모른다). */
function 판줄찾기(rows, { brand, channel, lang } = {}) {
  const 맞음 = rows.filter((r) => r.captionFor.some((c) => c.brand === brand && c.channel === channel && c.lang === lang));
  return 맞음.length === 1 ? 맞음[0] : null;
}

/** 끝줄 켜짐이고, 같은 페이지의 계정열쇠가 다 있고, 자동화가 걸려 있고, 메타에 등록한 낱말 · 문구가 지금 줄과 같고, 게시 예정 시각이 건 날부터 끝줄 끝나는 날 안인가. */
function 끝줄낼수있나(r, 지금) {
  if (!r || r.captionOn !== true || !자동화켜짐(r) || !r.captionUntil || r.word !== r.liveWord || r.liveHash !== 등록지문(r)
    || r.captionLine !== r.liveCaptionLine || 글자수(낱말꼴(r.word || '')) < 2) return false;
  if (빠진계정들(r.accountKeys).length) return false;
  return 지금 instanceof Date && Number.isFinite(+지금) && +지금 >= 날시작(r.automationOn) && +지금 < 날끝(r.captionUntil);
}

module.exports = { 기본파일, 읽기, 판끝줄후보, 자동화켜짐, 계정낱말들, 페이지계정들, 빠진계정들, 판줄찾기, 끝줄낼수있나, 등록지문, 메타낱말들, 낱말꼴, 날시작, 날끝, 주소들, DM상한 };
