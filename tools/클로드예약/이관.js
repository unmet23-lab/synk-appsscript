#!/usr/bin/env node
'use strict';
/**
 * Claude 데스크톱 앱 예약 → Windows 작업 스케줄러(자동 계정 순환) 이관 · 되돌리기 · 상태 · 비상 정지.
 *
 *   node tools/클로드예약/이관.js [--미리보기]             바꿀 것만 보인다(기본)
 *   node tools/클로드예약/이관.js --실행 [--예약확인건너뜀]   원본 백업 → 정본 복사(local-rotate) → 앱 SKILL.md를 정지 스텁으로
 *       Windows에서는 옮길 local-rotate 작업의 Windows 예약(예약설치.ps1 -Apply)이 Ready · Running이고 실행.js를 가리키는지 먼저 본다.
 *       하나라도 없으면 앱 파일을 하나도 바꾸지 않고 SCHEDULER_NOT_REGISTERED로 멈춘다(server-stopped는 synk-auto-1 전담이라 보지 않는다).
 *   node tools/클로드예약/이관.js --되돌리기 <백업폴더> [--대상 <id1,id2>] [--서버포함]
 *       SHA-256 확인 뒤 앱 SKILL.md 원복. 그 id의 Windows 실행기는 작업 잠금을 잡고 restored-<id>.flag로 끈 뒤에만 쓴다
 *       (그 id가 지금 돌고 있으면 원복을 거절한다). --대상 · --서버포함이 없으면 local-rotate만 되살리고 server-stopped는 건너뛴다
 *       (synk-auto-1 서버와 이중 실행 방지). 중간에 실패하면 아직 원복하지 못한 대상의 새 restored 파일만 거둔다.
 *   node tools/클로드예약/이관.js --상태                   목록 · 상태 · 정지 파일 · 앱 스텁 여부 · 백업 폴더
 *   node tools/클로드예약/이관.js --끄기 [<id>] / --켜기 [<id>]   사람이 쓰는 정지 파일(disabled.flag · disabled-<id>.flag) 만들기 · 지우기
 *       --켜기 <id>는 원복 상태(restored-<id>.flag)이거나 앱 예약이 살아 있거나 정본이 없으면 거절한다(--실행으로 먼저 이관).
 *       공용 원본 id(deprecatedIds의 skillFrom · 예: origin-build)도 받는다 — --끄기 origin-build는 두 줄기를 한 번에 멈추고,
 *       --켜기 origin-build는 정본 정상 · 앱 스텁 정지 · restored-origin-build.flag 없음을 확인한 뒤 disabled-origin-build.flag를 지운다.
 *       줄기를 켰는데 공용 원본 정지가 남아 있으면 stillBlockedBy(INHERITED_DISABLED)로 알린다.
 *   공통: --json
 *
 * 이미 정지 스텁인 앱 예약은 건드리지 않는다(멱등). 스텁으로 원본 백업이나 정본을 덮는 일이 없다.
 * 공용 원본(skillFrom · 예: origin-build → origin-build-shift · origin-build-enter): 그 앱 예약이 아직 원본이면 --실행이 한 번에
 *   앱 원본 백업(id origin-build) → 공용 정본 skills/<skillFrom>/SKILL.md 저장 · SHA-256 검증 → 앱 스텁 → 두 줄기의 restored 정지 파일 해제까지 한다(P1-16).
 *   --되돌리기는 목록의 deprecatedIds(폐지된 예전 id) 백업 항목도 받아 그 앱 예약을 되살리고, 이어받은 두 줄기를 restored-<예전 id>.flag ·
 *   restored-<줄기>.flag로 함께 멈춘다(그 줄기가 지금 돌고 있으면 거절).
 * 수동 정지(disabled-<id>.flag)와 원복 정지(restored-<id>.flag)는 다른 파일이다. 다시 이관하면 restored 파일만 지우고(reenabled),
 * 사람이 --끄기로 만든 것은 그대로 두고 stillDisabled로 알린다. 앱이 스텁인데 정본이 없거나 비었거나 스텁이면 INVALID_CANONICAL로 멈춘다.
 * 상태 폴더 · skills · app-backup · 백업 폴더는 원본을 복사하기 전에 본인 전용(C.ensurePrivateDir)으로 잠근다 — 실패하면 아무것도 복사하지 않는다.
 * 앱 예약 폴더의 <id> 폴더와 SKILL.md가 심볼릭 링크 · 정션이면 읽기 · 쓰기 전에 거절한다.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const C = require('./lib/공통.js');
const { OS잠금 } = require('../lib/OS잠금.js');

const TARGET_DESC = {
  'local-rotate': (t) => `Windows 작업 스케줄러 「${t.taskName}」(tools/오푸스워커.js --로컬, 구독 계정 자동 순환)`,
  'server-stopped': (t) => `자동화 서버 ${t.target || 'synk-auto-1'}${t.serverUnit ? ` ${t.serverUnit}` : ''}`,
};

function stampOf(d) {
  const s = C.stampParts(d);
  return `${s.ymd}-${s.hm}${s.s}`;
}

/** 없을 때(ENOENT)만 null — 권한 · 입출력 오류는 그대로 던진다(GB7). */
function readOptionalBuf(p) {
  try { return fs.readFileSync(p); } catch (e) {
    if (e && e.code === 'ENOENT') return null;
    throw e;
  }
}

function codedError(code, msg, extra = {}) {
  const e = new Error(msg);
  e.code = code;
  Object.assign(e, extra);
  return e;
}

/** 앱 예약 · 정본 폴더 아래 <id>/SKILL.md — 링크 · 정션이면 UNSAFE_PATH */
const appSkillPath = (appTasksDir, id) => C.assertSafeChildPath(appTasksDir, [id, 'SKILL.md']);
const canonSkillPath = (stateDir, id) => C.assertSafeChildPath(path.join(stateDir, 'skills'), [id, 'SKILL.md']);

/** 공용 원본 id(skillFrom)마다 그것을 함께 쓰는 local-rotate 작업 id들 — Map(skillFrom → [id…]). */
function sharedSuccessors(catalog) {
  const m = new Map();
  for (const t of catalog.tasks) {
    if (t.mode !== 'local-rotate' || !t.skillFrom) continue;
    if (!m.has(t.skillFrom)) m.set(t.skillFrom, []);
    m.get(t.skillFrom).push(t.id);
  }
  return m;
}

