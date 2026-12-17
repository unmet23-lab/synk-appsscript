// 한 체험의 몫(record/app.mjs — 미리 서울 기록 약속 개정안 5-2 「체험 표시와 미리 서울 몫」, 8절 「몫 고르기」). 체험 표시를 켠 게임의 목록과,
// 사건 하나가 어느 체험의 몫인지 가르는 규칙을 사건만으로 본다.
//   뿌리: app이 그 게임인 사건, 그리고 app이 없는 옛 사건 가운데 문항 열쇠가 「<게임>.」으로 시작하는 제시, 판 번호의 게임이 그 게임인 사건,
//         experienceId가 「<게임>.set」인 판 결정과 마침. 목록에 없는 게임의 옛 사건은 지금처럼 다룬다(몫이 없다).
//   자손: 부모 칸(presentationId · targetId · decisionId · completionId)을 끝까지 따라 뿌리에 닿는 사건. 부모는 넘겨받은 묶음 밖에서도 find로 찾는다.
// 손님 비우기(appRows), 올리기 문(uploadGate), 손님 기록 옮기기(appOf)가 모두 이 규칙을 쓴다. 의존 없는 잎 파일이라 unit 묶음에서 돈다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { subject } from '../support/subject.mjs';

const { TAGGED_APPS, appOf, appRows, rootApp, uploadGate } = await subject('record/app.mjs');
const { createEvent, eventId } = await subject('record/events.mjs');
const { setIdOf } = await subject('coach/set-id.mjs');

const APP = 'mongle-app';
const T = Date.parse('2026-12-09T00:00:00.000Z');
const MONGLE_SET = setIdOf(APP, T, 'abc123', 1);
const WORLD_SET = setIdOf('world-mock', T, 'abc123', 1);
// 이름이 「mongle-app」으로 시작하는 다른 게임의 판 — 목록에 없는 게임이다.
const LOOKALIKE_SET = setIdOf('mongle-app2', T, 'abc123', 1);

let seq = 0;
function make(type, fields, id = null) {
  seq += 1;
  const atMs = T + seq * 1000;
  return createEvent(type, fields, {
    id: id ?? eventId(atMs, seq, 'share000'),
    atMs,
    revision: 0,
  });
}
const tagged = fields => ({ ...fields, app: APP });
const shown = ({ setId, itemKey }) => ({
  setId,
  itemKey,
  familyKey: `${itemKey}.f`,
  skillId: 'ko.reading.s0',
  difficulty: 1,
  responseFormat: 'single-choice',
  modality: 'reading',
  audioRequired: false,
  confounded: false,
  units: ['ko.word.u0'],
  firstExposure: true,
  editions: {
    params: 'params-1',
    memory: 'memory-1',
    ability: 'ability-1',
    select: 'select-1',
    index: 'index-0',
  },
  expected: { floor: 0.25, memory: 1, skill: 0.6 },
  arm: 'adaptive',
  reason: { code: 'unit.new', slots: {}, evidence: {}, target: null, tier: 0, introduced: [] },
});
const answer = presented => ({
  presentationId: presented.id,
  attemptNo: 1,
  verdict: 'correct',
  errorTags: [],
});
const decided = (experienceId, variant, setId) => ({
  experienceId,
  variant,
  ...(setId ? { setId } : {}),
});
const completed = (decision, setId) => ({
  decisionId: decision.id,
  experienceId: decision.experienceId,
  variant: decision.variant,
  ...(setId ? { setId } : {}),
});

