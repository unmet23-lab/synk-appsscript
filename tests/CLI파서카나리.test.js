'use strict';
// 일일 Claude CLI 파서 카나리(tools/lib/CLI파서카나리.js) 시험 — 12-12 설계 A3.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 카나리 = require('../tools/lib/CLI파서카나리.js');
const { acquireActiveSession } = require('../desktop/src/claude-auth-lock.cjs');

const 지금 = new Date('2026-12-12T00:00:00.000Z'); // KST 12-12 09:00
const 하루 = 864e5, 시간 = 3600e3;
const 정상출력 = [
  'You are currently using your subscription to power your Claude Code usage',
  '',
  'Current session: 12% used · resets 1pm (Asia/Seoul)',
  'Current week (all models): 10% used · day 3 of 7 · resets Dec 17, 11am (Asia/Seoul)',
  'Current week (Fable): 7% used · resets Dec 17, 11am (Asia/Seoul)',
].join('\n');

const 임시들 = [];
test.after(() => { for (const d of 임시들) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* 이미 지움 */ } } });

// 솔리오 데이터 폴더 모양: board.json + accounts/<folder>/.credentials.json
function 판만들기(계정들) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-canary-'));
  임시들.push(root);
  const rows = [];
  for (const [i, 계정] of 계정들.entries()) {
    const folder = `claude-${String(i).padStart(8, 'a')}`;
    const dir = path.join(root, 'accounts', folder);
    fs.mkdirSync(dir, { recursive: true });
    if (계정.만료 !== null) {
      fs.writeFileSync(path.join(dir, '.credentials.json'), JSON.stringify({ claudeAiOauth: {
        accessToken: `AT-${i}`, refreshToken: `RT-${i}`, expiresAt: 지금.getTime() + 계정.만료, refreshTokenExpiresAt: 지금.getTime() + 20 * 하루,
      } }));
    }
    rows.push({ id: `r${i}`, service: 'claude', source: 'auto', state: 계정.state || 'ok', folder, live: { weekly: { usedPercent: 계정.사용률 } } });
  }
  rows.push({ id: 'g', service: 'gpt', source: 'auto', state: 'ok', folder: null });
  fs.writeFileSync(path.join(root, 'board.json'), JSON.stringify({ rows }));
  return { root, dir: i => path.join(root, 'accounts', rows[i].folder), folder: i => rows[i].folder, 상태파일: path.join(root, 'state', 'canary.json') };
}

// 가짜 claude: 부른 폴더와 그 폴더의 로그인 파일을 적어 두고, 정한 답을 준다.
function 가짜claude(답 = () => ({ code: 0, out: 정상출력, err: '' })) {
  const 부름 = [];
  const 실행 = async (args, { configDir = null } = {}) => {
    if (args[0] === '--version') return { code: 0, out: '2.1.346 (Claude Code)\n', err: '' };
    const 파일 = configDir && path.join(configDir, '.credentials.json');
    부름.push({ args, configDir, oauth: 파일 && fs.existsSync(파일) ? JSON.parse(fs.readFileSync(파일, 'utf8')).claudeAiOauth : null });
    return 답({ args, configDir, 차례: 부름.length });
  };
  return { 실행, 부름 };
}

test('1순위: accessToken이 남은 가장 여유 있는 계정을 refreshToken 없는 격리 폴더에서 읽고 원본은 건드리지 않는다', async () => {
  const 판 = 판만들기([{ 만료: 3 * 시간, 사용률: 70 }, { 만료: 3 * 시간, 사용률: 20 }, { 만료: 60e3, 사용률: 5 }]);
  const 원본 = fs.readFileSync(path.join(판.dir(1), '.credentials.json'));
  const c = 가짜claude();
  const r = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: c.실행, 지금 });
  assert.deepEqual([r.status, r.mode, r.account, r.usedPercent, r.cliVersion], ['ok', 'ephemeral', 판.folder(1), 10, '2.1.346 (Claude Code)']);
  assert.equal(c.부름.length, 1);
  assert.match(c.부름[0].configDir, /claude-read-/);
  assert.deepEqual([c.부름[0].oauth.accessToken, c.부름[0].oauth.refreshToken], ['AT-1', '']);
  assert.equal(fs.existsSync(c.부름[0].configDir), false);
  assert.ok(fs.readFileSync(path.join(판.dir(1), '.credentials.json')).equals(원본));
  assert.equal(카나리.아침점검이벤트(r), null);
  assert.equal(JSON.parse(fs.readFileSync(판.상태파일, 'utf8')).consecutiveSkippedDays, 0);
});

