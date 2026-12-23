import { basename, isAbsolute } from 'node:path';
import { isDeepStrictEqual, types } from 'node:util';
import { setTimeout as pause } from 'node:timers/promises';

const fail = () => { throw Error('크몽 화면 확인 필요'); };
const check = ok => { if (!ok) fail(); };
const string = v => typeof v === 'string' && v.trim().length > 0;
function copy(obj, fields) {
  check(obj && !types.isProxy(obj) && [Object.prototype, null].includes(Object.getPrototypeOf(obj)));
  const keys = fields.split(' ');
  check(Reflect.ownKeys(obj).length === keys.length && keys.every(k => {
    const d = Object.getOwnPropertyDescriptor(obj, k);
    return d?.enumerable && Object.hasOwn(d, 'value');
  }));
  return Object.freeze({ ...obj });
}

// 선택자는 호출자가 확인한 현재 화면의 값만 받는다. orderPath와 chatPath는 정확한 pathname,
// salePanel은 판매 상세, panel은 대화 거래 패널, editor/file/send는 문서에서 유일한 CSS,
// sendText는 단추의 표시 문구 또는 아이콘 단추의 aria-label이다. previewOnly는 첨부 시 즉시 발송되지 않고 본문과 함께
// 미리보기가 됨을 확인한 경우만 true. 아래 표지는 {css, attr?}로 속성 또는 표시 글을 읽는다.
// attachment는 첨부 한 건의 이름, ready는 업로드 완료 표지로 비교할 value도 지정한다.
function config(input) {
  const marks = 'seller productId orderId buyerId roomId attachment ready';
  const fields = 'orderPath chatPath salePanel panel editor file send sendText';
  const s = { ...copy(input, fields + ' previewOnly ' + marks) };
  check(fields.split(' ').every(k => string(s[k])) && s.previewOnly === true && /^(메시지 )?(전송|보내기)$/.test(s.sendText));
  for (const key of marks.split(' ')) {
    const m = copy(s[key], 'css' + (Object.hasOwn(s[key], 'attr') ? ' attr' : '') + (key === 'ready' ? ' value' : ''));
    check(Object.values(m).every(string));
    s[key] = m;
  }
  return Object.freeze(s);
}

