// TOPIK 모의시험을 짓고 검수하는 도구(experiences/topik-mock/build.mjs · tools/)의 시험.
//   node --test tests/topik-mock-tools.test.mjs
// 문항 묶음(data/parts)은 계속 바뀌므로 읽지 않는다. 문항과 응답은 여기서 짓고, 돈이 드는 호출(Opus · 카본 · 음성)과 바깥 주소는 가짜로 넣는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { CSP, cspCheck, pngSize, replaceDist, vendorLoads } from '../experiences/topik-mock/build.mjs';
import { checkItem, checkPart, hasFigure } from '../experiences/topik-mock/tools/문항검사.mjs';
import { acquire, replaceFiles } from '../experiences/topik-mock/tools/잠금.mjs';
import { draw, pictureProblems } from '../experiences/topik-mock/tools/그림만들기.mjs';
import { buildForm } from '../experiences/topik-mock/tools/합치기.mjs';
import { bundle, paperItems } from '../experiences/topik-mock/tools/현지어묶음.mjs';
import { mockHash, mockOutcome } from '../experiences/topik-mock/tools/지문.mjs';
import { audioUnits, isReady, parseArgs, previewLine, publish, spentChars } from '../experiences/topik-mock/tools/소리굽기.mjs';
import { applyToParts, judgeSplits, mergeAll, packetId, prepare, receiveClaude, responses, runCarbon, sendClaude, status } from '../experiences/topik-mock/tools/검수.mjs';

const require = createRequire(import.meta.url);
const { langsOf } = require('../experiences/topik-mock/tools/화면흐름.cjs');
const { serve } = require('../experiences/topik-mock/tools/화면확인.cjs');

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topik-mock-도구-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const quiet = () => {};
/** 폴더에 파일을 쓴다: { '경로': '내용' }. */
function put(dir, files) {
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}

// ── 검수 도구 ──
const choice = (id, over = {}) => ({ id, rev: 1, exam: 'topik-i', section: 'reading', number: 31, points: 3, officialType: 'TI-R-31', question: '무엇에 대한 이야기입니까?', passage: '오늘은 비가 옵니다.',
  choices: ['날씨', '음식', '가족', '시간'], answer: 0, explanation: { ko: '비', en: 'rain', mn: 'бороо' }, choiceNotes: ['비', '없음', '없음', '없음'], review: [], reviewStatus: 'draft', ...over });
const opus = verdict => ({ blind: { solved: 0, alsoDefensible: [], reason: '' }, review: { verdict, solved: 0, summary: `Opus ${verdict}`, fixes: [] }, errors: [] });
const carbon = (ref, verdict) => ({ ref, verdict, solved: 0, summary: `카본 ${verdict}`, fixes: [], translation_match: { ok: true, note: '' } });
/** 문항 하나짜리 검수 묶음. verdicts = [Opus, 카본]이면 받은 응답까지 넣는다. */
function reviewPacket(base, name, items, verdicts = null, { createdAt = null } = {}) {
  let packet = prepare(name, { base, from: [{ name: 'a.json', data: { items } }] });
  const dir = path.join(base, name);
  if (createdAt) { packet = { ...packet, createdAt }; writeJson(path.join(dir, 'packet.json'), packet); }
  if (verdicts) {
    writeJson(path.join(dir, 'claude.json'), { packet: packetId(packet), results: Object.fromEntries(packet.units.map(u => [u.ref, opus(verdicts[0])])) });
    writeJson(path.join(dir, 'argon.json'), { packet: packetId(packet), calls: [], results: Object.fromEntries(packet.units.map(u => [u.ref, carbon(u.ref, verdicts[1])])) });
  }
  return { packet, dir };
}
const judged = verdict => ({ 응답: { content: [{ type: 'text', text: JSON.stringify({ verdict, reason: `판정 ${verdict}`, fixes: [] }) }], usage: { input_tokens: 1, output_tokens: 1 } } });

test('검수 반영: 엇갈린 채 적은 문항은 최종 판정으로 갈아 끼우고, 같은 판정을 또 반영하면 그대로 둔다', async t => {
  const base = temp(t), parts = path.join(base, 'parts'), file = path.join(parts, 'a.json'), item = choice('ti-m01-r31');
  fs.mkdirSync(parts);
  writeJson(file, { items: [item] });
  const { packet, dir } = reviewPacket(base, 'p1', [item], ['pass', 'fix']);
  applyToParts(packet, mergeAll(packet, responses(dir)), { dir: parts });
  assert.deepEqual([readJson(file).items[0].reviewStatus, mockOutcome(readJson(file).items[0])], ['held', 'split']);

  await judgeSplits(packet, dir, { 클로드: { 보내기: async () => judged('pass') }, log: quiet });
  const merged = mergeAll(packet, responses(dir));
  assert.deepEqual(applyToParts(packet, merged, { dir: parts }).changed, [item.id]);
  const done = readJson(file).items[0];
  assert.deepEqual([done.reviewStatus, mockOutcome(done), done.review.map(entry => entry.stage)], ['ai-reviewed', 'pass', ['claude', 'argon', 'adjudication']]);

  // 같은 판정을 또 반영하거나, 판정 파일을 잃은 채 반영해도 최종 판정이 남는다.
  const before = fs.readFileSync(file, 'utf8');
  assert.deepEqual(applyToParts(packet, merged, { dir: parts }).stale, [item.id]);
  assert.deepEqual(applyToParts(packet, mergeAll(packet, { ...responses(dir), judge: {} }), { dir: parts }).stale, [item.id]);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});

test('최종 판정은 자기가 본 두 응답에만 걸린다', async t => {
  const base = temp(t), parts = path.join(base, 'parts'), file = path.join(parts, 'a.json'), item = choice('ti-m01-r31'), at = '2026-12-04T10:00:00.000Z';
  fs.mkdirSync(parts);
  writeJson(file, { items: [item] });
  const first = reviewPacket(base, 'p1', [item], ['fix', 'pass']);
  await judgeSplits(first.packet, first.dir, { 클로드: { 보내기: async () => judged('pass') }, log: quiet });
  applyToParts(first.packet, mergeAll(first.packet, responses(first.dir)), { dir: parts, at });
  assert.equal(mockOutcome(readJson(file).items[0]), 'pass');

  // 같은 내용을 다시 검수한 뒤 묶음이 둘 다 「고침」이면, 같은 시각에 적혔어도 앞 묶음의 통과 판정이 이기지 않는다.
  const second = reviewPacket(base, 'p2', [item], ['fix', 'fix'], { createdAt: new Date(Date.parse(first.packet.createdAt) + 1000).toISOString() });
  applyToParts(second.packet, mergeAll(second.packet, responses(second.dir)), { dir: parts, at });
  assert.deepEqual([readJson(file).items[0].reviewStatus, mockOutcome(readJson(file).items[0])], ['held', 'fix']);

  // 지문을 적기 전의 판정 줄(basis 없음)은 같은 묶음의 두 응답에 그대로 걸린다.
  const rows = [['claude', 'fix'], ['argon', 'pass'], ['adjudication', 'pass']].map(([stage, verdict]) => ({ stage, verdict, at, rev: 1, hash: mockHash(item), packet: 'old' }));
  assert.equal(mockOutcome({ ...item, review: rows }), 'pass');
  assert.equal(mockOutcome({ ...item, review: [...rows, { ...rows[0], packet: 'new' }, { ...rows[1], packet: 'new' }] }), 'split');
  // 묶음 이름이 없는 줄끼리는 같은 묶음으로 보지 않는다(판정이 그 두 응답을 봤는지 알 수 없다).
  assert.equal(mockOutcome({ ...item, review: rows.map(({ packet, ...row }) => row) }), 'split');
  assert.equal(mockOutcome({ ...item, review: rows.map(row => ({ ...row, packet: '' })) }), 'split');
});

