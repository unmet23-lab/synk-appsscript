'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const { snapshot, stalledTasks } = require('../tools/클로드예약/회차조회.js');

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

// GPT 앱의 폴더를 지어낸다. 예약 이름과 대화는 가짜고, 끝난 사건의 꼴만 이 앱의 실제 기록을 따랐다(unauthorized는 앱에 든 종류 이름을 보고 지었다).
const hour = 3600_000;
const now = Date.parse('2026-12-25T09:00:00+09:00');
const usage = ['usage_limit_exceeded', 'You’ve hit your usage limit. Upgrade to Pro (https://example.test/pro), visit https://example.test/usage to purchase more credits or try again at Dec 27th, 2026 11:10 AM.'];
const resetsAt = new Date(2026, 11, 27, 11, 10).getTime();
const event = (at, payload, type = 'event_msg') => JSON.stringify({ timestamp: new Date(at).toISOString(), ordinal: 1, type, payload });
const working = at => event(at, { type: 'message', role: 'assistant', content: [{ text: '지어낸 "task_complete" 비밀 대화' }] }, 'response_item');
const done = at => event(at, { type: 'task_complete', last_agent_message: '지어낸 비밀 답' });
const cut = at => event(at, { type: 'turn_aborted', reason: 'interrupted' });
const failed = (at, [info, message] = usage) => event(at, { type: 'task_complete', last_agent_message: null, error: { message, codex_error_info: info } });

function app(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'app-runs-'));
  fs.mkdirSync(path.join(home, 'sqlite'));
  const db = new DatabaseSync(path.join(home, 'sqlite', 'codex.db'));
  t.after(() => {
    db.close();
    fs.rmSync(home, { recursive: true, force: true });
  });
  db.exec(`CREATE TABLE automations (id TEXT, name TEXT, kind TEXT, status TEXT, target_thread_id TEXT, last_run_at INTEGER);
    CREATE TABLE automation_runs (automation_id TEXT, thread_id TEXT, status TEXT, created_at INTEGER);`);
  let count = 0;
  // 앱처럼 대화를 만든 때를 번호 앞 12자리에 적고, 그날 폴더나 보관 폴더에 기록을 둔다.
  const log = (lines, made, archived) => {
    const hex = made.toString(16).padStart(12, '0');
    const thread = `${hex.slice(0, 8)}-${hex.slice(8)}-7000-8000-${String(++count).padStart(12, '0')}`;
    if (!lines) return thread;
    const at = new Date(made);
    const day = [at.getFullYear(), at.getMonth() + 1, at.getDate()].map(n => String(n).padStart(2, '0'));
    const dir = archived ? path.join(home, 'archived_sessions') : path.join(home, 'sessions', ...day);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `rollout-${day.join('-')}T00-00-00-${thread}.jsonl`), lines.join('\n'));
    return thread;
  };
  // runs는 [몇 시간 전에 시작했나, 그 회차의 끝 쪽 줄, 상태]이고 줄이 null이면 대화 기록이 없다.
  const cron = (name, runs, status = 'ACTIVE') => {
    db.prepare("INSERT INTO automations VALUES (?, ?, 'cron', ?, NULL, NULL)").run(name, name, status);
    for (const [ago, lines, state = 'PENDING_REVIEW'] of runs) {
      const at = now - ago * hour;
      db.prepare('INSERT INTO automation_runs VALUES (?, ?, ?, ?)').run(name, log(lines, at, state === 'ARCHIVED'), state, at);
    }
  };
  const beat = (name, ago, lines) => db.prepare("INSERT INTO automations VALUES (?, ?, 'heartbeat', 'ACTIVE', ?, ?)")
    .run(name, name, log(lines, now - 72 * hour), now - ago * hour); // 사흘 전에 만든 대화에 이어 돈다
  return { db, home, cron, beat, read: (at = now) => stalledTasks({ home, now: at }) };
}
const ago = hours => now - hours * hour + 5000; // 회차가 시작하고 5초 뒤
const busy = ['server_overloaded', 'Selected model is at capacity. Please try a different model.'];

