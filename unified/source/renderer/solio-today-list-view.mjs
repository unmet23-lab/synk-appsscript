/* 솔리오 「오늘」 한 목록의 그리기(2026-12-15, docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 3-1절, 3-5절, 3-6절, 6-2절).
   장면은 solio-today-list.mjs의 buildTodayModel이 짓고, 이 모듈은 그리기와 누름만 맡는다. 기능 이름을 모르고, 자세히의 종류(card, reply, form, fine)와 동작 종류만 안다.
   단추는 모두 장면의 단추 목록(controls)에서만 짓는다(아래 ctl 하나만 단추를 만든다). 화면에 서는 글도 장면이 준다.
   누르면 send({ act: 'c', id }), 칸을 적으면 send({ act: 'field', key, value }), 키는 send({ act: 'key', key, id }),
   자리 폭이 860px을 넘나들면 send({ act: 'size', narrow })를 보낸다. 무엇을 할지는 조정기가 정한다 */

const SVGNS = 'http://www.w3.org/2000/svg';
const NARROW = 860;
const LEAVE_MS = 240;

function mk(doc, tag, cls, text) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined && text !== null && text !== '') n.textContent = String(text);
  return n;
}
/* 숫자 덩이는 Inter Tight로 감싼다. 글자 자체(textContent)는 그대로다 */
function numText(doc, el, text) {
  el.replaceChildren();
  for (const part of String(text ?? '').split(/(\d[\d,.:/]*)/)) {
    if (!part) continue;
    el.append(/^\d/.test(part) ? mk(doc, 'span', 'tl-nm', part) : doc.createTextNode(part));
  }
  return el;
}
const PATHS = Object.freeze({ right: 'M4.5 2.5 8 6l-3.5 3.5', down: 'M2.5 4.5 6 8l3.5-3.5', up: 'M2.5 7.5 6 4l3.5 3.5', back: 'M7.5 2.5 4 6l3.5 3.5', check: 'M2.4 6.4 5 9l4.8-5.6' });
function icon(doc, kind, cls = 'ic') {
  const svg = doc.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const p = doc.createElementNS(SVGNS, 'path');
  p.setAttribute('d', PATHS[kind]);
  svg.append(p);
  return svg;
}
const sig = v => JSON.stringify(v);
const typingIn = t => !!t?.matches?.('input, textarea, select, [contenteditable="true"]');

