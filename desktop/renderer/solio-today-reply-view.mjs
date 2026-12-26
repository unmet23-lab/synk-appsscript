/* 「오늘」의 답장 칸 그리기(2026-12-24). 장면은 solio-today-reply.mjs가 짓고, 목록 뷰(solio-today-list-view.mjs)가 넘겨받아(writer) 문의의 자세히 안에 세운다. 한 장씩 보기도 같은 마디를 쓴다.
   누를 것은 여기서 만들지 않는다. 단추는 모두 목록 뷰가 장면의 단추 목록에서 짓는다.
   글 칸은 늘 고칠 수 있다. 적는 동안에는 칸을 다시 짓지 않고 둘레만 바꾸며(graft), 칸의 글은 앱이 글을 바꿨을 때(rev)만 새로 넣는다. 커서와 한글 조합이 끊기지 않아야 한다.
   목록 뷰는 한글을 조합하는 동안의 글을 보내지 않지만 이 칸들은 보낸다. 첫 낱자를 조합하던 채 단추를 눌러도 단추가 그 순간 바뀌지 않는다 */
import { shown, tidy, settle as neat } from './solio-num-field.mjs';

/* 자세히를 다시 지을지 견줄 때 쓰는 답장. 화면에서 적고 있는 글과 값은 뺀다. 적지 않은 글은 넣는다: 앱이 글을 바꾸면 보이는 글도 바뀐다 */
const sig = w => ({ ...w, text: w.live ? '' : w.text, focus: w.focus?.n || 0, price: w.price ? { ...w.price, value: '' } : null });

const chain = (node, top) => { const out = []; for (let n = node; n && n !== top; n = n.parentNode) out.push(n); return out; };
const byField = (box, name) => [...box.querySelectorAll('[data-field]')].find(n => n.dataset.field === name) || null;
function sameAttrs(to, from) {
  for (const name of to.getAttributeNames()) if (!from.hasAttribute(name)) to.removeAttribute(name);
  for (const name of from.getAttributeNames()) if (to.getAttribute(name) !== from.getAttribute(name)) to.setAttribute(name, from.getAttribute(name));
}
/* 새로 지은 판(next)을 지금 판(wrap)에 옮겨 심는다. 초점이 있는 칸은 그 자리에 두고, 칸에 이르는 줄기마다 앞뒤 형제만 새것으로 바꾼다.
   칸을 떼었다 붙이면 초점과 조합이 끊긴다. 새 판에 같은 자리의 칸이 없으면 하지 않는다(false) */
function graft(wrap, next, field) {
  const twin = byField(next, field.dataset.field);
  if (!twin) return false;
  const old = chain(field, wrap), now = chain(twin, next);
  if (old.length !== now.length || old.some((n, i) => n.tagName !== now[i].tagName)) return false;
  for (let i = old.length - 1; i >= 0; i--) {
    const keep = old[i], up = keep.parentNode, sib = [...now[i].parentNode.childNodes], at = sib.indexOf(now[i]);
    for (const n of [...up.childNodes]) if (n !== keep) n.remove();
    for (const n of sib.slice(0, at)) up.insertBefore(n, keep);
    for (const n of sib.slice(at + 1)) up.append(n);
    sameAttrs(keep, now[i]);
  }
  return true;
}

