import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
const { 자식끄기 } = require('./lib/자식끄기.js');
const script = fileURLToPath(new URL('../tools/작업실예약.js', import.meta.url));
const local = fs.mkdtempSync(path.join(os.tmpdir(), 'booking-links-'));
process.env.SYNK_WORKSPACE_LINK_DIR = local;
const booking = require(script);
const receiverScript = fileURLToPath(new URL('./_notification-receiver.cjs', import.meta.url));
const receiver = require(receiverScript);
test.after(() => fs.rmSync(local, { recursive: true, force: true }));
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'booking-safety-'));
  const dir = path.join(root, 'fixture'); fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
  const prep = { 작업실등록: true, 상태: '올릴 준비', 검사: { 결과: '정상' } };
  fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify(prep));
  t.after(() => {
    for (const kind of ['일시실패', '확인필요']) fs.rmSync(noticeFile(dir, kind), { force: true });
    fs.rmSync(root, { recursive: true, force: true });
  });
  return { root, bundle: { dir, name: 'fixture', prep }, state: path.join(dir, '게시', '작업실.json'), marker: path.join(dir, '게시', '작업실_자동등록중지.json') };
}
const rows = () => [{ eligible: true, video: { rel: 'fixture.mp4', path: 'fixture.mp4' }, variant: {}, channel: { id: 'fixture' }, notes: [] }];
const fakeCancel = { get: async u => u.endsWith('/review') ? { links: [] } : { post: { status: 'draft' }, jobs: [] }, post: async () => ({}) };
const notStarted = () => Object.assign(Error('send not started'), { delivery: 'not-started' });
function noticeFile(dir, kind = '일시실패') {
  const resolved = fs.realpathSync(dir);
  return path.join(local, '등록실패알림', `${createHash('sha256').update(process.platform === 'win32' ? resolved.toLowerCase() : resolved).digest('hex')}-${kind}.sqlite`);
}
function noticeState(dir) {
  const db = new DatabaseSync(noticeFile(dir));
  try { return db.prepare('SELECT sent FROM notice WHERE id=1').get()?.sent; }
  finally { db.close(); }
}
function outbox(dir) {
  const db = new DatabaseSync(noticeFile(dir));
  try { return db.prepare('SELECT * FROM notice_outbox ORDER BY rowid').all(); }
  finally { db.close(); }
}

test('취소한 편은 대기열에 다시 잡히지 않고, 명시적으로 등록해야 표식이 풀린다', async t => {
  const f = fixture(t);
  fs.writeFileSync(f.state, JSON.stringify({ postId: 'test-post', 판: [] }));
  await booking.cancel(f.bundle, fakeCancel);
  assert.equal(fs.existsSync(f.marker), true);
  assert.deepEqual(booking.readyFolders(f.root), []);
  let uploads = 0;
  const ws = { origin: 'fixture', upload: async () => { uploads++; throw Error('upload stopped'); } };
  await assert.rejects(booking.register(f.bundle, ws, rows(), { queue: true }), { code: 'CANCELLED' });
  assert.equal(uploads, 0);
  await assert.rejects(booking.register(f.bundle, ws, rows(), {}), /upload stopped/);
  assert.equal(uploads, 1);
  assert.equal(fs.existsSync(f.marker), true, '명시적 재등록의 업로드가 실패해도 자동 등록 중지는 유지');
  assert.equal(fs.existsSync(f.state), false, '원고 요청 전 확정 실패는 재시도할 수 있다');
  const uncertain = { origin: 'fixture', upload: async () => ({asset:{id:'test'}}), post: async () => { throw Error('response lost'); } };
  await assert.rejects(booking.register(f.bundle, uncertain, rows(), {}), /response lost/);
  assert.equal(fs.existsSync(f.marker), true);
  assert.equal(JSON.parse(fs.readFileSync(f.state, 'utf8')).등록중, true);
  await assert.rejects(booking.register(f.bundle, uncertain, rows(), {}), { code: 'UNCERTAIN' });
  await assert.rejects(booking.cancel(f.bundle, fakeCancel), { code: 'UNCERTAIN' });
  assert.equal(uploads, 1);
});

