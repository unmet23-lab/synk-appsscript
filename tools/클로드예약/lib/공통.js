'use strict';
/**
 * Claude 로컬 예약 자동 계정 순환(tools/클로드예약) 공용 도우미.
 *
 * - 목록(목록.json) 읽기와 스키마 검사, 상태 폴더 · 앱 예약 폴더 기본값, 원자적 쓰기, 상태 잠금(OS 커널 잠금),
 *   어댑터 지시문 · 정지 스텁 만들기, 오래된 로그 정리를 맡는다.
 * - 공개 저장소다. 계정 · 이메일 · 개인 경로는 여기 적지 않는다. 경로는 모두 환경변수나 홈 폴더에서 런타임에 정한다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { OS잠금 } = require('../../lib/OS잠금.js');

const SCHEMA = 'synk-claude-sched/v1';
const STATE_SCHEMA = 'synk-claude-sched-state/v1';
const STOP_MARKER = '<!-- SYNK_CLAUDE_SCHED_STOPPED -->';
const CATALOG_PATH = path.join(__dirname, '..', '목록.json');
const ID_RE = /^[a-z0-9-]+$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MODES = new Set(['local-rotate', 'server-stopped', 'app-keep']);
const WORKTREES = new Set(['light', 'full']);
const PRECHECKS = new Set(['origin-board-next']);
// origin-build 2트랙(Wave 2C) — 줄기(tools/오리진판.js 다음 --줄기)와 원격 슬롯 범위(tools/원격오푸스워커.js --슬롯범위).
const TRACKS = new Set(['shift', 'enter']);
const SLOT_RANGE_RE = /^([1-8])-([1-8])$/;
const DAYS = new Set(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
const NEON_MODEL = 'gemini-4-neon-high';
const MODEL_RE = /^claude-[a-z0-9-]+$/;

// 12-05 synk-daily-mail-sweep처럼 사람이 쓴 레거시 정지 글 — 이관 정지 전용 문구와 즉시 종료 문구가 함께 있어야 한다.
const LEGACY_STOP_RE = /(?:완전\s*이관되어\s*정지된\s*예약|이관\s*완료\s*\(\s*정지\s*\)|24시간\s*서버\s*이관\s*완료\s*\(\s*정지\s*\))/;
const LEGACY_EXIT_RE = /(?:즉시\s*종료|아무\s*작업도\s*하지\s*않고)/;

/**
 * 정지 스텁인지 — 1순위 우리 마커, 2순위(레거시 1건 호환) 4000바이트 이하이면서 이관 정지 전용 문구와 즉시 종료 문구가 함께 있을 때만.
 * 「비상 정지 상태면 즉시 종료한다. 그 외에는 오늘 게시분을 올린다」 같은 정상 지시문은 스텁이 아니다.
 */
function isStoppedStub(text) {
  const s = String(text ?? '');
  if (s.includes(STOP_MARKER)) return true;
  if (Buffer.byteLength(s, 'utf8') > 4000) return false;
  return LEGACY_STOP_RE.test(s) && LEGACY_EXIT_RE.test(s);
}

function catalogError(msg) {
  const e = new Error(`목록.json 검사 실패: ${msg}`);
  e.code = 'CATALOG_INVALID';
  return e;
}

/** 목록을 읽고 검사한다. 어긋나면 CATALOG_INVALID를 던진다. */
function loadCatalog(customPath) {
  const p = customPath || CATALOG_PATH;
  let data;
  try {
    data = JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
  } catch (e) {
    throw catalogError(`읽기 실패(${e.message})`);
  }
  validateCatalog(data);
  return data;
}

function validateCatalog(data) {
  if (!data || typeof data !== 'object') throw catalogError('객체가 아님');
  if (data.schema !== SCHEMA) throw catalogError(`schema가 ${SCHEMA}가 아님`);
  const groups = data.concurrencyGroups;
  if (!groups || typeof groups !== 'object') throw catalogError('concurrencyGroups 없음');
  for (const [g, n] of Object.entries(groups)) {
    if (!ID_RE.test(g)) throw catalogError(`그룹 이름 형식: ${g}`);
    if (!Number.isInteger(n) || n < 1 || n > 8) throw catalogError(`그룹 ${g} 슬롯 수는 1~8`);
  }
  if (!Array.isArray(data.tasks)) throw catalogError('tasks 배열 없음');
  // 폐지된 예전 id(예: 2트랙으로 나뉜 origin-build) — 이관 · 되돌리기 · 예약 정리가 알아보게 남긴다. 지금 작업 id와 겹치면 안 된다.
  if (data.deprecatedIds !== undefined) {
    if (!Array.isArray(data.deprecatedIds)) throw catalogError('deprecatedIds는 배열');
    const seen = new Set();
    for (const d of data.deprecatedIds) {
      if (typeof d !== 'string' || !ID_RE.test(d)) throw catalogError(`deprecatedIds 형식: ${d}`);
      if (seen.has(d)) throw catalogError(`deprecatedIds 중복: ${d}`);
      seen.add(d);
      if (data.tasks.some((t) => t && t.id === d)) throw catalogError(`deprecatedIds의 ${d}가 아직 tasks에 있다`);
    }
  }
  const ids = new Set();
  const names = new Set();
  for (const t of data.tasks) {
    if (!t || typeof t.id !== 'string' || !ID_RE.test(t.id)) throw catalogError(`id 형식: ${t && t.id}`);
    if (ids.has(t.id)) throw catalogError(`중복 id: ${t.id}`);
    ids.add(t.id);
    if (!MODES.has(t.mode)) throw catalogError(`${t.id}: 허용되지 않은 mode ${t.mode}`);
    if (t.mode !== 'local-rotate') continue;
    if (typeof t.taskName !== 'string' || !/^SYNK 클로드예약 [a-z0-9-]+$/.test(t.taskName)) throw catalogError(`${t.id}: taskName 형식`);
    if (names.has(t.taskName)) throw catalogError(`중복 taskName: ${t.taskName}`);
    names.add(t.taskName);
    if (!WORKTREES.has(t.worktree)) throw catalogError(`${t.id}: worktree는 light · full`);
    if (t.reuseWorktree !== undefined && (typeof t.reuseWorktree !== 'boolean' || (t.reuseWorktree && t.worktree !== 'full'))) throw catalogError(`${t.id}: reuseWorktree는 full에서만 true · false`);
    if (!Object.prototype.hasOwnProperty.call(groups, t.concurrencyGroup)) throw catalogError(`${t.id}: 없는 concurrencyGroup ${t.concurrencyGroup}`);
    if (!Number.isInteger(t.timeoutMin) || t.timeoutMin < 5 || t.timeoutMin > 600) throw catalogError(`${t.id}: timeoutMin은 5~600`);
    if (typeof t.model !== 'string' || (!MODEL_RE.test(t.model) && t.model !== NEON_MODEL)) throw catalogError(`${t.id}: model 형식`);
    if (t.precheck !== undefined && !PRECHECKS.has(t.precheck)) throw catalogError(`${t.id}: 모르는 precheck ${t.precheck}`);
    if (t.track !== undefined && !TRACKS.has(t.track)) throw catalogError(`${t.id}: track은 shift · enter`);
    if (t.remoteSlotRange !== undefined) {
      const m = SLOT_RANGE_RE.exec(String(t.remoteSlotRange));
      if (!m || Number(m[1]) > Number(m[2])) throw catalogError(`${t.id}: remoteSlotRange는 「시작-끝」(1 <= 시작 <= 끝 <= 8)`);
    }
    if (t.remoteTimeoutSec !== undefined && (!Number.isInteger(t.remoteTimeoutSec) || t.remoteTimeoutSec < 60 || t.remoteTimeoutSec > 21600)) throw catalogError(`${t.id}: remoteTimeoutSec는 60~21600`);
    if (t.skillFrom !== undefined && (typeof t.skillFrom !== 'string' || !ID_RE.test(t.skillFrom) || t.skillFrom === t.id)) throw catalogError(`${t.id}: skillFrom 형식`);
    const s = t.schedule;
    if (!s || (s.type !== 'daily' && s.type !== 'weekly')) throw catalogError(`${t.id}: schedule.type은 daily · weekly`);
    if (!Array.isArray(s.times) || !s.times.length) throw catalogError(`${t.id}: schedule.times 없음`);
    for (const tm of s.times) if (typeof tm !== 'string' || !TIME_RE.test(tm)) throw catalogError(`${t.id}: 시각 형식 ${tm}`);
    if (new Set(s.times).size !== s.times.length) throw catalogError(`${t.id}: 같은 시각 중복`);
    if (s.type === 'weekly') {
      if (!Array.isArray(s.days) || !s.days.length) throw catalogError(`${t.id}: weekly는 days 필요`);
      for (const d of s.days) if (!DAYS.has(d)) throw catalogError(`${t.id}: 요일 형식 ${d}`);
    }
  }
  // 원격 슬롯 범위는 작업끼리 겹치지 않는다 — 두 줄기가 서로의 서버 슬롯을 침범하지 않게.
  const ranges = data.tasks.filter((t) => t && t.mode === 'local-rotate' && t.remoteSlotRange).map((t) => {
    const m = SLOT_RANGE_RE.exec(String(t.remoteSlotRange));
    return { id: t.id, a: Number(m[1]), b: Number(m[2]) };
  });
  for (let i = 0; i < ranges.length; i += 1) {
    for (let j = i + 1; j < ranges.length; j += 1) {
      if (ranges[i].a <= ranges[j].b && ranges[j].a <= ranges[i].b) throw catalogError(`${ranges[i].id} · ${ranges[j].id}: remoteSlotRange가 겹친다`);
    }
  }
  return true;
}

