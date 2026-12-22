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
 *      (Codex 구독, 읽기 전용, 웹 검색 live, 모델과 추론은 tools/수집/모델.js의 SOL — gpt-6.3-astra · high). 유료 API 키는 쓰지 않는다.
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
const agy계정 = require('../lib/agy계정.js');
const 구독 = require('../lib/제미나이구독호출.js');
const { createDeadline } = require('../lib/cortex-common.cjs');

const 여기 = __dirname;
const 뿌리 = path.resolve(여기, '..', '..');
// 수집 모델은 tools/수집/모델.js 한 곳에서 정한다(12-01). 검수 모델(GPT검수)과 독립적으로 수집 모델(tools/수집/모델.js)을 따른다(2026-12-12 gpt-6.3-astra · high).
const 수집모델 = require('./모델.js');
const 조사관들 = Object.freeze({
  carbon: { 이름: '카본', 모델: 수집모델.카본.모델 },
  sol: { 이름: 'GPT', 모델: 수집모델.SOL.모델, 추론: 수집모델.SOL.추론 },
});
/* 기본 조사관 둘 밖의 조사관. 솔리오 워크플로우 지도에서 손님이 그 자리에 Claude 모델을 직접 고른 때만 부른다(GPT 검수 WFCLI-R5 P1-2) */
const 보조조사관 = Object.freeze({ claude: Object.freeze({ 이름: 'Claude', 모델: 'claude-opus-5-6' }) });
/* 아는 조사관 전부(기본 둘 + Claude). 인자 · 보고 · 답 파일은 이 차례로 본다 */
const 모든조사관 = Object.freeze(['carbon', 'sol', 'claude']);
const 조사관이름 = (k) => 조사관들[k]?.이름 || 보조조사관[k]?.이름 || k;
/** 이번 실행에 부를 조사관과 자동으로 더한 Claude의 모델.
 *  명시조사관(--조사관 · 조사 <누가>)을 주면 그대로 부른다. 주지 않으면 SOL · 카본이고, 솔리오 워크플로우 지도의
 *  「오픈소스 수집」(collectOss)에 손님이 Claude 모델을 직접 골랐으면 Claude를 더한다(자동추가 표시와 세션 번호를 함께 둔다).
 *  → { 누가들, 선택모델들 } */
async function 조사관고르기(명시조사관, { 엔드포인트, userData, 설정env } = {}) {
  if (Array.isArray(명시조사관) && 명시조사관.length) return { 누가들: [...new Set(명시조사관)], 선택모델들: {} };
  const 클로드선택 = await 수집모델.노드모델('collectOss', 'claude', { 기본: 보조조사관.claude, 엔드포인트, userData, env: 설정env });
  if (클로드선택.출처 === 'solio') return { 누가들: ['sol', 'carbon', 'claude'], 선택모델들: { claude: { ...클로드선택, 자동추가: true } } };
  return { 누가들: ['sol', 'carbon'], 선택모델들: {} };
}
/* 자동으로 더한 Claude를 띄우기 직전에 다시 읽은 값이 고를 때와 같은 세션 · 같은 모델인지 */
const 자동건너뜀 = Object.freeze({ 건너뜀: true, 까닭: '솔리오 세션이 바뀌어 자동 Claude 호출을 건너뜀', 초: 0 });
const 자동그대로 = (현재, 선택모델) => 현재?.출처 === 'solio' && !!선택모델?.세션ID && 현재.세션ID === 선택모델.세션ID &&
  현재.선택모델ID === 선택모델.선택모델ID && 현재.모델 === 선택모델.모델;
/* Claude CLI 자리. SYNK_CLAUDE_BIN이 없으면 ~/.local/bin의 claude(.exe)를, 그것도 없으면 PATH의 claude를 부른다(WFCLI-R9 P1-5) */
function 클로드실행파일(env = process.env, platform = process.platform, homedir = os.homedir()) {
  if (env.SYNK_CLAUDE_BIN) return env.SYNK_CLAUDE_BIN;
  return [path.join(homedir, '.local', 'bin', platform === 'win32' ? 'claude.exe' : 'claude')].find((p) => fs.existsSync(p)) || 'claude';
}
/* 오늘 받은 답 파일을 다시 써도 되는지. 모델을 적어 둔 답은 이번 모델 · 추론과 똑같을 때만,
   모델을 적지 않은 예전 답은 이번이 기본 모델일 때만 쓴다(솔리오 모델이 배정되었으면 새로 부른다) */
