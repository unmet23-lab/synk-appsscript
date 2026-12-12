'use strict';
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { runInNewContext } = require('node:vm');
const { createHash } = require('node:crypto');
const cli = path.resolve(__dirname, '../tools/브라우저예약.mjs');
let book;
before(async () => { book = await import('../tools/브라우저예약.mjs'); });

const iso = '2026-12-13T14:00:00+09:00';
const postId = '7718381017442159873';
const first = '한국어로 처음 인사하는 방법을 천천히 알려 드려요';
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data));
const receipt = dir => path.join(dir, '게시', '게시결과.json');
const digest = data => createHash('sha256').update(data).digest('hex');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-book-test-'));
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  const opsRoot = path.join(root, 'ops');
  function make(name, text = first) {
    const dir = path.join(root, 'docs', '마케팅', name);
    const ops = path.join(opsRoot, 'docs', '마케팅', name);
    const folder = path.join(dir, '게시');
    fs.mkdirSync(folder, { recursive: true });
    fs.mkdirSync(path.join(ops, '게시'), { recursive: true });
    fs.writeFileSync(path.join(folder, '영상.mp4'), 'video-' + name);
    fs.writeFileSync(path.join(folder, '표지.png'), 'cover');
    fs.writeFileSync(path.join(folder, '본문.txt'), '\uFEFF' + text + '\r\n다음 줄');
    const plate = { 파일: '영상.mp4', 게시글: '본문.txt', 표지: '표지.png', 시각: iso };
    write(path.join(folder, '준비.json'), { 판: [
      { ...plate, 계정: 'lab-facebook' }, { ...plate, platform: 'tiktok', AI표시: true },
    ] });
    return { dir, ops, folder };
  }
  const args = (platform, ...dirs) => [...dirs, '--플랫폼', platform, '--ops', opsRoot, '--실행'];
  return { opsRoot, args, make, ...make('첫 편') };
}

function verified({ platform, stage }) {
  if (!stage) return '';
  return platform === 'facebook'
    ? 'META_FB_VERIFY:' + JSON.stringify({ count: 1, facebook: true, spaceId: 51 })
    : 'TT_VERIFY:' + JSON.stringify({ hasPost: true, postId, spaceId: 81 });
}

test('한국 시각을 두 플랫폼의 표기로 변환한다', () => {
  assert.deepEqual(book.parseSlot(iso), {
    dateIso: '2026-12-13', koDayStr: '13일', ampm: '오후', hour12: '02', minute: '00',
    dateLabel: 'Dec 13, 2026', dayNum: '13', hour24: '14',
  });
});

test('UTC 연말, 자정, 정오, 한 자리 날짜를 변환한다', () => {
  const midnight = book.parseSlot('2026-12-31T15:05:00Z');
  assert.equal(midnight.dateLabel, 'Jan 1, 2027');
  assert.equal(midnight.koDayStr, '1일');
  assert.equal(midnight.hour24, '00');
  assert.equal(midnight.hour12, '12');
  assert.equal(midnight.ampm, '오전');
  assert.equal(midnight.minute, '05');
  const noon = book.parseSlot('2026-12-31T22:00:00-05:00');
  assert.equal(noon.ampm, '오후');
  assert.equal(noon.hour12, '12');
});

test('존재하지 않는 날짜, 잘못된 시각과 시간대 누락을 거부한다', () => {
  for (const bad of ['2026-02-29T00:00Z', '2026-13-01T12:00Z', '2026-12-13T24:00Z', '2026-12-13T14:00', 'oops'])
    assert.throws(() => book.parseSlot(bad));
});

test('검색어는 첫 줄 안에서 BOM, 이모지, 공백을 걷어 낸다', () => {
  assert.equal(book.extractKeyword('\uFEFF 👩🏽‍🍳 🇲🇳 ' + first + ' ✨ \r\n무시'), first);
  assert.equal(book.extractKeyword('🔥가' + '나'.repeat(60)).length, 36);
  assert.equal(book.extractKeyword('🍽️\n' + first), '');
});

test('캡션 BOM, 줄바꿈, 길이, 링크를 검사한다', () => {
  const fb = book.checkCaption('\uFEFF' + first + '\r\nhttps://example.com', 'facebook');
  assert.equal(fb.bom, true);
  assert.equal(fb.caption, first + '\nhttps://example.com');
  assert.match(fb.errors.join(), /URL/);
  assert.deepEqual(book.checkCaption(fb.caption, 'tiktok').errors, []);
  assert.match(book.checkCaption('가'.repeat(4001), 'tiktok').errors.join(), /길이/);
  assert.match(book.checkCaption('짧다', 'facebook').errors.join(), /검색어/);
});

test('ANSI 색상, 여러 줄 JSON, 중괄호가 들어간 문자열, 뒤따르는 로그를 구별한다', () => {
  const data = { count: 1, nested: { value: '}"{' } };
  const log = '오류 출력\nMETA_FB_VERIFY:{"count":0}\n\x1b[33mMETA_FB_VERIFY:\x1b[0m ' + JSON.stringify(data, null, 2) + '\nend {}';
  assert.deepEqual(book.parseTagJson(log, 'META_FB_VERIFY:'), data);
  assert.equal(book.parseTagJson(log, 'TT_VERIFY:'), null);
});

test('깨진 결과의 필드를 읽되 다음 로그의 값을 섞지 않는다', () => {
  assert.deepEqual(book.parseTagJson('TT_VERIFY:{"hasPost":true,"postId":"' + postId + '",...', 'TT_VERIFY:'), { hasPost: true, postId });
  assert.deepEqual(book.parseTagJson('M:{"count":0,broken\n"hasPost":true', 'M:'), { count: 0 });
  assert.equal(book.parseTagJson('M:{bad', 'M:'), null);
});

