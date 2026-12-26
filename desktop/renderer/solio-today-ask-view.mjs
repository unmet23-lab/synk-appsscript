/* 받은 문의 하나로 답장과 견적의 카드 그리기(2026-12-23). 장면은 solio-today-ask.mjs가 짓고, 한 장씩 보기의 뷰(solio-today-deck-view.mjs)가 이 카드를 방 옆에 세운다.
   카드의 모양과 글자는 한 장씩 보기의 카드(.tl-detail)와 같고, 써 둔 답장을 바로 내미는 차례(ready)의 받은 글과 답하지 않은 말과 견적 한 줄은 메일 답장과 같다(solio-today-reply.css). 단추는 data-ask, 칸은 data-af 하나로만 짓고, 누르거나 적으면 send({ act: 'ask', do, value })를 보낸다.
   차례나 여쭐 칸이 바뀔 때만 다시 짓고, 그 밖에는 달라진 글만 바꾼다. 적던 칸과 글자 자리는 그대로 남는다 */
import { ASK_IMAGE_MAX } from './solio-today-ask.mjs';
import { settle, shown, tidy } from './solio-num-field.mjs';

const HOLD_MS = 600;   // 큰 단추가 다음 일로 막 바뀌었거나 못 하는 까닭을 막 말한 때에는 잇달아 누른 손을 받지 않는다

