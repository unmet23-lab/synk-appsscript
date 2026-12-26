'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { main, runner, LEFT_OUT, RUN_LOGS } = require('./offsite.cjs');
const { keyId } = require('./cipher.cjs'), OWNER = '77yuhbs@gmail.com';
const DAY = 86400000, md5 = text => crypto.createHash('md5').update(text).digest('hex'), sha256 = text => crypto.createHash('sha256').update(text).digest('hex');
const ALL = ['archive', 'files', 'documents', 'database', 'storage', 'vault'];

/** A company server in a folder: its settings, its live files, Google and Supabase as `fetch`, restic and the readers as `run`. */
function server(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'offsite-')), at = (...names) => path.join(root, ...names), put = (file, value) => { fs.mkdirSync(path.dirname(at(file)), { recursive: true }); fs.writeFileSync(at(file), typeof value === 'string' ? value : JSON.stringify(value)); };
  const f = { at, put, clock: Date.UTC(2026, 11, 30, 10, 40), sent: [], calls: [], waits: [], mails: [], asked: [], broken: {}, tables: 234, objects: [], bodies: { paper: 'PK a paper', note: 'a note', key: 'a key' }, tags: {}, refused: 0 };
  const { publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  put('conf/config.json', { dbHost: 'h', dbUser: 'u', dbRef: 'ref' });
  put('conf/credentials.json', { drive77: { refresh_token: OWNER }, storageKey: 'test_fixture_only' }); put('conf/public.pem', publicKey);
  put('conf/offsite.json', { base: 's3:https://s3.example/bucket', region: 'us-west-004', id: 'test_id', key: 'test_key', passwords: { server: 'test_a', supabase: 'test_b' } });
  put('conf/native.json', [{ id: 'paper', role: 'research', exportMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }]);
  f.vaultKey = { kind: 'supabase-vault-root-key-dependency', status: 'success', projectRef: 'ref', encryptionKeyId: keyId(publicKey), remoteAccount: OWNER, sourceKeySha256: 'a'.repeat(64), sourceKeyVersion: 'a'.repeat(64), managementPatTransferred: false, encrypted: { bytes: 5, sha256: sha256('a key'), md5: md5('a key') } };
  f.bodies.list = JSON.stringify(f.vaultKey);
  f.vaultKey.remote = [['key', 'vault-root/key.enc'], ['list', 'vault-root/key.enc.manifest.json']].map(([id, name]) => ({ driveFileId: id, path: name, bytes: f.bodies[id].length, sha256: sha256(f.bodies[id]) }));
  put('conf/vault-key-dependency.json', f.vaultKey);
  put('data/messenger/drive-storage.json', { connections: [{ id: 'c1', email: 'a@example.com', credentials: { refresh_token: 'a@example.com' } }] });
  f.sources = { registryPath: at('data/messenger/drive-storage.json'), activeConnectionId: 'c1', files: [{ fileId: 'n1', connectionId: 'c1', remoteId: 'note', md5: md5('a note') }], archives: [{ path: '/archives/synk-server-recovery-1.tar.gz' }] };
  const fails = name => { if (f.broken[name] > 0) { f.broken[name]--; return true; } return false; };
  const run = async (command, args, { code, env, to }) => {
    f.calls.push([command, ...args]);
    if (command === 'py') {
      const name = path.basename(args[1]) === 'pg-client.py' ? args[2] : 'sources';
      if (fails(name)) throw Error(`${code}_1`);
      return { sources: () => JSON.stringify(f.sources), psql: () => JSON.stringify(f.objects), pg_restore: () => args.includes('-l') ? '1; 0 1 TABLE DATA public t postgres\n'.repeat(f.tables) : '' }[name]();
    }
    assert.equal(command, 'restic'); assert.equal(env.AWS_DEFAULT_REGION, 'us-west-004');
    const repository = env.RESTIC_REPOSITORY.split('/').at(-1), tag = args[args.indexOf('--tag') + 1];
    assert.equal(env.RESTIC_PASSWORD, { server: 'test_a', supabase: 'test_b' }[repository]);
    if (args[0] === 'backup') {
      if (tag === 'archive') f.clock += (f.slow ?? 0) * 60000;
      f.during?.(tag);
      if (fails(tag)) throw Error(`${code}_1`);
      const folder = args.at(-1);
      f.sent.push({ repository, tag, args, held: ['documents', 'storage', 'vault'].includes(tag) ? Object.fromEntries(fs.readdirSync(folder).map(name => [name, fs.readFileSync(path.join(folder, name), 'utf8')])) : undefined });
      return '{"message_type":"summary","data_added_packed":10,"total_bytes_processed":200}\n';
    }
    if (args[0] === 'dump') fs.writeSync(to, 'a dump');
    return '';
  };
  const answer = (body, headers = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { headers });
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const { hostname, pathname, searchParams } = new URL(url), id = pathname.split('/')[4], email = options.headers?.Authorization?.split(' ')[1];
    f.asked.push(pathname);
    if (hostname === 'metadata.google.internal') return answer({ access_token: 'test_fixture_only' });
    if (hostname === 'logging.googleapis.com') { if (f.refused-- > 0) return new Response('', { status: 503 }); f.mails.push(JSON.parse(options.body).entries[0]); return answer({}); }
    if (hostname === 'oauth2.googleapis.com') return answer({ access_token: options.body.get('refresh_token') });
    if (hostname === 'ref.supabase.co') { const name = decodeURIComponent(pathname.split('/authenticated/')[1]); f.clock += (f.slowFile ?? 0) * 60000; return f.bodies[name] === undefined ? new Response('', { status: 500 }) : answer(f.bodies[name], { etag: f.tags[name] ?? `"${md5(f.bodies[name])}"` }); }
    if (pathname.endsWith('/about')) return answer({ user: { emailAddress: email } });
    return searchParams.get('fields') ? answer({ owners: [{ emailAddress: email }], size: f.bodies[id].length, sha256Checksum: sha256(f.bodies[id]), md5Checksum: md5(f.bodies[id]) }) : answer(f.bodies[id]);
  });
  t.mock.method(console, 'log', () => {});
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  f.evening = (days = 0) => { f.clock += days * DAY; for (const list of ['sent', 'calls', 'waits', 'mails', 'asked']) f[list].length = 0; return main({ conf: at('conf'), state: at('state'), here: at('here'), python: 'py', restic: 'restic', run, sleep: async ms => { f.waits.push(ms / 60000); }, now: () => f.clock }); };
  f.state = () => JSON.parse(fs.readFileSync(at('state/state.json'), 'utf8'));
  f.told = () => f.mails.map(({ severity, jsonPayload: { event, role, error, runId } }) => [severity, event, role, error.split(' (see')[0].replace(` ${runId.slice(8)} `, ' '), runId]); // a late mail tells its own evening
  return f;
}