test('경고 본문은 Schedule이나 Post now보다 우선한다', () => {
  for (const warning of ['Limit reached', 'Maximum number', 'Too many posts', 'Cannot schedule', 'Unable to schedule',
    'You can’t schedule', "Can't currently schedule", "Couldn't schedule", 'Could not\nsuccessfully schedule',
    'Scheduling failed', 'Schedule error', 'Scheduling is unavailable', 'Scheduling is not possible',
    'This video is not eligible for scheduling.', 'Scheduled posts are not supported on this account.',
    "This feature isn't supported.", 'Your account isn’t eligible.', 'Scheduling isn’t available.']) {
    for (const buttons of [['Post now'], ['Schedule anyway'], ['Confirm', 'Post now']])
      assert.equal(book.classifyTikTokModal('Still checking. ' + warning, buttons).action, 'abort', warning);
  }
});

test('예약 확인 버튼 다섯 가지를 허용한다', () => {
  for (const button of ['Schedule', 'Confirm', 'Continue', 'Schedule now', 'Schedule anyway'])
    assert.deepEqual(book.classifyTikTokModal('Ready?', ['Cancel', button]), { action: 'click', button });
});

test('Post now는 본문이나 다른 확인 버튼에 관계없이 차단한다', () => {
  for (const text of ['Content check', 'Copyright', 'Still processing', 'Checking', 'Continue to post?', 'Ready?', '']) {
    for (const buttons of [['Post now'], ['Cancel', 'Post now'], ['Schedule', 'Post now'], ['POST\nNOW', 'Confirm']]) {
      const decision = book.classifyTikTokModal(text, buttons);
      assert.equal(decision.action, 'abort');
      assert.match(decision.reason, /즉시 게시/);
    }
  }
  for (const button of ['Post', 'schedule', 'Schedule it', 'Continue to post'])
    assert.equal(book.classifyTikTokModal('Ready?', [button]).action, 'abort');
  assert.equal(book.classifyTikTokModal('Unknown', []).action, 'abort');
});

test('예약 불가 모달은 스크린샷을 남기고 클릭 없이 중단한다', async () => {
  let shots = 0;
  const page = { evaluate: () => assert.fail('클릭 금지'), screenshot: () => { shots++; return 'warning.png'; } };
  await assert.rejects(book.handleTikTokModal(page, { text: 'Limit reached, still checking', buttons: ['Post now'] }), /warning.png/);
  assert.equal(shots, 1);
});

test('Facebook 날짜 행이 하나일 때만 통과한다', async () => {
  for (const count of [0, 2, 3, undefined, '1'])
    await assert.rejects(book.facebookDateGuard({ evaluate: () => count }), /DATE_ROWS_COUNT/);
  await book.facebookDateGuard({ evaluate: () => 1 });
});

test('Facebook 날짜 입력 도중 두 번째 행이 나타나면 마지막 예약 단추가 눌리지 않는다', async () => {
  const slot = book.parseSlot(iso);
  for (const [start, end, covered] of [[2, 1], [1, 2], [1, 1], [1, 1, true]]) {
    let inputs = 0, submits = 0, reads = 0, period = '오전';
    const button = {
      innerText: '예약', getAttribute: () => null, closest: () => null, click: () => assert.fail('DOM 제출 금지'),
      matches: () => true, getClientRects: () => [{}], getBoundingClientRect: () => ({ x: 0, y: 0, width: 50, height: 40 }),
      contains: el => el === button, scrollIntoView() {}, setAttribute() {}, removeAttribute() {},
    };
    const document = {
      querySelectorAll: s => s.includes('placeholder') ? Array(reads++ === 0 ? start : end) : [button],
      querySelector: s => s.includes('data-synk') ? button : {
        value: s.includes('placeholder') ? slot.dateIso : s.includes('오전') ? period : s.includes('시간') ? slot.hour12 : slot.minute,
      },
      elementFromPoint: () => covered ? { closest: () => null, contains: () => false } : button,
    };
    const page = {
      evaluate: (fn, arg) => runInNewContext('(' + fn + ')(arg)', { document, arg }),
      waitForSelector() {}, waitForTimeout() {},
      mouse: { click(x, y) { assert.deepEqual([x, y], [25, 20]); submits++; } },
      click(s) {
        assert.doesNotMatch(s, /,/);
        if (s === '[data-synk-target="period"]') period = slot.ampm;
        inputs++;
      },
      keyboard: { press() {}, type() {} },
    };
    if (covered) await assert.rejects(book.setFacebookSlot(page, slot), /가려진 단추 예약/);
    else if (start === 1 && end === 1) await book.setFacebookSlot(page, slot);
    else await assert.rejects(book.setFacebookSlot(page, slot), /DATE_ROWS_COUNT=2/);
    assert.equal(inputs, start === 1 ? 4 : 0);
    assert.equal(submits, start === 1 && end === 1 && !covered ? 1 : 0);
  }
});

test('Schedule 판별 뒤 Post now 경고로 바뀐 창은 클릭하지 않는다', async () => {
  let clicks = 0;
  const button = { innerText: 'Post now', getClientRects: () => [{}], click: () => clicks++ };
  const dlg = { innerText: 'Maximum scheduled posts', getClientRects: () => [{}], querySelectorAll: () => [button] };
  const page = {
    evaluate: (fn, arg) => runInNewContext('(' + fn + ')(arg)', { document: { querySelectorAll: () => [dlg] }, arg }),
    screenshot: () => 'changed.png',
  };
  await assert.rejects(book.handleTikTokModal(page, { text: 'Checking', buttons: ['Schedule'] }), /changed.png/);
  assert.equal(clicks, 0);
});

test('사후 검색은 FB 한 건과 틱톡의 손실 없는 ID를 요구한다', () => {
  for (const result of [{ count: 2, facebook: true }, { count: 1 }, { count: 0 }, { count: 1, facebook: false }])
    assert.throws(() => book.validateVerification('facebook', result));
  for (const result of [{ hasPost: false, postId }, { hasPost: true }, { hasPost: true, postId: Number(postId) }])
    assert.throws(() => book.validateVerification('tiktok', result));
});

