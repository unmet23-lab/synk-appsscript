// 쓰다 만 글을 알아보는 지킴이(renderer/typed-drafts.mjs). 방의 화면을 작은 문서에 세우고 사람이 치고 누르는 차례대로 물어본다.
// 여기서 있음을 없음으로 잘못 답하면 조용한 업데이트가 쓰던 글을 지우고, 없음을 있음으로 답하면 새 판이 그만큼 미뤄진다
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
import { createTypedDrafts } from '../renderer/typed-drafts.mjs';
import { createEmployeeRulesView } from '../renderer/office-employee-rules-view.mjs';
import { createEmployeeRulesRoom } from '../renderer/office-employee-rules-room.mjs';
import { createAutoReplyRoom } from '../renderer/office-auto-reply-room.mjs';
import { createAutoReplyView } from '../renderer/office-auto-reply-view.mjs';
import { REPLY_TONES } from '../renderer/office-auto-reply-model.mjs';

const MIN = 60 * 1000, HOUR = 60 * MIN;
const LETTER = '토요일 오후 3시에 딸기 케이크 1호 두 개 부탁드려요.';

function desk(html) {
  const { window, document } = createMiniWindow();
  document.body.innerHTML = html;
  const clock = { at: 1_000_000 }, typed = createTypedDrafts({ doc: document, now: () => clock.at });
  const $ = selector => { const el = document.querySelector(selector); assert.ok(el, `${selector} 마디가 있다`); return el; };
  // 사람이 낸 사건은 isTrusted가 참이다. 작은 문서는 늘 거짓으로 만들어, 사람이 낸 것만 참으로 바꾼다
  const fire = (target, type, init = {}, trusted = true) => {
    const event = new (type === 'keydown' ? window.KeyboardEvent : window.MouseEvent)(type, { bubbles: true, cancelable: true, ...init });
    event.isTrusted = trusted;
    (typeof target === 'string' ? $(target) : target).dispatchEvent(event);
  };
  const type = (selector, text, trusted = true) => { const el = $(selector); el.focus(); fire(el, 'beforeinput', {}, trusted); el.value = text; fire(el, 'input', {}, trusted); };
  const pending = () => { const answer = typed.pending(); assert.equal(typeof answer, 'boolean', '참과 거짓만 답한다'); assert.deepEqual(window.__errors, []); return answer; };
  return { window, document, clock, typed, $, fire, type, pending, click: selector => fire(selector, 'click'), later: ms => { clock.at += ms; } };
}

const QUOTE = `<nav class="places"><button data-orb-arg="oneclick">오늘</button><button data-orb-arg="setup">내 가게</button></nav>
  <section class="room room-work"><div role="tablist"><button role="tab" aria-selected="true">주문</button><button role="tab" aria-selected="false" id="money">돈</button></div>
  <input type="search" data-f="s|q" placeholder="주문 찾기"><div class="wk-detail"><label>문의<textarea data-f="q:new|text"></textarea></label><label>품목<input type="text" data-f="q:new|item"></label>
  <label>수량<input type="text" data-f="q:new|count" value="1"></label><button id="more" aria-expanded="false">할인, 조건, 시안 더 적기</button><button id="make">견적 만들기</button><button id="drop">모두 비우기</button></div></section>`;

test('쳐 넣은 글이 칸에 남아 있으면 있음이고, 지우거나 처음 글로 돌려놓으면 없음이다', () => {
  const d = desk(QUOTE);
  assert.equal(d.pending(), false, '아무것도 치지 않았다');
  d.$('[data-f="q:new|text"]').focus();
  assert.equal(d.pending(), false, '칸을 누르기만 했다');
  d.type('[data-f="q:new|text"]', LETTER);
  assert.equal(d.pending(), true);
  d.type('[data-f="q:new|text"]', '');
  assert.equal(d.pending(), false, '다 지웠다');
  d.type('[data-f="q:new|count"]', '3');
  assert.equal(d.pending(), true);
  d.type('[data-f="q:new|count"]', '1');
  assert.equal(d.pending(), false, '처음 있던 글과 같다');
});