// 이 함수는 브라우저에서 독립 실행한다. 본문 입력과 클릭은 각각 마지막 대조와 같은 동기 호출 안에서만 한다.
function panel({ s, mode, who, message, name, size }) {
  const require = ok => { if (!ok) throw Error('화면 불일치'); };
  const order = mode === 'sale', path = location.pathname;
  require(location.origin === 'https://kmong.com' && path === (order ? s.orderPath : s.chatPath));
  require((order ? /^\/(seller|orders)(\/[\w-]+)*\/?$/ : /^\/inboxes(\/[\w-]+)*\/?$/).test(path)
    && !/(^|[\W_])(buy|buyers?|purchases?)([\W_]|$)/i.test(path + (location.search || '')));
  const one = (css, parent, hidden = false) => {
    const nodes = document.querySelectorAll(css), el = nodes[0];
    require(nodes.length === 1 && (!parent || parent.contains(el)));
    if (!hidden) require(el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !el.closest('[hidden],[aria-hidden="true"],[inert]'));
    return el;
  };
  const box = one(order ? s.salePanel : s.panel);
  if (order || !who) return true;
  const value = ({ css, attr }) => {
    const el = one(css, box);
    return attr ? el.getAttribute(attr) : el.innerText.trim();
  };
  for (const k of ['seller', 'productId', 'orderId', 'buyerId', 'roomId']) require(value(s[k]) === who[k]);
  if (mode === 'chat') return true;
  const editor = one(s.editor, box), file = one(s.file, box, true);
  const area = editor instanceof HTMLTextAreaElement;
  require((area || (editor.isContentEditable && editor.hasAttribute('contenteditable'))) && !editor.readOnly &&
    !editor.matches(':disabled,[aria-disabled="true"],[aria-readonly="true"]'));
  require(file instanceof HTMLInputElement && file.type === 'file' && !file.matches(':disabled'));
  let button;
  if (mode !== 'discard') {
    // false는 클릭 전에 단추 검사에서 멈췄다는 뜻이다. 클릭 중의 예외와 구분한다.
    try {
      button = one(s.send, box);
      require(button instanceof HTMLButtonElement && typeof button.click === 'function' && (button.type === 'button' ||
        (button.type === 'submit' && !button.form && !button.closest('form') && !button.hasAttribute('form'))));
      const label = button.innerText.trim(), aria = button.getAttribute('aria-label');
      require((label || aria) === s.sendText && (aria == null || aria === s.sendText));
      if (mode === 'send') require(!button.disabled && !button.matches(':disabled,[aria-disabled="true"]'));
    } catch { return false; }
  }
  const body = () => (area ? editor.value : editor.innerText).replaceAll('\r\n', '\n');
  const empty = () => {
    const text = body();
    if (area || !editor.innerHTML) return text === '';
    return /^<br\s*\/?>$/i.test(editor.innerHTML) && (text === '' || text === '\n');
  };
  if (mode === 'empty') {
    require(empty() && !file.files.length && !document.querySelectorAll(s.attachment.css).length);
    return true;
  }
  const f = file.files[0];
  require(file.files.length === 1 && f.name === name && Number.isSafeInteger(f.size) && f.size > 0 &&
    value(s.attachment) === name && value(s.ready) === s.ready.value);
  if (mode === 'attached') {
    require(empty());
    return f.size;
  }
  require(f.size === size && (mode === 'fill' ? empty() : body() === message));
  if (mode === 'fill' || mode === 'discard') {
    const next = mode === 'fill' ? message : '';
    if (area) Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(editor, next);
    else editor.innerText = next;
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    require(mode === 'fill' ? body() === message : empty());
    return true;
  }
  if (mode === 'draft') return true;
  require(mode === 'send');
  button.click();
  return true;
}

const drafts = new WeakMap();
export async function discardDraft(ui) {
  const discard = drafts.get(ui);
  if (!discard) return;
  drafts.delete(ui);
  try { await discard(); } catch { /* 불확실한 초안과 첨부는 그대로 두고 보류한다. */ }
}

