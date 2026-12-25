// GPT 부르기: codex CLI(구독 기기 로그인)를 셸 없이 한 번 부른다(설계 6-1 · 6-4 · 6-10).
// 계정은 줄 사용자 HOME의 .codex-<이름>이고, 설정의 계정 목록 순서대로 주간 몫이 문턱 아래인 첫 계정을 쓴다(PC codex계정.js의 순환과 같다).
// 웹 검색 말고는 도구를 모두 끈다 — 웹 글의 지시로 로그인 파일을 읽는 길을 닫는다(12-03 서버 설치 결정, codex 0.172.0에서 이름 확인).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { 실행, 명령꼴 } from './실행.mjs';

export const GPT모델 = 'gpt-6.3-astra';
export const 도구끄기 = Object.freeze(['--ignore-user-config', '--ignore-rules', '--disable', 'shell_tool', '--disable', 'apps', '--disable', 'plugins',
  '--disable', 'memories', '--disable', 'browser_use', '--disable', 'computer_use', '--disable', 'in_app_browser']);
/** 주간 몫 문턱(설계 6-10, 벤치마킹은 오리진 RSI v2 1.2에서 85 → 90): 벤치마킹 90, 수집 95, 판정 98. */
export const 문턱 = Object.freeze({ benchmark: 90, 수집: 95, 판정: 98 });

const 한도문구 = /(hit|reached) your usage limit|usage_limit_reached/i;
const 로그인문구 = /not logged in|please (re-?)?log ?in|401 unauthorized|refresh token|token (has )?expired/i;

export const codex경로 = (bin) => bin || process.env.CODEX_BIN || 'codex';

/** <HOME>/.codex-<이름>의 실제 자리(없으면 null). */
export function 계정자리(홈, 이름) {
  if (typeof 이름 !== 'string' || !/^[a-z0-9-]{2,24}$/.test(이름)) return null;
  try { return fs.realpathSync.native(path.join(홈, '.codex-' + 이름)); } catch { return null; } // 정션을 풀어 실제 경로로(현장 카드 OPS-CLI-03)
}
export const 로그인있나 = (자리) => !!자리 && fs.existsSync(path.join(자리, 'auth.json'));

/** 자식 환경은 처음부터 만든다 — API 키 · 토큰 · 다른 변수를 넘기지 않는다. */
export function 환경(홈, codexHome) {
  const env = { HOME: 홈, CODEX_HOME: codexHome, PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', TZ: 'Asia/Seoul' };
  for (const k of ['SystemRoot', 'windir']) if (process.env[k]) env[k] = process.env[k]; // 시험(Windows)에서만 있다
  return env;
}

export function 인자({ 빈곳, 스키마, 답파일, 판정 = false }) {
  return ['exec', '--skip-git-repo-check', '--ephemeral', '--json', '-s', 'read-only', '-C', 빈곳,
    '-m', GPT모델, '-c', `model_reasoning_effort="${판정 ? 'medium' : 'high'}"`, '-c', `web_search="${판정 ? 'disabled' : 'live'}"`,
    ...도구끄기, '--output-schema', 스키마, '-o', 답파일, '-'];
}

/** codex 자신이 낸 오류 문장들(모델 답과 모델이 읽은 글은 보지 않는다 — codex계정.js 코덱스오류와 같다). */
export function 오류문장(out, err) {
  const 문장 = [];
  for (const 줄 of String(err || '').replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/)) {
    const m = /^(?:ERROR|Error):\s*(.+)$/.exec(줄);
    if (m) 문장.push(m[1]);
  }
  for (const 줄 of String(out || '').split(/\r?\n/)) {
    if (!줄.startsWith('{')) continue;
    let e; try { e = JSON.parse(줄); } catch { continue; }
    const 글 = e?.type === 'error' ? e.message : e?.type === 'turn.failed' ? e.error?.message : null;
    if (typeof 글 === 'string') 문장.push(글);
  }
  return 문장;
}

/** "try again at …" · "try again in …" → 풀리는 시각(ms). 못 읽으면 null. */
export function 풀리는시각(글, 지금 = Date.now()) {
  const at = /try again at ([^\n.]+?(?:AM|PM))/i.exec(글);
  if (at) {
    const 글자 = at[1].replace(/(\d+)(st|nd|rd|th)\b/i, '$1').trim();
    const 시만 = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(글자);
    if (시만) {
      // 시각만 오면 한국 시각으로 읽고, 이미 지났으면 다음 날이다.
      const d = new Date(지금 + 9 * 3600e3);
      let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), (Number(시만[1]) % 12) + (/pm/i.test(시만[3]) ? 12 : 0), Number(시만[2])) - 9 * 3600e3;
      if (t <= 지금) t += 24 * 3600e3;
      return t;
    }
    const ms = Date.parse(글자);
    if (Number.isFinite(ms)) return ms;
  }
  const inn = /try again in ([^\n.]+)/i.exec(글);
  if (inn) {
    const 단위 = { day: 864e5, hour: 36e5, minute: 6e4, second: 1e3 };
    let ms = 0;
    for (const [, n, u] of inn[1].matchAll(/(\d+)\s*(day|hour|minute|second)s?/gi)) ms += Number(n) * 단위[u.toLowerCase()];
    if (ms) return 지금 + ms;
  }
  return null;
}

