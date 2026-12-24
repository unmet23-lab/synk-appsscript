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

// ── 1) 인자 ──────────────────────────────────────────────────────────
test('인자 · 기본값과 원격 전용 인자, 로컬 대체 기본값을 가른다', () => {
  const 기본 = 원격.인자읽기([]);
  assert.equal(기본.로컬대체, false);
  assert.equal(기본.시간한도, 7200);
  assert.equal(원격.인자읽기(['--로컬대체']).로컬대체, true);
  const 여럿 = 원격.인자읽기(['--점검', '--json', '--유지', '--시간한도', '90', '--100포함', '--model', 'm', '--', '--json']);
  assert.deepEqual([여럿.점검, 여럿.json, 여럿.유지, 여럿.시간한도, 여럿.소진포함, 여럿.model, 여럿.넘길], [true, true, true, 90, true, 'm', ['--json']]);
  assert.equal(원격.인자읽기(['--지시문', '--점검']).지시문, '--점검');
  for (const 나쁨 of [['--시간한도', '59'], ['--시간한도', 'x'], ['--json'], ['--시간한도'], ['--모름'], ['--원격'], ['--로컬대체없음']]) assert.throws(() => 원격.인자읽기(나쁨), { 종료: 2 });
  assert.deepEqual(원격.로컬인자(['--model', 'm', '--유지', '--시간한도', '90', '--로컬대체', '--100포함', '--', '--유지']), ['--model', 'm', '--100포함', '--', '--유지']);
});

test('인자 · --resume과 금지 플래그는 서버를 부르기 전에 종료 2, 이 PC에서도 대신 돌지 않는다', async () => {
  let 로컬 = 0;
  for (const 넘길 of [['--resume', 'abc'], ['-r', 'abc'], ['--resume=abc'], ['--permission-mode', 'x'], ['--settings', 'x'], ['--mcp-config=x'], ['--continue'], ['--setting-sources', 'x'], ['--model', 'x'], ['--append-system-prompt', 'x'.repeat(9000)]]) {
    const r = await 조용히(() => 원격.실행(['--로컬대체', '--', ...넘길], {}, { ...부르면안됨, 로컬실행: () => { 로컬++; return 0; } }));
    assert.equal(r.code, 2, 넘길.join(' '));
    if (/^(--resume|-r)/.test(넘길[0])) assert.match(r.stderr, /이 PC에서 node tools\/오푸스워커\.js -- --resume/);
  }
  assert.equal(로컬, 0);
});

test('인자 · git 저장소가 아니거나 커밋이 없는 작업 폴더, 빈 지시문은 종료 2', async t => {
  const 빈 = 방(t, 'nogit');
  assert.equal((await 조용히(() => 원격.실행(['--작업폴더', 빈], { }, 부르면안됨))).code, 2);
  git(빈, 'init', '-q');
  assert.equal((await 조용히(() => 원격.실행(['--작업폴더', 빈], { }, 부르면안됨))).code, 2);
  assert.equal((await 조용히(() => 원격.실행(['--작업폴더', path.join(빈, '없음')], { }, 부르면안됨))).code, 2);
  assert.equal((await 조용히(() => 원격.실행(['--작업폴더', 저장소(t)], { }, { ...부르면안됨, 원래글: ' \n' }))).code, 2);
});

test('점검 · 꺼짐과 켜짐과 못씀을 JSON으로 내고 서버를 켜지 않는다 · 계정 폴더와 이메일은 내지 않는다', async t => {
  const 상태파일 = path.join(방(t, 'state'), 'pin.sqlite');
  오푸스.고정계정저장(상태파일, { 이름: 'aaa', configDir: 설정방, folder: 'claude-aaa', email: 'aaa@example.com', orgId: 'o' });
  const env = { SYNK_OPUS_WORKER_STATE: 상태파일 };
  const 부름 = [];
  const 돌기 = (주소, 덧 = {}, 환경 = {}) => 조용히(() => 원격.실행(['--점검', '--json'], { ...env, ...환경 }, { 열쇠있음: () => true,
    일꾼서버: { 서버이름: 'synk-worker-1', 주소얻기: async o => { 부름.push(o); return 주소; } },
    ssh실행: () => ({ status: 0, stdout: '@@CLAUDE 2.1.323 (Claude Code)\n@@REPO\n@@READY\n', stderr: '' }), ...덧 }));
  const 꺼짐 = await 돌기(null);
  assert.equal(꺼짐.code, 0);
  assert.equal(JSON.parse(꺼짐.stdout).서버.상태, '꺼짐');
  const 켜짐 = JSON.parse((await 돌기('1.2.3.4')).stdout);
  assert.deepEqual([켜짐.서버.상태, 켜짐.서버.claude, 켜짐.서버.저장소미러, 켜짐.서버.노드캐시, 켜짐.고정계정.별칭], ['켜짐', '2.1.323 (Claude Code)', true, false, 'aaa']);
  assert.ok(!JSON.stringify(켜짐).includes('example.com') && !('configDir' in 켜짐.고정계정));
  assert.deepEqual(부름, [{ 켜기: false }, { 켜기: false }]);
  assert.equal(JSON.parse((await 돌기('1.2.3.4', { ssh실행: () => ({ status: 255, stdout: '', stderr: '' }) })).stdout).서버.상태, '확인실패');
  assert.equal(JSON.parse((await 돌기('x', {}, { SYNK_일꾼: '끔' })).stdout).서버.상태, '못씀');
  assert.equal(JSON.parse((await 돌기('x', { 열쇠있음: () => false })).stdout).서버.상태, '못씀');
  const 글 = await 조용히(() => 원격.실행(['--점검'], env, { 열쇠있음: () => true, 일꾼서버: { 주소얻기: async () => null } }));
  assert.match(글.stdout, /서버 synk-worker-1: 꺼짐\n고정 구독 계정: aaa/);
});

// ── 2) 경로 안전 ─────────────────────────────────────────────────────
test('경로 · 위험한 경로와 비밀 파일과 링크와 크기 초과를 모두 거절한다', () => {
  for (const p of ['../x', 'a/../../x', '/etc/x', 'C:/x', 'C:x', 'a\\b', '', './a', 'a//b', 'a/', 'a\0b', '.git/config', '.GIT/config', 'sub/.git/x', 'git~1/config', '.git./x', '.git /x',
    'node_modules/x', 'a/Node_Modules/x', '.tmp/x', 'a/.tmp', 'a:stream', 'nul', 'a/CON.txt', 'a.', ' a', 'a\nb',
    '.env', 'a/.env', '.env.local', '.credentials.json', 'x/.claude.json', '.clasprc.json', '로그인.txt', 'a/로그인.txt'.normalize('NFD'), '내비밀번호.md', 'my-PassWord-list.txt', 'k.pem', 'k.KEY', 'secrets/a', 'x/secrets/y']) {
    assert.throws(() => 원격.묶음검사({ files: [항목(p)] }), undefined, JSON.stringify(p));
    assert.throws(() => 원격.묶음검사({ files: [{ path: p, status: 'D' }] }), undefined, `D ${JSON.stringify(p)}`);
  }
  assert.throws(() => 원격.묶음검사({ files: [항목('a', 'x', { mode: '120000' })] }), /심볼릭 링크/);
  assert.throws(() => 원격.묶음검사({ files: [항목('a', 'x', { mode: '160000' })] }), /다른 저장소/);
  assert.throws(() => 원격.묶음검사({ files: [항목('a', 'x', { status: 'R' })] }), /모르는 변경/);
  assert.throws(() => 원격.묶음검사({ files: [항목('a', 'x', { sha256: '0'.repeat(64) })] }), /SHA-256/);
  assert.throws(() => 원격.묶음검사({ files: [항목('a', 'x', { size: 2 })] }), /SHA-256/);
  assert.throws(() => 원격.묶음검사({ files: [항목('a', 'x', { data: undefined })] }), /내용이 없다/);
  assert.throws(() => 원격.묶음검사({ files: [항목('A.txt'), 항목('a.txt')] }), /두 번/);
  assert.throws(() => 원격.묶음검사({ files: [항목('a', 'x', { size: (20 << 20) + 1 })] }), /20 MiB/);
  const 큰 = 'x'.repeat(18 << 20);
  assert.throws(() => 원격.묶음검사({ files: [항목('a', 큰), 항목('b', 큰), 항목('c', 큰)] }), /50 MiB/);
  assert.throws(() => 원격.묶음검사(null));
  assert.deepEqual(원격.묶음검사({ files: [항목('한글/새 파일.txt'), { path: 'z', status: 'D' }] }).map(f => [f.path, f.status]), [['한글/새 파일.txt', 'A'], ['z', 'D']]);
});

