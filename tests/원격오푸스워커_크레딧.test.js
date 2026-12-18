'use strict';
// 원격 오푸스 워커 무료 API 크레딧 3단계(2026-12-06) — 인자 · RAM 키 전달 명령 · 계정 임대 · 점검 · 처음부터 끝까지(가짜 서버).
const { test } = require('node:test');
const {
  assert, fs, os, path, spawnSync, 윈도우, 원격, 오푸스, 방, 읽기, 조용히, 끝까지, 무대, 비밀샘없음,
} = require('./lib/원격오푸스워커_무대.js');
const 잠깐 = ms => new Promise(r => setTimeout(r, ms));
const 크레딧 = require('../tools/lib/오푸스워커크레딧.js');

const 하루 = 24 * 3600 * 1000;
const 지역날 = (더할일 = 0) => { const n = new Date(); const d = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 더할일); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const kst오늘 = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const 키값 = 끝 => `sk-ant-api03-test-${끝}`;
// 실제 키 꼴(sk-ant- 뒤에 글자) — 서버 조각의 키 형식 검사 정규식(sk-ant-[…])은 키가 아니다.
const 키꼴 = /sk-ant-[A-Za-z0-9]/;

function 키판(t, 키들, { 위 = {}, 프로모 = null } = {}) {
  const d = 방(t, 'credit-keys');
  const 항목 = 키들.map(({ 이름, 만료더할일 }) => {
    fs.writeFileSync(path.join(d, `${이름}.txt`), 키값(이름));
    return { 이름, 키파일: `${이름}.txt`, 갱신일: null, 만료일: 만료더할일 === null ? null : 지역날(만료더할일), 결제수단없음확인: kst오늘(), 키지문: 크레딧.키지문계산(키값(이름)) };
  });
  fs.writeFileSync(path.join(d, 'card.txt'), 키값('card'));
  const 프로모항목 = 프로모 && 프로모.map(({ 이름, 만료더할일 = 5, ...덮기 }) => {
    fs.writeFileSync(path.join(d, `${이름}.txt`), 키값(이름));
    return { 이름, 키파일: `${이름}.txt`, 만료일: 지역날(만료더할일), 자동충전꺼짐확인: kst오늘(), 구매잔액0확인: kst오늘(), 한도USD: 100,
      한도시작: new Date(Date.now() - 하루).toISOString(), 키지문: 크레딧.키지문계산(키값(이름)), ...덮기 };
  });
  fs.writeFileSync(path.join(d, '목록.json'), JSON.stringify({ ...위, 키: 항목, ...(프로모항목 ? { 프로모소진키: 프로모항목 } : {}), 한도키: [{ 이름: 'card', 키파일: 'card.txt', 갱신일: null, 한도USD: 50, 결제수단없음확인: kst오늘(), 키지문: 크레딧.키지문계산(키값('card')) }] }));
  const 경로 = { 목록경로: path.join(d, '목록.json'), 상태경로: path.join(d, '상태.json'), 기록경로: path.join(d, '기록.jsonl') };
  return { 경로, env: { SYNK_CLAUDE_KEYS: 경로.목록경로, SYNK_CLAUDE_KEY_STATE: 경로.상태경로, SYNK_CLAUDE_KEY_LEDGER: 경로.기록경로 },
    상태: () => (fs.existsSync(경로.상태경로) ? JSON.parse(fs.readFileSync(경로.상태경로, 'utf8')) : {}),
    기록: () => (fs.existsSync(경로.기록경로) ? fs.readFileSync(경로.기록경로, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : []) };
}

/** 사전 확인 fetch — 늘 200(부른 키를 적는다). */
const 사전fetch = 부름 => async (url, init) => {
  부름.push(init.headers['x-api-key'].split('-').pop());
  return { ok: true, status: 200, text: async () => JSON.stringify({ usage: { input_tokens: 8, output_tokens: 1 } }) };
};

// GA15 · `git show 81d4c1c1c3:tools/원격오푸스워커.js`의 클로드명령(바탕)이 낸 글 그대로 — 크레딧이 아닌 명령은 이 글과 바이트까지 같아야 한다.
const 기반클로드명령 = "set -u\nexport PATH=\"$PATH:/usr/local/bin\"\nJOBS_ROOT='/opt/synk-worker/claude-jobs'; JOB_DIR=\"$JOBS_ROOT/c-1-abcdef12\"; AUTH_ROOT='/dev/shm/synk-claude-auth'; AUTH_DIR=\"$AUTH_ROOT/c-1-abcdef12-2\"; MIRROR='/opt/synk-worker/claude-repo.git'; NODE_CACHE='/opt/synk-worker/claude-node-cache'; MIRROR_LOCK_DIR='/opt/synk-worker/claude-lock'\nLOCK_DIR='/opt/synk-worker/claude-lock'; [ ! -L \"$LOCK_DIR\" ] && [ ! -L \"$LOCK_DIR/coding.lock\" ] && [ ! -L \"$LOCK_DIR/coding.owner\" ] && [ ! -L \"$LOCK_DIR/coding.op.lock\" ] && [ -f \"$LOCK_DIR/coding.lock\" ] && { exec 8>>\"$LOCK_DIR/coding.op.lock\"; } && flock -w 120 -s 8 && [ \"$(cat \"$LOCK_DIR/coding.owner\" 2>/dev/null)\" = c-1-abcdef12 ] && { flock -n -E 75 \"$LOCK_DIR/coding.lock\" true && false || [ $? = 75 ]; } || { echo \"coding lock not held\" >&2; exit 92; }\nexec 8>&-\ncd / && exec sudo -n -u claude-worker env -i HOME=\"$JOB_DIR/home\" PATH=\"$PATH\" CLAUDE_CONFIG_DIR=\"$AUTH_DIR\" SYNK_REMOTE_JOB=c-1-abcdef12 DISABLE_AUTOUPDATER=1 /bin/sh -c 'cd \"$1\" || exit 97; shift; exec \"$@\"' sh \"$JOB_DIR/work\"/'한글' env TMPDIR=\"$JOB_DIR/tmp\" timeout -k 30 90 claude '-p' '--model' 'm'";

// ── 인자 · 명령 ───────────────────────────────────────────────────────
test('인자 · --크레딧 · --구독만 · --크레딧임박일을 읽고, 이 PC 대체 인자에 그대로 남긴다 · 맞지 않는 조합은 거절한다', () => {
  const o = 원격.인자읽기(['--크레딧', '--크레딧임박일', '5', '--model', 'm']);
  assert.deepEqual([o.크레딧, o.구독만, o.크레딧임박일], [true, false, 5]);
  assert.equal(원격.인자읽기(['--크레딧안씀']).구독만, true);
  assert.equal(원격.인자읽기(['--크레딧만']).크레딧, true);
  assert.throws(() => 원격.인자읽기(['--크레딧', '--구독만']), /함께 쓸 수 없다/);
  assert.throws(() => 원격.인자읽기(['--크레딧', '--model', 'claude-fable-5-2']), /Fable/);
  assert.throws(() => 원격.인자읽기(['--크레딧', '--', '--resume', 'abc']), /--resume/);
  assert.throws(() => 원격.인자읽기(['--크레딧임박일', '40']), /0~31/);
  assert.deepEqual(원격.로컬인자(['--로컬대체', '--크레딧임박일', '3', '--구독만', '--시간한도', '90', '--', '--x']), ['--크레딧임박일', '3', '--구독만', '--', '--x']);
  assert.deepEqual(원격.로컬인자(['--크레딧', '--유지']), ['--크레딧']);
});

test('클로드명령 · 크레딧이 아니면 예전과 바이트까지 같고, 크레딧이면 claude-worker 안의 /bin/sh가 RAM의 .api-key를 읽자마자 지우고 하위 에이전트 모델을 본 모델로 둔다(명령줄에 키 없음)', () => {
  const 바탕 = { 작업ID: 'c-1-abcdef12', 앞길: '한글', args: ['-p', '--model', 'm'], 한도초: 90, 시도: 2 };
  assert.equal(원격.클로드명령({ ...바탕, 크레딧: false }), 원격.클로드명령(바탕));
  // GA15 · 기반 커밋(81d4c1c1c3)이 낸 글과 바이트까지 같다.
  assert.equal(원격.클로드명령(바탕), 기반클로드명령);
  assert.equal(원격.클로드명령({ ...바탕, 크레딧: false }), 기반클로드명령);
  assert.equal(원격.클로드명령({ ...바탕, 크레딧: false, 모델: 'x' }), 기반클로드명령);
  assert.ok(!/api-key|ANTHROPIC/.test(원격.클로드명령(바탕)));
  const 글 = 원격.클로드명령({ ...바탕, 크레딧: true });
  assert.ok(!/CLAUDE_CODE_SUBAGENT_MODEL/.test(원격.클로드명령(바탕)), '크레딧이 아닌 명령이 바뀌었다');
  assert.match(글, /\/bin\/sh -c 'cd "\$1" \|\| exit 97; shift; AUTH_DIR="\$CLAUDE_CONFIG_DIR"; ANTHROPIC_API_KEY=\$\(cat "\$AUTH_DIR\/\.api-key"\) && \[ -n "\$ANTHROPIC_API_KEY" \] && rm -f "\$AUTH_DIR\/\.api-key" \|\| exit 98; export ANTHROPIC_API_KEY; CLAUDE_CODE_SUBAGENT_MODEL="m"; CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1; export CLAUDE_CODE_SUBAGENT_MODEL CLAUDE_CODE_SUBAGENT_MODEL_FORCE; exec "\$@"'/);
  // 2.1.336 실기 — CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1은 Linux 서버에서 bubblewrap을 요구해 종료 1로 실패한다. 두지 않는다.
  assert.ok(!/CLAUDE_CODE_SUBPROCESS_ENV_SCRUB/.test(글));
  // 모델을 따로 주면 그 모델을, 없으면 args의 --model을 쓴다. 셸 따옴표를 깰 수 있는 이름은 받지 않는다.
  assert.match(원격.클로드명령({ ...바탕, 크레딧: true, 모델: 'claude-opus-5-5[1m]' }), /CLAUDE_CODE_SUBAGENT_MODEL="claude-opus-5-5\[1m\]"/);
  assert.throws(() => 원격.클로드명령({ ...바탕, 크레딧: true, 모델: 'x"; rm -rf / #' }), /모델 이름/);
  assert.match(글, /env -i HOME="\$JOB_DIR\/home" PATH="\$PATH" CLAUDE_CONFIG_DIR="\$AUTH_DIR"/);
  assert.ok(!/sk-ant/.test(글));
  // 길이 검사가 크레딧 명령도 본다.
  assert.ok(원격.원격명령(글).length < 7900);
});

test('크레딧키쓰기조각 · .api-key와 빈 settings.json만 0600 · wx로 쓰고, 꼴이 틀린 키나 .credentials.json이 있으면 멈춘다', { skip: 윈도우 ? 'POSIX 권한' : false }, t => {
  const 돌기 = (d, 입력) => spawnSync(process.execPath, ['-e', 원격.크레딧키쓰기조각, d], { input: JSON.stringify(입력), encoding: 'utf8' });
  const d = 방(t, 'ram');
  const r = 돌기(d, { key: 키값('a') });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /@@READY/);
  assert.deepEqual(fs.readdirSync(d).sort(), ['.api-key', 'settings.json']);
  assert.equal(fs.readFileSync(path.join(d, '.api-key'), 'utf8'), 키값('a'));
  assert.equal(fs.statSync(path.join(d, '.api-key')).mode & 0o777, 0o600);
  assert.equal(fs.readFileSync(path.join(d, 'settings.json'), 'utf8'), '{}');
  assert.notEqual(돌기(d, { key: 키값('b') }).status, 0, '이미 있는 .api-key를 덮었다(wx)');
  const 빈 = 방(t, 'ram2');
  assert.notEqual(돌기(빈, { key: 'not-a-key' }).status, 0);
  assert.notEqual(돌기(빈, { key: `${키값('c')} ; rm -rf /` }).status, 0);
  fs.writeFileSync(path.join(빈, '.credentials.json'), '{}');
  assert.notEqual(돌기(빈, { key: 키값('c') }).status, 0);
  assert.ok(!fs.existsSync(path.join(빈, '.api-key')));
  // 서버 명령에는 키가 없고 stdin으로만 받는다 · 로그인과 같은 tmpfs · 잠금 · 멈추기 확인을 거친다.
  const 명령 = 원격.크레딧키쓰기명령('c-1-abcdef12', { 시도: 3 });
  assert.ok(!키꼴.test(명령));
  assert.match(명령, /auth root is not tmpfs/);
  assert.match(명령, /synk_stop/);
  assert.match(명령, /AUTH_DIR="\$AUTH_ROOT\/c-1-abcdef12-3"/);
  assert.ok(!/credentials\.json",o\[/.test(명령));
});

// ── 계정 임대 ─────────────────────────────────────────────────────────
test('임대 · 크레딧 후보의 열쇠는 credit:<이름>이고, 다른 슬롯이 빌린 임박 키는 기다리지 않고 다음 빈 후보를 빌린다', t => {
  const d = 방(t, 'lease');
  const db = path.join(d, 'pin.sqlite');
  const 키 = 이름 => ({ 이름: `API ${이름}`, configDir: null, folder: null, 크레딧: { 이름 } });
  const 구독 = { 이름: 'aaa', configDir: path.join(d, 'claude-aaa'), email: 'aaa@example.com', orgId: 'o', folder: 'claude-aaa' };
  fs.mkdirSync(구독.configDir);
  assert.equal(원격.계정열쇠(키('soon')), 'credit:soon');
  assert.equal(원격.계정열쇠({ configDir: null }), require('../tools/lib/계정임대.cjs').계정임대열쇠(null));
  const 후보 = [키('soon'), 키('next'), 구독];
  const 남 = 원격.계정임대잡기(db, { 후보목록: 후보, 작업ID: 'c-other', pid: process.pid, 지금: new Date() });
  assert.equal(남.열쇠, 'credit:soon');
  const 나 = 원격.계정임대잡기(db, { 후보목록: 후보, 작업ID: 'c-me' });
  assert.equal(나.계정.이름, 'API next');
  assert.deepEqual(나.건너뛴점유.map(x => x.이름), ['API soon']);
  const 셋 = 원격.계정임대잡기(db, { 후보목록: 후보, 작업ID: 'c-third' });
  assert.equal(셋.계정.이름, 'aaa', '크레딧 키가 다 빌려졌으면 구독으로 자연스럽게 넘어간다');
  // 고정 계정(active_pin)은 그대로다.
  assert.equal(오푸스.고정계정읽기(db), null);
  // --점검 목록에는 키 이름 별칭만 나온다.
  assert.ok(원격.임대목록(db).every(x => !/sk-ant/.test(JSON.stringify(x))));
});

test('점검 --json · 무료API크레딧 요약(이름 · 남은 날 · 건너뛴 까닭)을 내고 키 원문과 파일 경로는 내지 않는다', async t => {
  const 판 = 키판(t, [{ 이름: 'soon', 만료더할일: 3 }, { 이름: 'later', 만료더할일: 25 }]);
  const 상태파일 = path.join(방(t, 'state'), 'pin.sqlite');
  const 돌기 = 인자 => 조용히(() => 원격.실행(인자, { SYNK_OPUS_WORKER_STATE: 상태파일, ...판.env }, { 열쇠있음: () => true, 일꾼서버: { 주소얻기: async () => null } }));
  const 제이 = JSON.parse((await 돌기(['--점검', '--json'])).stdout);
  assert.equal(제이.무료API크레딧.사용, true);
  // 기본은 일수 제한 없음(null) — 25일 남은 키도 1단계다.
  assert.deepEqual(제이.무료API크레딧.임박.map(x => x.이름), ['soon', 'later']);
  assert.deepEqual(제이.무료API크레딧.나머지, []);
  assert.equal(제이.무료API크레딧.임박일수, null);
  const 글 = JSON.stringify(제이);
  assert.ok(!/sk-ant/.test(글) && !글.includes(판.경로.목록경로) && !/\.txt/.test(글));
  const 사람 = await 돌기(['--점검']);
  assert.match(사람.stdout, /^무료 API 크레딧\(auto · 일수 제한 없음\): 구독보다 먼저 사용 soon\(D-\d+\), later\(D-\d+\) · 나머지 없음$/m);
  const 좁힘 = await 돌기(['--점검', '--크레딧임박일', '10']);
  assert.match(좁힘.stdout, /^무료 API 크레딧\(auto · 임박 10일\): 임박 soon\(D-\d+\) · 나머지 later\(D-\d+\)$/m);
  // 키 경로를 받지 못한 시험 환경은 사용 안 함으로 낸다(실제 ~/SYNK_보안을 읽지 않는다).
  const 없음 = JSON.parse((await 조용히(() => 원격.실행(['--점검', '--json'], { SYNK_OPUS_WORKER_STATE: 상태파일 }, { 열쇠있음: () => true, 일꾼서버: { 주소얻기: async () => null } }))).stdout);
  assert.equal(없음.무료API크레딧.사용, false);
  // 목록에 워커임박일수(10)가 남아 있어도 기본은 제한 없음이다(45일 · 만료일 없는 키도 1단계). --크레딧임박일 · 환경변수를 줄 때만 좁힌다.
  const 전체판 = 키판(t, [{ 이름: 'soon', 만료더할일: 3 }, { 이름: 'later', 만료더할일: 25 }, { 이름: 'far', 만료더할일: 45 }, { 이름: 'noEnd', 만료더할일: null }], { 위: { 워커임박일수: 10 } });
  const 전체돌기 = 인자 => 조용히(() => 원격.실행(인자, { SYNK_OPUS_WORKER_STATE: 상태파일, ...전체판.env }, { 열쇠있음: () => true, 일꾼서버: { 주소얻기: async () => null } }));
  const 전체제이 = JSON.parse((await 전체돌기(['--점검', '--json'])).stdout);
  assert.equal(전체제이.무료API크레딧.임박일수, null);
  assert.deepEqual(전체제이.무료API크레딧.임박.map(x => x.이름), ['soon', 'later', 'far', 'noEnd']);
  assert.deepEqual(전체제이.무료API크레딧.나머지, []);
  const 덮은제이 = JSON.parse((await 전체돌기(['--점검', '--json', '--크레딧임박일', '10'])).stdout);
  assert.equal(덮은제이.무료API크레딧.임박일수, 10);
  assert.deepEqual(덮은제이.무료API크레딧.임박.map(x => x.이름), ['soon']);
  assert.deepEqual(덮은제이.무료API크레딧.나머지.map(x => x.이름), ['later', 'far', 'noEnd']);
});

// ── 처음부터 끝까지(가짜 서버) ────────────────────────────────────────
// 서버의 가짜 claude — 로그인 자리에 .credentials.json이 없으면 크레딧 시도로 보고 ANTHROPIC_API_KEY로 누구인지 정한다. 있으면 무대의 원래 가짜를 그대로 쓴다.
const 크레딧가짜 = `
const fs = require('fs'), path = require('path');
const auth = process.env.CLAUDE_CONFIG_DIR;
if (fs.existsSync(path.join(auth, '.credentials.json'))) { require('./fake-sub.js'); return; }
const 키 = process.env.ANTHROPIC_API_KEY || '';
const who = 'key-' + 키.split('-').pop();
const planText = fs.existsSync(process.env.FAKE_PLAN_FILE) ? fs.readFileSync(process.env.FAKE_PLAN_FILE, 'utf8') : '{}';
const plan = JSON.parse(planText || '{}')[who] || {};
const log = o => fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ who, ...o }) + '\\n');
const out = o => process.stdout.write(JSON.stringify(o) + '\\n');
const args = process.argv.slice(2);
if (args[0] === 'auth') { log({ auth: true }); out({ loggedIn: false }); process.exit(1); }
const others = Object.keys(process.env).filter(k => k !== 'ANTHROPIC_API_KEY' && /^(ANTHROPIC_|CLAUDE_CODE_USE|CLAUDECODE|CLAUDE_CODE_OAUTH)/.test(k));
log({ run: true, credit: true, args, others, cwd: process.cwd(), dir: auth, files: fs.readdirSync(auth).sort(), dirMode: fs.statSync(auth).mode & 0o777,
  subagent: process.env.CLAUDE_CODE_SUBAGENT_MODEL || null, force: process.env.CLAUDE_CODE_SUBAGENT_MODEL_FORCE || null, scrub: process.env.CLAUDE_CODE_SUBPROCESS_ENV_SCRUB || null, keyPrint: require('crypto').createHash('sha256').update(키).digest('hex').slice(0, 16) });
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l) got(JSON.parse(l)); } });
function got(m) {
  if (m.type === 'control_request') {
    log({ control: m.request.subtype });
    return out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { account: { apiKeySource: 'ANTHROPIC_API_KEY', apiProvider: 'firstParty' }, current_permission_mode: 'auto' } } });
  }
  log({ prompt: m.message.content, dir: auth });
  out({ type: 'system', subtype: 'init', apiKeySource: 'ANTHROPIC_API_KEY', permissionMode: 'auto', session_id: 's-' + who });
  for (const [f, v] of Object.entries(plan.write || {})) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, v); }
  // claude의 Bash 도구가 환경의 키를 일반 파일에 남긴 꼴(SCRUB 없이 생길 수 있다).
  for (const f of plan.writeKey || []) fs.writeFileSync(f, 'diag\\nANTHROPIC_API_KEY=' + process.env.ANTHROPIC_API_KEY + '\\n');
  out({ type: 'assistant', message: { content: [{ type: 'text', text: who + ' works' }, { type: 'tool_use', name: 'Edit', input: {} }] } });
  if (plan.budget) { out({ type: 'result', subtype: 'error_max_budget_usd', is_error: true, total_cost_usd: 0.031, errors: ['Reached maximum budget'] }); process.exitCode = 1; process.stdin.destroy(); return; }
  const bad = plan.creditLow ? 'API Error: 400 Your credit balance is too low to access the Anthropic API.' : null;
  out({ type: 'result', subtype: bad ? 'error_during_execution' : 'success', is_error: Boolean(bad), result: bad || 'done:' + who, total_cost_usd: 0.031 });
  process.exitCode = bad ? 1 : 0;
  process.stdin.destroy();
}
`;

// 호환임박일: 기본은 일수 제한 없음이라, 3단계 흐름을 보는 시험은 SYNK_OPUS_CREDIT_EXPIRY_DAYS로 호환 필터를 켠다.
function 크레딧무대(t, 키들, { 프로모 = null, 호환임박일 = null } = {}) {
  const 판 = 무대(t);
  fs.renameSync(path.join(판.빈, 'fake.js'), path.join(판.빈, 'fake-sub.js'));
  fs.writeFileSync(path.join(판.빈, 'fake.js'), 크레딧가짜);
  판.키 = 키판(t, 키들, { 프로모 });
  if (호환임박일 != null) 판.키.env = { ...판.키.env, SYNK_OPUS_CREDIT_EXPIRY_DAYS: String(호환임박일) };
  판.사전 = [];
  판.크돌기 = (계획, { 인자 = ['--로컬대체'], 환경 = {}, 덧 = {} } = {}) => 판.돌기(계획, { 인자, 환경: { ...판.키.env, ...환경 }, 덧: { fetch: 사전fetch(판.사전), ...덧 } });
  return 판;
}

const 키샘없음 = (판, r) => {
  for (const { 명령 } of 판.명령들) assert.ok(!키꼴.test(명령), '서버 명령줄에 키가 있다');
  assert.ok(!키꼴.test(r.stderr + r.stdout), '출력에 키가 있다');
};

test('끝까지 · 1단계 임박 키를 서버 RAM의 .api-key로만 넘겨 돌고, OAuth 되받기 없이 RAM 자리를 지우며 바뀐 파일을 되받는다', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'soon', 만료더할일: 3 }, { 이름: 'later', 만료더할일: 25 }]);
  const r = await 판.크돌기({ 'key-soon': { write: { 'credit.txt': 'by credit\n' } } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, 'done:key-soon\n');
  assert.equal(읽기(판.뿌리, 'credit.txt'), 'by credit\n');
  assert.deepEqual(판.사전, ['soon']);
  const 기록 = 판.기록();
  const 실행 = 기록.find(x => x.run);
  assert.equal(실행.who, 'key-soon');
  // .api-key는 /bin/sh가 환경으로 읽은 직후 지웠다 — claude가 도는 동안 RAM 자리에는 빈 settings.json만 있다.
  assert.deepEqual(실행.files, ['settings.json'], '크레딧 자리에 .api-key나 다른 파일(로그인)이 남았다');
  assert.equal(실행.subagent, 'm', '하위 에이전트 모델을 본 모델로 두지 않았다');
  // GA2 · GB2 · GB3 — 프로젝트 · 로컬 설정과 에이전트를 읽지 않고, 에이전트 정의보다 본 모델을 앞세운다(SCRUB은 두지 않는다).
  const 자리 = 실행.args.indexOf('--setting-sources');
  assert.ok(자리 >= 0 && 실행.args[자리 + 1] === 'user', `--setting-sources user가 없다: ${실행.args.join(' ')}`);
  assert.deepEqual([실행.force, 실행.scrub], ['1', null]);
  assert.equal(실행.keyPrint, 크레딧.키지문계산(키값('soon')), 'runner의 ANTHROPIC_API_KEY(sk-server)가 넘어갔다');
  assert.deepEqual(실행.others, []);
  if (!윈도우) assert.equal(실행.dirMode, 0o700);
  assert.ok(!기록.some(x => x.who === 'aaa' || x.who === 'bbb'), '1단계에서 끝났는데 구독 계정을 서버에 보냈다');
  // OAuth 되받기(로그인회수명령)를 부르지 않았고, 키는 stdin으로 한 번만 갔으며, RAM 자리는 지워졌다.
  assert.ok(!판.명령들.some(c => /@@PULL_OK/.test(c.명령)), '크레딧 시도에서 OAuth 되받기를 불렀다');
  assert.equal(판.명령들.filter(c => c.input.includes(키값('soon'))).length, 1);
  assert.ok(!판.명령들.some(c => c.input.includes(키값('later')) || c.input.includes(키값('card'))));
  assert.deepEqual(판.로그인들(), []);
  assert.equal(판.표('aaa'), 'tok-aaa');
  assert.equal(오푸스.고정계정읽기(판.상태파일), null, '크레딧 시도가 고정 계정을 적었다');
  const 비용 = 판.키.기록().find(x => x.용도 === 'opus-worker:remote');
  assert.deepEqual([비용.키이름, 비용.추정USD], ['soon', 0.031]);
  키샘없음(판, r);
  비밀샘없음(판, r);
});

