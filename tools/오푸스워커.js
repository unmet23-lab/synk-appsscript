#!/usr/bin/env node
'use strict';
/**
 * 오푸스 워커 실행기 — `claude -p`를 Claude 구독 계정 여러 개로 돌린다. 한 계정이 한도면 기다리지 않고 곧바로 다음 계정으로 넘어간다.
 *
 *   node tools/오푸스워커.js [--model <모델>] [--지시문 <파일>] [--작업폴더 <경로>] [--100포함] [-- <claude에 그대로 넘길 인자...>]
 *
 * 규칙
 * - 지시문은 기본 stdin, --지시문 파일이 있으면 그 파일. 기본 모델 claude-opus-5-5, 언제나 --permission-mode auto.
 * - 후보는 tools/lib/클로드구독계정.js의 클로드구독계정조회()로 모은다. 후보마다 정리된 환경과 실행과 같은 폴더(--작업폴더, 없으면 지금 폴더)에서
 *   `claude auth status`를 보고 loggedIn · authMethod claude.ai · apiProvider firstParty인 후보만 남긴다(실행이나 읽기에 실패하면 확인실패).
 *   중복은 email과 조직을 둘 다 알 때만 뺀다(email|id:orgId, orgId가 없으면 email|name:orgName). 조직을 모르면 같은 email이라도 둘 다 둔다.
 * - 보드(board.json)는 순서를 정하는 데만 쓴다. 보드줄찾기()로 지금 로그인한 email의 줄을 읽어, 보드에 주간(live.weekly)이나
 *   5시간(live.session)이 100% 이상(초기화 전)으로 적힌 후보는 뒤 묶음으로 민다. 묶음 안에서는 보드 주간 사용률 오름차순(모르면 50)이다.
 *   보드 숫자는 낡을 수 있어 아무 후보도 빼지 않는다. 차례 줄의 숫자는 「보드 40%」처럼 보드 값임을 밝힌다.
 * - 계정마다 `claude -p --output-format stream-json --input-format stream-json --verbose`를 띄우고, 지시문을 보내기 전(0토큰)에 차례로 본다.
 *   1) initialize: 응답 실패나 account 없음은 확인실패. apiProvider가 firstParty가 아니거나 apiKeySource가 있고 none이 아니면 인증.
 *      subscriptionType이 비어 있지 않은 문자열이 아니거나 email이 없으면 확인실패. email이 처음 auth status와 다르거나 양쪽에 조직 이름이
 *      있는데 서로 다르면 인증. current_permission_mode가 있고 auto가 아니면 권한.
 *   2) get_usage: rate_limits_available이 참이 아니면 확인실패. extra_usage.is_enabled나 spend.enabled가 true면 종량제.
 *      extra_usage.is_enabled가 false로 오지 않았으면(없음 · null) 확인실패. 5시간이나 주간 창이 100% 이상(초기화 전)이면 한도.
 *   3) auth status 다시 보기: 같은 환경 · 같은 폴더에서 한 번 더 본다. 실행이나 읽기 실패는 확인실패, 구독 로그인이 아니거나
 *      email · orgId · orgName이 처음과 다르면 인증. 기다리는 동안에도 실행 자식의 종량제 이벤트와 종료를 처리한다.
 *   어긋나면 지시문 없이 자식을 끄고 다음 계정으로 간다. 지시문 뒤 안전망: system/init의 apiKeySource가 none이 아니면 인증,
 *   permissionMode가 있고 auto가 아니면 권한으로 끊고, 실행 중 rate_limit_event가 isUsingOverage면 종량제로 곧바로 끊는다.
 *   Claude Code 2.1.323 실측: 프로젝트 설정의 env.ANTHROPIC_API_KEY는 auth status에는 구독으로 보이지만 initialize의 account.apiKeySource에
 *   드러나 지시문 전에 막히고, apiKeyHelper는 auth status의 authMethod가 api_key_helper라 실행 자식을 띄우기 전에 막힌다.
 *   지시문 뒤 system/init 확인은 그 밖의 예기치 않은 경우를 위한 방어막이다.
 * - --100포함은 get_usage의 5시간 · 주간 소진만 넘긴다. 종량제 확인과 다른 확인은 넘기지 못한다.
 * - CLAUDE_CONFIG_DIR은 그 계정 폴더(기본은 지움), API 키 · 외부 엔드포인트 · Bedrock/Vertex/Foundry · OAuth 환경 토큰 · 모델 덮어쓰기 ·
 *   중첩 세션 환경변수는 반드시 지운다(구독으로만 돈다).
 * - `--` 뒤 인자에 권한 모드 · 입출력 형식 · 모델 · -p · --settings · --setting-sources · MCP 설정 같은 고정 인자를 덮는 플래그나
 *   --continue/-c/--fork-session/--session-id가 있으면 claude를 한 번도 부르지 않고 거부한다(종료 2).
 *   --resume/-r <id>는 그 세션 파일(<설정 폴더>/projects 아래 <id>.jsonl)을 가진 계정 하나로만 돌린다(못 찾거나 여러 폴더에 있거나
 *   그 계정이 처음 auth status에서 걸리면 종료 2). 그 계정도 보드 숫자와 상관없이 위의 실시간 점검을 거친다.
 *   여러 폴더에 있으면 CLAUDE_CONFIG_DIR과 SYNK_CLAUDE_NO_ROTATE=1로 폴더를 정해 부른다.
 * - 진행(assistant 글 · 도구 이름)은 stderr에 짧게, 마지막 result 글은 stdout에 낸다.
 * - result가 is_error이거나 종료 코드가 0이 아닐 때 글이 한도나 로그인 문제면 다음 계정으로 넘어간다.
 *   도구 호출이 한 번이라도 있었으면 다음 계정에는 이어하기 머리말과 앞 워커의 마지막 assistant 글(4000자 이내)을 붙인다.
 * - 종료 코드(반복 뒤 한 곳에서 가른다): 성공 0. 한도 아닌 실행 실패는 자식 코드(없으면 1)이고 다음 계정으로 넘기지 않는다.
 *   성공 없이 확인실패나 권한으로 건너뛴 계정이 하나라도 있으면(한도와 섞여도) 1. 걸린 계정이 모두 한도 · 종량제 · 인증(로그인)이면 3
 *   (처음 auth status에서 모두 걸려 돌릴 계정이 없는 경우 포함). 인자 오류 · 세션 문제는 2.
 * - stderr의 계정 표시는 별칭(이메일 @ 앞이나 폴더 이름)만 쓴다.
 * - claude 실행 파일은 desktop/src/ai-subscriptions.cjs의 candidatePaths · commandFor로 찾는다(Windows npm 설치의 claude.cmd 포함).
 * - 시험용: SYNK_CLAUDE_BIN(claude 실행 파일, .js면 node로, .cmd/.bat면 cmd.exe로 띄운다), SYNK_CLAUDE_SUBS_DIR(구독 폴더).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { 클로드구독계정조회, 보드줄찾기 } = require('./lib/클로드구독계정.js');

const 한도문구 = /(?:^Claude quota — |hit your (?:[\w-]+ )?limit|usage limit|rate[_ ]?limit|quota.*(?:exceeded|exhausted)|out of (?:usage|extra usage)|limit reached|429.*(?:quota|rate)|Claude.*한도|reached your .*limit|weekly limit|5-hour limit|Fable limit)/im;
// 서비스 쪽 일시 제한은 계정 한도가 아니다 — 다른 계정으로 돌려도 똑같이 막히므로 한도로 세지 않는다.
const 서비스제한문구 = /(?:not your usage limit|temporarily limiting requests)/i;
const 로그인문구 = /(?:not logged in|failed to authenticate|\/login\b|login required|please run.*login|OAuth.*expired|invalid (?:oauth|access|refresh) token)/i;
const 이어하기머리말 = '앞 워커가 계정 한도로 중간에 멈췄다. 먼저 `git status`와 `git diff`로 이미 바뀐 것을 확인하고, 아래 원래 지시를 끝까지 이어서 완료하라. 이미 한 일을 되돌리거나 처음부터 다시 하지 마라.';
const 앞글최대 = 4000;

// 구독 로그인을 덮거나 API · 클라우드 청구로 새는 환경변수 — tools/검수묶음.mjs의 CLAUDE비울환경과 같은 목록에 몇 개를 더했다.
const 비울환경 = new Set([
  'ANTHROPIC_API_KEY', 'CLAUDE_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL',
  'ANTHROPIC_PROFILE', 'ANTHROPIC_CUSTOM_HEADERS',
  'ANTHROPIC_MODEL', 'ANTHROPIC_SMALL_FAST_MODEL',
  'ANTHROPIC_DEFAULT_FABLE_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL',
  'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL',
  'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY',
  'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_SUBAGENT_MODEL',
  'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT',
  'ANTHROPIC_FOUNDRY_API_KEY', 'ANTHROPIC_BEDROCK_BASE_URL', 'CLAUDE_CONFIG_DIR',
]);

// `--` 뒤로 받지 않는 플래그 — 고정한 권한 모드 · 입출력 형식 · 모델 · 비대화 실행을 덮는다.
// --settings · --setting-sources는 설정 파일의 env(ANTHROPIC_API_KEY) · apiKeyHelper로 구독 확인 뒤 API 과금으로 바꾸거나
// disableAutoMode로 auto 권한 모드를 끌 수 있어 막는다. MCP 설정 플래그도 같이 막는다.
const 막은플래그 = ['--permission-mode', '--dangerously-skip-permissions', '--allow-dangerously-skip-permissions', '--output-format', '--input-format', '--model', '--bare', '-p', '--print', '--verbose',
  '--settings', '--setting-sources', '--mcp-config', '--strict-mcp-config'];
// 순환 실행기와 맞지 않는 세션 플래그 — 어느 계정 폴더의 「마지막 세션」인지 정할 수 없거나(--continue),
// 고정 ID로 여러 계정 폴더에 같은 세션 파일을 남긴다(--session-id).
const 막은세션플래그 = ['--continue', '-c', '--fork-session', '--session-id'];
const 제어대기ms = 20000;
const 인증대기ms = 20000;

class 인자오류 extends Error { constructor(m) { super(m); this.종료 = 2; } }

const 플래그맞음 = (a, f) => a === f || a.startsWith(`${f}=`);

/** `--` 뒤 인자 검사 — 막은 플래그는 거부하고, --resume/-r 세션 ID를 돌려준다(없으면 null). */
function 넘길인자검사(넘길) {
  let 세션 = null;
  for (let i = 0; i < 넘길.length; i++) {
    const a = String(넘길[i]);
    const 막 = 막은플래그.find(f => 플래그맞음(a, f));
    if (막) throw new 인자오류(`-- 뒤에 ${막}을 넘길 수 없다(워커가 고정하는 인자다)`);
    const 세션막 = 막은세션플래그.find(f => 플래그맞음(a, f));
    if (세션막) throw new 인자오류(`-- 뒤에 ${세션막}을 넘길 수 없다(계정을 돌리는 워커와 맞지 않는다 · --resume <세션 ID>를 쓴다)`);
    const 재개 = ['--resume', '-r'].find(f => 플래그맞음(a, f));
    if (!재개) continue;
    let id = a.includes('=') ? a.slice(a.indexOf('=') + 1) : 넘길[i + 1];
    if (!a.includes('=')) i++;
    if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) || id.includes('..')) throw new 인자오류(`${재개} 뒤에 세션 ID가 있어야 한다`);
    if (세션 && 세션 !== id) throw new 인자오류('--resume을 두 번 넘길 수 없다');
    세션 = id;
  }
  return 세션;
}

