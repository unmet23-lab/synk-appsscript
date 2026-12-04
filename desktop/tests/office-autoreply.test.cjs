'use strict';
// 「자동 답장」(무료 1, 12-04) 본체: 채널 셋, 공식 동의 없는 자동 발송 차단, 말투별 초안, 금지 주제 경고, 초안 대기열.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {fixture, YUHO, OTHER} = require('./fixtures/office-next3.cjs');
const {features, attached} = require('../src/office-features.cjs');
const A = require('../src/office-feature-autoreply.cjs');

const create = async (o, inquiry, channelId = 'mail') => { const r = await o.act('autoreply', 'draft-create', {channelId, inquiry}); assert.equal(r.ok, true, JSON.stringify(r)); return r.draft; };

test('자동 답장: 무료 기능으로 등록되고 이름에 맞는 부서에만 붙는다', () => {
  assert.deepEqual([features().autoreply.name, features().autoreply.tier], ['자동 답장', 'free']);
  for (const name of ['고객지원부', 'CS팀', 'cs', '마케팅부', '영업부', '운영부']) assert.ok(attached({id: 'x001', name}).some(f => f.id === 'autoreply'), name);
  for (const name of ['회계부', '개발부', '기획부']) assert.ok(!attached({id: 'x001', name}).some(f => f.id === 'autoreply'), name);
});

test('채널 셋: 처음에는 모두 꺼진 초안 대기이고, 켜도 초안 대기다', async t => {
  const o = fixture(t);
  let s = await o.snap('autoreply');
  assert.deepEqual(s.channels.map(c => [c.id, c.enabled, c.mode, c.officialConsent]), [['mail', false, 'draft_only', false], ['businessMessage', false, 'draft_only', false], ['snsComment', false, 'draft_only', false]]);
  for (const c of s.channels) assert.match(c.consentNote, /공식 발송 연결 전에는 초안만 준비합니다/);
  assert.match(s.channels[1].consentNote, /카카오톡 개인 대화/);
  assert.match(s.channels[2].consentNote, /틱톡/);
  assert.equal((await o.act('autoreply', 'channel-update', {channelId: 'mail', enabled: true})).ok, true);
  s = await o.snap('autoreply');
  assert.deepEqual([s.channels[0].enabled, s.channels[0].mode], [true, 'draft_only']);
  for (const bad of [{channelId: 'kakao', enabled: true}, {channelId: 'mail'}, {channelId: 'mail', enabled: 1}, {channelId: 'mail', mode: 'send'}, {channelId: 'mail', officialConsent: true}, {channelId: 'mail', enabled: true, officialConsent: true}, {channelId: '__proto__', enabled: true}])
    assert.equal((await o.act('autoreply', 'channel-update', bad)).code, 'VALUE', JSON.stringify(bad));
});

