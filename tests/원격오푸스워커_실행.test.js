'use strict';
const { test } = require('node:test');
const {
  assert, crypto, fs, os, path, spawn, spawnSync,
  윈도우, 부모git변수, 원격, 오푸스, 일꾼서버,
  배시, 배시환경, 배시돌기, 차례로, 기한, 소스글, 해시, 방, git환경, git, 쓰기, 읽기, 있음, 저장소,
  조용히, 부르면안됨, 항목, 끝까지, 잠깐, 나올때까지, 살아있나, 못죽임, 떠돌이, 무대, 비밀샘없음,
  설정방, 가짜claude, 가짜flock, 가짜ps, 가짜sudo, 가짜pkill, 가짜id, 가짜stat, 그냥됨,
  첫EPERM, 디스크오류, 잠금자리, 회수엿보기, 회수돌리기, 추적풀기, 길더하기, 파일글,
} = require('./lib/원격오푸스워커_무대.js');
// ── 4~6) 처음부터 끝까지 ─────────────────────────────────────────────
test('끝까지 · 커밋과 미커밋 변경을 보내고, 0토큰 점검 뒤 돌고, 갱신된 로그인과 바뀐 파일만 되받는다', 끝까지, async t => {
  const 판 = 무대(t);
  쓰기(판.뿌리, 'a.txt', 'local edit\n'); 쓰기(판.뿌리, '새.txt', 'untracked\n'); 쓰기(판.뿌리, 'my.key', 'K'); fs.rmSync(path.join(판.뿌리, 'two.txt'));
  fs.mkdirSync(path.join(판.캐시, 'node_modules', 'm'), { recursive: true });
  const repo앞 = git(path.join(판.러너집, 'repo'), 'for-each-ref');
  const r = await 판.돌기({ aaa: { write: { 'a.txt': 'remote edit\n', '한글/새 파일.txt': 'made\n', '.tmp/junk': 'x', 'node_modules2/ok.txt': 'ok' }, rm: ['sub/del.txt'], commit: true, refresh: 500 } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, 'done:aaa\n');
  assert.equal(읽기(판.뿌리, 'a.txt'), 'remote edit\n');
  assert.equal(읽기(판.뿌리, '한글/새 파일.txt'), 'made\n');
  assert.equal(읽기(판.뿌리, '새.txt'), 'untracked\n');
  assert.ok(!있음(판.뿌리, 'sub') && !있음(판.뿌리, '.tmp/junk') && !있음(판.뿌리, 'two.txt'));
  assert.equal(읽기(판.뿌리, 'node_modules2/ok.txt'), 'ok');
  assert.deepEqual(git(판.뿌리, 'for-each-ref', 'refs/synk-claude'), '');

  const 기록 = 판.기록();
  assert.deepEqual(기록.map(x => (x.auth ? 'auth' : x.run ? 'run' : x.control || 'prompt')), ['auth', 'run', 'initialize', 'get_usage', 'auth', 'prompt', 'auth']);
  assert.ok(기록.every(x => !x.keys || x.keys.length === 0), '과금 환경변수가 남았다');
  const 실행 = 기록.find(x => x.run);
  assert.deepEqual(실행.args.slice(0, 5), ['-p', '--model', 'm', '--permission-mode', 'auto']);
  assert.deepEqual(실행.files, ['.claude.json', '.credentials.json']);
  if (!윈도우) assert.deepEqual([실행.dirMode, 실행.fileMode], [0o700, 0o600]);
  assert.equal(기록.find(x => x.prompt).prompt, '원래 지시');

  assert.equal(판.표('aaa'), 'tok-aaa-new');
  assert.equal(오푸스.고정계정읽기(판.상태파일).alias, 'aaa');
  assert.match(r.stderr, /┊ \[도구\] Edit/);
  assert.match(r.stderr, /서버에서 갱신된 로그인을 이 PC에 반영했다/);
  assert.match(r.stderr, /my\.key\(비밀 파일 이름\)/);
  assert.ok(!판.명령들.some(c => c.input.includes('my.key')));
  assert.ok(!판.명령들.some(c => c.input.includes('sk-no')));
  비밀샘없음(판, r);
  assert.deepEqual(판.작업들(), []);
  // 로그인은 RAM 자리에만 있었고, 잠금은 처음부터 로그인을 지운 뒤까지 이어졌다(GA1 · GA5 · GA6).
  // 로그인 자리 이름은 <작업ID>-<시도>다(되받을 때의 auth status에는 작업 표시가 없다).
  assert.ok(기록.filter(x => x.dir).every(x => { const m = /[\\/]ram-auth[\\/](c-\d+-[0-9a-f]{8})-1$/.exec(x.dir); return m && (x.job == null || x.job === m[1]); }), JSON.stringify(기록.map(x => x.dir)));
  assert.deepEqual(판.로그인들(), []);
  const 번 = 식 => 판.명령들.findIndex(식);
  const 잠금 = 번(c => /@@LOCKED/.test(c.명령)), 쓰기번 = 번(c => c.input.includes('tok-aaa'));
  const 폐기 = 판.명령들.findLastIndex(c => /rm -rf "\$AUTH_DIR"/.test(c.명령) && /@@(READY|GONE)/.test(c.명령)), 끝 = 번(c => c.명령 === '@@잠금끝');
  assert.ok(잠금 === 0 && 잠금 < 쓰기번 && 쓰기번 < 폐기 && 폐기 < 끝, JSON.stringify([잠금, 쓰기번, 폐기, 끝]));
  assert.equal(git(path.join(판.러너집, 'repo'), 'for-each-ref'), repo앞, '~/repo를 건드렸다');
  assert.ok(!있음(판.러너집, 'slot'));
  // 모든 SSH가 runner로 들어가고, claude는 claude-worker로 빈 환경 · 작업별 HOME에서 돌았다(runner의 표시 · 과금 변수가 넘어가지 않았다).
  assert.ok(기록.every(x => !x.leak || x.leak.length === 0), 'runner의 환경이 claude-worker로 넘어갔다');
  assert.ok(기록.filter(x => x.home).every(x => /[\\/]claude-jobs[\\/]c-\d+-[0-9a-f]{8}[\\/]home$/.test(x.home)), JSON.stringify(기록.map(x => x.home)));
  // 미러는 runner 자리에 있고 누구나 읽기만 한다(core.sharedRepository 0644).
  assert.equal(git(판.미러, 'config', 'core.sharedRepository'), '0644');
  assert.deepEqual(r.로컬부름, []);
});

test('끝까지 · 서버에 ~/repo가 없고 미러만 있어도 없는 커밋만 묶어 보내고, 하위 폴더에서 돈다', 끝까지, async t => {
  const 판 = 무대(t, { 서버저장소: false });
  git(판.러너집, 'clone', '-q', '--mirror', 판.뿌리, 판.미러);
  git(판.미러, 'update-ref', 'refs/heads/master', `${git(판.뿌리, 'rev-parse', 'HEAD~1')}`);
  쓰기(판.뿌리, 'three.txt', '3'); git(판.뿌리, 'add', '-A'); git(판.뿌리, 'commit', '-qm', 'three');
  const r = await 판.돌기({ aaa: { write: { 'in.txt': 'sub' } } }, { 인자: ['--작업폴더', path.join(판.뿌리, '한글')] });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(읽기(판.뿌리, '한글/in.txt'), 'sub');
  assert.equal(path.basename(판.기록().find(x => x.run).cwd), '한글');
  assert.ok(판.명령들.some(c => /\.bundle/.test(c.명령)));
});

test('끝까지 · 작업 참조를 지운 뒤에도 기준 참조가 남아 다음 작업은 그 커밋부터 증분만 보낸다', 끝까지, async t => {
  const 판 = 무대(t);
  const 미러 = 판.미러;
  const 묶음들 = () => 판.명령들.filter(c => c.input.startsWith('# v2 git bundle') || c.input.startsWith('# v3 git bundle'));
  const 첫머리 = git(판.뿌리, 'rev-parse', 'HEAD');
  const 하나 = await 판.돌기({ aaa: {} });
  assert.equal(하나.code, 0, 하나.stderr);
  assert.equal(git(미러, 'rev-parse', 'refs/synk-base/last'), 첫머리);
  assert.equal(git(미러, 'for-each-ref', 'refs/synk-claude'), '');
  쓰기(판.뿌리, 'three.txt', '3'); git(판.뿌리, 'add', '-A'); git(판.뿌리, 'commit', '-qm', 'three');
  const 둘 = await 판.돌기({ aaa: {} });
  assert.equal(둘.code, 0, 둘.stderr);
  assert.equal(묶음들().length, 2);
  assert.ok(묶음들()[1].input.includes(`\n-${첫머리}`), '앞 작업이 보낸 커밋을 증분 기준으로 쓰지 않았다');
  assert.equal(git(미러, 'rev-parse', 'refs/synk-base/last'), git(판.뿌리, 'rev-parse', 'HEAD'));
});

test('끝까지 · --유지여도 로그인은 지우고 작업 폴더만 남긴다 · 이 PC의 로그인이 더 새것이면 보존한다', 끝까지, async t => {
  const 판 = 무대(t);
  const 로컬파일 = path.join(판.계정들[0].configDir, '.credentials.json');
  const r = await 판.돌기({ aaa: { refresh: 200, local: { [로컬파일]: JSON.stringify({ claudeAiOauth: { accessToken: 'tok-aaa-local', refreshToken: 'ref-x', expiresAt: 300 } }) } } }, { 인자: ['--유지'] });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(판.표('aaa'), 'tok-aaa-local');
  assert.match(r.stderr, /이 PC의 로그인이 더 새것이라/);
  assert.equal(판.작업들().length, 1);
  assert.deepEqual(fs.readdirSync(path.join(판.서버집, 'claude-jobs', 판.작업들()[0])).filter(x => x !== 'work' && x !== 'home'), []);
  assert.deepEqual(판.로그인들(), [], '--유지인데 RAM의 로그인을 남겼다'); // GB5
  // 남긴 때를 runner 전용 자리에 적는다 — 3시간은 이때부터 센다(GC5).
  assert.ok(fs.existsSync(path.join(판.잠금자리, `.keep.${판.작업들()[0]}`)), '남긴 때를 적지 않았다');
  비밀샘없음(판, r);
});

test('끝까지 · 일하는 동안 이 PC에서 같은 파일이 바뀌면 덮지 않고 .tmp에 남기고 종료 1, 다시 돌지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  const r = await 판.돌기({ aaa: { write: { 'a.txt': 'remote\n', 'n.txt': 'new\n' }, local: { [path.join(판.뿌리, 'a.txt')]: 'human\n' } } });
  assert.equal(r.code, 1);
  assert.equal(r.stdout, '');
  assert.equal(읽기(판.뿌리, 'a.txt'), 'human\n');
  assert.ok(!있음(판.뿌리, 'n.txt'), '충돌인데 다른 파일을 썼다');
  const 보관 = path.join(판.뿌리, '.tmp', '원격오푸스워커');
  const [id] = fs.readdirSync(보관);
  const m = JSON.parse(읽기(보관, `${id}/manifest.json`));
  assert.deepEqual(m.충돌.map(c => c.path), ['a.txt']);
  assert.deepEqual(m.files.map(f => f.path).sort(), ['a.txt', 'n.txt']);
  assert.equal(읽기(보관, `${id}/files/a.txt`), 'remote\n');
  assert.equal(읽기(보관, `${id}/결과.txt`), 'done:aaa\n');
  assert.match(r.stderr, /a\.txt: 이 PC에서 그 사이 바뀌었다/);
  assert.deepEqual(r.로컬부름, []);
  assert.deepEqual(판.작업들(), []);
});

