/* 솔리오 화면 테마(docs/디자인/솔리오_로비리디자인_20261206/설계.md 1절). 라이트 = 시안 A 스튜디오 화이트, 다크 = 솔리오 순흑 옵시디언.
   2026-12-06 유호님 최종: 기본은 다크(night)다. 고른 값은 셋이다: night(다크, 기본) · day(라이트) · system(윈도 설정을 따름). 고른 값은 html[data-theme]와 localStorage('synk-platform-theme'),
   PC 앱 설정 파일(desktop-preferences.cjs가 쓰는 solio-theme.json)에 같이 둔다. 실제로 칠하는 색(실효 테마)은 light 또는 dark 둘뿐이다.
   모듈 맨 위에서는 DOM을 건드리지 않는다. 바뀌면 문서에 THEME_EVENT를 한 번 보내 로비(orb-face-view.mjs)가 바탕을 다시 칠하게 한다 */
export const THEME_KEY = 'synk-platform-theme';
export const THEMES = Object.freeze(['day', 'night', 'system']);
export const THEME_EVENT = 'synk:theme-change';
export const DARK_QUERY = '(prefers-color-scheme: dark)';

export const validTheme = v => THEMES.includes(v);
/* 고른 값과 시스템이 어두운지로 실제 칠할 색을 정한다 */
export function resolveTheme(theme, systemDark = false) {
  if (theme === 'day') return 'light';
  if (theme === 'system') return systemDark ? 'dark' : 'light';
  return 'dark';
}
/* 머리의 전환 단추: 지금 밝으면 다크로, 어두우면 라이트로 간다(시스템을 따르던 사람도 누르면 그 반대로 고정된다) */
export const toggledTheme = resolved => (resolved === 'dark' ? 'day' : 'night');

export function systemDark(win = globalThis) {
  try { return win.matchMedia?.(DARK_QUERY)?.matches === true; } catch { return false; }
}
export function readTheme({ doc = globalThis.document, storage = globalThis.localStorage } = {}) {
  const set = doc?.documentElement?.dataset?.theme;
  if (validTheme(set)) return set;
  try { const v = storage?.getItem?.(THEME_KEY); if (validTheme(v)) return v; } catch { /* 저장소를 못 읽으면 기본 */ }
  return 'night';
}
/* win.localStorage는 읽는 것만으로 SecurityError를 던질 수 있다. 그래도 문서에 적힌 값은 따른다(GPT 검수 GC6) */
export function readResolvedTheme({ doc = globalThis.document, win = doc?.defaultView || globalThis, storage } = {}) {
  let store = storage;
  if (store === undefined) { try { store = win?.localStorage || null; } catch { store = null; } }
  let theme = 'night';
  try { theme = readTheme({ doc, storage: store }); } catch { theme = 'night'; }
  return resolveTheme(theme, systemDark(win));
}
/* 고른 값을 문서와 저장소에 둔다. 값이 바뀌었을 때만 알린다. 돌려주는 값: 바뀌었으면 true */
export function applyTheme(theme, { doc = globalThis.document, storage = globalThis.localStorage } = {}) {
  if (!validTheme(theme) || !doc?.documentElement) return false;
  const was = doc.documentElement.dataset.theme;
  try { if (storage?.getItem?.(THEME_KEY) !== theme) storage?.setItem?.(THEME_KEY, theme); } catch { /* 저장소가 없어도 화면은 바뀐다 */ }
  if (was === theme) return false;
  doc.documentElement.dataset.theme = theme;
  const win = doc.defaultView || globalThis;
  try { if (typeof win.CustomEvent === 'function') doc.dispatchEvent(new win.CustomEvent(THEME_EVENT, { detail: { theme } })); } catch { /* 듣는 곳이 없어도 된다 */ }
  return true;
}