test('2순위: 밤새 모든 계정이 만료되면 락을 잡은 첫 계정의 원본 폴더로 한 번 갱신해 읽고, 활성 세션 계정은 건너뛴다', async () => {
  const 판 = 판만들기([{ 만료: -시간, 사용률: 10 }, { 만료: -시간, 사용률: 40 }]);
  const 세션 = await acquireActiveSession(판.dir(0), { purpose: 'test-session' });
  try {
    const c = 가짜claude();
    const r = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: c.실행, 지금 });
    assert.deepEqual([r.status, r.mode, r.account], ['ok', 'locked-refresh', 판.folder(1)]);
    assert.deepEqual(c.부름.map(x => x.configDir), [판.dir(1)]);
  } finally { await 세션.release(); }
});

test('모든 계정이 다른 작업 중이면 원본을 부르지 않고 skipped, 같은 날은 한 번만 세고 연속 2일째에 경보한다', async () => {
  const 판 = 판만들기([{ 만료: -시간, 사용률: 10 }]);
  const 세션 = await acquireActiveSession(판.dir(0), { purpose: 'test-session' });
  try {
    const c = 가짜claude();
    const 첫날 = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: c.실행, 지금 });
    assert.deepEqual([첫날.status, 첫날.reason, 첫날.consecutiveSkipped, 첫날.alertSkipped], ['skipped', 'all-busy', 1, false]);
    assert.equal(c.부름.length, 0);
    assert.equal(카나리.아침점검이벤트(첫날), null);
    const 같은날 = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: c.실행, 지금: new Date(지금.getTime() + 2 * 시간) });
    assert.equal(같은날.consecutiveSkipped, 1);
    const 다음날 = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: c.실행, 지금: new Date(지금.getTime() + 하루) });
    assert.deepEqual([다음날.consecutiveSkipped, 다음날.alertSkipped], [2, true]);
    const 이벤트 = 카나리.아침점검이벤트(다음날);
    assert.deepEqual([이벤트.id, 이벤트.kind, 이벤트.needs_attention, 이벤트.notify, 이벤트.title],
      ['cli-parser-canary-skipped', 'cli_parser_canary', true, true, 'Claude CLI 파서 카나리 연속 2일 건너뜀']);
  } finally { await 세션.release(); }
  // 정상으로 읽히면 연속 날 수를 되돌린다.
  const 회복 = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: 가짜claude().실행, 지금: new Date(지금.getTime() + 2 * 하루) });
  assert.equal(회복.status, 'ok');
  assert.equal(JSON.parse(fs.readFileSync(판.상태파일, 'utf8')).consecutiveSkippedDays, 0);
});

test('정상 계정이 없거나 CLI가 없으면 skipped다', async () => {
  const 판 = 판만들기([{ 만료: 3 * 시간, 사용률: 10, state: 'needs-login' }]);
  const r = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: 가짜claude().실행, 지금 });
  assert.deepEqual([r.status, r.reason], ['skipped', 'no-healthy-account']);
  const 없음 = await 카나리.실행({ 구독폴더: null, 상태파일: 판.상태파일, claude실행: 가짜claude().실행, 지금, dryRun: true });
  assert.deepEqual([없음.status, 없음.reason], ['skipped', 'no-subscriptions']);
});

