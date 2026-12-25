// 끝 화면. 처음 숨과 마지막 숨의 언덕, 다섯 단계 답, 다음에 할 일 둘.
import { RATING_LABELS } from '../core/index.mjs';
import { put } from '../ui/dom.mjs';
import { drawHills } from './hills.mjs';

const COOL_FROM_SEC = 600; // 초점 모으기를 이만큼 마친 손님에게는 3분 식히기를 먼저 권한다
const COOL_SEC = 180;

export function mountEnd(app) {
  const { root, session } = app;
  const $ = (id) => root.querySelector(`#${id}`);
  const slider = $('answer');
  let shown = null;

  const say = (value) => {
    const text = value ? RATING_LABELS[value] : '';
    put($('answerSay'), text);
    slider.dataset.set = String(Boolean(value));
    slider.setAttribute('aria-valuetext', text || '아직 고르지 않음');
    slider.style.setProperty('--at', String(((value || 3) - 1) / 4));
  };
  const rate = () => { const value = Number(slider.value); say(value); session.rateLastSession(value); };
  slider.addEventListener('input', rate);
  slider.addEventListener('click', rate); // 가운데를 고른 손님은 값이 바뀌지 않아 input이 오지 않는다
  slider.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); rate(); } });
  $('cool').addEventListener('click', () => app.enter('curtain', { scene: 'reset', length: COOL_SEC }));
  $('homeBtn').addEventListener('click', () => app.goHome());

  function redraw() { if (shown) drawHills($('chart'), shown.firstBreath, shown.lastBreath); }

  return {
    slider,
    redraw,
    open({ lastResult, protocol, chosenSec }) {
      shown = lastResult;
      const cool = protocol.id === 'focus' && lastResult.completed && chosenSec >= COOL_FROM_SEC;
      $('ask').hidden = !lastResult.recorded; // 30초를 못 채운 숨은 기록하지 않으니 답도 여쭙지 않는다
      slider.value = '3';
      say(0);
      $('cool').hidden = !cool;
      $('homeBtn').hidden = cool;
      $('again').classList.toggle('solid', !cool);
      redraw();
    },
  };
}