test('끝까지 · 서버가 비밀 파일 이름을 만들어 오면 하나도 반영하지 않고 서버 작업 폴더를 남긴다', 끝까지, async t => {
  const 판 = 무대(t);
  const r = await 판.돌기({ aaa: { write: { 'ok.txt': 'x', 'x/id.pem': 'bad' } } });
  assert.equal(r.code, 1);
  assert.ok(!있음(판.뿌리, 'ok.txt') && !있음(판.뿌리, 'x'));
  assert.match(r.stderr, /비밀 파일일 수 있는 이름이다: x\/id\.pem/);
  assert.equal(판.작업들().length, 1);
  assert.deepEqual(판.로그인들(), []);
  assert.deepEqual(r.로컬부름, []);
});

for (const [이름, 계획] of [['종량제', { overage: true }], ['한도', { limit: true }]]) {
  test(`끝까지 · 실행 중 ${이름}에 걸리면 고정을 비우고 로그인을 지운 뒤 같은 작업 폴더에서 다음 계정이 이어 한다`, 끝까지, async t => {
    const 판 = 무대(t);
    const r = await 판.돌기({ aaa: { ...계획, write: { 'half.txt': 'half' }, refresh: 500 }, bbb: { write: { 'rest.txt': 'rest' } } });
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout, 'done:bbb\n');
    assert.deepEqual([읽기(판.뿌리, 'half.txt'), 읽기(판.뿌리, 'rest.txt')], ['half', 'rest']);
    const 지시들 = 판.기록().filter(x => x.prompt);
    assert.deepEqual(지시들.map(x => x.who), ['aaa', 'bbb']);
    assert.equal(지시들[1].prompt, 원격.이어하기지시문('원래 지시', 'aaa works'));
    const 실행들 = 판.기록().filter(x => x.run);
    assert.equal(실행들[0].cwd, 실행들[1].cwd);
    assert.equal(오푸스.고정계정읽기(판.상태파일).alias, 'bbb');
    assert.equal(판.표('aaa'), 'tok-aaa-new');
    assert.equal(판.표('bbb'), 'tok-bbb');
    // 다음 계정의 로그인을 보내기 전에 앞 로그인을 지운다.
    const 순서 = 판.명령들.map(c => (c.input.includes('tok-aaa') ? '보냄a' : c.input.includes('tok-bbb') ? '보냄b' : /rm -rf "\$AUTH_DIR"\n\[ !/.test(c.명령) ? '지움' : null)).filter(Boolean);
    assert.deepEqual(순서.slice(0, 4), ['보냄a', '지움', '보냄b', '지움']);
    비밀샘없음(판, r);
    assert.deepEqual(판.작업들(), []);
  });
}

