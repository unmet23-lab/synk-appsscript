// 솔리오 「오늘」의 그 자리에서 끝내는 단추와 처음 한 번 설정(docs/SHIFT/솔리오_메뉴정리_2단계_구현설계_20261214.md 4-1절, 4-2절, 7절).
// 허브가 처음 설정과 다시 할 수 있음을 줄에 붙이는지, 오늘 장면이 경고 뒤에 처음 설정을 세고 한 줄을 두 번 세지 않는지,
// 화면이 단추와 켜기 안내를 그리고 누름을 넘기는지, 컨트롤러가 다리가 있을 때만 단추를 세우고 누르면 그 일을 하는지 본다. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTodayOneclick, TODAY_SETUP_RANK, TODAY_SETUP_LINE } from '../renderer/solio-today-oneclick.mjs';
import { buildOneclickCockpit, buildOfficeCockpit } from '../renderer/solio-oneclick-hub.mjs';
import { collectSetup, collectConsent, COLLECT_TEXT } from '../renderer/solio-collect-model.mjs';
import { createTodayOneclickView } from '../renderer/solio-today-oneclick-view.mjs';
import { createOrbFaceController } from '../renderer/orb-face.mjs';
import { officeState } from '../renderer/office-model.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';

const NOW = Date.UTC(2026, 11, 14, 3, 0, 0);
const BANNED = /[·—]|Claude Code/;
const strings = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object'
  ? Object.entries(v).filter(([k]) => !['open', 'run', 'failOpen', 'rowOpen'].includes(k)).flatMap(([, x]) => strings(x)) : []);
const collectSnap = (over = {}) => ({ ok: true, on: true, consent: { needed: false, fields: ['oneLiner', 'industry'] }, provider: { last: null, reason: null }, engines: [], ...over });
const officeOf = (extra = {}) => buildOfficeCockpit({ todo: { queue: [], load: { office: 'ok' } }, now: NOW, ...extra });
const rowOf = (cockpit, key) => cockpit.rows.find(r => r.key === key);

/* ── 허브: 줄에 붙는 처음 설정과 다시 할 수 있음 ── */

test('허브: 사업 줄의 처음 설정은 정본 비어 있음, 자료 모으기 꺼짐, 나라 없음, 조사 전 차례로 하나만 붙는다(4-2절)', () => {
  const setup = extra => { const s = rowOf(officeOf(extra), 'biz').setup; return s ? [s.word, s.title, s.label, s.open, s.fixable ?? null] : null; };
  const off = collectSetup(collectSnap({ on: false }));
  // 본체 실제 꼴: 처음 켜는 계정도 consent.needed가 참이고 까닭은 OFF다. 「다시」는 CONSENT_CHANGED일 때만
  const offRows = reason => ['contests', 'market-demand', 'competitors', 'oss'].map(feature => ({ feature, state: 'off', reason, lastDoneAt: null, nextAt: null, note: null }));
  const fresh = collectSetup(collectSnap({ on: false, consent: { needed: true, fields: ['한 줄 소개'] }, engines: offRows('OFF') }));
  const again = collectSetup(collectSnap({ on: false, consent: { needed: true, fields: ['한 줄 소개'] }, engines: offRows('CONSENT_CHANGED') }));
  assert.deepEqual([fresh.off, fresh.needed, again.off, again.needed], [true, false, true, true]);
  const noCountry = collectSetup(collectSnap({ engines: [{ feature: 'market-demand', state: 'blocked', reason: 'NO_COUNTRY' }] }));
  assert.deepEqual(setup({}), ['조사 전', '사업 조사 시작하기', '', { kind: 'room', key: 'bizplan' }, null]);
  assert.deepEqual(setup({ canonEmpty: true }), ['정본 비어 있음', '사업계획서 정본 채우기', '정본 채우기', { kind: 'nav', target: 'design' }, null]);
  assert.deepEqual(setup({ collect: off }), ['자료 모으기 꺼짐', '정본으로 자료 모으기', '모은 자료 보기', { kind: 'collect' }, 'collect-on']);
  assert.deepEqual(setup({ collect: fresh }), ['자료 모으기 꺼짐', '정본으로 자료 모으기', '모은 자료 보기', { kind: 'collect' }, 'collect-on']);
  assert.deepEqual(setup({ collect: again }), ['다시 켜야 함', '정본으로 자료 모으기', '모은 자료 보기', { kind: 'collect' }, 'collect-on']);
  assert.deepEqual(setup({ collect: noCountry }), ['나라 고르기 전', '시장 수요를 볼 나라 고르기', '나라 고르기', { kind: 'collect' }, null]);
  // 한 줄에 여럿이 붙으면 위에 적은 차례로 하나만
  assert.equal(setup({ canonEmpty: true, collect: off })[0], '정본 비어 있음');
  assert.equal(setup({ collect: { ...off, noCountry: true } })[0], '자료 모으기 꺼짐');
  // 수집 판을 읽지 못했으면 수집의 처음 설정은 붙지 않는다
  assert.equal(collectSetup(null), null);
  assert.equal(collectSetup({ ok: false }), null);
  assert.equal(setup({ collect: null })[0], '조사 전');
  for (const extra of [{}, { canonEmpty: true }, { collect: off }, { collect: again }, { collect: noCountry }]) {
    for (const s of strings(rowOf(officeOf(extra), 'biz').setup)) assert.doesNotMatch(s, BANNED, s);
  }
});

