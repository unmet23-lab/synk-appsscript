// 워크스페이스 로비 겉(11-26 유호님 「우리 지금 만들어가고있는 시안처럼 여기도 전체적으로 시안느낌으로」 · 「싱ㅋ 이것도 이제 별로야. 삭제시켜줘」).
// 노란 바탕 위 글자 명암비, 선택자 범위, 맨 끝 스타일 연결, 글자 로고 없음, 글꼴 파일을 지킨다.
// 12-13 「응, 옮겨 지어」: 워크스페이스 안은 클라이언트 틀(workspace-client.css)의 검정(기본) · 흰 판이고 사이드바와 사무실 겉은 그 틀로 옮겼다. 여기서는 입구, 바탕 값, 고르기, 부트를 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = rel => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
const css = read('./public/workspace-lobby.css');
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (alpha, fg, bg) => fg.map((v, i) => v * alpha + bg[i] * (1 - alpha));
const hex = name => { const m = new RegExp('--' + name + ':#([0-9A-F]{6})', 'i').exec(css); return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)); };
const rgba = name => { const m = new RegExp('--' + name + ':rgba\\((\\d+),(\\d+),(\\d+),([.\\d]+)\\)').exec(css); return { rgb: m.slice(1, 4).map(Number), a: Number(m[4]) }; };

test('text on the yellow entry and on the glass panels keeps 4.5:1, and the ink buttons read in yellow', () => {
  const y = hex('lobby-y'), ink = hex('lobby-ink');
  assert.ok(ratio(ink, y) >= 7, 'ink on yellow');
  assert.ok(ratio(y, ink) >= 7, 'yellow label on the ink button');
  const mute = rgba('lobby-mute');
  assert.ok(ratio(over(mute.a, mute.rgb, y), y) >= 4.5, 'mute on yellow ' + ratio(over(mute.a, mute.rgb, y), y).toFixed(2));
  // 유리 판의 실제 바탕은 흰빛 92%가 노랑 위에 겹친 색이다
  const g = rgba('lobby-glass'), glass = over(g.a, g.rgb, y);
  for (const name of ['lobby-label2', 'lobby-label3']) {
    const c = rgba(name), fg = over(c.a, c.rgb, glass);
    assert.ok(ratio(fg, glass) >= 4.5, name + ' on glass ' + ratio(fg, glass).toFixed(2));
  }
  // 12-13: 찾기 칸과 그 단축키 글은 클라이언트 틀의 제목줄 명령창이 맡는다. 로비 겉에는 옛 사이드바 찾기 칸이 남지 않는다
  assert.ok(!css.includes('.ws-side-find'));
  // 목록 줄의 보조 글(노랑 바로 위)
  const ctx = Number(/--lobby-fg2:rgba\(20,20,20,([.\d]+)\)/.exec(css)[1]);
  assert.ok(ratio(over(ctx, ink, y), y) >= 4.5, 'row context on yellow');
  assert.match(css, /--ws-cta:#141414;--ws-cta-hover:#000;--ws-cta-ink:#FED027;--ws-decide:#141414;--ws-decide-hover:#000;--ws-decide-ink:#FED027;/);
});

test('the panel never sets its own height, so the messenger keeps its own (Fable F1), and the unread counts sit in the quiet client ink (Fable F6)', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of plain.matchAll(/([^{}]*\.workspace-main[^{}]*)\{([^{}]*)\}/g)) assert.ok(!/min-height/.test(m[2]), 'no min-height on ' + m[1].trim());
  // 12-13: 사이드바와 메신저 칸은 클라이언트 틀이 그린다. 안 읽은 수는 조용한 글 색이고, 메신저 칸은 창 안에서 제 높이를 지키며 넘치지 않는다
  const frame = read('./public/workspace-client.css');
  assert.match(frame, /\.synk-workspace \.ws-side-link :is\(\.ws-turn-count,\.messenger-unread,\.nav-badge,[^)]*\)\{[^}]*color:var\(--cl-mute\)/);
  assert.ok(frame.includes('.synk-workspace[data-view="messenger"] .workspace-main.main{overflow:hidden;display:flex;flex-direction:column}'));
  for (const m of frame.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]*\.workspace-main[^{}]*)\{([^{}]*)\}/g)) assert.ok(!/min-height:(?!0(?:!important)?(?:;|$))/.test(m[2]), 'no fixed min-height on ' + m[1].trim());
  assert.ok(!read('./public/workspace.js').includes('싱ㅋ'));
});

