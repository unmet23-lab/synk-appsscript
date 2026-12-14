'use strict';
// 릴스 댓글 DM 자동 연결(tools/릴스DM자동연결.js · tools/lib/릴스DM폴더준비.js · 2026-12-06) — 설계 docs/설계_자동화_3대파이프라인_20261206.md 3절.
//   실제 Drive · 텔레그램 · Talk · git에는 닿지 않는다(가짜 fetch · 격리 액션 state · 주입한 등록기 · 주입한 장부올리기).
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const 폴더준비 = require('../tools/lib/릴스DM폴더준비');
const 자동 = require('../tools/릴스DM자동연결');
const 승인요청 = require('../tools/릴스DM승인요청');
const 액션 = require('../tools/lib/텔레그램액션');
const publisher = require('../tools/lib/sns-publisher');
const { OS잠금 } = require('../tools/lib/OS잠금.js');

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const save = (file, object) => fs.writeFileSync(file, JSON.stringify(object), 'utf8');
// GA10 — 자동화가 정한 전용 폴더는 원고.json이 아니라 곁 파일(dm-폴더.json)에 있다. 읽는 쪽과 같은 공용 해석으로 지금 쓰일 폴더를 본다
const 곁파일 = (draftFile) => path.join(path.dirname(draftFile), 'dm-폴더.json');
const 해석폴더 = (repo, episode, draftFile) =>
  폴더준비.원고DM자료적용(repo, episode, path.basename(path.dirname(draftFile)), read(draftFile)).draft.dm.resource.folder_id;
const FOLDER = 'application/vnd.google-apps.folder';
const 메일 = 'owner@example.invalid';
const LIB = 'LIBROOT_0000000001';
const EP = 'yuhobuilds_PDF합치기_20261130';
const ITEM = '01-yuhobuilds-instagram';

// ── 가짜 Drive ──────────────────────────────────────────────────────────────

const 주인권한 = () => [{ id: 'owner-perm', type: 'user', role: 'owner', emailAddress: 메일 }];
function 가짜드라이브({ 배포 = 1, scope = 'https://www.googleapis.com/auth/drive', 주인 = 메일, 자료함주인 = true, 배포공유 = false, 만든뒤공유 = false, 끝없는쪽 = false } = {}) {
  const files = new Map();
  let n = 0;
  const 넣기 = (f) => { files.set(f.id, { trashed: false, ownedByMe: true, shared: false, permissions: 주인권한(), ...f }); return f.id; };
  넣기({ id: LIB, name: '자료함', mimeType: FOLDER, parents: ['ROOT_00000000000'], ownedByMe: 자료함주인, owners: [{ emailAddress: 자료함주인 ? 메일 : 'other@example.invalid' }] });
  const 공유 = { shared: true, permissions: [...주인권한(), { id: 'anyone', type: 'anyone', role: 'reader' }] };
  const 배포들 = Array.from({ length: 배포 }, (_, i) => 넣기({ id: `DEPLOY_000000000${i}`, name: '02_배포본', mimeType: FOLDER, parents: [LIB], ...(배포공유 ? 공유 : {}) }));
  넣기({ id: 'OTHER_0000000000', name: '01_원본', mimeType: FOLDER, parents: [LIB] });
  const 호출 = [];
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    호출.push({ url: String(url), method: init.method || 'GET', body: init.body, redirect: init.redirect, signal: Boolean(init.signal) });
    if (u.host === 'oauth2.googleapis.com') return json(200, { access_token: 'ya29.test', expires_in: 3600, scope });
    if (u.pathname.includes('/permissions')) return json(200, {});
    if (u.pathname === '/drive/v3/about') return json(200, { user: { emailAddress: 주인 } });
    if (u.pathname === '/drive/v3/files' && (init.method || 'GET') === 'POST') {
      const b = JSON.parse(init.body);
      const id = `NEWFOLDER_${String(++n).padStart(8, '0')}`;
      넣기({ id, name: b.name, mimeType: b.mimeType, parents: b.parents, ...(만든뒤공유 ? 공유 : {}) });
      // 생성 응답은 공유 전 모양 — 다시 읽어야 상속된 공유가 보인다
      return json(200, { ...files.get(id), shared: false, permissions: 주인권한() });
    }
    if (u.pathname === '/drive/v3/files') {
      const q = u.searchParams.get('q');
      const 부모 = /^'([^']+)' in parents/.exec(q)[1];
      const 이름 = /name = '((?:[^'\\]|\\.)*)'/.exec(q)?.[1]?.replace(/\\(.)/g, '$1');
      const 폴더만 = q.includes(`mimeType = '${FOLDER}'`);
      // CA2 — 질의에 trashed = false가 실제로 있을 때만 휴지통 항목을 뺀다(서버 검색 조건을 빠뜨리면 휴지통 항목이 섞여 드러나게)
      const 휴지통뺌 = /(^| and )trashed = false( and |$)/.test(q);
      const list = [...files.values()].filter(f => f.parents.includes(부모) && (!휴지통뺌 || !f.trashed) && (이름 === undefined || f.name === 이름) && (!폴더만 || f.mimeType === FOLDER));
      // 끝없는쪽: 매 쪽에 빈 목록 + 다음 쪽 표시 — 20쪽을 넘겨도 끝나지 않는 목록
      if (끝없는쪽) return json(200, { files: [], nextPageToken: `page-${Math.random()}` });
      return json(200, { files: list });
    }
    const m = /^\/drive\/v3\/files\/([^/]+)$/.exec(u.pathname);
    if (m) { const f = files.get(decodeURIComponent(m[1])); return f ? json(200, f) : json(404, { error: { code: 404 } }); }
    return json(400, {});
  };
  return { files, 넣기, 배포들, 호출, fetchImpl, 만든수: () => 호출.filter(c => c.method === 'POST' && c.url.includes('/drive/v3/files')).length };
}

function 드라이브판(t, 옵션) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reels-dm-folder-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const registry = path.join(dir, 'drive-storage.json');
  // activeConnectionId는 메신저 파일 저장 계정(다른 계정)을 가리킨다 — 자료함 소유 계정(메일) 연결을 이메일로 골라야 한다(GA2)
  save(registry, { version: 1, installationId: 'test', activeConnectionId: 'c0',
    connections: [{ id: 'c0', email: 'messenger@example.invalid', credentials: { client_id: 'mid', client_secret: 'msecret', refresh_token: 'mtoken' } },
      { id: 'c1', email: 메일, folderId: LIB, credentials: { client_id: 'cid', client_secret: 'csecret', refresh_token: 'rtoken' } }] });
  const d = 가짜드라이브(옵션);
  return { dir, registry, bindingFile: path.join(dir, 'private', '폴더배정.json'), d };
}
const 확보 = (판, 더 = {}) => 폴더준비.전용폴더확보({ episode: EP, itemId: ITEM, postId: 'POST1', libraryRoot: LIB, previousFolderId: 'OLDFOLDER_000001',
  registry: 판.registry, bindingFile: 판.bindingFile, fetchImpl: 판.d.fetchImpl, ownerEmail: 메일, ...더 });

test('폴더준비 — 02_배포본이 없거나 여럿이면 만들지 않고 멈춘다', async t => {
  for (const [배포, code] of [[0, 'deploy_root_missing'], [2, 'deploy_root_ambiguous']]) {
    const 판 = 드라이브판(t, { 배포 });
    await assert.rejects(확보(판), e => e.code === code);
    assert.equal(판.d.만든수(), 0);
    assert.equal(fs.existsSync(판.bindingFile), false);
  }
});

test('폴더준비 — 항목 단위 이름으로 02_배포본 아래에 비공개 폴더를 만들고 공유 권한은 부르지 않는다 · 다시 돌면 장부로 재사용', async t => {
  const 판 = 드라이브판(t);
  const r = await 확보(판, { now: Date.parse('2026-12-06T09:00:00+09:00') });
  assert.equal(r.ok, true);
  assert.equal(r.reused, false);
  assert.equal(r.folderName, `${EP}__${ITEM}`);
  const 만든 = 판.d.files.get(r.folderId);
  assert.deepEqual([만든.name, 만든.mimeType, 만든.parents], [`${EP}__${ITEM}`, FOLDER, [판.d.배포들[0]]]);
  const post = 판.d.호출.find(c => c.method === 'POST' && c.url.includes('/drive/v3/files'));
  assert.equal(post.url, 'https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,parents,trashed,ownedByMe,shared,permissions(id,type,role,emailAddress)');
  // 토큰은 activeConnectionId(메신저 계정)가 아니라 자료함 소유 계정 연결로 받았다(GA2)
  assert.match(판.d.호출.find(c => c.url.startsWith('https://oauth2')).body, /refresh_token=rtoken/);
  assert.deepEqual(JSON.parse(post.body), { name: `${EP}__${ITEM}`, mimeType: FOLDER, parents: [판.d.배포들[0]] });
  assert.equal(판.d.호출.filter(c => new URL(c.url).pathname.includes('/permissions')).length, 0);
  assert(판.d.호출.every(c => c.redirect === 'error' && c.signal), '모든 요청은 redirect:error · 시간 제한');
  const 장부 = read(판.bindingFile).items[`${EP}/${ITEM}`];
  assert.deepEqual(장부, { episode: EP, itemId: ITEM, postId: 'POST1', libraryRoot: LIB, deployRootId: 판.d.배포들[0], folderId: r.folderId,
    previousFolderId: 'OLDFOLDER_000001', createdAt: '2026-12-06T00:00:00.000Z' });
  if (process.platform !== 'win32') assert.equal(fs.statSync(판.bindingFile).mode & 0o777, 0o600);
  assert(fs.existsSync(path.join(path.dirname(판.bindingFile), '폴더배정.lock.sqlite')));

  // 같은 게시물 폴더에 등록본(manifest)이 생긴 뒤 다시 돌아도 장부로 그대로 다시 쓴다(새로 만들지 않음)
  판.d.넣기({ id: 'MANIFEST_0000001', name: 'manifest.json', mimeType: 'application/json', parents: [r.folderId] });
  const again = await 확보(판);
  assert.deepEqual([again.folderId, again.reused], [r.folderId, true]);
  assert.equal(판.d.만든수(), 1);
  // 다른 게시물로는 등록본이 든 폴더를 넘겨주지 않는다
  await assert.rejects(확보(판, { postId: 'POST2' }), e => e.code === 'folder_not_empty');
  assert.equal(판.d.만든수(), 1);
});

test('폴더준비 — 같은 이름의 빈 폴더는 재사용하고, 파일이 든 폴더나 같은 이름 둘은 멈춘다', async t => {
  const 빈 = 드라이브판(t);
  빈.d.넣기({ id: 'EXISTING_0000001', name: `${EP}__${ITEM}`, mimeType: FOLDER, parents: [빈.d.배포들[0]] });
  const r = await 확보(빈);
  assert.deepEqual([r.folderId, r.reused], ['EXISTING_0000001', true]);
  assert.equal(빈.d.만든수(), 0);

  const 찬 = 드라이브판(t);
  찬.d.넣기({ id: 'EXISTING_0000001', name: `${EP}__${ITEM}`, mimeType: FOLDER, parents: [찬.d.배포들[0]] });
  찬.d.넣기({ id: 'MANIFEST_0000001', name: 'manifest.json', mimeType: 'application/json', parents: ['EXISTING_0000001'] });
  await assert.rejects(확보(찬), e => e.code === 'folder_not_empty');
  assert.equal(찬.d.만든수(), 0);
  assert.equal(fs.existsSync(찬.bindingFile), false);

  const 둘 = 드라이브판(t);
  for (const id of ['EXISTING_0000001', 'EXISTING_0000002']) 둘.d.넣기({ id, name: `${EP}__${ITEM}`, mimeType: FOLDER, parents: [둘.d.배포들[0]] });
  await assert.rejects(확보(둘), e => e.code === 'ambiguous_item_folder');
  assert.equal(둘.d.만든수(), 0);
});

test('폴더준비 — 입력 · 스코프 · 소유자 검증은 Drive를 쓰기 전에 멈춘다', async t => {
  const 판 = 드라이브판(t);
  for (const episode of ["a' or name contains '", '../밖', '편\n이름', '..']) {
    await assert.rejects(확보(판, { episode }), e => e.code === 'invalid_episode');
  }
  await assert.rejects(확보(판, { itemId: '01-x/../y' }), e => e.code === 'invalid_item');
  await assert.rejects(확보(판, { libraryRoot: "abc' or '1'='1" }), e => e.code === 'invalid_library_root');
  assert.equal(판.d.호출.length, 0);
  assert.equal(폴더준비.검색글("a'b\\c"), "'a\\'b\\\\c'");

  const 스코프 = 드라이브판(t, { scope: 'https://www.googleapis.com/auth/drive.readonly' });
  await assert.rejects(확보(스코프), e => e.code === 'drive_scope_missing');
  // GA4 — drive.file만 있으면 Drive 화면에서 만든 02_배포본을 못 볼 수 있어 조용한 deploy_root_missing 대신 스코프 부족으로 멈춘다
  const 파일스코프 = 드라이브판(t, { scope: 'https://www.googleapis.com/auth/drive.file' });
  await assert.rejects(확보(파일스코프), e => e.code === 'drive_scope_missing');
  assert.equal(파일스코프.d.호출.filter(c => c.url.includes('/drive/v3/')).length, 0);
  const 주인 = 드라이브판(t, { 주인: 'someone@example.invalid' });
  await assert.rejects(확보(주인), e => e.code === 'drive_owner_mismatch');
  const 남의자료함 = 드라이브판(t, { 자료함주인: false });
  await assert.rejects(확보(남의자료함), e => e.code === 'library_root_not_owned');
  for (const x of [스코프, 파일스코프, 주인, 남의자료함]) assert.equal(x.d.만든수(), 0);
});

test('원고폴더갱신 — 원고.json은 1바이트도 바꾸지 않고 곁 파일 dm-폴더.json에만 전용 폴더를 적는다 · 같으면 그대로 · 링크는 막는다', t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'reels-dm-draft-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const src = path.join(publisher.REPO_ROOT, 'docs/마케팅/yuhobuilds_PDF사용량_20261121/게시', ITEM, '원고.json');
  const episode = 'yuhobuilds_PDF사용량_20261121';
  const file = path.join(repo, 'docs/마케팅', episode, '게시', ITEM, '원고.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.copyFileSync(src, file);
  const before = read(file);
  const 원문 = fs.readFileSync(file);
  const 기대 = { expectedLibraryRoot: before.dm.resource.library_root, expectedPreviousFolderId: before.dm.resource.folder_id };
  const r = 폴더준비.원고폴더갱신({ repo, episode, itemId: ITEM, folderId: 'NEWFOLDER_000001', ...기대, now: Date.parse('2026-12-06T00:00:00Z') });
  assert.equal(r.changed, true);
  assert.equal(r.relPath, `docs/마케팅/${episode}/게시/${ITEM}/dm-폴더.json`);
  assert.equal(r.previousFolderId, before.dm.resource.folder_id);
  assert.deepEqual(fs.readFileSync(file), 원문, '원고.json은 바이트 그대로');
  assert.deepEqual(read(곁파일(file)), { schema: 'synk-reels-dm-folder/v1', library_root: 기대.expectedLibraryRoot,
    previous_folder_id: 기대.expectedPreviousFolderId, folder_id: 'NEWFOLDER_000001' });
  // 공용 해석은 원고의 나머지는 그대로 두고 folder_id만 곁 파일 값으로 본다
  const 적용 = 폴더준비.원고DM자료적용(repo, episode, ITEM, before);
  assert.equal(적용.draft.dm.resource.folder_id, 'NEWFOLDER_000001');
  assert.equal(적용.override.relPath, r.relPath);
  assert.equal(적용.override.sha256, createHash('sha256').update(fs.readFileSync(곁파일(file))).digest('hex'));
  const 나머지 = structuredClone(적용.draft); 나머지.dm.resource.folder_id = before.dm.resource.folder_id;
  assert.deepEqual(나머지, before);
  assert.equal(before.dm.resource.folder_id, 기대.expectedPreviousFolderId, '넘겨받은 원고 객체는 바꾸지 않는다');
  const 곁글 = fs.readFileSync(곁파일(file), 'utf8');
  assert.deepEqual(폴더준비.원고폴더갱신({ repo, episode, itemId: ITEM, folderId: 'NEWFOLDER_000001', ...기대 }).changed, false);
  assert.equal(fs.readFileSync(곁파일(file), 'utf8'), 곁글, '같은 곁 파일이면 다시 쓰지 않는다');

  if (process.platform !== 'win32') {
    // 곁 파일이 링크면 읽지도 쓰지도 않는다
    const 곁밖 = path.join(repo, '곁밖.json');
    fs.writeFileSync(곁밖, 곁글);
    fs.rmSync(곁파일(file));
    fs.symlinkSync(곁밖, 곁파일(file));
    assert.throws(() => 폴더준비.원고DM자료적용(repo, episode, ITEM, before), e => e.code === 'dm_folder_sidecar_symlink');
    assert.throws(() => 폴더준비.원고폴더갱신({ repo, episode, itemId: ITEM, folderId: 'NEWFOLDER_000002', ...기대 }), e => e.code === 'dm_folder_sidecar_symlink');
    assert.equal(fs.readFileSync(곁밖, 'utf8'), 곁글);
    fs.rmSync(곁파일(file));
    // 원고.json이 링크면 멈춘다
    const 밖 = path.join(repo, '밖.json');
    fs.writeFileSync(밖, fs.readFileSync(file));
    fs.rmSync(file);
    fs.symlinkSync(밖, file);
    assert.throws(() => 폴더준비.원고폴더갱신({ repo, episode, itemId: ITEM, folderId: 'NEWFOLDER_000002', ...기대 }), e => e.code === 'draft_symlink');
    assert.equal(fs.existsSync(곁파일(file)), false);
  }
  assert.throws(() => 폴더준비.원고폴더갱신({ repo, episode: '..', itemId: ITEM, folderId: 'NEWFOLDER_000002', ...기대 }), e => e.code === 'invalid_episode');
  // 준비 전에 읽은 값을 주지 않으면 갱신하지 않는다
  assert.throws(() => 폴더준비.원고폴더갱신({ repo, episode, itemId: ITEM, folderId: 'NEWFOLDER_000002' }), e => e.code === 'invalid_library_root');
});

// ── 자동 연결 통합 ───────────────────────────────────────────────────────────

const 나 = 9990001;
const 시험토큰 = `123456789:${'A'.repeat(32)}`;
const examples = [
  { episode: 'yuhobuilds_PDF사용량_20261121', keyword: 'PDF', post: 'DgNDlDdPz79',
    publishedAt: '2026-11-26T12:00:00.000Z', observedAt: '2026-11-26T12:01:30.000Z',
    job: '4adb0b729483b76f879b8f53b6ca1e990b026a665d1ed9f43f2e4c431ef0c3dd', draftId: 'a7c445b0-f5fe-48f4-bfe7-96bca2d46fac' },
];
const RECEIPT_SEEDS = {
  yuhobuilds_PDF사용량_20261121: {
    post: 'DgNDlDdPz79', publishedAt: '2026-11-26T12:00:00.000Z', observedAt: '2026-11-26T12:01:30.000Z',
    job: '4adb0b729483b76f879b8f53b6ca1e990b026a665d1ed9f43f2e4c431ef0c3dd', draftId: 'a7c445b0-f5fe-48f4-bfe7-96bca2d46fac',
    ytId: 'tGjYBEGCrsI', ytJob: 'eca67759a010843861d1e7bdf26447ecf3fa8ae7e17027f3e9e4c1898089f351', ytHash: '885b9382d2c36eb4494e63af1e07b7b3f4e724c8bd9848bb9b0c85a12fca12d0',
  },
  yuhobuilds_받아쓰기_20261123: {
    post: 'DgPoYb0zGay', publishedAt: '2026-11-27T12:00:00.000Z', observedAt: '2026-11-27T12:01:35.000Z',
    job: '31c3a6f529f4f4a0def82f5e25bb322bcfda0f192e9b7182df8c4013ae9b936d', draftId: 'fc0ac378-19b6-42c7-bc58-3db95d7f2baa',
    ytId: 'gkhejSSrEuw', ytJob: 'd3527e929a609c35c6cd52f8649644c273211e54374a64e346f5458cffb3b386', ytHash: 'dbb27ebd1c5a52e15c93bea40f97035ac5fc6b639e44d5f7df6041046d158a2b',
  },
};
const sampleReceipts = (episode) => {
  const s = RECEIPT_SEEDS[episode];
  if (!s) throw new Error(`missing receipt seed: ${episode}`);
  return {
    판: [
      {
        계정: 'yuhobuilds-instagram',
        상태: '게시됨',
        시각: s.publishedAt,
        방법: '작업실',
        작업: s.job,
        지문: '',
        편ID: episode,
        원고ID: s.draftId,
        주소: `https://www.instagram.com/reel/${s.post}/`,
        게시관측시각: s.observedAt,
        플랫폼: 'instagram',
        게시물ID: s.post,
      },
      {
        계정: 'yuhobuilds-youtube',
        상태: '게시됨',
        시각: s.publishedAt,
        방법: '작업실',
        작업: s.ytJob,
        지문: s.ytHash,
        편ID: episode,
        원고ID: s.draftId,
        주소: `https://www.youtube.com/watch?v=${s.ytId}`,
        게시관측시각: s.observedAt,
        플랫폼: 'youtube',
        게시물ID: s.ytId,
      },
    ],
  };
};

function 가짜텔레그램() {
  const 호출 = [];
  let 다음 = 50000;
  const fetchImpl = async (url, init) => {
    const method = String(url).split('/').pop();
    assert.equal(init.redirect, 'error');
    const body = init.body instanceof FormData ? Object.fromEntries(init.body.entries()) : JSON.parse(init.body);
    호출.push({ method, body });
    const result = method.startsWith('send') ? { message_id: 다음++ } : true;
    return { ok: true, status: 200, json: async () => ({ ok: true, result }) };
  };
  return { fetchImpl, 호출 };
}