test('허브: 사이트 줄은 읽은 판에 주소가 없을 때만 「등록 전」이고, 접속 오류가 있고 확인 중이 아닐 때만 다시 확인할 수 있다', () => {
  const site = probe => rowOf(officeOf({ siteProbe: probe }), 'site');
  const err = { id: 'a', url: 'https://a.example', result: { status: 'error', reason: 'TIMEOUT' } };
  assert.deepEqual(site({ ok: true, items: [] }).setup,
    { word: '등록 전', title: '내 사이트 주소 등록', line: '자주 확인할 내 사이트 주소를 등록하면 살아 있는지 늘 확인합니다', open: { kind: 'room', key: 'visits' }, label: '주소 등록하기' });
  assert.equal(site(null).setup, undefined, '읽지 못한 판은 처음 설정이라 하지 않는다');
  assert.equal(site({ ok: true, running: true, items: [] }).setup, undefined);
  assert.equal(site({ ok: true, items: [err] }).fixable, 'recheck');
  assert.equal(site({ ok: true, running: true, items: [err] }).fixable, undefined, '확인하는 중에는 다시 확인을 세우지 않는다');
  assert.equal(site({ ok: true, items: [{ ...err, result: { status: 'error', reason: 'SSL_EXPIRED' } }] }).fixable, undefined, '인증서 문제는 다시 확인으로 풀리지 않는다');
});

test('허브: 멈췄거나 꺼진 백업 줄의 단추는 「백업 상태 보기」다(다시 켜는 단추는 그 화면에 둔다)', () => {
  const backup = state => rowOf(buildOneclickCockpit({ backupOn: true, backupRaw: { ok: true, view: 'status', status: { state, writer: true, folders: 3 } }, now: NOW }), 'backup');
  assert.deepEqual([backup('paused').word, backup('paused').openLabel], ['멈춤', '백업 상태 보기']);
  assert.deepEqual([backup('off').word, backup('off').openLabel], ['꺼짐', '백업 상태 보기']);
  assert.equal(backup('safe').openLabel, undefined);
  assert.equal(backup('attention').openLabel, undefined);
});

/* ── 오늘 장면 ── */

/* 끝난 회차의 콕핏 줄 하나 */
const line = (key, tone, extra = {}) => ({ key, tone, word: { ok: '양호', warn: '확인 필요', idle: '확인 전' }[tone], value: '', unit: '', line: `${key} 줄`, title: `${key} 제목`,
  open: { kind: 'room', key }, checked: true, result: tone === 'warn' ? 'warn' : 'done', ...extra });
const okRows = keys => keys.map(k => line(k, 'ok'));
const CK = ['pc', 'backup', 'update', 'ai', 'runtime'];
const scene = (ck, of, more = {}) => buildTodayOneclick({
  checkup: { visible: true, kind: 'checkup', phase: 'idle', stepKey: null, rows: ck, actions: { backup: false, free: false }, foot: '' },
  office: { visible: true, kind: 'office', phase: 'idle', stepKey: null, rows: of, foot: '' },
  run: { stage: 'done', officeStarted: true, doneAt: NOW }, now: NOW, ...more,
});
const SITE_SETUP = { word: '등록 전', title: '내 사이트 주소 등록', line: '주소를 등록하면 늘 확인합니다', open: { kind: 'room', key: 'visits' }, label: '주소 등록하기' };
const BIZ_SETUP = { word: '자료 모으기 꺼짐', title: '정본으로 자료 모으기', line: '켜면 저절로 모읍니다', open: { kind: 'collect' }, label: '모은 자료 보기', fixable: 'collect-on' };

test('오늘: 챙길 것은 경고 줄이 먼저이고 처음 설정은 그 뒤 「처음 한 번」이며, 합쳐 셋까지이고 한 줄을 두 번 세지 않는다(4-2절)', () => {
  const ck = [line('pc', 'warn'), line('backup', 'warn', { openLabel: '백업 상태 보기' }), ...okRows(['update', 'ai', 'runtime'])];
  const of = [line('todo', 'ok'), line('site', 'idle', { setup: SITE_SETUP }), line('biz', 'idle', { setup: BIZ_SETUP })];
  const sc = scene(ck, of);
  assert.deepEqual(sc.picks.map(p => [p.key, p.rank, p.setup]), [['backup', '1순위', false], ['pc', '2순위', false], ['site', TODAY_SETUP_RANK, true]]);
  assert.equal(sc.picks[0].label, '백업 상태 보기', '멈춘 백업은 상태 화면을 연다');
  // 셋에서 잘려 서지 못한 사업 줄은 처음 설정으로 세지 않고 나머지에 남는다
  assert.deepEqual([sc.warn, sc.setup], [2, 1]);
  assert.equal(sc.ok + sc.warn + sc.setup + sc.unsettled, sc.total);
  assert.equal(sc.unsettled, 1);
  assert.ok(!sc.sub.includes(TODAY_SETUP_LINE), '경고가 있으면 처음 설정 한 줄을 따로 두지 않는다');
  // 경고인 줄은 처음 설정이 붙어 있어도 경고로만 선다
  const warnBiz = scene(okRows(CK), [line('todo', 'ok'), line('biz', 'warn', { setup: BIZ_SETUP })]);
  assert.deepEqual(warnBiz.picks.map(p => [p.key, p.rank, p.setup]), [['biz', '1순위', false]]);
  assert.equal(warnBiz.setup, 0);
  // 이번에 점검해 양호로 끝낸 줄에는 처음 설정이 서지 않는다
  assert.deepEqual(scene(okRows(CK), [line('site', 'ok', { setup: SITE_SETUP })]).picks, []);
});