test('방이 화면을 다시 그려 새 마디가 되어도 같은 글이 남아 있으면 있음이다', () => {
  const d = desk('<section class="room room-design"><div id="host"><input id="sdz-f-oneLiner" value="작은 가게"></div></section>');
  d.type('#sdz-f-oneLiner', '동네에서 매일 굽는 케이크 가게');
  const paint = (id, text) => { d.$('#host').innerHTML = `<input id="${id}">`; d.$('#host input').value = text; };
  paint('sdz-f-oneLiner', '동네에서 매일 굽는 케이크 가게');
  assert.equal(d.pending(), true, '이름표가 같은 새 마디');
  paint('orb-fld-81', '동네에서 매일 굽는 케이크 가게');
  assert.equal(d.pending(), true, '이름표까지 바뀌었어도 같은 글이 있다');
  paint('sdz-f-oneLiner', '작은 가게');
  assert.equal(d.pending(), false, '처음 글로 돌아왔다');
});

test('숫자 칸이 쉼표를 넣거나 글의 빈칸을 다듬어도 같은 글로 본다', () => {
  const d = desk('<section class="room"><div id="host"><input id="a" value="42000"></div></section>');
  d.type('#a', '42000 ');
  d.$('#a').value = '42,000';
  assert.equal(d.pending(), false);
  d.type('#a', '43000');
  d.$('#a').value = '43,000';
  assert.equal(d.pending(), true);
});

test('보내서 칸이 비거나, 글을 끝맺는 단추를 눌러 칸이 사라지면 없음이다', () => {
  const sent = desk(QUOTE);
  sent.type('[data-f="q:new|text"]', LETTER);
  sent.click('#make');
  assert.equal(sent.pending(), true, '아직 만들어지지 않았다');
  sent.$('[data-f="q:new|text"]').value = '';
  assert.equal(sent.pending(), false, '칸이 비었다');

  for (const [button, say] of [['#make', '만들어서'], ['#drop', '버려서']]) {
    const d = desk(QUOTE);
    d.type('[data-f="q:new|text"]', LETTER); d.type('[data-f="q:new|item"]', '딸기 케이크 1호');
    d.click(button);
    d.$('.wk-detail').innerHTML = '<h2>이지은 님 주문</h2>';
    assert.equal(d.pending(), false, `${say} 사라졌다`);
  }
});

test('저장한 글이 칸에 그대로 남는 화면은 저장 단추가 꺼지면 없음이고, 저장하지 못했거나 이어 치면 있음이다', () => {
  const html = '<section class="room room-design"><div id="tools"><button data-act="canon-markdown">마크다운으로 저장</button><button data-act="canon-save" disabled>저장하기</button></div><div id="host"><textarea id="sdz-f-problem"></textarea></div></section>';
  const paint = (d, dirty) => {
    const text = d.$('#sdz-f-problem').value;
    d.$('#tools').innerHTML = `<button data-act="canon-markdown">마크다운으로 저장</button><button data-act="canon-save"${dirty ? '' : ' disabled'}>저장하기</button>`;
    d.$('#host').innerHTML = '<textarea id="sdz-f-problem"></textarea>'; d.$('#sdz-f-problem').value = text;
  };
  const d = desk(html);
  d.type('#sdz-f-problem', '하루 만에 받을 곳이 없습니다'); paint(d, true);
  assert.equal(d.pending(), true, '저장 단추가 켜진 채다');
  d.click('[data-act="canon-markdown"]'); d.later(10 * MIN);
  assert.equal(d.pending(), true, '파일로 내려받은 것은 저장이 아니다');
  d.click('[data-act="canon-save"]'); paint(d, false);
  assert.equal(d.pending(), true, '아직 저장하는 중일 수 있다');
  d.later(4000);
  assert.equal(d.pending(), false, '저장했다');
  d.type('#sdz-f-problem', '하루 만에 받을 곳이 없습니다. 그래서'); paint(d, true);
  assert.equal(d.pending(), true, '저장한 뒤 이어 썼다');

  const failed = desk(html);
  failed.type('#sdz-f-problem', '하루 만에 받을 곳이 없습니다'); paint(failed, true);
  failed.click('[data-act="canon-save"]'); paint(failed, false); failed.later(1000); paint(failed, true); failed.later(MIN);
  assert.equal(failed.pending(), true, '저장하지 못해 단추가 다시 켜졌다');
});

