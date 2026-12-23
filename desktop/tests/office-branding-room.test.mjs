// 「브랜딩 시안」(유료 5, 12-04) 작업 화면: 줄 자료, 방, 그리기(작은 DOM), 사무실 연결.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from './fixtures/orb-face-source.mjs';
import { createRequire } from 'node:module';
import * as M from '../renderer/office-branding-model.mjs';
import * as K from '../renderer/office-maker-kit.mjs';
import { createBrandingRoom } from '../renderer/office-branding-room.mjs';
import { createBrandingView } from '../renderer/office-branding-view.mjs';
import { createOfficeRoom, officeRoom } from '../renderer/office-room.mjs';
import { createFeatureTourGate } from '../renderer/solio-feature-tour.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';

const require = createRequire(import.meta.url);
const backend = require('../src/office-feature-branding.cjs');
const NOW = Date.UTC(2026, 11, 4, 3, 0, 0);
const RUN = n => `20261204T03000${n}Z-11111111-1111-4111-8111-111111111111`;
const OID = c => c.toLowerCase().repeat(12);
const KEY = 'sk-ant-' + 'a1B2c3D4'.repeat(4);
const PAL = { A: backend.FALLBACK.A, B: { ...backend.FALLBACK.B, accent: '#FFE066' }, C: backend.FALLBACK.C };
const O = (c, patch = {}) => ({ id: OID(c), code: c, name: `${c} 방향`, summary: `${c} 시안의 분위기입니다.`, tagline: `${c} 슬로건`, voice: '차분하고 쉽게 말합니다.', keywords: ['손맛', '온기', '매일'], palette: { ...PAL[c] }, contrast: backend.contrastFor(PAL[c]),
  typography: { heading: 'SUIT', body: 'Pretendard', numeral: 'Inter Tight', note: '제목은 굵게 씁니다.' }, doList: ['여백을 넓게 씁니다', '사진은 자연광으로 찍습니다'], dontList: ['네온 색을 쓰지 않습니다', '느낌표를 겹쳐 쓰지 않습니다'], heroCopy: { headline: `${c} 첫 화면 제목`, subline: `${c} 설명`, cta: '둘러보기' }, ...patch });
const ABOUT = (patch = {}) => ({ brandName: '온결', work: '도자기를 팝니다', target: '30대 부부', audienceMood: '', avoidColors: '', ...patch });
const KIT = (c = 'A', patch = {}) => ({ v: 1, ...O(c), readId: RUN(1), brandName: '온결', confirmedAt: NOW, updatedAt: NOW, ...patch });
const SNAP = (patch = {}) => ({ ok: true, broken: false, list: { about: ABOUT(), effective: ABOUT(), selected: null, custom: null }, plan: { ready: true }, read: { id: RUN(1), at: NOW, options: ['A', 'B', 'C'].map(c => O(c)) }, reads: [RUN(1)], activeKit: null, canSave: true, lastError: null, running: false, ...patch });
const CHOSEN = (c = 'A', patch = {}) => SNAP({ activeKit: KIT(c), list: { about: ABOUT(), effective: ABOUT(), selected: { readId: RUN(1), optionId: OID(c) }, custom: null }, ...patch });
const DEPTS = [{ id: 'plan01', name: '기획부' }, { id: 'mkt001', name: '마케팅부', tool: 'codex' }, { id: 'dev001', name: '개발부' }];
const flush = () => new Promise(r => setTimeout(r, 0));

function harness(answers = {}, first = SNAP(), opts = {}) {
  const calls = [], copied = [], timers = [];
  let snap = first;
  const answer = (name, args) => { calls.push([name, args]); const a = answers[name]; return Promise.resolve(typeof a === 'function' ? a(args) : a ?? { ok: true }); };
  const api = { featureSnapshot: () => { calls.push(['snap']); return Promise.resolve(snap); }, featureAction: (f, d, action, args) => { assert.equal(f, 'branding'); return answer(action, args); }, submitTask: input => answer('submitTask', input) };
  const room = createBrandingRoom({ api, departments: () => opts.departments || DEPTS, makeId: () => 'id', copy: opts.copy || (async t => { copied.push(t); return opts.copyOk !== false; }), setTimer: fn => { timers.push(fn); return timers.length; }, clearTimer: () => {} });
  const { document, window } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const view = createBrandingView(host, p => room.handle(p), document);
  return { room, calls, copied, timers, host, set: s => { snap = s; }, of: a => calls.filter(c => c[0] === a), scene: () => room.scene(null, { deptName: '기획부' }), draw: () => view.render(room.scene(null, { deptName: '기획부' })),
    pills: () => [...host.querySelectorAll('.oss-pill')].map(b => b.textContent), fire: (n, type) => n.dispatchEvent(new window.Event(type, { bubbles: true, cancelable: true })),
    async go(act, arg = '', fields = {}) { await room.handle({ act, arg, fields }); await flush(); this.draw(); } };
}
async function opened(...a) { const h = harness(...a); h.room.open('plan01'); await flush(); h.draw(); return h; }

test('모델: 색 이름, 정보 칸, 설 부서가 본체와 같다', () => {
  assert.deepEqual(M.BRAND_COLORS.map(([k]) => k), [...backend.COLORS]);
  assert.deepEqual([M.BRAND_LIMIT.brandName, M.BRAND_LIMIT.tagline, M.BRAND_LIMIT.voice], [backend.LIMIT.brandName, backend.LIMIT.tagline, backend.LIMIT.voice]);
  for (const name of ['디자인부', '기획부', '마케팅부', '개발부', '운영부']) assert.equal(M.attachesBranding({ name }), backend.attach({ name }), name);
  assert.deepEqual(['디자인부', '기획부', '마케팅부', '개발부'].map(name => M.attachesBranding({ name })), [true, true, true, false]);
});