test('저녁마다 여섯 가지가 저마다의 자리에 가고, 쓰는 중인 데이터베이스와 지우기로 한 초안은 파일째 가지 않는다', async t => {
  const f = server(t);
  assert.equal(await f.evening(), 0);
  assert.deepEqual(f.sent.map(one => `${one.repository}/${one.tag}`), ['server/archive', 'server/files', 'server/documents', 'supabase/database', 'supabase/storage', 'supabase/vault']);
  const [archive, files, documents, database, , vault] = f.sent;
  assert.deepEqual(archive.args.slice(-7), ['--stdin-filename', 'synk-server-recovery-1.tar', '--stdin-from-command', '--', 'gzip', '-dc', '/archives/synk-server-recovery-1.tar.gz']);
  assert.deepEqual(files.args.filter(one => one.startsWith('--exclude')), LEFT_OUT.map(name => `--exclude=${path.join(f.at('data'), name)}`));
  assert.ok(['company.sqlite*', 'messenger/messenger.sqlite*', 'pulse-request-media'].every(name => LEFT_OUT.includes(name)) && files.args.includes(f.at('data')));
  assert.deepEqual(documents.held, { 'research.docx': 'PK a paper', 'attachment-n1': 'a note' });
  assert.deepEqual(database.args.filter(one => one.startsWith('--exclude')), RUN_LOGS.map(table => `--exclude-table-data=${table}`));
  assert.ok(database.args.includes('--stdin-from-command'), '뜨다가 끊긴 것은 restic이 남기지 않는다');
  assert.deepEqual(vault.held, { 'key.enc': 'a key', 'key.enc.manifest.json': f.bodies.list });
  assert.deepEqual([f.state().status, Object.keys(f.state().done).filter(name => ALL.includes(name)), f.state().done.database.tables, f.mails.length], ['success', ALL, 234, 0]);
});

