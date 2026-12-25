// 선생님(서버)을 부르는 곳은 여기 하나다. 무엇이 실패해도 화면이 갈 길을 하나로 정해 준다. 이 모듈은 던지지 않는다.
//   짧은 글과 이야기는 world-teacher, 53번 글은 world-writing으로 보낸다.
// 보내는 통로 post(where, body, { signal, story })는 밖에서 받는다(lib/link.mjs). 답은 { status, data, now }이고, 연결이 없으면 던진다. post.seat()은 지금 로그인의 번호라, 다른 함수로 감싸면 이 칸도 옮긴다. 로그인하지 않았으면 post가 없다.
// 답의 way
//   'ok'     받은 것을 보여 준다
//   'again'  보내기 전에 막혔다. 다시 보내기와 이어 가기를 함께 보여 준다
//   'own'    미리 쓴 길로 이 덩이를 끝낸다. why는 까닭이고 login이 참이면 다시 로그인하는 단추도 보여 준다
// fixes와 함께 오는 more는 선생님이 고치려 했지만 보여 주지 못하는 곳의 수다. 0보다 크면 고침이 비었어도 다 맞았다고 말하지 않는다.
//   선생님은 세 곳까지만 고치므로 fixes가 셋이면 more가 0이어도 고칠 곳이 더 있을 수 있다
// 서버의 답에는 늘 accountId가 있다. 지금 로그인한 계정의 답만 넘긴다. 없거나 다르면 why가 'account'다.
//   받은 답을 기기에 남겨 두는 화면은 account()도 함께 적고, 다시 보일 때 견준다
export const TEXT_MAX = 300;
export const TURNS = 5;
const WAIT = 95000;
const CLOSED = ['off', 'limit', 'budget', 'stale', 'account'];
const own = (why) => ({ way: 'own', why, ...(why === 'login' ? { login: true } : {}) });
const list = (v) => (Array.isArray(v) ? v : null);
const str = (v) => typeof v === 'string' && v.length > 0;
const letters = (text) => [...String(text ?? '').normalize('NFC').trim()].length;
/** 보낼 수 있는 글인지. 칸이 여럿이면 하나만 써도 된다 */
export const sendable = (texts) => texts.some((t) => letters(t) > 0) && texts.every((t) => letters(t) <= TEXT_MAX);
const fixesOf = (v) => list(v)?.filter((f) => Number.isInteger(f?.at) && str(f.from) && typeof f.to === 'string') ?? null;
const moreOf = (r) => (Number.isInteger(r.more) && r.more > 0 ? r.more : 0);

