'use strict';
/**
 * agy(Antigravity CLI) 계정 고르기. 카본을 부르는 도구가 따로 결제한 Ultra 계정 여럿의 몫을 함께 쓰게 한다.
 *
 * 2026-12-01 유호님 「unmet23을 agy 카본 몫으로 붙여줘」. 이 PC의 agy는 Windows 자격 증명에 로그인 하나만 둔다(기본 계정 = 77yuhbs).
 * 그래서 둘째 계정은 파일 로그인 폴더로 둔다. 폴더 규칙(로그인 파일 · 환경 · 기록 메일 · 이름표 · 옛 CLI)은 솔리오와 같은
 * desktop/src/agy-file-login.cjs 한 곳에 있다(Fable 설계 검토 12-01 — 두 벌이던 것을 모음).
 * 계정 폴더는 솔리오 「AI 구독 관리」의 계정 폴더(AiSubscriptions\accounts\gemini-*)다. 앱과 이 도구가 로그인 하나를 같이 쓴다.
 * 폴더에 로그인하거나 다시 로그인할 때는 tools/agy폴더로그인.js를 쓴다.
 *
 * 고르는 법(12-01 유호님 「더 남은 계정을 골라 부르는건 굳이 필요가 없어. 그냥 다 쓰면 교체하는식으로」): 차례대로 쓴다.
 * 12-07 유호님 「계정마다 역할별로 세션 나눠서 집행하면 서버에 문제가 없을것같은데」 — 차례는 역할마다 다르다(tools/lib/제미나이역할.js, 웹과 같은 표):
 * 카본검수는 unmet25, 현지어대조는 unmet23, 기본은 yuhobuilds 계정 폴더부터, 그다음 표의 계정, 표에 없는 폴더, 맨 뒤가 기본 로그인(Windows 자격 증명 —
 * 사람이 쓰는 agy 창과 같은 로그인)이다. 역할은 고르기({ 역할 }) · SYNK_AGY_ROLE(부르는 쪽이 자식에게 물려준다) · 없으면 기본.
 * 폴더에 자동선택.off가 있는 계정(12-18 unmet25)과 해지한 Ultra 구독이 끝난 계정(끝나는 날 0시 서울부터 — 제미나이역할.js 구독끝, 12-19)은
 * 자동으로 고르지 않는다. 로그인과 SYNK_AGY_ACCOUNT 직접 지정은 그대로 둔다.
 * 그 계정의 Gemini 주간이나 5시간 몫이 바닥난 것을 알면 다음 계정으로 넘어간다. 몫을 잠깐 못 읽은 것은 바닥이 아니다.
 * 몫은 `/usage`(토큰 0)로 읽고 10분 동안 기억한다. 계정 폴더는 고를 때마다 실제 로그인이 이름표와 같은지 다시 본다. 다만 10분 안에 확인했고 로그인 파일과
 * 이름표가 그때 그대로이며 몫이 넉넉하면 그 확인을 그대로 쓴다(12-25 — 붐비는 PC에서 부름마다 `/usage`를 새로 띄우느라 검수 시작이 몇 분씩 늦었다).
 * 호출이 서버 오류 · 한도 · 로그인 문제로 막히면 제미나이구독호출.js가 그 계정을 잠깐 쉬게 하고(쉬게) 같은 요청을 다음 계정으로 보낸다(12-07 —
 * 12-01의 「같은 호출을 다른 계정으로 다시 보내지 않는다」를 유호님 말씀으로 바꿨다). 쉬는 계정과 이 PC에서 동시에 SYNK_AGY_ACCOUNT_CAP(기본 3)개 넘게
 * 부르고 있는 계정은 차례 뒤로 민다 — 그런 계정밖에 없으면 그대로 쓴다.
 * SYNK_AGY_ACCOUNT=<메일 · 메일 앞부분 · 폴더 이름 · 기본>이면 그 계정만 쓴다(넘기지 않는다).
 *
 * 로그인이 없는 계정으로는 agy를 띄우지 않는다. 로그인되지 않은 agy를 print 모드로 띄우면 브라우저에 로그인 창을 연다
 * (12-01 시험에서 유호님 화면에 떴다).
 */

const fs = require('fs');
const os = require('os');
const { 공용임시 } = require('./공용임시.js');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const 폴더규칙 = require('../../desktop/src/agy-file-login.cjs');
const 제미나이역할 = require('./제미나이역할.js');

const 기억Ms = 10 * 60_000;
const 남김하한 = 0.02;
/* `/usage` 한 번을 기다리는 한도. 60초일 때는 PC가 꽉 찬 12-25 새벽에 네 계정이 62~89초 걸려 모두 「로그인 확인 실패」로 10분씩 빠졌다 */
const 확인한도Ms = 120_000;
/* 10분 안에 본 몫이 이만큼 남았으면 다시 읽지 않아도 그 사이 바닥나지 않는다 — 한 계정은 한꺼번에 셋까지(동시상한) 부르고, 카본 검수 한 건은 많아야 5시간 몫의 4%,
 * 주간 몫의 0.7%를 쓴다(12-25 실측, 3시간 40건). 못 읽은 칸은 넉넉하지 않은 것으로 본다 */
const 넉넉함 = (m) => Boolean(m) && (m.주간 ?? 0) > 0.05 && (m.다섯시간 ?? 0) > 0.3;
/* 막힌 계정을 쉬게 하는 분(12-07) — 한도는 몫이 몇 시간 단위로 돌아와 길게 둔다. 쉬는 동안 고르기는 다른 계정을 먼저 본다.
 * 시간 넘김과 빈 답은 계정 탓이 아니라 묶음 크기 · 출력 한도 탓이라(현장 노트 AI_CLI 11-04 · 11-18) 쉬게 하지 않는다. 붐빔은 PC가 바빠 로그인을 제때 다시 확인하지 못한 것이다(12-25) */
const 쉼분 = Object.freeze({ 한도: 180, 서버오류: 30, 로그인: 60, 설정: 60, 붐빔: 10 });
const 동시상한 = () => Math.max(1, Math.floor(Number(process.env.SYNK_AGY_ACCOUNT_CAP)) || 3);
/* 기억 · 동시 호출 표시의 칸 이름 — 서버 홈 · 계정 폴더는 그 경로, 기본 로그인은 「기본」 */
const 칸이름 = (계정) => 계정?.서버홈 || 계정?.집 || '기본';

/* 리눅스 서버의 agy 계정 홈들(12-11 — synk-argon-ultra 작업이 77yuhbs 한 계정의 한도 소진으로 연쇄로 멈췄다).
 * SYNK_AGY_HOMES=「이름=경로,이름=경로」 또는 「경로,경로」(이름 = 폴더 이름에서 synk-argon- 접두를 뗀 값).
 * 서버 홈은 HOME 자체에 agy 파일 로그인을 둔다(서버 10-18 실측) — Windows 계정 폴더의 이름표(synk-account.json)는 쓰지 않는다.
 * 이름 꼴이 맞고 절대 경로이며 ..가 없는 실제 디렉터리만 남기고, 같은 경로는 처음 것만 둔다. 로그인 여부는 여기서 거르지 않는다(서버홈쓸수있나). */
