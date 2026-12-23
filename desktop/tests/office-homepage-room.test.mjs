// 「홈페이지 제작」(유료 4, 12-04) 작업 화면: 줄 자료, 방, 그리기(작은 DOM), 사무실 연결.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from './fixtures/orb-face-source.mjs';
import { createRequire } from 'node:module';
import * as M from '../renderer/office-homepage-model.mjs';
import * as K from '../renderer/office-maker-kit.mjs';
import { createHomepageRoom } from '../renderer/office-homepage-room.mjs';
import { createHomepageView } from '../renderer/office-homepage-view.mjs';
import { createOfficeRoom, officeRoom } from '../renderer/office-room.mjs';
import { createFeatureTourGate } from '../renderer/solio-feature-tour.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';

const require = createRequire(import.meta.url);
const backend = require('../src/office-feature-homepage.cjs');
const NOW = Date.UTC(2026, 11, 4, 3, 0, 0);
const REC = n => `20261204T0300${String(n).padStart(2, '0')}Z-11111111-1111-4111-8111-111111111111`;
const KEY = 'sk-ant-' + 'a1B2c3D4'.repeat(4);
const OWN = 'abcdef012345';
const HTML = t => `<!doctype html><html><body><h1>${t}</h1><script>alert(1)</script></body></html>`;
const D = id => ({ id, name: `${id}형 홈페이지`, concept: `${id} 설계 의도입니다.`, layoutStyle: '큰 제목과 넓은 여백', inspiredBy: ['Linear'], strengths: ['첫인상이 또렷합니다', '읽기 쉽습니다'], sections: ['첫 화면', '소개', '문의'], html: HTML(id) });
const CRAWL = [{ url: 'https://linear.app', label: 'Linear', ok: true, signals: {} }, { url: 'https://resend.com', label: 'Resend', ok: true, signals: {} }, { url: 'https://vercel.com', label: 'Vercel', ok: false, reason: 'robots', message: '이 사이트가 자동 읽기를 허용하지 않습니다.' }];
/* 본체 snapshot의 카드 꼴(office-feature-homepage.cjs cardView)과 같다 */
const C = require('../src/solio-design-catalog.cjs');
const cardOf = t => ({ id: t.id, title: t.title, summary: t.summary, siteTypes: [...t.siteTypes], moodTags: [...t.moodTags], pinned: t.pinned === true, builtin: !C.isServerTemplateId(t.id),
  layoutArchetype: t.blueprint.layoutArchetype, surfaceTone: t.blueprint.visualSystem.surfaceTone || null, paletteHint: t.blueprint.visualSystem.paletteHint ? { ...t.blueprint.visualSystem.paletteHint } : null });
const BUILTIN_CARDS = C.BUILTIN_DESIGN_TEMPLATES.map(cardOf);
const TA = 'tpl_builtin_modern_studio', TB = 'tpl_builtin_dark_tech', TC = 'tpl_builtin_editorial_saas', TD = 'tpl_builtin_local_service';
/* 서버 카탈로그 템플릿 카드 */
const SERVER = (id, siteTypes, pinned = false) => ({ ...cardOf(C.BUILTIN_DESIGN_TEMPLATES[0]), id, title: id + ' 템플릿', summary: id + ' 설명', siteTypes, pinned, builtin: false });
/* 본체 snapshot 꼴. list.referenceIds가 화면이 고른 번호(템플릿과 직접 넣은 주소)다 */
const SNAP = (patch = {}) => { const list = { about: { siteType: 'brand', goal: '', pagesNote: '' }, referenceIds: [TA, TB], sources: [], chosen: null, activeRevisionId: null, ...patch.list };
  list.templateIds = list.referenceIds.filter(M.homeIsTemplate); list.selected = list.referenceIds.filter(k => !M.homeIsTemplate(k));
  return { ok: true, broken: false, siteTypes: [], catalogState: 'fallback', templates: BUILTIN_CARDS, builtins: BUILTIN_CARDS, serverCount: 0, pendingServerTemplateIds: [], fresh: false, plan: { ready: true }, brand: { brandName: '온결', name: 'A 방향', tagline: '', palette: { primary: '#5B4636', secondary: '#A68A6D', accent: '#8A3B12', surface: '#F7F3EC', ink: '#241C15' } },
  lastCrawl: null, draftRun: null, draftRuns: [], revision: null, revisions: [], stage: 'start', canSave: true, lastError: null, pendingKind: null, running: false, ...patch, list }; };
const OWN_SRC = { id: OWN, url: 'https://shop.example/', label: 'shop.example' };
const RUN = (n = 1) => ({ id: REC(n), at: NOW + n, crawled: CRAWL, drafts: [D('A'), D('B')] });
const CHOOSE = (patch = {}) => SNAP({ draftRun: RUN(), stage: 'choose', ...patch });
const R = (n, patch = {}) => ({ ...D('A'), id: REC(10 + n), n, at: NOW + 100 + n, parentId: null, instruction: n > 1 ? '고쳐 주세요' : '', changeSummary: n > 1 ? `${n}판에서 제목을 줄였습니다.` : '고른 초안의 첫 판입니다.', html: HTML('판' + n), ...patch });
const row = n => ({ id: REC(10 + n), n, at: NOW + 100 + n, instruction: '', changeSummary: '' });
const REVISE = (n = 2, patch = {}) => SNAP({ draftRun: RUN(), stage: 'revise', list: { chosen: { runId: REC(1), draftId: 'A' }, activeRevisionId: REC(10 + n) }, revision: R(n), revisions: [row(2), row(1)].slice(n > 1 ? 0 : 1), ...patch });
const DEPTS = [{ id: 'plan01', name: '기획부' }, { id: 'mkt001', name: '마케팅부' }, { id: 'dev001', name: '개발부', tool: 'codex' }];
const flush = () => new Promise(r => setTimeout(r, 0));

function harness(answers = {}, first = SNAP(), opts = {}) {
  const calls = [], timers = [];
  let snap = first;
  const answer = (name, args) => { calls.push([name, args]); const a = answers[name]; return Promise.resolve(typeof a === 'function' ? a(args) : a ?? { ok: true }); };
  const api = { featureSnapshot: () => { calls.push(['snap']); return opts.snapshot ? opts.snapshot(snap) : Promise.resolve(snap); }, featureAction: (f, d, action, args) => { assert.equal(f, 'homepage'); return answer(action, args); }, submitTask: input => answer('submitTask', input),
    ...(opts.onCatalog ? { onHomepageCatalog: cb => { opts.onCatalog(cb); return () => {}; } } : {}) };
  const room = createHomepageRoom({ api, departments: () => opts.departments || DEPTS, makeId: () => 'id', setTimer: fn => { timers.push(fn); return timers.length; }, clearTimer: () => {} });
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const view = createHomepageView(host, p => room.handle(p), document);
  return { room, calls, timers, host, set: s => { snap = s; }, of: a => calls.filter(c => c[0] === a), scene: () => room.scene(null, { deptName: '개발부' }), draw: () => view.render(room.scene(null, { deptName: '개발부' })),
    pills: () => [...host.querySelectorAll('.oss-pill')].map(b => b.textContent), frames: () => [...host.querySelectorAll('iframe')], q: s => host.querySelector(s),
    async go(act, arg = '', fields = {}) { await room.handle({ act, arg, fields }); await flush(); this.draw(); } };
}
async function opened(...a) { const h = harness(...a); h.room.open('dev001'); await flush(); h.draw(); return h; }

test('모델: 사이트 성격, 한도, 설 부서가 본체와 같다', () => {
  assert.deepEqual(M.HOME_TYPES.map(([k]) => k), Object.keys(backend.SITE_TYPES));
  const L = backend.LIMIT;
  assert.deepEqual([M.HOME_LIMIT.selected, M.HOME_LIMIT.sources, M.HOME_LIMIT.goal, M.HOME_LIMIT.pagesNote, M.HOME_LIMIT.instruction, M.HOME_LIMIT.label], [L.selected, L.sources, L.goal, L.pagesNote, L.instruction, L.label]);
  for (const name of ['디자인부', '개발부', '기획부', '마케팅부']) assert.equal(M.attachesHomepage({ name }), backend.attach({ name }), name);
  assert.equal(M.attachesHomepage({ name: '디자인부' }), true);
});

test('모델: 처음 열 때의 단계. 고친 뒤 새 초안을 만들었으면 비교부터 보인다', () => {
  assert.deepEqual([SNAP(), CHOOSE(), REVISE()].map(M.homeFirstView), ['start', 'choose', 'revise']);
  assert.equal(M.homeFirstView(REVISE(2, { draftRun: { ...RUN(5), at: NOW + 999 } })), 'choose');
  assert.equal(M.homeFirstView(REVISE(1, { draftRun: { ...RUN(5), at: NOW + 50 } })), 'revise');
});

test('1단계: 사업계획서와 브랜드가 이어진 것을 보이고, 브랜드가 없으면 먼저 고르라고 알린다', async () => {
  const h = await opened();
  assert.match(h.q('.hp-tie').textContent, /자동으로 이어 씁니다.*온결의 색과 슬로건을 이어 씁니다/);
  assert.equal(h.host.querySelectorAll('.hp-tie .hp-colors i').length, 5);
  assert.equal(h.q('.hp-step[aria-current="step"]').textContent, '01참고 디자인과 목적');
  assert.deepEqual([...h.host.querySelectorAll('.hp-step')].map(b => b.disabled), [false, true, true]);
  assert.deepEqual(h.pills(), [M.HOME_COPY.goTemplates]);
  assert.deepEqual([...h.q('.oss-say').childNodes].map(n => n.textContent).filter(Boolean), [M.HOME_COPY.lead, M.HOME_COPY.leadSub]);
  const n = await opened({}, SNAP({ brand: null, plan: { ready: false } }));
  assert.match(n.q('.hp-tie').textContent, /브랜딩 시안을 먼저 고르면 색과 슬로건이 자동으로 이어집니다/);
});

test('추천 디자인 템플릿: 성격 탭 다섯과 카드로 고르고 빼며, 네 개를 넘기지 않는다', async () => {
  const h = await opened();
  assert.equal(h.q('.hp-tpl-zone .fx-h').firstChild.textContent, M.HOME_COPY.section);
  assert.equal(h.q('.hp-count').textContent, '2 / 4');
  assert.deepEqual([...h.host.querySelectorAll('[data-fx-act="hp-filter"]')].map(b => b.textContent), ['전체', '브랜드 소개', '제품과 앱', '서비스와 예약', '포트폴리오']);
  assert.deepEqual([h.q('[data-fx-act="hp-refresh"]').textContent, h.q('[data-fx-act="hp-recommend"]').textContent], [M.HOME_COPY.refresh, M.HOME_COPY.recommend]);
  assert.deepEqual([...h.host.querySelectorAll('.hp-tpl-pick')].map(b => b.dataset.fxArg), C.BUILTIN_IDS);
  assert.deepEqual([...h.host.querySelectorAll('.hp-tpl-pick[aria-pressed="true"]')].map(b => b.dataset.fxArg).sort(), [TA, TB].sort());
  assert.deepEqual([h.q('.hp-aux .fx-h').textContent, h.q('.hp-aux .hp-note').textContent], [M.HOME_COPY.auxTitle, M.HOME_COPY.auxNote]);
  await h.go('hp-tpl', TC); await h.go('hp-tpl', TA);
  assert.deepEqual(h.of('references-select').map(c => c[1].referenceIds), [[TA, TB, TC], [TB]]);
  h.set(SNAP({ list: { referenceIds: [TA, TB, TC, TD] } })); await h.room.reload(); h.draw();
  await h.go('hp-tpl', 'tpl_builtin_minimal_portfolio');
  assert.equal(h.scene().live, '이미 4개를 골라 새 템플릿을 넣을 자리가 없습니다. 선택 중인 항목을 하나 해제한 뒤 다시 눌러 주세요.');
  await h.go('hp-tpl', 'tpl_nope_unknown'); await h.go('hp-tpl', 'linear');
  assert.equal(h.of('references-select').length, 2);
  // 성격 탭: 보이는 카드만 바꾸고 본체에 보내지 않는다. 원클릭 추천은 지금 탭의 성격을 보낸다
  await h.go('hp-filter', 'portfolio');
  assert.deepEqual([...h.host.querySelectorAll('.hp-tpl-pick')].map(b => b.dataset.fxArg), C.BUILTIN_DESIGN_TEMPLATES.filter(t => t.siteTypes.includes('portfolio')).map(t => t.id));
  await h.go('hp-recommend'); await h.go('hp-filter', 'shop'); await h.go('hp-recommend'); await h.go('hp-refresh');
  assert.deepEqual([h.of('recommended-apply').map(c => c[1]), h.of('catalog-refresh').map(c => c[1])], [[{ siteType: 'portfolio' }, { siteType: 'portfolio' }], [{}]]);
});

