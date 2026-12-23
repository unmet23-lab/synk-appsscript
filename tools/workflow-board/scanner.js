'use strict';
/**
 * SYNK 통합 워크플로우, GitHub 자산, 허깅페이스 모델 읽기 전용 스캐너.
 * AI 호출 없이(비용 0원) PC와 저장소 설정을 읽어 정규화된 계기판 스냅샷 JSON을 반환한다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const catalog = require('./board-catalog.js');
const { 예약등록부읽기 } = require('../예약멈춤.js');
const { 공용작업본 } = require('../lib/공용작업본.js');

const SKIP_DIRS = new Set(['node_modules', '.venv', 'venv', '__pycache__', '.pytest_cache', '.mypy_cache']);
const SCHEDULE_SOURCE_LABELS = Object.freeze({ windows: 'Windows 예약', codex: 'Codex 예약', claude: 'Claude 예약' });

/** 화면 표시용 문자열에서 가운뎃점과 줄표를 걷어내고 공백을 정돈한다. */
function uiText(value, max = 260) {
  let text = String(value ?? '');
  text = text
    .replace(/\s*—\s*/g, ', ')
    .replace(/\s*·\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
  if (max && text.length > max) text = text.slice(0, max - 1).trimEnd() + '…';
  return text;
}

/** 홈 디렉터리와 개인 이메일, 토큰을 화면 표시용 경로/문자열에서 가린다. */
function maskDisplay(value, homeDir = os.homedir()) {
  let text = String(value ?? '');
  if (homeDir && homeDir.length > 3) {
    const escapedWin = homeDir.replace(/\//g, '\\').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escapedPosix = homeDir.replace(/\\/g, '/').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(escapedWin, 'gi'), '~').replace(new RegExp(escapedPosix, 'gi'), '~');
  }
  text = text
    .replace(/\b(https?:\/\/)([^/\s@]+)@/gi, '$1[계정]@')
    .replace(/\b(?:sk-ant-|sk-|ghp_|gho_)[A-Za-z0-9_-]{8,}\b/g, '[비공개키]')
    .replace(/\bhf_[A-Za-z0-9]{20,}\b/g, '[비공개키]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[계정]');
  return text;
}

function safeReadText(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  } catch {
    return null;
  }
}

function safeReadJson(filePath) {
  const txt = safeReadText(filePath);
  if (!txt) return null;
  try {
    return JSON.parse(txt);
  } catch {
    return null;
  }
}

function safeReadDir(dirPath) {
  try {
    return fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return [];
  }
}

function safeStat(targetPath, options) {
  try {
    return fs.statSync(targetPath, options);
  } catch {
    return null;
  }
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '알 수 없음';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatIsoKst(isoOrMs) {
  if (!isoOrMs) return '';
  const t = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  if (!Number.isFinite(t) || t <= 0) return '';
  const d = new Date(t + 9 * 3600 * 1000);
  if (d.getUTCFullYear() < 2000) return '';
  return d.toISOString().slice(0, 16).replace('T', ' ');
}

function linkedModelFile(file, modelRoot) {
  if (!modelRoot) return null;
  try {
    const target = fs.realpathSync(file);
    const relative = path.relative(modelRoot, target);
    if (!path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..' && safeStat(target)?.isFile()) return target;
  } catch { /* 끊긴 링크는 용량에 더하지 않는다. */ }
  return null;
}

function safeLstat(targetPath) {
  try {
    return fs.lstatSync(targetPath);
  } catch {
    return null;
  }
}

// 계기판 서버의 「다시 스캔」은 같은 폴더를 여러 번 잰다. 최근 결과를 200개까지 기억하고,
// 뿌리 폴더와 바로 아래 항목이 그대로일 때만 다시 쓴다. 깊은 곳만 바뀐 경우를 위해 10분이 지나면 새로 잰다.
const MEASURE_CACHE_LIMIT = 200;
const MEASURE_CACHE_TTL_MS = 10 * 60 * 1000;
const measureDirCache = new Map();

/** 뿌리의 수정 시각과 바로 아래 항목의 이름, 수정 시각, 크기로 만든 얕은 지문. 한 단계만 읽어 깊이 걷는 것보다 훨씬 싸다. */
function shallowFingerprint(dirPath, rootStat) {
  const parts = [`${Number(rootStat.mtimeMs)}:${Number(rootStat.size)}`];
  if (rootStat.isDirectory()) {
    const names = safeReadDir(dirPath).map((entry) => entry.name).sort();
    for (const name of names) {
      const st = safeLstat(path.join(dirPath, name));
      parts.push(st ? `${name}\u0000${st.mtimeMs}\u0000${st.size}` : `${name}\u0000?`);
    }
  }
  return parts.join('\u0001');
}

function skipKeyOf(skipSet) {
  if (!skipSet) return 'none';
  if (skipSet === SKIP_DIRS) return 'default';
  return [...skipSet].sort().join(',');
}

/** 폴더 용량과 최근 수정 시각을 빠르게 계산한다. */
function measureDir(dirPath, { maxDepth = 5, maxEntries = 6000, skipSet = SKIP_DIRS, hardlinks, modelRoot, noCache = false } = {}) {
  // 하드링크 중복 제거는 파일 ID가 필요하므로 bigint stat 한 번으로 크기, 시각, ID를 함께 읽는다.
  const statOf = hardlinks ? (p) => safeStat(p, { bigint: true }) : (p) => safeStat(p);
  const rootStat = statOf(dirPath);
  if (!rootStat) return { bytes: 0, files: 0, latestMs: 0, truncated: false };
  // 하드링크 집합은 호출끼리 상태를 나누고, 모델 링크는 대상 파일이 지문 밖에 있어 기억하지 않는다.
  if (hardlinks || modelRoot || noCache === true) {
    return measureFresh(dirPath, rootStat, { maxDepth, maxEntries, skipSet, hardlinks, modelRoot, statOf });
  }
  const key = `${dirPath}|${maxDepth}|${maxEntries}|${skipKeyOf(skipSet)}`;
  const fingerprint = shallowFingerprint(dirPath, rootStat);
  const hit = measureDirCache.get(key);
  if (hit && hit.fingerprint === fingerprint && Date.now() - hit.at < MEASURE_CACHE_TTL_MS) {
    measureDirCache.delete(key);
    measureDirCache.set(key, hit);
    return { ...hit.result };
  }
  const result = measureFresh(dirPath, rootStat, { maxDepth, maxEntries, skipSet, statOf });
  measureDirCache.delete(key);
  measureDirCache.set(key, { fingerprint, at: Date.now(), result: { ...result } });
  while (measureDirCache.size > MEASURE_CACHE_LIMIT) measureDirCache.delete(measureDirCache.keys().next().value);
  return result;
}

function measureFresh(dirPath, rootStat, { maxDepth, maxEntries, skipSet, hardlinks, modelRoot, statOf }) {
  let bytes = 0;
  let files = 0;
  let sharedBytes = 0;
  let latestMs = Number(rootStat.mtimeMs);
  let visited = 0;
  let truncated = false;

  // 같은 NTFS 파일을 두 프로그램이 다른 경로로 읽어도 디스크 용량은 한 번만 더한다.
  function countFile(st) {
    const size = Number(st.size);
    files++;
    latestMs = Math.max(latestMs, Number(st.mtimeMs));
    // Windows 파일 ID는 안전한 정수 범위를 넘을 수 있어 bigint 그대로 열쇠를 만든다.
    if (hardlinks && st.ino) {
      const key = `${st.dev}:${st.ino}`;
      if (hardlinks.has(key)) {
        sharedBytes += size;
        return;
      }
      hardlinks.add(key);
    }
    bytes += size;
  }
  if (rootStat.isFile()) {
    countFile(rootStat);
    return { bytes, files, latestMs, truncated, sharedBytes };
  }

  const stack = [{ dir: dirPath, depth: 0 }];
  while (stack.length) {
    const { dir, depth } = stack.pop();
    const entries = safeReadDir(dir);
    for (const entry of entries) {
      visited += 1;
      if (visited > maxEntries) {
        truncated = true;
        break;
      }
      if (skipSet && skipSet.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        const target = linkedModelFile(full, modelRoot);
        const st = target && statOf(target);
        if (st?.isFile()) countFile(st);
        continue;
      }
      if (entry.isDirectory()) {
        if (depth < maxDepth) stack.push({ dir: full, depth: depth + 1 });
      } else if (entry.isFile()) {
        const st = statOf(full);
        if (st) countFile(st);
      }
    }
    if (truncated) break;
  }
  return { bytes, files, latestMs, truncated, sharedBytes };
}

function readGitOrigin(repoDir) {
  const cfg = safeReadText(path.join(repoDir, '.git', 'config'));
  if (!cfg) return '';
  const m = cfg.match(/\[remote\s+"origin"\][\s\S]*?url\s*=\s*([^\r\n]+)/i) || cfg.match(/url\s*=\s*([^\r\n]+)/i);
  if (!m) return '';
  let url = m[1].trim();
  const ssh = url.match(/^git@github\.com:(.+?)(?:\.git)?$/i);
  if (ssh) return `https://github.com/${ssh[1]}`;
  return url.replace(/\.git$/i, '');
}

/** 마크다운 특정 ## 섹션 아래 표를 파싱한다. */
function parseMarkdownTablesBySection(mdText) {
  const sections = {};
  if (!mdText) return sections;
  const lines = mdText.split(/\r?\n/);
  let currentHeading = '';
  let inTable = false;
  let headers = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const hMatch = line.match(/^#{2,3}\s+(.+)$/);
    if (hMatch) {
      currentHeading = hMatch[1].trim();
      if (!sections[currentHeading]) sections[currentHeading] = [];
      inTable = false;
      headers = [];
      continue;
    }
    if (!currentHeading) continue;
    if (line.startsWith('|') && line.endsWith('|')) {
      const cells = line.slice(1, -1).split('|').map((c) => c.trim());
      if (cells.every((c) => /^:?-+:?$/.test(c.replace(/\s/g, '')))) {
        inTable = true;
        continue;
      }
      if (!inTable && headers.length === 0) {
        headers = cells;
        continue;
      }
      if (inTable && headers.length > 0) {
        const row = {};
        headers.forEach((h, idx) => {
          row[h] = (cells[idx] || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/`/g, '');
        });
        sections[currentHeading].push(row);
      }
    } else {
      inTable = false;
      headers = [];
    }
  }
  return sections;
}

function parseSkillFrontmatter(mdText) {
  if (!mdText) return {};
  const m = mdText.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const out = {};
  const lines = m[1].split(/\r?\n/);
  let currentKey = '';
  for (const line of lines) {
    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (kv) {
      currentKey = kv[1];
      let val = kv[2].trim();
      if (val === '>-' || val === '|') val = '';
      out[currentKey] = val.replace(/^['"]|['"]$/g, '');
    } else if (currentKey && /^\s+/.test(line)) {
      out[currentKey] = `${out[currentKey]} ${line.trim()}`.trim();
    }
  }
  return out;
}

function parseSimpleToml(text) {
  const out = {};
  if (!text) return out;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([a-zA-Z0-9_.-]+)\s*=\s*(.+)$/);
    if (!m) continue;
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    } else if (val === 'true') val = true;
    else if (val === 'false') val = false;
    out[m[1]] = val;
  }
  return out;
}

// 파일 기반 구버전은 실행기가 없어도 읽을 수 있으므로, 해석하지 못하는 주기로 가동을 단정하지 않는다.
function hasCodexRecurrence(value) {
  if (typeof value !== 'string' || /[^A-Za-z0-9:;=,+-]/.test(value)) return false;
  const fields = new Map();
  const ranges = { BYSECOND: [0, 60], BYMINUTE: [0, 59], BYHOUR: [0, 23], BYMONTH: [1, 12],
    BYMONTHDAY: [-31, 31], BYWEEKNO: [-53, 53], BYYEARDAY: [-366, 366], BYSETPOS: [-366, 366] };
  const weekday = /^(MO|TU|WE|TH|FR|SA|SU)$/;
  for (const part of value.replace(/^RRULE:/i, '').toUpperCase().split(';')) {
    const match = /^([A-Z]+)=([A-Z0-9+,-]+)$/.exec(part);
    if (!match || fields.has(match[1])) return false;
    const [, key, val] = match;
    fields.set(key, val);
    if (key === 'FREQ') {
      if (!/^(SECONDLY|MINUTELY|HOURLY|DAILY|WEEKLY|MONTHLY|YEARLY)$/.test(val)) return false;
    } else if (key === 'INTERVAL' || key === 'COUNT') {
      if (!/^\d+$/.test(val) || Number(val) < 1 || Number(val) > 2147483647) return false;
    } else if (key === 'WKST') {
      if (!weekday.test(val)) return false;
    } else if (key === 'BYDAY') {
      if (!val.split(',').every((day) => weekday.test(day) ||
        (/^[+-]?\d{1,2}(MO|TU|WE|TH|FR|SA|SU)$/.test(day) && +day.slice(0, -2) !== 0 && Math.abs(+day.slice(0, -2)) <= 53))) return false;
    } else if (key === 'UNTIL') {
      const date = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)Z?)?$/.exec(val);
      if (!date) return false;
      const iso = date[1] + '-' + date[2] + '-' + date[3] + 'T' + (date[4] || '00') + ':' + (date[5] || '00') + ':' + (date[6] || '00') + 'Z';
      if (!Number.isFinite(Date.parse(iso)) || new Date(iso).toISOString().slice(0, 19) !== iso.slice(0, 19)) return false;
    } else if (Object.hasOwn(ranges, key)) {
      const [min, max] = ranges[key];
      if (!val.split(',').every((v) => /^[+-]?\d+$/.test(v) && +v >= min && +v <= max && (min >= 0 || +v !== 0))) return false;
    } else return false;
  }
  const frequency = fields.get('FREQ');
  if (!frequency || (fields.has('COUNT') && fields.has('UNTIL'))) return false;
  if (fields.has('BYWEEKNO') && frequency !== 'YEARLY') return false;
  if (fields.has('BYYEARDAY') && ['DAILY', 'WEEKLY', 'MONTHLY'].includes(frequency)) return false;
  if (fields.has('BYMONTHDAY') && frequency === 'WEEKLY') return false;
  if (/\d/.test(fields.get('BYDAY') || '') && (!['MONTHLY', 'YEARLY'].includes(frequency) || fields.has('BYWEEKNO'))) return false;
  return !fields.has('BYSETPOS') || [...fields.keys()].some(key => key.startsWith('BY') && key !== 'BYSETPOS');
}

function checkedScheduleRegistry(items, fileIds = false) {
  const ids = new Set();
  for (const row of items) {
    if (typeof row?.id !== 'string' || !row.id || ids.has(row.id)) return { state: 'unavailable', items: [] };
    if (fileIds && (row.id === '.' || row.id === '..' || /[\\/:\x00]/.test(row.id))) return { state: 'unavailable', items: [] };
    ids.add(row.id);
  }
  return { state: 'read', items };
}

/** 설치 앱의 DB가 있으면 그 목록만 쓴다. DB가 없는 예전 파일 기반 설치에서는 TOML을 읽는다. */
function readCodexAutomations(codexHome, homeDir) {
  const dbPath = path.join(codexHome, 'sqlite', 'codex.db');
  let db;
  try {
    if (fs.statSync(dbPath, { throwIfNoEntry: false })) {
      const { DatabaseSync } = require('node:sqlite');
      db = new DatabaseSync(dbPath, { readOnly: true });
      const rows = db.prepare('SELECT id, name, status, rrule, last_run_at, next_run_at FROM automations ORDER BY id').all();
      return checkedScheduleRegistry(rows.map((row) => ({ ...row, source: 'Codex 앱 예약 등록부' })));
    }
    const dir = path.join(codexHome, 'automations');
    if (!fs.statSync(dir, { throwIfNoEntry: false })) return { state: 'absent', items: [] };
    const rows = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const file = path.join(dir, entry.name, 'automation.toml');
      if (!fs.statSync(file, { throwIfNoEntry: false })) continue;
      const row = parseSimpleToml(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      // 구버전의 중지된 heartbeat는 주기를 저장하지 않아도 ID와 종류로 확인된다.
      const pausedHeartbeat = row.status === 'PAUSED' && row.kind === 'heartbeat' && row.id === entry.name && !row.rrule;
      if (typeof row.name !== 'string' || !row.name.trim() || (row.id !== undefined && row.id !== entry.name) ||
          !['ACTIVE', 'PAUSED'].includes(row.status) || !(hasCodexRecurrence(row.rrule) || pausedHeartbeat)) return { state: 'unavailable', items: [] };
      const label = path.relative(path.join(homeDir, '.codex'), codexHome) ? 'CODEX_HOME' : '~/.codex';
      rows.push({ ...row, id: row.id || entry.name, source: `${label}/automations/${entry.name}/automation.toml` });
    }
    return checkedScheduleRegistry(rows);
  } catch {
    return { state: 'unavailable', items: [] };
  } finally { db?.close(); }
}

/** 실제 등록 위치를 따른다. 예약·스킬 폴더 밖의 파일은 텍스트나 개인 경로를 계기판에 싣지 않는다. */
function readRegisteredSkill(task, configDir, repoRoot) {
  const defaultFile = path.join(configDir, 'scheduled-tasks', task.id, 'SKILL.md');
  const file = task.filePath || defaultFile;
  const generic = { codePath: 'Claude 앱에 등록한 사용자 지정 지시문', metadata: {}, missing: false };
  if (typeof file !== 'string' || !path.isAbsolute(file) || /^[/\\]{2}/.test(file)) return generic;
  const trusted = [
    [configDir, 'scheduled-tasks', 'Claude 설정/scheduled-tasks'],
    [configDir, 'skills', 'Claude 설정/skills'],
    [repoRoot, path.join('.claude', 'skills'), '저장소/.claude/skills'],
  ];
  const within = (dir, target) => {
    const rel = path.relative(dir, target);
    return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
  };
  const isFile = safeStat(file)?.isFile() === true;
  for (const [base, suffix, label] of trusted) {
    const dir = path.join(base, suffix);
    if (!within(dir, file) || path.basename(file).toLowerCase() !== 'skill.md') continue;
    const codePath = `${label}/${path.relative(dir, file).split(path.sep).join('/')}`;
    if (!isFile) return { codePath, metadata: {}, missing: true };
    try {
      const target = fs.realpathSync(file);
      const expectedDir = path.join(fs.realpathSync(base), suffix);
      if (within(expectedDir, target) && path.basename(target).toLowerCase() === 'skill.md') {
        return { codePath, metadata: parseSkillFrontmatter(safeReadText(target)), missing: false };
      }
    } catch { /* 확인할 수 없는 대상은 내용을 읽지 않는다. */ }
    break;
  }
  return { ...generic, missing: !isFile };
}

function makeWorkflowItem(raw, homeDir) {
  const exp = catalog.inferWorkflowExplanation(raw);
  const stageObj = catalog.STAGES.find((s) => s.id === (raw.stage || exp.stage)) || catalog.STAGES[4];
  const actorObj = catalog.ACTORS[raw.actor] || catalog.ACTORS.windows;
  return {
    id: raw.id,
    name: uiText(raw.name, 100),
    actor: actorObj.id,
    actorLabel: actorObj.name,
    stage: stageObj.id,
    stageLabel: stageObj.name,
    status: raw.status || 'active',
    statusLabel: raw.statusLabel || ({
      active: '가동 중',
      running: '실행 중',
      paused: '꺼짐',
      attention: '확인 필요',
      one_off: '1회성 완료',
    }[raw.status || 'active'] || '가동 중'),
    schedule: uiText(raw.schedule || '상시 또는 이벤트 구동', 90),
    model: uiText(raw.model || 'AI 없음 (규칙 스크립트)', 60),
    lastRun: raw.lastRun || '',
    lastResult: uiText(raw.lastResult || '', 80),
    codePath: uiText(maskDisplay(raw.codePath || '', homeDir), 180),
    shortRole: uiText(raw.shortRole || exp.shortRole, 130),
    description: uiText(raw.description || raw.shortRole || exp.shortRole, 280),
    whyNeeded: uiText(exp.whyNeeded, 240),
    founderTip: uiText(exp.founderTip, 240),
    isOneOff: Boolean(raw.isOneOff),
    sourceTag: uiText(raw.sourceTag || '', 40),
  };
}

// 이전 예약 이름과 문서 표제도 계속 읽는다.
const LEGACY_RESEARCH_NAME = 'Argon';
const WINDOWS_TASK_PATTERN = `SYNK|synk|Hermes|hermes|${LEGACY_RESEARCH_NAME}|CLI Auto`;

/**
 * 작업 스케줄러 COM(Schedule.Service)으로 직접 읽는다. Get-ScheduledTask와 Get-ScheduledTaskInfo를 작업마다 부르는 것보다
 * 이 PC에서 약 2.4배 빠르다(41개 기준 1.45초 → 0.6초, 결과 동일). \Microsoft 시스템 폴더는 건너뛴다.
 * 결과 코드는 COM이 부호 있는 32비트로 주므로 부호 없는 값으로 바꿔 Get-ScheduledTaskInfo와 같게 맞춘다.
 */
const WINDOWS_TASKS_COM_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
  '$svc = New-Object -ComObject Schedule.Service',
  '$svc.Connect()',
  "$stateNames = @{ 1 = 'Disabled'; 2 = 'Queued'; 3 = 'Ready'; 4 = 'Running' }",
  '$out = New-Object System.Collections.Generic.List[object]',
  '$folders = New-Object System.Collections.Generic.Queue[object]',
  "$folders.Enqueue($svc.GetFolder('\\'))",
  'while ($folders.Count -gt 0) {',
  '  $folder = $folders.Dequeue()',
  '  try { $tasks = @($folder.GetTasks(1)) } catch { $tasks = @() }',
  '  foreach ($t in $tasks) {',
  `    if ($t.Name -notmatch '${WINDOWS_TASK_PATTERN}') { continue }`,
  '    try {',
  "      $state = if (-not $t.Enabled) { 'Disabled' } else { $stateNames[[int]$t.State] }",
  "      if (-not $state) { $state = 'Unknown' }",
  '      $lr = $t.LastRunTime; $nr = $t.NextRunTime',
  "      $lastRun = if ($lr -and $lr.Year -gt 2000) { [DateTime]::SpecifyKind([datetime]$lr, [DateTimeKind]::Local).ToString('o') } else { '' }",
  "      $nextRun = if ($nr -and $nr.Year -gt 2000) { [DateTime]::SpecifyKind([datetime]$nr, [DateTimeKind]::Local).ToString('o') } else { '' }",
  '      $code = [uint32][BitConverter]::ToUInt32([BitConverter]::GetBytes([int]$t.LastTaskResult), 0)',
  "      $acts = foreach ($a in @($t.Definition.Actions)) { if ($a.Type -eq 0) { ($a.Path + ' ' + $a.Arguments).Trim() } }",
  "      $out.Add([PSCustomObject]@{ name = $t.Name; state = $state; lastRun = $lastRun; nextRun = $nextRun; lastResult = $code; action = (@($acts) -join '; ') })",
  '    } catch { }',
  '  }',
  '  try { $subs = @($folder.GetFolders(0)) } catch { $subs = @() }',
  "  foreach ($sub in $subs) { if ($sub.Path -ne '\\Microsoft') { $folders.Enqueue($sub) } }",
  '}',
  "if ($out.Count -eq 0) { '[]' } else { ConvertTo-Json -InputObject @($out.ToArray()) -Depth 3 -Compress }",
].join('\n');

function runTaskQuery(script) {
  const res = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 8000,
    maxBuffer: 4 * 1024 * 1024,
  });
  if (res.status !== 0 || !res.stdout) return null;
  try {
    const parsed = JSON.parse(res.stdout.trim() || '[]');
    const list = Array.isArray(parsed) ? parsed : [parsed];
    return { available: true, items: list.filter((x) => x && x.name) };
  } catch {
    return null;
  }
}

/** Windows 작업 스케줄러 조회. COM 조회가 실패하면 예전 Get-ScheduledTask 방식으로 한 번 더 읽는다. */
function queryWindowsTasks() {
  if (process.platform !== 'win32') return { available: false, items: [] };
  return runTaskQuery(WINDOWS_TASKS_COM_SCRIPT) || queryWindowsTasksLegacy();
}

function queryWindowsTasksLegacy() {
  const ps = [
    "$ErrorActionPreference='Stop'",
    `$tasks = @(Get-ScheduledTask | Where-Object { $_.TaskName -match '${WINDOWS_TASK_PATTERN}' })`,
    "$details = @{}",
    "$tasks | Get-ScheduledTaskInfo | ForEach-Object { $details[$_.TaskPath + $_.TaskName] = $_ }",
    "$out = foreach ($t in $tasks) {",
    "  $info = $details[$t.TaskPath + $t.TaskName]",
    "  if ($null -eq $info) { throw 'Incomplete scheduled task information' }",
    "  $act = ($t.Actions | ForEach-Object { ($_.Execute + ' ' + $_.Arguments).Trim() }) -join '; '",
    "  [PSCustomObject]@{",
    "    name = $t.TaskName",
    "    state = [string]$t.State",
    "    lastRun = if ($info.LastRunTime -and $info.LastRunTime.Year -gt 2000) { $info.LastRunTime.ToString('o') } else { '' }",
    "    nextRun = if ($info.NextRunTime -and $info.NextRunTime.Year -gt 2000) { $info.NextRunTime.ToString('o') } else { '' }",
    "    lastResult = $info.LastTaskResult",
    "    action = $act",
    "  }",
    "}",
    "[Console]::OutputEncoding = [Text.Encoding]::UTF8",
    "ConvertTo-Json -InputObject @($out) -Depth 3 -Compress",
  ].join('\n');
  return runTaskQuery(ps) || { available: false, items: [] };
}

// 코드 참조 색인은 tools 폴더 수백 개 파일을 읽어 만든다. 같은 저장소면 60초 동안, 읽는 폴더들의 수정 시각이 그대로일 때 다시 쓴다.
const CODE_INDEX_TTL_MS = 60 * 1000;
const CODE_INDEX_CACHE_LIMIT = 4;
const codeIndexCache = new Map();
const CODE_WORD_RUN = /[a-z0-9_.\-\/]+/g;
const CODE_WORD_ONLY = /^[a-z0-9_.\-\/]+$/;

/** 색인이 읽는 폴더(저장소 tools와 그 바로 아래 폴더, LoRA tools)의 수정 시각 지문 */
function codeIndexFingerprint(repoTools, loraTools) {
  const parts = [];
  for (const dir of [repoTools, loraTools]) {
    const st = safeStat(dir);
    parts.push(`${dir}:${st ? st.mtimeMs : '-'}`);
  }
  for (const entry of safeReadDir(repoTools)) {
    if (!entry.isDirectory() || SKIP_DIRS.has(entry.name)) continue;
    const st = safeStat(path.join(repoTools, entry.name));
    parts.push(`${entry.name}:${st ? st.mtimeMs : '-'}`);
  }
  return parts.join('|');
}

/** 코드에서 외부 도구나 모델 이름을 참조하는지 빠르게 인덱스 생성 */
function buildCodeReferenceIndex(repoRoot, loraRoot, { noCache } = {}) {
  const repoTools = path.join(repoRoot, 'tools');
  const loraTools = path.join(loraRoot, 'tools');
  if (noCache === true) return buildCodeReferenceIndexFresh(repoTools, loraTools);
  const key = `${path.resolve(repoRoot)}|${path.resolve(loraRoot)}`;
  const fingerprint = codeIndexFingerprint(repoTools, loraTools);
  const hit = codeIndexCache.get(key);
  if (hit && hit.fingerprint === fingerprint && Date.now() - hit.at < CODE_INDEX_TTL_MS) return hit.isReferenced;
  const isReferenced = buildCodeReferenceIndexFresh(repoTools, loraTools);
  codeIndexCache.delete(key);
  codeIndexCache.set(key, { fingerprint, at: Date.now(), isReferenced });
  while (codeIndexCache.size > CODE_INDEX_CACHE_LIMIT) codeIndexCache.delete(codeIndexCache.keys().next().value);
  return isReferenced;
}

function buildCodeReferenceIndexFresh(repoTools, loraTools) {
  const corpusParts = [];
  for (const dir of [repoTools, loraTools]) {
    for (const entry of safeReadDir(dir)) {
      if (entry.isFile() && /\.(js|mjs|cjs|py|json|md)$/i.test(entry.name)) {
        const txt = safeReadText(path.join(dir, entry.name));
        if (txt) corpusParts.push(txt.slice(0, 40000));
      } else if (entry.isDirectory() && !SKIP_DIRS.has(entry.name) && dir === repoTools) {
        for (const sub of safeReadDir(path.join(dir, entry.name))) {
          if (sub.isFile() && /\.(js|mjs|cjs|py|json)$/i.test(sub.name)) {
            const txt = safeReadText(path.join(dir, entry.name, sub.name));
            if (txt) corpusParts.push(txt.slice(0, 20000));
          }
        }
      }
    }
  }
  const corpus = corpusParts.join('\n').toLowerCase();
  // 영문 소문자, 숫자, _ . - / 로만 된 이름은 본문에서 그 글자들이 이어진 낱말 안에서만 나타날 수 있다.
  // 그래서 본문(이 PC 약 1,100만 자) 대신 서로 다른 낱말만 모은 사전(약 100만 자)에서 찾아도 결과가 같고 몇 배 빠르다.
  // 그 밖의 글자가 든 이름은 본문 전체에서 찾는다. 한 번 찾은 이름은 기억해 같은 색인으로 다시 스캔할 때 바로 답한다.
  const words = [...new Set(corpus.match(CODE_WORD_RUN) || [])].join('\n');
  const memo = new Map();
  const found = (t) => {
    let hit = memo.get(t);
    if (hit === undefined) {
      hit = CODE_WORD_ONLY.test(t) ? words.includes(t) : corpus.includes(t);
      memo.set(t, hit);
    }
    return hit;
  };
  return (tokens) => tokens.some((token) => {
    const t = String(token || '').toLowerCase();
    return t.length >= 3 && found(t);
  });
}

/** 1. RSI 건강 스냅샷 읽기 */
function scanRsiSnapshot(repoRoot, rsiDir) {
  const snapDir = path.join(rsiDir, 'snapshots');
  const files = safeReadDir(snapDir)
    .filter((d) => d.isFile() && /^\d{4}-\d{2}-\d{2}\.json$/.test(d.name))
    .map((d) => d.name)
    .sort();

  const latestFile = files[files.length - 1] || null;
  const data = latestFile ? safeReadJson(path.join(snapDir, latestFile)) : null;
  const hasHealthTool = fs.existsSync(path.join(repoRoot, 'tools', '시스템건강.js'));
  const hasSelfImproveJob = fs.existsSync(path.join(repoRoot, 'tools', '크레딧작업', '자기개선.js'));

  if (!data) {
    return {
      connected: false,
      hasHealthTool,
      hasSelfImproveJob,
      snapshotDate: null,
      snapshotCount: files.length,
      summaryText: '다른 세션이 만들고 있는 RSI 시스템 계기판이 첫 스냅샷을 저장하면 여기에 자동 연결됩니다.',
      metrics: null,
    };
  }

  return {
    connected: true,
    hasHealthTool,
    hasSelfImproveJob,
    snapshotDate: data.기준날 || latestFile.replace('.json', ''),
    snapshotCount: files.length,
    summaryText: `기준일 ${data.기준날 || latestFile.replace('.json', '')} 기준 마감, 완성도, 속도 지표를 연동해 표시 중입니다.`,
    metrics: {
      bloatedDocs: data.지침?.비만문서 || [],
      staleOldCount: (data.지침?.낡은곳?.물러남수 || 0) + (data.지침?.낡은곳?.사라짐수 || 0),
      expiredClauses: (data.지침?.만료문구 || []).length,
      firstPassRate: data.완성도?.평균첫판통과율 ?? null,
      totalSkips: data.완성도?.전체넘김 ?? null,
      tasteHitRate: data.고르심?.전체적중률 ?? null,
      collectionIssues: data.수집?.문제수 ?? 0,
      repeatedReviews: data.속도?.검수반복?.사슬2회이상 ?? 0,
      autoFixCandidates: (data.후보?.자동고침 || []).length,
      redesignCandidates: (data.후보?.재설계 || []).slice(0, 5),
    },
  };
}

/** 2~10. 전체 워크플로우 통합 스캔 */
function scanWorkflows(opts) {
  const { repoRoot, homeDir, localAppData, hermesHome, winTasksResult, codexRegistry, claudeRegistry, claudeConfigDir, scheduleSources, collectDir } = opts;
  const gateDocPath = path.join(repoRoot, 'docs', '_ops', '관문_자동화.md');
  const gateMd = safeReadText(gateDocPath) || '';
  const tables = parseMarkdownTablesBySection(gateMd);

  const items = [];
  for (const [key, source] of Object.entries(SCHEDULE_SOURCE_LABELS)) {
    if (scheduleSources[key] !== 'unavailable') continue;
    const actor = key === 'codex' ? 'gpt' : key;
    items.push(makeWorkflowItem({
      id: `source:${actor}-schedules`, name: `${source} 목록 조회`, actor, stage: 'ops',
      status: 'attention', statusLabel: '예약 목록 확인 필요', schedule: '계기판 새로고침 시',
      description: `${source} 등록부를 읽지 못해 이 PC의 예약 수와 실행 상태를 확인할 수 없습니다.`,
      sourceTag: source,
    }, homeDir));
  }

  // A. Windows 예약 작업
  const winTable = new Map();
  for (const row of tables['Windows 예약 작업'] || []) {
    if (row['작업']) winTable.set(row['작업'].trim(), row);
  }
  const winRuntime = winTasksResult?.items || [];
  for (const wt of winRuntime) {
    const docRow = winTable.get(wt.name) || {};
    const isDisabled = wt.state === 'Disabled';
    const isRunning = wt.state === 'Running';
    const overlapSkipped = wt.lastResult === 2147946720;
    const badResult = !isRunning && !overlapSkipped && wt.lastResult != null && wt.lastResult !== 0 && wt.lastResult !== 267009 && wt.lastResult !== 267011;
    const status = isDisabled ? 'paused' : isRunning ? 'running' : badResult ? 'attention' : 'active';
    const statusLabel = isDisabled ? '꺼짐' : isRunning ? '실행 중' : badResult ? '확인 필요' : '가동 중';
    const isAi = /알림 해결|알림 고침|팁 적용안|서울 하루|의뢰 확인|공모 자격|공모 지도/.test(wt.name);
    const resultText = isRunning
      ? '현재 실행 중'
      : overlapSkipped
        ? '직전 실행 중 겹침 건너뜀 (정상)'
        : wt.lastRun
          ? (wt.lastResult === 267014 ? '지난 실행이 완료되기 전에 중단됨' : badResult ? `오류 코드 ${wt.lastResult}` : '정상 실행')
          : '실행 기록 대기';
    items.push(makeWorkflowItem({
      id: `win:${wt.name}`,
      name: wt.name,
      actor: /알림 해결|알림 고침/.test(wt.name) ? 'rsi' : 'windows',
      status,
      statusLabel,
      schedule: docRow['주기'] || 'Windows 예약 주기',
      model: isAi ? 'Claude / Gemini 혼합' : 'AI 없음 (스크립트)',
      lastRun: formatIsoKst(wt.lastRun),
      lastResult: resultText,
      codePath: docRow['코드 위치'] || wt.action || 'Windows 작업 스케줄러',
      description: docRow['하는 일'] || wt.action || 'Windows 작업 스케줄러에 등록된 자동화 작업',
      sourceTag: 'Windows 예약',
    }, homeDir));
  }

  // B. 헤르메스 예약만 집계한다. 플러그인 설치 폴더는 게이트웨이 종료 후에도 남는다.
  const hermesCron = safeReadJson(path.join(hermesHome, 'cron', 'jobs.json'));
  const hermesJobs = Array.isArray(hermesCron?.jobs) ? hermesCron.jobs : [];
  for (const job of hermesJobs) {
    const enabled = job.enabled !== false && job.state !== 'paused';
    const fail = (job.failure_streak || 0) > 0 || (job.last_status && job.last_status !== 'ok');
    items.push(makeWorkflowItem({
      id: `hermes:${job.id || job.name}`,
      name: job.name || '헤르메스 작업',
      actor: 'hermes',
      stage: 'ops',
      status: !enabled ? 'paused' : fail ? 'attention' : 'active',
      statusLabel: !enabled ? '꺼짐' : fail ? '확인 필요' : '가동 중',
      schedule: job.schedule_display || job.schedule?.display || '주기 실행',
      model: job.no_agent ? 'AI 없음 (5분 감시)' : (job.model || 'Claude API'),
      lastRun: formatIsoKst(job.last_run_at),
      lastResult: job.last_status === 'ok' ? `정상 (누적 ${job.repeat?.completed || 0}회)` : (job.last_error || '상태 확인 필요'),
      codePath: job.script ? `tools/hermes-synk (${job.script})` : 'AppData/Local/hermes/cron/jobs.json',
      description: 'SYNK 맡긴 작업, PC 백업, 게이트웨이 복구, 운영 사본, SNS 상태를 5분마다 점검하고 아침 9시에 요약 보고합니다.',
      sourceTag: '헤르메스 크론',
    }, homeDir));
  }

  // C. GPT / Codex (automations + 관문표 + 통로)
  const codexDocRows = tables['Codex 앱 예약 작업'] || [];
  for (const row of codexRegistry.items) {
    const doc = codexDocRows.find((r) => r['예약'] === row.name);
    const isOneOff = /(?:^|[;:\s])COUNT=1(?:[;\s]|$)/i.test(row.rrule || '');
    const state = String(row.status).toUpperCase();
    const status = state === 'ACTIVE' ? (isOneOff ? 'one_off' : 'active') : state === 'PAUSED' ? 'paused' : 'attention';
    const nextRun = formatIsoKst(row.next_run_at);
    items.push(makeWorkflowItem({
      id: `codex-auto:${row.id}`,
      name: row.name || row.id,
      actor: 'gpt',
      status,
      statusLabel: status === 'one_off' ? '1회성 예약' : undefined,
      isOneOff,
      schedule: isOneOff ? (nextRun ? `${nextRun} 1회` : '지정 일시 1회 실행') : (row.rrule || doc?.['언제'] || 'Codex 예약'),
      model: 'GPT / Codex CLI',
      codePath: row.source,
      lastRun: formatIsoKst(row.last_run_at),
      description: doc?.['하는 일·끄는 때'] || 'Codex 앱에 등록된 예약 작업입니다.',
      sourceTag: 'Codex 앱',
    }, homeDir));
  }

  // D. Claude (scheduled-tasks + hooks + 크레딧 작업)
  const claudeDocMap = new Map();
  for (const row of tables['Claude 앱 예약 작업'] || []) {
    const label = row['예약'] || '';
    const idMatch = label.match(/([a-z0-9-]+)$/i);
    if (idMatch) claudeDocMap.set(idMatch[1], row);
    claudeDocMap.set(label, row);
  }
  for (const task of claudeRegistry.items) {
    const id = task.id;
    const skill = readRegisteredSkill(task, claudeConfigDir, repoRoot);
    const fm = skill.metadata;
    const docMatch = claudeDocMap.get(id);
    const desc = fm.description || docMatch?.['하는 일'] || '';
    const fireAt = formatIsoKst(task.fireAt);
    const isOneOff = !task.cronExpression && Boolean(fireAt);
    const paused = claudeRegistry.꺼짐 || task.enabled === false;
    const missing = skill.missing;
    const stateUnknown = task.enabled !== true || (!isOneOff && !task.cronExpression);
    const status = paused ? 'paused' : (missing || stateUnknown) ? 'attention' : isOneOff ? 'one_off' : 'active';
    items.push(makeWorkflowItem({
      id: `claude-sched:${id}`,
      name: task.displayName || docMatch?.['예약'] || id,
      actor: id === 'synk-weekly-audit' ? 'rsi' : 'claude',
      status,
      statusLabel: status === 'one_off' ? '1회성 예약' : undefined,
      schedule: isOneOff ? `${fireAt} 1회` : task.cronExpression || '일정 확인 필요',
      lastRun: formatIsoKst(task.lastRunAt),
      lastResult: status === 'attention' && missing ? '지시문 파일을 찾을 수 없음' : '',
      model: fm.model || 'Claude 앱 설정',
      codePath: skill.codePath,
      description: desc || 'Claude 앱 예약 실행 지침',
      isOneOff,
      sourceTag: 'Claude 예약',
    }, homeDir));
  }
  // Claude Hooks (~/.claude/settings.json)
  const claudeSettings = safeReadJson(path.join(homeDir, '.claude', 'settings.json'));
  const hookDocRows = tables['Claude Code 훅 — `~/.claude/settings.json`'] || [];
  const hookEvents = Object.keys(claudeSettings?.hooks || {});
  const hookCommands = Object.values(claudeSettings?.hooks || {}).flatMap(groups =>
    Array.isArray(groups) ? groups.flatMap(group => Array.isArray(group?.hooks)
      ? group.hooks.map(h => typeof h?.command === 'string' ? h.command.replace(/\\/g, '/') : '') : []) : []);
  if (hookEvents.length > 0) {
    for (const row of hookDocRows) {
      const name = (row['훅'] || '').trim();
      if (!name) continue;
      // 문서의 운영 메모나 종료된 기능이 실제 훅 하나 때문에 전부 켜진 것으로 보이지 않도록 한다.
      const files = Array.from(name.matchAll(/([\w가-힣-]+\.(?:c?js|mjs|exe))\b/gi), m => m[1]);
      const enabled = files.some(file => hookCommands.some(cmd => cmd.split(/[\s"'/]+/).includes(file)));
      if (!files.length) continue;
      items.push(makeWorkflowItem({
        id: `claude-hook:${name}`,
        name,
        actor: /현장 지식|지금 상태|압축 뒤/.test(name) ? 'rsi' : 'claude',
        stage: 'rsi',
        status: enabled ? 'active' : 'paused',
        schedule: row['언제'] || '세션 이벤트 발생 시',
        model: 'AI 없음 (자동 훅)',
        codePath: '~/.claude/settings.json',
        description: row['하는 일·끄기'] || '',
        sourceTag: 'Claude 훅',
      }, homeDir));
    }
  }

  // E. Gemini / 카본 / Antigravity (예비 서버 자동 조사)
  const argonDir = path.join(repoRoot, 'tools', 'argon-schedules');
  const argonPaused = safeReadJson(path.join(argonDir, 'configuration', 'paused.json')) || {};
  const argonDocRows = tables['회사 서버 예약 — 예비 서버 자동 조사(systemd)'] || tables[`회사 서버 예약 — ${LEGACY_RESEARCH_NAME} 조사(systemd)`] || [];
  const argonDocMap = new Map(argonDocRows.map((r) => [(r['역할'] || '').trim(), r]));

  for (const entry of safeReadDir(path.join(argonDir, 'production-units'))) {
    if (!entry.isFile() || !entry.name.endsWith('.timer')) continue;
    const role = entry.name.replace(/^synk-argon-ultra-/, '').replace(/\.timer$/, '');
    const timerTxt = safeReadText(path.join(argonDir, 'production-units', entry.name)) || '';
    const cal = (timerTxt.match(/OnCalendar=(.+)/) || [])[1] || '';
    const isPaused = Boolean(argonPaused[role]);
    const docRow = argonDocMap.get(role) || {};
    items.push(makeWorkflowItem({
      id: `argon:${role}`,
      name: `예비 서버 자동 조사 (${role})`,
      actor: 'gemini',
      stage: 'collect',
      status: isPaused ? 'paused' : 'active',
      statusLabel: isPaused ? `꺼짐 (${argonPaused[role]})` : '가동 중',
      schedule: docRow['언제(KST)'] || cal || '정기 타이머',
      model: 'Gemini Carbon (agy CLI)',
      codePath: `tools/argon-schedules/production-units/${entry.name}`,
      description: docRow['하는 일'] || `${role} 영역 웹 조사 및 제작 가이드 자동 생성`,
      sourceTag: '예비 서버',
    }, homeDir));
  }

  // F. 통합 수집 목록 (tools/수집/목록.json)
  const collectLedger = safeReadJson(path.join(repoRoot, 'tools', '수집', '목록.json'));
  const collectLogTxt = safeReadText(path.join(collectDir, '기록.jsonl')) || '';
  const collectLast = new Map();
  for (const line of collectLogTxt.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const rec = JSON.parse(line);
      if (rec.id) collectLast.set(rec.id, rec);
    } catch { /* ignore */ }
  }
  for (const col of collectLedger?.수집 || []) {
    const who = String(col.누가 || '');
    const actor = /그록/i.test(who) ? 'grok' : /sol|gpt/i.test(who) ? 'gpt' : /gemini|카본/i.test(who) ? 'gemini' : /opus|claude/i.test(who) ? 'claude' : 'collection';
    const last = collectLast.get(col.id);
    const sched = col.주기?.글 || (col.주기?.매일 ? `매일 ${col.주기.매일}` : col.주기?.간격일 ? `${col.주기.간격일}일마다 ${col.주기.시각 || ''}` : '주기 실행');
    items.push(makeWorkflowItem({
      id: `collect:${col.id}`,
      name: col.이름 || col.id,
      actor,
      stage: 'collect',
      status: col.켜짐 === false ? 'paused' : (last && last.결과 && last.결과 !== '받음' ? 'attention' : 'active'),
      schedule: sched,
      model: who || '수집 모델',
      lastRun: last?.시작 ? formatIsoKst(last.시작) : '',
      lastResult: last?.결과 || '',
      codePath: Array.isArray(col.명령) ? col.명령[0] : 'tools/수집/목록.json',
      description: `${col.무엇 || ''} / 소비처: ${col.읽는곳 || ''}`,
      sourceTag: '수집 목록',
    }, homeDir));
  }

  // G. GitHub Actions CI (.github/workflows/*.yml)
  const ciDocRows = tables['CI — GitHub Actions'] || [];
  const ciDocMap = new Map(ciDocRows.map((r) => [(r['작업'] || '').trim(), r]));
  for (const entry of safeReadDir(path.join(repoRoot, '.github', 'workflows'))) {
    if (!entry.isFile() || !/\.ya?ml$/i.test(entry.name)) continue;
    const base = entry.name.replace(/\.ya?ml$/i, '');
    const yml = safeReadText(path.join(repoRoot, '.github', 'workflows', entry.name)) || '';
    const wfName = ((yml.match(/^name:\s*(.+)$/m) || [])[1] || base).trim();
    const hasCron = /schedule:/i.test(yml);
    const hasPush = /push:/i.test(yml);
    const docRow = ciDocMap.get(base) || ciDocMap.get(wfName) || {};
    items.push(makeWorkflowItem({
      id: `ci:${base}`,
      name: `CI ${wfName}`,
      actor: 'github_ci',
      stage: 'verify',
      status: 'active',
      schedule: docRow['언제'] || (hasCron && hasPush ? 'Push 및 정기 스케줄' : hasCron ? '정기 스케줄' : 'Push 시 자동 실행'),
      model: 'AI 없음 (GitHub Runner)',
      codePath: `.github/workflows/${entry.name}`,
      description: docRow['하는 일'] || `${wfName} 자동 검증 파이프라인`,
      sourceTag: 'GitHub Actions',
    }, homeDir));
  }

  // H. 품질 관문, 서버 타이머, AI 통로 (관문_자동화.md 정본 기반)
  const gateSections = [
    { key: 'push 때 — `node tools/바로올리기.js` 안', actor: 'gates', stage: 'verify', nameCol: '관문', descCol: '하는 일', sched: 'git push 직전', tag: 'Push 관문' },
    { key: '배포·공개 때', actor: 'gates', stage: 'verify', nameCol: '관문', descCol: '하는 일', sched: '배포 및 공개 직전', tag: '배포 관문' },
    { key: 'SNS 올리기 전 검사 — `tools/올리기전검사.js`', actor: 'gates', stage: 'verify', nameCol: '번호', descCol: '보는 것', sched: '예약 및 게시 전', tag: 'SNS 검사' },
    { key: '회사 서버 안 타이머', actor: 'server', stage: 'ops', nameCol: '타이머', descCol: '하는 일', schedCol: '주기', tag: '회사 서버' },
    { key: '회사 서버 백업 — synk-company-backup(systemd)', actor: 'server', stage: 'backup', nameCol: '단계', descCol: '하는 일·끄기', sched: '매일 03:30 KST', tag: '서버 백업' },
    { key: '일꾼 서버 — `synk-worker-1`(시험, 11-26)', actor: 'server', stage: 'verify', nameCol: '타이머', descCol: '하는 일', schedCol: '주기', tag: '일꾼 서버' },
    { key: '사람 없이 AI를 부르는 통로', actor: 'gates', stage: 'verify', nameCol: '통로', descCol: '부르는 것', sched: '호출 시 동작', tag: 'AI 호출 통로' },
  ];

  for (const sec of gateSections) {
    for (const row of tables[sec.key] || []) {
      const name = (row[sec.nameCol] || '').trim();
      if (!name) continue;
      const isGrok = /그록/.test(name);
      const isGemini = /아르곤|카본|네온|미학|제미나이/.test(name);
      const isGpt = /codex|GPT|그림검사|합성미리보기/i.test(name);
      const isClaude = /크레딧실행|헤르메스/.test(name);
      const actor = sec.actor === 'gates' && sec.tag === 'AI 호출 통로'
        ? (isGrok ? 'grok' : isGemini ? 'gemini' : isGpt ? 'gpt' : isClaude ? 'claude' : 'gates')
        : sec.actor;
      items.push(makeWorkflowItem({
        id: `doc:${sec.tag}:${name}`,
        name: `${sec.tag === 'SNS 검사' ? 'SNS 검사 ' : ''}${name}`,
        actor,
        stage: sec.stage,
        status: 'active',
        schedule: sec.schedCol ? (row[sec.schedCol] || sec.sched || '상시') : sec.sched,
        model: sec.tag === 'AI 호출 통로' ? (row[sec.descCol] || '공식 CLI') : '자동 검사 / 타이머',
        codePath: row['코드 위치'] || 'docs/_ops/관문_자동화.md',
        description: row[sec.descCol] || '',
        sourceTag: sec.tag,
      }, homeDir));
    }
  }

  // I. RSI 자동화 본체 등록 (설계/구현 여부에 따라 표시)
  const rsiReady = fs.existsSync(path.join(repoRoot, 'tools', '시스템건강.js')) || fs.existsSync(path.join(localAppData, 'synk', 'rsi'));
  items.push(makeWorkflowItem({
    id: 'rsi:system-health',
    name: 'RSI 시스템 건강 계기판 (시스템건강.js)',
    actor: 'rsi',
    stage: 'rsi',
    status: rsiReady ? 'active' : 'attention',
    statusLabel: rsiReady ? '가동 중' : '다른 세션 구현 중',
    schedule: '매일 03:40 스냅샷 및 수시 조회',
    model: 'AI 없음 (비용 0원)',
    codePath: 'tools/시스템건강.js',
    description: '지침 문서 비만도, 낡은 규칙, 슬롭 재발률, 수집 연결 상태, 관문 가성비를 숫자로 재어 RSI 기준선을 지킵니다.',
    sourceTag: 'RSI 계기판',
  }, homeDir));
  items.push(makeWorkflowItem({
    id: 'rsi:self-improve',
    name: 'SYNK 주 2회 무인 자기 개선 및 7일 자동 롤백',
    actor: 'rsi',
    stage: 'rsi',
    status: fs.existsSync(path.join(repoRoot, 'tools', '크레딧작업', '자기개선.js')) ? 'active' : 'attention',
    statusLabel: fs.existsSync(path.join(repoRoot, 'tools', '크레딧작업', '자기개선.js')) ? '가동 중' : '다른 세션 구현 중',
    schedule: '매일 03:40 검증, 수요일/일요일 무인 개선',
    model: 'Claude API 무료 크레딧 + GPT/카본 검수',
    codePath: 'tools/크레딧작업/자기개선.js',
    description: '불변 기준선을 잠근 채 저위험 문서 다이어트와 도구 개선을 자동 수행하고, 7일 뒤 지표가 나빠지면 자동 되돌립니다.',
    sourceTag: 'RSI 무인 개선',
  }, homeDir));

  return items;
}

/** 11. GitHub에서 내려받은 도구, 노드, 스킬, 플러그인 및 내 저장소 분리 스캔 */
function scanGithubAssets(opts, isReferenced, allowedPaths) {
  const { repoRoot, homeDir, localAppData, loraRoot } = opts;
  const measure = (dirPath, measureOpts) => measureDir(dirPath, { ...measureOpts, noCache: opts.noCache === true });
  const assets = [];

  const registerPath = (id, fullPath) => {
    if (fullPath && fs.existsSync(fullPath)) allowedPaths.set(id, fullPath);
  };

  const addAsset = ({ id, kind, name, sourceRepo, localPath, sizeBytes, updatedMs, usedInWorkflow, licenseNote }) => {
    registerPath(id, localPath);
    const exp = catalog.inferGithubExplanation(name, kind);
    const url = sourceRepo || exp.url || '';
    assets.push({
      id,
      kind,
      kindLabel: ({
        'external-tool': '외부 오픈소스 도구',
        'comfy-node': 'ComfyUI 커스텀 노드',
        'external-skill': '외부 반입 AI 스킬',
        'own-skill': 'SYNK 자작 AI 스킬',
        'plugin': 'Claude 플러그인 / 마켓',
        'own-repo': '내 프로젝트 저장소',
      }[kind] || 'GitHub 자산'),
      name: uiText(name, 80),
      category: uiText(exp.category, 50),
      sourceUrl: url,
      sourceDisplay: url.replace(/^https?:\/\/github\.com\//i, ''),
      localPathDisplay: maskDisplay(localPath, homeDir),
      canOpenFolder: Boolean(localPath && fs.existsSync(localPath)),
      sizeBytes,
      sizeLabel: formatBytes(sizeBytes),
      updatedAt: formatIsoKst(updatedMs),
      usedInWorkflow: Boolean(usedInWorkflow),
      usageLabel: usedInWorkflow ? '워크플로우 연결됨' : '독립 또는 실험 도구',
      shortRole: uiText(exp.shortRole, 150),
      beginnerTip: uiText(exp.beginnerTip, 220),
      licenseNote: uiText(licenseNote || '', 80),
    });
  };

  // 11-A. D:\SYNK-LoRA\tools 하위 외부 도구 (실제 GitHub 저장소 또는 알려진 오픈소스 도구만)
  const knownGithubLoraTools = new Set(['ai-toolkit', 'clap', 'ComfyUI', 'cosyvoice', 'demucs', 'fish-speech', 'hunyuan-foley', 'mmaudio', 'qwen-align', 'rife', 'sam', 'seed-vc']);
  const loraToolsDir = path.join(loraRoot, 'tools');
  for (const entry of safeReadDir(loraToolsDir)) {
    if (!entry.isDirectory()) continue;
    const full = path.join(loraToolsDir, entry.name);
    const origin = readGitOrigin(full);
    if (!origin && !knownGithubLoraTools.has(entry.name)) continue;
    const stats = measure(full, { maxDepth: 4, maxEntries: 3500 });
    const used = isReferenced([entry.name, entry.name.replace(/-/g, '_')]) || ['ai-toolkit', 'ComfyUI', 'demucs', 'qwen-align', 'seed-vc'].includes(entry.name);
    addAsset({
      id: `gh:lora-tool:${entry.name}`,
      kind: 'external-tool',
      name: entry.name,
      sourceRepo: origin,
      localPath: full,
      sizeBytes: stats.bytes,
      updatedMs: stats.latestMs,
      usedInWorkflow: used,
    });
  }

  // 11-B. ComfyUI 커스텀 노드
  const customNodesDir = path.join(loraToolsDir, 'ComfyUI', 'custom_nodes');
  for (const entry of safeReadDir(customNodesDir)) {
    if (!entry.isDirectory() || entry.name === '__pycache__') continue;
    const full = path.join(customNodesDir, entry.name);
    const origin = readGitOrigin(full);
    const stats = measure(full, { maxDepth: 4, maxEntries: 2500 });
    addAsset({
      id: `gh:comfy-node:${entry.name}`,
      kind: 'comfy-node',
      name: entry.name,
      sourceRepo: origin,
      localPath: full,
      sizeBytes: stats.bytes,
      updatedMs: stats.latestMs,
      usedInWorkflow: true,
    });
  }

  // 11-C. 기타 로컬 외부 GitHub 클론 (hermes-agent, lemo-opuscar, security-audit-skill 등)
  const extraExternal = [
    { name: 'hermes-agent', path: path.join(localAppData, 'hermes', 'hermes-agent'), used: opts.hermesInUse },
    { name: 'lemo-opuscar', path: path.join(homeDir, 'lemo-opuscar'), used: false },
    { name: 'security-audit-skill', path: path.join('D:\\', 'SYNK-moved', 'security-audit-skill'), used: true },
  ];
  for (const ex of extraExternal) {
    if (!fs.existsSync(ex.path)) continue;
    const origin = readGitOrigin(ex.path);
    const stats = measure(ex.path, { maxDepth: 4, maxEntries: 4000 });
    addAsset({
      id: `gh:extra:${ex.name}`,
      kind: 'external-tool',
      name: ex.name,
      sourceRepo: origin,
      localPath: ex.path,
      sizeBytes: stats.bytes,
      updatedMs: stats.latestMs,
      usedInWorkflow: ex.used,
    });
  }

  // 11-D. 외부 반입 스킬 vs 자작 스킬 (.claude/skills + 외부반입_출처.md)
  const importDoc = safeReadText(path.join(repoRoot, '.claude', 'skills', '외부반입_출처.md')) || '';
  const importRows = parseMarkdownTablesBySection(importDoc)['표'] || [];
  const importMap = new Map();
  for (const row of importRows) {
    const skillName = (row['스킬'] || '').trim();
    const src = (row['원본이 있는 곳'] || '').trim();
    const repoMatch = src.match(/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/);
    if (skillName) {
      importMap.set(skillName, {
        repoUrl: repoMatch ? `https://github.com/${repoMatch[1]}` : '',
        version: row['우리 판'] || '',
        note: row['우리가 고친 것'] || '',
      });
    }
  }
  const skillRoots = [
    path.join(repoRoot, '.claude', 'skills'),
    path.join(homeDir, '.agents', 'skills'),
    path.join(homeDir, '.claude', 'skills'),
  ];
  const seenSkills = new Set();
  for (const sRoot of skillRoots) {
    for (const entry of safeReadDir(sRoot)) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'synced') continue;
      if (seenSkills.has(entry.name)) continue;
      seenSkills.add(entry.name);
      const full = path.join(sRoot, entry.name);
      const imp = importMap.get(entry.name);
      const isExternal = Boolean(imp) || /^(remotion-|hyperframes|higgsfield-|last30days|find-skills|media-use|motion-graphics|general-video|ego-browser)/.test(entry.name);
      const stats = measure(full, { maxDepth: 3, maxEntries: 500 });
      addAsset({
        id: `gh:skill:${entry.name}`,
        kind: isExternal ? 'external-skill' : 'own-skill',
        name: entry.name,
        sourceRepo: imp?.repoUrl || '',
        localPath: full,
        sizeBytes: stats.bytes,
        updatedMs: stats.latestMs,
        usedInWorkflow: true,
        licenseNote: imp?.version ? `버전 ${imp.version}` : '',
      });
    }
  }

  // 11-E. Claude 플러그인 & 마켓플레이스
  const marketplaces = safeReadJson(path.join(homeDir, '.claude', 'plugins', 'known_marketplaces.json')) || {};
  for (const [mName, info] of Object.entries(marketplaces)) {
    const repoSlug = info?.source?.repo || '';
    const loc = info?.installLocation || path.join(homeDir, '.claude', 'plugins', 'marketplaces', mName);
    const stats = measure(loc, { maxDepth: 4, maxEntries: 2000 });
    addAsset({
      id: `gh:plugin:${mName}`,
      kind: 'plugin',
      name: mName,
      sourceRepo: repoSlug ? `https://github.com/${repoSlug}` : '',
      localPath: loc,
      sizeBytes: stats.bytes,
      updatedMs: Date.parse(info?.lastUpdated || '') || stats.latestMs,
      usedInWorkflow: true,
    });
  }

  // 11-F. 내 프로젝트 Git 저장소 (~/Documents/*)
  const docsDir = path.join(homeDir, 'Documents');
  for (const entry of safeReadDir(docsDir)) {
    if (!entry.isDirectory()) continue;
    const full = path.join(docsDir, entry.name);
    if (!fs.existsSync(path.join(full, '.git'))) continue;
    const origin = readGitOrigin(full);
    const st = safeStat(path.join(full, '.git', 'index')) || safeStat(full);
    addAsset({
      id: `gh:own:${entry.name}`,
      kind: 'own-repo',
      name: entry.name,
      sourceRepo: origin,
      localPath: full,
      sizeBytes: 0, // 대용량 내 작업본 전체 순회 생략(속도 보장)
      updatedMs: st?.mtimeMs || 0,
      usedInWorkflow: true,
    });
  }

  return assets;
}

/** 12. 허깅페이스 모델, 스페이스, 로컬 LoRA/ComfyUI, Ollama 스캔 */
function scanHuggingFaceAssets(opts, isReferenced, allowedPaths) {
  const { homeDir, loraRoot, ollamaRoot } = opts;
  const measure = (dirPath, measureOpts) => measureDir(dirPath, { ...measureOpts, noCache: opts.noCache === true });
  const assets = [];

  const addModel = ({ id, kind, repoId, sourceUrl, localPath, sizeBytes, sharedBytes, updatedMs, usedInWorkflow, isOwnSpace }) => {
    if (localPath && fs.existsSync(localPath)) allowedPaths.set(id, localPath);
    const exp = catalog.inferHuggingFaceExplanation(repoId, kind);
    assets.push({
      id,
      kind,
      kindLabel: ({
        'hf-model': '허깅페이스 모델',
        'hf-space': isOwnSpace ? '내 허깅페이스 스페이스' : '허깅페이스 스페이스',
        'lora-model': '로컬 가중치 / ComfyUI',
        'ollama': 'Ollama 로컬 LLM',
      }[kind] || 'AI 모델'),
      task: exp.task,
      name: repoId,
      sourceUrl: sourceUrl || '',
      localPathDisplay: maskDisplay(localPath, homeDir),
      canOpenFolder: Boolean(localPath && fs.existsSync(localPath)),
      sizeBytes,
      sizeLabel: formatBytes(sizeBytes),
      updatedAt: formatIsoKst(updatedMs),
      usedInWorkflow: Boolean(usedInWorkflow),
      isOwnSpace: Boolean(isOwnSpace),
      usageLabel: [usedInWorkflow ? '워크플로우 연결됨' : (isOwnSpace ? '직접 만든 스페이스' : '보관 / 실험용'),
        sharedBytes ? `다른 경로에서 집계한 공유 파일 ${formatBytes(sharedBytes)}` : ''].filter(Boolean).join(', '),
      shortRole: uiText(exp.shortRole, 150),
      beginnerTip: uiText(exp.beginnerTip, 220),
    });
  };

  // 12-A. 허깅페이스 hub 캐시 (models--*, spaces--*)
  const hfRoots = [
    path.join(homeDir, '.cache', 'huggingface', 'hub'),
    path.join(loraRoot, 'hf-cache', 'hub'),
  ];
  const seenHf = new Set();
  for (const hubDir of hfRoots) {
    for (const entry of safeReadDir(hubDir)) {
      if (!entry.isDirectory()) continue;
      const m = entry.name.match(/^(models|spaces)--([^-\s][^]*?)--(.+)$/);
      if (!m) continue;
      const kind = m[1] === 'spaces' ? 'hf-space' : 'hf-model';
      const org = m[2];
      const repo = m[3];
      const repoId = `${org}/${repo}`;
      if (kind === 'hf-space' && catalog.HUGGINGFACE_EXPLANATIONS[repoId]?.archived) continue;
      const key = `${kind}:${repoId}`;
      if (seenHf.has(key)) continue;
      seenHf.add(key);

      const full = path.join(hubDir, entry.name);
      // snapshots 안 심볼릭/하드링크 중복을 피하기 위해 blobs 폴더 우선 측정
      const blobsDir = path.join(full, 'blobs');
      const stats = fs.existsSync(blobsDir)
        ? measure(blobsDir, { maxDepth: 2, maxEntries: 3000, skipSet: null })
        : measure(full, { maxDepth: 3, maxEntries: 3000, skipSet: null });
      const st = safeStat(full);
      const isOwnSpace = kind === 'hf-space' && org.toLowerCase() === 'q121235';
      const used = isReferenced([repo, repoId, repo.replace(/-/g, '_')])
        || /faster-whisper|htdemucs|siglip2|z-image|qwen3-forcedaligner/i.test(repoId);

      addModel({
        id: `hf:${key}`,
        kind,
        repoId,
        sourceUrl: kind === 'hf-space' ? `https://huggingface.co/spaces/${repoId}` : `https://huggingface.co/${repoId}`,
        localPath: full,
        sizeBytes: stats.bytes,
        updatedMs: Math.max(stats.latestMs, st?.mtimeMs || 0),
        usedInWorkflow: used,
        isOwnSpace,
      });
    }
  }

  // 12-B. D:\SYNK-LoRA\models 로컬 가중치 폴더
  const modelsDir = path.join(loraRoot, 'models');
  let modelRoot;
  try { modelRoot = fs.realpathSync(modelsDir); } catch { /* 로컬 모델이 없는 PC */ }
  const hardlinks = new Set();
  for (const entry of safeReadDir(modelsDir)) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const subDir = path.join(modelsDir, entry.name);
    if (['Z-Image-Turbo', 'Qwen3-ForcedAligner-0.6B'].includes(entry.name)) {
      const repoId = entry.name === 'Z-Image-Turbo' ? 'Tongyi-MAI/Z-Image-Turbo' : 'Qwen/Qwen3-ForcedAligner-0.6B';
      const stats = measure(subDir, { maxDepth: 4, maxEntries: 2000, skipSet: null, hardlinks, modelRoot });
      addModel({
        id: `lora:dir:${entry.name}`,
        kind: 'lora-model',
        repoId,
        sourceUrl: `https://huggingface.co/${repoId}`,
        localPath: subDir,
        sizeBytes: stats.bytes,
        sharedBytes: stats.sharedBytes,
        updatedMs: stats.latestMs,
        usedInWorkflow: true,
      });
      continue;
    }
    const children = safeReadDir(subDir).filter((x) => !x.name.startsWith('.'));
    if (children.length === 0) continue;
    for (const child of children) {
      const cPath = path.join(subDir, child.name);
      const sizePath = child.isSymbolicLink() ? linkedModelFile(cPath, modelRoot) : cPath;
      if (!sizePath) continue;
      const stats = measure(sizePath, { maxDepth: 3, maxEntries: 1500, skipSet: null, hardlinks, modelRoot });
      if (!stats.bytes && !stats.sharedBytes && !child.isDirectory()) continue;
      addModel({
        id: `lora:${entry.name}:${child.name}`,
        kind: 'lora-model',
        repoId: `${entry.name}/${child.name}`,
        sourceUrl: '',
        localPath: cPath,
        sizeBytes: stats.bytes,
        sharedBytes: stats.sharedBytes,
        updatedMs: stats.latestMs,
        usedInWorkflow: /z_image|zimage|qwen|ae\.safetensors|seedvr2/i.test(child.name) || entry.name === 'seedvr2',
      });
    }
  }

  // 12-C. Ollama 로컬 LLM
  const ollamaLib = path.join(ollamaRoot, 'manifests', 'registry.ollama.ai', 'library');
  const ollamaBlobs = path.join(ollamaRoot, 'blobs');
  const ollamaBlobStats = fs.existsSync(ollamaBlobs) ? measure(ollamaBlobs, { maxDepth: 1, maxEntries: 500, skipSet: null }) : { bytes: 0, latestMs: 0 };
  const ollamaModels = safeReadDir(ollamaLib).filter((d) => d.isDirectory());
  ollamaModels.forEach((entry, idx) => {
    const full = path.join(ollamaLib, entry.name);
    const st = safeStat(full);
    addModel({
      id: `ollama:${entry.name}`,
      kind: 'ollama',
      repoId: entry.name,
      sourceUrl: `https://ollama.com/library/${entry.name}`,
      localPath: ollamaRoot,
      // Ollama blobs는 공유되므로 모델 수로 균등 분배해 합산 중복을 피한다
      sizeBytes: Math.round(ollamaBlobStats.bytes / Math.max(1, ollamaModels.length)),
      updatedMs: Math.max(st?.mtimeMs || 0, ollamaBlobStats.latestMs),
      usedInWorkflow: isReferenced([entry.name, 'ollama']),
    });
  });

  return assets;
}

/** 통합 스냅샷 생성 */
function scanAll(options = {}) {
  const startedAt = Date.now();
  const homeDir = options.homeDir || os.homedir();
  const localAppData = options.localAppData || process.env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local');
  const repoRoot = path.resolve(options.repoRoot || path.join(__dirname, '..', '..'));
  const hermesHome = options.hermesHome || process.env.HERMES_HOME || path.join(localAppData, 'hermes');
  const loraRoot = options.loraRoot || (fs.existsSync('D:\\SYNK-LoRA') ? 'D:\\SYNK-LoRA' : path.join('C:\\', 'SYNK-LoRA'));
  const ollamaRoot = options.ollamaRoot || process.env.OLLAMA_MODELS || (fs.existsSync('D:\\data\\.ollama\\models') ? 'D:\\data\\.ollama\\models' : path.join(homeDir, '.ollama', 'models'));
  const rsiDir = options.rsiDir || process.env.SYNK_RSI_DIR || path.join(localAppData, 'synk', 'rsi');
  const realProfile = !options.homeDir && !options.localAppData;
  const currentAppData = !options.localAppData || (process.env.LOCALAPPDATA &&
    path.relative(path.toNamespacedPath(options.localAppData), path.toNamespacedPath(process.env.LOCALAPPDATA)) === '');
  const collectDir = options.collectDir || (!options.homeDir && currentAppData && process.env.SYNK_COLLECT_DIR) || path.join(공용작업본(repoRoot), '.tmp', '수집');
  const codexHome = options.codexHome || (realProfile && process.env.CODEX_HOME) || path.join(homeDir, '.codex');
  const codexRegistry = readCodexAutomations(codexHome, homeDir);
  const claudeConfigDir = (realProfile && process.env.CLAUDE_CONFIG_DIR) || path.join(homeDir, '.claude');
  const claudeData = 예약등록부읽기({
    LOCALAPPDATA: localAppData,
    APPDATA: (realProfile && process.env.APPDATA) || path.join(homeDir, 'AppData', 'Roaming'),
    SYNK_CLAUDE_SESSIONS: realProfile && process.env.SYNK_CLAUDE_SESSIONS,
  });
  const hasClaudeSchedules = claudeData.앱자료있음 || fs.existsSync(path.join(claudeConfigDir, 'scheduled-tasks'));
  const claudeRegistry = claudeData.예약 === null || claudeData.꺼짐 === null
    ? { state: hasClaudeSchedules ? 'unavailable' : 'absent', items: [] }
    : checkedScheduleRegistry(claudeData.예약, true);
  claudeRegistry.꺼짐 = claudeData.꺼짐;

  const allowedPaths = new Map();
  const noCache = options.noCache === true;
  const isReferenced = buildCodeReferenceIndex(repoRoot, loraRoot, { noCache });
  const winTasksResult = options.winTasksResult || (options.skipWindowsTasks ? { available: false, items: [] } : queryWindowsTasks());
  const scheduleSources = { windows: winTasksResult.available ? 'read' : 'unavailable', codex: codexRegistry.state, claude: claudeRegistry.state };

  const rsi = scanRsiSnapshot(repoRoot, rsiDir);
  const workflows = scanWorkflows({ repoRoot, homeDir, localAppData, hermesHome, winTasksResult, codexRegistry, claudeRegistry, claudeConfigDir, scheduleSources, collectDir });
  const hermesInUse = workflows.some((w) => w.actor === 'hermes' && w.status !== 'paused');
  const githubAssets = scanGithubAssets({ repoRoot, homeDir, localAppData, loraRoot, noCache, hermesInUse }, isReferenced, allowedPaths)
    .sort((a, b) => (b.sizeBytes - a.sizeBytes) || a.name.localeCompare(b.name));
  const huggingfaceAssets = scanHuggingFaceAssets({ homeDir, loraRoot, ollamaRoot, noCache }, isReferenced, allowedPaths)
    .sort((a, b) => (b.sizeBytes - a.sizeBytes) || a.name.localeCompare(b.name));

  // 요약 통계 계산
  const activeWorkflows = workflows.filter((w) => w.status === 'active' || w.status === 'running').length;
  const attentionWorkflows = workflows.filter((w) => w.status === 'attention').length;
  const pausedWorkflows = workflows.filter((w) => w.status === 'paused').length;
  const oneOffWorkflows = workflows.filter((w) => w.status === 'one_off').length;

  const hfTotalBytes = huggingfaceAssets.reduce((sum, a) => sum + (a.sizeBytes || 0), 0);
  const ghExternalBytes = githubAssets.filter((a) => a.kind !== 'own-repo').reduce((sum, a) => sum + (a.sizeBytes || 0), 0);

  // 기능별 용량 집계 (그래프 문법: 양을 견주는 가로 막대용)
  const taskSizeMap = new Map();
  for (const a of huggingfaceAssets) {
    taskSizeMap.set(a.task, (taskSizeMap.get(a.task) || 0) + (a.sizeBytes || 0));
  }
  const hfTaskBreakdown = [...taskSizeMap.entries()]
    .filter(([, bytes]) => bytes > 0)
    .map(([task, bytes]) => ({
      task,
      bytes,
      sizeLabel: formatBytes(bytes),
      pct: hfTotalBytes > 0 ? Math.round((bytes / hfTotalBytes) * 100) : 0,
    }))
    .sort((a, b) => b.bytes - a.bytes);

  const stageCounts = catalog.STAGES.map((st) => ({
    ...st,
    count: workflows.filter((w) => w.stage === st.id).length,
    activeCount: workflows.filter((w) => w.stage === st.id && (w.status === 'active' || w.status === 'running')).length,
  }));

  const actorCounts = Object.values(catalog.ACTORS).map((ac) => ({
    ...ac,
    count: workflows.filter((w) => w.actor === ac.id).length,
    activeCount: workflows.filter((w) => w.actor === ac.id && (w.status === 'active' || w.status === 'running')).length,
  })).filter((ac) => ac.count > 0);

  const snapshot = {
    version: 1,
    scannedAt: new Date().toISOString(),
    scannedAtKst: formatIsoKst(Date.now()),
    scanDurationMs: Date.now() - startedAt,
    repoRootDisplay: maskDisplay(repoRoot, homeDir),
    summary: {
      totalWorkflows: workflows.length,
      activeWorkflows,
      attentionWorkflows,
      pausedWorkflows,
      oneOffWorkflows,
      githubTotal: githubAssets.length,
      githubExternalCount: githubAssets.filter((a) => a.kind !== 'own-repo').length,
      githubOwnRepoCount: githubAssets.filter((a) => a.kind === 'own-repo').length,
      githubTotalSizeLabel: formatBytes(ghExternalBytes),
      hfTotal: huggingfaceAssets.length,
      hfModelsCount: huggingfaceAssets.filter((a) => a.kind === 'hf-model').length,
      hfSpacesCount: huggingfaceAssets.filter((a) => a.kind === 'hf-space').length,
      loraCount: huggingfaceAssets.filter((a) => a.kind === 'lora-model').length,
      ollamaCount: huggingfaceAssets.filter((a) => a.kind === 'ollama').length,
      hfTotalBytes,
      hfTotalSizeLabel: formatBytes(hfTotalBytes),
      windowsTaskApiConnected: winTasksResult.available,
      scheduleSources,
    },
    rsi,
    stages: stageCounts,
    actors: actorCounts,
    workflows,
    githubAssets,
    huggingfaceAssets,
    hfTaskBreakdown,
  };

  return { snapshot, allowedPaths };
}

/** 폴더 용량과 코드 참조 색인의 프로세스 안 기억을 비운다(시험 격리, 강제 새로 재기). */
function clearScanCaches() {
  measureDirCache.clear();
  codeIndexCache.clear();
}

module.exports = {
  scanAll,
  clearScanCaches,
  SCHEDULE_SOURCE_LABELS,
  uiText,
  maskDisplay,
  formatBytes,
  measureDir,
  parseMarkdownTablesBySection,
  parseSkillFrontmatter,
  parseSimpleToml,
  readGitOrigin,
};
