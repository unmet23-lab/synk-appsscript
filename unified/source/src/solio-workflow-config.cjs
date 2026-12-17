'use strict';
// 솔리오 유료 9(12-04): LLM 협업 워크플로우 지도와 원클릭 검수 · 수집 모델 바꾸기.
// - 저장: userData/SolioWorkflowConfig/m-<회원 번호 SHA-256>.json. 회원마다 한 줄 차례, 임시 파일 + rename, 이름 바꾸기 앞뒤의 로그인 확인.
// - 회원은 getAuthState()에서만 읽는다. 구독 연결은 getSubscriptions()의 회사별 참 · 거짓만 읽는다(이메일 · 비밀값은 받지 않는다).
// - 자동 점검: 작성과 1차 검수가 같은 회사면 SAME_VENDOR_REVIEW, 연결하지 않은 회사의 모델을 맡긴 자리는 UNCONNECTED_VENDOR.
// - 외부 CLI 연동(12-04): 손님이 고른 자리를 디스크에 남기지 않는다. 서비스마다 로컬 소켓(Windows 이름 있는 파이프) 하나를 열어 두고,
//   tools/수집/모델.js가 접속하면 메모리의 지금 상태(자리 · 모델 번호와 세션 번호뿐, 회원 정보 · 비밀값 없음) 한 줄을 준다.
//   로그아웃 · 계정 전환 · 초기화 · 종료는 같은 틱에서 비활성이 되고, 앱이 죽으면 OS가 소켓을 거두어 CLI는 기본값으로 돌아간다.
const crypto = require('node:crypto');
const fs = require('./write-guard.cjs').fs;
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const {fail, createLogin, memberBase, readMemberJson, writeAtomic, createLine, fsp} = require('./solio-member-file.cjs');

const model = (id, name, vendor, tier, description) => Object.freeze({id, name, vendor, tier, description});
const WORKFLOW_MODELS = Object.freeze([
  model('claude-opus-5-5', 'Claude Opus 5.5', 'claude', 'high', '복잡한 구현과 긴 문서 작성에 강합니다'),
  model('claude-fable-5-2', 'Claude Fable 5.2', 'claude', 'high', '설계 검토와 최종 품질 검수에 강합니다'),
  model('claude-haiku-5-5', 'Claude Haiku 5.5', 'claude', 'light', '빠르고 가벼운 1단계 분류에 맞습니다'),
  model('gpt-6.3-astra-xhigh', 'GPT 6.3 Astra XHigh', 'gpt', 'high', '독립 교차 검수와 핵심 구조 점검에 강합니다'),
  model('gpt-6.3-astra', 'GPT 6.3 Astra', 'gpt', 'high', '일반 구현과 웹 수집 조사에 강합니다'),
  model('gpt-6-luna', 'GPT 6 Luna', 'gpt', 'light', '낮은 비용으로 빠른 1차 탐색을 맡습니다'),
  model('gemini-4-neon', 'Gemini 4 Neon', 'gemini', 'high', '전체 기획 조율과 심층 리서치에 강합니다'),
  model('gemini-4-carbon-high', 'Gemini 4 Carbon', 'gemini', 'high', '화면 점검과 오픈소스와 디자인 수집에 강합니다'),
]);
const MODEL_BY_ID = new Map(WORKFLOW_MODELS.map(m => [m.id, m]));
// 예전 판이 디스크에 남긴 모델 번호를 지금 정본으로 올린다. 새 저장 입력(setAssignment)은 정본만 받는다
const LEGACY_MODEL_ALIASES = Object.freeze({'gpt-6.2-astra': 'gpt-6.3-astra', 'gpt-6.2-sol-max': 'gpt-6.3-astra-xhigh'});
const canonicalModelId = id => (typeof id === 'string' && Object.hasOwn(LEGACY_MODEL_ALIASES, id) ? LEGACY_MODEL_ALIASES[id] : id);
const node = (id, group, name, defaultModel, fallback) => Object.freeze({id, group, name, defaultModel, fallback});
const WORKFLOW_NODES = Object.freeze([
  node('writer', 'work', '작성과 구현', 'claude-opus-5-5', 'gpt-6.3-astra'),
  node('reviewPrimary', 'review', '1차 교차 검수', 'gpt-6.3-astra-xhigh', 'gemini-4-carbon-high'),
  node('reviewFinal', 'review', '2차 최종 검수', 'claude-fable-5-2', 'claude-opus-5-5'),
  node('collectDesign', 'collect', '디자인 참고 수집', 'gpt-6.3-astra', 'gemini-4-carbon-high'),
  node('collectOss', 'collect', 'GitHub와 허깅페이스 수집', 'gemini-4-carbon-high', 'gpt-6.3-astra'),
  node('collectContests', 'collect', '공모전과 지원사업 수집', 'gpt-6.3-astra', 'gemini-4-neon'),
]);
const NODE_IDS = Object.freeze(WORKFLOW_NODES.map(n => n.id));
const DEFAULT_ASSIGNMENTS = Object.freeze(Object.fromEntries(WORKFLOW_NODES.map(n => [n.id, n.defaultModel])));
const preset = (id, name, description, assignments) => Object.freeze({id, name, description, assignments: Object.freeze(assignments)});
const WORKFLOW_PRESETS = Object.freeze([
  preset('solio_recommended', '솔리오 추천 균형 구성', '작성은 Claude Opus 5.5, 1차 검수는 GPT 6.3 Astra XHigh, 2차 검수는 Claude Fable 5.2, 수집은 GPT와 Gemini가 나눠 맡습니다.',
    {...DEFAULT_ASSIGNMENTS}),
  preset('speed_saving', '토큰 절약 빠른 구성', '가벼운 모델을 먼저 써서 빠르고 적은 사용량으로 돌립니다.',
    {writer: 'claude-haiku-5-5', reviewPrimary: 'gpt-6-luna', reviewFinal: 'claude-haiku-5-5', collectDesign: 'gpt-6-luna', collectOss: 'gpt-6-luna', collectContests: 'gpt-6-luna'}),
  preset('gpt_lead', 'GPT 중심 구성', '작성은 GPT 6.3 Astra, 1차 검수는 Claude Fable 5.2, 2차 검수는 Gemini 4 Carbon이 맡습니다.',
    {writer: 'gpt-6.3-astra', reviewPrimary: 'claude-fable-5-2', reviewFinal: 'gemini-4-carbon-high', collectDesign: 'gpt-6.3-astra', collectOss: 'gpt-6.3-astra', collectContests: 'gpt-6.3-astra'}),
  preset('claude_lead', 'Claude 중심 구성', '작성은 Claude Opus 5.5, 1차 검수는 GPT 6.3 Astra XHigh, 2차 검수는 Gemini 4 Carbon이 맡습니다.',
    {writer: 'claude-opus-5-5', reviewPrimary: 'gpt-6.3-astra-xhigh', reviewFinal: 'gemini-4-carbon-high', collectDesign: 'gemini-4-carbon-high', collectOss: 'gemini-4-carbon-high', collectContests: 'gemini-4-neon'}),
]);
const PRESET_BY_ID = new Map(WORKFLOW_PRESETS.map(p => [p.id, p]));
const VENDORS = Object.freeze(['claude', 'gpt', 'gemini']);

