'use strict';
/**
 * 오리진 RSI v2의 규칙(docs/오리진/설계_RSI_v2.md 3 · 4단계)을 한곳에 둔다. AI를 부르지 않는다.
 *
 *   RSI관문판정   근거 없는 장이 「기획됨」에 서거나 집히지 못하게 막는다(tools/오리진판.js 장점검이 부른다).
 *   요청발행      관문에 걸린 장의 모자란 근거를 수집 요청으로 낸다(맞춤요청.json이 정본, 요청.md는 수집 AI가 읽는 줄).
 *   슬롯배분정렬  ALL(옛 「전체」) 장이 개편 뒤 최근 작업의 25%를 넘으면 부서 장을 앞세운다(Astra #2 강제 상한).
 *   후보사전채점  모인 근거를 점수로 줄 세워 「구현가능」과 「조사필요」로 나눈다.
 *
 * 관문은 저장소에 커밋되는 수집함(docs/오리진/수집함/<부서>.jsonl과 기각색인.json)만 본다(git 밖 자료를 보면 사본마다 판정이 달라진다).
 * tools/오리진판.js를 부르지 않는다(판이 이 파일을 부른다). 장은 판의 장풀기가 낸 객체다.
 * 부서는 tools/lib/부서정의.cjs 하나를 본다(6영문 키와 내부키 ALL). 판 id 꼴도 거기서 짓는다(손으로 적은 부서 정규식을 두지 않는다).
 * 시험: node --test tests/오리진RSI.test.js
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { acquireLock, replaceFile } = require('./backup-primitives.cjs');
const { 주소열쇠, 주소꺼내기, 게시물단위 } = require('../수집/오리진원천수집.js');
const { 안전한공개주소 } = require('./오리진스냅샷.cjs');
const 부서정의 = require('./부서정의.cjs');
const 판밖 = require('./오리진판밖.cjs');

const RSI시행날 = '2026-12-04';
const { 부서들, 내부키 } = 부서정의;
/** 판 id의 「YYMMDD-<부서>-」. 근거에 적힌 옛 장 id(LAB · 전체 등)도 사건 근거로 센다. */
const 장아이디머리식 = new RegExp(`(?<!\\d)\\d{6}-${부서정의.부서아이디정규식({ 옛키: true }).source}-`);
/** SYNK 2.0 개편일. ALL 25% 상한은 이 날 뒤의 작업만 센다(옛 판의 쏠림으로 새 부서 장을 막지 않게). */
const 개편일 = '2026-12-07';
/** 격차 줄의 기준으로 받는 부서 이름: 새 키와, 이관 전에 쓴 옛 키(자산/ACADEMY.md · PATH 약점 ① 등). */
const 격차이름들 = (부서) => [부서, ...Object.entries({ ACADEMY: ['LAB'], LIFE: ['PATH'], ARTIST: ['PULSE'], CONTENTS: ['PULSE'], MARKETING: ['PULSE'] }).filter(([k]) => k === 부서).flatMap(([, v]) => v)];
const 초안상태 = new Set(['설계중', '보류', '버림']);
const 신선일수 = 30;
const 열린요청상한 = 2;
const 하루ms = 86400000;

class RSI오류 extends Error { constructor(글, 코드 = 2) { super(글); this.코드 = 코드; } }

/* ── 날짜 · 글 · 주소 ──────────────────────────────────────── */

const 한국날 = (ms) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
/** 'YYYY-MM-DD' → UTC 0시 ms. 없는 날짜면 null. */
function 날ms(날) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(날 || ''));
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return new Date(t).toISOString().slice(0, 10) === 날 ? t : null;
}
const 시계 = (옵션) => (Number.isFinite(옵션.지금ms) ? 옵션.지금ms : Number.isFinite(옵션.현재ms) ? 옵션.현재ms : Date.now());
const 글견주기 = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const 읽기 = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };

/** 절의 내용 줄(빈 줄, 주석, 글 없는 목록 표시는 뺀다). */
function 내용줄(장, 이름) {
  const s = 장.절.get(이름);
  if (!s) return [];
  return 장.줄들.slice(s.시작, s.끝).map((l) => l.글).join('\n').replace(/<!--[\s\S]*?-->/g, '')
    .split('\n').map((l) => l.trim()).filter((l) => l && l.replace(/^[-*+]\s*(?:\[[ xX]\]\s*)?/, '').trim());
}
/** 「- 열쇠: 값」 줄의 값들. */
function 열쇠값(줄들, 열쇠식) {
  const 식 = new RegExp(`^[-*]\\s+(?:${열쇠식})\\s*[:：]\\s*(.+)$`);
  return 줄들.map((l) => 식.exec(l.replace(/\*\*/g, ''))).filter(Boolean).map((m) => m[1].trim());
}

const 두단접미사 = new Set(['co', 'or', 'go', 'ac', 'ne', 're', 'pe', 'com', 'net', 'org', 'edu', 'gov', 'gob', 'govt']);
// 같은 서비스의 다른 주소. 짧은 주소로 한 출처가 둘로 세어지지 않게 한다.
const 같은도메인 = { 'youtu.be': 'youtube.com', 'redd.it': 'reddit.com', 'x.com': 'twitter.com', 't.co': 'twitter.com', 'naver.me': 'naver.com', 'fb.com': 'facebook.com' };
/** 주소의 등록 도메인(eTLD+1). 앞의 www · m · mobile · old · new도 함께 떨어진다. IP나 점 없는 호스트는 ''. */
function 등록도메인(url) {
  let h;
  try {
    const x = new URL(String(url || '').trim());
    if (!/^https?:$/.test(x.protocol)) return '';
    h = x.hostname.toLowerCase().replace(/\.$/, '');
  } catch { return ''; }
  if (!h.includes('.') || h.startsWith('[') || /^[\d.]+$/.test(h) || /\.(local|internal|localhost)$/.test(h)) return '';
  const 조각 = h.split('.');
  const 두단 = 조각.length >= 3 && 조각.at(-1).length === 2 && 두단접미사.has(조각.at(-2));
  const 도메인 = 조각.slice(두단 ? -3 : -2).join('.');
  return 같은도메인[도메인] || 도메인;
}

