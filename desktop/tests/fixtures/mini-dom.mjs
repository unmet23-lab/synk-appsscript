// 시험용 작은 DOM(2026-12-02). 브라우저 없이 화면 코드(renderer/orb-face-view.mjs)와 컨트롤러를 그대로 붙여, 실제 키 · 누름 이벤트 길을 시험한다.
// 화면 코드가 쓰는 만큼만 흉내 낸다: 요소 트리와 HTML 넣기, 선택자(태그 · #id · .이름 · [칸] · [칸="값"] · [칸^="값"] · :not() · :scope · 자식 > · 자손),
// 이벤트(잡기 · 대상 · 거품)와 단추의 Enter · Space 기본 누름, 초점(숨은 · inert 안의 요소는 초점을 받지 않는다), classList · dataset · style.
// 크기는 늘 0이고 canvas는 그리지 않는다(getContext가 null). 들은 쪽에서 난 오류는 window.__errors에 모은다(시험이 0인지 본다).
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const SVG = 'http://www.w3.org/2000/svg';
const HTML = 'http://www.w3.org/1999/xhtml';
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const decode = text => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, name) => {
  if (name[0] === '#') return String.fromCodePoint(name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1)));
  return ENTITIES[name.toLowerCase()] ?? all;
});

export class MiniEvent {
  constructor(type, init = {}) {
    const { bubbles = false, cancelable = false, composed = false, ...rest } = init || {};
    Object.assign(this, rest);
    this.type = type; this.bubbles = !!bubbles; this.cancelable = !!cancelable; this.composed = !!composed;
    this.defaultPrevented = false; this.target = null; this.currentTarget = null; this.eventPhase = 0; this.isTrusted = false; this.timeStamp = Date.now();
    this.stopped = false; this.stoppedNow = false; this.path = [];
  }
  preventDefault() { if (this.cancelable) this.defaultPrevented = true; }
  stopPropagation() { this.stopped = true; }
  stopImmediatePropagation() { this.stopped = true; this.stoppedNow = true; }
  composedPath() { return [...this.path]; }
}
export class MiniKeyboardEvent extends MiniEvent {
  constructor(type, init = {}) {
    super(type, init);
    this.key = init.key ?? ''; this.code = init.code ?? ''; this.repeat = !!init.repeat; this.isComposing = !!init.isComposing;
    this.shiftKey = !!init.shiftKey; this.ctrlKey = !!init.ctrlKey; this.metaKey = !!init.metaKey; this.altKey = !!init.altKey;
  }
}
export class MiniMouseEvent extends MiniEvent {
  constructor(type, init = {}) {
    super(type, init);
    this.clientX = init.clientX ?? 0; this.clientY = init.clientY ?? 0; this.button = init.button ?? 0; this.buttons = init.buttons ?? 0; this.detail = init.detail ?? 1;
    this.pointerType = init.pointerType ?? 'mouse'; this.relatedTarget = init.relatedTarget ?? null;
    this.shiftKey = !!init.shiftKey; this.ctrlKey = !!init.ctrlKey; this.metaKey = !!init.metaKey; this.altKey = !!init.altKey;
  }
}
export class MiniFocusEvent extends MiniEvent { constructor(type, init = {}) { super(type, init); this.relatedTarget = init.relatedTarget ?? null; } }
export class MiniCustomEvent extends MiniEvent { constructor(type, init = {}) { super(type, init); this.detail = init.detail ?? null; } }

// 시험이 마디를 통째로 견주다(assert.equal(마디, 마디)) 깨지면 Node가 두 마디를 글로 풀어 줄마다 차이를 찾는다. 이어진 칸(부모 · 자식 · 문서 · 창 · 듣는 이)까지 따라가면
// 화면의 마디 하나마다 2,000줄쯤 붙어, 실제 화면에서는 1분 만에 60~90GB를 잡고 PC가 멈췄다(12-19 확인). 그래서 이어진 칸은 열거되지 않게 둔다.
// 대신 마디마다 다른 번호(serial)를 보여, deepEqual이 다른 마디를 같다고 하지 않는다.
const link = (target, fields) => { for (const [key, value] of Object.entries(fields)) Object.defineProperty(target, key, { value, writable: true, configurable: true }); };
let serials = 0;