test('끝까지 · --유지여도 크레딧 시도의 RAM 자리(.api-key)는 지운다', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  const r = await 판.크돌기({}, { 인자: ['--유지'] });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(판.로그인들(), [], '--유지인데 RAM의 API 키를 남겼다');
  assert.equal(판.작업들().length, 1);
  키샘없음(판, r);
});

test('끝까지 · 임박 키 크레딧이 실행 중 다하면 소진 표시 · RAM 키 삭제 뒤 구독 계정이 같은 작업 폴더에서 이어 한다', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  const r = await 판.크돌기({ 'key-soon': { creditLow: true, write: { 'half.txt': 'half' } }, aaa: { write: { 'rest.txt': 'rest' } } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, 'done:aaa\n');
  assert.deepEqual([읽기(판.뿌리, 'half.txt'), 읽기(판.뿌리, 'rest.txt')], ['half', 'rest']);
  assert.equal(판.키.상태().soon.상태, '소진');
  const 지시들 = 판.기록().filter(x => x.prompt);
  assert.deepEqual(지시들.map(x => x.who), ['key-soon', 'aaa']);
  assert.equal(지시들[1].prompt, 원격.이어하기지시문('원래 지시', 'key-soon works'));
  // 키를 쓴 자리를 지운 뒤에 구독 로그인을 보낸다.
  const 순서 = 판.명령들.map(c => (c.input.includes(키값('soon')) ? '키' : c.input.includes('tok-aaa') ? '로그인' : /rm -rf "\$AUTH_DIR"\n\[ !/.test(c.명령) ? '지움' : null)).filter(Boolean);
  assert.deepEqual(순서.slice(0, 4), ['키', '지움', '로그인', '지움']);
  assert.equal(오푸스.고정계정읽기(판.상태파일).alias, 'aaa');
  키샘없음(판, r);
});

test('끝까지 · 3단계 — 구독 계정이 모두 한도면 나머지 무료 키로 이어서 끝낸다', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const r = await 판.크돌기({ aaa: { limit: true }, bbb: { limit: true } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, 'done:key-later\n');
  assert.deepEqual(판.기록().filter(x => x.prompt).map(x => x.who), ['aaa', 'bbb', 'key-later']);
  assert.match(r.stderr, /3단계 · 구독 계정이 모두 막히면 무료 API 크레딧으로 잇는다: API later/);
  assert.deepEqual(판.로그인들(), []);
  키샘없음(판, r);
});

test('끝까지 · --크레딧은 구독 계정을 서버에 보내지 않고, 키가 모두 막히면 종료 3', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  const r = await 판.크돌기({ 'key-soon': { creditLow: true } }, { 인자: ['--크레딧'] });
  assert.equal(r.code, 3, r.stderr);
  assert.ok(!판.명령들.some(c => c.input.includes('tok-')), '--크레딧인데 구독 로그인을 보냈다');
  assert.deepEqual(판.로그인들(), []);
  assert.deepEqual(r.로컬부름, []);
});

