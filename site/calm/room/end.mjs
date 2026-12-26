// 끝 화면. 처음 숨과 마지막 숨의 언덕, 다음에 할 일 둘. 어땠는지는 묻지 않는다.
import { drawHills } from './hills.mjs';

const COOL_FROM_SEC = 600; // 초점 모으기를 이만큼 마친 손님에게는 3분 식히기를 먼저 권한다
const COOL_SEC = 180;

export function mountEnd(app) {
  const $ = (id) => app.root.querySelector(`#${id}`);
  let shown = null;

  $('cool').addEventListener('click', () => app.enter('curtain', { scene: 'reset', length: COOL_SEC }));
  $('homeBtn').addEventListener('click', () => app.goHome());

  function redraw() { if (shown) drawHills($('chart'), shown.firstBreath, shown.lastBreath); }

  return {
    redraw,
    open({ lastResult, protocol, chosenSec }) {
      shown = lastResult;
      const cool = protocol.id === 'focus' && lastResult.completed && chosenSec >= COOL_FROM_SEC;
      $('cool').hidden = !cool;
      $('homeBtn').hidden = cool;
      $('again').classList.toggle('solid', !cool);
      redraw();
    },
  };
}