test('검수 묶음 이름은 한 번만 준비되고, 다시 준비한 묶음에 앞 묶음의 응답이 섞이지 않는다', async t => {
  const base = temp(t), [one, two] = [choice('ti-m01-r31'), choice('ti-m01-r32', { number: 32 })];
  const { packet, dir } = reviewPacket(base, 'p1', [one]), kept = fs.readFileSync(path.join(dir, 'packet.json'), 'utf8');
  assert.throws(() => reviewPacket(base, 'p1', [two]), /이미 있는 묶음/);
  assert.equal(fs.readFileSync(path.join(dir, 'packet.json'), 'utf8'), kept);
  // 다른 준비가 이름을 먼저 잡고 짓는 중(packet.json이 아직 없음)이어도 덮지 않는다.
  fs.mkdirSync(path.join(base, 'busy'));
  assert.throws(() => reviewPacket(base, 'busy', [two]), /이미 있는 묶음/);
  assert.ok(fs.existsSync(path.join(base, 'busy')));

  // 응답을 기다리는 사이 같은 이름이 다시 준비되면 늦게 온 응답은 버린다.
  const late = async () => { fs.rmSync(dir, { recursive: true }); reviewPacket(base, 'p1', [two]); return { text: JSON.stringify({ seen: ['u001'], items: [carbon('u001', 'pass')] }) }; };
  await assert.rejects(runCarbon(packet, dir, { call: late, log: quiet }), /이 묶음의 것이 아니다/);
  assert.equal(fs.existsSync(path.join(dir, 'argon.json')), false);
  // 앞 묶음으로 보낸 일괄의 결과는 받지도 합치지도 않는다.
  const now = readJson(path.join(dir, 'packet.json')), old = { custom_id: `u001-review-${packetId(packet)}`, result: { type: 'errored' } };
  writeJson(path.join(dir, 'claude-batch.json'), { 배치id: 'b1', 키이름: 'k', packet: packetId(now) });
  for (const custom_id of [old.custom_id, 'u001-review']) await assert.rejects(receiveClaude(now, dir, { 클로드: { 배치결과: async () => ({ 결과: [{ ...old, custom_id }], 합계: {} }) } }), /이 묶음의 것이 아니다/, custom_id);
  for (const packet of [old.custom_id.split('-')[2], undefined]) assert.throws(() => mergeAll(now, { claude: { packet, results: { u001: opus('pass') } }, argon: null }), /이 묶음의 것이 아니다/);
});

test('카본이 한 문항에 판정을 둘 주면 쓰지 않고 다시 묻는다. 묶음 크기와 동시 호출은 양의 정수다', async t => {
  const { packet, dir } = reviewPacket(temp(t), 'p1', [choice('ti-m01-r31')]);
  const answer = items => async () => ({ text: JSON.stringify({ seen: ['u001'], items }) });
  assert.deepEqual((await runCarbon(packet, dir, { call: answer([carbon('u001', 'fix'), carbon('u001', 'pass')]), log: quiet })).results, {});
  let 부름; // 검수라고 알려야 2027-01-03까지 웹 대신 agy가 받는다(12-25 검수 A4)
  assert.equal((await runCarbon(packet, dir, { call: a => { 부름 = a; return answer([carbon('u001', 'fix')])(); }, log: quiet })).results.u001.verdict, 'fix');
  assert.deepEqual([부름.웹먼저, 부름.검수], [true, true]);
  for (const bad of [{ groupSize: -1 }, { groupSize: 0 }, { groupSize: 1.5 }, { parallel: NaN }]) await assert.rejects(runCarbon(packet, dir, { call: answer([]), log: quiet, ...bad }), /1 이상의 정수/);
});

test('일괄은 한 번만 보낸다: 보내다 실패하면 자리표가 남아, 접수되지 않은 것을 사람이 확인하고 지운 뒤에만 다시 나간다', async t => {
  const { packet, dir } = reviewPacket(temp(t), 'p1', [choice('ti-m01-r31')]), batchFile = path.join(dir, 'claude-batch.json');
  let sent = 0;
  const send = answer => sendClaude(packet, dir, { 클로드: { 배치보내기: async () => { sent += 1; return answer(); } } });
  await assert.rejects(send(() => { throw new Error('응답을 읽다 끊김'); }), /끊김/);
  await assert.rejects(send(() => assert.fail('다시 보냈다')), /접수되지 않은 것을 확인하고/);
  await assert.rejects(receiveClaude(packet, dir, { 클로드: {} }), /보내다 실패했다/);
  fs.rmSync(batchFile);
  assert.deepEqual([(await send(() => ({ 배치id: 'b1', 키이름: 'k1' }))).배치id, readJson(batchFile).packet, sent], ['b1', packetId(packet), 2]);
});

test('엇갈린 문항의 판정은 한 번만 산다', async t => {
  const { packet, dir } = reviewPacket(temp(t), 'p1', [choice('ti-m01-r31')], ['pass', 'fix']);
  let calls = 0, answer;
  const wait = new Promise(resolve => { answer = resolve; });
  const slow = { 보내기: async () => { calls += 1; await wait; return judged('pass'); } };
  const first = judgeSplits(packet, dir, { 클로드: slow, log: quiet });
  await assert.rejects(judgeSplits(packet, dir, { 클로드: slow, log: quiet }), /다른 판정 보내기가 도는 중/);
  answer(); await first;
  await judgeSplits(packet, dir, { 클로드: slow, log: quiet });
  assert.deepEqual([calls, mergeAll(packet, responses(dir)).u001.outcome], [1, 'pass']);

  // 판정 뒤 두 의견 가운데 하나가 바뀌면 그 판정은 쓰지 않는다.
  const argon = readJson(path.join(dir, 'argon.json'));
  argon.results.u001 = carbon('u001', 'drop');
  writeJson(path.join(dir, 'argon.json'), argon);
  assert.equal(mergeAll(packet, responses(dir)).u001.outcome, 'split');

  // 응답을 못 받아 청구됐는지 모르는 요청은 「다시」를 줄 때만 또 보낸다. 거절된 요청은 그냥 다시 보낸다.
  const fail = extra => ({ 보내기: async () => { throw Object.assign(new Error('실패'), extra); } });
  await assert.rejects(judgeSplits(packet, dir, { 클로드: fail({}), log: quiet }), /실패/);
  await assert.rejects(judgeSplits(packet, dir, { 클로드: fail({ 청구모름: true }), log: quiet }), /실패/);
  assert.deepEqual((await judgeSplits(packet, dir, { 클로드: slow, log: quiet })).map(unit => unit.id), ['ti-m01-r31']);
  assert.equal(calls, 1);
  await judgeSplits(packet, dir, { 클로드: slow, again: true, log: quiet });
  assert.deepEqual([calls, mergeAll(packet, responses(dir)).u001.outcome], [2, 'pass']);
});

