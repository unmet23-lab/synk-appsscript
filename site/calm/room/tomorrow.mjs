// 내일은 가볍게. 밤에 자는 노야 곁에서 누르면 등이 낮아지고, 다음 날에는 앱이 방 하나만 놓는다(calm.mjs). 다시 누르면 무른다.
import { LIGHT_COPY } from '../core/index.mjs';
import { put } from '../ui/dom.mjs';

/** asks는 지금 방이 내일을 여쭙는지, answer는 고른 뒤에 방이 하는 대답 */
export function mountTomorrow(app, { asks, answer }) {
  const { root, storage } = app;
  const keys = root.querySelectorAll('[data-tomorrow]');
  let on = false;

  /** 단추와 등을 지금에 맞춘다 */
  function sync() {
    const shown = asks();
    on = shown && storage.isLightTomorrow();
    root.dataset.low = String(on);
    const text = LIGHT_COPY[storage.isLight() ? 'again' : 'ask'];
    for (const key of keys) {
      key.hidden = !shown;
      put(key.firstElementChild, text);
      key.firstElementChild.dataset.label = text;
      key.setAttribute('aria-pressed', String(on));
    }
  }

  for (const key of keys) {
    key.addEventListener('click', () => {
      const want = !on;
      const kept = storage.setLightTomorrow(want);
      sync();
      answer(kept ? LIGHT_COPY[want ? 'yes' : 'no'] : LIGHT_COPY.failed, on);
    });
  }
  return { sync, get on() { return on; } };
}
