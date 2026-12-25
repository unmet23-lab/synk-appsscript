'use strict';

// Codex 프로젝트 예약의 시작 자료(snapshot)와 빈손으로 끝난 예약(stalledTasks)만 읽는다. 실행, 잠금, 승인은 하지 않는다.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const C = require('./lib/공통.js');

const codexHome = () => process.env.CODEX_HOME || path.join(os.homedir(), '.codex');

function flag(file, requireFile = false) {
  const info = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!info) return false;
  if (requireFile && !info.isFile()) throw new Error('INVALID_FLAG');
  return true;
}

function history(file, id, threadId) {
  const db = new DatabaseSync(file, { readOnly: true, timeout: 500 });
  try {
    const matches = db.prepare(`SELECT id FROM automations
      WHERE kind = 'cron' AND status = 'ACTIVE' AND instr(prompt, ?) > 0`).all(`disabled-${id}.flag`);
    if (matches.length !== 1) throw new Error('AMBIGUOUS_AUTOMATION');
    const key = matches[0].id;
    const self = db.prepare('SELECT status FROM automation_runs WHERE automation_id = ? AND thread_id = ?')
      .get(key, threadId);
    const { running } = db.prepare(`SELECT count(*) AS running FROM automation_runs
      WHERE automation_id = ? AND thread_id <> ? AND status = 'IN_PROGRESS'`).get(key, threadId);
    const recent = db.prepare(`SELECT created_at, status FROM automation_runs
      WHERE automation_id = ? AND thread_id <> ? ORDER BY created_at DESC LIMIT 3`).all(key, threadId);
    return { self: self?.status ?? null, otherRunning: running,
      recent: recent.map(r => [new Date(r.created_at).toISOString(), r.status]) };
  } finally {
    db.close();
  }
}

function snapshot(id, {
  dir = C.defaultStateDir(), threadId = process.env.CODEX_THREAD_ID || '',
  file = path.join(codexHome(), 'sqlite', 'codex.db')
} = {}) {
  const { task, error } = C.findRotateTask(C.loadCatalog(), id);
  if (error) throw new Error(error);
  const record = C.readState(dir, { strict: true });
  const state = record.tasks[id];
  if (!flag(path.join(dir, 'state.json'), true) || record.schema !== C.STATE_SCHEMA ||
      (state !== undefined && (!state?.lastStatus || !Number.isFinite(Date.parse(state.lastRunAt))))) {
    throw new Error('MISSING_RUN_STATE');
  }
  const flags = {
    individual: flag(C.disabledFlagPath(dir, id), true),
    global: flag(path.join(dir, 'disabled.flag')),
    restored: flag(C.restoredFlagPath(dir, id))
  };
  if (task.skillFrom) {
    flags.sharedDisabled = flag(C.disabledFlagPath(dir, task.skillFrom));
    flags.sharedRestored = flag(C.restoredFlagPath(dir, task.skillFrom));
  }
  return {
    taskName: task.taskName, flags,
    previousRunner: state ? { status: state.lastStatus, at: state.lastRunAt, exit: state.lastExitCode } : null,
    codex: history(file, id, threadId)
  };
}

/** 끝난 턴에 붙은 오류를 까닭, 풀리는 때, 계정 전체에 걸리는 막힘인지로만 줄인다. 문구는 돌려주지 않는다. */
function failure({ message, codex_error_info: info }, at) {
  // 시작 자료만 읽는 회차와 오류가 없는 날에는 계정 도구를 불러오지 않는다.
  const { 한도문구, 로그인문구, 요금제문구, 풀리는시각 } = require('../codex계정.js');
  let cause = 'error';
  // 요금제에서 빠졌다는 문구는 사용량 종류로도 올 수 있어 먼저 본다. model_not_found는 지금 요금제로 쓰지 못하는 모델이다.
  if (요금제문구.test(message) || info === 'model_not_found') cause = 'plan';
  else if (info === 'usage_limit_exceeded' || 한도문구.test(message)) cause = 'usage';
  else if (info === 'unauthorized' || 로그인문구.test(message)) cause = 'login';
  return { cause, resetsAt: 풀리는시각(message, new Date(at)), at, account: cause !== 'error' && info !== 'model_not_found' };
}

