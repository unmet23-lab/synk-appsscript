'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const { snapshot } = require('../tools/클로드예약/회차조회.js');

function fixture(t, id = 'synk-daily-lab') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sched-read-'));
  const file = path.join(dir, 'fixture.db');
  const db = new DatabaseSync(file);
  t.after(() => {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  db.exec(`CREATE TABLE automations (id TEXT, prompt TEXT, kind TEXT, status TEXT);
    CREATE TABLE automation_runs (automation_id TEXT, thread_id TEXT, status TEXT, created_at INTEGER);`);
  const add = db.prepare("INSERT INTO automations VALUES (?, ?, 'cron', ?)");
  add.run('one', 'private disabled-' + id + '.flag', 'ACTIVE');
  add.run('two', 'disabled-' + id + '-versions.flag', 'ACTIVE');
  add.run('old', 'disabled-' + id + '.flag', 'PAUSED');
  const state = path.join(dir, 'state.json');
  fs.writeFileSync(state, JSON.stringify({ schema: 'synk-claude-sched-state/v1', tasks: { [id]: {
    lastRunAt: '2026-12-20T01:00:00Z', lastStatus: 'disabled', lastExitCode: 0, lastLogFile: 'private'
  } } }));
  const mark = name => fs.writeFileSync(path.join(dir, name + '.flag'), '');
  return { db, state, dir, mark, read: () => snapshot(id, { dir, file, threadId: 'current' }) };
}

test('현재 대화와 다른 회차를 구분하고 최근 세 건 밖의 실행도 센다', t => {
  const { db, read, mark } = fixture(t);
  mark('disabled-synk-daily-lab');
  const add = db.prepare('INSERT INTO automation_runs VALUES (?, ?, ?, ?)');
  add.run('one', 'other', 'IN_PROGRESS', 1);
  add.run('two', 'unrelated', 'IN_PROGRESS', 2);
  for (let i = 3; i < 7; i++) add.run('one', 'private-' + i, 'ARCHIVED', i);
  add.run('one', 'current', 'IN_PROGRESS', 7);
  const result = read();
  assert.deepEqual(result.flags, { individual: true, global: false, restored: false });
  assert.equal(result.codex.self, 'IN_PROGRESS');
  assert.equal(result.codex.otherRunning, 1);
  assert.deepEqual(result.codex.recent.map(([when]) => Date.parse(when)), [6, 5, 4]);
  assert.doesNotMatch(JSON.stringify(result), /private/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM automation_runs').get().n, 7);
});

test('공용 중지와 복귀 표시를 개별 중지와 구분하고 호출마다 다시 읽는다', t => {
  const { mark, read } = fixture(t, 'origin-build-shift');
  assert.equal(read().flags.sharedDisabled, false);
  for (const f of ['disabled', 'disabled-origin-build', 'restored-origin-build', 'restored-origin-build-shift']) mark(f);
  assert.deepEqual(read().flags, {
    individual: false, global: true, restored: true, sharedDisabled: true, sharedRestored: true
  });
  assert.equal(read().codex.self, null);
});

test('없는 예약, 중복된 예약, 잘못된 상태 파일은 실행 없음으로 처리하지 않는다', t => {
  const { db, read, state, dir } = fixture(t);
  assert.throws(() => snapshot('../other', { dir }), /INVALID_ID/);
  assert.throws(() => snapshot('not-in-catalog', { dir }), /UNKNOWN_ID/);
  db.exec("INSERT INTO automations SELECT 'dup', prompt, kind, status FROM automations WHERE id='one'");
  assert.throws(read, /AMBIGUOUS_AUTOMATION/);
  db.exec('DELETE FROM automations');
  assert.throws(read, /AMBIGUOUS_AUTOMATION/);
  fs.writeFileSync(state, '{}');
  assert.throws(read, /MISSING_RUN_STATE/);
  fs.writeFileSync(state, '{');
  assert.throws(read);
});

test('첫 실행 전의 빈 기록은 중지 또는 성공으로 간주하지 않는다', t => {
  const { read, state } = fixture(t);
  fs.writeFileSync(state, JSON.stringify({ schema: 'synk-claude-sched-state/v1', tasks: {} }));
  assert.equal(read().previousRunner, null);
  fs.unlinkSync(state);
  assert.throws(read, /MISSING_RUN_STATE/);
});