test('앞선 등록이 있으면 끝난 등록(모든 작업이 게시됨 · 취소됨)만 작업실_끝_으로 옮기고 새 등록을 받는다 — 실패 · 끝나지 않음 · 서버 못 읽음 · 대기열은 그대로 막는다(11-20)', async t => {
  const f = fixture(t);
  const 끝기록 = () => fs.readdirSync(path.dirname(f.state)).filter((n) => /^작업실_끝_/.test(n));
  const 앞 = { postId: 'old-post', 끝: '2026-11-06T00:00:00Z', 판: [{ 계정: 'lab-youtube', 채널: 'c1', 작업: 'j1' }, { 계정: 'lab-instagram', 채널: 'c2', 작업: 'j2' }] };
  let gets = 0, uploads = 0, jobs = [];
  const ws = { origin: 'fixture', get: async (u) => { gets++; assert.equal(u, '/api/social/posts/old-post'); if (jobs === null) throw Error('server offline'); return { post: { id: 'old-post' }, jobs }; },
    upload: async () => { uploads++; throw Error('upload stopped'); } };
  const 막힘 = async (why, opts = {}) => {
    await assert.rejects(booking.register(f.bundle, ws, rows(), opts), (e) => e.code === 'ALREADY' && why.test(e.message));
    assert.equal(uploads, 0); assert.deepEqual(끝기록(), []);
    assert.equal(JSON.parse(fs.readFileSync(f.state, 'utf8')).postId, 'old-post', '앞 기록을 그대로 둔다');
  };
  fs.writeFileSync(f.state, JSON.stringify({ ...앞, 실패: { 이유: '검토 대기가 아닌 예약' } }));
  await 막힘(/실패한 등록이다\(검토 대기가 아닌 예약\)/);
  fs.writeFileSync(f.state, JSON.stringify({ postId: 'old-post', 판: [] }));
  await 막힘(/등록을 마치지 못한 기록/);
  assert.equal(gets, 0, '실패 · 미완료 기록은 서버에 묻지 않는다');
  fs.writeFileSync(f.state, JSON.stringify(앞));
  jobs = [{ id: 'j1', channelId: 'c1', status: 'published' }, { id: 'j2', channelId: 'c2', status: 'scheduled', reviewWaiting: false }];
  await 막힘(/끝나지 않은 작업이 있다\(lab-instagram 예약됨\)/);
  jobs = [{ id: 'j1', channelId: 'c1', status: 'published' }, { id: 'j2', channelId: 'c2', status: 'failed' }];
  await 막힘(/lab-instagram 실패/);
  jobs = [{ id: 'j1', channelId: 'c1', status: 'published' }];
  await 막힘(/서버에 작업이 없는 판이 있다\(lab-instagram\)/);
  jobs = [{ id: 'j1', channelId: 'c1', status: 'published' }, { id: 'j2', channelId: 'c2', status: 'cancelled' }];
  const 묻기 = gets;
  await 막힘(/이미 작업실에 등록한 편/, { queue: true });
  assert.equal(gets, 묻기, '대기열은 다시 등록하지 않는다 — 서버에 묻기 전에 막는다');
  jobs = null;
  await assert.rejects(booking.register(f.bundle, ws, rows(), {}), /server offline/);
  assert.equal(uploads, 0); assert.deepEqual(끝기록(), [], '서버를 못 읽으면 끝났다고 치지 않는다');
  // 끝난 등록 — 옮기고 새 등록으로 간다. 업로드가 원고 요청 전에 실패하면 독점 기록만 거두고, 옮긴 기록은 남는다
  jobs = [{ id: 'j1', channelId: 'c1', status: 'published' }, { id: 'j2', channelId: 'c2', status: 'cancelled' }];
  await assert.rejects(booking.register(f.bundle, ws, rows(), {}), /upload stopped/);
  assert.equal(uploads, 1);
  assert.equal(끝기록().length, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(path.dirname(f.state), 끝기록()[0]), 'utf8')).postId, 'old-post');
  assert.equal(fs.existsSync(f.state), false);
  await assert.rejects(booking.register(f.bundle, ws, rows(), {}), /upload stopped/);
  assert.equal(uploads, 2, '다시 부르면 첫 등록처럼 간다');
  // 게시결과에 이미 걸린 계정 판은 서버에 묻기 전에 막는다
  fs.writeFileSync(path.join(path.dirname(f.state), '게시결과.json'), JSON.stringify({ 판: [{ 계정: 'lab-youtube', 상태: '예약됨', 방법: 'ego' }] }));
  await assert.rejects(booking.register(f.bundle, ws, [{ ...rows()[0], account: 'lab-youtube' }], {}), (e) => e.code === 'ALREADY' && /lab-youtube 예약됨/.test(e.message));
  assert.equal(uploads, 2);
});

test('취소 서버 요청이 실패해도 자동 등록 중지 표식과 기존 원고 기록을 보존한다', async t => {
  const f = fixture(t); fs.writeFileSync(f.state, JSON.stringify({ postId: 'test-post', 판: [] }));
  await assert.rejects(booking.cancel(f.bundle, { get: async () => { throw Error('offline'); } }), /offline/);
  assert.equal(fs.existsSync(f.marker), true);
  assert.equal(JSON.parse(fs.readFileSync(f.state, 'utf8')).postId, 'test-post');
  assert.deepEqual(booking.readyFolders(f.root), []);
});

