// 솔리오 로비(유호님 11-26 「두 화면만 바꿔」): 로그인과 「한 번에 처리」만 로비 바탕이다. 글자 명암비 · 이음 · 글꼴 파일을 지킨다.
// 12-06부터 원색 노랑 대신 라이트(시안 A 스튜디오 화이트)와 다크(시안 B 새틴 블랙) 두 테마다(docs/디자인/솔리오_로비리디자인_20261206/설계.md)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from './fixtures/orb-face-source.mjs';

const css = fs.readFileSync(new URL('../renderer/solio-lobby.css', import.meta.url), 'utf8');
const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const hex = name => { const m = new RegExp('--' + name + ':#([0-9A-F]{6})', 'i').exec(css); return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)); };
const over = (alpha, fg, bg) => fg.map((v, i) => v * alpha + bg[i] * (1 - alpha));
// 라이트 토큰은 #portal-entry 한 덩이, 다크 토큰은 data-lobby-theme="dark" 한 덩이다. 덩이마다 따로 읽는다
const LIGHT = '#portal-entry{--lobby-y:', DARK = '#portal-entry:has(.orb-stage[data-lobby-theme="dark"]),#portal-entry .orb-stage[data-lobby-theme="dark"]{';
function tokens(head) {
  const at = css.indexOf(head);
  assert.ok(at >= 0, head);
  const block = css.slice(at, css.indexOf('}', at));
  const m = name => new RegExp('--' + name + ':([^;}]+)').exec(block)?.[1]?.trim();
  const hexOf = name => { const v = /^#([0-9A-F]{6})$/i.exec(m(name)); assert.ok(v, name + ' is a hex'); return [0, 2, 4].map(i => parseInt(v[1].slice(i, i + 2), 16)); };
  const rgba = name => { const v = /^rgba\((\d+),(\d+),(\d+),([.\d]+)\)$/.exec(m(name)); assert.ok(v, name + ' is rgba'); return { rgb: v.slice(1, 4).map(Number), a: Number(v[4]) }; };
  return { block, raw: m, hex: hexOf, rgba };
}

test('ink reads on the yellow, the dim ink reads on the glass card and the yellow, and the yellow label reads on ink', () => {
  const y = hex('lobby-y'), ink = hex('lobby-ink');
  const alpha = name => Number(new RegExp('--' + name + ':rgba\\((\\d+),(\\d+),(\\d+),([.\\d]+)\\)').exec(css)[4]);
  const rgb = name => new RegExp('--' + name + ':rgba\\((\\d+),(\\d+),(\\d+),').exec(css).slice(1, 4).map(Number);
  // 사원증과 카드의 실제 바탕은 흰빛 유리(92%)가 노랑 위에 겹친 색이다(Fable F6: 「가장 밝은 흰빛」은 가장 좋은 경우였다)
  const glass = over(alpha('lobby-glass'), rgb('lobby-glass'), y);
  const mute = alpha('lobby-mute');
  assert.ok(ratio(ink, y) >= 7, 'ink on yellow ' + ratio(ink, y).toFixed(2));
  assert.ok(ratio(over(mute, ink, glass), glass) >= 4.5, 'mute on glass ' + ratio(over(mute, ink, glass), glass).toFixed(2));
  assert.ok(ratio(over(mute, ink, y), y) >= 4.5, 'mute on yellow ' + ratio(over(mute, ink, y), y).toFixed(2));
  assert.ok(ratio(y, ink) >= 7, 'yellow label on ink');
  // 초대 코드 칸의 자리표시 글도 노란 바탕 위 흐린 먹과 같은 색이다(카본 A3)
  assert.ok(css.includes('.invite input::placeholder{color:var(--lobby-mute)}'));
  for (const name of ['lobby-label2', 'lobby-label3']) {
    const fg = over(alpha(name), rgb(name), glass);
    assert.ok(ratio(fg, glass) >= 4.5, name + ' on glass over yellow ' + ratio(fg, glass).toFixed(2));
  }
  // 로비 위의 창 단추는 먹색이다(Fable F2: 흰 단추가 노랑 위 1.3:1이었다)
  const win = over(alpha('lobby-win'), rgb('lobby-win'), y);
  assert.ok(ratio(win, y) >= 4.5, 'window buttons on yellow ' + ratio(win, y).toFixed(2));
  assert.ok(css.includes('#portal-entry:has(.orb-stage[data-lobby]) .portal-window-actions button{color:var(--lobby-win)}'));
  assert.ok(css.includes('#portal-entry:has(.orb-stage[data-lobby]) .portal-window-actions button:focus-visible{outline:2px solid var(--lobby-ink)'));
  // 이름 단추의 초점 테는 로비에서 먹색이고(Fable F5), 구 단추는 바깥 테를 그리지 않는다(유호님 12-14)
  assert.ok(css.includes('#portal-entry .orb-stage[data-lobby] .here-orb:focus,#portal-entry .orb-stage[data-lobby] .here-orb:focus-visible{outline:none}'));
  assert.ok(css.includes('#portal-entry .orb-stage[data-lobby] .here-name:focus-visible{outline:2px solid var(--lobby-ink);outline-offset:2px}'));
  assert.doesNotMatch(css, /\.here-orb:focus(?:-visible)?[^{}]*\{[^}]*outline:(?!none)/);
  // 키보드로 구 단추에 오면 이름 글자가 먹색으로 밝아진다. 오늘 목록과 라이트의 원클릭 로비 모두다(PC 0.6.4 검수 GA2, 카본 A1)
  assert.ok(css.includes('#portal-entry .orb-stage[data-lobby] .here:has(.here-orb:focus-visible) .here-name{color:var(--lobby-ink)}'));
  assert.ok(!css.includes('[data-lobby="todo"] .here:has(.here-orb:focus-visible)'), 'the focus colour is not limited to the today list');
});

test('the space fan turns the lobby off, so its light-on-dark list never sits on the yellow', () => {
  assert.ok(view.includes("ui !== 'app' || stageEl.dataset.fan === '1' || 'community' in stageEl.dataset ? '' : 'todo' in stageEl.dataset ? 'todo' : ('oneclick' in stageEl.dataset || 'more' in stageEl.dataset || 'shop' in stageEl.dataset || 'ledger' in stageEl.dataset || 'work' in stageEl.dataset || 'custom' in stageEl.dataset || 'design' in stageEl.dataset || 'bizplan' in stageEl.dataset) && theme === 'light' ? 'oneclick' : ''"), '오늘, 내 가게와 더 보기의 첫 화면(12-15 한 목록), the 커스텀 list (12-07) the 내 가게 rooms (12-08) the 장부 room (12-19) the 가게 업무 room (12-23) take the lobby ground only in the light theme (dark sits right on the Solio black, 12-06 최종), and the fan and the always-black 커뮤니티 room still turn it off');
  assert.match(view, /else if \('fan' in stageEl\.dataset\) delete stageEl\.dataset\.fan;\r?\n\s*syncLobby\(\);/);
  // 커뮤니티 방은 어느 테마에서나 검정이다. 열고 닫을 때마다 로비를 다시 맞춰야 머리의 글과 구가 검정 위의 밝은 글로 바뀐다
  assert.ok(view.includes("if (open !== ('community' in stageEl.dataset)) { if (open) stageEl.dataset.community = '1'; else delete stageEl.dataset.community; syncLobby(); syncSubnav(); }"));
});

test('the lobby is only the sign-in ask and the first-run guide, and the canvas paints the same light or dark ground as the CSS (12-06)', () => {
  assert.ok(view.includes("stage.setBg?.(want ? (theme === 'dark' ? LOBBY_RGB_DARK : LOBBY_RGB_LIGHT) : [0, 0, 0]);"));
  const rgb = name => new RegExp('const ' + name + ' = \\[(\\d+), (\\d+), (\\d+)\\]').exec(view).slice(1).map(Number);
  assert.deepEqual(rgb('LOBBY_RGB_LIGHT'), [244, 245, 247]);
  assert.deepEqual(rgb('LOBBY_RGB_LIGHT'), tokens(LIGHT).hex('lobby-y'));
  assert.deepEqual(rgb('LOBBY_RGB_DARK'), [0, 0, 0], 'the dark lobby is the Solio pure black (12-06 최종)');
  assert.deepEqual(rgb('LOBBY_RGB_DARK'), tokens(DARK).hex('lobby-y'));
  assert.ok(!/const LOBBY_RGB = /.test(view), 'the single yellow is gone');
  assert.ok(!/#FED027/i.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'no raw yellow left in the lobby rules');
  // 로그인 층의 이음(data-*)은 그대로다
  for (const hook of ['data-orb-act="signin"', 'data-orb-act="signup"', 'data-portal-pane="invite"', 'data-ask-status-box', 'data-ask-note', 'data-portal-auth-feedback', 'data-ask-unconf', 'data-ask-actions']) assert.ok(view.includes(hook), hook);
});

test('the first screen (12-02, 솔리오_첫화면_20261201): no 그만하기, the 일감 · 사무실 groove, and the old card, its deck and the 다음 일 bar are gone', () => {
  assert.ok(!view.includes('그만하기') && !view.includes('data-orb-act="todo-stop"'), '카드가 곧 첫 화면이라 그만둘 곳이 없다');
  for (const hook of ['data-todo-wrap', 'data-orb-seg', 'data-seg-jelly', 'data-seg-dot']) assert.ok(view.includes(hook), hook);
  // 일감 겹창의 일반 카드(한 번에 처리), 그 뒤의 카드 더미, 머리 줄의 「다음 일」은 한 목록 판 2에서 걷었다(설계 4-5). 겹창은 처음 안내의 그릇으로 남는다
  for (const gone of ['data-todo-out', 'data-todo-bar', 'data-todo-deck', 'data-todo-acts', 'room-todo', 'todo-skip', 'todo-later']) assert.ok(!view.includes(gone), gone);
  // 방은 「SOLIO ⌄」 펼침의 방 목록으로 옮겼다. 오브제 줄은 세우지 않는다
  assert.match(view, /renderRail\(s, \[\], prog\);/);
  // 펼침의 「사무실」은 머리 탭과 같은 길(office-axis)로 보낸다(GPT 2차 검수 GA6)
  assert.ok(view.includes("'data-orb-act': 'room-go', 'data-orb-arg': r.go || r.key"));
  // 오른쪽 요약 레일(끝낸 일, 내 팀, 자주 쓰는 원클릭)은 한 목록 판 2에서 걷었다(설계 4-5)
  for (const gone of ['data-todo-done', 'data-done-list', 'data-rail-team', 'data-rail-quick']) assert.ok(!view.includes(gone), gone);
  assert.ok(!css.includes('.todo-done') && !fs.existsSync(new URL('../renderer/solio-side-rail.mjs', import.meta.url)));
  // 젤리 홈: 회색 홈 하나와 흰 알약(유호님 11-27). 노란 바탕 위에서는 먹색 글이다
  assert.ok(css.includes('#portal-entry .orb-stage[data-lobby] .seg button:hover,#portal-entry .orb-stage[data-lobby] .seg button[aria-selected="true"]{color:var(--lobby-ink)}'));
});

test('the lobby stylesheet comes after the face sheet, its one font ships with the app, and every rule stays under #portal-entry', () => {
  const html = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('./solio-lobby.css') > html.indexOf('./orb-face.css'));
  assert.match(css, /src:url\('\/assets\/launcher\/NotoSerifDisplay-Light-latin\.woff2'\)/);
  assert.ok(fs.existsSync(new URL('../assets/launcher/NotoSerifDisplay-Light-latin.woff2', import.meta.url)));
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [...plain.matchAll(/(^|[{}])\s*([^{}@]+?)\s*\{/g)].map(m => m[2].trim()).filter(s => s && !/^(from|to)$/.test(s));
  assert.ok(selectors.length > 40);
  for (const sel of selectors) for (const one of sel.split(',')) assert.ok(/^#portal-entry\b|^html\[data-motion="reduced"\] #portal-entry\b/.test(one.trim()), 'scoped: ' + one.trim());
});

test('both themes keep the contrast: ink 7:1 on the ground, dim ink 4.5:1 on cards and ground, window buttons 4.5:1, the filled button 7:1 (12-06)', () => {
  for (const [name, head] of [['light', LIGHT], ['dark', DARK]]) {
    const t = tokens(head), y = t.hex('lobby-y'), ink = t.hex('lobby-ink');
    const on = (tok, bg) => { const v = t.rgba(tok); return over(v.a, v.rgb, bg); };
    const glass = on('lobby-glass', y);
    assert.ok(ratio(ink, y) >= 7, name + ' ink on ground ' + ratio(ink, y).toFixed(2));
    assert.ok(ratio(t.hex('lobby-label'), glass) >= 7, name + ' label on card ' + ratio(t.hex('lobby-label'), glass).toFixed(2));
    for (const tok of ['lobby-mute', 'lobby-label2', 'lobby-label3']) {
      for (const [where, bg] of [['card', glass], ['ground', y], ['back card', t.hex('lobby-back')]]) {
        const fg = on(tok, bg);
        assert.ok(ratio(fg, bg) >= 4.5, `${name} ${tok} on ${where} ${ratio(fg, bg).toFixed(2)}`);
      }
    }
    assert.ok(ratio(on('lobby-win', y), y) >= 4.5, name + ' window buttons ' + ratio(on('lobby-win', y), y).toFixed(2));
    assert.ok(ratio(t.hex('lobby-btn-fg'), t.hex('lobby-btn-bg')) >= 7, name + ' filled button ' + ratio(t.hex('lobby-btn-fg'), t.hex('lobby-btn-bg')).toFixed(2));
    // 끝낸 일과 레일 글은 로비 바탕 위 주 잉크와 흐린 잉크다
    assert.ok(ratio(ink, glass) >= 7, name + ' ink on card');
  }
  // 정해진 값(설계 1절)
  const L = tokens(LIGHT), D = tokens(DARK);
  assert.deepEqual([L.raw('lobby-y'), L.raw('lobby-ink'), L.raw('lobby-btn-bg'), L.raw('lobby-btn-fg'), L.raw('lobby-accent'), L.raw('lobby-back')], ['#F4F5F7', '#111113', '#111113', '#FFFFFF', '#EAB308', '#FAFBFD']);
  assert.deepEqual([D.raw('lobby-y'), D.raw('lobby-ink'), D.raw('lobby-btn-bg'), D.raw('lobby-btn-fg'), D.raw('lobby-accent'), D.raw('lobby-back')], ['#000000', '#F3F1EC', '#F3F1EC', '#0B0B0D', '#E2C482', '#08080A']);
  // 주 버튼(로그인 사원증, 카드)은 버튼 토큰을 쓴다. 노랑 글씨를 먹 위에 두던 옛 짝은 없다
  assert.ok(css.includes('.way-main{flex:1 1 auto;max-width:none;height:52px;border-radius:12px;background:var(--lobby-btn-bg);border-color:var(--lobby-btn-bg);color:var(--lobby-btn-fg)'));
  assert.ok(css.includes('.todo-main{background:var(--lobby-btn-bg);border-color:var(--lobby-btn-bg);color:var(--lobby-btn-fg)'));
  assert.ok(!/color:var\(--lobby-y\)/.test(css));
  // 다크에서 젤리 알약은 오프화이트 위 검정 글, 왼쪽 위 구는 가는 빛 테를 두른다
  assert.ok(css.includes('#portal-entry .orb-stage[data-lobby][data-lobby-theme="dark"] .seg .jelly{background:#F3F1EC'));
  assert.ok(css.includes('#portal-entry .orb-stage[data-lobby][data-lobby-theme="dark"] .seg button[aria-selected="true"]{color:#0B0B0D}'));
  assert.ok(ratio([11, 11, 13], [243, 241, 236]) >= 7);
  // 빛 테는 44px 단추가 아니라 안의 구(지름 26px)에 붙은 27px 테다(12-06 Electron 화면 검수)
  assert.ok(css.includes('#portal-entry .orb-stage[data-lobby][data-lobby-theme="dark"] .here-orb{position:relative}'));
  assert.ok(css.includes('#portal-entry .orb-stage[data-lobby][data-lobby-theme="dark"] .here-orb::after{content:"";position:absolute;left:50%;top:50%;width:27px;height:27px;transform:translate(-50%,-50%);border-radius:50%;box-shadow:0 0 0 1px rgba(243,241,236,.20);pointer-events:none}'));
  assert.ok(!/\.here-orb\{[^}]*box-shadow/.test(css), 'no ring on the 44px button itself');
  // 처음 안내의 고르는 줄 알약(다크): 짙은 유리 결 위 오프화이트 글
  assert.ok(D.raw('lobby-pill').includes('#2C2C32') && D.raw('lobby-pill-ink') === '#F3F1EC');
  assert.ok(ratio([243, 241, 236], [44, 44, 50]) >= 7 && ratio([243, 241, 236], [34, 34, 39]) >= 7);
});

test('the face reads the chosen theme, follows the system setting while it is on screen, and lets it go on dispose (12-06)', () => {
  assert.ok(view.includes("import { THEME_EVENT, DARK_QUERY, applyTheme, readResolvedTheme, toggledTheme } from './solio-theme.mjs';"));
  assert.ok(view.includes('stageEl.dataset.lobbyTheme = theme'));
  assert.ok(view.includes("darkQuery?.addEventListener?.('change', onThemeChange)") && view.includes("darkQuery?.removeEventListener?.('change', onThemeChange)"));
  assert.ok(view.includes('doc.addEventListener?.(THEME_EVENT, onThemeChange)') && view.includes('doc.removeEventListener?.(THEME_EVENT, onThemeChange)'));
});

test('the quiet theme switch sits in the head beside 커뮤니티, shows the moon or the sun, and only on the lobby (12-06)', () => {
  const btn = /<button class="theme-btn"[^>]*>/.exec(view)?.[0] || '';
  for (const attr of ['data-orb-act="toggle-theme"', 'data-theme-toggle', 'aria-label="다크 테마로 바꾸기"']) assert.ok(btn.includes(attr), attr);
  assert.ok(view.includes('<use href="#i-moon"/>') && view.includes('<use href="#i-sun"/>'));
  const html = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="i-moon"') && html.includes('id="i-sun"'));
  assert.ok(view.indexOf('data-theme-toggle') > view.indexOf('data-community-btn'), '커뮤니티 다음에 선다');
  assert.ok(css.includes('#portal-entry .theme-btn{display:none}'), '검정 방 위에서는 서지 않는다');
  assert.match(css, /#portal-entry \.orb-stage\[data-lobby="todo"\] \.theme-btn:not\(\[hidden\]\)\{[^}]*right:calc\(max\(clamp\(20px,9\.5vw,168px\),152px\) \+ var\(--ib-w,0px\) \+ var\(--cm-w,0px\)\)/);
  assert.ok(view.includes("const label = theme === 'dark' ? '라이트 테마로 바꾸기' : '다크 테마로 바꾸기';"));
  assert.ok(view.includes('desk.update({ theme: next })'), 'the switch also saves to the PC app settings');
});

test('solio-theme: day, night and system resolve to light or dark (dark by default, 12-06 최종), the switch flips the painted one, and applying writes the page and the store once (12-06)', async () => {
  const { THEMES, THEME_KEY, THEME_EVENT, resolveTheme, toggledTheme, readTheme, applyTheme } = await import('../renderer/solio-theme.mjs');
  assert.deepEqual(THEMES, ['day', 'night', 'system']);
  assert.equal(THEME_KEY, 'synk-platform-theme');
  assert.deepEqual([resolveTheme('day', true), resolveTheme('night', false), resolveTheme('system', true), resolveTheme('system', false), resolveTheme('neon', true)], ['light', 'dark', 'dark', 'light', 'dark']);
  assert.deepEqual([toggledTheme('light'), toggledTheme('dark')], ['night', 'day']);
  const store = new Map(), storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const events = [], doc = { documentElement: { dataset: {} }, defaultView: { CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } } }, dispatchEvent: e => events.push([e.type, e.detail.theme]) };
  assert.equal(readTheme({ doc, storage }), 'night', 'nothing saved reads as dark, the default');
  assert.equal(applyTheme('night', { doc, storage }), true);
  assert.deepEqual([doc.documentElement.dataset.theme, store.get(THEME_KEY), events], ['night', 'night', [[THEME_EVENT, 'night']]]);
  assert.equal(applyTheme('night', { doc, storage }), false, 'the same value does not ring again');
  assert.equal(applyTheme('dark', { doc, storage }), false, 'only the three words are taken');
  assert.equal(readTheme({ doc: null, storage }), 'night', 'the store alone is enough at start');
});

test('solio-theme: a localStorage getter that throws SecurityError or a failing getItem still follows the page theme (GPT 검수 GC6)', async () => {
  const { readResolvedTheme, readTheme } = await import('../renderer/solio-theme.mjs');
  const doc = { documentElement: { dataset: { theme: 'night' } } };
  const win = { matchMedia: () => ({ matches: false }) };
  Object.defineProperty(win, 'localStorage', { get() { throw Object.assign(new Error('denied'), { name: 'SecurityError' }); } });
  assert.equal(readResolvedTheme({ doc, win }), 'dark', 'the html[data-theme] value wins even when the store cannot be read');
  const broken = { getItem() { throw new Error('denied'); } };
  assert.equal(readTheme({ doc: { documentElement: { dataset: {} } }, storage: broken }), 'night');
  assert.equal(readResolvedTheme({ doc, win, storage: broken }), 'dark');
  assert.equal(readResolvedTheme({ doc: { documentElement: { dataset: { theme: 'system' } } }, win: { matchMedia: () => ({ matches: true }), get localStorage() { throw new Error('x'); } } }), 'dark');
});

test('PC 보안 진단은 진단 다리가 있을 때만 열고, 점검실에서 열면 닫을 때 점검실 원클릭으로 온다(12-07)', () => {
  const face = fs.readFileSync(new URL('../renderer/orb-face.mjs', import.meta.url), 'utf8');
  // 2026-12-07: 진단 다리가 있을 때만 열고, 점검실에서 열면 돌아올 곳 없이 닫을 때 점검실 원클릭으로 온다(설계 0절 P1-3)
  assert.match(face, /if \(key === 'pc'\) \{\r?\n\s*if \(!pcBridge\) return false;/);
  assert.ok(face.includes('if (fromCheckup) { asideBack = null; asideParent = null;'));
});
