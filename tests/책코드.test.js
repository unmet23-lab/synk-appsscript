'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdtemp, rm, writeFile, mkdir } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { Workspace } = require('../tools/작업실예약.js');

const CODES = '/api/admin/book-orders/reader-codes', RELEASES = '/api/admin/book-orders/releases';
const ID = 'rc_' + 'd'.repeat(24), CODE = 'SYNK-TEST-ABCD', ORDER = 'Example-Order-0001';
const SECRET = 'fixture-workspace-cookie', CSRF = 'fixture-workspace-csrf';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const issue = (channel, weeks, ...options) => ['발급', '--판매처', channel, '--주문', ORDER, '--주', weeks, ...options];

async function run(args, ws) {
  const { main } = await import('../tools/책코드.mjs');
  const output = [];
  await main(args, { connect: async () => ws, log: text => output.push(text) });
  const text = output.join('\n');
  for (const value of [ORDER, SECRET, CSRF]) assert.ok(!text.includes(value));
  return text;
}

test('잘못된 인자와 기간은 관리자 연결 전에 거절하고 입력을 출력하지 않는다', async () => {
  const { main } = await import('../tools/책코드.mjs');
  let calls = 0;
  const output = [];
  for (const argv of [
    [], ['발급'], ['목록', '--실행'], ['판올리기'], ['판회수', 'ko'], ['판회수', 'mn', '1.3'], ['판회수', 'ko', '../1'], ['회수', 'rc_123'], ['회수', '--주문', ORDER],
    ['회수', ID, '--판매처', 'kmong', '--주문', ORDER], ['회수', '--판매처', 'kmong', '--주문', 'x\ny'],
    issue('unknown', '12'), issue('kmong', '12', '--언어', 'mn'), issue('kmong', '12', '--특전일', '366'),
    issue('kmong', '12', '--주', '52'), issue('gumroad', '12', '--실행'), ['발급', '--판매처', 'kmong', '--주', '12'],
    ...['0', '1', '13', '26', '012', '12주', '52.0', '104'].map(weeks => issue('kmong', weeks)),
  ]) {
    await assert.rejects(main(argv, { connect: () => { calls++; }, log: text => output.push(text) }), error => /사용법/.test(error.message) && !error.message.includes(ORDER));
  }
  assert.equal(calls, 0);
  assert.deepEqual(output, []);
});

test('판매처별 기본 언어와 지정 언어로 기간, 코드, 재발급 여부와 안내 링크를 출력한다', async () => {
  for (const [channel, lang, weeks, options] of [
    ['크몽', 'ko', '12', []], ['Gumroad', 'en', '24', []], ['whop', 'en', '52', []],
    ['gumroad', 'ko', '12', ['--언어', 'ko']], ['kdp', 'en', '24', ['--언어', 'en', '--특전일', '10']],
  ]) {
    let sent;
    const duplicate = weeks === '24';
    const output = await run(issue(channel, weeks, ...options), { post: async (path, input) => {
      sent = { path, input };
      return { codeId: ID, accessCode: CODE, weeks: input.weeks, duplicate, order: ORDER, cookie: SECRET };
    } });
    assert.deepEqual(sent, { path: CODES, input: { order: ORDER, channel: channel === '크몽' ? 'kmong' : channel.toLowerCase(),
      weeks: Number(weeks), bookId: lang === 'en' ? 'ai-manual-en-v1' : 'ai-manual-v1', perkDays: channel === 'kdp' ? 10 : 30 } });
    assert.ok(output.includes(ID) && output.includes(CODE) && output.includes(weeks + '주'));
    assert.ok(output.includes(duplicate ? '이미 발급한 코드' : '새로 발급한 코드'));
    assert.ok(output.includes('https://synk.im/ai/manual/' + (lang === 'en' ? 'en/' : '') + '#k=' + CODE));
    assert.ok(output.includes(lang === 'en' ? weeks + ' weeks' : weeks + '주 동안'));
    assert.doesNotMatch(output, /\{(code|link|weeks)\}/);
  }
});

test('목록과 회수는 필요한 칸만 출력하고 주문 번호는 본문으로만 보낸다', async () => {
  const calls = [];
  const ws = {
    async get(path) {
      calls.push(path);
      const extra = { accessCode: CODE, order: ORDER, note: SECRET, csrf: CSRF };
      return path === CODES ? { codes: [{ codeId: ID, weeks: 12, channel: 'kmong', status: 'opened', hasOrder: true, ...extra }] }
        : { releases: [{ lang: 'ko', version: '1.3', status: 'published', files: {}, ...extra }] };
    },
    async post(path, body) {
      calls.push([path, body]);
      return { codeId: ID, status: 'revoked', order: ORDER, session: SECRET };
    },
  };
  const listed = await run(['목록'], ws);
  assert.match(listed, /opened/);
  assert.ok(!listed.includes(CODE));
  assert.match(await run(['판목록'], ws), /1\.3.*published/);
  assert.match(await run(['회수', ID], ws), /회수했습니다/);
  assert.match(await run(['회수', '--주문', ORDER, '--판매처', 'whop'], ws), /회수했습니다/);
  assert.deepEqual(calls, [CODES, RELEASES, [CODES + '/' + ID + '/revoke', {}], [CODES + '/revoke-by-order', { channel: 'whop', order: ORDER }]]);
});

test('연결과 서버 오류의 자격, 세션과 주문 번호를 내보내지 않는다', async () => {
  const { main } = await import('../tools/책코드.mjs');
  const fail = () => { throw Object.assign(new Error([ORDER, SECRET, CSRF].join(' ')), { status: 409 }); };
  for (const connect of [fail, () => ({ post: fail })]) {
    await assert.rejects(main(issue('kmong', '12'), { connect }), error => /409/.test(error.message) && ![ORDER, SECRET, CSRF].some(value => error.message.includes(value)));
  }
});