test('원고 POST의 400도 저장 후 오류일 수 있어 자동으로 기록을 지우지 않는다', async t => {
  const { createSocialPublishingService } = await import('../docs/마케팅/온라인마케팅지도/engagement/company/social-publishing.mjs');
  const tables = new Map(), table = name => { if (!tables.has(name)) tables.set(name, new Map()); return tables.get(name); };
  const store = { get: (name,id) => table(name).get(id), put: (name,id,row) => table(name).set(id,row), all: name => [...table(name).values()], transaction: fn => fn() };
  const user = { id: 'u', role: 'admin', active: true }; store.put('users', 'u', user); store.put('channels', 'c', { id: 'c', platform: 'instagram', active: true });
  const provider = { capability: () => ({ mode: 'automatic', canPublish: true, formats: ['post'] }), preflight: () => { throw Object.assign(Error('after save'), { status: 400 }); } };
  const service = createSocialPublishingService({ store, provider });
  assert.throws(() => service.savePost(user, { title: 'fixture', variants: [{ channelId: 'c', format: 'post', text: 'fixture' }] }), { status: 400 });
  assert.equal(store.all('socialPosts').length, 1, '응답 오류 전 실제 원고 저장');
  const f = fixture(t), ws = { origin: 'fixture', upload: async () => ({ asset: { id: 'asset' } }), post: async () => { throw Object.assign(Error('HTTP 400'), { status: 400 }); } };
  await assert.rejects(booking.register(f.bundle, ws, rows(), {}), { code: 'UNCERTAIN' });
  assert.equal(JSON.parse(fs.readFileSync(f.state, 'utf8')).등록중, true);
});

test('별도 프로세스의 등록이 진행 중이면 같은 편의 등록과 취소는 서버 요청 전에 막힌다', async t => {
  const f = fixture(t);
  const program = `const b=require(process.argv[1]);const bundle=JSON.parse(process.argv[2]);
    const ws={origin:'fixture',upload:()=>new Promise((resolve,reject)=>{process.send('upload');process.once('message',()=>reject(Error('stop')));})};
    b.register(bundle,ws,[{eligible:true,video:{rel:'fixture.mp4',path:'fixture.mp4'},variant:{},channel:{id:'fixture'},notes:[]}],{}).catch(()=>process.exit(0));`;
  const child = spawn(process.execPath, ['-e', program, script, JSON.stringify(f.bundle)], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'], env: { ...process.env, SYNK_WORKSPACE_LINK_DIR: local } });
  t.after(() => { if (child.exitCode === null) child.kill(); });
  assert.equal((await once(child, 'message'))[0], 'upload');
  let sent = 0; const ws = { origin: 'fixture', upload: async () => { sent++; throw Error('unexpected'); } };
  await assert.rejects(booking.register(f.bundle, ws, rows(), {}), { code: 'BUSY' });
  await assert.rejects(booking.cancel(f.bundle, fakeCancel), { code: 'BUSY' });
  assert.equal(sent, 0);
  child.send('stop'); const [code] = await once(child, 'exit'); assert.equal(code, 0);
  assert.equal(fs.existsSync(f.state), false);
  await assert.rejects(booking.register(f.bundle, ws, rows(), {}), /unexpected/);
  assert.equal(sent, 1, '원고 요청 전 업로드 실패는 다시 시도할 수 있다');
});

test('워크트리 편을 조용히 공용의 다른 판으로 바꿔 등록하지 않는다', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'booking-worktrees-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const main = path.join(root, 'main'), tree = path.join(root, 'tree');
  for (const base of [main, tree]) { fs.mkdirSync(path.join(base, 'tools'), { recursive: true }); fs.mkdirSync(path.join(base, 'docs', '마케팅', 'episode', '게시'), { recursive: true }); }
  fs.mkdirSync(path.join(main, '.git', 'worktrees', 'w'), { recursive: true });
  fs.writeFileSync(path.join(tree, '.git'), `gitdir: ${path.join(main, '.git', 'worktrees', 'w')}\n`);
  fs.writeFileSync(path.join(main, '.git', 'worktrees', 'w', 'commondir'), '../..\n');
  fs.writeFileSync(path.join(main, 'docs', '마케팅', 'episode', '게시', '준비.json'), JSON.stringify({ 제목: '공용' }));
  fs.writeFileSync(path.join(tree, 'docs', '마케팅', 'episode', '게시', '준비.json'), JSON.stringify({ 제목: '워크트리' }));
  assert.throws(() => booking.sharedBundle(path.join(tree, 'docs', '마케팅', 'episode')), { code: 'WORKTREE_BUNDLE' });
  assert.equal(booking.sharedBundle(path.join(main, 'docs', '마케팅', 'episode')).prep.제목, '공용');
  for (const command of ['상태', '취소']) {
    const p = spawnSync(process.execPath, [script, command, path.join(tree, 'docs', '마케팅', 'episode')], { encoding: 'utf8', env: { ...process.env, SYNK_WORKSPACE_SESSION: '', SYNK_WORKSPACE_LINK_DIR: local } });
    assert.notEqual(p.status, 0);
    assert.match(p.stderr, command === '상태' ? /상태 확인/ : /취소/);
    assert.ok(p.stderr.includes(path.join(main, 'docs', '마케팅', 'episode')));
    assert.doesNotMatch(p.stderr, /자격|로그인/);
  }
});