function fixture(t) {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-30T12:00:00+09:00') });
  const tmp = path.join(publisher.REPO_ROOT, '.tmp');
  fs.mkdirSync(tmp, { recursive: true });
  const repo = fs.mkdtempSync(path.join(tmp, 'reels-dm-auto-test-'));
  const 밖 = fs.mkdtempSync(path.join(os.tmpdir(), 'reels-dm-auto-state-'));
  t.after(() => { fs.rmSync(repo, { recursive: true, force: true }); fs.rmSync(밖, { recursive: true, force: true }); });
  const marketing = path.join(repo, 'docs', '마케팅');
  const copy = (relative) => {
    const file = path.join(marketing, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(path.join(publisher.REPO_ROOT, 'docs', '마케팅', relative), file);
    return file;
  };
  copy('sns-계정.json');
  copy('맞춤도구/prompts/프롬프트.json');
  const { episode } = examples[0];
  const publication = path.join(episode, '게시');
  const draft = copy(path.join(publication, ITEM, '원고.json'));
  const schedule = read(copy(path.join(publication, '준비.json')));
  copy(path.join(publication, '프롬프트_초안.json'));
  const receipt = path.join(marketing, publication, '게시결과.json');
  const receipts = sampleReceipts(episode);
  const instagram = receipts.판[0];
  const video = path.join(repo, schedule.판.find(row => row.계정 === instagram.계정).파일);
  const bytes = Buffer.from('CI test media: ' + episode);
  fs.writeFileSync(video, bytes);
  instagram.지문 = createHash('sha256').update(bytes).digest('hex');
  fs.writeFileSync(receipt, JSON.stringify(receipts, null, 2) + '\n');
  const 옛폴더 = read(draft).dm.resource.folder_id;

  // 시험 봇 설정(운영 봇과 다른 토큰) · 격리 액션 state(저장소 밖) · 격리 LOCALAPPDATA
  const 로컬 = path.join(밖, 'local');
  fs.mkdirSync(path.join(로컬, 'synk'), { recursive: true });
  const 시험설정 = path.join(밖, 'test-telegram.env');
  fs.writeFileSync(시험설정, `TELEGRAM_BOT_TOKEN=${시험토큰}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const env = { ...process.env, SYNK_TELEGRAM_BOT_TOKEN: 시험토큰, SYNK_TELEGRAM_ALLOWED_USERS: String(나), SYNK_TELEGRAM_ENV: 시험설정, LOCALAPPDATA: 로컬 };
  delete env.SYNK_REELS_DM_AUTO;
  delete env.SYNK_TELEGRAM_ACTIONS_ENABLED;
  // 기존 시험은 버튼 승인 흐름을 본다. 상시 승인(12-14 기본값)은 아래 따로 둔 시험이 켠다
  env.SYNK_REELS_DM_STANDING_APPROVAL = 'off';

  const registry = path.join(밖, 'drive-storage.json');
  save(registry, { version: 1, installationId: 'test', activeConnectionId: 'c1',
    connections: [{ id: 'c1', email: 메일, folderId: LIB, credentials: { client_id: 'cid', client_secret: 'csecret', refresh_token: 'rtoken' } }] });
  // 자료함 ID는 원고의 library_root를 그대로 쓴다
  const lib = read(draft).dm.resource.library_root;
  const d = 가짜드라이브();
  const 자료함 = d.files.get(LIB); d.files.delete(LIB); d.files.set(lib, { ...자료함, id: lib });
  for (const f of d.files.values()) f.parents = f.parents.map(p => p === LIB ? lib : p);

  const tg = 가짜텔레그램();
  const 올린 = [];
  const 승인요청옵션 = {
    requestFile: path.join(밖, 'private', 'requests.sqlite'),
    registrationRoot: path.join(밖, 'private', 'registration'),
    bundleRoot: path.join(repo, '.tmp', 'plans'),
    // 다른 게시물의 등록본이 원고의 공용 자료 폴더에 있는 상태를 재생한다(전용 폴더로 바뀌면 걸리지 않는다)
    historyFor: c => c.draft.dm.resource.folder_id === 옛폴더
      ? { state: 'resource_folder_in_use', reason: '기존 DM 등록본이 있는 폴더입니다.' } : null,
  };
  const 기본 = {
    repo, env, write: true, since: '2026-11-01T00:00:00+09:00', episodes: [episode], 승인요청옵션,
    actionStateFile: path.join(밖, 'ta', 'state.json'), fetchImpl: tg.fetchImpl, 대상: `telegram:${나}`,
    driveFetch: d.fetchImpl, registry, bindingFile: path.join(밖, 'private', '폴더배정.json'), ownerEmail: 메일,
    게시결과잠금폴더: path.join(밖, 'locks'),
    운영사본: { 운영사본인가: () => false, 남은장부적기: () => { throw new Error('운영 사본 아님'); } },
    장부올리기: async (경로들, 메시지, 옵션) => { 올린.push({ 경로들, 메시지, 저장소: 옵션.저장소 }); return { 결과: '올림' }; },
  };
  return { repo, env, draft, receipt, 옛폴더, d, tg, 올린, 기본, 승인요청옵션, episode, 상태: 기본.actionStateFile, 밖 };
}

const 상태읽기 = (f) => read(f.상태);
function 결정(f, status) {
  const s = 상태읽기(f);
  const items = Object.values(s.items).filter(it => it.kind === 'reels-dm' && it.status === 'pending');
  assert.equal(items.length, 1);
  items[0].status = status;
  items[0].decidedAt = new Date().toISOString();
  fs.writeFileSync(f.상태, JSON.stringify(s));
  return items[0];
}
// 같은 편 안에 다른 항목의 원고를 만든다(폴더 준비 단계가 읽을 원고 — 자료함 · 자료 폴더는 fixture 원고와 같다)
function 항목원고(f, itemId) {
  const file = path.join(path.dirname(path.dirname(f.draft)), itemId, '원고.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const 원고 = read(f.draft); 원고.id = itemId;
  fs.writeFileSync(file, JSON.stringify(원고, null, 2) + '\n');
  return file;
}
const 성공등록 = (호출) => async (planFile, itemId, url, note, options) => {
  호출.push({ planFile, itemId, url, note, options });
  return { recorded: true, dm: { ok: true, state: 'registered', routing_code: 'D0123', catchup_verified: true } };
};

test('since 기본값은 2026-11-30 00:00 KST와 14일 전 중 늦은 쪽이고, --최대는 1~20만 받는다', async t => {
  assert.equal(자동.기본시작(Date.parse('2026-12-06T12:00:00+09:00')), '2026-11-29T15:00:00.000Z');
  assert.equal(자동.기본시작(Date.parse('2027-01-31T00:00:00Z')), '2027-01-17T00:00:00.000Z');
  for (const bad of [0, 21, 1.5, 'x']) assert.throws(() => 자동.최대검사(bad), /1~20/);
  assert.equal(자동.최대검사(undefined), 2, '12-07부터 기본 2건(승인 카드 연타 방지)');
  assert.equal(자동.최대검사(20), 20);
  assert.throws(() => 자동.인자(['--실행', '--최대', '30']), /1~20/);
  assert.throws(() => 자동.인자(['--시작', '2026-12-01']), /시간대/);
  assert.deepEqual(자동.인자(['--실행', '--편', 'a', '--편', 'b', '--커밋안함']).episodes, ['a', 'b']);

  // 시작을 안 주면 11-21 편(11-26 게시)은 보지 않는다 — 폴더 준비 · 계획 · 발송 모두 0건
  const f = fixture(t);
  const 본run = [];
  const 감싼 = { ...승인요청, run: (o) => { 본run.push(o.since); return 승인요청.run(o); } };
  const r = await 자동.실행({ ...f.기본, since: undefined, 승인요청: 감싼 });
  assert(본run.length >= 1 && 본run.every(s => s === '2026-11-29T15:00:00.000Z'), JSON.stringify(본run));
  assert.deepEqual([r.folders, r.notices, r.executed], [[], [], []]);
  assert.equal(f.d.호출.length + f.tg.호출.length, 0);
  assert.equal(read(f.draft).dm.resource.folder_id, f.옛폴더);
});

test('공용 폴더에 걸린 항목 → 전용 폴더 준비 · 원고 갱신 커밋 → 재평가 계획 → 텔레그램 승인 요청 + acknowledge', async t => {
  const f = fixture(t);
  const 미리 = await 자동.실행({ ...f.기본, write: false });
  assert.deepEqual(미리.folders.map(x => x.state), ['준비할 것']);
  assert.equal(f.d.호출.length + f.tg.호출.length, 0);

  const r = await 자동.실행(f.기본);
  assert.deepEqual(r.issues, []);
  assert.equal(r.folders.length, 1);
  const [폴더] = r.folders;
  assert.equal(폴더.state, 'folder_ready');
  assert.equal(폴더.folderName, `${f.episode}__${ITEM}`);
  // GA10 — 원고.json은 그대로(사람 소유), 전용 폴더는 곁 파일에 — 읽는 쪽은 곁 파일을 적용해 새 폴더를 본다
  assert.equal(read(f.draft).dm.resource.folder_id, f.옛폴더);
  assert.equal(해석폴더(f.repo, f.episode, f.draft), 폴더.folderId);
  assert.deepEqual(f.올린[0].경로들, [`docs/마케팅/${f.episode}/게시/${ITEM}/dm-폴더.json`]);
  // GA1 · GA3 · CA3 — 곁 파일은 계획 의존 파일로 싣지 않는다(Talk 등록기에 낯선 역할이 들어가지 않는다). 계획의 DM 설정만 새 폴더다
  const 계획항목 = read(Object.values(상태읽기(f).items)[0].meta.planFile).items[0];
  assert.equal(계획항목.dependencies.some(x => x.role === 'dm-folder-override' || /dm-폴더\.json$/.test(x.path)), false);
  assert.equal(계획항목.dm.resource.folder_id, 폴더.folderId);
  assert.equal(f.올린[0].저장소, f.repo);
  assert.equal(f.d.호출.filter(c => new URL(c.url).pathname.includes('/permissions')).length, 0);

  assert.deepEqual(r.notices.map(n => n.state), ['sent']);
  const send = f.tg.호출.find(c => c.method === 'sendMessage');
  assert(send, '승인 요청을 보냈다');
  const 글 = send.body.text;
  for (const 조각 of [f.episode, '@yuhobuilds', `/${examples[0].post}/`, '「PDF」', 'https://synk.im/prompts/#pdf-to-text', r.notices[0].planHash.slice(0, 12)]) {
    assert(글.includes(조각), `안내 글에 ${조각}`);
  }
  const 버튼 = send.body.reply_markup.inline_keyboard[0];
  assert.deepEqual(버튼.map(b => b.text), ['✅ DM 등록 승인', '⏭️ 건너뛰기']);
  const [it] = Object.values(상태읽기(f).items);
  assert.equal(it.status, 'pending');
  assert.equal(it.refId, `${f.episode}/${ITEM}/${examples[0].post}`);
  assert.equal(it.fingerprint, r.notices[0].planHash);
  assert.deepEqual(Object.keys(it.meta).sort(), ['account', 'episode', 'itemId', 'keyword', 'planFile', 'planHash', 'postId', 'url']);
  // acknowledge 됐으므로 다시 돌아도 보낼 것이 없다
  assert.deepEqual(승인요청.run({ ...f.승인요청옵션, repo: f.repo, episodes: [f.episode], since: f.기본.since }).awaitingNotice, []);
  const 다시 = await 자동.실행(f.기본);
  assert.deepEqual([다시.folders, 다시.notices, 다시.executed], [[], [], []]);
  assert.equal(f.tg.호출.filter(c => c.method === 'sendMessage').length, 1);
  assert.equal(f.d.만든수(), 1);
});

test('승인 → approvePlan + recordAndRegister → 게시결과 후속 기록(멱등) → done + 완료 답장', async t => {
  const f = fixture(t);
  // 원고에 남은 실제 11-26 등록 흔적(_첫DM.등록 D0010)을 지워 아직 등록 전인 시점을 재생한다(실제 판독기로 끝 상태를 보기 위해)
  const 원고 = read(f.draft); delete 원고._첫DM.등록; fs.writeFileSync(f.draft, JSON.stringify(원고, null, 2) + '\n');
  await 자동.실행(f.기본);
  const it = 결정(f, 'approved');
  const 승인호출 = [], 등록호출 = [];
  const approvePlan = (...a) => { 승인호출.push(a); return publisher.approvePlan(...a); };
  const r = await 자동.실행({ ...f.기본, approvePlan, recordAndRegister: 성공등록(등록호출) });
  assert.deepEqual(r.issues, []);
  assert.equal(승인호출.length, 1);
  assert.deepEqual(승인호출[0].slice(0, 2), [it.meta.planFile, [ITEM]]);
  assert.match(승인호출[0][2], new RegExp(`token:${it.token}`));
  assert.equal(read(it.meta.planFile).items[0].approval.version, 2);
  assert.equal(등록호출.length, 1);
  assert.deepEqual([등록호출[0].planFile, 등록호출[0].itemId, 등록호출[0].url], [it.meta.planFile, ITEM, it.meta.url]);
  assert.deepEqual(r.executed.map(e => [e.status, e.code]), [['done', 'D0123']]);
  const 끝 = 상태읽기(f).items[it.token];
  assert.equal(끝.status, 'done');
  assert.match(끝.result.summary, /D0123/);
  const 답 = f.tg.호출.filter(c => c.method === 'sendMessage').at(-1).body;
  assert.equal(답.reply_parameters?.message_id ?? 답.reply_to_message_id, it.message_id);
  assert.match(답.text, /✅ 릴스 댓글 DM 등록을 마쳤어요!/);
  assert.match(답.text, /D0123 \(최근 7일 댓글 소급 확인 완료\)/);

  const 행 = read(f.receipt).판.find(row => row.계정 === 'yuhobuilds-instagram');
  const 줄 = 행.후속.filter(x => /D0123/.test(x));
  assert.deepEqual(줄, [`DM 등록 완료: D0123 · registered · catchup_verified=true · ${it.meta.url}`]);
  assert(f.올린.some(x => x.경로들[0] === `docs/마케팅/${f.episode}/게시/게시결과.json`));
  // 재실행 멱등 — 기록 그대로, 실행 0회
  const 앞글 = fs.readFileSync(f.receipt, 'utf8');
  assert.equal(자동.게시결과흔적적기({ repo: f.repo, episode: f.episode, account: 'yuhobuilds-instagram', url: it.meta.url, code: 'D0123' }).changed, false);
  const 또 = await 자동.실행({ ...f.기본, approvePlan, recordAndRegister: 성공등록(등록호출) });
  assert.deepEqual(또.executed, []);
  assert.equal(등록호출.length, 1);
  assert.equal(fs.readFileSync(f.receipt, 'utf8'), 앞글);
  // CA3 — 공개 기록을 실제 후보 · 이력 판독기로 읽으면 「등록 완료(registered · D0123)」로 판정된다
  const { inspectEpisode } = require('../tools/lib/릴스DM후보');
  const { readHistory } = require('../tools/lib/릴스DM등록이력');
  const [후보] = inspectEpisode(f.repo, f.episode, { mediaFallbackRoot: null }).candidates;
  assert.equal(후보.postId, examples[0].post);
  const 판정 = readHistory(f.repo, path.join(f.밖, 'private', 'registration'), [], { mediaFallbackRoot: null })(후보);
  assert.deepEqual([판정.state, 판정.code], ['registered', 'D0123']);
});

test('계획 파일이 1바이트라도 바뀌면 approvePlan 없이 failed로 마감한다', async t => {
  const f = fixture(t);
  await 자동.실행(f.기본);
  const it = 결정(f, 'approved');
  fs.appendFileSync(it.meta.planFile, ' ');
  let 승인수 = 0, 등록수 = 0;
  const r = await 자동.실행({ ...f.기본, approvePlan: () => { 승인수++; }, recordAndRegister: async () => { 등록수++; } });
  assert.deepEqual([승인수, 등록수], [0, 0]);
  assert.deepEqual(r.executed.map(e => e.status), ['failed']);
  assert.match(r.executed[0].error, /지문/);
  assert.equal(상태읽기(f).items[it.token].status, 'failed');
});

test('상시 승인(12-14) — 버튼 없이 같은 회차에 승인 · approvePlan · Talk 등록까지 하고, 근거에 상시 승인을 남긴다', async t => {
  const f = fixture(t);
  const 원고 = read(f.draft); delete 원고._첫DM.등록; fs.writeFileSync(f.draft, JSON.stringify(원고, null, 2) + '\n');
  const env = { ...f.env }; delete env.SYNK_REELS_DM_STANDING_APPROVAL;
  assert.equal(자동.상시승인인가(env), true, '기본값은 상시 승인');
  assert.equal(자동.상시승인인가({ SYNK_REELS_DM_STANDING_APPROVAL: 'off' }), false);
  const 승인호출 = [], 등록호출 = [];
  const approvePlan = (...a) => { 승인호출.push(a); return publisher.approvePlan(...a); };
  const r = await 자동.실행({ ...f.기본, env, approvePlan, recordAndRegister: 성공등록(등록호출) });
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.notices.map(n => n.state), ['sent']);
  assert.equal(r.autoApproved.length, 1);
  assert.deepEqual(r.executed.map(e => [e.status, e.code]), [['done', 'D0123']]);
  assert.equal(승인호출.length, 1);
  assert.match(승인호출[0][2], /상시 승인\(유호님 2026-12-14/);
  assert.match(승인호출[0][2], /token:/);
  assert.match(등록호출[0].note, /상시 승인/);
  const [it] = Object.values(상태읽기(f).items);
  assert.equal(it.status, 'done');
  assert.equal(it.decidedSource, 'standing-approval');
  assert.equal(it.decisionId, `standing-${it.token}`);
  assert.match(자동.사람글(r), /상시 승인 /);
  // 다시 돌아도 승인 · 등록을 되풀이하지 않는다
  const 또 = await 자동.실행({ ...f.기본, env, approvePlan, recordAndRegister: 성공등록(등록호출) });
  assert.deepEqual([또.autoApproved, 또.executed], [[], []]);
  assert.equal(등록호출.length, 1);
});

test('상시 승인 — 대기 카드의 지문이 요청 장부의 지금 계획과 다르면 승인으로 바꾸지 않는다', async t => {
  const f = fixture(t);
  await 자동.실행(f.기본);
  const s = 상태읽기(f);
  const [it] = Object.values(s.items);
  assert.equal(it.status, 'pending');
  it.fingerprint = 'f'.repeat(64);
  fs.writeFileSync(f.상태, JSON.stringify(s));
  const env = { ...f.env }; delete env.SYNK_REELS_DM_STANDING_APPROVAL;
  let 등록수 = 0;
  const r = await 자동.실행({ ...f.기본, env, recordAndRegister: async () => { 등록수++; } });
  assert.deepEqual([r.autoApproved, r.executed], [[], []]);
  assert.equal(등록수, 0);
  assert.equal(상태읽기(f).items[it.token].status, 'pending');
});

test('12-14 — ④ 등록이 한도 · 일시 상태로 끝나면 굳히지 않고, 다음 회차가 ⓪~③ 없이 ④부터 이어서 끝낸다', async t => {
  const { f, it } = await 준비승인(t);
  let 승인기록 = 0;
  const approvePlan = (...a) => { 승인기록++; return publisher.approvePlan(...a); };
  const 등록호출 = [];
  let 결과 = { recorded: true, dm: { ok: false, state: 'retry_later', reason: 'provider_rate_limited', automatic_retry: false } };
  const 등록 = async (...a) => { 등록호출.push(a); return 결과; };
  const r = await 자동.실행({ ...f.기본, approvePlan, recordAndRegister: 등록 });
  assert.deepEqual(r.executed, [], '대조 필요로 마감하지 않는다');
  assert.deepEqual(r.retrying.map(x => [x.state, x.reason, x.retryCount]), [['retry_later', 'provider_rate_limited', 1]]);
  assert.equal(상태읽기(f).items[it.token].status, 'approved');
  assert.equal(요청행(f).exec_status, 'committing');
  const 답수 = f.tg.호출.filter(c => c.method === 'sendMessage').length;
  // 다음 시도 시각 전에는 부르지 않는다
  const 이른 = await 자동.실행({ ...f.기본, approvePlan, recordAndRegister: 등록 });
  assert.deepEqual([이른.executed, 이른.retrying, 등록호출.length], [[], [], 1]);
  // 다음 회차 — ④부터 잇는다(점유 · 재평가 · 승인 기록 없이). 서버 동기화 대기도 한 번 더 넘긴다
  t.mock.timers.tick(90 * 60_000);
  결과 = { recorded: true, dm: { ok: false, state: 'awaiting_sync', reason: 'immediate_registration_unverified' } };
  const 둘 = await 자동.실행({ ...f.기본, approvePlan, recordAndRegister: 등록 });
  assert.deepEqual(둘.resumed.map(x => x.via), ['retry']);
  assert.deepEqual(둘.retrying.map(x => x.retryCount), [2]);
  t.mock.timers.tick(90 * 60_000);
  결과 = { recorded: true, dm: { ok: true, state: 'registered', routing_code: 'D0123', catchup_verified: true } };
  const 셋 = await 자동.실행({ ...f.기본, approvePlan, recordAndRegister: 등록 });
  assert.deepEqual(셋.executed.map(e => [e.status, e.code]), [['done', 'D0123']]);
  assert.deepEqual([등록호출.length, 승인기록], [3, 1]);
  assert.equal(요청행(f).exec_status, 'applied');
  assert.equal(상태읽기(f).items[it.token].status, 'done');
  // 이어 가는 동안에는 텔레그램 답장을 보내지 않고, 끝났을 때 완료 한 통만 보낸다
  const 답 = f.tg.호출.filter(c => c.method === 'sendMessage').slice(답수).map(c => c.body.text);
  assert.equal(답.length, 1); assert.match(답[0], /등록을 마쳤어요/);
});

test('12-14 — 다른 등록 파일(manifest_conflict)이나 등록 전 확인 실패는 바로 사람에게 넘기고 다시 부르지 않는다', async t => {
  for (const dm of [{ ok: false, state: 'needs_reconciliation', reason: 'manifest_conflict' }, { ok: false, state: 'registration_blocked', error: '현재 승인과 일치하는 게시 확인 기록이 필요합니다.' }]) {
    await t.test(dm.reason || dm.state, async t2 => {
      const { f, it } = await 준비승인(t2);
      const 등록호출 = [];
      const 등록 = async (...a) => { 등록호출.push(a); return { recorded: true, dm }; };
      const r = await 자동.실행({ ...f.기본, approvePlan: (...a) => publisher.approvePlan(...a), recordAndRegister: 등록 });
      assert.deepEqual(r.executed.map(e => e.status), ['needs_reconciliation']);
      assert.deepEqual(r.retrying, []);
      assert.equal(JSON.parse(상태읽기(f).items[it.token].result.summary).resumable, false);
      assert.match(f.tg.호출.filter(c => c.method === 'sendMessage').at(-1).body.text, /자동으로 다시 시도하지 않아요/);
      t2.mock.timers.tick(24 * 60 * 60_000);
      const 또 = await 자동.실행({ ...f.기본, approvePlan: (...a) => publisher.approvePlan(...a), recordAndRegister: 등록 });
      assert.deepEqual([또.executed, 또.resumed, 등록호출.length], [[], [], 1]);
      assert.equal(요청행(f).exec_status, 'committing');
    });
  }
});

test('12-14 — 하루(12번) 이어 봐도 끝나지 않으면 사람에게 넘기고 멈춘다', async t => {
  const { f, it } = await 준비승인(t);
  let 등록수 = 0;
  const 등록 = async () => { 등록수++; return { recorded: true, dm: { ok: false, state: 'awaiting_sync' } }; };
  const 옵션 = { ...f.기본, approvePlan: (...a) => publisher.approvePlan(...a), recordAndRegister: 등록 };
  for (let i = 1; i < 12; i++) {
    const r = await 자동.실행(옵션);
    assert.deepEqual(r.retrying.map(x => x.retryCount), [i]);
    t.mock.timers.tick(90 * 60_000);
  }
  const 끝 = await 자동.실행(옵션);
  assert.deepEqual(끝.executed.map(e => e.status), ['needs_reconciliation']);
  assert.deepEqual(JSON.parse(상태읽기(f).items[it.token].result.summary), { resumable: false, attempts: 12 });
  t.mock.timers.tick(24 * 60 * 60_000);
  await 자동.실행(옵션);
  assert.equal(등록수, 12);
});

test('12-14 — 재설계 전에 「대조 필요」로 굳은 편은 요청 장부가 committing이면 한 번 이어받아 ④부터 끝낸다', async t => {
  const { f, it } = await 준비승인(t);
  // 옛 규칙의 마감: ④에서 결과를 몰라 needs_reconciliation(요약 없음), 장부 committing
  const 옛 = await 자동.실행({ ...f.기본, approvePlan: (...a) => publisher.approvePlan(...a),
    recordAndRegister: async () => ({ recorded: true, dm: { ok: false, state: 'retry_later' } }),
    액션: { ...액션, 실행재시도: undefined } });
  assert.deepEqual(옛.executed.map(e => e.status), ['needs_reconciliation']);
  const s = 상태읽기(f); delete s.items[it.token].result.summary; fs.writeFileSync(f.상태, JSON.stringify(s));
  assert.equal(요청행(f).exec_status, 'committing');
  const 호출 = [];
  const r = await 자동.실행({ ...f.기본, approvePlan: () => { throw new Error('승인 기록을 다시 쓰면 안 된다'); }, recordAndRegister: 성공등록(호출) });
  assert.deepEqual(r.resumed.map(x => x.via), ['reconciliation']);
  assert.deepEqual(r.executed.map(e => [e.status, e.code]), [['done', 'D0123']]);
  assert.equal(호출.length, 1);
  assert.equal(요청행(f).exec_status, 'applied');
  const 뒤 = 상태읽기(f).items[it.token];
  assert.equal(뒤.status, 'done'); assert(뒤.resumedAt);
});

test('12-14 — 전제가 덜 갖춰져 외부 쓰기 전에 실패로 닫힌 승인은, 지금 판정이 같은 계획의 준비됨이면 상시 승인일 때 다시 열어 끝낸다(최대 3번)', async t => {
  const f = fixture(t);
  const 원고 = read(f.draft); delete 원고._첫DM.등록; fs.writeFileSync(f.draft, JSON.stringify(원고, null, 2) + '\n');
  await 자동.실행(f.기본); // 버튼 흐름으로 카드만 보낸다
  const it = 결정(f, 'failed'); // ① 검증에서 실패로 닫힌 상태(외부 쓰기 전 — 요청 장부는 open 그대로)
  assert.equal(요청행(f).exec_status, 'open');
  const 상시 = { ...f.env }; delete 상시.SYNK_REELS_DM_STANDING_APPROVAL;
  // 상시 승인이 꺼져 있으면 다시 열지 않는다
  let 등록수 = 0;
  const 꺼짐 = await 자동.실행({ ...f.기본, recordAndRegister: async () => { 등록수++; } });
  assert.deepEqual([꺼짐.reopened, 꺼짐.executed, 등록수], [[], [], 0]);
  // 상한에 닿은 승인은 다시 열지 않는다
  const s = 상태읽기(f); s.items[it.token].reopenCount = 3; fs.writeFileSync(f.상태, JSON.stringify(s));
  const 상한 = await 자동.실행({ ...f.기본, env: 상시, recordAndRegister: async () => { 등록수++; } });
  assert.deepEqual([상한.reopened, 상한.executed, 등록수], [[], [], 0]);
  delete s.items[it.token].reopenCount; fs.writeFileSync(f.상태, JSON.stringify(s));
  // 여러 편을 본 판정은 준비됨이어도, 그 편 하나만 본 판정이 폴더 점유면 다시 열지 않는다(① 재평가에서 또 실패할 승인)
  const 승인요청 = require('../tools/릴스DM승인요청.js');
  const 한편만점유 = { ...승인요청, run: (o) => {
    const r = 승인요청.run({ ...f.승인요청옵션, ...o });
    if (o.write || o.episodes?.length !== 1 || !o.episodes.includes(f.episode) || o.since) return r;
    return { ...r, results: (r.results || []).map(x => ({ ...x, state: 'resource_folder_in_use', reason: '기존 DM 등록본이 있는 폴더입니다.' })) };
  } };
  const 점유 = await 자동.실행({ ...f.기본, env: 상시, 승인요청: 한편만점유, recordAndRegister: async () => { 등록수++; } });
  assert.deepEqual([점유.reopened, 등록수], [[], 0]);
  // 상시 승인이고 지금 판정이 같은 계획의 준비됨이면 다시 열어 같은 회차에 끝낸다
  const 호출 = [];
  const r = await 자동.실행({ ...f.기본, env: 상시, approvePlan: (...a) => publisher.approvePlan(...a), recordAndRegister: 성공등록(호출) });
  assert.deepEqual(r.reopened.map(x => [x.token, x.reopenCount]), [[it.token, 1]]);
  assert.deepEqual(r.executed.map(e => [e.status, e.code]), [['done', 'D0123']]);
  assert.equal(호출.length, 1);
  assert.equal(요청행(f).exec_status, 'applied');
  assert.match(자동.사람글(r), /다시 연 승인 .* — 1번째/);
});

test('12-14 — 한 번 이어받은 편이나 장부가 committing이 아닌 편은 다시 이어받지 않는다', async t => {
  const { f, it } = await 준비승인(t);
  await 자동.실행({ ...f.기본, approvePlan: (...a) => publisher.approvePlan(...a),
    recordAndRegister: async () => ({ recorded: true, dm: { ok: false, state: 'retry_later' } }), 액션: { ...액션, 실행재시도: undefined } });
  const s = 상태읽기(f); delete s.items[it.token].result.summary; s.items[it.token].resumedAt = new Date().toISOString(); fs.writeFileSync(f.상태, JSON.stringify(s));
  let 등록수 = 0;
  const r = await 자동.실행({ ...f.기본, recordAndRegister: async () => { 등록수++; } });
  assert.deepEqual([r.resumed, r.executed, 등록수], [[], [], 0]);
  delete s.items[it.token].resumedAt; fs.writeFileSync(f.상태, JSON.stringify(s));
  const db = new DatabaseSync(f.승인요청옵션.requestFile);
  db.prepare("UPDATE requests SET exec_status='applied' WHERE post=?").run(examples[0].post); db.close();
  const r2 = await 자동.실행({ ...f.기본, recordAndRegister: async () => { 등록수++; } });
  assert.deepEqual([r2.resumed, r2.executed, 등록수], [[], [], 0]);
});

test('거절은 거절클레임 → done_rejected로 정리하고 approvePlan을 부르지 않는다', async t => {
  const f = fixture(t);
  await 자동.실행(f.기본);
  const it = 결정(f, 'rejected');
  let 승인수 = 0, 클레임 = 0;
  const 감싼액션 = { ...액션, 거절클레임: (...a) => { 클레임++; return 액션.거절클레임(...a); } };
  const r = await 자동.실행({ ...f.기본, 액션: 감싼액션, approvePlan: () => { 승인수++; }, recordAndRegister: async () => { throw new Error('부르면 안 됨'); } });
  assert.deepEqual(r.rejected.map(x => x.status), ['done_rejected']);
  assert.deepEqual([승인수, 클레임], [0, 1]);
  assert.equal(상태읽기(f).items[it.token].status, 'done_rejected');
  // 다시 돌아도 같은 계획을 다시 묻지 않는다
  const 또 = await 자동.실행(f.기본);
  assert.deepEqual([또.notices, 또.rejected], [[], []]);
});

test('SYNK_REELS_DM_AUTO=off면 아무것도 하지 않고 0으로 끝난다 · 시험 자리는 명시하지 않은 바깥 단계를 건너뛴다', async t => {
  const f = fixture(t);
  let 불림 = 0;
  const 감싼 = { run: () => { 불림++; return { results: [], awaitingNotice: [], issues: [] }; }, acknowledge: () => { 불림++; } };
  const r = await 자동.실행({ ...f.기본, env: { ...f.env, SYNK_REELS_DM_AUTO: 'off' }, 승인요청: 감싼 });
  assert.equal(r.skipped, 'SYNK_REELS_DM_AUTO=off');
  assert.equal(불림, 0);
  const 출력 = [];
  assert.equal(await 자동.main(['--실행'], { env: { SYNK_REELS_DM_AUTO: 'OFF' }, out: (s) => 출력.push(s) }), 0);
  assert.match(출력[0], /건너뛰어요/);

  // 시험 자리(NODE_TEST_CONTEXT) — Drive · 텔레그램 · 커밋 옵션 없이 돌리면 바깥은 하나도 부르지 않는다
  const { driveFetch: _d, fetchImpl: _f, 장부올리기: _j, ...맨 } = f.기본;
  const 맨r = await 자동.실행(맨);
  assert.deepEqual(맨r.folders.map(x => x.state), ['건너뜀(시험 자리)']);
  assert.equal(f.d.호출.length + f.tg.호출.length + f.올린.length, 0);
  assert.equal(read(f.draft).dm.resource.folder_id, f.옛폴더);
});

// ── 코드 위치와 데이터 저장소 분리(운영 사본 ↔ 공용 작업본) ─────────────────────
// 운영 사본의 코드가 공용 작업본에만 있는 git 밖 영상(최종.mp4) · 기존 .tmp/dm-* 계획을 읽는 상황을 재생한다.
// 데이터 저장소를 코드 위치(publisher.REPO_ROOT) 밖 OS 임시 폴더에 두어, 상대 경로가 코드 위치로 풀리면 실패하게 한다.
test('코드 위치와 다른 데이터 저장소 — 기존 .tmp/dm-* 등록본으로 resource_folder_in_use → 계획 → 승인 → dmPublicationHandoff', async t => {
  const { preparePlan } = require('../tools/lib/릴스DM계획');
  const { inspectEpisode } = require('../tools/lib/릴스DM후보');
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-30T12:00:00+09:00') });
  const repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'reels-dm-data-repo-')));
  const 밖 = fs.mkdtempSync(path.join(os.tmpdir(), 'reels-dm-split-state-'));
  t.after(() => { fs.rmSync(repo, { recursive: true, force: true }); fs.rmSync(밖, { recursive: true, force: true }); });
  const 코드밖 = path.relative(publisher.REPO_ROOT, repo);
  assert(코드밖.startsWith('..') || path.isAbsolute(코드밖), '데이터 저장소는 코드 위치 밖이어야 한다');

  const marketing = path.join(repo, 'docs', '마케팅');
  const copy = (relative) => {
    const file = path.join(marketing, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(path.join(publisher.REPO_ROOT, 'docs', '마케팅', relative), file);
    return file;
  };
  copy('sns-계정.json');
  copy('맞춤도구/prompts/프롬프트.json');
  const 편들 = [
    { episode: 'yuhobuilds_PDF사용량_20261121', post: 'DgNDlDdPz79' },
    { episode: 'yuhobuilds_받아쓰기_20261123', post: 'DgPoYb0zGay' },
  ].map(({ episode, post }) => {
    const publication = path.join(episode, '게시');
    const draft = copy(path.join(publication, ITEM, '원고.json'));
    // 원고에 남은 이전 개별 예약의 등록 흔적(_첫DM)을 지워 이 편이 아직 등록되기 전 시점을 재생한다
    const 원고 = read(draft);
    delete 원고._첫DM;
    fs.writeFileSync(draft, JSON.stringify(원고, null, 2) + '\n');
    const schedule = read(copy(path.join(publication, '준비.json')));
    copy(path.join(publication, '프롬프트_초안.json'));
    const receipt = path.join(marketing, publication, '게시결과.json');
    const receipts = sampleReceipts(episode);
    const instagram = receipts.판[0];
    // git 밖 영상(최종.mp4 등)은 데이터 저장소에만 있다
    const video = path.join(repo, schedule.판.find(row => row.계정 === instagram.계정).파일);
    fs.mkdirSync(path.dirname(video), { recursive: true });
    const bytes = Buffer.from('CI split media: ' + episode);
    fs.writeFileSync(video, bytes);
    instagram.지문 = createHash('sha256').update(bytes).digest('hex');
    fs.writeFileSync(receipt, JSON.stringify(receipts, null, 2) + '\n');
    return { episode, post, draft, receipt, video };
  });
  const [새편, 옛편] = 편들;
  const 옛폴더 = read(새편.draft).dm.resource.folder_id;
  assert.equal(read(옛편.draft).dm.resource.folder_id, 옛폴더, '두 편이 같은 공용 자료 폴더를 쓴다');

  // 기존 개별 예약: .tmp/dm-받아쓰기/계획.json — 승인 · 게시 확인 · 비공개 등록 완료(D0001)
  const registrationRoot = path.join(밖, 'private', 'registration');
  const 옛자리 = path.join(repo, '.tmp', 'dm-받아쓰기');
  fs.mkdirSync(옛자리, { recursive: true });
  const [옛후보] = inspectEpisode(repo, 옛편.episode).candidates;
  assert(옛후보, '기존 편 후보');
  const 옛계획 = preparePlan(repo, 옛자리, 옛후보);
  const 옛항목 = read(옛계획).items[0];
  assert(옛항목.dependencies.every(d => !d.path.startsWith('..')), '계획의 의존 경로는 데이터 저장소 기준이다');
  assert.deepEqual(publisher.verifyDependencies(옛항목, { repoRoot: repo }), []);
  assert(publisher.verifyDependencies(옛항목).length > 0, '코드 위치 기준으로는 찾지 못한다(분리 재현)');
  publisher.approvePlan(옛계획, [ITEM], '기존 개별 예약 승인', { repoRoot: repo });
  publisher.recordInstagramPublication(옛계획, ITEM, 옛후보.url, '기존 게시 확인', { repoRoot: repo });
  const 옛인계 = publisher.dmPublicationHandoff(옛계획, ITEM, { repoRoot: repo });
  assert.throws(() => publisher.dmPublicationHandoff(옛계획, ITEM), /사라짐/);
  const 정렬 = (_, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v;
  const 키 = createHash('sha256').update(JSON.stringify({ itemId: ITEM, planFile: 옛계획 })).digest('hex');
  fs.mkdirSync(registrationRoot, { recursive: true });
  save(path.join(registrationRoot, 키 + '.status.json'), {
    fingerprint: createHash('sha256').update(JSON.stringify(옛인계, 정렬)).digest('hex'), state: 'registered', routing_code: 'D0001' });
  save(path.join(registrationRoot, 키 + '.journal.json'), { stage: 'complete' });

  // 가짜 Drive · 텔레그램 · 격리 액션 state (fixture와 같은 구성)
  const 로컬 = path.join(밖, 'local');
  fs.mkdirSync(path.join(로컬, 'synk'), { recursive: true });
  const 시험설정 = path.join(밖, 'test-telegram.env');
  fs.writeFileSync(시험설정, `TELEGRAM_BOT_TOKEN=${시험토큰}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const env = { ...process.env, SYNK_TELEGRAM_BOT_TOKEN: 시험토큰, SYNK_TELEGRAM_ALLOWED_USERS: String(나), SYNK_TELEGRAM_ENV: 시험설정, LOCALAPPDATA: 로컬 };
  delete env.SYNK_REELS_DM_AUTO;
  delete env.SYNK_TELEGRAM_ACTIONS_ENABLED;
  env.SYNK_REELS_DM_STANDING_APPROVAL = 'off';
  delete env.SYNK_SNS_PUBLISHER_ROOT;
  const registry = path.join(밖, 'drive-storage.json');
  save(registry, { version: 1, installationId: 'test', activeConnectionId: 'c1',
    connections: [{ id: 'c1', email: 메일, folderId: LIB, credentials: { client_id: 'cid', client_secret: 'csecret', refresh_token: 'rtoken' } }] });
  const lib = read(새편.draft).dm.resource.library_root;
  const d = 가짜드라이브();
  const 자료함 = d.files.get(LIB); d.files.delete(LIB); d.files.set(lib, { ...자료함, id: lib });
  for (const f of d.files.values()) f.parents = f.parents.map(p => p === LIB ? lib : p);
  const tg = 가짜텔레그램();
  const 상태 = path.join(밖, 'ta', 'state.json');
  const 승인요청옵션 = {
    requestFile: path.join(밖, 'private', 'requests.sqlite'), registrationRoot,
    bundleRoot: path.join(repo, '.tmp', '릴스DM승인요청'),
  };
  const 기본 = {
    repo, env, write: true, since: '2026-11-01T00:00:00+09:00', episodes: [새편.episode], 승인요청옵션,
    actionStateFile: 상태, fetchImpl: tg.fetchImpl, 대상: `telegram:${나}`,
    driveFetch: d.fetchImpl, registry, bindingFile: path.join(밖, 'private', '폴더배정.json'), ownerEmail: 메일,
    게시결과잠금폴더: path.join(밖, 'locks'),
    운영사본: { 운영사본인가: () => false, 남은장부적기: () => { throw new Error('운영 사본 아님'); } },
    장부올리기: async () => ({ 결과: '올림' }),
  };

  // ① 실제 이력 판독기(historyFor 없음)가 데이터 저장소의 .tmp/dm-* 등록본을 보고 resource_folder_in_use로 판정한다
  const 점검 = 승인요청.run({ ...승인요청옵션, repo, episodes: [새편.episode], since: 기본.since });
  assert.deepEqual(점검.issues, []);
  assert.deepEqual(점검.results.map(r => r.state), ['resource_folder_in_use']);

  // ② 폴더 준비 → 재평가 → 데이터 저장소 기준 계획 → 텔레그램 승인 요청
  const r = await 자동.실행(기본);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.folders.map(x => x.state), ['folder_ready']);
  assert.equal(read(새편.draft).dm.resource.folder_id, 옛폴더, 'GA10 — 원고.json은 그대로');
  assert.notEqual(해석폴더(repo, 새편.episode, 새편.draft), 옛폴더);
  assert.deepEqual(r.notices.map(n => n.state), ['sent']);
  const [요청] = Object.values(read(상태).items).filter(it => it.kind === 'reels-dm');
  const planFile = 요청.meta.planFile;
  assert(planFile.startsWith(path.join(repo, '.tmp', '릴스DM승인요청') + path.sep), planFile);
  const 새항목 = read(planFile).items[0];
  assert.equal(새항목.dependencies.find(x => x.role === 'video').sha256, createHash('sha256').update(fs.readFileSync(새편.video)).digest('hex'));
  assert.deepEqual(publisher.verifyDependencies(새항목, { repoRoot: repo }), []);

  // ③ 승인 → 실제 approvePlan · recordAndRegister(Talk 호출만 가짜) → dmPublicationHandoff까지 데이터 저장소 기준
  결정({ 상태 }, 'approved');
  const 부름 = [];
  const r2 = await 자동.실행({ ...기본, registerOptions: {
    stateRoot: path.join(밖, 'private', 'publications'), talkRoot: path.join(밖, 'talk'), registry,
    invoke: async ({ apply }) => { 부름.push(apply); return { ok: true, state: 'registered', catchup_verified: true, routing_code: 'D0456' }; },
  } });
  assert.deepEqual(r2.issues, []);
  assert.deepEqual(r2.executed.map(e => [e.status, e.code]), [['done', 'D0456']]);
  assert.deepEqual(부름, [true]);
  const 승인된 = read(planFile).items[0];
  assert.equal(승인된.approval.version, 2);
  const 인계 = publisher.dmPublicationHandoff(planFile, ITEM, { repoRoot: repo });
  assert.equal(인계.post_url, `https://www.instagram.com/p/${새편.post}/`);
  assert.equal(인계.publication_hash, 승인된.approval.publicationHash);
  assert.throws(() => publisher.dmPublicationHandoff(planFile, ITEM), /사라짐/, '코드 위치 기준이면 같은 계획을 못 읽는다(분리 재현)');
  assert.equal(read(새편.receipt).판.find(row => row.계정 === 'yuhobuilds-instagram').후속.filter(x => /D0456/.test(x)).length, 1);
});