test('TT_PRE는 예약 선택과 날짜, 시간, 시간대를 검증한다', () => {
  const slot = book.parseSlot(iso);
  const pre = { date: slot.dateLabel, time: '14:00', schedule: true, zone: 'GMT+9' };
  book.validateTikTokSlot(slot, pre);
  for (const patch of [{ date: 'Dec 12, 2026' }, { time: '02:00' }, { schedule: false }, { zone: 'GMT+8' }])
    assert.throws(() => book.validateTikTokSlot(slot, { ...pre, ...patch }), /TT_PRE/);
});

test('공용과 ops 영수증에서 해당 계정만 갱신하고 다른 판과 메모를 보존한다', t => {
  const f = fixture(t);
  const other = { 계정: 'lab-youtube', 상태: '게시됨' };
  write(receipt(f.dir), { 설명: '보존', 판: [other, { 계정: 'lab-facebook', 승인: '보존', 상태: '실패' }] });
  write(receipt(f.ops), { 판: [other], 별도: true });
  for (const 확인 of ['첫 기록', '다시 확인']) book.upsertReceipt(f.dir, { 계정: 'lab-facebook', 확인, 시각: iso }, f);
  const a = json(receipt(f.dir)), b = json(receipt(f.ops));
  assert.equal(a.판.length, 2);
  assert.equal(b.판.length, 2);
  assert.deepEqual(a.판[0], other);
  assert.equal(a.판[1].승인, '보존');
  assert.equal(a.판[1].확인, '다시 확인');
  assert.equal(a.판[1].기록시각, b.판[1].기록시각);
  assert.equal(a.설명, '보존');
  assert.equal(b.별도, true);
});

test('ops 파일이 손상됐으면 공용 파일도 건드리지 않는다', t => {
  const f = fixture(t);
  fs.writeFileSync(receipt(f.ops), '{bad');
  assert.throws(() => book.upsertReceipt(f.dir, { 계정: 'lab-facebook' }, f));
  assert.equal(fs.existsSync(receipt(f.dir)), false);
  assert.equal(fs.readFileSync(receipt(f.ops), 'utf8'), '{bad');
});

test('ops 사본을 준비하는 동안 원본이 바뀌면 양쪽을 교체하기 전에 중단한다', t => {
  const f = fixture(t);
  const original = fs.writeFileSync;
  const rename = t.mock.method(fs, 'renameSync');
  t.mock.method(fs, 'writeFileSync', (file, ...args) => {
    original(file, ...args);
    if (file.startsWith(receipt(f.ops) + '.')) original(receipt(f.ops), '{"다른작업":true}');
  });
  assert.throws(() => book.upsertReceipt(f.dir, { 계정: 'lab-facebook' }, f), /그새 바뀌었습니다/);
  assert.equal(rename.mock.callCount(), 0);
  assert.equal(fs.existsSync(receipt(f.dir)), false);
  assert.deepEqual(json(receipt(f.ops)), { 다른작업: true });
});

test('ops 교체가 실패하면 공용 원본을 복원하고 임시 파일을 정리한다', t => {
  const f = fixture(t);
  const original = fs.renameSync;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === receipt(f.ops)) throw new Error('ops 잠김');
    original(from, to);
  });
  for (const raw of [null, '\uFEFF{"판":[]}\r\n']) {
    if (raw) fs.writeFileSync(receipt(f.dir), raw);
    assert.throws(() => book.upsertReceipt(f.dir, { 계정: 'lab-tiktok' }, f), /ops 잠김/);
    assert.equal(fs.existsSync(receipt(f.dir)) ? fs.readFileSync(receipt(f.dir), 'utf8') : null, raw);
    assert.equal(fs.existsSync(receipt(f.ops)), false);
    for (const dir of [f.dir, f.ops])
      assert.ok(!fs.readdirSync(path.dirname(receipt(dir))).some(name => name.endsWith('.tmp')));
  }
});

test('ops 편 폴더가 없으면 만들지 않는다', t => {
  const f = fixture(t);
  const opsRoot = path.join(f.opsRoot, '없음');
  book.upsertReceipt(f.dir, { 계정: 'lab-facebook' }, { opsRoot });
  assert.equal(fs.existsSync(opsRoot), false);
  assert.equal(json(receipt(f.dir)).판[0].방법, 'ego');
});

test('실제 CLI dry-run JSON은 브라우저와 영수증 쓰기 없이 두 판을 점검한다', t => {
  const f = fixture(t);
  const result = spawnSync(process.execPath, [cli, f.dir, '--플랫폼', 'all', '--json', '--ops', f.opsRoot], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.dryRun, true);
  assert.deepEqual(report.jobs.map(j => j.account), ['lab-facebook', 'lab-tiktok']);
  assert.equal(report.jobs[0].bom, true);
  assert.equal(report.jobs[1].ai, true);
  assert.equal(fs.existsSync(receipt(f.dir)), false);
});

test('공용에서 예약됨, ops에서 게시됨이면 둘 다 실행하지 않는다', async t => {
  const f = fixture(t);
  write(receipt(f.dir), { 판: [{ 계정: 'lab-facebook', 상태: '예약됨' }] });
  write(receipt(f.ops), { 판: [{ 계정: 'lab-tiktok', 상태: '게시됨' }] });
  const report = await book.runCli(f.args('all', f.dir), { runner: () => assert.fail() });
  assert.ok(report.ok && report.jobs.every(j => j.skip));
});

test('표지 누락과 검색어 중복을 실행 전에 함께 차단한다', async t => {
  const f = fixture(t), second = f.make('둘째');
  fs.unlinkSync(path.join(f.folder, '표지.png'));
  const report = await book.runCli(f.args('facebook', f.dir, second.dir), { runner: () => assert.fail() });
  assert.equal(report.ok, false);
  assert.match(report.jobs[0].errors.join(), /cover 파일 없음/);
  assert.match(report.jobs[1].errors.join(), /중복/);
});