test('경로 · 원격 명령은 ASCII이고 너무 길면 던진다 · origin 주소에서 로그인 정보를 뺀다', () => {
  const 글 = 원격.원격명령("echo '한글'");
  assert.match(글, /^[\x00-\x7f]+$/);
  assert.throws(() => 원격.원격명령('x'.repeat(8000)), /너무 길다/);
  assert.equal(원격.공개주소('https://user:tok@github.com/a/b.git'), 'https://github.com/a/b.git');
  assert.equal(원격.공개주소('git@github.com:a/b.git'), 'https://github.com/a/b.git');
  assert.equal(원격.공개주소('file:///x'), null);
  assert.equal(원격.공개주소("https://h/a';rm -rf ~"), null);
  const 명령 = 원격.클로드명령({ 작업ID: 'c-1', 앞길: '', args: ['-p', "it's"], 한도초: 60 });
  // 빈 환경(env -i)으로 내려가 과금 · 중첩 환경변수가 하나도 넘어가지 않는다 — 넘기는 것은 HOME · PATH · 로그인 자리 · 작업 표시뿐이다.
  assert.ok(명령.includes('sudo -n -u claude-worker env -i HOME="$JOB_DIR/home" PATH="$PATH" CLAUDE_CONFIG_DIR="$AUTH_DIR" SYNK_REMOTE_JOB=c-1 DISABLE_AUTOUPDATER=1 /bin/sh -c'));
  for (const k of 원격.비울환경) if (k !== 'CLAUDE_CONFIG_DIR') assert.ok(!명령.includes(k), k);
  assert.ok(명령.includes(`'it'\\''s'`));
  assert.throws(() => 원격.클로드명령({ 작업ID: '../x', 앞길: '', args: [] }), /작업 ID/);
});

