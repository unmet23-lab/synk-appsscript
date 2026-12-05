// 워크스페이스 젤리 유리 겉(12-05 유호님 「네, 옮겨 주세요」, 시안 docs/디자인/워크스페이스_젤리글래스_20261204).
// 선택자 범위, 보안 정책(style 속성 없음), 맨 끝 스타일과 스크립트 순서, 서버 경로와 방 그림, 노랑 위 글자 명암비, 전역 이름과 서로 부르는 함수를 지킨다.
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

test('every rule stays inside the workspace; only the island, the bead and the toast live on the page itself', () => {
  const scope = /^(?:html\[data-lobby-theme="(?:paper|night)"\]\s+)?(?:\.app-shell)?\.synk-workspace\b|^body>\.wj-bead\b|^\.wj-island\b|^(?:html\[data-lobby-theme="night"\]\s+)?body:has\(\.synk-workspace\) #toast$/;
  const selectors = selectorsOf(plain);
  assert.ok(selectors.length > 200, 'the parser found the rules: ' + selectors.length);
  for (const one of selectors) assert.match(one, scope, 'scoped: ' + one);
  // 스프링 곡선은 workspace-jelly.js가 문서 뿌리에 주므로 겉은 늘 기본 곡선을 함께 적는다
  for (const name of ['--wj-jelly', '--wj-soft', '--wj-jelly-d', '--wj-soft-d']) {
    assert.doesNotMatch(plain, new RegExp(`${name}:`), name + ' is set by the script only');
    for (const use of plain.matchAll(new RegExp(`var\\(${name}([,)])`, 'g'))) assert.equal(use[1], ',', name + ' always has a fallback');
  }
  assert.match(plain, /@media \(prefers-reduced-motion:reduce\)\{/);
});

test('the scripts build no style attributes, because the page policy drops them', () => {
  for (const rel of ['./public/workspace-jelly.js', './public/marin-home.js', './public/workspace.js']) {
    const src = read(rel);
    assert.doesNotMatch(src, /\sstyle="/, rel);
    assert.doesNotMatch(src, /setAttribute\(\s*['"]style['"]/, rel);
  }
});

test('the jelly glass loads right after the lobby skin, and its script sits between the shell and the office', () => {
  const html = read('./public/index.html'), server = read('./server.mjs');
  const links = [...html.split('</head>')[0].matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]);
  assert.deepEqual(links.slice(-2), ['/workspace-lobby.css', '/workspace-jelly.css']);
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

test('small text on the yellow, paper and night rooms keeps 4.5:1, and white counts read on the waiting red', () => {
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const over = (alpha, fg, bg) => fg.map((v, i) => v * alpha + bg[i] * (1 - alpha));
  const rgbaOf = (block, name) => { const m = new RegExp('--' + name + ':rgba\\((\\d+),(\\d+),(\\d+),([.\\d]+)\\)').exec(block); return { rgb: m.slice(1, 4).map(Number), a: Number(m[4]) }; };
  const base = /\.synk-workspace\{([^}]*)\}/.exec(plain)[1], night = /html\[data-lobby-theme="night"\] \.synk-workspace\{([^}]*)\}/.exec(plain)[1];
  const yellow = [254, 208, 39], paper = [236, 232, 223], dark = [22, 22, 22];
  for (const name of ['wj-fg2', 'wj-fg3']) {
    const day = rgbaOf(base, name), dim = rgbaOf(night, name);
    for (const [label, bg] of [['yellow', yellow], ['paper', paper]]) {
      const value = ratio(over(day.a, day.rgb, bg), bg);
      assert.ok(value >= 4.5, `${name} on ${label} ${value.toFixed(2)}`);
    }
    const value = ratio(over(dim.a, dim.rgb, dark), dark);
    assert.ok(value >= 4.5, `${name} on night ${value.toFixed(2)}`);
  }
  const hex = /--wj-wait:#([0-9A-F]{6})/i.exec(base)[1], wait = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
  assert.ok(ratio([255, 255, 255], wait) >= 4.5, 'white count on the waiting red ' + ratio([255, 255, 255], wait).toFixed(2));
  assert.ok(ratio(wait, yellow) >= 3, 'the waiting dot stands out from the yellow ' + ratio(wait, yellow).toFixed(2));
});

// 12-05 Fable F1: 끝낸 카드는 처리가 받아들여졌을 때만 센다. 공유하신 게시물은 고른 쪽의 기다리는 결정으로 돌아와야 하고,
// 실패한 누름은 marin-home.js가 wjActForget으로 지운다.
test('a finished card counts only when the decision was taken, and a failed press is forgotten', () => {
  const storage = new Map();
  const context = vm.createContext({ state: { user: { id: 'u1' } }, sessionStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)) }, Intl, Date, wsOffice: { room: '', pin: '' } });
  const run = source => vm.runInContext(source, context);
  run(jelly);
  const tip = { key: 'tip:7', room: 'desk' }, client = { key: 'client:c1', room: 'pulse' };
  const seen = (items, notes = []) => run(`wjTurnSeen(${JSON.stringify({ items, notes, total: items.length })})`);
  const done = () => [...run('wjDoneList().map(entry=>entry.key)')];
  const press = (key, to) => run(`wjSeen.acted.set(${JSON.stringify(key)},{at:Date.now()${to ? `,to:${JSON.stringify(to)}` : ''}})`);
  seen([tip, client]); press('tip:7', '적용 중'); seen([client]);
  assert.deepEqual(done(), [], 'a tip that only dropped out of a reloaded list (409, 404) is not finished');
  seen([tip, client]); press('tip:7', '적용 중'); seen([client], [{ key: 'tip:7', row: { pending: { to: '버림', claimed: false } } }]);
  assert.deepEqual(done(), [], 'a tip that came back waiting on the other side is not mine');
  seen([tip, client]); press('tip:7', '적용 중'); seen([client], [{ key: 'tip:7', row: { pending: { to: '적용 중', claimed: false } } }]);
  assert.deepEqual(done(), ['tip:7'], 'a tip that came back waiting on the chosen side is finished');
  press('client:c1'); run("wjActForget('client:c1')"); seen([]);
  assert.deepEqual(done(), ['tip:7'], 'a forgotten press does not count');
  seen([client]); press('client:c1'); seen([]);
  assert.deepEqual(done(), ['tip:7', 'client:c1'], 'a press that went through counts');
  // 알림 섬은 받아들여진 결정에만 뜨므로 오류 알림을 지우지 않는다
  assert.doesNotMatch(jelly, /getElementById\('toast'\)/, 'the island leaves other notices alone');
});

// 12-05 Fable 다시 검수 FA1: 독 줄은 화면을 옮길 때만 고른 칸 쪽으로 내리고, 같은 화면을 다시 그리면 사용자가 둔 자리(맨 위 포함)를 지킨다.
// 다시 그린 줄은 맨 위에서 시작하고 이 함수가 workspace.js의 자리 되돌리기보다 먼저 불린다.
test('the dock list moves to the chosen menu only when the screen changes, and a repaint keeps where the user left it', () => {
  const storage = new Map();
  const context = vm.createContext({ state: { user: { id: 'u1' } }, sessionStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)) }, Intl, Date, wsOffice: { room: '', pin: '' } });
  const run = source => vm.runInContext(source, context);
  run(jelly);
  const link = (tab, offsetTop) => ({ dataset: { tab }, id: '', offsetTop, offsetHeight: 52, getAttribute: () => '/?tab=' + tab });
  let current = link('path', 400), list = null;
  const paint = () => { list = { clientHeight: 300, scrollTop: 0, querySelector: () => current }; return list; };
  context.document = { querySelector: selector => (selector.includes('.ws-side-scroll') ? list : null) };
  paint(); run('wjDockReveal()');
  assert.equal(list.scrollTop, 180, 'opening a lower menu brings it into view');
  run('wjDockTop=0'); paint(); run('wjDockReveal()');
  assert.equal(list.scrollTop, 0, 'a list the user raised to the top stays at the top after a repaint');
  run('wjDockTop=90'); paint(); run('wjDockReveal()');
  assert.equal(list.scrollTop, 90, 'a list left in the middle comes back to the middle after a repaint');
  current = link('home', 0); paint(); run('wjDockReveal()');
  assert.equal(list.scrollTop, 0, 'moving to a top menu needs no scroll');
  current = link('path', 400); paint(); run('wjDockReveal()');
  assert.equal(list.scrollTop, 180, 'moving back to the lower menu brings it into view again');
  // r3 FA1: 독이 숨은 좁은 창(높이 0)에서 아래 메뉴로 옮겼다가 창을 넓히면, 독이 다시 보이는 첫 그리기에서 고른 칸이 보이게 내린다
  current = link('home', 0); paint(); run('wjDockReveal()');
  current = link('path', 400); paint(); list.clientHeight = 0; run('wjDockReveal()');
  assert.equal(list.scrollTop, 0, 'a hidden dock is left alone');
  paint(); run('wjDockReveal()');
  assert.equal(list.scrollTop, 180, 'a menu chosen while the dock was hidden comes into view when the dock shows again');
});

test('the jelly script keeps to wj names and finds the office functions it paints with', () => {
  for (const line of jelly.split('\n')) {
    const m = /^(?:async\s+)?(?:function\s+|const\s+|let\s+|var\s+|class\s+)([A-Za-z_$][\w$]*)/.exec(line);
    if (m) assert.match(m[1], /^(?:wj|Wj|WJ_)/, 'global name: ' + m[1]);
  }
  const home = read('./public/marin-home.js'), shell = read('./public/workspace.js');
  for (const name of ['wsOfficeParts', 'wsRoomWait', 'wsRoomLabel', 'wsRoomCount', 'wsRoomEnabled', 'wsNight', 'wsDoneList']) assert.match(home, new RegExp(`function ${name}\\(`), 'marin-home.js has ' + name);
  for (const name of ['wjAfterRender', 'wjTurnSeen', 'wjOfficePaint']) assert.match(jelly, new RegExp(`function ${name}\\(`), 'workspace-jelly.js has ' + name);
  assert.match(shell, /typeof wjAfterRender==='function'/, 'the shell calls the jelly painter only when it is there');
  assert.match(home, /typeof wjOfficePaint==='function'/, 'the office calls the jelly painter only when it is there');
});
