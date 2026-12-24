// 새 얼굴 CSS의 약속(0.4.95 원천 후보 카본 P2): 보조 글자 명암비, 첫 화면 「시작하기」의 초점 표시, 솔리오 방의 넘침, 줄 없을 때의 단추 자리
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from './fixtures/orb-face-source.mjs';

const css = fs.readFileSync(new URL('../renderer/orb-face.css', import.meta.url), 'utf8');
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const contrastOnBlack = a => { const [r, g, b] = [243, 241, 236].map(v => v * a); return (0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) + 0.05) / 0.05; };

test('secondary text keeps at least 4.5:1 on black, and dim rows are not darker than it', () => {
  const dim = Number(/--dim:rgba\(243,241,236,([.\d]+)\)/.exec(css)?.[1]);
  assert.ok(contrastOnBlack(dim) >= 4.5, 'dim ' + dim + ' gives ' + contrastOnBlack(dim).toFixed(2));
  assert.match(css, /\.rows\.dim \.row,#portal-entry \.rows\.dim \.row\.now\{color:var\(--dim\)\}/);
  assert.doesNotMatch(css, /\.rows\.dim \.row\{color:rgba\(243,241,236,\.3/);
});

test('the start button keeps a keyboard focus ring', () => {
  assert.doesNotMatch(css, /\.orb-wake:focus-visible\{outline:none\}/);
  assert.match(css, /\.orb-wake:focus-visible\{outline:1px solid var\(--ring\)/);
});

// 화면이 바뀔 때마다 스크립트가 초점을 구 단추로 옮겨, 44px 단추의 둥근 테가 구 바깥에 계속 떠 있었다(유호님 12-14)
test('the top-left orb button draws no ring outside the orb, and the other buttons keep theirs', () => {
  assert.ok(css.includes('#portal-entry .here-orb:focus,#portal-entry .here-orb:focus-visible{outline:none}'));
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => /\.here-orb(?![\w-])/.test(m[1]));
  assert.ok(rules.length >= 2, 'the orb button rules are found');
  for (const [, sel, body] of rules) {
    for (const [, value] of body.matchAll(/(?:^|;)\s*outline(?:-[a-z]+)?\s*:\s*([^;]+)/g)) assert.equal(value.trim(), 'none', sel.trim());
    if (/:focus/.test(sel)) assert.doesNotMatch(body, /border|box-shadow/, sel.trim());
  }
  assert.match(css, /#portal-entry \.back:focus-visible,#portal-entry \.reread:focus-visible,[^{]*\{outline:1px solid var\(--ring\);outline-offset:5px\}/);
});

// 고리를 없앤 뒤 키보드로 구 단추에 오면 아무 표시가 없었다. 이름 글자를 마우스를 올렸을 때처럼 밝힌다(PC 0.6.4 검수 GA2)
test('keyboard focus on the top-left orb brightens the space name like a hover, without a ring', () => {
  assert.ok(css.includes('#portal-entry .here:hover .here-name,#portal-entry .here-name:focus-visible{color:var(--paper)}'));
  assert.ok(css.includes('#portal-entry .here:has(.here-orb:focus-visible) .here-name{color:var(--paper)}'));
  assert.ok(css.includes('#portal-entry .here:has(.here-orb:focus-visible) .here-name svg{opacity:1}'));
});

// 밝기만으로는 약했다. 같은 초점에서 이름이 굵어지고, 굵은 글자 폭을 같은 이름으로 미리 잡아 꺾쇠가 밀리지 않는다(유호님 12-18 2안, PC 0.6.5 검수 F2)
test('keyboard focus on the orb also sets the space name in bold, with the bold width held in advance and no plate or ring', () => {
  assert.ok(css.includes('#portal-entry .here:has(.here-orb:focus-visible) [data-here-text]{font-weight:700}'));
  assert.ok(css.includes('#portal-entry [data-here-text]{display:inline-flex;flex-direction:column}'));
  assert.ok(css.includes('#portal-entry [data-here-text]::after{content:attr(data-name);font-weight:700;height:0;overflow:hidden;visibility:hidden;pointer-events:none}'));
  const focusRules = css.split('}').filter(r => r.includes('.here-orb:focus-visible)'));
  assert.ok(focusRules.length >= 3 && focusRules.every(r => !/background|outline:\s*\d|box-shadow|border:/.test(r)), 'the orb focus draws no plate, ring or shadow');
});

test('the Solio room scrolls instead of overflowing, and a lone action sits under the sentence', () => {
  assert.match(css, /#portal-entry \.room\{[^}]*max-height:calc\(100% - 168px\);overflow-y:auto/);
  assert.match(css, /#portal-entry \.rows\[hidden\] \+ \.read\{justify-content:flex-start\}/);
});

test('the old account page opens only for a signed-in member; before sign-in its button rechecks the saved sign-in (0.4.95 Fable F2, PC 0.5.0 설계 4.2-2)', () => {
  // 옛 설정 화면의 SYNK ID 줄은 PC 0.5.0에서 그 화면과 함께 거뒀다. 남은 길은 옛 내 계정 하나다
  assert.doesNotMatch(css, /#settings-login/);
  const launcher = fs.readFileSync(new URL('../renderer/launcher.mjs', import.meta.url), 'utf8');
  assert.match(launcher, /function openAccount\(\)\{if\(bridge&&auth\.signedIn\)\{showView\('account'\);return;\}if\(bridge\)void refreshAuth\(\{reload:true\}\);\}/);
  assert.doesNotMatch(launcher, /settings-login|account-dialog/);
});

test('a toast moves to the top while the space switch is open, so it never covers the switch foot (0.4.95 first build, Mac arm64)', () => {
  assert.match(css, /html\[data-orb-client\]:has\(#portal-entry \.orb-stage\[data-ui="switch"\]\) #toast\{bottom:auto;top:28px\}/);
});

/* ── 2단계 첫 조각(2단계_첫조각_구현설계.md 1.3절 · 3.2절, 설계 검토 1차 3 · 4 · 9 · 10 · 15) ── */
test('the fan sits above the drag band, and while it is open the room, name and objects take no presses', () => {
  const fanZ = Number(/#portal-entry \.fan\{position:absolute;z-index:(\d+)/.exec(css)?.[1]);
  const barZ = Number(/#portal-entry \.portal-window-bar\{z-index:(\d+)\}/.exec(css)?.[1]);
  assert.ok(fanZ >= 5 && fanZ > barZ, `fan ${fanZ} over bar ${barZ}`);
  assert.match(css, /\.orb-stage\[data-fan\] \.room\{opacity:\.14;pointer-events:none\}/);
  assert.match(css, /\.orb-stage\[data-fan\] \.here-name,#portal-entry \.orb-stage\[data-fan\] \.rail\{opacity:0;pointer-events:none\}/);
  assert.match(css, /@media \(max-width:640px\)\{[\s\S]*?\.orb-stage\[data-fan\] \.room\{opacity:\.05\}/, 'narrow windows dim the room further');
});

test('after entering, the top-left group and the open fan are taken out of the window drag area', () => {
  assert.match(css, /html\[data-orb-client="app"\] #portal-entry \.portal-window-bar,\s*html\[data-orb-client="legacy"\] #portal-entry \.portal-window-bar\{-webkit-app-region:no-drag;app-region:no-drag\}/);
  assert.match(css, /html\[data-orb-client="app"\] #portal-entry \.portal-window-drag,\s*html\[data-orb-client="legacy"\] #portal-entry \.portal-window-drag\{margin-left:var\(--orb-here-w,0px\)\}/);
  assert.match(css, /html\[data-orb-client="app"\] #portal-entry \.orb-stage\[data-fan\] ~ \.portal-window-bar \.portal-window-drag\{-webkit-app-region:no-drag;app-region:no-drag\}/);
});

test('the old screen band also keeps the orb, name and back button out of the window drag area (OS mouse check 11-19)', () => {
  assert.match(css, /html\[data-orb-client="legacy"\] #portal-entry \.portal-window-bar\{-webkit-app-region:no-drag;app-region:no-drag\}/);
  assert.match(css, /html\[data-orb-client="legacy"\] #portal-entry \.portal-window-drag\{margin-left:var\(--orb-here-w,0px\)\}/);
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(view, /if \(\(s\.mode === 'app' \|\| s\.mode === 'legacy'\) && layer === 'app'\) syncDragGap\(s\.mode === 'legacy'\)/);
  assert.match(view, /\(legacy \|\| app\.rail\.hidden \? 0 : 260\)/, 'the old screen has no object rail, so the gap ends at the back button');
});

test('reduced motion also shortens the fan, its foot and the room dimming', () => {
  for (const sel of ['.fan-go', '.fan-foot', '.room']) {
    assert.match(css, new RegExp('@media \\(prefers-reduced-motion:reduce\\)\\{[^}]*#portal-entry \\' + sel + '[,{]'), sel);
    assert.match(css, new RegExp('html\\[data-motion="reduced"\\] #portal-entry \\' + sel + '[,{]'), sel + ' (app setting)');
  }
});

test('size rules follow the sketch values that the app can reach (설계 3.2절)', () => {
  // 아래 78px는 시안 막대 자리라 옮기지 않고, 좁은 창의 솔리오 방도 아래 끝을 흐린다(대체 검수 F2)
  assert.match(css, /@media \(max-width:640px\)\{[\s\S]*?#portal-entry \.room\{top:clamp\(84px,13vh,128px\);transform:none;max-height:none;bottom:calc\(24px \+ env\(safe-area-inset-bottom,0px\)\)/, 'the base max-height must not cap the narrow room (다시 검수 FA1)');
  assert.match(css, /@media \(max-width:640px\)\{[\s\S]*?#portal-entry \.room-top\{padding-bottom:34px;-webkit-mask-image:linear-gradient\(#000 calc\(100% - 30px\),transparent\)/);
  assert.doesNotMatch(css, /bottom:calc\(78px/, 'the sketch toolbar space is not carried into the app');
  assert.match(css, /@media \(max-height:620px\) and \(min-width:641px\)\{[\s\S]*?#portal-entry \.room-top\{top:16vh;max-height:calc\(100% - 16vh - 56px\)\}/);
  assert.match(css, /@media \(min-width:641px\) and \(max-width:900px\)\{#portal-entry \.rows\.vis\{grid-template-columns:minmax\(96px,128px\) minmax\(0,1fr\) 6\.2em minmax\(96px,auto\)\}\}/);
  assert.doesNotMatch(css, /max-height:340px/, 'the very small window rule waits for a smaller minimum window (설계 검토 1차 9)');
});

/* ── 2단계 둘째 조각 첫 묶음(2단계_둘째조각_구현설계.md 10.2절) ── */
const block = head => { const at = css.indexOf(head + '{'); assert.ok(at >= 0, head); let depth = 0; for (let i = at + head.length; i < css.length; i++) { if (css[i] === '{') depth++; else if (css[i] === '}' && --depth === 0) return css.slice(at, i + 1); } return ''; };

test('room rows: the far action stands alone at the right end, rows of another kind keep a gap, and an armed delete reads red', () => {
  assert.match(css, /#portal-entry \.more-acts \.far\{margin-left:auto\}/);
  assert.match(css, /#portal-entry \.row\.gap\{margin-top:clamp\(14px,2\.6vh,26px\)\}/);
  assert.match(css, /#portal-entry \.quiet\.warn,#portal-entry \.quiet\.warn:hover:not\(:disabled\)\{color:#FF5D4F\}/);
  assert.match(css, /#portal-entry \.more-acts:not\(\.qa\) \.quiet\.warn\{border-color:currentColor;color:#FF5D4F\}/);
  assert.match(css, /#portal-entry \.quiet\[aria-disabled="true"\]\{opacity:\.42;cursor:default\}/);
  assert.match(css, /#portal-entry \.more-live:empty\{display:none\}/);
});

test('fact rows inside a row keep their date and value at least 4.5:1 on black', () => {
  const a = Number(/#portal-entry \.row\.sub \.when,#portal-entry \.row\.sub \.val\{color:rgba\(243,241,236,([.\d]+)\)\}/.exec(css)?.[1]);
  assert.ok(contrastOnBlack(a) >= 4.5, 'fact value ' + a + ' gives ' + contrastOnBlack(a).toFixed(2));
});

test('input fields sit in the row grid, and in a narrow window the field drops under its name with the hint on the left', () => {
  assert.match(css, /#portal-entry \.fld\{display:grid;grid-column:1 \/ -1;grid-template-columns:subgrid/);
  assert.match(css, /#portal-entry \.fld \.hint\{grid-column:3 \/ -1;justify-self:end;text-align:right/);
  const narrow = block('@media (max-width:640px)');
  assert.match(narrow, /#portal-entry \.fld\{grid-template-columns:minmax\(0,1fr\);row-gap:2px;padding:8px 0\}/);
  assert.match(narrow, /#portal-entry \.fld \.hint\{grid-column:1;justify-self:start;text-align:left\}/);
  assert.match(block('@media (max-height:620px) and (min-width:641px)'), /#portal-entry \.room \.up\{margin-bottom:10px\}/);
});

test('the account room is a top room like the two Solio rooms', () => {
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(view, /class="room room-top room-aside"/);
  assert.doesNotMatch(css, /\.room\[data-room\^="solio"\]/, 'the top room rules follow the class, not the room name');
  assert.match(block('@media (min-width:641px)'), /#portal-entry \.room-top\{top:clamp\(92px,21vh,196px\);transform:none/);
});

/* ── 2단계 둘째 조각 둘째 묶음: 모델별 토큰 줄과 내 계정 방 ── */
test('the learning switch lights only when on, and the deletion confirm group is one left line with a quiet question focus', () => {
  assert.match(css, /#portal-entry \.quiet\[aria-checked="true"\]\{color:var\(--paper\)\}/);
  assert.match(css, /#portal-entry \.quiet\[aria-checked="false"\]\{font-weight:500;color:var\(--dim\)\}/);
  assert.match(css, /#portal-entry \.confirm\{display:grid;grid-column:1 \/ -1;[^}]*border-left:1px solid rgba\(243,241,236,\.34\)\}/);
  assert.match(css, /#portal-entry \.confirm \[data-ask-q\]:focus\{outline:none\}/);
});

test('a long name in 내 계정 is cut short instead of covering the next cell, and a lone button in the subscriptions room sits under the sentence', () => {
  assert.match(css, /#portal-entry \.room\[data-room="account"\] button\.row \.val\{min-width:0;overflow:hidden;text-overflow:ellipsis\}/);
  assert.match(css, /#portal-entry \.room\[data-room="solio"\] \.read:has\(> \[data-read\]:empty\)\{justify-content:flex-start\}/);
  assert.match(css, /#portal-entry \.room\[data-room="solio"\] \.read > \[data-read\]:empty\{display:none\}/);
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(view, /const ASIDE_NAMES = Object\.freeze\(\['manage', 'account', 'settings', 'pc'\]\);/, 'the account, settings and 「이 PC에 맞춘 것」 rooms share the top room markup');
});

test('0.5.2 공개 검수 B2: below 640px the office rows keep the 16px gap between name and status, as the other rows do', () => {
  const narrow = /@media \(max-width:640px\)\{[\s\S]*?\r?\n\}\r?\n/.exec(css)?.[0] || '';
  assert.match(narrow, /#portal-entry \.rows\.off \.row\{column-gap:16px\}/, 'the narrow rule restates the gap after .rows.off .row{column-gap:normal}');
  assert.ok(css.indexOf('#portal-entry .rows.off .row{column-gap:normal}') < css.indexOf('#portal-entry .rows.off .row{column-gap:16px}'), 'and comes after it');
});

test('손볼 상태는 주황(12-03 유호님): 색은 변수 하나이고, 줄 가운데 글 · 칸 머리 문장 · 구독 안쪽의 손볼 계정 줄이 그 색을 쓴다', () => {
  assert.match(css, /--fix:#FF9F43;/);
  assert.match(css, /#portal-entry \.row\.fix \.mid,[^{]*\{color:var\(--fix\)\}/);
  assert.match(css, /#portal-entry \.more-say\.fix,#portal-entry \.more-fix,#portal-entry \.more-in \.row\.sub\.fix \.val\{color:var\(--fix\)\}/);
  assert.match(css, /#portal-entry \.b-fix \.b-note\{color:var\(--fix\)\}/);
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(view, /b\.classList\.toggle\('fix', !!r\.fix\);/);
  assert.match(view, /el\('p', b === 'fix' \? 'more-say fix' : 'more-say', a\)/);
  assert.match(view, /el\('div', a\.fix \? 'row sub fix' : 'row sub'\)/);
});

test('계정 관리 줄 끝 「지우기」(설계 검토 solio-subs-fix-20261203): 경고 줄은 비었을 때 숨고, 칸이 덮은 지우기는 내리며, 640px 아래는 두 열이다', () => {
  assert.match(css, /#portal-entry \.room\[data-room="manage"\] \.rows > \.row-del-warn:not\(:empty\)\{display:block;grid-column:1 \/ -1;/);
  assert.match(css, /button\.row\.opened \+ \.more \+ \.row-del\{visibility:hidden\}/);
  assert.match(css, /button\.row\.opened \+ \.more \+ \.row-del \+ \.row-del-warn\{display:none\}/, 'the warning line leaves no gap under an open panel (카본 A5)');
  assert.doesNotMatch(css, /button\.row\.opened \+ \.more \+ \.row-del,\s*#portal-entry \.room\[data-room="manage"\] \.rows > \.row-del:hover/, 'an open panel no longer lights the covered button');
  const at = css.lastIndexOf('@media (max-width:640px){');
  const narrow = css.slice(at, css.indexOf('\n}', at));
  assert.match(narrow, /#portal-entry \.room\[data-room="manage"\] \.rows\{grid-template-columns:minmax\(0,1fr\) auto\}/);
  assert.match(narrow, /#portal-entry \.room\[data-room="manage"\] \.rows > \.row-del\{grid-column:2\}/);
  assert.ok(at > css.indexOf('#portal-entry .room[data-room="manage"] .rows{position:relative;grid-template-columns:'), 'the narrow rule comes after the five-column rule');
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(view, /d\.setAttribute\('aria-describedby', w\.id\)/);
  assert.match(view, /\[data-orb-act="rsi-revert"\],\[data-room-act="remove"\]/, 'a held Enter does not repeat into the second press');
});

test('계정 관리 칸(GPT solio-subs-fix-20261203): 칸 밖으로 초점이 가면 접고, 창 크기가 바뀌면 다시 세우고, 숨은 줄의 칸을 닫으면 머리 단추로 초점을 돌려주고, 터치 화면은 지우기를 보인다', () => {
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(view, /box\.addEventListener\('focusin', onManageFocus\)/);
  assert.match(view, /if \(m\.contains\(t\) \|\| t === b\) continue;\s*setMore\(b, false\);/);
  assert.match(view, /panelWin\?\.addEventListener\?\.\('resize', onPanelResize\)/);
  assert.match(view, /panelWin\?\.removeEventListener\?\.\('resize', onPanelResize\)/);
  assert.match(view, /return hid \? rb\.closest\('\.room'\)\?\.querySelector\('\[data-aside-go\]:not\(\[hidden\]\)'\) \|\| rb : rb;/);
  assert.match(view, /const back = moreHome\(rb\);/, 'the 닫기 button uses the same home');
  assert.match(view, /const lab = r\.delName \|\|/);
  assert.match(css, /@media \(hover:none\)\{#portal-entry \.room\[data-room="manage"\] \.rows > \.row-del\{opacity:1\}\}/);
});

// Fable solio-subs-fix-20261203 F1: 닫힌 오른쪽 칸은 높이 · 여백 · 테두리를 갖지 않아 방의 스크롤 길이를 늘리지 않는다
test('계정 관리의 닫힌 오른쪽 칸은 자리를 갖지 않는다(Fable F1): 높이 0 · 넘침 숨김 · 여백과 테두리 0 · 누름 없음, 바탕 칸 규칙보다 뒤', () => {
  const rule = css.match(/#portal-entry \.room\[data-room="manage"\] \.rows > \.more:not\(\.open\)\{([^}]*)\}/);
  assert.ok(rule, 'the closed-panel rule is there');
  for (const d of ['height:0', 'overflow:hidden', 'padding:0', 'border-width:0', 'pointer-events:none']) assert.ok(rule[1].split(';').includes(d), d);
  const base = css.indexOf('#portal-entry .room[data-room="manage"] .rows > .more{position:absolute;');
  assert.ok(base >= 0 && base < rule.index, 'it comes after the base panel rule so it wins');
  assert.doesNotMatch(css, /\.rows > \.more\.open\{[^}]*height:0/, 'the open panel keeps its height');
});

// Fable F2 · F3 · F4: 줄 끝 「지우기」의 강조는 묻는 동안(delArmed)만, 접혀 있던 줄은 물음을 거두지 않음, 좁은 폭과 Esc의 초점
test('줄 끝 「지우기」와 칸의 초점(Fable F2 · F3 · F4)', () => {
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(view, /d\.classList\.toggle\('warn', !!r\.delArmed\);/, 'only an armed row lights its row-end button (F2)');
  assert.doesNotMatch(view, /d\.classList\.toggle\('warn', !!r\.delWarn\)/);
  assert.match(view, /if \(!on && was && more\.querySelector\('\.quiet\.warn'\)\) disarmRow\(b\);/, 'an already folded row is not disarmed (F3)');
  assert.match(view, /restoringVis = true; try \{ \(rb \? moreHome\(rb\) : null\)\?\.focus/, 'Esc sends the focus home like 닫기 (F4)');
  assert.match(view, /const narrowPanel = \(\) => \{ try \{ return win\.matchMedia\?\.\('\(max-width: 640px\)'\)/);
  assert.match(view, /openVis\(keyed, true\); showRow\(keyed\); focusIntoPanel\(keyed\);/, 'a narrow panel takes the focus when opened (F4)');
  assert.match(view, /if \(t === b && narrowPanel\(\) && event\.relatedTarget && m\.contains\(event\.relatedTarget\)\) \{ setMore\(b, false\); continue; \}/, 'Shift+Tab out of a narrow panel uncovers the row (F4)');
  const at = css.lastIndexOf('@media (max-width:640px){');
  assert.match(css.slice(at, css.indexOf('\n}', at)), /\.rows > \.more\{width:100%\}/, 'the 640px rule the view mirrors');
});

// 오프닝 셔터(2026-12-15 J 아키텍처 셔터). 창 전체를 덮어 그려도 누름은 아래로 지나가고, 움직임을 줄인 설정에서는 앱 층이 다가오지 않는다
test('the opening shutter canvas covers the whole window and lets every press through', () => {
  const rule = /#portal-entry \.orb-sig\{([^}]*)\}/.exec(css)?.[1] || '';
  assert.match(rule, /position:absolute/);
  assert.match(rule, /inset:0/);
  assert.match(rule, /z-index:12/);
  assert.match(rule, /pointer-events:none/);
  assert.doesNotMatch(rule, /translate\(-50%/, 'no longer a small centred mark');
});

// 앱 층 전체를 줄이면 .here-orb가 가운데로 당겨져 WebGL 구가 SOLIO 글자와 겹쳐 그려졌다(12-15 Electron 캡처)
test('only the body settles from .965 while the shutter opens: the top-left orb and the fan stay put, and reduced motion turns it off', () => {
  assert.match(css, /@keyframes orb-shutter-settle\{from\{scale:\.965\}to\{scale:1\}\}/);
  assert.doesNotMatch(css, /orb-shutter-settle\{[^}]*transform/, 'the separate scale property keeps .room translateY');
  const anim = [...css.matchAll(/([^{}]+)\{([^{}]*animation:orb-shutter-settle[^{}]*)\}/g)];
  assert.equal(anim.length, 1);
  assert.equal(anim[0][1].trim(), '#portal-entry .orb-stage[data-shutter="open"] [data-layer="app"] > :not(.here):not(.fan)');
  assert.match(anim[0][2], /transform-origin/);
  assert.doesNotMatch(anim[0][2], /(?:^|;)\s*transform\s*:|filter|blur/);
  const bare = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{[^{}]*\}/g)].map(m => m[1].trim()).filter(s => /data-shutter="open"\] \[data-layer="app"\]$/.test(s));
  assert.deepEqual(bare, [], 'nothing scales the whole app layer, so .here-orb is not pulled inward');
  const sel = '#portal-entry .orb-stage[data-shutter="open"] [data-layer="app"] > :not(.here):not(.fan){animation:none;scale:1}';
  assert.ok(css.includes('@media (prefers-reduced-motion:reduce){' + sel + '}'), 'reduced motion in the system setting');
  assert.ok(css.includes('html[data-motion="reduced"] ' + sel), 'reduced motion in the app setting');
});

test('the shutter work keeps the top-left orb without an outside ring (12-14)', () => {
  assert.equal(css.split('#portal-entry .here-orb:focus,#portal-entry .here-orb:focus-visible{outline:none}').length, 2);
});

/* ── 안쪽 전환(2026-12-15): 방 이동, 하위 탭 줄, 점검 완료, 시트 개방이 오프닝의 1px · 미세 원근 결을 따른다 ── */
const listCss = fs.readFileSync(new URL('../renderer/solio-today-list.css', import.meta.url), 'utf8');
const bareRules = src => [...src.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] }));
const keyframesOf = (src, name) => new RegExp(`@keyframes ${name}\\{((?:[^{}]*\\{[^{}]*\\})+)\\}`).exec(src)?.[1] || '';

test('room entry is quick and uses separate translate and scale, so the room keeps its translateY(-50%) and the top-left orb never moves', () => {
  assert.ok(css.includes('#portal-entry .room.enter > *{animation:orb-room-up .38s cubic-bezier(.22,1,.36,1) both}'));
  for (const [n, d] of [[2, '.035s'], [3, '.07s'], [4, '.105s'], [5, '.14s']]) assert.ok(css.includes(`#portal-entry .room.enter > :nth-child(${n}){animation-delay:${d}}`), `child ${n}`);
  const k = keyframesOf(css, 'orb-room-up');
  assert.match(k, /from\{opacity:0;translate:0 7px;scale:\.992\}/);
  assert.match(k, /to\{opacity:1;translate:0 0;scale:1\}/);
  for (const name of ['orb-room-up', 'orb-subnav-in']) assert.doesNotMatch(keyframesOf(css, name), /transform/, name + ' must not overwrite transform');
  // 방의 세로 가운데 맞춤은 그대로다
  assert.match(css, /#portal-entry \.room\{[^}]*transform:translateY\(-50%\)/);
  // 새 전환은 .here에 닿지 않는다
  for (const r of bareRules(css)) if (/orb-room-up|orb-subnav-in/.test(r.body)) assert.doesNotMatch(r.sel, /\.here(?![\w-])/, r.sel);
  // 오프닝 착지 규칙과 구 바깥 테두리 금지는 그대로다
  assert.ok(css.includes('#portal-entry .orb-stage[data-shutter="open"] [data-layer="app"] > :not(.here):not(.fan){transform-origin:50% 48%;animation:orb-shutter-settle .52s cubic-bezier(.2,.8,.2,1) both}'));
});

test('the sub tab bar settles down 4px once when it appears, without changing its place, height or overflow', () => {
  assert.ok(css.includes('#portal-entry .office-subnav.enter{animation:orb-subnav-in .22s cubic-bezier(.22,1,.36,1) both}'));
  assert.match(keyframesOf(css, 'orb-subnav-in'), /from\{opacity:0;translate:0 -4px\}to\{opacity:1;translate:0 0\}/);
  const body = bareRules(css).find(r => r.sel === '#portal-entry .office-subnav.enter').body;
  assert.doesNotMatch(body, /height|overflow|position|top|margin|padding/);
});

test('reduced motion turns off room entry and the sub tab bar entry in both the media query and data-motion', () => {
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{[^@]*#portal-entry \.room\.enter > \*,#portal-entry \.office-subnav\.enter\{animation:none\}/);
  assert.ok(css.includes('html[data-motion="reduced"] #portal-entry .room.enter > *,html[data-motion="reduced"] #portal-entry .office-subnav.enter{animation:none}'));
});

test('the sweep-done transition runs only under data-just-done, with clip-path, opacity and translate, one thin sheen and no glow', () => {
  const jd = bareRules(listCss).filter(r => r.sel.includes('[data-just-done="1"]') && !/reduced/.test(r.sel));
  assert.ok(jd.length >= 6, 'just-done rules are found');
  assert.match(keyframesOf(listCss, 'tlSay'), /from\{opacity:0;translate:0 5px;clip-path:inset\(0 0 100% 0\)\}to\{opacity:1;translate:0 0;clip-path:inset\(-4% -2% -6% -2%\)\}/);
  assert.match(keyframesOf(listCss, 'tlRow'), /from\{opacity:0;translate:0 8px\}to\{opacity:1;translate:0 0\}/);
  assert.ok(listCss.includes('.tl[data-just-done="1"] .t-say .l1{animation:tlSay .26s'));
  assert.ok(listCss.includes('.tl[data-just-done="1"] .t-say .l2{animation:tlSay .28s var(--tl-ease) .065s both}'));
  for (const [n, d] of [['2', '.045s'], ['3', '.09s'], ['n+4', '.135s']]) assert.ok(listCss.includes(`.tl[data-just-done="1"] .t-item:not(.leave):nth-child(${n}){animation-delay:${d}}`), `row ${n}`);
  // 노란 단추의 빛 띠는 완료 순간에만 서고 41도 · .26 흰빛 한 줄이다. 평소 규칙에는 ::after가 없다
  const sheen = jd.find(r => r.sel.endsWith('.btn.go::after'));
  assert.ok(sheen && /linear-gradient\(41deg,transparent 38%,rgba\(255,255,255,\.26\) 50%,transparent 62%\)/.test(sheen.body) && /animation:tlSheen \.38s/.test(sheen.body));
  assert.equal(bareRules(listCss).filter(r => /\.btn\.go::after/.test(r.sel) && !r.sel.includes('[data-just-done="1"]')).length, 0);
  // 키프레임은 transform · filter · 그림자를 쓰지 않는다(전체 흐림, 발광 없음)
  for (const name of ['tlSay', 'tlRow', 'tlSheen']) assert.doesNotMatch(keyframesOf(listCss, name), /transform|filter|shadow|blur|rotate/, name);
  for (const r of jd) assert.doesNotMatch(r.body, /blur|filter|box-shadow|text-shadow|rotate/, r.sel);
});

test('reduced motion stops the sweep-done animations of the list in both the media query and data-motion', () => {
  assert.match(listCss, /@media \(prefers-reduced-motion:reduce\)\{\s*#portal-entry \.room-list \.tl \*,#portal-entry \.room-list \.tl \*::before,#portal-entry \.room-list \.tl \*::after\{animation:none!important;transition:none!important\}/);
  assert.ok(listCss.includes('html[data-motion="reduced"] #portal-entry .room-list .tl *,html[data-motion="reduced"] #portal-entry .room-list .tl *::before,html[data-motion="reduced"] #portal-entry .room-list .tl *::after{animation:none!important;transition:none!important}'));
  // 옛 오늘 시트와 그 묶음 시트는 한 목록 판 2에서 걷었다
  assert.equal(fs.existsSync(new URL('../renderer/solio-today-oneclick.css', import.meta.url)), false);
});

test('the face view answers a finished sweep once with the done sound and a cancellable gaze, and opens the sub bar and 더 보기 with the same quiet entry', () => {
  const src = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  // 한 목록(2026-12-15): 오늘이 앞에 있는 동안 돌던 장면이 멎은 장면으로 바뀌는 한 번만 답한다. 오늘을 떠났다 오면 다시 센다
  assert.ok(src.includes("if (sc && listPhase === 'running' && sc.phase === 'idle') handleTodaySweepDone(sc.count);\n    listPhase = sc ? sc.phase : '';"));
  const fn = /function handleTodaySweepDone\(warnCount\) \{([\s\S]*?)\n  \}\n/.exec(src)?.[1] || '';
  assert.ok(fn.includes("if (disposed || scene?.layer !== 'app' || scene?.mode !== 'app' || lastAside || fanShown()) return;"));
  assert.ok(fn.indexOf('sound.done?.()') < fn.indexOf('if (reduced()) return;'), 'the sound follows its own setting; only the gaze follows reduced motion');
  assert.ok(fn.includes('root.querySelector?.(LIST_GO)') && src.includes("const LIST_GO = '.room-list .btn.go, .room-list .f-go.go';"), 'the gaze goes to the one yellow button');
  assert.ok(fn.includes('gen === motionGen') && fn.includes('gazeTimers'), 'timers live with the arrival gaze so pointer, move, dive, settle and dispose clear them');
  // 방을 옮기면 바로 거둔다
  assert.match(src, /if \(prog !== lastProg\) \{\s*\/\/[^\n]*\n\s*cancelSweepGaze\(\);/);
  // 하위 탭 줄은 숨었다가 설 때만, 움직임을 줄이지 않았을 때만 enter를 단다
  assert.ok(src.includes("if (wasHidden) {\n      subnavEl.classList.remove('enter');\n      if (!reduced()) { void subnavEl.offsetWidth; subnavEl.classList.add('enter'); }"));
  // 더 보기는 시트가 아니라 제 방이다(한 목록 4-3). 다른 방과 같은 들어오는 움직임(.room.enter)을 쓴다
  assert.ok(src.includes("prog === 'more' ? moreRoom"));
  assert.doesNotMatch(src, /moreEl\b|sheetEnter/);
  const disposeFn = /\n    dispose\(\) \{([\s\S]*?)\n    \},?\n/.exec(src)?.[1] || '';
  assert.match(disposeFn, /clearArriveFx\(\);/, 'dispose clears the gaze timers');
});

test('Ctrl K palette opens on the same 1px grain: per-property translate and scale with opacity, only under data-cmdk-enter, off when motion is reduced, and the face passes reduced (2026-12-15)', () => {
  const hub = fs.readFileSync(new URL('../renderer/solio-oneclick-hub.css', import.meta.url), 'utf8');
  const kf = name => new RegExp(`@keyframes ${name}\\{((?:[^{}]*\\{[^{}]*\\})+)\\}`).exec(hub)?.[1] || '';
  assert.equal(kf('cmdk-bg-in'), 'from{opacity:0}to{opacity:1}');
  assert.equal(kf('cmdk-panel-in'), 'from{opacity:0;translate:0 -8px;scale:.984}to{opacity:1;translate:0 0;scale:1}');
  assert.equal(kf('cmdk-row-in'), 'from{opacity:0;translate:0 4px}to{opacity:1;translate:0 0}');
  for (const k of ['cmdk-bg-in', 'cmdk-panel-in', 'cmdk-row-in']) assert.doesNotMatch(kf(k), /transform|rotate|filter|box-shadow/, k);
  assert.ok(hub.includes('#portal-entry .cmdk[data-cmdk-enter="1"]{animation:cmdk-bg-in .16s ease-out both}'));
  assert.ok(hub.includes('#portal-entry .cmdk[data-cmdk-enter="1"] .cmdk-panel{transform-origin:50% 0%;animation:cmdk-panel-in .22s cubic-bezier(.22,1,.36,1) both}'));
  assert.ok(hub.includes('#portal-entry .cmdk[data-cmdk-enter="1"] .cmdk-item{animation:cmdk-row-in .18s cubic-bezier(.22,1,.36,1) both}'));
  ['.018s', '.036s', '.054s', '.072s', '.09s'].forEach((d, i) => assert.ok(hub.includes(`#portal-entry .cmdk[data-cmdk-enter="1"] .cmdk-item:nth-child(${i + 2}){animation-delay:${d}}`), d));
  // 7번째 이후 줄도 1번째 줄과 함께 먼저 켜지지 않게 마지막 자리(108ms)에 선다(카본 A3)
  assert.ok(hub.includes('#portal-entry .cmdk[data-cmdk-enter="1"] .cmdk-item:nth-child(n+7){animation-delay:.108s}'));
  // 열림 애니메이션은 data-cmdk-enter 아래에만 있다
  for (const m of hub.matchAll(/([^{}]+)\{[^{}]*animation:cmdk-[a-z-]+/g)) assert.match(m[1], /\.cmdk\[data-cmdk-enter="1"\]/, m[1]);
  assert.match(hub, /#portal-entry \.cmdk-item\{[^}]*transition:background-color \.14s ease\}/);
  const off = '#portal-entry .cmdk[data-cmdk-enter="1"],#portal-entry .cmdk[data-cmdk-enter="1"] .cmdk-panel,#portal-entry .cmdk[data-cmdk-enter="1"] .cmdk-item{animation:none!important}';
  assert.ok(hub.includes(`@media (prefers-reduced-motion:reduce){${off}#portal-entry .cmdk-item{transition:none}}`));
  assert.ok(hub.includes('html[data-motion="reduced"] #portal-entry .cmdk[data-cmdk-enter="1"],html[data-motion="reduced"] #portal-entry .cmdk[data-cmdk-enter="1"] .cmdk-panel,html[data-motion="reduced"] #portal-entry .cmdk[data-cmdk-enter="1"] .cmdk-item{animation:none!important}'));
  assert.ok(hub.includes('html[data-motion="reduced"] #portal-entry .cmdk-item{transition:none}'));
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  const call = /createCommandPaletteView\(pkEl, \{([\s\S]*?)\}\);/.exec(view)?.[1] || '';
  assert.match(call, /reduced: \(\) => reduced\(\)/);
});

test('SOLIO space fan: a 1px left guide on the rooms, a short perspective slide in quick steps, and the reduced-motion shortcuts kept (2026-12-15)', () => {
  assert.match(css, /#portal-entry \.fan-rooms\{[^}]*padding:0 0 0 16px;border-left:1px solid rgba\(243,241,236,\.16\);/);
  const shut = 'opacity:0;translate:-10px 0;scale:.992;transition:opacity .14s ease,translate .14s ease,scale .14s ease}';
  const open = '{opacity:1;translate:0 0;scale:1;transition:opacity .26s ease calc(60ms + var(--k) * 38ms),translate .36s cubic-bezier(.22,1,.36,1) calc(60ms + var(--k) * 38ms),scale .36s cubic-bezier(.22,1,.36,1) calc(60ms + var(--k) * 38ms)}';
  for (const sel of ['.fan-go', '.fan-foot', '.fan-rooms']) assert.match(css, new RegExp(`#portal-entry \\${sel}\\{[^}]*${shut.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), sel);
  assert.ok(css.includes('#portal-entry .orb-stage[data-fan] .fan-go,#portal-entry .orb-stage[data-fan] .fan-foot' + open));
  assert.ok(css.includes('#portal-entry .orb-stage[data-fan] .fan-rooms' + open));
  assert.doesNotMatch(css, /translateX\(-16px\)|calc\(110ms \+ var\(--k\) \* 60ms\)/);
  // 개별 translate·scale만 쓰고 복합 transform을 덮지 않는다(카본 A1)
  for (const sel of ['.fan-go', '.fan-foot', '.fan-rooms']) {
    for (const rule of css.match(new RegExp(`#portal-entry (?:\\.orb-stage\\[data-fan\\] )?\\${sel}\\{[^}]*\\}`, 'g')) || []) assert.doesNotMatch(rule, /(?:^|[{;])transform\s*:|transition:[^}]*transform/, sel);
  }
  assert.ok(css.includes('@media (prefers-reduced-motion:reduce){#portal-entry .fan-rooms{transition-duration:.01s !important;transition-delay:0s !important}}'));
  assert.ok(css.includes('html[data-motion="reduced"] #portal-entry .fan-rooms{transition-duration:.01s !important;transition-delay:0s !important}'));
  assert.ok(css.includes('#portal-entry .fan-go,#portal-entry .fan-foot,#portal-entry .room{transition-duration:.01s !important;transition-delay:0s !important}'));
  assert.ok(css.includes('html[data-motion="reduced"] #portal-entry .fan-go,html[data-motion="reduced"] #portal-entry .fan-foot,html[data-motion="reduced"] #portal-entry .room{transition-duration:.01s !important;transition-delay:0s !important}'));
});

// 기능 칸 끝의 화면 읽기용 숨은 줄(.sr)은 절대 위치라, 칸이 아니라 사무실 방의 넘침을 늘린다. 방이 overflow hidden이면 코드의 scrollIntoView가
// 그 넘침만큼 방 칸을 굴려 머리 줄이 위로 사라지고, 손님은 휠로 되돌릴 수 없다. 방은 스크롤하지 않는 칸이니 clip으로 자른다(12-17)
test('the stage clips its overflow, so bringing a field into view can never push the title bar and the place tabs out of the window', () => {
  assert.match(css, /#portal-entry \.orb-stage\{position:relative;height:100%;min-height:0;overflow:clip;/);
  assert.doesNotMatch(css, /#portal-entry \.orb-stage\{[^}]*overflow:hidden/);
});
test('the office room clips its overflow, so code bringing a button into view can never scroll the room itself', () => {
  assert.match(css, /#portal-entry \.room-office\{container:ofc \/ size;overflow:clip;padding-bottom:0\}/);
  assert.doesNotMatch(css, /#portal-entry \.room-office\{[^}]*overflow:hidden/);
});

// 오픈소스 맡기기 칸은 가운데 맞춤이라, 실패 글 한 줄이 새로 생기면 칸이 커지며 「맡기기」가 그 반인 15px 내려갔다.
// 칸 안의 결과 글 자리는 비어 있어도 한 줄을 지킨다(12-17)
test('the open source plan dialog keeps one line for its result text, so its buttons stay put when a failure appears', () => {
  assert.ok(css.includes('#portal-entry .oss-dlg .oss-tell[data-oss-keep]{min-height:1.5em}'));
  assert.match(css, /#portal-entry \.oss-tell\{margin:10px 0 0;font:400 13\.5px\/1\.5 /, 'one line is 1.5em of the result text');
});
