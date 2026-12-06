'use strict';
// node --test tests/작업방식.test.cjs — 평문으로 나가는 작업 방식 꾸러미가 비밀을 흘리지 않고, 한 방향으로 맞추고, 위험한 때 멈추는지 본다. 진짜 GitHub는 건드리지 않는다(가짜 맨 저장소).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const 도구 = require('../tools/복원/작업방식.cjs');
const 정책 = require('../tools/이어하기꾸러미.js');

function 판() {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '작업방식시험-'));
  const 집 = path.join(뿌리, 'home');
  const 문서 = path.join(집, 'Documents');
  fs.mkdirSync(문서, { recursive: true });
  const 원격 = path.join(뿌리, 'remote.git');
  execFileSync('git', ['init', '--quiet', '--bare', '-b', 'master', 원격]);
  const 자리 = { 집, 문서, 창고: path.join(문서, 'SYNK_원본창고'), 상태: path.join(문서, 'SYNK_원본창고', '상태', '복원꾸러미') };
  const 표 = [
    { 곳: '메모/p', 뿌리: path.join(집, 'memory'), 고름: () => true, 안봄: new Set(), 검사: '설정', 필수: true },
    { 곳: '문서/repo', 뿌리: path.join(문서, 'repo'), 고름: (r) => /\.md$/.test(r), 안봄: new Set(['node_modules', '.tmp']), 검사: 'md' },
  ];
  const 쓰기 = (rel, 글) => {
    const f = path.join(집, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, 글);
    return f;
  };
  쓰기('memory/메모.md', '# 메모\n유호님 취향\n');
  const 의존 = (더 = {}) => ({ 자리, 표, 도구: 정책, 거울: path.join(뿌리, 'mirror'), 원격, 받기: false, 윈도우기록: () => new Map([['윈도우/winget.json', '{}']]), 드라이브끔: true, 코드뿌리: path.join(뿌리, '없음'), ...더 });
  const 맨파일 = (경로) => execFileSync('git', ['--git-dir', 원격, 'show', `master:${경로}`], { encoding: 'utf8' });
  const 맨목록 = () => execFileSync('git', ['-c', 'core.quotepath=false', '--git-dir', 원격, 'ls-tree', '-r', '--name-only', 'master'], { encoding: 'utf8' }).trim().split('\n');
  return { 뿌리, 집, 문서, 원격, 자리, 표, 쓰기, 의존, 맨파일, 맨목록, 끝: () => fs.rmSync(뿌리, { recursive: true, force: true }) };
}

test('평문 파일은 원격에 가고 비밀 서명 · 실제 열쇠 값이 든 글은 빠져 제외 목록에는 경로만 남는다', () => {
  const t = 판();
  try {
    t.쓰기('Documents/repo/정상.md', '평범한 작업 메모\n');
    t.쓰기('Documents/repo/서명.md', '토큰 ghp_abcdefghijklmnopqrstuvwxyz0123\n');
    const 진짜값 = 'Zx9fQ2kLm81TtYvB3nPw7RsHd5Ga0Ue';
    t.쓰기('SYNK_보안/어떤키.txt', `${진짜값}\n`);
    t.쓰기('Documents/repo/열쇠값.md', `규칙이 모르는 값: ${진짜값}\n`);
    t.쓰기('Documents/repo/구글.md', '새 토큰 ya29.a0AfB_abcdefghijklmnopqrstuvwxyz\n');
    const 값 = 도구.돌리기({}, t.의존());
    assert.equal(값.status, 'success', JSON.stringify(값));
    const 목록 = t.맨목록().join('\n');
    assert.match(t.맨파일('문서/repo/정상.md'), /평범한/);
    assert.ok(!목록.includes('서명.md'));
    assert.ok(!목록.includes('열쇠값.md'));
    assert.ok(!목록.includes('구글.md'));
    const 제외 = JSON.parse(fs.readFileSync(path.join(t.자리.상태, '작업방식_제외.json'), 'utf8'));
    assert.equal(제외.파일.filter((r) => r.갈곳 === '열쇠').length, 3);
    assert.ok(제외.파일.some((r) => r.까닭 === 'known-secret-value'));
    assert.ok(!JSON.stringify(제외).includes(진짜값), '제외 목록에 값이 없어야 한다');
    const 영수증 = JSON.parse(fs.readFileSync(path.join(t.자리.상태, '작업방식.json'), 'utf8'));
    assert.ok(!JSON.stringify(영수증).includes(진짜값));
    // 원격 이력 전체에도 없다
    const 전부 = execFileSync('git', ['--git-dir', t.원격, 'log', '--all', '-p', '--format=%H'], { encoding: 'utf8', maxBuffer: 16 << 20 });
    assert.ok(!전부.includes(진짜값));
  } finally { t.끝(); }
});

test('예약 작업 XML · 설치 목록도 같은 검사를 받아, 걸리면 평문에 안 나가고 보호 폴더로 간다', () => {
  const t = 판();
  try {
    const 값 = 도구.돌리기({}, t.의존({ 윈도우기록: () => new Map([
      ['윈도우/예약작업/정상.xml', '<Task><Command>node.exe</Command></Task>'],
      ['윈도우/예약작업/토큰.xml', '<Task><Arguments>--token ghp_abcdefghijklmnopqrstuvwxyz0123</Arguments></Task>'],
    ]) }));
    assert.equal(값.status, 'success');
    const 목록 = t.맨목록().join('\n');
    assert.ok(목록.includes('정상.xml'));
    assert.ok(!목록.includes('토큰.xml'));
    assert.ok(fs.existsSync(path.join(t.자리.상태, '보호', '윈도우', '예약작업', '토큰.xml')));
    const 제외 = JSON.parse(fs.readFileSync(path.join(t.자리.상태, '작업방식_제외.json'), 'utf8'));
    assert.ok(제외.파일.some((r) => r.경로.endsWith('토큰.xml') && r.갈곳 === '열쇠'));
    const 전부 = execFileSync('git', ['--git-dir', t.원격, 'log', '--all', '-p', '--format=%H'], { encoding: 'utf8', maxBuffer: 16 << 20 });
    assert.ok(!전부.includes('ghp_abcdefghijklmnopqrstuvwxyz0123'));
  } finally { t.끝(); }
});

test('더는 안 걸리는 기록의 옛 사본은 보호 폴더에 남지 않는다', () => {
  const t = 판();
  try {
    const 토큰 = ['윈도우/예약작업/토큰.xml', '<Task><Arguments>--token ghp_abcdefghijklmnopqrstuvwxyz0123</Arguments></Task>'];
    assert.equal(도구.돌리기({}, t.의존({ 윈도우기록: () => new Map([토큰]) })).status, 'success');
    const 사본 = path.join(t.자리.상태, '보호', '윈도우', '예약작업', '토큰.xml');
    assert.ok(fs.existsSync(사본));
    assert.equal(도구.돌리기({}, t.의존({ 윈도우기록: () => new Map([['윈도우/winget.json', '{}']]) })).status, 'success');
    assert.ok(!fs.existsSync(사본));
  } finally { t.끝(); }
});

