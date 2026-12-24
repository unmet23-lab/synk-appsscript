import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { 상담읽기, 상담이벤트, 실은것읽기, 실은것적기, 줄이기, 긴글상한, 짧은글상한 } from '../tools/lib/상담묶음.mjs';

const 답 = (v, status = 200) => new Response(JSON.stringify(v), { status });
const 하나 = (id, 더 = {}) => ({ id, at: 1, level: 'plain', channel: '홈페이지 채팅', language: '영어', durationSec: 39, summary: '값을 물었습니다.', toolErrors: 0, savedAt: 'x', ...더 });

test('저장소에서 하루 목록만 골라 읽고, 토큰은 머리글로만 보낸다 · 깨진 날이 있어도 다른 날은 읽는다', async () => {
  const 부름 = [];
  const 날 = {
    'counters/daily-digest-2026-12-24.json': { items: [하나('a'), null, { at: 1 }, 하나('b')] },
    'counters/daily-digest-2026-12-25.json': { items: 'x' },
    'counters/daily-digest-2026-12-26.json': { items: [하나('c')] },
  };
  const fetchImpl = async (주소, 옵션) => {
    부름.push({ 주소, 옵션 });
    if (주소.includes('?prefix=')) return 답({ items: [...Object.keys(날), 'counters/daily-digest-state.json', 'counters/daily-digest-2026-12-27.json'].map((name) => ({ name })) });
    const 이름 = decodeURIComponent(주소.split('/o/')[1].split('?')[0]);
    return 날[이름] ? 답(날[이름]) : 답({}, 500);
  };
  const r = await 상담읽기({ 토큰얻기: async () => 'TOKEN-X', fetchImpl });
  assert.deepEqual(r.상담들.map((x) => x.id), ['a', 'b', 'c']);
  assert.equal(r.못읽은날, 3, '일부만 깨진 날, 모두 깨진 날, 못 받은 날');
  assert.equal(부름.length, 5, '이름이 다른 파일은 받지 않는다');
  assert.ok(부름.every((c) => c.옵션.headers.Authorization === 'Bearer TOKEN-X' && !c.주소.includes('TOKEN-X') && c.주소.startsWith('https://storage.googleapis.com/storage/v1/b/synk-id-unmet23-concierge-state/o')));
});

test('목록이 비면 0건, 저장소에 닿지 못하면 던진다(까닭에 토큰을 싣지 않는다)', async () => {
  assert.deepEqual(await 상담읽기({ 토큰얻기: async () => 't', fetchImpl: async () => 답({}) }), { 상담들: [], 못읽은날: 0 });
  await assert.rejects(상담읽기({ 토큰얻기: async () => 'TOKEN-X', fetchImpl: async () => 답({ error: 'x' }, 403) }), (e) => /응답 403/.test(e.message) && !e.message.includes('TOKEN-X'));
});

