// 솔리오 사무실의 3D 보기(renderer/solio-office-room3d.mjs, 2026-12-19). 봇의 상태가 친구의 모습이 되는 규칙, 그림과 영상의 짝, 보기 바꾸기와 다가가기, 지우기.
// 실제로 움직이는 화면은 tools/solio-office-room-browser-qa.cjs가 앱 창에서 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
import { createOfficeView } from '../renderer/solio-office-view.mjs';
import { createOfficeRoom, botOf, poseOf, gestureOf, lowRoom, roomHeight, roomLeft, CLIPS, CHARS, TRAY_MAX, ROOM } from '../renderer/solio-office-room3d.mjs';
import { officeScene, roomSrc, roomFace, viewOf, BOT_ORDER, PAL, OFFICE_TEXT as T } from '../renderer/solio-office-model.mjs';

const NOW = Date.parse('2026-12-19T14:00:00+09:00'), HOUR = 36e5, MARK = '비밀목록';
const GUARD = { on: true, time: '23:00', lv: 0, next: NOW + 9 * HOUR, last: NOW - 15 * HOUR };
const GRANT = { ok: true, known: true, open: true, on: true, level: 2, top: 2, lastAt: new Date(NOW - 60e3).toISOString(), next: new Date(NOW + HOUR).toISOString() };
const tally = (n = {}) => ({ bots: Object.fromEntries(BOT_ORDER.map(b => [b, { m: n[b] || 0, k: 0, miss: 0, failed: 0, ids: [] }])), total: { now: Object.values(n).reduce((a, b) => a + b, 0), fine: 2 }, failedSrc: [] });
const DEV = { bots: Object.fromEntries(BOT_ORDER.map(b => [b, { job: `${MARK} 소개`, reads: [MARK], sees: MARK, lv: [MARK, MARK, MARK], caps: [{ name: MARK, when: MARK, where: MARK }] }])) };
const scene = (ui = {}, n = { guest: 1, guard: 2 }, dev = null) => officeScene({ tally: tally(n), guard: GUARD, grant: GRANT, dev, ui: { view: 'room', ...ui }, now: NOW, tz: -540 });
function mount() {
  const { window, document } = createMiniWindow({ width: 1440, height: 940 });
  const host = document.createElement('section'), foot = document.createElement('ul');
  host.className = 'room room-more';
  foot.innerHTML = '<li><button class="mo-row" data-orb-arg="settings">설정</button></li>';
  document.body.append(host);
  const sent = [], view = createOfficeView(host, m => sent.push(m), document, { reduced: () => true, foot });
  const one = s => host.querySelector(s), key = (k, at) => at.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  return { window, document, host, view, sent, one, key, tag: b => one(`.or-stage [data-c="bot:${b}"]`) };
}

test('봇의 상태가 친구의 모습이 된다: 일하면 일하고, 쉬면 자고, 나머지는 자리에 있다. 확인할 일이 생기면 손을 들고 끝내면 뛴다', () => {
  assert.equal(poseOf('guest', 'work'), 'work');
  for (const s of ['rest', 'off']) assert.equal(poseOf('money', s), 'sleep');
  for (const s of ['check', 'miss', 'done']) assert.equal(poseOf('money', s), 'idle');
  assert.equal(poseOf('design', 'off'), 'idle', '아직 정해진 일이 없는 모루는 자지 않고 자리를 지킨다');
  assert.equal(poseOf('design', 'rest'), 'sleep');
  assert.deepEqual(['check', 'miss', 'done', 'work', 'rest', 'off'].map(gestureOf), ['alert', 'alert', 'joy', null, null, null]);
});

test('친구 하나가 봇 하나를 맡는다. 방에 선 여섯 친구와 봇 여섯이 빠짐없이 짝이다', () => {
  assert.equal(CHARS.length, 6);
  assert.deepEqual(CHARS.map(botOf).sort(), [...BOT_ORDER].sort());
  assert.deepEqual(CHARS.map(c => PAL[botOf(c)].c), [...CHARS]);
  assert.deepEqual(ROOM.hit.map(([c]) => c).sort(), [...CHARS].sort(), '친구마다 누르는 자리가 있다');
  // 구운 장에서 고른 점: 잠든 노야의 턱 아래와 왼쪽 꼬리, 뛸 때의 귀, 흔드는 팻말 끝, 솔리오의 오른쪽 위, 자느라 퍼진 몽글의 왼쪽 치맛자락
  const whose = (x, y) => ROOM.hit.find(([, [x0, y0, x1, y1]]) => x / ROOM.size[0] > x0 && x / ROOM.size[0] < x1 && y / ROOM.size[1] > y0 && y / ROOM.size[1] < y1)?.[0];
  assert.deepEqual([[2470, 965], [2405, 916], [2622, 493], [2930, 790], [2380, 1040], [514, 850]].map(q => whose(...q)), ['noya', 'noya', 'noya', 'noya', 'solio', 'mongle']);
});