/** 폐지된 예전 id 목록(목록.json deprecatedIds) — 없으면 빈 배열. */
function deprecatedIdsOf(catalog) {
  return Array.isArray(catalog && catalog.deprecatedIds) ? catalog.deprecatedIds.filter((d) => typeof d === 'string' && ID_RE.test(d)) : [];
}

/** 작업의 정본 지시문 id — skillFrom이 있으면 그 id의 정본(<상태>/skills/<skillFrom>/SKILL.md)을 함께 쓴다(origin-build 2트랙). */
function skillIdOf(task) {
  return (task && task.skillFrom) || (task && task.id);
}

const { 줄기목록 } = require('../../lib/부서정의.cjs');
const TRACK_LABEL = { shift: 'SYNK SHIFT 줄기(' + 줄기목록.shift.join(' · ') + ' 장)', enter: 'SYNK 엔터 줄기(' + 줄기목록.enter.join(' · ') + ' 장)' };

/**
 * origin-build 2트랙 회차에 붙이는 줄기 · 원격 안내 줄들 — track이 없는 작업은 빈 배열.
 * remoteEnabled: false(실행기가 계정 여유가 1개뿐이라 SYNK_ORIGIN_REMOTE_ENABLED=0으로 띄운 회차)면 원격 워커를 중첩 호출하지 않고
 * 이 세션 안에서 직접 구현 · 마감하라고 안내한다 — 지휘관과 원격 워커가 같은 계정을 서로 기다리는 교착을 막는다(P1-18).
 */
function trackGuideLines(task, { remoteEnabled = true } = {}) {
  if (!task || !task.track) return [];
  const lines = [
    `- 이 회차의 오리진 줄기: ${task.track} — ${TRACK_LABEL[task.track] || task.track}. 공용 [구현](docs/오리진/역할/구현.md) 절차를 그대로 따르되, 0단계와 다시 집을 때는 \`node tools/오리진판.js 다음 --수 1 --줄기 ${task.track} --강제상한 --원격\`으로 이 줄기 장만 집는다(다른 줄기 장은 같은 시각의 짝 회차가 맡고, --강제상한은 ALL 25% 상한을 넘는 ALL 장을 뺀다). 환경변수 SYNK_ORIGIN_TRACK=${task.track}가 걸려 있다.`,
  ];
  if (task.remoteSlotRange) {
    const sec = task.remoteTimeoutSec || 3600;
    if (remoteEnabled === false) {
      if (task.model === NEON_MODEL) lines.push('- GPT와 카본에 구현을 맡기고 검증, 검수 의뢰와 마감은 이 회차가 책임진다. SYNK_ORIGIN_REMOTE_ENABLED=0이다.');
      else lines.push(`- 이번 회차는 지금 빌릴 수 있는 구독 계정이 1개뿐이라 원격 워커를 쓰지 않는다(SYNK_ORIGIN_REMOTE_ENABLED=0). \`node tools/원격오푸스워커.js\`나 \`node tools/오푸스워커.js\`를 중첩해 부르지 말고, 이 세션 안에서 장의 구현 · 검증 · 마감을 직접 한다(이 회차가 쥔 계정을 원격 워커가 기다리는 교착 방지).`);
      lines.push(`- 시간 안에 끝내지 못하면 이어서 할 수 있게 체크포인트를 남긴다: \`node tools/오리진판.js 적기 <id> --놓음 --글 "<어디까지 했는지, 다음에 할 첫 일, 이어받을 자리>" --누가 "구현 · <회차 이름>"\`로 장을 놓고 올린다. 다음 회차가 바로 이어받는다.`);
      return lines;
    }
    lines.push(`- 이 회차는 얇은 지휘관이다. 장의 구현 몫은 \`node tools/원격오푸스워커.js --슬롯범위 ${task.remoteSlotRange} --시간한도 ${sec} --지시문 <파일>\`로 synk-worker-1의 이 줄기 슬롯(${task.remoteSlotRange})에만 맡긴다(SYNK_REMOTE_SLOT_RANGE=${task.remoteSlotRange} · SYNK_REMOTE_TIMEOUT_SEC=${sec}가 걸려 있어 인자를 빼도 같은 범위이고, SYNK_REMOTE_ALLOWED_SLOT_RANGE=${task.remoteSlotRange}가 강제 상한이라 범위 밖 슬롯은 종료 2로 거절된다). 다른 범위의 슬롯은 실시간 대화(5-8)와 짝 줄기 몫이라 쓰지 않는다.`);
    lines.push(`- 원격 회차가 스팟 중단 · 회수 · 시간 초과로 끝나거나 범위 안 슬롯이 모두 바빠 맡기지 못하면, 이어서 할 수 있게 체크포인트를 남긴다: \`node tools/오리진판.js 적기 <id> --놓음 --글 "<어디까지 했는지, 다음에 할 첫 일, 이어받을 자리>" --누가 "구현 · <회차 이름>"\`로 장을 놓고 올린다. 다음 회차가 바로 이어받는다.`);
    lines.push('- 원격 워커는 5분마다 서버의 중간 결과를 받아 둔다. 서버가 끊겨 「🟡 서버에서 결과를 되받지 못했지만, <자리>에 받아 둔 중간 결과가 있다」가 나오면 그 자리(공용 작업본의 `.tmp/원격오푸스워커_중간/…`, manifest.json과 files/)를 놓음 글의 「이어받을 자리」에 그대로 적는다. 이 PC에 자동으로 반영되지 않으니, 같은 회차에서 다시 맡길 때는 지시문에 그 자리를 주고 거기서부터 잇게 한다.');
    lines.push('- 원격 워커가 SELF_PARENT_LEASE_DEADLOCK으로 곧바로 끝나면(남은 계정이 이 회차의 것뿐이다) 다시 부르지 말고 이 세션 안에서 직접 진행한다.');
  }
  return lines;
}

