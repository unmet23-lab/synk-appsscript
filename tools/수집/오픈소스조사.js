#!/usr/bin/env node
'use strict';
/**
 * 허깅페이스 · GitHub 조사 — 지금 뜨는 것을 모으고, 조사관 둘(카본 · GPT)이 우리 일에 쓸 만한 것을 고른다(2026-11-30).
 * 유호님 11-30 「먼저 허깅페이스,github 조사 기능을 지금 가장 먼저 개발해보자. 내가 지금 당장 꽤 필요하거든.
 * 기존 방식처럼 gemini ,gpt를 조사관으로 시키면 될것같아. (카본,6.2솔맥스)」.
 *
 * 세 걸음이다.
 *   1. 모으기(AI 없음): GitHub 뜨는 목록(주간 · 일간) · 두 주 안에 생긴 별 많은 저장소 · 허깅페이스 뜨는 모델과 Space를 받는다.
 *      해로운 낱말이 든 것 · 같은 것을 베낀 무리 · 갓 만든 빈 계정 무리는 desktop/src/oss-filter.cjs의 거름으로 뺀다
 *      (tools/수요스캔/도구인기.js · 솔리오 조사관과 같은 파일이다. 조사관_오픈소스_설계.md 5절).
 *      별 · 좋아요 · 라이선스 · 마지막 올림은 여기서 읽은 값만 보고서에 쓴다. 조사관이 말한 숫자는 쓰지 않는다.
 *   2. 조사: 같은 요청문(오픈소스요청문.md) + 우리 일(오픈소스_우리일.md) + 후보를 조사관에게 보낸다.
 *      부르는 길은 공모 찾기(공모찾기.js)와 같다. 카본은 `agy -p`(구독, 웹 검색), GPT는 `tools/codex계정.js exec`
 *      (Codex 구독, 읽기 전용, 웹 검색 live, 모델과 추론은 tools/수집/모델.js의 SOL — 6.2 SOL · max). 유료 API 키는 쓰지 않는다.
 *   3. 보고: 두 답을 합쳐 「우리가 쓸 만한 것」과 「지금 뜨는 열 가지」를 한 장으로 쓴다. 후보에 없는 id는 버린다.
 *
 *   node tools/수집/오픈소스조사.js 전부 [--시간분 45] [--다시] [--알림] [--워크스페이스]
 *     --워크스페이스: 지난 30일 추천을 워크스페이스 「수집 → 오픈소스」 칸에 올린다(tools/수집/워크스페이스올리기.js, 12-01).
 *     사람이 「안 씀」으로 고른 것은 다음 회차의 후보와 추천에서 뺀다.
 *   node tools/수집/오픈소스조사.js 모으기 [--시험자료]
 *     --시험자료: 거르기 전 후보와 GitHub 계정 답을 주인 이름을 가린 채 보관함의 시험자료/oss-filter-fixture.json에 쓴다.
 *     값을 받지 않는 깃발이고 쓰는 자리는 그 하나다. 실제 자료라 git 밖에 둔다. 그 파일이 있으면 솔리오 거름이 같은 입력에
 *     같은 것을 빼는지 보는 시험이 함께 돈다. 공개 저장소의 tests/fixtures/oss-filter-fixture.json은 손으로 지은 합성 자료다(설계 1절 성공 기준 3).
 *   node tools/수집/오픈소스조사.js 조사 <carbon|sol> [--답 <파일>] [--지시문만] [--다시]
 *   node tools/수집/오픈소스조사.js 보고
 *   node tools/수집/오픈소스조사.js 올리기 [--워크스페이스] [--알림]
 *     이미 만든 <보관함>/<날짜>/합침.json · 보고.md를 읽어 워크스페이스 올리기와 텔레그램 알림만 한다(AI 호출 없음).
 *     서버(tools/서버자동화)가 조사(AI 계정)와 올리기(작업실 · 텔레그램 자격)를 다른 사용자로 나눠 돌릴 때 쓴다.
 *     끝 코드: 0 다 됨 · 2 파일 없음 · 3 올리기나 알림이 안 됨.
 *     공통: [--보관함 <폴더>] [--날짜 YYYY-MM-DD]
 *
 * 결과(git 밖): <보관함>/<날짜>/후보.json · 답_<조사관>.json · 합침.json · 보고.md, <보관함>/본것.json(처음 본 날 · 추천한 날).
 * 끝줄에 요약 JSON 한 줄을 찍는다(tools/수집/돌리기.js가 읽는 꼴).
 * 끝 코드: 0 받음 · 1 답이 꼴이 아님 · 2 오류 · 3 부르지 못함(로그인 · 한도 · 설치). 「전부」는 조사관 하나만 답해도 0이다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const 거름 = require('../../desktop/src/oss-filter.cjs');
const 모으개 = require('../../desktop/src/oss-collect.cjs');

const 여기 = __dirname;
const 뿌리 = path.resolve(여기, '..', '..');
// 수집 모델은 tools/수집/모델.js 한 곳에서 정한다(12-01). 검수 모델(GPT검수)이 바뀌어도 수집은 SOL MAX 그대로다.
const 수집모델 = require('./모델.js');
const 조사관들 = Object.freeze({
  carbon: { 이름: '카본', 모델: 수집모델.카본.모델 },
  sol: { 이름: 'GPT', 모델: 수집모델.SOL.모델, 추론: 수집모델.SOL.추론 },
});
const 기본보관함 = path.join(os.homedir(), 'Documents', 'SYNK-보관함', '오픈소스조사');
const 지시문한도 = 28_000; // agy는 지시문을 명령줄 인자로 받는다. Windows 명령줄은 32,767자까지다
const 한도말 = /usage limit|rate limit|quota|resource_exhausted|429|한도|credit balance/i;
const 로그인말 = /not logged in|login required|please log ?in|unauthori[sz]ed|401|authenticate/i;

const 서울 = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString();
const 글 = (v, n = 220) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const 천 = (n) => (Number.isFinite(n) ? Number(n).toLocaleString('en-US') : '?');
const 수 = (s) => { const n = Number(String(s ?? '').replace(/[^\d]/g, '')); return Number.isFinite(n) ? n : 0; };
const 날만 = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '');

const 명령들 = Object.freeze(['전부', '모으기', '조사', '보고', '올리기']);

function 인자(argv) {
  const o = { 명령: '', 누가: '', 보관함: 기본보관함, 날짜: '', 시간분: 45, 답: '', 지시문만: false, 다시: false, 알림: false, 시험자료: false, 워크스페이스: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const 값 = () => { const v = argv[i + 1]; if (v === undefined || /^--/.test(v)) throw new Error(`${a} 뒤에 값이 없다`); i += 1; return v; };
    if (a === '--보관함') o.보관함 = 값();
    else if (a === '--날짜') o.날짜 = 값();
    else if (a === '--시간분') o.시간분 = Math.max(1, Number(값()) || 45);
    else if (a === '--답') o.답 = 값();
    else if (a === '--지시문만') o.지시문만 = true;
    else if (a === '--다시') o.다시 = true;
    else if (a === '--알림') o.알림 = true;
    else if (a === '--워크스페이스') o.워크스페이스 = true;
    // 경로를 받지 않는다. 뒤에 경로가 오면 넘기지 않고 멈춘다(Fable 설계 검토 C)
    else if (a === '--시험자료') { o.시험자료 = true; const v = argv[i + 1]; if (v !== undefined && !/^--/.test(v) && !명령들.includes(v)) throw new Error(`--시험자료는 값을 받지 않는다. 쓰는 자리는 보관함의 ${시험자료이름}이다: ${v}`); }
    else if (!o.명령 && 명령들.includes(a)) o.명령 = a;
    else if (o.명령 === '조사' && !o.누가 && 조사관들[a]) o.누가 = a;
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (!o.명령) throw new Error('무엇을 할지 적어 주세요: 전부 | 모으기 | 조사 <carbon|sol> | 보고 | 올리기');
  if (o.명령 === '조사' && !o.누가) throw new Error(`조사관을 적어 주세요: ${Object.keys(조사관들).join(' | ')}`);
  if (o.날짜 && !/^\d{4}-\d{2}-\d{2}$/.test(o.날짜)) throw new Error(`--날짜 꼴이 아니다: ${o.날짜}`);
  o.날짜 = o.날짜 || 서울().slice(0, 10);
  return o;
}

/* ── 1. 모으기 ───────────────────────────────────────────── */