test('직접 넣는 사이트: HTTPS 주소만 받고, 넣으면 그 칸만 비우고 쓰던 목적은 남긴다', async () => {
  const h = await opened({ 'source-add': () => { h.set(SNAP({ list: { referenceIds: [TA, OWN], sources: [OWN_SRC] } })); return { ok: true, selected: true }; } });
  for (const url of ['http://a.com', 'https://localhost', 'a.com', 'https://u@a.com', '', 'https://a.com/?k=' + KEY]) await h.go('hp-source-add', '', { 'hp-url': url });
  assert.equal(h.of('source-add').length, 0);
  h.q('[data-fx-f="hp-goal"]').value = '예약 늘리기'; h.q('[data-fx-f="hp-url"]').value = ' https://shop.example ';
  h.q('[data-fx-act="hp-source-add"]').click(); await flush(); await flush(); h.draw();
  assert.deepEqual(h.of('source-add')[0][1], { url: 'https://shop.example' });
  assert.deepEqual([h.q('[data-fx-f="hp-url"]').value, h.q('[data-fx-f="hp-goal"]').value], ['', '예약 늘리기']);
  assert.equal(h.q('.hp-own .hp-ref').textContent, 'shop.example');
  // 모의 판도 새 스키마(list.referenceIds)로 넘겨, 답의 selected와 실제 고른 번호가 같다
  assert.deepEqual([h.scene().start.count, h.scene().start.owned, h.scene().live, h.q('.hp-own .hp-ref').getAttribute('aria-pressed'), h.q('.hp-count').textContent], [2, 1, '참고 사이트를 넣고 골랐습니다.', 'true', '2 / 4']);
  await h.go('hp-source-remove', OWN); await h.go('hp-source-remove', 'linear');
  assert.deepEqual(h.of('source-remove').map(c => c[1]), [{ id: OWN }]);
});

test('목적: 성격과 두 칸을 바뀐 것만 저장하고, 저장하지 않은 목적은 만들기 전에 먼저 저장한다', async () => {
  const h = await opened();
  await h.go('hp-type', 'service');
  assert.equal(h.q('[data-fx-act="hp-type"][aria-pressed="true"]').textContent, '서비스와 예약');
  await h.go('hp-about-save', '', { 'hp-goal': KEY });
  assert.equal(h.of('about-save').length, 0);
  await h.go('hp-about-save', '', { 'hp-goal': '예약\n늘리기', 'hp-pagesNote': '' });
  assert.deepEqual(h.of('about-save')[0][1], { siteType: 'service', goal: '예약 늘리기' });
  await h.go('hp-generate', '', { 'hp-goal': '새 목적' });
  assert.deepEqual(h.calls.map(c => c[0]).filter(n => n !== 'snap'), ['about-save', 'about-save', 'generate']);
  const bad = await opened({ 'about-save': { ok: false, code: 'STORAGE' } });
  await bad.go('hp-generate', '', { 'hp-goal': '새 목적' });
  assert.equal(bad.of('generate').length, 0, '목적을 저장하지 못했으면 만들지 않는다');
});

test('만들기: 맡긴 뒤 다시 읽고, 초안이 오면 비교로 간다', async () => {
  const h = await opened({ generate: () => { h.set(SNAP({ running: true, pendingKind: 'generate' })); return { ok: true, queued: true }; } });
  h.q('.oss-pill').click(); await flush(); await flush(); h.draw();
  assert.deepEqual(h.of('generate')[0][1], { expectedReferenceIds: [TA, TB] });
  assert.equal(h.q('.oss-pill').disabled, true);
  assert.match(h.q('.oss-say').textContent, /초안 2개를 만들고 있습니다/);
  h.set(CHOOSE()); h.timers.at(-1)(); await flush(); h.draw();
  assert.deepEqual([h.scene().view, h.scene().live], ['choose', '초안 2개를 만들었습니다.']);
});

test('참고 사이트를 모두 읽지 못하면 까닭을 보이고, 참고 사이트 없이 만들 수 있다', async () => {
  const failed = CRAWL.map(c => ({ ...c, ok: false, message: '사이트에 연결하지 못했습니다.' }));
  // 직접 넣은 주소만 고른 판. 템플릿이 없어 주소를 모두 읽지 못하면 멈춘다
  const own = { list: { referenceIds: [OWN], sources: [OWN_SRC] } };
  const h = await opened({ generate: a => { if (a.proceedWithoutReferences) return { ok: true, queued: true }; h.set(SNAP({ ...own, lastCrawl: { at: NOW, crawled: failed } })); return { ok: false, code: 'REFERENCES_FAILED', crawled: failed }; } }, SNAP(own));
  assert.deepEqual(h.pills(), [M.HOME_COPY.goMixed]);
  assert.equal(!!h.q('[data-fx-act="hp-generate-plain"]'), false);
  await h.go('hp-generate');
  assert.equal(h.host.querySelectorAll('.hp-miss li').length, 3);
  assert.match(h.q('.hp-miss').textContent, /Linear: 사이트에 연결하지 못했습니다/);
  h.q('[data-fx-act="hp-generate-plain"]').click(); await flush();
  assert.deepEqual(h.of('generate')[1][1], { proceedWithoutReferences: true, expectedReferenceIds: [OWN] });
  assert.equal([...h.host.querySelectorAll('[data-fx-act="hp-generate-plain"]')][0].textContent, M.HOME_COPY.goPlain);
  const queued = await opened({}, SNAP({ ...own, lastError: { code: 'REFERENCES_FAILED', kind: 'generate' }, lastCrawl: { at: NOW, crawled: failed } }));
  assert.ok(queued.q('[data-fx-act="hp-generate-plain"]'), '업무 줄에서 실패해도 같은 길을 준다');
});

test('2단계: 초안 둘을 나란히 보이고, 실제로 읽은 사이트와 설계 의도, 강점, 구성을 적는다', async () => {
  const h = await opened({}, CHOOSE());
  assert.equal(h.q('.hp-crawl').textContent, '참고한 디자인: Linear, Resend (레이아웃과 색 구조 반영)');
  assert.match(h.q('.hp-miss').textContent, /Vercel: 이 사이트가 자동 읽기를 허용하지 않습니다/);
  assert.deepEqual([...h.host.querySelectorAll('.hp-draft')].map(n => n.getAttribute('aria-label')), ['초안 A A형 홈페이지', '초안 B B형 홈페이지']);
  assert.match(h.q('.hp-draft').textContent, /A 설계 의도입니다.*첫인상이 또렷합니다.*Linear.*첫 화면, 소개, 문의/);
  assert.deepEqual(h.frames().map(f => f.getAttribute('srcdoc')), [HTML('A'), HTML('B')]);
  h.q('.hp-open').click(); await flush(); h.draw();
  assert.deepEqual([h.frames().length, h.frames()[0].getAttribute('srcdoc'), h.pills()], [1, HTML('A'), ['초안 A로 계속 만들기']]);
  await h.go('hp-device', 'mobile');
  assert.ok(h.q('.hp-frame.phone'));
  await h.go('hp-zoom', 'B');
  assert.equal(h.frames()[0].getAttribute('srcdoc'), HTML('B'));
});

test('보안: 모든 미리보기는 sandbox를 빈 값으로 걸고, 스크립트와 같은 출처를 허용하는 글이 코드에 없다', async () => {
  for (const [snap, steps] of [[CHOOSE(), [[], ['hp-zoom', 'A']]], [REVISE(), [[], ['hp-device', 'mobile']]]]) {
    const h = await opened({}, snap);
    for (const s of steps) {
      if (s.length) await h.go(...s);
      assert.ok(h.frames().length);
      for (const f of h.frames()) {
        assert.equal(f.getAttribute('sandbox'), '');
        assert.equal(f.getAttribute('referrerpolicy'), 'no-referrer');
        assert.ok(f.getAttribute('title'));
        assert.equal(f.getAttribute('src'), null);
      }
      assert.equal(!!h.q('script'), false);
    }
  }
  const code = fs.readFileSync(new URL('../renderer/office-homepage-view.mjs', import.meta.url), 'utf8');
  assert.ok(!/allow-scripts|allow-same-origin|allow-top|allow-popups|allow-forms|contentWindow|contentDocument/.test(code));
  assert.ok(code.indexOf("setAttribute('sandbox', '')") < code.indexOf("setAttribute('srcdoc'"), 'sandbox를 글보다 먼저 건다');
});

test('초안 고르기: 고르면 3단계로 가고, 이미 고르던 초안은 이어 간다고 알린다', async () => {
  const h = await opened({ select: a => { h.set(REVISE(1)); return { ok: true, resumed: a.draftId === 'B', revision: R(1) }; } }, CHOOSE());
  await h.go('hp-select', 'C');
  assert.equal(h.of('select').length, 0);
  [...h.host.querySelectorAll('[data-fx-act="hp-select"]')][0].click(); await flush(); await flush(); h.draw();
  assert.deepEqual(h.of('select')[0][1], { runId: REC(1), draftId: 'A' });
  assert.deepEqual([h.scene().view, h.frames()[0].getAttribute('srcdoc')], ['revise', HTML('판1')]);
  await h.go('hp-step', 'choose');
  assert.match(h.q('.hp-now').textContent, /지금 고치는 초안/);
  assert.deepEqual(h.pills(), ['초안 A로 계속 만들기']);
  await h.go('hp-step', 'revise');
  assert.equal(h.scene().view, 'revise');
});

test('같이 만들기: 빠른 제안이 칸을 채우고, 요청을 보내면 잠기며, 새 판이 오면 칸을 비운다', async () => {
  const h = await opened({ revise: () => { h.set(REVISE(1, { running: true, pendingKind: 'revise' })); return { ok: true, queued: true }; } }, REVISE(1));
  assert.deepEqual([...h.host.querySelectorAll('.hp-chip')].map(b => b.textContent), [...M.HOME_CHIPS]);
  const frame = h.frames()[0];
  h.host.querySelectorAll('.hp-chip')[1].click(); await flush(); h.draw();
  assert.equal(h.q('.hp-ask').value, '가격표 3칸 섹션 추가');
  assert.equal(h.frames()[0], frame, '제안을 눌러도 미리보기가 다시 열리지 않는다');
  h.q('[data-fx-act="hp-revise"]').click(); await flush(); await flush(); h.draw();
  assert.deepEqual(h.of('revise')[0][1], { instruction: '가격표 3칸 섹션 추가' });
  assert.deepEqual([h.q('.hp-ask').readOnly, h.q('.hp-ask').value, h.q('[data-fx-act="hp-revise"]').disabled], [true, '가격표 3칸 섹션 추가', true]);
  assert.ok(h.q('.fx-breath'));
  h.set(REVISE(2)); h.timers.at(-1)(); await flush(); h.draw();
  assert.deepEqual([h.q('.hp-ask').value, h.scene().revise.n, h.scene().live], ['', 2, '2판을 만들었습니다.']);
  assert.match(h.q('.hp-change').textContent, /2판에서 제목을 줄였습니다/);
});

test('같이 만들기: 빈 요청, 긴 요청, 비밀값은 보내지 않고, 실패하면 적은 요청이 남는다', async () => {
  const h = await opened({ revise: { ok: false, code: 'AI' } }, REVISE(1));
  for (const t of ['  ', '가'.repeat(1001), '키는 ' + KEY]) await h.go('hp-revise', '', { 'hp-instruction': t });
  assert.equal(h.of('revise').length, 0);
  await h.go('hp-revise', '', { 'hp-instruction': '제목을 줄여 주세요' });
  assert.deepEqual([h.scene().revise.request, h.scene().revise.locked, h.scene().live], ['제목을 줄여 주세요', false, M.homeCodeSay('AI')]);
  // 업무 줄에서 멈춘 요청도 남는다
  const q = await opened({ revise: () => { q.set(REVISE(1, { running: true, pendingKind: 'revise' })); return { ok: true, queued: true }; } }, REVISE(1));
  q.q('.hp-ask').value = '여백을 넓게';
  q.q('[data-fx-act="hp-revise"]').click(); await flush(); await flush(); q.draw();
  assert.equal(q.q('.hp-ask').readOnly, true);
  q.set(REVISE(1, { lastError: { code: 'AI', kind: 'revise' } })); await q.room.reload(); q.draw();
  assert.deepEqual([q.q('.hp-ask').value, !!q.q('.hp-ask').readOnly], ['여백을 넓게', false]);
  assert.ok(q.q('.hp-err'));
});

test('판 되돌리기: 판 단추를 누르면 그 판을 보이고, 지금 판이나 모르는 판은 보내지 않는다', async () => {
  const h = await opened({ revert: () => { h.set(REVISE(1, { revisions: [row(2), row(1)] })); return { ok: true, revision: R(1) }; } }, REVISE(2));
  assert.deepEqual([...h.host.querySelectorAll('[data-fx-act="hp-revert"]')].map(b => [b.textContent, b.getAttribute('aria-pressed')]), [['1판', 'false'], ['2판', 'true']]);
  await h.go('hp-revert', REC(12)); await h.go('hp-revert', REC(40));
  assert.equal(h.of('revert').length, 0);
  h.q('[data-fx-act="hp-revert"]').click(); await flush(); await flush(); h.draw();
  assert.deepEqual(h.of('revert')[0][1], { revisionId: REC(11) });
  assert.deepEqual([h.frames()[0].getAttribute('srcdoc'), h.scene().live], [HTML('판1'), '1판으로 되돌렸습니다.']);
});

