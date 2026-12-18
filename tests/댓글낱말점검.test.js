'use strict';
// 계정 낱말 댓글 셈(tools/댓글낱말점검.mjs · 서버 쪽 tools/댓글낱말원장.cjs) — 서버를 부르지 않고 원장 읽기를 넘겨 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { 원장셈, 읽고셈 } = require('../tools/댓글낱말원장.cjs');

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
  assert.deepEqual([...d.짝들].sort(), ['lab-mn|facebook', 'lab-mn|instagram']);
  assert.equal(d.핸들, '@synk.mn');
  // 계정열쇠마다 짝을 지킨다 — 인스타그램 열쇠만 준 줄은 같은 페르소나의 페이스북 기록을 세지 않는다(12-19 아스트라 GA4)
  assert.deepEqual(m.대상(줄({ accountKeys: ['lab-instagram'] })).짝들, ['lab-mn|instagram']);
  const 인스타만 = await m.점검({ 지금: 시('2026-12-21T00:00:00Z'), 낱말: 낱말틀([줄({ accountKeys: ['lab-instagram'] })]),
    읽기: async () => [행('낱말', '2026-12-20T05:00:00Z', 'facebook'), 행('낱말', '2026-12-19T05:00:00Z')] });
  assert.equal(인스타만.셈들[0].셈.모두, 1);
  // 페르소나 둘이 플랫폼을 하나씩 맡으면, A의 페이스북 기록은 합집합(A·B × 인스타·페북)으로는 들어가도 짝으로는 빠진다(12-19 아스트라 r2 GA3)
  const 둘 = m.대상(줄({ accountKeys: ['a-ig', 'b-fb'] }), {
    페르소나: { personas: [{ id: 'A', match: { accountIds: ['a-ig'] } }, { id: 'B', match: { accountIds: ['b-fb'] } }] },
    계정: { accounts: { 'a-ig': { platform: 'instagram' }, 'b-fb': { platform: 'facebook' } } },
  });
  assert.deepEqual(둘.짝들, ['A|instagram', 'B|facebook']);
  const 섞임 = [행('낱말', '2026-12-19T05:00:00Z', 'instagram', 'A'), 행('낱말', '2026-12-19T05:00:00Z', 'facebook', 'B'), 행('낱말', '2026-12-19T06:00:00Z', 'facebook', 'A')];
  assert.equal(m.셈(줄(), 둘, 섞임, 시('2026-12-21T00:00:00Z')).모두, 2);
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
    // 다른 플랫폼의 같은 id가 부모 상태를 덮지 않는다(12-19 아스트라 GA3)
    'facebook:2:a': { externalId: 'a', personaId: 'lab-mn', platform: 'facebook', status: 'sent', parentExternalId: null, decidedAt: '2026-12-20T00:09:00Z' },
  } };
  const 답 = 원장셈({ since: 시('2026-12-18T15:00:00Z'), personas: ['lab-mn'], platforms: ['instagram', 'facebook'] }, 원장);
  assert.equal(답.ok, true);
  assert.deepEqual(답.줄.map((x) => `${x.종류}:${x.플랫폼}`).sort(), ['낱말:facebook', '낱말:instagram', '답글:instagram', '답글:instagram']);
  assert.deepEqual(원장셈({ since: 시('2026-12-18T15:00:00Z'), personas: ['lab-mn'], platforms: ['instagram'] }, 원장).줄.filter((x) => x.종류 === '답글').length, 2);
  assert.deepEqual(Object.keys(답.줄[0]).sort(), ['때', '종류', '페르소나', '플랫폼']);
  assert.doesNotMatch(JSON.stringify(답), /사람|"글"|"a"|"zz"/);
  // 꼴이 다른 원장을 0건으로 읽지 않는다(12-19 GPT GA4), 조건이 틀리면 읽지 않는다
  for (const 깨진 of [{}, { items: null }, { items: [] }, null]) assert.deepEqual(원장셈({ since: 0, personas: ['lab-mn'], platforms: ['instagram'] }, 깨진), { ok: false, 까닭: 'NO_ITEMS' });
  for (const 조건 of [null, { since: 'x', personas: ['a'], platforms: ['b'] }, { since: 0, personas: [], platforms: ['b'] }, { since: 0, personas: ['a'], platforms: [1] }])
    assert.deepEqual(원장셈(조건, 원장), { ok: false, 까닭: 'BAD_INPUT' });
});