const 엔티티 = (s) => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
/* 뜨는 목록 읽기와 후보 꼴은 솔리오 조사관과 같은 함수(desktop/src/oss-collect.cjs)를 쓰고 우리 칸 이름으로 옮긴다(조사관_오픈소스_설계.md 4.1). */
/** GitHub 뜨는 목록 페이지의 HTML → [{ 이름, 설명, 언어, 별, 오름 }]. 공식 API가 없어 페이지를 읽는다. */
const 깃허브뜨는줄 = (html) => 모으개.parseTrending(html).map((r) => ({ 이름: r.name, 설명: r.desc, 언어: r.lang, 별: r.stars, 오름: r.gain }));

async function 받기(url, { 머리 = {}, 글로 = false, 시간ms = 30_000 } = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 시간ms);
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; open-source-trend-reader)', ...머리 }, signal: ac.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return 글로 ? await r.text() : await r.json();
  } finally { clearTimeout(t); }
}

let 토큰기억;
/** gh에 로그인돼 있으면 그 토큰으로 GitHub API를 부른다(시간당 60회 → 5,000회). 토큰은 찍거나 남기지 않는다. */
function 깃허브머리() {
  if (토큰기억 === undefined) {
    const r = process.env.SYNK_GH_TOKEN_OFF === '1' ? { status: 1 } : spawnSync('gh', ['auth', 'token'], { encoding: 'utf8', windowsHide: true });
    토큰기억 = r.status === 0 ? String(r.stdout || '').trim() : '';
  }
  return { accept: 'application/vnd.github+json', ...(토큰기억 ? { authorization: `Bearer ${토큰기억}` } : {}) };
}

const 깃허브칸 = (r) => {
  const p = 모으개.pickRepo(r);
  return { 설명: p.desc, 언어: p.lang, 별: p.stars, 라이선스: p.license, 만든날: p.created, 올린날: p.pushed, 보관됨: p.archived, 포크: p.fork, 주제: p.topics };
};
function 모델후보(m) {
  const c = 모으개.modelCandidate(m);
  return {
    id: c.id, 곳: '허깅페이스 모델', 이름: c.name, 주소: c.url, 갈래: c.task, 라이브러리: c.library, 바탕: c.base,
    좋아요: c.likes, 내려받기: c.downloads, 뜨는점수: c.trending, 라이선스: c.license, 만든날: c.created, 뜬곳: ['허깅페이스 모델'], 바탕들: c.bases,
  };
}
function 공간후보(s) {
  const c = 모으개.spaceCandidate(s);
  return {
    id: c.id, 곳: '허깅페이스 Space', 이름: c.name, 주소: c.url, 설명: c.desc, sdk: c.sdk, MCP: c.mcp,
    좋아요: c.likes, 뜨는점수: c.trending, 라이선스: c.license, 만든날: c.created, 뜬곳: ['허깅페이스 Space'],
  };
}

/** 여러 줄을 한 줄씩 번갈아 섞는다 — 지시문이 길어 뒤를 자를 때 한쪽만 남지 않게. */
function 번갈아(...줄들) {
  const out = [];
  for (let i = 0; i < Math.max(0, ...줄들.map((l) => l.length)); i += 1) for (const l of 줄들) if (l[i]) out.push(l[i]);
  return out;
}

async function 나눠돌리기(목록, 동시, 일) {
  let 다음 = 0;
  await Promise.all(Array.from({ length: Math.min(동시, 목록.length) }, async () => {
    while (다음 < 목록.length) { const i = 다음; 다음 += 1; await 일(목록[i]); }
  }));
}

/**
 * 해롭거나 겹치는 후보를 뺀다 → { 남김, 뺀것: [{ id, 까닭 }] }. 거름은 tools/수요스캔/도구인기.js의 것을 그대로 쓴다(11-27부터 날마다 도는 거름).
 * ① 거름 낱말(불법 복제 · 치트 · 비밀번호 빼내기 · 우회 · 성적 합성 · 얼굴 바꿔치기 등) ② 복제 무리(같은 것을 베낀 저장소, 같은 모델의 변형.
 * 가장 먼저 만든 하나만 남긴다) ③ 갓 만든 빈 계정 무리(별 부풀리기 의심). ③은 뜨는 목록에 없고 「새 저장소」로만 온 것의 주인 계정을 읽어 본다.
 * 계정들을 주면 읽지 않고 그 답을 쓴다(시험 자료). 돌려주는 계정은 읽은 /users 답 그대로다.
 */
async function 거르기(후보, { 받 = 받기, 머리 = 깃허브머리, 계정들 = null } = {}) {
  const 뺀것 = [];
  const 빼기 = (목록, 뺄) => 목록.filter((c) => { const 까닭 = 뺄(c); if (까닭) 뺀것.push({ id: c.id, 까닭 }); return !까닭; });
  let 남김 = 빼기(후보, (c) => {
    const 맞음 = 거름.blockedWords([c.이름, c.설명, ...(c.주제 || []), c.갈래, c.바탕].filter(Boolean).join(' '));
    return 맞음.length ? `거름 낱말: ${맞음[0].group}` : '';
  });
  const 주인 = (c) => c.이름.split('/')[0], 뒷이름 = (c) => c.이름.split('/')[1] || c.이름;
  const 무리줄 = {
    GitHub: (c) => ({ name: 뒷이름(c), desc: c.설명 || '' }),
    '허깅페이스 모델': (c) => ({ name: 뒷이름(c), desc: '', bases: (c.바탕들 || []).map((b) => `hf:model:${b}`) }),
    '허깅페이스 Space': (c) => ({ name: '', desc: c.설명 || '' }),
  };
  for (const [곳, 칸] of Object.entries(무리줄)) {
    const 원본 = 거름.cloneGroups(남김.filter((c) => c.곳 === 곳).map((c) => ({ key: c.id, owner: 주인(c), created: c.만든날 || '', ...칸(c) })));
    남김 = 빼기(남김, (c) => (원본.has(c.id) ? `복제 무리: ${원본.get(c.id)}와 같은 것` : ''));
  }
  const 새것만 = 남김.filter((c) => c.곳 === 'GitHub' && c.뜬곳.length === 1 && c.뜬곳[0] === '새 저장소');
  const 계정 = new Map();
  await 나눠돌리기([...new Set(새것만.map(주인))], 6, async (이름) => {
    if (계정들) { if (계정들[이름]) 계정.set(이름, 계정들[이름]); return; }
    try {
      const u = await 받(`https://api.github.com/users/${이름}`, { 머리: 머리() });
      계정.set(이름, { created_at: u.created_at, public_repos: u.public_repos, followers: u.followers, type: u.type });
    } catch { /* 못 읽은 계정은 이 거름을 건너뛴다 */ }
  });
  const 새빈 = 거름.newAccountGroups(새것만.map((c) => ({ key: c.id, created: c.만든날, account: 거름.accountOf(계정.get(주인(c))) })));
  남김 = 빼기(남김, (c) => (새빈.has(c.id) ? '갓 만든 빈 계정 무리' : ''));
  return { 남김, 뺀것, 계정: Object.fromEntries(계정) };
}

