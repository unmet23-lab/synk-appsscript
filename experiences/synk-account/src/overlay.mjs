// 화면에 그려진 한국어 글을 고르신 말로 바꿔 보이는 틀. 글만 바꾼다. 주소, 단추의 동작, 보내는 값, 손님이 적으신 글(입력 칸)은 건드리지 않는다.
// 앱은 지금처럼 한국어로만 그린다. 바뀐 글은 화면에 나오기 전에(MutationObserver는 그리기 전에 돈다) find가 아는 것만 바꾸므로 한국어가 스치지 않는다.
//   find(글, 요소)   그 말로 옮긴 글. 모르는 글이면 null이고, 그 글은 그대로 둔다
//   frames          글과 요소가 섞인 문장을 통째로 찾을지. 말마다 어순이 달라 조각마다 옮기면 문장이 되지 않는 곳에 쓴다.
//                   안의 요소는 {0}, {1}로 적혀 find에 간다. 요소는 만들지 않고 옮겨 놓기만 하므로 id와 동작이 그대로 남는다
//   keep            한국어 그대로 둘 곳의 고르개. 그 요소에 lang="ko"를 적어, 읽어 주는 기기가 한국어로 읽게 한다
const HANGUL = /[가-힣]/, ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];
const KEEP = 'script,style,textarea,[contenteditable="true"],[data-keep-language]';
const HANDOVER = 'synk-overlay'; // 먼저 뜬 작은 판(early.mjs)이 물러나는 신호
const swapped = new WeakMap(); // 바꿔 보인 글 노드 → { raw 앱이 적은 글, shown 보이는 글 }

// 앱이 그 자리에 적은 글. 앱이 「같은 글이면 다시 적지 않는다」를 가릴 때 textContent 대신 쓴다. 바꿔 보이는 것이 없으면 textContent와 같다.
export function written(node) {
  if (!node?.childNodes?.length) { const was = node?.nodeType === 3 && swapped.get(node);return was && was.shown === node.nodeValue ? was.raw : node?.textContent; }
  return [...node.childNodes].map(child => child.nodeType === 8 ? '' : written(child)).join('');
}

export function startOverlay({ doc = globalThis.document, lang, find, frames = false, keep = '' }) {
  const root = doc?.documentElement; if (!root) return;
  doc.dispatchEvent(new Event(HANDOVER));
  root.lang = lang;
  const kept = keep ? `${KEEP},${keep}` : KEEP, off = node => { const el = node.nodeType === 1 ? node : node.parentElement;return !el || !!el.closest(kept); };
  const text = node => {
    const raw = node.nodeValue;
    if (!HANGUL.test(raw) || swapped.get(node)?.shown === raw || off(node)) return;
    const next = find(raw, node.parentElement); if (next === null) return;
    const shown = (/^\s/.test(raw) ? ' ' : '') + next + (/\s$/.test(raw) ? ' ' : '');
    swapped.set(node, { raw, shown });node.nodeValue = shown;
  };
  const attrs = el => {
    if (off(el)) return;
    for (const name of ATTRS) { const raw = el.getAttribute(name), next = raw && HANGUL.test(raw) ? find(raw, el) : null;if (next !== null) el.setAttribute(name, next); }
  };
  const frame = el => {
    const parts = [...el.childNodes].filter(node => node.nodeType !== 8), kids = [...el.children];
    if (!kids.length || !parts.some(node => node.nodeType === 3 && HANGUL.test(node.nodeValue)) || off(el)) return;
    const next = find(parts.map(node => node.nodeType === 1 ? `{${kids.indexOf(node)}}` : node.nodeValue).join(''), el);
    if (next !== null) el.replaceChildren(...next.split(/\{(\d)\}/).map((part, i) => i % 2 ? kids[part] : part).filter(part => part !== ''));
  };
  const sweep = node => {
    if (node.nodeType === 3) return text(node);
    if (node.nodeType !== 1) return;
    if (keep) for (const el of [node, ...node.querySelectorAll(keep)]) if (el.closest(keep) === el) el.lang = 'ko';
    if (frames) for (const el of [node, ...node.querySelectorAll('*')]) frame(el);
    attrs(node);for (const el of node.querySelectorAll('[aria-label],[placeholder],[title],[alt]')) attrs(el);
    const walker = doc.createTreeWalker(node, 4);for (let next; (next = walker.nextNode());) text(next);
  };
  sweep(root);
  const observer = new MutationObserver(records => {
    for (const { type, target, addedNodes } of records) {
      if (type === 'characterData') text(target);
      else if (type === 'attributes') attrs(target);
      else { if (frames) frame(target);for (const node of addedNodes) sweep(node); }
    }
  });
  observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  doc.addEventListener(HANDOVER, () => observer.disconnect(), { once: true });
}
