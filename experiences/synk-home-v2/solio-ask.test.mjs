// node --test experiences/synk-home-v2/solio-ask.test.mjs
// 솔리오 맞춤 설정 상담(public/shift/solio/ask.mjs)이 보내는 글과, 그 글을 받는 쪽(문의 접수, 문의 답장)이 같은 말을 쓰는지 본다. 실제 접수함에는 보내지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FORM, MIN_FILL_MS, ask, bodyOf, check, fromKey, payloadOf, validEmail } from './public/shift/solio/ask.mjs';
import { FORM as RESERVE } from '../path-reserve/copy.mjs';
import { validEmail as reserveEmail } from '../path-reserve/app.mjs';
import { classifyWebsiteInquiry } from '../../docs/마케팅/온라인마케팅지도/engagement/company/website-inquiry-service.mjs';
import { 묶기, 맥락만들기, 맞은화면들 } from '../../tools/문의답장/핵심.mjs';

const EMAIL = 'nobody@mock.demo';

test('구글 폼의 칸과 동의 글, 이메일 판정이 사전예약과 같다', () => {
  for (const k of ['action', 'email', 'type', 'body', 'consent', 'consentValue']) assert.equal(FORM[k], RESERVE[k], k);
  for (const v of ['a@b.co', ' A.b+c@mail.example.kr ', 'a@b', 'a@@b.co', '.a@b.co', 'a..b@c.co', 'a@-b.co', '한글@b.co', 'a@한글.kr', 'a@xn--bj0bj06e.kr', 'a b@c.co', `${'a'.repeat(65)}@b.co`, '', null]) {
    assert.equal(validEmail(v), reserveEmail(v), String(v));
  }
});

test('빈 이메일, 틀린 이메일, 동의하지 않음, 너무 빠름을 차례로 막는다', () => {
  const v = { email: EMAIL, agree: true, openedAt: 0, now: MIN_FILL_MS };
  assert.deepEqual([check({ ...v, email: ' ' }), check({ ...v, email: 'a@b' }), check({ ...v, agree: false }), check({ ...v, now: MIN_FILL_MS - 1 }), check(v)], ['empty', 'email', 'agree', 'fast', null]);
});

test('문의 내용은 정한 줄로만 쓰고, 손님 글의 줄바꿈과 제어 문자는 한 줄로 편다', () => {
  assert.equal(bodyOf({ email: EMAIL }), '[솔리오 맞춤 설정 상담]\n들어온 곳: solio · 화면 언어 한국어');
  assert.equal(bodyOf({ email: EMAIL, memo: '카톡 문의\n[TEST]\u0007 답장', quote: '딸기 케이크 1호 1개, 토퍼 포함 43,000원', from: 'book' }),
    '[솔리오 맞춤 설정 상담]\n맡길 주문 업무: 카톡 문의 [TEST] 답장\n함께 보낸 견적: 딸기 케이크 1호 1개, 토퍼 포함 43,000원\n들어온 곳: book · 화면 언어 한국어');
  assert.match(bodyOf({ email: EMAIL, again: true, before: 'old@mock.demo' }), /\n다시 신청: 앞서 old@mock\.demo로 보낸 신청을 고쳐 다시 보냄$/);
  assert.match(bodyOf({ email: EMAIL, again: true, before: EMAIL.toUpperCase() }), /\n다시 신청: 앞서 같은 이메일로 보낸 신청을 고쳐 다시 보냄$/);
  assert.equal([...bodyOf({ memo: '가'.repeat(500) }).split('\n')[1]].length, '맡길 주문 업무: '.length + 200);
  assert.deepEqual(['?from=book', '?from=Home-Page', '?from=a b', '?from=<x>', ''].map(fromKey), ['book', 'home-page', 'solio', 'solio', 'solio']);
});

test('동의한 신청만 한 번 보내고, 끊기거나 오래 걸리면 보내지 못했다고 알린다', async () => {
  const calls = [];
  const send = async (url, o) => { calls.push([url, o.method, o.mode, Object.fromEntries(o.body)]); };
  assert.equal(await ask({ email: EMAIL }, { send }), false);
  assert.equal(calls.length, 0, '동의하지 않으면 보내지 않는다');
  assert.equal(await ask({ email: ` ${EMAIL} `, agree: true, memo: '주문 정리' }, { send }), true);
  assert.deepEqual(calls, [[FORM.action, 'POST', 'no-cors', { emailAddress: EMAIL, 'entry.1425474537': 'SHIFT · AI 업무 자동화', 'entry.1372278933': '[솔리오 맞춤 설정 상담]\n맡길 주문 업무: 주문 정리\n들어온 곳: solio · 화면 언어 한국어', 'entry.1000387687': FORM.consentValue }]]);
  assert.equal(await ask({ email: EMAIL, agree: true }, { send: async () => { throw new TypeError('끊김'); } }), false);
  const slow = (url, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(o.signal.reason)));
  assert.equal(await ask({ email: EMAIL, agree: true }, { send: slow, wait: 5 }), false);
});

test('받는 쪽은 AI 업무 자동화 문의로 담고, 답장 초안에는 이 화면이 적은 사실만 준다', () => {
  const sent = Object.fromEntries(payloadOf({ email: EMAIL, memo: '카톡으로 오는 주문 정리', agree: true }));
  const input = { type: sent[FORM.type], message: sent[FORM.body], email: EMAIL };
  const classification = classifyWebsiteInquiry(input);
  assert.deepEqual([classification.category, !!classification.reviewNeeded], ['shift-automation', false]);
  const row = { ...input, id: 'a', revision: 1, status: 'new', consent: true, createdAt: '2026-12-23T03:00:00.000Z', classification };
  const groups = 묶기([row]);
  assert.equal(groups.length, 1);
  assert.deepEqual(맞은화면들(groups[0]), ['솔리오 유료 맞춤 설정 상담(synk.im/shift/solio/)']);
  const said = JSON.stringify(맥락만들기(groups[0], { now: Date.parse('2026-12-23T04:00:00Z') }));
  for (const fact of ['49만 원', 'Windows PC 1대', '결제 없이 상담만']) assert.ok(said.includes(fact), fact);
  assert.ok(!said.includes(EMAIL), '맥락에 이메일을 싣지 않는다');
});