test('새 상담만, 답할 것부터 한국어로 싣는다 · 바로 알려 드린 상담은 건수만 적고, 이미 실은 상담과 겹친 번호는 뺀다', () => {
  const 상담들 = [
    하나('p', { at: 1, language: '몽골어', summary: '이름 도르지를 한글로 쓰는 법을 물었습니다.' }),
    하나('n', { at: 2, level: 'notable', reason: '전속 모델을 상담하고 싶대요', summary: '전속 모델 값을 물었습니다.' }),
    하나('d', { at: 3, level: 'declined', summary: '환불을 물었지만 연락은 하지 말라고 했습니다.' }),
    하나('conv_r', { at: 4, level: 'reply', reason: '결제했는데 파일을 못 받았대요', summary: '파일을 받지 못했다고 했습니다.' }),
    하나('conv_r', { at: 4, level: 'reply', reason: '결제했는데 파일을 못 받았대요', summary: '파일을 받지 못했다고 했습니다.' }),
    하나('conv_u', { at: 5, level: 'unknown', language: '', summary: '' }),
    하나('t1', { at: 6, level: 'reply', told: true, summary: '견적을 부탁했습니다.' }),
    하나('t2', { at: 7, told: true }),
    하나('old', { at: 0, summary: '어제 실은 상담.' }),
  ];
  const { 이벤트, 실린 } = 상담이벤트(상담들, { 실은것: new Set(['old']) });
  assert.equal(이벤트.title, '새 AI 상담 5건, 그중 답할 상담 1건');
  assert.equal(이벤트.longDetail, [
    '알림이 안 갔을 수 있는 답할 상담: 영어, 결제했는데 파일을 못 받았대요. 파일을 받지 못했다고 했습니다. 대화 보기 https://elevenlabs.io/app/agents/history/conv_r',
    '가리지 못한 상담: 요약이 오지 않았어요. 대화 보기 https://elevenlabs.io/app/agents/history/conv_u',
    '연락처 없이 간 손님: 영어, 전속 모델을 상담하고 싶대요. 전속 모델 값을 물었습니다.',
    '연락을 마다한 손님: 영어, 환불을 물었지만 연락은 하지 말라고 했습니다.',
    'AI가 답한 상담: 몽골어, 이름 도르지를 한글로 쓰는 법을 물었습니다.',
    '앞서 바로 알려 드린 상담 2건은 뺐어요.',
    '모두 보기 https://elevenlabs.io/app/agents/history',
  ].join('\n  '));
  assert.deepEqual([...실린].sort(), ['conv_r', 'conv_u', 'd', 'n', 'p', 't1', 't2'], '뺀 상담도 다음 날 다시 세지 않는다');
  assert.equal(상담이벤트(상담들, { 실은것: new Set(['old', ...실린]) }), null, '새 상담이 없으면 싣지 않는다');
  // 모두 바로 알려 드린 날은 싣지 않고 번호만 적어 두게 한다. 그런 날이 이어져도 「뺐어요」 건수가 불어나지 않는다
  assert.deepEqual(상담이벤트([하나('t1', { level: 'reply', told: true }), 하나('t2', { told: true })]), { 실린: ['t1', 't2'], 이벤트: null });
  assert.equal(상담이벤트([]), null);
  assert.equal(상담이벤트([하나('x', { summary: '' })], { 못읽은날: 1 }).이벤트.title, '새 AI 상담 1건 (1일 치는 읽지 못했어요)');
  // 같은 상담이 두 번 들어 있으면 어느 차례로 와도 바로 알려 드린 것으로 본다
  const 겹침 = [하나('t', { level: 'reply', told: true }), 하나('t', { level: 'reply' })];
  for (const 차례 of [겹침, [...겹침].reverse()]) assert.deepEqual(상담이벤트(차례), { 실린: ['t'], 이벤트: null });
  // 아침 9시 직전에 끝나 지금 바로 알리는 중인 상담은 두 번 가지 않게 다음 날로 넘긴다. 바로 알릴 것이 아닌 상담은 그대로 싣는다
  const 지금 = Date.parse('2026-12-25T00:00:00Z');
  const 막끝남 = (id, 초, 더) => 하나(id, { savedAt: new Date(지금 - 초 * 1000).toISOString(), ...더 });
  const 겹친때 = [막끝남('r', 20, { level: 'reply' }), 막끝남('u', 20, { level: 'unknown' }), 막끝남('p', 20), 막끝남('r_old', 200, { level: 'reply' }), 막끝남('t', 20, { level: 'reply', told: true })];
  assert.deepEqual(상담이벤트(겹친때, { 지금 }).실린, ['r_old', 't', 'p'], '알림이 이미 간 상담은 미루지 않는다');
  assert.deepEqual(상담이벤트(겹친때, { 지금: 지금 + 86_400_000, 실은것: new Map([['r_old', 1], ['t', 1], ['p', 1]]) }).실린.sort(), ['r', 'u'], '알림이 못 갔으면 다음 날 실린다');
  // 앞서 알린 손님이 연락을 마다했는데 바로잡는 알림이 못 갔으면 맨 앞에 대화 주소와 함께 싣는다. 알림이 갔거나 지금 가는 중이면 싣지 않는다
  const 바로잡기 = [하나('n', { level: 'notable' }), 하나('d1', { level: 'declined', alerting: true, summary: '연락하지 말라고 했습니다.' }), 하나('r', { at: 2, level: 'reply', alerting: true }), 하나('d2', { level: 'declined', alerting: true, told: true }), 막끝남('d3', 20, { level: 'declined', alerting: true })];
  const 맨앞 = 상담이벤트(바로잡기, { 지금 });
  assert.deepEqual(맨앞.이벤트.longDetail.split('\n  ').slice(0, 4), [
    '알림이 안 갔을 수 있는 답할 상담: 영어, 값을 물었습니다. 대화 보기 https://elevenlabs.io/app/agents/history/r',
    '알림이 안 갔을 수 있는, 연락을 마다한 손님: 영어, 연락하지 말라고 했습니다. 대화 보기 https://elevenlabs.io/app/agents/history/d1',
    '연락처 없이 간 손님: 영어, 값을 물었습니다.', '앞서 바로 알려 드린 상담 1건은 뺐어요.',
  ]);
  assert.ok(!맨앞.실린.includes('d3'));
  // 연락처 없이 간 손님의 요약에 가린 연락처가 있으면 대화 주소를 붙인다
  const 가린것 = 상담이벤트([하나('n1', { level: 'notable', summary: '카카오톡 (아이디 가림)으로 답을 원합니다.' }), 하나('n2', { level: 'notable' }), 하나('d1', { level: 'declined', summary: '(연락처 가림)로도 연락하지 말라고 했습니다.' })]).이벤트.longDetail;
  assert.ok(가린것.includes('으로 답을 원합니다. 대화 보기 https://elevenlabs.io/app/agents/history/n1\n') && !가린것.includes('/n2') && !가린것.includes('/d1'), 가린것);
  // 모르는 갈래는 보통 상담으로 본다
  assert.ok(상담이벤트([하나('x', { language: '', summary: '', level: '?' })]).이벤트.detail.startsWith('AI가 답한 상담: 요약이 오지 않았어요.\n'));
});