test('윈도우 기록은 상태 폴더에 두고, 없어진 예약 작업의 옛 XML은 목록을 제대로 받았을 때만 치운다', () => {
  const t = 판();
  try {
    let 예약 = JSON.stringify([{ 이름: 'SYNK 옛작업', 상태: 'Ready', xml: '<Task>옛</Task>' }]);
    const 돌림 = (cmd, args) => {
      if (String(args).includes('Get-ScheduledTask')) return 예약 === null ? { status: 1 } : { status: 0, stdout: 예약 };
      return { status: 1 };
    };
    const 상태파일 = path.join(t.자리.상태, '작업방식_기록.json');
    const 옛 = path.join(t.자리.상태, '보호', '윈도우기록', '윈도우', '예약작업', 'SYNK 옛작업.xml');
    const 거울 = path.join(t.뿌리, '안씀');
    const 하루 = 24 * 3600 * 1000;
    const 첫 = 도구.윈도우기록(거울, t.자리, 하루, 상태파일, 돌림);
    assert.ok(첫.has('윈도우/예약작업/SYNK 옛작업.xml'));
    assert.ok(fs.existsSync(옛));
    assert.ok(!fs.existsSync(거울), '거울을 건드리지 않는다');
    // 하루 안에는 다시 만들지 않고 상태 폴더에서 읽는다
    let 부름 = 0;
    assert.ok(도구.윈도우기록(거울, t.자리, 하루 + 1000, 상태파일, () => { 부름 += 1; return { status: 1 }; }).has('윈도우/예약작업/SYNK 옛작업.xml'));
    assert.equal(부름, 0);
    // 같은 내용이면 다시 쓰지 않는다(수정 시각이 바뀌면 열쇠 묶음이 괜히 새 판이 된다)
    const 과거 = new Date('2026-01-01T00:00:00Z');
    fs.utimesSync(옛, 과거, 과거);
    도구.윈도우기록(거울, t.자리, 하루 * 2, 상태파일, 돌림);
    assert.equal(fs.statSync(옛).mtimeMs, 과거.getTime());
    // 목록을 못 받은 날은 옛 XML을 그대로 두고 거울로 보낼 기록에도 남긴다
    예약 = null;
    assert.ok(도구.윈도우기록(거울, t.자리, 하루 * 3, 상태파일, 돌림).has('윈도우/예약작업/SYNK 옛작업.xml'));
    assert.ok(fs.existsSync(옛));
    // 깨진 목록도 못 받은 것과 같다
    예약 = '{깨진 글';
    assert.ok(도구.윈도우기록(거울, t.자리, 하루 * 4, 상태파일, 돌림).has('윈도우/예약작업/목록.json'));
    assert.ok(fs.existsSync(옛));
    // 제대로 받으면 없어진 작업의 XML을 치운다
    예약 = JSON.stringify([{ 이름: 'SYNK 새작업', 상태: 'Ready', xml: '<Task>새</Task>' }]);
    const 새판 = 도구.윈도우기록(거울, t.자리, 하루 * 5, 상태파일, 돌림);
    assert.ok(!새판.has('윈도우/예약작업/SYNK 옛작업.xml'));
    assert.ok(!fs.existsSync(옛));
    assert.ok(fs.existsSync(path.join(path.dirname(옛), 'SYNK 새작업.xml')));
  } finally { t.끝(); }
});

test('윈도우가 이름 바꾸기를 잠깐 거절해도 영수증 · 캐시 쓰기가 다시 해서 회차가 끝까지 간다', () => {
  const t = 판();
  const 진짜 = fs.renameSync;
  let 거절 = 0;
  fs.renameSync = (a, b) => {
    if (String(b).endsWith('작업방식.json') && 거절 < 2) { 거절 += 1; const e = new Error('EPERM: 다른 프로세스가 열어 둠'); e.code = 'EPERM'; throw e; }
    return 진짜(a, b);
  };
  try {
    const 값 = 도구.돌리기({}, t.의존());
    assert.equal(값.status, 'success', JSON.stringify(값.issues));
    assert.equal(거절, 2);
    assert.equal(fs.readdirSync(t.자리.상태).filter((n) => n.endsWith('.tmp')).length, 0);
  } finally { fs.renameSync = 진짜; t.끝(); }
});

test('검사와 복사 사이에 파일에 비밀이 들어가도 검사한 뒤의 바이트만 나간다', () => {
  const t = 판();
  try {
    const 거울 = path.join(t.뿌리, 'm2');
    fs.mkdirSync(거울);
    const 소스 = t.쓰기('Documents/repo/늦은비밀.md', '처음에는 멀쩡\n');
    const st = fs.statSync(소스);
    // 고르기 뒤에 다른 세션이 비밀을 넣었다
    fs.writeFileSync(소스, '이제 토큰 ghp_abcdefghijklmnopqrstuvwxyz0123\n');
    const 줄 = { 곳: '문서/repo', 검사: 'md' };
    const 내보냄 = new Map([['문서/repo/늦은비밀.md', { rel: '늦은비밀.md', 절대: 소스, 크기: st.size, 수정: st.mtimeMs, 줄 }]]);
    const r = 도구.맞추기(거울, 내보냄, new Map(), (파일, 데이터) => 도구.판정(파일.줄, 파일, 정책, new Set(), 데이터));
    assert.equal(r.복사, 0);
    assert.equal(r.걸림.length, 1);
    assert.equal(r.걸림[0].갈곳, '열쇠');
    assert.ok(!fs.existsSync(path.join(거울, '문서', 'repo', '늦은비밀.md')));
  } finally { t.끝(); }
});

test('push가 거절되면 드라이브 · 열쇠를 부르지 않고 표식을 세우고, 다시 올라가면 표식을 지운다', () => {
  const t = 판();
  try {
    const 부름 = [];
    let 거절 = true;
    const 돌림 = (cmd, args) => {
      if (args.includes('push')) return 거절 ? { status: 1, stderr: '! [rejected] master -> master (non-fast-forward)' } : { status: 0, stderr: '' };
      부름.push(args.join(' '));
      return { status: 0 };
    };
    const 표식 = path.join(t.자리.상태, '다른PC가앞섬');
    const 값 = 도구.돌리기({}, t.의존({ 드라이브끔: false, 돌림 }));
    assert.equal(값.issues[0].code, 'WORKMETHOD_PUSH_REJECTED');
    assert.deepEqual(부름, []);
    assert.ok(fs.existsSync(표식));
    거절 = false;
    const 다음 = 도구.돌리기({}, t.의존({ 드라이브끔: false, 돌림 }));
    assert.equal(다음.status, 'success');
    assert.ok(!fs.existsSync(표식));
    assert.equal(부름.length, 2);
    assert.ok(부름[0].includes('작업방식'));
    assert.ok(부름[1].includes('열쇠'));
  } finally { t.끝(); }
});

test('그림 · svg 안의 토큰도 평문에 안 나간다', () => {
  const t = 판();
  try {
    const 토큰 = 'ghp_abcdefghijklmnopqrstuvwxyz0123';
    t.쓰기('memory/아이콘.svg', `<svg><metadata>${토큰}</metadata></svg>`);
    t.쓰기('memory/멀쩡.svg', '<svg><circle r="1"/></svg>');
    fs.writeFileSync(path.join(t.집, 'memory', '그림.png'), Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from(` tEXt ${토큰} `)]));
    fs.writeFileSync(path.join(t.집, 'memory', '멀쩡.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]));
    assert.equal(도구.돌리기({}, t.의존()).status, 'success');
    const 목록 = t.맨목록().join('\n');
    assert.ok(!목록.includes('아이콘.svg'));
    assert.ok(!목록.includes('그림.png'));
    assert.ok(목록.includes('멀쩡.svg'));
    assert.ok(목록.includes('멀쩡.png'));
    const 전부 = execFileSync('git', ['--git-dir', t.원격, 'log', '--all', '-p', '--binary', '--format=%H'], { encoding: 'latin1', maxBuffer: 16 << 20 });
    assert.ok(!전부.includes(토큰));
  } finally { t.끝(); }
});