/** 이관 대상마다 할 일을 정한다(쓰지 않음). */
function planMigration({ catalog, stateDir, appTasksDir }) {
  const items = [];
  const shared = new Map(); // skillFrom → 공용 원본 계획 항목(앱이 아직 원본일 때만)
  const succ = sharedSuccessors(catalog);
  for (const t of catalog.tasks) {
    if (t.mode !== 'local-rotate' && t.mode !== 'server-stopped') continue;
    // skillFrom(origin-build 2트랙)은 다른 id의 정본을 함께 쓴다 — 그 정본이 멀쩡하고 그 id의 앱 예약이 정지돼 있으면 켤 수 있다(app_missing).
    // 그 앱 예약이 아직 원본이면 줄기는 shared_app_active로 두고, 공용 원본 항목(id = skillFrom · action migrate)을 한 번 더해
    // --실행이 그 원본을 백업 · 정본 저장(SHA-256 검증) · 스텁으로 바꾼 뒤 두 줄기를 함께 켠다(P1-16).
    if (t.mode === 'local-rotate' && t.skillFrom) {
      const appFile = appSkillPath(appTasksDir, t.skillFrom);
      const canonFile = canonSkillPath(stateDir, t.skillFrom);
      const buf = readOptionalBuf(appFile);
      const v = C.validateCanonicalSkill(canonFile);
      const active = Boolean(buf && !C.isStoppedStub(buf.toString('utf8')));
      const action = active ? 'shared_app_active' : v.ok ? 'app_missing' : 'missing_source';
      items.push({ id: t.id, mode: t.mode, skillFrom: t.skillFrom, action, appFile, canonFile, bytes: 0, ...(v.ok ? {} : { canonError: v.error }) });
      if (active && !shared.has(t.skillFrom)) {
        const empty = C.splitFrontmatter(buf.toString('utf8')).body.trim() === '';
        const item = { id: t.skillFrom, mode: 'local-rotate', shared: true, sharedFor: succ.get(t.skillFrom) || [t.id], action: empty ? 'invalid_app_skill' : 'migrate', appFile, canonFile, bytes: buf.length };
        shared.set(t.skillFrom, item);
        items.push(item);
      }
      continue;
    }
    const appFile = appSkillPath(appTasksDir, t.id);
    const canonFile = canonSkillPath(stateDir, t.id);
    const buf = readOptionalBuf(appFile);
    let action;
    let canonError = null;
    // 비었거나 frontmatter뿐인 앱 원본은 옮길 지시문이 없다(GC1 · CC3) — --실행이 백업 · 정본 · 스텁 전에 멈춘다.
    if (buf && !C.isStoppedStub(buf.toString('utf8'))) action = C.splitFrontmatter(buf.toString('utf8')).body.trim() === '' ? 'invalid_app_skill' : 'migrate';
    else if (t.mode !== 'local-rotate') action = buf ? 'already_stopped' : 'app_missing';
    else {
      // 앱이 스텁이면 정본이 진짜 지시문이어야 한다(GB8) — 없거나 비었거나 스텁 · 읽기 오류면 invalid_canonical(--실행 중단).
      // 앱 파일도 정본도 아예 없으면 아직 이 PC에 없는 작업이라 missing_source(경고만), 정본이 있는데 이상하면 invalid_canonical.
      const v = C.validateCanonicalSkill(canonFile);
      if (v.ok) action = buf ? 'already_stopped' : 'app_missing';
      else {
        canonError = v.error;
        action = !buf && v.error === 'NOT_MIGRATED' ? 'missing_source' : 'invalid_canonical';
      }
    }
    items.push({ id: t.id, mode: t.mode, action, appFile, canonFile, bytes: buf ? buf.length : 0, ...(canonError ? { canonError } : {}) });
  }
  return items;
}

function backupFiles({ stateDir, stamp, entries, now, reason, acl = {} }) {
  const root = path.join(stateDir, 'app-backup');
  C.ensurePrivateDir(root, acl);
  let name = stamp;
  for (let n = 2; fs.existsSync(path.join(root, name)); n += 1) name = `${stamp}-${n}`;
  const dir = C.assertSafeChildPath(root, [name]);
  // 원본을 복사하기 전에 이번 백업 폴더부터 본인 전용으로 잠근다 — 실패하면 아무 파일도 쓰지 않는다(GA2).
  C.ensurePrivateDir(dir, acl);
  const manifest = { schema: 'synk-claude-sched-backup/v1', createdAt: now.toISOString(), reason, entries: [] };
  for (const e of entries) {
    const dst = C.assertSafeChildPath(dir, [e.id, 'SKILL.md']);
    C.writeFileAtomic(dst, e.buf, { acl });
    const back = fs.readFileSync(dst);
    const hash = C.sha256(e.buf);
    if (C.sha256(back) !== hash) throw new Error(`백업 검증 실패: ${e.id}`);
    manifest.entries.push({ id: e.id, mode: e.mode, sha256: hash, originalBytes: e.buf.length, file: `${e.id}/SKILL.md` });
  }
  C.writeFileAtomic(path.join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { acl });
  return dir;
}

/**
 * 원복 정지 파일(restored-<id>.flag)만 지운다. 사람이 만든 disabled-<id>.flag는 절대 건드리지 않고 stillDisabled로 알린다(GB4 · CA6 · CB4).
 * 공용 원본 id(예: origin-build)의 disabled 파일은 그 줄기들도 멈추므로(getDisabledState) 줄기를 켤 때 함께 stillDisabled로 알린다.
 */
function reenableAfterMigration(stateDir, ids) {
  const reenabled = [];
  const stillDisabled = [];
  for (const id of ids) {
    const restored = C.assertSafeChildPath(stateDir, [`restored-${id}.flag`]);
    try { fs.unlinkSync(restored); reenabled.push(id); } catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
    if (fs.existsSync(C.assertSafeChildPath(stateDir, [`disabled-${id}.flag`]))) stillDisabled.push(id);
  }
  return { reenabled, stillDisabled };
}

/**
 * Windows 예약 조회(기본) — PowerShell로 루트 경로의 「SYNK 클로드예약 *」 작업을 한 번 읽는다. [{ name, state, actions }] 또는 던짐.
 * 한글 작업 이름이 깨지지 않게 -EncodedCommand(UTF-16LE)와 UTF-8 출력으로 부른다.
 */
