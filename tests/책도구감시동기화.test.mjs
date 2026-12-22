import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { findWatchDocument, main, maskSensitive, syncToolWatch } from '../tools/책자동화/도구감시동기화.mjs';

const tool = path.resolve(import.meta.dirname, '../tools/책자동화/도구감시동기화.mjs');
const name = 'SYNK 도서 웹북 도구 변경점 주간 감시';
const doc = { id: 'watch_1', name, mimeType: 'application/vnd.google-apps.document', modifiedTime: '2026-12-21T03:00:00Z' };
const client = { client_id: 'fake-client', client_secret: 'fake-secret' };
const credentials = { ...client, refresh_token: 'fake-refresh' };
const access = 'fake-access';
const read = file => fs.readFileSync(file, 'utf8');
const save = (file, obj) => fs.writeFileSync(file, JSON.stringify(obj));

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'book-watch-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const credentialsFile = path.join(dir, 'drive-oauth.json');
  const output = path.join(dir, 'watch', 'latest.md');
  const meta = path.join(dir, 'watch', 'meta.json');
  save(credentialsFile, credentials);
  const calls = [];
  const source = { file: doc, text: '도구 업데이트' };
  async function fetchImpl(url, init) {
    const { hostname, pathname, searchParams } = new URL(url);
    calls.push({ hostname, pathname, searchParams, init });
    if (hostname === 'oauth2.googleapis.com') return Response.json({ access_token: access });
    if (pathname === '/drive/v3/files') return Response.json({ files: [source.file] });
    if (pathname.endsWith('/export') || searchParams.has('alt')) {
      return source.text instanceof Response ? source.text : new Response(source.text);
    }
    return Response.json(source.file);
  }
  const opts = { output, credentialsFile, fetchImpl };
  const run = () => syncToolWatch({ ...opts, execute: true });
  return { dir, credentialsFile, output, meta, source, calls, opts, run, fetchImpl };
}

test('기본 미리보기는 OAuth 갱신 후 Google Docs를 내보내고 가린 앞부분만 반환한다', async t => {
  const { source, calls, opts, output } = setup(t);
  source.text = '\uFEFF파일 검색 변경\r\nme@example.org fake-access fake-refresh fake-secret\r\n' + '가'.repeat(201);
  const result = await syncToolWatch(opts);
  assert.deepEqual(Object.keys(result).sort(), ['chars', 'fileId', 'modifiedTime', 'name', 'preview']);
  assert.equal(result.fileId, doc.id);
  assert.equal(result.name, name);
  assert.equal(result.modifiedTime, doc.modifiedTime);
  assert.equal(result.preview.length, 200);
  assert.ok(result.chars > 200);
  assert.match(result.preview, /^파일 검색 변경\n/);
  assert.doesNotMatch(JSON.stringify(result), /me@|fake-/);
  assert.equal(fs.existsSync(path.dirname(output)), false);
  assert.equal(calls.length, 3);
  const [token, list, body] = calls;
  assert.equal(token.hostname + token.pathname, 'oauth2.googleapis.com/token');
  assert.equal(token.init.method, 'POST');
  assert.deepEqual(Object.fromEntries(token.init.body), { ...credentials, grant_type: 'refresh_token' });
  assert.equal(list.searchParams.get('orderBy'), 'modifiedTime desc');
  assert.equal(body.pathname, '/drive/v3/files/watch_1/export');
  assert.equal(body.searchParams.get('mimeType'), 'text/plain');
  for (const req of [list, body]) {
    assert.equal(req.hostname, 'www.googleapis.com');
    assert.equal(req.init.headers.Authorization, 'Bearer ' + access);
    assert.equal(req.init.redirect, 'error');
  }
});

test('이름이 포함된 최신 지원 문서를 찾고 빈 페이지와 휴지통, 다른 형식은 건너뛴다', async () => {
  const pages = [
    { files: [{ ...doc, trashed: true }, { ...doc, name: '다른 문서' }, { ...doc, mimeType: 'application/pdf' }], nextPageToken: 'next' },
    { files: [doc, { ...doc, id: 'newest', name: '12월 ' + name + '.md', mimeType: 'text/markdown', modifiedTime: '2026-12-22T00:00:00Z' }] },
  ];
  const tokens = [];
  const chosen = await findWatchDocument({ accessToken: access, fetchImpl(url) {
    tokens.push(new URL(url).searchParams.get('pageToken'));
    return Response.json(pages.shift());
  } });
  assert.deepEqual(tokens, [null, 'next']);
  assert.equal(chosen.id, 'newest');
  await assert.rejects(findWatchDocument({ accessToken: access, fetchImpl: () => Response.json({ files: [] }) }), /document_not_found/);
});

