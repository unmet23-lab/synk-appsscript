// 앱 셸 없이 2화부터 8화를 돌려 보는 가짜 이야기 통로. 시험과 캡처에만 쓰고 공개판에는 싣지 않는다.
// 실제 통로(experiences/synk-world-app/season1-host.mjs)의 대답과 거절을 본뜬다: 자리는 하던 판에 남아 다시 열면 그 장면부터이고, 저장이 안 된 장면은 들고 있다가
// 다음 저장 때 함께 적으며, 낼 수 없는 지원서는 받지 않고, 이미 낸 지원서는 다시 세지 않는다.
//   const fake = createFakeHost({ scene: 3, dream: 'actor', answers: { finish: ['failed', 'account'] } });   // ep를 주지 않으면 2화다
//   const third = createFakeHost({ ep: 's1e03', application: { call: '누나', team: 'noctin', addr: '형' } });   // 3화: 지원서는 2화에서 이미 냈다
//   const fifth = createFakeHost({ ep: 's1e05', dream: 'actor', firstAudition: 'idol', application: { … } });   // 5화: 합격하면 문은 actor, 다리는 「배우로」
//   window.SYNKStoryHost = fake.host;      // 재생기를 담은 틀의 부모 창에서
//   fake.calls                             // 부른 차례와 넘긴 값 [{ name, … }]
//   fake.state                             // 저장된 자리, 지원서, 마침
//   const sixth = createFakeHost({ ep: 's1e06', door: 'idol', ownLine: 's1e05-a3-c2', application: { … } });   // 6화와 7화: 합격한 문과 5화에서 고친 대사
// answers: 부를 때마다 하나씩 꺼내는 대답(하나만 주면 늘 그것). open은 'ok'나 못 여는 까닭, sceneEnd는 true나 false, apply와 finish는 'account', 'device',
//          'choose', 'failed', 또는 { reason: '저장충돌' }처럼 까닭을 붙인 실패. 어디서든 'changed'면 계정이 바뀐 것처럼 던진다.
//          앞 화를 마치지 않은 학생에게 open이 내는 까닭은 2화가 '1화안마침', 3화부터 '앞화안마침'이다.
//          5화부터 8화의 ownLine(고친 대사)과 6화의 roomDone(초대 없이 방의 말만 적는다)도 같은 대답을 받는다.
//          5화의 문 넷(pass, roomInvite, roomDone, memberColor)은 'ok'(규칙대로 적는다)나 막힌 까닭('저장못함', '저장충돌' 등)이다.
//          규칙은 진도 기록(experiences/drama/s1/진도기록.mjs)의 5화 차례와 같다: 합격 → 방 초대 → 방 첫 대화 → (아이돌 문만) 멤버 색. 같은 값으로 다시 부르면 그대로 되고,
//          차례를 건너뛰면 그 까닭(합격없음, 초대없음, 첫대화없음), 다른 멤버 색은 이미고름, 배우 문의 멤버 색은 배우문이다.
// delay:   대답이 오기까지의 밀리초. 숫자 하나나 { finish: 8000 }처럼 이름마다.
import { 팀정하기 } from '../../s1/팀정하기.mjs';
// 고친 대사의 이름 셋. flow.mjs의 OWN_LINES와 같다(1화를 여는 부모 창이 이야기판 코드를 받지 않게 여기에 따로 적고, 같은지는 flow-ep04-05.test.mjs가 본다)
export const OWN_LINES = Object.freeze(['s1e05-a3', 's1e05-a3-c2', 's1e05-a3-c3']);

// 화마다의 통로(season1-host.mjs의 표와 같다): 장면 수, 지원서를 내는 장면과 오디션 장면. 3화부터는 둘 다 없다. 5화에만 그룹 합류의 문 넷이 있고, 6화에는 방의 말을 적는 문만 있다. own은 고친 대사를 적는 문이다.
const EPISODES = {
  s1e02: { scenes: 5, apply: 2, audition: 3 }, s1e03: { scenes: 5, apply: null, audition: null },
  s1e04: { scenes: 6, apply: null, audition: null }, s1e05: { scenes: 8, apply: null, audition: null, join: true, own: true },
  s1e06: { scenes: 8, apply: null, audition: null, own: true, room: true },
  s1e07: { scenes: 8, apply: null, audition: null, own: true },
  s1e08: { scenes: 9, apply: null, audition: null, own: true, color: true },
};
const DOOR_EPS = new Set(['s1e04', 's1e05', 's1e06', 's1e07', 's1e08']);   // 꿈을 합격의 문으로 정하고 door를 답하는 화
const COLORS = ['coral', 'lemon', 'lime'];              // 인물표의 고를색 id. 두 팀이 같다
const NEED = { 합격: '합격없음', 방초대: '초대없음', 방첫대화: '첫대화없음', 멤버색: '멤버색없음' };

