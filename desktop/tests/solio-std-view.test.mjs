// 솔리오 표준의 얼굴을 화면의 글로 바꾸는 자리(renderer/solio-std-view.mjs)와 화면 쪽 다리(renderer/solio-std-bridge.mjs).
// 까닭의 문장과 얼굴의 칸은 본체의 것(src/standard)을 그대로 쓴다. 그래서 본체가 칸을 바꾸면 여기서 먼저 걸린다. 바깥으로 나가는 연결은 하나도 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { STD_RESTART, stdDoor, stdMood, stdCure, readStandard, stdMark, stdWorse, stdSources, stdReply, stdDone, stdHead, stdLines } from '../renderer/solio-std-view.mjs';
import { createStdBridge } from '../renderer/solio-std-bridge.mjs';
import { buildTodayModel, fromStandard, validateItem, FINE_STATES } from '../renderer/solio-today-list.mjs';
import { officeScene } from '../renderer/solio-office-model.mjs';

const require = createRequire(import.meta.url);
const { A, MIN, HOUR, T0, home, sweep, world, cut, wait } = require('./standard/세상.cjs');
const { WHY, sayOf } = require('../src/standard/solio-why.cjs'), loadCards = require('../src/cards/index.cjs');
test.after(sweep);

const NOW = T0, M1 = 'a'.repeat(20), M2 = 'b'.repeat(20);
const why = (key, more = {}) => sayOf({ key, words: { name: '내 사이트', where: '내 사이트' }, ...more });
const item = (over = {}) => ({ key: 'u1', mark: M1, state: 'fine', call: 0, needs: false, say: { title: '내 가게가 잘 열립니다', line: null, rows: [['주소', 'shop.example.com']] }, value: {}, at: NOW - 5 * MIN, yours: false, note: null, why: null, button: null, undo: false, ...over });
const down = (over = {}) => item({ state: 'ready', call: 2, needs: true, button: '사이트 열기', say: { title: '내 가게가 열리지 않습니다', line: '서버가 오류로 답합니다.', rows: [] }, ...over });
/* 건의 수는 엔진이 세는 대로 센다 */
const face = (over = {}) => {
  const items = over.items || [], n = f => items.filter(f).length;
  return { id: 'site-watch', name: '내 사이트', bot: 'guard', place: 'today', ok: !over.why, state: over.why ? 'stopped' : 'done', why: null, note: null, need: null, door: 'visits', reads: [], progress: null, start: '지금 모두 점검', mine: null, rev: 1, back: null, items,
    left: n(i => i.needs), missed: n(i => i.state === 'stopped' && !i.needs), passed: n(i => i.state === 'skip'), blind: n(i => i.state === 'blind'), at: NOW - 5 * MIN, day: '2026-12-24', next: NOW + 3 * HOUR, rest: false, open: null, ...over };
};
const listOf = (f, more) => fromStandard({ snap: { ok: true, faces: [].concat(f) }, ...more }, NOW);
/* 화면에 서는 글에는 가운뎃점과 줄표, 빈자리가 남지 않는다 */
const plainWords = (t, at) => { assert.equal(typeof t, 'string', at); assert.doesNotMatch(t, /[·—–]|undefined|null|NaN|\{|\s{2}|\.\./, `${at}: ${t}`); };
const textsOf = i => [i.title, i.line, i.detail.head, i.detail.lead, i.detail.note, ...i.detail.facts, ...i.detail.table.flat(), ...i.detail.acts.map(a => a.label)];

test('얼굴의 때는 하나다. 사장님이 풀어 주실 것이 먼저이고, 기다리면 풀리는 것은 급한 일을 가리지 않는다', () => {
  const table = [
    ['stop', { why: why('BROKEN'), items: [down()] }], ['stop', { why: why('REFUSED', { until: null }), rest: true }],
    ['call', { items: [down()], why: why('OFFLINE', { until: NOW + MIN }) }], ['call', { items: [down()], state: 'working' }], ['call', { items: [down()], rest: true }],
    ['work', { state: 'working', at: null }], ['ok', { state: 'working', items: [item()] }],
    ['rest', { rest: true }], ['need', { rest: true, need: { say: '내 사이트 주소', word: '주소 적기 전', do: null } }], ['need', { at: null, need: { say: '내 사이트 주소', word: '주소 적기 전', do: null } }],
    ['wait', { why: why('OFFLINE', { until: NOW + MIN }) }], ['wait', { why: why('SLOW', { tap: true }) }], ['wait', { why: why('CLOSING') }],
    ['miss', { items: [item(), item({ key: 'u2', state: 'stopped', why: why('SLOW', { until: NOW + MIN }) })] }], ['never', { at: null, next: null }],
    ['due', { next: NOW - 5 * MIN }], ['ok', { next: NOW - MIN }], ['pass', { items: [item({ state: 'skip', undo: true })] }], ['ok', { items: [item()] }], ['ok', {}],
  ];
  for (const [mood, over] of table) assert.equal(stdMood(face(over), NOW), mood, JSON.stringify(over).slice(0, 160));
});

test('까닭 스물한 가지 어느 것으로 멈춰도, 오늘에 서는 줄에는 누르실 것이 하나 있고 줄의 계약을 지킨다', () => {
  for (const [key, w] of Object.entries(WHY)) {
    for (const until of [null, NOW + 5 * MIN]) {
      const f = face({ why: why(key, { until }), items: [item()] }), { items } = listOf(f), waits = f.why.waits || w.turn === 'wait';
      assert.equal(items.length, waits ? 0 : 1, `${key} ${until}`);
      for (const i of items) {
        assert.deepEqual(validateItem(i), [], key); assert.equal(i.title, '내 사이트 점검이 멈춰 있습니다'); assert.equal(i.line, f.why.say);
        assert.deepEqual(i.detail.acts.map(a => [a.id, a.go, a.disabled]), [['cure', true, false]], key); assert.equal(i.detail.acts[0].label, f.why.button);
        for (const t of textsOf(i)) plainWords(t, key);
      }
    }
    // 같은 까닭이 건 하나에 붙었을 때
    const one = down({ why: why(key, { until: w.again ? NOW + MIN : null }), button: null }), { items: [i] } = listOf(face({ items: [one] }));
    assert.deepEqual(validateItem(i), [], key); assert.deepEqual(i.detail.acts.map(a => a.id), ['cure', 'skip'], key); assert.equal(i.detail.acts[0].go, true);
    for (const t of textsOf(i)) plainWords(t, key);
  }
});

test('까닭을 푸는 단추는 정말 푸는 자리로 간다. 열 자리가 없으면 다시 해 보는 단추다', () => {
  const run = (key, over = {}) => stdCure(face(over), why(key)).run, retry = { std: { do: 'answer', what: 'retry', id: 'site-watch' } };
  for (const key of ['SIGN_IN', 'NEED', 'BAD_FILE', 'BAD_VALUE', 'RECONNECT', 'FULL', 'UNSURE']) { assert.deepEqual(run(key), { open: { kind: 'room', key: 'visits' } }, key); assert.deepEqual(run(key, { door: null }), retry, key + ' 방 없음'); }
  for (const key of ['DISK', 'SWITCHED', 'CHANGED', 'GONE', 'REFUSED', 'OURS', 'OFFLINE']) assert.deepEqual(run(key), retry, key);
  assert.deepEqual(run('PLAN'), { open: { kind: 'shop-plan' } }); assert.deepEqual(run('NEWER'), { open: { kind: 'aside', key: 'settings', focus: 'update' } });
  // 적으실 자리가 카드의 자리와 다르면 까닭이 알려 준 자리가 먼저다. 모르는 이름이면 지어내지 않는다
  const at = door => stdCure(face(), { ...why('NEED'), door }).run; assert.deepEqual([at('settings'), at('nowhere')], [{ open: { kind: 'aside', key: 'settings' } }, retry]);
  const f = face({ why: why('BROKEN') }), first = stdCure(f, f.why), asking = stdCure(f, f.why, { asking: true });
  assert.deepEqual([first.run, first.consent, asking.consent], [{ std: { do: 'answer', what: 'restart', id: 'site-watch', ask: true } }, null, STD_RESTART], '새로 시작은 한 번 여쭙고 한다');
  assert.equal(stdDoor('nowhere'), null); assert.equal(stdDoor('constructor'), null); assert.equal(stdDoor(null), null);
});

test('건 하나의 줄: 급한 것이 문의보다 앞이고, 나갔는지 모르는 건은 멈춤 줄 없이 스스로 여쭙는다', () => {
  const [hot] = listOf(face({ items: [down()] })).items, [soon] = listOf(face({ items: [down({ call: 1 })] })).items;
  assert.deepEqual([hot.rank, soon.rank, hot.id, hot.row], [95, 606, 'check:site-watch:u1', 'check:site-watch:u1']);
  assert.deepEqual(hot.detail.acts.map(a => [a.label, a.kind, a.ends, a.undo, a.go]), [['사이트 열기', 'do', false, false, true], ['이 문제는 넘기기', 'skip', true, true, false]]);
  assert.deepEqual(hot.detail.acts.map(a => a.run), [{ std: { do: 'press', id: 'site-watch', seen: M1 } }, { std: { do: 'answer', what: 'skip', id: 'site-watch', seen: M1 } }]);
  assert.notEqual(hot.fp, soon.fp, '더 나빠지면 다른 줄로 본다');
  const ask = face({ why: why('UNSURE'), items: [down({ state: 'unsure', button: null })] }), rows = listOf(ask).items;
  assert.deepEqual([rows.length, rows[0].rank, rows[0].detail.acts.map(a => a.label)], [1, 95, ['나갔습니다', '나가지 않았습니다']]);
  const [doing] = listOf(face({ items: [down({ state: 'doing', button: null })] })).items;
  assert.deepEqual(doing.detail.acts.map(a => [a.label, a.busy, a.disabled]), [['하는 중', true, false], ['이 문제는 넘기기', false, true]]);
  const [odd] = listOf(face({ items: [down({ button: null })] })).items; assert.deepEqual(odd.detail.acts.map(a => a.run)[0], { open: { kind: 'room', key: 'visits' } }, '단추가 없는 건은 제 방을 연다');
  const [bare] = listOf(face({ door: null, items: [down({ button: null, say: null })] })).items; assert.deepEqual([bare.title, bare.detail.acts.map(a => a.id)], ['내 사이트', ['skip']]);
  assert.deepEqual(listOf(face({ place: 'office', items: [down()], why: why('BROKEN') })).items.map(i => i.id), ['check:site-watch:stop'], '사무실에 서는 기능은 멈췄을 때만 오늘에 선다');
  assert.equal(listOf(face({ door: 'subs', items: [down()] })).items[0].acct, true, 'AI 계정 이야기는 그 묶음으로 간다');
  // 열쇠에 못 쓰는 글자와 긴 제목도 계약을 지킨다
  const [long] = listOf(face({ items: [down({ key: 'C:\\일감/폴더', say: { title: '가나다라 '.repeat(20), line: null, rows: [] } })] })).items; assert.deepEqual(validateItem(long), []);
});

test('괜찮은 것 판: 얼굴마다 한 줄이 서고, 시작하지 않은 것과 넘기신 것은 괜찮은 것의 수에 세지 않는다', () => {
  const said = over => { const [r] = listOf(face(over)).fine; assert.ok([...FINE_STATES, 'unset'].includes(r.state)); for (const t of [r.say, r.more]) plainWords(t, r.state); return [r.state, r.say, r.more]; };
  assert.deepEqual(said({ items: [item()] }), ['ok', '', '']);
  assert.deepEqual(said({ items: [item(), item({ key: 'u2', state: 'blind' })] }), ['ok', '', '1가지는 점검으로 볼 수 없습니다.']);
  assert.deepEqual(said({ items: [down()] }), ['listed', '', '']); assert.deepEqual(said({ why: why('BROKEN') }), ['listed', '', '']);
  assert.deepEqual(said({ items: [item({ state: 'skip', undo: true })] }), ['listed', '넘겨 두신 것 1', '']);
  assert.deepEqual(said({ at: null, need: { say: '내 사이트 주소', word: '주소 적기 전', do: null } }), ['unset', '주소 적기 전', '']);
  const before = door => listOf(face({ at: null, need: { say: '한 줄 소개', word: '소개 적기 전', do: null, door } })).fine[0].open; assert.deepEqual([before('settings'), before(null)], [{ kind: 'aside', key: 'settings' }, { kind: 'room', key: 'visits' }], '적으실 자리로 연다');
  assert.deepEqual([said({ rest: true })[1], said({ at: null, next: null })[1], said({ state: 'working', at: null })[1], said({ next: NOW - HOUR })[1]], ['쉬는 중', '점검 전', '확인하는 중', '다시 볼 차례']);
  assert.deepEqual(said({ why: why('OFFLINE', { until: NOW + MIN }) }), ['unsure', '', '인터넷이 끊겨 있습니다. 이어지면 저절로 다시 합니다.']);
  const lost = item({ key: 'u2', state: 'stopped' }), soon = { next: NOW + 5 * MIN };
  assert.deepEqual(said({ ...soon, items: [item(), lost] }), ['unsure', '', '1가지를 보지 못했습니다. 잠시 뒤 저절로 다시 봅니다.']); assert.equal(said({ ...soon, items: [lost] })[2], '잠시 뒤 저절로 다시 봅니다.');
  assert.deepEqual([said({ next: NOW + 3 * HOUR, items: [lost] })[2], said({ next: null, items: [lost] })[2]], ['오늘 오후 6시에 저절로 다시 봅니다.', '다시 점검하시면 그때 봅니다.'], '한참 뒤면 그 때를 말하고, 누르실 때만 도는 기능이면 기다리시라고 하지 않는다');
  // 쉬는 중에 손수 누르셨다가 보지 못한 것도 말한다. 저절로 다시 보지는 않는다
  const resting = over => said({ rest: true, next: null, ...over });
  assert.deepEqual([resting({ items: [item(), lost] }), resting({ items: [lost] }), resting({ items: [item()], why: why('OFFLINE', { tap: true }) }), resting({ items: [item()] })],
    [['unset', '쉬는 중', '1가지를 보지 못했습니다. 다시 점검하시면 그때 봅니다.'], ['unset', '쉬는 중', '이번에는 보지 못했습니다. 다시 점검하시면 그때 봅니다.'], ['unset', '쉬는 중', '인터넷이 끊겨 아직 하지 않았습니다. 이어지면 다시 눌러 주세요.'], ['unset', '쉬는 중', '']]);
  // 저장 파일의 소식은 방을 여시지 않아도 여기에 선다. 멈춘 기능의 소식은 오늘 목록의 줄이 한다
  const news = '읽지 못한 1건은 지우지 않고 따로 두었습니다.', broken = { why: why('BROKEN'), note: news };
  assert.deepEqual([said({ items: [item()], note: news }), said({ items: [item(), item({ key: 'u2', state: 'blind' })], note: news })[2]], [['ok', '', news], '1가지는 점검으로 볼 수 없습니다. ' + news]); assert.deepEqual([said(broken)[2], listOf(face(broken)).items[0].detail.note], ['', news]);
  assert.deepEqual(listOf(face({ place: 'hidden' })), { fine: [], well: [], items: [] }); assert.deepEqual(listOf(face({ place: 'office' })).fine, []);
  for (const snap of [null, undefined, {}, { ok: false, code: 'SIGN_IN_REQUIRED' }, { faces: [null, 7, {}, { ok: false }] }]) assert.deepEqual(readStandard(snap), { rows: [], fine: [], well: [] });
});

test('오늘 장면: 표준의 줄은 목록의 넘기기를 달지 않고, 괜찮은 것 판과 사무실의 수에 저절로 선다', () => {
  const build = (f, more = {}) => buildTodayModel({ std: { snap: { ok: true, faces: [].concat(f) }, state: 'ready', ...more }, now: NOW });
  const stopped = build(face({ why: why('BROKEN') })), acts = m => m.scene.controls.filter(c => c.slot === 'act').map(c => c.label);
  assert.deepEqual(acts(stopped), ['새로 시작'], '멈춘 기능은 넘길 수 없다');
  const asking = build(face({ why: why('BROKEN') }), { ask: 'site-watch' }); assert.deepEqual(acts(asking), ['새로 시작', '그만두기']);
  assert.deepEqual(asking.resolve('ok:check:site-watch:stop:cure').act.run.std, { do: 'answer', what: 'restart', id: 'site-watch', ask: true });
  const two = build([face({ items: [down()] }), face({ id: 'fresh-card', name: '새 기능', bot: 'money', items: [item(), item({ key: 'u2', state: 'blind' })] })]);
  assert.deepEqual(acts(two), ['사이트 열기', '이 문제는 넘기기']); assert.deepEqual([two.tally.bots.guard.m, two.tally.bots.money.k, two.tally.total.now], [1, 1, 1]);
  assert.equal(two.rowOf.get('check:site-watch:u1'), 'check:site-watch:u1'); assert.ok(two.fine.has('check:fresh-card:u1') && two.fine.has('fresh-card') && !two.fine.has('check:site-watch:u1'));
  const fine = buildTodayModel({ std: { snap: { ok: true, faces: [face({ items: [item()] }), face({ id: 'fresh-card', name: '새 기능', bot: 'money', items: [item(), item({ key: 'u2', state: 'blind' })] })] }, state: 'ready' }, ui: { sel: 'fine' }, now: NOW }).scene.detail.groups;
  assert.deepEqual(fine.map(g => [g.name, g.rows.map(r => [r.name, r.say, r.more])]), [['손님과 일', [['새 기능', '괜찮음', '1가지는 점검으로 볼 수 없습니다.']]], ['사이트와 사업', [['내 사이트', '괜찮음', undefined]]]], '묶음 표에 없는 새 기능도 말없이 빠지지 않는다');
  // 읽지 못한 것과 읽는 중. 앞서 읽은 것이 있으면 그대로 쓴다
  const failed = buildTodayModel({ std: { snap: null, state: 'failed' }, now: NOW }), loading = buildTodayModel({ std: { snap: null, state: 'loading' }, now: NOW });
  assert.deepEqual([failed.tally.failedSrc, failed.scene.controls.some(c => c.id === 'reread'), loading.tally.failedSrc], [['check'], true, []]); assert.deepEqual([loading.scene.head.l2, buildTodayModel({ now: NOW }).scene.head.l2], ['모으는 중입니다.', '다 끝났습니다.']);
  assert.equal(buildTodayModel({ now: NOW }).tally.failedSrc.length, 0, '다리가 없는 앱에서는 아무 일도 없다');
});

test('누르신 뒤의 말: 된 일만 됐다고 하고, 넘기신 것은 되돌릴 수 있으며, 열 자리와 끝난 일을 가른다', () => {
  const p = (d, more = {}) => ({ do: d, id: 'site-watch', seen: M1, ...more }), skip = p('answer', { what: 'skip' });
  assert.deepEqual(stdReply(skip, face({ items: [item({ state: 'skip', undo: true })] })), { ok: true, say: '넘겼습니다. 다시 생기거나 더 나빠지면 그때 알려 드립니다.', pass: true, undo: { do: 'undo', id: 'site-watch', seen: M1 } });
  const opened = { open: { to: null } }; // 솔리오 밖(브라우저, 이 PC의 설정)을 이미 열어 드렸다
  assert.deepEqual(stdReply(p('press'), face({ ...opened, items: [down()] })), { ok: true, note: '열어 드렸습니다. 고치고 돌아오시면 바로 다시 확인합니다.' });
  assert.deepEqual(stdReply(p('press'), face({ items: [down()] })), { ok: true, note: '' }, '연 것이 없는데 아직 서 있으면, 열었다고도 끝났다고도 하지 않는다');
  assert.deepEqual(stdReply(p('press'), face({ items: [item({ state: 'done' })] })), { ok: true, gone: true, say: '끝냈습니다.' });
  for (const items of [[down()], [down({ mark: M2 })], []]) assert.deepEqual(stdReply(p('press'), face({ cut: true, items })), { ok: true, note: '' }, '기다리시다 그만두셨으면, 그사이 건이 바뀌었거나 사라졌어도 끝냈다고 하지 않는다');
  const note = '저장 파일 하나가 깨져 있어 짝 파일로 되살렸습니다.'; // 저장 파일의 소식은 누르신 일의 답이 아니다
  assert.deepEqual([stdReply(p('press'), face({ ...opened, note, items: [down()] })).note, stdReply(p('press'), face({ note, items: [item({ state: 'done' })] })).say, stdReply(p('edit'), face({ note })).note], ['열어 드렸습니다. 고치고 돌아오시면 바로 다시 확인합니다.', '끝냈습니다.', '']);
  assert.deepEqual(stdReply(p('press'), face({ items: [down()], open: { to: 'visits', at: 'u1' } })), { ok: true, open: { kind: 'room', key: 'visits' }, at: 'u1' });
  assert.deepEqual(stdReply(p('press'), face({ why: why('OFFLINE', { tap: true }), items: [down()] })), { ok: false, note: '인터넷이 끊겨 아직 하지 않았습니다. 이어지면 다시 눌러 주세요.' });
  const other = face({ why: why('UNSURE'), items: [down({ key: 'u2', mark: M2, state: 'unsure', button: null }), item({ state: 'done' })] });
  assert.deepEqual([stdDone(other, M1), stdDone(other, M2), stdReply(p('press'), other).ok, stdReply(p('press', { seen: M2 }), other).ok], [true, false, true, false], '다른 건이 나갔는지 모르는 것은 이번 일의 실패가 아니다');
  for (const code of ['SIGN_IN_REQUIRED', 'AUTH_CHANGED']) assert.deepEqual(stdReply(skip, { ok: false, code }), { ok: false, note: '로그인을 확인하는 중이라 아직 하지 않았습니다. 잠시 뒤 다시 눌러 주세요.' });
  for (const f of [null, undefined, { ok: false }, { ok: false, code: 'VALUE' }]) assert.deepEqual(stdReply(p('press'), f), { ok: false, note: '지금은 할 수 없습니다. 잠시 뒤 다시 눌러 주세요.' });
  for (const what of ['retry', 'restart', 'went', 'not-went']) plainWords(stdReply(p('answer', { what }), face()).say, what);
});

test('방의 판: 큰 말 하나와 그 아래의 말이 때마다 맞고, 다음에 볼 때를 말한다', () => {
  const head = (over, more = {}) => { const h = stdHead(face(over), { now: NOW, unit: '곳', empty: '주소를 적어 두시면 봅니다.', ...more }); plainWords(h.say, h.mood); plainWords(h.then, h.mood); assert.ok(h.say, h.mood); return h; };
  const three = [item(), item({ key: 'u2' }), item({ key: 'u3' })], lost = item({ key: 'u2', state: 'stopped' });
  assert.deepEqual(head({ items: three }), { mood: 'ok', say: '3곳 모두 괜찮습니다.', then: '오늘 오후 2:55에 확인했습니다. 다음은 오늘 오후 6시입니다.' });
  assert.equal(head({ items: [item()] }).say, '괜찮습니다.'); assert.equal(head({ items: [down(), ...three.slice(1)] }).say, '내 가게가 열리지 않습니다.');
  assert.equal(head({ items: [down(), down({ key: 'u2' }), item({ key: 'u3' })] }).say, '3곳 가운데 2곳을 확인해 주세요.'); assert.equal(head({ items: [down(), down({ key: 'u2' })] }).say, '2곳 모두 확인해 주세요.');
  assert.match(head({ items: [down(), lost] }).then, /1곳은 확인하지 못했습니다\./); assert.equal(head({ items: [item(), lost] }).say, '1곳은 이번에 확인하지 못했습니다.'); assert.equal(head({ items: [lost] }).say, '이번에는 확인하지 못했습니다.');
  assert.deepEqual(head({ at: null, need: { say: '내 사이트 주소', word: '주소 적기 전', do: null } }), { mood: 'need', say: '아직 내 사이트 주소가 없습니다.', then: '주소를 적어 두시면 봅니다.' }); assert.deepEqual([head({ at: null, next: null }).then, head({ at: null, next: null }, { empty: '' }).then], ['주소를 적어 두시면 봅니다.', '']);
  assert.equal(head({ state: 'working', progress: { done: 1, of: 3 }, items: three }).say, '3곳 가운데 1곳을 확인했습니다.'); assert.equal(head({ state: 'working', items: three }).say, '지금 확인하고 있습니다.');
  assert.equal(head({ items: [item(), item({ key: 'u2', state: 'skip' })] }).say, '넘겨 두신 1곳 말고는 모두 괜찮습니다.'); assert.equal(head({ items: [item({ state: 'skip' })] }).say, '넘겨 두신 것만 있습니다.');
  // 이미 찾은 문제가 서 있거나 쉬는 중이어도, 이번에 보지 못한 까닭은 아래 말이 한다. 누르셨는데 아무 말도 없는 때가 없다
  assert.deepEqual(head({ items: [down()], why: why('OFFLINE', { until: NOW + MIN }) }), { mood: 'call', say: '내 가게가 열리지 않습니다.', then: '인터넷이 끊겨 있습니다. 이어지면 저절로 다시 합니다. 오늘 오후 2:55에 마지막으로 확인했습니다. 다음은 오늘 오후 6시입니다.' });
  assert.match(head({ rest: true, why: why('OFFLINE', { tap: true }) }, { empty: '' }).then, /^인터넷이 끊겨 아직 하지 않았습니다\. 이어지면 다시 눌러 주세요\./);
  const broken = head({ why: why('BROKEN') }); assert.equal(broken.say, '저장해 둔 파일이 깨졌고 되살릴 짝도 없습니다.'); assert.match(broken.then, /^깨진 파일은 지우지 않고 따로 두었습니다\./);
  for (const key of Object.keys(WHY)) for (const until of [null, NOW + MIN]) head({ why: why(key, { until }), next: until });
  // 「누르시면」은 누르실 단추가 서 있을 때만 말한다. 적으신 것이 없으면 이 기능이 해 드리는 일을 말한다
  assert.deepEqual([head({ rest: true }, { empty: '' }).say, head({ rest: true }, { can: false }), head({ rest: true, start: null }, { empty: '' }).say], ['지금은 쉬고 있습니다. 누르시면 바로 한 번 봅니다.', { mood: 'rest', say: '지금은 쉬고 있습니다.', then: '주소를 적어 두시면 봅니다.' }, '지금은 쉬고 있습니다.']);
  assert.equal(head({ rest: true, at: null, need: { say: '내 사이트 주소', word: '주소 적기 전', do: null } }).say, '아직 내 사이트 주소가 없습니다.');
  assert.deepEqual([head({ at: null, next: null, note: '짝 파일로 되살렸습니다.' }).then, head({ items: three, note: '짝 파일로 되살렸습니다.' }).then.endsWith(' 짝 파일로 되살렸습니다.')], ['주소를 적어 두시면 봅니다. 짝 파일로 되살렸습니다.', true]);
  for (const over of [{ rest: true }, { at: null, next: null }, { next: NOW - HOUR }, { items: [item(), item({ key: 'u2', state: 'blind' })] }]) head(over);
  const [ready, passed, unseen] = stdLines(face({ items: [down(), item({ key: 'u2', state: 'skip', undo: true }), item({ key: 'u3', state: 'stopped', why: why('SLOW', { until: NOW + MIN }) })] }));
  assert.deepEqual([ready.tone, ready.word, ready.acts.length, ready.back], ['bad', '지금 봐 주세요', 2, '']); assert.deepEqual([passed.tone, passed.word, passed.acts.length, passed.back], ['idle', '넘겨 두심', 0, '다시 알리기']); assert.deepEqual([ready.say, unseen.say, stdLines(face({ items: [item()] }))[0].say], ['서버가 오류로 답합니다.', '', ''], '괜찮은 것과 보지 못한 것은 앞의 말을 되풀이하지 않는다. 보실 것이 하나뿐이면 제목은 판의 큰 말이다');
  const full = '내 가게가 열리지 않습니다. 서버가 오류로 답합니다.', saysOf = over => stdLines(face(over), NOW).filter(l => l.acts.length).map(l => l.say); // 큰 말이 제목이 아닐 때는 줄이 제목까지 말한다
  assert.deepEqual([saysOf({ items: [down(), down({ key: 'u2' })] }), saysOf({ items: [down()], state: 'working' }), saysOf({ items: [down()], why: why('BROKEN') }), saysOf({ items: [down()], why: why('OFFLINE', { until: NOW + MIN }) })], [[full, full], [full], [full], ['서버가 오류로 답합니다.']]);
  assert.deepEqual([unseen.word, unseen.note], ['확인하지 못함', '내 사이트의 답이 늦습니다. 잠시 뒤 저절로 다시 합니다.']);
});

test('본 때는 정말 본 건의 때로 말한다. 하나도 보지 못했으면 마지막으로 본 때이고, 한 번도 본 적이 없으면 말하지 않는다', () => {
  const OLD = NOW - 2 * HOUR, SLOW = why('SLOW', { until: NOW + MIN }), lost = (at, over) => item({ key: 'u2', state: 'stopped', why: SLOW, at, ...over }), then = (items, over = {}) => stdHead(face({ items, next: null, at: NOW, ...over }), { now: NOW, unit: '곳' }).then; // 회차는 방금 3시에 끝났다
  for (const [say, items, over] of [
    ['오늘 오후 1:00에 확인했습니다.', [item(), item({ key: 'u2', at: OLD })]], // 한 곳만 다시 보았으면 가장 이른 때다
    ['', [lost(null)]], ['오늘 오후 1:00에 마지막으로 확인했습니다.', [lost(OLD)]], ['나머지는 오늘 오후 2:55에 확인했습니다.', [item(), lost(OLD)]],
    ['오늘 오후 2:55에 확인했습니다.', [down(), item({ key: 'u2', at: OLD })]], ['오늘 오후 1:00에 마지막으로 확인했습니다.', [down({ at: OLD, why: SLOW }), item({ key: 'u2' })]], // 보실 것이 서 있으면 그것을 본 때다
    ['', [item({ state: 'blind' })]], ['오늘 오후 3:00에 확인했습니다.', []], ['오늘 오후 2:55에 마지막으로 확인했습니다.', [item()], { state: 'working' }],
    ['오늘 오후 2:55에 확인했습니다. 1곳은 확인하지 못했습니다.', [item(), lost(OLD)], { rest: true }], ['오늘 오후 1:00에 마지막으로 확인했습니다. 이번에는 확인하지 못했습니다.', [lost(OLD)], { rest: true }], ['이번에는 확인하지 못했습니다.', [lost(null)], { rest: true }], ['인터넷이 끊겨 아직 하지 않았습니다. 이어지면 다시 눌러 주세요.', [lost(null)], { rest: true, why: why('OFFLINE', { tap: true }) }]]) assert.equal(then(items, over), say, JSON.stringify([say, over])); // 까닭을 말했으면 같은 말을 되풀이하지 않는다
  const old = [down({ at: OLD, why: SLOW })]; assert.deepEqual(listOf(face({ items: old, at: NOW })).items[0].detail.facts, [then(old)], '방과 오늘 목록이 같은 때를 말한다');
});

test('점검으로 볼 수 없는 것은 어디에서도 괜찮다고 세지 않는다', () => {
  const unseen = (key = 'b1') => item({ key, state: 'blind' }), skip = item({ key: 'p', state: 'skip', undo: true }), head = items => stdHead(face({ items }), { now: NOW, unit: '곳' });
  for (const [items, mood, say, then] of [
    [[item(), unseen()], 'ok', '볼 수 있는 1곳은 괜찮습니다.', /1곳은 점검으로 볼 수 없습니다\./], [[item(), item({ key: 'u2' }), unseen()], 'ok', '볼 수 있는 2곳은 모두 괜찮습니다.', /1곳은 점검으로 볼 수 없습니다\./],
    [[item(), skip, unseen()], 'pass', '넘겨 두신 1곳 말고, 볼 수 있는 1곳은 괜찮습니다.', /1곳은 점검으로 볼 수 없습니다\./], [[skip, unseen()], 'pass', '넘겨 두신 1곳과 볼 수 없는 1곳만 있습니다.', /^[^점]*$/],
    [[unseen()], 'blind', '점검으로는 볼 수 없습니다.', /^[^점]*$/], [[unseen(), unseen('b2')], 'blind', '2곳 모두 점검으로는 볼 수 없습니다.', /^[^점]*$/]]) {
    const h = head(items); assert.deepEqual([h.mood, h.say], [mood, say]); assert.match(h.then, then, say);
  }
  const all = { faces: [face({ items: [unseen()] })] }, some = { faces: [face({ items: [item(), unseen()] })] }, fine = snap => { const [r] = readStandard(snap, { now: NOW }).fine; return [r.state, r.say, r.more]; };
  assert.deepEqual([fine(all), fine(some)], [['unset', '볼 수 없음', ''], ['ok', '', '1가지는 점검으로 볼 수 없습니다.']], '괜찮은 것의 수에 들지 않는다');
  assert.deepEqual([stdMark(all, 'site-watch', NOW), stdMark(some, 'site-watch', NOW)], [{ tone: 'idle', word: '볼 수 없음' }, { tone: 'ok', word: '괜찮음' }]);
});

test('현황의 한 칸에 방문자 숫자와 내 사이트가 함께 서면 더 나쁜 쪽을 말한다', () => {
  const row = (tone, word) => ({ tone, word }), ok = row('ok', '괜찮음'), idle = row('idle', '주소 적기 전'), bad = row('warn', '확인 필요');
  for (const [visits, mine, word] of [[null, ok, '괜찮음'], [row('ok', '최신'), ok, '괜찮음'], [row('ok', '최신'), idle, '주소 적기 전'], [row('ok', '최신'), bad, '확인 필요'],
    [row('idle', '확인 전'), ok, '확인 전'], [row('idle', '확인 전'), bad, '확인 필요'], [row('warn', '오래됨'), ok, '오래됨'], [row('warn', '오래됨'), idle, '오래됨'], [row('warn', '오래됨'), bad, '확인 필요'], [row('ok', '최신'), null, '최신']]) assert.equal(stdWorse(visits, mine).word, word, JSON.stringify([visits, mine]));
  assert.equal(stdWorse(null, null), null);
});

test('현황의 칸: 낱말 하나로 말하고, 읽지 못했으면 아무 말도 하지 않는다', () => {
  const mark = over => stdMark({ faces: [face(over)] }, 'site-watch', NOW), need = { say: '내 사이트 주소', word: '주소 적기 전', do: null };
  for (const over of [{ why: why('BROKEN') }, { items: [item(), down()] }]) assert.deepEqual(mark(over), { tone: 'warn', word: '확인 필요' });
  assert.deepEqual(mark({ items: [item()] }), { tone: 'ok', word: '괜찮음' });
  for (const items of [[item({ state: 'skip', undo: true })], [item(), item({ key: 'u2', state: 'skip', undo: true })]]) assert.deepEqual(mark({ items }), { tone: 'idle', word: '넘겨 두심' }, '문제를 알고 넘기신 것이지 괜찮은 것이 아니다');
  assert.deepEqual(mark({ at: null, need }), { tone: 'idle', word: '주소 적기 전' });
  for (const [word, over] of [['확인 전', { at: null, next: null }], ['확인하는 중', { state: 'working', at: null }], ['확인하지 못함', { why: why('OFFLINE', { until: NOW + MIN }) }], ['확인하지 못함', { items: [item(), item({ key: 'u2', state: 'stopped' })] }], ['다시 볼 차례', { next: NOW - HOUR }], ['쉬는 중', { rest: true }], ['쉬는 중', { rest: true, items: [item()] }]]) {
    assert.deepEqual(mark(over), { tone: 'idle', word }, '이번에 보지 못한 것을 괜찮다고 하지 않는다'); const { say } = readStandard({ faces: [face(over)] }, { now: NOW }).fine[0]; if (say && word !== '확인 전') assert.equal(say, word, '「괜찮은 것」 판과 같은 낱말이다');
  }
  assert.deepEqual([stdMark(null, 'site-watch', NOW), stdMark({ faces: [] }, 'site-watch', NOW), stdMark({ faces: [face({ place: 'hidden' })] }, 'site-watch', NOW)], [null, null, null]);
});

test('사무실: 그 봇이 맡은 기능의 때만 주고, 쉬는 것과 시작하지 않은 것은 뺀다', () => {
  const snap = { faces: [face(), face({ id: 'x', state: 'working' }), face({ id: 'y', rest: true }), face({ id: 'z', need: { say: '주소' } }), face({ id: 'm', bot: 'money' }), face({ id: 'h', place: 'hidden' })] };
  assert.deepEqual(stdSources(snap, 'guard', NOW), [{ kind: 'std', next: NOW + 3 * HOUR, last: NOW - 5 * MIN, run: false, fail: false, well: true }, { kind: 'std', next: NOW + 3 * HOUR, last: NOW - 5 * MIN, run: true, fail: false, well: true }]);
  assert.deepEqual([stdSources(snap, 'money', NOW).length, stdSources(null, 'guard', NOW).length], [1, 0]);
});

test('사무실의 점검 봇은 「괜찮은 것」 판과 같은 말을 한다: 못 본 것이 있으면 첫날에도 확인하지 못했다고, 넘겨 두신 것이나 볼 수 없는 것이 있으면 모두 괜찮다고 하지 않는다', () => {
  const fine = (key = 'u1') => item({ key, state: 'fine', call: 0, needs: false, button: null }), lost = (key = 'u1', at = NOW - 90 * MIN) => ({ ...fine(key), state: 'stopped', at, why: why('SLOW', { until: NOW + 5 * MIN }) });
  const skip = key => item({ key, state: 'skip', needs: false }), blind = key => ({ ...fine(key), state: 'blind' });
  /* [이름, 얼굴, 봇의 때, 모두 괜찮다고 하는가] */
  const table = [
    ['모두 열림', { items: [fine('u1'), fine('u2')] }, 'done', true], ['아직 적으신 것이 없음', { need: { say: '내 사이트 주소', word: '주소 적기 전' } }, 'done', true],
    ['답이 늦음', { items: [lost()] }, 'miss', false], ['처음 보다가 답이 늦음', { items: [lost('u1', null)] }, 'miss', false], ['셋 가운데 하나를 못 봄', { items: [fine('u1'), fine('u2'), lost('u3')] }, 'miss', false],
    ['인터넷이 끊김', { items: [fine()], why: why('OFFLINE', { until: NOW + MIN }) }, 'miss', false],
    ['넘겨 두심', { items: [skip('u1')] }, 'done', false], ['둘 가운데 하나를 넘겨 두심', { items: [fine('u1'), skip('u2')] }, 'done', false], ['볼 수 없는 곳뿐', { items: [blind('u1')] }, 'done', false],
    ['하나는 볼 수 없음', { items: [fine('u1'), blind('u2')] }, 'done', false], ['넘겨 두신 곳과 볼 수 없는 곳', { items: [skip('u1'), blind('u2')] }, 'done', false], ['다시 볼 차례가 지남', { items: [fine()], next: NOW - HOUR }, 'done', false],
  ];
  for (const ranOnce of [true, false]) {
    const got = table.map(([name, over]) => {
      const snap = { ok: true, faces: [face(over)] }, { tally, scene } = buildTodayModel({ std: { snap, state: 'ready' }, sched: { ranOnce }, ui: { sel: 'fine' }, now: NOW });
      const bot = officeScene({ tally, guard: { on: true, time: '23:00', lv: 0, next: NOW + 9 * HOUR, last: NOW - 10 * HOUR }, std: b => stdSources(snap, b, NOW), now: NOW }).rows.find(r => r.bot === 'guard');
      plainWords(bot.say, name); assert.doesNotMatch(scene.fine.label, /점검 전/, `${name}: 표준의 기능은 매일 점검을 기다리지 않는다`); assert.equal(scene.fine.label.includes('확인하지 못한 것 1가지'), bot.state === 'miss', name);
      return [name, bot.state, /모두 괜찮/.test(bot.say)];
    });
    assert.deepEqual(got, table.map(([name, , state, well]) => [name, state, well]), ranOnce ? '점검이 한 번 돈 뒤' : '첫날');
  }
  // 첫날의 매일 점검 줄은 아직 점검 전이고, 그 옆에서 못 본 표준의 기능은 못 본 것이다. 두 수를 따로 말한다
  const pc = { key: 'pc', tone: 'idle', word: '확인 전', value: '', unit: '', line: '', title: '내 PC', open: { kind: 'room', key: 'pc' }, checked: false, result: null, why: [], unread: true };
  const both = buildTodayModel({ check: { checkup: { visible: true, actions: {}, rows: [pc] } }, std: { snap: { ok: true, faces: [face({ items: [lost()] })] }, state: 'ready' }, sched: { ranOnce: false }, now: NOW });
  assert.deepEqual([both.scene.fine.label, both.scene.fine.unsure, both.tally.bots.guard.miss], ['괜찮은 것 0가지, 확인하지 못한 것 1가지, 점검 전 1가지', 2, 1]);
});

/* 본체의 다리처럼 군다. 회원이 있는 열쇠로만 묶이고, 알림은 창에 한 번 걸린다 */
function fakeBridge() {
  const f = { binds: [], calls: [], hears: [], answer: () => ({ ok: true }) };
  f.source = { bind(key) { f.binds.push(key); if (typeof key?.member !== 'string') return null; const doors = { onChanged: cb => { f.hears.push(cb); return () => { f.hears.splice(f.hears.indexOf(cb), 1); }; } }; for (const d of ['look', 'turn', 'press', 'undo', 'edit', 'answer']) doors[d] = (...a) => { f.calls.push([key.member, d, ...a]); return f.answer(d, ...a); }; return doors; } };
  return f;
}
test('다리: 열쇠가 오기 전과 로그아웃한 뒤에는 부르지 않고, 새 열쇠가 오면 그 열쇠로 묶어 모두 다시 읽게 한다', async () => {
  assert.equal(createStdBridge(null), null); assert.equal(createStdBridge({}), null);
  const f = fakeBridge(), std = createStdBridge(f.source), heard = [], key = (member, generation = 1) => ({ generation, member });
  const stop = std.onChanged(n => heard.push(n.ids));
  assert.deepEqual(await std.look('*'), { ok: false, code: 'SIGN_IN_REQUIRED' }); assert.equal(f.calls.length, 0);
  std.setKey(key('a')); await wait(1); assert.deepEqual([f.binds.length, f.hears.length, heard], [1, 1, [[]]]);
  std.setKey(key('a')); await wait(1); assert.equal(f.binds.length, 1, '같은 열쇠는 다시 묶지 않는다');
  await std.press('site-watch', M1); assert.deepEqual(f.calls.at(-1), ['a', 'press', 'site-watch', M1]);
  f.hears[0]({ ids: ['site-watch'] }); assert.deepEqual(heard.at(-1), ['site-watch']);
  std.setKey(key('a', 2)); await wait(1); assert.deepEqual([f.binds.length, f.hears.length, heard.length], [2, 1, 3], '토큰을 새로 받아 세대가 바뀌어도 알림은 한 번만 건다');
  // 토큰을 새로 받는 동안 거절된 것이 있으면, 같은 열쇠가 다시 왔을 때 한 번 다시 읽게 한다. 거절된 것이 없으면 조용하다
  f.answer = () => ({ ok: false, code: 'SIGN_IN_REQUIRED' }); await std.turn('site-watch'); f.answer = () => ({ ok: true }); std.setKey(key('a', 2)); await wait(1); assert.deepEqual([f.binds.length, heard.length, heard.at(-1)], [2, 4, []]); std.setKey(key('a', 2)); await wait(1); assert.equal(heard.length, 4);
  // 읽는 사이 열쇠가 바뀌면 앞 열쇠의 판은 쓰지 않는다. 누르신 일의 답은 그대로 온다
  let open; f.answer = () => new Promise(r => { open = r; }); const late = std.look('*'); await wait(1); std.setKey(key('b')); open({ ok: true, faces: [] }); assert.deepEqual(await late, { ok: false, code: 'AUTH_CHANGED' });
  const did = std.answer('site-watch', 'skip', M1); await wait(1); std.setKey(key('b', 9)); open({ ok: true, items: [] }); assert.deepEqual(await did, { ok: true, items: [] });
  f.answer = () => { throw new Error('끊김'); }; assert.deepEqual(await std.edit('site-watch', 'add', {}, 1), { ok: false }); f.answer = () => undefined; assert.deepEqual(await std.turn('*'), { ok: false });
  std.setKey(null); assert.equal((await std.look('*')).code, 'SIGN_IN_REQUIRED'); std.setKey({ generation: 3, member: null }); assert.equal((await std.look('*')).code, 'SIGN_IN_REQUIRED');
  stop(); std.setKey(key('a', 4)); const n = heard.length; await wait(1); assert.equal(heard.length, n); std.dispose(); assert.equal(f.hears.length, 0);
});

test('진짜 한 길에 태운 내 사이트: 때마다 오늘의 줄과 괜찮은 것 판의 말이 맞고, 얼굴의 칸은 이 시험의 본보기와 같다', async () => {
  const OK = { status: 'ok', reason: null, http: 200, certUntil: '2027-03-24' }, SHOP = 'https://shop.example.com/', w = world(), u = home('view'), sites = {};
  const std = w.wire(u, loadCards({ probe: async url => sites[url] ?? OK, open: async url => { w.opened.push(url); } })), id = 'site-watch';
  const see = async (more = {}) => { const snap = await std.look('*'), out = fromStandard({ snap, ...more }, w.t); for (const i of out.items) { assert.deepEqual(validateItem(i), []); for (const t of textsOf(i)) plainWords(t, i.id); } return { ...out, face: snap.faces[0], titles: out.items.map(i => i.title), say: out.fine.map(r => r.say || r.state) }; };
  assert.deepEqual((await see()).say, ['점검 전']); await std.turn(id); assert.deepEqual((await see()).say, ['주소 적기 전']);
  await std.edit(id, 'add', { url: SHOP, label: '내 가게' }); assert.deepEqual((await see()).say, ['점검 전'], '적으시면 「적기 전」은 바로 내려간다');
  await std.turn(id); let s = await see(); assert.deepEqual([s.titles, s.say], [[], ['ok']]); const row = s.well.find(k => k !== 'check:site-watch:stop'); assert.ok(row);
  assert.deepEqual(Object.keys(face()).sort(), Object.keys(s.face).sort()); assert.deepEqual(Object.keys(item()).sort(), Object.keys(s.face.items[0]).sort());
  sites[SHOP] = { status: 'error', reason: 'HTTP_STATUS', http: 503, certUntil: '2027-03-24' }; await std.turn(id); s = await see();
  assert.deepEqual([s.titles, s.say, s.items[0].rank, s.items[0].id], [['내 가게가 열리지 않습니다'], ['listed'], 95, row]); assert.ok(!s.well.includes(row));
  assert.deepEqual(s.items[0].detail.table, [['주소', 'shop.example.com'], ['서버의 답', '503'], ['보안 인증서', '2027-03-24까지']]);
  const [open, skip] = s.items[0].detail.acts.map(a => a.run.std); assert.equal(stdReply(open, await std.press(open.id, { seen: open.seen })).note, '열어 드렸습니다. 고치고 돌아오시면 바로 다시 확인합니다.'); assert.deepEqual(w.opened, [SHOP]);
  const passed = stdReply(skip, await std.answer(skip.id, skip.what, { seen: skip.seen })); assert.equal(passed.pass, true); s = await see(); assert.deepEqual([s.titles, s.say], [[], ['넘겨 두신 것 1']]);
  await std.undo(passed.undo.id, { seen: passed.undo.seen }); assert.equal((await see()).titles.length, 1);
  w.net = 'off'; w.t += HOUR; await std.turn(id); s = await see(); assert.deepEqual(s.titles, ['내 가게가 열리지 않습니다'], '인터넷이 끊겨도 앞서 찾은 것은 그대로 서 있다');
  w.net = 'ok'; delete sites[SHOP]; w.t += HOUR; await std.turn(id); s = await see(); assert.deepEqual([s.titles, s.say, s.well.includes(row)], [[], ['ok'], true]);
  w.net = 'off'; w.t += HOUR; await std.turn(id); s = await see(); assert.deepEqual([s.titles, s.fine[0].state, s.fine[0].more], [[], 'unsure', '인터넷이 끊겨 있습니다. 이어지면 저절로 다시 합니다.']); w.net = 'ok';
});