test('모델: 큰 결론 문장은 시안 없음, 시안 있음, 확정, 만드는 중을 말한다', () => {
  assert.equal(M.brandHeadline(SNAP({ read: null }))[0], '사업계획서를 바탕으로 브랜드 컬러와 시안 3개를 만들어 드립니다.');
  assert.equal(M.brandHeadline(SNAP())[0], '우리 사업에 맞는 브랜드 시안 3개를 만들었습니다.');
  assert.deepEqual(M.brandHeadline(CHOSEN()), ['지금 쓰는 브랜드는 「A 방향」입니다.', '홈페이지 제작에서도 이 색을 바로 씁니다.']);
  assert.match(M.brandHeadline(SNAP(), true)[0], /만들고 있습니다/);
  assert.equal(M.brandHeadline(null)[0], '브랜딩 시안을 여는 중입니다.');
});

test('시안 없음: 사업계획서 배지와 만들기 단추 하나, 아는 것이 없으면 정보부터 적게 한다', async () => {
  const h = await opened({ generate: { ok: true, queued: true } }, SNAP({ read: null }));
  assert.match(h.host.querySelector('.br-plan.on').textContent, /사업계획서와 이어졌습니다/);
  assert.deepEqual(h.pills(), ['브랜드 시안 3개 만들기']);
  h.host.querySelector('.oss-pill').click(); await flush();
  assert.deepEqual(h.of('generate')[0][1], {});
  const e = await opened({}, SNAP({ read: null, plan: { ready: false }, list: { about: ABOUT({ work: '', target: '' }), effective: ABOUT({ work: '', target: '' }), custom: null } }));
  assert.deepEqual(e.pills(), ['브랜드 정보 적기']);
  assert.equal(e.host.querySelector('.br-plan.on'), null);
});

test('시안 탭: A B C를 바꾸면 미리보기 두 장, 다섯 색, 대비비 표, 글꼴과 말투가 함께 바뀐다', async () => {
  const h = await opened();
  assert.deepEqual([...h.host.querySelectorAll('.br-tabs button')].map(b => b.textContent), ['시안 A', '시안 B', '시안 C']);
  for (const [i, c] of ['A', 'B', 'C'].entries()) {
    h.host.querySelectorAll('.br-tabs button')[i].click(); await flush(); h.draw();
    const st = h.host.querySelector('.br-stage');
    assert.deepEqual(backend.COLORS.map(k => st.style.getPropertyValue('--b-' + k)), backend.COLORS.map(k => PAL[c][k].toUpperCase()));
    assert.equal(st.style.getPropertyValue('--b-on'), backend.contrastFor(PAL[c]).buttonTextOnPrimary.color);
    assert.deepEqual([h.host.querySelector('.br-wh').textContent, h.host.querySelector('.br-wcta').textContent, h.host.querySelector('.br-ctag').textContent], [`${c} 첫 화면 제목`, '둘러보기', `${c} 슬로건`]);
    assert.deepEqual([...h.host.querySelectorAll('.br-dock .br-hex')].map(n => n.textContent), backend.COLORS.map(k => PAL[c][k].toUpperCase()));
    assert.deepEqual([...h.host.querySelectorAll('.br-type dd')].map(n => n.textContent), ['SUIT', 'Pretendard', 'Inter Tight', '차분하고 쉽게 말합니다.']);
  }
  assert.equal(h.host.querySelectorAll('.br-fig').length, 2);
  assert.equal(h.host.querySelectorAll('.br-list li').length, 4);
});

test('대비비 표: 본체가 계산한 네 짝의 값과 등급을 보이고, 읽기 어려운 짝은 붉은 주의로 알린다', async () => {
  const h = await opened();
  const rows = () => [...h.host.querySelectorAll('.br-table tbody tr')].map(r => [r.children[0].textContent, r.children[2].textContent, r.children[3].textContent]);
  const want = c => { const x = backend.contrastFor(PAL[c]); return [['바탕 위 글자', x.inkOnSurface], ['바탕 위 주색', x.primaryOnSurface], ['바탕 위 강조색', x.accentOnSurface], ['주색 위 버튼 글자', x.buttonTextOnPrimary]].map(([n, v]) => [n, v.ratio.toFixed(1) + ':1', v.grade]); };
  assert.deepEqual(rows(), want('A'));
  assert.equal(h.host.querySelectorAll('.br-grade.gold').length, want('A').filter(r => r[2] === 'AAA').length);
  assert.equal(h.host.querySelector('.br-grade.block'), null);
  await h.go('br-tab', OID('B'));
  assert.deepEqual(rows(), want('B'));
  assert.equal(h.host.querySelector('.br-grade.block').textContent, '주의');
  assert.match(h.host.querySelector('.br-sec .br-gap').textContent, /색을 조정해 주세요/);
});

test('색이 온전하지 않은 시안은 그리지 않고, CSS 글이 색 칸으로 들어오지 못한다', async () => {
  const bad = O('B', { palette: { ...PAL.B, ink: 'red;background:url(x)' } });
  const h = await opened({}, SNAP({ read: { id: RUN(1), at: NOW, options: [O('A'), bad, O('C')] } }));
  assert.deepEqual(h.scene().tabs.map(t => t.label), ['시안 A', '시안 C']);
  assert.equal(M.brandOption(O('A', { typography: { heading: 'x"; color:red', body: 'SUIT', numeral: '' } })).typography.heading, '');
});

test('확정: 보고 있는 시안을 확정하고, 금빛 「선택됨」이 서고, 단추가 내보내기로 바뀐다', async () => {
  const h = await opened({ select: () => { h.set(CHOSEN('B')); return { ok: true, kit: KIT('B') }; } });
  await h.go('br-tab', OID('B'));
  assert.deepEqual(h.pills(), ['이 시안으로 브랜드 확정하기']);
  h.host.querySelector('.oss-pill').click(); await flush(); await flush(); h.draw();
  assert.deepEqual(h.of('select')[0][1], { readId: RUN(1), optionId: OID('B') });
  assert.equal(h.host.querySelector('.br-on').textContent, '선택됨');
  assert.equal(h.host.querySelector('.br-tabs button[aria-pressed="true"]').textContent, '시안 B선택됨');
  assert.deepEqual(h.pills(), ['색 코드 복사']);
  // 조정한 적이 있는 브랜드를 다른 시안으로 바꾸면 무엇을 잃는지 먼저 알린다
  h.set(CHOSEN('B', { list: { about: ABOUT(), effective: ABOUT(), selected: null, custom: { tagline: '고친 슬로건' } } })); await h.room.reload();
  await h.go('br-tab', OID('C'));
  assert.match(h.host.querySelector('.br-go').textContent, /조정한 색과 문구 대신/);
});