class Target {
  constructor() { link(this, { listeners: new Map() }); }
  addEventListener(type, fn, opts) {
    if (!fn) return;
    const capture = typeof opts === 'boolean' ? opts : !!opts?.capture;
    const list = this.listeners.get(type) || [];
    if (list.some(l => l.fn === fn && l.capture === capture)) return;
    list.push({ fn, capture, once: !!opts?.once });
    this.listeners.set(type, list);
  }
  removeEventListener(type, fn, opts) {
    const capture = typeof opts === 'boolean' ? opts : !!opts?.capture;
    const list = this.listeners.get(type);
    if (list) this.listeners.set(type, list.filter(l => !(l.fn === fn && l.capture === capture)));
  }
  /* phase 1 잡기(capture만), 2 대상(모두), 3 거품(capture 아닌 것만) */
  fire(event, phase) {
    for (const l of [...(this.listeners.get(event.type) || [])]) {
      if ((phase === 1 && !l.capture) || (phase === 3 && l.capture)) continue;
      if (l.once) this.removeEventListener(event.type, l.fn, l.capture);
      event.currentTarget = this; event.eventPhase = phase;
      try { typeof l.fn === 'function' ? l.fn.call(this, event) : l.fn.handleEvent(event); }
      catch (error) { (this.errorSink?.() || []).push(error); }
      if (event.stoppedNow) break;
    }
  }
  dispatchEvent(event) {
    event.target = this;
    const up = [];
    for (let n = this.parentNode || null; n; n = n.parentNode || null) up.push(n);
    const win = (this.ownerDocument || this).defaultView;
    if (win && this !== win) up.push(win);
    event.path = [this, ...up];
    for (const n of [...up].reverse()) { if (event.stopped) break; n.fire(event, 1); }
    if (!event.stopped) this.fire(event, 2);
    if (event.bubbles) for (const n of up) { if (event.stopped) break; n.fire(event, 3); }
    event.currentTarget = null; event.eventPhase = 0;
    return !event.defaultPrevented;
  }
  errorSink() { return (this.ownerDocument || this).defaultView?.__errors || this.__errors; }
}