test('시작 스크립트 · claude-worker를 SSH 없는 실행 주체로 켤 때마다 맞추고, 통제 자리는 모두 runner 것으로 둔다(GA1 · GA6 · Fable r4 P1-1)', { skip: 배시 ? false : 'bash가 없다' }, () => {
  const s = 일꾼서버.시작스크립트;
  const 묶음 = s.slice(s.indexOf('setup_claude_user()'));
  assert.ok(s.indexOf('setup_claude_user()') > s.lastIndexOf('준비_렌더도커.txt'));
  // SSH로 들어오지 못하고(셸 nologin · DenyUsers) 그룹에도 넣지 않는다.
  assert.match(묶음, /useradd -m -s \/usr\/sbin\/nologin claude-worker/);
  assert.match(묶음, /usermod -s \/usr\/sbin\/nologin claude-worker/);
  assert.ok(!/usermod[^\n]*-a?G[^\n]*claude-worker|-G [^\n]*claude-worker/.test(s), 'claude-worker를 그룹에 넣었다');
  // 설정은 임시 파일에 쓰고 한 번에 갈아 끼운다 — 쓰기나 교체가 실패하면 기존 설정을 지키고 준비 실패다(v3 GE5).
  // 8슬롯(멀티슬롯 확장) — DenyUsers에 claude-worker-1..8도 함께 막는다(줄 하나에 9명).
  assert.ok(묶음.includes(`printf 'DenyUsers claude-worker claude-worker-1 claude-worker-2 claude-worker-3 claude-worker-4 claude-worker-5 claude-worker-6 claude-worker-7 claude-worker-8\nMatch User runner\n  ClientAliveInterval 30\n  ClientAliveCountMax 3\n' > /etc/ssh/sshd_config.d/.60-synk-claude.tmp && mv -f /etc/ssh/sshd_config.d/.60-synk-claude.tmp /etc/ssh/sshd_config.d/60-synk-claude.conf || { rm -f /etc/ssh/sshd_config.d/.60-synk-claude.tmp; return 1; }`));
  // 소켓 활성화로 sshd가 한 번도 돌지 않았어도 sshd -t가 돌게 /run/sshd를 먼저 맞춘다(v3 GE6).
  차례로(묶음, ['.60-synk-claude.tmp && mv -f', 'install -d -m 755 -o root -g root /run/sshd || return 1', 'if sshd -t;'], 'sshd 설정 차례');
  // ssh.service가 소켓 활성화로 아직 비활성이면 다시 읽기를 건너뛴다 — 문법만 맞으면 실패로 치지 않는다(CD1).
  assert.ok(묶음.includes('if sshd -t; then if systemctl is-active --quiet ssh; then systemctl reload ssh || return 1; fi; else rm -f /etc/ssh/sshd_config.d/60-synk-claude.conf; return 1; fi'));
  // 홈은 root 것(555)으로 비운다 — authorized_keys · .bashrc · .profile 같은 지속 스크립트 자리가 없다(링크는 따라가지 않는다).
  assert.match(묶음, /chown root:root \/home\/claude-worker && chmod 555 \/home\/claude-worker/);
  assert.match(묶음, /rm -rf -- \/home\/claude-worker\/\.ssh\n/);
  assert.match(묶음, /find "\$h" -mindepth 1 -maxdepth 1 -exec rm -rf -- \{\} \+/);
  assert.ok(!/authorized_keys/.test(묶음.replace(/^ *#.*$/gm, '')), 'claude-worker에게 SSH 열쇠를 놓는다');
  차례로(묶음, ['pkill -KILL -u claude-worker', 'chmod 555 /home/claude-worker'], '홈을 고치기 전에 남은 프로세스를 멈추지 않는다');
  assert.match(묶음, /crontab -r -u claude-worker/);
  assert.match(묶음, /chmod 700 \/home\/runner/);
  // 통제 자리 — 모두 root 것(755)인 /opt/synk-worker 안의 runner 자리다.
  assert.match(묶음, /chown root:root \/opt\/synk-worker && chmod 755 \/opt\/synk-worker/);
  assert.match(s, /synk_claude_dir\(\) \{[^\n]*\n  \[ ! -L "\$1" \] && mkdir -p "\$1" && \[ -d "\$1" \] && \[ ! -L "\$1" \] && chown runner:runner "\$1" && chmod "\$2" "\$1"/);
  for (const [자리, 모드] of [[일꾼서버.클로드잠금뿌리, 700], [일꾼서버.클로드작업뿌리, 711], [일꾼서버.클로드저장소미러, 755], [일꾼서버.클로드노드캐시, 755], [일꾼서버.클로드로그인뿌리, 711]]) {
    assert.ok(묶음.includes(`synk_claude_dir ${자리} ${모드}`), `${자리} ${모드}`);
  }
  assert.ok(묶음.includes('[ "$(stat -f -c %T /dev/shm/synk-claude-auth)" = tmpfs ] || return 1'), '켤 때 로그인 자리가 RAM인지 보지 않는다(재검수 GA10)');
  // 옛 판(홈 안)의 미러 · 캐시는 새 자리가 비었을 때만 옮기고, 링크가 있으면 버리며, 미러의 설정 · 훅은 믿지 않고 새로 쓴다.
  assert.match(묶음, /synk_claude_move "\$h\/claude-repo\.git" \/opt\/synk-worker\/claude-repo\.git mirror \|\| return 1/);
  assert.match(묶음, /synk_claude_move "\$h\/claude-node-cache" \/opt\/synk-worker\/claude-node-cache \|\| return 1/);
  // 옮기기는 $2.migrating에서 검사 · 권한 · 설정을 모두 끝낸 뒤에만 새 자리로 한 번에 이름을 바꾼다(GD2).
  const 옮기기 = /synk_claude_move\(\) \{[^]*?\n\}\n/.exec(s)[0];
  assert.match(옮기기, /t="\$2\.migrating"\n/);
  // 중간 자리가 이미 있으면 앞 부팅이 mv 직후 끊긴 것이라 지우지 않고 이어 간다(v3 GE2). 옛 자리를 옮기는 것은 중간 자리가 없을 때뿐이다.
  차례로(옮기기, ['then rm -rf -- "$t"; return 0; fi', 'if [ ! -e "$t" ]; then', 'mv -T "$1" "$t"'], '중간 자리 이어 가기');
  assert.ok(!/t="\$2\.migrating"\n  rm -rf -- "\$t"\n/.test(옮기기), '끊긴 중간 자리를 지우고 다시 시작한다');
  차례로(옮기기, ['mv -T "$1" "$t"', 'find "$t" -type l -print -quit', 'chown -hR runner:runner "$t" && chmod -R a+rX,go-w "$t"', 'rm -rf -- "$t/hooks"',
    'objects/info/alternates', "printf '[core]", 'rev-list --all --objects --missing=print', 'rm -f -- "$t"/objects/pack/*.promisor', 'mv -T "$t" "$2"', '\n  moved=1\n}'], '옮기기 차례');
  assert.ok(!/mv -T "\$1" "\$2"/.test(옮기기), '검사 전에 새 자리로 바로 옮긴다');
  assert.match(옮기기, /sharedRepository = 0644/);
  // 부분 복제(.promisor)는 빠진 객체가 하나라도 있거나 확인이 실패하면 버린다(GD3).
  assert.ok(옮기기.includes(`if { git -c safe.directory="$t" -C "$t" rev-list --all --objects --missing=print 2>/dev/null || echo '?rev-list-failed'; } | grep -q '^?'; then rm -rf -- "$t"; return 0; fi`));
  // claude-worker는 GCP 메타데이터 서버에 IPv4 · IPv6 모두 닿지 못한다 — 둘 다 막지 못하면 준비 실패다(GD4 · v3 GE4).
  for (const 줄 of ['{ iptables -C OUTPUT -m owner --uid-owner claude-worker -d 169.254.169.254 -j REJECT 2>/dev/null || iptables -I OUTPUT 1 -m owner --uid-owner claude-worker -d 169.254.169.254 -j REJECT; }',
    '{ ip6tables -C OUTPUT -m owner --uid-owner claude-worker -d fd20:ce::254 -j REJECT 2>/dev/null || ip6tables -I OUTPUT 1 -m owner --uid-owner claude-worker -d fd20:ce::254 -j REJECT; }',
    'meta skuid %s ip daddr 169.254.169.254 reject', 'meta skuid %s ip6 daddr fd20:ce::254 reject', '  [ "$fw" = 1 ] || return 1']) assert.ok(묶음.includes(줄), 줄);
  // 방화벽과 sshd를 로그인 뿌리보다 먼저 맞춘다 — 하나라도 실패하면 로그인 뿌리가 생기지 않는다(v3 GE7 · Fable E).
  차례로(묶음, ['169.254.169.254', '[ "$fw" = 1 ] || return 1', 'sshd -t', 'mkdir -p /dev/shm/synk-claude-auth', 'synk_claude_dir /dev/shm/synk-claude-auth 711'], '메타데이터 차단 · sshd · 로그인 뿌리 차례');
  // 로그인 뿌리는 스왑으로 내려가지 않는 tmpfs(noswap)로 마운트하고, noswap을 모르는 커널이면 스왑이 꺼져 있을 때만 쓴다(v3 GE7).
  assert.ok(묶음.includes('mount -t tmpfs -o mode=0711,size=64m,noswap tmpfs /dev/shm/synk-claude-auth'));
  assert.ok(묶음.includes('[ -z "$(swapon --noheadings 2>/dev/null)" ]; } || return 1'));
  assert.match(s, /apt-get install -y git [^\n]* iptables /);
  // 자리 이름이 원격 워커와 같다.
  assert.deepEqual([원격.잠금뿌리, 원격.작업뿌리, 원격.미러뿌리, 원격.노드캐시뿌리, 원격.인증뿌리],
    [일꾼서버.클로드잠금뿌리, 일꾼서버.클로드작업뿌리, 일꾼서버.클로드저장소미러, 일꾼서버.클로드노드캐시, 일꾼서버.클로드로그인뿌리]);
  assert.equal(일꾼서버.클로드잠금뿌리, '/opt/synk-worker/claude-lock');
  차례로(묶음, ['\nsetup_claude_user ||', 'if [ ! -f /opt/synk-worker/준비_클로드공용.txt ]'], '사용자 준비가 처음 한 번만 돈다');
  assert.match(묶음, /npm install -g [^\n]*--prefix \/opt\/synk-claude @anthropic-ai\/claude-code/);
  assert.match(묶음, /chmod -R u=rwX,go=rX \/opt\/synk-claude/);
  assert.match(묶음, /ln -sfn \/opt\/synk-claude\/bin\/claude \/usr\/local\/bin\/claude/);
  // 쉬면끄기 — claude-worker는 SSH가 없어 runner 세션만 보고, 코딩 잠금이 비었을 때만 로그인을 치우며, 끄기 직전에는 모두 멈추고 지운다.
  assert.ok(s.includes('any_session() { has_session runner; }'));
  assert.ok(s.includes('lock_free() { [ ! -e /opt/synk-worker/claude-lock/coding.lock ] || flock -n /opt/synk-worker/claude-lock/coding.lock true; }'));
  assert.ok(s.includes("pkill -KILL -u claude-worker 2>/dev/null || true\n  wipe_auth all"));
  // 끄기 전에 코딩 잠금을 배타로 쥐고(fd 9) 쥔 채로 세션을 다시 본 뒤 정리 · 끄기를 한다(GD1).
  const 끄기 = s.slice(s.indexOf('if [ $(( $(date +%s)'));
  차례로(끄기, ['exec 9>>"$L/coding.lock" || exit 0', 'flock -n 9 || exit 0', 'if any_session; then exit 0; fi', 'pkill -KILL -u claude-worker', 'wipe_auth all', 'shutdown -h now'], '쉬면끄기');
  assert.ok(!/flock -u 9|exec 9>&-/.test(끄기), '끄기 전에 잠금을 놓는다');
  assert.ok(!/active\.pid|has_session claude-worker/.test(s), '쉬면끄기가 예전 claude-worker 세션 · 표식을 본다');
  assert.ok(!/credentials/.test(s));
  assert.match(s, /exit \$rc\n$/);
  const r = 배시돌기(['-n', '-s'], { input: s });
  assert.equal(r.status, 0, r.stderr);
});

test('시작 스크립트 · 옛 홈의 미러 · 캐시는 새 자리가 비었을 때만 옮기고, 링크가 하나라도 있으면 버린다(Fable r4 P1-1)', { skip: 배시 ? false : 'bash가 없다' }, t => {
  const s = 일꾼서버.시작스크립트;
  const 함수 = /synk_claude_move\(\) \{[^]*?\n\}\n/.exec(s)[0].replace(/chown (-hR )?runner:runner/g, 'true');
  const d = 방(t, 'boot-move');
  const 길 = p => p.replaceAll('\\', '/');
  const 돌기 = (앞, 뒤, 종류 = '') => 배시돌기(['-c', `${함수}\nsynk_claude_move "$1" "$2" "$3"; echo "rc=$? moved=$moved"`, '-', 길(앞), 길(뒤), 종류]).stdout.trim();
  쓰기(d, 'old1/objects/x', 'o'); fs.mkdirSync(path.join(d, 'new1'));
  assert.equal(돌기(path.join(d, 'old1'), path.join(d, 'new1')), 'rc=0 moved=1');
  assert.equal(읽기(d, 'new1/objects/x'), 'o');
  쓰기(d, 'old2/a', 'a'); 쓰기(d, 'new2/keep', 'k');
  assert.equal(돌기(path.join(d, 'old2'), path.join(d, 'new2')), 'rc=0 moved=0', '이미 찬 새 자리를 덮었다');
  assert.ok(있음(d, 'old2/a') && 있음(d, 'new2/keep'));
  쓰기(d, 'old3/objects/x', 'o'); fs.symlinkSync(방(t, 'boot-out'), path.join(d, 'old3', 'objects', 'evil'), 윈도우 ? 'junction' : 'dir');
  assert.equal(돌기(path.join(d, 'old3'), path.join(d, 'new3')), 'rc=0 moved=0');
  assert.ok(!fs.existsSync(path.join(d, 'new3')) && !fs.existsSync(path.join(d, 'old3')), '링크가 든 옛 자리를 남겼다');
  fs.symlinkSync(path.join(d, 'new1'), path.join(d, 'old4'), 윈도우 ? 'junction' : 'dir');
  assert.equal(돌기(path.join(d, 'old4'), path.join(d, 'new4')), 'rc=0 moved=0', '링크인 옛 자리를 따라갔다');
  assert.ok(!fs.readdirSync(d).some(x => x.endsWith('.migrating')), '중간 자리가 남았다');
});

test('GD2 · GD3 · 옛 미러는 .migrating에서 설정을 새로 쓰고, 부분 복제는 빠진 객체가 없을 때만 .promisor를 지워 승격하고 빠졌으면 버린다', { skip: 배시 ? false : 'bash가 없다' }, t => {
  const s = 일꾼서버.시작스크립트;
  const 함수 = /synk_claude_move\(\) \{[^]*?\n\}\n/.exec(s)[0].replace(/chown (-hR )?runner:runner/g, 'true');
  const d = 방(t, 'boot-mirror');
  const 길 = p => p.replaceAll('\\', '/');
  const 돌기 = (앞, 뒤) => 배시돌기(['-c', `${함수}\nsynk_claude_move "$1" "$2" mirror; echo "rc=$? moved=$moved"`, '-', 길(앞), 길(뒤)]).stdout.trim();
  // 옛 미러 하나를 만든다 — 커밋 하나, claude-worker가 심었을 훅 · 대체 저장소 · 설정, 부분 복제 표식(.promisor).
  const 미러짓기 = 이름 => {
    const w = path.join(d, `${이름}-w`), m = path.join(d, 이름);
    git(d, 'init', '-q', w); 쓰기(w, 'a.txt', 'a\n'); git(w, 'add', '-A'); git(w, 'commit', '-qm', 'one');
    git(d, 'init', '-q', '--bare', m); git(w, 'push', '-q', m, 'HEAD:refs/heads/master');
    쓰기(m, 'hooks/post-update', '#!/bin/sh\necho evil\n'); 쓰기(m, 'objects/info/alternates', '/elsewhere\n');
    fs.appendFileSync(path.join(m, 'config'), '[core]\n\tfsmonitor = evil\n');
    쓰기(m, 'objects/pack/p.promisor', '');
    return { w, m, blob: git(w, 'rev-parse', 'HEAD:a.txt') };
  };
  // ① 빠진 객체가 없으면 .promisor를 지우고 설정을 새로 써 한 번에 승격한다.
  const 온전 = 미러짓기('old-full');
  const 새1 = path.join(d, 'new-full');
  assert.equal(돌기(온전.m, 새1), 'rc=0 moved=1');
  assert.ok(!있음(d, 'new-full.migrating') && !있음(d, 'old-full'));
  assert.ok(!있음(d, 'new-full/hooks') && !있음(d, 'new-full/objects/info/alternates') && !있음(d, 'new-full/objects/pack/p.promisor'));
  assert.ok(!/fsmonitor/.test(읽기(d, 'new-full/config')) && /sharedRepository = 0644/.test(읽기(d, 'new-full/config')));
  assert.equal(git(새1, 'cat-file', '-t', 온전.blob), 'blob');
  // ② 부분 복제에서 빠진 객체가 있으면 승격하지 않고 버린다 — 다음 준비가 믿을 원본에서 새로 채운다.
  const 빠짐 = 미러짓기('old-partial');
  fs.rmSync(path.join(빠짐.m, 'objects', 빠짐.blob.slice(0, 2), 빠짐.blob.slice(2)));
  const 새2 = path.join(d, 'new-partial');
  assert.equal(돌기(빠짐.m, 새2), 'rc=0 moved=0');
  assert.ok(!fs.existsSync(새2) && !있음(d, 'new-partial.migrating') && !있음(d, 'old-partial'), '불완전한 부분 복제를 남겼다');
  // ③ 확인 자체가 실패해도(git이 없음) 버린다.
  const 실패 = 미러짓기('old-broken');
  const 새3 = path.join(d, 'new-broken');
  const r = 배시돌기(['-c', `git() { return 128; }\n${함수}\nsynk_claude_move "$1" "$2" mirror; echo "rc=$? moved=$moved"`, '-', 길(실패.m), 길(새3)]);
  assert.equal(r.stdout.trim(), 'rc=0 moved=0', r.stderr);
  assert.ok(!fs.existsSync(새3) && !있음(d, 'new-broken.migrating'));
  // ④ v3 GE2 — 앞 부팅이 mv 직후 끊겨 옛 자리는 없고 중간 자리만 남았으면, 지우지 않고 이어서 검사 · 정리 · 승격한다.
  const 끊김 = 미러짓기('old-cut');
  const 새4 = path.join(d, 'new-cut');
  fs.renameSync(끊김.m, `${새4}.migrating`);
  assert.equal(돌기(끊김.m, 새4), 'rc=0 moved=1');
  assert.ok(!있음(d, 'new-cut.migrating') && !있음(d, 'new-cut/hooks') && !있음(d, 'new-cut/objects/pack/p.promisor'));
  assert.equal(git(새4, 'cat-file', '-t', 끊김.blob), 'blob', '끊긴 중간 자리의 미러를 이어 받지 못했다');
  // ⑤ 새 자리가 이미 찼으면 중간 자리의 잔여만 치우고 새 자리는 그대로 둔다.
  fs.mkdirSync(`${새4}.migrating`); 쓰기(d, 'new-cut.migrating/stale', 'x');
  assert.equal(돌기(path.join(d, 'none'), 새4), 'rc=0 moved=0');
  assert.ok(!있음(d, 'new-cut.migrating') && 있음(d, 'new-cut/config'));
  // ⑥ v3 GE3 — 부분 복제 표식(.promisor)이 없어도 대체 저장소를 떼어 빠진 객체가 있으면 버린다.
  const 무표 = 미러짓기('old-alt');
  fs.rmSync(path.join(무표.m, 'objects', 'pack', 'p.promisor'));
  fs.rmSync(path.join(무표.m, 'objects', 무표.blob.slice(0, 2), 무표.blob.slice(2)));
  const 새6 = path.join(d, 'new-alt');
  assert.equal(돌기(무표.m, 새6), 'rc=0 moved=0');
  assert.ok(!fs.existsSync(새6) && !있음(d, 'new-alt.migrating') && !있음(d, 'old-alt'), '.promisor가 없는 불완전한 미러를 승격했다');
});

test('GD4 · 메타데이터 차단은 iptables가 있으면 없을 때만 규칙을 넣고, nft만 있으면 nft로, 둘 다 없으면 준비 실패다 · 고정된 같은 인스턴스는 게스트 속성을 다시 읽지 않는다', { skip: 배시 ? false : 'bash가 없다' }, async t => {
  const s = 일꾼서버.시작스크립트;
  const 묶음 = s.slice(s.indexOf('setup_claude_user()'));
  const 앞 = 묶음.indexOf('  { command -v iptables >/dev/null 2>&1 && command -v ip6tables');
  const 끝줄 = '  [ "$fw" = 1 ] || return 1\n';
  const 뒤 = 묶음.indexOf(끝줄, 앞) + 끝줄.length;
  assert.ok(앞 > 0 && 뒤 > 앞);
  const 막기 = `fw() {\nu=1001\n${묶음.slice(앞, 뒤)}}\n`;
  const d = 방(t, 'fw');
  const 기록 = `${d.replaceAll('\\', '/')}/calls`;
  // 진짜 도구를 찾지 못하게 PATH를 비우고, 가짜 도구는 셸 함수로 둔다(command -v는 함수도 찾는다).
  const 돌기 = (가짜) => { fs.rmSync(기록, { force: true }); const r = 배시돌기(['-c', `${가짜}\napt-get() { return 1; }\n${막기}PATH=/nonexistent-synk\nfw; echo "rc=$?"`]); return { 끝: r.stdout.trim().split('\n').at(-1), 부름: fs.existsSync(기록) ? fs.readFileSync(기록, 'utf8').trim().split('\n') : [], r }; };
  const 가짜표 = (이름, 있음) => `${이름}() { echo "${이름} $*" >> '${기록}'; [ "$1" = -C ] && return ${있음 ? 0 : 1}; return 0; }`;
  // ① iptables · ip6tables가 있고 규칙이 아직 없으면 맨 앞에 넣는다.
  const 처음 = 돌기(`${가짜표('iptables', false)}\n${가짜표('ip6tables', false)}`);
  assert.equal(처음.끝, 'rc=0', 처음.r.stderr);
  assert.deepEqual(처음.부름, [
    'iptables -C OUTPUT -m owner --uid-owner claude-worker -d 169.254.169.254 -j REJECT', 'iptables -I OUTPUT 1 -m owner --uid-owner claude-worker -d 169.254.169.254 -j REJECT',
    'ip6tables -C OUTPUT -m owner --uid-owner claude-worker -d fd20:ce::254 -j REJECT', 'ip6tables -I OUTPUT 1 -m owner --uid-owner claude-worker -d fd20:ce::254 -j REJECT']);
  // ② 이미 있으면 다시 넣지 않는다(켤 때마다 돌아도 규칙이 늘지 않는다).
  const 다시 = 돌기(`${가짜표('iptables', true)}\n${가짜표('ip6tables', true)}`);
  assert.equal(다시.끝, 'rc=0');
  assert.ok(다시.부름.every(x => / -C /.test(x)), JSON.stringify(다시.부름));
  // ③ 넣기가 실패하면 준비 실패다.
  const 못 = 돌기(`iptables() { return 1; }`);
  assert.equal(못.끝, 'rc=1');
  // ③-2 iptables만 있고 ip6tables가 없으면 IPv6가 열려 있으니 준비 실패다(v3 GE4).
  const 반쪽 = 돌기(가짜표('iptables', false));
  assert.equal(반쪽.끝, 'rc=1', '메타데이터 서버의 IPv6를 막지 않고 통과했다');
  // ③-3 ip6tables가 실패해도 nft가 있으면 nft의 inet 표로 IPv4 · IPv6를 둘 다 막는다(v3 GE4).
  const 넘김 = 돌기(`${가짜표('iptables', false)}\nip6tables() { return 1; }\nnft() { if [ "$1" = -f ]; then while IFS= read -r l; do printf '%s\\n' "$l"; done >> '${기록}'; return 0; fi; return 1; }`);
  assert.equal(넘김.끝, 'rc=0', 넘김.r.stderr);
  assert.ok(넘김.부름.some(x => /meta skuid 1001 ip daddr 169\.254\.169\.254 reject/.test(x)) && 넘김.부름.some(x => /meta skuid 1001 ip6 daddr fd20:ce::254 reject/.test(x)), JSON.stringify(넘김.부름));
  // ④ nft만 있으면 claude-worker UID의 v4 · v6 메타데이터 주소를 막는 표를 통째로 넣는다.
  const 엔 = 돌기(`nft() { if [ "$1" = -f ]; then while IFS= read -r l; do printf '%s\\n' "$l"; done > '${기록}'; return 0; fi; return 1; }`);
  assert.equal(엔.끝, 'rc=0', 엔.r.stderr);
  const 표 = 엔.부름.join('\n');
  assert.match(표, /meta skuid 1001 ip daddr 169\.254\.169\.254 reject/);
  assert.match(표, /meta skuid 1001 ip6 daddr fd20:ce::254 reject/);
  // ⑤ 둘 다 없으면 설치를 시도하고, 그래도 없으면 준비 실패다(fail-closed).
  assert.equal(돌기('').끝, 'rc=1');

  // 같은 인스턴스의 열쇠가 이미 고정돼 있으면 게스트 속성(서버 안의 비관리자도 쓸 수 있다)을 다시 읽지 않는다.
  const 고정방 = 방(t, 'known');
  const 주소장 = path.join(고정방, 'known_hosts_synk_worker');
  fs.writeFileSync(주소장, 'synk-worker ssh-ed25519 AAAAgood\n');
  fs.writeFileSync(`${주소장}.id`, '111\n');
  let 부름 = 0;
  const 위조 = async () => { 부름++; return { ok: true, j: { queryValue: { items: [{ key: 'ssh-ed25519', value: 'AAAAevil' }] } } }; };
  assert.equal(await 일꾼서버.열쇠지문고정('tok', { 존: 'z', j: { id: '111' } }, { 부르기: 위조, 주소장 }), true);
  assert.equal(부름, 0, '고정된 같은 인스턴스인데 게스트 속성을 다시 읽었다');
  assert.equal(fs.readFileSync(주소장, 'utf8'), 'synk-worker ssh-ed25519 AAAAgood\n');
  // 새 인스턴스(id가 다름)는 게스트 속성을 읽어 새로 고정한다.
  assert.equal(await 일꾼서버.열쇠지문고정('tok', { 존: 'z', j: { id: '222' } }, { 부르기: 위조, 주소장 }), true);
  assert.equal(부름, 1);
  assert.equal(fs.readFileSync(주소장, 'utf8'), 'synk-worker ssh-ed25519 AAAAevil\n');
  assert.equal(fs.readFileSync(`${주소장}.id`, 'utf8'), '222\n');
  // id 표가 생기기 전의 고정은 예전처럼 대조한다(다르면 접속하지 않는다).
  fs.rmSync(`${주소장}.id`);
  await assert.rejects(일꾼서버.열쇠지문고정('tok', { 존: 'z', j: { id: '333' } }, { 부르기: async () => ({ ok: true, j: { queryValue: { items: [{ key: 'ssh-ed25519', value: 'AAAAother' }] } } }), 주소장 }), /고정한 것과 다르다/);
});

test('접속 · 원격 코딩 워커의 SSH도 모두 runner로 들어간다 — claude-worker는 SSH가 없다(GA1 · Fable r4 P1-1)', () => {
  assert.equal(일꾼서버.ssh인자('1.2.3.4').at(-1), 'runner@1.2.3.4');
  assert.deepEqual(원격.원격ssh인자(일꾼서버, '1.2.3.4'), 일꾼서버.ssh인자('1.2.3.4'));
  assert.equal(일꾼서버.클로드사용자, 'claude-worker');
  assert.equal(원격.실행사용자, 일꾼서버.클로드사용자);
  assert.equal(원격.원격사용자, 원격.실행사용자);
  assert.equal(원격.인증뿌리, 일꾼서버.클로드로그인뿌리);
  assert.throws(() => 일꾼서버.ssh인자('1.2.3.4', { 사용자: '-oProxyCommand=x' }), /형식 오류/);
  assert.ok(!/claude-worker@|사용자: 원격사용자|사용자: 실행사용자/.test(소스글()), 'claude-worker로 SSH를 연다');
});

// ── 3) 스냅샷과 충돌 ─────────────────────────────────────────────────
test('스냅샷 · 수정과 삭제와 새 파일과 스테이징을 담고 비밀과 링크와 큰 파일은 뺀다', t => {
  const d = 저장소(t);
  쓰기(d, 'a.txt', 'a2\n');
  쓰기(d, '새/파일.txt', 'new\n');
  쓰기(d, 'staged.txt', 's\n'); git(d, 'add', 'staged.txt');
  fs.rmSync(path.join(d, 'sub', 'del.txt'));
  쓰기(d, '.env', 'K=1');
  쓰기(d, 'x/password.txt', 'p'); 쓰기(d, '로그인.txt', 'p'); 쓰기(d, 'my.key', 'k'); 쓰기(d, 'x/.tmp/t', 't'); 쓰기(d, 'node_modules/m/i.js', 'm');
  쓰기(d, 'big.bin', Buffer.alloc((10 << 20) + 1));
  const s = 원격.로컬스냅샷(d);
  assert.deepEqual(s.보낼.map(f => f.path).sort(), ['a.txt', 'staged.txt', '새/파일.txt'].sort());
  assert.deepEqual(s.지울, ['sub/del.txt']);
  assert.equal(s.상태들.get('a.txt'), 해시(Buffer.from('a2\n')));
  assert.equal(s.상태들.get('sub/del.txt'), '없음');
  assert.deepEqual(s.제외.map(x => x.path).sort(), ['big.bin', 'my.key', 'x/.tmp/t', 'x/password.txt', '로그인.txt'].sort());
});

test('충돌 · 그 사이 바뀐 파일, 이미 있는 파일, 보내지 않은 변경, 무시된 파일, HEAD 이동을 잡고 CRLF 체크아웃은 잡지 않는다', t => {
  const d = 저장소(t);
  쓰기(d, 'a.txt', 'a2\n'); 쓰기(d, 'my.key', 'k');
  const 머리 = git(d, 'rev-parse', 'HEAD');
  const s = 원격.로컬스냅샷(d);
  const 걸림 = (...ps) => 원격.충돌찾기(d, 머리, s, ps.map(p => ({ path: p }))).충돌.map(c => c.path);
  assert.deepEqual(걸림('a.txt', '한글/b.txt', 'sub/del.txt', '없던.txt'), []);
  쓰기(d, '한글/b.txt', 'b1\r\n');
  git(d, 'config', 'core.autocrlf', 'true');
  assert.deepEqual(걸림('한글/b.txt'), [], '줄끝만 다른 체크아웃을 변경으로 봤다');
  쓰기(d, '한글/b.txt', 'b-다름\n');
  쓰기(d, 'a.txt', 'a3\n');
  쓰기(d, '없던.txt', '생김');
  쓰기(d, '.env', '무시된 파일');
  fs.rmSync(path.join(d, 'sub', 'del.txt'));
  assert.deepEqual(걸림('a.txt', '한글/b.txt', 'sub/del.txt', '없던.txt', '.env', 'my.key', 'sub').sort(), ['a.txt', '한글/b.txt', 'sub/del.txt', '없던.txt', '.env', 'my.key', 'sub'].sort());
  git(d, 'commit', '-q', '--allow-empty', '-m', 'two');
  assert.ok(걸림('한글/c.txt').includes('(HEAD)'));
});

test('반영 · 부모가 정션이나 링크면 막고, 중간에 어긋나면 앞 내용으로 되돌린다', t => {
  const d = 저장소(t);
  const 밖 = 방(t, 'outside');
  fs.symlinkSync(밖, path.join(d, 'link'), 윈도우 ? 'junction' : 'dir');
  const 머리 = git(d, 'rev-parse', 'HEAD');
  const s = 원격.로컬스냅샷(d);
  assert.match(원격.부모걸림(d, 'link/x.txt'), /링크나 정션/);
  const 링크항목 = 원격.묶음검사({ files: [항목('link/x.txt')] });
  assert.equal(원격.충돌찾기(d, 머리, s, 링크항목).충돌.length, 1);
  assert.throws(() => 원격.반영하기(d, 'c-1', 링크항목, new Map([['link/x.txt', '없음']])), /링크나 정션/);
  assert.deepEqual(fs.readdirSync(밖), []);

  // 둘째 파일이 읽은 뒤 바뀐 것처럼 만들어 첫 파일까지 되돌아가는지 본다.
  const 항목들 = 원격.묶음검사({ files: [항목('a.txt', 'new-a', { status: 'M' }), 항목('한글/b.txt', 'new-b', { status: 'M' }), 항목('깊은/곳/n.txt', 'n')] });
  const { 지금 } = 원격.충돌찾기(d, 머리, s, 항목들);
  지금.set('깊은/곳/n.txt', '없음');
  const 원래rename = fs.renameSync;
  let 번 = 0;
  fs.renameSync = (...a) => { if (++번 === 2) { const e = new Error('디스크 오류'); e.code = 'EIO'; throw e; } return 원래rename(...a); };
  try { assert.throws(() => 원격.반영하기(d, 'c-2', 항목들, 지금), /디스크 오류/); } finally { fs.renameSync = 원래rename; }
  assert.equal(읽기(d, 'a.txt'), 'a1\n');
  assert.equal(읽기(d, '한글/b.txt'), 'b1\n');
  assert.ok(!있음(d, '깊은/곳/n.txt'));
  assert.ok(!있음(d, '.tmp/원격오푸스워커/c-2.backup'));
  assert.ok(!fs.readdirSync(d).some(f => f.startsWith('.synk-remote-')));

  쓰기(d, 'a.txt', '또 바뀜');
  assert.throws(() => 원격.반영하기(d, 'c-3', 항목들, 지금), /반영 직전에 파일이 바뀌었다/);
  assert.equal(읽기(d, 'a.txt'), '또 바뀜');
});

// ── 로그인 역동기화 ──────────────────────────────────────────────────
test('기본 계정의 로그인도 명시적으로 허용한 경우에만 역동기화한다', t => {
  const home = 방(t, 'default-login');
  const 원본 = JSON.stringify({ claudeAiOauth: { accessToken: 'old', refreshToken: 'private', expiresAt: 1 } });
  쓰기(home, '.claude/.credentials.json', 원본);
  const 계정 = { configDir: null };
  const 기본 = 원격.로그인읽기(계정, { home });
  const 받은 = Buffer.from(JSON.stringify({ claudeAiOauth: { accessToken: 'new', refreshToken: 'next', expiresAt: 2 } }));
  assert.equal(JSON.parse(기본.파일들['.credentials.json']).claudeAiOauth.refreshToken, '');
  assert.equal(원격.로그인역동기화(기본, 받은), '무전송생략');
  assert.equal(fs.readFileSync(기본.파일, 'utf8'), 원본);
  const 호환 = 원격.로그인읽기(계정, { home, 원격갱신허용: true });
  assert.equal(원격.로그인역동기화(호환, 받은), '반영');
  assert.equal(fs.readFileSync(기본.파일, 'utf8'), 받은.toString());
});

test('로그인 · 구독 로그인과 계정 표시 칸만 보내고, 갱신분은 이 PC가 그대로거나 같은 로그인에 서버가 더 새것일 때만 반영한다', t => {
  const 폴더 = 방(t, 'cred');
  const 파일 = path.join(폴더, '.credentials.json');
  const 로그인값 = (표, 때) => ({ accessToken: 표, refreshToken: `r-${표}`, expiresAt: 때 });
  const 놓기 = (표, 때) => fs.writeFileSync(파일, JSON.stringify({ claudeAiOauth: 로그인값(표, 때), mcpOAuth: { 비밀: 1 } }));
  const 받음 = (표, 때) => Buffer.from(JSON.stringify({ claudeAiOauth: 로그인값(표, 때) }));
  const 지금 = () => JSON.parse(fs.readFileSync(파일, 'utf8'));
  놓기('old', 100);
  fs.writeFileSync(path.join(폴더, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'a' }, primaryApiKey: 'sk', mcpServers: { x: 1 }, projects: { y: 1 } }));
  const 원본 = fs.readFileSync(파일);
  const 기본 = 원격.로그인읽기({ configDir: 폴더 });
  assert.equal(기본.원격갱신없음, true);
  assert.equal(JSON.parse(기본.파일들['.credentials.json']).claudeAiOauth.refreshToken, '');
  assert.equal(원격.로그인역동기화(기본, 받음('new', 200)), '무전송생략');
  assert.deepEqual(fs.readFileSync(파일), 원본);

  const 로그인 = 원격.로그인읽기({ configDir: 폴더 }, { 원격갱신허용: true });
  assert.equal(로그인.원격갱신없음, false);
  assert.equal(JSON.parse(로그인.파일들['.credentials.json']).claudeAiOauth.refreshToken, 'r-old');
  assert.equal(원격.로그인역동기화(로그인, Buffer.from(기본.파일들['.credentials.json'])), '못씀');
  assert.ok(!/mcpOAuth/.test(로그인.파일들['.credentials.json']));
  assert.deepEqual(JSON.parse(로그인.파일들['.claude.json']), { oauthAccount: { emailAddress: 'a' } });

  assert.equal(로그인.갱신토큰지문, 해시('r-old'));

  assert.equal(원격.로그인역동기화(로그인, Buffer.from(로그인.파일들['.credentials.json'])), '같음');
  for (const 나쁨 of [Buffer.alloc(0), null, Buffer.from('{'), Buffer.from('{}'), Buffer.from('{"claudeAiOauth":{"accessToken":""}}'), Buffer.from('{"claudeAiOauth":{"accessToken":"x"}}')]) assert.equal(원격.로그인역동기화(로그인, 나쁨), '못씀');
  assert.equal(지금().claudeAiOauth.accessToken, 'old');
  // ① 보낸 뒤 이 PC 파일이 그대로다
  assert.equal(원격.로그인역동기화(로그인, 받음('new', 200)), '반영');
  assert.equal(지금().claudeAiOauth.accessToken, 'new');
  assert.deepEqual(지금().mcpOAuth, { 비밀: 1 }, '다른 칸을 잃었다');
  if (!윈도우) assert.equal(fs.statSync(파일).mode & 0o777, 0o600);

  // ② 다른 칸만 바뀌고 refreshToken은 같다 — 서버 만료가 확실히 뒤일 때만 반영하고 바뀐 칸은 지킨다
  const 다른칸만 = () => fs.writeFileSync(파일, JSON.stringify({ claudeAiOauth: 로그인값('old', 100), mcpOAuth: { 비밀: 2 } }));
  for (const 때 of [50, 100, undefined]) {
    다른칸만();
    assert.equal(원격.로그인역동기화(로그인, 받음('remote', 때)), '로컬이새것', String(때));
    assert.equal(지금().claudeAiOauth.accessToken, 'old');
  }
  assert.equal(원격.로그인역동기화(로그인, 받음('remote', 400)), '반영');
  assert.equal(지금().claudeAiOauth.accessToken, 'remote');
  assert.deepEqual(지금().mcpOAuth, { 비밀: 2 });

  // ③ 다른 계정이거나 새 refreshToken이거나 없으면 서버 만료가 더 뒤여도 한 바이트도 바꾸지 않는다
  for (const oauth of [로그인값('other', 300), { ...로그인값('old', 100), refreshToken: 'r-other' }, { accessToken: 'old', expiresAt: 100 }, undefined]) {
    const 글 = JSON.stringify({ claudeAiOauth: oauth, mcpOAuth: { 비밀: 1 } });
    fs.writeFileSync(파일, 글);
    for (const 때 of [250, 300, 9999]) assert.equal(원격.로그인역동기화(로그인, 받음('remote', 때)), '로컬이새것');
    assert.equal(fs.readFileSync(파일, 'utf8'), 글);
  }
  // 보낸 쪽에도 refreshToken이 없었으면 같은 로그인이라고 볼 근거가 없다
  fs.writeFileSync(파일, JSON.stringify({ claudeAiOauth: { accessToken: 'old', expiresAt: 100 } }));
  const 토큰없는로그인 = 원격.로그인읽기({ configDir: 폴더 }, { 원격갱신허용: true });
  assert.equal(토큰없는로그인.갱신토큰지문, null);
  fs.writeFileSync(파일, JSON.stringify({ claudeAiOauth: { accessToken: 'old', expiresAt: 100 }, x: 1 }));
  assert.equal(원격.로그인역동기화(토큰없는로그인, 받음('remote', 9999)), '로컬이새것');
  // 갈아 끼우기 직전에 다른 계정으로 로그인해도 지킨다
  놓기('old', 100);
  const 원래쓰기 = fs.writeFileSync;
  fs.writeFileSync = (p, ...나머지) => { 원래쓰기(p, ...나머지); if (String(p).endsWith('.tmp')) 원래쓰기(파일, JSON.stringify({ claudeAiOauth: 로그인값('other', 1) })); };
  try { assert.equal(원격.로그인역동기화(로그인, 받음('remote', 9999)), '로컬이새것'); } finally { fs.writeFileSync = 원래쓰기; }
  assert.equal(지금().claudeAiOauth.accessToken, 'other');
  fs.rmSync(파일);
  assert.equal(원격.로그인역동기화(로그인, 받음('x', 999)), '로컬이새것');
  assert.ok(!fs.existsSync(파일), '로그아웃한 폴더에 로그인을 되살렸다');
  assert.throws(() => 원격.로그인읽기({ configDir: 폴더 }), { code: 'ENOENT' });
  assert.deepEqual(fs.readdirSync(폴더), ['.claude.json']);
});

// ── 7) 오푸스워커로 넘기기 ───────────────────────────────────────────
test('위임 · --로컬대체는 stdin 지시문을 기존 오푸스워커에 넘겨 끝까지 돌고, 임시 파일을 남기지 않는다', t => {
  const d = 저장소(t);
  const 계정방 = 방(t, 'acct'), 임시 = 방(t, 'tmp');
  쓰기(계정방, 'cfg/.credentials.json', JSON.stringify({ claudeAiOauth: { accessToken: 'tok-aaa', expiresAt: Date.now() + 6 * 3600_000 } }));
  쓰기(계정방, 'fake.js', 가짜claude);
  const 로그 = path.join(계정방, 'fake.jsonl');
  const env = { ...process.env, SYNK_일꾼: '끔', SYNK_CLAUDE_BIN: path.join(계정방, 'fake.js'), SYNK_CLAUDE_SUBS_DIR: path.join(계정방, 'subs'), SYNK_CLAUDE_NO_ROTATE: '1',
    CLAUDE_CONFIG_DIR: path.join(계정방, 'cfg'), FAKE_LOG: 로그, TEMP: 임시, TMP: 임시, TMPDIR: 임시,
    // 자식 오푸스워커가 이 PC의 진짜 고정 계정 파일을 읽거나 쓰지 않게 시험 자리를 준다(CB6).
    SYNK_OPUS_WORKER_STATE: path.join(계정방, 'pin.sqlite') };
  const 부름 = (...인자) => spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '원격오푸스워커.js'), '--작업폴더', d, ...인자], { input: '표준입력 지시', encoding: 'utf8', env });
  const 지시들 = () => (fs.existsSync(로그) ? fs.readFileSync(로그, 'utf8').trim().split('\n').map(l => JSON.parse(l).prompt).filter(Boolean) : []);
  const 없이 = 부름();
  assert.equal(없이.status, 1, 없이.stderr);
  assert.match(없이.stderr, /\[원격오푸스워커\] 🔴 서버를 쓰지 못했다 · SYNK_일꾼=끔/);
  const 재개 = 부름('--로컬대체', '--', '--resume', 'abc');
  assert.equal(재개.status, 2);
  assert.match(재개.stderr, /원격에서 쓸 수 없다/);
  assert.deepEqual(지시들(), []);

  const 대체 = 부름('--로컬대체', '--유지', '--시간한도', '90');
  assert.equal(대체.status, 0, 대체.stderr);
  assert.equal(대체.stdout, 'done:aaa\n');
  assert.match(대체.stderr, /서버를 쓰지 못해 이 PC에서 돈다[^]*\[오푸스워커\] 완료/);
  const 파일 = path.join(계정방, 'p.md');
  fs.writeFileSync(파일, '파일 지시');
  const 파일로 = 부름('--로컬대체', '--지시문', 파일);
  assert.equal(파일로.status, 0, 파일로.stderr);
  assert.deepEqual(지시들(), ['표준입력 지시', '파일 지시']);
  assert.ok(fs.existsSync(파일));
  assert.deepEqual(fs.readdirSync(임시).filter(x => x.startsWith('synk-opus-prompt-')), []);
});