test('--저장소 옵션과 운영 사본 자동 선택 — 운영 사본은 repo를 그대로 두고 git 밖 파일만 공용 작업본에서 읽는다(GB1)', async t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'reels-dm-repo-opt-'));
  const 밖 = fs.mkdtempSync(path.join(os.tmpdir(), 'reels-dm-repo-opt-state-'));
  t.after(() => { fs.rmSync(repo, { recursive: true, force: true }); fs.rmSync(밖, { recursive: true, force: true }); });
  assert.throws(() => 자동.인자(['--저장소', repo]), /docs\/마케팅/);
  fs.mkdirSync(path.join(repo, 'docs', '마케팅'), { recursive: true });
  assert.equal(자동.인자(['--실행', '--저장소', repo]).repo, path.resolve(repo));
  assert.throws(() => 자동.인자(['--저장소', repo, '--저장소', repo]), /한 번만/);
  assert.equal('repo' in 자동.인자(['--실행']), false);
  assert.equal(자동.인자(['--실행', '--실행최대', '1']).실행최대, 1);
  assert.throws(() => 자동.인자(['--실행', '--실행최대', '9']), /1~5/);

  const { 공용작업본 } = require('../tools/lib/공용작업본');
  const 뿌리 = path.resolve(__dirname, '..');
  const 공용 = path.resolve(공용작업본(뿌리));
  const 운영 = { 운영사본인가: (폴더) => path.resolve(폴더) === 뿌리 };
  const 맨env = { ...process.env }; delete 맨env.SYNK_SNS_MEDIA_FALLBACK_ROOT;
  // 운영 사본: repo는 운영 사본(뿌리) 그대로, 보조 저장소는 공용 작업본(같으면 null)
  assert.deepEqual(자동.저장소고르기({ 운영사본: 운영 }, 맨env), { repo: 뿌리, mediaFallbackRoot: 공용 === 뿌리 ? null : 공용, 기본저장소: true });
  // 운영 사본이 아니면 보조 저장소 없음 · 환경변수로 지정하면 그것 · 코드 위치가 고정 공용 작업본 자리면 기본 저장소(GA9)
  const 여기가공용 = { 고정공용경로: 뿌리 };
  assert.deepEqual(자동.저장소고르기({ 운영사본: { 운영사본인가: () => false }, ...여기가공용 }, 맨env), { repo: 뿌리, mediaFallbackRoot: null, 기본저장소: true });
  assert.equal(자동.저장소고르기({ 운영사본: { 운영사본인가: () => false } }, { ...맨env, SYNK_SNS_MEDIA_FALLBACK_ROOT: repo }).mediaFallbackRoot, path.resolve(repo));
  // --저장소: 그 폴더 · 보조 저장소는 격리(null) · 운영 사본도 공용 작업본도 아니면 별도 저장소로 표시
  assert.deepEqual(자동.저장소고르기({ repo, 운영사본: 운영, ...여기가공용 }, { ...맨env, SYNK_SNS_MEDIA_FALLBACK_ROOT: 뿌리 }),
    { repo: path.resolve(repo), mediaFallbackRoot: null, 기본저장소: false });
  assert.equal(자동.저장소고르기({ repo: 뿌리, 운영사본: 운영 }, 맨env).기본저장소, true);
  assert.equal(자동.저장소고르기({ repo: 뿌리, 운영사본: { 운영사본인가: () => false }, ...여기가공용 }, 맨env).기본저장소, true);
  // GB2 — 임시 폴더 밖 개발 워크트리(코드 위치가 운영 사본도 공용 작업본도 아님)는 기본 저장소가 아니다
  fs.mkdirSync(path.join(밖, 'shared-main'));
  const 다른공용 = { 고정공용경로: path.join(밖, 'shared-main') };
  assert.equal(자동.저장소고르기({ 운영사본: { 운영사본인가: () => false }, ...다른공용 }, 맨env).기본저장소, false);
  assert.equal(자동.저장소고르기({ repo: 뿌리, 운영사본: { 운영사본인가: () => false }, ...다른공용 }, 맨env).기본저장소, false);
  assert.equal(자동.저장소고르기({ repo: path.join(밖, 'shared-main'), 운영사본: { 운영사본인가: () => false }, ...다른공용 }, 맨env).기본저장소, true);
  // GA9 — 공용작업본() 추정이 무엇을 돌려주든 기본 저장소 판정에 쓰지 않는다. 고정 자리가 없으면(실경로 해석 실패) 기본 저장소가 아니다
  assert.equal(자동.저장소고르기({ 운영사본: { 운영사본인가: () => false }, 공용작업본: () => 뿌리, 고정공용경로: path.join(밖, '없는자리') }, 맨env).기본저장소, false);
  assert.equal(자동.고정공용경로(), path.join(os.homedir(), 'Documents', 'SYNK-appsscript'));

  // 실제 실행도 고른 repo · 보조 저장소를 승인요청.run에 넘긴다
  let 본 = [];
  const 감싼 = { run: (o) => { 본.push([path.resolve(o.repo), o.mediaFallbackRoot]); return { results: [], awaitingNotice: [], issues: [] }; }, acknowledge: () => {} };
  const 액션빈 = { ...액션, 승인목록: () => [], 거절목록: () => [], 실행목록: () => [] };
  const 격리 = { actionStateFile: path.join(밖, 'ta', 'state.json'), 승인요청옵션: { requestFile: path.join(밖, 'requests.sqlite') } };
  const 공통 = { write: false, since: '2026-11-01T00:00:00+09:00', 승인요청: 감싼, 액션: 액션빈, 커밋안함: true, env: { ...맨env, SYNK_REELS_DM_AUTO: '' }, ...격리 };
  await 자동.실행({ ...공통, 운영사본: 운영 });
  assert.deepEqual(본[0], [뿌리, 공용 === 뿌리 ? null : 공용]);
  본 = [];
  await 자동.실행({ ...공통, repo, 운영사본: { 운영사본인가: () => true } });
  assert.deepEqual(본[0], [path.resolve(repo), null]);
});

test('GB3 · CB7 — 시험 자리 · 별도 저장소에서 액션 state나 요청 장부를 따로 주지 않으면 운영 기본 경로를 건드리지 않고 코드 2로 거절한다', async t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'reels-dm-isolation-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  fs.mkdirSync(path.join(repo, 'docs', '마케팅'), { recursive: true });
  let 불림 = 0;
  const 감싼 = { run: () => { 불림++; return { results: [], awaitingNotice: [], issues: [] }; }, acknowledge: () => { 불림++; } };
  const 액션감시 = new Proxy({}, { get: () => () => { 불림++; return []; } });
  const env = { ...process.env }; delete env.SYNK_REELS_DM_AUTO;
  for (const 빠짐 of [{ actionStateFile: path.join(repo, 's.json') }, { 승인요청옵션: { requestFile: path.join(repo, 'r.sqlite') } }, {}]) {
    const r = await 자동.실행({ repo, write: true, env, since: '2026-11-01T00:00:00+09:00', 승인요청: 감싼, 액션: 액션감시, ...빠짐 });
    assert.equal(r.refused, 'isolation_required');
    assert.equal(r.issues.length, 1);
  }
  assert.equal(불림, 0);
  const 출력 = [];
  assert.equal(await 자동.main(['--실행', '--저장소', repo], { env, out: (s) => 출력.push(s) }), 2);
  assert.match(출력[0], /시작하지 않았어요/);
});

// ── 12-06 공식 교차 검수(GPT 6.2 + Claude Fable 5.2) 지적 회귀 ───────────────────