test('방이 부르는 그림과 영상은 모두 앱에 있고, 쓰지 않는 파일은 싣지 않는다', () => {
  // CI는 그림과 영상을 받지 않으므로 git이 아는 목록도 함께 본다
  const dir = fileURLToPath(new URL('../assets/office3d/', import.meta.url)), known = spawnSync('git', ['ls-files', '--', 'assets/office3d'], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8', windowsHide: true });
  const have = new Set([...(fs.existsSync(dir) ? fs.readdirSync(dir) : []), ...String(known.stdout || '').split(/\r?\n/).filter(Boolean).map(f => f.split('/').pop())]);
  // 저녁은 방 전체 영상 한 벌이고, 선반의 물건은 낮과 저녁 그림이 따로다
  const need = new Set(['plate.webp', 'edge.webp', 'wall.webp', 'eve.webm', 'eve_plate.webp', 'eve_edge.webp', 'eve_wall.webp', ...Object.keys(ROOM.shelf.keeps).flatMap(id => [`keep_${id}.webp`, `keep_${id}_eve.webp`])]);
  for (const c of CHARS) {
    need.add(`${c}_mask.webp`); need.add(`near_${c}.webp`); need.add(`card_${c}.webp`);
    for (const k of CLIPS) { need.add(`${c}_${k}.webm`); need.add(`${c}_${k}.webp`); }
    for (let i = 1; i <= TRAY_MAX; i++) need.add(`tray_${i}_${c}.webp`);
    for (let f = 1; f <= 5; f++) need.add(`face_${c}_${f}.webp`);
  }
  // 영상은 앱 실행에 필요한 파일이라 git 예외로 싣는다(tools/git-storage-policy.json)
  assert.deepEqual([...need].filter(f => !have.has(f)), []);
  assert.deepEqual([...have].filter(f => !need.has(f)), []);
  assert.equal(roomSrc('plate.webp'), '/assets/office3d/plate.webp');
  assert.equal(roomFace('yuzu', 2), '/assets/office3d/face_yuzu_2.webp');
  for (const b of BOT_ORDER) assert.ok(ROOM.friends[PAL[b].c], `${b}의 자리`);
});

test('고른 보기는 둘 가운데 하나다. 처음에는 3D 사무실이고, 저장된 값이 이상해도 3D 사무실이다', () => {
  assert.deepEqual([null, undefined, '', 'room', 'x', 'brief'].map(viewOf), ['room', 'room', 'room', 'room', 'room', 'brief']);
});

test('간략히 보기에는 방도 방의 그림도 없다. 3D 보기를 고르면 방이 서고 목록은 물러나며, 다시 바꾸면 그대로 돌아온다', () => {
  const m = mount();
  m.view.render(scene({ view: 'brief' }));
  assert.equal(m.one('.or-stage'), null);
  assert.equal(m.host.querySelectorAll('video').length, 0);
  assert.equal(m.one('[data-c="view:brief"]').getAttribute('aria-checked'), 'true');
  assert.equal(m.one('.o-list').hidden, false);
  m.one('[data-c="view:room"]').click();
  assert.deepEqual(m.sent.at(-1), { act: 'c', id: 'view:room' });
  m.view.render(scene());
  assert.ok(m.one('.or-stage'));
  assert.equal(m.one('.o-list').hidden, true);
  assert.equal(m.host.querySelectorAll('.or-who video').length, 6);
  assert.equal(m.one('.of-detail .pt img').src.includes('/assets/office3d/face_'), true, '자세히의 얼굴도 방 안의 친구다');
  m.view.render(scene({ view: 'brief' }));
  assert.equal(m.one('.or-stage').hidden, true);
  assert.equal(m.one('.o-list').hidden, false);
});

test('이름표는 봇마다 하나씩, 상태를 글로도 말한다. 누르면 그 봇을 고르고, 쟁반은 올린 일의 수와 함께 오늘 목록으로 간다', () => {
  const m = mount(), sc = scene({ sel: 'guard' });
  m.view.render(sc);
  for (const r of sc.rows) assert.equal(m.tag(r.bot).getAttribute('aria-label'), `${r.nick} ${r.name}, ${r.word}`);
  assert.equal(m.tag('guard').getAttribute('aria-current'), 'true');
  assert.equal(m.one('.or-tray .of-nm').textContent, '3');
  assert.match(m.one('.or-tray').getAttribute('aria-label'), /3가지/);
  m.tag('grant').click();
  assert.deepEqual(m.sent.at(-1), { act: 'c', id: 'bot:grant' });
  m.one('[data-c="today"]').click();
  assert.deepEqual(m.sent.at(-1), { act: 'c', id: 'today' });
});

test('다가가면 전체 보기 단추가 서고 다른 이름표는 탭 순서에서 빠진다. Esc와 단추가 물러나게 한다', () => {
  const m = mount();
  m.view.render(scene({ sel: 'grant' }));
  assert.equal(m.one('[data-c="far"]').hidden, true);
  m.tag('grant').click();
  assert.equal(m.one('[data-c="far"]').hidden, false);
  assert.equal(m.one('[data-c="far"]').textContent, T.far);
  assert.deepEqual(BOT_ORDER.filter(b => m.tag(b).tabIndex === 0), ['grant']);
  assert.ok(m.one('.of-keys').textContent.includes('Esc'));
  m.key('Escape', m.tag('grant'));
  assert.equal(m.one('[data-c="far"]').hidden, true);
  assert.ok(BOT_ORDER.every(b => m.tag(b).tabIndex === 0));
  m.tag('grant').click();
  m.one('[data-c="far"]').click();
  assert.equal(m.one('[data-c="far"]').hidden, true);
  assert.equal(m.sent.some(x => x.id === 'far'), false, '물러나기는 조정기에 보내지 않는다');
});

test('V는 어디서든 보기를 바꾸고, 보기 고르기의 좌우 화살표도 바꾼다. 다른 메뉴는 발치 줄을 펴고 Esc로 접는다', () => {
  const m = mount();
  m.view.render(scene());
  m.key('v', m.tag('guest'));
  assert.deepEqual(m.sent.at(-1), { act: 'c', id: 'view:brief' });
  m.key('ArrowLeft', m.one('[data-c="view:room"]'));
  assert.deepEqual(m.sent.at(-1), { act: 'c', id: 'view:brief' });
  const n = m.sent.length;
  m.key('ArrowRight', m.one('[data-c="view:room"]'));
  assert.equal(m.sent.length, n, '이미 고른 쪽으로는 보내지 않는다');
  const more = m.one('[data-c="more"]');
  more.click();
  assert.equal(m.one('.of').hasAttribute('data-more'), true);
  assert.equal(more.getAttribute('aria-expanded'), 'true');
  m.key('Escape', more);
  assert.equal(m.one('.of').hasAttribute('data-more'), false);
  more.click();
  const row = m.one('.mo-row'), sent = m.sent.length;
  m.key('j', row);
  m.key('ArrowDown', row);
  assert.equal(m.sent.length, sent, '편 메뉴 안에서는 뒤의 봇이 바뀌지 않는다');
  row.click();
  assert.equal(m.one('.of').hasAttribute('data-more'), false, '하나를 고르면 메뉴를 접는다');
  m.view.render(scene({ view: 'brief' }));
  assert.equal(m.one('[data-c="more"]'), null, '간략히에는 발치 줄이 늘 보여 단추가 없다');
});

test('출시판의 방에는 개발판 기능 목록의 글이 없고, 계정이 바뀌면 앞 계정의 말과 수와 카드가 남지 않는다', () => {
  const m = mount();
  m.view.render(scene({ release: true }, undefined, DEV));
  assert.equal(m.host.innerHTML?.includes(MARK) ?? m.host.textContent.includes(MARK), false);
  m.view.clear();
  assert.equal(m.host.querySelectorAll('.or-who video').length, 0);
  assert.equal([...m.host.querySelectorAll('.or-plate .t2, .or-bubble, .or-tray .of-nm')].map(x => x.textContent).join(''), '');
  assert.equal([...m.host.querySelectorAll('.or-plate')].some(x => x.getAttribute('aria-label')), false);
  assert.equal(m.host.querySelectorAll('.or-tray-pic img').length, 0);
  m.view.render(scene({ sel: 'money' }, { money: 1 }));
  assert.equal(m.one('.or-tray .of-nm').textContent, '1');
  assert.equal(m.host.querySelectorAll('.or-who video').length, 6);
  m.view.dispose();
});

test('좁은 판에서는 방의 이름표가 숨고 봇 줄이 대신한다. 다가간 동안은 고른 봇만 말한다', () => {
  const m = mount();
  m.view.render(scene({ sel: 'mkt' }));
  m.tag('mkt').click();
  m.view.render(scene({ sel: 'mkt' }));
  m.view.render(scene({ sel: 'design' }));
  const says = b => scene({ sel: b }).rows.find(r => r.bot === b).say;
  assert.equal([...m.host.querySelectorAll('.or-bubble.on')].map(x => x.textContent).join(), says('design'));
  m.view.render(scene({ narrow: true }));
  assert.equal(m.one('.or-ov').hidden, true);
  assert.equal(!!m.tag('guest').closest('[hidden]'), true);
  m.view.dispose();
});

/* 영상이 도는 방. 가짜 화면에는 영상이 없어 읽힌 정도와 재생만 흉내 낸다 */
function reel(ready = 4, calm = false) {
  const { window, document } = createMiniWindow({ width: 1440, height: 940 }), make = document.createElement.bind(document);
  document.createElement = tag => {
    const n = make(tag);
    if (tag === 'video') Object.assign(n, { readyState: ready, duration: 3, currentTime: 0, paused: true, ended: false, play() { n.paused = false; return Promise.resolve(); }, pause() { n.paused = true; }, load() {} });
    return n;
  };
  const room = createOfficeRoom(document, { btn: () => document.createElement('button'), reduced: () => calm });
  document.body.append(room.el);
  for (const k of ['clientWidth', 'clientHeight']) Object.defineProperty(room.el, k, { value: 1000 });   // 보이는 방이라야 영상이 돈다
  const put = (over, ui, more) => { const sc = { ...scene(ui), ...more }; for (const r of sc.rows) Object.assign(r, over[r.bot]); room.render(sc, { flat: false }); };
  const vids = c => [...room.el.querySelectorAll(`.or-who[data-c="${c}"] video`)];
  const now = c => vids(c).at(-1), covered = c => now(c).dispatchEvent(new window.Event('transitionend'));   // 맨 위의 영상이 다 스며들었다
  return { window, room, put, vids, now, covered };
}
const later = ms => new Promise(r => setTimeout(r, ms));

test('누른 친구의 반기는 몸짓은 영상을 읽는 사이에 다시 그려도 지워지지 않는다', () => {
  const made = [], { window, room, put, now } = reel(0);
  const doc = room.el.ownerDocument, make = doc.createElement;
  doc.createElement = tag => { const n = make(tag); if (tag === 'video') made.push(n); return n; };
  put({}, { sel: 'guard' });
  put({}, { sel: 'guest' });
  room.near();
  put({}, { sel: 'guest' });
  const joy = made.find(v => v.dataset.clip === 'joy' && v.src.includes('mongle'));
  assert.ok(joy);
  joy.readyState = 4;
  joy.dispatchEvent(new window.Event('loadeddata'));
  assert.equal(now('mongle'), joy);
  room.dispose();
});

test('소식은 일이 늘었을 때만이다. 사장님이 하나를 처리해 줄어들면 손을 들지 않고 수만 바뀐다', async () => {
  const { room, put, now, covered } = reel();
  const n = v => ({ guard: { state: 'check', n: v } });
  put(n(0));
  await later(3600);   // 여는 장면이 끝난 뒤
  put(n(4));
  assert.equal(now('solio').dataset.clip, 'alert');
  covered('solio');
  now('solio').onended(); now('solio').onended();
  assert.equal(now('solio').dataset.clip, 'idle');
  put(n(3));
  assert.equal(now('solio').dataset.clip, 'idle');
  room.dispose();
});

test('솔리오는 일하며 구르던 바퀴를 마치고 제자리에 왔을 때 다른 모습으로 바뀐다. 다른 친구는 바로 바뀐다', () => {
  const { room, now, put } = reel();
  const at = (guard, guest) => { put({ guard: { state: guard }, guest: { state: guest } }); room.run(); };
  at('work', 'work');
  const roll = now('solio');
  assert.deepEqual([roll.dataset.clip, now('mongle').dataset.clip, roll.loop], ['work', 'work', true]);
  at('check', 'check');
  assert.equal(now('mongle').dataset.clip, 'idle');
  assert.equal(now('solio'), roll, '구르던 한가운데서 바꾸지 않는다');
  assert.equal(roll.loop, false, '이번 바퀴가 마지막이다');
  roll.ended = true;
  roll.onended();
  assert.equal(now('solio').dataset.clip, 'idle');
  room.dispose();
});

test('틈틈이 일하는 친구는 돌아가며 하나씩이다. 첫날처럼 깨어 있는 친구가 모루뿐이면 모루가 이어서 그린다', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { room, put, now, covered } = reel(), clip = c => now(c).dataset.clip;
  const all = (state, over = {}) => put({ ...Object.fromEntries(BOT_ORDER.map(b => [b, { state, n: 0 }])), ...over });
  const wait = () => t.mock.timers.tick(13100), done = c => { covered(c); for (let i = 0; i < 4 && !now(c).loop; i++) now(c).onended(); covered(c); };
  all('rest', { design: { state: 'off', n: 0 } });
  t.mock.timers.tick(6000);
  for (let i = 0; i < 3; i++) {
    if (clip('moru') !== 'work') wait();
    assert.equal(clip('moru'), 'work', `${i + 1}번째 연습`);
    assert.equal(clip('noya'), 'sleep', '쉬는 친구는 깨우지 않는다');
    done('moru');
    assert.equal(clip('moru'), 'idle');
  }
  all('rest', { design: { state: 'off', n: 0 }, mkt: { state: 'done', n: 0 } });
  done('noya');   // 끝냈다고 뛴 몸짓이 끝난 뒤
  wait();
  assert.equal(clip('noya'), 'work', '둘이 깨어 있으면 방금 한 모루 말고 노야 차례다');
  room.dispose();
});