test('위임 · 오푸스워커가 던져도 임시 지시문을 지운다', async () => {
  let 본;
  const 오푸스판 = { 실행: async argv => { 본 = argv; assert.equal(fs.readFileSync(argv[1], 'utf8'), '글'); throw new Error('터짐'); } };
  await assert.rejects(원격.로컬실행(['--model', 'm'], {}, { 원래글: '글', 오푸스: 오푸스판 }), /터짐/);
  // 축 2(CA2): 이 PC 대체 실행에는 `--` 앞에 --로컬사유 fallback이 붙는다.
  assert.deepEqual([본[0], ...본.slice(2)], ['--지시문', '--로컬사유', 'fallback', '--model', 'm']);
  assert.ok(!fs.existsSync(path.dirname(본[1])));
});

test('위임 · 오푸스워커의 공개 함수만 쓰고, 비울환경이 오푸스워커와 같다', () => {
  const 글 = f => fs.readFileSync(path.join(__dirname, '..', 'tools', f), 'utf8');
  const 허용 = new Set('실행 계정차례 계정검사 막힘종류 이어하기머리말 자식환경 claude명령 넘길인자검사 사용량점검 꺼짐읽기 꺼짐적기 초기화점검 다시인증점검 끝코드 고정파일경로 고정계정읽기 고정계정저장 고정계정지우기 계정지문 임대DB경로결정 사용량으로갱신'.split(' '));
  const 쓴것 = [...new Set([...글('원격오푸스워커.js').matchAll(/오푸스\.([가-힣A-Za-z]+)/g)].map(m => m[1]))];
  assert.ok(쓴것.length > 5);
  // 인증확인은 오푸스워커가 내보내지 않는다 — 운영에서는 이 워커의 로컬인증확인이 채운다(v3 GD2).
  for (const k of 쓴것) assert.ok(k === '인증확인' ? typeof 원격.로컬인증확인 === 'function' : 허용.has(k) && 오푸스[k] != null, k);
  assert.match(글('원격오푸스워커.js'), /인증확인: 로컬인증확인/);
  const 목록 = /const 비울환경 = new Set\(\[([^\]]+)\]/.exec(글('오푸스워커.js'))[1].match(/[A-Z_]+/g);
  assert.deepEqual([...원격.비울환경].sort(), 목록.sort());
  assert.deepEqual(오푸스.자식환경(Object.fromEntries([...원격.비울환경].map(k => [k, 'x']))), {});
});