test('끝까지 · 0토큰 점검에서 걸린 계정에는 지시문이 가지 않고, 모두 막히면 종료 3으로 끝나 로컬 대체하지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  const r = await 판.돌기({ aaa: { extra: true }, bbb: { account: { apiKeySource: 'ANTHROPIC_API_KEY' } } });
  assert.equal(r.code, 3, r.stderr);
  assert.equal(판.기록().filter(x => x.prompt).length, 0);
  assert.match(r.stderr, /aaa 건너뜀 · 지시문을 보내기 전 종량제/);
  assert.match(r.stderr, /bbb 건너뜀 · 지시문을 보내기 전 인증/);
  assert.equal(오푸스.고정계정읽기(판.상태파일), null);
  assert.deepEqual(r.로컬부름, []);
  assert.deepEqual(판.작업들(), []);
});

test('끝까지 · 로그인 파일이 없는 계정은 확인실패로 건너뛰고 다음 계정이 돈다 · 다른 계정을 덮지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  fs.rmSync(path.join(판.계정들[0].configDir, '.credentials.json'));
  const r = await 판.돌기({ bbb: {} });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /aaa 건너뜀 · 지시문을 보내기 전 확인실패\(이 PC의 로그인 파일을 쓸 수 없다\(ENOENT\)\)/);
  assert.ok(!판.명령들.some(c => c.input.includes('tok-aaa')));
});

