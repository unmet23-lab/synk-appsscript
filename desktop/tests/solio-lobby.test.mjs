// 솔리오 로비(유호님 11-26 「두 화면만 바꿔」): 로그인과 「한 번에 처리」만 로비 바탕이다. 글자 명암비 · 이음 · 글꼴 파일을 지킨다.
// 12-06부터 원색 노랑 대신 라이트(시안 A 스튜디오 화이트)와 다크(시안 B 새틴 블랙) 두 테마다(docs/디자인/솔리오_로비리디자인_20261206/설계.md)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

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
});

test('the space fan turns the lobby off, so its light-on-dark list never sits on the yellow', () => {
  assert.ok(view.includes("ui !== 'app' || stageEl.dataset.fan === '1' || 'community' in stageEl.dataset ? '' : 'todo' in stageEl.dataset ? 'todo' : ('oneclick' in stageEl.dataset || 'more' in stageEl.dataset || 'custom' in stageEl.dataset || 'design' in stageEl.dataset || 'bizplan' in stageEl.dataset) && theme === 'light' ? 'oneclick' : ''"), '오늘, 더 보기(12-15 한 목록), the 커스텀 list (12-07) and the 내 가게 rooms (12-08) take the lobby ground only in the light theme (dark sits right on the Solio black, 12-06 최종), and the fan and the always-black 커뮤니티 room still turn it off');
  assert.match(view, /else if \('fan' in stageEl\.dataset\) delete stageEl\.dataset\.fan;\r?\n\s*syncLobby\(\);/);
  // 커뮤니티 방은 어느 테마에서나 검정이다. 열고 닫을 때마다 로비를 다시 맞춰야 머리의 글과 구가 검정 위의 밝은 글로 바뀐다
  assert.ok(view.includes("if (open !== ('community' in stageEl.dataset)) { if (open) stageEl.dataset.community = '1'; else delete stageEl.dataset.community; syncLobby(); }"));
});