/** 후보를 모은다 → { 후보: [...], 못받음: [...], 뺀것: [...] }. 받 · 머리는 시험에서 바꿔 끼운다. */
async function 모으기({ 지금 = Date.now(), 받 = 받기, 머리 = 깃허브머리 } = {}) {
  const 못받음 = [];
  const 시도 = async (이름, 일) => { try { return await 일(); } catch (e) { 못받음.push(`${이름}: ${글(e.message, 160)}`); return null; } };
  const 두주전 = new Date(지금 - 14 * 86400e3).toISOString().slice(0, 10);
  const [주간, 일간, 새것, 모델, 공간] = await Promise.all([
    시도('GitHub 뜨는 목록(주간)', () => 받('https://github.com/trending?since=weekly', { 글로: true })),
    시도('GitHub 뜨는 목록(일간)', () => 받('https://github.com/trending?since=daily', { 글로: true })),
    시도('GitHub 새 저장소', () => 받(`https://api.github.com/search/repositories?q=${encodeURIComponent(`created:>${두주전} stars:>200`)}&sort=stars&order=desc&per_page=20`, { 머리: 머리() })),
    시도('허깅페이스 모델', () => 받('https://huggingface.co/api/models?sort=trendingScore&limit=25')),
    시도('허깅페이스 Space', () => 받('https://huggingface.co/api/spaces?sort=trendingScore&limit=25&full=true')),
  ]);
  const 깃 = new Map();
  const 깃넣기 = (이름, 값, 뜬곳) => {
    const id = `gh:${이름}`;
    const 앞 = 깃.get(id) || { id, 곳: 'GitHub', 이름, 주소: `https://github.com/${이름}`, 뜬곳: [] };
    깃.set(id, { ...앞, ...Object.fromEntries(Object.entries(값).filter(([, v]) => v !== '' && v !== 0 && v != null)), 뜬곳: [...new Set([...앞.뜬곳, 뜬곳])] });
  };
  const 주간줄 = 깃허브뜨는줄(주간), 일간줄 = 깃허브뜨는줄(일간);
  if (주간 && !주간줄.length) 못받음.push('GitHub 뜨는 목록(주간): 페이지 꼴이 바뀌어 한 줄도 읽지 못했다');
  if (일간 && !일간줄.length) 못받음.push('GitHub 뜨는 목록(일간): 페이지 꼴이 바뀌어 한 줄도 읽지 못했다');
  for (const r of 주간줄) 깃넣기(r.이름, { 설명: r.설명, 언어: r.언어, 별: r.별, 오름주: r.오름 }, '주간');
  for (const r of 일간줄) 깃넣기(r.이름, { 설명: r.설명, 언어: r.언어, 별: r.별, 오름일: r.오름 }, '일간');
  for (const r of 새것?.items || []) 깃넣기(r.full_name, 깃허브칸(r), '새 저장소');
  // 뜨는 목록에서 온 저장소는 라이선스 · 마지막 올림 · 보관 여부가 없어 저장소마다 한 번 더 읽는다
  await 나눠돌리기([...깃.values()].filter((c) => !c.올린날), 6, async (c) => {
    const r = await 시도(`GitHub ${c.이름}`, () => 받(`https://api.github.com/repos/${c.이름}`, { 머리: 머리() }));
    if (r) 깃.set(c.id, { ...c, ...Object.fromEntries(Object.entries(깃허브칸(r)).filter(([k, v]) => v !== '' && (k !== '설명' || !c.설명))) });
  });
  const 깃줄 = [...깃.values()].filter((c) => !c.보관됨);
  const 모은 = 번갈아(깃줄, (Array.isArray(모델) ? 모델 : []).map(모델후보), (Array.isArray(공간) ? 공간 : []).map(공간후보));
  const { 남김: 후보, 뺀것, 계정 } = await 거르기(모은, { 받, 머리 });
  return { 후보, 못받음, 뺀것, 모은, 계정 };
}

/* ── 2. 조사 ─────────────────────────────────────────────── */

/** 지시문에 넣는 후보 한 줄. id가 맨 앞이다. */
function 후보줄(c, 설명길이 = 160) {
  const 칸 = [c.id];
  if (c.곳 === 'GitHub') {
    칸.push(c.언어 || '언어 모름');
    칸.push([`별 ${천(c.별)}`, c.오름주 ? `이번 주 +${천(c.오름주)}` : '', c.오름일 ? `오늘 +${천(c.오름일)}` : '', c.만든날 ? `만든 날 ${c.만든날}` : ''].filter(Boolean).join(' · '));
    칸.push(c.라이선스 || '라이선스 모름');
    칸.push(글(c.설명, 설명길이) || '(설명 없음)');
  } else if (c.곳 === '허깅페이스 모델') {
    칸.push([c.갈래, c.라이브러리].filter(Boolean).join(' · ') || '갈래 모름');
    칸.push(`좋아요 ${천(c.좋아요)} · 내려받기 ${천(c.내려받기)}${c.만든날 ? ` · 만든 날 ${c.만든날}` : ''}`);
    칸.push(c.라이선스 || '라이선스 모름');
    칸.push(c.바탕 ? `바탕 모델 ${c.바탕}` : '(설명은 모델 카드에)');
  } else {
    칸.push([c.sdk, c.MCP ? 'MCP 서버' : ''].filter(Boolean).join(' · ') || 'Space');
    칸.push(`좋아요 ${천(c.좋아요)}${c.만든날 ? ` · 만든 날 ${c.만든날}` : ''}`);
    칸.push(c.라이선스 || '라이선스 모름');
    칸.push(글(c.설명, 설명길이) || '(설명 없음)');
  }
  return 칸.join(' | ');
}

/** 요청문 + 우리 일 + 이미 추천한 것 + 후보. 길면 설명을 줄이고, 그래도 길면 뒤 후보를 뺀다. → { 글, 실은후보 } */
function 지시문(후보, { 지금 = Date.now(), 추천한것 = [], 한도 = 지시문한도 } = {}) {
  const 요청 = fs.readFileSync(path.join(여기, '오픈소스요청문.md'), 'utf8').trim();
  const 우리일 = fs.readFileSync(path.join(여기, '오픈소스_우리일.md'), 'utf8').trim();
  const 날 = 서울(지금);
  const 짓기 = (줄들) => [요청, '', `오늘은 한국 시각 ${날.slice(0, 10)} ${날.slice(11, 16)}이다.`, '', '## 우리 일', '', 우리일, '',
    '## 이미 추천한 것', '', ...(추천한것.length ? 추천한것.slice(-60).map((x) => `- ${x}`) : ['- (없음)']), '',
    '## 후보', '', 'id | 갈래 | 지금 숫자 | 라이선스 | 설명', ...줄들, ''].join('\n');
  let 실은 = 후보.slice();
  for (const 길이 of [160, 100, 60]) {
    const 본 = 짓기(실은.map((c) => 후보줄(c, 길이)));
    if (본.length <= 한도) return { 글: 본, 실은후보: 실은.length };
  }
  while (실은.length > 1 && 짓기(실은.map((c) => 후보줄(c, 60))).length > 한도) 실은 = 실은.slice(0, -1);
  return { 글: 짓기(실은.map((c) => 후보줄(c, 60))), 실은후보: 실은.length };
}

/** 답 글에서 JSON 한 개를 꺼낸다 — 울타리 안 · 앞뒤 말이 붙은 답 모두(공모찾기.js와 같은 꼴). */
function JSON꺼내기(답) {
  const s = String(답 || '');
  const 울타리 = [...s.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]);
  for (const 후보 of [...울타리.reverse(), s]) {
    const i = 후보.indexOf('{'), j = 후보.lastIndexOf('}');
    if (i < 0 || j <= i) continue;
    try { return JSON.parse(후보.slice(i, j + 1)); } catch { /* 다음 후보 */ }
  }
  return null;
}

