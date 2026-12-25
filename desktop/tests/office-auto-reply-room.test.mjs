// 「자동 답장 비서」(무료 1 · 2, 12-04) 작업 화면: 줄 자료, 방, 그리기(작은 DOM), 사무실 연결.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from './fixtures/orb-face-source.mjs';
import { createRequire } from 'node:module';
import * as M from '../renderer/office-auto-reply-model.mjs';
import { createAutoReplyRoom } from '../renderer/office-auto-reply-room.mjs';
import { createAutoReplyView } from '../renderer/office-auto-reply-view.mjs';
import { createOfficeRoom, officeRoom } from '../renderer/office-room.mjs';
import { createFeatureTourGate } from '../renderer/solio-feature-tour.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';

const require = createRequire(import.meta.url);
const backend = require('../src/office-feature-auto-reply.cjs');
const NOW = Date.UTC(2026, 11, 4, 3, 0, 0);
const ID = n => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;
const KEY = 'sk-ant-' + 'a1B2c3D4'.repeat(4);
const D = (n, patch = {}) => ({ id: ID(n), channel: 'mail', pageId: null, sender: '김하나 <hana@shop.example>', subject: '납품 문의', incomingText: '다음 주에 받을 수 있나요?', replyText: '문의 주셔서 고맙습니다. 확인 후 안내해 드리겠습니다.',
  tone: 'polite_warm', safetyWarning: false, safetyNote: '', edited: false, at: NOW + n, updatedAt: NOW + n, status: 'pending', mailto: { url: 'mailto:hana@shop.example?subject=Re&body=x', body: true }, ...patch });
const PAGE = { id: ID(9), platform: 'instagram', label: '우리 가게', handle: '@shop', active: true };
const LIST = () => ({ mail: { on: true, intervalMinutes: 60, tone: 'polite_warm', signature: '하나 드림', rules: ['할인 약속 금지'], autoSend: false }, sns: { on: false, intervalMinutes: 45, tone: 'formal', pages: [PAGE], rules: [] } });
const SNAP = (patch = {}) => ({ ok: true, feature: 'auto-reply', departmentId: 'mkt001', broken: false, list: LIST(), tones: M.REPLY_TONES.map(t => ({ ...t })),
  drafts: [D(2), D(1, { safetyWarning: true, sender: '박둘', mailto: null }), D(3, { channel: 'sns', pageId: PAGE.id, sender: '@fan', subject: '', mailto: null })],
  pendingCount: 3, mailConnected: false, autoCheck: { mail: false, sns: false }, lastCheckedAt: { mail: NOW, sns: null }, running: false, ...patch });
const flush = () => new Promise(r => setTimeout(r, 0));

function harness(answers = {}, first = SNAP(), opts = {}) {
  const calls = [], copied = [];
  let snap = first;
  const api = {
    featureSnapshot: () => { calls.push(['snap']); return Promise.resolve(snap); },
    featureAction: (f, d, action, args) => { assert.equal(f, 'auto-reply'); calls.push([action, args]); const a = answers[action]; return Promise.resolve(typeof a === 'function' ? a(args) : a ?? { ok: true }); },
  };
  const timers = [];
  const room = createAutoReplyRoom({ api, copy: opts.copy || (async t => { copied.push(t); return opts.copyOk !== false; }), setTimer: fn => { timers.push(fn); return timers.length; }, clearTimer: () => {} });
  const { document, window } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const sent = [];
  const view = createAutoReplyView(host, p => { sent.push(p); return room.handle(p); }, document);
  return { room, view, calls, copied, timers, sent, host, document, window, set: s => { snap = s; }, of: a => calls.filter(c => c[0] === a), draw: () => view.render(room.scene(null, { deptName: '마케팅부' })),
    fire: (node, type, init = {}) => node.dispatchEvent(Object.assign(new window.Event(type, { bubbles: true, cancelable: true }), init)) };
}
async function opened(answers, first, opts) { const h = harness(answers, first, opts); h.room.open('mkt001'); await flush(); h.draw(); return h; }

test('모델: 말투와 한도, 채널이 본체와 같다', () => {
  assert.deepEqual(M.REPLY_TONES.map(t => [t.id, t.name, t.description]), Object.entries(backend.REPLY_TONES).map(([id, t]) => [id, t.name, t.description]));
  assert.deepEqual(M.REPLY_PLATFORMS.map(([k]) => k), [...backend.PLATFORMS]);
  assert.equal(M.REPLY_WARN, backend.SAFETY_NOTE);
  const L = backend.LIMIT;
  assert.deepEqual([M.REPLY_LIMIT.min, M.REPLY_LIMIT.max, M.REPLY_LIMIT.incoming, M.REPLY_LIMIT.reply, M.REPLY_LIMIT.rules, M.REPLY_LIMIT.rule, M.REPLY_LIMIT.signature, M.REPLY_LIMIT.pages],
    [L.minMinutes, L.maxMinutes, L.incoming, L.reply, L.rules, L.rule, L.signature, L.pages]);
  for (const name of ['마케팅부', '고객지원부', '운영부', '영업부', '기획부']) assert.equal(M.attachesAutoReply({ name }), backend.attach({ name }), name);
});

test('모델: 큰 결론 문장은 기다리는 수, 확인할 약속, 빈 화면을 말한다', () => {
  assert.deepEqual(M.replyHeadline(SNAP()), ['확인을 기다리는 답장 초안이 3건 있습니다.', '이 가운데 1건은 보내기 전에 약속한 내용을 확인해 주세요.']);
  assert.deepEqual(M.replyHeadline(SNAP({ drafts: [D(1), D(2, { channel: 'sns' })] })), ['확인을 기다리는 답장 초안이 2건 있습니다.', '메일과 SNS 댓글을 공손하고 간단명료한 말투로 써 두었습니다.']);
  assert.match(M.replyHeadline(SNAP({ drafts: [D(1)] }))[1], /^메일을 공손하고/);
  assert.equal(M.replyHeadline(SNAP({ drafts: [] }))[0], '받은 메일이나 SNS 댓글을 붙여 넣으면 공손한 답장 초안을 써 드립니다.');
  assert.equal(M.replyHeadline(SNAP({ drafts: [D(1, { status: 'sent' })] }))[0], '확인을 기다리는 답장 초안이 없습니다.');
  assert.equal(M.replyStage(SNAP({ broken: true })), 'broken');
});

test('모델: 상태 배지 다섯과 확인 주기 말, 솔직한 연결 안내', () => {
  assert.deepEqual(['pending', 'writing', 'approved', 'sent', 'failed'].map(status => M.replyStatus({ status }).label), ['초안 준비됨', '작성 중', '확인함', '보냄', '쓰지 못함']);
  assert.deepEqual(M.replyStatus({ status: 'pending', safetyWarning: true }), { label: '주의 확인 필요', tone: 'block' });
  assert.equal(M.replyStatus({ status: 'pending' }).tone, 'gold');
  assert.deepEqual([60, 30, 180, 90, 1440].map(M.replyEvery), ['1시간마다', '30분마다', '3시간마다', '1시간 30분마다', '24시간마다']);
  const s = M.replySummary(SNAP(), 'mail');
  assert.equal(s.check, '메일함 연결 필요');
  assert.equal(M.replySummary(SNAP({ mailConnected: true }), 'mail').check, '켜짐, 1시간마다');
  assert.match(s.note, /아직 연결되지 않았습니다/);
  assert.equal(M.replySummary(SNAP({ mailConnected: true }), 'mail').note, '연결된 메일함을 설정한 주기로 자동 확인해 새 문의 초안을 만듭니다.');
  const off = SNAP({ mailConnected: true }); off.list.mail.on = false;
  assert.match(M.replySummary(off, 'mail').note, /자동 확인을 켜면/, '꺼져 있으면 자동으로 만든다고 말하지 않는다');
  const sns = SNAP(); sns.list.sns.on = true;
  assert.deepEqual([M.replySummary(sns, 'sns').note, M.replySummary(sns, 'sns').check], ['SNS 댓글은 받은 글을 붙여 넣으면 공손한 답장 초안을 써 드립니다.', '붙여 넣은 댓글만']);
  assert.equal(M.replySummary(SNAP({ autoCheck: { mail: true, sns: true } }), 'sns').note, '');
});