test('저장한 뒤에도 글과 단추가 그대로인 칸은 방이 적어 둔 저장된 글(data-d)과 같아지면 없음이다', () => {
  const box = '[data-f="name"]', html = saved => `<input type="text" data-f="name" data-d="${saved}"><button id="save">저장</button>`;
  const d = desk(`<section class="room"><div id="host">${html('김하늘')}</div></section>`);
  const paint = saved => { const text = d.$(box).value; d.$('#host').innerHTML = html(saved); d.$(box).value = text; d.later(MIN); };
  d.$(box).value = '김하늘'; d.type(box, '하늘 공방');
  assert.equal(d.pending(), true);
  d.click('#save'); paint('김하늘');
  assert.equal(d.pending(), true, '저장하지 못했다');
  d.click('#save'); paint('하늘 공방');
  assert.equal(d.pending(), false, '저장된 글이 되었다');
  d.type(box, '하늘 공방 본점');
  assert.equal(d.pending(), true, '저장한 뒤 이어 고쳤다');
});

test('닫았다 다시 연 창이 빈 칸으로 먼저 섰다가 적던 글을 채워도 있음이다. 잠시 뒤에도 비어 있으면 방이 버린 글이라 없음이다', () => {
  const field = '<textarea id="t"></textarea><button id="close">닫기</button>';
  const reopen = () => {
    const d = desk(`<button id="open">의견 적기</button><div role="dialog" id="box">${field}</div>`);
    d.type('#t', '글자가 조금 작아요'); d.click('#close'); d.$('#box').innerHTML = '';
    // 방이 스스로 준 초점도 크롬에서는 isTrusted가 참이다
    d.click('#open'); d.$('#box').innerHTML = field; d.fire('#t', 'focusin');
    return d;
  };
  const kept = reopen(); kept.$('#t').value = '글자가 조금 작아요'; kept.later(MIN);
  assert.equal(kept.pending(), true);
  const lost = reopen(); lost.later(MIN);
  assert.equal(lost.pending(), false);
});

test('한 방에 저장 단추가 둘이면 가까운 묶음의 저장만 그 칸의 저장으로 본다', () => {
  const d = desk('<section class="room"><div><textarea id="a"></textarea><button id="save-a">부서 규칙 저장</button></div><div><textarea id="b"></textarea><button id="save-b">지침 파일 저장</button></div></section>');
  d.type('#a', '늘 존댓말로 답합니다'); d.type('#b', '표는 쓰지 않습니다');
  d.click('#save-b'); d.$('#save-b').disabled = true; d.later(MIN);
  assert.equal(d.pending(), true, '위 칸은 아직 저장하지 않았다');
  d.click('#save-a'); d.$('#save-a').disabled = true; d.later(MIN);
  assert.equal(d.pending(), false);
});

test('저장 없이 방을 옮겨 칸이 사라지면 방이 기억하는 글로 보고 있음이다. 하루가 지나면 잊는다', () => {
  const d = desk(QUOTE);
  d.type('[data-f="q:new|text"]', LETTER); d.click('#money'); d.$('.wk-detail').innerHTML = '<h2>이번 달</h2>';
  assert.equal(d.pending(), true);
  d.later(20 * HOUR);
  assert.equal(d.pending(), true, '밤을 넘겨도 지킨다');
  d.click('#money'); d.$('.wk-detail').innerHTML = '<textarea data-f="q:new|text"></textarea>'; d.$('[data-f="q:new|text"]').value = LETTER;
  assert.equal(d.pending(), true, '돌아오니 글이 그대로 있다');
  d.later(5 * HOUR);
  assert.equal(d.pending(), false, '친 지 하루가 지났다');
});

