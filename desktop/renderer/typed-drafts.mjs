// 쓰다 만 글을 알아보는 지킴이(2026-12-25). 조용한 업데이트가 앱을 닫아도 되는지 물을 때와 「앱 끄고 설치」를 누를 때만 답한다(launcher.mjs).
// 방마다 갈고리를 달지 않고 문서 전체의 입력과 누르기를 여기 한곳에서 듣는다. 새 방이 생겨도 따로 할 일이 없다.
// 방은 화면을 통째로 다시 그리고, 옮겨 가도 적던 글을 기억하고, 한 칸을 여러 글이 돌려 쓰기도 한다. 그래서 마디가 아니라 글과 칸의 이름표로 알아본다.
//   친 글이 칸에 그대로 있으면 있음. 치기 전 글이나 저장된 글과 같아졌거나, 저장을 누른 뒤 저장 단추가 꺼졌으면 없음
//   칸이 비었거나 사라졌으면 마지막에 누른 것으로 가른다. 저장, 보내기, 버리기처럼 글을 끝맺는 단추였으면 없음, 다른 데로 옮겼으면 방이 기억하는 글로 보고 있음
//   「추가」나 「더하기」로 목록에 올린 글은, 그 목록을 방의 저장 단추가 따로 받으면 그 저장이 끝날 때까지 있음. 누르기만 하고 저장되지 않으면 글은 방에만 남아 있다
//   친 지 하루가 지난 글은 잊는다. 그래야 새 판이 영영 미뤄지지 않는다
// 글은 적어 두지 않는다. 같은 글인지 가릴 지문과 칸의 이름표, 친 때만 이 창의 메모리에 두고 밖으로는 참과 거짓만 답한다.
const DAY = 24 * 60 * 60 * 1000;
// 저장 단추는 저장하는 동안에도 꺼지고, 다시 연 창은 적던 글을 채우기 전에 잠깐 빈 칸으로 선다. 이만큼 지난 뒤에도 그대로여야 저장했거나 보낸 것으로 본다
const SETTLE_MS = 3000;
const TEXT_TYPES = new Set(['text', 'email', 'url', 'tel']);
const FIELDS = 'textarea,input,[contenteditable]', BUTTONS = 'button,[role="button"],input[type="submit"]';
const DIALOG = 'dialog,[role="dialog"],[role="alertdialog"]', ROOM = `.room,form,#view-account,${DIALOG}`;
const FINDER = /찾기|검색|search/i;
// 글을 끝맺는 단추의 말. 「내보내기」는 파일만 만들어 글이 방에 남는다
const DONE = /(?:저장|제출|전송|등록|추가|적용|(?<!미)확정|완료|신청|요청|삭제)(?:하기)?$|(?<!내)보내기$|(?:올리기|달기|만들기|더하기|적기|(?<!붙여 )넣기|맡기기|심사받기|시작하기|정하기|바꾸기|비우기|지우기|버리기|거두기|그만두기|건너뛰기|끝내기|마치기|않기|썼습니다)$|^(?:확인|취소|취소하기|나중에 쓰기)$/;
// 다음 걸음으로 넘기는 말. 칸은 사라져도 글은 방에 있고, 그 방에서 글을 끝맺을 때 함께 끝난다
const STEP = /미리 ?보기|^(?:다음|계속)$/, SAVE = /(?:저장|적용)(?:하기)?$/;
// 목록에 올리는 말과, 그 목록을 통째로 받는 방의 저장
const ADD = /(?:추가|더하기)(?:하기)?$/, SAVE_LIST = /저장(?:하기)?$/;
// 방이 화면에 알리는 자리와, 저장을 마쳤다는 말. 「저장하지 못했습니다」와 「저장을 누르면 적용됩니다」는 아니다
const TELLS = '[data-fx-live],[role="status"],[aria-live]', SAVED = /저장했/;
// 다른 것을 펴거나 고르는 단추. 누르면 칸이 사라져도 글은 방에 남는다
const OPENER = '[aria-expanded],[aria-haspopup],[aria-pressed],[aria-selected],[aria-current],[aria-checked],[data-row],nav *,[role="tablist"] *';
// 혼자 눌린 조합키와, 칸 안에서 글을 고치는 단축키는 화면을 옮기지 않는다
const IDLE = /^(?:Tab|Control|Shift|Alt|Meta|CapsLock|Process|Hangul.*|Hanja.*)$/, EDITS = /^(?:(?:Key)?[ACVXYZ]|Arrow.+|Home|End|Page.+|Backspace|Delete|Insert)$/i;