function 답재사용(앞, 쓸것) {
  if (!앞 || !쓸것) return false;
  if (앞.모델 === undefined) return 쓸것.출처 === '기본';
  // 솔리오 출처로 받은 답은 지금도 같은 솔리오 세션일 때만 다시 쓴다. 로그아웃 · 회원 전환 뒤에는 옛 회원의 답을 쓰지 않는다(WFCLI-R9 P0-2)
  if (앞.모델출처 === 'solio' && (쓸것.출처 !== 'solio' || !앞.세션ID || 앞.세션ID !== 쓸것.세션ID)) return false;
  return 앞.모델 === 쓸것.모델 && (앞.추론 || null) === (쓸것.추론 || null);
}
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
  const o = { 명령: '', 누가: '', 조사관: null, 보관함: 기본보관함, 날짜: '', 시간분: 45, 답: '', 지시문만: false, 다시: false, 알림: false, 시험자료: false, 워크스페이스: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const 값 = () => { const v = argv[i + 1]; if (v === undefined || /^--/.test(v)) throw new Error(`${a} 뒤에 값이 없다`); i += 1; return v; };
    if (a === '--보관함') o.보관함 = 값();
    else if (a === '--날짜') o.날짜 = 값();
    else if (a === '--시간분') o.시간분 = Math.max(1, Number(값()) || 45);
    else if (a === '--답') o.답 = 값();
    else if (a === '--조사관') {
      // 쉼표로 여럿: sol · carbon · claude(WFCLI-R6 P1-1)
      const 줄 = [...new Set(값().toLowerCase().split(',').map((x) => x.trim()).filter(Boolean))];
      const 모름 = 줄.filter((x) => !모든조사관.includes(x));
      if (!줄.length || 모름.length) throw new Error(`--조사관은 ${모든조사관.join(' · ')}(쉼표): ${모름.join(', ') || '빈 값'}`);
      o.조사관 = 줄;
    }
    else if (a === '--지시문만') o.지시문만 = true;
    else if (a === '--다시') o.다시 = true;
    else if (a === '--알림') o.알림 = true;
    else if (a === '--워크스페이스') o.워크스페이스 = true;
    // 경로를 받지 않는다. 뒤에 경로가 오면 넘기지 않고 멈춘다(Fable 설계 검토 C)
    else if (a === '--시험자료') { o.시험자료 = true; const v = argv[i + 1]; if (v !== undefined && !/^--/.test(v) && !명령들.includes(v)) throw new Error(`--시험자료는 값을 받지 않는다. 쓰는 자리는 보관함의 ${시험자료이름}이다: ${v}`); }
    else if (!o.명령 && 명령들.includes(a)) o.명령 = a;
    else if (o.명령 === '조사' && !o.누가 && 모든조사관.includes(a)) o.누가 = a;
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (!o.명령) throw new Error('무엇을 할지 적어 주세요: 전부 | 모으기 | 조사 <carbon|sol|claude> | 보고 | 올리기');
  if (o.명령 === '조사' && !o.누가 && !o.조사관) throw new Error(`조사관을 적어 주세요: ${모든조사관.join(' | ')}`);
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

/* 12-16 유호님 「이것도 전부 옮겨」 — 오픈소스 조사의 카본은 Gemini Ultra 웹 카본(tools/lib/카본웹부르기.js, 종류 「글」)이 먼저 받는다.
 * 의뢰 전문은 글 파일로 붙이고 JSON 하나로 받는다. 웹이 던지면(못 보냄 · 늦음 · JSON 아님) 까닭 한 줄을 남기고 agy로 한 번 넘긴다.
 * 웹은 짧은 일도 답이 늦어(12-16 실측) 답분 20 · 제한 35분(tools/lib/카본웹먼저.js)을 두고, 그 최대 시간(73분)을 목록.json 시간분에 더해 두었다. */
const 오픈소스웹지시 = [
  '이 대화는 SYNK 오픈소스 조사 의뢰다. 첨부한 글 파일 「오픈소스의뢰」가 의뢰서 전문이다. 처음부터 끝까지 읽고 그 안의 지시를 그대로 따르라.',
  '의뢰서가 말하는 웹 검색과 웹 쪽 열기는 Google 검색과, 찾은 공식 쪽(README · 모델 카드)을 직접 여는 일이다. 열어서 확인하지 못한 주소는 의뢰서대로 unavailable에 적는다.',
  '의뢰서의 「읽을 파일은 없다」는 이 첨부 글 밖의 파일을 말한다. 답은 의뢰서 「답의 꼴」의 JSON 하나를 아래 꼴대로 담는다.',
].join('\n');

/** 오픈소스 조사의 카본을 웹이 먼저 받을까. 웹통로를 주면(시험) 그대로 쓰고, 실행만 바꿔 끼운 시험은 진짜 웹에 가지 않는다. */
function 오픈소스웹갈까({ 웹통로 = null, 웹묻기 = null, 실행 = 돌리기 } = {}) {
  if (웹통로) return 웹통로 === '웹';
  if (실행 !== 돌리기 && !웹묻기) return false;
  try { return require('../lib/카본웹먼저.js').웹먼저인가(); } catch { return false; } // 서버 · 옛 사본은 agy
}

/** 웹 카본에 한 번 묻는다 → { 답글, 초, 통로: '웹' } 또는 null(웹이 던졌다 — 까닭 한 줄을 남기고 부르는 쪽이 agy로 넘긴다). */
async function 오픈소스웹묻기(글내용, 웹묻기 = null) {
  const 판 = require('../lib/카본웹먼저.js');
  try {
    const 묻기 = 웹묻기 || require('../lib/카본웹부르기.js').카본웹묻기;
    const r = await 묻기({ 지시: 오픈소스웹지시, 글자료: [{ 이름: '오픈소스의뢰', 글: 글내용 }], 받을꼴: 'json', 역할: '기본',
      답분: 판.웹답분(글내용), 제한ms: 판.웹바닥.제한ms, 알리기: (s) => console.error(s) });
    if (!String(r?.text || '').trim()) throw new Error('카본 웹 답이 비었다');
    return { 답글: r.text, 초: r.초 || 0, 통로: '웹' };
  } catch (e) {
    console.error(판.막힘줄(e));
    return null;
  }
}

// CLI의 오류 본문에는 요청문과 계정 정보가 섞일 수 있다. 판정에만 쓰고 결과와 쉼 기록에는 싣지 않는다.
function 카본막힘(종류, 초) {
  const 막힘 = ['한도', '로그인', '설치'].includes(종류) ? 종류 : '실패';
  const 까닭 = { 한도: '구독 사용량 한도에 도달했다', 로그인: '로그인을 확인할 수 없다',
    설치: 'agy 실행 파일을 열 수 없다', 설정: '구독 전용 설정을 확인할 수 없다',
    서버오류: '서버오류로 답을 받지 못했다', 거절: '허용되지 않은 도구를 골라 답 없이 끝났다',
    시간: '시간 넘김', 실패: 'agy에서 답을 받지 못했다' }[종류];
  return { 막힘, 까닭, 초 };
}

function 카본결과(r, 걸린ms) {
  let j;
  try { j = JSON.parse(r.out.trim().split(/\r?\n/).filter(Boolean).pop() || ''); } catch { /* 아래에서 실패로 */ }
  const 답글 = /SUCCESS/i.test(j?.status || '') ? String(j.response || '') : '';
  if (답글.trim()) return { 결과: { 답글, 초: r.초 } };
  const 말 = `${r.err}\n${r.out.slice(-2000)}`;
  if (r.code === 127) return { 결과: 카본막힘('설치', r.초) };
  if (Array.isArray(j?.denied_actions) && j.denied_actions.length) return { 결과: 카본막힘('거절', r.초) };
  if (/시간 넘김|시간 제한\)|print.timeout|deadline exceeded/i.test(말)) return { 결과: 카본막힘('시간', r.초) };
  const 종류 = 한도말.test(말) ? '한도' : 로그인말.test(말) ? '로그인' : 구독.넘길까닭(말);
  const 긴호출 = 종류 === '서버오류' && 걸린ms > 구독.긴호출Ms;
  return { 결과: 카본막힘(종류 || '실패', r.초), 넘김: 긴호출 ? null : 종류 };
}

