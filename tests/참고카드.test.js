/* 참고카드 — 텔레그램 팁 적용안 카드의 목록 도구와 카드만 커밋하는 도구.
 * 목록은 합성 카드로, 커밋은 임시 git 저장소(남의 스테이징·미커밋 수정이 섞인 공용 작업본 흉내)에서 잰다.
 * 실제 저장소·장부·텔레그램은 건드리지 않는다. */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const 목록 = require(path.join(REPO, 'tools', '참고카드_목록.js'));
const { 상태경로 } = require(path.join(REPO, 'tools', '참고카드_커밋.js'));

const 카드글 = (머리) => ['---', ...Object.entries(머리).map(([k, v]) => `${k}: ${v}`), '---', '', '## 무엇인가', '시험'].join('\n');

test('머리 정보: 키: 값 줄을 읽고, CRLF·BOM도 읽고, 머리가 없으면 null', () => {
  assert.deepStrictEqual(목록.머리읽기(카드글({ 제목: '가', 대상: 'WORLD 앱 · 싱크타운', 언제: '지금' })), { 제목: '가', 대상: 'WORLD 앱 · 싱크타운', 언제: '지금' });
  assert.deepStrictEqual(목록.머리읽기('﻿---\r\n제목: 나: 부제\r\n---\r\n본문'), { 제목: '나: 부제' });
  assert.strictEqual(목록.머리읽기('# 머리 없음'), null);
  assert.strictEqual(목록.머리읽기('---\n제목: 끝 표식 없음'), null);
  assert.deepStrictEqual(목록.대상나누기('WORLD 앱 · 싱크타운'), ['WORLD 앱', '싱크타운']);
  assert.deepStrictEqual(목록.대상나누기('홈페이지, LAB 게임'), ['홈페이지', 'LAB 게임']);
  assert.deepStrictEqual(목록.대상나누기('SNS·영상 · 브랜드·디자인'), ['SNS·영상', '브랜드·디자인'], '이름 안의 ·는 나누지 않는다');
  assert.deepStrictEqual(목록.대상나누기(''), []);
});

