// node --test tests/솔리오상담접수.test.mjs
// 솔리오 맞춤 설정 상담(experiences/synk-home-v2/public/shift/solio/ask.mjs)이 보내는 글을 받는 쪽(문의 접수, 문의 답장)이 같은 말로 읽는지 본다. 실제 접수함에는 보내지 않는다.
// 받는 쪽은 회사 내부 도구라, 이 시험을 손님 화면 폴더(experiences)에 두면 손님 코드와 회사 코드 분리 검사에 걸린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FORM, payloadOf } from '../experiences/synk-home-v2/public/shift/solio/ask.mjs';
import { classifyWebsiteInquiry } from '../docs/마케팅/온라인마케팅지도/engagement/company/website-inquiry-service.mjs';
import { 묶기, 맥락만들기, 맞은화면들 } from '../tools/문의답장/핵심.mjs';

const EMAIL = 'nobody@mock.demo';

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