test('로컬 대체 · 지시문을 보내기 전 서버 문제면 이미 읽은 지시문으로 이 PC에서 돌고, 끄면 종료 1', 끝까지, async t => {
  const 판 = 무대(t);
  const 경우들 = [
    ['SYNK_일꾼=끔', { 환경: { SYNK_일꾼: '끔' } }],
    ['열쇠 없음', { 덧: { 열쇠있음: () => false } }],
    ['기동 실패', { 덧: { 일꾼서버: { 주소얻기: async () => null } } }],
    ['조회 실패', { 덧: { 일꾼서버: { 주소얻기: async () => { throw new Error('API 오류'); } } } }],
    ['준비 실패', { 덧: { ssh실행: () => ({ status: 90, stdout: '', stderr: 'missing: claude' }) } }],
  ];
  for (const [이름, 옵션] of 경우들) {
    const r = await 판.돌기({}, { 인자: ['--로컬대체', '--유지', '--시간한도', '90'], ...옵션 });
    assert.equal(r.code, 0, `${이름}: ${r.stderr}`);
    assert.deepEqual(r.로컬부름, [{ a: ['--model', 'm', '--작업폴더', 판.뿌리], o: { 원래글: '원래 지시', 지시문파일: null } }], 이름);
    assert.match(r.stderr, /서버를 쓰지 못해 이 PC에서 돈다/, 이름);
    const 끔 = await 판.돌기({}, { 인자: [], ...옵션 });
    assert.equal(끔.code, 1, 이름);
    assert.deepEqual(끔.로컬부름, [], 이름);
  }
  assert.deepEqual(판.기록(), []);
});