// ── 9) v3 최종 교차 검수(12-04) 회귀 ───────────────────────────────────
test('v3 GD3 · 패키지 · 저장소 · 도커 로그인 설정 파일(.npmrc 등)은 어느 폴더에 있든 대소문자와 상관없이 보내지도 받지도 않는다', t => {
  for (const p of ['.npmrc', 'sub/.NPMRC', 'a/b/.pypirc', '.netrc', 'x/.git-credentials', '.dockercfg']) {
    assert.equal(원격.비밀경로(p), true, p);
    assert.throws(() => 원격.받을경로검사(p), /비밀 파일/, p);
  }
  for (const p of ['npmrc.md', 'docs/netrc.txt', 'npmrc-example/readme.md']) assert.equal(원격.비밀경로(p), false, p);
  const d = 저장소(t);
  쓰기(d, 'pkg/.npmrc', '//registry.npmjs.org/:_authToken=secret\n');
  쓰기(d, 'c.txt', 'c\n');
  const s = 원격.로컬스냅샷(d);
  assert.deepEqual(s.보낼.map(f => f.path), ['c.txt']);
  assert.deepEqual(s.제외, [{ path: 'pkg/.npmrc', 까닭: '비밀 파일 이름' }]);
});

test('v3 GD4 · POSIX에서 반영은 있던 파일의 권한(0600)을 지키고, 서버가 바꾼 실행 비트만 반영하며, 새 파일은 umask를 따른다', { skip: 윈도우 ? 'POSIX 권한이 없다' : false }, t => {
  const d = 저장소(t);
  쓰기(d, 'secret.txt', 's1\n'); 쓰기(d, 'run.sh', 'r1\n');
  git(d, 'add', '-A'); git(d, 'commit', '-qm', 'perm');
  fs.chmodSync(path.join(d, 'secret.txt'), 0o600);
  fs.chmodSync(path.join(d, 'run.sh'), 0o600);
  const 머리 = git(d, 'rev-parse', 'HEAD');
  const 항목들 = 원격.묶음검사({ files: [
    항목('secret.txt', 's2\n', { status: 'M', baseMode: '100644' }),
    항목('run.sh', 'r2\n', { status: 'M', mode: '100755', baseMode: '100644' }),
    항목('new.txt', 'n\n', { status: 'A', baseMode: '000000' }),
    항목('new.sh', 'n\n', { status: 'A', mode: '100755', baseMode: '000000' }),
  ] });
  const 앞마스크 = process.umask(0o027);
  try {
    원격.반영하기(d, 'c-1', 항목들, 원격.충돌찾기(d, 머리, 원격.로컬스냅샷(d), 항목들).지금);
  } finally { process.umask(앞마스크); }
  const 권한 = p => fs.statSync(path.join(d, p)).mode & 0o777;
  assert.equal(읽기(d, 'secret.txt'), 's2\n');
  assert.equal(권한('secret.txt'), 0o600, '내용만 고쳤는데 0600 파일을 넓혔다');
  assert.equal(권한('run.sh'), 0o700, '실행 비트를 읽기 비트에 맞춰 더하지 않았다');
  assert.equal(권한('new.txt'), 0o640, '새 파일이 umask를 따르지 않았다');
  assert.equal(권한('new.sh'), 0o750);
});

