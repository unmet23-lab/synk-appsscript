'use strict';
/**
 * 수집에 쓰는 모델 — 한 곳(2026-12-01 유호님 「앞으로 모든 수집관련 시스템은 6.2 SOL MAX 랑 제미나이 딥 리서치 또는 AGY 수집을 이용하자.
 * 만약 고정적으로 수집이 필요한거는 6.2 SOL MAX + 네온 EXTRAHIGH로 딥리서치하자」).
 *
 * - SOL: GPT 6.3 Astra · 추론 high(2026-12-12 유호님 「싹다 6.3 아스트라로 바꿔봐」로 6.2 SOL MAX에서 전환, 이름 SOL은 하위 호환으로 둔다). Codex CLI 구독으로 부른다(`tools/codex계정.js exec`, 웹 검색 live).
 * - 카본: Gemini 4 Carbon high. agy 구독으로 부른다(`agy -p`, search_web). 계정 고르기는 tools/lib/agy계정.js.
 * - 네온: Gemini 웹의 「심층 분석 4 Neon」 딥리서치. 고정 수집(정해진 주기로 같은 주제를 모으는 일)에 쓴다.
 *   사고 수준 메뉴는 「낮음 · 보통 · 높음」뿐이라 「Extra high」는 없다(12-01 17:12 실측). 가장 높은 「높음」 시험은 「Something went wrong」으로,
 *   「보통」도 오류로 끝났다(12-01). 그래서 사고 수준은 건드리지 않는다. 지금 값은 tools/수요스캔/카본조사.js 기본설정의 `수준`(「기본」)이 정본이다.
 * 그록은 X 읽기만 맡는다(12-01 유호님 「X만 그록에 남기기」). Claude(Opus)는 수집을 맡지 않는다.
 */
const SOL = Object.freeze({ 이름: 'SOL', 모델: 'gpt-6.3-astra', 추론: 'high' });
const 카본 = Object.freeze({ 이름: '카본', 모델: 'gemini-4-carbon-high' });
const 네온 = Object.freeze({ 이름: '네온', 웹모델: 'Neon', 수준: '기본' });

/*
 * 솔리오 워크플로우 지도 연동(12-04, Live IPC). 데스크톱 앱이 살아 있는 동안 서비스마다 로컬 소켓 하나를 열어 두고,
 * 접속하면 메모리의 지금 상태 한 줄 JSON을 주고 닫는다(자리 번호 · 모델 번호 · 세션 번호뿐, 회원 정보 · 비밀값 없음). 디스크 파일은 없다.
 * 엔드포인트는 desktop/src/solio-workflow-config.cjs의 workflowIpcEndpoint와 똑같이 userData의 SHA-256으로 정한다.
 * 연결 실패(ENOENT · ECONNREFUSED) · 시간 초과 · 16KB 초과 · 깨진 글 · 비활성 · 세션 번호 없음이면 예외 없이 null이고, 수집 스크립트는 위의 기본값을 쓴다.
 * 받은 값은 아래 허용표의 번호만 다시 골라 담고, 같은 회사 도구에서만 쓴다. 받은 글이 명령줄에 그대로 들어가는 일은 없다.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

/* 데스크톱 앱(설치한 SYNK Platform Preview)의 userData. desktop/src/main.cjs가 appData/SYNK Desktop/<sessionScope>로 정한다 */
const 앱조각들 = Object.freeze(['SYNK Desktop', 'im.synk.platform.preview']);
const 파이프머리 = '\\\\.\\pipe\\synk-solio-wf-';
const 앱소켓이름 = 'im.synk.platform.preview.sock';
const 파이프형식 = /^\\\\\.\\pipe\\synk-solio-wf-[a-z0-9-]+$/i;
const 세션형식 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const 최대크기 = 16 * 1024;
const 노드들 = Object.freeze(['collectContests', 'collectOss', 'collectDesign']);
const 모든노드 = Object.freeze(['writer', 'reviewPrimary', 'reviewFinal', 'collectDesign', 'collectOss', 'collectContests']);
const 도구회사 = Object.freeze({ sol: 'gpt', codex: 'gpt', carbon: 'gemini', gemini: 'gemini', opus: 'claude', claude: 'claude' });
const 허용 = Object.freeze({
  'gpt-6.3-astra-xhigh': Object.freeze({ vendor: 'gpt', 모델: 'gpt-6.3-astra', 추론: 'xhigh' }),
  'gpt-6.3-astra': Object.freeze({ vendor: 'gpt', 모델: 'gpt-6.3-astra', 추론: 'high' }),
  'gpt-6-luna': Object.freeze({ vendor: 'gpt', 모델: 'gpt-6-luna', 추론: 'low' }),
  'gemini-4-carbon-high': Object.freeze({ vendor: 'gemini', 모델: 'gemini-4-carbon-high' }),
  'gemini-4-neon': Object.freeze({ vendor: 'gemini', 모델: 'gemini-4-neon' }),
  'claude-opus-5-6': Object.freeze({ vendor: 'claude', 모델: 'claude-opus-5-6' }),
  'claude-fable-5-2': Object.freeze({ vendor: 'claude', 모델: 'claude-fable-5-2' }),
  'claude-haiku-5-5': Object.freeze({ vendor: 'claude', 모델: 'claude-haiku-5-5' }),
});
/* 과도기에 구버전 Solio 앱이 IPC로 보내는 옛 모델 번호를 정본으로 올린다 */
const 구형모델별칭 = Object.freeze({
  'gpt-6.2-astra': 'gpt-6.3-astra',
  'gpt-6.2-sol-max': 'gpt-6.3-astra-xhigh',
  'claude-opus-5-5': 'claude-opus-5-6',
});
const 해시 = (글) => crypto.createHash('sha256').update(글).digest('hex').slice(0, 16);
const 내uid = () => (typeof process.getuid === 'function' ? process.getuid() : -1);
const 객체 = (j) => !!j && typeof j === 'object' && !Array.isArray(j);

