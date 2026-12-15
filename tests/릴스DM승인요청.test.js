'use strict';

const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { promisify } = require('node:util');
const { run, acknowledge } = require('../tools/릴스DM승인요청');
const publisher = require('../tools/lib/sns-publisher');

const examples = [
  { episode: 'yuhobuilds_PDF사용량_20261121', keyword: 'PDF', post: 'DgNDlDdPz79', anchor: 'pdf-to-text',
    publishedAt: '2026-11-26T12:00:00.000Z', observedAt: '2026-11-26T12:01:30.000Z',
    job: '4adb0b729483b76f879b8f53b6ca1e990b026a665d1ed9f43f2e4c431ef0c3dd', draftId: 'a7c445b0-f5fe-48f4-bfe7-96bca2d46fac' },
  { episode: 'yuhobuilds_받아쓰기_20261123', keyword: '받아쓰기', post: 'DgPoYb0zGay', anchor: 'audio-to-text-local',
    publishedAt: '2026-11-27T12:00:00.000Z', observedAt: '2026-11-27T12:01:35.000Z',
    job: '31c3a6f529f4f4a0def82f5e25bb322bcfda0f192e9b7182df8c4013ae9b936d', draftId: 'fc0ac378-19b6-42c7-bc58-3db95d7f2baa' },
];
const itemId = '01-yuhobuilds-instagram';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const save = (file, object) => fs.writeFileSync(file, JSON.stringify(object), 'utf8');
const sampleReceipts = ex => ({
  판: [{
    계정: 'yuhobuilds-instagram',
    상태: '게시됨',
    시각: ex.publishedAt,
    방법: '작업실',
    작업: ex.job,
    지문: '',
    편ID: ex.episode,
    원고ID: ex.draftId,
    주소: `https://www.instagram.com/reel/${ex.post}/`,
    게시관측시각: ex.observedAt,
    플랫폼: 'instagram',
    게시물ID: ex.post,
  }],
});