test('목록: 카드마다 한 번, 닫지 않은 「시안」(옛 카드는 언제: 지금)이 맨 위이고 나머지는 첫 대상 밑에 새 카드부터', () => {
  assert.strictEqual(목록.목록글([]), '아직 카드가 없다.');
  const 카드 = (파일, 머리) => ({ 파일, ...머리, 대상목록: 목록.대상나누기(머리.대상) });
  const 글 = 목록.목록글([
    카드('2026-10-16_옛.md', { 제목: '옛 카드', 공유일: '2026-10-16', 대상: '싱크타운', 언제: '그 작업 때', 한줄: '배치' }),
    카드('2026-10-17_새.md', { 제목: '새 카드', 공유일: '2026-10-17', 대상: 'WORLD 앱 · 싱크타운', 언제: '지금', 한줄: '움직임' }),
    카드('2026-10-17_끝.md', { 제목: '끝낸 카드', 공유일: '2026-10-17', 대상: 'WORLD 앱 · 싱크타운', 언제: '지금', 상태: '적용함 (abc)' }),
    카드('2026-10-18_타운.md', { 제목: '타운 새 카드', 공유일: '2026-10-18', 대상: '싱크타운', 언제: '그 작업 때' }),
    카드('2026-10-17_새대상.md', { 제목: '새 대상', 공유일: '2026-10-17', 대상: '회사 앱', 언제: '그 작업 때' }),
    { 파일: '깨진.md', 오류: '머리 정보 없음' },
  ]);
  const 지금 = 글.split('### 시안')[1].split('###')[0];
  assert.match(지금, /새 카드/);
  assert.doesNotMatch(지금, /끝낸 카드/, '적용함은 시안 칸에서 빠진다');
  assert.ok(글.indexOf('### WORLD 앱') < 글.indexOf('### 싱크타운'), '대상 표 순서');
  assert.ok(글.indexOf('### 싱크타운') < 글.indexOf('### 회사 앱'), '표에 없는 대상은 뒤에');
  const 타운 = 글.split('### 싱크타운')[1].split('###')[0];
  assert.ok(타운.indexOf('타운 새 카드') < 타운.indexOf('옛 카드'), '새 카드가 위');
  assert.match(글, /- \[새 카드\]\(카드\/2026-10-17_새\.md\) · WORLD 앱, 싱크타운 · 시안 · 2026-10-17\n/);
  assert.match(글, /- \[끝낸 카드\]\(카드\/2026-10-17_끝\.md\) · 함께: 싱크타운 · 적용함 · 2026-10-17/);
  for (const 제목 of ['옛 카드', '새 카드', '끝낸 카드', '새 대상']) assert.strictEqual(글.split(`[${제목}]`).length, 2, `${제목}는 한 번만`);
  assert.match(글, /### 머리 정보를 못 읽은 카드\n- 카드\/깨진\.md — 머리 정보 없음/);
  assert.match(글, /^카드 5장\./);
});

test('대상으로 찾기: 그 대상이 하나라도 든 카드를 설명과 함께 보여 준다', () => {
  const 카드 = (파일, 머리) => ({ 파일, ...머리, 대상목록: 목록.대상나누기(머리.대상) });
  const 카드들 = [카드('a.md', { 제목: '가', 공유일: '2026-10-16', 대상: 'LAB 게임', 판단: '기록', 한줄: '손맛' }), 카드('b.md', { 제목: '나', 공유일: '2026-10-17', 대상: 'WORLD 앱 · LAB 게임', 판단: '시안', 한줄: '움직임' })];
  assert.strictEqual(목록.대상글(카드들, 'LAB 게임'), '- 나 · 시안 · 2026-10-17\n  움직임\n  docs/참고카드/카드/b.md\n- 가 · 기록 · 2026-10-16\n  손맛\n  docs/참고카드/카드/a.md');
  assert.match(목록.대상글(카드들, '없는 대상'), /「없는 대상」 카드가 없다/);
});

test('판단: 판단 칸이 먼저이고, 없으면 언제에서 읽는다', () => {
  assert.strictEqual(목록.판단읽기({ 판단: '기록', 언제: '지금' }), '기록');
  assert.strictEqual(목록.판단읽기({ 언제: '지금' }), '시안');
  assert.strictEqual(목록.판단읽기({ 언제: '그 작업 때' }), '기록');
  assert.strictEqual(목록.판단읽기({ 언제: '안 맞음' }), '기각');
  assert.strictEqual(목록.판단읽기({}), '');
  const 글 = 목록.목록글([{ 파일: 'a.md', 제목: '시안 대기 카드', 공유일: '2026-11-16', 대상: '홈페이지', 판단: '시안', 상태: '시안 대기 — https://claude.ai/x', 대상목록: ['홈페이지'] }]);
  assert.match(글.split('### 시안')[1], /시안 대기 카드.*· 시안 대기/);
});

test('상태 꼴: 판단이 시안인 카드만 README 꼴 밖의 상태 글을 알린다', () => {
  const 카드 = (파일, 머리) => ({ 파일, ...머리 });
  const 걸림 = 목록.상태꼴어긋남([
    카드('새로.md', { 판단: '시안', 상태: '새로' }),
    카드('잡음.md', { 판단: '시안', 상태: '시안 만드는 중 — 2026-11-17 11:30' }),
    카드('대기.md', { 판단: '시안', 상태: '시안 대기 — https://claude.ai/x' }),
    카드('자동.md', { 판단: '시안', 상태: '적용 중 — 자동 2026-11-17 11:30' }),
    카드('끝.md', { 언제: '지금', 상태: '적용함 (abc)' }),
    카드('기각.md', { 판단: '시안', 상태: '기각 — 맞지 않음' }),
    카드('보류.md', { 판단: '시안', 상태: '보류 — 유호님 차례: 한마디' }),
    카드('기록.md', { 판단: '기록', 상태: '시험함 — 기록 카드는 보지 않는다' }),
    카드('안맞음.md', { 판단: '시안', 상태: '안 맞음 — 옛 꼴' }),
    카드('시험함.md', { 언제: '지금', 상태: '시험함 — 두 판' }),
    카드('옛적용중.md', { 판단: '시안', 상태: '적용 중(10-23 콘티 v4)' }),
    카드('빈상태.md', { 판단: '시안' }),
    { 파일: '깨진.md', 오류: '머리 정보 없음' },
  ]).map(c => c.파일);
  assert.deepStrictEqual(걸림, ['안맞음.md', '시험함.md', '옛적용중.md', '빈상태.md']);
});

test('README 갈아쓰기: 표식 사이만 바꾸고 원래 줄끝을 따른다', () => {
  const 시작 = '<!-- 목록 시작 · tools/참고카드_목록.js 가 이 구간만 다시 쓴다 -->';
  const 원문 = ['# 머리', 시작, '옛 목록', '<!-- 목록 끝 -->', '꼬리'].join('\r\n');
  const 새 = 목록.갈아쓰기(원문, '줄 하나\n줄 둘');
  assert.strictEqual(새, ['# 머리', 시작, '줄 하나', '줄 둘', '<!-- 목록 끝 -->', '꼬리'].join('\r\n'));
  assert.throws(() => 목록.갈아쓰기('표식 없음', 'x'), /표식/);
});

test('status -z 경로: 앞 공백 코드를 자르지 않고, 이름 바꿈의 옛 경로는 건너뛴다', () => {
  const 출력 = [' M docs/참고카드/README.md', '?? docs/참고카드/카드/새.md', 'R  docs/참고카드/카드/새이름.md', 'docs/참고카드/카드/옛이름.md', ''].join('\0');
  assert.deepStrictEqual(상태경로(출력), ['docs/참고카드/README.md', 'docs/참고카드/카드/새.md', 'docs/참고카드/카드/새이름.md']);
});

test('카드 커밋: 남의 스테이징·미커밋 수정은 그대로 두고 카드 폴더만 커밋하고 공용 인덱스를 맞춘다', () => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cards-test-'));
  const git = (...args) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: 뿌리, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  try {
    fs.mkdirSync(path.join(뿌리, 'tools'));
    for (const f of ['참고카드_커밋.js', '참고카드_목록.js', 'git잠금.js']) fs.copyFileSync(path.join(REPO, 'tools', f), path.join(뿌리, 'tools', f));
    fs.mkdirSync(path.join(뿌리, 'docs', '참고카드', '카드'), { recursive: true });
    fs.writeFileSync(path.join(뿌리, 'docs', '참고카드', 'README.md'), '# 참고 카드\n');
    fs.writeFileSync(path.join(뿌리, '남.txt'), 'base\n');
    fs.writeFileSync(path.join(뿌리, '결정.md'), 'a\n');
    git('init', '-q', '-b', 'master');
    git('config', 'user.name', 'test');
    git('config', 'user.email', 'test@example.com');
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    const 처음 = git('rev-parse', 'HEAD').trim();

    fs.appendFileSync(path.join(뿌리, '남.txt'), 'peer staged\n');
    git('add', '남.txt');
    fs.appendFileSync(path.join(뿌리, '결정.md'), 'peer unstaged\n');
    fs.writeFileSync(path.join(뿌리, '남의새파일.txt'), 'x\n');
    fs.writeFileSync(path.join(뿌리, 'docs', '참고카드', '카드', '2026-10-17_시험.md'), 카드글({ 제목: '시험', 대상: 'WORLD 앱', 언제: '지금' }));
    fs.appendFileSync(path.join(뿌리, 'docs', '참고카드', 'README.md'), '목록\n');

    const 결과 = JSON.parse(execFileSync('node', [path.join(뿌리, 'tools', '참고카드_커밋.js'), '--커밋', '--json'], { cwd: 뿌리, encoding: 'utf8' }));
    assert.strictEqual(결과.결과, '커밋함');
    assert.deepStrictEqual(결과.파일.sort(), ['docs/참고카드/README.md', 'docs/참고카드/카드/2026-10-17_시험.md']);
    assert.strictEqual(git('rev-parse', 'HEAD~1').trim(), 처음, '부모는 처음 HEAD');
    assert.deepStrictEqual(git('show', '--name-only', '--format=', 'HEAD').trim().split('\n').sort(), 결과.파일.sort(), '커밋에는 카드 폴더만');
    assert.match(git('log', '-1', '--format=%B'), /Co-Authored-By: Claude/);
    assert.strictEqual(git('diff', '--cached', '--name-only').trim(), '남.txt', '남이 스테이징한 것만 그대로 스테이징');
    assert.strictEqual(git('status', '--porcelain=v1', '--', 'docs/참고카드').trim(), '', '카드 경로는 공용 인덱스·작업본 모두 새 HEAD와 같다');
    assert.match(git('status', '--porcelain=v1', '--', '결정.md'), /^ M 결정\.md/, '남의 미커밋 수정은 작업본에 그대로');
    assert.ok(fs.existsSync(path.join(뿌리, '남의새파일.txt')));

    const 다시 = JSON.parse(execFileSync('node', [path.join(뿌리, 'tools', '참고카드_커밋.js'), '--커밋', '--json'], { cwd: 뿌리, encoding: 'utf8' }));
    assert.strictEqual(다시.결과, '커밋할 것 없음');
  } finally {
    fs.rmSync(뿌리, { recursive: true, force: true });
  }
});

