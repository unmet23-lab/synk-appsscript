// 워크스페이스 로비 겉(11-26 유호님 「우리 지금 만들어가고있는 시안처럼 여기도 전체적으로 시안느낌으로」 · 「싱ㅋ 이것도 이제 별로야. 삭제시켜줘」).
// 노란 바탕 위 글자 명암비, 선택자 범위, 맨 끝 스타일 연결, 글자 로고 없음, 글꼴 파일을 지킨다.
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
  // 찾기 칸의 단축키 글은 유리 위 옅은 먹 면 위에 선다(카본 A4)
  const l2 = rgba('lobby-label2'), kbdBg = over(0.06, ink, glass);
  assert.ok(css.includes('.ws-side-find kbd{border:0;background:rgba(20,20,20,.06);color:var(--lobby-label2)}'));
  assert.ok(ratio(over(l2.a, l2.rgb, kbdBg), kbdBg) >= 4.5, 'kbd ' + ratio(over(l2.a, l2.rgb, kbdBg), kbdBg).toFixed(2));
  // 목록 줄의 보조 글(노랑 바로 위)
  const ctx = Number(/--lobby-fg2:rgba\(20,20,20,([.\d]+)\)/.exec(css)[1]);
  assert.ok(ratio(over(ctx, ink, y), y) >= 4.5, 'row context on yellow');
  assert.match(css, /--ws-cta:#141414;--ws-cta-hover:#000;--ws-cta-ink:#FED027;--ws-decide:#141414;--ws-decide-hover:#000;--ws-decide-ink:#FED027;/);
});

test('the paper panel never sets its own height, so the messenger keeps its own (Fable F1), and the unread counts read on the yellow (Fable F6)', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of plain.matchAll(/([^{}]*\.workspace-main[^{}]*)\{([^{}]*)\}/g)) assert.ok(!/min-height/.test(m[2]), 'no min-height on ' + m[1].trim());
  assert.ok(css.includes('.synk-workspace .ws-side-link .messenger-unread,.synk-workspace .ws-side-link .nav-badge{color:var(--lobby-mute)}'));
  assert.ok(css.includes('.synk-workspace .ws-tabchip .ws-num{color:var(--lobby-mute)}'));
  assert.ok(css.includes('.synk-workspace[data-view="messenger"] .workspace-main{overflow:hidden}'));
  assert.ok(!read('./public/workspace.js').includes('싱ㅋ'));
});