test('오늘: 경고 없이 처음 설정만 있으면 머리는 챙길 것이 없다고 말하고 그 아래에 처음 한 번 한 줄을 둔다', () => {
  const sc = scene(okRows(CK), [line('todo', 'ok'), line('site', 'ok'), line('biz', 'idle', { setup: BIZ_SETUP })]);
  assert.deepEqual(sc.say, ['점검을 마쳤습니다.', '지금 직접 챙길 것은 없습니다.']);
  assert.ok(sc.sub.startsWith(TODAY_SETUP_LINE), sc.sub);
  const p = sc.picks[0];
  assert.deepEqual([p.key, p.rank, p.word, p.title, p.line, p.open, p.label, p.setup], ['biz', '처음 한 번', '자료 모으기 꺼짐', '정본으로 자료 모으기', '켜면 저절로 모읍니다', { kind: 'collect' }, '모은 자료 보기', true]);
  assert.deepEqual([sc.ok, sc.warn, sc.setup, sc.unsettled, sc.total], [7, 0, 1, 0, 8]);
  // 단추 글이 빈 처음 설정(조사 전)은 여는 곳의 이름이 단추 글이다
  const plain = scene(okRows(CK), [line('biz', 'idle', { setup: { word: '조사 전', title: '사업 조사 시작하기', line: '조사하면 모입니다', open: { kind: 'room', key: 'bizplan' }, label: '' } })]);
  assert.equal(plain.picks[0].label, '사업계획서 열기');
});

test('허브와 오늘: 조사가 한 번 돌았어도 처음 한 번이 남았으면 사업 줄은 「최신」이 아니고 그 일을 말하며, 끝난 회차의 챙길 것에 처음 한 번으로 선다(카본 화면 검수 E1)', () => {
  // 솔리오 자리가 한 번 모았고(돌았음) 새 소식은 없다
  const ranSeat = [{ feature: 'contests', deptId: 'solio', snap: { ok: true, read: { id: 'r1', picks: [] } } }];
  const bizOf = extra => rowOf(officeOf({ research: ranSeat, ...extra }), 'biz');
  const biz = extra => { const r = bizOf(extra); return [r.tone, r.word, r.setup?.word ?? null]; };
  const offRows = reason => ['contests', 'market-demand', 'competitors', 'oss'].map(feature => ({ feature, state: 'off', reason, lastDoneAt: null, nextAt: null, note: null }));
  const again = collectSetup(collectSnap({ on: false, consent: { needed: true, fields: ['한 줄 소개'] }, engines: offRows('CONSENT_CHANGED') }));
  const noCountry = collectSetup(collectSnap({ engines: [{ feature: 'market-demand', state: 'blocked', reason: 'NO_COUNTRY' }] }));
  assert.deepEqual(biz({}), ['ok', '최신', null], '남은 처음 설정이 없으면 최신이다');
  assert.deepEqual(biz({ collect: collectSetup(collectSnap()) }), ['ok', '최신', null], '켜져 있고 나라도 골랐으면 최신이다');
  assert.deepEqual(biz({ collect: again }), ['idle', '다시 켜야 함', '다시 켜야 함']);
  assert.deepEqual(biz({ collect: noCountry }), ['idle', '나라 고르기 전', '나라 고르기 전']);
  assert.deepEqual(biz({ collect: collectSetup(collectSnap({ on: false })) }), ['idle', '자료 모으기 꺼짐', '자료 모으기 꺼짐']);
  assert.deepEqual(biz({ canonEmpty: true, collect: again }), ['idle', '정본 비어 있음', '정본 비어 있음'], '여럿이면 정본부터');
  // 경고가 있으면 경고로만 선다(멈춘 부서 조사관 하나)
  const broken = [...ranSeat, { feature: 'oss', deptId: 'd1', snap: { ok: true, broken: true } }];
  assert.deepEqual(biz({ research: broken, collect: again }).slice(0, 2), ['warn', '확인 필요']);
  // 끝난 회차: 이번에 돌린 사업 줄이라도 처음 한 번이 남았으면 그 카드가 선다
  const sc = scene(okRows(CK), [line('todo', 'ok'), bizOf({ collect: again })]);
  assert.deepEqual(sc.picks.map(p => [p.key, p.rank, p.word, p.setup]), [['biz', TODAY_SETUP_RANK, '다시 켜야 함', true]]);
  assert.equal(sc.setup, 1);
});

