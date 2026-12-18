// SYNK HANGUL 365 — SYNK ID로 이어 쓰기(계정 잇기 설계 D3 · D4 · D5 · D6 · D7, docs/디자인/몽글앱_계정잇기_20261218/README.md)
//
// 앞부분은 이 기기와 이 탭에 두는 표지와 세션만 다룬다. 저장소는 넘겨받은 것만 쓴다(local: localStorage, tab: sessionStorage).
//   - 탭 세션(SESSION_KEY): 계정 화면의 mongle 갈래가 받은 시각(at)과 함께 둔다(D2). 다시 로그인 길을 거쳤으면 relogin이 붙는다.
//   - 이은 기기 표지(LINKED_KEY { v: 1, at }): 이 기기에서 로그인을 이어 둔 적이 있다. 세션 없이 연 첫 화면이 「SYNK ID로 이어서 하기」를 크게 둔다.
//   - 마지막 로그아웃 시각(SIGNED_OUT_KEY { at }): 큰 값으로만 바꾸고 지우지 않는다. 받은 시각이 이보다 앞인 탭 세션은 로그아웃 앞의 것이라 버린다.
//   - 「다시 확인」 표시(RELOGIN_KEY { at }): 로그아웃과 「나중에」가 적는다. 있는 동안 로그인은 포털의 다시 로그인 길로 가고(계정 입구가 본다),
//     다시 로그인 길을 거친(relogin) 세션이 돌아온 뒤에만 지운다(5-A8). 표시가 있는데 relogin이 없는 세션은 앞사람의 중앙 로그인이 저절로
//     돌려보낸 것일 수 있어 버린다.
//   - 로그인 표시(onKey { at }): 그 계정의 칸에 써도 되는지. 진도 자물쇠 안에서 적고 지운다(lib/course.mjs가 쓰기 전에 다시 본다).
// 뒷부분(「흐름」)은 계정 서버를 부르는 차례다. 계정 클라이언트는 계정 화면의 입구(/account/dist/mongle.js)가 짓는다.
import * as C from './course.mjs';
import { GAME_ID } from './record.mjs';

export { ACCOUNT_PREFIX, accountKey, dropSignedIn, isAccountId, markSignedIn, onKey, signedIn } from './course.mjs';
export const SESSION_KEY = 'synk.oauth.session.mongle';
export const LINKED_KEY = 'synk.miri-week.linked';
export const SIGNED_OUT_KEY = 'synk.miri-week.signedOut';
export const RELOGIN_KEY = 'synk.miri-week.relogin';

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isTime = (v) => Number.isFinite(v) && v >= 0;
// 읽지 못하면(저장소가 막혔거나 꼴이 틀리면) null
export function readJSON(store, key) {
  try { return JSON.parse(store?.getItem(key) ?? 'null'); } catch { return null; }
}
const writeJSON = (store, key, value) => store.setItem(key, JSON.stringify(value));

export const linkedAt = (local) => { const v = readJSON(local, LINKED_KEY); return isObject(v) && v.v === 1 && isTime(v.at) ? v.at : null; };
export const markLinked = (local, now) => writeJSON(local, LINKED_KEY, { v: 1, at: now });
export const dropLinked = (local) => local.removeItem(LINKED_KEY);

export const signedOutAt = (local) => { const v = readJSON(local, SIGNED_OUT_KEY); return isObject(v) && isTime(v.at) ? v.at : null; };
// 큰 값으로만 바꾼다(다른 탭이 더 늦게 적은 시각을 낡은 시각으로 내리지 않는다)
export function noteSignedOut(local, now) {
  const was = signedOutAt(local);
  if (was == null || now > was) writeJSON(local, SIGNED_OUT_KEY, { at: now });
}

export const reloginAt = (local) => { const v = readJSON(local, RELOGIN_KEY); return isObject(v) && isTime(v.at) ? v.at : null; };
export const markRelogin = (local, now) => writeJSON(local, RELOGIN_KEY, { at: now });
export const dropRelogin = (local) => local.removeItem(RELOGIN_KEY);

// 탭 세션 → { access_token, refresh_token, expires_at, at, relogin } 또는 null(없거나 꼴이 틀림)
export function readSession(tab) {
  const s = readJSON(tab, SESSION_KEY);
  if (!isObject(s) || typeof s.access_token !== 'string' || !s.access_token || !isTime(s.at)) return null;
  return {
    access_token: s.access_token,
    refresh_token: typeof s.refresh_token === 'string' && s.refresh_token ? s.refresh_token : null,
    expires_at: Number.isFinite(s.expires_at) ? s.expires_at : 0,
    at: s.at,
    relogin: s.relogin === true,
  };
}
export const writeSession = (tab, session) => writeJSON(tab, SESSION_KEY, session);
export const dropSession = (tab) => tab.removeItem(SESSION_KEY);