test('같은 문항을 같은 이름으로 다시 준비하면 묶음 지문이 달라 앞 회차의 응답이 섞이지 않고, 보내는 사이 다시 준비되면 일괄 번호를 새 자리표에 적지 않는다', async t => {
  const base = temp(t), item = choice('ti-m01-r31');
  const first = reviewPacket(base, 'p1', [item]);
  fs.rmSync(first.dir, { recursive: true });
  const second = reviewPacket(base, 'p1', [item]);
  assert.notEqual(packetId(first.packet), packetId(second.packet), '같은 문항과 기준이어도 준비 회차가 다르다');
  assert.notEqual(packetId(second.packet), packetId({ ...second.packet, rubric: { ...second.packet.rubric, sha: 'other' } }), '기준 글이 다르면 다른 묶음');
  assert.throws(() => mergeAll(second.packet, { claude: { packet: packetId(first.packet), results: { u001: opus('pass') } }, argon: null }), /이 묶음의 것이 아니다/);

  const { packet, dir } = reviewPacket(base, 'p2', [item]);
  const late = { 배치보내기: async () => { fs.rmSync(dir, { recursive: true }); reviewPacket(base, 'p2', [item]); return { 배치id: 'b-old', 키이름: 'k' }; } };
  await assert.rejects(sendClaude(packet, dir, { 클로드: late }), /b-old.*묶음이 바뀌어/);
  assert.equal(fs.existsSync(path.join(dir, 'claude-batch.json')), false, '새 묶음에는 자리표가 없다');
});

test('회차 표가 없는 옛 묶음은 그때의 셈(문항만)으로 지문을 재서, 받아 둔 응답을 다시 사지 않고 합친다', t => {
  const { packet } = reviewPacket(temp(t), 'p1', [choice('ti-m01-r31')]);
  const old = { ...packet };
  delete old.round;
  const id = createHash('sha256').update(JSON.stringify(old.units.map(u => [u.ref, u.id, u.rev ?? null, u.hash]))).digest('hex').slice(0, 16);
  assert.equal(packetId(old), id, '옛 묶음은 문항만으로 잰다');
  assert.notEqual(packetId(packet), id, '회차 표가 있는 묶음은 회차와 기준 글까지 잰다');
  const saved = { claude: { packet: id, results: { u001: opus('pass') } }, argon: { packet: id, calls: [], results: { u001: carbon('u001', 'pass') } } };
  assert.equal(mergeAll(old, saved).u001.outcome, 'pass');
  assert.throws(() => mergeAll(packet, saved), /이 묶음의 것이 아니다/);
});

test('지문(basis)이 없는 판정은 지금 두 의견이 엇갈려도 쓰지 않는다', t => {
  const { packet, dir } = reviewPacket(temp(t), 'p1', [choice('ti-m01-r31')], ['fix', 'pass']);
  writeJson(path.join(dir, 'judge.json'), { u001: { verdict: 'pass', reason: '옛 판정', fixes: [], at: '2026-12-01T00:00:00.000Z' } });
  assert.equal(mergeAll(packet, responses(dir)).u001.outcome, 'split');
});

test('판정 뒤 한 검수자의 고칠 점만 바뀌어도 반영은 앞서 적은 최종 판정을 걷어 내고 엇갈림으로 되돌린다', async t => {
  const base = temp(t), parts = path.join(base, 'parts'), file = path.join(parts, 'a.json'), item = choice('ti-m01-r31');
  fs.mkdirSync(parts);
  writeJson(file, { items: [item] });
  const { packet, dir } = reviewPacket(base, 'p1', [item], ['fix', 'pass']);
  await judgeSplits(packet, dir, { 클로드: { 보내기: async () => judged('pass') }, log: quiet });
  applyToParts(packet, mergeAll(packet, responses(dir)), { dir: parts });
  assert.equal(readJson(file).items[0].reviewStatus, 'ai-reviewed');
  const claude = readJson(path.join(dir, 'claude.json'));
  claude.results.u001.review.fixes = ['보기 3을 다듬는다'];
  writeJson(path.join(dir, 'claude.json'), claude);
  const merged = mergeAll(packet, responses(dir));
  assert.equal(merged.u001.outcome, 'split');
  assert.deepEqual(applyToParts(packet, merged, { dir: parts }).changed, [item.id]);
  const now = readJson(file).items[0];
  assert.deepEqual([now.reviewStatus, mockOutcome(now), now.review.map(entry => entry.stage)], ['held', 'split', ['claude', 'argon']]);
});

test('의견이 바뀐 뒤 다시 받은 판정이 같은 결론이어도 새 의견 지문을 적어 두어, 판정 파일 없이 다시 반영할 때 그 판정을 지킨다', async t => {
  const base = temp(t), parts = path.join(base, 'parts'), file = path.join(parts, 'a.json'), item = choice('ti-m01-r31');
  fs.mkdirSync(parts);
  writeJson(file, { items: [item] });
  const { packet, dir } = reviewPacket(base, 'p1', [item], ['fix', 'pass']);
  const judge = () => judgeSplits(packet, dir, { 클로드: { 보내기: async () => judged('pass') }, log: quiet });
  const apply = (answers = responses(dir)) => applyToParts(packet, mergeAll(packet, answers), { dir: parts });
  const opinionsOf = () => readJson(file).items[0].review.find(entry => entry.stage === 'adjudication').opinions;
  await judge();
  apply();
  const before = opinionsOf();
  const argon = readJson(path.join(dir, 'argon.json'));
  argon.results.u001.fixes = ['보기 2를 다듬는다'];
  writeJson(path.join(dir, 'argon.json'), argon);
  await judge();
  assert.deepEqual(apply().changed, [item.id], '같은 결론이어도 새 의견을 보고 내린 판정이라 다시 적는다');
  assert.notDeepEqual(opinionsOf(), before);
  assert.deepEqual(apply({ ...responses(dir), judge: {} }).stale, [item.id]);
  const now = readJson(file).items[0];
  assert.deepEqual([now.reviewStatus, mockOutcome(now), now.review.map(entry => entry.stage)], ['ai-reviewed', 'pass', ['claude', 'argon', 'adjudication']]);
});