/**
 * 대화 기록에서 since 뒤에 끝난 턴을 새것부터 준다 → { last, ends: [{ at, error, done }] }. last는 기록의 마지막 사건 시각이다.
 * error는 오류로 끝난 까닭이고 done은 일을 마친 턴이다. 앱이나 사람이 끊은 턴(turn_aborted)은 둘 다 비어 있다.
 * 기록은 수십 MB까지 커지고 끝난 사건은 맨 뒤에 있으므로 끝 256KB만 읽는다.
 */
function turns(file, since) {
  const fd = fs.openSync(file, 'r');
  let lines;
  try {
    const { size } = fs.fstatSync(fd);
    const tail = Buffer.alloc(Math.min(size, 256 * 1024));
    fs.readSync(fd, tail, 0, tail.length, size - tail.length);
    lines = tail.toString('utf8').split('\n').reverse();
  } finally {
    fs.closeSync(fd);
  }
  const log = { last: 0, ends: [] };
  for (const line of lines) {
    if (log.last && !/"(?:task_complete|turn_aborted)"/.test(line)) continue;
    let event;
    try { event = JSON.parse(line); } catch { continue; } // 읽기 시작한 자리에서 잘렸거나 아직 쓰는 줄
    const at = Date.parse(event.timestamp);
    log.last ||= at;
    const { type, error } = event.payload || {};
    if (event.type !== 'event_msg' || !['task_complete', 'turn_aborted'].includes(type)) continue;
    if (at < since) break;
    log.ends.push({ at, error: error ? failure(error, at) : null, done: type === 'task_complete' && !error });
  }
  return log;
}

/**
 * 지난 26시간에 돈 예약 가운데 마지막 회차가 빈손으로 끝난 것(12-25). 사용량이 다 차 열 개 넘는 예약이 회차마다 빈손이었는데, 앱은 그런 회차에도
 * 잘 끝난 회차와 같은 상태를 적어 아무도 몰랐다. 까닭은 대화 기록의 끝난 사건에 붙은 error에만 남는다.
 * 이 앱이 없는 PC면 null이고, 기록이 열리지 않거나 꼴이 바뀌었으면 던진다. 대화 글은 돌려주지 않는다.
 * { unread: 대화 기록을 찾지 못한 예약 수, tasks: [{ name, cause: 'usage' | 'plan' | 'login' | 'error', resetsAt }] }
 */
