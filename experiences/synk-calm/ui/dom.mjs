// 화면 조각을 만들 때 함께 쓰는 작은 도구들
import { UI_COPY } from '../core/index.mjs';

export const ASSETS = './assets'; // 문서(index.html)에서 본 자리

// 확정 문구표(core/protocols.mjs)에 없는 짧은 화면 글
export const NEW_COPY = Object.freeze({
  more: '더보기',
  fullscreen: '전체 화면',
  scenes: '장면',
  seconds: '초',
  inhaleShort: '들숨',
  exhaleShort: '날숨',
  inhaleTwice: '두 번 들숨',
  liftUnrated: '아직 고르지 않음',
  duration: '세션 시간',
  close: '닫기',
  off: '꺼짐',
});

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v) => clamp(v, 0, 1);
/** 화면의 점에 맞춘 자리. 글과 가는 선이 점과 점 사이에 걸쳐 흐려지지 않는다 */
export const onDot = (v) => { const d = window.devicePixelRatio || 1; return Math.round(v * d) / d; };

export function esc(str) {
  return String(str ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function clockOf(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
export const minutesOf = (sec) => `${Math.max(1, Math.round(sec / 60))}${UI_COPY.minutesUnit}`;
export const lengthOf = (sec) => (sec >= 60 ? `${Math.round(sec / 60)}${UI_COPY.minutesUnit}` : `${Math.max(1, Math.round(sec))}${NEW_COPY.seconds}`);

/** 이름은 두 줄, 첫 줄은 가늘게 둘째 줄은 굵게(문구는 그대로 두고 줄만 나눈다) */
export function twoLines(text) {
  const at = text.indexOf(' ');
  return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + 1)];
}

export function put(node, text) {
  if (node && node.textContent !== text) node.textContent = text;
}

export const ICON = Object.freeze({
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 9.5h3l4-3.4v11.8l-4-3.4h-3z"/><path class="wave" d="M15 9.2c1.1.8 1.7 1.7 1.7 2.8s-.6 2-1.7 2.8"/><path class="wave" d="M17.6 6.6c1.9 1.5 2.9 3.3 2.9 5.4s-1 3.9-2.9 5.4"/><path class="mute" d="M15.5 9.6l4.6 4.8M20.1 9.6l-4.6 4.8"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
});

export const brandMarkup = `<span class="brand"><img class="brand-logo" src="${ASSETS}/brand/synk-master-white.svg" alt="SYNK" /><span class="brand-calm">Calm</span></span>`;