test('판정 파일 없이 다시 반영할 때 앞서 적은 최종 판정은 이 회차에 지금 두 의견(고칠 점까지)을 보고 내린 것만 지킨다', async t => {
  const base = temp(t), parts = path.join(base, 'parts'), file = path.join(parts, 'a.json'), [one, two] = [choice('ti-m01-r31'), choice('ti-m01-r32', { number: 32 })];
  fs.mkdirSync(parts);
  writeJson(file, { items: [one, two] });
  const state = id => { const now = readJson(file).items.find(x => x.id === id); return [now.reviewStatus, mockOutcome(now), now.review.map(entry => entry.stage)]; };
  const judgedOnce = async (name, item) => {
    const made = reviewPacket(base, name, [item], ['fix', 'pass']);
    await judgeSplits(made.packet, made.dir, { 클로드: { 보내기: async () => judged('pass') }, log: quiet });
    applyToParts(made.packet, mergeAll(made.packet, responses(made.dir)), { dir: parts });
    assert.deepEqual(state(item.id), ['ai-reviewed', 'pass', ['claude', 'argon', 'adjudication']]);
    return made;
  };
  const lost = ({ packet, dir }) => applyToParts(packet, mergeAll(packet, { ...responses(dir), judge: {} }), { dir: parts });

  // 판정 파일만 잃었으면(같은 회차, 같은 두 의견) 최종 판정을 지킨다.
  const first = await judgedOnce('p1', one);
  assert.deepEqual(lost(first).stale, [one.id]);
  // 카본의 고칠 점만 바뀌었으면 그 판정은 지금 의견을 보고 내린 것이 아니다.
  const argon = readJson(path.join(first.dir, 'argon.json'));
  argon.results.u001.fixes = ['보기 2를 다듬는다'];
  writeJson(path.join(first.dir, 'argon.json'), argon);
  assert.deepEqual(lost(first).changed, [one.id]);
  assert.deepEqual(state(one.id), ['held', 'split', ['claude', 'argon']]);

  // 같은 이름으로 새 회차를 준비했으면 두 의견이 같아도 앞 회차의 판정은 지키지 않는다.
  const second = await judgedOnce('p2', two);
  fs.rmSync(second.dir, { recursive: true });
  const again = reviewPacket(base, 'p2', [two], ['fix', 'pass'], { createdAt: new Date(Date.parse(second.packet.createdAt) + 1000).toISOString() });
  assert.deepEqual(lost(again).changed, [two.id]);
  assert.deepEqual(state(two.id), ['held', 'split', ['claude', 'argon']]);
});

test('카본 호출 하나가 저장하다 멈춰도 이미 나간 호출이 끝날 때까지 잠금을 쥔다', async t => {
  const { packet, dir } = reviewPacket(temp(t), 'p1', [choice('ti-m01-r31'), choice('ti-m01-r32', { number: 32 })]), lock = path.join(dir, 'argon.lock');
  let calls = 0, finish;
  const slow = new Promise(resolve => { finish = resolve; });
  const call = async () => {
    calls += 1;
    if (calls === 1) { writeJson(path.join(dir, 'packet.json'), { ...packet, round: 'other' }); return { text: JSON.stringify({ seen: ['u001'], items: [carbon('u001', 'pass')] }) }; }
    await slow;
    return { text: JSON.stringify({ seen: ['u002'], items: [carbon('u002', 'pass')] }) };
  };
  const run = runCarbon(packet, dir, { call, groupSize: 1, parallel: 2, log: quiet }).then(() => null, error => error);
  await new Promise(resolve => { setTimeout(resolve, 50); });
  assert.deepEqual([calls, fs.existsSync(lock)], [2, true], '나간 호출이 남아 있는 동안 잠금을 쥔다');
  finish();
  assert.match(String((await run)?.message), /이 묶음의 것이 아니다/);
  assert.equal(fs.existsSync(lock), false);
});

test('현황은 청사진의 문항이 묶음에 다 있는지 함께 센다', () => {
  const all = status([]).missing;
  assert.equal(all.length, 174);
  const parts = ids => [{ name: 'a.json', data: { items: ids.map(id => choice(id)) } }];
  assert.deepEqual(status(parts(all)).missing, []);
  assert.deepEqual([status(parts(all.slice(1))).missing, status(parts([...all, all[0], '없는 문항'])).extra], [[all[0]], [all[0], '없는 문항']]);
});

// ── 문항 검사 ──
test('51 · 52번: 빈칸마다 앞에 글이 있어야 하고, 지문 조각의 꼴과 쓰지 않는 말을 본다', () => {
  const found = over => checkItem({ id: 'tii-m01-w51', type: 51, domain: 'writing', ...over }).join('\n');
  const [a, b] = [{ blank: 'a' }, { blank: 'b' }], lead = '망원경은 동아리에서 준비하기 때문에 ';
  assert.doesNotMatch(found({ passage: [[lead, a, '. 그날 하늘이 흐리면 별을 볼 수 없으므로 ', b, '.']] }), /passage|빈칸 [ab] 앞/);
  assert.match(found({ passage: [[a, b]] }), /빈칸 a 앞에 답을 미루어 볼 글이 없다/);
  assert.match(found({ passage: [[lead, a, '. ', b, '.']] }), /빈칸 b 앞에/);
  for (const passage of ['글', [], [lead, a, lead, b], [[lead, a, 3, b]], [[lead, { ...a, text: '' }, lead, b]]]) assert.match(found({ passage }), /passage는 문단의 목록/);
  assert.match(found({ heading: '스타벅스 안내' }), /쓰지 않는 말/);
});

test('53번: 화면이 그릴 그래프나 표가 하나는 있고 그 칸이 차 있어야 한다', () => {
  const found = data => checkItem({ id: 'tii-m01-w53', type: 53, domain: 'writing', model: '글', data: { source: '연구소(가상 자료)', lists: [], ...data } }).join('\n');
  const chart = { type: 'bar', title: '이용 건수', unit: '건', source: '연구소(가상 자료)', categories: ['2021년', '2023년'], series: [{ values: [1, 2] }] }, table = { caption: '이용 건수', columns: ['', '2021년'], rows: [['건수', 5]] };
  for (const good of [{ charts: [chart] }, { tables: [table] }]) assert.doesNotMatch(found(good), /data/);
  for (const none of [{ charts: [] }, { charts: [], tables: [] }, {}]) assert.match(found(none), /그래프\(charts\)나 표\(tables\)가 하나는/);
  assert.match(found({ charts: [{ ...chart, series: [{ values: [1] }] }] }), /data\.charts\[0\]/);
  assert.match(found({ tables: [{ ...table, rows: [['건수']] }] }), /data\.tables\[0\]/);
  assert.match(found({ charts: [chart], lists: [{ caption: '까닭', items: [] }] }), /data\.lists\[0\]/);
});

test('꼴이 어긋난 문항이 섞여도 먼저 찾은 문제와 뒤 문항의 문제를 모두 알린다', () => {
  const problems = checkPart({ schema: 'topik-mock-part-1', part: 'ti-l1', author: '시험', items: [null, { id: 'ti-m01-l01', script: [null], set: null }, { id: 'ti-m01-l02', exam: '다른 시험' }] });
  assert.ok(['문항이 객체가 아니다', 'ti-m01-l01: script 줄 꼴', 'ti-m01-l02: exam'].every(part => problems.some(p => p.includes(part))), problems.join('\n'));
});

test('구운 소리에는 파일의 지문(sha256)이 있어야 한다', () => {
  const found = audio => checkItem({ id: 'ti-m01-l01', audio: { file: 'audio/ti-m01-l01.mp3', plays: 2, ...audio } }).filter(p => /audio/.test(p));
  assert.deepEqual(found({ status: 'pending' }), []);
  assert.deepEqual(found({ status: 'ready', sha256: 'a'.repeat(64) }), []);
  assert.match(found({ status: 'ready' })[0], /sha256/);
  assert.match(found({ status: 'pending', url: 'x' })[0], /모르는 칸 url/);
});