/* 진짜 브라우저의 두 버릇. 되감으면 그 자리에서 준비 상태가 1로 내려가고 loadeddata는 처음 한 번만 온다. 되풀이를 켜면 ended가 꺼진다 */
function likeBrowser(v, window) {
  let t = 0, over = false;
  v.readyState = 4;
  Object.defineProperty(v, 'currentTime', { get: () => t, set(x) { t = x; over = false; v.readyState = 1; } });
  Object.defineProperty(v, 'ended', { get: () => over && !v.loop });
  v.dispatchEvent(new window.Event('loadeddata'));
  return () => { if (v.loop) return; t = v.duration; over = true; v.paused = true; v.onended?.(); };   // 끝까지 돌았다
}

test('몸짓이 끝나면 이미 불러 둔 영상으로도 돌아온다. 되감는 동안 준비 상태가 내려가도 기다리다 멈추지 않는다', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { window, room, put, now } = reel(0), made = [], doc = room.el.ownerDocument, make = doc.createElement;
  doc.createElement = tag => { const n = make(tag); if (tag === 'video') made.push(n); return n; };
  const take = (c, name) => made.filter(v => v.dataset.clip === name && v.src.includes(c)).at(-1), end = {}, load = (c, name) => { end[name] = likeBrowser(take(c, name), window); };
  // 점검 봇이 일하던 중에 사무실을 열고, 여는 장면 바로 앞에서 점검이 끝난다
  put({ guard: { state: 'work', n: 4 } });
  load('solio', 'work');
  t.mock.timers.tick(600);
  put({ guard: { state: 'check', n: 4 } });
  load('solio', 'idle');
  t.mock.timers.tick(700);   // 오늘 올린 일을 한 번 보이는 몸짓이 같은 영상에 걸린다
  end.work();
  assert.deepEqual([now('solio').dataset.clip, now('solio').paused], ['idle', false]);
  room.dispose();
});