// 미리 서울 몫과 다른 체험의 사건이 섞인 한 기기의 기록.
function scene() {
  // 체험 표시가 실린 미리 서울 — 제시 · 답 · 판 결정 · 마침 · 판 응답
  const p = make('practice.presented', tagged(shown({ setId: MONGLE_SET, itemKey: 'm.i0' })));
  const a = make('practice.attempted', tagged(answer(p)));
  const d = make('decision.made', tagged(decided('mongle-app.set', 'walk', MONGLE_SET)));
  const c = make('experience.completed', tagged(completed(d, MONGLE_SET)));
  const f = make(
    'feedback.given',
    tagged({ completionId: c.id, decisionId: d.id, value: 'helpful' }),
  );
  // 다른 체험의 코치가 미리 서울의 답과 판 응답을 겨눠 남긴 표시 없는 제외
  const xa = make('record.excluded', { targetId: a.id });
  const xf = make('record.excluded', { targetId: f.id });
  // 표시 없는 옛 미리 서울 ① 판 번호로 — 지금 앱이 쌓은 꼴(제시와 그 답 · 도움 · 소리 전달), 그 답을 겨눈 제외(두 단계 아래)
  const lp = make('practice.presented', shown({ setId: MONGLE_SET, itemKey: 'm.i1' }));
  const la = make('practice.attempted', answer(lp));
  const lh = make('practice.helped', {
    presentationId: lp.id,
    helpId: 'hint',
    level: 'cue',
    contentRef: 'mongle-app.hint',
  });
  const lv = make('practice.delivery', { presentationId: lp.id, audio: 'completed' });
  const lx = make('record.excluded', { targetId: la.id });
  // ② 문항 열쇠로 — 판 번호는 미리 서울의 것이 아니다
  const kp = make('practice.presented', shown({ setId: 'old-set', itemKey: 'mongle-app.word.1' }));
  const ka = make('practice.attempted', answer(kp));
  // ③ 판 결정 · 마침의 experienceId로(판 번호 없음) — 그 마침의 판 응답은 부모를 따라
  const ed = make('decision.made', decided('mongle-app.set', 'short'));
  const ec = make('experience.completed', completed(ed));
  const ef = make('feedback.given', { completionId: ec.id, value: 'too_much' });
  // 다른 체험 — WORLD의 제시 · 답 · 제외 · 판 기록 · 본인 말 · 옮긴 장부
  const wp = make('practice.presented', shown({ setId: WORLD_SET, itemKey: 'w.i0' }));
  const wa = make('practice.attempted', answer(wp));
  const wx = make('record.excluded', { targetId: wa.id });
  const wd = make('decision.made', decided('world-mock.set', 'short', WORLD_SET));
  const wc = make('experience.completed', completed(wd, WORLD_SET));
  const wf = make('feedback.given', { completionId: wc.id, value: 'helpful' });
  const ws = make('unit.stated', { unit: 'ko.word.u0', say: 'known' });
  const wk = make('record.carried', { families: { fam9: 1 }, items: {}, after: null });
  // 이름이 비슷한 다른 게임 — 판 번호의 게임이 mongle-app2, 문항 열쇠는 「mongle-app」 뒤에 점이 없다
  const op = make('practice.presented', shown({ setId: LOOKALIKE_SET, itemKey: 'mongle-appx.i0' }));
  const oa = make('practice.attempted', answer(op));
  const named = { p, a, d, c, f, xa, xf, lp, la, lh, lv, lx, kp, ka, ed, ec, ef };
  const others = { wp, wa, wx, wd, wc, wf, ws, wk, op, oa };
  const all = [...Object.values(named), ...Object.values(others)];
  const byId = new Map(all.map(event => [event.id, event]));
  return { ...named, ...others, all, find: id => byId.get(id) };
}

test('체험 표시를 켠 게임의 목록 — 처음에는 미리 서울 하나이고 얼려 있다', () => {
  assert.deepEqual([...TAGGED_APPS], [APP]);
  assert.equal(Object.isFrozen(TAGGED_APPS), true);
});

test('뿌리(rootApp) — app이 그 게임인 사건, 표시 없는 옛 사건은 문항 열쇠 「mongle-app.」 · 판 번호의 게임 · experienceId 「mongle-app.set」으로만 그 게임이다', () => {
  const s = scene();
  for (const name of ['p', 'a', 'd', 'c', 'f'])
    assert.equal(rootApp(s[name]), APP, `체험 표시 ${name}`);
  assert.equal(rootApp(s.lp), APP, '판 번호의 게임');
  assert.equal(rootApp(s.kp), APP, '문항 열쇠');
  assert.equal(rootApp(s.ed), APP, '판 결정의 experienceId');
  assert.equal(rootApp(s.ec), APP, '판 마침의 experienceId');
  // 자기 칸만으로는 몫을 모르는 자손 — 부모를 따라야 한다(appOf)
  for (const name of ['la', 'lh', 'lv', 'lx', 'ka', 'ef', 'xa', 'xf'])
    assert.equal(rootApp(s[name]), null, `자손 ${name}`);
  for (const name of ['wp', 'wa', 'wx', 'wd', 'wc', 'wf', 'ws', 'wk', 'op', 'oa'])
    assert.equal(rootApp(s[name]), null, `다른 체험 ${name}`);
  // 표시가 있으면 표시만 본다 — 목록 밖 게임의 표시는 몫이 없고, 미리 서울 표시는 다른 체험의 칸을 이긴다
  assert.equal(rootApp({ ...s.kp, app: 'world-mock' }), null);
  assert.equal(rootApp({ ...s.wp, app: APP }), APP);
  for (const value of [null, undefined, 'mongle-app', 7])
    assert.equal(rootApp(value), null, String(value));
});

