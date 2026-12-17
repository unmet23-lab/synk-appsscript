// 앱 셸 없이 2화와 3화를 돌려 보는 가짜 이야기 통로. 시험과 캡처에만 쓰고 공개판에는 싣지 않는다.
// 실제 통로(experiences/synk-world-app/season1-host.mjs)의 대답과 거절을 본뜬다: 자리는 하던 판에 남아 다시 열면 그 장면부터이고, 저장이 안 된 장면은 들고 있다가
// 다음 저장 때 함께 적으며, 낼 수 없는 지원서는 받지 않고, 이미 낸 지원서는 다시 세지 않는다.
//   const fake = createFakeHost({ scene: 3, dream: 'actor', answers: { finish: ['failed', 'account'] } });   // ep를 주지 않으면 2화다
//   const third = createFakeHost({ ep: 's1e03', application: { call: '누나', team: 'noctin', addr: '형' } });   // 3화: 지원서는 2화에서 이미 냈다
//   window.SYNKStoryHost = fake.host;      // 재생기를 담은 틀의 부모 창에서
//   fake.calls                             // 부른 차례와 넘긴 값 [{ name, … }]
//   fake.state                             // 저장된 자리, 지원서, 마침
// answers: 부를 때마다 하나씩 꺼내는 대답(하나만 주면 늘 그것). open은 'ok'나 못 여는 까닭, sceneEnd는 true나 false, apply와 finish는 'account', 'device',
//          'choose', 'failed', 또는 { reason: '저장충돌' }처럼 까닭을 붙인 실패. 어디서든 'changed'면 계정이 바뀐 것처럼 던진다.
//          앞 화를 마치지 않은 학생에게 open이 내는 까닭은 2화가 '1화안마침', 3화가 '앞화안마침'이다.
// delay:   대답이 오기까지의 밀리초. 숫자 하나나 { finish: 8000 }처럼 이름마다.
import { 팀정하기 } from '../../s1/팀정하기.mjs';

const SCENES = 5;
// 화마다의 통로(season1-host.mjs의 표와 같다): 지원서를 내는 장면과 오디션 장면. 3화에는 둘 다 없다.
const EPISODES = { s1e02: { apply: 2, audition: 3 }, s1e03: { apply: null, audition: null } };

export function createFakeHost({ ep = 's1e02', scene = 1, dream = 'idol', again = false, done = false, call = '선배', application = null,
  student = { name: '사라', nameEn: 'SARA', from: '몽골' }, answers = {}, delay = 0, onRoad = () => {}, onChoose = () => {} } = {}) {
  const { apply: APPLY, audition: AUDITION } = EPISODES[ep];
  const state = { scene, dream, again, done, application, firstAudition: null, said: {}, counted: 0 };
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
      return { ok: true, run: { scene: state.scene, dream: state.dream, again: state.again }, student: { ...student }, call: state.application?.call ?? call, application: state.application && { ...state.application }, done: state.done };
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
      const out = outcome(answer);
      // 진짜 통로처럼 마친 판 다음 열기는 다시 하기이고(again), 앞 판의 말한 줄은 비운다
      if (out.result === 'account' || out.result === 'device') Object.assign(state, { done: true, again: true, scene: 1, said: {}, t2, tr });
      return out;
    },
    road() { calls.push({ name: 'road' }); onRoad(); },
  };
  if (!APPLY) delete host.apply;                        // 지원서가 없는 화의 통로에는 apply가 없다
  return { host: Object.freeze(host), calls, state };
}