test('운영 사본 대기열 — origin 판의 편을 보고, 공용 작업본에 등록 · 중지 기록이 있는 편은 두 번 등록하지 않는다(11-03)', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'booking-ops-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const main = path.join(root, 'main'), ops = path.join(root, 'ops'), tree = path.join(root, 'tree');
  const git = (cwd, ...args) => spawnSync('git', ['-c', 'user.name=시험', '-c', 'user.email=test@example.invalid', ...args], { cwd, encoding: 'utf8' });
  fs.mkdirSync(main, { recursive: true });
  git(main, 'init', '-q', '-b', 'master');
  const 편 = (base, name, extra = {}) => {
    const dir = path.join(base, 'docs', '마케팅', name, '게시');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, '준비.json'), JSON.stringify({ 제목: name, 작업실등록: true, 상태: '올릴 준비', 검사: { 결과: '정상' }, ...extra }));
    return dir;
  };
  for (const name of ['새편', '공용등록', '공용중지', '이미등록']) 편(main, name);
  fs.writeFileSync(path.join(편(main, '이미등록'), '작업실.json'), '{"postId":"이미"}');
  git(main, 'add', '-A');
  git(main, 'commit', '-q', '-m', '처음');
  assert.equal(git(main, 'worktree', 'add', '-q', '--detach', ops).status, 0);
  assert.equal(git(main, 'worktree', 'add', '-q', '-b', 'tree', tree).status, 0);
  fs.writeFileSync(path.join(main, '.git', 'synk-ops-path'), `${ops}\n`);
  for (const base of [main, ops, tree]) fs.mkdirSync(path.join(base, 'tools'), { recursive: true }); // 게시묶음 repoOf는 tools 폴더로 뿌리를 찾는다
  // 공용 작업본에서 등록하고 못 올린 기록 · 자동 등록 중지 표식 · 공용 작업본이 아직 못 받은 편의 차이
  fs.writeFileSync(path.join(main, 'docs', '마케팅', '공용등록', '게시', '작업실.json'), '{"postId":"공용"}');
  fs.writeFileSync(path.join(main, 'docs', '마케팅', '공용중지', '게시', '작업실_자동등록중지.json'), '{"중지":true}');
  편(ops, '운영에만');

  const 이름 = (dirs) => dirs.map((d) => path.basename(d)).sort();
  assert.deepEqual(이름(booking.queueFolders(ops)), ['새편', '운영에만']);

  // 운영 사본의 편만 받는다 — 세션 워크트리 · 공용 작업본의 편은 운영 사본 경로를 알려 주고 멈춘다(등록 잠금 · 기록이 한 자리)
  const 운영편 = path.join(ops, 'docs', '마케팅', '공용등록');
  const bundle = booking.sharedBundle(운영편);
  assert.equal(path.resolve(bundle.mediaRoot), path.resolve(main));
  for (const base of [tree, main]) {
    assert.throws(() => booking.sharedBundle(path.join(base, 'docs', '마케팅', '새편')), (e) => e.code === 'WORKTREE_BUNDLE' && e.message.includes(path.join(ops, 'docs', '마케팅', '새편')));
  }
  const 묶음 = require(fileURLToPath(new URL('../tools/lib/게시묶음.js', import.meta.url)));

  // 손으로 부른 등록도 공용 쪽 기록이 있으면 서버에 아무것도 보내지 않는다
  let sent = 0;
  const ws = { origin: 'fixture', upload: async () => { sent++; throw Error('unexpected'); } };
  await assert.rejects(booking.register(bundle, ws, rows(), {}), { code: 'ALREADY' });
  assert.equal(sent, 0);
  assert.equal(fs.existsSync(path.join(운영편, '게시', '작업실.json')), false, '독점 기록도 남기지 않는다');

  // 공용에만 기록이 있는 편의 상태 · 취소는 「기록 없음」으로 끝내지 않고 그 자리를 알린다(실제 예약이 살아 있을 수 있다)
  fs.mkdirSync(path.join(root, '캐시'), { recursive: true });
  fs.writeFileSync(path.join(root, '캐시', '서버.json'), JSON.stringify({ channels: [], jobs: [], posts: [] }));
  const 알림 = spawnSync(process.execPath, [script, '상태', 운영편, '--캐시'], { cwd: ops, encoding: 'utf8', env: { ...process.env, SYNK_WORKSPACE_LINK_DIR: local, SYNK_QUEUE_DIR: path.join(root, '캐시') } });
  assert.equal(알림.status, 1, `${알림.stdout}${알림.stderr}`);
  assert.match(알림.stderr, /공용 작업본에 있다/);
  assert.doesNotMatch(알림.stdout, /등록한 기록이 없다/);
  // 그 공용 경로에서는 상태 · 취소가 된다(실제 예약을 볼 수 있고 거둘 수 있다). 새 등록은 막는다. 운영 사본에도 기록이 생기면 공용 경로는 다시 막힌다
  const 공용등록 = path.join(main, 'docs', '마케팅', '공용등록');
  assert.equal(booking.sharedBundle(공용등록, '상태 확인').name, '공용등록');
  assert.equal(booking.sharedBundle(공용등록, '취소').name, '공용등록');
  assert.throws(() => booking.sharedBundle(공용등록), { code: 'WORKTREE_BUNDLE' });
  assert.throws(() => booking.sharedBundle(path.join(main, 'docs', '마케팅', '새편'), '취소'), { code: 'WORKTREE_BUNDLE' }, '공용에 기록이 없으면 운영 사본으로');
  assert.equal((await booking.cancel(booking.sharedBundle(공용등록, '취소'), fakeCancel)).postId, '공용', '공용 경로에서 거둘 수 있다');
  fs.writeFileSync(path.join(공용등록, '게시', '작업실.json'), '{"postId":"공용"}');
  fs.rmSync(path.join(공용등록, '게시', '작업실_자동등록중지.json'), { force: true });

  // 반대 방향 — 관문을 거치지 않고 공용 편으로 register를 불러도 운영 사본 기록이 있으면 두 번 등록하지 않는다(그물)
  fs.writeFileSync(path.join(ops, 'docs', '마케팅', '새편', '게시', '작업실.json'), JSON.stringify({ postId: '운영에서등록' }));
  const 공용새편 = 묶음.load(path.join(main, 'docs', '마케팅', '새편'));
  await assert.rejects(booking.register(공용새편, ws, rows(), {}), (e) => e.code === 'ALREADY' && /운영 사본/.test(e.message));
  fs.rmSync(path.join(ops, 'docs', '마케팅', '새편', '게시', '작업실.json'));
  git(main, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
  // origin에만 있는 기록 — 이미등록 편은 커밋돼 있어 origin 판에 작업실.json이 있다. 운영 사본 · 공용의 파일을 지워도 origin을 보고 멈춘다
  fs.rmSync(path.join(main, 'docs', '마케팅', '이미등록', '게시', '작업실.json'));
  fs.rmSync(path.join(ops, 'docs', '마케팅', '이미등록', '게시', '작업실.json'));
  await assert.rejects(booking.register(booking.sharedBundle(path.join(ops, 'docs', '마케팅', '이미등록')), ws, rows(), {}), (e) => e.code === 'ALREADY' && /origin/.test(e.message));
  assert.equal(sent, 0);
  // 이 편 폴더의 취소 기록과 같은 원고는 이미 거둔 것이다 — 다시 등록할 수 있다
  fs.writeFileSync(path.join(main, 'docs', '마케팅', '공용등록', '게시', '작업실_취소_x.json'), '{}');
  fs.writeFileSync(path.join(ops, 'docs', '마케팅', '공용등록', '게시', '작업실_취소_20261103.json'), JSON.stringify({ postId: '공용' }));
  await assert.rejects(booking.register(booking.sharedBundle(운영편), ws, rows(), {}), /unexpected/);
  assert.equal(sent, 1, '거둔 원고만 남았으면 등록으로 간다');
  // 끝난 등록을 옮긴 기록(작업실_끝_)도 같다 — origin에 남은 옛 작업실.json이 그 원고면 새 등록을 막지 않는다(11-20)
  const 이미편 = path.join(ops, 'docs', '마케팅', '이미등록');
  fs.writeFileSync(path.join(이미편, '게시', '작업실_끝_20261120.json'), JSON.stringify({ postId: '이미' }));
  await assert.rejects(booking.register(booking.sharedBundle(이미편), ws, rows(), {}), /unexpected/);
  assert.equal(sent, 2);
  // 운영 사본의 끝난 앞 등록(origin에도 같은 원고)을 새 등록이 옮긴다 — origin의 옛 기록이 막지 않고, 다른 원고의 기록이면 여전히 막는다
  fs.rmSync(path.join(이미편, '게시', '작업실_끝_20261120.json'));
  fs.writeFileSync(path.join(이미편, '게시', '작업실.json'), JSON.stringify({ postId: '이미', 끝: '2026-11-06T00:00:00Z', 판: [{ 계정: 'a', 채널: 'c', 작업: 'j1' }] }));
  const 끝남 = { ...ws, get: async () => ({ jobs: [{ id: 'j1', channelId: 'c', status: 'published' }] }) };
  fs.writeFileSync(path.join(main, 'docs', '마케팅', '이미등록', '게시', '작업실.json'), JSON.stringify({ postId: '공용에서-다른-원고' }));
  await assert.rejects(booking.register(booking.sharedBundle(이미편), 끝남, rows(), {}), (e) => e.code === 'ALREADY' && /공용 작업본/.test(e.message));
  assert.equal(JSON.parse(fs.readFileSync(path.join(이미편, '게시', '작업실.json'), 'utf8')).postId, '이미', '막히면 앞 기록을 옮기지 않는다');
  fs.rmSync(path.join(main, 'docs', '마케팅', '이미등록', '게시', '작업실.json'));
  await assert.rejects(booking.register(booking.sharedBundle(이미편), 끝남, rows(), {}), /unexpected/);
  assert.equal(sent, 3);
  assert.ok(fs.readdirSync(path.join(이미편, '게시')).some((n) => /^작업실_끝_/.test(n)));
});