const 서버홈이름꼴 = /^[a-z0-9-]{2,24}$/i;
function 서버홈목록(spec = process.env.SYNK_AGY_HOMES) {
  const 목록 = [];
  const 본 = new Set();
  for (const 조각 of String(spec || '').split(',')) {
    const 항목 = 조각.trim();
    if (!항목) continue;
    const i = 항목.indexOf('=');
    const 경로 = (i >= 0 ? 항목.slice(i + 1) : 항목).trim();
    const 이름 = i >= 0 ? 항목.slice(0, i).trim() : path.basename(경로).replace(/^synk-argon-/, '');
    if (!서버홈이름꼴.test(이름) || !경로 || !path.isAbsolute(경로) || 경로.split(/[\\/]/).includes('..')) continue;
    const 서버홈 = path.resolve(경로);
    if (본.has(서버홈)) continue;
    try { if (!fs.existsSync(서버홈) || !fs.statSync(서버홈).isDirectory()) continue; } catch { continue; }
    본.add(서버홈);
    목록.push({ 이름, 집: null, 서버홈, 메일: null });
  }
  return 목록;
}
/* 그 서버 홈에 agy 로그인 파일이 있는가(값은 읽지 않는다). 가짜 agy(.js, 시험)는 확인하지 않는다 */
const 서버홈로그인됨 = (계정) => 폴더규칙.defaultSignedIn({ platform: 'linux', home: 계정.서버홈 });
const 서버홈쓸수있나 = (계정) => 가짜agy() || 서버홈로그인됨(계정);
/* 쓸 수 있는(로그인된, 시험이면 모든) 서버 홈이 하나라도 있는가 */
const 서버홈있나 = () => 서버홈목록().some(서버홈쓸수있나);

/* 서버 홈의 settings.json이 구독 몫만 쓰는가 → { 안전, 까닭 }(GPT GA4 — /usage로 agy를 띄우기 전에 본다).
 * 파일이 없을 때(ENOENT)만 안전이다(agy는 false 기본값을 적지 않는다). 읽지 못하거나 깨졌거나 useG1Credits: true · modelProvider면 불안전.
 * 까닭 글은 제미나이구독호출.js 구독설정확인 · 넘길까닭('설정')과 같은 꼴이다. */
function 서버홈설정안전(계정) {
  const 파일 = path.join(계정.서버홈, '.gemini', 'antigravity-cli', 'settings.json');
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) {
    return e?.code === 'ENOENT' ? { 안전: true, 까닭: null } : { 안전: false, 까닭: `Antigravity 설정 JSON을 못 읽었다: 서버 홈 ${계정.이름}` };
  }
  let j;
  try { j = JSON.parse(글); } catch { return { 안전: false, 까닭: `Antigravity 설정 JSON을 못 읽었다: 서버 홈 ${계정.이름}의 settings.json이 JSON이 아니다` }; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return { 안전: false, 까닭: `Antigravity 설정 JSON을 못 읽었다: 서버 홈 ${계정.이름}의 settings.json 꼴이 틀렸다` };
  if (j.useG1Credits === true) return { 안전: false, 까닭: `Antigravity의 Use G1 Credits가 켜져 있다(서버 홈 ${계정.이름}). 구독 기본 몫 소진 뒤 크레딧을 쓰지 않도록 먼저 꺼야 한다.` };
  if (j.modelProvider) return { 안전: false, 까닭: `Antigravity modelProvider=${String(j.modelProvider).slice(0, 40)}는 계정 구독 통로가 아니다(서버 홈 ${계정.이름}).` };
  return { 안전: true, 까닭: null };
}
/* /usage에서 몫 바닥이 실제로 확인되었는가(주간이나 5시간 남은 비율이 0 이하). 못 읽은 몫(null)은 바닥이 아니다(GPT GA1). */
const 바닥확인 = (m) => Boolean(m) && ((typeof m.주간 === 'number' && m.주간 <= 0) || (typeof m.다섯시간 === 'number' && m.다섯시간 <= 0));

function 앱폴더(env = process.env) {
  const appData = env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appData, 'SYNK Desktop', 'im.synk.platform.preview', 'AiSubscriptions');
}

function 기억파일() {
  return process.env.SYNK_AGY_ACCOUNTS_CACHE || path.join(os.tmpdir(), 'synk-agy-accounts.json');
}

const 로그인됨 = (집) => 폴더규칙.signedIn(집);

/* 이 PC의 agy 계정들. 기본(Windows 자격 증명)이 먼저이고, 그 뒤가 로그인을 마친 계정 폴더다.
 * 이름표가 깨진 폴더는 쓰지 않는다 — 대조할 기준이 없는데 덮어 쓰지도 않는다(Fable 6). 이름표가 없는 폴더는 처음 읽을 때 적는다. */
function 계정들({ 폴더 = process.env.SYNK_AGY_ACCOUNTS_DIR || path.join(앱폴더(), 'accounts') } = {}) {
  const 목록 = [{ 이름: '기본', 집: null }];
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(폴더).filter((n) => 폴더규칙.FOLDER.test(n)).sort(); } catch { /* 폴더 없음 */ }
  for (const n of 이름들) {
    const 집 = path.join(폴더, n);
    if (!로그인됨(집)) continue;
    const 표 = 폴더규칙.readTag(집);
    if (표.state === 'broken') continue;
    const 메일 = 표.state === 'ok' ? 표.email : null;
    목록.push({ 이름: 메일 ? 메일.split('@')[0] : n, 폴더이름: n, 메일, 집 });
  }
  return 목록;
}

/* 그 계정으로 agy를 띄울 때 더할 환경. 기본 계정은 아무것도 더하지 않는다. */
function 환경(계정) {
  if (계정?.서버홈) return { HOME: 계정.서버홈 };
  return 계정?.집 ? 폴더규칙.fileEnv(계정.집) : {};
}

/* agy 설정 파일(settings.json). 계정 폴더면 늘 그 폴더 안의 것이다 — 실제로 도는 홈의 설정을 검사한다(GPT GA2).
 * SYNK_AGY_SETTINGS(시험용)는 기본 계정에만 쓴다. */
function 설정파일(계정) {
  if (계정?.서버홈) return path.join(계정.서버홈, '.gemini', 'antigravity-cli', 'settings.json');
  if (계정?.집) return path.join(계정.집, '.gemini', 'antigravity-cli', 'settings.json');
  if (process.env.SYNK_AGY_SETTINGS) return process.env.SYNK_AGY_SETTINGS;
  return path.join(os.homedir(), '.gemini', 'antigravity-cli', 'settings.json');
}

/* agy에 넘기지 않는 비밀 환경(제미나이구독호출.js의 비밀환경걷기와 같은 목록 — GPT GA1). */
const 비밀이름 = Object.freeze(['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY',
  'GOOGLE_APPLICATION_CREDENTIALS', 'GOOGLE_GEMINI_BASE_URL', 'SYNK_ALLOW_PAID_API']);