// ── 3단계 진입 관문(12-06 독립 설계 검토) ────────────────────────────────
test('끝까지 · 다른 슬롯이 구독 계정을 빌려 쓰고 있을 때는 3단계 키를 먼저 잡지 않고 구독을 기다린다', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const 남들 = 판.계정들.map((a, i) => 원격.계정임대잡기(판.상태파일, { 후보목록: [a], 작업ID: `c-other${i}` }));
  assert.ok(남들.every(x => x.계정));
  const 일 = 판.크돌기({ bbb: { write: { 'b.txt': 'b' } } }, { 덧: { 잠금대기초: 60, 임대간격ms: 100 } });
  await 잠깐(700);
  assert.deepEqual(판.사전, [], '구독을 기다려야 하는데 3단계 키를 사전 확인했다');
  assert.deepEqual(판.명령들, [], '구독을 기다려야 하는데 서버에 명령을 보냈다');
  원격.계정임대풀기(판.상태파일, 남들[1].열쇠, 남들[1].leaseId);
  const r = await 일;
  assert.equal(r.code, 0, r.stderr);
  // 종료 0인데 출력이 비면 원격 경로를 끝까지 못 가고 로컬 대체(이 시험에서는 흉내)로 빠진 것이다. 그 까닭은 원격 워커의 알림에 있어
  // 메시지로 남긴다(12-18 윈도우 CI에서 한 번 이렇게 깨졌지만 알림이 남지 않아 까닭을 짚지 못했다).
  assert.equal(r.stdout, 'done:bbb\n', r.stderr);
  assert.match(r.stderr, /모두 다른 원격 작업이 쓰고 있어 기다린다/);
  assert.deepEqual(판.사전, []);
  assert.ok(!판.기록().some(x => x.who === 'key-later'), '3단계 키가 돌았다');
  키샘없음(판, r);
});