function 계정점검(계정) {
  if (계정.서버홈) return agy계정.서버홈설정안전(계정).안전 ? null : '설정';
  try { 구독.구독설정확인(agy계정.설정파일(계정)); } catch { return '설정'; }
  if (계정.집 && 계정.확인토큰 !== undefined && agy계정.토큰표(계정) !== 계정.확인토큰 &&
      !agy계정.읽어보기(계정).확인) return '로그인';
  return null;
}

async function 카본호출({ exe, 글내용, 모델, 방, env, 시간ms, 돌림, 시험실행, 세션유효 }) {
  const 가짜 = agy계정.가짜agy(exe);
  const 한번 = async (계정, 제한, 차례) => {
    const 초 = Math.max(60, Math.floor(제한 / 1000) - 30);
    const args = ['-p', 글내용, '--model', 모델, '--sandbox', '--disable-slash-commands',
      '--output-format', 'json', '--print-timeout', `${초}s`];
    const 기록 = 계정?.집 && path.join(방, `agy-${차례}.log`);
    if (기록) args.push('--log-file', 기록);
    const 시작 = performance.now();
    const r = await 돌림(가짜 && !시험실행 ? process.execPath : exe, 가짜 && !시험실행 ? [exe, ...args] : args,
      { cwd: 방, env: { ...agy계정.안전환경(env), ...agy계정.환경(계정), AGY_CLI_DISABLE_AUTO_UPDATE: 'true' }, 시간ms: 제한 });
    const 판정 = 카본결과(r, performance.now() - 시작);
    if (기록 && 판정.결과.답글 && !agy계정.계정맞음(계정, agy계정.로그계정(기록))) {
      return { 결과: 카본막힘('로그인', r.초), 넘김: '로그인' };
    }
    return 판정;
  };

  const 단일 = async () => (await 한번(null, 시간ms, 1)).결과;
  if (시험실행) return 단일();
  const 서버 = agy계정.서버홈있나();
  if (!서버 && (env.SYNK_AGY_SINGLE_ACCOUNT === '1' ||
      (가짜 && !env.SYNK_AGY_ACCOUNTS_DIR && !env.SYNK_AGY_ACCOUNT) ||
      (!env.SYNK_AGY_ACCOUNT && !agy계정.계정들().some(a => a.집)))) return 단일();

  const 기한 = createDeadline(시간ms);
  const 홈들 = agy계정.서버홈목록();
  const 최대 = Math.min(6, Math.max(3, 홈들.length));
  const 제외 = [];
  // 고르기는 불안전한 서버 홈을 /usage 전에 걸러낸다. 이때도 설정 문제로 쉬는 기록을 남긴다.
  if (서버) for (const 홈 of 홈들) {
    if (!agy계정.서버홈설정안전(홈).안전) agy계정.쉬게(홈, '설정');
  }
  let 마지막;
  while (제외.length < 최대) {
    if (마지막 && 기한.remainingMs() < 90_000) break;
    let 계정;
    try { 계정 = agy계정.고르기({ 역할: '기본', 제외 }); }
    catch (e) {
      마지막 ??= 카본막힘(구독.넘길까닭(e) || '로그인', 0);
      break;
    }
    if (계정?.모두바닥) { 마지막 ??= 카본막힘('한도', 0); break; }
    if (!계정 || 제외.includes(agy계정.칸이름(계정))) break;
    if (!(await 세션유효())) return { ...수집모델.세션바뀜, 초: 0 };
    const 문제 = 계정점검(계정);
    const 남은ms = Math.floor(기한.remainingMs());
    if (남은ms <= 0 || (마지막 && 남은ms < 90_000)) break;
    제외.push(agy계정.칸이름(계정));
    const 놓기 = agy계정.부르기시작(계정);
    try {
      const { 결과, 넘김 } = 문제 ? { 결과: 카본막힘(문제, 0), 넘김: 문제 } : await 한번(계정, 남은ms, 제외.length);
      if (결과.답글 && 계정.쉬던) agy계정.쉼풀기(계정);
      if (!넘김) return 결과;
      agy계정.쉬게(계정, 넘김);
      마지막 = 결과;
    } finally { 놓기(); }
    if (계정.까닭 === '지정' || 계정.까닭 === '계정 하나') break;
  }
  마지막 ??= 카본막힘(기한.expired() ? '시간' : '로그인', 0);
  return { ...마지막, 까닭: `${마지막.까닭} (시도한 계정 ${제외.length}개)` };
}

/** 조사관을 부른다 → { 답글, 초, 사용모델, 사용추론, 모델출처 } 또는 { 막힘: '한도' | '로그인' | '설치' | '실패', 까닭, 초, … } 또는 { 건너뜀: true, 까닭, 초: 0 }
 *  노드: 솔리오 워크플로우 지도의 자리(기본 collectOss, 디자인 참고는 collectDesign). 그 자리에 고른 같은 회사 모델이 있으면 그것을 쓴다.
 *  임시 폴더 준비가 끝나고 프로세스를 띄우기 바로 직전에 배정을 다시 읽어 최신 값으로 부른다. 자동으로 더한 Claude(선택모델.자동추가)는
 *  그때 같은 세션 · 같은 모델이 아니면 부르지 않고 건너뛴다. 엔드포인트 · userData · 설정env는 데스크톱 앱 IPC 찾기, 실행은 자식 프로세스 돌리기(시험용) */