test('한국어로 오지 않은 요약과 상담원 도구 실패는 뺀 상담까지 세어 한 번 알린다', () => {
  const 글 = 상담이벤트([하나('e', { summary: 'The user asked about prices.' }), 하나('k'), 하나('빈', { summary: '' }), 하나('표', { summary: 'PULSE AI 모델로 15초 영상을 만들고 싶다고 했습니다.' }), 하나('t', { told: true, toolErrors: 2, summary: 'The customer asked 싱크 for a refund.' })]).이벤트.longDetail;
  assert.ok(글.includes('\n  앞서 바로 알려 드린 상담 1건은 뺐어요.\n  상담원이 쓰는 도구가 2번 실패했어요.\n  요약 2건이 한국어로 오지 않았어요.\n  모두 보기 '), 글);
  assert.doesNotMatch(상담이벤트([하나('k'), 하나('상품', { summary: '손님이 SYNK PULSE의 STANDARD, DELUXE, PREMIUM 값을 물었습니다.' })]).이벤트.longDetail, /한국어로 오지|실패|뺐어요|있어요/);
  // 담당자 연결 도구가 고장 나면 상담마다 바로 알림이 가므로, 바로 알려 드린 상담뿐인 날에도 고장은 알린다
  const 고장난날 = 상담이벤트([하나('t', { level: 'reply', told: true, toolErrors: 2 })], { 못읽은날: 1 });
  assert.deepEqual([고장난날.이벤트.title, 고장난날.이벤트.detail, 고장난날.실린], ['AI 상담원에게 확인할 것이 있어요 (1일 치는 읽지 못했어요)', '상담원이 쓰는 도구가 2번 실패했어요.\n  모두 보기 https://elevenlabs.io/app/agents/history', ['t']]);
});

