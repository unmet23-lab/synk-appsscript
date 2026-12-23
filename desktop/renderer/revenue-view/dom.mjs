export function makeEl(doc, tag, className = '', text = undefined) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

export function isDisabled(btn) {
  return Boolean(btn?.disabled || btn?.getAttribute?.('aria-disabled') === 'true');
}

export function rmAttr(el, name) {
  if (el && typeof el.removeAttribute === 'function') el.removeAttribute(name);
}