test('every rule stays under the workspace, sign-in, loading or teaching shell', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [...plain.matchAll(/(^|[{}])\s*([^{}@]+?)\s*\{/g)].map(m => m[2].trim()).filter(s => s && !/^(from|to)$/.test(s));
  // 12-13: 사이드바 · 사무실 · 탭 겉은 클라이언트 틀로 옮겨, 로비 겉에는 입구 · 바탕 · 고르기 · 부트 규칙만 남는다
  assert.ok(selectors.length >= 80, String(selectors.length));
  // 바탕 색은 <html data-lobby-theme="paper|night">를 앞에 붙인 같은 범위다. html에는 바탕 값 하나만 둔다
  const scope = /^(\.synk-workspace\b|\.app-shell\.synk-workspace\b|\.auth-layout\b|#app\.boot-shell\b|\.teaching-only-shell\b|html:has\(|body:has\()/;
  for (const sel of selectors) for (const one of sel.split(',')) {
    // html[data-lobby-theme="night"]:has(.synk-workspace)(쪽 전체 스크롤 손잡이)는 html:has( 범위와 같다
    // html:not([data-lobby-theme="paper"])(판 표시가 없을 때도 검정, 카본 J1)도 같은 범위다
    const bare = one.trim().replace(/^html(?::not\(\[data-lobby-theme="(?:paper|night)"\]\)|\[data-lobby-theme="(?:paper|night)"\])\s+/, '').replace(/^html(?::not\(\[data-lobby-theme="(?:paper|night)"\]\)|\[data-lobby-theme="(?:paper|night)"\])(?=:has\()/, 'html');
    if (/^html\[data-lobby-theme="(?:paper|night)"\]$/.test(bare)) continue;
    assert.match(bare, scope, 'scoped: ' + one.trim());
  }
  for (const m of plain.matchAll(/html\[data-lobby-theme="(?:paper|night)"\]\{([^}]*)\}/g)) assert.match(m[1], /^--lobby-page:#[0-9A-F]{6}$/i, 'html only takes the page colour');
});

test('the skin is the last stylesheet, the server serves it, and its fonts are files the server already serves', () => {
  const html = read('./public/index.html'), server = read('./server.mjs');
  const links = [...html.split('</head>')[0].matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]);
  // 12-05: 젤리 유리 겉(workspace-jelly.css)이 로비 겉 바로 뒤에 읽혀 로비의 재료를 그대로 쓴다. 12-13: 클라이언트 틀(workspace-client.css)이 그 뒤 맨 끝이다
  assert.deepEqual(links.slice(-3), ['/workspace-lobby.css', '/workspace-jelly.css', '/workspace-client.css']);
  assert.ok(server.includes("'/workspace-jelly.css':['public/workspace-jelly.css','text/css; charset=utf-8']"));
  assert.ok(server.includes("'/workspace-lobby.css':['public/workspace-lobby.css','text/css; charset=utf-8']"));
  for (const font of ['NotoSerifKR-300.woff2', 'NotoSerifDisplay-Light-latin.woff2']) {
    assert.ok(css.includes(`url('/pulse-app/assets/${font}')`), font);
    assert.ok(fs.existsSync(new URL('./public/pulse-app/assets/' + font, import.meta.url)), font);
  }
  assert.ok(server.includes("files['/pulse-app/assets/NotoSerifDisplay-Light-latin.woff2']"));
  assert.match(server, /'\/pulse-app\/assets\/NotoSerifKR-300\.woff2'/);
});

test('the workspace screens no longer show the 싱ㅋ letter logo', () => {
  for (const rel of ['./public/workspace.js', './public/app.js', './public/synk-id.js', './public/teaching.js', './public/trial-feedback.html', './public/index.html']) {
    const src = read(rel);
    assert.ok(!src.includes('/wordmark.svg'), rel);
    assert.ok(!src.includes('alt="싱ㅋ"'), rel);
  }
  // 12-13 클라이언트 사이드바: 영문 로고 하나이고, 이름은 낭독기에만 읽힌다
  assert.ok(read('./public/workspace.js').includes('<a class="ws-side-brand" href="/?tab=home" data-action="tab" data-tab="home" aria-label="SYNK Workspace 사무실"><img class="brand-logo" src="/brand-logo.svg" alt="" width="88" height="22"></a>'));
});

test('the office keeps its live hooks: the list, detail and properties panes, the approvals line, the day wrap-up and the status panel', () => {
  const src = read('./public/marin-home.js');
  // 12-13 클라이언트 사무실: 목록 · 자세히 · 속성 세 칸이 제자리에 서고 칸마다 따로 다시 칠한다. 시계와 인사 카드는 걷었다
  for (const hook of ['id="ws-inbox"', 'id="ws-inbox-list"', 'id="ws-inbox-head"', 'id="ws-inbox-notes"', 'id="ws-inbox-body"', 'id="ws-inbox-detail"', 'id="ws-inbox-dbar"', 'id="ws-inbox-detail-body"', 'id="ws-inbox-props"', 'id="ws-office-extra"', 'data-crm-action="daily-wrapup"']) assert.ok(src.includes(hook), hook);
  assert.ok(!src.includes('ws-office-img'), 'the clay office picture is gone');
  // 읽는 차례: 목록 → 자세히 → 속성
  const order = ['id="ws-inbox-list"', 'id="ws-inbox-detail"', 'id="ws-inbox-props"'].map(h => src.indexOf(h));
  assert.deepEqual([...order].sort((a, b) => a - b), order, JSON.stringify(order));
  assert.ok(!src.includes('ws-office-side'));
  // 옛 시계와 날짜 타이머는 남지 않는다(Node 시험을 붙잡던 타이머도 함께 사라졌다)
  for (const gone of ['data-ws-clock', 'data-ws-day', '__wsClockTimer', 'id="ws-office-hello"']) assert.ok(!src.includes(gone), gone);
});

// 바탕 색(12-06 유호님 확정, 12-13 「응, 옮겨 지어」로 고침): 입구(로그인 · 부트)는 늘 노랑이고, 워크스페이스 안은 검정(기본) · 흰 판 둘이다.
// 안의 바탕 값은 클라이언트 틀(workspace-client.css)의 한 벌 토큰(--cl-*)을 가리킨다. 「내 수업」 단독 쪽도 같은 토큰을 받고, 토큰이 없을 때의 대체값은 기본 판(검정) 값이다(카본 J2)
const ENTRY = ['.synk-workspace', '.auth-layout', '#app.boot-shell', '.teaching-only-shell'];
const INSIDE = ['.synk-workspace', '.teaching-only-shell'];
const block = sel => { const i = css.indexOf(sel + '{'); assert.ok(i >= 0, sel); return css.slice(i + sel.length + 1, css.indexOf('}', i)); };
const nightBlock = () => block(INSIDE.map(s => `html:not([data-lobby-theme="paper"]) ${s}`).join(','));
const client = read('./public/workspace-client.css');
const clientBlock = sel => { const i = client.indexOf(sel + '{'); assert.ok(i >= 0, sel); return client.slice(i + sel.length + 1, client.indexOf('}', i)); };
const clientTokens = name => {
  const out = {};
  const layers = [clientBlock('body:has(.synk-workspace),body:has(.teaching-only-shell)')];
  if (name === 'paper') layers.push(clientBlock('html[data-lobby-theme="paper"] body:has(.synk-workspace),html[data-lobby-theme="paper"] body:has(.teaching-only-shell)'));
  for (const src of layers) for (const m of src.matchAll(/--(cl-[a-z0-9-]+):([^;]+);?/g)) out[m[1]] = m[2].trim();
  return out;
};
// entry: 노란 입구, night · paper: 클라이언트 틀 안, teaching: 클라이언트 토큰이 없을 때의 대체값(기본 판인 검정과 같다)
const themeTokens = name => {
  const out = {};
  const layers = name === 'entry' ? [block(ENTRY.join(','))] : [block(ENTRY.join(',')), block(INSIDE.join(','))];
  if (name === 'night') layers.push(nightBlock());
  for (const src of layers) for (const m of src.matchAll(/--([a-z0-9-]+):([^;]+);?/g)) out[m[1]] = m[2].trim();
  const cl = name === 'night' || name === 'paper' ? clientTokens(name) : {};
  for (const [k, v] of Object.entries(out)) { const m = /^var\(--(cl-[a-z0-9-]+),(.+)\)$/.exec(v); if (m) out[k] = cl[m[1]] ?? m[2].trim(); }
  return out;
};
const color = (value, bg) => {
  let m = /^#([0-9A-F]{3}|[0-9A-F]{6})$/i.exec(value);
  if (m) { const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]; return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }
  m = /^rgba\((\d+),(\d+),(\d+),([.\d]+)\)$/.exec(value);
  assert.ok(m && bg, 'colour ' + value);
  return over(Number(m[4]), m.slice(1, 4).map(Number), bg);
};

