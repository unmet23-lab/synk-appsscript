// node --test experiences/synk-home-v2/solio-ask.test.mjs
// 솔리오 맞춤 설정 상담(public/shift/solio/ask.mjs)이 무엇을 언제 보내는지 본다. 실제 접수함에는 보내지 않는다.
// 받는 쪽(문의 접수, 문의 답장)과 같은 말을 쓰는지는 tests/솔리오상담접수.test.mjs가 본다. 회사 내부 도구를 부르는 시험은 손님 화면 폴더에 두지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FORM, MIN_FILL_MS, ask, bodyOf, check, fromKey, snsFrom, validEmail } from './public/shift/solio/ask.mjs';
import { FORM as RESERVE } from '../path-reserve/copy.mjs';
import { validEmail as reserveEmail } from '../path-reserve/app.mjs';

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

test('SNS 계정 링크로 들어온 탭이면 그 계정을 함께 싣고, 하루가 지났거나 통계를 끈 브라우저면 싣지 않는다', () => {
  const now = 1e12, day = 86400000;
  const win = ({ v = 'p-lab-instagram', at = now - 1000, gpc, off, skip } = {}) => ({
    navigator: { globalPrivacyControl: gpc },
    localStorage: { getItem: (k) => (k === 'synk.count.off' && off ? '1' : null) },
    sessionStorage: { getItem: (k) => ({ 'synk.sns.source.1': v && JSON.stringify({ v, at }), 'synk.visit.skip': skip ? '1' : null })[k] ?? null },
  });
  assert.equal(snsFrom(win(), now), 'p-lab-instagram');
  for (const o of [{ at: now - day }, { at: now + 1 }, { at: '어제' }, { v: '' }, { v: '<x>' }, { gpc: true }, { off: true }, { skip: true }]) assert.equal(snsFrom(win(o), now), '', JSON.stringify(o));
  assert.equal(snsFrom({ get localStorage() { throw new Error('막힘'); } }, now), '');
  assert.equal(bodyOf({ email: EMAIL, from: 'home', sns: 'p-lab-instagram' }), '[솔리오 맞춤 설정 상담]\n들어온 곳: home · 화면 언어 한국어\n[SYNK SNS p-lab-instagram]');
  assert.equal(bodyOf({ email: EMAIL, sns: 'a]\n[TEST' }), bodyOf({ email: EMAIL }), '정한 꼴이 아니면 싣지 않는다');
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