test('the lobby is only the sign-in ask and an open queue card, and the canvas paints the same light or dark ground as the CSS (12-06)', () => {
  assert.ok(view.includes("stage.setBg?.(want ? (theme === 'dark' ? LOBBY_RGB_DARK : LOBBY_RGB_LIGHT) : [0, 0, 0]);"));
  const rgb = name => new RegExp('const ' + name + ' = \\[(\\d+), (\\d+), (\\d+)\\]').exec(view).slice(1).map(Number);
  assert.deepEqual(rgb('LOBBY_RGB_LIGHT'), [244, 245, 247]);
  assert.deepEqual(rgb('LOBBY_RGB_LIGHT'), tokens(LIGHT).hex('lobby-y'));
  assert.deepEqual(rgb('LOBBY_RGB_DARK'), [0, 0, 0], 'the dark lobby is the Solio pure black (12-06 최종)');
  assert.deepEqual(rgb('LOBBY_RGB_DARK'), tokens(DARK).hex('lobby-y'));
  assert.ok(!/const LOBBY_RGB = /.test(view), 'the single yellow is gone');
  assert.ok(!/#FED027/i.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'no raw yellow left in the lobby rules');
  // 로그인 층의 이음(data-*)은 그대로다
  for (const hook of ['data-orb-act="signin"', 'data-orb-act="signup"', 'data-portal-pane="invite"', 'data-ask-status-box', 'data-ask-note', 'data-portal-auth-feedback', 'data-ask-unconf', 'data-ask-actions', 'data-todo-deck']) assert.ok(view.includes(hook), hook);
});

test('the first screen (12-02, 솔리오_첫화면_20261201): no 그만하기, a 나가는 것 line, the finished list beside the card and the 일감 · 사무실 groove', () => {
  assert.ok(!view.includes('그만하기') && !view.includes('data-orb-act="todo-stop"'), '카드가 곧 첫 화면이라 그만둘 곳이 없다');
  for (const hook of ['data-todo-wrap', 'data-todo-out', 'data-todo-done', 'data-done-list', 'data-done-all', 'data-done-ai', 'data-orb-seg', 'data-seg-jelly', 'data-seg-dot']) assert.ok(view.includes(hook), hook);
  // 방은 「SOLIO ⌄」 펼침의 방 목록으로 옮겼다. 오브제 줄은 세우지 않는다
  assert.match(view, /renderRail\(s, \[\], prog\);/);
  // 펼침의 「사무실」은 머리 탭과 같은 길(office-axis)로 보낸다(GPT 2차 검수 GA6)
  assert.ok(view.includes("'data-orb-act': 'room-go', 'data-orb-arg': r.go || r.key"));
  // 카드 칸 760px과 끝낸 일 칸 340px이 나란히 서고, 그만큼 넓지 않은 창은 끝낸 일을 카드 아래에 둔다(시안 1180px)
  assert.ok(css.includes('#portal-entry .orb-stage[data-lobby="todo"][data-done] .todo-wrap{grid-template-columns:minmax(0,760px) 340px}'));
  assert.match(css, /@media \(max-width:1179px\)\{\s*#portal-entry \.orb-stage\[data-lobby="todo"\]\[data-done\] \.todo-wrap\{grid-template-columns:minmax\(0,780px\)\}/);
  // 끝낸 일 칸은 첫 화면(로비)에서만 선다. 다른 방 위에 남지 않는다
  assert.ok(css.includes('#portal-entry .todo-done{display:none}'));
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

test('the right rail keeps the finished list hooks and adds the team card and the one-click shortcuts without middle dots (12-06)', () => {
  for (const hook of ['data-todo-done', 'data-done-n', 'data-done-list', 'data-done-all', 'data-done-ai', 'data-rail-team', 'data-rail-quick']) assert.ok(view.includes(hook), hook);
  assert.ok(view.includes('id="orb-done-h"'));
  assert.ok(view.includes("{ 'data-orb-act': 'room-go', 'data-orb-arg': q.key }") && view.includes("{ 'data-orb-act': 'room-go', 'data-orb-arg': team.go.key }"));
  const rail = view.slice(view.indexOf('<section class="todo-done"'), view.indexOf('</section>\n    </div>', view.indexOf('<section class="todo-done"')));
  for (const word of ['오늘 요약', '지금 돌아가는 내 팀', '자주 쓰는 원클릭']) { assert.ok(rail.includes(word), word); assert.ok(!/[·—]/.test(word)); }
  assert.ok(css.includes('#portal-entry .done-ai::before{content:"";display:inline-block;width:6px;height:6px;margin:0 9px 1px 1px;border-radius:50%;background:var(--lobby-accent)'), 'the breathing dot is the one accent');
  assert.ok(css.includes('#portal-entry .team-card{padding:16px 18px 14px;border:1px solid var(--lobby-line)'));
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

test('right rail: a plain member with no subscription still gets a way into the subscriptions room (GPT 검수 GC1)', async () => {
  const { sideTeam, solioSideRail } = await import('../renderer/solio-side-rail.mjs');
  const now = Date.UTC(2026, 11, 6, 1);
  assert.equal(sideTeam({ office: { visible: false }, subs: null, now }), null, 'without subsOpenable the old contract holds');
  assert.equal(sideTeam({ subs: { rows: [] }, now }), null);
  const empty = sideTeam({ office: { visible: false }, subs: { rows: [] }, now, subsOpenable: true });
  assert.deepEqual(empty, { head: '연결한 AI 구독', lines: [{ key: 'subs', text: '연결한 AI 구독이 아직 없습니다', warn: false }], go: { key: 'subs', label: '구독 연결' }, office: false });
  assert.deepEqual(solioSideRail({ member: true, subsOpenable: true, now }).team.go, { key: 'subs', label: '구독 연결' });
  // 사무실을 보는 회원은 사무실 카드가 먼저다
  assert.equal(sideTeam({ office: { visible: true, seated: [] }, now, subsOpenable: true }).go.key, 'office');
});

test('right rail: accounts this PC cannot use now, stale resets and empty credits are told honestly (GPT 검수 GC2)', async () => {
  const { sideSubs, sideTeam } = await import('../renderer/solio-side-rail.mjs');
  const now = Date.UTC(2026, 11, 6, 1);
  const row = (service, used, extra = {}) => ({ id: service + used, service, source: 'auto', kind: 'weekly', email: service + used + '@example.com', live: { readAt: now - 60e3, weekly: { usedPercent: used, resetsAt: now + 864e5 } }, ...extra });
  // 다른 PC 로그인 · 다시 로그인 · 읽기 실패 계정은 가장 여유 있는 계정이 아니다
  for (const state of ['elsewhere', 'needs-login', 'error']) {
    const s = sideSubs({ rows: [row('claude', 5, { state }), row('gpt', 40)] }, now);
    assert.equal(s.best.name, 'Codex', state);
    assert.equal(s.count, 2, 'still counted as connected');
  }
  // 초기화 시각이 지났는데 다시 읽지 않은 계정은 「100% 남음」이라 하지 않는다
  const stale = row('claude', 90, { live: { readAt: now - 3 * 864e5, weekly: { usedPercent: 90, resetsAt: now - 864e5 } } });
  assert.equal(sideSubs({ rows: [stale] }, now).best, null);
  assert.equal(sideSubs({ rows: [stale, row('gpt', 70)] }, now).best.name, 'Codex');
  assert.ok(!sideTeam({ subs: { rows: [stale] }, now }).lines.some(l => /100%/.test(l.text)));
  // 크레딧 구독이 0이면 주의 줄에 선다
  const typecast = { id: 'tc', service: 'typecast', label: 'Typecast', source: 'auto', kind: 'credit', keyHint: 'ab12', live: { readAt: now - 60e3, credits: 0 } };
  const low = sideTeam({ subs: { rows: [typecast, row('claude', 30)] }, now });
  assert.deepEqual(low.lines.find(l => l.key === 'low'), { key: 'low', text: 'Typecast는 크레딧이 0 남아 주의가 필요합니다', warn: true });
  // 넉넉한 크레딧은 주의가 아니다
  assert.equal(sideTeam({ subs: { rows: [{ ...typecast, live: { readAt: now, credits: 5000 } }] }, now }).lines.some(l => l.key === 'low'), false);
  // 퍼센트가 낮은 계정이 크레딧보다 먼저다
  assert.match(sideTeam({ subs: { rows: [typecast, row('claude', 95)] }, now }).lines.find(l => l.key === 'low').text, /Claude는 5% 남아/);
});

test('right rail: staff waiting for approval and running office tasks are not called idle (GPT 검수 GC3)', async () => {
  const { sideTeam, sideStaff } = await import('../renderer/solio-side-rail.mjs');
  const now = Date.UTC(2026, 11, 6, 1);
  const asked = sideTeam({ office: { visible: true, seated: [{ status: 'asked' }, { status: 'asked' }, { status: 'done' }] }, now });
  assert.equal(asked.head, 'AI 직원 2명이 승인을 기다리고 있습니다');
  assert.equal(sideTeam({ office: { visible: true, seated: [{ status: 'done' }] }, now }).head, 'AI 직원이 모두 쉬고 있습니다');
  // 맡긴 일이 도는데 세션이 아직 자리에 없다
  const tasks = [{ id: 'a', status: 'running' }, { id: 'b', status: 'queued' }, { id: 'c', status: 'paused' }, { id: 'd', status: 'completed' }];
  assert.equal(sideTeam({ office: { visible: true, seated: [] }, tasks, now }).head, 'AI 직원 2명이 일하고 있습니다');
  assert.deepEqual(sideStaff({ visible: true, seated: [{ status: 'working' }] }, [{ status: 'running' }]), { total: 1, working: 1, asked: 0, alert: false }, 'the same work is not counted twice');
  assert.equal(sideTeam({ office: { visible: true, seated: [] }, tasks: [{ status: 'failed' }], now }).head, '아직 일하는 AI 직원이 없습니다');
});

test('right rail: 「자주 쓰는 원클릭」 steps around what the main card already offers, but never goes empty (카본 맹검 V4)', async () => {
  const { sideQuick, solioSideRail } = await import('../renderer/solio-side-rail.mjs');
  assert.deepEqual(sideQuick({ backup: true, pc: true, exportable: true, exclude: ['bizplan'] }).map(q => q.key), ['backup', 'pc', 'export']);
  assert.deepEqual(sideQuick({ pc: true, exclude: ['bizplan'] }).map(q => q.key), ['pc']);
  assert.deepEqual(sideQuick({ exclude: ['bizplan'] }).map(q => q.key), ['bizplan'], 'nothing else to open: keep it');
  assert.deepEqual(sideQuick({ backup: true }).map(q => q.key), ['bizplan', 'backup'], 'default exclude is empty');
  assert.deepEqual(solioSideRail({ member: true, backup: true, exclude: ['bizplan'] }).quick.map(q => q.key), ['backup']);
  const face = fs.readFileSync(new URL('../renderer/orb-face.mjs', import.meta.url), 'utf8');
  assert.ok(face.includes("const mainBizplan = !!t?.open && ((Array.isArray(t.firstrun?.steps) && t.firstrun.steps.some(st => st?.id === 'plan')) || /^(bizplan:|firstrun:bizplan$)/.test(String(t.card?.key || '')));"));
});

test('right rail look: the done-today line folds when the team card already says it, and quick shortcuts are rounded run rows unlike the done timeline (카본 맹검 V1 · V3)', () => {
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.ok(view.includes("const teamSays = !app.sideTeam.hidden && side?.team?.office === true;"));
  assert.ok(view.includes("const ai = t.card && !t.card.end && !teamSays ? t.ai || '' : '';"));
  assert.ok(view.indexOf('const sideOn = renderSide(t ? side : null);') < view.indexOf('const teamSays'), 'the team card is drawn before deciding');
  const css = fs.readFileSync(new URL('../renderer/solio-lobby.css', import.meta.url), 'utf8');
  assert.ok(css.includes('#portal-entry .quick-list{list-style:none;margin:0;padding:0;border-top:none;display:grid;gap:6px}'));
  assert.ok(css.includes('#portal-entry .quick-list li{border-bottom:none}'));
  assert.match(css, /#portal-entry \.quick-go\{[^}]*padding:9px 12px;border:1px solid var\(--lobby-hair\);border-radius:12px;background:rgba\(var\(--lobby-ink-rgb\),\.03\)/);
  assert.ok(css.includes('#portal-entry .quick-go:hover{border-color:rgba(var(--lobby-ink-rgb),.24);background:rgba(var(--lobby-ink-rgb),.055)}'));
  // 끝낸 일 시간표는 1px 선 그대로다
  assert.match(css, /#portal-entry \.done-list|#portal-entry \.done-row/);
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

test('the right rail model: team card from the office and subscriptions, at most three one-click shortcuts the account may open, nothing for a guest (12-06)', async () => {
  const { solioSideRail, sideQuick, sideTeam, SIDE_QUICK } = await import('../renderer/solio-side-rail.mjs');
  const now = Date.UTC(2026, 11, 6, 1);
  const row = (service, used, extra = {}) => ({ id: service + used, service, source: 'auto', kind: 'weekly', email: service + used + '@example.com', live: { readAt: now, weekly: { usedPercent: used, resetsAt: now + 864e5 } }, ...extra });
  assert.equal(solioSideRail({ member: false, subs: { rows: [row('claude', 10)] } }), null);
  // 사무실을 볼 계정: 일하는 직원과 승인, 구독 수와 주의할 계정 하나
  const office = { visible: true, seated: [{ status: 'working' }, { status: 'silent' }, { status: 'asked' }, { status: 'done' }] };
  const team = sideTeam({ office, subs: { rows: [row('claude', 30), row('gpt', 95)] }, now });
  assert.equal(team.head, 'AI 직원 2명이 일하고 있습니다');
  assert.deepEqual(team.lines.map(l => [l.key, l.text, l.warn]), [['ask', '승인을 기다리는 일이 1건 있습니다', true], ['subs', 'AI 구독 2개를 연결했습니다', false], ['low', 'Codex는 5% 남아 주의가 필요합니다', true]]);
  assert.deepEqual(team.go, { key: 'office', label: 'AI 직원 보기' });
  // 주의할 계정이 없으면 가장 여유 있는 계정을 말한다. 같은 서비스가 둘이면 계정 이름을 붙인다
  const calm = sideTeam({ subs: { rows: [row('claude', 30), row('claude', 60)] }, now });
  assert.equal(calm.head, '연결한 AI 구독');
  assert.deepEqual(calm.lines.map(l => l.text), ['AI 구독 2개를 연결했습니다', '가장 여유 있는 계정은 Claude claude30, 70% 남았습니다']);
  assert.deepEqual(calm.go, { key: 'subs', label: '구독 보기' }, '사무실 권한이 없으면 구독만 보인다');
  assert.equal(sideTeam({ office: { visible: false }, subs: null, now }), null);
  assert.equal(sideTeam({ office: { visible: true, seated: [] }, now }).head, '아직 일하는 AI 직원이 없습니다');
  // 원클릭: 사업계획서는 모든 회원, 나머지는 열 수 있을 때만, 셋까지
  assert.deepEqual(sideQuick().map(q => q.key), ['bizplan']);
  assert.deepEqual(sideQuick({ backup: true, pc: true, exportable: true }).map(q => q.key), ['bizplan', 'backup', 'pc']);
  assert.deepEqual(sideQuick({ exportable: true, pc: true }).map(q => q.key), ['bizplan', 'pc', 'export']);
  assert.deepEqual(SIDE_QUICK.map(q => q.label), ['사업계획서 심사', '업무 폴더 백업', 'PC 보안 진단', '설정 내보내기']);
  // 새 화면 글에는 가운뎃점과 줄표가 없다
  const words = [...SIDE_QUICK.flatMap(q => [q.label, q.desc]), team.head, ...team.lines.map(l => l.text), team.go.label, calm.head, ...calm.lines.map(l => l.text)];
  for (const w of words) assert.ok(!/[·—]/.test(w), w);
  // 컨트롤러가 장면에 레일을 싣고, PC 보안 진단은 진단 다리가 있을 때만 room-go로 연다
  const face = fs.readFileSync(new URL('../renderer/orb-face.mjs', import.meta.url), 'utf8');
  assert.ok(face.includes("backup: programs.some(p => p.key === 'backup'), pc: !!pcBridge, exportable: exportable(state), exclude: mainBizplan ? ['bizplan'] : [], now: now() });"));
  // 곁줄이 세는 맡긴 일에서 솔리오가 정본으로 모으는 자리(solio)의 업무는 뺀다(메뉴 정리 2단계 3-8절, officeOwn)
  assert.ok(face.includes("subsOpenable: subsOn, tasks: Array.isArray(offRes?.tasking?.tasks) ? officeOwn(offRes).tasking.tasks : null,"));
  // 2026-12-07: 진단 다리가 있을 때만 열고, 점검실에서 열면 돌아올 곳 없이 닫을 때 점검실 원클릭으로 온다(설계 0절 P1-3)
  assert.match(face, /if \(key === 'pc'\) \{\r?\n\s*if \(!pcBridge\) return false;/);
  assert.ok(face.includes('if (fromCheckup) { asideBack = null; asideParent = null;'));
});
