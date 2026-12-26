'use strict';
// 계정 낱말 댓글 셈(tools/댓글낱말점검.mjs · 서버 쪽 tools/댓글낱말원장.cjs) — 서버 · 작업실 · 판을 부르지 않고 읽기와 적기를 넘겨 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { 원장셈, 읽고셈 } = require('../tools/댓글낱말원장.cjs');
const 검증 = require('../tools/sns댓글소통/lib/검증.js');

const 불러오기 = () => import(pathToFileURL(path.join(__dirname, '..', 'tools', '댓글낱말점검.mjs')).href);
const 시 = (s) => Date.parse(s);
const 장 = '261214-MARKETING-mn-comment-dm-doors';
const 줄 = (더 = {}) => ({
  id: 'L0001', accountKeys: ['lab-instagram', 'lab-facebook'], word: 'ТЕСТ', liveWord: 'ТЕСТ', originCard: 장,
  automationOn: '2026-12-18', automationOff: null, captionOn: true, captionUntil: '2027-01-17', ...더,
});
const 낱말틀 = (rows) => ({ 읽기: () => ({ ok: true, rows }), 자동화켜짐: (r) => Boolean(r.automationOn && !r.automationOff) });
const 행 = (종류, 때, 플랫폼 = 'instagram', 페르소나 = 'lab-mn') => ({ 종류, 때: 시(때), 플랫폼, 페르소나 });
// 받은편지함 행: 서버답글이 참이면 서버(작업실)가 그 낱말 댓글에 답한 것이다.
const 편지 = (때, 서버답글 = false, 플랫폼 = 'instagram', 우리답글 = 0) => ({ 플랫폼, 때: 시(때), 서버답글, 우리답글 });
const 편지함 = (행들 = [], 불림 = null) => async (조건들) => {
  if (불림) 불림.push(조건들);
  return Object.fromEntries(조건들.map((c) => [c.id, { 행: 행들 }]));
};
const 적기틀 = (결과 = { ok: true }) => {
  const 적음 = [];
  const 적기 = async (k) => { 적음.push(k); return typeof 결과 === 'function' ? 결과(k) : 결과; };
  return { 적음, 적기 };
};
// 시험의 기본: 받은편지함은 비었고, 장에 적기는 성공한다.
const 돌려 = (m, o) => m.점검({ 받은편지함: 편지함(), 적기: 적기틀().적기, ...o });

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
  // 자동화는 페이지 전체에 걸린다 — 인스타그램 열쇠만 적힌 줄도 같은 페이지의 페이스북까지 센다(12-25, 서버 거르기와 같은 규칙)
  assert.deepEqual(m.대상(줄({ accountKeys: ['lab-instagram'] })).짝들, ['lab-mn|instagram', 'lab-mn|facebook']);
  const 한쪽만 = await 돌려(m, { 지금: 시('2026-12-21T00:00:00Z'), 낱말: 낱말틀([줄({ accountKeys: ['lab-instagram'] })]),
    읽기: async () => [행('낱말', '2026-12-20T05:00:00Z', 'facebook'), 행('낱말', '2026-12-19T05:00:00Z')] });
  assert.equal(한쪽만.셈들[0].셈.모두, 2);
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
    // 서버가 보낸 답글의 메아리(부모가 sent)는 메타 답글로 세지 않는다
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