test('여러 편을 플랫폼별 한 공간에서 실행하고 영수증과 지문을 남긴다', async t => {
  const f = fixture(t), second = f.make('둘째', '다른 편에서 쓰는 검색어도 스무 자를 넘겨야 합니다');
  const calls = [];
  const report = await book.runCli(f.args('all', f.dir, second.dir), { runner: call => {
    calls.push(call);
    if (call.stage) {
      const { video, cover, cap } = call.stage;
      assert.match(video, /synk-browser-book-[\da-f-]+\/[a-z]+-\d+\/video\.mp4$/);
      assert.equal(fs.readFileSync(cover, 'utf8'), 'cover');
      assert.doesNotMatch(fs.readFileSync(cap, 'utf8'), /[\uFEFF\r]/);
      assert.match(call.script, /task\.page\("p1"\)/);
      assert.doesNotMatch(call.script, /finish/);
    }
    return verified(call);
  } });
  assert.equal(report.ok, true, report.error);
  assert.deepEqual(calls.map(c => c.space), [null, 51, 51, null, 81, 81]);
  assert.match(calls[0].script, /synk-book-facebook-.*Profile 5/);
  assert.match(calls[3].script, /synk-book-tiktok-.*Profile 8/);
  assert.equal(calls.filter(c => c.script.includes('task.finish({ keep: [] })')).length, 2);
  assert.equal(fs.existsSync(calls[0].root), false);
  const rows = json(receipt(f.dir)).판;
  assert.deepEqual(rows, json(receipt(f.ops)).판);
  assert.equal(rows[0].지문, digest('video-첫 편'));
  assert.equal(rows[0].게시글지문, digest(first + '\n다음 줄'));
  assert.equal(rows[1].게시물ID, postId);
  assert.equal(rows[1].주소, 'https://www.tiktok.com/@synk.mn/video/' + postId);
  assert.equal(json(receipt(second.dir)).판.length, 2);
});

// 실제 주입 코드를 외부 모듈 없이 실행할 수 있도록 예약 목록의 DOM만 제공한다.
function listing(texts, { empty = 'No results', spinners = [] } = {}) {
  const events = [];
  const visible = () => [{}];
  const rows = texts.map((innerText, i) => ({
    innerText, href: 'https://www.tiktok.com/@synk.mn/video/' + (i ? postId : '123'),
    getClientRects: visible, querySelectorAll: () => [{ getAttribute: () => 'Facebook' }],
  }));
  const search = {
    value: '기존 검색어',
    getClientRects: visible,
    setAttribute(name, value) { this.selector = '[' + name + '="' + value + '"]'; },
  };
  const document = {
    body: { innerText: empty },
    querySelectorAll: s => s.includes('캡션으로 검색') ? [search] : s.includes('progressbar') ? spinners : rows,
    querySelector: s => s === search.selector ? search : s.includes('/video/') ? rows[0] : null,
  };
  return {
    goto(url) {
      if (/reels_composer|studio\/upload/.test(url)) throw new Error('새 편 업로드 진입');
    },
    waitForSelector(s) { assert.doesNotMatch(s, /,/); },
    events,
    click(s) {
      assert.equal(s, '[data-synk-target="search"]');
      assert.equal(s, search.selector);
      events.push('click');
    },
    evaluate: (fn, arg) => runInNewContext('(' + fn + ')(arg)', { document, arg }),
    keyboard: {
      press(key) {
        events.push(key);
        if (key === 'Backspace') search.value = '';
      },
      insertText(value) { events.push(value); search.value += value; },
    },
    mouse: { move() {}, wheel() {} },
    waitForTimeout(ms) {
      assert.notEqual(ms, 400, '검색 결과가 나왔는데 계속 대기함');
      events.push(ms);
    },
  };
}

test('Facebook과 TikTok의 목록 및 업로드 페이지는 DOMContentLoaded까지 최대 60초 기다린다', async () => {
  const job = { keyword: first, caption: first, slot: book.parseSlot(iso) };
  for (const [run, paths] of [
    [book.bookFacebook, ['/latest/posts/scheduled_posts', '/latest/reels_composer']],
    [book.bookTikTok, ['/tiktokstudio/content', '/tiktokstudio/upload']],
  ]) {
    const page = listing(['다른 편']);
    const visits = [];
    const goto = page.goto;
    page.goto = (url, options) => {
      visits.push([new URL(url).pathname, options]);
      return goto(url);
    };
    await assert.rejects(run(page, job), /새 편 업로드 진입/);
    assert.deepEqual(visits, paths.map(path => [path, { waitUntil: 'domcontentloaded', timeout: 60000 }]));
  }
});

test('Facebook 게시 위치는 각 옵션의 글자와 선택 상태로 좌표를 누르고 닫힌 뒤 다시 확인한다', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  for (const [ig, fb, expected, after] of [
    ['true', 'true', [60], 'SYNK'],
    [null, 'false', [60, 100], 'SYNK'],
    ['false', null, [], 'SYNK'],
    ['false', 'true', [], 'SYNK'],
    ['true', 'true', [60], 'SYNK synk.mn'],
    ['false', 'false', [100], '게시 위치'],
  ]) {
    const page = listing([]);
    const evaluate = page.evaluate;
    const clicks = [];
    let composer = false, escaped = false;
    const trigger = {
      innerText: 'Facebook 및 Instagram에 게시 SYNK synk.mn',
      getAttribute: name => name === 'aria-label' ? '게시 위치' : null,
      getClientRects: () => [{}], matches: () => true, contains: node => node === trigger,
      getBoundingClientRect: () => ({ x: 0, y: 0, width: 80, height: 40 }),
      setAttribute(name) { this['[' + name + ']'] = true; },
      scrollIntoView() {}, closest: () => null,
    };
    const option = (innerText, selected, y) => ({
      innerText, getClientRects: () => [{}], querySelectorAll: () => [],
      getAttribute: name => name === 'aria-selected' ? selected : null,
      getBoundingClientRect: () => ({ x: 0, y, width: 80, height: 40 }),
      get parentElement() { assert.fail('공통 부모에 두 계정명이 함께 있음'); },
    });
    const options = [option('synk.mn', ig, 40), option('SYNK', fb, 80)];
    const document = {
      querySelectorAll: s => s.includes('[role=option]') ? options : [trigger],
      querySelector: s => trigger[s] ? trigger : null,
      elementFromPoint: () => trigger,
    };
    page.goto = url => { composer = url.includes('reels_composer'); };
    page.evaluate = (fn, arg) => {
      if (!composer) return evaluate(fn, arg);
      if (arg?.label === '동영상 추가') throw new Error('게시 위치 확인 후 업로드 진입');
      return runInNewContext('(' + fn + ')(arg)', { document, arg });
    };
    page.mouse.click = (x, y) => {
      if (escaped) {
        assert.deepEqual([x, y], [280, 120]);
        trigger.innerText = after;
      } else assert.equal(x, 40);
      clicks.push(y);
    };
    const press = page.keyboard.press;
    page.keyboard.press = key => {
      if (!composer) return press(key);
      assert.equal(key, 'Escape');
      escaped = true;
    };
    page.waitForTimeout = ms => t.mock.timers.tick(ms);
    const job = { keyword: first, caption: first, slot: book.parseSlot(iso) };
    await assert.rejects(book.bookFacebook(page, job), after === 'SYNK'
      ? /게시 위치 확인 후 업로드 진입/ : /대기 시간 초과 synk\.mn 해제/);
    assert.equal(escaped, true);
    assert.deepEqual(clicks, [20, ...expected, 120]);
  }
});