/** id로 local-rotate 작업을 찾는다. 형식이 틀리면 INVALID_ID, 없거나 local-rotate가 아니면 UNKNOWN_ID. */
function findRotateTask(catalog, id) {
  if (typeof id !== 'string' || !ID_RE.test(id)) return { error: 'INVALID_ID' };
  const t = catalog.tasks.find((x) => x.id === id);
  if (!t || t.mode !== 'local-rotate') return { error: 'UNKNOWN_ID' };
  return { task: t };
}

function localAppData(env) {
  return env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
}

/** 상태 폴더 — SYNK_CLAUDE_SCHED_DIR > Windows %LOCALAPPDATA%\synk\claude-sched > ~/.local/share/synk/claude-sched > tmp */
function defaultStateDir(env = process.env, platform = process.platform) {
  if (env.SYNK_CLAUDE_SCHED_DIR) return path.resolve(env.SYNK_CLAUDE_SCHED_DIR);
  if (platform === 'win32') return path.join(localAppData(env), 'synk', 'claude-sched');
  let home = '';
  try { home = os.homedir(); } catch { /* 없음 */ }
  return home ? path.join(home, '.local', 'share', 'synk', 'claude-sched') : path.join(os.tmpdir(), 'synk-claude-sched');
}

/** Claude 데스크톱 앱 예약 폴더 — SYNK_CLAUDE_APP_TASKS_DIR > ~/.claude/scheduled-tasks */
function defaultAppTasksDir(env = process.env) {
  if (env.SYNK_CLAUDE_APP_TASKS_DIR) return path.resolve(env.SYNK_CLAUDE_APP_TASKS_DIR);
  return path.join(os.homedir(), '.claude', 'scheduled-tasks');
}

/**
 * .tmp에 다 쓴 뒤 rename으로 바꿔 끼운다. 지시문 · 백업 · 정본 · 상태에 개인 운영 내용이 들어 있어 기본 권한은 파일 0o600 · 새 폴더 0o700이다.
 * Windows에서는 chmod가 읽기 전용 표시만 다루므로 권한 설정 실패를 무해하게 넘긴다.
 */
