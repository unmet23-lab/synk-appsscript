'use strict';
// 계정 낱말 댓글 셈(tools/댓글낱말점검.mjs · 서버 쪽 tools/댓글낱말원장.cjs) — 서버를 부르지 않고 원장 읽기를 넘겨 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { 원장셈 } = require('../tools/댓글낱말원장.cjs');

const 불러오기 = () => import(pathToFileURL(path.join(__dirname, '..', 'tools', '댓글낱말점검.mjs')).href);
const 시 = (s) => Date.parse(s);
const 줄 = (더 = {}) => ({
  id: 'L0001', accountKeys: ['lab-instagram', 'lab-facebook'], word: 'ТЕСТ', liveWord: 'ТЕСТ',
  automationOn: '2026-12-18', automationOff: null, captionOn: true, captionUntil: '2027-01-17', ...더,
});
const 낱말틀 = (rows) => ({ 읽기: () => ({ ok: true, rows }), 자동화켜짐: (r) => Boolean(r.automationOn && !r.automationOff) });
const 행 = (종류, 때, 플랫폼 = 'instagram', 페르소나 = 'lab-mn') => ({ 종류, 때: 시(때), 플랫폼, 페르소나 });

test('읽는 날은 건 날에서 사흘마다 다섯 번이고, 세기는 건 다음 날 한국 0시부터 꼭 14일이다', async () => {
  const m = await 불러오기();
  assert.deepEqual(m.읽는날들(줄()), ['2026-12-21', '2026-12-24', '2026-12-27', '2026-12-30', '2027-01-02']);
  assert.equal(m.세기시작(줄()), 시('2026-12-18T15:00:00Z'));
  assert.equal(m.열나흘끝(줄()), 시('2027-01-01T15:00:00Z'));
  assert.deepEqual(m.읽는날들(줄({ automationOn: null })), []);
});

test('대상은 계정열쇠가 닿는 페르소나와 플랫폼이고, 이름은 인스타그램 핸들이다', async () => {
  const m = await 불러오기();
  const d = m.대상(줄());
  assert.ok(d.페르소나들.includes('lab-mn'));
  assert.ok(!d.페르소나들.includes('yuhobuilds'));
  assert.deepEqual([...d.플랫폼들].sort(), ['facebook', 'instagram']);
  assert.equal(d.핸들, '@synk.mn');
});

test('서버 쪽 원장셈: 낱말은 dm_owned 최상위, 답글은 부모가 원장에 없거나 dm_owned인 우리 답글이고, 글 · 사람 · id는 내보내지 않는다', () => {
  const 원장 = { items: {
    'instagram:1:a': { externalId: 'a', personaId: 'lab-mn', platform: 'instagram', status: 'dm_owned', reason: 'dm_owned', parentExternalId: null, decidedAt: '2026-12-20T00:00:00Z', authorKey: '사람', replyText: '글' },
    'instagram:1:b': { externalId: 'b', personaId: 'lab-mn', platform: 'instagram', status: 'ignored', reason: 'self_comment', parentExternalId: 'zz', decidedAt: '2026-12-20T00:01:00Z' },
    'instagram:1:c': { externalId: 'c', personaId: 'lab-mn', platform: 'instagram', status: 'ignored', reason: 'self_comment', parentExternalId: 'a', decidedAt: '2026-12-20T00:02:00Z' },
    'instagram:1:d': { externalId: 'd', personaId: 'lab-mn', platform: 'instagram', status: 'sent', parentExternalId: null, decidedAt: '2026-12-20T00:03:00Z' },
    'instagram:1:e': { externalId: 'e', personaId: 'lab-mn', platform: 'instagram', status: 'ignored', reason: 'self_comment', parentExternalId: 'd', decidedAt: '2026-12-20T00:04:00Z' },
    'facebook:2:f': { externalId: 'f', personaId: 'lab-mn', status: 'dm_owned', reason: 'dm_owned', parentExternalId: null, decidedAt: '2026-12-20T00:05:00Z' },
    'instagram:3:g': { externalId: 'g', personaId: 'yuhobuilds', platform: 'instagram', status: 'dm_owned', parentExternalId: null, decidedAt: '2026-12-20T00:06:00Z' },
    'instagram:1:h': { externalId: 'h', personaId: 'lab-mn', platform: 'instagram', status: 'dm_owned', parentExternalId: null, decidedAt: '2026-12-18T09:00:00Z' },
    'tiktok:4:i': { externalId: 'i', personaId: 'lab-mn', platform: 'tiktok', status: 'dm_owned', parentExternalId: null, decidedAt: '2026-12-20T00:07:00Z' },
    'instagram:1:j': { externalId: 'j', personaId: 'lab-mn', platform: 'instagram', status: 'dm_owned', parentExternalId: 'a', decidedAt: '2026-12-20T00:08:00Z' },
    'instagram:1:k': null,
  } };
  const 답 = 원장셈({ since: 시('2026-12-18T15:00:00Z'), personas: ['lab-mn'], platforms: ['instagram', 'facebook'] }, 원장);
  assert.equal(답.ok, true);
  assert.deepEqual(답.줄.map((x) => `${x.종류}:${x.플랫폼}`).sort(), ['낱말:facebook', '낱말:instagram', '답글:instagram', '답글:instagram']);
  assert.deepEqual(Object.keys(답.줄[0]).sort(), ['때', '종류', '페르소나', '플랫폼']);
  assert.doesNotMatch(JSON.stringify(답), /사람|"글"|"a"|"zz"/);
  // 꼴이 다른 원장을 0건으로 읽지 않는다(12-19 GPT GA4), 조건이 틀리면 읽지 않는다
  for (const 깨진 of [{}, { items: null }, { items: [] }, null]) assert.deepEqual(원장셈({ since: 0, personas: ['lab-mn'], platforms: ['instagram'] }, 깨진), { ok: false, 까닭: 'NO_ITEMS' });
  for (const 조건 of [null, { since: 'x', personas: ['a'], platforms: ['b'] }, { since: 0, personas: [], platforms: ['b'] }, { since: 0, personas: ['a'], platforms: [1] }])
    assert.deepEqual(원장셈(조건, 원장), { ok: false, 까닭: 'BAD_INPUT' });
});