class MiniNode extends Target {
  constructor(doc) { super(); link(this, { ownerDocument: doc, parentNode: null, childNodes: [] }); this.serial = ++serials; }
  get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes.at(-1) || null; }
  get nextSibling() { const s = this.parentNode?.childNodes; return s ? s[s.indexOf(this) + 1] || null : null; }
  get previousSibling() { const s = this.parentNode?.childNodes; return s ? s[s.indexOf(this) - 1] || null : null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n.nodeType === 9; }
  get textContent() { return this.childNodes.map(n => n.textContent).join(''); }
  appendChild(node) { return this.insertBefore(node, null); }
  insertBefore(node, ref) {
    if (node.nodeType === 11) { for (const c of [...node.childNodes]) this.insertBefore(c, ref); return node; }
    if (node.parentNode) node.parentNode.removeChild(node);
    const at = ref ? this.childNodes.indexOf(ref) : -1;
    if (at < 0) this.childNodes.push(node); else this.childNodes.splice(at, 0, node);
    node.parentNode = this;
    return node;
  }
  /* 크로미움처럼 초점이 든 마디는 떼어 내기 직전에 blur · focusout을 보낸다(거품이 아직 바깥까지 간다). 그 처리에서 마디가 옮겨졌으면 던진다 */
  removeChild(node) {
    const doc = this.ownerDocument || this, on = doc.active;
    if (on && node.parentNode === this && node.contains?.(on) && on.isConnected) {
      doc.focusOn(null);
      if (node.parentNode !== this) throw new Error('NotFoundError: The node to be removed is no longer a child of this node.');
    }
    const at = this.childNodes.indexOf(node);
    if (at >= 0) { this.childNodes.splice(at, 1); node.parentNode = null; (this.ownerDocument || this).dropLostFocus?.(); }
    return node;
  }
  contains(other) { for (let n = other; n; n = n.parentNode) if (n === this) return true; return false; }
  nodes(items) { return items.flat().filter(x => x !== null && x !== undefined).map(x => (typeof x === 'object' ? x : this.ownerDocument.createTextNode(String(x)))); }
  append(...items) { for (const n of this.nodes(items)) this.appendChild(n); }
  prepend(...items) { const first = this.firstChild; for (const n of this.nodes(items)) this.insertBefore(n, first); }
  replaceChildren(...items) { const add = this.nodes(items); for (const c of [...this.childNodes]) this.removeChild(c); for (const n of add) this.appendChild(n); }
  remove() { this.parentNode?.removeChild(this); }
  before(...items) { const p = this.parentNode; if (p) for (const n of this.nodes(items)) p.insertBefore(n, this); }
  after(...items) { const p = this.parentNode; if (!p) return; let ref = this.nextSibling; for (const n of this.nodes(items)) p.insertBefore(n, ref); }
  replaceWith(...items) { const p = this.parentNode; if (!p) return; const ref = this.nextSibling; p.removeChild(this); for (const n of this.nodes(items)) p.insertBefore(n, ref); }
  get children() { return this.childNodes.filter(n => n.nodeType === 1); }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { return this.children.at(-1) || null; }
  get childElementCount() { return this.children.length; }
  querySelectorAll(selector) {
    const test = compile(selector), out = [];
    const walk = node => { for (const c of node.childNodes) if (c.nodeType === 1) { if (test(c, this)) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

class MiniText extends MiniNode {
  constructor(doc, data) { super(doc); this.nodeType = 3; this.data = String(data); }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v ?? ''); }
  get nodeValue() { return this.data; }
  get nextElementSibling() { return null; }
}

class MiniFragment extends MiniNode { constructor(doc) { super(doc); this.nodeType = 11; } }

const toData = key => `data-${key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}`;
const fromData = name => name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const FOCUSABLE_TAGS = new Set(['button', 'input', 'select', 'textarea']);
// 바뀌면 초점을 받을 수 있는지가 달라지는 속성. 바뀔 때마다 초점 요소를 다시 본다
const FOCUS_ATTRS = new Set(['disabled', 'hidden', 'inert', 'tabindex', 'href']);

class MiniElement extends MiniNode {
  constructor(doc, tag, ns = HTML) {
    super(doc);
    this.nodeType = 1; this.namespaceURI = ns; this.localName = ns === HTML ? tag.toLowerCase() : tag;
    this.tagName = ns === HTML ? tag.toUpperCase() : tag;
    this.attrs = new Map(); this.scrollTop = 0; this.scrollLeft = 0; this.inputValue = null; this.spaceDown = false;
    const styles = new Map();
    this.style = { setProperty: (k, v) => styles.set(k, String(v)), removeProperty: k => styles.delete(k), getPropertyValue: k => styles.get(k) ?? '', cssText: '' };
    const self = this;
    this.classList = {
      get value() { return self.getAttribute('class') || ''; },
      list() { return (self.getAttribute('class') || '').split(/\s+/).filter(Boolean); },
      contains(c) { return this.list().includes(c); },
      add(...cs) { const l = this.list(); for (const c of cs) if (!l.includes(c)) l.push(c); self.setAttribute('class', l.join(' ')); },
      remove(...cs) { self.setAttribute('class', this.list().filter(c => !cs.includes(c)).join(' ')); },
      toggle(c, force) { const on = force === undefined ? !this.contains(c) : !!force; if (on) this.add(c); else this.remove(c); return on; },
      replace(a, b) { if (!this.contains(a)) return false; this.remove(a); this.add(b); return true; },
      get length() { return this.list().length; },
      forEach(fn) { this.list().forEach(fn); },
    };
    // 심벌 열쇠(Symbol.toStringTag 따위)는 data- 속성이 아니다. 빈 객체의 기본 동작으로 넘겨 예외 없이 undefined · false로 답한다
    this.dataset = new Proxy({}, {
      get: (t, key) => (typeof key === 'string' ? (self.getAttribute(toData(key)) ?? undefined) : Reflect.get(t, key)),
      set: (t, key, value) => { if (typeof key !== 'string') return Reflect.set(t, key, value); self.setAttribute(toData(key), value); return true; },
      deleteProperty: (t, key) => { if (typeof key !== 'string') return Reflect.deleteProperty(t, key); self.removeAttribute(toData(key)); return true; },
      has: (t, key) => (typeof key === 'string' ? self.hasAttribute(toData(key)) : Reflect.has(t, key)),
      ownKeys: () => [...self.attrs.keys()].filter(n => n.startsWith('data-')).map(fromData),
      getOwnPropertyDescriptor: (t, key) => (typeof key !== 'string' ? Reflect.getOwnPropertyDescriptor(t, key) : self.hasAttribute(toData(key)) ? { enumerable: true, configurable: true, value: self.getAttribute(toData(key)) } : undefined),
    });
  }
  get nodeName() { return this.tagName; }
  getAttribute(name) { const n = String(name).toLowerCase(); return this.attrs.has(n) ? this.attrs.get(n) : null; }
  setAttribute(name, value) { const n = String(name).toLowerCase(); this.attrs.set(n, String(value)); if (FOCUS_ATTRS.has(n)) this.ownerDocument?.dropLostFocus(); }
  removeAttribute(name) { const n = String(name).toLowerCase(); this.attrs.delete(n); if (FOCUS_ATTRS.has(n)) this.ownerDocument?.dropLostFocus(); }
  hasAttribute(name) { return this.attrs.has(String(name).toLowerCase()); }
  toggleAttribute(name, force) { const on = force === undefined ? !this.hasAttribute(name) : !!force; if (on) this.setAttribute(name, ''); else this.removeAttribute(name); return on; }
  getAttributeNames() { return [...this.attrs.keys()]; }
  get id() { return this.getAttribute('id') || ''; }
  set id(v) { this.setAttribute('id', v); }
  get className() { return this.getAttribute('class') || ''; }
  set className(v) { this.setAttribute('class', v); }
  get hidden() { return this.hasAttribute('hidden'); }
  set hidden(v) { this.toggleAttribute('hidden', !!v); }
  /* inert도 hidden처럼 HTML 불리언 속성이다. 속성으로 넣어도, 값으로 넣어도 같은 것을 본다 */
  get inert() { return this.hasAttribute('inert'); }
  set inert(v) { this.toggleAttribute('inert', !!v); }
  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(v) { this.toggleAttribute('disabled', !!v); }
  get type() { return this.getAttribute('type') || (this.localName === 'button' ? 'submit' : this.localName === 'input' ? 'text' : ''); }
  set type(v) { this.setAttribute('type', v); }
  get value() { return this.inputValue ?? this.getAttribute('value') ?? ''; }
  set value(v) { this.inputValue = String(v ?? ''); }
  get tabIndex() { const t = this.getAttribute('tabindex'); return t !== null ? Number(t) : FOCUSABLE_TAGS.has(this.localName) || (this.localName === 'a' && this.hasAttribute('href')) ? 0 : -1; }
  set tabIndex(v) { this.setAttribute('tabindex', v); }
  get title() { return this.getAttribute('title') || ''; }
  set title(v) { this.setAttribute('title', v); }
  get href() { return this.getAttribute('href') || ''; }
  set href(v) { this.setAttribute('href', v); }
  get textContent() { return super.textContent; }
  set textContent(v) { this.replaceChildren(); if (v !== null && v !== undefined && String(v) !== '') this.appendChild(this.ownerDocument.createTextNode(String(v))); }
  get innerText() { return this.textContent; }
  set innerText(v) { this.textContent = v; }
  get innerHTML() { return ''; }
  set innerHTML(html) { this.replaceChildren(...parseHTML(this.ownerDocument, String(html), this.namespaceURI === SVG).childNodes.slice()); }
  get nextElementSibling() { const s = this.parentNode?.childNodes || []; for (let i = s.indexOf(this) + 1; i < s.length; i++) if (s[i].nodeType === 1) return s[i]; return null; }
  get previousElementSibling() { const s = this.parentNode?.childNodes || []; for (let i = s.indexOf(this) - 1; i >= 0; i--) if (s[i].nodeType === 1) return s[i]; return null; }
  get isContentEditable() { return false; }
  matches(selector) { return compile(selector)(this, this); }
  closest(selector) { const test = compile(selector); for (let n = this; n?.nodeType === 1; n = n.parentNode) if (test(n, n)) return n; return null; }
  focus() { this.ownerDocument.focusOn(this); }
  blur() { if (this.ownerDocument.activeElement === this) this.ownerDocument.focusOn(null); }
  click() { if (this.disabled) return; this.dispatchEvent(new MiniMouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })); }
  /**
   * 이벤트를 보낸 뒤 브라우저의 기본 동작을 흉내 낸다. 단추에서 막지 않은 Enter keydown은 누름(click)이고, 꾹 눌러 생긴
   * 반복 keydown(repeat)도 누를 때마다 누름이다. Space는 막지 않은 첫 keydown 뒤의 keyup에서 한 번 누른다
   */
  dispatchEvent(event) {
    const result = super.dispatchEvent(event);
    if (this.localName !== 'button' || this.disabled || !event || typeof event.type !== 'string') return result;
    if (event.type === 'keydown' && event.key === 'Enter' && !event.defaultPrevented) this.click();
    else if (event.type === 'keydown' && event.key === ' ' && !event.repeat) this.spaceDown = !event.defaultPrevented;
    else if (event.type === 'keyup' && event.key === ' ' && this.spaceDown) { this.spaceDown = false; if (!event.defaultPrevented) this.click(); }
    return result;
  }
  getBoundingClientRect() { return { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  getClientRects() { return []; }
  get offsetParent() { return null; }
  get offsetWidth() { return 0; } get offsetHeight() { return 0; } get offsetTop() { return 0; } get offsetLeft() { return 0; }
  get clientWidth() { return 0; } get clientHeight() { return 0; } get scrollWidth() { return 0; } get scrollHeight() { return 0; }
  scrollIntoView() {} scrollTo() {} scrollBy() {}
  animate() { return { finished: Promise.resolve(), cancel() {}, finish() {}, play() {}, pause() {}, reverse() {}, addEventListener() {}, removeEventListener() {}, onfinish: null, playState: 'finished', currentTime: 0 }; }
  getAnimations() { return []; }
  getContext() { return null; }
  setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; }
  select() {} setSelectionRange() {}
  get width() { return Number(this.getAttribute('width')) || 0; } set width(v) { this.setAttribute('width', v); }
  get height() { return Number(this.getAttribute('height')) || 0; } set height(v) { this.setAttribute('height', v); }
  /* 초점을 받을 수 있는가: 붙어 있고, 끄지 않았고, 단추 · 칸 · tabindex이며, 숨은 조상이나 inert 조상이 없다 */
  focusable() {
    if (!this.isConnected || this.disabled) return false;
    if (!(FOCUSABLE_TAGS.has(this.localName) || this.hasAttribute('tabindex') || (this.localName === 'a' && this.hasAttribute('href')))) return false;
    for (let n = this; n?.nodeType === 1; n = n.parentNode) if (n.hidden || n.inert) return false;
    return true;
  }
}