test('복원 입구 파일도 검사를 받아, 걸리면 평문에 안 나가고 알린다', () => {
  const t = 판();
  try {
    const 코드뿌리 = path.join(t.뿌리, '입구');
    fs.mkdirSync(코드뿌리);
    fs.writeFileSync(path.join(코드뿌리, 'restore.ps1'), '# 복원\n');
    fs.writeFileSync(path.join(코드뿌리, '복원풀기.cjs'), '// 시험 토큰 ghp_abcdefghijklmnopqrstuvwxyz0123\n');
    const 값 = 도구.돌리기({}, t.의존({ 코드뿌리 }));
    assert.equal(값.status, 'partial_failure');
    assert.ok(값.issues.some((i) => i.code === 'WORKMETHOD_RESTORE_TOOL_BLOCKED'));
    const 목록 = t.맨목록().join('\n');
    assert.ok(목록.includes('복원/restore.ps1'));
    assert.ok(!목록.includes('복원풀기.cjs'));
  } finally { t.끝(); }
});

test('못 읽은 파일은 거울의 옛 판을 지우지 않고, 폴더를 못 걸은 회차는 아무것도 지우지 않는다', () => {
  const t = 판();
  try {
    const 거울 = path.join(t.뿌리, 'm3');
    fs.mkdirSync(path.join(거울, '문서'), { recursive: true });
    fs.writeFileSync(path.join(거울, '문서', '옛판.md'), '옛 판');
    fs.writeFileSync(path.join(거울, '문서', '고른것아님.md'), '남아야 함');
    const 내보냄 = new Map([['문서/옛판.md', { rel: '옛판.md', 절대: path.join(t.뿌리, '사라진파일.md'), 크기: 99, 수정: 1, 줄: {} }]]);
    const r = 도구.맞추기(거울, 내보냄, new Map(), () => null, false);
    assert.equal(r.읽기실패, 1);
    assert.equal(r.지움, 0);
    assert.equal(fs.readFileSync(path.join(거울, '문서', '옛판.md'), 'utf8'), '옛 판');
    assert.ok(fs.existsSync(path.join(거울, '문서', '고른것아님.md')));
    const r2 = 도구.맞추기(거울, 내보냄, new Map(), () => null, true);
    assert.equal(r2.읽기실패, 1);
    assert.equal(r2.지움, 1);
    assert.ok(fs.existsSync(path.join(거울, '문서', '옛판.md')));
    assert.ok(!fs.existsSync(path.join(거울, '문서', '고른것아님.md')));
  } finally { t.끝(); }
});

test('고르기에서 못 읽은 파일도 지우기가 되지 않고 알린다', (c) => {
  const t = 판();
  try {
    const 잠김 = t.쓰기('Documents/repo/잠김.md', '처음\n');
    t.쓰기('Documents/repo/다른글.md', '다른 글\n');
    const 지울글 = t.쓰기('Documents/repo/지울글.md', '지울 글\n');
    assert.equal(도구.돌리기({}, t.의존()).status, 'success');
    fs.writeFileSync(잠김, '바뀐 뒤 읽을 수 없음\n');
    fs.rmSync(지울글);
    const 원래 = fs.readFileSync;
    c.mock.method(fs, 'readFileSync', function (p, ...r) {
      if (String(p).endsWith('잠김.md') && !String(p).includes('mirror')) { const e = new Error('잠김'); e.code = 'EBUSY'; throw e; }
      return 원래.call(this, p, ...r);
    });
    const 값 = 도구.돌리기({}, t.의존());
    assert.equal(값.status, 'partial_failure');
    assert.ok(값.issues.some((i) => i.code === 'WORKMETHOD_LIST_ERROR'));
    assert.equal(값.걷기오류, 1);
    const 목록 = t.맨목록().join('\n');
    assert.ok(목록.includes('잠김.md'));
    assert.ok(목록.includes('지울글.md')); // 이 회차는 아무것도 지우지 않는다
  } finally { t.끝(); }
});

test('qa · build 같은 경로 규칙에 걸린 파일도 본문의 비밀 대입 검사를 받는다', () => {
  const t = 판();
  try {
    t.쓰기('memory/qa/설정.json', '{"password": "real-looking-value-123"}');
    t.쓰기('memory/qa/멀쩡.json', '{"a": 1}');
    assert.equal(도구.돌리기({}, t.의존()).status, 'success');
    const 목록 = t.맨목록().join('\n');
    assert.ok(!목록.includes('설정.json'));
    assert.ok(목록.includes('멀쩡.json'));
  } finally { t.끝(); }
});

test('줄어듦으로 막히면 거울도 HEAD로 돌아가 다음 회차에 지우기가 새지 않는다', () => {
  const t = 판();
  try {
    const 파일들 = [];
    for (let i = 0; i < 10; i++) 파일들.push(t.쓰기(`Documents/repo/글${i}.md`, `글 ${i}\n`));
    assert.equal(도구.돌리기({}, t.의존()).status, 'success');
    const 거울 = path.join(t.뿌리, 'mirror');
    파일들.slice(0, 6).forEach((f) => fs.rmSync(f));
    assert.equal(도구.돌리기({}, t.의존()).status, 'failed');
    assert.ok(fs.existsSync(path.join(거울, '문서', 'repo', '글0.md')));
    assert.equal(execFileSync('git', ['-C', 거울, 'status', '--porcelain'], { encoding: 'utf8' }).trim(), '');
  } finally { t.끝(); }
});

test('svg 속 비밀 대입도 잡고, 평문에 못 두는 설정 글은 버리지 않고 암호 묶음으로 보낸다', () => {
  const t = 판();
  try {
    t.쓰기('memory/대입.svg', '<svg><metadata>{"password": "real-looking-value-123"}</metadata></svg>');
    t.쓰기('memory/내장.md', `![그림](data:image/png;base64,${'A'.repeat(64)})\n`);
    t.쓰기('memory/바이너리.xyz', 'x');
    assert.equal(도구.돌리기({}, t.의존()).status, 'success');
    const 목록 = t.맨목록().join('\n');
    for (const 이름 of ['대입.svg', '내장.md', '바이너리.xyz']) assert.ok(!목록.includes(이름), 이름);
    const 제외 = JSON.parse(fs.readFileSync(path.join(t.자리.상태, '작업방식_제외.json'), 'utf8')).파일;
    assert.equal(제외.find((r) => r.경로.endsWith('대입.svg')).갈곳, '열쇠');
    assert.equal(제외.find((r) => r.경로.endsWith('내장.md')).갈곳, '작업기록');
    assert.equal(제외.find((r) => r.경로.endsWith('바이너리.xyz')).갈곳, '작업기록');
  } finally { t.끝(); }
});