test('몫(appOf) — 표시 없는 옛 미리 서울 제시와 그 자손, 다른 코치가 남긴 표시 없는 제외, 판 결정 · 마침 · 판 응답을 끝까지 따라 고르고 다른 체험은 고르지 않는다', () => {
  const s = scene();
  const share = ['p', 'a', 'd', 'c', 'f', 'xa', 'xf', 'lp', 'la', 'lh', 'lv', 'lx', 'kp', 'ka'];
  for (const name of [...share, 'ed', 'ec', 'ef'])
    assert.equal(appOf(s[name], s.find), APP, `미리 서울 몫 ${name}`);
  for (const name of ['wp', 'wa', 'wx', 'wd', 'wc', 'wf', 'ws', 'wk', 'op', 'oa'])
    assert.equal(appOf(s[name], s.find), null, `다른 체험 ${name}`);
  // 두 단계 아래(제외 → 답 → 제시)는 lx가 위 반복에서 본다. 이 장면의 판 응답은 마침이 몫을 바로 알아 결정까지 따라가지 않는다 — 결정까지
  // 따라가야만 아는 사슬은 아래 GC5 시험이 본다(엔진 검수 카본 C1).
});

test('몫과 올리기 문 — 부모가 넘겨받은 묶음 밖(앞 올리기 묶음 · 이미 올라간 사건)에 있으면 find로 잡는다', () => {
  const s = scene();
  // 이번 묶음 — 부모(lp · a · f · kp · ec)는 앞 묶음으로 올라갔거나 기기에만 남았다
  const batch = [s.la, s.lx, s.xa, s.xf, s.ka, s.ef, s.wa, s.wx];
  const inBatch = new Map(batch.map(event => [event.id, event]));
  const batchOnly = id => inBatch.get(id);
  for (const event of [s.la, s.lx, s.xa, s.xf, s.ka, s.ef]) {
    assert.equal(appOf(event, s.find), APP, `기록부 전체에서 찾으면 ${event.id}`);
    assert.equal(appOf(event, batchOnly), null, '묶음 안에서만 찾으면 놓친다');
    assert.equal(appOf(event), null, 'find가 없으면 자기 칸만 본다');
  }
  for (const event of [s.wa, s.wx]) assert.equal(appOf(event, s.find), null);
  for (const event of [s.la, s.lx, s.ka, s.ef])
    assert.equal(uploadGate(event, s.find), 'never', `옛 몫의 자손 ${event.id}`);
  for (const event of [s.xa, s.xf])
    assert.equal(uploadGate(event, s.find), 'app', `표시 몫의 자손 ${event.id}`);
  for (const event of [s.la, s.lx, s.xa, s.xf, s.ka, s.ef])
    assert.equal(uploadGate(event, batchOnly), null, '묶음 안에서만 찾으면 문이 열린다');
  for (const event of [s.wa, s.wx]) assert.equal(uploadGate(event, s.find), null);
});

test('올리기 문(uploadGate) — 표시가 실린 몫과 그 자손은 app(받는다고 알린 뒤에만), 표시 없는 옛 몫과 그 자손은 never(표시가 실린 자손도), 다른 체험은 null', () => {
  const s = scene();
  for (const name of ['p', 'a', 'd', 'c', 'f', 'xa', 'xf'])
    assert.equal(uploadGate(s[name], s.find), 'app', `표시 몫 ${name}`);
  for (const name of ['lp', 'la', 'lh', 'lv', 'lx', 'kp', 'ka', 'ed', 'ec', 'ef'])
    assert.equal(uploadGate(s[name], s.find), 'never', `옛 몫 ${name}`);
  // 체험 표시 코치가 옛 몫을 겨눠 남긴 제외 — 표시가 있어도 옛 몫의 자손이라 보내지 않는다
  const taggedChild = make('record.excluded', tagged({ targetId: s.la.id }));
  assert.equal(uploadGate(taggedChild, s.find), 'never');
  for (const name of ['wp', 'wa', 'wx', 'wd', 'wc', 'wf', 'ws', 'wk', 'op', 'oa'])
    assert.equal(uploadGate(s[name], s.find), null, `다른 체험 ${name}`);
});

