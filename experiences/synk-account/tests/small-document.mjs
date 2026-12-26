// 화면 글 바꾸기(src/overlay.mjs)를 브라우저 없이 돌려 볼 작은 문서. parse5가 읽은 나무에 그 파일이 쓰는 만큼만 붙였다.
// 실제 브라우저에서의 모습은 qa/languages-20261226이 본다.
import { parse } from 'parse5';

const TOKEN = /#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]|([a-z][\w-]*|\*)/g;
const one = (el, selector) => [...selector.matchAll(TOKEN)].every(([, id, name, attr, value, tag]) => id ? el.getAttribute('id') === id : name ? (el.getAttribute('class') || '').split(/\s+/).includes(name)
  : attr ? el.getAttribute(attr) !== null && (value === undefined || el.getAttribute(attr) === value) : tag === '*' || el.tagName === tag);
const matches = (el, selectors) => selectors.split(',').some(selector => one(el, selector.trim()));

class Leaf {
  constructor(nodeType, nodeValue, parent) { Object.assign(this, { nodeType, nodeValue, parentElement: parent, childNodes: [] }); }
  get textContent() { return this.nodeValue; }
}
class Element {
  constructor(source, parent) {
    Object.assign(this, { nodeType: 1, tagName: source.tagName, parentElement: parent, attributes: new Map((source.attrs || []).map(({ name, value }) => [name, value])) });
    this.childNodes = (source.content || source).childNodes.filter(node => node.nodeName !== '#documentType').map(node => node.nodeName === '#text' ? new Leaf(3, node.value, this) : node.nodeName === '#comment' ? new Leaf(8, node.data, this) : new Element(node, this));
  }
  get children() { return this.childNodes.filter(node => node.nodeType === 1); }
  get textContent() { return this.childNodes.filter(node => node.nodeType !== 8).map(node => node.textContent).join(''); }
  set textContent(value) { this.childNodes = value ? [new Leaf(3, value, this)] : []; }
  get lang() { return this.getAttribute('lang') || ''; }
  set lang(value) { this.setAttribute('lang', value); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  setAttribute(name, value) { this.attributes.set(name, value); }
  closest(selectors) { for (let el = this; el; el = el.parentElement) if (matches(el, selectors)) return el; return null; }
  querySelectorAll(selectors) { return this.children.flatMap(el => [...(matches(el, selectors) ? [el] : []), ...el.querySelectorAll(selectors)]); }
  replaceChildren(...parts) { this.childNodes = parts.map(part => typeof part === 'string' ? new Leaf(3, part, this) : Object.assign(part, { parentElement: this })); }
}
const texts = node => node.childNodes.flatMap(child => child.nodeType === 3 ? [child] : texts(child));

export class SmallDocument extends EventTarget {
  constructor(html) { super();this.documentElement = new Element(parse(html).childNodes.find(node => node.nodeName === 'html'), null); }
  getElementById(id) { return this.querySelectorAll(`#${id}`)[0] ?? null; }
  querySelectorAll(selectors) { return this.documentElement.querySelectorAll(selectors); }
  createTreeWalker(root) { const list = texts(root);return { nextNode: () => list.shift() ?? null }; }
  texts(root = this.documentElement) { return texts(root); }
}
// 앱이 화면을 고친 뒤 브라우저가 알리는 일을 대신한다: observed()로 마지막에 붙은 판을 얻어 바뀐 자리를 넘긴다
export function watchWrites() {
  const live = new Set();
  globalThis.MutationObserver = class { constructor(callback) { this.callback = callback; } observe() { live.add(this); } disconnect() { live.delete(this); } };
  return { count: () => live.size, tell: records => { for (const { callback } of live) callback(records); } };
}