test('확정 뒤 새 시안을 만들면 앞 브랜드가 「지금 쓰는 브랜드」 탭으로 남고, 새 시안 A를 보인다', async () => {
  const h = await opened({}, CHOSEN('A'));
  h.set(SNAP({ activeKit: KIT('A'), read: { id: RUN(2), at: NOW, options: ['A', 'B', 'C'].map(c => O(c, { id: OID(c).replace(/./g, { A: 'd', B: 'e', C: 'f' }[c]) })) } }));
  await h.room.reload(); h.draw();
  assert.deepEqual(h.scene().tabs.map(t => [t.label, t.chosen]), [['시안 A', false], ['시안 B', false], ['시안 C', false], ['지금 쓰는 브랜드', true]]);
  assert.equal(h.scene().view.label, '시안 A');
  await h.go('br-tab', 'kit');
  assert.deepEqual(h.pills(), ['색 코드 복사']);
});

test('미세 조정: 바뀐 칸만 보내고, 저장하면 다시 계산한 대비비가 바로 보인다. 잘못된 색과 비밀값은 보내지 않는다', async () => {
  const pal = { ...PAL.A, accent: '#FFE066' };
  const h = await opened({ customize: () => { h.set(CHOSEN('A', { activeKit: KIT('A', { tagline: '새 슬로건', palette: pal, contrast: backend.contrastFor(pal), updatedAt: NOW + 1 }) })); return { ok: true }; } }, CHOSEN('A'));
  await h.go('br-tune');
  assert.deepEqual(h.pills(), ['조정한 내용 저장']);
  assert.equal(h.host.querySelectorAll('input[type="color"]').length, 5);
  for (const bad of ['#12', 'red', '']) await h.go('br-tune-save', '', { 'br-h-accent': bad });
  await h.go('br-tune-save', '', { 'br-h-accent': PAL.A.accent, 'br-e-tagline': KEY });
  await h.go('br-tune-save', '', { 'br-e-tagline': '  ' });
  await h.go('br-tune-save', '', { 'br-e-tagline': 'A 슬로건' });
  assert.equal(h.of('customize').length, 0);
  assert.equal(h.scene().live, '바뀐 내용이 없습니다.');
  h.draw();
  h.host.querySelector('[data-fx-f="br-h-accent"]').value = '#ffe066'; h.host.querySelector('[data-fx-f="br-e-tagline"]').value = ' 새  슬로건 ';
  h.host.querySelector('[data-fx-act="br-tune-save"]').click(); await flush(); await flush(); h.draw();
  assert.deepEqual(h.of('customize')[0][1], { tagline: '새 슬로건', palette: { accent: '#FFE066' } });
  assert.equal(h.host.querySelector('.br-grade.block').textContent, '주의');
  assert.equal(h.host.querySelector('.br-ctag').textContent, '새 슬로건');
});

test('색을 고르는 동안 무대에 바로 입히고, 색 고르기와 여섯 자리 칸이 서로 맞는다', async () => {
  const h = await opened({}, CHOSEN('A'));
  await h.go('br-tune');
  const [pick, hex] = h.host.querySelectorAll('[data-br-color="primary"]');
  pick.value = '#123abc'; h.fire(pick, 'input');
  assert.equal(hex.value, '#123ABC');
  assert.equal(h.host.querySelector('.br-stage').style.getPropertyValue('--b-primary'), '#123abc');
  hex.value = '#00FF00'; h.fire(hex, 'input');
  assert.equal(pick.value, '#00ff00');
  hex.value = '#00F'; h.fire(hex, 'input');
  assert.equal(h.host.querySelector('.br-stage').style.getPropertyValue('--b-primary'), '#00FF00', '덜 적은 값은 입히지 않는다');
  assert.equal(h.of('customize').length, 0);
});

test('복사와 저장: 색 하나, 색 코드, 두 파일. 복사 실패와 저장 취소도 알린다', async () => {
  const h = await opened({ 'export-css': { ok: true, css: ':root{}', summary: '' }, 'save-file': a => (a.format === 'md' ? { ok: false, code: 'CANCELLED' } : { ok: true, fileName: 'brand-tokens.css' }) }, CHOSEN('A'));
  h.host.querySelector('.br-sw').click(); await flush();
  await h.go('br-css');
  assert.deepEqual(h.copied, [PAL.A.primary.toUpperCase(), ':root{}']);
  await h.go('br-save', 'css');
  assert.equal(h.scene().live, 'brand-tokens.css 이름으로 저장했습니다.');
  await h.go('br-save', 'md');
  assert.equal(h.scene().live, '저장하지 않았습니다.');
  const no = await opened({ 'export-css': { ok: true, css: 'x' } }, CHOSEN('A', { canSave: false }), { copyOk: false });
  await no.go('br-css');
  assert.match(no.scene().live, /복사하지 못했습니다/);
  assert.equal(no.host.querySelector('[data-fx-act="br-save"]'), null);
  await no.go('br-save', 'css');
  assert.equal(no.of('save-file').length, 0);
});