test('오프라인 · 5xx · 429 · 시간 초과는 transient로 두고, 정상 응답 표지가 있는데 못 읽을 때만 format-broken으로 경보한다', async () => {
  const 판 = 판만들기([{ 만료: 3 * 시간, 사용률: 10 }]);
  const 한번 = async 답 => 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: 가짜claude(() => 답).실행, 지금 });
  for (const 답 of [
    { code: 1, out: '', err: 'API Error: Connection error.\n' },
    { code: 1, out: 'API Error: 500 {"type":"error","error":{"type":"api_error"}}\n', err: '' },
    { code: 1, out: 'API Error: 429 {"type":"error","error":{"type":"rate_limit_error"}}\n', err: '' },
    { code: -2, out: '', err: '' },
    { code: 0, out: 'Total cost: $0.0000\n', err: '' },
  ]) {
    const r = await 한번(답);
    assert.equal(r.status, 'transient', JSON.stringify(답));
    assert.equal(카나리.아침점검이벤트(r), null);
  }
  // 2차 안전망도 못 읽는 새 꼴 — 솔리오 파서가 깨진다.
  const 깨짐 = await 한번({ code: 0, out: 'You are currently using your subscription to power your Claude Code usage\n\nCurrent week (all models): ten percent\n', err: '' });
  assert.deepEqual([깨짐.status, 깨짐.reason], ['format-broken', 'usage-weekly-parser']);
  const 이벤트 = 카나리.아침점검이벤트(깨짐);
  assert.deepEqual([이벤트.id, 이벤트.kind, 이벤트.needs_attention, 이벤트.notify, 이벤트.title],
    ['cli-parser-canary', 'cli_parser_canary', true, true, 'Claude CLI /usage 출력 형식 변경 감지']);
  assert.match(이벤트.detail, /2\.1\.346/);
  // 솔리오 2차 안전망은 읽지만 공모지도 한 줄 패턴이 깨지는 꼴도 잡는다.
  const 공모 = await 한번({ code: 0, out: 'You are currently using your subscription\n\nCurrent week (all models) · day 3 of 7\n50% used\nResets Dec 18 at 9am\n', err: '' });
  assert.deepEqual([공모.status, 공모.reason], ['format-broken', 'contest-weekly-pattern']);
  // 같은 꼴이어도 비정상 종료면 오탐하지 않는다.
  assert.equal((await 한번({ code: 1, out: 'You are currently using your subscription\n\nCurrent week (all models): ten percent\n', err: '' })).status, 'transient');
  // 첫 줄 구독 안내만 있고 사용량 줄 머리가 없는 응답은 형식 변경으로 오탐하지 않는다.
  assert.equal((await 한번({ code: 0, out: 'You are currently using your subscription\n\nWeekly: 십 퍼센트\n', err: '' })).status, 'transient');
});

test('마른실행은 상태 파일을 쓰지 않는다', async () => {
  const 판 = 판만들기([{ 만료: -시간, 사용률: 10 }]);
  const 세션 = await acquireActiveSession(판.dir(0), { purpose: 'test-session' });
  try {
    const r = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: 가짜claude().실행, 지금, dryRun: true });
    assert.equal(r.status, 'skipped');
    assert.equal(fs.existsSync(판.상태파일), false);
  } finally { await 세션.release(); }
});

// ── 아스트라 GA4 · GA7 · GA9 · GA11 · 카본 A4 · A7 · UI A1~A3 (트랙 A r2) ──
test('마른실행은 모든 계정이 만료돼 락이 비어 있어도 원본 폴더로 claude를 부르지 않는다', async () => {
  const 판 = 판만들기([{ 만료: -시간, 사용률: 10 }, { 만료: -시간, 사용률: 30 }]);
  const 원본 = fs.readFileSync(path.join(판.dir(0), '.credentials.json'));
  const c = 가짜claude();
  const r = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: c.실행, 지금, dryRun: true });
  assert.deepEqual([r.status, r.reason], ['skipped', 'dry-run-expired']);
  assert.equal(c.부름.length, 0);
  assert.ok(fs.readFileSync(path.join(판.dir(0), '.credentials.json')).equals(원본));
  assert.equal(fs.existsSync(판.상태파일), false);
});