// 이 탭의 세션을 쓸 수 있는지(D3 「세션의 나이」, 5-A8).
//   'none'    세션이 없다(손님으로 연다)
//   'stale'   받은 시각이 이 기기의 마지막 로그아웃 시각보다 앞이다 — 그 로그아웃 앞의 세션(브라우저가 되살린 탭 등)이라 지우고 폐기를 부른다
//   'unproven' 「다시 확인」 표시가 있는데 다시 로그인 길을 거치지 않은 세션이다 — 지우고 폐기를 부른다
//   'fresh'   쓸 수 있다. 다시 로그인 길을 거친 세션이면 relogin이 참이라 부른 쪽이 「다시 확인」 표시를 지운다
export function sessionVerdict(session, { signedOut = null, relogin = null } = {}) {
  if (!session) return 'none';
  if (signedOut != null && !(session.at > signedOut)) return 'stale';
  if (relogin != null && !session.relogin) return 'unproven';
  return 'fresh';
}

// 가린 이메일(D5 「언제 묻나」) — 앞 한 글자와 도메인 첫 글자만 보인다. q1@example.com → q•••@e•••
export function maskEmail(email) {
  const m = /^([^@\s])[^@\s]*@([^@\s])[^@\s]*$/.exec(String(email ?? ''));
  return m ? `${m[1]}•••@${m[2]}•••` : '•••';
}
// 화면에 가려 보일 이메일만 액세스 토큰에서 읽는다(계정 API의 답에는 이메일이 없다). 서명은 보지 않는다 — 어디에도 보내거나 적지 않고 가려서 보이기만 한다
export function emailOf(token) {
  try {
    const part = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(decodeURIComponent([...atob(part)].map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join('')));
    return typeof json?.email === 'string' ? json.email : null;
  } catch { return null; }
}

/* ── 흐름 ──
   env: { local, tab, locks, now(), uuid(), kit(): 계정 입구(window.SynkMongleAccount)를 불러 준다 — 못 부르면 null }
   who: { id, revision, learning(학습 기록 동의), sync(learningSync), sessionId, email(가린 것) } — 계정을 읽은 뒤의 사람 */
// 권유 스위치(D4, B13). 계정 화면 떼기와 계정 상태표 시험(설계 9절 「켜기 전에 할 구조 정리」)을 마치고 12-19에 켰다. 앱이 아직 비공개라 손님에게 닿는 것은
// 앱 첫 공개 때다. 그 공개에 계정 화면의 갈래(설계 9절 3)를 함께 내고, 공개 직전에 learningSync 운영 값을 다시 확인한다(꺼져 있으면 「지금은 저장할 수 없어요」 안내로 손님으로 잇는다)
export const INVITE_ON = true;
export const ASK_WAIT = 5000; // 옮기기 2의 세대 다시 받기 한도
export const UPLOAD_WAIT = 4000; // 로그아웃 2의 올리기 한도
export const UPLOAD_DELAY = 3000; // 계정 칸이 바뀐 뒤 모아 올리는 때(D6 「올리는 때」)
const RENEW_BEFORE = 30000; // 만료 30초 전이면 먼저 갱신한다(WORLD와 같다)

// 한도 안에 끝나지 않으면 { code: 'TIMEOUT' }로 거절한다
export function within(promise, ms) {
  let timer;
  const stop = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('기다림 한도'), { code: 'TIMEOUT' })), ms); });
  return Promise.race([promise, stop]).finally(() => clearTimeout(timer));
}
const authLost = (e) => e?.code === 'AUTH_REQUIRED' || e?.status === 401;

// 이 탭 세션으로 부르는 계정 클라이언트. 401이면 한 번 갱신하고, 갱신한 세션은 받은 시각과 relogin을 지켜 탭에 다시 둔다
export function clientOf(env, kit, config, first) {
  let session = first, dropped = false;
  const client = kit.mongleClient(config, {
    getAccessToken: () => session?.access_token ?? null,
    // 갱신을 기다리는 사이 로그아웃이나 세션 끊김으로 버린(drop) 세션은 갱신이 끝나도 되살리지 않는다(카본 화면 A1)
    refresh: async () => {
      if (!session) return null;
      const next = await kit.refreshMongleSession(config, session);
      if (dropped) return null;
      session = next;
      writeSession(env.tab, session);
      return session.access_token;
    },
    guard: () => { if (!session) throw Object.assign(new Error('세션이 없다'), { code: 'AUTH_REQUIRED' }); },
  });
  return { client, session: () => session, drop: () => { dropped = true; session = null; } };
}

