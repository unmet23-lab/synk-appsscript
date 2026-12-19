'use strict';
// 개인 코드 순수 함수와 서버 묻기(설계_개인코드.md). 서버로는 아무것도 나가지 않는다(가짜 fetch).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const P = require('./src/personal.js');

const SESSION = 'rc_' + '0'.repeat(24) + '.' + 'a'.repeat(64);
const reply = (over = {}) => ({
  version: 1, bookId: 'ai-manual-v1', lang: 'ko', channel: 'kmong', weeks: 24, startedAt: '2026-12-20T01:00:00.000Z', updatesUntil: '2027-06-06T01:00:00.000Z', active: true, session: SESSION,
  current: { version: '1.3', releasedOn: '2026-12-10', files: { pdf: { size: 10 }, kit: { size: 5 } } },
  releases: [{ version: '1.3', releasedOn: '2026-12-10', changes: ['첫 판'] }], newest: '1.3', ...over,
});
const answering = (status, body, seen = []) => async (url, init) => {
  seen.push({ url, init });
  return { ok: status >= 200 && status < 300, status, json: async () => { if (body === undefined) throw new Error('빈 답'); return body; } };
};
const fault = (status, code) => answering(status, { error: { code, message: code, retryable: false } });

test('SYNK로 시작하는 열두 자만 개인 코드로 본다', () => {
  assert.equal(P.looksPersonal('SYNKTLST2345'), true);
  for (const no of ['ABCDEFGHJKMN', 'SYNK', 'SYNKTLST234', 'SYNKTLST23456', 'SYNK-TLST-2345', 'synktlst2345', '', null, undefined]) assert.equal(P.looksPersonal(no), false, String(no));
});

test('날짜는 한국 날짜로 세고, 끝나는 날이면 0일이다', () => {
  assert.equal(P.kstDay('2026-12-19T15:00:00.000Z'), '2026-12-20');
  assert.equal(P.kstDay('2026-12-19T14:59:59.999Z'), '2026-12-19');
  assert.equal(P.kstDay('아무말'), '');
  assert.equal(P.daysLeft('2026-12-20T03:00:00.000Z', Date.parse('2026-12-19T16:00:00.000Z')), 0);
  assert.equal(P.daysLeft('2026-12-21T03:00:00.000Z', Date.parse('2026-12-19T16:00:00.000Z')), 1);
  const g = { updatesUntil: '2026-12-20T03:00:00.000Z' };
  assert.equal(P.isActive(g, Date.parse('2026-12-20T02:59:59.999Z')), true);
  assert.equal(P.isActive(g, Date.parse('2026-12-20T03:00:00.000Z')), false);
  assert.equal(P.isActive(null), false);
});

test('기간이 끝나면 끝난 날까지 올라온 주만 보이고, 책 코드와 기간 안은 모두 보인다', () => {
  const weeks = [{ published: '2026-12-21' }, { published: '2026-12-20' }, { published: '2026-12-07' }];
  const grant = { updatesUntil: '2026-12-20T03:00:00.000Z' };
  assert.equal(P.weeksFor(weeks, null).length, 3);
  assert.equal(P.weeksFor(weeks, grant, Date.parse('2026-12-20T02:00:00.000Z')).length, 3);
  assert.deepEqual(P.weeksFor(weeks, grant, Date.parse('2026-12-28T00:00:00.000Z')).map(w => w.published), ['2026-12-20', '2026-12-07']);
  assert.deepEqual(P.weeksFor(undefined, grant), []);
});