class MiniDocument extends MiniNode {
  constructor() {
    super(null);
    this.nodeType = 9; this.hidden = false; this.visibilityState = 'visible';
    link(this, { active: null, defaultView: null, documentElement: this.createElement('html'), head: this.createElement('head'), body: this.createElement('body') });
    this.documentElement.append(this.head, this.body);
    this.appendChild(this.documentElement);
  }
  createElement(tag) { return new MiniElement(this, String(tag)); }
  createElementNS(ns, tag) { return new MiniElement(this, String(tag), ns === SVG ? SVG : HTML); }
  createTextNode(text) { return new MiniText(this, text); }
  createDocumentFragment() { return new MiniFragment(this); }
  createRange() { return { selectNodeContents() {}, setStart() {}, setEnd() {}, collapse() {} }; }
  getSelection() { return { removeAllRanges() {}, addRange() {}, toString: () => '' }; }
  hasFocus() { return true; }
  get activeElement() { return this.active && this.active.isConnected && this.active.focusable() ? this.active : this.body; }
  /* 앞 요소에 focusout(거품)을, 새 요소에 focusin(거품)을 보낸다. 받을 수 없는 요소는 초점을 옮기지 않는다 */
  focusOn(el) {
    if (el && !el.focusable()) return;
    const was = this.activeElement === this.body ? null : this.activeElement;
    if (was === el) return;
    this.active = el;
    if (was) { was.dispatchEvent(new MiniFocusEvent('blur', { relatedTarget: el })); was.dispatchEvent(new MiniFocusEvent('focusout', { bubbles: true, relatedTarget: el })); }
    if (el) { el.dispatchEvent(new MiniFocusEvent('focus', { relatedTarget: was })); el.dispatchEvent(new MiniFocusEvent('focusin', { bubbles: true, relatedTarget: was })); }
  }
  /* 초점 요소가 떨어져 나가거나 초점을 받을 수 없게 되면(disabled · hidden · inert · tabindex · href) 바로 blur · focusout을 보내고 비운다 */
  dropLostFocus() {
    const was = this.active;
    if (!was || (was.isConnected && was.focusable())) return;
    this.active = null;
    was.dispatchEvent(new MiniFocusEvent('blur', { relatedTarget: null }));
    was.dispatchEvent(new MiniFocusEvent('focusout', { bubbles: true, relatedTarget: null }));
  }
}