test('오늘: 넘겨받은 단추는 고른 카드와 묶음 시트 줄에 함께 실리고, 결과 한 줄만 남은 단추도 실린다(4-1절)', () => {
  const ck = [...okRows(['pc', 'backup', 'update']), line('ai', 'warn'), line('runtime', 'ok')];
  const of = [line('todo', 'warn'), line('site', 'ok'), line('biz', 'idle', { setup: BIZ_SETUP })];
  const consent = collectConsent(['oneLiner', 'industry'], false);
  const fixes = {
    todo: { id: 'copy', label: '초안 복사' },
    ai: { id: 'reread', label: '', note: '사용량을 다시 읽지 못했습니다.', fail: true, failOpen: { kind: 'room', key: 'subs' }, failLabel: 'AI 구독 보기' },
    biz: { id: 'collect-on', label: '켜기', consent },
    site: { id: 'recheck', label: '', note: '다시 확인했습니다.' },
    update: { id: 'nothing', label: '', note: '' },
    nope: { id: 'x', label: '없는 줄' },
  };
  const sc = scene(ck, of, { fixes });
  const pick = key => sc.picks.find(p => p.key === key);
  assert.deepEqual(pick('todo').fix, { id: 'copy', label: '초안 복사', busy: false, note: '', fail: false, failOpen: null, failLabel: '', consent: null });
  assert.deepEqual(pick('ai').fix, { id: 'reread', label: '', busy: false, note: '사용량을 다시 읽지 못했습니다.', fail: true, failOpen: { kind: 'room', key: 'subs' }, failLabel: 'AI 구독 보기', consent: null });
  assert.deepEqual(pick('biz').fix.consent, { again: '', head: COLLECT_TEXT.consentHead, listTitle: '보내는 내용', list: ['한 줄 소개', '업종'], market: COLLECT_TEXT.consentMarket, confirm: '이대로 켜기', cancel: '닫기' });
  const rows = sc.groups.flatMap(g => g.rows);
  assert.equal(rows.find(r => r.key === 'site').fix.note, '다시 확인했습니다.', '양호로 끝난 줄도 시트에는 결과 한 줄이 남는다');
  assert.equal(rows.find(r => r.key === 'todo').fix.label, '초안 복사');
  assert.equal(rows.find(r => r.key === 'update').fix, null, '단추 글도 결과도 없으면 싣지 않는다');
  assert.ok(!rows.some(r => r.key === 'nope'));
  // 하는 중에는 켜기 안내를 접는다
  const busy = scene(ck, of, { fixes: { ...fixes, biz: { id: 'collect-on', label: '켜기', busy: true, consent } } });
  assert.deepEqual([busy.picks.find(p => p.key === 'biz').fix.busy, busy.picks.find(p => p.key === 'biz').fix.consent], [true, null]);
  for (const s of strings(sc)) assert.doesNotMatch(s, BANNED, s);
});

/* ── 화면: 단추와 켜기 안내 ── */

function mountView() {
  const { document } = createMiniWindow();
  const host = document.createElement('div');
  document.body.append(host);
  const sent = [];
  const view = createTodayOneclickView(host, p => sent.push(p), document, {});
  return { document, host, view, sent };
}
const fixScene = fixes => scene([...okRows(['pc', 'backup', 'update', 'ai', 'runtime'])], [line('todo', 'warn'), line('biz', 'idle', { setup: BIZ_SETUP })], { fixes });

test('화면: 단추가 있는 카드는 그 단추가 먼저이고 여는 단추는 둘째가 되며, 누르면 그 줄의 단추를 넘긴다. 하는 중에는 넘기지 않는다', () => {
  const v = mountView();
  v.view.render(fixScene({ todo: { id: 'copy', label: '초안 복사' } }));
  const card = v.host.querySelector('[data-td-fix="todo"]').closest('.p-item');
  const btns = [...card.querySelector('.p-btns').childNodes];
  assert.deepEqual(btns.map(b => [b.textContent, b.className]), [['초안 복사', 'p-fix'], [card.querySelector('[data-td-pick]').textContent, 'p-main sub']]);
  v.host.querySelector('[data-td-fix="todo"]').click();
  assert.deepEqual(v.sent.at(-1), { act: 'fix', key: 'todo', id: 'copy' });
  v.view.render(fixScene({ todo: { id: 'copy', label: '초안 복사', busy: true } }));
  const busy = v.host.querySelector('[data-td-fix="todo"]');
  assert.deepEqual([busy.getAttribute('aria-disabled'), busy.getAttribute('aria-busy'), busy.className], ['true', 'true', 'p-fix busy']);
  const before = v.sent.length;
  busy.click();
  assert.equal(v.sent.length, before, '하는 중인 단추는 다시 넘기지 않는다');
  // 처음 설정 카드는 표시가 붙는다
  assert.ok(v.host.querySelector('[data-td-pick="biz"]').closest('.p-item').classList.contains('setup'));
});