test('정리와 되읽기는 이레에 한 번 두 자리 모두 하고, 못 했으면 다음 날 다시 한다', async t => {
  const f = server(t), tidied = () => f.calls.filter(([, verb]) => verb === 'forget' || verb === 'check').map(([, verb]) => verb).join(' ');
  await f.evening(); assert.equal(tidied(), 'forget check forget check');
  const forget = f.calls.find(([, verb]) => verb === 'forget').join(' ');
  assert.match(forget, /--group-by tags --keep-within 50d --prune --max-unused 0$/);
  await f.evening(1); assert.equal(tidied(), '');
  await f.evening(5); assert.equal(tidied(), '');
  await f.evening(1); assert.equal(tidied(), 'forget check forget check');
  assert.deepEqual(f.calls.filter(([, verb]) => verb === 'check').map(call => call.at(-1)), ['--read-data-subset=2/8', '--read-data-subset=2/8'], '하루 밀려도 여덟 조각을 차례로 읽는다');
});

test('하나가 끝내 안 되면 세 번 해 보고 메일을 한 통 보내며, 나머지는 한 번씩만 간다. 파일은 늘 데이터베이스 뒤에 간다', async t => {
  const f = server(t); f.broken.database = 3;
  assert.equal(await f.evening(), 1);
  assert.deepEqual([f.waits, f.sent.map(one => one.tag)], [[0, 10, 60], [...ALL.filter(name => name !== 'database'), 'storage', 'storage']]);
  assert.deepEqual(f.told(), [['ERROR', 'SYNK_SERVER_BACKUP_FAILED', 'company', 'OFFSITE database RESTIC_1', 'offsite-2026-12-30']]);
  assert.deepEqual([f.state().status, f.state().failed], ['failed', { database: 'RESTIC_1' }]);
  f.broken.database = 1;
  assert.equal(await f.evening(1), 0, '잠깐 끊긴 것은 십 분 뒤에 다시 한다');
  assert.deepEqual([f.waits, f.mails.length, f.state().status, f.sent.map(one => one.tag).slice(-2)], [[0, 10], 0, 'success', ['database', 'storage']]);
});

test('올라갔어도 다시 받아 열리지 않거나 표가 모자라면 실패다', async t => {
  const f = server(t); f.tables = 3;
  assert.equal(await f.evening(), 1); assert.equal(f.told()[0][3], 'OFFSITE database DATABASE_COPY_INVALID');
  f.tables = 234; f.broken.pg_restore = 3;
  assert.equal(await f.evening(1), 1); assert.equal(f.told()[0][3], 'OFFSITE database DATABASE_COPY_BROKEN_1');
  assert.ok(!fs.existsSync(f.at('state/back.dump')), '다시 받은 것은 남기지 않는다');
});

test('Vault를 푸는 열쇠 묶음이 모자라거나 다른 프로젝트 것이면 보내지 않고 알린다', async t => {
  const f = server(t);
  const [key, list] = f.vaultKey.remote; f.bodies.copy = f.bodies.list;
  for (const wrong of [{ remote: [] }, { remote: [list] }, { remote: [key] }, { remote: [list, { ...list, driveFileId: 'copy', path: 'vault-root/copy.enc.manifest.json' }] }, { projectRef: 'other' }, { encryptionKeyId: 'other' }]) {
    f.put('conf/vault-key-dependency.json', { ...f.vaultKey, ...wrong });
    assert.equal(await f.evening(1), 1); assert.match(f.told()[0][3], /^OFFSITE vault VAULT_KEY_[A-Z_]+$/); assert.ok(!f.sent.some(one => one.tag === 'vault'));
  }
  f.put('conf/vault-key-dependency.json', f.vaultKey); f.put('conf/config.json', { dbHost: 'h', dbUser: 'u', dbRef: 'ref', requireRestrictedDrive: true });
  assert.equal(await f.evening(1), 1); assert.equal(f.told()[0][3], 'OFFSITE documents SERVER_OAUTH_CLIENT_REQUIRED, vault SERVER_OAUTH_CLIENT_REQUIRED', '아침 백업처럼, 정해 둔 앱의 열쇠인지 볼 수 없으면 구글에 묻지 않는다');
});