function fixture(t) {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-30T12:00:00+09:00') });
  const tmp = path.join(publisher.REPO_ROOT, '.tmp');
  fs.mkdirSync(tmp, { recursive: true });
  const repo = fs.mkdtempSync(path.join(tmp, 'reels-dm-test-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const marketing = path.join(repo, 'docs', '마케팅');
  function copy(relative) {
    const file = path.join(marketing, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(path.join(publisher.REPO_ROOT, 'docs', '마케팅', relative), file);
    return file;
  }
  copy('sns-계정.json');
  copy('맞춤도구/prompts/프롬프트.json');
  const files = examples.map(ex => {
    const { episode } = ex;
    const publication = path.join(episode, '게시');
    const draft = copy(path.join(publication, itemId, '원고.json'));
    const schedule = read(copy(path.join(publication, '준비.json')));
    copy(path.join(publication, '프롬프트_초안.json'));
    // 게시결과.json은 기록 전용 경로(records-check)이므로 실제 저장소 파일을 읽지 않고 고정 표본을 쓴다.
    const receipt = path.join(marketing, publication, '게시결과.json');
    const receipts = sampleReceipts(ex);
    const instagram = receipts.판[0];
    // CI 사본에는 대용량 영상이 없다. 원고·계정·준비 표는 실제 두 편에서 읽고
    // 각 영상과 그 영상에 대응하는 영수증 지문은 시험 바이트로 채운다.
    const video = path.join(repo, schedule.판.find(row => row.계정 === instagram.계정).파일);
    const bytes = Buffer.from('CI test media: ' + episode);
    fs.writeFileSync(video, bytes);
    instagram.지문 = createHash('sha256').update(bytes).digest('hex');
    save(receipt, receipts);
    return { draft, receipt, video, hash: instagram.지문 };
  });
  const options = {
    repo, episodes: examples.map(e => e.episode),
    requestFile: path.join(repo, 'private', 'requests.sqlite'),
    registrationRoot: path.join(repo, 'private', 'registration'),
    bundleRoot: path.join(repo, '.tmp', 'plans'),
    historyFor: () => null, // 두 개별 예약이 등록되기 전 시점을 재생한다.
  };
  return { files, options };
}

test('게시된 두 편은 각자 약속한 자료와 주소로 승인 전 계획을 한 번씩만 준비한다', t => {
  const { files, options } = fixture(t);
  const preview = run(options);
  assert.deepEqual(preview.issues, []);
  assert.deepEqual(preview.results.map(r => r.state), ['eligible', 'eligible']);
  assert.equal(preview.prepared.length, 0);
  assert(!fs.existsSync(options.requestFile));
  assert(!fs.existsSync(options.bundleRoot));

  const first = run({ ...options, write: true });
  assert.deepEqual(first.issues, []);
  assert.equal(first.prepared.length, 2);
  assert.equal(first.awaitingNotice.length, 2);
  for (const [i, card] of first.prepared.entries()) {
    const expected = examples[i];
    const target = 'https://synk.im/prompts/#' + expected.anchor;
    assert.equal(card.episode, expected.episode);
    assert.equal(card.postId, expected.post);
    assert.equal(card.keyword, expected.keyword);
    assert.equal(new URL(card.url).pathname.split('/')[2], expected.post);
    assert(card.resources.includes(target), JSON.stringify(card.resources));
    const plan = read(card.planFile);
    assert.equal(plan.schema, 'synk-sns-publish-plan/v1');
    assert.equal(plan.items.length, 1);
    const [item] = plan.items;
    assert.equal(item.id, itemId);
    assert.equal(item.account, '@yuhobuilds');
    assert.equal(item.dm.keyword, expected.keyword);
    assert(item.dm.message.includes(target));
    assert.equal(item.dm.message.includes("그만 받으려면 '중단'"), false);
    assert.equal(item.dependencies.find(d => d.role === 'video').sha256, files[i].hash);
    assert.equal(item.approval, null);
    assert.deepEqual(publisher.verifyDependencies(item, { repoRoot: options.repo }), []);
    assert.equal(fs.existsSync(publisher.resultFileFor(card.planFile)), false);
  }
  const prior = first.prepared.map(card => fs.readFileSync(card.planFile));
  for (const write of [true, false]) {
    const again = run({ ...options, write });
    assert.deepEqual(again.issues, []);
    assert.deepEqual(again.prepared, []);
    assert.deepEqual(again.results.map(r => r.state), ['previously_prepared', 'previously_prepared']);
    assert.deepEqual(again.awaitingNotice.map(card => card.postId), examples.map(e => e.post));
    assert.deepEqual(again.results.map(r => fs.readFileSync(r.planFile)), prior);
  }
  const [pdf, stt] = first.prepared;
  // GA3 — 다른 계획 지문의 안내 완료는 적지 않고 stale로 돌려준다(행을 바꾸지 않는다)
  assert.deepEqual(acknowledge(pdf.postId, stt.planHash, options.requestFile), { ok: false, stale: true });
  acknowledge(pdf.postId, pdf.planHash, options.requestFile);
  assert.deepEqual(run(options).awaitingNotice.map(card => card.postId), [stt.postId]);
  acknowledge(stt.postId, stt.planHash, options.requestFile);
  assert.deepEqual(run(options).awaitingNotice, []);
  assert.equal(fs.readdirSync(options.bundleRoot).length, 2);
});

test('예약만 된 판과 다른 릴스 주소, 다른 키워드·자료·영상으로는 요청을 만들지 않는다', async t => {
  const cases = {
    '예약됨': (draft, row) => { row.상태 = '예약됨'; },
    '다른 게시물 주소': (draft, row) => { row.주소 = 'https://www.instagram.com/reel/' + examples[1].post + '/'; },
    '다른 댓글 키워드': draft => { draft.caption = draft.caption.replace('댓글에 「PDF」', '댓글에 「다른자료」'); },
    '다른 자료 링크': draft => { draft.dm.message = draft.dm.message.replace('#pdf-to-text', '#audio-to-text-local'); },
    '다른 영상 바이트': (draft, row, files) => { fs.copyFileSync(files[1].video, files[0].video); },
  };
  for (const [name, change] of Object.entries(cases)) {
    await t.test(name, sub => {
      const { files, options } = fixture(sub);
      const draft = read(files[0].draft);
      const receipts = read(files[0].receipt);
      change(draft, receipts.판.find(row => row.계정 === 'yuhobuilds-instagram'), files);
      save(files[0].draft, draft);
      save(files[0].receipt, receipts);
      const report = run({ ...options, episodes: [examples[0].episode], write: true });
      assert.deepEqual(report.prepared, []);
      assert.equal(report.results.some(r => r.state === 'previously_prepared'), false);
    });
  }
});

test('서로 다른 원고가 같은 게시 주소를 가리키면 어느 쪽에도 요청을 만들지 않는다', t => {
  const { files, options } = fixture(t);
  const receipts = read(files[1].receipt);
  const row = receipts.판.find(entry => entry.계정 === 'yuhobuilds-instagram');
  row.게시물ID = examples[0].post;
  row.주소 = 'https://www.instagram.com/p/' + row.게시물ID + '/';
  save(files[1].receipt, receipts);
  const report = run({ ...options, write: true });
  assert.deepEqual(report.prepared, []);
  assert(report.issues.length >= 1);
});

test('기존 등록을 읽는 회차는 PDF 완료와 받아쓰기 등록 대조 대기를 구분하고 둘 다 재요청하지 않는다', t => {
  const { options } = fixture(t);
  const first = run({ ...options, episodes: [examples[1].episode], write: true });
  assert.deepEqual(first.issues, []);
  const [stt] = first.prepared;
  // 개인 PC 밖에서도 과거의 승인·게시 영수증과 비공개 저널 형식으로 읽기만 시험한다.
  const legacy = path.join(options.repo, '.tmp', 'dm-stt-y79-1127');
  fs.mkdirSync(legacy);
  const planFile = path.join(legacy, '계획.json');
  const plan = read(stt.planFile);
  const [item] = plan.items;
  const publicationHash = 'c'.repeat(64);
  item.approval = { version: 2, contentHash: item.contentHash, publicationHash };
  save(planFile, plan);
  save(publisher.resultFileFor(planFile), {
    schema: 'synk-sns-publish-result/v1',
    items: { [itemId]: { state: 'browser-published', account: item.account, url: 'https://www.instagram.com/p/' + stt.postId + '/',
      contentHash: item.contentHash, publicationHash } },
  });
  const key = createHash('sha256').update(JSON.stringify({ itemId, planFile })).digest('hex');
  fs.mkdirSync(options.registrationRoot);
  save(path.join(options.registrationRoot, key + '.status.json'), { state: 'needs_reconciliation' });
  save(path.join(options.registrationRoot, key + '.journal.json'), {
    stage: 'needs_reconciliation', reason: 'manifest_upload_not_confirmed', error: 'manifest_already_exists',
  });
  const historical = { ...options, historyFor: undefined, requestFile: path.join(options.repo, 'private', 'historical.sqlite') };
  const report = run({ ...historical, write: true });
  assert.deepEqual(report.issues, []);
  assert.deepEqual(report.prepared, []);
  assert.deepEqual(report.awaitingNotice, []);
  const [pdfState, sttState] = report.results;
  assert.equal(pdfState.state, 'registered');
  assert.equal(pdfState.code, 'D0010');
  assert.equal(sttState.state, 'needs_reconciliation');
  assert.equal(sttState.planFile, planFile);
  assert.deepEqual(run(historical).results, report.results);
});

test('이미 준비한 뒤 원고가 바뀌면 이전 요청을 보존하고 대조를 기다린다', t => {
  const { files, options } = fixture(t);
  const args = { ...options, episodes: [examples[0].episode], write: true };
  const [card] = run(args).prepared;
  const before = fs.readFileSync(card.planFile);
  const draft = read(files[0].draft);
  draft.dm.public_reply_text = '자료를 요청해 주셔서 고맙습니다.';
  save(files[0].draft, draft);
  const changed = run(args);
  assert.deepEqual(changed.prepared, []);
  assert.equal(changed.results[0].state, 'needs_reconciliation');
  assert.deepEqual(fs.readFileSync(card.planFile), before);
});

test('GB7 — allowUnappliedRefresh면 한 번도 실행하지 않은 요청은 바뀐 원고로 새 계획을 준비하고, Talk 흔적이 있으면 대조를 기다린다', t => {
  const { files, options } = fixture(t);
  const args = { ...options, episodes: [examples[0].episode], write: true };
  const [card] = run(args).prepared;
  acknowledge(card.postId, card.planHash, options.requestFile);
  const before = fs.readFileSync(card.planFile);
  const draft = read(files[0].draft);
  draft.dm.public_reply_text = '자료를 요청해 주셔서 고맙습니다.';
  save(files[0].draft, draft);
  // 기본값(꺼짐)은 기존과 같이 대조를 기다린다
  assert.equal(run(args).results[0].state, 'needs_reconciliation');
  // 읽기 전용 점검은 바꿀 수 있다고만 알린다
  const preview = run({ ...args, write: false, allowUnappliedRefresh: true });
  assert.deepEqual(preview.results.map(r => [r.state, r.previousPlanFile]), [['eligible_refresh', card.planFile]]);
  assert.deepEqual(preview.awaitingNotice, []);
  const refreshed = run({ ...args, allowUnappliedRefresh: true });
  assert.deepEqual(refreshed.issues, []);
  const [next] = refreshed.prepared;
  assert.equal(next.refreshed, true);
  assert.notEqual(next.planFile, card.planFile);
  assert.notEqual(next.planHash, card.planHash);
  assert.equal(next.publicReply, '자료를 요청해 주셔서 고맙습니다.');
  assert.deepEqual(refreshed.awaitingNotice.map(x => x.planHash), [next.planHash], '새 승인 버튼을 다시 보낸다(notified = 0)');
  assert.deepEqual(fs.readFileSync(card.planFile), before, '이전 계획 파일은 그대로 둔다');
  assert.deepEqual(acknowledge(card.postId, card.planHash, options.requestFile), { ok: false, stale: true });
  acknowledge(next.postId, next.planHash, options.requestFile);
  assert.deepEqual(run({ ...args, allowUnappliedRefresh: true }).results.map(r => r.state), ['previously_prepared']);

  // 새 계획에 Talk 상태 · 저널 흔적이 생긴 뒤 원고가 또 바뀌면 바꾸지 않고 대조를 기다린다
  const key = createHash('sha256').update(JSON.stringify({ itemId, planFile: next.planFile })).digest('hex');
  fs.mkdirSync(options.registrationRoot, { recursive: true });
  save(path.join(options.registrationRoot, key + '.journal.json'), { stage: 'uploading' });
  draft.dm.public_reply_text = '다시 바꾼 공개 답글';
  save(files[0].draft, draft);
  const blocked = run({ ...args, allowUnappliedRefresh: true });
  assert.deepEqual(blocked.prepared, []);
  assert.equal(blocked.results[0].state, 'needs_reconciliation');
  fs.rmSync(path.join(options.registrationRoot, key + '.journal.json'));
  // 승인 기록(approval)이 계획에 남은 경우도 바꾸지 않는다
  const plan = read(next.planFile);
  plan.items[0].approval = { version: 2, contentHash: plan.items[0].contentHash, publicationHash: 'c'.repeat(64) };
  save(next.planFile, plan);
  assert.equal(run({ ...args, allowUnappliedRefresh: true }).results[0].state, 'needs_reconciliation');
});

test('두 회차가 같은 게시물을 동시에 읽어도 요청과 계획은 하나다', async t => {
  const { options } = fixture(t);
  const args = { ...options, episodes: [examples[1].episode], write: true };
  const script = `
    const { run } = require('./tools/릴스DM승인요청');
    Date.now = () => Date.parse('2026-11-30T12:00:00+09:00');
    const report = run({ ...JSON.parse(process.argv[1]), historyFor: () => null });
    console.log(JSON.stringify(report));
  `;
  const start = () => promisify(execFile)(process.execPath, ['-e', script, JSON.stringify(args)], { cwd: publisher.REPO_ROOT });
  const reports = (await Promise.all([start(), start()])).map(result => JSON.parse(result.stdout));
  assert.deepEqual(reports.flatMap(r => r.issues), []);
  assert.equal(reports.flatMap(r => r.prepared).length, 1);
  assert.equal(new Set(reports.flatMap(r => r.results.map(card => card.planFile))).size, 1);
  assert.equal(fs.readdirSync(options.bundleRoot).length, 1);
});

test('추가게시의 관측도 읽고, 숨긴 게시물·연결 계정 불일치·DM에 없는 자료 주소는 제외한다', t => {
  const { files, options } = fixture(t);
  const { inspectEpisode } = require('../tools/lib/릴스DM후보');
  const inspect = () => inspectEpisode(options.repo, examples[0].episode);
  const receipt = read(files[0].receipt);
  const instagram = receipt.판.find(row => row.계정 === 'yuhobuilds-instagram');
  receipt.판 = receipt.판.filter(row => row !== instagram);
  receipt.추가게시 = [instagram];
  save(files[0].receipt, receipt);
  assert.equal(inspect().candidates[0].postId, examples[0].post);
  for (const 방법 of ['삭제', '비공개', '보관']) {
    receipt.판.push({ ...instagram, 숨김: { 방법 } });
    save(files[0].receipt, receipt);
    assert.deepEqual(inspect().candidates, []);
    receipt.판.pop();
  }
  save(files[0].receipt, receipt);
  const accountsFile = path.join(options.repo, 'docs', '마케팅', 'sns-계정.json');
  const config = read(accountsFile);
  const owner = config.accounts[instagram.계정];
  const draft = read(files[0].draft);
  Object.assign(owner, { igUserId: '11111111', apiPageId: '22222222' });
  save(accountsFile, config);
  assert.deepEqual(inspect().candidates, []);
  owner.igUserId = draft.dm.account_id;
  save(accountsFile, config);
  assert.equal(inspect().candidates.length, 1);
  delete draft._첫DM;
  draft.dm.message = '요청하신 자료를 준비했습니다.';
  draft.dm.opening_mode = 'text';
  save(files[0].draft, draft);
  assert.deepEqual(inspect().candidates, []);
});

// ── 12-06 3차 검수(auto-3p-t1-dm-v2-20261206-r2) · Fable 설계 검토 회귀 ─────────────

const 승인요청 = require('../tools/릴스DM승인요청');
const { DatabaseSync } = require('node:sqlite');
const 장부행 = (file, post) => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare('SELECT * FROM requests WHERE post=?').get(post); } finally { db.close(); } };
// GA8(r2) — 그 게시물의 편 게시결과.json에 DM 등록 완료 흔적(후속 칸)을 적는다
const 흔적카드 = (episode, post, planFile, planHash) => JSON.stringify({ episode, postId: post, account: 'acc-instagram', url: `https://www.instagram.com/p/${post}/`, planFile, planHash });
function 게시흔적(repo, episode, post, code) {
  const file = path.join(repo, 'docs', '마케팅', episode, '게시', '게시결과.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const 결과 = fs.existsSync(file) ? read(file) : { 판: [] };
  결과.판.push({ 계정: 'acc-instagram', 상태: '게시됨', 주소: `https://www.instagram.com/p/${post}/`,
    ...(code ? { 후속: [`DM 등록 완료: ${code} · registered · catchup_verified=true · https://www.instagram.com/p/${post}/`] } : {}) });
  save(file, 결과);
}

test('GA2 · GA13 · N1 · N2 — 실행 상태 CAS: open → executing → committing → applied, 남의 토큰 · 다른 지문 · 되돌리기 금지, 임대 만료 executing만 회수', t => {
  const { options } = fixture(t);
  const args = { ...options, episodes: [examples[0].episode], write: true };
  const [card] = run(args).prepared;
  const file = options.requestFile;
  const { postId: post, planHash: hash } = card;
  assert.equal(장부행(file, post).plan_hash, hash);
  assert.equal(장부행(file, post).exec_status, 'open');
  // 입력 검사
  assert.throws(() => 승인요청.claimExecution('bad post!', hash, 'tok-a', file), /게시물/);
  assert.throws(() => 승인요청.claimExecution(post, hash, '', file), /토큰/);
  // 다른 계획 지문 · 없는 게시물은 잡지 못한다
  assert.deepEqual(승인요청.claimExecution(post, 'f'.repeat(64), 'tok-a', file), { ok: false, reason: 'stale' });
  assert.deepEqual(승인요청.claimExecution('NOPOST0001', hash, 'tok-a', file), { ok: false, reason: 'missing' });
  const t0 = Date.now();
  assert.deepEqual(승인요청.claimExecution(post, hash, 'tok-a', file, { now: t0 }), { ok: true });
  assert.deepEqual([장부행(file, post).exec_status, 장부행(file, post).exec_token, 장부행(file, post).claimed_at], ['executing', 'tok-a', t0]);
  // 두 번째 클레임(다른 실행 · 다른 사본)은 임대가 살아 있는 동안 못 잡는다
  assert.deepEqual(승인요청.claimExecution(post, hash, 'tok-b', file, { now: t0 + 60_000 }), { ok: false, reason: 'executing' });
  // 남의 토큰으로는 committing · open 어느 쪽으로도 바꾸지 못한다
  assert.deepEqual(승인요청.markCommitting(post, hash, 'tok-b', file), { ok: false, reason: 'executing' });
  assert.deepEqual(승인요청.releaseExecution(post, hash, 'tok-b', file), { ok: false, reason: 'executing' });
  // N1 — 외부 쓰기 전에 죽은 실행(executing, 임대 15분 지남)은 다음 클레임이 open으로 회수한 뒤 잡는다
  assert.deepEqual(승인요청.claimExecution(post, hash, 'tok-b', file, { now: t0 + 15 * 60_000 }), { ok: true });
  assert.equal(장부행(file, post).exec_token, 'tok-b');
  assert.deepEqual(승인요청.markCommitting(post, hash, 'tok-a', file), { ok: false, reason: 'executing' }, '회수당한 옛 실행은 committing으로 가지 못한다');
  assert.deepEqual(승인요청.markCommitting(post, hash, 'tok-b', file), { ok: true });
  // committing은 임대가 지나도 회수하지 않고 open으로 되돌리지도 않는다(외부 쓰기가 시작됐을 수 있다)
  assert.deepEqual(승인요청.releaseExecution(post, hash, 'tok-b', file), { ok: false, reason: 'committing' });
  assert.deepEqual(승인요청.claimExecution(post, hash, 'tok-c', file, { now: t0 + 86_400_000 }), { ok: false, reason: 'committing' });
  assert.deepEqual(승인요청.markApplied(post, hash, 'tok-a', file), { ok: false, reason: 'committing' });
  assert.deepEqual(승인요청.markApplied(post, hash, 'tok-b', file), { ok: true });
  assert.equal(장부행(file, post).exec_status, 'applied');
  assert.deepEqual(승인요청.claimExecution(post, hash, 'tok-d', file, { now: t0 + 86_400_000 }), { ok: false, reason: 'applied' });
  assert.deepEqual(승인요청.releaseExecution(post, hash, 'tok-b', file), { ok: false, reason: 'applied' });
  assert.deepEqual(승인요청.requestState(post, file), { planHash: hash, execStatus: 'applied', notified: false, token: 'tok-b' });
});

test('GA2 · N4 — 실행을 시작한 행은 트리거가 카드 · 지문 · 계획 지문 교체와 삭제를 막고, 원고가 바뀌어도 새 계획으로 바꾸지 않는다', t => {
  const { files, options } = fixture(t);
  const args = { ...options, episodes: [examples[0].episode], write: true };
  const [card] = run(args).prepared;
  const file = options.requestFile;
  // open일 때 releaseExecution 되돌림 · 행 교체는 자유
  assert.deepEqual(승인요청.claimExecution(card.postId, card.planHash, 'tok-a', file), { ok: true });
  const db = new DatabaseSync(file);
  try {
    for (const sql of ["UPDATE requests SET card='{}'", "UPDATE requests SET fingerprint='x'", "UPDATE requests SET plan_hash='y'", 'DELETE FROM requests']) {
      assert.throws(() => db.exec(sql), /REQUEST_LOCKED/, sql);
    }
    db.exec('UPDATE requests SET notified=1');
    assert.equal(장부행(file, card.postId).notified, 1, '상태 전이 칸은 바꿀 수 있다');
    // 원고가 바뀌어도 실행 중인 요청은 새 계획으로 바꾸지 않는다
    const draft = read(files[0].draft);
    draft.dm.public_reply_text = '실행 중에 바뀐 공개 답글';
    save(files[0].draft, draft);
    const blocked = run({ ...args, allowUnappliedRefresh: true });
    assert.deepEqual(blocked.prepared, []);
    assert.deepEqual(blocked.results.map(r => [r.state, r.reason]), [['needs_reconciliation', '이미 실행을 시작한 요청입니다.']]);
    assert.equal(장부행(file, card.postId).plan_hash, card.planHash);
    // 되돌린(open) 뒤에는 바꿀 수 있다
    assert.deepEqual(승인요청.releaseExecution(card.postId, card.planHash, 'tok-a', file), { ok: true });
    const refreshed = run({ ...args, allowUnappliedRefresh: true });
    assert.equal(refreshed.prepared[0].refreshed, true);
    assert.equal(장부행(file, card.postId).plan_hash, refreshed.prepared[0].planHash);
    db.exec("UPDATE requests SET card=card || ''");
  } finally {
    db.close();
  }
});

test('GA1 · GA8 · N6 — 다른 사본의 계획 묶음 폴더 소속이거나 카드가 깨진 요청은 원고가 바뀌어도 행을 교체하지 않는다', t => {
  const { files, options } = fixture(t);
  const args = { ...options, episodes: [examples[0].episode], write: true };
  const [card] = run(args).prepared;
  const draft = read(files[0].draft);
  draft.dm.public_reply_text = '바뀐 공개 답글';
  save(files[0].draft, draft);
  const 앞 = 장부행(options.requestFile, card.postId);
  // ① 다른 사본(묶음 뿌리가 다른 사본)의 회차
  const 다른 = run({ ...args, bundleRoot: path.join(options.repo, '.tmp', 'other-copy-plans'), allowUnappliedRefresh: true });
  assert.deepEqual(다른.results.map(r => [r.state, r.reason]), [['needs_reconciliation', '다른 작업 사본에서 준비한 요청입니다.']]);
  assert.deepEqual(장부행(options.requestFile, card.postId), 앞);
  assert.equal(승인요청.inBundleRoot(card.planFile, options.bundleRoot), true);
  assert.equal(승인요청.inBundleRoot(card.planFile, path.join(options.repo, '.tmp', 'plans-other')), false);
  assert.equal(승인요청.inBundleRoot(path.join(options.bundleRoot, '..', 'plans-x', '계획.json'), options.bundleRoot), false);
  assert.equal(승인요청.inBundleRoot('relative/계획.json', options.bundleRoot), false);
  if (process.platform === 'win32') assert.equal(승인요청.inBundleRoot(card.planFile.toUpperCase(), options.bundleRoot.toLowerCase()), true);
  // ② 카드가 깨졌거나 계획 파일이 없으면 바꾸지 않는다(회차 전체가 멈추지도 않는다)
  for (const 카드 of ['{깨짐', JSON.stringify({ planHash: card.planHash })]) {
    const db = new DatabaseSync(options.requestFile);
    db.prepare('UPDATE requests SET card=? WHERE post=?').run(카드, card.postId);
    db.close();
    const r = run({ ...args, allowUnappliedRefresh: true });
    assert.deepEqual(r.prepared, []);
    assert.equal(r.results[0].state, 'needs_reconciliation');
    assert.equal(장부행(options.requestFile, card.postId).card, 카드);
  }
});

test('GA6 — 게시결과에 등록 흔적이 있으면 원고만 달라진 미실행 계획이라도 바꿀 수 있는 불일치로 보지 않는다', t => {
  const { files, options } = fixture(t);
  const { readHistory } = require('../tools/lib/릴스DM등록이력');
  const { inspectEpisode } = require('../tools/lib/릴스DM후보');
  const real = { ...options };
  delete real.historyFor; // 실제 이력 판독기
  const draft = read(files[0].draft);
  delete draft._첫DM.등록; // 원고에 남은 실제 등록 흔적을 지워 등록 전 시점을 재생한다
  save(files[0].draft, draft);
  const args = { ...real, episodes: [examples[0].episode], write: true, allowUnappliedRefresh: true };
  const [card] = run(args).prepared;
  assert(card, '첫 요청');
  // 흔적 없음 — 원고만 바뀐 미실행 계획은 replaceableDraftMismatch로 표시되고 새 계획으로 바뀐다
  draft.dm.public_reply_text = '첫 번째로 바꾼 공개 답글';
  save(files[0].draft, draft);
  const 판정 = () => readHistory(options.repo, options.registrationRoot, [장부카드(options.requestFile, card.postId).planFile], { mediaFallbackRoot: null })(inspectEpisode(options.repo, examples[0].episode, { mediaFallbackRoot: null }).candidates[0]);
  const 앞판정 = 판정();
  assert.deepEqual([앞판정.state, 앞판정.replaceableDraftMismatch, 앞판정.planFile], ['needs_reconciliation', true, card.planFile]);
  const refreshed = run(args);
  assert.equal(refreshed.prepared[0]?.refreshed, true, JSON.stringify(refreshed.results));
  // 게시결과 후속에 등록 코드 흔적이 생기면(등록이 진행됐을 수 있다) 같은 불일치라도 바꾸지 않는다
  const receipt = read(files[0].receipt);
  receipt.판.find(row => row.계정 === 'yuhobuilds-instagram').후속 = ['DM 등록 진행: D0999 확인 필요'];
  save(files[0].receipt, receipt);
  draft.dm.public_reply_text = '두 번째로 바꾼 공개 답글';
  save(files[0].draft, draft);
  const 뒤판정 = 판정();
  assert.equal(뒤판정.state, 'needs_reconciliation');
  assert.equal('replaceableDraftMismatch' in 뒤판정, false);
  const 앞행 = 장부행(options.requestFile, card.postId);
  const blocked = run(args);
  assert.deepEqual(blocked.prepared, []);
  assert.equal(blocked.results[0].state, 'needs_reconciliation');
  assert.equal('replaceableDraftMismatch' in blocked.results[0], false, '보고에 내부 표시를 흘리지 않는다');
  assert.deepEqual(장부행(options.requestFile, card.postId), 앞행);
  // 승인 기록이 있는 계획의 불일치도 바꿀 수 있는 것으로 보지 않는다
  receipt.판.find(row => row.계정 === 'yuhobuilds-instagram').후속 = [];
  save(files[0].receipt, receipt);
  const 지금계획 = 장부카드(options.requestFile, card.postId).planFile;
  const plan = read(지금계획);
  plan.items[0].approval = { version: 2, contentHash: plan.items[0].contentHash, publicationHash: 'c'.repeat(64) };
  save(지금계획, plan);
  assert.equal('replaceableDraftMismatch' in 판정(), false);
});
const 장부카드 = (file, post) => JSON.parse(장부행(file, post).card);

test('GA3 · N7 — acknowledge는 같은 계획 지문의 행에만 원자적으로 적고, 다르면 stale을 돌려준다(CLI는 오류)', t => {
  const { options } = fixture(t);
  const [card] = run({ ...options, episodes: [examples[0].episode], write: true }).prepared;
  assert.deepEqual(acknowledge(card.postId, 'e'.repeat(64), options.requestFile), { ok: false, stale: true });
  assert.equal(장부행(options.requestFile, card.postId).notified, 0);
  assert.deepEqual(acknowledge(card.postId, card.planHash, options.requestFile), { ok: true });
  assert.equal(장부행(options.requestFile, card.postId).notified, 1);
  assert.throws(() => acknowledge(card.postId, card.planHash, path.join(options.repo, 'private', '없음.sqlite')), /찾을 수 없습니다/);
});

test('N5 — 옛 스키마 요청 장부는 user_version으로 한 번만 이전하고(동시 두 프로세스도 안전), 계획 지문 · 실행 상태를 백필한다', async t => {
  const { options } = fixture(t);
  const file = path.join(options.repo, 'private', 'old.sqlite');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const planDir = path.join(options.repo, '.tmp', 'old-plans');
  fs.mkdirSync(planDir, { recursive: true });
  const 승인계획 = path.join(planDir, '승인.json'), 열린계획 = path.join(planDir, '열림.json'), 영수증계획 = path.join(planDir, '영수증.json');
  const 등록계획 = path.join(planDir, '등록.json');
  save(승인계획, { items: [{ id: itemId, approval: { version: 2 } }] });
  save(등록계획, { items: [{ id: itemId, approval: { version: 2 } }] });
  save(publisher.resultFileFor(등록계획), { items: {} });
  // GA3 — 실제 Talk 등록 완료(status registered + journal complete)가 확인된 계획만 applied
  const 등록뿌리 = path.join(options.repo, 'private', 'old-registration');
  fs.mkdirSync(등록뿌리, { recursive: true });
  const 등록키 = createHash('sha256').update(JSON.stringify({ itemId, planFile: path.resolve(등록계획) })).digest('hex');
  save(path.join(등록뿌리, 등록키 + '.status.json'), { state: 'registered', routing_code: 'D0123' });
  save(path.join(등록뿌리, 등록키 + '.journal.json'), { stage: 'complete' });
  save(영수증계획, { items: [{ id: itemId, approval: { version: 2 } }] });
  save(publisher.resultFileFor(영수증계획), { items: {} });
  save(열린계획, { items: [{ id: itemId, approval: null }] });
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE requests (post TEXT PRIMARY KEY, episode TEXT NOT NULL, item TEXT NOT NULL, fingerprint TEXT NOT NULL,
    card TEXT NOT NULL, notified INTEGER NOT NULL DEFAULT 0, UNIQUE(episode,item))`);
  const ins = old.prepare('INSERT INTO requests(post,episode,item,fingerprint,card) VALUES(?,?,?,?,?)');
  ins.run('POSTA', 'ep-a', itemId, 'fa', JSON.stringify({ planFile: 승인계획, planHash: 'a'.repeat(64) }));
  ins.run('POSTB', 'ep-b', itemId, 'fb', JSON.stringify({ planFile: 열린계획, planHash: 'b'.repeat(64) }));
  ins.run('POSTC', 'ep-c', itemId, 'fc', '{깨진 카드');
  ins.run('POSTD', 'ep-d', itemId, 'fd', JSON.stringify({ planFile: 영수증계획, planHash: 'd'.repeat(64) }));
  ins.run('POSTE', 'ep-e', itemId, 'fe', 흔적카드('ep-e', 'POSTE', 등록계획, 'e'.repeat(64)));
  old.close();
  게시흔적(options.repo, 'ep-e', 'POSTE', 'D0123');
  const script = `
    const { openRequests } = require('./tools/릴스DM승인요청');
    const db = openRequests(process.argv[1], true, { registrationRoot: process.argv[2], repo: process.argv[3] }); db.close(); console.log('ok');
  `;
  const start = () => promisify(execFile)(process.execPath, ['-e', script, file, 등록뿌리, options.repo], { cwd: publisher.REPO_ROOT });
  const outs = await Promise.all([start(), start(), start()]);
  assert.deepEqual(outs.map(o => o.stdout.trim()), ['ok', 'ok', 'ok']);
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 4);
    const rows = Object.fromEntries(db.prepare('SELECT post, plan_hash, exec_status, exec_token, claimed_at FROM requests').all().map(r => [r.post, { ...r }]));
    assert.deepEqual(rows.POSTA, { post: 'POSTA', plan_hash: 'a'.repeat(64), exec_status: 'committing', exec_token: null, claimed_at: null },
      'GB6 — 게시 영수증 없이 로컬 승인 기록만 있는 계획은 committing(대조 필요)');
    assert.deepEqual(rows.POSTD, { post: 'POSTD', plan_hash: 'd'.repeat(64), exec_status: 'committing', exec_token: null, claimed_at: null },
      'GA3 — 게시 영수증만 있고 Talk 등록 완료가 확인되지 않은 계획은 committing(대조 필요)');
    assert.deepEqual(rows.POSTE, { post: 'POSTE', plan_hash: 'e'.repeat(64), exec_status: 'applied', exec_token: null, claimed_at: null },
      'GA3 · GA8 — Talk 등록 완료(status registered + journal complete)와 게시결과 흔적이 함께 확인된 계획만 applied');
    assert.deepEqual(rows.POSTB, { post: 'POSTB', plan_hash: 'b'.repeat(64), exec_status: 'open', exec_token: null, claimed_at: null });
    assert.deepEqual(rows.POSTC, { post: 'POSTC', plan_hash: '', exec_status: 'open', exec_token: null, claimed_at: null });
    const names = db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table','trigger') ORDER BY name").all().map(r => r.name);
    for (const name of ['folder_failures', 'requests', 'requests_fill_plan_hash_insert', 'requests_locked_delete', 'requests_locked_update']) assert(names.includes(name), name);
  } finally {
    db.close();
  }
  // 깨진 카드 행은 계획 지문이 비어 CAS가 잡지 못한다
  assert.deepEqual(승인요청.claimExecution('POSTC', 'c'.repeat(64), 'tok', file), { ok: false, reason: 'stale' });
});

test('N8 — 폴더 준비 실패 이력은 기록 · 누적 · 성공 시 삭제 · 막힌 목록 밖 키 청소를 하고, 장부가 없으면 빈 목록이다', t => {
  const { options } = fixture(t);
  const file = options.requestFile;
  assert.equal(승인요청.folderFailures(file).size, 0);
  승인요청.recordFolderFailure('ep/01-a/F1', 'drive_unreachable', file, { now: 100 });
  승인요청.recordFolderFailure('ep/01-a/F1', 'duplicate_folder', file, { now: 200 });
  승인요청.recordFolderFailure('ep/02-b/F1', 'draft_missing', file, { now: 150 });
  assert.deepEqual(승인요청.folderFailures(file).get('ep/01-a/F1'), { code: 'duplicate_folder', failCount: 2, lastFailedAt: 200 });
  승인요청.clearFolderFailure('ep/01-a/F1', file);
  assert.deepEqual([...승인요청.folderFailures(file).keys()], ['ep/02-b/F1']);
  승인요청.recordFolderFailure('ep/03-c/F1', 'x', file, { now: 300 });
  승인요청.pruneFolderFailures(['ep/03-c/F1'], file);
  assert.deepEqual([...승인요청.folderFailures(file).keys()], ['ep/03-c/F1']);
});

test('GB3 — v2 장부를 v3로 올리면 plan_hash 자동 채움 트리거가 생기고, 구버전 --준비의 INSERT · 빈 plan_hash 행도 카드의 planHash로 CAS가 맞는다', t => {
  const { options } = fixture(t);
  const file = path.join(options.repo, 'private', 'v2.sqlite');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const v2 = new DatabaseSync(file);
  v2.exec(`CREATE TABLE requests (post TEXT PRIMARY KEY, episode TEXT NOT NULL, item TEXT NOT NULL, fingerprint TEXT NOT NULL,
    card TEXT NOT NULL, notified INTEGER NOT NULL DEFAULT 0, plan_hash TEXT NOT NULL DEFAULT '', exec_status TEXT NOT NULL DEFAULT 'open',
    exec_token TEXT, claimed_at INTEGER, UNIQUE(episode,item))`);
  v2.exec(`CREATE TABLE folder_failures (key TEXT PRIMARY KEY, code TEXT NOT NULL, fail_count INTEGER NOT NULL DEFAULT 1, last_failed_at INTEGER NOT NULL)`);
  // 열린 행(plan_hash 빈 값)과, 이미 실행 중(executing)인데 plan_hash가 빈 행
  v2.prepare('INSERT INTO requests(post,episode,item,fingerprint,card) VALUES(?,?,?,?,?)').run('POSTA', 'ep-a', itemId, 'fa', JSON.stringify({ planHash: 'a'.repeat(64) }));
  v2.prepare("INSERT INTO requests(post,episode,item,fingerprint,card,exec_status,exec_token,claimed_at) VALUES(?,?,?,?,?,'executing','tok-b',?)")
    .run('POSTB', 'ep-b', itemId, 'fb', JSON.stringify({ planHash: 'b'.repeat(64) }), Date.now());
  v2.exec('PRAGMA user_version = 2');
  v2.close();
  승인요청.openRequests(file, true, { repo: options.repo }).close();
  const db = new DatabaseSync(file);
  try {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 4);
    assert.equal(db.prepare("SELECT plan_hash FROM requests WHERE post='POSTA'").get().plan_hash, 'a'.repeat(64), '열린 빈 행은 백필');
    // 구버전 --준비가 plan_hash 없이 INSERT해도 트리거가 곧바로 채운다
    db.prepare('INSERT INTO requests(post,episode,item,fingerprint,card) VALUES(?,?,?,?,?)').run('POSTC', 'ep-c', itemId, 'fc', JSON.stringify({ planHash: 'c'.repeat(64) }));
    assert.equal(db.prepare("SELECT plan_hash FROM requests WHERE post='POSTC'").get().plan_hash, 'c'.repeat(64));
    // 카드가 깨졌거나 planHash가 글이 아니면 빈 값 그대로(트리거가 실패시키지 않는다)
    db.prepare('INSERT INTO requests(post,episode,item,fingerprint,card) VALUES(?,?,?,?,?)').run('POSTD', 'ep-d', itemId, 'fd', '{깨진');
    assert.equal(db.prepare("SELECT plan_hash FROM requests WHERE post='POSTD'").get().plan_hash, '');
    assert.equal(db.prepare("SELECT plan_hash FROM requests WHERE post='POSTB'").get().plan_hash, '', '실행 중 행은 잠금 트리거 때문에 백필하지 않는다');
  } finally { db.close(); }
  // 구버전 INSERT 행도 claimExecution · acknowledge가 맞는다
  assert.deepEqual(승인요청.acknowledge('POSTC', 'c'.repeat(64), file), { ok: true });
  assert.deepEqual(승인요청.claimExecution('POSTC', 'c'.repeat(64), 'tok-c', file), { ok: true });
  // plan_hash가 빈 실행 중 행은 카드의 planHash로 전이 · 상태 조회가 맞고, 다른 지문은 stale
  assert.deepEqual(승인요청.markCommitting('POSTB', 'e'.repeat(64), 'tok-b', file), { ok: false, reason: 'stale' });
  assert.deepEqual(승인요청.markCommitting('POSTB', 'b'.repeat(64), 'tok-b', file), { ok: true });
  assert.equal(승인요청.requestState('POSTB', file).planHash, 'b'.repeat(64));
  assert.equal(승인요청.requestState('POSTB', file).execStatus, 'committing');
});

test('GA5 · GA9(r2) — 실패 이력 청소는 이번 회차에 검사 · 판정한 키(checkedKeys) 가운데 막힌 목록에 없는 키만 지우고, 판정하지 않은 같은 편 옛 키는 남긴다', t => {
  const { options } = fixture(t);
  const file = options.requestFile;
  승인요청.recordFolderFailure('ep1/01-a/F1', 'x', file, { now: 1 });
  승인요청.recordFolderFailure('ep1/02-old/F1', 'x', file, { now: 2 });
  승인요청.recordFolderFailure('ep2/01-a/F1', 'x', file, { now: 3 });
  승인요청.recordFolderFailure('ep3/01-a/F1', 'x', file, { now: 4 });
  승인요청.pruneFolderFailures([], file, { checkedKeys: [] });
  assert.equal(승인요청.folderFailures(file).size, 4, '검사한 키가 없으면 지우지 않는다');
  // 같은 편(ep1)이라도 판정하지 않은 옛 릴스(02-old)의 이력은 남는다
  승인요청.pruneFolderFailures([], file, { checkedKeys: ['ep1/01-a/F1'] });
  assert.deepEqual([...승인요청.folderFailures(file).keys()].sort(), ['ep1/02-old/F1', 'ep2/01-a/F1', 'ep3/01-a/F1']);
  // 검사했지만 아직 막힌 키는 남기고, 검사해 해결된 키만 지운다
  승인요청.pruneFolderFailures(['ep2/01-a/F1'], file, { checkedKeys: ['ep2/01-a/F1', 'ep3/01-a/F1'] });
  assert.deepEqual([...승인요청.folderFailures(file).keys()].sort(), ['ep1/02-old/F1', 'ep2/01-a/F1']);
});

test('GA2(r2) — v4 이전은 잠금(BEGIN IMMEDIATE) 안에서 근거를 읽어, 잠금을 기다리는 사이 v3가 끝낸 applied 행을 committing으로 되돌리지 않는다', async t => {
  const { options } = fixture(t);
  const file = path.join(options.repo, 'private', 'race.sqlite');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const planDir = path.join(options.repo, '.tmp', 'race-plans');
  fs.mkdirSync(planDir, { recursive: true });
  const plan = path.join(planDir, '경합.json');
  save(plan, { items: [{ id: itemId, approval: { version: 2 } }] });
  save(publisher.resultFileFor(plan), { items: {} });
  const 등록뿌리 = path.join(options.repo, 'private', 'race-registration');
  fs.mkdirSync(등록뿌리, { recursive: true });
  const 키 = createHash('sha256').update(JSON.stringify({ itemId, planFile: path.resolve(plan) })).digest('hex');
  const v3 = new DatabaseSync(file);
  v3.exec(`CREATE TABLE requests (post TEXT PRIMARY KEY, episode TEXT NOT NULL, item TEXT NOT NULL, fingerprint TEXT NOT NULL,
    card TEXT NOT NULL, notified INTEGER NOT NULL DEFAULT 0, plan_hash TEXT NOT NULL DEFAULT '', exec_status TEXT NOT NULL DEFAULT 'open',
    exec_token TEXT, claimed_at INTEGER, UNIQUE(episode,item))`);
  v3.exec(`CREATE TABLE folder_failures (key TEXT PRIMARY KEY, code TEXT NOT NULL, fail_count INTEGER NOT NULL DEFAULT 1, last_failed_at INTEGER NOT NULL)`);
  v3.prepare("INSERT INTO requests(post,episode,item,fingerprint,card,plan_hash,exec_status) VALUES(?,?,?,?,?,?,?)")
    .run('POSTR', 'ep-r', itemId, 'fr', 흔적카드('ep-r', 'POSTR', plan, '1'.repeat(64)), '1'.repeat(64), 'committing');
  v3.exec('PRAGMA user_version = 3');
  // v3 실행이 쓰기 잠금을 쥔 채 Talk 등록 · 게시결과 흔적을 마치고 applied로 바꾸는 중이다
  v3.exec('BEGIN IMMEDIATE');
  const script = `
    const { openRequests } = require('./tools/릴스DM승인요청');
    const db = openRequests(process.argv[1], true, { registrationRoot: process.argv[2], repo: process.argv[3] }); db.close(); console.log('ok');
  `;
  let child;
  try {
    child = promisify(execFile)(process.execPath, ['-e', script, file, 등록뿌리, options.repo], { cwd: publisher.REPO_ROOT });
    await new Promise(resolve => setTimeout(resolve, 1500)); // 이전 프로세스가 잠금을 기다리게 둔다
    save(path.join(등록뿌리, 키 + '.status.json'), { state: 'registered', routing_code: 'D0777' });
    save(path.join(등록뿌리, 키 + '.journal.json'), { stage: 'complete' });
    게시흔적(options.repo, 'ep-r', 'POSTR', 'D0777');
    v3.prepare("UPDATE requests SET exec_status='applied' WHERE post='POSTR'").run();
    v3.exec('COMMIT');
  } finally { v3.close(); }
  assert.equal((await child).stdout.trim(), 'ok');
  assert.equal(장부행(file, 'POSTR').exec_status, 'applied', '잠금 뒤에 읽은 근거로 판정해 applied를 그대로 둔다');
});

test('GB5 · CB1 — allowUnappliedRefresh 전에 임대가 지난 executing은 open으로 거두어 바뀐 원고로 새 계획을 준비하고, committing은 거두지 않는다', t => {
  const { files, options } = fixture(t);
  const args = { ...options, episodes: [examples[0].episode], write: true };
  const [card] = run(args).prepared;
  const file = options.requestFile;
  const t0 = Date.now() - 16 * 60 * 1000;
  assert.deepEqual(승인요청.claimExecution(card.postId, card.planHash, 'tok-dead', file, { now: t0 }), { ok: true });
  const draft = read(files[0].draft);
  draft.dm.public_reply_text = '실행이 죽은 뒤 바뀐 공개 답글';
  save(files[0].draft, draft);
  // 아직 임대 안(시각을 앞당겨 보면)이면 바꾸지 않는다
  const 안쪽 = run({ ...args, allowUnappliedRefresh: true, now: t0 + 60_000 });
  assert.deepEqual(안쪽.results.map(r => r.reason), ['이미 실행을 시작한 요청입니다.']);
  assert.equal(장부행(file, card.postId).exec_status, 'executing');
  // 미리보기(읽기 전용)는 거둔 것으로 보고 판단만 하며 장부는 바꾸지 않는다
  assert.equal(run({ ...args, write: false, allowUnappliedRefresh: true }).results[0].state, 'eligible_refresh');
  assert.equal(장부행(file, card.postId).exec_status, 'executing');
  // 임대가 지났으면 open으로 거두고 새 계획으로 바꾼다
  const refreshed = run({ ...args, allowUnappliedRefresh: true });
  assert.equal(refreshed.prepared[0].refreshed, true);
  const 행 = 장부행(file, card.postId);
  assert.deepEqual([행.exec_status, 행.exec_token, 행.claimed_at, 행.plan_hash], ['open', null, null, refreshed.prepared[0].planHash]);
  // committing은 임대가 지나도 거두지 않는다
  const next = refreshed.prepared[0];
  assert.deepEqual(승인요청.claimExecution(next.postId, next.planHash, 'tok-c', file, { now: t0 }), { ok: true });
  assert.deepEqual(승인요청.markCommitting(next.postId, next.planHash, 'tok-c', file), { ok: true });
  draft.dm.public_reply_text = '등록 중에 또 바뀐 공개 답글';
  save(files[0].draft, draft);
  const blocked = run({ ...args, allowUnappliedRefresh: true });
  assert.deepEqual(blocked.results.map(r => r.reason), ['이미 실행을 시작한 요청입니다.']);
  assert.equal(장부행(file, card.postId).exec_status, 'committing');
});

test('GA2 — 전용 폴더 기록이 사라져 후보가 기존 등록본이 쓰는 공용 폴더로 돌아가면, 미실행 옛 계획이 있어도 교체 대신 resource_folder_in_use', t => {
  const { files, options } = fixture(t);
  const real = { ...options, historyFor: undefined };
  const 공용 = read(files[0].draft).dm.resource.folder_id;
  assert.equal(read(files[1].draft).dm.resource.folder_id, 공용, '두 편 원고가 같은 공용 폴더를 쓴다');
  const drafts = files.map(f => { const d = read(f.draft); delete d._첫DM?.등록; return d; });
  // ① 0편은 전용 폴더(곁 파일 적용 상태를 재생), 1편은 공용 폴더로 요청을 준비한다
  drafts[0].dm.resource.folder_id = 'DEDICATEDFOLDER_0001';
  files.forEach((f, i) => save(f.draft, drafts[i]));
  const args = { ...real, write: true, allowUnappliedRefresh: true };
  const first = run(args);
  assert.deepEqual(first.issues, []);
  assert.equal(first.prepared.length, 2);
  const [card0, card1] = first.prepared;
  assert.equal(read(card0.planFile).items[0].dm.resource.folder_id, 'DEDICATEDFOLDER_0001');
  // ② 1편이 공용 폴더로 실제 등록을 마친 상태를 만든다(승인 · 게시 영수증 · Talk 등록 상태 · 완료 저널)
  publisher.approvePlan(card1.planFile, [itemId], '시험 승인', { repoRoot: options.repo, mediaFallbackRoot: null });
  const plan1 = read(card1.planFile);
  save(publisher.resultFileFor(card1.planFile), { schema: 'synk-sns-publish-result/v1', items: { [itemId]: {
    state: 'browser-published', account: plan1.items[0].account, url: card1.url, contentHash: plan1.items[0].contentHash,
    publicationHash: plan1.items[0].approval.publicationHash, confirmedAt: '2026-11-29T00:00:00.000Z' } } });
  const handoff = publisher.dmPublicationHandoff(card1.planFile, itemId, { repoRoot: options.repo, mediaFallbackRoot: null });
  const sortKeys = (_, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v;
  const key = createHash('sha256').update(JSON.stringify({ itemId, planFile: path.resolve(card1.planFile) })).digest('hex');
  fs.mkdirSync(options.registrationRoot, { recursive: true });
  save(path.join(options.registrationRoot, key + '.status.json'), { state: 'registered', routing_code: 'D0777',
    fingerprint: createHash('sha256').update(JSON.stringify(handoff, sortKeys)).digest('hex') });
  save(path.join(options.registrationRoot, key + '.journal.json'), { stage: 'complete' });
  // ③ 곁 파일이 지워진 상황 — 0편 후보가 다시 공용 폴더를 가리킨다
  drafts[0].dm.resource.folder_id = 공용;
  save(files[0].draft, drafts[0]);
  const 앞행 = 장부행(options.requestFile, card0.postId);
  const r = run({ ...args, episodes: [examples[0].episode] });
  assert.deepEqual(r.prepared, [], '점유된 공용 폴더로 새 계획을 만들지 않는다');
  assert.deepEqual(r.results.map(x => [x.state, x.reason]),
    [['resource_folder_in_use', '기존 DM 등록본이 있는 폴더입니다. 이 편의 전용 자료 폴더를 확인해 주세요.']]);
  assert.deepEqual(장부행(options.requestFile, card0.postId), 앞행, '요청 장부의 옛 요청을 바꾸지 않는다');
  // 전용 폴더가 돌아오면(곁 파일 복구) 원래 요청 그대로다
  drafts[0].dm.resource.folder_id = 'DEDICATEDFOLDER_0001';
  save(files[0].draft, drafts[0]);
  assert.equal(run({ ...args, episodes: [examples[0].episode] }).results[0].state, 'previously_prepared');
});

test('12-15 — 키워드가 다른 릴스의 계획이 같은 자료 폴더를 가리킨 적이 있으면, 등록 주인을 찾지 못해도 공용 폴더로 보고 resource_folder_in_use', t => {
  const { files, options } = fixture(t);
  const real = { ...options, historyFor: undefined };
  const 공용 = read(files[0].draft).dm.resource.folder_id;
  assert.equal(read(files[1].draft).dm.resource.folder_id, 공용);
  files.forEach(f => { const d = read(f.draft); delete d._첫DM?.등록; save(f.draft, d); });
  const args = { ...real, write: true, allowUnappliedRefresh: true };
  // 1편만 공용 폴더로 계획을 세운다(승인 · 등록 기록은 없다 — Talk에 두 번째 등록 파일을 올리면 막히는 자리)
  assert.equal(run({ ...args, episodes: [examples[1].episode] }).prepared.length, 1);
  const r = run({ ...args, episodes: [examples[0].episode] });
  assert.deepEqual(r.prepared, [], '공용 폴더로 새 계획을 만들지 않는다');
  assert.deepEqual(r.results.map(x => x.state), ['resource_folder_in_use']);
  // 전용 폴더(곁 파일 적용)로 바뀌면 계획을 세운다
  const d0 = read(files[0].draft);
  d0.dm.resource.folder_id = 'DEDICATEDFOLDER_0002';
  save(files[0].draft, d0);
  assert.equal(run({ ...args, episodes: [examples[0].episode] }).prepared.length, 1);
});

test('게시 아래 일반 파일은 탐색하지 않고 잘못된 곁 파일은 다음 조회에서도 다시 읽는다', t => {
  const { readHistory } = require('../tools/lib/릴스DM등록이력');
  const { files, options } = fixture(t);
  const lookup = readHistory(options.repo, options.registrationRoot, [], { mediaFallbackRoot: null });
  const draft = read(files[0].draft);
  delete draft._첫DM;
  assert.ok(fs.statSync(files[0].receipt).isFile());
  const candidate = { ...examples[0], draft, account: 'yuhobuilds-instagram', url: read(files[0].receipt).판[0].주소 };
  const side = path.join(path.dirname(files[1].draft), 'dm-폴더.json');
  const attempted = [];
  const readFile = fs.readFileSync;
  t.mock.method(fs, 'readFileSync', (file, ...args) => {
    if (typeof file === 'string' && path.basename(file) === 'dm-폴더.json') attempted.push(file);
    return readFile(file, ...args);
  });
  fs.writeFileSync(side, '{');
  for (let i = 0; i < 2; i++) assert.throws(() => lookup(candidate), e => e.cause instanceof SyntaxError);
  save(side, { schema: 'synk-reels-dm-folder/v1', previous_folder_id: draft.dm.resource.folder_id, folder_id: 'DEDICATEDFOLDER_0003' });
  assert.equal(lookup(candidate).state, 'resource_folder_in_use');
  assert.ok(attempted.every(file => fs.statSync(path.dirname(file)).isDirectory()));
});

test('이력 조회에서 폴더 링크로 남은 이전 자료 폴더 점유도 유지한다', t => {
  const { files, options } = fixture(t);
  const draft = read(files[0].draft);
  delete draft._첫DM;
  save(files[0].draft, draft);
  const moved = path.join(options.repo, 'previous', '게시', 'item');
  fs.mkdirSync(moved, { recursive: true });
  save(path.join(moved, 'dm-폴더.json'), { schema: 'synk-reels-dm-folder/v1',
    previous_folder_id: draft.dm.resource.folder_id, folder_id: 'DEDICATEDFOLDER_0003' });
  const marketing = path.join(options.repo, 'docs', '마케팅');
  const type = process.platform === 'win32' ? 'junction' : 'dir';
  const check = () => run({ ...options, historyFor: undefined, episodes: [examples[0].episode] }).results.map(r => r.state);
  assert.deepEqual(check(), ['eligible']);
  const link = path.join(marketing, 'previous');
  fs.symlinkSync(path.join(options.repo, 'previous'), link, type);
  assert.deepEqual(check(), ['resource_folder_in_use']);
  fs.unlinkSync(link);
  fs.symlinkSync(moved, path.join(path.dirname(files[0].receipt), 'alias'), type);
  assert.deepEqual(check(), ['resource_folder_in_use']);
});

test('12-15 2차 — 옛 계획을 모두 정리해도, 다른 릴스가 그 폴더에서 전용 폴더로 옮겨 간 곁 파일이 있으면 resource_folder_in_use', t => {
  const { files, options } = fixture(t);
  // 게시결과.json 등 일반 파일 밑에서 곁 파일을 찾으면 Linux는 ENOTDIR, Windows는 ENOENT를 돌려준다.
  const readFile = fs.readFileSync;
  const invalidPaths = new Set(files.map(f => path.join(f.receipt, 'dm-폴더.json')));
  t.mock.method(fs, 'readFileSync', function (file, ...args) {
    if (invalidPaths.has(file)) throw Object.assign(new Error('not a directory'), { code: 'ENOTDIR' });
    return readFile.call(this, file, ...args);
  });
  const real = { ...options, historyFor: undefined };
  const d1 = read(files[1].draft);
  const 공용 = d1.dm.resource.folder_id;
  files.forEach(f => { const d = read(f.draft); delete d._첫DM?.등록; save(f.draft, d); });
  const args = { ...real, write: true, allowUnappliedRefresh: true };
  // 계획은 하나도 없다. 1편이 공용 폴더에서 전용 폴더로 옮겨 간 곁 파일만 남아 있다(PDF합치기 · 받아쓰기 실제 자리)
  save(path.join(path.dirname(files[1].draft), 'dm-폴더.json'), { schema: 'synk-reels-dm-folder/v1',
    library_root: d1.dm.resource.library_root, previous_folder_id: 공용, folder_id: 'DEDICATEDFOLDER_0003' });
  const r = run({ ...args, episodes: [examples[0].episode] });
  assert.deepEqual(r.prepared, [], '공용 폴더로 새 계획을 만들지 않는다');
  assert.deepEqual(r.results.map(x => x.state), ['resource_folder_in_use']);
  // 곁 파일의 두 폴더가 같으면(옮겨 가지 않았으면) 근거로 보지 않는다
  save(path.join(path.dirname(files[1].draft), 'dm-폴더.json'), { schema: 'synk-reels-dm-folder/v1',
    library_root: d1.dm.resource.library_root, previous_folder_id: 공용, folder_id: 공용 });
  assert.equal(run({ ...args, episodes: [examples[0].episode] }).prepared.length, 1);
});

// ── 12-06 v4 검수(auto-3p-t1-dm-v4-20261206) 회귀 ─────────────

test('GA3 — v3 장부에서 게시 영수증만 보고 applied로 찍힌 행은 v4 이전 때 Talk 등록 완료 근거가 없으면 committing으로 보정하고, 완료 근거가 있는 행만 applied로 둔다', t => {
  const { options } = fixture(t);
  const file = path.join(options.repo, 'private', 'v3.sqlite');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const planDir = path.join(options.repo, '.tmp', 'v3-plans');
  fs.mkdirSync(planDir, { recursive: true });
  const 영수증만 = path.join(planDir, '영수증만.json'), 등록됨 = path.join(planDir, '등록됨.json'), 저널미완 = path.join(planDir, '저널미완.json');
  const 흔적없음 = path.join(planDir, '흔적없음.json'), 다른코드 = path.join(planDir, '다른코드.json');
  for (const p of [영수증만, 등록됨, 저널미완, 흔적없음, 다른코드]) { save(p, { items: [{ id: itemId, approval: { version: 2 } }] }); save(publisher.resultFileFor(p), { items: {} }); }
  const 등록뿌리 = path.join(options.repo, 'private', 'v3-registration');
  fs.mkdirSync(등록뿌리, { recursive: true });
  const 키 = p => createHash('sha256').update(JSON.stringify({ itemId, planFile: path.resolve(p) })).digest('hex');
  save(path.join(등록뿌리, 키(등록됨) + '.status.json'), { state: 'registered', routing_code: 'D0456' });
  save(path.join(등록뿌리, 키(등록됨) + '.journal.json'), { stage: 'complete' });
  save(path.join(등록뿌리, 키(저널미완) + '.status.json'), { state: 'registered', routing_code: 'D0457' });
  save(path.join(등록뿌리, 키(저널미완) + '.journal.json'), { stage: 'uploading' });
  // GA8(r2) — Talk 등록은 끝났지만 게시결과.json에 등록 흔적이 없거나 다른 코드의 흔적만 있으면 applied로 두지 않는다
  for (const [p, code] of [[흔적없음, 'D0458'], [다른코드, 'D0459']]) {
    save(path.join(등록뿌리, 키(p) + '.status.json'), { state: 'registered', routing_code: code });
    save(path.join(등록뿌리, 키(p) + '.journal.json'), { stage: 'complete' });
  }
  게시흔적(options.repo, 'ep-b', 'POSTB', 'D0456');
  게시흔적(options.repo, 'ep-f', 'POSTF', null);
  게시흔적(options.repo, 'ep-g', 'POSTG', 'D0999');
  const v3 = new DatabaseSync(file);
  v3.exec(`CREATE TABLE requests (post TEXT PRIMARY KEY, episode TEXT NOT NULL, item TEXT NOT NULL, fingerprint TEXT NOT NULL,
    card TEXT NOT NULL, notified INTEGER NOT NULL DEFAULT 0, plan_hash TEXT NOT NULL DEFAULT '', exec_status TEXT NOT NULL DEFAULT 'open',
    exec_token TEXT, claimed_at INTEGER, UNIQUE(episode,item))`);
  v3.exec(`CREATE TABLE folder_failures (key TEXT PRIMARY KEY, code TEXT NOT NULL, fail_count INTEGER NOT NULL DEFAULT 1, last_failed_at INTEGER NOT NULL)`);
  const ins = v3.prepare("INSERT INTO requests(post,episode,item,fingerprint,card,plan_hash,exec_status) VALUES(?,?,?,?,?,?,?)");
  ins.run('POSTA', 'ep-a', itemId, 'fa', JSON.stringify({ planFile: 영수증만, planHash: 'a'.repeat(64) }), 'a'.repeat(64), 'applied');
  ins.run('POSTB', 'ep-b', itemId, 'fb', 흔적카드('ep-b', 'POSTB', 등록됨, 'b'.repeat(64)), 'b'.repeat(64), 'applied');
  ins.run('POSTF', 'ep-f', itemId, 'ff', 흔적카드('ep-f', 'POSTF', 흔적없음, 'f'.repeat(64)), 'f'.repeat(64), 'applied');
  ins.run('POSTG', 'ep-g', itemId, 'fg', 흔적카드('ep-g', 'POSTG', 다른코드, '0'.repeat(64)), '0'.repeat(64), 'applied');
  ins.run('POSTC', 'ep-c', itemId, 'fc', JSON.stringify({ planFile: 저널미완, planHash: 'c'.repeat(64) }), 'c'.repeat(64), 'applied');
  ins.run('POSTD', 'ep-d', itemId, 'fd', '{깨진', '', 'applied');
  ins.run('POSTE', 'ep-e', itemId, 'fe', JSON.stringify({ planFile: 영수증만, planHash: 'e'.repeat(64) }), 'e'.repeat(64), 'open');
  v3.exec('PRAGMA user_version = 3');
  v3.close();
  승인요청.openRequests(file, true, { registrationRoot: 등록뿌리, repo: options.repo }).close();
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 4);
    const 상태 = Object.fromEntries(db.prepare('SELECT post, exec_status FROM requests').all().map(r => [r.post, r.exec_status]));
    assert.deepEqual(상태, { POSTA: 'committing', POSTB: 'applied', POSTC: 'committing', POSTD: 'committing', POSTE: 'open', POSTF: 'committing', POSTG: 'committing' });
  } finally { db.close(); }
  // 한 번만 이전한다 — 다시 열어도 바뀌지 않는다
  승인요청.openRequests(file, true, { registrationRoot: 등록뿌리, repo: options.repo }).close();
  assert.equal(장부행(file, 'POSTB').exec_status, 'applied');
});

test('CA3 — 임대 만료 회수 UPDATE가 한 행도 바꾸지 못하면(그 사이 다른 실행이 잡음) open으로 보지 않고 「이미 실행을 시작한 요청」으로 멈춘다', t => {
  const { files, options } = fixture(t);
  const args = { ...options, episodes: [examples[0].episode], write: true };
  const [card] = run(args).prepared;
  const file = options.requestFile;
  const t0 = Date.now() - 16 * 60 * 1000;
  assert.deepEqual(승인요청.claimExecution(card.postId, card.planHash, 'tok-dead', file, { now: t0 }), { ok: true });
  // 회수 UPDATE가 0행을 바꾸는 경합을 재생한다 — 읽은 행과 같은 claimed_at 조건이 다른 실행의 새 클레임 때문에 맞지 않는다
  const db = new DatabaseSync(file);
  db.exec(`CREATE TRIGGER race_reclaim BEFORE UPDATE OF exec_status ON requests
    WHEN OLD.exec_status = 'executing' AND NEW.exec_status = 'open' AND OLD.exec_token = 'tok-dead'
    BEGIN SELECT RAISE(IGNORE); END`);
  db.close();
  // ① 원고가 그대로여도 메모리에서만 open으로 보고 「준비된 열린 요청」으로 돌려주지 않는다
  const 그대로 = run(args);
  assert.deepEqual(그대로.results.map(x => [x.state, x.reason, x.execStatus]), [['needs_reconciliation', '이미 실행을 시작한 요청입니다.', undefined]]);
  assert.deepEqual(그대로.awaitingNotice, []);
  // ② 원고가 바뀌어도 새 계획을 만들지 않는다
  const 앞묶음 = fs.readdirSync(options.bundleRoot).sort();
  const draft = read(files[0].draft);
  draft.dm.public_reply_text = '회수 경합 중 바뀐 공개 답글';
  save(files[0].draft, draft);
  const r = run({ ...args, allowUnappliedRefresh: true });
  assert.deepEqual(r.results.map(x => [x.state, x.reason]), [['needs_reconciliation', '이미 실행을 시작한 요청입니다.']]);
  assert.deepEqual(r.prepared, []);
  assert.deepEqual(fs.readdirSync(options.bundleRoot).sort(), 앞묶음, '새 계획 폴더를 만들지 않는다');
  const 행 = 장부행(file, card.postId);
  assert.deepEqual([행.exec_status, 행.exec_token, 행.plan_hash], ['executing', 'tok-dead', card.planHash]);
});