test('한 칸을 직원마다 돌려 쓰는 방에서는 직원마다 쓰던 글을 따로 지킨다', () => {
  const d = desk('<section class="room room-office"><div class="chats"><button data-chat="a" aria-current="true">디자인부</button><button data-chat="b">마케팅부</button></div><form><textarea name="prompt" data-task-prompt=""></textarea><button type="submit">맡기기</button></form></section>');
  const box = '[data-task-prompt]', pick = (key, text) => { d.click(`[data-chat="${key}"]`); d.$(box).value = text; };
  d.type(box, '새 메뉴판 시안 두 장 부탁해요');
  pick('b', '');
  assert.equal(d.pending(), true, '디자인부에 쓰던 글은 방이 기억한다');
  d.type(box, '이번 주 게시글 세 편 써 주세요'); d.click('form button'); d.$(box).value = '';
  assert.equal(d.pending(), true, '마케팅부 글만 보냈다');
  pick('a', '새 메뉴판 시안 두 장 부탁해요');
  assert.equal(d.pending(), true);
  d.click('form button'); d.$(box).value = '';
  assert.equal(d.pending(), false, '디자인부 글도 보냈다');
});

test('말을 모르는 단추라도 칸 곁의 단추를 눌러 칸이 비었으면 보낸 것이고, 칸을 그대로 두고 글만 바뀌었으면 앱이 다듬은 글이라 이어서 지킨다', () => {
  const html = '<section class="room"><button id="far">둘러보기</button><div><textarea id="t"></textarea><button id="polish">말투 다듬기</button><button id="ask">물어보기</button></div></section>';
  const run = (press, text) => { const d = desk(html); d.type('#t', '배송은 언제 되나요'); press(d); d.$('#t').value = text; return d; };
  assert.equal(run(d => d.click('#ask'), '').pending(), false);
  assert.equal(run(d => d.fire('#t', 'keydown', { key: 'Enter' }), '').pending(), false, 'Enter로 바로 보내는 칸');
  assert.equal(run(d => d.click('#far'), '').pending(), true, '칸 곁의 단추가 아니다');
  for (const press of [d => d.click('#polish'), () => {}]) {
    const d = run(press, '배송은 언제쯤 받아 볼 수 있을까요?');
    assert.equal(d.pending(), true, '다듬은 글도 아직 보내지 않았다');
    d.click('#ask'); d.$('#t').value = '';
    assert.equal(d.pending(), false);
  }
});

test('미리보기나 다음으로 넘긴 글은 있음이고, 그 방에서 글을 끝맺으면 함께 없음이 된다. 그 전에 다른 데로 옮겼으면 그대로 있음이다', () => {
  const write = () => {
    const d = desk('<section class="room"><button role="tab" id="list">목록</button><div id="host"><textarea id="body"></textarea><button id="next">미리보기 만들기</button></div></section>');
    d.type('#body', '새 메뉴를 고민하고 있어요'); d.click('#next');
    d.$('#host').innerHTML = '<p>이렇게 올라갑니다</p><input type="checkbox" id="agree"><button id="post">커뮤니티에 올리기</button>';
    assert.equal(d.pending(), true, '아직 올리지 않았다');
    return d;
  };
  const d = write();
  d.click('#agree'); assert.equal(d.pending(), true);
  d.click('#post'); assert.equal(d.pending(), false);
  const left = write();
  left.click('#list'); left.click('#post');
  assert.equal(left.pending(), true);
});

/* 목록에 올리는 단추는 두 가지다. 누르는 즉시 저장하는 것과, 방의 저장을 따로 눌러야 남는 것 */
test('「추가」로 목록에 올린 글은 그 목록을 받는 방의 저장이 끝날 때까지 있음이고, 바로 저장하는 목록이면 없음이다', () => {
  const RULES = `<nav><button id="home">오늘</button></nav><section class="room"><div><input type="text" id="name"><button id="own">저장</button></div>
    <div><textarea id="role"></textarea><ul id="bans"></ul><p><input type="text" id="ban"><button id="add">금지 규칙 추가</button></p><p><button id="save">부서 규칙 저장</button></p></div><p id="say" role="status"></p></section>`;
  const add = (d, press) => { d.type('#ban', '할인을 먼저 말하지 않는다'); press(d); d.$('#ban').value = ''; d.$('#bans').innerHTML = '<li>할인을 먼저 말하지 않는다</li>'; };
  for (const [press, told] of [[d => d.click('#add'), true], [d => d.fire('#ban', 'keydown', { key: 'Enter' }), false]]) {
    const d = desk(RULES);
    add(d, press); d.later(30 * MIN);
    assert.equal(d.pending(), true, '목록에 올렸을 뿐 저장하지 않았다');
    d.click('#own'); d.click('#home');
    assert.equal(d.pending(), true, '다른 칸의 저장과 다른 방으로 가는 단추는 이 목록을 저장하지 않는다');
    d.click('#save');
    assert.equal(d.pending(), true, '눌렀을 뿐 저장됐는지는 아직 모른다');
    d.$('#say').textContent = '저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'; d.later(HOUR);
    assert.equal(d.pending(), true, '저장하지 못했다');
    d.click('#save');
    if (told) d.$('#say').textContent = '부서 규칙을 저장했습니다.';
    else { d.$('#save').disabled = true; assert.equal(d.pending(), true, '저장하는 동안에도 꺼진다'); d.later(MIN); }
    assert.equal(d.pending(), false, told ? '방이 저장했다고 알렸다' : '저장 단추가 꺼진 채 그대로다');
    const now = desk(RULES.replace('부서 규칙 저장', '처음대로'));
    add(now, press);
    assert.equal(now.pending(), false, '목록을 따로 받는 저장이 없으면 누르는 즉시 저장한 것이다');
  }
});

