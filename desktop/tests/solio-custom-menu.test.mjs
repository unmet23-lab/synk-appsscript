// 솔리오 셋째 축 「커스텀」(2026-12-07, 3축: 점검실 | 사무실 | 커스텀)의 순수 모델, 컨트롤러 흐름, 화면, 저장 · 복원 · 계정 전환 격리.
// 2026-12-13 메뉴 정리 1단계부터 커스텀 목록은 화면에 서지 않는다(12-15부터 자리는 오늘, 내 가게, 더 보기 셋이다). 옛 길은 오늘로 오고, 두 기록(이 PC, 회원 설정)은 그대로 남는다.
// 목록이 다시 서는 판에서는 그 앞의 축과 저장 흐름 시험(git 기록)을 되살린다. 순수 모델과 목록 화면(view) 시험은 그대로 돈다.
// 컨트롤러는 기록용 가짜 화면으로, 화면은 시험용 작은 DOM(fixtures/mini-dom.mjs)으로 돌린다. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import {
  CUSTOM_MENU_CATALOG, CUSTOM_MENU_MAX, CUSTOM_MENU_GROUPS, CUSTOM_MENU_KEYS, CUSTOM_MENU_TEXT, CUSTOM_MENU_ERROR, normalizeCustomMenu, toggleCustomMenuItem, moveCustomMenuItem,
  reorderCustomMenuItem, removeCustomMenuItem, clearCustomMenu, customMenuPicker, buildCustomMenuScene, customSubnavOf, customMenuLead, customMenuFanDesc, customMenuAvailable,
} from '../renderer/solio-custom-menu.mjs';
import { createOrbFaceController, SOLIO_CUSTOM_MENU_KEY } from '../renderer/orb-face.mjs';
import { officeState } from '../renderer/office-model.mjs';
import { buildCommandPalette } from '../renderer/solio-oneclick-hub.mjs';

const require = createRequire(import.meta.url);
const BANNED = /[·—]|Claude\s*Code|해요|드려요/;
const ACCOUNT = '30000000-0000-4000-8000-000000000003';
const OTHER = '30000000-0000-4000-8000-000000000004';
const tick = () => new Promise(resolve => setImmediate(resolve));
const pause = () => new Promise(resolve => setTimeout(resolve, 2));
async function settle(n = 12) { for (let i = 0; i < n; i++) { await tick(); if (i % 3 === 2) await pause(); } }
const ALL_CAN = { pc: true, backup: true, workflows: true, office: true, health: true, visits: true, rsi: true, officeTasking: true, idea: true, motif: true, export: true, books: true, community: true, account: true };