test('연속 등록 실패는 한 번만 알리고, 전송을 시작하지 못했거나 복구 뒤 새 실패면 다시 알린다', async t => {
  const f = fixture(t); let sent = 0;
  const send = async () => { sent++; };
  await assert.rejects(booking.notifyFailureOnce(f.bundle.dir, Error('first'), async () => { throw notStarted(); }), /send not started/);
  assert.equal(noticeState(f.bundle.dir), 0);
  assert.equal(await booking.notifyFailureOnce(f.bundle.dir, Error('first'), send), true);
  assert.equal(await booking.notifyFailureOnce(f.bundle.dir, Error('again'), send), false);
  assert.equal(sent, 1);
  await booking.clearFailureNotice(f.bundle.dir);
  assert.equal(await booking.notifyFailureOnce(f.bundle.dir, Error('new failure'), send), true);
  assert.equal(sent, 2);
});

test('같은 편의 실패 알림이 동시에 시작돼도 한 통만 보낸다', async t => {
  const f = fixture(t); let sent = 0, release;
  const waiting = new Promise(resolve => { release = resolve; });
  const first = booking.notifyFailureOnce(f.bundle.dir, Error('failure'), async () => { sent++; await waiting; });
  assert.equal(await booking.notifyFailureOnce(f.bundle.dir, Error('failure'), async () => { sent++; }), false);
  release(); assert.equal(await first, true); assert.equal(sent, 1);
});

