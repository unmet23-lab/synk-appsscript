// 바깥 앱과의 약속. WORLD 앞면 틀(experiences/world-front/HOST.md)의 SYNKFrontHost와 같은 결이다.
// 같은 출처 부모 창에 SYNKCafeHost가 있으면 그것을 쓰고, 틀 안인데 아직 없으면 1.5초까지 기다린 뒤
// 이 기기의 localStorage로 혼자 돈다(설계 13-1).
//
// window.parent.SYNKCafeHost = {
//   owner?:    string                              // 저장 열쇠의 주인(synk.campusCafe.v1:u:<인코딩한 owner>). 없으면 local
//   storage?:  { getItem, setItem, removeItem }   // 값이나 Promise를 돌려도 된다. 없으면 localStorage
//   lang?:     'en' | 'mn' | 'ko'                  // 처음 열 화면 언어. 그 밖의 값은 없는 것으로 본다
//   pickLang?(lang)                                // 손님이 카페 안에서 화면 언어를 고르면 알린다. 있으면 그 고름은 바깥 앱이 맡아
//                                                  // 남기고, 카페는 이 기기의 화면 설정에 쓰지 않는다
//   dramaContext?(): { storyDay?: boolean, cWindowUnmet?: boolean } | null
//                                                  // 측정 손님이 올 수 있는 날이면 칩을 하루 비운다(기획 4-4)
//   onLearningEvent?(event)                        // 학습 기록 줄(도움, 답, 넘어감, 말하기, 쓰기)
//   ready?(api)                                    // api = { abandonArrival(), setLang(lang), state() }. setLang은 바깥 앱이
//                                                  // 언어를 바꿀 때 부르고, 카페는 그것을 pickLang으로 되돌려 알리지 않는다.
//                                                  // 저장을 읽고 고친 뒤, 무엇이든 저장하기 전에 부른다(WORLD 앱이 계정에서 받은 판을 들였는지 본다, README)
// }
import { browserBackend, memoryBackend } from '../core/cafe-store.mjs';
import { LANGS } from './cafe-i18n.mjs';

export const HOST_WAIT_MS = 1500;

function readHost(win) {
  try {
    if (win.parent && win.parent !== win && win.parent.SYNKCafeHost) return win.parent.SYNKCafeHost;
  } catch {
    /* 다른 출처면 부모를 읽을 수 없다 */
  }
  return null;
}

function framed(win) {
  try {
    return !!win.parent && win.parent !== win;
  } catch {
    return true;
  }
}

/** 틀 안이면 host가 붙을 때까지 waitMs까지 기다린다. */
export async function findHost(win = globalThis, { waitMs = HOST_WAIT_MS, sleep } = {}) {
  let host = readHost(win);
  if (!host && framed(win) && waitMs > 0) {
    const nap = sleep || ((ms) => new Promise((r) => win.setTimeout(r, ms)));
    for (let waited = 0; !host && waited < waitMs; waited += 100) {
      await nap(100);
      host = readHost(win);
    }
  }
  return wrapHost(host, win);
}

export function wrapHost(host, win = globalThis) {
  const local = host?.storage ? null : browserBackend(win);
  const storage = host?.storage || local || memoryBackend();
  const lang = LANGS.includes(host?.lang) ? host.lang : null;
  return {
    embedded: !!host,
    owner: typeof host?.owner === 'string' && host.owner ? host.owner : 'local',
    storage,
    persistent: !!(host?.storage || local),
    usesLocalStorage: !!local,
    lang,
    dramaContext() {
      try {
        return host?.dramaContext?.() || null;
      } catch {
        return null;
      }
    },
    learningEvent(ev) {
      try {
        host?.onLearningEvent?.(ev);
      } catch {
        /* 바깥 앱 오류가 놀이를 막지 않는다 */
      }
    },
    /** 손님이 고른 화면 언어를 바깥 앱에 알린다. 바깥 앱이 받지 않으면 false라서 카페가 이 기기에 남긴다. */
    pickLang(l) {
      if (typeof host?.pickLang !== 'function') return false;
      try {
        host.pickLang(l);
      } catch {
        /* 같은 까닭 */
      }
      return true;
    },
    ready(api) {
      try {
        host?.ready?.(api);
      } catch {
        /* 같은 까닭 */
      }
    },
  };
}