test('끝까지 · 구독 하나가 한도여도 남은 구독이 다른 슬롯에 빌려져 있으면 3단계 키로 새지 않는다', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const 남 = 원격.계정임대잡기(판.상태파일, { 후보목록: [판.계정들[0]], 작업ID: 'c-other' });
  assert.ok(남.계정);
  const r = await 판.크돌기({ bbb: { limit: true } }, { 덧: { 잠금대기초: 1, 전송후임대대기초: 1, 임대간격ms: 100 } });
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(판.기록().filter(x => x.prompt).map(x => x.who), ['bbb']);
  assert.deepEqual(판.사전, [], '시도하지 않은 구독 계정이 남았는데 3단계 키를 썼다');
  assert.deepEqual(판.로그인들(), []);
});

test('끝까지 · 구독 계정이 모두 한도 · 인증으로 막힌 뒤에만 3단계 키로 넘어간다', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const 검사 = () => [{ ...판.계정들[0] }, { ...판.계정들[1], 상태: '인증', 인증종류: '인증', 사유: '로그인이 풀렸다' }];
  const r = await 판.크돌기({ aaa: { limit: true } }, { 덧: { 오푸스: { 계정검사: 검사 } } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, 'done:key-later\n');
  assert.deepEqual(판.기록().filter(x => x.prompt).map(x => x.who), ['aaa', 'key-later']);
  assert.deepEqual(판.사전, ['later']);
});