test('GA2 — Drive 연결은 activeConnectionId가 아니라 자료함 소유 계정 이메일로 정확히 하나를 고른다', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reels-dm-registry-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'drive-storage.json');
  const 연결 = (id, email, secret = 'x') => ({ id, email, credentials: { client_id: `cid-${id}`, client_secret: secret, refresh_token: `rt-${id}` } });
  save(file, { version: 1, activeConnectionId: 'm', connections: [연결('m', 'messenger@example.invalid'), 연결('o', 'Owner@Example.invalid')] });
  assert.equal(폴더준비.연결읽기(file, { ownerEmail: 메일 }).credentials.refresh_token, 'rt-o');
  // 기본 소유 계정(unmet23)의 연결이 없으면 메신저 계정으로 넘어가지 않는다
  assert.equal(폴더준비.기본소유계정, 'unmet23@gmail.com');
  assert.throws(() => 폴더준비.연결읽기(file), e => e.code === 'drive_connection_missing');
  save(file, { version: 1, connections: [연결('a', 메일), 연결('b', 메일)] });
  assert.throws(() => 폴더준비.연결읽기(file, { ownerEmail: 메일 }), e => e.code === 'drive_connection_ambiguous');
  save(file, { version: 1, connections: [연결('a', 메일, '')] });
  assert.throws(() => 폴더준비.연결읽기(file, { ownerEmail: 메일 }), e => e.code === 'drive_connection_missing');
});

test('12-14 — 폴더 준비만 Drive 전체 권한 열쇠 파일을 쓰고, 없으면 메신저 연결로 돌아간다 · registry만 준 호출은 기본 열쇠를 보지 않는다', async t => {
  const 판 = 드라이브판(t);
  const 열쇠 = path.join(판.dir, 'drive-oauth.json');
  // 열쇠 파일이 없으면 메신저 연결(자료함 소유 계정의 c1)을 쓴다
  assert.equal(폴더준비.폴더열쇠읽기(열쇠, { ownerEmail: 메일 }), null);
  assert.equal(폴더준비.폴더연결고르기({ registry: 판.registry, folderKeyFile: 열쇠, ownerEmail: 메일 }).credentials.client_id, 'cid');
  // 열쇠 파일이 있으면 그것이 이긴다 — 계정은 자료함 소유 계정으로 두고 Drive의 about 대조(소유자확인)로 지킨다
  save(열쇠, { client_id: 'full-cid', client_secret: 'full-secret', refresh_token: 'full-rt', scopes: ['https://www.googleapis.com/auth/drive'] });
  const 고른 = 폴더준비.폴더연결고르기({ registry: 판.registry, folderKeyFile: 열쇠, ownerEmail: 'Owner@Example.invalid' });
  assert.deepEqual(고른, { email: 'owner@example.invalid', credentials: { client_id: 'full-cid', client_secret: 'full-secret', refresh_token: 'full-rt' } });
  // clasp 모양(tokens.default)도 읽는다
  save(열쇠, { tokens: { default: { client_id: 'c2', client_secret: 's2', refresh_token: 'r2' } } });
  assert.equal(폴더준비.폴더열쇠읽기(열쇠, { ownerEmail: 메일 }).credentials.refresh_token, 'r2');
  // registry만 준 호출은 이 PC의 기본 열쇠 자리를 보지 않는다(시험에 실제 열쇠가 끼어들지 않게)
  assert.equal(폴더준비.폴더연결고르기({ registry: 판.registry, ownerEmail: 메일 }).credentials.client_id, 'cid');
  assert.match(폴더준비.기본폴더열쇠파일({}), /\.synk-drive-unmet23[\\/]drive-oauth\.json$/);
  assert.equal(폴더준비.기본폴더열쇠파일({ SYNK_REELS_DM_FOLDER_OAUTH: 'X:/k.json' }), 'X:/k.json');
  // 깨졌거나 값이 빠진 열쇠는 메신저 연결로 조용히 넘어가지 않고 멈춘다
  fs.writeFileSync(열쇠, '{깨짐');
  assert.throws(() => 폴더준비.폴더연결고르기({ registry: 판.registry, folderKeyFile: 열쇠, ownerEmail: 메일 }), e => e.code === 'drive_registry_invalid');
  save(열쇠, { client_id: 'a', client_secret: '', refresh_token: 'b' });
  assert.throws(() => 폴더준비.폴더열쇠읽기(열쇠, { ownerEmail: 메일 }), e => e.code === 'drive_connection_missing');
  // 실제 확보에서도 토큰 요청에 열쇠 파일의 값이 실린다
  save(열쇠, { client_id: 'full-cid', client_secret: 'full-secret', refresh_token: 'full-rt' });
  const r = await 확보(판, { folderKeyFile: 열쇠 });
  assert.equal(r.ok, true);
  const 토큰요청 = 판.d.호출.find(c => c.url.includes('oauth2.googleapis.com'));
  assert.equal(new URLSearchParams(토큰요청.body).get('client_id'), 'full-cid');
});

test('GA3 — 02_배포본이 공유돼 있거나 전용 폴더가 비공개가 아니면(만든 직후 재확인 포함) 멈춘다', async t => {
  const 공유배포 = 드라이브판(t, { 배포공유: true });
  await assert.rejects(확보(공유배포), e => e.code === 'deploy_root_shared');
  assert.equal(공유배포.d.만든수(), 0);
  assert.equal(fs.existsSync(공유배포.bindingFile), false);

  // 생성 응답은 비공개처럼 보여도 다시 읽으면 상속 공유가 보인다 → 장부에 적지 않고 멈춘다
  const 상속 = 드라이브판(t, { 만든뒤공유: true });
  await assert.rejects(확보(상속), e => e.code === 'folder_not_private');
  assert.equal(상속.d.만든수(), 1);
  assert.equal(fs.existsSync(상속.bindingFile), false);
  const 다시읽음 = 상속.d.호출.filter(c => c.method === 'GET' && /\/drive\/v3\/files\/NEWFOLDER_/.test(new URL(c.url).pathname));
  assert.equal(다시읽음.length, 1);
  assert.match(decodeURIComponent(다시읽음[0].url), /shared,permissions\(id,type,role,emailAddress\)/);

  // 같은 이름의 기존 폴더가 다른 사람에게 공유돼 있으면 재사용하지 않는다
  const 남공유 = 드라이브판(t);
  남공유.d.넣기({ id: 'EXISTING_0000001', name: `${EP}__${ITEM}`, mimeType: FOLDER, parents: [남공유.d.배포들[0]], shared: true,
    permissions: [{ id: 'o', type: 'user', role: 'owner', emailAddress: 메일 }, { id: 'w', type: 'user', role: 'writer', emailAddress: 'x@example.invalid' }] });
  await assert.rejects(확보(남공유), e => e.code === 'folder_not_private');
  // 권한 목록을 받지 못한 폴더도 비공개로 보지 않는다
  assert.equal(폴더준비.비공개인가({ ownedByMe: true, shared: false }, 메일), false);
  assert.equal(폴더준비.비공개인가({ ownedByMe: true, shared: false, permissions: [{ type: 'user', role: 'owner', emailAddress: 메일 }] }, 메일), true);
});

test('GA5 — 장부의 기존 배정을 다시 쓸 때도 02_배포본을 Drive에서 다시 확인한다(공유되면 멈춤 · 휴지통이면 재사용 안 함)', async t => {
  const 판 = 드라이브판(t);
  const 처음 = await 확보(판);
  const 배포 = 판.d.files.get(판.d.배포들[0]);
  Object.assign(배포, { shared: true, permissions: [...배포.permissions, { id: 'any', type: 'anyone', role: 'reader' }] });
  await assert.rejects(확보(판), e => e.code === 'deploy_root_shared');
  Object.assign(배포, { shared: false, permissions: [{ id: 'owner-perm', type: 'user', role: 'owner', emailAddress: 메일 }], trashed: true });
  await assert.rejects(확보(판), e => e.code === 'deploy_root_missing');
  assert.equal(판.d.만든수(), 1);
  // 자료함 밖으로 옮겨진 02_배포본도 재사용하지 않는다
  Object.assign(배포, { trashed: false, parents: ['ELSEWHERE_000001'] });
  await assert.rejects(확보(판), e => e.code === 'deploy_root_missing');
  Object.assign(배포, { parents: [LIB] });
  assert.deepEqual([(await 확보(판)).folderId, 판.d.만든수()], [처음.folderId, 1]);
});

test('GA8 · CA1 — Drive 목록이 20쪽을 넘어도 끝나지 않으면 불완전 목록으로 판단하지 않고 멈춘다', async t => {
  const 판 = 드라이브판(t, { 끝없는쪽: true });
  await assert.rejects(확보(판), e => e.code === 'drive_list_truncated');
  assert.equal(판.d.만든수(), 0);
  assert.equal(판.d.호출.filter(c => new URL(c.url).pathname === '/drive/v3/files' && c.method === 'GET').length, 20);
});

function 원고판(t) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'reels-dm-draft2-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const episode = 'yuhobuilds_PDF사용량_20261121';
  const file = path.join(repo, 'docs/마케팅', episode, '게시', ITEM, '원고.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.copyFileSync(path.join(publisher.REPO_ROOT, 'docs/마케팅', episode, '게시', ITEM, '원고.json'), file);
  const 자료 = read(file).dm.resource;
  return { repo, episode, file, 기대: { expectedLibraryRoot: 자료.library_root, expectedPreviousFolderId: 자료.folder_id } };
}

test('GA1 — Drive 파일 자료(kind drive · file_id)는 폴더 ID만 바꾸지 않고 drive_file_resource_unsupported로 멈춘다', async t => {
  const { repo, episode, file, 기대 } = 원고판(t);
  for (const 바꿈 of [{ kind: 'drive', file_id: 'FILEID_000000001' }, { file_id: 'FILEID_000000001' }]) {
    const 원고 = read(file);
    const 앞 = structuredClone(원고);
    Object.assign(원고.dm.resource, 바꿈);
    fs.writeFileSync(file, JSON.stringify(원고, null, 2) + '\n');
    const 글 = fs.readFileSync(file, 'utf8');
    assert.throws(() => 폴더준비.원고폴더갱신({ repo, episode, itemId: ITEM, folderId: 'NEWFOLDER_000001', ...기대 }), e => e.code === 'drive_file_resource_unsupported');
    assert.equal(fs.readFileSync(file, 'utf8'), 글);
    fs.writeFileSync(file, JSON.stringify(앞, null, 2) + '\n');
  }

  // 자동 연결 폴더 준비 단계도 Drive를 부르기 전에 멈춘다
  const f = fixture(t);
  const 원고 = read(f.draft);
  Object.assign(원고.dm.resource, { kind: 'drive', file_id: 'FILEID_000000001' });
  fs.writeFileSync(f.draft, JSON.stringify(원고, null, 2) + '\n');
  const 막힘 = { results: [{ state: 'resource_folder_in_use', episode: f.episode, itemId: ITEM, postId: examples[0].post }], awaitingNotice: [], issues: [] };
  const 감싼 = { run: (o) => (o.write ? { results: [], awaitingNotice: [], issues: [] } : 막힘), acknowledge: () => {} };
  const r = await 자동.실행({ ...f.기본, 승인요청: 감싼 });
  assert.deepEqual(r.folders.map(x => [x.state, x.code]), [['folder_failed', 'drive_file_resource_unsupported']]);
  assert.equal(f.d.호출.length, 0);
  assert.match(r.issues[0].reason, /drive_file_resource_unsupported/);
});

test('GA6 · CA2 — 편 폴더나 게시 폴더가 링크면 원고를 고치지 않는다(다른 편으로 돌려진 경우 포함)', t => {
  const { repo, episode, file, 기대 } = 원고판(t);
  const 마케팅 = path.join(repo, 'docs/마케팅');
  const 링크종류 = process.platform === 'win32' ? 'junction' : 'dir';
  // ① 편 폴더 자체가 다른 편 폴더를 가리키는 링크
  const 진짜 = path.join(마케팅, 'yuhobuilds_진짜편_20261121');
  fs.renameSync(path.join(마케팅, episode), 진짜);
  fs.symlinkSync(진짜, path.join(마케팅, episode), 링크종류);
  assert.throws(() => 폴더준비.원고폴더갱신({ repo, episode, itemId: ITEM, folderId: 'NEWFOLDER_000001', ...기대 }), e => e.code === 'draft_symlink');
  fs.unlinkSync(path.join(마케팅, episode));
  // ② 게시 폴더가 같은 저장소 안 다른 편의 게시 폴더를 가리키는 링크
  fs.mkdirSync(path.join(마케팅, episode));
  fs.symlinkSync(path.join(진짜, '게시'), path.join(마케팅, episode, '게시'), 링크종류);
  assert.throws(() => 폴더준비.원고폴더갱신({ repo, episode, itemId: ITEM, folderId: 'NEWFOLDER_000001', ...기대 }), e => e.code === 'draft_symlink');
  assert.equal(read(path.join(진짜, '게시', ITEM, '원고.json')).dm.resource.folder_id, 기대.expectedPreviousFolderId);
  assert(!fs.existsSync(file) || fs.lstatSync(path.join(마케팅, episode, '게시')).isSymbolicLink());
});

test('GA7 · GB5 — 폴더를 준비하는 동안 원고의 자료함 · 자료 폴더가 바뀌면 덮어쓰지 않는다', async t => {
  const { repo, episode, file, 기대 } = 원고판(t);
  const 바꾸기 = (칸, 값) => { const 원고 = read(file); 원고.dm.resource[칸] = 값; fs.writeFileSync(file, JSON.stringify(원고, null, 2) + '\n'); };
  바꾸기('folder_id', 'SOMEONEELSE_00001');
  assert.throws(() => 폴더준비.원고폴더갱신({ repo, episode, itemId: ITEM, folderId: 'NEWFOLDER_000001', ...기대 }), e => e.code === 'draft_changed_during_prepare');
  assert.equal(read(file).dm.resource.folder_id, 'SOMEONEELSE_00001');
  바꾸기('folder_id', 기대.expectedPreviousFolderId);
  바꾸기('library_root', 'OTHERLIBRARY_0001');
  assert.throws(() => 폴더준비.원고폴더갱신({ repo, episode, itemId: ITEM, folderId: 'NEWFOLDER_000001', ...기대 }), e => e.code === 'draft_changed_during_prepare');
  assert.equal(read(file).dm.resource.folder_id, 기대.expectedPreviousFolderId);

  // 자동 연결 흐름 — Drive 준비 중에 다른 손이 원고를 고치면 folder_failed로 남고 원고는 그 값 그대로
  const f = fixture(t);
  const 끼어듦 = { ...폴더준비, 전용폴더확보: async (o) => {
    const r = await 폴더준비.전용폴더확보(o);
    const 원고 = read(f.draft); 원고.dm.resource.folder_id = 'HANDEDIT_0000001'; fs.writeFileSync(f.draft, JSON.stringify(원고, null, 2) + '\n');
    return r;
  } };
  const r = await 자동.실행({ ...f.기본, 폴더준비: 끼어듦 });
  assert.deepEqual(r.folders.map(x => [x.state, x.code]), [['folder_failed', 'draft_changed_during_prepare']]);
  assert.equal(read(f.draft).dm.resource.folder_id, 'HANDEDIT_0000001');
  assert.equal(f.올린.length, 0);
  assert(r.issues.some(i => i.단계 === '폴더 준비' && /draft_changed_during_prepare/.test(i.reason)));
});

