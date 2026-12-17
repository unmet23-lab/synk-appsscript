// 솔리오의 자리 셋(renderer/solio-places.mjs): 머리의 탭, 옛 열쇠와 옛 축이 가는 곳, 머리 아래 한 줄, 사무실 발치의 줄, 펼침.
// docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 4절. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  PLACES, PLACE_LABEL, SETUP_ROOMS, SETUP_WINDOWS, SETUP_FIRST, SETUP_LABEL, SETUP_DROPPED, PLACE_ALIAS, AXIS_ALIAS, DETAIL_LABEL, OVER_ROOMS, ROOM_LABEL, SHOP,
  placeKey, placeOf, placeTabs, placeBar, moreItems, fanPlaces,
} from '../renderer/solio-places.mjs';

const BANNED = /[·—]|Claude Code/;
// 옛 이름은 어느 자리 글에도 남지 않는다(4-2절)
const OLD = /내 AI 세팅|정본|점검실|디자인실|일감 확인/;
const strings = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);

test('자리는 셋이고 이름과 차례가 정해져 있다(Ctrl 1, 2, 3)', () => {
  // 12-17 사무실 설계 3-1: 오늘, 사무실, 내 가게. 사무실은 옛 더 보기 자리라 열쇠가 more다
  assert.deepEqual(PLACES.map(p => [p.key, p.label]), [['oneclick', '오늘'], ['more', '사무실'], ['setup', '내 가게']]);
  assert.deepEqual(PLACE_LABEL, { oneclick: '오늘', more: '사무실', setup: '내 가게' });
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

test('지금 자리: 안쪽 방은 연 곳의 안이고, 위에 뜨는 것(설정, 내 계정, 알림, 내 PC 진단)은 연 자리에 그대로 서서 바로 밑의 것을 든다(4-4절 판 2)', () => {
  const at = o => { const p = placeOf(o); return [p.place, p.room, p.under]; };
  assert.deepEqual(at({ prog: 'oneclick' }), ['oneclick', null, null]);
  assert.deepEqual(at({}), ['oneclick', null, null]);
  assert.deepEqual(at({ prog: 'office-oneclick' }), ['oneclick', null, null]);
  assert.deepEqual(at({ prog: 'more' }), ['more', null, null]);
  assert.deepEqual(at({ prog: SHOP }), ['setup', null, null], '내 가게의 첫 화면은 요약 한 장이다');
  assert.deepEqual(at({ prog: 'design-brand' }), ['setup', 'design-brand', null]);
  assert.deepEqual(at({ prog: 'design-studio' }), ['setup', 'design-canon', null]);
  assert.deepEqual(at({ prog: 'bizplan' }), ['setup', 'bizplan', null]);
  // 안쪽 방은 연 곳(from)의 안이다. 모르는 곳이면 오늘이다
  assert.deepEqual([at({ prog: 'health' }), at({ prog: 'office', from: 'more' }), at({ prog: 'office', from: 'setup' })], [['oneclick', 'health', null], ['more', 'office', null], ['oneclick', 'office', null]]);
  // 위에 뜨는 것은 연 자리에 그대로 서고, 밑에 방이 있으면 그 방을 든다
  assert.deepEqual([at({ prog: 'oneclick', aside: 'pc' }), at({ prog: 'more', aside: 'pc', from: 'more' }), at({ prog: 'oneclick', aside: 'manage' })], [['oneclick', 'pc', null], ['more', 'pc', null], ['oneclick', 'manage', null]]);
  assert.deepEqual([at({ prog: 'design-brand', aside: 'settings' }), at({ prog: 'more', aside: 'account' })], [['setup', 'settings', 'design-brand'], ['more', 'account', null]]);
  // 설정에서 연 내 PC 진단은 설정 위에, 알림에서 연 설정은 알림 위에 선다. 알림은 늘 맨 위다
  assert.deepEqual(at({ prog: 'oneclick', aside: 'pc', parent: 'settings' }), ['oneclick', 'pc', 'settings']);
  assert.deepEqual(at({ prog: 'oneclick', aside: 'pc', parent: 'pc' }), ['oneclick', 'pc', null], '자기 자신을 밑에 두지 않는다');
  assert.deepEqual(at({ prog: 'more', aside: 'settings', resume: true }), ['more', 'settings', 'inbox']);
  assert.deepEqual(at({ prog: 'health', inbox: true }), ['oneclick', 'inbox', 'health']);
  assert.deepEqual(at({ prog: 'more', inbox: true }), ['more', 'inbox', null]);
  // 처음 안내가 서 있으면 뒤의 방과 상관없이 오늘이다
  assert.deepEqual(at({ prog: 'subs', todoOpen: true }), ['oneclick', 'todo', null]);
});

test('머리의 탭 셋: 지금 자리 하나만 고른 표시이고, 남은 할 일 수는 오늘이 아닌 곳에서만 오늘 탭에 선다', () => {
  assert.deepEqual(placeTabs({ place: 'oneclick', count: 3 }).map(p => [p.key, p.current, p.count, p.name]),
    [['oneclick', true, 0, '오늘'], ['more', false, 0, '사무실'], ['setup', false, 0, '내 가게']]);
  assert.deepEqual(placeTabs({ place: 'setup', count: 3 }).map(p => [p.key, p.current, p.count, p.name]),
    [['oneclick', false, 3, '오늘, 할 일 3건'], ['more', false, 0, '사무실'], ['setup', true, 0, '내 가게']]);
  for (const count of [0, -1, 1.5, NaN, null, '3']) assert.equal(placeTabs({ place: 'more', count })[0].count, 0, String(count));
});

test('머리 아래 한 줄: 자리의 첫 화면에는 없고, 방과 그 위에 뜨는 것에는 「‹ 돌아갈 곳 | 지금 방」 한 줄이 선다(4-3절 판 2)', () => {
  for (const place of ['oneclick', 'setup', 'more']) assert.equal(placeBar({ place, room: null }), null, place);
  assert.equal(placeBar({ place: 'nowhere', room: 'pc' }), null, '모르는 자리');
  assert.deepEqual(placeBar({ place: 'setup', room: 'design-refs' }), { back: { key: 'setup', label: '내 가게' }, here: '참고 디자인' });
  assert.deepEqual(placeBar({ place: 'setup', room: 'bizplan' }), { back: { key: 'setup', label: '내 가게' }, here: 'AI 심사' });
  assert.deepEqual(placeBar({ place: 'oneclick', room: 'todo' }), { back: { key: 'oneclick', label: '오늘' }, here: '처음 안내' });
  assert.deepEqual(placeBar({ place: 'more', room: 'office' }), { back: { key: 'more', label: '사무실' }, here: 'AI 직원' });
  assert.equal(placeBar({ place: 'oneclick', room: 'visits' }).here, '방문자와 사이트');
  // 위에 뜨는 것은 닫아서(over) 돌아가고, 밑의 것이 있으면 그 이름을 말한다
  assert.deepEqual(placeBar({ place: 'more', room: 'settings' }), { back: { key: 'over', label: '사무실' }, here: '설정' });
  assert.deepEqual(placeBar({ place: 'more', room: 'account' }), { back: { key: 'over', label: '사무실' }, here: '내 계정' });
  assert.deepEqual(placeBar({ place: 'oneclick', room: 'manage' }), { back: { key: 'over', label: '오늘' }, here: '연결한 계정' });
  assert.deepEqual(placeBar({ place: 'oneclick', room: 'pc', under: 'settings' }), { back: { key: 'over', label: '설정' }, here: '내 PC 진단' });
  assert.deepEqual(placeBar({ place: 'setup', room: 'settings', under: 'design-brand' }), { back: { key: 'over', label: '브랜드 키트' }, here: '설정' });
  assert.deepEqual(placeBar({ place: 'oneclick', room: 'inbox', under: 'health' }), { back: { key: 'over', label: 'SNS 상태' }, here: '알림' });
  assert.deepEqual(placeBar(placeOf({ prog: 'more', aside: 'settings', resume: true })), { back: { key: 'over', label: '알림' }, here: '설정' });
  assert.deepEqual([...OVER_ROOMS], ['pc', 'manage', 'settings', 'account', 'inbox', 'community']);
  for (const k of [...OVER_ROOMS, ...SETUP_ROOMS, ...SETUP_WINDOWS, ...Object.keys(DETAIL_LABEL)]) assert.ok(ROOM_LABEL[k], k);
  for (const s of strings(ROOM_LABEL)) { assert.doesNotMatch(s, BANNED, s); assert.doesNotMatch(s, OLD, s); }
});

test('사무실 발치의 줄(옛 더 보기의 줄): 열 수 있는 것만 정한 차례로 서고, 알림 모두 보기는 새 알림 수를 말한다. 사업 점검은 내 가게의 일하는 순서로 옮겼다(4-2절 판 2)', () => {
  assert.deepEqual(moreItems().map(i => i.key), ['inbox', 'settings']);
  const all = moreItems({ shortform: true, ops: true, office: true, books: true, community: true, calm: true, account: true, inboxCount: 2 });
  assert.deepEqual(all.map(i => [i.key, i.label]), [['shortform', '가게 숏폼'], ['office', 'AI 직원'], ['inbox', '알림 모두 보기'], ['books', 'SYNK 서재'], ['community', '커뮤니티'],
    ['calm', 'SYNK Calm'], ['settings', '설정'], ['account', '내 계정']]);
  assert.deepEqual([all[2].line, all[2].count, moreItems({ inboxCount: 0 })[0].line], ['새 알림 2건', 2, '지난 7일 동안 일어난 일']);
  assert.ok(all.every(i => i.line && i.line.length <= 24), '줄마다 한 줄 설명이 있다');
  for (const s of strings(all)) { assert.doesNotMatch(s, BANNED, s); assert.doesNotMatch(s, OLD, s); }
});

test('「SOLIO」 펼침의 자리는 머리의 탭과 같은 셋이고, 아무 계정에나 맞는 말로 적는다', () => {
  assert.deepEqual(fanPlaces({ place: 'oneclick', warns: 2 }).map(f => [f.key, f.go, f.label, f.desc, f.current]), [
    ['oneclick', 'oneclick', '오늘', '할 일 2건', true], ['more', 'more', '사무실', '봇 여섯이 한 일', false], ['setup', 'setup', '내 가게', '가게 정보와 AI 심사', false]]);
  assert.equal(fanPlaces({ place: 'setup' })[0].desc, '점검과 오늘 할 일');
  assert.deepEqual(fanPlaces({ place: 'setup' }).map(f => f.current), [false, false, true]);
  // 계정마다 없을 수 있는 기능(가게 숏폼, 서재)은 설명에 적지 않는다. 찾기가 없는 기능을 찾게 된다
  assert.doesNotMatch(fanPlaces()[1].desc, /숏폼|서재|직원/);
  for (const s of strings([fanPlaces(), DETAIL_LABEL, SETUP_LABEL, PLACES])) { assert.doesNotMatch(s, BANNED, s); assert.doesNotMatch(s, OLD, s); }
});

/* ── 자리 틀(renderer/solio-places.css): 방마다 시작 높이가 달라 위쪽이 75~121px씩 비던 것을 한 값으로 모았다. 실제 높이는 tools/solio-today-browser-check.cjs의 rooms가 잰다 ── */
test('자리 틀: 모든 방은 머리 선의 아래끝(--pl-b)이나 그 밑 한 줄에서 시작하고, 알림과 커뮤니티가 선 동안 뒤 방의 줄은 쉰다', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-places.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
  const of = sel => rules.filter(([s]) => s.includes(sel)).map(r => r[1]).join(';');
  const narrow = css.slice(css.indexOf('@media (max-width:700px)'));
  assert.ok(css.includes('--pl-b:calc(var(--pl-t) + 43px)') && narrow.includes('--pl-b:calc(var(--pl-t) + 87px)'), '넓은 판과 좁은 판의 값 하나씩');
  // 안쪽 방과 곁방(설정, 내 계정, 연결한 계정, 내 PC 진단)은 머리 아래 한 줄 밑에서 시작한다
  for (const key of ['[data-room="solio-backup"]', '[data-room="solio-visits"]', '[data-room="solio-health"]', '[data-room="solio-rsi"]', '[data-room="solio"]', '.room-aside']) {
    const r = rules.find(([s, b]) => s.includes(key) && b.includes('top:calc(var(--pl-b) + 41px)'));
    assert.ok(r, key);
    assert.match(r[1], /bottom:0;[^}]*max-height:none/, key + ' 아래끝까지 스크롤한다');
  }
  for (const sel of ['.room-shop:not([hidden]){', '.room-inbox:not([hidden]){', '.room-community:not([hidden]){', '.room-more:not([hidden]){', '.room-design:not([hidden]){', '.room.room-bizplan{']) {
    const at = css.indexOf(sel); assert.ok(at > 0, sel);
    assert.match(css.slice(at, css.indexOf('}', at)), /top:(var\(--pl-b\)|calc\(var\(--pl-b\) \+ 41px\))/, sel);
  }
  assert.match(of('[data-inbox],[data-community]'), /visibility:hidden/);
  // 알림과 커뮤니티도 머리 아래 한 줄(「‹ 오늘 | 알림」) 밑에 서므로 그 한 줄은 그대로 두고, 뒤 방의 줄만 쉰다(판 2)
  assert.ok(rules.some(([s, b]) => s.includes(':is([data-inbox],[data-community])') && s.includes('[data-runtime-bar="subs"]') && /visibility:hidden/.test(b)));
  assert.ok(!rules.some(([s, b]) => /\[data-(inbox|community)\]/.test(s) && s.includes('.office-subnav') && /visibility:hidden|display:none/.test(b)), '머리 아래 한 줄은 알림 위에서도 선다');
});