test('일하던 모습이 막 끝난 순간 다시 일이 시작되면 이어서 일한다', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { window, room, put, now } = reel(0), n = { state: 'check', n: 1 };
  put({ guest: n });
  likeBrowser(now('mongle'), window);
  const doc = room.el.ownerDocument, made = [], make = doc.createElement;
  doc.createElement = tag => { const x = make(tag); if (tag === 'video') made.push(x); return x; };
  t.mock.timers.tick(1200);
  const work = made.find(v => v.dataset.clip === 'work' && v.src.includes('mongle')), end = likeBrowser(work, window);
  assert.equal(now('mongle'), work);
  t.mock.timers.tick(1600);
  end();   // 쉬는 영상을 다시 불러오는 중이다
  put({ guest: { state: 'work', n: 1 } });
  assert.deepEqual([now('mongle').dataset.clip, now('mongle').paused, now('mongle').loop], ['work', false, true]);
  room.dispose();
});

test('스며드는 도중에 또 바뀌면 다 덮인 뒤에 이어서 바꾼다. 친구가 비치지 않게 맨 위 바로 아래에는 늘 다 보이는 영상이 있다', () => {
  const { room, put, vids, now, covered } = reel(), clips = c => vids(c).map(v => v.dataset.clip);
  const rest = Object.fromEntries(BOT_ORDER.map(b => [b, { state: 'rest', n: 0 }]));
  put(rest, { sel: 'mkt' }); room.run();
  const go = (state, n, sel = 'mkt') => put({ ...rest, money: { state, n } }, { sel });
  assert.deepEqual(clips('yuzu'), ['sleep']);
  go('done', 0);
  assert.deepEqual(clips('yuzu'), ['sleep', 'idle'], '여는 장면에서는 소식이 아니라 바탕 모습만 바뀐다');
  go('work', 0);
  assert.deepEqual(clips('yuzu'), ['sleep', 'idle'], '아직 스며드는 중이다');
  covered('yuzu');
  assert.deepEqual(clips('yuzu'), ['idle', 'work'], '다 덮인 영상 위에 다음 모습이 스며든다');
  go('rest', 0); go('done', 0);
  covered('yuzu');
  assert.deepEqual(clips('yuzu'), ['work', 'idle'], '그 사이에 두 번 바뀌었으면 마지막 모습 하나로 간다');
  covered('yuzu');
  assert.deepEqual([clips('yuzu'), now('yuzu').paused], [['idle'], false]);
  room.dispose();
});