/* ── 1. 순수 모델 ── */
test('model: 36 keys in six groups with the fixed names, the same list as the prefs store and the preload bridge (2026-12-08 디자인실 6방 · SYNK Calm · 솔리오 치프 · 가게 숏폼 제작)', () => {
  assert.equal(CUSTOM_MENU_CATALOG.length, 36);
  assert.equal(CUSTOM_MENU_MAX, 36);
  assert.ok(CUSTOM_MENU_CATALOG.length <= CUSTOM_MENU_MAX, '총 36개 <= CUSTOM_MENU_MAX(36)');
  assert.equal(new Set(CUSTOM_MENU_KEYS).size, CUSTOM_MENU_KEYS.length, '키 중복 0건');
  // 기존 34개 키는 이름 · 차례 그대로 남고, 솔리오 치프(chief) 하나만 사무실 묶음 끝에 더해진다(12-08)
  const before34 = ['oneclick', 'pc', 'backup', 'subs', 'workflows', 'office-oneclick', 'todo', 'office', 'bizplan', 'health', 'visits', 'rsi', 'design-studio', 'design-canon', 'design-brand', 'design-refs', 'design-pack', 'design-mcp', 'contests', 'competitors', 'market-demand', 'idea', 'branding', 'homepage', 'auto-reply', 'harness-clean', 'oss', 'motif', 'export', 'books', 'community', 'calm', 'settings', 'account'];
  assert.deepEqual(CUSTOM_MENU_KEYS.filter(k => k !== 'chief' && k !== 'shortform'), before34, '기존 34개 키와 차례 100% 보존');
  // 가게 숏폼 제작(12-08): 기존 35개(치프 포함) 키 · 차례는 그대로 두고 사무실 묶음의 치프 뒤에 하나만 더한다
  assert.deepEqual(CUSTOM_MENU_KEYS.filter(k => k !== 'shortform'), [...before34.slice(0, 12), 'chief', ...before34.slice(12)], '기존 35개 키와 차례 100% 보존');
  assert.deepEqual(CUSTOM_MENU_GROUPS.map(g => [g.key, g.label]), [['checkup', '점검실'], ['office', '사무실'], ['design', '디자인실'], ['tools', '실무 도구'], ['rest', '휴식'], ['app', '앱과 계정']]);
  assert.deepEqual([...CUSTOM_MENU_KEYS], ['oneclick', 'pc', 'backup', 'subs', 'workflows', 'office-oneclick', 'todo', 'office', 'bizplan', 'health', 'visits', 'rsi', 'chief', 'shortform', 'design-studio', 'design-canon', 'design-brand', 'design-refs', 'design-pack', 'design-mcp', 'contests', 'competitors', 'market-demand', 'idea', 'branding', 'homepage', 'auto-reply', 'harness-clean', 'oss', 'motif', 'export', 'books', 'community', 'calm', 'settings', 'account']);
  const { CUSTOM_MENU_KEYS: stored } = require('../src/solio-user-prefs.cjs');
  assert.deepEqual([...stored], [...CUSTOM_MENU_KEYS], '본체 저장의 허용 목록과 같다');
  const preload = fs.readFileSync(new URL('../src/preload.cjs', import.meta.url), 'utf8');
  const listed = JSON.parse(preload.match(/const SOLIO_CUSTOM_MENU_KEYS=(\[[^\]]*\])/)[1].replace(/'/g, '"'));
  assert.deepEqual(listed, [...CUSTOM_MENU_KEYS], 'preload의 허용 목록과 같다');
  // 디자인실 다섯 방(설계 3.1절 확정 문구, 모두 need member)
  const design = CUSTOM_MENU_CATALOG.filter(c => c.group === 'design');
  assert.deepEqual(design.map(c => [c.key, c.label, c.desc, c.need, c.run]), [
    ['design-studio', '디자인 스튜디오', '사업계획서 정본으로 랜딩, 웹 앱, 모바일과 슬라이드 시안을 만듭니다.', 'member', { kind: 'room', key: 'design-studio' }],
    ['design-canon', '사업계획서 정본', '전 기능이 참고하는 사업 본질과 브랜드 취향을 정리합니다.', 'member', { kind: 'room', key: 'design-canon' }],
    ['design-brand', '브랜드 키트', '정본을 바탕으로 브랜드 색, 글꼴과 말투를 확정합니다.', 'member', { kind: 'room', key: 'design-brand' }],
    ['design-refs', '참고 디자인', '사업 결에 맞는 참고 사이트와 최신 트렌드를 고릅니다.', 'member', { kind: 'room', key: 'design-refs' }],
    ['design-pack', '브랜드 팩', '원클릭 촬영 프리셋, 첫 3초 훅, 전속 보증서, 시그니처 사운드와 QR 앰배서더를 한곳에서 만듭니다.', 'member', { kind: 'room', key: 'design-pack' }],
    ['design-mcp', '외부 도구 연결', '외부 코딩 도구에서 솔리오 디자인실을 바로 불러 씁니다.', 'member', { kind: 'room', key: 'design-mcp' }],
  ]);
  const byKey = Object.fromEntries(CUSTOM_MENU_CATALOG.map(c => [c.key, c]));
  assert.deepEqual([byKey.pc.label, byKey.pc.run, byKey.pc.need], ['내 PC 진단', { kind: 'aside', key: 'pc' }, 'pc']);
  assert.deepEqual([byKey.contests.label, byKey.contests.run, byKey.contests.need], ['공모전 조사관', { kind: 'office-feature', feature: 'contests' }, 'officeTasking']);
  assert.deepEqual([byKey.idea.run, byKey.community.run, byKey.books.run, byKey.account.run], [{ kind: 'office-idea' }, { kind: 'nav', target: 'community' }, { kind: 'room', key: 'books' }, { kind: 'aside', key: 'account' }]);
  assert.equal(byKey.settings.desc, '화면 테마, 보고 스타일, 업데이트와 앱 환경을 설정합니다.');
  // SYNK Calm(12-08): 「휴식」 묶음의 하나뿐인 항목이다. 본체가 Calm 창 다리를 줄 때(can.calm)만 고를 수 있다
  assert.deepEqual([byKey.calm.group, byKey.calm.label, byKey.calm.desc, byKey.calm.run, byKey.calm.need], ['rest', 'SYNK Calm', '숨 곡선으로 들숨과 날숨을 안내하고 소리를 섞어 들려줍니다.', { kind: 'calm' }, 'calm']);
  // 입구 문구는 효과를 단정하지 않고, 증상 이름으로 찾게 하지 않는다(2026-12-18, Calm 앱 소개서 「약속하지 않는 것」)
  assert.doesNotMatch(byKey.calm.desc, /식히|식혀|식힙|가라앉|되돌|효과|개선|입증|유도|촉진|치료|진단|과학적 근거/);
  assert.deepEqual(byKey.calm.keywords.filter(k => ['두통', '피로'].includes(k)), []);
  assert.deepEqual([customMenuAvailable('calm', {}), customMenuAvailable('calm', { calm: true })], [false, true]);
  // 솔리오 치프(12-08): 사무실 묶음의 방 하나. Calm처럼 본체가 치프 다리를 줄 때(can.chief)만 고를 수 있고 창은 orb-face.mjs가 연다(카본 검수 CB6)
  assert.deepEqual({ ...byKey.chief, run: { ...byKey.chief.run }, keywords: [...byKey.chief.keywords] }, { key: 'chief', group: 'office', label: '솔리오 치프', desc: '목표 한 줄로 부서 실무 기능을 조합해 실행하고 결과를 한 장으로 정리합니다.', run: { kind: 'room', key: 'chief' }, need: 'chief', keywords: ['치프', 'chief', '목표', '요약', '실행'] });
  assert.deepEqual([customMenuAvailable('chief', {}), customMenuAvailable('chief', { chief: true })], [false, true]);
  // 가게 숏폼 제작(12-08): 숏폼 다리가 있을 때(can.shortform)만 고를 수 있고 창은 orb-face.mjs가 연다
  assert.deepEqual({ ...byKey.shortform, run: { ...byKey.shortform.run }, keywords: [...byKey.shortform.keywords] }, { key: 'shortform', group: 'office', label: '가게 숏폼 제작', desc: '가게 마스코트와 매장 사진으로 15초 세로 홍보 영상을 만들고 글자를 바로 고칩니다.', run: { kind: 'room', key: 'shortform' }, need: 'shortform', keywords: ['숏폼', '영상', '마스코트', '가게', '홍보', 'shortform'] });
  assert.deepEqual([customMenuAvailable('shortform', {}), customMenuAvailable('shortform', { shortform: true })], [false, true]);
  for (const c of CUSTOM_MENU_CATALOG) assert.ok(!BANNED.test(c.label + c.desc), c.key);
  for (const s of Object.values(CUSTOM_MENU_TEXT)) assert.ok(!BANNED.test(s), s);
  assert.deepEqual([CUSTOM_MENU_TEXT.tab, CUSTOM_MENU_TEXT.subnavLabel, CUSTOM_MENU_TEXT.subnavFirst, CUSTOM_MENU_TEXT.title], ['커스텀', '커스텀의 방', '커스텀 목록', '커스텀 목록']);
  assert.deepEqual([CUSTOM_MENU_TEXT.edit, CUSTOM_MENU_TEXT.done, CUSTOM_MENU_TEXT.clear, CUSTOM_MENU_TEXT.dept, CUSTOM_MENU_TEXT.chosen, CUSTOM_MENU_TEXT.pick], ['목록 편집', '편집 완료', '모두 해제', '대상 부서', '선택한 항목', '항목 고르기']);
  assert.deepEqual([CUSTOM_MENU_TEXT.emptyHint, CUSTOM_MENU_TEXT.search, CUSTOM_MENU_TEXT.noMatch], ['아래에서 원하는 항목을 눌러 추가합니다.', '항목 이름으로 찾기', '일치하는 항목이 없습니다.']);
  assert.deepEqual([CUSTOM_MENU_TEXT.up, CUSTOM_MENU_TEXT.down, CUSTOM_MENU_TEXT.remove, CUSTOM_MENU_TEXT.selected, CUSTOM_MENU_TEXT.add, CUSTOM_MENU_TEXT.all, CUSTOM_MENU_TEXT.kbd], ['위로 이동', '아래로 이동', '목록에서 빼기', '선택됨', '추가', '모든 도구 찾기', 'Ctrl K']);
  assert.equal(CUSTOM_MENU_ERROR, '설정을 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
  assert.deepEqual([customMenuLead(3), customMenuLead(0), customMenuFanDesc(2), customMenuFanDesc(0)], ['원하는 항목 3개만 모아 바로 엽니다.', '자주 쓰는 방과 도구만 골라 한 줄로 모아 둡니다.', '선택한 항목 2개', '']);
});

/* 본체 저장(desktop/src/solio-user-prefs.cjs)과 preload(desktop/src/preload.cjs)의 허용 목록도 화면 목록과 같아야 회원 설정에 저장된다.
   디자인실 다섯 열쇠는 본체 담당(desktop/src) 회차가 두 목록에 더한다. 그 전까지는 이 시험을 할 일(todo)로 세워 두고 실패를 숨기지 않는다 */
const backendKeys = () => {
  const { CUSTOM_MENU_KEYS: stored } = require('../src/solio-user-prefs.cjs');
  const preload = fs.readFileSync(new URL('../src/preload.cjs', import.meta.url), 'utf8');
  const listed = JSON.parse(preload.match(/const SOLIO_CUSTOM_MENU_KEYS=(\[[^\]]*\])/)[1].replace(/'/g, '"'));
  return { stored: [...stored], listed };
};
const backendSynced = (() => { try { const { stored, listed } = backendKeys(); return JSON.stringify(stored) === JSON.stringify([...CUSTOM_MENU_KEYS]) && JSON.stringify(listed) === JSON.stringify([...CUSTOM_MENU_KEYS]); } catch { return false; } })();
test('model: the same list as the prefs store and the preload bridge', backendSynced ? {} : { todo: 'desktop/src/solio-user-prefs.cjs CUSTOM_MENU_KEYS와 desktop/src/preload.cjs SOLIO_CUSTOM_MENU_KEYS에 디자인실 다섯 열쇠를 더해야 한다(본체 담당)' }, () => {
  const { stored, listed } = backendKeys();
  assert.deepEqual(stored, [...CUSTOM_MENU_KEYS], '본체 저장의 허용 목록과 같다');
  assert.deepEqual(listed, [...CUSTOM_MENU_KEYS], 'preload의 허용 목록과 같다');
});

test('model: normalize, toggle, move, reorder, remove and clear are pure and never drop keys hidden right now', () => {
  assert.equal(normalizeCustomMenu(null), null, 'null: never saved');
  assert.equal(normalizeCustomMenu('todo'), null);
  assert.deepEqual(normalizeCustomMenu(['todo', 'nope', 3, 'todo', 'pc']), ['todo', 'pc']);
  const list = ['todo', 'backup', 'pc', 'books'];
  const frozen = Object.freeze([...list]);
  assert.deepEqual(toggleCustomMenuItem(frozen, 'oss'), [...list, 'oss']);
  assert.deepEqual(toggleCustomMenuItem(frozen, 'pc'), ['todo', 'backup', 'books']);
  assert.deepEqual(toggleCustomMenuItem(frozen, 'nope'), list, '모르는 열쇠는 그대로');
  // backup과 books가 지금 보이지 않는다(다른 PC, 아직 읽는 중). 보이는 todo · pc만 차례를 바꾸고 숨은 열쇠는 제자리다
  const visible = new Set(['todo', 'pc']);
  assert.deepEqual(moveCustomMenuItem(frozen, 'pc', -1, visible), ['pc', 'backup', 'todo', 'books']);
  assert.deepEqual(moveCustomMenuItem(frozen, 'todo', -1, visible), list, '맨 위에서 위로는 그대로');
  assert.deepEqual(moveCustomMenuItem(frozen, 'pc', 1, visible), list, '맨 아래에서 아래로는 그대로');
  assert.deepEqual(reorderCustomMenuItem(frozen, 'pc', 0, visible), ['pc', 'backup', 'todo', 'books']);
  assert.deepEqual(reorderCustomMenuItem(frozen, 'books', 0, visible), list, '보이지 않는 열쇠는 옮기지 않는다');
  assert.deepEqual(reorderCustomMenuItem(['a1', 'todo', 'pc', 'oss'].filter(k => CUSTOM_MENU_KEYS.includes(k)), 'oss', 0), ['oss', 'todo', 'pc']);
  assert.deepEqual(removeCustomMenuItem(frozen, 'pc'), ['todo', 'backup', 'books']);
  assert.deepEqual(clearCustomMenu(), [], '모두 해제는 분명히 고른 일이라 빈 배열이다');
  assert.deepEqual(frozen, list, '원본을 바꾸지 않는다');
});

test('model: the scene shows only openable keys with live lines from the cockpits, and the picker filters by name', () => {
  const cockpit = { phase: 'done', warns: 1, stage: '점검 완료', rows: [{ key: 'pc', tone: 'warn', word: '확인 필요', line: '시작 앱 2개를 확인합니다', value: '128', unit: 'GB 여유' }, { key: 'backup', tone: 'ok', word: '지키는 중', line: '폴더 3개', value: '3', unit: '개 폴더' }, { key: 'ai', tone: 'ok', word: '양호', line: '구독 2개', value: '72', unit: '%' }, { key: 'runtime', tone: 'idle', word: '점검 전', line: '' }] };
  const officeCockpit = { phase: 'idle', warns: 0, rows: [{ key: 'todo', tone: 'warn', word: '할 일', line: '견적 답장 1건', value: '2', unit: '건' }, { key: 'sns', tone: 'ok', word: '양호', line: '계정 2개' }, { key: 'site', tone: 'idle', word: '확인 전', line: '' }, { key: 'rsi', tone: 'run', word: '재는 중', line: '시스템을 재는 중' }] };
  const keys = ['oneclick', 'pc', 'backup', 'subs', 'workflows', 'office-oneclick', 'todo', 'office', 'bizplan', 'health', 'visits', 'rsi', 'contests', 'idea', 'motif', 'settings', 'account'];
  const can = { ...ALL_CAN, account: false };
  const sc = buildCustomMenuScene({ keys, can, cockpit, officeCockpit, oneclick: { departments: [{ id: 'd1', name: '개발부' }, { id: 'd2', name: '기획부' }], activeDeptId: 'd2', officeOn: true },
    officeOn: { key: 'office', alert: true }, bizplan: { ok: true, busy: true } });
  assert.deepEqual(sc.items.map(i => i.key), keys.filter(k => k !== 'account'), '열 수 없는 내 계정은 화면에서만 빠진다');
  assert.deepEqual(sc.saved, keys, '저장 원본은 그대로다');
  assert.equal(sc.hidden, 1);
  const at = k => sc.items.find(i => i.key === k);
  assert.deepEqual([at('oneclick').tone, at('oneclick').word, at('oneclick').line], ['warn', '확인 필요', '확인이 필요한 영역 1곳']);
  assert.deepEqual([at('pc').tone, at('pc').line, at('pc').value, at('pc').unit, at('pc').alert], ['warn', '시작 앱 2개를 확인합니다', '128', 'GB 여유', true]);
  assert.deepEqual([at('subs').word, at('subs').value], ['양호', '72'], '구독과 정산은 콕핏 03(ai)이다');
  assert.equal(at('workflows').line, 'AI 도구 연결 상태, 협업 지도와 예약 작업을 관리합니다.', '빈 줄이면 설명으로 채운다');
  assert.deepEqual([at('office-oneclick').tone, at('office-oneclick').word], ['idle', '']);
  assert.deepEqual([at('todo').value, at('todo').word], ['2', '할 일']);
  assert.deepEqual([at('office').word, at('office').value, at('office').unit], ['새 소식', '2', '개 부서']);
  assert.deepEqual([at('bizplan').tone, at('bizplan').word], ['run', '심사하는 중']);
  assert.deepEqual([at('health').word, at('rsi').tone], ['양호', 'run']);
  assert.deepEqual(at('contests').run, { kind: 'office-feature', feature: 'contests', deptId: 'd2' }, '부서 기능은 고른 부서로 연다');
  assert.deepEqual(at('idea').run, { kind: 'office-idea', deptId: 'd2' });
  assert.deepEqual([at('motif').tone, at('motif').word, at('settings').line], ['idle', '', '화면 테마, 보고 스타일, 업데이트와 앱 환경을 설정합니다.']);
  assert.deepEqual(sc.items.slice(0, 3).map(i => i.no), ['01', '02', '03']);
  assert.deepEqual(sc.departments.map(d => d.id), ['d1', 'd2'], '부서 기능이 있고 부서가 둘 이상이면 대상 부서를 고른다');
  assert.equal(sc.lead, '원하는 항목 16개만 모아 바로 엽니다.');
  assert.equal(sc.edit, false);
  for (const i of sc.items) assert.ok(!BANNED.test(i.label + i.line + i.word), i.key);
  // 부서가 없으면 부서 기능은 「부서 필요」
  const noDept = buildCustomMenuScene({ keys: ['contests', 'todo'], can: { officeTasking: true } });
  assert.deepEqual([noDept.items[0].tone, noDept.items[0].word, noDept.items[0].line, noDept.departments], ['warn', '부서 필요', '부서를 먼저 만듭니다', []]);
  // 하위 탭: 첫 칸은 커스텀 목록, 고른 차례 그대로
  assert.deepEqual(customSubnavOf(noDept, 'todo'), { axis: 'custom', items: [{ key: 'custom', label: '커스텀 목록', alert: false }, { key: 'contests', label: '공모전 조사관', alert: true }, { key: 'todo', label: '일감 확인', alert: false }], on: 'todo' });
  // 고른 것이 없으면 고르기가 늘 열려 있고 하위 탭 줄은 없다
  const empty = buildCustomMenuScene({ keys: null, can: ALL_CAN });
  assert.deepEqual([empty.count, empty.empty, empty.edit, empty.editing, empty.lead], [0, true, true, false, '자주 쓰는 방과 도구만 골라 한 줄로 모아 둡니다.']);
  assert.equal(customSubnavOf(empty, 'custom'), null);
  // 고르기: 열 수 있는 것만, 그룹별, 찾기 낱말로
  const pick = customMenuPicker(['pc'], { pc: true });
  assert.deepEqual(pick.groups.map(g => [g.label, g.items.map(i => [i.key, i.selected])]), [['점검실', [['oneclick', false], ['pc', true], ['subs', false]]], ['사무실', [['office-oneclick', false], ['todo', false], ['bizplan', false]]], ['디자인실', [['design-studio', false], ['design-canon', false], ['design-brand', false], ['design-refs', false], ['design-pack', false], ['design-mcp', false]]], ['앱과 계정', [['settings', false]]]]);
  assert.deepEqual(customMenuPicker([], { chief: true }).groups.find(g => g.label === '사무실').items.map(i => i.key), ['office-oneclick', 'todo', 'bizplan', 'chief'], '치프 다리가 있을 때만 고르기에 선다');
  assert.deepEqual(customMenuPicker([], ALL_CAN, '공모').groups.flatMap(g => g.items.map(i => i.key)), ['contests']);
  assert.deepEqual(customMenuPicker([], ALL_CAN, '없는낱말zz').empty, true);
  assert.deepEqual(customMenuPicker([], { ...ALL_CAN, calm: true }, '명상').groups.map(g => [g.label, g.items.map(i => i.key)]), [['휴식', ['calm']]]);
  assert.equal(customMenuPicker([], ALL_CAN, '명상').empty, true, 'Calm 창 다리가 없는 PC에서는 고르기 목록에 서지 않는다');
  assert.equal(customMenuAvailable('account', {}), false);
  assert.equal(customMenuAvailable('settings', {}), true);
});

/* ── 2. 컨트롤러 ── */
function fakeView() {
  const view = {
    root: { dataset: {} }, scenes: [], log: [],
    render(scene) { view.scenes.push(scene); },
    intro: () => Promise.resolve(), hurryIntro() {}, move: () => Promise.resolve(), dive: () => Promise.resolve(), arrive: () => Promise.resolve(),
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => false, emitState() {}, dispose() {},
    openPalette() { view.log.push('palette'); return true; },
    toggleTheme() { view.log.push('theme'); return true; },
    openCommunity() { view.log.push('community'); view.cmOpen = true; return true; },
    closeCommunity() { const was = !!view.cmOpen; view.cmOpen = false; return was; },
    communityOpen: () => !!view.cmOpen,
    openMotif() { view.log.push('motif'); return true; }, closeMotif() {},
    openChief() { view.log.push('chief'); return true; }, closeChief() { view.log.push('chief-close'); },
    openBooks() { view.log.push('books'); return true; }, closeBooks() {},
    openExport() { view.log.push('export'); return true; }, closeExport() {}, closeFeedback() {},
    last: () => view.scenes.at(-1),
  };
  return view;
}
function memoryStorage(seed = {}) { const m = new Map(Object.entries(seed)); return { map: m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }
/* 회원 설정 다리(window.synkDesktop.solioPrefs)의 가짜. update는 답을 손으로 풀 수 있다 */
function prefsBridge(initial = {}) {
  let prefs = { reportStyle: 'brief', permissionMode: 'confirm', tutorialCompletedAt: 1, featureTutorialsSeen: ['office', 'contests', 'workflows', 'export'], customMenu: null, updatedAt: 5, ...initial };
  let clock = 10, hold = false;
  const calls = [], listeners = new Set(), waiting = [];
  const answer = (patch, mode) => {
    if (mode === 'fail') return { ok: false, code: 'STORAGE' };
    prefs = { ...prefs, ...patch, updatedAt: ++clock };
    for (const fn of listeners) fn();
    return { ok: true, preferences: structuredClone(prefs) };
  };
  const b = {
    calls, mode: 'ok',
    set(next) { prefs = { ...prefs, ...next }; },
    emit() { for (const fn of listeners) fn(); },
    hold(on) { hold = on; },
    release(mode = 'ok') { const w = waiting.shift(); w.resolve(answer(w.patch, mode)); },
    pending: () => waiting.length,
    api: {
      snapshot: async () => ({ ok: true, preferences: structuredClone(prefs) }),
      update: patch => { calls.push(structuredClone(patch)); if (hold) return new Promise(resolve => waiting.push({ patch, resolve })); return Promise.resolve(answer(patch, b.mode)); },
      completeTutorial: async () => ({ ok: true, preferences: structuredClone(prefs) }),
      markFeatureSeen: async () => ({ ok: true, preferences: structuredClone(prefs) }),
      resetTutorials: async () => ({ ok: true, preferences: structuredClone(prefs) }),
      onChanged: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    },
  };
  return b;
}
const board = (departments = [{ id: 'ddev', name: '개발부', folder: 'C:\\qa\\dev' }, { id: 'dplan', name: '기획부', folder: 'C:\\qa\\plan' }]) => ({
  ok: true, available: true, state: officeState(), departments, assignments: {}, settings: { view: 'tilted', manualCap: null },
  roots: { claude: [], codex: [], added: [] }, pc: { cores: 8, totalMemGb: 16, freeMemGb: 8, cpuPercent: 10 }, hooks: { on: false, available: false }, readAt: Date.now(), tasking: { tasks: [] },
});
const officeApi = () => ({ snapshot: async () => board(), watch: async () => ({ ok: true }), seen: async () => ({ ok: true }), onChanged: () => () => {} });
function harness(t, options = {}, storage = memoryStorage()) {
  const view = fakeView();
  const opts = {
    initialState: { status: 'restoring' },
    onSignIn() {}, onSignUp() {}, onCancelSignIn() {}, onRetry() {}, onSwitchAccount() {}, onEnterDefault() {}, onSelectWorkspace() {}, onRetryWorkspace() {},
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onInvite() {}, onCancelInvite() {}, onOpenSpace: dest => ({ ok: true, destination: dest }), onOpenLegacy() {}, onSignOut() {},
    ...options,
  };
  const env = { storage, setTimeout: fn => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} };
  const face = createOrbFaceController({ view, options: opts, env });
  t.after(() => face.dispose());
  return { face, view, storage, room: () => view.last().room };
}
async function enter(t, options = {}, storage, account = ACCOUNT) {
  const h = harness(t, options, storage);
  await settle();
  h.face.setState({ status: 'signed-in', accountKey: account, generation: 1 });
  await settle(24);
  return h;
}
const rich = (prefs, extra = {}) => ({
  office: { ...officeApi(), ideaSnapshot: async () => ({ ok: true, phase: 'idle', active: false }), ideaStart: async () => ({ ok: true }), ideaCancel: async () => ({ ok: true }), ideaResume: async () => ({ ok: true }) },
  solioPrefs: prefs.api,
  solioMotif: { snapshot: async () => ({ ok: true }) },
  solioBooks: { snapshot: async () => ({ ok: true }) },
  rooms: { pcProfile: { snapshot: async () => ({ ok: true, profile: null }), again: async () => ({ ok: true, profile: null }), seen: async () => ({ ok: true }), openStorage: async () => ({ ok: true }) } },
  ...extra,
});
const act = (h, payload) => h.face.handle('custom-menu', payload);
/* Ctrl K 찾기 목록: 화면(orb-face-view.mjs)이 회원 장면으로 만드는 것과 같은 입력으로 짓는다 */
const palette = (h, query) => { const r = h.room(); return buildCommandPalette({ query, checkupSubnav: r.checkupSubnav, officeSubnav: r.officeSubnav, place: r.place, calmOn: r.calmOn, subsOn: r.subsOn }).items; };

test('controller: in stage 1 the 커스텀 list stands nowhere: no tab, no fan row, every old way in lands on 오늘, and the list buttons answer nothing', async t => {
  const prefs = prefsBridge();
  const h = await enter(t, rich(prefs));
  let r = h.room();
  assert.deepEqual([r.seg, r.prog, r.place], [null, 'oneclick', { place: 'oneclick', room: null }]);
  const ways = [['seg custom', () => h.face.handle('seg', 'custom')], ['room-go custom', () => h.face.handle('room-go', 'custom')], ['nav custom', () => h.face.handle('oneclick-run', { kind: 'nav', target: 'custom' })], ['room custom', () => h.face.handle('oneclick-run', { kind: 'room', key: 'custom' })]];
  for (const [name, go] of ways) {
    h.face.handle('todo-start');
    await settle();
    assert.equal(h.room().todo.open, true, name + ': 처음 안내 위에서 온다');
    assert.equal(go(), true, name);
    await settle();
    r = h.room();
    assert.deepEqual([r.prog, r.todo.open, r.place], ['oneclick', false, { place: 'oneclick', room: null }], name + ': 커스텀 목록 화면은 서지 않고 오늘로 온다');
  }
  h.face.handle('open-switch');
  await settle();
  assert.ok(!h.view.last().fan.rooms.some(x => x.key === 'custom'), '펼침에 커스텀이 없다');
  h.face.handle('close-switch');
  await settle();
  // 목록 화면의 단추(custom-menu)는 아무것도 하지 않는다: 목록을 세우지도, 두 기록을 고치지도 않는다
  for (const p of [{ act: 'open', key: 'custom' }, { act: 'open', key: 'todo' }, { act: 'edit' }, { act: 'toggle', key: 'todo' }, { act: 'clear' }]) assert.equal(act(h, p), false, JSON.stringify(p));
  await settle();
  assert.deepEqual([h.room().prog, prefs.calls, h.storage.getItem(SOLIO_CUSTOM_MENU_KEY + ACCOUNT)], ['oneclick', [], null]);
});

test('controller: every room a member kept in the 커스텀 list is still reachable from the three places, so hiding the list leaves no dead end (메뉴 정리 설계 1절 1항, 한 목록 설계 4절)', async t => {
  const kept = ['todo', 'office', 'contests', 'pc', 'settings', 'motif', 'bizplan'];
  const storage = memoryStorage({ [SOLIO_CUSTOM_MENU_KEY + ACCOUNT]: JSON.stringify(kept) });
  const prefs = prefsBridge({ customMenu: kept, updatedAt: 6 });
  const h = await enter(t, rich(prefs), storage);
  assert.deepEqual(h.room().custom.saved, kept, '저장값은 그대로 읽힌다');
  // 일감 확인: 오늘의 목록이다. 옛 열쇠로 오면 카드 대신 오늘이 선다
  assert.equal(h.face.handle('room-go', 'todo'), true); await settle();
  assert.deepEqual([h.room().prog, h.room().todo.open, h.room().place], ['oneclick', false, { place: 'oneclick', room: null }]);
  // AI 직원: 더 보기의 줄
  assert.equal(h.face.handle('place', 'more'), true); await settle();
  assert.equal(h.face.handle('more', 'office'), true); await settle();
  assert.deepEqual([h.room().prog, h.room().place, h.room().subnav.back], ['office', { place: 'more', room: 'office' }, { key: 'more', label: '사무실' }]);
  // 공모전 조사관: AI 직원 안의 부서 기능
  assert.equal(h.face.handle('oneclick-run', { kind: 'office-feature', feature: 'contests', deptId: 'ddev' }), true); await settle();
  assert.deepEqual([h.room().prog, h.room().office.feature?.kind], ['office', 'contests']);
  // 내 PC 진단: 오늘의 PC 줄과 찾기가 여는 곁방
  assert.equal(h.face.handle('oneclick-run', { kind: 'aside', key: 'pc' }), true); await settle();
  assert.deepEqual([h.view.last().aside, h.room().place.room], ['pc', 'pc']);
  // 설정: 더 보기의 줄
  assert.equal(h.face.handle('place', 'more'), true); await settle();
  assert.equal(h.face.handle('more', 'settings'), true); await settle();
  assert.deepEqual([h.view.last().aside, h.room().place.place], ['settings', 'more']);
  // 내 모티프: 내 가게 판의 「더 손보기」가 여는 창
  assert.equal(h.face.handle('room-go', 'design'), true); await settle();
  assert.ok(h.room().shop.more.rows.some(i => i.key === 'motif'));
  assert.equal(h.face.handle('shop', 'room:motif'), true); await settle();
  assert.ok(h.view.log.includes('motif'));
  // 사업계획서: 내 가게 판의 「AI 심사」
  assert.equal(h.face.handle('room-go', 'design'), true); await settle();
  assert.equal(h.face.handle('shop', 'review'), true); await settle();
  assert.deepEqual([h.room().prog, h.room().place, h.room().subnav.back], ['bizplan', { place: 'setup', room: 'bizplan' }, { key: 'setup', label: '내 가게' }]);
  // 그사이 두 기록은 그대로다
  assert.deepEqual([JSON.parse(storage.getItem(SOLIO_CUSTOM_MENU_KEY + ACCOUNT)), prefs.calls], [kept, []]);
});

test('controller: SYNK Calm opens its own window from 더 보기 and from Ctrl K without moving the place, and a failed open says one line in the switch (2026-12-08)', async t => {
  const prefs = prefsBridge();
  let opened = 0, answer = { ok: true };
  const h = await enter(t, rich(prefs, { onOpenCalm: async () => { opened++; return answer; } }));
  let r = h.room();
  assert.equal(r.calmOn, true);
  assert.deepEqual(r.more.items.find(i => i.key === 'calm'), { key: 'calm', label: 'SYNK Calm', line: '숨 곡선과 섞어 들려주는 소리', count: 0 }, '더 보기에 Calm 줄이 선다');
  assert.equal(h.face.handle('more', 'calm'), false, '더 보기가 서 있지 않으면 그 줄도 없다');
  assert.equal(h.face.handle('place', 'more'), true);
  await settle();
  assert.equal(h.face.handle('more', 'calm'), true);
  await settle();
  r = h.room();
  assert.deepEqual([opened, r.prog, r.place, r.more.open], [1, 'more', { place: 'more', room: null }, true], '따로 뜨는 창이라 더 보기 그대로다');
  // 처음 안내 위에서 Ctrl K로 열어도 안내 그대로다
  h.face.handle('todo-start');
  await settle();
  assert.equal(h.face.handle('oneclick-run', { kind: 'calm' }), true);
  await settle();
  r = h.room();
  assert.deepEqual([opened, r.todo.open, r.place.room], [2, true, 'todo']);
  // 창을 열지 못하면 펼침에 한 줄로 알린다
  answer = { ok: false, code: 'CALM_OPEN_FAILED', message: 'Calm을 열지 못했습니다. 인터넷 연결을 확인한 뒤 다시 열어 주세요.' };
  assert.equal(h.face.handle('oneclick-run', { kind: 'calm' }), true);
  await settle();
  assert.equal(h.view.last().fan?.error, 'Calm을 열지 못했습니다. 인터넷 연결을 확인한 뒤 다시 열어 주세요.');
});

test('controller: a late Calm failure stays quiet when a side room opened, closed or the place moved meanwhile, but speaks over the same side room it was opened from (Fable F3)', async t => {
  const prefs = prefsBridge();
  let answer = null;
  const h = await enter(t, rich(prefs, { onOpenCalm: () => { answer = Promise.withResolvers(); return answer.promise; } }));
  const failed = { ok: false, code: 'CALM_OPEN_FAILED', message: 'Calm을 열지 못했습니다. 인터넷 연결을 확인한 뒤 다시 열어 주세요.' };
  const fromMore = () => { h.face.handle('place', 'more'); return h.face.handle('more', 'calm'); };
  // 인터넷이 끊긴 채 더 보기에서 누르고, 답이 오기 전에 설정을 열면 설정 위에 펼침이 서지 않는다
  assert.equal(fromMore(), true);
  await settle();
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  answer.resolve(failed);
  await settle();
  let last = h.view.last();
  assert.deepEqual([last.aside, last.fan?.error || ''], ['settings', ''], '곁방이 바뀌었으면 말하지 않는다');
  // 설정을 열었다 닫고 돌아와 곁방이 같아 보여도 그 사이 옮겨 다녔으면 말하지 않는다
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  assert.equal(fromMore(), true);
  await settle();
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  answer.resolve(failed);
  await settle();
  last = h.view.last();
  assert.deepEqual([last.aside, last.fan?.error || ''], [null, '']);
  // 설정 위에서 Ctrl K로 열었고 설정이 그대로이면 그 실패는 말한다
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  assert.equal(h.face.handle('oneclick-run', { kind: 'calm' }), true);
  await settle();
  answer.resolve(failed);
  await settle();
  last = h.view.last();
  assert.deepEqual([last.aside, last.fan?.error], ['settings', failed.message]);
});

test('controller: without the Calm bridge a saved Calm key stays in the record, and neither 더 보기 nor Ctrl K opens it', async t => {
  const storage = memoryStorage({ [SOLIO_CUSTOM_MENU_KEY + ACCOUNT]: JSON.stringify(['calm', 'todo']) });
  const prefs = prefsBridge({ customMenu: ['calm', 'todo'], updatedAt: 6 });
  const h = await enter(t, rich(prefs), storage);
  const r = h.room();
  assert.deepEqual([r.calmOn, r.custom.items.map(i => i.key), r.custom.hidden, r.custom.saved], [false, ['todo'], 1, ['calm', 'todo']], '저장한 Calm 열쇠는 기록에 그대로 남는다');
  assert.ok(!r.more.items.some(i => i.key === 'calm'), '더 보기에 Calm 줄이 없다');
  assert.equal(h.face.handle('place', 'more'), true);
  await settle();
  assert.equal(h.face.handle('more', 'calm'), false);
  assert.equal(h.face.handle('oneclick-run', { kind: 'calm' }), false);
});

test('controller: while the 커스텀 list is hidden neither record overwrites the other: this PC record and the prefs value stay as they were, and no edit path saves (아스트라 설계 검토)', async t => {
  const storage = memoryStorage({ [SOLIO_CUSTOM_MENU_KEY + ACCOUNT]: JSON.stringify(['books', 'account']) });
  const prefs = prefsBridge({ customMenu: ['todo', 'pc'], updatedAt: 7 });
  const h = await enter(t, rich(prefs), storage);
  // 회원 설정 판이 와도 이 PC 기록으로 옮기지 않는다
  assert.deepEqual(JSON.parse(storage.getItem(SOLIO_CUSTOM_MENU_KEY + ACCOUNT)), ['books', 'account'], '이 PC 기록은 그대로');
  assert.deepEqual(h.room().custom.saved, ['books', 'account']);
  prefs.set({ customMenu: ['todo'], updatedAt: 9 });
  prefs.emit();
  await settle();
  h.face.handle('settings-toggle');
  h.face.handle('settings-toggle');
  await settle();
  assert.deepEqual(JSON.parse(storage.getItem(SOLIO_CUSTOM_MENU_KEY + ACCOUNT)), ['books', 'account'], '새 회원 설정 판도 옮기지 않는다');
  // 편집 길은 모두 닫혀 있다. 이 PC 기록도 회원 설정도 고치지 않는다
  for (const p of [{ act: 'toggle', key: 'bizplan' }, { act: 'remove', key: 'books' }, { act: 'move', key: 'books', delta: 1 }, { act: 'reorder', key: 'books', to: 1 }, { act: 'clear' }, { act: 'edit' }, { act: 'done' }]) assert.equal(act(h, p), false, JSON.stringify(p));
  await settle();
  assert.deepEqual(prefs.calls, [], '회원 설정에 아무것도 보내지 않는다');
  assert.deepEqual(JSON.parse(storage.getItem(SOLIO_CUSTOM_MENU_KEY + ACCOUNT)), ['books', 'account']);
  assert.deepEqual([h.room().custom.edit, h.room().custom.error, h.room().prog], [false, '', 'oneclick']);
});

test('controller: switching accounts or signing out never shows the previous member list or place, and each account keeps its own record', async t => {
  const storage = memoryStorage({ [SOLIO_CUSTOM_MENU_KEY + ACCOUNT]: JSON.stringify(['todo', 'pc']), [SOLIO_CUSTOM_MENU_KEY + OTHER]: JSON.stringify(['subs']) });
  const prefs = prefsBridge({ customMenu: ['todo', 'pc'], updatedAt: 7 });
  const h = await enter(t, rich(prefs), storage);
  h.face.handle('room-go', 'bizplan');
  h.face.handle('place', 'more');
  await settle();
  assert.deepEqual([h.room().prog, h.room().more.open, h.room().custom.saved], ['more', true, ['todo', 'pc']]);
  // 다른 계정: 회원 설정 다리가 그 계정의 값을 준다(여기서는 null → 이 PC 기록)
  prefs.set({ customMenu: null, updatedAt: 1 });
  h.face.setState({ status: 'signed-in', accountKey: OTHER, generation: 2 });
  await settle(24);
  const r = h.room();
  assert.deepEqual([r.prog, r.seg, r.more.open, r.custom.saved, r.custom.edit, r.custom.error], ['oneclick', null, false, ['subs'], false, ''], '이 계정의 기록이고 앞 계정의 자리는 남지 않는다');
  assert.deepEqual(JSON.parse(storage.getItem(SOLIO_CUSTOM_MENU_KEY + ACCOUNT)), ['todo', 'pc'], '앞 계정의 기록은 그 계정 자리에 그대로');
  // 로그아웃하면 장면에 커스텀이 없다
  h.face.setState({ status: 'signed-out', accountKey: null, generation: 3 });
  await settle(24);
  assert.ok(!h.view.last().room?.custom, '로그아웃 뒤에는 커스텀 장면이 없다');
});

/* ── 3. 화면 ── */
test('view: rows open with a click and move with arrows; edit mode orders, removes, searches and clears with Esc; the save error is an alert', async () => {
  const { createMiniWindow, MiniKeyboardEvent } = await import('./fixtures/mini-dom.mjs');
  const { window, document } = createMiniWindow();
  const { createCustomMenuView } = await import('../renderer/solio-custom-menu-view.mjs');
  const host = document.createElement('section');
  document.body.append(host);
  const sent = [];
  const v = createCustomMenuView(host, p => sent.push(p), document);
  const can = ALL_CAN;
  const scene = (keys, extra = {}) => buildCustomMenuScene({ keys, can, oneclick: { departments: [{ id: 'd1', name: '개발부' }, { id: 'd2', name: '기획부' }], activeDeptId: 'd1', officeOn: true }, ...extra });
  v.render(scene(['todo', 'pc', 'contests']));
  const q = s => host.querySelector(s), qa = s => [...host.querySelectorAll(s)];
  assert.equal(q('.cmenu-title').textContent, '커스텀 목록');
  assert.equal(q('.cmenu-title').getAttribute('tabindex'), '-1');
  assert.equal(q('.cmenu-lead').textContent, '원하는 항목 3개만 모아 바로 엽니다.');
  assert.deepEqual(qa('.cmenu-row').map(b => [b.dataset.key, b.querySelector('.cmenu-no').textContent, b.querySelector('.cmenu-t').textContent, b.querySelector('.cmenu-group').textContent]),
    [['todo', '01', '일감 확인', '사무실'], ['pc', '02', '내 PC 진단', '점검실'], ['contests', '03', '공모전 조사관', '실무 도구']]);
  assert.deepEqual(qa('.cmenu-actions button').map(b => b.textContent), ['목록 편집']);
  assert.equal(q('.cmenu-dept span').textContent, '대상 부서', '부서 기능이 있고 부서가 둘이면 대상 부서를 고른다');
  assert.deepEqual(qa('.cmenu-links button').map(b => b.textContent), ['목록 편집', '모든 도구 찾기Ctrl K']);
  qa('.cmenu-row')[1].click();
  q('.cmenu-links [data-cmenu="palette"]').click();
  const sel = q('.cmenu-dept-sel');
  sel.value = 'd2';
  sel.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.deepEqual(sent.splice(0), [{ act: 'open', key: 'pc' }, { act: 'palette' }, { act: 'dept', id: 'd2' }]);
  // ↑ · ↓로 행을 옮겨 다닌다
  const rows = qa('.cmenu-row');
  rows[0].focus();
  rows[0].dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  assert.equal(document.activeElement, rows[1]);
  rows[1].dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
  assert.equal(document.activeElement, rows[2]);
  rows[2].dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
  assert.equal(document.activeElement, rows[1]);
  // 머리 「목록 편집」에서 편집으로 들어갈 때 초점이 「모두 해제」가 아닌 「편집 완료」로 간다(Fable CA1)
  q('[data-fid="edit"]').focus();
  v.render(scene(['todo', 'pc', 'contests'], { edit: true }));
  assert.equal(document.activeElement, q('[data-fid="done"]'), '머리 목록 편집 뒤 초점은 모두 해제가 아닌 편집 완료다');
  // 목록 아래 「목록 편집」 링크(viewBox)로 편집에 들어가도 초점이 body로 빠지지 않는다(Fable CA2)
  v.render(scene(['todo', 'pc', 'contests'], { edit: false }));
  q('[data-fid="link-edit"]').focus();
  v.render(scene(['todo', 'pc', 'contests'], { edit: true }));
  assert.equal(document.activeElement, q('[data-fid="done"]'), '아래쪽 목록 편집 링크 뒤 초점도 편집 완료다');
  assert.ok(q('.cmenu-view').hidden && !q('.cmenu-edit').hidden);
  assert.deepEqual(qa('.cmenu-actions button').map(b => b.textContent), ['모두 해제', '편집 완료']);
  assert.deepEqual([q('.cmenu-chosen h2').textContent, q('.cmenu-sec-n').textContent, q('.cmenu-pick h2').textContent], ['선택한 항목', '3개', '항목 고르기']);
  // 2번째 항목의 ×로 뺀 뒤 초점은 1번째가 아닌 같은 자리(남은 2번째) 항목의 ×로 간다(Fable CA4)
  qa('.cmenu-rm')[1].focus();
  v.render(scene(['todo', 'contests'], { edit: true }));
  assert.equal(document.activeElement?.dataset?.fid, 'rm:contests', '중간 항목 제거 뒤 같은 자리 다음 항목의 ×로 초점이 간다');
  v.render(scene(['todo', 'pc', 'contests'], { edit: true }));
  assert.ok(q('.cmenu-hint').hidden);
  const orow = qa('.cmenu-orow');
  assert.deepEqual(orow.map(li => li.querySelector('.cmenu-t').textContent), ['일감 확인', '내 PC 진단', '공모전 조사관']);
  assert.deepEqual(orow.map(li => [...li.querySelectorAll('.cmenu-ic')].map(b => [b.getAttribute('aria-label'), b.disabled])), [
    [['위로 이동', true], ['아래로 이동', false], ['목록에서 빼기', false]],
    [['위로 이동', false], ['아래로 이동', false], ['목록에서 빼기', false]],
    [['위로 이동', false], ['아래로 이동', true], ['목록에서 빼기', false]]]);
  assert.equal(orow[0].getAttribute('draggable'), 'true');
  orow[1].querySelector('[data-cmenu="up"]').click();
  orow[0].querySelector('[data-cmenu="down"]').click();
  orow[2].querySelector('[data-cmenu="remove"]').click();
  orow[0].querySelector('[data-cmenu="up"]').click();
  q('[data-cmenu="clear"]').click();
  q('[data-cmenu="done"]').click();
  assert.deepEqual(sent.splice(0), [{ act: 'move', key: 'pc', delta: -1 }, { act: 'move', key: 'todo', delta: 1 }, { act: 'remove', key: 'contests' }, { act: 'clear' }, { act: 'done' }], '막힌 단추는 보내지 않는다');
  // 고르기: 그룹 넷, 선택됨 · 추가, 찾기
  assert.deepEqual(qa('.cmenu-gh').map(h => h.textContent), ['점검실', '사무실', '디자인실', '실무 도구', '앱과 계정']);
  const pc = q('.cmenu-prow[data-key="pc"]'), subs = q('.cmenu-prow[data-key="subs"]');
  assert.deepEqual([pc.getAttribute('aria-pressed'), pc.querySelector('.cmenu-state-t').textContent, subs.getAttribute('aria-pressed'), subs.querySelector('.cmenu-state-t').textContent], ['true', '선택됨', 'false', '추가']);
  subs.click();
  assert.deepEqual(sent.splice(0), [{ act: 'toggle', key: 'subs' }]);
  const input = q('.cmenu-q');
  assert.equal(input.getAttribute('placeholder'), '항목 이름으로 찾기');
  input.value = '공모';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.deepEqual(qa('.cmenu-prow').map(b => b.dataset.key), ['contests']);
  input.value = '없는낱말zz';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.deepEqual([qa('.cmenu-prow').length, q('.cmenu-none').hidden, q('.cmenu-none').textContent], [0, false, '일치하는 항목이 없습니다.']);
  input.focus();
  const esc = new MiniKeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  input.dispatchEvent(esc);
  assert.deepEqual([input.value, esc.defaultPrevented, q('.cmenu-none').hidden, qa('.cmenu-prow').length > 20], ['', true, true, true], 'Esc는 찾기 글만 비운다');
  // 비어 있으면 안내 한 줄과 「항목 고르기」 단추(찾기 칸으로 간다)
  v.render(scene([]));
  assert.deepEqual([q('.cmenu-hint').hidden, q('.cmenu-hint').textContent, qa('.cmenu-actions button').map(b => b.textContent)], [false, '아래에서 원하는 항목을 눌러 추가합니다.', ['항목 고르기']]);
  q('[data-cmenu="pick"]').click();
  assert.equal(document.activeElement, q('.cmenu-q'));
  // 저장 실패는 role=alert 한 줄
  v.render(scene(['todo'], { error: CUSTOM_MENU_ERROR }));
  assert.deepEqual([q('.cmenu-error').getAttribute('role'), q('.cmenu-error').hidden, q('.cmenu-error').textContent], ['alert', false, CUSTOM_MENU_ERROR]);
  for (const b of qa('button')) assert.ok(!BANNED.test(b.textContent + (b.getAttribute('aria-label') || '')), b.textContent);
  // 검색어를 넣은 채 render(null)(로그아웃 · 계정 전환) 뒤 빈 계정으로 다시 열어도 앞 검색어가 남지 않는다(카본 검수 A3)
  v.render(scene([]));
  input.value = '공모';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.deepEqual(qa('.cmenu-prow').map(b => b.dataset.key), ['contests']);
  v.render(null);
  assert.ok(q('.cmenu').hidden);
  assert.equal(input.value, '');
  v.render(scene([]));
  assert.equal(input.value, '');
  assert.ok(qa('.cmenu-prow').length > 20, '새 계정 편집 화면은 앞 검색어로 걸러지지 않는다');
  v.render(null);
  assert.ok(q('.cmenu').hidden);
  v.dispose();
  assert.deepEqual(window.__errors || [], []);
});

test('view: drag and drop by mouse and by finger on the grip sends one reorder', async () => {
  const { createMiniWindow, MiniMouseEvent } = await import('./fixtures/mini-dom.mjs');
  const { window, document } = createMiniWindow();
  const { createCustomMenuView } = await import('../renderer/solio-custom-menu-view.mjs');
  const host = document.createElement('section');
  document.body.append(host);
  const sent = [];
  const v = createCustomMenuView(host, p => sent.push(p), document);
  v.render(buildCustomMenuScene({ keys: ['todo', 'pc', 'subs'], can: ALL_CAN, edit: true }));
  const rows = [...host.querySelectorAll('.cmenu-orow')];
  rows.forEach((li, i) => { li.getBoundingClientRect = () => ({ top: i * 50, height: 50, bottom: i * 50 + 50, left: 0, right: 400, width: 400 }); });
  const ev = (type, init) => { const e = new MiniMouseEvent(type, { bubbles: true, cancelable: true, ...init }); return e; };
  rows[0].dispatchEvent(ev('dragstart', { clientY: 10 }));
  // 3번째 행 상단 절반(2번과 3번 사이): 3번째 행 위 테두리에 삽입선(.cmenu-drop)이 뜨고 놓으면 2번 뒤(인덱스 1)로 옮긴다(카본 검수 A4)
  rows[2].dispatchEvent(ev('dragover', { clientY: 110 }));
  assert.deepEqual([rows[2].classList.contains('cmenu-drop'), rows[2].classList.contains('cmenu-drop-end')], [true, false]);
  rows[2].dispatchEvent(ev('drop', { clientY: 110 }));
  assert.deepEqual(sent.splice(0), [{ act: 'reorder', key: 'todo', to: 1 }]);
  // 3번째 행 하단 절반(맨 끝 아래): 3번째 행 아래 테두리에 삽입선(.cmenu-drop-end)이 뜨고 놓으면 맨 끝(인덱스 2)로 옮긴다
  rows[0].dispatchEvent(ev('dragstart', { clientY: 10 }));
  rows[2].dispatchEvent(ev('dragover', { clientY: 140 }));
  assert.deepEqual([rows[2].classList.contains('cmenu-drop'), rows[2].classList.contains('cmenu-drop-end')], [false, true]);
  rows[2].dispatchEvent(ev('drop', { clientY: 140 }));
  assert.deepEqual(sent.splice(0), [{ act: 'reorder', key: 'todo', to: 2 }]);
  const grip = rows[2].querySelector('[data-grip]');
  grip.dispatchEvent(ev('pointerdown', { pointerType: 'touch', pointerId: 7, clientY: 120 }));
  grip.dispatchEvent(ev('pointermove', { pointerType: 'touch', pointerId: 7, clientY: 5 }));
  assert.ok(rows[0].classList.contains('cmenu-drop'));
  grip.dispatchEvent(ev('pointerup', { pointerType: 'touch', pointerId: 7, clientY: 5 }));
  assert.deepEqual(sent.splice(0), [{ act: 'reorder', key: 'subs', to: 0 }]);
  grip.dispatchEvent(ev('pointerdown', { pointerType: 'mouse', pointerId: 8, clientY: 120 }));
  grip.dispatchEvent(ev('pointerup', { pointerType: 'mouse', pointerId: 8, clientY: 5 }));
  assert.deepEqual(sent, [], '마우스는 HTML 끌어 놓기로만 옮긴다');
  v.dispose();
  assert.deepEqual(window.__errors || [], []);
});

test('the real view: no 커스텀 tab or list room stands on the three places, and the stylesheet still keeps the obsidian rules for when the list comes back', async t => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { window, document } = createMiniWindow();
  globalThis.document = document;
  globalThis.window = window;
  const { mountOrbFace } = await import('../renderer/orb-face.mjs');
  const root = document.createElement('div');
  root.id = 'portal-entry';
  document.body.append(root);
  const prefs = prefsBridge({ customMenu: ['todo', 'subs'], updatedAt: 6 });
  const face = mountOrbFace(root, { initialState: { status: 'restoring' }, onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onOpenSpace: dest => ({ ok: true, destination: dest }),
    office: officeApi(), solioPrefs: prefs.api, getReducedMotion: () => true });
  t.after(() => { face.dispose(); delete globalThis.document; delete globalThis.window; });
  await settle();
  face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  const shown = el => { if (!el?.isConnected) return false; for (let n = el; n?.nodeType === 1; n = n.parentNode) if (n.hidden || n.inert) return false; return true; };
  const until = async (check, what) => { for (let i = 0; i < 600; i++) { const got = check(); if (got) return got; await tick(); await pause(); } assert.fail(what); };
  const stage = root.querySelector('.orb-stage');
  await until(() => shown(root.querySelector('[data-room="solio-oneclick"]')) && shown(root.querySelector('.places')), '오늘');
  assert.ok('places' in stage.dataset, '자리 셋 무대');
  assert.deepEqual([...root.querySelectorAll('.places .place')].map(b => [b.dataset.orbArg, b.children[0].textContent]), [['oneclick', '오늘'], ['more', '사무실'], ['setup', '내 가게']]);
  assert.ok(!shown(root.querySelector('[data-orb-seg]')), '머리 탭 줄이 서지 않는다');
  assert.ok(!shown(root.querySelector('[data-room="solio-custom"]')), '커스텀 목록 방이 서지 않는다');
  assert.ok(!('custom' in stage.dataset));
  assert.deepEqual(window.__errors || [], [], '화면 오류 0');
  // 스타일: 순흑 옵시디언 토큰, 880px 한 열, 라이트 로비 먹색, 글로우 없음, 그리고 index.html이 읽는다(목록이 다시 설 때 그대로 쓴다)
  const css = fs.readFileSync(new URL('../renderer/solio-custom-menu.css', import.meta.url), 'utf8');
  assert.match(css, /--cmenu-ink:#F3F1EC;/);
  assert.match(css, /--cmenu-hair:rgba\(243,241,236,\.10\)/);
  assert.match(css, /\[data-lobby="oneclick"\] \.room-custom\{--cmenu-ink:#111113;[^}]*--cmenu-fix:#B45309;--cmenu-good:#2F7D55/);
  assert.match(css, /\.room-custom \.cmenu\{max-width:880px;margin:0 auto/);
  assert.ok(!/\.cm(?=[-\s{.#:,])/.test(css), '커뮤니티(.cm)와 클래스 충돌이 없다');
  assert.match(css, /'Inter Tight'/);
  for (const w of ['1440', '820', '520', '390']) assert.ok(css.includes(`max-width:${w}px`) || w === '1440', w);
  assert.ok(!/box-shadow:[^;}]*\d+px \d+px \d{2,}px/.test(css), '번지는 글로우가 없다');
  assert.ok(!/[·—]/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')));
  const html = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('<link rel="stylesheet" href="./solio-custom-menu.css">'));
});

test('controller: 솔리오 치프(chief) opens its window from Ctrl K over the current place, closes on chief-navigate into the feature room, and the saved list keeps its key (2026-12-08)', async t => {
  const storage = memoryStorage({ [SOLIO_CUSTOM_MENU_KEY + ACCOUNT]: JSON.stringify(['chief', 'todo']) });
  const prefs = prefsBridge({ customMenu: ['chief', 'todo'], updatedAt: 6 });
  const solioChief = { snapshot: async () => ({ ok: true }) };
  const h = await enter(t, rich(prefs, { solioChief }), storage);
  let r = h.room();
  const it = palette(h, '치프').find(i => i.id === 'sub:chief');
  assert.deepEqual([it?.section, it?.label, it?.run], ['안쪽 방', '솔리오 치프', { kind: 'room', key: 'chief' }], '찾기의 안쪽 방에 솔리오 치프가 선다');
  assert.deepEqual(r.custom.saved, ['chief', 'todo']);
  // 찾기에서 연다. 창은 지금 자리(오늘) 위에 뜨고 자리는 그대로다
  assert.equal(h.face.handle('oneclick-run', it.run), true);
  await settle();
  assert.equal(h.view.log.filter(x => x === 'chief').length, 1);
  r = h.room();
  assert.deepEqual([r.prog, r.place], ['oneclick', { place: 'oneclick', room: null }]);
  assert.equal(h.face.handle('feedback-closed'), true, '닫으면 창 자리를 비운다');
  // 처음 안내 위에서도 같은 창을 연다
  h.face.handle('todo-start');
  await settle();
  assert.equal(h.face.handle('oneclick-run', it.run), true);
  await settle();
  assert.equal(h.view.log.filter(x => x === 'chief').length, 2);
  // 결과물 방 이동: 창을 닫고 그 부서 기능 방을 연다
  assert.equal(h.face.handle('chief-navigate', { capability: 'contests', departmentId: 'dplan' }), true);
  await settle();
  assert.ok(h.view.log.includes('chief-close'));
  r = h.room();
  assert.deepEqual([r.prog, r.office.feature?.kind, r.place.room], ['office', 'contests', 'office'], '창을 닫는 데서 그치지 않고 대상 부서의 기능 방까지 연다(카본 검수 CB5)');
  assert.equal(h.face.handle('chief-navigate', { capability: 'Bad Cap', departmentId: 'dplan' }), false);
});

test('controller: without the chief bridge the key stays in the saved list, Ctrl K has no 솔리오 치프, and nothing opens it', async t => {
  const storage = memoryStorage({ [SOLIO_CUSTOM_MENU_KEY + ACCOUNT]: JSON.stringify(['chief', 'todo']) });
  const prefs = prefsBridge({ customMenu: ['chief', 'todo'], updatedAt: 6 });
  const h = await enter(t, rich(prefs), storage);
  const r = h.room();
  assert.ok(!palette(h, '치프').some(i => i.id === 'sub:chief'), '찾기에 솔리오 치프가 없다');
  assert.deepEqual([r.custom.items.map(i => i.key), r.custom.saved], [['todo'], ['chief', 'todo']], '다리가 없으면 눌러도 반응 없는 항목을 내지 않는다(원본은 그대로)');
  assert.equal(h.face.handle('room-go', 'chief'), false);
  assert.equal(h.face.handle('oneclick-run', { kind: 'room', key: 'chief' }), false);
  assert.ok(!h.view.log.includes('chief'));
});