test('읽은 줄에서 고르기(appRows) — 그 앱의 몫(표시 · 옛 몫 · 자손)만 고르고, 다른 체험 사건과 사건이 아닌 줄은 고르지 않는다', () => {
  const s = scene();
  const rows = s.all.map((event, i) => ({ key: i + 1, value: { kind: 'event', event } }));
  // 같은 번호가 두 열쇠에 선 옛 기록(R10)도 빠짐없이
  rows.push({ key: rows.length + 1, value: { kind: 'event', event: s.la } });
  rows.push({ key: rows.length + 1, value: { kind: 'local', summary: {} } });
  rows.push({ key: rows.length + 1, value: { kind: 'ack', acks: [], clamped: [], dropped: [] } });
  rows.push({ key: rows.length + 1, value: { kind: 'app-cleared', app: APP, turn: 1, at: T } });
  rows.push({ key: rows.length + 1, value: { kind: 'mark', mark: 'logout', at: T } });
  const shareNames = ['p', 'a', 'd', 'c', 'f', 'xa', 'xf', 'lp', 'la', 'lh', 'lv', 'lx'];
  const share = new Set([...shareNames, 'kp', 'ka', 'ed', 'ec', 'ef'].map(name => s[name].id));
  const { drop, events } = appRows(rows, APP);
  const wanted = rows
    .filter(row => row.value.kind === 'event' && share.has(row.value.event.id))
    .map(row => row.key);
  assert.deepEqual(
    [...drop].sort((x, y) => x - y),
    wanted,
  );
  assert.equal(drop.length, share.size + 1, '두 열쇠에 선 옛 답도 둘 다');
  assert.deepEqual(new Set(events.map(event => event.id)), share);
  const none = appRows(rows, 'world-mock');
  assert.deepEqual(none, { drop: [], events: [] }, '목록에 없는 게임은 고를 몫이 없다');
});

test('망가진 저장소의 부모 고리에서도 몫 고르기가 멈춘다', () => {
  const one = make('record.excluded', { targetId: 'a.loop.0002' }, 'a.loop.0001');
  const two = make('record.excluded', { targetId: 'a.loop.0001' }, 'a.loop.0002');
  const loop = new Map([one, two].map(event => [event.id, event]));
  assert.equal(
    appOf(one, id => loop.get(id)),
    null,
  );
  assert.equal(
    uploadGate(one, id => loop.get(id)),
    null,
  );
});

test('몫(appOf) — 자기 칸으로는 몫을 모르는 마침, 판 응답, 제외도 결정까지 부모를 끝까지 따라 고른다(엔진 검수 GPT GC5)', () => {
  // 체험 표시는 결정에만 있고, 마침의 experienceId는 다른 체험의 것이라 결정(decisionId)을 따라가야만 미리 서울 몫이다
  const d = make('decision.made', tagged(decided('mongle-app.set', 'walk', MONGLE_SET)));
  const c = make('experience.completed', completed({ ...d, experienceId: 'world-mock.set' }));
  const f = make('feedback.given', { completionId: c.id, value: 'helpful' });
  const x = make('record.excluded', { targetId: f.id });
  const chain = [d, c, f, x];
  const byId = new Map(chain.map(event => [event.id, event]));
  const find = id => byId.get(id);
  for (const event of [c, f, x]) {
    assert.equal(rootApp(event), null, `자기 칸만으로는 모른다 ${event.type}`);
    assert.equal(appOf(event, find), APP, `결정까지 따라간다 ${event.type}`);
  }
  assert.equal(
    appOf(c, id => (id === d.id ? undefined : find(id))),
    null,
    '결정을 못 찾으면 몫이 없다',
  );
  const rows = chain.map((event, key) => ({ key: key + 1, value: { kind: 'event', event } }));
  assert.deepEqual(appRows(rows, APP).drop, [1, 2, 3, 4], '이 앱만 비우기는 사슬을 모두 고른다');
});