// door: 이미 적힌 5화 합격의 문(이어 하기 시험). firstAudition: 2화 첫 오디션의 꿈(합격 다리를 정한다, 없으면 지금 꿈).
// joined: 이미 적힌 5화의 것 { roomInvite, roomDone, memberColor }.
export function createFakeHost({ ep = 's1e02', scene = 1, dream = 'idol', again = false, done = false, call = '선배', application = null, door = null, firstAudition = null, joined = {}, ownLine = null,
  student = { name: '사라', nameEn: 'SARA', from: '몽골' }, answers = {}, delay = 0, onRoad = () => {}, onChoose = () => {} } = {}) {
  const { scenes: SCENES, apply: APPLY, audition: AUDITION, join: JOIN = false, own: OWN = false, room: ROOM = false, color: COLOR = false } = EPISODES[ep];
  const state = { scene, dream, again, done, application, firstAudition, said: {}, counted: 0,
    door, roomInvite: joined.roomInvite ?? false, roomDone: joined.roomDone ?? null, memberColor: joined.memberColor ?? null, ownLine };
  const calls = [], queue = Object.fromEntries(Object.entries(answers).map(([name, v]) => [name, Array.isArray(v) ? [...v] : [v]]));
  let playing = null;                                   // 연 판의 자리. 저장이 안 돼도 여기서는 나아간다
  async function ask(name, what, usual) {
    calls.push({ name, ...what });
    const ms = typeof delay === 'number' ? delay : delay[name] ?? 0;
    if (ms) await new Promise((res) => { setTimeout(res, ms); });
    const list = queue[name], answer = !list?.length ? usual : list.length > 1 ? list.shift() : list[0];
    if (answer === 'changed') throw Object.assign(new Error('로그인한 계정이 바뀌었어요.'), { code: 'ACCOUNT_CHANGED' });
    return answer;
  }
  const keep = () => { state.scene = Math.max(state.scene, playing.scene); };
  const outcome = (answer) => {
    if (answer === 'choose') onChoose();
    return typeof answer === 'object' ? { result: 'failed', ...answer } : answer === 'failed' ? { result: 'failed', reason: '저장못함' } : { result: answer };
  };
  const host = {
    version: 1, ep,
    async open() {
      const answer = await ask('open', {}, 'ok');
      if (answer !== 'ok') return { ok: false, reason: answer };
      playing = { scene: state.scene };
      // 4화부터의 꿈은 실제 통로처럼 5화 합격의 문 → 기록의 꿈 → idol 차례로 정한다
      const dreamNow = DOOR_EPS.has(ep) ? state.door ?? state.dream ?? 'idol' : state.dream;
      return { ok: true, run: { scene: state.scene, dream: dreamNow, again: state.again }, student: { ...student }, call: state.application?.call ?? call, application: state.application && { ...state.application },
        ...(DOOR_EPS.has(ep) ? { door: state.door } : {}), ...(OWN ? { ownLine: state.ownLine } : {}), ...(COLOR ? { memberColor: state.memberColor } : {}), done: state.done };
    },
    async sceneEnd({ scene: n, dream: played = null, said = 0 } = {}) {
      const ok = await ask('sceneEnd', { scene: n, ...(played ? { dream: played } : {}), said }, true);
      if (!playing || !Number.isSafeInteger(n) || n < 1 || n >= SCENES) return { ok: false };
      state.said[n] = Math.max(state.said[n] ?? 0, said);
      if (n === AUDITION) state.firstAudition ??= played;
      playing.scene = Math.max(playing.scene, n + 1);
      if (ok) keep();
      return { ok };
    },
    async apply({ call: said = '', picked = null } = {}) {
      const answer = await ask('apply', { call: said, picked }, 'account');
      const { ok, team, addr } = 팀정하기({ call: said, picked });
      if (!ok) return { result: 'failed', reason: '낼수없음' };
      const out = outcome(answer);
      if (out.result !== 'account' && out.result !== 'device') return out;
      if (!state.application) { state.application = { call: said, team, addr }; state.counted += 1; }
      if (playing) { playing.scene = Math.max(playing.scene, APPLY + 1); keep(); }
      return { ...out, application: { ...state.application } };
    },
    async finish({ t2 = false, tr = false } = {}) {
      const answer = await ask('finish', { t2, tr }, 'account');
      if (!playing) return { result: 'failed', reason: '저장못함' };
      if (JOIN && NEED[nextJoin()]) return { result: 'failed', reason: NEED[nextJoin()] };   // 5화는 합격부터 멤버 색까지 적힌 뒤에만 마친다
      const out = outcome(answer);
      // 진짜 통로처럼 마친 판 다음 열기는 다시 하기이고(again), 앞 판의 말한 줄은 비운다
      if (out.result === 'account' || out.result === 'device') Object.assign(state, { done: true, again: true, scene: 1, said: {}, t2, tr });
      return out;
    },
    road() { calls.push({ name: 'road' }); onRoad(); },
  };
  // 5화의 문 넷. 대답이 'ok'가 아니면 아무것도 적지 않고 그 까닭으로 막힌다.
  function nextJoin() {
    if (!state.door) return '합격';
    if (!state.roomInvite) return '방초대';
    if (!state.roomDone) return '방첫대화';
    if (state.door === 'idol' && !state.memberColor) return '멤버색';
    return '마침';
  }
  const blocked = (answer) => (answer === 'ok' ? null : { ok: false, reason: answer });
  const bridgeOf = () => {
    const first = state.firstAudition ?? state.dream;
    return first === 'actor' && state.door === 'idol' ? '아이돌로' : first === 'idol' && state.door === 'actor' ? '배우로' : null;
  };
  const join = {
    async pass() {
      const answer = await ask('pass', {}, 'ok');
      if (blocked(answer)) return blocked(answer);
      if (!playing) return { ok: false, reason: '저장못함' };
      if (!state.application) return { ok: false, reason: '지원서없음' };
      state.door ??= state.dream;
      return { ok: true, door: state.door, bridge: bridgeOf() };
    },
    async roomInvite() {
      const answer = await ask('roomInvite', {}, 'ok');
      if (blocked(answer)) return blocked(answer);
      if (!state.door) return { ok: false, reason: '합격없음' };
      state.roomInvite = true;
      return { ok: true };
    },
    async roomDone(answer0 = {}) {
      const answer = await ask('roomDone', { model: answer0.model ?? null }, 'ok');
      if (blocked(answer)) return blocked(answer);
      if (!state.door) return { ok: false, reason: '합격없음' };
      if (!state.roomInvite) return { ok: false, reason: '초대없음' };
      state.roomDone ??= answer0.model ?? {};
      return { ok: true };
    },
    async memberColor(id) {
      const answer = await ask('memberColor', { id }, 'ok');
      if (blocked(answer)) return blocked(answer);
      if (!state.door) return { ok: false, reason: '합격없음' };
      if (state.door !== 'idol') return { ok: false, reason: '배우문' };
      if (!state.roomDone) return { ok: false, reason: '첫대화없음' };
      if (!COLORS.includes(id)) return { ok: false, reason: '모르는색' };
      if (state.memberColor) return state.memberColor === id ? { ok: true } : { ok: false, reason: '이미고름' };
      state.memberColor = id;
      return { ok: true };
    },
  };
  // 6화의 방에는 초대가 없다. 이미 들어와 있는 방이라 말한 것만 적는다
  if (ROOM) host.roomDone = async (answer0 = {}) => {
    const answer = await ask('roomDone', { model: answer0.model ?? null }, 'ok');
    if (blocked(answer)) return blocked(answer);
    if (!state.door) return { ok: false, reason: '합격없음' };
    state.roomDone ??= answer0.model ?? {};
    return { ok: true };
  };
  if (OWN) host.ownLine = async (id) => {
    const answer = await ask('ownLine', { id }, 'ok');
    if (blocked(answer)) return blocked(answer);
    if (!OWN_LINES.includes(id)) return { ok: false, reason: '모르는대사' };
    state.ownLine = id;
    return { ok: true };
  };
  if (JOIN) Object.assign(host, join);                  // 진짜 통로처럼 5화에만 있다
  if (!APPLY) delete host.apply;                        // 지원서가 없는 화의 통로에는 apply가 없다
  return { host: Object.freeze(host), calls, state };
}