function writeFileAtomic(p, text, { mode = 0o600, dirMode = 0o700, acl, ensurePrivate = true } = {}) {
  const parent = path.dirname(p);
  // 부모 폴더는 이미 있어도 본인만 쓰는 폴더로 잠근다(POSIX 0o700, Windows DACL — 실패하면 쓰지 않는다, GB3).
  // 같은 프로세스 재호출은 캐시로 비용이 없다. 앱 예약 폴더처럼 남의 폴더는 ensurePrivate: false로 권한을 건드리지 않는다.
  if (ensurePrivate !== false && dirMode === 0o700) ensurePrivateDir(parent, acl || {});
  else if (!fs.existsSync(parent)) fs.mkdirSync(parent, { recursive: true, ...(ensurePrivate !== false ? { mode: dirMode } : {}) });
  const tmp = `${p}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmp, text, { mode });
    try { fs.chmodSync(tmp, mode); } catch { /* Windows 등 — 무해 */ }
    fs.renameSync(tmp, p);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* 없음 */ }
    throw e;
  }
}

// ───────── 본인 전용 폴더(GA2) — POSIX 0o700, Windows는 .NET DirectorySecurity로 DACL 전체를 한 번에 바꾼다(fail-closed) ─────────

const protectedDirCache = new Map();

/**
 * 폴더 보호 PowerShell을 끊는 한도 — 영영 끝나지 않는 것만 끊는 안전선이다. 느린 것은 실패가 아니라서 넉넉히 둔다.
 * 보통 1~6초지만 CPU와 디스크가 꽉 찬 PC에서 33.7초(12-17), 멈칫한 GitHub 러너에서 30초 넘게(12-24) 걸렸고, 예전 30초 한도는 그때마다 멀쩡한 회차를 멈췄다.
 */
const ACL_TIMEOUT_MS = 180_000;

function aclFail(msg, cause) {
  const e = new Error(`본인 전용 폴더 보호 실패: ${msg}`);
  e.code = 'ACL_PROTECT_FAILED';
  if (cause) e.cause = cause;
  return e;
}

/** 시험용 — 보호를 마친 경로 캐시를 비운다. */
function clearProtectedDirCache() {
  protectedDirCache.clear();
}

/** Windows 내장 PowerShell 5.1 절대 경로 — PATH 탐색을 쓰지 않는다. */
function windowsPowerShell(env = process.env) {
  const root = env.SystemRoot || env.SYSTEMROOT || env.windir || env.WINDIR || 'C:\\Windows';
  return path.win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

const SID_RE = /^S-1-\d+(?:-\d+)+$/i;
const BUILTIN_ADMINISTRATORS_SID = 'S-1-5-32-544';

/**
 * 경로는 환경변수 SYNK_ACL_PATH로만 받는다(인자 · 문자열 삽입 없음 — 한글 · 공백 · $ · [ ] · 따옴표도 리터럴 Win32 경로).
 * 명령줄 따옴표 해석에 흔들리지 않게 스크립트 안에는 큰따옴표를 쓰지 않는다. 임시 파일을 쓰지 않고, 표시 이름 · SDDL 별칭 없이 숫자 SID만 다룬다.
 * - 끝이 마침표나 공백인 경로 칸이 있으면 멈춘다(Win32가 조용히 잘라 내는 `state.` · `state ` 차단).
 *   8.3 단축 이름(`RUNNER~1` · `PROGRA~1`)은 같은 폴더를 가리키므로 긴 이름으로 펼쳐 비교하지 않고 통과시킨다.
 * - SetAccessControl 전에 소유자를 먼저 읽어 본인이나 Administrators(S-1-5-32-544)가 아니면 DACL을 건드리지 않고 멈춘다.
 * - 대상부터 드라이브 루트까지 있는 조상 중 심볼릭 링크 · 정션 · 마운트 포인트가 하나라도 있으면 거절한다
 *   (LinkType · Target이 빈 OneDrive 파일 온디맨드 폴더는 통과).
 * - 없던 중간 부모는 보안 인자 없이(정상 상속) 만들고, 마지막 대상 폴더만 CreateDirectory(p, sec)로 처음부터 본인 전용으로 만든다.
 * - 기존 폴더는 SetAccessControl로 DACL 전체를 한 번의 커널 호출(SetNamedSecurityInfoW)로 바꾼다.
 * 결과(DACL · 원시 ACE 종류와 조건부 데이터 길이 · 소유자 · 관리자 승격 여부)는 커널에서 다시 읽어 ASCII JSON으로 낸다.
 */
const WIN_ACL_LOCK_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "$p = $env:SYNK_ACL_PATH",
  "if ([string]::IsNullOrEmpty($p)) { throw 'SYNK_ACL_PATH is empty' }",
  "$rootLen = [System.IO.Path]::GetPathRoot($p).Length",
  "foreach ($seg in $p.Substring($rootLen).Split([char[]]@('\\','/'))) { if ($seg -match '[. ]$') { throw 'path normalization mismatch' } }",
  "function Assert-NoLink([string]$check) {",
  "  try { $a = [System.IO.File]::GetAttributes($check) } catch [System.IO.FileNotFoundException],[System.IO.DirectoryNotFoundException] { $a = $null }",
  "  if ($null -ne $a -and ($a -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {",
  "    $it = Get-Item -LiteralPath $check -Force",
  "    if ($it.LinkType -in @('SymbolicLink','Junction') -or -not [string]::IsNullOrEmpty([string]$it.Target)) { throw 'path or ancestor is a link' }",
  "  }",
  "  return $a",
  "}",
  "function Assert-NoLinkChain([string]$start) {",
  "  $check = $start",
  "  while (-not [string]::IsNullOrEmpty($check)) { [void](Assert-NoLink $check); $check = [System.IO.Path]::GetDirectoryName($check) }",
  "}",
  "$id = [System.Security.Principal.WindowsIdentity]::GetCurrent()",
  "$me = $id.User",
  "$elev = (New-Object System.Security.Principal.WindowsPrincipal($id)).IsInRole([System.Security.Principal.WindowsBuiltInRole]::Administrator)",
  "$sec = New-Object System.Security.AccessControl.DirectorySecurity",
  "$sec.SetAccessRuleProtection($true, $false)",
  "$inh = [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit",
  "$rule = New-Object System.Security.AccessControl.FileSystemAccessRule($me, [System.Security.AccessControl.FileSystemRights]::FullControl, $inh, [System.Security.AccessControl.PropagationFlags]::None, [System.Security.AccessControl.AccessControlType]::Allow)",
  "$sec.AddAccessRule($rule)",
  "Assert-NoLinkChain $p",
  "if ([System.IO.File]::Exists($p)) { throw 'path is a file' }",
  "if (-not [System.IO.Directory]::Exists($p)) {",
  "  $par = [System.IO.Path]::GetDirectoryName($p)",
  "  if (-not [string]::IsNullOrEmpty($par) -and -not [System.IO.Directory]::Exists($par)) { [void][System.IO.Directory]::CreateDirectory($par) }",
  "  [void][System.IO.Directory]::CreateDirectory($p, $sec)",
  "}",
  "Assert-NoLinkChain $p",
  "$attr = [System.IO.File]::GetAttributes($p)",
  "if (($attr -band [System.IO.FileAttributes]::Directory) -eq 0) { throw 'path is not a directory' }",
  "$preOwner = [System.IO.Directory]::GetAccessControl($p, [System.Security.AccessControl.AccessControlSections]::Owner).GetOwner([System.Security.Principal.SecurityIdentifier]).Value",
  "if ($preOwner -ne $me.Value -and $preOwner -ne 'S-1-5-32-544') { throw ('foreign owner: ' + $preOwner) }",
  "[System.IO.Directory]::SetAccessControl($p, $sec)",
  "$secs = [System.Security.AccessControl.AccessControlSections]::Access -bor [System.Security.AccessControl.AccessControlSections]::Owner",
  "$cur = [System.IO.Directory]::GetAccessControl($p, $secs)",
  "$ownerSid = $cur.GetOwner([System.Security.Principal.SecurityIdentifier]).Value",
  "$raw = New-Object System.Security.AccessControl.RawSecurityDescriptor($cur.GetSecurityDescriptorBinaryForm(), 0)",
  "$rawCount = if ($null -eq $raw.DiscretionaryAcl) { -1 } else { [int]$raw.DiscretionaryAcl.Count }",
  "$rawAceType = if ($rawCount -eq 1) { $raw.DiscretionaryAcl[0].AceType.ToString() } else { '' }",
  "$rawOpaqueLen = if ($rawCount -eq 1 -and $null -ne $raw.DiscretionaryAcl[0].OpaqueLength) { [int]$raw.DiscretionaryAcl[0].OpaqueLength } else { -1 }",
  "$rules = [object[]]@($cur.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]) | ForEach-Object { @{ sid = $_.IdentityReference.Value; type = $_.AccessControlType.ToString(); inherited = [bool]$_.IsInherited; inh = $_.InheritanceFlags.ToString(); prop = $_.PropagationFlags.ToString(); rights = [int]$_.FileSystemRights } })",
  "@{ me = $me.Value; owner = $ownerSid; elevated = [bool]$elev; protected = [bool]$cur.AreAccessRulesProtected; rawCount = $rawCount; rawAceType = $rawAceType; rawOpaqueLen = $rawOpaqueLen; rules = $rules } | ConvertTo-Json -Depth 4 -Compress",
].join('\n');

/**
 * WIN_ACL_LOCK_SCRIPT 출력(JSON)을 fail-closed로 검증한다.
 * 상속 차단 · 원시 ACE 정확히 1개(조건부 · 콜백이 아닌 일반 AccessAllowed, 덧붙은 데이터 없음) ·
 * 그 ACE가 본인 SID의 비상속 Allow FullControl(OI)(CI) · 소유자가 본인이나 Administrators(S-1-5-32-544)일 때만 ok.
 * Administrators 소유는 승격 여부와 무관하게 허용한다(승격 상태로 이관한 폴더를 비승격 예약 실행이 다시 확인하는 경우).
 */
function validateWinAclResult(stdout) {
  let data;
  try { data = JSON.parse(String(stdout || '').replace(/^\uFEFF/, '').trim()); } catch { return { ok: false, reason: 'invalid_json' }; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, reason: 'not_object' };
  if (typeof data.me !== 'string' || !SID_RE.test(data.me)) return { ok: false, reason: 'bad_me_sid' };
  if (typeof data.owner !== 'string' || !SID_RE.test(data.owner)) return { ok: false, reason: 'bad_owner_sid' };
  if (typeof data.elevated !== 'boolean') return { ok: false, reason: 'bad_elevated' };
  const owner = data.owner.toUpperCase();
  if (owner !== data.me.toUpperCase() && owner !== BUILTIN_ADMINISTRATORS_SID) return { ok: false, reason: 'foreign_owner' };
  if (data.protected !== true) return { ok: false, reason: 'not_protected' };
  if (!Number.isInteger(data.rawCount) || data.rawCount !== 1) return { ok: false, reason: 'raw_ace_count' };
  if (data.rawAceType !== 'AccessAllowed') return { ok: false, reason: 'raw_ace_type' };
  if (!Number.isInteger(data.rawOpaqueLen) || data.rawOpaqueLen !== 0) return { ok: false, reason: 'raw_ace_opaque' };
  if (!Array.isArray(data.rules) || data.rules.length !== 1) return { ok: false, reason: 'rule_count' };
  const rule = data.rules[0];
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return { ok: false, reason: 'bad_rule' };
  if (typeof rule.sid !== 'string' || rule.sid.toUpperCase() !== data.me.toUpperCase()) return { ok: false, reason: 'foreign_sid' };
  if (rule.type !== 'Allow') return { ok: false, reason: 'not_allow' };
  if (rule.inherited !== false) return { ok: false, reason: 'inherited' };
  if (rule.prop !== 'None') return { ok: false, reason: 'propagation' };
  if (typeof rule.inh !== 'string') return { ok: false, reason: 'inheritance_flags' };
  const inh = new Set(rule.inh.split(',').map((t) => t.trim()).filter(Boolean));
  if (!inh.has('ContainerInherit') || !inh.has('ObjectInherit')) return { ok: false, reason: 'inheritance_flags' };
  if (typeof rule.rights !== 'number' || !Number.isInteger(rule.rights) || ((rule.rights >>> 0) & 0x1f01ff) !== 0x1f01ff) return { ok: false, reason: 'rights' };
  return { ok: true, me: data.me.toUpperCase() };
}

/** Win32가 조용히 잘라 내는 끝 마침표 · 끝 공백 칸(예: `state.` · `state `)이 있으면 그 칸을 준다. 앞 마침표(`.hidden`)는 괜찮다. */
function winTrailingDotOrSpaceSegment(abs) {
  const root = path.win32.parse(abs).root;
  return abs.slice(root.length).split(/[\\/]+/).find((seg) => seg && /[. ]$/.test(seg)) || null;
}

/** 보호를 마친 폴더의 정체(실제 경로 · 장치 · inode). 링크이거나 폴더가 아니면 null. */
function dirIdentity(abs) {
  const st = fs.lstatSync(abs, { bigint: true });
  if (st.isSymbolicLink() || !st.isDirectory()) return null;
  return { real: fs.realpathSync.native(abs), dev: st.dev, ino: st.ino };
}

/** 캐시에 적힌 폴더가 그 자리에 그대로 있는지 — 지우고 링크 · 정션이나 새 폴더로 바꿨으면 false. */
function cachedDirStillSame(abs, cached) {
  try {
    const now = dirIdentity(abs);
    return !!(now && cached && now.dev === cached.dev && now.ino === cached.ino && now.real === cached.real);
  } catch {
    return false;
  }
}

/**
 * dir을 본인만 쓰는 폴더로 만든다(없으면 만든다). 실패하면 ACL_PROTECT_FAILED를 던진다(fail-closed).
 * - POSIX: mkdir 0o700 + chmod 0o700.
 * - Windows(platform === 'win32'): 내장 PowerShell로 WIN_ACL_LOCK_SCRIPT를 돌려(경로는 env.SYNK_ACL_PATH)
 *   상속을 끊은 본인 SID 전용 DACL로 통째 바꾸고, 커널에서 다시 읽은 결과를 validateWinAclResult로 확인한다.
 *   끝 마침표 · 끝 공백 칸, 일반 파일, 대상이나 조상의 심볼릭 링크 · 정션은 거절한다. 임시 파일은 쓰지 않는다.
 *   캐시는 실제 경로 · 장치 · inode까지 같을 때만 쓰고, force는 먼저 캐시를 지운 뒤 다시 확인한다.
 * opts: { platform, spawnSyncImpl, env, force }
 */
function ensurePrivateDir(dir, opts = {}) {
  const platform = opts.platform || process.platform;
  const abs = path.resolve(dir);
  if (platform !== 'win32') {
    try {
      fs.mkdirSync(abs, { recursive: true, mode: 0o700 });
      fs.chmodSync(abs, 0o700);
    } catch (e) {
      throw aclFail(`${abs}: ${e.message}`, e);
    }
    return abs;
  }
  const key = `win32|${abs.toLowerCase()}`;
  if (opts.force) {
    protectedDirCache.delete(key);
  } else if (protectedDirCache.has(key)) {
    if (cachedDirStillSame(abs, protectedDirCache.get(key))) return abs;
    protectedDirCache.delete(key);
  }
  const badSeg = winTrailingDotOrSpaceSegment(abs);
  if (badSeg !== null) throw aclFail(`${abs}: 끝이 마침표나 공백인 경로 칸(${JSON.stringify(badSeg)})은 Windows가 다른 경로로 바꿔 읽어 거절한다`);
  const env = opts.env || process.env;
  const spawnImpl = opts.spawnSyncImpl || spawnSync;
  const childEnv = {};
  for (const [k, v] of Object.entries(env)) if (!/^psmodulepath$/i.test(k)) childEnv[k] = v;
  childEnv.SYNK_ACL_PATH = abs;
  let r;
  try {
    r = spawnImpl(windowsPowerShell(env), ['-NoProfile', '-NonInteractive', '-Command', WIN_ACL_LOCK_SCRIPT], {
      encoding: 'utf8', windowsHide: true, shell: false, timeout: ACL_TIMEOUT_MS, env: childEnv,
    });
  } catch (e) {
    throw aclFail(`${abs}: PowerShell을 실행하지 못했다(${e.message})`, e);
  }
  if (!r || r.error || r.status !== 0) {
    const late = r && r.error && r.error.code === 'ETIMEDOUT' ? `${ACL_TIMEOUT_MS / 1000}초 안에 끝나지 않음` : '';
    const detail = String((r && r.stderr) || '').trim().split(/\r?\n/)[0] || late;
    throw aclFail(`${abs}: 권한 바꾸기 실패(종료 ${r ? r.status : null}${detail ? `, ${detail}` : ''})`, r && r.error);
  }
  const v = validateWinAclResult(r.stdout);
  if (!v.ok) throw aclFail(`본인 전용 권한 검증 실패(${v.reason})`);
  let ident;
  try { ident = dirIdentity(abs); } catch (e) { throw aclFail(`${abs}: 보호 뒤 폴더를 다시 확인하지 못했다(${e.message})`, e); }
  if (!ident) throw aclFail(`${abs}: 보호 뒤 확인해 보니 링크이거나 폴더가 아니다`);
  protectedDirCache.set(key, ident);
  return abs;
}

// ───────── 정본 지시문 검사 · 정지 파일(GB8 · GB4) ─────────

/**
 * 정본(<상태>/skills/<id>/SKILL.md) 유효성 — 실행.js · 이관.js가 함께 쓴다.
 * ENOENT → NOT_MIGRATED, 그 밖 읽기 오류 → READ_ERROR, 비었거나 정지 스텁이거나 frontmatter뿐 → STUB_OR_MISSING.
 */
function validateCanonicalSkill(canonPath) {
  let raw;
  try { raw = fs.readFileSync(canonPath, 'utf8'); } catch (e) {
    if (e && e.code === 'ENOENT') return { ok: false, error: 'NOT_MIGRATED' };
    return { ok: false, error: 'READ_ERROR', detail: String(e && e.message || e) };
  }
  raw = raw.replace(/^\uFEFF/, '');
  if (!raw.trim() || isStoppedStub(raw)) return { ok: false, error: 'STUB_OR_MISSING' };
  const { body } = splitFrontmatter(raw);
  if (body.trim() === '') return { ok: false, error: 'STUB_OR_MISSING' };
  return { ok: true, raw, text: body };
}

/** 사람이 --끄기 · --켜기로 다루는 정지 파일 */
function disabledFlagPath(stateDir, id) {
  return path.join(stateDir, `disabled-${id}.flag`);
}

/** 되돌리기 · 예약 사전 등록이 만드는 원복 정지 파일 — 재이관(--실행) 성공 때만 지운다. */
function restoredFlagPath(stateDir, id) {
  return path.join(stateDir, `restored-${id}.flag`);
}

/**
 * { stopAll, manual, restored, disabled, reason } — reason은 걸린 파일 이름(전체 > 수동 > 원복 차례).
 * task(또는 목록 항목)에 skillFrom이 있으면(origin-build 2트랙) 공용 원본 id의 disabled-<skillFrom>.flag · restored-<skillFrom>.flag도 본다 —
 * 사람이 멈춰 둔 예전 origin-build가 새 두 줄기로 몰래 깨어나지 않게 한다(P3-1). 예전 2인자 호출은 그대로다.
 */
function getDisabledState(stateDir, id, task = null) {
  const stopAll = fs.existsSync(path.join(stateDir, 'disabled.flag'));
  const ids = [id];
  const from = task && typeof task.skillFrom === 'string' && ID_RE.test(task.skillFrom) && task.skillFrom !== id ? task.skillFrom : null;
  if (from) ids.push(from);
  const manualId = ids.find((x) => fs.existsSync(disabledFlagPath(stateDir, x))) || null;
  const restoredId = ids.find((x) => fs.existsSync(restoredFlagPath(stateDir, x))) || null;
  const manual = Boolean(manualId);
  const restored = Boolean(restoredId);
  const reason = stopAll ? 'disabled.flag' : manual ? `disabled-${manualId}.flag` : restored ? `restored-${restoredId}.flag` : null;
  return { stopAll, manual, restored, disabled: stopAll || manual || restored, reason };
}

function unsafePath(msg) {
  const e = new Error(`안전하지 않은 경로: ${msg}`);
  e.code = 'UNSAFE_PATH';
  return e;
}

/**
 * rootDir 아래 parts(예: [id, 'SKILL.md'])로 가는 경로가 심볼릭 링크 · 정션으로 밖으로 새지 않는지 본다.
 * rootDir의 실제 경로(realpath)를 기준으로, 있는 칸마다 lstat이 링크가 아니고 realpath가 그 안이어야 한다.
 * 아직 없는 칸부터는 볼 것이 없다(쓰면 그 자리에 새로 생긴다). 어긋나면 UNSAFE_PATH를 던지고, 맞으면 최종 경로를 준다.
 */
function assertSafeChildPath(rootDir, parts) {
  const root = path.resolve(rootDir);
  const segs = Array.isArray(parts) ? parts : [parts];
  for (const seg of segs) {
    if (typeof seg !== 'string' || !seg || seg === '.' || seg === '..' || /[\\/]/.test(seg)) throw unsafePath(`칸 이름 ${seg}`);
  }
  const target = path.join(root, ...segs);
  let rootReal;
  try { rootReal = fs.realpathSync(root); } catch (e) {
    if (e.code === 'ENOENT') return target;
    throw e;
  }
  let cur = root;
  for (const seg of segs) {
    cur = path.join(cur, seg);
    let st;
    try { st = fs.lstatSync(cur); } catch (e) {
      if (e.code === 'ENOENT') return target;
      throw e;
    }
    if (st.isSymbolicLink()) throw unsafePath(`링크 · 정션 ${cur}`);
    const real = fs.realpathSync(cur);
    if (!isInside(rootReal, real)) throw unsafePath(`밖으로 나감 ${cur}`);
  }
  return target;
}

/** 상태 잠금(<stateDir>/state.lock.sqlite, 최대 10초 기다림) 안에서 fn을 돈다. fn이 약속이면 끝날 때 푼다. */
function withStateLock(stateDir, fn, { 기다림ms = 10000 } = {}) {
  const lock = OS잠금(path.join(stateDir, 'state.lock.sqlite'), { 기다림ms });
  if (lock.busy) {
    const e = new Error('상태 잠금을 얻지 못했다');
    e.code = 'STATE_LOCK_BUSY';
    throw e;
  }
  let result;
  try {
    result = fn();
  } catch (e) {
    lock.풀기();
    throw e;
  }
  if (result && typeof result.then === 'function') {
    return result.finally(() => lock.풀기());
  }
  lock.풀기();
  return result;
}

function emptyState() {
  return { schema: STATE_SCHEMA, updatedAt: null, tasks: {} };
}

function stateReadError(msg, cause) {
  const e = new Error(`상태 파일을 읽지 못해 덮어쓰지 않는다: ${msg}`);
  e.code = 'STATE_UNREADABLE';
  e.cause = cause;
  return e;
}

/**
 * state.json을 읽는다. 파일이 없을 때(ENOENT)만 빈 상태다.
 * strict면(updateState) 파일이 있는데 읽기 · 권한 · JSON 오류가 나면 빈 상태로 덮지 않게 STATE_UNREADABLE을 던진다.
 */
function readState(stateDir, { strict = false } = {}) {
  let raw;
  try {
    raw = fs.readFileSync(path.join(stateDir, 'state.json'), 'utf8');
  } catch (e) {
    if (e && e.code === 'ENOENT') return emptyState();
    if (strict) throw stateReadError(e.message, e);
    return emptyState();
  }
  let v;
  try { v = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch (e) {
    if (strict) throw stateReadError(`JSON ${e.message}`, e);
    return emptyState();
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) {
    if (strict) throw stateReadError('객체가 아님');
    return emptyState();
  }
  if (!v.tasks || typeof v.tasks !== 'object' || Array.isArray(v.tasks)) {
    if (strict && v.tasks !== undefined) throw stateReadError('tasks가 객체가 아님');
    v.tasks = {};
  }
  return v;
}

function isPlainStateObject(v) {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v) && typeof v.then !== 'function'
    && v.tasks && typeof v.tasks === 'object' && !Array.isArray(v.tasks));
}

/** 폴더 보호 → 잠금 → 읽기(strict) → mutator(state) → 원자적 저장. 저장한 상태를 돌려준다. */
function updateState(stateDir, mutator, { nowIso = new Date().toISOString() } = {}) {
  // 처음 보호할 때는 PowerShell이 몇 초에서 몇십 초 걸린다. 잠금을 쥔 채로 하면 10초만 기다리는 다른 회차가 STATE_LOCK_BUSY로
  // 결과를 못 적으므로 이관.js처럼 먼저 끝낸다. 잠금 안의 writeFileAtomic은 캐시로 넘어간다.
  ensurePrivateDir(stateDir);
  return withStateLock(stateDir, () => {
    const state = readState(stateDir, { strict: true });
    const ret = mutator(state);
    let next = state;
    if (ret !== undefined) {
      // 화살표 대입식(s => s.tasks.x = 1) · 약속 · 엉뚱한 값을 상태로 쓰지 않는다(CA2).
      if (!isPlainStateObject(ret)) {
        const e = new Error('updateState mutator가 상태 객체가 아닌 값을 돌려줬다 — 기존 state.json을 바꾸지 않는다');
        e.code = 'STATE_MUTATOR_INVALID';
        throw e;
      }
      next = ret;
    }
    next.schema = STATE_SCHEMA;
    next.updatedAt = nowIso;
    writeFileAtomic(path.join(stateDir, 'state.json'), `${JSON.stringify(next, null, 2)}\n`);
    return next;
  });
}

/** SKILL.md 앞 frontmatter(--- … ---)를 나눈다. */
function splitFrontmatter(text) {
  const s = String(text ?? '').replace(/^\uFEFF/, '');
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(s);
  if (!m) return { frontmatter: '', body: s };
  return { frontmatter: m[0], body: s.slice(m[0].length) };
}

/** ISO 시각을 「MM-DD HH:mm KST」로(잘못된 값이면 null). */
function kstClock(iso) {
  if (typeof iso !== 'string') return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return new Date(t + 9 * 3600_000).toISOString().slice(5, 16).replace('T', ' ') + ' KST';
}

/**
 * 회차 마감 안내(12-14) — 워커가 끊기는 시각을 모른 채 마감 40분 전에 새 편 · 새 영상 굽기를 시작하다 시간 초과(124)로
 * 잘리고, 반쯤 만든 편이 보존 워크트리에 남던 일(LAB 12-07 · 12-10 · 12-11 · 12-13 두 회차)을 막는다.
 * deadlineIso가 없거나 잘못되면 줄을 더하지 않아 기존 지시문과 바이트 단위로 같다.
 */
function deadlineGuideLines(deadlineIso) {
  const at = kstClock(deadlineIso);
  if (!at) return [];
  return [
    `- 이 회차는 ${at}(${deadlineIso})에 강제로 끊긴다. 오래 걸리는 일(새 편 시작, 영상 · 그림 굽기 묶음, 최종 렌더, 긴 시험)을 시작하기 전마다 \`Get-Date\`로 시각을 보고, 마감 60분 전부터는 그런 일을 새로 시작하지 마라.`,
    '- 기획, 제작, 게시 확인을 마칠 때마다 기획.md에 결과 파일 경로, 확인한 게시 주소와 이어서 할 일을 기록한다. 주소를 확인하지 못하면 미확인으로 적는다.',
    '- 마감 45분 전부터는 바로올리기 --실행을 새로 시작하지 마라. 마감 25분 전에는 작업을 멈추고 `node tools/예약사본.js 넘기기 --실행` 뒤 이번 회차 파일만 확인해 `git commit`으로 남겨라. 실행기가 검사를 거쳐 이어 올린다. 올리기 전 검사와 최종 확인을 통과하지 않은 편은 `작업실등록: true`로 커밋하지 마라.',
  ];
}