test('each background keeps the text on it readable: words 7:1, quiet words and counts 4.5:1, the current pill 7:1', () => {
  const pages = { entry: '#FED027', night: '#0a0a0a', paper: '#fff', teaching: '#0a0a0a' };
  for (const name of Object.keys(pages)) {
    const t = themeTokens(name), bg = color(t['lobby-bg']);
    assert.deepEqual(bg, color(pages[name]), name + ' background');
    const check = (label, fg, on, min) => { const r = ratio(fg, on); assert.ok(r >= min, `${name} ${label} ${r.toFixed(2)}`); };
    check('fg', color(t['lobby-fg']), bg, 7);
    check('mute', color(t['lobby-mute'], bg), bg, 4.5);
    check('fg2', color(t['lobby-fg2'], bg), bg, 4.5);
    check('solid pill', color(t['lobby-solid-fg']), color(t['lobby-solid']), 7);
    const chip = color(t['lobby-chip'], bg), soft = color(t['lobby-soft'], bg);
    check('row number on chip', color(t['lobby-fg']), chip, 4.5);
    check('mute on soft', color(t['lobby-mute'], soft), soft, 4.5);
    // 고른 줄 위의 본문과 덧붙인 줄(Fable ws-lobby-20261127d P1)
    check('fg2 on soft', color(t['lobby-fg2'], soft), soft, 4.5);
    // 유리 판은 바탕을 비친다: 판 안의 흐린 글도 바탕마다 4.5:1
    const glass = color(t['lobby-glass'], bg);
    for (const name2 of ['lobby-label2', 'lobby-label3']) check(name2 + ' on glass', color(t[name2], glass), glass, 4.5);
    // 지금 자리 알약은 바탕에서 떨어져 보인다(3:1)
    check('pill against page', color(t['lobby-solid']), bg, 3);
  }
  // 입구는 고른 바탕과 상관없이 노랑이다: 검정 · 흰 판 덮어쓰기는 워크스페이스 안(.synk-workspace · .teaching-only-shell)에만 걸린다
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of plain.matchAll(/([^{}]*html(?::not\()?\[data-lobby-theme="(?:paper|night)"\][^{}]*)\{([^{}]*)\}/g)) {
    assert.doesNotMatch(m[1], /\.auth-layout|boot-shell/, 'entry stays yellow: ' + m[1].trim());
  }
  assert.match(block(ENTRY.join(',')), /--lobby-bg:#FED027;--lobby-fg:#141414;/);
  assert.match(block(ENTRY.join(',')), /--lobby-solid:#141414;--lobby-solid-fg:#FED027;--lobby-logo:none;--lobby-shade:90,64,0;/);
  assert.match(block(INSIDE.join(',')), /--lobby-bg:var\(--cl-bg,#0a0a0a\);/);
  assert.ok(css.includes('.auth-layout{position:relative;overflow:hidden;background:var(--lobby-bg);'), 'the sign-in lobby paints its own yellow');
  assert.ok(css.includes('#app.boot-shell{background:var(--lobby-bg)}'), 'the loading screen paints its own yellow');
  // 쪽 바탕(쪽 끝 · 스크롤 너머)과 틀 바탕이 같다: 검정이 기본이고 흰 판은 순백이다
  for (const rule of [
    'html:has(.auth-layout),html:has(.boot-shell){--lobby-page:#FED027;background:var(--lobby-page)}',
    'html:has(.synk-workspace),html:has(.teaching-only-shell){--lobby-page:#0a0a0a;background:var(--lobby-page)}',
    'html[data-lobby-theme="paper"]:has(.synk-workspace),html[data-lobby-theme="paper"]:has(.teaching-only-shell){--lobby-page:#fff}',
    'html[data-lobby-theme="night"]:has(.synk-workspace),html[data-lobby-theme="night"]:has(.teaching-only-shell){--lobby-page:#0a0a0a}',
    'body:has(.synk-workspace),body:has(.teaching-only-shell){background:var(--lobby-page,#0a0a0a)}',
    'body:has(.auth-layout),body:has(#app.boot-shell){background:#FED027}',
  ]) assert.ok(css.includes(rule), rule);
  assert.deepEqual(color(clientTokens('night')['cl-bg']), color('#0a0a0a'), 'the client night matches the page');
  assert.deepEqual(color(clientTokens('paper')['cl-bg']), color('#fff'), 'the client white board matches the page');
  // 유리 · 종이 판 안 값은 바탕마다 바꾸지 않는다(판 안 모듈은 밝은 판을 전제로 짜여 있다)
  for (const fixed of ['lobby-glass', 'lobby-paper', 'lobby-label', 'lobby-ink', 'lobby-y', 'ws-cta']) {
    assert.ok(!nightBlock().includes(`--${fixed}:`), `night keeps ${fixed}`);
    assert.ok(!block(INSIDE.join(',')).includes(`--${fixed}:`), `inside keeps ${fixed}`);
  }
  // 바탕 위에 선 것은 먹 · 노랑을 직접 쓰지 않고 바탕 값을 쓴다. 사이드바 · 목록 줄 · 사무실 겉은 클라이언트 틀이 --cl-* 로 그린다
  for (const rule of [
    'width:15px;height:62vh;background:var(--lobby-solid);',
    '#app.boot-shell .initial-loading .brand-logo{width:auto;height:28px;margin:2px 0;filter:var(--lobby-logo)}',
    '.auth-layout .auth-brand .brand-logo{width:auto;height:22px;margin:0;filter:var(--lobby-logo)}',
  ]) assert.ok(css.includes(rule), rule);
  for (const moved of ['.ws-side-link[aria-current="page"]', '.ws-r-ctx', '.ws-office-next', '.app-shell.synk-workspace{']) assert.ok(!plain.includes(moved), 'moved to the client frame: ' + moved);
  assert.ok(client.includes('.synk-workspace .ws-side-link[aria-current="page"]{background:var(--cl-sel);color:var(--cl-ink);font-weight:600}'));
  // 검정의 스크롤 손잡이는 검은 바탕에서 3:1 이상 보인다(Fable ws-lobby-20261127d P2). 쪽 전체 스크롤(html)도 같은 값이다
  const thumb = /html:not\(\[data-lobby-theme="paper"\]\):has\(\.synk-workspace\),[^{]*\{scrollbar-color:(rgba\([^)]*\)) transparent\}/.exec(css);
  assert.ok(thumb, 'night scrollbar colour');
  const nightBg = color(themeTokens('night')['lobby-bg']);
  assert.ok(ratio(color(thumb[1], nightBg), nightBg) >= 3, 'night thumb ' + ratio(color(thumb[1], nightBg), nightBg).toFixed(2));
  assert.ok(css.includes(`html:not([data-lobby-theme="paper"]) .synk-workspace *::-webkit-scrollbar-thumb,html:not([data-lobby-theme="paper"]) .teaching-only-shell *::-webkit-scrollbar-thumb{background:${thumb[1]}}`), 'webkit thumb matches');
  // 검정 바탕을 까는 껍데기(html:has(…))마다 손잡이도 밝힌다 — 「내 수업」 단독 쪽이 빠졌던 일(Fable ws-lobby-20261127e P2). 노란 입구는 빠진다
  const nightRule = /html:not\(\[data-lobby-theme="paper"\]\):has\(\.synk-workspace\),[^{]*\{scrollbar-color:/.exec(css)[0];
  for (const shell of INSIDE) {
    assert.ok(nightRule.includes(`html:not([data-lobby-theme="paper"]):has(${shell})`), 'page scrollbar ' + shell);
    assert.ok(nightRule.includes(`html:not([data-lobby-theme="paper"]) ${shell} *`), 'inner scrollbars ' + shell);
  }
  assert.ok(!nightRule.includes('.auth-layout'), 'the yellow entry keeps its own scrollbars');
  // 견본은 흰 판 · 검정 둘이다
  assert.ok(css.includes('.synk-workspace .ws-theme-pick[data-lobby-theme-pick="paper"] i{background:#fff}'));
  assert.ok(css.includes('.synk-workspace .ws-theme-pick[data-lobby-theme-pick="night"] i{background:#0a0a0a;'));
  assert.ok(!css.includes('data-lobby-theme-pick="yellow"'));
});

test('the picker is two radio swatches (night, paper) on the phone sheet and one toggle on the status bar, starts before the first paint, and remembers the choice on this device only', async () => {
  const html = read('./public/index.html'), server = read('./server.mjs'), ws = read('./public/workspace.js');
  assert.ok(html.split('</head>')[0].includes('<script src="/workspace-theme.js"></script>'), 'loaded in <head>');
  assert.ok(server.includes("'/workspace-theme.js':['public/workspace-theme.js','text/javascript; charset=utf-8']"));
  // 12-13: 넓은 화면은 상태줄 단추 하나, 휴대폰은 「더보기」 시트의 견본 둘이다. 사이드바에는 고르기를 두지 않는다
  assert.ok(ws.includes("const theme=workspaceThemePick('status');"), 'status bar: one toggle');
  assert.ok(ws.includes("계정과 기기</div>${workspaceThemePick('drawer')}"), 'phone: the 더보기 sheet');
  assert.ok(!ws.includes("workspaceThemePick('side')"), 'no picker in the side menu');

  const vm = await import('node:vm');
  const src = read('./public/workspace-theme.js');
  const run = (stored, { blocked = false } = {}) => {
    const attrs = {}, store = new Map(stored === undefined ? [] : [['synk.workspace.lobby-theme', stored]]);
    const picks = ['night', 'paper'].map(id => {
      const a = { 'data-lobby-theme-pick': id, 'aria-checked': id === 'night' ? 'true' : 'false' };
      return { tabIndex: id === 'night' ? 0 : -1, getAttribute: k => a[k] ?? null, setAttribute: (k, v) => { a[k] = String(v); }, attrs: a };
    });
    const toggle = { innerHTML: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v); } };
    const doc = { documentElement: { getAttribute: k => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = String(v); } }, querySelectorAll: s => s === '[data-lobby-theme-pick]' ? picks : s === '[data-lobby-theme-toggle]' ? [toggle] : [], addEventListener() {} };
    const local = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)) };
    const win = { addEventListener() {} };
    Object.defineProperty(win, 'localStorage', { get() { if (blocked) throw new Error('blocked'); return local; } });
    vm.runInNewContext(src, { window: win, document: doc });
    return { attrs, store, picks, toggle, api: win.SynkLobbyTheme };
  };
  assert.equal(run().attrs['data-lobby-theme'], 'night', 'night by default (12-13)');
  assert.equal(run('paper').attrs['data-lobby-theme'], 'paper', 'a remembered choice applies at once');
  assert.equal(run('yellow').attrs['data-lobby-theme'], 'paper', 'yellow saved on an older device keeps the light side');
  assert.equal(run('pink').attrs['data-lobby-theme'], 'night', 'an unknown value falls back');
  const one = run();
  assert.deepEqual([...one.api.themes], ['night', 'paper']);
  one.api.set('yellow');
  assert.equal(one.attrs['data-lobby-theme'], 'night', 'yellow can no longer be picked inside');
  one.api.set('paper');
  assert.equal(one.attrs['data-lobby-theme'], 'paper');
  assert.equal(one.store.get('synk.workspace.lobby-theme'), 'paper');
  // GB2: 이미 화면에 그려진 라디오 단추의 aria-checked와 tabindex도 sync()가 즉시 바꾼다. 상태줄 단추는 누르면 될 쪽을 말한다
  assert.equal(one.picks[0].attrs['aria-checked'], 'false');
  assert.equal(one.picks[0].tabIndex, -1);
  assert.equal(one.picks[1].attrs['aria-checked'], 'true');
  assert.equal(one.picks[1].tabIndex, 0);
  assert.equal(one.toggle.attrs['aria-label'], '어둡게 보기');
  assert.match(one.toggle.innerHTML, /<span>어둡게<\/span>/);
  const markup = one.api.html('drawer');
  assert.equal((markup.match(/role="radio"/g) || []).length, 2);
  assert.match(markup, /role="radiogroup" aria-labelledby="ws-theme-k-drawer"/);
  assert.match(markup, /data-lobby-theme-pick="night" aria-checked="false" tabindex="-1" aria-label="검정"/);
  assert.match(markup, /data-lobby-theme-pick="paper" aria-checked="true" tabindex="0" aria-label="흰색"/);
  assert.match(markup, /id="ws-theme-k-drawer">바탕 색</);
  assert.doesNotMatch(markup, /yellow|노랑|밤|종이/);
  const status = one.api.html('status');
  assert.match(status, /^<button type="button" class="ws-st-btn ws-theme-toggle" data-lobby-theme-toggle aria-label="어둡게 보기">/);
  assert.doesNotMatch(status, /role="radio"/);
  // 브라우저 저장이 막혀도 검정으로 그리고, 고르기는 그 탭에서 그대로 된다
  const shut = run(undefined, { blocked: true });
  assert.equal(shut.attrs['data-lobby-theme'], 'night');
  shut.api.set('paper');
  assert.equal(shut.attrs['data-lobby-theme'], 'paper');
});