test('끝까지 · 구독에서 확인실패가 나거나 구독 계정이 아예 없으면 3단계 무료 키를 쓰지 않고 종료 1', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const 확인실패 = () => [{ ...판.계정들[0] }, { ...판.계정들[1], 상태: '인증', 인증종류: '확인실패', 사유: 'auth status 실행 실패' }];
  const r = await 판.크돌기({ aaa: { limit: true } }, { 덧: { 오푸스: { 계정검사: 확인실패 } } });
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(판.기록().filter(x => x.prompt).map(x => x.who), ['aaa']);
  assert.deepEqual(판.사전, [], '구독 확인실패인데 3단계 키를 썼다');
  assert.match(r.stderr, /3단계 무료 API 크레딧으로 넘어가지 않는다/);
  // 구독 계정이 하나도 없으면(검사 실패 · 0개) 서버를 깨우기 전에 종료 1로 끝난다.
  const 없음 = await 판.크돌기({}, { 덧: { 오푸스: { 계정검사: () => [] } } });
  assert.equal(없음.code, 1, 없음.stderr);
  assert.deepEqual(판.사전, []);
  assert.match(없음.stderr, /3단계 무료 API 크레딧으로 넘어가지 않는다/);
});

// ── 2026-12-07 교차 검수 반영 ─────────────────────────────────────────────
test('GB4 · CB2 · 사전 길이 · 모델 이름 검사는 실제로 쓸 길만 본다 — --구독만의 긴 --append-system-prompt · 특수 문자 모델은 크레딧 제한에 걸리지 않는다', async t => {
  const 상태파일 = path.join(방(t, 'state'), 'pin.sqlite');
  const 돌기 = (인자, env = {}) => 조용히(() => 원격.실행(['--점검', '--json', ...인자], { SYNK_OPUS_WORKER_STATE: 상태파일, ...env }, { 열쇠있음: () => true, 일꾼서버: { 주소얻기: async () => null } }));
  // --점검의 사전 검사는 빈 앞길로 본다(GA2 — 가상의 100자 앞길을 쓰지 않는다).
  const 바탕 = { 작업ID: 'c-0000000000000-00000000', 앞길: '', 한도초: 3600 };
  // 구독 명령은 되고 크레딧 명령(더 길다)은 넘치는 길이를 찾는다.
  let 글 = null;
  for (let n = 1000; n < 9000 && !글; n += 20) {
    const 넘길 = ['--append-system-prompt', 'a'.repeat(n)];
    let 구독됨 = true, 크레딧됨 = true;
    try { 원격.원격명령(원격.클로드명령({ ...바탕, args: ['-p', '--model', 'claude-opus-5-5', ...넘길] })); } catch { 구독됨 = false; }
    try { 원격.원격명령(원격.클로드명령({ ...바탕, args: 크레딧.크레딧인자({ model: 'claude-opus-5-5', 넘길 }), 한도초: 3660, 크레딧: true, 모델: 'claude-opus-5-5' })); } catch { 크레딧됨 = false; }
    if (구독됨 && !크레딧됨) 글 = 'a'.repeat(n);
  }
  assert.ok(글, '구독 명령만 들어가는 길이를 찾지 못했다');
  assert.equal((await 돌기(['--구독만', '--', '--append-system-prompt', 글])).code, 0, '--구독만인데 크레딧 명령 길이로 거절했다');
  assert.equal((await 돌기(['--', '--append-system-prompt', 글], { SYNK_OPUS_NO_CREDIT: '1' })).code, 0);
  assert.equal((await 돌기(['--', '--append-system-prompt', 글])).code, 2, 'auto는 크레딧 명령도 본다');
  // 특수 문자 모델 — 구독에서는 셸 따옴표로 넘기니 받고, 크레딧을 실제로 쓸 수 있을 때만 거른다.
  assert.equal((await 돌기(['--구독만', '--model', 'my"model'])).code, 0);
  assert.equal((await 돌기(['--model', 'my"model'])).code, 2);
  assert.equal((await 돌기(['--크레딧', '--model', 'my"model'])).code, 2);
  // Fable · --agent 등 크레딧을 쓰지 않는 조합의 auto는 크레딧 명령을 보지 않는다.
  assert.equal((await 돌기(['--model', 'fable[1m]', '--', '--append-system-prompt', 글])).code, 0);
  // --크레딧은 구독 명령을 보지 않는다(명령 자체는 크레딧 쪽 길이로 본다).
  assert.equal((await 돌기(['--크레딧', '--model', 'claude-opus-5-5'])).code, 0);
});

test('CB3 · API 키 보내기 실패 오류는 원래 객체(클래스 · 붙은 속성)를 그대로 두고 글만 가린다', () => {
  const 키 = 키값('leak');
  const e = new 원격.원격차단오류(`보내기 실패 ${키} 끝`);
  e.코드 = 93;
  const 가림 = 크레딧.오류가리기(e, [키]);
  assert.equal(가림, e, '새 오류로 싸서 던졌다');
  assert.ok(가림 instanceof 원격.원격차단오류);
  assert.deepEqual([가림.로컬대체불가, 가림.코드], [true, 93]);
  assert.equal(가림.message, '보내기 실패 [REDACTED] 끝');
  assert.ok(!String(가림.stack).includes(키));
  // message를 바꿀 수 없는 오류도 같은 원형 · 속성으로 가린다.
  const 얼음 = Object.freeze(Object.assign(new 원격.원격차단오류(`x ${키}`), { 코드: 7 }));
  const 가림2 = 크레딧.오류가리기(얼음, [키]);
  assert.ok(가림2 instanceof 원격.원격차단오류);
  assert.deepEqual([가림2.message, 가림2.코드, 가림2.로컬대체불가], ['x [REDACTED]', 7, true]);
  assert.ok(!String(가림2.stack || '').includes(키));
  assert.equal(크레딧.오류가리기(`문자열 ${키}`, [키]).message, '문자열 [REDACTED]');
});

test('끝까지 · GA1 · CA3 · 구독을 도는 사이 3단계 키에 결제수단이 붙거나 한도키로 옮기면 3단계에서 사전 확인도 실행도 하지 않는다', 끝까지, async t => {
  for (const 바꿀값 of [{ 결제수단있음: true }, '한도키']) {
    const 판 = 크레딧무대(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
    let 바꿨다 = false;
    판.스폰끼우기 = 명령 => {
      if (바꿨다 || !/claude/.test(명령) || /@@LOCKED/.test(명령)) return;
      바꿨다 = true;
      const 목록 = JSON.parse(fs.readFileSync(판.키.경로.목록경로, 'utf8'));
      const i = 목록.키.findIndex(k => k.이름 === 'later');
      if (바꿀값 === '한도키') { 목록.한도키.push({ ...목록.키[i], 한도USD: 20 }); 목록.키.splice(i, 1); } else Object.assign(목록.키[i], 바꿀값);
      fs.writeFileSync(판.키.경로.목록경로, JSON.stringify(목록));
    };
    const r = await 판.크돌기({ aaa: { limit: true }, bbb: { limit: true } });
    assert.ok(바꿨다, '구독 실행 중 목록을 바꾸지 못했다');
    assert.equal(r.code, 3, r.stderr);
    assert.deepEqual(판.기록().filter(x => x.prompt).map(x => x.who), ['aaa', 'bbb']);
    assert.deepEqual(판.사전, [], `${JSON.stringify(바꿀값)}: 빠진 3단계 키를 사전 확인했다`);
    assert.ok(!판.명령들.some(c => c.input.includes(키값('later'))), '빠진 3단계 키를 서버로 보냈다');
    assert.match(r.stderr, /3단계 직전 다시 본 키 목록에서 빠진 무료 API 크레딧 키: API later/);
  }
});

test('끝까지 · GA5 · GB1 · 구독 후보 목록이 불완전하면(후보사유) 구독이 모두 한도여도 3단계로 가지 않고 종료 1', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const 검사 = () => Object.assign(판.계정들.map(a => ({ ...a })), { 후보사유: 'accounts/ 폴더를 읽지 못했다' });
  const r = await 판.크돌기({ aaa: { limit: true }, bbb: { limit: true } }, { 덧: { 오푸스: { 계정검사: 검사 } } });
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(판.사전, [], '구독 목록이 불완전한데 3단계 키를 썼다');
  assert.ok(!판.기록().some(x => x.who === 'key-later'));
  assert.match(r.stderr, /3단계 무료 API 크레딧으로 넘어가지 않는다 · 구독 계정 구독목록 확인실패/);
  // 구독 차례가 비어도(처음부터) 같다.
  const 빈 = await 판.크돌기({}, { 덧: { 오푸스: { 계정검사: () => Object.assign([{ ...판.계정들[0], 상태: '인증', 인증종류: '로그인', 사유: '로그인이 풀렸다' }], { 후보사유: 'board.json을 읽지 못했다' }) } } });
  assert.equal(빈.code, 1, 빈.stderr);
  assert.deepEqual(판.사전, []);
});

