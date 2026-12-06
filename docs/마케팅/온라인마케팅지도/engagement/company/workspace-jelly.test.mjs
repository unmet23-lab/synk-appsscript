// 워크스페이스 젤리 유리 겉(12-05 유호님 「네, 옮겨 주세요」, 시안 docs/디자인/워크스페이스_젤리글래스_20261204).
// 선택자 범위, 보안 정책(style 속성 없음), 맨 끝 스타일과 스크립트 순서, 서버 경로와 예전 방 그림 주소, 종이 · 검정 위 글자 명암비, 전역 이름과 서로 부르는 함수를 지킨다.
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
  for (const rel of ['./public/workspace-jelly.js', './public/marin-home.js', './public/workspace.js', './public/member-organization.js']) {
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

// 12-06 유호님 확정: 안은 종이(#F3F1EB, 기본) · 검정(#0E0F12) 둘이다. 바탕 위 옅은 글, 방 캡슐의 고른 칸 글과 장수, 기다림 빨강 위 흰 수가 모두 4.5:1을 넘는다
test('small text on the paper and night rooms keeps 4.5:1, the picked room capsule reads on both, and white counts read on the waiting red', () => {
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const over = (alpha, fg, bg) => fg.map((v, i) => v * alpha + bg[i] * (1 - alpha));
  const hexOf = h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  const rgbaOf = (block, name) => { const m = new RegExp('--' + name + ':rgba\\((\\d+),(\\d+),(\\d+),([.\\d]+)\\)').exec(block); assert.ok(m, name); return { rgb: m.slice(1, 4).map(Number), a: Number(m[4]) }; };
  const base = /\.synk-workspace\{([^}]*)\}/.exec(plain)[1], night = /html\[data-lobby-theme="night"\] \.synk-workspace\{([^}]*)\}/.exec(plain)[1];
  const paper = hexOf('F3F1EB'), dark = hexOf('0E0F12');
  for (const name of ['wj-fg2', 'wj-fg3']) {
    const day = rgbaOf(base, name), dim = rgbaOf(night, name);
    const onPaper = ratio(over(day.a, day.rgb, paper), paper), onNight = ratio(over(dim.a, dim.rgb, dark), dark);
    assert.ok(onPaper >= 4.5, `${name} on paper ${onPaper.toFixed(2)}`);
    assert.ok(onNight >= 4.5, `${name} on night ${onNight.toFixed(2)}`);
  }
  const wait = hexOf(/--wj-wait:#([0-9A-F]{6})/i.exec(base)[1]);
  assert.ok(ratio([255, 255, 255], wait) >= 4.5, 'white count on the waiting red ' + ratio([255, 255, 255], wait).toFixed(2));
  assert.ok(ratio(wait, paper) >= 3, 'the waiting dot stands out from the paper ' + ratio(wait, paper).toFixed(2));
  // 방 캡슐: 종이에서 고른 칸은 먹 캡슐 + 흰 글, 검정에서는 미색 캡슐 + 먹 글
  assert.ok(plain.includes('.synk-workspace .wj-room.is-sel .wj-lb{background:#161618;color:#fff;'));
  assert.ok(plain.includes('.synk-workspace .wj-room.is-sel .wj-lb b{color:rgba(255,255,255,.76)}'));
  assert.ok(plain.includes('html[data-lobby-theme="night"] .synk-workspace .wj-room.is-sel .wj-lb{background:#F3F1EC;color:#141414;'));
  assert.ok(plain.includes('html[data-lobby-theme="night"] .synk-workspace .wj-room.is-sel .wj-lb b{color:rgba(20,20,20,.68)}'));
  const ink = hexOf('161618'), cream = hexOf('F3F1EC'), soot = hexOf('141414');
  assert.ok(ratio([255, 255, 255], ink) >= 4.5, 'picked capsule on paper');
  assert.ok(ratio(over(0.76, [255, 255, 255], ink), ink) >= 4.5, 'picked count on paper ' + ratio(over(0.76, [255, 255, 255], ink), ink).toFixed(2));
  assert.ok(ratio(soot, cream) >= 4.5, 'picked capsule on night');
  assert.ok(ratio(over(0.68, [20, 20, 20], cream), cream) >= 4.5, 'picked count on night ' + ratio(over(0.68, [20, 20, 20], cream), cream).toFixed(2));
  // 바탕 위 방 이름(캡슐 안 글)은 로비 바탕 글 색이다
  assert.match(plain, /\.synk-workspace \.wj-lb\{[^}]*color:var\(--lobby-fg\)/);
  // 라운지 점(먹색)은 어두운 면에서 미색, 검정의 미색 캡슐 위에서는 먹으로 뒤집힌다
  assert.ok(plain.includes('.synk-workspace .wj-room[data-room="lounge"].is-sel .wj-dot{background:#E6E2D8}'));
  assert.ok(plain.includes('html[data-lobby-theme="night"] .synk-workspace .wj-room[data-room="lounge"].is-sel .wj-dot{background:#1B1A17}'));
  // 검정의 카드 · 독 · 떠오르는 창 안 글(실제 --wj-m-top을 검정 바탕 #0E0F12 위에 합성한 값으로 잰다, CB3)
  const nightTop = rgbaOf(night, 'wj-m-top'), panel = over(nightTop.a, nightTop.rgb, dark);
  for (const [name, min] of [['wj-card-ink2', 4.5], ['wj-card-ink3', 4.5]]) {
    const c = rgbaOf(night, name), r = ratio(over(c.a, c.rgb, panel), panel);
    assert.ok(r >= min, `${name} on the night card ${r.toFixed(2)}`);
  }
  assert.match(night, /--wj-card-ink:#F3F1EC;/);
  // 노란 채우기 아이콘은 없다(스모크드 먹 + 유리)
  assert.doesNotMatch(plain, /--gf:#FED027/);
  assert.match(base, /--gf:rgba\(22,22,24,\.14\);--gh:rgba\(255,255,255,\.92\);--gb:#161618;--go:\.42;/);
});

// 12-06 안 C: 화면은 3D 젤리 장난감 그림을 더는 그리지 않는다. 예전 공개 주소(/ws-jelly/*.webp 42개)는 서버가 계속 내어 준다(위 시험)
test('the screens no longer paint the 3D jelly toys, and the rooms are glass capsules with colour dots', () => {
  for (const rel of ['./public/marin-home.js', './public/workspace.js', './public/workspace-jelly.js', './public/member-organization.js']) {
    const code = read(rel).split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n');
    assert.doesNotMatch(code, /\/ws-jelly\//, rel + ' paints no /ws-jelly/ picture');
    assert.doesNotMatch(code, /\.webp/, rel + ' asks for no WebP');
  }
  assert.doesNotMatch(plain, /\.wj-obj\b|\.ws-obj-ic\b|data-play/, 'no toy styles remain');
  const home = read('./public/marin-home.js'), shell = read('./public/workspace.js'), org = read('./public/member-organization.js');
  assert.ok(home.includes('<span class="wj-lb" aria-hidden="true"><i class="wj-dot"></i><span class="wj-lb-name">${escape(room.job)}</span><b>'));
  assert.ok(home.includes('<div class="wj-bd"><div class="wj-tx">'), 'the card body is one full-width column');
  assert.ok(home.includes('<span class="wj-fan-card"><i class="wj-dot" data-room="${escape(entry.room)}" aria-hidden="true"></i><span class="wj-fan-code">${escape(WS_ROOMS.find(r=>r.id===entry.room)?.job||\'\')}</span>'));
  for (const room of ['lab', 'shift', 'pulse', 'path', 'lounge', 'desk']) assert.match(shell, new RegExp(`\\broom_${room}:\\{b:`), 'glass glyph for ' + room);
  assert.ok(shell.includes('<span class="ws-room-ic" data-room="${escape(room)}" aria-hidden="true">${workspaceGlassGlyph(\'room_\'+room)}<i class="ws-room-dot"></i></span>'));
  assert.ok(org.includes('<span class="org-tag-charm" data-brand="${brand}" aria-hidden="true">${escape(brand)}</span>'));
  assert.ok(org.includes('<i class="org-dot ${css}" data-brand="${brand}" aria-hidden="true"></i>'));
  assert.doesNotMatch(jelly, /wjPlay|wjPlayBlob|wjPlayCache/, 'the toy player is gone');
  assert.match(jelly, /\.wj-shelf'\),shelfTop=/, 'the island sits between the deck and the capsule bar');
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

// 12-06 GPT 교차 검수(GA7 · C016 · GB3): 사진 없는 글 카드에 빈 그림 칸이 없고, 영문 방 키 대신 한글 방 이름을 쓰며, 뒤 카드 머리는 색만으로 방을 가리지 않는다
test('office cards have no empty picture column, wallet cards and back card heads name the room in Korean', () => {
  const home = read('./public/marin-home.js');
  assert.doesNotMatch(home, /wj-pic(?!k)/, 'no picture column in the card markup');
  assert.doesNotMatch(plain, /\.wj-pic(?!k)|--wj-pic\b/, 'no picture column styles');
  assert.doesNotMatch(home, /wj-fan-code">\$\{escape\(\(WS_ROOMS[^}]*\.toUpperCase\(\)/, 'the wallet shows no English room key');
  assert.match(plain, /\.synk-workspace \.wj-bd\{display:flex;flex-direction:column;/);
  assert.match(plain, /\.synk-workspace \.wj-tx\{[^}]*padding:26px 32px 24px/);
  assert.match(plain, /@media \(max-width:760px\)\{[\s\S]*?\.synk-workspace \.wj-tx\{padding:20px 18px\}/);
  assert.doesNotMatch(plain, /grid-template-rows:88px/, 'no empty 88px band on phones');
  // 뒤 카드 머리: 색 점 옆 한글 방 이름, 맨 앞 카드는 출처만
  assert.ok(home.includes('<span class="wj-co">${escape(wsCardSource(item))}</span><span class="wj-room-tag">${escape(room.job)}</span><span class="wj-t">'));
  assert.ok(home.includes('aria-label="${escape(room.job)}, ${escape(item.title)}, 맨 앞으로 꺼내기"'));
  assert.match(plain, /\.synk-workspace \.wj-room-tag\{flex:none;font:600 12px\/1 var\(--ws-sans\);color:var\(--wj-card-ink3\);white-space:nowrap\}/);
  assert.ok(plain.includes('.synk-workspace .wj-card[data-at="0"] .wj-room-tag{display:none}'));
  assert.ok(plain.includes('.synk-workspace .wj-card[data-at="0"] .wj-t{visibility:hidden}'));
  assert.match(plain, /\.synk-workspace \.wj-t\{flex:1;min-width:0;[^}]*text-overflow:ellipsis/);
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
  const ss = read('./public/staff-stories.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const over = (alpha, fg, bg) => fg.map((v, i) => v * alpha + bg[i] * (1 - alpha));
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const parseRgba = (re, src, name) => {
    const m = re.exec(src);
    assert.ok(m, name);
    return { rgb: m.slice(1, 4).map(Number), a: Number(m[4]) };
  };
  const night = /html\[data-lobby-theme="night"\] \.synk-workspace\{([^}]*)\}/.exec(plain)[1];
  const mTop = parseRgba(/--wj-m-top:rgba\((\d+),(\d+),(\d+),([.\d]+)\)/, night, 'night --wj-m-top');
  const nightCard = /html\[data-lobby-theme="night"\] \.synk-workspace :is\(\.wj-card,[^}]*\)\{([^}]*)\}/.exec(plain)[1];
  const canvas = parseRgba(/--ws-canvas:rgba\((\d+),(\d+),(\d+),([.\d]+)\)/, nightCard, 'night --ws-canvas');
  const panel = over(mTop.a, mTop.rgb, [0x0E, 0x0F, 0x12]);
  const card = over(canvas.a, canvas.rgb, panel);
  assert.ok(plain.includes('html[data-lobby-theme="night"] .synk-workspace .wj-below .ss-btn:not(.is-primary):hover:not(:disabled){background:rgba(255,255,255,.14);border-color:rgba(255,255,255,.26);color:#F3F1EC}'));
  assert.ok(plain.includes('html[data-lobby-theme="night"] .synk-workspace .wj-below .ss-btn.is-primary:hover:not(:disabled){background:#FFE054;border-color:#FFE054;color:#141414}'));
  assert.ok(plain.includes('html[data-lobby-theme="night"] .synk-workspace .wj-below .ss-banner.is-warn{border-left-color:#FCD34D}'));
  const liveColor = /html\[data-lobby-theme="night"\] \.synk-workspace \.wj-below \.ss-badge\.is-live\{color:(#[0-9A-Fa-f]{6})\}/.exec(plain);
  const warnColor = /html\[data-lobby-theme="night"\] \.synk-workspace \.wj-below \.ss-badge\.is-warn\{color:(#[0-9A-Fa-f]{6})\}/.exec(plain);
  assert.ok(liveColor, 'night live badge color');
  assert.ok(warnColor, 'night warn badge color');
  const liveFill = parseRgba(/\.ss-badge\.is-live\s*\{[^}]*background:\s*rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([.\d]+)\s*\)/, ss, 'ss-badge.is-live background');
  const warnFill = parseRgba(/\.ss-badge\.is-warn\s*\{[^}]*background:\s*rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([.\d]+)\s*\)/, ss, 'ss-badge.is-warn background');
  const liveBg = over(liveFill.a, liveFill.rgb, card), warnBg = over(warnFill.a, warnFill.rgb, card);
  assert.ok(ratio(hex(liveColor[1]), liveBg) >= 7, 'live badge contrast on card');
  assert.ok(ratio(hex(warnColor[1]), warnBg) >= 7, 'warn badge contrast on card');
});
