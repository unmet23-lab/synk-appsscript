// 선생님(서버)을 부르는 곳은 여기 하나다. 무엇이 실패해도 화면이 갈 길을 하나로 정해 준다. 이 모듈은 던지지 않는다.
//   짧은 글과 이야기는 world-teacher, 53번 글은 world-writing으로 보낸다.
// 보내는 통로 post(where, body, { signal })는 밖에서 받는다. 답은 { status, data }이고, 연결이 없으면 던진다. 로그인하지 않았으면 post가 없다.
// 답의 way
//   'ok'     받은 것을 보여 준다
//   'again'  보내기 전에 막혔다. 다시 보내기와 이어 가기를 함께 보여 준다
//   'own'    미리 쓴 길로 이 덩이를 끝낸다. why는 까닭이고 login이 참이면 다시 로그인하는 단추도 보여 준다
export const TEXT_MAX = 300;
export const TURNS = 5;
const WAIT = 95000;
const CLOSED = ['off', 'limit', 'budget', 'stale'];
const own = (why) => ({ way: 'own', why, ...(why === 'login' ? { login: true } : {}) });
const list = (v) => (Array.isArray(v) ? v : null);
const str = (v) => typeof v === 'string' && v.length > 0;
const letters = (text) => [...String(text ?? '').normalize('NFC').trim()].length;
/** 보낼 수 있는 글인지. 칸이 여럿이면 하나만 써도 된다 */
export const sendable = (texts) => texts.some((t) => letters(t) > 0) && texts.every((t) => letters(t) <= TEXT_MAX);
const fixesOf = (v) => list(v)?.filter((f) => Number.isInteger(f?.at) && str(f.from) && typeof f.to === 'string') ?? null;

/** hash: { teacher, essay } 이 화면이 실은 원고의 지문. scenes: 원고(asks.json)의 장면들 */
export function createTeacher({ post = null, hash, scenes = [], lang = () => 'ko', uuid = () => crypto.randomUUID(), wait = WAIT }) {
  let state = null;
  async function call(where, body) {
    if (!post) return { status: 'login' };
    const stop = new AbortController();
    let timer;
    try {
      const late = new Promise((_, no) => { timer = setTimeout(() => { stop.abort(); no(new Error('LATE')); }, wait); });
      const { status, data } = await Promise.race([post(where, body, { signal: stop.signal }), late]);
      if (status === 401) return { status: 'login' };
      return status === 200 && data && typeof data === 'object' ? data : { status: 'lost' };
    } catch { return { status: 'lost' }; } finally { clearTimeout(timer); }
  }
  const common = () => ({ request_id: uuid(), consent: 'send-once', lang: lang() });

  /** 지금 무엇이 열려 있는지. 모르면 닫힌 것이다. 답은 { fix, talk, essay }이고 새로 물으려면 fresh를 준다 */
  function open({ fresh = false } = {}) {
    if (fresh || !state) {
      state = Promise.all([call('world-teacher', { action: 'status' }), call('world-writing', { action: 'status', bank_hash: hash.essay })]).then(([t, w]) => {
        const same = t.content_hash === hash.teacher, has = (kind, need) => same && t.open?.[kind] === true && t.left?.[kind] >= need;
        const now = { fix: has('fix', 1), talk: has('talk', TURNS), essay: w.enabled === true && w.bankHash === hash.essay };
        if (!Object.values(now).some(Boolean)) state = null;   // 닫혔거나 못 물었으면 다음에 다시 묻는다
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
      return covers && fixes ? { way: 'ok', covers, fixes } : own('shape');
    };
  }

  async function essay(itemId, answer) {
    const r = await call('world-writing', { action: 'feedback', ...common(), item_id: itemId, bank_hash: hash.essay, answer });
    return r.status === 'ok' && r.feedback?.kind === 'essay' ? { way: 'ok', feedback: r.feedback } : own(r.status);
  }

  /**
   * 이야기 하나. recall은 잊은 말의 항목 번호(둘까지)다. answer(글)의 답
   *   { way: 'ok', ask: { id, say, easy }, by }  다음 물음. by가 'own'이면 선생님 답을 못 받아 원고의 다음 물음을 맞장구 없이 준 것이다
   *   { way: 'ok', end: true, say, fixes }   다섯째 답까지 끝났다. fixes가 비었다고 틀린 곳이 없다는 뜻은 아니다
   *   { way: 'own', why }                    닫혔다. 미리 쓴 길로 간다
   * asked는 실제로 물은 물음의 번호다. 끝난 뒤 이 물음들의 모범 답을 보여 준다
   */
  function talk(sceneId, { recall = [] } = {}) {
    const scene = scenes.find((s) => s.id === sceneId);
    if (!scene) throw new Error(`없는 장면: ${sceneId}`);
    const [first] = scene.asks, asked = [first.id], said = [], known = recall.slice(0, 2);
    let busy = false, over = false;
    const nextOwn = () => { const q = scene.asks.find((x) => !asked.includes(x.id)); asked.push(q.id); return { way: 'ok', by: 'own', ask: { id: q.id, say: q.say, easy: q.easy } }; };
    return {
      first: { id: first.id, say: first.say, easy: first.easy }, asked,
      async answer(text) {
        if (busy || over) return null;   // 보내는 중에 또 누른 것
        busy = true;
        try {
          const turn = asked.length, body = { action: 'talk', ...common(), scene_id: sceneId, content_hash: hash.teacher, text, turn, asked: [...asked], recall: known, said: [...said] };
          let r = await call('world-teacher', body);
          if (CLOSED.includes(r.status)) { over = true; return own(r.status); }
          said.push(text);
          if (turn < TURNS) {
            if (r.status !== 'ok' || !str(r.ask_id) || asked.includes(r.ask_id) || !str(r.say) || !str(r.say_easy)) return nextOwn();
            asked.push(r.ask_id);
            return { way: 'ok', by: 'teacher', ask: { id: r.ask_id, say: r.say, easy: r.say_easy } };
          }
          // 같은 요청 번호로 한 번만 더 보낸다. 앞의 것이 이미 처리됐으면 서버가 막아 두 번 세지 않는다
          if (r.status !== 'ok' && r.status !== 'login') r = await call('world-teacher', body);
          over = true;
          return { way: 'ok', end: true, say: r.status === 'ok' && str(r.say) ? r.say : '', fixes: (r.status === 'ok' && fixesOf(r.fixes)) || [] };
        } finally { busy = false; }
      },
    };
  }
  return { open, fixer, essay, talk };
}