function 안전환경(env = process.env) {
  // Windows 환경 이름은 대소문자를 가리지 않는다 — Gemini_Api_Key 같은 이름도 걷는다(GPT agy-unmet23-e GA2)
  const 걷을 = new Set(비밀이름);
  return Object.fromEntries(Object.entries(env).filter(([이름]) => !걷을.has(String(이름).toUpperCase())));
}

const 로그계정 = (파일) => 폴더규칙.mailFromFile(파일);

/* 계정 폴더는 실제 로그인 메일이 이름표 메일과 같을 때만 쓴다. 로그인 메일을 못 읽었어도 쓰지 않는다(GPT GA5 · 다시 GA5).
 * 기본 계정은 이 PC의 로그인 그대로라 대조하지 않는다. */
function 계정맞음(계정, 실제메일) {
  if (!계정?.집) return true;
  return 폴더규칙.sameMail(계정.메일, 실제메일);
}

/* `/usage` JSON에서 Gemini 주간·5시간 남은 비율을 꺼낸다. 모르는 꼴이면 null. */
function 몫풀기(stdout) {
  const s = String(stdout || '');
  const i = s.indexOf('{');
  if (i < 0) return null;
  try {
    const j = JSON.parse(s.slice(i));
    const g = (j.command?.data?.groups || []).find((x) => /Gemini/i.test(x.name || ''));
    const b = (id) => g?.buckets?.find((x) => x.id === id);
    const 주간 = b('gemini-weekly')?.remaining_fraction;
    const 다섯시간 = b('gemini-5h')?.remaining_fraction;
    if (typeof 주간 !== 'number' && typeof 다섯시간 !== 'number') return null;
    // 풀림 시각(ms)도 함께 둔다 — 소진으로 기억한 몫이 풀린 뒤에는 기억을 버리고 다시 읽는다(GPT r2 GA2). 모르면 null.
    const 풀림 = (id) => { const t = Date.parse(String(b(id)?.reset_time ?? '')); return Number.isFinite(t) ? t : null; };
    const 몫 = { 주간: typeof 주간 === 'number' ? 주간 : null, 다섯시간: typeof 다섯시간 === 'number' ? 다섯시간 : null };
    if (풀림('gemini-weekly') != null) 몫.주간풀림 = 풀림('gemini-weekly');
    if (풀림('gemini-5h') != null) 몫.다섯풀림 = 풀림('gemini-5h');
    return 몫;
  } catch { return null; }
}

/* 기본 계정의 로그인이 Windows 자격 증명에 있는가(항목 이름만 본다 — 값은 읽지 않는다). Windows가 아니면 묻지 않는다. */
function 키링로그인있음({ 실행 = spawnSync, 플랫폼 = process.platform } = {}) {
  if (플랫폼 !== 'win32') return true;
  // 항목이 있으면 「대상: gemini:antigravity-unified」(언어마다 앞 낱말만 다르다) 줄이 나온다. 없으면 「* NONE *」뿐이다.
  // 대상 이름은 agy 판마다 다르다(12-01 gemini:antigravity, 12-16 agy 1.5.30 gemini:antigravity-unified). 이름 목록과 판단은 공용 모듈 한 곳이다.
  return 폴더규칙.defaultSignedIn({ run: 실행, platform: 'win32' });
}

/* 기본 계정의 로그인이 있는가. Windows는 자격 증명 항목, Linux는 홈의 파일 로그인(서버 10-18 실측)을 본다.
 * macOS는 키체인 항목(서비스 gemini · 계정 antigravity-unified나 antigravity — Windows 대상 이름이 서비스:계정 꼴이다)을 값 없이 찾는다(GPT 3차 GA5). */
function 기본로그인있음({ 실행 = spawnSync, 플랫폼 = process.platform, 집 = os.homedir() } = {}) {
  return 폴더규칙.defaultSignedIn({ run: 실행, platform: 플랫폼, home: 집 });
}

/* 계정 폴더 로그인 파일의 지금 모습. 고를 때 적어 두고 부르기 직전에 견준다(GPT agy-unmet23-e GA3). 기본 계정은 null.
 * 파일의 신원과 변경 시각까지 봐서, 크기와 수정 시각을 똑같이 맞춰 바꿔 넣은 파일도 가른다(12-25). 내용은 읽지 않는다 */
const 토큰표 = (계정) => {
  const 모습 = 계정?.집 ? 폴더규칙.tokenStamp(계정.집) : null;
  if (!모습) return null;
  try {
    const s = fs.statSync(path.join(path.dirname(설정파일(계정)), 모습.split(':')[0]));
    return `${모습}:${s.ino}:${s.ctimeMs}`;
  } catch { return null; }
};
/* `/usage`로 확인한 로그인의 도장(12-25) — 토큰표와 지금 폴더에 적힌 이름표 메일을 묶고, 메일이 기억 파일에 남지 않게 줄여 적는다.
 * 로그인 파일이나 이름표가 없거나 이름표가 대조한 메일과 다르면 null이고, 그때는 앞 확인을 이어 쓰지 않는다 */
const 확인도장 = (계정) => {
  const 모습 = 토큰표(계정);
  const 표 = 모습 ? 폴더규칙.readTag(계정.집) : null;
  if (표?.state !== 'ok' || !폴더규칙.sameMail(표.email, 계정.메일)) return null;
  return crypto.createHash('sha256').update(`${모습}\n${표.email}`).digest('hex').slice(0, 32);
};

const 가짜agy = (bin = process.env.SYNK_AGY_BIN || '') => /\.[cm]?js$/i.test(bin);

/* 한 계정으로 `/usage`를 읽는다. 돌려주는 값: { 확인(그 계정의 로그인이 맞는가), 몫(주간·5시간, 못 읽으면 null), 늦음?(시간 안에 확인하지 못함 — 로그인이 틀린 것과 가른다) }.
 * 로그인 확인과 몫 읽기를 나눈다 — 몫 꼴을 못 읽어도 로그인이 맞으면 지정한 계정으로는 부를 수 있다(GPT 3차 GA3). */
