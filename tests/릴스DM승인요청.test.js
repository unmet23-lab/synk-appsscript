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
  { episode: 'yuhobuilds_PDF사용량_20261121', keyword: 'PDF', post: 'DgNDlDdPz79', anchor: 'pdf-to-text' },
  { episode: 'yuhobuilds_받아쓰기_20261123', keyword: '받아쓰기', post: 'DgPoYb0zGay', anchor: 'audio-to-text-local' },
];
const itemId = '01-yuhobuilds-instagram';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const save = (file, object) => fs.writeFileSync(file, JSON.stringify(object), 'utf8');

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
  const files = examples.map(({ episode }) => {
    const publication = path.join(episode, '게시');
    const draft = copy(path.join(publication, itemId, '원고.json'));
    const schedule = read(copy(path.join(publication, '준비.json')));
    copy(path.join(publication, '프롬프트_초안.json'));
    const receipt = copy(path.join(publication, '게시결과.json'));
    const receipts = read(receipt);
    const instagram = receipts.판.find(row => row.계정 === 'yuhobuilds-instagram');
    // CI 사본에는 대용량 영상이 없다. 원고·계정·게시 주소는 실제 두 편에서 읽고
    // 각 영상과 그 영상에 대응하는 영수증 지문만 시험 바이트로 교체한다.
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
    assert.deepEqual(publisher.verifyDependencies(item), []);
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
  assert.throws(() => acknowledge(pdf.postId, stt.planHash, options.requestFile), /지문/);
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