test('Facebook은 표지 탭을 누르고 1.5초 뒤부터 별도 업로드 버튼을 찾아 마지막 버튼을 마우스로 누른다', async t => {
  for (const [ready, label, blocked] of [
    ['100%', '이미지 업로드'], ['이미지 업로드', '사진 업로드'],
    ['100%', '이미지 업로드', true], ['100%', null], [null],
  ]) {
    const f = fixture(t);
    const actions = [];
    let now = 0, started, tabAt, waiting = false;
    const report = await book.runCli(f.args('facebook', f.dir), { runner: async ({ script, stage }) => {
      const page = listing([]);
      const evaluate = page.evaluate;
      let composer = false, marked;
      page.goto = url => { composer = url.includes('reels_composer'); };
      page.waitForTimeout = ms => {
        if (tabAt === now) assert.equal(ms, 1500);
        now += ms;
      };
      page.waitForFileChooser = () => {
        assert.equal(marked, started == null ? video : button, '업로드 버튼을 찾은 뒤에만 선택기를 기다린다');
        waiting = true;
        return { setFiles(file) {
          assert.equal(waiting, false, '파일 선택 창을 먼저 기다린 뒤 한 번만 클릭해야 한다');
          actions.push(path.basename(file));
          if (file === stage.video) started = now;
        } };
      };
      page.mouse.click = (x, y) => {
        if (x === 1 || (x === 280 && y === 120)) return; // 게시 위치와 바깥 여백
        if (x !== 40) {
          assert.equal(x, 120);
          actions.push('버튼');
        }
        assert.ok(waiting);
        waiting = false;
      };
      const upload = (x, innerText = '이미지 업로드', children = 0, width = 40) => ({
        innerText, children: Array(children), getClientRects: () => [{}], getAttribute: () => null,
        closest: () => null, querySelector: () => null, matches: () => true, contains(node) { return node === this; },
        setAttribute() { marked = this; }, removeAttribute() {}, scrollIntoView() {},
        getBoundingClientRect: () => ({ x, y: 0, width, height: 40 }),
        click() {
          assert.equal(this, tab, '파일 선택 버튼은 DOM 클릭 금지');
          actions.push('탭');
          tabAt = now;
        },
      });
      const video = upload(29, '동영상 추가', 2, 22);
      const tab = upload(0, '이미지 업로드', 2), button = upload(100, label, 2);
      const wrapper = upload(250, label, 3);
      if (label === '사진 업로드') button.closest = selector => selector.includes('[role=button]') ? wrapper : null;
      const decoys = text => [upload(300, text, 3), upload(400, text, 0, 20)];
      const newTab = { ...upload(0), getAttribute: name => name === 'role' ? 'tab' : null };
      const span = { ...upload(5), closest: () => tab };
      const hidden = { ...upload(200), checkVisibility: () => false };
      const document = {
        body: { get innerText() {
          const elapsed = now - started;
          if (elapsed < 400) return '50%';
          if (elapsed < 800) return '100% 업로드 중';
          if (!ready || elapsed < 119600) return '이미지 업로드 UPLOADING';
          return ready;
        } },
        querySelectorAll(selector) {
          assert.deepEqual(selector.split(/,\s*/).sort(), ['div', 'span', 'label', '[role=radio]', 'button', '[role=button]'].sort());
          if (started == null) return [video, ...decoys('동영상 추가')];
          if (tabAt == null) {
            assert.ok(now - started >= 122600, '완료 표시와 3초 대기를 모두 확인해야 한다');
            return now - started < 162600 ? [] : [...decoys(), tab];
          }
          assert.ok(now - tabAt >= 1500);
          if (!label || now - tabAt < 40000) return [tab, span, upload(0), hidden, ...decoys()];
          if (label === '사진 업로드') {
            marked = null;
            return [wrapper, button, newTab, ...decoys(label)];
          }
          return [upload(50), button, tab, span, hidden, ...decoys(label)];
        },
        querySelector: () => marked,
        elementFromPoint: x => x === 40 ? video : x === 120 && !blocked ? button : { closest: () => null, contains: () => false },
      };
      page.evaluate = (fn, arg) => {
        if (!composer) return evaluate(fn, arg);
        if (started != null || arg?.label === '동영상 추가') return runInNewContext('(' + fn + ')(arg)', { document, arg });
        if (arg === 'ig' || arg === 'fb') return { skip: true };
        if (arg?.selector) return { x: 1, y: 1 };
        return arg ? true : '[data-synk-placement]';
      };
      page.waitForSelector = () => { throw new Error('본문 입력 진입'); };
      await runInNewContext('(async () => {\n' + script + '\n})()', {
        Date: { now: () => now }, taskSpace: () => ({ page: () => page }),
      });
    } });
    if (label && !blocked) {
      assert.equal(report.error, '본문 입력 진입');
      assert.deepEqual(actions, ['video.mp4', '탭', '버튼', 'cover.png']);
    } else if (ready) {
      assert.match(report.error, blocked ? /가려진 단추 이미지 업로드/ : /대기 시간 초과 이미지 업로드/);
      assert.deepEqual(actions, ['video.mp4', '탭']);
      assert.equal(waiting, false);
    } else {
      assert.match(report.error, /대기 시간 초과 Facebook 영상 업로드/);
      assert.equal(now - started, 120000);
      assert.deepEqual(actions, ['video.mp4']);
    }
  }
});