const tick = () => new Promise(done => setTimeout(done, 0));
const ROOM = '<nav><button id="home">오늘</button></nav><section class="room room-office"><div id="host"></div></section>';
const press = async (d, act, arg) => { const button = [...d.document.querySelectorAll(`[data-fx-act="${act}"]`)].find(b => arg === undefined || b.dataset.fxArg === arg); assert.ok(button, act); d.fire(button, 'click'); await tick(); await tick(); };
const no = code => async () => ({ ok: false, code });
/* 직원 규칙 방에 금지 사항 둘을 올린다. answer는 「부서 규칙 저장」의 답이다 */
async function rulesDesk(answer) {
  const file = name => ({ fileName: name, exists: true, readable: true, content: '# 규칙\n', sha256: 'a'.repeat(64), bytes: 20, updatedAt: 1, symlinkBlocked: false, tooLarge: false });
  const rules = { ok: true, department: { id: 'dev001', name: '고객 응대부', tool: 'claude', role: '문의에 답합니다.', prohibitions: ['반말을 쓰지 않는다'], kind: 'folder', folderName: 'shop' },
    globalRules: { reportStyle: 'brief', permissionMode: 'confirm', chosen: true, guidanceLines: ['a'] }, effectiveOrder: [], markdownFiles: [file('CLAUDE.md'), file('AGENTS.md')], folderState: 'ok' };
  const d = desk(ROOM), sent = []; let view = null;
  const draw = () => view?.render(room.scene(null, {}));
  const room = createEmployeeRulesRoom({ api: { snapshot: async () => structuredClone(rules), saveDepartmentRules: async input => { sent.push(input); return answer.next(); }, saveMarkdown: async () => ({ ok: true }) }, changed: draw });
  view = createEmployeeRulesView(d.$('#host'), p => void room.handle(p), d.document);
  room.open('dev001'); await tick(); await tick(); draw();
  for (const ban of ['고객에게 할인 약속을 하지 않는다', '환불을 먼저 말하지 않는다']) { d.type('[data-fx-f="er-ban-new"]', ban); await press(d, 'er-ban-add'); }
  await press(d, 'er-tab', 'md'); d.later(30 * MIN);
  assert.deepEqual([room.hasUnsavedDraft(), d.pending(), sent.length], [true, true, 0]);
  await press(d, 'er-tab', 'role');
  return { d, sent, save: () => press(d, 'er-save-rules') };
}
/* 자동 답장 설정에 지킬 점 하나를 올린다. answer는 「설정 저장」의 답이다 */
async function replyDesk(tab, answer) {
  const d = desk(ROOM), sent = []; let view = null;
  const list = { mail: { on: true, intervalMinutes: 60, tone: 'polite_warm', signature: '하나 드림', rules: [], autoSend: false }, sns: { on: false, intervalMinutes: 60, tone: 'formal', pages: [], rules: [] } };
  const snap = { ok: true, feature: 'auto-reply', departmentId: 'mkt001', broken: false, tones: REPLY_TONES.map(x => ({ ...x })), drafts: [], pendingCount: 0, mailConnected: false, autoCheck: { mail: false, sns: false }, lastCheckedAt: { mail: 1, sns: null }, running: false, list };
  const draw = () => view?.render(room.scene(null, { deptName: '마케팅부' }));
  const room = createAutoReplyRoom({ api: { featureSnapshot: async () => structuredClone(snap), featureAction: async (_f, _d, action) => { sent.push(action); return answer.next(); } }, copy: async () => true, setTimer: () => 0, clearTimer: () => {}, changed: draw });
  view = createAutoReplyView(d.$('#host'), p => room.handle(p), d.document);
  room.open('mkt001'); await tick(); await tick(); draw();
  if (tab === 'sns') await press(d, 'ar-tab', 'sns');
  await press(d, 'ar-settings');
  d.type(`[data-fx-f="ar-rule-${tab}"]`, '할인이나 환불을 약속하지 않기'); await press(d, 'ar-rule-add'); d.later(30 * MIN);
  assert.deepEqual([d.pending(), sent.length], [true, 0], tab);
  return { d, sent, save: () => press(d, 'ar-set-save') };
}
test('직원 규칙 방과 자동 답장 설정에서 목록에만 올린 글은 있음이다. 저장을 눌러도 저장되지 않았으면 있음이고, 저장되면 없음이다', async () => {
  const fails = { '다른 데서 먼저 고침': no('CONFLICT'), '저장 공간 없음': no('STORAGE'), '비밀값으로 보임': no('SECRET_DETECTED'), '알 수 없음': no('UNKNOWN'), '연결 끊김': async () => { throw Error('synthetic'); } };
  for (const open of [rulesDesk, answer => replyDesk('mail', answer), answer => replyDesk('sns', answer)]) {
    for (const [name, fail] of Object.entries(fails)) {
      const answer = { next: fail }, { d, sent, save } = await open(answer);
      await save(); d.later(MIN);
      assert.deepEqual([d.pending(), sent.length], [true, 1], name);
      if (name === '다른 데서 먼저 고침') continue; // 충돌은 다시 눌러도 그 방의 물음에 답하기 전에는 보내지 않는다
      answer.next = async () => ({ ok: true });
      await save(); d.click('#home');
      assert.deepEqual([d.pending(), sent.length], [false, 2], name + ' 뒤에 다시 눌러 저장했다');
    }
  }
});