test('서버 쪽 원장 읽기는 원장이 없으면 꼴 있는 실패 한 줄을 낸다', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '댓글낱말원장.cjs')], {
    input: JSON.stringify({ since: 0, personas: ['lab-mn'], platforms: ['instagram'] }), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { ok: false, 까닭: process.platform === 'win32' ? 'NO_LEDGER' : JSON.parse(r.stdout).까닭 });
});

test('읽는 날에는 사흘 셈과 처음부터의 수를 싣고, 다섯째 날에는 꼭 14일 수를 10건 기준으로 가른다', async () => {
  const m = await 불러오기();
  const 행들 = [행('낱말', '2026-12-19T03:00:00Z'), 행('답글', '2026-12-19T03:01:00Z'), 행('답글', '2026-12-20T03:01:00Z'),
    행('낱말', '2026-12-20T05:00:00Z', 'facebook'), 행('답글', '2026-12-20T05:01:00Z', 'facebook'),
    행('낱말', '2026-12-18T09:00:00Z'), 행('낱말', '2026-12-20T05:00:00Z', 'instagram', 'yuhobuilds')];
  const 첫날 = await m.점검({ 지금: 시('2026-12-21T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: async () => 행들 });
  assert.equal(첫날.이벤트들.length, 1);
  const [e] = 첫날.이벤트들;
  assert.equal(e.id, 'account-word-L0001-count-2026-12-21');
  assert.equal(e.title, '@synk.mn 「ТЕСТ」 댓글 1번째 셈');
  assert.match(e.detail, /인스타그램 1건과 2건, 페이스북 1건과 1건/);
  assert.match(e.detail, /12월 19일부터 모두 낱말 댓글 2건, 자동 공개 답글 3건/);
  assert.doesNotMatch(e.detail, /14일/);
  const 다섯째 = await m.점검({ 지금: 시('2027-01-02T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: async () => 행들 });
  assert.match(다섯째.이벤트들[0].title, /5번째 셈/);
  assert.match(다섯째.이벤트들[0].detail, /1월 1일까지 14일 동안은 낱말 댓글 2건, 자동 공개 답글 3건이에요\. 10건이 안 돼서/);
  // 정확히 10건은 「채웠어요」(12-19 GPT GA5), 14일 창 밖(1-2 한국 0시 뒤)은 판정에 넣지 않는다(GA3)
  const 열 = Array.from({ length: 10 }, (_, i) => 행('답글', `2026-12-2${i % 9}T03:00:00Z`));
  assert.match((await m.점검({ 지금: 시('2027-01-02T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: async () => 열 })).이벤트들[0].detail, /10건을 채웠어요/);
  const 아홉과뒤 = [...열.slice(0, 9), 행('답글', '2027-01-01T16:00:00Z'), 행('답글', '2027-01-01T17:00:00Z')];
  const 뒤 = await m.점검({ 지금: 시('2027-01-02T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: async () => 아홉과뒤 });
  assert.match(뒤.이벤트들[0].detail, /14일 동안은 낱말 댓글 0건, 자동 공개 답글 9건이에요\. 10건이 안 돼서/);
  assert.match(뒤.이벤트들[0].detail, /모두 낱말 댓글 0건, 자동 공개 답글 11건/);
  // 읽는 날이 아니고 멈춤도 없으면 조용하다
  assert.deepEqual((await m.점검({ 지금: 시('2026-12-22T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: async () => 행들 })).이벤트들, []);
});

test('끝줄 끝나는 날 이틀 전에 이어 갈지 묻고, 끝줄이 꺼져 있으면 묻지 않는다', async () => {
  const m = await 불러오기();
  const 날 = 시('2027-01-15T00:00:00Z');
  const r = await m.점검({ 지금: 날, 낱말: 낱말틀([줄()]), 읽기: async () => [] });
  assert.deepEqual(r.이벤트들.map((e) => e.id), ['account-word-L0001-until-2027-01-15']);
  assert.match(r.이벤트들[0].detail, /1월 17일까지예요\. 이어 붙일지 정해 주세요/);
  assert.deepEqual((await m.점검({ 지금: 날, 낱말: 낱말틀([줄({ captionOn: false })]), 읽기: async () => [] })).이벤트들, []);
});

test('멈춤 의심은 플랫폼마다 본다: 하루 넘은 낱말 댓글에 그 플랫폼 답글이 나흘 동안 없으면 알리고, 다른 플랫폼 답글은 가리지 못한다', async () => {
  const m = await 불러오기();
  const 지금 = 시('2026-12-23T00:00:00Z');
  const 점검 = (행들) => m.점검({ 지금, 낱말: 낱말틀([줄()]), 읽기: async () => 행들 });
  const 멈춤 = await 점검([행('낱말', '2026-12-21T12:00:00Z')]);
  assert.deepEqual(멈춤.이벤트들.map((e) => e.id), ['account-word-L0001-stalled-2026-12-23']);
  assert.match(멈춤.이벤트들[0].detail, /인스타그램에서 하루 넘은 낱말 댓글 1건에 자동 공개 답글이 하나도 안 보여요/);
  // 12-19 GPT GA2: 페이스북만 끊기고 인스타그램 답글이 있어도 페이스북을 알린다
  const 한쪽 = await 점검([행('낱말', '2026-12-21T12:00:00Z', 'facebook'), 행('낱말', '2026-12-21T12:00:00Z'), 행('답글', '2026-12-21T12:02:00Z')]);
  assert.equal(한쪽.이벤트들.length, 1);
  assert.match(한쪽.이벤트들[0].detail, /^페이스북에서 하루 넘은 낱말 댓글 1건에/);
  assert.deepEqual((await 점검([행('낱말', '2026-12-21T12:00:00Z'), 행('답글', '2026-12-21T12:02:00Z')])).이벤트들, []);
  assert.deepEqual((await 점검([행('낱말', '2026-12-22T12:00:00Z')])).이벤트들, []);
});

test('원장을 못 읽으면 셈을 싣는 날에만 알리고, 끈 줄 · 세기 전 · 건 날이 없는 줄은 서버를 부르지 않는다', async () => {
  const m = await 불러오기();
  const 깨짐 = async () => { throw Object.assign(new Error('x'), { code: 'NO_ITEMS' }); };
  const 읽는날 = await m.점검({ 지금: 시('2026-12-24T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: 깨짐 });
  assert.deepEqual(읽는날.이벤트들.map((e) => e.id), ['account-word-L0001-count-2026-12-24']);
  assert.match(읽는날.이벤트들[0].title, /셈을 못 읽었어요/);
  assert.equal(읽는날.까닭, 'NO_ITEMS');
  assert.deepEqual((await m.점검({ 지금: 시('2026-12-25T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: 깨짐 })).이벤트들, []);
  let 불림 = 0;
  const 셈읽기 = async () => { 불림++; return []; };
  for (const [r, 때] of [[줄({ automationOff: '2026-12-20' }), '2026-12-21'], [줄(), '2026-12-18'], [줄({ automationOn: null }), '2026-12-21'], [줄({ accountKeys: ['없는-계정'] }), '2026-12-22']])
    assert.deepEqual((await m.점검({ 지금: 시(`${때}T03:00:00Z`), 낱말: 낱말틀([r]), 읽기: 셈읽기 })).이벤트들, []);
  assert.equal(불림, 0);
  await assert.rejects(m.점검({ 지금: 0, 낱말: { 읽기: () => ({ ok: false, 까닭: 'JSON이 깨졌다' }), 자동화켜짐: () => true }, 읽기: 셈읽기 }), /JSON이 깨졌다/);
});