test('기본 MTProto 경로도 설정 오류·시간 초과 뒤 같은 ID로 다시 보낸다', async t => {
  const telegram = require('../tools/lib/텔레그램_한번보내기.js'), original = { ...telegram };
  t.after(() => { Object.assign(telegram, original); });
  telegram.identity = () => ({ botId: 'injected', target: 'injected' });
  const retryable = fixture(t);
  telegram.send = () => { throw Error('not installed'); };
  await assert.rejects(booking.notifyFailureOnce(retryable.bundle.dir, Error('failure')), /not installed/);
  assert.equal(noticeState(retryable.bundle.dir), 0);
  telegram.send = () => ({ messageId: '1' });
  assert.equal(await booking.notifyFailureOnce(retryable.bundle.dir, Error('failure')), true);
  const uncertain = fixture(t);
  telegram.send = () => { throw Error('timed out'); };
  await assert.rejects(booking.notifyFailureOnce(uncertain.bundle.dir, Error('failure')), /timed out/);
  const id = outbox(uncertain.bundle.dir)[0].random_id;
  telegram.send = (text, delivery) => { assert.equal(delivery.randomId, id); return { messageId: '2' }; };
  assert.equal(await booking.notifyFailureOnce(uncertain.bundle.dir, Error('failure')), true);
  assert.equal(noticeState(uncertain.bundle.dir), 1);
});

test('수신 뒤 결과 기록이 잠겨도 같은 ID가 남아 중복 없이 재시도한다', async t => {
  const f = fixture(t), receive = receiver(path.join(f.root, 'received.sqlite')); let blocker;
  try {
    await assert.rejects(booking.notifyFailureOnce(f.bundle.dir, Error('failure'), async (text, delivery) => {
      const receipt = await receive(text, delivery);
      blocker = new DatabaseSync(noticeFile(f.bundle.dir)); blocker.exec('BEGIN IMMEDIATE');
      return receipt;
    }), /database is locked/);
  } finally { blocker?.close(); }
  assert.equal(noticeState(f.bundle.dir), 0);
  assert.equal(await booking.notifyFailureOnce(f.bundle.dir, Error('failure'), receive), true);
  assert.equal(receive.rows().length, 1);
  assert.equal(noticeState(f.bundle.dir), 1);
});

test('등록 성공 뒤 새 알림이 생겨도 옛 전송 완료가 새 알림의 재시도를 막지 않는다', async t => {
  const f = fixture(t); let sent = 0, release;
  const wait = new Promise(resolve => { release = resolve; });
  const sending = booking.notifyFailureOnce(f.bundle.dir, Error('failure'), async () => { sent++; await wait; });
  await booking.clearFailureNotice(f.bundle.dir);
  assert.equal(await booking.notifyFailureOnce(f.bundle.dir, Error('new failure'), async () => assert.fail('앞 전송 동안에는 기록만 한다')), false);
  release(); await sending;
  assert.equal(noticeState(f.bundle.dir), 0);
  assert.equal(await booking.notifyFailureOnce(f.bundle.dir, Error('new failure'), async () => { sent++; }), true);
  assert.equal(sent, 2);
});

