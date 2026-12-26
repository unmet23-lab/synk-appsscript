// 손님 문의를 AI가 알아듣는 길을 앱에서 회사 서버까지 한 줄로 이어 본다. 모델만 가짜고 나머지는 실제 코드다.
// 가게와 상품, 값, 손님 글은 모두 지어낸 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { createSolioWork } from '../docs/마케팅/온라인마케팅지도/engagement/company/solio-work.mjs';
import { SOLIO_READ } from '../docs/마케팅/온라인마케팅지도/engagement/company/solio-plans.mjs';
import { sealPack } from '../docs/마케팅/온라인마케팅지도/engagement/company/solio-work-pack.mjs';

const require = createRequire(import.meta.url);
const { createWorkServer } = require('../desktop/src/solio-work-server.cjs');
const { readAsk, LIMITS } = require('../desktop/src/solio-ask-lines.cjs');

const KEY = randomBytes(32).toString('base64');
const list = count => ({ type: 'array', items: { type: 'object', additionalProperties: false, required: ['n', count], properties: { n: { type: 'integer' }, [count]: { type: 'integer' } } } });
const pack = sealPack({ v: 1, jobs: { n3: { quota: 'read', models: ['haiku'], effort: { haiku: 'low' }, out: 500, system: '줄 번호만 고른다.',
  user: '{{today}} {{weekday}}\n{{store}}\n{{rows}}\n{{doc}}', check: { kind: 'read', max: 40 },
  input: { store: LIMITS.store, rows: { max: LIMITS.rows, chars: LIMITS.row }, doc: LIMITS.said },
  schema: { type: 'object', additionalProperties: false, required: ['lines', 'rules', 'date', 'human'], properties: { lines: list('count'), rules: list('times'), date: { type: 'string' }, human: { type: 'boolean' } } } } } }, KEY);

const CANON = Object.freeze({ oneLiner: '동네 꽃집', products: '축하 화분\n꽃바구니', pricing: '축하 화분 23,000원\n꽃바구니 1호 31,000원\n꽃바구니 2호 43,000원\n손글씨 카드 1개당 1,300원 추가' });
const SAID = '축하 화분 두 개에 카드도 하나씩 넣어 주세요. 1월 9일에 찾을게요. 010-0000-0000 홍길동입니다';
const NOTE = Object.freeze({ said: SAID, warning: '', stop: null, change: false, counts: [2], unread: ['time'], maybe: {}, fields: Object.freeze({ item: '', price: null, count: 2, date: '2027-01-09', time: '' }) });
const PICKED = { lines: [{ n: 1, count: 2 }], rules: [{ n: 4, times: 2 }], date: '2027-01-09', human: false };

/* 앱의 통신을 회사 서버의 손잡이로 바로 잇는다. 앱이 보낸 글(app)과 모델이 받은 글(model)을 모두 적어 둔다 */
function wire({ live, everyone = live, reply = PICKED, status = 200 } = {}) {
  const app = [], model = [], rows = new Map(), logs = [];
  const store = { get: (k, id) => structuredClone(rows.get(k + id) ?? null), put: (k, id, v) => rows.set(k + id, structuredClone(v)), transaction: fn => fn() };
  const handler = createSolioWork({
    store, pack, now: () => Date.parse('2027-01-05T10:00:00+09:00'), identity: async () => 'aaaa1111-1111-4111-8111-111111111111', log: event => logs.push(event),
    env: { SOLIO_WORK_OPEN: 'open-to-every-synk-member', SOLIO_WORK_PACK_KEY: KEY, SOLIO_WORK_ANTHROPIC_API_KEY: 'test-only' },
    body: async req => req.input, send: (res, code, value) => { res.done = { status: code, text: JSON.stringify(value) }; res.writableEnded = true; },
    ...(live === undefined ? {} : { read: { live, everyone } }),
    fetchImpl: async (url, init) => {
      model.push(init.body);
      return { ok: status === 200, status, json: async () => (status === 200 ? { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(reply) }], usage: { input_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 2 } } : { error: { type: 'api_error' } }) };
    },
  });
  const work = createWorkServer({ getAccessToken: async () => 'token', fetcher: async (url, init) => {
    app.push(init.body);
    const res = new EventEmitter();
    await handler({ method: init.method, headers: { 'content-type': 'application/json' }, input: JSON.parse(init.body), socket: { remoteAddress: '127.0.0.1' } }, res, new URL(url));
    return new Response(res.done.text, { status: res.done.status });
  } });
  return { app, model, logs, dump: () => JSON.stringify([...rows]), work, read: (note = NOTE, canon = CANON) => readAsk(note, canon, { send: work.now }) };
}

