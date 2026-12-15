// 워크스페이스 젤리 유리 겉(12-05 유호님 「네, 옮겨 주세요」, 시안 docs/디자인/워크스페이스_클라이언트_20261212).
// 선택자 범위, 보안 정책(style 속성 없음), 맨 끝 스타일과 스크립트 순서, 서버 경로와 예전 방 그림 주소, 종이 · 검정 위 글자 명암비, 전역 이름과 서로 부르는 함수를 지킨다.
// 12-13 클라이언트 틀(engagement/company/워크스페이스_클라이언트_설계_20261213.md)로 옮기며 유리 독, 사무실 카드와 끝낸 줄, 방 캡슐, 알림 섬,
// 연결 안내 카드 시험을 걷었다. 연결 상태, 판 규칙, 겉의 고정 규칙은 workspace-client.test.mjs가, 사무실 세 칸은 qa/verify-workspace-office-browser.mjs가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = rel => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
const css = read('./public/workspace-jelly.css');
const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
const jelly = read('./public/workspace-jelly.js');

// 괄호 안 쉼표(:is(a,b))는 나누지 않고 선택자 목록을 자른다
const splitSelectors = list => {
  const out = []; let depth = 0, cur = '';
  for (const ch of list) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
};
// @media · @container 안으로 들어가고 @keyframes는 건너뛰며 규칙의 선택자를 모은다
const selectorsOf = source => {
  const found = []; let i = 0;
  const walk = () => {
    while (i < source.length) {
      const open = source.indexOf('{', i), close = source.indexOf('}', i);
      if (close !== -1 && (open === -1 || close < open)) { i = close + 1; return; }
      if (open === -1) { i = source.length; return; }
      const head = source.slice(i, open).trim(); i = open + 1;
      if (/^@(?:media|container|supports)\b/.test(head)) { walk(); continue; }
      if (/^@keyframes\b/.test(head)) { let depth = 1; while (depth && i < source.length) { if (source[i] === '{') depth++; if (source[i] === '}') depth--; i++; } continue; }
      found.push(...splitSelectors(head));
      const end = source.indexOf('}', i); i = end + 1;
    }
  };
  walk();
  return found;
};

// 검정 안쪽 색 층(tools/워크스페이스검정색층.mjs가 만든다): 범위 한 줄 아래 중첩 규칙으로 들어 있다
const LAYER_SCOPE = 'html[data-lobby-theme="night"] :is(.synk-workspace:not([data-view="home"]):not([data-view="members"]) .workspace-main,.teaching-only-shell,body:has(.synk-workspace) [id="workspace-teaching"],body:has(.teaching-only-shell) [id="workspace-teaching"],body:has(.synk-workspace) [id="overlay"]:not(:has(.org-sheet)),body:has(.teaching-only-shell) [id="overlay"])';
const nightLayer = (() => {
  const begin = plain.indexOf(LAYER_SCOPE + '{');
  assert.ok(begin >= 0, 'the night layer scope is in the file');
  let depth = 0, at = begin + LAYER_SCOPE.length;
  for (; at < plain.length; at++) { if (plain[at] === '{') depth++; if (plain[at] === '}' && !--depth) break; }
  return { inner: plain.slice(begin + LAYER_SCOPE.length + 1, at), rest: plain.slice(0, begin) + plain.slice(at + 1) };
})();
// 안쪽 판 · 교사 전용 셸 · 워크스페이스 위 공용 창(업무 정보 창 밖)만 검정 안쪽 범위다. 입구(.auth-layout · 부트)와 고객 라운지는 들어오지 않는다
const INNER = '\\.synk-workspace:not\\(\\[data-view="home"\\]\\):not\\(\\[data-view="members"\\]\\) \\.workspace-main';
const OVERLAY = 'body:is\\(:has\\(\\.synk-workspace\\),:has\\(\\.teaching-only-shell\\)\\) #overlay:not\\(:has\\(\\.org-sheet\\)\\)';
const nightInner = new RegExp(`^html\\[data-lobby-theme="night"\\] (?:\\.teaching-only-shell\\b|body:has\\(\\.(?:synk-workspace|teaching-only-shell)\\) (?:#overlay|#workspace-teaching)\\b|${OVERLAY} |:is\\(${INNER} [^,]+,${OVERLAY}\\) )`);
const outsideWorkspace = /\.auth-layout|\.boot-shell|\.pulse-lounge|#app\.boot/;

test('every rule stays inside the workspace; only the small celebration lives on the page itself', () => {
  const scope = /^(?:html\[data-lobby-theme="(?:paper|night)"\]\s+)?(?:\.app-shell)?\.synk-workspace\b|^\.wj-spark-burst\b|^body:has\(\.synk-workspace\) #overlay \.ob-btn\b/;
  const selectors = selectorsOf(nightLayer.rest);
  assert.ok(selectors.length > 60, 'the parser found the rules: ' + selectors.length);
  for (const one of selectors) {
    assert.doesNotMatch(one, outsideWorkspace, 'not the entry or the client lounge: ' + one);
    assert.ok(scope.test(one) || nightInner.test(one), 'scoped: ' + one);
  }
  // 중첩 규칙은 범위 밑에서만 맞으니 밖으로 샐 수 없다. 그래도 입구 · 라운지 · 사무실 · 업무 정보 창 이름은 들어오지 않는다
  const nested = selectorsOf(nightLayer.inner);
  assert.ok(nested.length > 500, 'the night layer carries the inner modules: ' + nested.length);
  for (const one of nested) assert.doesNotMatch(one, /\.auth-|\.boot-|\.pulse-lounge|\.next-home|\.wj-|\.org-sheet|data-lobby-theme/, 'nested: ' + one);
  // 스프링 곡선은 workspace-jelly.js가 문서 뿌리에 주므로 겉은 늘 기본 곡선을 함께 적는다
  for (const name of ['--wj-jelly', '--wj-soft', '--wj-jelly-d', '--wj-soft-d']) {
    assert.doesNotMatch(plain, new RegExp(`${name}:`), name + ' is set by the script only');
    for (const use of plain.matchAll(new RegExp(`var\\(${name}([,)])`, 'g'))) assert.equal(use[1], ',', name + ' always has a fallback');
  }
  assert.match(plain, /@media \(prefers-reduced-motion:reduce\)\{/);
});

test('the scripts build no style attributes, because the page policy drops them', () => {
  for (const rel of ['./public/workspace-jelly.js', './public/marin-home.js', './public/workspace.js', './public/member-organization.js']) {
    const src = read(rel);
    assert.doesNotMatch(src, /\sstyle="/, rel);
    assert.doesNotMatch(src, /setAttribute\(\s*['"]style['"]/, rel);
  }
});

test('the jelly glass loads right after the lobby skin, and its script sits between the shell and the office', () => {
  const html = read('./public/index.html'), server = read('./server.mjs');
  const links = [...html.split('</head>')[0].matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]);
  assert.deepEqual(links.slice(-3), ['/workspace-lobby.css', '/workspace-jelly.css', '/workspace-client.css']);
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]), at = name => scripts.indexOf(name);
  assert.ok(at('/workspace.js') >= 0 && at('/workspace.js') < at('/workspace-jelly.js') && at('/workspace-jelly.js') < at('/marin-home.js'), 'workspace.js, then workspace-jelly.js, then marin-home.js');
  assert.ok(server.includes("'/workspace-jelly.css':['public/workspace-jelly.css','text/css; charset=utf-8']"));
  assert.ok(server.includes("'/workspace-jelly.js':['public/workspace-jelly.js','text/javascript; charset=utf-8']"));
});

test('the server serves every room picture the screens ask for, and each one is a small WebP', () => {
  const server = read('./server.mjs');
  const loop = /for\(const room of \[([^\]]+)\]\)for\(const part of \[([^\]]+)\]\)files\[`\/ws-jelly\/\$\{room\}-\$\{part\}\.webp`\]=\[`public\/ws-jelly\/\$\{room\}-\$\{part\}\.webp`,'image\/webp'\];/.exec(server);
  assert.ok(loop, 'the /ws-jelly loop is in the server file map');
  const list = text => text.split(',').map(value => value.trim().replace(/^'|'$/g, ''));
  const rooms = list(loop[1]), parts = list(loop[2]);
  assert.deepEqual(rooms, ['lab', 'shift', 'pulse', 'path', 'lounge', 'desk']);
  assert.deepEqual(parts, ['rest', 'end', 'ic', 'rest-n', 'end-n', 'play', 'play-n']);
  // 화면이 부르는 조각(쉬는 모습, 끝낸 모습, 표식, 한 번 도는 움직임과 그 밤 바탕용)이 모두 목록에 있다
  const asked = new Set();
  for (const rel of ['./public/marin-home.js', './public/workspace-jelly.js', './public/workspace.js', './public/member-organization.js']) {
    for (const m of read(rel).matchAll(/\/ws-jelly\/\$\{[^}]+\}-([a-z]+)/g)) asked.add(m[1]);
    for (const m of read(rel).matchAll(/wsRoomSrc\([^,]+,'([a-z]+)'\)/g)) { asked.add(m[1]); asked.add(m[1] + '-n'); }
  }
  for (const part of asked) assert.ok(parts.includes(part), 'served part: ' + part);
  for (const room of rooms) for (const part of parts) {
    const url = new URL(`./public/ws-jelly/${room}-${part}.webp`, import.meta.url), bytes = fs.readFileSync(url);
    assert.equal(bytes.subarray(0, 4).toString('latin1') + bytes.subarray(8, 12).toString('latin1'), 'RIFFWEBP', `${room}-${part} is WebP`);
    assert.ok(bytes.length <= 700 * 1024, `${room}-${part} is ${Math.round(bytes.length / 1024)}KB`);
  }
});