// ── 합치기 · 현지어 묶음 ──
test('시험지는 청사진 차례로 다 모였을 때만 짓고, 검수 기록은 싣지 않는다', () => {
  const ids = status([]).missing.filter(id => id.startsWith('ti-')), parts = list => [{ name: 'a.json', data: { items: list.map(id => choice(id)) } }];
  const form = buildForm('topik-i', parts(ids.toReversed()));
  assert.deepEqual([form.items.map(item => item.id), form.items[0].review, form.items[0].reviewStatus], [ids, undefined, undefined]);
  assert.throws(() => buildForm('topik-i', parts(ids.slice(1))), /빠진 문항 1개\(ti-m01-l01\)/);
  assert.throws(() => buildForm('topik-i', [...parts(ids), ...parts(ids.slice(0, 1))]), /두 묶음에 있다/);
});

test('현지어 묶음은 문항 묶음의 지금 글을 시험지 차례로 싣는다', () => {
  const item = (id, exam) => choice(id, { exam, choiceNotesI18n: { en: ['a', 'b', 'c', 'd'], mn: ['а', 'б', 'в', 'г'] } });
  const parts = [[item('tii-m01-r01', 'topik-ii')], [item('ti-m01-r32', 'topik-i'), item('ti-m01-r31', 'topik-i')]].map((items, i) => ({ name: `${i}.json`, data: { items } }));
  assert.deepEqual(paperItems(parts).map(({ id }) => id), ['ti-m01-r31', 'ti-m01-r32', 'tii-m01-r01']);
  assert.throws(() => paperItems(parts, ['ti-m01-r31', 'x']), /없는 문항: x/);
  const keys = kind => bundle([kind], paperItems(parts)).index.flatMap(row => row.keys);
  assert.deepEqual([keys('해설'), keys('풀이').length], [['ti-m01-r31', 'ti-m01-r32', 'tii-m01-r01'], 12]);
  // 번호와 줄바꿈까지 세어 600자를 넘지 않게 나눈다.
  const many = Array.from({ length: 40 }, (_, i) => ({ ...item(`r${i}`, 'topik-i'), explanation: { ko: '글', en: 'a', mn: 'б'.repeat(28) } }));
  const sizes = [...bundle(['해설'], many).files].filter(([name]) => name.startsWith('mn-')).map(([, text]) => text.split('---\n')[1].length);
  assert.ok(sizes.length === 3 && sizes.every(size => size <= 600), String(sizes));
});

// ── 소리 굽기(음성은 사지 않는다) ──
const passed = item => ({ ...item, review: ['claude', 'argon'].map(stage => ({ stage, verdict: 'pass', at: '2026-12-04T10:00:00.000Z', rev: item.rev, hash: mockHash(item), packet: 'p1' })) });
const listening = (id, over = {}) => passed(choice(id, { section: 'listening', passage: null, script: [{ speaker: '여자', text: '내일 만나요.' }], set: { id: 'ti-m01-s25' }, audio: { file: 'audio/ti-m01-s25.mp3', plays: 2, status: 'pending' }, ...over }));

test('구운 소리는 굽는 사이 대본이나 검수가 바뀌지 않았을 때만 파일 지문과 함께 넣는다', t => {
  const root = temp(t), dir = path.join(root, 'parts'), file = path.join(dir, 'a.json'), mp3 = path.join(root, 'new.mp3'), out = path.join(root, 'audio', 'ti-m01-s25.mp3');
  const items = [listening('ti-m01-l25'), listening('ti-m01-l26', { number: 26 })], unit = audioUnits([{ name: 'a.json', data: { items } }])[0];
  const put = items => { fs.mkdirSync(dir, { recursive: true }); writeJson(file, { items }); return fs.readFileSync(file, 'utf8'); };
  fs.writeFileSync(mp3, '새 소리');

  const script = [{ speaker: '여자', text: '모레 만나요.' }];
  for (const changed of [[items[0], passed({ ...items[1], script, review: [] })], [items[0], { ...items[1], review: [] }], [items[0]]]) {
    const before = put(changed);
    assert.equal(publish(unit, { mp3, seconds: 4 }, { dir, root }), false);
    assert.deepEqual([fs.readFileSync(file, 'utf8') === before, fs.existsSync(out)], [true, false]);
  }
  put(items);
  assert.equal(publish(unit, { mp3, seconds: 4 }, { dir, root }), true);
  const now = () => audioUnits([{ name: 'a.json', data: readJson(file) }])[0], { audio } = readJson(file).items[1];
  assert.deepEqual([fs.readFileSync(out, 'utf8'), audio.status, audio.plays, audio.sha256], ['새 소리', 'ready', 2, createHash('sha256').update('새 소리').digest('hex')]);
  // 파일이 기록과 다르면(쓰다 끊긴 파일) 다시 굽는다.
  assert.equal(isReady(now(), root), true);
  fs.writeFileSync(out, '새 소');
  assert.equal(isReady(now(), root), false);
});

test('소리 굽기는 사기 전에 밝힌 글자 수로도 상한을 센다: 산 기록을 적다 실패한 줄이 「사기 끝」에서 빠져도 다음 단위가 상한을 넘지 않는다', () => {
  assert.equal(spentChars('사기 시작: 2줄 70자 · 남은 크레딧 9000\n  산 줄 a 40자\n  b 실패(다음 줄로): 기록을 못 적었다\n사기 끝: 1줄 40자 · 크레딧 (못 읽음)'), 70);
  assert.equal(spentChars('사기 시작: 1줄 30자 · 남은 크레딧 9000\n사기 끝: 1줄 30자 · 크레딧 이번 30'), 30);
  assert.equal(spentChars('캐시에 없는 줄은 없다'), 0);
  // 미리보기는 마지막 줄이 캐시 안내여도 살 줄과 글자 수를 보인다.
  const line = previewLine(JSON.stringify({ lines: 4, unique: 4, cached: 3, newLines: 1, newChars: 27, cacheRoot: 'C:/cache', cacheExists: false }));
  assert.match(line, /새로 살 줄 1개 27자/);
  assert.match(line, /공용 캐시 폴더가 아직 없다/);
});

test('여러 파일을 바꾸다 하나가 실패하면 이미 바꾼 파일을 앞 내용으로 되돌리고(없던 파일은 지우고) 임시 파일을 남기지 않는다', t => {
  const root = temp(t), sound = path.join(root, 'a.mp3'), part = path.join(root, 'b.json'), fresh = path.join(root, 'c.mp3');
  fs.writeFileSync(sound, '앞 소리');
  fs.writeFileSync(part, '앞 묶음');
  let n = 0;
  const move = (from, to) => { n += 1; if (n === 2) throw Object.assign(new Error('이름을 못 바꿨다'), { code: 'EACCES' }); fs.renameSync(from, to); };
  assert.throws(() => replaceFiles([[sound, '새 소리'], [part, '새 묶음']], { move }), /이름을 못 바꿨다/);
  assert.deepEqual([fs.readFileSync(sound, 'utf8'), fs.readFileSync(part, 'utf8')], ['앞 소리', '앞 묶음']);
  n = 0;
  assert.throws(() => replaceFiles([[fresh, '새 소리'], [part, '새 묶음']], { move }), /이름을 못 바꿨다/);
  assert.deepEqual([fs.existsSync(fresh), fs.readFileSync(part, 'utf8')], [false, '앞 묶음']);
  assert.deepEqual(fs.readdirSync(root).filter(name => /\.(tmp|back)$/.test(name)), []);
});