test('화면: 켜기를 누르면 보내는 내용을 그 자리에 펼치고, 「이대로 켜기」와 「닫기」는 단계를 붙여 넘기며 초점이 따라간다', () => {
  const v = mountView();
  v.view.render(fixScene({ biz: { id: 'collect-on', label: '켜기' } }));
  const on = v.host.querySelector('[data-td-fix="biz"]');
  on.focus();
  on.click();
  assert.deepEqual(v.sent.at(-1), { act: 'fix', key: 'biz', id: 'collect-on' });
  // 컨트롤러가 안내를 펼친 장면을 다시 넘긴다
  v.view.render(fixScene({ biz: { id: 'collect-on', label: '켜기', consent: collectConsent(['oneLiner', 'industry', 'competitors'], true) } }));
  assert.equal(v.host.querySelector('[data-td-fix="biz"]'), null, '안내가 펼쳐지면 켜기 단추는 접힌다');
  const box = v.host.querySelector('.td-consent');
  assert.equal(box.getAttribute('role'), 'group');
  assert.equal(box.querySelector('.c-again').textContent, '보내는 내용이 바뀌어 다시 켜야 합니다.');
  assert.deepEqual([...box.querySelectorAll('.c-list li')].map(li => li.textContent), ['한 줄 소개', '업종', '경쟁사 이름과 주소']);
  assert.equal(v.document.activeElement, box.querySelector('[data-td-fix-confirm="biz"]'), '초점은 「이대로 켜기」로 간다');
  box.querySelector('[data-td-fix-cancel="biz"]').click();
  assert.deepEqual(v.sent.at(-1), { act: 'fix', key: 'biz', id: 'collect-on', step: 'cancel' });
  box.querySelector('[data-td-fix-confirm="biz"]').click();
  assert.deepEqual(v.sent.at(-1), { act: 'fix', key: 'biz', id: 'collect-on', step: 'confirm' });
  // 켜는 중이면 안내가 접히고 초점은 그 줄의 단추로 돌아온다
  v.view.render(fixScene({ biz: { id: 'collect-on', label: '켜기', busy: true } }));
  assert.equal(v.host.querySelector('.td-consent'), null);
  assert.equal(v.document.activeElement, v.host.querySelector('[data-td-fix="biz"]'));
});

test('화면: 안내가 펼쳐진 채 다시 그리면 「닫기」와 「이대로 켜기」에 있던 초점이 제자리에 남는다(GPT 화면 검수 GE1)', () => {
  const v = mountView();
  const open = busy => fixScene({ biz: { id: 'collect-on', label: '켜기', consent: collectConsent(['oneLiner', 'industry'], false) }, todo: { id: 'copy', label: '초안 복사', busy } });
  v.view.render(open(false));
  v.host.querySelector('[data-td-fix-cancel="biz"]').focus();
  v.view.render(open(true));
  assert.equal(v.document.activeElement, v.host.querySelector('[data-td-fix-cancel="biz"]'), '「닫기」에 있던 초점은 「이대로 켜기」로 옮기지 않는다');
  v.host.querySelector('[data-td-fix-confirm="biz"]').focus();
  v.view.render(open(false));
  assert.equal(v.document.activeElement, v.host.querySelector('[data-td-fix-confirm="biz"]'));
});

test('화면: 끝난 뒤 오른쪽 머리 아래 줄은 말할 것이 있을 때만 서고, 마지막 점검을 왼쪽 한 줄이 말하면 빈 띠로 남지 않는다', () => {
  const v = mountView();
  const chief = () => v.host.querySelector('.td-chief');
  v.view.render(fixScene({}));
  assert.match(chief().textContent, /^마지막 점검/);
  assert.equal(chief().hidden, false);
  v.view.render({ ...fixScene({}), chief: '' });
  assert.equal(chief().hidden, true, '끝난 뒤 빈 줄은 접는다');
  v.view.render(fixScene({}));
  assert.equal(chief().hidden, false, '말할 것이 생기면 다시 선다');
});

test('화면: 결과 한 줄은 낭독되는 상태 글이고, 실패에는 여는 단추가 붙어 그곳을 연다', () => {
  const v = mountView();
  v.view.render(fixScene({ todo: { id: 'copy', label: '초안 복사', note: '복사하지 못했습니다. 일감에서 초안을 열어 복사해 주세요.', fail: true, failOpen: { kind: 'room', key: 'todo' }, failLabel: '일감 열기' } }));
  const note = v.host.querySelector('.td-fix-note');
  assert.deepEqual([note.textContent, note.className, note.getAttribute('role')], ['복사하지 못했습니다. 일감에서 초안을 열어 복사해 주세요.', 'td-fix-note fail', 'status']);
  const open = v.host.querySelector('[data-td-fixopen="todo"]');
  assert.equal(open.textContent, '일감 열기');
  open.click();
  assert.deepEqual(v.sent.at(-1), { act: 'run', run: { kind: 'room', key: 'todo' } });
  // 성공한 결과는 굵지 않은 한 줄이고 여는 단추가 없다
  v.view.render(fixScene({ todo: { id: 'copy', label: '초안 복사', note: '복사했습니다. 메일에 붙여 넣어 보내 주세요.' } }));
  assert.equal(v.host.querySelector('.td-fix-note').className, 'td-fix-note');
  assert.equal(v.host.querySelector('[data-td-fixopen]'), null);
});

test('화면: 묶음 시트의 줄에도 같은 단추가 여는 단추 앞에 서고, 누르면 같은 것을 넘긴다', () => {
  const v = mountView();
  const sc = fixScene({ todo: { id: 'copy', label: '초안 복사' } });
  v.view.render({ ...sc, sheet: 'work' });
  const row = [...v.document.querySelectorAll('.s-row')].find(li => li.querySelector('[data-td-fix="todo"]'));
  assert.ok(row, '손님과 일 시트의 일감 줄에 단추가 선다');
  const btns = [...row.querySelector('.s-btns').childNodes];
  assert.deepEqual(btns.map(b => b.className), ['s-fix', 's-open']);
  btns[0].click();
  assert.deepEqual(v.sent.at(-1), { act: 'fix', key: 'todo', id: 'copy' });
});

/* ── 컨트롤러: 다리가 있을 때만 단추를 세우고, 누르면 그 일을 한다 ── */