test('서버가 RUNNING인데 SSH가 대답하지 않으면 실패 글이 「대답이 없다」이고 「스팟 자리 없음」이 아니다(장 261213-ALL-worker-memory-guard)', 끝까지, async t => {
  const 판 = 무대(t);
  const 멎음 = { 서버이름: 'synk-worker-1', 주소얻기상세: async o => ({ 주소: null, 상태: 'RUNNING', 켬: false, 켜기: Boolean(o?.켜기) }), 못씀글: 일꾼서버.못씀글 };
  const 끔 = await 판.돌기({}, { 인자: [], 덧: { 일꾼서버: 멎음 } });
  assert.equal(끔.code, 1, 끔.stderr);
  assert.match(끔.stderr, /켜져 있지만 대답이 없다\(멎음\)/);
  assert.doesNotMatch(끔.stderr, /스팟/);
  const 대체 = await 판.돌기({}, { 인자: ['--로컬대체', '--유지', '--시간한도', '90'], 덧: { 일꾼서버: 멎음 } });
  assert.equal(대체.code, 0, 대체.stderr);
  assert.match(대체.stderr, /대답이 없다/);
  assert.doesNotMatch(대체.stderr, /스팟/);
  // 서버가 실제로 켜지지 않았을 때만 스팟 말을 쓴다
  const 꺼짐 = await 판.돌기({}, { 인자: [], 덧: { 일꾼서버: { ...멎음, 주소얻기상세: async () => ({ 주소: null, 상태: 'TERMINATED', 켬: true, 켜기: true }) } } });
  assert.match(꺼짐.stderr, /켜지 못했다\(상태 TERMINATED · 스팟 자리 없음일 수 있다\)/);
  // 상태 출력(--점검)도 멎음을 꺼짐과 가른다
  const 점검 = await 조용히(() => 원격.실행(['--점검', '--json'], {}, { 열쇠있음: () => true, 일꾼서버: { ...멎음, 주소얻기상세: async () => ({ 주소: null, 상태: 'RUNNING', 켬: false, 켜기: false }) } }));
  const 서버 = JSON.parse(점검.stdout).서버;
  assert.equal(서버.상태, '멎음');
  assert.match(서버.까닭, /대답이 없다/);
  assert.deepEqual(판.기록(), []);
});

