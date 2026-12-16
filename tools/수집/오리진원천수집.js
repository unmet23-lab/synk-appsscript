#!/usr/bin/env node
'use strict';
/**
 * 오리진 원천 수집(2026-12-02). 유호님이 오리진을 총괄 · 수집 · 기획 · 구현으로 나누신 날의 수집 역할이다(docs/오리진/역할/수집.md,
 * 「수집은 수집을 잘하는 AI가, 고르는 것은 Claude가」). 부서 하나의 「모을 인정 지표」를 GPT 6.3 Astra high와 카본에 같은 요청문으로 동시에 묻고,
 * 받은 줄을 저장소 밖에 쌓는다. 고르고 저장소(docs/오리진/수집함/)에 넣는 일은 기획 회차가 한다.
 * Windows 「SYNK 수집」(tools/수집/돌리기.js)이 목록.json의 「오리진원천-<부서>」 줄로 부른다. AI 세션 없이 돈다.
 *
 *   node tools/수집/오리진원천수집.js <ARTIST|CONTENTS|ACADEMY|LIFE|MARKETING|SHIFT|EXPERIENCE|LAB|PULSE|PATH> [--마른] [--다시] [--시간분 55]
 *     EXPERIENCE는 이름을 지정할 때만 받는 수집 전용 부서다. 기획이 확인한 줄은 수집함/EXPERIENCE.jsonl에 쌓는다.
 *     2026-12-07 Wave 2A: 기본 목록(부서들)은 tools/lib/부서정의.cjs의 6영문 키(ARTIST · CONTENTS · ACADEMY · LIFE · MARKETING · SHIFT)다.
 *     옛 4키(LAB · PULSE · PATH)는 호환 브리지로 계속 받는다. 본질에 옛 절이 없으면 LAB → ACADEMY, PATH → LIFE, PULSE → ARTIST + CONTENTS + MARKETING(합친 절)으로 읽는다.
 *     요청.md 초점과 수집함 출처는 새 키 절 · 파일이 없으면 옛 키(ACADEMY → LAB 등)의 것을, 옛 키로 부르면 옮겨 간 새 키의 것도 읽는다.
 *     --마른    요청문과 부를 명령만 보이고 부르지 않는다(아무것도 쓰지 않는다).
 *     --다시    같은 날 이미 받았어도 다시 받는다. 앞 회차 파일은 <날짜>/이전-<시각>/으로 옮겨 둔다.
 *     --시간분  부서 하나의 전체 한도(기본 55, 주소 열기까지). 부름마다 남은 시간을 한도로 준다. 넘긴 담당은 「시간 넘김」으로 적고 남은 답으로 끝낸다.
 *               12-02 agy 웹 검색으로 바꾼 뒤 첫 LAB 회차가 36분(카본 2,168초, 도구 148번), 19:21 둘째 LAB 회차가 28분(1,663초: 카본 1,654초 · 도구 146번,
 *               SOL 1,039초, 주소 열기 9초) 걸렸다. 첫 판의 40분은 빠듯해, 두 실측 가운데 긴 36분의 1.5배로 55분을 둔다.
 *               55분에서 끝 여유 1분과 주소 열기 몫 4분을 빼면 담당에게는 50분이 간다.
 *
 * 요청문 = docs/오리진/수집_지시문.md의 틀 + docs/오리진/본질.md의 그 부서 절(「모을 인정 지표」) + 오늘의 초점 + 다시 내지 말 출처.
 *   오늘의 초점: docs/오리진/수집함/요청.md 「## <부서>」 절에서 위에서부터 안 한 줄(- [ ]) 둘까지. 없으면 지표 갈래를 날짜로 돌려 하나.
 *   다시 내지 말 출처: docs/오리진/수집함/<부서>.jsonl과 지난 날짜의 <부서>_줄.jsonl에서 최근 200개(거르기는 전부로 한다). 버린 주소(<부서>_버림.jsonl)는 넣지 않는다.
 *   이 목록을 「같은 주소는 받아도 버린다」고 적었더니 같은 글의 비슷한 새 주소를 지어냈다(12-02). 그래서 같은 글을 다시 내지 말고 주소를 짓지 말라고 적는다.
 * 담당: SOL은 tools/codex계정.js exec(웹 검색 live), 카본은 `agy -p`(웹 검색과 웹 읽기 도구만, 공모찾기.js의 Gemini 길). 모델 값은 tools/수집/모델.js에서 읽는다.
 *   첫 판은 카본을 tools/lib/제미나이구독호출.js로 불렀는데, 그 길은 「도구 없이 답한다」를 붙이는 검수용 길이라 카본이 검색하지 않고 기억으로 답했다
 *   (12-02 첫 LAB 회차 게시물 단위 주소 15%). 그래서 공모찾기.js처럼 agy를 직접 부르고, 요청문 앞에 파일 도구를 막는 앞머리를 붙인다.
 *   agy는 요청문을 명령줄 인자로 받으므로 길면 「다시 내지 말 출처」를 뒤에서부터 덜어 낸다. 부름마다 --log-file을 받아 도구를 몇 번 불렀는지 로그에 적는다.
 *   카본이 빈 답이면 한 번만 다시 부른다(12-02 바퀴의 첫 부름이 비었다). 한쪽이 막혀도 남은 쪽 답으로 끝낸다.
 * 주소 열기: 거르고 남은 줄의 주소를 도구가 한 번씩 연다(12-02 카본이 낸 23개 가운데 8개가 없는 글이었다). 한 번에 넷, 하나에 15초.
 *   줄의 `주소확인`에 「열림」(200대) · 「없음」(404 · 410) · 「못 엶」(403 · 429 · 시간 넘김 · 사이트 첫 쪽으로 돌려보냄 · 그 밖)을, 열림이 아니면 `주소까닭`을 적는다.
 *   200이어도 글 대신 로봇 확인 쪽이 오거나 글자가 거의 없으면 「못 엶」이다(12-02 레딧 글 둘과 「Checking your browser」 쪽 하나가 200이었다). 버리지는 않는다.
 *   「없음」은 줄 파일에서 빼고 <부서>_버림.jsonl에 남긴다. 「못 엶」은 로봇을 막는 사이트가 많아 표시만 한다. 글의 내용이 줄과 맞는지는 보지 않는다(기획 회차의 몫).
 *   담당 부름의 마감을 4분(한도가 짧으면 한도의 5분의 1) 앞당겨 주소 열기에 쓴다. 그래도 모자라면 남은 줄은 「못 엶」이다.
 * 결과: <공용 작업본>/.tmp/수집/오리진/<날짜>/(SYNK_COLLECT_DIR가 있으면 그 아래 오리진/)
 *   <부서>_요청문.txt · <부서>_sol.txt · <부서>_sol.log · <부서>_carbon.json · <부서>_carbon.log · <부서>_줄.jsonl · <부서>_버림.jsonl(없는 글이 있을 때만)
 *   줄은 수집함과 같은 칸(날짜 · 부서 · 수집 · 제목 · 출처 · 대상 · 칭찬 · 불만 · 지표 · 시험)에 주소확인 · 주소까닭을 더한 꼴이다. 출처가 http(s) 주소가 아닌 줄,
 *   이미 모은 출처, 이번 회차 안에서 주소가 겹친 줄은 뺀다. 저장소에 커밋되는 자리에는 아무것도 쓰지 않는다.
 *   끝줄 JSON의 줄 수와 게시물 단위 비율은 「없음」을 뺀 줄로 센다. 받은 줄이 모두 「없음」이어도 담당이 답한 회차이니 「받음」(줄 0)이고, 줄이 0이라 같은 날 다시 돌 때 건너뛰지 않는다.
 * 끝줄 JSON과 종료 코드는 돌리기.js 계약이다: 0 받음 · 1 실패 또는 꼴 아님(결과 「꼴 아님」) · 3 못 부름(막힘 한도 · 로그인 · 설치) · 2 오류.
 * 시험: node --test tests/오리진원천수집.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { 뿌리, 서울날짜, 공용임시 } = require('./원천공통.js');
const 수집모델 = require('./모델.js');

const 부서정의 = require('../lib/부서정의.cjs');
const 신부서들 = 부서정의.부서들; // 2026-12-07 본질 정본 6키
const 부서들 = 신부서들; // 기본 목록 — Wave 2A부터 6영문 키
const 옛부서들 = 부서정의.옛부서들; // 호환 브리지로 받는 옛 4키
const 받는부서들 = Object.freeze([...new Set([...신부서들, ...옛부서들, ...부서정의.수집전용부서들])]);
/** 옛 키 → 본질의 새 절(Wave 1 호환 브리지). */
const 옛키새절 = Object.freeze({ LAB: ['ACADEMY'], PATH: ['LIFE'], PULSE: ['ARTIST', 'CONTENTS', 'MARKETING'] });
/** 새 키 → 요청.md 절 · 수집함 파일이 아직 옛 키로 있을 때 읽을 옛 키. */
const 새키옛키 = Object.freeze({ ACADEMY: 'LAB', LIFE: 'PATH', ARTIST: 'PULSE', CONTENTS: 'PULSE', MARKETING: 'PULSE' });
const 칸 = Object.freeze(['제목', '출처', '대상', '칭찬', '불만', '지표', '시험']);
const 별칭 = Object.freeze({
  제목: ['제목', 'title', 'name', '이름'],
  출처: ['출처', 'source', 'url', 'link', '링크', '주소'],
  대상: ['대상', 'target', 'audience', '고객'],
  칭찬: ['칭찬', 'praise', 'pros', 'positive'],
  불만: ['불만', 'complaint', 'complaints', 'cons', 'negative'],
  지표: ['지표', 'metric', 'metrics', 'evidence', '숫자'],
  시험: ['시험', 'test', 'experiment'],
});
const 다시내지말최대 = 200;
const 기본시간분 = 55; // 12-02 실측 LAB 36분(머리말 --시간분)의 1.5배
/** 기다리는 값. 시험은 main의 옵션.기다림으로 줄인다. */
const 기다림기본 = Object.freeze({
  끝여유ms: 60_000, // 부서 한도에서 파일 쓰기와 끝줄에 남기는 몫
  최소부름ms: 30_000, // 담당을 부를 때 주는 가장 짧은 한도
  다시부름ms: 3 * 60e3, // 빈 답을 다시 부르려면 남아 있어야 하는 시간
  주소ms: 15_000, // 주소 하나(돌려보낸 곳 따라가기와 본문 앞부분까지)
  주소몫ms: 4 * 60e3, // 주소 열기에 떼어 두는 몫 — 50줄을 넷씩 15초 꽉 채워도 195초다
});
const 주소동시 = 4;
const 글자문턱 = 100; // 태그를 뗀 글자가 이만큼은 있어야 글이 온 쪽이다(레딧 로봇 확인 쪽은 8자)
const 쪽한도 = 512 * 1024; // 이만큼 받도록 판가름이 안 나면 글이 온 것으로 친다(큰 본문은 로봇 확인 쪽이 아니다)
const 제목기다림 = 64 * 1024; // 글자는 넘쳤는데 쪽 제목도 머리 끝도 안 보일 때 더 받아 보는 크기
const 로봇제목 = /^(checking (your|if the site)|just a moment|attention required|are you (a )?(robot|human)|robot (check|or human)|access denied|security (check|verification)|verify(ing)? (that )?you are|human verification|bot verification|verification required|pardon our interruption|one moment, please|ddos-guard)/i;
const 주소상태 = Object.freeze(['열림', '없음', '못 엶']);
const 브라우저UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'; // 디자인참고.js와 같은 값
const 막힘상태 = ['한도', '로그인', '설치'];
const 한도말 = /usage limit|usage_limit|rate limit|quota|resource_exhausted|\b429\b|한도|credit balance/i;
const 로그인말 = /not logged in|login required|please (re-?)?log ?in|unauthori[sz]ed|\b401\b|auth(entication)? (timed out|failed|required)|refresh token|token (has )?expired|로그인/i;
const 문서 = Object.freeze({
  틀: ['docs', '오리진', '수집_지시문.md'],
  본질: ['docs', '오리진', '본질.md'],
  요청: ['docs', '오리진', '수집함', '요청.md'],
  수집함: ['docs', '오리진', '수집함'],
});