test('앞의 영상은 화면에서 먼저 빼고 파일은 조금 뒤에 놓는다. 한순간에 놓으면 그려져 있던 한 장이 하얗게 칠해져 친구 둘레가 번쩍인다', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { room, put, now, covered } = reel(), gone = [], watch = v => { const off = v.removeAttribute.bind(v); v.removeAttribute = k => { gone.push([v.dataset.clip, k]); off(k); }; return v; };
  put({ money: { state: 'rest', n: 0 } }); room.run();
  const before = watch(now('yuzu'));
  put({ money: { state: 'done', n: 0 } });
  const after = watch(now('yuzu'));
  covered('yuzu');
  assert.deepEqual([before.isConnected, before.paused, gone], [false, true, []], '화면에서는 빠졌고 파일은 아직 쥐고 있다');
  t.mock.timers.tick(500);
  assert.deepEqual(gone, [['sleep', 'src']]);
  room.clear();   // 계정이 바뀌어 방을 비울 때도 놓는 것을 잊지 않는다
  assert.equal(after.isConnected, false);
  t.mock.timers.tick(500);
  assert.deepEqual(gone, [['sleep', 'src'], ['idle', 'src']]);
  room.dispose();
});

test('솔리오는 일하는 모습으로 다 바뀐 뒤에 구르기 시작하고, 구르기를 마치면 첫 장의 제자리에서 다음 모습으로 넘어간다', () => {
  const { room, put, now, covered } = reel(), at = (guard, guest) => put({ guard: { state: guard, n: 0 }, guest: { state: guest, n: 0 } });
  at('rest', 'rest'); room.run();
  at('work', 'work');
  const roll = now('solio');
  assert.deepEqual([roll.dataset.clip, roll.paused, now('mongle').paused], ['work', true, false], '스며드는 동안 구르면 공이 둘로 비친다. 다른 친구는 바로 움직인다');
  at('work', 'work'); room.run();
  assert.deepEqual([now('solio') === roll, roll.paused], [true, true], '그 사이에 다시 그리거나 창 크기가 바뀌어도 기다린다');
  covered('solio');
  assert.equal(roll.paused, false);
  at('rest', 'rest');
  roll.currentTime = 2.96; roll.paused = roll.ended = true;
  roll.onended();
  assert.deepEqual([now('solio').dataset.clip, roll.currentTime], ['sleep', 0]);
  room.dispose();
});