const 초를ms = (v) => { if (v == null || v === '') return null; const t = typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v); return Number.isFinite(t) ? t : null; };

/** account/rateLimits/read 결과 → { weeklyUsedPct, weeklyResetsAt, sessionUsedPct, sessionResetsAt, 손상창 }(subscription-common codexWindows와 같은 셈). */
export function 몫풀기(r) {
  const snap = r?.rateLimits || Object.values(r?.rateLimitsByLimitId || {})[0] || null;
  if (!snap || typeof snap !== 'object') return null;
  const 창들 = [snap.primary, snap.secondary].filter(Boolean);
  const weekly = 창들.find((w) => Number(w.windowDurationMins) >= 6 * 1440) || null;
  const session = 창들.find((w) => w !== weekly) || null;
  const pct = (w) => (w && typeof w.usedPercent === 'number' && Number.isFinite(w.usedPercent) && w.usedPercent >= 0 && w.usedPercent <= 100 ? w.usedPercent : null);
  const weeklyUsedPct = pct(weekly);
  const sessionUsedPct = pct(session);
  const 손상창 = Boolean((weekly && weeklyUsedPct == null) || (session && sessionUsedPct == null));
  return {
    weeklyUsedPct, weeklyResetsAt: 초를ms(weekly?.resetsAt),
    sessionUsedPct, sessionResetsAt: 초를ms(session?.resetsAt),
    손상창,
    reached: Boolean(snap.rateLimitReachedType) || snap.spendControlReached === true,
  };
}