/* ── HTML 넣기: 화면 코드가 쓰는 잘 짠 꼴만 읽는다(주석, 태그, 따옴표 속성, 빈 요소, 글) ── */
function parseHTML(doc, html, inSvg = false) {
  const root = doc.createDocumentFragment();
  const stack = [{ node: root, svg: inSvg }];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)|</g;
  let m;
  while ((m = re.exec(html))) {
    const top = stack.at(-1);
    if (m[0].startsWith('<!--')) continue;
    if (m[5] !== undefined || m[0] === '<') { top.node.appendChild(doc.createTextNode(decode(m[5] ?? '<'))); continue; }
    const [, close, tag, attrText, self] = m;
    const name = tag.toLowerCase();
    if (close) { for (let i = stack.length - 1; i > 0; i--) if (stack[i].node.localName.toLowerCase() === name) { stack.length = i; break; } continue; }
    const svg = top.svg || name === 'svg';
    const el = svg ? doc.createElementNS(SVG, tag) : doc.createElement(tag);
    for (const a of attrText.matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) el.setAttribute(a[1], decode(a[2] ?? a[3] ?? a[4] ?? ''));
    top.node.appendChild(el);
    if (!self && !(VOID.has(name) && !svg)) stack.push({ node: el, svg });
  }
  return root;
}