test('처음 받은 거울 · 캐시가 없어도 크게 줄어드는 커밋은 막는다', () => {
  const t = 판();
  try {
    const 파일들 = [];
    for (let i = 0; i < 20; i++) 파일들.push(t.쓰기(`Documents/repo/글${i}.md`, `글 ${i}\n`));
    assert.equal(도구.돌리기({}, t.의존()).status, 'success');
    const 앞 = execFileSync('git', ['--git-dir', t.원격, 'rev-parse', 'master'], { encoding: 'utf8' }).trim();
    // 새 노트북: 원격에서 거울을 새로 받고 캐시도 없고, 원본은 일부만 돌아와 있다
    for (const f of 파일들.slice(0, 15)) fs.rmSync(f);
    fs.rmSync(path.join(t.자리.상태, '작업방식_캐시.json'), { force: true });
    const 새거울 = path.join(t.뿌리, 'new-mirror');
    const 값 = 도구.돌리기({}, t.의존({ 거울: 새거울, 받기: true }));
    assert.equal(값.status, 'failed');
    assert.equal(값.issues[0].code, 'WORKMETHOD_SHRINK_GUARD');
    assert.equal(execFileSync('git', ['--git-dir', t.원격, 'rev-parse', 'master'], { encoding: 'utf8' }).trim(), 앞);
  } finally { t.끝(); }
});

test('메모 묶음만 크게 줄어도 전체가 커서 넘어가지 않고 막힌다, --줄어듦허용이면 지나간다', () => {
  const t = 판();
  try {
    const 메모들 = [];
    for (let i = 0; i < 12; i++) 메모들.push(t.쓰기(`memory/메모${i}.md`, `메모 ${i}\n`));
    for (let i = 0; i < 100; i++) t.쓰기(`Documents/repo/글${i}.md`, `글 ${i}\n`);
    const 첫 = 도구.돌리기({}, t.의존());
    assert.equal(첫.status, 'success', JSON.stringify(첫.issues));
    for (const f of 메모들.slice(0, 10)) fs.rmSync(f);
    const 값 = 도구.돌리기({}, t.의존());
    assert.equal(값.status, 'failed');
    assert.ok(값.걸린묶음.some((s) => s.startsWith('메모/p')));
    assert.ok(t.맨목록().join('\n').includes('메모0.md'));
    const 허용 = 도구.돌리기({ 줄어듦허용: true }, t.의존());
    assert.equal(허용.status, 'success');
    assert.ok(!t.맨목록().join('\n').includes('메모0.md'));
  } finally { t.끝(); }
});

test('줄어듦으로 막힌 뒤 원본이 돌아오면 다음 회차가 정상으로 돌아간다', () => {
  const t = 판();
  try {
    const 파일들 = [];
    for (let i = 0; i < 10; i++) 파일들.push(t.쓰기(`Documents/repo/글${i}.md`, `글 ${i}\n`));
    assert.equal(도구.돌리기({}, t.의존()).status, 'success');
    const 내용 = 파일들.map((f) => fs.readFileSync(f));
    파일들.slice(0, 6).forEach((f) => fs.rmSync(f));
    assert.equal(도구.돌리기({}, t.의존()).status, 'failed');
    파일들.slice(0, 6).forEach((f, i) => fs.writeFileSync(f, 내용[i]));
    const 다음 = 도구.돌리기({}, t.의존());
    assert.equal(다음.status, 'success');
    assert.equal(다음.커밋, false);
  } finally { t.끝(); }
});

test('지운 파일은 다음 판에서 지워지고 이력에는 남는다, 바뀐 것이 없으면 커밋하지 않는다', () => {
  const t = 판();
  try {
    const f = t.쓰기('Documents/repo/지울것.md', '곧 지움\n');
    t.쓰기('Documents/repo/남을것.md', '남음\n');
    for (let i = 0; i < 8; i++) t.쓰기(`Documents/repo/더${i}.md`, `더 ${i}\n`);
    assert.equal(도구.돌리기({}, t.의존()).커밋, true);
    assert.equal(도구.돌리기({}, t.의존()).커밋, false);
    fs.rmSync(f);
    const 값 = 도구.돌리기({}, t.의존());
    assert.equal(값.커밋, true);
    const 목록 = t.맨목록().join('\n');
    assert.ok(!목록.includes('지울것.md'));
    assert.ok(목록.includes('남을것.md'));
    const 이력 = execFileSync('git', ['--git-dir', t.원격, 'log', '--all', '--name-only', '--format='], { encoding: 'utf8' });
    assert.ok(이력.includes('.md'));
  } finally { t.끝(); }
});

test('줄어듦 멈춤: 파일이 20% 넘게 줄면 커밋하지 않고 실패를 남긴다', () => {
  const t = 판();
  try {
    const 파일들 = [];
    for (let i = 0; i < 10; i++) 파일들.push(t.쓰기(`Documents/repo/글${i}.md`, `글 ${i}\n`));
    assert.equal(도구.돌리기({}, t.의존()).status, 'success');
    const 앞 = execFileSync('git', ['--git-dir', t.원격, 'rev-parse', 'master'], { encoding: 'utf8' }).trim();
    for (const f of 파일들.slice(0, 5)) fs.rmSync(f);
    const 값 = 도구.돌리기({}, t.의존());
    assert.equal(값.status, 'failed');
    assert.equal(값.issues[0].code, 'WORKMETHOD_SHRINK_GUARD');
    assert.equal(execFileSync('git', ['--git-dir', t.원격, 'rev-parse', 'master'], { encoding: 'utf8' }).trim(), 앞);
  } finally { t.끝(); }
});

test('필수 뿌리가 비면 아무것도 지우지 않고 멈춘다', () => {
  const t = 판();
  try {
    assert.equal(도구.돌리기({}, t.의존()).status, 'success');
    fs.rmSync(path.join(t.집, 'memory'), { recursive: true });
    const 값 = 도구.돌리기({}, t.의존());
    assert.equal(값.status, 'failed');
    assert.equal(값.issues[0].code, 'WORKMETHOD_REQUIRED_ROOT_EMPTY');
    assert.ok(t.맨목록().join('\n').includes('메모.md'));
  } finally { t.끝(); }
});

test('거절된 push는 실패로 남고 강제로 덮지 않는다(되살아난 옛 노트북이 새 쪽을 못 덮는다)', () => {
  const t = 판();
  try {
    assert.equal(도구.돌리기({}, t.의존()).status, 'success');
    // 다른 곳(새 노트북)이 먼저 올렸다
    const 다른 = path.join(t.뿌리, 'other');
    execFileSync('git', ['clone', '--quiet', t.원격, 다른]);
    fs.writeFileSync(path.join(다른, '새쪽.md'), '새 노트북\n');
    execFileSync('git', ['-C', 다른, 'add', '-A']);
    execFileSync('git', ['-C', 다른, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'new']);
    execFileSync('git', ['-C', 다른, 'push', '-q', 'origin', 'master']);
    const 앞 = execFileSync('git', ['--git-dir', t.원격, 'rev-parse', 'master'], { encoding: 'utf8' }).trim();
    t.쓰기('Documents/repo/옛쪽.md', '옛 노트북\n');
    const 값 = 도구.돌리기({}, t.의존());
    assert.equal(값.status, 'partial_failure');
    assert.equal(값.issues[0].code, 'WORKMETHOD_PUSH_REJECTED');
    assert.equal(execFileSync('git', ['--git-dir', t.원격, 'rev-parse', 'master'], { encoding: 'utf8' }).trim(), 앞);
  } finally { t.끝(); }
});