test('분류: 부분 출력 뒤 시간 초과는 transient, 로그인 기한 끝 · 조회 실패는 형식 변경보다 먼저 가른다', () => {
  const ms = 지금.getTime();
  assert.deepEqual(카나리.분류({ code: -2, out: 정상출력, err: '' }, ms), { status: 'transient', reason: 'timeout' });
  assert.deepEqual(카나리.분류({ code: 0, out: 'You are currently using your subscription to power your Claude Code usage\n\nWarning: this sign-in may have ended between 12-01 and now.\n\nCurrent week (all models)\n', err: '' }, ms),
    { status: 'login', reason: 'needs-login' });
  assert.deepEqual(카나리.분류({ code: 0, out: 'You are currently using your subscription to power your Claude Code usage\n\nCurrent week (all models)\nCould not load usage data.\n', err: '' }, ms),
    { status: 'transient', reason: 'usage-load-failed' });
  assert.deepEqual(카나리.분류({ code: 0, out: 'You are currently using your subscription to power your Claude Code usage\n\nCould not load usage data.\n', err: '' }, ms),
    { status: 'transient', reason: 'usage-load-failed' });
  assert.equal(카나리.분류({ code: 0, out: 정상출력, err: '' }, ms).status, 'ok');
});

test('UTF-8 BOM이 붙은 board.json과 상태 파일도 읽는다', async () => {
  const 판 = 판만들기([{ 만료: 3 * 시간, 사용률: 10 }]);
  const board = path.join(판.root, 'board.json');
  fs.writeFileSync(board, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), fs.readFileSync(board)]));
  assert.deepEqual([...fs.readFileSync(board).subarray(0, 3)], [0xef, 0xbb, 0xbf], '실제 UTF-8 BOM 바이트가 기록됐다');
  const r = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: 가짜claude().실행, 지금 });
  assert.deepEqual([r.status, r.account], ['ok', 판.folder(0)]);
  // BOM 붙은 상태 파일: KST 어제 건너뜀 1일 → 오늘 건너뛰면 2일째로 이어 센다.
  const 빈판 = 판만들기([{ 만료: 3 * 시간, 사용률: 10, state: 'needs-login' }]);
  fs.mkdirSync(path.dirname(빈판.상태파일), { recursive: true });
  fs.writeFileSync(빈판.상태파일, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(JSON.stringify({ consecutiveSkippedDays: 1, lastSkippedDay: '2026-12-11' }), 'utf8')]));
  assert.deepEqual([...fs.readFileSync(빈판.상태파일).subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const s = await 카나리.실행({ 구독폴더: 빈판.root, 상태파일: 빈판.상태파일, claude실행: 가짜claude().실행, 지금 });
  assert.deepEqual([s.status, s.consecutiveSkipped, s.alertSkipped], ['skipped', 2, true]);
});