/** 데스크톱 앱의 기본 userData(Electron appData + SYNK Desktop/im.synk.platform.preview) */
function 기본userData(env = process.env, platform = process.platform, homedir = os.homedir()) {
  const p = platform === 'win32' ? path.win32 : path.posix;
  const 바탕 = platform === 'win32' ? (env?.APPDATA || p.join(homedir, 'AppData', 'Roaming'))
    : platform === 'darwin' ? p.join(homedir, 'Library', 'Application Support')
      : (env?.XDG_CONFIG_HOME || p.join(homedir, '.config'));
  return p.join(바탕, ...앱조각들);
}

/* 조상 폴더 하나가 믿을 만한지. 데스크톱 서버(solio-workflow-config.cjs의 trustedAncestor)와 같은 검증이다(WFCLI-R12 P0-4)
   - 링크가 아닌 폴더이고 주인이 root이거나 나다
   - 그룹 · 기타 쓰기가 열려 있으면 sticky여야 한다(/tmp 1777처럼). 아니면 남이 그 아래 조각을 바꿔 넣을 수 있어 거절한다 */
function 믿는조상(st, uid) {
  if (st.isSymbolicLink() || !st.isDirectory()) return false;
  if (st.uid !== 0 && st.uid !== uid) return false;
  return (st.mode & 0o022) === 0 || (st.mode & 0o1000) !== 0;
}
/* POSIX 소켓을 믿어도 되는지: /부터 소켓 부모 폴더까지 모든 조상이 믿는조상을 지나고,
   부모 폴더와 소켓이 내 것이며 남에게 닫혀 있다(서버와 같은 기준, WFCLI-R12 P0-4) */