test('다 스며들기 전에 또 바뀌면 첫 장에서 기다리던 솔리오는 구르지 않고 넘어가고, 도로 일로 돌아오면 이어서 구른다', () => {
  const { room, put, now, covered } = reel(), at = state => put({ guard: { state, n: 0 } });
  at('rest'); room.run();
  at('work');
  const roll = now('solio');
  at('rest');
  covered('solio');
  assert.deepEqual([now('solio').dataset.clip, roll.paused], ['sleep', true]);
  covered('solio');
  at('work');
  const again = now('solio');
  at('rest'); at('work');
  assert.equal(again.paused, true);
  covered('solio');
  assert.deepEqual([now('solio') === again, again.dataset.clip, again.paused], [true, 'work', false]);
  room.dispose();
});

test('깨어 있는 몸짓끼리는 짧게 바뀌고, 눕거나 일어날 때만 천천히 스며든다. 고개를 든 얼굴과 숙인 얼굴이 오래 겹치면 눈이 넷으로 비친다', () => {
  const { room, put, now, covered } = reel(), at = state => { put({ grant: { state, n: 0 } }); const v = now('bito'); covered('bito'); return `${v.dataset.clip}${v.classList.contains('nap') ? ' 천천히' : ''}`; };
  at('work'); room.run();
  assert.deepEqual(['done', 'work', 'rest', 'done'].map(at), ['idle', 'work', 'sleep 천천히', 'idle 천천히']);
  const css = fs.readFileSync(new URL('../renderer/solio-office.css', import.meta.url), 'utf8'), sec = re => Number(css.match(re)?.[1]);
  const quick = sec(/\.or-who video\{[^}]*transition:opacity ([\d.]+)s/), slow = sec(/\.or-who video\.nap\{transition-duration:([\d.]+)s\}/);
  assert.ok(quick <= 0.12 && slow >= 0.25, `${quick} ${slow}`);
  room.dispose();
});

test('비토와 모루는 일로 돌아갈 때 앞을 보는 자세와 가까운 장부터 튼다. 첫 장부터 틀면 고개가 한 번에 떨어진다', () => {
  const { room, put, now, covered } = reel(), CS = ['bito', 'moru', 'yuzu'], at = state => { put({ grant: { state, n: 0 }, design: { state, n: 0 }, money: { state, n: 0 } }); const t = CS.map(c => now(c).currentTime); CS.forEach(covered); return t; };
  at('done'); room.run();
  assert.deepEqual([at('work'), at('done')], [[2.6, 2.8, 0], [0, 0, 0]]);
  room.dispose();
});

