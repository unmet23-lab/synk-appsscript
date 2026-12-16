// Muse 부르기: Meta muse CLI(`muse exec`, 구독 로그인)를 셸 없이 한 번 부른다(12-04 muse 줄 약속, 설계 6-1 · 6-4 · 6-10).
// 계정은 줄 사용자 HOME의 accounts/<라벨>이다. 부를 때 XDG_CONFIG_HOME을 그 자리로 주면 muse가 로그인 파일(<자리>/muse/auth.json)을 거기서 읽는다.
// 결제한 계정을 바꾸려면 같은 라벨로 다시 로그인하면 된다(로그인 파일만 바뀌고 코드 · 설정은 그대로다).
// 설정의 계정 차례대로, 짧은 창이 100% 아래이고 주간 몫이 stopPct 아래인 첫 계정을 쓴다(부르기gpt 계정고르기와 같은 규칙).
// 도구는 run.toolset으로 웹 검색 · 가져오기 둘만 남긴다. 기본 도구의 파일 읽기 · 찾기로 웹 글의 지시가 작업 폴더 밖(로그인 파일 포함)을
// 읽는 길을 닫는다(12-04 PC 실측). 환경은 처음부터 만든다 — META_API_KEY가 있으면 muse가 구독 로그인보다 먼저 써서 유료 API로 넘어가므로
// API 키 꼴 변수는 하나도 넘기지 않는다. 계정 메일 · 이름 · tier 글은 어디에도 적지 않는다(계정은 라벨로만 부른다).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { 실행 } from './실행.mjs';
import { 마지막JSON } from './부르기grok.mjs';

export const 기본설정 = Object.freeze({ accounts: Object.freeze(['muse1']), model: 'muse-spark-1.3', effort: 'low', maxSteps: 40, stopPct: 95 });
export const 노력들 = Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']);
const 설정칸 = Object.freeze(['accounts', 'model', 'effort', 'maxSteps', 'stopPct']);
const 라벨꼴 = /^[a-z0-9-]{2,24}$/;
const 모델꼴 = /^[a-z0-9][a-z0-9._-]{1,60}$/;
/** 한 회차 출력은 tool.result에 가져온 쪽 전문이 실려 수백 KB다. 끝 사건 · usage는 맨 뒤에 오므로 꼬리를 남긴다. */
export const 출력한도 = 16 * 1024 * 1024;
/** 이 두 -c가 보안의 핵심이다(웹 도구 둘만 · 원격 측정 끔). 시험이 늘 실리는지 지킨다. */
export const 도구묶음 = 'run.toolset=["web_search","web_fetch"]';
export const 원격측정끔 = 'telemetry.enabled=false';
export const 기본실행파일 = '/opt/synk-collect/muse/muse';
/** 몫을 모르는 한도 오류 · 넘은 몫의 풀림을 모를 때 쉬는 시간. */
export const 모름쉼 = 60 * 60e3;
/** 막아 둔 계정 · 멈춘 줄을 로그인 파일이 그대로여도 다시 보는 사이. */
export const 다시보기 = 60 * 60e3;

export const muse경로 = (bin) => bin || process.env.MUSE_BIN || 기본실행파일;

/**
 * 설정의 muse 칸 → { 됨: true, 값 } | { 됨: false, 칸 }. 서버준비.sh의 설정 검사(CONFIG_CHECK_JS)와 같은 꼴만 받는다:
 * 모르는 칸이 있거나 값 꼴이 틀리면 틀림이다. 칸이 없으면 기본값을 쓰고, 같은 계정 라벨이 두 번 오면 한 번만 쓴다.
 */