export function createReplyView(doc, { mk, num, table, send = () => {} }) {
  const revs = new WeakMap();   // 글 칸 → 그 칸에 넣은 글의 번호
  let asked = 0;                // 마지막으로 들어준 초점 부탁
  function live(node, name, w) {
    const key = node.dataset.field = `reply:${name}:${w.key}`;
    node.setAttribute('autocomplete', 'off');
    node.addEventListener('input', e => { if (e.isComposing) send({ act: 'field', key, value: String(node.value) }); });
    // 칸을 떠나면 적던 글을 본체에도 바로 남긴다
    node.addEventListener('blur', () => send({ act: 'field', key: `reply:rest:${w.key}`, value: '' }));
    return node;
  }
  const lines = (cls, list) => { const ul = mk(doc, 'ul', cls); for (const t of list) ul.append(num(doc, mk(doc, 'li'), t)); return ul; };

  /* 받은 글. 첫 줄은 메일 제목이고, 잇달아 온 글은 사이를 띄운다. 길면 이 상자 안에서 굴린다 */
  function letter({ said = '', who = '' }, w) {
    const box = mk(doc, 'div', 'd-quote r-said');
    let gap = false;
    String(said).split(/\r?\n/).map(t => t.trim()).forEach((t, i) => {
      if (!t) { gap = box.childElementCount > 0; return; }
      box.append(mk(doc, 'p', [i === 0 && w.titled ? 'r-sub' : '', gap ? 'gap' : ''].filter(Boolean).join(' '), t));
      gap = false;
    });
    if (!box.childElementCount) return null;
    box.tabIndex = 0;
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', `받은 글, ${who}`);
    return box;
  }
  function price(p, w) {
    const lab = mk(doc, 'label', 'd-f r-price'), box = mk(doc, 'span', 'tk-num'), input = live(mk(doc, 'input'), 'price', w);
    input.type = 'text';
    input.setAttribute('inputmode', 'numeric');
    input.setAttribute('maxlength', '13');
    input.value = shown(p.value);
    // 쉼표를 먼저 찍고 나서 목록 뷰가 그 값을 보낸다
    input.addEventListener('input', e => { if (!e.isComposing) tidy(input, e.inputType); });
    input.addEventListener('blur', () => neat(input));
    // 값을 적고 Enter를 누르면 견적을 쓴다. 답장이 나가는 단추는 누르지 않는다
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && !(e.isComposing || e.repeat || e.ctrlKey || e.metaKey)) { e.preventDefault(); send({ act: 'c', id: `act:${w.key}:fill` }); } });
    box.append(input, mk(doc, 'i', '', '원'));
    lab.append(mk(doc, 'span', '', p.label), box);
    return lab;
  }
  function text(w) {
    const head = mk(doc, 'div', 'r-head'), area = live(mk(doc, 'textarea', 'tk-text r-text'), 'text', w);
    head.append(mk(doc, 'p', 'd-lb', w.label));
    if (w.to) head.append(mk(doc, 'span', 'r-to', `받는 주소 ${w.to}`));
    area.value = w.text;
    revs.set(area, w.rev);
    area.setAttribute('maxlength', String(w.max));
    area.setAttribute('placeholder', w.hint);
    area.setAttribute('spellcheck', 'false');
    area.setAttribute('rows', '6');
    area.setAttribute('aria-label', w.label);
    if (w.lock) area.setAttribute('readonly', '');
    return [head, area];
  }
  /* 받은 글 아래에 서는 것: 새 글이 왔다는 말, 답하지 않은 말, 이렇게 읽었다는 말, 값 칸, 견적 한 줄, 글 칸, 함께 들어가는 주소를 알리는 말 */
  function build(w, ask) {
    const out = [letter(ask, w)];
    if (w.late) { const p = mk(doc, 'p', 'r-late', w.late); p.setAttribute('role', 'status'); out.push(p); }
    if (w.open.length) out.push(mk(doc, 'p', 'd-lb', w.openTitle), lines('r-open', w.open));
    if (w.why.length) out.push(lines('r-why', w.why));
    if (w.price) out.push(price(w.price, w));
    if (w.quote) { const t = table([w.quote]); t.classList.add('r-quote'); out.push(t); }
    if (w.show) out.push(...text(w));
    if (w.tip) out.push(mk(doc, 'p', 'r-tip', w.tip));
    return out.filter(Boolean);
  }
  /* 그린 뒤 한 번: 앱이 바꾼 글을 칸에 넣고, 부탁받은 칸에 초점을 준다 */
  function settle(pane, w) {
    const area = byField(pane, `reply:text:${w.key}`);
    if (area) { if (area.value !== w.text && !(w.live && revs.get(area) === w.rev)) area.value = w.text; revs.set(area, w.rev); }
    if (!w.focus || w.focus.n <= asked) return;
    asked = w.focus.n;
    const to = byField(pane, `reply:${w.focus.on}:${w.key}`);
    if (!to) return;
    to.focus({ preventScroll: true });
    try { to.setSelectionRange(to.value.length, to.value.length); } catch { /* 커서를 옮기지 못하면 처음에 둔다 */ }
    to.scrollIntoView?.({ block: to.offsetHeight > pane.clientHeight / 2 ? 'end' : 'nearest' });
  }
  return { sig, graft, build, settle };
}
