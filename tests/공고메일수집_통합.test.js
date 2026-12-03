'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { prepareNotice, dispatchNotice, scan } = require('../tools/수집/공고메일.js');
const { MAX_MAIL_BYTES, MAX_BATCH_BYTES, MAX_BATCH_MAILS } = require('../tools/수집/공고메일MIME.js');

const folder = path.join(__dirname, 'fixtures', 'notice-mail');

// Korea-specific notice titles in 01, 05 and 15 also occur in the existing contest-map tests.
// All mailbox addresses, credentials and other personal data below are invented test values.
// MIME shapes include CPython 3.14.10 Lib/test/test_email/data cases msg_15 (nested alternative),
// msg_17 (wrong boundary), msg_25 (return report without a boundary), msg_43 (quarantine)
// and msg_46 (forwarded message/rfc822). The original headers, attachments and private correspondence
// were not imported. These local EML fixtures model delivery formats, not an actual user's inbox.
const notices = [
  ['01-contest-contacts', 'contest', '응답하라 제천 AI영상 공모전',
    { eligibility: '만 14세 이상 제천시민', deadline: '2026-12-18', deliverables: /영상 1편/ }],
  ['02-grant-html', 'support', '[모집 공고] 겨울 창업 지원사업', { eligibility: '창업 3년 이내 기업' }],
  ['03-euckr-base64', 'contest', '지역 기록사진 공모전', { deliverables: '흑백 사진 두 장' }],
  ['04-grant-quoted-printable', 'support', '시제품 제작 지원사업', { summary: '초기 창업 팀의 시제품 제작을 지원합니다.' }],
  ['05-nested-alternative', 'contest', '세라믹 AI 영상 공모전', { deliverables: '가로 영상 한 편' }],
  ['06-attachment-links', 'contest', '지역 경관 사진 공모전', { deliverables: /풍경 사진/, summary: /사진을 공모합니다/ }],
  ['07-text-attachment', 'contest', '함께 걷는 길 영상 공모전', { organizer: '예시교통센터', deliverables: '보행 영상' }],
  ['08-attached-message', 'support', '청년 예술 지원사업', { organizer: '예시청년재단', eligibility: '독립 예술 단체' }],
  ['09-html-hidden', 'contest', '숲길 포스터 공모전', { eligibility: '전국 학생' }],
  ['10-forwarded-public', 'support', '창작자 입주 지원사업 안내', { organizer: '예시창작지원센터', eligibility: '지역 창작자' }],
  ['11-financial-fields', 'support', '지역 상점 지원사업 모집 공고', { eligibility: /지역 소상공인/, summary: /판로 개척/ }],
  ['12-auth-fields', 'contest', '청년 애니메이션 공모전',
    { deliverables: /짧은 애니메이션/, summary: /지역 이야기를 모집/, aiPolicy: '출품 시 도구를 기재합니다.' }],
  ['13-unclosed-html', 'contest', '어린이 안전 포스터 공모전', { deliverables: '어린이 안전 포스터', deadline: '2026-12-21' }],
  ['14-html-related', 'support', '주말 작가 지원사업', { eligibility: '신인 작가' }],
  ['15-contest-allowlist', 'contest', '문경시 관광 AI 영상 공모전', { summary: '지역 풍경을 영상에 담습니다.' }],
];
const exclusions = [
  ['16-personal-reply', 'private'], ['17-personal-message', 'unrecognized'],
  ['18-login-code', 'private'], ['19-payment', 'private'], ['20-quarantine', 'private'],
  ['21-bounce-missing-boundary', 'unreadable'], ['22-mime-broken', 'unreadable'],
  ['23-euckr-invalid', 'unreadable'], ['24-base64-invalid', 'unreadable'], ['25-enclosed-private', 'unreadable'],
];
const allowed = new Set(['title', 'kind', 'organizer', 'eligibility', 'deliverables', 'deadline', 'summary', 'aiPolicy']);
const privateValues = [
  'example.test', 'Dispatch Fixture', 'Inbox Fixture', 'trace-', '010-1234-5678', '02-876-5432',
  '980-76-54321', '555-123456-777', '654321', 'fixture-token-12', 'DoNotShare',
  'opaque06', 'secret06', '첨부전용비밀일곱', 'private-07', '내부분리비밀여덟',
  'script-secret09', 'head-secret09', 'comment-secret09', 'secret09', '숨은내용아홉',
  'secret14', 'attachment-secret-14', '병력별도보관열다섯', '열다섯내부회원', '신청인 개인 사유',
];

function checkPublic(value) {
  const json = JSON.stringify(value);
  assert.doesNotMatch(json, /@|https?:\/\/|Content-Type|Content-Disposition|Message-ID|Forwarded message/i);
  for (const secret of privateValues) assert.ok(!json.includes(secret), `공개하지 않는 값: ${secret}`);
}