function 읽어보기(계정, { bin = process.env.SYNK_AGY_BIN || 'agy', 실행 = spawnSync, 키링 = 기본로그인있음 } = {}) {
  const 없음 = { 확인: false, 몫: null };
  const js = 가짜agy(bin);
  if (계정?.서버홈) return 서버홈읽어보기(계정, { bin, 실행, js });
  // 로그인이 없는 계정으로는 agy를 띄우지 않는다(GPT GA9). 계정 폴더는 계정들()이 로그인 파일을 이미 봤다.
  // 확인을 건너뛰는 것은 가짜 agy(.js, 시험)뿐이다(GPT 다시 GA7).
  if (계정?.집 ? !로그인됨(계정.집) : (!js && !키링())) return 없음;
  const 기록 = path.join(os.tmpdir(), `synk-agy-usage-${process.pid}-${Date.now()}.log`);
  const 부르기 = (덧) => 실행(js ? process.execPath : bin, [...(js ? [bin] : []), '-p', '/usage', '--output-format', 'json', ...덧], {
    encoding: 'utf8', timeout: 확인한도Ms, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    cwd: os.tmpdir(), env: { ...안전환경(), AGY_CLI_DISABLE_AUTO_UPDATE: 'true', ...환경(계정) },
  });
  try {
    let r = 부르기(['--log-file', 기록]);
    let 실제 = null;
    // `--log-file`을 모르는 옛 agy: 기본 계정만 그 인자 없이 다시 읽는다(GPT 다시 GA1). 계정 폴더는 이 호출의 로그인을 가를 기록이 없어
    // 확인하지 않은 것으로 둔다 — 폴더의 공용 기록(log/cli-*.log)은 다른 agy 프로세스의 것일 수 있다(GPT agy-unmet23-f GA7).
    if (r.status !== 0 && 폴더규칙.oldCli(`${r.stderr}\n${r.stdout}`)) {
      if (계정?.집) return 없음;
      r = 부르기([]);
    } else 실제 = 로그계정(기록);
    // 답을 다 내고도 제때 끝나지 못해 시간에 걸린 것은 그 답을 쓴다. 로그인은 아래에서 똑같이 대조한다(12-25)
    const 늦음 = r.error?.code === 'ETIMEDOUT';
    const 몫 = 몫풀기(r.stdout);
    // 다른 로그인인 것을 이미 읽었으면 답이 덜 왔어도 늦은 것이 아니라 틀린 것이다
    if (실제 && 계정?.메일 && !계정맞음(계정, 실제)) return 없음;
    if (r.status !== 0 && !(늦음 && 몫)) return 늦음 ? { ...없음, 늦음 } : 없음;
    // 이름표가 없는 계정 폴더는 처음 읽힌 로그인 메일을 이름표로 적는다. 그다음 호출부터는 이 메일과 대조한다(GPT 3차 GA2).
    // 쓰기는 이름표가 없을 때만 된다. 그 사이 다른 실행이 먼저 적었을 수 있어, 적은 뒤 다시 읽은 이름표로 대조한다(GPT agy-unmet23-e GA5).
    if (계정?.집 && !계정.메일 && 실제 && 폴더규칙.readTag(계정.집).state === 'none') {
      폴더규칙.writeTagOnce(계정.집, 실제);
      const 표 = 폴더규칙.readTag(계정.집);
      계정.메일 = 표.state === 'ok' ? 표.email : null;
    }
    if (!계정맞음(계정, 실제)) return 늦음 && !실제 ? { ...없음, 늦음 } : 없음;
    return { 확인: true, 몫 };
  } finally {
    try { fs.unlinkSync(기록); } catch { /* 없음 */ }
  }
}

/* 서버 홈은 HOME을 그 홈으로 주고 읽는다. 로그인이 HOME 자체에 있어 이름표 대조 · 쓰기는 하지 않는다(Windows 계정 폴더 전용).
 * --log-file을 모르는 옛 agy면 그 인자 없이 다시 읽는다 — 로그인 메일을 대조하지 않으니 기록이 없어도 된다. */
function 서버홈읽어보기(계정, { bin, 실행, js }) {
  const 없음 = { 확인: false, 몫: null };
  if (!js && !서버홈로그인됨(계정)) return 없음;
  // settings.json이 유료 크레딧 · API 제공자를 켰거나 읽을 수 없으면 /usage로도 띄우지 않는다(GPT GA4)
  if (!서버홈설정안전(계정).안전) return { ...없음, 설정불안전: true };
  const 기록 = path.join(os.tmpdir(), `synk-agy-usage-${process.pid}-${Date.now()}.log`);
  const 부르기 = (덧) => 실행(js ? process.execPath : bin, [...(js ? [bin] : []), '-p', '/usage', '--output-format', 'json', ...덧], {
    encoding: 'utf8', timeout: 60_000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    cwd: os.tmpdir(), env: { ...안전환경(), AGY_CLI_DISABLE_AUTO_UPDATE: 'true', ...환경(계정) },
  });
  try {
    let r = 부르기(['--log-file', 기록]);
    if (r.status !== 0 && 폴더규칙.oldCli(`${r.stderr}\n${r.stdout}`)) r = 부르기([]);
    if (r.status !== 0) return 없음;
    return { 확인: true, 몫: 몫풀기(r.stdout) };
  } finally {
    try { fs.unlinkSync(기록); } catch { /* 없음 */ }
  }
}

function 몫읽기(계정, 옵션 = {}) {
  const r = 읽어보기(계정, 옵션);
  return r.확인 ? r.몫 : null;
}

/* 기억 파일: { 몫: { 칸: { 때, 값, 도장?, 실패?, 늦음? } }, 쉼: { 칸: { 까지, 꼴, 까닭 } } }. 쉼은 12-07에 더했다 — 옛 파일(몫만)도 그대로 읽는다. */
function 기억읽기() {
  let j = null;
  try { j = JSON.parse(fs.readFileSync(기억파일(), 'utf8')); } catch { /* 없거나 깨짐 — 빈 기억 */ }
  const 칸들 = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  return { 몫: 칸들(j?.몫), 쉼: 칸들(j?.쉼) };
}

/* 옆에 쓰고 한 번에 바꾼다. 쓰는 도중의 빈 파일을 다른 프로세스가 읽으면 기억이 없는 줄 알고 다른 계정의 쉼까지 지운다(12-25) */
function 기억쓰기(j) {
  const 곳 = 기억파일(), 옆 = `${곳}.${process.pid}-${crypto.randomBytes(4).toString('hex')}`, 글 = JSON.stringify(j);
  try { fs.writeFileSync(옆, 글, 'utf8'); fs.renameSync(옆, 곳); return; } catch { /* 다른 프로그램이 파일을 쥐고 있으면 아래에서 바로 쓴다 */ }
  try { fs.writeFileSync(곳, 글, 'utf8'); } catch { /* 기억 못 해도 고르기는 된다 */ }
  try { fs.rmSync(옆, { force: true }); } catch { /* 임시 폴더에 남아도 읽지 않는 파일이다 */ }
}

const 쓸만함 = (m) => Boolean(m) && (m.주간 ?? 1) > 남김하한 && (m.다섯시간 ?? 1) > 남김하한;
/* 앞서 본 몫으로 지금 불러도 되는가 — 못 쓰는 창이 없거나, 못 쓰던 창이 모두 풀림 시각을 지났다(12-25) */
const 지금쓸만함 = (m, 지금) => Boolean(m) && [[m.주간, m.주간풀림], [m.다섯시간, m.다섯풀림]]
  .every(([남음, 풀림]) => (남음 ?? 1) > 남김하한 || (Number.isFinite(풀림) && 풀림 <= 지금));