const 깃허브아닌 = new Set(['trending', 'topics', 'orgs', 'search', 'features', 'collections', 'sponsors', 'marketplace', 'explore', 'settings', 'login', 'about']);
const 허깅아닌 = new Set(['spaces', 'datasets', 'models', 'docs', 'blog', 'papers', 'collections', 'api', 'organizations', 'settings', 'join', 'login', 'pricing', 'tasks']);
/** 저장소 · 모델 · Space 주소 → 후보 id 꼴. 다른 주소는 ''. */
function 주소에서id(url) {
  const u = String(url || '').trim();
  let m = /^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i.exec(u);
  if (m) return 깃허브아닌.has(m[1].toLowerCase()) ? '' : `gh:${m[1]}/${m[2]}`;
  m = /^https?:\/\/huggingface\.co\/spaces\/([\w.-]+)\/([\w.-]+)(?:[/?#].*)?$/i.exec(u);
  if (m) return `hf:space:${m[1]}/${m[2]}`;
  m = /^https?:\/\/huggingface\.co\/([\w.-]+)\/([\w.-]+)(?:[/?#].*)?$/i.exec(u);
  if (m) return 허깅아닌.has(m[1].toLowerCase()) ? '' : `hf:model:${m[1]}/${m[2]}`;
  return '';
}

/** 조사관이 적은 id를 후보의 id로 맞춘다 — 대소문자가 다르거나 앞머리(gh: 등)를 뺀 것까지. 못 맞추면 ''. */
function id찾기(값, 후보맵) {
  const v = String(값 || '').trim();
  if (!v) return '';
  if (후보맵.has(v)) return v;
  const 낮 = v.toLowerCase();
  const 같은 = [...후보맵.keys()].filter((k) => k.toLowerCase() === 낮);
  if (같은.length === 1) return 같은[0];
  const 끝 = [...후보맵.keys()].filter((k) => k.toLowerCase().replace(/^(?:gh|hf:model|hf:space):/, '') === 낮);
  return 끝.length === 1 ? 끝[0] : '';
}

/** 받은 답을 꼴에 맞춰 고른다. 후보에 없는 id · 겹친 id는 버리고 센다. hot · fit 배열이 없으면 null. */
function 답고르기(답, 후보맵) {
  if (!답 || typeof 답 !== 'object' || !Array.isArray(답.hot) || !Array.isArray(답.fit)) return null;
  const 버림 = [];
  const 찾 = (r) => id찾기(r?.id, 후보맵) || id찾기(주소에서id(r?.url || r?.evidence?.url), 후보맵);
  const 웹주소 = (u) => (/^https:\/\/[^\s]+$/.test(String(u || '').trim()) ? String(u).trim().slice(0, 600) : '');
  const hot = [], fit = [], extra = [];
  const 본 = new Set();
  for (const r of 답.hot.slice(0, 15)) {
    const id = 찾(r);
    if (!id || 본.has(id)) { 버림.push(`hot ${글(String(r?.id ?? ''), 80)}`); continue; }
    본.add(id);
    if (hot.length < 10) hot.push({ id, what: 글(r.what, 200), why: 글(r.why, 200) });
  }
  본.clear();
  for (const r of 답.fit.slice(0, 10)) {
    const id = 찾(r);
    if (!id || 본.has(id)) { 버림.push(`fit ${글(String(r?.id ?? ''), 80)}`); continue; }
    본.add(id);
    if (fit.length < 7) fit.push({
      id, where: 글(r.where, 200), how: 글(r.how, 400), gain: 글(r.gain, 200),
      effort: ['하', '중', '상'].includes(글(r.effort, 4)) ? 글(r.effort, 4) : '',
      risks: (Array.isArray(r.risks) ? r.risks : []).map((x) => 글(x, 200)).filter(Boolean).slice(0, 5),
      license: 글(r.license, 200),
      evidence: { url: 웹주소(r.evidence?.url), quote: 글(r.evidence?.quote, 240) },
    });
  }
  for (const r of (Array.isArray(답.extra) ? 답.extra : []).slice(0, 6)) {
    const id = 주소에서id(r?.url);
    if (!id || id찾기(id, 후보맵) || extra.some((x) => x.id === id)) { 버림.push(`extra ${글(String(r?.url ?? ''), 80)}`); continue; }
    if (extra.length < 3) extra.push({ id, url: 웹주소(r.url), what: 글(r.what, 200), whyUs: 글(r.whyUs, 200) });
  }
  return { hot, fit, extra, 버림, 못연곳: (Array.isArray(답.unavailable) ? 답.unavailable : []).map((x) => 글(x, 200)).filter(Boolean).slice(0, 20) };
}

/** 자식 프로세스 하나를 돌린다 — 시간을 넘기면 묶음째 끈다(공모찾기.js와 같은 꼴). → { code, out, err, 초 } */
function 돌리기(파일, 인자들, { 입력 = '', cwd, env, 시간ms }) {
  const 시작 = Date.now();
  return new Promise((resolve) => {
    // POSIX(서버의 리눅스 agy)는 새 프로세스 묶음으로 띄워 시간을 넘기면 묶음째 끈다. Windows는 taskkill /T가 묶음을 닫는다.
    const c = spawn(파일, 인자들, { cwd, env, windowsHide: true, detached: process.platform !== 'win32' });
    let out = '', err = '', 끝남 = false;
    c.stdout.on('data', (d) => { out = (out + d).slice(-4_000_000); });
    c.stderr.on('data', (d) => { err = (err + d).slice(-64_000); });
    const 타이머 = setTimeout(() => {
      err += '\n[오픈소스조사] 시간 넘김 — 끔';
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      else { try { process.kill(-c.pid, 'SIGKILL'); } catch { try { c.kill('SIGKILL'); } catch { /* 이미 끝남 */ } } }
    }, 시간ms);
    const 끝 = (code) => { if (끝남) return; 끝남 = true; clearTimeout(타이머); resolve({ code, out, err, 초: Math.round((Date.now() - 시작) / 1000) }); };
    c.on('error', (e) => { err += `\n${e.message}`; 끝(127); });
    c.on('close', (code) => 끝(code ?? 1));
    c.stdin.on('error', () => { /* 읽기 전에 끝난 자식 — 끝 코드로 알린다 */ });
    if (입력) c.stdin.end(입력); else c.stdin.end();
  });
}

function 깨끗한환경() {
  const env = { ...process.env };
  for (const k of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_APPLICATION_CREDENTIALS', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  return env;
}

/** 조사관을 부른다 → { 답글, 초 } 또는 { 막힘: '한도' | '로그인' | '설치' | '실패', 까닭, 초 } */
async function 부르기(누가, 글내용, 시간ms) {
  // Codex에는 정션을 거치지 않은 실제 경로를 준다(현장 노트 AI_CLI 「먼저 볼 것」)
  const 방 = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), `synk-oss-${누가}-`)));
  const env = 깨끗한환경();
  try {
    let r, 답글 = '';
    if (누가 === 'sol') {
      const 답파일 = path.join(방, '답.txt');
      r = await 돌리기(process.execPath, [path.join(뿌리, 'tools', 'codex계정.js'), 'exec', '--skip-git-repo-check', '-C', 방, '-s', 'read-only',
        '-m', 조사관들.sol.모델, '-c', `model_reasoning_effort="${조사관들.sol.추론}"`, '-c', 'web_search="live"', '-o', 답파일, '-'],
      { 입력: 글내용, cwd: 방, env, 시간ms });
      if (r.code === 3) return { 막힘: '한도', 까닭: 'Codex 계정이 모두 막힘(codex계정.js 종료 3)', 초: r.초 };
      답글 = fs.existsSync(답파일) ? fs.readFileSync(답파일, 'utf8') : '';
    } else if (누가 === 'carbon') {
      const exe = process.env.SYNK_AGY_BIN || [path.join(os.homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.exe')].find((p) => fs.existsSync(p)) || 'agy';
      const 초 = Math.max(60, Math.floor(시간ms / 1000) - 30);
      r = await 돌리기(exe, ['-p', 글내용, '--model', 조사관들.carbon.모델, '--sandbox', '--disable-slash-commands', '--output-format', 'json', '--print-timeout', `${초}s`],
        { cwd: 방, env: { ...env, AGY_CLI_DISABLE_AUTO_UPDATE: 'true' }, 시간ms });
      let j = null;
      try { j = JSON.parse(r.out.trim().split(/\r?\n/).filter(Boolean).pop() || ''); } catch { /* 아래에서 실패로 */ }
      if (j && /SUCCESS/i.test(j.status || '')) 답글 = String(j.response || '');
      else if (j) r.err += `\n${JSON.stringify(j).slice(0, 400)}`;
      // 머리 없는 실행에서 허용 밖 도구(파일 읽기 등)를 고르면 SUCCESS인데 답이 비어 온다(현장 노트 AI_CLI)
      const 거절 = (Array.isArray(j?.denied_actions) ? j.denied_actions : []).map((x) => 글(x?.action, 40)).filter(Boolean);
      if (!답글.trim() && 거절.length) return { 막힘: '실패', 까닭: `허용되지 않은 도구를 골라 답 없이 끝났다: ${[...new Set(거절)].join(', ')}`, 초: r.초 };
    } else throw new Error(`모르는 조사관: ${누가}`);
    if (답글.trim()) return { 답글, 초: r.초 };
    const 말 = `${r.err}\n${r.out.slice(-2000)}`;
    if (r.code === 127) return { 막힘: '설치', 까닭: 글(말, 200), 초: r.초 };
    if (한도말.test(말)) return { 막힘: '한도', 까닭: 글(말.match(new RegExp(`.{0,80}(${한도말.source}).{0,80}`, 'i'))?.[0] || 말, 200), 초: r.초 };
    if (로그인말.test(말)) return { 막힘: '로그인', 까닭: 글(말, 200), 초: r.초 };
    return { 막힘: '실패', 까닭: 글(/시간 넘김/.test(말) ? '시간 넘김' : 말.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || `종료 ${r.code}`, 200), 초: r.초 };
  } finally {
    try { fs.rmSync(방, { recursive: true, force: true }); } catch { /* 남겨도 된다 */ }
  }
}

/* ── 3. 보고 ─────────────────────────────────────────────── */

/** 두 조사관의 고른 답을 합친다. 뜨는 것은 차례 점수(1등 10점)의 합, 쓸 만한 것은 함께 고른 것이 먼저다. */
function 합치기(답들, 후보목록) {
  const 자리 = new Map(후보목록.map((c, i) => [c.id, i]));
  const 앞자리 = (a, b) => (자리.get(a.id) ?? 9999) - (자리.get(b.id) ?? 9999);
  const 뜸 = new Map(), 맞 = new Map(), 밖 = new Map();
  for (const [누가, 답] of Object.entries(답들)) {
    if (!답) continue;
    답.hot.forEach((h, i) => {
      const 앞 = 뜸.get(h.id) || { id: h.id, 점: 0, 고른: [], 말: null, 말자리: 99 };
      앞.점 += 10 - i; 앞.고른.push(누가);
      if (i < 앞.말자리) { 앞.말 = { what: h.what, why: h.why, 누가 }; 앞.말자리 = i; }
      뜸.set(h.id, 앞);
    });
    답.fit.forEach((f, i) => {
      const 앞 = 맞.get(f.id) || { id: f.id, 점: 0, 의견: [] };
      앞.점 += 8 - i; 앞.의견.push({ 누가, ...f });
      맞.set(f.id, 앞);
    });
    for (const e of 답.extra) {
      const 앞 = 밖.get(e.id) || { id: e.id, url: e.url, 의견: [] };
      앞.의견.push({ 누가, what: e.what, whyUs: e.whyUs });
      밖.set(e.id, 앞);
    }
  }
  return {
    hot: [...뜸.values()].sort((a, b) => b.점 - a.점 || 앞자리(a, b)).slice(0, 10).map(({ 말자리, ...x }) => x),
    fit: [...맞.values()].sort((a, b) => b.의견.length - a.의견.length || b.점 - a.점 || 앞자리(a, b)),
    extra: [...밖.values()],
  };
}

/** 보고서에 쓰는 「지금」 한 줄 — 모으기가 읽은 숫자만 쓴다. 만든 지 30일이 안 된 저장소는 그 날수를 적는다(갑자기 뜬 새 저장소는 별을 부풀렸을 수 있다). */
function 지금줄(c, 오늘 = '') {
  if (!c) return '';
  const 날수 = 오늘 && c.만든날 ? Math.round((Date.parse(오늘) - Date.parse(c.만든날)) / 86400e3) : -1;
  if (c.곳 === 'GitHub') return [`별 ${천(c.별)}`, c.오름주 ? `이번 주 +${천(c.오름주)}` : '', c.오름일 ? `오늘 +${천(c.오름일)}` : '', c.올린날 ? `마지막 올림 ${c.올린날}` : '', 날수 >= 0 && 날수 <= 30 ? `만든 지 ${날수}일` : ''].filter(Boolean).join(' · ');
  if (c.곳 === '허깅페이스 모델') return [`좋아요 ${천(c.좋아요)}`, `내려받기 ${천(c.내려받기)}`, c.만든날 ? `만든 날 ${c.만든날}` : ''].filter(Boolean).join(' · ');
  return [`좋아요 ${천(c.좋아요)}`, c.만든날 ? `만든 날 ${c.만든날}` : ''].filter(Boolean).join(' · ');
}
const 표칸 = (s) => String(s || '').replace(/\|/g, '/').replace(/\r?\n/g, ' ');
const 이름들 = (키들) => 키들.map((k) => 조사관들[k]?.이름 || k).join(' · ');

/** 보고서 글(마크다운). 첫 문장이 결론이다. */
function 보고글({ 날짜, 합침, 후보목록, 조사, 못받음 = [], 처음본 = new Set(), 뺀것 = [] }) {
  const 맵 = new Map(후보목록.map((c) => [c.id, c]));
  const 답한 = Object.keys(조사).filter((k) => 조사[k]?.결과 === '받음');
  const 못한 = Object.keys(조사).filter((k) => 조사[k] && 조사[k].결과 !== '받음');
  const 함께 = 합침.fit.filter((f) => f.의견.length > 1).length;
  const 줄 = [`# 허깅페이스 · GitHub 조사 — ${날짜}`, ''];
  if (!답한.length) 줄.push('조사관이 답하지 못해 추천이 없습니다. 아래는 모은 후보의 수와 까닭입니다.');
  else if (!합침.fit.length) 줄.push('이번에는 우리 일에 쓸 만한 것이 없습니다. 지금 뜨는 열 가지만 아래에 있습니다.');
  else 줄.push(`우리 일에 쓸 만한 것은 ${합침.fit.length}개입니다.${답한.length > 1 ? ` 두 조사관이 함께 고른 것은 ${함께}개입니다.` : ` ${이름들(답한)} 혼자 골랐습니다.`}`);
  줄.push('');
  const 곳수 = (곳) => 후보목록.filter((c) => c.곳 === 곳).length;
  줄.push(`후보 ${후보목록.length}개를 보았습니다. GitHub ${곳수('GitHub')}개, 허깅페이스 모델 ${곳수('허깅페이스 모델')}개, Space ${곳수('허깅페이스 Space')}개입니다.`);
  if (뺀것.length) {
    const 갈래 = (말) => 뺀것.filter((x) => x.까닭.startsWith(말)).length;
    줄.push(`모으면서 ${뺀것.length}개를 걸렀습니다. 같은 것을 베낀 무리 ${갈래('복제 무리')}개, 해로운 낱말이 든 것 ${갈래('거름 낱말')}개, 갓 만든 빈 계정 무리 ${갈래('갓 만든')}개입니다.`);
  }
  줄.push(`조사관은 ${Object.keys(조사).filter((k) => 조사[k]).map((k) => `${조사관들[k].이름}(${조사[k].결과}${조사[k].걸린초 ? `, ${Math.round(조사[k].걸린초 / 60)}분` : ''})`).join(', ')}입니다. 숫자와 라이선스는 조사관의 말이 아니라 두 곳에서 직접 읽은 값입니다.`);
  for (const k of 못한) 줄.push(`${조사관들[k].이름}의 답은 받지 못했습니다. 까닭은 「${조사[k].까닭 || 조사[k].결과}」입니다.`);
  const 인용 = 합침.fit.flatMap((f) => f.의견.filter((o) => o.evidence.quote).map((o) => o.evidence.확인));
  const 세기 = (v) => 인용.filter((x) => x === v).length;
  if (인용.some((v) => v === true || v === false)) 줄.push(`조사관이 든 인용 ${인용.length}개 가운데 ${세기(true)}개를 README에서 그대로 찾았습니다.${세기(false) ? ` ${세기(false)}개는 찾지 못했습니다.` : ''}${인용.length - 세기(true) - 세기(false) ? ` ${인용.length - 세기(true) - 세기(false)}개는 README를 받지 못해 견주지 못했습니다.` : ''}`);
  줄.push('', '## 우리가 쓸 만한 것', '');
  if (!합침.fit.length) 줄.push('없습니다.', '');
  합침.fit.forEach((f, i) => {
    const c = 맵.get(f.id);
    const [첫, ...나머지] = f.의견;
    줄.push(`### ${i + 1}. [${c?.이름 || f.id}](${c?.주소 || ''}) · ${c?.곳 || ''}${f.의견.length > 1 ? ' · 둘 다 추천' : ` · ${이름들([첫.누가])} 추천`}${처음본.has(f.id) ? ' · 처음 봄' : ''}`, '');
    줄.push(`- 어디에: ${첫.where}`);
    줄.push(`- 어떻게: ${첫.how}`);
    if (첫.gain) 줄.push(`- 얻는 것: ${첫.gain}`);
    const 드는일 = f.의견.filter((o) => o.effort).map((o) => `${이름들([o.누가])} 「${o.effort}」`);
    if (드는일.length) 줄.push(`- 드는 일: ${[...new Set(f.의견.map((o) => o.effort).filter(Boolean))].length === 1 ? f.의견.find((o) => o.effort).effort : 드는일.join(', ')}`);
    const 걸림 = [...new Set(f.의견.flatMap((o) => o.risks))];
    if (걸림.length) 줄.push(`- 걸리는 것: ${걸림.join(' / ')}`);
    줄.push(`- 라이선스: ${c?.라이선스 ? `${c.라이선스}(${c.곳 === 'GitHub' ? 'GitHub' : '허깅페이스'}에 적힌 값)` : '두 곳에 적힌 값이 없습니다'}${첫.license ? `. 조사관(${이름들([첫.누가])})이 본 것: ${첫.license}` : ''}`);
    줄.push(`- 지금: ${지금줄(c, 날짜)}`);
    for (const o of f.의견) if (o.evidence.url) 줄.push(`- 확인한 곳(${이름들([o.누가])}): <${o.evidence.url}>${o.evidence.quote ? ` 「${o.evidence.quote}」` : ''}${o.evidence.확인 === true ? ' README에 이 구절이 있다.' : o.evidence.확인 === false ? ' README에서 이 구절을 찾지 못했다.' : ''}`);
    for (const o of 나머지) 줄.push(`- ${이름들([o.누가])}의 생각: ${[o.where, o.how].filter(Boolean).map((s) => (/[.!?。]$/.test(s) ? s : `${s}.`)).join(' ')}`);
    줄.push('');
  });
  줄.push('## 지금 뜨는 열 가지', '');
  if (!합침.hot.length) 줄.push('없습니다.', '');
  else {
    줄.push('| | 이름 | 무엇인가 | 왜 뜨나 | 지금 | 고른 조사관 |', '|---|---|---|---|---|---|');
    합침.hot.forEach((h, i) => {
      const c = 맵.get(h.id);
      줄.push(`| ${i + 1} | [${표칸(c?.이름 || h.id)}](${c?.주소 || ''}) | ${표칸(h.말?.what)} | ${표칸(h.말?.why)} | ${표칸(지금줄(c, 날짜))} | ${이름들(h.고른)} |`);
    });
    줄.push('');
  }
  if (합침.extra.length) {
    줄.push('## 후보에 없었지만 조사관이 알린 것', '');
    for (const e of 합침.extra) 줄.push(`- [${e.이름 || e.id}](${e.url})${e.지금 ? ` (${e.지금})` : ''}: ${e.의견.map((o) => `${이름들([o.누가])} — ${[o.what, o.whyUs].filter(Boolean).join(' ')}`).join(' / ')}`);
    줄.push('');
  }
  const 못연 = [...new Set(Object.values(조사).flatMap((x) => x?.못연곳 || []))];
  if (못받음.length || 못연.length) {
    줄.push('## 보지 못한 것', '');
    for (const x of 못받음) 줄.push(`- 모으지 못함: ${x}`);
    for (const x of 못연.slice(0, 8)) 줄.push(`- 조사관이 열지 못함: ${x}`);
    if (못연.length > 8) 줄.push(`- 조사관이 열지 못한 곳이 ${못연.length - 8}곳 더 있다. 답 파일에 모두 있다.`);
    줄.push('');
  }
  return 줄.join('\n');
}

/* ── 파일과 명령 ─────────────────────────────────────────── */

const 날폴더 = (o) => path.join(o.보관함, o.날짜);
const 읽기 = (파일) => { try { return JSON.parse(fs.readFileSync(파일, 'utf8')); } catch { return null; } };
function 쓰기(파일, 값) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.tmp`;
  fs.writeFileSync(임시, typeof 값 === 'string' ? 값 : JSON.stringify(값, null, 1));
  fs.renameSync(임시, 파일);
}
const 본것읽기 = (o) => 읽기(path.join(o.보관함, '본것.json')) || {};
const 시험자료이름 = path.join('시험자료', 'oss-filter-fixture.json');
/** 임시 파일을 새로 만들어(wx) 쓰고 이름을 바꾼다. 임시 자리에 무엇이 있으면(링크 포함) 따라가지 않고 멈춘다(GPT 4차 GA5) */
function 새로쓰기(파일, 값) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.${Date.now()}.tmp`;
  const fd = fs.openSync(임시, 'wx', 0o600);
  try { fs.writeFileSync(fd, JSON.stringify(값, null, 1)); } finally { fs.closeSync(fd); }
  fs.renameSync(임시, 파일);
}
/** 시험 자료를 쓰는 단 하나의 자리. 폴더나 파일이 링크(정션)면 거절한다(Fable 설계 검토 C) */
function 시험자료자리(보관함) {
  const 폴더 = path.join(보관함, '시험자료'), 파일 = path.join(보관함, 시험자료이름);
  for (const p of [보관함, 폴더, 파일]) {
    let st = null;
    try { st = fs.lstatSync(p); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (st && st.isSymbolicLink()) throw new Error(`시험 자료 자리가 링크라 쓰지 않는다: ${p}`);
    if (st && p === 파일 && !st.isFile()) throw new Error(`시험 자료 자리가 파일이 아니다: ${p}`);
  }
  return 파일;
}

/** 거르기 전 후보와 계정 답 → 주인 이름을 o001 꼴로 가린 시험 자료. 같은 주인은 같은 이름이 되어 거름 결과가 그대로다.
 *  남의 계정 이름과 팔로워 수를 공개 저장소에 올리지 않으려는 것이다. 설명 글 속 계정 주소 · 이름도 가린다.
 *  가린 자료에서는 주인 이름에 든 거름 낱말이 사라져 거름 결과가 원본과 다를 수 있다. 시험은 두 도구에 같은 가린 자료를 넣어 견준다. */
function 시험자료(모은, 계정, 지금) {
  const 가림 = new Map();
  const 가린 = (주인) => { if (!가림.has(주인)) 가림.set(주인, `o${String(가림.size + 1).padStart(3, '0')}`); return 가림.get(주인); };
  const 이름바꿈 = (이름) => (typeof 이름 === 'string' && 이름.includes('/') ? `${가린(이름.split('/')[0])}/${이름.split('/').slice(1).join('/')}` : 이름);
  const 후보 = 모은.map((c) => {
    const 새 = { ...c, 이름: 이름바꿈(c.이름) };
    새.id = c.id.replace(/^(gh:|hf:model:|hf:space:)(.*)$/, (_, 앞, 뒤) => 앞 + 이름바꿈(뒤));
    새.주소 = c.주소.replace(c.이름, 새.이름);
    if (c.바탕) 새.바탕 = 이름바꿈(c.바탕);
    if (Array.isArray(c.바탕들)) 새.바탕들 = c.바탕들.map(이름바꿈);
    return 새;
  });
  // 주제 칸에 주인 이름을 그대로 단 저장소가 있다(11-30 「obra」). 이름을 다 모은 뒤 같은 낱말을 가린다
  const 작은 = new Map([...가림].map(([k, v]) => [k.toLowerCase(), v]));
  for (const c of 후보) if (Array.isArray(c.주제)) c.주제 = c.주제.map((t) => 작은.get(String(t).toLowerCase()) || t);
  // 설명 글 속 계정 주소와 이름(「https://github.com/주인」 · 「@주인」)도 가린다(GPT 검수 GB2). 낱말 경계에서만 바꾼다
  const 틀 = (k) => new RegExp(`(^|[^A-Za-z0-9_.-])(@?)${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_-])`, 'gi');
  const 바꿀것 = [...가림].filter(([k]) => k.length >= 3).sort((a, b) => b[0].length - a[0].length).map(([k, v]) => [틀(k), v]);
  for (const c of 후보) if (typeof c.설명 === 'string') for (const [re, v] of 바꿀것) c.설명 = c.설명.replace(re, (_, 앞, 골뱅이) => 앞 + 골뱅이 + v);
  // 두 글자 이하 이름은 낱말로 바꾸면 보통 말까지 바뀐다. 주소 뒤와 @ 뒤에서만 가린다(GPT 다시 검수 GA17)
  for (const [k, v] of [...가림].filter(([k]) => k.length < 3)) {
    const 짧은틀 = new RegExp(`((?:github\\.com|huggingface\\.co)/|@)${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_-])`, 'gi');
    for (const c of 후보) if (typeof c.설명 === 'string') c.설명 = c.설명.replace(짧은틀, (_, 앞) => 앞 + v);
  }
  const 계정들 = Object.fromEntries(Object.entries(계정 || {}).map(([k, v]) => [가린(k), v]));
  return { v: 1, 때: new Date(지금).toISOString(), 설명: '오픈소스조사.js 모으기 --시험자료로 뜬 거르기 전 후보와 GitHub 계정 답. 주인 이름은 가렸다.', 후보, 계정: 계정들 };
}

async function 명령_모으기(o) {
  const 지금 = Date.now();
  const { 후보, 못받음, 뺀것, 모은, 계정 } = await 모으기({ 지금 });
  if (o.시험자료) {
    // 정한 자리 하나에만 쓴다. 본것.json과 날짜 폴더는 그 자리가 아니다(GPT 검수 GB1 · 다시 검수 GA16 · 3차 GA1 · GA13)
    const 자리 = 시험자료자리(o.보관함);
    새로쓰기(자리, 시험자료(모은, 계정, 지금)); console.log(`시험 자료: ${자리}`);
  }
  const 본것 = 본것읽기(o);
  for (const c of 후보) {
    if (!본것[c.id]) 본것[c.id] = { 처음: o.날짜 };
    본것[c.id].마지막 = o.날짜;
  }
  쓰기(path.join(날폴더(o), '후보.json'), { 때: new Date(지금).toISOString(), 후보, 못받음, 뺀것 });
  쓰기(path.join(o.보관함, '본것.json'), 본것);
  const 처음 = 후보.filter((c) => 본것[c.id].처음 === o.날짜).length;
  console.log(`모으기: 후보 ${후보.length}개(처음 본 것 ${처음}개)${뺀것.length ? ` · 거른 것 ${뺀것.length}` : ''}${못받음.length ? ` · 못 받음 ${못받음.length}` : ''}`);
  for (const x of 못받음) console.log(`  못 받음 — ${x}`);
  return { 후보, 못받음, 뺀것 };
}

/** 워크스페이스 「오픈소스」 칸에서 사람이 「안 씀」으로 고른 것(워크스페이스올리기.js가 받아 적은 판단). 다시 추천하지 않는다(12-01). */
function 안씀목록(o) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(o.보관함, '워크스페이스판단.json'), 'utf8'));
    return new Set((j?.opensource?.판단 || []).filter((d) => d?.status === '안 씀').map((d) => String(d.id)));
  } catch { return new Set(); }
}