// 버릴 세션의 폐기를 부른다(D3 「세션의 나이」 · 로그아웃 3). 그 세션의 번호를 모르면 계정을 한 번 읽어 찾는다. 실패해도 이 탭의 세션은 이미 없다
export async function revoke(kit, config, session, sessionId = null) {
  if (!kit || !config || !session) return false;
  try {
    const { client } = clientOf({ tab: { setItem() {}, removeItem() {} } }, kit, config, session);
    const id = sessionId ?? (await within(client.load(), UPLOAD_WAIT))?.sessions?.find((s) => s.current && !s.revoked)?.id;
    if (!id) return false;
    const r = await within(client.revokeSession(id), UPLOAD_WAIT);
    return r?.refreshRevoked === true;
  } catch { return false; }
}

// 세션이 있으면 계정을 읽어 어디로 열지 정한다(D3 · D4).
//   → { mode: 'guest', dropped? } 세션이 없거나 버렸다 | { mode: 'offline' } 세션은 있는데 계정을 못 읽었다(손님처럼 쓰고 다음에 다시 본다)
//   | { mode: 'lost' } 세션이 끊겼다(「다시 로그인해 주세요」) | { mode: 'consent' | 'sync-off' | 'account', who, link }
//   link: { kit, config, client, session(), drop() } — 이 탭이 계정 서버를 부르는 손잡이
export async function openSession(env) {
  const session = readSession(env.tab);
  const verdict = sessionVerdict(session, { signedOut: signedOutAt(env.local), relogin: reloginAt(env.local) });
  if (verdict === 'none') return { mode: 'guest' };
  const kit = await env.kit().catch(() => null);
  const config = kit ? await kit.loadConfig().catch(() => null) : null;
  if (verdict !== 'fresh') {
    dropSession(env.tab);
    revoke(kit, config, session); // 기다리지 않는다
    return { mode: 'guest', dropped: verdict };
  }
  if (!kit || !config) return { mode: 'offline' };
  const link = { kit, config, ...clientOf(env, kit, config, session) };
  let data;
  try {
    if (session.expires_at && session.expires_at <= env.now() + RENEW_BEFORE) {
      const renewed = await kit.refreshMongleSession(config, session);
      writeSession(env.tab, renewed);
      link.drop(); Object.assign(link, clientOf(env, kit, config, renewed));
    }
    data = await link.client.load();
  } catch (e) {
    if (!authLost(e)) return { mode: 'offline' };
    dropSession(env.tab);
    return { mode: 'lost' };
  }
  const account = data?.account;
  if (account?.status !== 'active' || !C.isAccountId(account.synk_user_id)) return { mode: 'offline' };
  const sessionId = (data.sessions ?? []).find((s) => s.current && !s.revoked)?.id ?? null;
  // 계정을 읽는 사이 다른 탭이 로그아웃하거나 「나중에」를 눌렀으면(마지막 로그아웃 시각이 이 세션을 받은 때보다 뒤다) 이 세션도 그 앞의 것이다.
  // 열 때처럼 버리고 폐기를 부른다(GPT 화면 GA3)
  if (sessionVerdict(session, { signedOut: signedOutAt(env.local) }) === 'stale') {
    const now = link.session() ?? session;
    dropSession(env.tab);
    link.drop();
    revoke(kit, config, now, sessionId); // 기다리지 않는다
    return { mode: 'guest', dropped: 'stale' };
  }
  // 다시 로그인 길을 거친 새 세션이 돌아왔다 — 「다시 확인」 표시를 지운다(5-A8). 이 세션을 받은 뒤에 다른 탭이 새로 적은 표시는 남긴다(GPT 화면 GA3)
  if (session.relogin && !(reloginAt(env.local) > session.at)) dropRelogin(env.local);
  const who = {
    id: account.synk_user_id,
    revision: data.learning?.revision ?? 0,
    learning: data.learning?.enabled === true,
    sync: data.capabilities?.learningSync === true,
    sessionId,
    email: maskEmail(emailOf(link.session()?.access_token)),
  };
  return { mode: !who.learning ? 'consent' : !who.sync ? 'sync-off' : 'account', who, link };
}