test('부서에 넘기기: 초안을 먼저 펼쳐 확인하고, 고친 글을 그 부서의 일감으로 넘긴다', async () => {
  const h = await opened({ 'handoff-prepare': a => ({ ok: true, draft: { to: a.to, readId: RUN(1), optionId: OID('A'), text: '초안 글' } }) }, CHOSEN('A'));
  await h.go('br-handoff', 'marketing');
  assert.deepEqual(h.of('handoff-prepare')[0][1], { to: 'marketing' });
  assert.equal(h.of('submitTask').length, 0, '확인하기 전에는 넘기지 않는다');
  assert.deepEqual(h.pills(), ['마케팅부에 넘기기']);
  await h.go('br-handoff-send', '', { 'mk-draft': KEY });
  assert.equal(h.of('submitTask').length, 0, '비밀값은 넘기지 않는다');
  await h.go('br-handoff-send', '', { 'mk-draft': '고친 글' });
  assert.deepEqual(h.of('submitTask')[0][1], { id: 'id', provider: 'codex', departmentId: 'mkt001', prompt: '고친 글' });
  assert.match(h.scene().live, /마케팅부에 넘겼습니다/);
  await h.go('br-handoff', 'development');
  await h.go('br-handoff-send', '', { 'mk-draft': '개발 글' });
  assert.deepEqual([h.of('submitTask')[1][1].departmentId, h.of('submitTask')[1][1].provider], ['dev001', 'claude']);
  const none = await opened({}, CHOSEN('A'), { departments: [DEPTS[0]] });
  await none.go('br-handoff', 'marketing');
  assert.equal(none.of('handoff-prepare').length, 0);
  assert.match(none.scene().live, /마케팅부가 아직 없습니다/);
});

test('넘길 글은 다른 브랜드의 것이면 펼치지 않고, 브랜드가 바뀌면 닫는다', async () => {
  const h = await opened({ 'handoff-prepare': a => ({ ok: true, draft: { to: a.to, readId: RUN(9), optionId: OID('A'), text: '남의 글' } }) }, CHOSEN('A'));
  await h.go('br-handoff', 'marketing');
  assert.equal(h.scene().handoff, null);
  const g = await opened({ 'handoff-prepare': a => ({ ok: true, draft: { to: a.to, readId: RUN(1), optionId: OID('A'), text: '글' } }) }, CHOSEN('A'));
  await g.go('br-handoff', 'marketing');
  assert.equal(g.scene().handoff.text, '글');
  g.set(CHOSEN('A', { activeKit: KIT('A', { updatedAt: NOW + 5 }) })); await g.room.reload();
  assert.equal(g.scene().handoff, null);
});

test('브랜드 정보: 바뀐 칸만 한 줄로 저장하고, 긴 글과 비밀값은 보내지 않는다', async () => {
  const h = await opened();
  await h.go('br-settings');
  assert.deepEqual(h.pills(), ['브랜드 정보 저장']);
  await h.go('br-about-save', '', { 'br-a-brandName': '가'.repeat(61) });
  await h.go('br-about-save', '', { 'br-a-brandName': '온결', 'br-a-work': KEY });
  assert.equal(h.of('about-save').length, 0);
  await h.go('br-about-save', '', { 'br-a-work': '그릇을\n 빚습니다', 'br-a-avoidColors': '형광색' });
  assert.deepEqual(h.of('about-save')[0][1], { work: '그릇을 빚습니다', avoidColors: '형광색' });
  assert.equal(h.scene().settingsOpen, false);
});

test('만드는 중: 다시 읽기를 걸고, 새 시안이 오면 알린다. 앞서 멈춘 일의 까닭도 보인다', async () => {
  const h = await opened({}, SNAP({ read: null, running: true, lastError: { code: 'AI' } }));
  assert.equal(h.pills().length, 0);
  assert.equal(h.host.querySelector('.br-err'), null, '다시 만드는 동안 옛 오류는 감춘다');
  assert.ok(h.timers.length);
  h.set(SNAP()); h.timers.at(-1)(); await flush(); h.draw();
  assert.equal(h.scene().live, '시안 3개를 만들었습니다.');
  h.set(SNAP({ lastError: { code: 'STOPPED', kind: 'generate' } })); await h.room.reload(); h.draw();
  assert.match(h.host.querySelector('.br-err').textContent, /끝까지 가지 못했습니다/);
});

test('세대와 경합: 앞 방의 늦은 답은 버리고, 한 번에 한 동작만 보내며, 로그인이 거절되면 바로 비운다', async () => {
  let give;
  const room = createBrandingRoom({ api: { featureSnapshot: (f, d) => (d === 'a' ? new Promise(r => { give = r; }) : Promise.resolve(SNAP({ read: null }))) }, setTimer: () => 0, clearTimer: () => {} });
  room.open('a'); room.close(); room.open('b'); await flush();
  give(CHOSEN()); await flush();
  assert.equal(room.scene(null).tabs.length, 0);
  let done;
  const h = await opened({ select: () => new Promise(r => { done = r; }) });
  const first = h.room.handle({ act: 'br-select', arg: OID('A') });
  await h.room.handle({ act: 'br-select', arg: OID('B') });
  assert.equal(h.of('select').length, 1);
  h.room.close(); h.room.open('plan01'); await flush();
  done({ ok: true }); await first;
  assert.equal(h.scene().live, '');
  for (const code of ['NOT_ALLOWED', 'AUTH_CHANGED', 'SIGN_IN_REQUIRED', 'FORBIDDEN']) {
    const r = await opened({ 'export-css': { ok: false, code } }, CHOSEN('A'));
    await r.go('br-css');
    assert.equal(r.scene().stage, 'error');
    assert.ok(!r.host.textContent.includes('A 방향'), code);
    assert.equal(r.copied.length, 0);
  }
});