test('연속 건너뜀은 KST 어제에 건너뛴 기록이 있을 때만 이어 세고, 3일 연속이면 제목도 3일이다', async () => {
  const 판 = 판만들기([{ 만료: 3 * 시간, 사용률: 10, state: 'needs-login' }]);
  const 한번 = 날 => 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: 가짜claude().실행, 지금: new Date(지금.getTime() + 날 * 하루) });
  // 하루 비면(12-10 기록 → 12-12) 1일부터 다시 센다.
  fs.mkdirSync(path.dirname(판.상태파일), { recursive: true });
  fs.writeFileSync(판.상태파일, JSON.stringify({ consecutiveSkippedDays: 5, lastSkippedDay: '2026-12-10' }));
  const 끊김 = await 한번(0);
  assert.deepEqual([끊김.consecutiveSkipped, 끊김.alertSkipped], [1, false]);
  assert.equal((await 한번(1)).consecutiveSkipped, 2);
  const 셋째 = await 한번(2);
  assert.deepEqual([셋째.consecutiveSkipped, 셋째.alertSkipped], [3, true]);
  const 이벤트 = 카나리.아침점검이벤트(셋째);
  assert.equal(이벤트.title, 'Claude CLI 파서 카나리 연속 3일 건너뜀');
  assert.match(이벤트.detail, /^3일째/);
  // 그 사이 transient가 낀 날은 0으로 되돌려, 다음 건너뜀은 1일부터다.
  fs.writeFileSync(판.상태파일, JSON.stringify({ consecutiveSkippedDays: 0, lastSkippedDay: null }));
  assert.equal((await 한번(4)).consecutiveSkipped, 1);
  const 판2 = 판만들기([{ 만료: 3 * 시간, 사용률: 10 }]);
  const 일시 = await 카나리.실행({ 구독폴더: 판2.root, 상태파일: 판2.상태파일, claude실행: 가짜claude(() => ({ code: 1, out: '', err: 'API Error: Connection error.' })).실행, 지금 });
  assert.equal(일시.status, 'transient');
  const 저장 = JSON.parse(fs.readFileSync(판2.상태파일, 'utf8'));
  assert.deepEqual([저장.consecutiveSkippedDays, 저장.lastSkippedDay], [0, null]);
});

test('CLI가 없으면 cli-missing으로 건너뛴다', async () => {
  const 판 = 판만들기([{ 만료: 3 * 시간, 사용률: 10 }]);
  const r = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude경로찾기: () => null, 지금, dryRun: true });
  assert.deepEqual([r.status, r.reason], ['skipped', 'cli-missing']);
});

test('다른 작업 중이라 잠시 비켜 선(busy) 계정도 후보로 읽는다', async () => {
  const 판 = 판만들기([{ 만료: 3 * 시간, 사용률: 10, state: 'error' }]);
  const board = path.join(판.root, 'board.json');
  const b = JSON.parse(fs.readFileSync(board, 'utf8'));
  b.rows[0].errorKind = 'busy';
  fs.writeFileSync(board, JSON.stringify(b));
  const r = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: 가짜claude().실행, 지금 });
  assert.deepEqual([r.status, r.account], ['ok', 판.folder(0)]);
  // 다른 오류 갈래는 후보가 아니다.
  b.rows[0].errorKind = 'transient';
  fs.writeFileSync(board, JSON.stringify(b));
  assert.equal((await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: 가짜claude().실행, 지금 })).reason, 'no-healthy-account');
});

// ── 트랙 A r3: 아스트라 GA4 · GA5 · GA6 · 카본 A1 · A2 · A4 ──
test('분류: 일부 숫자가 있어도 조회 실패 · 비정상 종료는 transient이고, 세션 줄을 못 읽으면 usage-session-parser다', () => {
  const ms = 지금.getTime();
  assert.deepEqual(카나리.분류({ code: 0, out: 'Current session: 12% used\nCurrent week (all models)\nCould not load usage data.\n', err: '' }, ms),
    { status: 'transient', reason: 'usage-load-failed' });
  const 세션깨짐 = 카나리.분류({ code: 0, out: 'Current session: twelve percent\nCurrent week (all models): 10% used · resets Dec 17, 11am\n', err: '' }, ms);
  assert.deepEqual([세션깨짐.status, 세션깨짐.reason], ['format-broken', 'usage-session-parser']);
  assert.deepEqual(카나리.분류({ code: 1, out: 정상출력, err: '' }, ms), { status: 'transient', reason: 'exit-1' });
  assert.deepEqual(카나리.분류({ code: 0, out: 'Error: Invalid API key\n', err: '' }, ms), { status: 'login', reason: 'needs-login' });
  assert.deepEqual(카나리.분류({ code: 0, out: 'Total cost: $0.0000\n', err: '' }, ms), { status: 'transient', reason: 'empty-output' });
});

