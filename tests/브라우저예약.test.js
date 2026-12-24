'use strict';
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { runInNewContext, Script } = require('node:vm');
const { createHash } = require('node:crypto');
const { textShaOf, postTextSha } = require('../tools/게시장부.js');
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
    dateLabel: 'Dec 13, 2026', dayNum: '13', hour24: '14', ytDateStr: '2026. 12. 13.', ytTimeStr: '오후 2:00',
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
  assert.deepEqual(book.checkCaption(fb.caption, 'facebook', { allowFbExternalUrl: true }).errors, []);
  assert.deepEqual(book.checkCaption(fb.caption, 'tiktok').errors, []);
  assert.match(book.checkCaption('가'.repeat(4001), 'tiktok').errors.join(), /길이/);
  assert.match(book.checkCaption('짧다', 'facebook').errors.join(), /검색어/);
});

test('외부링크판단에 까닭을 적은 편만 페이스북 본문의 주소를 지나가게 한다', t => {
  const { opsRoot, make } = fixture(t);
  const { dir, folder } = make('주소 편', first + '\n사전예약 https://example.com/reserve');
  const file = path.join(folder, '준비.json'), prep = json(file);
  assert.match(book.inspectEpisode(dir, 'facebook', { opsRoot }).errors.join(), /외부 URL/);
  write(file, { ...prep, 외부링크판단: '' });
  assert.match(book.inspectEpisode(dir, 'facebook', { opsRoot }).errors.join(), /외부 URL/);
  write(file, { ...prep, 외부링크판단: '사전예약 주소를 본문에 둔다' });
  const job = book.inspectEpisode(dir, 'facebook', { opsRoot });
  assert.deepEqual(job.errors, []);
  assert.equal(job.externalUrl, true);
  assert.ok(job.textSha);
});