test('상담이 많은 날은 답할 것부터 담을 만큼 보이고 나머지는 갈래마다 몇 건인지 적는다 · 미루지 않고 모두 실은 것으로 친다', () => {
  for (const 수 of [1, 5, 9, 40, 1500]) {
    const 많음 = Array.from({ length: 수 }, (_, i) => 하나(`conv_${String(i).padStart(28, '0')}`, { at: 수 - i, level: i % 40 === 3 ? 'reply' : i % 5 === 1 ? 'notable' : 'plain', summary: '15초 광고의 값과 만드는 기간을 물었습니다. '.repeat(12), toolErrors: i === 0 ? 4 : 0, told: i % 7 === 6 }));
    const 새것 = 많음.filter((x) => !x.told);
    const { 이벤트, 실린 } = 상담이벤트(많음);
    assert.equal(실린.length, 수);
    assert.ok(이벤트.title.startsWith(`새 AI 상담 ${새것.length}건`));
    for (const [글, 상한] of [[이벤트.detail, 짧은글상한], [이벤트.longDetail, 긴글상한]]) {
      assert.ok(글.length <= 상한, `${수}건 ${글.length}자`);
      assert.ok(글.endsWith('상담원이 쓰는 도구가 4번 실패했어요.\n  모두 보기 https://elevenlabs.io/app/agents/history'), 글);
      const 보인 = 글.split('\n').filter((l) => /^\s*(?:알림이 안 갔을 수 있는 답할 상담|연락처 없이 간 손님|AI가 답한 상담): /.test(l));
      const 접힌 = [...(글.match(/^\s*(?:그 밖에 )?.*건이 (?:더 )?있어요\.$/m)?.[0] ?? '').matchAll(/ (\d+)건/g)].reduce((n, [, v]) => n + Number(v), 0);
      assert.equal(보인.length + 접힌, 새것.length, 글);
      assert.ok(보인.length >= 1 && 보인.every((l) => /물었습니다\.(?: …)?(?: 대화 보기 \S+)?$/.test(l)), 글);
      const 차례 = 보인.map((l) => ['알림이', '연락처', 'AI가'].indexOf(l.trim().split(' ')[0]));
      assert.deepEqual(차례, [...차례].sort(), 글);
      if (새것.some((x) => x.level === 'reply')) assert.match(보인[0], /^알림이 안 갔을 수 있는 답할 상담: .* 대화 보기 https:\/\/elevenlabs\.io\/app\/agents\/history\/conv_\d{28}$/);
    }
  }
});

test('끝줄이 길어 한 건도 안 들어가는 날에도 맨 앞 답할 상담의 대화 주소는 남긴다', () => {
  const 상담들 = [
    하나('c'.repeat(33), { at: 0, level: 'reply', summary: '가'.repeat(80), toolErrors: 1 }), 하나('r2', { level: 'reply' }), 하나('u', { level: 'unknown' }),
    하나('n', { level: 'notable' }), 하나('d', { level: 'declined' }), 하나('p', { summary: 'Asked about prices.' }), 하나('t', { told: true }),
  ];
  const { detail } = 상담이벤트(상담들).이벤트;
  assert.ok(detail.length <= 짧은글상한 && detail.includes(`/${'c'.repeat(33)}\n`) && detail.includes('그 밖에 '), detail);
});

