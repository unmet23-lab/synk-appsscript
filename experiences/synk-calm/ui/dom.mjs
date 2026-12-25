// 화면 조각을 만들 때 함께 쓰는 작은 도구들
import { UI_COPY } from '../core/index.mjs';

export const ASSETS = './assets'; // 문서(index.html)에서 본 자리

// 확정 문구표(core/protocols.mjs)에 없는 짧은 화면 글
export const NEW_COPY = Object.freeze({ more: '더보기', fullscreen: '전체 화면', seconds: '초', close: '닫기', off: '꺼짐' });

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export function esc(str) {
  return String(str ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export const lengthOf = (sec) => (sec >= 60 ? `${Math.round(sec / 60)}${UI_COPY.minutesUnit}` : `${Math.max(1, Math.round(sec))}${NEW_COPY.seconds}`);

export function put(node, text) {
  if (node && node.textContent !== text) node.textContent = text;
}

export const ICON = Object.freeze({
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
});