function 추천한것(o) {
  return Object.entries(본것읽기(o)).filter(([, v]) => Array.isArray(v.추천) && v.추천.some((d) => d < o.날짜)).map(([id]) => id);
}

/** 조사관 한 명. → { 결과: '받음' | '못 부름' | '꼴 아님', … } 를 답 파일에 쓰고 돌려준다. */
async function 명령_조사(o, 누가) {
  const 답파일 = path.join(날폴더(o), `답_${누가}.json`);
  const 앞 = 읽기(답파일);
  if (앞?.결과 === '받음' && !o.다시 && !o.답) { console.log(`${조사관들[누가].이름}: 오늘 답을 이미 받음(다시 부르려면 --다시)`); return 앞; }
  const 모은 = 읽기(path.join(날폴더(o), '후보.json')) || { 후보: (await 명령_모으기(o)).후보 };
  const 맵 = new Map(모은.후보.map((c) => [c.id, c]));
  const 뺄것 = 안씀목록(o);
  const { 글: 요청, 실은후보 } = 지시문(모은.후보.filter((c) => !뺄것.has(c.id)), { 추천한것: 추천한것(o) });
  if (o.지시문만) { process.stdout.write(요청); return { 결과: '지시문만' }; }
  const 기록 = { 누가, 때: new Date().toISOString(), 실은후보, 지시문길이: 요청.length };
  let 답글 = '';
  if (o.답) 답글 = fs.readFileSync(o.답, 'utf8');
  else {
    const r = await 부르기(누가, 요청, o.시간분 * 60_000);
    기록.걸린초 = r.초 || 0;
    if (r.막힘) {
      const 결과 = { ...기록, 결과: '못 부름', 막힘: r.막힘, 까닭: `${r.막힘}: ${r.까닭}` };
      쓰기(답파일, 결과);
      console.log(`${조사관들[누가].이름}: 못 부름(${r.막힘}) — ${r.까닭}`);
      return 결과;
    }
    답글 = r.답글;
  }
  const 고른답 = 답고르기(JSON꺼내기(답글), 맵);
  const 결과 = 고른답
    ? { ...기록, 결과: '받음', 뜸: 고른답.hot.length, 맞음: 고른답.fit.length, 밖: 고른답.extra.length, 버림: 고른답.버림, 못연곳: 고른답.못연곳, 고른답, 답글 }
    : { ...기록, 결과: '꼴 아님', 까닭: '답이 정한 JSON 꼴이 아니다', 답글 };
  쓰기(답파일, 결과);
  console.log(고른답
    ? `${조사관들[누가].이름}: 뜨는 것 ${결과.뜸} · 쓸 만한 것 ${결과.맞음} · 후보 밖 ${결과.밖}${결과.버림.length ? ` · 버림 ${결과.버림.length}` : ''}${기록.걸린초 ? ` · ${Math.round(기록.걸린초 / 60)}분` : ''}`
    : `${조사관들[누가].이름}: 답이 JSON 꼴이 아님 — ${답파일}`);
  return 결과;
}