test('자리에서 한 번 일하는 비토는 앞을 보는 장의 남은 조각에 이어 온전한 한 바퀴를 마치고 제자리로 돌아온다', () => {
  const { room, put, now, covered } = reel(), done = { grant: { state: 'done', n: 0 } };
  put(done); room.run();
  put(done, {}, { act: { bot: 'grant', clip: 'work', key: '1' } });
  const v = now('bito'), lap = () => { v.paused = v.ended = true; v.onended(); v.ended = false; return [now('bito').dataset.clip, v.currentTime]; };
  assert.deepEqual([v.dataset.clip, v.loop, v.currentTime], ['work', false, 2.6]);
  covered('bito');
  assert.deepEqual([lap(), lap()[0]], [['work', 0], 'idle'], '첫 바퀴는 0.4초짜리 조각이다. 거기서 끝내면 일하는 모습이 깜빡이고 만다');
  room.dispose();
});

test('움직임 줄이기에서는 일하는 친구가 늘 첫 장에 서 있다. 창 크기가 바뀌어도 자세가 달라지지 않는다', () => {
  const { room, put, now } = reel(4, true), at = state => put({ grant: { state, n: 0 }, design: { state, n: 0 } }), t = () => ['bito', 'moru'].map(c => `${now(c).dataset.clip} ${now(c).currentTime} ${now(c).paused}`);
  at('done'); room.run();
  at('work');
  const first = t(); room.run();
  assert.deepEqual([first, t()], [['work 0 true', 'work 0 true'], ['work 0 true', 'work 0 true']]);
  room.dispose();
});

test('솔리오가 구르던 바퀴를 마치는 사이에 상태가 또 바뀌면 마지막 상태의 모습으로 선다', () => {
  const { room, put, now, covered } = reel(), at = state => put({ guard: { state, n: 0 } });
  at('work'); room.run();
  const roll = now('solio');
  at('done'); at('rest');
  assert.equal(now('solio'), roll);
  roll.ended = true;
  roll.onended();
  covered('solio');
  assert.equal(now('solio').dataset.clip, 'sleep');
  room.dispose();
});

test('3D 보기의 자세히 판은 오늘 목록에 올린 일이 업무 강도보다 먼저 오고 몇 가지인지를 「지금」 줄에서 되풀이하지 않는다. 간략히와 올린 일이 없는 봇은 그대로다', () => {
  const t = tally({ guard: 1 });
  t.bots.guard.ids = [{ id: 'pc:1', title: '내 PC 보안 확인하기' }];
  const at = ui => { const m = mount(); m.view.render(officeScene({ tally: t, guard: GUARD, grant: GRANT, dev: null, ui: { view: 'room', ...ui }, now: NOW, tz: -540 })); const d = m.one('.of-detail'); return { secs: [...d.querySelectorAll('.d-sec > h3 > b')].map(x => x.textContent), did: [...d.querySelectorAll('.j-meta dt')].map(x => x.textContent).includes(T.did) }; };
  const room = at({ sel: 'guard' }), brief = at({ sel: 'guard', view: 'brief' }), none = at({ sel: 'grant' });
  assert.deepEqual(room, { secs: [T.listed, T.lv, T.journal], did: false });
  assert.deepEqual(brief, { secs: [T.lv, T.listed, T.journal], did: true });
  assert.deepEqual(none, { secs: [T.lv, T.journal], did: true });
});

test('낮은 창에서는 제목이 한 줄로 서고, 뒷줄 친구의 머리는 어느 창에서나 제목 아래에 남는다', () => {
  // [창 너비, 방 높이]: 방 높이는 앱 창에서 위아래 줄을 뺀 값이다
  for (const [w, h] of [[1536, 705], [1440, 589], [1366, 617], [1280, 529], [960, 569]]) assert.equal(lowRoom(w, h), true, `${w}x${h}`);
  for (const [w, h] of [[1920, 922], [1440, 821], [1280, 689]]) assert.equal(lowRoom(w, h), false, `${w}x${h}`);
  for (const [w, h] of [[1920, 922], [1536, 705], [1440, 589], [1366, 617], [1280, 529], [900, 369], [2560, 900]]) {
    const H = roomHeight(w, h);
    assert.ok(H >= h, `${w}x${h} 방이 자리를 채운다`);
    for (const c of CHARS) assert.ok(h - H + ROOM.friends[c].top[1] * H > 64, `${w}x${h} ${c}`);
  }
});

test('세로로 긴 창에서도 몽글의 이름표부터 노야의 팻말까지 함께 보이고, 평소 창의 방은 움직이지 않는다', () => {
  const [pw, ph] = ROOM.size, see = (w, h) => { const W = roomHeight(w, h) * pw / ph, x = roomLeft(w, W); return { W, x, from: -x / W, to: (w - x) / W }; };
  for (const [w, h] of [[1920, 922], [1440, 821], [1440, 800], [1280, 689], [2560, 900]]) { const v = see(w, h); assert.equal(v.x, Math.min(0, (w - v.W) * 0.55), `${w}x${h}`); }
  // 팻말은 놀랄 때 0.912까지, 이름표는 0.147부터 선다
  for (const [w, h] of [[1440, 996], [1200, 800], [1500, 1020], [1600, 1100]]) { const v = see(w, h); assert.ok(v.from <= 0.147 && v.to >= 0.912, `${w}x${h} ${v.from.toFixed(3)}~${v.to.toFixed(3)}`); }
  // 다 담지 못하는 창에서는 양쪽을 고르게 접는다
  const v = see(1280, 980); assert.ok(Math.abs((v.from - 0.142) - (0.921 - v.to)) < 1e-9);
});

