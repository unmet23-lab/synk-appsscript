// 솔리오의 자리 셋(renderer/solio-places.mjs): 머리의 탭, 옛 열쇠와 옛 축이 가는 곳, 머리 아래 한 줄, 더 보기의 줄, 펼침.
// docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 4절. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  PLACES, PLACE_LABEL, SETUP_ROOMS, SETUP_WINDOWS, SETUP_FIRST, SETUP_LABEL, SETUP_DROPPED, PLACE_ALIAS, AXIS_ALIAS, DETAIL_LABEL,
  placeKey, placeOf, placeTabs, placeBar, moreItems, fanPlaces,
} from '../renderer/solio-places.mjs';

const BANNED = /[·—]|Claude Code/;
// 옛 이름은 어느 자리 글에도 남지 않는다(4-2절)
const OLD = /내 AI 세팅|정본|점검실|사무실|디자인실|일감 확인/;
const strings = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);

test('자리는 셋이고 이름과 차례가 정해져 있다(Ctrl 1, 2, 3)', () => {
  assert.deepEqual(PLACES.map(p => [p.key, p.label]), [['oneclick', '오늘'], ['setup', '내 가게'], ['more', '더 보기']]);
  assert.deepEqual(PLACE_LABEL, { oneclick: '오늘', setup: '내 가게', more: '더 보기' });
  assert.deepEqual(SETUP_ROOMS.map(k => SETUP_LABEL[k]), ['내 가게 정보', '브랜드 키트', 'AI 심사', '참고 디자인', '외부 도구 연결']);
  assert.deepEqual(SETUP_WINDOWS.map(k => SETUP_LABEL[k]), ['내 모티프', '설정 내보내기']);
  assert.equal(SETUP_FIRST, 'design-canon');
});

test('옛 방 열쇠와 옛 축은 새 자리로 한 번에 풀린다', () => {
  assert.deepEqual(['office-oneclick', 'office-axis', 'custom', 'design-studio', 'design-pack', 'oneclick', 'pc', 'bizplan'].map(placeKey),
    ['oneclick', 'oneclick', 'oneclick', 'design-canon', 'design-canon', 'oneclick', 'pc', 'bizplan']);
  assert.deepEqual([...SETUP_DROPPED], ['design-studio', 'design-pack']);
  assert.deepEqual(AXIS_ALIAS, { oneclick: 'oneclick', office: 'oneclick', custom: 'oneclick', work: 'oneclick', todo: 'oneclick', design: 'setup', setup: 'setup', more: 'more' });
  // 별칭이 가리키는 곳은 모두 지금 있는 자리나 방이다
  const keys = new Set([...PLACES.map(p => p.key), ...SETUP_ROOMS]);
  for (const to of [...Object.values(PLACE_ALIAS), ...Object.values(AXIS_ALIAS)]) assert.ok(keys.has(to), to);
  assert.deepEqual([placeKey(null), placeKey('toString')], [null, 'toString'], '물려받은 이름은 별칭이 아니다');
});

test('지금 자리: 안쪽 방은 연 곳의 안이고, 설정과 내 계정은 더 보기, 사업계획서 심사는 내 가게다', () => {
  const at = o => { const p = placeOf(o); return [p.place, p.room]; };
  assert.deepEqual(at({ prog: 'oneclick' }), ['oneclick', null]);
  assert.deepEqual(at({}), ['oneclick', null]);
  assert.deepEqual(at({ prog: 'office-oneclick' }), ['oneclick', null]);
  assert.deepEqual(at({ prog: 'more' }), ['more', null]);
  assert.deepEqual(at({ prog: 'design-brand' }), ['setup', 'design-brand']);
  assert.deepEqual(at({ prog: 'design-studio' }), ['setup', 'design-canon']);
  assert.deepEqual(at({ prog: 'bizplan' }), ['setup', 'bizplan']);
  // 안쪽 방과 곁방은 연 곳(from)의 안이다. 모르는 곳이면 오늘이다
  assert.deepEqual([at({ prog: 'health' }), at({ prog: 'office', from: 'more' }), at({ prog: 'office', from: 'setup' })], [['oneclick', 'health'], ['more', 'office'], ['oneclick', 'office']]);
  assert.deepEqual([at({ prog: 'oneclick', aside: 'pc' }), at({ prog: 'more', aside: 'pc', from: 'more' }), at({ prog: 'oneclick', aside: 'manage' })], [['oneclick', 'pc'], ['more', 'pc'], ['oneclick', 'subs']]);
  assert.deepEqual([at({ prog: 'design-brand', aside: 'settings' }), at({ prog: 'oneclick', aside: 'account' })], [['more', 'settings'], ['more', 'account']]);
  // 처음 안내가 서 있으면 뒤의 방과 상관없이 오늘이다
  assert.deepEqual(at({ prog: 'subs', todoOpen: true }), ['oneclick', 'todo']);
});