test('문서 ID가 우선이며 md와 txt를 직접 내려받고 installed와 별도 client.json을 읽는다', async t => {
  const { dir, source, credentialsFile, output, fetchImpl, calls } = setup(t);
  for (const ext of ['md', 'txt']) {
    calls.length = 0;
    if (ext === 'md') save(credentialsFile, { refresh_token: credentials.refresh_token, installed: client });
    else {
      save(credentialsFile, { refresh_token: credentials.refresh_token });
      save(path.join(dir, 'client.json'), { installed: client });
    }
    source.file = { ...doc, name: 'note.' + ext, mimeType: 'text/plain' };
    const result = await main(['--문서이름', '다른 제목', '--문서id', doc.id, '--자격파일', credentialsFile,
      '--출력', output, '--미리보기', '--json'], { fetchImpl });
    assert.equal(result.name, source.file.name);
    assert.equal(calls[0].init.body.get('client_secret'), client.client_secret);
    assert.deepEqual(calls.slice(1).map(c => c.pathname), ['/drive/v3/files/watch_1', '/drive/v3/files/watch_1']);
    assert.equal(calls[2].searchParams.get('alt'), 'media');
    assert.ok(!fs.existsSync(output));
  }
});

test('가린 본문과 메타를 원자 저장하며 동일 문서 재실행은 쓰지 않고 사라진 파일은 복원한다', async t => {
  const { run, output, meta, source } = setup(t);
  source.text = '한글 검색 개선\r\nprivate@example.org\r\nBearer fake-access\r\nfake-secret fake-refresh';
  source.file = { ...doc, name: name + ' private@example.org' };
  const first = await run();
  assert.equal(first.unchanged, false);
  const data = JSON.parse(read(meta));
  assert.deepEqual(data, { fileId: doc.id, name: first.name, modifiedTime: doc.modifiedTime, syncedAt: first.syncedAt,
    sha256: createHash('sha256').update(read(output)).digest('hex'), bytes: Buffer.byteLength(read(output)) });
  assert.ok(Number.isFinite(Date.parse(data.syncedAt)));
  assert.match(read(output), /^한글 검색 개선\n/);
  assert.doesNotMatch(read(output) + read(meta) + JSON.stringify(first), /fake-|private@|\r/);
  assert.deepEqual(fs.readdirSync(path.dirname(output)).sort(), ['latest.md', 'meta.json']);
  const files = [output, meta];
  for (const file of files) {
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    fs.utimesSync(file, 10000, 10000);
  }
  assert.equal((await run()).unchanged, true);
  for (const file of files) assert.equal(fs.statSync(file).mtimeMs, 10_000_000);
  fs.unlinkSync(output);
  assert.equal((await run()).unchanged, false);
  source.file = { ...doc, id: 'watch_2' };
  assert.equal((await run()).unchanged, false);
  assert.equal(JSON.parse(read(meta)).fileId, 'watch_2');
});

for (const [kind, content] of [['손상된 JSON', '{"fileId":'], ['빈 파일', ''], ['null', 'null'], ['배열', '[]']]) {
  test('meta.json이 ' + kind + '일 때 검증한 새 문서와 메타를 저장한다', async t => {
    const { source, run, output, meta } = setup(t);
    await run();
    fs.writeFileSync(meta, content);
    source.text = '새 도구 업데이트';
    assert.equal((await run()).unchanged, false);
    assert.equal(read(output), source.text);
    const data = JSON.parse(read(meta));
    assert.equal(data.fileId, doc.id);
    assert.equal(data.sha256, createHash('sha256').update(source.text).digest('hex'));
    assert.equal(data.bytes, Buffer.byteLength(source.text));
    assert.equal((await run()).unchanged, true);
  });
}

test('빈 본문, 잘못된 UTF-8, 512KB 초과와 다운로드 오류는 직전 두 파일을 지킨다', async t => {
  const { source, run, output, meta } = setup(t);
  await run();
  const before = [read(output), read(meta)];
  for (const [text, error] of [
    ['\uFEFF \r\n\t', /empty_document/],
    [Buffer.from([0xff]), /drive_export_failed/],
    [new Response('짧음', { headers: { 'Content-Length': 524289 } }), /document_too_large/],
    ['가'.repeat(175000), /document_too_large/],
    [new Response(access, { status: 403 }), /drive_export_failed/],
  ]) {
    source.text = text;
    await assert.rejects(run(), error);
    assert.deepEqual([read(output), read(meta)], before);
  }
  source.text = '가'.repeat(174762) + 'ab';
  assert.equal((await run()).bytes, 524288);
});