test('저녁의 방: 낮 영상은 다 어두워진 뒤에 멈추고, 사무실에서는 잠든 친구를 깨우지 않는다. 오늘 화면에서는 부르면 대답한다', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const bare of [false, true]) {
    const { window, document } = createMiniWindow({ width: 1440, height: 940 }), make = document.createElement.bind(document), picked = [];
    document.createElement = tag => { const n = make(tag); if (tag === 'video') Object.assign(n, { readyState: 4, duration: 3, currentTime: 0, paused: true, play() { n.paused = false; return Promise.resolve(); }, pause() { n.paused = true; }, load() {} }); return n; };
    const room = createOfficeRoom(document, { btn: () => document.createElement('button'), bare, onPick: b => picked.push(b), onTray: () => picked.push('tray') });
    document.body.append(room.el);
    for (const k of ['clientWidth', 'clientHeight']) Object.defineProperty(room.el, k, { value: 1000 });
    const world = room.el.querySelector('.or-world');
    world.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 1000 });
    const mid = ([x0, y0, x1, y1]) => ({ clientX: (x0 + x1) * 500, clientY: (y0 + y1) * 500 });
    const tap = box => world.dispatchEvent(Object.assign(new window.Event('click', { bubbles: true }), mid(box)));
    const seat = ROOM.hit.find(([c]) => c === 'mongle')[1], draw = eve => room.render({ ...scene(), eve }, { flat: false });
    const day = () => [...room.el.querySelectorAll('.or-who video')].some(v => !v.paused), night = () => room.el.querySelector('.or-eve video');
    draw(false);
    assert.equal(night(), null, '저녁이 오기 전에는 저녁 그림을 읽지 않는다');
    assert.equal(room.hit(mid(seat)), 'guest');
    draw(true);
    assert.deepEqual([day(), night().paused], [true, false], '어두워지는 동안에는 둘 다 돈다');
    t.mock.timers.tick(5000);
    assert.equal(day(), false);
    tap(seat); tap(ROOM.tray.hit);
    assert.deepEqual(picked, bare ? ['guest'] : [], '저녁에는 쟁반도 누르지 않는다');
    draw(false);
    t.mock.timers.tick(5000);
    assert.deepEqual([day(), night().paused], [true, true], '날이 밝으면 낮의 방이 다시 돈다');
    room.dispose();
  }
});

test('벽 선반의 물건은 그날을 글로 말하고, 누르면 그 물건을 연다. 모르는 물건은 세우지 않는다', () => {
  const { window, document } = createMiniWindow({ width: 1440, height: 940 }), opened = [];
  const room = createOfficeRoom(document, { btn: () => document.createElement('button'), bare: true, onKeep: k => opened.push(k) });
  document.body.append(room.el);
  const id = Object.keys(ROOM.shelf.keeps)[0], keep = { id, thing: '', when: '처음 보낸 견적', date: '12월 22일' };
  room.render({ ...scene(), keeps: [keep, { ...keep, id: 'nope' }] }, { flat: false });
  const all = [...room.el.querySelectorAll('.or-keep')];
  assert.deepEqual(all.map(n => [n.dataset.keep, n.getAttribute('aria-label')]), [[id, '처음 보낸 견적, 12월 22일']]);
  all[0].dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.deepEqual(opened, [id]);
  room.render({ ...scene(), keeps: [keep], focus: true }, { flat: false });
  assert.equal(all[0].tabIndex, -1, '친구에게 다가간 동안은 뒤의 선반에 초점이 가지 않는다');
  room.render({ ...scene(), keeps: [keep] }, { flat: false });
  assert.equal(all[0].tabIndex, 0);
  room.render({ ...scene(), keeps: [] }, { flat: false });
  assert.equal(room.el.querySelectorAll('.or-keep').length, 0, '되돌려 없어진 것은 선반에서도 내려간다');
  room.dispose();
  // 누를 곳이 없는 방(사무실)에서는 단추가 아니라 그날을 말하는 그림이다
  const still = createOfficeRoom(document, { btn: () => document.createElement('button') });
  document.body.append(still.el);
  still.render({ ...scene(), keeps: [keep] }, { flat: false });
  assert.deepEqual([...still.el.querySelectorAll('.or-keep')].map(n => [n.tagName, n.getAttribute('role'), n.getAttribute('aria-label')]), [['DIV', 'img', '처음 보낸 견적, 12월 22일']]);
  still.dispose();
});