export function 설정풀기(설정) {
  const 값 = { ...기본설정, accounts: [...기본설정.accounts] };
  if (!설정 || typeof 설정 !== 'object' || !Object.hasOwn(설정, 'muse')) return { 됨: true, 값 };
  const m = 설정.muse;
  if (!m || typeof m !== 'object' || Array.isArray(m)) return { 됨: false, 칸: 'muse' };
  const 모르는 = Object.keys(m).find((k) => !설정칸.includes(k));
  // 칸 이름은 짧고 평범할 때만 알림에 싣는다(서버준비.sh와 같다)
  if (모르는 !== undefined) return { 됨: false, 칸: /^[A-Za-z0-9_.-]{1,40}$/.test(모르는) ? `muse.${모르는}` : 'muse.(모르는 칸)' };
  const 있다 = (k) => Object.hasOwn(m, k);
  const 틀림 = (k) => ({ 됨: false, 칸: `muse.${k}` });
  if (있다('accounts')) {
    if (!Array.isArray(m.accounts) || m.accounts.length < 1 || m.accounts.length > 10 || !m.accounts.every((a) => typeof a === 'string' && 라벨꼴.test(a))) return 틀림('accounts');
    값.accounts = [...new Set(m.accounts)];
  }
  if (있다('model')) { if (typeof m.model !== 'string' || !모델꼴.test(m.model)) return 틀림('model'); 값.model = m.model; }
  if (있다('effort')) { if (!노력들.includes(m.effort)) return 틀림('effort'); 값.effort = m.effort; }
  if (있다('maxSteps')) { if (!Number.isInteger(m.maxSteps) || m.maxSteps < 1 || m.maxSteps > 200) return 틀림('maxSteps'); 값.maxSteps = m.maxSteps; }
  if (있다('stopPct')) { if (!Number.isInteger(m.stopPct) || m.stopPct < 50 || m.stopPct > 100) return 틀림('stopPct'); 값.stopPct = m.stopPct; }
  return { 됨: true, 값 };
}

/** <HOME>/accounts/<라벨>의 실제 자리(라벨 꼴이 틀리거나 없으면 null). 정션 · 고리를 풀어 실제 경로로 준다(gpt 계정자리와 같다). */
export function 계정자리(홈, 라벨) {
  if (typeof 라벨 !== 'string' || !라벨꼴.test(라벨)) return null;
  try { return fs.realpathSync.native(path.join(홈, 'accounts', 라벨)); } catch { return null; }
}
export const 로그인파일 = (자리) => path.join(자리, 'muse', 'auth.json');
export const 로그인있나 = (자리) => !!자리 && fs.existsSync(로그인파일(자리));
/**
 * 로그인 파일을 마지막으로 바꾼 때(ms). 없으면 null. 줄은 이 값을 막은 때 · 멈춘 때와 견주어 같은 라벨로 다시 로그인했는지 본다.
 */
export function 로그인때(자리) {
  if (!자리) return null;
  try { return fs.statSync(로그인파일(자리)).mtimeMs; } catch { return null; }
}