test('로컬 대체 · 서버의 claude가 지시문을 받기 전에 죽거나 로그인 보내기가 끊기면 로그인을 지우고 이 PC에서 돈다', 끝까지, async t => {
  const 판 = 무대(t);
  const 죽음 = await 판.돌기({ aaa: { die: 7 } });
  assert.equal(죽음.code, 0, 죽음.stderr);
  assert.equal(죽음.로컬부름.length, 1, 죽음.stderr);
  assert.deepEqual(판.작업들(), []);
  판.끼우기 = 명령 => (/mkdir -m 700 "\$AUTH_DIR"/.test(명령) ? { status: 255, stdout: '', stderr: 'closed' } : null);
  const 끊김 = await 판.돌기({});
  assert.equal(끊김.로컬부름.length, 1, 끊김.stderr);
  assert.deepEqual(판.작업들(), []);
  비밀샘없음(판, 죽음);
});

test('로컬 대체 · 지시문을 보낸 뒤 실패하거나 되받기가 끊기면 이 PC에서 다시 돌지 않고 서버 작업을 남긴다', 끝까지, async t => {
  const 판 = 무대(t);
  const 실패 = await 판.돌기({ aaa: { error: true } });
  assert.equal(실패.code, 4, 실패.stderr);
  assert.deepEqual(실패.로컬부름, []);
  assert.equal(판.작업들().length, 1);
  판.끼우기 = 명령 => (/SYNK_JOB_DIR=/.test(명령) ? { status: 255, stdout: '', stderr: 'closed' } : null);
  const 끊김 = await 판.돌기({ aaa: { write: { 'n.txt': 'x' } } });
  assert.equal(끊김.code, 1, 끊김.stderr);
  assert.deepEqual(끊김.로컬부름, []);
  assert.match(끊김.stderr, /서버에서 결과를 되받지 못했다[^]*done:aaa/);
  assert.ok(!있음(판.뿌리, 'n.txt'));
  assert.equal(판.작업들().length, 2);
  assert.deepEqual(판.로그인들(), []);
});

test('청소 · 잠금을 쥔 작업이 앞 작업의 남은 프로세스를 모두 멈추고 로그인을 치우며, 작업 폴더는 3시간 지난 죽은 것만 치운다', 끝까지, async t => {
  const 판 = 무대(t);
  const 일방 = path.join(판.서버집, 'claude-jobs');
  const 놓기 = (이름, 분, 로그인 = true) => {
    const d = path.join(일방, 이름);
    fs.mkdirSync(d, { recursive: true });
    if (로그인) 쓰기(판.서버집, `ram-auth/${이름}/.credentials.json`, 'x');
    const 때 = new Date(Date.now() - 분 * 60000);
    return { d, 낡게: () => fs.utimesSync(d, 때, 때) };
  };
  놓기('c-old', 200).낡게();
  놓기('c-mid', 30).낡게();
  놓기('c-new', 1).낡게();
  놓기('c-reused', 200, false).낡게();
  // 앞 작업이 남긴 claude-worker 프로세스(그 작업 폴더에서 도는) — 잠금을 쥔 작업은 이름 · 표식과 상관없이 모두 멈춘다.
  const 살리기 = async 이름 => {
    const p = 판.cw띄우기(`cd 'claude-jobs/${이름}' && echo ready && read x`);
    t.after(() => p.kill('SIGKILL'));
    await 기한(new Promise(끝 => p.stdout.once('data', 끝)), 30000, 'claude-worker 쪽 프로세스가 30초 안에 준비되지 않았다');
    return p;
  };
  const 산것 = 놓기('c-live', 200, false);
  const 산놈 = await 살리기('c-live'); 산것.낡게();
  놓기('c-orphan', 1);
  const 고아 = await 살리기('c-orphan');
  const 고아끝 = new Promise(끝 => 고아.once('close', 끝));
  const 산놈끝 = new Promise(끝 => 산놈.once('close', 끝));
  const r = await 판.돌기({ aaa: {} });
  assert.equal(r.code, 0, r.stderr);
  // 잠금은 한 번에 한 작업만 쥐므로, 잠금을 잡았을 때 살아 있는 claude-worker 프로세스는 모두 앞 작업이 남긴 것이다.
  await 고아끝;
  await 산놈끝;
  assert.deepEqual(판.작업들().sort(), ['c-mid', 'c-new', 'c-orphan']);
  assert.deepEqual(판.로그인들(), []);
});

