// WORLD(SYNK LEVEL)에 등록된 OAuth 클라이언트로 로그인하고 제자리로 돌아가는 앱의 쓰임(intent)을 적고 읽는다.
// SYNK HANGUL 365(mongle-login.mjs)와 SYNK LEVEL의 공부 화면(level-login.mjs)이 함께 쓴다.
// 돌아갈 주소는 앱마다 제 파일에 고정하고 여기서는 받지 않는다. 쓰임은 같은 탭의 PKCE state와 만료 시각에 묶는다.
//   - 콜백이 취소나 오류로 끝나도 쓰임을 지우지 않는다(5-A8). 그 화면의 「SYNK ID로 로그인」과 「연결 다시 확인」이 같은 쓰임을 새 state에 다시
//     묶어 그 앱으로 돌아간다(주소를 비운 뒤의 다시 시작은 client.mjs가 그 문서 동안 기억한다). 다른 로그인의 콜백(state가 다름)이 오면 그때 지운다.
//   - 콜백이 아닌 주소로 새로 연 화면(같은 탭의 다른 로그인 등)은 남은 쓰임을 가로채지 않는다(카본 화면 B2).
export const PENDING = 'synk.oauth.pending.world';
const TTL = 600000;
export const fresh = (at, now) => Number.isFinite(at) && at <= now && now - at <= TTL;
export const read = (storage, key) => {
  try { return JSON.parse(storage.getItem(key) || 'null'); } catch { return null; }
};
export const shaped = intent => intent?.v === 1 && typeof intent.state === 'string' && intent.state.length >= 32
  && typeof intent.clientId === 'string' && typeof intent.redirectUri === 'string' && (intent.relogin === undefined || intent.relogin === true);

// 지금 탭의 WORLD 로그인 요청(beginOAuth가 적은 PKCE 요청)에 key 앱의 쓰임을 묶는다. 앱이 로그인을 시작할 때와 계정 화면의 로그인 단추가 부른다.
export function rememberIntent(storage, key, { now = Date.now(), extra = {} } = {}) {
  const pending = read(storage, PENDING);
  if (!pending || typeof pending.state !== 'string' || pending.state.length < 32 || !fresh(pending.createdAt, now))
    throw Error('로그인을 다시 시작해 주세요.');
  const intent = { v: 1, state: pending.state, createdAt: pending.createdAt, redirectUri: pending.redirectUri, clientId: pending.clientId, ...extra };
  storage.setItem(key, JSON.stringify(intent));
  return intent;
}

// 이 탭의 key 앱 쓰임 → 쓰임이나 null. 콜백(code · error)이 실린 주소에서만 쓰임을 돌려주고, 그 콜백이 이 쓰임의 것인지도 본다. 콜백이 아닌
// 주소에서는 살아 있는 쓰임도 지우지 않고 null이다. 코드 교환 자체(state · PKCE · 돌아온 주소)는 바로 뒤의 consumeCallback이 검증한다.
// 이 함수는 쓰임의 결속만 맡는다.
export function callbackIntent({ storage, key, url, product, now = Date.now() }) {
  if (product !== 'world') return null;
  const raw = storage.getItem(key);
  if (!raw) return null;
  const drop = () => { storage.removeItem(key); return null; };
  const intent = read(storage, key);
  if (!shaped(intent) || !fresh(intent.createdAt, now)) return drop();
  const params = new URL(url).searchParams;
  if (!params.has('code') && !params.has('error')) return null;
  if (params.get('state') !== intent.state) return drop();
  if (params.has('error')) return intent;
  const pending = read(storage, PENDING);
  if (!pending || pending.state !== intent.state || pending.clientId !== intent.clientId || pending.redirectUri !== intent.redirectUri)
    return drop();
  return intent;
}

// 코드를 바꾼 세션을 그 앱의 칸에 두기 직전에 본다 → 살아 있는 쓰임. 그사이 쓰임이 바뀌었거나 세션이 비었으면 던진다.
export function settledIntent(storage, key, session, intent) {
  const live = read(storage, key);
  if (!intent || live?.state !== intent.state || typeof session?.access_token !== 'string' || !session.access_token)
    throw Error('로그인 연결이 바뀌었어요. 다시 시작해 주세요.');
  return live;
}