test('받은편지함셈: 계정 목록의 플랫폼과 핸들로 채널을 잇고, 서버와 같은 낱말 판정으로 고른 최상위 남의 댓글만 {플랫폼, 때, 서버답글}로 낸다', async () => {
  const m = await 불러오기();
  const 계정 = { 'lab-instagram': { platform: 'instagram', handle: '@synk.mn' }, 'lab-facebook': { platform: 'facebook', handle: 'facebook.com/synkworld' } };
  const 채널들 = [{ id: 'c-ig', platform: 'instagram', handle: 'synk.mn' }, { id: 'c-fb', platform: 'facebook', handle: 'synkworld', name: 'SYNK' }, { id: 'c-yb', platform: 'instagram', handle: 'yuhobuilds' }];
  const r = (더) => ({ channelId: 'c-ig', platform: 'instagram', externalId: 'x1', parentExternalId: null, text: 'тест', createdAt: '2026-12-20T00:00:00Z', isOwnComment: false, isAccountReply: false, outboundSent: false, author: { name: '사람' }, ...더 });
  const 행들 = [
    r({ text: 'Тест!' }), r({ text: 'ТЕСТ', outboundSent: true, channelId: 'c-fb', platform: 'facebook' }),
    r({ text: 'сайн уу' }),                                   // 낱말이 없다
    r({ text: 'тест', parentExternalId: 'p' }),               // 답글
    r({ text: 'тест', isOwnComment: true }),                  // 우리 댓글
    r({ text: 'тест', createdAt: '2026-12-18T09:00:00Z' }),   // 세기 전
    r({ text: 'тест', channelId: 'c-yb' }),                   // 다른 계정
    r({ text: 'тест', createdAt: null }),                     // 때 없음
    // 작성자 id 판정이 없는 우리 고정 댓글은 핸들로 가린다(12-19 아스트라 GA5)
    r({ text: 'ТЕСТ гэж бичээрэй', author: 'synk.mn', externalId: 'pin' }),
    r({ text: 'ТЕСТ', author: 'SYNK', channelId: 'c-fb', platform: 'facebook', externalId: 'pin2' }),
    // 첫 낱말 댓글(x1)에 달린 우리 답글 둘(메타 자동 답글과 서버 답글): 하나는 표식, 하나는 핸들로 가린다
    r({ text: 'Чатаа шалгаарай', parentExternalId: 'x1', isAccountReply: true, externalId: 'y1' }),
    r({ text: 'Сайн уу', parentExternalId: 'x1', author: 'synk.mn', externalId: 'y2' }),
    r({ text: '남의 답글', parentExternalId: 'x1', author: '남', externalId: 'y3' }),
    null,
  ];
  const 조건 = [{ id: 'L0001', accountKeys: ['lab-instagram', 'lab-facebook'], 낱말들: ['ТЕСТ'], since: 시('2026-12-18T15:00:00Z') }];
  const 답 = m.받은편지함셈(조건, { 채널들, 행들, 계정, 검증 });
  assert.deepEqual(답.L0001.행, [
    { 플랫폼: 'instagram', 때: 시('2026-12-20T00:00:00Z'), 서버답글: false, 우리답글: 2 },
    { 플랫폼: 'facebook', 때: 시('2026-12-20T00:00:00Z'), 서버답글: true, 우리답글: 0 },
  ]);
  assert.doesNotMatch(JSON.stringify(답), /тест|Тест|ТЕСТ|사람|x1|c-ig|pin|synk\.mn/);
  // 공식 핸들도 우리 계정으로 본다(서버 댓글 소통과 같은 판정)
  const 공식 = m.받은편지함셈(조건, { 채널들, 행들: [...행들, r({ text: 'ТЕСТ', author: 'synkofficial', externalId: 'o1' })], 계정, 검증, 공식핸들: ['@synkofficial'] });
  assert.equal(공식.L0001.행.length, 2);
  // 이은 채널에 행이 하나도 없으면 0건이 아니라 못 읽음이다(12-19 아스트라 GA4)
  assert.deepEqual(m.받은편지함셈(조건, { 채널들, 행들: [r({ channelId: 'c-yb' })], 계정, 검증 }).L0001, { 까닭: 'NO_ROWS' });
  // 계정열쇠 하나라도 채널로 잇지 못하면 0건이 아니라 못 읽음이다
  assert.deepEqual(m.받은편지함셈(조건, { 채널들: 채널들.filter((c) => c.id !== 'c-fb'), 행들, 계정, 검증 }).L0001, { 까닭: 'NO_CHANNEL' });
  // 12-25: 줄에서 빠진 같은 페이지의 계정도, 핸들 없이 번호 주소만 있는 페이지도 서버와 같은 채널로 잇는다.
  assert.deepEqual(m.받은편지함셈([{ ...조건[0], accountKeys: ['lab-instagram'] }], { 채널들, 행들, 계정, 검증 }), 답);
  const 번호 = 'https://www.facebook.com/profile.php?id=61500000000123';
  for (const 칸 of [{ url: 번호 }, { url: '', accountUrl: 'https://www.facebook.com/61500000000123' }]) {
    assert.deepEqual(m.받은편지함셈(조건, { 채널들: 채널들.map((c) => (c.id === 'c-fb' ? { ...c, handle: null, ...칸 } : c)), 행들, 계정: { ...계정, 'lab-facebook': { platform: 'facebook', handle: null, publicUrl: 번호 } }, 검증 }), 답);
  }
  // 이름이 바뀌었거나 핸들과 주소가 비어도 댓글에 적힌 페이지 번호로 잇고, 옛 이름이 남은 채널의 다른 페이지 댓글은 세지 않는다.
  const 번호행 = (n) => 행들.map((x) => (x?.channelId === 'c-fb' ? { ...x, sourceAccountId: n } : x));
  const 계정2 = { ...계정, 'lab-kh-facebook': { platform: 'facebook', handle: null, apiPageId: '1311331138729740' } };
  for (const 칸 of [{ handle: 'synk.renamed' }, { handle: null }, { handle: null, accountUrl: 'https://www.facebook.com/synklab.np' }]) {
    const 바뀐 = 채널들.map((c) => (c.id === 'c-fb' ? { ...c, ...칸 } : c));
    assert.deepEqual(m.받은편지함셈(조건, { 채널들: 바뀐, 행들: 번호행('1140051542527584'), 계정: 계정2, 검증 }), 답, JSON.stringify(칸));
    assert.deepEqual(m.받은편지함셈(조건, { 채널들: 바뀐, 행들: 번호행('1311331138729740'), 계정: 계정2, 검증 }).L0001, { 까닭: 'NO_CHANNEL' });
  }
  assert.deepEqual(m.받은편지함셈(조건, { 채널들, 행들: 번호행('1311331138729740'), 계정: 계정2, 검증 }).L0001.행.map((x) => x.플랫폼), ['instagram']);
  assert.deepEqual(m.대상({ accountKeys: ['lab-instagram'] }).플랫폼들, ['instagram', 'facebook']);
  assert.deepEqual(m.받은편지함셈([{ ...조건[0], accountKeys: ['없는-계정'] }], { 채널들, 행들, 계정, 검증 }).L0001, { 까닭: 'NO_CHANNEL' });
});