/* ── 선택자 ── */
const compiled = new Map();
function compile(selector) {
  const key = String(selector);
  if (!compiled.has(key)) {
    const list = parseList(key);
    compiled.set(key, (el, scope) => list.some(parts => matchComplex(el, parts, parts.length - 1, scope)));
  }
  return compiled.get(key);
}
function splitTop(text, sep) {
  const out = []; let depth = 0, quote = '', from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) { if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === sep && depth === 0) { out.push(text.slice(from, i)); from = i + 1; }
  }
  out.push(text.slice(from));
  return out;
}
function parseList(text) {
  return splitTop(text, ',').map(part => {
    const parts = [];
    let comb = ' ';
    // 묶음 사이의 「>」 앞뒤 빈칸을 하나로 접는다
    const tokens = [];
    let buf = '', depth = 0, quote = '';
    for (const c of part.trim()) {
      if (quote) { buf += c; if (c === quote) quote = ''; continue; }
      if (c === '"' || c === "'") { quote = c; buf += c; continue; }
      if (c === '(' || c === '[') depth++;
      if (c === ')' || c === ']') depth--;
      if (depth === 0 && (c === ' ' || c === '>')) { if (buf) tokens.push(buf); buf = ''; if (c === '>') tokens.push('>'); continue; }
      buf += c;
    }
    if (buf) tokens.push(buf);
    for (const t of tokens) {
      if (t === '>') { comb = '>'; continue; }
      parts.push({ comb: parts.length ? comb : null, compound: parseCompound(t) });
      comb = ' ';
    }
    if (!parts.length) throw new SyntaxError(`빈 선택자: ${text}`);
    return parts;
  });
}
function parseCompound(text) {
  const c = { tag: null, id: null, classes: [], attrs: [], nots: [], scope: false, focus: false, never: false };
  let i = 0;
  const ident = () => { const m = /^[\w-]+/.exec(text.slice(i)); if (!m) throw new SyntaxError(`선택자를 읽지 못함: ${text}`); i += m[0].length; return m[0]; };
  if (text[0] === '*') i = 1;
  else if (/^[a-zA-Z]/.test(text)) c.tag = ident().toLowerCase();
  while (i < text.length) {
    const ch = text[i];
    if (ch === '#') { i++; c.id = ident(); }
    else if (ch === '.') { i++; c.classes.push(ident()); }
    else if (ch === '[') {
      let j = i + 1, quote = '';
      for (; j < text.length; j++) { const q = text[j]; if (quote) { if (q === quote) quote = ''; } else if (q === '"' || q === "'") quote = q; else if (q === ']') break; }
      const end = text.slice(i + 1, j);
      const m = /^\s*([\w:-]+)\s*(?:([~^$*|]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+)))?\s*$/.exec(end);
      if (!m) throw new SyntaxError(`속성 선택자를 읽지 못함: ${text}`);
      c.attrs.push({ name: m[1].toLowerCase(), op: m[2] || null, value: m[3] ?? m[4] ?? m[5] ?? '' });
      i += end.length + 2;
    } else if (ch === ':') {
      i++;
      const name = ident();
      if (name === 'not') {
        let depth = 0, j = i;
        for (; j < text.length; j++) { if (text[j] === '(') depth++; else if (text[j] === ')' && --depth === 0) break; }
        c.nots.push(parseList(text.slice(i + 1, j)));
        i = j + 1;
      } else if (name === 'scope') c.scope = true;
      else if (name === 'focus') c.focus = true;
      else if (name === 'focus-visible' || name === 'hover') c.never = true;
      else throw new SyntaxError(`모르는 선택자: :${name}`);
    } else throw new SyntaxError(`선택자를 읽지 못함: ${text}`);
  }
  return c;
}
function matchCompound(el, c, scope) {
  if (c.never) return false;
  if (c.tag && el.localName.toLowerCase() !== c.tag) return false;
  if (c.id && el.id !== c.id) return false;
  if (c.scope && el !== scope) return false;
  if (c.focus && el.ownerDocument.activeElement !== el) return false;
  for (const k of c.classes) if (!el.classList.contains(k)) return false;
  for (const a of c.attrs) {
    const v = el.getAttribute(a.name);
    if (v === null) return false;
    if (a.op === '=' && v !== a.value) return false;
    if (a.op === '^=' && !(a.value && v.startsWith(a.value))) return false;
    if (a.op === '$=' && !(a.value && v.endsWith(a.value))) return false;
    if (a.op === '*=' && !(a.value && v.includes(a.value))) return false;
    if (a.op === '~=' && !v.split(/\s+/).includes(a.value)) return false;
    if (a.op === '|=' && !(v === a.value || v.startsWith(`${a.value}-`))) return false;
  }
  for (const list of c.nots) if (list.some(parts => matchComplex(el, parts, parts.length - 1, scope))) return false;
  return true;
}
function matchComplex(el, parts, i, scope) {
  if (!matchCompound(el, parts[i].compound, scope)) return false;
  if (i === 0) return true;
  if (parts[i].comb === '>') { const p = el.parentNode; return p?.nodeType === 1 ? matchComplex(p, parts, i - 1, scope) : false; }
  for (let p = el.parentNode; p?.nodeType === 1; p = p.parentNode) if (matchComplex(p, parts, i - 1, scope)) return true;
  return false;
}