/** 자식 환경은 처음부터 만든다 — API 키 · 토큰 · 다른 변수를 넘기지 않는다. TMPDIR은 작업 폴더가 아니다(같으면 muse가 거절한다). */
export function 환경(홈, 자리) {
  const env = { HOME: 홈, XDG_CONFIG_HOME: 자리, PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', TZ: 'Asia/Seoul', TMPDIR: os.tmpdir() };
  for (const k of ['SystemRoot', 'windir']) if (process.env[k]) env[k] = process.env[k]; // 시험(Windows)에서만 있다
  return env;
}

/** 머리 없는 exec 인자(12-04 실측 muse 1.4.25 꼴 그대로). 셸 없이 넘기므로 -c 값의 따옴표는 글자 그대로 간다. */
export function 인자({ 모델, 노력, 걸음, 스키마파일, 지시문파일, 판정용 }) {
  return ['exec', '--json', '--model', 모델, '--reasoning-effort', 노력, '--contributor-mode', 'off',
    '--no-session-log', '--no-foreign-personal-context',
    '--disable-shell', '--disable-write', '--disable-request-user-input', '--disable-reminders',
    '--approval-mode', 'never', '--approval-judge', 'off',
    '-c', 판정용 ? 'run.toolset=[]' : 도구묶음, '-c', 원격측정끔,
    '--max-model-steps', String(걸음), '--output-schema', 스키마파일, '--prompt-file', 지시문파일];
}

/**
 * JSONL 출력에서 마지막 끝 사건(run.terminal.*)과 마지막 몫 사건(run.usage)을 줄 차례로 꺼낸다 → { 끝, usage }.
 * 끝 = { 종류: 'completed' | 'failed' | …, 글, 까닭 }. sequence는 흐름마다 따로 세므로 보지 않는다. 읽지 못하는 줄(꼬리만 남겨 잘린 첫 줄 등)은 건너뛴다.
 * 가져온 쪽 글은 tool.result 줄의 JSON 글자열 안에 있어 줄을 가르지 못한다.
 */
export function 사건읽기(out) {
  let 끝 = null, usage = null;
  for (const 줄 of String(out || '').split('\n')) {
    if (!줄.includes('run.terminal.') && !줄.includes('run.usage')) continue; // 큰 tool.result 줄을 다 풀지 않는다
    const s = 줄.trim();
    if (!s.startsWith('{')) continue;
    let e; try { e = JSON.parse(s); } catch { continue; }
    const 종류 = typeof e?.payload_type === 'string' ? e.payload_type : '';
    const p = e?.payload && typeof e.payload === 'object' && !Array.isArray(e.payload) ? e.payload : {};
    if (종류.startsWith('run.terminal.')) 끝 = { 종류: 종류.slice('run.terminal.'.length), 글: typeof p.text === 'string' ? p.text : null, 까닭: typeof p.reason === 'string' ? p.reason : null };
    else if (종류 === 'run.usage') usage = p;
  }
  return { 끝, usage };
}

/** run.usage의 models[]를 더한다 → { input, cached, output, reasoning, calls } | null. */
export function 토큰합(usage) {
  if (!Array.isArray(usage?.models)) return null;
  const 합 = { input: 0, cached: 0, output: 0, reasoning: 0, calls: 0 };
  const 수 = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
  for (const m of usage.models) {
    if (!m || typeof m !== 'object') continue;
    합.input += 수(m.input_tokens); 합.cached += 수(m.cached_tokens); 합.output += 수(m.output_tokens); 합.reasoning += 수(m.reasoning_tokens); 합.calls += 수(m.calls);
  }
  return 합;
}

const 퍼센트 = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const 때ms = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

/**
 * allowance → { windowUsedPct, windowResetsAt, weeklyUsedPct, weeklyResetsAt }(풀림은 ms). run.usage의 snake_case(used_percent · resets_at_ms)와
 * usage --json의 camelCase(usedPercent · resetsAtMs)를 함께 읽는다. 사용률이 하나도 없으면 null. tier는 읽지 않는다.
 */
export function 몫풀기(a) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
  const 창 = (w) => (w && typeof w === 'object' ? { pct: 퍼센트(w.used_percent ?? w.usedPercent), 풀림: 때ms(w.resets_at_ms ?? w.resetsAtMs) } : { pct: null, 풀림: null });
  const 짧은 = 창(a.window), 주간 = 창(a.weekly);
  if (짧은.pct == null && 주간.pct == null) return null;
  return { windowUsedPct: 짧은.pct, windowResetsAt: 짧은.풀림, weeklyUsedPct: 주간.pct, weeklyResetsAt: 주간.풀림 };
}

/**
 * 몫이 문턱을 넘었으면 그 계정을 다시 쓸 수 있는 때(ms), 아니면 null. 짧은 창 ≥ 100이면 그 풀림, 주간 ≥ stopPct면 그 풀림이고
 * 둘 다면 늦은 쪽이다. 풀림을 모르거나 이미 지났으면 지금부터 1시간 뒤로 본다.
 */