// 학습 기록 저장을 켠다(D4 「저장하기」) → 판이 오른 사람 또는 null(실패)
export async function enableLearning(who, link) {
  try {
    const r = await link.client.setLearning(true, who.revision);
    const revision = r?.learning?.revision ?? r?.revision ?? who.revision + 1;
    return { ...who, learning: true, revision };
  } catch { return null; }
}

// 로그인을 이어 둔다(D3 · D6 「열 때의 차례」) — 계정 코치를 열기 전에 서버의 세대와 문서를 먼저 읽는다. 받기가 안 되면 잇지 않는다(손님처럼 쓴다).
// 자물쇠 안에서 로그인 표시와 이은 기기 표지를 적고, 이 기기가 아는 그 계정의 세대를 따라잡은 뒤(그보다 낮은 칸은 지운다, 2-A2) 서버 문서를 합친다.
// again: 이미 이은 탭이 세대를 다시 받을 때(D7 「다른 기기」) — 로그인 표시를 새로 적지 않고, 표시가 없으면(그사이 로그아웃했다) 합치지 않는다.
// → { ok: true, gen, doc(그 세대의 계정 칸), clearedRevision } | { ok: false, why: 'offline' | 'auth' | 'off' | 'signed-out' }
export async function link(env, who, handle, settle, { again = false } = {}) {
  let got, cleared;
  try {
    got = await handle.client.trail.appState({ revision: who.revision, app: GAME_ID });
    // 마지막 전체 비우기를 못 읽으면 잇지 않는다. 못 읽은 것을 비운 적 없음(0)으로 두면 비우기 앞에 옮긴 책을 계정에 다시 넣는다. 인증 오류는 인증
    // 처리로 간다(GPT 화면 GA7)
    cleared = await handle.client.trail.lastClear();
  } catch (e) {
    return { ok: false, why: authLost(e) ? 'auth' : e?.code === 'WRITES_DISABLED' || e?.code === 'LEARNING_DISABLED' ? 'off' : 'offline' };
  }
  // 세대를 받기 전에는 잇지 않는다. 옮기기 요약도 받은 세대로만 만든다(GPT 화면 GA10)
  if (!Number.isSafeInteger(got?.gen) || got.gen < 0) return { ok: false, why: 'offline' };
  const serverGen = got.gen;
  const clearedRevision = Number.isSafeInteger(cleared?.lastClear?.revision) ? cleared.lastClear.revision : Number.isSafeInteger(cleared?.revision) ? cleared.revision : 0;
  const run = async () => {
    if (settle) await C.settleIn(env.local, C.readFloor(env.local), settle);
    if (again) { if (!C.signedIn(env.local, who.id)) return null; } else {
      // 처음 잇기는 자물쇠 안에서 세션의 나이를 다시 본다. 계정을 읽는 사이 다른 탭이 로그아웃했으면 그 탭이 지운 로그인 표시와 이은 기기 표지를
      // 다시 적지 않는다(GPT 화면 GA3)
      const s = handle.session?.() ?? null;
      if (!s || sessionVerdict(s, { signedOut: signedOutAt(env.local) }) !== 'fresh') return null;
      C.markSignedIn(env.local, who.id, env.now()); markLinked(env.local, env.now());
    }
    const gen = C.catchUp(env.local, who.id, serverGen);
    const mine = C.load(env.local, gen, who.id);
    // 서버 세대가 이 기기가 아는 세대보다 낮으면(그럴 수 없다) 서버 문서를 합치지 않고 이 기기 칸만 쓴다
    const doc = gen === serverGen ? C.mergeServer(mine, { version: got?.version ?? 0, doc: got?.doc ?? null }) : mine;
    C.save(env.local, doc, gen, who.id);
    return { gen, doc };
  };
  const done = await C.locked(env.locks, run);
  if (!done) return { ok: false, why: 'signed-out' };
  return { ok: true, gen: done.gen, doc: done.doc, clearedRevision };
}