test('끝난 프로세스의 잠금은 그 잠금을 치우다 끝난 프로세스의 표식이 남아 있어도 이어받는다', t => {
  const root = temp(t), file = path.join(root, 'x.lock'), token = 'dead-token', dead = 2147483646;
  fs.writeFileSync(file, `${JSON.stringify({ pid: dead, token, at: '2026-12-05T00:00:00.000Z' })}\n`);
  fs.writeFileSync(`${file}.${token}`, `${JSON.stringify({ pid: dead })}\n`);
  const release = acquire(file, { waitMs: 2000 });
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).pid, process.pid);
  assert.equal(fs.existsSync(`${file}.${token}`), false);
  release();
  assert.equal(fs.existsSync(file), false);
});

test('끝난 표식은 그 표식이 지키던 잠금이 치워진 뒤에만 지우고, 끝난 표식이 이어진 사슬도 따라가 이어받는다', t => {
  const root = temp(t), file = path.join(root, 'y.lock'), dead = 2147483646, first = `${file}.dead-token`, second = `${first}.turn-2`;
  const stale = `${JSON.stringify({ pid: dead, token: 'dead-token', at: '2026-12-05T00:00:00.000Z' })}\n`;
  fs.writeFileSync(file, stale);
  fs.writeFileSync(first, `${JSON.stringify({ pid: dead, token: 'turn-2' })}\n`);
  fs.writeFileSync(second, `${JSON.stringify({ pid: dead })}\n`);
  // 끝난 잠금이 남은 사이 표식 자리가 비면, 그 틈에 다른 실행이 새 차례를 잡고 이 실행이 그 차례를 지워 둘이 함께 치우게 된다.
  const rm = fs.rmSync, early = [];
  fs.rmSync = (target, ...rest) => {
    if (String(target).startsWith(first) && fs.existsSync(file) && fs.readFileSync(file, 'utf8') === stale) early.push(path.basename(String(target)));
    return rm(target, ...rest);
  };
  let release;
  try { release = acquire(file, { waitMs: 2000 }); } finally { fs.rmSync = rm; }
  assert.deepEqual(early, [], '끝난 잠금이 남아 있는 사이에는 그 잠금을 치울 차례 표식을 지우지 않는다');
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).pid, process.pid);
  release();
  assert.deepEqual(fs.readdirSync(root), [], '지나온 표식과 내 표식이 다 치워진다');
});

test('잠금 파일을 잠깐 못 읽으면(EACCES) 끝난 잠금이 아직 남은 것으로 보고 지나온 표식을 지우지 않는다', t => {
  const root = temp(t), file = path.join(root, 'z.lock'), dead = 2147483646, first = `${file}.dead-token`;
  const stale = `${JSON.stringify({ pid: dead, token: 'dead-token', at: '2026-12-05T00:00:00.000Z' })}\n`;
  fs.writeFileSync(file, stale);
  fs.writeFileSync(first, `${JSON.stringify({ pid: dead, token: 'turn-2' })}\n`);
  // 처음 한 번(끝난 잠금을 알아보는 읽기)만 읽히고, 그 뒤 잠금 파일 읽기는 윈도우가 지우는 중인 파일처럼 EACCES를 낸다.
  const readFile = fs.readFileSync;
  let reads = 0;
  fs.readFileSync = (target, ...rest) => {
    if (target === file && ++reads > 1) throw Object.assign(new Error('지우는 중'), { code: 'EACCES' });
    return readFile(target, ...rest);
  };
  try { assert.throws(() => acquire(file, { waitMs: 300 }), /도는 중이다/); } finally { fs.readFileSync = readFile; }
  assert.equal(fs.readFileSync(file, 'utf8'), stale);
  assert.ok(fs.existsSync(first), '끝난 잠금이 남아 있을 수 있는 동안 지나온 표식을 지우지 않는다');
  // 다시 읽히면 이어받고, 그때 지나온 표식도 치운다.
  const release = acquire(file, { waitMs: 2000 });
  assert.equal(fs.existsSync(first), false);
  release();
  assert.deepEqual(fs.readdirSync(root), []);
});

test('53번 모범 답의 자료 수치는 숫자 경계까지 맞아야 찾은 것으로 본다', () => {
  assert.deepEqual(['112명이', '12.5명', '12명이'].map(text => hasFigure(text, '12명')), [false, false, true]);
  assert.deepEqual([hasFigure('1,000명', '1,000명'), hasFigure('1000명', '1,000명'), hasFigure('2015년 45%에서', '45%'), hasFigure('15만 건', '5만')], [true, true, true, false]);
  // 띄어쓰기 앞의 마침표는 문장 끝이고, 숫자에 바로 붙은 마침표는 소수점이다.
  assert.deepEqual([hasFigure('참가 신청을 받았다. 12명이 응답했다.', '12명'), hasFigure('3.12명', '12명'), hasFigure('0.12명', '12명')], [true, false, false], '문장 끝 뒤의 수치는 찾고, 소수점 뒤의 수치는 다른 수로 본다');
  assert.deepEqual([hasFigure('비율은 .5%였다.', '5%'), hasFigure('비율은 0.5%였다.', '5%'), hasFigure('비율은 5%였다.', '5%'), hasFigure('45.5%로 늘었다.', '45.5%')], [false, false, true, true], '앞자리 0 없는 소수도 한 수다');
});

test('현지어 묶음은 보기 풀이가 빠진 고르기 문항을 건너뛰지 않고 멈춘다', () => {
  const item = (id, over = {}) => choice(id, { choiceNotesI18n: { en: ['a', 'b', 'c', 'd'], mn: ['а', 'б', 'в', 'г'] }, ...over });
  assert.throws(() => bundle(['풀이'], [item('ti-m01-r31'), item('ti-m01-r32', { choiceNotes: undefined })]), /보기 풀이가 보기 수만큼 없다: ti-m01-r32/);
  assert.throws(() => bundle(['풀이'], [item('ti-m01-r33', { choiceNotes: ['비', '없음'] })]), /보기 풀이가 보기 수만큼 없다: ti-m01-r33/);
});

test('소리 굽기의 글자 상한은 쉼표 없는 양의 정수만 받는다', () => {
  assert.deepEqual(parseArgs(['ti-m01-l01', '--최대', '2000', '--다시']), { cap: 2000, again: true, wanted: ['ti-m01-l01'] });
  for (const bad of [['--최대', '2,000'], ['--최대'], ['--최대', '0'], ['--최대', '-5'], ['--최대', '1e3'], ['--최대=2000'], ['--최대', '--다시']]) assert.throws(() => parseArgs(bad), /정수를 쓴다|모르는 옵션/, bad.join(' '));
});

// ── 그림 보기 ──
const figureParts = (root, alts) => {
  const dir = path.join(root, 'parts'), file = path.join(dir, 'a.json');
  fs.mkdirSync(dir, { recursive: true });
  writeJson(file, { items: [choice('ti-m01-l15', { media: { choicePictures: alts.map(alt => ({ scene: alt, alt: { ko: alt, en: alt, mn: alt } })) } })] });
  return { dir, root, file, item: () => readJson(file).items[0] };
};