/* 워크플로우 지도에서 고른 모델을 데스크톱 도구(Claude · Codex CLI)가 부르는 이름으로 옮긴다. Gemini 모델은 이 도구들로 부르지 않는다 */
const cli = (provider, opts) => Object.freeze({provider, opts: Object.freeze(opts)});
const WORKFLOW_CLI = Object.freeze({
  'claude-opus-5-5': cli('claude', {model: 'claude-opus-5-5'}), 'claude-fable-5-2': cli('claude', {model: 'claude-fable-5-2'}), 'claude-haiku-5-5': cli('claude', {model: 'haiku'}),
  'gpt-6.3-astra-xhigh': cli('codex', {model: 'gpt-6.3-astra', effort: 'xhigh'}), 'gpt-6.3-astra': cli('codex', {model: 'gpt-6.3-astra', effort: 'high'}), 'gpt-6-luna': cli('codex', {model: 'gpt-6-luna', effort: 'low'}),
});
/* workflowModel(nodeId)이 손님이 그 자리에 고른 모델 번호를 돌려준다. 그 모델이 provider의 도구로 부를 수 있으면 그 옵션을,
   고르지 않았거나 다른 회사 · Gemini 모델이거나 읽다 실패하면 fallback의 사본을 돌려준다 */
async function resolveWorkflowTurnOptions(workflowModel, nodeId, provider, fallback = {}) {
  let chosen = null;
  try { chosen = typeof workflowModel === 'function' ? await workflowModel(nodeId) : null; } catch { chosen = null; }
  chosen = canonicalModelId(chosen);
  const hit = typeof chosen === 'string' && Object.hasOwn(WORKFLOW_CLI, chosen) ? WORKFLOW_CLI[chosen] : null;
  return hit && hit.provider === provider ? {...hit.opts} : {...fallback};
}
/* 예전 판의 프리셋을 그대로 저장한 6자리 스냅샷. 6자리가 모두 같을 때만 지금 프리셋으로 옮긴다
   (gpt-6.2-sol-max를 자리마다 XHigh로 올리면 수집 자리가 지금 프리셋과 어긋나기 때문이다) */
const LEGACY_PRESET_SNAPSHOTS = Object.freeze([
  {to: 'solio_recommended', match: {writer: ['claude-opus-5-5'], reviewPrimary: ['gpt-6.2-sol-max'], reviewFinal: ['claude-fable-5-2'],
    collectDesign: ['gpt-6.2-sol-max'], collectOss: ['gemini-4-carbon-high'], collectContests: ['gpt-6.2-sol-max']}},
  {to: 'gpt_lead', match: {writer: ['gpt-6.2-astra', 'gpt-6.3-astra'], reviewPrimary: ['claude-fable-5-2'], reviewFinal: ['gemini-4-carbon-high'],
    collectDesign: ['gpt-6.2-sol-max'], collectOss: ['gpt-6.2-sol-max'], collectContests: ['gpt-6.2-sol-max']}},
]);
const legacyPresetOf = src => LEGACY_PRESET_SNAPSHOTS.find(s => NODE_IDS.every(id => s.match[id].includes(src[id])))?.to ?? null;
function normalise(raw) {
  const assignments = {...DEFAULT_ASSIGNMENTS};
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) && raw.assignments && typeof raw.assignments === 'object' ? raw.assignments : {};
  const hasChosen = Array.isArray(raw?.chosen);
  const chosenSet = new Set(hasChosen ? raw.chosen.filter(id => NODE_IDS.includes(id)) : NODE_IDS);
  // 6자리를 모두 읽는 경우(옛 chosen 없는 파일이거나 6자리를 다 고른 파일)에만 옛 프리셋 스냅샷을 지금 프리셋으로 옮긴다
  const legacy = chosenSet.size === NODE_IDS.length ? legacyPresetOf(src) : null;
  if (legacy) Object.assign(assignments, PRESET_BY_ID.get(legacy).assignments);
  // 손님이 고르지 않은 자리는 디스크 값과 상관없이 지금 추천 값을 쓴다
  else for (const id of chosenSet) { const value = canonicalModelId(src[id]); if (typeof value === 'string' && MODEL_BY_ID.has(value)) assignments[id] = value; }
  // 손님이 직접 고른 자리. 나머지 자리는 추천 값을 보여 줄 뿐 실제 일의 모델을 바꾸지 않는다
  const chosen = NODE_IDS.filter(id => (hasChosen ? chosenSet.has(id) : assignments[id] !== DEFAULT_ASSIGNMENTS[id]));
  // 고른 자리가 하나도 없으면 초기화한 상태다
  const updatedAt = chosen.length && Number.isSafeInteger(raw?.updatedAt) && raw.updatedAt > 0 ? raw.updatedAt : null;
  return {v: 1, assignments, chosen, updatedAt};
}
/* 지금 배정이 프리셋 하나와 똑같으면 그 프리셋 번호 */
const presetOf = assignments => WORKFLOW_PRESETS.find(p => NODE_IDS.every(id => p.assignments[id] === assignments[id]))?.id ?? null;
/* 자동 점검. connected는 회사별 참 · 거짓(모르면 null) */
function warningsFor(assignments, connected) {
  const out = [];
  const writer = MODEL_BY_ID.get(assignments.writer), review = MODEL_BY_ID.get(assignments.reviewPrimary);
  if (writer && review && writer.vendor === review.vendor) {
    out.push({code: 'SAME_VENDOR_REVIEW', nodes: ['writer', 'reviewPrimary'], vendor: writer.vendor,
      message: '작성과 1차 검수를 같은 회사 모델이 맡고 있어요. 다른 회사 모델로 검수하면 놓친 문제를 더 잘 찾습니다.'});
  }
  if (connected) {
    for (const n of WORKFLOW_NODES) {
      const m = MODEL_BY_ID.get(assignments[n.id]);
      if (m && connected[m.vendor] === false) out.push({code: 'UNCONNECTED_VENDOR', node: n.id, vendor: m.vendor, model: m.id,
        message: `${n.name}에 고른 ${m.name}의 구독이 아직 연결되지 않았어요.`});
    }
  }
  return out;
}