function 소켓믿음(소켓, { lstat = fs.lstatSync, uid = 내uid() } = {}) {
  try {
    if (typeof 소켓 !== 'string' || !path.posix.isAbsolute(소켓) || 소켓.includes('\0') || 소켓.split('/').includes('..')) return false;
    const 부모 = path.posix.dirname(path.posix.resolve(소켓));
    if (!믿는조상(lstat('/'), uid)) return false;
    let 자리 = '/', 폴더 = lstat('/');
    for (const 조각 of 부모.split('/').filter(Boolean)) {
      자리 = path.posix.join(자리, 조각);
      폴더 = lstat(자리);
      if (!믿는조상(폴더, uid)) return false;
    }
    if (폴더.uid !== uid || (폴더.mode & 0o077) !== 0) return false;
    const st = lstat(소켓);
    return !st.isSymbolicLink() && st.isSocket() && st.uid === uid && (st.mode & 0o077) === 0;
  } catch { return false; }
}
/* 직접 받은 엔드포인트 검증. Windows는 정해진 파이프 이름 꼴만, POSIX는 Windows 파이프 꼴이 아닌 절대 경로의 내 소켓만 */
function 엔드포인트검증(값, platform = process.platform) {
  if (typeof 값 !== 'string' || !값) return null;
  if (platform === 'win32') return 파이프형식.test(값) ? 값 : null;
  if (값.toLowerCase().startsWith('\\\\.\\pipe\\') || 값.startsWith('//./pipe/')) return null;
  return 소켓믿음(값) ? 값 : null;
}
/* userData에서 엔드포인트를 계산한다(데스크톱 workflowIpcEndpoint와 같은 식). Windows는 파일 시스템을 건드리지 않는다.
   POSIX 소켓 폴더는 $TMPDIR · XDG_RUNTIME_DIR을 보지 않고 늘 고정 /tmp의 실제 경로(macOS /private/tmp) 아래 synk-wf-<uid>다.
   GUI 앱과 cron · systemd · launchd 예약 CLI의 환경 변수가 달라도 같은 소켓을 찾는다(WFCLI-R10 P1-6) */
function 엔드포인트계산(userData, env = process.env, platform = process.platform, { 기본탐색 = false } = {}) {
  void env;
  try {
    const 소켓 = 엔드포인트이름(userData, platform, { 기본탐색 });
    if (!소켓 || platform === 'win32') return 소켓;
    return 소켓믿음(소켓) ? 소켓 : null;
  } catch { return null; }
}
/** userData가 설치한 앱의 기본 자리(…/SYNK Desktop/im.synk.platform.preview)인지. Windows는 대소문자를 가리지 않는다(WFCLI-R11 P1-4) */
function 기본앱userData인지(userData, platform = process.platform) {
  if (typeof userData !== 'string' || !userData || userData.includes('\0')) return false;
  // 플랫폼 경로 모듈의 basename · dirname으로 본다. POSIX에서 \는 이름의 한 글자다(WFCLI-R12 P2-1, 데스크톱 isDefaultAppUserData와 같은 식)
  const p = platform === 'win32' ? path.win32 : path.posix;
  const norm = p.resolve(userData);
  const leaf = p.basename(norm), parent = p.basename(p.dirname(norm));
  if (!leaf || !parent) return false;
  return platform === 'win32'
    ? leaf.toLowerCase() === 앱조각들[1].toLowerCase() && parent.toLowerCase() === 앱조각들[0].toLowerCase()
    : leaf === 앱조각들[1] && parent === 앱조각들[0];
}
/** userData에서 엔드포인트 이름만 계산한다(데스크톱 workflowIpcEndpoint와 같은 식, 파일 시스템 검증 없음).
 *  설치한 앱의 기본 userData면 바탕 폴더($XDG_CONFIG_HOME 등)와 상관없이 POSIX 고정 이름 im.synk.platform.preview.sock이라,
 *  GUI 앱에만 XDG_CONFIG_HOME이 있어도 cron 예약 CLI가 같은 소켓을 찾는다. 다른 userData(시험)는 경로 해시다(WFCLI-R11 P1-4).
 *  Windows 호스트에서 POSIX 이름을 계산할 때(시험)는 디스크를 보지 않고 /tmp 그대로다 */