function 인자읽기(argv) {
  const 옵션 = { model: 'claude-opus-5-5', 지시문: null, 작업폴더: null, 넘길: [], 소진포함: false, 세션: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { 옵션.넘길 = argv.slice(i + 1); break; }
    const 값 = () => { if (i + 1 >= argv.length) throw new 인자오류(`${a} 뒤에 값이 없다`); return argv[++i]; };
    if (a === '--model') 옵션.model = 값();
    else if (a === '--지시문') 옵션.지시문 = 값();
    else if (a === '--작업폴더') 옵션.작업폴더 = 값();
    else if (a === '--100포함') 옵션.소진포함 = true;
    else throw new 인자오류(`모르는 인자: ${a}`);
  }
  옵션.세션 = 넘길인자검사(옵션.넘길);
  return 옵션;
}

/** claude 실행 — { command, argv, verbatim }. tools/검수묶음.mjs의 claude명령과 같이 desktop 구독 모듈로 실제 파일을 찾는다. */
function claude명령(args, env, { platform = process.platform, home = os.homedir() } = {}) {
  const 시험 = env.SYNK_CLAUDE_BIN;
  if (시험 && /\.[cm]?js$/i.test(시험)) return { command: process.execPath, argv: [시험, ...args], verbatim: false };
  const { candidatePaths, commandFor } = require('../desktop/src/ai-subscriptions.cjs');
  if (시험) return commandFor(시험, args, { platform, env });
  const 파일 = candidatePaths('claude', { platform, env, home }).find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } });
  return 파일 ? commandFor(파일, args, { platform, env }) : { command: 'claude', argv: args, verbatim: false };
}

