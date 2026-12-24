// node --test tests/솔리오상담접수.test.mjs
// 솔리오 맞춤 설정 상담(experiences/synk-home-v2/public/shift/solio/ask.mjs)이 보내는 글을 받는 쪽(문의 접수, 문의 답장)이 같은 말로 읽는지 본다. 실제 접수함에는 보내지 않는다.
// 받는 쪽은 회사 내부 도구라, 이 시험을 손님 화면 폴더(experiences)에 두면 손님 코드와 회사 코드 분리 검사에 걸린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { FORM, payloadOf, snsFrom } from '../experiences/synk-home-v2/public/shift/solio/ask.mjs';
import { classifyWebsiteInquiry } from '../docs/마케팅/온라인마케팅지도/engagement/company/website-inquiry-service.mjs';
import { 묶기, 맥락만들기, 맞은화면들 } from '../tools/문의답장/핵심.mjs';

const EMAIL = 'nobody@mock.demo', require = createRequire(import.meta.url);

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
  for (const fact of ['49만 원', 'Windows PC 1대', '상담을 신청할 때는 결제하지 않는다', '상담 신청은 2027년 1월 4일 월요일부터 받는다']) assert.ok(said.includes(fact), fact);
  assert.ok(!said.includes(EMAIL), '맥락에 이메일을 싣지 않는다');
});

test('SNS 프로필 링크로 홈에 들어와 신청한 상담은 그 계정의 문의로 센다', () => {
  const { source } = require('../tools/SNS전환/관측.cjs'), { aggregate, day } = require('../tools/SNS전환/성과.cjs');
  const key = 'lab-instagram', tag = `p-${key}`, at = Date.parse('2026-12-23T03:00:00Z'), kept = new Map();
  const sessionStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  const win = { sessionStorage, localStorage: { getItem: () => null }, location: { href: `https://synk.im/?from=${tag}` } };
  assert.equal(source(win, [tag], 'land', at), tag, '홈의 방문 기록이 남긴다');
  const message = payloadOf({ email: EMAIL, agree: true, from: 'home', sns: snsFrom(win, at + 1000) }).get(FORM.body);
  const count = (m) => aggregate({ start: at - day, end: at + day, tags: new Map([[tag, [key, 'profile']]]), groups: { [key]: '주력' }, placements: [{ key, profileStart: at - day, profile: 1 }], raw: [], orders: [], items: [{ id: 'a', message: m, createdAt: new Date(at + 1000).toISOString() }] });
  assert.equal(count(message).rows[0].profile.received, 1);
  const bare = count(payloadOf({ email: EMAIL, agree: true, from: 'home' }).get(FORM.body));
  assert.deepEqual([bare.rows[0].profile.received, bare.excluded.unknownForms], [0, 1], '표시가 없으면 어느 계정에도 세지 않는다');
});