test('형식을 못 읽은(parse-format) 계정도 카나리 후보로 다시 확인한다', async () => {
  const 판 = 판만들기([{ 만료: 3 * 시간, 사용률: 10, state: 'error' }]);
  const board = path.join(판.root, 'board.json');
  const b = JSON.parse(fs.readFileSync(board, 'utf8'));
  b.rows[0].errorKind = 'parse-format';
  fs.writeFileSync(board, JSON.stringify(b));
  const c = 가짜claude();
  const r = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: c.실행, 지금 });
  assert.deepEqual([r.status, r.mode, r.account], ['ok', 'ephemeral', 판.folder(0)]);
  assert.equal(c.부름.length, 1);
});

test('신선한 첫 후보가 조기 철회(login)로 끝나면 둘째 신선한 후보를 격리 폴더로 먼저 시도한다(마른실행 포함)', async () => {
  for (const dryRun of [true, false]) {
    const 판 = 판만들기([{ 만료: 3 * 시간, 사용률: 10 }, { 만료: 3 * 시간, 사용률: 30 }]);
    const 원본 = [0, 1].map(i => fs.readFileSync(path.join(판.dir(i), '.credentials.json')));
    const c = 가짜claude(({ 차례 }) => 차례 === 1 ? { code: 1, out: '', err: 'OAuth token has expired.' } : { code: 0, out: 정상출력, err: '' });
    const r = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: c.실행, 지금, dryRun });
    assert.deepEqual([r.status, r.mode, r.account], ['ok', 'ephemeral', 판.folder(1)], `dryRun=${dryRun}`);
    assert.equal(c.부름.length, 2);
    assert.ok(c.부름.every(x => /claude-read-/.test(x.configDir) && x.oauth.refreshToken === ''), JSON.stringify(c.부름));
    assert.deepEqual(c.부름.map(x => x.oauth.accessToken), ['AT-0', 'AT-1']);
    for (const i of [0, 1]) assert.ok(fs.readFileSync(path.join(판.dir(i), '.credentials.json')).equals(원본[i]), '원본은 건드리지 않는다');
  }
});

test('시간 초과로 끊은 자식이 아직 닫히지 않았으면(종료됨: false) 격리 폴더와 원본 락을 실제 종료까지 쥐고 있는다', async () => {
  const { acquireAuthLock } = require('../desktop/src/claude-auth-lock.cjs');
  const 미결 = () => { let 풀기; const p = new Promise(r => { 풀기 = r; }); return { p, 풀기 }; };
  const 잠시 = () => new Promise(r => setTimeout(r, 30));

  // 격리 경로: 격리 폴더는 close 전까지 남고, close 뒤 지운다.
  const 판 = 판만들기([{ 만료: 3 * 시간, 사용률: 10 }]);
  const 닫힘 = 미결();
  const c = 가짜claude(() => ({ code: -2, out: '', err: '', 종료됨: false, 종료대기: 닫힘.p }));
  const r = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: c.실행, 지금 });
  assert.deepEqual([r.status, r.reason, r.mode], ['transient', 'timeout', 'ephemeral']);
  const 격리폴더 = c.부름[0].configDir;
  assert.equal(fs.existsSync(격리폴더), true, 'close 전에는 격리 폴더를 지우지 않는다');
  닫힘.풀기(); await 잠시();
  assert.equal(fs.existsSync(격리폴더), false, 'close 뒤에 지운다');

  // 원본 락 경로: 락은 close 전까지 쥐고 있고, close 뒤 놓는다.
  const 판2 = 판만들기([{ 만료: -시간, 사용률: 10 }]);
  const 닫힘2 = 미결();
  const c2 = 가짜claude(() => ({ code: -2, out: '', err: '', 종료됨: false, 종료대기: 닫힘2.p }));
  const r2 = await 카나리.실행({ 구독폴더: 판2.root, 상태파일: 판2.상태파일, claude실행: c2.실행, 지금 });
  assert.deepEqual([r2.status, r2.reason, r2.mode], ['transient', 'timeout', 'locked-refresh']);
  const 시도 = async () => { const l = await acquireAuthLock(판2.dir(0), { purpose: 'probe', waitForSessions: false, timeoutMs: 200 }); if (l.ok) await l.release(); return l.ok; };
  assert.equal(await 시도(), false, 'close 전에는 락을 놓지 않는다');
  닫힘2.풀기(); await 잠시();
  assert.equal(await 시도(), true, 'close 뒤에 락을 놓는다');

  // 종료가 확인된 시간 초과(종료됨: true)는 곧바로 정리한다.
  const 판3 = 판만들기([{ 만료: 3 * 시간, 사용률: 10 }]);
  const c3 = 가짜claude(() => ({ code: -2, out: '', err: '', 종료됨: true, 종료대기: Promise.resolve() }));
  await 카나리.실행({ 구독폴더: 판3.root, 상태파일: 판3.상태파일, claude실행: c3.실행, 지금 });
  assert.equal(fs.existsSync(c3.부름[0].configDir), false);
});