test('사무실 연결: 두 부서와 한 번 쓴 부서에 줄이 서고, 첫 안내 뒤 방이 열리고 닫힌다', async () => {
  const snap = used => ({ ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null, departments: DEPTS.map(d => ({ ...d, folder: 'C:\\' + d.id })), tasking: { tasks: [], used } });
  const has = (used, id) => officeRoom(snap(used), {}, NOW).rows.find(r => r.key === 'd:' + id).more.some(m => m[6] === 'feature' && m[4] === 'branding' && m[1] === '브랜딩 시안');
  assert.deepEqual([has([], 'plan01'), has([], 'mkt001'), has([], 'dev001'), has(['branding/dev001'], 'dev001')], [true, true, false, true]);
  const prefs = { reportStyle: 'brief', permissionMode: 'confirm', featureTutorialsSeen: [] };
  const gate = createFeatureTourGate({ api: { snapshot: async () => ({ ok: true, preferences: prefs }), markFeatureSeen: async () => ({ ok: true, preferences: prefs }) } });
  gate.sync('a'); await flush();
  const office = createOfficeRoom({ api: { featureSnapshot: async () => SNAP(), featureAction: async () => ({ ok: true }) }, tour: gate, snapshot: () => snap([]) });
  await office.handle({ act: 'feature-open', key: 'd:plan01', arg: 'branding' }); await flush();
  assert.equal(office.scene(snap([]), NOW).feature.tour.title, '브랜딩 시안');
  await office.handle({ act: 'tour-done', arg: 'branding' });
  await office.handle({ act: 'br-tab', arg: OID('C') });
  const f = office.scene(snap([]), NOW).feature;
  assert.deepEqual([f.kind, f.stage, f.tour, f.view.code], ['branding', 'ready', undefined, 'C']);
  await office.handle({ act: 'br-close' });
  assert.equal(office.scene(snap([]), NOW).feature, undefined);
  assert.match(fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8'), /\['branding', '\[data-off-branding\]', createBrandingView\]/);
  assert.match(fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8'), /office-branding\.css/);
});

test('화면 문구: 가운뎃점, 줄표, 절대 경로, 개발자 말이 없고 글은 textContent로만 넣는다', async () => {
  const out = [];
  const take = h => { h.draw(); const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 3) out.push(c.textContent); else { for (const k of ['placeholder', 'aria-label']) out.push(c.getAttribute?.(k) || c[k] || ''); walk(c); } } }; walk(h.host); };
  for (const s of [SNAP(), SNAP({ read: null }), SNAP({ running: true }), SNAP({ broken: true }), CHOSEN('B'), { ok: false }]) {
    const h = await opened({ 'handoff-prepare': a => ({ ok: true, draft: { to: a.to, readId: RUN(1), optionId: OID('B'), text: '글' } }) }, s);
    take(h);
    assert.ok(h.pills().length <= 1);
    for (const [a, b] of [['br-tune'], ['br-tune'], ['br-handoff', 'development'], ['br-settings']]) { await h.go(a, b); take(h); assert.ok(h.pills().length <= 1, a); }
  }
  out.push(...[...Object.keys(K.MAKER_SAY), 'ABOUT_EMPTY', 'NO_KIT', 'x'].map(M.brandCodeSay));
  const all = out.join('\n');
  assert.ok(all.length > 2000);
  for (const bad of ['·', '—', 'JSON', '프롬프트', '토큰', '노드', '파서', 'API', 'null', 'undefined']) assert.ok(!all.includes(bad), bad);
  assert.ok(!/[A-Z]:\\|\/Users\//.test(all));
  for (const f of ['branding-view', 'branding-room', 'branding-model', 'maker-kit']) {
    const code = fs.readFileSync(new URL(`../renderer/office-${f}.mjs`, import.meta.url), 'utf8');
    assert.ok(!/innerHTML|insertAdjacentHTML/.test(code));
    assert.ok(!/[·—]/.test(code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')), f);
  }
});

/* ── REM-U2 회귀 ── */
const later = () => { let give; const p = new Promise(r => { give = r; }); return [p, v => give(v)]; };
const LOST = { ok: false };

test('REM-U2 P0-1: 복사나 저장을 기다리는 사이 로그인이 바뀌면 뒷일을 하지 않는다', async () => {
  const [css, give] = later();
  const h = await opened({ 'export-css': () => css }, CHOSEN('A'));
  const p = h.room.handle({ act: 'br-css' }); await flush();
  h.set({ ok: false, code: 'AUTH_CHANGED' }); await h.room.reload();
  give({ ok: true, css: ':root{}' }); await p; await flush();
  assert.deepEqual([h.copied.length, h.scene().stage, h.scene().live, h.scene().busy], [0, 'error', '', null]);
  const [wait, done] = later();
  const c = await opened({}, CHOSEN('A'), { copy: () => wait });
  const q = c.room.handle({ act: 'br-hex', arg: '#112233' }); await flush();
  c.set({ ok: false, code: 'SIGN_IN_REQUIRED' }); await c.room.reload();
  done(true); await q;
  assert.equal(c.scene().live, '');
});

test('REM-U2 P1-1: 저장 뒤 다시 읽지 못하면 다음 동작을 잠그고 다시 읽는다. 읽히면 풀린다', async () => {
  const h = await opened({ customize: () => { h.set(LOST); return { ok: true }; } }, CHOSEN('A'));
  await h.go('br-tune');
  await h.go('br-tune-save', '', { 'br-e-tagline': '새 슬로건' });
  assert.match(h.scene().live, /최신 상태를 다시 불러오는 중입니다/);
  assert.equal(h.scene().tune.tagline, '새 슬로건', '옛 값으로 되돌려 보이지 않는다');
  const n = h.timers.length; h.scene(); assert.ok(h.timers.length > n, '저절로 다시 읽기를 건다');
  await h.go('br-tune-save', '', { 'br-e-tagline': '더 새 슬로건' });
  assert.equal(h.of('customize').length, 1);
  assert.equal(h.scene().live, K.MAKER_STALE);
  h.set(CHOSEN('A', { activeKit: KIT('A', { tagline: '새 슬로건', updatedAt: NOW + 1 }) })); await h.room.reload();
  assert.equal(h.scene().tune.tagline, '더 새 슬로건');
  await h.go('br-tune-save', '', { 'br-e-tagline': '더 새 슬로건' });
  assert.deepEqual(h.of('customize')[1][1], { tagline: '더 새 슬로건' });
});

test('REM-U2 P1-2: 정보나 조정을 저장하는 사이 새로 적은 값은 지우지 않고, 칸은 잠근다', async () => {
  const [wait, give] = later();
  const h = await opened({ 'about-save': () => wait });
  await h.go('br-settings');
  const p = h.room.handle({ act: 'br-about-save', fields: { 'br-a-work': '새 일' } }); await flush(); h.draw();
  assert.equal(h.host.querySelector('[data-fx-f="br-a-work"]').readOnly, true);
  await h.room.handle({ act: 'br-tab', arg: OID('A'), fields: { 'br-a-work': '새 일', 'br-a-target': '더 적은 고객' } });
  h.set(SNAP({ list: { about: ABOUT({ work: '새 일' }), effective: ABOUT({ work: '새 일' }), custom: null } }));
  give({ ok: true }); await p;
  const sc = h.scene();
  assert.equal(sc.settingsOpen, true);
  assert.deepEqual(['work', 'target'].map(k => sc.settings.find(f => f.key === k).value), ['새 일', '더 적은 고객']);
  const [w2, give2] = later();
  const t = await opened({ customize: () => w2 }, CHOSEN('A'));
  await t.go('br-tune');
  const q = t.room.handle({ act: 'br-tune-save', fields: { 'br-e-tagline': ' 새  슬로건 ', 'br-e-voice': '차분하고 쉽게 말합니다.' } }); await flush();
  await t.room.handle({ act: 'br-hex', arg: '#112233', fields: { 'br-e-tagline': ' 새  슬로건 ', 'br-e-voice': '더 밝게 말합니다.' } });
  t.set(CHOSEN('A', { activeKit: KIT('A', { tagline: '새 슬로건', updatedAt: NOW + 1 }) }));
  give2({ ok: true }); await q;
  assert.deepEqual([t.scene().tune.tagline, t.scene().tune.voice], ['새 슬로건', '더 밝게 말합니다.']);
});

test('REM-U2 P1-3: 정보를 적거나 색을 조정하는 동안 시안이 오면 화면을 닫지 않고 알리기만 한다', async () => {
  const h = await opened({}, SNAP({ read: null, running: true }));
  await h.go('br-settings');
  h.host.querySelector('[data-fx-f="br-a-work"]').value = '적던 일';
  h.set(SNAP()); h.timers.at(-1)(); await flush(); h.draw();
  assert.deepEqual([h.scene().settingsOpen, h.scene().live], [true, '시안 3개를 만들었습니다. 시안으로 돌아가 확인해 주세요.']);
  assert.equal(h.host.querySelector('[data-fx-f="br-a-work"]').value, '적던 일');
  const t = await opened({}, CHOSEN('A', { running: true }));
  await t.go('br-tune');
  await t.go('br-tune-save', '', { 'br-e-tagline': '  ' });
  t.set(SNAP({ activeKit: KIT('A'), read: { id: RUN(2), at: NOW, options: ['A', 'B', 'C'].map(c => O(c, { id: OID(c).replace(/./g, { A: 'd', B: 'e', C: 'f' }[c]) })) } }));
  await t.room.reload();
  assert.ok(t.scene().tune);
  assert.equal(t.scene().tune.tagline, '  ');
});

test('REM-U2 P1-5: 넘길 글을 펼친 부서의 단추는 숨고, 고치던 글은 다른 부서 초안이 덮지 않는다', async () => {
  const h = await opened({ 'handoff-prepare': a => ({ ok: true, draft: { to: a.to, readId: RUN(1), optionId: OID('A'), text: '초안 글' } }) }, CHOSEN('A'));
  const tos = () => [...h.host.querySelectorAll('[data-fx-act="br-handoff"]')].map(b => b.dataset.fxArg);
  assert.deepEqual(tos(), ['marketing', 'development']);
  await h.go('br-handoff', 'marketing');
  assert.deepEqual(tos(), ['development']);
  await h.go('br-handoff', 'marketing', { 'mk-draft': '초안 글' });
  await h.go('br-handoff', 'development', { 'mk-draft': '고치던 글' });
  assert.deepEqual([h.of('handoff-prepare').length, h.scene().handoff.to, h.scene().handoff.text], [1, 'marketing', '고치던 글']);
  assert.match(h.scene().live, /펼쳐 둔 넘길 글/);
  await h.go('br-handoff-close');
  await h.go('br-handoff', 'development');
  assert.equal(h.scene().handoff.to, 'development');
});

test('REM-U2 P2-1: 조정하는 동안 색은 시편에만 입고, 다섯 색은 저장된 값과 복사 값이 같다', async () => {
  const h = await opened({}, CHOSEN('A'));
  await h.go('br-tune');
  const pick = h.host.querySelector('[data-br-color="primary"]');
  pick.value = '#123abc'; h.fire(pick, 'input');
  assert.equal(h.host.querySelector('.br-stage').style.getPropertyValue('--b-primary'), '#123abc');
  const want = PAL.A.primary.toUpperCase();
  assert.equal(h.host.querySelector('.br-dock').style.getPropertyValue('--b-primary'), want);
  h.host.querySelector('.br-sw').click(); await flush();
  assert.equal(h.copied.at(-1), want);
});

test('미학 04: 개발자 말이 없고, 명함 시편이 채워지며, 부서에 넘기기가 따로 묶인다', async () => {
  const h = await opened({}, CHOSEN('A'));
  assert.ok(!h.host.textContent.includes('CSS'));
  assert.deepEqual([...h.host.querySelectorAll('.br-main button')].map(b => b.textContent), ['색 코드 복사', '색과 문구 미세 조정', '웹 색 파일 저장', '브랜드 요약 저장']);
  assert.match(h.host.querySelector('.br-hand').textContent, /^부서에 넘기기마케팅부개발부$/);
  assert.deepEqual([h.host.querySelector('.br-mono').textContent, h.host.querySelector('.br-cname').textContent, h.host.querySelector('.br-ctag').textContent, h.host.querySelector('.br-cintro').textContent], ['온', '온결', 'A 슬로건', 'A 설명']);
  assert.deepEqual([...h.host.querySelectorAll('.br-ckeys span')].map(n => n.textContent), ['손맛', '온기']);
  assert.equal(h.host.querySelectorAll('.br-strip i').length, 5);
});

/* ── REM-R2 회귀 ── */
const GIVE = (patch = {}) => a => ({ ok: true, draft: { to: a.to, readId: RUN(1), optionId: OID('A'), text: a.to + ' 초안', ...patch } });

test('REM-R2-U2 P0-1: 뒤에 떠난 조회가 있어도 먼저 온 거절로 곧바로 비운다', async () => {
  const gives = []; let hold = false;
  const room = createBrandingRoom({ api: { featureSnapshot: () => (hold ? new Promise(r => gives.push(r)) : Promise.resolve(CHOSEN('A'))) }, setTimer: () => 0, clearTimer: () => {} });
  room.open('plan01'); await flush(); hold = true;
  const all = [room.reload(), room.reload()];
  gives[0]({ ok: false, code: 'AUTH_CHANGED' }); await flush();
  assert.equal(room.scene(null).stage, 'error');
  gives[1](CHOSEN('A')); await Promise.all(all);
  assert.equal(room.scene(null).stage, 'error');
});

test('REM-R2-U2 P1-1: 브랜드가 바뀌었거나 최신 판을 읽지 못했으면 넘길 글을 보내지 않는다', async () => {
  const h = await opened({ 'handoff-prepare': GIVE() }, CHOSEN('A'));
  await h.go('br-handoff', 'marketing');
  for (let i = 0; i < 3; i++) { h.set(LOST); await h.room.reload(); }
  await h.go('br-handoff-send', '', { 'mk-draft': '옛 글' });
  assert.equal(h.of('submitTask').length, 0);
  h.set(CHOSEN('A', { activeKit: KIT('A', { updatedAt: NOW + 5 }) })); await h.room.reload();
  assert.equal(h.scene().handoff, null, '읽기 실패를 거쳐도 옛 브랜드의 글은 닫는다');
  // 준비하는 사이 브랜드가 바뀌었으면 펼치지 않는다
  const g = await opened({ 'handoff-prepare': a => { g.set(CHOSEN('A', { activeKit: KIT('A', { updatedAt: NOW + 9 }) })); return GIVE()(a); } }, CHOSEN('A'));
  await g.go('br-handoff', 'marketing');
  assert.equal(g.scene().handoff, null);
  assert.match(g.scene().live, /그사이 내용이 바뀌었습니다/);
  // 초안은 왔지만 다시 읽지 못했으면 펼치지 않는다
  const l = await opened({ 'handoff-prepare': a => { l.set(LOST); return GIVE()(a); } }, CHOSEN('A'));
  await l.go('br-handoff', 'marketing');
  assert.equal(l.scene().handoff, null);
});

test('REM-R2-U2 P1-2: 받을 부서를 초안과 함께 못 박고, 사라지면 글은 두고 다시 고르게 한다', async () => {
  const list = [...DEPTS];
  const h = await opened({ 'handoff-prepare': GIVE() }, CHOSEN('A'), { departments: list });
  await h.go('br-handoff', 'marketing');
  list.splice(1, 1, { id: 'mkt999', name: '마케팅부' });
  await h.go('br-handoff-send', '', { 'mk-draft': '고친 글' });
  assert.equal(h.of('submitTask').length, 0, '이름이 같은 다른 부서로 저절로 넘기지 않는다');
  assert.match(h.scene().live, /받을 부서를 다시 골라/);
  assert.equal(h.scene().handoff.text, '고친 글');
  await h.go('br-handoff-send', '', { 'mk-draft': '고친 글', 'mk-dept': '' });
  assert.equal(h.of('submitTask').length, 0);
  assert.ok(h.host.querySelector('[data-fx-f="mk-dept"]'));
  await h.go('br-handoff-send', '', { 'mk-draft': '고친 글', 'mk-dept': 'mkt999' });
  assert.deepEqual([h.of('submitTask')[0][1].departmentId, h.scene().handoff], ['mkt999', null]);
  // 이름이 바뀌어도 같은 부서면 그대로 보낸다
  const two = [...DEPTS], r = await opened({ 'handoff-prepare': GIVE() }, CHOSEN('A'), { departments: two });
  await r.go('br-handoff', 'marketing');
  two.splice(1, 1, { id: 'mkt001', name: '홍보팀' }, { id: 'x1', name: '마케팅부' });
  await r.go('br-handoff-send', '', { 'mk-draft': '글' });
  assert.equal(r.of('submitTask')[0][1].departmentId, 'mkt001');
});

test('REM-R2-U2 P1-3: 다른 부서 초안을 준비하는 동안 편집 칸을 잠그고, 고친 글은 덮지 않는다', async () => {
  const [wait, give] = later();
  const h = await opened({ 'handoff-prepare': a => (a.to === 'development' ? wait : GIVE()(a)) }, CHOSEN('A'));
  await h.go('br-handoff', 'marketing');
  const p = h.room.handle({ act: 'br-handoff', arg: 'development', fields: {} }); await flush(); h.draw();
  const t = () => h.host.querySelector('[data-fx-f="mk-draft"]');
  assert.deepEqual([t().readOnly, t().value], [true, 'marketing 초안']);
  give(GIVE()({ to: 'development' })); await p; h.draw();
  assert.deepEqual([h.scene().handoff.to, t().value, !!t().readOnly], ['development', 'development 초안', false]);
  const [w2, give2] = later();
  const g = await opened({ 'handoff-prepare': a => (a.to === 'development' ? w2 : GIVE()(a)) }, CHOSEN('A'));
  await g.go('br-handoff', 'marketing');
  const q = g.room.handle({ act: 'br-handoff', arg: 'development', fields: {} }); await flush();
  await g.room.handle({ act: 'br-hex', arg: '#112233', fields: { 'mk-draft': '고친 글' } });
  give2(GIVE()({ to: 'development' })); await q;
  assert.deepEqual([g.scene().handoff.to, g.scene().handoff.text], ['marketing', '고친 글']);
});

test('REM-R2-U2 P1-5: 확정 답이 늦게 와도 그사이 옮긴 탭을 바꾸지 않는다', async () => {
  for (const move of [true, false]) {
    const [wait, give] = later();
    const h = await opened({ select: () => wait });
    await h.go('br-tab', OID('B'));
    const p = h.room.handle({ act: 'br-select', arg: OID('B') }); await flush();
    if (move) await h.go('br-tab', OID('C'));
    h.set(CHOSEN('B')); give({ ok: true }); await p;
    assert.equal(h.scene().view.key, OID(move ? 'C' : 'B'));
    assert.match(h.scene().live, /브랜드로 확정했습니다/);
  }
});

test('REM-R2-U2 P1-9: 마지막으로 누른 복사만 클립보드에 남는다', async () => {
  const [css, give] = later();
  const h = await opened({ 'export-css': () => css }, CHOSEN('A'));
  const p = h.room.handle({ act: 'br-css' }); await flush();
  await h.room.handle({ act: 'br-hex', arg: '#112233' });
  give({ ok: true, css: ':root{}' }); await p;
  assert.deepEqual([h.copied, h.scene().live], [['#112233'], '#112233 색을 복사했습니다.']);
  // 쓰는 중인 앞 복사가 끝난 뒤에 마지막 것만 쓴다
  const [w, done] = later(), wrote = [];
  const s = await opened({}, CHOSEN('A'), { copy: t => { wrote.push(t); return wrote.length === 1 ? w : Promise.resolve(true); } });
  const first = s.room.handle({ act: 'br-hex', arg: '#111111' }); await flush();
  const all = ['#222222', '#333333'].map(c => s.room.handle({ act: 'br-hex', arg: c })); await flush();
  assert.deepEqual(wrote, ['#111111']);
  done(true); await Promise.all([first, ...all]);
  assert.deepEqual([wrote, s.scene().live], [['#111111', '#333333'], '#333333 색을 복사했습니다.']);
});

test('REM-R2-U2 P2-1: 다시 읽기에 성공하면 불러오는 중이라는 말만 걷는다', async () => {
  const h = await opened({ customize: () => { h.set(LOST); return { ok: true }; } }, CHOSEN('A'));
  await h.go('br-tune');
  await h.go('br-tune-save', '', { 'br-e-tagline': '새 슬로건' });
  assert.match(h.scene().live, /저장했습니다.*불러오는 중/);
  h.set(CHOSEN('A', { activeKit: KIT('A', { tagline: '새 슬로건', updatedAt: NOW + 1 }) })); await h.room.reload();
  assert.equal(h.scene().live, '조정한 내용을 저장했습니다. 읽기 쉬운 정도도 다시 계산했습니다.');
  await h.go('br-tune-save', '', { 'br-e-tagline': '다음' }); await h.go('br-tune-save', '', { 'br-e-tagline': '그다음' });
  assert.equal(h.scene().live, K.MAKER_STALE);
  h.set(CHOSEN('A')); await h.room.reload();
  assert.equal(h.scene().live, '');
});

test('REM-R2-U2 P2-2: 주색을 고르는 동안 버튼 글자색도 더 잘 읽히는 쪽으로 바뀐다', async () => {
  const h = await opened({}, CHOSEN('A'));
  await h.go('br-tune');
  const hex = h.host.querySelector('[data-fx-f="br-h-primary"]'), ink = () => h.host.querySelector('.br-stage').style.getPropertyValue('--b-btn-ink');
  for (const [c, want] of [['#FFFFFF', '#111111'], ['#111111', '#FFFFFF'], ['#FFE066', '#111111'], ['#1A4FD6', '#FFFFFF']]) { hex.value = c; h.fire(hex, 'input'); assert.equal(ink(), want, c); }
  const css = fs.readFileSync(new URL('../renderer/office-branding.css', import.meta.url), 'utf8');
  for (const k of ['br-wcta', 'br-mono']) assert.match(css, new RegExp(`\\.${k}\\{[^}]*color:var\\(--b-btn-ink,var\\(--b-on\\)\\)`));
});

test('REM-R2-U2 P2-3: 대비 안내는 확인한 짝의 수와 본래의 최솟값으로 말한다', () => {
  const say = (...v) => M.brandContrastSay(v.map(value => ({ value })));
  assert.equal(say(4.5, 7, 9, 21), '네 짝 모두 작은 글을 읽기 좋습니다.');
  for (const low of [4.49, 3]) assert.equal(say(low, 7, 9, 21), '큰 제목에는 괜찮지만 작은 글에는 조정이 필요합니다.');
  for (const low of [2.99, 1]) assert.equal(say(low, 7, 9, 21), '글자가 바탕에 묻힐 수 있어 색을 조정해 주세요.');
  assert.equal(say(7, 9, 5), '확인한 3짝은 작은 글을 읽기 좋습니다.');
  assert.match(say(7, 2), /^네 짝 가운데 2짝을 확인했습니다\. 글자가 바탕에 묻힐/);
  assert.equal(say(), '아직 확인한 짝이 없습니다.');
});

test('사무실 연결(공동 템플릿 장 7.1절): 디자인부 줄에 브랜딩 시안과 홈페이지 제작이 함께 서고, 기존 부서 줄은 그대로다', () => {
  const depts = [...DEPTS, { id: 'des001', name: '디자인부' }];
  const snap = { ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null, departments: depts.map(d => ({ ...d, folder: 'C:\\' + d.id })), tasking: { tasks: [], used: [] } };
  const of = id => officeRoom(snap, {}, NOW).rows.find(r => r.key === 'd:' + id).more.filter(m => m[6] === 'feature').map(m => m[4]);
  assert.deepEqual(['branding', 'homepage'].map(f => of('des001').includes(f)), [true, true]);
  assert.deepEqual([of('plan01').includes('branding'), of('mkt001').includes('branding'), of('dev001').includes('branding'), of('dev001').includes('homepage'), of('mkt001').includes('homepage')], [true, true, false, true, false]);
});
