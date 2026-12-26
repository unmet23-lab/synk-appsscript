/* 솔리오 「오늘」 한 목록의 그리기(2026-12-15, docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 3-1절, 3-5절, 3-6절, 6-2절).
   장면은 solio-today-list.mjs의 buildTodayModel이 짓고, 이 모듈은 그리기와 누름만 맡는다. 기능 이름을 모르고, 자세히의 종류(card, reply, form, work, fine)와 조각의 꼴, 동작 종류만 안다.
   단추는 모두 장면의 단추 목록(controls)에서만 짓는다(아래 ctl 하나만 단추를 만든다). 화면에 서는 글도 장면이 준다.
   누르면 send({ act: 'c', id }), 칸을 적으면 send({ act: 'field', key, value }), 키는 send({ act: 'key', key, id }),
   자리 폭이 860px을 넘나들면 send({ act: 'size', narrow })를, 창에 파일을 놓으면 send({ act: 'drop', files })를 보낸다. 무엇을 할지는 조정기가 정한다 */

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
/* 목록의 줄 앞에 서는 날짜. 해가 붙은 것은 좁은 창에서 해 아래에 날이 선다. 한 줄로 두면 옆의 이름과 설명이 눌린다 */
function dayKey(doc, k) {
  const [, year, day] = /^(\d{4}년 )(.+)$/.exec(k || '') || [], n = numText(doc, mk(doc, 'span', 'k'), day ?? k);
  if (year) n.prepend(numText(doc, mk(doc, 'span', 'yr'), year));
  return n;
}
/* 제목의 날짜와 금액은 줄 끝에서 둘로 갈라지지 않게 한 덩이로 둔다. 글자 자체(textContent)는 그대로다 */
const LUMP = /(\d+월 \d+일\S*|\d[\d,]*(?:억 \d[\d,]*만|억|만) 원\S*)/;
function titled(doc, el, text) {
  const parts = String(text ?? '').split(LUMP);
  if (parts.length < 2) { el.textContent = parts[0]; return el; }
  el.replaceChildren(...parts.map((p, i) => (i % 2 ? mk(doc, 'span', 'nb', p) : doc.createTextNode(p))).filter(n => n.textContent));
  return el;
}
const PATHS = Object.freeze({ right: 'M4.5 2.5 8 6l-3.5 3.5', down: 'M2.5 4.5 6 8l3.5-3.5', up: 'M2.5 7.5 6 4l3.5 3.5', back: 'M7.5 2.5 4 6l3.5 3.5', check: 'M2.4 6.4 5 9l4.8-5.6', copy: 'M4 4h6.5v6.5H4zM8 4V1.5H1.5V8H4' });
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