/** 자식 환경 — 비울 환경변수는 대소문자 상관없이 지우고, CLAUDE_CONFIG_DIR은 계정 폴더로(기본은 지움). */
function 자식환경(base, configDir) {
  const env = {};
  for (const [k, v] of Object.entries(base)) {
    if (비울환경.has(k.toUpperCase())) continue;
    env[k] = v;
  }
  if (configDir) env.CLAUDE_CONFIG_DIR = configDir;
  return env;
}

const 인증출력최대 = 1024 * 1024; // spawnSync의 기본 maxBuffer와 같다
const 인증실패 = 사유 => ({ 됨: false, 종류: '확인실패', email: null, orgId: null, orgName: null, 사유 });

/** auth status 실행 결과({ error, stdout }) 판정 — 구독(claude.ai · firstParty) 로그인만 됨. */
function 인증답판정(r) {
  const 실패 = 인증실패;
  if (r.error) return 실패(`auth status 실행 실패(${r.error.code || r.error.message})`);
  let j;
  try { j = JSON.parse(String(r.stdout || '').trim()); } catch { return 실패('auth status 출력을 읽지 못했다'); }
  if (!j || typeof j !== 'object') return 실패('auth status 출력을 읽지 못했다');
  if (typeof j.loggedIn !== 'boolean') return 실패('auth status 응답에 loggedIn이 없다');
  const 글값 = v => (typeof v === 'string' && v.trim() ? v : null);
  // 같은 email이라도 개인 구독과 Team 조직은 한도가 따로다 — 조직 UUID와 이름을 따로 읽는다.
  const 값 = { email: 글값(j.email), orgId: 글값(j.orgId), orgName: 글값(j.orgName) };
  if (j.loggedIn !== true) return { 됨: false, 종류: '인증', ...값, 사유: '로그인 안 됨' };
  if (j.authMethod !== 'claude.ai') return { 됨: false, 종류: '인증', ...값, 사유: `구독 로그인이 아님(authMethod ${j.authMethod ?? '없음'})` };
  if (j.apiProvider !== 'firstParty') return { 됨: false, 종류: '인증', ...값, 사유: `Anthropic 직접 연결이 아님(apiProvider ${j.apiProvider ?? '없음'})` };
  return { 됨: true, 종류: null, ...값, 사유: null };
}

/**
 * 정리된 환경과 실행과 같은 폴더(cwd)에서 `claude auth status`를 본다 — { 됨, 종류, email, orgId, orgName, 사유 }.
 * 종류는 걸렸을 때 '인증'(반대 증거) 또는 '확인실패'(실행 실패 · 출력을 읽지 못함).
 */
function 인증확인(계정, env, { cwd = process.cwd() } = {}) {
  try {
    const { command, argv, verbatim } = claude명령(['auth', 'status'], env);
    return 인증답판정(spawnSync(command, argv, { env: 자식환경(env, 계정.configDir), cwd, encoding: 'utf8', timeout: 인증대기ms, windowsHide: true, windowsVerbatimArguments: Boolean(verbatim) }));
  } catch (e) { return 인증실패(`auth status 확인 실패(${e?.message || e})`); }
}

/** 인증확인의 비동기판 — 기다리는 동안 이벤트 루프를 막지 않는다. 띄운 자식은 자식받기로 넘겨 부른 쪽이 먼저 끌 수 있다. */
function 인증확인비동기(계정, env, { cwd = process.cwd(), 자식받기 = null } = {}) {
  return new Promise(resolve => {
    let 시계 = null;
    let 끝냄 = false;
    const 끝 = v => { if (끝냄) return; 끝냄 = true; clearTimeout(시계); resolve(v); };
    try {
      const { command, argv, verbatim } = claude명령(['auth', 'status'], env);
      const child = spawn(command, argv, { env: 자식환경(env, 계정.configDir), cwd, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, windowsVerbatimArguments: Boolean(verbatim) });
      let stdout = '';
      let stdoutBytes = 0;
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', d => {
        if (끝냄) return;
        stdoutBytes += Buffer.byteLength(d, 'utf8');
        if (stdoutBytes > 인증출력최대) {
          자식끄기(child);
          child.stdout.destroy();
          끝(인증실패('auth status 출력이 1MB를 넘는다'));
          return;
        }
        stdout += d;
      });
      child.on('error', error => 끝(인증답판정({ error })));
      child.on('close', () => 끝(인증답판정({ stdout })));
      시계 = setTimeout(() => {
        자식끄기(child);
        child.stdout.destroy();
        끝(인증답판정({ error: { code: 'ETIMEDOUT' } }));
      }, 인증대기ms);
      if (자식받기) 자식받기(child);
    } catch (e) { 끝(인증실패(`auth status 확인 실패(${e?.message || e})`)); }
  });
}