// 12-06 GPT 교차 검수 GB1 · GB2를 12-13 클라이언트 판으로 옮겼다: 옛 사무실 아래 판(.wj-below)은 걷었고, 검정 안쪽의 오류 줄 값(--ws-danger*)이 검은 판 위에서 읽힌다
test('night inner panels: error lines keep their text readable on the black surfaces', () => {
  const jelly = read('./public/workspace-jelly.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(jelly, /\.wj-below|\.next-home \.next-button/, 'the old office lower panel is gone');
  const tokens = /--ws-danger:(#[0-9A-F]{6});--ws-danger-bg:rgba\((\d+),(\d+),(\d+),([.\d]+)\);/i.exec(jelly);
  assert.ok(tokens, 'night danger tokens');
  const fg = color(tokens[1]);
  for (const surface of ['#0A0A0A', '#121212', '#1A1A1A']) {
    const bg = over(Number(tokens[5]), tokens.slice(2, 5).map(Number), color(surface));
    const r = ratio(fg, bg);
    assert.ok(r >= 7, `error text on ${surface} ${r.toFixed(2)}`);
  }
});

// 12-08 유호님 캡처: 첫 진입 카드의 「워크스페이스를 불러오고 있어요.」가 둥근 유리 카드 밖으로 새어 보였다.
// 카드는 폭 · 안쪽 여백 · 가운데 맞춤을 갖고, 로고는 실제 SVG 비율(181:128)로 자리를 잡고, 불러오는 줄이 움직임을 보인다.
test('the first loading card keeps its words inside the glass card, with the logo at its real ratio and a quiet loading line', () => {
  const html = read('./public/index.html').replace(/\r\n/g, '\n');
  // 12-08: 카드 안에 몽글 · 솔리오 무대(<div>)가 들어 있으니 카드는 #app의 닫는 줄까지 읽는다
  const card = /<div class="boot-card" role="status" aria-live="polite">([\s\S]*?)\n    <\/div>\n  <\/div>/.exec(html);
  assert.ok(card, 'boot card');
  assert.ok(card[1].includes('<img src="/brand-logo.svg" alt="SYNK" class="brand-logo" width="113" height="28">'), 'logo at the 539:134 ratio');
  assert.ok(card[1].includes('<p>워크스페이스를 불러오고 있어요.</p>'), 'the loading words stay as they are');
  assert.ok(card[1].includes('<span class="loading-line" aria-hidden="true"></span>'), 'loading line');

  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  // 선택자가 규칙의 맨 앞에 선 자리만 찾는다(더 긴 선택자의 꼬리와 헷갈리지 않게)
  const rule = sel => {
    for (let i = plain.indexOf(sel + '{'); i >= 0; i = plain.indexOf(sel + '{', i + 1)) {
      if (i === 0 || /[{}\n]/.test(plain[i - 1])) return plain.slice(i + sel.length + 1, plain.indexOf('}', i));
    }
    assert.fail('missing rule ' + sel);
  };
  const roomy = (sel, body, min) => {
    const pad = /(?:^|;)padding:([^;]+)/.exec(body);
    assert.ok(pad, 'padding on ' + sel);
    const px = pad[1].trim().split(/\s+/).map(v => { const m = /^(\d+(?:\.\d+)?)px$/.exec(v); assert.ok(m, 'px padding on ' + sel + ': ' + v); return Number(m[1]); });
    for (const v of px) assert.ok(v >= min, `${sel} padding ${v}px >= ${min}px`);
  };
  const boot = rule('#app.boot-shell .boot-card');
  roomy('#app.boot-shell .boot-card', boot, 24);
  assert.match(boot, /(?:^|;)width:min\(340px,calc\(100vw - 48px\)\)/, 'card width respects 24px shell padding on both sides');
  assert.match(boot, /(?:^|;)border-radius:\d+px/, 'card corners');
  assert.match(boot, /(?:^|;)text-align:center(?:;|$)/, 'centred words');
  assert.match(rule('#app.boot-shell .boot-card .brand-logo'), /height:\d+px/);
  assert.match(rule('#app.boot-shell .boot-card p'), /(?:^|;)margin:0(?:;|$)/);
  assert.match(rule('#app.boot-shell .boot-card .loading-line'), /(?:^|;)width:\d+px/);
  // 동작 줄이기는 막대 규칙 뒤에 와야 흐르는 바탕까지 덮는다
  const still = /@media \(prefers-reduced-motion:reduce\)\{[^@]*?#app\.boot-shell \.boot-card \.loading-line\{animation:none;background:rgba\(20,20,20,\.18\)\}/.exec(plain);
  assert.ok(still, 'reduced motion stops the loading line');
  assert.ok(still.index > plain.indexOf('#app.boot-shell .boot-card .loading-line{width:'), 'the stop rule comes after the moving line');

  const empty = rule('#app.boot-shell .initial-loading .empty');
  roomy('#app.boot-shell .initial-loading .empty', empty, 24);
  assert.match(empty, /(?:^|;)width:min\(420px,calc\(100vw - 48px\)\)/, 'failure card width respects 24px shell padding on both sides');

  const style = read('./public/style.css').replace(/\r\n/g, '\n');
  const shell = /\n\.boot-shell,\n\.initial-loading \{([^}]*)\}/.exec(style);
  assert.ok(shell, 'boot shell base rule');
  assert.match(shell[1], /align-content: center;/);
  assert.match(shell[1], /gap: 16px;/);
  assert.match(style, /@media \(prefers-reduced-motion: reduce\) \{\s*\.loading-line \{ animation: none; \}\s*\}/);
});

// 12-08 유호님 「몽글이나 솔리오가 나와서 … 기다리는 시간조차도 따분하지 않게」: 첫 진입 카드의 듀오 무대, 앱 진입 뒤 정렬 맥락 리셋(Release 133 Fable F1),
// 로그인 사원증의 솔리오(비밀번호 칸에서는 두 눈을 짧은 가로선으로 감는다)
test('the first loading card stages Mongle and Solio above the logo, keeping the logo, the words and the line', () => {
  const html = read('./public/index.html').replace(/\r\n/g, '\n');
  const card = /<div class="boot-card" role="status" aria-live="polite">([\s\S]*?)\n    <\/div>\n  <\/div>/.exec(html)[1];
  const stage = /<div class="ws-motion-stage" data-actor="duo"[^>]*aria-hidden="true">([\s\S]*?)<\/div>/.exec(card);
  assert.ok(stage, 'duo stage');
  assert.ok(card.indexOf('ws-motion-stage') < card.indexOf('class="brand-logo"'), 'the stage sits above the logo');
  const svg = stage[1];
  assert.match(svg, /<svg class="ws-char-svg" viewBox="0 0 180 108" aria-hidden="true" focusable="false">/);
  for (const id of ['ws-boot-mongle-g', 'ws-boot-solio-g', 'ws-boot-solio-rim', 'ws-boot-eye-glow']) assert.ok(svg.includes(`id="${id}"`), id);
  for (const part of ['ws-m-wrap', 'ws-m-shadow', 'ws-m-eyes', 'ws-s-wrap', 'ws-s-shadow', 'ws-s-eyes', 'ws-duo-sparks']) assert.ok(svg.includes(`class="${part}"`), part);
  assert.match(svg, /stroke="#F0E8DA" stroke-width="1\.8" stroke-linecap="round" stroke-dasharray="3\.2 4\.2"/, 'cream hand stitches on the hem');
  assert.ok(svg.includes('fill="#FFF6E5"'), 'warm ivory dot eyes');
  assert.ok(svg.includes('fill="#121212"'), 'black glass bead eyes');
  assert.match(svg, /<circle cx="126" cy="44" r="23" fill="url\(#ws-boot-solio-g\)">/, 'Solio floats up right');
  assert.doesNotMatch(svg, /\sstyle=/, 'no style attribute');
  for (const keep of ['<img src="/brand-logo.svg" alt="SYNK" class="brand-logo" width="113" height="28">', '<p>워크스페이스를 불러오고 있어요.</p>', '<span class="loading-line" aria-hidden="true"></span>']) assert.ok(card.includes(keep), keep);
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(plain, /#app\.boot-shell \.boot-card\{width:min\(340px,calc\(100vw - 48px\)\);padding:28px 32px 26px;/);
  assert.match(plain, /#app\.boot-shell \.boot-card \.ws-motion-stage\{width:160px;height:96px;/);
  assert.ok(plain.includes('#app.boot-shell .boot-card .brand-logo{width:auto;height:28px;margin:2px 0;'));
  assert.ok(plain.includes('#app.boot-shell .boot-card .loading-line{width:132px;max-width:100%;height:3px;border-radius:999px;background:linear-gradient(90deg,rgba(20,20,20,.08) 0%,rgba(230,110,86,.65) 45%,rgba(20,20,20,.45) 55%,rgba(20,20,20,.08) 100%);'));
  assert.doesNotMatch(plain, /@keyframes/, 'no keyframes in the lobby skin');
});

test('style.css resets the entered #app grid (F1) and stops every character motion when motion is reduced', () => {
  const style = read('./public/style.css').replace(/\r\n/g, '\n');
  const reset = /\n\.boot-shell:has\(> \.synk-workspace, > \.auth-layout, > \.teaching-only-shell\) \{([^}]*)\}/.exec(style);
  assert.ok(reset, 'entered shell reset');
  assert.match(reset[1], /align-content: normal;/);
  assert.match(reset[1], /gap: 0;/);
  for (const name of ['ws-mongle-hop', 'ws-mongle-curious', 'ws-solio-float', 'ws-solio-scan', 'ws-solio-glance', 'ws-shadow-breathe', 'ws-eye-blink', 'ws-spark-pulse', 'ws-view-in', 'ws-modal-in', 'ws-drawer-in', 'ws-backdrop-in', 'ws-top-bar']) assert.match(style, new RegExp(`@keyframes ${name} \\{`), name);
  const still = /@media \(prefers-reduced-motion: reduce\) \{\s*\.ws-motion-stage \*,\s*\.ws-loader \*,\s*\.ws-loader-inline \*,\s*\.ws-view-enter,\s*\.ws-top-progress \{\s*animation: none !important;\s*transition: none !important;/.exec(style);
  assert.ok(still, 'reduced motion stops the characters');
  // 캐릭터 색은 SVG 속성에만 둔다: 공용 모션 규칙에는 색 속성이 없다(검정 색 층이 뒤집지 않게)
  const block = style.slice(style.indexOf('.ws-motion-stage {'), style.indexOf('@keyframes ws-mongle-hop'));
  assert.doesNotMatch(block, /(?:^|[\s;{])(?:color|background(?:-color)?|fill|stroke|border-color):/m, 'no colour declarations in the motion rules');
});

test('the sign-in card carries a small Solio that looks at the fields and closes its eyes for the password', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(plain, /\.auth-layout \.ws-auth-solio\{position:absolute;top:-6px;right:-6px;width:46px;height:46px;/);
  assert.match(plain, /\.auth-layout \.auth-card-head:has\(\.ws-auth-solio\) \.eyebrow,[^{]*h1,[^{]*h2\{padding-right:52px\}/, 'the title steps aside for the orb');
  assert.ok(plain.includes('.auth-layout .ws-auth-solio[data-pose="shy"] .ws-s-blink{animation:none;opacity:0}'));
  assert.ok(plain.includes('.auth-layout .ws-auth-solio[data-pose="shy"] .ws-s-lids{opacity:1}'));
  assert.ok(plain.includes('.auth-layout .ws-auth-solio[data-pose="look"] .ws-s-eyes{'));
  assert.ok(plain.includes('.auth-layout .ws-auth-solio[data-pose="scan"] .ws-s-eyes{animation:ws-solio-scan'));
  assert.ok(plain.includes('body:has(.synk-workspace) #toast::before{content:"";width:7px;height:7px;border-radius:50%;flex:none;background:currentColor}'), 'the toast dot follows the toast ink without idle animation');
  assert.ok(plain.includes('body:has(.synk-workspace) #toast.visible::before,body:has(.synk-workspace) #toast.show::before{animation:ws-spark-pulse 1.8s ease-in-out infinite}'), 'the toast dot pulses only when visible');
});


// 12-08 Release 137 후보: 주소창 색(theme-color)과 기본 바탕(color-scheme)이 지금 보이는 바탕을 따른다
test('syncMeta paints the browser bar yellow at the entry and paper or night inside, and stays quiet on a minimal page', async () => {
  const vm = await import('node:vm');
  const src = read('./public/workspace-theme.js');
  const html = read('./public/index.html'), manifest = JSON.parse(read('./public/manifest.webmanifest'));
  assert.match(html, /<meta name="theme-color" content="#FED027">/, 'the first paint is the yellow entry, no white flash');
  assert.equal(manifest.background_color, '#FED027');
  assert.equal(manifest.theme_color, '#FED027');
  const page = ({ inside = false, stored = 'paper' } = {}) => {
    const attrs = {}, writes = [], listeners = {};
    const meta = name => { const m = { content: name === 'theme-color' ? '#FED027' : 'light' }; return { getAttribute: () => m.content, setAttribute: (k, v) => { writes.push([name, v]); m.content = v; }, m }; };
    const theme = meta('theme-color'), scheme = meta('color-scheme');
    const doc = {
      documentElement: { getAttribute: k => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = String(v); }, style: { colorScheme: '' } },
      querySelectorAll: () => [], addEventListener: (type, fn) => { listeners[type] = fn; },
      querySelector: sel => sel === '.synk-workspace, .teaching-only-shell' ? (doc.inside ? {} : null) : sel === 'meta[name="theme-color"]' ? theme : sel === 'meta[name="color-scheme"]' ? scheme : null,
      inside,
    };
    const win = { addEventListener() {}, localStorage: { getItem: () => stored, setItem() {} } };
    vm.runInNewContext(src, { window: win, document: doc });
    return { doc, theme, scheme, writes, listeners, api: win.SynkLobbyTheme };
  };
  const entry = page({ stored: 'night' });
  assert.equal(entry.theme.m.content, '#FED027', 'boot and sign-in stay yellow even when night is picked');
  assert.equal(entry.scheme.m.content, 'light');
  assert.equal(entry.doc.documentElement.style.colorScheme, 'light');
  assert.equal(entry.writes.length, 0, 'unchanged values are not written again');
  assert.equal(typeof entry.listeners.DOMContentLoaded, 'function', 'checks again once the page is parsed');
  entry.doc.inside = true;
  entry.api.syncMeta();
  assert.equal(entry.theme.m.content, '#0a0a0a');
  assert.equal(entry.scheme.m.content, 'dark');
  assert.equal(entry.doc.documentElement.style.colorScheme, 'dark');
  entry.api.set('paper');
  assert.equal(entry.theme.m.content, '#ffffff', 'switching to the white board follows at once');
  assert.equal(entry.scheme.m.content, 'light');
  entry.doc.inside = false;
  entry.listeners.DOMContentLoaded();
  assert.equal(entry.theme.m.content, '#FED027', 'back at the entry after signing out');
  const inside = page({ inside: true });
  assert.equal(inside.theme.m.content, '#ffffff');
  // 최소 환경(querySelector · documentElement.style 없음)에서도 예외 없이 그린다
  const attrs = {}, win = { addEventListener() {}, localStorage: { getItem: () => 'night', setItem() {} } };
  assert.doesNotThrow(() => vm.runInNewContext(src, { window: win, document: { documentElement: { getAttribute: k => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v; } }, querySelectorAll: () => [], addEventListener() {} } }));
  assert.equal(attrs['data-lobby-theme'], 'night');
  assert.doesNotThrow(() => win.SynkLobbyTheme.syncMeta());
  // 젤리 스크립트가 화면을 맞출 때마다 부른다(입구 ↔ 워크스페이스)
  const jelly = read('./public/workspace-jelly.js');
  assert.equal((jelly.match(/window\.SynkLobbyTheme\?\.syncMeta\?\.\(\)/g) || []).length, 2, 'wjWaitTick and wjAfterRender');
});

// 외부 손님 페이지(직접 문의 글 · 솔리오 멘토 피드백)도 첫 프레임에 몽글 · 솔리오가 선다
test('the guest story page and the mentor page draw Mongle and Solio inline from the first frame, and stop moving when motion is reduced', () => {
  const story = read('./public/staff-story.html'), storyCss = read('./public/staff-story.css');
  const mentor = read('./public/mentor-review.html'), mentorCss = read('./public/mentor-review.css');
  const ids = svg => [...svg.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  const loading = /<div id="story-loading" class="state-card" role="status" aria-live="polite">\s*(<div class="story-motion-stage" data-actor="solio" data-mood="scan" aria-hidden="true"><svg[\s\S]*?<\/svg><\/div>)\s*<p class="state-lead">글과 문의 창구를 불러오고 있어요…<\/p>\s*<span class="story-loading-line" aria-hidden="true"><\/span>/.exec(story);
  assert.ok(loading, 'Solio above the words, the line below');
  const error = /<section id="story-error-state"[^>]*>\s*(<div class="story-motion-stage" data-actor="mongle" data-mood="curious" aria-hidden="true"><svg[\s\S]*?<\/svg><\/div>)\s*<h1 id="story-error-title"/.exec(story);
  assert.ok(error, 'Mongle above the error title');
  const solioIds = ids(loading[1]), mongleIds = ids(error[1]);
  assert.ok(solioIds.length && solioIds.every(id => id.startsWith('ws-story-solio-')), solioIds.join());
  assert.ok(mongleIds.length && mongleIds.every(id => id.startsWith('ws-story-mongle-')), mongleIds.join());
  const mr = /<div class="mr-loading-stage">\s*<span class="mr-solio" data-actor="solio" data-mood="scan" aria-hidden="true">(<svg[\s\S]*?<\/svg>)<\/span>\s*<p class="mr-sub">불러오는 중입니다\.<\/p>\s*<span class="mr-loading-line" aria-hidden="true"><\/span>\s*<\/div>/.exec(mentor);
  assert.ok(mr, 'the mentor page loads with Solio');
  assert.ok(ids(mr[1]).length && ids(mr[1]).every(id => id.startsWith('ws-mr-solio-')));
  assert.match(mr[1], /class="ws-s-rim-ring"[^>]*stroke="#FFF6E5" stroke-width="1" stroke-opacity="\.24"/, 'a moonlight rim on black');
  assert.ok(mentor.includes('<noscript><p class="mr-sub">이 화면은 JavaScript가 필요합니다. 브라우저 설정에서 JavaScript를 켠 뒤 다시 열어 주세요.</p></noscript>'));
  for (const tag of ['<meta name="color-scheme" content="dark">', '<meta name="theme-color" content="#000000">', '<link rel="icon" href="/favicon.svg" type="image/svg+xml">']) assert.ok(mentor.split('</head>')[0].includes(tag), tag);
  for (const svg of [loading[1], error[1], mr[1]]) {
    assert.doesNotMatch(svg, /\sstyle=/, 'no style attribute (CSP)');
    assert.doesNotMatch(svg, /\/>/, 'explicit end tags');
    for (const ref of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids(svg).includes(ref[1]), 'own gradient: ' + ref[1]);
  }
  // 조형 정본: 몽글 코랄 펠트 · 크림 실땀 · 구슬 눈, 솔리오 새틴 블랙 · 아이보리 두 점 눈
  for (const stop of ['#F28973', '#E66E56', '#C24E3A']) assert.ok(error[1].includes(`stop-color="${stop}"`), stop);
  assert.match(error[1], /stroke="#F0E8DA" stroke-width="1\.8" stroke-linecap="round" stroke-dasharray="3\.2 4\.2"/);
  assert.match(error[1], /fill="#121212"/);
  for (const svg of [loading[1], mr[1]]) {
    for (const stop of ['#48474D', '#1E1E22', '#0E0E11']) assert.ok(svg.includes(`stop-color="${stop}"`), stop);
    assert.match(svg, /fill="#FFF6E5"/);
  }
  for (const name of ['story-solio-float', 'story-solio-scan', 'story-mongle-curious', 'story-shadow-breathe', 'story-eye-blink', 'story-loading-line']) assert.match(storyCss, new RegExp(`@keyframes ${name} \\{`), name);
  assert.match(storyCss, /\.state-card:is\(#story-loading, #story-error-state\) \{[^}]*align-items: center;[^}]*text-align: center;/);
  assert.match(storyCss, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.story-motion-stage,\s*\.story-motion-stage \*,\s*\.story-loading-line \{\s*animation: none !important;/);
  for (const name of ['mr-solio-float', 'mr-solio-scan', 'mr-eye-blink', 'mr-loading-line']) assert.match(mentorCss, new RegExp(`@keyframes ${name}\\{`), name);
  assert.match(mentorCss, /\.mr-loading-stage\{/);
  assert.match(mentorCss, /@media \(prefers-reduced-motion:reduce\)\{\*\{transition:none!important;animation:none!important\}\}/);
});