test('머리의 탭 셋: 지금 자리 하나만 고른 표시이고, 남은 할 일 수는 오늘이 아닌 곳에서만 오늘 탭에 선다', () => {
  assert.deepEqual(placeTabs({ place: 'oneclick', count: 3 }).map(p => [p.key, p.current, p.count, p.name]),
    [['oneclick', true, 0, '오늘'], ['setup', false, 0, '내 가게'], ['more', false, 0, '더 보기']]);
  assert.deepEqual(placeTabs({ place: 'setup', count: 3 }).map(p => [p.key, p.current, p.count, p.name]),
    [['oneclick', false, 3, '오늘, 할 일 3건'], ['setup', true, 0, '내 가게'], ['more', false, 0, '더 보기']]);
  for (const count of [0, -1, 1.5, NaN, null, '3']) assert.equal(placeTabs({ place: 'more', count })[0].count, 0, String(count));
});

test('머리 아래 한 줄: 오늘과 더 보기 자신에는 없고, 내 가게에는 작은 탭이, 안쪽 방에는 연 곳으로 돌아가는 단추가 선다', () => {
  assert.equal(placeBar({ place: 'oneclick', room: null }), null);
  assert.equal(placeBar({ place: 'more', room: null }), null);
  assert.deepEqual([placeBar({ place: 'more', room: 'settings' }), placeBar({ place: 'more', room: 'account' })], [null, null], '설정과 내 계정은 곁방이 제 머리를 갖는다');
  const setup = placeBar({ place: 'setup', room: 'design-refs', can: { motif: true, export: false } });
  assert.deepEqual([setup.back, setup.here, setup.on], [null, '내 가게', 'design-refs']);
  assert.deepEqual(setup.items.map(i => [i.key, i.label, i.kind]), [
    ['design-canon', '내 가게 정보', 'room'], ['design-brand', '브랜드 키트', 'room'], ['bizplan', 'AI 심사', 'room'], ['design-refs', '참고 디자인', 'room'], ['design-mcp', '외부 도구 연결', 'room'], ['motif', '내 모티프', 'window']]);
  assert.equal(placeBar({ place: 'setup', room: 'design-canon', can: { motif: true, export: true } }).items.length, SETUP_ROOMS.length + 2);
  assert.equal(placeBar({ place: 'setup', room: 'design-canon' }).items.length, SETUP_ROOMS.length);
  assert.equal(placeBar({ place: 'setup', room: 'bizplan' }).on, 'bizplan');
  assert.deepEqual(placeBar({ place: 'oneclick', room: 'todo' }), { axis: 'detail', back: { key: 'oneclick', label: '오늘' }, here: '처음 안내', items: [], on: null });
  assert.deepEqual(placeBar({ place: 'more', room: 'office' }), { axis: 'detail', back: { key: 'more', label: '더 보기' }, here: 'AI 직원', items: [], on: null });
  assert.equal(placeBar({ place: 'oneclick', room: 'visits' }).here, '방문자와 사이트');
  assert.equal(placeBar({ place: 'oneclick', room: 'visits', label: '내 사이트' }).here, '내 사이트');
});