test('부서 줄: 네 부서와 한 번 쓴 부서에 「자동 답장 비서」가 서고, 방과 첫 안내가 열리고 닫힌다', async () => {
  const snap = used => ({ ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null,
    departments: [{ id: 'mkt001', name: '마케팅부', folder: 'C:\\m' }, { id: 'dev001', name: '개발부', folder: 'C:\\d' }], tasking: { tasks: [], used } });
  const has = (used, id) => officeRoom(snap(used), {}, NOW).rows.find(r => r.key === 'd:' + id).more.some(m => m[6] === 'feature' && m[4] === 'auto-reply' && m[1] === '자동 답장 비서');
  assert.deepEqual([has([], 'mkt001'), has([], 'dev001'), has(['auto-reply/dev001'], 'dev001')], [true, false, true]);
  const prefs = { reportStyle: 'brief', permissionMode: 'confirm', featureTutorialsSeen: [] };
  const gate = createFeatureTourGate({ api: { snapshot: async () => ({ ok: true, preferences: prefs }), markFeatureSeen: async () => ({ ok: true, preferences: prefs }) } });
  gate.sync('a'); await flush();
  const office = createOfficeRoom({ api: { featureSnapshot: async () => SNAP(), featureAction: async () => ({ ok: true }) }, tour: gate, snapshot: () => snap([]) });
  await office.handle({ act: 'feature-open', key: 'd:mkt001', arg: 'auto-reply' }); await flush();
  assert.equal(office.scene(snap([]), NOW).feature.tour.title, '자동 답장 비서');
  await office.handle({ act: 'tour-done', arg: 'auto-reply' });
  const f = office.scene(snap([]), NOW).feature;
  assert.deepEqual([f.kind, f.stage, f.tour], ['auto-reply', 'ready', undefined]);
  await office.handle({ act: 'ar-tab', arg: 'sns' });
  assert.equal(office.scene(snap([]), NOW).feature.tab, 'sns');
  await office.handle({ act: 'ar-close' });
  assert.equal(office.scene(snap([]), NOW).feature, undefined);
  const face = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(face, /data-off-reply hidden/);
  assert.match(face, /\['auto-reply', '\[data-off-reply\]', createAutoReplyView\]/);
  assert.match(fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8'), /office-auto-reply\.css/);
});

test('화면: 배달한다고 쓴 초안에는 붉지 않은 안내가 뜨고, 배지와 단추는 그대로다. 보낸 글과 옛 초안에는 없다', async () => {
  const shown = async patch => { const h = await opened({}, SNAP({ drafts: [D(2, patch)] })); return [h.host.querySelector('.ar-soft')?.textContent, h.host.querySelector('.ar-safety')?.textContent, h.host.querySelector('.ar-item .ar-badge').textContent]; };
  const serviceNote = backend.SERVICE_NOTE;
  assert.deepEqual(await shown({ serviceNote }), [serviceNote, undefined, '초안 준비됨']);
  assert.deepEqual(await shown({ serviceNote, safetyWarning: true }), [serviceNote, M.REPLY_WARN, '주의 확인 필요']);
  assert.equal((await shown({ serviceNote, status: 'sent' }))[0], undefined);
  assert.equal((await shown({}))[0], undefined);
});

test('화면: 채널 탭의 대기 수, 요약 줄, 왼쪽 목록과 오른쪽 초안, J K로 옮기기', async () => {
  const h = await opened();
  assert.deepEqual([...h.host.querySelectorAll('.ar-tabs button')].map(b => b.textContent), ['메일과 메시지2', 'SNS 댓글1']);
  assert.match(h.host.querySelector('.ar-sumrow').textContent, /메일함 연결 필요.*공손하고 따뜻하게/);
  assert.deepEqual([...h.host.querySelectorAll('.ar-item .ar-badge')].map(b => b.textContent), ['초안 준비됨', '주의 확인 필요']);
  assert.equal(h.host.querySelector('.ar-safety'), null);
  h.fire(h.host.querySelector('.ar-item'), 'keydown', { key: 'j', code: 'KeyJ' }); await flush(); h.draw();
  assert.equal(h.host.querySelector('.ar-title').textContent, '박둘');
  assert.equal(h.host.querySelector('.ar-safety').textContent, M.REPLY_WARN);
  h.fire(h.host.querySelector('.ar-item'), 'keydown', { key: 'ㅏ', code: 'KeyK' }); await flush(); h.draw();
  assert.match(h.host.querySelector('.ar-title').textContent, /김하나/, '한글 입력 상태에서도 옮긴다');
  h.fire(h.host.querySelector('.ar-reply'), 'keydown', { key: 'j', code: 'KeyJ' }); await flush(); h.draw();
  assert.match(h.host.querySelector('.ar-title').textContent, /김하나/, '글을 쓰는 동안에는 옮기지 않는다');
  await h.room.handle({ act: 'ar-tab', arg: 'sns' }); h.draw();
  assert.match(h.host.querySelector('.ar-src').textContent, /Instagram 우리 가게/);
});

test('화면: 부서를 고르지 않아 장면이 비어 있어도 앱을 멈추지 않는다', async () => {
  const h = harness();
  assert.doesNotThrow(() => h.view.render(null));
});

test('화면: 꽉 찬 흰 알약은 어느 화면에서나 하나뿐이다', async () => {
  const pills = h => [...h.host.querySelectorAll('.oss-pill')].map(b => b.textContent);
  const h = await opened();
  assert.deepEqual(pills(h), ['답장 복사']);
  await h.room.handle({ act: 'ar-compose', arg: 'open' }); h.draw();
  assert.deepEqual(pills(h), ['공손한 답장 초안 쓰기']);
  await h.room.handle({ act: 'ar-settings' }); h.draw();
  assert.deepEqual(pills(h), ['메일 설정 저장']);
  const e = await opened({}, SNAP({ drafts: [] }));
  assert.deepEqual(pills(e), ['공손한 답장 초안 쓰기'], '빈 화면에서는 붙여 넣기가 펼쳐져 있다');
  assert.equal(e.host.querySelector('.ar-grid'), null);
});

test('초안 쓰기: 채널에 맞는 값만 보내고, 성공하면 칸을 비우고 새 초안을 고른다. 실패하면 쓰던 글이 남는다', async () => {
  const h = await opened({ 'draft-create': () => { h.set(SNAP({ drafts: [D(5, { status: 'writing', replyText: '' }), ...SNAP().drafts] })); return { ok: true, queued: true, draft: { id: ID(5) } }; } });
  await h.room.handle({ act: 'ar-compose', arg: 'open' });
  await h.room.handle({ act: 'ar-create', fields: { 'ar-sender-mail': '', 'ar-incoming-mail': '글' } });
  assert.equal(h.of('draft-create').length, 0);
  assert.equal(h.room.scene(null).live, '보낸 사람을 적어 주세요.');
  await h.room.handle({ act: 'ar-create', fields: { 'ar-sender-mail': '나', 'ar-incoming-mail': KEY } });
  assert.equal(h.of('draft-create').length, 0, '비밀값이 든 글은 보내지 않는다');
  h.draw();
  const set = (k, v) => { h.host.querySelector(`[data-fx-f="${k}"]`).value = v; };
  set('ar-sender-mail', ' hana@shop.example '); set('ar-subject-mail', '문의'); set('ar-incoming-mail', '언제 오나요?\r\n답 주세요');
  h.host.querySelector('[data-fx-act="ar-create"]').click(); h.draw();
  assert.equal(h.host.querySelector('[data-fx-f="ar-incoming-mail"]').readOnly, true, '쓰는 동안 칸을 잠근다');
  await flush(); h.draw();
  assert.deepEqual(h.of('draft-create')[0][1], { channel: 'mail', sender: 'hana@shop.example', incomingText: '언제 오나요?\n답 주세요', subject: '문의' });
  const sc = h.room.scene(null);
  assert.deepEqual([sc.detail.id, sc.detail.status, sc.compose.open, sc.compose.incoming], [ID(5), 'writing', false, '']);
  const bad = await opened({ 'draft-create': { ok: false, code: 'AI' } });
  await bad.room.handle({ act: 'ar-tab', arg: 'sns' });
  await bad.room.handle({ act: 'ar-compose', arg: 'open' });
  await bad.room.handle({ act: 'ar-create', fields: { 'ar-sender-sns': '@fan', 'ar-page-sns': PAGE.id, 'ar-incoming-sns': '예뻐요' } });
  assert.deepEqual(bad.of('draft-create')[0][1], { channel: 'sns', sender: '@fan', incomingText: '예뻐요', pageId: PAGE.id });
  assert.deepEqual([bad.room.scene(null).compose.incoming, bad.room.scene(null).live], ['예뻐요', M.replyCodeSay('AI')]);
});

test('초안 고치기: 저장은 바뀐 글만 보내고, 다른 줄에 다녀와도 쓰던 글이 남고 서로 섞이지 않는다', async () => {
  const h = await opened();
  await h.room.handle({ act: 'ar-save', arg: ID(2), fields: { ['ar-reply:' + ID(2)]: D(2).replyText } });
  assert.equal(h.of('draft-edit').length, 0);
  h.draw(); h.host.querySelector('.ar-reply').value = '쓰던 글';
  h.host.querySelectorAll('.ar-item')[1].click(); await flush(); h.draw();
  assert.equal(h.host.querySelector('.ar-reply').value, D(1).replyText, '앞 줄의 글이 옮겨 오지 않는다');
  h.host.querySelectorAll('.ar-item')[0].click(); await flush(); h.draw();
  assert.equal(h.host.querySelector('.ar-reply').value, '쓰던 글');
  h.host.querySelector('[data-fx-act="ar-save"]').click(); await flush();
  assert.deepEqual(h.of('draft-edit')[0][1], { draftId: ID(2), replyText: '쓰던 글' });
});

test('비밀값: 쓰는 동안 바로 알리고 저장 · 복사 · 메일 · 보냄을 막는다. 지우면 풀린다', async () => {
  const h = await opened();
  const t = h.host.querySelector('.ar-reply'), warn = h.host.querySelector('.ar-secret');
  assert.equal(warn.hidden, true);
  t.value = '열쇠는 ' + KEY; h.fire(t, 'input');
  assert.equal(warn.hidden, false);
  assert.ok([...h.host.querySelectorAll('[data-ar-guard]')].every(b => b.disabled));
  for (const act of ['ar-save', 'ar-copy', 'ar-mail', 'ar-sent', 'ar-ok']) await h.room.handle({ act, arg: ID(2), fields: { ['ar-reply:' + ID(2)]: t.value } });
  assert.deepEqual([h.of('draft-edit').length, h.of('draft-status').length, h.copied.length, h.of('draft-mailto').length], [0, 0, 0, 0]);
  assert.equal(h.room.scene(null).live, M.REPLY_SECRET);
  t.value = '괜찮은 글'; h.fire(t, 'input');
  assert.equal(warn.hidden, true);
  assert.ok([...h.host.querySelectorAll('[data-ar-guard]')].every(b => !b.disabled));
});

test('복사와 메일 앱: 보이는 글을 복사하고, 고친 글은 저장한 뒤 본체가 연다. 복사 실패도 알린다', async () => {
  const h = await opened({ 'draft-edit': a => { h.set(SNAP({ drafts: [D(2, { replyText: a.replyText, mailto: { url: 'mailto:hana@shop.example?subject=Re&body=new', body: true } })] })); return { ok: true }; } });
  await h.room.handle({ act: 'ar-copy', arg: ID(2), fields: { ['ar-reply:' + ID(2)]: '고친 글' } });
  assert.deepEqual([h.copied, h.of('draft-edit').length], [['고친 글'], 0]);
  await h.room.handle({ act: 'ar-mail', arg: ID(2), fields: { ['ar-reply:' + ID(2)]: '고친 글' } });
  assert.deepEqual(h.of('draft-edit')[0][1], { draftId: ID(2), replyText: '고친 글' });
  assert.deepEqual(h.of('draft-mailto').map(c => c[1]), [{ draftId: ID(2) }]);
  assert.deepEqual(h.copied, ['고친 글', '고친 글']);
  const no = await opened({}, SNAP(), { copyOk: false });
  await no.room.handle({ act: 'ar-copy', arg: ID(2) });
  assert.match(no.room.scene(null).live, /복사하지 못했습니다/);
  // 주소가 없는 글과 SNS에는 메일 단추가 없다
  await no.room.handle({ act: 'ar-pick', arg: ID(1) }); no.draw();
  assert.equal(no.host.querySelector('[data-fx-act="ar-mail"]'), null);
  await no.room.handle({ act: 'ar-mail', arg: ID(1) });
  assert.equal(no.of('draft-mailto').length, 0);
});

test('안전: 고친 글에 약속 경고가 새로 붙으면 메일 앱도 보냄 표시도 하지 않고 멈춘다', async () => {
  for (const act of ['ar-mail', 'ar-sent', 'ar-ok']) {
    const h = await opened({ 'draft-edit': a => { h.set(SNAP({ drafts: [D(2, { replyText: a.replyText, safetyWarning: true })] })); return { ok: true }; } });
    const p = { act, arg: ID(2), fields: { ['ar-reply:' + ID(2)]: '10% 할인해 드리겠습니다.' } };
    await h.room.handle(p);
    assert.deepEqual([h.of('draft-edit').length, h.of('draft-status').length, h.of('draft-mailto').length], [1, 0, 0], act);
    assert.match(h.room.scene(null).live, /확인할 약속/);
    await h.room.handle(p);
    assert.equal(h.of('draft-status').length + h.of('draft-mailto').length, 1, '경고를 본 뒤 다시 누르면 한다');
  }
});

test('상태: 보냄 · 확인함 · 숨기기 · 다시 꺼내기 · 지우기를 보내고, 보낸 글은 잠긴다', async () => {
  const h = await opened();
  await h.room.handle({ act: 'ar-sent', arg: ID(2) });
  await h.room.handle({ act: 'ar-ok', arg: ID(1) });
  await h.room.handle({ act: 'ar-hide', arg: ID(1) });
  assert.deepEqual(h.of('draft-status').map(c => c[1]), [{ draftId: ID(2), status: 'sent' }, { draftId: ID(1), status: 'approved' }, { draftId: ID(1), status: 'dismissed' }]);
  h.set(SNAP({ drafts: [D(2, { status: 'sent' }), D(1, { status: 'dismissed' })] })); await h.room.reload(); h.draw();
  assert.equal(h.host.querySelector('.ar-reply').readOnly, true);
  assert.equal(h.host.querySelector('[data-fx-act="ar-save"]'), null);
  assert.match(h.host.querySelector('.ar-hiddenbtn').textContent, /숨긴 글 1건/);
  await h.room.handle({ act: 'ar-hidden' }); h.draw();
  assert.equal(h.host.querySelector('.ar-compose'), null);
  await h.room.handle({ act: 'ar-unhide', arg: ID(1) });
  assert.deepEqual(h.of('draft-edit').at(-1)[1], { draftId: ID(1), replyText: D(1).replyText }, '확인 대기로 돌아온다');
  await h.room.handle({ act: 'ar-hidden' });
  await h.room.handle({ act: 'ar-remove', arg: ID(1) });
  assert.deepEqual(h.of('draft-remove')[0][1], { draftId: ID(1) });
  await h.room.handle({ act: 'ar-remove', arg: ID(2) });
  assert.equal(h.of('draft-remove').length, 1, '숨기지 않은 글은 바로 지우지 않는다');
});

test('설정: 메일의 주기 · 말투 · 서명 · 줄을 고쳐 한 번에 저장한다. 벗어난 주기는 보내지 않는다', async () => {
  const h = await opened({ 'mail-settings': a => { const n = SNAP(); Object.assign(n.list.mail, a); h.set(n); return { ok: true }; } });
  await h.room.handle({ act: 'ar-settings' }); h.draw();
  assert.deepEqual([...h.host.querySelectorAll('[data-fx-act="ar-every"]')].map(b => b.textContent), ['1시간마다', '30분마다', '3시간마다', '직접 입력']);
  await h.room.handle({ act: 'ar-on', arg: 'off' });
  await h.room.handle({ act: 'ar-tone', arg: 'formal' });
  await h.room.handle({ act: 'ar-every', arg: 'custom' }); h.draw();
  assert.match(h.host.querySelector('.ar-tdesc').textContent, /차분하고 단정한/);
  await h.room.handle({ act: 'ar-rule-add', fields: { 'ar-rule-mail': '반말 금지' } });
  await h.room.handle({ act: 'ar-rule-remove', arg: '0', fields: { 'ar-rule-mail': '' } });
  for (const bad of ['14', '1441', 'x', '']) await h.room.handle({ act: 'ar-set-save', fields: { 'ar-minutes-mail': bad } });
  await h.room.handle({ act: 'ar-set-save', fields: { 'ar-minutes-mail': '90', 'ar-signature': KEY } });
  assert.equal(h.of('mail-settings').length, 0);
  await h.room.handle({ act: 'ar-set-save', fields: { 'ar-minutes-mail': '90', 'ar-signature': ' 하나 ' } });
  assert.deepEqual(h.of('mail-settings')[0][1], { on: false, intervalMinutes: 90, tone: 'formal', signature: '하나', rules: ['반말 금지'] });
  assert.match(h.room.scene(null).live, /설정을 저장했습니다/);
});

test('설정: SNS는 서명 없이 저장하고, 페이지를 등록 · 켜고 끄기 · 삭제한다', async () => {
  const h = await opened();
  await h.room.handle({ act: 'ar-tab', arg: 'sns' });
  await h.room.handle({ act: 'ar-settings' }); h.draw();
  assert.equal(h.host.querySelector('[data-fx-f="ar-signature"]'), null);
  assert.equal(h.host.querySelector('[data-fx-f="ar-minutes-sns"]').value, '45');
  await h.room.handle({ act: 'ar-every', arg: '180' });
  await h.room.handle({ act: 'ar-set-save', fields: {} });
  assert.deepEqual(h.of('sns-settings')[0][1], { on: false, intervalMinutes: 180, tone: 'formal', rules: [] });
  await h.room.handle({ act: 'ar-page-add', fields: { 'ar-page-platform': 'youtube', 'ar-page-label': '', 'ar-page-handle': '@a' } });
  assert.equal(h.of('sns-page-add').length, 0);
  await h.room.handle({ act: 'ar-page-add', fields: { 'ar-page-platform': 'youtube', 'ar-page-label': '채널', 'ar-page-handle': '@a' } });
  assert.deepEqual(h.of('sns-page-add')[0][1], { platform: 'youtube', label: '채널', handle: '@a' });
  await h.room.handle({ act: 'ar-page-toggle', arg: PAGE.id });
  await h.room.handle({ act: 'ar-page-remove', arg: PAGE.id });
  assert.deepEqual([h.of('sns-page-toggle')[0][1], h.of('sns-page-remove')[0][1]], [{ pageId: PAGE.id, active: false }, { pageId: PAGE.id }]);
});

test('지금 확인하기: 고른 채널을 보내고 본체의 안내를 그대로 알린다. 쓰는 중이면 다시 읽기를 건다', async () => {
  const h = await opened({ 'check-now': { ok: true, notice: backend.NOTICE.mailOff } }, SNAP({ running: true }));
  assert.ok(h.timers.length > 0);
  const before = h.of('snap').length; h.timers.at(-1)(); await flush();
  assert.equal(h.of('snap').length, before + 1);
  await h.room.handle({ act: 'ar-check' });
  assert.deepEqual(h.of('check-now')[0][1], { channel: 'mail' });
  assert.equal(h.room.scene(null).live, backend.NOTICE.mailOff);
});

test('다시 쓰기: 쓰지 못한 글을 같은 내용으로 다시 맡기고 옛 줄을 뺀다', async () => {
  const h = await opened({}, SNAP({ drafts: [D(4, { status: 'failed', replyText: '', mailto: null })] }));
  assert.equal(h.host.querySelector('.ar-reply'), null);
  await h.room.handle({ act: 'ar-retry', arg: ID(4) });
  assert.deepEqual(h.of('draft-create')[0][1], { channel: 'mail', sender: D(4).sender, incomingText: D(4).incomingText, subject: '납품 문의' });
  assert.deepEqual(h.of('draft-remove')[0][1], { draftId: ID(4) });
});

test('로그인과 경합: 거절되면 문의와 쓰던 글을 바로 비우고, 앞 방의 늦은 답은 버린다', async () => {
  for (const code of ['NOT_ALLOWED', 'AUTH_CHANGED', 'SIGN_IN_REQUIRED', 'FORBIDDEN']) {
    const h = await opened({ 'check-now': { ok: false, code } });
    await h.room.handle({ act: 'ar-check', fields: { ['ar-reply:' + ID(2)]: '쓰던 글' } }); h.draw();
    assert.equal(h.room.scene(null).stage, 'error');
    assert.ok(!h.host.textContent.includes('김하나'), code);
    h.set(SNAP()); await h.room.reload();
    assert.equal(h.room.scene(null).detail.text, D(2).replyText);
  }
  let give;
  const room = createAutoReplyRoom({ api: { featureSnapshot: (f, d) => (d === 'a' ? new Promise(r => { give = r; }) : Promise.resolve(SNAP({ drafts: [] }))) }, setTimer: () => 0, clearTimer: () => {} });
  room.open('a'); room.close(); room.open('b'); await flush();
  give(SNAP()); await flush();
  assert.equal(room.scene(null).items.length, 0);
});

test('본체 연결: 본체가 받는 열한 동작의 이름이 화면과 같다', async () => {
  const src = fs.readFileSync(new URL('../src/preload.cjs', import.meta.url), 'utf8');
  for (const a of ['mail-settings', 'sns-settings', 'sns-page-add', 'sns-page-toggle', 'sns-page-remove', 'draft-create', 'draft-edit', 'draft-status', 'draft-remove', 'draft-mailto', 'check-now']) {
    assert.ok(src.includes(`action==='${a}'`), a);
    assert.ok(fs.readFileSync(new URL('../renderer/office-auto-reply-room.mjs', import.meta.url), 'utf8').includes(`'${a}'`), a);
  }
});

test('화면 문구: 가운뎃점, 줄표, 절대 경로, 개발자 말이 없고 글은 textContent로만 넣는다', async () => {
  const texts = [];
  const take = h => { h.draw(); const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 3) texts.push(c.textContent); else { for (const k of ['placeholder', 'aria-label']) texts.push(c.getAttribute?.(k) || c[k] || ''); walk(c); } } }; walk(h.host); };
  for (const drafts of [[], SNAP().drafts, [D(1, { status: 'writing', replyText: '' })], [D(1, { status: 'failed', replyText: '' })], [D(1, { status: 'sent' })]]) for (const tab of ['mail', 'sns']) {
    const h = await opened({}, SNAP({ drafts: drafts.map(d => ({ ...d, channel: tab })) }));
    await h.room.handle({ act: 'ar-tab', arg: tab }); take(h);
    await h.room.handle({ act: 'ar-compose', arg: 'open' }); take(h);
    await h.room.handle({ act: 'ar-settings' }); await h.room.handle({ act: 'ar-every', arg: 'custom' }); take(h);
  }
  for (const s of [null, { ok: false }, SNAP({ broken: true })]) texts.push(...M.replyHeadline(s));
  texts.push(...['VALUE', 'LIMIT', 'AI', 'COLLECT', 'NO_CLI', 'LOGIN', 'STORAGE', 'PAGE_OFF', 'SENT', 'SECRET_DETECTED', 'NO_ADDRESS', 'OPEN_FAILED', 'LOCKED', 'INVALID_TRANSITION', 'x'].map(c => M.replyCodeSay(c)), M.replyCodeSay('LIMIT', 'sns-page-add'));
  const all = texts.join('\n');
  assert.ok(all.length > 2000);
  for (const bad of ['·', '—', 'JSON', '프롬프트', '토큰', '노드', '파서', 'API', 'null', 'undefined']) assert.ok(!all.includes(bad), bad);
  assert.ok(!/[A-Z]:\\|\/Users\//.test(all));
  for (const f of ['view', 'room', 'model']) {
    const code = fs.readFileSync(new URL(`../renderer/office-auto-reply-${f}.mjs`, import.meta.url), 'utf8');
    assert.ok(!/innerHTML|insertAdjacentHTML/.test(code));
    const bare = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/[·—]/.test(bare), f + ': 주석 밖의 글에 가운뎃점과 줄표가 없다');
  }
});