/* ── 외부 CLI 연동(Live IPC, 12-04) ──
   손님이 고른 자리를 디스크에 남기지 않고, 앱이 살아 있는 동안 메모리(liveState)에만 둔다.
   서비스마다 프로세스 수명의 로컬 소켓 하나(Windows 이름 있는 파이프, macOS · Linux 유닉스 소켓)를 열어, 접속한 CLI에 지금 상태 한 줄 JSON을 주고 닫는다.
   앱이 꺼지거나 죽으면 OS가 소켓을 거두므로 CLI는 바로 연결 실패(ENOENT · ECONNREFUSED)를 받고 기본값으로 돌아간다. */
const IPC_PIPE_PREFIX = '\\\\.\\pipe\\synk-solio-wf-';
const IPC_MAX_CONNECTIONS = 32;
const IPC_SOCKET_TIMEOUT_MS = 500;
const ipcHash = text => crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
const myUid = () => (typeof process.getuid === 'function' ? process.getuid() : -1);
/* POSIX 소켓 폴더. 데스크톱 GUI 앱과 cron · systemd · launchd 예약 CLI가 $TMPDIR · XDG_RUNTIME_DIR 차이와 상관없이 늘 같은 자리를 찾도록
   고정 /tmp의 실제 경로(macOS /private/tmp, Linux /tmp) 아래 uid 폴더 하나로 정한다(WFCLI-R10 P1-6).
   Windows 호스트에서 POSIX 이름을 계산할 때(시험)는 디스크를 보지 않고 /tmp 그대로다 */
const posixSocketDir = () => path.posix.join(process.platform === 'win32' ? '/tmp' : fs.realpathSync.native('/tmp'), 'synk-wf-' + myUid());
/* 설치한 데스크톱 앱의 userData 끝 두 조각(desktop/src/main.cjs가 appData/SYNK Desktop/<sessionScope>로 정한다) */
const APP_USERDATA_TAIL = Object.freeze(['SYNK Desktop', 'im.synk.platform.preview']);
const APP_SOCKET_NAME = 'im.synk.platform.preview.sock';
/* userData가 설치한 앱의 기본 자리(…/SYNK Desktop/im.synk.platform.preview)인지. Windows는 대소문자를 가리지 않는다(WFCLI-R11 P1-4).
   플랫폼 경로 모듈의 basename · dirname으로 끝 두 조각을 본다. POSIX에서 \는 이름의 한 글자라 '/tmp/SYNK Desktop\im.synk.platform.preview'는 폴더 하나다(WFCLI-R12 P2-1) */
function isDefaultAppUserData(userData, platform = process.platform) {
  if (typeof userData !== 'string' || !userData || userData.includes('\0')) return false;
  const p = platform === 'win32' ? path.win32 : path.posix;
  const norm = p.resolve(userData);
  const leaf = p.basename(norm), parent = p.basename(p.dirname(norm));
  if (!leaf || !parent) return false;
  return platform === 'win32'
    ? leaf.toLowerCase() === APP_USERDATA_TAIL[1].toLowerCase() && parent.toLowerCase() === APP_USERDATA_TAIL[0].toLowerCase()
    : leaf === APP_USERDATA_TAIL[1] && parent === APP_USERDATA_TAIL[0];
}
/* userData에서 정해지는 엔드포인트. Windows는 파이프 이름뿐이라 디스크를 건드리지 않는다.
   POSIX는 sun_path 한도(macOS 104바이트)를 넘지 않게 짧은 실행 폴더 아래에 둔다. env는 예전 호출과 맞추려고 받기만 한다.
   POSIX에서 설치한 앱의 기본 userData면 바탕 폴더($XDG_CONFIG_HOME 등)와 상관없이 고정 이름이라, GUI 앱에만 XDG_CONFIG_HOME이 있어도
   cron 예약 CLI가 같은 소켓을 찾는다. 시험처럼 다른 userData는 경로 해시로 나눠 병렬 시험이 겹치지 않는다(WFCLI-R11 P1-4) */
/* 실제 OS 기본 앱 userData 자리들(WFCLI-R13 P0-1). Linux는 $XDG_CONFIG_HOME과 ~/.config, macOS는 ~/Library/Application Support 아래다 */
function defaultAppUserDataPaths(platform = process.platform, env = process.env, homedir = os.homedir()) {
  const bases = platform === 'darwin' ? [path.posix.join(homedir, 'Library', 'Application Support')]
    : [env?.XDG_CONFIG_HOME, path.posix.join(homedir, '.config')].filter(b => typeof b === 'string' && path.posix.isAbsolute(b));
  return bases.map(b => path.posix.resolve(b, ...APP_USERDATA_TAIL));
}
/* POSIX 고정 소켓 이름은 기본 앱일 때만 쓴다(WFCLI-R13 P0-1). useDefaultSocketName을 켰거나 userData가 실제 OS 기본 앱 자리와 똑같을 때만이고,
   임의 폴더 아래 …/profileA/SYNK Desktop/im.synk.platform.preview 같은 다른 프로필은 전체 경로 해시다 */