const ACCOUNT = '40000000-0000-4000-8000-000000000071';
const T0 = Date.now();
const D = 864e5, GB = 1024 ** 3;
const tick = () => new Promise(resolve => setImmediate(resolve));
const pause = () => new Promise(resolve => setTimeout(resolve, 2));
async function settle(n = 12) { for (let i = 0; i < n; i++) { await tick(); if (i % 3 === 2) await pause(); } }
async function until(check, what, tries = 600) { for (let i = 0; i < tries; i++) { const got = check(); if (got) return got; await tick(); await pause(); } assert.fail(what); }

function fakeView() {
  const view = {
    root: { dataset: {} }, scenes: [], copied: [], copyOk: true,
    render(scene) { view.scenes.push(scene); },
    intro: () => Promise.resolve(), hurryIntro() {}, move: () => Promise.resolve(), dive: () => Promise.resolve(), arrive: () => Promise.resolve(),
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => true, emitState() {}, dispose() {},
    openPalette() { return true; }, toggleTheme() { return true; }, openCommunity() { return true; }, closeCommunity() { return false; }, communityOpen: () => false,
    openMotif() { return true; }, closeMotif() {}, openExport() { return true; }, closeExport() {}, openBooks() { return true; }, closeBooks() {}, closeFeedback() {},
    copyText: async text => { view.copied.push(text); return view.copyOk; },
    last: () => view.scenes.at(-1),
  };
  return view;
}
function memoryStorage() { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }
const draftTask = () => ({ id: 'q1', provider: 'codex', status: 'completed', reason: '', prompt: '견적 답장', departmentName: '견적부',
  createdAt: new Date(T0 - 3 * 3600e3).toISOString(), updatedAt: new Date(T0 - 3600e3).toISOString(),
  quoteSource: { parentId: 'p1', subject: '촬영 견적', from: '한가람 <gaeram@example.com>', date: new Date(T0 - 26 * 3600e3).toISOString() }, quoteOutcome: 'draft', answer: '견적을 보내 드립니다.' });
const board = box => ({
  ok: true, available: true, state: officeState(), departments: [], assignments: {}, settings: { view: 'tilted', manualCap: null },
  roots: { claude: [], codex: [], added: [] }, pc: { cores: 8, totalMemGb: 16, freeMemGb: 8, cpuPercent: 10 }, hooks: { on: false, available: false }, readAt: Date.now(),
  tasking: { tasks: box.tasks || [] },
});
const BACKUP_SAFE = { ok: true, available: true, view: 'status', status: { state: 'safe', writer: true, folders: 3, spaceFree: 'on', lastBackupAt: new Date(T0 - 3600e3).toISOString() },
  space: { createdAt: new Date(T0 - 3600e3).toISOString(), drives: [{ letter: 'C', size: 512 * GB, free: 128 * GB }], groups: [] }, engine: { version: '1.4.0' }, feed: { version: '1.4.0' } };
const WEEKLY = { id: 'c1', service: 'claude', source: 'auto', kind: 'weekly', email: 'qa@example.com', live: { readAt: T0 - 60000, weekly: { usedPercent: 28, resetsAt: T0 + 3 * D } } };
/* box: 시험이 바꾸는 판. collect가 undefined면 수집 다리가 없는 판, canon이 undefined면 정본 다리가 없는 판이다 */
async function enter(t, box) {
  const calls = [];
  const view = fakeView();
  const ids = [];
  t.after(() => ids.forEach(clearTimeout));
  const office = {
    snapshot: async () => board(box), watch: async () => ({ ok: true }), seen: async () => ({ ok: true }), onChanged: () => () => {},
    featureSnapshot: async (feature, deptId) => ({ ok: true, departmentId: deptId }), featureAction: async () => ({ ok: true }),
    taskAction: async (id, kind) => { calls.push(`task:${id}:${kind}`); return { ok: true }; },
    ...(box.collect !== undefined ? {
      collectSnapshot: async () => { calls.push('collect.snapshot'); return structuredClone(box.collect); },
      ...(box.noAct ? {} : { collectAct: async (action, args) => { calls.push(`collect.${action}:${args?.accountKey || ''}`); return box.act ? box.act(action, args) : { ok: true }; } }),
    } : {}),
  };
  const audit = { ok: true, platform: 'win32', security: { checks: [{ id: 'firewall', status: 'ok' }] }, startup: { items: [] } };
  const inspect = { ok: true, aiRuntime: { status: 'idle', tools: [] }, pcHygiene: { secrets: { status: 'idle', reposChecked: 0, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: null }, checkedAt: { aiRuntime: null, pcHygiene: null }, running: [] };
  const opts = {
    initialState: { status: 'restoring' },
    onSignIn() {}, onSignUp() {}, onCancelSignIn() {}, onRetry() {}, onSwitchAccount() {}, onEnterDefault() {}, onSelectWorkspace() {}, onRetryWorkspace() {},
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onInvite() {}, onCancelInvite() {}, onOpenSpace: dest => ({ ok: true, destination: dest }), onOpenLegacy() {}, onSignOut() {},
    pcAudit: { snapshot: async () => audit, run: async () => audit, onChanged: () => () => {} },
    solioBackup: { snapshot: async () => BACKUP_SAFE, oneClick: async () => ({ ok: true }), onChanged: () => () => {} },
    subscriptions: { snapshot: async () => ({ ok: true, rows: [WEEKLY], check: { at: Date.now() } }), check: async () => ({ ok: true, rows: [WEEKLY], check: { at: Date.now() } }), onChanged: () => () => {} },
    oneclickInspect: { snapshot: async () => structuredClone(inspect), run: async () => ({ ok: true }), refreshOffice: async () => ({ ok: true, skipped: true, reason: 'NOT_ALLOWED' }), onChanged: () => () => {} },
    rooms: {
      updates: { status: async () => ({ state: 'current', currentVersion: '0.6.2' }), check: async () => ({ state: 'current', currentVersion: '0.6.2' }), download: async () => ({ ok: true }), install: async () => ({ ok: true }) },
      pcProfile: { snapshot: async () => ({ ok: true, profile: null }), again: async () => ({ ok: true, profile: null }), seen: async () => ({ ok: true }), openStorage: async () => ({ ok: true }) },
    },
    office,
    ...(box.canon !== undefined ? { solioCanon: { snapshot: async () => structuredClone(box.canon), onChanged: () => () => {} } } : {}),
  };
  const env = { storage: memoryStorage(), setTimeout: (fn, ms) => { const id = setTimeout(fn, ms > 5000 ? 60000 : 0); ids.push(id); return id; }, clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} };
  const face = createOrbFaceController({ view, options: opts, env });
  t.after(() => face.dispose());
  await settle();
  face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  await settle(30);
  return { face, view, calls, box, room: () => view.last().room };
}
async function swept(h) {
  assert.equal(h.face.handle('oneclick-sweep'), true);
  return until(() => { const r = h.room(); return r?.today?.phase === 'done' && r.cockpit?.phase !== 'running' && r.officeCockpit?.phase !== 'running' ? r.today : null; }, '오늘 회차가 끝나지 않았습니다', 900);
}
const pickOf = (h, key) => (h.room()?.today?.picks || []).find(p => p.key === key) || null;