test('서버 묶음이 오래돼 멈춰도 Supabase 쪽은 간다', async t => {
  const f = server(t); f.broken.sources = 9;
  assert.equal(await f.evening(), 1);
  assert.deepEqual(f.sent.map(one => one.tag), ['database', 'storage', 'vault']);
  assert.equal(f.told()[0][3], 'OFFSITE archive SOURCES_1, files SOURCES_1, documents SOURCES_1');
});

test('묶음이 가리키는 영상이 디스크에 없으면, 그 뒤에 뜬 묶음도 여전히 가리킬 때 알린다', async t => {
  const f = server(t), film = '00000000-0000-4000-8000-000000000001.mp4', list = objects => { f.sources.media = { createdAt: new Date(f.clock + DAY - 16 * 3600000).toISOString(), objects }; };
  const kept = { diskName: film, bytes: 4, sha256: sha256('film') };
  f.put(`data/studio-media/${film}`, 'film'); list([kept]); assert.equal(await f.evening(1), 0);
  fs.rmSync(f.at('data/studio-media', film)); list([kept]); assert.equal(await f.evening(1), 0, '묶음을 뜬 뒤에 손님이 지웠을 수 있다');
  list([]); assert.equal(await f.evening(1), 0, '손님이 지운 것이면 다음 묶음에 없다');
  list([kept]); assert.equal(await f.evening(1), 0); assert.equal(await f.evening(1), 0, '새 묶음이 안 떠졌으면 아직 모른다');
  list([kept]); assert.equal(await f.evening(1), 1); assert.equal(f.told()[0][3], 'OFFSITE files FILMS_LEFT_THE_DISK');
  for (const wrong of ['fil', 'mlif']) { f.put(`data/studio-media/${film}`, wrong); list([kept]); assert.equal(await f.evening(1), 1, '반만 돌아왔거나 속이 다르면 돌아온 것이 아니다'); }
  fs.rmSync(f.at('data/studio-media', film)); f.during = tag => { if (tag === 'files') f.put(`data/studio-media/${film}`, 'film'); };
  list([kept]); assert.equal(await f.evening(1), 0); assert.equal(f.sent.filter(one => one.tag === 'files').length, 2, '보내는 사이에 돌아온 것은 빠졌을 수 있어 한 번 더 보낸다');
  f.during = undefined; list([kept]); assert.equal(await f.evening(1), 0);
});

test('구글에서 받은 문서가 열리는 꼴이 아니거나 첨부가 기록과 다르면 하나도 보내지 않고 알린다', async t => {
  for (const [name, body, code] of [['paper', '', 'DOCUMENT_BROKEN'], ['paper', '<html>', 'DOCUMENT_BROKEN'], ['note', 'another note', 'ATTACHMENT_CHANGED']]) await t.test(code, async one => {
    const f = server(one); f.bodies[name] = body;
    assert.equal(await f.evening(), 1); assert.deepEqual([f.told()[0][3], f.sent.some(({ tag }) => tag === 'documents')], [`OFFSITE documents ${code}`, false]);
  });
});