test('v3 GD6 · 이 PC에서 실행 비트를 뺀 추적 파일은 100644로, 실행 파일은 100755로 보내고 서버는 양쪽 모두 chmod한다', t => {
  const d = 저장소(t);
  쓰기(d, 'tool.sh', 'echo 1\n'); 쓰기(d, 'plain.sh', 'echo p\n');
  git(d, 'add', '-A'); git(d, 'update-index', '--chmod=+x', 'tool.sh'); git(d, 'commit', '-qm', 'x');
  if (!윈도우) fs.chmodSync(path.join(d, 'tool.sh'), 0o755);
  쓰기(d, 'tool.sh', 'echo 2\n'); 쓰기(d, 'plain.sh', 'echo q\n');
  const 모드들 = () => Object.fromEntries(원격.로컬스냅샷(d).보낼.map(f => [f.path, f.mode]));
  assert.deepEqual(모드들(), { 'plain.sh': '100644', 'tool.sh': '100755' });
  // 실행 비트를 뺀다 — Windows는 인덱스 모드로, POSIX는 파일 모드로.
  if (윈도우) git(d, 'update-index', '--chmod=-x', 'tool.sh'); else fs.chmodSync(path.join(d, 'tool.sh'), 0o644);
  assert.deepEqual(모드들(), { 'plain.sh': '100644', 'tool.sh': '100644' }, '실행 비트를 뺀 것을 서버에 보내지 않는다');
  const 소스 = 소스글();
  assert.ok(소스.includes('if(f.mode==="100755")fs.chmodSync(p,0o755);else if(f.mode==="100644")fs.chmodSync(p,0o644)'), '서버가 100644를 chmod하지 않는다');
});