/* ── REM-U1 회귀 ── */
const later = () => { let give; const p = new Promise(r => { give = r; }); return [p, v => give(v)]; };
const EDIT = text => ({ ['ar-reply:' + ID(2)]: text });

test('REM-U1 P0-1: 복사를 기다리는 사이 로그인이 바뀌면 복사 알림을 하지 않는다', async () => {
  for (const act of ['ar-mail', 'ar-copy']) {
    const [wait, give] = later();
    const h = await opened({}, SNAP({ running: true }), { copy: () => wait });
    const p = h.room.handle({ act, arg: ID(2) }); await flush();
    h.set({ ok: false, code: 'AUTH_CHANGED' }); await h.room.reload();
    assert.equal(h.room.scene(null).stage, 'error');
    give(true); await p; await flush();
    assert.deepEqual([h.of('draft-mailto').length, h.room.scene(null).live], [act === 'ar-mail' ? 1 : 0, ''], act);
  }
  // 늦게 온 성공 답도 새 화면에 알리지 않는다
  const [wait, give] = later();
  const h = await opened({ 'draft-mailto': () => wait });
  const p = h.room.handle({ act: 'ar-mail', arg: ID(2) }); await flush();
  h.set({ ok: false, code: 'SIGN_IN_REQUIRED' }); await h.room.reload();
  give({ ok: true, body: true }); await p;
  assert.deepEqual([h.room.scene(null).live, h.room.busy()], ['', null]);
});

test('메일 앱: 본체가 연 결과를 그대로 알린다. 열지 못하면 복사해 둔 것을 알린다', async () => {
  const say = async (answer, opts) => { const h = await opened({ 'draft-mailto': answer }, SNAP(), opts); await h.room.handle({ act: 'ar-mail', arg: ID(2) }); assert.equal(h.copied.length, 1); return h.room.scene(null).live; };
  assert.match(await say({ ok: true, body: true }), /^메일 앱에 답장을 넘겼습니다\./);
  assert.match(await say({ ok: true, body: false }), /받는 사람과 제목만 넘겼습니다/);
  for (const code of ['NO_ADDRESS', 'OPEN_FAILED']) assert.equal(await say({ ok: false, code }), M.replyCodeSay(code) + ' 답장은 복사해 두었으니 쓰시는 메일에 붙여 넣어 주세요.');
  assert.match(await say({ ok: false, code: 'VALUE' }), /^메일 앱을 열지 못했습니다\./, '본체가 모르는 동작이라고 해도 정직하게 알린다');
  assert.match(await say({ ok: false, code: 'OPEN_FAILED' }, { copyOk: false }), /직접 골라 복사해/);
  for (const code of ['NO_ADDRESS', 'OPEN_FAILED', 'LOCKED', 'INVALID_TRANSITION']) assert.notEqual(M.replyCodeSay(code), M.replyCodeSay('x'), code);
});

test('REM-U1 P1-1: 저장한 글을 다시 읽어 확인하지 못하면 메일 앱, 보냄, 확인함으로 넘어가지 않고 쓰던 글이 남는다', async () => {
  for (const act of ['ar-mail', 'ar-sent', 'ar-ok']) for (const after of [{ ok: false }, SNAP()]) {
    const h = await opened({ 'draft-edit': () => { h.set(after); return { ok: true }; } });
    await h.room.handle({ act, arg: ID(2), fields: EDIT('고친 답장') });
    assert.deepEqual([h.of('draft-edit').length, h.of('draft-mailto').length, h.of('draft-status').length, h.copied.length], [1, 0, 0, 0], act);
    const sc = h.room.scene(null);
    assert.match(sc.live, /다시 확인하지 못했습니다/);
    assert.equal(sc.detail.text, '고친 답장');
  }
  // 본체가 앞뒤 빈칸과 줄바꿈을 다듬은 것은 같은 글이다
  const h = await opened({ 'draft-edit': a => { h.set(SNAP({ drafts: [D(2, { replyText: a.replyText.replace(/\r\n?/g, '\n').trim() })] })); return { ok: true }; } });
  await h.room.handle({ act: 'ar-ok', arg: ID(2), fields: EDIT(' 첫 줄\r\n둘째 줄 ') });
  assert.equal(h.of('draft-status').length, 1);
});

test('REM-U1 P1-4: 설정을 저장하는 사이 바꾼 값은 지우지 않는다. 바꾸지 않았으면 저장한 값으로 정리한다', async () => {
  const [wait, give] = later();
  const h = await opened({ 'mail-settings': () => wait });
  await h.room.handle({ act: 'ar-settings' });
  await h.room.handle({ act: 'ar-tone', arg: 'formal' });
  const p = h.room.handle({ act: 'ar-set-save', fields: {} });
  await h.room.handle({ act: 'ar-tone', arg: 'concise_polite' });
  await h.room.handle({ act: 'ar-on', arg: 'off', fields: { 'ar-signature': '새 서명' } });
  const snap = SNAP(); snap.list.mail.tone = 'formal'; h.set(snap);
  give({ ok: true }); await p;
  const s = h.room.scene(null);
  assert.deepEqual([s.settings.tone, s.settings.on, s.settings.signature], ['concise_polite', false, '새 서명']);
  assert.match(s.live, /남겨 두었으니 다시 저장/);
  assert.equal(h.of('mail-settings')[0][1].tone, 'formal');
  const k = await opened({ 'mail-settings': a => { const n = SNAP(); Object.assign(n.list.mail, a); k.set(n); return { ok: true }; } });
  await k.room.handle({ act: 'ar-settings' }); k.draw();
  await k.room.handle({ act: 'ar-set-save', fields: { 'ar-signature': ' 하나 ' } });
  assert.equal(k.room.scene(null).settings.signature, '하나');
});