// readChat의 unsent는 이 주문의 발송 이력만 나타낸다. 작성창은 panel에서 직접 대조한다.
// readReceipt는 말풍선이 없으면 null 또는 undefined, 대기 중에는 { sent: false } 한 키만 주거나
// 이 거래와 일치하는 8개 필드를 sent: false로 준다. 같은 8개 필드가 sent: true일 때만 발신 완료다.
export function createUI(options) {
  try {
    const { orderPage, chatPage, readSale, readChat, readComposer, readReceipt, selectors } =
      copy(options, 'orderPage chatPage readSale readChat readComposer readReceipt selectors');
    const s = config(selectors);
    check(orderPage !== chatPage && [readSale, readChat, readComposer, readReceipt].every(fn => typeof fn === 'function' && !types.isAsyncFunction(fn)));
    let bound, staged, phase = 'start';
    const guard = async (mode, args) => check(await chatPage.evaluate(panel, { s, mode, ...args }) === true);
    const salePage = async () => check(await orderPage.evaluate(panel, { s, mode: 'sale' }) === true);
    const currentChat = async () => copy(await chatPage.evaluate(readChat), 'seller orderId buyerId productId roomId unsent clear');
    async function readPair() {
      await salePage();
      const sale = copy(await orderPage.evaluate(readSale), 'seller productId orderId buyerId status paidAt plan price quantity clear weeks lang');
      await salePage();
      await guard('chat');
      const chat = await currentChat();
      check(sale.clear === true && sale.status === 'paid' && chat.clear === true && chat.unsent === true && string(chat.roomId) &&
        ['seller', 'productId', 'orderId', 'buyerId'].every(k => string(sale[k]) && sale[k] === chat[k]));
      const pair = Object.freeze({ sale, chat });
      if (bound) check(isDeepStrictEqual(bound, pair));
      return pair;
    }
    async function read() {
      const pair = await readPair();
      if (staged) await guard('draft', staged);
      else await guard('empty', { who: pair.chat });
      bound = pair;
      return pair;
    }
    async function stage(input) {
      const { message, file } = copy(input, 'message file');
      check(string(message) && isAbsolute(file) && basename(file).endsWith('.zip'));
      const { chat: who } = await read();
      await chatPage.setInputFiles(s.file, [file]);
      await readPair();
      const name = basename(file);
      const size = await chatPage.evaluate(panel, { s, mode: 'attached', who, name });
      check(Number.isSafeInteger(size) && size > 0);
      const draft = { who, message, name, size };
      await guard('fill', draft);
      staged = draft;
      drafts.set(ui, async () => {
        phase = 'blocked';
        await guard('chat', { who });
        check(isDeepStrictEqual(await currentChat(), who));
        await guard('discard', draft);
      });
    }
    async function send() {
      const discard = drafts.get(ui);
      check(discard);
      drafts.delete(ui);
      const sent = await chatPage.evaluate(panel, { s, mode: 'send', ...staged });
      // 응답이 끊기면 클릭했을 수 있으므로 정리 권한도 복구하지 않는다.
      if (sent === false) drafts.set(ui, discard);
      check(sent === true);
    }
    function proof(raw, flag, expected = true) {
      const p = copy(raw, 'message name size attachments roomId buyerId orderId ' + flag);
      check(p[flag] === expected && p.attachments === 1 && p.name === staged.name && p.size === staged.size &&
        string(p.message) && p.message.replaceAll('\r\n', '\n') === staged.message &&
        ['roomId', 'buyerId', 'orderId'].every(k => p[k] === staged.who[k]));
      return p;
    }
    async function receipt() {
      const end = performance.now() + 2000;
      const bounded = async work => {
        const left = end - performance.now();
        check(left > 0);
        let timer;
        try {
          const timeout = new Promise((_, reject) => { timer = setTimeout(reject, left); });
          return await Promise.race([work(), timeout]);
        } finally { clearTimeout(timer); }
      };
      const sameRoom = () => guard('chat', { who: bound.chat });
      while (performance.now() < end) {
        await bounded(sameRoom);
        const value = await bounded(() => chatPage.evaluate(readReceipt));
        if (value != null && !types.isProxy(value) && Object.getOwnPropertyDescriptor(value, 'sent')?.value === false) {
          if (Reflect.ownKeys(value).length === 1) copy(value, 'sent');
          else proof(value, 'sent', false);
        } else if (value != null) {
          const result = proof(value, 'sent');
          await bounded(sameRoom);
          check(performance.now() < end);
          return result;
        }
        const left = end - performance.now();
        if (left > 0) await pause(Math.min(120, left));
      }
      fail();
    }
    // 먼저 실행권을 소진한다. 클릭 결과가 유실되거나 중간 작업이 실패해도 재호출하지 않는다.
    const step = (from, to, work) => async arg => {
      check(from.split(' ').includes(phase));
      const next = to || (phase === 'start' ? 'bound' : phase);
      phase = 'blocked';
      try { const result = await work(arg); phase = next; return result; } catch { fail(); }
    };
    const ui = Object.freeze({
      read: step('start bound staged inspected', '', read),
      stage: step('bound', 'staged', stage),
      inspect: step('staged', 'inspected', async () => {
        await guard('draft', staged);
        return proof(await chatPage.evaluate(readComposer), 'ready');
      }),
      send: step('inspected', 'sent', send),
      receipt: step('sent', 'done', receipt),
    });
    return ui;
  } catch { fail(); }
}