test('끝까지 · GA6 · 구독 실행이 일시적 429(rate_limit_error)면 다음 구독으로는 넘어가되 3단계로 가지 않고 종료 1', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const r = await 판.크돌기({ aaa: { rate: true }, bbb: { limit: true } });
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(판.기록().filter(x => x.prompt).map(x => x.who), ['aaa', 'bbb'], '429 뒤 다음 구독 계정으로 넘어가지 않았다');
  assert.deepEqual(판.사전, []);
  assert.match(r.stderr, /계정 aaa 요청 속도 제한\(429\) 문제/);
  assert.match(r.stderr, /3단계 무료 API 크레딧으로 넘어가지 않는다 · 구독 계정 aaa 속도/);
});

test('끝까지 · CB1 · 모든 구독 계정이 보드 100%이고 임박 키 없이 나머지 키만 있으면, 구독 확인(한도) 뒤 3단계 무료 키로 끝낸다', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const 검사 = () => 판.계정들.map(a => ({ ...a, 사용률: 100 }));
  const r = await 판.크돌기({ aaa: { full: true }, bbb: { full: true } }, { 덧: { 오푸스: { 계정검사: 검사 } } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, 'done:key-later\n');
  assert.deepEqual(판.기록().filter(x => x.prompt).map(x => x.who), ['key-later']);
  assert.deepEqual(판.사전, ['later']);
  assert.match(r.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 한도/);
  assert.deepEqual(판.로그인들(), []);
  키샘없음(판, r);
});

// ── 2026-12-07 2차 재검수(opus-worker-credits-20261207-r2) · 실기 검증 반영 ────────────────────
test('끝까지 · 실기 · 서버의 claude가 ANTHROPIC_API_KEY를 일반 파일(diag.txt)에 남기면 이 PC에 어떤 파일도 반영하지 않고 종료 1 · 출력에 키 원문이 없다', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  const r = await 판.크돌기({ 'key-soon': { write: { 'ok.txt': 'fine\n' }, writeKey: ['diag.txt'] } });
  assert.equal(r.code, 1, r.stderr);
  assert.ok(!fs.existsSync(path.join(판.뿌리, 'diag.txt')), '키가 든 파일을 이 PC에 썼다');
  assert.ok(!fs.existsSync(path.join(판.뿌리, 'ok.txt')), '키가 든 묶음의 다른 파일을 이 PC에 썼다');
  assert.ok(!fs.existsSync(path.join(판.뿌리, '.tmp', '원격오푸스워커')), '되받은 파일을 보관 자리에 남겼다');
  assert.match(r.stderr, /되받은 파일에 이번 실행이 서버로 보낸 API 키가 들어 있어 아무것도 반영하지 않는다: diag\.txt/);
  assert.equal(r.stdout, '', '반영하지 않았는데 결과를 냈다');
  키샘없음(판, r);
  // 단위 — 금지키는 바이트 그대로 찾고, 경로만 적는다.
  const 키 = 키값('unit');
  const 묶음 = 글들 => ({ files: Object.entries(글들).map(([p, 글]) => { const buf = Buffer.from(글); return { path: p, status: 'A', mode: '100644', size: buf.length, sha256: require('node:crypto').createHash('sha256').update(buf).digest('hex'), data: buf.toString('base64') }; }) });
  assert.throws(() => 원격.묶음검사(묶음({ 'a.txt': 'x', 'b/c.log': `k=${키}` }), { 금지키들: [키] }), e => /b\/c\.log/.test(e.message) && !e.message.includes(키));
  assert.equal(원격.묶음검사(묶음({ 'a.txt': 'x' }), { 금지키들: [키] }).length, 1);
  assert.equal(원격.묶음검사(묶음({ 'a.txt': `k=${키}` })).length, 1, '금지키 없이 부르면 예전과 같다');
});

test('GA2 · 사전 명령 길이 검사는 실제 작업 폴더의 앞길로 본다 — 짧은 저장소에서 ASCII 4,000자 --append-system-prompt는 종료 2가 아니다', async t => {
  const 저장소 = 방(t, 'short-repo');
  const g = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: 저장소, encoding: 'utf8', windowsHide: true });
  g('init', '-q'); fs.writeFileSync(path.join(저장소, 'a.txt'), 'a\n'); g('add', '-A'); g('commit', '-qm', 'init');
  const 긴앞길 = `${'가'.repeat(50)}/${'가'.repeat(50)}`;
  const 깊은 = path.join(저장소, '가'.repeat(50), '가'.repeat(50));
  fs.mkdirSync(깊은, { recursive: true });
  const 상태파일 = path.join(방(t, 'state'), 'pin.sqlite');
  const 글 = 'a'.repeat(4000);
  // 가상의 100자 앞길이면 크레딧 명령이 넘친다 — 이 시험이 그 차이를 실제로 가른다.
  const 바탕 = { 작업ID: 'c-0000000000000-00000000', 한도초: 3660, 크레딧: true, 모델: 'claude-opus-5-5', args: 크레딧.크레딧인자({ model: 'claude-opus-5-5', 넘길: ['--append-system-prompt', 글] }) };
  assert.throws(() => 원격.원격명령(원격.클로드명령({ ...바탕, 앞길: 긴앞길 })), /너무 길다/);
  원격.원격명령(원격.클로드명령({ ...바탕, 앞길: '' }));
  // 서버 열쇠가 없다고 답해 서버 · 계정 검사 전에 멈추게 한다(--로컬대체 없음 → 종료 1).
  const 돌기 = 폴더 => 조용히(() => 원격.실행(['--작업폴더', 폴더, '--model', 'claude-opus-5-5', '--', '--append-system-prompt', 글], { SYNK_OPUS_WORKER_STATE: 상태파일 },
    { 열쇠있음: () => false, 일꾼서버: { 주소얻기: async () => null }, 원래글: 'x' }));
  const 짧은 = await 돌기(저장소);
  assert.notEqual(짧은.code, 2, 짧은.stderr);
  assert.ok(!/너무 길다/.test(짧은.stderr), 짧은.stderr);
  // 실제 앞길이 길면 그대로 막는다.
  const 긴 = await 돌기(깊은);
  assert.equal(긴.code, 2, 긴.stderr);
  assert.match(긴.stderr, /너무 길다/);
});

test('끝까지 · GA4 · 구독을 도는 사이 키 목록이 깨진 JSON이 되면 3단계에서 종료 3이 아니라 확인실패(종료 1)', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  let 깼다 = false;
  판.스폰끼우기 = 명령 => {
    if (깼다 || !/claude/.test(명령) || /@@LOCKED/.test(명령)) return;
    깼다 = true;
    fs.writeFileSync(판.키.경로.목록경로, '{"키": [깨진 JSON');
  };
  const r = await 판.크돌기({ aaa: { limit: true }, bbb: { limit: true } });
  assert.ok(깼다);
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(판.기록().filter(x => x.prompt).map(x => x.who), ['aaa', 'bbb']);
  assert.deepEqual(판.사전, []);
  assert.match(r.stderr, /3단계 직전 키 목록을 다시 확인하지 못했다/);
});