test('쉬면끄기 · 코딩 잠금이 비었으면 RAM의 로그인을 모두 치우고, 잠금을 쥔 동안은 두며, 끄기 직전에는 claude-worker를 죽이고 모두 지운다(GA5 · GA6 · Fable r4)', 끝까지, t => {
  const 집 = 방(t, 'idle');
  const 길env = 배시환경();
  const 길 = spawnSync(배시, ['-c', 'cd "$1" && pwd -P', '-', 집.replaceAll('\\', '/')], { encoding: 'utf8', env: 길env, windowsHide: true }).stdout.trim();
  assert.ok(길);
  const 본 = /쉬면끄기\.sh <<'SH'\n([^]*?)\nSH\n/.exec(일꾼서버.시작스크립트)[1];
  assert.ok(!/mmin/.test(본), '시간으로 어림해 지운다');
  const 글 = 본.replaceAll('/opt/synk-worker', 길).replaceAll('/dev/shm/synk-claude-auth', `${길}/ram`).replaceAll('/dev/shm/synk-claude-slots-auth', `${길}/ram-slots`);
  const 남은 = () => fs.readdirSync(path.join(집, 'ram')).sort();
  const 밖 = 방(t, 'idle-out');
  쓰기(밖, 'keep.txt', 'k');
  // 세션: SSH가 있는 사용자들. 잠금: 쥠 · 놓임 · null(파일 없음). 쥐는때: 잠금을 그 번째로 물을 때부터 쥔다(훑는 사이에 새 작업이 잠금을 쥔다).
  // 들어옴: runner를 그 번째로 물을 때부터 세션이 생긴다(끄기 직전에 들어온 세션).
  const 돌기 = (쉰초, 세션, { 잠금 = null, 쥐는때 = 99, 들어옴 = 99, 링크 = false } = {}) => {
    fs.rmSync(path.join(집, 'ram'), { recursive: true, force: true });
    fs.rmSync(path.join(집, 'claude-lock'), { recursive: true, force: true });
    if (잠금) 쓰기(집, 'claude-lock/coding.lock', '');
    if (링크) fs.symlinkSync(밖, path.join(집, 'ram'), 윈도우 ? 'junction' : 'dir');
    for (const 이름 of 링크 ? [] : ['c-1-1', 'c-1-2', 'c-2-1', '.hidden']) 쓰기(집, `ram/${이름}/x`, 'x');
    쓰기(집, '마지막일.txt', String(Math.floor(Date.now() / 1000) - 쉰초));
    const 앞 = `echo 0 > '${길}/n'; echo 0 > '${길}/m'
id() { [ "$1" = -u ]; }
pgrep() { [ "$1 $3 $4" = "-u -x sshd|sshd-session" ] || return 3; case " ${세션} " in *" $2 "*) return 0;; esac
  if [ "$2" = runner ]; then local n; n=$(($(cat '${길}/m')+1)); echo $n > '${길}/m'; [ $n -ge ${들어옴} ] && return 0; fi; return 1; }
shutdown() { echo "@@OFF $(ls -A '${길}/ram' 2>/dev/null | wc -l | tr -d ' ')"; }
pkill() { echo "@@KILL $*"; }
flock() { if [ "$1 $2" = "-n 9" ]; then echo "@@LOCK9"; [ '${잠금 || ''}' = 쥠 ] && return 1; return 0; fi
  [ "$1" = -n ] && [ "$2" = '${길}/claude-lock/coding.lock' ] || return 9; local n; n=$(($(cat '${길}/n')+1)); echo $n > '${길}/n'
  { [ '${잠금 || ''}' = 쥠 ] || [ $n -ge ${쥐는때} ]; } && return 1; shift 2; "$@"; }
`;
    const r = spawnSync(배시, ['-s'], { input: 앞 + 글 + '\n', encoding: 'utf8', env: 길env, windowsHide: true });
    assert.equal(r.stderr, '');
    return r.stdout.trim();
  };
  const 모두 = ['.hidden', 'c-1-1', 'c-1-2', 'c-2-1'];
  // 코딩 잠금을 쥔 동안에는 runner 세션이 없어도(명령 사이의 틈) 하나도 지우지 않는다.
  assert.equal(돌기(0, 'runner', { 잠금: '쥠' }), '');
  assert.deepEqual(남은(), 모두, '잠금을 쥔 작업의 로그인을 지웠다');
  assert.equal(돌기(0, '', { 잠금: '쥠' }), '');
  assert.deepEqual(남은(), 모두);
  // 잠금이 비었거나 아직 없으면 runner 세션(다른 도구)이 있어도 남김없이 지운다 — 끄지는 않는다.
  for (const 잠금 of ['놓임', null]) {
    assert.equal(돌기(9999, 'runner', { 잠금 }), '', 'runner 세션이 있는데 껐다');
    assert.deepEqual(남은(), [], String(잠금));
  }
  assert.equal(돌기(0, ''), '');
  assert.deepEqual(남은(), []);
  // 훑는 사이에 새 작업이 잠금을 쥐면 그 뒤로는 지우지 않는다.
  assert.equal(돌기(0, 'runner', { 잠금: '놓임', 쥐는때: 3 }), '');
  assert.equal(남은().length, 2, JSON.stringify(남은()));
  // 30분 넘게 runner 세션이 없으면 claude-worker를 모두 죽이고 로그인을 남김없이 지운 뒤 끈다.
  assert.equal(돌기(9999, ''), '@@KILL -KILL -u claude-worker\n@@OFF 0', '로그인을 다 지우기 전에 껐다');
  // 잠금 자리가 있으면 먼저 코딩 잠금(fd 9)을 배타로 쥐고, 쥔 채로 죽이고 지우고 끈다(GD1).
  assert.equal(돌기(9999, '', { 잠금: '놓임' }), '@@LOCK9\n@@KILL -KILL -u claude-worker\n@@OFF 0');
  // 코딩 잠금을 다른 작업이 쥐고 있으면(돌고 있는 작업) 끄지도 죽이지도 지우지도 않는다(GD1).
  assert.equal(돌기(9999, '', { 잠금: '쥠' }), '@@LOCK9', '잠금을 쥔 작업이 있는데 껐다');
  assert.deepEqual(남은(), 모두, '잠금을 쥔 작업의 로그인을 지웠다');
  // 잠금을 쥔 뒤 세션을 다시 본다 — 그 사이 들어온 runner 세션이 있으면 아무것도 하지 않는다.
  assert.equal(돌기(9999, '', { 들어옴: 3 }), '');
  // 죽인 뒤 끄기 직전에 runner 세션이 들어오면 끄지 않는다.
  assert.equal(돌기(9999, '', { 들어옴: 4 }), '@@KILL -KILL -u claude-worker');
  // 로그인 뿌리가 링크면 따라가지 않는다.
  assert.match(돌기(9999, '', { 링크: true }), /^@@KILL -KILL -u claude-worker\n@@OFF \d+$/);
  assert.equal(읽기(밖, 'keep.txt'), 'k', '링크를 따라가 다른 곳을 지웠다');
});