test('픽스처 목록은 서로 다른 EML 25종과 정확히 일치한다', () => {
  const expected = [...notices, ...exclusions].map(([id]) => id + '.eml').sort();
  assert.equal(new Set(expected).size, 25);
  assert.deepEqual(fs.readdirSync(folder).filter(name => name.endsWith('.eml')).sort(), expected);
});

for (const [id, kind, title, fields] of notices) {
  test(id + ' 공개 공고 칸만 한 번 전달', async () => {
    const raw = fs.readFileSync(path.join(folder, id + '.eml'));
    const first = prepareNotice(raw);
    assert.equal(first.status, 'notice');
    const calls = [];
    const next = await dispatchNotice(raw, (...args) => calls.push(args));
    assert.deepEqual(next, first);
    assert.deepEqual(calls, [[first.notice]]);
    const notice = calls[0][0];
    checkPublic(calls[0]);
    assert.deepEqual(Object.keys(notice).filter(key => !allowed.has(key)), []);
    assert.equal(notice.kind, kind);
    assert.equal(notice.title, title);
    for (const [key, expected] of Object.entries(fields)) {
      if (expected instanceof RegExp) assert.match(notice[key], expected, key);
      else assert.equal(notice[key], expected, key);
    }
  });
}
for (const [id, reason] of exclusions) {
  test(id + ' 외부 호출 0회', async () => {
    const raw = fs.readFileSync(path.join(folder, id + '.eml'));
    const result = await dispatchNotice(raw, () => assert.fail('보류된 메일을 전송했습니다.'));
    assert.deepEqual(result, { status: 'skipped', reason });
  });
}

