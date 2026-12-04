// 바깥 앱과의 약속. WORLD 앞면 틀(experiences/world-front/HOST.md)의 SYNKFrontHost와 같은 결이다.
// 같은 출처 부모 창에 SYNKCafeHost가 있으면 그것을 쓰고, 틀 안인데 아직 없으면 1.5초까지 기다린 뒤
// 이 기기의 localStorage로 혼자 돈다(설계 13-1).
//
// window.parent.SYNKCafeHost = {
//   owner?:    string                              // 저장 열쇠의 주인(synk.campusCafe.v1:u:<인코딩한 owner>). 없으면 local
//   storage?:  { getItem, setItem, removeItem }   // 값이나 Promise를 돌려도 된다. 없으면 localStorage
//   lang?:     'en' | 'ko'                         // 화면 언어
//   dramaContext?(): { storyDay?: boolean, cWindowUnmet?: boolean } | null
//                                                  // 측정 손님이 올 수 있는 날이면 칩을 하루 비운다(기획 4-4)
//   onLearningEvent?(event)                        // 학습 기록 줄(도움, 답, 넘어감, 말하기, 쓰기)
//   ready?(api)                                    // api = { abandonArrival(), setLang(lang), state() }
// }
import { browserBackend, memoryBackend } from '../core/cafe-store.mjs';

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
  const lang = host?.lang === 'ko' || host?.lang === 'en' ? host.lang : null;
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
    ready(api) {
      try {
        host?.ready?.(api);
      } catch {
        /* 같은 까닭 */
      }
    },
  };
}