test('읽는 날의 셈은 알림이 아니라 장 기록으로 가고, 메타 자동 공개 답글과 서버 답글을 따로 적는다', async () => {
  const m = await 불러오기();
  const 행들 = [행('낱말', '2026-12-19T03:00:00Z'), 행('답글', '2026-12-19T03:01:00Z'), 행('답글', '2026-12-20T03:01:00Z'),
    행('낱말', '2026-12-20T05:00:00Z', 'facebook'), 행('답글', '2026-12-20T05:01:00Z', 'facebook'),
    행('낱말', '2026-12-18T09:00:00Z'), 행('낱말', '2026-12-20T05:00:00Z', 'instagram', 'yuhobuilds')];
  const t = 적기틀();
  const 첫날 = await m.점검({ 지금: 시('2026-12-21T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: async () => 행들, 받은편지함: 편지함(), 적기: t.적기 });
  assert.deepEqual(첫날.이벤트들, [], '문제 없는 셈은 알림으로 보내지 않는다(12-19 오리진)');
  assert.equal(t.적음.length, 1);
  const [k] = t.적음;
  assert.equal(k.카드, 장);
  assert.equal(k.표, '계정 낱말 L0001 1번째 셈(2026-12-21)');
  assert.ok(k.글.startsWith(`${k.표}: `));
  assert.match(k.글, /지난 사흘 인스타그램 낱말 댓글 1건, 메타 자동 공개 답글 2건, 서버 답글 0건; 페이스북 낱말 댓글 1건, 메타 자동 공개 답글 1건, 서버 답글 0건\./);
  assert.match(k.글, /12월 19일부터 모두 낱말 댓글 2건, 메타 자동 공개 답글 3건, 서버 답글 0건\./);
  assert.doesNotMatch(k.글, /14일|[\r\n]/);
  assert.deepEqual(첫날.기록들.map((x) => [x.id, x.카드, x.결과.ok]), [['L0001', 장, true]]);
  // 다섯째에 10건이 안 되면 할 일이 생기므로 장에 적고 알림으로도 보낸다
  const t5 = 적기틀();
  const 다섯째 = await m.점검({ 지금: 시('2027-01-02T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: async () => 행들, 받은편지함: 편지함(), 적기: t5.적기 });
  assert.equal(t5.적음.length, 1);
  assert.equal(다섯째.이벤트들.length, 1);
  assert.equal(다섯째.이벤트들[0].id, 'account-word-L0001-count-2027-01-02');
  assert.match(다섯째.이벤트들[0].title, /14일 셈이 10건이 안 돼요/);
  assert.match(다섯째.이벤트들[0].detail, /1월 1일까지 14일 동안은 낱말 댓글 2건, 메타 자동 공개 답글 3건이에요\. 10건이 안 돼서/);
  assert.deepEqual(Object.keys(다섯째.이벤트들[0]).sort(), ['detail', 'id', 'kind', 'needs_attention', 'notify', 'title'], '기록 칸은 알림에 새지 않는다');
  // 정확히 10건은 「채웠어요」(12-19 GPT GA5)이고 장에만 적는다, 14일 창 밖(1-2 한국 0시 뒤)은 판정에 넣지 않는다(GA3)
  const 열 = Array.from({ length: 10 }, (_, i) => 행('답글', `2026-12-2${i % 9}T03:00:00Z`));
  const t10 = 적기틀();
  const 채움 = await m.점검({ 지금: 시('2027-01-02T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: async () => 열, 받은편지함: 편지함(), 적기: t10.적기 });
  assert.deepEqual(채움.이벤트들, []);
  assert.match(t10.적음[0].글, /10건을 채웠어요/);
  const 아홉과뒤 = [...열.slice(0, 9), 행('답글', '2027-01-01T16:00:00Z'), 행('답글', '2027-01-01T17:00:00Z')];
  const 뒤 = await 돌려(m, { 지금: 시('2027-01-02T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: async () => 아홉과뒤 });
  assert.match(뒤.이벤트들[0].detail, /14일 동안은 낱말 댓글 0건, 메타 자동 공개 답글 9건이에요\. 10건이 안 돼서/);
  assert.match(뒤.이벤트들[0].detail, /모두 낱말 댓글 0건, 메타 자동 공개 답글 11건/);
  // 읽는 날이 아니고 문제도 없으면 알림도 기록도 없다
  const t0 = 적기틀();
  const 조용 = await m.점검({ 지금: 시('2026-12-22T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: async () => 행들, 받은편지함: 편지함(), 적기: t0.적기 });
  assert.deepEqual([조용.이벤트들, 조용.기록들, t0.적음], [[], [], []]);
});

test('장에 적지 못한 날은 셈을 알림으로 보내 값을 잃지 않고, 보이기만 하는 실행은 장에도 알림에도 보내지 않는다', async () => {
  const m = await 불러오기();
  const 지금 = 시('2026-12-24T00:00:00Z');
  const 행들 = [행('낱말', '2026-12-22T03:00:00Z'), 행('답글', '2026-12-22T03:01:00Z')];
  const 점검 = (o) => m.점검({ 지금, 낱말: 낱말틀([줄()]), 읽기: async () => 행들, 받은편지함: 편지함(), ...o });
  const 실패 = await 점검({ 적기: 적기틀({ ok: false, 까닭: 'BOARD_WRITE_FAILED' }).적기 });
  assert.deepEqual(실패.이벤트들.map((e) => e.id), ['account-word-L0001-count-2026-12-24']);
  assert.match(실패.이벤트들[0].title, /댓글 2번째 셈/);
  assert.match(실패.이벤트들[0].detail, /지난 사흘 인스타그램 낱말 댓글 1건, 메타 자동 공개 답글 1건, 서버 답글 0건.*장 기록에 적지 못해 알림으로 보내요\(BOARD_WRITE_FAILED\)\.$/);
  const 던짐 = await 점검({ 적기: async () => { throw Object.assign(new Error('x'), { code: 'EBUSY' }); } });
  assert.match(던짐.이벤트들[0].detail, /\(EBUSY\)\.$/);
  const 이상한답 = await 점검({ 적기: async () => undefined });
  assert.match(이상한답.이벤트들[0].detail, /\(UNKNOWN\)\.$/);
  // ok가 꼭 true일 때만 적은 것이다 — 글 'false'나 빈 객체는 못 적음이고 까닭이 비면 UNKNOWN(12-19 아스트라 GA6)
  for (const 답 of [{ ok: 'false' }, {}, { ok: 1 }, { ok: false, 까닭: '' }]) {
    const x = await 점검({ 적기: async () => 답 });
    assert.deepEqual(x.이벤트들.map((e) => e.id), ['account-word-L0001-count-2026-12-24'], JSON.stringify(답));
    assert.match(x.이벤트들[0].detail, /\(UNKNOWN\)\.$/, JSON.stringify(답));
  }
  // 다섯째 10건 미만 알림도 장에 못 적었으면 그 까닭을 함께 싣고, 알림은 하나다(12-19 아스트라 GA7)
  const 다섯째실패 = await m.점검({ 지금: 시('2027-01-02T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: async () => 행들, 받은편지함: 편지함(), 적기: 적기틀({ ok: false, 까닭: 'BOARD_WRITE_FAILED' }).적기 });
  assert.deepEqual(다섯째실패.이벤트들.map((e) => e.id), ['account-word-L0001-count-2027-01-02']);
  assert.match(다섯째실패.이벤트들[0].title, /14일 셈이 10건이 안 돼요/);
  assert.match(다섯째실패.이벤트들[0].detail, /끝줄 글을 한 번 바꿔 볼 차례예요\. 장 기록에 적지 못해 알림으로 보내요\(BOARD_WRITE_FAILED\)\.$/);
  // 장 id가 없는 줄은 적기를 부르지 않고 알림으로 보낸다
  const t = 적기틀();
  const 장없음 = await m.점검({ 지금, 낱말: 낱말틀([줄({ originCard: undefined })]), 읽기: async () => 행들, 받은편지함: 편지함(), 적기: t.적기 });
  assert.equal(t.적음.length, 0);
  assert.match(장없음.이벤트들[0].detail, /\(NO_CARD\)\.$/);
  // 손으로 보는 실행(적기 null)은 적을 것만 보인다
  const 보기 = await 점검({ 적기: null });
  assert.deepEqual(보기.이벤트들, []);
  assert.deepEqual(보기.기록들.map((x) => [x.표, x.결과.까닭]), [['계정 낱말 L0001 2번째 셈(2026-12-24)', 'PREVIEW']]);
  // 기본 적기와 기본 받은편지함은 시험 안에서 판과 작업실을 건드리지 않는다
  const 기본 = await m.점검({ 지금, 낱말: 낱말틀([줄()]), 읽기: async () => 행들 });
  assert.deepEqual(기본.이벤트들.map((e) => e.id), ['account-word-L0001-inbox-unread-2026-12-24', 'account-word-L0001-count-2026-12-24']);
  assert.match(기본.이벤트들[0].detail, /\(TEST\)/);
  assert.match(기본.이벤트들[1].detail, /서버 답글은 받은편지함을 못 읽어 세지 못했어요\..*\(TEST\)\.$/);
  assert.doesNotMatch(기본.이벤트들[1].detail, /서버 답글 \d건/);
});

test('지난 이틀 동안 달린 낱말 댓글에 서버 답글이 있으면 한 줄로 알리고, 우리 답글이 둘 이상인 것만 메타 답글과 겹친 것으로 세며, 셈 기록에는 서버 답글 수를 따로 적는다', async () => {
  const m = await 불러오기();
  const 받은 = [편지('2026-12-23T01:00:00Z', true, 'instagram', 2), 편지('2026-12-23T02:00:00Z', true, 'facebook', 1), 편지('2026-12-23T03:00:00Z', false, 'instagram', 1),
    편지('2026-12-21T12:00:00Z', true),   // 이틀보다 앞이라 겹침 알림에는 없고 셈에는 든다
    편지('2026-12-18T09:00:00Z', true)];  // 세기 전
  const 행들 = [행('낱말', '2026-12-23T03:00:00Z'), 행('답글', '2026-12-23T03:00:30Z')];
  const t = 적기틀();
  const r = await m.점검({ 지금: 시('2026-12-24T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: async () => 행들, 받은편지함: 편지함(받은), 적기: t.적기 });
  assert.deepEqual(r.이벤트들.map((e) => e.id), ['account-word-L0001-overlap-2026-12-24']);
  assert.match(r.이벤트들[0].title, /낱말 댓글에 서버 답글이 달렸어요/);
  assert.match(r.이벤트들[0].detail, /지난 이틀 동안 달린 낱말 댓글 가운데 인스타그램 1건\(그 가운데 우리 답글이 둘 이상 달린 것 1건, 메타 자동 답글과 겹쳤을 수 있어요\), 페이스북 1건에 서버\(작업실\)가 보낸 답글이 있어요/);
  assert.doesNotMatch(r.이벤트들[0].detail, /두 번 답한|겹친 것/, '서버 답글이나 우리 답글 수만으로 메타도 답했다고 단정하지 않는다(12-19 아스트라 GA2 · r2 GA2)');
  assert.match(t.적음[0].글, /인스타그램 낱말 댓글 1건, 메타 자동 공개 답글 1건, 서버 답글 2건; 페이스북 낱말 댓글 0건, 메타 자동 공개 답글 0건, 서버 답글 1건/);
  assert.match(t.적음[0].글, /모두 낱말 댓글 1건, 메타 자동 공개 답글 1건, 서버 답글 3건\./);
  assert.deepEqual(r.셈들[0].서버, { 플랫폼별: { instagram: 2, facebook: 1 }, 모두: 3, 열나흘: 3, 최근: [{ 플랫폼: 'instagram', 건: 1, 겹침: 1 }, { 플랫폼: 'facebook', 건: 1, 겹침: 0 }] });
  // 서버 답글이 없으면 겹침도 없다
  assert.deepEqual((await 돌려(m, { 지금: 시('2026-12-25T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: async () => 행들, 받은편지함: 편지함([편지('2026-12-24T01:00:00Z')]) })).이벤트들, []);
  // 원장을 못 읽은 날에도 겹침은 따로 본다
  const 깨짐 = await 돌려(m, { 지금: 시('2026-12-25T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: async () => { throw Object.assign(new Error('x'), { code: 'SSH_FAILED' }); }, 받은편지함: 편지함(받은) });
  assert.deepEqual(깨짐.이벤트들.map((e) => e.id), ['account-word-L0001-unread-2026-12-25', 'account-word-L0001-overlap-2026-12-25']);
});

test('받은편지함을 못 읽은 날은 그날 한 줄로 알리고, 채널을 잇지 못한 줄이나 꼴이 다른 답도 0건으로 읽지 않는다', async () => {
  const m = await 불러오기();
  const 지금 = 시('2026-12-22T00:00:00Z');
  const 점검 = (받은편지함) => 돌려(m, { 지금, 낱말: 낱말틀([줄()]), 읽기: async () => [], 받은편지함 });
  for (const [받은편지함, 까닭] of [
    [async () => { throw Object.assign(new Error('x'), { code: 'ECONNREFUSED' }); }, 'ECONNREFUSED'],
    [async () => ({ L0001: { 까닭: 'NO_CHANNEL' } }), 'NO_CHANNEL'],
    [async () => null, 'SHAPE_CHANGED'],
    [async () => ({}), 'SHAPE_CHANGED'],
    [async () => ({ L0001: { 행: 'x' } }), 'SHAPE_CHANGED'],
  ]) {
    const r = await 점검(받은편지함);
    assert.deepEqual(r.이벤트들.map((e) => e.id), ['account-word-L0001-inbox-unread-2026-12-22'], 까닭);
    assert.match(r.이벤트들[0].detail, new RegExp(`겹쳐 달았는지 확인을 못 했어요\\(${까닭}\\)`));
    assert.equal(r.셈들[0].서버, null);
  }
});

test('끝줄 끝나는 날 이틀 전에 이어 갈지 묻고, 끝줄이 꺼져 있으면 묻지 않는다', async () => {
  const m = await 불러오기();
  const 날 = 시('2027-01-15T00:00:00Z');
  const r = await 돌려(m, { 지금: 날, 낱말: 낱말틀([줄()]), 읽기: async () => [] });
  assert.deepEqual(r.이벤트들.map((e) => e.id), ['account-word-L0001-until-2027-01-15']);
  assert.match(r.이벤트들[0].detail, /1월 17일까지예요\. 이어 붙일지 정해 주세요.*메타 자동 공개 답글은 0건이에요/);
  assert.deepEqual((await 돌려(m, { 지금: 날, 낱말: 낱말틀([줄({ captionOn: false })]), 읽기: async () => [] })).이벤트들, []);
});

test('멈춤 의심은 플랫폼마다 본다: 하루 넘은 낱말 댓글에 그 플랫폼 답글이 나흘 동안 없으면 알리고, 다른 플랫폼 답글은 가리지 못한다', async () => {
  const m = await 불러오기();
  const 지금 = 시('2026-12-23T00:00:00Z');
  const 점검 = (행들) => 돌려(m, { 지금, 낱말: 낱말틀([줄()]), 읽기: async () => 행들 });
  const 멈춤 = await 점검([행('낱말', '2026-12-21T12:00:00Z')]);
  assert.deepEqual(멈춤.이벤트들.map((e) => e.id), ['account-word-L0001-stalled-2026-12-23']);
  assert.match(멈춤.이벤트들[0].detail, /인스타그램에서 하루 넘은 낱말 댓글 1건에 메타 자동 공개 답글이 하나도 안 보여요/);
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

test('원장을 못 읽은 날은 그날 알리고, 끈 줄 · 세기 전 · 건 날이 없는 줄은 서버도 작업실도 부르지 않는다', async () => {
  const m = await 불러오기();
  const 깨짐 = async () => { throw Object.assign(new Error('x'), { code: 'NO_ITEMS' }); };
  const 읽는날 = await 돌려(m, { 지금: 시('2026-12-24T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: 깨짐 });
  assert.deepEqual(읽는날.이벤트들.map((e) => e.id), ['account-word-L0001-unread-2026-12-24']);
  assert.match(읽는날.이벤트들[0].title, /셈을 못 읽었어요/);
  assert.match(읽는날.이벤트들[0].detail, /셈과 멈춤 확인을 못 했어요\(NO_ITEMS\)/);
  assert.equal(읽는날.까닭, 'NO_ITEMS');
  assert.deepEqual(읽는날.기록들, [], '원장을 못 읽은 날은 장에 적지 않는다');
  // 셈 싣는 날이 아니어도, 다섯째 셈 뒤에도 못 읽은 날은 알린다(12-19 카본 A1)
  for (const 날 of ['2026-12-25', '2027-01-10'])
    assert.deepEqual((await 돌려(m, { 지금: 시(`${날}T00:00:00Z`), 낱말: 낱말틀([줄()]), 읽기: 깨짐 })).이벤트들.map((e) => e.id), [`account-word-L0001-unread-${날}`]);
  // 끝줄 기한 날에 못 읽으면 못 읽음과 기한 물음을 함께 싣는다
  assert.deepEqual((await 돌려(m, { 지금: 시('2027-01-15T00:00:00Z'), 낱말: 낱말틀([줄()]), 읽기: 깨짐 })).이벤트들.map((e) => e.id),
    ['account-word-L0001-unread-2027-01-15', 'account-word-L0001-until-2027-01-15']);
  let 불림 = 0;
  const 셈읽기 = async () => { 불림++; return []; };
  const 편지불림 = [];
  for (const [r, 때] of [[줄({ automationOff: '2026-12-20' }), '2026-12-21'], [줄(), '2026-12-18'], [줄({ automationOn: null }), '2026-12-21']])
    assert.deepEqual((await 돌려(m, { 지금: 시(`${때}T03:00:00Z`), 낱말: 낱말틀([r]), 읽기: 셈읽기, 받은편지함: 편지함([], 편지불림) })).이벤트들, []);
  // 계정이 목록에 없는 줄은 서버도 작업실도 부르지 않고 그날 계정열쇠를 보라고 한 줄만 알린다
  const 빈대상 = await 돌려(m, { 지금: 시('2026-12-22T03:00:00Z'), 낱말: 낱말틀([줄({ accountKeys: ['없는-계정'] })]), 읽기: 셈읽기, 받은편지함: 편지함([], 편지불림) });
  assert.deepEqual(빈대상.이벤트들.map((e) => e.id), ['account-word-L0001-unread-2026-12-22']);
  assert.match(빈대상.이벤트들[0].detail, /계정열쇠를 확인해 주세요/);
  assert.equal(불림, 0);
  assert.equal(편지불림.length, 0);
  // 대상이 빈 줄은 다른 줄이 읽혀도 0건으로 세지 않는다(12-19 아스트라 GA2). 작업실에는 대상이 있는 줄만 묻는다
  const 둘 = await 돌려(m, { 지금: 시('2027-01-02T00:00:00Z'), 낱말: 낱말틀([줄(), 줄({ id: 'L0002', accountKeys: ['없는-계정'] })]), 읽기: 셈읽기, 받은편지함: 편지함([], 편지불림) });
  assert.equal(불림, 1);
  assert.deepEqual(편지불림.map((조건들) => 조건들.map((c) => [c.id, c.낱말들, c.since])), [[['L0001', ['ТЕСТ'], 시('2026-12-18T15:00:00Z')]]]);
  assert.deepEqual(둘.셈들.map((x) => [x.id, x.셈 === null, x.까닭 || null]), [['L0001', false, null], ['L0002', true, 'NO_TARGET']]);
  const 둘째 = 둘.이벤트들.find((e) => e.id === 'account-word-L0002-unread-2027-01-02');
  assert.match(둘째.title, /셈을 못 읽었어요/);
  assert.match(둘째.detail, /계정열쇠를 확인해 주세요/);
  assert.equal(둘.이벤트들.filter((e) => e.id.startsWith('account-word-L0002')).length, 1);
  assert.doesNotMatch(둘.이벤트들.map((e) => e.detail).join(' '), /L0002.*바꿔 볼 차례/);
  await assert.rejects(m.점검({ 지금: 0, 낱말: { 읽기: () => ({ ok: false, 까닭: 'JSON이 깨졌다' }), 자동화켜짐: () => true }, 읽기: 셈읽기 }), /JSON이 깨졌다/);
});