test('폴더 CLI에서 메일 원문, 경로, 첨부와 비공개 정보가 출력되지 않는다', () => {
  const cli = path.resolve(__dirname, '../tools/수집/공고메일.js');
  const result = spawnSync(process.execPath, [cli, folder], { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const { results } = JSON.parse(result.stdout);
  assert.equal(results.length, 25);
  assert.deepEqual(results.filter(item => item.status === 'notice').map(item => item.notice.title),
    notices.map(([, , title]) => title));
  checkPublic(results);
  assert.ok(!result.stdout.includes(folder));
});

test('개별 파일과 폴더의 25개 결과는 바이트·순서가 같고 폴더의 Python은 한 번 기동한다', async t => {
  const child = require('node:child_process');
  const calls = [];
  t.mock.method(child, 'spawnSync', (cmd, args, options) => {
    if (args.some(arg => arg.endsWith('공고메일해독.py'))) calls.push(args.includes('--batch') ? 'batch' : 'single');
    return spawnSync(cmd, args, options);
  });
  const names = fs.readdirSync(folder).filter(name => /\.eml$/i.test(name)).sort();
  const singleResults = [];
  for (const name of names) singleResults.push(...(await scan(path.join(folder, name))).results);
  assert.deepEqual(calls, Array(names.length).fill('single'));
  const batched = await scan(folder);
  assert.deepEqual(calls.slice(names.length), ['batch']);
  assert.deepEqual(Buffer.from(JSON.stringify(batched)), Buffer.from(JSON.stringify({ results: singleResults })));
});

test('폴더 묶음은 원문 크기와 통 수를 제한하고 읽지 못한 파일의 자리도 보존한다', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-mail-batch-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const header = Buffer.from('valid-looking local test mail');
  const large = Buffer.alloc(MAX_MAIL_BYTES, 97);
  fs.writeFileSync(path.join(dir, '00.eml'), large);
  fs.writeFileSync(path.join(dir, '01.eml'), large);
  fs.writeFileSync(path.join(dir, '02.eml'), '');
  for (let n = 0; n <= MAX_BATCH_MAILS; n++) fs.writeFileSync(path.join(dir, '03-' + n + '.eml'), header);
  fs.writeFileSync(path.join(dir, '04.eml'), Buffer.alloc(MAX_MAIL_BYTES + 1, 98));
  const calls = [];
  t.mock.method(require('node:child_process'), 'spawnSync', (cmd, args, { input, timeout }) => {
    assert.ok(args.includes('--batch'));
    const count = input.readUInt32BE(0);
    assert.equal(timeout, 30000 * count);
    calls.push(count);
    assert.ok(count <= MAX_BATCH_MAILS && input.length - (count + 1) * 4 <= MAX_BATCH_BYTES);
    let offset = 4;
    const lines = [];
    for (let i = 0; i < count; i++) {
      const size = input.readUInt32BE(offset);
      assert.ok(size && size <= MAX_MAIL_BYTES);
      offset += 4 + size;
      lines.push(JSON.stringify([i, { subject: '공모전', kind: 'text/plain', text: '주최: 시험재단' }]));
    }
    assert.equal(offset, input.length);
    return { status: 0, stdout: Buffer.from(lines.join('\n') + '\n') };
  });
  const { results } = await scan(dir);
  assert.deepEqual(calls, [2, MAX_BATCH_MAILS, 1]);
  assert.equal(results.length, MAX_BATCH_MAILS + 5);
  assert.deepEqual(results.map((r, i) => r.status === 'skipped' ? i : -1).filter(i => i >= 0), [2, results.length - 1]);
});

test('해독기 기동·시간 초과·개수·순서·틀 손상은 고정 오류로 끝나고 일부 메일을 반환하지 않는다', async t => {
  const count = fs.readdirSync(folder).filter(name => /\.eml$/i.test(name)).length;
  const lines = Array.from({ length: count }, (_, i) => JSON.stringify([i, null]));
  const swap = lines.slice();
  [swap[0], swap[1]] = [swap[1], swap[0]];
  const privateError = 'NOT-A-PUBLIC-NOTICE';
  const mocked = t.mock.method(require('node:child_process'), 'spawnSync');
  mocked.mock.mockImplementation(() => ({ status: 0, stdout: Buffer.from(lines.join('\n') + '\n') }));
  assert.deepEqual((await scan(folder)).results, Array.from({ length: count }, () => ({ status: 'skipped', reason: 'unreadable' })));
  for (const bad of [
    { error: Error(privateError), status: null },
    { error: Object.assign(Error(privateError), { code: 'ETIMEDOUT' }), status: null },
    { status: 65, stdout: Buffer.from(lines.join('\n') + '\n') },
    { status: 0, stdout: Buffer.from(lines.slice(1).join('\n') + '\n') },
    { status: 0, stdout: Buffer.from(swap.join('\n') + '\n') },
    { status: 0, stdout: Buffer.from(lines.join('\n')) },
    { status: 0, stdout: Buffer.from([privateError, ...lines.slice(1)].join('\n') + '\n') },
    { status: 0, stdout: Buffer.from(['[0,{}]', ...lines.slice(1)].join('\n') + '\n') },
  ]) {
    mocked.mock.mockImplementation(() => bad);
    await assert.rejects(scan(folder), error => error.code === 'MAIL_RUNTIME' &&
      error.message === 'PC의 Python 3 메일 해독기를 실행할 수 없습니다.');
  }
});

test('Python은 자른 프레임·범위를 벗어난 길이·지정 건수 뒤 바이트를 실행 오류로 알린다', () => {
  const decoder = path.resolve(__dirname, '../tools/수집/공고메일해독.py');
  const word = n => { const buffer = Buffer.alloc(4); buffer.writeUInt32BE(n); return buffer; };
  for (const input of [Buffer.alloc(3), word(0), word(MAX_BATCH_MAILS + 1),
    Buffer.concat([word(1), word(MAX_MAIL_BYTES + 1)]), Buffer.concat([word(1), word(5), Buffer.from('x')]),
    Buffer.concat([word(1), word(1), Buffer.from('xy')])]) {
    const result = spawnSync(process.platform === 'win32' ? 'python' : 'python3',
      ['-I', '-B', '-X', 'utf8', decoder, '--batch'], { input, windowsHide: true });
    assert.equal(result.status, 70);
    assert.equal(result.stderr.length, 0);
  }
});

test('묶음의 번호와 줄바꿈은 개별 해독 응답의 크기 한도와 별도로 센다', t => {
  const { readMailBatch } = require('../tools/수집/공고메일MIME.js');
  const outputLimit = 1024 * 1024;
  const record = { subject: '공모전', kind: 'text/plain', text: '' };
  record.text = 'a'.repeat(outputLimit - Buffer.byteLength(JSON.stringify(record)));
  const raws = Array.from({ length: 11 }, () => Buffer.from('a'));
  const mock = t.mock.method(require('node:child_process'), 'spawnSync');
  for (const index of [0, 10]) {
    const entries = raws.map((_, i) => i === index ? record : null);
    mock.mock.mockImplementation(() => ({ status: 0, stdout: Buffer.from(
      entries.map((entry, i) => '[' + i + ', ' + JSON.stringify(entry) + ']\n').join('')) }));
    assert.equal(readMailBatch(raws)[index].body.length, record.text.length);
    entries[index] = { ...record, text: record.text + 'a' };
    assert.throws(() => readMailBatch(raws), { code: 'MAIL_RUNTIME' });
  }
});

test('폴더 안의 HTML 해석기 장애는 비공개 메일 보류와 구분한다', async t => {
  const moduleLoader = require('node:module'), load = moduleLoader._load;
  t.mock.method(moduleLoader, '_load', function (...args) {
    if (args[0] === 'esbuild') throw Error('TEST_ONLY_CSS_ERROR');
    return load.apply(this, args);
  });
  await assert.rejects(scan(folder), { code: 'MAIL_RUNTIME', message: 'PC의 CSS 해석기를 실행할 수 없습니다.' });
});