test('junction · 심볼릭 링크 · .tmp · node_modules는 따라가지 않는다', () => {
  const t = 판();
  try {
    t.쓰기('Documents/repo/정상.md', '정상\n');
    t.쓰기('Documents/repo/.tmp/임시.md', '임시\n');
    t.쓰기('Documents/repo/node_modules/x/README.md', 'x\n');
    const 바깥 = path.join(t.뿌리, '바깥');
    fs.mkdirSync(바깥);
    fs.writeFileSync(path.join(바깥, '바깥글.md'), '바깥\n');
    // CI(Linux)에서도 돌도록 — 조건부로 건너뛰면 「등록되지 않은 조건부 제외」로 wide 시험이 빨개진다(11-09)
    if (process.platform === 'win32') spawnSync('cmd', ['/c', 'mklink', '/J', path.join(t.문서, 'repo', '연결'), 바깥]);
    else fs.symlinkSync(바깥, path.join(t.문서, 'repo', '연결'));
    assert.equal(도구.돌리기({}, t.의존()).status, 'success');
    const 목록 = t.맨목록().join('\n');
    assert.ok(목록.includes('정상.md'));
    assert.ok(!목록.includes('임시.md'));
    assert.ok(!목록.includes('README.md'));
    assert.ok(!목록.includes('바깥글.md'));
  } finally { t.끝(); }
});

test('열쇠 토큰 판단: 공개 값 · 경로는 빼고 섞인 값만 본다', () => {
  assert.equal(도구.열쇠토큰인가('Zx9fQ2kLm81TtYvB3nPw7RsHd5Ga0Ue'), true);
  assert.equal(도구.열쇠토큰인가('12345-abcdefg.apps.googleusercontent.com'), false);
  assert.equal(도구.열쇠토큰인가('C/Users/q1212/Documents/SYNK/abc123'), false);
  assert.equal(도구.열쇠토큰인가('abcdefghijklmnopqrstuvwxyzabcdef'), false);
});