test('업로드 실패 뒤 원고 결과가 불확실해지면 별도로 알린다', async t => {
  const f = fixture(t); const messages = [];
  const send = async message => messages.push(message);
  assert.equal(await booking.notifyFailureOnce(f.bundle.dir, Error('upload'), send), true);
  fs.writeFileSync(f.state, JSON.stringify({ 등록중: true }));
  assert.equal(await booking.notifyFailureOnce(f.bundle.dir, Object.assign(Error('response lost'), { code: 'UNCERTAIN' }), send), true);
  assert.equal(await booking.notifyFailureOnce(f.bundle.dir, Object.assign(Error('response lost'), { code: 'UNCERTAIN' }), send), false);
  assert.equal(messages.length, 2);
});

test('대기열이 비고 텔레그램 검토 링크 설정이 꺼져 있어도 이미 요청된 실패 알림은 이어 보낸다', async t => {
  const f = fixture(t);
  await assert.rejects(booking.notifyFailureOnce(f.bundle.dir, Error('failure'), async () => { throw notStarted(); }), /send not started/);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'booking-empty-queue-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'tools')); fs.mkdirSync(path.join(root, 'docs', '마케팅'), { recursive: true });
  const calls = path.join(root, 'calls.txt'), guard = path.join(root, 'guard.cjs');
  fs.writeFileSync(guard, `const fs=require('node:fs');global.fetch=async()=>{throw Error('NETWORK_BLOCKED')};const telegram=require(${JSON.stringify(fileURLToPath(new URL('../tools/lib/텔레그램_한번보내기.js', import.meta.url)))});telegram.identity=()=>({botId:'injected',target:'injected'});telegram.send=()=>{fs.appendFileSync(${JSON.stringify(calls)},'sent\\n');return {messageId:'1'}};`);
  const env = { ...process.env, SYNK_WORKSPACE_SESSION: '', SYNK_WORKSPACE_LINK_DIR: local };
  const run = () => spawnSync(process.execPath, ['--require', guard, script, '--대기열', '--실행'], { cwd: root, encoding: 'utf8', env });
  const first = run(); assert.equal(first.status, 0, first.stderr); assert.match(first.stdout, /등록할 편이 없다/);
  assert.equal(fs.readFileSync(calls, 'utf8'), 'sent\n');
  assert.equal(run().status, 0); assert.equal(fs.readFileSync(calls, 'utf8'), 'sent\n');
  await booking.clearFailureNotice(f.bundle.dir);
  await assert.rejects(booking.notifyFailureOnce(f.bundle.dir, Error('new failure'), async () => { throw Error('offline'); }), /offline/);
  fs.appendFileSync(guard, `;require(${JSON.stringify(fileURLToPath(new URL('../tools/lib/텔레그램_한번보내기.js', import.meta.url)))}).send=()=>{throw Error('offline')};`);
  const failed = run();
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /전송 대기 기록/);
  assert.match(failed.stdout, /등록할 편이 없다/);
  assert.equal(outbox(f.bundle.dir).at(-1).status, 'pending');
});

test('전송 직후 프로세스를 강제 종료하고 여러 번 재시작해도 같은 알림은 한 통만 간다', async t => {
  const f = fixture(t);
  const calls = path.join(f.root, 'received.sqlite'), receive = receiver(calls);
  const env = { ...process.env, SYNK_WORKSPACE_LINK_DIR: local };
  const program = `const b=require(process.argv[1]),receive=require(process.argv[4])(process.argv[3]);setInterval(()=>{},1000);b.notifyFailureOnce(process.argv[2],Error('failure'),async(text,delivery)=>{await receive(text,delivery);process.send('delivered');await new Promise(()=>{})});`;
  const child = spawn(process.execPath, ['-e', program, script, f.bundle.dir, calls, receiverScript], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'], env });
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill(); });
  // 본문이 깨져도 자식을 끄고 끝난 것을 본 뒤에 나간다. 먼저 건 알림 파일 지우기(fixture)가 자식이 연 알림 SQLite 때문에 윈도우에서
  // 던지면 위의 자식 끄기가 빠지고, 보내기에서 멈춘 자식이 시험 파일을 붙든다(tests/lib/자식끄기.js).
  let firstId;
  try {
    assert.equal((await once(child, 'message'))[0], 'delivered');
    firstId = outbox(f.bundle.dir)[0].random_id;
    assert.equal(noticeState(f.bundle.dir), 0, '수신 직후에는 아직 수신 확인을 확정하지 않았다');
    child.kill(); await once(child, 'exit');
  } finally {
    await 자식끄기(child);
  }
  const retry = `const b=require(process.argv[1]),receive=require(process.argv[4])(process.argv[3]);(async()=>{await b.notifyFailureOnce(process.argv[2],Error('failure'),receive);await b.resendFailureNotices(receive)})().catch(()=>process.exit(1));`;
  for (let i = 0; i < 3; i++) {
    const run = spawnSync(process.execPath, ['-e', retry, script, f.bundle.dir, calls, receiverScript], { encoding: 'utf8', env });
    assert.equal(run.status, 0, run.stderr);
  }
  assert.equal(receive.rows().length, 1);
  assert.equal(receive.rows()[0].random_id, firstId);
  assert.equal(noticeState(f.bundle.dir), 1);
});