function 엔드포인트이름(userData, platform = process.platform, { 기본탐색 = false } = {}) {
  if (typeof userData !== 'string' || !userData || userData.includes('\0')) return null;
  if (platform === 'win32') return 파이프머리 + 해시(path.win32.resolve(userData).toLowerCase());
  const 바탕 = process.platform === 'win32' ? '/tmp' : fs.realpathSync.native('/tmp');
  // 고정 이름은 userData를 적지 않은 기본 앱 자동 탐색일 때만이다. userData 인자나 SOLIO_WORKFLOW_USER_DATA로 적은 프로필은
  // …/SYNK Desktop/im.synk.platform.preview로 끝나도 전체 경로 해시다(WFCLI-R13 P0-1)
  const 이름 = 기본탐색 === true && 기본앱userData인지(userData, platform) ? 앱소켓이름 : 해시(path.posix.resolve(userData)) + '.sock';
  return path.posix.join(바탕, 'synk-wf-' + 내uid(), 이름);
}

/** 지금 읽을 엔드포인트. SOLIO_WORKFLOW_ENDPOINT를 적었으면(빈 글 포함) 검증해 쓰고(틀리거나 비면 null), 없으면 SOLIO_WORKFLOW_USER_DATA나 기본 userData에서 계산한다.
 *  SOLIO_WORKFLOW_ENDPOINT=""는 기본 앱 파이프로 새지 않고 거절이다(WFCLI-R10 P2-1) */
function 활성엔드포인트(env = process.env, platform = process.platform, homedir = os.homedir()) {
  if (env && Object.hasOwn(env, 'SOLIO_WORKFLOW_ENDPOINT') && env.SOLIO_WORKFLOW_ENDPOINT !== undefined) return 엔드포인트검증(env.SOLIO_WORKFLOW_ENDPOINT, platform);
  if (env?.SOLIO_WORKFLOW_USER_DATA) return 엔드포인트계산(env.SOLIO_WORKFLOW_USER_DATA, env, platform);
  return 엔드포인트계산(기본userData(env, platform, homedir), env, platform, { 기본탐색: true });
}

/* 받은 글을 허용표의 번호로만 다시 짓는다. 믿을 수 없으면 null */
function 다듬기(j) {
  if (!객체(j) || j.v !== 1 || j.active !== true || typeof j.sessionId !== 'string' || !세션형식.test(j.sessionId)) return null;
  if (!객체(j.assignments) || !Array.isArray(j.chosen)) return null;
  const assignments = {};
  for (const id of 모든노드) {
    const 값 = j.assignments[id];
    const 정규화 = typeof 값 === 'string' && Object.hasOwn(구형모델별칭, 값) ? 구형모델별칭[값] : 값;
    if (typeof 정규화 === 'string' && Object.hasOwn(허용, 정규화)) assignments[id] = 정규화;
  }
  const chosen = 모든노드.filter((id) => j.chosen.includes(id) && Object.hasOwn(assignments, id));
  if (!chosen.length) return null;
  const updatedAt = Number.isSafeInteger(j.updatedAt) && j.updatedAt > 0 ? j.updatedAt : null;
  return { v: 1, active: true, sessionId: j.sessionId, assignments, chosen, updatedAt };
}

/** 데스크톱 앱에 물어 지금 배정을 읽는다. 어떤 실패도 예외 없이 null */
async function 워크플로우읽기({ 엔드포인트, userData, env, 시간ms = 300 } = {}) {
  const 환경 = env || process.env;
  let 대상 = null;
  try {
    대상 = 엔드포인트 !== undefined && 엔드포인트 !== null ? 엔드포인트검증(엔드포인트)
      : userData ? 엔드포인트계산(userData, 환경) : 활성엔드포인트(환경);
  } catch { 대상 = null; }
  if (!대상) return null;
  const 글 = await new Promise((resolve) => {
    let 끝남 = false, 받은 = [], 크기 = 0, 소켓 = null, 시계 = null;
    const 끝 = (값) => {
      if (끝남) return;
      끝남 = true;
      clearTimeout(시계);
      try { 소켓?.destroy(); } catch { /* 이미 닫혔다 */ }
      resolve(값);
    };
    시계 = setTimeout(() => 끝(null), Math.max(1, Number(시간ms) || 300));
    try { 소켓 = net.connect(대상); } catch { 끝(null); return; }
    소켓.on('error', () => 끝(null));
    소켓.on('data', (조각) => {
      크기 += 조각.length;
      if (크기 > 최대크기) { 끝(null); return; }
      받은.push(조각);
      const 모음 = Buffer.concat(받은);
      const 줄끝 = 모음.indexOf(0x0a);
      if (줄끝 >= 0) 끝(모음.subarray(0, 줄끝).toString('utf8'));
    });
    소켓.on('end', () => 끝(Buffer.concat(받은).toString('utf8')));
    소켓.on('close', () => 끝(받은.length ? Buffer.concat(받은).toString('utf8') : null));
  });
  if (typeof 글 !== 'string' || !글.trim()) return null;
  try { return 다듬기(JSON.parse(글)); } catch { return null; }
}

