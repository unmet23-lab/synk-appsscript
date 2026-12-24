'use strict';
/* 되돌리기(tools/되돌리기.js) 시험. 임시 저장소로만 돌고, 실제 synk.im · Apps Script · Cloud Run에는 닿지 않는다. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { 나간판들, 홈페이지준비, 공개인자, 웹앱버전, 앞버전고르기, 되돌린커밋, main } = require('../tools/되돌리기.js');
const { git도구 } = require('../tools/공개.js')._시험;
const { checkCandidate } = require('../tools/lib/사이트방문범위.js'); // 공개 도구가 올리기 전에 방문 등록표를 보는 규칙

function git(cwd, ...인자) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', ...인자], { cwd, encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, `git ${인자.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}
function 저장소(t) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-rollback-test-')), root = path.join(폴더, 'work');
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  git(폴더, 'init', '-q', '-b', 'main', root);
  for (const [k, v] of [['user.name', 't'], ['user.email', 't@example.com'], ['core.autocrlf', 'false'], ['maintenance.auto', 'false'], ['gc.auto', '0'], ['commit.gpgsign', 'false']]) git(root, 'config', k, v);
  const 커밋 = (말, 파일들 = {}) => {
    for (const [p, 글] of Object.entries(파일들)) {
      const f = path.join(root, p);
      if (글 === null) { fs.rmSync(f); continue; }
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, 글);
    }
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '--allow-empty', '-m', 말);
    return git(root, 'rev-parse', 'HEAD');
  };
  const 준비 = (나간, 옵션 = {}) => 홈페이지준비({ g: git도구(path.join(root, '.git')), 나간: new Set(나간), 가지: 'refs/heads/main', 둘곳: path.join(폴더, 'out'), ...옵션 });
  return { root, 커밋, 준비 };
}
const 꺼낸 = (r, p) => fs.readFileSync(path.join(r.폴더, p), 'utf8');
const 등록 = (measured, 지난 = [], excluded = []) => `${JSON.stringify({ version: 1, measured, excluded, retiredMeasured: 지난.map((p) => ({ path: p, until: '2026-11-30T07:50:51.000Z' })) }, null, 2)}\n`;
const 맵 = (...길들) => `<?xml version="1.0"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${길들.map((p) => `  <url><loc>https://synk.im${p}</loc></url>\n`).join('')}</urlset>\n`;
const 재는쪽 = (글) => `<!doctype html><title>${글}</title><script type="module" src="/assets/v10/visit-count.js"></script>\n`;

test('홈페이지: 화면을 바꾼 가장 새 공개를 골라 그 전에 나가 있던 판을 꺼내고, 새로 올린 파일은 남긴다', (t) => {
  const { 커밋, 준비 } = 저장소(t);
  const 옛 = 커밋('처음', { 'index.html': '옛 홈\n', 'shift/old.html': '지워질 쪽\n', 'keep.html': '그대로\n', 'site-visit-scope.json': 등록(['/', '/shift/old.html'], ['/gone/']) });
  const 나쁜 = 커밋('홈을 바꾼다', { 'index.html': '새 홈\n', 'shift/old.html': null, 'level/index.html': '새 쪽\n', 'assets/new.webp': '그림', 'site-visit-scope.json': 등록(['/', '/level/'], ['/gone/', '/shift/old.html']) });
  커밋('배포 점검 기준 그림', { '.github/site-check/base.json': '{}\n' });
  const 끝 = 커밋('Pages 다시 걸기');
  const r = 준비([옛, 나쁜, 끝]);
  assert.deepEqual([r.커밋, r.앞, r.뒤, r.함께, r.따로], [나쁜, 옛, 나쁜, [], []]);
  // 새 그림을 지우면 방금 쪽을 연 손님의 화면이 깨진다
  assert.deepEqual([r.올릴, r.지울, r.남길], [['index.html', 'shift/old.html', 'site-visit-scope.json'], [], ['assets/new.webp', 'level/index.html']]);
  assert.deepEqual([꺼낸(r, 'index.html'), 꺼낸(r, 'shift/old.html')], ['옛 홈\n', '지워질 쪽\n']);
  assert.ok(!fs.existsSync(path.join(r.폴더, 'keep.html')), '그 공개가 안 바꾼 파일은 건드리지 않는다');
  // 남는 새 쪽은 계속 재고, 되살아난 쪽은 「지난 쪽」에서 재는 쪽으로 돌아온다. 전부터 지난 쪽이던 것은 그대로 둔다
  const 표 = JSON.parse(꺼낸(r, 'site-visit-scope.json'));
  assert.deepEqual([표.measured, 표.retiredMeasured], [['/', '/level/', '/shift/old.html'], [{ path: '/gone/', until: '2026-11-30T07:50:51.000Z' }]]);
  // 기준은 준비할 때의 맨 끝 공개다. 그 뒤에 다른 사람이 같은 파일을 고쳤으면 공개 도구가 그 고침을 남기거나 멈춘다
  assert.deepEqual(공개인자(r), ['올리기', '--원본', r.폴더.replace(/\\/g, '/'), '.', '--기준', 끝.slice(0, 10), '--되돌림풀기', 나쁜.slice(0, 10), '--검수없이', `되돌림: ${나쁜.slice(0, 10)} 전에 손님에게 나가 있던 판 ${옛.slice(0, 10)}`]);
  assert.equal(공개인자({ ...r, 함께: [끝] }).at(-3), 나쁜.slice(0, 10), '함께 돌아가는 공개가 되돌림이어도 대신 풀지 않는다. 공개 도구가 묻는다');

  // 새 쪽까지 내리면 그 주소의 방문 기록이 남도록 등록표의 「지난 쪽」으로 옮긴다
  const 모두 = 준비([옛, 나쁜, 끝], { 새파일도: true, 지금: new Date('2026-12-24T00:00:00.000Z') });
  assert.deepEqual([모두.올릴, 모두.지울, 모두.남길], [['index.html', 'shift/old.html', 'site-visit-scope.json'], ['assets/new.webp', 'level/index.html'], []]);
  const 새표 = JSON.parse(꺼낸(모두, 'site-visit-scope.json'));
  assert.deepEqual([새표.measured, 새표.retiredMeasured.map((x) => x.path)], [['/', '/shift/old.html'], ['/gone/', '/level/']]);
  assert.equal(새표.retiredMeasured[1].until, '2026-12-24T00:00:00.000Z');
  assert.ok(공개인자(모두).join(' ').includes('--지움 assets/new.webp --지움 level/index.html'));
  assert.notEqual(r.폴더, 모두.폴더, '두 세션이 같은 공개를 함께 준비해도 서로의 파일을 덮지 않는다');
});

test('홈페이지: 바로 앞 커밋이 아니라 손님에게 실제로 나갔던 판으로 돌아간다', (t) => {
  const { 커밋, 준비 } = 저장소(t);
  const 나갔던 = 커밋('처음', { 'index.html': '1\n', 'a.css': '1\n' });
  const 밀린 = 커밋('곧바로 새것에 밀려 나가지 않은 공개', { 'index.html': '2\n' });
  const 상관없는 = 커밋('다른 쪽', { 'other.html': '1\n' });
  const 나쁜 = 커밋('홈을 또 바꾼다', { 'index.html': '3\n', 'a.css': '2\n' });
  // 2는 손님이 본 적이 없다. 같은 파일을 고쳐 따로 뗄 수 없으므로 함께 돌아간다. 상관없는 공개는 그대로 둔다
  const r = 준비([나갔던, 나쁜]);
  assert.deepEqual([r.커밋, r.앞, r.함께, r.따로], [나쁜, 나갔던, [밀린], [상관없는]]);
  assert.deepEqual([r.올릴, 꺼낸(r, 'index.html'), 꺼낸(r, 'a.css')], [['a.css', 'index.html'], '1\n', '1\n']);
  // 상관없는 공개를 고르면 그 공개만 돌아간다
  const 다른 = 준비([나갔던, 나쁜], { 커밋: 상관없는, 새파일도: true });
  assert.deepEqual([다른.앞, 다른.뒤, 다른.올릴, 다른.지울, 다른.따로], [나갔던, 나쁜, [], ['other.html'], [나쁜, 밀린]]);
  // 아직 짓는 중이면 지금 가지의 끝까지로 본다
  assert.equal(준비([나갔던]).뒤, 나쁜);
  assert.throws(() => 준비([나쁜]), /앞서 손님에게 나간 판을 못 찾았다/);
  assert.throws(() => 준비([나갔던, 나쁜], { 커밋: '0'.repeat(40) }), /최근 올린 공개가 아니다/);
});

test('홈페이지: 여럿이 나눠 쓰는 등록표와 사이트맵은 되돌리는 공개의 줄만 돌린다', (t) => {
  const { root, 커밋, 준비 } = 저장소(t);
  const 옛 = 커밋('처음', { 'index.html': 재는쪽(1), 'a/index.html': 재는쪽(1), 'assets/v10/visit-count.js': '1\n', 'site-visit-scope.json': 등록(['/', '/a/']), 'sitemap.xml': 맵('/', '/a/').replaceAll('\n', '\r\n') }); // 줄 끝 표기만 바뀐 것은 바뀐 줄로 치지 않는다
  const 남 = 커밋('남의 새 쪽', { 'b/index.html': 재는쪽(1), 'site-visit-scope.json': 등록(['/', '/a/', '/b/']), 'sitemap.xml': 맵('/', '/a/', '/b/') });
  const 나쁜 = 커밋('a를 없애고 c를 만든다', { 'a/index.html': null, 'c/index.html': 재는쪽(1), 'site-visit-scope.json': 등록(['/', '/b/', '/c/'], ['/a/']), 'sitemap.xml': 맵('/', '/b/', '/c/') });
  const r = 준비([옛, 나쁜], { 새파일도: true });
  assert.deepEqual([r.함께, r.따로], [[], [남]], '같은 등록표를 고쳤다고 이어진 공개로 보지 않는다');
  assert.deepEqual([r.올릴, r.지울], [['a/index.html', 'site-visit-scope.json', 'sitemap.xml'], ['c/index.html']]);
  const 표 = JSON.parse(꺼낸(r, 'site-visit-scope.json'));
  assert.deepEqual([표.measured, 표.retiredMeasured.map((x) => x.path)], [['/', '/b/', '/a/'], ['/c/']]);
  assert.equal(꺼낸(r, 'sitemap.xml'), 맵('/', '/b/', '/a/'));
  // 새 쪽을 내리든 남기든, 되돌린 모습이 공개 도구의 등록표 규칙을 지킨다
  for (const 판 of [r, 준비([옛, 나쁜])]) {
    const 나가있는 = (p) => { const x = spawnSync('git', ['cat-file', 'blob', `${나쁜}:${p}`], { cwd: root, encoding: 'utf8', windowsHide: true }); return x.status === 0 ? x.stdout : null; };
    const 되돌린 = (p) => (판.지울.includes(p) ? null : 판.올릴.includes(p) ? 꺼낸(판, p) : 나가있는(p));
    const 흠 = checkCandidate({ changed: new Map([...판.올릴, ...판.지울].map((p) => [p, { 후: 되돌린(p) !== null }])), read: 되돌린, previous: 나가있는 });
    assert.deepEqual(흠.map((x) => x.이유), []);
  }
});

test('홈페이지: 나쁜 공개 뒤에 다른 공개가 더 나갔으면 그 고침을 남긴다', (t) => {
  const { root, 커밋, 준비 } = 저장소(t);
  const 옛 = 커밋('처음', { 'index.html': '홈 1\n', 'a.css': '1\n', 'b.css': '1\n', 'site-visit-scope.json': 등록(['/']), 'sitemap.xml': 맵('/') });
  const 나쁜 = 커밋('n을 연다', { 'index.html': '홈 2\n', 'a.css': '2\n', 'b.css': '2\n', 'n/index.html': '쪽\n', 'n/app.js': '1\n', 'n/old.js': '1\n', 'site-visit-scope.json': 등록(['/', '/n/']), 'sitemap.xml': 맵('/', '/n/') });
  const 뒤 = 커밋('m을 열고 n의 스크립트를 고친다', { 'm/index.html': '쪽\n', 'n/app.js': '2\n', 'n/old.js': null, 'b.css': null, 'site-visit-scope.json': 등록(['/', '/n/', '/m/']), 'sitemap.xml': 맵('/', '/n/', '/m/') });
  const r = 준비([옛, 나쁜, 뒤], { 커밋: 나쁜, 새파일도: true });
  // 뒤의 공개가 지운 b.css는 되살리지 않고, 뒤의 공개가 다시 고친 n/app.js는 내리지 않는다
  assert.deepEqual([r.뒤, r.기준, r.올릴, r.지울, r.남길], [나쁜, 뒤, ['a.css', 'index.html', 'site-visit-scope.json', 'sitemap.xml'], ['n/index.html'], ['n/app.js']]);
  assert.deepEqual([JSON.parse(꺼낸(r, 'site-visit-scope.json')).measured, 꺼낸(r, 'sitemap.xml')], [['/', '/m/'], 맵('/', '/m/')]);
  // 뒤의 공개가 되돌릴 줄을 또 고쳤으면 어느 쪽이 맞는지 알 수 없다. 먼저 되돌릴 공개를 알리고 멈춘다
  const 또 = 커밋('홈을 또 고친다', { 'index.html': '홈 2\n덧붙임\n' });
  assert.throws(() => 준비([옛, 나쁜, 뒤, 또], { 커밋: 나쁜 }), (e) => /같은 줄을 다시 고쳐서.*index\.html/.test(e.message) && e.message.includes(`${또.slice(0, 10)} 홈을 또 고친다`) && !e.message.includes(뒤.slice(0, 10)));
  // 이미 앞 판으로 돌아가 있는 파일은 다시 올리지 않는다
  커밋('손으로 되돌렸다', { 'index.html': '홈 1\n', 'a.css': '1\n', 'site-visit-scope.json': 등록(['/', '/m/']), 'sitemap.xml': 맵('/', '/m/'), 'n/index.html': null, 'n/app.js': null });
  const 다됨 = 준비([옛, 나쁜, 뒤, 또], { 커밋: 나쁜 });
  assert.deepEqual([다됨.올릴, 다됨.지울, 다됨.남길], [[], [], []]);
  assert.equal(git(root, 'status', '--porcelain'), '');
});

test('홈페이지: 되돌릴 쪽을 뒤의 공개도 고쳤으면 합쳐서 내고, 그 쪽이 부르는데 뒤의 공개가 지운 그림도 되살린다', (t) => {
  const { 커밋, 준비 } = 저장소(t);
  const 쪽 = (위, 아래) => `<h1>${위}</h1>\n${'<p>글</p>\n'.repeat(8)}<footer>${아래}</footer>\n`;
  const 옛 = 커밋('처음', { 'a.html': 쪽('<img src="img/x.webp">', '1'), 'img/x.webp': '그림', 'img/y.webp': Buffer.from([1, 0, 1]) });
  const 나쁜 = 커밋('a를 바꾼다', { 'a.html': 쪽('<img src="img/new.webp">', '1'), 'img/new.webp': '그림', 'img/y.webp': Buffer.from([1, 0, 2]) });
  const 뒤 = 커밋('a의 아래를 고치고 안 쓰는 그림을 치운다', { 'a.html': 쪽('<img src="img/new.webp">', '2'), 'img/x.webp': null, 'img/y.webp': Buffer.from([1, 0, 3]) });
  const r = 준비([옛, 나쁜, 뒤], { 커밋: 나쁜, 새파일도: true });
  // 기준은 늘 지금 판이다. 앞 판을 기준으로 주면 공개 도구가 되살릴 그림을 「바꾸지 않은 파일」로 보고 넘긴다. 뒤의 공개가 통째로 바꾼 그림은 그대로 둔다
  assert.deepEqual([r.기준, r.올릴, r.되살린, r.지울], [뒤, ['a.html', 'img/x.webp'], ['img/x.webp'], ['img/new.webp']]);
  assert.equal(꺼낸(r, 'a.html'), 쪽('<img src="img/x.webp">', '2'));
});

test('홈페이지: 등록표와 사이트맵의 같은 주소를 뒤의 공개가 다시 고쳤으면 그 줄은 그대로 둔다', (t) => {
  const { 커밋, 준비 } = 저장소(t);
  const 날 = (글, 길, d) => 글.replace(`<loc>https://synk.im${길}</loc>`, `<loc>https://synk.im${길}</loc><lastmod>${d}</lastmod>`);
  const 처음맵 = 맵('/', '/a/', '/b/');
  const 옛 = 커밋('처음', { 'a/index.html': '1\n', 'b/index.html': '1\n', 'sitemap.xml': 처음맵 });
  const 가운데 = 커밋('a와 b의 날짜', { 'x.css': '1\n', 'sitemap.xml': 날(날(처음맵, '/a/', '12-01'), '/b/', '12-01') });
  const 끝맵 = 날(날(처음맵, '/a/', '12-02'), '/b/', '12-01');
  const 끝 = 커밋('a의 날짜를 또', { 'y.css': '1\n', 'sitemap.xml': 끝맵 });
  const r = 준비([옛, 끝], { 커밋: 가운데 });
  assert.deepEqual([r.따로, r.올릴, 꺼낸(r, 'sitemap.xml')], [[끝], ['sitemap.xml'], 날(처음맵, '/a/', '12-02')]);
});

test('홈페이지: 등록표에서 뒤의 공개가 다시 정한 주소는 그대로 두고, 나머지만 그 전으로 돌린다', (t) => {
  const { 커밋, 준비 } = 저장소(t);
  const 옛 = 커밋('처음', { 'index.html': '홈\n', 'b/index.html': '1\n', 'site-visit-scope.json': 등록(['/', '/b/']) });
  const 가운데 = 커밋('a를 열고 b를 그만 잰다', { 'a/index.html': '1\n', 'site-visit-scope.json': 등록(['/', '/a/'], ['/b/'], ['/b/']) });
  const 끝 = 커밋('a도 그만 잰다', { 'site-visit-scope.json': 등록(['/'], ['/b/', '/a/'], ['/b/', '/a/']) });
  const r = 준비([옛, 끝], { 커밋: 가운데 }), 표 = JSON.parse(꺼낸(r, 'site-visit-scope.json'));
  assert.deepEqual([r.따로, r.남길, 표.measured, 표.excluded, 표.retiredMeasured.map((x) => x.path)], [[끝], ['a/index.html'], ['/', '/b/'], ['/a/'], ['/a/']]);
});

test('홈페이지: 되돌린 화면이 부르는데 다른 공개가 지운 파일은 함께 되살린다', (t) => {
  const { 커밋, 준비 } = 저장소(t);
  const 옛 = 커밋('처음', { 'shop/index.html': '<link rel="stylesheet" href="/assets/shop.css?v=1"><script type="module" src="./js/%EC%98%9B.js"></script><a href="/gone/">글</a><img src="img/other.webp">\n',
    'shop/js/옛.js': "import './part.js'; fetch('data/list.json');\n", 'shop/js/part.js': '1\n', 'shop/data/list.json': '[]\n', 'assets/shop.css': 'a{background:url("../img/bg.webp")}\n', 'img/bg.webp': '그림', 'img/other.webp': '그림', 'gone/index.html': '쪽\n' });
  const 치움 = 커밋('안 쓰는 파일을 치운다', { 'shop/js/옛.js': null, 'shop/js/part.js': null, 'shop/data/list.json': null, 'assets/shop.css': null, 'img/bg.webp': null, 'img/other.webp': null, 'gone/index.html': null });
  const 나쁜 = 커밋('가게를 새로', { 'shop/index.html': '새 가게\n' });
  const r = 준비([옛, 나쁜]);
  assert.deepEqual([r.커밋, r.따로], [나쁜, [치움]]);
  assert.deepEqual(r.올릴, ['assets/shop.css', 'img/bg.webp', 'shop/data/list.json', 'shop/index.html', 'shop/js/part.js', 'shop/js/옛.js'].sort());
  assert.equal(r.되살린.length, 5, '지운 쪽과, 쪽의 폴더에 없던 같은 이름의 뿌리 그림은 되살리지 않는다');
});

test('홈페이지: 그대로 남아 있는 스타일을 거쳐 부르던 그림도, 다른 공개가 지웠으면 되살린다', (t) => {
  const { 커밋, 준비 } = 저장소(t);
  const 옛 = 커밋('처음', { 'index.html': '<link rel="stylesheet" href="theme.css">\n', 'theme.css': '@import "deep/more.css";\n', 'deep/more.css': 'body{background:url(bg.webp)}\n', 'deep/bg.webp': '그림', 'deep/unused.webp': '그림' });
  const 나쁜 = 커밋('스타일을 떼어 낸다', { 'index.html': '맨 글\n' });
  const 뒤 = 커밋('안 쓰는 그림을 치운다', { 'deep/bg.webp': null, 'deep/unused.webp': null });
  const r = 준비([옛, 나쁜, 뒤], { 커밋: 나쁜 });
  assert.deepEqual([r.올릴, r.되살린], [['deep/bg.webp', 'index.html'], ['deep/bg.webp']]);
});

test('홈페이지: 내리려는 새 파일의 이름이 남는 글에 보이면, 주소가 어떻게 풀리는지 따지지 않고 남긴다', (t) => {
  const { 커밋, 준비 } = 저장소(t);
  const 옛 = 커밋('처음', { 'index.html': '1\n', 'shop/index.html': '1\n', 'draw.js': "img.src = 'img/chart.webp';\n" });
  const 나쁜 = 커밋('그림을 더한다', { 'index.html': '2\n', 'img/banner.webp': '그림', 'img/새 그림+.webp': '그림', 'img/alone.webp': '그림', 'shop/img/chart.webp': '그림' });
  const 뒤 = 커밋('가게가 그 그림을 쓴다', { 'shop/index.html': `<base href="/"><img src="img/banner.webp"><img src="img/${encodeURI('새 그림+.webp')}"><script src="/draw.js"></script>\n` });
  const r = 준비([옛, 나쁜, 뒤], { 커밋: 나쁜, 새파일도: true });
  assert.deepEqual([r.지울, r.남길], [['img/alone.webp'], ['img/banner.webp', 'img/새 그림+.webp', 'shop/img/chart.webp']], '전부터 있던 스크립트에 적힌 이름도 본다');
});

test('홈페이지: 내리려는 새 파일을 그 뒤의 공개가 쓰기 시작했으면 남긴다', (t) => {
  const { 커밋, 준비 } = 저장소(t);
  const 옛 = 커밋('처음', { 'index.html': '1\n', 'm.html': '1\n' });
  const 나쁜 = 커밋('n을 연다', { 'index.html': '<a href="n/index.html">n</a><img src="img/bad.webp">\n', 'n/index.html': '쪽\n', 'img/new.webp': '그림', 'img/bad.webp': '그림', 'js/part.js': "import './deep.js';\n", 'js/deep.js': '1\n' });
  const 뒤 = 커밋('m이 새 그림을 쓴다', { 'm.html': '<img src="/img/new.webp"><script type="module" src="js/part.js"></script>\n' });
  const r = 준비([옛, 나쁜, 뒤], { 커밋: 나쁜, 새파일도: true });
  assert.deepEqual([r.올릴, r.지울, r.남길], [['index.html'], ['img/bad.webp', 'n/index.html'], ['img/new.webp', 'js/deep.js', 'js/part.js']]);
});

test('홈페이지: 등록표와 사이트맵에서, 다른 공개가 다시 정한 주소와 이미 없는 쪽의 주소를 건드리지 않는다', (t) => {
  const { 커밋, 준비 } = 저장소(t);
  const 옛 = 커밋('처음', { 'index.html': '1\n', 'a/index.html': '1\n', 'gone/index.html': '1\n', 'site-visit-scope.json': 등록(['/'], [], ['/a/']), 'sitemap.xml': 맵('/', '/gone/') });
  커밋('a를 잰다', { 'index.html': '2\n', 'site-visit-scope.json': 등록(['/', '/a/']) });
  const 나쁜 = 커밋('a를 그만 재고 사이트맵에서 gone을 뺀다', { 'index.html': '3\n', 'site-visit-scope.json': 등록(['/'], ['/a/'], ['/a/']), 'sitemap.xml': 맵('/') });
  const 남 = 커밋('a를 다시 재고 gone을 지운다', { 'site-visit-scope.json': 등록(['/', '/a/']), 'gone/index.html': null });
  // 함께 돌아가는 두 공개 가운데 더 오래된 것이 적은 값이, 남이 다시 정한 지금 값과 우연히 같다
  const r = 준비([옛, 남], { 커밋: 나쁜 });
  assert.deepEqual([r.함께.length, r.따로, r.올릴], [1, [남], ['index.html']]);
});

test('홈페이지: 등록표나 사이트맵을 통째로 지운 공개를 되돌리면 앞 판의 파일이 그대로 돌아온다', (t) => {
  const { 커밋, 준비 } = 저장소(t);
  const 옛 = 커밋('처음', { 'index.html': '1\n', 'sitemap.xml': 맵('/') });
  const 나쁜 = 커밋('사이트맵을 잘못 지운다', { 'index.html': '2\n', 'sitemap.xml': null, 'site-visit-scope.json': 등록(['/']) });
  const r = 준비([옛, 나쁜]);
  assert.deepEqual([r.올릴, 꺼낸(r, 'sitemap.xml'), r.남길], [['index.html', 'sitemap.xml'], 맵('/'), ['site-visit-scope.json']]);
});

test('홈페이지: PC 앱 새 판과 유학 앱 묶음은 되돌리지 않고, 까닭과 고를 수 있는 다른 공개를 말한다', (t) => {
  const { 커밋, 준비 } = 저장소(t);
  const 처음 = 커밋('처음', { 'index.html': 'a\n', 'path/app/app.mjs': '1\n' });
  const 홈 = 커밋('홈을 바꾼다', { 'index.html': 'b\n' });
  const 유학 = 커밋('유학 자료 확인', { 'path/app/app.mjs': '2\n' });
  const 나간 = [처음, 홈, 유학];
  assert.throws(() => 준비(나간), (e) => /유학 앱/.test(e.message) && e.message.includes(`${홈.slice(0, 7)} `) && e.message.includes('홈을 바꾼다'));
  assert.deepEqual(준비(나간, { 커밋: 홈 }).올릴, ['index.html']);
  const 앱 = 커밋('PC 앱 새 판', { 'desktop/releases/preview.json': '{}\n', 'index.html': 'c\n' });
  assert.throws(() => 준비([...나간, 앱]), /되돌리려는 공개가 PC 앱의 새 판/);
  // 되돌리려는 공개가 멀쩡해도, 함께 돌아가야 하는 공개에 PC 앱 판이 섞였으면 멈춘다
  const 뒤 = 커밋('홈 글자', { 'index.html': 'd\n' });
  assert.throws(() => 준비([...나간, 뒤]), /함께 돌아가야 하는 공개가 PC 앱의 새 판/);
  assert.deepEqual(준비([...나간, 앱, 뒤]).올릴, ['index.html']);
});

test('나간 판들: 끝까지 지은 것만 받고, GitHub를 못 읽으면 짐작하지 않고 멈춘다', () => {
  const 부름 = [];
  const 판 = 나간판들((인자) => { 부름.push(인자); return { ok: true, out: `${'a'.repeat(40)}\n${'b'.repeat(40)}\n` }; });
  assert.deepEqual([...판], ['a'.repeat(40), 'b'.repeat(40)]);
  assert.ok(부름[0].join(' ').includes('select(.status == "built")'));
  assert.throws(() => 나간판들(() => ({ ok: false, 오류: 'HTTP 500' })), /못 읽었다: HTTP 500/);
});

test('앱스크립트: 배포 도구가 적어 둔 앞 버전으로만 저절로 돌아가고, 적힌 것이 없으면 번호로 짐작하지 않는다', () => {
  assert.deepEqual(웹앱버전([{ deploymentId: 'head' }, { deploymentId: 'live', 버전: 9 }]), { 배포: 'live', 지금: 9 });
  assert.throws(() => 웹앱버전([{ deploymentId: 'live', 버전: 9 }, { deploymentId: 'other', 버전: 3 }]), /어느 것인지 모른다/);
  // 8은 원격 확인용 임시 버전, 7은 만들었지만 확인에 걸려 손님에게 나가지 않은 버전이다
  const 버전들 = (적힘) => [9, 8, 7, 6].map((n) => ({ 버전: n, 설명: { 9: `판 9${적힘}`, 8: 'TEMP verify runner' }[n] || `판 ${n}` }));
  assert.equal(앞버전고르기(9, 버전들(' #prev:6 #fp:0a1b2c3d')).앞.버전, 6);
  assert.equal(앞버전고르기(9, 버전들(' #prev:7 #prev:6 #fp:0a1b2c3d')).앞.버전, 6, '배포 도구가 맨 뒤에 적은 것을 읽는다');
  assert.throws(() => 앞버전고르기(9, 버전들('')), (e) => e.코드 === 2 && /적혀 있지 않다/.test(e.message) && /@7 판 7/.test(e.message) && !/TEMP/.test(e.message));
  assert.equal(앞버전고르기(9, 버전들(''), '7').앞.버전, 7);
  assert.throws(() => 앞버전고르기(9, 버전들(' #prev:6'), '8'), /돌아갈 수 있는 버전이 아니다/);
});

test('커밋: 그 커밋의 변화만 되돌리고 뒤의 다른 변경은 남긴다. 같은 곳을 다시 고쳤으면 멈춘다', (t) => {
  const { root, 커밋 } = 저장소(t);
  커밋('처음', { 'a.txt': '1\n', 'b.txt': '1\n' });
  const 나쁜 = 커밋('a를 바꾼다', { 'a.txt': '2\n', 'new.txt': 'x\n' });
  const 뒤 = 커밋('b를 바꾼다', { 'b.txt': '2\n' });
  const r = 되돌린커밋(root, 뒤, 나쁜, '되돌림');
  const 본 = (p) => git(root, 'show', `${r.커밋}:${p}`);
  assert.deepEqual([본('a.txt'), 본('b.txt')], ['1', '2']);
  assert.equal(git(root, 'ls-tree', '--name-only', r.커밋, 'new.txt'), '');
  assert.equal(git(root, 'log', '-1', '--format=%P', r.커밋), 뒤);
  assert.deepEqual(되돌린커밋(root, r.커밋, 나쁜, '되돌림'), { 없음: true });
  assert.deepEqual(되돌린커밋(root, 커밋('a를 또 바꾼다', { 'a.txt': '3\n' }), 나쁜, '되돌림'), { 충돌: ['a.txt'] });
});

test('커밋: 문지기가 합친 것은 그 변경만 통째로 빠지고, 가지에서 master를 받아 합친 것은 남의 변경이 빠지지 않게 멈춘다', (t) => {
  const { root, 커밋 } = 저장소(t);
  const 처음 = 커밋('처음', { 'a.txt': '1\n', 'b.txt': '1\n', 'c.txt': '1\n' });
  git(root, 'checkout', '-q', '-b', 'work');
  커밋('일 하나', { 'a.txt': '2\n' });
  const 일 = 커밋('일 둘', { 'b.txt': '2\n' });
  git(root, 'checkout', '-q', 'main');
  const 남 = 커밋('남의 변경', { 'c.txt': '2\n' });
  const 합친 = (말, 첫, 둘) => { git(root, 'checkout', '-q', '--detach', 첫); git(root, 'merge', '-q', '--no-ff', '-m', 말, 둘); return git(root, 'rev-parse', 'HEAD'); };
  const 문지기것 = 합친('합침: work', 남, 일), r = 되돌린커밋(root, 문지기것, 문지기것, '되돌림');
  assert.deepEqual(['a.txt', 'b.txt', 'c.txt'].map((p) => git(root, 'show', `${r.커밋}:${p}`)), ['1', '1', '2']);
  const 거꾸로 = 합친("Merge remote-tracking branch 'origin/master' into work", 일, 남);
  assert.deepEqual(되돌린커밋(root, 거꾸로, 거꾸로, '되돌림'), { 두갈래: [일, 남], 바깥: null });
  // 제목이 문지기 것과 같아도, 가지 안에서 합친 것이면 master의 본줄기에 없다. 그것이 어느 커밋으로 들어갔는지를 알려 준다
  const 안쪽 = 합친('합침: master 반영', 일, 남), 바깥 = 합친('합침: work', 남, 안쪽);
  assert.deepEqual(되돌린커밋(root, 바깥, 안쪽, '되돌림'), { 두갈래: [일, 남], 바깥 });
  assert.deepEqual(['a.txt', 'c.txt'].map((p) => git(root, 'show', `${되돌린커밋(root, 바깥, 바깥, '되돌림').커밋}:${p}`)), ['1', '2']);
  assert.notEqual(처음, 남);
});

test('커밋: 기록은 되돌리지 않고 둔다. 날마다 같은 자리에 줄이 늘어도 코드만 되돌아간다', (t) => {
  const { root, 커밋 } = 저장소(t);
  커밋('처음', { '.gitattributes': 'log/*.md merge=union\n', '.github/workflows/syntax-check.yml': "on:\n  push:\n    paths-ignore:\n      - 'docs/_ops/트랙.md'\n",
    'a.js': '1\n', 'log/장부.md': '- 처음\n', 'docs/_ops/트랙.md': '- 처음\n' });
  const 나쁜 = 커밋('고치고 적는다', { 'a.js': '2\n', 'log/장부.md': '- 나쁜 일\n- 처음\n', 'docs/_ops/트랙.md': '- 나쁜 일\n- 처음\n', 'log/새.md': '- 새 기록\n' });
  const 뒤 = 커밋('남의 기록', { 'log/장부.md': '- 남의 일\n- 나쁜 일\n- 처음\n', 'docs/_ops/트랙.md': '- 남의 일\n- 나쁜 일\n- 처음\n' });
  const r = 되돌린커밋(root, 뒤, 나쁜, '되돌림');
  assert.deepEqual([...r.둔것].sort(), ['docs/_ops/트랙.md', 'log/새.md', 'log/장부.md'].sort());
  assert.deepEqual(git(root, 'diff', '--name-only', 뒤, r.커밋), 'a.js');
  assert.equal(git(root, 'show', `${r.커밋}:a.js`), '1');
  const 기록만 = 커밋('기록만', { 'docs/_ops/트랙.md': '- 하나 더\n' });
  assert.deepEqual(되돌린커밋(root, 기록만, 기록만, '되돌림'), { 기록뿐: true });
  assert.equal(git(root, 'status', '--porcelain'), '', '작업본과 스테이징은 건드리지 않는다');
});

test('커밋: 무엇이 기록인지는 부른 작업본이 아니라 master에 적힌 대로 가른다', (t) => {
  const { root, 커밋 } = 저장소(t);
  커밋('처음', { 'a.js': '1\n' });
  const 나쁜 = 커밋('a를 바꾼다', { 'a.js': '2\n' });
  git(root, 'checkout', '-q', '-b', 'side');
  커밋('이 가지에서만 기록이라고 적는다', { '.gitattributes': 'a.js merge=union\n', '.github/workflows/syntax-check.yml': "on:\n  push:\n    paths-ignore:\n      - 'a.js'\n" });
  git(root, 'checkout', '-q', 'main');
  커밋('master의 검사 목록', { '.github/workflows/syntax-check.yml': "on:\n  push:\n    paths-ignore:\n      - 'docs/**'\n" });
  const 바탕 = git(root, 'rev-parse', 'main');
  git(root, 'checkout', '-q', 'side');
  const r = 되돌린커밋(root, 바탕, 나쁜, '되돌림');
  assert.deepEqual([r.둔것, git(root, 'show', `${r.커밋}:a.js`)], [[], '1']);
});

test('쓰는 법: 명령마다 받는 것만 받고, 쓰지 않을 인자는 조용히 넘기지 않는다', async () => {
  for (const [인자, 글] of [
    [['홈페이지', '--커밋'], /뒤에 값을 준다/], [['홈페이지', '--실행'], /쓰지 않는 인자다: --실행/], [['홈페이지', 'c096bb76'], /쓰지 않는 말이다: c096bb76/],
    [['서버', 'a', '--커밋', 'x'], /쓰지 않는 인자다: --커밋/], [['앱스크립트', '--지금', '9'], /쓰지 않는 인자다: --지금/], [['홈'], /모르는 명령: 홈/],
  ]) await assert.rejects(main(인자), (e) => e.코드 === 2 && 글.test(e.message), 인자.join(' '));
});
