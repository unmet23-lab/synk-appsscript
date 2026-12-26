import assert from 'node:assert/strict';
import crypto, { createHash } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { performance } from 'node:perf_hooks';

export const extraIds = ['send-message', 'create-task', 'channel-files', 'push-producer', 'weekly-summary', 'pins-normal'];
export function extraCases(f, colleague) {
  return [
    { id: 'send-message', path: '/api/channels/' + f.room + '/messages', method: 'POST', newWrite: true,
      body: { body: '일정 확인 부탁합니다', mentionIds: [colleague], replyToId: String(f.messageId) } },
    { id: 'create-task', path: '/api/tasks', method: 'POST', newWrite: true,
      body: { title: '주간 검토 후속 업무', body: '검토 기록을 정리해 주세요', assigneeId: colleague, dueDate: '2026-12-04', channelId: f.room } },
    ...['push-producer', 'weekly-summary'].map(id => ({ id, method: 'GET', path: '/bench/' + id, status: 200, service: true })),
    { id: 'pins-normal', method: 'GET', path: '/api/channels/room-011/pins',
      status: 200, nonempty: 'messages', maxItems: 50 },
    { id: 'channel-files', method: 'GET', path: '/api/files?channelId=' + f.room + '&limit=20&offset=1',
      status: 200, nonempty: 'files' },
  ];
}

export function installFixtureUuids() {
  // Installed only in the throwaway write server, before loading its modules.
  let next = 0;
  crypto.randomUUID = () => 'b0000000-b000-4000-8000-' + String(++next).padStart(12, '0');
  syncBuiltinESMExports();
}

export function captureCreatedRows(db, originalLastId) {
  const result = {};
  for (const [table, key, order] of [
    ['messages', 'id', 'id'], ['message_tasks', 'message_id', 'message_id,id'],
    ['message_send_requests', 'message_id', 'message_id,request_id'],
    ['message_mentions', 'message_id', 'message_id,user_id'],
    ['notifications', 'message_id', 'message_id,user_id,kind,id'],
    ['productivity_events', 'message_id', 'sequence'],
  ]) {
    result[table] = db.prepare('SELECT * FROM ' + table + ' WHERE ' + key + '>? ORDER BY ' + order).all(originalLastId);
  }
  return result;
}

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const ms = value => Number(value.toFixed(3));
function latency(times) {
  const ordered = [...times].sort((a, b) => a - b);
  const quantile = q => ms(ordered[Math.ceil(ordered.length * q) - 1]);
  return { p50: quantile(.5), p95: quantile(.95), p99: quantile(.99), samplesMs: times.map(ms) };
}

export async function measureWrite({ entry, receive, request, samples, idleRssKiB }) {
  const creates = [], retries = [], snapshots = [];
  let sequence = 0;
  function bodyForPair() {
    const key = 'a0000000-a000-4000-8000-' + String(++sequence).padStart(12, '0');
    const idField = entry.id === 'send-message' ? 'clientMessageId' : 'requestId';
    return { ...entry.body, [idField]: key };
  }
  function verify(first, replay) {
    assert.deepEqual(first.message, replay.message);
    if (entry.id === 'send-message') {
      assert.equal(replay.replayed, true);
      assert.equal(replay.status, 'sent');
    } else {
      assert.equal(first.created, true);
      assert.equal(replay.created, false);
      assert.deepEqual(first.task, replay.task);
    }
    snapshots.push({ first, replay });
  }
  async function pair(timed) {
    const body = bodyForPair();
    const start = performance.now();
    const first = await request(body, 201);
    const middle = performance.now();
    const replay = await request(body, 200);
    const end = performance.now();
    if (timed) { creates.push(middle - start); retries.push(end - middle); }
    verify(first, replay);
  }
  await pair(false);
  for (let n = 0; n < samples; n++) await pair(true);
  const traced = bodyForPair();
  const { peakRssKiB } = await receive('trace');
  const first = await request(traced, 201);
  const firstSql = await receive('collect');
  await receive('trace');
  const replay = await request(traced, 200);
  const retrySql = await receive('collect');
  verify(first, replay);
  const { rows } = await receive('created-rows');
  const isMessage = entry.id === 'send-message';
  const rowCounts = Object.fromEntries(Object.entries(rows).map(([table, values]) => [table, values.length]));
  assert.equal(rowCounts.messages, sequence);
  assert.equal(rowCounts.message_send_requests, sequence);
  assert.equal(rowCounts.message_tasks, isMessage ? 0 : sequence);
  assert.equal(rowCounts.message_mentions, isMessage ? sequence : 0);
  assert.equal(rowCounts.productivity_events, isMessage ? 0 : sequence);
  assert.ok(rowCounts.notifications >= sequence);
  for (const [i, item] of snapshots.entries()) {
    const id = rows.messages[i].id;
    assert.equal(String(id), item.first.message.id);
    assert.equal(rows.message_send_requests[i].message_id, id);
    if (!isMessage) assert.equal(rows.message_tasks[i].id, item.first.task.id);
  }
  return {
    body: snapshots, state: { rowCounts, sha256: hash(rows) },
    metrics: { status: [201, 200], bodySha256: hash(snapshots), idleRssKiB, peakRssKiB,
      ...latency(creates.map((t, i) => t + retries[i])), statements: firstSql.statements + retrySql.statements,
      prepares: firstSql.prepares + retrySql.prepares, queries: [...firstSql.queries, ...retrySql.queries],
      first: { ...latency(creates), ...firstSql }, replay: { ...latency(retries), ...retrySql },
    },
  };
}
