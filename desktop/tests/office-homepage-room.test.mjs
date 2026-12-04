// 「홈페이지 제작」(유료 4, 12-04) 작업 화면: 줄 자료, 방, 그리기(작은 DOM), 사무실 연결.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
const presets = sel => backend.DESIGN_REFERENCE_PRESETS.map(p => ({ id: p.id, name: p.name, description: p.description, sources: p.sources.map(s => ({ ...s, selected: sel.includes(s.key) })) }));
const SNAP = (patch = {}) => { const list = { about: { siteType: 'brand', goal: '', pagesNote: '' }, selected: ['linear', 'resend', 'vercel'], sources: [], chosen: null, activeRevisionId: null, ...patch.list }; return { ok: true, broken: false, siteTypes: [], presets: presets(list.selected), plan: { ready: true }, brand: { brandName: '온결', name: 'A 방향', tagline: '', palette: { primary: '#5B4636', secondary: '#A68A6D', accent: '#8A3B12', surface: '#F7F3EC', ink: '#241C15' } },
  lastCrawl: null, draftRun: null, draftRuns: [], revision: null, revisions: [], stage: 'start', canSave: true, lastError: null, pendingKind: null, running: false, ...patch, list }; };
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
  const api = { featureSnapshot: () => { calls.push(['snap']); return Promise.resolve(snap); }, featureAction: (f, d, action, args) => { assert.equal(f, 'homepage'); return answer(action, args); }, submitTask: input => answer('submitTask', input) };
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
  for (const name of ['개발부', '기획부', '마케팅부']) assert.equal(M.attachesHomepage({ name }), backend.attach({ name }), name);
});

test('모델: 처음 열 때의 단계. 고친 뒤 새 초안을 만들었으면 비교부터 보인다', () => {
  assert.deepEqual([SNAP(), CHOOSE(), REVISE()].map(M.homeFirstView), ['start', 'choose', 'revise']);
  assert.equal(M.homeFirstView(REVISE(2, { draftRun: { ...RUN(5), at: NOW + 999 } })), 'choose');
  assert.equal(M.homeFirstView(REVISE(1, { draftRun: { ...RUN(5), at: NOW + 50 } })), 'revise');
});

test('1단계: 사업계획서와 브랜드가 이어진 것을 보이고, 브랜드가 없으면 먼저 고르라고 알린다', async () => {
  const h = await opened();
  assert.match(h.q('.hp-tie').textContent, /자동으로 이어 씁니다.*온결의 색과 슬로건을 이어 씁니다/);
  assert.equal(h.host.querySelectorAll('.hp-colors i').length, 5);
  assert.equal(h.q('.hp-step[aria-current="step"]').textContent, '01참고 디자인과 목적');
  assert.deepEqual([...h.host.querySelectorAll('.hp-step')].map(b => b.disabled), [false, true, true]);
  assert.deepEqual(h.pills(), ['디자인 사이트 읽고 초안 2개 만들기']);
  const n = await opened({}, SNAP({ brand: null, plan: { ready: false } }));
  assert.match(n.q('.hp-tie').textContent, /브랜딩 시안을 먼저 고르면 색과 슬로건이 자동으로 이어집니다/);
});

test('참고 사이트: 꾸러미 셋을 한 번에 고르고, 하나씩 켜고 끄며, 네 곳을 넘기지 않는다', async () => {
  const h = await opened();
  assert.deepEqual([...h.host.querySelectorAll('.hp-packname')].map(n => n.textContent), ['차분한 검정 제품형', '깔끔한 밝은 서비스형', '강렬한 스튜디오 브랜드형']);
  assert.equal(h.q('.hp-pack.on .hp-packgo').textContent, '고른 꾸러미');
  await h.go('hp-pack', 'modern_studio');
  assert.deepEqual(h.of('preset-apply')[0][1], { packId: 'modern_studio' });
  await h.go('hp-ref', 'stripe'); await h.go('hp-ref', 'linear');
  assert.deepEqual(h.of('references-select').map(c => c[1].referenceIds), [['linear', 'resend', 'vercel', 'stripe'], ['resend', 'vercel']]);
  h.set(SNAP({ list: { selected: ['linear', 'resend', 'vercel', 'stripe'] } })); await h.room.reload();
  await h.go('hp-ref', 'framer'); await h.go('hp-ref', 'nope'); await h.go('hp-pack', 'nope');
  assert.deepEqual([h.of('references-select').length, h.of('preset-apply').length], [2, 1]);
});