const 별칭붙이기 = (이름, email) => {
  const 앞 = email && email.includes('@') ? email.slice(0, email.indexOf('@')) : '';
  return 앞 ? `${이름}(${앞})` : 이름;
};

/**
 * 계정 검사 — 모든 후보에 { 상태: 'ok' | '인증' | '중복', 인증종류, 사유 }를 붙인다. 보드 숫자로는 아무 후보도 빼지 않는다.
 * 인증: 처음 auth status에서 걸림(인증종류 '인증' 또는 '확인실패') · 중복: 앞 후보와 같은 email · 같은 조직(둘 다 알 때만).
 * 돌려주는 배열의 후보사유에는 후보 목록이 불완전한 까닭(클로드구독계정조회의 사유)을 둔다.
 */
const 소문자 = v => (typeof v === 'string' ? v.trim().toLowerCase() : '');
const email앞 = email => (email && email.includes('@') ? email.slice(0, email.indexOf('@')) : '');

/** 중복 열쇠 — email과 조직을 둘 다 알 때만 만든다(모르면 null이라 빼지 않는다). */
function 중복열쇠({ email, orgId, orgName }) {
  if (!email) return null;
  if (orgId) return `${소문자(email)}|id:${소문자(orgId)}`;
  if (orgName) return `${소문자(email)}|name:${소문자(orgName)}`;
  return null;
}

function 계정검사(env = process.env, { now = Date.now(), cwd = process.cwd() } = {}) {
  const { 계정들, 사유: 후보사유 } = 클로드구독계정조회({ env, now });
  const 인증들 = 계정들.map(a => 인증확인(a, env, { cwd }));
  // 후보 폴더의 지금 로그인 — email로 보드 줄을 다시 찾을 때, 다른 후보 폴더의 줄은 그 폴더가 지금도 같은 email · 같은 조직일 때만 쓴다.
  const 폴더인증 = new Map();
  계정들.forEach((a, i) => { if (a.folder) 폴더인증.set(소문자(a.folder), 인증들[i]); });
  const 본열쇠 = new Set();
  const 조직 = v => v.orgId || v.orgName || null;
  const 결과 = 계정들.map((a, i) => {
    const 인증 = 인증들[i];
    const email = 인증.email;
    const 거르기 = r => {
      const 그 = 폴더인증.get(소문자(r.folder));
      return !그 || (소문자(그.email) === 소문자(r.email) && 소문자(조직(그)) === 소문자(조직(인증)));
    };
    // 보드 사용률은 반드시 지금 로그인한 email의 줄에서만 — 폴더를 다른 계정으로 다시 로그인했으면 옛 줄의 사용률을 쓰지 않는다.
    const 보드 = email ? 보드줄찾기({ folder: a.folder || null, email, env, now, 거르기 }) : null;
    const 사용률 = 보드 ? 보드.사용률 : null;
    const 세션사용률 = 보드 ? 보드.세션사용률 : null;
    const 이름 = a.folder ? ((보드 && 보드.폴더일치 ? a.이름 : email앞(email)) || a.이름) : 별칭붙이기(a.이름, email);
    const 계정 = { 이름, configDir: a.configDir, folder: a.folder || null, 사용률, 세션사용률, email, orgId: 인증.orgId, orgName: 인증.orgName };
    if (!인증.됨) return { ...계정, 상태: '인증', 인증종류: 인증.종류, 사유: 인증.사유 };
    const 열쇠 = 중복열쇠(인증);
    if (열쇠 && 본열쇠.has(열쇠)) return { ...계정, 상태: '중복', 사유: '앞 후보와 같은 계정(같은 email · 같은 조직)' };
    if (열쇠) 본열쇠.add(열쇠);
    return { ...계정, 상태: 'ok', 사유: null };
  });
  결과.후보사유 = 후보사유 || null;
  return 결과;
}

const 사용률값 = a => (a.사용률 == null ? 50 : a.사용률);
/** 보드에 주간이나 5시간이 100% 이상(초기화 전)으로 적혔나 — 순서에만 쓴다. */
const 보드다씀 = a => (a.사용률 != null && a.사용률 >= 100) || (a.세션사용률 != null && a.세션사용률 >= 100);

/** 계정 차례 — 구독 인증이 된 중복 없는 계정 전부. 보드 100% 후보는 뒤 묶음, 묶음 안에서는 보드 주간 사용률 오름차순. */
function 계정차례(env = process.env, { 검사 = null } = {}) {
  const 모두 = (검사 || 계정검사(env)).filter(a => a.상태 === 'ok');
  const 줄세우기 = xs => xs.sort((x, y) => 사용률값(x) - 사용률값(y));
  return [...줄세우기(모두.filter(a => !보드다씀(a))), ...줄세우기(모두.filter(보드다씀))];
}

/** <설정 폴더>/projects 아래에서 <id>.jsonl을 찾는다(깊이 4까지). */
function 세션있음(configDir, id) {
  const 뿌리 = path.join(configDir || path.join(os.homedir(), '.claude'), 'projects');
  const 이름 = `${id}.jsonl`;
  const 찾기 = (dir, 깊이) => {
    let 항목들;
    try { 항목들 = fs.readdirSync(dir, { withFileTypes: true }); } catch { return false; }
    if (항목들.some(e => e.isFile() && e.name === 이름)) return true;
    return 깊이 > 0 && 항목들.some(e => e.isDirectory() && 찾기(path.join(dir, e.name), 깊이 - 1));
  };
  return 찾기(뿌리, 4);
}

const 짧게 = (s, n = 160) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };

/** 자식 정리 — Windows는 cmd.exe 아래 손자까지 taskkill /T /F로, 아니면 kill(). */
function 자식끄기(child) {
  if (!child || child.exitCode != null) return;
  const 그냥 = () => { try { child.kill(); } catch { /* 이미 끝남 */ } };
  if (process.platform === 'win32' && Number.isInteger(child.pid) && child.pid > 0) {
    try {
      const k = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      k.on('error', 그냥); k.on('close', 그냥);
      return;
    } catch { /* 아래 */ }
  }
  그냥();
}

const 때값 = v => {
  if (typeof v === 'number' && Number.isFinite(v)) return v < 1e12 ? v * 1000 : v;
  if (typeof v === 'string' && v.trim()) { const t = Date.parse(v); return Number.isFinite(t) ? t : null; }
  return null;
};
/** get_usage 한 창이 지금 소진인가 — 사용률 100 이상이고 초기화가 아직이면(초기화 시각을 모르면 소진으로 본다). */
function 창소진(창, now) {
  const u = 창?.utilization;
  if (typeof u !== 'number' || !(u >= 100)) return false;
  const 때 = 때값(창.resets_at);
  return 때 == null || 때 > now;
}

/**
 * 지시문 보내기 전(0토큰) 점검 — get_usage 보고서를 보고 막을 까닭 { 종류, 사유 }를 돌려준다(통과면 null).
 * 사용량 크레딧(종량제)이 켜졌으면 '종량제', 꺼짐이 확인되지 않으면(없음 · null) '확인실패', 5시간 · 주간 창이 소진이면 '한도'.
 * --100포함(소진포함)은 한도만 넘기고 종량제 · 확인실패는 넘기지 않는다.
 */
function 사용량점검(m, { 소진포함 = false, now = Date.now() } = {}) {
  const report = m?.response?.response;
  if (m?.response?.subtype !== 'success' || !report || report.rate_limits_available !== true) return { 종류: '확인실패', 사유: 'get_usage가 구독 한도를 돌려주지 않았다' };
  const rl = report.rate_limits || {};
  if (rl.extra_usage?.is_enabled === true || rl.spend?.enabled === true) return { 종류: '종량제', 사유: '사용량 크레딧(종량제)이 켜져 있다' };
  if (rl.extra_usage?.is_enabled !== false) return { 종류: '확인실패', 사유: '사용량 크레딧이 꺼졌는지 확인되지 않는다' };
  if (!소진포함) {
    if (창소진(rl.five_hour, now)) return { 종류: '한도', 사유: `5시간 한도 ${rl.five_hour.utilization}% 소진` };
    if (창소진(rl.seven_day, now)) return { 종류: '한도', 사유: `주간 한도 ${rl.seven_day.utilization}% 소진` };
  }
  return null;
}

/**
 * initialize 응답 점검 — 막을 까닭 { 종류, 사유 } 또는 null. 계정은 처음 auth status 결과(email · orgName)를 가진다.
 * 2.1.323의 account는 { email, organization, subscriptionType, apiProvider }이고, 프로젝트 설정의 API 키가 걸리면
 * { tokenSource, apiKeySource, apiProvider }로 온다. current_permission_mode는 응답 맨 위에 온다.
 */
function 초기화점검(m, 계정) {
  const res = m?.response?.response;
  const account = res?.account;
  if (m?.response?.subtype !== 'success' || !account || typeof account !== 'object') return { 종류: '확인실패', 사유: 'initialize 응답에 계정이 없다' };
  if (account.apiProvider !== 'firstParty') return { 종류: '인증', 사유: `Anthropic 직접 연결이 아님(apiProvider ${account.apiProvider ?? '없음'})` };
  if (account.apiKeySource && account.apiKeySource !== 'none') return { 종류: '인증', 사유: `API 키로 돈다(apiKeySource ${account.apiKeySource})` };
  if (typeof account.subscriptionType !== 'string' || !account.subscriptionType.trim()) return { 종류: '확인실패', 사유: 'initialize가 구독 종류를 밝히지 않았다' };
  if (typeof account.email !== 'string' || !account.email.trim()) return { 종류: '확인실패', 사유: 'initialize가 email을 밝히지 않았다' };
  if (!계정.email) return { 종류: '확인실패', 사유: '처음 auth status에 email이 없어 실행 계정과 견줄 수 없다' };
  if (소문자(account.email) !== 소문자(계정.email)) return { 종류: '인증', 사유: '실행 계정의 email이 auth status와 다르다' };
  const 조직이름 = typeof account.organization === 'string' && account.organization.trim() ? account.organization : null;
  if (조직이름 && 계정.orgName && 소문자(조직이름) !== 소문자(계정.orgName)) return { 종류: '인증', 사유: '실행 계정의 조직이 auth status와 다르다' };
  const 모드 = res.current_permission_mode;
  if (모드 != null && 모드 !== 'auto') return { 종류: '권한', 사유: `권한 모드가 auto가 아니다(${모드})` };
  return null;
}

/** 지시문 직전에 다시 본 auth status 점검 — 처음 결과와 견준다. 막을 까닭 { 종류, 사유 } 또는 null. */
function 다시인증점검(다시, 계정) {
  if (다시.종류 === '확인실패') return { 종류: '확인실패', 사유: `다시 본 ${다시.사유}` };
  if (!다시.됨) return { 종류: '인증', 사유: `다시 본 auth status: ${다시.사유}` };
  if (!다시.email) return { 종류: '확인실패', 사유: '다시 본 auth status에 email이 없다' };
  if (소문자(다시.email) !== 소문자(계정.email)) return { 종류: '인증', 사유: '다시 본 auth status의 email이 처음과 다르다' };
  const [앞id, 뒤id, 앞이름, 뒤이름] = [계정.orgId, 다시.orgId, 계정.orgName, 다시.orgName].map(소문자);
  // 양쪽 orgId를 알면 그것만 본다 — 조직 표시 이름은 같은 조직에서도 바뀔 수 있다. 한쪽만 orgId가 빠졌으면 같은 조직의 이름 변경과 구분할 수 없어 확인실패다.
  if (앞id && 뒤id) return 앞id === 뒤id ? null : { 종류: '인증', 사유: '다시 본 auth status의 조직(orgId)이 처음과 다르다' };
  if (앞id || 뒤id) return { 종류: '확인실패', 사유: '다시 본 auth status와 처음 중 한쪽에 조직 정보가 빠져 견줄 수 없다' };
  if (앞이름 && 뒤이름 && 앞이름 !== 뒤이름) return { 종류: '인증', 사유: '다시 본 auth status의 조직(orgName)이 처음과 다르다' };
  if (Boolean(앞이름) !== Boolean(뒤이름)) return { 종류: '확인실패', 사유: '다시 본 auth status와 처음 중 한쪽에 조직 정보가 빠져 견줄 수 없다' };
  return null;
}