test('빈손으로 끝난 예약을 까닭과 풀리는 때로 가르고 자주 도는 예약부터 준다', t => {
  const { cron, read } = app(t);
  cron('요금제 문구', [[8, [failed(ago(8), ['usage_limit_exceeded', 'To use Codex with your ChatGPT plan, upgrade to Plus: https://example.test/plus.'])]]]);
  cron('못 쓰는 모델', [[7, [failed(ago(7), ['model_not_found', "The 'sample' model is not supported when using Codex with a ChatGPT account."])]]]);
  cron('로그인 401', [[6, [failed(ago(6), [{ http_connection_failed: { http_status_code: 401 } }, 'unexpected status 401 Unauthorized: Missing bearer'])]]]);
  cron('로그인 갱신', [[5, [failed(ago(5), ['unauthorized', 'Your access token could not be refreshed. Please log out and sign in again.'])]]]);
  cron('모델 과부하', [[4, [failed(ago(4), busy)]]]);
  cron('매시간', [[3, [failed(ago(3))]], [2, [failed(ago(2))]], [1, [working(ago(1)), failed(ago(1))]]]);
  const result = read();
  assert.deepEqual(result, { unread: 0, tasks: [
    { name: '매시간', cause: 'usage', resetsAt },
    { name: '요금제 문구', cause: 'plan', resetsAt: null },
    { name: '못 쓰는 모델', cause: 'plan', resetsAt: null },
    { name: '로그인 401', cause: 'login', resetsAt: null },
    { name: '로그인 갱신', cause: 'login', resetsAt: null },
    { name: '모델 과부하', cause: 'error', resetsAt: null }
  ] });
  assert.doesNotMatch(JSON.stringify(result), /비밀|example/);
});

test('마지막 회차가 잘 끝났거나 끝이 애매하거나 꺼 둔 예약은 세지 않고, 도는 회차는 앞 회차로 본다', t => {
  const { cron, read } = app(t);
  const empty = [5, [failed(ago(5), busy)]];
  cron('도는 중인데 앞이 빈손', [empty, [0.1, [working(ago(0.1))], 'IN_PROGRESS']]);
  cron('도는 중이고 앞이 정상', [[5, [done(ago(5))], 'ARCHIVED'], [0.1, [working(ago(0.1))], 'IN_PROGRESS']]);
  cron('그 뒤 잘 끝남', [empty, [1, [working(ago(1)), done(ago(1))], 'ARCHIVED']]);
  cron('일을 마치고 앱이 끊음', [empty, [1, [working(ago(1)), cut(ago(1))], 'ARCHIVED']]);
  cron('앱이 꺼져 끝이 없음', [empty, [1, [working(ago(1))]]]);
  cron('빈손이었다가 이어서 마침', [[1, [failed(ago(1)), done(ago(0.5))]]]);
  cron('마친 뒤 보관하며 끊음', [[1, [failed(ago(1)), done(ago(0.5)), cut(ago(0.4))], 'ARCHIVED']]);
  cron('꺼 둠', [[1, [failed(ago(1))]]], 'PAUSED');
  cron('26시간보다 앞', [[27, [failed(ago(27))]]]);
  assert.deepEqual(read(), { unread: 0, tasks: [{ name: '도는 중인데 앞이 빈손', cause: 'error', resetsAt: null }] });
  assert.deepEqual(read(now - 6 * hour).tasks.map(x => x.name), ['26시간보다 앞']); // 그때는 26시간 안이었다
});

test('막힌 뒤에 다른 예약이 잘 끝났으면 계정은 풀린 것으로 보고, 그 뒤에 다시 막힌 것과 그 예약만의 까닭은 그대로 말한다', t => {
  const { cron, read } = app(t);
  cron('어제 로그인으로 빈손', [[20, [failed(ago(20), ['unauthorized', 'Your access token could not be refreshed. Please log out and sign in again.'])]]]);
  cron('어제 사용량으로 빈손', [[10, [failed(ago(10))]]]);
  cron('못 쓰는 모델', [[9, [failed(ago(9), ['model_not_found', "The 'sample' model is not supported when using Codex with a ChatGPT account."])]]]);
  const names = () => read().tasks.map(x => x.name);
  assert.deepEqual(names(), ['어제 로그인으로 빈손', '어제 사용량으로 빈손', '못 쓰는 모델']);
  cron('그 뒤 잘 끝남', [[2, [done(ago(2))]]]);
  assert.deepEqual(names(), ['못 쓰는 모델']);
  cron('다시 막힘', [[1, [failed(ago(1))]]]);
  assert.deepEqual(names(), ['못 쓰는 모델', '다시 막힘']);
});