// GB1 · CB6 — 운영 사본(repo)에는 ③단계가 방금 적은 새 게시결과.json · 원고.json(git 추적)만, 공용 작업본(보조)에는 옛 게시결과.json과
// git 밖 최종.mp4 · .tmp/dm-* 과거 등록본이 있는 실환경을 재현한다. ④단계가 새 게시를 바로 잡아 Talk 인계까지 가야 한다.
test('GB1 — 운영 사본의 새 게시결과를 즉시 잡고, 영상 · 과거 등록본만 공용 작업본에서 읽어 폴더 준비 → 계획 → 승인 → dmPublicationHandoff', async t => {
  const { preparePlan } = require('../tools/lib/릴스DM계획');
  const { inspectEpisode } = require('../tools/lib/릴스DM후보');
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-30T12:00:00+09:00') });
  const 운영 = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'reels-dm-ops-copy-')));
  const 공용 = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'reels-dm-shared-copy-')));
  const 밖 = fs.mkdtempSync(path.join(os.tmpdir(), 'reels-dm-gb1-state-'));
  t.after(() => { for (const d of [운영, 공용, 밖]) fs.rmSync(d, { recursive: true, force: true }); });

  const copy = (root, relative) => {
    const file = path.join(root, 'docs', '마케팅', relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(path.join(publisher.REPO_ROOT, 'docs', '마케팅', relative), file);
    return file;
  };
  for (const root of [운영, 공용]) { copy(root, 'sns-계정.json'); copy(root, '맞춤도구/prompts/프롬프트.json'); }
  const 편 = (episode, post, { 공용게시됨 }) => {
    const publication = path.join(episode, '게시');
    const 만들기 = (root, 게시됨) => {
      const draft = copy(root, path.join(publication, ITEM, '원고.json'));
      const 원고 = read(draft); delete 원고._첫DM; fs.writeFileSync(draft, JSON.stringify(원고, null, 2) + '\n');
      copy(root, path.join(publication, '준비.json'));
      copy(root, path.join(publication, '프롬프트_초안.json'));
      const receipt = path.join(root, 'docs', '마케팅', publication, '게시결과.json');
      const receipts = sampleReceipts(episode);
      const row = receipts.판[0];
      row.지문 = createHash('sha256').update(Buffer.from('GB1 media: ' + episode)).digest('hex');
      if (!게시됨) { row.상태 = '예약됨'; delete row.게시관측시각; }
      fs.writeFileSync(receipt, JSON.stringify(receipts, null, 2) + '\n');
      return { draft, receipt };
    };
    const 운영쪽 = 만들기(운영, true);
    const 공용쪽 = 만들기(공용, 공용게시됨);
    // git 밖 영상(최종.mp4)은 공용 작업본에만 있다
    const schedule = read(path.join(공용, 'docs', '마케팅', publication, '준비.json'));
    const video = path.join(공용, schedule.판.find(x => x.계정 === 'yuhobuilds-instagram').파일);
    fs.writeFileSync(video, Buffer.from('GB1 media: ' + episode));
    assert.equal(fs.existsSync(path.join(운영, path.relative(공용, video))), false);
    return { episode, post, 운영쪽, 공용쪽, video };
  };
  const 새편 = 편('yuhobuilds_PDF사용량_20261121', 'DgNDlDdPz79', { 공용게시됨: false });
  const 옛편 = 편('yuhobuilds_받아쓰기_20261123', 'DgPoYb0zGay', { 공용게시됨: true });

  // 공용 작업본의 과거 개별 예약 .tmp/dm-받아쓰기 — 승인 · 게시 확인 · 비공개 등록 완료(D0001)
  const registrationRoot = path.join(밖, 'private', 'registration');
  const 옛자리 = path.join(공용, '.tmp', 'dm-받아쓰기');
  fs.mkdirSync(옛자리, { recursive: true });
  const [옛후보] = inspectEpisode(공용, 옛편.episode, { mediaFallbackRoot: null }).candidates;
  const 옛계획 = preparePlan(공용, 옛자리, 옛후보, { mediaFallbackRoot: null });
  publisher.approvePlan(옛계획, [ITEM], '기존 개별 예약 승인', { repoRoot: 공용, mediaFallbackRoot: null });
  publisher.recordInstagramPublication(옛계획, ITEM, 옛후보.url, '기존 게시 확인', { repoRoot: 공용, mediaFallbackRoot: null });
  const 옛인계 = publisher.dmPublicationHandoff(옛계획, ITEM, { repoRoot: 공용, mediaFallbackRoot: null });
  const 정렬 = (_, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v;
  const 키 = createHash('sha256').update(JSON.stringify({ itemId: ITEM, planFile: 옛계획 })).digest('hex');
  fs.mkdirSync(registrationRoot, { recursive: true });
  save(path.join(registrationRoot, 키 + '.status.json'), {
    fingerprint: createHash('sha256').update(JSON.stringify(옛인계, 정렬)).digest('hex'), state: 'registered', routing_code: 'D0001' });
  save(path.join(registrationRoot, 키 + '.journal.json'), { stage: 'complete' });
  // GA1 · GB3 — 공용 작업본의 과거 계획은 그 저장소(공용) 기준으로만 확인한다. 운영 사본 기준이면 git 추적 원고(metadata)를 보조 저장소에서
  // 끌어오지 않으므로 사라짐으로 막힌다
  assert.throws(() => publisher.dmPublicationHandoff(옛계획, ITEM, { repoRoot: 운영, mediaFallbackRoot: 공용 }), /사라짐/);
  assert.throws(() => publisher.dmPublicationHandoff(옛계획, ITEM, { repoRoot: 운영, mediaFallbackRoot: null }), /사라짐/);
  // GB3 — 운영 사본의 계정 설정이 과거 계획과 달라도(예: 편집기 주소 추가) 과거 계획은 그 저장소의 계정 설정으로 검증해 그대로 등록 완료다
  const 운영계정 = path.join(운영, 'docs', '마케팅', 'sns-계정.json');
  const 운영계정판 = read(운영계정);
  운영계정판.accounts['yuhobuilds-instagram'].editorUrl = 'https://example.invalid/editor';
  fs.writeFileSync(운영계정, JSON.stringify(운영계정판, null, 2) + '\n');
  // 같은 과거 계획이 요청 장부(knownPlans)와 공용 작업본 .tmp 훑기 양쪽에서 잡혀도 한 번만 센다(중복 제거) → 그대로 등록 완료
  const { readHistory } = require('../tools/lib/릴스DM등록이력');
  const [옛후보운영] = inspectEpisode(운영, 옛편.episode, { mediaFallbackRoot: 공용 }).candidates;
  assert(옛후보운영, '운영 사본 원고 + 공용 작업본 영상으로 옛 편 후보를 만든다');
  assert.equal(옛후보운영.videoFile, fs.realpathSync(옛편.video));
  for (const known of [[], [옛계획]]) {
    const 판정 = readHistory(운영, registrationRoot, known, { mediaFallbackRoot: 공용 })(옛후보운영);
    assert.deepEqual([판정.state, 판정.code], ['registered', 'D0001'], JSON.stringify(판정));
  }

  const 승인요청옵션 = { requestFile: path.join(밖, 'private', 'requests.sqlite'), registrationRoot, bundleRoot: path.join(운영, '.tmp', '릴스DM승인요청') };
  const 점검 = (repo, mediaFallbackRoot) => 승인요청.run({ ...승인요청옵션, repo, mediaFallbackRoot, episodes: [새편.episode], since: '2026-11-01T00:00:00+09:00' });
  // 이전 보완(공용 작업본을 repo로)은 ③단계가 운영 사본에 방금 적은 게시를 보지 못했다
  assert.deepEqual(점검(공용, null).results, []);
  // 보조 저장소 없이 운영 사본만 보면 영상 · 과거 등록본이 없어 자료 폴더 충돌을 모른다
  assert.notDeepEqual(점검(운영, null).results.map(r => r.state), ['resource_folder_in_use']);
  // 운영 사본 + 공용 작업본 보조 — 새 게시를 즉시 잡고 과거 등록본과의 폴더 충돌을 본다
  const 첫 = 점검(운영, 공용);
  assert.deepEqual(첫.issues, []);
  assert.deepEqual(첫.results.map(r => r.state), ['resource_folder_in_use']);

  // 가짜 Drive · 텔레그램 · 격리 액션 state
  const 로컬 = path.join(밖, 'local');
  fs.mkdirSync(path.join(로컬, 'synk'), { recursive: true });
  const 시험설정 = path.join(밖, 'test-telegram.env');
  fs.writeFileSync(시험설정, `TELEGRAM_BOT_TOKEN=${시험토큰}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const env = { ...process.env, SYNK_TELEGRAM_BOT_TOKEN: 시험토큰, SYNK_TELEGRAM_ALLOWED_USERS: String(나), SYNK_TELEGRAM_ENV: 시험설정, LOCALAPPDATA: 로컬 };
  for (const k of ['SYNK_REELS_DM_AUTO', 'SYNK_TELEGRAM_ACTIONS_ENABLED', 'SYNK_SNS_PUBLISHER_ROOT', 'SYNK_SNS_MEDIA_FALLBACK_ROOT']) delete env[k];
  env.SYNK_REELS_DM_STANDING_APPROVAL = 'off';
  const registry = path.join(밖, 'drive-storage.json');
  save(registry, { version: 1, connections: [{ id: 'c1', email: 메일, credentials: { client_id: 'cid', client_secret: 'csecret', refresh_token: 'rtoken' } }] });
  const lib = read(새편.운영쪽.draft).dm.resource.library_root;
  const d = 가짜드라이브();
  const 자료함 = d.files.get(LIB); d.files.delete(LIB); d.files.set(lib, { ...자료함, id: lib });
  for (const x of d.files.values()) x.parents = x.parents.map(p => p === LIB ? lib : p);
  const tg = 가짜텔레그램();
  const 상태 = path.join(밖, 'ta', 'state.json');
  const 올린 = [], 남은 = [];
  const 기본 = {
    repo: 운영, mediaFallbackRoot: 공용, env, write: true, since: '2026-11-01T00:00:00+09:00', episodes: [새편.episode], 승인요청옵션,
    actionStateFile: 상태, fetchImpl: tg.fetchImpl, 대상: `telegram:${나}`, driveFetch: d.fetchImpl, registry, ownerEmail: 메일,
    bindingFile: path.join(밖, 'private', '폴더배정.json'), 게시결과잠금폴더: path.join(밖, 'locks'),
    운영사본: { 운영사본인가: (p) => path.resolve(p) === 운영, 남은장부적기: (경로들, 결과) => { 남은.push({ 경로들, 결과 }); } },
    장부올리기: async (경로들) => { 올린.push(경로들); return { 결과: '올림' }; },
  };
  const 공용원고글 = fs.readFileSync(새편.공용쪽.draft, 'utf8');
  const 공용결과글 = fs.readFileSync(새편.공용쪽.receipt, 'utf8');

  // ① 폴더 준비(운영 사본 원고만 갱신 · 남은장부로 올리기) → 계획(운영 사본 .tmp, 영상은 공용에서 복사) → 승인 요청
  const r = await 자동.실행(기본);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.folders.map(x => x.state), ['folder_ready']);
  assert.notEqual(해석폴더(운영, 새편.episode, 새편.운영쪽.draft), read(새편.공용쪽.draft).dm.resource.folder_id);
  assert.equal(read(새편.운영쪽.draft).dm.resource.folder_id, read(새편.공용쪽.draft).dm.resource.folder_id, 'GA10 — 운영 사본 원고.json도 그대로');
  assert.equal(fs.readFileSync(새편.공용쪽.draft, 'utf8'), 공용원고글, '공용 작업본 원고는 읽기 전용');
  assert.equal(fs.existsSync(곁파일(새편.공용쪽.draft)), false, '공용 작업본에는 곁 파일도 쓰지 않는다');
  assert.deepEqual(남은.map(x => x.경로들), [[`docs/마케팅/${새편.episode}/게시/${ITEM}/dm-폴더.json`]]);
  assert.deepEqual(올린, []);
  assert.deepEqual(r.notices.map(n => n.state), ['sent']);
  const [요청] = Object.values(read(상태).items).filter(it => it.kind === 'reels-dm');
  const planFile = 요청.meta.planFile;
  assert(planFile.startsWith(path.join(운영, '.tmp', '릴스DM승인요청') + path.sep), planFile);
  const 새항목 = read(planFile).items[0];
  assert.equal(새항목.dependencies.find(x => x.role === 'video').sha256, createHash('sha256').update(fs.readFileSync(새편.video)).digest('hex'));
  assert(새항목.dependencies.every(x => !x.path.startsWith('..')));

  // ② 승인 → 재평가 · approvePlan · recordAndRegister(Talk만 가짜) → dmPublicationHandoff → 운영 사본 게시결과 후속 기록
  결정({ 상태 }, 'approved');
  const 부름 = [];
  // Talk CLI처럼 같은 비공개 상태 폴더에 journal(complete)을 남긴다
  const 새키 = createHash('sha256').update(JSON.stringify({ itemId: ITEM, planFile })).digest('hex');
  const r2 = await 자동.실행({ ...기본, registerOptions: {
    stateRoot: registrationRoot, talkRoot: path.join(밖, 'talk'), registry,
    invoke: async ({ apply }) => {
      부름.push(apply);
      save(path.join(registrationRoot, 새키 + '.journal.json'), { stage: 'complete' });
      return { ok: true, state: 'registered', catchup_verified: true, routing_code: 'D0789' };
    },
  } });
  assert.deepEqual(r2.issues, []);
  assert.deepEqual(r2.executed.map(e => [e.status, e.code]), [['done', 'D0789']]);
  assert.deepEqual(부름, [true]);
  const 인계 = publisher.dmPublicationHandoff(planFile, ITEM, { repoRoot: 운영, mediaFallbackRoot: 공용 });
  assert.equal(인계.post_url, `https://www.instagram.com/p/${새편.post}/`);
  assert.equal(인계.publication_hash, read(planFile).items[0].approval.publicationHash);
  assert.equal(read(새편.운영쪽.receipt).판.find(x => x.계정 === 'yuhobuilds-instagram').후속.filter(x => /D0789/.test(x)).length, 1);
  assert.equal(fs.readFileSync(새편.공용쪽.receipt, 'utf8'), 공용결과글, '공용 작업본 게시결과는 읽기 전용');
  assert(남은.some(x => x.경로들[0] === `docs/마케팅/${새편.episode}/게시/게시결과.json`));
  // 실제 판독기로 다시 보면 등록 완료로 읽힌다
  assert.deepEqual(점검(운영, 공용).results.map(x => [x.state, x.code]), [['registered', 'D0789']]);
});

test('GB2 · CB3 · GB7 — 승인 뒤 원고 DM 문구가 바뀌면 옛 승인은 approvePlan 없이 failed로 마감하고, 실행 전 요청은 새 계획으로 다시 묻는다', async t => {
  const f = fixture(t);
  await 자동.실행(f.기본);
  const it = 결정(f, 'approved');
  // 계획 번들(복사본)은 그대로라 의존 파일 검사만으로는 못 잡는 변경
  const 원고 = read(f.draft);
  원고.dm.message = `${원고.dm.message}\n(문구를 바꿨어요)`;
  fs.writeFileSync(f.draft, JSON.stringify(원고, null, 2) + '\n');
  assert.deepEqual(publisher.verifyDependencies(read(it.meta.planFile).items[0], { repoRoot: f.repo, mediaFallbackRoot: null }), []);
  let 승인수 = 0, 등록수 = 0;
  const r = await 자동.실행({ ...f.기본, approvePlan: () => { 승인수++; }, recordAndRegister: async () => { 등록수++; } });
  assert.deepEqual([승인수, 등록수], [0, 0]);
  assert.deepEqual(r.executed.map(e => e.status), ['failed']);
  // 실행 전 요청은 같은 회차 B단계에서 새 원고의 계획으로 바뀌었으므로, 옛 승인은 요청 장부의 계획 지문과 달라 멈춘다
  assert.match(r.executed[0].error, /요청 장부/);
  assert.equal(상태읽기(f).items[it.token].status, 'failed');
  const 답 = f.tg.호출.filter(c => c.method === 'sendMessage').at(-1).body.text;
  assert.match(답, /승인하신 뒤 내용이 달라져 안전하게 멈췄어요\. 변경된 원고·요청을 확인해 주세요\./);
  assert.doesNotMatch(답, /다음 회차에 새 요청으로 다시 여쭐게요/);
  // GB7 — 바뀐 문구로 새 승인 카드가 나갔다(새 계획 · 새 지문)
  assert.deepEqual(r.notices.map(n => n.state), ['sent']);
  assert.notEqual(r.notices[0].planHash, it.fingerprint);
  const 새카드 = f.tg.호출.filter(c => c.method === 'sendMessage').map(c => c.body.text).find(글 => 글.includes(r.notices[0].planHash.slice(0, 12)));
  assert(새카드, '새 계획 지문의 카드를 보냈다');
  assert.deepEqual(r.needsReconciliation, []);
  // 새 카드를 승인하면 새 계획으로 실행된다
  const 새것 = Object.values(상태읽기(f).items).find(x => x.kind === 'reels-dm' && x.status === 'pending');
  assert.equal(새것.fingerprint, r.notices[0].planHash);
  assert.notEqual(새것.meta.planFile, it.meta.planFile);
  assert.match(read(새것.meta.planFile).items[0].dm.message, /문구를 바꿨어요/);
  결정(f, 'approved');
  const 등록호출 = [];
  const r2 = await 자동.실행({ ...f.기본, approvePlan: (...a) => publisher.approvePlan(...a), recordAndRegister: 성공등록(등록호출) });
  assert.deepEqual(r2.executed.map(e => e.status), ['done']);
  assert.equal(등록호출[0].planFile, 새것.meta.planFile);
});

test('GB4 — 게시결과 후속 기록은 저장소 밖 편별 OS 잠금 안에서 쓰고, 잠금이 잡혀 있으면 쓰지 않는다', async t => {
  const f = fixture(t);
  const { OS잠금 } = require('../tools/lib/OS잠금');
  const 잠금폴더 = path.join(f.밖, 'locks');
  const url = `https://www.instagram.com/p/${examples[0].post}/`;
  const 잠금파일 = 자동.게시결과잠금경로(f.repo, f.episode, 잠금폴더);
  assert(잠금파일.startsWith(잠금폴더 + path.sep));
  const 앞 = fs.readFileSync(f.receipt, 'utf8');
  const 쥠 = OS잠금(잠금파일);
  try {
    assert.throws(() => 자동.게시결과흔적적기({ repo: f.repo, episode: f.episode, account: 'yuhobuilds-instagram', url, code: 'D0777', 잠금폴더, 기다림ms: 0 }), /다른 회차/);
  } finally { 쥠.풀기(); }
  assert.equal(fs.readFileSync(f.receipt, 'utf8'), 앞);
  assert.equal(자동.게시결과흔적적기({ repo: f.repo, episode: f.episode, account: 'yuhobuilds-instagram', url, code: 'D0777', 잠금폴더 }).changed, true);
  // 잠금 파일을 저장소 안(git 추적 폴더)에 두라는 요청은 거절한다
  assert.throws(() => 자동.게시결과흔적적기({ repo: f.repo, episode: f.episode, account: 'yuhobuilds-instagram', url, code: 'D0777', 잠금폴더: path.join(f.repo, 'docs') }), /저장소 밖/);
  // 기본 잠금 자리도 저장소 밖(OS 임시 폴더)이다
  const 기본잠금 = 자동.게시결과잠금경로(f.repo, f.episode);
  const 기본상대 = path.relative(publisher.REPO_ROOT, 기본잠금);
  assert(path.isAbsolute(기본상대) || 기본상대.startsWith('..'));
  for (const 남은것 of fs.readdirSync(path.dirname(f.receipt))) assert.doesNotMatch(남은것, /lock/);
});

test('GB6 — 중복 결과가 발송 확정 전(sending)이면 acknowledge하지 않고, pending일 때만 안내 완료로 적는다', async t => {
  const f = fixture(t);
  let 확인 = 0;
  const 감싼요청 = { ...승인요청, acknowledge: (...a) => { 확인++; return 승인요청.acknowledge(...a); } };
  const 보내기 = [];
  const 미확정 = { ...액션, 보내기: async (o) => { 보내기.push(o.refId); return { ok: true, duplicate: true, status: 'sending', token: 'tok0000001' }; } };
  const r = await 자동.실행({ ...f.기본, 액션: 미확정, 승인요청: 감싼요청 });
  assert.deepEqual(r.notices.map(n => n.state), ['send_unconfirmed']);
  assert.equal(확인, 0);
  assert.equal(승인요청.run({ ...f.승인요청옵션, repo: f.repo, episodes: [f.episode], since: f.기본.since }).awaitingNotice.length, 1);
  for (const status of ['superseded', undefined]) {
    const 기타 = { ...액션, 보내기: async () => ({ ok: true, duplicate: true, status, token: 'tok0000001' }) };
    const r2 = await 자동.실행({ ...f.기본, 액션: 기타, 승인요청: 감싼요청 });
    assert.deepEqual(r2.notices.map(n => n.state), ['send_unconfirmed']);
  }
  assert.equal(확인, 0);
  const 확정 = { ...액션, 보내기: async () => ({ ok: true, duplicate: true, status: 'pending', token: 'tok0000001' }) };
  const r3 = await 자동.실행({ ...f.기본, 액션: 확정, 승인요청: 감싼요청 });
  assert.deepEqual(r3.notices.map(n => n.state), ['duplicate']);
  assert.equal(확인, 1);
  assert.deepEqual(승인요청.run({ ...f.승인요청옵션, repo: f.repo, episodes: [f.episode], since: f.기본.since }).awaitingNotice, []);
  assert.equal(자동.발송확정인가('pending'), true);
  assert.equal(자동.발송확정인가('sending'), false);
});

test('GB7 — 대조가 필요한 항목은 보고(needsReconciliation)와 사람 출력에 드러내고 「할 일이 없어요」로 숨기지 않는다', async t => {
  const f = fixture(t);
  const 결과 = { results: [{ state: 'needs_reconciliation', episode: f.episode, itemId: ITEM, postId: examples[0].post, reason: '준비한 요청과 게시물 또는 원고가 달라졌습니다.' }], awaitingNotice: [], issues: [] };
  const 감싼 = { run: () => 결과, acknowledge: () => {} };
  for (const write of [false, true]) {
    const r = await 자동.실행({ ...f.기본, write, 승인요청: 감싼 });
    assert.deepEqual(r.needsReconciliation.map(x => [x.episode, x.itemId, x.reason]), [[f.episode, ITEM, '준비한 요청과 게시물 또는 원고가 달라졌습니다.']]);
    const 글 = 자동.사람글(r);
    assert.match(글, /대조 필요/);
    assert.doesNotMatch(글, /할 일이 없어요/);
  }
});

test('GB8 · CB1 — 기록 올리기 실패 · 멈춤은 문제로 남기고, 운영 사본이면 남은장부에 적어 다음 갱신이 다시 올리게 한다', async t => {
  const f = fixture(t);
  const r = await 자동.실행({ ...f.기본, 장부올리기: async () => ({ 결과: '멈춤', 이유: '남의 스테이징' }) });
  assert.deepEqual(r.folders.map(x => [x.state, x.올림?.결과]), [['folder_ready', '멈춤']]);
  const 문제 = r.issues.filter(i => i.단계 === '기록 올리기');
  assert.equal(문제.length, 1);
  assert.match(문제[0].reason, /멈춤 — 남의 스테이징/);
  assert.deepEqual(문제[0].paths, [`docs/마케팅/${f.episode}/게시/${ITEM}/dm-폴더.json`]);
  assert.match(자동.사람글(r), /⚠ 기록 올리기/);
});

test('GB8 · CB1 — 운영 사본에서 남은장부 적기가 한 번 실패해도 다시 적어 두고, 실패는 문제로 남긴다', async t => {
  // 운영 사본: 첫 남은장부 적기가 실패해도 다시 적어 둔다 · 그래도 실패하면 문제로 남긴다
  const g = fixture(t);
  const 남은 = [];
  let 실패 = 1;
  const 운영 = { 운영사본인가: (p) => path.resolve(p) === path.resolve(g.repo),
    남은장부적기: (경로들, 결과) => { if (실패-- > 0) throw new Error('상태 폴더 잠김'); 남은.push({ 경로들, 결과 }); } };
  const r2 = await 자동.실행({ ...g.기본, 운영사본: 운영 });
  assert.deepEqual(남은.map(x => x.경로들), [[`docs/마케팅/${g.episode}/게시/${ITEM}/dm-폴더.json`]]);
  assert.match(남은[0].결과.이유, /운영 사본 갱신이 다시 올린다/);
  assert.equal(r2.folders[0].올림.남은장부, true);
  assert(r2.issues.some(i => i.단계 === '기록 올리기' && /상태 폴더 잠김/.test(i.reason)));
});

test('GB9 — 앞의 영구 오류 건이 뒤의 정상 후보를 굶기지 않는다(--최대는 준비된 건수 기준)', async t => {
  const f = fixture(t);
  const 막힘 = { results: [
    { state: 'resource_folder_in_use', episode: f.episode, itemId: '02-gone-instagram', postId: 'GONEPOST01' },
    { state: 'resource_folder_in_use', episode: f.episode, itemId: '03-gone-instagram', postId: 'GONEPOST02' },
    { state: 'resource_folder_in_use', episode: f.episode, itemId: ITEM, postId: examples[0].post },
    { state: 'resource_folder_in_use', episode: f.episode, itemId: '04-later-instagram', postId: 'LATERPOST1' },
  ], awaitingNotice: [], issues: [] };
  const 감싼 = { run: (o) => (o.write ? { results: [], awaitingNotice: [], issues: [] } : 막힘), acknowledge: () => {} };
  const r = await 자동.실행({ ...f.기본, 최대: 1, 승인요청: 감싼 });
  assert.deepEqual(r.folders.map(x => [x.itemId, x.state]), [
    ['02-gone-instagram', 'folder_failed'], ['03-gone-instagram', 'folder_failed'], [ITEM, 'folder_ready'], ['04-later-instagram', '다음 회차(상한)']]);
  assert.notEqual(해석폴더(f.repo, f.episode, f.draft), f.옛폴더);
  assert.equal(r.issues.filter(i => i.단계 === '폴더 준비').length, 2);
});

test('GB10 · CB2 — 회차 시간 예산이 Talk 한 건(420초)보다 적거나 실행 상한에 닿으면 클레임하지 않고 다음 회차로 넘긴다', async t => {
  const f = fixture(t);
  await 자동.실행(f.기본);
  const it = 결정(f, 'approved');
  let 등록수 = 0;
  const 등록 = async () => { 등록수++; return { recorded: true, dm: { ok: true, state: 'registered', routing_code: 'D0124', catchup_verified: true } }; };
  // 시계: 회차 시작 0 → 승인 실행 직전 150초 경과 → 540-150=390초 < 420초
  let 차례 = 0;
  const 시계 = () => (차례++ === 0 ? 0 : 150_000);
  const r = await 자동.실행({ ...f.기본, approvePlan: () => {}, recordAndRegister: 등록, 시계 });
  assert.deepEqual(r.executed, []);
  assert.deepEqual(r.deferred.map(x => [x.token, x.reason]), [[it.token, '회차 시간 예산 부족']]);
  assert.equal(상태읽기(f).items[it.token].status, 'approved', '클레임하지 않아 다음 회차가 그대로 집는다');
  assert.equal(등록수, 0);
  assert.match(자동.사람글(r), /다음 회차로/);
  // 실행 상한 — 기본 2건, --실행최대 1~5
  assert.equal(자동.실행최대검사(undefined), 2);
  assert.throws(() => 자동.실행최대검사(0), /1~5/);
  const r2 = await 자동.실행({ ...f.기본, approvePlan: (...a) => publisher.approvePlan(...a), recordAndRegister: 등록, 실행최대: 1 });
  assert.deepEqual(r2.executed.map(e => e.status), ['done']);
  assert.equal(등록수, 1);
  // run-hidden ④단계 한도 12분 · 단계 한도 합은 회차 한도 118분 안쪽
  const 실행기 = fs.readFileSync(path.join(__dirname, '..', 'tools', '예약큐예약', 'run-hidden.py'), 'utf8');
  const 한도들 = [...실행기.matchAll(/^\s*\("([^"]+)", (\d+), \[/gm)].map(m => [m[1], Number(m[2])]);
  assert.deepEqual(한도들.find(([이름]) => 이름 === '릴스 댓글 DM 자동 연결'), ['릴스 댓글 DM 자동 연결', 12]);
  assert(한도들.reduce((합, [, n]) => 합 + n, 0) <= 118);
});

test('CB4 — recordAndRegister 예외는 비밀값을 가려 상태 · 보고 · 답장에 대조 근거로 남긴다', async t => {
  const f = fixture(t);
  await 자동.실행(f.기본);
  const it = 결정(f, 'approved');
  const 비밀 = 'refresh_token=1//0gSECRETSECRETSECRET ya29.a0SECRETTOKEN client_secret: GOCSPX-abcdef';
  const r = await 자동.실행({ ...f.기본, approvePlan: () => {}, recordAndRegister: async () => { throw new Error(`Talk 연결 실패 ${비밀}`); } });
  assert.deepEqual(r.executed.map(e => e.status), ['needs_reconciliation']);
  const 오류 = r.executed[0].error;
  assert.match(오류, /^registration_blocked — Talk 연결 실패/);
  for (const 글 of [오류, 상태읽기(f).items[it.token].result?.error || JSON.stringify(상태읽기(f).items[it.token]), f.tg.호출.at(-1).body.text, JSON.stringify(r.issues)]) {
    assert.doesNotMatch(글, /SECRETSECRET|a0SECRETTOKEN|GOCSPX-abcdef/);
  }
  // GA5 — 답장에는 원시 예외 글을 싣지 않고 정형 상태만 보인다. 가린 근거는 액션 state · 보고에만 남는다
  const 답 = f.tg.호출.filter(c => c.method === 'sendMessage').at(-1).body.text;
  assert.doesNotMatch(답, /Talk 연결 실패|근거:/);
  assert.match(답, /· 상태: registration_blocked/);
  assert.match(상태읽기(f).items[it.token].result?.error || JSON.stringify(상태읽기(f).items[it.token]), /Talk 연결 실패/);
  assert.equal(자동.비밀가림('Authorization: Bearer abc.def.ghi'), 'Authorization: Bearer ***');
});

// ── 12-06 2차 교차 검수(auto-3p-t1-dm-v2-20261206) 지적 회귀 ─────────────────────

test('GB6 · GA12 — 승인 카드는 공개 답글 · DM 문구를 자르지 않고 전문 그대로 보이고, 텔레그램 한도를 넘으면 조용히 자르지 않고 거부한다', () => {
  const 기본카드 = { episode: EP, account: 'yuhobuilds-instagram', url: 'https://www.instagram.com/p/POST1/', keyword: 'PDF', resources: [], message: 'DM', planHash: 'a'.repeat(64) };
  const 공개 = `DM으로 자료를 보내 드렸어요! ${'가'.repeat(200)} 끝`;
  const 글 = 자동.안내글({ ...기본카드, publicReply: 공개 });
  const 줄 = 글.split('\n').find(x => x.startsWith('공개 답글: '));
  assert(줄, 글);
  assert.equal(줄, `공개 답글: ${공개}`);
  assert.doesNotMatch(글, /…/);
  assert.doesNotMatch(자동.안내글({ ...기본카드, publicReply: null }), /공개 답글/);
  // 정상 원고의 최대치(DM 문구 800자 · 공개 답글 500자 · 주소 1,000자)는 합쳐도 한도 안이라 전문이 그대로 실린다 — 긴 주소도 평문 전문
  const 긴주소 = `https://synk.im/prompts/#${'p'.repeat(1000 - 'https://synk.im/prompts/#'.length)}`;
  const DM = `${'자료'.repeat(380)}\n받아 가세요 ${긴주소}`.slice(0, 800);
  const 최대 = 자동.안내글({ ...기본카드, message: DM, publicReply: '답'.repeat(500), resources: [긴주소] });
  assert(최대.includes(`DM 문구: ${DM}`));
  assert(최대.includes(`· ${긴주소}`));
  assert(최대.includes(`공개 답글: ${'답'.repeat(500)}`));
  assert(최대.length <= 4096, String(최대.length));
  assert.throws(() => 자동.안내글({ ...기본카드, message: '가'.repeat(4100) }), /텔레그램 한도\(4096자\)/);
});

test('GB1 — --편 범위 밖이거나 다른 사본이 만든 계획의 승인은 클레임하지 않고 그대로 둔다', async t => {
  const f = fixture(t);
  await 자동.실행(f.기본);
  const it = 결정(f, 'approved');
  let 클레임 = 0;
  const 감싼액션 = { ...액션, 실행클레임: (...a) => { 클레임++; return 액션.실행클레임(...a); }, 거절클레임: (...a) => { 클레임++; return 액션.거절클레임(...a); } };
  const 부르면안됨 = async () => { throw new Error('부르면 안 됨'); };
  // ① 다른 편만 돌리는 회차
  const r1 = await 자동.실행({ ...f.기본, episodes: ['yuhobuilds_다른편_20261201'], 액션: 감싼액션, approvePlan: 부르면안됨, recordAndRegister: 부르면안됨 });
  assert.deepEqual([r1.executed, r1.deferred], [[], []]);
  // ② 다른 사본(묶음 뿌리가 다른 사본)의 회차
  const 다른사본 = { ...f.승인요청옵션, bundleRoot: path.join(f.밖, 'other-copy', '.tmp', '릴스DM승인요청') };
  const r2 = await 자동.실행({ ...f.기본, 승인요청옵션: 다른사본, 액션: 감싼액션, approvePlan: 부르면안됨, recordAndRegister: 부르면안됨 });
  assert.deepEqual([r2.executed, r2.deferred], [[], []]);
  assert.equal(클레임, 0);
  assert.equal(상태읽기(f).items[it.token].status, 'approved', '다른 사본 · 다른 편 회차는 승인을 빼앗아 닫지 않는다');
  // 거절도 같은 규칙
  const s = 상태읽기(f); s.items[it.token].status = 'rejected'; fs.writeFileSync(f.상태, JSON.stringify(s));
  const r3 = await 자동.실행({ ...f.기본, 승인요청옵션: 다른사본, 액션: 감싼액션 });
  assert.deepEqual(r3.rejected, []);
  assert.equal(클레임, 0);
  // 제 사본 · 제 편이면 그대로 정리한다
  const r4 = await 자동.실행({ ...f.기본, 액션: 감싼액션 });
  assert.deepEqual(r4.rejected.map(x => x.status), ['done_rejected']);
});

test('CB1 — 다른 사본이 준비한 계획의 승인 요청은 이 사본이 보내지 않는다', async t => {
  const f = fixture(t);
  const 남의것 = { episode: f.episode, itemId: ITEM, postId: examples[0].post, account: 'yuhobuilds-instagram', url: `https://www.instagram.com/p/${examples[0].post}/`,
    keyword: 'PDF', resources: [], message: 'DM', planHash: 'b'.repeat(64), planFile: path.join(f.밖, 'other-copy', '.tmp', '릴스DM승인요청', 'plan-x', '계획.json') };
  const 감싼 = { run: () => ({ results: [], awaitingNotice: [남의것], issues: [] }), acknowledge: () => { throw new Error('부르면 안 됨'); } };
  let 보냄 = 0;
  const r = await 자동.실행({ ...f.기본, 승인요청: 감싼, 액션: { ...액션, 보내기: async () => { 보냄++; return { ok: true }; } } });
  assert.deepEqual(r.notices.map(n => n.state), ['건너뜀(다른 사본의 요청)']);
  assert.equal(보냄, 0);
});

test('GB4 — 원고 갱신은 저장소 밖 편별 잠금 안에서 하고, 잠긴 동안이나 읽은 뒤 원고가 바뀌면 덮어쓰지 않는다', t => {
  const { repo, episode, file, 기대 } = 원고판(t);
  const { OS잠금 } = require('../tools/lib/OS잠금');
  const 잠금폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'reels-dm-draft-lock-'));
  t.after(() => fs.rmSync(잠금폴더, { recursive: true, force: true }));
  const 앞 = fs.readFileSync(file, 'utf8');
  const 쥠 = OS잠금(폴더준비.원고잠금경로(repo, episode, 잠금폴더));
  try {
    assert.throws(() => 폴더준비.원고폴더갱신({ repo, episode, itemId: ITEM, folderId: 'NEWFOLDER_000001', ...기대, 잠금폴더, 기다림ms: 0 }), e => e.code === 'draft_busy');
  } finally { 쥠.풀기(); }
  assert.equal(fs.readFileSync(file, 'utf8'), 앞);
  // 잠금 폴더가 없어도 만든 뒤 잠근다 · 저장소 안 잠금 폴더는 거절한다
  const 새폴더 = path.join(잠금폴더, '없던', '폴더');
  assert.throws(() => 폴더준비.원고폴더갱신({ repo, episode, itemId: ITEM, folderId: 'NEWFOLDER_000001', ...기대, 잠금폴더: path.join(repo, 'docs') }), e => e.code === 'lock_inside_repo');
  // GA10 — 원고를 읽은 뒤 곁 파일을 쓰기 직전 사이에 다른 작업(사람의 캡션 저장)이 원고를 고쳐도 자동화는 원고.json을 쓰지 않으므로
  //   캡션은 100% 그대로 남고, 곁 파일만 생긴다
  const 진짜읽기 = fs.readFileSync;
  let 읽은수 = 0;
  const 캡션 = (() => { const v = JSON.parse(앞); v.caption = `${v.caption}\n(다른 작업이 고친 캡션)`; return JSON.stringify(v, null, 2) + '\n'; })();
  // GA4 — 자동화가 실제 원고.json을 먼저 읽은 「뒤」(읽기가 끝난 다음 시점)에 사람이 캡션을 저장한다. 자동화는 저장 전 내용을 받는다
  t.mock.method(fs, 'readFileSync', function (대상, ...나머지) {
    const 읽음 = 진짜읽기.call(fs, 대상, ...나머지);
    if (typeof 대상 === 'string' && path.basename(대상) === '원고.json' && ++읽은수 === 1) {
      assert.equal(String(읽음), 앞, '첫 읽기는 저장 전 원고');
      fs.writeFileSync(대상, 캡션);
    }
    return 읽음;
  });
  const 갱신 = 폴더준비.원고폴더갱신({ repo, episode, itemId: ITEM, folderId: 'NEWFOLDER_000001', ...기대, 잠금폴더: 새폴더 });
  fs.readFileSync.mock.restore();
  assert(읽은수 >= 1);
  assert.equal(갱신.changed, true);
  assert.equal(fs.readFileSync(file, 'utf8'), 캡션, '사람이 같은 때 저장한 캡션을 그대로 둔다');
  assert.equal(read(곁파일(file)).folder_id, 'NEWFOLDER_000001');
  assert(fs.existsSync(새폴더));
  // 같은 사이에 사람이 자료 폴더(folder_id)를 바꾸면 곁 파일을 쓰지 않고 멈춘다
  fs.rmSync(곁파일(file));
  const 폴더바꿈 = (() => { const v = JSON.parse(캡션); v.dm.resource.folder_id = 'HANDEDIT_0000001'; return JSON.stringify(v, null, 2) + '\n'; })();
  읽은수 = 0;
  t.mock.method(fs, 'readFileSync', function (대상, ...나머지) {
    if (typeof 대상 === 'string' && path.basename(대상) === '원고.json' && ++읽은수 === 2) fs.writeFileSync(대상, 폴더바꿈);
    return 진짜읽기.call(fs, 대상, ...나머지);
  });
  assert.throws(() => 폴더준비.원고폴더갱신({ repo, episode, itemId: ITEM, folderId: 'NEWFOLDER_000002', ...기대, 잠금폴더: 새폴더 }), e => e.code === 'draft_changed_during_prepare');
  fs.readFileSync.mock.restore();
  assert.equal(fs.readFileSync(file, 'utf8'), 폴더바꿈);
  assert.equal(fs.existsSync(곁파일(file)), false);
});