/* 자세히를 짓는 조각(2026-12-24 밖으로 냈다). 오늘 목록과 장부 자리가 함께 쓴다. 단추는 부르는 쪽의 ctl(열쇠, 꼴, 채우기)이 제 목록에서만 짓는다 */
export function createBlocks({ doc, ctl, reduced = () => false }) {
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
    out.push(k, titled(doc, mk(doc, 'h2', 'd-h'), d.head));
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
      if (a.block) continue;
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
  /* ── 조각으로 짓는 자세히(work) ──
     장면이 준 조각을 차례대로 그린다. 조각 안에서 누를 것도 모두 장면의 단추 목록에서 온 것이라 ctl로만 짓는다.
     금액은 앞 값에서 새 값으로 0.4초 동안 굴러간다 */
  const rolled = new Map();
  const comma = n => Math.round(n).toLocaleString('ko-KR');
  function rollOf(key, n, cls = '') {
    const el = mk(doc, 'span', `tl-nm ${cls}`.trim(), comma(n)), raf = doc.defaultView?.requestAnimationFrame, was = rolled.get(key);
    rolled.set(key, n);
    if (was === undefined || was === n || reduced() || typeof raf !== 'function') return el;
    const t0 = Date.now(), D = 420;
    el.textContent = comma(was);
    const f = () => {
      const p = Math.min(1, (Date.now() - t0) / D), e = 1 - Math.pow(1 - p, 3);
      el.textContent = comma(p < 1 ? Math.round((was + (n - was) * e) / 10) * 10 : n);
      if (p < 1 && el.isConnected !== false) raf(f);
    };
    raf(f);
    return el;
  }
  function secOf(title, side) {
    const sec = mk(doc, 'section', 'w-sec'), h = mk(doc, 'h3', 'w-h');
    h.append(mk(doc, 'b', '', title));
    if (side) h.append(numText(doc, mk(doc, 'span'), side));
    sec.append(h);
    return sec;
  }
  const inAct = (d, id, cls, fill) => {
    const b = ctl(`act:${d.id}:${id}`, cls, fill), a = d.acts.find(x => x.id === `${d.id}:${id}`);
    if (b && a?.busy) b.setAttribute('aria-busy', 'true');
    return b;
  };
  /* 고르고 켜는 단추: 지금 고른 것은 aria-pressed로 말한다 */
  const pressed = (d, id, cls, fill) => {
    const b = inAct(d, id, cls, fill);
    if (b) b.setAttribute('aria-pressed', String(d.acts.find(x => x.id === `${d.id}:${id}`)?.on === true));
    return b;
  };
  const named = (cls, text) => { const n = mk(doc, 'b', cls, text); n.dataset.cl = ''; return n; };
  /* 적는 칸 묶음 */
  function fieldsOf(b) {
    const box = mk(doc, 'div', b.one ? 'w-fields one' : 'w-fields');
    for (const f of b.fields) {
      const lab = mk(doc, 'label', f.multi ? 'd-f multi' : f.unit ? 'd-f unit' : 'd-f'), input = mk(doc, Array.isArray(f.options) ? 'select' : f.multi ? 'textarea' : 'input');
      if (Array.isArray(f.options)) for (const o of f.options) { const opt = mk(doc, 'option', '', o.label); opt.value = o.value; input.append(opt); }
      else {
        if (!f.multi) input.type = 'text';
        input.setAttribute('autocomplete', 'off');
        input.setAttribute('spellcheck', 'false');
        input.setAttribute('maxlength', String(f.max));
        if (f.hint) input.setAttribute('placeholder', f.hint);
        if (f.num) input.setAttribute('inputmode', 'numeric');
      }
      input.dataset.field = f.key;
      input.value = f.value;
      const head = mk(doc, 'span', 'lb', f.label);
      if (f.side) head.append(doc.createTextNode(' '), mk(doc, 'small', '', f.side));
      lab.append(head, input);
      if (f.unit) lab.append(mk(doc, 'span', 'u', f.unit));
      box.append(lab);
    }
    return box;
  }
  const BLOCKS = {
    say: (d, b) => numText(doc, mk(doc, 'p', b.strong ? 'w-say strong' : 'w-say'), b.text),
    drop(d, b) {
      const box = mk(doc, 'div', 'w-drop');
      for (const g of b.rows) {
        const part = mk(doc, 'div', 'w-dg'), ul = mk(doc, 'ul');
        part.append(mk(doc, 'h3', '', g.name));
        for (const r of g.items) {
          const li = mk(doc, 'li', r.on ? 'on' : ''), x = mk(doc, 'span');
          x.append(mk(doc, 'b', '', r.name), mk(doc, 'small', '', r.where));
          li.append(x, numText(doc, mk(doc, 'span', 'st'), r.state));
          ul.append(li);
        }
        part.append(ul);
        box.append(part);
      }
      return box;
    },
    sums(d, b) {
      const dl = mk(doc, 'dl', 'w-sums');
      for (const r of b.rows) {
        const x = mk(doc, 'div'), dd = numText(doc, mk(doc, 'dd'), r.text);
        if (r.unit) dd.append(mk(doc, 'em', '', r.unit));
        x.append(mk(doc, 'dt', '', r.name), dd);
        dl.append(x);
      }
      return dl;
    },
    merge(d, b) {
      const sec = secOf(b.title), box = mk(doc, 'div', 'w-merge'), ul = mk(doc, 'ul');
      const card = (r, cls) => { const n = mk(doc, cls ? 'div' : 'li', cls), l = mk(doc, 'span', 'l'); l.append(mk(doc, 'span', '', r.name), numText(doc, mk(doc, 'span', 'v'), r.text)); n.append(mk(doc, 'small', '', r.k), l); return n; };
      for (const r of b.from) ul.append(card(r, ''));
      const svg = doc.createElementNS(SVGNS, 'svg');
      svg.setAttribute('viewBox', '0 0 44 84');
      svg.setAttribute('aria-hidden', 'true');
      for (const p of ['M0 20h14q8 0 8 8v6q0 8 8 8h14', 'M0 64h14q8 0 8-8v-6q0-8 8-8']) { const n = doc.createElementNS(SVGNS, 'path'); n.setAttribute('d', p); svg.append(n); }
      box.append(ul, svg, card(b.to, 'one'));
      sec.append(box);
      return sec;
    },
    toggle(d, b) {
      return pressed(d, b.act, b.small ? 'w-chk' : 'w-sw', (n, c) => {
        const x = mk(doc, 'span'), knob = mk(doc, 'i');
        x.append(named('', c.label));
        if (b.line) x.append(mk(doc, 'small', '', b.line));
        if (b.small) { knob.append(icon(doc, 'check', 'ic ck')); n.append(knob, x); } else n.append(x, knob);
      });
    },
    big(d, b) {
      const box = mk(doc, 'div', b.bar ? 'w-due' : 'w-big'), v = mk(doc, 'p', 'v');
      if (b.label) box.append(mk(doc, 'span', 'lb', b.label));
      if (b.side) box.append(numText(doc, mk(doc, 'span', 'sd'), b.side));
      v.append(rollOf(`${d.id}:${b.id}`, b.n), mk(doc, 'em', '', b.unit));
      box.append(v);
      if (b.lines?.length) { const p = mk(doc, 'p', 'by'); for (const t of b.lines) p.append(numText(doc, mk(doc, 'span'), t)); box.append(p); }
      return box;
    },
    picks(d, b) {
      const ul = mk(doc, 'ul', 'w-picks');
      for (const r of b.rows) {
        const li = mk(doc, 'li', r.done ? 'done' : ''), x = mk(doc, 'span', 'x'), two = mk(doc, 'span', 'two');
        x.append(numText(doc, mk(doc, 'b'), r.title), numText(doc, mk(doc, 'small'), r.why));
        if (r.gain) x.append(numText(doc, mk(doc, 'small', 'ef'), r.gain));
        two.setAttribute('role', 'group');
        two.setAttribute('aria-label', r.title);
        for (const id of [r.a, r.b]) { const n = pressed(d, id, 'w-p'); if (n) two.append(n); }
        li.append(x, numText(doc, mk(doc, 'span', 'amt'), r.text), two);
        ul.append(li);
      }
      return ul;
    },
    bars(d, b) {
      const box = mk(doc, 'div', 'w-bars');
      for (const r of b.rows) {
        const fill = n => {
          const l = mk(doc, 'span', 'l'), tr = mk(doc, 'span', 'tr'), i = mk(doc, 'i'), v = mk(doc, 'span', 'a');
          const nm = r.act ? named('', r.name) : mk(doc, 'b', '', r.name);
          l.append(nm);
          if (r.line) l.append(numText(doc, mk(doc, 'small'), r.line));
          tr.setAttribute('aria-hidden', 'true');
          i.style.setProperty('left', `${r.from}%`);
          i.style.setProperty('width', `${r.width}%`);
          tr.append(i);
          if (r.sum) v.append(rollOf(`${d.id}:bar`, r.n), doc.createTextNode(r.unit || '')); else numText(doc, v, r.text);
          n.append(l, tr, v);
          if (r.act) n.append(icon(doc, 'right', 'ic chev'));
        };
        if (r.act) { const n = inAct(d, r.act, 'w-bar', fill); if (n) box.append(n); } else { const n = mk(doc, 'div', r.sum ? 'w-bar sum' : 'w-bar'); fill(n); box.append(n); }
      }
      return box;
    },
    alerts(d, b) {
      const ul = mk(doc, 'ul', 'w-alerts');
      for (const r of b.rows) {
        const li = mk(doc, 'li');
        li.append(mk(doc, 'i', 'dot'), numText(doc, mk(doc, 'span'), r.text));
        if (r.act) { const n = inAct(d, r.act, 'btn w-go'); if (n) li.append(n); }
        ul.append(li);
      }
      return ul;
    },
    choice(d, b) {
      const box = mk(doc, 'div', 'w-choice');
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', b.label);
      if (b.show) box.append(mk(doc, 'p', 'd-lb', b.label));
      const two = mk(doc, 'div', 'two');
      for (const id of b.acts) { const n = pressed(d, id, 'w-p'); if (n) two.append(n); }
      box.append(two);
      return box;
    },
    fields(d, b) { const box = fieldsOf(b); if (b.id) box.dataset.fb = b.id; return box; },
    /* 줄마다 앞에 짧은 말(날짜), 이름과 둘째 줄, 금액, 끝에 단추. alert는 호박 점, done은 끝난 것, dim은 아직 아닌 것 */
    list(d, b) {
      const keyed = b.rows.some(r => r.k), sec = b.title ? secOf(b.title, b.side) : mk(doc, 'section', 'w-sec'), ul = mk(doc, 'ul', keyed ? 'w-list' : 'w-list plain');
      for (const r of b.rows) {
        const li = mk(doc, 'li', [r.done && 'done', r.dim && 'dim', r.alert && 'hot'].filter(Boolean).join(' ')), x = mk(doc, 'span', 'x'), ids = [r.act, ...(r.acts || [])].filter(Boolean);
        x.append(numText(doc, mk(doc, 'b'), r.name));
        if (r.line) x.append(numText(doc, mk(doc, 'small'), r.line));
        if (keyed) li.append(dayKey(doc, r.k));
        li.append(x, numText(doc, mk(doc, 'span', 'amt'), r.text));
        if (ids.length) { const go = mk(doc, 'span', 'go'); go.setAttribute('role', 'group'); go.setAttribute('aria-label', r.name); for (const id of ids) { const n = inAct(d, id, 'btn w-go'); if (n) go.append(n); } li.append(go); }
        ul.append(li);
      }
      sec.append(ul);
      return sec;
    },
    /* 왼쪽에 사진, 오른쪽에 그 사진에서 읽어 채운 칸. act를 주면 사진이 단추가 된다. id는 사진마다 달라야 다음 사진에 앞 칸의 글이 남지 않는다 */
    photo(d, b) {
      const box = mk(doc, 'div', 'w-photo'), fill = n => { const im = mk(doc, 'img'); im.setAttribute('src', b.src); im.setAttribute('alt', b.alt || ''); im.setAttribute('draggable', 'false'); n.append(im); return n; };
      const pic = !b.src ? mk(doc, 'span', 'pic none', b.alt) : b.act ? inAct(d, b.act, 'pic', (n, x) => { n.setAttribute('aria-label', x.label); fill(n); }) : fill(mk(doc, 'span', 'pic'));
      box.dataset.fb = b.id;
      if (pic) box.append(pic);
      box.append(fieldsOf({ one: true, fields: b.fields || [] }));
      return box;
    },
    /* title을 주면 다른 구역처럼 제목과 오른쪽 말(side) 아래에 선다 */
    table(d, b) {
      const dl = mk(doc, 'dl', 'd-tab');
      for (const [a, v, strong] of b.rows) dl.append(mk(doc, 'dt', strong ? 'sum' : '', a), numText(doc, mk(doc, 'dd', strong ? 'sum' : ''), v));
      if (!b.title) return dl;
      const sec = secOf(b.title, b.side);
      sec.append(dl);
      return sec;
    },
    draft: (d, b) => { const box = mk(doc, 'div', 'w-draft'); box.append(...draftOf(b)); return box; },
    files(d, b) {
      const sec = secOf(b.title, b.side), ul = mk(doc, 'ul', 'w-files');
      for (const r of b.rows) { const li = mk(doc, 'li', r.bad ? 'bad' : r.long ? 'long' : ''); li.append(mk(doc, 'b', '', r.name), numText(doc, mk(doc, 'span'), r.text)); ul.append(li); }
      sec.append(ul);
      return sec;
    },
    /* cols의 가운데 이름을 비우면 이름과 금액, 두 칸만 선다. 복사할 것이 없으면 단추 자리도 두지 않는다. 좁은 자리에서는 가운데 금액이 이름 아래로 내려가 제 이름(data-l)을 앞에 붙인다 */
    cells(d, b) {
      const two = !b.cols[1], bare = !b.rows.some(r => r.act), sec = secOf(b.title, b.side), ul = mk(doc, 'ul', `w-cells${two ? ' pair' : ''}${bare ? ' bare' : ''}`), h = mk(doc, 'li', 'h');
      h.append(mk(doc, 'span', '', b.cols[0]), ...(two ? [] : [mk(doc, 'span', 'n s', b.cols[1])]), mk(doc, 'span', 'n t', b.cols[2]), ...(bare ? [] : [mk(doc, 'span')]));
      ul.append(h);
      for (const r of b.rows) {
        const li = mk(doc, 'li', r.sum ? 'sum' : '');
        li.append(mk(doc, 'b', '', r.name), ...(two ? [] : [numText(doc, mk(doc, 'span', 'n s'), r.x)]), numText(doc, mk(doc, 'span', 'n t'), r.y));
        if (!two) li.children[1].dataset.l = b.cols[1];
        const c = bare ? null : r.act ? inAct(d, r.act, 'w-copy', (n, x) => { n.setAttribute('aria-label', x.label); n.append(icon(doc, r.done ? 'check' : 'copy', r.done ? 'ic ck' : 'ic')); }) : mk(doc, 'span');
        if (c) li.append(c);
        ul.append(li);
      }
      sec.append(ul);
      return sec;
    },
    months(d, b) {
      const sec = secOf(b.title, b.side), ul = mk(doc, 'ul', 'w-months');
      for (const r of b.rows) { const li = numText(doc, mk(doc, 'li', r.on ? 'on' : ''), r.name); li.append(mk(doc, 'span', 'vh', r.on ? ' 채워짐' : ' 비어 있음')); ul.append(li); }
      sec.append(ul);
      return sec;
    },
    sheet(d, b) {
      const box = mk(doc, 'div', 'w-sheet'), t = mk(doc, 'table'), hr = mk(doc, 'tr');
      box.tabIndex = 0;
      box.setAttribute('role', 'region');
      box.setAttribute('aria-label', b.label);
      // 금액만 적힌 칸은 자릿수가 맞게 오른쪽에 붙인다
      const n = b.head.map((_, i) => { const l = b.rows.map(r => r[i]).filter(Boolean); return l.length > 0 && l.every(v => /^-?[\d,]+(?:원|명)?$/.test(v)) ? 'n' : ''; });
      b.head.forEach((x, i) => hr.append(mk(doc, 'th', n[i], x)));
      t.append(hr);
      for (const r of b.rows) { const tr = mk(doc, 'tr'); r.forEach((x, i) => tr.append(mk(doc, 'td', n[i], x))); t.append(tr); }
      box.append(t);
      return box;
    },
  };
  const workOf = d => [...headOf(d), ...d.blocks.map(b => BLOCKS[b.t]?.(d, b)), ...actsOf(d), noteOf(d)].filter(Boolean);
  /* 적는 칸은 그 자리에 그대로 두고 나머지만 새로 놓는다. 칸의 수나 열쇠가 달라졌으면 그 칸 묶음도 새것이다 */
  const unitOf = x => `${x.parentNode.className}|${x.parentNode.children[2]?.textContent || ''}`, optsOf = x => (x.tagName === 'SELECT' ? JSON.stringify([...x.children].map(o => [o.value, o.textContent])) : '');
  const picOf = x => `${x.className}|${x.disabled === true}|${x.querySelector('img')?.getAttribute('src') || x.textContent}`;
  function patchWork(wrap, d) {
    // 마디를 빼었다 다시 놓는 사이에 판이 맨 위로 튄다. 숫자를 하나씩 복사하거나 파일을 만드신 뒤에도 보시던 자리에 그대로 둔다
    const box = wrap.parentNode, seen = box?.scrollTop || 0;
    const fieldsIn = n => [...n.querySelectorAll('[data-field]')], olds = new Map([...wrap.childNodes].filter(n => n.dataset?.fb).map(n => [n.dataset.fb, n]));
    const next = workOf(d).map(n => {
      const old = n.dataset?.fb ? olds.get(n.dataset.fb) : null;
      if (!old) return n;
      const a = fieldsIn(old), b = fieldsIn(n);
      if (a.length !== b.length || a.some((x, i) => x.dataset.field !== b[i].dataset.field || x.tagName !== b[i].tagName || optsOf(x) !== optsOf(b[i]) || unitOf(x) !== unitOf(b[i]))) return n;
      if (old.className !== n.className) old.className = n.className;
      const pic = old.querySelector('.pic'), now = n.querySelector('.pic');
      if (pic && now && picOf(pic) !== picOf(now)) { old.insertBefore(now, pic); pic.remove(); }
      a.forEach((x, i) => {
        const y = b[i], lx = x.parentNode.children[0], ly = y.parentNode.children[0];
        for (const k of ['placeholder', 'maxlength']) { const v = y.getAttribute(k); if (v !== x.getAttribute(k)) { if (v === null) x.removeAttribute(k); else x.setAttribute(k, v); } }
        if (lx.textContent !== ly.textContent) lx.replaceChildren(...ly.childNodes);
        if (doc.activeElement !== x && x.value !== y.value) x.value = y.value;
      });
      return old;
    });
    // 옆으로 밀어 두신 표는 칸을 바꾸셔도 그 자리에 둔다
    const sheets = n => [...n].filter(x => x.classList?.contains('w-sheet')), slid = sheets(wrap.childNodes).map(x => x.scrollLeft || 0);
    const kept = new Set(next);
    for (const n of [...wrap.childNodes]) if (!kept.has(n)) n.remove();
    let at = 0;
    for (const n of next) {
      if (wrap.childNodes[at] !== n) wrap.insertBefore(n, wrap.childNodes[at] || null);
      at++;
    }
    sheets(next).forEach((x, i) => { if (slid[i]) x.scrollLeft = slid[i]; });
    if (seen && box.scrollTop !== seen) box.scrollTop = seen;
    return true;
  }
  /* forget: 다른 일을 펼쳤다. 앞 금액에서 굴러오지 않게 잊는다 */
  return { textBlock, headOf, tableOf, draftOf, actsOf, noteOf, workOf, patchWork, forget: () => rolled.clear() };
}

