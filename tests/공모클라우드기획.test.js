'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const plan = require('../tools/lib/contest-production-agent.cjs');
const { run, accountSession } = require('../tools/공모클라우드기획.js');
const { createHash } = require('node:crypto');
const { acquireLock } = require('../tools/lib/backup-primitives.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('text-only session starts with one event and a budget, without repository, credentials, MCP or network access', async () => {
  const requests = [];
  async function request(method, path, body) {
    requests.push({ method, path, body });
    if (path === '/v1/environments') return { id: 'env_1' };
    if (path === '/v1/agents') return { id: 'agent_1', version: 1 };
    if (path === '/v1/sessions') return { id: 'sesn_1' };
    throw Error(path);
  }
  const setup = await plan.prepare(request);
  const result = await plan.start(request, setup, 'test', '공개된 시험 요강', 75);
  assert.equal(result.sessionId, 'sesn_1');
  assert.equal(requests.length, 3);
  assert.equal(requests[0].body.config.networking.type, 'limited');
  assert.deepEqual(requests[0].body.config.networking.allowed_hosts, []);
  assert.deepEqual(requests[1].body.tools, []);
  assert.deepEqual(requests[1].body.mcp_servers, []);
  assert.equal(requests[2].body.resources, undefined);
  assert.equal(requests[2].body.budget.max_list_cost.amount, '75');
  assert.equal(requests[2].body.initial_events[0].content[0].text, '공개된 시험 요강');
  await assert.rejects(plan.start(request, setup, 'test', '요강', 0), /예산/);
});

test('두 프로세스가 같은 공고를 시작하거나 생성 응답이 유실돼도 한 번만 보내고 같은 작품과 비용을 회수한다', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'contest-plan-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ep = fs.mkdirSync(path.join(root, 'episode'), { recursive: true });
  const input = path.join(ep, '클라우드기획요청.md');
  fs.writeFileSync(input, '확인한 공고를 기획한다.');
  let sent = 0, posted, accounted = 0, environments = 0, agents = 0;
  const draft = { title: '광고', fps: 30, width: 1080, height: 1920, totalFrames: 90,
    shots: [{ id: 'C01', startFrame: 0, endFrame: 90, firstImagePromptEn: 'Frame', videoPromptEn: 'Move' }] };
  const request = async (method, url, data) => {
    if (url === '/v1/environments') { environments++; return { id: 'env_1' }; }
    if (url === '/v1/agents') { agents++; return { id: 'agent_1', version: 1 }; }
    if (url === '/v1/sessions') { posted = data; sent++; throw Error('응답 유실'); }
    if (url.startsWith('/v1/sessions?')) {
      assert.equal(new URLSearchParams(url.split('?')[1]).get('include_archived'), 'true');
      return { data: [{ id: 'sesn_1', metadata: posted.metadata, environment_id: 'env_1' }] };
    }
    if (url === '/v1/sessions/sesn_1') return { status: 'idle', metadata: posted.metadata, usage: { list_cost: { currency: 'USD', amount: '43' } } };
    if (url.endsWith('/events')) return { data: [{ type: 'agent.message', content: [{ type: 'text', text: JSON.stringify(draft) }] }, { type: 'session.status_idle', stop_reason: { type: 'end_turn' } }] };
    throw Error(method + ' ' + url);
  };
  const options = { grantsRoot: root, credit: { select: () => 'free', request: () => request, accountUsage: () => { accounted++; } } };
  const start = () => run('시작', ep, 'stable-id', options);
  const outcomes = await Promise.allSettled([start(), start()]);
  assert.ok(outcomes.some(a => a.status === 'rejected' && a.reason.message.includes('응답 유실')), outcomes.map(a => a.reason?.message || a.value?.state).join(', '));
  const result = await run('회수', ep, 'stable-id', options);
  assert.equal(result.state, 'completed');
  assert.deepEqual(JSON.parse(fs.readFileSync(result.output)), draft);
  assert.equal(result.costUSD, 0.43);
  assert.equal(sent, 1);
  assert.equal(environments, 1); assert.equal(agents, 1);
  assert.equal(accounted, 1);
  fs.writeFileSync(input, '다른 공고');
  await assert.rejects(start(), /입력이 바뀌었습니다/);
  await assert.rejects(run('시작', root, 'stable-id', options), /보관함/);
  fs.mkdirSync(path.join(ep, '.git'));
  await assert.rejects(start(), /Git 작업본 밖/);
});