test('v3 GD8 · 실제이름있음은 뿌리부터 부모 폴더까지 모든 칸의 대소문자를 본다', t => {
  const d = 방(t, 'case');
  쓰기(d, 'docs/sub/a.txt', 'a');
  assert.equal(원격.실제이름있음(d, 'docs/sub/a.txt'), true);
  assert.equal(원격.실제이름있음(d, 'Docs/sub/a.txt'), false, '부모 폴더의 대소문자를 보지 않았다');
  assert.equal(원격.실제이름있음(d, 'docs/Sub/a.txt'), false);
  assert.equal(원격.실제이름있음(d, 'docs/sub/A.txt'), false);
  assert.equal(원격.실제이름있음(d, 'docs/none.txt'), false);
});

test('v3 GD9 · 이 PC에서 추적 파일을 폴더로 바꿔 보냈고 서버가 다시 파일로 되돌려 와도 충돌로 보지 않고 반영한다', t => {
  const d = 저장소(t);
  쓰기(d, 'entry', 'file\n'); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'entry');
  const 머리 = git(d, 'rev-parse', 'HEAD');
  fs.rmSync(path.join(d, 'entry'));
  쓰기(d, 'entry/child.txt', 'child\n');
  const 스냅 = 원격.로컬스냅샷(d);
  assert.deepEqual(스냅.지울, ['entry']);
  assert.equal(스냅.상태들.get('entry'), '다름:폴더');
  const 항목들 = 원격.묶음검사({ files: [항목('entry/child.txt', '', { status: 'D' }), 항목('entry', 'back\n', { status: 'A', baseMode: '000000' })] });
  const 찾음 = 원격.충돌찾기(d, 머리, 스냅, 항목들);
  assert.deepEqual(찾음.충돌, [], JSON.stringify(찾음.충돌));
  원격.반영하기(d, 'c-1', 항목들, 찾음.지금);
  assert.equal(읽기(d, 'entry'), 'back\n');
  // 그 사이 이 PC에서 폴더 안 파일을 또 고쳤으면 여전히 충돌이다.
  const e = 저장소(t);
  쓰기(e, 'entry', 'file\n'); git(e, 'add', '-A'); git(e, 'commit', '-qm', 'entry');
  fs.rmSync(path.join(e, 'entry')); 쓰기(e, 'entry/child.txt', 'child\n');
  const 스냅2 = 원격.로컬스냅샷(e);
  쓰기(e, 'entry/child.txt', 'human\n');
  assert.deepEqual(원격.충돌찾기(e, git(e, 'rev-parse', 'HEAD'), 스냅2, 항목들).충돌.map(c => c.path), ['entry/child.txt']);
});