test('Facebook 검색어를 교체하고 숨거나 작은 로딩 표시가 남아도 두 가지 예약 없음 문구를 인식한다', async () => {
  const job = { keyword: first, caption: first, slot: book.parseSlot(iso) };
  const spinners = [
    { getClientRects: () => [] },
    ...[[4, 20], [20, 4]].map(([width, height]) => ({
      getClientRects: () => [{}], getBoundingClientRect: () => ({ width, height }),
    })),
  ];
  for (const empty of ['예약된 게시물 없음', '아직 예약된 게시물이 없습니다']) {
    const page = listing([], { empty, spinners });
    await assert.rejects(book.bookFacebook(page, job), /새 편 업로드 진입/);
    assert.deepEqual(page.events, ['click', 'Control+a', 'Backspace', first, 'Enter', 3000]);
  }
});

test('Facebook에 보이는 로딩 표시가 있으면 빈 결과를 확정하지 않고 다시 읽는다', async () => {
  const job = { keyword: first, caption: first, slot: book.parseSlot(iso) };
  const spinners = [{ getClientRects: () => [] },
    { getClientRects: () => [{}], getBoundingClientRect: () => ({ width: 5, height: 5 }) }];
  const page = listing([], { empty: '예약된 게시물 없음', spinners });
  let polls = 0;
  page.waitForTimeout = ms => {
    if (ms !== 400) return;
    assert.equal(++polls, 1);
    spinners.pop();
  };
  await assert.rejects(book.bookFacebook(page, job), /새 편 업로드 진입/);
  assert.equal(polls, 1);
});

test('앞 36자가 같은 다른 날짜나 시각의 편은 건너뛰고 새 편 업로드로 진행한다', async () => {
  const keyword = '가'.repeat(36);
  const job = { keyword, caption: keyword + '\n새 편입니다', slot: book.parseSlot(iso) };
  const rows = ['', 'Dec 12, 14:00', 'Dec 13, 11:00 PM', 'Dec 13, 2025', '11월 13일', '13일 오전 2:00',
    'Dec 31', '113일', '14:01'].map(label => keyword + ' 예전 편 ' + label);
  rows.push('다른 검색어 Dec 13, 14:00');
  rows.push(job.caption + ' 다음 이야기 Dec 14, 14:00');
  for (const run of [book.bookFacebook, book.bookTikTok])
    await assert.rejects(run(listing(rows), job), /새 편 업로드 진입/);
});

test('검색어와 함께 표시된 날짜나 시각을 확인하고 공백을 정리한 캡션 앞 80자도 인정한다', async () => {
  const keyword = '나'.repeat(36);
  const caption = keyword + '\n  ' + '다'.repeat(60);
  const job = { keyword, caption, slot: book.parseSlot(iso) };
  for (const label of ['13일', 'Dec 13', '14:00', 'Dec 13, 2026, 2:00 PM', '12월 13일 오후 02:00',
    '다'.repeat(43) + '…']) {
    const rows = [keyword + ' Dec 12, 14:00', keyword + ' ' + label];
    const fb = await book.bookFacebook(listing(rows), job);
    assert.equal(fb.existing, true);
    assert.equal(fb.count, 1);
    const tt = await book.bookTikTok(listing(rows), job);
    assert.equal(tt.existing, true);
    assert.equal(tt.postId, postId);
  }
});