test('타임라인이 비거나 생성용 프롬프트가 빠진 초안을 완료 파일로 만들 수 없다', () => {
  const raw = { title: '테스트', width: 1080, height: 1920, totalFrames: 90, fps: 30, shots: [
    { id: 'C01', startFrame: 2, endFrame: 90, firstImagePromptEn: 'a', videoPromptEn: 'b' }] };
  const text = () => '```json\n' + JSON.stringify(raw) + '\n```';
  assert.throws(() => plan.parsePlan(text()), /프레임/);
  raw.shots[0].startFrame = 0; raw.shots[0].videoPromptEn = '';
  assert.throws(() => plan.parsePlan(text()), /지시문/);
  raw.shots[0].videoPromptEn = 'frame moves';
  assert.throws(() => plan.parsePlan('```json\n{"example":true}\n```\n' + text()), /유일한 JSON/);
  raw.shots[0].id = ['C01'];
  assert.throws(() => plan.parsePlan(text()), /컷 ID/);
  raw.shots[0].id = 'C01';
  raw.shots[0].videoPromptEn = 'keep ``` inside this prompt';
  assert.deepEqual(plan.parsePlan(text()), raw);
  assert.deepEqual(plan.parsePlan(JSON.stringify(raw)), raw);
  for (const indent of ['    ', '\t']) {
    const nested = '1. 최종 기획\n' + text().split('\n').map(line => indent + line).join('\n');
    assert.deepEqual(plan.parsePlan(nested), raw);
  }
  const indentedExample = text().split('\n').map(line => '    ' + line).join('\n');
  assert.deepEqual(plan.parsePlan(indentedExample + '\n\n' + text()), raw);
  assert.deepEqual(plan.parsePlan('{프로젝트명} 기획\r개요\n\n    {"shots":[]}\n\n' + text()), raw);
  assert.throws(() => plan.parsePlan(text(), 'json'), SyntaxError);
  for (const marker of ['````', '~~~~']) {
    const final = '   ' + marker + 'JSON\r\n' + JSON.stringify(raw) + '\r\n' + marker + '\r\n';
    assert.deepEqual(plan.parsePlan(final), raw);
    assert.throws(() => plan.parsePlan(text() + '\n' + final), /유일한 JSON/);
    assert.throws(() => plan.parsePlan(text() + '\n' + marker + 'json\n{"shots": [}\n' + marker), /유일한 JSON/);
    assert.throws(() => plan.parsePlan(marker + 'json\n{}\n' + marker.slice(1)), /완성된/);
  }
  assert.throws(() => plan.parsePlan(text() + '\n검토 바랍니다.'), /유일한 JSON/);
  assert.throws(() => plan.parsePlan('````md\n' + text() + '\n````\n' + text()), /중첩/);
  assert.throws(() => plan.parsePlan('```\n' + JSON.stringify(raw) + '\n```\n' + text()), /다른 블록/);
  assert.throws(() => plan.parsePlan('```json\n{"shots": [}\n```'), SyntaxError);
});