export function createTodayListView(host, send, doc, { reduced = () => false } = {}) {
  if (!host || !doc) return { render() {}, focusHead() {}, dispose() {} };
  host.replaceChildren();
  host.classList.add('room-list');
  const root = mk(doc, 'div', 'tl');
  root.dataset.tl = '';
  const body = mk(doc, 'div', 'tl-body');
  const list = mk(doc, 'section', 'tl-list');
  list.setAttribute('aria-label', '오늘 목록');
  const pane = mk(doc, 'section', 'tl-detail');
  pane.setAttribute('aria-label', '자세히');
  const footEl = mk(doc, 'footer', 'tl-foot');
  const toastEl = mk(doc, 'div', 'tl-toast');
  toastEl.setAttribute('role', 'status');
  toastEl.hidden = true;
  const menuEl = mk(doc, 'div', 'tl-menu');
  menuEl.setAttribute('role', 'menu');
  menuEl.hidden = true;
  body.append(list, pane);
  root.append(body, footEl, toastEl, menuEl);
  host.append(root);

  const dateEl = mk(doc, 'p', 't-date');
  const say = mk(doc, 'h1', 't-say');
  say.id = 'orb-tl-say';
  say.tabIndex = -1;
  // 조정기의 focus('oneclick')는 이 제목으로 온다(orb-face-view targetFor)
  say.dataset.ocTitle = '';
  const l1 = mk(doc, 'span', 'l1'), l2 = mk(doc, 'span', 'l2');
  say.append(l1, doc.createTextNode(' '), l2);
  const sub = mk(doc, 'p', 't-sub');
  const noteEl = mk(doc, 'p', 't-note');
  noteEl.setAttribute('role', 'status');
  const bandsEl = mk(doc, 'div', 't-bands');
  const aux = mk(doc, 'div', 't-aux');
  list.append(dateEl, say, sub, noteEl, bandsEl, aux);

  /* 단추는 여기서만 만든다. 장면의 단추 목록에 없는 열쇠면 아무것도 그리지 않는다 */
  let cmap = new Map();
  function ctl(id, cls, fill) {
    const c = cmap.get(id);
    if (!c) return null;
    const b = mk(doc, 'button', cls);
    b.type = 'button';
    b.dataset.c = c.id;
    if (c.go) b.classList.add('go');
    if (c.off) b.disabled = true;
    if (fill) fill(b, c); else numText(doc, b, c.label);
    return b;
  }

  let last = { list: '', detail: '', foot: '', toast: '', menu: '' };
  let rowsBefore = [], detailId = '', wasOpen = false, follow = false, weekWas = null, menuFor = '', menuAt = null, narrowSent = null;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
  /* 점검이 끝난 순간의 한 번짜리 전환(2026-12-15 안쪽 전환 통일). data-just-done이 선 동안만 CSS가 움직인다.
     시간이 지나거나 그사이 목록을 다시 지으면 거둬서, 남는 모양이 없고 줄이 두 번 떠오르지 않는다 */
  const DONE_MS = 720;
  let phaseWas = '', doneTimer = 0;
  function clearDone() {
    if (doneTimer) { clearTimeout(doneTimer); doneTimer = 0; }
    if (root.dataset.justDone !== undefined) delete root.dataset.justDone;
  }
  function settleDone(phase, rebuilt) {
    const justDone = phaseWas === 'running' && phase === 'idle';
    phaseWas = phase;
    if (justDone || rebuilt) clearDone();
    if (!justDone || reduced()) return;
    root.dataset.justDone = '1';
    doneTimer = setTimeout(clearDone, DONE_MS);
  }

  const focusKey = () => {
    const a = doc.activeElement;
    if (!a || !root.contains(a)) return null;
    if (a.dataset?.c) return { c: a.dataset.c };
    if (a.dataset?.field) return { f: a.dataset.field };
    return null;
  };
  const byC = id => [...root.querySelectorAll('[data-c]')].find(n => n.dataset.c === id) || null;
  const refocus = k => {
    if (!k) return;
    const n = k.c ? byC(k.c) : [...root.querySelectorAll('[data-field]')].find(x => x.dataset.field === k.f);
    if (n && doc.activeElement !== n && !n.disabled) n.focus();
  };

  /* ── 목록 ── */
  function rowEl(r, selId) {
    const li = mk(doc, 'li', 't-item');
    li.dataset.row = r.id;
    const b = ctl('row:' + r.id, 't-row', (btn, c) => {
      // 줄을 올린 봇의 친구 얼굴이 번호 자리에 서고, 둘째 줄 앞에 친구 이름이 붙는다. 봇이 없는 줄은 번호 그대로다(사무실 설계 5절)
      const fr = r.friend && typeof r.friend.src === 'string' && r.friend.src ? r.friend : null;
      const no = fr ? mk(doc, 'span', 't-n t-fc') : mk(doc, 'span', 't-n', String(r.no).padStart(2, '0'));
      if (fr) {
        const im = mk(doc, 'img');
        im.src = fr.src; im.alt = ''; im.width = 34; im.height = 34; im.decoding = 'async'; im.draggable = false;
        no.append(im);
      }
      no.setAttribute('aria-hidden', 'true');
      const x = mk(doc, 'span', 't-x');
      const t = mk(doc, 'span', 't-t', c.label);
      t.dataset.cl = '';
      x.append(t);
      if (fr || r.line) {
        const d = mk(doc, 'span', 't-d');
        if (fr) d.append(mk(doc, 'span', 't-who', fr.nick));
        if (r.line) d.append(doc.createTextNode(r.line));
        x.append(d);
      }
      btn.append(no, x, numText(doc, mk(doc, 'span', 't-meta'), r.meta), icon(doc, 'right', 'ic chev'));
    });
    if (!b) return null;
    if (r.id === selId) { li.classList.add('sel'); b.setAttribute('aria-current', 'true'); }
    li.append(b);
    return li;
  }
  function rowList(rows, selId, cls) {
    const ul = mk(doc, 'ul', cls);
    for (const r of rows) { const li = rowEl(r, selId); if (li) ul.append(li); }
    return ul;
  }
  /* 끝난 줄은 그 자리에서 0.24초 동안 접히며 빠진다. 접히는 줄은 누를 수 없는 빈 껍데기다 */
  function ghosts(rowsNow) {
    if (reduced()) return;
    const ids = new Set(rowsNow.map(r => r.id));
    const gone = rowsBefore.filter(g => !ids.has(g.id));
    if (gone.length > 2) return;
    for (const g of gone) {
      const ul = bandsEl.querySelector(`[data-band="${g.band}"] ul`) || (g.band === 'week' ? aux.querySelector('ul') : null);
      if (!ul) continue;
      const li = mk(doc, 'li', 't-item leave');
      li.setAttribute('aria-hidden', 'true');
      const shell = mk(doc, 'div', 't-row');
      const x = mk(doc, 'span', 't-x');
      x.append(mk(doc, 'span', 't-t', g.title));
      shell.append(mk(doc, 'span', 't-n', ''), x);
      li.append(shell);
      ul.insertBefore(li, ul.children[g.at] || null);
      later(() => li.remove(), LEAVE_MS + 20);
    }
  }
  function renderList({ date, head, note, bands, sel, phase, controls }) {
    const key = sig([date, head, note, bands, sel, phase, controls.filter(c => c.slot === 'row' || c.id === 'week' || c.id === 'fine')]);
    if (key === last.list) return false;
    last.list = key;
    dateEl.textContent = date;
    l1.textContent = head.l1;
    l2.textContent = head.l2;
    sub.textContent = head.sub;
    sub.hidden = !head.sub;
    noteEl.textContent = note;
    noteEl.hidden = !note;
    bandsEl.replaceChildren();
    if (bands.setup.rows.length) {
      const box = mk(doc, 'div', 't-band');
      box.dataset.band = 'setup';
      box.append(numText(doc, mk(doc, 'p', 't-bh'), `${bands.setup.name} ${bands.setup.n}`), rowList(bands.setup.rows, sel, 't-list'));
      bandsEl.append(box);
    }
    if (bands.now.rows.length) {
      const box = mk(doc, 'div', 't-band');
      box.dataset.band = 'now';
      box.append(rowList(bands.now.rows, sel, 't-list'));
      bandsEl.append(box);
    }
    aux.replaceChildren();
    const wk = ctl('week', 't-more wk', (b, c) => { b.append(numText(doc, mk(doc, 'span', 't-ml'), c.label), icon(doc, 'down', 'ic chev')); });
    if (wk) {
      wk.setAttribute('aria-expanded', String(bands.week.open));
      aux.append(wk);
      if (bands.week.open) { const ul = rowList(bands.week.rows, sel, 't-list t-week'); ul.dataset.band = 'week'; aux.append(ul); }
    }
    const fine = ctl('fine', 't-more ok', (b, c) => { b.append(icon(doc, 'check', 'ic ck'), numText(doc, mk(doc, 'span', 't-ml'), c.label), icon(doc, 'right', 'ic chev')); });
    if (fine) {
      if (sel === 'fine') { fine.classList.add('sel'); fine.setAttribute('aria-current', 'true'); }
      aux.append(fine);
    }
    const rowsNow = [...bands.setup.rows.map((r, at) => ({ ...r, band: 'setup', at })), ...bands.now.rows.map((r, at) => ({ ...r, band: 'now', at })), ...bands.week.rows.map((r, at) => ({ ...r, band: 'week', at }))];
    if (phase !== 'running') ghosts(rowsNow);
    rowsBefore = rowsNow;
    return true;
  }

  /* 「이번 주 안에 할 일」은 목록 맨 아래에 있어, 펼친 줄이 보이지 않는 곳에 열리면 눌러도 그대로인 것 같다. 펼친 줄과 그 아래 「괜찮은 것」까지 보일 만큼만 내리고, 다 들지 않으면 누른 단추를 맨 위에 둔다 */
  function showWeek() {
    const b = byC('week');
    if (!b) return;
    const box = list.getBoundingClientRect();
    const by = Math.round(Math.min(aux.getBoundingClientRect().bottom - box.bottom + 12, b.getBoundingClientRect().top - box.top - 12));
    if (by > 0) list.scrollTo?.({ top: list.scrollTop + by, behavior: reduced() ? 'auto' : 'smooth' });
  }

  /* ── 자세히 ── */
  function textBlock(cls, text, role) {
    if (!text) return null;
    const p = mk(doc, 'p', cls, text);
    if (role) p.setAttribute('role', role);
    return p;
  }
  function headOf(d) {
    const out = [];
    const k = mk(doc, 'p', 'd-k');
    k.append(doc.createTextNode(d.k || ''));
    if (d.kn) { k.append(doc.createTextNode(' ')); k.append(numText(doc, mk(doc, 'span', 'n'), d.kn)); }
    out.push(k, mk(doc, 'h2', 'd-h', d.head));
    const lead = textBlock('d-lead', d.lead);
    if (lead) out.push(lead);
    return out;
  }
  function tableOf(rows) {
    if (!Array.isArray(rows) || !rows.length) return null;
    const dl = mk(doc, 'dl', 'd-tab');
    for (const [a, b] of rows) dl.append(mk(doc, 'dt', '', a), numText(doc, mk(doc, 'dd'), b));
    return dl;
  }
  function draftOf(dr) {
    if (!dr?.text) return [];
    const box = mk(doc, 'div', 'd-draft');
    box.tabIndex = 0;
    box.dataset.draft = '';
    box.setAttribute('aria-label', dr.label);
    box.append(mk(doc, 'div', 'd-txt', dr.text));
    return [mk(doc, 'p', 'd-lb', dr.label), box];
  }
  /* 동작 줄: 동의 글을 펼친 동작은 그 글과 확인, 닫기 */
  function actsOf(d) {
    const out = [], btns = mk(doc, 'div', 'd-btns');
    for (const a of d.acts) {
      if (a.consent) {
        const box = mk(doc, 'div', 'd-consent');
        box.setAttribute('role', 'group');
        box.append(mk(doc, 'p', 'd-ct', a.consent.text));
        if (a.consent.points.length) { const ul = mk(doc, 'ul', 'd-ul'); for (const t of a.consent.points) ul.append(mk(doc, 'li', '', t)); box.append(ul); }
        const row = mk(doc, 'div', 'd-btns');
        for (const id of ['ok:' + a.id, 'no:' + a.id]) { const b = ctl(id, 'btn'); if (b) row.append(b); }
        box.append(row);
        out.push(box);
        continue;
      }
      const b = ctl('act:' + a.id, 'btn');
      if (b) { if (a.busy) b.setAttribute('aria-busy', 'true'); btns.append(b); }
    }
    if (btns.childElementCount) out.unshift(btns);
    return out;
  }
  function noteOf(d) { return textBlock(d.fail ? 'd-note fail' : 'd-note', d.note, d.fail ? 'alert' : 'status'); }
  function sheetTop(d) {
    const top = mk(doc, 'div', 'sheet-top');
    const back = ctl('back', 'tl-back', (b, c) => { const t = mk(doc, 'span', '', c.label); t.dataset.cl = ''; b.append(icon(doc, 'back', 'ic chev'), t); });
    const nav = mk(doc, 'span', 's-nav');
    if (d?.of) nav.append(numText(doc, mk(doc, 'span', 'n'), `${d.pos} / ${d.of}`));
    for (const [id, dir] of [['prev', 'up'], ['next', 'down']]) {
      const b = ctl(id, 'nav', (btn, c) => { const t = mk(doc, 'span', 'vh', c.label); t.dataset.cl = ''; btn.append(icon(doc, dir, 'ic chev'), t); });
      if (b) nav.append(b);
    }
    if (back) top.append(back);
    top.append(nav);
    return top;
  }
  /* 확인한 내용: 솔리오가 무엇을 보고 이 줄을 세웠는지. 누른 결과(쪽글)와 섞이지 않게 작은 이름을 단다 */
  function factsOf(list) {
    if (!Array.isArray(list) || !list.length) return null;
    const sec = mk(doc, 'section', 'd-sec'), h = mk(doc, 'h3', 'd-s lbl'), ul = mk(doc, 'ul', 'd-facts');
    h.append(mk(doc, 'b', '', '확인한 내용'));
    for (const t of list) ul.append(numText(doc, mk(doc, 'li'), t));
    sec.append(h, ul);
    return sec;
  }
  function cardOf(d) {
    return [...headOf(d), tableOf(d.table), ...draftOf(d.draft), ...actsOf(d), noteOf(d), ...draftOf(d.show), factsOf(d.facts)].filter(Boolean);
  }
  function replyOf(d) {
    const out = headOf(d);
    const cur = d.asks.find(a => a.key === d.cur) || d.asks[0];
    const sec = mk(doc, 'section', 'd-sec plain');
    const h = mk(doc, 'h3', 'd-s');
    h.append(mk(doc, 'b', '', cur.who));
    if (cur.when) h.append(numText(doc, mk(doc, 'span'), cur.when));
    sec.append(h);
    const said = String(cur.said || '').split(/\r?\n/).map(t => t.trim()).filter(Boolean);
    if (said.length) { const q = mk(doc, 'div', 'd-quote'); for (const t of said) q.append(mk(doc, 'p', '', t)); sec.append(q); }
    const say = textBlock('d-lead', cur.lead);
    if (say) sec.append(say);
    sec.append(...[tableOf(cur.table), ...draftOf(d.draft), ...actsOf(d), noteOf(d), factsOf(cur.facts)].filter(Boolean));
    out.push(sec);
    const others = d.asks.filter(a => a.key !== d.cur);
    if (others.length) {
      const more = mk(doc, 'section', 'd-sec');
      const mh = mk(doc, 'h3', 'd-s lbl');
      mh.append(mk(doc, 'b', '', d.more || ''), numText(doc, mk(doc, 'span'), `${others.length}${d.unit || '건'}`));
      const box = mk(doc, 'div', 'd-q');
      for (const a of others) {
        const b = ctl('ask:' + a.key, 'd-qi', (btn, c) => {
          const x = mk(doc, 'span');
          const who = mk(doc, 'b', '', c.label);
          who.dataset.cl = '';
          x.append(who);
          const first = String(a.said || a.lead || '').split(/\r?\n/).map(t => t.trim()).find(Boolean);
          if (first) x.append(mk(doc, 'span', '', first));
          btn.append(x, icon(doc, 'right', 'ic chev'));
        });
        if (b) box.append(b);
      }
      more.append(mh, box);
      out.push(more);
    }
    return out;
  }
  function previewOf(pv) {
    if (!pv) return null;
    const box = mk(doc, 'div', 'd-pre');
    box.dataset.preview = '';
    box.append(mk(doc, 'span', 'lb', pv.label), mk(doc, 'p', 'bub in', pv.ask));
    const out = mk(doc, 'p', 'bub out');
    for (const part of pv.parts) out.append(part.filled === true ? mk(doc, 'b', '', part.text) : part.filled === false ? mk(doc, 'i', '', part.text) : doc.createTextNode(part.text));
    box.append(out);
    return box;
  }
  function formOf(d) {
    const form = mk(doc, 'div', 'd-form');
    for (const f of d.fields) {
      const lab = mk(doc, 'label', 'd-f');
      const input = mk(doc, Array.isArray(f.options) ? 'select' : 'input');
      if (Array.isArray(f.options)) {
        for (const o of f.options) { const opt = mk(doc, 'option', '', o.label); opt.value = o.value; input.append(opt); }
      } else {
        input.type = 'text';
        input.setAttribute('autocomplete', 'off');
        input.setAttribute('spellcheck', 'false');
        input.setAttribute('maxlength', String(f.max));
        input.setAttribute('placeholder', f.hint);
      }
      input.dataset.field = f.key;
      input.value = f.value;
      lab.append(mk(doc, 'span', '', f.label), input);
      const other = textBlock('d-other', f.other);
      if (other) lab.append(other);
      form.append(lab);
    }
    return [...headOf(d), form, previewOf(d.preview), tableOf(d.table), ...actsOf(d), noteOf(d)].filter(Boolean);
  }
  /* 적는 동안에는 칸을 다시 짓지 않는다. 값은 초점이 없는 칸과 아직 빈 칸만 바꾸고(커서만 둔 칸에 웹에서 온 값도 보인다), 머리 글(몇 번째인지)과 미리 보기, 단추, 쪽글만 새로 놓는다 */
  function patchForm(wrap, d) {
    for (const f of d.fields) {
      const input = [...wrap.querySelectorAll('[data-field]')].find(x => x.dataset.field === f.key);
      if (!input) return false;
      if (input.value !== f.value && (doc.activeElement !== input || !input.value)) input.value = f.value;
      const lab = input.parentNode;
      const had = lab.querySelector('.d-other');
      if (had) had.remove();
      const other = textBlock('d-other', f.other);
      if (other) lab.append(other);
    }
    const form = wrap.querySelector('.d-form');
    for (const n of [...wrap.childNodes]) if (n !== form) n.remove();
    for (const n of headOf(d)) wrap.insertBefore(n, form);
    for (const n of [previewOf(d.preview), tableOf(d.table), ...actsOf(d), noteOf(d)]) if (n) wrap.append(n);
    return true;
  }
  function fineOf(d) {
    const out = headOf(d);
    for (const g of d.groups) {
      const sec = mk(doc, 'section', 'd-sec');
      const h = mk(doc, 'h3', 'd-s');
      h.append(mk(doc, 'b', '', g.name));
      if (g.n) h.append(numText(doc, mk(doc, 'span'), g.n));
      const ul = mk(doc, 'ul', 'd-fine');
      for (const r of g.rows) {
        const li = mk(doc, 'li', 'f-' + r.state);
        li.append(mk(doc, 'span', 'f-name', r.name), numText(doc, mk(doc, 'span', 'f-say'), r.say));
        const b = ctl('open:' + r.key, 'f-open');
        if (b) li.append(b);
        ul.append(li);
      }
      sec.append(h, ul);
      out.push(sec);
    }
    return out;
  }
  function runOf(run) {
    const out = [mk(doc, 'p', 'd-k', run.head), numText(doc, mk(doc, 'h2', 'd-h'), `${run.step} / ${run.total}`)];
    const ul = mk(doc, 'ul', 'd-run');
    for (const st of run.steps) {
      const li = mk(doc, 'li', st.state);
      li.append(st.state === 'on' ? icon(doc, 'check', 'ic ck') : mk(doc, 'i'), mk(doc, 'span', '', st.name));
      ul.append(li);
    }
    out.push(ul);
    return out;
  }
  function renderDetail({ detail: d, run, open, narrow, controls }) {
    const mine = controls.filter(c => c.slot === 'act' || c.slot === 'open' || c.id === 'back' || c.id === 'prev' || c.id === 'next');
    const key = sig([d, d ? null : run, open, narrow, mine]);
    pane.hidden = narrow && !open;
    if (key === last.detail) return;
    const id = d ? `${d.kind}:${d.id}` : run ? 'run' : '';
    const wrapNow = pane.querySelector('.d-wrap');
    if (d?.kind === 'form' && id === detailId && wrapNow && !open === !wasOpen && patchForm(wrapNow, d)) { last.detail = key; return; }
    last.detail = key;
    const wrap = mk(doc, 'div', 'd-wrap');
    wrap.dataset.kind = d?.kind || (run ? 'run' : 'none');
    if (id && id !== detailId && !reduced()) wrap.classList.add('enter');
    const parts = !d ? (run ? runOf(run) : []) : d.kind === 'fine' ? fineOf(d) : d.kind === 'reply' ? replyOf(d) : d.kind === 'form' ? formOf(d) : cardOf(d);
    wrap.append(...parts);
    pane.replaceChildren(...(open ? [sheetTop(d)] : []), wrap);
    if (id !== detailId) pane.scrollTop = 0;
    detailId = id;
  }

  /* ── 상태줄, 알림, 메뉴 ── */
  function renderFoot({ foot: f, open, controls }) {
    footEl.hidden = open;
    const key = sig([f, controls.filter(c => c.slot === 'fixed' && ['reread', 'time', 'ask-move', 'ask-keep', 'sweep'].includes(c.id))]);
    if (key === last.foot) return;
    last.foot = key;
    const left = mk(doc, 'div', 'f-l'), right = mk(doc, 'div', 'f-r');
    if (f.progress) {
      const runEl = mk(doc, 'span', 'f-run');
      const bar = mk(doc, 'span', 'bar');
      bar.setAttribute('aria-hidden', 'true');
      const fill = mk(doc, 'i');
      fill.style.setProperty('width', `${f.progress.percent}%`);
      bar.append(fill);
      runEl.append(numText(doc, mk(doc, 'span', 'f-t'), f.progress.label), bar);
      left.append(runEl);
    } else {
      if (f.failLine) { const p = mk(doc, 'span', 'f-fail', f.failLine); const b = ctl('reread', 'f-btn'); left.append(p); if (b) left.append(b); }
      // 장부를 쓰지 못했다는 글은 12초만 선다. 그동안 점검 시각 자리를 쓴다(함께 세우면 둘 다 잘린다)
      if (f.store) left.append(mk(doc, 'span', 'f-store', f.store));
      else if (f.ask) {
        left.append(mk(doc, 'span', 'f-ask', f.askLine));
        for (const id of ['ask-move', 'ask-keep']) { const b = ctl(id, 'f-btn'); if (b) left.append(b); }
      } else if (f.line) {
        left.append(numText(doc, mk(doc, 'span', 'f-line'), f.line));
        const b = ctl('time', 'f-btn');
        if (b) left.append(b);
      } else { const b = ctl('time', 'f-btn'); if (b) left.append(b); }
    }
    const sw = ctl('sweep', 'f-go');
    if (sw) right.append(sw);
    footEl.replaceChildren(left, right);
  }
  function renderToast({ toast, controls }) {
    const key = sig([toast, controls.filter(c => c.id === 'undo')]);
    if (key === last.toast) return;
    const was = last.toast;
    last.toast = key;
    toastEl.replaceChildren();
    toastEl.hidden = !toast;
    if (!toast) return;
    toastEl.append(mk(doc, 'span', 'tt', toast.text));
    const b = ctl('undo', 'tl-undo');
    if (b) toastEl.append(b);
    if (!reduced() && was !== key) { toastEl.classList.remove('enter'); toastEl.classList.add('enter'); }
  }
  function renderMenu({ menu, controls }) {
    const key = sig([menu, controls.filter(c => c.slot === 'menu')]);
    if (key === last.menu) return null;
    last.menu = key;
    const inside = menuEl.contains(doc.activeElement);
    menuEl.replaceChildren();
    menuEl.hidden = !menu;
    if (!menu) {
      const back = menuFor;
      menuFor = '';
      return back && inside ? { c: 'row:' + back } : null;
    }
    for (const id of menu.items) { const b = ctl(id, 'tl-mi'); if (b) { b.setAttribute('role', 'menuitem'); menuEl.append(b); } }
    const row = byC('row:' + menu.id);
    const rr = row?.getBoundingClientRect?.(), base = root.getBoundingClientRect?.();
    if (rr && base) {
      const x = menuAt && menuAt.id === menu.id ? menuAt.x - base.left : rr.left - base.left + 44;
      const y = menuAt && menuAt.id === menu.id ? menuAt.y - base.top : rr.bottom - base.top - 6;
      // 맨 아래 줄이나 오른쪽 끝에서 열어도 방 밖으로 잘리지 않게 안쪽으로 당긴다. 자리가 크기를 줄이지 않도록 맨 앞에 두고 잰다
      const fit = (at, size, room) => `${Math.max(8, Math.round(size && room ? Math.min(at, room - size - 8) : at))}px`;
      menuEl.style.setProperty('left', '0px');
      menuEl.style.setProperty('top', '0px');
      const wide = menuEl.offsetWidth, tall = menuEl.offsetHeight;
      menuEl.style.setProperty('left', fit(x, wide, root.clientWidth));
      menuEl.style.setProperty('top', fit(y, tall, root.clientHeight));
    }
    if (menuFor !== menu.id) { menuFor = menu.id; const first = menuEl.querySelector('button:not([disabled])'); return first ? { c: first.dataset.c } : null; }
    return null;
  }

  /* ── 그리기 ──
     장면은 아래 구조 분해 한 줄로만 읽는다(6-2 3번). 칸 이름은 solio-today-list.mjs의 LIST_SCENE_KEYS와 같다 */
  function render(scene) {
    if (!scene) { root.hidden = true; settleDone('', true); return; }
    const { visible, phase, date, head, note, bands, fine, sel, detail, run, foot, toast, menu, open, narrow, count, controls } = scene;
    root.hidden = !visible;
    if (!visible) return;
    const fk = focusKey();
    const rowGone = fk?.c?.startsWith('row:');
    cmap = new Map(controls.map(c => [c.id, c]));
    root.dataset.phase = phase;
    root.dataset.count = String(count);
    root.toggleAttribute('data-open', open);
    root.toggleAttribute('data-narrow', narrow);
    root.toggleAttribute('data-fine', !!fine?.on);
    list.hidden = open;
    settleDone(phase, renderList({ date, head, note, bands, sel, phase, controls }));
    renderDetail({ detail, run, open, narrow, controls });
    renderFoot({ foot, open, controls });
    renderToast({ toast, controls });
    const menuFocus = renderMenu({ menu, controls });
    // 초점: 메뉴가 열리면 첫 줄, 닫히면 그 줄. 좁은 판의 자세히가 열리면 「목록」, 닫히면 고른 줄. 그 밖에는 같은 열쇠의 단추나 칸에 그대로 둔다
    const sheetIn = open && !wasOpen, sheetOut = !open && wasOpen;
    wasOpen = open;
    const want = menuFocus || (sheetIn ? { c: 'back' } : sheetOut && sel ? { c: 'row:' + sel } : follow && sel ? { c: sel === 'fine' ? 'fine' : 'row:' + sel } : fk);
    follow = false;
    // 초점이 있던 줄이나 메뉴를 연 줄이 끝나 빠졌으면 다음으로 고른 줄로 옮긴다(Fable 화면 검수 F5)
    const gone = !!want?.c && !byC(want.c) && (rowGone || want.c.startsWith('row:'));
    refocus(gone && sel ? { c: sel === 'fine' ? 'fine' : 'row:' + sel } : want);
    const selEl = sel ? byC(sel === 'fine' ? 'fine' : 'row:' + sel) : null;
    if (selEl && doc.activeElement === selEl) selEl.scrollIntoView?.({ block: 'nearest' });
    if (bands.week.open && weekWas === false && !open) showWeek();
    weekWas = bands.week.open;
  }

  /* ── 입력 ── */
  const onClick = e => {
    const b = e.target?.closest?.('[data-c]');
    if (b && root.contains(b)) {
      e.preventDefault();
      if (!b.disabled) send({ act: 'c', id: b.dataset.c });
      return;
    }
  };
  // 메뉴 밖을 누르면 메뉴를 닫는다(목록 밖, 머리줄 포함)
  const onDown = e => { if (!menuEl.hidden && !menuEl.contains(e.target)) send({ act: 'key', key: 'esc' }); };
  const onInput = e => {
    const t = e.target;
    // 한글을 조합하는 동안의 낱자(「ㅅ」, 「수원ㅅ」)는 보내지 않는다. 조합이 끝나면 compositionend가 그 값을 보낸다(1단계 화면 검수 F3)
    if (e.isComposing) return;
    if (t?.dataset?.field && root.contains(t)) send({ act: 'field', key: t.dataset.field, value: String(t.value ?? '') });
  };
  const onCompose = e => onInput({ target: e.target, isComposing: false });
  const rowOf = t => { const b = t?.closest?.('[data-c^="row:"]'); return b && root.contains(b) ? b : null; };
  const onContext = e => {
    const b = rowOf(e.target);
    if (!b) return;
    e.preventDefault();
    menuAt = { id: b.dataset.c.slice(4), x: e.clientX, y: e.clientY };
    send({ act: 'key', key: 'menu', id: b.dataset.c });
  };
  const inView = t => root.contains(t) || t === doc.body || t === doc.documentElement;
  // 떠 있는 대화 상자. 닫힌 채 문서에 남은 것(숨김, 그려지지 않음)은 세지 않는다
  const modalUp = () => [...doc.querySelectorAll('[aria-modal="true"]')].some(d => !root.contains(d) && !d.closest('[hidden]') && (typeof d.getClientRects !== 'function' || d.getClientRects().length > 0));
  const onKey = e => {
    if (e.defaultPrevented || e.isComposing || root.hidden || !root.isConnected || host.hidden) return;
    // 오늘이 덮개(알림함, 커뮤니티) 뒤로 물러났거나 대화 상자가 떠 있으면 키를 받지 않는다. 보이지 않는 줄이 바뀌거나 눌리지 않게(Fable 화면 검수 F1)
    if (host.closest('[inert]') || modalUp()) return;
    const t = e.target;
    if (!inView(t)) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.key === 'Enter') { e.preventDefault(); send({ act: 'key', key: 'go' }); return; }
    // 메뉴 안: 위아래로 옮기고 Esc로 닫는다. 누르기는 단추의 Enter다
    if (!menuEl.hidden && menuEl.contains(t)) {
      const items = [...menuEl.querySelectorAll('button:not([disabled])')];
      const i = items.indexOf(t);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]; if (n) n.focus(); return; }
      if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); const n = e.key === 'Home' ? items[0] : items.at(-1); if (n) n.focus(); return; }
      if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); send({ act: 'key', key: 'esc' }); return; }
      return;
    }
    if (e.key === 'Escape') {
      if (typingIn(t)) { e.preventDefault(); t.blur(); return; }
      if (!menuEl.hidden || root.hasAttribute('data-open')) { e.preventDefault(); send({ act: 'key', key: 'esc' }); }
      return;
    }
    if (typingIn(t)) return;
    if (ctrl && !e.shiftKey && !e.altKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); send({ act: 'key', key: 'undo' }); return; }
    if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') {
      const b = rowOf(t);
      if (b) { e.preventDefault(); menuAt = null; send({ act: 'key', key: 'menu', id: b.dataset.c }); }
      return;
    }
    if (ctrl || e.altKey || e.shiftKey) return;
    // 위아래와 J, K는 목록 칸이나 아무 데도 초점이 없을 때만 고른 줄을 옮긴다(자세히 칸의 글 읽기는 그대로)
    if (!(list.contains(t) || t === doc.body || t === doc.documentElement)) return;
    // 좁은 판에서는 고른 줄을 옮기지 않으니 위아래 키를 가로채지 않고 스크롤에 맡긴다(카본 화면 검수 D2)
    if (root.hasAttribute('data-narrow')) return;
    const k = e.key === 'ArrowDown' || e.key === 'j' || e.key === 'J' ? 'down' : e.key === 'ArrowUp' || e.key === 'k' || e.key === 'K' ? 'up' : '';
    if (!k) return;
    e.preventDefault();
    follow = true;
    later(() => { follow = false; }, 400);
    send({ act: 'key', key: k });
  };
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('compositionend', onCompose);
  root.addEventListener('contextmenu', onContext);
  doc.addEventListener('keydown', onKey);
  doc.addEventListener('pointerdown', onDown, true);

  // 자리 폭: 860px을 넘나들 때만 알린다(창 크기를 재지 못하는 곳에서는 알리지 않는다)
  const win = doc.defaultView;
  const measure = () => {
    const w = host.clientWidth || 0;
    if (!w) return;
    const narrow = w <= NARROW;
    if (narrow !== narrowSent) { narrowSent = narrow; send({ act: 'size', narrow }); }
  };
  const ro = win?.ResizeObserver ? new win.ResizeObserver(measure) : null;
  ro?.observe(host);

  return {
    render(scene) { render(scene); measure(); },
    focusHead() { say.focus(); },
    dispose() {
      root.removeEventListener('click', onClick);
      root.removeEventListener('input', onInput);
      root.removeEventListener('compositionend', onCompose);
      root.removeEventListener('contextmenu', onContext);
      doc.removeEventListener('keydown', onKey);
      doc.removeEventListener('pointerdown', onDown, true);
      ro?.disconnect();
      for (const t of timers) clearTimeout(t);
      timers.clear();
      clearDone();
    },
  };
}
