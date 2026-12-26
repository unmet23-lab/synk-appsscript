import test from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, randomBytes } from 'node:crypto';
import { openPack, sealPack, renderJob } from './solio-work-pack.mjs';
import published from './solio-work-pack-data.mjs';

const key = randomBytes(32).toString('base64');
const job = {
  quota: 'run', models: ['luna', 'deepseek', 'haiku'], effort: { luna: 'low', haiku: 'low' },
  system: 's-private', user: '{{today}}|{{store}}|{{rows}}|{{doc}}', out: 10, input: { store: 30, rows: { max: 2, chars: 30 } },
  schema: { type: 'object', additionalProperties: false, required: ['a'], properties: { a: { type: 'array',
    items: { type: 'object', additionalProperties: false, required: ['i'], properties: { i: { type: 'integer' } } } } } },
  check: { kind: 'rows', list: 'a', index: 'i', max: 1 },
};
const pack = { v: 1, jobs: { n1: job } };

test('매번 새 초기값으로 싸서 열고 다른 열쇠와 바뀐 파일은 거절한다', () => {
  const sealed = sealPack(pack, key);
  assert.equal(sealed.alg, 'aes-256-gcm');
  assert.notEqual(sealPack(pack, key).iv, sealed.iv);
  assert.ok(!JSON.stringify(sealed).includes(job.system));
  assert.deepEqual(openPack(sealed, key), pack);
  assert.equal(openPack(sealed, randomBytes(32).toString('base64')), null);
  for (const k of ['iv', 'tag', 'data']) {
    const bytes = Buffer.from(sealed[k], 'base64');
    bytes[0] ^= 1;
    assert.equal(openPack({ ...sealed, [k]: bytes.toString('base64') }, key), null);
    assert.equal(openPack({ ...sealed, [k]: sealed[k] + '!' }, key), null);
  }
  for (const value of [null, {}, { ...sealed, v: 2 }, { ...sealed, alg: 'x' }, { ...sealed, extra: 1 }]) assert.equal(openPack(value, key), null);
});