/** 노드에 손님이 고른 모델이 이 도구 회사 것이면 그 값, 아니면 기본값 */
async function 노드모델(노드ID, 도구종류, { 기본 = {}, 엔드포인트, userData, env } = {}) {
  const 기본값 = { ...기본, 출처: '기본', 선택모델ID: null };
  if (!노드들.includes(노드ID) || !Object.hasOwn(도구회사, 도구종류)) return 기본값;
  const 설정 = await 워크플로우읽기({ 엔드포인트, userData, env });
  if (!설정 || !설정.chosen.includes(노드ID)) return 기본값;
  const id = 설정.assignments[노드ID];
  const 값 = typeof id === 'string' && Object.hasOwn(허용, id) ? 허용[id] : null;
  if (!값 || 값.vendor !== 도구회사[도구종류]) return 기본값;
  // 세션 번호를 함께 돌려준다. 수집 스크립트는 프로세스를 띄우기 직전 다시 읽어 같은 세션인지 본다
  return { ...기본, 모델: 값.모델, ...(값.추론 ? { 추론: 값.추론 } : {}), 출처: 'solio', 선택모델ID: id, 세션ID: 설정.sessionId };
}

/** 솔리오 출처 모델로 띄운 실행이 끝난 뒤, 답을 저장 · 집계하기 직전에 그 로그인 세션이 아직 살아 있는지 본다(WFCLI-R10 P1-5).
 *  노드 배정은 보지 않고 세션 번호만 견준다. 같은 세션에서 그 자리를 다른 회사 모델로 바꿔도 이미 끝난 답은 그대로 쓰고,
 *  로그아웃 · 다른 회원 전환 · 초기화 · 앱 꺼짐이면 거짓이다. 세션 번호가 없으면 거짓 */
async function 세션그대로(세션ID, { 엔드포인트, userData, env } = {}) {
  if (typeof 세션ID !== 'string' || !세션ID) return false;
  const 현재 = await 워크플로우읽기({ 엔드포인트, userData, env });
  return Boolean(현재 && 현재.active === true && 현재.sessionId === 세션ID);
}
/** 지금 솔리오 세션 번호(없으면 null). 디스크 · 메모리의 솔리오 출처 답을 이 세션 것만 남길 때 쓴다(WFCLI-R10 P0-1 · P0-2) */
async function 현재세션({ 엔드포인트, userData, env } = {}) {
  const 현재 = await 워크플로우읽기({ 엔드포인트, userData, env });
  return 현재?.sessionId || null;
}
/** 솔리오 출처 답이면 허용 세션과 같은 세션일 때만 참. 기본 출처 답은 늘 참 */
const 세션맞는답 = (답, 허용세션ID) => !답 || 답.모델출처 !== 'solio' || (!!허용세션ID && 답.세션ID === 허용세션ID);
const 세션바뀜 = Object.freeze({ 건너뜀: true, 결과: '건너뜀', 까닭: '실행 중 솔리오 세션이 바뀌어 결과를 저장하지 않음' });

module.exports = { 소켓믿음, 믿는조상, 세션그대로, 세션바뀜, 현재세션, 세션맞는답, SOL, 카본, 네온, 기본userData, 기본앱userData인지, 엔드포인트이름, 활성엔드포인트, 워크플로우읽기, 노드모델, 허용모델: 허용, 수집노드: 노드들, 도구회사 };