// 계정 칸 올리기(D6) — 계정 칸이 바뀔 때마다 몇 초 모아 올리고, 부른 쪽이 화면이 가려질 때와 다시 연결될 때 kick({ now: true })을 부른다.
// hooks: { onGen(gen) 서버가 비워 세대가 올랐다(409 APP_GEN), onOff() 학습 저장이 꺼졌다, onAuth() 세션이 끊겼다, onDoc(doc) 칸이 서버 문서와 합쳐졌다 }
// → { kick, flush(ms, { last }) → 서버가 받은 저장 번호(못 받았으면 null), stop } — last는 로그아웃의 마지막 올리기다
export function uploader(env, who, handle, gen, hooks = {}) {
  let timer = null, running = null, again = false, stopped = false, closing = false;
  const slot = () => C.load(env.local, gen(), who.id);
  // 받음과 병합을 이 칸에 적어도 되는지 — 로그인 표시가 있고 세대가 그대로일 때다. 로그아웃의 마지막 올리기는 첫 자물쇠에서 표시를 이미 거둔
  // 뒤라 세대만 본다. 그러지 않으면 다른 기기가 먼저 올려 서버 판이 앞설 때 병합하지 못해 마지막 진도가 서버에 닿지 않는다(카본 화면 A2)
  const mine = (g) => (closing || C.signedIn(env.local, who.id)) && g === C.readFloor(env.local, who.id);
  async function once() {
    for (let tries = 0; tries < 3; tries += 1) {
      const sent = slot();
      const g = gen();
      if (sent.sync.saved <= sent.sync.acked && !sent.sync.dirty.length && sent.sync.got > 0) return sent.sync.acked;
      if (sent.sync.got === 0 && C.isEmpty({ ...sent, name: null }) && !sent.sync.dirty.length) return sent.sync.acked;
      try {
        const r = await handle.client.trail.saveAppState({ revision: who.revision, app: GAME_ID, gen: g, version: sent.sync.got, doc: C.toServer(sent) });
        const version = Number.isSafeInteger(r?.version) ? r.version : sent.sync.got + 1;
        let noted = false;
        await C.locked(env.locks, () => {
          if (!mine(g)) return;
          C.save(env.local, C.acknowledge(slot(), sent, version), g, who.id);
          noted = true;
        });
        // 받음을 이 계정의 지금 세대 칸에 적었을 때만 그 저장 번호를 준다. 세대가 바뀌어 못 적은 번호로 다른 칸을 지우지 않게 한다(GPT 화면 GA5)
        return noted ? sent.sync.saved : null;
      } catch (e) {
        if (e?.code === 'APP_STATE_VERSION') {
          await C.locked(env.locks, () => {
            if (!mine(g)) return;
            const merged = C.mergeServer(slot(), { version: e.version ?? 0, doc: e.doc ?? null });
            C.save(env.local, merged, g, who.id);
            if (!closing) hooks.onDoc?.(merged); // 로그아웃 중에는 화면을 다시 그리지 않는다
          });
          continue;
        }
        if (e?.code === 'APP_GEN' && Number.isSafeInteger(e.gen)) { hooks.onGen?.(e.gen); return null; }
        if (e?.code === 'WRITES_DISABLED' || e?.code === 'LEARNING_DISABLED' || e?.code === 'REVISION_CONFLICT') { hooks.onOff?.(e.code); return null; }
        if (authLost(e)) { hooks.onAuth?.(); return null; }
        return null; // 끊겼다 — 다음 kick이 다시 올린다
      }
    }
    return null;
  }
  const go = () => {
    if (running) { again = true; return running; }
    running = (async () => { let r; do { again = false; r = await once(); } while (again && !stopped); return r; })().finally(() => { running = null; });
    return running;
  };
  return {
    kick({ now = false } = {}) {
      if (stopped) return;
      clearTimeout(timer);
      if (now) go(); else timer = setTimeout(go, UPLOAD_DELAY);
    },
    flush(ms = UPLOAD_WAIT, { last = false } = {}) { if (last) closing = true; clearTimeout(timer); return within(go(), ms).catch(() => null); },
    stop() { stopped = true; clearTimeout(timer); },
  };
}

// 로그아웃 1(D3) — 진도 자물쇠 안에서 옮기다 만 책을 먼저 마친 뒤 「다시 확인」 표시와 마지막 로그아웃 시각을 적는다. id를 주면 그 계정의 로그인 표시와
// 그 계정 칸들의 이름 카드도 지운다(D4의 「나중에」는 계정 칸을 쓴 적이 없어 id 없이 부른다)
export function signOutMarks(env, id, settle) {
  return C.locked(env.locks, async () => {
    try {
      if (settle) await C.settleIn(env.local, C.readFloor(env.local), settle);
    } finally {
      // 기기 저장소가 가득 차 표시를 못 적어도 로그인 표시와 이름 카드는 지우고, 부른 쪽은 탭 세션 지우기와 폐기를 잇는다(GPT 화면 GA9)
      try { markRelogin(env.local, env.now()); } catch { /* 표시 없이 잇는다 */ }
      try { noteSignedOut(env.local, env.now()); } catch { /* 표시 없이 잇는다 */ }
      if (id) { C.dropSignedIn(env.local, id); C.dropNames(env.local, id); }
    }
  });
}