test('GB5 · CB3 — 게시결과 기록은 작업실예약 편 잠금도 함께 잡고, 읽은 뒤 파일이 바뀌면 덮어쓰지 않는다', async t => {
  const f = fixture(t);
  const url = `https://www.instagram.com/p/${examples[0].post}/`;
  const 잠금폴더 = path.join(f.밖, 'locks-new', '아직없음');
  const 작업실잠금 = path.join(path.dirname(f.receipt), '작업실_처리중.lock');
  const 앞 = fs.readFileSync(f.receipt, 'utf8');
  fs.writeFileSync(작업실잠금, JSON.stringify({ pid: 1, 시작: 'x' }));
  assert.throws(() => 자동.게시결과흔적적기({ repo: f.repo, episode: f.episode, account: 'yuhobuilds-instagram', url, code: 'D0555', 잠금폴더 }), /작업실 예약/);
  assert.equal(fs.readFileSync(f.receipt, 'utf8'), 앞);
  assert.equal(fs.readFileSync(작업실잠금, 'utf8'), JSON.stringify({ pid: 1, 시작: 'x' }), '남의 작업실 잠금은 지우지 않는다');
  fs.rmSync(작업실잠금);
  assert(fs.existsSync(잠금폴더), 'CB3 — 없던 잠금 폴더를 만든다');
  // 읽은 뒤 쓰기 직전 사이에 작업실예약이 같은 편의 다른 계정 행을 고치면 덮어쓰지 않는다
  const 진짜읽기 = fs.readFileSync;
  let 읽은수 = 0;
  const 남의변경 = (() => { const v = JSON.parse(앞); v.판.find(row => row.계정 !== 'yuhobuilds-instagram').비고 = '작업실예약이 적음'; return JSON.stringify(v, null, 2) + '\n'; })();
  t.mock.method(fs, 'readFileSync', function (대상, ...나머지) {
    if (typeof 대상 === 'string' && path.basename(대상) === '게시결과.json' && ++읽은수 === 2) fs.writeFileSync(대상, 남의변경);
    return 진짜읽기.call(fs, 대상, ...나머지);
  });
  assert.throws(() => 자동.게시결과흔적적기({ repo: f.repo, episode: f.episode, account: 'yuhobuilds-instagram', url, code: 'D0555', 잠금폴더 }), /바뀌었어요/);
  fs.readFileSync.mock.restore();
  assert.equal(fs.readFileSync(f.receipt, 'utf8'), 남의변경);
  assert.equal(fs.existsSync(작업실잠금), false, '내가 잡은 작업실 잠금은 풀었다');
  // 경합이 없으면 기록하고 잠금을 남기지 않는다
  assert.equal(자동.게시결과흔적적기({ repo: f.repo, episode: f.episode, account: 'yuhobuilds-instagram', url, code: 'D0555', 잠금폴더 }).changed, true);
  assert.equal(read(f.receipt).판.find(row => row.계정 !== 'yuhobuilds-instagram').비고, '작업실예약이 적음');
  for (const 남은것 of fs.readdirSync(path.dirname(f.receipt))) assert.doesNotMatch(남은것, /lock/);
});

test('GB8 — Talk 등록 뒤 게시결과 기록이 막히면 done으로 닫지 않고 등록 코드와 함께 대조 필요로 남긴다', async t => {
  const f = fixture(t);
  const 원고 = read(f.draft); delete 원고._첫DM.등록; fs.writeFileSync(f.draft, JSON.stringify(원고, null, 2) + '\n');
  await 자동.실행(f.기본);
  const it = 결정(f, 'approved');
  const 작업실잠금 = path.join(path.dirname(f.receipt), '작업실_처리중.lock');
  fs.writeFileSync(작업실잠금, '{}');
  t.after(() => fs.rmSync(작업실잠금, { force: true }));
  const r = await 자동.실행({ ...f.기본, approvePlan: () => {}, recordAndRegister: 성공등록([]) });
  assert.deepEqual(r.executed.map(e => [e.status, e.code]), [['needs_reconciliation', 'D0123']]);
  assert.match(r.executed[0].error, /registered D0123 — 게시결과 기록 실패/);
  const 끝 = 상태읽기(f).items[it.token];
  assert.equal(끝.status, 'needs_reconciliation');
  assert.match(끝.result.summary, /D0123/);
  const 답 = f.tg.호출.filter(c => c.method === 'sendMessage').at(-1).body.text;
  assert.match(답, /등록은 마쳤지만 게시 기록에 등록 코드를 적지 못했어요/);
  assert.match(답, /D0123/);
  assert(r.issues.some(i => i.단계 === '게시결과 기록'));
  assert.equal(read(f.receipt).판.find(row => row.계정 === 'yuhobuilds-instagram').후속?.some(x => /D0123/.test(x)) || false, false);
});

test('GB9 — 장부의 기존 배정을 다시 쓸 때도 02_배포본이 여럿이 되면 deploy_root_ambiguous로 멈춘다', async t => {
  const 판 = 드라이브판(t);
  const 처음 = await 확보(판);
  판.d.넣기({ id: 'DEPLOY_00000000X', name: '02_배포본', mimeType: FOLDER, parents: [LIB] });
  await assert.rejects(확보(판), e => e.code === 'deploy_root_ambiguous');
  판.d.files.get('DEPLOY_00000000X').trashed = true;
  assert.deepEqual([(await 확보(판)).folderId, 판.d.만든수()], [처음.folderId, 1]);
});

test('GB10 — 폴더 준비는 인프라 장애 시도 상한과 120초 시간 예산을 넘기면 다음 회차로 넘겨 승인 실행을 밀지 않는다', async t => {
  const f = fixture(t);
  const 막힘 = { results: ['02', '03', '04', '05', '06'].map((n, i) => ({ state: 'resource_folder_in_use', episode: f.episode, itemId: `${n}-gone-instagram`, postId: `GONEPOST0${i}` })), awaitingNotice: [], issues: [] };
  const 감싼 = { run: (o) => (o.write ? { results: [], awaitingNotice: [], issues: [] } : 막힘), acknowledge: () => {} };
  for (const n of ['02', '03', '04', '05', '06']) 항목원고(f, `${n}-gone-instagram`);
  const 끊김 = async () => { throw new TypeError('fetch failed'); };
  const r = await 자동.실행({ ...f.기본, 최대: 5, 승인요청: 감싼, driveFetch: 끊김 });
  assert.deepEqual(r.folders.map(x => x.state), ['folder_failed', 'folder_failed', 'folder_failed', '다음 회차(실패 상한)', '다음 회차(실패 상한)']);
  assert.deepEqual(r.folders.slice(0, 3).map(x => [x.code, x.infra]), Array(3).fill(['drive_unreachable', true]));
  // 시간 예산 — 회차 시작 0 → 폴더 준비 차례마다 130초 경과로 보이면 하나도 시도하지 않는다
  let 차례 = 0;
  const r2 = await 자동.실행({ ...f.기본, 최대: 5, 승인요청: 감싼, 시계: () => (차례++ === 0 ? 0 : 130_000) });
  assert.deepEqual(r2.folders.map(x => x.state), Array(5).fill('다음 회차(시간 예산)'));
  assert.equal(f.d.호출.length, 0);
  // 원고가 없는 항목(항목 고유 오류)은 실패 상한에 세지 않는다
  const 없음 = { results: ['07', '08', '09', '10'].map((n, i) => ({ state: 'resource_folder_in_use', episode: f.episode, itemId: `${n}-none-instagram`, postId: `NONEPOST0${i}` })), awaitingNotice: [], issues: [] };
  const r3 = await 자동.실행({ ...f.기본, 최대: 5, 승인요청: { run: (o) => (o.write ? { results: [], awaitingNotice: [], issues: [] } : 없음), acknowledge: () => {} } });
  assert.deepEqual(r3.folders.map(x => [x.state, x.code]), Array(4).fill(['folder_failed', 'draft_missing']));
});

test('GA6 — 승인 건이 둘이고 --실행최대 1이면 한 건만 실행하고 둘째는 클레임 없이 다음 회차로 미룬다', async t => {
  const f = fixture(t);
  await 자동.실행(f.기본);
  const it = 결정(f, 'approved');
  const 둘째 = { ...it, token: 'tok-second-0001', refId: `${f.episode}/02-other-instagram/OTHERPOST1`, meta: { ...it.meta } };
  let 클레임 = 0;
  const 감싼액션 = { ...액션,
    승인목록: (...a) => [...액션.승인목록(...a), 둘째],
    실행클레임: (token, ...a) => { 클레임++; assert.equal(token, it.token); return 액션.실행클레임(token, ...a); } };
  const 등록호출 = [];
  const r = await 자동.실행({ ...f.기본, 액션: 감싼액션, approvePlan: (...a) => publisher.approvePlan(...a), recordAndRegister: 성공등록(등록호출), 실행최대: 1 });
  assert.deepEqual(r.executed.map(e => [e.token, e.status]), [[it.token, 'done']]);
  assert.deepEqual(r.deferred.map(x => [x.token, x.reason]), [['tok-second-0001', '한 회차 실행 상한(1건)']]);
  assert.deepEqual([클레임, 등록호출.length], [1, 1]);
});

// ── 12-06 3차 검수(auto-3p-t1-dm-v2-20261206-r2) · Fable 설계 검토(N1~N11) 회귀 ─────────────

const { DatabaseSync } = require('node:sqlite');
const 요청행 = (f, post = examples[0].post) => {
  const db = new DatabaseSync(f.승인요청옵션.requestFile, { readOnly: true });
  try { return db.prepare('SELECT * FROM requests WHERE post=?').get(post); } finally { db.close(); }
};

test('GA10 — 자동화는 원고.json을 쓰지 않는다: 폴더 준비 중 사람이 캡션을 저장해도 100% 남고, 후보 · 계획은 곁 파일의 새 폴더를 읽는다', async t => {
  const f = fixture(t);
  const 사람캡션 = '사람이 폴더 준비 중에 저장한 새 캡션 첫 줄';
  const 끼어듦 = { ...폴더준비, 전용폴더확보: async (o) => {
    const r = await 폴더준비.전용폴더확보(o);
    const 원고 = read(f.draft); 원고.caption = 원고.caption.replace(/^[^\n]*/, 사람캡션); fs.writeFileSync(f.draft, JSON.stringify(원고, null, 2) + '\n');
    return r;
  } };
  const r = await 자동.실행({ ...f.기본, 폴더준비: 끼어듦, 승인요청: { ...승인요청, run: (o) => (o.write ? { results: [], awaitingNotice: [], issues: [] } : 승인요청.run(o)) } });
  assert.deepEqual(r.folders.map(x => x.state), ['folder_ready']);
  const 원고 = read(f.draft);
  assert(원고.caption.startsWith(사람캡션), '사람이 같은 때 저장한 캡션이 그대로 남는다');
  assert.equal(원고.dm.resource.folder_id, f.옛폴더, '원고.json의 자료 폴더는 사람 값 그대로');
  const 새폴더 = r.folders[0].folderId;
  // 후보 판독기와 계획 준비가 곁 파일의 새 폴더를 읽는다
  const { inspectEpisode } = require('../tools/lib/릴스DM후보');
  const [후보] = inspectEpisode(f.repo, f.episode, { mediaFallbackRoot: null }).candidates;
  assert.equal(후보.draft.dm.resource.folder_id, 새폴더);
  assert.equal(후보.folderOverrideFile.relPath, `docs/마케팅/${f.episode}/게시/${ITEM}/dm-폴더.json`);
  assert.equal(후보.draft.caption, 원고.caption);
  // 사람이 원고의 자료 폴더를 직접 바꾸면 곁 파일 조건이 어긋나 사람이 바꾼 값을 따른다(자료함도 같다)
  const 사람폴더 = structuredClone(원고); 사람폴더.dm.resource.folder_id = 'HUMANFOLDER_0001';
  fs.writeFileSync(f.draft, JSON.stringify(사람폴더, null, 2) + '\n');
  assert.equal(inspectEpisode(f.repo, f.episode, { mediaFallbackRoot: null }).candidates[0].draft.dm.resource.folder_id, 'HUMANFOLDER_0001');
  assert.equal(inspectEpisode(f.repo, f.episode, { mediaFallbackRoot: null }).candidates[0].folderOverrideFile, undefined);
  const 사람자료함 = structuredClone(원고); 사람자료함.dm.resource.library_root = 'HUMANLIBRARY_001';
  assert.equal(폴더준비.원고DM자료적용(f.repo, f.episode, ITEM, 사람자료함).override, null);
  fs.writeFileSync(f.draft, JSON.stringify(원고, null, 2) + '\n');
  // 다음 회차: 계획 → 승인 요청. 계획의 DM 설정은 새 폴더, 곁 파일은 의존 파일로 싣지 않는다(GA1 · GA3 · CA3)
  const r2 = await 자동.실행(f.기본);
  assert.deepEqual(r2.notices.map(n => n.state), ['sent']);
  const it = Object.values(상태읽기(f).items).find(x => x.kind === 'reels-dm');
  const 항목 = read(it.meta.planFile).items[0];
  assert.equal(항목.dm.resource.folder_id, 새폴더);
  assert.equal(항목.text, 원고.caption.trim());
  assert.equal(항목.dependencies.some(x => x.role === 'dm-folder-override' || /dm-폴더\.json$/.test(x.path)), false);
  // 승인 뒤 곁 파일이 지워지거나 다른 폴더를 가리키면 재평가(현재 원고 + 곁 파일의 folder_id 대조)가 잡아 approvePlan · Talk 없이 failed(장부는 open)
  결정(f, 'approved');
  const 곁글 = fs.readFileSync(곁파일(f.draft));
  let 승인수 = 0;
  // B단계(새 계획 교체)는 비우고 C단계 승인 실행의 재평가만 본다
  const 실행만 = { ...승인요청, run: (o) => (o.write ? { results: [], awaitingNotice: [], issues: [] } : 승인요청.run(o)) };
  const 실행해봄 = () => 자동.실행({ ...f.기본, 폴더준비안함: true, 승인요청: 실행만, approvePlan: () => { 승인수++; }, recordAndRegister: async () => { throw new Error('부르면 안 됨'); } });
  const 다시승인 = () => { const s = 상태읽기(f); s.items[it.token].status = 'approved'; delete s.items[it.token].exec; delete s.items[it.token].result; fs.writeFileSync(f.상태, JSON.stringify(s)); };
  fs.rmSync(곁파일(f.draft));
  const r3 = await 실행해봄();
  assert.equal(승인수, 0);
  assert.deepEqual(r3.executed.map(e => e.status), ['failed']);
  assert.match(r3.executed[0].error, /dm-폴더\.json\)이 승인한 계획의 자료 폴더와 달라요/);
  assert.equal(요청행(f).exec_status, 'open');
  // 다른 폴더를 가리키게 바뀐 곁 파일도 같다
  다시승인();
  fs.writeFileSync(곁파일(f.draft), JSON.stringify({ ...JSON.parse(곁글), folder_id: 'OTHERFOLDER_0001' }, null, 2) + '\n');
  const r4 = await 실행해봄();
  assert.equal(승인수, 0);
  assert.deepEqual(r4.executed.map(e => e.status), ['failed']);
  assert.equal(요청행(f).exec_status, 'open');
  // GA1 — Windows 체크아웃처럼 곁 파일의 줄끝만 CRLF로 바뀌면 같은 폴더라 막지 않는다(승인 · 등록까지 간다)
  다시승인();
  fs.writeFileSync(곁파일(f.draft), String(곁글).replace(/\n/g, '\r\n'));
  const 등록호출 = [];
  const r5 = await 자동.실행({ ...f.기본, 폴더준비안함: true, approvePlan: (...a) => publisher.approvePlan(...a), recordAndRegister: 성공등록(등록호출) });
  assert.deepEqual(r5.executed.map(e => e.status), ['done'], JSON.stringify(r5.issues));
  assert.equal(등록호출.length, 1);
});