/* ---------- 트랙 A v2-r3: 아스트라 v2-r2 GA1(Q4) — 기본 실행의 spawn 전 실패와 kill 실패 error를 나눈다 ---------- */
// 가짜 자식: started면 spawn 이벤트를 내고, kill()은 실제 kill 실패처럼 error 이벤트만 낸다(close는 시험이 직접 낸다).
function 가짜띄우기(답 = () => ({ started: true })) {
  const 자식들 = [];
  const 띄우기 = (command, argv) => {
    const { EventEmitter } = require('node:events');
    const { PassThrough } = require('node:stream');
    const child = new EventEmitter();
    child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.pid = undefined;
    child.kills = 0;
    child.kill = () => { child.kills++; setImmediate(() => child.emit('error', new Error('kill EPERM'))); return false; };
    const 정함 = 답({ command, argv, joined: [command, ...argv].join(' ') });
    자식들.push({ child, argv });
    setImmediate(() => {
      if (!정함.started) { child.emit('error', Object.assign(new Error('spawn claude ENOENT'), { code: 'ENOENT' })); return; }
      child.emit('spawn');
      if (정함.out != null) { child.stdout.write(정함.out); setImmediate(() => child.emit('close', 정함.code ?? 0)); }
    });
    return child;
  };
  return { 띄우기, 자식들 };
}

test('GA1: 기본 실행은 spawn 전 실행 실패(ENOENT)만 곧바로 종료로 본다', async () => {
  const f = 가짜띄우기(() => ({ started: false }));
  const 실행 = 카나리.기본claude실행('claude', { spawn: f.띄우기, 안전망ms: 50 });
  const r = await 실행(['-p', '/usage'], { timeoutMs: 5000 });
  assert.equal(r.code, -1);
  assert.match(r.err, /ENOENT/);
  assert.equal(r.종료됨, true);
});