/** 글 속 http(s) 주소들. 주소 바로 뒤에 붙은 한글 조사와 짝 없는 괄호는 뗀다. */
function 글주소들(글) {
  const 것 = [];
  for (const m of String(글 || '').matchAll(/https?:\/\/[^\s"'<>\]」』）`]+/gi)) {
    const 자른 = m[0].replace(/^(https?:\/\/[a-z0-9.:-]+)[^a-z0-9.:/?#-].*$/i, '$1');
    const u = 주소꺼내기(자른);
    if (u) 것.push(u);
  }
  return 것;
}
const 카드표시들 = (글) => [...String(글 || '').matchAll(/(?:수집카드|collected)\s*[:：]\s*([A-Za-z0-9][A-Za-z0-9:._-]*)/g)].map((m) => m[1].replace(/[.:]+$/, ''));

/* ── 수집함 ────────────────────────────────────────────────── */

/** 수집함 글(jsonl) → { 줄들, 주소: Map(주소 열쇠 → [줄]), 카드: Map(수집카드 id → [줄]) }. 깨진 줄은 건너뛴다. */
function 수집함풀기(글) {
  const 줄들 = [], 주소 = new Map(), 카드 = new Map();
  const 담기 = (m, k, o) => { if (!k) return; if (m.has(k)) m.get(k).push(o); else m.set(k, [o]); };
  for (const l of String(글 || '').replace(/^﻿/, '').split(/\r?\n/)) {
    if (!l.trim()) continue;
    let o;
    try { o = JSON.parse(l); } catch { continue; }
    if (!o || typeof o !== 'object' || Array.isArray(o) || 부서정의.수집전용부서인가(o.부서)) continue;
    줄들.push(o);
    담기(주소, 주소열쇠(주소꺼내기(o.출처)), o);
    if (typeof o.수집카드 === 'string') 담기(카드, o.수집카드, o);
  }
  return { 줄들, 주소, 카드 };
}
/** docs/오리진/수집함/<부서>.jsonl → 수집함풀기 결과. 파일이 없으면 빈 맵이다. */
function 수집함읽기(수집함폴더, 부서) {
  return 수집함풀기(수집함폴더 ? 읽기(path.join(수집함폴더, `${부서}.jsonl`)) : null);
}
/** 네 부서의 수집함. 옵션.수집함글({ 부서: 글 })이 있으면 폴더 대신 그 글을 본다(--원격의 origin/master 수집함). */
function 수집함들(옵션) {
  return Object.fromEntries(부서들.map((d) => [d, 옵션.수집함글 ? 수집함풀기(옵션.수집함글[d]) : 수집함읽기(옵션.수집함폴더, d)]));
}

const 기각색인이름 = '기각색인.json';
/**
 * 기각색인 글 → { version, seq, ids, urlSha256, idSeq, urlSeq }. 꼴이 틀리면 null. 순번 칸이 없는 옛 색인은 seq 0으로 본다.
 * idSeq · urlSeq는 그 결정을 본 순번이다. ids · urlSha256에 없는데 순번만 남은 것은 유호님이 다시 고르셔서 푼 자리다(뒤처진 PC가 되돌리지 못하게 남긴다).
 */
function 기각색인풀기(글) {
  let v;
  try { v = JSON.parse(String(글).replace(/^﻿/, '')); } catch { return null; }
  const 글들 = (a, 식) => Array.isArray(a) && a.every((x) => typeof x === 'string' && 식.test(x));
  const 아이디 = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,119}$/, 해시 = /^[0-9a-f]{64}$/;
  const 순번 = (n) => Number.isSafeInteger(n) && n >= 0;
  const 순번표 = (o, 식) => o === undefined || (Boolean(o) && typeof o === 'object' && !Array.isArray(o) && Object.entries(o).every(([k, n]) => 식.test(k) && 순번(n)));
  if (!v || v.version !== 1 || !글들(v.ids, 아이디) || !글들(v.urlSha256, 해시)) return null;
  if (!(v.seq === undefined || 순번(v.seq)) || !순번표(v.idSeq, 아이디) || !순번표(v.urlSeq, 해시)) return null;
  return { version: 1, seq: v.seq ?? 0, ids: v.ids, urlSha256: v.urlSha256, idSeq: v.idSeq || {}, urlSeq: v.urlSeq || {} };
}
/** 관문이 볼 기각색인 → { ids: Set, urls: Set, 깨짐 }. 원격이면 옵션.수집함글.기각색인, 아니면 수집함 폴더의 파일. 없으면 빈 색인. */
function 기각색인(옵션) {
  const 글 = 옵션.수집함글 ? 옵션.수집함글.기각색인 ?? null : 옵션.수집함폴더 ? 읽기(path.join(옵션.수집함폴더, 기각색인이름)) : null;
  const v = 글 === null ? { ids: [], urlSha256: [] } : 기각색인풀기(글);
  return { ids: new Set(v?.ids), urls: new Set(v?.urlSha256), 깨짐: !v };
}
const 주소해시 = (u) => crypto.createHash('sha256').update(주소열쇠(u)).digest('hex');

/* ── 3단계: 하드 관문 ──────────────────────────────────────── */

// 「휴면 계정을 제외한 재방문율」 같은 정상 근거를 버리지 않게, 근거로 쓰지 않는다고 또렷이 밝힌 줄만 뺀다.
const 부정식 = /근거로 쓰지 않는다|참고 안 함|참고하지 않는다|^[-*+]\s*(?:\[(?:제외|기각|불채택)\]|(?:제외|기각|불채택)\s*[:：])/;
const 단위 = '(?:회|건|%|퍼센트|명|일|분|초|배|번|줄|개|편|시간|주|점|원|토큰|자|ms|KB|MB|GB)';
// 단위 뒤에 글자가 바로 붙으면 단위가 아니다(「2주요 기능」). 사건 근거의 측정값은 조사(「3건이」)까지 받는다.
// 목표 수치는 흔한 단위 뒤의 조사와 비교어(「30회를」 「20%이상」)까지 받는다.
const 조사단위 = '(?:회|건|%|퍼센트|명|일|분|초|배|개|시간)(?:\\s*(?:이상|이하|초과|미만))?(?:으로|은|는|이|가|을|를|의|에|로|도|만)?';
const 수치식 = new RegExp(`\\d[\\d,.]*\\s*(?:${조사단위}|${단위})(?![가-힣A-Za-z])`, 'i');
const 측정식 = new RegExp(`\\d[\\d,.]*\\s*${단위}(?:이|가|을|를|은|는|의|로|에|씩|만|도)?(?![가-힣A-Za-z])`, 'i');
const 날짜지움 = (s) => s.replace(/\d{4}-\d{2}-\d{2}/g, ' ').replace(/\d{1,2}월\s*\d{1,2}일/g, ' ');
const 저장소경로식 = /(?<![\w.-])(?:\.\.?\/)*(?:tools|docs|tests|experiences|desktop|scripts|\.claude|\.github)\/[^\s`)\]」]+/;
const 바깥주소지움 = (s) => s.replace(/https?:\/\/(?:www\.)?synk\.im(?=\/)/gi, ' ').replace(/https?:\/\/\S+/gi, ' ');

/** 근거 절에서 실제로 쓰는 근거 줄(부정 · 제외 줄을 뺀 것). */
const 근거줄들 = (장) => 내용줄(장, '근거').filter((l) => !부정식.test(l.replace(/\*\*/g, '')));

function 검수행글(장) {
  return 내용줄(장, '완료 조건').map((l) => /^(?:[-*]\s+)?검수 행:\s*(.*?)\.?\s*$/.exec(l)).filter(Boolean).map((m) => m[1]).join(' ');
}
const 고객화면장 = (장) => 검수행글(장).includes('고객 화면');

const 경로식 = /^\/(?:[A-Za-z0-9_%~-]+\/)+$/;
/** 「- 측정 경로: /…/」의 경로. 없으면 null. */
function 측정경로(장) {
  for (const v of 열쇠값(내용줄(장, '재는 값'), '측정 경로')) {
    const m = /^`?(\/(?:[A-Za-z0-9_%~-]+\/)+)(?![^\s`,.;)])/.exec(v);
    if (m) return m[1];
  }
  return null;
}

const 끝조사식 = /\/(?:에서도|에서는|으로도|으로는|부터는|까지는|에도|에는|에서|으로|까지|부터|이나|이고|이다|입니다|이에요|예요|에|로|을|를|은|는|이|가|의|와|과|도|만|나|고|다)$/;
const 하드끝식 = /[\s"'`<>[\]{}「」『』（）‘’“”→|]/;
const 마크다운뒤경계식 = /^(?=$|[\s"'`<>[\]{}「」『』（）‘’“”→|),.;!?]|[^\x21-\x7e])/;
const 스킴없는싱크시작식 = /^(?:www\.)?synk[.\u3002\uFF0E\uFF61]im(?!(?:[A-Za-z0-9-]|[.\u3002\uFF0E\uFF61][A-Za-z0-9-]))/i;

/**
 * start에서 시작하는 URL 토큰의 끝 인덱스를 찾는다.
 * - 괄호는 토큰 안에서 연 깊이(깊이)만큼만 닫는 ')'를 포함하고, 깊이 0의 ')'는 바깥 괄호로 보고 멈춘다.
 * - ','·';'는 뒤가 끝·공백·https?://일 때만 경계로 보고, 경로 안의 쉼표(https://synk.im/korean/idioms,초급/ · https://example.org/a,초급(synk.im/…))는 한 토큰으로 소비한다.
 * - '·'는 뒤가 https?:// 또는 독립 synk.im 도메인일 때만 경계로 보고, 경로 안의 비ASCII('https://synk.im/korean/idioms·초급/')는 자르지 않고 한 토큰으로 남긴다.
 * - 닫는 마크다운 강조('*'/'**', '~~', 그리고 같은 줄 앞에 짝을 여는 '__'가 있을 때의 '__')만 문장 경계에서 멈추고, 일반 경로 끝의 '_'는 절대 지우지 않는다.
 */
function 주소끝찾기(s, start) {
  const 줄시작 = s.lastIndexOf('\n', start - 1) + 1;
  // 앞선 URL 내부의 * · ~ · __ 는 마크다운 여는 표식으로 세지 않는다.
  const 앞줄 = s.slice(줄시작, start)
    .replace(/https?:\/\/[^\s"'`<>[\]{}「」『』（）‘’“”→|)]+/gi, ' ')
    .replace(/(?:^|[\s「『(\[,;·→])[A-Za-z0-9._-]+\/[^\s"'`<>[\]{}「」『』（）‘’“”→|)]+/g, ' ');
  const 별둘열림 = ((앞줄.match(/\*\*/g) || []).length % 2) === 1;
  const 별하나열림 = ((앞줄.replace(/\*\*/g, '').match(/\*/g) || []).length % 2) === 1;
  const 물결열림 = ((앞줄.match(/~~/g) || []).length % 2) === 1;
  const 이중밑줄열림 = ((앞줄.match(/__/g) || []).length % 2) === 1;
  let i = start;
  let 깊이 = 0;
  while (i < s.length) {
    const ch = s[i];
    if (하드끝식.test(ch)) break;
    if (별둘열림 && ch === '*' && s[i + 1] === '*' && 마크다운뒤경계식.test(s.slice(i).replace(/^\*+/, ''))) break;
    if (별하나열림 && ch === '*' && s[i + 1] !== '*' && 마크다운뒤경계식.test(s.slice(i + 1))) break;
    if (물결열림 && ch === '~' && s[i + 1] === '~' && 마크다운뒤경계식.test(s.slice(i + 2))) break;
    if (이중밑줄열림 && ch === '_' && s[i + 1] === '_' && 마크다운뒤경계식.test(s.slice(i + 2))) break;
    if (i > start && /[^\x21-\x7e]/.test(s[i - 1]) && /^https?:\/\//i.test(s.slice(i))) break;
    if (ch === '(') { 깊이 += 1; i += 1; continue; }
    if (ch === ')') {
      if (깊이 === 0) break;
      깊이 -= 1;
      i += 1;
      continue;
    }
    if (ch === ',' || ch === ';') {
      const 뒤 = s.slice(i + 1);
      if (!뒤 || /^[\s]|^https?:\/\//i.test(뒤)) break;
    }
    if (ch === '·') {
      const 뒤 = s.slice(i + 1);
      if (/^https?:\/\//i.test(뒤) || 스킴없는싱크시작식.test(뒤)) break;
    }
    i += 1;
  }
  return i;
}

/** 단일 URL 문자열을 WHATWG URL 파서로 판독해 실제 synk.im(또는 www.synk.im) 호스트일 때만 정규화 객체를 돌려준다. */
function 싱크주소판독(후보주소) {
  const 꺼낸 = 주소꺼내기(후보주소);
  if (!꺼낸) return null;
  // 끝 슬래시 바로 뒤 한국어 조사(https://synk.im/studio/fit/에 → /studio/fit/)만 떼고, /studio/초급 · /lesson초급/ 같은 비ASCII 경로는 자르지 않는다.
  const 다듬음 = 꺼낸.replace(끝조사식, '/');
  try {
    const p = new URL(다듬음);
    if (!/^https?:$/.test(p.protocol)) return null;
    if (p.username || p.password) return null;
    if (p.hostname.toLowerCase().replace(/^www\./, '') !== 'synk.im') return null;
    const 경로원문 = 다듬음.replace(/^https?:\/\/[^/?#]*/i, '').replace(/[?#].*$/, '');
    const 비아스키경로 = /[^\x21-\x7e]/.test(경로원문);
    const 경로 = p.pathname.replace(/\/index\.html$/i, '/');
    const 루트인가 = 경로 === '/' || 경로 === '';
    const 끝슬래시 = 경로.endsWith('/') ? 경로 : `${경로}/`;
    return {
      pathname: 경로,
      정규경로: !비아스키경로 && !루트인가 && 경로식.test(끝슬래시) ? 끝슬래시 : null,
      루트인가,
    };
  } catch {
    return null;
  }
}

/**
 * 글에서 실제 synk.im(또는 www.synk.im) 호스트를 가리키는 주소들을 왼쪽→오른쪽 단일 패스 렉서로 뽑아 정규화한다.
 * - http(s):// · 비HTTP 스킴(ftp:// · mailto:) · 이메일(user@synk.im) · 스킴 없는 IPv4/localhost · 영문 TLD 외부 도메인(전각 점 포함)을
 *   한 번에 소비하고 버리므로, 외부 주소 내부의 synk.im 문자열이나 구분자 뒤 오탐을 구조적으로 차단한다.
 * - 괄호·라벨·강조(**…** · __…__)·구분자 뒤 주소는 별도 접두 화이트리스트 없이 자연스럽게 잡는다.
 */
function 싱크주소들(글) {
  const s = String(글 || '');
  const 결과 = [];
  let i = 0;
  while (i < s.length) {
    const 남음 = s.slice(i);
    if (/^https?:\/\//i.test(남음) && (i === 0 || !/[A-Za-z0-9+.]/.test(s[i - 1]))) {
      const 끝 = 주소끝찾기(s, i);
      const parsed = 싱크주소판독(s.slice(i, 끝));
      if (parsed) 결과.push(parsed);
      i = 끝;
      continue;
    }
    if ((i === 0 || !/[A-Za-z0-9+.-]/.test(s[i - 1])) && /^(?:[A-Za-z][A-Za-z0-9+.-]*:\/\/|mailto:)/i.test(남음)) {
      i = 주소끝찾기(s, i);
      continue;
    }
    if (i === 0 || !/[A-Za-z0-9._%+-]/.test(s[i - 1])) {
      const em = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:[.\u3002\uFF0E\uFF61][A-Za-z0-9-]+)+/.exec(남음);
      if (em) { i += em[0].length; continue; }
    }
    const 이중밑줄앞 = i >= 2 && s[i - 1] === '_' && s[i - 2] === '_' && (i === 2 || !/[A-Za-z0-9._/@\u3002\uFF0E\uFF61-]/.test(s[i - 3]));
    const 도메인앞경계 = i === 0 || 이중밑줄앞 || !/[A-Za-z0-9._/@\u3002\uFF0E\uFF61-]/.test(s[i - 1]);
    if (도메인앞경계) {
      // 스킴 없는 IPv6([::1]:3000/… · [::ffff:127.0.0.1]?q=…)는 콜론 2개 이상 + WHATWG URL 검증 통과 시에만 소비한다([1] 등 각주 오인 차단).
      const ipv6 = /^\[[0-9a-fA-F:.]*:[0-9a-fA-F:.]*:[0-9a-fA-F:.]*\]/.exec(남음);
      if (ipv6) {
        let 유효ipv6 = false;
        try { 유효ipv6 = Boolean(new URL(`http://${ipv6[0]}`)); } catch { /* 무시 */ }
        if (유효ipv6) {
          const 호스트끝 = i + ipv6[0].length;
          const 뒤문자 = s[호스트끝] || '';
          const 꼬리있음 = 뒤문자 === '/' || 뒤문자 === '?' || 뒤문자 === '#' || (뒤문자 === ':' && /^\d/.test(s.slice(호스트끝 + 1)));
          if (꼬리있음) { i = 주소끝찾기(s, 호스트끝); continue; }
        }
      }
      // 스킴 없는 IPv4 · localhost 외부 주소(127.0.0.1:3000/search?q=(synk.im/…) · 127.0.0.1?q=…)는 통째로 소비해 버린다.
      const ip = /^(?:(?:\d{1,3}\.){3}\d{1,3}|localhost)(?![A-Za-z0-9.\u3002\uFF0E\uFF61-])/i.exec(남음);
      if (ip) {
        const 호스트끝 = i + ip[0].length;
        const 뒤문자 = s[호스트끝] || '';
        const 꼬리있음 = 뒤문자 === '/' || 뒤문자 === '?' || 뒤문자 === '#' || (뒤문자 === ':' && /^\d/.test(s.slice(호스트끝 + 1)));
        if (꼬리있음) { i = 주소끝찾기(s, i); continue; }
      }
      // 전각 점(．。｡) 포함 도메인 전체를 한 번에 소비해 help．synk.im 이 synk.im 으로 잘못 잘리지 않게 한다.
      const dm = /^([A-Za-z0-9-]+(?:[.\u3002\uFF0E\uFF61][A-Za-z0-9-]+)*[.\u3002\uFF0E\uFF61][A-Za-z]{2,})(?!(?:[A-Za-z0-9-]|[.\u3002\uFF0E\uFF61][A-Za-z0-9-]))/.exec(남음);
      if (dm) {
        const 호스트 = dm[1];
        const 호스트끝 = i + 호스트.length;
        const 뒤문자 = s[호스트끝] || '';
        const 꼬리있음 = 뒤문자 === '/' || 뒤문자 === '?' || 뒤문자 === '#' || (뒤문자 === ':' && /^\d/.test(s.slice(호스트끝 + 1)));
        const 끝 = 꼬리있음 ? 주소끝찾기(s, i) : 호스트끝;
        const 호스트정규 = 호스트.replace(/[\u3002\uFF0E\uFF61]/g, '.').toLowerCase().replace(/^www\./, '');
        if (호스트정규 === 'synk.im') {
          const parsed = 싱크주소판독(`https://${s.slice(i, 끝)}`);
          if (parsed) 결과.push(parsed);
        }
        i = 끝;
        continue;
      }
    }
    i += 1;
  }
  return 결과;
}

/** 글 안의 http(s) 주소 또는 독립 토큰 가운데 실제 synk.im 호스트 주소가 하나라도 있는가(루트 https://synk.im/ 포함, 외부 URL 경로 제외). */
function 싱크사이트주소있음(글) {
  return 싱크주소들(글).length > 0;
}

/**
 * 장의 측정 경로 판독 상태(3값 분리 — 경로 없음과 꼴 오류·빈 선언을 뭉개지 않는다):
 * - { 상태: '경로', 쪽: '/…/', 선언됨 }: 유효한 측정 경로가 읽힘
 * - { 상태: '오류', 쪽: null, 선언됨, 사유, 원문 }: 「- 측정 경로:」 줄이 비었거나 꼴 오류·서로 다른 중복 선언, 또는 고객 화면 장에서 결과/본문 경로가 비정규·모호·상충·없음
 * - { 상태: '없음', 쪽: null, 선언됨: false }: 측정 경로 줄도 없고 고객 화면 장도 아닌 비웹 장
 */
function 장경로상태(장, 결과덮어쓰기) {
  const s = 장?.절?.get('재는 값');
  const 원줄들 = s
    ? 장.줄들.slice(s.시작, s.끝).map((l) => l.글).join('\n').replace(/<!--[\s\S]*?-->/g, '').split('\n')
    : [];
  const 선언들 = 원줄들
    .map((l) => /^[-*]\s+측정 경로\s*[:：]\s*(.*)$/.exec(l.replace(/\*\*/g, '').trim()))
    .filter(Boolean)
    .map((m) => m[1].trim());
  if (선언들.length) {
    const 뽑힌 = 선언들.map((v) => /^`?(\/(?:[A-Za-z0-9_%~-]+\/)+)(?![^\s`,.;)])/.exec(v)?.[1] || null);
    if (뽑힌.every(Boolean)) {
      const 고유 = [...new Set(뽑힌)];
      if (고유.length === 1) return { 상태: '경로', 쪽: 고유[0], 선언됨: true, 원문: 선언들.join(', ') };
      return { 상태: '오류', 쪽: null, 선언됨: true, 사유: `「- 측정 경로:」에 서로 다른 경로가 둘 이상 적혔다(${고유.join(', ')})`, 원문: 선언들.join(', ') };
    }
    const 원문 = 선언들.map((v) => v || '(비어 있음)').join(', ');
    return { 상태: '오류', 쪽: null, 선언됨: true, 사유: `「- 측정 경로:」 꼴이 맞지 않는다(${원문}) — /…/ 꼴로 적는다`, 원문 };
  }
  if (!고객화면장(장)) return { 상태: '없음', 쪽: null, 선언됨: false, 원문: '' };
  const 결과 = String(결과덮어쓰기 !== undefined ? 결과덮어쓰기 : (장.머리.결과 || ''));
  const 본문글 = ['재는 값', '만들 것', '한 문장'].flatMap((n) => 내용줄(장, n)).join('\n');
  // 결과의 명시적 「--경로 /…/」를 본문 명령과 충돌 없을 때 우선 채택하고, 결과에 --경로가 없으면 결과 주소와 본문 --경로를 교차 대조한다.
  const 결과명령들 = [...new Set([...결과.matchAll(/--경로\s+(\/(?:[A-Za-z0-9_%~-]+\/)+)/g)].map((m) => m[1]).filter((x) => 경로식.test(x)))];
  const 본문명령들 = [...new Set([...본문글.matchAll(/--경로\s+(\/(?:[A-Za-z0-9_%~-]+\/)+)/g)].map((m) => m[1]).filter((x) => 경로식.test(x)))];
  const 전체명령들 = [...new Set([...결과명령들, ...본문명령들])];
  if (전체명령들.length > 1) return { 상태: '오류', 쪽: null, 선언됨: false, 사유: `「--경로」에 서로 다른 경로가 둘 이상 적혔다(${전체명령들.join(', ')})`, 원문: '' };
  if (결과명령들.length === 1) return { 상태: '경로', 쪽: 결과명령들[0], 선언됨: false, 원문: '' };
  const 결과주소들 = 싱크주소들(결과);
  if (결과주소들.length) {
    const 정규들 = [...new Set(결과주소들.map((x) => x.정규경로).filter(Boolean))];
    if (!결과주소들.every((x) => Boolean(x.정규경로)) || 정규들.length !== 1) {
      return { 상태: '오류', 쪽: null, 선언됨: false, 사유: '고객 화면 장 결과에 비정규·루트·복수 synk.im 주소가 있어 측정 경로를 확정할 수 없다', 원문: 결과 };
    }
    if (본문명령들.length === 1 && 본문명령들[0] !== 정규들[0]) {
      return { 상태: '오류', 쪽: null, 선언됨: false, 사유: `「--경로」(${본문명령들[0]})와 결과 주소(${정규들[0]})가 서로 다르다`, 원문: 결과 };
    }
    return { 상태: '경로', 쪽: 정규들[0], 선언됨: false, 원문: '' };
  }
  if (본문명령들.length === 1) return { 상태: '경로', 쪽: 본문명령들[0], 선언됨: false, 원문: '' };
  const 본문주소들 = 싱크주소들(본문글);
  const 본문정규들 = [...new Set(본문주소들.map((x) => x.정규경로).filter(Boolean))];
  if (본문주소들.length && 본문주소들.every((x) => Boolean(x.정규경로)) && 본문정규들.length === 1) {
    return { 상태: '경로', 쪽: 본문정규들[0], 선언됨: false, 원문: '' };
  }
  return { 상태: '오류', 쪽: null, 선언됨: false, 사유: '고객 화면 장인데 측정 경로를 찾지 못했다(「- 측정 경로: /…/」 또는 결과의 synk.im/…/ 주소가 필요하다)', 원문: '' };
}

/**
 * 장의 전체 기록(장.전체기록)을 문서에 적힌 인과 순서대로 한 번 훑어, 미확정 반영 줄에 대한 공식 「경로확정」 적기 표
 * (Map: 장.기록 인덱스 → { 상태: '경로'|'없음', 쪽 })를 만든다.
 * - 각 적기 줄은 문서상 자기보다 앞선 반영 줄과 그 시점까지 기록된 불변 확정(반영 줄 또는 직후 이탈 줄의 「경로 「/.../」」·「없음」)만 본다.
 *   그래서 같은 분(HH:MM) 재반영에서도 앞 적기가 뒤 반영에 번지지 않고, 모호해서 거부된 적기가 나중 이탈 스냅샷으로 되살아나지 않는다.
 * - 본문의 가변 경로 유무를 보지 않으므로, 미확정 장에 본문 경로를 추가한 뒤 #N 확정하거나, 비웹 확정한 옛 장에 본문 경로가 사후 추가돼도 흔들리지 않는다.
 * - 허용 꼴(줄 전체 일치): 「경로확정 「#N <값>」」 · 「경로확정 「YYYY-MM-DD [HH:MM] <값>」」 · 「경로확정 「<값>」」(<값>은 /…/ 또는 없음).
 * - 날짜 · 생략 꼴은 그 시점에 미확정인 후보 반영 줄이 정확히 1개일 때만 적용한다(2개 이상 모호하면 닫힌 실패).
 */
function 경로확정표(장) {
  const 결과 = new Map();
  if (!장) return 결과;
  const 줄들 = Array.isArray(장.전체기록) && 장.전체기록.length
    ? 장.전체기록
    : [...(Array.isArray(장.기록) ? 장.기록 : []), ...(Array.isArray(장.적은기록) ? 장.적은기록 : [])];
  const 풀기 = (v) => (v === '없음' ? { 상태: '없음', 쪽: null }
    : v === '미확정' ? { 상태: '미확정', 쪽: null }
      : v && 경로식.test(v) ? { 상태: '경로', 쪽: v } : null);
  const 반영목록 = [];
  let 상태인덱스 = 0;
  let 순번 = 0;
  let 직전반영 = null;
  let 직전이탈봄 = false;
  for (const r of 줄들) {
    if (!r) continue;
    const 상태줄인가 = r.종류 === '상태' || (r.종류 === undefined && typeof r.상태 === 'string');
    if (상태줄인가) {
      const idx = 상태인덱스;
      상태인덱스 += 1;
      if (r.상태 === '반영됨') {
        순번 += 1;
        const 덧 = 풀기(r.덧말?.경로);
        직전반영 = { idx, 순번, e: r, 확정됨: Boolean(덧 && (덧.상태 === '경로' || 덧.상태 === '없음')) };
        직전이탈봄 = false;
        반영목록.push(직전반영);
      } else if (직전반영 && !직전이탈봄) {
        직전이탈봄 = true;
        if (!직전반영.확정됨) {
          const 덧 = 풀기(r.덧말?.경로);
          if (덧 && (덧.상태 === '경로' || 덧.상태 === '없음')) 직전반영.확정됨 = true;
        }
      }
      continue;
    }
    const m = /^경로확정 「(?:(?:#([1-9]\d*)|(\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?) )?([^」]+)」$/.exec(String(r.글 || '').trim());
    if (!m) continue;
    const [, 번호글, 지정날, 지정시각, 값] = m;
    const p = 값 === '없음' ? { 상태: '없음', 쪽: null } : 경로식.test(값) ? { 상태: '경로', 쪽: 값 } : null;
    if (!p) continue;
    const 후보 = 반영목록.filter((item) => {
      if (item.확정됨) return false;
      if (Number.isFinite(r.ms) && Number.isFinite(item.e.ms) && r.ms < item.e.ms) return false;
      if (번호글) return item.순번 === Number(번호글);
      if (지정날) {
        if (날ms(지정날) === null || 지정날 !== item.e.날) return false;
        if (지정시각 && 지정시각 !== item.e.시각) return false;
        return true;
      }
      return true;
    });
    if (후보.length === 1) 결과.set(후보[0].idx, p);
  }
  return 결과;
}

/** 장의 기록에서 idx번째 「반영됨」 줄 자체 또는 직후 상태 이탈 줄의 불변 「경로」 덧말을 푼다. 없으면 null. */
function 반영줄덧말경로(장, idx) {
  const 기록 = Array.isArray(장?.기록) ? 장.기록 : [];
  const e = 기록[idx];
  if (!e || e.상태 !== '반영됨') return null;
  const 풀기 = (v) => (v === '없음' ? { 상태: '없음', 쪽: null }
    : v === '미확정' ? { 상태: '미확정', 쪽: null }
      : v && 경로식.test(v) ? { 상태: '경로', 쪽: v } : null);
  const 직접 = 풀기(e.덧말?.경로);
  if (직접) return 직접;
  for (let j = idx + 1; j < 기록.length; j += 1) {
    const 다음 = 기록[j];
    if (!다음?.상태) continue;
    if (다음.상태 === '반영됨') break;
    return 풀기(다음.덧말?.경로);
  }
  return null;
}

/** 장의 측정 경로: 「- 측정 경로:」 → 「--경로 /…/」 → synk.im/…/ . 뒤의 둘은 고객 화면인 옛 장만 본다(내부 도구 장이 화면 주소를 말하기만 해도 겹치지 않게). */
function 장경로(장, 결과덮어쓰기) {
  return 장경로상태(장, 결과덮어쓰기).쪽;
}

/** 근거 줄의 확인일들: 「확인일: YYYY-MM-DD」 「(YYYY-MM-DD 확인)」. */
const 확인일들 = (줄) => [...줄.matchAll(/확인일\s*[:：]\s*(\d{4}-\d{2}-\d{2})|\((\d{4}-\d{2}-\d{2})\s*확인\)/g)].map((m) => m[1] || m[2]);

function 근거판정(장, 함들, 지금날, 색인) {
  const 부서 = 장.머리.부서;
  const 줄들 = 근거줄들(장);
  const 걸림 = [];
  const 내함 = 함들[부서] || 수집함풀기('');
  // 동결 하드웨어 줄(부서정의.줄동결, 검수 r4 P1-6)은 「써 볼 것」이어도 유효 근거가 아니다 — 동결 카드를 인용해 기획됨 근거 관문을 지나지 못한다.
  const 나쁨 = (o) => o.유호님결정 === '안 씀' || o.근거상태 === '실패' || 부서정의.줄동결(o);
  const 모든주소줄 = (k) => (k ? 부서들.flatMap((d) => 함들[d].주소.get(k) || []) : []);
  const 주소막힘 = (u) => 모든주소줄(주소열쇠(u)).find((o) => 나쁨(o) && (typeof o.수집카드 !== 'string' || 게시물단위(u)));
  const 모든카드줄 = (id) => 부서들.flatMap((d) => 함들[d].카드.get(id) || []);

  // 1. 안 쓰기로 했거나 거짓으로 확인된 근거는 부서와 상관없이 막는다. 카드는 id로, 주소는 게시물 단위로만 본다
  //    (수집 카드 줄의 출처가 회사 홈페이지면 그 회사의 다른 기능까지 막지 않는다).
  if (색인.깨짐) 걸림.push({ 사유키: 'reject-index-broken', 글: '수집함의 기각색인.json을 읽지 못해 버린 근거를 가릴 수 없다. 파일을 고친 뒤 다시 본다' });
  const 막음 = (무엇, 안씀) => 걸림.push({ 사유키: 'evidence-rejected', 글: `「근거」의 ${무엇}은 수집함에서 ${안씀 === '동결' ? '장기 하드웨어로 동결(frozen_drop)된 것' : 안씀 ? '유호님이 「안 씀」으로 정하신 것' : '근거 확인에 실패한 것'}이다. 다른 근거로 바꾼다` });
  const 막은까닭 = (o) => (o.유호님결정 === '안 씀' ? true : 부서정의.줄동결(o) ? '동결' : false);
  for (const l of 줄들) {
    const 고른주소 = new Set(); // 이 줄에 적은 「써 볼 것」 카드의 주소: 카드의 결정이 주소의 「안 씀」보다 앞선다
    for (const id of 카드표시들(l)) {
      // 커밋된 기각은 수집함 줄에 남은 옛 「써 볼 것」보다 앞선다.
      if (색인.ids.has(id)) { 막음(`수집카드:${id}`, true); continue; }
      const 행들 = 모든카드줄(id);
      const 나쁜 = 행들.find(나쁨);
      if (나쁜) { 막음(`수집카드:${id}`, 막은까닭(나쁜)); continue; }
      const 고름 = 행들.some((o) => o.유호님결정 === '써 볼 것');
      if (고름) { for (const o of 행들) 고른주소.add(주소열쇠(주소꺼내기(o.출처))); continue; }
      const 주소행 = 행들.map((o) => 주소꺼내기(o.출처)).filter(Boolean);
      if (주소행.some((u) => 주소막힘(u) || 색인.urls.has(주소해시(u)))) 막음(`수집카드:${id}`, true);
    }
    for (const u of 글주소들(l)) {
      const k = 주소열쇠(u);
      if (고른주소.has(k)) continue;
      const 나쁜 = 주소막힘(u);
      if (나쁜) 막음(u, 막은까닭(나쁜));
      else if (k && 색인.urls.has(주소해시(u))) 막음(u, true);
    }
  }

  if (부서 === 내부키) {
    const 글 = 줄들.join('\n');
    const 주소뺀 = 글.replace(/https?:\/\/\S+/gi, ' ');
    const 경로있음 = 저장소경로식.test(주소뺀);
    // 경로 이름에 든 장 id · 커밋 · 숫자는 사건 근거로 세지 않는다.
    const 경로뺀 = 주소뺀.replace(new RegExp(저장소경로식.source, 'g'), ' ');
    const 사건있음 = /https?:\/\/\S/.test(글) || 장아이디머리식.test(경로뺀)
      || [...경로뺀.matchAll(/(?<![0-9a-zA-Z])[0-9a-f]{7,40}(?![0-9a-zA-Z])/g)].some((m) => /\d/.test(m[0]) && /[a-f]/.test(m[0]))
      || 측정식.test(날짜지움(경로뺀));
    if (!경로있음 || !사건있음) {
      const 없음 = [!경로있음 && '저장소 경로', !사건있음 && '사건 근거'].filter(Boolean).join(', ');
      걸림.push({ 사유키: 'internal-evidence-missing', 글: `부서 ALL(전체)인 장의 「근거」에는 저장소 경로(tools/ · docs/ 등)와 사건 근거(커밋, 회고나 장 id, 단위가 붙은 측정값, 주소)가 하나씩 있어야 한다(없는 것: ${없음})` });
    }
    return 걸림;
  }

  // 한 줄에 주소가 여럿이면 확인일이 어느 주소의 것인지 알 수 없다.
  if (줄들.some((l) => 확인일들(l).length && new Set(글주소들(l).map(주소열쇠).filter(Boolean)).size >= 2)) {
    걸림.push({ 사유키: 'evidence-date-shared', 글: '「근거」의 한 줄에 주소 둘 이상이 확인일을 함께 쓴다. 주소마다 줄을 나누고 줄마다 「(YYYY-MM-DD 확인)」을 적는다' });
  }

  // 2. (A) 유호님이 「써 볼 것」으로 고르신 카드가 이 부서 수집함에 실제로 있으면 통과.
  if (줄들.flatMap(카드표시들).some((id) => (내함.카드.get(id) || []).some((o) => o.유호님결정 === '써 볼 것' && !나쁨(o)))) return 걸림;

  // 3. (B) 등록 도메인이 다른 출처 둘 이상, 각각 30일 안에 확인한 것.
  const 도메인들 = new Map();
  for (const l of 줄들) {
    for (const u of 글주소들(l)) {
      const d = 등록도메인(u);
      if (!d || d === 'synk.im') continue; // 우리 화면은 독립 출처가 아니다
      const 행들 = (내함.주소.get(주소열쇠(u)) || []).filter((o) => !나쁨(o));
      const 날들 = [...확인일들(l), ...행들.map((o) => String(o.날짜 || ''))].filter((x) => 날ms(x) !== null);
      const 지남 = 날들.map((x) => (날ms(지금날) - 날ms(x)) / 하루ms).filter((n) => n >= 0);
      const 앞 = 도메인들.get(d) || { 날있음: false, 신선: false };
      도메인들.set(d, { 날있음: 앞.날있음 || 지남.length > 0, 신선: 앞.신선 || 지남.some((n) => n <= 신선일수) });
    }
  }
  const 모두 = [...도메인들.values()];
  const 신선수 = 모두.filter((x) => x.신선).length, 날수 = 모두.filter((x) => x.날있음).length;
  if (신선수 >= 2) return 걸림;
  if (날수 >= 2) {
    걸림.push({ 사유키: 'evidence-stale', 글: `「근거」의 출처 가운데 최근 ${신선일수}일 안에 확인한 도메인이 ${신선수}개다(둘 이상). 주소를 다시 열어 「(YYYY-MM-DD 확인)」을 고친다` });
  } else {
    걸림.push({ 사유키: 'evidence-shortage', 글: `「근거」에 확인한 날이 있는 독립 출처(등록 도메인이 다른 주소)가 ${날수}개다(둘 이상). 수집함에 있는 주소를 쓰거나 줄에 「(YYYY-MM-DD 확인)」을 적는다. 유호님이 「써 볼 것」으로 고르신 카드는 「수집카드:<id>」 하나로도 된다` });
  }
  return 걸림;
}

/** 격차 줄의 값 하나가 구체적인가(기준을 가리키고, 설명이 있다). */
function 격차맞나(값, 부서) {
  const s = 바깥주소지움(값);
  const 이름 = 격차이름들(부서).join('|');
  const 기준들 = [
    new RegExp(`(?:${이름})\\s*약점\\s*[①②③123]`),
    new RegExp(`자산/(?:${이름})\\.md`),
    /(?<![\w.-])(?:\.\.?\/)*(?:experiences|tools|desktop|docs)\/[^\s`)\]」]+/,
    /(?<![\w.:/~-])\/(?:[a-z0-9][a-z0-9_-]*\/)+/i,
  ];
  if (값.length < 12 || !기준들.some((r) => r.test(s))) return false;
  let 설명 = s;
  for (const r of 기준들) 설명 = 설명.replace(new RegExp(r.source, `${r.flags}g`), ' ');
  설명 = 설명.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return (설명.match(/\p{L}/gu) || []).length >= 4 && !/^(?:추후|나중|미정|작성 예정|해당 없음|TBD|TODO)/i.test(설명);
}

/** 목표 값에 숫자와 단위가 있는가(기간을 말하는 14일과 날짜는 목표 숫자로 세지 않는다). */
const 목표맞나 = (값) => 수치식.test(날짜지움(값).replace(/(?:D\s*\+\s*)?(?<!\d)14\s*일/gi, ' '));

/** RSI를 시행하는 장인가: 파일 이름 날짜나 첫 기록 날짜 가운데 하나라도 시행날 이후다(한쪽만 앞당겨 빠져나가지 못한다). */
function 시행대상(장) {
  const id날 = 장.id정보?.날 || '', 첫날 = 장.전체기록?.[0]?.날 || '';
  return id날 >= RSI시행날 || 첫날 >= RSI시행날;
}
const 집은상태 = new Set(['만드는중', '검수중', '반영됨']);
/**
 * 지금 구현 회차(마지막으로 집히지 않은 상태였던 줄의 뒤)에서 집은 줄에 도구가 적은 「근거 「통과 <날>」」이 있는가. 앞 회차의 통과는 빌리지 못한다.
 * 판 밖에서 끝난 장을 닫은 줄로 시작한 회차는 구현 회차가 집은 적이 없으므로 묻지 않는다.
 */
function 통과기록있음(장) {
  if (판밖.판밖회차인가(장)) return true;
  // 검수중 · 반영됨에서 지적을 고치러 돌아온 줄만 건너뛴다. 설계중 같은 데서 손으로 적은 만드는중은 새로 집은 줄로 본다.
  const 기록 = (장.기록 || []).filter((e) => e.상태);
  const 회차 = 기록.slice(기록.findLastIndex((e) => !집은상태.has(e.상태)) + 1);
  const 집은 = 회차.reverse().find((e) => e.상태 === '만드는중' && !집은상태.has(e.이전));
  return Boolean(집은 && /^통과 \d{4}-\d{2}-\d{2}$/.test(집은.덧말?.근거 || ''));
}

/**
 * 장 하나의 RSI 관문 판정 → [{ 종류: 'RSI', 사유키, 글 }](빈 배열이면 통과).
 * 파일 이름이나 첫 기록의 날짜가 시행날 이후인 장(또는 옵션.RSI강제)만 본다. 초안은 보지 않고, 근거와 신선도는 「기획됨」이거나 집을 때(옵션.집기검사)만 본다.
 * 집힌 뒤의 장은 기록에 「근거 「통과 …」」이 있는지만 본다(나이는 다시 보지 않는다).
 * 옵션: 지금ms · 수집함폴더(또는 수집함글, 수집함오류) · 대상상태 · 집기검사 · RSI강제.
 */
function RSI관문판정(장, 옵션 = {}) {
  const id날 = 장.id정보?.날 || null;
  if (!(시행대상(장) || 옵션.RSI강제 === true)) return [];
  const 대상상태 = 옵션.대상상태 || 장.머리.상태;
  if (초안상태.has(대상상태) && 옵션.집기검사 !== true) return [];
  const 걸림 = [];
  const 더 = (사유키, 글) => 걸림.push({ 종류: 'RSI', 사유키, 글 });
  if (id날 && 장.머리.만든날 !== id날) 더('date-mismatch', `파일 이름 날짜와 만든날이 다르다(파일 이름 ${id날}, 만든날 ${장.머리.만든날 || '비어 있음'})`);
  // 이미 집혔거나 끝난 장은 근거의 나이로 다시 막지 않는다(집을 때 통과한 사실은 기록의 「근거 「통과 …」」에 남는다).
  if (대상상태 !== '기획됨' && 옵션.집기검사 !== true) {
    if (집은상태.has(대상상태) && !통과기록있음(장)) 더('evidence-pass-missing', `${대상상태}인데 기록에 「근거 「통과 …」」이 없다. 손으로 상태를 적지 말고 기획됨에서 node tools/오리진판.js 상태로 집는다`);
    return 걸림;
  }
  if (옵션.수집함오류?.length) 더('evidence-store-unreadable', `원격 수집함을 읽지 못해 근거를 판정할 수 없다: ${옵션.수집함오류.join(', ')}`);

  const 부서 = 장.머리.부서;
  const 고객화면 = 고객화면장(장);
  if (부서 === 내부키 && 고객화면) 더('dept-customer-screen', '검수 행에 고객 화면이 든 장은 부서를 ALL(전체)로 올리지 못한다. 담당 부서의 장으로 올린다');
  for (const x of 근거판정(장, 수집함들(옵션), 한국날(시계(옵션)), 기각색인(옵션))) 더(x.사유키, x.글);
  if (부서 !== 내부키) {
    const 값들 = ['근거', '참고할 최고 사례', '만들 것'].flatMap((n) => 열쇠값(내용줄(장, n), '(?:벤치마크 대비 |우리 )?격차'));
    if (!값들.some((v) => 격차맞나(v, 부서))) 더('gap-missing', `「- 격차: …」 줄에 기준(「${부서} 약점 ①②③」, 자산/${부서}.md, 저장소 경로, 웹 경로 가운데 하나)과 구체 설명을 함께 적는다`);
  }
  if (고객화면 && !측정경로(장)) 더('measure-path-missing', '검수 행이 고객 화면인 장은 「재는 값」에 「- 측정 경로: /…/」 줄이 있어야 한다');
  if (!열쇠값(내용줄(장, '재는 값'), 고객화면 ? '14일 목표' : '(?:14일 )?목표').some(목표맞나)) 더('target-missing', '「재는 값」에 「- 14일 목표: …」 줄이 있고 그 값에 숫자와 단위가 있어야 한다(예: 방문 30회 이상, 전환율 20% 이상)');
  return 걸림;
}

/* ── 3단계: 맞춤 조사 요청 ─────────────────────────────────── */

// 수집으로 풀 수 있는 사유와 질문의 뒷부분. 나머지 사유(날짜 · 목표 · 측정 경로 · 부서)는 장을 쓴 쪽이 고친다.
const 질문꼴 = {
  'evidence-shortage': '같은 문제를 푼 제품에서 쓰는 사람의 반응과 숫자를 서로 다른 사이트 두 곳 이상에서 확인할 수 있는 사례',
  'evidence-stale': '같은 문제를 푼 제품을 최근 30일 안에 다시 확인한 사용자 반응과 숫자',
  'evidence-rejected': '같은 문제를 푼 제품 가운데 이미 버린 출처가 아닌 곳에서 확인할 수 있는 사용자 반응과 숫자',
  'gap-missing': '같은 문제를 가장 잘 푼 제품이 처음 쓰는 사람을 이끄는 흐름과 다시 오게 만드는 장치',
};

/** 공개 저장소의 한 줄 글로 다듬는다(주석 · 주소 · 로컬 경로 · 메일 · 전화 · 「」를 뺀다). */
function 깨끗이(글, n = 60) {
  const s = String(글 || '').replace(/<!--[\s\S]*?-->|[<>]/g, ' ').replace(/https?:\/\/\S+/gi, ' ')
    .replace(/(?<![A-Za-z0-9])[A-Za-z]:[\\/]\S*|\\\\\S+|(?<![\w.:/])\/(?:Users|home|root|srv|opt|etc)\/\S*/g, ' ')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, ' ').replace(/(?<!\d)(?:\+?82[-\s]?)?0?1[016789][-\s.]?\d{3,4}[-\s.]?\d{4}(?!\d)/g, ' ')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}「」`[\]]+/gu, ' ').replace(/\s+/g, ' ').trim();
  return [...s].length <= n ? s : [...s].slice(0, n).join('').trim();
}
const 흔한말 = new Set('있는 없는 하나 모두 처음 다시 바로 오늘 매일 사람 화면 만들기 만든 위한 있게 하게 하는 되는 함께 그리고 우리 제품 도구 기능'.split(' '));
const 낱말들 = (글) => [...new Set(String(글 || '').normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => [...w].length >= 2 && !흔한말.has(w) && !/^\d+$/.test(w)))];
/** 답이 왔는지 대 볼 핵심어. 제목에서 먼저 뽑고 모자라면 한 문장에서 채운다. */
function 핵심어들(장) {
  const 말 = 낱말들(깨끗이(장.제목, 200));
  if (말.length < 3) for (const w of 낱말들(깨끗이(내용줄(장, '한 문장').join(' '), 200))) if (!말.includes(w)) 말.push(w);
  return 말.slice(0, 8);
}

function 큐읽기(file) {
  const 글 = 읽기(file);
  if (글 === null) return { version: 1, requests: [] };
  let v;
  try { v = JSON.parse(글.replace(/^﻿/, '')); } catch { v = null; }
  if (!v || v.version !== 1 || !Array.isArray(v.requests) || !v.requests.every((q) => q && typeof q === 'object')) throw new RSI오류(`맞춤 요청 큐의 꼴이 틀렸다: ${path.basename(file)}`);
  return v;
}
function 원자쓰기(file, 글) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const 임시 = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  try { fs.writeFileSync(임시, 글, { flag: 'wx' }); replaceFile(임시, file); } finally { fs.rmSync(임시, { force: true }); }
}
/** 심볼릭 링크 · 정션 · 대소문자(윈도)를 푼 실제 경로. 아직 없는 파일은 있는 폴더까지 푼다. */
function 정규경로(file) {
  let 앞 = path.resolve(file);
  const 뒤 = [];
  for (;;) {
    try { 앞 = fs.realpathSync.native(앞); break; } catch { /* 아직 없다 */ }
    const 위 = path.dirname(앞);
    if (위 === 앞) break;
    뒤.unshift(path.basename(앞));
    앞 = 위;
  }
  const 길 = path.join(앞, ...뒤);
  return process.platform === 'win32' ? 길.toLowerCase() : 길;
}
/** 파일들의 잠금 파일을 정규화 경로 사전순으로(모든 도구가 같은 차례로 잡아 교착이 없다). */
const 잠금차례 = (files) => [...new Map(files.map((f) => [정규경로(f), f]))].sort(([a], [b]) => 글견주기(a, b)).map(([, f]) => `${f}.lock`);

/** --요청과 --큐가 같은 파일이거나 한쪽만 바뀐 부름을 거절한다(공용 파일과 다른 파일이 엇갈려 쓰이지 않게). */
function 요청경로검사({ 요청, 큐, 요청파일, 큐파일 }) {
  if (Boolean(요청) !== Boolean(큐)) throw new RSI오류('--요청과 --큐는 짝으로 함께 준다(한쪽만 바꾸면 공용 파일과 엇갈린다)');
  const [a, b] = [요청파일 || 요청, 큐파일 || 큐];
  if (!a || !b) return;
  const 같은파일 = () => { try { const [x, y] = [fs.statSync(a, { bigint: true }), fs.statSync(b, { bigint: true })]; return x.ino !== 0n && x.ino === y.ino && x.dev === y.dev; } catch { return false; } };
  if (정규경로(a) === 정규경로(b) || 같은파일()) throw new RSI오류('--요청과 --큐가 같은 파일이다. 서로 다른 파일을 준다');
}

/** 파일 하나나 여럿을 잠그고 일한다. 여럿이면 잠금차례대로 잡고, 하나라도 못 잡으면 잡은 것을 풀고 멈춘다. */
function 잠그고(files, 기다림ms, 일) {
  const 끝 = Date.now() + 기다림ms, 풀기들 = [];
  try {
    for (const lock of 잠금차례([files].flat())) {
      let 풀기 = acquireLock(lock);
      while (!풀기 && Date.now() < 끝) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
        풀기 = acquireLock(lock);
      }
      if (!풀기) throw new RSI오류(`다른 쪽이 쓰고 있어 멈췄다: ${path.basename(lock)}`, 1);
      풀기들.push(풀기);
    }
    return 일();
  } finally { while (풀기들.length) 풀기들.pop()(); }
}

/** 요청.md에서 부서 절의 줄 범위 [시작, 끝). 절이 없으면 null. */
function 부서절범위(줄들, 부서) {
  const i = 줄들.findIndex((l) => new RegExp(`^##\\s+${부서}(?![A-Za-z])`).test(l));
  if (i < 0) return null;
  let 끝 = i + 1;
  while (끝 < 줄들.length && !/^##\s/.test(줄들[끝])) 끝 += 1;
  return [i, 끝];
}
/** 부서 절의 자동 요청 줄(열린 것, 또는 사람이나 도구가 닫은 것) [{ 카드, 글 }]. */
function 자동줄(글, 부서, 닫힌 = false) {
  const 줄들 = String(글 || '').split(/\r?\n/);
  const r = 부서절범위(줄들, 부서);
  if (!r) return [];
  return 줄들.slice(r[0] + 1, r[1]).map((l) => (닫힌 ? /^\s*[-*]\s+\[[xX]\]\s+(.+?)\s*<!--\s*카드:(\S+?)\s*-->\s*$/ : /^\s*[-*]\s+\[ \]\s+(.+?)\s*<!--\s*카드:(\S+?)\s*-->\s*$/).exec(l)).filter(Boolean).map((m) => ({ 글: m[1], 카드: m[2] }));
}
/**
 * 큐에는 열려 있는데 사람이 요청.md에서 - [x]로 닫은 요청들. 글까지 같은 줄을 먼저 보고, 사람이 글을 고쳤으면 그 카드의 열린 요청이 하나일 때만 잇는다.
 * 앞 회차에 닫힌 같은 글의 줄은 세지 않는다(큐만 쓰고 멈춘 새 요청을 닫힌 것으로 잘못 보지 않게).
 */
function 수동마감찾기(큐, 글) {
  const 칸 = (q) => ({ 부서: q.부서 ?? q.dept, 카드: q.cardId ?? q.카드, 글: String(q.질문 ?? q.question ?? q.글 ?? '').replace(/\s+/g, ' ').trim(), 상태: q.status ?? q.상태 });
  const 것 = [];
  for (const 부서 of 부서들) {
    const 열린줄 = 자동줄(글, 부서), 닫힌줄 = 자동줄(글, 부서, true).map((x) => ({ ...x, 글: x.글.replace(/\s+/g, ' ').trim() }));
    const 내것 = 큐.requests.filter((q) => 칸(q).부서 === 부서);
    const 열린것 = 내것.filter((q) => 칸(q).상태 === 'open');
    for (const q of 열린것) {
      const c = 칸(q);
      if (열린줄.some((x) => x.카드 === c.카드 && x.글 === c.글)) continue;
      const 앞닫힘 = (맞나) => 내것.filter((x) => 칸(x).상태 === 'answered' && 칸(x).카드 === c.카드 && 맞나(칸(x))).length;
      const 같은글 = 닫힌줄.filter((x) => x.카드 === c.카드 && x.글 === c.글).length;
      const 고친글 = 닫힌줄.filter((x) => x.카드 === c.카드 && !내것.some((y) => 칸(y).카드 === c.카드 && 칸(y).글 === x.글)).length;
      const 하나뿐 = 열린것.filter((x) => 칸(x).카드 === c.카드).length === 1 && !열린줄.some((x) => x.카드 === c.카드);
      const 고친앞닫힘 = 앞닫힘((x) => !닫힌줄.some((y) => y.카드 === c.카드 && y.글 === x.글));
      if (같은글 > 앞닫힘((x) => x.글 === c.글) || (하나뿐 && 고친글 > 고친앞닫힘)) 것.push(q);
    }
  }
  return 것;
}

const 요청칸 = (q) => ({ 부서: q.부서 ?? q.dept, 카드: q.cardId ?? q.카드 ?? null, 글: String(q.질문 ?? q.question ?? q.글 ?? '').replace(/\s+/g, ' ').trim(), 상태: q.status ?? q.상태 });
/** 요청 하나를 answered로 바꾼다(옛 칸 이름 「상태」도 받는다). */
function 요청마감(q, 누가, 때) {
  if (Object.hasOwn(q, 'status') || !Object.hasOwn(q, '상태')) q.status = 'answered'; else q.상태 = 'answered';
  q.answeredAt = 때;
  q.answeredBy = 누가;
}

// 이 상태인 장은 더 모을 근거가 없다. 열린 요청이 부서 자리를 붙잡지 않게 닫는다.
const 요청끝상태 = new Set(['버림', '닫음', '만드는중', '검수중', '반영됨']);
/** 판 폴더에 있는 장의 머리 상태. 없으면 null. */
function 장상태읽기(판폴더, id) {
  if (typeof id !== 'string' || !/^\d{6}-[\p{L}\p{N}_-]+$/u.test(id)) return null;
  const 글 = 읽기(path.join(판폴더, `${id}.md`));
  return 글 === null ? null : /^- 상태:[ \t]*(\S+)/m.exec(글.split(/^## /m)[0])?.[1] ?? null;
}
/** 열렸거나 기다리는 요청 가운데 장이 이미 집혔거나 끝난 것들. 상태찾기(id) → 상태나 null. */
const 끝난장요청들 = (큐, 상태찾기) => 큐.requests.filter((q) => ['open', 'queued'].includes(요청칸(q).상태) && 요청끝상태.has(상태찾기(요청칸(q).카드)));

/**
 * 요청.md에서 이 요청의 줄을 - [x]로 닫는다 → { 글, 닫음 }. 「카드:<id>」 표식이 있는 줄은 그 id가 같은 것만 닫는다(같은 질문의 다른 장은 건드리지 않는다).
 * 한 장에 요청이 여럿일 수 있어 그 장의 줄 가운데 글이 같은 것을 닫고, 글이 바뀐 줄은 고친글까지를 줄 때 그 장의 열린 줄 모두를 닫는다.
 * 표식 없는 줄은 글이 같고 하나뿐일 때만 닫는다. 카드가 없는 옛 요청은 표식 없는 줄만 닫는다(남의 카드 줄을 닫지 않는다).
 */
function 요청줄닫기(글, q, { 고친글까지 = false, 표식없는줄 = true } = {}) {
  const 끝 = /\r\n/.test(글) ? '\r\n' : '\n';
  const 줄들 = 글.split(/\r?\n/);
  const c = 요청칸(q);
  const 후보 = [];
  let 절 = null;
  줄들.forEach((l, i) => {
    const 머리 = /^##\s+(.*)$/.exec(l);
    if (머리) { 절 = 머리[1]; return; }
    const m = /^(\s*[-*]\s+)\[ \](\s+)(.+?)\s*$/.exec(l);
    if (m) 후보.push({ i, 절, 카드: /<!--\s*카드:(\S+?)\s*-->/.exec(m[3])?.[1] || null, 글: m[3].replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').trim() });
  });
  const 내줄 = c.카드 ? 후보.filter((x) => x.카드 === c.카드) : [];
  let 것 = 내줄.filter((x) => x.글 === c.글);
  if (!것.length && (고친글까지 || (!c.글 && 내줄.length === 1))) 것 = 내줄;
  if (!것.length && !내줄.length && 표식없는줄) {
    const 내절 = new RegExp(`^${c.부서}(?![A-Za-z])`);
    const 같은글 = 후보.filter((x) => !x.카드 && 내절.test(x.절 || '') && x.글 === c.글);
    if (같은글.length === 1) 것 = 같은글;
  }
  for (const x of 것) 줄들[x.i] = 줄들[x.i].replace('[ ]', '[x]');
  return { 글: 것.length ? 줄들.join(끝) : 글, 닫음: 것.length > 0 };
}
/**
 * 큐에서 닫힌(answered) 요청들의 요청.md 줄을 닫는다 → 글. 「카드:<id>」 표식이 붙은 줄만 닫고, 표식 없는 줄(사람이 새로 적은 요청)은 글이 같아도 둔다.
 * 열리거나 기다리는 요청이 하나도 없는 카드는 사람이 글을 고친 줄까지 그 카드의 열린 줄을 모두 닫는다
 * (큐만 쓰고 멈춘 회차도 다음 부름에서 맞춰진다).
 */
function 닫힌줄맞춤(글, 큐) {
  const 남은 = 큐.requests.map(요청칸).filter((c) => c.상태 === 'open' || c.상태 === 'queued');
  for (const q of 큐.requests) {
    const c = 요청칸(q);
    if (c.상태 !== 'answered' || 남은.some((x) => x.카드 === c.카드 && x.부서 === c.부서 && x.글 === c.글)) continue;
    글 = 요청줄닫기(글, q, { 표식없는줄: false }).글;
  }
  const 끝난카드 = new Set(큐.requests.map(요청칸).filter((c) => c.카드 && c.상태 === 'answered' && !남은.some((x) => x.카드 === c.카드)).map((c) => c.카드));
  return 글.split('\n').map((l) => {
    const 카드 = /^\s*[-*]\s+\[ \]\s.*<!--\s*카드:(\S+?)\s*-->/.exec(l)?.[1];
    return 카드 && 끝난카드.has(카드) ? l.replace('[ ]', '[x]') : l;
  }).join('\n');
}

/** 부서 절의 마지막 내용 뒤에 한 줄을 넣는다(절이 없으면 끝에 만든다). */
function 줄넣기(글, 부서, 새줄) {
  const 끝 = /\r\n/.test(글) ? '\r\n' : '\n';
  const 줄들 = 글.split(/\r?\n/);
  const r = 부서절범위(줄들, 부서);
  if (!r) return `${글.replace(/\s+$/, '')}${끝}${끝}## ${부서}${끝}${끝}${새줄}${끝}`;
  let 뒤 = r[1] - 1;
  while (뒤 > r[0] && !줄들[뒤].trim()) 뒤 -= 1;
  const 넣을것 = 뒤 === r[0] ? ['', 새줄] : [새줄];
  줄들.splice(뒤 + 1, 0, ...넣을것);
  if (줄들[뒤 + 1 + 넣을것.length] === undefined) 줄들.push('');
  return 줄들.join(끝);
}

/**
 * 관문에 걸린 장의 모자란 근거를 수집 요청으로 낸다.
 * 맞춤요청.json(정본, 꼴은 tools/오리진수집연계.js 머리말) → 요청.md 차례로 쓰고, 두 파일의 .lock을 오리진수집연계와 같은 차례로 잡는다.
 * 사람이 요청.md에서 - [x]로 닫은 줄은 먼저 큐에 answered(answeredBy: 'manual')로 옮기고, 사람이 닫은 요청은 다시 내지 않는다(다시 내려면 큐에서 그 요청을 지운다).
 * 같은 장 · 같은 사유의 열린 요청은 다시 만들지 않는다(answered가 된 뒤에는 새 회차로 다시 낸다). 부서마다 요청.md의 열린 자동 줄은 둘까지고,
 * 넘치면 큐에 queued로 남겼다가 자리가 나면 다음 부름에서 연다. 실행이 아니면 아무것도 쓰지 않는다(잠금 포함).
 * 잠금을 잡은 뒤 장(판폴더)과 수집함(수집함폴더)을 다시 읽어 아직 남은 사유만 낸다(기다리는 사이 동기화가 푼 사유를 다시 열지 않게).
 * 이미 집혔거나 끝난 장의 요청은 먼저 닫아 자리를 비운다. 원격 판을 보는 부름은 원격장: true와 장상태(id → 상태), 그 판과 같은 커밋에서 읽은 수집함글을 준다(판정과 다시 보기가 같은 수집함을 본다).
 */
function 요청발행({ 장, 걸림들, 요청파일, 큐파일, 지금ms, 실행 = false, 기다림ms = 5000, 판폴더, 수집함폴더, 장풀기, 원격장 = false, 장상태, 수집함글 } = {}) {
  const 부서 = 장.머리.부서;
  if (부서 === 내부키) return { 건너뜀: true, 까닭: '부서 ALL(전체) 카드는 외부 수집 요청 대상이 아니다' };
  if (!부서들.includes(부서)) return { 건너뜀: true, 까닭: `모르는 부서: ${부서 || '비어 있음'}` };
  const 사유들 = [...new Set((걸림들 || []).map((x) => x.사유키))];
  const 고칠것 = 사유들.filter((k) => !질문꼴[k]);
  const 물을것 = 사유들.filter((k) => 질문꼴[k]);
  if (!물을것.length) return { 건너뜀: true, 까닭: 사유들.length ? `수집이 아니라 장을 고쳐 풀 사유다: ${고칠것.join(', ')}` : '관문에 걸린 것이 없다' };
  요청경로검사({ 요청: 요청파일, 큐: 큐파일 });
  const 때 = new Date(시계({ 지금ms })).toISOString();
  const 판자리 = path.resolve(판폴더 || path.join(path.dirname(큐파일), '..', '판')), 함자리 = path.resolve(수집함폴더 || path.dirname(요청파일));
  const 상태찾기 = 장상태 || ((id) => 장상태읽기(판자리, id));
  /** 지금도 남은 사유들. 다시 읽을 장이 없으면(판 폴더를 주지 않은 부름) 받은 사유 그대로다. */
  const 남은사유 = () => {
    if (요청끝상태.has(상태찾기(장.id))) return [];
    let 새장 = 장;
    if (!원격장) {
      const 글 = 읽기(path.join(판자리, `${장.id}.md`));
      if (글 === null) return 판폴더 ? [] : 물을것;
      새장 = (장풀기 || require('../오리진판.js').장풀기)(글, `${장.id}.md`);
    }
    const 키들 = new Set(RSI관문판정(새장, { 지금ms, 대상상태: '기획됨', 수집함폴더: 함자리, 수집함글 }).map((x) => x.사유키));
    return 물을것.filter((k) => 키들.has(k));
  };
  const 일 = () => {
    const 큐 = 큐읽기(큐파일);
    let 글 = 읽기(요청파일) ?? '# 수집 요청\n';
    const 앞큐 = JSON.stringify(큐), 앞글 = 글;
    const 발행 = [], 대기 = [], 이미열림 = [], 수동마감 = [];
    for (const q of 수동마감찾기(큐, 글)) 요청마감(q, 'manual', 때);
    const 끝난것 = 끝난장요청들(큐, 상태찾기);
    for (const q of 끝난것) 요청마감(q, 'card-closed', 때);
    글 = 닫힌줄맞춤(글, 큐);
    const 낼것 = 실행 ? 남은사유() : 물을것;
    const 줄열기 = (q) => {
      const 열린 = 자동줄(글, 부서);
      if (열린.some((x) => x.카드 === q.cardId && x.글 === q.질문)) return '있음';
      if (열린.length >= 열린요청상한) return '자리없음';
      글 = 줄넣기(글, 부서, `- [ ] ${q.질문} <!-- 카드:${q.cardId} -->`);
      return '열음';
    };
    const 보고 = (q) => ({ 열쇠: `${q.cardId}::${q.reasonKey}`, 부서, 질문: q.질문, status: q.status });
    for (const 사유키 of 낼것) {
      const 같은 = 큐.requests.filter((q) => q.cardId === 장.id && q.reasonKey === 사유키);
      let q = 같은.find((x) => x.status === 'open') || 같은.find((x) => x.status === 'queued');
      if (!q && 같은.at(-1)?.answeredBy === 'manual') { 수동마감.push(보고(같은.at(-1))); continue; }
      const 원래 = q ? q.status : null;
      if (!q) {
        q = { cardId: 장.id, reasonKey: 사유키, 부서, 질문: `「${깨끗이(장.제목) || 장.id}」처럼 ${질문꼴[사유키]}`, 핵심어: 핵심어들(장), status: 'queued', createdAt: 때 };
        큐.requests.push(q);
      }
      // 앞 실행이 큐만 쓰고 멈췄으면 열린 요청의 md 줄도 마저 넣는다.
      const r = 줄열기(q);
      if (원래 === 'open' && r === '있음') { 이미열림.push(보고(q)); continue; }
      q.status = r === '자리없음' ? 'queued' : 'open';
      (q.status === 'open' ? 발행 : 대기).push(보고(q));
    }
    if (실행) {
      if (JSON.stringify(큐) !== 앞큐) 원자쓰기(큐파일, `${JSON.stringify(큐, null, 2)}\n`);
      if (글 !== 앞글) 원자쓰기(요청파일, 글);
    }
    return { 실행, 장: 장.id, 발행, 대기, 이미열림, 수동마감, 고칠것, 풀린것: 물을것.filter((k) => !낼것.includes(k)), 장끝남: 끝난것.map(보고) };
  };
  return 실행 ? 잠그고([요청파일, 큐파일], 기다림ms, 일) : 일();
}

/** 다른 판 폴더를 보면서 --요청과 --큐를 둘 다 주지 않으면 공용 요청을 쓰지 않는다. 막을 때만 까닭을 낸다. */
function 공용요청막음({ 판폴더, 기본판폴더, 요청, 큐 }) {
  return path.resolve(판폴더) !== path.resolve(기본판폴더) && !(요청 && 큐) ? '기본 판이 아닌 폴더라 공용 요청을 쓰지 않는다. --요청과 --큐를 함께 준다' : null;
}

/* ── 4단계: 슬롯 배분 ──────────────────────────────────────── */

/**
 * 새 장 목록(이미 차례 순)을 최근 작업의 쏠림에 맞춰 다시 줄 세운다 → { 목록, 배분 }.
 * ALL 25% 강제 상한(2026-12-07 Astra #2): 개편일(옵션.개편일, 기본 2026-12-07) 뒤 최근 14일에 집히거나 반영된 장과 지금 도는 장(만드는중 · 검수중),
 * 지금 살아 있는 공유 선점(옵션.선점들, tools/lib/오리진선점.cjs)을 표본으로 세어, ALL을 하나 더 집으면 25%를 넘을 때
 * (4 × (최근ALL수 + 1) > 최근총수 + 1) 부서 장을 앞세우고 배분에 allQuotaExceeded: true를 적는다.
 * 차례 1인 긴급 선행 ALL 장은 맨 앞의 하나만 제 자리를 지킨다. 옵션.강제상한이 true이면 부서 장이 있을 때 나머지 ALL 장은 목록에서 뺀다.
 */
function 슬롯배분정렬(새목록, 전체장들, 옵션 = {}) {
  const 지금 = 시계(옵션), 일수 = 옵션.기간일수 || 14;
  // 시험 실행 안(NODE_TEST_CONTEXT)에서만 SYNK_ORIGIN_REFORM_DATE로 개편일을 바꿀 수 있다(옛 날짜의 시험 판으로 상한을 재게).
  const 고른개편일 = 옵션.개편일 || (process.env.NODE_TEST_CONTEXT && process.env.SYNK_ORIGIN_REFORM_DATE) || 개편일;
  const 개편ms = (날ms(고른개편일) ?? 9 * 3600000) - 9 * 3600000; // 한국 시각 그날 0시
  const 시작 = Math.max(지금 - 일수 * 하루ms, 개편ms);
  const 부서별최근수 = Object.fromEntries([...부서들, 내부키].map((d) => [d, 0]));
  let 최근총수 = 0;
  const 본 = new Set();
  const 세기 = (id, 부서) => {
    if (본.has(id)) return;
    본.add(id);
    최근총수 += 1;
    if (Object.hasOwn(부서별최근수, 부서)) 부서별최근수[부서] += 1;
  };
  for (const 장 of 전체장들) {
    // 지금 도는 장(만드는중 · 검수중)은 언제 집혔든 지금의 일이다. 지난 일(집음 · 반영)은 개편일 뒤 최근 14일 것만 센다.
    // 판 밖에서 끝난 장을 닫은 회차는 구현 회차가 집은 일이 아니라, 다시 열어 고친 줄까지 세지 않는다(여러 장을 한날에 닫아도 상한이 흔들리지 않게).
    const 도는 = 장.머리.상태 === '만드는중' || 장.머리.상태 === '검수중';
    const 최근 = 도는 || 장.기록.some((e, i) => (e.상태 === '만드는중' || e.상태 === '반영됨') && e.ms <= 지금 && e.ms >= 시작 && !판밖.판밖회차줄인가(장, i));
    if (최근) 세기(장.id, 장.머리.부서);
  }
  // 살아 있는 선점: 다른 워크트리가 막 집어 아직 판에 적히지 않은 장도 센다.
  const 장부서 = new Map(전체장들.map((장) => [장.id, 장.머리.부서]));
  for (const x of 옵션.선점들 || []) {
    const id = x?.card_id ?? x?.cardId;
    if (typeof id !== 'string') continue;
    세기(id, 장부서.get(id) ?? 부서정의.부서아이디정규식().exec(id)?.[1] ?? null);
  }
  // 앞선 선택(이어받기 장 등 이 목록보다 앞에 붙는 장)도 표본에 넣는다(이미 도는 장으로 셌으면 본 집합이 거른다 — 검수 Astra P1).
  for (const x of 옵션.앞선선택 || []) {
    const 장 = x?.장 || x;
    if (장?.id) 세기(장.id, 장.머리?.부서 ?? null);
  }
  const 최근전체수 = 부서별최근수[내부키];
  const allQuotaExceeded = 4 * (최근전체수 + 1) > 최근총수 + 1;
  const 낸다 = (목록, 적용됨, 사유, 순서바뀜 = false, 뺀ALL = []) => ({
    목록, 배분: { 적용됨, 사유, 순서바뀜, 최근전체수, 최근ALL수: 최근전체수, 최근총수, 부서별최근수, 상한비율: 0.25, allQuotaExceeded, 뺀ALL },
  });
  const 전체인가 = (x) => x.장.머리.부서 === 내부키;
  const 부서인가 = (x) => 부서들.includes(x.장.머리.부서);
  const 예외장 = 새목록.find((x) => 전체인가(x) && Number(x.장.머리.차례) === 1);
  const 예외 = (x) => x === 예외장;
  // 강제 상한(검수 Astra P1): 정렬된 후보를 차례로 훑으며 누적 ALL · 누적 총수를 갱신하고, 긴급 예외(차례 1인 ALL 하나)가 아닌 ALL 장은
  // 그 장을 더해도 25% 안(4 × (누적ALL + 1) ≤ 누적총 + 1)일 때만 남긴다. 한 번에 여러 장을 집어도 접두 전체가 25%를 넘지 않는다.
  // 예: 최근 부서 3 · ALL 0에서 비긴급 ALL 2장 → 첫째(1/4 = 25%)는 남기고 둘째(2/5 = 40%)는 뺀다.
  const 누적상한 = (목록) => {
    let 누적ALL = 최근전체수, 누적총 = 최근총수;
    const 남김 = [], 뺀ALL = [];
    for (const x of 목록) {
      if (!전체인가(x)) { 남김.push(x); 누적총 += 1; continue; }
      if (예외(x) || 4 * (누적ALL + 1) <= 누적총 + 1) { 남김.push(x); 누적ALL += 1; 누적총 += 1; continue; }
      뺀ALL.push(x.장.id);
    }
    return { 남김, 뺀ALL };
  };
  const 강제 = 옵션.강제상한 === true;
  // ALL 장과 부서 장이 함께 있고 상한을 넘으면 부서 장을 앞세운다(차례 1인 긴급 선행 ALL 장은 제 자리를 지킨다).
  let 목록 = 새목록;
  let 적용됨 = false;
  let 사유;
  if (!새목록.some(전체인가) || !새목록.some(부서인가)) 사유 = 'ALL 장과 부서 장이 함께 있지 않다';
  else if (!allQuotaExceeded) 사유 = `ALL 장이 개편 뒤 최근 작업의 25% 안이다(ALL ${최근전체수} / ${최근총수})`;
  else {
    const 나머지 = 새목록.map((x, i) => ({ x, i })).filter(({ x }) => !예외(x));
    나머지.sort((a, b) => Number(!부서인가(a.x)) - Number(!부서인가(b.x))
      || (부서인가(a.x) ? 부서별최근수[a.x.장.머리.부서] - 부서별최근수[b.x.장.머리.부서] : 0) || a.i - b.i);
    const 차례대로 = 나머지.map(({ x }) => x);
    목록 = 새목록.map((x) => (예외(x) ? x : 차례대로.shift()));
    적용됨 = true;
    사유 = `개편 뒤 최근 ${일수}일 작업 ${최근총수}장 가운데 ALL이 ${최근전체수}장이라 하나 더 집으면 25%를 넘는다. 부서 장을 먼저 낸다`;
  }
  let 뺀ALL = [];
  if (강제 && 목록.some(전체인가)) {
    const r = 누적상한(목록);
    뺀ALL = r.뺀ALL;
    목록 = r.남김;
    if (뺀ALL.length) {
      적용됨 = true;
      사유 = `개편 뒤 최근 ${일수}일 작업 ${최근총수}장 가운데 ALL이 ${최근전체수}장이다. 이번에 함께 집는 장까지 누적해 25%를 넘는 ALL ${뺀ALL.length}장을 뺐다(강제 상한)`;
    }
  }
  return 낸다(목록, 적용됨, 사유, 목록.length !== 새목록.length || 목록.some((x, i) => x !== 새목록[i]), 뺀ALL);
}

/* ── 4단계: 사전 채점 ──────────────────────────────────────── */

// 사람이 모은 옛 줄(근거상태 칸 없음)은 지표에 확인한 날이 적힌 것만 확인됨으로 본다(오리진수집연계 요약과 같은 잣대).
const 옛줄확인 = (o) => /\d{4}[-.]\d{1,2}[-.]\d{1,2}[^.()]{0,14}확인(?!\s*(?:못|안|불가|되지|하지))/.test(String(o.지표 || ''));

function 판훑기(폴더) {
  const 주소들 = new Set(), 카드들 = new Set(), 부서건수 = Object.fromEntries(부서들.map((d) => [d, 0]));
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(폴더).filter((n) => n.endsWith('.md') && n !== 'README.md' && !/^[._]/.test(n)); } catch { /* 판이 없다 */ }
  for (const n of 이름들) {
    const 글 = 읽기(path.join(폴더, n)) || '';
    for (const u of 글주소들(글)) 주소들.add(주소열쇠(u));
    for (const id of 카드표시들(글)) 카드들.add(id);
    const 부서 = /^- 부서:\s*(\S+)/m.exec(글)?.[1], 상태 = /^- 상태:\s*(\S+)/m.exec(글)?.[1];
    if (Object.hasOwn(부서건수, 부서 || '') && 상태 !== '버림') 부서건수[부서] += 1;
  }
  return { 주소들, 카드들, 부서건수 };
}

// SHIFT 출처의 가중치는 여기서 따로 올리거나 내리지 않는다. docs/오리진/SHIFT_수집판정_설계.md 5절의 베이지안 고속 RSI가 전담한다(이중 조정 금지).
function 채점(c, 부서건수, 자산말) {
  const 근거 = (c.근거상태 === '확인됨' ? 20 : 8) + (c.유호님결정 === '써 볼 것' ? 10 : 0);
  const 겹침 = 낱말들(c.본문).filter((w) => 자산말.has(w)).length;
  const 점 = {
    근거,
    분해표: 5 * c.채운칸,
    부서갈증: Math.max(0, 20 - 5 * 부서건수),
    자산연결: Math.min(20, 겹침 * 4) + (/웹|화면|퀴즈|카드|링크|문구|영상|단추|체험/.test(c.시험) ? 10 : c.시험 ? 5 : 0),
  };
  return { 점수: Object.values(점).reduce((a, b) => a + b, 0), 점수항목: 점 };
}
function 후보견주기(a, b) {
  return b.점수 - a.점수 || a.부서건수 - b.부서건수 || 글견주기(b.날짜, a.날짜) || 글견주기(a.출처 || '', b.출처 || '') || 글견주기(a.수집카드 || '', b.수집카드 || '');
}

/**
 * 모인 근거를 0~100점으로 줄 세운다 → { 구현가능, 조사필요, 전체, 제외, 부서건수, 불량스냅샷 }. 파일을 쓰지 않는다.
 * 옵션: 부서 · 상위(10) · 판 · 수집함 · 원천 · 자산(폴더). 기본은 이 저장소와 tools/오리진수집연계.js의 원천 자리다.
 */
function 후보사전채점(옵션 = {}) {
  const 연계 = require('../오리진수집연계.js');
  const { 공용작업본 } = require('./공용작업본.js');
  const 뿌리 = path.resolve(__dirname, '..', '..');
  const 오리진 = (...p) => path.join(뿌리, 'docs', '오리진', ...p);
  const 원천 = path.resolve(옵션.원천 || process.env.SYNK_ORIGIN_SERVER_COLLECT_DIR || path.join(공용작업본(뿌리), '.tmp', '오리진', '수집서버'));
  const 수집함 = path.resolve(옵션.수집함 || 오리진('수집함')), 자산 = path.resolve(옵션.자산 || 오리진('자산'));
  const 상위 = 옵션.상위 ?? 10;
  const { 정상, 불량 } = 연계.스냅샷읽기(원천);
  const 장부 = 연계.색인합치기(연계.장부쌓기(연계.장부읽기(원천), 정상), 연계.기각색인읽기(수집함));
  const 판값 = 판훑기(path.resolve(옵션.판 || 오리진('판')));
  const 자산말 = Object.fromEntries(부서들.map((d) => [d, new Set(낱말들(읽기(path.join(자산, `${d}.md`)) || ''))]));
  const 고른부서 = 옵션.부서 ? [옵션.부서] : 부서들;
  const 제외 = { '안 씀': 0, '근거 실패': 0, '판에 인용됨': 0, '주소 없음': 0, '같은 주소': 0, '동결': 0, '사람이 지움': 0 };
  const 지운 = 연계.지운카드들(수집함); // 기획이 수집함에서 지운 카드는 스냅샷에 남아 있어도 후보로 다시 올리지 않는다

  const 원줄 = [];
  for (const x of 정상.at(-1)?.v.items || []) {
    if (!부서들.includes(x.dept)) continue;
    if (지운.has(x.id)) { 제외['사람이 지움'] += 1; continue; }
    // 0번 동결(frozen_drop): 장기 하드웨어 항목은 후보에 넣지 않는다(옛 스냅샷이나 손으로 넣은 스냅샷에 남아 있어도).
    if (부서정의.항목동결(x)) { 제외['동결'] += 1; continue; } // 분해표(teardown)의 중첩 글까지 본다(검수 r3 P1-6)
    const t = x.teardown, 값 = (k) => t[k].map((y) => y.값).join(' / ');
    원줄.push({
      부서: x.dept, 제목: 깨끗이(x.title, 120), 주소들: [x.officialUrl, x.url].filter(Boolean), 결정주소들: [x.url].filter(Boolean), 수집카드: x.id, 결정: x.유호님결정, 근거상태: x.근거상태, 통과: x.screenStatus === 'pass',
      채운칸: ['핵심흐름', '첫가치체감', '전환장치', '한계주의'].filter((k) => t[k].length).length, 시험: x.whyUs || '', 날짜: x.lastSeenDate, 어디: '스냅샷',
      본문: [x.title, x.summary, x.whyUs, 값('핵심흐름'), 값('첫가치체감'), 값('전환장치')].join(' '),
    });
  }
  for (const d of 부서들) {
    for (const o of 수집함읽기(수집함, d).줄들) {
      if (부서정의.줄동결(o)) { 제외['동결'] += 1; continue; } // 분해표.핵심흐름 · 한계주의 …까지 본다(오리진수집연계와 같은 판정)
      const t = o.분해표 && typeof o.분해표 === 'object' ? o.분해표 : null;
      const u = 주소꺼내기(o.출처);
      원줄.push({
        부서: d, 제목: 깨끗이(o.제목, 120), 주소들: u ? [u] : [], 수집카드: typeof o.수집카드 === 'string' ? o.수집카드 : null, 결정: o.유호님결정 ?? null,
        근거상태: o.근거상태 ?? (옛줄확인(o) ? '확인됨' : '미확인'), 통과: true,
        채운칸: (t ? [t.핵심흐름, t.첫가치체감, t.전환장치, t.한계주의] : [o.칭찬, o.불만, o.지표, o.시험]).filter((v) => String(v || '').trim()).length,
        시험: String(o.시험 || ''), 날짜: String(o.날짜 || ''), 어디: '수집함', 본문: [o.제목, o.칭찬, o.불만, o.시험].join(' '),
      });
    }
  }
  // 같은 주소(또는 같은 카드)는 한 묶음이다. 「안 씀」과 실패는 그 카드와 게시물 주소에만 번지고 회사 홈페이지로는 번지지 않는다.
  const 묶음들 = [];
  for (const c of 원줄) {
    const 열쇠들 = c.주소들.map(주소열쇠).filter(Boolean);
    if (!열쇠들.length) { 제외['주소 없음'] += 1; continue; }
    if (c.수집카드) 열쇠들.push(`카드 ${c.수집카드}`);
    const 닿은 = 묶음들.filter((m) => 열쇠들.some((k) => m.열쇠들.has(k)));
    const m = 닿은[0] || { 열쇠들: new Set(), 것들: [] };
    if (!닿은.length) 묶음들.push(m);
    for (const 다른 of 닿은.slice(1)) {
      다른.열쇠들.forEach((k) => m.열쇠들.add(k));
      m.것들.push(...다른.것들);
      묶음들.splice(묶음들.indexOf(다른), 1);
    }
    열쇠들.forEach((k) => m.열쇠들.add(k));
    m.것들.push({ ...c, 유호님결정: 연계.결정찾기(장부, c.수집카드, c.결정주소들 || c.주소들) || c.결정, 근거상태: 연계.근거찾기(장부, c.수집카드) || c.근거상태 });
  }
  const 번질열쇠 = (c) => [...(c.결정주소들 || c.주소들).filter((u) => !c.수집카드 || 게시물단위(u)).map(주소열쇠), c.수집카드 && `카드 ${c.수집카드}`].filter(Boolean);
  const 모두 = 묶음들.flatMap((m) => m.것들);
  const 열쇠모음 = (맞나) => new Set(모두.filter(맞나).flatMap(번질열쇠));
  const 안씀열쇠 = 열쇠모음((c) => c.유호님결정 === '안 씀'), 실패열쇠 = 열쇠모음((c) => c.근거상태 === '실패');
  const 안씀인가 = (c) => c.유호님결정 === '안 씀' || (c.유호님결정 !== '써 볼 것' && 번질열쇠(c).some((k) => 안씀열쇠.has(k)));
  const 실패인가 = (c) => c.근거상태 === '실패' || 번질열쇠(c).some((k) => 실패열쇠.has(k));
  const 구현 = [], 조사 = [];
  for (const m of 묶음들) {
    const 성한 = m.것들.filter((c) => !안씀인가(c) && !실패인가(c));
    if (!성한.length) { 제외[m.것들.some(안씀인가) ? '안 씀' : '근거 실패'] += 1; continue; }
    m.것들 = 성한;
    if ([...m.열쇠들].some((k) => 판값.주소들.has(k) || (k.startsWith('카드 ') && 판값.카드들.has(k.slice(3))))) { 제외['판에 인용됨'] += 1; continue; }
    const 부서것 = m.것들.filter((c) => 고른부서.includes(c.부서)).map((c) => ({
      부서: c.부서, 제목: c.제목, 출처: c.주소들.map(안전한공개주소).find(Boolean) || null, 수집카드: c.수집카드, 유호님결정: c.유호님결정, 근거상태: c.근거상태, 날짜: c.날짜, 어디: c.어디,
      ...채점(c, 판값.부서건수[c.부서], 자산말[c.부서]), 부서건수: 판값.부서건수[c.부서],
      자격: c.유호님결정 === '써 볼 것' || (c.근거상태 === '확인됨' && c.통과) ? '구현가능' : '조사필요',
    })).filter((c) => c.출처);
    if (!부서것.length) continue;
    부서것.sort((a, b) => Number(b.자격 === '구현가능') - Number(a.자격 === '구현가능') || 후보견주기(a, b));
    제외['같은 주소'] += 부서것.length - 1;
    (부서것[0].자격 === '구현가능' ? 구현 : 조사).push(부서것[0]);
  }
  구현.sort(후보견주기);
  조사.sort(후보견주기);
  return { 최신순번: 정상.at(-1)?.v.seq ?? null, 불량스냅샷: 불량.length, 부서: 옵션.부서 || null, 부서건수: 판값.부서건수, 전체: { 구현가능: 구현.length, 조사필요: 조사.length }, 구현가능: 구현.slice(0, 상위), 조사필요: 조사.slice(0, 상위), 제외 };
}

module.exports = {
  RSI시행날, 부서들, 내부키, 개편일, RSI오류, 등록도메인, 주소열쇠, 글주소들, 수집함읽기, 수집함풀기, 기각색인풀기, 시행대상, RSI관문판정, 내용줄, 열쇠값, 경로식, 측정경로, 싱크주소들, 장경로상태, 장경로, 싱크사이트주소있음, 반영줄덧말경로, 경로확정표, 고객화면장,
  요청발행, 요청줄닫기, 닫힌줄맞춤, 요청마감, 장상태읽기, 끝난장요청들, 공용요청막음, 요청경로검사, 수동마감찾기, 정규경로, 잠금차례, 슬롯배분정렬, 후보사전채점, 한국날, 날ms, 잠그고, 원자쓰기, 읽기,
};