// 탭 세션을 지우고 폐기를 부른다(로그아웃 3) → 폐기했는지
function dropAndRevoke(env, who, handle) {
  const session = handle?.session?.() ?? readSession(env.tab);
  dropSession(env.tab);
  handle?.drop?.();
  return revoke(handle?.kit, handle?.config, session, who?.sessionId ?? null);
}

// 로그아웃(D3) — 1 표지, 2 올려 보기, 3 탭 세션 지우기와 폐기, 4 서버가 받은 만큼만 진도 지우기, 5 이은 기기 표지 지우기.
// keep: 진도를 지우지 않는다(D4 「열린 탭에서 꺼지면」 — 서버가 받지 않으므로 2도 건너뛴다). → { revoked, dropped }
export async function logout(env, who, handle, up, { settle = null, keep = false } = {}) {
  // 5는 이 로그아웃을 시작할 때의 이은 기기 표지만 지운다. 마지막 올리기와 폐기를 기다리는 사이 다른 탭이 새로 로그인해 다시 적은 표지는
  // 남긴다(계정 떼기 검수 GPT GA7)
  const linked = linkedAt(env.local);
  // 1이 실패해도(저장소가 가득 찼다) 3까지는 한다(GPT 화면 GA9)
  await signOutMarks(env, who.id, settle).catch(() => {});
  const at = C.readFloor(env.local, who.id);
  const acked = keep || !up ? null : await up.flush(UPLOAD_WAIT, { last: true });
  up?.stop();
  const revoked = await dropAndRevoke(env, who, handle);
  // 4는 받은 사본의 세대가 그대로이고 그사이 같은 계정이 이 기기에서 다시 로그인하지 않았을 때만 한다. 다시 로그인한 탭이 새 세대에서 아직 못 올린
  // 칸의 저장 번호가 우연히 같아도 지우지 않는다(GPT 화면 GA5)
  const dropped = keep ? false : await C.locked(env.locks, () => !C.signedIn(env.local, who.id) && C.dropIfAcked(env.local, who.id, acked, at));
  await C.locked(env.locks, () => { if (linkedAt(env.local) === linked) dropLinked(env.local); });
  return { revoked, dropped };
}

// 「나중에」와 learningSync가 꺼진 계정(D4) — 로그아웃의 1과 3처럼 「다시 확인」 표시를 적고 탭 세션을 지우고 폐기를 부른다. 로그인 표시와 이은 기기
// 표지는 적지 않는다(6-GA17). 1이 실패해도 3은 한다(GPT 화면 GA9)
export async function later(env, who, handle, settle = null) {
  await signOutMarks(env, null, settle).catch(() => {});
  return dropAndRevoke(env, who, handle);
}

// 처음 잇기가 다른 탭의 로그아웃보다 앞서 받은 세션이라 잇지 않았을 때(GPT 화면 GA3) — 열 때의 'stale'처럼 탭 세션을 지우고 폐기를 부른다. 표시는 그
// 로그아웃이 이미 적었다
export const dropStale = (env, who, handle) => dropAndRevoke(env, who, handle);

// 세션이 끊길 때(D3, 5-A7) — 진도 자물쇠 안에서 그 계정의 로그인 표시와 이름 카드를 지우고 탭 세션을 지운다. 진도는 계정 칸에 남는다
export async function sessionLost(env, id, handle = null) {
  await C.locked(env.locks, () => { C.dropSignedIn(env.local, id); C.dropNames(env.local, id); });
  dropSession(env.tab);
  handle?.drop?.();
}