test('직접 넣는 사이트: HTTPS 주소만 받고, 넣으면 그 칸만 비우고 쓰던 목적은 남긴다', async () => {
  const h = await opened({ 'source-add': () => { h.set(SNAP({ list: { sources: [{ id: OWN, url: 'https://shop.example/', label: 'shop.example' }], selected: ['linear', OWN] } })); return { ok: true, selected: true }; } });
  for (const url of ['http://a.com', 'https://localhost', 'a.com', 'https://u@a.com', '', 'https://a.com/?k=' + KEY]) await h.go('hp-source-add', '', { 'hp-url': url });
  assert.equal(h.of('source-add').length, 0);
  h.q('[data-fx-f="hp-goal"]').value = '예약 늘리기'; h.q('[data-fx-f="hp-url"]').value = ' https://shop.example ';
  h.q('[data-fx-act="hp-source-add"]').click(); await flush(); await flush(); h.draw();
  assert.deepEqual(h.of('source-add')[0][1], { url: 'https://shop.example' });
  assert.deepEqual([h.q('[data-fx-f="hp-url"]').value, h.q('[data-fx-f="hp-goal"]').value], ['', '예약 늘리기']);
  assert.equal(h.q('.hp-own .hp-ref').textContent, 'shop.example');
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
  assert.deepEqual(h.of('generate')[0][1], {});
  assert.equal(h.q('.oss-pill').disabled, true);
  assert.match(h.q('.oss-say').textContent, /초안 2개를 만들고 있습니다/);
  h.set(CHOOSE()); h.timers.at(-1)(); await flush(); h.draw();
  assert.deepEqual([h.scene().view, h.scene().live], ['choose', '초안 2개를 만들었습니다.']);
});

test('참고 사이트를 모두 읽지 못하면 까닭을 보이고, 참고 사이트 없이 만들 수 있다', async () => {
  const failed = CRAWL.map(c => ({ ...c, ok: false, message: '사이트에 연결하지 못했습니다.' }));
  const h = await opened({ generate: a => { if (a.proceedWithoutReferences) return { ok: true, queued: true }; h.set(SNAP({ lastCrawl: { at: NOW, crawled: failed } })); return { ok: false, code: 'REFERENCES_FAILED', crawled: failed }; } });
  assert.equal(h.q('[data-fx-act="hp-generate-plain"]'), null);
  await h.go('hp-generate');
  assert.equal(h.host.querySelectorAll('.hp-miss li').length, 3);
  assert.match(h.q('.hp-miss').textContent, /Linear: 사이트에 연결하지 못했습니다/);
  h.q('[data-fx-act="hp-generate-plain"]').click(); await flush();
  assert.deepEqual(h.of('generate')[1][1], { proceedWithoutReferences: true });
  const queued = await opened({}, SNAP({ lastError: { code: 'REFERENCES_FAILED', kind: 'generate' }, lastCrawl: { at: NOW, crawled: failed } }));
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
      assert.equal(h.q('script'), null);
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
  assert.equal(no.q('[data-fx-act="hp-export"]'), null);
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
  const snap = used => ({ ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null, departments: DEPTS.map(d => ({ ...d, folder: 'C:\\' + d.id })), tasking: { tasks: [], used } });
  const has = (used, id) => officeRoom(snap(used), {}, NOW).rows.find(r => r.key === 'd:' + id).more.some(m => m[6] === 'feature' && m[4] === 'homepage' && m[1] === '홈페이지 제작');
  assert.deepEqual([has([], 'dev001'), has([], 'plan01'), has([], 'mkt001'), has(['homepage/mkt001'], 'mkt001')], [true, true, false, true]);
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
  for (const s of [SNAP(), SNAP({ list: { selected: [], sources: [{ id: OWN, url: 'https://shop.example/', label: 'shop' }] } }), SNAP({ running: true, pendingKind: 'generate' }), CHOOSE(), REVISE(), REVISE(2, { running: true, pendingKind: 'revise' }), SNAP({ broken: true }), { ok: false }]) {
    const h = await opened({ 'handoff-prepare': { ok: true, draft: { to: 'development', revisionId: REC(12), text: '글' } } }, s);
    take(h);
    for (const [a, b] of [['hp-zoom', 'B'], ['hp-handoff'], ['hp-settings'], ['hp-settings']]) { await h.go(a, b); take(h); }
  }
  out.push(...[...Object.keys(K.MAKER_SAY), 'DUPLICATE', 'ABOUT_EMPTY', 'NO_REFERENCES', 'REFERENCES_FAILED', 'NO_DRAFT', 'CHANGED', 'x'].map(c => M.homeCodeSay(c)), M.homeCodeSay('LIMIT', 'source-add'));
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
  await h.go('hp-ref', 'stripe');
  await h.go('hp-ref', 'linear');
  assert.equal(h.of('references-select').length, 1, '옛 목록으로 덮어쓰지 않는다');
  assert.equal(h.scene().live, K.MAKER_STALE);
  h.set(SNAP({ list: { selected: ['linear', 'resend', 'vercel', 'stripe'] } }));
  h.timers.at(-1)(); await flush();
  await h.go('hp-ref', 'linear');
  assert.deepEqual(h.of('references-select')[1][1].referenceIds, ['resend', 'vercel', 'stripe']);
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
  assert.equal(h.q('[data-fx-act="hp-handoff"]'), null);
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
  const run = sel => SNAP({ running: true, pendingKind: 'generate', list: { selected: sel } });
  for (const [act, sel, plain] of [['hp-generate-plain', ['linear'], true], ['hp-generate', [], true], ['hp-generate', ['linear'], false]]) {
    const h = await opened({ generate: () => { h.set(run(sel)); return { ok: true, queued: true }; } }, SNAP({ list: { selected: sel } }));
    await h.go(act);
    assert.equal(h.scene().say[0], plain ? '입력하신 목적을 바탕으로 초안 2개를 만들고 있습니다.' : '참고 사이트를 읽고 초안 2개를 만들고 있습니다.');
    assert.equal(/고른 사이트를 하나씩 읽고/.test(h.q('.fx-breath').textContent), !plain);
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