test('더 보기의 줄: 열 수 있는 것만 정한 차례로 서고, 알림은 새 알림 수를 말한다', () => {
  assert.deepEqual(moreItems().map(i => i.key), ['inbox', 'settings']);
  const all = moreItems({ shortform: true, ops: true, office: true, books: true, community: true, calm: true, account: true, inboxCount: 2 });
  assert.deepEqual(all.map(i => [i.key, i.label]), [['shortform', '가게 숏폼'], ['ops', '사업 점검'], ['office', 'AI 직원'], ['inbox', '알림'], ['books', 'SYNK 서재'], ['community', '커뮤니티'],
    ['calm', 'SYNK Calm'], ['settings', '설정'], ['account', '내 계정']]);
  assert.deepEqual([all[3].line, all[3].count, moreItems({ inboxCount: 0 })[0].line], ['새 알림 2건', 2, '지난 7일 동안 일어난 일']);
  assert.ok(all.every(i => i.line && i.line.length <= 24), '줄마다 한 줄 설명이 있다');
  for (const s of strings(all)) { assert.doesNotMatch(s, BANNED, s); assert.doesNotMatch(s, OLD, s); }
});

test('「SOLIO」 펼침의 자리는 머리의 탭과 같은 셋이고, 아무 계정에나 맞는 말로 적는다', () => {
  assert.deepEqual(fanPlaces({ place: 'oneclick', warns: 2 }).map(f => [f.key, f.go, f.label, f.desc, f.current]), [
    ['oneclick', 'oneclick', '오늘', '할 일 2건', true], ['setup', 'setup', '내 가게', '가게 정보와 AI 심사', false], ['more', 'more', '더 보기', '알림과 설정, 그 밖의 기능', false]]);
  assert.equal(fanPlaces({ place: 'setup' })[0].desc, '점검과 오늘 할 일');
  assert.deepEqual(fanPlaces({ place: 'setup' }).map(f => f.current), [false, true, false]);
  // 계정마다 없을 수 있는 기능(가게 숏폼, 서재)은 설명에 적지 않는다. 찾기가 없는 기능을 찾게 된다
  assert.doesNotMatch(fanPlaces()[2].desc, /숏폼|서재|직원/);
  for (const s of strings([fanPlaces(), DETAIL_LABEL, SETUP_LABEL, PLACES])) { assert.doesNotMatch(s, BANNED, s); assert.doesNotMatch(s, OLD, s); }
});

/* ── 자리 틀(renderer/solio-places.css): 방마다 시작 높이가 달라 위쪽이 75~121px씩 비던 것을 한 값으로 모았다. 실제 높이는 tools/solio-today-browser-check.cjs의 rooms가 잰다 ── */
test('자리 틀: 모든 방은 머리 선의 아래끝(--pl-b)에서 시작하고, 알림과 커뮤니티가 선 동안 뒤 방의 줄은 쉰다', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-places.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
  const of = sel => rules.filter(([s]) => s.includes(sel)).map(r => r[1]).join(';');
  const narrow = css.slice(css.indexOf('@media (max-width:700px)'));
  assert.ok(css.includes('--pl-b:calc(var(--pl-t) + 43px)') && narrow.includes('--pl-b:calc(var(--pl-t) + 87px)'), '넓은 판과 좁은 판의 값 하나씩');
  for (const key of ['solio-backup', 'solio-visits', 'solio-health', 'solio-rsi', 'solio', 'pc']) {
    const r = rules.find(([s, b]) => s.includes(`[data-room="${key}"]`) && b.includes('top:calc(var(--pl-b) + 41px)'));
    assert.ok(r, key);
    assert.match(r[1], /bottom:0;[^}]*max-height:none/, key + ' 아래끝까지 스크롤한다');
  }
  for (const sel of ['.room.room-aside{', '.room-inbox:not([hidden]){', '.room-community:not([hidden]){', '.room-more:not([hidden]){', '.room-design:not([hidden]){', '.room.room-bizplan{']) {
    const at = css.indexOf(sel); assert.ok(at > 0, sel);
    assert.match(css.slice(at, css.indexOf('}', at)), /top:(var\(--pl-b\)|calc\(var\(--pl-b\) \+ 41px\))/, sel);
  }
  assert.match(of('[data-inbox],[data-community]'), /visibility:hidden/);
  assert.ok(rules.some(([s]) => s.includes(':is([data-inbox],[data-community])') && s.includes('.office-subnav') && s.includes('[data-runtime-bar="subs"]')));
});