test('카드 커밋: 꼬리 없는 작업본(HEAD가 origin/master의 조상)에서는 로컬에 쌓지 않고 바로올리기로 카드만 커밋·push한다', () => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cards-push-test-'));
  const 작업본 = path.join(뿌리, '공용'), 원격 = path.join(뿌리, 'origin.git');
  const git = (...args) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: 작업본, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  try {
    fs.mkdirSync(path.join(작업본, 'tools'), { recursive: true });
    for (const f of ['참고카드_커밋.js', '참고카드_목록.js', 'git잠금.js', '바로올리기.js', '내커밋.js', '공개검사.js', 'git-storage-check.cjs', 'git-storage-policy.json']) {
      fs.copyFileSync(path.join(REPO, 'tools', f), path.join(작업본, 'tools', f));
      fs.mkdirSync(path.join(작업본, 'tools', 'lib'), { recursive: true });
      for (const helper of ['git-commit-core.cjs', 'git-commit-plan.cjs', 'git-publish-core.cjs', '올림장부.cjs', '문서상한.js', 'backup-primitives.cjs', '비코드푸시.cjs']) fs.copyFileSync(path.join(REPO, 'tools', 'lib', helper), path.join(작업본, 'tools', 'lib', helper));
    }
    fs.mkdirSync(path.join(작업본, 'docs', '참고카드', '카드'), { recursive: true });
    fs.writeFileSync(path.join(작업본, 'docs', '참고카드', 'README.md'), '# 참고 카드\n');
    fs.writeFileSync(path.join(작업본, '남.txt'), 'base\n');
    git('init', '-q', '-b', 'master');
    git('config', 'user.name', 'test');
    git('config', 'user.email', 'test@example.com');
    git('config', 'core.autocrlf', 'false');
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'master', 원격], { stdio: 'pipe' });
    git('remote', 'add', 'origin', 원격);
    git('push', '-q', 'origin', 'master');
    git('fetch', '-q', 'origin');
    const 처음 = git('rev-parse', 'HEAD').trim();

    fs.appendFileSync(path.join(작업본, '남.txt'), 'peer unstaged\n');
    fs.writeFileSync(path.join(작업본, 'docs', '참고카드', '카드', '2026-10-20_시험.md'), 카드글({ 제목: '시험', 대상: 'WORLD 앱', 언제: '지금' }));
    fs.appendFileSync(path.join(작업본, 'docs', '참고카드', 'README.md'), '목록\n');

    const 결과 = JSON.parse(execFileSync('node', [path.join(작업본, 'tools', '참고카드_커밋.js'), '--커밋', '--json'], { cwd: 작업본, encoding: 'utf8' }));
    assert.strictEqual(결과.결과, '커밋함', JSON.stringify(결과));
    assert.strictEqual(결과.올림, true);
    assert.deepStrictEqual(결과.파일.sort(), ['docs/참고카드/README.md', 'docs/참고카드/카드/2026-10-20_시험.md']);
    const 원격머리 = execFileSync('git', ['--git-dir', 원격, 'rev-parse', 'master'], { encoding: 'utf8' }).trim();
    assert.strictEqual(원격머리, 결과.커밋, 'origin에 올라갔다');
    assert.strictEqual(execFileSync('git', ['--git-dir', 원격, 'rev-parse', `${원격머리}~1`], { encoding: 'utf8' }).trim(), 처음, '부모는 처음 origin 머리');
    assert.deepStrictEqual(execFileSync('git', ['-c', 'core.quotepath=false', '--git-dir', 원격, 'show', '--name-only', '--format=', 원격머리], { encoding: 'utf8' }).trim().split('\n').sort(), 결과.파일.sort(), '카드 폴더만');
    assert.match(execFileSync('git', ['--git-dir', 원격, 'log', '-1', '--format=%B', 원격머리], { encoding: 'utf8' }), /Co-Authored-By: Claude/);
    assert.strictEqual(git('rev-parse', 'HEAD').trim(), 결과.커밋, '작업본은 올린 커밋으로 따라갔다(꼬리 없음)');
    assert.strictEqual(git('status', '--porcelain=v1', '--', 'docs/참고카드').trim(), '', '카드 경로는 새 HEAD와 같다');
    assert.match(git('status', '--porcelain=v1', '--', '남.txt'), /^ M 남\.txt/, '남의 미커밋 수정은 그대로');

    const 다시 = JSON.parse(execFileSync('node', [path.join(작업본, 'tools', '참고카드_커밋.js'), '--커밋', '--json'], { cwd: 작업본, encoding: 'utf8' }));
    assert.strictEqual(다시.결과, '커밋할 것 없음');
  } finally {
    fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('카드 커밋: 예약 작업이 도는 운영 사본(분리된 HEAD 워크트리, origin/master의 조상)에서도 바로올리기로 카드만 올리고 따라간다', () => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cards-ops-test-'));
  const 공용 = path.join(뿌리, '공용'), 운영 = path.join(뿌리, '운영'), 원격 = path.join(뿌리, 'origin.git');
  const git = (곳, ...args) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: 곳, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  try {
    fs.mkdirSync(path.join(공용, 'tools', 'lib'), { recursive: true });
    for (const f of ['참고카드_커밋.js', '참고카드_목록.js', 'git잠금.js', '바로올리기.js', '내커밋.js', '공개검사.js', 'git-storage-check.cjs', 'git-storage-policy.json', '운영사본.js']) {
      fs.copyFileSync(path.join(REPO, 'tools', f), path.join(공용, 'tools', f));
      fs.mkdirSync(path.join(공용, 'tools', 'lib'), { recursive: true });
      for (const helper of ['git-commit-core.cjs', 'git-commit-plan.cjs', 'git-publish-core.cjs', '올림장부.cjs', '문서상한.js', 'backup-primitives.cjs', '비코드푸시.cjs']) fs.copyFileSync(path.join(REPO, 'tools', 'lib', helper), path.join(공용, 'tools', 'lib', helper));
    }
    for (const f of ['장부올리기.js', '공용작업본.js']) fs.copyFileSync(path.join(REPO, 'tools', 'lib', f), path.join(공용, 'tools', 'lib', f));
    fs.mkdirSync(path.join(공용, 'docs', '참고카드', '카드'), { recursive: true });
    fs.writeFileSync(path.join(공용, 'docs', '참고카드', 'README.md'), '# 참고 카드\n');
    git(공용, 'init', '-q', '-b', 'master');
    git(공용, 'config', 'user.name', 'test');
    git(공용, 'config', 'user.email', 'test@example.com');
    git(공용, 'config', 'core.autocrlf', 'false');
    git(공용, 'add', '-A');
    git(공용, 'commit', '-q', '-m', 'base');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'master', 원격], { stdio: 'pipe' });
    git(공용, 'remote', 'add', 'origin', 원격);
    git(공용, 'push', '-q', 'origin', 'master');
    git(공용, 'fetch', '-q', 'origin');
    git(공용, 'worktree', 'add', '-q', '--detach', 운영, 'origin/master');

    fs.mkdirSync(path.join(운영, 'docs', '참고카드', '카드'), { recursive: true });   // 빈 폴더는 git에 없다
    fs.writeFileSync(path.join(운영, 'docs', '참고카드', '카드', '2026-10-22_운영.md'), 카드글({ 제목: '운영 사본에서 쓴 카드', 대상: 'WORLD 앱', 언제: '지금' }));
    const 결과 = JSON.parse(execFileSync('node', [path.join(운영, 'tools', '참고카드_커밋.js'), '--커밋', '--json'], { cwd: 운영, encoding: 'utf8' }));
    assert.strictEqual(결과.결과, '커밋함', JSON.stringify(결과));
    assert.strictEqual(결과.올림, true);
    assert.deepStrictEqual(결과.파일, ['docs/참고카드/카드/2026-10-22_운영.md']);
    assert.strictEqual(execFileSync('git', ['--git-dir', 원격, 'rev-parse', 'master'], { encoding: 'utf8' }).trim(), 결과.커밋, 'origin에 올라갔다');
    assert.strictEqual(git(운영, 'rev-parse', 'HEAD').trim(), 결과.커밋, '운영 사본은 올린 커밋으로 따라갔다');
    assert.strictEqual(git(운영, 'rev-parse', '--abbrev-ref', 'HEAD').trim(), 'HEAD', '여전히 분리된 HEAD');
    assert.strictEqual(git(운영, 'status', '--porcelain=v1').trim(), '');
  } finally {
    fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('카드 커밋: 운영 사본에서는 올리기 전에 적고, 올린 뒤에는 그때의 목록을 건네 그사이 다시 적힌 항목이 남게 한다', () => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cards-left-test-'));
  const git = (...args) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: 뿌리, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  try {
    fs.mkdirSync(path.join(뿌리, 'tools'));
    for (const f of ['참고카드_커밋.js', '참고카드_목록.js', 'git잠금.js']) fs.copyFileSync(path.join(REPO, 'tools', f), path.join(뿌리, 'tools', f));
    // 목록과 올리기만 흉내 낸다(부른 차례와 건넨 값을 본다)
    fs.writeFileSync(path.join(뿌리, 'tools', '운영사본.js'), `module.exports = { 운영사본인가: () => true, 남은장부적기: (경로들, 결과, 상태폴더, 앞) => {
      require('fs').appendFileSync(process.env.SYNK_TEST_CALLS, JSON.stringify([경로들, 결과.결과, 앞 || null]) + require('os').EOL);
      return { 적힌: 결과.결과 };
    } };`);
    fs.writeFileSync(path.join(뿌리, 'tools', '바로올리기.js'), "console.log(JSON.stringify({ 결과: process.env.SYNK_TEST_RESULT, 머리: 'abc', 이유: 'x', 수: [] }));");
    fs.mkdirSync(path.join(뿌리, 'docs', '참고카드', '카드'), { recursive: true });
    fs.writeFileSync(path.join(뿌리, 'docs', '참고카드', 'README.md'), '# 참고 카드\n');
    git('init', '-q', '-b', 'master');
    git('config', 'user.name', 'test');
    git('config', 'user.email', 'test@example.com');
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    git('update-ref', 'refs/remotes/origin/master', 'HEAD');
    git('checkout', '-q', '--detach');
    const 카드 = 'docs/참고카드/카드/2026-11-26_시험.md', 부름 = path.join(뿌리, '부름.jsonl');
    fs.mkdirSync(path.join(뿌리, 'docs', '참고카드', '카드'), { recursive: true });   // 빈 폴더는 git에 없다
    fs.writeFileSync(path.join(뿌리, 카드), 카드글({ 제목: '시험', 대상: 'WORLD 앱', 언제: '지금' }));
    for (const [값, 결과] of [['올림', '커밋함'], ['올릴 것 없음', '커밋할 것 없음']]) {
      fs.rmSync(부름, { force: true });
      const r = JSON.parse(execFileSync('node', [path.join(뿌리, 'tools', '참고카드_커밋.js'), '--커밋', '--json'],
        { cwd: 뿌리, encoding: 'utf8', env: { ...process.env, SYNK_TEST_CALLS: 부름, SYNK_TEST_RESULT: 값 } }));
      assert.strictEqual(r.결과, 결과, JSON.stringify(r));
      assert.deepStrictEqual(fs.readFileSync(부름, 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l)),
        [[[카드], '올리는 중', null], [[카드], 값, { 적힌: '올리는 중' }]]);
    }
  } finally {
    fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 });
  }
});