test('보내는 동안 다른 것을 눌러도 보낸 글이다. 보내지 못해 단추가 다시 켜졌으면 있음이다', () => {
  const send = () => { const d = desk('<nav><button id="home">오늘</button></nav><section class="room"><textarea id="t"></textarea><button id="go">보내기</button></section>'); d.type('#t', '배송은 언제 되나요'); d.click('#go'); d.$('#go').disabled = true; return d; };
  const ok = send(); ok.click('#home'); ok.$('.room').innerHTML = '';
  assert.equal(ok.pending(), false);
  const failed = send(); failed.$('#go').disabled = false; failed.click('#home'); failed.$('.room').innerHTML = '';
  assert.equal(failed.pending(), true);
});

test('글을 끝맺은 뒤 칸이 글을 든 채 숨으면 사라진 것과 같다', () => {
  const d = desk('<div role="dialog" id="box"><textarea id="t"></textarea><button id="go">의견 보내기</button><button id="close">닫기</button></div>');
  d.type('#t', '글자가 조금 작아요'); d.click('#close'); d.$('#box').hidden = true;
  assert.equal(d.pending(), true, '닫기만 했다');
  d.$('#box').hidden = false; d.click('#go'); d.$('#box').hidden = true;
  assert.equal(d.pending(), false);
});

test('저장을 눌렀지만 글이 그대로인 채 방을 옮기면 저장하지 못한 글이라 있음이다', () => {
  const d = desk(QUOTE);
  d.type('[data-f="q:new|text"]', LETTER);
  d.click('#make');
  d.click('#money'); d.$('.wk-detail').innerHTML = '';
  assert.equal(d.pending(), true);
  const key = desk(QUOTE);
  key.type('[data-f="q:new|text"]', LETTER); key.click('#make');
  key.fire('body', 'keydown', { key: 'ArrowDown' }); key.$('.wk-detail').innerHTML = '';
  assert.equal(key.pending(), true, '키로 옮겨도 같다');
});

