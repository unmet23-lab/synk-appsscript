// 화면 조각 만들기. 사용자 글은 언제나 텍스트 노드로만 들어간다.
// HTML 문자열을 넣는 속성(innerHTML 같은 것)과 문자열 이벤트 속성은 받지 않는다.

const FORBIDDEN = new Set(['innerHTML', 'outerHTML', 'srcdoc', 'insertAdjacentHTML']);
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction']);

export function safeUrl(value) {
  const text = String(value ?? '').trim();
  if (/^(?:https?:|\/|\.\/|#|mailto:)/i.test(text) && !/^\/\//.test(text)) return text;
  return '#';
}

export function createH(doc = globalThis.document) {
  function append(node, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) { for (const c of child) append(node, c); return; }
    if (typeof child === 'string' || typeof child === 'number') node.append(doc.createTextNode(String(child)));
    else node.append(child);
  }
  return function h(tag, props = {}, ...children) {
    const node = doc.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value === undefined || value === null || value === false) continue;
      if (FORBIDDEN.has(key)) throw new Error('UNSAFE_PROP:' + key);
      if (key.startsWith('on')) {
        if (typeof value !== 'function') throw new Error('UNSAFE_PROP:' + key);
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = String(value);
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else if (key === 'style') throw new Error('UNSAFE_PROP:style');
      else if (URL_ATTRS.has(key)) node.setAttribute(key, safeUrl(value));
      else if (value === true) node.setAttribute(key, '');
      else node.setAttribute(key, String(value));
    }
    append(node, children);
    return node;
  };
}