/** hash: { teacher, essay } 이 화면이 실은 원고의 지문. scenes: 원고(asks.json)의 장면들 */
export function createTeacher({ post = null, hash, scenes = [], lang = () => 'ko', uuid = () => crypto.randomUUID(), wait = WAIT }) {
  // who는 지금 로그인한 계정이다. 서버의 답에서 알고, seat는 그 답을 받은 로그인의 번호(now)다. round는 그 로그인이 끝나거나 바뀐 것을 알 때마다 는다
  let state = null, who = null, seat = 0, round = 0, asks = 0;
  const settle = (next, now = 0) => { if (who !== null && next !== who) round += 1; who = next; seat = now; };
  /** story는 이야기 하나의 표다. 이야기는 앞서 쓴 말을 함께 보내므로, 시작한 로그인이 끝나거나 바뀌면 그 뒤로는 아무것도 보내지 않는다 */
  async function call(where, body, story = null) {
    const mine = round;
    if (!post) return { status: 'login' };
    const ended = () => { story.over = true; return { status: who && story.who && who !== story.who ? 'account' : 'login' }; };
    if (story && (story.over || (story.round ??= mine) !== mine)) return ended();
    if (story) story.who ??= who;
    const stop = new AbortController();
    let timer;
    try {
      const late = new Promise((_, no) => { timer = setTimeout(() => { stop.abort(); no(new Error('LATE')); }, wait); });
      const { status, data, now } = await Promise.race([post(where, body, { signal: stop.signal, story }), late]);
      if (status === 401) {
        // 앞 로그인의 늦은 답이 새 로그인을 지우지는 않는다. 계정을 알려 준 로그인이 지금도 이 탭에 있으면 그 계정도 그대로다
        if (round === mine && !(now && now === seat)) { settle(null); state = null; }
        return story ? ended() : { status: 'login' };
      }
      if (status !== 200 || !data || typeof data !== 'object') return { status: 'lost' };
      if (str(data.accountId)) {
        if (body.action === 'status') return { ...data, now };
        const known = who;
        if (round === mine) settle(data.accountId, now);   // 기다리는 사이 로그인이 끝났으면 되살리지 않는다
        if (data.accountId === (known ?? who)) { if (story) story.who ??= who; return data; }
      }
      state = null;   // 계정이 바뀐 것을 이 답으로 알았다. 답은 버리고, 열려 있는지도 다시 묻는다
      return { status: 'account' };
    } catch { return { status: 'lost' }; } finally { clearTimeout(timer); }
  }
  const common = () => ({ request_id: uuid(), consent: 'send-once', lang: lang() });

  /** 지금 무엇이 열려 있는지. 모르면 닫힌 것이다. 답은 { fix, talk, essay }이고 새로 물으려면 fresh를 준다 */
  function open({ fresh = false } = {}) {
    if (fresh || !state) {
      const turn = ++asks, began = post?.seat?.();
      state = Promise.all([call('world-teacher', { action: 'status' }), call('world-writing', { action: 'status', bank_hash: hash.essay })]).then(([t, w]) => {
        // 묻는 사이에 로그인이 끝났거나 바뀌었으면 열지 않는다. 두 답의 계정이 다른 것도 바뀐 것이다
        const kept = post?.seat?.() === began, ids = [t.accountId, w.accountId].filter(Boolean), one = kept && ids.every((id) => id === ids[0]) && t.status !== 'login' && w.status !== 'login';
        // 늦게 온 앞 물음과 앞 로그인 때의 물음은 새 계정을 지우거나 되돌리지 않는다. 둘 다 못 물었으면 알던 계정 그대로다
        if (turn === asks && kept && (!one || ids.length)) settle(one ? ids[0] : null, Math.max(t.now ?? 0, w.now ?? 0));
        const same = one && t.content_hash === hash.teacher, has = (kind, need) => same && t.open?.[kind] === true && t.left?.[kind] >= need;
        const now = { fix: has('fix', 1), talk: has('talk', TURNS), essay: one && w.enabled === true && w.bankHash === hash.essay };
        if (turn === asks && !Object.values(now).some(Boolean)) state = null;   // 닫혔거나 못 물었으면 다음에 다시 묻는다
        return now;
      });
    }
    return state;
  }

  /** 짧은 글 하나를 맡는다. 두 번 이어서 막히면 다시 보내기를 거둔다 */
  function fixer(taskId) {
    let blocked = 0;
    return async (texts) => {
      const r = await call('world-teacher', { action: 'fix', ...common(), task_id: taskId, content_hash: hash.teacher, texts });
      if (r.status === 'unavailable' && r.resend === true && ++blocked < 2) return { way: 'again' };
      if (r.status !== 'ok') return own(r.status);
      const covers = list(r.covers)?.filter((c) => str(c?.id) && typeof c.ok === 'boolean'), fixes = fixesOf(r.fixes);
      return covers && fixes ? { way: 'ok', covers, fixes, more: moreOf(r) } : own('shape');
    };
  }

  async function essay(itemId, answer) {
    const r = await call('world-writing', { action: 'feedback', ...common(), item_id: itemId, bank_hash: hash.essay, answer });
    return r.status === 'ok' && r.feedback?.kind === 'essay' ? { way: 'ok', feedback: r.feedback } : own(r.status);
  }

  /**
   * 이야기 하나. recall은 잊은 말의 항목 번호(둘까지)다. answer(글)의 답
   *   { way: 'ok', ask: { id, say, easy }, by }  다음 물음. by가 'own'이면 선생님 답을 못 받아 원고의 다음 물음을 맞장구 없이 준 것이다
   *   { way: 'ok', end: true, say, fixes, more }   다섯째 답까지 끝났다. say가 비었으면 선생님의 답을 못 받은 것이라 fixes가 비었어도 다 맞았다는 뜻이 아니다
   *   { way: 'own', why }                    닫혔거나 계정이 바뀌었다. 미리 쓴 길로 간다
   * 로그인이 끝나면 그 뒤로는 보내지 않고 원고의 물음만으로 끝까지 잇는다. 앞서 쓴 말이 다음에 로그인한 사람의 이름으로 나가지 않게 하려는 것이다
   * asked는 실제로 물은 물음의 번호다. 끝난 뒤 이 물음들의 모범 답을 보여 준다
   */
  function talk(sceneId, { recall = [] } = {}) {
    const scene = scenes.find((s) => s.id === sceneId);
    if (!scene) throw new Error(`없는 장면: ${sceneId}`);
    const [first] = scene.asks, asked = [first.id], said = [], known = recall.slice(0, 2), story = { who: null, round: null, over: false };
    let busy = false, over = false;
    const nextOwn = () => { const q = scene.asks.find((x) => !asked.includes(x.id)); asked.push(q.id); return { way: 'ok', by: 'own', ask: { id: q.id, say: q.say, easy: q.easy } }; };
    return {
      first: { id: first.id, say: first.say, easy: first.easy }, asked,
      async answer(text) {
        if (busy || over) return null;   // 보내는 중에 또 누른 것
        busy = true;
        try {
          const turn = asked.length, body = { action: 'talk', ...common(), scene_id: sceneId, content_hash: hash.teacher, text, turn, asked: [...asked], recall: known, said: [...said] };
          let r = await call('world-teacher', body, story);
          if (CLOSED.includes(r.status)) { over = true; return own(r.status); }
          said.push(text);
          if (turn < TURNS) {
            if (r.status !== 'ok' || !str(r.ask_id) || asked.includes(r.ask_id) || !str(r.say) || !str(r.say_easy)) return nextOwn();
            asked.push(r.ask_id);
            return { way: 'ok', by: 'teacher', ask: { id: r.ask_id, say: r.say, easy: r.say_easy } };
          }
          // 같은 요청 번호로 한 번만 더 보낸다. 앞의 것이 이미 처리됐으면 서버가 막아 두 번 세지 않는다
          if (r.status !== 'ok' && r.status !== 'login') r = await call('world-teacher', body, story);
          over = true;
          if (r.status === 'account') return own(r.status);
          const got = r.status === 'ok';
          return { way: 'ok', end: true, say: got && str(r.say) ? r.say : '', fixes: (got && fixesOf(r.fixes)) || [], more: got ? moreOf(r) : 0 };
        } finally { busy = false; }
      },
    };
  }
  /** 지금 로그인한 계정. 이 로그인으로 서버의 답을 한 번도 못 받았거나 로그인이 끝났으면 null이다 */
  const account = () => (post?.seat && post.seat() !== seat ? null : who);
  return { open, fixer, essay, talk, account };
}