test('자격 파일과 OAuth 오류의 원문은 외부에 내보내지 않는다', async t => {
  const { credentialsFile, opts } = setup(t);
  for (const fetchImpl of [() => { throw Error(access); }, () => new Response(access, { status: 400 }), () => new Response(access)]) {
    await assert.rejects(syncToolWatch({ ...opts, fetchImpl }), { message: 'oauth_refresh_failed' });
  }
  fs.writeFileSync(credentialsFile, access);
  await assert.rejects(syncToolWatch(opts), { message: 'invalid_oauth_credentials' });
});

test('이메일, 키, 토큰과 Windows, Unix 개인 경로를 가린다', () => {
  for (const secret of ['person+book@example.org', 'sk-private0123456789', 'AIza' + 'private'.repeat(5),
    'api_key=private', '"refresh_token": "private"', 'Bearer private', 'ghp_private', 'ya29.private',
    'C:\\Users\\private name\\book', '/home/private/docs', '/Users/private/book', '\\\\server\\private']) {
    assert.doesNotMatch(maskSensitive(secret), /private|person/);
  }
  assert.equal(maskSensitive('웹북 검색 기능이 바뀌었습니다.'), '웹북 검색 기능이 바뀌었습니다.');
});

test('저장소 내부와 정션을 통한 출력은 자격 파일을 읽기 전 종료 코드 2로 막는다', t => {
  const { dir } = setup(t);
  const alias = path.join(dir, 'alias');
  fs.symlinkSync(import.meta.dirname, alias, 'junction');
  const stderr = path.join(dir, 'stderr.json');
  for (const base of [import.meta.dirname, alias]) {
    const fd = fs.openSync(stderr, 'w');
    try {
      const r = spawnSync(process.execPath, [tool, '--출력', path.join(base, '없는폴더/latest.md'),
        '--자격파일', path.join(dir, '없음.json'), '--실행', '--json'], { stdio: ['ignore', 'ignore', fd] });
      assert.ifError(r.error);
      assert.equal(r.status, 2);
    } finally { fs.closeSync(fd); }
    assert.match(JSON.parse(read(stderr)).error, /저장소/);
  }
});

test('출력과 메타가 자격 파일에 겹치거나 메타가 폴더이면 내려받기 전에 막는다', async t => {
  const { dir, opts, calls, credentialsFile, output, meta, run } = setup(t);
  const alias = path.join(dir, 'linked');
  const auth = path.join(dir, 'auth');
  fs.mkdirSync(auth);
  fs.symlinkSync(auth, alias, 'junction');
  save(path.join(auth, 'meta.json'), credentials);
  await assert.rejects(syncToolWatch({ ...opts, output: credentialsFile, execute: true }), /invalid_output/);
  await assert.rejects(syncToolWatch({ ...opts, credentialsFile: path.join(auth, 'meta.json'),
    output: path.join(alias, 'latest.md'), execute: true }), /invalid_output/);
  fs.mkdirSync(meta, { recursive: true });
  await assert.rejects(run(), /invalid_output/);
  assert.equal(calls.length, 0);
  assert.equal(fs.existsSync(output), false);
  assert.deepEqual(JSON.parse(read(credentialsFile)), credentials);
});

test('책 도구감시는 일요일 21시 30분에 실행하고 두 초안 예약을 유지한다', () => {
  const file = path.join(path.dirname(tool), '예약설치.ps1');
  assert.match(read(file), /-Weekly -DaysOfWeek Sunday -At '21:30'/);
  if (process.platform !== 'win32') return;
  for (const remove of [false, true]) {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file,
      ...(remove ? ['-Remove'] : []), '-DryRun'], { encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.trim().split(/\r?\n/);
    assert.equal(lines.length, 3);
    assert.ok(lines.every(line => line.startsWith(remove ? '제거 ' : '설치 ')));
    assert.match(lines[0], /SYNK 책 도구감시 동기화 .*일요일 21:30.*도구감시동기화\.mjs --실행 --json/);
    assert.match(lines[1], /주간업데이트 초안 .*22:00/);
    assert.match(lines[2], /주문코드 초안 .*매시간/);
  }
});