test('REM-U1 P1-5: 다시 꺼내면 확인 대기로, 보낸 글은 보냄으로, 확인했던 글은 확인함으로 돌아온다. 본체도 받는다', async () => {
  const of = (patch, hide) => ({ patch: { status: 'dismissed', ...patch }, hide });
  for (const [c, want] of [[of({}), ['draft-edit', { draftId: ID(1), replyText: D(1).replyText }]], [of({ wasSent: true }), ['draft-status', { draftId: ID(1), status: 'sent' }]], [of({}, 'approved'), ['draft-status', { draftId: ID(1), status: 'approved' }]]]) {
    const h = await opened({}, SNAP({ drafts: [D(1, c.hide ? { status: c.hide } : c.patch)] }));
    if (c.hide) { await h.room.handle({ act: 'ar-hide', arg: ID(1) }); h.set(SNAP({ drafts: [D(1, c.patch)] })); await h.room.reload(); }
    await h.room.handle({ act: 'ar-hidden' });
    await h.room.handle({ act: 'ar-unhide', arg: ID(1) });
    assert.deepEqual(h.calls.filter(x => x[0].startsWith('draft-')).at(-1), want);
    assert.equal(h.room.scene(null).showHidden, false);
  }
  const src = fs.readFileSync(new URL('../src/office-feature-auto-reply.cjs', import.meta.url), 'utf8');
  assert.match(src, /edited: true, status: 'pending'/, '같은 글을 다시 저장하면 확인 대기가 된다');
});

test('REM-U1 P1-6: 숨긴 글 보기는 채널마다 따로다. 메일 초안 답이 SNS의 숨긴 글 목록을 닫지 않는다', async () => {
  const [wait, give] = later();
  const h = await opened({ 'draft-create': () => wait });
  const p = h.room.handle({ act: 'ar-create', fields: { 'ar-sender-mail': '나', 'ar-incoming-mail': '글' } });
  await h.room.handle({ act: 'ar-tab', arg: 'sns' });
  await h.room.handle({ act: 'ar-hidden' });
  give({ ok: true, draft: { id: ID(5) } }); await p;
  assert.equal(h.room.scene(null).showHidden, true);
  await h.room.handle({ act: 'ar-tab', arg: 'mail' });
  assert.equal(h.room.scene(null).showHidden, false);
  await h.room.handle({ act: 'ar-tab', arg: 'sns' });
  assert.equal(h.room.scene(null).showHidden, true);
});

test('REM-U1 P2-2: 이모지도 글자 수로 센다. 칸은 한도까지 들어가고 화면 셈과 보내기 검사가 같다', async () => {
  const h = await opened();
  await h.room.handle({ act: 'ar-compose', arg: 'open' }); h.draw();
  const inc = h.host.querySelector('[data-fx-f="ar-incoming-mail"]'), t = h.host.querySelector('.ar-reply');
  assert.ok(inc.maxLength >= 3000 * 2 && t.maxLength >= 2000 * 2);
  t.value = '😀'.repeat(2000); h.fire(t, 'input');
  assert.equal(h.host.querySelector('.ar-count').textContent, '2000 / 2000');
  await h.room.handle({ act: 'ar-create', fields: { 'ar-sender-mail': '나', 'ar-incoming-mail': '😀'.repeat(3000) } });
  assert.equal(h.of('draft-create').length, 1);
  await h.room.handle({ act: 'ar-compose', arg: 'open' });
  await h.room.handle({ act: 'ar-create', fields: { 'ar-sender-mail': '나', 'ar-incoming-mail': '😀'.repeat(3001) } });
  assert.equal(h.of('draft-create').length, 1);
});