test('자리가 남으면 요약을 다 싣고, 줄였으면 「…」로 줄였다고 알린다', () => {
  const 요약 = '손님이 15초 광고 값을 물었습니다. 상담원이 29만 원부터라고 답했습니다. 기간도 물었습니다. 영상 열두 편을 한꺼번에 맡길 수 있는지 물었지만 답을 듣지 못했습니다.';
  assert.ok(상담이벤트([하나('a', { summary: 요약 })]).이벤트.longDetail.includes(`${요약}\n`));
  const 여럿 = 상담이벤트(Array.from({ length: 5 }, (_, i) => 하나(`f${i}`, { at: i, summary: 요약 }))).이벤트.longDetail;
  assert.equal(여럿.split('\n').filter((l) => l.endsWith(' …')).length, 5, 여럿);
  assert.ok(!여럿.includes('더 있어요'));
});

test('문장 끝에서 줄이고, 첫 문장부터 길면 글자에서 줄인다', () => {
  assert.equal(줄이기('값을 물었습니다. 기간도 물었습니다.', 12), '값을 물었습니다. …');
  assert.equal(줄이기('값을 물었습니다.', 9), '값을 물었습니다.');
  assert.equal(줄이기('가'.repeat(50), 10), `${'가'.repeat(9)}…`);
  assert.equal(줄이기('  a\n b ', 10), 'a b');
  assert.equal(줄이기(null, 10), '');
  // 그림 글자가 반쪽만 남으면 텔레그램이 아침 한 통을 통째로 거절한다
  for (const 폭 of [9, 10, 11]) assert.equal(줄이기('😀'.repeat(50), 폭), `${'😀'.repeat(Math.floor((폭 - 1) / 2))}…`);
  assert.equal(줄이기('가\ud83d나', 10), '가나');
  for (let 폭 = 5; 폭 < 60; 폭 += 1) assert.ok(줄이기('값을 물었습니다. 기간도 물었습니다. 결제도 물었습니다.', 폭).length <= 폭, String(폭));
});

test('실은 상담 기록: 건수와 상관없이 40일 동안 기억한다 · 없으면 비어 있고, 깨졌거나 열지 못하면 던지고 파일은 그대로 둔다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-consult-'));
  const 하루 = 86_400_000;
  try {
    const 파일 = path.join(방, 'shown.json');
    const 처음 = Date.parse('2026-12-25T00:00:00Z');
    const 적기 = (아이디들, 지금) => 실은것적기(파일, 실은것읽기(파일), 아이디들, 지금);
    assert.equal(실은것읽기(파일).size, 0);
    적기(['a', 'b'], 처음);
    // 목록이 남아 있는 14일 동안 상담이 아무리 많아도 앞서 실은 것을 잊지 않는다
    적기(Array.from({ length: 1200 }, (_, i) => `n${i}`), 처음 + 하루);
    assert.equal(실은것읽기(파일).size, 1202);
    assert.ok(실은것읽기(파일).has('a'));
    적기(['b', 'c'], 처음 + 14 * 하루);
    assert.ok(['a', 'b', 'c', 'n0', 'n1199'].every((id) => 실은것읽기(파일).has(id)));
    적기(['d'], 처음 + 41.5 * 하루);
    assert.deepEqual([...실은것읽기(파일).keys()].sort(), ['b', 'c', 'd'], '40일 지난 것만 지운다');
    assert.deepEqual(fs.readdirSync(방), ['shown.json']);

    // 깨진 기록을 비어 있는 것으로 보면 14일 치를 다시 보내고, 덮어쓰면 되돌릴 수 없다
    for (const 글 of ['{깨짐', '', 'null', '{}', '{"ids":["a"]}', '{"ids":"a"}', '{"ids":{"a":"bad"}}', '{"ids":{"a":null}}']) {
      fs.writeFileSync(파일, 글);
      assert.throws(() => 실은것읽기(파일), (e) => /파일이 깨짐/.test(e.message) && e.message.includes('shown.json'), 글);
      assert.equal(fs.readFileSync(파일, 'utf8'), 글);
    }
    // 파일이 있는데 열리지 않을 때(잠김, 권한)도 같다
    const 못여는것 = path.join(방, '폴더');
    fs.mkdirSync(못여는것);
    assert.throws(() => 실은것읽기(못여는것), /파일을 열지 못함/);
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});