// 12-06 안 C: 화면은 3D 젤리 장난감 그림을 더는 그리지 않는다. 예전 공개 주소(/ws-jelly/*.webp 42개)는 서버가 계속 내어 준다(위 시험)
test('the screens no longer paint the 3D jelly toys, and the organisation tags keep their brand charms and dots', () => {
  for (const rel of ['./public/marin-home.js', './public/workspace.js', './public/workspace-jelly.js', './public/member-organization.js']) {
    const code = read(rel).split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n');
    assert.doesNotMatch(code, /\/ws-jelly\//, rel + ' paints no /ws-jelly/ picture');
    assert.doesNotMatch(code, /\.webp/, rel + ' asks for no WebP');
  }
  assert.doesNotMatch(plain, /\.wj-obj\b|\.ws-obj-ic\b|data-play/, 'no toy styles remain');
  const org = read('./public/member-organization.js');
  assert.ok(org.includes('<span class="org-tag-charm" data-dept="${department}" aria-hidden="true">${escape(department)}</span>'));
  assert.ok(org.includes('<i class="org-dot ${css}" data-dept="${department}" aria-hidden="true"></i>'));
  assert.doesNotMatch(jelly, /wjPlay|wjPlayBlob|wjPlayCache/, 'the toy player is gone');
});

test('the jelly script keeps to wj names, the shell calls it only when it is there, and the office paints itself', () => {
  for (const line of jelly.split('\n')) {
    const m = /^(?:async\s+)?(?:function\s+|const\s+|let\s+|var\s+|class\s+)([A-Za-z_$][\w$]*)/.exec(line);
    if (m) assert.match(m[1], /^(?:wj|Wj|WJ_)/, 'global name: ' + m[1]);
  }
  const home = read('./public/marin-home.js'), shell = read('./public/workspace.js');
  assert.match(jelly, /function wjAfterRender\(/);
  assert.match(shell, /typeof wjAfterRender==='function'/, 'the shell calls the jelly painter only when it is there');
  // 12-13: 사무실, 독, 연결 상태는 젤리 스크립트를 떠나 marin-home.js와 workspace.js가 직접 그린다
  assert.doesNotMatch(home, /\bwj[A-Z]\w*\(/, 'the office calls no jelly function');
  for (const name of ['wjOfficePaint', 'wjTurnSeen', 'wjDockReveal', 'wjNetSync', 'wjActForget']) assert.doesNotMatch(jelly + home + shell, new RegExp(`\\b${name}\\b`), name + ' is gone');
});

// 12-06 GA5 · GA6 · 밤 사람 화면: 회사 배지 대비, 켜진 거르개는 마우스를 올려도 켜진 모습, 창을 연 동안 다른 사원증은 .72
test('people screen: badge glass reads on the brightest coral, a pressed filter stays pressed on hover at night, other tags stay legible', () => {
  const org = read('./public/member-organization.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const m = /\.synk-workspace \.org-tag-charm\{[^}]*background:rgba\((\d+),(\d+),(\d+),([.\d]+)\)/.exec(org);
  assert.ok(m, 'charm background');
  const a = Number(m[4]), glass = m.slice(1, 4).map(Number), coral = [0xF9, 0x68, 0x59];
  const r = ratio([255, 255, 255], glass.map((v, i) => v * a + coral[i] * (1 - a)));
  assert.ok(r >= 5.5, 'white badge text on LAB coral ' + r.toFixed(2));
  // 밤의 일반 단추 호버는 켜진 거르개를 건드리지 않고, 켜진 거르개는 호버 때도 켜진 모습이다
  assert.ok(org.includes('html[data-lobby-theme="night"] .synk-workspace .organization-page .btn:not(.primary):not([aria-pressed="true"]):hover:not(:disabled),'));
  assert.doesNotMatch(org, /\.organization-page \.btn:not\(\.primary\):hover:not\(:disabled\)/);
  assert.match(org, /html\[data-lobby-theme="night"\] \.synk-workspace \.organization-page \.btn\.org-toggle\[aria-pressed="true"\],\s*html\[data-lobby-theme="night"\] \.synk-workspace \.organization-page \.btn\.org-toggle\[aria-pressed="true"\]:hover:not\(:disabled\)\{color:#FFFFFF;background:var\(--org-pill\);box-shadow:var\(--org-pill-edge\)\}/);
  assert.ok(org.includes('html[data-lobby-theme="night"] body:has(#overlay .org-sheet) .synk-workspace .org-tag:not([data-picked]){filter:none;opacity:.72}'));
  assert.ok(org.includes('html[data-lobby-theme="night"] body:has(#overlay .org-sheet) .synk-workspace .org-tag:not([data-picked]):hover{opacity:.94}'));
  assert.doesNotMatch(org, /opacity:\.45/);
  // GA1 · r2 GA1/GA5: 검정 업무 정보 창의 초점 테두리는 어두운 판에서 밝은 미색, 밝은 노란 충돌 알림 판에서는 먹 색이다
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const sheetFocus = /html\[data-lobby-theme="night"\] body:has\(\.synk-workspace\) #overlay \.org-sheet :focus-visible\{outline:2px solid (#[0-9A-Fa-f]{6});outline-offset:2px\}/.exec(org);
  const conflictFocus = /html\[data-lobby-theme="night"\] body:has\(\.synk-workspace\) #overlay \.org-sheet \.org-conflict :focus-visible\{outline:2px solid (#[0-9A-Fa-f]{6});outline-offset:2px\}/.exec(org);
  const conflictBg = /body:has\(\.synk-workspace\) #overlay \.org-conflict\{[^}]*background:(#[0-9A-Fa-f]{6})/.exec(org);
  assert.ok(sheetFocus && conflictFocus && conflictBg, 'night sheet and conflict focus ring rules');
  assert.ok(conflictFocus.index > sheetFocus.index, 'conflict focus override comes after sheet focus rule');
  assert.ok(ratio(hex(sheetFocus[1]), [0x19, 0x1B, 0x20]) >= 7, 'night sheet focus ring contrast');
  assert.ok(ratio(hex(conflictFocus[1]), hex(conflictBg[1])) >= 7, 'night conflict banner focus ring contrast');
});

// 12-06 GA2 · GA3 · r2 GA2/GA4: 검정 바탕의 「내 글감」 단추 호버 · 경고 배너 · 공개/마감 배지가 실제 카드/배지 배경 위에서 또렷하게 읽힌다
test('night staff-stories controls: hovered buttons and status badges keep contrast', () => {
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const over = (alpha, fg, bg) => fg.map((v, i) => v * alpha + bg[i] * (1 - alpha));
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const rgba = value => { const m = /^rgba\((\d+),(\d+),(\d+),([.\d]+)\)$/.exec(value); assert.ok(m, value); return { rgb: m.slice(1, 4).map(Number), a: Number(m[4]) }; };
  // 손으로 맞춘 몫은 안쪽 판, 공용 창, 교사 전용 셸의 공용 창에 함께 걸리고, 색 층보다 뒤에 와서 이긴다
  const scopes = ['html[data-lobby-theme="night"] .synk-workspace:not([data-view="home"]):not([data-view="members"]) .workspace-main', 'html[data-lobby-theme="night"] body:has(.synk-workspace) #overlay:not(:has(.org-sheet))', 'html[data-lobby-theme="night"] body:has(.teaching-only-shell) #overlay'];
  const layerAt = plain.indexOf(LAYER_SCOPE + '{');
  for (const [tail, body] of [
    ['.ss-btn:not(.is-primary):hover:not(:disabled)', 'background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.24);color:#F5F5F5'],
    ['.ss-btn.is-primary:hover:not(:disabled)', 'background:#E8E8E8;border-color:#E8E8E8;color:#0A0A0A'],
    ['.ss-badge.is-live', 'color:#8CE6AE'],
    ['.ss-badge.is-warn', 'color:#FCD34D'],
    ['.ss-banner.is-warn', 'border-left-color:#FCD34D'],
  ]) {
    const at = plain.indexOf(scopes.map(scope => `${scope} ${tail}`).join(',') + `{${body}}`);
    assert.ok(at > layerAt, 'hand rule after the generated layer: ' + tail);
  }
  const token = name => hex(new RegExp(`${name}:(#[0-9A-Fa-f]{6});`).exec(plain)[1]);
  const grounds = ['--ws-canvas', '--ws-surface', '--ws-surface-subtle'].map(token);
  // 상태 배지: 색 층이 옮긴 옅은 칠 위에서 7:1
  const wash = name => rgba(new RegExp(`(?:^|\\n)\\.ss-badge\\.${name}\\{[^}]*background-color:(rgba\\([^)]*\\))`).exec(nightLayer.inner)[1]);
  for (const [name, ink] of [['is-live', '#8CE6AE'], ['is-warn', '#FCD34D']]) {
    const fill = wash(name);
    for (const ground of grounds) {
      const r = ratio(hex(ink), over(fill.a, fill.rgb, ground));
      assert.ok(r >= 7, `${name} badge ${r.toFixed(2)}`);
    }
  }
  // 떠오른 단추: 옅은 흰 칠 위 밝은 글, 밝은 회색 위 먹 글
  for (const ground of grounds) assert.ok(ratio(hex('#F5F5F5'), over(0.1, [255, 255, 255], ground)) >= 7, 'hovered quiet button');
  assert.ok(ratio(hex('#0A0A0A'), hex('#E8E8E8')) >= 7, 'hovered primary button');
});

// 12-06 유호님 「검정을 고르면 안쪽 탭까지 모두 검정」: 안쪽 판 · 공용 창 · 교사 전용 셸이 한 토큰 묶음을 쓴다(12-13부터 클라이언트 틀의 무채색 검정)
const lin6 = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum6 = ([r, g, b]) => 0.2126 * lin6(r) + 0.7152 * lin6(g) + 0.0722 * lin6(b);
const ratio6 = (a, b) => { const [x, y] = [lum6(a), lum6(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over6 = (alpha, fg, bg) => fg.map((v, i) => v * alpha + bg[i] * (1 - alpha));
const colorOf = value => {
  const h = /^#([0-9A-Fa-f]{6})$/.exec(value);
  if (h) return { rgb: [0, 2, 4].map(i => parseInt(h[1].slice(i, i + 2), 16)), a: 1 };
  const m = /^rgba\((\d+),(\d+),(\d+),([.\d]+)\)$/.exec(value);
  assert.ok(m, 'colour value ' + value);
  return { rgb: m.slice(1, 4).map(Number), a: Number(m[4]) };
};
const innerTokens = (() => {
  const m = /html\[data-lobby-theme="night"\] \.synk-workspace:not\(\[data-view="home"\]\):not\(\[data-view="members"\]\) \.workspace-main,\s*html\[data-lobby-theme="night"\] \.teaching-only-shell,\s*html\[data-lobby-theme="night"\] body:has\(\.synk-workspace\) #workspace-teaching,html\[data-lobby-theme="night"\] body:has\(\.teaching-only-shell\) #workspace-teaching,\s*html\[data-lobby-theme="night"\] body:has\(\.synk-workspace\) #overlay:not\(:has\(\.org-sheet\)\),html\[data-lobby-theme="night"\] body:has\(\.teaching-only-shell\) #overlay\{([^}]*)\}/.exec(plain);
  assert.ok(m, 'one token block covers the inner panel, the teaching shell, the floating teaching host and the shared overlay');
  return Object.fromEntries([...m[1].matchAll(/(--[\w-]+):([^;]+)/g)].map(x => [x[1], x[2].trim()]));
})();

test('night inner screens are the client black, not the light paper panel, and every text token keeps 4.5:1', () => {
  const panel = /html\[data-lobby-theme="night"\] \.synk-workspace:not\(\[data-view="home"\]\):not\(\[data-view="members"\]\) \.workspace-main\{([^}]*)\}/.exec(plain);
  assert.ok(panel, 'the night inner panel rule');
  // 판은 클라이언트 틀의 본문(#main) 위에 그대로 놓인다. 유리, 그라데이션, 제 높이를 갖지 않는다(Fable F1)
  assert.equal(panel[1], 'color:var(--ws-ink)');
  assert.doesNotMatch(plain, /linear-gradient\(180deg,rgba\(24,26,32/, 'no obsidian glass left');
  assert.match(plain, /--lobby-glass:rgba\(18,18,18,\.96\);\s*color-scheme:dark\}/, 'native controls and scrollbars draw dark too');
  for (const name of ['--ws-canvas', '--ws-surface', '--ws-surface-subtle', '--ws-ink', '--ws-ink-muted', '--ws-cta', '--ws-ok', '--ws-warn', '--ws-danger', '--ws-bg', '--ws-border', '--ws-scrim', '--ws-shadow-lg', '--lobby-label', '--lobby-paper', '--lobby-glass']) assert.ok(innerTokens[name], name);
  const grounds = { canvas: colorOf(innerTokens['--ws-canvas']).rgb, surface: colorOf(innerTokens['--ws-surface']).rgb, subtle: colorOf(innerTokens['--ws-surface-subtle']).rgb };
  for (const [where, ground] of Object.entries(grounds)) {
    for (const name of ['--ws-ink', '--ws-ink-secondary', '--ws-ink-muted', '--ws-ok', '--ws-warn', '--ws-danger', '--lobby-label3']) {
      const fg = colorOf(innerTokens[name]).rgb;
      assert.ok(ratio6(fg, ground) >= 4.5, `${name} on ${where} ${ratio6(fg, ground).toFixed(2)}`);
    }
    // 상태 글은 제 색을 탄 칸 위에서도 읽힌다
    for (const [fg, bg] of [['--ws-ok', '--ws-ok-bg'], ['--ws-warn', '--ws-warn-bg'], ['--ws-danger', '--ws-danger-bg']]) {
      const wash = colorOf(innerTokens[bg]), under = over6(wash.a, wash.rgb, ground);
      assert.ok(ratio6(colorOf(innerTokens[fg]).rgb, under) >= 4.5, `${fg} on ${bg} over ${where}`);
    }
  }
  // 주 단추는 클라이언트 틀처럼 흰 면에 먹 글이다(노랑은 배지에만 남는다)
  assert.equal(innerTokens['--ws-cta'], '#FFFFFF');
  assert.ok(ratio6(colorOf(innerTokens['--ws-cta-ink']).rgb, colorOf(innerTokens['--ws-cta']).rgb) >= 4.5, 'ink on the white button');
});

test('the night layer covers maker tools, SNS, the client desk, studio review and the shared modal, and never reaches the client lounge', () => {
  const nested = selectorsOf(nightLayer.inner);
  for (const lead of ['.mt', '.sw-workspace', '.client-desk']) assert.ok(nested.some(one => one === lead || one.startsWith(lead + ' ') || one.startsWith(lead + '.')), 'night rules for ' + lead);
  assert.ok(nested.some(one => /\.btn\.primary\b/.test(one)) && nested.some(one => /\.wr-desk-main-action\b/.test(one)), 'common controls and workroom primary action');
  assert.ok(nightLayer.inner.includes('.wr-desk-start .wr-desk-main-action{color:#0A0A0A;background-color:#FFFFFF;border-color:#FFFFFF}'), 'workroom start CTA is the client white button with dark ink');
  assert.doesNotMatch(nightLayer.inner, /(?:^|\n)button,input,select,textarea\{color:inherit\}/, 'bare tag reset must not clobber component button tokens like .st-primary');
  assert.ok(plain.includes('html[data-lobby-theme="night"] body:has(.synk-workspace) #workspace-teaching,html[data-lobby-theme="night"] body:has(.teaching-only-shell) #workspace-teaching{background:transparent;color:#F5F5F5}'), 'floating LAB teaching panel blends into the client black');
  assert.ok(/:is\(\.synk-workspace:not\(\[data-view="home"\]\):not\(\[data-view="members"\]\) \.workspace-main \.mt,body:is\(:has\(\.synk-workspace\),:has\(\.teaching-only-shell\)\) #overlay:not\(:has\(\.org-sheet\)\)\) \.swr-text\{/.test(plain), 'studio review text keeps its id-strength in modals too');
  assert.ok(plain.includes('html[data-lobby-theme="night"] body:has(.synk-workspace) #overlay:not(:has(.org-sheet)) .modal:not(.org-sheet)'), 'the shared modal is dark glass');
  assert.doesNotMatch(plain, /\.pulse-lounge/, 'the customer lounge is untouched');
  // 밝은 종이 판 바탕과 먹 글이 층에 그대로 남지 않는다(var 대체값은 변수가 먼저 풀리니 빼고 본다)
  const bare = nightLayer.inner.replace(/var\((?:[^()]|\([^()]*\))*\)/g, '');
  // 흰 면은 주 단추에만 남는다(12-13 클라이언트 틀처럼 흰 면에 먹 글). 종이 판 바탕은 남지 않는다
  for (const rule of bare.split(/\r?\n/).filter(line => /background-color:(?:#FFFFFF|#F6F6F7|#EDEDEF)\b/i.test(line))) {
    assert.match(rule, /^[^{]*(?:primary|data-client="new"|main-action|mt-pill|st-go:hover)[^{]*\{/, 'no light paper grounds: ' + rule);
    assert.doesNotMatch(rule, /background-color:(?:#F6F6F7|#EDEDEF)\b/i, 'the button white only: ' + rule);
    const ink = /(?:^|[;{])color:([^;}!]+)/.exec(rule.slice(rule.indexOf('{')));
    if (ink) assert.equal(ink[1].trim(), '#0A0A0A', 'dark ink on the white button: ' + rule);
  }
  assert.doesNotMatch(bare, /(?:^|[;{])color:(?:#0B0B0C|#1D1D1F|#46464A|#6B6B6E)\b/im, 'no dark paper ink');
  assert.doesNotMatch(bare, /stroke='%23(?:0B0B0C|46464A|6B6B6E)'/i, 'chevrons and arrows are redrawn light');
  // 12-06 r1 교차 검수(GA1~GA3 · GB1~GB4 · CA1~CA4 · CA6): 호박 경고 카드 먹 글자, 노랑 배지 먹 글자, color-scheme:dark, 어두운 미리보기 보존, 중첩 태그 선택자(& 접두)
  assert.ok(nightLayer.inner.includes('--st-warn-ink:#2B1F05'), 'amber warning card ink stays dark on bright amber gradient (GA1/GB1/CA1)');
  assert.ok(nightLayer.inner.includes('.wfb .wfb-badge.is-warn{background-color:var(--wfb-yellow);color:#111111}'), 'yellow feedback badge keeps dark ink (GA3/GB2/CA2)');
  assert.ok(nightLayer.inner.includes('color-scheme:dark') && !nightLayer.inner.includes('color-scheme:light'), 'explicit light color-scheme flips to dark (GA2)');
  assert.doesNotMatch(nightLayer.inner, /\.src-art\.is-dark\{[^}]*background-color:/, 'dark logo preview stays dark (GB4)');
  for (const one of nested) assert.doesNotMatch(one, /^[a-zA-Z*]/, 'nested tag/universal selector uses & prefix for Level 1 CSS Nesting (CA6): ' + one);
  // CA3 · r2 GA1 · GA2 · CA1: 생성된 검정 층에서 단색 바탕뿐 아니라 그라데이션 양끝점(살핌 카드 · 상세 타일), 지도 사업 색(--mm-* vs --mm-land), 상태 점(--cx-*-dot)까지 실제 대비를 지킨다
  const layerVars = { ...innerTokens };
  for (const m of nightLayer.inner.matchAll(/(--[\w-]+):([^;{}]+)/g)) layerVars[m[1]] = m[2].trim();
  const resolveColor = raw => {
    const v = raw.replace(/\s*!important$/i, '').trim();
    const vr = /^var\((--[\w-]+)(?:,([^)]+))?\)$/.exec(v);
    const val = vr ? (layerVars[vr[1]] ?? vr[2]?.trim() ?? '') : v;
    if (/^#[0-9a-f]{3}$/i.test(val)) return { rgb: [1, 2, 3].map(i => parseInt(val[i] + val[i], 16)), a: 1 };
    if (/^#[0-9a-f]{6}$/i.test(val)) return { rgb: [1, 3, 5].map(i => parseInt(val.slice(i, i + 2), 16)), a: 1 };
    const rm = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([.\d]+))?\s*\)$/i.exec(val);
    return rm ? { rgb: [Number(rm[1]), Number(rm[2]), Number(rm[3])], a: rm[4] === undefined ? 1 : Number(rm[4]) } : null;
  };
  const baseDark = [0x13, 0x15, 0x1A];
  const checkFgBg = (fg, bg, where) => {
    const bgFlat = bg.a < 1 ? over6(bg.a, bg.rgb, baseDark) : bg.rgb;
    const fgFlat = fg.a < 1 ? over6(fg.a, fg.rgb, bgFlat) : fg.rgb;
    const r = ratio6(fgFlat, bgFlat);
    assert.ok(r >= 4.5, `night layer contrast ${r.toFixed(2)} < 4.5 on ${where}`);
  };
  for (const chunk of nightLayer.inner.split('}')) {
    const idx = chunk.lastIndexOf('{');
    if (idx < 0) continue;
    const sel = chunk.slice(0, idx).trim(), body = chunk.slice(idx + 1);
    const fgM = /(?:^|;)color:([^;]+)/.exec(body);
    if (!fgM) continue;
    const fg = resolveColor(fgM[1]);
    if (!fg) continue;
    const bgM = /(?:^|;)background-color:([^;]+)/.exec(body);
    const bg = bgM ? resolveColor(bgM[1]) : null;
    if (bg) checkFgBg(fg, bg, `${sel} (${fgM[1]} on ${bgM[1]})`);
    const gradM = /(?:^|;)background-image:([^;]+)/.exec(body);
    if (gradM && /gradient\(/.test(gradM[1])) {
      for (const stop of gradM[1].matchAll(/var\(--[\w-]+(?:,[^)]+)?\)|#[0-9a-fA-F]{3,6}\b|rgba?\([^)]*\)/g)) {
        const sc = resolveColor(stop[0]);
        if (sc) checkFgBg(fg, sc, `${sel} (${fgM[1]} on gradient stop ${stop[0]})`);
      }
    }
  }
  // r2 GA2: 살핌 카드(.st-hc.st-t-warn)와 상세 신호 타일(.st-tile.st-l-warn)의 호박 그라데이션 양끝점(--st-warn-1 · --st-warn-2) 모두에서 --st-warn-ink가 4.5:1 이상
  const stWarnInk = resolveColor('var(--st-warn-ink)');
  assert.ok(stWarnInk && nightLayer.inner.includes('.st-hc.st-t-warn{') && nightLayer.inner.includes('.st-tile.st-l-warn{'), 'warn card and tile rules exist');
  for (const endVar of ['--st-warn-1', '--st-warn-2']) {
    const endColor = resolveColor(`var(${endVar})`);
    assert.ok(endColor, endVar);
    checkFgBg(stWarnInk, endColor, `students warn ${endVar}`);
  }
  // r2 GA1: 나라 지도 사업 색(--mm-lab/shift/pulse/path/synk)이 비활성 국가(--mm-land) 위에서 3:1 이상 구분된다
  const mmLand = resolveColor('var(--mm-land)');
  assert.ok(mmLand, '--mm-land');
  for (const brand of ['--mm-lab', '--mm-shift', '--mm-pulse', '--mm-path', '--mm-synk']) {
    const bc = resolveColor(`var(${brand})`);
    assert.ok(bc, brand);
    const r = ratio6(bc.rgb, mmLand.rgb);
    assert.ok(r >= 3, `${brand} on --mm-land contrast ${r.toFixed(2)} < 3.0`);
  }
  // r2 CA1: 고객 데스크 상태 점(--cx-due-dot · --cx-ok-dot · --cx-alert-dot)이 어두운 카드(#1A1D24)에서 4.5:1 이상
  for (const dot of ['--cx-due-dot', '--cx-ok-dot', '--cx-alert-dot']) {
    const dc = resolveColor(`var(${dot})`);
    assert.ok(dc, dot);
    assert.ok(ratio6(dc.rgb, [0x1A, 0x1D, 0x24]) >= 4.5, `${dot} on card`);
  }
  // 만드는 도구와 지금 파일이 같고, 도구의 경계 케이스(CB1~CB3 · CB6~CB8 · CB11 · r2 GA3/GA4/CA2/CA3)도 지킨다(도구가 함께 있는 작업본에서만 본다)
  const tool = new URL('../../../../../tools/워크스페이스검정색층.mjs', import.meta.url);
  if (fs.existsSync(tool)) return import(tool.href).then(m => {
    assert.ok(css.replace(/\r\n/g, '\n').includes(m.build()), 'the night layer is up to date — run node tools/워크스페이스검정색층.mjs');
    assert.equal(m.parseColor('rgba(0,0,0,\u00000\u0000)'), null, 'CB1: placeholder inside rgba() returns null');
    assert.equal(m.mapValue('rgba(0,0,0,var(--a))', 'bg', {}), 'rgba(0,0,0,var(--a))', 'CB1: rgba() with var() stays intact, never NaN or opaque');
    assert.equal(m.parseColor('rgb(0 0 0 / 15%)')?.a, 0.15, 'r2 GA3/CA2: percentage alpha in CSS4 rgb()');
    assert.equal(m.parseColor('rgba(0,0,0,8%)')?.a, 0.08, 'r2 CA2: percentage alpha in rgba()');
    assert.equal(m.parseColor('rgb(50%, 0%, 0%)'), null, 'r2 GA3/CA2: percentage RGB channel stays untouched');
    assert.equal(m.moveSelector('#overlay.open .card')?.outer, `${m.OVERLAY}.open .card`, 'CB2: #overlay with attached class keeps no space');
    assert.equal(m.moveSelector('#overlay::before')?.outer, `${m.OVERLAY}::before`, 'CB2: #overlay pseudo-element keeps no space');
    assert.equal(m.moveSelector('#overlay-close')?.nested, '#overlay-close', 'CB2: #overlay-close is not treated as #overlay');
    assert.ok(nightLayer.inner.includes('border-color:var(--sw-control)'), 'CB3: --sw-control border color variable is preserved, not turned into currentColor');
    const pastelMapped = m.mapColor([0xCF, 0xE8, 0xD5], undefined, 'bg');
    assert.ok(ratio6([0xF3, 0xF1, 0xEC], colorOf(pastelMapped).rgb) >= 4.5, 'CB6: bright pastel background darkens enough for off-white ink: ' + pastelMapped);
    assert.equal(m.mapColor([0, 0, 0], 0, 'fg'), 'rgba(0,0,0,0)', 'CB7: alpha 0 foreground stays invisible');
    assert.equal(m.mapColor([255, 255, 255], 0, 'bg'), 'rgba(255,255,255,0)', 'CB7: alpha 0 background stays invisible');
    assert.equal(m.classifyVarRole('--ink-soft', false, true), 'fg', 'CB8: --ink-soft classifies as fg, not bg');
    assert.equal(m.classifyVarRole('--text-on-card', false, true), 'fg', 'CB8: --text-on-card classifies as fg, not bg');
    assert.equal(m.classifyVarRole('--cx-due-dot', true, false), 'fg', 'r2 CA1: indicator dot classifies as fg even when used in background');
    assert.equal(m.classifyVarRole('--bg-panel', true, false), 'bg', 'CB8: --bg-* classifies as bg');
    assert.equal(m.apply(`a\r\n${m.BEGIN}\r\nold\r\n${m.END}\r\nb\r\n`, `${m.BEGIN}\nnew\n${m.END}`), `a\r\n${m.BEGIN}\r\nnew\r\n${m.END}\r\nb\r\n`, 'CB11: apply preserves CRLF');
    assert.equal(m.apply(`a\r\nb\n${m.BEGIN}\nold\n${m.END}\nc\r\n`, `${m.BEGIN}\nnew\n${m.END}`), `a\r\nb\n${m.BEGIN}\nnew\n${m.END}\nc\r\n`, 'r2 GA4: apply keeps mixed EOL outside markers byte-identical');
  });
});

test('the work-info sheet, its yellow conflict board and the yellow entry stay as they were', () => {
  const org = read('./public/member-organization.css'), lobby = read('./public/workspace-lobby.css');
  assert.ok(org.includes('html[data-lobby-theme="night"] body:has(.synk-workspace) #overlay .modal.org-sheet{color:#F3F1EC;'));
  assert.match(org, /html\[data-lobby-theme="night"\] body:has\(\.synk-workspace\) #overlay \.org-sheet \.org-conflict :focus-visible\{outline:2px solid #1D1D1F;outline-offset:2px\}/);
  assert.ok(LAYER_SCOPE.includes('[id="overlay"]:not(:has(.org-sheet))'), 'the generic modal layer steps aside while the work-info sheet is open');
  assert.ok(lobby.includes('html:has(.auth-layout),html:has(.boot-shell){--lobby-page:#FED027;background:var(--lobby-page)}'));
  for (const one of selectorsOf(plain)) assert.doesNotMatch(one, /\.auth-layout|\.boot-shell/, 'the jelly glass never styles the entry: ' + one);
});

test('choosing a theme tells the messenger frame: an event from the theme script, a message on load, ready and every change', async () => {
  const events = [], attrs = {};
  const sandbox = {
    window: { localStorage: { getItem: () => 'night', setItem() {} }, addEventListener() {}, dispatchEvent: event => events.push(event) },
    document: { documentElement: { getAttribute: k => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v; } }, addEventListener() {}, querySelectorAll: () => [] },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
  };
  vm.runInNewContext(read('./public/workspace-theme.js'), sandbox);
  assert.equal(attrs['data-lobby-theme'], 'night');
  assert.deepEqual(events.map(e => [e.type, e.detail.theme]), [['synk:lobby-theme', 'night']]);
  sandbox.window.SynkLobbyTheme.set('paper');
  assert.equal(events.at(-1).detail.theme, 'paper');
  // 이벤트가 없는 곳(시험 · 옛 브라우저)에서도 멈추지 않는다
  vm.runInNewContext(read('./public/workspace-theme.js'), { window: { localStorage: { getItem: () => null }, addEventListener() {} }, document: sandbox.document });
  const ws = read('./public/workspace.js');
  const loadLine = ws.split('\n').find(line => line.includes("frame.addEventListener('load'"));
  assert.ok(loadLine?.includes("sendWorkspaceMessage({type:'workspace:ready-check'});sendWorkspaceMessage({type:'workspace:visible',visible:state.tab==='messenger'&&!workspaceBlocksBackground()});sendWorkspaceMessage(workspaceThemeMessage());"), 'the frame gets the theme right after the ready check on load');
  assert.ok(ws.includes("if(type==='messenger:ready'){stopWorkspaceModuleLoading();workspaceModule.loadDelayed=false;workspaceModule.ready=true;syncWorkspaceLoading();sendWorkspaceMessage(workspaceThemeMessage());"), 'and again when the messenger says it is ready');
  assert.match(ws, /window\.addEventListener\('synk:lobby-theme',event=>\{if\(workspaceModule\.frame\)sendWorkspaceMessage\(\{type:'workspace:theme',theme:event\?\.detail\?\.theme==='night'\?'night':'paper'\}\);\}\);/);
  assert.match(ws, /function workspaceThemeMessage\(\)\{return \{type:'workspace:theme',theme:/);
});

// 메신저(회사 서버가 /messenger/로 함께 싣는 tools/company-messenger/public)의 검정 토큰
const messengerPublic = new URL('../../../../../tools/company-messenger/public/', import.meta.url);
test('the messenger night tokens keep 4.5:1 for text and the old light-only spots turn dark', () => {
  const signal = fs.readFileSync(new URL('signal.css', messengerPublic), 'utf8'), voice = fs.readFileSync(new URL('voice.css', messengerPublic), 'utf8');
  const block = /html\[data-lobby-theme="night"\]\{([^}]*)\}/.exec(signal);
  assert.ok(block, 'signal.css night tokens');
  const t = Object.fromEntries([...block[1].matchAll(/(--[\w-]+):([^;]+)/g)].map(x => [x[1], x[2].trim()]));
  assert.match(block[1], /color-scheme:dark/);
  for (const ground of ['--paper', '--paper2', '--surface']) for (const ink of ['--ink', '--ink2', '--ink3', '--ink4', '--coral', '--green', '--butter']) {
    const r = ratio6(colorOf(t[ink]).rgb, colorOf(t[ground]).rgb);
    assert.ok(r >= 4.5, `${ink} on ${ground} ${r.toFixed(2)}`);
  }
  assert.ok(ratio6(colorOf(t['--cta-ink']).rgb, colorOf(t['--cta']).rgb) >= 4.5, 'ink on the yellow send button');
  for (const rule of ['html[data-lobby-theme="night"] .drop-overlay{background:rgba(19,21,26,.92)}', 'html[data-lobby-theme="night"] #modal::backdrop{background:rgba(0,0,0,.62)}', 'html[data-lobby-theme="night"] .sheet-scrim{background:rgba(0,0,0,.62)}', 'html[data-lobby-theme="night"] .message:hover']) assert.ok(signal.includes(rule), rule);
  assert.ok(voice.includes('html[data-lobby-theme="night"] body .voice-stage,html[data-lobby-theme="night"] body .voice-stage video{background:#0E0F12}'));
  assert.match(voice, /html\[data-lobby-theme="night"\] body #voice-stage-title\{background:rgba\(19,21,26,\.84\);[^}]*color:#F3F1EC\}/);
});

// 12-08 유호님 「몽글이나 솔리오가 나와서 … 기다리는 시간조차도 따분하지 않게」: 인라인 SVG 무언 연기, 기다리는 자리 자동 승격, 로그인 솔리오, 독 아래 겹침 수정
const jellyContext = () => {
  const context = vm.createContext({ state: { user: { id: 'u1' } }, sessionStorage: { getItem: () => null, setItem() {} }, Intl, Date, wsOffice: { room: '', pin: '' } });
  vm.runInContext(jelly, context);
  return context;
};

test('wjCharSvg draws Mongle, Solio and the duo as inline SVG with fresh gradient ids on every call, and no style attribute', () => {
  const ctx = jellyContext(), run = src => vm.runInContext(src, ctx);
  const solio = run("wjCharSvg('solio','scan')"), mongle = run("wjCharSvg('mongle','curious')"), duo = run("wjCharSvg('duo','happy')"), again = run("wjCharSvg('solio','scan')");
  const ids = svg => [...svg.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  const all = [solio, mongle, duo, again].flatMap(ids);
  assert.ok(all.length >= 20, 'gradients are defined: ' + all.length);
  assert.equal(new Set(all).size, all.length, 'no gradient id repeats across calls');
  for (const svg of [solio, mongle, duo, again]) {
    assert.doesNotMatch(svg, /\sstyle=/, 'no style attribute');
    assert.doesNotMatch(svg, /\.webp|\/ws-jelly\//, 'no picture files');
    assert.match(svg, /^<span class="ws-motion-stage" data-actor="(?:solio|mongle|duo)" data-mood="[a-z]+" aria-hidden="true"><svg class="ws-char-svg" viewBox="[\d .]+" aria-hidden="true" focusable="false"><defs>/);
    for (const ref of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids(svg).includes(ref[1]), 'every fill points at its own gradient: ' + ref[1]);
    // 다시 그리기 비교가 흔들리지 않게 닫는 태그를 모두 적는다(self-closing 없음)
    assert.doesNotMatch(svg, /\/>/, 'explicit end tags');
  }
  assert.match(solio, /data-actor="solio" data-mood="scan"/);
  assert.match(mongle, /data-actor="mongle" data-mood="curious"/);
  assert.match(duo, /data-actor="duo" data-mood="happy"/);
  // 조형 정본: 몽글은 코랄 펠트 · 크림 실땀 · 까만 유리 구슬 눈, 솔리오는 새틴 블랙 · 아이보리 11도트 LED 눈 · 시선 피할 때 가로 4도트 줄
  assert.match(mongle, /stop-color="#E66E56"/);
  assert.match(mongle, /stroke="#F0E8DA" stroke-width="1\.8" stroke-linecap="round" stroke-dasharray="3\.2 4\.2"/);
  assert.match(mongle, /fill="#121212"/);
  assert.doesNotMatch(mongle, /ws-s-wrap/, 'Mongle alone');
  assert.match(solio, /stop-color="#1E1E22"/);
  assert.match(solio, /fill="#FFF6E5"/);
  assert.match(solio, /class="ws-s-lids" opacity="0"/, 'the closed-eye dot rows are ready for the shy pose');
  assert.match(solio, /class="ws-s-rim-ring"[^>]*fill="none"[^>]*stroke-opacity="0"/, 'the moonlight rim is off until the night theme');
  assert.ok(duo.includes('class="ws-m-wrap"') && duo.includes('class="ws-s-wrap"') && duo.includes('class="ws-duo-sparks"'));
  assert.equal(run("wjCharSvg('robot','dance')").includes('data-actor="solio" data-mood="calm"'), true, 'unknown values fall back');
  // 밤에는 솔리오 둘레에 달빛 테가 켜진다
  assert.ok(plain.includes('html[data-lobby-theme="night"] .synk-workspace .ws-s-rim-ring,html[data-lobby-theme="night"] body:has(.synk-workspace) #overlay .ws-s-rim-ring{stroke:rgba(255,246,229,.22);stroke-opacity:1;'));
});

// 2026-12-08 솔리오 정본(docs/캐릭터/오리지널5종_화보_20261208/가이드.md): 두 눈은 각각 11도트(1-3-3-3-1 마름모) LED, 눈을 감을 때는 각각 가로 4도트 LED 줄.
// 기대값은 정본 좌표식(k = r / 23)으로 이 테스트가 따로 계산한다.
const solioEyesExpected = (id, cx, cy, r) => {
  const f = n => +n.toFixed(2), k = r / 23, ey = cy + 1.6 * k, eyes = [cx - 7.4 * k, cx + 7.4 * k], dr = f(0.72 * k);
  const grid = [[0, -2], [-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1], [0, 2]];
  const dot = (x, y) => `<circle cx="${f(x)}" cy="${f(y)}" r="${dr}" fill="#FFF6E5"></circle>`;
  const glow = eyes.map(x => `<circle cx="${f(x)}" cy="${f(ey)}" r="${f(5.5 * k)}" fill="url(#${id}eye-glow)"></circle>`).join('');
  const blink = eyes.map(x => grid.map(([col, row]) => dot(x + col * 2.05 * k, ey + row * 1.85 * k)).join('')).join('');
  const lids = eyes.map(x => [-1.5, -0.5, 0.5, 1.5].map(step => dot(x + step * 1.62 * k, ey + 0.6 * k)).join('')).join('');
  return `<g class="ws-s-eyes"><g class="ws-s-blink">${glow}${blink}</g><g class="ws-s-lids" opacity="0">${lids}</g></g>`;
};
const solioEyesOf = svg => {
  const eyes = /<g class="ws-s-eyes">[\s\S]*?<g class="ws-s-lids" opacity="0">[\s\S]*?<\/g><\/g>/.exec(svg)?.[0] || '';
  const blink = /<g class="ws-s-blink">([\s\S]*?)<\/g>/.exec(eyes)?.[1] || '', lids = /<g class="ws-s-lids" opacity="0">([\s\S]*?)<\/g>/.exec(eyes)?.[1] || '';
  const dots = part => (part.match(/<circle [^>]*r="[\d.]+" fill="#FFF6E5"><\/circle>/g) || []).length;
  return { eyes, blinkDots: dots(blink), lidDots: dots(lids) };
};
test('Solio eyes follow the 12-08 canon: 11 LED dots per eye (1-3-3-3-1) and a 4-dot row per eye when looking away, in the script and in every inline copy', () => {
  const ctx = jellyContext(), run = src => vm.runInContext(src, ctx);
  for (const [actor, cx, cy, r] of [['solio', 32, 27, 20], ['duo', 126, 44, 23]]) {
    const svg = run(`wjCharSvg('${actor}','scan')`), id = /id="(ws-c\d+-)solio-g"/.exec(svg)[1], eyes = solioEyesOf(svg);
    assert.equal(eyes.blinkDots, 22, actor + ': 11 dots x 2 eyes');
    assert.equal(eyes.lidDots, 8, actor + ': 4 dots x 2 eyes');
    assert.equal(eyes.eyes, solioEyesExpected(id, cx, cy, r), actor + ' matches the canon geometry');
    assert.match(svg, new RegExp(`<radialGradient id="${id}eye-glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFF6E5" stop-opacity="\\.46"></stop>`), actor + ': the LED glow stays bright on a 1x screen');
    assert.doesNotMatch(svg, /<ellipse[^>]*fill="#FFF6E5"/, 'no more solid oval eyes');
    assert.doesNotMatch(svg, /<path class="ws-s-lids"/, 'no more line lids');
    assert.doesNotMatch(svg, /\/>|\sstyle=/);
  }
  // 첫 프레임 인라인 사본 넷(워크스페이스 첫 카드, 손님 글 화면, 멘토 피드백, 고객 게시물 검토)도 같은 눈이다
  for (const [file, id, cx, cy, r, rim] of [
    ['./public/index.html', 'ws-boot-', 126, 44, 23, '0'],
    ['./public/staff-story.html', 'ws-story-solio-', 32, 27, 20, '0'],
    ['./public/mentor-review.html', 'ws-mr-solio-', 32, 27, 20, '.24'],
    ['./public/social-review.html', 'ws-sr-solio-', 32, 27, 20, '.24'],
  ]) {
    const html = read(file), svg = new RegExp(`<svg class="ws-char-svg"[^>]*>(?:(?!</svg>)[\\s\\S])*?id="${id}solio-g"[\\s\\S]*?</svg>`).exec(html)?.[0];
    assert.ok(svg, file);
    const eyes = solioEyesOf(svg);
    assert.equal(eyes.blinkDots, 22, file);
    assert.equal(eyes.lidDots, 8, file);
    assert.equal(eyes.eyes, solioEyesExpected(id, cx, cy, r), file + ' matches the canon geometry');
    assert.match(html, new RegExp(`<radialGradient id="${id}eye-glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFF6E5" stop-opacity="\\.46"></stop>`), file + ': the LED glow stays bright on a 1x screen');
    assert.match(svg, new RegExp(`<circle class="ws-s-rim-ring" cx="${cx}" cy="${cy}" r="${+(r + .7).toFixed(2)}" fill="none" stroke="#FFF6E5" stroke-width="1" stroke-opacity="${rim.replace('.', '\\.')}"></circle><circle cx="${cx}" cy="${cy}" r="${r}" fill="url\\(#${id}solio-g\\)"></circle>`), file + ' keeps the satin body and the moonlight rim');
    assert.doesNotMatch(svg, /\/>|\sstyle=|<ellipse[^>]*fill="#FFF6E5"/, file);
  }
});

// 가짜 DOM: 선택자 목록에 그 요소의 선택자가 들어 있으면 고른다
// 무대는 그 요소에 바로 딸린 것만 찾는다(:scope>.ws-motion-stage, FA1). 선택자를 여럿 주면 그 가운데 하나라도 맞으면 고른다
class FakeEl {
  constructor(sel, text = '', { line = false } = {}) { this.sels = [].concat(sel); this.sel = this.sels[0]; this.textContent = text; this.dataset = {}; this.html = []; this.asked = []; this.line = line ? { before: [], insertAdjacentHTML: (pos, html) => this.line.before.push([pos, html]) } : null; }
  querySelector(sel) {
    this.asked.push(sel);
    if (sel === ':scope>.ws-motion-stage') return this.html.length || this.line?.before.length ? { remove: () => { this.html.length = 0; if (this.line) this.line.before.length = 0; } } : null;
    if (sel === ':scope>.loading-line') return this.line;
    return null;
  }
  insertAdjacentHTML(pos, html) { this.html.push([pos, html]); }
}
const fakeRoot = els => ({ querySelectorAll: sel => { const list = sel.split(',').map(s => s.trim()); return els.filter(el => el.sels.some(one => list.includes(one))); } });

test('wjEnhanceWaitStates puts a character in front of the waiting states once, and leaves the words alone', () => {
  const ctx = jellyContext();
  const panel = new FakeEl('.loading-panel', '', { line: true }), bare = new FakeEl('.loading-panel', '좋은 콘텐츠를 불러오고 있어요.');
  const wr = new FakeEl('.wr-loading', '자료를 불러오고 있어요.'), hub = new FakeEl('.hub-loading', '회원 목록을 불러오고 있습니다.');
  const next = new FakeEl('.next-status[role="status"]', '현재 업무를 확인하고 있어요…'), note = new FakeEl('.next-status[role="status"]', '오늘 3건을 끝냈어요.');
  const crm = new FakeEl('.crm-empty[role="status"]', '고객 상세를 불러오고 있어요…'), boot = new FakeEl('#app.boot-shell .initial-loading', '워크스페이스를 열지 못했어요'), mask = new FakeEl('.synk-id-mask-note', '플랫폼의 SYNK ID 연결을 확인하고 있어요.');
  const root = fakeRoot([panel, bare, wr, hub, next, note, crm, boot, mask]);
  ctx.root = root;
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 8);
  assert.equal(panel.line.before.length, 1, 'the scanning Solio goes right above the loading line');
  assert.match(panel.line.before[0][1], /data-size="stage"[^>]*data-actor="solio" data-mood="scan"|data-actor="solio" data-mood="scan"/);
  assert.equal(panel.line.before[0][0], 'beforebegin');
  assert.match(bare.html[0][1], /data-actor="solio"/, 'a panel without a line gets Solio at its top');
  assert.match(wr.html[0][1], /data-actor="mongle" data-mood="curious"/);
  assert.match(hub.html[0][1], /data-size="inline"/);
  assert.match(next.html[0][1], /data-actor="solio" data-mood="scan"/);
  assert.equal(note.html.length, 0, 'a status line that is not waiting stays as it is');
  assert.match(crm.html[0][1], /data-size="inline"/);
  assert.match(boot.html[0][1], /data-actor="duo"[^>]*/);
  assert.match(mask.html[0][1], /data-actor="duo"/);
  for (const el of [panel, bare, wr, hub, next, crm, boot, mask]) assert.equal(el.dataset.wjMotion, '1');
  for (const el of [wr, hub, next, crm, boot, mask]) assert.equal(el.html[0][0], 'afterbegin', 'inserted in front, the words stay');
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 0, 'a second pass adds nothing');
  assert.equal(wr.html.length + hub.html.length + panel.line.before.length, 3, 'no duplicates');
  // Fable F3: 오래 사는 상태 줄이 오류 글로 바뀌면 무대를 걷고, 다시 기다림 글이 되면 재승격된다
  hub.textContent = '회원 목록을 불러오지 못했어요.';
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 0);
  assert.equal(hub.html.length, 0, 'error wording strips the scanning Solio');
  assert.equal(hub.dataset.wjMotion, undefined);
  hub.textContent = '회원 목록을 불러오는 중입니다.';
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 1, 're-entering loading adds Solio back');
  // 지켜보기는 한 프레임에 한 번 모아서 맞춘다
  assert.match(jelly, /if\(wjWaitRaf\|\|typeof requestAnimationFrame!=='function'\)return;/);
  assert.match(jelly, /new MutationObserver\(wjOnMutate\)\.observe\(document\.body,\{childList:true,subtree:true\}\)/);
  assert.match(jelly, /wjViewEnter\(shell\);wjEnhanceWaitStates\(shell\);wjTopProgress\(\);/, 'the shell paints the characters in the same frame');
});

test('wjEnhanceAuth adds a quiet Solio to the sign-in card that closes its eyes for the password and opens them again', () => {
  const ctx = jellyContext();
  const handlers = {}, solio = { dataset: {} };
  let inserted = '', submitDisabled = false;
  const head = { insertAdjacentHTML: (pos, html) => { assert.equal(pos, 'afterbegin'); inserted = html; } };
  const card = {
    contains: node => Boolean(node?.inCard),
    addEventListener: (type, fn) => { handlers[type] = fn; },
    querySelector: sel => sel === '.auth-card-head' ? head : sel === '.ws-auth-solio' ? (inserted ? solio : null) : sel === 'button[type="submit"]:disabled' ? (submitDisabled ? {} : null) : null,
  };
  ctx.root = { querySelectorAll: sel => (sel === '.auth-layout .auth-form-card' ? [card] : []) };
  assert.equal(vm.runInContext('wjEnhanceAuth(root)', ctx), 1);
  assert.match(inserted, /^<span class="ws-auth-solio" data-pose="idle" aria-hidden="true"><span class="ws-motion-stage" data-actor="solio"/);
  assert.doesNotMatch(inserted, /\sstyle=/);
  const email = { tagName: 'INPUT', type: 'text', inCard: true }, password = { tagName: 'INPUT', type: 'password', inCard: true }, password2 = { tagName: 'INPUT', type: 'password', inCard: true };
  handlers.focusin({ target: email });
  assert.equal(solio.dataset.pose, 'look', 'Solio follows the email field');
  handlers.focusin({ target: password });
  assert.equal(solio.dataset.pose, 'shy', 'Solio looks away from the password');
  handlers.focusout({ target: password, relatedTarget: password2 });
  assert.equal(solio.dataset.pose, 'shy', 'moving to another password field keeps the eyes closed');
  handlers.focusout({ target: password2, relatedTarget: null });
  assert.equal(solio.dataset.pose, 'idle', 'leaving the fields opens the eyes again');
  handlers.submit({});
  assert.equal(solio.dataset.pose, 'scan', 'sending: Solio checks calmly');
  submitDisabled = true;
  handlers.focusin({ target: password });
  assert.equal(solio.dataset.pose, 'scan', 'while the button is locked Solio keeps checking');
  submitDisabled = false;
  handlers.focusin({ target: password });
  assert.equal(solio.dataset.pose, 'shy');
  assert.equal(vm.runInContext('wjEnhanceAuth(root)', ctx), 0, 'one Solio per card');
});

test('the top progress bar and view entrance stay inside the workspace, and the dock and toast skins left the jelly layer', () => {
  // 12-13 클라이언트: 유리 독은 걷었고 사이드바와 알림은 workspace-client.css가 그린다
  assert.doesNotMatch(plain, /\.ws-side-scroll|\.ws-side-down|#toast\b/, 'no dock or toast skin here');
  assert.match(plain, /\.synk-workspace \.wj-top-bar\{position:fixed;top:0;left:0;right:0;z-index:85;height:2\.5px;[^}]*pointer-events:none;/);
  assert.doesNotMatch(plain, /@keyframes ws-/, 'the character keyframes live in style.css');
  assert.match(jelly, /bar\.className='wj-top-bar ws-top-progress'/);
  assert.doesNotMatch(jelly, /window\.fetch\s*=|globalThis\.fetch\s*=/, 'the bar only watches the DOM');
  // 같은 화면을 다시 그리면 본문이 깜빡이지 않는다
  const ctx = jellyContext();
  let toggled = 0;
  const main = { classList: { remove() {}, add: () => { toggled++; } }, addEventListener() {}, offsetWidth: 1 };
  ctx.shell = { dataset: { view: 'home', homeSection: 'office' }, querySelector: sel => (sel === '.workspace-main' ? main : null) };
  vm.runInContext('wjViewEnter(shell)', ctx);
  vm.runInContext('wjViewEnter(shell)', ctx);
  assert.equal(toggled, 0, 'the first paint and a repaint of the same screen do not animate');
  ctx.shell.dataset.view = 'messenger';
  vm.runInContext('wjViewEnter(shell)', ctx);
  assert.equal(toggled, 1, 'moving to another screen enters once');
  // 열린 창을 갈아 끼울 때는 등장 움직임을 다시 쓰지 않는다
  const dialogs = read('./public/dialogs.css');
  assert.match(dialogs, /\.modal-backdrop\[data-wj-swap\],\s*\.modal-backdrop\[data-wj-swap\] \.modal \{\s*animation: none;/);
  assert.match(dialogs, /\.modal \{\s*animation: ws-modal-in 220ms cubic-bezier\(\.22, 1, \.36, 1\) both;/);
  assert.match(dialogs, /\.modal\.drawer \{\s*animation: ws-drawer-in 240ms/);
});

test('carbon A1-A3: error/retry wording never triggers wait motion, cancelled top-bar rAF cannot stick on, and calm shadow stays phase-locked', () => {
  const ctx = jellyContext();
  for (const ok of ['전체 계기판 데이터를 불러오고 있습니다.', '회원 목록을 불러오는 중입니다.', '현재 업무를 확인하고 있어요…', '문의 접수 모듈을 준비하고 있어요.', '준비 중이에요.']) {
    assert.equal(vm.runInContext(`wjIsWaitText(${JSON.stringify(ok)})`, ctx), true, 'loading: ' + ok);
  }
  for (const no of ['워크스페이스를 불러오지 못했어요.', '다시 불러와 주세요.', '불러오기 실패', '내용을 확인하고 다시 시도해 주세요.', '오류가 생겨 확인하고 다시 눌러 주세요.']) {
    assert.equal(vm.runInContext(`wjIsWaitText(${JSON.stringify(no)})`, ctx), false, 'error/retry: ' + no);
  }
  // A2: busy=true 후 같은 프레임에서 busy=false가 되면 예약 rAF를 취소해 진행 띠가 켜진 채 남지 않는다
  let nextId = 0, busyNow = true;
  const queued = new Map();
  let barEl = null;
  const shell = {
    querySelector: sel => (sel === ':scope>.wj-top-bar' ? barEl : null),
    prepend: el => { barEl = el; el.isConnected = true; },
  };
  const doc = {
    addEventListener() {},
    querySelector: sel => (sel === '.app-shell.synk-workspace' ? shell : null),
    querySelectorAll: sel => (sel.includes('.loading-panel') && busyNow ? [{ offsetParent: {} }] : []),
    createElement: () => ({ className: '', dataset: {}, isConnected: false, setAttribute() {} }),
  };
  const barCtx = vm.createContext({
    window: { addEventListener() {} },
    document: doc,
    requestAnimationFrame: fn => { const id = ++nextId; queued.set(id, fn); return id; },
    cancelAnimationFrame: id => { queued.delete(id); },
    matchMedia: () => ({ matches: false }),
    setTimeout, clearTimeout,
  });
  vm.runInContext(jelly, barCtx);
  vm.runInContext('wjTopProgress()', barCtx);
  assert.equal(queued.size, 1, 'busy=true queued one frame');
  busyNow = false;
  vm.runInContext('wjTopProgress()', barCtx);
  assert.equal(queued.size, 0, 'busy=false cancelled stale frame');
  assert.equal(barEl.dataset.on, '0', 'bar stays off');
  // A3: calm 기분에서 솔리오 본체와 바닥 그림자 주기가 함께 4.2s로 묶인다
  const style = read('./public/style.css').replace(/\r\n/g, '\n');
  assert.match(style, /\.ws-motion-stage\[data-mood="calm"\] \.ws-s-wrap,\s*\.ws-motion-stage\[data-mood="calm"\] \.ws-s-shadow \{ animation-duration: 4\.2s; \}/);
  // Fable F2: 모달 .loading-panel 안에서 솔리오와 .loading-line이 함께 가운데에 선다
  assert.match(style, /\.loading-panel \{[^}]*align-items: center;[^}]*\}/);
  assert.match(style, /\.loading-panel \.loading-line \{\s*margin: 0 auto;\s*\}/);
  // Fable F4: 이미 초점이 들어온 비밀번호 칸은 붙이자마자 shy가 되고, 검증 실패로 잠기지 않은 submit은 다음 프레임에 초점 자세로 돌아간다
  const pwPre = { tagName: 'INPUT', type: 'password', inCard: true };
  const f4Handlers = {}, f4Solio = { dataset: {} };
  let f4Ins = '';
  const f4Head = { insertAdjacentHTML: (_p, h) => { f4Ins = h; } };
  const f4Card = {
    ownerDocument: { activeElement: pwPre },
    contains: n => Boolean(n?.inCard),
    addEventListener: (t, fn) => { f4Handlers[t] = fn; },
    querySelector: s => s === '.auth-card-head' ? f4Head : s === '.ws-auth-solio' ? (f4Ins ? f4Solio : null) : null,
  };
  const f4Queued = [];
  const f4Ctx = vm.createContext({
    window: { addEventListener() {} },
    document: { addEventListener() {}, querySelectorAll: () => [] },
    requestAnimationFrame: fn => { f4Queued.push(fn); return f4Queued.length; },
    cancelAnimationFrame() {},
    matchMedia: () => ({ matches: false }),
    setTimeout, clearTimeout,
  });
  vm.runInContext(jelly, f4Ctx);
  f4Ctx.root = { querySelectorAll: s => (s === '.auth-layout .auth-form-card' ? [f4Card] : []) };
  assert.equal(vm.runInContext('wjEnhanceAuth(root)', f4Ctx), 1);
  assert.equal(f4Solio.dataset.pose, 'shy', 'already-focused password gets shy immediately');
  f4Handlers.submit({});
  assert.equal(f4Solio.dataset.pose, 'scan');
  assert.equal(f4Queued.length, 1);
  f4Queued.shift()();
  assert.equal(f4Solio.dataset.pose, 'shy', 'un-disabled submit returns to focused pose');
});

// 12-08 Release 137 후보: 빈 화면 · 검색 0건 · 오류 화면까지 몽글 · 솔리오, 처리 중 단추, 작은 축하, 연결 안내, 페이블 FA1 · FA4 후속
test('FA1: a parent state box only looks at its own direct stage, so it never strips or skips a nested child stage', () => {
  const ctx = jellyContext();
  // 부모(빈 카드)와 그 안 자식(기다림 줄)이 각각 규칙에 맞는다. 자식에는 이미 무대가 있다
  const child = new FakeEl('.crm-empty[role="status"]', '고객 상세를 불러오고 있어요…');
  const parent = new FakeEl('[data-ws-state="empty"]', '목록에서 고객을 골라 주세요 고객 상세를 불러오고 있어요…');
  ctx.root = fakeRoot([parent, child]);
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 2, 'both get their own stage');
  assert.ok(parent.asked.includes(':scope>.ws-motion-stage') && !parent.asked.includes('.ws-motion-stage'), 'the parent asks only for its direct stage');
  assert.match(parent.html[0][1], /data-actor="mongle"/);
  assert.match(child.html[0][1], /data-actor="solio" data-mood="scan"/);
  // 다시 맞춰도 부모는 자식 무대를 지우지 않고, 자식 글이 오류로 바뀌어 자식 무대를 걷어도 부모 무대는 그대로다
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 0);
  assert.equal(parent.html.length, 1);
  assert.equal(child.html.length, 1, 'the parent never removed the child stage');
  child.textContent = '고객 상세를 불러오지 못했어요';
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 0);
  assert.equal(child.html.length, 0, 'the child drops its own waiting stage');
  assert.equal(parent.html.length, 1, 'the parent keeps its stage');
  // :scope를 못 쓰는 환경에서는 직계 자식만 본다(손자 무대는 보지 않는다)
  const grandchild = { classList: { contains: name => name === 'ws-motion-stage' } };
  const kid = { classList: { contains: () => false }, children: [grandchild] };
  const own = { classList: { contains: name => name === 'ws-motion-stage' } };
  ctx.noScope = { querySelector: () => { throw new SyntaxError(':scope'); }, children: [kid] };
  assert.equal(vm.runInContext('wjDirectStage(noScope)', ctx), null, 'a grandchild stage is not mine');
  ctx.noScope.children.push(own);
  assert.equal(vm.runInContext('wjDirectStage(noScope)===noScope.children[1]', ctx), true, 'a direct child stage is found');
  assert.match(jelly, /const existing=wjDirectStage\(el\)/);
  assert.doesNotMatch(jelly, /el\.querySelector\?\.\('\.ws-motion-stage'\)/, 'no descendant-wide stage lookup');
});

test('empty, done, search-0 and error states get Mongle or the duo, the first matching rule wins, and a state change swaps only the direct stage', () => {
  const ctx = jellyContext();
  for (const words of ['워크스페이스 전체에서 찾고 있어요…', '기록을 조회하고 있어요', '조회 중이에요']) assert.equal(vm.runInContext(`wjIsWaitText(${JSON.stringify(words)})`, ctx), true, words);
  const find = new FakeEl('.wscmd-empty[role="status"]', '워크스페이스 전체에서 찾고 있어요…');
  const oa = new FakeEl('.oa-loading[role="status"]', '운영 승인함을 불러오는 중이에요.');
  const clear = new FakeEl('[data-ws-state="clear"]', '지금 결정할 항목이 없어요.');
  const empty = new FakeEl('[data-ws-state="empty"]', '조건에 맞는 고객이 없어요');
  const zero = new FakeEl(['.wscmd-empty[data-ws-state="empty"]', '[data-ws-state="empty"]'], '일치하는 고객, 프로젝트, 문의, 동료 기록이 없어요.');
  const hubEmpty = new FakeEl('.hub-empty', '아직 없어요.');
  const crmError = new FakeEl(['.crm-empty[data-ws-state="error"]', '[data-ws-state="error"]'], '고객 목록을 불러오지 못했어요');
  const panel = new FakeEl('.error-panel', '열지 못했어요');
  const lineError = new FakeEl(['.wscmd-empty[data-ws-state="error"]', '[data-ws-state="error"]'], '검색하지 못했어요.');
  const hubAlert = new FakeEl('.hub-alert.is-error', '저장하지 못했어요.');
  const all = [find, oa, clear, empty, zero, hubEmpty, crmError, panel, lineError, hubAlert];
  ctx.root = fakeRoot(all);
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), all.length);
  for (const el of all) assert.equal(el.html.length, 1, 'one stage each: ' + el.sel);
  assert.match(find.html[0][1], /data-size="inline" data-actor="solio" data-mood="scan"/);
  assert.match(oa.html[0][1], /data-size="inline" data-actor="solio" data-mood="scan"/);
  assert.match(clear.html[0][1], /data-size="stage" data-actor="duo" data-mood="happy"/);
  assert.match(empty.html[0][1], /data-size="stage" data-actor="mongle" data-mood="curious"/);
  assert.match(zero.html[0][1], /data-size="compact" data-actor="mongle"/, 'the search modal keeps Mongle small');
  assert.match(hubEmpty.html[0][1], /data-size="stage" data-actor="mongle"/);
  assert.match(crmError.html[0][1], /data-size="stage" data-actor="mongle" data-mood="curious"/);
  assert.match(panel.html[0][1], /data-size="stage" data-actor="mongle"/);
  assert.match(lineError.html[0][1], /data-size="inline" data-actor="mongle" data-mood="curious"/);
  assert.match(hubAlert.html[0][1], /data-size="inline" data-actor="mongle"/);
  assert.equal(zero.dataset.wjRule, 'find-empty');
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 0, 'a second pass adds nothing, so the observer cannot loop');
  // 같은 상태 줄이 기다림에서 결과 0건으로 바뀌면 직계 무대만 갈아 끼운다
  find.sels = ['.wscmd-empty[data-ws-state="empty"]', '[data-ws-state="empty"]'];
  find.textContent = '일치하는 고객, 프로젝트, 문의, 동료 기록이 없어요.';
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 1);
  assert.equal(find.html.length, 1, 'the old Solio was replaced, not stacked');
  assert.match(find.html[0][1], /data-size="compact" data-actor="mongle"/);
  assert.equal(find.dataset.wjRule, 'find-empty');
  // 화면 코드: 상태 표시
  const crm = read('./public/crm-hub.js'), cmd = read('./public/workspace-command.js'), ops = read('./public/ops-approvals.js');
  for (const words of ['<p class="crm-empty" role="status">고객 목록을 불러오고 있어요.</p>', '<p class="crm-empty" role="status">방치 및 마감 임박 건을 확인하고 있어요.</p>', '<p class="crm-empty" role="status">문의 접수 모듈을 준비하고 있어요.</p>',
    '<div class="crm-empty" data-ws-state="error"><strong>고객 목록을 불러오지 못했어요</strong>', '<div class="crm-empty" role="alert" data-ws-state="error"><strong>고객 정보를 불러오지 못했어요</strong>', '<div class="crm-empty" data-ws-state="error"><strong>리마인더를 불러오지 못했어요</strong>',
    '<div class="crm-empty" data-ws-state="empty"><strong>조건에 맞는 고객이 없어요</strong>', '<div class="crm-empty" data-ws-state="empty"><strong>목록에서 고객을 골라 주세요</strong>', '<p class="crm-empty" data-ws-state="empty">아직 연결된 활동 기록이 없어요.</p>',
    '<div class="crm-empty" data-ws-state="clear"><strong>지금 챙겨야 할 방치 건이나 마감 임박 건이 없어요</strong>']) assert.ok(crm.includes(words), words);
  assert.ok(cmd.includes('<p class="wscmd-empty" role="alert" data-ws-state="error">${escape(wscmdState.error)}</p>'));
  assert.ok(cmd.includes('<p class="wscmd-empty" data-ws-state="empty">일치하는 고객, 프로젝트, 문의, 동료 기록이 없어요.</p>'));
  assert.ok(cmd.includes('<p class="wscmd-empty" role="status">워크스페이스 전체에서 찾고 있어요…</p>'));
  assert.ok(ops.includes('<p class="oa-loading" role="status">운영 승인함을 불러오는 중이에요.</p>'));
  assert.ok(ops.includes('<div class="oa-empty" data-ws-state="clear"><b>지금 결정할 항목이 없어요.</b>'));
  assert.ok(ops.includes('<div class="oa-empty" data-ws-state="empty"><b>아직 끝난 항목이 없어요.</b>'));
  assert.ok(ops.includes('<div class="oa-empty" data-ws-state="empty"><b>이 종류에는 보여 드릴 항목이 없어요.</b>'));
  assert.ok(ops.includes('<div class="oa-empty is-first" data-ws-state="empty"><b>아직 PC에서 올라온 승인 목록이 없어요.</b>'));
  assert.match(jelly, /const WJ_BUSY='[^']*\.oa-loading\[role="status"\]/);
  // 작은 무대 크기(색 없음)
  const style = read('./public/style.css').replace(/\r\n/g, '\n');
  assert.match(style, /\.ws-motion-stage\[data-size="compact"\] \{ width: 48px;/);
  assert.match(style, /\.ws-motion-stage\[data-size="compact"\]\[data-actor="duo"\] \{ width: 92px; \}/);
});

// 가짜 문서: 몸에 붙는 요소만 다룬다(연결 안내 · 작은 축하)
const bodyDoc = ({ shell = true } = {}) => {
  const kids = [];
  class El {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.id = ''; this.className = ''; this.innerHTML = ''; this.dataset = {}; this.attrs = {}; this.children = []; this.props = {}; this.offsetWidth = 1;
      this.style = { setProperty: (k, v) => { this.props[k] = v; } };
      this.classList = { contains: c => this.className.split(/\s+/).includes(c), add: c => { if (!this.classList.contains(c)) this.className = (this.className + ' ' + c).trim(); }, remove: c => { this.className = this.className.split(/\s+/).filter(x => x && x !== c).join(' '); } };
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    appendChild(node) { this.children.push(node); return node; }
    remove() { const at = kids.indexOf(this); if (at >= 0) kids.splice(at, 1); }
  }
  const shellEl = shell ? new El('div') : null;
  const doc = {
    body: { appendChild: node => { kids.push(node); return node; } },
    createElement: tag => new El(tag),
    getElementById: id => kids.find(node => node.id === id) || null,
    querySelector: sel => (sel === '.app-shell.synk-workspace' ? doc.shellEl : null),
    querySelectorAll: () => [],
    addEventListener() {},
    shellEl,
  };
  return { doc, kids };
};

test('wjSparkBurst pops six tiny coral, butter gold and ivory dots once and cleans up, and stays still when motion is reduced', () => {
  for (const reduced of [false, true]) {
    const { doc, kids } = bodyDoc();
    const timers = [];
    const ctx = vm.createContext({
      window: { addEventListener() {} }, document: doc,
      matchMedia: q => ({ matches: reduced && q.includes('reduced-motion') }),
      setTimeout: (fn, ms) => { timers.push([fn, ms]); return timers.length; }, clearTimeout() {},
      Intl, Date,
    });
    vm.runInContext(jelly, ctx);
    assert.equal(vm.runInContext('typeof window.wjSparkBurst', ctx), 'function', 'exposed for ops-approvals.js');
    ctx.anchor = { getBoundingClientRect: () => ({ left: 10, top: 20, width: 40, height: 20 }) };
    const made = vm.runInContext('wjSparkBurst(anchor)', ctx);
    if (reduced) { assert.equal(made, null); assert.equal(kids.length, 0, 'nothing pops when motion is reduced'); continue; }
    assert.equal(kids.length, 1);
    assert.equal(made.className, 'wj-spark-burst');
    assert.equal(made.attrs['aria-hidden'], 'true');
    assert.equal(made.props.left, '30px');
    assert.equal(made.props.top, '30px');
    assert.equal(made.children.length, 6);
    assert.deepEqual([...new Set(made.children.map(dot => dot.dataset.tone))].sort(), ['coral', 'gold', 'ivory']);
    for (const dot of made.children) {
      const d = Math.hypot(parseFloat(dot.props['--wj-sx']), parseFloat(dot.props['--wj-sy']));
      assert.ok(d >= 17.9 && d <= 34.1, 'reach 18 to 34px: ' + d);
    }
    const clean = timers.find(([, ms]) => ms === 600);
    assert.ok(clean); clean[0]();
    assert.equal(kids.length, 0, 'removed after 600ms');
    ctx.flat = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) };
    assert.equal(vm.runInContext('wjSparkBurst(flat)', ctx), null, 'a hidden anchor is skipped');
    assert.equal(vm.runInContext('wjSparkBurst(null)', ctx), null);
  }
  assert.match(plain, /\.wj-spark-burst\{position:fixed;z-index:90;[^}]*pointer-events:none\}/);
  assert.ok(plain.includes('.wj-spark-burst i{') && plain.includes('background:#F0806A') && plain.includes('.wj-spark-burst i[data-tone="gold"]{background:#FED027') && plain.includes('.wj-spark-burst i[data-tone="ivory"]{background:#FFF6E5'));
  const style = read('./public/style.css').replace(/\r\n/g, '\n');
  for (const name of ['ws-spark-pop', 'ws-btn-pulse', 'ws-decided-in', 'ws-net-in', 'ws-net-nudge']) assert.match(style, new RegExp(`@keyframes ${name} \\{`), name);
  // 운영 승인 결정이 받아들여진 순간 한 번. 12-13 사무실은 일을 끝내도 터뜨리지 않고 조용히 다음 일로 넘어간다
  assert.doesNotMatch(read('./public/marin-home.js'), /wjSparkBurst/);
  const ops = read('./public/ops-approvals.js');
  assert.match(ops, /opsApprovals\.busy='';opsApprovals\.busyKey='';opsApprovalsPaint\(\);[\s\S]*?void opsApprovalsLoad\(\{quiet:true\}\);\s*if\(celebrate\)oaCelebrate\(item\.id\);/);
  assert.match(ops, /decidedEl\.classList\?\.add\('oa-decided-fresh'\);\s*if\(typeof window!=='undefined'&&typeof window\.wjSparkBurst==='function'\)window\.wjSparkBurst\(decidedEl\);/);
  assert.match(plain, /\.synk-workspace \.oa-decided\.oa-decided-fresh\{animation:ws-decided-in/);
});

test('busy buttons: the pressed button that stays locked gets a breathing dot, and the dot goes when it unlocks', () => {
  const frames = [];
  const ctx = vm.createContext({
    window: { addEventListener() {} }, document: { addEventListener() {}, querySelectorAll: () => [] },
    requestAnimationFrame: fn => { frames.push(fn); return frames.length; }, cancelAnimationFrame() {},
    matchMedia: () => ({ matches: false }), setTimeout: () => 0, clearTimeout() {}, Intl, Date,
  });
  vm.runInContext(jelly, ctx);
  const btn = { disabled: false, isConnected: true, dataset: {}, matches: () => true };
  ctx.event = { target: { closest: sel => (sel.includes('.btn') && sel.includes('.oa-choice') ? btn : null) } };
  vm.runInContext('wjOnCapture(event)', ctx);
  btn.disabled = true; // 클릭 처리 코드가 단추를 잠근다
  frames.shift()();
  assert.equal(btn.dataset.wjBusy, '1', 'still locked on the next frame');
  btn.disabled = false;
  vm.runInContext('wjBusySync()', ctx);
  assert.equal(btn.dataset.wjBusy, undefined, 'unlocked: the dot goes');
  // 연결이 끊긴 단추도 놓는다
  vm.runInContext('wjOnCapture(event)', ctx); btn.disabled = true; frames.shift()();
  btn.isConnected = false; vm.runInContext('wjBusySync()', ctx);
  assert.equal(btn.dataset.wjBusy, undefined);
  assert.equal(vm.runInContext('wjBusyBtns.size', ctx), 0);
  assert.ok(plain.includes('.synk-workspace :is(.btn,.wj-act,.oa-choice,.crm-assist-btn,.ws-btn):is([aria-busy="true"],[data-wj-busy="1"])::after{content:"";display:inline-block;flex:none;align-self:center;width:6px;height:6px;margin-left:8px;border-radius:50%;background:currentColor;'));
  assert.match(plain, /@media \(prefers-reduced-motion:reduce\)\{[\s\S]*:is\(\[aria-busy="true"\],\[data-wj-busy="1"\]\)::after,[^{]*\{animation:none!important\}/);
  // 운영 승인함: 누른 단추와 그 카드에 aria-busy
  const ops = read('./public/ops-approvals.js');
  for (const key of ['approve:${item.id}', 'reject:${item.id}', 'choose:${item.id}:${choice.index}', 'feedback-send:${item.id}', 'cancel:${item.id}', 'cancel-orphan:${entry.decisionId}']) assert.ok(ops.includes('${oaBusy(`' + key + '`)}'), key);
  assert.ok(ops.includes(`\${opsApprovals.busy===item.id?' aria-busy="true"':''}>`), 'the card is busy too');
});

test('carbon A1-A2: elements that lose their state class/attr drop the stage, and permanently disabled buttons stop pulsing after TTL or inside pagination', () => {
  // A1: 상태 클래스(.admin-status-box.is-error)가 빠져 일반 안내가 되면 직계 무대를 걷는다
  const ctx = jellyContext();
  const box = new FakeEl('.admin-status-box.is-error', '오류가 났어요.');
  const root = {
    querySelectorAll: sel => {
      if (sel === '[data-wj-motion]') return box.dataset.wjMotion ? [box] : [];
      return sel.split(',').map(s => s.trim()).includes(box.sel) ? [box] : [];
    },
  };
  ctx.root = root;
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 1);
  assert.equal(box.dataset.wjMotion, '1');
  assert.equal(box.html.length, 1);
  box.sel = '.admin-status-box'; // is-error 클래스가 빠져 일반 성공 안내가 됨
  box.textContent = '정상 저장되었어요.';
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 0);
  assert.equal(box.html.length, 0, 'stale stage is removed when no wait/error/empty rule matches');
  assert.equal(box.dataset.wjMotion, undefined);

  // A2: 페이지 이동 단추는 무시하고, 빈 입력 잠금처럼 계속 잠긴 단추는 WJ_BUSY_MAX 뒤 점을 뗀다
  let clock = 1000;
  const frames = [], timers = [];
  const FakeDate = { now: () => clock };
  const bCtx = vm.createContext({
    window: { addEventListener() {} }, document: { addEventListener() {}, querySelectorAll: () => [] },
    requestAnimationFrame: fn => { frames.push(fn); return frames.length; }, cancelAnimationFrame() {},
    matchMedia: () => ({ matches: false }), setTimeout: (fn, ms) => { timers.push([fn, ms]); return timers.length; }, clearTimeout() {}, Intl, Date: FakeDate,
  });
  vm.runInContext(jelly, bCtx);
  const pageBtn = { disabled: false, isConnected: true, dataset: {}, hasAttribute: a => a === 'data-page', matches: () => true };
  bCtx.event = { target: { closest: sel => (sel.includes('.btn') ? pageBtn : null) } };
  vm.runInContext('wjOnCapture(event)', bCtx);
  assert.equal(vm.runInContext('wjBusyBtns.size', bCtx), 0, 'pagination buttons are skipped');

  const formBtn = { disabled: false, isConnected: true, dataset: {}, hasAttribute: () => false, closest: () => null, matches: () => true };
  bCtx.event = { target: { closest: sel => (sel.includes('.btn') ? formBtn : null) } };
  vm.runInContext('wjOnCapture(event)', bCtx);
  formBtn.disabled = true;
  frames.shift()();
  assert.equal(formBtn.dataset.wjBusy, '1');
  const maxTimer = timers.find(([, ms]) => ms >= 10000);
  assert.ok(maxTimer, 'TTL cleanup timer scheduled');
  clock += 10500;
  maxTimer[0]();
  assert.equal(formBtn.dataset.wjBusy, undefined, 'still-disabled button stops pulsing after WJ_BUSY_MAX');
  assert.equal(vm.runInContext('wjBusyBtns.size', bCtx), 0);
});

test('the CRM AI assist button marks itself aria-busy while it runs and clears it after (F5, kept when the old net banner tests were removed)', () => {
  // 카본 L2: 옛 연결 띠 시험과 함께 지워졌던 회귀 검사를 되살린다
  const crmSrc = read('./public/crm-hub.js');
  assert.match(crmSrc, /assistBusyKey:\s*''/);
  assert.match(crmSrc, /aria-busy="true"/);
  assert.match(crmSrc, /removeAttribute\?\.\('aria-busy'\)/);
});

test('5-pillars screens (quick decisions, origin board, ops cockpit) get Mongle/Solio states, clean transitions, and busy button pulses', () => {
  const ctx = jellyContext();
  const qdLoad = new FakeEl('.qd-line.is-loading', '오늘 1분 결재판');
  const qdDone = new FakeEl('.qd-line.is-done', '오늘 결재할 안건을 모두 마쳤어요.');
  const qdErr = new FakeEl('.qd-line.is-error', '일부 출처를 읽지 못했어요.');
  const qdInlineErr = new FakeEl('.qd-inline-error', '불러오지 못했어요.');
  const qdBusyEmpty = new FakeEl(['.qd-empty[aria-busy="true"]', '.qd-empty'], '다음 안건을 불러오고 있어요.');
  const obBusy = new FakeEl(['.ob-empty[aria-busy="true"]', '.ob-empty'], '현황판을 불러오고 있어요.');
  const obErr = new FakeEl(['.ob-empty.is-error', '.ob-empty'], '현황판을 불러오지 못했어요.');
  const obEmpty = new FakeEl('.ob-empty', '아직 보낸 지시가 없어요.');
  const obInlineErr = new FakeEl('.ob-inline-error', '지시를 보내지 못했어요.');
  const ocBusy = new FakeEl(['.oc-empty[aria-busy="true"]', '.oc-empty'], '조종석 상태를 불러오고 있어요.');
  const ocErr = new FakeEl(['.oc-empty.is-error', '.oc-empty'], '조종석 상태를 불러오지 못했어요.');
  const ocHistEmpty = new FakeEl('.oc-history-empty', '아직 보낸 원격 명령이 없어요.');
  const ocInlineErr = new FakeEl('.oc-inline-error', '원격 명령을 보내지 못했어요.');
  const all = [qdLoad, qdDone, qdErr, qdInlineErr, qdBusyEmpty, obBusy, obErr, obEmpty, obInlineErr, ocBusy, ocErr, ocHistEmpty, ocInlineErr];
  ctx.root = fakeRoot(all);

  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), all.length);
  for (const el of all) assert.equal(el.html.length, 1, 'exactly one stage: ' + el.sel);
  assert.match(qdLoad.html[0][1], /data-size="inline" data-actor="solio" data-mood="scan"/);
  assert.match(qdDone.html[0][1], /data-size="inline" data-actor="duo" data-mood="happy"/);
  assert.match(qdErr.html[0][1], /data-size="inline" data-actor="mongle" data-mood="curious"/);
  assert.match(qdInlineErr.html[0][1], /data-size="inline" data-actor="mongle" data-mood="curious"/);
  assert.match(qdBusyEmpty.html[0][1], /data-size="compact" data-actor="solio" data-mood="scan"/);
  assert.match(obBusy.html[0][1], /data-size="stage" data-actor="solio" data-mood="scan"/);
  assert.match(obErr.html[0][1], /data-size="stage" data-actor="mongle" data-mood="curious"/);
  assert.match(obEmpty.html[0][1], /data-size="stage" data-actor="mongle" data-mood="curious"/);
  assert.match(obInlineErr.html[0][1], /data-size="inline" data-actor="mongle" data-mood="curious"/);
  assert.match(ocBusy.html[0][1], /data-size="stage" data-actor="solio" data-mood="scan"/);
  assert.match(ocErr.html[0][1], /data-size="stage" data-actor="mongle" data-mood="curious"/);
  assert.match(ocHistEmpty.html[0][1], /data-size="inline" data-actor="mongle" data-mood="curious"/);
  assert.match(ocInlineErr.html[0][1], /data-size="inline" data-actor="mongle" data-mood="curious"/);
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 0, 'idempotent second pass');

  // 로딩에서 빈 상태/오류로 전환될 때 솔리오를 깔끔히 떼고 몽글로 갈아 끼운다
  qdBusyEmpty.sels = ['.qd-empty'];
  qdBusyEmpty.textContent = '이 출처에는 남은 안건이 없어요.';
  obBusy.sels = ['.ob-empty'];
  obBusy.textContent = '이 단계에 있는 장이 없어요.';
  ocBusy.sels = ['.oc-empty.is-error', '.oc-empty'];
  ocBusy.textContent = '불러오지 못했어요.';
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 3);
  assert.equal(qdBusyEmpty.html.length, 1);
  assert.match(qdBusyEmpty.html[0][1], /data-size="compact" data-actor="mongle" data-mood="curious"/);
  assert.equal(obBusy.html.length, 1);
  assert.match(obBusy.html[0][1], /data-size="stage" data-actor="mongle" data-mood="curious"/);
  assert.equal(ocBusy.html.length, 1);
  assert.match(ocBusy.html[0][1], /data-size="stage" data-actor="mongle" data-mood="curious"/);

  // 5대 화면 단추도 처리 중 숨 쉬는 점을 지원한다
  assert.match(jelly, /const WJ_BTN='[^']*\.qd-btn,\.ob-btn,\.oc-btn'/);
  assert.ok(plain.includes('.synk-workspace :is(.qd-btn,.ob-btn,.oc-btn):is([aria-busy="true"],[data-wj-busy="1"])::after{'));
  assert.match(plain, /@media \(prefers-reduced-motion:reduce\)\{[\s\S]*\.synk-workspace :is\(\.qd-btn,\.ob-btn,\.oc-btn\):is\(\[aria-busy="true"\],\[data-wj-busy="1"\]\)::after\{animation:none!important\}/);
  const style = read('./public/style.css').replace(/\r\n/g, '\n');
  assert.match(style, /\.ws-motion-stage\[data-size="inline"\]\[data-actor="duo"\] \{ width: 46px; \}/);
  assert.match(style, /\.qd-line\.is-done\[data-wj-motion\] > \.qd-done-mark \{\s*display: none;\s*\}/);
});

test('F2: at night the small inline Solio and duo get a thicker, brighter moonlight rim', () => {
  assert.ok(plain.includes('body:has(.synk-workspace) #overlay .ob-btn:is([aria-busy="true"],[data-wj-busy="1"])::after,.synk-workspace :is(.qd-btn,.ob-btn,.oc-btn):is([aria-busy="true"],[data-wj-busy="1"])::after{'));
  assert.ok(plain.includes('html[data-lobby-theme="night"] .synk-workspace .ws-motion-stage[data-size="inline"] .ws-s-rim-ring,html[data-lobby-theme="night"] body:has(.synk-workspace) #overlay .ws-motion-stage[data-size="inline"] .ws-s-rim-ring{stroke:rgba(255,246,229,.52);stroke-width:2.6;filter:drop-shadow(0 0 3.5px rgba(255,246,229,.3))}'));
  assert.ok(plain.includes('html[data-lobby-theme="night"] .synk-workspace .ws-motion-stage[data-size="inline"][data-actor="duo"] .ws-s-rim-ring,html[data-lobby-theme="night"] body:has(.synk-workspace) #overlay .ws-motion-stage[data-size="inline"][data-actor="duo"] .ws-s-rim-ring{stroke-width:4}'));
  // 큰 무대의 기본 달빛 테 규칙보다 뒤에 와야 이긴다
  assert.ok(plain.indexOf('.ws-motion-stage[data-size="inline"] .ws-s-rim-ring{stroke:rgba(255,246,229,.52)') > plain.indexOf('#overlay .ws-s-rim-ring{stroke:rgba(255,246,229,.22)'));
});

// F1: 결재판, 현황판, 조종석 스크립트를 가짜 문서 위에서 돌려 처리 중인 단추 하나에만 aria-busy가 붙는지 본다.
const busyEscape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
function busyClient(file, expose, { holdGets = false } = {}) {
  const pending = [];
  const listeners = new Map();
  let lastModal = '';
  const ctx = {
    document: {
      activeElement: null, hidden: false, body: {},
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
      querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
    },
    state: { tab: 'home', user: { id: 'u1', role: 'admin' } }, isAdmin: () => true, isDemoMode: () => false, escape: busyEscape,
    api: (path, body) => (body === undefined && !holdGets ? Promise.resolve({}) : new Promise((resolve, reject) => pending.push({ path, body, resolve, reject }))),
    notify() {}, refreshWorkspaceSummary: async () => {}, modal(title, sub, body) { lastModal = String(body || ''); }, closeModal() {},
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, location: { href: '' }, window: { scrollTo() {} },
    workspaceInbox: { open: false }, queueMicrotask, setTimeout, clearTimeout, setInterval, clearInterval, Intl, Date, JSON, Math, Number, String, Array, Object, Map, Set, Promise, console,
  };
  vm.createContext(ctx);
  vm.runInContext(`${read('./public/' + file)}\n;globalThis.__t=${expose};`, ctx, { filename: file });
  ctx.__pending = pending;
  ctx.__listeners = listeners;
  ctx.__lastModal = () => lastModal;
  return ctx;
}
const busyButtons = html => [...html.matchAll(/<button\b[^>]*>/g)].map(m => m[0]).filter(tag => tag.includes('aria-busy="true"'));
const settle = () => new Promise(done => setImmediate(done));

test('F1: the 1-minute decision board marks only the pressed button busy, and clears it when done', async () => {
  const ctx = busyClient('quick-decisions.js', '{state:qdState,inner:()=>qdInner(),decide:qdDecide,current:()=>qdCurrent()}');
  const t = ctx.__t;
  const item = (id, over = {}) => ({ key: `ops-approvals:${id}`, source: 'ops-approvals', kind: 'auto-patch', id, title: `카드 ${id}`, okLabel: '승인', noLabel: '반려',
    decide: { method: 'POST', url: '/api/ops-approvals/decide', ok: { id, decision: 'approve' }, no: { id, decision: 'reject' } }, ...over });
  const multi = item('m1', { multiChoice: true, choices: [{ index: 1, name: 'A', body: { id: 'm1', decision: 'choose', choiceIndex: 1 } }, { index: 2, name: 'B', body: { id: 'm1', decision: 'choose', choiceIndex: 2 } }] });
  const preview = item('p1', { kind: 'preview-approval' });
  const load = rows => Object.assign(t.state, { identity: 'u1:admin', data: { totalRemaining: rows.length, hasMore: false, bySource: {}, items: rows }, loading: false, loadedAt: Date.now(), collapsed: false, index: 0, busy: false, busyKey: '' });

  load([item('a1'), item('a2')]);
  assert.deepEqual(busyButtons(t.inner()), [], 'nothing busy at rest');
  for (const [key, match] of [['ops-approvals:a1:approve', 'data-qd-action="approve"'], ['ops-approvals:a1:reject', 'data-qd-action="reject"']]) {
    Object.assign(t.state, { busy: true, busyKey: key, index: 0 });
    const busy = busyButtons(t.inner());
    assert.equal(busy.length, 1, key);
    assert.ok(busy[0].includes(match), key);
  }
  // 다른 카드로 전환(필터 전환 등)하면 첫 카드의 처리 중 점이 두 번째 카드에 번지지 않는다
  Object.assign(t.state, { busy: true, busyKey: 'ops-approvals:a1:approve', index: 1 });
  assert.deepEqual(busyButtons(t.inner()), [], 'switching to another card never leaks aria-busy from card a1');
  load([multi]);
  Object.assign(t.state, { busy: true, busyKey: 'ops-approvals:m1:choice:1' });
  let busy = busyButtons(t.inner());
  assert.equal(busy.length, 1);
  assert.ok(busy[0].includes('data-qd-choice="1"'));
  load([preview]);
  Object.assign(t.state, { feedbackOpen: 'ops-approvals:p1', busy: true, busyKey: 'ops-approvals:p1:feedback-send' });
  busy = busyButtons(t.inner());
  assert.equal(busy.length, 1);
  assert.ok(busy[0].includes('data-qd-action="feedback-send"'));
  Object.assign(t.state, { busy: false, busyKey: 'ops-approvals:p1:feedback-send' });
  assert.deepEqual(busyButtons(t.inner()), [], 'busy off means no dot even with a stale key');

  // 실제 결정 흐름: 누른 단추의 열쇠가 서고, 끝나면 비워진다.
  const flows = [
    [[item('f1')], current => t.decide(current, 'approve'), 'data-qd-action="approve"'],
    [[item('f2')], current => t.decide(current, 'reject'), 'data-qd-action="reject"'],
    [[multi], current => t.decide(current, 'choose', { choiceIndex: 2 }), 'data-qd-choice="2"'],
  ];
  for (const [rows, run, match] of flows) {
    load(JSON.parse(JSON.stringify(rows)));
    Object.assign(t.state, { feedbackOpen: '', feedbackText: '' });
    const done = run(t.current());
    busy = busyButtons(t.inner());
    assert.equal(busy.length, 1, match);
    assert.ok(busy[0].includes(match), match);
    ctx.__pending.shift().resolve({ ok: true });
    await done;
    await settle();
    assert.equal(t.state.busy, false);
    assert.equal(t.state.busyKey, '');
    assert.deepEqual(busyButtons(t.inner()), []);
  }
  load([preview]);
  Object.assign(t.state, { feedbackOpen: 'ops-approvals:p1', feedbackText: '더 짧게' });
  const sent = t.decide(t.current(), 'reject', { feedback: '더 짧게' });
  assert.equal(t.state.busyKey, 'ops-approvals:p1:feedback-send');
  busy = busyButtons(t.inner());
  assert.equal(busy.length, 1);
  assert.ok(busy[0].includes('data-qd-action="feedback-send"'));
  ctx.__pending.shift().resolve({ ok: true });
  await sent;
  await settle();
  assert.equal(t.state.busyKey, '');
});

test('F1: the origin board marks only the pressed directive, decision or undo button busy, and the refresh and submit buttons while they run', async () => {
  const ctx = busyClient('origin-command.js', '{state:obState,body:()=>obBody(),page:()=>originBoardPage(),openModal:openOriginDirectiveModal,decide:obDecide,cards:()=>obCards(),paint:obPaint}');
  const t = ctx.__t;
  const data = {
    snapshot: { cards: [
      { id: 'C1', title: '첫 설계', status: '유호님께', designFingerprint: 'f1' },
      { id: 'C2', title: '둘째 설계', status: '유호님께', designFingerprint: 'f2' },
      { id: 'C3', title: '되돌릴 설계', status: '설계중', designFingerprint: 'f3' },
    ] },
    directives: [{ id: 'D1', title: '지시 하나', status: 'queued', createdAt: '2026-12-08T01:00:00Z' }, { id: 'D2', title: '지시 둘', status: 'queued', createdAt: '2026-12-08T00:00:00Z' }],
    cardActions: [{ cardId: 'C3', decision: 'hold' }],
  };
  Object.assign(t.state, { identity: 'u1:admin', data, loading: false, loadedAt: Date.now(), triedAt: Date.now(), busy: '' });
  const check = (lane, key, match) => {
    Object.assign(t.state, { lane, busy: key });
    const busy = busyButtons(t.body());
    assert.equal(busy.length, 1, key);
    assert.ok(busy[0].includes(match), `${key}: ${busy[0]}`);
  };
  check('mine', 'directive:D1', 'data-ob-id="D1"');
  check('review', 'card:C1:approve', 'data-ob-decision="approve" data-ob-card="C1"');
  check('review', 'card:C1:hold', 'data-ob-decision="hold" data-ob-card="C1"');
  t.state.reviseOpen = 'C1';
  check('review', 'card:C1:revise', 'data-ob-action="revise-send" data-ob-card="C1"');
  t.state.reviseOpen = '';
  check('design', 'cancel-card:C3', 'data-ob-action="cancel-card" data-ob-card="C3"');
  for (const lane of ['mine', 'review', 'design']) {
    Object.assign(t.state, { lane, busy: '' });
    assert.deepEqual(busyButtons(t.body()), [], lane + ' at rest');
  }

  // 실제 결정: 같은 장의 승인, 보류 가운데 누른 것만 점이 뜨고 끝나면 사라진다.
  Object.assign(t.state, { lane: 'review', busy: '' });
  const card = t.cards().find(row => row.id === 'C2');
  const done = t.decide(card, 'hold');
  assert.equal(t.state.busy, 'card:C2:hold');
  const busy = busyButtons(t.body());
  assert.equal(busy.length, 1);
  assert.ok(busy[0].includes('data-ob-decision="hold" data-ob-card="C2"'));
  ctx.__pending.shift().resolve({ ok: true });
  await done;
  await settle();
  t.state.data = data;
  assert.equal(t.state.busy, '');
  assert.deepEqual(busyButtons(t.body()), []);

  // 새로고침 단추: 자동·배경 로딩에는 aria-busy가 붙지 않고, 사용자가 새로고침을 눌렀을 때(refreshing)만 붙는다(CA4)
  Object.assign(t.state, { loading: true, refreshing: false, submitting: false, submittingForm: '' });
  let page = t.page();
  assert.match(page, /data-ob-action="refresh" data-ob-focus="refresh" disabled>새로고침/);
  assert.doesNotMatch(page, /data-ob-focus="refresh"[^>]*aria-busy/);
  Object.assign(t.state, { loading: true, refreshing: true });
  page = t.page();
  assert.match(page, /data-ob-action="refresh" data-ob-focus="refresh" disabled aria-busy="true">새로고침/);

  // 바 폼과 모달 폼 제출 구분: 누른 폼 단추에만 aria-busy가 붙고, 다른 폼 단추에는 disabled만 걸리며 완료 시 모달까지 모두 해제된다(A1, CA1)
  Object.assign(t.state, { loading: false, refreshing: false, submitting: true, submittingForm: 'bar' });
  assert.match(t.page(), /data-ob-submit disabled aria-busy="true">오리진에 등록/);
  t.openModal();
  assert.match(ctx.__lastModal(), /data-ob-submit disabled>오리진에 등록/);
  assert.doesNotMatch(ctx.__lastModal(), /data-ob-submit[^>]*aria-busy/);

  Object.assign(t.state, { submitting: true, submittingForm: 'modal' });
  assert.match(t.page(), /data-ob-submit disabled>오리진에 등록/);
  assert.doesNotMatch(t.page(), /data-ob-submit[^>]*aria-busy/);
  t.openModal();
  assert.match(ctx.__lastModal(), /data-ob-submit disabled aria-busy="true">오리진에 등록/);

  Object.assign(t.state, { loading: false, refreshing: false, submitting: false, submittingForm: '' });
  page = t.page();
  assert.doesNotMatch(page, /data-ob-focus="refresh"[^>]*aria-busy/);
  assert.doesNotMatch(page, /data-ob-submit[^>]*aria-busy/);

  const fakeButton = formKind => {
    const attrs = new Map();
    return {
      disabled: false, attrs,
      closest: sel => (sel === '[data-ob-form]' && formKind ? { dataset: { obForm: formKind } } : null),
      setAttribute: (k, v) => attrs.set(k, v),
      removeAttribute: k => attrs.delete(k),
    };
  };
  const refresh = fakeButton(null), barSubmit = fakeButton('bar'), modalSubmit = fakeButton('modal');
  const root = { querySelector: sel => (sel.includes('refresh') ? refresh : null), querySelectorAll: sel => (sel.includes('data-ob-submit') ? [barSubmit] : []) };
  ctx.document.querySelector = sel => (sel === '[data-ob-root]' ? root : null);
  ctx.document.querySelectorAll = sel => (sel.includes('data-ob-submit') ? [barSubmit, modalSubmit] : []);

  Object.assign(t.state, { loading: true, refreshing: false, submitting: true, submittingForm: 'modal' });
  t.paint();
  assert.equal(refresh.disabled, true);
  assert.equal(refresh.attrs.has('aria-busy'), false, 'background loading never marks refresh busy');
  assert.equal(barSubmit.disabled, true);
  assert.equal(barSubmit.attrs.has('aria-busy'), false, 'modal submit never leaks aria-busy onto bar submit');
  assert.equal(modalSubmit.disabled, true);
  assert.equal(modalSubmit.attrs.get('aria-busy'), 'true', 'modal submit marks only modal button busy');

  // 루트가 언마운트된 탭(예: 홈)에서 제출이 끝나도 열려 있던 모달 단추가 잠긴 채 남지 않는다(CA1)
  ctx.document.querySelector = () => null;
  Object.assign(t.state, { loading: false, refreshing: false, submitting: false, submittingForm: '' });
  t.paint();
  assert.equal(modalSubmit.disabled, false);
  assert.equal(modalSubmit.attrs.has('aria-busy'), false);
  assert.equal(barSubmit.disabled, false);
  assert.equal(barSubmit.attrs.has('aria-busy'), false);

  ctx.document.querySelector = sel => (sel === '[data-ob-root]' ? root : null);
  Object.assign(t.state, { loading: true, refreshing: true, submitting: true, submittingForm: 'bar' });
  t.paint();
  assert.equal(refresh.attrs.get('aria-busy'), 'true');
  assert.equal(barSubmit.attrs.get('aria-busy'), 'true');
  assert.equal(modalSubmit.attrs.has('aria-busy'), false);
  Object.assign(t.state, { loading: false, refreshing: false, submitting: false, submittingForm: '' });
  t.paint();
  assert.equal(refresh.attrs.has('aria-busy'), false);
  assert.equal(barSubmit.attrs.has('aria-busy'), false);
  assert.equal(modalSubmit.attrs.has('aria-busy'), false);
  ctx.document.querySelector = () => null;
  ctx.document.querySelectorAll = () => [];
});

test('F1: the ops cockpit history marks only the cancel button being sent as busy, including via the real click handler', async () => {
  const ctx = busyClient('ops-cockpit.js', '{state:ocState,history:()=>ocHistory()}');
  const t = ctx.__t;
  t.state.identity = 'u1:admin';
  t.state.data = { commands: [
    { id: 'K1', action: 'worker-wake', status: 'queued', requestedAt: '2026-12-08T02:00:00Z' },
    { id: 'K2', action: 'auto-check-health', status: 'queued', requestedAt: '2026-12-08T01:00:00Z' },
  ] };
  t.state.busy = '';
  assert.deepEqual(busyButtons(t.history()), []);
  // 실제 클릭 처리기를 통해 취소 단추를 눌렀을 때 ocState.busy가 cancel:K2로 서고 K2에만 aria-busy가 붙은 뒤 응답 후 해제된다(CA3)
  const clickHandlers = ctx.__listeners.get('click') || [];
  assert.ok(clickHandlers.length >= 1, 'ops-cockpit registers a click handler');
  const cancelTarget = {
    disabled: false,
    dataset: { ocAction: 'cancel', ocId: 'K2' },
    closest: sel => (sel === '[data-oc-action]' ? cancelTarget : sel === '[data-oc-root]' ? {} : null),
  };
  for (const fn of clickHandlers) fn({ target: cancelTarget });
  assert.equal(t.state.busy, 'cancel:K2');
  assert.equal(ctx.__pending.length, 1);
  assert.equal(ctx.__pending[0].path, '/api/ops-cockpit/command/cancel');
  assert.equal(ctx.__pending[0].body?.id, 'K2');
  const busy = busyButtons(t.history());
  assert.equal(busy.length, 1);
  assert.ok(busy[0].includes('data-oc-id="K2"'));
  ctx.__pending.shift().resolve({ ok: true });
  await settle();
  await settle();
  assert.equal(t.state.busy, '');
  assert.deepEqual(busyButtons(t.history()), []);
  t.state.busy = 'worker-wake';
  assert.deepEqual(busyButtons(t.history()), [], 'a command button press does not mark a cancel button');
  t.state.busy = '';
  assert.deepEqual(busyButtons(t.history()), []);
});

// 12-09 남은 대기 자리 5곳: 메신저 칸, 팀별 현황, 고객 관리, 업무 카드 창, 기기 알림도 같은 무대를 쓰고 끝나면 걷힌다
test('the messenger slot, team comparison, client desk, work card and device notice waits get a character, and drop it when hidden or failed', () => {
  const ctx = jellyContext();
  const messenger = new FakeEl('.messenger-module-loading:not([hidden])', '메신저를 불러오고 있어요.', { line: true });
  const team = new FakeEl('.team-comparison-loading', '팀별 성과를 불러오고 있어요.');
  const desk = new FakeEl('.cd-loading', '프로젝트를 불러오고 있어요.');
  const work = new FakeEl('.work-loading', '내 업무 카드를 불러오고 있어요.');
  const device = new FakeEl('.device-notifications-loading', '이 기기의 알림 연결을 확인하고 있어요.');
  const all = [messenger, team, desk, work, device];
  ctx.root = {
    querySelectorAll: sel => {
      if (sel === '[data-wj-motion]') return all.filter(el => el.dataset.wjMotion);
      const list = sel.split(',').map(one => one.trim());
      return all.filter(el => el.sels.some(one => list.includes(one)));
    },
  };
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 5);
  assert.equal(messenger.line.before.length, 1, 'the duo stands right above the loading line');
  assert.equal(messenger.line.before[0][0], 'beforebegin');
  assert.match(messenger.line.before[0][1], /data-size="stage" data-actor="duo" data-mood="calm"/);
  assert.match(team.html[0][1], /data-size="stage" data-actor="solio" data-mood="scan"/);
  for (const el of [desk, work, device]) {
    assert.equal(el.html[0][0], 'afterbegin');
    assert.match(el.html[0][1], /data-size="inline" data-actor="solio" data-mood="scan"/);
  }
  for (const el of all) assert.equal(el.dataset.wjMotion, '1');
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 0, 'a second pass adds nothing');

  // hidden이 붙은 메신저 칸, 사라진 팀 대기 칸, 오류나 완료 글로 바뀐 상태 줄은 무대를 걷는다
  messenger.sels = ['.messenger-module-loading'];
  team.sels = ['.team-comparison-error'];
  desk.textContent = '프로젝트를 불러오지 못했어요.';
  work.textContent = '업무 카드를 불러오지 못했어요. 다시 시도해 주세요.';
  device.textContent = '이 기기에서 알림을 받고 있어요.';
  assert.equal(vm.runInContext('wjEnhanceWaitStates(root)', ctx), 0);
  for (const el of all) {
    assert.equal(el.html.length + (el.line?.before.length || 0), 0, el.sel);
    assert.equal(el.dataset.wjMotion, undefined, el.sel);
    assert.equal(el.dataset.wjRule, undefined, el.sel);
  }

  // 상단 진행 띠도 같은 자리를 보고, 창(#overlay) 안의 업무 카드 대기도 센다
  const busyList = vm.runInContext('WJ_BUSY', ctx).split(',');
  for (const sel of ['.messenger-module-loading:not([hidden])', '.cd-loading', '.work-loading', '.device-notifications-loading', '.team-comparison-loading']) assert.ok(busyList.includes(sel), sel);
  assert.match(jelly, /#overlay \.loading-panel,#overlay \.work-loading`\)/);
  const styleCss = read('./public/style.css');
  for (const rule of ['.messenger-module-loading[data-wj-motion] > .ws-motion-stage { margin: 0 auto 10px; }', '.team-comparison-loading[data-wj-motion] > .ws-motion-stage { margin: 0 auto 2px; }', ':is(.cd-loading, .work-loading, .device-notifications-loading)[data-wj-motion] > .ws-motion-stage[data-size="inline"] { margin: 0; }']) assert.ok(styleCss.includes(rule), rule);
});

// 페이블 5.2 P2: 실제 클릭 처리기로 새로고침을 눌렀을 때만 새로고침 단추가 처리 중이 되고, 쓰기가 끼어든 재읽기 동안에도 유지된다
test('P2: the origin board refresh click marks the refresh button busy until the last read, while retry and post-decision reads never do', async () => {
  const ctx = busyClient('origin-command.js', '{state:obState,decide:obDecide,cards:()=>obCards()}', { holdGets: true });
  const t = ctx.__t;
  const data = { snapshot: { cards: [{ id: 'C1', title: '첫 설계', status: '유호님께', designFingerprint: 'f1' }] }, directives: [], cardActions: [] };
  Object.assign(t.state, { identity: 'u1:admin', data, loading: false, loadedAt: Date.now(), triedAt: Date.now(), busy: '', refreshing: false, queuedForce: false, inflight: null });
  const attrs = new Map();
  const refreshBtn = { disabled: false, setAttribute: (k, v) => attrs.set(k, v), removeAttribute: k => attrs.delete(k) };
  const root = {
    querySelector: sel => (sel === '.ob-head-actions [data-ob-action="refresh"]' ? refreshBtn : null),
    querySelectorAll: () => [],
  };
  ctx.document.querySelector = sel => (sel === '[data-ob-root]' ? root : null);
  const clicks = ctx.__listeners.get('click') || [];
  assert.ok(clicks.length >= 1, 'the origin board listens for clicks on document');
  const press = focus => {
    const target = { disabled: false, dataset: { obAction: 'refresh', obFocus: focus }, closest: sel => (sel === '[data-ob-action]' ? target : sel === '[data-ob-root]' ? root : null) };
    for (const fn of clicks) fn({ target });
  };
  const nextGet = async () => {
    for (let i = 0; i < 5 && !ctx.__pending.some(row => row.body === undefined); i++) await settle();
    const at = ctx.__pending.findIndex(row => row.body === undefined);
    assert.ok(at >= 0, 'a GET is waiting');
    const row = ctx.__pending.splice(at, 1)[0];
    assert.equal(row.path, '/api/origin-board');
    return row;
  };

  // 1) 새로고침: 누르면 refreshing과 aria-busy가 서고, 응답이 오면 둘 다 내려간다
  press('refresh');
  assert.equal(t.state.refreshing, true);
  let get = await nextGet();
  assert.equal(t.state.loading, true);
  assert.equal(attrs.get('aria-busy'), 'true');
  assert.equal(refreshBtn.disabled, true);
  get.resolve(data);
  await settle(); await settle();
  assert.equal(t.state.refreshing, false);
  assert.equal(t.state.loading, false);
  assert.equal(attrs.has('aria-busy'), false);
  assert.equal(refreshBtn.disabled, false);

  // 2) 읽는 사이 쓰기가 끼어들면 첫 응답 뒤 다시 읽는 동안에도 refreshing이 남고, 마지막 응답 뒤에 내려간다
  press('refresh');
  get = await nextGet();
  t.state.queuedForce = true;
  get.resolve(data);
  await settle(); await settle();
  assert.equal(t.state.refreshing, true, 'the follow-up read keeps the refresh busy');
  get = await nextGet();
  assert.equal(attrs.get('aria-busy'), 'true');
  get.resolve(data);
  await settle(); await settle();
  assert.equal(t.state.refreshing, false);
  assert.equal(attrs.has('aria-busy'), false);

  // 3) 다시 시도와 결정 뒤 자동 재조회는 머리 새로고침 단추를 처리 중으로 만들지 않는다
  press('retry');
  assert.equal(t.state.refreshing, false);
  get = await nextGet();
  assert.equal(t.state.loading, true);
  assert.equal(attrs.has('aria-busy'), false, 'retry never marks the head refresh button');
  get.resolve(data);
  await settle(); await settle();
  assert.equal(t.state.refreshing, false);

  const decided = t.decide(t.cards().find(card => card.id === 'C1'), 'hold');
  const write = ctx.__pending.find(row => row.body !== undefined);
  assert.equal(write.path, '/api/origin-board/cards/decide');
  ctx.__pending.splice(ctx.__pending.indexOf(write), 1);
  write.resolve({ ok: true });
  await decided;
  get = await nextGet();
  assert.equal(t.state.loading, true);
  assert.equal(t.state.refreshing, false);
  assert.equal(attrs.has('aria-busy'), false, 'the read after a decision never marks the head refresh button');
  get.resolve(data);
  await settle(); await settle();
  assert.equal(t.state.refreshing, false);
  assert.equal(attrs.has('aria-busy'), false);
  ctx.document.querySelector = () => null;
});

// 12-09 하위 앱 첫 로딩: PULSE · 내 수업 · AI 마켓은 SYNK 대표 홈페이지처럼 순수 흑백 대문자 서명과 1px 빛 흐름 레일만 쓴다
test('PULSE, teacher world and AI market first loads are monochrome editorial boot stages with a 1px light rail, still under reduced motion, and keep their words', () => {
  const repo = rel => fs.readFileSync(new URL(`../../../../../${rel}`, import.meta.url), 'utf8');
  const strip = text => text.replace(/\/\*[\s\S]*?\*\//g, '');
  const film = strip(read('./public/pulse-app/film.css'));
  assert.match(film, /html\.sx \.loading\{[^}]*gap:18px;padding:24px;font-size:13\.5px;letter-spacing:-\.01em;color:var\(--sx-dim\);text-align:center;background:#0a0a0a;/);
  assert.match(film, /html\.sx \.loading::before\{content:"SYNK PULSE";[^}]*letter-spacing:\.28em;color:var\(--sx-ink\)/);
  assert.match(film, /html\.sx \.loading-mark\{position:relative;display:block;width:min\(136px,40vw\);height:1px;overflow:hidden;background:rgba\(244,241,234,\.18\);border:0;border-radius:0\}/);
  assert.match(film, /html\.sx \.loading-mark::after\{[^}]*linear-gradient\(90deg,transparent,var\(--sx-ink\) 50%,transparent\);animation:sx-load 1\.55s var\(--sx-io\) infinite\}/);
  assert.match(film, /@keyframes sx-load\{0%\{transform:translateX\(-120%\)\}100%\{transform:translateX\(260%\)\}\}/);
  assert.match(film, /html\.sx\.has-room-head:not\(\.is-staff\) :is\(body,#main>\.loading\)\{background:none\}/, 'the sky room keeps its see-through loading');
  assert.ok(film.includes('html.sx.has-room-head:not(.is-staff) #main>.loading{color:rgba(255,255,255,.92)}'));
  assert.ok(film.includes('html.sx.has-room-head:not(.is-staff) #main>.loading::before{color:#fff}'));
  assert.ok(film.includes('html.sx.has-room-head:not(.is-staff) #main>.loading .loading-mark{background:rgba(255,255,255,.32)}'));
  assert.ok(film.includes('html.sx.has-room-head:not(.is-staff) #main>.loading .loading-mark::after{background:linear-gradient(90deg,transparent,#fff 50%,transparent)}'));
  assert.ok(film.includes('@media (prefers-reduced-motion:reduce){html.sx .loading-mark::after{animation:none;left:24%;width:52%;opacity:.75}}'));
  const pulseHtml = read('./public/pulse-app/index.html');
  assert.ok(pulseHtml.includes('<div class="loading" role="status"><span class="loading-mark"></span>프로젝트를 확인하고 있어요.</div>'), 'PULSE loading DOM and words stay');

  const teacherHtml = repo('experiences/teacher-world/index.html');
  assert.ok(teacherHtml.includes('<div id="loading" class="empty" role="status" aria-live="polite">수업을 불러오고 있어요.</div>'));
  const teacher = strip(repo('experiences/teacher-world/signal.css'));
  const boot = 'html[data-teacher-app]:not([data-ready]) #loading:not(:has(#retry))';
  assert.ok(teacher.includes(`${boot}{min-height:220px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:40px 24px;text-align:center;color:var(--sg-ink-2);font-size:14px;letter-spacing:-.01em}`));
  assert.ok(teacher.includes(`${boot}::before{content:"SYNK WORKSPACE";`));
  assert.match(teacher, /html\[data-teacher-app\]:not\(\[data-ready\]\) #loading:not\(:has\(#retry\)\)::after\{[^}]*height:1px;[^}]*animation:sg-load-sweep 1\.55s var\(--sg-ease\) infinite\}/);
  assert.ok(teacher.includes('@keyframes sg-load-sweep{0%{background-position:140% 0}100%{background-position:-60% 0}}'));
  assert.match(teacher, /@media\(prefers-reduced-motion:reduce\)\{html\[data-teacher-app\] \*,html\[data-teacher-app\] \*::before,html\[data-teacher-app\] \*::after\{transition:none!important;animation:none!important\}\}/);

  for (const html of [pulseHtml, teacherHtml]) assert.doesNotMatch(html, /\sstyle=|\sonclick=/i, 'no inline style or handlers under the strict CSP');

  // AI 마켓은 2026-11-11 얼림 상태라 회사 서버 배포 후보 이미지에는 들지 않는다 — 저장소 전체 체크아웃에서만 확인한다
  if (fs.existsSync(new URL('../../../../../experiences/ai-market/style.css', import.meta.url))) {
    const market = strip(repo('experiences/ai-market/style.css'));
    assert.match(market, /\.loading\{max-width:440px;margin:48px auto;padding:56px 24px;border:1px solid var\(--line\);background:#fff;[^}]*\}/);
    assert.ok(market.includes('.loading::before{content:"SYNK AI MARKET";display:block;font-size:11px;font-weight:700;letter-spacing:.24em;color:#0a0a0a}'));
    assert.match(market, /\.loading::after\{[^}]*height:1px;[^}]*animation:am-load-sweep 1\.55s cubic-bezier\(\.4,0,\.2,1\) infinite\}/);
    assert.ok(market.includes('@keyframes am-load-sweep{0%{background-position:140% 0}100%{background-position:-60% 0}}'));
    assert.ok(market.includes('@media(prefers-reduced-motion:reduce){.loading::after{animation:none;background:rgba(10,10,10,.35)}}'));
    assert.match(market, /@media\(max-width:720px\)\{[^{}]*\{[^}]*\}\.loading\{margin:28px 16px;padding:44px 20px\}/);
    const marketHtml = repo('experiences/ai-market/index.html'), marketApp = repo('experiences/ai-market/app.mjs');
    assert.ok(marketHtml.includes('<div class="loading" role="status">마켓을 불러오고 있습니다.</div>'));
    assert.ok(marketApp.includes(`'<div class="loading" role="status">불러오는 중입니다.</div>'`));
    assert.doesNotMatch(marketHtml, /\sstyle=|\sonclick=/i, 'no inline style or handlers under the strict CSP');
  }
});