test('그림과 글(장면 명세 · 대체 글) 가운데 한쪽만 바뀌면 그림 검사가 멈춘다', t => {
  const { item, ...at } = figureParts(temp(t), ['책상 밑', '의자 위']), figure = { id: 'ti-m01-l15', seen: '', pictures: ['<svg>1</svg>\n', '<svg>2</svg>\n'] };
  const problems = (over, now = item()) => pictureProblems([now], { ...at, figures: [{ ...figure, ...over }] });
  draw({ ...at, figures: [figure] });
  const seen = /seen을 ([a-f0-9]{16})로/.exec(problems({}))[1], pictures = item().media.choicePictures;
  assert.deepEqual(problems({ seen }), []);

  const moved = { ...item(), media: { choicePictures: [{ ...pictures[0], alt: { ...pictures[0].alt, en: '의자 위' } }, pictures[1]] } };
  assert.match(problems({ seen }, moved)[0], /맞춰 본 뒤에 바뀌었다/);
  assert.match(problems({ seen, pictures: ['<svg>3</svg>\n', figure.pictures[1]] }).join(), /맞춰 본 뒤에 바뀌었다.*지금 그리는 그림과 다르다/);
});

test('그림 도구는 다른 도구가 그사이 적은 검수 기록을 지우지 않는다', async t => {
  const { item, ...at } = figureParts(temp(t), ['책상 밑', '의자 위']), lock = new URL('../experiences/topik-mock/tools/잠금.mjs', import.meta.url).href;
  // 다른 프로세스가 잠금을 쥐고 묶음을 읽은 뒤 조금 있다가 검수 기록을 적는다.
  const other = spawn(process.execPath, ['--input-type=module', '-e', `
    import fs from 'node:fs';
    import { readJson, withPartsLock, writeJson } from ${JSON.stringify(lock)};
    withPartsLock(${JSON.stringify(at.dir)}, () => {
      const data = readJson(${JSON.stringify(at.file)});
      fs.writeSync(1, '읽음');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
      data.items[0].review.push({ stage: 'claude' });
      writeJson(${JSON.stringify(at.file)}, data);
    });`]);
  await once(other.stdout, 'data');
  draw({ ...at, figures: [{ id: 'ti-m01-l15', pictures: ['<svg>1</svg>\n', '<svg>2</svg>\n'] }] });
  assert.deepEqual([item().review, item().media.choicePictures.map(pic => pic.file)], [[{ stage: 'claude' }], ['img/ti-m01-l15-1.svg', 'img/ti-m01-l15-2.svg']]);
});

// ── 화면 도구 ──
test('화면 흐름은 아는 말이 하나는 있어야 돈다', () => {
  assert.deepEqual(langsOf('mn, ko,mn'), ['mn', 'ko']);
  for (const bad of [',', '', 'kr', 'ko,ja']) assert.throws(() => langsOf(bad), /--말은/, bad);
});

// ── 빌드 ──
const CSP_META = `<meta http-equiv="Content-Security-Policy" content="${CSP}">`;
const site = (dir, files = {}) => cspCheck(put(dir, { 'index.html': `<!doctype html><html><head><meta charset="utf-8">${CSP_META}<link rel="stylesheet" href="a.css"></head></html>`, ...files }));

test('띄워 보는 서버는 SYNK 앱들이 함께 부르는 /assets/me/도 내준다: 폴더에 없어도 원본에서 짓고, 모르는 이름은 404다', async t => {
  const server = await serve(put(temp(t), { 'index.html': '<!doctype html>' })), origin = `http://127.0.0.1:${server.address().port}`;
  t.after(() => { server.close(); server.closeAllConnections(); });
  const ask = async name => { const r = await fetch(origin + name); return [r.status, (r.headers.get('content-type') ?? '').split(';')[0], (await r.text()).includes('SynkMe')]; };
  assert.deepEqual(await ask('/assets/me/me.js'), [200, 'text/javascript', true]);
  assert.deepEqual((await ask('/assets/me/me.css')).slice(0, 2), [200, 'text/css']);
  assert.equal((await ask('/assets/me/build.mjs'))[0], 404);
  assert.equal((await ask('/index.html'))[0], 200);
});

test('CSP 메타는 브라우저가 실제로 받는 자리에 하나만 있어야 한다', t => {
  const dir = temp(t), head = html => site(dir, { 'index.html': `<!doctype html><html><head>${html}</head><body></body></html>` });
  assert.deepEqual(head(`<title>시험</title>${CSP_META}<script src="app.mjs"></script>`), []);
  for (const bad of [`<!-- ${CSP_META} -->`, `<noscript>${CSP_META}</noscript>`, `<link rel="stylesheet" href="a.css">${CSP_META}`, `${CSP_META}${CSP_META}`, `</head><body>${CSP_META}`, `글${CSP_META}`]) {
    assert.match(head(bad).join(), /^index\.html: CSP/, bad);
  }
});

test('HTML은 브라우저가 만드는 요소로 본다: 인라인 스크립트, 속성 안의 스타일과 사건, 빌드 결과물 밖 주소가 걸린다', t => {
  const dir = temp(t), body = html => site(dir, { 'index.html': `<!doctype html><html><head>${CSP_META}</head><body>\n${html}</body></html>` });
  assert.deepEqual(body('<!-- <script>1</script> --><img src="img/a.svg"><a href="#top">위</a><script type="module" src="app.mjs"></script>'), []);
  for (const bad of ['<script>1</script>', '<script data-src="app.mjs">1</script>', '<img src="//a.test/x.svg">', '<img src="../x.svg">', '<img srcset="//a.test/x.svg 2x">', '<p style="color:red">글</p>', '<p onclick="1">글</p>', '<template><style>p{}</style></template>']) {
    assert.match(body(bad).join(), /^index\.html:2 /, bad);
  }
});

test('공개 알림만 synk.im 절대 주소를 받는다: og · canonical · JSON-LD 밖의 바깥 주소, 다른 집 주소, 읽지 못하는 구조화 자료는 걸린다', t => {
  const dir = temp(t), head = html => site(dir, { 'index.html': `<!doctype html><html><head>${CSP_META}
${html}</head><body></body></html>` });
  const ld = data => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
  assert.deepEqual(head([
    '<meta property="og:url" content="https://synk.im/korean/topik-mock/">', '<meta property="og:image" content="https://synk.im/korean/topik-mock/og.png">',
    '<meta name="twitter:image" content="https://synk.im/korean/topik-mock/og.png">', '<link rel="canonical" href="https://synk.im/korean/topik-mock/">',
    ld({ '@context': 'https://schema.org', '@type': 'WebApplication', url: 'https://synk.im/korean/topik-mock/', publisher: { '@id': 'https://synk.im/#org' }, inLanguage: ['ko', 'en', 'mn'] }),
  ].join('')), []);
  for (const bad of [
    '<meta property="og:image" content="https://evil.test/og.png">', '<meta property="og:url" content="http://synk.im/">',
    '<meta property="og:image" content="https://synk.im.evil.test/og.png">', '<meta name="twitter:image" content="//synk.im/og.png">',
    '<meta property="og:description" content="https://evil.test/">', '<meta name="description" content="https://synk.im/">',
    '<link rel="canonical" href="https://evil.test/">', '<link rel="alternate" href="https://synk.im/">',
    ld({ '@context': 'https://schema.org', url: 'https://evil.test/' }), ld({ '@context': 'https://schema.org', sameAs: ['javascript:alert(1)'] }),
    '<script type="application/ld+json">{"a": 1,}</script>', '<script type="application/ld+json">{"a": "</p>"}</script>',
    '<script type="application/ld+json" src="a.json"></script>', '<script type="text/json">{}</script>',
    // 예외는 그 한 자리뿐이다: 같은 요소의 다른 속성, JSON 키, 프로토콜 상대 주소, 글 가운데 스킴도 걸린다(카본 12-09).
    '<link rel="canonical" href="https://synk.im/korean/topik-mock/" onload="x()">', '<meta property="og:url" content="https://synk.im/" style="color:red">',
    '<meta property="og:image" content="https://synk.im/og.png" srcset="https://evil.test/a.png 1x">',
    '<script type="application/ld+json" onload="x()">{"@context": "https://schema.org"}</script>',
    ld({ '@context': 'https://schema.org', 'https://evil.test/p': 1 }), ld({ '@context': 'https://schema.org', image: '//evil.test/a.png' }),
    ld({ '@context': 'https://schema.org', name: 'x mailto:a@b.c' }),
  ]) assert.match(head(bad).join(), /^index\.html:2 /, bad);
});