test('기기 전환: 데스크톱 1440과 모바일 390을 오가고 다른 값은 받지 않는다', async () => {
  const h = await opened({}, REVISE());
  assert.deepEqual([...h.host.querySelectorAll('[data-fx-act="hp-device"]')].map(b => b.textContent), ['데스크톱 1440', '모바일 390']);
  assert.ok(h.q('.hp-frame.desk'));
  [...h.host.querySelectorAll('[data-fx-act="hp-device"]')][1].click(); await flush(); h.draw();
  assert.ok(h.q('.hp-frame.phone'));
  await h.go('hp-device', 'tablet');
  assert.equal(h.scene().revise.device, 'mobile');
  const css = fs.readFileSync(new URL('../renderer/office-homepage.css', import.meta.url), 'utf8');
  assert.match(css, /\.hp-frame\.desk iframe\{width:1440px/);
  assert.match(css, /\.hp-frame\.phone\{width:min\(390px/);
});

test('HTML 저장과 개발부에 넘기기: 초안을 확인하고 고친 뒤 개발부 일감으로 넘긴다', async () => {
  const h = await opened({ 'export-html': { ok: true, fileName: 'index.html' }, 'handoff-prepare': { ok: true, draft: { to: 'development', revisionId: REC(12), n: 2, name: 'A', text: '만들어 주세요' } } }, REVISE(2));
  await h.go('hp-export');
  assert.deepEqual([h.of('export-html')[0][1], h.scene().live], [{}, 'index.html 이름으로 저장했습니다.']);
  await h.go('hp-handoff');
  assert.deepEqual([h.of('handoff-prepare')[0][1], h.of('submitTask').length, h.pills()], [{}, 0, ['개발부에 넘기기']]);
  await h.go('hp-handoff-send', '', { 'mk-draft': '고친 글' });
  assert.deepEqual(h.of('submitTask')[0][1], { id: 'id', provider: 'codex', departmentId: 'dev001', prompt: '고친 글' });
  assert.equal(h.scene().handoff, null);
  // 초안이 다른 판의 것이면 펼치지 않는다
  const o = await opened({ 'handoff-prepare': { ok: true, draft: { to: 'development', revisionId: REC(11), text: 'x' } } }, REVISE(2));
  await o.go('hp-handoff');
  assert.equal(o.scene().handoff, null);
  const no = await opened({}, REVISE(2, { canSave: false }), { departments: [] });
  assert.equal(!!no.q('[data-fx-act="hp-export"]'), false);
  await no.go('hp-handoff');
  assert.match(no.scene().live, /개발부가 아직 없습니다/);
});

test('세대와 경합: 앞 방의 늦은 답은 버리고, 한 번에 한 동작만 보내며, 로그인이 거절되면 바로 비운다', async () => {
  let give;
  const room = createHomepageRoom({ api: { featureSnapshot: (f, d) => (d === 'a' ? new Promise(r => { give = r; }) : Promise.resolve(SNAP())) }, setTimer: () => 0, clearTimer: () => {} });
  room.open('a'); room.close(); room.open('b'); await flush();
  give(REVISE()); await flush();
  assert.equal(room.scene(null).view, 'start');
  let done;
  const h = await opened({ select: () => new Promise(r => { done = r; }) }, CHOOSE());
  const first = h.room.handle({ act: 'hp-select', arg: 'A' });
  await h.room.handle({ act: 'hp-select', arg: 'B' });
  assert.equal(h.of('select').length, 1);
  h.room.close(); h.room.open('dev001'); await flush();
  done({ ok: true }); await first;
  assert.deepEqual([h.scene().view, h.scene().live], ['choose', '']);
  for (const code of ['NOT_ALLOWED', 'AUTH_CHANGED', 'SIGN_IN_REQUIRED', 'FORBIDDEN']) {
    const r = await opened({ 'export-html': { ok: false, code } }, REVISE());
    await r.go('hp-export', '', { 'hp-instruction': '쓰던 요청' });
    assert.deepEqual([r.scene().stage, r.frames().length], ['error', 0], code);
    r.set(REVISE()); await r.room.reload(); r.draw();
    assert.equal(r.q('.hp-ask').value, '', '앞 계정이 쓰던 요청이 남지 않는다');
  }
});

test('사무실 연결: 두 부서와 한 번 쓴 부서에 줄이 서고, 첫 안내 뒤 방이 열리고 닫힌다', async () => {
  const depts = [...DEPTS, { id: 'des001', name: '디자인부' }];
  const snap = used => ({ ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null, departments: depts.map(d => ({ ...d, folder: 'C:\\' + d.id })), tasking: { tasks: [], used } });
  const has = (used, id) => officeRoom(snap(used), {}, NOW).rows.find(r => r.key === 'd:' + id).more.some(m => m[6] === 'feature' && m[4] === 'homepage' && m[1] === '홈페이지 제작');
  // 본체 attach와 같은 세 부서(디자인부, 개발부, 기획부)에 실제 사무실 연결 경로에서 줄이 선다
  assert.deepEqual([has([], 'des001'), has([], 'dev001'), has([], 'plan01'), has([], 'mkt001'), has(['homepage/mkt001'], 'mkt001')], [true, true, true, false, true]);
  const prefs = { reportStyle: 'brief', permissionMode: 'confirm', featureTutorialsSeen: [] };
  const gate = createFeatureTourGate({ api: { snapshot: async () => ({ ok: true, preferences: prefs }), markFeatureSeen: async () => ({ ok: true, preferences: prefs }) } });
  gate.sync('a'); await flush();
  const office = createOfficeRoom({ api: { featureSnapshot: async () => REVISE(), featureAction: async () => ({ ok: true }) }, tour: gate, snapshot: () => snap([]) });
  await office.handle({ act: 'feature-open', key: 'd:dev001', arg: 'homepage' }); await flush();
  assert.equal(office.scene(snap([]), NOW).feature.tour.title, '홈페이지 제작');
  await office.handle({ act: 'tour-done', arg: 'homepage' });
  await office.handle({ act: 'hp-device', arg: 'mobile' });
  const f = office.scene(snap([]), NOW).feature;
  assert.deepEqual([f.kind, f.view, f.tour, f.revise.device], ['homepage', 'revise', undefined, 'mobile']);
  await office.handle({ act: 'hp-close' });
  assert.equal(office.scene(snap([]), NOW).feature, undefined);
  assert.match(fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8'), /\['homepage', '\[data-off-homepage\]', createHomepageView\]/);
  assert.match(fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8'), /office-homepage\.css/);
});

test('화면 문구: 가운뎃점, 줄표, 절대 경로, 개발자 말이 없고 글은 textContent로만 넣는다', async () => {
  const out = [];
  const take = h => { h.draw(); const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 3) out.push(c.textContent); else { for (const k of ['placeholder', 'aria-label', 'title']) out.push(c.getAttribute?.(k) || ''); walk(c); } } }; walk(h.host); assert.ok(h.pills().length <= 1); };
  const server = [SERVER('tpl_server_a1', ['brand'], true), SERVER('tpl_server_a2', ['product'])];
  for (const s of [SNAP(), SNAP({ list: { referenceIds: [], sources: [OWN_SRC] } }), SNAP({ list: { referenceIds: [TA, OWN], sources: [OWN_SRC] } }), SNAP({ running: true, pendingKind: 'generate' }), SNAP({ catalogState: 'cached', templates: server, serverCount: 2, list: { referenceIds: [TA, 'tpl_server_gone'] }, pendingServerTemplateIds: ['tpl_server_gone'] }),
    SNAP({ catalogState: 'live', templates: server, serverCount: 2 }), CHOOSE(), CHOOSE({ draftRun: { ...RUN(), templates: [{ id: TA, title: '강렬한 스튜디오 브랜드형' }] } }), REVISE(), REVISE(2, { running: true, pendingKind: 'revise' }), SNAP({ broken: true }), { ok: false }]) {
    const h = await opened({ 'handoff-prepare': { ok: true, draft: { to: 'development', revisionId: REC(12), text: '글' } } }, s);
    take(h);
    for (const [a, b] of [['hp-zoom', 'B'], ['hp-handoff'], ['hp-settings'], ['hp-settings']]) { await h.go(a, b); take(h); }
  }
  out.push(...[...Object.keys(K.MAKER_SAY), 'DUPLICATE', 'ABOUT_EMPTY', 'NO_REFERENCES', 'REFERENCES_FAILED', 'NO_DRAFT', 'CHANGED', 'SELECTION_CHANGED', 'LIMIT_EXCEEDED', 'ROLLBACK_LIMIT_EXCEEDED', 'CATALOG_OFFLINE', 'ENTITLEMENT_REQUIRED', 'TEMPLATES_REMOVED', 'x'].map(c => M.homeCodeSay(c)), M.homeCodeSay('LIMIT', 'source-add'));
  out.push(...Object.values(M.HOME_COPY).map(v => (typeof v === 'function' ? v(2) : v)));
  const all = out.join('\n');
  assert.ok(all.length > 2000);
  for (const bad of ['·', '—', 'JSON', '프롬프트', '토큰', '노드', '파서', 'API', 'null', 'undefined']) assert.ok(!all.includes(bad), bad);
  assert.ok(!/[A-Z]:\\|\/Users\//.test(all));
  for (const f of ['view', 'room', 'model']) {
    const code = fs.readFileSync(new URL(`../renderer/office-homepage-${f}.mjs`, import.meta.url), 'utf8');
    assert.ok(!/innerHTML|insertAdjacentHTML/.test(code));
    assert.ok(!/[·—]/.test(code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')), f);
  }
});

/* ── REM-U2 회귀 ── */
const later = () => { let give; const p = new Promise(r => { give = r; }); return [p, v => give(v)]; };

test('REM-U2 P0-1: 저장을 기다리는 사이 로그인이 바뀌면 늦은 답을 버린다', async () => {
  const [wait, give] = later();
  const h = await opened({ 'export-html': () => wait }, REVISE());
  const p = h.room.handle({ act: 'hp-export' }); await flush();
  h.set({ ok: false, code: 'AUTH_CHANGED' }); await h.room.reload();
  give({ ok: true, fileName: 'index.html' }); await p;
  assert.deepEqual([h.scene().stage, h.scene().live, h.scene().busy], ['error', '', null]);
});

test('REM-U2 P1-1: 고른 사이트를 다시 읽지 못하면 다음 고르기를 잠그고, 읽히면 새 목록에서 이어 고른다', async () => {
  const h = await opened({ 'references-select': () => { h.set({ ok: false }); return { ok: true }; } });
  await h.go('hp-tpl', TC);
  await h.go('hp-tpl', TA);
  assert.equal(h.of('references-select').length, 1, '옛 목록으로 덮어쓰지 않는다');
  assert.equal(h.scene().live, K.MAKER_STALE);
  h.set(SNAP({ list: { referenceIds: [TA, TB, TC] } }));
  h.timers.at(-1)(); await flush();
  await h.go('hp-tpl', TA);
  assert.deepEqual(h.of('references-select')[1][1].referenceIds, [TB, TC]);
});

test('REM-U2 P1-2: 목적과 사이트를 저장하는 사이 새로 적은 값은 남고, 보낸 칸은 잠긴다', async () => {
  const [wait, give] = later();
  const h = await opened({ 'about-save': () => wait });
  const p = h.room.handle({ act: 'hp-about-save', fields: { 'hp-goal': '첫 목표' } }); await flush(); h.draw();
  assert.equal(h.q('[data-fx-f="hp-goal"]').readOnly, true);
  assert.ok(!h.q('[data-fx-f="hp-url"]').readOnly);
  h.q('[data-fx-f="hp-pagesNote"]').value = '더 적은 구성';
  await h.room.handle({ act: 'hp-type', arg: 'service', fields: { 'hp-goal': '첫 목표', 'hp-pagesNote': '더 적은 구성' } });
  h.set(SNAP({ list: { about: { siteType: 'brand', goal: '첫 목표', pagesNote: '' } } }));
  give({ ok: true }); await p; h.draw();
  const s = h.scene().start;
  assert.deepEqual([s.goal, s.siteType, s.pagesNote, h.q('[data-fx-f="hp-pagesNote"]').value], ['첫 목표', 'service', '더 적은 구성', '더 적은 구성']);
  const [w2, give2] = later();
  const u = await opened({ 'source-add': () => w2 });
  const q = u.room.handle({ act: 'hp-source-add', fields: { 'hp-url': 'https://a.example', 'hp-label': '' } }); await flush(); u.draw();
  assert.equal(u.q('[data-fx-f="hp-url"]').readOnly, true);
  u.q('[data-fx-f="hp-url"]').value = 'https://b.example';
  await u.room.handle({ act: 'hp-type', arg: 'product', fields: { 'hp-url': 'https://b.example', 'hp-label': '' } });
  give2({ ok: true, selected: true }); await q; u.draw();
  assert.equal(u.q('[data-fx-f="hp-url"]').value, 'https://b.example');
});

test('REM-U2 P1-3: 목적을 고치는 동안 초안이나 새 판이 오면 화면과 쓰던 글, 초점을 지키고 알린다', async () => {
  const run = n => CHOOSE({ draftRun: { ...RUN(n), id: REC(n) } });
  const h = await opened({}, SNAP({ running: true, pendingKind: 'generate' }));
  const goal = () => h.q('[data-fx-f="hp-goal"]');
  goal().focus(); goal().value = '적던 목표'; goal().dispatchEvent(new (h.host.ownerDocument.defaultView.Event)('input', { bubbles: true }));
  h.set(run(1)); h.timers.at(-1)(); await flush(); h.draw();
  assert.deepEqual([h.scene().view, h.scene().live, goal().value], ['start', '초안 2개를 만들었습니다. 02 초안 둘 비교와 선택에서 확인해 주세요.', '적던 목표']);
  assert.equal(h.host.ownerDocument.activeElement, goal());
  // 설정을 열어 둔 채 판이 와도 같다
  const r = await opened({ revise: () => { r.set(REVISE(1, { running: true, pendingKind: 'revise' })); return { ok: true, queued: true }; } }, REVISE(1));
  await r.go('hp-revise', '', { 'hp-instruction': '고쳐 주세요' });
  await r.go('hp-settings');
  r.set(REVISE(2)); await r.room.reload();
  assert.equal(r.scene().view, 'start');
  assert.match(r.scene().live, /2판을 만들었습니다\. 03 같이 계속 만들기에서/);
  // 만들기를 누르고 기다리기만 했으면 비교로 간다
  const g = await opened({ generate: () => { g.set(CHOOSE({ running: true, pendingKind: 'generate' })); return { ok: true, queued: true }; } }, CHOOSE());
  await g.go('hp-settings');
  await g.go('hp-generate');
  g.set(run(2)); await g.room.reload();
  assert.equal(g.scene().view, 'choose');
});

test('REM-U2 P1-4: 적던 수정 요청은 판마다 따로 남는다. 다른 초안으로 넘어가지 않고 돌아오면 다시 보인다', async () => {
  const A = REVISE(1), B = REVISE(1, { list: { chosen: { runId: REC(1), draftId: 'B' }, activeRevisionId: REC(30) }, revision: R(1, { ...D('B'), id: REC(30) }), revisions: [{ ...row(1), id: REC(30) }] });
  const h = await opened({ select: a => { h.set(a.draftId === 'B' ? B : A); return { ok: true, revision: {} }; } }, A);
  h.q('.hp-ask').value = 'A에게 할 말';
  await h.go('hp-step', 'choose', { 'hp-instruction': 'A에게 할 말' });
  await h.go('hp-select', 'B');
  assert.deepEqual([h.scene().revise.id, h.q('.hp-ask').value], [REC(30), '']);
  await h.go('hp-step', 'choose', { 'hp-instruction': 'B에게 할 말' });
  await h.go('hp-select', 'A');
  assert.equal(h.q('.hp-ask').value, 'A에게 할 말');
  // 쓰는 도중 다른 판이 와도 칸의 글이 새 판으로 옮겨 가지 않는다
  h.q('.hp-ask').value = 'A에게 더 할 말'; h.q('.hp-ask').dispatchEvent(new (h.host.ownerDocument.defaultView.Event)('input', { bubbles: true }));
  h.set(B); await h.room.reload(); h.draw();
  assert.equal(h.q('.hp-ask').value, 'B에게 할 말');
  h.set(A); await h.room.reload(); h.draw();
  assert.equal(h.q('.hp-ask').value, 'A에게 더 할 말');
});

test('REM-U2 P1-5: 넘길 글을 펼친 동안 같은 준비 단추가 없고, 다시 불러도 고치던 글이 남는다', async () => {
  const h = await opened({ 'handoff-prepare': { ok: true, draft: { to: 'development', revisionId: REC(12), n: 2, text: '초안' } } }, REVISE(2));
  assert.ok(h.q('[data-fx-act="hp-handoff"]'));
  await h.go('hp-handoff');
  assert.equal(!!h.q('[data-fx-act="hp-handoff"]'), false);
  await h.go('hp-handoff', '', { 'mk-draft': '고치던 글' });
  assert.deepEqual([h.of('handoff-prepare').length, h.scene().handoff.text], [1, '고치던 글']);
});

test('REM-U2 P1-6: 빠른 제안은 적은 글 뒤에 덧붙고, 같은 제안은 한 번만 들어간다', async () => {
  const h = await opened({}, REVISE(1)), chips = h.host.querySelectorAll('.hp-chip');
  h.q('.hp-ask').value = '제목을 파랗게 ';
  chips[1].click(); chips[1].click(); chips[2].click();
  assert.equal(h.q('.hp-ask').value, '제목을 파랗게\n가격표 3칸 섹션 추가\n문의하기 영역 강조');
});

test('REM-U2 P1-7과 P2-2, 미학 05 06: 모바일은 늘 390px로 그리고, 첫 화면에 단추와 요청 줄이 선다', async () => {
  const css = fs.readFileSync(new URL('../renderer/office-homepage.css', import.meta.url), 'utf8');
  assert.match(css, /\.hp-frame\.phone\{[^}]*container-type:size/);
  assert.match(css, /\.hp-frame\.phone iframe\{width:390px;[^}]*scale\(tan\(atan2\(100cqw,390px\)\)\)/);
  assert.match(css, /\.hp-frame\.mini\{aspect-ratio:16 \/ 10\}/);
  assert.match(css, /\.hp-stage\.work \.hp-frame\.desk\{height:clamp\(300px,42vh,410px\)\}/);
  assert.deepEqual(M.HOME_CHIPS[0], '첫 화면 문구를 더 짧고 강렬하게');
  const h = await opened({}, CHOOSE());
  assert.deepEqual([...h.q('.hp-draft').children].map(n => n.className.split(' ')[0] + (n.className.includes('hp-dfoot') ? '.foot' : '')), ['hp-dname', 'hp-shot', 'hp-concept', 'oss-row.foot', 'hp-info'], '확정 단추가 긴 설명보다 먼저 온다');
});

/* ── REM-R2 회귀 ── */
const HAND = n => ({ ok: true, draft: { to: 'development', revisionId: REC(10 + n), n, text: '초안' } });

test('REM-R2-U2 P1-1: 판을 되돌린 뒤 다시 읽지 못해도 옛 판의 글을 보내지 않고, 복구되면 닫는다', async () => {
  const h = await opened({ 'handoff-prepare': HAND(2), revert: () => { h.set({ ok: false }); return { ok: true, revision: R(1) }; } }, REVISE(2));
  await h.go('hp-handoff');
  await h.go('hp-revert', REC(11));
  await h.go('hp-handoff-send', '', { 'mk-draft': '옛 글' });
  assert.equal(h.of('submitTask').length, 0);
  assert.equal(h.scene().live, K.MAKER_STALE);
  await h.room.reload(); await h.room.reload();
  assert.equal(h.scene().stage, 'error');
  h.set(REVISE(1, { revisions: [row(2), row(1)] })); await h.room.reload();
  assert.deepEqual([h.scene().stage, h.scene().handoff], ['ready', null]);
});

test('REM-R2-U2 P1-4: 지금 단계를 다시 눌러도 넘길 글과 크게 보기가 그대로다', async () => {
  const h = await opened({ 'handoff-prepare': HAND(2) }, REVISE(2));
  await h.go('hp-handoff');
  await h.go('hp-step', 'revise', { 'mk-draft': '고치던 글' });
  assert.equal(h.scene().handoff.text, '고치던 글');
  const c = await opened({}, CHOOSE());
  await c.go('hp-zoom', 'B'); await c.go('hp-step', 'choose');
  assert.equal(c.scene().choose.zoom, 'B');
});

test('REM-R2-U2 P1-5: 초안 고르기 답이 늦게 와도 그사이 옮긴 단계에 머문다', async () => {
  const [wait, give] = later();
  const h = await opened({ select: () => wait }, CHOOSE());
  const p = h.room.handle({ act: 'hp-select', arg: 'A' }); await flush();
  await h.go('hp-step', 'start');
  h.set(REVISE(1)); give({ ok: true, revision: R(1) }); await p;
  assert.equal(h.scene().view, 'start');
  assert.match(h.scene().live, /03 같이 계속 만들기에서/);
});

test('REM-R2-U2 P1-6: 설정을 닫으면 열기 직전 단계로 돌아가고, 그 단계가 사라졌으면 맞는 단계로 간다', async () => {
  for (const [from, open] of [['choose', ['hp-settings']], ['revise', ['hp-settings']], ['choose', ['hp-step', 'start']]]) {
    const h = await opened({}, REVISE(2));
    await h.go('hp-step', from); await h.go(...open);
    assert.equal(h.scene().view, 'start');
    await h.go('hp-settings');
    assert.equal(h.scene().view, from);
  }
  const g = await opened({}, REVISE(2));
  await g.go('hp-settings'); g.set(CHOOSE()); await g.room.reload(); await g.go('hp-settings');
  assert.equal(g.scene().view, 'choose');
});

test('REM-R2-U2 P1-7: 만들기는 목적 저장부터 한 잠금이고, 그사이 바뀐 값은 다시 저장한 뒤 만든다', async () => {
  const [wait, give] = later();
  let n = 0, kept = SNAP().list.about;
  const store = a => { kept = { ...kept, ...a }; h.set(SNAP({ list: { about: kept } })); return { ok: true }; };
  const h = await opened({ 'about-save': a => (n++ ? store(a) : wait.then(() => store(a))) });
  const p = h.room.handle({ act: 'hp-generate', fields: { 'hp-goal': '첫 목표' } }); await flush(); h.draw();
  assert.equal(h.scene().busy, 'generate');
  assert.equal(h.q('[data-fx-f="hp-goal"]').readOnly, true);
  assert.ok([...h.host.querySelectorAll('[data-fx-act="hp-type"]')].every(b => b.disabled));
  await h.room.handle({ act: 'hp-type', arg: 'service', fields: { 'hp-goal': '나중 목표' } });
  give(); await p;
  assert.deepEqual(h.calls.map(c => c[0]).filter(x => x !== 'snap'), ['about-save', 'about-save', 'generate']);
  assert.deepEqual([kept.goal, kept.siteType, h.scene().busy], ['나중 목표', 'brand', null]);
  const bad = await opened({ 'about-save': { ok: false, code: 'STORAGE' } });
  await bad.go('hp-generate', '', { 'hp-goal': 'x' });
  const lost = await opened({ 'about-save': () => { lost.set({ ok: false }); return { ok: true }; } });
  await lost.go('hp-generate', '', { 'hp-goal': 'x' });
  for (const b of [bad, lost]) assert.deepEqual([b.scene().busy, b.of('generate').length], [null, 0]);
});

test('REM-R2-U2 P1-8: 맡긴 수정의 결과를 확인할 때까지 칸을 잠그고, 확인되면 푼다', async () => {
  for (const [after, want] of [[REVISE(2), ['', false]], [REVISE(1, { lastError: { code: 'AI', kind: 'revise' } }), ['여백을 넓게', false]]]) {
    const h = await opened({ revise: () => { h.set({ ok: false }); return { ok: true, queued: true }; } }, REVISE(1));
    h.q('.hp-ask').value = '여백을 넓게';
    await h.go('hp-revise', '', { 'hp-instruction': '여백을 넓게' });
    assert.deepEqual([h.q('.hp-ask').readOnly, h.q('[data-fx-act="hp-revise"]').disabled, !!h.q('.fx-breath')], [true, true, true]);
    assert.ok(h.timers.length, '결과를 확인하러 저절로 다시 읽는다');
    await h.go('hp-revise', '', { 'hp-instruction': '또' });
    assert.equal(h.of('revise').length, 1);
    await h.room.reload(); await h.room.reload();
    assert.equal(h.scene().stage, 'error');
    h.set(after); await h.room.reload(); h.draw();
    assert.deepEqual([h.q('.hp-ask').value, !!h.q('.hp-ask').readOnly], want);
  }
  // 판은 읽었지만 이미 멈춘 뒤라면, 한 번 더 읽고 푼다
  const f = await opened({ revise: { ok: true, queued: true } }, REVISE(1));
  await f.go('hp-revise', '', { 'hp-instruction': '여백' });
  assert.equal(f.q('.hp-ask').readOnly, true);
  f.timers.at(-1)(); await flush(); f.draw();
  assert.equal(!!f.q('.hp-ask').readOnly, false);
});

test('REM-R2-U2 P2-4와 P2-5: 참고 사이트 없이 만들 때와 실제로 쓴 자료만 말하고, 저장 단추가 평범한 말이다', async () => {
  const none = { ok: [], failed: [] };
  assert.equal(M.homeCrawlLine(none, { plan: false, brand: null }), '참고 사이트 없이 입력하신 목적을 바탕으로 만들었습니다.');
  assert.equal(M.homeCrawlLine(none), '참고 사이트 없이 입력하신 목적을 바탕으로 만들었습니다.');
  assert.equal(M.homeCrawlLine(none, { plan: true, brand: null }), '참고 사이트 없이 사업계획서로 만들었습니다.');
  assert.equal(M.homeCrawlLine(none, { plan: false, brand: { name: '온결' } }), '참고 사이트 없이 브랜드 정보로 만들었습니다.');
  assert.equal(M.homeCrawlLine(none, { plan: true, brand: { name: '온결' } }), '참고 사이트 없이 사업계획서와 브랜드 정보로 만들었습니다.');
  const v = await opened({}, CHOOSE({ draftRun: { ...RUN(), crawled: [], basis: { plan: true, brand: null } } }));
  assert.equal(v.q('.hp-crawl').textContent, '참고 사이트 없이 사업계획서로 만들었습니다.');
  const run = sel => SNAP({ running: true, pendingKind: 'generate', list: { referenceIds: sel, sources: [OWN_SRC] } });
  const say = { plain: '입력하신 목적을 바탕으로 초안 2개를 만들고 있습니다.', mixed: '참고 사이트를 읽고 초안 2개를 만들고 있습니다.', tpl: M.HOME_COPY.waitTemplates };
  const breath = { plain: '사업계획서와 브랜드 정보를 바탕으로 초안 2개를 그리고 있습니다.', mixed: '고른 사이트를 하나씩 읽고 구성과 색의 쓰임을 정리해 초안 2개를 그립니다.', tpl: '선택하신 템플릿의 배치와 위계를 정리해 초안 2개를 그리고 있습니다.' };
  for (const [act, sel, kind] of [['hp-generate-plain', [TA], 'plain'], ['hp-generate', [], 'plain'], ['hp-generate', [TA, OWN], 'mixed'], ['hp-generate', [TA], 'tpl']]) {
    const h = await opened({ generate: () => { h.set(run(sel)); return { ok: true, queued: true }; } }, SNAP({ list: { referenceIds: sel, sources: [OWN_SRC] } }));
    await h.go(act);
    assert.equal(h.scene().say[0], say[kind], kind);
    assert.equal(h.q('.fx-breath').textContent, breath[kind], kind);
    assert.notEqual(h.q('.oss-say').firstChild.textContent, h.q('.fx-breath').textContent, kind + ' 같은 문장을 두 번 찍지 않는다');
  }
  const r = await opened({}, REVISE());
  assert.equal(r.q('[data-fx-act="hp-export"]').textContent, '홈페이지 파일 저장');
});

/* ── REM-R3-UI ── */
test('REM-R3-UI P1-2: 목적을 저장하는 사이 새로 적은 목표는 저장이 끝나도 지우지 않는다', async () => {
  const run = async typed => {
    const [wait, give] = later();
    const h = await opened({ 'about-save': () => wait });
    const p = h.room.handle({ act: 'hp-about-save', fields: { 'hp-goal': '목표 A' } }); await flush();
    for (const t of typed) { h.q('[data-fx-f="hp-goal"]').value = t; await h.room.handle({ act: 'hp-typing', fields: { 'hp-goal': t } }); }
    h.set(SNAP({ list: { about: { siteType: 'brand', goal: '목표 A', pagesNote: '' } } }));
    give({ ok: true }); await p; h.draw();
    return h;
  };
  const h = await run(['목표 B']);
  assert.deepEqual([h.scene().start.goal, h.q('[data-fx-f="hp-goal"]').value], ['목표 B', '목표 B']);
  await h.go('hp-about-save', '', { 'hp-goal': '목표 B' });
  assert.deepEqual(h.of('about-save').map(c => c[1].goal), ['목표 A', '목표 B']);
  for (const same of [[], ['목표 B', '목표 A']]) assert.equal((await run(same)).scene().start.goal, '목표 A');
});

/* ── 디자인부 공동 템플릿 화면(설계_솔리오_디자인부_공동템플릿_20261208.md 7.3 · 7.4 · 8.2절, 12.1절 3항) ── */
test('8.2절 확정 문구표: 화면 문구와 안내가 한 글자도 다르지 않다', () => {
  const C2 = M.HOME_COPY;
  assert.deepEqual([C2.lead, C2.leadSub, C2.section, C2.pinned, C2.builtinSelected, C2.pendingCard(3), C2.pendingClear, C2.emptyType, C2.refresh, C2.recommend, C2.auxTitle, C2.auxNote, C2.goTemplates, C2.goMixed, C2.goPlain, C2.waitTemplates, C2.source('가, 나'), C2.cleaned(2), C2.removed(2), C2.cached, C2.pendingNote], [
    '검증된 디자인 템플릿을 고르면 홈페이지 초안 2개를 만들어 드립니다.', '고른 템플릿의 배치와 위계에 우리 회사의 사업계획서와 브랜드 색을 입힙니다.', '추천 디자인 템플릿', '추천', '기본 제공 템플릿 (선택 중)', '불러오는 중인 템플릿 (3개)', '선택 해제',
    '이 성격의 추천 템플릿을 준비 중입니다. 기본 제공 템플릿을 먼저 써 보실 수 있습니다.', '최신 템플릿 불러오기', '이 성격의 추천 2개 고르기', '직접 참고 사이트 추가 (선택)', '따로 참고하고 싶은 홈페이지 주소가 있을 때만 적어 주세요.',
    '고른 템플릿으로 초안 2개 만들기', '고른 디자인으로 초안 2개 만들기', '참고 디자인 없이 초안 2개 만들기', '고른 템플릿 구조에 사업계획서와 브랜드 색을 입혀 초안 2개를 만들고 있습니다.', '참고한 디자인: 가, 나 (설계도와 색 구조 반영)',
    '제공이 끝난 템플릿 2개를 선택 목록에서 정리했습니다.', '제공이 끝난 템플릿 2개를 선택 목록에서 뺐습니다. 선택을 확인한 뒤 다시 눌러 주세요.', '최근에 받아 둔 템플릿 목록을 보여 드리고 있습니다.', '템플릿 목록을 불러오는 중입니다. 연결되면 고른 템플릿이 바로 이어집니다.']);
  assert.deepEqual(M.HOME_FILTERS.map(([, l]) => l), ['전체', '브랜드 소개', '제품과 앱', '서비스와 예약', '포트폴리오']);
  assert.deepEqual(['TEMPLATES_REMOVED', 'SELECTION_CHANGED', 'LIMIT_EXCEEDED', 'ROLLBACK_LIMIT_EXCEEDED', 'CATALOG_OFFLINE', 'ENTITLEMENT_REQUIRED'].map(c => M.homeCodeSay(c, 'generate', { removedSelectedCount: 2 })), [
    '제공이 끝난 템플릿 2개를 선택 목록에서 뺐습니다. 선택을 확인한 뒤 다시 눌러 주세요.', '선택한 템플릿 목록이 방금 바뀌었습니다. 최신 선택을 확인한 뒤 다시 눌러 주세요.', '이미 4개를 골라 새 템플릿을 넣을 자리가 없습니다. 선택 중인 항목을 하나 해제한 뒤 다시 눌러 주세요.',
    '선택한 디자인이 4개를 넘습니다. 4개 이하로 줄이거나 최신 템플릿을 불러온 뒤 다시 눌러 주세요.', '고른 템플릿을 아직 불러오지 못했습니다. 인터넷에 연결하거나 불러오는 중인 템플릿의 선택을 해제한 뒤 다시 눌러 주세요.',
    '이 공동 템플릿을 사용하려면 이용권 확인이 필요합니다. 기본 제공 템플릿을 고르거나 이용권을 확인해 주세요.']);
});

test('카탈로그 화면: 상단 고정은 앞에 금빛 추천 표, 고른 기본 제공 템플릿은 위에 따로, 빈 성격 탭은 내장으로 채우고 안내한다', async () => {
  const server = [SERVER('tpl_server_p1', ['brand'], true), SERVER('tpl_server_a2', ['product']), SERVER('tpl_server_a3', ['brand'])];
  const h = await opened({}, SNAP({ catalogState: 'live', templates: server, serverCount: 3, list: { referenceIds: ['tpl_server_a2', TB] } }));
  const names = sel => [...h.host.querySelectorAll(sel)].map(n => n.textContent);
  assert.deepEqual([...h.host.querySelectorAll('.hp-tpl-pick')].map(b => b.dataset.fxArg), [TB, 'tpl_server_p1', 'tpl_server_a2', 'tpl_server_a3']);
  assert.deepEqual(names('.hp-badge'), [M.HOME_COPY.builtinSelected, M.HOME_COPY.pinned]);
  assert.ok(h.q('.hp-tpl.pin .hp-badge.gold'));
  await h.go('hp-tpl', TB);
  assert.deepEqual(h.of('references-select')[0][1], { referenceIds: ['tpl_server_a2'] }, '보이는 카드에서 바로 뺄 수 있다(숨은 선택이 없다)');
  await h.go('hp-filter', 'service');
  assert.equal(names('.hp-note').includes(M.HOME_COPY.emptyType), true);
  assert.deepEqual([...h.host.querySelectorAll('.hp-tpl-pick')].map(b => b.dataset.fxArg), [TB, ...C.BUILTIN_DESIGN_TEMPLATES.filter(t => t.siteTypes.includes('service')).map(t => t.id)]);
  // 받아 둔 목록(cached)과 아직 받지 못한 고른 템플릿
  const c = await opened({}, SNAP({ catalogState: 'cached', templates: server, serverCount: 3, list: { referenceIds: ['tpl_server_gone', TA] }, pendingServerTemplateIds: ['tpl_server_gone'] }));
  assert.deepEqual([c.q('.hp-state').textContent, c.q('.hp-pending .hp-tpl-name').textContent, c.q('[data-fx-act="hp-pending-clear"]').textContent], [M.HOME_COPY.pendingNote, M.HOME_COPY.pendingCard(1), M.HOME_COPY.pendingClear]);
  assert.equal(c.q('.hp-count').textContent, '2 / 4', '대기 번호도 셈에 든다');
  await c.go('hp-pending-clear');
  assert.deepEqual(c.of('references-select')[0][1], { referenceIds: [TA] });
  const k = await opened({}, SNAP({ catalogState: 'cached', templates: server, serverCount: 3 }));
  assert.equal(k.q('.hp-state').textContent, M.HOME_COPY.cached);
  assert.equal(!!(await opened()).q('.hp-state'), false, '내장만 쓰는 처음 화면에는 상태 안내가 없다');
});

test('실행 단추: 템플릿만 · 직접 주소 포함 · 참고 없음에 따라 확정 문구로 바뀐다', async () => {
  for (const [ids, want] of [[[TA], M.HOME_COPY.goTemplates], [[TA, OWN], M.HOME_COPY.goMixed], [[OWN], M.HOME_COPY.goMixed], [[], M.HOME_COPY.goPlain]]) {
    const h = await opened({}, SNAP({ list: { referenceIds: ids, sources: [OWN_SRC] } }));
    assert.deepEqual(h.pills(), [want], ids.join());
  }
});

test('처음 회원: 목적 저장과 주소 넣기에 화면이 보던 추천 번호를 함께 보내고, 이미 있는 회원은 보내지 않는다', async () => {
  const f = await opened({}, SNAP({ fresh: true, initialRecommendedIds: [TA, TB] }));
  await f.go('hp-about-save', '', { 'hp-goal': '예약 늘리기' });
  await f.go('hp-source-add', '', { 'hp-url': 'https://shop.example' });
  assert.deepEqual([f.of('about-save')[0][1], f.of('source-add')[0][1]], [{ goal: '예약 늘리기', expectedReferenceIds: [TA, TB] }, { url: 'https://shop.example', expectedReferenceIds: [TA, TB] }]);
  const o = await opened();
  await o.go('hp-about-save', '', { 'hp-goal': '예약 늘리기' });
  await o.go('hp-source-add', '', { 'hp-url': 'https://shop.example' });
  assert.deepEqual([o.of('about-save')[0][1], o.of('source-add')[0][1]], [{ goal: '예약 늘리기' }, { url: 'https://shop.example' }]);
});

test('정리 알림: 본체가 정리한 그 한 번의 답에만 알리고, 만들기 직전 TEMPLATES_REMOVED도 정확히 한 번 알린다', async () => {
  const h = await opened({}, SNAP({ removedSelectedCount: 2 }));
  assert.equal(h.scene().live, M.HOME_COPY.cleaned(2));
  const g = await opened({ generate: () => { g.set(SNAP({ list: { referenceIds: [TB] } })); return { ok: false, code: 'TEMPLATES_REMOVED', removedSelectedCount: 1 }; } }, SNAP({ list: { referenceIds: ['tpl_server_gone', TB] } }));
  await g.go('hp-generate');
  assert.equal(g.scene().live, M.HOME_COPY.removed(1));
  assert.equal(g.scene().live.split('제공이 끝난').length - 1, 1);
  for (const [code, say] of [['SELECTION_CHANGED', M.homeCodeSay('SELECTION_CHANGED')], ['ROLLBACK_LIMIT_EXCEEDED', M.homeCodeSay('ROLLBACK_LIMIT_EXCEEDED')], ['CATALOG_OFFLINE', M.homeCodeSay('CATALOG_OFFLINE')], ['ENTITLEMENT_REQUIRED', M.homeCodeSay('ENTITLEMENT_REQUIRED')]]) {
    const x = await opened({ generate: { ok: false, code } });
    await x.go('hp-generate');
    assert.deepEqual([x.scene().live, x.scene().busy, x.scene().start.failed], [say, null, []], code);
  }
});

test('IPC 잠금: 방의 모든 요청이 도는 동안 만들기 단추가 잠기고 만들기를 보내지 않으며, 끝난 뒤에만 한 번 보낸다', async () => {
  const cases = [['hp-source-add', '', { 'hp-url': 'https://shop.example' }, 'source-add'], ['hp-source-remove', OWN, {}, 'source-remove'], ['hp-about-save', '', { 'hp-goal': '새 목표' }, 'about-save'], ['hp-tpl', TC, {}, 'references-select'],
    ['hp-ref', OWN, {}, 'references-select'], ['hp-recommend', '', {}, 'recommended-apply'], ['hp-refresh', '', {}, 'catalog-refresh'], ['hp-pending-clear', '', {}, 'references-select']];
  for (const [act, arg, fields, action] of cases) {
    const [wait, give] = later();
    const start = SNAP({ list: { referenceIds: [TA, 'tpl_server_gone'], sources: [OWN_SRC] }, catalogState: 'cached', pendingServerTemplateIds: ['tpl_server_gone'] });
    const h = await opened({ [action]: () => wait }, start);
    const p = h.room.handle({ act, arg, fields }); await flush(); h.draw();
    assert.equal(h.of(action).length, 1, act);
    assert.equal(h.q('.hp-go .oss-pill').disabled, true, act + ' 잠금');
    await h.room.handle({ act: 'hp-generate' }); await h.room.handle({ act: 'hp-generate-plain' });
    assert.equal(h.of('generate').length, 0, act + ' 도는 동안 만들기를 보내지 않는다');
    give({ ok: true }); await p; await flush(); h.draw();
    assert.equal(h.q('.hp-go .oss-pill').disabled, false, act + ' 풀림');
    await h.go('hp-generate');
    assert.equal(h.of('generate').length, 1, act);
  }
  // 처음 판 읽기와 카탈로그 알림의 다시 읽기도 같다
  let release, notify;
  const slow = { snapshot: snap => new Promise(r => { release = () => r(snap); }), onCatalog: cb => { notify = cb; } };
  const h = harness({}, SNAP(), slow);
  h.room.open('dev001'); await flush(); h.draw();
  // 처음 판 읽기가 도는 동안(release 전): 누를 수 있는 만들기 단추가 없고, 눌러도 만들기를 보내지 않는다
  assert.equal(h.scene().syncing, true);
  assert.ok([...h.host.querySelectorAll('[data-fx-act="hp-generate"], [data-fx-act="hp-generate-plain"]')].every(b => b.disabled), '읽는 동안 만들기 단추는 잠겨 있다');
  await h.room.handle({ act: 'hp-generate' }); await h.room.handle({ act: 'hp-generate-plain' }); await flush();
  assert.equal(h.of('generate').length, 0, '처음 읽기 전 만들기를 보내지 않는다');
  release(); await flush(); h.draw();
  assert.equal(h.q('.hp-go .oss-pill').disabled, false);
  notify(); await flush(); h.draw();
  assert.deepEqual([h.scene().syncing, h.q('.hp-go .oss-pill').disabled], [true, true]);
  await h.room.handle({ act: 'hp-generate' });
  assert.equal(h.of('generate').length, 0);
  release(); await flush(); h.draw();
  assert.equal(h.q('.hp-go .oss-pill').disabled, false);
  const go = h.room.handle({ act: 'hp-generate' }); await flush(); await flush();
  release(); await go;
  assert.equal(h.of('generate').length, 1);
});

test('카탈로그 알림: 본체가 뒤에서 새로 읽어 알리면 판을 다시 읽어 최신 목록과 정리 알림을 보인다. 닫은 뒤에는 읽지 않는다', async () => {
  let notify;
  const h = harness({}, SNAP(), { onCatalog: cb => { notify = cb; } });
  h.room.open('dev001'); await flush();
  const before = h.of('snap').length;
  h.set(SNAP({ catalogState: 'live', templates: [SERVER('tpl_server_n1', ['brand'], true)], serverCount: 1, removedSelectedCount: 1, list: { referenceIds: [TA] } }));
  notify(); await flush(); h.draw();
  assert.deepEqual([h.of('snap').length, h.scene().live, [...h.host.querySelectorAll('.hp-tpl-pick')].map(b => b.dataset.fxArg)], [before + 1, M.HOME_COPY.cleaned(1), [TA, 'tpl_server_n1']]);
  h.room.close();
  notify(); await flush();
  assert.equal(h.of('snap').length, before + 1);
});

/* ── 교차 검수(카본, Claude Fable)와 390px 실화면 QA 반영 ── */
const hits = (text, part) => String(text).split(part).length - 1;

test('B1: 목적을 고친 채 바로 만들기를 눌렀는데 목적 저장이 끝난 템플릿을 정리했으면 만들지 않고 removed 안내를 한 번 보인다', async () => {
  const saved = (ids, extra = {}) => a => { h.set(SNAP({ list: { referenceIds: ids, about: { siteType: 'brand', goal: a.goal ?? '', pagesNote: '' } } })); return { ok: true, ...extra }; };
  let h = await opened({ 'about-save': saved([TB], { removedSelectedCount: 1 }) }, SNAP({ list: { referenceIds: ['tpl_server_gone', TB] } }));
  await h.go('hp-generate', '', { 'hp-goal': '새 목적' });
  assert.deepEqual([h.of('about-save').length, h.of('generate').length], [1, 0], '정리된 선택으로 만들기를 보내지 않는다');
  assert.deepEqual([h.scene().live, h.scene().busy, h.scene().doing], [M.HOME_COPY.removed(1), null, '']);
  assert.equal(hits(h.scene().live, '제공이 끝난'), 1);
  assert.equal(h.q('.hp-go .oss-pill').disabled, false, '잠금이 풀려 확인 뒤 다시 누를 수 있다');
  // 다시 누르면 저장할 것이 없으므로 지금 보이는 선택으로 만든다
  await h.go('hp-generate');
  assert.deepEqual(h.of('generate').map(c => c[1]), [{ expectedReferenceIds: [TB] }]);
  // 정리는 없지만 그사이 선택이 바뀌었으면 SELECTION_CHANGED로 멈춘다
  h = await opened({ 'about-save': saved([TA]) });
  await h.go('hp-generate', '', { 'hp-goal': '새 목적' });
  assert.deepEqual([h.of('generate').length, h.scene().live, h.scene().busy], [0, M.homeCodeSay('SELECTION_CHANGED'), null]);
  // 선택이 그대로면 화면이 보던 번호를 그대로 보낸다
  h = await opened({ 'about-save': saved([TB, TA]) });
  await h.go('hp-generate', '', { 'hp-goal': '새 목적' });
  assert.deepEqual(h.of('generate').map(c => c[1]), [{ expectedReferenceIds: [TA, TB] }], '순서만 바뀐 같은 집합은 바뀐 것이 아니다');
});

test('B2: 고르기, 빼기, 추천, 대기 해제, 주소 빼기의 답에 실린 정리 수를 성공 문구 뒤에 잇고, 한도 실패에도 잇는다', async () => {
  const start = SNAP({ list: { referenceIds: [TA, 'tpl_server_gone', OWN], sources: [OWN_SRC] }, catalogState: 'cached', pendingServerTemplateIds: ['tpl_server_gone'] });
  const cases = [['hp-ref', OWN, 'references-select', `이 사이트를 뺐습니다. ${M.HOME_COPY.cleaned(1)}`], ['hp-tpl', TC, 'references-select', M.HOME_COPY.cleaned(1)],
    ['hp-pending-clear', '', 'references-select', M.HOME_COPY.cleaned(1)], ['hp-recommend', '', 'recommended-apply', M.HOME_COPY.cleaned(1)], ['hp-source-remove', OWN, 'source-remove', `참고 사이트를 뺐습니다. ${M.HOME_COPY.cleaned(1)}`]];
  for (const [act, arg, action, want] of cases) {
    const h = await opened({ [action]: { ok: true, removedSelectedCount: 1 } }, start);
    await h.go(act, arg);
    assert.equal(h.of(action).length, 1, act);
    assert.equal(h.scene().live, want, act);
  }
  // 정리 수가 없으면 앞 문구 그대로이고, 판 읽기가 둔 정리 알림은 빈 문구로 지우지 않는다
  const plain = await opened({}, start);
  await plain.go('hp-ref', OWN);
  assert.equal(plain.scene().live, '이 사이트를 뺐습니다.');
  const kept = await opened({ 'references-select': () => { kept.set(SNAP({ removedSelectedCount: 1 })); return { ok: true }; } });
  await kept.go('hp-tpl', TC);
  assert.equal(kept.scene().live, M.HOME_COPY.cleaned(1));
  // 한도 실패와 함께 정리 수가 오면 실패 안내 뒤에 한 번 잇는다
  const f = await opened({ 'references-select': { ok: false, code: 'LIMIT_EXCEEDED', removedSelectedCount: 1 } });
  await f.go('hp-tpl', TC);
  assert.equal(f.scene().live, `${M.homeCodeSay('LIMIT_EXCEEDED')} ${M.HOME_COPY.cleaned(1)}`);
  assert.equal(hits(f.scene().live, '제공이 끝난'), 1);
});

test('B3: 닫은 방이나 바뀐 부서의 늦은 판 읽기는 changed()를 부르지 않고 읽는 셈을 음수로 만들지 않는다', async () => {
  const gives = [];
  let n = 0;
  const room = createHomepageRoom({ api: { featureSnapshot: () => new Promise(r => gives.push(r)) }, changed: () => { n += 1; }, setTimer: () => 0, clearTimer: () => {} });
  room.open('a'); await flush();
  const p = room.reload(); await flush();
  room.close();
  const before = n;
  for (const g of gives) g(SNAP());
  await p; await flush();
  assert.equal(n, before, '닫은 뒤 늦은 답이 화면을 다시 그리게 하지 않는다');
  room.open('b'); await flush();
  gives.at(-1)(SNAP()); await flush();
  assert.equal(room.scene(null).syncing, false);
  const code = fs.readFileSync(new URL('../renderer/office-homepage-room.mjs', import.meta.url), 'utf8');
  assert.match(code, /st\.syncing = Math\.max\(0, st\.syncing - 1\); if \(my === core\.gen\) changed\(\);/);
});

test('B4와 CB2: 템플릿 성격 필터와 위의 사이트 성격 탭은 접근성 이름이 다르다', async () => {
  const h = await opened();
  const names = [...h.host.querySelectorAll('.oss-track')].map(t => t.getAttribute('aria-label'));
  assert.ok(names.includes('사이트 성격'));
  assert.equal(h.q('.hp-tpl-zone > .oss-track').getAttribute('aria-label'), '템플릿 성격 필터');
  assert.equal(names.filter(x => x === '사이트 성격').length, 1);
});

test('CB1: 직접 주소 한도와 넣었지만 고르지 못한 안내는 템플릿과 합친 4개 기준으로 말한다', async () => {
  const other = { id: '0123456789ab', url: 'https://b.example/', label: 'b.example' };
  const h = await opened({}, SNAP({ list: { referenceIds: [TA, TB, TC, TD], sources: [OWN_SRC, other] } }));
  await h.go('hp-ref', OWN);
  assert.deepEqual([h.of('references-select').length, h.scene().live], [0, '참고 디자인은 4개까지 고를 수 있습니다. 하나를 빼고 다시 골라 주세요.']);
  const a = await opened({ 'source-add': { ok: true, selected: false } }, SNAP({ list: { referenceIds: [TA, TB, TC, TD] } }));
  await a.go('hp-source-add', '', { 'hp-url': 'https://shop.example' });
  assert.equal(a.scene().live, '참고 사이트를 넣었습니다. 이미 4개를 골라 두어 선택하지는 않았습니다.');
  const code = fs.readFileSync(new URL('../renderer/office-homepage-room.mjs', import.meta.url), 'utf8');
  assert.ok(!/네 곳/.test(code));
});

test('E2: 쓰기 답에만 정리 수가 오고 뒤의 판 읽기에는 없을 때, 도는 동안 만들기를 보내지 않고 정리 안내를 정확히 한 번 보인다', async () => {
  const cases = [['hp-source-add', '', { 'hp-url': 'https://shop.example' }, 'source-add', `참고 사이트를 넣고 골랐습니다. ${M.HOME_COPY.cleaned(1)}`],
    ['hp-about-save', '', { 'hp-goal': '새 목표' }, 'about-save', `목적을 저장했습니다. ${M.HOME_COPY.cleaned(1)}`], ['hp-tpl', TC, {}, 'references-select', M.HOME_COPY.cleaned(1)]];
  for (const [act, arg, fields, action, want] of cases) {
    const [wait, give] = later();
    const h = await opened({ [action]: () => wait });
    const p = h.room.handle({ act, arg, fields }); await flush(); h.draw();
    assert.equal(h.q('.hp-go .oss-pill').disabled, true, act);
    await h.room.handle({ act: 'hp-generate' }); await h.room.handle({ act: 'hp-generate-plain' });
    assert.equal(h.of('generate').length, 0, act);
    // 뒤의 snapshot()에는 정리 수가 없다(0)
    h.set(SNAP({ removedSelectedCount: 0, list: { about: { siteType: 'brand', goal: fields['hp-goal'] ?? '', pagesNote: '' } } }));
    give({ ok: true, selected: true, removedSelectedCount: 1 }); await p; await flush(); h.draw();
    assert.equal(h.scene().live, want, act);
    assert.equal(hits(h.scene().live, '제공이 끝난'), 1, act + ' 한 번만');
    // 다음 판 읽기가 와도 다시 알리지 않는다
    await h.room.reload();
    assert.equal(hits(h.scene().live, '제공이 끝난'), 1, act + ' 다시 읽어도 겹치지 않는다');
  }
  // 만들기를 누른 길: 목적 저장 답에만 정리 수가 오면 만들기를 보내지 않고 removed 안내를 한 번만 보인다
  const g = await opened({ 'about-save': a => { g.set(SNAP({ list: { referenceIds: [TB], about: { siteType: 'brand', goal: a.goal, pagesNote: '' } } })); return { ok: true, removedSelectedCount: 1 }; } }, SNAP({ list: { referenceIds: ['tpl_server_gone', TB] } }));
  await g.go('hp-generate', '', { 'hp-goal': '새 목표' });
  assert.deepEqual([g.of('generate').length, g.scene().live], [0, M.HOME_COPY.removed(1)]);
  assert.equal(hits(g.scene().live, '제공이 끝난'), 1);
});

test('C1과 390px 실화면 QA: 카드 머리는 줄바꿈되고 긴 이름은 카드 안에서 끊기며, 좁은 폭에서 성격 탭이 두 줄로 접힌다', () => {
  const css = fs.readFileSync(new URL('../renderer/office-homepage.css', import.meta.url), 'utf8');
  assert.match(css, /\.hp-tpl-top\{[^}]*flex-wrap:wrap/);
  assert.match(css, /\.hp-tpl-name\{[^}]*overflow-wrap:anywhere/);
  assert.match(css, /\.hp-tpl-sum\{[^}]*overflow-wrap:anywhere/);
  assert.match(css, /@media \(max-width:560px\)\{#portal-entry \.hp \.oss-track\{flex-wrap:wrap;border-radius:18px;overflow:visible\}\}/);
  assert.ok(css.indexOf('@media (max-width:560px)') > css.indexOf('.oss-track{flex-wrap:nowrap}'), '좁은 폭 규칙이 기본 규칙 뒤에 와서 이긴다');
});

/* ── Fable 5.2 최종 검수(F1~F6) 반영 ── */
test('F1: 만드는 동안 1.5초 다시 보기가 같은 판을 받으면 미리보기 iframe과 입력 칸을 다시 짓지 않는다', async () => {
  for (const [name, first, sel] of [['3단계 수정 중', REVISE(2, { running: true, pendingKind: 'revise' }), 'iframe, textarea'], ['2단계 다시 만드는 중', CHOOSE({ running: true, pendingKind: 'generate' }), 'iframe'],
    ['1단계 만드는 중', SNAP({ running: true, pendingKind: 'generate' }), 'input, textarea']]) {
    const timers = [], snaps = [];
    let draws = 0, view = null;
    const room = createHomepageRoom({ api: { featureSnapshot: () => { snaps.push(1); return Promise.resolve(first); } }, departments: () => DEPTS, makeId: () => 'id',
      changed: () => { if (view) { draws += 1; view.render(room.scene(null, { deptName: '개발부' })); } }, setTimer: fn => { timers.push(fn); return timers.length; }, clearTimer: () => {} });
    const { document } = createMiniWindow(), host = document.createElement('div');
    document.body.append(host);
    view = createHomepageView(host, p => room.handle(p), document);
    room.open('dev001'); await flush(); view.render(room.scene(null, { deptName: '개발부' }));
    assert.notEqual(room.scene(null).doing, '', name);
    const nodes = [...host.querySelectorAll(sel)];
    assert.ok(nodes.length > 0, name + ' 지킬 요소가 있다');
    if (sel.includes('iframe') && name !== '1단계 만드는 중') assert.ok(nodes.some(n => n.tagName.toLowerCase() === 'iframe'), name + ' 미리보기');
    if (name === '3단계 수정 중') assert.ok(nodes.some(n => n.tagName.toLowerCase() === 'textarea'), name + ' 요청 칸');
    const before = snaps.length;
    for (let i = 0; i < 4; i++) { const fn = timers.at(-1); assert.equal(typeof fn, 'function', name + ' 다시 보기 예약'); fn(); await flush(); }
    assert.equal(snaps.length, before + 4, name + ' 1.5초마다 판을 읽는다');
    assert.ok(draws >= 4, name + ' changed()는 불렸다');
    assert.equal(room.scene(null).syncing, false, name);
    const after = [...host.querySelectorAll(sel)];
    assert.equal(after.length, nodes.length, name);
    after.forEach((n, i) => assert.ok(n === nodes[i], `${name} ${n.tagName} 같은 노드를 지킨다`));
  }
});

test('F1: 만들기를 누를 수 있을 때의 판 읽기는 여전히 만들기를 잠그고, 만드는 동안에는 syncing을 장면에 싣지 않는다', async () => {
  const code = fs.readFileSync(new URL('../renderer/office-homepage-room.mjs', import.meta.url), 'utf8');
  assert.match(code, /syncing: !doing && st\.syncing > 0/);
  assert.match(code, /if \(running && !core\.st\.stale\) void core\.load\(\); else void reload\(\);/);
  const h = await opened({}, REVISE(2, { running: true, pendingKind: 'revise' }));
  const p = h.room.reload();
  assert.equal(h.scene().syncing, false, '만드는 동안 읽어도 장면은 그대로');
  await p;
});

test('F2: 2·3단계 위 줄의 다시 만들기가 선택 변경이나 정리로 멈추면 1단계로 간다', async () => {
  for (const code of ['TEMPLATES_REMOVED', 'SELECTION_CHANGED', 'ROLLBACK_LIMIT_EXCEEDED', 'CATALOG_OFFLINE']) {
    for (const first of [CHOOSE(), REVISE()]) {
      const h = await opened({ generate: { ok: false, code, removedSelectedCount: 1 } }, first);
      assert.notEqual(h.scene().view, 'start');
      await h.go('hp-generate');
      assert.deepEqual([h.scene().view, h.scene().busy, h.scene().live], ['start', null, M.homeCodeSay(code, 'generate', { removedSelectedCount: 1 })], code);
      assert.equal(h.q('.hp-go .oss-pill').disabled, false, code + ' 확인 뒤 다시 누를 수 있다');
    }
  }
  // B1: 목적 저장 사이 정리나 선택 변경으로 멈춘 길
  const saved = (ids, extra = {}) => a => { h.set(CHOOSE({ list: { referenceIds: ids, about: { siteType: 'brand', goal: a.goal ?? '', pagesNote: '' } } })); return { ok: true, ...extra }; };
  let h = await opened({ 'about-save': saved([TB], { removedSelectedCount: 1 }) }, CHOOSE({ list: { referenceIds: ['tpl_server_gone', TB] } }));
  await h.room.handle({ act: 'hp-generate', fields: { 'hp-goal': '새 목적' } }); await flush(); h.draw();
  assert.deepEqual([h.of('generate').length, h.scene().view, h.scene().live], [0, 'start', M.HOME_COPY.removed(1)]);
  h = await opened({ 'about-save': saved([TA]) }, CHOOSE());
  await h.room.handle({ act: 'hp-generate', fields: { 'hp-goal': '새 목적' } }); await flush(); h.draw();
  assert.deepEqual([h.of('generate').length, h.scene().view, h.scene().live], [0, 'start', M.homeCodeSay('SELECTION_CHANGED')]);
  // 다른 거절(ENTITLEMENT_REQUIRED)은 보던 단계에 머문다
  h = await opened({ generate: { ok: false, code: 'ENTITLEMENT_REQUIRED' } }, CHOOSE());
  await h.go('hp-generate');
  assert.equal(h.scene().view, 'choose');
});

test('F3: 최신 템플릿 불러오기 결과를 서버 반영과 받아 둔 목록 유지로 나눠 알린다', async () => {
  const OK = '최신 템플릿 목록을 불러왔습니다.', OFF = '지금은 최신 목록에 닿지 못했습니다. 받아 둔 템플릿을 계속 보여 드립니다.';
  for (const [res, snapState, want] of [[{ ok: true, catalogState: 'live' }, 'fallback', OK], [{ ok: true }, 'live', OK], [{ ok: true, catalogState: 'cached' }, 'cached', OFF], [{ ok: true, catalogState: 'fallback' }, 'fallback', OFF],
    [{ ok: true, catalogState: 'cached', cooldown: true }, 'cached', OFF], [{ ok: true, catalogState: 'live', removedSelectedCount: 2 }, 'live', `${OK} ${M.HOME_COPY.cleaned(2)}`]]) {
    const h = await opened({ 'catalog-refresh': res }, SNAP({ catalogState: snapState }));
    await h.go('hp-refresh');
    assert.equal(h.scene().live, want, JSON.stringify(res));
  }
  const f = await opened({ 'catalog-refresh': { ok: false, code: 'LOGIN' } });
  await f.go('hp-refresh');
  assert.equal(f.scene().live, '솔리오 계정 로그인 상태를 확인한 뒤 다시 눌러 주세요.');
});

test('F4: LOGIN은 최신 템플릿 불러오기와 솔리오 서버 거절이면 솔리오 계정 문구, 그 밖은 AI 도구 로그인 문구다', () => {
  const SOLIO = '솔리오 계정 로그인 상태를 확인한 뒤 다시 눌러 주세요.';
  assert.equal(M.homeCodeSay('LOGIN', 'catalog-refresh'), SOLIO);
  assert.equal(M.homeCodeSay('LOGIN', 'generate', { source: 'solio' }), SOLIO);
  assert.equal(M.homeCodeSay('LOGIN'), K.MAKER_SAY.LOGIN);
  assert.equal(M.homeCodeSay('LOGIN', 'generate'), K.MAKER_SAY.LOGIN);
  assert.equal(M.homeCodeSay('LOGIN', 'revise'), K.MAKER_SAY.LOGIN);
});

test('F5: 옛 이름을 참고 디자인으로 통일한다', async () => {
  assert.equal(M.homeCodeSay('NO_REFERENCES'), '템플릿이나 참고 사이트를 하나 이상 골라 주세요. 참고 디자인 없이 만들 수도 있습니다.');
  const h = await opened({}, CHOOSE());
  assert.match(h.q('[data-fx-act="hp-settings"]').textContent, /^참고 디자인과 목적 설정/);
  const view = fs.readFileSync(new URL('../renderer/office-homepage-view.mjs', import.meta.url), 'utf8');
  assert.ok(!view.includes('참고 사이트와 목적 설정'));
});

/* ── 12-16 참고 사이트 열기: 주소는 바깥 링크가 아니라 단추다. 번호만 보내고, 본체가 등록한 참고 사이트인지 보고 기본 브라우저로 연다 ── */
test('참고 사이트 열기: 주소 단추는 번호만 보내고, 앱 창이 열지 않는 바깥 링크(a)는 두지 않는다', async () => {
  const h = await opened({ 'source-open': { ok: false, code: 'OFF_SOURCE' } }, SNAP({ list: { referenceIds: [TA, OWN], sources: [OWN_SRC] } }));
  assert.equal(h.host.querySelectorAll('a').length, 0);
  const b = h.q('[data-fx-act="hp-source-open"]');
  assert.ok(b, '주소 단추');
  assert.deepEqual([b.textContent, b.getAttribute('data-fx-arg'), b.getAttribute('aria-label')], ['https://shop.example/', OWN, 'shop.example 브라우저에서 열기']);
  b.click(); await flush(); await flush(); h.draw();
  assert.deepEqual(h.of('source-open').map(c => c[1]), [{ id: OWN }]);
  assert.equal(h.scene().live, '이 참고 사이트는 열지 않았습니다. 앱에서는 https로 시작하는 일반 웹 주소만 브라우저로 엽니다.');
  await h.go('hp-source-open', 'aaaaaaaaaaaa');
  assert.equal(h.of('source-open').length, 1, '목록에 없는 번호는 보내지 않는다');
  const ok = await opened({}, SNAP({ list: { referenceIds: [TA, OWN], sources: [OWN_SRC] } }));
  await ok.go('hp-source-open', OWN);
  assert.equal(ok.scene().live, '참고 사이트를 브라우저에서 열었습니다.');
  // 본체가 열다 실패하면(OPEN_FAILED) 그 까닭을 그대로 말한다
  const bad = await opened({ 'source-open': { ok: false, code: 'OPEN_FAILED' } }, SNAP({ list: { referenceIds: [TA, OWN], sources: [OWN_SRC] } }));
  await bad.go('hp-source-open', OWN);
  assert.deepEqual(bad.of('source-open').map(c => c[1]), [{ id: OWN }]);
  assert.equal(bad.scene().live, '참고 사이트를 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
  // IP 주소로 넣은 곳은 본체가 열지 않으니 단추 대신 글로 둔다
  const ip = await opened({}, SNAP({ list: { referenceIds: [TA], sources: [{ id: 'bbbbbbbbbbbb', url: 'https://1.2.3.4/', label: '1.2.3.4' }] } }));
  assert.equal(ip.q('[data-fx-act="hp-source-open"]'), null);
  assert.equal(ip.q('.hp-own .hp-url').textContent, 'https://1.2.3.4/');
  // 금지 기호는 모델이 실제로 내는 글과 방이 실제로 보인 글에서 본다(카본 B1)
  for (const t of [M.homeCodeSay('OFF_SOURCE', 'source-open'), M.homeCodeSay('OPEN_FAILED', 'source-open'), h.scene().live, ok.scene().live, bad.scene().live]) assert.doesNotMatch(t, /[·—]/);
});

test('참고 사이트 열기(Opus 대체 검수 F1): 여는 동안 화면을 잠그지 않아 누른 단추에 초점이 남고, 결과는 목록 바로 아래에 보인다', async () => {
  let h = null, release = null, mid = null;
  // 본체에 닿은 순간에 화면을 다시 그려(앱의 changed와 같은 때) 그 자리의 초점과 잠김을 적는다
  h = await opened({ 'source-open': () => {
    h.draw();
    const b = h.q('[data-fx-act="hp-source-open"]');
    mid = { busy: h.scene().busy, focus: h.host.ownerDocument.activeElement === b, off: b.disabled };
    return new Promise(r => { release = r; });
  } }, SNAP({ list: { referenceIds: [TA, OWN], sources: [OWN_SRC] } }));
  const doc = h.host.ownerDocument;
  h.q('[data-fx-act="hp-source-open"]').focus();
  const pressing = h.room.handle({ act: 'hp-source-open', arg: OWN });
  await flush();
  assert.deepEqual(mid, { busy: null, focus: true, off: false }, '여는 동안 장면이 잠기지 않아 단추와 초점이 그대로다');
  // 거듭 누르면 앞의 답을 기다린다. 두 번 보내지 않고, 앞의 일을 하는 중이라는 말도 띄우지 않는다
  await h.room.handle({ act: 'hp-source-open', arg: OWN });
  assert.equal(h.of('source-open').length, 1);
  assert.equal(h.scene().live, '');
  release({ ok: false, code: 'OPEN_FAILED' });
  await pressing; await flush(); h.draw();
  const near = h.q('[data-fx-live="near"]');
  assert.ok(near && !near.hidden, '결과 글 자리가 보인다');
  assert.equal(near.textContent, '참고 사이트를 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
  assert.equal(near.previousElementSibling, h.q('.hp-own'), '직접 넣은 참고 사이트 목록 바로 다음이다(만들기 단추 밑이 아니다)');
  assert.equal([...h.host.querySelectorAll('[data-fx-live]')].filter(p => !p.hidden).length, 1, '보이는 결과 글은 하나다');
  assert.equal(doc.activeElement, h.q('[data-fx-act="hp-source-open"]'), '답이 온 뒤에도 누른 단추에 초점이 남는다');
  // 다른 일의 말은 원래 자리로 돌아간다
  await h.go('hp-about-save');
  assert.equal(h.scene().live, '바뀐 내용이 없습니다.');
  assert.equal(h.q('[data-fx-live="near"]'), null);
  assert.equal([...h.host.querySelectorAll('[data-fx-live]')].filter(p => !p.hidden).map(p => p.textContent).join('|'), '바뀐 내용이 없습니다.');
});

test('참고 사이트 열기(Fable 다시 검수 FA1): 여는 중에 다른 사이트를 누르면 보내지 않고 목록 아래에 기다려 달라는 글을 두며, 같은 사이트를 거듭 누른 것은 글을 바꾸지 않는다', async () => {
  const { LINK_WAIT_SAY } = await import('../renderer/source-link-model.mjs');
  const OWN2 = 'bcdef0123456', OWN2_SRC = { id: OWN2, url: 'https://maker.example/', label: 'maker.example' };
  const releases = [];
  const h = await opened({ 'source-open': () => new Promise(r => releases.push(r)) }, SNAP({ list: { referenceIds: [TA, OWN, OWN2], sources: [OWN_SRC, OWN2_SRC] } }));
  const doc = h.host.ownerDocument, B = k => h.q(`[data-fx-act="hp-source-open"][data-fx-arg="${k}"]`);
  assert.ok(B(OWN) && B(OWN2), '두 참고 사이트에 여는 단추가 있다');
  const pressing = h.room.handle({ act: 'hp-source-open', arg: OWN });
  await flush();
  B(OWN2).focus();
  await h.room.handle({ act: 'hp-source-open', arg: OWN2 }); h.draw();
  assert.equal(h.of('source-open').length, 1, '다른 사이트는 앞의 답 전에는 보내지 않는다');
  const hold = h.q('[data-fx-live="near"]');
  assert.equal(hold?.textContent, LINK_WAIT_SAY);
  assert.equal(hold.previousElementSibling, h.q('.hp-own'), '참고 사이트 목록 바로 아래다');
  assert.equal(doc.activeElement, B(OWN2), '누른 단추에 초점이 남는다');
  await h.room.handle({ act: 'hp-source-open', arg: OWN });
  assert.equal(h.of('source-open').length, 1);
  assert.equal(h.scene().live, LINK_WAIT_SAY, '여는 중인 사이트를 거듭 누른 것은 글을 바꾸지 않는다');
  releases.shift()({ ok: true }); await pressing; await flush(); h.draw();
  assert.deepEqual([h.scene().live, h.scene().liveAt], ['참고 사이트를 브라우저에서 열었습니다.', OWN]);
  // 답이 온 뒤에 다시 누르면 그 사이트를 연다
  const again = h.room.handle({ act: 'hp-source-open', arg: OWN2 }); await flush();
  assert.equal(h.of('source-open').length, 2);
  releases.shift()({ ok: true }); await again;
  assert.deepEqual([h.scene().live, h.scene().liveAt], ['참고 사이트를 브라우저에서 열었습니다.', OWN2]);
});

test('일을 시키는 단추(공용 틀 초점 지킴, 12-17): 「참고 사이트 넣기」는 넣는 동안 잠기고, 그동안 초점은 제목에 맡기되 보던 자리를 굴리지 않으며, 다 넣으면 누른 단추로 돌아온다', async t => {
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  // 초점 자리는 짧은 이름으로 견주고, 화면 코드가 굴리지 말라(preventScroll) 하지 않고 준 초점을 적는다
  const name = n => (n?.dataset?.fxHead != null ? '제목' : n?.dataset?.fxAct || n?.dataset?.fxF || n?.localName);
  const proto = Object.getPrototypeOf(host), focus = proto.focus, rolled = [];
  proto.focus = function (opts) { if (opts?.preventScroll !== true) rolled.push(name(this)); return focus.call(this, opts); };
  t.after(() => { proto.focus = focus; });
  const waits = [];
  let snap = SNAP(), view = null, room = null;
  const scene = () => room.scene(null, { deptName: '개발부' });
  const api = { featureSnapshot: () => Promise.resolve(snap), submitTask: () => Promise.resolve({ ok: true }),
    featureAction: (f, d, action) => (action === 'source-add' ? new Promise(r => waits.push(r)) : Promise.resolve({ ok: true })) };
  room = createHomepageRoom({ api, changed: () => view?.render(scene()), departments: () => DEPTS, makeId: () => 'id', setTimer: () => 0, clearTimer: () => {} });
  view = createHomepageView(host, p => room.handle(p), document);
  room.open('dev001'); await flush(); await flush();
  const q = s => host.querySelector(s), at = () => name(document.activeElement), ADD = '[data-fx-act="hp-source-add"]';
  q('[data-fx-f="hp-url"]').value = 'https://linear.app';
  q(ADD).focus(); rolled.length = 0; q(ADD).click(); await flush();
  assert.equal(waits.length, 1, '참고 사이트를 넣으라고 보냈다');
  assert.equal(q(ADD).disabled, true, '넣는 동안 단추가 잠긴다');
  assert.equal(at(), '제목', '잠긴 동안 초점은 화면 밖으로 빠지지 않고 제목에 맡긴다');
  snap = SNAP({ list: { referenceIds: [TA, TB, OWN], sources: [{ id: OWN, url: 'https://linear.app/', label: 'linear.app' }] } });
  waits.shift()({ ok: true, selected: true }); await flush(); await flush();
  assert.equal(q(ADD).disabled, false);
  assert.equal(q('[data-fx-f="hp-url"]').value, '', '넣은 주소 칸을 비운다');
  assert.equal(at(), 'hp-source-add', '다 넣으면 누른 단추로 돌아온다');
  assert.deepEqual(rolled, [], '맡기고 돌려놓는 동안 한 번도 보던 자리를 굴리지 않는다');
});

test('일을 시키는 단추(Fable F1): 1단계 「초안 2개 만들기」를 기다린 끝에 비교 화면이 서면, 같은 열쇠의 「초안 2개 다시 만들기」로 초점이 가지 않는다', async t => {
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const name = n => (n?.dataset?.fxHead != null ? '제목' : n?.dataset?.fxAct ? `${n.dataset.fxAct}|${n.textContent}` : n?.dataset?.fxF || n?.localName);
  const proto = Object.getPrototypeOf(host), focus = proto.focus, rolled = [];
  proto.focus = function (opts) { if (opts?.preventScroll !== true) rolled.push(name(this)); return focus.call(this, opts); };
  t.after(() => { proto.focus = focus; });
  const waits = [];
  let snap = SNAP(), view = null, room = null;
  const scene = () => room.scene(null, { deptName: '개발부' });
  const api = { featureSnapshot: () => Promise.resolve(snap), submitTask: () => Promise.resolve({ ok: true }),
    featureAction: (f, d, action) => (action === 'generate' ? new Promise(r => waits.push(r)) : Promise.resolve({ ok: true })) };
  room = createHomepageRoom({ api, changed: () => view?.render(scene()), departments: () => DEPTS, makeId: () => 'id', setTimer: () => 0, clearTimer: () => {} });
  view = createHomepageView(host, p => room.handle(p), document);
  room.open('dev001'); await flush(); await flush();
  const q = s => host.querySelector(s), at = () => name(document.activeElement), GEN = '[data-fx-act="hp-generate"]';
  const first = q(GEN).textContent;
  assert.notEqual(first, '초안 2개 다시 만들기', '1단계에는 처음 만드는 단추만 있다');
  q(GEN).focus(); rolled.length = 0; q(GEN).click(); await flush(); await flush();
  assert.equal(waits.length, 1, '초안을 만들라고 보냈다');
  assert.equal(q(GEN).disabled, true, '만드는 동안 단추가 잠긴다');
  assert.equal(at(), '제목', '잠긴 동안 초점은 제목에 맡긴다');
  snap = CHOOSE();
  waits.shift()({ ok: true }); await flush(); await flush(); await flush();
  assert.equal(scene().view, 'choose', '초안이 와서 비교 화면이 선다');
  assert.equal(q(GEN)?.textContent, '초안 2개 다시 만들기', '비교 화면 위 줄에 같은 열쇠의 다시 만들기가 선다');
  assert.notEqual(document.activeElement, q(GEN), 'Space나 Enter 한 번에 다시 만들기가 나가지 않게 그 단추로 초점을 옮기지 않는다');
  assert.ok(host.contains(document.activeElement), '초점은 화면 밖으로 빠지지 않는다');
  assert.deepEqual(rolled, [], '보던 자리를 굴리지 않는다');
});

test('일을 시키는 단추(Fable F1): 비교 화면 위 줄의 「초안 2개 다시 만들기」는 누르고 기다려 새 초안이 와도 그 단추로 돌아온다', async t => {
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const name = n => (n?.dataset?.fxHead != null ? '제목' : n?.dataset?.fxAct ? `${n.dataset.fxAct}|${n.textContent}` : n?.dataset?.fxF || n?.localName);
  const proto = Object.getPrototypeOf(host), focus = proto.focus, rolled = [];
  proto.focus = function (opts) { if (opts?.preventScroll !== true) rolled.push(name(this)); return focus.call(this, opts); };
  t.after(() => { proto.focus = focus; });
  const waits = [];
  let snap = CHOOSE(), view = null, room = null;
  const scene = () => room.scene(null, { deptName: '개발부' });
  const api = { featureSnapshot: () => Promise.resolve(snap), submitTask: () => Promise.resolve({ ok: true }),
    featureAction: (f, d, action) => (action === 'generate' ? new Promise(r => waits.push(r)) : Promise.resolve({ ok: true })) };
  room = createHomepageRoom({ api, changed: () => view?.render(scene()), departments: () => DEPTS, makeId: () => 'id', setTimer: () => 0, clearTimer: () => {} });
  view = createHomepageView(host, p => room.handle(p), document);
  room.open('dev001'); await flush(); await flush();
  assert.equal(scene().view, 'choose');
  const q = s => host.querySelector(s), at = () => name(document.activeElement), AGAIN = '[data-fx-act="hp-generate"]';
  assert.equal(q(AGAIN)?.textContent, '초안 2개 다시 만들기');
  q(AGAIN).focus(); rolled.length = 0; q(AGAIN).click(); await flush(); await flush();
  assert.equal(waits.length, 1, '다시 만들라고 보냈다');
  assert.equal(at(), '제목', '만드는 동안 잠긴 단추 대신 제목에 맡긴다');
  snap = CHOOSE({ draftRun: RUN(2) });
  waits.shift()({ ok: true }); await flush(); await flush(); await flush();
  assert.equal(scene().view, 'choose', '새 초안으로 비교 화면이 다시 선다');
  assert.equal(at(), 'hp-generate|초안 2개 다시 만들기', '같은 자리의 누른 단추로 돌아온다');
  assert.deepEqual(rolled, [], '보던 자리를 굴리지 않는다');
});
