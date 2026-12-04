// 브랜딩 · 홈페이지 제작 · 자동 답장 방(12-04): 모델, 컨트롤러, 작은 DOM에 그린 화면, 사무실 방 통합, preload 인자 검증.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
import * as BM from '../renderer/office-branding-model.mjs';
import * as HM from '../renderer/office-homepage-model.mjs';
import * as AM from '../renderer/office-autoreply-model.mjs';
import { oneLine, manyLines } from '../renderer/office-feature-room-core.mjs';
import { createBrandingRoom } from '../renderer/office-branding-room.mjs';
import { createHomepageRoom } from '../renderer/office-homepage-room.mjs';
import { createAutoreplyRoom } from '../renderer/office-autoreply-room.mjs';
import { createBrandingView } from '../renderer/office-branding-view.mjs';
import { createHomepageView } from '../renderer/office-homepage-view.mjs';
import { createAutoreplyView } from '../renderer/office-autoreply-view.mjs';
import { createOfficeRoom, officeRoom } from '../renderer/office-room.mjs';
import { createFeatureTourGate } from '../renderer/solio-feature-tour.mjs';

const require = createRequire(import.meta.url);
const { features } = require('../src/office-features.cjs');
const { planDraft } = require('../src/office-feature-branding.cjs');
const { buildHomepageHtml } = require('../src/office-feature-homepage.cjs');
const read = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');
const flush = async () => { for (let i = 0; i < 4; i += 1) await new Promise(r => setTimeout(r, 0)); };

const EVIL = '<img src=x onerror=alert(1)><script>alert(2)</script>';
const RID = '20261204T030000Z-7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d0001', RID2 = RID.replace('T03', 'T04');
const DID = '11111111-2222-4333-8444-555555555555', DID2 = DID.replace(/^1/, '2');
const OPTIONS = planDraft({ name: '', work: '온라인 강의', target: '직장인', strength: '맞춤 코칭', toneHint: '' });
const guideOf = (o, patch = {}) => ({ at: 1, readId: RID, optionId: o.id, name: '배움터', slogan: o.slogans[0], palette: o.palette, ...patch });
const BRAND = (patch = {}) => ({ ok: true, broken: false, about: { name: '', work: '', target: '', strength: '', toneHint: '' }, effective: { name: '', work: '온라인 강의', target: '직장인', strength: '', toneHint: '' }, briefReady: true, plan: { ready: true },
  read: { id: RID, at: 1, options: OPTIONS }, selected: null, guide: null, running: false, ...patch });
const FACTS = { brandName: '배움터', tagline: '퇴근 뒤의 공부', summary: '강의', offerItems: ['온라인 강의'], hours: '', address: '', contactLink: 'https://a.example/', contactLabel: '' };
const HOME = (patch = {}, facts = FACTS) => ({ ok: true, broken: false, facts: { ...FACTS, tagline: '', offerItems: [], summary: '', contactLink: '' }, effective: facts, missing: [{ key: 'hours', label: '영업시간' }, { key: 'address', label: '주소' }], useBrandGuide: true,
  brand: { name: '배움터', palette: OPTIONS[0].palette, fonts: OPTIONS[0].fonts }, selected: 'a',
  read: { id: RID, at: 1, options: [['a', 'editorial', '조용한 에디토리얼'], ['b', 'product', '선명한 프로덕트']].map(([id, variant, label]) => ({ id, variant, label, copy: { headline: '', intro: '', action: '' }, html: buildHomepageHtml(facts, null, variant), ok: true, missingFields: ['hours', 'address'] })) }, ...patch });
const DRAFT = (patch = {}) => ({ id: DID, channelId: 'mail', at: 1, inquiry: '주말에도 하나요?', reply: '안녕하세요.\n「(영업시간을 알려 주세요)」', status: 'pending', needsHuman: false, topics: [], blanks: 1, ...patch });
const REPLY = (patch = {}) => ({ ok: true, broken: false, config: { tone: 'polite', cadenceMinutes: 0, quietHours: { enabled: false, startHour: 21, endHour: 8 }, signature: '', forbiddenTopics: [] },
  channels: ['mail', 'businessMessage', 'snsComment'].map(id => ({ id, enabled: id === 'mail', mode: 'draft_only', officialConsent: false, consentNote: '공식 발송 연결 전에는 초안만 준비합니다.', connectedLabel: '' })), drafts: [], ...patch });

const KINDS = { branding: [createBrandingRoom, createBrandingView, BRAND], homepage: [createHomepageRoom, createHomepageView, HOME], autoreply: [createAutoreplyRoom, createAutoreplyView, REPLY] };
function mount(kind, first, answers = {}, extra = {}) {
  const calls = [], [makeRoom, makeView] = KINDS[kind];
  let snap = first;
  const api = { featureSnapshot: async (f, d) => { calls.push(['snap', f, d]); return snap; }, featureAction: async (f, d, action, args) => { assert.equal(f, kind); calls.push([action, args]); const a = answers[action]; return typeof a === 'function' ? a(args) : a ?? { ok: true }; } };
  const timers = [];
  const { document, window } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const room = makeRoom({ api, changed: () => {}, setTimer: fn => { timers.push(fn); return timers.length; }, clearTimer: () => {}, ...extra });
  let last = Promise.resolve();
  const view = makeView(host, p => { last = room.handle(p); }, document);
  const h = { room, host, view, calls, timers, window, set: s => { snap = s; }, draw: task => view.render(room.scene(task || null, { deptName: '마케팅부' })), $: s => host.querySelector(s), $$: s => host.querySelectorAll(s),
    field: k => host.querySelector(`[data-fx-f="${k}"]`), acts: () => calls.filter(c => c[0] !== 'snap'),
    async open() { room.open('mkt001'); await flush(); h.draw(); return h; },
    async press(act, arg) { const b = host.querySelectorAll(`[data-fx-act="${act}"]`).find(x => arg === undefined || x.dataset.fxArg === arg); assert.ok(b, act); b.click(); await last; await flush(); h.draw(); } };
  return h;
}
const pills = h => h.$$('.oss-pill').map(b => b.textContent);

/* ── 공통 ── */
test('모델: 붙는 부서가 본체와 같다', () => {
  for (const name of ['디자인부', '브랜드실', '마케팅부', '기획부', '개발부', '웹팀', '홈페이지팀', '고객지원부', 'CS팀', '영업부', '운영부', '회계부', '']) {
    const d = { id: 'x001', name };
    assert.deepEqual([BM.attachesBranding(d), HM.attachesHomepage(d), AM.attachesAutoreply(d)], ['branding', 'homepage', 'autoreply'].map(k => features()[k].attach(d)), name);
  }
});

test('공통: 로그인이나 권한이 거절되면 앞 결과를 바로 비우고, 잠깐의 실패는 앞 화면을 두며, 닫은 뒤 늦은 답은 버린다', async () => {
  for (const [kind, [, , snap]] of Object.entries(KINDS)) {
    for (const code of ['NOT_ALLOWED', 'AUTH_CHANGED', 'SIGN_IN_REQUIRED', 'FORBIDDEN']) {
      const h = await mount(kind, snap()).open();
      h.set({ ok: false, code }); await h.room.reload(); h.draw();
      const sc = h.room.scene(null);
      assert.deepEqual([sc.stage, sc.option, sc.preview, sc.drafts], ['error', undefined, undefined, undefined], kind + code);
      assert.equal(h.$$('.oss-pill').length, 0);
      assert.equal(h.$('iframe'), null);
    }
    const h = await mount(kind, snap()).open();
    h.set({ ok: false }); await h.room.reload();
    assert.equal(h.room.scene(null).stage, 'list', kind);
    h.set(snap());
    const late = h.room.reload(); h.room.close(); await late;
    assert.equal(h.room.departmentId, null);
    assert.equal(h.room.scene(null).stage, 'loading');
  }
});

test('공통: 동작이 로그인 바뀜으로 거절돼도 앞 결과를 바로 비운다', async () => {
  for (const [kind, snap, act, action] of [['branding', BRAND(), 'br-select', 'select'], ['homepage', HOME(), 'hp-export', 'export-html'], ['autoreply', REPLY({ drafts: [DRAFT()] }), 'ar-dismiss', 'draft-status']]) {
    const h = await mount(kind, snap, { [action]: { ok: false, code: 'AUTH_CHANGED' } }).open();
    await h.press(act);
    assert.equal(h.room.scene(null).stage, 'error', kind);
    assert.ok(!h.acts().slice(1).length);
  }
});