test('끝까지 · GA6 · 사전 확인 응답 뒤나 지시문 직전에 결제수단있음이 붙으면 그 키는 서버로 지시문을 보내지 않고 건너뛰어 다음 키로 간다(전체 중단 없음)', 끝까지, async t => {
  // ① 사전 확인 fetch가 응답하는 순간 목록이 바뀐다 — 키를 서버로 보내지도 않는다.
  const 판 = 크레딧무대(t, [{ 이름: 'soon', 만료더할일: 3 }, { 이름: 'other', 만료더할일: 4 }]);
  const 바꾸기 = 이름 => {
    const 목록 = JSON.parse(fs.readFileSync(판.키.경로.목록경로, 'utf8'));
    목록.키.find(k => k.이름 === 이름).결제수단있음 = true;
    fs.writeFileSync(판.키.경로.목록경로, JSON.stringify(목록));
  };
  const 부름 = [];
  const 바뀌는fetch = async (url, init) => {
    const who = init.headers['x-api-key'].split('-').pop();
    부름.push(who);
    if (who === 'soon') 바꾸기('soon');
    return { ok: true, status: 200, text: async () => JSON.stringify({ usage: { input_tokens: 8, output_tokens: 1 } }) };
  };
  const r = await 판.크돌기({}, { 인자: ['--크레딧'], 덧: { fetch: 바뀌는fetch } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(부름, ['soon', 'other']);
  assert.equal(r.stdout, 'done:key-other\n');
  assert.ok(!판.명령들.some(c => c.input.includes(JSON.stringify({ key: 키값('soon') }))), '응답 뒤 막힌 키를 서버로 보냈다');
  assert.equal(판.명령들.filter(c => c.input.includes(JSON.stringify({ key: 키값('other') }))).length, 1);
  assert.deepEqual(판.기록().filter(x => x.prompt).map(x => x.who), ['key-other']);
  키샘없음(판, r);
  // ② 서버에서 claude를 띄운 뒤(initialize 대기 중) 목록이 바뀐다 — 지시문을 보내지 않고 그 키만 건너뛴다(원격차단오류로 끝나지 않는다).
  const 판2 = 크레딧무대(t, [{ 이름: 'soon', 만료더할일: 3 }, { 이름: 'other', 만료더할일: 4 }]);
  let 바꿨다 = false;
  판2.스폰끼우기 = 명령 => {
    if (바꿨다 || !/\.api-key/.test(명령)) return;
    바꿨다 = true;
    const 목록 = JSON.parse(fs.readFileSync(판2.키.경로.목록경로, 'utf8'));
    목록.키.find(k => k.이름 === 'soon').결제수단있음 = true;
    fs.writeFileSync(판2.키.경로.목록경로, JSON.stringify(목록));
  };
  const r2 = await 판2.크돌기({}, { 인자: ['--크레딧'] });
  assert.ok(바꿨다);
  assert.equal(r2.code, 0, r2.stderr);
  assert.equal(r2.stdout, 'done:key-other\n');
  assert.deepEqual(판2.기록().filter(x => x.prompt).map(x => x.who), ['key-other'], '막힌 키에 지시문을 보냈다');
  assert.match(r2.stderr, /계정 API soon 건너뜀 · 지시문을 보내기 전 확인실패\(지시문을 보내기 직전 다시 본 키 목록에서 쓸 수 없다/);
  assert.deepEqual(판2.로그인들(), []);
  키샘없음(판2, r2);
});

test('끝까지 · GA8 · 구독 실행이 「429 rate_limit_error」 + 「not your usage limit」이면 속도 제한으로 보고 3단계로 가지 않고 종료 1', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const r = await 판.크돌기({ aaa: { rateNotUsage: true }, bbb: { limit: true } });
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(판.기록().filter(x => x.prompt).map(x => x.who), ['aaa', 'bbb']);
  assert.deepEqual(판.사전, [], '서비스 일시 제한을 구독 소진으로 보고 3단계 키를 썼다');
  assert.match(r.stderr, /3단계 무료 API 크레딧으로 넘어가지 않는다 · 구독 계정 aaa 속도/);
});

// ── 2026-12-07 최종 교차 검수(opus-worker-credits-20261207-v2) 반영 ────────────────────
test('GC1 · 파일 경로(이름)에 보낸 API 키가 든 항목이 돌아오면 묶음검사가 거부하고 오류 글에 키 원문을 내지 않는다', () => {
  const 키 = 키값('unit');
  const 묶음 = 글들 => ({ files: Object.entries(글들).map(([p, 글]) => { const buf = Buffer.from(글); return { path: p, status: 'A', mode: '100644', size: buf.length, sha256: require('node:crypto').createHash('sha256').update(buf).digest('hex'), data: buf.toString('base64') }; }) });
  for (const 경로 of [`${키}.txt`, `logs/${키}/a.txt`, `x:${키}`]) {
    assert.throws(() => 원격.묶음검사(묶음({ 'a.txt': 'x', [경로]: 'plain' }), { 금지키들: [키] }),
      e => e.금지키 === true && /경로에 이번 실행이 서버로 보낸 API 키/.test(e.message) && /\[REDACTED\]/.test(e.message) && !e.message.includes(키), 경로);
  }
  // 키가 아닌 글을 금지키로 받아도 경로는 가린다.
  assert.throws(() => 원격.묶음검사(묶음({ 'secret-token-abc.txt': 'x' }), { 금지키들: ['secret-token-abc'] }), e => !e.message.includes('secret-token-abc'));
});

test('끝까지 · GC1 · 서버의 claude가 보낸 키를 파일 이름으로 쓰면 아무것도 반영하지 않고 종료 1 · 출력에 키 원문이 없다', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  const r = await 판.크돌기({ 'key-soon': { write: { 'ok.txt': 'fine\n', [`${키값('soon')}.txt`]: 'plain\n' } } });
  assert.equal(r.code, 1, r.stderr);
  assert.ok(!fs.existsSync(path.join(판.뿌리, 'ok.txt')), '키가 든 묶음의 다른 파일을 이 PC에 썼다');
  assert.match(r.stderr, /되받은 파일 경로에 이번 실행이 서버로 보낸 API 키가 들어 있어 아무것도 반영하지 않는다: \[REDACTED\]\.txt/);
  assert.deepEqual(판.작업들(), [], '키가 든 서버 작업 폴더를 남겼다');
  키샘없음(판, r);
});

test('끝까지 · GC2 · 서버의 claude가 diag.txt에 키를 쓰면 --유지여도 이 PC에 아무것도 반영하지 않고 서버 작업 폴더를 곧바로 지운다', 끝까지, async t => {
  const 판 = 크레딧무대(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  const r = await 판.크돌기({ 'key-soon': { write: { 'ok.txt': 'fine\n' }, writeKey: ['diag.txt'] } }, { 인자: ['--유지'] });
  assert.equal(r.code, 1, r.stderr);
  assert.ok(!fs.existsSync(path.join(판.뿌리, 'diag.txt')) && !fs.existsSync(path.join(판.뿌리, 'ok.txt')), '키가 든 묶음을 이 PC에 썼다');
  assert.deepEqual(판.작업들(), [], '--유지라고 키가 든 서버 작업 폴더를 남겼다');
  assert.deepEqual(판.로그인들(), []);
  assert.match(r.stderr, /API 키가 든 서버 작업 폴더를 지웠다/);
  assert.ok(!/서버 작업 폴더를 남겼다/.test(r.stderr));
  키샘없음(판, r);
});

test('끝까지 · GC3 · 1단계 키가 소진된 뒤 2단계 구독이 앞 단계 키 원문을 진행 글 · 결과 · 실패 글에 섞어도 출력 어디에도 키 원문이 없다', 끝까지, async t => {
  const 키 = 키값('soon');
  // ① 성공 — 진행 글과 최종 결과에 키가 섞인다.
  const 판 = 크레딧무대(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  const r = await 판.크돌기({ 'key-soon': { creditLow: true }, aaa: { say: 키, write: { 'rest.txt': 'rest' } } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, 'done:aaa [REDACTED]\n');
  assert.ok(!(r.stdout + r.stderr).includes(키));
  키샘없음(판, r);
  // ② 한도 아닌 실패 — 실패 사유 글에 키가 섞인다.
  const 판2 = 크레딧무대(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  const r2 = await 판2.크돌기({ 'key-soon': { creditLow: true }, aaa: { say: 키, error: true } });
  assert.notEqual(r2.code, 0, r2.stderr);
  assert.match(r2.stderr, /한도 아닌 실패/);
  assert.ok(!(r2.stdout + r2.stderr).includes(키));
  키샘없음(판2, r2);
  // ③ 구독이 키를 파일에 남겨 반영하지 않는다 — 「결과를 반영하지 않았다」 알림의 마지막 글에도 키가 없다.
  const 판3 = 크레딧무대(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  const r3 = await 판3.크돌기({ 'key-soon': { creditLow: true }, aaa: { say: 키, write: { 'leak.txt': `k=${키}\n` } } });
  assert.equal(r3.code, 1, r3.stderr);
  assert.match(r3.stderr, /결과를 반영하지 않았다/);
  assert.ok(!fs.existsSync(path.join(판3.뿌리, 'leak.txt')));
  assert.ok(!(r3.stdout + r3.stderr).includes(키));
  assert.deepEqual(판3.작업들(), []);
  키샘없음(판3, r3);
});

test('CC1 · --점검 글 모드도 무료 API 크레딧을 쓰지 않는 까닭을 한 줄로 낸다', async t => {
  const 상태파일 = path.join(방(t, 'state'), 'pin.sqlite');
  const r = await 조용히(() => 원격.실행(['--점검'], { SYNK_OPUS_WORKER_STATE: 상태파일 }, { 열쇠있음: () => true, 일꾼서버: { 주소얻기: async () => null } }));
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /^무료 API 크레딧: 쓰지 않음\(시험 중이라 키 목록 경로\(세 개\)를 받지 못했다\)$/m);
});

// ── 「프로모소진키」(2026-12-09) — 서버에서도 남은 상한을 --max-budget-usd로 건다 ───────────────────────
test('사전 길이 검사 · 프로모 실행의 --max-budget-usd까지 붙인 크레딧 명령도 길이 제한 안에 든다', () => {
  const 바탕 = { 작업ID: 'c-0000000000000-00000000', 앞길: '', 한도초: 3660, 크레딧: true, 모델: 'claude-opus-5-5' };
  const 길이검사 = { 프로모소진: true, 남은한도USD: 99999.99, 전달상한USD: 99999.99 };
  const 글 = 원격.원격명령(원격.클로드명령({ ...바탕, args: 크레딧.크레딧인자({ model: 'claude-opus-5-5', 넘길: [] }, 길이검사) }));
  assert.match(글, /'--verbose' '--max-budget-usd' '99999\.99'$/);
  // 부른 쪽 값이 더 작으면 그 값을 한 번만 남긴다.
  const 글2 = 원격.원격명령(원격.클로드명령({ ...바탕, args: 크레딧.크레딧인자({ model: 'claude-opus-5-5', 넘길: ['--max-budget-usd', '500'] }, 길이검사) }));
  assert.match(글2, /'--verbose' '--max-budget-usd' '500\.00'$/);
  assert.equal(글2.split('--max-budget-usd').length, 2, '부른 쪽 --max-budget-usd를 떼지 않았다');
});

test('끝까지 · 프로모소진키를 서버에서 --max-budget-usd 남은한도로 돌리고 비용을 장부에 남긴다', 끝까지, async t => {
  const 판 = 크레딧무대(t, [], { 프로모: [{ 이름: 'promo', 만료더할일: 3, 한도USD: 30 }] });
  fs.writeFileSync(판.키.경로.기록경로, `${JSON.stringify({ 시각: new Date().toISOString(), 키이름: 'promo', 추정USD: 5 })}\n`);
  const r = await 판.크돌기({});
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, 'done:key-promo\n');
  assert.deepEqual(판.사전, ['promo']);
  const 실행 = 판.기록().find(x => x.run);
  const 자리 = 실행.args.indexOf('--max-budget-usd');
  assert.ok(자리 >= 0, `--max-budget-usd가 없다: ${실행.args.join(' ')}`);
  const 상한 = Number(실행.args[자리 + 1]);
  assert.ok(상한 <= 24.5 && 상한 >= 24.48, `상한 ${상한}`); // 남은한도에서 여유 $0.50을 뺀 값(GA4)
  assert.ok(!판.기록().some(x => x.who === 'aaa' || x.who === 'bbb'), '프로모 키로 끝났는데 구독 계정을 서버에 보냈다');
  const 비용 = 판.키.기록().find(x => x.용도 === 'opus-worker:remote');
  assert.deepEqual([비용.키이름, 비용.추정USD, 비용.키지문], ['promo', 0.031, 크레딧.키지문계산(키값('promo'))]);
  키샘없음(판, r);
});

test('끝까지 · 프로모소진키가 서버에서 남은 상한에 닿으면(error_max_budget_usd) 만료일까지 소진 표시하고 구독 계정이 이어 한다', 끝까지, async t => {
  const 판 = 크레딧무대(t, [], { 프로모: [{ 이름: 'promo', 만료더할일: 3, 한도USD: 5 }] });
  const r = await 판.크돌기({ 'key-promo': { budget: true }, aaa: {} });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, 'done:aaa\n');
  assert.deepEqual(판.기록().filter(x => x.prompt).map(x => x.who), ['key-promo', 'aaa']);
  const 표시 = 판.키.상태().promo;
  const 오늘 = new Date();
  assert.equal(표시.상태, '소진');
  assert.equal(표시.풀림, new Date(오늘.getFullYear(), 오늘.getMonth(), 오늘.getDate() + 4).toISOString());
  assert.equal(판.키.기록().find(x => x.용도 === 'opus-worker:remote').추정USD, 0.031);
  키샘없음(판, r);
});

// ── promo-drain-20261209 교차 검수 GA9 ─────────────────────────────────────────
test('GA9 · 사전 명령 길이 검사는 쓸 프로모 후보가 있을 때만 --max-budget-usd 붙은 꼴로 보고, 없으면 일반 크레딧 명령 길이로 본다', async t => {
  const 상태파일 = path.join(방(t, 'state'), 'pin.sqlite');
  const 바탕 = { 작업ID: 'c-0000000000000-00000000', 앞길: '', 한도초: 3660, 크레딧: true, 모델: 'claude-opus-5-5' };
  const 길이 = { 프로모소진: true, 남은한도USD: 99999.99, 전달상한USD: 99999.99 };
  let 글 = null;
  for (let n = 1000; n < 12000 && !글; n += 4) {
    const 넘길 = ['--append-system-prompt', 'a'.repeat(n)];
    let 일반됨 = true, 프로모됨 = true;
    try { 원격.원격명령(원격.클로드명령({ ...바탕, args: 크레딧.크레딧인자({ model: 'claude-opus-5-5', 넘길 }) })); } catch { 일반됨 = false; }
    try { 원격.원격명령(원격.클로드명령({ ...바탕, args: 크레딧.크레딧인자({ model: 'claude-opus-5-5', 넘길 }, 길이) })); } catch { 프로모됨 = false; }
    if (일반됨 && !프로모됨) 글 = 'a'.repeat(n);
  }
  assert.ok(글, '일반 크레딧 명령만 들어가는 길이를 찾지 못했다');
  const 돌기 = env => 조용히(() => 원격.실행(['--점검', '--json', '--크레딧', '--model', 'claude-opus-5-5', '--', '--append-system-prompt', 글], { SYNK_OPUS_WORKER_STATE: 상태파일, ...env },
    { 열쇠있음: () => true, 일꾼서버: { 주소얻기: async () => null } }));
  const 키만 = 키판(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  assert.notEqual((await 돌기(키만.env)).code, 2, '프로모 후보가 없는데 프로모 명령 길이로 거절했다');
  const 프로모있음 = 키판(t, [], { 프로모: [{ 이름: 'promo' }] });
  assert.equal((await 돌기(프로모있음.env)).code, 2, '프로모 후보가 있는데 --max-budget-usd 붙은 길이를 보지 않았다');
});

test('r2 GA5 · 프로모 후보만 있을 때는 중복 --max-budget-usd가 합쳐진 실제 프로모 명령 길이만 본다', async t => {
  const 상태파일 = path.join(방(t, 'state'), 'pin.sqlite');
  const 바탕 = { 작업ID: 'c-0000000000000-00000000', 앞길: '', 한도초: 3660, 크레딧: true, 모델: 'claude-opus-5-5' };
  const 길이 = { 프로모소진: true, 남은한도USD: 99999.99, 전달상한USD: 99999.99 };
  let 글 = null;
  for (let n = 1000; n < 12000 && !글; n += 4) {
    const 넘길 = ['--max-budget-usd', '10', '--max-budget-usd', '20', '--append-system-prompt', 'a'.repeat(n)];
    let 일반됨 = true, 프로모됨 = true;
    try { 원격.원격명령(원격.클로드명령({ ...바탕, args: 크레딧.크레딧인자({ model: 'claude-opus-5-5', 넘길 }) })); } catch { 일반됨 = false; }
    try { 원격.원격명령(원격.클로드명령({ ...바탕, args: 크레딧.크레딧인자({ model: 'claude-opus-5-5', 넘길 }, 길이) })); } catch { 프로모됨 = false; }
    if (!일반됨 && 프로모됨) 글 = 'a'.repeat(n);
  }
  assert.ok(글, '프로모 명령만 들어가는 길이를 찾지 못했다');
  const 프로모만 = 키판(t, [], { 프로모: [{ 이름: 'promo' }] });
  const r = await 조용히(() => 원격.실행(['--점검', '--json', '--크레딧', '--model', 'claude-opus-5-5', '--', '--max-budget-usd', '10', '--max-budget-usd', '20', '--append-system-prompt', 글],
    { SYNK_OPUS_WORKER_STATE: 상태파일, ...프로모만.env }, { 열쇠있음: () => true, 일꾼서버: { 주소얻기: async () => null } }));
  assert.notEqual(r.code, 2, '프로모 후보만 있는데 일반 크레딧 명령 길이로 거절했다');
});