export function 막힘풀림(몫, stopPct, 지금) {
  if (!몫) return null;
  const 때들 = [];
  if (몫.windowUsedPct != null && 몫.windowUsedPct >= 100) 때들.push(몫.windowResetsAt);
  if (몫.weeklyUsedPct != null && 몫.weeklyUsedPct >= stopPct) 때들.push(몫.weeklyResetsAt);
  if (!때들.length) return null;
  return Math.max(...때들.map((t) => (Number.isFinite(t) && t > 지금 ? t : 지금 + 모름쉼)));
}

// CLI가 낸 글 가르기(12-04 실측 글 · 약속). 모델이 쓴 답과 가져온 쪽 글은 넣지 않는다 — 공모 · 정보 글에 흔한 「한도」 · 「429」 낱말로 계정을 막지 않게.
// 요청 id는 숫자 토막이 401 · 429로 읽히지 않게 먼저 지운다. 걸음 · 문맥 · 출력 한도는 몫이 아니다.
const 걸음글 = /did not reach a terminal state within \d+ step|max(?:imum)?[ _-]?(?:model[ _-]?)?steps? (?:reached|exceeded)/i;
const 모델글 = /does not exist or you lack access|model `[^`\n]{1,80}` (?:does not exist|is not available|is unavailable|was not found|not found)|unknown model\b/i;
const 로그인글 = /missing meta credentials|no meta credentials|not logged in|`?muse login`?|credentials (?:are |were )?(?:invalid|expired|missing|not found)|unauthori[sz]ed|\b401\b|token (?:has )?expired|session expired|please (?:re-?)?log ?in/i;
const 한도글 = /allowance|usage[ _-]?limit|rate[ _-]?limit|quota|\b429\b|too many requests|exceeded/i;
// 한도가 아닌 말은 꼬리 낱말이 이어져도(「output limit exceeded」) 한 덩이로 지운다 — 남은 「exceeded」가 몫 한도로 읽히지 않게.
const 끝낱말 = String.raw`\b(?:limits?|exceeded|reached|overflow(?:ed)?|truncated|too long)\b(?:[\s_:,-]+(?:limits?|exceeded|reached|overflow(?:ed)?|truncated|too long)\b)*`;
const 한도아님 = new RegExp([
  String.raw`\b(?:max(?:imum)?[ _-]?)?(?:number of )?(?:model[ _-]?)?(?:steps?|turns?)\b[^.\n]{0,40}?` + 끝낱말,
  String.raw`\bcontext\b[^.\n]{0,40}?` + 끝낱말,
  String.raw`\b(?:tool[ _-]?)?output\b[^.\n]{0,40}?` + 끝낱말,
  String.raw`\bmax(?:imum)?[ _-]?(?:output[ _-]?)?tokens?\b[^.\n]{0,40}?` + 끝낱말,
  String.raw`\btoken limit for (?:the )?(?:prompt|context)\b`,
].join('|'), 'gi');
const 요청id = /\[?request[_ -]?id[=:]\s*[^\]\s]*\]?/gi;

/** CLI 오류 글 → STEP_LIMIT · MODEL_UNAVAILABLE · LOGIN_EXPIRED · QUOTA | null. */
export function 오류가르기(글) {
  const s = String(글 || '').replace(요청id, ' ');
  if (!s.trim()) return null;
  if (걸음글.test(s)) return 'STEP_LIMIT';
  if (모델글.test(s)) return 'MODEL_UNAVAILABLE';
  if (로그인글.test(s)) return 'LOGIN_EXPIRED';
  if (한도글.test(s.replace(한도아님, ' '))) return 'QUOTA';
  return null;
}

/**
 * `muse usage --json`(모델 회차 없음, exec와 같은 환경)으로 몫을 읽는다 → 몫 | { 로그인: false } | null(모름 → 그 계정을 쓴다).
 * 로그인이 없으면 stderr 「not logged in」 · 끝 코드 1이다. 실행 파일이 없거나 · 시간이 넘거나 · 꼴이 틀리면 null이다.
 */
export async function 몫읽기({ bin, 홈, 계정자리: 자리, 시간ms = 20e3 }) {
  const r = await 실행(muse경로(bin), ['usage', '--json'], { env: 환경(홈, 자리), cwd: 홈, 시간ms, 출력한도: 256 * 1024 });
  if (r.끊김 || r.오류) return null;
  if (r.code !== 0) return 로그인글.test(String(r.err || '').slice(-4000)) ? { 로그인: false } : null;
  let j; try { j = JSON.parse(String(r.out || '').trim()); } catch { j = 마지막JSON(r.out); }
  const 몫 = 몫풀기(j?.allowance);
  if (몫) return 몫;
  return typeof j?.reason === 'string' && 로그인글.test(j.reason) ? { 로그인: false } : null;
}

/**
 * 쓸 계정을 고른다 → { 계정, 자리, 몫, 본, 로그인수, 풀림, 다시볼 }. 설정 차례대로 본다:
 * 로그인 파일이 없으면 건너뛴다(로그인 수에 안 셈). 줄 상태의 login:false도 건너뛴다. 이번 깸에 이미 부른 계정(뺄계정)과
 * until이 아직 앞인 계정도 건너뛴다. 다만 막은 때(blockedAt) 뒤에 로그인 파일이 바뀌었거나(같은 라벨로 다시 로그인) 막은 지 1시간이 지난 계정은
 * login:false · until을 보지 않고 여느 계정처럼 몫을 읽어 새로 정하며, 그 이름을 다시볼에 담는다(부른 쪽이 앞 막힘 표시를 지운다).
 * 남은 시간 안에서 몫을 읽어 로그인이 없다고 하면 본에 새로(login:false로 적을 것)를,
 * 짧은 창 ≥ 100이거나 주간 ≥ stopPct면 본에 until(그 풀림 시각)을 남기고 건너뛴다. 몫을 못 읽으면 그 계정을 쓴다(부른 뒤 오류가 나면 그때 막는다).
 */
export async function 계정고르기({ 계정들, stopPct, 홈, bin, 지금, 막힌계정 = {}, 뺄계정 = [], 몫읽기함수 = 몫읽기 }) {
  const 본 = [], 다시볼 = [];
  let 로그인수 = 0, 풀림 = null;
  const 이른 = (t) => { if (Number.isFinite(t) && t > 지금) 풀림 = 풀림 == null ? t : Math.min(풀림, t); };
  for (const 이름 of 계정들) {
    const 자리 = 계정자리(홈, 이름);
    if (!로그인있나(자리)) { 본.push({ 이름, 로그인: false }); continue; }
    let 막힘 = 막힌계정[이름];
    if (Number.isFinite(막힘?.blockedAt) && ((로그인때(자리) ?? -Infinity) > 막힘.blockedAt || 지금 - 막힘.blockedAt >= 다시보기)) { 다시볼.push(이름); 막힘 = undefined; }
    if (막힘?.login === false) { 본.push({ 이름, 로그인: false, 막힘: 'LOGIN_EXPIRED' }); continue; }
    // 이번 깸에 한도로 막은 계정도 until이 있으니 뺄계정보다 먼저 본다(가장 이른 풀림에 든다)
    if (막힘?.until && 막힘.until > 지금) { 로그인수 += 1; 본.push({ 이름, 막힘: 'QUOTA', until: 막힘.until }); 이른(막힘.until); continue; }
    if (뺄계정.includes(이름)) { 로그인수 += 1; 본.push({ 이름, 뺌: true }); continue; }
    const 몫 = await 몫읽기함수({ bin, 홈, 계정자리: 자리 });
    if (몫?.로그인 === false) { 본.push({ 이름, 로그인: false, 막힘: 'LOGIN_EXPIRED', 새로: true }); continue; }
    로그인수 += 1;
    const until = 막힘풀림(몫, stopPct, 지금);
    if (until != null) { 본.push({ 이름, 몫, until }); 이른(until); continue; }
    본.push({ 이름, 몫 });
    return { 계정: 이름, 자리, 몫, 본, 로그인수, 풀림, 다시볼 };
  }
  return { 계정: null, 자리: null, 몫: null, 본, 로그인수, 풀림, 다시볼 };
}

/** 끝 사건의 답 글(출력 스키마 꼴 JSON 글) → 객체. 바로 읽히지 않으면 글 안의 마지막 JSON 덩이(울타리 안을 먼저)를 본다. */
function 답읽기(글) {
  if (typeof 글 !== 'string' || !글.trim()) return null;
  let o = null;
  try { o = JSON.parse(글.trim()); } catch { o = 마지막JSON(글); }
  return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
}

/**
 * 한 번 부른다 → { 됨, code, 답, 원문, 토큰, 몫, 걸린ms }.
 * code: LOGIN_EXPIRED · QUOTA · MODEL_UNAVAILABLE · STEP_LIMIT · TIMEOUT · BAD_OUTPUT · NOT_INSTALLED · CLI_FAILED.
 * 회차마다 빈 작업 폴더를 <HOME>/work/ 아래에 새로 만들어 cwd로 쓰고, 지시문은 cwd 밖의 다른 임시 폴더에 둔다. 둘 다 끝에 지운다.
 * 가르는 글은 CLI가 낸 것뿐이다: 끝 사건이 있으면 그 까닭, 없을 때만(로그인 없음 등은 JSONL 없이 끝난다) 표준 오류다.
 */
export async function 무스부르기({ bin, 홈, 계정자리: 자리, 프롬프트, 스키마파일, 모델, 노력, 걸음, 시간ms, 지금 = Date.now, 판정용 = false }) {
  const 실행파일 = muse경로(bin);
  if (!fs.existsSync(실행파일)) return { 됨: false, code: 'NOT_INSTALLED', 걸린ms: 0 };
  const 작업뿌리 = path.join(홈, 'work');
  fs.mkdirSync(작업뿌리, { recursive: true, mode: 0o700 });
  const 작업폴더 = fs.realpathSync.native(fs.mkdtempSync(path.join(작업뿌리, 'run-')));
  let 지시곳 = null;
  const 시작 = 지금();
  try {
    지시곳 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-muse-prompt-'));
    const 지시문파일 = path.join(지시곳, 'prompt.md');
    fs.writeFileSync(지시문파일, 프롬프트, { encoding: 'utf8', mode: 0o600 });
    const r = await 실행(실행파일, 인자({ 모델, 노력, 걸음, 스키마파일, 지시문파일, 판정용 }), { env: 환경(홈, 자리), cwd: 작업폴더, 시간ms, 출력한도 });
    const 걸린ms = 지금() - 시작;
    const { 끝, usage } = 사건읽기(r.out);
    const 기록 = { 토큰: 토큰합(usage), 몫: 몫풀기(usage?.allowance), 걸린ms };
    if (r.끊김) return { 됨: false, code: 'TIMEOUT', ...기록 };
    if (r.오류 === 'ENOENT') return { 됨: false, code: 'NOT_INSTALLED', ...기록 };
    if (끝?.종류 === 'completed') {
      const 답 = 답읽기(끝.글);
      return 답 ? { 됨: true, code: null, 답, 원문: 끝.글, ...기록 } : { 됨: false, code: 'BAD_OUTPUT', 원문: 끝.글, ...기록 };
    }
    const 글 = 끝 ? 끝.까닭 || '' : String(r.err || '').slice(-4000);
    return { 됨: false, code: 오류가르기(글) || (!끝 && r.code === 0 ? 'BAD_OUTPUT' : 'CLI_FAILED'), ...기록 };
  } finally {
    for (const d of [작업폴더, 지시곳]) if (d) try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* 임시 폴더 */ }
  }
}