test('열쇠 길이와 안쪽 꼴을 확인하며 오류에는 원문을 넣지 않는다', () => {
  assert.throws(() => sealPack(pack, 'x'), /열쇠/);
  for (const bad of [{ v: 2 }, { v: 1, jobs: {} }, { v: 1, jobs: { N1: job } },
    ...[{ models: [] }, { models: ['x'] }, { quota: 'x' }, { system: '' }, { user: 1 }, { effort: {} }, { out: -1 },
      { input: { ...job.input, doc: 8 } }, { input: { store: 1, rows: { max: 1, chars: 0 } } },
      { schema: { type: 'object', properties: { i: { type: 'unknown' } } } }, { check: { kind: 'rows' } },
      { schema: { ...job.schema, additionalProperties: true } }, { schema: { ...job.schema, required: [] } },
      { schema: { ...job.schema, properties: { a: { type: 'array', items: { type: 'object', properties: { i: { type: 'integer' } } } } } } },
      { check: { kind: 'text', facts: [1] } }].map(change => ({ v: 1, jobs: { n1: { ...job, ...change } } }))]) {
    assert.throws(() => sealPack(bad, key), error => !String(error).includes(job.system));
  }
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'base64'), iv);
  cipher.setAAD(Buffer.from('solio-work-pack/v1'));
  const data = Buffer.concat([cipher.update('{"v":1,"jobs":{}}'), cipher.final()]);
  assert.equal(openPack({ v: 1, alg: 'aes-256-gcm', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') }, key), null);
});

const items = count => ({ type: 'array', items: { type: 'object', additionalProperties: false, required: ['n', count], properties: { n: { type: 'integer' }, [count]: { type: 'integer' } } } });
const readJob = { ...job, quota: 'read', input: { store: 9, rows: { max: 2, chars: 9 }, doc: 12 }, check: { kind: 'read', max: 2 },
  user: '{{today}} {{weekday}}|{{store}}|{{rows}}|{{doc}}', schema: { type: 'object', additionalProperties: false, required: ['lines', 'rules', 'date', 'human'],
    properties: { lines: items('count'), rules: items('times'), date: { type: 'string' }, human: { type: 'boolean' } } } };

test('문의 읽기는 그 자리에서 부르는 몫과만 짝을 짓고 세 재료를 모두 받는다', () => {
  assert.deepEqual(openPack(sealPack({ v: 1, jobs: { n1: job, r1: readJob } }, key), key).jobs.r1, readJob);
  const { doc, ...listed } = readJob.input, { rows, ...told } = readJob.input;
  for (const change of [{ quota: 'run' }, { check: job.check }, { input: listed }, { input: told }, { input: { ...readJob.input, doc: undefined } }, { input: { ...readJob.input, rules: rows } }, { check: { kind: 'read' } }, { schema: job.schema },
    { schema: { ...readJob.schema, properties: { ...readJob.schema.properties, lines: items('times') } } }]) {
    assert.throws(() => sealPack({ v: 1, jobs: { r1: { ...readJob, ...change } } }, key), JSON.stringify(change));
  }
  assert.throws(() => sealPack({ v: 1, jobs: { n1: { ...job, quota: 'read' } } }, key));
  // 큰 모델로 읽을 때도 그 모델의 생각 세기를 적어야 받는다.
  assert.doesNotThrow(() => sealPack({ v: 1, jobs: { r1: { ...readJob, models: ['sonnet'], effort: { sonnet: 'low' } } } }, key));
  assert.throws(() => sealPack({ v: 1, jobs: { r1: { ...readJob, models: ['sonnet'] } } }, key));
  const input = { store: 's', rows: ['{{doc}}', 'b\nc'], doc: '$&{{rows}}' };
  assert.equal(renderJob(readJob, input, '2027-01-05').user, '2027-01-05 화요일|s|1. {{doc}}\n2. b c|$&{{rows}}');
  for (const change of [{ rows: undefined }, { rows: 'x' }, { rows: [] }, { rows: [' '] }, { doc: '' }, { doc: undefined }]) assert.throws(() => renderJob(readJob, { ...input, ...change }, '2027-01-05'), { status: 400 });
  assert.throws(() => renderJob(readJob, { store: 's', rows: ['a'] }, '2027-01-05'), { status: 400 });
  for (const change of [{ rows: ['a', 'b', 'c'] }, { rows: ['x'.repeat(10)] }, { doc: 'x'.repeat(13) }]) assert.throws(() => renderJob(readJob, { ...input, ...change }, '2027-01-05'), { status: 413 });
});

test('재료는 한 번만 바꾸고 줄 안의 줄바꿈과 제어 문자를 지운다', () => {
  const today = '2026-12-16';
  const input = { store: '{{rows}}$&', rows: ['x\r\ny\tZ', '{{store}}$&\u0001q'] };
  assert.equal(renderJob(job, input, today).user, today + '|{{rows}}$&|1. x y Z\n2. {{store}}$& q|');
  const text = { ...job, input: { store: 3, doc: 20 } };
  assert.equal(renderJob(text, { store: '$&', doc: '{{today}}$&' }, today).user, today + '|$&||{{today}}$&');
});

test('짧은 빈 재료와 다른 종류는 400, 길이나 개수를 넘기면 413이다', () => {
  for (const input of [{ store: ' ', rows: ['x'] }, { store: 2, rows: ['x'] }, { store: 's', doc: 'x' },
    { store: 's', rows: [] }, { store: 's', rows: [false] }, { store: 's', rows: ['\u0001'] }]) {
    assert.throws(() => renderJob(job, input, ''), { status: 400 });
  }
  for (const input of [{ store: 's', rows: ['x'.repeat(31)] }, { store: 's', rows: ['a', 'b', 'c'] }, { store: 's'.repeat(31), rows: ['a'] }]) {
    assert.throws(() => renderJob(job, input, ''), { status: 413 });
  }
});

test('저장소에 올린 꾸러미는 암호문뿐이고 다른 열쇠로는 열리지 않는다', () => {
  assert.deepEqual(Object.keys(published).sort(), ['alg', 'data', 'iv', 'tag', 'v']);
  assert.equal(published.v, 1);
  assert.equal(published.alg, 'aes-256-gcm');
  for (const [k, size] of [['data'], ['iv', 12], ['tag', 16]]) {
    assert.match(published[k], /^[A-Za-z0-9+/]+={0,2}$/);
    const bytes = Buffer.from(published[k], 'base64');
    assert.equal(bytes.toString('base64'), published[k]);
    if (size) assert.equal(bytes.length, size);
  }
  assert.equal(openPack(published, randomBytes(32).toString('base64')), null);
  assert.equal(openPack(published, undefined), null);
});