test('GA2 · GA13 · N1 — 승인 실행은 검증보다 먼저 요청 장부를 open → executing으로 잡고, 이미 잡힌 행이면 approvePlan 없이 멈추며, 성공하면 applied로 닫는다', async t => {
  const f = fixture(t);
  const 원고 = read(f.draft); delete 원고._첫DM.등록; fs.writeFileSync(f.draft, JSON.stringify(원고, null, 2) + '\n');
  await 자동.실행(f.기본);
  const it = 결정(f, 'approved');
  assert.equal(요청행(f).exec_status, 'open');
  // ① 다른 사본 · 옛 코드가 이미 같은 요청을 실행 중(executing)이면 이 실행은 approvePlan · Talk에 들어가지 않는다
  assert.deepEqual(승인요청.claimExecution(examples[0].post, it.fingerprint, 'other-copy-token', f.승인요청옵션.requestFile), { ok: true });
  const 부르면안됨 = async () => { throw new Error('부르면 안 됨'); };
  let 승인수 = 0;
  const r = await 자동.실행({ ...f.기본, approvePlan: () => { 승인수++; }, recordAndRegister: 부르면안됨 });
  assert.equal(승인수, 0);
  assert.deepEqual(r.executed.map(e => e.status), ['failed']);
  assert.match(r.executed[0].error, /요청 장부의 실행 상태를 잡지 못했어요\(executing\)/);
  assert.deepEqual([요청행(f).exec_status, 요청행(f).exec_token], ['executing', 'other-copy-token'], '남의 실행 상태를 건드리지 않는다');
  assert.match(f.tg.호출.filter(c => c.method === 'sendMessage').at(-1).body.text, /안전하게 멈췄어요/);
  // ② markCommitting이 실패하면(그 사이 임대 회수 등) approvePlan에 들어가지 않는다
  승인요청.releaseExecution(examples[0].post, it.fingerprint, 'other-copy-token', f.승인요청옵션.requestFile);
  const s = 상태읽기(f); s.items[it.token].status = 'approved'; delete s.items[it.token].exec; fs.writeFileSync(f.상태, JSON.stringify(s));
  const 커밋실패 = { ...승인요청, markCommitting: () => ({ ok: false, reason: 'open' }) };
  const r2 = await 자동.실행({ ...f.기본, 승인요청: 커밋실패, approvePlan: () => { 승인수++; }, recordAndRegister: 부르면안됨 });
  assert.equal(승인수, 0);
  assert.deepEqual(r2.executed.map(e => e.status), ['failed']);
  assert.match(r2.executed[0].error, /committing/);
  // ③ 새 승인 카드로 정상 실행하면 executing → committing → applied
  const 새 = Object.values(상태읽기(f).items).find(x => x.kind === 'reels-dm' && ['approved', 'pending'].includes(x.status) && x.token !== it.token) || null;
  const db = new DatabaseSync(f.승인요청옵션.requestFile);
  db.prepare("UPDATE requests SET exec_status='open', exec_token=NULL, claimed_at=NULL WHERE post=?").run(examples[0].post);
  db.close();
  const s2 = 상태읽기(f); s2.items[it.token].status = 'approved'; delete s2.items[it.token].exec; fs.writeFileSync(f.상태, JSON.stringify(s2));
  const 단계 = [];
  const 감싼 = { ...승인요청,
    markCommitting: (...a) => { 단계.push(['committing', 요청행(f).exec_status]); return 승인요청.markCommitting(...a); },
    markApplied: (...a) => { 단계.push(['applied', 요청행(f).exec_status]); return 승인요청.markApplied(...a); } };
  const approvePlan = (...a) => { 단계.push(['approvePlan', 요청행(f).exec_status]); return publisher.approvePlan(...a); };
  const r3 = await 자동.실행({ ...f.기본, 승인요청: 감싼, approvePlan, recordAndRegister: async (...a) => { 단계.push(['register', 요청행(f).exec_status]); return 성공등록([])(...a); } });
  assert.equal(새, null);
  assert.deepEqual(r3.executed.map(e => [e.status, e.code]), [['done', 'D0123']]);
  assert.deepEqual(단계, [['committing', 'executing'], ['approvePlan', 'committing'], ['register', 'committing'], ['applied', 'committing']]);
  assert.deepEqual([요청행(f).exec_status, 요청행(f).exec_token], ['applied', it.token]);
  // 실행이 끝난 행은 원고가 바뀌어도 새 계획으로 바꾸지 않는다
  const 바뀐 = read(f.draft); 바뀐.dm.message += '\n(실행 뒤 바뀐 문구)'; fs.writeFileSync(f.draft, JSON.stringify(바뀐, null, 2) + '\n');
  const r4 = await 자동.실행({ ...f.기본, 승인요청: 감싼 });
  assert.deepEqual(r4.notices, []);
  assert.equal(요청행(f).exec_status, 'applied');
});

test('GA2 — 검증이 실패하면 외부 쓰기 전이라 요청 장부를 open으로 되돌리고 failed로 마감한다', async t => {
  const f = fixture(t);
  await 자동.실행(f.기본);
  const it = 결정(f, 'approved');
  fs.appendFileSync(it.meta.planFile, ' ');
  const r = await 자동.실행({ ...f.기본, approvePlan: () => { throw new Error('부르면 안 됨'); }, recordAndRegister: async () => { throw new Error('부르면 안 됨'); } });
  assert.deepEqual(r.executed.map(e => e.status), ['failed']);
  assert.deepEqual([요청행(f).exec_status, 요청행(f).exec_token, 요청행(f).claimed_at], ['open', null, null]);
});

test('GA3 · N7 — B단계 발송은 요청 장부 옆 OS 잠금으로 직렬화하고, 보내기 직전 · acknowledge 때 계획이 바뀌었으면 stale_superseded로 남긴다', async t => {
  const f = fixture(t);
  const { OS잠금 } = require('../tools/lib/OS잠금');
  const 잠금파일 = 자동.발송잠금경로(f.승인요청옵션.requestFile);
  assert.equal(path.dirname(잠금파일), path.dirname(f.승인요청옵션.requestFile));
  // ① 다른 회차가 발송 잠금을 쥐고 있으면 이번 회차 B단계(준비 · 발송 · 안내 완료)를 통째로 건너뛴다
  const 쥠 = OS잠금(잠금파일);
  let r;
  try { r = await 자동.실행({ ...f.기본, 발송잠금기다림ms: 0 }); } finally { 쥠.풀기(); }
  assert.deepEqual(r.notices.map(n => n.state), ['다음 회차(발송 잠금)']);
  assert.equal(f.tg.호출.length, 0);
  assert.equal(fs.existsSync(f.승인요청옵션.requestFile) ? (요청행(f) || null) : null, null, '준비(계획 · 요청 행)도 하지 않았다');
  assert.match(자동.사람글(r), /승인 요청: 다음 회차\(발송 잠금\)/);
  // ② 보내기 직전 요청 장부의 계획 지문이 다르면(그 사이 새 계획으로 바뀜) 보내지 않는다
  let 보냄 = 0;
  const 옛지문 = { ...승인요청, run: (o) => { const x = 승인요청.run(o); if (o.write) x.awaitingNotice = x.awaitingNotice.map(a => ({ ...a, planHash: 'f'.repeat(64) })); return x; } };
  const r2 = await 자동.실행({ ...f.기본, 승인요청: 옛지문, 액션: { ...액션, 보내기: async (...a) => { 보냄++; return 액션.보내기(...a); } } });
  assert.deepEqual(r2.notices.map(n => n.state), ['stale_superseded']);
  assert.equal(보냄, 0);
  // ③ 보내는 사이 다른 회차가 행을 새 계획으로 바꾸면 acknowledge가 stale을 돌려주고, 오류 없이 stale_superseded로 남긴다
  const 끼어듦 = { ...액션, 보내기: async (o) => {
    const x = await 액션.보내기(o);
    const db = new DatabaseSync(f.승인요청옵션.requestFile);
    db.prepare('UPDATE requests SET plan_hash=? WHERE post=?').run('d'.repeat(64), examples[0].post);
    db.close();
    return x;
  } };
  const r3 = await 자동.실행({ ...f.기본, 액션: 끼어듦 });
  assert.deepEqual(r3.notices.map(n => n.state), ['stale_superseded']);
  assert.deepEqual(r3.issues, []);
  assert.equal(요청행(f).notified, 0, '다른 계획의 행에 안내 완료를 적지 않았다');
});

const gone = ['02-gone-instagram', '03-gone-instagram', '04-gone-instagram'];
const 막힌목록 = (f) => ({ results: [...gone.map((itemId, i) => ({ state: 'resource_folder_in_use', episode: f.episode, itemId, postId: `GONEPOST0${i}` })),
  { state: 'resource_folder_in_use', episode: f.episode, itemId: ITEM, postId: examples[0].post }], awaitingNotice: [], issues: [] });
const 막힘감싼 = (f) => ({ ...승인요청, run: (o) => (o.write ? { results: [], awaitingNotice: [], issues: [] } : 막힌목록(f)) });
const 오류준비 = (code) => ({ ...폴더준비, 전용폴더확보: async (o) => {
  if (gone.includes(o.itemId)) throw Object.assign(new Error(`${o.itemId} 실패`), { code });
  return 폴더준비.전용폴더확보(o);
} });

test('GA4 · N8 — 항목 고유 오류(duplicate_folder) 3건은 실패 상한에 세지 않아 1회차에 4번째가 바로 성공한다', async t => {
  const 감싼 = 막힘감싼;
  const f = fixture(t);
  for (const itemId of gone) 항목원고(f, itemId);
  const r = await 자동.실행({ ...f.기본, 승인요청: 감싼(f), 폴더준비: 오류준비('duplicate_folder') });
  assert.deepEqual(r.folders.map(x => [x.itemId, x.state, x.code]), [...gone.map(id => [id, 'folder_failed', 'duplicate_folder']), [ITEM, 'folder_ready', undefined]]);
  assert.notEqual(해석폴더(f.repo, f.episode, f.draft), f.옛폴더);
  assert.equal(자동.인프라장애인가(Object.assign(new Error('x'), { code: 'duplicate_folder' })), false);
  for (const code of ['drive_file_resource_unsupported', 'draft_invalid', 'draft_missing', 'draft_changed_during_prepare', 'folder_owner_mismatch', 'draft_busy', 'folder_not_empty']) {
    assert.equal(자동.인프라장애인가({ code }), false, code);
  }
  for (const e of [{ code: 'drive_unreachable' }, { code: 'drive_http_503' }, { code: 'drive_auth_failed' }, { code: 'drive_token_expired' }, { code: 'drive_timeout' },
    { code: 'folder_create_failed' }, { code: 'ECONNRESET' }, { code: 'ETIMEDOUT' }, new TypeError('fetch failed')]) {
    assert.equal(자동.인프라장애인가(e), true, JSON.stringify(e.code || e.message));
  }
});

test('GA4 · N8 — 인프라 장애 3건으로 실패 상한을 채워도 2회차에는 실패 이력 없는 4번째를 맨 먼저 시도해 성공하고, 실패 이력을 누적 · 청소한다', async t => {
  const 감싼 = 막힘감싼;
  const g = fixture(t);
  for (const itemId of gone) 항목원고(g, itemId);
  const r1 = await 자동.실행({ ...g.기본, 승인요청: 감싼(g), 폴더준비: 오류준비('drive_unreachable') });
  assert.deepEqual(r1.folders.map(x => [x.itemId, x.state]), [...gone.map(id => [id, 'folder_failed']), [ITEM, '다음 회차(실패 상한)']]);
  const 이력 = 승인요청.folderFailures(g.승인요청옵션.requestFile);
  assert.deepEqual([...이력.keys()].sort(), gone.map(id => `${g.episode}/${id}/${g.옛폴더}`).sort());
  const r2 = await 자동.실행({ ...g.기본, 승인요청: 감싼(g), 폴더준비: 오류준비('drive_unreachable') });
  assert.deepEqual(r2.folders[0].itemId, ITEM);
  assert.deepEqual(r2.folders.map(x => x.state), ['folder_ready', 'folder_failed', 'folder_failed', 'folder_failed']);
  assert.deepEqual([...승인요청.folderFailures(g.승인요청옵션.requestFile).values()].map(x => x.failCount), [2, 2, 2]);
  // GB4 · CB2 — 이번 회차에 검사하지 않은 편(--편 범위 밖 · 결과 없음)이나 점검 오류가 난 편의 실패 이력은 지우지 않는다
  const 판정만 = (issues = [], 항목들 = [ITEM]) => ({ ...승인요청, run: () => ({ results: 항목들.map((itemId, i) => ({ episode: g.episode, itemId, postId: `P${i}`, state: 'previously_prepared' })), awaitingNotice: [], issues }) });
  await 자동.실행({ ...g.기본, 승인요청: { ...승인요청, run: () => ({ results: [], awaitingNotice: [], issues: [] }) } });
  assert.equal(승인요청.folderFailures(g.승인요청옵션.requestFile).size, 3, '결과가 없는(검사하지 않은) 편은 청소하지 않는다');
  await 자동.실행({ ...g.기본, episodes: ['99-다른편'], 승인요청: 판정만() });
  assert.equal(승인요청.folderFailures(g.승인요청옵션.requestFile).size, 3, '--편 범위 밖 편은 청소하지 않는다');
  await 자동.실행({ ...g.기본, 승인요청: 판정만([{ episode: g.episode, reason: '게시결과.json을 읽지 못했어요.' }]) });
  assert.equal(승인요청.folderFailures(g.승인요청옵션.requestFile).size, 3, '점검 오류가 난 편은 청소하지 않는다');
  // GA9(r2) — 같은 편이라도 이번 회차에 판정하지 않은(기간 밖) 릴스의 실패 이력은 --시작 유무와 상관없이 지우지 않는다
  await 자동.실행({ ...g.기본, 승인요청: 판정만() });
  assert.equal(승인요청.folderFailures(g.승인요청옵션.requestFile).size, 3, '--시작 회차: 판정하지 않은 같은 편 옛 릴스 이력은 남는다');
  await 자동.실행({ ...g.기본, since: undefined, 승인요청: 판정만() });
  assert.equal(승인요청.folderFailures(g.승인요청옵션.requestFile).size, 3, '--시작 생략 회차도 판정하지 않은 같은 편 옛 릴스 이력은 남는다');
  // GA5(r2) — --시작을 주어도 이번 회차에 검사해 해결된(막힌 목록에 없는) 키는 청소한다
  await 자동.실행({ ...g.기본, 승인요청: 판정만([], [ITEM, gone[0]]) });
  assert.deepEqual([...승인요청.folderFailures(g.승인요청옵션.requestFile).keys()].sort(), gone.slice(1).map(id => `${g.episode}/${id}/${g.옛폴더}`).sort());
  // 점검 오류 없이 검사한 키 가운데 막힌 목록에서 빠진 키는 모두 청소한다 · 실패 이력 장부 오류는 A단계를 멈추지 않는다
  await 자동.실행({ ...g.기본, since: undefined, 승인요청: 판정만([], [ITEM, ...gone]) });
  assert.equal(승인요청.folderFailures(g.승인요청옵션.requestFile).size, 0);
  const 고장 = { ...감싼(g), folderFailures: () => { throw new Error('장부 고장'); }, recordFolderFailure: () => { throw new Error('장부 고장'); }, clearFolderFailure: () => { throw new Error('장부 고장'); }, pruneFolderFailures: () => { throw new Error('장부 고장'); } };
  const r3 = await 자동.실행({ ...g.기본, 승인요청: 고장, 폴더준비: 오류준비('duplicate_folder') });
  assert.equal(r3.folders.length, 4);
  assert(r3.issues.some(i => i.단계 === '폴더 실패 이력'));
});

test('GA5 · N9 — 텔레그램 답장은 정형 관문만 거쳐 고객 이름 · 파일 경로 · 원시 예외 글을 싣지 않는다(로컬 state에는 가린 근거)', async t => {
  const 경로 = '/home/someone/고객_김민지/비공개.json';
  for (const 종류 of ['시작안함', '승인기록실패', '등록불확실', '흔적실패', '완료']) {
    const 글 = 자동.안전답장(종류, { episode: EP, keyword: 'PDF', code: 'D0123', state: 'registration_blocked' });
    assert.doesNotMatch(글, /김민지|\/home|비공개/);
  }
  // 정형 칸이 모양에 맞지 않으면 그 값을 싣지 않는다
  const 나쁨 = 자동.안전답장('등록불확실', { episode: `../${경로}`, keyword: '고객 김민지 /home', state: `x ${경로}` });
  assert.doesNotMatch(나쁨, /김민지|\/home/);
  assert.match(나쁨, /· 편: \?\n· 키워드: \?\n· 상태: unknown/);
  assert.throws(() => 자동.안전답장('아무거나', {}), /정해지지 않은/);
  assert.match(자동.안전답장('흔적실패', { episode: EP, keyword: 'PDF', code: 'D0123' }), /· 까닭: 게시결과 파일 기록에 실패했어요\. 이 PC의 실행 로그를 확인해 주세요\./);

  const f = fixture(t);
  const 원고 = read(f.draft); delete 원고._첫DM.등록; fs.writeFileSync(f.draft, JSON.stringify(원고, null, 2) + '\n');
  await 자동.실행(f.기본);
  const it = 결정(f, 'approved');
  const 답들 = () => f.tg.호출.filter(c => c.method === 'sendMessage').slice(1).map(c => c.body.text);
  // 승인 기록 실패(예외 글에 고객 이름 · 경로)
  const r = await 자동.실행({ ...f.기본, approvePlan: () => { throw new Error(`EACCES: ${경로} 고객 김민지 원고`); }, recordAndRegister: async () => { throw new Error('부르면 안 됨'); } });
  assert.deepEqual(r.executed.map(e => e.status), ['failed']);
  assert.match(상태읽기(f).items[it.token].result?.error || '', /김민지/, '로컬 state에는 진단 근거가 남는다');
  const 답1 = 답들();
  assert.equal(답1.length, 1);
  assert.doesNotMatch(답1[0], /김민지|\/home|EACCES/);
  assert.match(답1[0], /승인 기록을 남기지 못했어요/);
});

for (const [이름, 등록] of [
  ['등록 불확실', (경로) => async () => ({ dm: { ok: false, state: 'needs_reconciliation', reason: 'manifest_conflict', error: `Talk 실패 고객 김민지 ${경로}` } })],
  ['등록 예외', (경로) => async () => { throw new Error(`EACCES: open '${경로}' 고객 김민지`); }],
  ['게시결과 기록 실패', (경로, f) => async () => { fs.rmSync(f.receipt); return { recorded: true, dm: { ok: true, state: 'registered', routing_code: 'D0123', catchup_verified: true } }; }],
]) {
  test(`GA5 — ${이름}의 답장도 정형 문구만 싣고 원시 예외 글 · 경로 · 고객 이름을 싣지 않는다`, async t => {
    const 경로 = '/home/someone/고객_김민지/비공개.json';
    const f = fixture(t);
    const 원고 = read(f.draft); delete 원고._첫DM.등록; fs.writeFileSync(f.draft, JSON.stringify(원고, null, 2) + '\n');
    await 자동.실행(f.기본);
    const it = 결정(f, 'approved');
    const r = await 자동.실행({ ...f.기본, approvePlan: () => {}, recordAndRegister: 등록(경로, f) });
    assert.deepEqual(r.executed.map(e => e.status), ['needs_reconciliation']);
    const 답 = f.tg.호출.filter(c => c.method === 'sendMessage').at(-1).body.text;
    assert.notEqual(답, f.tg.호출.find(c => c.method === 'sendMessage').body.text, '승인 카드가 아니라 실행 답장');
    assert.doesNotMatch(답, /김민지|\/home|EACCES|Talk 실패|ENOENT|reels-dm-auto-test|게시결과\.json'/, 답);
    assert.match(답, 이름 === '게시결과 기록 실패' ? /게시결과 파일 기록에 실패했어요/ : /자동으로 다시 시도하지 않아요/);
    // 로컬 state에는 가린 진단 근거가 남는다
    const 근거 = 상태읽기(f).items[it.token].result?.error || '';
    assert(근거.length > 0);
    assert.match(근거, 이름 === '게시결과 기록 실패' ? /게시결과 기록 실패/ : /김민지/);
    // 등록이 시작된 뒤 막힌 행은 committing 그대로(자동 재시도 · 되돌리기 없음)
    assert.equal(요청행(f).exec_status, 'committing');
  });
}

test('GA7 · N9 — 작업실 편 잠금은 임시 파일을 끝까지 쓴 뒤 link로 만들어, 쓰기 중 ENOSPC가 나도 빈 작업실_처리중.lock을 남기지 않는다', async t => {
  const f = fixture(t);
  const 게시 = path.dirname(f.receipt);
  const 잠금 = path.join(게시, '작업실_처리중.lock');
  const 남은것 = () => fs.readdirSync(게시).filter(x => /lock|\.tmp$/.test(x));
  const 공간없음 = () => Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
  // ① 내용 쓰기 중 ENOSPC
  const 진짜쓰기 = fs.writeFileSync;
  t.mock.method(fs, 'writeFileSync', function (대상, ...나머지) { if (typeof 대상 === 'number') throw 공간없음(); return 진짜쓰기.call(fs, 대상, ...나머지); });
  assert.throws(() => 자동.작업실잠금잡기(f.repo, f.episode), /ENOSPC/);
  fs.writeFileSync.mock.restore();
  assert.deepEqual(남은것(), []);
  // ② fsync 중 ENOSPC
  t.mock.method(fs, 'fsyncSync', () => { throw 공간없음(); });
  assert.throws(() => 자동.작업실잠금잡기(f.repo, f.episode), /ENOSPC/);
  fs.fsyncSync.mock.restore();
  assert.deepEqual(남은것(), []);
  // ③ link를 못 쓰는 파일시스템의 대안(wx)에서도 쓰기 실패면 잠금 파일을 지운다
  t.mock.method(fs, 'linkSync', () => { throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); });
  t.mock.method(fs, 'fsyncSync', function (fd) { if (fs.existsSync(잠금)) throw 공간없음(); });
  assert.throws(() => 자동.작업실잠금잡기(f.repo, f.episode), /ENOSPC/);
  fs.fsyncSync.mock.restore();
  assert.deepEqual(남은것(), []);
  const 대안 = 자동.작업실잠금잡기(f.repo, f.episode);
  fs.linkSync.mock.restore();
  assert.equal(JSON.parse(fs.readFileSync(잠금, 'utf8')).주인, '릴스DM자동연결');
  대안.풀기();
  // ④ 정상 — 잠금 내용이 온전하고, 이미 있으면 양보하며 남의 잠금을 지우지 않는다
  const 쥠 = 자동.작업실잠금잡기(f.repo, f.episode);
  const 내용 = JSON.parse(fs.readFileSync(잠금, 'utf8'));
  assert.equal(내용.주인, '릴스DM자동연결');
  assert.equal(typeof 내용.토큰, 'string');
  assert.throws(() => 자동.작업실잠금잡기(f.repo, f.episode), /작업실 예약이 이 편 게시결과를 처리 중/);
  assert.deepEqual(남은것(), ['작업실_처리중.lock']);
  쥠.풀기();
  assert.deepEqual(남은것(), []);
});

test('GA9 · N11 — 임시 폴더 밖의 미등록 독립 .git 복제본은 운영 기본 저장소가 아니라 isolation_required(코드 2)로 거절한다', async t => {
  const { execFileSync } = require('node:child_process');
  const tmp = path.join(publisher.REPO_ROOT, '.tmp');
  fs.mkdirSync(tmp, { recursive: true });
  const 복제본 = fs.mkdtempSync(path.join(tmp, 'reels-dm-clone-'));
  t.after(() => fs.rmSync(복제본, { recursive: true, force: true }));
  fs.mkdirSync(path.join(복제본, 'docs', '마케팅'), { recursive: true });
  execFileSync('git', ['init', '-q', 복제본]);
  // CA2 — 자식 CLI의 임시 폴더(TMPDIR · TEMP · TMP)와 HOME · USERPROFILE · LOCALAPPDATA를 새 격리 폴더로 준다.
  //   저장소 자체가 os.tmpdir() 아래인 환경에서도 이 격리 임시 폴더는 복제본을 품지 않으므로 「임시 폴더 밖」 조건이 성립하고,
  //   회귀가 나도 운영 액션 state · 요청 장부(실제 HOME 아래)에는 닿지 않는다
  const 격리 = fs.mkdtempSync(path.join(os.tmpdir(), 'reels-dm-ga9-'));
  t.after(() => fs.rmSync(격리, { recursive: true, force: true }));
  const 격리임시 = path.join(격리, 'tmp'), 격리집 = path.join(격리, 'home'), 격리앱 = path.join(격리, 'home', 'AppData', 'Local');
  for (const d of [격리임시, 격리앱]) fs.mkdirSync(d, { recursive: true });
  const 상대 = path.relative(fs.realpathSync(격리임시), fs.realpathSync(복제본));
  assert(상대.startsWith('..') || path.isAbsolute(상대), '격리 임시 폴더 밖');
  const 선택 = 자동.저장소고르기({ repo: 복제본, 운영사본: { 운영사본인가: () => false } }, {});
  assert.equal(선택.기본저장소, false);
  // 시험 표시 없이 실제 CLI로 — 액션 state · 요청 장부를 따로 주지 않았으니 시작하지 않는다
  const env = { ...process.env, HOME: 격리집, USERPROFILE: 격리집, LOCALAPPDATA: 격리앱, TMPDIR: 격리임시, TEMP: 격리임시, TMP: 격리임시 };
  for (const k of ['NODE_TEST_CONTEXT', 'SYNK_REELS_DM_AUTO', 'SYNK_SNS_MEDIA_FALLBACK_ROOT']) delete env[k];
  let 결과;
  try { execFileSync(process.execPath, [path.join(publisher.REPO_ROOT, 'tools', '릴스DM자동연결.js'), '--실행', '--저장소', 복제본, '--json'], { env, encoding: 'utf8' }); }
  catch (e) { 결과 = e; }
  assert(결과, '0으로 끝나면 안 된다');
  assert.equal(결과.status, 2);
  const 보고 = JSON.parse(결과.stdout);
  assert.equal(보고.refused, 'isolation_required');
  assert.match(보고.issues[0].reason, /별도 저장소/);
  // 격리한 HOME 아래에도 요청 장부 · 액션 state를 만들지 않았다
  assert.deepEqual(fs.readdirSync(격리집).filter((x) => x !== 'AppData'), []);
  // CA2 — 격리 LOCALAPPDATA 아래에도 액션 state 폴더(synk)를 만들지 않았다
  assert.equal(fs.existsSync(path.join(격리집, 'AppData', 'Local', 'synk')), false);
  assert.deepEqual(fs.readdirSync(격리앱), []);
});

// ── 12-06 v3 검수(auto-3p-t1-dm-v3-20261206) 회귀 ─────────────