test('every rule stays under the workspace, sign-in, loading or teaching shell', () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [...plain.matchAll(/(^|[{}])\s*([^{}@]+?)\s*\{/g)].map(m => m[2].trim()).filter(s => s && !/^(from|to)$/.test(s));
  assert.ok(selectors.length > 150);
  // 바탕 색은 <html data-lobby-theme="paper|night">를 앞에 붙인 같은 범위다. html에는 바탕 값 하나만 둔다
  const scope = /^(\.synk-workspace\b|\.app-shell\.synk-workspace\b|\.auth-layout\b|#app\.boot-shell\b|\.teaching-only-shell\b|html:has\(|body:has\()/;
  for (const sel of selectors) for (const one of sel.split(',')) {
    // html[data-lobby-theme="night"]:has(.synk-workspace)(쪽 전체 스크롤 손잡이)는 html:has( 범위와 같다
    const bare = one.trim().replace(/^html\[data-lobby-theme="(?:paper|night)"\]\s+/, '').replace(/^html\[data-lobby-theme="(?:paper|night)"\](?=:has\()/, 'html');
    if (/^html\[data-lobby-theme="(?:paper|night)"\]$/.test(bare)) continue;
    assert.match(bare, scope, 'scoped: ' + one.trim());
  }
  for (const m of plain.matchAll(/html\[data-lobby-theme="(?:paper|night)"\]\{([^}]*)\}/g)) assert.match(m[1], /^--lobby-page:#[0-9A-F]{6}$/i, 'html only takes the page colour');
});

test('the skin is the last stylesheet, the server serves it, and its fonts are files the server already serves', () => {
  const html = read('./public/index.html'), server = read('./server.mjs');
  const links = [...html.split('</head>')[0].matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]);
  // 12-05: 젤리 유리 겉(workspace-jelly.css)이 로비 겉 바로 뒤에 읽혀 로비의 재료를 그대로 쓴다
  assert.deepEqual(links.slice(-2), ['/workspace-lobby.css', '/workspace-jelly.css']);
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
  assert.ok(read('./public/workspace.js').includes('<img class="brand-logo" src="/brand-logo.svg" alt="" width="42" height="30"><span>Workspace</span>'));
});

test('the office keeps its live hooks: clock, greeting, rooms, first item, the rest stacked behind it, and the status panel', () => {
  const src = read('./public/marin-home.js');
  for (const hook of ['data-ws-clock', 'data-ws-day', 'id="ws-office-hello"', 'id="ws-office-rooms"', 'id="ws-office-lead"', 'id="ws-office-rest"', 'id="ws-office-extra"', 'data-crm-action="daily-wrapup"']) assert.ok(src.includes(hook), hook);
  assert.ok(!src.includes('ws-office-img'), 'the clay office picture is gone');
  // 읽는 차례: 시계 → 인사 → 1순위 → 방 → 운영 상태(좁은 화면의 보이는 차례와 같다, 카본 A3)
  const order = ['class="ws-office-date"', 'id="ws-office-hello"', 'id="ws-office-lead"', 'id="ws-office-rooms"', 'id="ws-office-extra"'].map(h => src.indexOf(h));
  assert.deepEqual([...order].sort((a, b) => a - b), order, JSON.stringify(order));
  assert.ok(!src.includes('ws-office-side'));
  // 자정을 넘기면 날짜도 바뀐다(카본 A5)
  assert.ok(src.includes("for(const node of document.querySelectorAll('[data-ws-day]'))if(node.textContent!==day)node.textContent=day;"));
  // 시계 타이머는 한 번만 걸고, 시험 같은 Node 실행을 붙잡지 않는다
  assert.match(src, /timer\?\.unref\?\.\(\);window\.__wsClockTimer=timer;/);
});

// 바탕 색(12-06 유호님 확정): 입구(로그인 · 부트)는 늘 노랑, 워크스페이스 안은 종이(기본) · 검정 둘
const ENTRY = ['.synk-workspace', '.auth-layout', '#app.boot-shell', '.teaching-only-shell'];
const INSIDE = ['.synk-workspace', '.teaching-only-shell'];
const block = sel => { const i = css.indexOf(sel + '{'); assert.ok(i >= 0, sel); return css.slice(i + sel.length + 1, css.indexOf('}', i)); };
const themeBlock = name => block(INSIDE.map(s => `html[data-lobby-theme="${name}"] ${s}`).join(','));
const themeTokens = name => {
  const out = {};
  const layers = name === 'entry' ? [block(ENTRY.join(','))] : [block(ENTRY.join(',')), block(INSIDE.join(',')), themeBlock(name)];
  for (const src of layers) for (const m of src.matchAll(/--([a-z0-9-]+):([^;]+);?/g)) out[m[1]] = m[2].trim();
  return out;
};
const color = (value, bg) => {
  let m = /^#([0-9A-F]{6})$/i.exec(value);
  if (m) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
  m = /^rgba\((\d+),(\d+),(\d+),([.\d]+)\)$/.exec(value);
  assert.ok(m && bg, 'colour ' + value);
  return over(Number(m[4]), m.slice(1, 4).map(Number), bg);
};

test('each background keeps the text on it readable: words 7:1, quiet words and counts 4.5:1, the current pill 7:1', () => {
  const pages = { entry: '#FED027', paper: '#F3F1EB', night: '#0E0F12' };
  for (const name of ['entry', 'paper', 'night']) {
    const t = themeTokens(name), bg = color(t['lobby-bg']);
    assert.equal(t['lobby-bg'].toUpperCase(), pages[name], name + ' background');
    const check = (label, fg, on, min) => { const r = ratio(fg, on); assert.ok(r >= min, `${name} ${label} ${r.toFixed(2)}`); };
    check('fg', color(t['lobby-fg']), bg, 7);
    check('mute', color(t['lobby-mute'], bg), bg, 4.5);
    check('fg2', color(t['lobby-fg2'], bg), bg, 4.5);
    check('solid pill', color(t['lobby-solid-fg']), color(t['lobby-solid']), 7);
    const chip = color(t['lobby-chip'], bg), soft = color(t['lobby-soft'], bg);
    check('row number on chip', color(t['lobby-fg']), chip, 4.5);
    check('mute on soft', color(t['lobby-mute'], soft), soft, 4.5);
    // 추천 뒤 바탕 위 알림 띠: 글은 fg2 · 덧붙인 줄은 mute, 면은 soft(Fable ws-lobby-20261127d P1)
    check('fg2 on soft', color(t['lobby-fg2'], soft), soft, 4.5);
    // 유리 판은 바탕을 비친다: 판 안의 흐린 글도 바탕마다 4.5:1
    const glass = color(t['lobby-glass'], bg);
    for (const name2 of ['lobby-label2', 'lobby-label3']) check(name2 + ' on glass', color(t[name2], glass), glass, 4.5);
    // 지금 자리 알약은 바탕에서 떨어져 보인다(3:1)
    check('pill against page', color(t['lobby-solid']), bg, 3);
  }
  // 입구는 고른 바탕과 상관없이 노랑이다: 종이 · 검정 덮어쓰기는 워크스페이스 안(.synk-workspace · .teaching-only-shell)에만 걸린다
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of plain.matchAll(/([^{}]*html\[data-lobby-theme="(?:paper|night)"\][^{}]*)\{([^{}]*)\}/g)) {
    assert.doesNotMatch(m[1], /\.auth-layout|boot-shell/, 'entry stays yellow: ' + m[1].trim());
  }
  assert.match(block(ENTRY.join(',')), /--lobby-bg:#FED027;--lobby-fg:#141414;/);
  assert.match(block(ENTRY.join(',')), /--lobby-solid:#141414;--lobby-solid-fg:#FED027;--lobby-logo:none;--lobby-shade:90,64,0;/);
  assert.match(block(INSIDE.join(',')), /--lobby-bg:#F3F1EB;/);
  assert.ok(css.includes('.auth-layout{position:relative;overflow:hidden;background:var(--lobby-bg);'), 'the sign-in lobby paints its own yellow');
  assert.ok(css.includes('#app.boot-shell{background:var(--lobby-bg)}'), 'the loading screen paints its own yellow');
  // 쪽 바탕(쪽 끝 · 스크롤 너머)과 틀 바탕이 같다
  for (const rule of [
    'html:has(.auth-layout),html:has(.boot-shell){--lobby-page:#FED027;background:var(--lobby-page)}',
    'html:has(.synk-workspace),html:has(.teaching-only-shell){--lobby-page:#F3F1EB;background:var(--lobby-page)}',
    'html[data-lobby-theme="paper"]:has(.synk-workspace),html[data-lobby-theme="paper"]:has(.teaching-only-shell){--lobby-page:#F3F1EB}',
    'html[data-lobby-theme="night"]:has(.synk-workspace),html[data-lobby-theme="night"]:has(.teaching-only-shell){--lobby-page:#0E0F12}',
    'body:has(.synk-workspace),body:has(.teaching-only-shell){background:var(--lobby-page,#F3F1EB)}',
    'body:has(.auth-layout),body:has(#app.boot-shell){background:#FED027}',
  ]) assert.ok(css.includes(rule), rule);
  // 유리 · 종이 판 안 값은 바탕마다 바꾸지 않는다(판 안 모듈은 밝은 판을 전제로 짜여 있다)
  for (const name of ['paper', 'night']) for (const fixed of ['lobby-glass', 'lobby-paper', 'lobby-label', 'lobby-ink', 'lobby-y', 'ws-cta']) assert.ok(!themeBlock(name).includes(`--${fixed}:`), `${name} keeps ${fixed}`);
  for (const fixed of ['lobby-glass', 'lobby-paper', 'lobby-label', 'lobby-ink', 'lobby-y', 'ws-cta']) assert.ok(!block(INSIDE.join(',')).includes(`--${fixed}:`), `inside keeps ${fixed}`);
  // 바탕 위에 선 것은 먹 · 노랑을 직접 쓰지 않고 바탕 값을 쓴다
  for (const rule of [
    '.app-shell.synk-workspace{background:var(--lobby-bg);color:var(--lobby-fg)}',
    '.synk-workspace .ws-side-link[aria-current="page"],.synk-workspace .ws-side-sublink[aria-current="page"]{background:var(--lobby-solid);color:var(--lobby-solid-fg)}',
    '.synk-workspace .ws-r-ctx{color:var(--lobby-fg2)}',
    'width:15px;height:62vh;background:var(--lobby-solid);',
    '.synk-workspace .ws-side-brand .brand-logo{width:auto;height:30px;margin:-4px -2px -4px -8px;filter:var(--lobby-logo)}',
    '.synk-workspace .ws-row[aria-current="true"] .ws-r-title{color:var(--lobby-label)}',
    '.synk-workspace .ws-office-next .next-status,.synk-workspace .ws-office-next .next-asof{color:var(--lobby-mute)}',
    '.synk-workspace .ws-office-next .next-warning:not(.is-error){border-color:var(--lobby-line);border-left-color:var(--lobby-fg);background:var(--lobby-soft);color:var(--lobby-fg2)}',
    '.synk-workspace .ws-office-next .next-warning:not(.is-error)>span{color:var(--lobby-mute)}',
  ]) assert.ok(css.includes(rule), rule);
  // 검정의 스크롤 손잡이는 검은 바탕에서 3:1 이상 보인다(Fable ws-lobby-20261127d P2). 쪽 전체 스크롤(html)도 같은 값이다
  const thumb = /html\[data-lobby-theme="night"\]:has\(\.synk-workspace\),[^{]*\{scrollbar-color:(rgba\([^)]*\)) transparent\}/.exec(css);
  assert.ok(thumb, 'night scrollbar colour');
  const nightBg = color(themeTokens('night')['lobby-bg']);
  assert.ok(ratio(color(thumb[1], nightBg), nightBg) >= 3, 'night thumb ' + ratio(color(thumb[1], nightBg), nightBg).toFixed(2));
  assert.ok(css.includes(`html[data-lobby-theme="night"] .synk-workspace *::-webkit-scrollbar-thumb,html[data-lobby-theme="night"] .teaching-only-shell *::-webkit-scrollbar-thumb{background:${thumb[1]}}`), 'webkit thumb matches');
  // 검정 바탕을 까는 껍데기(html:has(…))마다 손잡이도 밝힌다 — 「내 수업」 단독 쪽이 빠졌던 일(Fable ws-lobby-20261127e P2). 노란 입구는 빠진다
  const nightRule = /html\[data-lobby-theme="night"\]:has\(\.synk-workspace\),[^{]*\{scrollbar-color:/.exec(css)[0];
  for (const shell of INSIDE) {
    assert.ok(nightRule.includes(`html[data-lobby-theme="night"]:has(${shell})`), 'page scrollbar ' + shell);
    assert.ok(nightRule.includes(`html[data-lobby-theme="night"] ${shell} *`), 'inner scrollbars ' + shell);
  }
  assert.ok(!nightRule.includes('.auth-layout'), 'the yellow entry keeps its own scrollbars');
  // 견본은 종이 · 검정 둘이다
  assert.ok(css.includes('.synk-workspace .ws-theme-pick[data-lobby-theme-pick="paper"] i{background:#F3F1EB}'));
  assert.ok(css.includes('.synk-workspace .ws-theme-pick[data-lobby-theme-pick="night"] i{background:#0E0F12;'));
  assert.ok(!css.includes('data-lobby-theme-pick="yellow"'));
});

test('the picker is two radio swatches (paper, night), starts before the first paint, and remembers the choice on this device only', async () => {
  const html = read('./public/index.html'), server = read('./server.mjs'), ws = read('./public/workspace.js');
  assert.ok(html.split('</head>')[0].includes('<script src="/workspace-theme.js"></script>'), 'loaded in <head>');
  assert.ok(server.includes("'/workspace-theme.js':['public/workspace-theme.js','text/javascript; charset=utf-8']"));
  assert.ok(ws.includes("${scope}${workspaceThemePick('side')}</div></nav>"), 'side menu: the 관리 window under the dock (12-05 jelly glass)');
  assert.ok(ws.includes("계정과 기기</div>${workspaceThemePick('drawer')}"), 'phone: the 더보기 sheet');

  const vm = await import('node:vm');
  const src = read('./public/workspace-theme.js');
  const run = (stored, { blocked = false } = {}) => {
    const attrs = {}, store = new Map(stored === undefined ? [] : [['synk.workspace.lobby-theme', stored]]);
    const picks = ['paper', 'night'].map(id => {
      const a = { 'data-lobby-theme-pick': id, 'aria-checked': id === 'paper' ? 'true' : 'false' };
      return { tabIndex: id === 'paper' ? 0 : -1, getAttribute: k => a[k] ?? null, setAttribute: (k, v) => { a[k] = String(v); }, attrs: a };
    });
    const doc = { documentElement: { getAttribute: k => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = String(v); } }, querySelectorAll: s => s === '[data-lobby-theme-pick]' ? picks : [], addEventListener() {} };
    const local = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)) };
    const win = { addEventListener() {} };
    Object.defineProperty(win, 'localStorage', { get() { if (blocked) throw new Error('blocked'); return local; } });
    vm.runInNewContext(src, { window: win, document: doc });
    return { attrs, store, picks, api: win.SynkLobbyTheme };
  };
  assert.equal(run().attrs['data-lobby-theme'], 'paper', 'paper by default');
  assert.equal(run('night').attrs['data-lobby-theme'], 'night', 'a remembered choice applies at once');
  assert.equal(run('yellow').attrs['data-lobby-theme'], 'paper', 'yellow saved on an older device falls back to paper');
  assert.equal(run('pink').attrs['data-lobby-theme'], 'paper', 'an unknown value falls back');
  const one = run();
  assert.deepEqual([...one.api.themes], ['paper', 'night']);
  one.api.set('yellow');
  assert.equal(one.attrs['data-lobby-theme'], 'paper', 'yellow can no longer be picked inside');
  one.api.set('night');
  assert.equal(one.attrs['data-lobby-theme'], 'night');
  assert.equal(one.store.get('synk.workspace.lobby-theme'), 'night');
  // GB2: 이미 화면에 그려진 라디오 단추의 aria-checked와 tabindex도 sync()가 즉시 바꾼다
  assert.equal(one.picks[0].attrs['aria-checked'], 'false');
  assert.equal(one.picks[0].tabIndex, -1);
  assert.equal(one.picks[1].attrs['aria-checked'], 'true');
  assert.equal(one.picks[1].tabIndex, 0);
  const markup = one.api.html('side');
  assert.equal((markup.match(/role="radio"/g) || []).length, 2);
  assert.match(markup, /role="radiogroup" aria-labelledby="ws-theme-k-side"/);
  assert.match(markup, /data-lobby-theme-pick="paper" aria-checked="false" tabindex="-1" aria-label="종이"/);
  assert.match(markup, /data-lobby-theme-pick="night" aria-checked="true" tabindex="0" aria-label="검정"/);
  assert.doesNotMatch(markup, /yellow|노랑|밤/);
  assert.match(one.api.html('drawer'), /id="ws-theme-k-drawer">바탕 색</);
  // 브라우저 저장이 막혀도 종이로 그리고, 고르기는 그 탭에서 그대로 된다
  const shut = run(undefined, { blocked: true });
  assert.equal(shut.attrs['data-lobby-theme'], 'paper');
  shut.api.set('night');
  assert.equal(shut.attrs['data-lobby-theme'], 'night');
});

// 12-06 GPT 교차 검수 GB1 · GB2: 검정 사무실 아래 판에서 눌러 볼 때의 단추 바탕과 오류 줄이 미색 글을 지운다
test('night office lower panel: hovered buttons and error lines keep their text readable', () => {
  const jelly = read('./public/workspace-jelly.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const nightBlock = /html\[data-lobby-theme="night"\] \.synk-workspace\{([^}]*)\}/.exec(jelly)[1];
  const mTop = /--wj-m-top:rgba\((\d+),(\d+),(\d+),([.\d]+)\)/.exec(nightBlock);
  assert.ok(mTop, 'night card surface top token');
  const panel = over(Number(mTop[4]), mTop.slice(1, 4).map(Number), [0x0E, 0x0F, 0x12]), cream = [0xF3, 0xF1, 0xEC];
  // GB1: 흰 #EDEDEF 호버 대신 반투명 흰 겹
  const hover = /html\[data-lobby-theme="night"\] \.synk-workspace \.next-home \.next-button:not\(\.next-primary\):not\(:disabled\):hover\{background:rgba\(255,255,255,([.\d]+)\);border-color:rgba\(255,255,255,\.26\);color:#F3F1EC\}/.exec(jelly);
  assert.ok(hover, 'night secondary hover rule');
  const hr = ratio(cream, over(Number(hover[1]), [255, 255, 255], panel));
  assert.ok(hr >= 7, 'hovered secondary button ' + hr.toFixed(2));
  assert.ok(jelly.includes('html[data-lobby-theme="night"] .synk-workspace .next-home .next-primary:not(:disabled):hover{background:#FFE054;border-color:#FFE054;color:#141414}'));
  assert.ok(ratio([0x14, 0x14, 0x14], [0xFF, 0xE0, 0x54]) >= 7, 'hovered primary button');
  // GB2: 오류 줄은 어두운 붉은 겹 + 밝은 분홍 글, 「다시 시도」는 노랑
  const below = /html\[data-lobby-theme="night"\] \.synk-workspace \.wj-below\{([^}]*)\}/.exec(jelly);
  assert.ok(below, 'night lower panel tokens');
  assert.match(below[1], /--ws-danger-bg:rgba\(210,58,28,\.22\);--ws-danger-line:rgba\(255,134,112,\.45\);--ws-danger:#FFD6CE;/);
  assert.doesNotMatch(below[1], /#FDECEA|#EDEDEF|#FFF\b/i);
  const errBg = over(0.22, [210, 58, 28], panel);
  const er = ratio([0xFF, 0xD6, 0xCE], errBg), rr = ratio([0xFE, 0xD0, 0x27], errBg);
  assert.ok(er >= 7, 'error text on the night error line ' + er.toFixed(2));
  assert.ok(rr >= 7, 'retry on the night error line ' + rr.toFixed(2));
  assert.ok(jelly.includes('html[data-lobby-theme="night"] .synk-workspace .marin-error>button{color:#FED027}'));
});

// 12-08 유호님 캡처: 첫 진입 카드의 「워크스페이스를 불러오고 있어요.」가 둥근 유리 카드 밖으로 새어 보였다.
// 카드는 폭 · 안쪽 여백 · 가운데 맞춤을 갖고, 로고는 실제 SVG 비율(181:128)로 자리를 잡고, 불러오는 줄이 움직임을 보인다.
test('the first loading card keeps its words inside the glass card, with the logo at its real ratio and a quiet loading line', () => {
  const html = read('./public/index.html').replace(/\r\n/g, '\n');
  // 12-08: 카드 안에 몽글 · 솔리오 무대(<div>)가 들어 있으니 카드는 #app의 닫는 줄까지 읽는다
  const card = /<div class="boot-card" role="status" aria-live="polite">([\s\S]*?)\n    <\/div>\n  <\/div>/.exec(html);
  assert.ok(card, 'boot card');
  assert.ok(card[1].includes('<img src="/brand-logo.svg" alt="SYNK" class="brand-logo" width="68" height="48">'), 'logo at the 181:128 ratio');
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
  for (const keep of ['<img src="/brand-logo.svg" alt="SYNK" class="brand-logo" width="68" height="48">', '<p>워크스페이스를 불러오고 있어요.</p>', '<span class="loading-line" aria-hidden="true"></span>']) assert.ok(card.includes(keep), keep);
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(plain, /#app\.boot-shell \.boot-card\{width:min\(340px,calc\(100vw - 48px\)\);padding:28px 32px 26px;/);
  assert.match(plain, /#app\.boot-shell \.boot-card \.ws-motion-stage\{width:160px;height:96px;/);
  assert.ok(plain.includes('#app.boot-shell .boot-card .brand-logo{width:auto;height:44px;margin:-10px 0 -6px;'));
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

