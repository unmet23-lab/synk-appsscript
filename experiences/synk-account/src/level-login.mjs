// SYNK LEVEL의 공부 화면(/level/)에서 시작한 SYNK ID 로그인을 마치고 그 화면으로 돌려보낸다.
// /level/과 /world/는 한 상품이라 세션도 같은 칸 하나를 쓴다. 한쪽에서 로그인했으면 같은 탭의 다른 쪽에서 다시 묻지 않고, 로그아웃도 함께 된다.
// SYNK HANGUL 365(mongle-login.mjs)와 다른 점은 둘이다. 세션을 따로 두지 않고, 「다시 확인」 길이 없다.
import { callbackIntent, rememberIntent, settledIntent } from './login-intent.mjs';

export const LEVEL_INTENT = 'synk.level.login.intent';
export const LEVEL_SESSION = 'synk.oauth.session.world';
export const LEVEL_HOME = '/level/';

export const rememberLevelLogin = (storage, { now = Date.now() } = {}) => rememberIntent(storage, LEVEL_INTENT, { now });
export const levelIntent = (input) => callbackIntent({ ...input, key: LEVEL_INTENT });

// 코드를 바꾼 세션을 SYNK LEVEL의 탭 세션 칸에 두고 쓰임을 지운다 → 돌아갈 주소
export function finishLevelLogin(storage, session, intent) {
  settledIntent(storage, LEVEL_INTENT, session, intent);
  storage.setItem(LEVEL_SESSION, JSON.stringify(session));
  storage.removeItem(LEVEL_INTENT);
  return LEVEL_HOME;
}
