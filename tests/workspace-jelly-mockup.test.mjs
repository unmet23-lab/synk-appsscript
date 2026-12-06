// 정본 워크스페이스 젤리 유리 시안(docs/디자인/워크스페이스_젤리글래스_20261204) 계약 시험(12-06 안 C + 종이·검정 2종 + 입구 노랑).
// 회사 배포 번들 밖의 시안 파일을 검증하므로 engagement/company/ 밖(tests/)에 둔다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = rel => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');

test('the approved draft: colour dots do not steal clicks, night panels stay dark, the island never covers the capsule bar', () => {
  const dir = '../docs/디자인/워크스페이스_젤리글래스_20261204/';
  const app = read(dir + '앱.js'), sheet = read(dir + '앱.css').replace(/\/\*[\s\S]*?\*\//g, ''), view = read(dir + '보기.js');
  assert.match(app, /const rmDot = id => `<i class="rm-dot" data-rm-c="\$\{id\}"/, 'room dots use data-rm-c');
  assert.ok(app.includes('[data-back],button.room[data-room],[data-leave]'), 'the click delegate only takes room buttons');
  assert.ok(app.includes("else if (t.matches('button.room[data-room]')) pickRoom(t.dataset.room);"));
  assert.match(app, /const under = \(keep \? keep === 'under' : home\) && free >= 56;/, 'the island goes under the card only with 56px free');
  assert.ok(app.includes('<b>${esc(roomOf(it).name)}</b><span class="fanc-lines" aria-hidden="true"><i></i><i></i></span>'));
  assert.ok(sheet.includes('.fan .fanc .fanc-lines{margin-top:auto;display:grid;gap:6px;width:100%}'));
  assert.match(sheet, /\[data-mat="milk"\]\[data-bg="night"\]\{[^}]*--m-top:rgba\(34,37,45,\.95\);--m-bot:rgba\(24,26,33,\.92\)\}/);
  assert.match(sheet, /\[data-mat="milk"\]\[data-bg="night"\] \.card\.mk\{box-shadow:/);
  assert.ok(sheet.includes('[data-bg="night"] .deck-empty.wallet .de-tx{'), 'night wallet pocket stays dark');
  for (const sel of ['[data-bg="night"] .tag .plate{', '[data-bg="night"] .prow,', '[data-bg="night"] .sheet .field input,[data-bg="night"] .sheet .field textarea{', '[data-bg="night"] .tag .tasks .chip', '[data-bg="night"] .tag .ask{', '[data-bg="night"] .tag .me-tag{background:#FED027;color:#141414}'])
    assert.ok(sheet.includes(sel), 'night people screen: ' + sel);
  assert.ok(sheet.includes('[data-bg="night"] .people.with-sheet .tag:not(.sel):not(.out),[data-bg="night"] .people.with-sheet .prow:not(.sel){filter:none;opacity:.72}'));
  assert.doesNotMatch(view, /블렌더|오브제/, 'the reference notes point at no 3D objects');
});