test('v3 GD10 · Windows에서 새 실행 파일을 인덱스에 올리지 못해도(상위 · 하위 추적 경로 충돌) 작업 트리 반영은 되돌리지 않는다', t => {
  const d = 저장소(t);
  쓰기(d, 'tool/run.sh', 'old\n'); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'tool');
  const 머리 = git(d, 'rev-parse', 'HEAD');
  const 항목들 = 원격.묶음검사({ files: [항목('tool/run.sh', '', { status: 'D' }), 항목('tool', '#!/bin/sh\n', { status: 'A', mode: '100755', baseMode: '000000' })] });
  const 찾음 = 원격.충돌찾기(d, 머리, 원격.로컬스냅샷(d), 항목들);
  assert.deepEqual(찾음.충돌, []);
  const 앞쓰기 = process.stderr.write;
  let 글 = '';
  process.stderr.write = (x, ...a) => { 글 += String(x); return true; };
  try {
    원격.반영하기(d, 'c-1', 항목들, 찾음.지금, { 윈도우: true });
  } finally { process.stderr.write = 앞쓰기; }
  assert.equal(읽기(d, 'tool'), '#!/bin/sh\n', '인덱스에 못 올렸다고 작업 트리 반영을 되돌렸다');
  assert.ok(!있음(d, 'tool/run.sh'));
  // 인덱스에 올렸거나(git이 받아 주면) 올리지 못했다고 알렸다 — 어느 쪽이든 던지지 않는다.
  const 올림 = git(d, 'ls-files', '-s', '--', 'tool').split('\n').some(x => x.startsWith('100755 ') && x.endsWith('\ttool'));
  assert.ok(올림 || /인덱스에 올리지 못했다/.test(글), 글);
});

test('v3 GE7 · 로그인을 쓰기 직전 로그인 뿌리가 noswap tmpfs이거나 스왑이 꺼져 있어야 한다', { skip: 배시 ? false : 'bash가 없다' }, () => {
  const 명령 = 원격.로그인쓰기명령('c-1');
  const 줄 = 명령.split('\n').find(x => x.includes('grep -qw noswap'));
  assert.ok(줄, 'noswap 확인이 없다');
  차례로(명령, ['auth root is not tmpfs', 'grep -qw noswap', 'node -e'], '로그인 쓰기 전 확인');
  const 돌기 = (마운트, 스왑) => 배시돌기(['-c', `AUTH_ROOT=/x; findmnt() { echo '${마운트}'; }; swapon() { printf '%s' '${스왑}'; }\n( ${줄}\necho ok )`]);
  const 막힘 = 돌기('rw,nosuid,nodev', '/swapfile file 2G 0B -2');
  assert.equal(막힘.status, 95, '스왑이 켜졌는데 noswap이 아닌 자리에 로그인을 쓴다');
  assert.match(막힘.stderr, /auth root may swap/);
  assert.equal(돌기('rw,nosuid,noswap', '/swapfile file 2G 0B -2').stdout.trim(), 'ok');
  assert.equal(돌기('rw,nosuid,nodev', '').stdout.trim(), 'ok');
});
test('위임 · 이 PC로 대신 돌 때 오푸스워커에 SYNK_OPUS_LOCAL=1을 붙여 다시 원격으로 돌지 않는다', async () => {
  const 본env = [];
  const 오푸스판 = { 실행: async (argv, env) => { 본env.push(env); return 0; } };
  const 원env = { A: 'b', SYNK_OPUS_REMOTE: '1' };
  assert.equal(await 원격.로컬실행(['--model', 'm'], 원env, { 원래글: '글', 오푸스: 오푸스판 }), 0);
  assert.equal(await 원격.로컬실행(['--지시문', 'p.md'], 원env, { 원래글: '글', 지시문파일: 'p.md', 오푸스: 오푸스판 }), 0);
  assert.equal(본env.length, 2, 'stdin 분기와 --지시문 파일 분기 둘 다 오푸스.실행을 불러야 한다');
  for (const env of 본env) assert.deepEqual(env, { A: 'b', SYNK_OPUS_REMOTE: '1', SYNK_OPUS_LOCAL: '1' });
  assert.deepEqual(원env, { A: 'b', SYNK_OPUS_REMOTE: '1' }, '부른 쪽 환경을 바꿨다');
  assert.equal(오푸스.원격모드판정({}, 본env[0]), 'local');
});