/* 기억한 몫의 못 쓰는 창(남김하한 이하)마다 풀림 시각 → '지남'(하나라도 지금 이전 — 기억을 버리고 다시 읽는다) · '모름'(풀림 시각이 없는 창이 있다) · '앞'(모두 앞으로).
 * 못 쓰는 창이 없으면 null(GPT r2 GA2). */
function 소진풀림(m, 지금) {
  if (!m) return null;
  const 때들 = [];
  if (typeof m.주간 === 'number' && m.주간 <= 남김하한) 때들.push(m.주간풀림);
  if (typeof m.다섯시간 === 'number' && m.다섯시간 <= 남김하한) 때들.push(m.다섯풀림);
  if (!때들.length) return null;
  if (때들.some((t) => Number.isFinite(t) && t <= 지금)) return '지남';
  return 때들.some((t) => !Number.isFinite(t)) ? '모름' : '앞';
}
/* 기본 로그인이 없어 멈출 때의 말. 계정 폴더를 하나도 못 쓴 끝이면 폴더마다 못 쓴 까닭(사정)을 앞에 붙여, 계정 폴더가 모두 막힌 것인지
 * 기본 로그인이 정말 없는 것인지 가려 보인다. Windows면 찾아본 자격 증명 이름도 적는다 — agy가 이름을 바꿔 판정이 틀렸을 때 바로 알아보게.
 * 12-16 계정 폴더 넷이 주간 몫 바닥이고 하나가 붐빌 때 「기본 로그인이 없다」만 나왔는데, 실제로는 agy 1.5.30이 기본 로그인을
 * 새 이름(gemini:antigravity-unified)으로 옮겨 옛 이름만 찾던 판정이 틀렸었다(현장 노트 AI_CLI 12-16). */
function 기본없음말({ 사정 = [], 플랫폼 = process.platform } = {}) {
  const 곳 = 플랫폼 === 'win32' ? `(Windows 자격 증명 ${폴더규칙.KEYRING_TARGETS.join(' · ')}를 찾지 못했다)` : '';
  const 로그인 = '터미널에서 인자 없는 agy로 로그인한 뒤 다시 부른다(로그인되지 않은 agy는 브라우저 로그인 창을 연다)';
  if (!사정.length) return `이 PC의 agy 기본 로그인이 없다${곳} — ${로그인}`;
  const 셈 = new Map();
  for (const 까닭 of 사정) 셈.set(까닭, (셈.get(까닭) || 0) + 1);
  const 요약 = [...셈].map(([까닭, 수]) => `${까닭} ${수}`).join(' · ');
  return `agy 계정 폴더 ${사정.length}개를 지금 쓸 수 없고(${요약}) 이 PC의 agy 기본 로그인도 없다${곳} — `
    + `계정 폴더의 몫이 풀리거나 로그인이 돌아온 뒤 다시 부른다. 기본 로그인이 정말 없으면 ${로그인}`;
}

/* 쓸 계정 하나를 고른다. 돌려주는 값: { 이름, 집, 메일, 몫, 까닭 }.
 * 읽기 · 확인하기 · 기본있음은 시험이 바꿔 끼운다. 가짜 agy(.js)로 시험할 때는 기본 로그인 확인을 건너뛴다. */
/* 서버 단일 계정(SYNK_AGY_SINGLE_ACCOUNT=1): 장부 · 계정 폴더 · 몫 읽기 없이 지금 HOME의 agy 로그인을 그대로 쓴다(tools/서버자동화). */
const 단일계정 = () => ({ 이름: '기본', 집: null, 몫: null, 까닭: '단일계정' });

/* 이 PC에서 지금 그 계정으로 부르고 있는 수(12-07). 부르는 프로세스가 표시 파일을 두고(부르기시작) 끝나면 지운다.
 * 죽은 프로세스의 표시와 2시간 넘은 표시는 세지 않고 지운다(강제 종료 · 정전에도 수가 쌓이지 않게). 시각은 늘 실제 시각으로 잰다. */
const 표시수명Ms = 2 * 60 * 60_000;
const 동시폴더 = () => process.env.SYNK_AGY_INFLIGHT_DIR || path.join(공용임시(), 'synk-agy-inflight');
const 칸머리 = (계정) => `${crypto.createHash('sha1').update(칸이름(계정)).digest('hex').slice(0, 12)}-`;
function 살았나(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
}
function 부르는중수(계정, { 폴더 = 동시폴더() } = {}) {
  const 머리 = 칸머리(계정);
  let 이름들;
  try { 이름들 = fs.readdirSync(폴더); } catch { return 0; }
  let 수 = 0;
  for (const n of 이름들) {
    if (!n.startsWith(머리) || !n.endsWith('.json')) continue;
    const 파일 = path.join(폴더, n);
    const pid = Number(n.slice(머리.length).split('-')[0]);
    let 때;
    try { 때 = fs.statSync(파일).mtimeMs; } catch { continue; }
    if (!Number.isInteger(pid) || pid <= 0 || Date.now() - 때 > 표시수명Ms || !살았나(pid)) {
      try { fs.unlinkSync(파일); } catch { /* 다른 프로세스가 먼저 지웠다 */ }
      continue;
    }
    수 += 1;
  }
  return 수;
}
/* 부르기 직전에 표시를 두고, 돌려준 함수로 지운다(여러 번 불러도 한 번만 지운다). 표시를 못 두면 아무것도 막지 않는다. */
function 부르기시작(계정, { 폴더 = 동시폴더(), pid = process.pid } = {}) {
  const 파일 = path.join(폴더, `${칸머리(계정)}${pid}-${crypto.randomBytes(4).toString('hex')}.json`);
  try {
    fs.mkdirSync(폴더, { recursive: true });
    fs.writeFileSync(파일, JSON.stringify({ pid, 때: Date.now() }), 'utf8');
  } catch { return () => {}; }
  let 지움 = false;
  return () => { if (지움) return; 지움 = true; try { fs.unlinkSync(파일); } catch { /* 이미 없음 */ } };
}

/* 막힌 계정을 쉼분[꼴]만큼 쉬게 한다(12-07). 이미 더 길게 쉬는 중이면 줄이지 않는다. 그 계정의 몫 기억도 지워 쉼이 끝나면 다시 읽게 한다.
 * 쓰기 직전에 다시 읽어 다른 프로세스가 적은 칸을 덮지 않는다. 까닭 글의 메일 주소는 가린다. */
function 쉬게(계정, 꼴, 까닭 = '', 지금 = Date.now()) {
  const 분 = 쉼분[꼴];
  if (!분) throw new Error(`모르는 쉼 꼴 「${꼴}」 — ${Object.keys(쉼분).join(' · ')}`);
  const 칸 = 칸이름(계정);
  const 기억 = 기억읽기();
  const 까지 = 지금 + 분 * 60_000;
  const 옛 = 기억.쉼[칸];
  if (!(옛 && 옛.까지 >= 까지)) 기억.쉼[칸] = { 까지, 꼴, 까닭: String(까닭 || '').replace(/[^\s@()<>]+@[^\s@()<>]+/g, '(메일)').slice(0, 300) };
  delete 기억.몫[칸];
  기억쓰기(기억);
  return 기억.쉼[칸];
}
/* 쉬던 계정으로 부른 호출이 성공했으면 쉼을 푼다 — 그 계정이 돌아왔다 */
function 쉼풀기(계정) {
  const 기억 = 기억읽기();
  if (!기억.쉼[칸이름(계정)]) return false;
  delete 기억.쉼[칸이름(계정)];
  기억쓰기(기억);
  return true;
}
const 쉬는중 = (계정, 지금 = Date.now(), 기억 = 기억읽기()) => {
  const s = 기억.쉼[칸이름(계정)];
  return s && s.까지 > 지금 ? s : null;
};