/* writer: 고쳐 적는 글(자세히의 write)을 그리는 손(solio-today-reply-view.mjs). 이 뷰는 다른 모듈을 가져오지 않으므로 본체가 넘겨준다. 단추는 그리지 않는다 */
export function createTodayListView(host, send, doc, { reduced = () => false, writer = null } = {}) {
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
  // 파일을 끌고 오면 놓을 자리라고 말하는 덮개. 글은 장면의 조각이 준다
  const veilEl = mk(doc, 'div', 'tl-veil');
  veilEl.setAttribute('aria-hidden', 'true');
  root.append(body, footEl, toastEl, menuEl, veilEl);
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
    // 숫자는 따로 싸므로 글 전체를 한 번 더 싼다. 단추는 flex라 나뉜 글의 빈칸이 사라진다
    if (fill) fill(b, c); else if (/\d/.test(c.label)) b.append(numText(doc, mk(doc, 'span'), c.label)); else numText(doc, b, c.label);
    return b;
  }

  const { textBlock, headOf, tableOf, draftOf, actsOf, noteOf, workOf, patchWork, forget } = createBlocks({ doc, ctl, reduced });
  const pen = writer?.(doc, { mk, num: numText, table: tableOf, send }) || null;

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
      const t = titled(doc, mk(doc, 'span', 't-t'), c.label);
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
    const w = pen && d.write, said = w ? [] : String(cur.said || '').split(/\r?\n/).map(t => t.trim()).filter(Boolean);
    if (said.length) { const q = mk(doc, 'div', 'd-quote'); for (const t of said) q.append(mk(doc, 'p', '', t)); sec.append(q); }
    const say = textBlock('d-lead', cur.lead);
    if (say) sec.append(say);
    // 글을 고쳐 적는 자세히에서는 단추와 누른 결과의 말을 한 덩이로 묶는다. 목록에서는 그 덩이가 판 아래에 붙어, 글이 길어도 늘 보인다.
    // 그 글과 상관없는 단추(aside)와 넘기기는 붙은 줄에 넣지 않고 바로 뒤에 이어 세운다
    let end = [...actsOf(d), noteOf(d)].filter(Boolean);
    if (w && end.length) {
      const bar = mk(doc, 'div', 'd-end'), aside = mk(doc, 'div', 'd-btns d-aside'), off = new Set(d.acts.filter(a => a.aside || a.kind === 'skip').map(a => `act:${a.id}`));
      const row = end.find(n => n.classList.contains('d-btns'));
      if (row) { aside.append(...[...row.children].filter(b => off.has(b.dataset.c))); if (!row.childElementCount) end = end.filter(n => n !== row); }
      bar.append(...end);
      end = [bar, aside].filter(n => n.childElementCount);
    }
    sec.append(...[tableOf(cur.table), ...(w ? pen.build(w, cur) : draftOf(d.draft)), ...end, factsOf(cur.facts)].filter(Boolean));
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
        if (r.more) li.append(numText(doc, mk(doc, 'span', 'f-more'), r.more));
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
    const w = pen && d?.write, key = sig([w ? { ...d, write: pen.sig(w) } : d, d ? null : run, open, narrow, mine]);
    pane.hidden = narrow && !open;
    if (key === last.detail) return;
    const id = d ? `${d.kind}:${d.id}` : run ? 'run' : '';
    const wrapNow = pane.querySelector('.d-wrap');
    veilEl.textContent = d?.kind === 'work' ? d.blocks.find(b => b.t === 'drop')?.veil || '' : '';
    if ((d?.kind === 'form' || d?.kind === 'work') && id === detailId && wrapNow && !open === !wasOpen && (d.kind === 'work' ? patchWork : patchForm)(wrapNow, d)) { last.detail = key; return; }
    last.detail = key;
    const wrap = mk(doc, 'div', 'd-wrap');
    wrap.dataset.kind = d?.kind || (run ? 'run' : 'none');
    if (id && id !== detailId && !reduced()) wrap.classList.add('enter');
    if (id !== detailId) forget();
    const parts = !d ? (run ? runOf(run) : []) : d.kind === 'fine' ? fineOf(d) : d.kind === 'reply' ? replyOf(d) : d.kind === 'form' ? formOf(d) : d.kind === 'work' ? workOf(d) : cardOf(d);
    wrap.append(...parts);
    // 글을 고쳐 적는 동안에는 적던 칸을 그대로 두고 둘레만 새것으로 바꾼다
    const top = pane.querySelector('.sheet-top'), at = w && id === detailId && !open === !top && wrapNow?.contains(doc.activeElement) ? doc.activeElement : null;
    if (at?.dataset.field && pen.graft(wrapNow, wrap, at)) top?.replaceWith(sheetTop(d)); else pane.replaceChildren(...(open ? [sheetTop(d)] : []), wrap);
    if (w) pen.settle(pane, w);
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
      // 일을 하는 단추(act, 여쭌 것의 ok)는 같은 자리를 이어 누르신 것을 받지 않는다. 첫 누름에 화면이 바뀌어, 둘째 누름은 다음 줄을 넘기거나 읽지 않으신 물음에 답한다
      if (!b.disabled && !(e.detail > 1 && /^(?:act|ok):/.test(b.dataset.c))) send({ act: 'c', id: b.dataset.c });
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
    // 꾹 누르고 있는 것은 한 번으로 친다. 손님께 나가는 글이 잇달아 나가지 않게 한다
    if (ctrl && e.key === 'Enter') { e.preventDefault(); if (!e.repeat) send({ act: 'key', key: 'go' }); return; }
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
  /* 파일 놓기: 오늘이 보이는 동안 창 어디에 놓아도 받는다. 덮개 뒤로 물러났거나 대화 상자가 떠 있으면 받지 않는다 */
  const filesOver = e => !root.hidden && root.isConnected && !host.hidden && !host.closest('[inert]') && !modalUp() && [...(e.dataTransfer?.types || [])].includes('Files');
  let deep = 0;
  const overOff = () => { deep = 0; root.removeAttribute('data-over'); };
  const onDragEnter = e => { if (!filesOver(e)) return; e.preventDefault(); deep++; if (veilEl.textContent) root.setAttribute('data-over', ''); };
  const onDragOver = e => { if (filesOver(e)) e.preventDefault(); };
  const onDragLeave = () => { if (deep > 0 && --deep === 0) overOff(); };
  const onDrop = e => {
    const mine = filesOver(e);
    overOff();
    if (!mine || e.defaultPrevented) return;
    e.preventDefault();
    const files = [...(e.dataTransfer?.files || [])];
    if (files.length) send({ act: 'drop', files });
  };
  const DRAGS = [['dragenter', onDragEnter], ['dragover', onDragOver], ['dragleave', onDragLeave], ['drop', onDrop]];
  for (const [t, fn] of DRAGS) doc.addEventListener(t, fn);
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
      for (const [t, fn] of DRAGS) doc.removeEventListener(t, fn);
      ro?.disconnect();
      for (const t of timers) clearTimeout(t);
      timers.clear();
      clearDone();
    },
  };
}