/** 후보 밖 주소가 실제로 있는지 두 곳에 물어 이름과 숫자를 붙인다. 없는 것은 뺀다. */
async function 밖확인(extra, { 받 = 받기, 머리 = 깃허브머리 } = {}) {
  const out = [];
  for (const e of extra) {
    try {
      if (e.id.startsWith('gh:')) {
        const r = await 받(`https://api.github.com/repos/${e.id.slice(3)}`, { 머리: 머리() });
        const c = { 곳: 'GitHub', ...깃허브칸(r) };
        out.push({ ...e, 이름: r.full_name, url: r.html_url, 지금: [지금줄(c), c.라이선스].filter(Boolean).join(' · ') });
      } else {
        const 공간 = e.id.startsWith('hf:space:');
        const 이름 = e.id.replace(/^hf:(?:model|space):/, '');
        const r = await 받(`https://huggingface.co/api/${공간 ? 'spaces' : 'models'}/${이름}`);
        out.push({ ...e, 이름: r.id, 지금: `좋아요 ${천(Number(r.likes) || 0)}` });
      }
    } catch { /* 없는 주소 — 뺀다 */ }
  }
  return out;
}

/** 견주기 전에 글을 고르게 한다 — 마크다운 기호 · 태그 · 줄바꿈 · 대소문자 차이를 없앤다. */
const 고르게 = (s) => 엔티티(String(s || '').replace(/<[^>]*>/g, ' ')).toLowerCase().replace(/[`*_~>#[\]()|]/g, ' ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();

/** 저장소 · 모델 · Space의 README 원문. 다른 주소는 null. */
async function 원문받기(url, { 받 = 받기, 머리 = 깃허브머리 } = {}) {
  const id = 주소에서id(url);
  if (id.startsWith('gh:')) return 받(`https://api.github.com/repos/${id.slice(3)}/readme`, { 머리: { ...머리(), accept: 'application/vnd.github.raw+json' }, 글로: true });
  if (id.startsWith('hf:space:')) return 받(`https://huggingface.co/spaces/${id.slice(9)}/raw/main/README.md`, { 글로: true });
  if (id.startsWith('hf:model:')) return 받(`https://huggingface.co/${id.slice(9)}/raw/main/README.md`, { 글로: true });
  return null;
}

/** 조사관이 든 인용이 그 README에 실제로 있는지 본다. evidence.확인 = true 있음 · false 없음 · null 견주지 못함(인용 없음 · 원문을 못 받음). */
async function 인용대조(fit, 옵션 = {}) {
  const 기억 = new Map();
  for (const f of fit) for (const o of f.의견) {
    o.evidence.확인 = null;
    const 열쇠 = o.evidence.quote ? 주소에서id(o.evidence.url) : '';
    if (!열쇠) continue;
    if (!기억.has(열쇠)) 기억.set(열쇠, await 원문받기(o.evidence.url, 옵션).then((t) => (t == null ? null : 고르게(t)), () => null));
    const 원문 = 기억.get(열쇠);
    if (원문 != null) o.evidence.확인 = 원문.includes(고르게(o.evidence.quote));
  }
  return fit;
}

async function 명령_보고(o) {
  const 모은 = 읽기(path.join(날폴더(o), '후보.json'));
  if (!모은) throw new Error(`후보가 없다 — 먼저 모으기: ${날폴더(o)}`);
  const 조사 = Object.fromEntries(Object.keys(조사관들).map((k) => [k, 읽기(path.join(날폴더(o), `답_${k}.json`))]));
  const 답들 = Object.fromEntries(Object.entries(조사).map(([k, v]) => [k, v?.결과 === '받음' ? v.고른답 : null]));
  const 합침 = 합치기(답들, 모은.후보);
  const 뺄것 = 안씀목록(o);
  합침.fit = 합침.fit.filter((f) => !뺄것.has(f.id));
  합침.extra = await 밖확인(합침.extra);
  await 인용대조(합침.fit);
  const 본것 = 본것읽기(o);
  const 처음본 = new Set(모은.후보.filter((c) => 본것[c.id]?.처음 === o.날짜).map((c) => c.id));
  for (const f of 합침.fit) {
    본것[f.id] = 본것[f.id] || { 처음: o.날짜, 마지막: o.날짜 };
    본것[f.id].추천 = [...new Set([...(본것[f.id].추천 || []), o.날짜])];
  }
  const 보고파일 = path.join(날폴더(o), '보고.md');
  쓰기(보고파일, 보고글({ 날짜: o.날짜, 합침, 후보목록: 모은.후보, 조사, 못받음: 모은.못받음 || [], 처음본, 뺀것: 모은.뺀것 || [] }));
  쓰기(path.join(날폴더(o), '합침.json'), 합침);
  쓰기(path.join(o.보관함, '본것.json'), 본것);
  const 답한 = Object.values(조사).filter((v) => v?.결과 === '받음').length;
  console.log(`보고: 쓸 만한 것 ${합침.fit.length} · 뜨는 것 ${합침.hot.length} · 후보 밖 ${합침.extra.length} — ${보고파일}`);
  return { 보고파일, 답한, 합침, 조사 };
}

/** 텔레그램 한 통에 실을 글. 첫 줄이 결론이고, 쓸 만한 것 다섯까지와 보고서 자리를 싣는다. */
function 알림글({ 날짜, 합침, 후보목록, 조사, 보고파일 }) {
  const 맵 = new Map(후보목록.map((c) => [c.id, c]));
  const 답한 = Object.keys(조사).filter((k) => 조사[k]?.결과 === '받음');
  const 함께 = 합침.fit.filter((f) => f.의견.length > 1).length;
  const 줄 = [`[허깅페이스 · GitHub 조사 ${날짜.slice(5)}] 우리 일에 쓸 만한 것은 ${합침.fit.length}개입니다.${답한.length > 1 ? ` 두 조사관이 함께 고른 것은 ${함께}개입니다.` : ` ${이름들(답한)} 혼자 골랐습니다.`}`, ''];
  합침.fit.slice(0, 5).forEach((f, i) => 줄.push(`${i + 1}. ${맵.get(f.id)?.이름 || f.id}: ${f.의견[0].where}`));
  if (합침.fit.length > 5) 줄.push(`그 밖에 ${합침.fit.length - 5}개가 더 있습니다.`);
  줄.push('', `보고서: ${보고파일}`);
  return 줄.join('\n');
}

/** 쓸 만한 것이 있을 때만, 그날 한 번만 유호님 개인 대화로 보낸다(tools/lib/헤르메스보내기.js). → '보냄' | '보낼 것 없음' | '이미 보냄' | '못 보냄: …' */
function 알리기(o, r, 모은) {
  if (!r.합침.fit.length) return '보낼 것 없음';
  const 표식 = path.join(날폴더(o), '알림보냄.json');
  if (fs.existsSync(표식)) return '이미 보냄';
  const 글파일 = path.join(날폴더(o), '알림글.txt');
  쓰기(글파일, 알림글({ 날짜: o.날짜, 합침: r.합침, 후보목록: 모은.후보, 조사: r.조사, 보고파일: r.보고파일 }));
  const s = spawnSync(process.execPath, [path.join(뿌리, 'tools', 'lib', '헤르메스보내기.js'), '--파일', 글파일], { encoding: 'utf8', windowsHide: true, timeout: 240_000 });
  let j = null;
  try { j = JSON.parse(String(s.stdout || '').trim().split(/\r?\n/).filter(Boolean).pop() || ''); } catch { /* 아래에서 못 보냄으로 */ }
  if (j?.ok) { 쓰기(표식, { 때: new Date().toISOString(), note: j.note || '' }); return '보냄'; }
  return `못 보냄: ${글(String(j?.error || s.error?.message || s.stderr || `종료 ${s.status}`), 160)}`;
}

/** 워크스페이스 「수집 → 오픈소스」 칸 올리기. 실패해도 던지지 않는다 → { ok, 글 } */
async function 워크스페이스올리기(o, 모듈 = null) {
  try {
    const 올 = 모듈 || require('./워크스페이스올리기.js');
    const { rows } = 올.오픈소스판(o.보관함, { 오늘: o.날짜 });
    const 답 = await 올.올리기('opensource', rows);
    올.판단쓰기(o.보관함, 'opensource', 답.decisions);
    const 줄 = `워크스페이스: 오픈소스 줄 ${rows.length} · ${답.changed ? '바뀜' : '같음'} · 판단 ${(답.decisions || []).length}`;
    console.log(줄);
    return { ok: true, 글: 줄 };
  } catch (e) {
    const 줄 = `워크스페이스: 올리지 못함 — ${글(e.message, 200)}`;
    console.log(줄);
    return { ok: false, 글: 줄 };
  }
}

/** 올리기: 이미 만든 보고(합침.json · 보고.md)로 워크스페이스와 알림만 한다. AI를 부르지 않는다. */
async function 명령_올리기(o, 딸린 = {}) {
  // 할 일(--워크스페이스 · --알림)이 하나도 없으면 아무것도 안 하고 「됨」으로 끝내지 않는다 — 인자 오류 2(GPT GB13).
  if (!o.워크스페이스 && !o.알림) {
    console.error('올리기에는 --워크스페이스나 --알림 가운데 하나 이상이 필요하다(둘 다 없으면 할 일이 없다).');
    console.log(JSON.stringify({ 때: new Date().toISOString(), 날짜: o.날짜, 명령: '올리기', 결과: '오류', 까닭: '--워크스페이스 · --알림 없음' }));
    return 2;
  }
  const 합침 = 읽기(path.join(날폴더(o), '합침.json'));
  const 보고파일 = path.join(날폴더(o), '보고.md');
  const 요약 = { 때: new Date().toISOString(), 날짜: o.날짜, 명령: '올리기' };
  if (!합침 || !Array.isArray(합침.fit) || !fs.existsSync(보고파일)) {
    console.log(JSON.stringify({ ...요약, 결과: '오류', 까닭: `보고가 없다 — 먼저 보고: ${날폴더(o)}` }));
    return 2;
  }
  합침.hot = Array.isArray(합침.hot) ? 합침.hot : [];
  const 조사 = Object.fromEntries(Object.keys(조사관들).map((k) => [k, 읽기(path.join(날폴더(o), `답_${k}.json`))]));
  const 모은 = 읽기(path.join(날폴더(o), '후보.json')) || { 후보: [] };
  const 결과 = {};
  if (o.워크스페이스) 결과.워크스페이스 = (await 워크스페이스올리기(o, 딸린.워크스페이스)).ok ? '올림' : '못 올림';
  if (o.알림) {
    const 알림 = (딸린.알리기 || 알리기)(o, { 합침, 조사, 보고파일 }, 모은);
    console.log(`알림: ${알림}`);
    결과.알림 = 알림;
  }
  const 실패 = 결과.워크스페이스 === '못 올림' || /^못 보냄/.test(결과.알림 || '');
  console.log(JSON.stringify({ ...요약, 결과: 실패 ? '일부 못함' : '됨', ...결과, 쓸만한것: 합침.fit.length, 보고: 보고파일 }));
  return 실패 ? 3 : 0;
}

async function main(argv, 딸린 = {}) {
  const o = 인자(argv);
  const 요약 = { 때: new Date().toISOString(), 날짜: o.날짜 };
  if (o.명령 === '모으기') {
    const r = await 명령_모으기(o);
    console.log(JSON.stringify({ ...요약, 결과: r.후보.length ? '받음' : '오류', 후보: r.후보.length, 못받음: r.못받음.length }));
    return r.후보.length ? 0 : 2;
  }
  if (o.명령 === '조사') {
    const r = await 명령_조사(o, o.누가);
    if (r.결과 === '지시문만') return 0;
    const { 고른답, 답글, ...찍을것 } = r;
    console.log(JSON.stringify({ ...요약, ...찍을것 }));
    return r.결과 === '받음' ? 0 : r.결과 === '꼴 아님' ? 1 : 3;
  }
  if (o.명령 === '전부') {
    if (!읽기(path.join(날폴더(o), '후보.json')) || o.다시) await 명령_모으기(o);
    await Promise.all(Object.keys(조사관들).map((k) => 명령_조사(o, k)));
  }
  if (o.명령 === '올리기') return 명령_올리기(o, 딸린);
  const r = await 명령_보고(o);
  // --워크스페이스: 지난 30일 추천을 워크스페이스 「수집 → 오픈소스」 칸에 올리고, 사람이 남긴 판단을 받아 적는다(12-01).
  // 올리기가 실패해도 조사 결과와 알림은 그대로 둔다.
  if (o.워크스페이스) await 워크스페이스올리기(o, 딸린.워크스페이스);
  if (o.알림) console.log(`알림: ${(딸린.알리기 || 알리기)(o, r, 읽기(path.join(날폴더(o), '후보.json')))}`);
  const 결과들 = Object.fromEntries(Object.entries(r.조사).map(([k, v]) => [k, v?.결과 || '없음']));
  console.log(JSON.stringify({ ...요약, 결과: r.답한 ? '받음' : Object.values(결과들).includes('꼴 아님') ? '꼴 아님' : '못 부름', 조사관: 결과들, 쓸만한것: r.합침.fit.length, 뜨는것: r.합침.hot.length, 보고: r.보고파일 }));
  return r.답한 ? 0 : Object.values(결과들).includes('꼴 아님') ? 1 : 3;
}

if (require.main === module) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); console.log(JSON.stringify({ 결과: '오류', 까닭: 글(e.message, 200) })); process.exitCode = 2; });

module.exports = { main, 명령_올리기, 명령들, 인자, 깃허브뜨는줄, 모으기, 거르기, 시험자료, 시험자료자리, 새로쓰기, 기본보관함, 후보줄, 지시문, JSON꺼내기, 주소에서id, id찾기, 답고르기, 합치기, 보고글, 알림글, 밖확인, 인용대조, 조사관들, 부르기 };
