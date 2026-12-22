'use strict';

// Codex 프로젝트 예약의 시작 자료만 모은다. 실행, 잠금, 승인, 완료 판정은 하지 않는다.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const C = require('./lib/공통.js');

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
  file = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sqlite', 'codex.db')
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

module.exports = { snapshot };