// 계정에서 이 앱 기록 비우기(D7) — 계정 코치로 서버부터 비우고(그 코치가 이 기기의 계정 저장소와 손님 저장소의 낮은 세대 사본까지 지운다), 진도
// 자물쇠 안에서 옮기다 만 책을 먼저 마친 뒤 그 계정의 낮은 세대 칸을 지우고 새 세대를 적는다. to: 서버는 비웠고 이 기기를 못 지웠을 때 마저 할 세대
// → { ok: true, gen } | { ok: false, why: 'server' | 'device' | 'unknown', gen? }
export async function clearAccountApp(env, who, coach, { settle = null, to = null } = {}) {
  let r;
  try {
    r = await C.locked(env.locks, async () => {
      if (settle) {
        const s = await C.settleIn(env.local, C.readFloor(env.local), settle);
        if (!s.ok) return { ok: false, why: 'moving' };
      }
      const done = await coach.reset(to == null ? { scope: 'app' } : { scope: 'app', to });
      if (Number.isSafeInteger(done?.gen)) C.catchUp(env.local, who.id, done.gen);
      return done;
    });
  } catch { return { ok: false, why: 'server' }; }
  if (r?.ok === true) return { ok: true, gen: r.gen, guest: r.guest?.ok !== false };
  if (r?.why === 'moving') return r;
  if (r?.step === 'device') return { ok: false, why: 'device', gen: r.gen };
  return { ok: false, why: r?.known === false ? 'unknown' : 'server' };
}

// 계정에 남은 이 앱 기록 지우기(D4, 7-GA8) — 동의나 learningSync가 꺼진 계정에서 계정 코치 없이 서버의 이 앱 몫을 지운다. 서버가 비우면 진도 자물쇠
// 안에서 옮기다 만 책을 먼저 마치고, 그 계정으로 옮긴 낮은 세대 책의 손님 저장소 사본(guestCoach.dropBooks)과 이 기기의 그 계정 낮은 세대 칸을 지운 뒤
// 세대를 적는다. 손님 책은 지우지 않는다 → { ok: true, gen } | { ok: false, why }
export async function clearServerApp(env, who, handle, guestCoach, settle = null) {
  let gen;
  try {
    const now = await handle.client.trail.lastClearApp({ app: GAME_ID });
    const r = await handle.client.trail.clearApp({ revision: who.revision, app: GAME_ID, gen: Number.isSafeInteger(now?.gen) ? now.gen : 0 });
    gen = r?.gen;
  } catch (e) { return { ok: false, why: authLost(e) ? 'auth' : 'server' }; }
  if (!Number.isSafeInteger(gen)) return { ok: false, why: 'server' };
  await C.locked(env.locks, async () => {
    if (settle) await C.settleIn(env.local, C.readFloor(env.local), settle);
    try { await guestCoach?.dropBooks?.({ account: who.id, gen }); } catch { /* 손님 사본은 그 계정 코치가 다음에 열 때 지운다 */ }
    C.catchUp(env.local, who.id, gen);
  });
  return { ok: true, gen };
}

// 돌아옴 물음의 요약(D5 「언제 묻나」) — 책이 정하지 않은 책일 때만. current: 그 책의 사건 수와 마지막 번호(엔진 books().current)
// → { gist(옮기기 3의 요지 — 세대 포함), day(마친 Day 수), name(이름 카드가 있는지), email } | null
// 사건 수는 요지에만 쓰고 화면에 「답 N개」로 보이지 않는다. 세트 시작과 끝, 제시, 소리, 도움, 답을 모두 세어 답 수보다 몇 배 크기 때문이다
export function summaryOf(doc, current, who, gen) {
  if (!C.undecided(doc)) return null;
  return { gist: { ...C.gist(doc, current), gen }, day: C.doneCount(doc), name: Boolean(doc.name), email: who.email };
}

// 두기의 요지(D5 「이 기기에만 두기」) — 옮기기 3과 같은 요지에서 세대만 뺀다
export const withoutGen = ({ gen, ...rest }) => rest;