const 승인초기화 = (f, it) => {
  const s = 상태읽기(f); s.items[it.token].status = 'approved'; delete s.items[it.token].exec; delete s.items[it.token].result; fs.writeFileSync(f.상태, JSON.stringify(s));
};
const 준비승인 = async (t) => {
  const f = fixture(t);
  const 원고 = read(f.draft); delete 원고._첫DM.등록; fs.writeFileSync(f.draft, JSON.stringify(원고, null, 2) + '\n');
  await 자동.실행(f.기본);
  const it = 결정(f, 'approved');
  return { f, it };
};

test('GB1 — approvePlan은 expectedPlanHash가 지금 계획 바이트와 다르면 승인 기록을 쓰지 않고 멈춘다', async t => {
  const { f, it } = await 준비승인(t);
  const planFile = it.meta.planFile;
  const 앞 = fs.readFileSync(planFile);
  assert.throws(() => publisher.approvePlan(planFile, [ITEM], 'x', { repoRoot: f.repo, mediaFallbackRoot: null, expectedPlanHash: 'Z'.repeat(64) }), /64자리/);
  assert.throws(() => publisher.approvePlan(planFile, [ITEM], 'x', { repoRoot: f.repo, mediaFallbackRoot: null, expectedPlanHash: 'e'.repeat(64) }), /계획 지문 불일치/);
  assert.deepEqual(fs.readFileSync(planFile), 앞, '승인 기록을 쓰지 않는다');
  const plan = publisher.approvePlan(planFile, [ITEM], 'x', { repoRoot: f.repo, mediaFallbackRoot: null, expectedPlanHash: it.fingerprint });
  assert(plan.items[0].approval);
});

test('GB1 — markCommitting 잠금을 기다리는 사이 계획.json이 바뀌면 approvePlan이 승인 · Talk 등록 없이 멈춘다', async t => {
  const { f, it } = await 준비승인(t);
  const 바꿈 = { ...승인요청, markCommitting: (...a) => {
    const r = 승인요청.markCommitting(...a);
    fs.appendFileSync(it.meta.planFile, ' '); // 검증을 마친 뒤 · committing 직후 바뀐 계획
    return r;
  } };
  const 등록호출 = [];
  const r = await 자동.실행({ ...f.기본, 승인요청: 바꿈, approvePlan: (...a) => publisher.approvePlan(...a), recordAndRegister: 성공등록(등록호출) });
  assert.deepEqual(r.executed.map(e => e.status), ['failed']);
  assert.match(r.executed[0].error, /계획 지문 불일치/);
  assert.equal(등록호출.length, 0, 'Talk 등록을 부르지 않는다');
  assert.equal(JSON.parse(fs.readFileSync(it.meta.planFile, 'utf8')).items[0].approval, null, '승인 기록이 없다');
  // GA3(r2) — Talk 등록 전이고 승인 기록이 없으므로 내 committing을 open으로 되돌린다
  assert.deepEqual([요청행(f).exec_status, 요청행(f).exec_token], ['open', null]);
  assert.equal(r.executed[0].released, true);
});

test('CB1 — markCommitting이 예외로 실패하면 외부 쓰기 전이므로 executing을 놓고(open) failed로 마감한다', async t => {
  const { f, it } = await 준비승인(t);
  const 터짐 = { ...승인요청, markCommitting: () => { throw new Error('SQLITE_BUSY'); } };
  let 승인수 = 0;
  const r = await 자동.실행({ ...f.기본, 승인요청: 터짐, approvePlan: () => { 승인수++; }, recordAndRegister: async () => { throw new Error('부르면 안 됨'); } });
  assert.equal(승인수, 0);
  assert.deepEqual(r.executed.map(e => e.status), ['failed']);
  assert.deepEqual([요청행(f).exec_status, 요청행(f).exec_token], ['open', null]);
  // 놓았으니 다음 승인으로 다시 실행할 수 있다
  승인초기화(f, it);
  const r2 = await 자동.실행({ ...f.기본, approvePlan: (...a) => publisher.approvePlan(...a), recordAndRegister: 성공등록([]) });
  assert.deepEqual(r2.executed.map(e => e.status), ['done']);
});

test('GB7 — Talk 등록 뒤 markApplied가 실패하면 done으로 조용히 닫지 않고 needs_reconciliation(등록 코드 포함)으로 마감한다', async t => {
  const { f } = await 준비승인(t);
  for (const 실패 of [() => ({ ok: false, reason: 'stale' }), () => { throw new Error('SQLITE_BUSY'); }]) {
    const 감싼 = { ...승인요청, markApplied: 실패 };
    const r = await 자동.실행({ ...f.기본, 승인요청: 감싼, approvePlan: (...a) => publisher.approvePlan(...a), recordAndRegister: 성공등록([]) });
    assert.deepEqual(r.executed.map(e => [e.status, e.code]), [['needs_reconciliation', 'D0123']]);
    assert.match(r.executed[0].error, /registered D0123 — 요청 장부를 applied로 바꾸지 못했어요/);
    assert.equal(요청행(f).exec_status, 'committing');
    const 답 = f.tg.호출.filter(c => c.method === 'sendMessage').at(-1).body.text;
    assert.match(답, /자동으로 끝내지 못했어요/);
    assert.doesNotMatch(답, /SQLITE|stale/);
    // 두 번째 경우를 위해 같은 요청을 다시 시작 전 상태로 돌린다(시험 전용)
    const db = new DatabaseSync(f.승인요청옵션.requestFile);
    db.prepare("UPDATE requests SET exec_status='open', exec_token=NULL, claimed_at=NULL WHERE post=?").run(examples[0].post);
    db.close();
    const plan = read(Object.values(상태읽기(f).items)[0].meta.planFile); plan.items[0].approval = null;
    fs.writeFileSync(Object.values(상태읽기(f).items)[0].meta.planFile, JSON.stringify(plan, null, 2) + '\n');
    const it = Object.values(상태읽기(f).items)[0];
    // 계획 바이트가 바뀌었으니 장부 지문 · 승인 카드 지문을 새 바이트로 맞춘다(시험 전용)
    const 새지문 = createHash('sha256').update(fs.readFileSync(it.meta.planFile)).digest('hex');
    const db2 = new DatabaseSync(f.승인요청옵션.requestFile);
    const 행 = db2.prepare('SELECT card FROM requests WHERE post=?').get(examples[0].post);
    db2.prepare('UPDATE requests SET plan_hash=?, card=? WHERE post=?').run(새지문, JSON.stringify({ ...JSON.parse(행.card), planHash: 새지문 }), examples[0].post);
    db2.close();
    const s = 상태읽기(f); const 항목 = s.items[it.token];
    항목.status = 'approved'; delete 항목.exec; delete 항목.result; 항목.fingerprint = 새지문; 항목.meta.planHash = 새지문;
    fs.writeFileSync(f.상태, JSON.stringify(s));
  }
});

test('GB8 — 텔레그램 발송 다듬기가 바꾸는 지시어([[as_document]] · MEDIA:)나 글 한도(3,900자)를 넘는 카드는 보내지 않고 거부한다', () => {
  const 카드 = { episode: EP, account: 'yuhobuilds-instagram', url: `https://www.instagram.com/p/${examples[0].post}/`, keyword: 'PDF',
    resources: ['https://synk.im/prompts/'], message: '자료를 보내 드려요', publicReply: null, planHash: 'a'.repeat(64) };
  const { 본문다듬기 } = require('../tools/lib/텔레그램보내기');
  const 정상 = 자동.안내글(카드);
  assert.equal(본문다듬기(정상), 정상, '정상 카드는 발송 문구와 100% 같다');
  for (const 나쁨 of ['자료 [[as_document]] 받기', '[[audio_as_voice]]', 'MEDIA: /etc/passwd', '[[as_doc[[as_document]]ument]]']) {
    assert.throws(() => 자동.안내글({ ...카드, message: 나쁨 }), /승인 화면과 문구가 달라짐/, 나쁨);
    assert.throws(() => 자동.안내글({ ...카드, publicReply: 나쁨 }), /승인 화면과 문구가 달라짐/, 나쁨);
  }
  assert.throws(() => 자동.안내글({ ...카드, message: '가'.repeat(3800) }), /승인 화면과 문구가 달라짐/);
});

// ── 12-06 v4 검수(auto-3p-t1-dm-v4-20261206) 회귀 ─────────────

/** 시험 전용 — 계획.json을 고친 뒤 요청 장부(plan_hash · card)와 액션 state(fingerprint · meta.planHash)의 지문을 새 바이트로 맞춘다 */
function 계획고쳐맞춤(f, it, 고침, 카드고침 = () => {}) {
  const planFile = it.meta.planFile;
  const plan = read(planFile);
  고침(plan);
  fs.writeFileSync(planFile, JSON.stringify(plan, null, 2) + '\n');
  const 새지문 = createHash('sha256').update(fs.readFileSync(planFile)).digest('hex');
  const db = new DatabaseSync(f.승인요청옵션.requestFile);
  try {
    const 행 = db.prepare('SELECT card FROM requests WHERE post=?').get(examples[0].post);
    const card = { ...JSON.parse(행.card), planHash: 새지문 };
    카드고침(card);
    db.prepare('UPDATE requests SET plan_hash=?, card=? WHERE post=?').run(새지문, JSON.stringify(card), examples[0].post);
  } finally { db.close(); }
  const s = 상태읽기(f); const 항목 = s.items[it.token];
  항목.status = 'approved'; delete 항목.exec; delete 항목.result; 항목.fingerprint = 새지문; 항목.meta.planHash = 새지문;
  fs.writeFileSync(f.상태, JSON.stringify(s));
  return 새지문;
}

test('GA1 — markCommitting 잠금을 기다리는 사이 dm-폴더.json이 다른 폴더(A→B)로 바뀌면 approvePlan · Talk 등록 없이 안전 중단한다', async t => {
  const { f, it } = await 준비승인(t);
  assert(fs.existsSync(곁파일(f.draft)), '전용 폴더 곁 파일이 있다');
  const 곁글 = fs.readFileSync(곁파일(f.draft), 'utf8');
  const 바꿈 = { ...승인요청, markCommitting: (...a) => {
    const r = 승인요청.markCommitting(...a);
    fs.writeFileSync(곁파일(f.draft), JSON.stringify({ ...JSON.parse(곁글), folder_id: 'OTHERFOLDER_0002' }, null, 2) + '\n');
    return r;
  } };
  let 승인수 = 0;
  const 등록호출 = [];
  const r = await 자동.실행({ ...f.기본, 폴더준비안함: true, 승인요청: 바꿈, approvePlan: () => { 승인수++; }, recordAndRegister: 성공등록(등록호출) });
  assert.deepEqual(r.executed.map(e => e.status), ['failed']);
  assert.match(r.executed[0].error, /승인 직전 전용 자료 폴더 기록/);
  assert.deepEqual([승인수, 등록호출.length], [0, 0], 'approvePlan · Talk 등록을 부르지 않는다');
  // GA3(r2) — Talk 등록 전 실패라 committing에 고착되지 않고 open으로 풀린다
  assert.deepEqual([요청행(f).exec_status, 요청행(f).exec_token], ['open', null]);
  assert.equal(read(it.meta.planFile).items[0].approval, null);
  // 다음 회차 — 바뀐 폴더(B)로 새 계획을 준비 · 새 승인 카드를 보내고, 승인하면 새 계획으로 승인 · 등록까지 마친다
  const r2 = await 자동.실행({ ...f.기본, 폴더준비안함: true, approvePlan: (...a) => publisher.approvePlan(...a), recordAndRegister: 성공등록(등록호출) });
  const 새안내 = r2.notices.filter(n => n.state === 'sent');
  assert.equal(새안내.length, 1, JSON.stringify(r2.notices));
  assert.notEqual(새안내[0].planHash, it.fingerprint, '새 계획 지문');
  const 새 = 결정(f, 'approved');
  assert.equal(read(새.meta.planFile).items[0].dm.resource.folder_id, 'OTHERFOLDER_0002', '새 계획은 바뀐 폴더를 쓴다');
  const r3 = await 자동.실행({ ...f.기본, 폴더준비안함: true, approvePlan: (...a) => publisher.approvePlan(...a), recordAndRegister: 성공등록(등록호출) });
  assert.deepEqual(r3.executed.map(e => [e.status, e.code]), [['done', 'D0123']], JSON.stringify(r3.issues));
  assert.equal(등록호출.length, 1);
  assert.equal(등록호출[0].planFile, 새.meta.planFile);
  assert(read(새.meta.planFile).items[0].approval, '새 계획에 승인 기록');
  assert.equal(요청행(f).exec_status, 'applied');
});

test('GA3(r2) — approvePlan이 승인 기록을 남긴 뒤 실패하면 committing을 되돌리지 않고, ④ 진입 뒤(Talk 등록 불확실)에도 되돌리지 않는다', async t => {
  const { f, it } = await 준비승인(t);
  // 승인 기록은 남기고 예외(예: 미리보기 .md 쓰기 실패)
  const r = await 자동.실행({ ...f.기본, approvePlan: (...a) => { publisher.approvePlan(...a); throw new Error('md 쓰기 실패'); }, recordAndRegister: async () => { throw new Error('부르면 안 됨'); } });
  assert.deepEqual(r.executed.map(e => e.status), ['failed']);
  assert(read(it.meta.planFile).items[0].approval, '승인 기록이 있다');
  assert.equal(요청행(f).exec_status, 'committing', '승인 기록이 있으면 되돌리지 않는다');
  assert(r.issues.some(i => /approval_recorded/.test(i.reason)));
  // 직접 불러도 남의 토큰 · 다른 지문 · 승인 기록이 있으면 되돌리지 않는다
  const file = f.승인요청옵션.requestFile, reg = { registrationRoot: f.승인요청옵션.registrationRoot };
  assert.deepEqual(승인요청.releaseCommittingBeforeExternalWrite(it.meta.postId, it.fingerprint, 'other-token', file, reg), { ok: false, reason: 'committing' });
  assert.deepEqual(승인요청.releaseCommittingBeforeExternalWrite(it.meta.postId, 'f'.repeat(64), it.token, file, reg), { ok: false, reason: 'stale' });
  assert.deepEqual(승인요청.releaseCommittingBeforeExternalWrite(it.meta.postId, it.fingerprint, it.token, file, reg), { ok: false, reason: 'approval_recorded' });
});

test('GA3(r2) — Talk 등록(④)에 들어간 뒤 결과가 불확실하면 committing 그대로 둔다', async t => {
  const { f } = await 준비승인(t);
  const r = await 자동.실행({ ...f.기본, approvePlan: () => {}, recordAndRegister: async () => ({ dm: { ok: false, state: 'registration_blocked' } }) });
  assert.deepEqual(r.executed.map(e => e.status), ['needs_reconciliation']);
  assert.equal(요청행(f).exec_status, 'committing');
});

test('GA6(r2) — 승인 직전 폴더 재대조 · approvePlan은 곁 파일 잠금 안에서 하고, 잠금이 잡혀 있으면 승인 없이 멈추고 committing을 푼다', async t => {
  const { f, it } = await 준비승인(t);
  const 잠긴때 = [];
  const approvePlan = (...a) => {
    const 잠금 = OS잠금(폴더준비.원고잠금경로(f.repo, f.episode, f.기본.게시결과잠금폴더), { 기다림ms: 0 });
    잠긴때.push(Boolean(잠금.busy)); if (!잠금.busy) 잠금.풀기();
    return publisher.approvePlan(...a);
  };
  // 다른 회차가 곁 파일 잠금을 쥐고 있으면 승인하지 않는다
  fs.mkdirSync(f.기본.게시결과잠금폴더, { recursive: true });
  const 남의잠금 = OS잠금(폴더준비.원고잠금경로(f.repo, f.episode, f.기본.게시결과잠금폴더), { 기다림ms: 0 });
  let r;
  try {
    r = await 자동.실행({ ...f.기본, 폴더준비: { ...폴더준비, 곁파일잠금으로: (o, 일) => 폴더준비.곁파일잠금으로({ ...o, 기다림ms: 0 }, 일) }, approvePlan, recordAndRegister: async () => { throw new Error('부르면 안 됨'); } });
  } finally { 남의잠금.풀기(); }
  assert.deepEqual(r.executed.map(e => e.status), ['failed']);
  assert.match(r.executed[0].error, /잠금을 잡지 못했어요/);
  assert.deepEqual(잠긴때, []);
  assert.equal(요청행(f).exec_status, 'open');
  // 잠금이 비면 재대조 · approvePlan을 잠금 안에서 하고, Talk 등록은 잠금 밖에서 승인된 계획으로 한다
  승인초기화(f, it);
  const 등록때 = [];
  const r2 = await 자동.실행({ ...f.기본, approvePlan, recordAndRegister: async (...a) => {
    const 잠금 = OS잠금(폴더준비.원고잠금경로(f.repo, f.episode, f.기본.게시결과잠금폴더), { 기다림ms: 0 });
    등록때.push(Boolean(잠금.busy)); if (!잠금.busy) 잠금.풀기();
    return 성공등록([])(...a);
  } });
  assert.deepEqual(r2.executed.map(e => e.status), ['done'], JSON.stringify(r2.issues));
  assert.deepEqual(잠긴때, [true], 'approvePlan은 곁 파일 잠금 안');
  assert.deepEqual(등록때, [false], 'Talk 등록은 잠금 밖');
});

test('GA4 · CA6 — 구형 계획의 dm-folder-override 의존(dm-폴더.json)은 줄끝이 CRLF로 바뀌어도 승인을 막지 않는다(폴더 일치는 대조 · 재평가가 본다)', async t => {
  const { f, it } = await 준비승인(t);
  const 곁 = 곁파일(f.draft);
  const 곁바이트 = fs.readFileSync(곁);
  const 의존 = { role: 'dm-folder-override', path: `docs/마케팅/${f.episode}/게시/${ITEM}/dm-폴더.json`, bytes: 곁바이트.length,
    sha256: createHash('sha256').update(곁바이트).digest('hex') };
  계획고쳐맞춤(f, it, (plan) => { plan.items[0].dependencies.push(의존); });
  fs.writeFileSync(곁, String(곁바이트).replace(/\n/g, '\r\n'));
  // 같은 경로가 다른 역할이었다면 바이트 변경으로 잡힌다(경로는 제대로 풀린다) — 구형 역할만 뺀다
  assert.deepEqual(publisher.verifyDependencies({ dependencies: [{ ...의존, role: 'article' }] }, { repoRoot: f.repo, mediaFallbackRoot: null }),
    [`${의존.path}: 내용 변경`]);
  // GA1(r2) — 기본(수동 --게시확인 · --DM등록재개)은 구형 역할도 바이트를 비교하고, 자동 경로만 명시 옵션으로 뺀다
  assert.deepEqual(publisher.verifyDependencies({ dependencies: [의존] }, { repoRoot: f.repo, mediaFallbackRoot: null }), [`${의존.path}: 내용 변경`]);
  assert.deepEqual(publisher.verifyDependencies({ dependencies: [의존] }, { repoRoot: f.repo, mediaFallbackRoot: null, ignoreLegacyDmFolderOverride: 'yes' }), [`${의존.path}: 내용 변경`]);
  assert.deepEqual(publisher.verifyDependencies({ dependencies: [의존] }, { repoRoot: f.repo, mediaFallbackRoot: null, ignoreLegacyDmFolderOverride: true }), []);
  assert.throws(() => publisher.approvePlan(it.meta.planFile, [ITEM], 'x', { repoRoot: f.repo, mediaFallbackRoot: null }), /dm-폴더\.json: 내용 변경/);
  assert.equal(publisher.LEGACY_DM_FOLDER_OVERRIDE_ROLE, require('../tools/lib/릴스DM계획').DM_FOLDER_OVERRIDE_ROLE);
  const 등록호출 = [];
  const r = await 자동.실행({ ...f.기본, 폴더준비안함: true, approvePlan: (...a) => publisher.approvePlan(...a), recordAndRegister: 성공등록(등록호출) });
  assert.deepEqual(r.executed.map(e => e.status), ['done'], JSON.stringify(r.issues));
  assert.equal(등록호출.length, 1);
  assert.equal(등록호출[0].options.ignoreLegacyDmFolderOverride, true, '자동 경로만 Talk 등록 확인에도 명시 옵션을 넘긴다');
});

test('GA5 — 이전 버전이 지시어([[as_document]])를 가린 채 보낸 구형 카드는 C단계 승인 실행에서 approvePlan 전에 failed로 막는다', async t => {
  const { f, it } = await 준비승인(t);
  const 나쁜문구 = '자료를 보내 드려요 [[as_document]]';
  계획고쳐맞춤(f, it, (plan) => { plan.items[0].dm.message = 나쁜문구; }, (card) => { card.message = 나쁜문구; });
  let 승인수 = 0;
  const 실행만 = { ...승인요청, run: (o) => (o.write ? { results: [], awaitingNotice: [], issues: [] } : 승인요청.run(o)) };
  const r = await 자동.실행({ ...f.기본, 폴더준비안함: true, 승인요청: 실행만, approvePlan: () => { 승인수++; }, recordAndRegister: async () => { throw new Error('부르면 안 됨'); } });
  assert.deepEqual(r.executed.map(e => e.status), ['failed']);
  assert.match(r.executed[0].error, /승인 화면과 문구가 달라짐|텔레그램에서 바뀌어/);
  assert.equal(승인수, 0);
  assert.equal(요청행(f).exec_status, 'open', '외부 쓰기 전이라 executing을 놓는다');
  // 장부 카드와 계획의 DM 문구가 다르면(승인 화면 ≠ 등록할 문구) 역시 막는다
  계획고쳐맞춤(f, it, (plan) => { plan.items[0].dm.message = '계획에만 있는 문구'; }, (card) => { card.message = '카드에만 있는 문구'; });
  const r2 = await 자동.실행({ ...f.기본, 폴더준비안함: true, 승인요청: 실행만, approvePlan: () => { 승인수++; }, recordAndRegister: async () => { throw new Error('부르면 안 됨'); } });
  assert.deepEqual(r2.executed.map(e => e.status), ['failed']);
  assert.match(r2.executed[0].error, /승인 카드의 문구가 계획의 DM 문구와 달라요/);
  assert.equal(승인수, 0);
});

test('GA7 — 요청대조는 plan_hash가 빈 옛 행도 카드의 planHash로 인정하고(claimExecution과 같은 판정), 다른 plan_hash는 막는다', async t => {
  const { f, it } = await 준비승인(t);
  const m = it.meta;
  const file = f.승인요청옵션.requestFile;
  const db = new DatabaseSync(file);
  db.prepare("UPDATE requests SET plan_hash='' WHERE post=?").run(m.postId);
  db.close();
  assert.deepEqual(승인요청.claimExecution(m.postId, m.planHash, 'tok-ga7', file), { ok: true });
  const 대상 = { postId: m.postId, episode: m.episode, itemId: m.itemId, planHash: m.planHash, planFile: m.planFile, token: 'tok-ga7' };
  assert.equal(요청행(f).plan_hash, '');
  assert.equal(자동.요청대조(file, 대상), null);
  assert.equal(자동.요청대조(file, { ...대상, planHash: 'f'.repeat(64) }), '요청 장부의 게시물 · 계획 지문이 승인한 요청과 달라요.');
});

test('CA4 — approvePlan은 UTF-8 BOM이 붙은 계획도 읽어 승인한다', async t => {
  const { f, it } = await 준비승인(t);
  const planFile = it.meta.planFile;
  fs.writeFileSync(planFile, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), fs.readFileSync(planFile)]));
  const plan = publisher.approvePlan(planFile, [ITEM], 'BOM 시험', { repoRoot: f.repo, mediaFallbackRoot: null });
  assert(plan.items[0].approval);
  assert(read(planFile).items[0].approval);
});

test('준비표 없이 손으로 올린 편은 DM 후보 점검에서 조용히 넘긴다 — 매 회차 ENOENT를 사람 몫으로 내지 않는다(12-12)', t => {
  const { inspectEpisode } = require('../tools/lib/릴스DM후보');
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-dm-noprep-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const dir = path.join(repo, 'docs', '마케팅', 'ORIG5_손게시_20261210', '게시');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '게시결과.json'), JSON.stringify({ 판: [{ 계정: 'pulse-instagram', 상태: '게시됨', 주소: 'https://www.instagram.com/reel/DgABCDEFGHI/', 방법: 'ego' }] }));
  assert.deepEqual(inspectEpisode(repo, 'ORIG5_손게시_20261210', { mediaFallbackRoot: null }), { candidates: [], issues: [] });
});