test('더한 서명이 구글 · 허깅페이스 · 슈파베이스 · 클로드 키를 잡는다', () => {
  for (const 값 of ['ya29.a0AfB_abcdefghijklmnopqrstuvwxyz', '1//0gabcdefghijklmnopqrstuvwxyz012345', 'GOCSPX-abcdefghijklmnopqrstuvw', 'hf_abcdefghijklmnopqrstuvwxyzabcdef',
    'sbp_0123456789abcdef0123456789abcdef', 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz', '-----BEGIN OPENSSH PRIVATE KEY-----']) {
    assert.match(값, 도구.더한서명, 값);
  }
  assert.doesNotMatch('평범한 글 sk-ant 라는 낱말과 ya29 이야기', 도구.더한서명);
});

test('본 저장소 메모는 폴더가 없어도 필수 줄에 남는다', () => {
  const 집 = path.join(os.tmpdir(), '없는집');
  const 자리 = 도구.집자리({ SYNK_복원_집: 집 });
  const 이름 = path.join(자리.문서, 'SYNK-appsscript').replace(/[^A-Za-z0-9]/g, '-');
  const 줄 = 도구.범위표(자리).find((r) => r.곳 === `메모/${이름}`);
  assert.ok(줄);
  assert.equal(줄.필수, true);
});

test('실제 범위표: 공개 저장소에서 온 파일 경로가 .tmp · worktrees를 지나지 않는다', () => {
  const 자리 = 도구.집자리({ SYNK_복원_집: path.join(os.tmpdir(), '없는집') });
  const 표 = 도구.범위표(자리);
  const 저장소 = 표.find((r) => r.곳 === '문서/SYNK-appsscript');
  for (const 이름 of ['.tmp', 'worktrees', 'node_modules', '.git', 'output']) assert.ok(저장소.안봄.has(이름), 이름);
  assert.ok(!표.find((r) => r.곳 === '문서/SYNK-보관함'), '보관함은 평문 층에 안 둔다');
  assert.ok(표.find((r) => r.곳 === 'claude').고름('skills/x/SKILL.md'));
  assert.ok(!표.find((r) => r.곳 === 'claude').고름('.credentials.json'));
  assert.ok(!표.find((r) => r.곳 === 'codex').고름('auth.json'));
  assert.ok(!표.find((r) => r.곳 === 'ai-accounts').고름('codex-synk.yuh/auth.json'));
});

test('실제 범위표: 공통 작업 선호와 제미나이 지침 · 스킬은 고르고, 제미나이 settings.json · 인증 · 백업 · 내부 폴더는 뺀다(열쇠 묶음 전담)', () => {
  const 자리 = 도구.집자리({ SYNK_복원_집: path.join(os.tmpdir(), '없는집') });
  const 표 = 도구.범위표(자리);
  assert.ok(표.find((r) => r.곳 === 'claude').고름('공통작업선호.md'));
  const 제미나이 = 표.find((r) => r.곳 === 'gemini');
  assert.ok(제미나이);
  assert.equal(제미나이.뿌리, path.join(자리.집, '.gemini'));
  for (const rel of ['GEMINI.md', 'projects.json', 'skills/x/SKILL.md', 'config/hooks.json']) assert.ok(제미나이.고름(rel), rel);
  for (const rel of ['settings.json', 'oauth_creds.json', 'google_accounts.json', 'installation_id', 'config/hooks.json.bak', 'config/hooks.json.bak-20261201', 'config/a.bak.json', 'antigravity/installation_id']) assert.ok(!제미나이.고름(rel), rel);
  // 하위 폴더의 인증 사본은 고르되(열쇠 묶음이 맡게 제외 목록에 오르도록) 판정이 평문에서 빼 열쇠로 보낸다
  for (const rel of ['config/google_accounts.json', 'config/oauth_creds.json', 'skills/installation_id', 'skills/x/OAUTH_CREDS.JSON', 'config/settings.json', 'skills/x/Settings.JSON']) {
    assert.ok(제미나이.고름(rel), rel);
    assert.deepEqual(도구.판정(제미나이, { rel, 절대: path.join(자리.집, '.gemini', rel), 크기: 2 }, 정책, new Set(), Buffer.from('{}')), { 까닭: 'credential-path', 갈곳: '열쇠' }, rel);
  }
  for (const 이름 of ['antigravity', 'antigravity-cli', 'history', 'sandbox', 'tmp']) assert.ok(제미나이.안봄.has(이름), 이름);
});

test('제미나이 범위표로 돌리면 지침 · 스킬만 원격에 가고, oauth_creds.json의 실제 토큰이 든 문서는 열쇠 쪽으로 빠진다', () => {
  const t = 판();
  try {
    const 토큰 = '1//0gAbCdEfGhIjKlMnOpQr7StUvWxYz0123456789zz';
    const 접근 = 'ya29.Zq8Wm3Kd7Lp2Nx5Rt9Vb4Hc6Jf1Gs0Ae';
    t.쓰기('.gemini/oauth_creds.json', JSON.stringify({ access_token: 접근, refresh_token: 토큰, plain_id: 'Pz7Qk2Lm9Xw4Rt8Nv3Bc6Hd1Fg5Js0' }));
    t.쓰기('.gemini/google_accounts.json', '{"active":"someone"}');
    t.쓰기('.gemini/settings.json', '{"security":{"auth":{"selectedType":"oauth-personal"}}}');
    t.쓰기('.gemini/GEMINI.md', '# 제미나이 지침\n');
    t.쓰기('.gemini/skills/a/SKILL.md', '스킬\n');
    t.쓰기('.gemini/config/hooks.json.bak', '{}');
    t.쓰기('.gemini/antigravity/brain/x.md', '내부\n');
    // 하위 폴더에 놓인 인증 · 계정 사본도 평문으로 가지 않는다
    t.쓰기('.gemini/config/google_accounts.json', '{"active":"someone"}');
    t.쓰기('.gemini/config/oauth_creds.json', '{"note":"사본"}');
    t.쓰기('.gemini/skills/installation_id', 'abc-def');
    t.쓰기('.gemini/config/settings.json', '{"note":"하위 설정"}');
    // 서명 규칙이 모르는 꼴의 값도 실제 열쇠 값 대조로 걸린다
    t.쓰기('Documents/repo/토큰옮김.md', '메모: Pz7Qk2Lm9Xw4Rt8Nv3Bc6Hd1Fg5Js0\n');
    t.쓰기('Documents/repo/정상.md', '평범한 글\n');
    const 제미나이 = 도구.범위표(t.자리).find((r) => r.곳 === 'gemini');
    const 값 = 도구.돌리기({}, t.의존({ 표: [...t.표, 제미나이] }));
    assert.equal(값.status, 'success', JSON.stringify(값));
    const 목록 = t.맨목록();
    assert.ok(목록.includes('gemini/GEMINI.md'));
    assert.ok(목록.includes('gemini/skills/a/SKILL.md'));
    for (const 빠짐 of ['gemini/settings.json', 'gemini/config/settings.json', 'gemini/oauth_creds.json', 'gemini/google_accounts.json', 'gemini/config/hooks.json.bak', 'gemini/antigravity/brain/x.md', 'gemini/config/google_accounts.json', 'gemini/config/oauth_creds.json', 'gemini/skills/installation_id', '문서/repo/토큰옮김.md']) assert.ok(!목록.includes(빠짐), 빠짐);
    assert.ok(목록.includes('문서/repo/정상.md'));
    const 제외 = JSON.parse(fs.readFileSync(path.join(t.자리.상태, '작업방식_제외.json'), 'utf8'));
    assert.ok(제외.파일.some((r) => r.경로.endsWith('토큰옮김.md') && r.갈곳 === '열쇠' && r.까닭 === 'known-secret-value'), JSON.stringify(제외));
    // 맨 위 settings.json은 평문 범위에 아예 없다(고르지 않으니 제외 목록에도 없다) — 열쇠 묶음의 .gemini 규칙이 맡는다
    assert.ok(!제외.파일.some((r) => r.경로 === 'gemini/settings.json'), JSON.stringify(제외));
    // 하위 폴더의 제미나이 인증 · 설정 파일은 평문에 없고, 제외 목록에 갈곳 열쇠로 오른다
    for (const rel of ['config/oauth_creds.json', 'config/google_accounts.json', 'skills/installation_id', 'config/settings.json']) {
      const 줄 = 제외.파일.find((r) => r.경로 === `gemini/${rel}`);
      assert.ok(줄, rel);
      assert.equal(줄.갈곳, '열쇠', rel);
      assert.equal(줄.까닭, 'credential-path', rel);
      assert.equal(path.resolve(줄.source), path.resolve(t.집, '.gemini', ...rel.split('/')), rel);
    }
    const 전부 = execFileSync('git', ['--git-dir', t.원격, 'log', '--all', '-p', '--format=%H'], { encoding: 'utf8', maxBuffer: 16 << 20 });
    for (const 값하나 of [토큰, 접근, 'Pz7Qk2Lm9Xw4Rt8Nv3Bc6Hd1Fg5Js0']) assert.ok(!전부.includes(값하나));
    assert.ok(!JSON.stringify(제외).includes('Pz7Qk2Lm9Xw4Rt8Nv3Bc6Hd1Fg5Js0'));
  } finally { t.끝(); }
});

test('드라이브 전용 OAuth 토큰(drive-oauth.json)은 어느 자리에 있어도 이름만으로 평문에서 빠져 열쇠로 간다', () => {
  const 줄 = { 곳: '문서/repo', 검사: 'md' };
  for (const rel of ['drive-oauth.json', 'a/b/drive-oauth.json', 'x/DRIVE-OAUTH.JSON']) {
    assert.deepEqual(도구.판정(줄, { rel, 절대: path.join(os.tmpdir(), '없음', rel), 크기: 2 }, 정책, new Set(), Buffer.from('{}')), { 까닭: 'credential-path', 갈곳: '열쇠' }, rel);
  }
  assert.equal(도구.판정(줄, { rel: 'drive-oauth.json.md', 절대: '', 크기: 2 }, 정책, new Set(), Buffer.from('평범')), null);
});

test('전용 드라이브 OAuth 앱의 client.json · drive-oauth.json 값이 문서에 섞이면 known-secret-value로 열쇠 쪽에 빠진다', () => {
  const t = 판();
  try {
    // 모두 시험용 가짜 값이다(서명 규칙이 모르는 꼴이라 실제 열쇠 값 대조로만 걸린다)
    const 값들 = {
      클라이언트비밀: 'Qm4Vx8Nz2Lk6Jp0Rt3Wy7Hb5Fd9Gs1',
      yuhbs토큰: 'Hx3Kp9Wm2Qz7Lt5Nv8Rb1Cd6Fg0Js4',
      unmet토큰: 'Tb6Yn1Mq8Xc3Kw5Pz9Lr2Vd7Gh0Sf4',
    };
    t.쓰기('.synk-drive-77yuhbs/client.json', JSON.stringify({ installed: { client_id: '123-abc.apps.googleusercontent.com', client_secret: 값들.클라이언트비밀 } }));
    t.쓰기('.synk-drive-77yuhbs/drive-oauth.json', JSON.stringify({ client_id: '123-abc.apps.googleusercontent.com', client_secret: 값들.클라이언트비밀, refresh_token: 값들.yuhbs토큰 }));
    t.쓰기('.synk-drive-unmet23/drive-oauth.json', JSON.stringify({ client_id: '123-abc.apps.googleusercontent.com', client_secret: 값들.클라이언트비밀, refresh_token: 값들.unmet토큰 }));
    for (const [이름, 값] of Object.entries(값들)) t.쓰기(`Documents/repo/${이름}.md`, `옮겨 적은 메모: ${값}\n`);
    t.쓰기('Documents/repo/정상.md', '평범한 글\n');
    const 값 = 도구.돌리기({}, t.의존());
    assert.equal(값.status, 'success', JSON.stringify(값));
    const 목록 = t.맨목록();
    assert.ok(목록.includes('문서/repo/정상.md'));
    const 제외 = JSON.parse(fs.readFileSync(path.join(t.자리.상태, '작업방식_제외.json'), 'utf8'));
    for (const 이름 of Object.keys(값들)) {
      assert.ok(!목록.includes(`문서/repo/${이름}.md`), 이름);
      assert.ok(제외.파일.some((r) => r.경로.endsWith(`${이름}.md`) && r.갈곳 === '열쇠' && r.까닭 === 'known-secret-value'), 이름);
    }
    const 전부 = execFileSync('git', ['--git-dir', t.원격, 'log', '--all', '-p', '--format=%H'], { encoding: 'utf8', maxBuffer: 16 << 20 });
    for (const 값하나 of Object.values(값들)) {
      assert.ok(!전부.includes(값하나));
      assert.ok(!JSON.stringify(제외).includes(값하나));
    }
  } finally { t.끝(); }
});

test('drive-oauth.json 없이 client.json만 있어도 그 client_secret이 문서에 섞이면 known-secret-value로 빠진다', () => {
  const t = 판();
  try {
    const 비밀 = 'Wq5Zr8Ty1Ux4Ic7Op0As3Df6Gh9Jk2'; // 시험용 가짜 값
    t.쓰기('.synk-drive-77yuhbs/client.json', JSON.stringify({ installed: { client_id: '123-abc.apps.googleusercontent.com', project_id: 'synk-backup-oauth-2026', client_secret: 비밀 } }));
    t.쓰기('Documents/repo/옮김.md', `메모: ${비밀}\n`);
    t.쓰기('Documents/repo/정상.md', '평범한 글\n');
    const 값 = 도구.돌리기({}, t.의존());
    assert.equal(값.status, 'success', JSON.stringify(값));
    const 목록 = t.맨목록();
    assert.ok(목록.includes('문서/repo/정상.md'));
    assert.ok(!목록.includes('문서/repo/옮김.md'));
    const 제외 = JSON.parse(fs.readFileSync(path.join(t.자리.상태, '작업방식_제외.json'), 'utf8'));
    assert.ok(제외.파일.some((r) => r.경로.endsWith('옮김.md') && r.갈곳 === '열쇠' && r.까닭 === 'known-secret-value'), JSON.stringify(제외));
    const 전부 = execFileSync('git', ['--git-dir', t.원격, 'log', '--all', '-p', '--format=%H'], { encoding: 'utf8', maxBuffer: 16 << 20 });
    assert.ok(!전부.includes(비밀));
  } finally { t.끝(); }
});

test('client.json · drive-oauth.json의 공개 값(project_id · email · scope · token_uri · obtainedAt)은 문서에 적혀도 빠지지 않는다', () => {
  const t = 판();
  try {
    // 모두 시험용 가짜 값이다. 공개 값은 숫자와 영문이 섞인 24자 넘는 꼴로 골라, 통째로 훑었다면 걸렸을 값이다
    const 공개 = {
      project_id: 'synk-backup-oauth-2026x1',
      email: 'backup2026tester77@example.com',
      scope: 'https://www.googleapis.com/auth/drive',
      token_uri: 'https://oauth2.googleapis.com/token',
      auth_uri: 'https://accounts.google.com/o/oauth2/auth',
      obtainedAt: '2026-12-06T05:30:00+00:00',
      auth_provider_x509_cert_url: 'https://www.googleapis.com/oauth2/v1/certs',
    };
    const 비밀 = { client_secret: 'Ka7Lm2Np9Qr4St6Uv1Wx3Yz8Ab5Cd0E', refresh_token: 'Fg2Hi7Jk4Lm9No1Pq6Rs3Tu8Vw5Xy0Z' };
    t.쓰기('.synk-drive-77yuhbs/client.json', JSON.stringify({ installed: { client_id: '123-abc.apps.googleusercontent.com', project_id: 공개.project_id, auth_uri: 공개.auth_uri, token_uri: 공개.token_uri, auth_provider_x509_cert_url: 공개.auth_provider_x509_cert_url, client_secret: 비밀.client_secret, redirect_uris: ['http://localhost'] } }));
    t.쓰기('.synk-drive-77yuhbs/drive-oauth.json', JSON.stringify({ client_id: '123-abc.apps.googleusercontent.com', client_secret: 비밀.client_secret, refresh_token: 비밀.refresh_token, email: 공개.email, project_id: 공개.project_id, scope: 공개.scope, obtainedAt: 공개.obtainedAt, refreshTokenExpiresIn: null, expiryFieldPresent: false }));
    t.쓰기('Documents/repo/공개값.md', `${Object.values(공개).join('\n')}\n`);
    t.쓰기('Documents/repo/비밀.md', `${비밀.refresh_token}\n`);
    const 값 = 도구.돌리기({}, t.의존());
    assert.equal(값.status, 'success', JSON.stringify(값));
    const 목록 = t.맨목록();
    assert.ok(목록.includes('문서/repo/공개값.md'), JSON.stringify(목록));
    assert.ok(!목록.includes('문서/repo/비밀.md'));
    // JSON이 깨진 경우엔 안전하게 통째로 훑는다
    const 앞 = 도구.열쇠토큰모음(t.자리).모음;
    assert.ok(!앞.has(도구.토큰해시(공개.project_id)));
    assert.ok(앞.has(도구.토큰해시(비밀.client_secret)) && 앞.has(도구.토큰해시(비밀.refresh_token)));
    t.쓰기('.synk-drive-unmet23/drive-oauth.json', `{깨짐 ${공개.project_id}`);
    assert.ok(도구.열쇠토큰모음(t.자리).모음.has(도구.토큰해시(공개.project_id)));
  } finally { t.끝(); }
});

test('OAuth 비밀 칸마다 지문을 모으고 숫자 없는 값과 등호를 포함한 대입값도 대조한다', (c) => {
  const t = 판();
  c.after(t.끝);
  const 비밀 = {
    client_secret: 'GOCSPX-' + 'LettersOnlyForTest',
    refresh_token: '1//TestRefreshWithInner=Separator==',
    access_token: 'AlphabeticAccessTokenWithoutDigits',
    token: 'ShortTestToken',
    id_token: 'TestIdTokenWithTrailingPadding==',
  };
  const 공개 = 'public-project-for-backup-tests-2026';
  t.쓰기('.synk-drive-unmet23/client.json', JSON.stringify({ web: { client_secret: 비밀.client_secret, project_id: 공개 } }));
  const { client_secret, ...토큰 } = 비밀;
  t.쓰기('.synk-drive-77yuhbs/drive-oauth.json', JSON.stringify(토큰));
  const { 모음 } = 도구.열쇠토큰모음(t.자리);
  assert.equal(모음.size, Object.keys(비밀).length);
  for (const [이름, 값] of Object.entries(비밀)) {
    assert.ok(모음.has(도구.토큰해시(값)), 이름);
    assert.ok(도구.열쇠값이들었나(값, 모음), 이름);
    assert.ok(도구.열쇠값이들었나(`prefix&${이름}=${값}&next=true`, 모음), 이름);
  }
  assert.equal(도구.열쇠값이들었나(`project=${공개}`, 모음), false);
  assert.equal(도구.열쇠값이들었나(`token=${비밀.refresh_token.slice(0, -1)}`, 모음), false);
  // 서명이나 설정 이름이 없어도 메모와 바이너리 메타데이터를 모두 보호한다.
  const 내용 = Buffer.from('memo=' + 비밀.access_token);
  const 줄 = { 곳: '메모/p', 검사: '설정' };
  for (const [rel, 까닭] of [['note.md', 'known-secret-value'], ['image.png', 'secret-in-binary']]) {
    assert.deepEqual(도구.판정(줄, { rel, 크기: 내용.length }, 정책, 모음, 내용), { 까닭, 갈곳: '열쇠' });
  }
});

test('알아볼 비밀 칸이 없는 client.json과 일반 열쇠 파일의 대입값은 전체 검사로 보호한다', (c) => {
  const t = 판();
  c.after(t.끝);
  const 내부값 = 'TestUnknownFieldValueWithDigits43210';
  const 일반값 = 'TestAssignmentWithDigits98765432==';
  t.쓰기('.synk-drive-77yuhbs/client.json', JSON.stringify({ client_secret: '  ', other: 내부값 }));
  t.쓰기('SYNK_보안/test.env', 'LEGACY_KEY=' + 일반값);
  const { 모음 } = 도구.열쇠토큰모음(t.자리);
  for (const 값 of [내부값, 일반값]) {
    assert.ok(모음.has(도구.토큰해시(값)));
    assert.ok(도구.열쇠값이들었나('copy=' + 값, 모음));
  }
});

test('등호 앞에 공백이 있는 `memo =값` · `memo ==값`도 등록된 비밀값으로 잡혀 글 · PNG 모두 평문에서 빠지고 암호 묶음으로 간다 — GA2', () => {
  const t = 판();
  try {
    // 모두 시험용 가짜 값이다. 긴 값(24자 이상)과 짧은 값을 함께 본다
    const 긴값 = 'Rm7Kd2Qx9Lp4Vz1Nc8Hb3Wt6Ys0Jf5';
    const 짧은값 = 'ShortMemoToken';
    t.쓰기('.synk-drive-77yuhbs/drive-oauth.json', JSON.stringify({ client_id: '123-abc.apps.googleusercontent.com', refresh_token: 긴값, access_token: 짧은값 }));
    const { 모음 } = 도구.열쇠토큰모음(t.자리);
    for (const 값 of [긴값, 짧은값]) {
      for (const 글 of [`memo =${값}`, `memo ==${값}`, `memo = ${값}`, `memo=${값}`]) assert.ok(도구.열쇠값이들었나(글, 모음), 글);
    }
    assert.equal(도구.열쇠값이들었나('memo =다른값Abc123', 모음), false);
    assert.equal(도구.열쇠값이들었나('memo = =', 모음), false);

    const 줄 = { 곳: '메모/p', 검사: '설정' };
    for (const 값 of [긴값, 짧은값]) {
      const 글 = Buffer.from(`memo =${값}\n`);
      const 그림 = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from(` tEXt memo =${값} `)]);
      assert.deepEqual(도구.판정(줄, { rel: 'note.md', 크기: 글.length }, 정책, 모음, 글), { 까닭: 'known-secret-value', 갈곳: '열쇠' });
      assert.deepEqual(도구.판정(줄, { rel: 'image.png', 크기: 그림.length }, 정책, 모음, 그림), { 까닭: 'secret-in-binary', 갈곳: '열쇠' });
    }

    // 실제 회차: 평문 거울에 값이 남지 않고, 제외 목록에는 경로와 갈곳만 남는다
    t.쓰기('memory/공백메모.md', `memo =${긴값}\n`);
    fs.writeFileSync(path.join(t.집, 'memory', '공백그림.png'), Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from(` tEXt memo =${긴값} `)]));
    t.쓰기('Documents/repo/공백메모.md', `memo =${짧은값}\n`);
    t.쓰기('Documents/repo/정상.md', '평범한 글\n');
    const 값 = 도구.돌리기({}, t.의존());
    assert.equal(값.status, 'success', JSON.stringify(값));
    const 목록 = t.맨목록();
    assert.ok(목록.includes('문서/repo/정상.md'));
    for (const 경로 of ['메모/p/공백메모.md', '메모/p/공백그림.png', '문서/repo/공백메모.md']) assert.ok(!목록.includes(경로), 경로);
    const 제외 = JSON.parse(fs.readFileSync(path.join(t.자리.상태, '작업방식_제외.json'), 'utf8'));
    for (const [경로, 까닭] of [['메모/p/공백메모.md', 'known-secret-value'], ['메모/p/공백그림.png', 'secret-in-binary'], ['문서/repo/공백메모.md', 'known-secret-value']]) {
      assert.ok(제외.파일.some((r) => r.경로 === 경로 && r.갈곳 === '열쇠' && r.까닭 === 까닭), `${경로} ${JSON.stringify(제외.파일)}`);
    }
    const 전부 = execFileSync('git', ['--git-dir', t.원격, 'log', '--all', '-p', '--binary', '--format=%H'], { encoding: 'latin1', maxBuffer: 16 << 20 });
    for (const 비밀 of [긴값, 짧은값]) {
      assert.ok(!전부.includes(비밀));
      assert.ok(!JSON.stringify(제외).includes(비밀));
    }
  } finally { t.끝(); }
});