test('다른 방의 단추, 방 밖의 길잡이, 다른 칸을 펴는 단추는 글을 끝맺지 않는다. 방 위에 뜬 확인 창은 끝맺는다', () => {
  const html = `${QUOTE}<section class="room room-aside"><button id="other">저장</button></section><button id="outside">새 일 맡기기</button><div role="dialog"><button id="sure">동의하고 보내기</button></div>`;
  for (const [button, left, say] of [['#other', true, '다른 방의 저장'], ['#outside', true, '방 밖의 단추'], ['#more', true, '같은 방에서 칸을 펴는 단추'], ['[data-orb-arg="oneclick"]', true, '길잡이'], ['#sure', false, '확인 창의 보내기']]) {
    const d = desk(html);
    d.type('[data-f="q:new|text"]', LETTER);
    d.click(button); d.$('.wk-detail').innerHTML = '';
    assert.equal(d.pending(), left, say);
  }
});

test('숨은 방에 남아 있는 글도 있음이고, 그동안 다른 방에서 저장해도 그대로다', () => {
  const d = desk(`${QUOTE}<section class="room room-design"><button id="save">저장</button></section>`);
  d.type('[data-f="q:new|text"]', LETTER);
  d.click('[data-orb-arg="oneclick"]'); d.$('.room-work').hidden = true;
  d.click('#save');
  assert.equal(d.pending(), true);
});

test('Enter로 보낸 한 줄 칸과 Ctrl+Enter로 보낸 여러 줄 칸은 사라지면 없음이다. 한글을 맞추는 Enter와 줄을 바꾸는 Enter는 보낸 것이 아니다', () => {
  const send = (selector, init) => { const d = desk('<section class="room"><input id="a"><textarea id="b"></textarea></section>'); d.type(selector, '배송은 언제 되나요'); d.fire(selector, 'keydown', { key: 'Enter', ...init }); d.$('.room').innerHTML = ''; return d.pending(); };
  assert.equal(send('#a', {}), false);
  assert.equal(send('#b', { ctrlKey: true }), false);
  assert.equal(send('#a', { isComposing: true }), true);
  assert.equal(send('#b', {}), true);
  const form = desk('<form id="f"><textarea id="t"></textarea><button id="go">묻기</button></form>');
  form.type('#t', '배송은 언제 되나요'); form.click('#go'); form.fire('#f', 'submit'); form.document.body.innerHTML = '';
  assert.equal(form.pending(), false, '단추의 말을 몰라도 폼을 보냈으면 끝맺은 글이다');
});

test('찾기, 비밀번호, 날짜, 체크, 고르기 칸과 앱이 스스로 채운 글은 세지 않는다', () => {
  const d = desk(`<section class="room"><input id="q1" type="search"><input id="q2" role="searchbox"><input id="q3" placeholder="거래 찾기"><input id="q4" aria-label="상품 검색"><input id="pw" type="password">
    <input id="day" type="date"><input id="tick" type="checkbox"><select id="pick"></select><textarea id="memo" placeholder="예: 검색해도 안 나와요"></textarea></section>`);
  for (const id of ['q1', 'q2', 'q3', 'q4', 'pw', 'day', 'tick', 'pick']) d.type(`#${id}`, '무언가 친 글');
  assert.equal(d.pending(), false);
  d.type('#memo', '앱이 채운 글', false);
  assert.equal(d.pending(), false, '사람이 친 글이 아니다');
  d.type('#memo', '사람이 친 글');
  assert.equal(d.pending(), true, '여러 줄 칸은 자리글에 검색이 들어 있어도 찾기 칸이 아니다');
});

test('칸에 남은 글도 친 지 하루가 지나면 잊는다. 그 뒤 다시 치면 있음이다', () => {
  const d = desk(QUOTE);
  d.type('[data-f="q:new|text"]', LETTER);
  d.later(23 * HOUR); assert.equal(d.pending(), true);
  d.later(HOUR); assert.equal(d.pending(), false);
  d.type('[data-f="q:new|text"]', `${LETTER} 고맙습니다`);
  assert.equal(d.pending(), true);
});