test('미학 03: 받은 글은 인용, 답장은 고칠 수 있는 칸으로 갈리고 칸 높이가 낮다', async () => {
  const h = await opened();
  assert.equal(h.host.querySelector('.ar-lab').textContent, '답장 초안 (바로 고칠 수 있습니다)');
  const css = fs.readFileSync(new URL('../renderer/office-auto-reply.css', import.meta.url), 'utf8');
  assert.match(css, /\.ar-in\{[^}]*border-left:2px solid[^}]*background:#060605/);
  assert.match(css, /\.ar-reply\{[^}]*min-height:148px/);
  assert.match(css, /\.ar-reply:focus\{border-color:var\(--gold\)/);
});

/* ── REM-R2 회귀 ── */
/* 판 읽기를 손으로 풀어 주는 방 */
function slow(answers = {}, first = SNAP()) {
  const gives = [], calls = [], copied = [], st = { hold: false, snap: first, copy: null };
  const api = { featureSnapshot: () => (st.hold ? new Promise(r => gives.push(r)) : Promise.resolve(st.snap)),
    featureAction: (f, d, action, args) => { calls.push([action, args]); const a = answers[action]; return Promise.resolve(typeof a === 'function' ? a(args) : a ?? { ok: true }); } };
  const room = createAutoReplyRoom({ api, copy: t => { copied.push(t); return st.copy || Promise.resolve(true); }, setTimer: () => 0, clearTimer: () => {} });
  return { room, gives, calls, copied, st, of: a => calls.filter(c => c[0] === a) };
}

test('REM-R2-U1 P1-2: 초안을 맡긴 뒤 판을 다 읽을 때까지 잠그고, 그사이 새로 적은 칸은 지우지 않는다', async () => {
  const h = slow({ 'draft-create': { ok: true, queued: true } });
  h.room.open('mkt001'); await flush();
  await h.room.handle({ act: 'ar-compose', arg: 'open' });
  h.st.hold = true;
  const p = h.room.handle({ act: 'ar-create', fields: { 'ar-sender-mail': '나', 'ar-incoming-mail': '첫 글' } }); await flush();
  assert.equal(h.room.busy(), 'draft-create', '답은 왔지만 판을 읽는 중이다');
  await h.room.handle({ act: 'ar-create', fields: { 'ar-sender-mail': '나', 'ar-incoming-mail': '둘째 글' } });
  assert.equal(h.of('draft-create').length, 1);
  h.gives[0](SNAP()); await p;
  const c = h.room.scene(null).compose;
  assert.deepEqual([c.open, c.incoming, c.sender, h.room.busy()], [true, '둘째 글', '', null]);
  // 칸이 잠긴 채 그려진다
  const [wait, give] = later();
  const v = await opened({ 'draft-create': () => wait });
  await v.room.handle({ act: 'ar-compose', arg: 'open' });
  const q = v.room.handle({ act: 'ar-create', fields: { 'ar-sender-mail': '나', 'ar-incoming-mail': '글' } }); await flush(); v.draw();
  assert.equal(v.host.querySelector('[data-fx-f="ar-incoming-mail"]').readOnly, true);
  give({ ok: true, queued: true }); await q;
  assert.equal(v.room.scene(null).compose.open, false);
});

test('REM-R2-U1 P1-3: 저장, 복사, 메일 앱 열기는 한 잠금이라 사이에 같은 초안을 다시 저장하지 못한다', async () => {
  const [wait, give] = later();
  const h = slow({ 'draft-edit': a => { h.st.snap = SNAP({ drafts: [D(2, { replyText: a.replyText })] }); return { ok: true }; }, 'draft-mailto': { ok: true, body: true } });
  h.room.open('mkt001'); await flush();
  h.st.copy = wait;
  const p = h.room.handle({ act: 'ar-mail', arg: ID(2), fields: EDIT('확정 글') }); await flush();
  assert.deepEqual([h.copied, h.room.busy()], [['확정 글'], 'draft-mailto']);
  await h.room.handle({ act: 'ar-save', arg: ID(2), fields: EDIT('다른 글') });
  await h.room.handle({ act: 'ar-copy', arg: ID(2) });
  assert.deepEqual([h.of('draft-edit').length, h.copied.length, h.of('draft-mailto').length], [1, 1, 1]);
  give(true); await p;
  assert.deepEqual([h.of('draft-mailto').length, h.room.busy()], [1, null]);
  // 중간에 멈춰도 잠금은 풀린다
  const s = await opened({ 'draft-edit': { ok: false, code: 'STORAGE' } });
  for (const act of ['ar-mail', 'ar-sent', 'ar-ok']) { await s.room.handle({ act, arg: ID(2), fields: EDIT('x') }); assert.equal(s.room.busy(), null, act); }
});

test('REM-R2-U1 P1-4: 페이지 등록을 기다리는 동안 세 칸을 잠그고, 보낸 때와 같은 칸만 비운다', async () => {
  const [wait, give] = later();
  const h = await opened({ 'sns-page-add': () => wait });
  await h.room.handle({ act: 'ar-tab', arg: 'sns' }); await h.room.handle({ act: 'ar-settings' });
  const p = h.room.handle({ act: 'ar-page-add', fields: { 'ar-page-platform': 'x', 'ar-page-label': '가게', 'ar-page-handle': '@a' } }); await flush(); h.draw();
  const f = k => h.host.querySelector(`[data-fx-f="ar-page-${k}"]`);
  assert.deepEqual([f('label').readOnly, f('handle').readOnly, f('platform').disabled], [true, true, true]);
  await h.room.handle({ act: 'ar-tone', arg: 'formal', fields: { 'ar-page-label': '새 가게', 'ar-page-handle': '@a' } });
  give({ ok: true }); await p;
  const pg = h.room.scene(null).settings.page;
  assert.deepEqual([pg.label, pg.handle], ['새 가게', '']);
});

test('REM-R2-U1 P1-5: 저장한 서명과 규칙을 다시 확인하기 전에는 편집본을 버리지 않는다. 접었다 펴도 남는다', async () => {
  for (const after of ['lost', 'old', 'rules']) {
    const h = await opened({ 'mail-settings': () => { const n = SNAP(); if (after === 'rules') n.list.mail.signature = '새 서명'; h.set(after === 'lost' ? { ok: false } : n); return { ok: true }; } });
    await h.room.handle({ act: 'ar-settings' }); h.draw();
    await h.room.handle({ act: 'ar-rule-add', fields: { 'ar-rule-mail': '반말 금지' } });
    await h.room.handle({ act: 'ar-set-save', fields: { 'ar-signature': '새 서명', 'ar-rule-mail': '' } });
    assert.match(h.room.scene(null).live, /다시 확인하지 못했습니다/);
    await h.room.handle({ act: 'ar-settings' }); await h.room.handle({ act: 'ar-settings' });
    const s = h.room.scene(null).settings;
    assert.deepEqual([s.signature, s.rules], ['새 서명', ['할인 약속 금지', '반말 금지']], after);
    // 저장한 값이 다시 읽히면 편집본을 걷고 본체의 값을 따른다
    const n = SNAP(); Object.assign(n.list.mail, { signature: '새 서명', rules: ['할인 약속 금지', '반말 금지'] }); h.set(n); await h.room.reload();
    const m = SNAP(); Object.assign(m.list.mail, { signature: '나중 서명' }); h.set(m); await h.room.reload();
    assert.equal(h.room.scene(null).settings.signature, '나중 서명');
  }
});

test('REM-R2-U1 P1-6: 숨긴 글은 원래 상태로 돌아오고, 쓰지 못한 글도 다시 꺼낼 수 있다', async () => {
  const run = async (patch, answers = {}) => {
    const h = await opened(answers, SNAP({ drafts: [D(1, { status: 'dismissed', ...patch })] }));
    await h.room.handle({ act: 'ar-hidden' }); h.draw();
    assert.ok(h.host.querySelector('[data-fx-act="ar-unhide"]'));
    await h.room.handle({ act: 'ar-unhide', arg: ID(1) });
    assert.equal(h.room.busy(), null);
    return h.calls.filter(c => c[0].startsWith('draft-')).map(c => c[1].status || c[0]);
  };
  for (const s of ['pending', 'approved', 'sent', 'failed']) assert.deepEqual(await run({ prevStatus: s }), [s]);
  assert.deepEqual(await run({ replyText: '' }), ['failed']);
  const no = code => ({ 'draft-status': { ok: false, ...(code ? { code } : {}) } });
  assert.deepEqual(await run({ prevStatus: 'pending' }, no('INVALID_TRANSITION')), ['pending', 'draft-edit']);
  assert.deepEqual(await run({ prevStatus: 'pending' }, no('VALUE')), ['pending', 'draft-edit']);
  assert.deepEqual(await run({ prevStatus: 'pending' }, no('')), ['pending'], '답이 끊긴 것은 거절이 아니다');
  assert.deepEqual(await run({ prevStatus: 'failed', replyText: '' }, no('VALUE')), ['failed']);
  assert.deepEqual(await run({ prevStatus: 'writing' }), ['draft-edit']);
});

test('REM-R2-U1 P2-2와 P2-3: 연결 안내, 그리고 모든 칸의 한도를 글자 수로 요청 전에 막는다', async () => {
  const off = SNAP(); off.list.mail.on = false;
  for (const s of [SNAP(), off]) assert.equal(M.replySummary(s, 'mail').check, '메일함 연결 필요');
  const face = n => '😀'.repeat(n);
  const h = await opened();
  const create = f => h.room.handle({ act: 'ar-create', fields: { 'ar-sender-mail': '나', 'ar-subject-mail': '', 'ar-incoming-mail': '글', ...f } });
  for (const [k, n, say] of [['sender', 120, '보낸 사람은 120자'], ['subject', 200, '제목은 200자'], ['incoming', 3000, '받은 글은 3000자']]) {
    await create({ [`ar-${k}-mail`]: face(n + 1) });
    assert.ok(h.room.scene(null).live.startsWith(say), k);
  }
  assert.equal(h.of('draft-create').length, 0);
  await create({ 'ar-sender-mail': face(120), 'ar-subject-mail': face(200) });
  assert.equal(h.of('draft-create').length, 1);
  await h.room.handle({ act: 'ar-save', arg: ID(2), fields: EDIT(face(2001)) });
  assert.match(h.room.scene(null).live, /답장은 2000자/);
  await h.room.handle({ act: 'ar-settings' }); h.draw();
  await h.room.handle({ act: 'ar-set-save', fields: { 'ar-signature': face(121) } });
  assert.match(h.room.scene(null).live, /서명은 120자/);
  await h.room.handle({ act: 'ar-tab', arg: 'sns' });
  for (const [l, a, say] of [[face(61), '@a', /페이지 이름은 60자/], ['가게', face(101), /계정은 100자/]]) { await h.room.handle({ act: 'ar-page-add', fields: { 'ar-page-label': l, 'ar-page-handle': a } }); assert.match(h.room.scene(null).live, say); }
  assert.deepEqual([h.of('draft-edit').length, h.of('mail-settings').length, h.of('sns-page-add').length], [0, 0, 0]);
});

test('REM-R2-U2 P0-1: 뒤에 떠난 조회가 있어도 먼저 온 거절로 곧바로 비운다', async () => {
  const h = slow(); h.room.open('mkt001'); await flush();
  h.st.hold = true;
  const all = [h.room.reload(), h.room.reload()];
  h.gives[0]({ ok: false, code: 'AUTH_CHANGED' }); await flush();
  assert.equal(h.room.scene(null).stage, 'error');
  h.gives[1](SNAP()); await Promise.all(all);
  assert.equal(h.room.scene(null).stage, 'error', '앞 계정 때 떠난 조회가 화면을 되살리지 않는다');
});

/* ── REM-R3-UI ── */
test('REM-R3-UI P0-2: 본체가 로그인을 확인한 뒤에만 복사한다. 거절되면 클립보드에 쓰지 않는다', async () => {
  for (const code of ['AUTH_CHANGED', 'NOT_ALLOWED', 'FORBIDDEN', 'SIGN_IN_REQUIRED']) {
    const h = await opened({ 'draft-mailto': { ok: false, code } });
    await h.room.handle({ act: 'ar-mail', arg: ID(2) });
    assert.deepEqual([h.copied, h.room.scene(null).stage, h.room.busy()], [[], 'error', null], code);
    const s = await opened({ 'draft-mailto': () => { s.set({ ok: false, code }); return { ok: true, body: true }; } });
    await s.room.handle({ act: 'ar-mail', arg: ID(2) });
    assert.deepEqual(s.copied, [], '바로 뒤 조회의 거절도 같다');
  }
  const order = [], h = await opened({ 'draft-mailto': () => { order.push('mail'); return { ok: false, code: 'OPEN_FAILED' }; } }, SNAP(), { copy: async () => { order.push('copy'); return true; } });
  await h.room.handle({ act: 'ar-mail', arg: ID(2) });
  assert.deepEqual([order, h.room.busy()], [['mail', 'copy'], null]);
  const lost = await opened({ 'draft-mailto': { ok: false } });
  await lost.room.handle({ act: 'ar-mail', arg: ID(2) });
  assert.deepEqual([lost.copied, /직접 골라 복사/.test(lost.room.scene(null).live)], [[], true], '답을 받지 못하면 로그인을 확인하지 못한 것이다');
});

test('REM-R3-UI P1-1: 고친 글을 저장한 뒤 다시 읽지 못했으면, 같은 글인지 확인할 때까지 이어 가지 않는다', async () => {
  const A = D(2).replyText;
  const start = async () => { const h = await opened({ 'draft-edit': () => { h.set({ ok: false }); return { ok: true }; } }); await h.room.handle({ act: 'ar-save', arg: ID(2), fields: EDIT('고친 글 B') }); return h; };
  const stored = (patch = {}) => SNAP({ drafts: [D(2, { replyText: '고친 글 B', ...patch })] });
  const went = h => h.of('draft-mailto').length + h.of('draft-status').length + h.copied.length;
  for (const act of ['ar-mail', 'ar-sent', 'ar-ok']) {
    // 아직도 읽지 못한다
    const h = await start();
    await h.room.handle({ act, arg: ID(2), fields: EDIT(A) });
    assert.deepEqual([went(h), h.room.busy(), /다시 확인하지 못했습니다/.test(h.room.scene(null).live)], [0, null, true], act);
    // 화면의 글 A와 저장된 글 B가 다르다. 화면의 글을 남기고 멈춘다
    h.set(stored());
    await h.room.handle({ act, arg: ID(2), fields: EDIT(A) });
    assert.deepEqual([went(h), h.room.scene(null).detail.text, h.of('draft-edit').length], [0, A, 1], act);
    // 같은 글이면 다시 저장하지 않고 이어 간다
    const s = await start();
    s.set(stored());
    await s.room.handle({ act, arg: ID(2), fields: EDIT('고친 글 B') });
    assert.deepEqual([s.of('draft-edit').length, went(s)], [1, act === 'ar-mail' ? 2 : 1], act);
    if (act === 'ar-mail') assert.deepEqual(s.copied, ['고친 글 B']);
    // 새 판에서 처음 보는 약속 경고가 있으면 멈춘다
    const w = await start();
    w.set(stored({ safetyWarning: true }));
    await w.room.handle({ act, arg: ID(2), fields: EDIT('고친 글 B') });
    assert.deepEqual([went(w), /확인할 약속/.test(w.room.scene(null).live)], [0, true], act);
  }
});

test('REM-R3-BA P1-2: 쓰지 못한 글을 다시 써도 답장 받을 주소를 지킨다', async () => {
  const h = await opened({}, SNAP({ drafts: [D(1, { status: 'failed', replyText: '', sender: '폼 <form@site.example>', replyTo: 'buyer@shop.example' })] }));
  await h.room.handle({ act: 'ar-retry', arg: ID(1) });
  assert.equal(h.of('draft-create')[0][1].sender, '폼 <buyer@shop.example>');
});

/* ── 공식 메일 발송(12-04 후속 1번): 연결 줄, 보내기 칸과 확인 단계, 잠금, 보낸 기록 ── */
const MS = (connections = [], configured = { gmail: true, outlook: false }) => ({ mailSend: { available: true, configured, connections }, channels: { mail: { officialConsent: connections.some(c => !c.reconnect), mode: connections.length ? 'official_send' : 'draft_only', providers: connections.map(c => c.provider), connectedLabel: '' }, sns: { officialConsent: false, mode: 'draft_only', providers: [], connectedLabel: '' } } });
const GMAIL = [{ provider: 'gmail', address: 'office@example.test', connectedAt: NOW, reconnect: false }];
/* 본체가 실어 주는 승인 판본(초안 번호와 답장 글의 SHA-256) */
const HASH_OF = d => backend.approvalHashOf(d);
const OK_DRAFT = (patch = {}) => { const d = D(2, { status: 'approved', ...patch }); return { approvalHash: HASH_OF(d), ...d }; };
const act = (h, name, arg = '') => h.host.querySelector(`[data-fx-act="${name}"]${arg ? `[data-fx-arg="${arg}"]` : ''}`);

test('발송 연결 줄: 연결이 없으면 Gmail · Outlook 연결 링크, 설정이 없는 쪽은 본체에 묻지 않고 안내한다', async () => {
  const h = await opened({ 'channel-connect': () => ({ ok: true }) }, SNAP(MS()));
  const row = h.host.querySelector('.ar-sendrow');
  assert.ok(row, '메일 탭에 공식 발송 줄이 있다');
  assert.deepEqual([act(h, 'ar-send-connect', 'gmail').textContent, act(h, 'ar-send-connect', 'outlook').textContent], ['Gmail 발송 연결', 'Outlook 발송 연결']);
  assert.ok([...row.querySelectorAll('button')].every(b => b.className.includes('oss-link')), '연결은 링크 단추다');
  await h.room.handle({ act: 'ar-send-connect', arg: 'outlook' });
  assert.equal(h.of('channel-connect').length, 0);
  assert.match(h.room.scene(null).live, /Outlook 공식 발송 설정이 이 PC에 아직 없습니다/);
  await h.room.handle({ act: 'ar-send-connect', arg: 'gmail' });
  assert.deepEqual(h.of('channel-connect').map(c => c[1]), [{ channelId: 'mail', provider: 'gmail' }]);
  // SNS 탭에는 공식 발송 줄이 없다
  await h.room.handle({ act: 'ar-tab', arg: 'sns' }); h.draw();
  assert.equal(h.host.querySelector('.ar-sendrow'), null);
  // 본체가 발송 판을 주지 않으면 예전 화면 그대로다
  const old = await opened();
  assert.equal(old.host.querySelector('.ar-sendrow'), null);
});

test('발송 연결 줄: 연결되면 「공식 발송 연결됨 (Gmail, 주소)」와 연결 해제를 보이고, 끊긴 연결은 다시 연결을 권한다', async () => {
  const h = await opened({}, SNAP(MS(GMAIL)));
  assert.equal(h.host.querySelector('.ar-sendon').textContent, '공식 발송 연결됨 (Gmail, office@example.test)');
  assert.equal(act(h, 'ar-send-connect', 'gmail'), null);
  await h.room.handle({ act: 'ar-send-disconnect', arg: 'gmail' });
  assert.deepEqual(h.of('channel-disconnect').map(c => c[1]), [{ channelId: 'mail', provider: 'gmail' }]);
  const r = await opened({}, SNAP(MS([{ ...GMAIL[0], reconnect: true }])));
  assert.match(r.host.querySelector('.ar-sendoff').textContent, /다시 해야 합니다/);
  assert.equal(r.host.querySelector('.ar-sendbadge').textContent, '다시 연결 필요');
  assert.equal(act(r, 'ar-send-connect', 'gmail').textContent, '다시 연결', '다시 연결할 수 있다');
  assert.ok(act(r, 'ar-send-disconnect', 'gmail'), '연결 해제도 함께 있다');
});

test('보내기 칸: 확인함 메일 초안에만 받는 사람과 제목 칸, 흰 단추는 「공식 메일로 보내기」 하나다', async () => {
  const h = await opened({}, SNAP({ ...MS(GMAIL), drafts: [OK_DRAFT()] }));
  const to = h.host.querySelector('.ar-send-to'), subject = h.host.querySelector('.ar-send-subject');
  assert.deepEqual([to.value, subject.value], ['hana@shop.example', 'Re: 납품 문의']);
  assert.deepEqual([...h.host.querySelectorAll('.oss-pill')].map(b => b.textContent), ['공식 메일로 보내기']);
  assert.equal(act(h, 'ar-copy', ID(2)).className.includes('oss-ghost'), true, '복사는 테두리 단추로 남는다');
  // 확인 대기 초안, 연결이 없을 때, SNS 초안에는 보내기 칸이 없고 복사가 흰 단추다
  for (const snap of [SNAP({ ...MS(GMAIL), drafts: [D(2)] }), SNAP({ drafts: [OK_DRAFT()] }), SNAP({ ...MS(), drafts: [OK_DRAFT()] })]) {
    const x = await opened({}, snap);
    assert.equal(x.host.querySelector('.ar-sendform'), null);
    assert.deepEqual([...x.host.querySelectorAll('.oss-pill')].map(b => b.textContent), ['답장 복사']);
  }
  const sns = await opened({}, SNAP({ ...MS(GMAIL), drafts: [D(3, { channel: 'sns', pageId: PAGE.id, status: 'approved', mailto: null })] }));
  await sns.room.handle({ act: 'ar-tab', arg: 'sns' }); sns.draw();
  assert.equal(sns.host.querySelector('.ar-sendform'), null);
});

test('보내기 칸: 약속 경고나 빈자리가 남으면 단추를 끄고 까닭을 보이며, 눌러도 보내지 않는다', async () => {
  for (const [patch, why] of [[{ safetyWarning: true }, /확인할 약속/], [{ replyText: '담당자 「(이름을 알려 주세요)」가 연락드리겠습니다.' }, /빈자리/]]) {
    const h = await opened({}, SNAP({ ...MS(GMAIL), drafts: [OK_DRAFT(patch)] }));
    assert.equal(act(h, 'ar-send', ID(2)).disabled, true);
    assert.match(h.host.querySelector('.ar-sendblock').textContent, why);
    await h.room.handle({ act: 'ar-send', arg: ID(2) });
    await h.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
    assert.equal(h.of('draft-send').length, 0);
  }
});

test('보내기 흐름: 한 번 눌러 확인을 받고, 확인하면 고친 주소와 제목으로 보내며, 보내는 동안 칸을 잠근다', async () => {
  let release;
  const h = await opened({ 'draft-send': () => new Promise(r => { release = () => r({ ok: true, provider: 'gmail', messageId: 'm1' }); }) }, SNAP({ ...MS(GMAIL), drafts: [OK_DRAFT()] }));
  const fields = { ['ar-send-to:' + ID(2)]: 'buyer@shop.example', ['ar-send-subject:' + ID(2)]: 'Re: 납품 일정 안내' };
  await h.room.handle({ act: 'ar-send', arg: ID(2), fields });
  assert.equal(h.of('draft-send').length, 0, '처음 누름으로는 보내지 않는다');
  h.draw();
  assert.match(h.host.querySelector('.ar-confirm').textContent, /buyer@shop\.example 주소로 보냅니다/);
  assert.equal(h.host.querySelector('.ar-send-to').readOnly, true);
  assert.equal(h.host.querySelector('.ar-reply').readOnly, true, '확인하는 동안 답장도 잠근다');
  assert.deepEqual([...h.host.querySelectorAll('.oss-pill')].map(b => b.textContent), ['보내기 확인']);
  // 잠긴 칸에 다른 값이 와도 확인받은 주소로 보낸다
  const going = h.room.handle({ act: 'ar-send-confirm', arg: ID(2), fields: { ['ar-send-to:' + ID(2)]: 'other@evil.test' } });
  await flush(); h.draw();
  assert.equal(h.room.busy(), 'draft-send');
  assert.ok(h.host.querySelector('.ar-send-to').readOnly && act(h, 'ar-send-confirm', ID(2)).disabled, '보내는 동안 입력과 단추를 잠근다');
  await h.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  h.set(SNAP({ ...MS(GMAIL), drafts: [OK_DRAFT({ status: 'sent', delivery: 'sent', sentAt: NOW + 60_000, sentProvider: 'gmail', sentTo: 'buyer@shop.example', sentMessageId: 'm1', wasSent: true })] }));
  release(); await going;
  assert.deepEqual(h.of('draft-send').map(c => c[1]), [{ draftId: ID(2), to: 'buyer@shop.example', subject: 'Re: 납품 일정 안내', provider: 'gmail', fromAddress: 'office@example.test', approvalHash: HASH_OF(OK_DRAFT()), confirm: true }]);
  assert.match(h.room.scene(null).live, /Gmail \(office@example\.test\) 계정에서 buyer@shop\.example 주소로 공식 메일을 보냈습니다/);
  h.draw();
  const box = h.host.querySelector('.ar-sentbox');
  assert.match(box.textContent, /공식 메일로 보냄/);
  assert.match(box.textContent, /오후 12시 1분/);
  assert.match(box.textContent, /Gmail/);
  assert.match(box.textContent, /buyer@shop\.example/);
  assert.equal(act(h, 'ar-send', ID(2)), null, '보낸 글에는 보내기 단추가 없다');
  assert.ok([...h.host.querySelectorAll('.ar-badge')].some(b => b.textContent === '공식 메일로 보냄'), '목록과 상세의 배지가 공식 메일로 보냄이다');
});

test('보내기 흐름: 취소하면 보내지 않고, 주소가 틀리거나 고친 글이 있으면 확인 단계로 가지 않는다', async () => {
  const h = await opened({}, SNAP({ ...MS(GMAIL), drafts: [OK_DRAFT()] }));
  await h.room.handle({ act: 'ar-send', arg: ID(2) });
  await h.room.handle({ act: 'ar-send-cancel', arg: ID(2) });
  h.draw();
  assert.equal(h.host.querySelector('.ar-confirm'), null);
  assert.equal(h.room.scene(null).live, '보내기를 멈췄습니다.');
  await h.room.handle({ act: 'ar-send', arg: ID(2), fields: { ['ar-send-to:' + ID(2)]: 'a@shop.example, b@shop.example' } });
  assert.match(h.room.scene(null).live, /받는 사람 메일 주소 하나/);
  await h.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  assert.equal(h.of('draft-send').length, 0);
  const e = await opened({}, SNAP({ ...MS(GMAIL), drafts: [OK_DRAFT()] }));
  await e.room.handle({ act: 'ar-send', arg: ID(2), fields: { ['ar-reply:' + ID(2)]: '고친 답장' } });
  assert.match(e.room.scene(null).live, /고친 글이 있습니다/);
  // 본체가 거절하면 그 까닭을 평범한 말로 알린다
  const no = await opened({ 'draft-send': { ok: false, code: 'HUMAN_REVIEW_REQUIRED' } }, SNAP({ ...MS(GMAIL), drafts: [OK_DRAFT()] }));
  await no.room.handle({ act: 'ar-send', arg: ID(2) });
  await no.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  assert.equal(no.room.scene(null).live, M.replyCodeSay('HUMAN_REVIEW_REQUIRED'));
});

test('발송 화면 문구: 가운뎃점과 줄표, 개발자 말이 없다', async () => {
  const shown = [];
  for (const snap of [SNAP(MS()), SNAP(MS(GMAIL)), SNAP({ ...MS(GMAIL), drafts: [OK_DRAFT({ safetyWarning: true })] }), SNAP({ ...MS(GMAIL), drafts: [OK_DRAFT({ status: 'sent', delivery: 'sent', sentAt: NOW, sentProvider: 'outlook', sentTo: 'a@b.example' })] })]) {
    const h = await opened({}, snap);
    await h.room.handle({ act: 'ar-send', arg: ID(2) }); h.draw();
    shown.push(h.host.textContent, h.room.scene(null).live);
  }
  for (const code of ['NOT_SUPPORTED', 'CONSENT_REQUIRED', 'APPROVAL_REQUIRED', 'HUMAN_REVIEW_REQUIRED', 'DRAFT_INCOMPLETE', 'ALREADY_SENT', 'MAIL_CONFIG', 'MAIL_SCOPE', 'MAIL_RECONNECT', 'MAIL_CHANGED', 'MAIL_REJECTED']) shown.push(M.replyCodeSay(code));
  shown.push(M.replySendSetup('Gmail'), M.replySendBlock({ warning: true, reply: '' }), M.replySendBlock({ warning: false, reply: '「(알려 주세요)」' }));
  for (const t of shown) {
    assert.doesNotMatch(t, /[·—]/, t);
    assert.doesNotMatch(t, /OAuth|API|token|토큰|스코프|draft_only|official_send|MAIL_/, t);
  }
});

/* ── 1차 검수(GPT 6.2) 회귀 시험: 확인 창 고정 · 보냈는지 모름 · 다시 연결 · 해제 안내 · 주소 규칙 ── */
const BOTH = [GMAIL[0], { provider: 'outlook', address: 'desk@example.test', connectedAt: NOW, reconnect: false }];

test('P1-3: 둘 다 연결되면 확인 전에 보내는 계정을 고르고, 확인 창은 그 계정 · 주소 · 제목 · 본문 요약을 고정해 보인다', async () => {
  const h = await opened({}, SNAP({ ...MS(BOTH, { gmail: true, outlook: true }), drafts: [OK_DRAFT()] }));
  const via = h.host.querySelector('.ar-send-via');
  assert.deepEqual([...via.querySelectorAll('option')].map(o => o.textContent), ['Gmail (office@example.test)', 'Outlook (desk@example.test)']);
  await h.room.handle({ act: 'ar-send', arg: ID(2), fields: { ['ar-send-via:' + ID(2)]: 'outlook' } });
  h.draw();
  assert.match(h.host.querySelector('.ar-confirm').textContent, /Outlook \(desk@example\.test\) 계정에서 hana@shop\.example 주소로 보냅니다/);
  const list = h.host.querySelector('.ar-confirmlist').textContent;
  for (const want of ['보내는 계정', 'Outlook (desk@example.test)', '받는 사람', 'Re: 납품 문의', '본문', '문의 주셔서 고맙습니다.']) assert.ok(list.includes(want), want);
  assert.equal(h.host.querySelector('.ar-send-via'), null, '확인 창에서는 계정을 바꿀 수 없다');
  // 확인 창을 연 뒤 다른 방에서 Gmail만 남고 Outlook 연결이 사라져도, Gmail로 보내지 않는다
  h.set(SNAP({ ...MS(GMAIL), drafts: [OK_DRAFT()] })); await h.room.reload();
  await h.room.handle({ act: 'ar-send-confirm', arg: ID(2), fields: { ['ar-send-via:' + ID(2)]: 'gmail' } });
  assert.equal(h.of('draft-send').length, 0);
  assert.equal(h.room.scene(null).live, M.replyCodeSay('MAIL_SENDER_CHANGED'));
});

test('P1-3: 확인 창을 연 뒤 Gmail 연결이 새로 생겨도 고정한 Outlook으로 보내고, 본문 판본이 바뀌면 보내지 않는다', async () => {
  const outlookOnly = [BOTH[1]];
  const h = await opened({}, SNAP({ ...MS(outlookOnly, { gmail: true, outlook: true }), drafts: [OK_DRAFT()] }));
  await h.room.handle({ act: 'ar-send', arg: ID(2) });
  h.set(SNAP({ ...MS(BOTH, { gmail: true, outlook: true }), drafts: [OK_DRAFT()] })); await h.room.reload();
  await h.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  assert.deepEqual(h.of('draft-send').map(c => [c[1].provider, c[1].fromAddress, c[1].approvalHash]), [['outlook', 'desk@example.test', HASH_OF(OK_DRAFT())]]);
  // 판본이 바뀐 경우
  const x = await opened({}, SNAP({ ...MS(GMAIL), drafts: [OK_DRAFT()] }));
  await x.room.handle({ act: 'ar-send', arg: ID(2) });
  const changed = OK_DRAFT({ replyText: '다른 글로 바뀐 답장입니다.' });
  x.set(SNAP({ ...MS(GMAIL), drafts: [{ ...changed, approvalHash: HASH_OF(changed) }] })); await x.room.reload();
  await x.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  assert.equal(x.of('draft-send').length, 0);
  assert.equal(x.room.scene(null).live, M.replyCodeSay('MAIL_DRAFT_CHANGED'));
  // 승인 판본이 없는 판(옛 본체)으로는 확인 단계로 가지 않는다
  const old = await opened({}, SNAP({ ...MS(GMAIL), drafts: [D(2, { status: 'approved' })] }));
  await old.room.handle({ act: 'ar-send', arg: ID(2) });
  old.draw();
  assert.equal(old.host.querySelector('.ar-confirm'), null);
});

test('P1-1: 보냈는지 모르는 답장은 안내와 두 단추를 보이고, 고른 쪽으로 draft-resolve-uncertain을 보낸다. 다시 보내기 단추는 없다', async () => {
  const unsure = OK_DRAFT({ delivery: 'uncertain', sendAttemptId: ID(7), sendAttemptedAt: NOW, sendProvider: 'gmail', sendFrom: 'office@example.test', sendTo: 'hana@shop.example', sendSubject: 'Re: 납품 문의' });
  const h = await opened({ 'draft-resolve-uncertain': () => ({ ok: true }) }, SNAP({ ...MS(GMAIL), drafts: [unsure] }));
  assert.equal(h.host.querySelector('.ar-unsureline').textContent, '발송 결과를 확인하지 못했습니다. 보낸편지함을 확인한 뒤 선택해 주세요.');
  assert.match(h.host.querySelector('.ar-unsure').textContent, /Gmail \(office@example\.test\)/);
  assert.equal(act(h, 'ar-uncertain-sent', ID(2)).textContent, '보낸편지함에서 확인함 (발송 완료 처리)');
  assert.equal(act(h, 'ar-uncertain-reopen', ID(2)).textContent, '보내지 않았음을 확인함 (다시 확인함 상태로)');
  assert.equal(act(h, 'ar-send', ID(2)), null);
  assert.equal(act(h, 'ar-sent', ID(2)), null, '보냄으로 표시도 없다');
  assert.equal(h.host.querySelector('.ar-reply').readOnly, true);
  assert.ok([...h.host.querySelectorAll('.ar-badge')].some(b => b.textContent === '발송 확인 필요'));
  await h.room.handle({ act: 'ar-send', arg: ID(2) });
  assert.equal(h.of('draft-send').length, 0);
  await h.room.handle({ act: 'ar-uncertain-sent', arg: ID(2) });
  await h.room.handle({ act: 'ar-uncertain-reopen', arg: ID(2) });
  assert.deepEqual(h.of('draft-resolve-uncertain').map(c => c[1]), [{ draftId: ID(2), resolution: 'mark-sent' }, { draftId: ID(2), resolution: 'reopen-approved' }]);
  // 보내다 끊기면 같은 안내를 한다
  const cut = await opened({ 'draft-send': { ok: false, code: 'MAIL_SEND_UNCERTAIN' } }, SNAP({ ...MS(GMAIL), drafts: [OK_DRAFT()] }));
  await cut.room.handle({ act: 'ar-send', arg: ID(2) });
  await cut.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  assert.equal(cut.room.scene(null).live, M.REPLY_UNCERTAIN);
});

test('P2-3 · P1-4: 다시 연결 단추는 연결을 다시 하고, 해제 안내는 제공자 쪽 권한을 거두었는지에 따라 다르다', async () => {
  const r = await opened({ 'channel-connect': () => ({ ok: true }) }, SNAP(MS([{ ...GMAIL[0], reconnect: true }])));
  await r.room.handle({ act: 'ar-send-connect', arg: 'gmail' });
  assert.deepEqual(r.of('channel-connect').map(c => c[1]), [{ channelId: 'mail', provider: 'gmail' }]);
  for (const [provider, answer, want] of [['gmail', { ok: true, providerRevoked: true }, /Google 계정의 권한도 거두었습니다/], ['gmail', { ok: true, providerRevoked: false }, /연결된 앱에서 솔리오를 지워 주세요/],
    ['outlook', { ok: true, providerRevoked: false }, /Microsoft 계정의 앱 권한 페이지/]]) {
    const h = await opened({ 'channel-disconnect': answer }, SNAP(MS(BOTH, { gmail: true, outlook: true })));
    await h.room.handle({ act: 'ar-send-disconnect', arg: provider });
    assert.match(h.room.scene(null).live, want);
    assert.doesNotMatch(h.room.scene(null).live, /[·—]|토큰|OAuth/);
  }
});

test('P2-1: 화면의 주소 검사는 본체와 같다', () => {
  const send = require('../src/office-auto-reply-mail-send.cjs');
  for (const v of ["o'connor@example.test", 'person@example..test', '.a@example.test', 'a.@example.test', 'a@example.test', 'a b@example.test', '<a@example.test>', 'a@example', 'a@example.123', 'x'.repeat(65) + '@example.test'])
    assert.equal(M.replyAddressOK(v), send.addressOK(v), v);
  assert.equal(M.replyAddressOK("o'connor@example.test"), true);
  assert.equal(M.replyAddressOK('person@example..test'), false);
  assert.equal(M.replySendTo({ replyTo: '', sender: 'Kim <person@example..test>' }), '', '연속 점 주소는 처음 값으로도 넣지 않는다');
});

/* ── 2차 검수(GPT 6.2) 회귀 시험 ── */
test('2차 P1-2: 본체가 보내는 중으로 알린 답장은 방을 다시 열어도 「보내는 중」이고, 메일 앱 열기 · 보냄 표시 · 고치기를 막는다', async () => {
  // 토큰 갱신 중이라 디스크에는 아직 아무것도 없지만 본체가 진행 중 집합으로 delivery 'sending'을 준다(mailto도 없다)
  const flying = OK_DRAFT({ delivery: 'sending', mailto: { url: 'mailto:hana@shop.example?subject=Re&body=x', body: true } });
  const h = await opened({ 'draft-mailto': () => assert.fail('메일 앱을 열면 안 된다') }, SNAP({ ...MS(GMAIL), drafts: [flying] }));
  const item = M.replyItems(SNAP({ ...MS(GMAIL), drafts: [flying] }), 'mail', false)[0];
  assert.deepEqual([item.sending, item.uncertain, item.mailto, item.badge.label], [true, false, '', '보내는 중']);
  assert.equal(act(h, 'ar-mail', ID(2)), null, '메일 앱에서 열기 단추가 없다');
  assert.equal(act(h, 'ar-sent', ID(2)), null, '보냄으로 표시도 없다');
  assert.equal(act(h, 'ar-send', ID(2)), null, '다시 보내기 단추도 없다');
  assert.equal(act(h, 'ar-uncertain-sent', ID(2)), null, '보냈는지 모름 정리 단추도 아니다');
  assert.equal(h.host.querySelector('.ar-reply').readOnly, true);
  assert.match(h.host.querySelector('.ar-sendingbox').textContent, /공식 메일로 보내는 중입니다/);
  // 눌림이 와도(옛 화면 · 단축키) 본체에 묻지 않고 막는다
  await h.room.handle({ act: 'ar-mail', arg: ID(2) });
  assert.equal(h.of('draft-mailto').length, 0);
  assert.equal(h.room.scene(null).live, M.replyCodeSay('MAIL_SEND_IN_PROGRESS'));
  await h.room.handle({ act: 'ar-sent', arg: ID(2) });
  await h.room.handle({ act: 'ar-send', arg: ID(2) });
  assert.deepEqual([h.of('draft-status').length, h.of('draft-send').length], [0, 0]);
  // 보냈는지 모름도 메일 앱으로 넘기지 않는다
  const unsure = OK_DRAFT({ delivery: 'uncertain', sendAttemptId: ID(7), mailto: { url: 'mailto:hana@shop.example', body: true } });
  const u = await opened({}, SNAP({ ...MS(GMAIL), drafts: [unsure] }));
  assert.equal(act(u, 'ar-mail', ID(2)), null);
  await u.room.handle({ act: 'ar-mail', arg: ID(2) });
  assert.equal(u.of('draft-mailto').length, 0);
  assert.equal(u.room.scene(null).live, M.replyCodeSay('MAIL_SEND_UNCERTAIN'));
  // 화면이 옛 판이라 본체가 MAIL_SEND_IN_PROGRESS로 거절하면 복사하지 않고 까닭만 알린다
  const late = await opened({ 'draft-mailto': { ok: false, code: 'MAIL_SEND_IN_PROGRESS' } }, SNAP({ ...MS(GMAIL), drafts: [OK_DRAFT()] }));
  await late.room.handle({ act: 'ar-mail', arg: ID(2) });
  assert.deepEqual(late.copied, [], '같은 답장을 복사해 두지 않는다');
  assert.equal(late.room.scene(null).live, M.replyCodeSay('MAIL_SEND_IN_PROGRESS'));
  // 문구는 평범한 말이다
  for (const code of ['MAIL_SEND_IN_PROGRESS', 'MAIL_CONFIG_PROJECT_SHARED']) assert.doesNotMatch(M.replyCodeSay(code), /[·—]|OAuth|API|토큰|MAIL_/, code);
});

test('2차 P2-2: 보내기에서 MAIL_RECONNECT가 오면 다시 읽기가 실패하거나 옛 판이어도 그 제공자의 「다시 연결」 단추를 바로 보인다', async () => {
  // 본체가 볼트에 표시한 뒤 다시 읽은 판(4차 P2-1: 성공한 다시 읽기는 본체 판을 그대로 믿는다)
  const marked = SNAP({ ...MS([{ ...BOTH[0], reconnect: true }, BOTH[1]], { gmail: true, outlook: true }), drafts: [OK_DRAFT()] });
  const h = await opened({ 'draft-send': () => { h.set(marked); return { ok: false, code: 'MAIL_RECONNECT', provider: 'gmail', fromAddress: 'office@example.test', connectedAt: NOW, reconnectMarked: true, needsReconnect: true }; } }, SNAP({ ...MS(BOTH, { gmail: true, outlook: true }), drafts: [OK_DRAFT()] }));
  await h.room.handle({ act: 'ar-send', arg: ID(2) });
  await h.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  assert.equal(h.room.scene(null).live, M.replyCodeSay('MAIL_RECONNECT'));
  h.draw();
  const again = act(h, 'ar-send-connect', 'gmail');
  assert.ok(again, '다시 연결 단추가 있다');
  assert.equal(again.textContent, '다시 연결');
  assert.match(h.host.querySelector('.ar-sendrow').textContent, /Gmail 발송 연결을 다시 해야 합니다/);
  assert.match(h.host.querySelector('.ar-sendrow').textContent, /공식 발송 연결됨 \(Outlook, desk@example\.test\)/, '다른 제공자는 그대로다');
  // 다시 읽기가 실패해도(판을 못 읽음) 표시한다
  const f = await opened({ 'draft-send': () => { f.set({ ok: false, code: 'BROKEN' }); return { ok: false, code: 'MAIL_RECONNECT', provider: 'gmail', fromAddress: 'office@example.test', connectedAt: NOW, reconnectMarked: true, needsReconnect: true }; } }, SNAP({ ...MS(GMAIL), drafts: [OK_DRAFT()] }));
  await f.room.handle({ act: 'ar-send', arg: ID(2) });
  await f.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  f.draw();
  assert.equal(act(f, 'ar-send-connect', 'gmail')?.textContent, '다시 연결');
  assert.equal(act(f, 'ar-send', ID(2)), null, '끊긴 연결로는 보내기 칸을 보이지 않는다');
  // 본체가 연결 판을 함께 주면(다시 읽기를 못 했을 때) 그 판을 쓴다
  const g = await opened({ 'draft-send': () => { g.set({ ok: false, code: 'BROKEN' }); return { ok: false, code: 'MAIL_RECONNECT', provider: 'gmail', mailSend: { available: true, configured: { gmail: true, outlook: false }, connections: [{ ...GMAIL[0], reconnect: true }] } }; } }, SNAP({ ...MS(GMAIL), drafts: [OK_DRAFT()] }));
  await g.room.handle({ act: 'ar-send', arg: ID(2) });
  await g.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  g.draw();
  assert.equal(act(g, 'ar-send-connect', 'gmail')?.textContent, '다시 연결');
});

test('2차 P1-5: 읽기 연결을 지키려고 Google 권한을 두었으면, 연결된 앱에서 지우라고 권하지 않는다', async () => {
  const h = await opened({ 'channel-disconnect': { ok: true, providerRevoked: false, readKept: true } }, SNAP(MS(GMAIL)));
  await h.room.handle({ act: 'ar-send-disconnect', arg: 'gmail' });
  assert.match(h.room.scene(null).live, /메일 읽기 연결이 함께 끊기지 않도록 Google 계정의 권한은 그대로 두었습니다/);
  assert.doesNotMatch(h.room.scene(null).live, /연결된 앱에서 솔리오를 지워/);
});

/* ── 3차 검수(GPT 6.2) 회귀 시험 ── */
test('3차 P2-1 · P2-2: MAIL_RECONNECT(reconnectMarked)는 다시 읽기가 늦어도 그 전에 「다시 연결」을 보이고, 옛 연결의 401(reconnectMarked: false)은 새 정상 연결을 덮지 않는다', async () => {
  const first = SNAP({ ...MS(BOTH, { gmail: true, outlook: true }), drafts: [OK_DRAFT()] });
  /* 첫 읽기는 바로, 보내기 뒤의 다시 읽기는 붙잡아 두는 api */
  function delayed(answer, after = first) {
    let snaps = 0, held = 0, sent = false, release; const seen = [];
    const gate = new Promise(r => { release = r; });
    const api = {
      featureSnapshot: () => { snaps++; if (!sent) return Promise.resolve(first); held++; return gate.then(() => after); },
      featureAction: (_f, _d, action) => { if (action === 'draft-send') sent = true; return Promise.resolve(action === 'draft-send' ? answer : { ok: true }); },
    };
    let room;
    const changed = () => { const ms = room?.scene(null)?.mailSend; if (ms) seen.push(ms.connections.map(c => [c.provider, c.address, c.reconnect])); };
    room = createAutoReplyRoom({ api, changed, setTimer: () => 0, clearTimer: () => {} });
    return { room, seen, release, snaps: () => held };
  }
  // 다시 읽기는 본체가 볼트에 표시한 판을 돌려준다
  const h = delayed({ ok: false, code: 'MAIL_RECONNECT', provider: 'gmail', fromAddress: 'office@example.test', connectedAt: NOW, reconnectMarked: true, needsReconnect: true },
    SNAP({ ...MS([{ ...BOTH[0], reconnect: true }, BOTH[1]], { gmail: true, outlook: true }), drafts: [OK_DRAFT()] }));
  h.room.open('mkt001'); await flush();
  await h.room.handle({ act: 'ar-send', arg: ID(2) });
  const confirm = h.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  for (let i = 0; i < 20 && h.snaps() < 1; i++) await flush();
  assert.equal(h.snaps(), 1, '보내기 뒤 다시 읽기가 걸려 있다');
  // 다시 읽기가 끝나기 전에 이미 Gmail은 다시 연결이고 Outlook은 그대로다
  assert.deepEqual(h.room.scene(null).mailSend.connections.map(c => [c.provider, c.reconnect]), [['gmail', true], ['outlook', false]]);
  assert.ok(h.seen.some(x => JSON.stringify(x) === JSON.stringify([['gmail', 'office@example.test', true], ['outlook', 'desk@example.test', false]])), 'changed()로 바로 알렸다');
  h.release(); await confirm;
  // 다시 읽은 본체 판에도 표시가 있다
  assert.deepEqual(h.room.scene(null).mailSend.connections.map(c => [c.provider, c.reconnect]), [['gmail', true], ['outlook', false]]);
  assert.equal(h.room.scene(null).live, M.replyCodeSay('MAIL_RECONNECT'));
  // 옛 동의의 401: 본체가 볼트를 건드리지 않았다(새 연결은 정상). 제공자 이름만으로 새 연결을 다시 연결로 덮지 않는다
  const k = delayed({ ok: false, code: 'MAIL_RECONNECT', provider: 'gmail', fromAddress: 'office@example.test', reconnectMarked: false, needsReconnect: false });
  k.room.open('mkt001'); await flush();
  await k.room.handle({ act: 'ar-send', arg: ID(2) });
  const done = k.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  for (let i = 0; i < 20 && k.snaps() < 1; i++) await flush();
  assert.deepEqual(k.room.scene(null).mailSend.connections.map(c => c.reconnect), [false, false]);
  k.release(); await done;
  assert.deepEqual(k.room.scene(null).mailSend.connections.map(c => c.reconnect), [false, false], '새 정상 연결은 그대로다');
  assert.ok(!k.seen.some(x => x.some(c => c[2] === true)), '한 번도 다시 연결로 보이지 않았다');
  // 같은 제공자라도 주소가 다른 연결에는 표시하지 않는다
  const other = delayed({ ok: false, code: 'MAIL_RECONNECT', provider: 'gmail', fromAddress: 'old@example.test', connectedAt: NOW, reconnectMarked: true });
  other.room.open('mkt001'); await flush();
  await other.room.handle({ act: 'ar-send', arg: ID(2) });
  const end = other.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  for (let i = 0; i < 20 && other.snaps() < 1; i++) await flush();
  other.release(); await end;
  assert.deepEqual(other.room.scene(null).mailSend.connections.map(c => c.reconnect), [false, false]);
});

/* ── 4차 검수(GPT 6.2) 회귀 시험 ── */
test('4차 P2-1: 같은 주소로 막 다시 연결해 다시 읽기가 새 정상 연결을 주면, 옛 연결의 401(reconnectMarked: true)이 새 연결을 다시 연결로 덮지 않는다', async () => {
  const OLD = { ...GMAIL[0], connectedAt: NOW }, NEW = { ...GMAIL[0], connectedAt: NOW + 60_000, reconnect: false };
  const old401 = { ok: false, code: 'MAIL_RECONNECT', provider: 'gmail', fromAddress: 'office@example.test', connectedAt: NOW, reconnectMarked: true, needsReconnect: true };
  // 가. 화면은 옛 연결 판을 들고 있고, 보내기 답이 온 뒤 다시 읽기는 같은 주소의 새 연결(다른 연결 시각, 정상)을 준다
  const fresh = SNAP({ ...MS([NEW]), drafts: [OK_DRAFT()] });
  const h = await opened({ 'draft-send': () => { h.set(fresh); return old401; } }, SNAP({ ...MS([OLD]), drafts: [OK_DRAFT()] }));
  await h.room.handle({ act: 'ar-send', arg: ID(2) });
  await h.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  assert.deepEqual(h.room.scene(null).mailSend.connections.map(c => [c.address, c.reconnect]), [['office@example.test', false]], '성공한 다시 읽기의 새 정상 연결을 그대로 쓴다');
  h.draw();
  assert.equal(act(h, 'ar-send-connect', 'gmail'), null, '다시 연결 단추가 없다');
  assert.ok(act(h, 'ar-send', ID(2)), '새 연결로 바로 보낼 수 있다');
  // 나. 화면이 이미 새 연결 판을 들고 있으면, 다시 읽기가 실패해 그 판이 남아도 옛 연결 시각의 401을 얹지 않는다
  const k = await opened({ 'draft-send': () => { k.set({ ok: false, code: 'BROKEN' }); return old401; } }, fresh);
  await k.room.handle({ act: 'ar-send', arg: ID(2) });
  await k.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  assert.deepEqual(k.room.scene(null).mailSend.connections.map(c => c.reconnect), [false], '연결 시각이 다른 새 연결은 그대로다');
  // 다. 다시 읽기가 실패해 옛 판이 남았을 때만, 연결 시각까지 같은 옛 연결에 표시를 유지한다
  const f = await opened({ 'draft-send': () => { f.set({ ok: false, code: 'BROKEN' }); return old401; } }, SNAP({ ...MS([OLD]), drafts: [OK_DRAFT()] }));
  await f.room.handle({ act: 'ar-send', arg: ID(2) });
  await f.room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  assert.deepEqual(f.room.scene(null).mailSend.connections.map(c => c.reconnect), [true]);
});

/* ── 5차 검수(GPT 6.2) 회귀 시험 ── */
test('5차 P2-1: 보내기 뒤 다시 읽기가 뒤에 시작한 조회에 앞질리면(superseded) 실패로 보지 않고, 최신 정상 연결 위에 옛 401을 다시 얹지 않는다', async () => {
  const OLD = { ...GMAIL[0], connectedAt: NOW };
  const old401 = { ok: false, code: 'MAIL_RECONNECT', provider: 'gmail', fromAddress: 'office@example.test', connectedAt: NOW, reconnectMarked: true, needsReconnect: true };
  const stale = SNAP({ ...MS([OLD]), drafts: [OK_DRAFT()] }), latest = SNAP({ ...MS([{ ...OLD, reconnect: false }]), drafts: [OK_DRAFT()] });
  let sent = false, release, held = 0;
  const gate = new Promise(r => { release = r; });
  const api = {
    // 보내기 직후 시작한 다시 읽기만 늦게 돌아오고(옛 판), 그 뒤에 시작한 조회는 바로 최신 정상 판을 준다
    featureSnapshot: () => { if (!sent) return Promise.resolve(stale); if (held++ === 0) return gate.then(() => stale); return Promise.resolve(latest); },
    featureAction: (_f, _d, action) => { if (action === 'draft-send') sent = true; return Promise.resolve(action === 'draft-send' ? old401 : { ok: true }); },
  };
  const room = createAutoReplyRoom({ api, setTimer: () => 0, clearTimer: () => {} });
  room.open('mkt001'); await flush();
  await room.handle({ act: 'ar-send', arg: ID(2) });
  const confirm = room.handle({ act: 'ar-send-confirm', arg: ID(2) });
  for (let i = 0; i < 20 && held < 1; i++) await flush();
  assert.equal(held, 1, '보내기 뒤 다시 읽기가 멈춰 있다');
  assert.equal(await room.reload(), 'ok', '뒤에 시작한 조회가 최신 판을 먼저 반영한다');
  assert.deepEqual(room.scene(null).mailSend.connections.map(c => c.reconnect), [false]);
  release(); await confirm;
  assert.deepEqual(room.scene(null).mailSend.connections.map(c => c.reconnect), [false], '앞질린 조회는 실패가 아니므로 옛 401을 최신 연결 위에 덮지 않는다');
  assert.equal(room.scene(null).live, M.replyCodeSay('MAIL_RECONNECT'), '보내기 실패 안내는 그대로 보인다');
});

test('5차 P2-1: load()는 반영(ok) · 실패(failed) · 앞질림(superseded)을 구분해 돌려준다', async () => {
  const h = await opened({}, SNAP());
  assert.equal(await h.room.reload(), 'ok');
  h.set({ ok: false, code: 'BROKEN' });
  assert.equal(await h.room.reload(), 'failed', '읽지 못해 옛 판이 남았다');
  h.set(SNAP());
  const all = await Promise.all([h.room.reload(), h.room.reload()]);
  assert.deepEqual(all, ['superseded', 'ok'], '앞선 조회는 뒤의 조회에 앞질렸다');
});

const briefSample = () => ({ on:false, connected:true, report:{at:NOW,period:'최근 7일',title:'메일 보고',partial:true,issues:['보낸편지함을 모두 읽지 못했습니다.'],received:2,sent:0,items:[
  {id:ID(7),party:'거래처',subject:'계약 내용 <img>',category:'계약',status:'긴급',date:new Date(NOW).toISOString(),summary:'서명 부탁드립니다.',reason:'오늘 마감',deadline:'오늘',canOpen:true,canDraft:true,provider:'gmail'},
  {id:ID(8),party:'소식',subject:'겨울 소식',category:'뉴스레터',status:'참고',date:new Date(NOW).toISOString(),canOpen:true,canDraft:false,provider:'outlook'}
]}});
test('메일 비서에서 부분 조회와 전체 목록을 보여 주고 선택한 문의 한 건만 초안으로 전환한다', async () => {
  const h=await opened({'mail-brief-draft':{ok:true,draft:D(2)}},SNAP({brief:briefSample()}));
  assert.match(h.host.textContent,/보낸편지함을 모두 읽지 못했습니다/);
  assert.match(h.host.textContent,/계약 내용 <img>/);
  assert.match(h.host.textContent,/외부 AI/);
  assert.equal(h.host.querySelector('img'),null);
  const send=async (act,arg='')=>{await h.room.handle({act,arg});h.draw();};
  await send('ar-brief-filter','참고');
  assert.equal(h.room.scene().briefId,ID(8));
  assert.doesNotMatch(h.host.textContent,/별도 기한 없음/);
  assert.equal(h.host.querySelector('[data-fx-act="ar-brief-draft"]').disabled,true);
  await send('ar-brief-filter');
  await send('ar-brief-pick',ID(7));
  await send('ar-brief-open',ID(7));
  assert.deepEqual(h.of('mail-brief-open')[0][1],{id:ID(7)});
  await send('ar-brief-draft',ID(7));
  assert.deepEqual(h.of('mail-brief-draft')[0][1],{id:ID(7)});
  assert.equal(h.room.scene().briefOpen,false);
  assert.equal(h.room.scene().detail.id,ID(2));
  assert.equal(h.of('draft-send').length,0);
});
test('지원하지 않는 질문은 조회 칸 가까이에 안내하고 기존 목록을 보존한다',async()=>{
  const h=await opened({'mail-brief':{ok:false,code:'MAIL_QUERY'}}, SNAP({brief:briefSample()}));
  await h.room.handle({act:'ar-brief-scan',arg:'input',fields:{'ar-brief-query':'이번 주 계약 메일 찾아줘'}});
  h.draw();
  const notices=h.host.querySelectorAll('[data-fx-live]');
  assert.equal(notices.length,1);
  assert.equal(notices[0].hidden,false);
  assert.match(notices[0].textContent,/이해하지 못했습니다/);
  assert.equal(h.host.querySelectorAll('[data-fx-act="ar-brief-pick"]').length,2);
  const text=h.host.textContent;
  assert.ok(text.indexOf('이해하지 못했습니다')<text.indexOf('계약 내용 <img>'));
});
test('메일 비서의 조회, 예약, 기록 지우기와 로그인 변경',async()=>{
  const h=await opened({}, SNAP({brief:briefSample()}));
  await h.room.handle({act:'ar-brief-scan',arg:'input',fields:{'ar-brief-query':'지난달 거래처별 문의 정리해 줘'}});
  assert.deepEqual(h.of('mail-brief')[0][1],{query:'지난달 거래처별 문의 정리해 줘'});
  await h.room.handle({act:'ar-brief-schedule'});
  assert.deepEqual(h.of('mail-brief-schedule')[0][1],{on:true});
  await h.room.handle({act:'ar-brief-clear',arg:'ask'});
  assert.equal(h.of('mail-brief-clear').length,0);
  await h.room.handle({act:'ar-brief-clear',arg:'yes'});
  assert.equal(h.of('mail-brief-clear').length,1);
  h.set({ok:false,code:'AUTH_CHANGED'});await h.room.reload();h.draw();
  assert.equal(h.room.scene().brief,undefined);
  assert.doesNotMatch(h.host.textContent,/서명 부탁/);
});

test('메일 비서 시작 판: 메일함을 연결했지만 첫 보고가 없을 때도 조회 결과가 설 줄이 남는다', async () => {
  const provider = { id: 'gmail', label: 'Gmail', connected: true, available: true, address: 'shop@example.test' };
  const h = harness({}, SNAP({ brief: { only: true, on: true, connected: true, report: null, providers: [provider] } }));
  h.room.open('mkt001'); await flush(); h.draw();
  assert.ok(h.host.querySelector('.arc-start'), '첫 보고가 없으면 시작 판이 선다');
  assert.equal(h.host.querySelector('.arc-note'), null, '알릴 것이 없으면 안내 칸은 없다');
  assert.equal(h.host.querySelectorAll('.arc-livebar [data-fx-live]').length, 1, '조회 결과가 설 줄이 하나 있다');
});

test('자동 답장 칸(메일 요약 클라이언트, 12-17): 넓은 창에서 기능 칸과 클라이언트는 스크롤하지 않는 칸이라 clip으로 자르고, 좁은 창(859px 이하)에서는 기능 칸 전체가 스크롤한다', () => {
  // 공용 틀이 칸 끝에 붙이는 화면 읽기용 숨은 줄(절대 위치)이 기능 칸 아래로 1px 삐져나와, overflow hidden이던 칸이 scrollIntoView로 굴렀다
  // (desktop/tools/busy-focus-native-qa.cjs, 188번 불러 67번 1px). clip은 스크롤 칸이 아니라 코드로도 굴릴 수 없다
  const css = fs.readFileSync(new URL('../renderer/office-auto-reply.css', import.meta.url), 'utf8');
  const wide = css.slice(0, css.indexOf('@media (max-width:859px)')), narrow = css.slice(css.indexOf('@media (max-width:859px)'));
  assert.match(wide, /#portal-entry \.room-office > \.biz-host:has\(> \.oss\.ar-client\)\{overflow:clip\}/);
  assert.match(wide.match(/#portal-entry \.oss\.ar\.ar-client\{[^}]*\}/)[0], /height:100%;margin:0;padding:0;overflow:clip;/);
  assert.doesNotMatch(wide, /ar-client\)\{overflow:hidden\}/);
  assert.match(narrow, /#portal-entry \.room-office > \.biz-host:has\(> \.oss\.ar-client\)\{overflow-y:auto\}/);
  assert.match(narrow, /#portal-entry \.oss\.ar\.ar-client\{display:block;height:auto;min-height:100%;overflow:visible\}/);
});