function workflowIpcEndpoint(userData, {platform = process.platform, useDefaultSocketName = false, env = process.env, homedir = os.homedir()} = {}) {
  if (typeof userData !== 'string' || !userData) throw new TypeError('userData is required');
  if (platform === 'win32') return IPC_PIPE_PREFIX + ipcHash(path.win32.resolve(userData).toLowerCase());
  const isDefault = isDefaultAppUserData(userData, platform) &&
    (useDefaultSocketName === true || defaultAppUserDataPaths(platform, env, homedir).includes(path.posix.resolve(userData)));
  if (isDefault) return path.posix.join(posixSocketDir(), APP_SOCKET_NAME);
  return path.posix.join(posixSocketDir(), ipcHash(path.posix.resolve(userData)) + '.sock');
}
/* 직접 받은 엔드포인트를 플랫폼별로 엄격히 검증한다(WFCLI-R10 P0-4). → {kind: 'pipe' | 'sock', path} 또는 null.
   - Windows: synk-solio-wf- 접두어의 로컬 이름 있는 파이프만. 다른 파이프 · 드라이브 경로 · 빈 글은 거절
   - POSIX: NUL · .. 조각 · Windows 파이프 꼴은 거절하고, 절대 경로만 정규화해 돌려준다
   서버 바인딩은 이 kind를 그대로 따른다 */
const IPC_PIPE_PATTERN = /^\\\\\.\\pipe\\synk-solio-wf-[a-z0-9-]+$/i;
function validateIpcEndpoint(raw, platform = process.platform) {
  if (typeof raw !== 'string' || !raw) return null;
  if (platform === 'win32') return IPC_PIPE_PATTERN.test(raw) ? {kind: 'pipe', path: raw} : null;
  if (raw.includes('\0') || raw.split(/[\\/]+/).includes('..')) return null;
  if (raw.toLowerCase().startsWith('\\\\.\\pipe\\') || raw.startsWith('//./pipe/')) return null;
  if (!path.posix.isAbsolute(raw)) return null;
  return {kind: 'sock', path: path.posix.resolve(raw)};
}
/* 예전 이름: 검증을 지난 경로만(이 플랫폼 기준) */
function cleanIpcEndpoint(raw, platform = process.platform) {
  return validateIpcEndpoint(raw, platform)?.path ?? null;
}
/* 이미 있는 조상 폴더 하나가 믿을 만한지(WFCLI-R11 P0-4). → 그 lstat 또는 null
   - 링크가 아닌 폴더이고 실제 경로가 그 자리 그대로다
   - 주인이 root이거나 나다
   - 남이 그 아래 조각을 바꿔 넣을 수 없다: 그룹 · 기타 쓰기가 없거나, 있으면 sticky(/tmp의 1777처럼 남의 것은 지우거나 이름을 바꾸지 못한다) */
function trustedAncestor(at, uid) {
  const st = fs.lstatSync(at);
  if (st.isSymbolicLink() || !st.isDirectory() || fs.realpathSync.native(at) !== at) return null;
  if (st.uid !== 0 && st.uid !== uid) return null;
  if ((st.mode & 0o022) !== 0 && (st.mode & 0o1000) === 0) return null;
  return st;
}
/* POSIX 소켓 부모 폴더를 뿌리부터 한 조각씩 내려가며 검증한다(WFCLI-R10 P0-3 · R11 P0-4).
   있는 조각은 trustedAncestor를 지나야 하고, create면 없는 조각을 검증을 마친 바로 위 폴더 아래에만 0o700으로 하나씩 만들어 곧바로 다시 본다.
   recursive mkdir로 링크 너머에 폴더를 만드는 일이 없다. 마지막 폴더는 내 것이고 남에게 닫혀 있어야 한다.
   → 마지막 폴더의 {path, dev, ino} 또는 null */
function checkPosixDir(dir, {create = false} = {}) {
  const target = path.posix.resolve(dir);
  const uid = myUid();
  if (target.includes('\0') || !trustedAncestor('/', uid)) return null;
  let at = '/', st = null;
  for (const part of target.split('/').filter(Boolean)) {
    at = path.posix.join(at, part);
    let exists = true;
    try { fs.lstatSync(at); } catch (e) { if (e.code !== 'ENOENT') return null; exists = false; }
    if (!exists) {
      if (!create) return null;
      try { fs.mkdirSync(at, {mode: 0o700}); } catch (e) { if (e.code !== 'EEXIST') return null; }
    }
    st = trustedAncestor(at, uid);
    if (!st) return null;
  }
  if (!st) st = fs.lstatSync(target);
  if (st.uid !== uid || (st.mode & 0o077) !== 0) return null;
  return {path: target, dev: st.dev, ino: st.ino};
}
const ensurePosixDir = dir => checkPosixDir(dir, {create: true});
/* 처음 검증한 부모 폴더가 지금도 같은 길 · 같은 폴더(dev, ino)인지 다시 본다 */
function sameTrustedDir(first) {
  let now = null;
  try { now = checkPosixDir(first.path); } catch { now = null; }
  return !!now && now.path === first.path && now.dev === first.dev && now.ino === first.ino;
}
/* 그 소켓에 누가 응답하는지 본다. 'alive'(연결됨 · 모름) · 'dead'(ECONNREFUSED, 죽은 잔여 소켓) · 'gone'(사라짐) */
function probeSocket(cleanPath, timeoutMs = 300) {
  return new Promise(resolve => {
    let done = false, sock = null, timer = null;
    const end = v => { if (done) return; done = true; clearTimeout(timer); try { sock?.destroy(); } catch {} resolve(v); };
    timer = setTimeout(() => end('alive'), timeoutMs);
    try { sock = net.connect(cleanPath); } catch { end('alive'); return; }
    sock.once('connect', () => end('alive'));
    sock.once('error', e => end(e && e.code === 'ECONNREFUSED' ? 'dead' : e && e.code === 'ENOENT' ? 'gone' : 'alive'));
  });
}
/* POSIX 소켓 폴더를 0o700으로 준비하고, 죽은 내 잔여 소켓만 지운다(WFCLI-R9 P1-2).
   살아 있는 서비스가 응답하는 소켓은 지우지 않고 EADDRINUSE로 멈춘다. 믿을 수 없으면 {ok: false}(IPC를 열지 않는다) */