test('페이스북 본문의 우리 주소는 까닭 없이 지나가고, 섞여 있는 다른 사이트 주소는 그대로 막는다', t => {
  const { opsRoot, make } = fixture(t);
  const ours = first + '\n📣 Урьдчилан бүртгүүлэх: synk.im/reserve/?from=lab-facebook\n📝 https://www.synk.im/korean/topik-mock/?from=lab-facebook'
    + '\ntalk.synk.im-ээс, help@synk.im';
  const job = book.inspectEpisode(make('우리 주소 편', ours).dir, 'facebook', { opsRoot });
  assert.deepEqual(job.errors, []);
  assert.equal(job.externalUrl, false);
  for (const other of ['https://example.com/synk.im', 'synk.mn', 'synk.im.evil.com', 'notsynk.im', 'https://synk.im@evil.com', 'help@evil.com']) {
    const mixed = book.checkCaption(ours + '\n' + other, 'facebook');
    assert.match(mixed.errors.join(), /외부 URL/, other);
    assert.deepEqual(book.checkCaption(ours + '\n' + other, 'facebook', { allowFbExternalUrl: true }).errors, [], other);
  }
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
  for (const patch of [{ date: 'Dec 12, 2026' }, { time: '02:00' }, { schedule: false }, { zone: 'GMT+8' }, { zone: undefined }])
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
  assert.equal(rows[0].게시글지문, textShaOf({ caption: first + '\n다음 줄' }));
  assert.equal(rows[0].게시글지문, postTextSha(f.dir, 'lab-facebook'));
  assert.equal(rows[1].게시글지문, rows[0].게시글지문);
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

// 선택자를 실제로 가려 읽는 작은 DOM. 태그와 역할이 다르면 잡히지 않아서, 눌러도 소용없는 글을 고르면 시험이 깨진다.
function fakeDom() {
  const nodes = [];
  const one = (node, selector) => {
    const [, tag, rest] = selector.match(/^([a-z]*)(.*)$/i);
    if (tag && node.tagName !== tag.toUpperCase()) return false;
    return [...rest.matchAll(/\[([\w-]+)(?:="?([^"\]]*)"?)?\]|\.([\w-]+)/g)].every(([, name, value, className]) =>
      className ? node.className.split(' ').includes(className) : name in node.attrs && (value === undefined || node.attrs[name] === value));
  };
  const matches = (node, selector) => selector.split(',').some(part => {
    const steps = part.trim().split(/\s+/);
    if (!one(node, steps.pop())) return false;
    for (let up = node.parent; steps.length && up; up = up.parent) if (one(up, steps.at(-1))) steps.pop();
    return !steps.length;
  });
  const add = ({ tag = 'div', role, text = '', at = [0, 0, 100, 20], parent = null, className = '', attrs = {}, hidden = false, shown = () => true, ...own }) => {
    const node = {
      tagName: tag.toUpperCase(), parent, className, hidden, at, attrs: { ...(role && { role }), ...attrs },
      present: () => shown() && (!parent || parent.present()),
      get innerText() { return typeof text === 'function' ? text() : text; },
      get children() { return nodes.filter(n => n.parent === node && n.present()); },
      getAttribute: name => node.attrs[name] ?? null,
      setAttribute(name, value) { node.attrs[name] = value; },
      removeAttribute(name) { delete node.attrs[name]; },
      getClientRects: () => node.present() && !hidden ? [{}] : [],
      getBoundingClientRect: () => ({ x: at[0], y: at[1], width: at[2], height: at[3] }),
      matches: selector => matches(node, selector),
      closest(selector) { for (let up = node; up; up = up.parent) if (matches(up, selector)) return up; return null; },
      contains(other) { for (let up = other; up; up = up.parent) if (up === node) return true; return false; },
      querySelectorAll: selector => nodes.filter(n => n !== node && n.present() && node.contains(n) && matches(n, selector)),
      querySelector: selector => node.querySelectorAll(selector)[0] ?? null,
      scrollIntoView() {},
    };
    nodes.push(Object.assign(node, own));
    return node;
  };
  const document = {
    querySelectorAll: selector => nodes.filter(n => n.present() && matches(n, selector)),
    querySelector: selector => document.querySelectorAll(selector)[0] ?? null,
    elementFromPoint: (x, y) => nodes.findLast(({ at, hidden, present }) => present() && !hidden &&
      x >= at[0] && x <= at[0] + at[2] && y >= at[1] && y <= at[1] + at[3]) ?? null,
    get body() { return { innerText: nodes.filter(n => n.present() && !n.hidden && !n.parent).map(n => n.innerText).join('\n') }; },
    // 그림은 회색 한 값으로 나타낸다. 값이 없는 그림은 다른 서버에서 와서 화소를 읽을 수 없는 그림이다.
    createElement() {
      let color;
      return { getContext: () => ({
        drawImage(image) { color = typeof image.color === 'function' ? image.color() : image.color; },
        getImageData(x, y, width, height) {
          if (color === undefined) throw new Error('SecurityError');
          return { data: new Uint8ClampedArray(width * height * 4).fill(color) };
        },
      }) };
    },
  };
  return { add, document };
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
  await checkFacebookCover(t, [
    ['100%', '이미지 업로드'], ['이미지 업로드', '사진 업로드'],
    ['100%', '이미지 업로드', false, 'radio'], ['100%', '사진 업로드', false, 'label'],
    ['100%', '이미지 업로드', '가려진 단추 이미지 업로드'],
    ['100%', '이미지 업로드', '파일 선택 시간 초과'], ['100%', '이미지 업로드', '표지 파일 설정 실패'], [null],
    ['100%', '이미지 업로드', '올린 그림 미확인'],
    ['100%', '이미지 업로드', '영상 선택 시간 초과'],
  ]);
});

for (const layout of ['중첩', '리렌더']) {
  test('Facebook 표지 탭 ' + layout + ' 후 120px 아래에 별도 버튼이 생길 때까지 클릭을 보류한다', async t => {
    await checkFacebookCover(t, [['100%', '이미지 업로드']], layout);
  });
}

// 2026-12-22에 본 Business Suite 썸네일 칸. 추천 썸네일을 다 뽑은 뒤에야 탭이 생기고,
// 탭을 누르면 같은 글이 왼쪽 제목과 오른쪽 링크로 함께 나오며, 파일 창은 링크만 연다.
async function runFacebookThumbnail(t, { tabAfter = 80000, imageAfter = 200, kind = { tag: 'a', role: 'link' } } = {}) {
  const f = fixture(t), actions = [], warnings = [];
  let waited;
  const report = await book.runCli(f.args('facebook', f.dir), { runner: async ({ script, stage }) => {
    if (!stage) return '';
    const page = listing([]), evaluate = page.evaluate, { add, document } = fakeDom();
    let composer = false, now = 0, uploadedAt = Infinity, tabAt = Infinity, coverAt = Infinity, chooser, output;
    const word = '이미지 업로드';
    add({ text: () => now < uploadedAt ? '93%' : '100% 저작권이 있는 콘텐츠 확인 중 • 선택 사항' });
    add({ text: '썸네일' });
    const video = add({ role: 'button', text: '동영상 추가', at: [134, 419, 125, 36] });
    const tab = add({ role: 'button', text: word, at: [374, 444, 119, 36], shown: () => now >= uploadedAt + tabAfter });
    add({ tag: 'span', text: word, at: [390, 452, 87, 20], parent: tab });
    const title = add({ text: word, at: [150, 504, 117, 20], shown: () => now >= tabAt });
    add({ role: 'presentation', at: [150, 504, 16, 16], parent: title });
    add({ role: 'heading', text: word, at: [174, 504, 93, 20], parent: title });
    const link = add({ ...kind, text: () => now < coverAt ? word : '이미지 변경', at: [743, 504, 87, 20], shown: () => now >= tabAt });
    add({ tag: 'img', src: 'blob:cover', naturalWidth: 1080, at: [152, 530, 84, 150], shown: () => now >= coverAt + imageAfter });
    add({ tag: 'img', src: 'blob:other', naturalWidth: 400, at: [900, 700, 40, 40] }); // 전부터 있던 다른 그림
    page.goto = url => { composer = url.includes('reels_composer'); };
    page.waitForTimeout = ms => { now += ms; };
    page.waitForFileChooser = ({ timeout }) => new Promise((resolve, reject) => { chooser = { resolve, reject, timeout }; });
    page.mouse.click = (x, y) => {
      if (x === 1 || (x === 280 && y === 120)) return; // 게시 위치와 바깥 여백
      const hit = document.elementFromPoint(x, y);
      const target = [video, tab, link].find(node => node.contains(hit));
      actions.push(target === video ? '동영상 추가' : target === tab ? '탭' : target === link ? '링크' : '눌리지 않는 글');
      if (target === tab) tabAt = now;
      if (!chooser) return;
      if (target === video || target === link) chooser.resolve({ setFiles(file) {
        actions.push(path.basename(file));
        if (target === video) uploadedAt = now + 16000;
        else coverAt = now;
      } });
      else {
        now += chooser.timeout;
        chooser.reject(Object.assign(new Error('waiting for file chooser timeout'), { name: 'TimeoutError' }));
      }
      chooser = null;
    };
    page.evaluate = (fn, arg) => {
      if (!composer) return evaluate(fn, arg);
      if (uploadedAt < Infinity || arg?.label === '동영상 추가') return runInNewContext('(' + fn + ')(arg)', { document, arg });
      if (arg === 'ig' || arg === 'fb') return { skip: true };
      if (arg?.selector) return { x: 1, y: 1 };
      return arg ? true : '[data-synk-placement]';
    };
    page.waitForSelector = selector => {
      waited = now - uploadedAt;
      mockFacebookSubmission(page, stage, actions, selector);
    };
    await runInNewContext('(async () => {\n' + script + '\n})()', {
      Date: { now: () => now }, taskSpace: () => ({ page: () => page }),
      console: { warn: message => warnings.push(message), log: message => { output = message; } },
    });
    return output;
  } });
  return { report, actions, warnings, waited, row: report.ok && json(receipt(f.dir)).판[0] };
}

test('Facebook 썸네일 칸이 80초 뒤에 생겨도 제목이 아닌 링크로 표지를 넣고 coverSkipped를 남기지 않는다', async t => {
  const submitted = ['캡션', '다음', '다음', '예약', '예약'];
  const placed = ['동영상 추가', 'video.mp4', '탭', '링크', 'cover.png', ...submitted];
  // 둘째 단추가 링크가 아니라 label이나 단추로 바뀌어도 같은 범위에서 고르고 확인한다.
  for (const [tabAfter, kind] of [[0], [80000], [590000], [0, { tag: 'label' }], [0, { role: 'button' }]]) {
    const { report, actions, warnings, waited, row } = await runFacebookThumbnail(t, { tabAfter, kind });
    assert.equal(report.ok, true, report.error);
    assert.deepEqual(actions, placed);
    assert.deepEqual(warnings, []);
    assert.ok(waited < tabAfter + 20000, '썸네일 칸이 뜨면 바로 넘어간다 ' + waited);
    assert.equal('coverSkipped' in row || '표지빠짐' in row, false);
  }
  // 파일을 골랐어도 올린 그림이 끝내 뜨지 않으면 표지가 들어갔다고 적지 않는다.
  const unseen = await runFacebookThumbnail(t, { imageAfter: Infinity });
  assert.equal(unseen.report.ok, true, unseen.report.error);
  assert.deepEqual(unseen.actions, placed);
  assert.equal(unseen.warnings.length, 1);
  assert.equal(unseen.row.coverSkipped, true);
  assert.deepEqual(unseen.row.표지빠짐, { 때: unseen.row.기록시각, 까닭: '올린 표지가 화면에 뜨지 않음' });
  const missing = await runFacebookThumbnail(t, { tabAfter: Infinity });
  assert.equal(missing.report.ok, true, missing.report.error);
  assert.deepEqual(missing.actions, ['동영상 추가', 'video.mp4', ...submitted]);
  assert.ok(missing.waited >= 600000 && missing.waited < 610000, '10분만 기다린다 ' + missing.waited);
  assert.equal(missing.row.coverSkipped, true);
  assert.equal(missing.row.표지빠짐.까닭, '썸네일 칸이 10분 안에 나오지 않음');
});

test('Facebook 표지 탭이나 별도 업로드 버튼이 없으면 첫 프레임으로 캡션 입력부터 예약 확인까지 마친다', async t => {
  await checkFacebookCover(t, [['100%', null]]);
  await checkFacebookCover(t, [['100%', null]], '탭 없음');
});

async function checkFacebookCover(t, cases, layout, verify) {
  const tabDelay = 80000, buttonDelay = 10000;
  const skipped = why => 'Facebook 표지를 넣지 못함(' + why + '). 페이스북이 영상에서 고른 장면이 표지가 됩니다.';
  const results = [];
  for (const [ready, label, failure, radio] of cases) {
    const blocked = failure === '가려진 단추 이미지 업로드';
    const f = fixture(t);
    const actions = [], warnings = [];
    let now = 0, started, tabAt, coverAt, waiting = false;
    const report = await book.runCli(f.args('facebook', f.dir), { runner: async ({ script, stage }) => {
      if (!stage) return '';
      const page = listing([]);
      const evaluate = page.evaluate;
      let composer = false, marked;
      page.goto = url => { composer = url.includes('reels_composer'); };
      page.waitForTimeout = ms => {
        if (tabAt === now) assert.equal(ms, 1500);
        now += ms;
      };
      page.waitForFileChooser = ({ timeout }) => {
        // 필수 영상은 30초, 선택 사항인 표지는 8초만 파일 선택 창을 기다린다.
        assert.equal(timeout, started == null ? 30000 : 8000);
        assert.equal(marked, started == null ? video : button, '업로드 버튼을 찾은 뒤에만 선택기를 기다린다');
        waiting = true;
        if (started != null && failure === '파일 선택 시간 초과') return Promise.reject(new Error(failure));
        if (started == null && failure === '영상 선택 시간 초과') return Promise.reject(new Error(failure));
        return { setFiles(file) {
          assert.equal(waiting, false, '파일 선택 창을 먼저 기다린 뒤 한 번만 클릭해야 한다');
          if (file === stage.cover && failure === '표지 파일 설정 실패') throw new Error(failure);
          actions.push(path.basename(file));
          if (file === stage.video) started = now;
          else coverAt = now;
        } };
      };
      page.mouse.click = (x, y) => {
        if (x === 1 || (x === 280 && y === 120)) return; // 게시 위치와 바깥 여백
        if (layout && tabAt == null && started != null) {
          assert.deepEqual([x, y], [20, 20]);
          actions.push('탭');
          tabAt = now;
          if (layout === '리렌더') marked = null;
          return;
        }
        if (x !== 40) {
          assert.deepEqual([x, y], layout ? [20, 140] : [120, 20]);
          assert.ok(now - tabAt >= buttonDelay);
          actions.push('버튼');
        }
        assert.ok(waiting);
        waiting = false;
      };
      const upload = (x, innerText = '이미지 업로드', children = 0, width = 40, y = 0) => ({
        innerText, children: Array(children), getClientRects: () => [{}], getAttribute: () => null,
        closest: () => null, querySelector: () => null, matches: () => true, contains(node) { return node === this; },
        setAttribute() { marked = this; }, removeAttribute() {}, scrollIntoView() {},
        getBoundingClientRect: () => ({ x, y, width, height: 40 }),
        click() {
          assert.equal(this, radio ? span : tab, '파일 선택 버튼은 DOM 클릭 금지');
          actions.push('탭');
          tabAt = now;
        },
      });
      const video = upload(29, '동영상 추가', 2, 22);
      const tab = upload(0, '이미지 업로드', 2), button = upload(layout ? 0 : 100, label, 2, 40, layout ? 120 : 0);
      const wrapper = upload(250, label, 3);
      if (label === '사진 업로드') button.closest = selector => selector.includes('[role=button]') ? wrapper : null;
      const decoys = text => [upload(300, text, 3), upload(400, text, 0, 20)];
      const newTab = { ...upload(0), getAttribute: name => name === 'role' ? 'tab' : null };
      const span = { ...upload(5), closest: selector => !radio || selector.includes(radio === 'radio' ? '[role=radio]' : 'label') ? tab : null };
      if (radio) {
        tab.children = Array(3);
        tab.getAttribute = name => name === 'role' && radio === 'radio' ? 'radio' : null;
        button.closest = selector => selector.includes('[role=button]') ? button : null;
      }
      const hidden = { ...upload(200), checkVisibility: () => false };
      const nested = [tab, upload(4), upload(8), upload(55)];
      if (layout) {
        nested.forEach((el, i) => {
          el.children = nested.slice(i + 1, i + 2);
          el.contains = node => nested.includes(node, i);
        });
        button.getAttribute = key => key === 'role' ? 'button' : null;
        button.closest = selector => selector.includes('[role=button]') ? button : null;
      }
      const replacement = upload(23);
      replacement.closest = selector => selector.includes('[role=button]') ? replacement : null;
      const tabShown = () => layout !== '탭 없음' && (ready === '이미지 업로드' || now - started >= 122600 + tabDelay);
      const document = {
        body: { get innerText() {
          const elapsed = now - started;
          if (elapsed < 400) return '50%';
          if (elapsed < 800) return '100% 업로드 중';
          if (!ready || elapsed < 119600) return '이미지 업로드 UPLOADING';
          return ready + (tabShown() ? ' 이미지 업로드' : '');
        } },
        querySelectorAll(selector) {
          if (selector === 'img') return coverAt == null ? [] : [{ src: 'blob:cover', naturalWidth: 1080, getClientRects: () => [{}] }];
          // 둘째 단추와 바뀐 글은 같은 글의 제목을 집지 않도록 누를 수 있는 요소에서만 찾는다.
          assert.deepEqual(selector.split(/,\s*/).sort(), (tabAt == null ? ['div', 'span', 'label', '[role=radio]', 'button', '[role=button]']
            : ['a', 'label', '[role=radio]', '[role=tab]', '[role=option]', 'button', '[role=button]']).sort());
          if (coverAt != null) return [{ innerText: failure === '올린 그림 미확인' ? label : '이미지 변경', getClientRects: () => [{}] }];
          if (started == null) return [video, ...decoys('동영상 추가')];
          if (tabAt == null) {
            assert.ok(now - started >= 122600, '완료 표시와 3초 대기를 모두 확인해야 한다');
            if (!tabShown()) return [];
            if (layout) return nested;
            return radio ? [hidden, tab, span] : [...decoys(), tab];
          }
          assert.ok(now - tabAt >= 1500);
          if (layout) {
            // 표시가 사라진 직후에는 탭 하나만, 이어서 같은 탭의 중간 좌표에 자식이 붙는다.
            if (layout === '리렌더' && now - tabAt < 3000) return [replacement];
            const first = layout === '리렌더' ? [replacement, upload(56), upload(40)] : [...nested, upload(12)];
            if (now - tabAt < buttonDelay) return first;
            return [button, upload(6, label, 0, 40, 120), ...first];
          }
          if (radio) {
            if (now - tabAt < buttonDelay) return [tab, span];
            if (radio === 'label') {
              marked = null;
              return [button];
            }
            return [tab, span, upload(50), button];
          }
          if (!label || now - tabAt < buttonDelay) return [tab, span, upload(0), hidden, ...decoys()];
          if (label === '사진 업로드') {
            marked = null;
            return [wrapper, button, newTab, ...decoys(label)];
          }
          return [upload(50), button, tab, span, hidden, ...decoys(label)];
        },
        querySelector: () => marked,
        elementFromPoint(x, y) {
          if (layout && x === 20) return y === 140 ? button : tab;
          return x === 40 ? video : x === 120 && !blocked ? button : { closest: () => null, contains: () => false };
        },
      };
      page.evaluate = (fn, arg) => {
        if (!composer) return evaluate(fn, arg);
        if (started != null || arg?.label === '동영상 추가') return runInNewContext('(' + fn + ')(arg)', { document, arg });
        if (arg === 'ig' || arg === 'fb') return { skip: true };
        if (arg?.selector) return { x: 1, y: 1 };
        return arg ? true : '[data-synk-placement]';
      };
      page.waitForSelector = selector => {
        if (failure === '올린 그림 미확인') assert.equal(now - coverAt, 60000);
        else if (coverAt != null) assert.equal(now, coverAt, '올린 그림이 뜨면 더 기다리지 않는다');
        if (label) throw new Error('본문 입력 진입');
        assert.equal(selector, '[contenteditable=true][role=textbox]');
        if (tabAt == null) assert.equal(now - started - 122600, 600000);
        else assert.equal(now - tabAt - 1500, 12000);
        mockFacebookSubmission(page, stage, actions, selector, verify);
      };
      let output;
      // Infinity처럼 JSON으로 옮길 수 없는 값은 optsSource로 그대로 넣는다.
      const optsSource = verify?.optsSource ?? (verify?.opts && JSON.stringify(verify.opts));
      if (optsSource) script = script.replace(/(bookFacebook\(task\.page\("p1"\), .*)\);/, (_, call) => call + ', ' + optsSource + ');');
      await runInNewContext('(async () => {\n' + script + '\n})()', {
        Date: { now: () => now }, taskSpace: () => ({ page: () => page }),
        console: { warn: message => warnings.push(message), log: message => { output = message; } },
      });
      return output;
    } });
    if (verify) {
      results.push({ report, actions, f });
      continue;
    }
    if (label && !failure) {
      assert.equal(report.error, '본문 입력 진입');
      assert.deepEqual(actions, ['video.mp4', '탭', '버튼', 'cover.png']);
    } else if (failure === '영상 선택 시간 초과') {
      // 필수 영상은 선택 사항이 아니므로 시간 초과를 건너뛰지 않고 예약 전체를 멈춘다.
      assert.ok(report.error?.startsWith(failure), report.error);
      assert.deepEqual(actions, []);
      assert.deepEqual(warnings, []);
      assert.equal(waiting, false);
    } else if (failure === '파일 선택 시간 초과' || failure === '올린 그림 미확인') {
      // 표지 버튼을 눌러도 선택 창이 열리지 않거나 올린 그림이 뜨지 않으면 예약을 멈추지 않고 첫 프레임으로 본문 입력까지 간다.
      assert.equal(report.error, '본문 입력 진입');
      assert.deepEqual(actions, ['video.mp4', '탭', '버튼', ...(coverAt == null ? [] : ['cover.png'])]);
      assert.deepEqual(warnings, [skipped(coverAt == null ? '표지 파일 창을 열지 못함' : '올린 표지가 화면에 뜨지 않음')]);
      assert.equal(waiting, false);
    } else if (failure) {
      assert.ok(report.error?.startsWith(failure), report.error);
      assert.deepEqual(actions, ['video.mp4', '탭', ...(blocked ? [] : ['버튼'])]);
      assert.deepEqual(warnings, []);
      assert.equal(waiting, false);
    } else if (ready) {
      assert.equal(report.ok, true, report.error);
      assert.deepEqual(actions, ['video.mp4', ...(layout === '탭 없음' ? [] : ['탭']), '캡션', '다음', '다음', '예약', '예약']);
      const why = layout === '탭 없음' ? '썸네일 칸이 10분 안에 나오지 않음' : '표지 파일 창을 열지 못함';
      assert.deepEqual(warnings, [skipped(why)]);
      const row = json(receipt(f.dir)).판[0];
      assert.deepEqual([row.coverSkipped, row.표지빠짐], [true, { 때: row.기록시각, 까닭: why }]);
      assert.equal(waiting, false);
    } else {
      assert.match(report.error, /대기 시간 초과 Facebook 영상 업로드/);
      assert.equal(now - started, 120000);
      assert.deepEqual(actions, ['video.mp4']);
    }
  }
  return results;
}

function mockFacebookSubmission(page, stage, actions, captionSelector, verify) {
  let caption, button, focus;
  const fields = new Map();
  page.waitForSelector = () => {};
  page.click = selector => { focus = selector; };
  page.keyboard.type = value => fields.set(focus, value);
  page.evaluate = (fn, arg) => {
    if (arg?.caption) {
      assert.equal(focus, captionSelector);
      assert.equal(arg.caption, stage.caption);
      caption = arg.caption;
      actions.push('캡션');
      return;
    }
    if (arg === captionSelector) return caption;
    if (arg?.label) {
      button = arg.label;
      return 'retry' in arg ? { x: 10, y: 10 } : true;
    }
    if (arg?.period) {
      // 실제 주입 코드가 넘긴 읽기 함수를 그대로 쓰되, 입력한 값만 담은 칸으로 읽게 한다.
      fields.set(arg.period, stage.slot.ampm);
      const document = {
        querySelector: s => s === '[data-synk-book-target]'
          ? { innerText: '예약', getAttribute: () => null }
          : fields.has(s) ? { value: fields.get(s) } : null,
        querySelectorAll: () => [{}],
      };
      const result = runInNewContext('(' + fn + ')(arg)', { document, arg });
      if (arg.final) assert.deepEqual([...result.values], [stage.slot.dateIso, stage.slot.ampm, stage.slot.hour12, stage.slot.minute]);
      return result;
    }
    if (typeof arg === 'string' && arg.includes('오전')) {
      fields.set(arg, stage.slot.ampm);
      return stage.slot.ampm;
    }
    if (arg?.includes('placeholder')) return 1;
    return runInNewContext('(' + fn + ')()', { document: { body: { innerText: '릴스 예약됨' } } });
  };
  page.mouse.click = () => actions.push(button);
  const row = stage.caption + ' ' + stage.slot.dateIso;
  const kinds = { 0: [], 1: [row], 2: [row, row], instagram: [row + ' Instagram'] };
  const goto = url => {
    assert.match(url, /scheduled_posts/);
    if (!verify) return Object.assign(page, listing([row]));
    assert.ok(verify.rows.length, '정해진 횟수보다 많이 목록을 확인함');
    const kind = verify.rows.shift();
    actions.push('목록 ' + kind);
    // 목록을 새로 열 때마다 다음 회차 결과로 바꾸고, 재조회 사이의 대기를 기록한다.
    Object.assign(page, listing(kinds[kind]), { goto, waitForTimeout: ms => actions.push('대기 ' + ms) });
  };
  page.goto = goto;
}

test('Facebook 예약 직후 목록에 늦게 잡히면 기다렸다 다시 확인하고 중복이나 다른 계정은 바로 막는다', async t => {
  const submitted = ['video.mp4', '탭', '캡션', '다음', '다음', '예약', '예약'];
  // 검색마다 결과를 3초 기다린 뒤 읽는다.
  const list = kind => ['목록 ' + kind, '대기 3000'];
  const run = async (rows, opts = { verifyDelayMs: 0 }, optsSource) => {
    const verify = { rows: [...rows], opts, optsSource };
    const [result] = await checkFacebookCover(t, [['100%', null]], undefined, verify);
    assert.deepEqual(verify.rows, [], '정해진 횟수만큼 목록을 확인함');
    return result;
  };
  const late = await run([0, 1]);
  assert.equal(late.report.ok, true, late.report.error);
  assert.deepEqual(late.actions, [...submitted, ...list(0), '대기 0', ...list(1)]);
  assert.equal(json(receipt(late.f.dir)).판[0].coverSkipped, true);
  // 기본값은 8초씩 세 번까지 확인하고, 끝내 없으면 영수증 없이 멈춘다.
  const missing = await run([0, 0, 0], null);
  assert.match(missing.report.error, /facebook 예약 목록 확인 실패/);
  assert.deepEqual(missing.actions, [...submitted, ...list(0), '대기 8000', ...list(0), '대기 8000', ...list(0)]);
  assert.equal(fs.existsSync(receipt(missing.f.dir)), false);
  // 재조회 횟수는 4나 Infinity를 넘겨도 세 번까지만 늘어난다.
  for (const source of ['{ verifyDelayMs: 0, verifyAttempts: 4 }', '{ verifyDelayMs: 0, verifyAttempts: Infinity }']) {
    const capped = await run([0, 0, 0], null, source);
    assert.match(capped.report.error, /facebook 예약 목록 확인 실패/, source);
    assert.deepEqual(capped.actions, [...submitted, ...list(0), '대기 0', ...list(0), '대기 0', ...list(0)], source);
  }
  for (const kind of [2, 'instagram']) {
    const wrong = await run([kind]);
    assert.match(wrong.report.error, /facebook 예약 목록 확인 실패/);
    assert.deepEqual(wrong.actions, [...submitted, ...list(kind)]);
    assert.equal(fs.existsSync(receipt(wrong.f.dir)), false);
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
async function runTikTok(t, target, hits, coverPolls = 0, confirmByMessage = false, scene = {}) {
  const f = fixture(t);
  const files = [];
  const actions = [];
  const coverEvents = [];
  let saving = false, now = 0;
  // 영상은 넣고 22초 뒤에 다 올라간다. 앞 실행이 남긴 쪽에는 이미 올라가 있다.
  let uploadedAt = scene.leftover ? 0 : Infinity;
  let active = false, scrolls = 0;
  // 작업 공간의 쪽에 남는 값은 호출이 나뉘어도 이어진다.
  const dataset = scene.dataset ?? {};
  const clicks = [], calls = [];
  const wrapper = {};
  const label = target === 'post' ? 'Schedule' : target;
  const el = {
    innerText: label, getClientRects: () => [{}], getAttribute: () => null, matches: () => true,
    closest: s => s.includes('role=radio') ? wrapper : null, querySelector: () => null,
    setAttribute() {}, removeAttribute() {}, contains: node => node === el || node.child,
    checkVisibility: () => !scene.elHidden,
    scrollIntoView({ block, inline }) { scrolls++; actions.push([block, inline]); },
    getBoundingClientRect: () => ({ x: scene.x ?? 0, y: scrolls * 10, width: 80, height: 20 }),
    click() {
      actions.push('DOM');
      if (label === 'Save') saving = true;
    },
  };
  // 좁은 창 시험: 뷰포트 크기(스크롤바를 뺀 documentElement 폭 포함)와 열린 모달의 구성, 가시성을 정한다.
  const viewport = { innerWidth: scene.innerWidth ?? 1280, innerHeight: 800 };
  const documentElement = scene.clientWidth ? { clientWidth: scene.clientWidth, clientHeight: 800 } : undefined;
  const modal = (inside, zIndex = '0', hidden = false, style = {}) => ({
    getClientRects: () => [{}], contains: node => inside && node === el,
    checkVisibility: () => !hidden, style: { zIndex, ...style },
  });
  const openModals = {
    trailing: () => [modal(true), modal(false)], // 표지 모달 뒤에 열린 확인 모달
    higher: () => [modal(false, '200'), modal(true, '100')], // z-index가 더 높은 선행 모달
    lower: () => [modal(false, '50'), modal(true, '100')], // z-index가 더 낮은 선행 모달
    nestedAlert: () => [modal(true, '100'), modal(false, '0', false, { role: 'alertdialog' })], // 표지 모달 안쪽 alertdialog
    portal: () => [modal(false, '0'), modal(false, '0'), modal(true, '100')], // 포털 래퍼와 그 안의 다른 모달
    wrapped: () => [modal(true, '0'), modal(true, '100')], // 표지 모달을 감싼 조상과 자손 dialog
    hiddenOther: () => [modal(false, '999', true), modal(true, '100')], // 숨겨진 다른 모달
    transparentOther: () => [modal(true, '100'), modal(false, '999', false, { opacity: '0' })], // 투명한 다른 모달
    hidden: () => [modal(true, '0', true)],
    transparent: () => [modal(true, '0', false, { opacity: '0' })],
  }[scene.modals]?.() ?? [modal(true)];
  const getComputedStyle = node => node.style ?? {};
  // 제출 단추 안의 span도 같은 Schedule 문구로 먼저 검색될 수 있다.
  const postText = {
    ...el,
    closest: s => s === '[data-e2e="post_video_button"]' ? postText : null,
    setAttribute() { assert.fail('예약 선택지 대신 제출 단추를 선택함'); },
  };
  const controls = {
    querySelectorAll: s => s.includes('[aria-modal=true]') ? openModals : target === 'Schedule' ? [postText, el] : [el],
    querySelector: () => el, documentElement,
    elementFromPoint() {
      const hit = hits.shift();
      assert.ok(hit, '예상보다 많은 좌표 검사');
      if (hit === 'none') return null;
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
  const report = await book.runCli(f.args('tiktok', f.dir), { runner: async ({ script, stage, space }) => {
    calls.push({ script, stage, space });
    if (!stage) return '';
    if (scene.leftover) dataset.synkForm = scene.leftover === 'same' ? stage.form : scene.leftover;
    if (scene.submitted) dataset.synkSubmitted = '1';
    const old = first + ' Dec 12, 14:00';
    const before = listing([old]), after = listing([old, first + ' Dec 13, 14:00']);
    const cover = {
      closest: () => ({ getClientRects: () => [{}] }),
      setAttribute(name, id) { this.selector = '[' + name + '="' + id + '"]'; },
    };
    const document = {
      body: { get innerText() {
        if (now < uploadedAt) return '5.57MB/24.79MB\n10 seconds left\n22.48%\nChecks can only start after the file is uploaded.';
        return this.done ?? 'Uploaded（24.79MB）\n' + (scene.checks?.(now, clicks) ?? 'No issues found. No issues found.');
      } },
      documentElement: { dataset },
      querySelector: () => null,
      querySelectorAll: () => [cover],
    };
    // 목록부터 보지 않는 스크립트는 이미 채워 둔 올리기 쪽에서 잇는다.
    let current = /await bookTikTok\(task/.test(script) ? before : null, currentLabel, confirmedAt;
    let wheels = 0, currentPost = false;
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
          clicks.push([currentLabel, currentPost, now]);
          if (active) actions.push([x, y]);
        },
      },
      setInputFiles(s, [file]) {
        single(s);
        if (file === stage.cover) {
          assert.equal(s, '[data-synk-target="cover"]');
          assert.equal(s, cover.selector);
        } else uploadedAt = now + 22000;
        files.push(path.basename(file));
      },
      evaluate(fn, arg) {
        if (fn.name === 'tikTokForm') return runInNewContext('(' + fn + ')(arg)', { document, arg });
        // 표지 창 읽기 자체는 아래 실제 화면 구조 시험이 본다. 여기서는 순서만 본다.
        if (fn.name === 'tikTokCoverDom') {
          assert.equal(saving, ['closed', 'saved'].includes(arg.action));
          if (arg.action !== 'closed') return arg.action === 'ready' ? scene.coverReady ?? 'file' : true;
          const count = Math.min(2, Math.max(0, coverPolls--));
          coverEvents.push(count);
          return !count;
        }
        // 새 예약은 마지막 스크롤 이후에만 목록에 나타난다.
        if (current) return (wheels === 16 ? current : before).evaluate(fn, arg);
        if (arg?.id === 'cover') return runInNewContext('(' + fn + ')(arg)', { document, arg });
        if (arg?.caption) return;
        if (arg === 'div.public-DraftEditor-content') return (dataset.synkForm && scene.caption) || stage.caption;
        if (arg?.selector) {
          currentLabel = arg.label;
          currentPost = arg.selector.includes('post_video_button');
          if (arg.label === 'Schedule') saving = false;
          active = arg.label === label && (target === 'post') === arg.selector.includes('post_video_button');
          if (active && 'retry' in arg) {
            if (label === 'Save') {
              assert.equal(arg.selector, '[role=dialog] button,[role=dialog] [role=button],.TUXModal button,.TUXModal [role=button]');
              // 표지 Save만 화면 밖 모달 전용 허용을 받고, 일반 DOM 클릭 허용은 받지 않는다.
              assert.equal(arg.allowOffscreenModalDomClick, true);
              assert.equal(arg.allowDomClick, false);
            } else assert.equal(arg.allowOffscreenModalDomClick, false);
            if (scene.noDom) arg = { ...arg, allowDomClick: false, allowOffscreenModalDomClick: false };
          }
          return active ? runInNewContext('(' + fn + ')(arg)', { document: controls, arg, window: viewport, getComputedStyle }) : { x: 10, y: 20 };
        }
        if (fn.name === 'dialogAction') {
          if (!confirmByMessage) return null;
          if (!arg) return { text: 'Ready?', buttons: ['Schedule'] };
          assert.equal(arg.button, 'Schedule');
          document.body.done = 'Your video has been scheduled';
          return true;
        }
        if (String(fn).includes('const radio')) return { date: stage.slot.dateLabel, time: '14:00', zone: 'GMT+9', schedule: true, ...scene.pre };
        if (String(fn).includes('AI-generated content')) return true;
        return runInNewContext('(' + fn + ')(arg)', { document, location, arg });
      },
    };
    const log = [];
    await runInNewContext('(async () => {\n' + script + '\n})()', {
      Date: class extends Date { static now() { return now; } },
      listTaskSpaces: () => scene.spaces ?? [],
      taskSpace: id => ({ page: () => page, spaceId: typeof id === 'number' ? id : 81 }), console: { log: line => log.push(line) },
    });
    return log.join('\n');
  } });
  return { f, files, report, actions, coverEvents, clicks, calls, posts: clicks.filter(c => c[1]), dataset, uploadedAt };
}

test('TikTok은 검사 칸 안내의 uploaded가 아니라 완료 표시를 보고 표지 창을 열며, 파일 칸이 없을 때만 Upload cover를 누른다', async t => {
  for (const [coverReady, steps] of [['file', ['Edit cover', 'Save']], ['tab', ['Edit cover', 'Upload cover', 'Save']]]) {
    const { report, clicks, uploadedAt } = await runTikTok(t, 'post', ['child'], 0, false, { coverReady });
    assert.equal(report.ok, true, report.error);
    assert.ok(clicks[0][2] >= uploadedAt, '영상이 다 올라간 뒤에 표지 창을 연다');
    assert.deepEqual(clicks.slice(0, steps.length).map(([label]) => label), steps);
  }
});

// 2026-12-22에 본 TikTok Studio 표지 창. 준비될 때까지 비어 있고, 「Upload cover」 글은 영상 장면 띠까지 감싼 아래 줄의 글이며,
// 표지를 넣으면 작은 그림이 먼저 뜨고 큰 미리보기는 늦게 바뀐다. 큰 미리보기가 바뀌기 전에 저장하면 닫히는 데 오래 걸린다.
// frame은 영상에서 저절로 뽑힌 장면의 밝기다. 표지(40)와의 차이는 실측한 편이 32, 표지와 가장 닮은 편이 7이었다.
function tikTokCoverScene(t, { readyAfter = 45000, thumbAfter = 700, previewAfter = 8500, frame = 72, canvas = true, tabbed = false, saved = {} } = {}) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ['Date'] });
  const { add, document } = fakeDom(), window = {}, events = [];
  const cover = 40;
  let openAt = Infinity, fileAt = Infinity, closeAt = Infinity, tabOpen = !tabbed, changed, waited;
  const after = (at, ms = 0) => Date.now() >= at + ms;
  const ready = () => after(openAt, readyAfter);
  const box = add({ attrs: { 'data-e2e': 'cover_container' }, text: 'Cover\nEdit cover', at: [300, 400, 140, 190] });
  add({ tag: 'img', src: 'blob:auto', naturalWidth: 729, naturalHeight: 972, color: frame, parent: box, shown: () => !after(closeAt) });
  add({ tag: 'img', src: saved.src ?? 'blob:saved', naturalWidth: 486, naturalHeight: 648, color: saved.color ?? cover, parent: box, shown: () => after(closeAt) });
  const edit = add({ tag: 'span', text: 'Edit cover', at: [307, 555, 120, 20], parent: box });
  const dialog = add({ role: 'dialog', at: [32, 32, 1410, 860], shown: () => after(openAt) && !after(closeAt),
    text: () => ['Edit cover', 'Cancel', 'Save', ...(ready() ? ['Upload cover', 'JPG, JPEG or PNG'] : [])].join('\n') });
  const save = add({ tag: 'button', text: 'Save', at: [1341, 44, 88, 32], parent: dialog });
  const inside = (options, shown = () => true) => add({ parent: dialog, ...options, shown: () => ready() && shown() });
  const drawn = () => !canvas || after(fileAt, previewAfter);
  inside({ tag: 'canvas', width: 1152, height: 648, color: () => drawn() ? cover : frame, at: [440, 200, 589, 331] }, () => canvas);
  inside({ tag: 'canvas', width: 486, height: 648, color: () => after(fileAt, thumbAfter) ? cover : frame, at: [1260, 300, 76, 101] }, () => canvas);
  inside({ tag: 'img', naturalWidth: 460, naturalHeight: 400, at: [100, 300, 230, 60] }); // 화소를 읽을 수 없는 다른 서버 그림
  const tab = inside({ role: 'tab', text: 'Upload cover', at: [600, 740, 120, 30] }, () => tabbed);
  const bottom = inside({ text: () => tabbed ? '' : 'Upload cover', at: [430, 780, 630, 60] });
  const strip = inside({ tag: 'canvas', width: 643, height: 78, color: cover, at: [530, 784, 429, 52], parent: bottom });
  const input = inside({ tag: 'input', attrs: { type: 'file' }, hidden: true, parent: bottom,
    addEventListener(name, run) { assert.equal(name, 'change'); changed = run; } }, () => tabOpen && !after(fileAt));
  inside({ tag: 'img', naturalWidth: 1080, naturalHeight: 1920, color: cover, at: [990, 784, 39, 52], parent: bottom }, () => after(fileAt, thumbAfter));
  const page = {
    evaluate: (fn, arg) => runInNewContext('(' + fn + ')(arg)', { document, window, arg,
      createImageBitmap: async file => ({ width: 1080, height: 1920, color: file.color }) }),
    waitForTimeout: ms => t.mock.timers.tick(ms),
    async setInputFiles(selector, [file]) {
      assert.equal(document.querySelector(selector), input);
      events.push(file);
      input.files = [{ color: cover }];
      await changed();
      fileAt = Date.now();
    },
    mouse: { click(x, y) {
      const hit = document.elementFromPoint(x, y);
      const target = [edit, save, tab, strip, bottom].find(node => node.contains(hit));
      events.push(target === strip ? '장면 띠' : target.innerText);
      if (target === edit) openAt = Date.now();
      if (target === tab) tabOpen = true;
      if (target === save) {
        events.push(drawn() ? '미리보기 뒤 저장' : '미리보기 전 저장');
        waited = Date.now() - fileAt;
        closeAt = Date.now() + (drawn() ? 400 : 30000);
      }
    } },
  };
  return { page, events, waited: () => waited };
}

test('TikTok 표지는 바쁜 PC에서도 창이 준비되기를 기다려 장면 띠를 누르지 않고, 큰 미리보기가 바뀐 뒤 저장한다', async t => {
  for (const scene of [{}, { readyAfter: 0, thumbAfter: 0, previewAfter: 0 }, { readyAfter: 110000, previewAfter: 55000 },
    { frame: 47 }, { frame: 43 }, { frame: 40 }]) { // 영상 첫 장면이 표지와 닮았거나 똑같은 편
    const { page, events } = tikTokCoverScene(t, scene);
    await book.setTikTokCover(page, 'cover.png');
    assert.deepEqual(events, ['Edit cover', 'cover.png', 'Save', '미리보기 뒤 저장'], JSON.stringify(scene));
  }
  // 미리보기 캔버스가 없는 화면이면 작은 그림만 보고 바로 저장한다.
  const plain = tikTokCoverScene(t, { canvas: false });
  await book.setTikTokCover(plain.page, 'cover.png');
  assert.deepEqual(plain.events, ['Edit cover', 'cover.png', 'Save', '미리보기 뒤 저장']);
  assert.ok(plain.waited() < 3000, '없는 캔버스를 기다리지 않는다 ' + plain.waited());
  // 캔버스가 있는데 끝내 안 바뀌면 1분 뒤 저장하고, 늦게 닫혀도 바깥 표지까지 본다.
  const stuck = tikTokCoverScene(t, { previewAfter: Infinity });
  await book.setTikTokCover(stuck.page, 'cover.png');
  assert.deepEqual(stuck.events, ['Edit cover', 'cover.png', 'Save', '미리보기 전 저장']);
  assert.ok(stuck.waited() >= 60000, '바뀌기를 1분은 기다린다 ' + stuck.waited());
  // 파일 칸이 탭 뒤에 숨은 화면에서는 그 탭부터 누른다.
  const tabbed = tikTokCoverScene(t, { tabbed: true });
  await book.setTikTokCover(tabbed.page, 'cover.png');
  assert.deepEqual(tabbed.events, ['Edit cover', 'Upload cover', 'cover.png', 'Save', '미리보기 뒤 저장']);
});

test('TikTok 표지 창이 준비되지 않거나 그림이 뜨지 않거나 다른 그림이 저장되면 예약 전에 멈춘다', async t => {
  for (const [scene, error, expected] of [
    [{ readyAfter: Infinity }, /대기 시간 초과 TikTok 표지 창/, ['Edit cover']],
    [{ thumbAfter: Infinity, previewAfter: Infinity }, /대기 시간 초과 TikTok 표지 그림/, ['Edit cover', 'cover.png']],
    [{ thumbAfter: Infinity, previewAfter: Infinity, frame: 43 }, /대기 시간 초과 TikTok 표지 그림/, ['Edit cover', 'cover.png']],
    [{ saved: { color: 72 } }, /대기 시간 초과 TikTok 표지 저장/, ['Edit cover', 'cover.png', 'Save', '미리보기 뒤 저장']],
    [{ saved: { color: 47 }, frame: 47 }, /대기 시간 초과 TikTok 표지 저장/, ['Edit cover', 'cover.png', 'Save', '미리보기 뒤 저장']],
    [{ saved: { src: 'blob:auto' } }, /대기 시간 초과 TikTok 표지 저장/, ['Edit cover', 'cover.png', 'Save', '미리보기 뒤 저장']],
  ]) {
    const { page, events } = tikTokCoverScene(t, scene);
    await assert.rejects(book.setTikTokCover(page, 'cover.png'), error);
    assert.deepEqual(events, expected);
  }
});

test('TikTok 표지 Save 뒤 모든 창이 닫히고 500ms가 지나야 Schedule을 선택한다', async t => {
  const { report, coverEvents } = await runTikTok(t, 'Schedule', ['child'], 2);
  assert.equal(report.ok, true, report.error);
  assert.deepEqual(coverEvents, [500, 2, 400, 1, 400, 0, 500]);
  const stuck = await runTikTok(t, 'Schedule', ['child'], Infinity);
  assert.match(stuck.report.error, /대기 시간 초과 표지 창 닫힘/);
  assert.equal(stuck.coverEvents.filter(ms => ms === 400).length, 120000 / 400);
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

test('TikTok 좁은 창에서 뷰포트 바깥에 걸린 표지 Save는 다른 보이는 모달 없이 표지 모달 안에서 보일 때만 DOM으로 저장한다', async t => {
  const offscreen = { x: 1300, innerWidth: 1280 };
  const saved = await runTikTok(t, 'Save', ['none', 'none'], 0, false, offscreen);
  assert.equal(saved.report.ok, true, saved.report.error);
  assert.deepEqual(saved.files, ['video.mp4', 'cover.png']);
  assert.deepEqual(saved.actions, [['center', 'nearest'], 450, ['center', 'nearest'], 450, 'DOM']);
  assert.match(json(receipt(saved.f.dir)).판[0].확인, /^예약 후 확인/);
  // 넓은 창에서 단추가 보이면 기존처럼 좌표로 누른다.
  const wide = await runTikTok(t, 'Save', ['child']);
  assert.equal(wide.report.ok, true, wide.report.error);
  assert.deepEqual(wide.actions, [['center', 'nearest'], 450, [40, 20]]);
  // 표지 모달을 감싼 조상과 자손 dialog가 모두 단추를 품거나, 다른 모달이 숨겨졌거나 투명하면 통과한다.
  for (const modals of ['wrapped', 'hiddenOther', 'transparentOther']) {
    const passed = await runTikTok(t, 'Save', ['none', 'none'], 0, false, { ...offscreen, modals });
    assert.equal(passed.report.ok, true, modals + ': ' + passed.report.error);
    assert.deepEqual(passed.actions, [['center', 'nearest'], 450, ['center', 'nearest'], 450, 'DOM'], modals);
  }
  // 스크롤바 폭 경계: 창 폭(888) 안이라도 스크롤바를 뺀 가시 폭(871) 바깥이면 화면 밖으로 본다.
  const scrollbar = await runTikTok(t, 'Save', ['none', 'none'], 0, false, { x: 835, innerWidth: 888, clientWidth: 871 });
  assert.equal(scrollbar.report.ok, true, scrollbar.report.error);
  assert.deepEqual(scrollbar.actions, [['center', 'nearest'], 450, ['center', 'nearest'], 450, 'DOM']);
  for (const [hits, scene] of [
    [['none', 'none'], { innerWidth: 1280 }], // 뷰포트 안쪽인데 아무것도 잡히지 않음
    [['none', 'none'], { x: 835, innerWidth: 888, clientWidth: 900 }], // 가시 폭 안쪽
    [['bar', 'bar'], { innerWidth: 1280 }], // 뷰포트 안에서 고정 바나 오버레이가 가림
    [['bar', 'bar'], offscreen], // 무언가 잡히면 화면 밖 좌표여도 누르지 않음
    // 단추를 품지 않은 보이는 모달이 하나라도 함께 열려 있으면 z-index와 문서 순서에 관계없이 차단한다.
    [['none', 'none'], { ...offscreen, modals: 'trailing' }], // 후행 확인 모달
    [['none', 'none'], { ...offscreen, modals: 'higher' }], // z-index가 더 높은 선행 모달
    [['none', 'none'], { ...offscreen, modals: 'lower' }], // z-index가 더 낮은 선행 모달
    [['none', 'none'], { ...offscreen, modals: 'nestedAlert' }], // 표지 모달 안쪽 alertdialog
    [['none', 'none'], { ...offscreen, modals: 'portal' }], // 포털 래퍼 안의 다른 모달
    [['none', 'none'], { ...offscreen, elHidden: true }], // 단추가 보이지 않음
    [['none', 'none'], { ...offscreen, modals: 'hidden' }], // 모달이 보이지 않음
    [['none', 'none'], { ...offscreen, modals: 'transparent' }], // 모달이 투명함
    [['none', 'none'], { ...offscreen, noDom: true }], // DOM 클릭 불허
  ]) {
    const blocked = await runTikTok(t, 'Save', hits, 0, false, scene);
    assert.match(blocked.report.error, /가려진 단추 Save/, JSON.stringify(scene));
    assert.deepEqual(blocked.actions, [['center', 'nearest'], 450, ['center', 'nearest'], 450], JSON.stringify(scene));
  }
});

test('일반 DOM 클릭 허용(Show more 등)은 아무것도 잡히지 않으면 화면 밖 모달 안이어도 차단한다', async t => {
  for (const scene of [{ innerWidth: 1280 }, { x: 1300, innerWidth: 1280 }]) {
    const blocked = await runTikTok(t, 'Show more', ['none', 'none'], 0, false, scene);
    assert.match(blocked.report.error, /가려진 단추 Show more/, JSON.stringify(scene));
    assert.deepEqual(blocked.actions, [['center', 'nearest'], 450, ['center', 'nearest'], 450]);
  }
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

const ytIso = '2026-12-21T21:00:00-05:00';
const videoId = 'Z_3-56789aB';
const ytTitle = 'How do you introduce yourself in Korean? #shorts';
const ytCaption = 'Start here!\n\n안녕하세요 🌍';
const ytChannel = { handle: '@synklabusa', channelId: 'UCWpKsFuvNi0LfUeYirNrRww', restoreHandle: '@synkkorean' };

function youtubeFixture(t, data = {}, plate = {}) {
  const f = fixture(t);
  const us = f.make('미국 편');
  const source = path.join(us.folder, '원고.json');
  const prep = path.join(us.folder, '준비.json');
  write(source, { title: ytTitle, caption: ytCaption, alteredContent: true, ...data });
  write(prep, { 판: [{ 계정: 'lab-us-youtube', 시각: ytIso, 파일: '영상.mp4', 원고: '원고.json',
    게시글: '본문.txt', AI표시: true, ...plate }] });
  return { ...f, us, source, prep, inspect: () => book.inspectEpisode(us.dir, 'youtube', f) };
}

test('YouTube 미국 동부 저녁을 한국의 다음 날 오전으로 표시한다', () => {
  const slot = book.parseSlot(ytIso);
  assert.equal(slot.ytDateStr, '2026. 12. 22.');
  assert.equal(slot.ytTimeStr, '오전 11:00');
  assert.equal(book.parseSlot('2027-01-02T13:05:00+09:00').ytTimeStr, '오후 1:05');
});

for (const [hour, labels] of [
  ['00', ['오전 12:05', '12:05 AM']],
  ['01', ['오전 01:05', '오전 1:05', '1:05 am']],
  ['11', ['오전 11:05', '11:05 AM']],
  ['12', ['오후 12:05', '12:05 PM']],
  ['13', ['오후 1:05', '오후 01:05', '01:05 PM']],
]) {
  test('YouTube 날짜와 오전 오후 표기를 정규화한다 ' + hour + '시', () => {
    const slot = book.parseSlot('2027-01-02T' + hour + ':05:00+09:00');
    for (const dateVal of ['2027. 1. 2.', '2027. 01. 02.', '2027.1.2'])
      for (const timeVal of labels) book.validateYouTubeSlot(slot, { dateVal, timeVal, browserZone: 'Asia/Seoul' });
  });
}

test('YouTube 날짜의 일부만 일치하거나 시각이 모호하면 차단한다', () => {
  const slot = book.parseSlot(ytIso);
  for (const dateVal of ['2025. 12. 22.', '2026. 11. 22.', '2026. 12. 21.', '12. 22.', '', null])
    assert.throws(() => book.validateYouTubeSlot(slot, { dateVal, timeVal: slot.ytTimeStr, zone: 'KST' }), /일시 불일치/);
  for (const timeVal of ['오후 11:00', '오전 10:00', '11:01 AM', '11:00', '오전 11:00 PM', '오전 23:00', '오전 11:000', ''])
    assert.throws(() => book.validateYouTubeSlot(slot, { dateVal: slot.ytDateStr, timeVal, zone: 'KST' }), /일시 불일치/);
});

test('YouTube 화면 시간대를 우선하며 표시가 없으면 브라우저의 한국 표준시를 확인한다', () => {
  const slot = book.parseSlot(ytIso);
  const snap = { dateVal: slot.ytDateStr, timeVal: slot.ytTimeStr };
  for (const zone of ['GMT+09:00', 'UTC+9', 'GMT+9:00', 'GMT+0900', 'UTC+0900', 'UTC + 0900', 'KST', '한국 표준시', 'Asia/Seoul']) {
    book.validateYouTubeSlot(slot, { ...snap, zone, browserZone: 'UTC' });
    book.validateYouTubeSlot(slot, { ...snap, zone: ' ', browserZone: zone });
  }
  for (const zone of ['GMT-05:00', 'UTC-05:00', 'EST', 'UTC+09:30', 'Asia/Tokyo'])
    assert.throws(() => book.validateYouTubeSlot(slot, { ...snap, zone, browserZone: 'Asia/Seoul' }), /YouTube 예약 시간대 불일치/);
  for (const browserZone of [undefined, '', 'UTC', 'America/New_York'])
    assert.throws(() => book.validateYouTubeSlot(slot, { ...snap, browserZone }), /YouTube 예약 시간대 불일치/);
});

test('YouTube 확인은 정확한 11자 영상 ID와 게시 확인을 모두 요구한다', () => {
  const valid = { hasPost: true, videoId };
  assert.equal(book.validateVerification('youtube', valid), valid);
  for (const bad of [null, {}, { hasPost: false, videoId }, { hasPost: 'true', videoId },
    ...['', 'short', videoId + 'x', '0123456789!', 12345678901].map(videoId => ({ hasPost: true, videoId }))])
    assert.throws(() => book.validateVerification('youtube', bad), /확인 실패/);
});

test('미국 원고를 게시글보다 먼저 읽고 표지 없이 제목으로 검색한다', t => {
  const f = youtubeFixture(t, { alteredContent: undefined });
  const job = f.inspect();
  assert.deepEqual(job.errors, []);
  assert.deepEqual(job.channel, ytChannel);
  assert.equal(job.keyword, book.extractKeyword(ytTitle));
  assert.equal(job.caption, ytCaption);
  assert.equal(job.madeForKids, false);
  assert.equal(job.ai, true);
  assert.equal(job.alteredContent, true);
});

test('YouTube 원고의 AI 표시와 준비 판의 표시가 다르면 양방향 모두 차단한다', t => {
  for (const ai of [false, true]) {
    const f = youtubeFixture(t, { alteredContent: !ai }, { AI표시: ai });
    assert.match(f.inspect().errors.join(), /AI표시.*alteredContent.*불일치/);
  }
});

test('YouTube 원고만 AI 표시를 지정할 수 있고 잘못된 불리언은 차단한다', t => {
  const f = youtubeFixture(t, { madeForKids: true }, { AI표시: undefined });
  assert.equal(f.inspect().ai, true);
  assert.equal(f.inspect().madeForKids, true);
  write(f.source, { title: ytTitle, caption: ytCaption, madeForKids: 'false', alteredContent: 1 });
  assert.match(f.inspect().errors.join(), /madeForKids.*alteredContent/);
  fs.writeFileSync(f.source, '{');
  assert.match(f.inspect().errors.join(), /JSON/);
});

test('YouTube 제목 100자와 설명 5000자를 유니코드 문자 단위로 제한한다', t => {
  const title = 'a'.repeat(99) + '🎬', caption = '🌏'.repeat(5000);
  const f = youtubeFixture(t, { title, caption });
  assert.deepEqual(f.inspect().errors, []);
  for (const [badTitle, badCaption] of [[title + 'a', caption + 'b'], [' ', '\n']]) {
    write(f.source, { title: badTitle, caption: badCaption });
    assert.match(f.inspect().errors.join(), /제목.*100.*설명.*5000/);
  }
});

test('YouTube 제목 검색어는 문자 포함 12자 이상이어야 한다', t => {
  const f = youtubeFixture(t, { title: 'a'.repeat(12) });
  assert.deepEqual(f.inspect().errors, []);
  for (const title of ['a'.repeat(11), '123456789012', '🎬'.repeat(12)]) {
    write(f.source, { title, caption: ytCaption });
    assert.match(f.inspect().errors.join(), /검색어/);
  }
});

test('YouTube 원고가 없으면 게시글의 제목과 설명으로 판 글 지문을 남긴다', async t => {
  const f = youtubeFixture(t, {}, { 원고: undefined });
  const raw = '\uFEFF[제목]\r\n' + ytTitle + '\r\n[설명]\r\n' + ytCaption;
  fs.writeFileSync(path.join(f.us.folder, '본문.txt'), raw);
  const job = f.inspect();
  assert.equal(job.title, ytTitle);
  assert.equal(job.caption, ytCaption);
  const result = await book.runCli(f.args('youtube', f.us.dir), { runner: () => 'YT_VERIFY:' +
    JSON.stringify({ hasPost: true, videoId, restored: true }) });
  assert.equal(result.ok, true, result.error);
  assert.equal(json(receipt(f.us.dir)).판[0].게시글지문, textShaOf({ title: ytTitle, caption: ytCaption }));
});

test('예약 지문에는 검사 당시 원고의 댓글도 포함하고 확인 중 바뀐 원고는 반영하지 않는다', async t => {
  const f = youtubeFixture(t, { pinnedComment: '처음 고정 댓글' });
  const expected = postTextSha(f.us.dir, 'lab-us-youtube');
  const result = await book.runCli(f.args('youtube', f.us.dir), { runner: () => {
    write(f.source, { ...json(f.source), pinnedComment: '바뀐 고정 댓글' });
    return 'YT_VERIFY:' + JSON.stringify({ hasPost: true, videoId, restored: true });
  } });
  assert.equal(result.ok, true, result.error);
  assert.notEqual(expected, postTextSha(f.us.dir, 'lab-us-youtube'));
  assert.equal(json(receipt(f.us.dir)).판[0].게시글지문, expected);
});

test('all은 몽골과 미국 편별로 존재하는 판만 고른다', async t => {
  const f = youtubeFixture(t);
  const report = await book.runCli([f.dir, f.us.dir, '--플랫폼', 'all', '--ops', f.opsRoot]);
  assert.equal(report.ok, true);
  assert.deepEqual(report.jobs.map(j => [j.dir, j.platform]), [
    [f.dir, 'facebook'], [f.dir, 'tiktok'], [f.us.dir, 'youtube'],
  ]);
});

test('all은 브라우저 대상과 함께 적힌 등록 계정을 건너뛴다', async t => {
  const f = youtubeFixture(t);
  const prep = json(f.prep);
  prep.판.push(...['lab-instagram', 'lab-youtube', 'lab-vn-youtube', 'lab-telegram', 'synkbrief-instagram',
    'yuhobuilds-threads', 'pulse-tiktok'].map(계정 => ({ 계정, platform: 계정.split('-').at(-1) })));
  write(f.prep, prep);
  const report = await book.runCli([f.us.dir, '--플랫폼', 'all', '--ops', f.opsRoot]);
  assert.equal(report.ok, true);
  assert.deepEqual(report.jobs.map(j => j.account), ['lab-us-youtube']);
});

test('all은 편의 빈 계정 목록을 도구 저장소에서 보충하고 등록된 이름만 허용한다', async t => {
  const f = youtubeFixture(t);
  const root = path.dirname(f.opsRoot);
  fs.mkdirSync(path.join(root, 'tools'));
  write(path.join(root, 'docs', '마케팅', 'sns-계정.json'), { accounts: {} });
  const registry = path.resolve(__dirname, '../docs/마케팅/sns-계정.json');
  const { existsSync, readFileSync } = fs;
  let accounts = { 'lab-us-youtube': { platform: 'youtube' }, 'custom-ig': { platform: 'instagram' } };
  t.mock.method(fs, 'existsSync', file => file === registry || existsSync(file));
  t.mock.method(fs, 'readFileSync', (file, ...args) => file === registry
    ? JSON.stringify({ accounts })
    : readFileSync(file, ...args));
  const prep = json(f.prep);
  prep.판.push({ 계정: 'custom-ig' });
  write(f.prep, prep);
  const args = [f.us.dir, '--플랫폼', 'all', '--ops', f.opsRoot];
  assert.equal((await book.runCli(args)).ok, true);
  prep.판.push({ 계정: 'lab-instagram' });
  write(f.prep, prep);
  assert.deepEqual((await book.runCli(args)).jobs[0].errors, ['알 수 없는 계정 lab-instagram']);
  accounts = {};
  assert.deepEqual((await book.runCli(args)).jobs[0].errors, ['알 수 없는 계정 lab-us-youtube, custom-ig, lab-instagram']);
});

test('all은 계정 파일이 전혀 없어도 브라우저 판과 표준 등록 계정을 구별하고 오타만 차단한다', async t => {
  const f = youtubeFixture(t);
  const { existsSync } = fs;
  t.mock.method(fs, 'existsSync', file => path.basename(file) !== 'sns-계정.json' && existsSync(file));
  const prep = json(f.prep);
  prep.판.push(...['lab-instagram', 'lab-youtube', 'lab-telegram', 'lab-vn-instagram', 'lab-vn-youtube',
    'lab-jp-instagram', 'lab-jp-youtube', 'lab-uz-instagram', 'lab-uz-youtube', 'lab-br-youtube',
    'synkbrief-instagram', 'yuhobuilds-threads', 'pulse-tiktok'].map(account => ({ account })));
  write(f.prep, prep);
  const args = [f.dir, f.us.dir, '--플랫폼', 'all', '--ops', f.opsRoot];
  const report = await book.runCli(args);
  assert.equal(report.ok, true);
  assert.deepEqual(report.jobs.map(job => job.account), ['lab-facebook', 'lab-tiktok', 'lab-us-youtube']);
  prep.판.push(...['lab-tiktk', 'lab-facebok', 'unknown-yt', 'lab-zz-youtube'].map(계정 => ({ 계정, platform: 'youtube' })));
  write(f.prep, prep);
  const bad = await book.runCli(args);
  assert.deepEqual(bad.jobs.at(-1).errors, ['알 수 없는 계정 lab-tiktk, lab-facebok, unknown-yt, lab-zz-youtube']);
});

test('all은 다른 정상 판이 있어도 오타 계정으로 빠진 판을 보고하고 실행을 막는다', async t => {
  const f = fixture(t);
  const file = path.join(f.folder, '준비.json');
  const { 판 } = json(file);
  for (const typo of [{ 계정: 'lab-tiktk' }, { account: 'lab-facebok', platform: 'facebook' }, { 계정: 'lab-vn-youtub' }, { platform: 'tiktk' }]) {
    write(file, { 판: [판[0], typo] });
    let called = false;
    const report = await book.runCli(f.args('all', f.dir), { runner: () => { called = true; } });
    assert.equal(report.ok, false);
    assert.ok(report.jobs[0].errors.includes('알 수 없는 계정 ' + (typo.계정 || typo.account || typo.platform)));
    assert.equal(called, false);
  }
});

test('미등록 YouTube 계정만 있거나 선택한 판이 없으면 실행하지 않는다', async t => {
  const f = youtubeFixture(t, {}, { 계정: 'lab-youtube', platform: 'youtube' });
  for (const args of [f.args('all', f.us.dir), f.args('youtube', f.dir), f.args('youtube', f.us.dir)]) {
    const report = await book.runCli(args, { runner: () => assert.fail() });
    assert.equal(report.ok, false);
    assert.match(report.jobs[0].errors.join(), /판/);
  }
});

test('YouTube 스크립트와 임시 원고를 만들고 두 영수증에 같은 확인을 남긴다', async t => {
  const f = youtubeFixture(t);
  const calls = [];
  const report = await book.runCli(f.args('all', f.us.dir), { runner: call => {
    const { stage, script } = call;
    calls.push(call);
    if (!stage) return '';
    assert.equal(call.platform, 'youtube');
    const AsyncFunction = (async function () {}).constructor;
    assert.doesNotThrow(() => new AsyncFunction(script));
    assert.doesNotMatch(script, /^\s*\(async\s*\(\)\s*=>/);
    assert.match(script, /^const task = await taskSpace\(/m);
    assert.doesNotMatch(script, /\bimport\b|node:fs|file:\/\//);
    assert.match(script, /Profile 7/);
    assert.match(script, /finally\s*\{[\s\S]*switchChannel\(job.channel.restoreHandle\)[\s\S]*@synkkorean/);
    assert.equal(script.match(/PUBLIC/g)?.length, 1);
    assert.match(script, /return Boolean\(get\('\[name="PUBLIC"\]'\)\)/);
    assert.match(stage.video, /youtube-\d+\/video\.mp4$/);
    assert.match(stage.manuscript, /\/manuscript\.json$/);
    assert.match(stage.cap, /\/caption\.txt$/);
    assert.deepEqual(json(stage.manuscript), { title: ytTitle, caption: ytCaption, madeForKids: false, alteredContent: true });
    assert.equal(fs.readFileSync(stage.cap, 'utf8'), ytCaption);
    return 'log\nYT_VERIFY:' + JSON.stringify({ hasPost: true, videoId, restored: true, spaceId: 71 }) + '\nend';
  } });
  assert.equal(report.ok, true, report.error);
  assert.deepEqual(calls.map(c => c.space), [null, 71]);
  assert.equal(fs.existsSync(calls[0].root), false);
  const local = json(receipt(f.us.dir));
  assert.deepEqual(local, json(receipt(f.us.ops)));
  const [row] = local.판;
  assert.equal(row.게시물ID, videoId);
  assert.equal(row.주소, 'https://youtube.com/shorts/' + videoId);
  assert.equal(row.게시글지문, postTextSha(f.us.dir, 'lab-us-youtube'));
  assert.equal(row.지문, digest('video-미국 편'));
  assert.match(row.확인, /KST 2026-12-22 11:00.*AI 표시 켬.*@synkkorean 원복 완료/);
});

test('YT_VERIFY 손상 시 공용과 ops에 모두 기록하지 않는다', async t => {
  const f = youtubeFixture(t);
  const report = await book.runCli(f.args('youtube', f.us.dir), {
    runner: () => 'YT_VERIFY:{"hasPost":true,"videoId":"' + videoId + '",',
  });
  assert.equal(report.ok, false);
  for (const dir of [f.us.dir, f.us.ops]) assert.equal(fs.existsSync(receipt(dir)), false);
});

// 생성된 ego 스크립트를 그대로 실행한다. Studio 안쪽 요소는 열린 shadow root에서만 찾을 수 있다.
function youtubePage(opts = {}) {
  let location, active, uploaded = false, submitted = false, steps = 0;
  const clicks = [], visits = [], shortPolls = [];
  function element(text, props = {}) {
    return {
      innerText: text, getClientRects: () => [{}], hasAttribute: () => false, getAttribute: () => null,
      scrollIntoView() {}, focus() { active = this; }, matches() { return active === this; },
      click() { clicks.push(text); }, ...props,
    };
  }
  let secondPage = false, now = 0;
  function tree(selectors) {
    return { querySelectorAll: s => s.includes('timezone') && selectors.zone ? selectors.zone :
      s.includes('ytcp-table-footer') && opts.second && !secondPage
      ? [element('다음 페이지', { click() { clicks.push('다음 페이지'); secondPage = true; } })]
      : selectors[s] || [] };
  }
  const accounts = ['@synklabusa-extra', '@synkkorean2', '@synklabusa', '@synkkorean'].map(handle =>
    element('Account\n' + handle + '\nProfile', { click() { clicks.push(handle); location = new URL('https://www.youtube.com/account'); } }));
  const date = element('', { value: '2026. 12. 19.' });
  const time = element('', { value: '오전 12:00' });
  const trigger = element('날짜', { ...tree({}), click() { clicks.push('날짜'); } });
  const scheduler = element(opts.schedulerText || '', tree({
    input: [time], '#datepicker-trigger': [trigger],
    'button,[role="button"],label,ytcp-button': opts.buttonLabel
      ? [element('', { getAttribute: key => key === 'aria-label' ? opts.buttonLabel : null })] : [],
  }));
  const zone = element(opts.zone || '', { getAttribute: key => key === 'aria-label' ? opts.zoneLabel : null });
  const editors = [element('video'), element('')];
  function row(status, id, name = ytTitle, dateText = '') {
    const title = name.toUpperCase().replace(' ', '   ');
    return element('', tree({ '#video-title': [element(title, { href: 'https://studio.youtube.com/video/' + id + '/edit' })],
      '.tablecell-visibility': [element(status)], '.tablecell-date': [element(dateText)] }));
  }
  function dom() {
    const controls = {
      'a[href*="youtu.be/"], a[href*="/shorts/"]': [element('', { href: 'https://youtu.be/' + videoId + '?v=1' })],
      '#textbox[contenteditable="true"]': editors,
      '[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]': [element('일반')],
      '[name="VIDEO_MADE_FOR_KIDS_MFK"]': [element('아동용')],
      '#toggle-button,button,ytcp-button': [element('자세히 보기')],
      '[name="VIDEO_HAS_ALTERED_CONTENT_YES"]': [element('AI')],
      '#next-button': [element('다음', { click() { steps++; clicks.push('다음'); } })],
      '[name="PUBLIC"]': steps === 3 ? [element('즉시 공개')] : [],
      '#second-container-expand-button': [element('예약 펼치기')],
      '#datepicker-trigger': [trigger],
      'ytcp-visibility-scheduler': [scheduler],
      zone: opts.zone != null || opts.zoneLabel ? [zone] : [],
      '#done-button': [element(opts.done || '예약', { click() { clicks.push('제출'); submitted = true; } })],
    };
    const dialog = element('', tree({ '*': [{ shadowRoot: tree(controls) }] }));
    const uploadTab = location.pathname.endsWith('/videos/upload');
    const empty = uploadTab && opts.emptyUpload;
    const rows = empty ? [] : [row('공개', '01234567890')];
    if ((opts.existing && (!opts.existingUploadOnly || uploadTab)) || secondPage)
      rows.push(row(opts.status || 'Scheduled', opts.existingId || videoId, opts.existingTitle, opts.date));
    if (submitted && !empty && (uploadTab || (!opts.uploadOnly && now >= (opts.delay || 0)))) {
      const status = now < opts.draftUntil ? '초안' : opts.postStatus ?? '예약됨';
      rows.push(row(status, opts.id || videoId, opts.postTitle ?? editors[0].innerText));
    }
    const document = tree({
      'ytd-account-item-renderer': accounts, 'ytcp-video-row': rows,
      'ytcp-video-list-cell-empty,.empty-state': empty?.container ? [element('')] : [],
      '#select-files-button': [element('', { getBoundingClientRect: () => ({ x: 10, y: 5, width: 60, height: 20 }) })],
      'ytcp-uploads-dialog': uploaded && !submitted ? [dialog] : [], input: [date, time],
    });
    document.body = { innerText: empty?.text ?? '' };
    return document;
  }
  const page = {
    async goto(url) {
      visits.push(url);
      location = new URL(url);
      if (opts.restoreFails && visits.length > 1 && location.pathname === '/channel_switcher') throw new Error('복귀 실패');
      if (opts.interrupt && url.includes('/videos/short')) throw new Error('This task space is no longer assigned');
    },
    evaluate(fn, args) {
      if (submitted && args.action === 'rows' && location.pathname.endsWith('/videos/short')) {
        shortPolls.push(now);
        if (opts.shortLoading) return null;
      }
      if (opts.changed && args.action === 'submit') time.value = '오후 11:00';
      if (opts.changedZone && args.action === 'submit') zone.innerText = opts.changedZone;
      const timeZone = args.action === 'submit' && opts.changedBrowserZone
        ? opts.changedBrowserZone : opts.browserZone ?? 'Asia/Seoul';
      const Intl = { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone }) }) };
      return runInNewContext('(' + fn.toString() + ')(args)', { document: dom(), location, args, Intl });
    },
    async waitForTimeout(ms) { if (ms === 400) now += ms; },
    async waitForFileChooser() {
      return { setFiles(file) { assert.match(file, /\/video\.mp4$/); uploaded = true; } };
    },
    mouse: { click(x, y) { assert.deepEqual([x, y], [40, 15]); clicks.push('파일'); } },
    keyboard: {
      press(key) {
        if (key === 'Enter' && active === date) trigger.innerText = date.value;
        else assert.ok(['Control+a', 'Enter'].includes(key));
      },
      insertText(text) {
        if (active === time) time.value = opts.badTime || text;
        else if (active === date) date.value = text;
        else active.innerText = opts.truncate ? text.slice(1) : text;
      },
    },
  };
  async function runner({ script }) {
    const output = [];
    await runInNewContext('(async () => {\n' + script + '\n})()', {
      Date: { now: () => now },
      taskSpace: (name, profile) => {
        assert.equal(profile.profileId, 'Profile 7');
        return { page: id => { assert.equal(id, 'p1'); return page; } };
      },
      console: { log: text => output.push(text), error: () => {} },
    });
    return output.join('\n');
  }
  return { runner, clicks, visits, shortPolls };
}

test('YouTube 같은 제목의 공개 영상은 건너뛰고 새 예약의 ID를 목록에서 대조한 뒤 복귀한다', async t => {
  const f = youtubeFixture(t), page = youtubePage();
  const report = await book.runCli(f.args('youtube', f.us.dir), page);
  assert.equal(report.ok, true, report.error);
  assert.deepEqual(page.clicks, ['@synklabusa', '파일', '일반', '자세히 보기', 'AI', '다음', '다음', '다음',
    '예약 펼치기', '날짜', '제출', '@synkkorean']);
  const studio = 'https://studio.youtube.com/channel/' + ytChannel.channelId;
  const switcher = 'https://www.youtube.com/channel_switcher?next=%2Faccount';
  assert.deepEqual(page.visits, [switcher, studio + '/videos/short', studio + '/videos/upload', studio + '/videos/upload?d=ud',
    studio + '/videos/short', switcher]);
  assert.match(report.jobs[0].receipt.확인, /예약 후 확인.*원복 완료/);
});

test('YouTube 공개 쇼츠만 있고 일반 동영상 탭이 비면 대기 없이 업로드한다', async t => {
  for (const emptyUpload of [{ text: '업로드한 동영상이 없습니다' }, { text: 'Upload videos' }, { container: true }]) {
    const f = youtubeFixture(t), page = youtubePage({ emptyUpload });
    const report = await book.runCli(f.args('youtube', f.us.dir), page);
    assert.equal(report.ok, true, report.error);
    assert.ok(page.visits.some(url => url.endsWith('/videos/upload')));
    assert.ok(page.clicks.includes('파일') && page.clicks.includes('제출'));
    assert.deepEqual(page.shortPolls, [0], '빈 탭은 폴링하지 않는다');
    assert.equal(report.jobs[0].receipt.게시물ID, videoId);
  }
});

test('YouTube 기존 예약 제목 중간에 새 제목이 있어도 새 영상을 올린다', async t => {
  const f = youtubeFixture(t, { title: 'Hi in Korean #shorts' });
  const page = youtubePage({ existing: true, existingTitle: 'Say Hi in Korean #shorts', existingId: '01234567890',
    status: '예약됨 2026. 12. 22.', zone: '(GMT+09:00) 서울' });
  const report = await book.runCli(f.args('youtube', f.us.dir), page);
  assert.equal(report.ok, true, report.error);
  assert.ok(page.clicks.includes('파일') && page.clicks.includes('제출'));
  assert.equal(report.jobs[0].receipt.게시물ID, videoId);
});

test('YouTube 여러 편을 함께 점검할 때도 제목 중간 일치를 중복으로 처리하지 않는다', async t => {
  const f = youtubeFixture(t, { title: 'Hi in Korean #shorts' });
  const other = f.make('둘째 미국 편');
  write(path.join(other.folder, '준비.json'), json(f.prep));
  const args = [f.us.dir, other.dir, '--플랫폼', 'all', '--ops', f.opsRoot];
  for (const [title, ok] of [['Say Hi in Korean #shorts', true], ['HI  IN KOREAN #shorts', false]]) {
    write(path.join(other.folder, '원고.json'), { ...json(f.source), title });
    const report = await book.runCli(args);
    assert.equal(report.ok, ok);
    if (!ok) assert.match(report.jobs[0].errors.join(), /중복/);
  }
});

test('YouTube 짧은 제목과 36자 접두어가 같아도 다른 편이면 업로드한다', async t => {
  const prefix = '가'.repeat(36);
  for (const [title, existingTitle] of [
    ['Learn Korean Ep1', 'Learn Korean Ep10'],
    [prefix + '원래 편', prefix + '다른 편'],
    [prefix + '원래 편', prefix],
    [prefix + '원래 편', prefix + '원래 편 후속 영상입니다'],
  ]) {
    const f = youtubeFixture(t, { title });
    const page = youtubePage({ existing: true, existingId: '01234567890', existingTitle, date: '2026-12-22 11:00' });
    const report = await book.runCli(f.args('youtube', f.us.dir), page);
    assert.equal(report.ok, true, report.error);
    assert.ok(page.clicks.includes('파일'));
    assert.equal(report.jobs[0].receipt.게시물ID, videoId);
  }
});

test('YouTube 20자 이상 말줄임 제목은 한 자리 월일과 영문 날짜도 시각까지 맞아야 중복이다', async t => {
  const stem = '가'.repeat(20), title = stem + '원래 편';
  for (const [existingTitle, date, existing] of [
    [stem + '…', '2027. 1. 2. 오후 1:05', true],
    [stem + '...', '2027. 01. 02. 13:05', true],
    [stem + '…', '2027-01-02 13:05', true],
    [stem + '...', 'Jan 2, 2027 1:05 PM', true],
    [stem + '…', 'Jan 2 1:05 PM', true],
    [stem.slice(1) + '…', '2027-01-02 13:05', false],
    ['나' + stem + '…', '2027-01-02 13:05', false],
    [stem + '…', '2027. 1. 2.', false],
    [stem + '…', '13:05', false],
    [stem + '…', 'Jan 2, 2028 1:05 PM', false],
    [stem + '…', 'Jan 20 1:05 PM', false],
    [stem + '…', '2027. 11. 2. 오후 1:05', false],
    [stem + '…', '2027-01-02 1:05 AM', false],
    [stem + '…', 'Jan 2 1:06 PM', false],
  ]) {
    const f = youtubeFixture(t, { title }, { 시각: '2027-01-02T13:05:00+09:00' });
    const page = youtubePage({ existing: true, existingId: '01234567890', existingTitle, date });
    const report = await book.runCli(f.args('youtube', f.us.dir), page);
    assert.equal(report.ok, true, report.error);
    assert.equal(page.clicks.includes('파일'), !existing, existingTitle + ' ' + date);
    assert.equal(report.jobs[0].receipt.게시물ID, existing ? '01234567890' : videoId);
  }
});

for (const status of ['예약됨 2026. 12. 22.', 'Scheduled · Dec 22']) {
  test('YouTube 날짜가 붙은 예약 상태도 인식한다 ' + status, async t => {
    const f = youtubeFixture(t), page = youtubePage({ existing: true, status });
    const report = await book.runCli(f.args('youtube', f.us.dir), page);
    assert.equal(report.ok, true, report.error);
    assert.deepEqual(page.clicks, ['@synklabusa', '@synkkorean']);
  });
}

test('YouTube 재실행 시 전체 동영상에만 뜬 예약도 파일을 열기 전에 찾는다', async t => {
  const f = youtubeFixture(t), page = youtubePage({ existing: true, existingUploadOnly: true });
  const report = await book.runCli(f.args('youtube', f.us.dir), page);
  assert.equal(report.ok, true, report.error);
  assert.deepEqual(page.clicks, ['@synklabusa', '@synkkorean']);
  assert.equal(page.visits.filter(url => url.endsWith('/videos/upload')).length, 1);
  assert.equal(report.jobs[0].receipt.게시물ID, videoId);
});

test('YouTube 기존 쇼츠 사이에 뒤늦게 나타난 제출 ID는 제목이 잘려도 즉시 확인한다', async t => {
  const f = youtubeFixture(t), page = youtubePage({ delay: 14400, postTitle: 'How do you…', zone: 'GMT+0900', browserZone: 'UTC' });
  const report = await book.runCli(f.args('youtube', f.us.dir), page);
  assert.equal(report.ok, true, report.error);
  assert.equal(page.shortPolls.at(-1), 14400);
  assert.equal(page.visits.filter(url => url.endsWith('/videos/upload')).length, 1);
  assert.equal(report.jobs[0].receipt.게시물ID, videoId);
});

test('YouTube 제출한 쇼츠가 전체 동영상 탭에만 있어도 같은 ID로 확인한다', async t => {
  const f = youtubeFixture(t), page = youtubePage({ uploadOnly: true, postStatus: 'Scheduled · Dec 22, 2026' });
  const report = await book.runCli(f.args('youtube', f.us.dir), page);
  assert.equal(report.ok, true, report.error);
  assert.equal(report.jobs[0].receipt.게시물ID, videoId);
  assert.equal(page.visits.filter(url => url.endsWith('/videos/upload')).length, 2);
  assert.ok(page.shortPolls.at(-1) >= 15000 && page.shortPolls.at(-1) < 15400);
  assert.equal(page.clicks.filter(click => click === '제출').length, 1);
  assert.equal(page.clicks.at(-1), '@synkkorean');
});

test('YouTube 제출 후 쇼츠 목록이 계속 로딩 중이면 전체 동영상 탭을 한 번 확인한다', async t => {
  const f = youtubeFixture(t), page = youtubePage({ shortLoading: true });
  const report = await book.runCli(f.args('youtube', f.us.dir), page);
  assert.equal(report.ok, true, report.error);
  assert.equal(report.jobs[0].receipt.게시물ID, videoId);
  assert.equal(page.visits.filter(url => url.endsWith('/videos/upload')).length, 2);
  assert.ok(page.shortPolls.at(-1) >= 15000 && page.shortPolls.at(-1) < 15400);
});

test('YouTube 기존 예약은 파일을 열지 않고 채널을 원복한다', async t => {
  const f = youtubeFixture(t), page = youtubePage({ existing: true });
  const report = await book.runCli(f.args('all', f.us.dir), page);
  assert.equal(report.ok, true, report.error);
  assert.deepEqual(page.clicks, ['@synklabusa', '@synkkorean']);
  assert.match(report.jobs[0].receipt.확인, /기존 항목 확인.*원복 완료/);
  assert.equal(report.jobs[0].receipt.게시물ID, videoId);
});

for (const [name, opts, error] of [
  ['시간 불일치', { badTime: '11:00 PM' }, /예약 일시 불일치/],
  ['GMT-05:00', { zone: 'GMT-05:00' }, /예약 시간대 불일치/],
  ['UTC-05:00', { zoneLabel: 'Time zone (UTC-05:00)' }, /예약 시간대 불일치/],
  ['EST', { zone: 'EST' }, /예약 시간대 불일치/],
  ['버튼의 시간대 불일치', { buttonLabel: 'GMT-05:00' }, /예약 시간대 불일치/],
  ['패널의 시간대 불일치', { schedulerText: '예약 시간 (GMT-05:00)' }, /예약 시간대 불일치/],
  ['읽을 수 없는 시간대 버튼', { zone: '' }, /예약 시간대 불일치/],
  ['화면과 브라우저 시간대 누락', { browserZone: '' }, /예약 시간대 불일치/],
  ['브라우저 시간대 불일치', { browserZone: 'America/New_York' }, /예약 시간대 불일치/],
  ['검증 이후 브라우저 시간대 변경', { changedBrowserZone: 'UTC' }, /예약 시간대 불일치/],
  ['검증 이후 시간대 변경', { zone: 'KST', changedZone: 'UTC-05:00' }, /예약 시간대 불일치/],
  ['검증 이후 값 변경', { changed: true }, /제출 직전/],
  ['예약 대신 게시 버튼', { done: '게시' }, /예약 단추/],
  ['원고 잘림', { truncate: true }, /입력 불일치/],
  ['작업 공간 중단', { interrupt: true }, /no longer assigned/],
]) {
  test('YouTube ' + name + ' 시 제출하지 않고 복귀한다', async t => {
    const f = youtubeFixture(t), page = youtubePage(opts);
    const report = await book.runCli(f.args('youtube', f.us.dir), page);
    assert.equal(report.ok, false);
    assert.match(report.error, error);
    assert.equal(page.clicks.at(-1), '@synkkorean');
    assert.ok(!page.clicks.includes('제출') && !page.clicks.includes('즉시 공개'));
    for (const dir of [f.us.dir, f.us.ops]) assert.equal(fs.existsSync(receipt(dir)), false);
  });
}

test('YouTube 작업 공간 중단과 채널 원복 실패가 겹치면 두 오류를 함께 보고한다', async t => {
  for (const asText of [false, true]) {
    const f = youtubeFixture(t), page = youtubePage({ interrupt: true, restoreFails: true });
    const runner = call => asText ? page.runner(call).catch(error => error.stack) : page.runner(call);
    const report = await book.runCli(f.args('youtube', f.us.dir), { runner });
    assert.equal(report.ok, false);
    assert.match(report.error, /This task space is no longer assigned \[채널 원복 실패\(@synkkorean\): 복귀 실패 — @synklabusa 상태 잔류 가능\]/);
    assert.deepEqual(page.clicks, ['@synklabusa']);
    assert.ok(page.visits.at(-1).includes('channel_switcher'));
    for (const dir of [f.us.dir, f.us.ops]) assert.equal(fs.existsSync(receipt(dir)), false);
  }
});

test('YouTube 여러 줄로 출력된 작업 공간 중단과 채널 원복 경고를 한 줄로 보존한다', async t => {
  const f = youtubeFixture(t);
  const runner = () => '로그\nThis task space is no longer assigned\r\n  \x1b[31m[채널 원복 실패(@synkkorean):\n' +
    '[ERR] 복귀 실패 — @synklabusa 상태 잔류 가능]\x1b[0m\n다음 로그';
  const report = await book.runCli(f.args('youtube', f.us.dir), { runner });
  assert.equal(report.error, 'This task space is no longer assigned [채널 원복 실패(@synkkorean): [ERR] 복귀 실패 — @synklabusa 상태 잔류 가능]');
  assert.equal(fs.existsSync(receipt(f.us.dir)), false);
});

test('YouTube 제출 ID가 초안에서 예약됨으로 바뀔 때까지 기다린다', async t => {
  const f = youtubeFixture(t), page = youtubePage({ draftUntil: 800 });
  const report = await book.runCli(f.args('youtube', f.us.dir), page);
  assert.equal(report.ok, true, report.error);
  assert.deepEqual(page.shortPolls, [0, 400, 800]);
  assert.equal(report.jobs[0].receipt.게시물ID, videoId);
});

test('YouTube 제출 ID만 맞고 예약 상태나 제목이 확인되지 않으면 양쪽 영수증을 쓰지 않는다', async t => {
  for (const opts of [
    ...['초안', 'Draft', '공개', 'Public', '비공개', 'Private', ''].map(postStatus => ({ postStatus })),
    { postTitle: '' }, { postTitle: '다른 영상' }, { postTitle: 'Different…' },
  ]) {
    const f = youtubeFixture(t), page = youtubePage(opts);
    const report = await book.runCli(f.args('youtube', f.us.dir), page);
    assert.equal(report.ok, false, JSON.stringify(opts));
    assert.match(report.error, /대기 시간 초과 YouTube 예약 목록 upload/);
    assert.deepEqual(page.clicks.slice(-2), ['제출', '@synkkorean']);
    for (const dir of [f.us.dir, f.us.ops]) assert.equal(fs.existsSync(receipt(dir)), false);
  }
});

test('YouTube 예약 목록의 ID가 다르면 제출 뒤에도 영수증을 만들지 않는다', async t => {
  const f = youtubeFixture(t), page = youtubePage({ id: '01234567890' });
  const report = await book.runCli(f.args('youtube', f.us.dir), page);
  assert.match(report.error, /ID 불일치/);
  assert.deepEqual(page.clicks.slice(-2), ['제출', '@synkkorean']);
  assert.equal(fs.existsSync(receipt(f.us.dir)), false);
});

test('YouTube 채널 복귀 실패 시 확인된 예약은 기록하고 실행을 중단한다', async t => {
  const f = youtubeFixture(t, { madeForKids: true, alteredContent: false }, { AI표시: false });
  const page = youtubePage({ restoreFails: true });
  const report = await book.runCli(f.args('youtube', f.us.dir), page);
  assert.equal(report.ok, false);
  assert.match(report.error, /원복 실패/);
  assert.ok(page.clicks.includes('아동용') && !page.clicks.includes('AI'));
  assert.match(json(receipt(f.us.dir)).판[0].확인, /AI 표시 끔.*원복 미확인/);
  assert.deepEqual(json(receipt(f.us.dir)), json(receipt(f.us.ops)));
});

test('YouTube 둘째 페이지에 이미 예약된 제목이 있으면 업로드하지 않는다', async t => {
  const f = youtubeFixture(t), page = youtubePage({ second: true });
  const report = await book.runCli(f.args('youtube', f.us.dir), page);
  assert.equal(report.ok, true, report.error);
  assert.deepEqual(page.clicks, ['@synklabusa', '다음 페이지', '@synkkorean']);
  assert.equal(report.jobs[0].receipt.게시물ID, videoId);
});

test('YouTube ops 영수증 교체가 실패하면 공용 영수증을 원래대로 복원한다', async t => {
  const f = youtubeFixture(t);
  const raw = '{"판":[],"메모":"기존 내용"}';
  fs.writeFileSync(receipt(f.us.dir), raw);
  const rename = fs.renameSync;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === receipt(f.us.ops)) throw new Error('ops 잠김');
    rename(from, to);
  });
  const report = await book.runCli(f.args('all', f.us.dir), youtubePage({ existing: true }));
  assert.equal(report.ok, false);
  assert.match(report.error, /ops 잠김/);
  assert.equal(fs.readFileSync(receipt(f.us.dir), 'utf8'), raw);
  assert.equal(fs.existsSync(receipt(f.us.ops)), false);
  for (const dir of [f.us.dir, f.us.ops])
    assert.ok(!fs.readdirSync(path.dirname(receipt(dir))).some(name => name.endsWith('.tmp')));
});

// Meta 신 UI: 날짜는 한국어로 바뀌어 보이고, 오전/오후 · 시간 · 분 칸은 value가 비어 표시값이 다른 곳에 있다.
const fbNewSlot = book => book.parseSlot('2027-01-05T13:00:00+09:00');

function metaSlotPage(slot, {
  show = 'aria', dateShown, hourShown, minuteShown, outer, startPeriod = '오전',
  arrowUp = true, arrowDown = true, rows = [1, 1],
} = {}) {
  // Meta는 처음부터 기본 시각(12:00)을 채워 둔다.
  const state = { date: '', period: startPeriod, hour: '12', minute: '00' };
  const log = { keys: [], submits: 0 };
  let focus = null, rowReads = 0;
  const korean = iso => {
    const [y, m, d] = iso.split('-');
    return iso ? y + '년 ' + Number(m) + '월 ' + Number(d) + '일' : '';
  };
  const hour = () => hourShown ?? state.hour, minute = () => minuteShown ?? state.minute;
  // outer를 주면 세 칸을 함께 감싼 하나의 바깥 래퍼로 본다.
  const sharedBox = { get innerText() { return outer; }, contains: el => Object.values(els).includes(el) };
  const field = key => {
    const shown = () => key === 'period' ? state.period : key === 'hour' ? hour() : minute();
    const wrapper = { get innerText() { return show === 'parent' ? shown() : ''; } };
    const outerBox = outer !== undefined ? sharedBox : { get innerText() {
      if (outer !== undefined) return outer;
      if (show === 'closest') return shown();
      return show === 'pair' ? state.period + ' ' + hour() + ':' + minute() : '';
    } };
    return {
      value: '', getClientRects: () => [{}], setAttribute() {}, removeAttribute() {},
      getAttribute: name => name === 'aria-valuetext' && (show === 'aria' || (show === 'noise' && key === 'period')) ? shown() : null,
      parentElement: wrapper,
      closest: selector => selector === 'div' ? { parentElement: outerBox } : null,
    };
  };
  const els = { period: field('period'), hour: field('hour'), minute: field('minute') };
  const dateEl = { get value() { return dateShown ?? korean(state.date); } };
  const button = {
    innerText: '예약', getAttribute: () => null, closest: () => null, click: () => assert.fail('DOM 제출 금지'),
    matches: () => true, getClientRects: () => [{}], getBoundingClientRect: () => ({ x: 0, y: 0, width: 50, height: 40 }),
    contains: el => el === button, scrollIntoView() {}, setAttribute() {}, removeAttribute() {},
  };
  const kind = s => s.includes('placeholder') ? 'date' : s.includes('data-synk-book-target') ? 'button'
    : s.includes('오전') || s.includes('"period"') ? 'period' : s.includes('"시간"') ? 'hour' : s.includes('"분"') ? 'minute' : 'controls';
  const document = {
    querySelectorAll: s => kind(s) === 'date' ? Array(rows[Math.min(rowReads++, rows.length - 1)]).fill({})
      : kind(s) === 'period' ? [els.period] : [button],
    querySelector: s => ({ date: dateEl, button, controls: button, ...els })[kind(s)],
    elementFromPoint: () => button,
  };
  const page = {
    log,
    evaluate: (fn, arg) => runInNewContext('(' + fn + ')(arg)', { document, arg }),
    waitForSelector() {}, waitForTimeout() {},
    mouse: { click(x, y) { assert.deepEqual([x, y], [25, 20]); log.submits++; } },
    click(s) { assert.doesNotMatch(s, /,/); focus = kind(s); },
    keyboard: {
      type(value) { if (focus in state) state[focus] = value; },
      press(key) {
        log.keys.push(key);
        const flip = () => { state.period = { 오전: '오후', AM: 'PM', PM: 'AM' }[state.period] ?? '오전'; };
        if (focus === 'period' && ((key === 'ArrowUp' && arrowUp) || (key === 'ArrowDown' && arrowDown))) flip();
      },
    },
  };
  return page;
}

async function checkMetaSlot(setFacebookSlot, slot) {
  for (const show of ['aria', 'parent', 'closest', 'pair'])
    for (const arrowUp of [true, false]) {
      const page = metaSlotPage(slot, { show, arrowUp });
      await setFacebookSlot(page, slot);
      assert.equal(page.log.submits, 1, show);
      assert.equal(page.log.keys.includes('ArrowDown'), !arrowUp, show);
    }
  // 바깥 래퍼가 시각 하나만 담으면 칸이 비어 있어도 읽는다. 단위가 맞는 「1시」, 「00분」도 받는다.
  for (const opts of [{ show: 'noise', outer: '오후 01:00' }, { show: 'noise', outer: '01:00 오후' },
    { show: 'noise', outer: '01:00' }, { hourShown: '1시', minuteShown: '00분' },
    // 오전/오후 칸이 비어도 바깥 시각의 시와 분이 실제 칸 값과 같으면 그 오전/오후를 받는다.
    { show: 'aria', startPeriod: '', outer: '오후 01:00' }]) {
    const page = metaSlotPage(slot, opts);
    await setFacebookSlot(page, slot);
    assert.equal(page.log.submits, 1, JSON.stringify(opts));
  }
  // 한국어 화면에서도 오전/오후가 「AM」, 「PM」으로 나온다(2026-12-24 실제 화면). 같은 뜻으로 읽고, 반대일 때만 화살표로 바꾼다.
  for (const show of ['aria', 'parent', 'closest', 'pair'])
    for (const startPeriod of ['AM', 'PM']) {
      const page = metaSlotPage(slot, { show, startPeriod });
      await setFacebookSlot(page, slot);
      assert.equal(page.log.submits, 1, show + ' ' + startPeriod);
      assert.equal(page.log.keys.includes('ArrowUp'), startPeriod === 'AM', show + ' ' + startPeriod);
    }
  for (const outer of ['PM 01:00', '01:00 PM', '오후 01:00']) {
    const page = metaSlotPage(slot, { show: 'noise', startPeriod: 'PM', outer });
    await setFacebookSlot(page, slot);
    assert.equal(page.log.submits, 1, outer);
  }
  // 처음부터 오후면 화살표를 누르지 않는다. 0을 채운 한국어 날짜도 같은 날로 인정한다.
  const same = metaSlotPage(slot, { startPeriod: '오후', dateShown: '2027년 01월 05일' });
  await setFacebookSlot(same, slot);
  assert.deepEqual(same.log.keys.filter(k => k.startsWith('Arrow')), []);
  assert.equal(same.log.submits, 1);
  for (const [opts, error] of [
    [{ dateShown: '2027년 1월 6일' }, /Facebook 예약 일시 불일치/],
    [{ dateShown: '' }, /Facebook 예약 일시 불일치/],
    [{ dateShown: '2027-1-5' }, /Facebook 예약 일시 불일치/],
    [{ hourShown: '02' }, /Facebook 예약 일시 불일치/],
    [{ minuteShown: '' }, /Facebook 예약 일시 불일치/],
    [{ show: 'parent', minuteShown: '30' }, /Facebook 예약 일시 불일치/],
    // 칸 자신과 가장 좁은 래퍼가 비었으면 바깥 묶음의 다른 시각 숫자를 빌려 오지 않는다.
    [{ show: 'noise', outer: '오후 01:00 09:15' }, /Facebook 예약 일시 불일치/],
    [{ show: 'noise', outer: '2027년 1월 5일 01 00' }, /Facebook 예약 일시 불일치/],
    // 바깥 래퍼에 다른 시각, 시간대, 숫자가 섞이면 콜론 쌍이 하나여도 읽지 않는다.
    [{ show: 'noise', outer: '오후 02시 30분 · 추천 01:00' }, /Facebook 예약 일시 불일치/],
    [{ show: 'noise', outer: '오후 02시 30분 (GMT+09:00)' }, /Facebook 예약 일시 불일치/],
    [{ show: 'noise', outer: '02 30 09:00' }, /Facebook 예약 일시 불일치/],
    // 시 칸의 「분」, 분 칸의 「시」처럼 단위가 바뀐 표시값은 받지 않는다.
    [{ show: 'aria', hourShown: '1분', minuteShown: '00' }, /Facebook 예약 일시 불일치/],
    [{ show: 'aria', hourShown: '01', minuteShown: '00시' }, /Facebook 예약 일시 불일치/],
    [{ arrowUp: false, arrowDown: false }, /Facebook 예약 일시 불일치/],
    [{ rows: [1, 2] }, /DATE_ROWS_COUNT=2/],
    // 오전/오후 칸이 비었을 때 잡음이 섞인 바깥 래퍼의 「오후」를 빌려 오지 않고,
    // 칸에 「낮」처럼 모르는 글이 있으면 바깥 래퍼로 넘어가지 않는다.
    [{ show: 'aria', startPeriod: '', outer: '추천 오후 02:30' }, /오전\/오후 칸을 확인하지 못했습니다/],
    [{ show: 'aria', startPeriod: '낮', outer: '오후 01:00' }, /오전\/오후 칸을 확인하지 못했습니다/],
    [{ show: 'aria', startPeriod: 'AM/PM', outer: 'PM 01:00' }, /오전\/오후 칸을 확인하지 못했습니다/],
    // 「AM」, 「PM」도 「오전」, 「오후」와 똑같이 막는다: 바뀌지 않는 칸, 어긋나는 바깥 시각, 앞뒤에 함께 붙은 표기.
    [{ startPeriod: 'AM', arrowUp: false, arrowDown: false }, /Facebook 예약 일시 불일치/],
    [{ show: 'noise', startPeriod: 'PM', outer: 'AM 01:00' }, /Facebook 예약 일시 불일치/],
    [{ show: 'noise', startPeriod: 'PM', outer: 'PM 01:00 PM' }, /Facebook 예약 일시 불일치/],
    [{ show: 'aria', startPeriod: '--', outer: '오후 01:00' }, /오전\/오후 칸을 확인하지 못했습니다/],
    [{ show: 'aria', startPeriod: '오전/오후', outer: '오후 01:00' }, /오전\/오후 칸을 확인하지 못했습니다/],
    // 오전/오후 칸은 오후인데 바깥 래퍼 시각이 오전이면 모순으로 보고 막는다.
    [{ show: 'noise', startPeriod: '오후', outer: '오전 01:00' }, /Facebook 예약 일시 불일치/],
    // 바깥 시각에서 빌려 온 오전/오후나 분은 그 시각의 시와 분이 실제 칸 값과 같을 때만 받는다.
    [{ show: 'aria', startPeriod: '', outer: '오후 02:30' }, /Facebook 예약 일시 불일치/],
    [{ show: 'aria', hourShown: '01', minuteShown: '', outer: '오후 02:00' }, /Facebook 예약 일시 불일치/],
    // 바깥 시각 앞뒤에 오전/오후가 함께 붙으면 같은 값이어도 읽지 않는다.
    [{ show: 'noise', startPeriod: '오후', outer: '오후 01:00 오전' }, /Facebook 예약 일시 불일치/],
    [{ show: 'noise', startPeriod: '오후', outer: '오후 01:00 오후' }, /Facebook 예약 일시 불일치/],
  ]) {
    const page = metaSlotPage(slot, opts);
    await assert.rejects(setFacebookSlot(page, slot), error, JSON.stringify(opts));
    assert.equal(page.log.submits, 0, JSON.stringify(opts));
  }
}

test('Facebook 신 UI의 한국어 날짜와 value가 빈 시간 칸을 읽고, 어긋나면 예약 단추를 누르지 않는다', async () => {
  await checkMetaSlot(book.setFacebookSlot, fbNewSlot(book));
});

test('시와 분을 함께 감싼 바깥 래퍼의 단독 숫자는 두 칸 어디에도 빌려 오지 않는다', async () => {
  const slot = book.parseSlot('2027-01-05T22:10:00+09:00');
  const page = metaSlotPage(slot, { show: 'noise', startPeriod: '오후', outer: '10' });
  await assert.rejects(book.setFacebookSlot(page, slot), /Facebook 예약 일시 불일치/);
  assert.equal(page.log.submits, 0);
  // 같은 래퍼라도 「10:10」 쌍이면 시와 분을 자리대로 읽는다.
  const pair = metaSlotPage(slot, { show: 'noise', startPeriod: '오후', outer: '오후 10:10' });
  await book.setFacebookSlot(pair, slot);
  assert.equal(pair.log.submits, 1);
  // 칸마다 따로 있는 래퍼의 「10」은 그 칸 값으로 읽는다.
  const own = metaSlotPage(slot, { show: 'closest', startPeriod: '오후' });
  await book.setFacebookSlot(own, slot);
  assert.equal(own.log.submits, 1);
});

test('Facebook 예약 일시 검증은 세 가지 날짜 표기만 인정하고 빈 값과 잘못된 시각을 막는다', () => {
  const slot = fbNewSlot(book);
  for (const date of ['2027-01-05', '2027년 1월 5일', '2027년 01월 05일', ' 2027년  1월 5일 '])
    book.validateFacebookSlot(slot, [date, '오후', '1', '00']);
  for (const values of [
    ['2027-01-06', '오후', '01', '00'], ['', '오후', '01', '00'], ['2027년 1월 15일', '오후', '01', '00'],
    ['2027-01-05', '오전', '01', '00'], ['2027-01-05', '', '01', '00'], ['2027-01-05', '오후', '', '00'],
    ['2027-01-05', '오후', '13', '00'], ['2027-01-05', '오후', '01', ''], ['2027-01-05', '오후', '01', 'x0'],
    ['2027-01-05', '오후', '001', '00'], [], undefined,
  ]) assert.throws(() => book.validateFacebookSlot(slot, values), /Facebook 예약 일시 불일치/, JSON.stringify(values));
});

function chooserPage(reject, clickError) {
  const log = { timeouts: [], clicks: 0 };
  return {
    log,
    evaluate: (fn, arg) => 'retry' in arg ? { x: 10, y: 20 } : true,
    waitForTimeout() {},
    waitForFileChooser({ timeout }) {
      log.timeouts.push(timeout);
      return reject ? Promise.reject(reject) : Promise.resolve({ setFiles: file => { log.file = file; } });
    },
    mouse: { click() { log.clicks++; if (clickError) return Promise.reject(clickError); } },
  };
}

async function checkChooser(chooseFile) {
  const timeout = Object.assign(new Error('Waiting for \x60FileChooser\x60 failed: 8000ms exceeded'), { name: 'TimeoutError' });
  const optional = { leafOnly: true, optional: true, timeout: 12000 };
  // 선택 사항인 표지는 창이 열리지 않으면 false로 넘긴다. 이름이나 글로 시간 초과를 알아본다.
  for (const error of [timeout, new Error('Timeout 8000ms exceeded'), new Error('파일 선택 시간 초과')]) {
    const page = chooserPage(error);
    assert.equal(await chooseFile(page, ['이미지 업로드', '사진 업로드'], 'cover.png', 'span', optional), false);
    assert.deepEqual(page.log.timeouts, [8000]);
    assert.equal(page.log.clicks, 1);
  }
  const custom = chooserPage(timeout);
  assert.equal(await chooseFile(custom, '이미지 업로드', 'cover.png', 'span', { ...optional, chooserTimeout: 5000 }), false);
  assert.deepEqual(custom.log.timeouts, [5000]);
  // 필수 영상은 30초를 기다리고 시간 초과를 그대로 알린다. 선택 사항이어도 다른 오류는 숨기지 않는다.
  for (const opts of [{ leafOnly: true }, { leafOnly: true, optional: false }]) {
    const page = chooserPage(timeout);
    await assert.rejects(chooseFile(page, '동영상 추가', 'video.mp4', 'span', opts), /FileChooser/);
    assert.deepEqual(page.log.timeouts, [30000]);
  }
  await assert.rejects(chooseFile(chooserPage(new Error('Target closed')), '이미지 업로드', 'cover.png', 'span', optional), /Target closed/);
  // 「Invalid timeout value」 같은 설정 오류는 낱말에 timeout이 있어도 건너뛰지 않는다.
  await assert.rejects(chooseFile(chooserPage(new Error('Invalid timeout value')), '이미지 업로드', 'cover.png', 'span', optional), /Invalid timeout value/);
  const ok = chooserPage();
  assert.equal(await chooseFile(ok, '이미지 업로드', 'cover.png', 'span', optional), true);
  assert.equal(ok.log.file, 'cover.png');
  // 클릭 자체가 시간 초과로 실패하면 선택 사항이어도 창 시간 초과로 착각해 넘기지 않고 멈춘다.
  const clickTimeout = Object.assign(new Error('mouse.click: Timeout 5000ms exceeded'), { name: 'TimeoutError' });
  for (const reject of [undefined, timeout]) {
    const page = chooserPage(reject, clickTimeout);
    await assert.rejects(chooseFile(page, '이미지 업로드', 'cover.png', 'span', optional), /mouse\.click/);
    assert.equal(page.log.clicks, 1);
    assert.equal(page.log.file, undefined);
  }
  // 창을 기다리는 동안 클릭이 실패해도 같은 오류로 멈춘다.
  const pending = chooserPage(undefined, clickTimeout);
  pending.waitForFileChooser = () => new Promise(() => {});
  await assert.rejects(Promise.race([
    chooseFile(pending, '이미지 업로드', 'cover.png', 'span', optional),
    new Promise((_, rejectLater) => setTimeout(() => rejectLater(new Error('클릭 오류를 기다리다 멈춤')), 1000)),
  ]), /mouse\.click/);
  // 필수 영상은 창 기다림이 실패하면 클릭이 끝나지 않아도 곧바로 멈춘다.
  for (const reject of [timeout, new Error('Target closed')]) {
    const stuck = chooserPage(reject);
    stuck.mouse.click = () => new Promise(() => {});
    await assert.rejects(Promise.race([
      chooseFile(stuck, '동영상 추가', 'video.mp4', 'span', { leafOnly: true }),
      new Promise((_, rejectLater) => setTimeout(() => rejectLater(new Error('창 오류를 기다리다 멈춤')), 1000)),
    ]), reject === timeout ? /FileChooser/ : /Target closed/);
  }
}

test('표지 파일 선택 창 시간 초과는 건너뛰고 필수 영상의 시간 초과는 예약을 멈춘다', async () => {
  await checkChooser(book.chooseFile);
});

test('Facebook 주입 스크립트는 독립 컨텍스트에서 문법 오류 없이 읽히고 새 도우미까지 모두 정의한다', async t => {
  const f = fixture(t);
  let script;
  await book.runCli(f.args('facebook', f.dir), { runner: async call => {
    if (call.stage) script = call.script;
    return '';
  } });
  assert.ok(script, 'Facebook 주입 스크립트를 만들지 않음');
  assert.doesNotThrow(() => new Script('(async () => {\n' + script + '\n})'));
  const at = script.indexOf('const task = await ');
  assert.ok(at > 0);
  const names = ['waitFor', 'markTarget', 'point', 'click', 'chooseFile', 'assertFacebookRows', 'facebookDateGuard',
    'facebookSlotDom', 'validateFacebookSlot', 'setFacebookSlot', 'bookFacebook'];
  // 바깥 전역 없이 선언부만 실행하고, 꺼낸 함수로 실제 흐름을 돌려 빠진 이름이 있으면 ReferenceError로 드러나게 한다.
  const api = await runInNewContext('(async () => {\n' + script.slice(0, at) + '\nreturn { ' + names.join(', ') + ' };\n})()', {});
  for (const name of names) assert.equal(typeof api[name], 'function', name);
  await checkMetaSlot(api.setFacebookSlot, fbNewSlot(book));
  await checkChooser(api.chooseFile);
});

const music = 'Checks Music copyright check No issues found. Content check lite ';
const checking = music + 'Checking in progress. This will take about 10 minutes. Longer videos may take more time.';
const passed = music + 'No issues found. However, your video could still be removed later if it violates our Community Guidelines.';
const failed = music + 'Something went wrong. Try again later. Retry';
const leftoverSpace = { id: 7, name: 'synk-book-tiktok-1797751343706', ownership: 'agent', profileId: 'Profile 8' };

test('TikTok 검사 글은 이상 없음 둘일 때만 통과로 읽는다', () => {
  for (const [text, state] of [[passed, 'pass'], [checking, 'checking'], [failed, 'retry'], [music, 'unknown'], ['', 'unknown'],
    ['Checking in progress. No issues found. No issues found.', 'checking'],
    [music + "We'll check your content for For You Feed eligibility.", 'unknown'],
    [music + 'Potential issues found. View details', 'unknown']])
    assert.equal(book.classifyTikTokChecks(text), state, text);
});

test('TikTok 10분 검사는 같은 공간을 다시 열어 기다렸다가 영상을 한 번만 올리고 한 번만 예약한다', async t => {
  let started;
  const { report, files, posts, calls, f } = await runTikTok(t, 'none', [], 0, false, {
    checks: now => now - (started ??= now) < 600000 ? checking : passed });
  assert.equal(report.ok, true, report.error);
  assert.deepEqual(files, ['video.mp4', 'cover.png']);
  assert.equal(posts.length, 1);
  assert.ok(posts[0][2] - started >= 600000);
  assert.deepEqual(calls.map(c => c.space), [null, 81, 81, 81], '이어 기다리기 두 번과 마무리');
  assert.match(calls[1].script, /taskSpace\(81\)[\s\S]*await submitTikTok\(task/);
  assert.equal(json(receipt(f.dir)).판[0].게시물ID, postId);
});

test('TikTok 검사가 15분을 넘기면 예약을 누르지 않고 멈춘다', async t => {
  const { report, posts, calls } = await runTikTok(t, 'none', [], 0, false, { checks: () => checking });
  assert.match(report.error, /대기 시간 초과 TikTok 콘텐츠 검사/);
  assert.equal(posts.length, 0);
  assert.equal(calls.length, 4);
  assert.ok(calls.every(c => c.stage), '작업 공간을 닫지 않고 남긴다');
});

test('TikTok 검사 오류는 Retry를 누르고 다시 10분을 기다린 뒤 예약하고, 세 번 뒤에도 남으면 멈춘다', async t => {
  const retriesOf = clicks => clicks.filter(c => c[0] === 'Retry');
  const recovered = await runTikTok(t, 'none', [], 0, false, { checks(now, clicks) {
    const retry = retriesOf(clicks)[0];
    return !retry ? failed : now - retry[2] < 600000 ? checking : passed;
  } });
  assert.equal(recovered.report.ok, true, recovered.report.error);
  assert.equal(retriesOf(recovered.clicks).length, 1);
  assert.equal(recovered.posts.length, 1);
  // Retry 횟수는 호출이 나뉘어도 이어서 센다.
  const stuck = await runTikTok(t, 'none', [], 0, false, { checks(now, clicks) {
    const last = retriesOf(clicks).at(-1);
    return !last || now - last[2] >= 300000 ? failed : checking;
  } });
  assert.match(stuck.report.error, /Retry 세 번 뒤에도/);
  assert.equal(retriesOf(stuck.clicks).length, 3);
  assert.equal(stuck.posts.length, 0);
  assert.ok(stuck.calls.length > 1);
});

test('TikTok 검사에서 문제가 나오거나 진행 글만 사라지면 예약을 누르지 않고 멈춘다', async t => {
  for (const ending of ['Potential issues found. View details', '']) {
    let started;
    const { report, posts, clicks } = await runTikTok(t, 'none', [], 0, false, {
      checks: now => now - (started ??= now) < 30000 ? checking : music + ending });
    assert.match(report.error, /이상 없음 둘로 끝나지 않았습니다/);
    assert.ok(report.error.includes(ending));
    assert.equal(posts.length, 0);
    assert.ok(!clicks.some(c => c[0] === 'Retry'));
  }
});

test('TikTok 검사를 통과해도 날짜, 시각, 시간대, 글 첫머리가 다르면 예약을 누르지 않는다', async t => {
  for (const scene of [{ pre: { date: 'Dec 12, 2026' } }, { pre: { time: '15:00' } }, { pre: { zone: 'GMT+8' } },
    { pre: { zone: undefined } }, { pre: { schedule: false } }, { caption: '다른 편의 글' }]) {
    const { report, posts, dataset } = await runTikTok(t, 'none', [], 0, false, scene);
    assert.match(report.error, /TT_PRE/);
    assert.equal(posts.length, 0);
    assert.equal(dataset.synkSubmitted, undefined);
  }
});

test('TikTok 재실행은 남은 같은 편의 공간에서 이어 예약하고 영상을 다시 올리지 않는다', async t => {
  const { report, files, posts, calls } = await runTikTok(t, 'none', [], 0, false, { leftover: 'same', spaces: [leftoverSpace] });
  assert.equal(report.ok, true, report.error);
  assert.deepEqual(files, []);
  assert.equal(posts.length, 1);
  // 목록을 본 새 공간(81)을 닫고 7번에서 이은 뒤 7번도 닫는다.
  const finished = calls.filter(c => !c.stage).map(c => c.script.match(/taskSpace\((\d+)\)/)[1]);
  assert.deepEqual(finished, ['81', '7']);
});

test('TikTok 남은 공간에서 이미 예약을 눌렀거나 같은 편의 공간이 여럿이면 새로 올리지도 누르지도 않는다', async t => {
  for (const [scene, error] of [[{ submitted: true, spaces: [leftoverSpace] }, /이미 눌렀습니다/],
    [{ spaces: [leftoverSpace, { ...leftoverSpace, id: 8 }] }, /여럿입니다/]]) {
    const { report, files, posts } = await runTikTok(t, 'none', [], 0, false, { leftover: 'same', ...scene });
    assert.match(report.error, error);
    assert.deepEqual(files, []);
    assert.equal(posts.length, 0);
  }
});

test('TikTok 남은 공간이 다른 편이거나 도구의 것이 아니면 새로 올린다', async t => {
  for (const scene of [{ leftover: '다른 지문', spaces: [leftoverSpace] },
    { spaces: [{ ...leftoverSpace, ownership: 'user' }, { ...leftoverSpace, name: 'synk-tiktok-reply' }, { ...leftoverSpace, profileId: 'Profile 7' }] }]) {
    const { report, files, posts } = await runTikTok(t, 'none', [], 0, false, scene);
    assert.equal(report.ok, true, report.error);
    assert.deepEqual(files, ['video.mp4', 'cover.png']);
    assert.equal(posts.length, 1);
  }
});