/** 앱 예약 지시문 앞에 CLI 실행 안내 머리말을 붙인다(frontmatter는 뺀다). */
function buildAdapterPrompt({ task, skillText, worktreePath, nowIso = new Date().toISOString(), remoteEnabled = true, comprehensionBrief = '', deadlineIso = null }) {
  const { body } = splitFrontmatter(skillText);
  const neon = task.model === NEON_MODEL;
  const recordHandoff = neon && ['synk-tistory-pulse-solio-weekly', 'synk-path-refresh', 'synk-daily-lab-versions'].includes(task.id);
  const where = worktreePath || '(지정된 작업 폴더)';
  const head = [
    '[자동 계정 순환 CLI 실행 안내]',
    `- 예약 작업: ${task.id} · 시작 ${nowIso} · 모델 ${task.model}`,
    `- 이미 전용 회차 워크트리 ${where} 안에서 origin/master 기준으로 시작했고 \`node tools/예약사본.js 들기 --실행\`을 마쳤다. EnterWorktree · ExitWorktree를 호출하지 말고 이 폴더에서 바로 진행하라.`,
    ...(neon ? [
      '- 이번 회차는 Gemini 네온 구독이 진행한다. 이 안내는 아래 본문과 과거 역할 분배보다 우선한다. 앱 전용 도구와 Claude 워커(원격 포함)는 쓰지 않는다.',
      '- 문서, 수집, 제작, 기록과 마감은 직접 맡는다. 코드를 직접 고치지 않는다. 백엔드와 시험 구현은 node tools/GPT워커.js로 맡긴다(일상 high, 핵심 xhigh, 전면 구현 max). 화면 구현은 카본에 맡긴다. 검수에는 실제 작성자를 밝힌다.',
      '- Claude는 기존 독립 검수와 복잡한 판단에서만 구독으로 부른다. 검수는 node tools/검수.mjs로 하고, 이 도구는 구독만 쓴다. 한도가 막혀도 API나 다른 워커로 재실행하지 않는다.',
      '- 기존 마감 시각, 품질, 검수와 게시 조건, 권한 범위를 지킨다. 재개 시 이미 게시한 결과와 남은 사본부터 대조한다. 서비스 API, 결제, 로그인 설정은 바꾸지 않는다.',
      ...require('./네온허락.js').쓰는법,
    ] : [
    '- 지금은 Claude 데스크톱 앱이 아니라 `tools/오푸스워커.js --로컬`(솔리오 12개 구독 계정 자동 순환)로 돌고 있다. `mcp__ccd_session_mgmt__archive_session`, `mcp__ccd_session_mgmt__get_usage`, `SendUserFile` 같은 데스크톱 앱 전용 도구는 호출하지 마라.',
    '- Fable 하위 에이전트가 필요하면 바로 호출하되, 한도로 실패하면 Opus 5.6로 이어서 진행한다.',
    ]),
    ...(recordHandoff ? [
      '- 이번 회차는 저장을 두 번 기다리지 않는다. 본문의 바로올리기, push, 예약사본 끝 지시보다 이 절차가 우선한다.',
      ...(task.id === 'synk-tistory-pulse-solio-weekly' ? [
        '- 블로그별로 먼저 관리 화면과 보존 기록의 날짜, 시각, 제목, 주소를 대조한다. 일치한 글은 다시 보내지 않는다. 발행 직후 목록에서 예약을 재확인해 원고와 검수 근거, 실제 예약 목록을 기록한다. 불명확한 건은 재전송하지 말고 미완료로 보고한다.',
      ] : []),
      '- 작업과 필수 검수를 끝내면 즉시 node tools/예약사본.js 넘기기 --실행 후 회차 파일만 지정해 git commit으로 남겨라. 자격 정보와 비공개 자료는 제외한다. git status와 커밋 내역을 확인한다. 로컬 커밋은 인계이며 원격 반영으로 보고하지 않는다.',
      '- 실행기가 표준 이어올리기 검사와 원격 확인, 정리를 맡는다. 인계가 끝났거나 할 일이 없을 때만 완료 표식을 쓴다. 미완료나 검수 누락은 차단 표식으로 남긴다.',
    ] : [
    '- 마감 45분 전까지 작업을 마치면 `node tools/바로올리기.js`로 커밋 · push하고 `node tools/예약사본.js 끝 --실행`까지 완료하라. 워크트리 정리는 실행기가 깨끗할 때만 한다.',
    ]),
    '- 아래 본문 가운데 세션 보관 · 앱 전용 도구를 부르라는 줄은 이 안내가 우선한다.',
    ...deadlineGuideLines(deadlineIso),
    ...trackGuideLines(task, { remoteEnabled: !neon && remoteEnabled }),
    // 착수 전 이해도 검문 안내(tools/lib/이해도연결.js) — 비어 있으면 줄을 더하지 않아 기존 지시문과 바이트 단위로 같다.
    ...(typeof comprehensionBrief === 'string' && comprehensionBrief.trim() ? [comprehensionBrief.replace(/\s+$/, '')] : []),
    '',
    '---',
    '',
  ].join('\n');
  if (neon) return head + body.trimStart() + '\n\n위의 구독 배정이 우선한다. 마지막 줄은 검수와 저장 등 필수 단계까지 마쳤거나 할 일이 없을 때만 SYNK_RESULT=done, 미완료나 차단은 SYNK_RESULT=blocked로 적어라.\n';
  return head + body.replace(/^\s+/, '');
}