const attr = (el, name) => el.getAttribute?.(name) || '';
const shown = el => !el.closest('[hidden]') && el.checkVisibility?.() !== false;
const wordsOf = el => (attr(el, 'aria-label') || (el.localName === 'input' ? el.value : el.textContent) || '').replace(/\s+/g, ' ').trim().replace(/[.!?…]+$/, '');
const labelOf = el => [...(el.labels || [])].flatMap(label => [...label.childNodes].filter(node => node !== el && !node.contains?.(el)).map(node => node.textContent)).join(' ');

/* 글을 쓰는 칸인가. 비밀번호, 날짜, 체크, 고르기, 찾기 칸은 세지 않는다. 여러 줄 칸은 찾기 칸이 아니라 이름을 보지 않는다 */
function writable(el) {
  if (el?.localName === 'input') { if (!TEXT_TYPES.has(el.type) || FINDER.test([attr(el, 'aria-label'), attr(el, 'placeholder'), attr(el, 'name'), labelOf(el)].join(' '))) return false; }
  else if (el?.localName !== 'textarea' && !el?.matches?.('[contenteditable]:not([contenteditable="false"])')) return false;
  return attr(el, 'role') !== 'searchbox';
}
const textOf = el => (el.localName === 'input' || el.localName === 'textarea' ? el.value : el.textContent);
/* 글의 지문. 방이 다시 적으며 바꾸는 빈칸과 천 단위 쉼표는 빼고 견준다. 빈 칸은 빈 글이다 */
function printOf(el, raw = textOf(el)) {
  const text = String(raw ?? '').replace(/(\d),(?=\d{3})/g, '$1').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const code = text.charCodeAt(i); a = Math.imul(a ^ code, 2654435761); b = Math.imul(b ^ code, 1597334677); }
  return `${text.length}:${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}
/* 다시 그려도 같은 이름표. 방이 다는 표시가 먼저고, 없으면 id, 그것도 없으면 낭독 이름이나 곁에 적힌 말로 부른다. id는 그릴 때마다 번호가 바뀌는 칸이 있다 */
function nameOf(el) {
  const marks = rule => el.getAttributeNames().filter(name => rule.test(name)).sort().map(name => `${name}=${el.getAttribute(name)}`).join(' ');
  return [(el.closest('.room')?.className.match(/\broom-[\w-]+/g) || []).join(' '), el.localName, el.type || '',
    marks(/^(?:name|data-.+)$/) || marks(/^id$/) || marks(/^(?:aria-label|placeholder)$/) || labelOf(el) || (el.matches(BUTTONS) ? wordsOf(el) : '')].join('\n');
}
const roomOf = el => { let room = null; for (let box = el.closest(ROOM); box; box = box.parentElement?.closest(ROOM)) room = box; return room; };
/* 누른 자리와 칸이 한 방에 있나. 방 위에 뜬 확인 창의 단추는 그 방의 글을 끝맺을 수 있다 */
const together = (from, el) => from === el || (shown(el) && (!!roomOf(from)?.contains(el) || !!from.closest(DIALOG)));
/* 칸에서 올라가며 처음 만나는, rule에 맞는 단추들. 한 방에 저장이 여럿이면 남의 저장으로 읽지 않는다 */
function nearest(el, rule = () => true) {
  for (let box = el.parentElement; box; box = box.parentElement) {
    const near = [...box.querySelectorAll(BUTTONS)].filter(button => rule(button, box));
    if (near.length) return near;
  }
  return [];
}
const beside = (button, el, rule) => nearest(el, rule).includes(button);
const savesWords = button => SAVE.test(wordsOf(button)), saveName = button => `${nameOf(button)}\n${wordsOf(button)}`;
/* 이 칸에서 목록에 올린 글까지 받는 방의 저장 단추들. 저장 단추에서 올라가며 처음 만나는, 글 칸이 든 묶음에 이 칸이 없으면 제 칸만 받는 남의 저장이다 */
function listSaves(el) {
  const boxOf = button => { let box = button.parentElement; while (box && ![...box.querySelectorAll(FIELDS)].some(writable)) box = box.parentElement; return box; };
  return nearest(el, (button, box) => SAVE_LIST.test(wordsOf(button)) && shown(button) && boxOf(button) === box).map(saveName);
}

export function createTypedDrafts({ doc = globalThis.document, now = Date.now, keepMs = DAY } = {}) {
  // 쓰다 만 글 하나: el 그 글이 든 칸(화면을 떠났으면 null), spot 마지막으로 있던 칸, name 칸의 이름표, was와 print 치기 전 글과 지금 글의 지문, size 글자 수, at 마지막으로 친 때,
  // back 사라졌던 칸이 돌아온 때(아직 안 돌아왔으면 Infinity),
  // press 그 뒤에 누른 것 { kind, at, button, save, room, saves, sent }. kind는 end 글을 끝맺는 자리, list 목록에 올림(saves가 그 목록을 받는 저장 단추들, sent가 그 가운데 누른 것 { button, told 그때 방이 알리던 말, at }), step 다음 걸음, near 칸 곁의 단추, move 그 밖이다
  let drafts = [];
  const before = new WeakMap();
  const markOf = button => ({ el: button, name: nameOf(button) }), find = ({ el, name }) => (el.isConnected ? el : [...doc.querySelectorAll(BUTTONS)].find(b => nameOf(b) === name));
  const off = mark => { const button = find(mark); return !!button && (button.disabled === true || attr(button, 'aria-disabled') === 'true'); };
  const toldBy = button => [...((button && roomOf(button))?.querySelectorAll(TELLS) || [])].map(el => el.textContent).join('\n');
  /* 목록을 받는 저장이 끝났나. 방이 저장했다고 알렸거나, 저장 단추가 꺼진 채 그대로다 */
  const stored = ({ button, told, at }) => { const words = toldBy(find(button)); return (words !== told && SAVED.test(words)) || (now() - at >= SETTLE_MS && off(button)); };

  /* 아직 지킬 글인가. free는 다른 글이 쥐지 않은 칸들이다 */
  function keep(d, free) {
    if (!d.print || d.print === d.was || now() - d.at >= keepMs) return false;
    const kind = d.press?.kind;
    if (d.press?.sent && stored(d.press.sent)) return false;
    if (!d.el) {
      const places = free().filter(el => el === d.spot || nameOf(el) === d.name), same = list => list.find(el => printOf(el) === d.print);
      // 이름표까지 바뀌었으면 같은 글이 든 칸을 찾는다. 몇 글자 안 되는 글은 다른 칸과 우연히 같을 수 있어 찾지 않는다
      d.el = same(places) || (!places.length && d.size >= 4 && same(free())) || null;
      if (!d.el) {
        const place = places.includes(d.spot) ? d.spot : places[0], text = place ? printOf(place) : '';
        if (!place) d.back = Infinity; else if (d.back === Infinity) d.back = now();
        const settling = !!place && now() - d.back < SETTLE_MS;
        if (!text) return settling || !(kind === 'end' || (place && kind === 'near'));
        if (text === d.was) return settling;
        // 다른 데로 옮겼거나 목록에 올린 뒤의 다른 글은 남의 글이고, 그 자리에서 바뀐 글은 앱이 다듬은 이 글이다
        if (kind === 'move' || kind === 'list') return true;
        Object.assign(d, { el: place, print: text });
      }
      d.spot = d.el; d.back = undefined;
    }
    if (kind === 'end' && !shown(d.el)) return false;
    // 저장한 뒤에도 글과 단추가 그대로 남는 칸이 있다. 그런 칸은 저장된 글을 data-d에 적어 둔다(orb-face/view-rooms.mjs)
    if (printOf(d.el, attr(d.el, 'data-d')) === d.print) return false;
    return !(d.press?.save && now() - d.press.at >= SETTLE_MS && off(d.press.button));
  }
  function sweep() {
    let all = null;
    const free = () => (all ||= [...doc.querySelectorAll(FIELDS)].filter(writable)).filter(el => !drafts.some(d => d.el === el));
    for (const d of drafts) if (d.el && !(d.el.isConnected && printOf(d.el) === d.print)) d.el = null;
    drafts = drafts.filter(d => keep(d, free));
  }
  /* 사람이 from을 눌렀다. ends는 글을 끝맺는 자리인가. 글이 그대로 남아 있으면 앞에 누른 것은 그 글을 저장하지도 보내지도 못한 것이라 이번 것으로 바꾼다 */
  function pressed(from, button = null, ends = false) {
    if (!drafts.length) return;
    sweep();
    const words = button && !button.matches(OPENER) ? wordsOf(button) : '', step = STEP.test(words);
    ends ||= words.length <= 40 && !step && DONE.test(words);
    for (const d of drafts) {
      const p = d.press;
      if (!d.el) {
        if (p?.kind === 'list') { if (button && p.saves.includes(saveName(button))) p.sent = { button: markOf(button), told: toldBy(button), at: now() }; }
        else if (p?.kind === 'step') { if (ends && p.room?.contains(from)) p.kind = 'end'; else if (button && !(step && p.room?.contains(from))) p.kind = 'move'; }
        continue;
      }
      const here = together(from, d.el), adds = ends && here && (button ? ADD.test(words) && beside(button, d.el) : nearest(d.el).some(b => ADD.test(wordsOf(b)))), saves = adds ? listSaves(d.el) : [];
      const kind = saves.length ? 'list' : ends && here ? 'end' : step && here ? 'step' : words && beside(button, d.el) ? 'near' : 'move';
      // 저장하거나 보내는 동안에는 단추가 꺼져 있다. 그사이 다른 것을 눌러도 앞의 누름이 이 글의 끝이다
      if (p?.kind === 'end' && p.button && (p.save || kind !== 'end') && off(p.button)) continue;
      d.press = { kind, at: now(), button: button && markOf(button), save: kind === 'end' && !!button && savesWords(button) && beside(button, d.el, savesWords), room: roomOf(from), saves };
    }
  }

  // 앱이 스스로 내는 사건(isTrusted가 거짓)은 사람이 친 것도 누른 것도 아니다
  const on = (type, run) => doc.addEventListener?.(type, event => { if (event.isTrusted !== false && event.target) run(event, event.target); }, true);
  /* 치기 바로 전의 글이 바탕이다. 앞에 쓰던 글이 아직 이 칸에 있으면 그 글을 잇는 것이다 */
  const open = (_event, el) => {
    if (!writable(el) || drafts.some(d => d.el === el && !d.press && printOf(el) === d.print)) return;
    sweep();
    if (!drafts.some(d => d.el === el)) before.set(el, printOf(el));
  };
  on('focusin', open);
  on('beforeinput', open);
  on('input', (_event, el) => {
    if (!writable(el)) return;
    let d = drafts.find(x => x.el === el);
    if (!d) drafts.push(d = { was: before.get(el) });
    const print = printOf(el);
    Object.assign(d, { el, spot: el, name: nameOf(el), print, size: Number(print.split(':')[0]), at: now(), press: null });
  });
  on('click', (_event, el) => { const button = el.closest?.(BUTTONS); if (button) pressed(button, button); else if (!writable(el)) pressed(el); });
  on('submit', (_event, form) => { for (const d of drafts) if (d.el && !['end', 'list'].includes(d.press?.kind) && form.contains(d.el)) d.press = { kind: 'end', at: now() }; });
  on('keydown', (event, el) => {
    if (event.isComposing || event.keyCode === 229 || IDLE.test(event.key)) return;
    const mod = event.ctrlKey || event.metaKey || event.altKey, enter = event.key === 'Enter';
    if (!writable(el) || event.key === 'Escape' || (mod && !enter && !EDITS.test(event.code || event.key))) pressed(el);
    else if (enter && (mod || el.localName === 'input')) pressed(el, null, true);
    // Enter로 바로 보내는 여러 줄 칸이 있다. 줄을 바꾼 것이면 곧 글이 바뀌어 지워진다
    else if (enter) for (const d of drafts) if (d.el === el) d.press = { kind: 'near', at: now() };
  });

  /* 쓰다 만 글이 있나 */
  return { pending() { sweep(); return drafts.length > 0; } };
}