/**
 * 창 하나를 만든다. 움직임은 줄인 판(prefers-reduced-motion)으로 답하고, 검정 구 무대는 WebGL · canvas 없이 그린다.
 * @returns { window, document }
 */
export function createMiniWindow({ width = 1440, height = 900 } = {}) {
  const document = new MiniDocument();
  const window = new Target();
  const media = query => ({ media: query, matches: /reduce/.test(query) || /hover:\s*hover/.test(query), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
  Object.assign(window, {
    document, window: null, self: null, __errors: [], __synkOrbNoWebGL: true, __synkOrbNoCanvas: true,
    innerWidth: width, innerHeight: height, devicePixelRatio: 1, localStorage: null,
    location: { href: 'synk-desktop://platform/index.html', protocol: 'synk-desktop:', host: 'platform', origin: 'synk-desktop://platform' },
    navigator: { userAgent: 'mini-dom', language: 'ko-KR', languages: ['ko-KR'], platform: 'Win32', clipboard: { writeText: async () => {} } },
    performance: globalThis.performance, crypto: globalThis.crypto,
    setTimeout: (...a) => setTimeout(...a), clearTimeout: id => clearTimeout(id), setInterval: (...a) => setInterval(...a), clearInterval: id => clearInterval(id),
    requestAnimationFrame: cb => setTimeout(() => cb(globalThis.performance.now()), 16), cancelAnimationFrame: id => clearTimeout(id),
    matchMedia: media, getComputedStyle: () => new Proxy({ getPropertyValue: () => '' }, { get: (t, k) => (k in t ? t[k] : '') }),
    getSelection: () => document.getSelection(),
    ResizeObserver: Observer, IntersectionObserver: Observer, MutationObserver: Observer,
    Event: MiniEvent, CustomEvent: MiniCustomEvent, KeyboardEvent: MiniKeyboardEvent, MouseEvent: MiniMouseEvent, PointerEvent: MiniMouseEvent, FocusEvent: MiniFocusEvent,
  });
  window.window = window; window.self = window;
  document.defaultView = window;
  return { window, document };
}