/** 앱 예약 SKILL.md를 갈아 끼울 정지 스텁. frontmatter를 주면 앱 목록 표시를 위해 앞에 그대로 둔다. */
function makeStoppedStub({ id, title, targetDesc, migratedAt, frontmatter = '' }) {
  if (!ID_RE.test(String(id))) throw new Error(`정지 스텁 id 형식: ${id}`);
  const fm = frontmatter ? (frontmatter.endsWith('\n') ? frontmatter : `${frontmatter}\n`) : '';
  return `${fm}${STOP_MARKER}
# 정지됨: ${title || id}

이 앱 예약(${id})은 ${migratedAt}에 ${targetDesc}(으)로 옮겨 정지했다.

**아무 도구도 호출하지 말고, 「${id} 정지됨: ${targetDesc}에서 돈다」 한 줄만 남기고 즉시 종료하라.**

- 원본은 \`node tools/클로드예약/이관.js --상태\`에 나오는 백업 폴더에 있고, \`--되돌리기 <백업폴더>\`로 되살린다.
`;
}

/** logsDir 바로 아래 maxAgeDays보다 오래된 .log 파일만 지운다. 지운 이름 목록. */
function pruneOldLogs(logsDir, maxAgeDays = 14, nowMs = Date.now()) {
  const removed = [];
  let entries;
  try { entries = fs.readdirSync(logsDir, { withFileTypes: true }); } catch { return removed; }
  const limit = nowMs - maxAgeDays * 86400_000;
  for (const e of entries) {
    if (!e.isFile() || !e.name.endsWith('.log')) continue;
    const p = path.join(logsDir, e.name);
    try {
      const st = fs.lstatSync(p);
      if (!st.isFile() || st.mtimeMs >= limit) continue;
      fs.unlinkSync(p);
      removed.push(e.name);
    } catch { /* 남아도 무해 */ }
  }
  return removed;
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/** child가 parent 바로 아래 칸인지(경로 경계) */
function isDirectChild(parent, child) {
  const p = path.resolve(parent);
  const c = path.resolve(child);
  return path.dirname(c) === p && c !== p;
}

/** child가 parent 안쪽인지 */
function isInside(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function pad(n) { return String(n).padStart(2, '0'); }
function stampParts(d) {
  return {
    ymd: `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`,
    md: `${pad(d.getMonth() + 1)}${pad(d.getDate())}`,
    hm: `${pad(d.getHours())}${pad(d.getMinutes())}`,
    s: pad(d.getSeconds()),
  };
}

module.exports = {
  NEON_MODEL,
  SCHEMA,
  STATE_SCHEMA,
  STOP_MARKER,
  CATALOG_PATH,
  ID_RE,
  TIME_RE,
  TRACKS,
  SLOT_RANGE_RE,
  skillIdOf,
  deprecatedIdsOf,
  trackGuideLines,
  isStoppedStub,
  assertSafeChildPath,
  ensurePrivateDir,
  clearProtectedDirCache,
  validateWinAclResult,
  validateCanonicalSkill,
  disabledFlagPath,
  restoredFlagPath,
  getDisabledState,
  loadCatalog,
  validateCatalog,
  findRotateTask,
  defaultStateDir,
  defaultAppTasksDir,
  writeFileAtomic,
  withStateLock,
  readState,
  updateState,
  splitFrontmatter,
  buildAdapterPrompt,
  deadlineGuideLines,
  makeStoppedStub,
  pruneOldLogs,
  sha256,
  isDirectChild,
  isInside,
  stampParts,
};