async function files(t) {
  const root = await mkdtemp(join(tmpdir(), 'synk-book-command-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'plan'));
  const pdf = Buffer.from('%PDF-test'), kit = Buffer.from('PK\x03\x04kit');
  const json = join(root, 'plan', '판.json');
  const manifest = { lang: 'ko', version: '1.10', releasedOn: '2026-12-19', changes: ['실습 수정'], pdf: '../sample.pdf', kit: join(root, 'kit.zip') };
  await writeFile(join(root, 'sample.pdf'), pdf);
  await writeFile(manifest.kit, kit);
  await writeFile(json, JSON.stringify(manifest));
  return { json, manifest, pdf, kit };
}

test('판올리기 미리보기는 판 파일 기준으로 찾아 크기와 해시만 보이고 연결하지 않는다', async t => {
  const { main } = await import('../tools/책코드.mjs');
  const { json, pdf, kit, manifest } = await files(t);
  let connections = 0;
  const out = [], options = { connect() { connections++; }, log: item => out.push(item) };
  await main(['판올리기', json], options);
  assert.deepEqual(out, ['pdf ' + pdf.length + '바이트 SHA-256 ' + sha(pdf), 'kit ' + kit.length + '바이트 SHA-256 ' + sha(kit)]);
  for (const bad of [{ version: '../1' }, { lang: 'mn' }, { changes: [] }, { releasedOn: '2026-02-31' }, { releasedOn: '2999-01-01' }, { pdf: './missing.pdf' }, { pdf: manifest.kit }, { kit: '../sample.pdf' }]) {
    await writeFile(json, JSON.stringify({ ...manifest, ...bad }));
    await assert.rejects(main(['판올리기', json, '--실행'], options));
  }
  assert.equal(connections, 0);
});

test('판올리기는 두 파일을 올리고 공개 전후 목록을 검증한다', async t => {
  const { json, manifest, pdf, kit } = await files(t);
  const path = RELEASES + '/ko/1.10';
  for (const failAt of ['draft', 'published', null]) {
    const calls = [], uploads = [], origin = 'https://company.example.test';
    let status = null, published;
    const ws = new Workspace(origin, { fetchImpl: async (url, options) => {
      calls.push([options.method ?? 'GET', url.replace(origin, '')]);
      if (options.method === 'PUT') {
        const chunks = [];
        for await (const part of options.body) chunks.push(part);
        uploads.push([options.headers, Buffer.concat(chunks)]);
        status = 'draft';
      } else if (options.method === 'POST') {
        published = JSON.parse(options.body);
        status = 'published';
      } else {
        const files = { pdf: { sha256: status === failAt ? sha(kit) : sha(pdf) }, kit: { sha256: sha(kit) } };
        return Response.json({ releases: status ? [{ ...manifest, files, status }] : [] });
      }
      return Response.json({ ok: true });
    } });
    ws.cookie = SECRET;
    ws.csrf = CSRF;
    const task = run(['판올리기', json, '--실행'], ws);
    if (failAt) await assert.rejects(task, /일치하지 않습니다/);
    else assert.ok((await task).endsWith('크몽, Gumroad, Whop에 올려 둔 파일도 새 판으로 바꾼다'));
    const expected = [['GET', RELEASES], ['PUT', path + '/pdf'], ['PUT', path + '/kit'], ['GET', RELEASES]];
    if (failAt !== 'draft') {
      expected.push(['POST', path + '/publish'], ['GET', RELEASES]);
      assert.deepEqual(published, { releasedOn: manifest.releasedOn, changes: manifest.changes, files: { pdf: sha(pdf), kit: sha(kit) } });
    }
    assert.deepEqual(calls, expected);
    for (const [index, [headers, bytes]] of uploads.entries()) {
      assert.deepEqual(bytes, [pdf, kit][index]);
      assert.equal(headers['x-content-sha256'], sha(bytes));
      assert.deepEqual([headers.cookie, headers.origin, headers['x-csrf-token']], [SECRET, origin, CSRF]);
    }
  }
});

test('이미 공개한 판을 다시 올리면 파일을 보내지 않고, 내용이 다르면 판 번호를 올리게 한다', async t => {
  const { json, manifest, pdf, kit } = await files(t);
  for (const [extra, want] of [[{}, null], [{ changes: ['다른 글'] }, /판 번호를 올려/], [{ status: 'withdrawn' }, /판 번호를 올려/]]) {
    const calls = [];
    const ws = { get: async path => { calls.push(path); return { releases: [{ ...manifest, status: 'published', files: { pdf: { sha256: sha(pdf) }, kit: { sha256: sha(kit) } }, ...extra }] }; } };
    const task = run(['판올리기', json, '--실행'], ws);
    if (want) await assert.rejects(task, want); else assert.match(await task, /이미 공개한 판입니다/);
    assert.deepEqual(calls, [RELEASES]);
  }
});

test('판회수는 그 판만 내리고 목록으로 확인한다', async () => {
  for (const status of ['withdrawn', 'published']) {
    const calls = [];
    const ws = { post: async (path, body) => { calls.push([path, body]); return {}; }, get: async () => ({ releases: [{ lang: 'ko', version: '1.3', status, files: {} }] }) };
    const task = run(['판회수', 'ko', '1.3'], ws);
    if (status === 'published') await assert.rejects(task, /확인하지 못했습니다/); else assert.match(await task, /ko 1\.3 판을 내렸습니다/);
    assert.deepEqual(calls, [[RELEASES + '/ko/1.3/withdraw', {}]]);
  }
});