test('안전: 공식 동의가 없으면 auto_send를 CONSENT_REQUIRED로 막고, 저장본을 고쳐도 초안 대기로 되돌린다', async t => {
  const o = fixture(t);
  for (const channelId of ['mail', 'businessMessage', 'snsComment']) assert.deepEqual(await o.act('autoreply', 'channel-update', {channelId, enabled: true, mode: 'auto_send'}), {ok: false, code: 'CONSENT_REQUIRED'});
  assert.ok((await o.snap('autoreply')).channels.every(c => !c.enabled && c.mode === 'draft_only'), '거절한 변경은 하나도 남지 않는다');
  await o.act('autoreply', 'channel-update', {channelId: 'mail', enabled: true});
  const file = path.join(o.dir('autoreply'), 'list.json'), v = JSON.parse(fs.readFileSync(file, 'utf8'));
  v.channels.mail.mode = 'auto_send'; fs.writeFileSync(file, JSON.stringify(v));
  assert.equal((await o.snap('autoreply')).channels[0].mode, 'draft_only');
  // 이 기능에는 밖으로 보내는 코드가 없다
  const src = fs.readFileSync(path.join(__dirname, '../src/office-feature-autoreply.cjs'), 'utf8');
  assert.ok(!/fetch\(|require\('node:https?'\)|nodemailer|submitTask|submitFeature|sendMail|'sent'/.test(src));
});

test('설정: 말투, 주기, 조용한 시간, 서명, 금지 주제를 저장하고 틀린 값은 거절한다', async t => {
  const o = fixture(t);
  const r = await o.act('autoreply', 'config-save', {tone: 'friendly', cadenceMinutes: 60, quietHours: {enabled: true, startHour: 22, endHour: 7}, signature: '배움터\n드림', forbiddenTopics: ['환불', ' 환불 ', '소송']});
  assert.deepEqual(r.config, {tone: 'friendly', cadenceMinutes: 60, quietHours: {enabled: true, startHour: 22, endHour: 7}, signature: '배움터\n드림', forbiddenTopics: ['환불', '소송']});
  for (const bad of [{}, {tone: 'rude'}, {cadenceMinutes: 1}, {quietHours: {enabled: true, startHour: 24, endHour: 1}}, {quietHours: {enabled: true, startHour: 1, endHour: 2, x: 1}}, {signature: 'x'.repeat(201)}, {forbiddenTopics: ['']}, {forbiddenTopics: Array(21).fill('a')}, {officialConsent: true}])
    assert.equal((await o.act('autoreply', 'config-save', bad)).code, 'VALUE', JSON.stringify(bad));
  assert.equal((await o.snap('autoreply')).config.tone, 'friendly');
});

test('초안: 말투 셋이 서로 다르고, 서명과 사업계획서, 브랜드 이름이 들어가며, 모르는 사실은 자리표시다', async t => {
  const o = fixture(t); o.plan();
  const b = await o.act('branding', 'generate', {});
  await o.act('branding', 'select', {readId: b.readId, optionId: 'a'});
  await o.act('branding', 'customize', {name: '배움터'});
  await o.act('autoreply', 'config-save', {signature: '배움터 드림'});
  const out = {};
  for (const tone of ['polite', 'friendly', 'concise']) { await o.act('autoreply', 'config-save', {tone}); out[tone] = await create(o, '주말 가격이 얼마인가요? 어디에 있나요?'); }
  assert.equal(new Set(Object.values(out).map(d => d.reply)).size, 3);
  for (const d of Object.values(out)) {
    assert.match(d.reply, /배움터/);
    assert.match(d.reply, /「\(가격을 알려 주세요\)」/);
    assert.match(d.reply, /「\(주소를 알려 주세요\)」/);
    assert.ok(d.reply.endsWith('배움터 드림'));
    assert.ok(!/\d/.test(d.reply), '지어낸 숫자가 없다');
    assert.deepEqual([d.blanks, d.status, d.needsHuman, d.delivery], [2, 'pending', false, null]);
  }
  assert.match(out.polite.reply, /배움터입니다[\s\S]*온라인 강의입니다/);
  assert.match(out.friendly.reply, /배움터예요[\s\S]*가격이 궁금하셨군요[\s\S]*온라인 강의예요/);
  assert.match((await create(o, '안녕하세요')).reply, /「\(답변 내용을 알려 주세요\)」/);
});

test('금지 주제: 문의나 고친 글, 서명에 있으면 사람이 보게 하고, 설정이 바뀌면 기다리는 초안도 다시 본다', async t => {
  const o = fixture(t);
  await o.act('autoreply', 'config-save', {forbiddenTopics: ['환불 규정', 'Lawsuit']});
  const d = await create(o, '환불규정이 어떻게 되나요? 가격도요');
  assert.deepEqual([d.needsHuman, d.topics], [true, ['환불 규정']]);
  assert.match(d.reply, /담당자가 직접 확인/);
  assert.ok(!d.reply.includes('가격'), '금지 주제가 섞인 문의에는 다른 답도 하지 않는다');
  assert.equal((await create(o, 'LAWSUIT 관련')).needsHuman, true);
  const ok = await create(o, '예약 문의입니다');
  assert.equal(ok.needsHuman, false);
  assert.equal((await o.act('autoreply', 'draft-edit', {draftId: ok.id, reply: '환불 규정은 이렇습니다'})).draft.needsHuman, true);
  await o.act('autoreply', 'draft-edit', {draftId: ok.id, reply: '예약은 이렇게 합니다'});
  await o.act('autoreply', 'config-save', {forbiddenTopics: ['예약']});
  assert.deepEqual((await o.snap('autoreply')).drafts.find(x => x.id === ok.id).topics, ['예약']);
});

test('대기열: 승인해도 보내지 않고 복사 준비까지이며, 고치면 다시 확인을 받는다. 제외와 지우기', async t => {
  const o = fixture(t), d = await create(o, '문의합니다', 'businessMessage');
  let r = await o.act('autoreply', 'draft-status', {draftId: d.id, status: 'approved'});
  assert.deepEqual([r.draft.status, r.draft.delivery, r.draft.deliveryLabel], ['approved', 'copy_ready', '복사해서 보내기 준비됨']);
  assert.ok(!JSON.stringify(await o.snap('autoreply')).includes('"sent"'));
  r = await o.act('autoreply', 'draft-edit', {draftId: d.id, reply: '고친 글'});
  assert.deepEqual([r.draft.status, r.draft.delivery], ['pending', null]);
  assert.equal((await o.act('autoreply', 'draft-status', {draftId: d.id, status: 'dismissed'})).draft.status, 'dismissed');
  for (const bad of [['draft-status', {draftId: d.id, status: 'sent'}], ['draft-status', {draftId: '../x', status: 'approved'}], ['draft-edit', {draftId: d.id, reply: ' '}], ['draft-delete', {draftId: d.id, all: true}], ['draft-create', {channelId: 'mail', inquiry: ''}], ['draft-create', {channelId: 'mail', inquiry: 'x'.repeat(2001)}], ['send', {draftId: d.id}]])
    assert.equal((await o.act('autoreply', bad[0], bad[1])).code, 'VALUE', JSON.stringify(bad));
  assert.equal((await o.act('autoreply', 'draft-delete', {draftId: d.id})).ok, true);
  assert.equal((await o.act('autoreply', 'draft-delete', {draftId: d.id})).code, 'NOT_FOUND');
  // 서른 개까지. 기다리는 초안은 저절로 지우지 않고, 처리한 초안만 오래된 것부터 비운다
  const ids = [];
  for (let i = 0; i < 30; i += 1) ids.push((await create(o, '문의 ' + i)).id);
  assert.equal((await o.act('autoreply', 'draft-create', {channelId: 'mail', inquiry: '하나 더'})).code, 'DRAFTS_FULL');
  await o.act('autoreply', 'draft-status', {draftId: ids[5], status: 'dismissed'});
  await create(o, '하나 더');
  const left = (await o.snap('autoreply')).drafts.map(x => x.id);
  assert.ok(left.length === 30 && !left.includes(ids[5]) && left.includes(ids[0]));
});

test('계정: 로그인이 바뀌면 쓰지 않고, 다른 회원은 초안을 보지 못하며, 깨진 설정은 설정 저장으로만 새로 시작한다', async t => {
  const o = fixture(t);
  await create(o, '비밀 문의');
  o.as(OTHER);
  assert.equal((await o.act('autoreply', 'draft-create', {channelId: 'mail', inquiry: '늦은 저장'})).code, 'NOT_ALLOWED');
  assert.deepEqual((await o.snap('autoreply', 'mkt001', OTHER)).drafts, []);
  o.as(YUHO);
  let flip = false;
  const p = fixture(t, {io: {...fs.promises, open: async (...a) => { const h = await fs.promises.open(...a); if (flip) p.as(OTHER); return h; }}});
  flip = true;
  assert.equal((await p.act('autoreply', 'config-save', {tone: 'concise'})).code, 'AUTH_CHANGED');
  assert.deepEqual(p.files(), []);
  const file = path.join(o.dir('autoreply'), 'list.json');
  fs.writeFileSync(file, '{broken');
  assert.equal((await o.snap('autoreply')).broken, true);
  assert.equal((await o.act('autoreply', 'draft-create', {channelId: 'mail', inquiry: 'x'})).code, 'BROKEN');
  assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
  assert.equal((await o.act('autoreply', 'config-save', {tone: 'concise'})).ok, true);
  assert.equal((await o.snap('autoreply')).broken, false);
  assert.equal(A.LIMIT.drafts, 30);
});

/* ── GPT 6.2 1차 검수 지적(12-04) ── */
test('안전: 저장 파일에 동의를 직접 적어도 확인되지 않은 채널은 초안 대기다', async t => {
  const o = fixture(t);
  await o.act('autoreply', 'channel-update', {channelId: 'mail', enabled: true});
  const file = path.join(o.dir('autoreply'), 'list.json'), v = JSON.parse(fs.readFileSync(file, 'utf8'));
  const forge = () => { for (const c of Object.values(v.channels)) Object.assign(c, {officialConsent: true, mode: 'auto_send', consentNote: '꾸민 글', connectedLabel: '꾸민 연결'}); fs.writeFileSync(file, JSON.stringify(v)); };
  forge();
  for (const c of (await o.snap('autoreply')).channels) assert.deepEqual([c.officialConsent, c.mode, c.connectedLabel, c.consentNote], [false, 'draft_only', '', A.CONSENT_NOTE[c.id]]);
  assert.equal((await o.act('autoreply', 'channel-update', {channelId: 'mail', mode: 'auto_send'})).code, 'CONSENT_REQUIRED');
  const r = await o.act('autoreply', 'channel-update', {channelId: 'mail', enabled: true});
  assert.deepEqual([r.channel.officialConsent, r.channel.mode, r.channel.consentNote], [false, 'draft_only', A.CONSENT_NOTE.mail]);
  // 호스트가 확인해 준 채널만 동의를 인정한다
  forge();
  const s = await A.snapshot({store: o.store, member: YUHO.synk_user_id, dept: {id: 'mkt001'}, io: fs.promises, verifiedConsent: k => k === 'mail'});
  assert.deepEqual(s.channels.map(c => c.mode), ['auto_send', 'draft_only', 'draft_only']);
});

test('금지 주제: 안 보이는 이음 글자로 피하거나 빈 주제를 넣지 못한다', async t => {
  const o = fixture(t);
  assert.equal((await o.act('autoreply', 'config-save', {forbiddenTopics: ['\u200d']})).code, 'VALUE');
  await o.act('autoreply', 'config-save', {forbiddenTopics: ['환불'], signature: '서명 👩‍💻'});
  const d = await create(o, '환\u200d불 되나요');
  assert.equal(d.needsHuman, true);
  assert.ok(d.reply.endsWith('서명 👩‍💻'));
});