test('겉모습: 꽉 찬 흰 단추는 화면마다 하나, 가운뎃점과 줄표와 개발자 말이 없다', async () => {
  const states = [['branding', BRAND()], ['branding', BRAND({ selected: { readId: RID, optionId: 'a', at: 1 }, guide: guideOf(OPTIONS[0]) })], ['branding', BRAND({ read: null })], ['branding', BRAND({ read: null, briefReady: false })], ['branding', BRAND({ running: true })], ['branding', BRAND({ broken: true, read: null })],
    ['homepage', HOME()], ['homepage', HOME({ read: null, selected: null })], ['homepage', HOME({ broken: true })], ['homepage', HOME({ brand: null })], ['autoreply', REPLY()], ['autoreply', REPLY({ drafts: [DRAFT(), DRAFT({ id: DID2, status: 'approved' })] })], ['autoreply', REPLY({ drafts: [DRAFT({ status: 'approved' })] })], ['autoreply', REPLY({ broken: true })]];
  const seen = [];
  for (const [kind, snap] of states) {
    const h = await mount(kind, snap).open(), act = { branding: 'br-settings', homepage: 'hp-settings', autoreply: 'ar-settings' }[kind];
    const look = () => { assert.ok(h.$$('.oss-pill').length <= 1, kind + ' ' + pills(h)); seen.push(h.host.textContent, ...h.$$('[aria-label]').map(n => n.getAttribute('aria-label')), ...h.$$('[placeholder]').map(n => n.getAttribute('placeholder'))); };
    look();
    if (h.$(`[data-fx-act="${act}"]`)) { await h.press(act); look(); }
    assert.deepEqual(h.window.__errors, []);
  }
  for (const say of [BM.brandingCodeSay, HM.homepageCodeSay, AM.autoreplyCodeSay]) for (const c of ['VALUE', 'BUSY', 'HEX', 'CONTACT', 'CONSENT_REQUIRED', 'DRAFTS_FULL', 'NOT_SELECTED', 'BROKEN', 'STORAGE', 'toString']) seen.push(say(c));
  for (const text of seen) for (const bad of ['·', '—', '–', 'JSON', '프롬프트', '토큰', '노드', '파서', '[object', 'undefined', 'null']) assert.ok(!String(text).includes(bad), bad + ': ' + text);
  for (const n of ['branding', 'homepage', 'autoreply']) {
    for (const f of ['view', 'room', 'model']) assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(read(`../renderer/office-${n}-${f}.mjs`)), n + f);
    const css = read(`../renderer/office-${n}.css`);
    assert.ok(!/background:\s*(?:#fff|white|var\(--paper\))/i.test(css), n);
  }
});

/* ── 브랜딩 ── */
test('브랜딩: 시안을 고르고 색을 바꿔 확정하면 한 번에 보내고, 홈페이지로 넘기는 단추가 선다', async () => {
  const h = mount('branding', BRAND(), { select: () => { h.set(BRAND({ selected: { readId: RID, optionId: 'b', at: 2 }, guide: guideOf(OPTIONS[1]) })); return { ok: true }; }, customize: () => ({ ok: true }) });
  await h.open();
  assert.deepEqual(pills(h), ['이 시안으로 확정하기']);
  assert.equal(h.$$('.br-swatch').length, 4);
  await h.press('br-tab', 'b');
  assert.deepEqual(h.$$('.br-hex').map(n => n.value), OPTIONS[1].palette.map(p => p.hex));
  h.field('br-hex-2').value = '0a5c4f'; h.field('br-slogan').value = '퇴근 뒤의\n공부';
  await h.press('br-select');
  assert.deepEqual(h.acts().map(c => c[0]), ['select']);
  const sent = h.acts()[0][1];
  assert.deepEqual([sent.readId, sent.optionId, sent.palette[2], sent.slogan], [RID, 'b', '#0A5C4F', '퇴근 뒤의 공부']);
  assert.deepEqual(pills(h), ['홈페이지 제작에 넘기기']);
  await h.press('br-export', 'md');
  assert.deepEqual(h.acts().at(-1), ['export-guide', { format: 'md' }]);
});

test('브랜딩: 틀린 색 값은 보내지 않고, 색 고르기와 색 값 칸이 서로 따라간다', async () => {
  const h = await mount('branding', BRAND()).open();
  const text = h.$$('.br-hex')[0], pick = h.$$('.br-color')[0];
  const fire = n => n.dispatchEvent(new h.window.Event('input', { bubbles: true }));
  text.value = '#12'; fire(text);
  assert.equal(text.getAttribute('aria-invalid'), 'true');
  await h.press('br-select');
  assert.deepEqual(h.acts(), []);
  assert.match(h.room.scene(null).live, /색 값/);
  const p2 = h.$$('.br-color')[0], t2 = h.$$('.br-hex')[0];
  p2.value = '#abcdef'; fire(p2);
  assert.equal(t2.value, '#ABCDEF');
  assert.equal(h.$$('.br-swatch')[0].style.getPropertyValue('--br-c'), '#ABCDEF');
  assert.ok(pick);
});

test('브랜딩: 손대지 않은 사업계획서 글은 손님 글로 굳히지 않고, 다시 제안받기는 AI에게 맡기며 도는 동안 다시 읽는다', async () => {
  const h = await mount('branding', BRAND(), { generate: { ok: true, queued: true } }).open();
  await h.press('br-settings');
  assert.equal(h.field('br-about-work').value, '온라인 강의');
  h.field('br-about-target').value = '취업 준비생';
  await h.press('br-about-save');
  assert.deepEqual([h.acts()[0][1].work, h.acts()[0][1].target], ['', '취업 준비생']);
  await h.press('br-again');
  assert.deepEqual(h.acts().at(-1), ['generate', { mode: 'ai' }]);
  assert.match(h.room.scene(null).live, /AI에게/);
  h.draw({ status: 'running' });
  assert.ok(h.$('.fx-breath'));
  assert.ok(h.timers.length >= 1);
  // 새 시안이 오면 보던 탭을 첫째로 되돌린다
  h.set(BRAND({ read: { id: RID2, at: 2, options: OPTIONS } })); await h.room.reload();
  assert.equal(h.room.scene(null).tab, 'a');
});

/* ── 홈페이지 ── */
test('홈페이지: 미리보기는 sandbox가 빈 iframe의 srcdoc뿐이고, 안에 누를 주소가 없다', async () => {
  const h = await mount('homepage', HOME()).open();
  const frames = h.$$('iframe');
  assert.equal(frames.length, 1);
  assert.equal(frames[0].getAttribute('sandbox'), '');
  assert.equal(frames[0].hasAttribute('src'), false);
  assert.equal(frames[0].hasAttribute('allow'), false);
  const doc = frames[0].getAttribute('srcdoc');
  assert.match(doc, /^<!doctype html>/);
  assert.ok(!/href=|<script/i.test(doc));
  assert.ok(HOME().read.options[0].html.includes('href="https://a.example/"'), '저장하는 파일에는 연락 주소가 있다');
  assert.deepEqual(pills(h), ['index.html 파일로 저장']);
  assert.deepEqual(h.$$('.hp-missing li').map(n => n.textContent), ['영업시간', '주소']);
  assert.match(h.$('.oss-say').textContent, /2가지 남았습니다/);
  // sandbox를 여는 코드가 없다
  assert.ok(!/allow-/.test(read('../renderer/office-homepage-view.mjs')));
});

test('홈페이지: 초안 · 폭을 바꾸고 문구를 다듬으며, 실패하면 앞 초안으로 돌아간다', async () => {
  const h = mount('homepage', HOME(), { select: () => { h.set(HOME({ selected: 'b' })); return { ok: true }; } });
  await h.open();
  await h.press('hp-width', 'mobile');
  assert.ok(h.$('.hp-stage.hp-mobile'));
  await h.press('hp-tab', 'b');
  assert.deepEqual(h.acts()[0], ['select', { readId: RID, optionId: 'b' }]);
  assert.equal(h.room.scene(null).tab, 'b');
  h.field('hp-copy-headline').value = '새 제목';
  await h.press('hp-refine');
  assert.deepEqual(h.acts().at(-1), ['refine', { readId: RID, optionId: 'b', headline: '새 제목' }]);
  const bad = await mount('homepage', HOME(), { select: { ok: false, code: 'NOT_FOUND' } }).open();
  await bad.press('hp-tab', 'b');
  assert.equal(bad.room.scene(null).tab, 'a');
});

test('홈페이지: 사업 정보 저장은 상품을 줄마다 나누고, 연락처를 링크 꼴로 옮기며, 이어받은 글은 굳히지 않는다', async () => {
  const h = await mount('homepage', HOME()).open();
  await h.press('hp-settings', '');
  assert.equal(h.$('iframe'), null);
  h.field('hp-hours').value = '평일 저녁'; h.field('hp-contactLink').value = '02-000-0000'; h.field('hp-offerItems').value = '하나\n\n둘\n';
  await h.press('hp-facts-save');
  const args = h.acts()[0][1];
  assert.deepEqual([args.hours, args.contactLink, args.offerItems, args.tagline, args.useBrandGuide], ['평일 저녁', 'tel:02-000-0000', ['하나', '둘'], '', true]);
  assert.deepEqual([HM.contactLinkOf('a@b.co'), HM.contactLinkOf('javascript:1')], ['mailto:a@b.co', 'javascript:1']);
  assert.match(HM.homepageCodeSay('CONTACT'), /https:\/\//);
});

/* ── 자동 답장 ── */
test('자동 답장: 채널을 켜도 자동 발송을 보내지 않고, 화면은 초안 대기와 안전 모드를 알린다', async () => {
  const h = await mount('autoreply', REPLY()).open();
  const sw = h.$$('.ar-switch');
  assert.deepEqual(sw.map(b => [b.getAttribute('role'), b.getAttribute('aria-checked')]), [['switch', 'true'], ['switch', 'false'], ['switch', 'false']]);
  assert.deepEqual(h.$$('.ar-mode').map(n => n.textContent), ['초안 대기', '초안 대기', '초안 대기']);
  assert.match(h.$('.oss-say').textContent, /대신 보내지 않습니다/);
  await h.press('ar-channel', 'snsComment');
  assert.deepEqual(h.acts()[0], ['channel-update', { channelId: 'snsComment', enabled: true }]);
  assert.ok(!/auto_send/.test(read('../renderer/office-autoreply-room.mjs')));
  // 동의가 없으면 저장본이 무엇이라 해도 초안 대기로 보인다
  assert.equal(AM.replyChannels({ channels: [{ id: 'mail', mode: 'auto_send', officialConsent: false }] })[0].mode, '초안 대기');
  assert.match(AM.autoreplyCodeSay('CONSENT_REQUIRED'), /공식 발송 동의/);
});

test('자동 답장: 말투와 주기는 한 번에 바뀌고 실패하면 되돌아가며, 시험 문의로 초안을 만든다', async () => {
  const h = mount('autoreply', REPLY(), { 'draft-create': () => { h.set(REPLY({ drafts: [DRAFT()] })); return { ok: true, draft: DRAFT() }; }, 'config-save': { ok: false, code: 'STORAGE' } });
  await h.open();
  const p = h.room.handle({ act: 'ar-tone', arg: 'friendly' });
  assert.equal(h.room.scene(null).tone, 'friendly');
  await p;
  assert.equal(h.room.scene(null).tone, 'polite');
  await h.press('ar-cadence', '60');
  assert.deepEqual(h.acts().at(-1), ['config-save', { cadenceMinutes: 60 }]);
  assert.deepEqual(pills(h), ['초안 만들기']);
  await h.press('ar-test-channel', 'businessMessage');
  h.field('ar-inquiry').value = '  주말에도 하나요?\n둘째 줄 ';
  await h.press('ar-create');
  assert.deepEqual(h.acts().at(-1), ['draft-create', { channelId: 'businessMessage', inquiry: '주말에도 하나요?\n둘째 줄' }]);
  assert.equal(h.field('ar-inquiry').value, '');
  assert.deepEqual(pills(h), ['승인하기']);
  assert.match(h.$('.ar-detail').textContent, /빈자리가 1곳/);
});

test('자동 답장: 고친 글은 승인과 한 번에 저장하고, 복사는 보이는 글을 담으며, 금지 주제는 경고한다', async () => {
  const copied = [];
  let fail = false;
  const h = mount('autoreply', REPLY({ drafts: [DRAFT({ needsHuman: true, topics: ['환불'] })] }), { 'draft-edit': () => { h.set(REPLY({ drafts: [DRAFT({ reply: '고친 글' })] })); return { ok: true }; }, 'draft-status': () => { h.set(REPLY({ drafts: [DRAFT({ reply: '고친 글', status: 'approved' })] })); return { ok: true }; } },
    { copyText: async t => { if (fail) throw new Error('x'); copied.push(t); } });
  await h.open();
  assert.match(h.$('.ar-alert').textContent, /환불/);
  assert.ok(h.$('.ar-warn'));
  h.field('ar-reply-' + DID).value = '고친 글';
  await h.press('ar-copy');
  assert.deepEqual(copied, ['고친 글']);
  await h.press('ar-approve');
  assert.deepEqual(h.acts(), [['draft-status', { draftId: DID, status: 'approved', reply: '고친 글' }]]);
  assert.equal(h.$('.ar-ready').textContent, '복사해서 보내기 준비됨');
  fail = true;
  await h.press('ar-copy');
  assert.match(h.room.scene(null).live, /복사하지 못했습니다/);
  // 고친 글 저장이 실패하면 승인하지 않는다
  const bad = await mount('autoreply', REPLY({ drafts: [DRAFT()] }), { 'draft-status': { ok: false, code: 'STORAGE' } }).open();
  bad.field('ar-reply-' + DID).value = '다른 글';
  await bad.press('ar-approve');
  assert.deepEqual(bad.acts().map(c => c[0]), ['draft-status']);
  assert.equal(bad.room.scene(null).draft.status, 'pending');
});

test('자동 답장: 설정 서랍이 서명, 금지 주제, 조용한 시간을 저장한다', async () => {
  const h = await mount('autoreply', REPLY()).open();
  await h.press('ar-settings');
  assert.deepEqual(pills(h), ['설정 저장']);
  h.field('ar-signature').value = '배움터\r\n드림'; h.field('ar-topics').value = '환불\n 소송, 환불'; h.field('ar-quiet').checked = true; h.field('ar-start').value = '22'; h.field('ar-end').value = '7';
  await h.press('ar-config-save');
  assert.deepEqual(h.acts()[0], ['config-save', { signature: '배움터\n드림', forbiddenTopics: ['환불', '소송'], quietHours: { enabled: true, startHour: 22, endHour: 7 } }]);
});

/* ── 안전 ── */
test('XSS: 손님 글과 AI 글에 태그가 있어도 글자로만 보이고 요소가 되지 않는다', async () => {
  const evil = OPTIONS.map(o => ({ ...o, label: EVIL, concept: EVIL, toneWords: [EVIL, EVIL, EVIL], slogans: [EVIL, EVIL], doList: [EVIL, EVIL, EVIL], dontList: [EVIL, EVIL, EVIL], fonts: { display: EVIL, body: EVIL }, palette: o.palette.map(p => ({ ...p, name: EVIL, hex: 'url(javascript:1)' })) }));
  const facts = { ...FACTS, brandName: EVIL, tagline: EVIL, summary: EVIL, offerItems: [EVIL] };
  const cases = [['branding', BRAND({ read: { id: RID, at: 1, options: evil } })], ['homepage', HOME({ brand: { name: EVIL, palette: [{ hex: EVIL }], fonts: { display: EVIL, body: EVIL } }, missing: [{ key: 'hours', label: EVIL }] }, facts)],
    ['autoreply', REPLY({ drafts: [DRAFT({ inquiry: EVIL, reply: EVIL, topics: [EVIL], needsHuman: true })], channels: REPLY().channels.map(c => ({ ...c, consentNote: EVIL })) })]];
  for (const [kind, snap] of cases) {
    const h = await mount(kind, snap).open();
    assert.equal(h.$$('img').length + h.$$('script').length, 0, kind);
    assert.ok(h.host.textContent.includes(EVIL) || kind === 'homepage', kind);
    if (kind === 'homepage') assert.ok(!/<script|<img/i.test(h.$('iframe').getAttribute('srcdoc')));
    if (kind === 'branding') assert.ok(h.$$('.br-swatch').every(w => /^#[0-9A-F]{6}$/.test(w.style.getPropertyValue('--br-c'))));
  }
});

/* ── 사무실 방 통합 ── */
const OFFICE = used => ({ ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null, departments: [{ id: 'mkt001', name: '마케팅부', folder: 'C:\\m' }, { id: 'plan01', name: '기획부', folder: 'C:\\p' }, { id: 'acc001', name: '회계부', folder: 'C:\\a' }], tasking: { tasks: [], ...(used ? { used } : {}) } });
test('사무실: 이름이 맞거나 한 번 쓴 부서에 기능 줄이 서고, 기존 기능 줄은 그대로다', () => {
  const rows = (snap, id) => officeRoom(snap, {}, Date.now()).rows.find(r => r.key === 'd:' + id).more.filter(m => m[6] === 'feature').map(m => m[1]);
  assert.deepEqual(rows(OFFICE(), 'mkt001'), ['경쟁사', '브랜딩', '홈페이지 제작', '자동 답장']);
  assert.deepEqual(rows(OFFICE(), 'plan01'), ['사업계획서', '시장 수요', '공모전 조사관', '브랜딩']);
  assert.deepEqual(rows(OFFICE(), 'acc001'), []);
  assert.deepEqual(rows(OFFICE(['branding/acc001', 'homepage/acc001', 'autoreply/acc001']), 'acc001'), ['브랜딩', '홈페이지 제작', '자동 답장']);
});

test('사무실: 세 방을 열고 동작을 건네고 닫으며, 브랜딩에서 홈페이지로 넘어가고, 계정이 바뀌면 비운다', async () => {
  const snap = OFFICE(), calls = [];
  const replies = { branding: BRAND({ selected: { readId: RID, optionId: 'a', at: 1 }, guide: guideOf(OPTIONS[0]) }), homepage: HOME(), autoreply: REPLY() };
  const office = createOfficeRoom({ snapshot: () => snap, api: { featureSnapshot: async f => replies[f], featureAction: async (f, d, action, args) => { calls.push([f, d, action, args]); return { ok: true }; }, seen: async () => ({ ok: true }) } });
  const open = async (kind, dept = 'mkt001') => { await office.handle({ act: 'feature-open', key: 'd:' + dept, arg: kind }); await flush(); return office.scene(snap, Date.now()).feature; };
  for (const [kind, close] of [['branding', 'br-close'], ['homepage', 'hp-close'], ['autoreply', 'ar-close']]) {
    const f = await open(kind);
    assert.deepEqual([f?.kind, f?.departmentId, f?.stage, f?.deptName], [kind, 'mkt001', 'list', '마케팅부']);
    await office.handle({ act: close });
    assert.equal(office.scene(snap, Date.now()).feature, undefined);
  }
  await open('autoreply');
  await office.handle({ act: 'ar-channel', arg: 'snsComment' }); await flush();
  assert.deepEqual(calls[0], ['autoreply', 'mkt001', 'channel-update', { channelId: 'snsComment', enabled: true }]);
  await open('branding');
  await office.handle({ act: 'br-homepage' }); await flush();
  let f = office.scene(snap, Date.now()).feature;
  assert.deepEqual([f.kind, f.departmentId], ['homepage', 'mkt001']);
  // 기획부에는 홈페이지가 없으므로 붙는 부서로 간다. 하나도 없으면 안내만 한다
  await open('branding', 'plan01');
  await office.handle({ act: 'br-homepage' }); await flush();
  assert.equal(office.scene(snap, Date.now()).feature.departmentId, 'mkt001');
  await open('branding', 'plan01');
  snap.departments = snap.departments.filter(d => d.id !== 'mkt001');
  await office.handle({ act: 'br-homepage' }); await flush();
  f = office.scene(snap, Date.now()).feature;
  assert.equal(f.kind, 'branding');
  assert.match(f.live, /부서를 먼저 더해/);
  office.reset();
  assert.equal(office.scene(snap, Date.now()).feature, undefined);
});

test('사무실: 처음 여는 방에는 안내 한 장이 먼저 서고, 이해하면 본 화면이 열린다', async () => {
  const seen = [], prefs = () => ({ ok: true, preferences: { reportStyle: 'brief', permissionMode: 'confirm', featureTutorialsSeen: [...seen] } });
  const tour = createFeatureTourGate({ api: { snapshot: async () => prefs(), markFeatureSeen: async id => { seen.push(id); return prefs(); } } });
  tour.sync('acct'); await flush();
  const snap = OFFICE(), office = createOfficeRoom({ snapshot: () => snap, tour, api: { featureSnapshot: async f => ({ branding: BRAND(), homepage: HOME(), autoreply: REPLY() })[f], seen: async () => ({ ok: true }) } });
  for (const [kind, title] of [['branding', '브랜딩'], ['homepage', '홈페이지 제작'], ['autoreply', '자동 답장']]) {
    await office.handle({ act: 'feature-open', key: 'd:mkt001', arg: kind }); await flush();
    assert.equal(office.scene(snap, Date.now()).feature.tour.title, title);
    await office.handle({ act: 'tour-done', arg: kind }); await flush();
    assert.equal(office.scene(snap, Date.now()).feature.tour, undefined);
  }
  assert.deepEqual(seen, ['branding', 'homepage', 'autoreply']);
  const { FEATURE_TUTORIALS } = require('../src/solio-user-prefs.cjs');
  for (const k of seen) assert.ok(FEATURE_TUTORIALS.includes(k));
});

test('배선: 화면 자리, CSS, 뷰가 이어지고 기존 자리도 남아 있다', () => {
  const face = read('../renderer/orb-face-view.mjs'), html = read('../renderer/index.html');
  for (const [k, v] of [['branding', 'createBrandingView'], ['homepage', 'createHomepageView'], ['autoreply', 'createAutoreplyView']]) {
    assert.match(face, new RegExp(`<div class="biz-host oss-host fx-host" data-off-${k} hidden></div>`));
    assert.ok(face.includes(`['${k}', '[data-off-${k}]', ${v}]`));
    assert.ok(html.includes(`./office-${k}.css`));
  }
  for (const k of ['contests', 'employee-rules']) assert.ok(html.includes(`./office-${k}.css`));
  for (const k of ['solio-workflow-map', 'solio-firstrun']) assert.ok(html.includes(`./${k}.css`));
});

/* ── preload ── */
test('preload: 세 기능의 정해진 칸만 새 객체로 건너가고, 경로와 회원 번호와 모르는 동작은 건너가지 않는다', async () => {
  let api;
  const calls = [];
  vm.runInNewContext(read('../src/preload.cjs'), { require: () => ({ contextBridge: { exposeInMainWorld: (_n, v) => { api = v; } }, ipcRenderer: { invoke: async (...a) => { calls.push(JSON.parse(JSON.stringify(a))); return { ok: true }; }, on() {}, removeListener() {}, send() {} } }), process: { argv: [] }, URL });
  const go = (f, action, args) => api.office.featureAction(f, 'mkt001', action, args);
  const good = [['branding', 'about-save', { work: '강의' }], ['branding', 'generate', {}], ['branding', 'generate', { mode: 'ai', provider: 'codex' }], ['branding', 'select', { readId: RID, optionId: 'a' }], ['branding', 'select', { readId: RID, optionId: 'a', name: '', slogan: 'x', palette: ['#ABCDEF'], toneWords: ['가', '나', '다'] }], ['autoreply', 'draft-status', { draftId: DID, status: 'approved', reply: '가\n나' }], ['branding', 'customize', { name: '', palette: ['#ABCDEF'], toneWords: ['가', '나', '다'] }], ['branding', 'export-guide', { format: 'json' }],
    ['homepage', 'facts-save', { brandName: '배움터', offerItems: ['가'], useBrandGuide: false, contactLink: 'tel:02-000-0000' }], ['homepage', 'facts-save', { contactLink: '' }], ['homepage', 'generate', {}], ['homepage', 'select', { readId: RID, optionId: 'b' }], ['homepage', 'refine', { readId: RID, optionId: 'b', headline: 'x' }], ['homepage', 'export-html', {}],
    ['autoreply', 'config-save', { tone: 'polite', cadenceMinutes: 30, quietHours: { enabled: true, startHour: 0, endHour: 23 }, signature: '가\n나', forbiddenTopics: ['환불'] }], ['autoreply', 'channel-update', { channelId: 'mail', mode: 'auto_send' }], ['autoreply', 'draft-create', { channelId: 'snsComment', inquiry: '가\n나' }],
    ['autoreply', 'draft-edit', { draftId: DID, reply: 'x' }], ['autoreply', 'draft-status', { draftId: DID, status: 'approved' }], ['autoreply', 'draft-delete', { draftId: DID }]];
  for (const [f, action, args] of good) { const n = calls.length; assert.equal((await go(f, action, args)).ok, true); assert.equal(calls.length, n + 1, f + action); assert.deepEqual(calls.at(-1), ['synk:office-feature-action', f, 'mkt001', action, args]); }
  const bad = [['branding', 'about-save', {}], ['branding', 'about-save', { work: 'x', member: 'y' }], ['branding', 'about-save', { work: 'a\nb' }], ['branding', 'generate', { path: 'C:\\x' }], ['branding', 'select', { readId: '../../x', optionId: 'a' }], ['branding', 'select', { readId: RID, optionId: 'a', path: 'x' }],
    ['branding', 'select', { readId: RID, optionId: 'a', palette: ['red'] }], ['branding', 'select', { readId: RID, optionId: 'a', toneWords: ['가'] }], ['branding', 'select', { slogan: 'x' }], ['branding', 'customize', { readId: RID, optionId: 'a', slogan: 'x' }], ['autoreply', 'draft-status', { draftId: DID, status: 'approved', reply: ' ' }], ['autoreply', 'draft-status', { draftId: DID, reply: 'x' }],
    ['branding', 'customize', { palette: ['red'] }], ['branding', 'customize', { palette: [] }], ['branding', 'customize', { toneWords: ['가'] }], ['branding', 'export-guide', { defaultName: 'x.exe' }], ['branding', 'delete', {}],
    ['homepage', 'facts-save', { contactLink: 'javascript:alert(1)' }], ['homepage', 'facts-save', { offerItems: Array(7).fill('x') }], ['homepage', 'facts-save', { html: '<b>' }], ['homepage', 'generate', { html: 'x' }], ['homepage', 'export-html', { path: 'C:\\x' }], ['homepage', 'refine', { readId: RID, optionId: 'a' }], ['homepage', 'refine', { readId: RID, optionId: 'a', html: 'x' }],
    ['autoreply', 'config-save', { tone: 'rude' }], ['autoreply', 'config-save', { quietHours: { enabled: true, startHour: 25, endHour: 1 } }], ['autoreply', 'config-save', { cadenceMinutes: '30' }], ['autoreply', 'channel-update', { channelId: 'mail', enabled: true, officialConsent: true }], ['autoreply', 'channel-update', { channelId: 'kakao', enabled: true }], ['autoreply', 'channel-update', { channelId: 'mail' }],
    ['autoreply', 'draft-create', { channelId: 'mail', inquiry: ' ' }], ['autoreply', 'draft-status', { draftId: DID, status: 'sent' }], ['autoreply', 'draft-edit', { draftId: 'x', reply: 'y' }], ['autoreply', 'send', { draftId: DID }]];
  for (const [f, action, args] of [...bad, ['branding', 'generate', []], ['autoreply', 'draft-delete', 'x']]) { const n = calls.length; assert.equal((await go(f, action, args)).ok, false, f + action + JSON.stringify(args)); assert.equal(calls.length, n); }
});

/* ── GPT 6.2 1차 검수 지적(12-04) ── */
test('권한: 저장 뒤 다시 읽은 판이 거절되면 이어지는 쓰기를 보내지 않는다', async () => {
  const gone = { ok: false, code: 'AUTH_CHANGED' };
  const a = await mount('autoreply', REPLY({ drafts: [DRAFT()] }), { 'draft-status': () => { a.set(gone); return { ok: true }; } }).open();
  a.field('ar-reply-' + DID).value = '고친 글';
  await a.press('ar-approve');
  assert.deepEqual(a.acts().map(c => c[0]), ['draft-status']);
  assert.equal(a.room.scene(null).stage, 'error');
  const b = await mount('branding', BRAND(), { select: () => { b.set(gone); return { ok: true }; } }).open();
  b.field('br-slogan').value = '새 슬로건';
  await b.press('br-select');
  assert.deepEqual(b.acts().map(c => c[0]), ['select']);
  assert.equal(b.room.scene(null).stage, 'error');
  assert.equal(b.room.busy(), null);
});

test('권한: 다시 읽기가 다른 읽기에 밀려도 마지막 답이 거절이면 이어 쓰지 않는다', async () => {
  const waits = [], acts = [];
  let hold = false;
  const room = createAutoreplyRoom({ api: { featureSnapshot: () => (hold ? new Promise(r => waits.push(r)) : Promise.resolve(REPLY({ drafts: [DRAFT()] }))), featureAction: async (f, d, action) => { acts.push(action); hold = true; return { ok: true }; } } });
  room.open('mkt001'); await flush();
  const job = room.handle({ act: 'ar-approve', fields: { ['ar-reply-' + DID]: '고친 글' } }); await flush();
  void room.reload(); await flush();
  waits[0](REPLY({ drafts: [DRAFT()] })); await flush();
  assert.deepEqual(acts, ['draft-status'], '새 읽기의 답을 기다린다');
  waits[1]({ ok: false, code: 'AUTH_CHANGED' }); await job;
  assert.deepEqual(acts, ['draft-status']);
  assert.equal(room.scene(null).stage, 'error');
});

test('경쟁: 초안을 만든 뒤 다시 읽기가 끝날 때까지 둘째 초안을 만들지 않고, 늦은 답이 최신 선택을 덮지 않는다', async () => {
  const waits = [], acts = [];
  let hold = false, drafts = [], next = DID;
  const room = createAutoreplyRoom({ api: { featureSnapshot: () => { const snap = REPLY({ drafts: [...drafts] }); return hold ? new Promise(r => waits.push(() => r(snap))) : Promise.resolve(snap); },
    featureAction: async (f, d, action, args) => { acts.push([action, args.channelId]); const draft = DRAFT({ id: next, channelId: args.channelId }); drafts = [draft, ...drafts]; return { ok: true, draft }; } } });
  room.open('mkt001'); await flush();
  hold = true;
  const a = room.handle({ act: 'ar-create', fields: { 'ar-inquiry': '첫 문의' } }); await flush();
  assert.equal(room.busy(), 'draft-create');
  await room.handle({ act: 'ar-test-channel', arg: 'snsComment' });
  next = DID2;
  await room.handle({ act: 'ar-create', fields: { 'ar-inquiry': '둘째 문의' } });
  assert.deepEqual(acts, [['draft-create', 'mail']], '다시 읽는 동안에는 막힌다');
  waits.shift()(); await a;
  assert.equal(room.busy(), null);
  assert.deepEqual([room.scene(null).draft.id, room.scene(null).testChannel], [DID, 'snsComment']);
  const b = room.handle({ act: 'ar-create', fields: { 'ar-inquiry': '둘째 문의' } }); await flush();
  waits.shift()(); await b;
  assert.deepEqual(acts.at(-1), ['draft-create', 'snsComment']);
  assert.equal(room.scene(null).draft.id, DID2);
  // 다시 읽은 판에 없는 초안은 고르지 않는다
  hold = false; next = DID.replace(/^1/, '3');
  const keep = drafts;
  const c = room.handle({ act: 'ar-create', fields: { 'ar-inquiry': '셋째' } });
  drafts = keep; await c;
  assert.equal(room.scene(null).draft.id, DID2);
});

test('입력 잠금: 저장하는 동안 그 폼의 모든 칸이 잠기고, 실패하면 쓰던 글과 함께 풀린다', async () => {
  const cases = [['autoreply', REPLY(), 'ar-settings', 'config-save', '.ar-settings', 5], ['branding', BRAND(), 'br-settings', 'about-save', '.br-settings', 5], ['homepage', HOME(), 'hp-settings', 'facts-save', '.hp-settings', 9],
    ['autoreply', REPLY({ drafts: [DRAFT()] }), null, 'draft-create', '.ar-try', 1], ['autoreply', REPLY({ drafts: [DRAFT()] }), null, 'draft-edit', '.ar-detail', 1],
    ['branding', BRAND(), null, 'select', '.br-option', 10], ['branding', BRAND(), null, 'customize', '.br-option', 10], ['homepage', HOME(), null, 'refine', '.hp-edit', 3]];
  for (const [kind, snap, open, busy, box, count] of cases) {
    const h = await mount(kind, snap).open();
    if (open) await h.press(open);
    const inputs = () => h.$(box).querySelectorAll('input, textarea, select');
    assert.equal(inputs().length, count, kind + busy);
    assert.ok(inputs().every(n => n.disabled !== true), kind + busy);
    h.view.render({ ...h.room.scene(null, { deptName: '마케팅부' }), busy });
    assert.ok(inputs().every(n => n.disabled === true), kind + busy);
    assert.ok(h.$(box).querySelectorAll('button').filter(b => b.dataset.fxAct !== 'ar-test-channel' && b.dataset.fxAct !== 'ar-copy').every(b => b.disabled === true), kind + busy);
  }
  let done;
  const h = await mount('homepage', HOME(), { 'facts-save': () => new Promise(r => { done = r; }) }).open();
  await h.press('hp-settings', '');
  h.field('hp-hours').value = '평일 저녁';
  const job = h.room.handle({ act: 'hp-facts-save', fields: { 'hp-hours': '평일 저녁' } });
  h.draw();
  assert.equal(h.field('hp-hours').disabled, true);
  done({ ok: false, code: 'STORAGE' }); await job; h.draw();
  assert.deepEqual([h.field('hp-hours').disabled, h.field('hp-hours').value], [false, '평일 저녁']);
});

test('스위치: 켜짐과 상관없이 이름이 같고 상태는 aria-checked로만 알린다', async () => {
  for (const on of [true, false]) {
    const h = await mount('autoreply', REPLY({ channels: REPLY().channels.map(c => ({ ...c, enabled: on })) })).open();
    assert.deepEqual(h.$$('.ar-switch').map(b => [b.getAttribute('aria-label'), b.getAttribute('aria-checked')]), ['메일', '사업자 메시지', 'SNS 댓글'].map(n => [n + ' 자동 답장', String(on)]));
  }
});

test('글 다듬기: 결합 이모지를 지키고 방향 제어 같은 보이지 않는 글자는 뺀다', () => {
  assert.equal(oneLine('개발자 👩‍💻 안내', 60), '개발자 👩‍💻 안내');
  assert.equal(manyLines('서명 👩‍💻\n감사합니다', 200), '서명 👩‍💻\n감사합니다');
  assert.equal(oneLine('a\u202eb\u200bc\ufeffd', 60), 'a b c d');
  assert.equal(manyLines('a\u2066b\r\nc\u0000d', 60), 'a b\nc d');
});

test('preload: 연락 링크는 본체와 같은 규칙으로 거르고 결합 이모지는 건너간다', async () => {
  let api;
  const calls = [];
  vm.runInNewContext(read('../src/preload.cjs'), { require: () => ({ contextBridge: { exposeInMainWorld: (_n, v) => { api = v; } }, ipcRenderer: { invoke: async (...a) => { calls.push(JSON.parse(JSON.stringify(a))); return { ok: true }; }, on() {}, removeListener() {}, send() {} } }), process: { argv: [] }, URL });
  const { safeContact } = require('../src/office-feature-homepage.cjs');
  for (const link of ['tel:1588-1234', 'tel:02-123-4567', 'tel:+82-10-1234-5678', 'tel:01012345678', 'tel:02 (123) 4567', 'mailto:a@b.co', 'https://a.example/x?y=1#z', 'https://한글.com/예약', 'https://a.example:8443',
    'mailto:hello@synk.im', 'https://synk.im:443/shop', 'mailto:a@-b.co', 'mailto:a@b-.co', 'mailto:a@b..co', 'https://example.com:65536/', 'https://example.com:99999', 'https://a.example1', 'https:a.example',
    'tel:1--', 'tel:--', 'tel:12', 'tel:02()123', 'tel:02)1(23', 'tel:1234567890123456', 'https://', 'https:///x', 'https://localhost', 'https://a..b', 'https://a.example.', 'https://1.2.3.4', 'https://u:p@a.example', 'http://a.example', 'mailto:a@b', 'mailto:a@b.co?bcc=x', 'https://a.example/\u200dx', 'javascript:1'])
    assert.equal((await api.office.featureAction('homepage', 'mkt001', 'facts-save', { contactLink: link })).ok, safeContact(link) !== null, link);
  for (const link of ['mailto:a@-b.co', 'mailto:a@b-.co', 'https://example.com:65536/']) assert.equal(safeContact(link), null, link);
  for (const link of ['mailto:hello@synk.im', 'https://synk.im:443/shop']) assert.ok(safeContact(link), link);
  for (const [link, want] of [['mailto:a..b@example.com', false], ['mailto:a%2E%2Eb@example.com', false], ['mailto:a%41@example.com', false], ['mailto:.a@example.com', false], ['mailto:a.@example.com', false], ['mailto:first.last+tag@example.com', true], ['mailto:a@shop.xn--3e0b707e', true]]) {
    assert.equal(safeContact(link) !== null, want, link);
    assert.equal((await api.office.featureAction('homepage', 'mkt001', 'facts-save', { contactLink: link })).ok, want, link);
  }
  for (const [f, action, args] of [['autoreply', 'config-save', { signature: '서명 👩‍💻\n감사' }], ['homepage', 'facts-save', { brandName: '개발자 👩‍💻' }]]) { assert.equal((await api.office.featureAction(f, 'mkt001', action, args)).ok, true); assert.deepEqual(calls.at(-1).at(-1), args); }
  assert.equal((await api.office.featureAction('homepage', 'mkt001', 'facts-save', { brandName: 'a\u202eb' })).ok, false);
});

/* ── GPT 6.2 2차 검수 지적(12-04) ── */
test('체크박스: 다시 그려도 저장 전 값이 남아 그대로 저장된다', async () => {
  const a = await mount('autoreply', REPLY(), { 'config-save': args => { if (args.tone) a.set(REPLY({ config: { ...REPLY().config, tone: args.tone } })); return { ok: true }; } }).open();
  await a.press('ar-settings');
  a.field('ar-quiet').checked = true;
  await a.press('ar-tone', 'friendly');
  assert.equal(a.room.scene(null).tone, 'friendly');
  assert.equal(a.field('ar-quiet').checked, true);
  await a.press('ar-config-save');
  assert.equal(a.acts().at(-1)[1].quietHours.enabled, true);
  let bad = true;
  const h = await mount('homepage', HOME(), { 'facts-save': () => (bad ? { ok: false, code: 'CONTACT' } : { ok: true }) }).open();
  await h.press('hp-settings', '');
  h.field('hp-useBrand').checked = false; h.field('hp-contactLink').value = 'tel:1--';
  await h.press('hp-facts-save');
  assert.equal(h.field('hp-useBrand').checked, false);
  assert.equal(h.field('hp-contactLink').value, 'tel:1--');
  bad = false;
  h.field('hp-contactLink').value = 'tel:02-000-0000';
  await h.press('hp-facts-save');
  assert.deepEqual([h.acts().at(-1)[1].useBrandGuide, h.acts().at(-1)[1].contactLink], [false, 'tel:02-000-0000']);
});

test('브랜딩: 사업 요약을 적는 동안 새 시안이 와도 쓰던 글이 남고, 닫으면 새 시안이 보인다', async () => {
  const h = await mount('branding', BRAND(), { generate: { ok: true, queued: true } }).open();
  await h.press('br-tab', 'b');
  await h.press('br-again');
  await h.press('br-settings');
  h.field('br-about-strength').value = '쓰고 있는 글';
  h.set(BRAND({ read: { id: RID2, at: 2, options: OPTIONS } })); await h.room.reload(); h.draw();
  assert.ok(h.$('.br-settings'));
  assert.equal(h.field('br-about-strength').value, '쓰고 있는 글');
  await h.press('br-settings');
  assert.equal(h.room.scene(null).tab, 'a');
  assert.deepEqual(h.$$('.br-hex').map(n => n.value), OPTIONS[0].palette.map(p => p.hex));
});

test('자동 답장: 새 초안을 다시 읽는 사이 손님이 고른 초안을 덮지 않는다', async () => {
  const waits = [], C3 = DID.replace(/^1/, '3');
  let hold = false, drafts = [DRAFT(), DRAFT({ id: DID2 })];
  const room = createAutoreplyRoom({ api: { featureSnapshot: () => { const snap = REPLY({ drafts: [...drafts] }); return hold ? new Promise(r => waits.push(() => r(snap))) : Promise.resolve(snap); },
    featureAction: async () => { const draft = DRAFT({ id: C3 }); drafts = [draft, ...drafts]; return { ok: true, draft }; } } });
  room.open('mkt001'); await flush();
  hold = true;
  const job = room.handle({ act: 'ar-create', fields: { 'ar-inquiry': '문의' } }); await flush();
  await room.handle({ act: 'ar-pick', arg: DID2 });
  waits.shift()(); await job;
  assert.equal(room.scene(null).draft.id, DID2);
  assert.ok(room.scene(null).drafts.some(x => x.id === C3));
});

/* ── GPT 6.2 3차 검수 지적(12-04) ── */
/* 저장은 되지만 그 뒤의 다시 읽기가 한 번 실패한다. 옛 화면 대신 오류와 「다시 불러오기」가 서고, 누르면 최신 판으로 돌아온다 */
test('동기화: 저장 뒤 다시 읽기가 한 번만 실패해도 옛 화면에서 이어 가지 못하고, 다시 불러오면 돌아온다', async () => {
  const picked = { selected: { readId: RID, optionId: 'a', at: 1 }, guide: guideOf(OPTIONS[0]) };
  const cases = [
    ['homepage', HOME(), 'hp', 'select', h => h.press('hp-tab', 'b'), HOME({ selected: 'b' }), sc => assert.equal(sc.tab, 'b')],
    ['homepage', HOME(), 'hp', 'generate', h => h.press('hp-generate'), HOME({ read: { ...HOME().read, id: RID2 } }), sc => assert.equal(sc.tab, 'a')],
    ['homepage', HOME(), 'hp', 'refine', h => { h.field('hp-copy-headline').value = '새 제목'; return h.press('hp-refine'); }, HOME({ read: { ...HOME().read, options: HOME().read.options.map(o => ({ ...o, copy: { ...o.copy, headline: '새 제목' } })) } }), sc => assert.equal(sc.copy.headline, '새 제목')],
    ['homepage', HOME(), 'hp', 'facts-save', async h => { await h.press('hp-settings', ''); h.field('hp-hours').value = '평일'; await h.press('hp-facts-save'); }, HOME({}, { ...FACTS, hours: '평일' }), sc => assert.equal(sc.settings.facts.hours, '평일')],
    ['branding', BRAND(), 'br', 'about-save', async h => { await h.press('br-settings'); h.field('br-about-strength').value = '새 차별점'; await h.press('br-about-save'); }, BRAND({ about: { ...BRAND().about, strength: '새 차별점' } }), sc => assert.equal(sc.settings.about.strength, '새 차별점')],
    ['branding', BRAND(picked), 'br', 'customize', h => { h.field('br-slogan').value = '새 슬로건'; return h.press('br-customize'); }, BRAND({ ...picked, guide: guideOf(OPTIONS[0], { slogan: '새 슬로건' }) }), sc => assert.equal(sc.option.slogan, '새 슬로건')],
    ['autoreply', REPLY(), 'ar', 'draft-create', h => { h.field('ar-inquiry').value = '문의'; return h.press('ar-create'); }, REPLY({ drafts: [DRAFT()] }), (sc, h) => { assert.equal(sc.drafts.length, 1); assert.equal(h.field('ar-inquiry').value, ''); }],
    ['autoreply', REPLY(), 'ar', 'config-save', h => h.press('ar-tone', 'friendly'), REPLY({ config: { ...REPLY().config, tone: 'friendly' } }), sc => assert.equal(sc.tone, 'friendly')],
  ];
  for (const [kind, first, p, action, press, next, check] of cases) for (const broken of [{ ok: false }, { ok: false, code: 'STORAGE' }]) {
    const h = await mount(kind, first, { [action]: () => { h.set(broken); return { ok: true, draft: DRAFT() }; } }).open(), name = kind + ' ' + action;
    await press(h);
    let sc = h.room.scene(null);
    assert.deepEqual([sc.stage, sc.say[0], sc.retry, h.room.busy()], ['error', '최신 화면을 다시 읽지 못했습니다.', true, null], name);
    assert.ok(!h.$('iframe') && !h.$$('[data-fx-f]').length, name);
    // 화면에 없는 단추를 억지로 보내도 본체로 가지 않는다
    const n = h.acts().length;
    for (const act of ['hp-export', 'hp-generate', 'hp-facts-save', 'br-draft', 'br-export', 'br-about-save', 'ar-create']) if (act.startsWith(p)) await h.room.handle({ act, fields: { 'hp-hours': 'x', 'br-about-work': 'x', 'ar-inquiry': 'x' } });
    assert.equal(h.acts().length, n, name);
    assert.deepEqual(pills(h), ['다시 불러오기'], name);
    await h.press(p + '-retry');
    assert.equal(h.room.scene(null).stage, 'error', name);
    h.set(next);
    await h.press(p + '-retry');
    sc = h.room.scene(null);
    assert.equal(sc.stage, 'list', name);
    check(sc, h);
  }
  // 저장에 실패했을 때는 앞 화면을 그대로 둔다
  const keep = await mount('homepage', HOME(), { refine: () => { keep.set({ ok: false }); return { ok: false, code: 'STORAGE' }; } }).open();
  keep.field('hp-copy-headline').value = '새 제목';
  await keep.press('hp-refine');
  assert.equal(keep.room.scene(null).stage, 'list');
  // 권한 거절에는 다시 불러오기가 없다
  const no = await mount('branding', BRAND()).open();
  no.set({ ok: false, code: 'NOT_ALLOWED' }); await no.room.reload(); no.draw();
  assert.equal(no.$('[data-fx-act="br-retry"]'), null);
});

test('동기화: 저장 뒤 읽기가 보통 읽기에 밀려도 실패하면 옛 화면을 두지 않는다', async () => {
  const waits = [];
  let hold = false;
  const room = createHomepageRoom({ api: { featureSnapshot: () => (hold ? new Promise(r => waits.push(r)) : Promise.resolve(HOME())), featureAction: async () => { hold = true; return { ok: true }; } } });
  room.open('mkt001'); await flush();
  const job = room.handle({ act: 'hp-generate' }); await flush();
  void room.reload(); await flush();
  waits[0](HOME()); waits[1]({ ok: false }); await job;
  assert.equal(room.scene(null).stage, 'error');
});

test('홈페이지: 문구를 다듬어 채운 제목과 소개는 빠진 정보에서 빠진다', async () => {
  const facts = { ...FACTS, tagline: '', summary: '' }, missing = [{ key: 'tagline', label: '한 줄 소개' }, { key: 'summary', label: '하는 일 소개' }];
  const make = copy => { const s = HOME({ missing }, facts); s.read.options = s.read.options.map(o => ({ ...o, copy: { ...o.copy, ...copy }, missingFields: copy.headline ? [] : ['tagline', 'summary'] })); return s; };
  const h = await mount('homepage', make({}), { refine: args => { h.set(make({ headline: args.headline, intro: args.intro })); return { ok: true }; } }).open();
  assert.equal(h.room.scene(null).missing.length, 2);
  assert.match(h.room.scene(null).say[0], /2가지/);
  h.field('hp-copy-headline').value = '제목'; h.field('hp-copy-intro').value = '소개';
  await h.press('hp-refine');
  const sc = h.room.scene(null);
  assert.deepEqual(sc.missing, []);
  assert.match(sc.say[0], /바로 저장해 쓸 수 있습니다/);
  assert.deepEqual(h.$$('.hp-missing li').length, 0);
});

test('자동 답장: 초안을 지우는 사이 손님이 고른 초안을 그대로 둔다', async () => {
  const B2 = DID2, C3 = DID.replace(/^1/, '3'), waits = [];
  let hold = false, drafts = [DRAFT({ id: C3 }), DRAFT({ status: 'approved' }), DRAFT({ id: B2 })];
  const room = createAutoreplyRoom({ api: { featureSnapshot: () => { const s = REPLY({ drafts: [...drafts] }); return hold ? new Promise(r => waits.push(() => r(s))) : Promise.resolve(s); }, featureAction: async (f, d, a, args) => { drafts = drafts.filter(x => x.id !== args.draftId); return { ok: true }; } } });
  room.open('mkt001'); await flush();
  await room.handle({ act: 'ar-pick', arg: DID });
  hold = true;
  const job = room.handle({ act: 'ar-delete', arg: DID }); await flush();
  await room.handle({ act: 'ar-pick', arg: B2 });
  waits.shift()(); await job;
  assert.equal(room.scene(null).draft.id, B2);
  hold = false;
  await room.handle({ act: 'ar-delete', arg: B2 });
  assert.equal(room.scene(null).draft.id, C3, '고르지 않았으면 남은 초안으로 간다');
});

/* ── GPT 6.2 4차 검수 지적(12-04) ── */
const { fixture } = require('./fixtures/office-next3.cjs');
/* 화면의 방을 진짜 본체에 잇는다. gate.hold면 저장을 붙잡고, gate.failSnap이면 다음 읽기를 한 번 실패시킨다 */
function wired(t, kind) {
  const o = fixture(t), gate = { hold: null, failSnap: 0, acts: [] };
  const api = { featureSnapshot: async (f, d) => { if (gate.failSnap > 0) { gate.failSnap -= 1; return { ok: false, code: 'STORAGE' }; } return o.snap(f, d); },
    featureAction: async (f, d, action, args) => { gate.acts.push([action, args]); if (gate.hold) await gate.hold; return o.act(f, action, args, d); } };
  return { o, gate, room: KINDS[kind][0]({ api, setTimer: () => 0, clearTimer: () => {} }) };
}
const until = async ok => { for (let i = 0; i < 400 && !ok(); i += 1) await new Promise(r => setTimeout(r, 5)); assert.ok(ok()); };

test('저장 중 나갔다 오기: 다시 연 방은 앞 저장이 끝난 판을 읽고, 이어 저장해도 덮어쓰지 않는다', async t => {
  const { gate, room } = wired(t, 'homepage');
  room.open('mkt001'); await until(() => room.scene(null).stage !== 'loading');
  let go; gate.hold = new Promise(r => { go = r; });
  const first = room.handle({ act: 'hp-facts-save', fields: { 'hp-hours': '평일 9시', 'hp-address': '' } });
  room.close(); room.open('mkt001'); await flush();
  assert.deepEqual([room.busy(), room.scene(null).stage], ['sync', 'loading']);
  await room.handle({ act: 'hp-facts-save', fields: { 'hp-hours': '', 'hp-address': '옛 화면' } });
  assert.equal(gate.acts.length, 1, '앞 저장이 끝나기 전에는 보내지 않는다');
  // 다른 부서는 기다리지 않는다
  room.close(); room.open('dev001'); await until(() => room.scene(null).stage !== 'loading');
  assert.equal(room.busy(), null);
  room.close(); room.open('mkt001'); await flush();
  assert.equal(room.busy(), 'sync');
  gate.hold = null; go(); await first; await until(() => room.busy() === null);
  await room.handle({ act: 'hp-settings' });
  const facts = room.scene(null).settings.facts;
  assert.equal(facts.hours, '평일 9시');
  await room.handle({ act: 'hp-facts-save', fields: { 'hp-hours': facts.hours, 'hp-address': '새 주소' } });
  await room.handle({ act: 'hp-settings' });
  const after = room.scene(null).settings.facts;
  assert.deepEqual([after.hours, after.address], ['평일 9시', '새 주소']);
});

test('저장 중 나갔다 오기: 계정이 바뀌어 비우면 앞 쓰기를 기다리지 않고, 파일로 내보내기도 기다리게 하지 않는다', async () => {
  for (const [act, leave] of [['hp-generate', 'reset'], ['hp-export', 'close']]) {
    let go;
    const room = createHomepageRoom({ api: { featureSnapshot: async () => HOME(), featureAction: () => new Promise(r => { go = r; }) } });
    room.open('mkt001'); await flush();
    const job = room.handle({ act }); await flush();
    room[leave](); room.open('mkt001'); await flush();
    assert.deepEqual([room.busy(), room.scene(null).stage], [null, 'list'], act);
    go({ ok: true }); await job;
  }
  // 앞 쓰기 뒤의 첫 읽기가 거절되거나 실패해도 잠긴 채로 남지 않는다
  for (const bad of [{ ok: false, code: 'AUTH_CHANGED' }, { ok: false }]) {
    let go, snap = HOME();
    const room = createHomepageRoom({ api: { featureSnapshot: async () => snap, featureAction: () => new Promise(r => { go = r; }) } });
    room.open('mkt001'); await flush();
    const job = room.handle({ act: 'hp-generate' }); await flush();
    room.close(); room.open('mkt001'); snap = bad;
    go({ ok: true }); await job; await flush();
    assert.deepEqual([room.busy(), room.scene(null).stage], [null, 'error']);
  }
});

test('한 번에 저장: 브랜딩 확정 뒤 다시 읽기가 실패해도 바꾼 색과 슬로건이 남는다', async t => {
  const { o, gate, room } = wired(t, 'branding');
  await o.act('branding', 'about-save', { work: '온라인 강의' });
  await o.act('branding', 'generate', { mode: 'draft' });
  room.open('mkt001'); await until(() => room.scene(null).stage === 'list');
  gate.failSnap = 1;
  await room.handle({ act: 'br-select', fields: { 'br-hex-2': '#0a5c4f', 'br-slogan': '새 슬로건' } });
  assert.deepEqual(gate.acts.map(c => c[0]), ['select']);
  assert.equal(room.scene(null).stage, 'error');
  await room.handle({ act: 'br-retry' }); await until(() => room.scene(null).stage === 'list');
  const sc = room.scene(null);
  assert.deepEqual([sc.confirmed, sc.option.slogan, sc.option.palette[2].hex], [true, '새 슬로건', '#0A5C4F']);
  const readId = (await o.snap('branding')).read.id;
  assert.equal((await o.act('branding', 'select', { readId, optionId: 'b', palette: ['red'] })).code, 'HEX');
  assert.equal((await o.snap('branding')).selected.optionId, 'a', '틀린 값이면 확정도 하지 않는다');
});

test('한 번에 저장: 자동 답장 승인 뒤 다시 읽기가 실패해도 고친 글과 승인이 함께 남는다', async t => {
  const { o, gate, room } = wired(t, 'autoreply');
  await o.act('autoreply', 'config-save', { forbiddenTopics: ['환불'] });
  const { draft } = await o.act('autoreply', 'draft-create', { channelId: 'mail', inquiry: '주말에도 하나요?' });
  room.open('mkt001'); await until(() => room.scene(null).stage === 'list');
  gate.failSnap = 1;
  await room.handle({ act: 'ar-approve', fields: { ['ar-reply-' + draft.id]: '환불은 확인해 드립니다' } });
  assert.deepEqual(gate.acts.map(c => c[0]), ['draft-status']);
  assert.equal(room.scene(null).stage, 'error');
  await room.handle({ act: 'ar-retry' }); await until(() => room.scene(null).stage === 'list');
  const d = room.scene(null).draft;
  assert.deepEqual([d.reply, d.status, d.needsHuman], ['환불은 확인해 드립니다', 'approved', true]);
});