test('서버 답과 저장 값은 쓰는 칸만 남기고, 꼴이 틀리면 버린다', () => {
  const g = P.cleanGrant(reply({ accessCode: 'SYNK-TLST-2345', code: 'SYNK-TLST-2345' }));
  assert.equal(g.session, SESSION);
  assert.equal(JSON.stringify(g).includes('TLST'), false);
  assert.deepEqual(P.readGrant(P.grantJSON(g, '2026-12-20')), g);
  for (const bad of [null, [], {}, reply({ lang: 'mn' }), reply({ session: '' }), reply({ session: 'x'.repeat(401) }), reply({ updatesUntil: '언젠가' })]) assert.equal(P.cleanGrant(bad), null);
  assert.deepEqual(Object.keys(g).sort(), ['current', 'lang', 'releases', 'session', 'updatesUntil'], '구매한 곳, 산 기간, 처음 연 때는 남기지 않는다');
  for (const raw of [null, '', '{', '{"v":2}', '[]', '{"v":1,"g":{}}']) assert.equal(P.readGrant(raw), null);
  assert.equal(P.cleanGrant(reply({ current: null, releases: null, newest: null })).current, null);
  const half = P.cleanGrant(reply({ current: { version: '1.3', releasedOn: '2026-12-10', files: { pdf: { size: 0 } } } }));
  assert.deepEqual(half.current.files, { pdf: null, kit: null });
  assert.deepEqual(P.cleanGrant(reply({ releases: [{ version: '1.3<b>', releasedOn: '2026-12-10', changes: [] }, { version: '1.4', releasedOn: '2026-12-11', changes: ['가', '', 3] }] })).releases, [{ version: '1.4', releasedOn: '2026-12-11', changes: ['가'] }]);
});

test('코드와 표는 본문으로만 보내고 주소와 쿠키에 싣지 않는다', async () => {
  const seen = [];
  const r = await P.open({ code: 'SYNKTLST2345' }, { fetcher: answering(200, reply(), seen) });
  assert.equal(r.grant.updatesUntil, reply().updatesUntil);
  assert.equal(seen[0].url, 'https://workspace.synk.im/api/store/reader/open');
  assert.equal(seen[0].init.method, 'POST');
  assert.equal(seen[0].init.credentials, 'omit');
  assert.equal(seen[0].init.referrerPolicy, 'no-referrer');
  assert.deepEqual(JSON.parse(seen[0].init.body), { code: 'SYNKTLST2345' });
  await P.open({ session: SESSION }, { fetcher: answering(200, reply(), seen) });
  assert.deepEqual(JSON.parse(seen[1].init.body), { session: SESSION });
});

test('열기의 까닭을 나누고, 거둔 코드(410)와 다른 오류를 섞지 않는다', async () => {
  const why = async fetcher => (await P.open({ session: SESSION }, { fetcher, timeoutMs: 50 })).why;
  assert.equal(await why(fault(404, 'READER_CODE_INVALID')), 'invalid');
  assert.equal(await why(fault(410, 'READER_CODE_REVOKED')), 'revoked');
  assert.equal(await why(fault(429, 'RATE_LIMITED')), 'busy');
  assert.equal(await why(fault(401, 'READER_SESSION_INVALID')), 'session');
  for (const f of [fault(404, 'NOT_FOUND'), fault(401, 'UNAUTHENTICATED'), fault(410, 'GONE'), answering(410), fault(503, 'TEMPORARY_UNAVAILABLE'), answering(404), answering(200, { version: 1 }), answering(200),
    async () => { throw new TypeError('network'); }, (url, init) => new Promise((_, no) => init.signal.addEventListener('abort', () => no(new Error('abort'))))]) assert.equal(await why(f), 'server');
});

test('받을 주소는 회사 서버의 것만 쓴다', async () => {
  const url = 'https://workspace.synk.im/api/store/reader/files/pdf?token=x';
  const seen = [];
  assert.deepEqual(await P.link(SESSION, 'pdf', { fetcher: answering(200, { version: 1, url }, seen) }), { url });
  assert.deepEqual(JSON.parse(seen[0].init.body), { session: SESSION, kind: 'pdf' });
  for (const bad of ['https://example.com/a.pdf', 'javascript:alert(1)', '/api/store/reader/files/pdf', undefined]) assert.deepEqual(await P.link(SESSION, 'pdf', { fetcher: answering(200, { version: 1, url: bad }) }), { why: 'server' });
  assert.equal((await P.link(SESSION, 'kit', { fetcher: fault(404, 'RELEASE_NOT_READY') })).why, 'notReady');
  assert.equal((await P.link(SESSION, 'kit', { fetcher: fault(410, 'READER_CODE_REVOKED') })).why, 'revoked');
  assert.equal((await P.link(SESSION, 'kit', { fetcher: fault(429, 'RATE_LIMITED') })).why, 'busy');
  assert.equal((await P.link(SESSION, 'kit', { fetcher: fault(401, 'READER_SESSION_INVALID') })).why, 'session');
  assert.equal((await P.link(SESSION, 'kit', { fetcher: fault(404, 'NOT_FOUND') })).why, 'server');
});