export function createTodayAskView(body, send, doc, { mk, num, icon, reduced = () => false, reveal = () => {} }) {
  const win = doc.defaultView, ask = (what, value) => send({ act: 'ask', do: what, value });
  const el = mk('section', 'tl-detail tk'), top = mk('div', 'dk-top'), file = mk('input', 'tk-file');
  el.setAttribute('aria-label', '받은 문의로 답장과 견적 만들기');
  el.hidden = true;
  top.append(mk('b', 'dk-who', '몽글'));
  Object.assign(file, { type: 'file', accept: 'image/png,image/jpeg', tabIndex: -1 });
  file.setAttribute('aria-hidden', 'true');
  let wrap = null, at = '', sc = null, now = null, turned = 0, main = '', missed = '';
  const clock = () => (typeof win?.performance?.now === 'function' ? win.performance.now() : Date.now());
  const setText = (n, t) => { if (n.textContent !== t) n.textContent = t; };
  const button = (id, cls) => { const b = mk('button', cls); b.type = 'button'; b.dataset.ask = id; return b; };

  /* 일하는 동안에는 단추를 잠그지 않고 받지만 않는다. 누른 단추가 잠기면 초점이 달아나 키보드로 이어 갈 수 없다 */
  const lock = (b, off) => { b.disabled = !!off && !sc.busy; b.setAttribute('aria-disabled', String(!!off)); };

  function fieldOf(f) {
    const lab = mk('label', `d-f tk-${f.key}`), input = mk('input');
    input.type = f.kind === 'date' ? 'date' : f.kind === 'time' ? 'time' : 'text';
    if (f.kind === 'num') input.inputMode = 'numeric';
    if (f.max) input.maxLength = f.kind === 'num' ? f.max + 4 : f.max;
    if (f.hint) input.placeholder = f.hint;
    if (f.min) input.min = f.min;
    // 끝나는 날이 없으면 「20261226」처럼 이어 치실 때 연도 칸이 여섯 자리까지 받아 엉뚱한 날이 된다
    if (f.kind === 'date') input.max = '9999-12-31';
    input.autocomplete = 'off'; input.spellcheck = false;
    input.dataset.af = f.key;
    input.value = f.kind === 'num' ? shown(f.value) : f.value;
    if (f.unit) { const box = mk('span', 'tk-num'); box.append(input, mk('i', '', f.unit)); lab.append(mk('span', '', f.label), box); } else lab.append(mk('span', '', f.label), input);
    return lab;
  }
  /* 써 둔 답장 위의 받은 글(whole)은 온 그대로 다 보이고, 길면 그 안에서 굴린다 */
  function quoteBox(lines, whole = false) {
    const q = mk('div', whole ? 'd-quote r-said' : 'd-quote');
    for (const t of lines) q.append(mk('p', '', t));
    if (whole) { q.tabIndex = 0; q.setAttribute('role', 'group'); q.setAttribute('aria-label', '받은 글'); }
    return q;
  }
  /* 달라졌을 때만 다시 짓고, 비었으면 감춘다 */
  function fillIn(n, rows, make) {
    const k = JSON.stringify(rows);
    if (n.dataset.k !== k) { n.dataset.k = k; n.replaceChildren(...rows.flatMap(make)); }
    n.hidden = !rows.length;
  }

  function build(s) {
    const box = mk('div', 'd-wrap enter'), h = mk('h2', 'd-h', s.title), out = [h];
    h.tabIndex = -1;
    now = { h };
    if (s.lead) out.push(mk('p', 'd-lead', s.lead));
    if (s.step === 'paste') {
      const area = mk('textarea', 'tk-text'), row = mk('div', 'tk-links');
      Object.assign(area, { value: s.text, placeholder: s.hint, maxLength: 12000, spellcheck: false });
      area.setAttribute('aria-label', '받은 문의');
      area.dataset.af = 'text';
      for (const l of s.links) { const b = button(l.id, 'tk-link'); b.textContent = l.label; row.append(b); }
      out.push(area, row);
      now.area = area; now.links = [...row.children];
    } else {
      const ready = s.step === 'ready';
      out.push(quoteBox(s.quote, ready));
      if (ready) {
        now.openTitle = mk('p', 'd-lb', s.openTitle); now.open = mk('ul', 'r-open'); now.why = mk('ul', 'r-why'); now.facts = mk('dl', 'd-tab r-quote');
        out.push(now.openTitle, now.open, now.why, now.facts);
      }
      if (s.step === 'fill') {
        now.facts = mk('dl', 'd-tab');
        if (s.facts.length) out.push(now.facts);
        if (s.fields.length) { now.form = mk('div', 'd-form tk-form'); now.form.append(...s.fields.map(fieldOf)); out.push(now.form); }
        now.total = mk('p', 'tk-total'); now.paper = mk('div', 'tk-paper'); now.sheet = mk('div', 'tk-sheet');
        now.sheet.append(mk('p', 'd-lb', '적어 두신 가격표'), now.paper); out.push(now.total, now.sheet);
      } else {
        const d = mk('div', 'd-draft'); d.tabIndex = 0; d.setAttribute('aria-label', s.draft.label);
        now.draft = mk('div', 'd-txt'); d.append(now.draft);
        out.push(mk('p', 'd-lb', s.draft.label), d);
      }
    }
    now.wait = mk('p', 'd-note tk-wait'); now.tip = mk('p', 'd-note'); now.note = mk('p', 'd-note');
    now.wait.setAttribute('role', 'status');
    now.bar = mk('div', 'd-btns dk-bar');
    now.go = button('', 'btn big'); now.rest = mk('div', 'tk-rest');
    now.bar.append(now.go, now.rest);
    box.append(...out, now.wait, now.tip, now.note, now.bar);
    return box;
  }
  /* 받는 날을 고치자 여쭐 칸이 늘었으면(요일마다 값이 다른 가게) 카드를 다시 짓지 않고 그 칸만 제자리에 더한다. 적던 칸에서 커서가 떠나지 않는다 */
  function widen(s, was) {
    const on = doc.activeElement, keys = s.fields.map(f => f.key), had = was.split('|').at(-1).split(',');
    if (!now?.form?.contains(on) || s.want || was !== `${s.key}|${s.step}|${had.join()}` || !had.every(k => keys.includes(k))) return false;
    let next = now.form.firstChild;
    for (const f of s.fields) if (had.includes(f.key)) next = next.nextSibling; else now.form.insertBefore(fieldOf(f), next);
    if (!s.facts.length) now.facts.remove();
    return true;
  }
  function patch(s) {
    setText(now.h, s.title);
    if (now.area && doc.activeElement !== now.area && now.area.value !== s.text) now.area.value = s.text;
    if (now.facts) fillIn(now.facts, s.facts, ([a, b]) => [mk('dt', '', a), num(mk('dd'), b)]);
    if (now.open) { fillIn(now.open, s.open, t => [num(mk('li'), t)]); now.openTitle.hidden = !s.open.length; fillIn(now.why, s.why, t => [num(mk('li'), t)]); }
    for (const f of s.fields) {
      const input = wrap.querySelector(`[data-af="${f.key}"]`), v = f.kind === 'num' ? shown(f.value) : f.value;
      if (!input) continue;
      if (doc.activeElement !== input && input.value !== v) input.value = v;
      // 품목을 고치면 세는 말도 달라진다(「한 장 가격」, 「10장」)
      const lab = input.closest('label'), unit = lab.querySelector('i');
      setText(lab.firstChild, f.label);
      if (unit) setText(unit, f.unit);
    }
    if (now.sheet) {
      const sheet = s.sheet || [], k = JSON.stringify(sheet);
      now.sheet.hidden = !sheet.length;
      // 긴 가격표면 지금 품목이 적힌 줄부터 보인다
      if (now.seen !== k) { now.seen = k; now.paper.replaceChildren(...sheet.map(([t, bold]) => mk(bold ? 'b' : 'span', '', t))); const at = now.paper.querySelector('b'); now.paper.scrollTop = at ? at.offsetTop - now.paper.offsetTop - 25 : 0; }
    }
    if (now.total) { num(now.total, s.total); now.total.hidden = !s.total; }
    if (now.draft && now.draft.textContent !== s.draft.text) now.draft.textContent = s.draft.text;
    num(now.wait, s.wait || ''); now.wait.hidden = !s.wait;
    // 읽은 내용에 딸린 말(「퀵 15,000원은 넣지 않았습니다」)은 다른 안내가 떠도 가리지 않는다
    setText(now.tip, s.tip); now.tip.hidden = !s.tip || (!!s.note && s.step !== 'fill');
    setText(now.note, s.note); now.note.hidden = !s.note;
    now.note.classList.toggle('fail', s.fail);
    now.note.setAttribute('role', s.fail ? 'alert' : 'status');
    for (const n of wrap.querySelectorAll('input,textarea')) n.readOnly = !!s.busy;
    if (now.links) s.links.forEach((l, i) => { setText(now.links[i], l.label); lock(now.links[i], l.disabled); });
    const go = s.acts.find(a => a.go), rest = [...s.acts.filter(a => !a.go), ...(s.step === 'fill' && s.more && s.facts.length ? [{ id: 'fix', label: '읽은 내용 고치기', disabled: s.busy }] : [])];
    if (main !== go.id) { main = go.id; turned = clock(); }
    now.go.dataset.ask = go.id;
    num(now.go, go.label);
    lock(now.go, go.disabled); now.go.classList.toggle('go', go.go);
    now.go.setAttribute('aria-busy', String(!!go.busy));
    const k = rest.map(a => a.id).join();
    if (now.rest.dataset.k !== k) { now.rest.dataset.k = k; now.rest.replaceChildren(...rest.map(a => button(a.id, 'dk-more'))); }
    rest.forEach((a, i) => { const b = now.rest.children[i]; setText(b, a.label); lock(b, a.disabled); });
  }
  /* 새 차례의 초점: 여쭐 칸이 있으면 그 칸, 글을 넣을 차례면 글 칸, 아니면 큰 단추 */
  function focus() {
    if (!sc || !wrap) return;
    const to = (sc.want && wrap.querySelector(`[data-af="${sc.want}"]`)) || (sc.step === 'paste' ? now.area : now.go.disabled ? now.h : now.go);
    to?.focus?.({ preventScroll: true });
    // 짐작해 채운 칸만 있으면 초점은 큰 단추에 두고, 누르기 전에 볼 그 칸들을 보인다. 칸이 없어도 읽은 내용에 딸린 말(「택배 3,500원은 넣지 않았습니다」)은 단추 뒤에 두지 않는다
    if (to?.dataset?.af) see(to); else if (to === now.go && sc.step === 'fill') see(now.form?.firstChild);
  }
  /* 낮은 창에서는 칸과 까닭이 아래 단추 뒤에 있을 수 있어 카드 안에서 굴려 보인다. 짐작했거나 비워 둔 까닭과 안내는 칸 아래에 있으니 먼저 데려오고, 다 들어가지 않으면 칸이 먼저다 */
  const see = n => { for (const x of [now?.note?.hidden ? null : now?.note, now?.tip?.hidden ? null : now?.tip, n?.closest?.('label') || n]) if (x) reveal(el, top, now?.bar, x); };
  const tipNow = () => (now?.tip && !now.tip.hidden ? now.tip.textContent : '');
  function render(s, { enter = false } = {}) {
    sc = s;
    el.hidden = !s;
    if (!s) { if (wrap) { wrap.remove(); wrap = null; at = ''; now = null; main = ''; } return; }
    if (el.parentNode !== body) { el.append(top, file); body.append(el); }
    const k = `${s.key}|${s.step}|${s.fields.map(f => f.key).join()}`, had = at, was = had && el.contains(doc.activeElement);
    const more = !!at && at !== k && widen(s, at);
    if (more) at = k;
    if (at !== k) {
      const next = build(s);
      if (wrap) wrap.replaceWith(next); else el.append(next);
      wrap = next; at = k; main = '';
      el.scrollTop = 0;
      if (reduced()) next.classList.remove('enter');
    }
    const told = more || at !== had ? null : tipNow();
    const wanted = s.want && s.fail ? wrap.querySelector(`[data-af="${s.want}"]`) : null, miss = s.fail ? `${k}|${s.want || ''}|${s.note}` : '', stuck = !!miss && miss !== missed;
    patch(s);
    // 못 적은 칸이 있어 막 멈췄으면 그 칸으로 간다. 다른 칸에서 Enter를 눌렀어도 같다
    if (wanted && (doc.activeElement === now.go || (stuck && el.contains(doc.activeElement)))) wanted.focus({ preventScroll: true });
    // 까닭을 읽기 전에 두 번 누른 손이 「한 번 더 눌러 주세요」까지 지나가지 않게 한다
    if (stuck) { turned = clock(); see(now.note); if (wanted) see(wanted); }
    missed = miss;
    if (more || (told !== null && told !== tipNow() && now.form?.contains(doc.activeElement))) see(doc.activeElement); else if (enter || (had !== k && (was || !had))) focus();
  }

  /* 그림 고르기, 붙여 넣기. 본체가 이 PC의 글자 읽기로 읽는다 */
  function image(f) {
    if (!f) return;
    if (!/^image\/(?:png|jpeg)$/.test(f.type) || f.size > ASK_IMAGE_MAX || typeof win?.FileReader !== 'function') { ask('image', { bad: true }); return; }
    const r = new win.FileReader();
    r.onload = () => ask('image', { data: String(r.result).split(',')[1] || '' });
    r.onerror = () => ask('image', { data: '' });
    r.readAsDataURL(f);
  }
  const onClick = e => {
    const b = e.target?.closest?.('[data-ask]');
    if (!b || b.disabled) return;
    e.preventDefault(); e.stopPropagation();
    if (b.getAttribute('aria-disabled') === 'true') return;
    if (b === now?.go && clock() - turned < HOLD_MS && main !== 'read') return;
    if (b.dataset.ask === 'pick') file.click(); else ask(b.dataset.ask);
  };
  const onInput = e => {
    const k = e.target?.dataset?.af;
    if (!k) return;
    e.stopPropagation();
    if (e.target.inputMode === 'numeric' && !e.isComposing) tidy(e.target, e.inputType);
    // 숫자로 읽는 일(「4만5천」은 45,000)은 조정기가 한다. 읽지 못한 글도 그대로 넘겨야 다시 그릴 때 남는다
    ask(k === 'text' ? 'text' : `field:${k}`, e.target.value);
  };
  /* 숫자 칸을 떠나시면 적으신 말을 우리가 읽은 숫자로 바꿔 보인다. 견적에 들어갈 값과 눈에 보이는 값이 같아야 한다 */
  const onLeave = e => { if (e.target?.dataset?.af && e.target.inputMode === 'numeric') settle(e.target); };
  const onFile = () => { const f = file.files?.[0]; file.value = ''; image(f); };
  const onPaste = e => { const f = [...(e.clipboardData?.files || [])].find(x => /^image\//.test(x.type)); if (f && sc?.step === 'paste') { e.preventDefault(); image(f); } };
  /* 칸에서 Enter는 큰 단추다. 여러 줄을 적는 글 칸에서는 Ctrl Enter다. 한글을 짓는 중의 Enter는 글자의 것이다 */
  const onKey = e => {
    if (e.key !== 'Enter' || e.isComposing || e.repeat) return;
    const area = e.target === now?.area;
    if (!e.target?.dataset?.af || (area && !(e.ctrlKey || e.metaKey))) return;
    e.preventDefault(); e.stopPropagation();
    if (!now.go.disabled) now.go.click();
  };
  el.addEventListener('click', onClick);
  el.addEventListener('input', onInput);
  el.addEventListener('focusout', onLeave);
  el.addEventListener('paste', onPaste);
  el.addEventListener('keydown', onKey);
  file.addEventListener('change', onFile);

  return { el, render, focus, get go() { return now?.go || null; }, dispose() { el.remove(); wrap = null; now = null; } };
}