/**
 * 한 계정으로 한 번 돌린다 — { code, 결과, is_error, 오류배열, 도구수, 마지막글, session_id, 남은글, 막힘, 막힘사유, 지시문보냄 }.
 * desktop/src/office-schema-turn.cjs와 같이 --input-format stream-json으로 띄워, 지시문을 보내기 전에 initialize → get_usage →
 * auth status 다시 보기를 차례로 확인한다. 어긋나면 지시문 없이 자식을 끄고 막힘을 채운다.
 */
function 한번돌리기({ 계정, 지시문, 옵션, env }) {
  return new Promise(resolve => {
    const args = ['-p', '--model', 옵션.model, '--permission-mode', 'auto', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose', ...옵션.넘길];
    const 상태 = { 결과: null, is_error: false, 오류배열: '', 도구수: 0, 마지막글: '', session_id: null, 남은글: '', 막힘: null, 막힘사유: null, 지시문보냄: false };
    const cwd = 옵션.작업폴더 || process.cwd();
    let child;
    try {
      const { command, argv, verbatim } = claude명령(args, env);
      child = spawn(command, argv, { env: 자식환경(env, 계정.configDir), cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, windowsVerbatimArguments: Boolean(verbatim) });
    } catch (e) {
      resolve({ ...상태, code: 1, 남은글: String(e?.message || e) });
      return;
    }
    const initId = `init-${process.pid}-${Date.now()}`;
    const usageId = `usage-${process.pid}-${Date.now()}`;
    let 기다림 = initId;
    let 종료됨 = false;
    let 재인증자식 = null;
    let 시계 = null;
    const 시계걸기 = () => { clearTimeout(시계); 시계 = setTimeout(() => 막기('확인실패', `제어 응답이 ${제어대기ms / 1000}초 안에 오지 않았다`), 제어대기ms); };
    const 막기 = (종류, 사유) => {
      if (상태.막힘) return;
      상태.막힘 = 종류; 상태.막힘사유 = 사유; 기다림 = null; clearTimeout(시계);
      자식끄기(child);
      자식끄기(재인증자식);
    };
    const 쓰기 = o => { try { child.stdin.write(`${JSON.stringify(o)}\n`); } catch { 막기('확인실패', 'stdin에 쓰지 못했다'); } };
    let 버퍼 = '';
    let 오류글 = '';
    const 줄처리 = line => {
      if (!line.trim()) return;
      let m;
      try { m = JSON.parse(line); } catch { 상태.남은글 += `${line}\n`; return; }
      if (상태.막힘) return;
      if (m.session_id && !상태.session_id) 상태.session_id = m.session_id;
      // 실행 중 안전망 — 구독 한도를 넘어 사용량 크레딧으로 넘어갔으면 곧바로 끊는다.
      if (m.type === 'rate_limit_event' && m.rate_limit_info?.isUsingOverage === true) { 막기('종량제', '실행 중 사용량 크레딧(종량제)으로 넘어갔다'); return; }
      // system/init은 제어 응답이나 재인증을 기다리는 동안에도 올 수 있어 기다림 분기보다 먼저 본다.
      if (m.type === 'system' && m.subtype === 'init' && m.apiKeySource && m.apiKeySource !== 'none') { 막기('인증', `API 키로 돈다(apiKeySource ${m.apiKeySource})`); return; }
      if (m.type === 'system' && m.subtype === 'init' && m.permissionMode != null && m.permissionMode !== 'auto') { 막기('권한', `권한 모드가 auto가 아니다(${m.permissionMode})`); return; }
      if (기다림) {
        if (m.type === 'system' || m.type === 'rate_limit_event') return; // 훅 · 상태 알림은 제어 응답보다 먼저 올 수 있다
        if (기다림 === '재인증' || m.type !== 'control_response' || m.response?.request_id !== 기다림) { 막기('확인실패', `제어 응답 대신 ${m.type || '알 수 없는'} 줄이 왔다`); return; }
        if (기다림 === initId) {
          const 초기걸림 = 초기화점검(m, 계정);
          if (초기걸림) { 막기(초기걸림.종류, 초기걸림.사유); return; }
          기다림 = usageId; 시계걸기();
          쓰기({ type: 'control_request', request_id: usageId, request: { subtype: 'get_usage', skip_behaviors: true } });
          return;
        }
        const 걸림 = 사용량점검(m, { 소진포함: 옵션.소진포함 });
        if (걸림) { 막기(걸림.종류, 걸림.사유); return; }
        기다림 = '재인증'; clearTimeout(시계); // 재인증은 제 시간 제한(인증대기ms)을 따로 둔다
        // 지시문 직전에 같은 환경 · 같은 폴더로 auth status를 한 번 더 본다(앞 계정이 오래 일한 사이 다시 로그인된 폴더를 막는다).
        인증확인비동기(계정, env, { cwd, 자식받기: c => { 재인증자식 = c; } }).then(다시 => {
          // 한 바퀴 돌려 이미 도착한 실행 자식의 줄과 종료를 먼저 처리한 뒤 판정한다.
          setImmediate(() => {
            재인증자식 = null;
            if (상태.막힘 || child.exitCode != null || child.signalCode != null || 종료됨) return; // 종료는 close가 마무리한다
            const 다시걸림 = 다시인증점검(다시, 계정);
            if (다시걸림) { 막기(다시걸림.종류, 다시걸림.사유); return; }
            기다림 = null;
            상태.지시문보냄 = true;
            try { child.stdin.end(`${JSON.stringify({ type: 'user', session_id: '', parent_tool_use_id: null, message: { role: 'user', content: 지시문 } })}\n`); }
            catch { 막기('확인실패', 'stdin에 지시문을 쓰지 못했다'); }
          });
        });
        return;
      }
      if (m.type === 'assistant' && Array.isArray(m.message?.content)) {
        const 글들 = [];
        for (const b of m.message.content) {
          if (b?.type === 'text' && b.text) { 글들.push(b.text); process.stderr.write(`  ┊ ${짧게(b.text)}\n`); }
          else if (b?.type === 'tool_use') { 상태.도구수++; process.stderr.write(`  ┊ [도구] ${b.name}\n`); }
        }
        if (글들.length) 상태.마지막글 = 글들.join('\n');
      } else if (m.type === 'result') {
        상태.결과 = typeof m.result === 'string' ? m.result : (m.result == null ? '' : JSON.stringify(m.result));
        if (Array.isArray(m.errors)) 상태.오류배열 = m.errors.map(e => (typeof e === 'string' ? e : JSON.stringify(e))).join('\n');
        상태.is_error = Boolean(m.is_error) || Boolean(m.subtype && m.subtype !== 'success');
        if (m.session_id) 상태.session_id = m.session_id;
      }
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', d => { 버퍼 += d; let i; while ((i = 버퍼.indexOf('\n')) >= 0) { 줄처리(버퍼.slice(0, i)); 버퍼 = 버퍼.slice(i + 1); } });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', d => { 오류글 += d; if (오류글.length > 20000) 오류글 = 오류글.slice(-20000); });
    child.stdin.on('error', () => {});
    child.on('error', e => { 오류글 += `\n${e?.message || e}`; });
    child.on('close', code => {
      종료됨 = true;
      clearTimeout(시계);
      if (버퍼) 줄처리(버퍼);
      if (기다림 === '재인증') 막기('확인실패', '지시문을 보내기 전에 자식이 끝났다'); // 진행 중인 재인증 자식도 끈다
      resolve({ ...상태, code: code == null ? 1 : code, 남은글: `${상태.남은글}${오류글}` });
    });
    시계걸기();
    쓰기({ type: 'control_request', request_id: initId, request: { subtype: 'initialize' } });
  });
}

function 막힘종류(r) {
  if (!(r.is_error || r.code !== 0)) return null;
  // 워커 자신의 글(마지막글)은 보지 않는다 — 한도 코드를 다루는 작업이면 그 글에 limit 낱말이 흔해 엉뚱하게 넘어간다.
  const 글 = [r.결과 || '', r.오류배열 || '', r.남은글 || ''].join('\n');
  // 서비스 일시 제한 줄은 한도 검사에서 뺀다(그 줄의 「usage limit」 · 「rate limit」 낱말로 계정 한도처럼 보이지 않게).
  const 한도볼글 = 글.split(/\r?\n/).filter(l => !서비스제한문구.test(l)).join('\n');
  if (한도문구.test(한도볼글)) return '한도';
  if (로그인문구.test(글)) return '로그인';
  return null;
}

function 이어하기지시문(원래, 앞글) {
  const 붙일 = 앞글 ? `\n\n[앞 워커의 마지막 글]\n${앞글.length > 앞글최대 ? 앞글.slice(-앞글최대) : 앞글}` : '';
  return `${이어하기머리말}${붙일}\n\n[원래 지시]\n${원래}`;
}

/** 차례 표시 — 숫자는 보드 값이다(낡을 수 있다). */
const 표시 = a => {
  const 값 = [];
  if (a.사용률 != null) 값.push(`보드 ${a.사용률}%`);
  if (a.세션사용률 != null && a.세션사용률 >= 100) 값.push(`5시간 ${a.세션사용률}%`);
  return `${a.이름}${값.length ? `(${값.join(', ')})` : ''}`;
};

// 종료 3으로 셀 수 있는 걸림(반대 증거가 있다). 그 밖(확인실패 · 권한)은 모든 계정이 막혔다고 말하지 못하게 한다.
const 막힌종류 = new Set(['한도', '종량제', '인증', '로그인']);

/** 반복 뒤 한 곳에서 종료 코드를 가른다 — 성공이 없을 때만 부른다. 걸림들은 [{ 이름, 종류, 사유 }]. */
function 끝코드(걸림들, { 세션 = null } = {}) {
  const 모름 = 걸림들.filter(x => !막힌종류.has(x.종류));
  if (모름.length) {
    const 까닭 = 모름.map(x => `${x.이름} ${x.종류}`).join(', ');
    process.stderr.write(`[오푸스워커] 계정 ${모름.length}개는 구독 상태를 확인하지 못했다(${까닭}) · 확인하지 못한 계정이 있어 모든 계정이 한도라고 말할 수 없다\n`);
    return 1;
  }
  process.stderr.write(세션 ? '[오푸스워커] 세션을 가진 계정이 한도 · 종량제 · 인증 문제로 막혔다(다른 계정에는 그 세션이 없다)\n' : '[오푸스워커] 모든 계정이 한도 · 종량제 · 인증 문제로 막혔다\n');
  return 3;
}

async function 실행(argv, env = process.env) {
  let 옵션;
  try { 옵션 = 인자읽기(argv); } catch (e) { process.stderr.write(`[오푸스워커] ${e?.message || e}\n`); return e?.종료 || 2; }
  const 원래 = 옵션.지시문 ? fs.readFileSync(옵션.지시문, 'utf8').replace(/^﻿/, '') : fs.readFileSync(0, 'utf8');
  if (!원래.trim()) throw new Error('지시문이 비었다');
  const cwd = 옵션.작업폴더 || process.cwd();
  const 검사 = 계정검사(env, { cwd });
  if (검사.후보사유) process.stderr.write(`[오푸스워커] 후보 목록이 완전하지 않을 수 있다 · ${검사.후보사유}\n`);
  for (const a of 검사.filter(x => x.상태 === '인증')) process.stderr.write(`[오푸스워커] 계정 ${a.이름} 건너뜀 · ${a.사유}\n`);
  const 중복 = 검사.filter(x => x.상태 === '중복');
  if (중복.length) process.stderr.write(`[오푸스워커] 같은 계정 중복 제외: ${중복.map(a => a.이름).join(', ')}\n`);

  // 계정마다 끝난 종류를 모아 반복 뒤 한 곳에서 종료 코드를 가른다. 처음 auth status의 걸림도 함께 센다.
  const 걸림들 = [];
  let 차례;
  if (옵션.세션) {
    const 가진들 = 검사.filter(a => 세션있음(a.configDir, 옵션.세션));
    if (!가진들.length) { process.stderr.write(`[오푸스워커] 세션 ${옵션.세션}을 가진 계정을 찾지 못했다 · 실행하지 않는다\n`); return 2; }
    if (가진들.length > 1) {
      process.stderr.write(`[오푸스워커] 세션 ${옵션.세션}이 여러 계정 폴더에 있다(${가진들.map(a => a.이름).join(', ')}) · 임의로 고르지 않는다. `
        + '재개할 폴더를 CLAUDE_CONFIG_DIR=<그 계정 폴더>와 SYNK_CLAUDE_NO_ROTATE=1로 정해 다시 부른다\n');
      return 2;
    }
    const 가진 = 가진들[0];
    if (가진.상태 === '인증') { process.stderr.write(`[오푸스워커] 세션을 가진 계정 ${가진.이름}이 구독 인증이 안 된다(${가진.사유}) · 실행하지 않는다\n`); return 2; }
    // 보드 숫자로 미리 끝내지 않는다 — 그 계정도 아래 실시간 점검을 거친다.
    차례 = [가진];
    process.stderr.write(`[오푸스워커] 세션 ${옵션.세션} · 그 세션을 가진 계정 ${가진.이름}으로만 돈다\n`);
  } else {
    for (const a of 검사.filter(x => x.상태 === '인증')) 걸림들.push({ 이름: a.이름, 종류: a.인증종류 || '인증', 사유: a.사유 });
    차례 = 계정차례(env, { 검사 });
  }
  if (!차례.length) process.stderr.write('[오푸스워커] 돌릴 수 있는 구독 계정이 없다\n');
  else process.stderr.write(`[오푸스워커] 계정 차례: ${차례.map(표시).join(' → ')}\n`);
  let 일했음 = false;
  let 앞글 = '';
  for (let i = 0; i < 차례.length; i++) {
    const 계정 = 차례[i];
    const 지시문 = 일했음 ? 이어하기지시문(원래, 앞글) : 원래;
    process.stderr.write(`[오푸스워커] ${i + 1}/${차례.length}번째 시도 · 계정 ${계정.이름}${일했음 ? ' · 이어하기' : ''}\n`);
    const r = await 한번돌리기({ 계정, 지시문, 옵션, env });
    if (r.session_id) process.stderr.write(`[오푸스워커] session_id ${r.session_id}\n`);
    if (r.막힘 && !r.지시문보냄) {
      process.stderr.write(`[오푸스워커] 계정 ${계정.이름} 건너뜀 · 지시문을 보내기 전 ${r.막힘}(${r.막힘사유})\n`);
      걸림들.push({ 이름: 계정.이름, 종류: r.막힘, 사유: r.막힘사유 });
      continue;
    }
    if (r.막힘) {
      process.stderr.write(`[오푸스워커] 계정 ${계정.이름} 실행 중단 · ${r.막힘}(${r.막힘사유}) · 도구 호출 ${r.도구수}번${옵션.세션 ? '' : ' · 곧바로 다음 계정으로'}\n`);
      걸림들.push({ 이름: 계정.이름, 종류: r.막힘, 사유: r.막힘사유 });
      if (r.도구수 > 0) 일했음 = true;
      if (r.도구수 > 0 && r.마지막글) 앞글 = r.마지막글;
      continue;
    }
    if (!r.is_error && r.code === 0 && r.결과 != null) {
      process.stdout.write(`${r.결과}\n`);
      process.stderr.write(`[오푸스워커] 완료 · 계정 ${계정.이름}\n`);
      return 0;
    }
    const 종류 = 막힘종류(r);
    if (!종류) {
      const 사유 = [r.결과, r.오류배열, r.남은글].filter(Boolean).join('\n');
      process.stderr.write(`[오푸스워커] 계정 ${계정.이름}에서 한도 아닌 실패(종료 ${r.code}) · 다음 계정으로 넘기지 않는다\n${짧게(사유, 2000)}\n`);
      return r.code || 1;
    }
    process.stderr.write(`[오푸스워커] 계정 ${계정.이름} ${종류} 문제 · 도구 호출 ${r.도구수}번${옵션.세션 ? '' : ' · 곧바로 다음 계정으로'}\n`);
    걸림들.push({ 이름: 계정.이름, 종류, 사유: null });
    if (r.도구수 > 0) 일했음 = true;
    if (r.도구수 > 0 && r.마지막글) 앞글 = r.마지막글;
  }
  return 끝코드(걸림들, { 세션: 옵션.세션 });
}

module.exports = { 실행, 계정차례, 계정검사, 막힘종류, 이어하기머리말, 자식환경, 넘길인자검사, claude명령, 세션있음, 사용량점검, 초기화점검, 다시인증점검, 중복열쇠, 끝코드 };

if (require.main === module) {
  실행(process.argv.slice(2)).then(code => { process.exitCode = code; }, e => {
    process.stderr.write(`[오푸스워커] ${e?.message || e}\n`);
    process.exitCode = 2;
  });
}