test('ego 스크립트는 외부 import와 쉼표 선택자 없이 실행되고 spaceId가 없어도 영수증을 쓴다', async t => {
  const f = fixture(t);
  const report = await book.runCli(f.args('all', f.dir), { runner: async ({ script, stage }) => {
    assert.ok(stage, '번호가 없는 공간은 finish로 열지 않는다');
    assert.doesNotMatch(script, /\bimport\b|file:\/\/|node:fs/);
    assert.doesNotMatch(script, /page\.(?:waitForSelector|fill|click|setInputFiles|locator)\(\s*(['"\x60])(?:(?!\1).)*,/);
    const page = listing([first + ' Dec 14', first + ' Dec 13, 14:00']);
    const log = [];
    await runInNewContext('(async () => {\n' + script + '\n})()', {
      taskSpace: () => ({ page: () => page }), console: { log: line => log.push(line) },
    });
    return log.join('\n');
  } });
  assert.equal(report.ok, true, report.error);
  const rows = json(receipt(f.dir)).판;
  assert.equal(rows.length, 2);
  assert.ok(rows.every(r => r.확인.startsWith('기존 항목 확인')));
  assert.equal(rows[1].게시물ID, postId);
  assert.deepEqual(rows, json(receipt(f.ops)).판);
});

// 지정한 조작은 실제 주입 코드가 대상을 찾고, 스크롤하고, 클릭하도록 한다.
async function runTikTok(t, target, hits, coverPolls = 0, confirmByMessage = false) {
  const f = fixture(t);
  const files = [];
  const actions = [];
  const coverEvents = [];
  let saving = false, now = 0;
  let active = false, scrolls = 0;
  const wrapper = {};
  const label = target === 'post' ? 'Schedule' : target;
  const el = {
    innerText: label, getClientRects: () => [{}], getAttribute: () => null, matches: () => true,
    closest: s => s.includes('role=radio') ? wrapper : null, querySelector: () => null,
    setAttribute() {}, removeAttribute() {}, contains: node => node === el || node.child,
    scrollIntoView({ block, inline }) { scrolls++; actions.push([block, inline]); },
    getBoundingClientRect: () => ({ x: 0, y: scrolls * 10, width: 80, height: 20 }),
    click() { actions.push('DOM'); },
  };
  // 제출 단추 안의 span도 같은 Schedule 문구로 먼저 검색될 수 있다.
  const postText = {
    ...el,
    closest: s => s === '[data-e2e="post_video_button"]' ? postText : null,
    setAttribute() { assert.fail('예약 선택지 대신 제출 단추를 선택함'); },
  };
  const controls = {
    querySelectorAll: () => target === 'Schedule' ? [postText, el] : [el],
    querySelector: () => el,
    elementFromPoint() {
      const hit = hits.shift();
      assert.ok(hit, '예상보다 많은 좌표 검사');
      if (hit === 'modal') actions.push(hit);
      return {
        child: hit === 'child',
        contains: node => hit === 'parent' && node === el,
        closest(s) {
          if (s === '[role=dialog],.TUXModal' && hit === 'modal') return { contains: () => false };
          if (s.includes('role=radio') && ['sibling', 'modal'].includes(hit)) return wrapper;
          return null;
        },
      };
    },
  };
  const report = await book.runCli(f.args('tiktok', f.dir), { runner: async ({ script, stage }) => {
    const old = first + ' Dec 12, 14:00';
    const before = listing([old]), after = listing([old, first + ' Dec 13, 14:00']);
    const cover = {
      closest: () => ({ getClientRects: () => [{}] }),
      setAttribute(name, id) { this.selector = '[' + name + '="' + id + '"]'; },
    };
    const document = {
      body: { innerText: 'Uploaded. No issues found. No issues found.' },
      querySelector: () => null,
      querySelectorAll(s) {
        if (s !== '[role=dialog],.TUXModal') return [cover];
        assert.ok(saving);
        const count = Math.min(2, Math.max(0, coverPolls--));
        coverEvents.push(count);
        return Array(count).fill({ getClientRects: () => [{}] });
      },
    };
    let current = before, currentLabel, confirmedAt;
    let wheels = 0;
    const location = {
      get pathname() {
        confirmedAt = now;
        return confirmByMessage ? '/tiktokstudio/upload' : '/tiktokstudio/content';
      },
    };
    const single = s => assert.doesNotMatch(s, /,/);
    const page = {
      goto(url) {
        if (url.includes('upload')) assert.equal(wheels, 16);
        current = url.includes('upload') ? null : current ? before : after;
        if (current === after) assert.equal(now - confirmedAt, 3000, '예약 확인 후 목록 반영 대기');
        wheels = 0;
      },
      waitForSelector: single, click: single,
      waitForTimeout(ms) {
        now += ms;
        if (saving) coverEvents.push(ms);
        if (active && ms === 450) actions.push(ms);
        if (active && ms === 500 && actions.at(-1) === 'modal') actions.push(ms);
      },
      keyboard: { press() {} },
      mouse: {
        ...before.mouse,
        wheel(x, y) {
          assert.deepEqual([x, y], [0, 900]);
          assert.ok(++wheels <= 16);
        },
        click(x, y) {
          if (currentLabel === 'Save') saving = true;
          if (active) actions.push([x, y]);
        },
      },
      setInputFiles(s, [file]) {
        single(s);
        if (file === stage.cover) {
          assert.equal(s, '[data-synk-target="cover"]');
          assert.equal(s, cover.selector);
        }
        files.push(path.basename(file));
      },
      evaluate(fn, arg) {
        // 새 예약은 마지막 스크롤 이후에만 목록에 나타난다.
        if (current) return (wheels === 16 ? current : before).evaluate(fn, arg);
        if (arg?.id === 'cover') return runInNewContext('(' + fn + ')(arg)', { document, arg });
        if (arg?.caption) return;
        if (arg === 'div.public-DraftEditor-content') return stage.caption;
        if (arg?.selector) {
          currentLabel = arg.label;
          if (arg.label === 'Schedule') saving = false;
          active = arg.label === label && (target === 'post') === arg.selector.includes('post_video_button');
          return active ? runInNewContext('(' + fn + ')(arg)', { document: controls, arg }) : { x: 10, y: 20 };
        }
        if (fn.name === 'dialogAction') {
          if (!confirmByMessage) return null;
          if (!arg) return { text: 'Ready?', buttons: ['Schedule'] };
          assert.equal(arg.button, 'Schedule');
          document.body.innerText = 'Your video has been scheduled';
          return true;
        }
        if (String(fn).includes('const radio')) return { date: stage.slot.dateLabel, time: '14:00', schedule: true };
        if (String(fn).includes('AI-generated content')) return true;
        return runInNewContext('(' + fn + ')()', { document, location });
      },
    };
    const log = [];
    await runInNewContext('(async () => {\n' + script + '\n})()', {
      Date: class extends Date { static now() { return now; } },
      taskSpace: () => ({ page: () => page }), console: { log: line => log.push(line) },
    });
    return log.join('\n');
  } });
  return { f, files, report, actions, coverEvents };
}

test('TikTok 표지 Save 뒤 모든 창이 닫히고 500ms가 지나야 Schedule을 선택한다', async t => {
  const { report, coverEvents } = await runTikTok(t, 'Schedule', ['child'], 2);
  assert.equal(report.ok, true, report.error);
  assert.deepEqual(coverEvents, [500, 2, 400, 1, 400, 0, 500]);
  const stuck = await runTikTok(t, 'Schedule', ['child'], Infinity);
  assert.match(stuck.report.error, /대기 시간 초과 표지 창 닫힘/);
  assert.equal(stuck.coverEvents.filter(ms => ms === 400).length, Math.ceil(15000 / 400));
  assert.deepEqual(stuck.actions, []);
});

test('TikTok은 확인 창과 예약 성공 문구 뒤 3초를 기다려 16번째 스크롤에 나온 편을 확인한다', async t => {
  const { report, f } = await runTikTok(t, 'post', ['child'], 0, true);
  assert.equal(report.ok, true, report.error);
  assert.equal(json(receipt(f.dir)).판[0].게시물ID, postId);
});

test('TikTok 주입 코드가 표지 입력을 단일 선택자로 지정하고 예약 후에도 같은 검색어의 다른 편을 제외한다', async t => {
  const { f, files, report } = await runTikTok(t, 'post', ['child']);
  assert.equal(report.ok, true, report.error);
  assert.deepEqual(files, ['video.mp4', 'cover.png']);
  const row = json(receipt(f.dir)).판[0];
  assert.match(row.확인, /^예약 후 확인/);
  assert.equal(row.게시물ID, postId);
});

test('TikTok Schedule의 자식, 부모, 같은 컨트롤의 형제는 좌표로 한 번 누른다', async t => {
  for (const hit of ['child', 'parent', 'sibling']) {
    const { report, actions } = await runTikTok(t, 'Schedule', [hit]);
    assert.equal(report.ok, true, report.error);
    assert.deepEqual(actions, [['center', 'nearest'], 450, [40, 20]]);
  }
});

test('TikTok 고정 바에 가린 보조 조작은 재확인 후에만 DOM으로 한 번 누른다', async t => {
  for (const target of ['Schedule', 'Show more']) {
    const { report, actions } = await runTikTok(t, target, ['bar', 'bar']);
    assert.equal(report.ok, true, report.error);
    assert.deepEqual(actions, [['center', 'nearest'], 450, ['center', 'nearest'], 450, 'DOM']);
  }
});

test('TikTok 보조 조작은 모달이 사라지면 세 번째 재확인까지 좌표로 한 번 누른다', async t => {
  for (const target of ['Schedule', 'Show more']) {
    const { report, actions } = await runTikTok(t, target, ['modal', 'modal', 'modal', 'child']);
    assert.equal(report.ok, true, report.error);
    assert.deepEqual(actions, [['center', 'nearest'], 450, 'modal', 500, 'modal', 500, 'modal', 500, [40, 20]]);
  }
});

test('TikTok 모달은 같은 래퍼로 보이거나 재검사 때 나타나도 계속 남으면 클릭을 차단한다', async t => {
  for (const start of [[], ['bar']]) {
    const expected = [...start, 'modal'].flatMap(() => [['center', 'nearest'], 450]);
    const { report, actions } = await runTikTok(t, 'Schedule', [...start, ...Array(4).fill('modal')]);
    assert.match(report.error, /가려진 단추 Schedule/);
    assert.deepEqual(actions, [...expected, 'modal', 500, 'modal', 500, 'modal', 500, 'modal']);
  }
  const post = await runTikTok(t, 'post', ['modal']);
  assert.match(post.report.error, /가려진 단추 Schedule/);
  assert.deepEqual(post.actions, [['center', 'nearest'], 'modal']);
});

test('TikTok 최종 Schedule은 스크롤 뒤 새 좌표로만 누르고 계속 가려지면 중단한다', async t => {
  const visible = await runTikTok(t, 'post', ['bar', 'child']);
  assert.equal(visible.report.ok, true, visible.report.error);
  assert.deepEqual(visible.actions, [['center', 'nearest'], ['center', 'nearest'], 450, [40, 30]]);
  const blocked = await runTikTok(t, 'post', ['bar', 'bar']);
  assert.match(blocked.report.error, /가려진 단추 Schedule/);
  assert.deepEqual(blocked.actions, [['center', 'nearest'], ['center', 'nearest'], 450]);
});

test('공간 번호가 중간에 빠져도 앞 번호를 유지하고 다른 번호가 오면 중단한다', async t => {
  const f = fixture(t);
  const second = f.make('둘째', '두 번째 영상의 캡션은 첫 번째와 다른 문장입니다');
  const third = f.make('셋째', '세 번째 영상에서 보여드릴 새로운 한국어 표현입니다');
  const ids = [51, undefined, 52];
  const spaces = [];
  const report = await book.runCli(f.args('facebook', f.dir, second.dir, third.dir), { runner: ({ space }) => {
    spaces.push(space);
    return 'META_FB_VERIFY:' + JSON.stringify({ count: 1, facebook: true, spaceId: ids.shift() });
  } });
  assert.match(report.error, /작업 공간 번호 불일치/);
  assert.deepEqual(spaces, [null, 51, 51]);
  assert.equal(json(receipt(second.dir)).판.length, 1);
  assert.equal(fs.existsSync(receipt(third.dir)), false);
});

test('TikTok 확인 로그가 잘렸으면 게시물 ID가 보여도 영수증을 쓰지 않는다', async t => {
  const f = fixture(t);
  const report = await book.runCli(f.args('tiktok', f.dir), {
    runner: () => 'TT_VERIFY:{"hasPost":true,"postId":"' + postId + '",',
  });
  assert.equal(report.ok, false);
  assert.equal(fs.existsSync(receipt(f.dir)), false);
});

for (const kind of ['제어 중단', '실행 예외', '검증 실패', '출력 손상']) {
  test(kind + ' 시 첫 편만 보존하고 finish와 나머지 실행을 생략하며 임시 폴더를 정리한다', async t => {
    const f = fixture(t), second = f.make('둘째', '두 번째 영상의 캡션은 첫 번째와 다른 문장입니다');
    const calls = [];
    const report = await book.runCli(f.args('all', f.dir, second.dir), { runner: call => {
      calls.push(call);
      if (calls.length === 1) return verified(call);
      if (kind === '제어 중단') return verified(call) + '\nThis task space is no longer assigned';
      if (kind === '실행 예외') throw new Error('파일 입력 실패');
      if (kind === '출력 손상') return 'META_FB_VERIFY:{"count":1,';
      return 'META_FB_VERIFY:{"count":2,"facebook":true,"spaceId":51}';
    } });
    assert.equal(report.ok, false);
    assert.equal(calls.length, 2);
    assert.ok(calls.every(c => !c.script.includes('finish')));
    assert.equal(fs.existsSync(calls[0].root), false);
    assert.equal(json(receipt(f.dir)).판.length, 1);
    assert.equal(fs.existsSync(receipt(second.dir)), false);
    if (kind === '제어 중단') assert.match(report.error, /no longer assigned/);
  });
}