/** codex app-server에 몫을 묻는다(토큰 0). 못 읽으면 null이고, 까닭 한 줄을 못읽은까닭에 넘긴다(다시 로그인할 일인지 가르려고). */
export function 몫읽기({ bin, 홈, codexHome, 시간ms = 20000, 못읽은까닭 = () => {} }) {
  return new Promise((resolve) => {
    const [command, argv] = 명령꼴(codex경로(bin), ['app-server']);
    let 버퍼 = '', 끝 = false, child = null;
    const 마침 = (값, 까닭 = null) => {
      if (끝) return;
      끝 = true; clearTimeout(시계);
      if (값 == null) 못읽은까닭(까닭 || '답에 사용량이 없음');
      try { child?.stdin.end(); } catch { /* 닫힘 */ }
      try { child?.kill(); } catch { /* 끝남 */ }
      resolve(값);
    };
    const 시계 = setTimeout(() => 마침(null, `${Math.round(시간ms / 1000)}초 안에 답이 없음`), 시간ms);
    const 보내기 = (m) => { try { child.stdin.write(JSON.stringify(m) + '\n'); } catch { /* 닫힘 */ } };
    try {
      child = spawn(command, argv, { env: 환경(홈, codexHome), cwd: os.tmpdir(), windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch (e) { 마침(null, `실행하지 못함(${e?.code || '모름'})`); return; }
    child.on('error', (e) => 마침(null, `실행하지 못함(${e?.code || '모름'})`));
    child.on('close', (code) => 마침(null, `답하기 전에 끝남(끝 코드 ${code ?? '없음'})`));
    child.stdin.on('error', () => { /* 먼저 끝난 자식 */ });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      버퍼 += d;
      let i;
      while ((i = 버퍼.indexOf('\n')) >= 0) {
        const 줄 = 버퍼.slice(0, i).trim();
        버퍼 = 버퍼.slice(i + 1);
        let m; try { m = JSON.parse(줄); } catch { continue; }
        if (m.id === 0) { 보내기({ method: 'initialized' }); 보내기({ id: 1, method: 'account/rateLimits/read', params: {} }); }
        else if (m.id === 1) 마침(m.error ? null : 몫풀기(m.result), m.error ? `오류 ${m.error.code ?? ''} ${m.error.message || ''}`.trim() : null);
      }
    });
    보내기({ id: 0, method: 'initialize', params: { clientInfo: { name: 'synk-collect', title: 'SYNK 수집 서버', version: '1.0.0' } } });
  });
}

/**
 * 몫이 문턱 아래인 첫 계정을 고른다 → { 계정, 자리, 몫, 본, 로그인수, 풀림, 읽기실패수, 시간부족 }.
 * 로그인이 없는 계정은 건너뛴다. 막힌계정(줄 상태)의 until이 지나지 않은 계정과 login:false 계정도 건너뛴다.
 * 제외계정(보호 계정)은 절대 고르지 않는다.
 * 몫을 읽지 못하면(null) 맹목 실행하지 않고 건너뛴다(fail-closed · 읽기실패수 증가). 시간 예산 부족({ 시간부족: true })도 실행하지 않는다.
 */
export async function 계정고르기({ 계정들, 문턱값, 홈, bin, 지금, 막힌계정 = {}, 제외계정 = [], 몫읽기함수 = 몫읽기 }) {
  const 제외 = new Set(Array.isArray(제외계정) ? 제외계정 : []);
  const 본 = [];
  let 로그인수 = 0, 풀림 = null, 읽기실패수 = 0, 시간부족 = false;
  const 이른 = (t) => { if (Number.isFinite(t) && t > 지금) 풀림 = 풀림 == null ? t : Math.min(풀림, t); };
  for (const 이름 of 계정들) {
    if (제외.has(이름)) { 본.push({ 이름, 보호제외: true }); continue; }
    const 자리 = 계정자리(홈, 이름);
    if (!로그인있나(자리)) { 본.push({ 이름, 로그인: false }); continue; }
    const 막힘 = 막힌계정[이름];
    if (막힘?.login === false) { 본.push({ 이름, 로그인: false, 막힘: 'LOGIN_EXPIRED' }); continue; }
    로그인수 += 1;
    if (막힘?.until && 막힘.until > 지금) { 본.push({ 이름, 막힘: 'QUOTA', until: 막힘.until }); 이른(막힘.until); continue; }
    let 까닭 = null;
    const 몫 = await 몫읽기함수({ bin, 홈, codexHome: 자리, 못읽은까닭: (글) => { 까닭 = 글; } });
    if (몫?.시간부족) {
      시간부족 = true;
      본.push({ 이름, 몫: null, 시간부족: true });
      continue;
    }
    if (몫 == null || (몫.reached !== true && (몫.weeklyUsedPct == null || 몫.손상창))) {
      읽기실패수 += 1;
      본.push({ 이름, 몫: null, 읽기실패: true, 까닭: 까닭 || (몫 ? '사용량 칸이 비었음' : null) });
      continue;
    }
    본.push({ 이름, 몫 });
    if (몫.reached === true) { 이른(몫.sessionResetsAt ?? 몫.weeklyResetsAt); continue; }
    if (몫.sessionUsedPct != null && 몫.sessionUsedPct >= 100) { 이른(몫.sessionResetsAt); continue; }
    if (몫.weeklyUsedPct != null && 몫.weeklyUsedPct >= 문턱값) { 이른(몫.weeklyResetsAt); continue; }
    return { 계정: 이름, 자리, 몫, 본, 로그인수, 풀림, 읽기실패수, 시간부족 };
  }
  return { 계정: null, 자리: null, 몫: null, 본, 로그인수, 풀림, 읽기실패수, 시간부족 };
}

/**
 * 한 번 부른다 → { 됨, code, 답, 원문, usage, 풀림, 걸린ms }.
 * code: QUOTA · LOGIN_EXPIRED · TIMEOUT · BAD_OUTPUT · NOT_INSTALLED · CLI_FAILED. 답은 스키마 꼴 JSON 객체다.
 */
export async function GPT부르기({ bin, 홈, codexHome, 프롬프트, 스키마, 판정 = false, 시간ms, 지금 = Date.now }) {
  const 빈곳 = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-codex-')));
  const 답곳 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-answer-'));
  const 답파일 = path.join(답곳, 'answer.json');
  const 시작 = 지금();
  try {
    const r = await 실행(codex경로(bin), 인자({ 빈곳, 스키마, 답파일, 판정 }), { env: 환경(홈, codexHome), cwd: 빈곳, 입력: 프롬프트, 시간ms, 출력한도: 4 * 1024 * 1024 });
    const 걸린ms = 지금() - 시작;
    let usage = null;
    for (const 줄 of r.out.split(/\r?\n/)) {
      if (!줄.startsWith('{')) continue;
      try { const e = JSON.parse(줄); if (e?.type === 'turn.completed' && e.usage) usage = e.usage; } catch { /* 사건 아님 */ }
    }
    if (r.끊김) return { 됨: false, code: 'TIMEOUT', usage, 걸린ms };
    if (r.오류 === 'ENOENT') return { 됨: false, code: 'NOT_INSTALLED', usage, 걸린ms };
    let 원문 = null, 답 = null;
    if (r.code === 0) {
      try { 원문 = fs.readFileSync(답파일, 'utf8'); } catch { /* 답 파일 없음 */ }
      try { 답 = 원문 ? JSON.parse(원문) : null; } catch { 답 = null; }
      if (답 && typeof 답 === 'object' && !Array.isArray(답)) return { 됨: true, code: null, 답, 원문, usage, 걸린ms };
    }
    // 실패한 실행의 마지막 문장이 실패한 까닭이다(codex계정.js와 같다).
    const 끝문장 = 오류문장(r.out, r.err).at(-1) || '';
    if (한도문구.test(끝문장)) return { 됨: false, code: 'QUOTA', 풀림: 풀리는시각(끝문장, 지금()), usage, 걸린ms };
    if (로그인문구.test(끝문장)) return { 됨: false, code: 'LOGIN_EXPIRED', usage, 걸린ms };
    return { 됨: false, code: r.code === 0 ? 'BAD_OUTPUT' : 'CLI_FAILED', 원문, usage, 걸린ms };
  } finally {
    for (const d of [빈곳, 답곳]) try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* 임시 폴더 */ }
  }
}