function stalledTasks({ home = codexHome(), now = Date.now() } = {}) {
  const file = path.join(home, 'sqlite', 'codex.db');
  if (!fs.existsSync(file)) return null;
  const since = now - 26 * 3600_000;
  const db = new DatabaseSync(file, { readOnly: true, timeout: 500 });
  let runs, beats;
  try {
    runs = db.prepare(`SELECT a.id, a.name, r.thread_id AS thread, r.created_at AS at
      FROM automation_runs r JOIN automations a ON a.id = r.automation_id
      WHERE a.status = 'ACTIVE' AND r.status <> 'IN_PROGRESS' AND r.created_at BETWEEN ? AND ?
      ORDER BY r.created_at DESC`).all(since, now);
    // 한 대화에 이어 도는 예약은 automation_runs에 남지 않고 마지막으로 돌린 때만 남는다.
    beats = db.prepare(`SELECT name, target_thread_id AS thread, last_run_at AS at, 1 AS beat, 1 AS count
      FROM automations WHERE status = 'ACTIVE' AND kind = 'heartbeat' AND last_run_at BETWEEN ? AND ?`).all(since, now);
  } finally {
    db.close();
  }
  const latest = new Map();
  for (const run of runs) {
    const newer = latest.get(run.id);
    if (newer) newer.count += 1;
    else latest.set(run.id, { ...run, count: 1 });
  }
  // 대화 번호 앞 12자리는 대화를 만든 때(ms)다. 날마다 느는 기록 폴더를 다 훑지 않고 그날 폴더와 보관 폴더만 연다.
  const dirs = new Set([path.join(home, 'archived_sessions')]);
  for (const { thread } of [...runs, ...beats]) {
    const made = new Date(parseInt(String(thread).replace('-', '').slice(0, 12), 16));
    const day = [made.getFullYear(), made.getMonth() + 1, made.getDate()].map(n => String(n).padStart(2, '0'));
    dirs.add(path.join(home, 'sessions', ...day));
  }
  const logs = new Map();
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) if (name.endsWith('.jsonl')) logs.set(name.slice(-42, -6), path.join(dir, name));
  }
  const read = ({ thread, at, beat }) => {
    try { return logs.has(thread) ? turns(logs.get(thread), beat ? since : at) : null; } catch { return null; }
  };
  // 계정이 막혔거나 잘 돈 자취를 새것부터 늘어세운다. 새 대화로 도는 예약은 회차를 시작한 때로, 이어 도는 예약은 26시간 안에 끝난 차례마다 센다.
  // 끊긴 턴은 어느 쪽도 말해 주지 않아 뺀다. 앱이 묵은 회차를 보관하며 끊은 것을 풀린 것으로 보면 멈춘 예약을 놓친다(12-25 검수).
  const marks = [...runs, ...beats].flatMap(run => (read(run)?.ends || []).filter(end => end.error || end.done)
    .map(end => ({ ...end, from: run.beat ? end.at : run.at }))).sort((a, b) => b.from - a.from || b.at - a.at);
  // 계정이 막히면 앱은 이어 도는 예약의 대화를 열지도 않아 기록에 아무 사건도 남지 않는다(12-25 앱 로그의 15번과 대조). 바로 앞의 자취가
  // 계정 전체에 걸리는 까닭으로 막힌 것이고 그 사용량이 아직 풀리기 전일 때만 같은 까닭으로 본다. 막힌 때는 앞의 것을 그대로 쓴다.
  const blocked = at => {
    const error = marks.find(mark => mark.from <= at)?.error;
    return error?.account && !(error.resetsAt && error.resetsAt < at) ? error : null;
  };
  // 사용량, 요금제, 로그인으로 막힌 뒤에 잘 끝난 회차가 하나라도 있으면 그 막힘은 이미 풀린 일이다. 하루 한 번 도는 예약은 어제 막힌 것이 마지막
  // 회차로 남아 있어, 그대로 세면 다시 로그인한 뒤에도 다음 날 아침에 로그인하라고 말한다(12-25 검수).
  const freed = Math.max(0, ...marks.filter(mark => mark.done).map(mark => mark.at));
  const found = [];
  let unread = 0, known = 0;
  for (const run of [...latest.values(), ...beats]) {
    const log = read(run), ends = (log?.ends || []).filter(end => end.at >= run.at);
    // 앱은 회차를 보관하면서 턴을 끊기도 한다. 끊긴 끝은 잘된 것도 빈손도 말해 주지 않으니, 마친 턴이 없으면 남아 있는 오류를 까닭으로 본다.
    const error = ends.some(end => end.done) ? null
      : ends.find(end => end.error)?.error || (run.beat && !(log?.last >= run.at) ? blocked(run.at) : null);
    if (error && !(error.account && error.at < freed)) found.push({ ...error, ...run });
    else if (!log) unread += 1;
    if (error || ends.length) known += 1;
  }
  // 앱이 바뀌어 끝난 사건을 하나도 알아보지 못하면 멈춘 것이 없다고 답하지 않는다.
  if (latest.size && !known && !unread) throw new Error('UNKNOWN_RUN_FORMAT');
  found.sort((a, b) => b.count - a.count || a.at - b.at); // 자주 도는 예약부터
  return { unread, tasks: found.map(({ name, cause, resetsAt }) => ({ name, cause, resetsAt })) };
}

if (require.main === module) {
  try {
    // 창 없이 실행된 PowerShell이 파이프를 CP949로 읽어도 한글 예약 이름을 보존한다.
    const json = JSON.stringify(snapshot(process.argv[2]));
    console.log(json.replace(/[^\x00-\x7f]/g, ch => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0')));
  } catch (err) {
    console.error('예약 상태 조회 실패', err.code || (/^[A-Z_]+$/.test(err.message) ? err.message : 'READ_ERROR'));
    process.exitCode = 1;
  }
}

module.exports = { snapshot, stalledTasks };