test('생성 전 확정 거절만 재시도하고 예산 소진으로 멈춘 원격 비용도 실제 청구가 확인된 만큼 기록한다', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'contest-budget-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ep = path.join(root, 'episode');
  fs.mkdirSync(ep);
  fs.writeFileSync(path.join(ep, '클라우드기획요청.md'), '공식 요강');
  let posts = 0, cost = '40', status = 'rescheduling', reason = 'budget_reached';
  const recorded = [];
  const request = async (verb, url) => {
    if (url === '/v1/environments') return { id: 'env_1' };
    if (url === '/v1/agents') return { id: 'agent_1', version: 1 };
    if (url === '/v1/sessions') {
      if (++posts === 1) throw Object.assign(Error('요청 거절'), { http: 429 });
      return { id: 'sesn_ok' };
    }
    if (url === '/v1/sessions/sesn_ok') return { status, metadata: { synk_contest_plan: 'budget' },
      usage: { list_cost: { currency: 'USD', amount: cost } } };
    if (url.endsWith('/events')) return { data: reason ? [{ type: 'session.status_idle', stop_reason: { type: reason } }] : [] };
    throw Error(verb + url);
  };
  const config = { grantsRoot: root, credit: { select: () => 'free', request: () => request, accountUsage: row => recorded.push(row.추정USD) } };
  await assert.rejects(run('시작', ep, 'budget', config), /요청 거절/);
  const folder = path.join(ep, '클라우드기획', 'budget');
  assert.ok(fs.readdirSync(folder).some(name => /^rejected-.*-http-429\.json$/.test(name)));
  assert.equal(fs.existsSync(path.join(folder, 'dispatch.json')), false);
  assert.equal((await run('시작', ep, 'budget', config)).state, 'started');
  const usagePath = path.join(folder, 'usage.json');
  assert.equal((await run('회수', ep, 'budget', config)).state, 'rescheduling');
  assert.equal(fs.existsSync(usagePath), false);
  status = 'idle'; cost = null;
  assert.equal((await run('회수', ep, 'budget', config)).state, 'budget_reached');
  assert.equal(JSON.parse(fs.readFileSync(usagePath)).costPending, true);
  cost = '101';
  await run('회수', ep, 'budget', config);
  await run('회수', ep, 'budget', config);
  assert.deepEqual(recorded, [1.01, 1.01]);
  assert.equal(JSON.parse(fs.readFileSync(usagePath)).usd, 1.01);
  for (reason of ['retries_exhausted', 'refusal', 'future_reason', 'requires_action', null]) {
    assert.equal((await run('회수', ep, 'budget', config)).state, reason || 'idle');
    const usage = JSON.parse(fs.readFileSync(usagePath));
    assert.equal(usage.stopReason, reason);
    assert.equal(usage.sessionStatus, 'idle');
    assert.equal(usage.usd, 1.01);
    assert.equal(fs.existsSync(path.join(folder, '제작기획.json')), false);
  }
  status = 'terminated';
  assert.equal((await run('회수', ep, 'budget', config)).state, 'terminated');
});

test('복사한 영수증을 여러 곳에서 회수해도 같은 사용 장부에 한 번만 기록하고 추가 비용은 차액으로 적는다', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'contest-ledger-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const keyPaths = { 목록경로: path.join(root, 'keys.json'), 상태경로: path.join(root, 'status.json'), 기록경로: path.join(root, 'usage.jsonl') };
  fs.writeFileSync(keyPaths.기록경로, 'null\n');
  const entry = { 세션: 'sesn_test', 키이름: 'mock', 추정USD: 1.03 };
  const hash = createHash('sha256').update(entry.세션).digest('hex');
  const release = acquireLock(path.join(root, '공모기획_청구잠금', hash + '.lock'));
  try { assert.throws(() => accountSession(entry, keyPaths), /기록 중/); } finally { release(); }
  accountSession(entry, keyPaths);
  accountSession(entry, keyPaths);
  accountSession({ ...entry, 추정USD: 1.15 }, keyPaths);
  const rows = fs.readFileSync(keyPaths.기록경로, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(rows.filter(Boolean).map(row => row.추정USD), [1.03, 0.12]);
});

test('read resumes a remote session and distinguishes complete plan, paused budget and wrong job', async () => {
  const receipt = { sessionId: 'sesn_A', jobId: 'test' };
  let stopReason = 'budget_reached', threadEnded = false;
  const request = async (method, path) => {
    assert.equal(method, 'GET');
    if (path === '/v1/sessions/sesn_A') return { status: 'idle', metadata: { synk_contest_plan: 'test' }, usage: { list_cost: { amount: '4', currency: 'USD' } } };
    if (path.endsWith('/events')) return { data: [{ type: 'agent.message', content: [{ type: 'text', text: '실제 출력' }] }], next_page: 'b' };
    if (path.endsWith('/events?page=b')) return { data: [
      ...(threadEnded ? [{ type: 'session.thread_status_idle', stop_reason: { type: 'end_turn' } }] : []),
      { type: 'session.status_idle', stop_reason: { type: stopReason } },
    ] };
    throw Error(path);
  };
  const usage = { sessionStatus: 'idle', stopReason, costUSD: 0.04 };
  assert.deepEqual(await plan.read(request, receipt), { state: 'budget_reached', ...usage });
  threadEnded = true;
  assert.deepEqual(await plan.read(request, receipt), { state: 'completed', output: '실제 출력', ...usage, stoppedAtBudget: true });
  stopReason = 'end_turn';
  assert.deepEqual(await plan.read(request, receipt), { state: 'completed', output: '실제 출력', ...usage, stopReason });
  await assert.rejects(plan.read(request, { ...receipt, jobId: 'another' }), /식별자/);
});