test('기본은 꺼짐이고, 꺼져 있으면 손님 글이 PC를 떠나지 않으며 받은 그대로 돌려준다', async () => {
  assert.equal(SOLIO_READ.live, false);
  // live만 켜면 시험 계정에서만 열린다. 이 계정은 거기에 없다
  for (const on of [{}, { live: false }, { live: true, everyone: false }]) {
    const s = wire(on);
    assert.ok(await s.read() === NOTE);
    assert.deepEqual(s.app.map(x => JSON.parse(x)), [{ version: 1, op: 'status', level: 1 }]);
    assert.deepEqual(s.model, []);
  }
});

test('켜면 가린 글과 번호 줄만 떠나고, 총액은 PC에서 표의 값으로 셈한다', async () => {
  const s = wire({ live: true }), got = await s.read();
  assert.deepEqual([got.read.human, got.read.won, got.fields.item, got.fields.count, got.fields.price], [false, 48600, '축하 화분', 2, 24300]);
  assert.deepEqual(got.read.rows.map(r => [r.text, r.count, r.sum]), [['축하 화분', 2, 46000], ['손글씨 카드 1개당 1,300원 추가', 2, 2600]]);
  assert.deepEqual([got.said, got.fields.date], [SAID, '2027-01-09']);
  assert.equal(s.app.length, 2);
  assert.deepEqual(JSON.parse(s.app[1]), { version: 1, op: 'now', job: 'n3', store: '동네 꽃집', rows: ['축하 화분 = 23,000원', '꽃바구니 1호 = 31,000원', '꽃바구니 2호 = 43,000원', '손글씨 카드 1개당 1,300원 추가 (개수마다)'],
    doc: '축하 화분 두 개에 카드도 하나씩 넣어 주세요. 1월 9일에 찾을게요. [가림] [가림]입니다' });
  assert.match(s.model[0], /2027-01-05 화요일/);
  for (const text of [...s.app, ...s.model, s.dump(), JSON.stringify(s.logs)]) for (const secret of ['010-0000', '홍길동']) assert.ok(!text.includes(secret));
  // 회사 서버의 장부와 기록에는 손님 글도 값표도 답도 남지 않는다
  for (const word of ['화분', '꽃집', '23,000', '"count"', '"lines"']) assert.ok(!(s.dump() + JSON.stringify(s.logs)).includes(word), word);
});

test('주민등록번호나 여권번호가 든 글은 켜져 있어도 서버에 묻지 않는다', async () => {
  for (const id of ['900101-1000000', '여권번호 M00000000']) {
    const s = wire({ live: true }), note = { ...NOTE, said: `${SAID} ${id}` };
    assert.ok(await s.read(note) === note);
    assert.deepEqual([s.app, s.model], [[], []]);
  }
});

test('AI가 넘기거나 엉뚱한 번호를 내거나 서버가 막히면 틀린 값 대신 지금처럼 움직인다', async () => {
  const passed = await wire({ live: true, reply: { ...PICKED, human: true } }).read();
  assert.deepEqual([passed.read.human, passed.read.won, passed.fields.price, passed.fields.date], [true, null, null, '2027-01-09']);
  const guess = await wire({ live: true, reply: { ...PICKED, lines: [{ n: 3, count: 1 }], rules: [] } }).read({ ...NOTE, said: '27센치 꽃바구니 하나요' });
  assert.deepEqual([guess.read.human, guess.read.won], [true, null]);
  for (const broken of [{ reply: { ...PICKED, lines: [{ n: 5, count: 1 }] } }, { reply: { ...PICKED, total: 1 } }, { reply: '값은 만 원입니다' }, { status: 500 }]) assert.ok(await wire({ live: true, ...broken }).read() === NOTE);
});