test('막히기 전에 시작한 긴 회차가 막힌 뒤에 잘 끝났어도 풀린 것이고, 풀린 막힘과 그 예약만의 까닭은 자취 없는 예약에 물려주지 않는다', t => {
  const login = ['unauthorized', 'Your access token could not be refreshed. Please log out and sign in again.'];
  const names = (...runs) => { const a = app(t); for (const [kind, ...run] of runs) a[kind](...run); return a.read().tasks.map(x => x.name); };
  const stuck = ['cron', '막힘', [[6, [failed(ago(6), login)]]]], silent = ['beat', '자취 없음', 2, [done(ago(12))]];
  const early = ['cron', '막히기 전에 끝남', [[7, [done(ago(7))]]]];
  assert.deepEqual(names(stuck, early), ['막힘']);
  assert.deepEqual(names(stuck, early, ['cron', '긴 회차', [[8, [done(ago(1))]]]]), []);
  assert.deepEqual(names(stuck, early, ['beat', '이어 도는 예약', 11, [done(ago(0.5))]]), []);
  assert.deepEqual(names(stuck, silent), ['막힘', '자취 없음']);
  assert.deepEqual(names(stuck, silent, ['beat', '그 사이 잘 끝남', 3, [done(ago(3))]]), []);
  assert.deepEqual(names(['cron', '못 쓰는 모델', [[6, [failed(ago(6), ['model_not_found', "The 'sample' model is not supported when using Codex with a ChatGPT account."])]]]], silent), ['못 쓰는 모델']);
});

test('한 대화에 이어 도는 예약은 대화가 열리지도 않은 회차를 바로 앞 예약의 까닭으로 센다', t => {
  const { cron, beat, read } = app(t);
  cron('새 대화로 도는 예약', [[6, [done(ago(6))]], [3, [failed(ago(3))]]]);
  beat('막혀서 대화가 안 열림', 2, [done(ago(12))]);
  beat('턴이 돌다 막힘', 2, [done(ago(12)), working(ago(2)), failed(ago(2))]);
  beat('기록이 압축돼 안 보임', 1, null);
  beat('잘 끝남', 7, [failed(ago(12)), working(ago(7)), done(ago(7))]);
  beat('지금 도는 중', 0.1, [done(ago(12)), working(ago(0.1))]);
  beat('막히기 전이라 까닭을 모름', 5, [done(ago(12))]);
  const result = read();
  assert.deepEqual(result.tasks.map(x => [x.name, x.cause, x.resetsAt === resetsAt]), [
    ['새 대화로 도는 예약', 'usage', true], ['막혀서 대화가 안 열림', 'usage', true], ['턴이 돌다 막힘', 'usage', true], ['기록이 압축돼 안 보임', 'usage', true]
  ]);
  assert.equal(result.unread, 0);

  // 앞 예약이 계정과 상관없는 오류로 끝났거나 사용량이 풀린 뒤라면, 열리지 않은 까닭을 알 수 없으므로 세지 않는다.
  const other = app(t);
  other.cron('모델 과부하', [[3, [failed(ago(3), busy)]]]);
  other.beat('과부하 뒤에 안 열림', 2, [done(ago(12))]);
  assert.deepEqual(other.read().tasks.map(x => x.name), ['모델 과부하']);
  const later = app(t);
  later.cron('새 대화로 도는 예약', [[3, [failed(ago(3), ['usage_limit_exceeded', 'You’ve hit your usage limit. Try again in 30 minutes.'])]]]);
  later.beat('풀린 뒤에 안 열림', 2, [done(ago(12))]);
  assert.deepEqual(later.read().tasks, [{ name: '새 대화로 도는 예약', cause: 'usage', resetsAt: ago(2.5) }]);
});