test('컨트롤러: 자료 모으기가 꺼져 있으면 사업 카드에 「켜기」가 서고, 누르면 보내는 내용을 펼치며 「이대로 켜기」로만 켠다', async t => {
  const h = await enter(t, { collect: collectSnap({ on: false }) });
  await swept(h);
  const p = await until(() => pickOf(h, 'biz'), '사업 카드가 서지 않았습니다');
  assert.deepEqual([p.rank, p.word, p.fix?.id, p.fix?.label, p.fix?.consent], ['처음 한 번', '자료 모으기 꺼짐', 'collect-on', '켜기', null]);
  // 안내를 펼치지 않은 확인과 닫기는 받지 않는다
  assert.equal(h.face.handle('today-fix', { key: 'biz', id: 'collect-on', step: 'confirm' }), false);
  assert.equal(h.face.handle('today-fix', { key: 'biz', id: 'collect-on', step: 'cancel' }), false);
  assert.ok(!h.calls.includes(`collect.on:${ACCOUNT}`), '안내 없이 켜지 않는다');
  assert.equal(h.face.handle('today-fix', { key: 'biz', id: 'collect-on' }), true);
  await settle(4);
  assert.deepEqual(pickOf(h, 'biz').fix.consent?.list, ['한 줄 소개', '업종'], '보내는 내용을 모두 보인다');
  assert.equal(h.face.handle('today-fix', { key: 'biz', id: 'collect-on', step: 'cancel' }), true);
  await settle(4);
  assert.equal(pickOf(h, 'biz').fix.consent, null, '닫으면 접힌다');
  assert.equal(h.face.handle('today-fix', { key: 'biz', id: 'collect-on' }), true);
  await settle(4);
  assert.ok(!h.calls.some(c => c.startsWith('collect.on')), '펼치고 닫고 다시 펼치는 동안에는 켜기를 보내지 않는다(GPT 화면 검수 GH3)');
  // 가짜 수집 상태는 켜기 요청을 받았을 때만 켜진다. 시험이 미리 켜 두면 요청이 언제 나갔는지 가리지 못한다
  h.box.act = action => { if (action === 'on') h.box.collect = collectSnap({ on: true }); return { ok: true }; };
  assert.equal(h.face.handle('today-fix', { key: 'biz', id: 'collect-on', step: 'confirm' }), true);
  const done = await until(() => { const f = pickOf(h, 'biz')?.fix; return f?.note ? f : null; }, '켠 결과가 오지 않았습니다');
  assert.deepEqual([done.note, done.fail, done.label], [COLLECT_TEXT.turnedOnToday, false, ''], '켠 뒤에는 단추 없이 무엇을 켰는지 말하는 결과 한 줄만 남는다');
  assert.equal(h.calls.filter(c => c === `collect.on:${ACCOUNT}`).length, 1);
  assert.equal(pickOf(h, 'biz').word, '조사 전', '수집이 켜지면 처음 설정은 다음 것으로 넘어간다');
});