/* 쓸 계정 하나를 고른다(12-07 역할 차례). 돌려주는 값: { 이름, 집, 메일, 몫, 까닭, 확인토큰?, 쉬던? }.
 * 역할: 받은 값 · SYNK_AGY_ROLE · 없으면 기본(tools/lib/제미나이역할.js). 제외: 이 요청이 이미 막힌 계정(칸 이름이나 계정) — 넘김에 쓴다.
 * 첫 바퀴는 쉬는 계정과 동시 상한에 찬 계정을 뒤로 밀고, 다른 계정이 모두 못 쓰면 둘째 바퀴에서 민 계정을 본다.
 * 몫 바닥 · 로그인 확인 실패 기억은 두 바퀴 모두 지킨다. 부르는중 · 지금(멈춘 시각) · 시계(흐르는 시각)는 시험이 바꿔 끼운다. */
function 고르기({ 지금, 시계 = 지금 === undefined ? () => Date.now() : () => 지금, 목록: 받은목록, 읽기 = 몫읽기, 확인하기 = (a) => 읽어보기(a), 기본있음 = () => 가짜agy() || 기본로그인있음(),
  역할: 받은역할, 제외 = [], 부르는중 = (a) => 부르는중수(a) } = {}) {
  // 서버 홈(SYNK_AGY_HOMES)이 있으면 그 홈들끼리만 돈다 — Windows 계정 폴더 · 키링 기본 로그인으로 넘어가지 않는다(12-11).
  const 로그인된서버홈 = 받은목록 ? [] : 서버홈목록().filter(서버홈쓸수있나);
  // 단일 계정 모드는 쓸 서버 홈이 없을 때만 그대로다 — 계정 폴더 목록(계정들())은 그 밖일 때만 읽는다(GPT GA13).
  if (process.env.SYNK_AGY_SINGLE_ACCOUNT === '1' && !로그인된서버홈.length) return 단일계정();
  // settings.json이 불안전한 서버 홈은 /usage도 띄우지 않고 뺀다. 모두 불안전하면 몫 읽기 · 모델 호출 없이 바로 설정 오류다(GPT GA4).
  const 불안전 = new Map(로그인된서버홈.map((a) => [칸이름(a), 서버홈설정안전(a)]).filter(([, r]) => !r.안전));
  const 서버홈들 = 로그인된서버홈.filter((a) => !불안전.has(칸이름(a)));
  if (로그인된서버홈.length && !서버홈들.length) throw new Error([...불안전.values()][0].까닭);
  // 역할 이름을 먼저 확인한다 — 오타가 조용히 기본 차례로 가지 않게 멈춘다
  const 역할 = 제미나이역할.역할정하기(받은역할 ?? process.env.SYNK_AGY_ROLE);
  const 서버길 = 서버홈들.length > 0;
  const 목록 = 서버길 ? 서버홈들 : (받은목록 ?? 계정들());
  const 기본칸 = 목록.find((a) => !a.집) || { 이름: '기본', 집: null };
  // 기본 계정을 돌려주는 모든 길은 기본 로그인이 있을 때만 돌려준다(Fable 3). 사정은 계정 폴더마다 못 쓴 까닭이다(12-16 — 멈출 때 함께 말한다)
  const 기본으로 = (까닭, 몫 = null, 사정 = []) => {
    if (!기본있음()) throw new Error(기본없음말({ 사정 }));
    return { ...기본칸, 몫, 까닭 };
  };
  const 지정 = String(process.env.SYNK_AGY_ACCOUNT || '').trim().toLowerCase();
  if (지정) {
    // 전체 메일이 맞는 계정이 먼저다. 앞부분 · 폴더 이름만 맞는 계정이 둘 이상이면 고르지 않고 멈춘다(GPT GA6).
    const 메일로 = 목록.filter((a) => (a.메일 || '').toLowerCase() === 지정);
    const 찾은것 = 메일로.length ? 메일로 : 목록.filter((a) => a.이름.toLowerCase() === 지정 || (a.폴더이름 || '') === 지정);
    const 불안전지정 = 로그인된서버홈.find((a) => 불안전.has(칸이름(a)) && a.이름.toLowerCase() === 지정);
    if (!찾은것.length && 불안전지정) throw new Error(불안전.get(칸이름(불안전지정)).까닭);
    if (!찾은것.length) throw new Error(`SYNK_AGY_ACCOUNT=${지정}인 agy 계정이 없다 — 있는 계정: ${목록.map((a) => a.메일 || a.이름).join(' · ')}`);
    if (찾은것.length > 1) throw new Error(`SYNK_AGY_ACCOUNT=${지정}에 맞는 agy 계정이 ${찾은것.length}개다 — 전체 메일로 지정한다: ${찾은것.map((a) => a.메일 || a.이름).join(' · ')}`);
    const 고른 = 찾은것[0];
    if (!고른.집 && !고른.서버홈) return 기본으로('지정');
    const 토큰 = 토큰표(고른);
    // 계정 폴더는 요청을 보내기 전에 실제 로그인이 이름표와 같은지 확인한다(GPT 다시 GA5). 몫 꼴을 못 읽어도 로그인이 맞으면 쓴다(3차 GA3).
    const 확인 = 확인하기(고른);
    if (!확인?.확인 && 고른.서버홈) throw new Error(`agy 서버 홈 ${고른.이름}의 로그인을 확인하지 못했다 — 그 홈에 agy로 다시 로그인한다`);
    if (확인?.늦음) throw new Error(`agy 계정 폴더 ${고른.메일 || 고른.이름}의 로그인을 확인하지 못했다 — PC가 붐벼 제때 끝나지 않았다. 잠시 뒤 다시 부른다`);
    if (!확인?.확인) throw new Error(`agy 계정 폴더 ${고른.메일 || 고른.이름}의 로그인을 확인하지 못했다 — 실제 로그인이 이름표와 다르거나 로그인이 풀렸다. node tools/agy폴더로그인.js ${고른.폴더이름 || ''}로 다시 로그인한다`);
    return { ...고른, 몫: 확인.몫 || null, 까닭: '지정', 확인토큰: 토큰 };
  }
  if (서버길 && 목록.length === 1) return { ...목록[0], 몫: null, 까닭: '계정 하나' };
  if (목록.length === 1) return 기본으로('계정 하나');
  // 역할 차례: 표의 계정 폴더(표 차례) → 표에 없는 폴더 → 기본 로그인(사람이 쓰는 agy 창과 같은 로그인이라 맨 뒤). 이 요청에서 막힌 계정은 뺀다
  const 뺄 = new Set((제외 || []).map((a) => (typeof a === 'string' ? a : 칸이름(a))));
  const 폴더계정 = (a) => Boolean(a.집 || a.서버홈);
  const 차례 = [...제미나이역할.역할차례로(목록.filter(폴더계정), 역할, (a) => a.이름), ...목록.filter((a) => !폴더계정(a))]
    // 구독을 끝낸 PC 계정도 로그인과 수동 지정은 보존한다. 자동 호출과 몫 확인에서만 제외한다.
    // 해지한 Ultra 구독이 끝나는 날 0시(서울)부터는 표시 파일이 없어도 자동으로 뺀다(12-19, tools/lib/제미나이역할.js 구독끝)
    .filter((a) => !뺄.has(칸이름(a)) && !(a.집 && !a.서버홈 && fs.existsSync(path.join(a.집, '자동선택.off')))
      && !제미나이역할.구독끝남(a.이름));
  // 서버 홈마다 본 결과: '바닥'(몫 바닥이 확인됨) · '모름'(몫을 못 읽음 · 로그인 확인 실패 · 바닥 아닌 문턱 아래) — 모두 '바닥'이면 모델을 부르지 않는다(GPT GA1)
  const 서버본 = new Map();
  /* 기억은 계정을 볼 때마다 파일에서 읽고, 확인을 마친 자리에서 바로 적는다(12-25). 붐비면 계정 하나에 1~2분이 걸려, 시작할 때 읽고 끝에 모아 적으면 그 사이
   * 다른 프로세스가 적은 것을 덮거나(GPT agy-unmet23-e GA11) 한도로 지운 몫을 되살린다. 때는 고르기를 시작한 때가 아니라 확인을 마친 때다 */
  const 기록 = (a) => 기억읽기().몫[칸이름(a)];
  const 적기 = (a, 새) => {
    const 기억 = 기억읽기(), 칸 = 칸이름(a), 때 = 시계();
    if (기억.몫[칸]?.때 > 때) return;
    기억.몫[칸] = { 때, ...새 };
    기억쓰기(기억);
  };
  // 소진으로 기억한 창의 풀림 시각이 지났으면 10분 안이어도 기억을 버리고 /usage를 다시 읽는다(GPT r2 GA2 — 09:59 소진 · 10:00 풀림 · 10:01 호출)
  const 살아있는 = (옛) => (옛 && 시계() - 옛.때 < 기억Ms && 소진풀림(옛.값, 시계()) !== '지남' ? 옛 : null);
  // 기억만으로 바닥 판정한 서버 홈 가운데 풀림 시각을 모르는 홈 — 이 기억만으로는 모두바닥을 확정하지 않고 한 번 새로 읽는다(GPT r2 GA2)
  const 기억바닥모름 = new Set();
  // 계정 폴더마다 이번 고르기에서 못 쓴 까닭(12-16). 고르기 결과는 바꾸지 않고, 기본 로그인도 없어 멈출 때 오류 글에만 쓴다
  const 사정 = new Map();
  const 확인실패말 = (r) => (r?.늦음 ? '로그인 확인 늦음(PC 붐빔)' : '로그인 확인 실패');
  /* 한 계정을 살핀다 → 쓸 수 있으면 { 몫, 확인토큰?, 몫모름? }, 못 쓰면 null */
  const 살피기 = (a, { 새로 = false } = {}) => {
    if (!폴더계정(a)) {
      // 기본 계정: 로그인이 없으면 건너뛴다. 몫을 잠깐 못 읽은 것은 바닥이 아니라 그대로 쓴다(Fable 7 — 「다 쓰면 교체」).
      if (!기본있음()) return null;
      // 바닥으로 읽은 기억이 있는 10분 동안만 읽지 않고 건너뛴다. 쓸 만한 몫은 고를 때마다 다시 읽는다 —
      // 기억한 몫으로 골랐다가 부르는 중에 바닥나 실패하는 일을 줄인다(GPT agy-unmet23-k GA1). 폴더 계정과 같은 규칙이다.
      const 옛 = 살아있는(기록(a));
      if (옛 && !쓸만함(옛.값)) return null;
      const 값 = 읽기(a);
      if (값) 적기(a, { 값 });
      if (!값) return { 몫: null, 몫모름: true };
      return 쓸만함(값) ? { 몫: 값 } : null;
    }
    // 계정 폴더 · 서버 홈: 바닥으로 기억한 동안은 건너뛴다. 실패(로그인 확인 실패)도 기억해 같은 10분 안에 되풀이해 띄우지 않는다(Fable 8).
    const 처음 = 기록(a), 옛 = 새로 ? null : 살아있는(처음);
    const 서버표 = (값) => { if (a.서버홈) 서버본.set(칸이름(a), 값); };
    if (옛 && (옛.실패 || !쓸만함(옛.값))) {
      const 바닥 = !옛.실패 && 바닥확인(옛.값);
      if (바닥 && a.서버홈 && 소진풀림(옛.값, 시계()) === '모름') 기억바닥모름.add(칸이름(a));
      서버표(바닥 ? '바닥' : '모름');
      사정.set(칸이름(a), 옛.실패 ? 확인실패말(옛) : 옛.값 ? '몫 바닥' : '몫 못 읽음');
      return null;
    }
    기억바닥모름.delete(칸이름(a));
    // 고를 때마다 실제 로그인이 이름표와 같은지 다시 본다 — 기억한 10분 사이에 폴더 로그인이 바뀌었을 수 있다(Fable 4)
    const 토큰 = 토큰표(a), 전도장 = 확인도장(a); // 이 차례로 읽는다 — 그 뒤에 바뀐 로그인 파일은 보내기 직전 토큰 대조가 잡는다
    // 10분 안에 확인했고 로그인 파일과 이름표가 그때 그대로이며 몫이 넉넉하면 다시 띄우지 않는다(12-25). 다시 로그인하면 도장이 달라지고,
    // 빠듯한 몫은 지금처럼 고를 때마다 읽는다(GPT agy-unmet23-k GA1)
    if (옛 && 전도장 && 옛.도장 === 전도장 && 넉넉함(옛.값)) return { 몫: 옛.값, 확인토큰: 토큰 };
    const 확인 = 확인하기(a);
    const 뒤토큰 = 토큰표(a), 뒤도장 = 확인도장(a);
    if (확인?.늦음) {
      // 시간 안에 확인하지 못했다. 지금 로그인이 마지막으로 확인한 그대로면 틀린 것이 아니라 PC가 붐빈 것이니 그 확인과 몫으로 부른다. 기다리는 사이
      // 다른 프로세스가 확인한 것도 쓰고, 한도로 막혀 지운 것은 쓰지 않는다. 몫을 새로 잰 것이 아니라 기억의 때는 그대로 둔다
      const 앞 = 기록(a);
      if (앞?.값 && 뒤도장 && 앞.도장 === 뒤도장) {
        if (지금쓸만함(앞.값, 시계())) return { 몫: 앞.값, 확인토큰: 뒤토큰 };
        // 아직 바닥이다. 10분 동안 다시 띄우지 않되, 풀린 뒤에는 늦어도 쓸 수 있게 확인한 도장과 풀림 시각을 남긴다
        적기(a, { 값: 앞.값, 도장: 뒤도장 });
        사정.set(칸이름(a), '몫 바닥');
        return null;
      }
      // 기다리는 사이 다른 프로세스가 새로 확인해 적은 몫은 실패로 덮지 않는다
      if (앞?.값 && 앞.때 !== 처음?.때) { 사정.set(칸이름(a), 확인실패말(확인)); return null; }
    }
    if (!확인?.확인) {
      서버표('모름'); 적기(a, { 값: null, 실패: true, ...(확인?.늦음 ? { 늦음: true } : {}) });
      사정.set(칸이름(a), 확인실패말(확인));
      return null;
    }
    // 확인하는 사이 로그인 파일이 바뀌었으면(토큰을 새로 받음) 도장을 남기지 않아 다음에 다시 확인한다
    if (확인.몫) 적기(a, { 값: 확인.몫, ...(뒤도장 && 전도장 === 뒤도장 ? { 도장: 뒤도장 } : {}) });
    서버표(바닥확인(확인.몫) ? '바닥' : '모름');
    if (!쓸만함(확인.몫)) { 사정.set(칸이름(a), 확인.몫 ? '몫 바닥' : '몫 못 읽음'); return null; }
    return { 몫: 확인.몫, 확인토큰: 토큰 };
  };
  const 담기 = (a, r, 까닭) => {
    const 고른 = { ...a, 몫: r.몫, 까닭: r.몫모름 ? '몫을 못 읽음 — 바닥인지 모르니 기본 계정 그대로' : 까닭 };
    if (r.확인토큰 !== undefined) 고른.확인토큰 = r.확인토큰;
    return 고른;
  };
  const 상한 = 동시상한();
  const 밀린 = [];
  let 넘김 = 0;
  let 고름 = null;
  for (const a of 차례) {
    const 쉼 = 쉬는중(a, 시계());
    const 붐빔 = 부르는중(a) >= 상한;
    if (쉼 || 붐빔) { 밀린.push({ a, 쉼, 붐빔 }); continue; }
    const r = 살피기(a);
    if (!r) { 넘김 += 1; continue; }
    const 앞 = [넘김 && '앞 계정 몫 바닥', 밀린.length && '앞 계정 쉼 · 붐빔', 불안전.size && '설정 불안전 홈 건너뜀'].filter(Boolean);
    고름 = 담기(a, r, 앞.length ? `역할 ${역할} — ${앞.join(' · ')} — 다음 계정` : `역할 ${역할} 차례`);
    break;
  }
  // 둘째 바퀴: 쉬거나 붐비는 계정밖에 없으면 그 가운데 차례가 앞선 계정을 그대로 쓴다
  if (!고름) {
    for (const { a, 쉼, 붐빔 } of 밀린) {
      const r = 살피기(a);
      if (!r) continue;
      고름 = 담기(a, r, `역할 ${역할} — 쉬거나 붐비는 계정밖에 없어 그대로(${쉼 ? `${쉼.꼴}로 쉬는 중` : `이 PC에서 ${상한}개 부르는 중`})`);
      if (쉼) 고름.쉬던 = true;
      break;
    }
  }
  // 서버 홈이 모두 바닥인데 그 가운데 풀림 시각을 모르는 기억만으로 바닥이라 본 홈이 있으면, 그 홈을 한 번 새로 읽고서 판정한다(GPT r2 GA2)
  if (!고름 && 서버길 && 차례.length && 차례.every((a) => 서버본.get(칸이름(a)) === '바닥')) {
    for (const a of 차례.filter((x) => 기억바닥모름.has(칸이름(x)))) {
      const r = 살피기(a, { 새로: true });
      if (!r) continue;
      고름 = 담기(a, r, `역할 ${역할} — 풀림 시각을 모르는 바닥 기억을 다시 읽어 보니 쓸 수 있음`);
      break;
    }
  }
  if (!고름 && 서버길) {
    // 살핀 서버 홈이 모두 몫 바닥으로 확인되었으면 모두바닥을 붙인다 — 부르는 쪽이 모델을 부르지 않고 바로 한도 오류로 끝낸다(GPT GA1).
    // 몫을 못 읽어 바닥인지 모르는 홈이 하나라도 있으면 지금처럼 첫 서버 홈으로 시도한다.
    const 모두바닥 = 차례.length > 0 && 차례.every((a) => 서버본.get(칸이름(a)) === '바닥');
    if (모두바닥) return { ...목록[0], 몫: null, 까닭: '모든 서버 계정의 몫이 바닥으로 확인됨', 모두바닥: true };
    // 바닥이 확인되지 않은(몫을 못 읽은 · 문턱 아래일 뿐인) 홈을 차례에서 먼저 고른다 — 제외로 넘긴 뒤에도 목록 첫 줄로 되돌아가지 않게(GPT r2 GA3)
    const 폴백 = 차례.find((a) => 서버본.get(칸이름(a)) !== '바닥') || 차례[0] || 목록[0];
    return { ...폴백, 몫: null, 까닭: '모든 계정의 몫이 바닥이거나 확인되지 않음 — 바닥이 확인되지 않은 서버 계정' };
  }
  if (고름) return 고름;
  // 계정 폴더를 하나도 못 썼다. 기본 로그인마저 없으면 폴더마다 못 쓴 까닭을 오류 글에 함께 적는다(이 요청에서 이미 막혀 뺀 폴더 포함)
  const 폴더사정 = 목록.filter(폴더계정).map((a) => 사정.get(칸이름(a)) || (뺄.has(칸이름(a)) ? '이번 요청에서 막힘' : '확인 안 됨'));
  return 기본으로('모든 계정의 몫이 바닥이거나 확인되지 않음 — 기본 계정', null, 폴더사정);
}

/* 쓴 계정의 기억한 몫을 지운다(그 계정 호출이 실패했을 때 다음 고르기가 다시 읽게). */
function 기억지우기(계정) {
  const 기억 = 기억읽기();
  delete 기억.몫[칸이름(계정)];
  기억쓰기(기억);
}

module.exports = {
  단일계정, 가짜agy, 토큰표, 쓸만함, 계정들, 환경, 설정파일, 안전환경, 로그계정, 계정맞음, 키링로그인있음, 기본로그인있음, 기본없음말, 몫풀기, 읽어보기, 몫읽기,
  고르기, 기억지우기, 로그인됨, 앱폴더, 칸이름, 쉼분, 동시상한, 쉬게, 쉼풀기, 쉬는중, 부르는중수, 부르기시작,
  서버홈목록, 서버홈있나, 서버홈설정안전, 바닥확인,
};