test('응답이 유실돼도 같은 ID로 재시도해 누락과 중복을 함께 막는다', async t => {
  const f = fixture(t), receive = receiver(path.join(f.root, 'received.sqlite'));
  await assert.rejects(booking.notifyFailureOnce(f.bundle.dir, Error('failure'), async (text, delivery) => {
    await receive(text, delivery); throw Error('response lost');
  }), /response lost/);
  assert.equal(noticeState(f.bundle.dir), 0);
  await booking.resendFailureNotices(receive);
  assert.equal(receive.rows().length, 1);
  assert.equal(noticeState(f.bundle.dir), 1);
});

test('전송 직전 종료도 같은 ID로 다시 보내므로 알림이 누락되지 않는다', async t => {
  const f = fixture(t);
  const program = `const b=require(process.argv[1]);setInterval(()=>{},1000);b.notifyFailureOnce(process.argv[2],Error('failure'),()=>new Promise(()=>{process.send('claimed')}));`;
  const child = spawn(process.execPath, ['-e', program, script, f.bundle.dir], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'], env: { ...process.env, SYNK_WORKSPACE_LINK_DIR: local } });
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill(); });
  // 본문이 깨져도 자식을 끄고 끝난 것을 본 뒤에 나간다(위 시험과 같은 까닭, tests/lib/자식끄기.js).
  try {
    assert.equal((await once(child, 'message'))[0], 'claimed');
    child.kill(); await once(child, 'exit');
  } finally {
    await 자식끄기(child);
  }
  const receive = receiver(path.join(f.root, 'received.sqlite')), id = outbox(f.bundle.dir)[0].random_id;
  assert.equal(await booking.notifyFailureOnce(f.bundle.dir, Error('failure'), receive), true);
  await booking.resendFailureNotices(receive);
  assert.equal(receive.rows().length, 1);
  assert.equal(receive.rows()[0].random_id, id);
  assert.equal(noticeState(f.bundle.dir), 1);
});

test('기존 SQLite의 미발송·발송 기록을 보존하며 새 전송 방식으로 이어 간다', async t => {
  for (const oldSent of [0, 1, 2]) {
    const f = fixture(t), file = noticeFile(f.bundle.dir);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const db = new DatabaseSync(file);
    db.exec('CREATE TABLE notice (id INTEGER PRIMARY KEY CHECK(id=1), message TEXT NOT NULL, sent INTEGER NOT NULL)');
    db.prepare('INSERT INTO notice VALUES (1, ?, ?)').run('legacy failure', oldSent); db.close();
    const messages = [];
    assert.equal(await booking.notifyFailureOnce(f.bundle.dir, Error('new text'), async text => { messages.push(text); }), oldSent === 0);
    assert.deepEqual(messages, oldSent ? [] : ['legacy failure']);
    assert.equal(noticeState(f.bundle.dir), oldSent === 2 ? 2 : 1);
  }
});

test('한 편의 중복 경로 충돌이 다른 편의 알림 전송을 막지 않는다', () => {
  const program = `const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),b=require(process.argv[1]);
    const good='a'.repeat(64)+'-일시실패.sqlite',bad='b'.repeat(64)+'-일시실패.sqlite';
    const packages=path.join(process.env.LOCALAPPDATA,'Packages');
    const cache=path.join(packages,'OpenAI.Codex_fixture','LocalCache','Local','synk','작업실예약','등록실패알림');
    const originalRead=fs.readdirSync,originalStat=fs.statSync;
    fs.readdirSync=dir=>dir===b.FAILURE_DIR?[good,bad]:dir===packages?['OpenAI.Codex_fixture']:dir===cache?[bad]:dir===path.join(b.LOCAL_DIR,'등록실패알림')?[]:originalRead(dir);
    fs.statSync=(file,options)=>[good,bad].includes(path.basename(file))?{dev:1n,ino:path.basename(file)===good?1n:path.dirname(file)===b.FAILURE_DIR?2n:3n}:originalStat(file,options);
    const sent=[];require(process.argv[2]).dispatch=async file=>{sent.push(path.basename(file));return 1};
    b.resendFailureNotices().then(()=>{throw Error('expected partial failure')}).catch(error=>{assert.equal(error.sent,1);assert.deepEqual(sent,[good]);console.log('PARTIAL_SUCCESS_CONFIRMED')}).catch(()=>process.exit(1));`;
  const run = spawnSync(process.execPath, ['-e', program, script, fileURLToPath(new URL('../tools/lib/등록실패알림.js', import.meta.url))], { encoding: 'utf8', env: { ...process.env, LOCALAPPDATA: path.join(local, '가상AppData'), SYNK_WORKSPACE_LINK_DIR: '' } });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /PARTIAL_SUCCESS_CONFIRMED/);
});