test('서버 쪽 읽기는 조건을 먼저 보고 틀리면 원장을 읽지 않으며, 원장 없음과 깨짐을 가른다', () => {
  const 맞는조건 = JSON.stringify({ since: 0, personas: ['lab-mn'], platforms: ['instagram'] });
  let 읽음 = 0;
  const 세는읽기 = (글) => () => { 읽음++; return 글; };
  for (const 틀린 of ['', '{', '{}', JSON.stringify({ since: 0, personas: [], platforms: ['instagram'] })])
    assert.deepEqual(읽고셈(틀린, 세는읽기('{"items":{}}')), { ok: false, 까닭: 'BAD_INPUT' });
  assert.equal(읽음, 0, '틀린 조건에는 원장을 읽지 않는다(12-19 아스트라 GA5)');
  assert.deepEqual(읽고셈(맞는조건, () => { throw Object.assign(new Error('x'), { code: 'ENOENT' }); }), { ok: false, 까닭: 'NO_LEDGER' });
  assert.deepEqual(읽고셈(맞는조건, () => '{깨짐'), { ok: false, 까닭: 'READ_FAILED' });
  assert.deepEqual(읽고셈(맞는조건, 세는읽기('{"items":{}}')), { ok: true, 줄: [] });
  // 이상한 decidedAt도 셈을 깨지 않는다(12-19 아스트라 r2 GA1)
  assert.deepEqual(읽고셈(맞는조건, () => JSON.stringify({ items: { 'instagram:1:x': { personaId: 'lab-mn', platform: 'instagram', status: 'dm_owned', decidedAt: { toString: null } } } })), { ok: true, 줄: [] });
  // 실제 명령도 틀린 조건이면 어느 환경에서나 원장을 보지 않고 BAD_INPUT 한 줄을 낸다(12-19 아스트라 GA6)
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '댓글낱말원장.cjs')], { input: '{}', encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { ok: false, 까닭: 'BAD_INPUT' });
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
  // 메타 답글이 같은 회차에 댓글보다 0.2초 먼저 적혀도 답이 있는 것으로 본다(12-18 수신 시험)
  assert.deepEqual((await 점검([행('답글', '2026-12-21T12:00:00.000Z'), 행('낱말', '2026-12-21T12:00:00.200Z')])).이벤트들, []);
  // 앞선 답글이 뒤 댓글의 끊김을 가리지 않는다(12-19 아스트라 GA1): 20일 10시 답글, 11시 댓글 뒤 멈춤
  const 앞답글 = await 점검([행('낱말', '2026-12-20T00:50:00Z'), 행('답글', '2026-12-20T01:00:00Z'), 행('낱말', '2026-12-20T02:00:00Z')]);
  assert.deepEqual(앞답글.이벤트들.map((e) => e.id), ['account-word-L0001-stalled-2026-12-23']);
  assert.match(앞답글.이벤트들[0].detail, /인스타그램에서 하루 넘은 낱말 댓글 1건에/);
});

test('원장을 못 읽은 날은 그날 알리고, 끈 줄 · 세기 전 · 건 날이 없는 줄은 서버를 부르지 않는다', async () => {
  const m = await 불러오기();
  const 깨짐 = async () => { throw Object.assign(new Error('x'), { code: 'NO_ITEMS' }); };
  const 읽는날 = await m.점검({ 지금: 시('2026-12-24T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: 깨짐 });
  assert.deepEqual(읽는날.이벤트들.map((e) => e.id), ['account-word-L0001-unread-2026-12-24']);
  assert.match(읽는날.이벤트들[0].title, /셈을 못 읽었어요/);
  assert.match(읽는날.이벤트들[0].detail, /셈과 멈춤 확인을 못 했어요\(NO_ITEMS\)/);
  assert.equal(읽는날.까닭, 'NO_ITEMS');
  // 셈 싣는 날이 아니어도, 다섯째 셈 뒤에도 못 읽은 날은 알린다(12-19 카본 A1)
  for (const 날 of ['2026-12-25', '2027-01-10'])
    assert.deepEqual((await m.점검({ 지금: 시(`${날}T00:00:00Z`), 낱말: 낱말틀([줄()]), 읽기: 깨짐 })).이벤트들.map((e) => e.id), [`account-word-L0001-unread-${날}`]);
  // 끝줄 기한 날에 못 읽으면 못 읽음과 기한 물음을 함께 싣는다
  assert.deepEqual((await m.점검({ 지금: 시('2027-01-15T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: 깨짐 })).이벤트들.map((e) => e.id),
    ['account-word-L0001-unread-2027-01-15', 'account-word-L0001-until-2027-01-15']);
  let 불림 = 0;
  const 셈읽기 = async () => { 불림++; return []; };
  for (const [r, 때] of [[줄({ automationOff: '2026-12-20' }), '2026-12-21'], [줄(), '2026-12-18'], [줄({ automationOn: null }), '2026-12-21']])
    assert.deepEqual((await m.점검({ 지금: 시(`${때}T03:00:00Z`), 낱말: 낱말틀([r]), 읽기: 셈읽기 })).이벤트들, []);
  // 계정이 목록에 없는 줄은 서버를 부르지 않고 그날 계정열쇠를 보라고 알린다
  const 빈대상 = await m.점검({ 지금: 시('2026-12-22T03:00:00Z'), 낱말: 낱말틀([줄({ accountKeys: ['없는-계정'] })]), 읽기: 셈읽기 });
  assert.deepEqual(빈대상.이벤트들.map((e) => e.id), ['account-word-L0001-unread-2026-12-22']);
  assert.match(빈대상.이벤트들[0].detail, /계정열쇠를 확인해 주세요/);
  assert.equal(불림, 0);
  // 대상이 빈 줄은 다른 줄이 읽혀도 0건으로 세지 않는다(12-19 아스트라 GA2)
  const 둘 = await m.점검({ 지금: 시('2027-01-02T00:00:00Z'), 낱말: 낱말틀([줄(), 줄({ id: 'L0002', accountKeys: ['없는-계정'] })]), 읽기: 셈읽기 });
  assert.equal(불림, 1);
  assert.deepEqual(둘.셈들.map((x) => [x.id, x.셈 === null, x.까닭 || null]), [['L0001', false, null], ['L0002', true, 'NO_TARGET']]);
  const 둘째 = 둘.이벤트들.find((e) => e.id === 'account-word-L0002-unread-2027-01-02');
  assert.match(둘째.title, /셈을 못 읽었어요/);
  assert.match(둘째.detail, /계정열쇠를 확인해 주세요/);
  assert.doesNotMatch(둘.이벤트들.map((e) => e.detail).join(' '), /L0002.*바꿔 볼 차례/);
  await assert.rejects(m.점검({ 지금: 0, 낱말: { 읽기: () => ({ ok: false, 까닭: 'JSON이 깨졌다' }), 자동화켜짐: () => true }, 읽기: 셈읽기 }), /JSON이 깨졌다/);
});