test('손님이 올린 파일은 새것만 받고, 지운 것은 사본에서도 빠지며, 제2의 나 사진은 받지 않는다', async t => {
  const f = server(t), object = (bucket_id, name, body) => { f.bodies[`${bucket_id}/${name}`] = body; return { bucket_id, name, etag: `"${md5(body)}"`, size: body.length, updated_at: '1' }; };
  const fetched = () => f.asked.filter(one => one.startsWith('/storage/')).length, held = () => Object.entries(f.sent.find(one => one.tag === 'storage').held).filter(([name]) => name !== 'index.json').map(([, body]) => body).sort();
  const here = name => f.at('state/storage', JSON.parse(fs.readFileSync(f.at('state/storage/index.json'), 'utf8')).find(one => one.name === name).file);
  f.objects = [object('shop', 'a folder/one.png', 'one'), object('shop', '둘.png', 'two'), object('me2-intake', 'face.jpg', 'face'), object('me2-media', 'face.jpg', 'face')];
  assert.equal(await f.evening(), 0); assert.deepEqual([fetched(), held()], [2, ['one', 'two']]);
  assert.equal(await f.evening(1), 0); assert.deepEqual([fetched(), held()], [0, ['one', 'two']]);
  for (const spoil of ['', 'tw', 'owt', 'two!']) {
    fs.writeFileSync(here('둘.png'), spoil);
    assert.equal(await f.evening(1), 0); assert.deepEqual([fetched(), held()], [1, ['one', 'two']], '받아 둔 것이 디스크에서 상했으면 다시 받는다');
  }
  const parts = { ...object('shop', '여럿으로 올린.png', 'many'), etag: '"0123456789abcdef0123456789abcdef-2"' }; f.objects.push(parts); f.tags[`shop/${parts.name}`] = parts.etag; // not a fingerprint of the file itself
  assert.equal(await f.evening(1), 0); fs.writeFileSync(here(parts.name), 'manu'); assert.equal(await f.evening(1), 0); assert.deepEqual([fetched(), held()], [1, ['many', 'one', 'two']]);
  f.objects = [object('shop', '둘.png', 'two again')];
  assert.equal(await f.evening(1), 0); assert.deepEqual([fetched(), held()], [1, ['two again']]);
  f.objects = [];
  assert.equal(await f.evening(1), 0); assert.deepEqual([held(), f.state().done.storage.objects], [[], 0], '비어도 보내야 지운 파일의 마지막 사본이 쉰 날 뒤에 없어진다');
  f.objects = [object('shop', '셋.png', 'three')]; assert.equal(await f.evening(1), 0);
  fs.rmSync(here('셋.png')); f.bodies['shop/셋.png'] = 'cut off';
  assert.equal(await f.evening(1), 1, '없어진 것을 다시 받다가 상하면 상한 것을 보내지 않는다'); assert.deepEqual([f.told()[0][3], f.sent.some(one => one.tag === 'storage')], ['OFFSITE storage STORAGE_ETAG_MISMATCH', false]);
  f.objects = [object('shop', '넷.png', 'four'), object('shop', '다섯.png', 'five')]; delete f.bodies['shop/다섯.png'];
  assert.equal(await f.evening(1), 1); assert.equal(fetched(), 4, '하나가 안 받아져도 온전히 받은 것은 다시 받지 않는다');
  f.objects[0] = object('shop', '넷.png', 'four again');
  assert.equal(await f.evening(1), 1); assert.equal(fs.readdirSync(f.at('state/storage')).length, 1, '하나가 안 받아지는 동안 다른 것의 옛것이 쌓이지 않는다');
});

test('디스크가 가득 차 결과를 적지 못해도 메일은 간다', async t => {
  const f = server(t); f.broken.vault = 3; fs.mkdirSync(f.at('state/state.json.part'), { recursive: true });
  await assert.rejects(f.evening()); assert.equal(f.told()[0][3], 'OFFSITE vault RESTIC_1');
});

test('그날 못 보낸 메일은 다음 날 함께 보내고, 설정이 깨져도 알리며, 지난 결과 파일이 깨진 것은 없는 셈 친다', async t => {
  const f = server(t); f.broken.vault = 3; f.refused = 1;
  assert.equal(await f.evening(), 1); assert.equal(f.mails.length, 0);
  assert.equal(await f.evening(1), 0); assert.deepEqual(f.told().map(one => one.slice(3)), [['OFFSITE vault RESTIC_1', 'offsite-2026-12-30']]);
  assert.equal(await f.evening(1), 0); assert.equal(f.mails.length, 0);
  f.put('state/state.json', ''); assert.equal(await f.evening(1), 0);
  f.put('conf/offsite.json', '{,}'); assert.equal(await f.evening(1), 1); assert.equal(f.told()[0][3], 'OFFSITE settings UNREADABLE');
});