async function preparePosixSocket(cleanPath) {
  const dir = path.posix.dirname(cleanPath);
  let first = null;
  try { first = ensurePosixDir(dir); } catch { first = null; }
  if (!first) return {ok: false};
  let old = null;
  try { old = fs.lstatSync(cleanPath); } catch (e) { if (e.code !== 'ENOENT') return {ok: false}; }
  if (old) {
    if (!old.isSocket() || old.uid !== myUid()) return {ok: false};
    const state = await probeSocket(cleanPath);
    // 기다리는 사이 부모 폴더 길이나 폴더 자체가 바뀌었으면 지우지도 바인딩하지도 않는다(WFCLI-R11 P0-4)
    if (!sameTrustedDir(first)) return {ok: false};
    if (state === 'alive') return {ok: false, code: 'EADDRINUSE'};
    if (state === 'dead') {
      // 기다리는 사이 바뀌었을 수 있어 다시 보고, 여전히 내 소켓일 때만 지운다
      let again = null;
      try { again = fs.lstatSync(cleanPath); } catch (e) { if (e.code !== 'ENOENT') return {ok: false}; }
      if (again) {
        if (!again.isSocket() || again.uid !== myUid() || again.ino !== old.ino || again.dev !== old.dev) return {ok: false};
        fs.unlinkSync(cleanPath);
      }
    }
  }
  // listen 바로 앞에서 한 번 더 본다
  if (!sameTrustedDir(first)) return {ok: false};
  return {ok: true};
}
/* 지금 상태를 CLI에 줄 값으로 다시 짓는다. 허용표의 자리 · 모델 번호만 담고, 고른 자리가 없으면 null */
function liveOf(config, sessionId) {
  const chosen = NODE_IDS.filter(id => Array.isArray(config?.chosen) && config.chosen.includes(id) && MODEL_BY_ID.has(config.assignments?.[id]));
  if (!chosen.length) return null;
  const assignments = Object.fromEntries(NODE_IDS.filter(id => MODEL_BY_ID.has(config.assignments?.[id])).map(id => [id, config.assignments[id]]));
  const updatedAt = Number.isSafeInteger(config.updatedAt) && config.updatedAt > 0 ? config.updatedAt : null;
  return {sessionId, assignments, chosen, updatedAt};
}