/* ── 작은 도구 ─────────────────────────────────────────────── */

const 읽기 = (파일) => { try { return fs.readFileSync(파일, 'utf8'); } catch { return ''; } };
const 줄로 = (글) => String(글 || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
function 글로(v, n = 500) {
  if (v == null) return '';
  if (Array.isArray(v)) v = v.map((x) => (x && typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ');
  else if (typeof v === 'object') v = JSON.stringify(v);
  return String(v).replace(/\s+/g, ' ').trim().slice(0, n);
}
function 줄수(파일) { return 줄로(읽기(파일)).split('\n').filter((l) => l.trim()).length; }
const 기본저장뿌리 = () => path.join(process.env.SYNK_COLLECT_DIR || 공용임시('수집'), '오리진');

/** 카본 모델 값(모델.js의 'gemini-4-carbon-high')을 모델과 수준으로 가른다(줄의 「수집」 칸에 쓴다). */
function 카본모델() {
  const m = String(수집모델.카본.모델).match(/^(.+)-(low|medium|high|xhigh)$/);
  return m ? { 모델: m[1], 수준: m[2] } : { 모델: String(수집모델.카본.모델), 수준: 'high' };
}
/** 줄의 「수집」 칸 — 수집함/ACADEMY.jsonl과 같은 꼴(「gpt-6.3-astra high」 · 「gemini-4-carbon high」). */
function 수집이름(담당) {
  if (담당 === 'SOL') return `${수집모델.SOL.모델} ${수집모델.SOL.추론}`;
  const c = 카본모델();
  return `${c.모델} ${c.수준}`;
}

/* ── 주소 ──────────────────────────────────────────────────── */

/** 값에서 첫 http(s) 주소를 꺼낸다. 마크다운 링크 · 꺾쇠 · 끝 문장부호를 떼고, 짝 없는 닫는 괄호를 뗀다. 없으면 ''. */
function 주소꺼내기(v) {
  if (Array.isArray(v)) { for (const x of v) { const u = 주소꺼내기(x); if (u) return u; } return ''; }
  if (v && typeof v === 'object') return 주소꺼내기(v.url || v.주소 || v.href || '');
  const m = String(v ?? '').match(/https?:\/\/[^\s"'<>\]」』）]+/i);
  if (!m) return '';
  let u = m[0].replace(/[.,;:!?。、]+$/, '');
  while (u.endsWith(')') && (u.match(/\)/g) || []).length > (u.match(/\(/g) || []).length) u = u.slice(0, -1);
  try { new URL(u); } catch { return ''; }
  return u;
}

/** www · m 은 어디서나, old · new 는 레딧에서만 뗀다(old.example.com은 다른 호스트다). */
const 호스트정리 = (h) => String(h || '').toLowerCase().replace(/^(www|m|mobile)\./, '').replace(/^(old|new)\.(reddit\.com)$/, '$2');

/** 같은 글을 가리키는 주소를 한 열쇠로 — 호스트 소문자 · www/m 떼기 · 끝 / 떼기 · 추적 매개변수 떼기 · 레딧 글은 글 번호까지. */
function 주소열쇠(u) {
  let x;
  try { x = new URL(String(u || '').trim()); } catch { return ''; }
  if (!/^https?:$/.test(x.protocol)) return '';
  let 호스트 = 호스트정리(x.hostname);
  let 길 = x.pathname.replace(/\/+$/, '');
  const 묻기 = [...x.searchParams].filter(([k]) => !/^(utm_.*|fbclid|gclid|igsh|igshid|si|ref|ref_src|feature|source)$/i.test(k));
  if (호스트 === 'youtu.be' && 길) { 묻기.push(['v', 길.slice(1)]); 호스트 = 'youtube.com'; 길 = '/watch'; }
  const 레딧 = 호스트.endsWith('reddit.com') && 길.match(/^(\/r\/[^/]+\/comments\/[^/]+)/i);
  if (레딧) 길 = 레딧[1].toLowerCase();
  묻기.sort(([a], [b]) => a.localeCompare(b));
  return 호스트 + 길 + (묻기.length ? `?${new URLSearchParams(묻기).toString()}` : '');
}

/** 출처가 글 · 게시물 하나를 가리키는가(장터 첫 쪽 · 회사 리뷰 모음 · 채널 · 태그 · 첫 쪽이 아닌가). 총괄이 보는 「게시물 단위 비율」의 잣대. */
function 게시물단위(u) {
  let x;
  try { x = new URL(u); } catch { return false; }
  const 호스트 = 호스트정리(x.hostname);
  const 조각 = x.pathname.split('/').filter(Boolean);
  const 끝 = (s) => 호스트 === s || 호스트.endsWith(`.${s}`);
  if (!조각.length) return false;
  if (끝('play.google.com') || 끝('apps.apple.com') || (끝('microsoft.com') && 조각.includes('store'))) return false;
  if (끝('trustpilot.com')) return 조각[0] === 'reviews';
  if (끝('reddit.com')) return 조각.includes('comments');
  if (호스트 === 'youtu.be') return true;
  if (끝('youtube.com')) return (조각[0] === 'watch' && x.searchParams.has('v')) || (['shorts', 'live'].includes(조각[0]) && !!조각[1]);
  if (끝('tiktok.com')) return 조각.includes('video') || 조각.includes('photo');
  if (끝('instagram.com')) return ['p', 'reel', 'reels', 'tv'].includes(조각[0]);
  if (호스트 === 'x.com' || 끝('twitter.com')) return 조각.includes('status');
  if (끝('facebook.com')) return /\/(posts|videos|permalink|story|reel)/.test(x.pathname);
  if (끝('linkedin.com')) return /\/(posts|pulse|feed\/update)\//.test(`${x.pathname}/`);
  if (끝('g2.com') || 끝('capterra.com') || 끝('clutch.co') || 끝('sitejabber.com')) return false;
  if (/^(tag|tags|hashtag|search|explore|category|categories|topic|topics)$/i.test(조각[0])) return false;
  return true;
}

/* ── 주소 열기 ─────────────────────────────────────────────── */

/** 글 주소를 열었는데 길이 빈 주소(사이트 첫 쪽)로 돌려보내졌는가. 처음부터 첫 쪽인 주소는 해당하지 않는다. */
function 첫쪽으로갔나(낸주소, 간주소) {
  try {
    const [a, b] = [new URL(낸주소), new URL(간주소)];
    const 빈길 = (x) => !x.pathname.replace(/\/+/g, '');
    return 빈길(b) && (!빈길(a) || Boolean(a.search && !b.search));
  } catch { return false; }
}

/** 여기까지 받은 HTML이 글인가 로봇 확인 쪽인가. 아직 모르면 null(더 받는다). */
function 쪽판정(html, 끝났나) {
  const 제목 = html.match(/<title\b[^>]*>([\s\S]*?)<\/title/i)?.[1].replace(/\s+/g, ' ').trim();
  if (제목 && 로봇제목.test(제목)) return { 확인: '못 엶', 까닭: '로봇 확인 쪽' };
  const 글자 = html.replace(/<!--[\s\S]*?(-->|$)/g, ' ').replace(/<(script|style)\b[\s\S]*?(<\/\1\s*>|$)/gi, ' ').replace(/<[^>]*(>|$)/g, ' ').replace(/\s+/g, ' ').trim().length;
  if (글자 >= 글자문턱 && (끝났나 || 제목 !== undefined || html.length >= 제목기다림 || /<\/head\b|<body\b/i.test(html))) return { 확인: '열림' };
  return 끝났나 ? { 확인: '못 엶', 까닭: '글이 비어 있음' } : null;
}

/** 본문을 조각씩 받으며 본다. 판가름이 나면 거기서 멈춘다. HTML이 아니면(PDF 등) 첫 조각만 받는다. */
async function 본문판정(r, 읽개) {
  if (!/html|^\s*$/i.test(r.headers.get('content-type') || '')) { await 읽개?.read(); return { 확인: '열림' }; }
  const 풀개 = new TextDecoder();
  let html = '';
  for (let 받은 = 0; 받은 < 쪽한도;) {
    const 조각 = 읽개 ? await 읽개.read() : { done: true };
    html += 조각.done ? 풀개.decode() : 풀개.decode(조각.value, { stream: true });
    const 판정난 = 쪽판정(html, 조각.done);
    if (판정난) return 판정난;
    받은 += 조각.value.byteLength;
  }
  return { 확인: '열림' };
}

/** 주소 하나를 연다 — HEAD를 막는 사이트가 많아 GET이고, 본문은 글이 왔는지 알 만큼만 받고 버린다. → { 확인: 열림 | 없음 | 못 엶, 까닭? } */
async function 주소열기(u, { 시간ms = 기다림기본.주소ms } = {}) {
  try {
    const r = await fetch(u, {
      redirect: 'follow', signal: AbortSignal.timeout(Math.max(1, Math.ceil(시간ms))),
      headers: { 'user-agent': 브라우저UA, accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'accept-language': 'en-US,en;q=0.9,ko;q=0.8' },
    });
    const 읽개 = r.body?.getReader();
    try {
      if (r.status === 404 || r.status === 410) return { 확인: '없음', 까닭: `HTTP ${r.status}` };
      if (!r.ok) return { 확인: '못 엶', 까닭: `HTTP ${r.status}` };
      if (첫쪽으로갔나(u, r.url)) return { 확인: '못 엶', 까닭: '사이트 첫 쪽으로 돌려보냄' };
      return await 본문판정(r, 읽개);
    } finally { 읽개?.cancel().catch(() => { /* 이미 끊긴 본문 */ }); }
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return { 확인: '못 엶', 까닭: '시간 넘김' };
    return { 확인: '못 엶', 까닭: 글로(e?.cause?.code || e?.cause?.message || e?.message || e, 80) };
  }
}

/** 줄들의 출처를 한 번에 넷씩 연다. 마감에 닿으면 남은 줄은 「못 엶」이고, 여는 일이 죽거나 끝나지 않아도 던지지 않는다. → 줄과 같은 차례의 { 확인, 까닭? } */
async function 주소들열기(줄들, { 마감, 열기 = 주소열기, 주소ms = 기다림기본.주소ms }) {
  const 결과 = 줄들.map(() => ({ 확인: '못 엶', 까닭: '부서 시간 한도에 닿아 열지 못함' }));
  let 다음 = 0;
  const 일꾼 = async () => {
    while (다음 < 줄들.length) {
      const i = 다음; 다음 += 1;
      const 시간ms = Math.min(주소ms, 마감 - Date.now());
      if (시간ms <= 0) return;
      let 타이머;
      try {
        const r = await Promise.race([
          열기(줄들[i].출처, { 시간ms }),
          new Promise((_, 못) => { 타이머 = setTimeout(() => 못(new Error('시간 넘김')), 시간ms); }),
        ]);
        if (!주소상태.includes(r?.확인)) throw new Error('연 결과가 없음');
        결과[i] = r;
      } catch (e) { 결과[i] = { 확인: '못 엶', 까닭: 글로(e?.message || e, 80) }; } finally { clearTimeout(타이머); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(주소동시, 줄들.length) }, 일꾼));
  return 결과;
}

/** 주소확인 칸의 셈 → { 열림, 없음, 못엶 } */
const 주소셈 = (줄들) => {
  const 수 = (상태) => 줄들.filter((x) => x.주소확인 === 상태).length;
  return { 열림: 수('열림'), 없음: 수('없음'), 못엶: 수('못 엶') };
};

/* ── 요청문 ────────────────────────────────────────────────── */

/** 수집 지시문 문서에서 첫 코드 울타리 안의 틀을 꺼낸다. */
function 틀읽기(문서글) {
  const m = 줄로(문서글).match(/```[^\n]*\n([\s\S]*?)\n```/);
  if (!m) throw new Error('수집 지시문에 틀(코드 울타리)이 없다');
  return m[1];
}

const 절머리 = (부서) => new RegExp(`^##\\s+${부서}(?![A-Za-z])`);

/** 본질 문서에서 「## <부서>」 절의 본문. 없으면 null. */
function 절찾기(본질글, 부서) {
  const 줄들 = 줄로(본질글).split('\n');
  const i = 줄들.findIndex((l) => 절머리(부서).test(l));
  if (i < 0) return null;
  let j = i + 1;
  while (j < 줄들.length && !/^##\s/.test(줄들[j])) j += 1;
  return 줄들.slice(i + 1, j).join('\n').trim();
}

/** 여러 새 절을 옛 키 하나의 절로 합친다 — 굵은 본질 문장 · 배경 점 · 「모을 인정 지표」(쉼표로 병합)를 절풀기()가 읽는 꼴로. */
function 절합치기(절들) {
  const 풀린 = 절들.map((절) => 절풀기(절));
  return [
    `**${풀린.map((x) => x.한줄.replace(/[.。]\s*$/, '')).filter(Boolean).join('. ')}.**`,
    '',
    ...풀린.filter((x) => x.배경).map((x) => `- ${x.배경}`),
    `- 모을 인정 지표: ${풀린.flatMap((x) => x.갈래).join(', ')}.`,
  ].join('\n');
}

/** 본질 문서에서 「## <부서>」 절의 본문. 정확히 맞는 절이 먼저이고, 없을 때만 옛 키를 새 절로 읽는다(Wave 1 호환 브리지). */
function 부서절(본질글, 부서) {
  const 그절 = 절찾기(본질글, 부서);
  if (그절 != null) return 그절;
  const 새절 = 옛키새절[부서];
  if (새절) {
    const 찾은 = 새절.map((k) => 절찾기(본질글, k));
    if (찾은.every((x) => x != null)) return 찾은.length === 1 ? 찾은[0] : 절합치기(찾은);
  }
  throw new Error(`본질에 「## ${부서}」 절이 없다`);
}

/** 괄호와 낫표 밖에 있는 구분자만 가른다. */
function 바깥나누기(글, 구분자) {
  const 결과 = [];
  let 깊이 = 0, 조각 = '';
  for (const ch of 글) {
    if ('(「『[（'.includes(ch)) 깊이 += 1;
    else if (')」』]）'.includes(ch)) 깊이 = Math.max(0, 깊이 - 1);
    if (ch === 구분자 && 깊이 === 0) { 결과.push(조각.trim()); 조각 = ''; continue; }
    조각 += ch;
  }
  결과.push(조각.trim());
  return 결과;
}

/** 세미콜론이 있으면 머리말과 그 안의 나열을 한 갈래로 돌린다. 나머지는 종전처럼 쉼표로 가른다. */
function 갈래나누기(지표) {
  const 글 = String(지표 || '').replace(/[.。]\s*$/, '');
  const 묶음 = 바깥나누기(글, ';');
  return (묶음.length > 1 ? 묶음 : 바깥나누기(글, ',')).filter(Boolean);
}

/** 부서 절 → { 한줄(굵은 본질 문장), 배경(지표 밖의 점들), 지표, 갈래 } */
function 절풀기(절) {
  const 한줄 = (절.match(/\*\*([\s\S]+?)\*\*/) || [])[1]?.replace(/\s+/g, ' ').trim() || '';
  const 점들 = 절.split('\n').filter((l) => /^-\s+/.test(l)).map((l) => l.replace(/^-\s+/, '').trim());
  const 지표점 = 점들.find((l) => /^모을 인정 지표\s*[:：]/.test(l));
  if (!지표점) throw new Error('본질의 그 부서 절에 「모을 인정 지표」 줄이 없다');
  const 지표 = 지표점.replace(/^모을 인정 지표\s*[:：]\s*/, '').trim();
  return { 한줄, 배경: 점들.filter((l) => l !== 지표점).join(' '), 지표, 갈래: 갈래나누기(지표) };
}

/** 요청.md 「## <부서>」 절에서 위에서부터 안 한 줄(- [ ]) 둘까지. 파일 · 절 · 줄이 없으면 [].
 *  새 키(ACADEMY 등)의 절이 아직 없으면 옛 키(LAB 등) 절을 읽는다. 옛 키 LAB의 절이 없으면 ACADEMY 절을 읽는다(Wave 2 이관 뒤). */
function 요청초점(요청글, 부서) {
  const 줄들 = 줄로(요청글).split('\n');
  let i = 줄들.findIndex((l) => 절머리(부서).test(l));
  if (i < 0) {
    const 대신 = 새키옛키[부서] ? [새키옛키[부서]] : (옛키새절[부서] || []);
    for (const k of 대신) { i = 줄들.findIndex((l) => 절머리(k).test(l)); if (i >= 0) break; }
  }
  if (i < 0) return [];
  const 결과 = [];
  for (let j = i + 1; j < 줄들.length && !/^##\s/.test(줄들[j]) && 결과.length < 2; j += 1) {
    const m = 줄들[j].match(/^\s*[-*]\s+\[ \]\s+(.+?)\s*$/);
    // 줄 끝의 <!-- 카드:… --> 표식은 수집 AI에게 보이지 않는다.
    const 글 = m ? m[1].replace(/(?:\s*<!--(?:(?!-->).)*-->)+\s*$/, '').trim() : '';
    if (글) 결과.push(글);
  }
  return 결과;
}

/** 오늘의 초점 — 요청이 있으면 그 줄들, 없으면 지표 갈래를 날짜로 돌려 하나. */
function 오늘초점({ 요청글, 부서, 갈래, 날짜 }) {
  const 요청 = 요청초점(요청글, 부서);
  if (요청.length) return { 초점: 요청, 어디서: '요청' };
  const n = Math.floor(Date.parse(`${날짜}T00:00:00Z`) / 864e5);
  return { 초점: [갈래[((n % 갈래.length) + 갈래.length) % 갈래.length]], 어디서: '지표 돌림' };
}

/** 「다시 내지 말 출처」 목록의 머리 글 — 카본글()도 이 글로 목록을 찾아 덜어 낸다. */
const 다시내지말머리 = '아래는 이미 모은 글이니 같은 글은 다시 내지 않는다. 출처에는 검색해서 연 쪽의 주소를 글자 그대로 옮기고, 아래와 비슷한 주소를 짓거나 고치지 않는다. 주소를 확인하지 못한 글은 내지 않는다.';

/** 틀의 꺾쇠 자리를 그 부서로 채우고, 출력 형식 앞에 초점과 다시 내지 말 출처를 넣는다. */
function 요청문짓기({ 틀, 풀린, 초점, 다시내지말 = [] }) {
  const 줄들 = 줄로(틀).split('\n').map((l) => {
    if (/^주제\s*:/.test(l)) return `주제: ${풀린.한줄}`;
    if (/^배경\s*:/.test(l)) return `배경: ${풀린.배경} 우리가 일주일 안에 만들 수 있는 것은 숏폼 · 웹 화면 · 퀴즈 같은 작은 시험이다.`;
    if (/^1\.\s*</.test(l)) return `1. 이 부서의 「모을 인정 지표」 갈래마다 실제 사례와 칭찬 · 불만(서비스 · 작품 · 계정 이름을 열 개쯤 구체적으로): ${풀린.갈래.join(' / ')}`;
    const m = l.match(/^(\d+\.\s*)<(.+)>\s*$/);
    return m ? `${m[1]}${m[2]}` : l;
  });
  const 덧 = ['오늘의 초점(줄의 절반 이상을 여기서 모은다):', ...초점.map((x) => `- ${x}`), ''];
  if (다시내지말.length) 덧.push(다시내지말머리, ...다시내지말.map((u) => `- ${u}`), '');
  const k = 줄들.findIndex((l) => /^출력 형식/.test(l));
  const 합 = k < 0 ? [...줄들, '', ...덧] : [...줄들.slice(0, k), ...덧, ...줄들.slice(k)];
  return `${합.join('\n').trim()}\n`;
}

/** 이미 모은 출처 — 수집함/<부서>.jsonl과 오늘 전 날짜의 <부서>_줄.jsonl. → { 열쇠들(전부), 최근(주소 200개, 새것부터) } */
function 모은출처({ 문서뿌리, 저장뿌리, 부서, 날짜 }) {
  const 항목 = [];
  const 읽어넣기 = (파일, 기본날짜) => {
    for (const l of 줄로(읽기(파일)).split('\n')) {
      if (!l.trim()) continue;
      let o;
      try { o = JSON.parse(l); } catch { continue; }
      if (부서정의.수집전용부서인가(o?.부서) && o.부서.trim().toUpperCase() !== 부서) continue;
      const u = 주소꺼내기(o?.출처);
      if (u) 항목.push({ u, 날짜: /^\d{4}-\d{2}-\d{2}$/.test(o.날짜 || '') ? o.날짜 : 기본날짜, 순: 항목.length });
    }
  };
  const 수집함폴더 = path.join(문서뿌리, ...문서.수집함);
  let 있는파일 = new Set();
  try { 있는파일 = new Set(fs.readdirSync(수집함폴더)); } catch { /* 수집함 폴더 없음 */ }
  // Wave 2 이관 전에는 옛 키 수집함이, 이관 뒤 옛 키로 부르면 옮겨 간 새 키 수집함이 「이미 모은」 근거다.
  // 실제로 있는 파일만 열어 삭제된 옛 키 파일(LAB·PATH·PULSE.jsonl)을 헛열지 않게 한다.
  for (const k of new Set([부서, 새키옛키[부서], ...(옛키새절[부서] || [])].filter(Boolean))) {
    const 이름 = `${k}.jsonl`;
    if (있는파일.has(이름)) 읽어넣기(path.join(수집함폴더, 이름), '0000-00-00');
  }
  let 날들 = [];
  try { 날들 = fs.readdirSync(저장뿌리).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d < 날짜).sort(); } catch { /* 첫 회차 */ }
  for (const d of 날들) 읽어넣기(path.join(저장뿌리, d, `${부서}_줄.jsonl`), d);
  항목.sort((a, b) => b.날짜.localeCompare(a.날짜) || b.순 - a.순);
  const 열쇠들 = new Set();
  const 최근 = [];
  for (const x of 항목) {
    const k = 주소열쇠(x.u);
    if (!k || 열쇠들.has(k)) continue;
    열쇠들.add(k);
    if (최근.length < 다시내지말최대) 최근.push(x.u);
  }
  return { 열쇠들, 최근 };
}

/* ── 답에서 줄 건지기 ──────────────────────────────────────── */

/** 카본(제미나이구독호출.js)의 답은 JSON 한 덩어리의 text 칸 안에 있다. 그 꼴이면 text를, 아니면 받은 글 그대로. */
function 본문꺼내기(답) {
  const 원 = String(답 ?? '');
  const t = 원.trim();
  if (!t.startsWith('{')) return 원;
  try {
    const j = JSON.parse(t);
    if (j && typeof j === 'object' && !Array.isArray(j) && !('출처' in j)) {
      if (typeof j.text === 'string') return j.text;
      if (typeof j.response === 'string') return j.response;
    }
  } catch { /* 줄 단위로 읽는다 */ }
  return 원;
}

function 풀기(s) {
  for (const 후보 of [s, `[${s}]`]) {
    try {
      const j = JSON.parse(후보);
      const 객 = (Array.isArray(j) ? j : [j]).filter((x) => x && typeof x === 'object' && !Array.isArray(x));
      if (객.length) return 객;
    } catch { /* 다음 후보 */ }
  }
  return null;
}

/** 따옴표 밖 중괄호가 닫혔는가. */
function 균형(s) {
  let 깊이 = 0, 열림 = false, 안 = false, 탈출 = false;
  for (const ch of s) {
    if (안) { if (탈출) 탈출 = false; else if (ch === '\\') 탈출 = true; else if (ch === '"') 안 = false; continue; }
    if (ch === '"') 안 = true;
    else if (ch === '{') { 깊이 += 1; 열림 = true; } else if (ch === '}') 깊이 -= 1;
  }
  return 열림 && 깊이 <= 0;
}

/** 글 · 코드 울타리 · 배열 · 여러 줄 객체가 섞인 답에서 JSON 객체를 줄 단위로 최대한 건진다. 깨진 줄은 그 줄만 버린다. */
function 객체들(글) {
  const t = 줄로(글);
  const 통글 = t.trim().replace(/^```[^\n]*\n?/, '').replace(/\n?```\s*$/, '').trim();
  if (통글.startsWith('[') || 통글.startsWith('{')) {
    try {
      const j = JSON.parse(통글);
      if (Array.isArray(j)) return j.filter((x) => x && typeof x === 'object' && !Array.isArray(x));
      const 배열칸 = j && typeof j === 'object' ? Object.values(j).find((v) => Array.isArray(v) && v.some((x) => x && typeof x === 'object')) : null;
      if (배열칸 && !('출처' in j)) return 배열칸.filter((x) => x && typeof x === 'object' && !Array.isArray(x));
    } catch { /* 줄 단위로 */ }
  }
  const 줄들 = t.split('\n');
  const 결과 = [];
  for (let i = 0; i < 줄들.length; i += 1) {
    const l = 줄들[i];
    const s = l.indexOf('{');
    if (s < 0) continue;
    const e = l.lastIndexOf('}');
    if (e > s) {
      const o = 풀기(l.slice(s, e + 1));
      if (o) { 결과.push(...o); continue; }
      if (균형(l.slice(s))) continue; // 한 줄 안에서 닫혔는데 깨진 줄 — 그 줄만 버린다
    }
    let 묶음 = l.slice(s);
    for (let j = i + 1; j < Math.min(줄들.length, i + 80); j += 1) {
      묶음 += `\n${줄들[j]}`;
      if (균형(묶음)) {
        const o = 풀기(묶음.slice(0, 묶음.lastIndexOf('}') + 1));
        if (o) { 결과.push(...o); i = j; }
        break;
      }
    }
  }
  return 결과;
}

function 값찾기(o, 이름들) {
  for (const k of Object.keys(o)) if (이름들.includes(k) || 이름들.includes(k.toLowerCase())) return o[k];
  return undefined;
}

/** 객체 하나를 수집함과 같은 칸으로. */
function 줄맞추기(o, { 날짜, 부서, 수집 }) {
  const 줄 = { 날짜, 부서, 수집 };
  for (const k of 칸) 줄[k] = k === '출처' ? 주소꺼내기(값찾기(o, 별칭[k])) : 글로(값찾기(o, 별칭[k]));
  return 줄;
}

/** 출처가 주소가 아닌 줄 · 이미 모은 출처 · 이번 회차 안에서 겹친 주소를 뺀다. 앞에 온 줄(SOL)을 남긴다. */
function 거르기(후보들, 모은열쇠 = new Set()) {
  const 본 = new Set();
  const 남은 = [];
  const 뺌 = { 출처없음: 0, 이미모음: 0, 겹침: 0 };
  for (const 줄 of 후보들) {
    const k = 줄.출처 ? 주소열쇠(줄.출처) : '';
    if (!k) { 뺌.출처없음 += 1; continue; }
    if (모은열쇠.has(k)) { 뺌.이미모음 += 1; continue; }
    if (본.has(k)) { 뺌.겹침 += 1; continue; }
    본.add(k);
    남은.push(줄);
  }
  return { 남은, 뺌 };
}

/* ── 담당 부르기 ───────────────────────────────────────────── */

/** 자식 프로세스 하나 — 시간을 넘기면 묶음째 끈다. → { code, out, err, 초, 넘김 } */
function 돌리기(파일, 인자들, { 입력 = '', cwd, env, 시간ms }) {
  const 시작 = Date.now();
  return new Promise((resolve) => {
    let c;
    try { c = spawn(파일, 인자들, { cwd, env, windowsHide: true }); } catch (e) { resolve({ code: 127, out: '', err: e.message, 초: 0, 넘김: false }); return; }
    let out = '', err = '', 끝남 = false, 넘김 = false;
    c.stdout.on('data', (d) => { out = (out + d).slice(-400_000); });
    c.stderr.on('data', (d) => { err = (err + d).slice(-64_000); });
    const 타이머 = setTimeout(() => {
      넘김 = true;
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      else c.kill('SIGKILL');
    }, Math.max(1_000, 시간ms));
    const 끝 = (code) => { if (끝남) return; 끝남 = true; clearTimeout(타이머); resolve({ code, out, err, 초: Math.round((Date.now() - 시작) / 1000), 넘김 }); };
    c.on('error', (e) => { err += `\n${e.message}`; 끝(127); });
    c.on('close', (code) => 끝(code ?? 1));
    c.stdin.on('error', () => { /* 읽기 전에 끝난 자식 — 끝 코드로 알린다 */ });
    c.stdin.end(입력, 'utf8');
  });
}

function 깨끗한환경() {
  const env = { ...process.env };
  for (const k of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_APPLICATION_CREDENTIALS', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  return env;
}

/** SOL 부르는 인자 — 오픈소스조사 · 공모 찾기와 같은 통로(Codex 구독, 읽기 전용, 웹 검색 live). */
function SOL인자(방, 답파일) {
  return [path.join(뿌리, 'tools', 'codex계정.js'), 'exec', '--skip-git-repo-check', '-C', 방, '-s', 'read-only',
    '-m', 수집모델.SOL.모델, '-c', `model_reasoning_effort="${수집모델.SOL.추론}"`, '-c', 'web_search="live"', '-o', 답파일, '-'];
}
/** 카본 앞머리 — 공모찾기.js의 제미나이머리와 같은 막음(파일 도구를 부르면 「soft-denying」으로 빈 답, 현장 노트 AI_CLI 11-30)에 기억으로 답하지 말라는 한 줄을 더했다. */
const 카본머리 = '이 실행에서는 웹 검색과 웹 페이지 읽기 도구만 쓸 수 있다. ReadFile 같은 파일 도구와 명령 실행은 막혀 있어서, 부르면 답이 비어 끝난다. 웹 주소도 파일 도구로 열지 않는다. '
  + '기억으로 답하지 말고, 이번에 웹에서 검색해 실제로 연 글로만 줄을 쓴다. 출처에는 그 글 하나가 실린 쪽의 주소를 쓴다.\n\n';
const 명령줄한도 = 28_000; // agy는 요청문을 명령줄 인자로 받는다. Windows 명령줄은 32,767자까지다(오픈소스조사.js와 같은 값)

/** 카본에 줄 글 — 앞머리 + 요청문. 명령줄 한도를 넘으면 「다시 내지 말 출처」 목록을 뒤(오래된 것)부터 덜어 낸다. */
function 카본글(요청문, 한도 = 명령줄한도) {
  const 줄들 = `${카본머리}${요청문}`.split('\n');
  const 머리 = 줄들.indexOf(다시내지말머리);
  if (머리 >= 0) {
    let 끝 = 머리 + 1;
    while (끝 < 줄들.length && /^- https?:\/\//.test(줄들[끝])) 끝 += 1;
    while (줄들.join('\n').length > 한도 && 끝 > 머리 + 1) { 줄들.splice(끝 - 1, 1); 끝 -= 1; }
  }
  return 줄들.join('\n');
}

/** agy 실행 파일 — 공모찾기.js와 같은 자리 찾기. SYNK_AGY_BIN이 .js면 node로 띄운다(시험의 가짜 agy). → [파일, 앞인자] */
function agy실행() {
  const bin = process.env.SYNK_AGY_BIN || [path.join(os.homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.exe')].find((p) => fs.existsSync(p)) || 'agy';
  return /\.(c?js|mjs)$/i.test(bin) ? [process.execPath, [bin]] : [bin, []];
}

/** 카본 부르는 인자 — 공모찾기.js의 Gemini 길(agy -p, 샌드박스, JSON 출력). 제한초는 agy의 print 한도, 기록파일은 이 부름만의 agy 기록이다. */
function 카본인자(글, 제한초, 기록파일) {
  return ['-p', 글, '--model', 수집모델.카본.모델, '--sandbox', '--disable-slash-commands', '--output-format', 'json',
    '--print-timeout', `${Math.max(60, Math.round(제한초))}s`, ...(기록파일 ? ['--log-file', 기록파일] : [])];
}

/** 빈 답 · 실패한 부름의 까닭을 가른다. */
function 판정(r, 답, 담당) {
  if (String(답 || '').trim()) return { 상태: '받음' };
  if (r.넘김) return { 상태: '시간 넘김', 까닭: '시간 넘김' };
  const 말 = `${r.err || ''}\n${String(r.out || '').slice(-2000)}`;
  const 까닭 = 글로(말.split('\n').map((l) => l.trim()).filter(Boolean).pop() || `종료 ${r.code}`, 200);
  if (r.code === 127 || /ENOENT|is not recognized/.test(말)) return { 상태: '설치', 까닭 };
  if (담당 === 'SOL' && r.code === 3) {
    // codex계정.js 종료 3 — 계정 줄마다 메일(가린 것)이 붙어 있어 까닭에는 가장 빠른 풀림 시각만 옮긴다
    const 풀림 = [...말.matchAll(/(\d{2}-\d{2} \d{2}:\d{2})에 풀림/g)].map((m) => m[1]).sort()[0];
    if (풀림 || !/로그인 필요/.test(말)) return { 상태: '한도', 까닭: `Codex 굽기 계정이 모두 한도${풀림 ? `(가장 빠른 풀림 ${풀림})` : ''}` };
    return { 상태: '로그인', 까닭: 'Codex 굽기 계정이 모두 로그인 필요' };
  }
  if (로그인말.test(말)) return { 상태: '로그인', 까닭 };
  if (한도말.test(말)) return { 상태: '한도', 까닭 };
  if (/빈 답/.test(말)) return { 상태: '빈 답', 까닭 };
  if (/시간 제한|timed? ?out/i.test(말)) return { 상태: '시간 넘김', 까닭 };
  return { 상태: '실패', 까닭 };
}

const 로그글 = (r) => `종료 ${r.code}${r.넘김 ? ' · 시간 넘김' : ''} · ${r.초}초\n--- stderr ---\n${String(r.err || '').slice(-32_000)}\n--- stdout ---\n${String(r.out || '').slice(-64_000)}\n`;
function 방지우기(방) { try { fs.rmSync(방, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 }); } catch { /* 임시 폴더는 남겨도 된다 */ } }

/** 기본 SOL — Codex에는 정션을 거치지 않은 실제 경로를 준다(현장 노트 AI_CLI 「먼저 볼 것」). */
async function SOL기본(요청문, { 시간ms }) {
  const 방 = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-origin-sol-')));
  const 답파일 = path.join(방, '답.txt');
  try {
    const r = await 돌리기(process.execPath, SOL인자(방, 답파일), { 입력: 요청문, cwd: 방, env: 깨끗한환경(), 시간ms });
    const 답 = 읽기(답파일);
    return { ...판정(r, 답, 'SOL'), 답, 로그: 로그글(r), 초: r.초 };
  } finally { 방지우기(방); }
}

/** agy JSON 출력(끝 줄)을 읽는다. 없거나 깨졌으면 null. */
function agy끝줄(out) {
  try {
    const j = JSON.parse(String(out || '').trim().split(/\r?\n/).filter(Boolean).pop() || '');
    return j && typeof j === 'object' && !Array.isArray(j) ? j : null;
  } catch { return null; }
}

/** 카본 부름의 결과를 가른다(시험이 가짜 agy 출력으로 본다). → { 상태, 까닭?, 답, 부분? }
 *  SUCCESS + 답 = 받음. SUCCESS + 빈 답 = 빈 답(허용 밖 도구를 골랐으면 그 이름). SUCCESS가 아니어도 답에 줄이 있으면 받음(부분 답 — agy print 한도에 끊긴 때).
 *  나머지는 판정()이 시간 넘김 · 설치 · 로그인 · 한도 · 실패로 가른다. agy JSON의 숫자가 한도 꼴(429)로 잘못 읽히지 않게 오류 칸만 넘긴다. */
function 카본판정(r, 거절기록 = []) {
  const j = agy끝줄(r.out);
  const 답글 = j && typeof j.response === 'string' ? j.response : '';
  const 성공 = Boolean(j) && /SUCCESS/i.test(String(j.status || ''));
  const 거절 = [...new Set([...(Array.isArray(j?.denied_actions) ? j.denied_actions.map((x) => 글로(x?.action ?? x, 40)) : []), ...거절기록].filter(Boolean))];
  const 원줄 = j ? JSON.stringify(j) : '';
  if (답글.trim() && (성공 || 객체들(답글).length)) return { 상태: '받음', 답: 원줄, ...(성공 ? {} : { 부분: true }) };
  if (성공 && !r.넘김) return { 상태: '빈 답', 까닭: 거절.length ? `허용되지 않은 도구를 골라 답 없이 끝났다: ${거절.join(', ')}` : 'agy가 SUCCESS로 끝났지만 답이 비었다', 답: 원줄 };
  const 오류말 = j ? 글로([j.status, j.error, j.message, 답글].filter((x) => typeof x === 'string' && x.trim()).join(' — ') || '상태 없음', 300) : '';
  return { ...판정(j ? { ...r, err: `${r.err || ''}\n${오류말}`, out: '' } : r, '', '카본'), 답: 원줄 };
}

/** 기본 카본 — agy -p를 웹 검색 · 웹 읽기 도구만으로 부른다(공모찾기.js의 Gemini 길). agy print 한도는 남은 시간보다 30초 짧게 줘서 agy가 먼저 스스로 끝내게 한다.
 *  실행은 시험이 프로세스 없는 가짜로 갈아 끼운다(가짜 agy를 일곱 번 띄우던 시험이 PC가 바쁘면 크게 느려졌다, 12-02). */
async function 카본기본(요청문, { 시간ms, 실행 = 돌리기 }) {
  const 방 = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-origin-carbon-')));
  const 기록파일 = path.join(방, 'agy-cli.log');
  try {
    const [파일, 앞] = agy실행();
    const r = await 실행(파일, [...앞, ...카본인자(카본글(요청문), Math.floor(시간ms / 1000) - 30, 기록파일)],
      { cwd: 방, env: { ...깨끗한환경(), AGY_CLI_DISABLE_AUTO_UPDATE: 'true' }, 시간ms });
    const 기록 = 읽기(기록파일);
    const 도구 = (기록.match(/agy_tool_safety FINISHED/g) || []).length;
    const 거절기록 = [...기록.matchAll(/soft-denying tool confirmation "([^"]+)"/g)].map((m) => m[1]);
    const 결과 = 카본판정(r, 거절기록);
    const 로그 = `${로그글(r)}--- agy 도구 ${도구}번${거절기록.length ? ` · 거절 ${[...new Set(거절기록)].join(', ')}` : ''}${결과.부분 ? ' · 부분 답' : ''} ---\n`;
    return { ...결과, 로그, 초: r.초, 도구 };
  } finally { 방지우기(방); }
}

/* 12-16 유호님 「이것도 전부 옮겨」 — 카본은 Gemini Ultra 웹 카본(tools/lib/카본웹부르기.js, 종류 「글」)이 먼저 받는다.
 * 요청문 전문은 글 파일로 붙이고, Google 검색으로 찾아 실제로 연 글만 쓰라고 부탁한다. 웹이 던지거나(못 보냄 · 늦음) 답에서 줄을 하나도
 * 건지지 못하면 까닭 한 줄을 남기고 카본기본(agy -p)으로 넘긴다. agy는 예전 담당 마감을 웹이 쓴 시간만큼 늦춰 예전 몫을 그대로 쓰고,
 * 빈 답이면 예전처럼 한 번 더 부른다(웹은 한 회차에 한 번). 웹이 지어낸 주소는 아래 주소 열기가 거른다(404 · 410은 버림, 열리지 않으면
 * 「못 엶」 표시). 웹은 짧은 일도 답이 늦어 답분 20 · 제한 35분(tools/lib/카본웹먼저.js)을 두고, 부서 마감도 웹 최대 시간(73분)만큼 늦춘다. */
const 카본웹지시 = [
  '이 대화는 SYNK 오리진의 원천 수집 의뢰다. 첨부한 글 파일 「수집의뢰」가 의뢰서 전문이다. 처음부터 끝까지 읽고 그 안의 지시를 그대로 따르라.',
  '기억으로 답하지 말고, 이번에 Google 검색으로 찾아 실제로 연 글로만 줄을 쓴다. 출처에는 그 글 하나가 실린 쪽의 주소를 글자 그대로 쓴다. 열어 보지 않았거나 짐작한 주소는 쓰지 않는다.',
  '의뢰서는 코드 울타리 없이 내라고 하지만, 이 대화에서는 JSON Lines 전체를 아래 꼴대로 코드 블록 하나에 담는다(한 줄에 객체 하나는 그대로).',
].join('\n');

/** 오리진 카본을 웹이 먼저 받을까. 통로를 주면(시험) 그대로 쓴다. 상태를 못 읽거나 서버 · 옛 사본이면 agy. */
function 카본웹갈까(통로 = null) {
  if (통로) return 통로 === '웹';
  try { return require('../lib/카본웹먼저.js').웹먼저인가(); } catch { return false; }
}

/** 웹 먼저인 카본 한 회차 → 시도 목록(담당돌리기와 같은 꼴). 웹이 받으면 그 한 시도로 끝낸다. 웹 답은 agy JSON 끝 줄과 같은 꼴
 *  ({ status, response })로 담아 carbon.json · 본문꺼내기가 그대로 읽는다. 웹이 던지면 까닭을 적은 시도 하나를 앞에 두고, 웹이 쓴
 *  시간만큼 늦춘 담당 마감으로 agy 담당돌리기(빈 답이면 한 번 더)를 예전 그대로 돈다. 웹묻기 · agy는 시험이 바꿔 끼운다. */
async function 카본웹먼저돌리기(요청문, { 마감, 기다림 = 기다림기본, 웹묻기 = null, agy = 카본기본, 알리기 = (s) => console.error(s) } = {}) {
  const 시작 = Date.now();
  const 판 = require('../lib/카본웹먼저.js');
  try {
    const 묻기 = 웹묻기 || require('../lib/카본웹부르기.js').카본웹묻기;
    const r = await 묻기({ 지시: 카본웹지시, 글자료: [{ 이름: '수집의뢰', 글: 요청문 }], 받을꼴: '글', 역할: '기본',
      답분: 판.웹답분(요청문), 제한ms: 판.웹바닥.제한ms, 알리기 });
    const 글 = String(r?.text || '');
    if (!객체들(글).length) throw new Error(`카본 웹 답에서 줄을 하나도 건지지 못했다(${글로(글.trim(), 80) || '빈 답'})`);
    const 모델 = r.selectedModel || 'gemini-4-carbon-web';
    const 초 = r.초 ?? Math.round((Date.now() - 시작) / 1000);
    return [{ 상태: '받음', 답: JSON.stringify({ status: 'SUCCESS', response: 글, 통로: '웹', model: 모델 }), 본문: 글, 통로: '웹', 초,
      로그: `--- 카본 웹 ${초}초 · ${모델}${r.방 ? ` · ${r.방}` : ''} ---\n${글.slice(-64_000)}\n` }];
  } catch (e) {
    알리기(판.막힘줄(e));
    const 웹ms = Date.now() - 시작;
    const 웹시도 = { 상태: '실패', 까닭: `카본 웹 막힘 — ${글로(e?.message || e, 150)}`, 통로: '웹', 초: Math.round(웹ms / 1000),
      로그: `--- 카본 웹 막힘(${Math.round(웹ms / 1000)}초): ${글로(e?.message || e, 300)} — agy로 넘긴다 ---\n` };
    return [웹시도, ...await 담당돌리기(agy, 요청문, { 마감: 마감 + 웹ms, 다시횟수: 1, 기다림 })];
  }
}

/** 한 담당을 부른다. 빈 답이면 다시횟수만큼 더 부른다(남은 시간이 다시부름ms(3분)보다 많을 때만). → 시도 목록 */
async function 담당돌리기(부르기, 요청문, { 마감, 다시횟수 = 0, 기다림 = 기다림기본 }) {
  const 시도 = [];
  for (let n = 0; n <= 다시횟수; n += 1) {
    const 남은 = 마감 - Date.now();
    if (n > 0 && 남은 < 기다림.다시부름ms) break;
    const 시작 = Date.now();
    let r;
    try { r = await 부르기(요청문, { 시간ms: Math.max(기다림.최소부름ms, 남은) }); } catch (e) { r = { 상태: '실패', 까닭: 글로(e?.message || e, 200) }; }
    r = r || { 상태: '실패', 까닭: '답 없음' };
    const 본문 = r.상태 === '받음' ? 본문꺼내기(r.답) : '';
    const 상태 = r.상태 === '받음' && !본문.trim() ? '빈 답' : (r.상태 || '실패');
    시도.push({ ...r, 상태, 본문, 초: r.초 ?? Math.round((Date.now() - 시작) / 1000) });
    if (상태 !== '빈 답') break;
  }
  return 시도;
}

/* ── 실행 ──────────────────────────────────────────────────── */

function 인자(argv) {
  const o = { 부서: '', 마른: false, 다시: false, 시간분: 기본시간분 };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--마른') o.마른 = true;
    else if (a === '--다시') o.다시 = true;
    else if (a === '--시간분') o.시간분 = Number(argv[++i]);
    else if (!a.startsWith('--') && !o.부서) o.부서 = a.toUpperCase();
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (!받는부서들.includes(o.부서)) throw new Error(`부서는 ${받는부서들.join(' · ')} 가운데 하나다`);
  if (!(o.시간분 >= 5 && o.시간분 <= 180)) throw new Error('--시간분은 5에서 180 사이다');
  return o;
}

/** 요청문 짓기에 필요한 것을 문서에서 읽는다. */
function 요청준비({ 부서, 날짜, 문서뿌리, 저장뿌리 }) {
  const 틀 = 틀읽기(fs.readFileSync(path.join(문서뿌리, ...문서.틀), 'utf8'));
  const 풀린 = 절풀기(부서절(fs.readFileSync(path.join(문서뿌리, ...문서.본질), 'utf8'), 부서));
  const { 초점, 어디서 } = 오늘초점({ 요청글: 읽기(path.join(문서뿌리, ...문서.요청)), 부서, 갈래: 풀린.갈래, 날짜 });
  const 모은 = 모은출처({ 문서뿌리, 저장뿌리, 부서, 날짜 });
  return { 요청문: 요청문짓기({ 틀, 풀린, 초점, 다시내지말: 모은.최근 }), 초점, 어디서, 모은 };
}

/** --다시: 앞 회차의 그 부서 파일을 <날짜>/이전-<시각>/으로 옮긴다(지우지 않는다). */
function 앞회차옮기기(날폴더, 부서, 지금 = Date.now()) {
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(날폴더).filter((f) => f.startsWith(`${부서}_`) && fs.statSync(path.join(날폴더, f)).isFile()); } catch { return null; }
  if (!이름들.length) return null;
  const 이전 = path.join(날폴더, `이전-${new Date(지금 + 9 * 3600e3).toISOString().slice(11, 19).replace(/:/g, '')}`);
  fs.mkdirSync(이전, { recursive: true });
  for (const f of 이름들) fs.renameSync(path.join(날폴더, f), path.join(이전, f));
  return 이전;
}

const 시도로그 = (담당, 시도) => 시도.map((s, i) => `=== ${담당} 부름 ${i + 1}: ${s.상태}${s.까닭 ? ` — ${s.까닭}` : ''} · ${s.초 ?? '?'}초\n${s.로그 || ''}`).join('\n') || `=== ${담당}: 부르지 않음\n`;

/** 정션 · 심볼릭 링크 · 대소문자(윈도)를 푼 실제 경로. 아직 없는 경로는 있는 가장 깊은 상위 폴더까지 풀고 나머지를 붙인다(RSI.정규경로와 같은 방식). */
function 실제경로(p) {
  let 앞 = path.resolve(p);
  const 뒤 = [];
  for (;;) {
    try { 앞 = (fs.realpathSync.native || fs.realpathSync)(앞); break; } catch { /* 아직 없다 */ }
    const 위 = path.dirname(앞);
    if (위 === 앞) break;
    뒤.unshift(path.basename(앞));
    앞 = 위;
  }
  const 길 = path.join(앞, ...뒤);
  return process.platform === 'win32' ? 길.toLowerCase() : 길;
}
/** 실제 경로가 같거나 한쪽이 다른 쪽 안인가. */
function 자리겹침(a, b) {
  const [x, y] = [실제경로(a), 실제경로(b)];
  const 안 = (뿌, 것) => 것 === 뿌 || 것.startsWith(뿌.endsWith(path.sep) ? 뿌 : 뿌 + path.sep);
  return 안(x, y) || 안(y, x);
}

/**
 * 시험 문서 뿌리(옵션.문서뿌리 · SYNK_ORIGIN_DOC_ROOT)가 저장소 뿌리와 다른데 저장 자리가 운영 기본 자리면 멈춘다(검수 GB3 · GA1).
 * 시험 문서로 만든 줄이 운영 SHIFT_줄.jsonl · <부서>_줄.jsonl을 덮지 않게, 외부 문서 뿌리에는 임시 저장 자리를 함께 줘야 한다.
 * 정션 · 심볼릭 링크를 실제 경로로 풀어 견주고, 운영 자리와 같거나 한쪽이 다른 쪽 안(겹침)이면 거절한다.
 * 운영자리들: 실제 운영 기본 저장 자리 + 시험이 주입한 모의 운영 자리(옵션.운영저장뿌리).
 */
function 문서뿌리격리확인(문서뿌리, 저장뿌리, 저장자리줌, 운영자리들 = [path.join(공용임시('수집'), '오리진')]) {
  if ([뿌리, path.dirname(path.dirname(공용임시('x')))].some((r) => 실제경로(r) === 실제경로(문서뿌리))) return;
  const 겹친 = 운영자리들.find((d) => 자리겹침(저장뿌리, d));
  if (!저장자리줌 || 겹친) {
    throw new Error(`문서 뿌리(${문서뿌리})를 저장소 밖으로 줬는데 저장 자리(${저장뿌리})가 운영 기본 자리라 멈췄다 — SYNK_COLLECT_DIR로 운영 자리와 겹치지 않는 임시 저장 자리를 함께 준다`);
  }
}

async function main(argv, 옵션 = {}) {
  const 시작 = Date.now();
  const 찍기 = 옵션.찍기 || ((s) => console.log(s));
  const o = 인자(argv);
  const 지금 = 옵션.지금 ?? Date.now();
  const 날짜 = 서울날짜(지금);
  const 문서뿌리 = 옵션.문서뿌리 || process.env.SYNK_ORIGIN_DOC_ROOT || 뿌리;
  const 저장뿌리 = 옵션.저장뿌리 || 기본저장뿌리();
  const 운영저장뿌리들 = [path.join(공용임시('수집'), '오리진'), ...(옵션.운영저장뿌리 ? [옵션.운영저장뿌리] : [])];
  문서뿌리격리확인(문서뿌리, 저장뿌리, Boolean(옵션.저장뿌리 || process.env.SYNK_COLLECT_DIR), 운영저장뿌리들);
  const 날폴더 = path.join(저장뿌리, 날짜);
  // 검수 GA2: 저장 뿌리는 독립 폴더여도 <날짜> 하위 폴더만 운영 같은 날 폴더를 가리키는 정션일 수 있다 — 날짜 폴더의 실제 경로도 쓰기 · 옮기기 전에 견준다.
  // 저장 뿌리가 운영 자리와 겹치지 않는데 날짜 폴더만 운영 자리로 이어지면(문서 뿌리와 상관없이) 늘 멈춘다.
  const 날겹친 = 운영저장뿌리들.find((d) => !자리겹침(저장뿌리, d) && 자리겹침(날폴더, d));
  if (날겹친) throw new Error(`저장 자리(${저장뿌리})의 날짜 폴더(${날짜})가 실제로는 운영 저장 자리(${날겹친}) 안을 가리켜 멈췄다 — 정션 · 링크가 아닌 독립 날짜 폴더를 쓴다`);
  const 파일 = (끝) => path.join(날폴더, `${o.부서}_${끝}`);
  const 있는줄 = 줄수(파일('줄.jsonl'));
  const 머리 = { 때: new Date().toISOString(), 종류: '오리진원천', 부서: o.부서, 날짜 };

  if (!o.다시 && 있는줄 > 0 && !o.마른) {
    찍기(JSON.stringify({ ...머리, 결과: '받음', 건너뜀: true, 줄: 있는줄, 폴더: 날폴더, 한줄: `${o.부서} 오늘 이미 받음(줄 ${있는줄}) — 건너뜀`, 초: 0 }));
    return 0;
  }

  const 준비 = 요청준비({ 부서: o.부서, 날짜, 문서뿌리, 저장뿌리 });
  const 기다림 = { ...기다림기본, ...옵션.기다림 };
  const 부서ms = 기다림.부서ms ?? o.시간분 * 60e3;
  // 카본을 웹이 먼저 받으면(12-16) 부서 마감을 웹 최대 시간만큼 늦춘다. 담당 마감(SOL과 agy 카본의 몫)은 예전 그대로다
  const 카본웹씀 = !옵션.부르기?.카본 && 카본웹갈까(옵션.통로);
  const 웹판 = require('../lib/카본웹먼저.js');
  const 웹더함ms = 카본웹씀 ? 웹판.웹최대ms({ 답분: 웹판.웹답분(준비.요청문) }) : 0;
  const 마감 = 시작 + 부서ms + 웹더함ms - 기다림.끝여유ms; // 주소 열기까지 마칠 때
  const 담당마감 = 마감 - 웹더함ms - Math.min(기다림.주소몫ms, 부서ms / 5);

  if (o.마른) {
    const 상대 = (args) => args.map((a) => (path.isAbsolute(a) && a.startsWith(뿌리) ? path.relative(뿌리, a).replace(/\\/g, '/') : a)).join(' ');
    찍기(준비.요청문);
    찍기('---');
    찍기(`SOL: node ${상대(SOL인자('<임시 폴더>', '<임시 폴더>/답.txt'))}   (요청문은 표준입력)`);
    if (카본웹씀) 찍기(`카본 웹 먼저: Gemini Ultra 웹 카본(글 파일 「수집의뢰」 · 답분 ${웹판.웹답분(준비.요청문)} · 제한 ${웹판.웹바닥.제한ms / 60e3}분, 최대 ${Math.round(웹더함ms / 60e3)}분) — 막히면 아래 agy`);
    찍기(`카본: agy ${카본인자('<앞머리 + 요청문>', (담당마감 - 시작) / 1000 - 30, '<임시 폴더>/agy-cli.log').join(' ')}   (요청문 ${카본글(준비.요청문).length}자, 빈 답이면 한 번 더)`);
    찍기(`저장: ${날폴더}${!o.다시 && 있는줄 > 0 ? `   (오늘 이미 받음 — 줄 ${있는줄}, --다시 없이 돌리면 건너뛴다)` : ''}`);
    찍기(JSON.stringify({
      ...머리, 결과: '받음', 마른: true, 건너뛸것: !o.다시 && 있는줄 > 0, 초점: 준비.초점, 초점출처: 준비.어디서,
      다시내지말: 준비.모은.최근.length, 이미모은: 준비.모은.열쇠들.size, 요청문글자: 준비.요청문.length, 폴더: 날폴더,
      한줄: `${o.부서} 마른 — 초점 ${준비.초점.length}(${준비.어디서}) · 다시 내지 말 출처 ${준비.모은.최근.length}`, 초: 0,
    }));
    return 0;
  }

  fs.mkdirSync(날폴더, { recursive: true });
  // 앞 회차가 모두 「없음」이었으면(줄 0, 버림만) --다시 없이도 여기 온다. 낡은 버림이 남지 않게 함께 옮긴다.
  const 옮긴곳 = o.다시 || fs.existsSync(파일('버림.jsonl')) ? 앞회차옮기기(날폴더, o.부서, 지금) : null;
  fs.writeFileSync(파일('요청문.txt'), 준비.요청문, 'utf8');

  const 부르기 = { SOL: 옵션.부르기?.SOL || SOL기본, 카본: 옵션.부르기?.카본 || 카본기본 };
  const [솔시도, 카본시도] = await Promise.all([
    담당돌리기(부르기.SOL, 준비.요청문, { 마감: 담당마감, 다시횟수: 0, 기다림 }),
    카본웹씀 ? 카본웹먼저돌리기(준비.요청문, { 마감: 담당마감, 기다림, 웹묻기: 옵션.카본웹묻기, agy: 옵션.카본agy || 카본기본 })
      : 담당돌리기(부르기.카본, 준비.요청문, { 마감: 담당마감, 다시횟수: 1, 기다림 }),
  ]);

  const 끝답 = (시도) => [...시도].reverse().find((s) => String(s.답 || '').trim())?.답 || '';
  if (끝답(솔시도)) fs.writeFileSync(파일('sol.txt'), 끝답(솔시도), 'utf8');
  fs.writeFileSync(파일('sol.log'), 시도로그('SOL', 솔시도), 'utf8');
  if (끝답(카본시도)) fs.writeFileSync(파일('carbon.json'), 끝답(카본시도), 'utf8');
  fs.writeFileSync(파일('carbon.log'), 시도로그('카본', 카본시도), 'utf8');

  const 담당 = {};
  const 후보 = [];
  for (const [이름, 시도] of [['SOL', 솔시도], ['카본', 카본시도]]) {
    const 끝 = 시도[시도.length - 1] || { 상태: '실패', 까닭: '부르지 않음' };
    const 객 = 끝.상태 === '받음' ? 객체들(끝.본문) : [];
    후보.push(...객.map((x) => 줄맞추기(x, { 날짜, 부서: o.부서, 수집: 수집이름(이름) })));
    const 상태 = 끝.상태 === '받음' && !객.length ? '꼴 아님' : 끝.상태;
    const 도구 = 시도.reduce((a, s) => a + (Number(s.도구) || 0), 0);
    // 웹 카본(12-16)이 받았으면 「웹」, 웹이 막혀 agy가 받았으면 「agy(웹 막힘)」을 남긴다
    const 통로 = 끝.통로 === '웹' ? '웹' : 시도.some((s) => s.통로 === '웹') ? 'agy(웹 막힘)' : null;
    담당[이름] = { 상태, 건진: 객.length, 부름: 시도.length, 초: 시도.reduce((a, s) => a + (Number(s.초) || 0), 0), ...(도구 ? { 도구 } : {}), ...(통로 ? { 통로 } : {}), ...(상태 !== '받음' && 끝.까닭 ? { 까닭: 글로(끝.까닭, 160) } : {}) };
  }
  const { 남은: 거른줄, 뺌 } = 거르기(후보, 준비.모은.열쇠들);

  const 열기시작 = Date.now();
  const 확인들 = await 주소들열기(거른줄, { 마감, 열기: 옵션.열기 || 주소열기, 주소ms: 기다림.주소ms });
  const 주소확인초 = Math.round((Date.now() - 열기시작) / 1000);
  const 연줄 = 거른줄.map((줄, i) => ({ ...줄, 주소확인: 확인들[i].확인, ...(확인들[i].까닭 ? { 주소까닭: 확인들[i].까닭 } : {}) }));
  const 남은 = 연줄.filter((x) => x.주소확인 !== '없음');
  const 버림 = 연줄.filter((x) => x.주소확인 === '없음');
  const 주소확인 = 주소셈(연줄);
  const 셈 = { SOL: 남은.filter((x) => x.수집 === 수집이름('SOL')).length, 카본: 남은.filter((x) => x.수집 === 수집이름('카본')).length };
  const 뺀수 = 뺌.출처없음 + 뺌.이미모음 + 뺌.겹침;
  const 게시물 = 남은.filter((x) => 게시물단위(x.출처)).length;
  for (const 이름 of ['SOL', '카본']) {
    // 담당별 주소 확인 셈과 게시물 단위 비율(「없음」을 뺀 줄로) — 장 261202-ALL-collect-web-search의 완료 조건은 카본 줄만 센다
    const 낸것 = 연줄.filter((x) => x.수집 === 수집이름(이름));
    if (낸것.length) 담당[이름].주소확인 = 주소셈(낸것);
    const 그쪽 = 남은.filter((x) => x.수집 === 수집이름(이름));
    if (그쪽.length) 담당[이름].게시물비율 = Math.round((그쪽.filter((x) => 게시물단위(x.출처)).length / 그쪽.length) * 100);
  }
  const 막힌담당 = Object.entries(담당).filter(([, v]) => v.상태 !== '받음').map(([k, v]) => ({ 담당: k, 상태: v.상태, ...(v.까닭 ? { 까닭: v.까닭 } : {}) }));
  const 상태들 = Object.values(담당).map((v) => v.상태);

  let 결과 = '받음', 종료코드 = 0, 막힘, 까닭;
  if (Object.values(담당).some((v) => v.건진 > 0)) { /* 받음 */ }
  else if (상태들.includes('꼴 아님')) { 결과 = '꼴 아님'; 종료코드 = 1; }
  else if (상태들.every((s) => 막힘상태.includes(s))) {
    결과 = '못 부름'; 종료코드 = 3;
    막힘 = 상태들.includes('로그인') ? '로그인' : 상태들.includes('설치') ? '설치' : '한도';
  } else { 결과 = '실패'; 종료코드 = 1; }
  if (결과 !== '받음') 까닭 = 막힌담당.map((x) => `${x.담당} ${x.상태}${x.까닭 ? `(${x.까닭})` : ''}`).join('; ').slice(0, 200);
  const 줄글 = (줄들) => 줄들.map((x) => `${JSON.stringify(x)}\n`).join('');
  if (['받음', '꼴 아님'].includes(결과)) fs.writeFileSync(파일('줄.jsonl'), 줄글(남은), 'utf8');
  if (버림.length) fs.writeFileSync(파일('버림.jsonl'), 줄글(버림), 'utf8');

  const 초 = Math.round((Date.now() - 시작) / 1000);
  const 비율 = 남은.length ? Math.round((게시물 / 남은.length) * 100) : 0;
  찍기(JSON.stringify({
    ...머리, 결과, 줄: 남은.length, SOL: 셈.SOL, 카본: 셈.카본, 뺌: 뺀수, 뺀까닭: 뺌,
    주소확인, 주소확인초, 게시물단위: 게시물, 게시물비율: 비율, 막힌담당, 담당, 초점: 준비.초점, 초점출처: 준비.어디서, 다시내지말: 준비.모은.최근.length,
    폴더: 날폴더, ...(옮긴곳 ? { 앞회차: 옮긴곳 } : {}), 초,
    한줄: `${o.부서} 줄 ${남은.length}(SOL ${셈.SOL} · 카본 ${셈.카본}) · 뺌 ${뺀수} · 주소 열림 ${주소확인.열림} 없음 ${주소확인.없음} 못 엶 ${주소확인.못엶} · 게시물 주소 ${비율}% · 막힘 ${막힌담당.length ? 막힌담당.map((x) => `${x.담당} ${x.상태}`).join(', ') : '없음'} · ${초}초`,
    ...(막힘 ? { 막힘 } : {}), ...(까닭 ? { 까닭 } : {}),
  }));
  return 종료코드;
}

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (c) => { process.exitCode = c; },
    (e) => { console.error(e.stack || e.message); console.log(JSON.stringify({ 결과: '오류', 까닭: 글로(e.message, 200) })); process.exitCode = 2; },
  );
}

module.exports = {
  부서들, 신부서들, 옛부서들, 받는부서들, 옛키새절, 새키옛키, 절합치기, 인자, main, 요청준비, 요청문짓기, 틀읽기, 부서절, 절풀기, 바깥나누기, 갈래나누기, 요청초점, 오늘초점, 모은출처,
  본문꺼내기, 객체들, 줄맞추기, 거르기, 주소꺼내기, 주소열쇠, 게시물단위, 판정, 담당돌리기, 앞회차옮기기,
  SOL인자, 카본인자, 카본글, 카본판정, 카본머리, 카본기본, agy실행, 카본모델, 수집이름, 기본저장뿌리,
  첫쪽으로갔나, 주소열기, 주소들열기, 다시내지말머리, 기다림기본, 카본웹지시, 카본웹갈까, 카본웹먼저돌리기,
};