async function 부르기(누가, 글내용, 시간ms, { 노드 = 'collectOss', 선택모델, 엔드포인트, userData, 설정env, 실행 = 돌리기, 웹묻기 = null, 웹통로 = null } = {}) {
  const 바탕 = 조사관들[누가] || 보조조사관[누가];
  if (!바탕) throw new Error(`모르는 조사관: ${누가}`);
  let 쓸것 = null, 띄움 = false;
  const 직전 = async () => { 쓸것 = await 수집모델.노드모델(노드, 누가, { 기본: 바탕, 엔드포인트, userData, env: 설정env }); return 쓸것; };
  // 실제로 프로세스를 띄웠을 때만(실행 파일이 없어 127이면 아니다) 쓴 모델 · 출처를 붙인다
  const 붙임 = (결과) => (쓸것 && 띄움 && !결과.건너뜀
    ? { ...결과, 사용모델: 쓸것.모델, 사용추론: 쓸것.추론 || null, 모델출처: 쓸것.출처, ...(쓸것.출처 === 'solio' && 쓸것.세션ID ? { 세션ID: 쓸것.세션ID } : {}) } : 결과);
  const 돌림 = async (...a) => {
    const r = await 실행(...a);
    if (r?.code !== 127) 띄움 = true; // 다음 계정에서 실행 파일을 못 찾아도 이미 실행한 기록은 남긴다.
    return r;
  };
  // Codex에는 정션을 거치지 않은 실제 경로를 준다(현장 노트 AI_CLI 「먼저 볼 것」)
  const 방 = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), `synk-oss-${누가}-`)));
  const env = 깨끗한환경();
  try {
    const 결과 = await (async () => {
    let r, 답글 = '';
    if (누가 === 'claude') {
      const exe = 클로드실행파일();
      // 자동으로 더한 Claude는 띄우기 바로 앞에서 다시 읽은 배정이 고를 때와 같은 세션 · 같은 자리 모델이어야 부른다
      const 현재 = await 직전();
      if (선택모델?.자동추가 === true && !자동그대로(현재, 선택모델)) { 쓸것 = null; return { ...자동건너뜀 }; }
      r = await 돌림(exe, ['-p', '--model', 쓸것.모델, '--allowedTools', 'WebSearch', 'WebFetch',
        '--disallowedTools', 'Bash', 'Edit', 'Write', 'NotebookEdit', 'Task', '--output-format', 'json', '--max-turns', '40',
        '--no-session-persistence'], { 입력: 글내용, cwd: 방, env, 시간ms });
      let j = null;
      try { j = JSON.parse(r.out.trim().split(/\r?\n/).filter(Boolean).pop() || ''); } catch { /* 아래에서 실패로 */ }
      if (j && !j.is_error) 답글 = String(j.result || '');
      else if (j?.result) r.err += `\n${j.result}`;
    } else if (누가 === 'sol') {
      const 답파일 = path.join(방, '답.txt');
      await 직전();
      r = await 돌림(process.execPath, [path.join(뿌리, 'tools', 'codex계정.js'), 'exec', '--skip-git-repo-check', '-C', 방, '-s', 'read-only',
        '-m', 쓸것.모델, '-c', `model_reasoning_effort="${쓸것.추론 || 조사관들.sol.추론}"`, '-c', 'web_search="live"', '-o', 답파일, '-'],
      { 입력: 글내용, cwd: 방, env, 시간ms });
      if (r.code === 3) return { 막힘: '한도', 까닭: 'Codex 계정이 모두 막힘(codex계정.js 종료 3)', 초: r.초 };
      답글 = fs.existsSync(답파일) ? fs.readFileSync(답파일, 'utf8') : '';
    } else if (누가 === 'carbon') {
      const exe = process.env.SYNK_AGY_BIN || [path.join(os.homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.exe')].find((p) => fs.existsSync(p)) || 'agy';
      await 직전();
      // 12-16 유호님 「이것도 전부 옮겨」: PC의 오픈소스 조사(collectOss) 기본 카본은 Gemini Ultra 웹이 먼저 받는다. 웹이 던지면 아래 agy로 한 번 넘기고
      // agy는 예전 몫(시간ms) 그대로 쓴다. 서버(리눅스)의 조사 carbon과 디자인 참고(collectDesign), 솔리오가 다른 모델을 고른 부름은 agy 그대로다.
      if (노드 === 'collectOss' && 쓸것?.모델 === 조사관들.carbon.모델 && 오픈소스웹갈까({ 웹통로, 웹묻기, 실행 })) {
        const 웹답 = await 오픈소스웹묻기(글내용, 웹묻기);
        if (웹답) { 띄움 = true; return 웹답; }
      }
      return await 카본호출({ exe, 글내용, 모델: 쓸것.모델, 방, env, 시간ms, 돌림, 시험실행: 실행 !== 돌리기,
        세션유효: () => 쓸것.출처 !== 'solio' || 수집모델.세션그대로(쓸것.세션ID, { 엔드포인트, userData, env: 설정env }) });
    } else throw new Error(`모르는 조사관: ${누가}`);
    if (답글.trim()) return { 답글, 초: r.초 };
    const 말 = `${r.err}\n${r.out.slice(-2000)}`;
    if (r.code === 127) return { 막힘: '설치', 까닭: 글(말, 200), 초: r.초 };
    if (한도말.test(말)) return { 막힘: '한도', 까닭: 글(말.match(new RegExp(`.{0,80}(${한도말.source}).{0,80}`, 'i'))?.[0] || 말, 200), 초: r.초 };
    if (로그인말.test(말)) return { 막힘: '로그인', 까닭: 글(말, 200), 초: r.초 };
    return { 막힘: '실패', 까닭: 글(/시간 넘김/.test(말) ? '시간 넘김' : 말.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || `종료 ${r.code}`, 200), 초: r.초 };
    })();
    // 솔리오 출처 모델로 띄웠으면, 끝난 뒤 그 세션이 아직 살아 있는지 본다. 실행 중 로그아웃 · 회원 전환이면 답을 돌려주지 않는다(WFCLI-R9 P0-1)
    if ((띄움 || 결과.답글) && !결과.건너뜀 && 쓸것?.출처 === 'solio' && !(await 수집모델.세션그대로(쓸것.세션ID, { 엔드포인트, userData, env: 설정env }))) {
      return { ...수집모델.세션바뀜, 초: 결과.초 || 0 };
    }
    return 붙임(결과);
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
const 이름들 = (키들) => 키들.map(조사관이름).join(' · ');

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
  줄.push(`조사관은 ${Object.keys(조사).filter((k) => 조사[k]).map((k) => `${조사관이름(k)}(${조사[k].결과}${조사[k].걸린초 ? `, ${Math.round(조사[k].걸린초 / 60)}분` : ''})`).join(', ')}입니다. 숫자와 라이선스는 조사관의 말이 아니라 두 곳에서 직접 읽은 값입니다.`);
  for (const k of 못한) 줄.push(`${조사관이름(k)}의 답은 받지 못했습니다. 까닭은 「${조사[k].까닭 || 조사[k].결과}」입니다.`);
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
// 모델 배정이나 후보 수집을 기다리기 전의 회차 순서다. 기존 파일과 같은 Unix 밀리초 단위로
// 기록하되 같은 프로세스에서 시계의 분해능보다 빠르게 들어온 요청도 구분한다.
let 직전시작 = 0;
function 회차시작시각() {
  직전시작 = Math.max(performance.timeOrigin + performance.now(), 직전시작 + 0.001);
  return 직전시작;
}

/** 조사관 답 파일을 쓴다. 쓰기 바로 앞에서 디스크를 다시 보고, 더 나중에 시작한 회차가 이미 받은 답을 써 두었으면 덮어쓰지 않는다(WFCLI-R12 P1-4).
 *  → 썼으면 참. 쓰지 않은 옛 회차의 결과는 부른 쪽이 메모리로만 돌려준다 */
function 답쓰기(답파일, 결과, 시작시각) {
  const 앞 = 읽기(답파일);
  if (앞?.결과 === '받음' && Number.isFinite(앞.시작시각) && 앞.시작시각 > 시작시각) return false;
  쓰기(답파일, 결과);
  return true;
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

/** 조사관 한 명. → { 결과: '받음' | '못 부름' | '꼴 아님' | '건너뜀', … } 를 답 파일에 쓰고 돌려준다.
 *  오늘 받은 답은 이번에 쓸 모델 · 추론과 같을 때만 다시 쓴다. 건너뛰면 답 파일을 건드리지 않고 메모리 결과만 돌려준다.
 *  늦게 끝난 옛 회차가 새 회차의 답 파일을 지우지 않는다(WFCLI-R10 P1-1). 옛 세션 답은 보고가 세션 번호로 거른다 */
async function 명령_조사(o, 누가, { 선택모델, 부르기: 부름 = 부르기, 엔드포인트, userData, 설정env } = {}) {
  const 시작시각 = 회차시작시각();
  const 답파일 = path.join(날폴더(o), `답_${누가}.json`);
  const 앞 = 읽기(답파일);
  if (앞?.결과 === '받음' && !o.다시 && !o.답) {
    const 바탕 = 조사관들[누가] || 보조조사관[누가];
    const 쓸것 = 선택모델 !== undefined ? 선택모델 : await 수집모델.노드모델('collectOss', 누가, { 기본: 바탕, 엔드포인트, userData, env: 설정env });
    if (답재사용(앞, 쓸것)) { console.log(`${조사관이름(누가)}: 오늘 답을 이미 받음(다시 부르려면 --다시)`); return 앞; }
  }
  const 모은 = 읽기(path.join(날폴더(o), '후보.json')) || { 후보: (await 명령_모으기(o)).후보 };
  const 맵 = new Map(모은.후보.map((c) => [c.id, c]));
  const 뺄것 = 안씀목록(o);
  const { 글: 요청, 실은후보 } = 지시문(모은.후보.filter((c) => !뺄것.has(c.id)), { 추천한것: 추천한것(o) });
  if (o.지시문만) { process.stdout.write(요청); return { 결과: '지시문만' }; }
  const 기록 = { 누가, 때: new Date().toISOString(), 시작시각, 실은후보, 지시문길이: 요청.length };
  const 저장 = (결과) => {
    if (답쓰기(답파일, 결과, 시작시각)) return true;
    console.log(`${조사관이름(누가)}: 더 나중에 시작한 회차가 이미 오늘 답을 저장해 이 회차 결과로 덮어쓰지 않음`);
    return false;
  };
  let 답글 = '';
  if (o.답) { 기록.입력출처 = '파일'; 답글 = fs.readFileSync(o.답, 'utf8'); }
  else {
    // main이 받은 엔드포인트 · 설정env를 실제 부르기까지 넘긴다. 조사관 고르기와 부르기가 같은 앱을 본다
    // 엔드포인트: ''도 그대로 넘긴다. 빈 값이 기본 엔드포인트로 새지 않는다(WFCLI-R9 P2-2)
    const 찾기 = { ...(엔드포인트 !== undefined ? { 엔드포인트 } : {}), ...(userData !== undefined ? { userData } : {}), ...(설정env !== undefined ? { 설정env } : {}) };
    let r = await 부름(누가, 요청, o.시간분 * 60_000, { 노드: 'collectOss', ...(선택모델 !== undefined ? { 선택모델 } : {}), ...찾기 });
    // 저장하기 바로 앞에서 솔리오 세션을 한 번 더 본다. 실행 중 바뀌었으면 이 답은 쓰지 않는다(WFCLI-R9 P0-1)
    if (!r.건너뜀 && r.모델출처 === 'solio' && !(await 수집모델.세션그대로(r.세션ID, { 엔드포인트, userData, env: 설정env }))) {
      r = { ...수집모델.세션바뀜, 초: r.초 || 0 };
    }
    if (r.건너뜀) {
      console.log(`${조사관이름(누가)}: 건너뜀 — ${r.까닭}`);
      return { 결과: '건너뜀', 까닭: r.까닭 };
    }
    기록.걸린초 = r.초 || 0;
    if (r.통로) 기록.통로 = r.통로; // 웹 카본이 받은 답(12-16)
    // 실제로 띄운 모델 · 추론을 남긴다. 같은 날 모델을 바꾸면 이 기록이 달라 새로 부른다
    if (typeof r.사용모델 === 'string') Object.assign(기록, { 모델: r.사용모델, 추론: r.사용추론 || null });
    // 못 부름 · 꼴 아님 기록에도 출처와 세션을 남긴다. 보고 · 올리기가 받음과 똑같이 지금 세션 것만 싣는다(WFCLI-R12 P0-3)
    if (typeof r.사용모델 === 'string' || r.모델출처 !== undefined) Object.assign(기록, { 모델출처: r.모델출처 || null, ...(r.모델출처 === 'solio' && r.세션ID ? { 세션ID: r.세션ID } : {}) });
    if (r.막힘) {
      const 결과 = { ...기록, 결과: '못 부름', 막힘: r.막힘, 까닭: `${r.막힘}: ${r.까닭}` };
      저장(결과);
      console.log(`${조사관이름(누가)}: 못 부름(${r.막힘}) — ${r.까닭}`);
      return 결과;
    }
    답글 = r.답글;
  }
  const 고른답 = 답고르기(JSON꺼내기(답글), 맵);
  const 결과 = 고른답
    ? { ...기록, 결과: '받음', 뜸: 고른답.hot.length, 맞음: 고른답.fit.length, 밖: 고른답.extra.length, 버림: 고른답.버림, 못연곳: 고른답.못연곳, 고른답, 답글 }
    : { ...기록, 결과: '꼴 아님', 까닭: '답이 정한 JSON 꼴이 아니다', 답글 };
  저장(결과);
  console.log(고른답
    ? `${조사관이름(누가)}: 뜨는 것 ${결과.뜸} · 쓸 만한 것 ${결과.맞음} · 후보 밖 ${결과.밖}${결과.버림.length ? ` · 버림 ${결과.버림.length}` : ''}${기록.걸린초 ? ` · ${Math.round(기록.걸린초 / 60)}분` : ''}`
    : `${조사관이름(누가)}: 답이 JSON 꼴이 아님 — ${답파일}`);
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

/** 보고. 답들(전부 명령이 이번 회차 명령_조사에서 직접 받은 결과)을 주면 디스크를 다시 읽지 않고 조사관목록의 그 답만 합친다.
 *  겹친 다른 회차가 그사이 답_<누가>.json을 덮어써도 섞이지 않는다(WFCLI-R9 P0-2). 주지 않으면(보고 단독) 오늘 답 파일 전부다.
 *  어느 쪽이든 솔리오 출처 답은 지금 솔리오 세션과 같은 세션 것만 싣는다. A 회원 답이 남은 날 B로 바꿔 보고를 단독으로 돌려도
 *  A의 답이 섞이지 않는다(WFCLI-R10 P0-1). 누가들은 조사관목록의 예전 이름이다 */
async function 명령_보고(o, { 답들: 준답들, 조사관목록, 누가들, 엔드포인트, userData, 설정env, 밖확인: 밖 = 밖확인 } = {}) {
  const 모은 = 읽기(path.join(날폴더(o), '후보.json'));
  if (!모은) throw new Error(`후보가 없다 — 먼저 모으기: ${날폴더(o)}`);
  const 목록 = 조사관목록 || 누가들 || (준답들 ? Object.keys(준답들) : 모든조사관);
  const 세션보기 = () => 수집모델.현재세션({ 엔드포인트, userData, env: 설정env });
  const 현재세션 = await 세션보기();
  let 조사 = Object.fromEntries(모든조사관.filter((k) => 목록.includes(k))
    .map((k) => [k, 준답들 ? (준답들[k] || null) : 읽기(path.join(날폴더(o), `답_${k}.json`))])
    .map(([k, v]) => [k, 수집모델.세션맞는답(v, 현재세션) ? v : null]));
  const 뺄것 = 안씀목록(o);
  const 집계 = async () => {
    const 답들 = Object.fromEntries(Object.entries(조사).map(([k, v]) => [k, v?.결과 === '받음' ? v.고른답 : null]));
    const 합 = 합치기(답들, 모은.후보);
    합.fit = 합.fit.filter((f) => !뺄것.has(f.id));
    합.extra = await 밖(합.extra);
    await 인용대조(합.fit);
    return 합;
  };
  let 합침 = await 집계();
  // 밖확인 · 인용대조(네트워크)를 기다리는 사이 세션이 바뀌었을 수 있다. 쓰기 바로 앞에서 다시 보고, 그사이 만료된 솔리오 답을 빼고 다시 집계한다(WFCLI-R11 P0-2)
  for (let 번 = 0; ; 번 += 1) {
    const 지금 = await 세션보기();
    const 만료 = Object.keys(조사).filter((k) => 조사[k] && !수집모델.세션맞는답(조사[k], 지금));
    if (!만료.length) break;
    for (const k of 만료) { 조사[k] = null; console.log(`${조사관이름(k)}: 건너뜀 — ${수집모델.세션바뀜.까닭}`); }
    // 세 번 넘게 바뀌면 남은 솔리오 답을 모두 빼고 한 번만 더 집계한다(솔리오 답이 없으니 더 볼 것이 없다)
    if (번 >= 2) { 조사 = Object.fromEntries(Object.entries(조사).map(([k, v]) => [k, v && v.모델출처 === 'solio' ? null : v])); 합침 = await 집계(); break; }
    합침 = await 집계();
  }
  // 이번 보고에 쓴 답의 출처. 올리기 · 알림이 보내기 직전 지금 세션과 견준다(WFCLI-R11 P0-3)
  합침.답세션 = 답세션목록(조사);
  // 이 보고에 지정한 조사관. 올리기가 다시 집계할 때 그대로 지켜 sol만으로 만든 보고에 다른 조사관이 끼지 않는다(WFCLI-R13 P1-6)
  합침.지정조사관 = 모든조사관.filter((k) => 목록.includes(k));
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

/* 보고에 실리는 기록(받음과 실패 사유). 건너뜀은 파일에 남지 않고 보고에도 실리지 않는다 */
const 실린기록 = (v) => !!v && ['받음', '못 부름', '꼴 아님'].includes(v.결과);
/** 보고에 실린 기록(받음 · 못 부름 · 꼴 아님)마다 { 누가, 결과, 모델출처, 세션ID }.
 *  실패 기록도 넣어 올리기 · 알림의 다시 집계 판정이 실패 사유의 세션 바뀜도 잡는다(WFCLI-R12 P0-3) */
function 답세션목록(조사) {
  return Object.entries(조사 || {}).filter(([, v]) => 실린기록(v))
    .map(([누가, v]) => ({ 누가, 결과: v.결과, 모델출처: v.모델출처 || null, 세션ID: v.모델출처 === 'solio' ? (v.세션ID || null) : null }));
}
const 출처같음 = (a, b) => a.누가 === b.누가 && a.결과 === b.결과 && a.모델출처 === b.모델출처 && a.세션ID === b.세션ID;
/** 저장한 보고를 보내도 되는지(WFCLI-R11 P0-3). 보고에 쓴 솔리오 답이 지금 세션 것이고, 오늘 디스크의 지금 세션에서 유효한 솔리오 답 집합과 같아야 한다.
 *  답세션이 없는 옛 보고는 솔리오 답이 디스크에 하나라도 있으면 확인할 수 없어 다시 집계한다. → { 그대로, 목록 } */
function 보고그대로인지(합침, 디스크, 지금) {
  const 유효솔리오 = 답세션목록(Object.fromEntries(Object.entries(디스크).filter(([, v]) => v && 수집모델.세션맞는답(v, 지금)))).filter((x) => x.모델출처 === 'solio');
  if (!Array.isArray(합침?.답세션)) {
    const 솔리오있음 = Object.values(디스크).some((v) => 실린기록(v) && v.모델출처 === 'solio');
    return { 그대로: !솔리오있음, 목록: null };
  }
  const 쓴솔리오 = 합침.답세션.filter((x) => x?.모델출처 === 'solio');
  const 그대로 = 쓴솔리오.every((x) => !!지금 && x.세션ID === 지금) && 쓴솔리오.length === 유효솔리오.length && 쓴솔리오.every((x) => 유효솔리오.some((y) => 출처같음(x, y)));
  const 목록 = [...new Set([...합침.답세션.map((x) => x?.누가).filter((k) => 모든조사관.includes(k)), ...유효솔리오.map((x) => x.누가)])];
  return { 그대로, 목록 };
}
/** 전부 명령: 보고를 만든 뒤 워크스페이스 · 알림으로 보내기 바로 앞에서 세션을 다시 본다. 바뀌었으면 이번 회차 답 가운데 지금 세션 것만으로 다시 집계한다 */
async function 보낼보고(o, r, 설정, 밖) {
  for (let 번 = 0; 번 < 3; 번 += 1) {
    const 지금 = await 수집모델.현재세션({ 엔드포인트: 설정.엔드포인트, userData: 설정.userData, env: 설정.설정env });
    if (!(r.합침.답세션 || []).some((x) => x.모델출처 === 'solio' && x.세션ID !== 지금)) return r;
    const 답들 = Object.fromEntries(Object.entries(r.조사).filter(([, v]) => v && 수집모델.세션맞는답(v, 지금)));
    r = await 명령_보고(o, { 답들, 조사관목록: Object.keys(r.조사), ...설정, ...(밖 ? { 밖확인: 밖 } : {}) });
  }
  return r;
}

/** 디스크 답으로 지은 보고(보고 명령 + --알림)를 보내기 직전, 지금 세션 · 디스크 답과 견주어 다르면 다시 집계한다(WFCLI-R12 P0-1) */
async function 디스크보고맞추기(o, r, 설정, 밖) {
  for (let 번 = 0; 번 < 3; 번 += 1) {
    const 지금 = await 수집모델.현재세션({ 엔드포인트: 설정.엔드포인트, userData: 설정.userData, env: 설정.설정env });
    const 디스크 = Object.fromEntries(Object.keys(r.조사).map((k) => [k, 읽기(path.join(날폴더(o), `답_${k}.json`))]));
    const 판정 = 보고그대로인지(r.합침, 디스크, 지금);
    if (판정.그대로) return r;
    r = await 명령_보고(o, { 조사관목록: Object.keys(r.조사), ...설정, ...(밖 ? { 밖확인: 밖 } : {}) });
  }
  return r;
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
  const 설정 = { 엔드포인트: 딸린.엔드포인트, userData: 딸린.userData, 설정env: 딸린.설정env };
  // 보내기 바로 앞에서 지금 세션을 보고, 저장한 보고가 다른 세션의 솔리오 답으로 만들어졌거나 지금 유효한 답과 다르면
  // 그대로 보내지 않고 지금 세션 기준으로 다시 집계한다(WFCLI-R11 P0-3). → 조사(그대로 쓸 기록) 또는 null(후보 없음)
  const 맞추기 = async () => {
    const 지금 = await 수집모델.현재세션({ 엔드포인트: 설정.엔드포인트, userData: 설정.userData, env: 설정.설정env });
    // 보고에 지정한 조사관이 있으면 그 조사관의 답만 보고 그 목록 그대로 다시 집계한다(WFCLI-R13 P1-6)
    const 지정 = Array.isArray(합침.지정조사관) ? 모든조사관.filter((k) => 합침.지정조사관.includes(k)) : null;
    const 디스크 = Object.fromEntries((지정 || 모든조사관).map((k) => [k, 읽기(path.join(날폴더(o), `답_${k}.json`))]));
    const 판정 = 보고그대로인지(합침, 디스크, 지금);
    if (지정) 판정.목록 = 지정;
    if (판정.그대로) return Object.fromEntries(Object.entries(디스크).filter(([k]) => !판정.목록 || 판정.목록.includes(k)).map(([k, v]) => [k, 수집모델.세션맞는답(v, 지금) ? v : null]));
    console.log('올리기: 저장한 보고가 지금 솔리오 세션과 맞지 않아 지금 세션 기준으로 다시 집계한다');
    if (!읽기(path.join(날폴더(o), '후보.json'))) return null;
    const r = await 명령_보고(o, { ...(판정.목록 ? { 조사관목록: 판정.목록 } : {}), ...설정, ...(딸린.밖확인 ? { 밖확인: 딸린.밖확인 } : {}) });
    for (const k of Object.keys(합침)) delete 합침[k];
    Object.assign(합침, r.합침);
    return r.조사;
  };
  const 후보없음 = () => { console.log(JSON.stringify({ ...요약, 결과: '오류', 까닭: `후보가 없다 — 먼저 모으기: ${날폴더(o)}` })); return 2; };
  let 조사 = await 맞추기();
  if (!조사) return 후보없음();
  const 결과 = {};
  if (o.워크스페이스) 결과.워크스페이스 = (await 워크스페이스올리기(o, 딸린.워크스페이스)).ok ? '올림' : '못 올림';
  // 워크스페이스 응답을 기다리는 사이 세션이 바뀌었을 수 있다. 알림 바로 앞에서 다시 보고, 바뀌었으면 지금 세션 기준으로 다시 집계해 보낸다(WFCLI-R12 P0-1)
  // --워크스페이스 없이 --알림만 켰어도 알림 바로 앞에서 디스크 답과 한 번 더 견준다(WFCLI-R13 P1-5)
  if (o.알림) { 조사 = await 맞추기(); if (!조사) return 후보없음(); }
  const 모은 = 읽기(path.join(날폴더(o), '후보.json')) || { 후보: [] };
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
  const 설정 = { 엔드포인트: 딸린.엔드포인트, userData: 딸린.userData, 설정env: 딸린.설정env };
  if (o.명령 === '조사') {
    const 누가들 = o.누가 ? [...new Set([o.누가, ...(o.조사관 || [])])] : o.조사관;
    // 답 파일 하나를 여러 조사관 이름으로 저장하지 않는다
    if (o.답 && 누가들.length !== 1) throw new Error('--답은 조사관 한 명과 함께 써야 합니다');
    const 결과들 = [];
    for (const 누가 of 누가들) {
      const r = await 명령_조사(o, 누가, { 부르기: 딸린.부르기, ...설정 });
      if (r.결과 === '지시문만') return 0;
      const { 고른답, 답글, ...찍을것 } = r;
      console.log(JSON.stringify({ ...요약, ...찍을것 }));
      결과들.push(r.결과);
    }
    return 결과들.includes('받음') ? 0 : 결과들.includes('꼴 아님') ? 1 : 3;
  }
  let 이번 = null; // 전부 명령: 이번 회차에 실제로 답을 낸(건너뛰지 않은) 조사관과 명령_조사가 돌려준 그 답
  if (o.명령 === '전부') {
    // --답 파일은 조사관 한 명의 답이다. --조사관을 여럿 적었을 때만 거절하고, 적지 않았으면 예전처럼 sol 한 명으로 받는다(WFCLI-R9 P1-7)
    if (o.답 && Array.isArray(o.조사관) && o.조사관.length > 1) throw new Error('--답은 조사관 한 명과 함께 써야 합니다');
    if (!읽기(path.join(날폴더(o), '후보.json')) || o.다시) await 명령_모으기(o);
    const { 누가들, 선택모델들 } = o.답 ? { 누가들: o.조사관?.length ? [...o.조사관] : ['sol'], 선택모델들: {} } : await 조사관고르기(o.조사관, 설정);
    const 결과들 = await Promise.all(누가들.map((k) => 명령_조사(o, k, { 부르기: 딸린.부르기, ...설정,
      ...(Object.hasOwn(선택모델들, k) ? { 선택모델: 선택모델들[k] } : {}) })));
    // 모든 조사관이 끝난 뒤 집계 바로 앞에서 세션을 한 번 더 본다. 먼저 끝난 조사관의 솔리오 답도 그사이 세션이 바뀌었으면 뺀다(WFCLI-R10 P0-2)
    const 최종세션 = await 수집모델.현재세션({ 엔드포인트: 설정.엔드포인트, userData: 설정.userData, env: 설정.설정env });
    const 조사관목록 = 누가들.filter((k, i) => 결과들[i]?.결과 !== '건너뜀' && 수집모델.세션맞는답(결과들[i], 최종세션));
    for (const k of 누가들.filter((x) => !조사관목록.includes(x))) if (결과들[누가들.indexOf(k)]?.결과 !== '건너뜀') console.log(`${조사관이름(k)}: 건너뜀 — ${수집모델.세션바뀜.까닭}`);
    const 이번답들 = Object.fromEntries(누가들.map((k, i) => [k, 결과들[i] || null]).filter(([k]) => 조사관목록.includes(k)));
    이번 = { 답들: 이번답들, 조사관목록 };
  }
  if (o.명령 === '올리기') return 명령_올리기(o, 딸린);
  let r = await 명령_보고(o, { ...(이번 || {}), ...설정, ...(딸린.밖확인 ? { 밖확인: 딸린.밖확인 } : {}) });
  // 보내기(워크스페이스 · 알림) 바로 앞에서 세션을 다시 보고, 바뀌었으면 지금 세션 답만으로 다시 집계한 보고를 보낸다(WFCLI-R11 P0-3)
  if (o.워크스페이스 || o.알림) r = await 보낼보고(o, r, 설정, 딸린.밖확인);
  // --워크스페이스: 지난 30일 추천을 워크스페이스 「수집 → 오픈소스」 칸에 올리고, 사람이 남긴 판단을 받아 적는다(12-01).
  // 올리기가 실패해도 조사 결과와 알림은 그대로 둔다.
  if (o.워크스페이스) await 워크스페이스올리기(o, 딸린.워크스페이스);
  // 워크스페이스 응답을 기다리는 사이 세션이 바뀌었을 수 있다. 알림 바로 앞에서 한 번 더 보고, 바뀌었으면 지금 세션 기준으로 다시 집계한 보고를 보낸다(WFCLI-R12 P0-1).
  // 전부는 디스크가 아니라 이번 회차가 직접 받은 답으로 보고를 지으므로(WFCLI-R9 P0-2), 그 답의 세션(합침.답세션)을 지금 세션과 견준다.
  // 보고 단독 · 올리기처럼 디스크 답으로 지은 보고면 디스크 답과도 견준다
  // --워크스페이스 없이 --알림만 켠 보고 단독도 알림 바로 앞에서 디스크의 지금 세션 답과 견준다(WFCLI-R13 P1-5)
  if (o.알림 && (o.워크스페이스 || !이번)) r = 이번 ? await 보낼보고(o, r, 설정, 딸린.밖확인) : await 디스크보고맞추기(o, r, 설정, 딸린.밖확인);
  if (o.알림) console.log(`알림: ${(딸린.알리기 || 알리기)(o, r, 읽기(path.join(날폴더(o), '후보.json')))}`);
  const 결과들 = Object.fromEntries(Object.entries(r.조사).map(([k, v]) => [k, v?.결과 || '없음']));
  console.log(JSON.stringify({ ...요약, 결과: r.답한 ? '받음' : Object.values(결과들).includes('꼴 아님') ? '꼴 아님' : '못 부름', 조사관: 결과들, 쓸만한것: r.합침.fit.length, 뜨는것: r.합침.hot.length, 보고: r.보고파일 }));
  return r.답한 ? 0 : Object.values(결과들).includes('꼴 아님') ? 1 : 3;
}

if (require.main === module) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); console.log(JSON.stringify({ 결과: '오류', 까닭: 글(e.message, 200) })); process.exitCode = 2; });

module.exports = { main, 명령_올리기, 명령들, 인자, 깃허브뜨는줄, 모으기, 거르기, 시험자료, 시험자료자리, 새로쓰기, 기본보관함, 후보줄, 지시문, JSON꺼내기, 주소에서id, id찾기, 답고르기, 합치기, 보고글, 알림글, 밖확인, 답세션목록, 보고그대로인지, 인용대조, 조사관들, 보조조사관, 모든조사관, 조사관고르기, 부르기, 명령_조사, 명령_보고, 답재사용, 회차시작시각, 클로드실행파일 };