function queryWindowsScheduledTasks({ spawnSyncImpl = spawnSync, env = process.env } = {}) {
  const ps = [
    '$ErrorActionPreference = "Stop"',
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    "$list = @(Get-ScheduledTask -TaskPath '\\' | Where-Object { $_.TaskName -like 'SYNK *' } | ForEach-Object {",
    '  [pscustomobject]@{ name = [string]$_.TaskName; state = [string]$_.State; actions = @($_.Actions | ForEach-Object { [pscustomobject]@{ command = ([string]$_.Execute) + " " + ([string]$_.Arguments); workingDirectory = [string]$_.WorkingDirectory } }) }',
    '})',
    'ConvertTo-Json -InputObject $list -Compress -Depth 4',
  ].join('\n');
  const root = env.SystemRoot || env.windir || 'C:\\Windows';
  const exe = path.win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const r = spawnSyncImpl(exe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { encoding: 'utf8', timeout: 60_000, windowsHide: true, shell: false });
  if (!r || r.status !== 0) throw codedError('SCHEDULER_QUERY_FAILED', `Windows 예약 목록을 읽지 못했다(종료 ${r && r.status}): ${String(r && r.stderr || '').trim().slice(0, 300)}`);
  const text = String(r.stdout || '').replace(/^\uFEFF/, '').trim();
  const v = text ? JSON.parse(text) : [];
  return (Array.isArray(v) ? v : [v]).filter(Boolean);
}

/**
 * 옮길 local-rotate 작업마다 Windows 예약이 등록돼 Ready · Running이고, 동작 인자가 있는 실행.js와 그 id를 가리키는지 본다(GB5).
 * 돌려주는 값: { checked, missing: [{ id, taskName, why }] }
 */
/** Windows 명령줄 인자 분리: 따옴표로 붙어 있는 "a".old도 한 토큰(a.old)으로 합친다(GA1 · GA9). */
function splitWinArgs(s) {
  const out = [];
  let cur = '', inQ = false, has = false;
  for (const ch of String(s || '')) {
    if (ch === '"') { inQ = !inQ; has = true; }
    else if (!inQ && /\s/.test(ch)) { if (has) { out.push(cur); cur = ''; has = false; } }
    else { cur += ch; has = true; }
  }
  if (has) out.push(cur);
  return out;
}

const RUST_U64_MAX = 18446744073709551615n;

/** Win32 CommandLineToArgvW 백슬래시+따옴표 규칙으로 인자 분해(GB2). 닫히지 않은 따옴표가 남으면 null. */
function splitWinCommandLine(s) {
  const str = String(s || '');
  const out = [];
  const n = str.length;
  let i = 0;
  while (i < n) {
    while (i < n && (str[i] === ' ' || str[i] === '\t')) i++;
    if (i >= n) break;
    let cur = '';
    let inQ = false;
    while (i < n) {
      const ch = str[i];
      if (!inQ && (ch === ' ' || ch === '\t')) break;
      if (ch === '\\') {
        let k = 0;
        while (i + k < n && str[i + k] === '\\') k++;
        if (i + k < n && str[i + k] === '"') {
          cur += '\\'.repeat(Math.floor(k / 2));
          i += k;
          if (k % 2 === 1) {
            cur += '"';
            i++;
          }
        } else {
          cur += '\\'.repeat(k);
          i += k;
        }
        continue;
      }
      if (ch === '"') {
        if (inQ && i + 1 < n && str[i + 1] === '"') {
          cur += '"';
          i += 2;
          continue;
        }
        inQ = !inQ;
        i++;
        continue;
      }
      cur += ch;
      i++;
    }
    if (inQ) return null;
    out.push(cur);
  }
  return out;
}