test('암호묶음.py가 전용 자격 오류(DRIVE_OAUTH_INVALID)로 실패하면 영수증에 기존 실패 코드와 함께 안전한 코드만 남는다 — GA4', () => {
  const t = 판();
  try {
    const 가짜비밀 = 'ya29.FakeLeakedValue0123456789abcdef';
    const 출력 = {
      작업방식: `{"묶음": "작업방식", "조각": 1}\n${JSON.stringify({ issues: ['unmet23:DRIVE_OAUTH_INVALID', `C:\\Users\\x\\drive-oauth.json: ${가짜비밀}`, 'unmet23:DRIVE_OAUTH_INVALID', 'WORKMETHOD_TIMEOUT'] })}\n`,
      열쇠: `${JSON.stringify({ bundle: '열쇠', issues: ['77yuhbs:DRIVE_OAUTH_INVALID', `DRIVE_OAUTH_INVALID ${가짜비밀}`] })}\n`,
    };
    const 돌림 = (cmd, args) => {
      if (args.includes('push')) return { status: 0, stderr: '' };
      const 명령 = args.includes('열쇠') ? '열쇠' : '작업방식';
      return { status: 1, stdout: 출력[명령] };
    };
    const 값 = 도구.돌리기({}, t.의존({ 드라이브끔: false, 돌림 }));
    assert.equal(값.status, 'partial_failure');
    const 영수증 = JSON.parse(fs.readFileSync(path.join(t.자리.상태, '작업방식.json'), 'utf8'));
    assert.deepEqual(영수증.issues, [
      { code: 'WORKMETHOD_DRIVE_FAILED' },
      { code: 'DRIVE_OAUTH_INVALID', detail: 'unmet23:DRIVE_OAUTH_INVALID' },
      { code: 'KEYS_BUNDLE_FAILED' },
      { code: 'DRIVE_OAUTH_INVALID', detail: '77yuhbs:DRIVE_OAUTH_INVALID' },
    ]);
    assert.ok(!JSON.stringify(영수증).includes(가짜비밀));

    // 출력이 비었거나 JSON이 아니거나 issues에 자격 오류가 없으면 기존 코드만 남는다
    for (const 이상 of ['', 'Traceback: 깨짐', '{"issues": "unmet23:DRIVE_OAUTH_INVALID"}', '{"issues": ["unmet23:DRIVE_UPLOAD_HTTP_403"]}', undefined]) {
      출력.작업방식 = 이상;
      출력.열쇠 = 이상;
      const 다음 = 도구.돌리기({}, t.의존({ 드라이브끔: false, 돌림 }));
      assert.deepEqual(다음.issues, [{ code: 'WORKMETHOD_DRIVE_FAILED' }, { code: 'KEYS_BUNDLE_FAILED' }], String(이상));
    }
  } finally { t.끝(); }
});