test('세 시간이 지나면 더 해 보지 않고 알린다. 저장소가 대답하지 않으면 끊는다', async t => {
  const f = server(t); f.broken.archive = 9; f.slow = 100;
  assert.equal(await f.evening(), 1); assert.deepEqual([f.waits, f.told()[0][3]], [[0, 10], 'OFFSITE archive RESTIC_1']);
  const many = server(t); many.slowFile = 20;
  for (let i = 0; i < 14; i++) { many.bodies[`shop/${i}`] = 'film'; many.objects.push({ bucket_id: 'shop', name: String(i), etag: `"${md5('film')}"`, size: 4, updated_at: '1' }); }
  assert.equal(await many.evening(), 1); assert.deepEqual([many.asked.filter(one => one.startsWith('/storage/')).length, many.told()[0][3]], [9, 'OFFSITE storage OUT_OF_TIME']);
  const run = runner('ignore', Date.now() + 300), began = Date.now();
  await assert.rejects(run(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { code: 'RESTIC' }), { message: 'RESTIC_SIGKILL' }); assert.ok(Date.now() - began < 20000);
  await assert.rejects(run(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { code: 'RESTIC' }), { message: 'RESTIC_SIGKILL' });
});

test('프로그램이 하는 말은 root만 보는 파일로 가고 밖에는 정해 둔 낱말만 나간다', async t => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'offsite-')), 'last.log'), log = fs.openSync(file, 'w'), run = runner(log, Date.now() + 60000);
  t.after(() => { fs.closeSync(log); fs.rmSync(path.dirname(file), { recursive: true, force: true }); });
  await assert.rejects(run(process.execPath, ['-e', 'console.error("고객 이름");process.exit(3)'], { code: 'RESTIC' }), { message: 'RESTIC_3' });
  assert.match(fs.readFileSync(file, 'utf8'), /고객 이름/);
  await assert.rejects(run(path.join(path.dirname(file), '없는것'), [], { code: 'RESTIC' }), { message: 'RESTIC' });
  assert.equal(await run(process.execPath, ['-e', 'process.stdout.write("된다"+process.env.TEST_ONLY)'], { code: 'X', env: { TEST_ONLY: '1' } }), '된다1');
});

test('밖에서 볼 때 어젯밤 것이 없는 쪽을 실패로 치고, 공개 로그에 칸 이름을 적지 않는다', async () => {
  const { audit } = await import('./offsite-audit.mjs'), now = Date.UTC(2026, 11, 31, 0), hour = 3600000, said = [];
  const look = pages => audit({ id: 'i', key: 'k', bucket: 'secret-bucket' }, { now, say: line => said.push(line), ask: async (url, { body } = {}) => {
    if (url.endsWith('b2_authorize_account')) return Response.json({ authorizationToken: 't', apiInfo: { storageApi: { apiUrl: 'https://b2.example' } } });
    const { bucketId, prefix, startFileName } = JSON.parse(body); assert.equal(bucketId, 'secret-bucket');
    const all = pages[prefix.split('/')[0]], from = Number(startFileName || 0);
    return Response.json({ files: all[from].map(hours => ({ uploadTimestamp: now - hours * hour })), nextFileName: from + 1 < all.length ? String(from + 1) : null });
  } });
  assert.equal(await look({ server: [[300, 60, 13], [13, 12]], supabase: [[37, 13, 13, 13]] }), 0, '여러 쪽으로 나뉘어 와도 끝까지 본다');
  assert.equal(await look({ server: [[13, 13, 13]], supabase: [[37, 37, 37, 61]] }), 1);
  assert.equal(await look({ server: [[13, 13, 13]], supabase: [[37, 37, 37, 13, 13]] }), 1, '보내다 멈춘 저녁도 안다');
  assert.equal(await look({ server: [[13, 13, 13]], supabase: [[18, 18, 18]] }), 1, '낮에 따로 보낸 것은 어젯밤 것이 아니다');
  assert.equal(await look({ server: [[]], supabase: [[]] }), 2);
  assert.match(said.join('\n'), /supabase: 마지막 사본 37시간 전 \(어젯밤 것이 3개 가운데 0개뿐이다\)/); assert.match(said.join('\n'), /server: 사본 없음/); assert.doesNotMatch(said.join('\n'), /secret/);
});