test('PNG 머리에서 가로 · 세로를 읽고, PNG가 아니면 null이다', () => {
  const png = Buffer.alloc(24);
  png.writeUInt32BE(0x89504e47, 0);
  png.write('IHDR', 12, 'latin1');
  png.writeUInt32BE(1200, 16);
  png.writeUInt32BE(630, 20);
  assert.deepEqual(pngSize(png), { width: 1200, height: 630 });
  assert.equal(pngSize(Buffer.from('GIF89a not a png at all')), null);
});

test('SVG는 XML로 읽어 요소와 속성의 이름으로도 본다: 접두어에 낯선 글자를 넣거나 움직임으로 바꿔도 걸리고, 읽지 못하는 그림은 통과하지 않는다', t => {
  const dir = temp(t), svg = (body, ns = '') => site(dir, { 'a.css': '', 'img/a.svg': `<svg xmlns="http://www.w3.org/2000/svg"${ns}>${body}</svg>` });
  const odd = 's v', bound = ` xmlns:${odd}="http://www.w3.org/2000/svg"`;
  assert.match(svg(`<${odd}:style>rect{}</${odd}:style>`, bound).join(), /<style> 요소/);
  assert.match(svg(`<rect ${odd}:style="fill:#000"/>`, bound).join(), /style 속성/);
  assert.match(svg('<rect><set attributeName="style" to="fill:#000"/></rect>').join(), /움직임이 바꾸는 style 속성/);
  assert.match(svg('<?xml-stylesheet type="text/css" href="a.css"?><rect/>').join(), /처리 지시/);
  assert.match(svg('<rect>').join(), /XML로 읽지 못함/);
  assert.deepEqual(svg('<rect width="4" height="4" fill="#161513"/><a href="#x"><path d="M0 0h4"/></a>'), []);
});

test('SVG 그림에도 <style> 요소와 style 속성을 두지 않는다', t => {
  const dir = temp(t), svg = body => site(dir, { 'a.css': '', 'img/a.svg': `<svg xmlns="http://www.w3.org/2000/svg">${body}</svg>` });
  assert.deepEqual(svg('<rect width="4" height="4" fill="#161513" font-style="normal"/>'), []);
  for (const bad of ['<rect style="fill:#000"/>', '<rect\n  style = "fill:#000"/>', '<style>rect{fill:#000}</style>', '<svg:style>rect{}</svg:style>', '<s.v:style>rect{}</s.v:style>', '<rect s.v:style="fill:#000"/>']) assert.match(svg(bad).join(), /^img\/a\.svg:\d+ (style 속성|<style> 요소)/, bad);
});

test('옮겨 싣는 쓰기 검사기가 다른 파일을 부르면 빌드가 알아챈다', () => {
  for (const code of ["import { a } from './a.mjs';", "export { b } from './b.mjs';", "export * from './c.mjs';", "export * as d from './d.mjs';", "export * as 검사 from './rules.mjs';", "export {\n  e,\n  f,\n} from './e.mjs';", "const g = await import('./g.mjs');", "import './side.mjs';"]) assert.ok(vendorLoads(code), code);
  assert.equal(vendorLoads("export function check() { return 'reimport'; }\n// import x from './x.mjs'\nexport const from = 1;"), null);
  // 글자열 · 틀 글 · 정규식 · 주석 안의 낱말은 부르기가 아니다.
  for (const code of ["const help = 'Use import to load the rules';", 'const t = `import ${x} from "./y.mjs"`;', "const r = /import\\('x'\\)/;", "/* export * from './z.mjs' */ export const z = 1;"]) assert.equal(vendorLoads(code), null, code);
  assert.match(String(vendorLoads('export function check( {')), /문법을 읽지 못함/, '읽지 못하는 글은 통과시키지 않는다');
  assert.equal(vendorLoads(fs.readFileSync(new URL('../experiences/synk-world-app/world-writing-check.mjs', import.meta.url), 'utf8')), null, '지금 검사기는 다른 파일을 부르지 않는다');
});

test('CSS가 부르는 주소는 줄을 바꿔 써도 빌드 결과물 안이어야 하고, 걸린 줄 번호는 주석이 있어도 맞는다', t => {
  const dir = temp(t), css = (text, name = 'a.css') => site(dir, { 'a.css': '', 'css/b.css': '', [name]: text });
  assert.deepEqual(css('.a { background: url("img/ok.png") } .b { mask: url( fonts/../ok.svg ) } .c { filter: url(#f) }'), []);
  assert.deepEqual(css('.a { background: url(../img/ok.png) }', 'css/b.css'), []);
  assert.match(css('/* 1\n2\n3 */\n.a { background: url(\n"/fixture.svg") }').join(), /^a\.css:4 /);
  for (const bad of ['../x.svg', 'img/../../x.svg', '%2e%2e/x.svg', '//a.test/x.svg', 'data:image/png,x', '"\\2f x.svg"']) assert.match(css(`.a { background: url(${bad}) }`).join(), /^a\.css:1 .*url\(\)/, bad);
  css('');
  assert.match(site(dir, { 'b.mjs': '/* 1\n2 */\n// 3\nbox\n  .innerHTML = 1;\n' }).join(), /^b\.mjs:5 innerHTML/);
});

test('빌드는 dist를 통째로 바꾸고, 못 바꾸면 앞 결과물을 되돌린다', t => {
  const root = temp(t), fresh = path.join(root, '.dist-new', 'dist'), place = path.join(root, 'dist'), now = () => fs.readdirSync(place).sort();
  replaceDist(put(fresh, { a: '1', 옛것: '1' }), place);
  put(fresh, { a: '2', b: '2' });
  assert.throws(() => replaceDist(fresh, place, { move: (from, to) => { if (to === place) throw new Error('누가 열고 있다'); fs.renameSync(from, to); } }), /누가 열고 있다/);
  assert.deepEqual(now(), ['a', '옛것']);
  replaceDist(fresh, place);
  assert.deepEqual([now(), fs.readdirSync(path.dirname(fresh))], [['a', 'b'], []]);
});