function createSolioWorkflowConfig({userData, getAuthState, getSubscriptions = null, allowed = () => true, fsImpl = fsp, now = Date.now, onChanged = () => {},
  ipcEndpoint = null, startIpc = true, useDefaultSocketName = false} = {}) {
  if (typeof userData !== 'string' || !userData) throw new TypeError('userData is required');
  const {login, same, matches} = createLogin(getAuthState);
  const base = memberBase(fsImpl, userData, 'SolioWorkflowConfig'), root = base.root;
  const line = createLine();
  let cache = null;
  let epoch = 0; // accountChanged() · dispose()마다 오른다. 그 전에 시작한 쓰기는 파일을 바꾸지 못한다
  let mirrorWriteSeq = 0; // 회원 설정 저장 성공 · accountChanged() · dispose()마다 오른다. 그 전에 시작한 다시 읽기는 liveState를 올리지 못한다
  let liveState = null; // {sessionId, assignments, chosen, updatedAt} 또는 null. CLI가 받는 유일한 값이다
  // 로그인 세션 하나에 세션 번호 하나(WFCLI-R9 P1-4). 다른 자리를 저장해도 그대로이고, 로그아웃 · 계정 전환 · 초기화 · 종료 · 권한 거둠에서만 비운다
  let liveSession = null, sessionOwner = null;
  // 마지막으로 확인한 로그인 소유자 {id, generation}(WFCLI-R11 P1-2). liveState와 따로 둔다.
  // accountChanged()가 같은 로그인의 재통지인지는 배정 유무가 아니라 이것으로 본다. 로그아웃 · 권한 거둠 · 종료에서 비운다
  let trackedOwner = null;
  // 권한 확인 차례(WFCLI-R11 P1-1 · P1-3). 나중에 시작한 확인이 이미 허용으로 끝났으면, 먼저 시작해 늦게 온 거절은 지난 답이라 상태를 비우지 않는다
  let permitTicket = 0, grantedTicket = 0;
  // accountChanged() 차례 · 저장 성공 · 권한 거둠 횟수(WFCLI-R13 P1-3). 지난 거절에 밀린 나중 accountChanged()가 최신 배정을 다시 게시할 때 본다
  let accountSeq = 0, saveSeq = 0, revokeSeq = 0, revokedTicket = 0;
  let disposed = false;
  const changed = () => { try { onChanged(); } catch {} };
  const mine = held => cache && cache.id === held.id && cache.generation === held.generation ? cache.config : null;
  const clearLive = () => { liveState = null; liveSession = null; sessionOwner = null; };
  const isTracked = held => !!held && !!trackedOwner && trackedOwner.id === held.id && trackedOwner.generation === held.generation;
  /* 지금 로그인이 확정된 자리에서 부른다. 올라 있는 상태가 다른 로그인 것이면 함께 비운다 */
  function track(held) {
    if (disposed || !held) return;
    if (liveState && !(sessionOwner && sessionOwner.id === held.id && sessionOwner.generation === held.generation)) clearLive();
    trackedOwner = {id: held.id, generation: held.generation};
  }
  /* 권한이 거두어졌다. 진행 중인 저장 · 다시 읽기가 상태를 올리지 못하게 막고, CLI 상태와 세션을 같은 틱에서 비운다 */
  function revoke() {
    epoch++; mirrorWriteSeq++; revokeSeq++; clearLive(); trackedOwner = null;
    changed();
  }
  /* 그 회원의 설정을 CLI 상태로 올린다. 같은 로그인 세션이면 세션 번호를 그대로 쓰고, 처음 활성이 될 때 한 번만 새로 만든다 */
  function publish(held, config) {
    if (disposed) { clearLive(); return; }
    const keep = liveSession && sessionOwner && sessionOwner.id === held.id && sessionOwner.generation === held.generation;
    const next = liveOf(config, keep ? liveSession : crypto.randomUUID());
    if (!next) { clearLive(); return; }
    liveState = next; liveSession = next.sessionId; sessionOwner = {id: held.id, generation: held.generation};
  }

  /* ── IPC 서버 ── */
  // 이 뒤의 mkdir · lstat · unlink · listen은 모두 검증을 지난 cleanPath(endpoint)만 쓴다
  // 직접 받은 값이든 userData에서 계산한 값이든 같은 플랫폼 검증을 지나고, 바인딩 방식(파이프 · 소켓)은 검증이 정한 kind를 그대로 따른다(WFCLI-R10 P0-4)
  let validated = null;
  try { validated = validateIpcEndpoint(ipcEndpoint != null ? ipcEndpoint : workflowIpcEndpoint(userData, {useDefaultSocketName})); } catch { validated = null; }
  const endpoint = validated ? validated.path : null;
  const posix = validated?.kind === 'sock';
  let server = null;
  let ready = null; // listen이 끝나면 true, 열지 못했으면 false
  const payload = () => JSON.stringify(!disposed && liveState ? {v: 1, active: true, ...liveState} : {v: 1, active: false}) + '\n';
  function ensureIpc() {
    if (disposed || startIpc === false || !endpoint) return Promise.resolve(false);
    if (ready) return ready;
    ready = new Promise(async resolve => {
      try {
        if (posix && !(await preparePosixSocket(endpoint)).ok) { resolve(false); return; }
        if (disposed) { resolve(false); return; }
        const s = net.createServer(socket => {
          // 손님 쪽 글은 읽지 않는다. 지금 상태 한 줄을 주고 닫는다
          socket.on('error', () => {});
          socket.setTimeout(IPC_SOCKET_TIMEOUT_MS, () => socket.destroy());
          try { socket.end(payload()); } catch { socket.destroy(); }
        });
        s.maxConnections = IPC_MAX_CONNECTIONS;
        s.once('error', () => { try { s.close(); } catch {} resolve(false); });
        s.listen({path: endpoint, exclusive: true, readableAll: false, writableAll: false}, () => {
          s.removeAllListeners('error');
          s.on('error', () => {});
          try { s.unref(); } catch {}
          if (disposed) { closeIpc(s); resolve(false); return; }
          if (posix) try { if (!fs.lstatSync(endpoint).isSocket()) throw new Error('no socket'); fs.chmodSync(endpoint, 0o600); } catch { closeIpc(s); resolve(false); return; }
          server = s;
          resolve(true);
        });
      } catch { resolve(false); }
    }).then(ok => { if (!ok && !disposed) ready = null; return ok; }); // 열지 못했으면 다음 호출에서 다시 해 본다
    return ready;
  }
  // 소켓 파일은 손으로 지우지 않는다. 서버가 닫힐 때까지 경로 소유권을 쥔 채 server.close()만 부르고, libuv가 자기가 만든 소켓을 정리한다(WFCLI-R10 P1-2).
  // 죽은 잔여 소켓 정리는 listen() 앞의 preparePosixSocket에서만 한다
  function closeIpc(s = server) {
    if (s === server) server = null;
    if (!s) return;
    try { s.close(); } catch { /* 이미 닫혔다 */ }
  }

  /* 구독 연결: 회사별 참 · 거짓만 꺼낸다. 읽지 못하면 null(경고를 내지 않는다) */
  async function connectedNow() {
    if (typeof getSubscriptions !== 'function') return null;
    let raw;
    try { raw = await getSubscriptions(); } catch { return null; }
    if (!raw || typeof raw !== 'object') return null;
    return Object.fromEntries(VENDORS.map(v => [v, raw[v] === true ? true : raw[v] === false ? false : null]));
  }
  /* 유료 기능을 쓸 수 있는 계정인지. 알 수 없으면 막는다 */
  /* 거절이면, 여전히 그 로그인이고 그 뒤에 시작한 확인이 허용으로 끝나지 않았을 때 IPC 상태 · 진행 중인 다시 읽기를 곧바로 무효로 한다(WFCLI-R11 P1-3).
     던지는 오류의 revokedCurrent: 이 거절이 지금 세션을 실제로 무효로 했으면 참, 더 나중에 시작한 확인이 이미 허용으로 끝나 지난 답이면 거짓이다.
     거짓이면 부른 쪽도 liveState를 건드리지 않는다(WFCLI-R12 P1-1) */
  async function permit(held) {
    const ticket = ++permitTicket;
    let ok = false;
    try { ok = await allowed({synk_user_id: held.id, sessionGeneration: held.generation}) === true; } catch { ok = false; }
    if (!same(held)) throw fail('AUTH_CHANGED');
    if (!ok) {
      const current = !disposed && ticket >= grantedTicket;
      if (current) { revokedTicket = ticket; revoke(); }
      const err = fail('NOT_ALLOWED');
      err.revokedCurrent = current;
      throw err;
    }
    if (ticket > grantedTicket) grantedTicket = ticket;
  }
  const codeOf = e => (['AUTH_CHANGED', 'NOT_ALLOWED'].includes(e.code) ? e.code : 'STORAGE');
  async function load(held) {
    const hit = mine(held);
    if (hit) return structuredClone(hit);
    if (!same(held)) throw fail('AUTH_CHANGED');
    let raw;
    try { raw = await readMemberJson(fsImpl, base, held.id); } catch (e) { if (e.code !== 'BROKEN') throw e; raw = null; }
    if (!same(held)) throw fail('AUTH_CHANGED');
    const config = normalise(raw);
    cache = {id: held.id, generation: held.generation, config};
    return structuredClone(config);
  }
  async function view(held, config) {
    const connected = await connectedNow();
    if (!same(held)) throw fail('AUTH_CHANGED');
    return {ok: true, models: WORKFLOW_MODELS.map(m => ({...m})),
      nodes: WORKFLOW_NODES.map(n => ({...n, model: config.assignments[n.id]})),
      presets: WORKFLOW_PRESETS.map(p => ({id: p.id, name: p.name, description: p.description, assignments: {...p.assignments}})),
      assignments: {...config.assignments}, preset: presetOf(config.assignments), connected, warnings: warningsFor(config.assignments, connected), updatedAt: config.updatedAt,
      overrideActive: Boolean(config.updatedAt)};
  }
  async function mutate(change) {
    ensureIpc();
    const held = login();
    if (!held) return {ok: false, code: 'SIGN_IN_REQUIRED'};
    const began = epoch, live = () => !disposed && epoch === began && same(held);
    try {
      await permit(held);
      if (epoch === began) track(held);
      const config = await line(held.id, async () => {
        const config = await load(held);
        config.updatedAt = now();
        change(config);
        await permit(held); // 차례를 기다리는 사이 권한이 거두어졌을 수 있다
        if (!live()) throw fail('AUTH_CHANGED');
        // 임시 파일을 쓰는 사이 권한이 거두어졌으면 바꿔 넣지 않는다
        await writeAtomic(fsImpl, base, held.id, JSON.stringify(config), live, () => permit(held));
        if (!same(held)) { if (mine(held)) cache = null; throw fail('AUTH_CHANGED'); }
        cache = {id: held.id, generation: held.generation, config: structuredClone(config)};
        // 초기화가 저장으로 확정됐으면 마지막 권한 확인을 기다리기 전에 같은 틱에서 CLI 상태를 비운다(WFCLI-R12 P1-3)
        if (config.chosen.length === 0) { mirrorWriteSeq++; clearLive(); }
        saveSeq++;
        // 회원 설정이 저장된 바로 그 자리에서만 CLI 상태를 바꾼다. 저장이 실패했으면 여기까지 오지 않아 앞 상태가 그대로다.
        // mirrorWriteSeq가 올라 이 저장 전에 시작한 다시 읽기(accountChanged)가 옛 배정을 되살리지 못한다
        mirrorWriteSeq++;
        // 저장한 뒤에도 권한을 한 번 더 보고, 그대로일 때만 CLI 상태를 올린다(WFCLI-R9 P1-3)
        // 이미 더 나중의 확인이 허용으로 끝난 지난 거절(revokedCurrent === false)이면 최신 상태를 지우지 않는다(WFCLI-R12 P1-1)
        try { await permit(held); } catch (e) { if (e.revokedCurrent !== false && !disposed && epoch === began) clearLive(); throw e; }
        if (!live()) { if (!disposed && epoch === began) clearLive(); throw fail('AUTH_CHANGED'); }
        publish(held, config);
        return config;
      });
      const out = await view(held, config);
      changed();
      return out;
    } catch (e) { return {ok: false, code: codeOf(e)}; }
  }

  async function snapshot() {
    ensureIpc();
    const held = login();
    if (!held) return {ok: false, code: 'SIGN_IN_REQUIRED'};
    const began = epoch;
    try {
      await permit(held);
      if (epoch === began) track(held);
      const writeSeqAtLoad = mirrorWriteSeq;
      const config = await line(held.id, () => load(held));
      const out = await view(held, config);
      await permit(held);
      // 마지막 권한 확인까지 지나고 읽은 뒤로 아무 저장 · 계정 바뀜이 없으면, 비어 있을 때만이 아니라 늘 지금 읽은 설정으로 맞춘다(WFCLI-R9 P1-3 · R13 P1-2).
      // 직전 저장의 늦은 권한 거절로 비었더라도 다음 화면 읽기가 최신 저장 배정을 곧바로 CLI에 올린다
      if (!disposed && epoch === began && mirrorWriteSeq === writeSeqAtLoad && same(held)) publish(held, config);
      return out;
    } catch (e) { return {ok: false, code: codeOf(e)}; }
  }
  function setAssignment(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 2 ||
        !NODE_IDS.includes(input.nodeId) || !MODEL_BY_ID.has(input.modelId)) return Promise.resolve({ok: false, code: 'VALUE'});
    return mutate(config => { config.assignments[input.nodeId] = input.modelId; config.chosen = NODE_IDS.filter(id => id === input.nodeId || config.chosen.includes(id)); });
  }
  function applyPreset(presetId) {
    const p = typeof presetId === 'string' ? PRESET_BY_ID.get(presetId) : null;
    if (!p) return Promise.resolve({ok: false, code: 'VALUE'});
    return mutate(config => { config.assignments = {...p.assignments}; config.chosen = [...NODE_IDS]; });
  }
  /* 초기화. 저장이 성공한 뒤에만 CLI 상태가 비활성이 된다(고른 자리가 없어 liveOf가 null) */
  function reset() { return mutate(config => { config.assignments = {...DEFAULT_ASSIGNMENTS}; config.chosen = []; config.updatedAt = null; }); }
  /* 다른 기능(공모전 수집 등)이 지금 회원의 한 자리 모델을 읽는다 */
  async function modelFor(nodeId) {
    const held = login();
    if (!held || !NODE_IDS.includes(nodeId)) return null;
    try { const config = await line(held.id, () => load(held)); return same(held) ? MODEL_BY_ID.get(config.assignments[nodeId]) || null : null; }
    catch { return null; }
  }
  /* 손님이 그 자리에 직접 고른 모델 번호. 고르지 않았거나 다른 로그인 · 허용되지 않은 계정이면 null */
  async function assignedModel(account, nodeId) {
    const held = login();
    if (!held || !matches(held, account) || !NODE_IDS.includes(nodeId)) return null;
    const began = epoch;
    const gone = () => disposed || epoch !== began || !same(held);
    try {
      await permit(held);
      const writeSeqBefore = mirrorWriteSeq;
      let config = await line(held.id, () => load(held));
      // 읽는 사이 권한 거둠 · 계정 바뀜 · 종료가 있었을 수 있어 다시 본다(WFCLI-R12 P1-2)
      if (gone()) return null;
      await permit(held);
      if (gone()) return null;
      // 그사이 저장 · 초기화가 끝났으면 최신 설정을 한 번 더 읽고, 그 사이 또 바뀌면 null(WFCLI-R13 P1-1)
      if (mirrorWriteSeq !== writeSeqBefore) {
        const again = mirrorWriteSeq;
        config = await line(held.id, () => load(held));
        if (gone() || mirrorWriteSeq !== again) return null;
      }
      return config.chosen.includes(nodeId) ? config.assignments[nodeId] : null;
    } catch { return null; }
  }
  /* 지금 CLI에 올라 있는 상태가 이 로그인(회원 · 세대) 것인지 */
  const liveOwnerMatches = held => !!held && !!liveState && !!sessionOwner && sessionOwner.id === held.id && sessionOwner.generation === held.generation;
  /* 로그아웃 · 계정 전환 · 같은 회원의 새 세션 · 콜드 스타트 · 같은 로그인의 재통지.
     로그아웃 · 다른 회원 · 다른 세대면 같은 동기 틱에서 CLI 상태를 비운다(기다림 없음).
     이미 올라 있는 상태와 같은 회원 · 같은 세대의 재통지면 다시 읽는 동안 상태를 비우지 않고 그대로 둔다(WFCLI-R10 P1-4).
     다시 읽기는 권한 → 설정 읽기 → 권한을 다시 보고, 그사이 다른 저장 · 계정 바뀜 · 종료가 없을 때만 올린다.
     마지막 권한 확인이 실패하면 같은 세대였더라도 곧바로 비운다(WFCLI-R10 P1-3). 돌려주는 약속은 시험이 기다린다 */
  function accountChanged() {
    const held = disposed ? null : login();
    // 같은 회원 · 같은 세대의 재통지인지는 배정 유무가 아니라 마지막으로 확인한 로그인으로 본다(WFCLI-R11 P1-2).
    // 배정이 비어 있던 회원의 첫 저장 도중 같은 로그인이 다시 알려 와도 그 저장을 AUTH_CHANGED로 깨지 않는다
    const sameLogin = isTracked(held);
    cache = null;
    if (!sameLogin) { epoch++; mirrorWriteSeq++; clearLive(); } else if (liveState && !liveOwnerMatches(held)) clearLive();
    trackedOwner = held ? {id: held.id, generation: held.generation} : null;
    changed();
    if (disposed) return Promise.resolve();
    ensureIpc();
    if (!held) return Promise.resolve();
    const began = epoch, writeSeqAtStart = mirrorWriteSeq;
    const myCall = ++accountSeq, savesAtStart = saveSeq;
    const current = () => !disposed && epoch === began;
    // 더 나중의 accountChanged() · 저장 · 종료 · 로그인 바뀜에 밀리지 않았는지. 권한 거둠의 epoch는 보지 않는다(WFCLI-R13 P1-3)
    const newest = () => !disposed && accountSeq === myCall && saveSeq === savesAtStart && same(held);
    return (async () => {
      try {
        await permit(held);
        const config = await line(held.id, () => load(held));
        const finalTicket = permitTicket + 1; // permit()은 부르는 즉시 차례를 하나 올린다
        await permit(held); // 읽는 사이 권한이 거두어졌을 수 있다
        if (current() && mirrorWriteSeq === writeSeqAtStart && same(held)) publish(held, config);
        else if (newest() && revokedTicket < finalTicket) {
          // 이 호출보다 먼저 시작한 확인의 늦은 거절이 상태를 비웠지만 이 호출의 최신 확인은 허용으로 끝났다.
          // 최신 설정을 다시 읽어, 그사이 새 거절 · 저장 · 계정 바뀜이 없을 때만 게시한다
          const revokesAt = revokeSeq;
          const latest = await line(held.id, () => load(held));
          if (newest() && revokeSeq === revokesAt) { trackedOwner = {id: held.id, generation: held.generation}; publish(held, latest); changed(); }
        }
      } catch (e) {
        // 쓸 수 없는 계정이거나 그사이 바뀌었다. 같은 세대로 남겨 두었던 상태도 비운다.
        // 성공 분기와 같은 순번 가드: 늦게 실패한 옛 다시 읽기가 그사이 새로 저장된 배정을 지우지 못한다(WFCLI-R11 P1-1).
        // 더 나중의 확인이 이미 허용으로 끝난 지난 거절(revokedCurrent === false)이면 비우지 않는다(WFCLI-R12 P1-1)
        if (e?.revokedCurrent !== false && current() && mirrorWriteSeq === writeSeqAtStart && same(held)) { clearLive(); changed(); }
      }
    })();
  }
  /* 앱 종료 · 시험 정리. 진행 중인 저장 · 다시 읽기가 상태를 올리지 못하게 먼저 막고 IPC를 닫는다. 손님의 선택은 회원 설정 파일에 남는다 */
  function dispose() {
    disposed = true; epoch++; mirrorWriteSeq++; accountSeq++; clearLive(); trackedOwner = null; cache = null; ready = null;
    closeIpc();
  }
  /* 시험 확인용: CLI가 지금 받을 값 */
  const liveSnapshot = () => JSON.parse(payload());
  const ipcReady = () => ensureIpc();

  return {snapshot, setAssignment, applyPreset, reset, modelFor, assignedModel, accountChanged, dispose, liveSnapshot, ipcReady, root,
    get ipcEndpoint() { return endpoint; }};
}

module.exports = {createSolioWorkflowConfig, workflowIpcEndpoint, isDefaultAppUserData, defaultAppUserDataPaths, validateIpcEndpoint, cleanIpcEndpoint, resolveWorkflowTurnOptions, warningsFor, presetOf, normalise, WORKFLOW_MODELS, WORKFLOW_NODES, WORKFLOW_PRESETS,
  DEFAULT_ASSIGNMENTS, NODE_IDS, VENDORS, WORKFLOW_CLI, IPC_PIPE_PREFIX};