test('컨트롤러: 켜기가 계정이 바뀌어 거절되면 그 까닭과 「모은 자료 보기」가 남고, 엉뚱한 단추 누름은 받지 않는다', async t => {
  const h = await enter(t, { collect: collectSnap({ on: false }), act: () => ({ ok: false, code: 'AUTH_CHANGED' }) });
  await swept(h);
  await until(() => pickOf(h, 'biz')?.fix, '켜기 단추가 서지 않았습니다');
  assert.equal(h.face.handle('today-fix', { key: 'biz', id: 'reread' }), false, '세우지 않은 단추는 받지 않는다');
  assert.equal(h.face.handle('today-fix', { key: 'todo', id: 'copy' }), false);
  assert.equal(h.face.handle('today-fix', { key: 'biz', id: 'collect-on' }), true);
  await settle(4);
  assert.equal(h.face.handle('today-fix', { key: 'biz', id: 'collect-on', step: 'confirm' }), true);
  const f = await until(() => { const x = pickOf(h, 'biz')?.fix; return x?.note ? x : null; }, '실패 결과가 오지 않았습니다');
  assert.deepEqual([f.note, f.fail, f.failOpen, f.failLabel], [COLLECT_TEXT.accountChanged, true, { kind: 'collect' }, '모은 자료 보기']);
  // 실패해도 켜기 단추는 다시 누를 수 있다
  assert.equal(f.label, '켜기');
});

test('컨트롤러: 수집 다리가 없는 판에서는 수집의 처음 설정도 켜기 단추도 서지 않는다(7절)', async t => {
  const h = await enter(t, {});
  await swept(h);
  const p = await until(() => pickOf(h, 'biz'), '사업 카드가 서지 않았습니다');
  assert.deepEqual([p.word, p.fix], ['조사 전', null]);
  assert.equal(h.face.handle('today-fix', { key: 'biz', id: 'collect-on' }), false);
  assert.ok(!h.calls.some(c => c.startsWith('collect.')));
  // 수집 판은 읽히는데 켜는 다리가 없는 판도 같다(켤 수 없는 「꺼짐」을 처음 설정으로 세우지 않는다)
  const half = await enter(t, { collect: collectSnap({ on: false }), noAct: true });
  await swept(half);
  const q = await until(() => pickOf(half, 'biz'), '사업 카드가 서지 않았습니다');
  assert.deepEqual([q.word, q.fix], ['조사 전', null]);
});

test('컨트롤러: 정본이 비어 있으면 사업 카드는 「정본 채우기」이고 누르면 내 AI 세팅을 연다. 채운 칸이 있으면 서지 않는다', async t => {
  const h = await enter(t, { collect: collectSnap({ on: false }), canon: { ok: true, canon: {}, readiness: { percent: 0 }, bizplanAvailable: false } });
  await swept(h);
  const p = await until(() => { const x = pickOf(h, 'biz'); return x?.word === '정본 비어 있음' ? x : null; }, '정본 비어 있음이 서지 않았습니다: ' + JSON.stringify(pickOf(h, 'biz')));
  assert.deepEqual([p.title, p.label, p.open, p.fix], ['사업계획서 정본 채우기', '정본 채우기', { kind: 'nav', target: 'design' }, null]);
  assert.equal(h.room().prog, 'oneclick');
  assert.equal(h.face.handle('today-run', p.open), true);
  await settle(8);
  const r = h.room();
  assert.deepEqual([r.prog, r.place?.place, r.design?.open], ['design-canon', 'setup', true], '내 AI 세팅의 정본 방이 열린다');
  assert.equal(r.design?.focus, undefined, '모은 자료로 옮겨 달라는 표는 싣지 않는다');
  const filled = await enter(t, { collect: collectSnap({ on: false }), canon: { ok: true, canon: { oneLiner: '도자기 구독' }, readiness: { percent: 20 }, bizplanAvailable: false } });
  await swept(filled);
  assert.equal((await until(() => pickOf(filled, 'biz'), '사업 카드가 서지 않았습니다')).word, '자료 모으기 꺼짐');
});

test('컨트롤러: 보낼 답장 초안이 있으면 일감 카드에 「초안 복사」가 서고, 누르면 그 초안을 복사해 결과 한 줄을 남긴다', async t => {
  const h = await enter(t, { tasks: [draftTask()] });
  await swept(h);
  const p = await until(() => pickOf(h, 'todo'), '일감 카드가 서지 않았습니다: ' + JSON.stringify(h.room()?.today?.picks));
  assert.deepEqual([p.fix?.id, p.fix?.label], ['copy', '초안 복사']);
  assert.equal(h.face.handle('today-fix', { key: 'todo', id: 'copy' }), true);
  const f = await until(() => { const x = pickOf(h, 'todo')?.fix; return x?.note ? x : null; }, '복사 결과가 오지 않았습니다');
  assert.deepEqual(h.view.copied, ['견적을 보내 드립니다.']);
  assert.deepEqual([f.note, f.fail], ['복사했습니다. 메일에 붙여 넣어 보내 주세요.', false]);
  // 복사하지 못하면 까닭 한 줄과 일감을 여는 단추가 남는다
  h.view.copyOk = false;
  assert.equal(h.face.handle('today-fix', { key: 'todo', id: 'copy' }), true);
  const g = await until(() => { const x = pickOf(h, 'todo')?.fix; return x?.fail ? x : null; }, '실패 결과가 오지 않았습니다');
  assert.equal(g.note, '복사하지 못했습니다. 일감에서 초안을 열어 복사해 주세요.');
  assert.deepEqual(g.failOpen, p.open, '실패하면 그 카드가 여는 곳을 연다');
  // 새 오늘 회차를 시작하면 지난 결과는 지운다
  await swept(h);
  assert.equal(pickOf(h, 'todo')?.fix?.note ?? '', '');
});