// 옮기기(D5 1~5) — 진도 자물쇠 안에서 옮기다 만 책을 먼저 마치고, 그 계정의 이 앱 세대를 몇 초 안에 다시 받아, 요지가 요약 때와 같을 때만 「옮기는 중」
// 칸과 옮김 표지(결정)를 쓰고 진도를 넘긴다. 계정 코치가 열려 있으면 그 코치가 표지를 쓰며 사건까지 넣는다(6을 먼저, 7-GA7).
// coaches: { guest, account } — 표지를 쓰고 책을 읽을 코치(계정 코치가 있으면 그것). want: 요약의 요지
// → { ok: true, doc(새 손님 책), moved(사건까지 넣었는지) } | { ok: false, why: 'moving' | 'offline' | 'changed' | 'failed', gist? }
export function moveBook(env, who, handle, turn, want, coaches, settle) {
  const writer = coaches.account ?? coaches.guest;
  if (!env.locks || !writer) return Promise.resolve({ ok: false, why: 'failed' });
  return env.locks.request(C.LOCK_NAME, async () => {
    const s = await C.settleIn(env.local, turn, settle);
    if (!s.ok) return { ok: false, why: 'moving' };
    // 이 자물쇠를 기다리는 사이 다른 탭이 로그아웃했거나 세션이 끊겼으면 옮기지 않는다. 로그인 표시는 이 자물쇠 안에서만 지워지므로 여기서 한 번
    // 보면 된다(GPT 화면 GA4)
    if (!C.signedIn(env.local, who.id)) return { ok: false, why: 'signed-out' };
    let gen;
    try {
      const got = await within(handle.client.trail.appState({ revision: who.revision, app: GAME_ID }), ASK_WAIT);
      gen = got?.gen;
    } catch { return { ok: false, why: 'offline' }; }
    if (!Number.isSafeInteger(gen)) return { ok: false, why: 'offline' };
    let read;
    // 책의 사건을 못 읽으면 요약과 견주지 못한 것이다. 빈 책으로 보아 통과시키지 않고 다시 묻는다(GPT 화면 GA11)
    try { read = await writer.books(); } catch { return { ok: false, why: 'changed', gist: null }; }
    const now = { ...C.gist(s.doc, read?.current), gen };
    if (!C.sameGist(now, want) || !C.undecided(s.doc)) return { ok: false, why: 'changed', gist: now };
    const id = env.uuid();
    const moving = { id, account: who.id, gen };
    C.save(env.local, { ...s.doc, moving }, turn);
    let r, threw = false;
    try { r = await writer.moveBook({ id, account: who.id, revision: who.revision, gen, book: s.doc.book }); } catch { threw = true; }
    // 부름이 던지면 표지를 썼는지 모른다. 「옮기는 중」 칸을 지우지 않고 엔진 꼬리에서 표지를 찾아 가린다 — 칸을 지우면 표지만 남은 책을 뒤에 다른
    // 계정이 옮겨 연습 기록과 진도가 두 계정으로 갈린다(Fable 화면 F2). 꼬리를 못 읽으면 칸을 둔 채 다음 자물쇠의 settleIn이 가린다
    if (threw) {
      let read = null;
      try { read = await settle?.books?.(); } catch { read = null; }
      if (!read) return { ok: false, why: 'failed' };
      const mark = (read.marked ?? []).find((m) => m.app === GAME_ID && m.book === s.doc.book);
      r = mark ? { ok: true, existing: true, mark, moved: { ok: false } } : { ok: false };
    }
    if (!r?.ok) {
      C.save(env.local, { ...s.doc, moving: null }, turn); // 표지를 쓰지 못했다 — 아무것도 바뀌지 않는다
      // 계정 코치가 받은 세대보다 새 세대를 이미 안다(다른 기기가 방금 비웠다). 이 세대로는 옮기지 않고 새 세대로 다시 요약해 묻는다(GPT 화면 GC2)
      if (r?.code === 'GEN_CHANGED') return { ok: false, why: 'changed', gist: null };
      return { ok: false, why: 'failed' };
    }
    // 표지가 이미 있으면 그 표지의 계정과 세대가 지금 것과 같을 때만 이어서 넘긴다. 다르면 그 책은 이미 다른 계정이나 세대로 정해졌다 — settleIn과
    // 같이 표지를 따라 넘기고(이름 카드는 버린다) 새 요약으로 다시 묻는다(Fable 화면 F2)
    if (r.existing && (r.mark?.account !== who.id || r.mark?.gen !== gen)) {
      const target = { account: r.mark?.account, gen: r.mark?.gen };
      if (C.isAccountId(target.account) && Number.isSafeInteger(target.gen) && target.gen >= 0) C.transfer(env.local, turn, s.doc, target, { name: false, uuid: env.uuid });
      else C.save(env.local, { ...s.doc, moving: null }, turn);
      return { ok: false, why: 'changed', gist: null };
    }
    const moved = Boolean(coaches.account) && r.moved?.ok !== false;
    if (moved) C.save(env.local, { ...s.doc, moving: { ...moving, imported: true } }, turn);
    const doc = C.transfer(env.local, turn, s.doc, { account: who.id, gen }, { name: true, uuid: env.uuid });
    return { ok: true, doc, moved };
  });
}

// 다른 탭이 로그아웃했거나 세션이 끊겨 그 계정의 로그인 표시가 지워졌는지, 「다시 확인」 표시가 새로 적혔는지(D3) — storage 사건 하나를 본다
export const signedOutBy = (event, id) => event.key === null || event.key === C.onKey(id) && event.newValue == null || event.key === RELOGIN_KEY && event.newValue != null;