test('GA1: 시간 초과 뒤 kill이 error를 내도 close 전에는 종료됨: false이고, 락 · 격리 폴더를 close까지 쥔다', async () => {
  const { acquireAuthLock } = require('../desktop/src/claude-auth-lock.cjs');
  const 잠시 = (ms = 30) => new Promise(r => setTimeout(r, ms));

  // 함수 단위: kill 실패 error로 끝나지 않고, 안전망이 종료됨: false · 종료대기로 마친다. close가 와야 종료대기가 풀린다.
  {
    const f = 가짜띄우기();
    const r = await 카나리.기본claude실행('claude', { spawn: f.띄우기, 안전망ms: 50 })(['-p', '/usage'], { timeoutMs: 20 });
    const { child } = f.자식들[0];
    assert.equal(child.kills, 1, '시간 초과에 kill을 불렀다');
    assert.deepEqual([r.code, r.종료됨], [-2, false]);
    let 풀림 = false; r.종료대기.then(() => { 풀림 = true; });
    await 잠시(); assert.equal(풀림, false, 'kill 실패 error는 종료 확정이 아니다');
    child.emit('close', null); await 잠시();
    assert.equal(풀림, true, 'close 뒤에 종료대기가 풀린다');
  }

  // 시간 초과 없이 이미 떠 있는 자식의 error도 종료로 보지 않고 close를 기다린다.
  {
    const f = 가짜띄우기();
    let 끝남 = false;
    const 약속 = 카나리.기본claude실행('claude', { spawn: f.띄우기, 안전망ms: 50 })(['-p', '/usage'], { timeoutMs: 5000 }).then(r => { 끝남 = true; return r; });
    await 잠시(); f.자식들[0].child.emit('error', new Error('kill EPERM')); await 잠시();
    assert.equal(끝남, false, '떠 있는 자식의 error로 마치지 않는다');
    f.자식들[0].child.stdout.write(정상출력); f.자식들[0].child.emit('close', 0);
    const r = await 약속;
    assert.deepEqual([r.code, r.종료됨], [0, true]);
  }

  // 실행 경로: --version은 곧바로 답하고 /usage는 걸려 시간 초과된다. 실제 기본 실행을 짧은 시간 초과로 감싸 쓴다.
  const 감싸기 = f => {
    const 기본 = 카나리.기본claude실행('claude', { spawn: f.띄우기, 안전망ms: 50 });
    return (args, opts = {}) => 기본(args, { ...opts, timeoutMs: args[0] === '--version' ? opts.timeoutMs : 20 });
  };
  const 답 = ({ joined }) => joined.includes('--version') ? { started: true, out: '2.1.346 (Claude Code)\n' } : { started: true };
  const 마지막자식 = f => f.자식들.filter(x => x.argv.includes('/usage')).at(-1).child;

  // 격리 경로: 격리 폴더는 close 전까지 남고, close 뒤 지운다.
  const 판 = 판만들기([{ 만료: 3 * 시간, 사용률: 10 }]);
  const 격리뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-canary-eph-')); 임시들.push(격리뿌리);
  const f1 = 가짜띄우기(답);
  const r1 = await 카나리.실행({ 구독폴더: 판.root, 상태파일: 판.상태파일, claude실행: 감싸기(f1), 지금, ephemeralRoot: 격리뿌리 });
  assert.deepEqual([r1.status, r1.reason, r1.mode], ['transient', 'timeout', 'ephemeral']);
  const 남은 = () => fs.readdirSync(격리뿌리).filter(n => /claude-read-/.test(n));
  assert.equal(마지막자식(f1).kills, 1);
  assert.equal(남은().length, 1, 'close 전에는 격리 폴더를 지우지 않는다');
  마지막자식(f1).emit('close', null); await 잠시();
  assert.equal(남은().length, 0, 'close 뒤에 지운다');

  // 원본 락 경로: 락은 close 전까지 쥐고 있고, close 뒤 놓는다.
  const 판2 = 판만들기([{ 만료: -시간, 사용률: 10 }]);
  const f2 = 가짜띄우기(답);
  const r2 = await 카나리.실행({ 구독폴더: 판2.root, 상태파일: 판2.상태파일, claude실행: 감싸기(f2), 지금 });
  assert.deepEqual([r2.status, r2.reason, r2.mode], ['transient', 'timeout', 'locked-refresh']);
  const 시도 = async () => { const l = await acquireAuthLock(판2.dir(0), { purpose: 'probe', waitForSessions: false, timeoutMs: 200 }); if (l.ok) await l.release(); return l.ok; };
  assert.equal(await 시도(), false, 'close 전에는 락을 놓지 않는다');
  마지막자식(f2).emit('close', null); await 잠시();
  assert.equal(await 시도(), true, 'close 뒤에 락을 놓는다');
});