function isExistingFile(p) {
  try {
    return Boolean(p) && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function isExistingDir(p) {
  try {
    return Boolean(p) && fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function resolveAgainstTaskDir(val, baseDir) {
  if (!val) return null;
  if (path.isAbsolute(val)) return path.resolve(val);
  if (!baseDir) return null;
  return path.resolve(baseDir, val);
}

function isValidRustNodeArg(val, baseDir) {
  if (!val) return false;
  if (/^node(\.exe)?$/i.test(val)) return true;
  if (/[\\/]|\.exe$/i.test(val)) {
    const resolved = resolveAgainstTaskDir(val, baseDir);
    return Boolean(resolved && isExistingFile(resolved));
  }
  return true;
}

/** 동작 한 줄(또는 { command, workingDirectory })이 실제 있는 synk-hidden-run.exe, pythonw.exe + 숨김실행.py 또는 conhost.exe + node, 있는 실행.js, 그 바로 뒤 토큰이 정확히 id인지(GC2 · GA1 · GB1 · GB2 · Q7) */
function actionRunsTask(a, id, options = {}) {
  const isObj = Boolean(a && typeof a === 'object');
  const rawLine = isObj
    ? (typeof a.command === 'string' ? a.command : `${String(a.execute || '')} ${String(a.arguments || '')}`)
    : String(a || '');
  const rawWorkDir = isObj
    ? String(a.workingDirectory || '').trim()
    : String(options.workingDirectory || '').trim();
  const baseCwd = rawWorkDir ? path.resolve(rawWorkDir) : null;
  if (baseCwd && !isExistingDir(baseCwd)) return false;

  const m = /^\s*"?(.*?\.exe)"?(?:\s+([\s\S]*))?$/i.exec(rawLine);
  if (!m) return false;
  const exe = m[1];
  const exeName = exe.split(/[\\/]/).pop().toLowerCase();
  if (!['synk-hidden-run.exe', 'pythonw.exe', 'conhost.exe'].includes(exeName) || !isExistingFile(exe)) return false;
  if (exeName === 'synk-hidden-run.exe') {
    const toks = splitWinCommandLine(m[2] || '');
    if (!toks) return false;
    let i = 0;
    let explicitRoot = null;
    while (i < toks.length) {
      const tok = toks[i];
      if (tok === '--한도') {
        const val = toks[i + 1];
        if (!val || !/^\d+$/.test(val) || BigInt(val) > RUST_U64_MAX) return false;
        i += 2;
        continue;
      }
      if (tok === '--뿌리') {
        const val = toks[i + 1];
        const resolvedRoot = resolveAgainstTaskDir(val, baseCwd);
        if (!resolvedRoot || !isExistingDir(resolvedRoot)) return false;
        explicitRoot = resolvedRoot;
        i += 2;
        continue;
      }
      if (tok === '--노드') {
        const val = toks[i + 1];
        if (!isValidRustNodeArg(val, baseCwd)) return false;
        i += 2;
        continue;
      }
      if (tok === '--환경') {
        const val = toks[i + 1];
        if (!val || !/^[^=\0]+=[^\0]*$/s.test(val)) return false;
        i += 2;
        continue;
      }
      break;
    }
    if (i >= toks.length || !/(^|[\\/])실행\.js$/.test(toks[i]) || toks[i + 1] !== id) return false;
    const scriptPath = resolveAgainstTaskDir(toks[i], explicitRoot || baseCwd);
    return Boolean(scriptPath && isExistingFile(scriptPath));
  }
  const toks = splitWinArgs(m[2] || '');
  if (exeName === 'pythonw.exe' && !toks.some((x) => {
    if (!/(^|[\\/])숨김실행\.py$/.test(x)) return false;
    const resolved = resolveAgainstTaskDir(x, baseCwd);
    return Boolean(resolved && isExistingFile(resolved));
  })) return false;
  if (exeName === 'conhost.exe' && !toks.some((x) => {
    if (!/(^|[\\/])node(\.exe)?$/i.test(x)) return false;
    const resolved = resolveAgainstTaskDir(x, baseCwd);
    return Boolean(resolved && isExistingFile(resolved));
  })) return false;
  const i = toks.findIndex((x) => /(^|[\\/])실행\.js$/.test(x));
  if (i < 0 || toks[i + 1] !== id) return false;
  const scriptPath = resolveAgainstTaskDir(toks[i], baseCwd);
  return Boolean(scriptPath && isExistingFile(scriptPath));
}

function checkScheduledTasks({ tasks, list }) {
  const byName = new Map(list.map((x) => [String(x.name), x]));
  const missing = [];
  for (const t of tasks) {
    const got = byName.get(t.taskName);
    if (!got) { missing.push({ id: t.id, taskName: t.taskName, why: '등록 안 됨' }); continue; }
    if (!['Ready', 'Running'].includes(String(got.state))) { missing.push({ id: t.id, taskName: t.taskName, why: `상태 ${got.state}` }); continue; }
    const acts = (Array.isArray(got.actions) ? got.actions : [got.actions]).filter(Boolean);
    if (!acts.some((a) => actionRunsTask(a, t.id))) missing.push({ id: t.id, taskName: t.taskName, why: '동작이 있는 실행.js와 이 id를 가리키지 않음' });
  }
  return { checked: tasks.map((t) => t.id), missing };
}

function defaultCheckScheduledTasks({ tasks, platform = process.platform, spawnSyncImpl, env }) {
  if (platform !== 'win32') return { skipped: 'not_windows', checked: [], missing: [] };
  return checkScheduledTasks({ tasks, list: queryWindowsScheduledTasks({ spawnSyncImpl, env }) });
}

/**
 * --실행. 차례: 상태 폴더 본인 전용 잠금 → (상태 잠금 안) 계획 → 정본 이상(missing_source · invalid_canonical)이면 INVALID_CANONICAL →
 * 옮길 local-rotate의 Windows 예약 사전 확인(SCHEDULER_NOT_REGISTERED) → skills · app-backup 잠금 → 백업 → 정본 → 앱 스텁 →
 * restored-<id>.flag만 해제.
 */
function runMigration({ catalog, stateDir, appTasksDir, now = new Date(), acl = {}, skipSchedulerCheck = false, checkScheduledTasksImpl, platform = process.platform }) {
  C.ensurePrivateDir(stateDir, acl);
  return C.withStateLock(stateDir, () => {
    const plan = planMigration({ catalog, stateDir, appTasksDir });
    const bad = plan.filter((x) => x.action === 'invalid_canonical');
    if (bad.length) {
      throw codedError('INVALID_CANONICAL', `앱 예약은 이미 스텁인데 정본이 없거나, 정본이 비었거나 정지 스텁 · 읽기 오류다 — 아무것도 바꾸지 않았다: ${bad.map((x) => `${x.id}(${x.canonError || 'NOT_MIGRATED'})`).join(', ')}. 백업 폴더에서 정본을 되살린 뒤 다시 하라`, { items: plan.map(({ appFile, canonFile, ...r }) => r) });
    }
    const emptyApp = plan.filter((x) => x.action === 'invalid_app_skill');
    if (emptyApp.length) {
      throw codedError('INVALID_APP_SKILL', `앱 예약 SKILL.md가 비었거나 머리말뿐이라 옮길 지시문이 없다 — 아무것도 바꾸지 않았다: ${emptyApp.map((x) => x.id).join(', ')}`, { items: plan.map(({ appFile, canonFile, ...r }) => r) });
    }
    const todo = plan.filter((x) => x.action === 'migrate')
      .map((x) => ({ ...x, buf: fs.readFileSync(appSkillPath(appTasksDir, x.id)) }))
      .filter((x) => !C.isStoppedStub(x.buf.toString('utf8')));
    if (todo.some((x) => C.splitFrontmatter(x.buf.toString('utf8')).body.trim() === '')) throw codedError('INVALID_APP_SKILL', '앱 예약 SKILL.md가 비었거나 머리말뿐이다 — 아무것도 바꾸지 않았다');
    // 앱이 정지 스텁이거나 지워졌고 정본이 멀쩡한 local-rotate만 다시 켤 수 있다(앱과 겹치지 않음, CC2). 공용 원본 항목(shared)은 작업이 아니라 줄기를 켠다.
    const rotateReady = (items) => items.filter((x) => x.mode === 'local-rotate' && !x.shared && ['migrated', 'already_stopped', 'app_missing', 'shared_migrated'].includes(x.action)).map((x) => x.id);
    // 앱 예약을 스텁으로 바꾸거나 restored 정지 파일을 풀기 전에 그 대신 돌 Windows 예약이 있는지 본다(GB5 · GC3). server-stopped는 synk-auto-1 전담이라 제외.
    const byIdTask = new Map(catalog.tasks.map((t) => [t.id, t]));
    // 줄기의 정지 파일 — 그 id와 공용 원본 id(skillFrom)의 restored 파일(되돌리기가 만든다)을 함께 본다.
    const flagIdsOf = (id) => { const t = byIdTask.get(id); return t && t.skillFrom ? [id, t.skillFrom] : [id]; };
    const pendingRestored = rotateReady(plan).filter((id) => flagIdsOf(id).some((x) => fs.existsSync(C.restoredFlagPath(stateDir, x))));
    // 공용 원본을 옮기면 그 원본을 이어받는 줄기들의 Windows 예약이 준비돼 있어야 한다.
    const todoTaskIds = todo.filter((x) => x.mode === 'local-rotate').flatMap((x) => (x.shared ? x.sharedFor : [x.id]));
    const rotateTodo = [...new Set([...todoTaskIds, ...pendingRestored])].map((id) => byIdTask.get(id)).filter(Boolean);
    // 줄기를 켤 때 지울 restored 파일 id — 그 줄기 id와 공용 원본 id(앱이 이미 스텁이거나 방금 스텁이 됐을 때만).
    const reenableIds = (ids) => [...new Set(ids.flatMap(flagIdsOf))];
    let scheduler = { skipped: 'flag', checked: [], missing: [] };
    if (rotateTodo.length && !skipSchedulerCheck) {
      scheduler = checkScheduledTasksImpl
        ? checkScheduledTasksImpl({ tasks: rotateTodo })
        : defaultCheckScheduledTasks({ tasks: rotateTodo, platform, spawnSyncImpl: acl.spawnSyncImpl, env: acl.env });
      if (scheduler && Array.isArray(scheduler.missing) && scheduler.missing.length) {
        throw codedError('SCHEDULER_NOT_REGISTERED', `Windows 예약이 준비되지 않은 작업이 있어 앱 예약을 하나도 바꾸지 않았다: ${scheduler.missing.map((m) => `${m.id}(${m.why})`).join(', ')}. 먼저 예약설치.ps1 -Apply로 Windows 예약을 등록하라`, { missing: scheduler.missing });
      }
    }
    if (!todo.length) {
      return { backupDir: null, items: plan.map(({ appFile, canonFile, ...r }) => r), scheduler, ...reenableAfterMigration(stateDir, reenableIds(rotateReady(plan))) };
    }
    C.ensurePrivateDir(path.join(stateDir, 'skills'), acl);
    const backupDir = backupFiles({ stateDir, stamp: stampOf(now), entries: todo, now, reason: 'migrate', acl });
    const iso = now.toISOString();
    const byId = new Map(catalog.tasks.map((t) => [t.id, t]));
    const reenabled = [];
    const stillDisabled = [];
    const migrated = [];
    for (const x of todo) {
      const t = byId.get(x.id);
      if (x.mode === 'local-rotate') {
        const old = readOptionalBuf(x.canonFile);
        if (!old || !old.equals(x.buf)) {
          if (old) {
            const prev = path.join(stateDir, 'skills-prev', `${x.id}-${stampOf(now)}.md`);
            C.writeFileAtomic(prev, old, { acl });
          }
          C.ensurePrivateDir(path.dirname(canonSkillPath(stateDir, x.id)), acl);
          C.writeFileAtomic(canonSkillPath(stateDir, x.id), x.buf, { acl });
        }
        // 정본을 SHA-256으로 다시 읽어 맞춰 본 뒤에만 앱을 스텁으로 바꾼다(공용 원본은 두 줄기가 함께 쓴다).
        const back = readOptionalBuf(canonSkillPath(stateDir, x.id));
        if (!back || C.sha256(back) !== C.sha256(x.buf) || !C.validateCanonicalSkill(canonSkillPath(stateDir, x.id)).ok) {
          throw codedError('CANONICAL_VERIFY_FAILED', `${x.id} 정본을 쓴 뒤 SHA-256 검증에 실패해 앱 예약을 스텁으로 바꾸지 않았다 — 스텁으로 바꾼 대상: ${migrated.join(', ') || '없음'}, 백업: ${backupDir}`, { migrated, reenabled, backupDir });
        }
      }
      const { frontmatter } = C.splitFrontmatter(x.buf.toString('utf8'));
      const targetDesc = x.shared
        ? `Windows 작업 스케줄러 ${x.sharedFor.map((id) => `「${byId.get(id) ? byId.get(id).taskName : id}」`).join(' · ')}(공용 정본 ${x.id} · tools/오푸스워커.js --로컬, 구독 계정 자동 순환)`
        : TARGET_DESC[x.mode](t);
      const stub = C.makeStoppedStub({ id: x.id, title: x.id, targetDesc, migratedAt: iso, frontmatter });
      // 교체 직전 앱 원본이 바뀌었으면(사람이 고치는 중) 덮지 않고 멈춘다(GC5 · CC1).
      if (!fs.readFileSync(appSkillPath(appTasksDir, x.id)).equals(x.buf)) {
        throw codedError('APP_CHANGED_DURING_MIGRATION', `${x.id} 앱 예약이 이관 중에 바뀌어 덮지 않고 멈췄다 — 스텁으로 바꾼 대상: ${migrated.join(', ') || '없음'}, 백업: ${backupDir}`, { migrated, reenabled, backupDir });
      }
      C.writeFileAtomic(appSkillPath(appTasksDir, x.id), stub, { ensurePrivate: false });
      x.action = 'migrated';
      migrated.push(x.id);
      // 스텁으로 바꾼 즉시 그 id의 restored 정지 파일을 푼다 — 뒤 대상이 실패해도 앞 대상이 스텁 + 정지 공백에 빠지지 않는다(GC4).
      // 공용 원본이면 그 원본 id와 이어받는 줄기들의 restored 파일을 함께 푼다(정본은 위에서 검증했다).
      if (x.mode === 'local-rotate') {
        const one = reenableAfterMigration(stateDir, x.shared ? [...new Set([...x.sharedFor, x.id])] : [x.id]);
        reenabled.push(...one.reenabled);
        stillDisabled.push(...one.stillDisabled);
      }
    }
    const done = new Map(todo.map((x) => [x.id, x.action]));
    const sharedDone = new Set(todo.filter((x) => x.shared && x.action === 'migrated').map((x) => x.id));
    const items = plan.map(({ appFile, canonFile, ...r }) => ({ ...r,
      action: r.skillFrom && r.action === 'shared_app_active' && sharedDone.has(r.skillFrom) ? 'shared_migrated' : (done.get(r.id) || r.action) }));
    const doneFlags = new Set(todo.flatMap((x) => (x.shared ? [...x.sharedFor, x.id] : [x.id])));
    const rest = reenableAfterMigration(stateDir, reenableIds(rotateReady(items)).filter((id) => !doneFlags.has(id)));
    return { backupDir, items, scheduler, reenabled: [...reenabled, ...rest.reenabled], stillDisabled: [...stillDisabled, ...rest.stillDisabled] };
  });
}

/** 백업 폴더가 <stateDir>/app-backup 바로 아래 진짜 폴더이고 manifest가 있는지 */
function resolveBackupDir(stateDir, backupDir) {
  const root = path.join(path.resolve(stateDir), 'app-backup');
  const dir = path.resolve(backupDir);
  if (!C.isDirectChild(root, dir)) throw new Error('백업 폴더는 상태 폴더의 app-backup 바로 아래여야 한다');
  const st = fs.lstatSync(dir);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error('백업 폴더가 진짜 폴더가 아니다');
  const mf = path.join(dir, 'manifest.json');
  if (!fs.existsSync(mf)) throw new Error('manifest.json이 없다');
  return { dir, manifest: JSON.parse(fs.readFileSync(mf, 'utf8')) };
}

/**
 * --되돌리기: 모두 검증한 뒤에만 쓴다(fail-closed).
 * 대상: --대상(ids)이 있으면 그 id만, --서버포함이면 server-stopped까지, 둘 다 없으면 local-rotate만(server-stopped는 skippedServer).
 * 1단계(쓰기 없음 → pre-restore 백업): 백업 SHA-256 · 경로 경계 · 지금 앱 파일 읽기(ENOENT 밖 오류는 중단) → local-rotate 대상의 작업 잠금을
 *   모두 잡는다(기다림 0 — 하나라도 돌고 있으면 TASK_RUNNING으로 아무것도 쓰지 않고 거절) → 사람이 고친 앱 파일은 pre-restore 백업.
 * 2단계(대상마다): restored-<id>.flag(없을 때만 새로) → 앱 SKILL.md 교체. 중간에 실패하면 아직 원복하지 못한 대상(실패 대상 포함) 가운데
 *   이번에 새로 만든 restored 파일만 잠금 안에서 거두고, err.succeeded · err.failedId · err.rolledBack을 실어 던진다.
 *   사람이 만든 disabled-<id>.flag는 읽지도 쓰지도 지우지도 않는다(GB4 · GB6 · CA6 · CB4 · CB5).
 */
function restoreBackup({ catalog, stateDir, appTasksDir, backupDir, targets = null, includeServer = false, now = new Date(), lockImpl = OS잠금, acl = {}, writeImpl = C.writeFileAtomic }) {
  C.ensurePrivateDir(stateDir, acl);
  return C.withStateLock(stateDir, () => {
    const { dir, manifest } = resolveBackupDir(stateDir, backupDir);
    if (!Array.isArray(manifest.entries) || !manifest.entries.length) throw new Error('manifest에 항목이 없다');
    const known = new Map(catalog.tasks.map((t) => [t.id, t]));
    // 폐지된 예전 id(deprecatedIds · 예: origin-build)도 되살릴 수 있다 — 그 앱 예약을 이어받은 줄기들(skillFrom)을 함께 멈춘다(P1-16).
    const deprecated = new Set(C.deprecatedIdsOf(catalog));
    const succ = sharedSuccessors(catalog);
    const modeOf = (id) => (known.has(id) ? known.get(id).mode : 'local-rotate');
    const entryIds = new Set(manifest.entries.map((e) => e.id));
    if (targets) {
      for (const id of targets) {
        if (!C.ID_RE.test(String(id))) throw new Error(`--대상 id 형식: ${id}`);
        if (!entryIds.has(id)) throw new Error(`백업에 없는 --대상 id: ${id}`);
      }
    }
    const skippedServer = [];
    const skippedOther = [];
    const chosen = manifest.entries.filter((e) => {
      if (!C.ID_RE.test(String(e.id)) || (!known.has(e.id) && !deprecated.has(e.id))) throw new Error(`목록에 없는 id: ${e.id}`);
      const mode = modeOf(e.id);
      if (targets) { if (!targets.includes(e.id)) { skippedOther.push(e.id); return false; } return true; }
      if (mode === 'server-stopped' && !includeServer) { skippedServer.push(e.id); return false; }
      return true;
    });
    if (!chosen.length) throw new Error('되살릴 대상이 없다(server-stopped를 되살리려면 --서버포함 또는 --대상)');
    // ── 1단계: 검증 · 읽기(쓰기 없음) ──
    const ready = chosen.map((e) => {
      const src = C.assertSafeChildPath(dir, [e.id, 'SKILL.md']);
      if (!C.isInside(dir, src)) throw new Error(`경로 경계: ${e.id}`);
      const buf = fs.readFileSync(src);
      if (C.sha256(buf) !== e.sha256 || buf.length !== e.originalBytes) throw new Error(`SHA-256 불일치: ${e.id}`);
      const dst = appSkillPath(appTasksDir, e.id);
      // 멈출 Windows 실행기 — 그 id 자신(목록에 있을 때)과 그 id를 공용 원본으로 쓰는 줄기들.
      const runners = [...(known.has(e.id) && known.get(e.id).mode === 'local-rotate' ? [e.id] : []), ...(succ.get(e.id) || [])];
      return { id: e.id, mode: modeOf(e.id), deprecated: !known.has(e.id), runners, buf, dst, cur: readOptionalBuf(dst) };
    });

    // local-rotate 대상의 작업 잠금을 모두 잡는다. 하나라도 돌고 있으면 아무것도 쓰지 않고 거절한다.
    const locks = [];
    const releaseLocks = () => { for (const l of locks) { try { l.풀기(); } catch { /* 무시 */ } } };
    try {
      for (const r of ready) {
        if (r.mode !== 'local-rotate') continue;
        for (const rid of r.runners) {
          const lock = lockImpl(path.join(stateDir, 'locks', `task-${rid}.lock.sqlite`), { 기다림ms: 0 });
          if (lock.busy) {
            throw codedError('TASK_RUNNING', `${rid}가 지금 Windows 예약으로 돌고 있어 되돌리지 않는다 — 회차가 끝난 뒤 다시 하라`);
          }
          locks.push(lock);
        }
      }
    } catch (e) {
      releaseLocks();
      throw e;
    }

    try {
      // 지금 앱 파일이 원복본과 다르면 스텁이어도 덮기 전에 따로 백업한다(GC6).
      const current = ready.filter((r) => r.cur && !r.cur.equals(r.buf))
        .map((r) => ({ id: r.id, mode: r.mode, buf: r.cur }));
      const preBackup = current.length ? backupFiles({ stateDir, stamp: `${stampOf(now)}-pre-restore`, entries: current, now, reason: 'pre-restore', acl }) : null;

      // ── 2단계: 대상마다 restored 정지 파일 → 앱 원복 ──
      const restored = [];
      const disabled = [];
      const createdFlags = new Map();
      for (const r of ready) {
        try {
          if (r.mode === 'local-rotate') {
            // 그 id(공용 원본이면 그 id도)와 이어받은 줄기들의 restored 정지 파일 — 앱과 줄기가 함께 돌지 않게.
            for (const fid of [...new Set([r.id, ...r.runners])]) {
              const flag = C.assertSafeChildPath(stateDir, [`restored-${fid}.flag`]);
              if (!fs.existsSync(flag)) {
                writeImpl(flag, `restored ${now.toISOString()}\n`, { acl });
                if (!createdFlags.has(r.id)) createdFlags.set(r.id, []);
                createdFlags.get(r.id).push(flag);
              }
            }
            for (const rid of r.runners) if (!disabled.includes(rid)) disabled.push(rid);
          }
          // 백업 때 읽은 앱 파일(r.cur)이 그새 바뀌었으면 덮지 않는다(GC4).
          const curNow = readOptionalBuf(appSkillPath(appTasksDir, r.id));
          if (!(curNow === null ? r.cur === null : r.cur !== null && curNow.equals(r.cur))) {
            throw codedError('APP_CHANGED_DURING_RESTORE', `${r.id} 앱 예약이 되돌리기 중에 바뀌어 덮지 않았다`);
          }
          const dstApp = appSkillPath(appTasksDir, r.id);
          if (!fs.existsSync(path.dirname(dstApp))) C.ensurePrivateDir(path.dirname(dstApp), acl);
          writeImpl(dstApp, r.buf, { acl, ensurePrivate: false });
          restored.push(r.id);
        } catch (e) {
          const done = new Set(restored);
          const rolledBack = [];
          for (const x of ready) {
            if (done.has(x.id) || !createdFlags.has(x.id)) continue;
            let ok = true;
            for (const f of createdFlags.get(x.id)) { try { fs.unlinkSync(f); } catch (u) { if (!u || u.code !== 'ENOENT') ok = false; } }
            if (ok) rolledBack.push(x.id);
          }
          throw codedError(e && e.code === 'APP_CHANGED_DURING_RESTORE' ? e.code : 'RESTORE_PARTIAL', `${r.id} 원복 중 실패: ${e.message} — 원복을 마친 대상: ${restored.join(', ') || '없음'}, 거둔 restored 정지 파일: ${rolledBack.join(', ') || '없음'}`, {
            succeeded: restored, failedId: r.id, rolledBack, cause: e, preRestoreBackup: preBackup,
          });
        }
      }
      return { restored, preRestoreBackup: preBackup, disabled, skippedServer, skippedOther };
    } finally {
      releaseLocks();
    }
  });
}

/**
 * --끄기 · --켜기: 사람이 쓰는 정지 파일만 다룬다(disabled.flag · disabled-<id>.flag). restored-<id>.flag는 건드리지 않는다.
 * --켜기 <id>는 원복 상태이거나 앱 예약이 살아 있거나 정본이 멀쩡하지 않으면 거절한다(앱과 이중 실행 방지, GB3 · CB6).
 */
function setDisabled({ catalog, stateDir, appTasksDir, id, on, now = new Date(), acl = {} }) {
  // 공용 원본 id(deprecatedIds 가운데 local-rotate 줄기의 skillFrom · 예: origin-build)도 --끄기 · --켜기로 다룬다(r2 P1-10) —
  // disabled-<원본>.flag 하나가 두 줄기를 함께 멈추므로, 사람이 그 파일을 만들고 지울 길이 있어야 한다.
  let task = null;
  let shared = null;
  if (id) {
    const f = C.findRotateTask(catalog, id);
    if (f.error) {
      const succ = f.error === 'UNKNOWN_ID' && C.deprecatedIdsOf(catalog).includes(id) ? (sharedSuccessors(catalog).get(id) || []) : [];
      if (!succ.length) throw new Error(`${f.error}: ${id}`);
      shared = succ;
    } else task = f.task;
  }
  const file = id ? C.disabledFlagPath(stateDir, id) : path.join(stateDir, 'disabled.flag');
  if (on) {
    C.ensurePrivateDir(stateDir, acl);
    C.writeFileAtomic(file, `disabled ${now.toISOString()}\n`, { acl });
    return { file, disabled: true, ...(shared ? { shared: true, sharedFor: shared } : {}) };
  }
  if (id) {
    const why = [];
    // 공용 원본(skillFrom)을 쓰는 줄기는 그 원본 id의 원복 정지 · 앱 예약 · 정본도 본다. 공용 원본 자체는 그 id 하나만 본다.
    const ids = task && task.skillFrom ? [id, task.skillFrom] : [id];
    if (ids.some((x) => fs.existsSync(C.restoredFlagPath(stateDir, x)))) why.push('원복 상태(restored 정지 파일)');
    if (appTasksDir) {
      for (const x of ids) {
        const app = readOptionalBuf(appSkillPath(appTasksDir, x));
        if (app && app.toString('utf8').trim() && !C.isStoppedStub(app.toString('utf8'))) { why.push('앱 예약이 아직 살아 있음'); break; }
      }
    }
    const v = C.validateCanonicalSkill(canonSkillPath(stateDir, shared ? id : (C.skillIdOf(task) || id)));
    if (!v.ok) why.push(`정본 이상(${v.error})`);
    if (why.length) {
      throw codedError('ENABLE_REFUSED', `${id}: ${why.join(' · ')} — 원복 상태이거나 앱 예약이 활성 상태라 --실행으로 먼저 이관해야 한다`);
    }
  }
  try { fs.unlinkSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const out = { file, disabled: false, ...(shared ? { shared: true, sharedFor: shared } : {}) };
  // 줄기를 켰는데 공용 원본의 사람 정지(disabled-<skillFrom>.flag)가 남아 있으면 조용히 성공하지 않고 알린다(r2 P1-10).
  if (task && task.skillFrom) {
    const st = C.getDisabledState(stateDir, id, task);
    if (st.disabled) {
      out.stillBlockedBy = st.reason;
      out.inheritedDisabled = st.reason !== `disabled-${id}.flag` && st.reason !== `restored-${id}.flag` && st.reason !== 'disabled.flag';
      out.warning = st.reason === `disabled-${task.skillFrom}.flag`
        ? `INHERITED_DISABLED: ${id}는 공용 원본 정지(${st.reason})가 남아 아직 멈춰 있다 — 이관.js --켜기 ${task.skillFrom}로 해제한다`
        : `${id}는 ${st.reason} 때문에 아직 멈춰 있다`;
    }
  }
  return out;
}

function statusReport({ catalog, stateDir, appTasksDir }) {
  const state = C.readState(stateDir);
  let backups = [];
  try {
    backups = fs.readdirSync(path.join(stateDir, 'app-backup'), { withFileTypes: true })
      .filter((e) => e.isDirectory()).map((e) => path.join(stateDir, 'app-backup', e.name)).sort();
  } catch { /* 없음 */ }
  return {
    stateDir,
    allDisabled: fs.existsSync(path.join(stateDir, 'disabled.flag')),
    backups,
    tasks: catalog.tasks.map((t) => {
      let app = null;
      let unsafe = null;
      try { app = readOptionalBuf(appSkillPath(appTasksDir, t.id)); } catch (e) { unsafe = e && e.code === 'UNSAFE_PATH' ? 'unsafe_path' : 'read_error'; }
      const rotate = t.mode === 'local-rotate';
      return {
        id: t.id,
        mode: t.mode,
        app: unsafe || (app ? (C.isStoppedStub(app.toString('utf8')) ? 'stub' : 'original') : 'missing'),
        canonical: rotate ? C.validateCanonicalSkill(path.join(stateDir, 'skills', C.skillIdOf(t), 'SKILL.md')).ok : undefined,
        // 정지 여부는 실행기와 같은 판정(getDisabledState · 공용 원본 승계 포함)이다(r2 P1-10).
        ...(rotate ? (() => {
          const st = C.getDisabledState(stateDir, t.id, t);
          const own = [`disabled-${t.id}.flag`, `restored-${t.id}.flag`, 'disabled.flag'];
          return { disabled: st.disabled, disabledReason: st.reason, inheritedDisabled: Boolean(st.reason) && !own.includes(st.reason) };
        })() : { disabled: undefined }),
        restored: rotate ? fs.existsSync(C.restoredFlagPath(stateDir, t.id)) : undefined,
        last: state.tasks[t.id] || null,
      };
    }),
  };
}

function parseArgs(argv) {
  const o = { cmd: 'preview' };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const next = () => (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : null);
    if (a === '--미리보기') o.cmd = 'preview';
    else if (a === '--실행') o.cmd = 'apply';
    else if (a === '--상태') o.cmd = 'status';
    else if (a === '--되돌리기') { o.cmd = 'restore'; o.backupDir = next(); if (!o.backupDir) throw new Error('--되돌리기 <백업폴더>'); }
    else if (a === '--대상') {
      const v = next();
      if (!v) throw new Error('--대상 <id1,id2>');
      o.targets = v.split(',').map((x) => x.trim()).filter(Boolean);
      if (!o.targets.length) throw new Error('--대상 <id1,id2>');
    }
    else if (a === '--서버포함') o.includeServer = true;
    else if (a === '--예약확인건너뜀') o.skipSchedulerCheck = true;
    else if (a === '--끄기') { o.cmd = 'disable'; o.id = next(); }
    else if (a === '--켜기') { o.cmd = 'enable'; o.id = next(); }
    else if (a === '--json') o.json = true;
    else throw new Error(`모르는 인자: ${a}`);
  }
  if ((o.targets || o.includeServer) && o.cmd !== 'restore') throw new Error('--대상 · --서버포함은 --되돌리기와 함께 쓴다');
  if (o.skipSchedulerCheck && o.cmd !== 'apply') throw new Error('--예약확인건너뜀은 --실행과 함께 쓴다');
  return o;
}

function run(argv, { env = process.env, catalogPath, stateDir, appTasksDir, now = new Date(), acl = {}, checkScheduledTasksImpl, skipSchedulerCheck = false, platform, writeImpl } = {}) {
  const o = parseArgs(argv);
  const catalog = C.loadCatalog(catalogPath);
  const sd = path.resolve(stateDir || C.defaultStateDir(env));
  const ad = path.resolve(appTasksDir || C.defaultAppTasksDir(env));
  switch (o.cmd) {
    case 'apply': return { cmd: o.cmd, ...runMigration({ catalog, stateDir: sd, appTasksDir: ad, now, acl, checkScheduledTasksImpl, skipSchedulerCheck: skipSchedulerCheck || Boolean(o.skipSchedulerCheck), ...(platform ? { platform } : {}) }) };
    case 'restore': return { cmd: o.cmd, ...restoreBackup({ catalog, stateDir: sd, appTasksDir: ad, backupDir: o.backupDir, targets: o.targets || null, includeServer: Boolean(o.includeServer), now, acl, ...(writeImpl ? { writeImpl } : {}) }) };
    case 'status': return { cmd: o.cmd, ...statusReport({ catalog, stateDir: sd, appTasksDir: ad }) };
    case 'disable': return { cmd: o.cmd, ...setDisabled({ catalog, stateDir: sd, appTasksDir: ad, id: o.id, on: true, now, acl }) };
    case 'enable': return { cmd: o.cmd, ...setDisabled({ catalog, stateDir: sd, appTasksDir: ad, id: o.id, on: false, now, acl }) };
    default: return { cmd: 'preview', items: planMigration({ catalog, stateDir: sd, appTasksDir: ad }).map(({ appFile, canonFile, ...r }) => r) };
  }
}

function print(r, json) {
  if (json) { console.log(JSON.stringify(r, null, 2)); return; }
  if (r.items) {
    for (const x of r.items) console.log(`${x.action.padEnd(16)} ${x.mode.padEnd(15)} ${x.id}`);
    if (r.backupDir) console.log(`백업: ${r.backupDir}`);
    if (r.cmd === 'preview') console.log('미리보기다. 바꾸려면 --실행');
    if (r.items.some((x) => ['missing_source', 'invalid_canonical'].includes(x.action))) console.log('경고: missing_source · invalid_canonical — 앱은 이미 스텁인데 정본이 없거나 비었다. 백업 폴더에서 정본을 되살려야 --실행이 진행된다.');
    if (r.items.some((x) => x.action === 'invalid_app_skill')) console.log('경고: invalid_app_skill — 앱 원본 SKILL.md 본문이 비어 있다. 앱 원본을 복구한 뒤 --실행하라.');
    if (r.reenabled?.length) console.log(`원복 정지 파일(restored)을 지워 Windows 실행기를 켰다: ${r.reenabled.join(', ')}`);
    if (r.stillDisabled?.length) console.log(`경고: 사람이 --끄기로 끈 실행기는 그대로 꺼져 있다: ${r.stillDisabled.join(', ')} (켜려면 --켜기 <id>)`);
    if (r.cmd === 'apply') console.log('다음 단계: powershell -NoProfile -ExecutionPolicy Bypass -File tools\\클로드예약\\예약설치.ps1 -Apply 로 Windows 예약을 등록 · 갱신한다.');
  } else console.log(JSON.stringify(r, null, 2));
  if (r.stillBlockedBy) console.log(`경고: ${r.warning || `아직 ${r.stillBlockedBy} 때문에 멈춰 있다`}`);
  if (r.cmd === 'restore' && r.disabled?.length) {
    console.log(`앱과 겹치지 않게 Windows 실행기를 restored 정지 파일로 껐다: ${r.disabled.join(', ')} (다시 옮기려면 --실행, 예약까지 지우려면 예약설치.ps1 -Remove -Only <id>)`);
  }
  if (r.cmd === 'restore' && r.skippedServer?.length) {
    console.log(`경고: server-stopped 예약은 서버(synk-auto-1)와 겹치지 않게 되살리지 않았다: ${r.skippedServer.join(', ')} (되살리려면 --서버포함 또는 --대상 <id>)`);
  }
}

if (require.main === module) {
  try {
    const argv = process.argv.slice(2);
    const r = run(argv);
    print(r, argv.includes('--json'));
    if (r.items?.some((x) => x.action === 'missing_source' || x.action === 'invalid_canonical')) process.exitCode = 1;
  } catch (e) {
    console.error(`이관 오류${e.code ? `(${e.code})` : ''}: ${e.message}`);
    process.exitCode = 2;
  }
}

module.exports = {
  planMigration, runMigration, restoreBackup, setDisabled, statusReport, parseArgs, run, sharedSuccessors,
  readOptionalBuf, checkScheduledTasks, actionRunsTask, queryWindowsScheduledTasks,
};