test('끊긴 회차는 풀린 것으로 보지 않고, 이어 도는 예약이 막힌 자취도 까닭으로 잇는다', t => {
  const login = ['unauthorized', 'Your access token could not be refreshed. Please log out and sign in again.'];
  const names = (...runs) => { const a = app(t); for (const [kind, ...run] of runs) a[kind](...run); return a.read().tasks.map(x => x.name); };
  const stuck = ['cron', '막힘', [[6, [failed(ago(6), login)]]]];
  // 앱은 막히기 전에 일을 마친 회차를 뒤늦게 보관하며 끊기도 하고, 사람이 멈춘 대화를 끊기도 한다
  assert.deepEqual(names(stuck, ['cron', '뒤늦게 보관', [[8, [working(ago(7.5)), cut(ago(1))], 'ARCHIVED']]]), ['막힘']);
  assert.deepEqual(names(stuck, ['beat', '사람이 멈춤', 3, [done(ago(20)), cut(ago(3))]]), ['막힘']);
  assert.deepEqual(names(stuck, ['cron', '마치고 보관', [[3, [done(ago(2)), cut(ago(1))], 'ARCHIVED']]]), []);
  // 빈손으로 끝난 회차를 보관하며 끊은 것은 잘된 것이 아니다. 오류가 앞에 있든 뒤에 있든 까닭이 남는다
  assert.deepEqual(names(['cron', '막히고 보관', [[3, [failed(ago(3), login), cut(ago(2))], 'ARCHIVED']]]), ['막히고 보관']);
  assert.deepEqual(names(['cron', '끊긴 뒤 막힘', [[3, [cut(ago(3)), failed(ago(2))], 'ARCHIVED']]]), ['끊긴 뒤 막힘']);
  const early = ['cron', '앞서 잘 끝남', [[6, [done(ago(6))]]]], silent = ['beat', '자취 없음', 2, [done(ago(20))]];
  assert.deepEqual(names(early, ['beat', '이어 돌다 막힘', 3, [failed(ago(3))]], silent), ['이어 돌다 막힘', '자취 없음']);
  assert.deepEqual(names(early, ['beat', '앞 차례에 막힘', 1, [done(ago(20)), failed(ago(3))]]), ['앞 차례에 막힘']);
  assert.deepEqual(names(early, ['beat', '이어 돌다 막힘', 3, [failed(ago(3), busy)]], silent), ['이어 돌다 막힘']);
});

test('못 찾은 기록은 따로 세고, 알아볼 수 없는 기록은 던지며, 앱이 없는 PC는 null이다', t => {
  const some = app(t);
  some.cron('기록 없음', [[2, null]]);
  some.cron('정상', [[1, [done(ago(1))]]]);
  assert.deepEqual(some.read(), { unread: 1, tasks: [] });

  // 앱이 끊어 보관한 회차도 알아본 끝이라, 그런 회차만 있어도 꼴이 바뀐 것으로 보지 않는다.
  const archived = app(t);
  archived.cron('일을 마치고 앱이 끊음', [[1, [working(ago(1)), cut(ago(1))], 'ARCHIVED']]);
  assert.deepEqual(archived.read(), { unread: 0, tasks: [] });

  const changed = app(t);
  changed.cron('사건 이름이 바뀜', [[1, [event(ago(1), { type: 'turn_finished', failure: 'usage' })]]]);
  assert.throws(() => changed.read(), /UNKNOWN_RUN_FORMAT/);
  changed.db.exec('ALTER TABLE automation_runs RENAME TO runs_v2');
  assert.throws(() => changed.read());

  const quiet = app(t);
  assert.deepEqual(quiet.read(), { unread: 0, tasks: [] });
  assert.equal(stalledTasks({ home: path.join(quiet.home, 'missing'), now }), null);
});

test('큰 대화 기록은 끝 쪽만 읽고, 잘린 첫 줄과 아직 쓰는 끝 줄을 건너뛴다', t => {
  const { cron, read } = app(t);
  const big = event(ago(1), { type: 'message', text: '가'.repeat(1024 * 1024) }, 'response_item');
  cron('큰 기록', [[1, [big, failed(ago(1)), '{"timestamp":"2026-12-25T00:00:0']]]);
  const reads = t.mock.method(fs, 'readSync');
  assert.deepEqual(read().tasks.map(x => x.name), ['큰 기록']);
  assert.ok(reads.mock.calls.length > 0);
  for (const { arguments: [, , , length] } of reads.mock.calls) assert.ok(length <= 256 * 1024, String(length));
});
