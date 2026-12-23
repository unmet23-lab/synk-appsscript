/* 솔리오 「사무실」의 그리기(2026-12-17, docs/SHIFT/솔리오_봇여섯_사무실_구현설계_20261217.md 4절, 6절).
   장면은 solio-office-model.mjs의 officeScene이 짓고, 이 모듈은 그리기와 누름만 맡는다. 화면 글은 장면과 OFFICE_TEXT에서만 온다.
   단추는 모두 아래 btn 하나가 만든다. 누르면 send({ act: 'c', id }), 키는 send({ act: 'key', key, id }),
   자리 폭이 860px을 넘나들면 send({ act: 'size', narrow })를 보낸다. 무엇을 할지는 조정기가 정한다.
   단추 열쇠: bot:<봇>, back, lv:<봇>:<칸>, lvgo:<곳>, torow:<줄 열쇠>, release, undo, view:<brief|room>, today. more(다른 메뉴 펴기)와 far(방 전체 보기)는 이 뷰 안에서만 쓴다.
   보기는 둘이다. 간략히는 봇 여섯 줄이고, 3D 사무실은 solio-office-room3d.mjs가 그리는 방이다. 자세히는 두 보기가 함께 쓴다.
   foot은 사무실 발치 줄(옛 더 보기 줄 목록)이다. 이 뷰는 그 줄을 목록 칸 아래에 붙여 두기만 하고 안을 건드리지 않는다 */
import { OFFICE_TEXT as T } from './solio-office-model.mjs';
import { createOfficeRoom } from './solio-office-room3d.mjs';

const SVGNS = 'http://www.w3.org/2000/svg';
const NARROW = 860;
/* 방이 양옆으로 잘릴 만큼 칸이 좁으면 방 전체를 위에 작게 두고 봇 여섯 줄을 아래에 세운다 */
const FLAT = 1.44;
/* 3D 보기에서 친구에게 다가가면 오른쪽에 뜨는 자세히 판의 폭과 양옆 여백(solio-office.css의 384px, 16px) */
const ASIDE = 384 + 16 * 2;
const FACE_MS = 340;
const KNOB_MS = 480;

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
    el.append(/^\d/.test(part) ? mk(doc, 'span', 'of-nm', part) : doc.createTextNode(part));
  }
  return el;
}
const PATHS = Object.freeze({ right: 'M4.5 2.5 8 6l-3.5 3.5', back: 'M7.5 2.5 4 6l3.5 3.5' });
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
/* 업무 강도에서 고를 수 있는 가장 높은 칸. 하나도 없으면 -1 */
const topOf = level => (Array.isArray(level?.cells) ? level.cells.reduce((m, c) => (c.can ? Math.max(m, c.v) : m), -1) : -1);

export function createOfficeView(host, send, doc, { reduced = () => false, foot = null } = {}) {
  if (!host || !doc) return { render() {}, focusHead() {}, clear() {}, dispose() {} };
  host.replaceChildren();
  const root = mk(doc, 'div', 'of');
  root.dataset.office = '';
  const body = mk(doc, 'div', 'of-body');
  const list = mk(doc, 'section', 'of-list');
  list.setAttribute('aria-label', T.list);
  const pane = mk(doc, 'section', 'of-detail');
  pane.setAttribute('aria-label', T.detail);
  const footEl = mk(doc, 'footer', 'of-foot');
  const toastEl = mk(doc, 'div', 'of-toast');
  toastEl.setAttribute('role', 'status');
  toastEl.hidden = true;
  const menuEl = mk(doc, 'div', 'of-menu');
  menuEl.setAttribute('role', 'menu');
  menuEl.hidden = true;
  menuEl.tabIndex = -1;
  body.append(list, pane);
  root.append(body, footEl, toastEl, menuEl);
  host.append(root);

  const topEl = mk(doc, 'div', 'of-top');
  const dateEl = mk(doc, 'p', 'of-date');
  const devEl = mk(doc, 'p', 'of-dev');
  // 보기 고르기는 날짜 바로 옆에 둔다. 두 보기에서 같은 자리라 눌러도 단추가 손끝에서 달아나지 않는다
  const viewEl = mk(doc, 'div', 'of-seg');
  viewEl.setAttribute('role', 'radiogroup');
  viewEl.setAttribute('aria-label', T.views);
  viewEl.append(mk(doc, 'span', 'of-pill'));
  for (const k of ['brief', 'room']) { const b = btn(`view:${k}`, '', T[k]); b.setAttribute('role', 'radio'); viewEl.append(b); }
  topEl.append(dateEl, viewEl, devEl);
  const headEl = mk(doc, 'h2', 'of-head');
  headEl.tabIndex = -1;
  const sumEl = mk(doc, 'p', 'of-sum');
  const ul = mk(doc, 'ul', 'o-list');
  ul.setAttribute('aria-label', T.list);
  list.append(topEl, headEl, sumEl, ul);
  if (foot) { foot.classList?.add?.('of-more'); list.append(foot); }

  /* 단추는 여기서만 만든다 */
  function btn(id, cls, fill) {
    const b = mk(doc, 'button', cls);
    b.type = 'button';
    b.dataset.c = id;
    if (typeof fill === 'function') fill(b); else if (fill !== undefined) numText(doc, b, fill);
    return b;
  }
  // 같은 봇이 방의 이름표와 목록 줄에 함께 있다. 지금 보기에서 보이는 쪽을 고른다
  const byC = id => [...root.querySelectorAll('[data-c]')].find(n => n.dataset.c === id && !n.closest('[hidden]')) || null;
  const focusKey = () => { const a = doc.activeElement; return a && root.contains(a) && a.dataset?.c ? a.dataset.c : null; };
  /* 초점 옮기기: 열쇠나 요소를 받는다. 메뉴의 강도 칸은 자세히의 강도 칸과 열쇠가 같으니 메뉴 칸은 요소로 넘긴다.
     그 열쇠의 요소에 이미 초점이 있으면 그대로 둔다. 다시 그릴 때 메뉴 안의 초점을 자세히의 같은 열쇠 칸으로 빼앗지 않는다(카본 검수 E1).
     제자리에 되살리는 초점은 스크롤을 옮기지 않고, 키로 줄을 옮기는 것처럼 다른 곳으로 갈 때만 보이게 한다(카본 검수 E5) */
  const refocus = (to, scroll) => {
    const a = doc.activeElement;
    if (!to || (typeof to === 'string' && a && root.contains(a) && a.dataset?.c === to)) return;
    const n = typeof to === 'string' ? byC(to) : to;
    if (n && a !== n && !n.disabled) n.focus?.({ preventScroll: !scroll });
  };

  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  /* 얼굴: 표정이 바뀌면 앞 얼굴이 위에서 0.32초 동안 걷힌다 */
  const faceWas = new Map();
  function face(slot, src, cls, size, word) {
    const box = mk(doc, 'span', cls);
    const im = mk(doc, 'img');
    im.src = src; im.alt = word || ''; im.decoding = 'async'; im.draggable = false;
    if (size) { im.width = size; im.height = size; }
    box.append(im);
    const was = faceWas.get(slot);
    faceWas.set(slot, src);
    if (was && was !== src && !reduced()) {
      const old = mk(doc, 'img', 'was');
      old.src = was; old.alt = ''; old.draggable = false;
      old.setAttribute('aria-hidden', 'true');
      box.append(old);
      later(() => old.remove(), FACE_MS);
    }
    return box;
  }

  /* ── 목록: 봇 여섯 줄은 한 번 짓고 안만 바꾼다(초점이 줄에 그대로 남는다) ── */
  const rowEls = new Map();
  let lastList = '';
  function lvMini(r) {
    if (r.locked) return null;
    const m = mk(doc, 'span', 'o-lv');
    m.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 3; i++) m.append(mk(doc, 'i', i <= r.lv ? 'on' : ''));
    m.append(mk(doc, 'em', '', ['하', '중', '상'][r.lv] || ''));
    return m;
  }
  function renderList(sc) {
    const key = sig([sc.date, sc.head, sc.stats, sc.rows, sc.canRelease, sc.release]);
    if (key === lastList) return;
    lastList = key;
    dateEl.textContent = sc.date;
    devEl.replaceChildren();
    devEl.hidden = !sc.canRelease;
    if (sc.canRelease) devEl.append(mk(doc, 'span', 'of-devl', T.dev), btn('release', 'of-rel', sc.release ? T.toDev : T.toRelease));
    numText(doc, headEl, sc.head);
    sumEl.replaceChildren(...sc.stats.map(s => { const x = mk(doc, 'span', 'of-st'); x.append(doc.createTextNode(s.label), numText(doc, mk(doc, 'b'), String(s.n))); return x; }));
    const seen = new Set();
    let at = 0;
    for (const r of sc.rows) {
      seen.add(r.bot);
      let li = rowEls.get(r.bot);
      if (!li) {
        li = mk(doc, 'li', 'o-item');
        li.dataset.bot = r.bot;
        li.append(btn(`bot:${r.bot}`, 'o-row'));
        rowEls.set(r.bot, li);
      }
      // 차례가 다른 줄만 옮긴다. 제자리의 줄까지 떼었다 붙이면 그 안의 초점이 풀린다(카본 검수 E5)
      if (ul.children[at] !== li) ul.insertBefore(li, ul.children[at] || null);
      at++;
      li.classList.toggle('sel', r.sel);
      const b = li.firstElementChild;
      if (r.sel) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      const txt = mk(doc, 'span', 'o-x');
      const n = mk(doc, 'span', 'o-n', r.nick);
      n.append(mk(doc, 'small', '', r.name));
      const mini = lvMini(r);
      if (mini) n.append(mini);
      txt.append(n, mk(doc, 'span', 'o-l', r.say));
      const st = mk(doc, 'span', `o-s ${r.state}`);
      if (r.state === 'check' || r.state === 'miss') st.append(mk(doc, 'i', 'st amber'));
      else if (r.state === 'done') st.append(mk(doc, 'i', 'st green'));
      st.append(numText(doc, mk(doc, 'span'), r.word));
      b.replaceChildren(face(`o:${r.bot}`, r.face, 'fc m', 48, ''), txt, st);
      b.setAttribute('aria-label', `${r.nick} ${r.name}, ${r.word}${r.locked ? '' : `, 업무 강도 ${['하', '중', '상'][r.lv] || ''}`}`);
    }
    for (const [bot, li] of rowEls) if (!seen.has(bot)) { li.remove(); rowEls.delete(bot); }
  }

  /* ── 자세히 ── */
  let lastDetail = '', detailBot = '', sayWas = '', lvWas = null, bumpWas = null, dropX = null;
  function sec(cls, title, sub) {
    const s = mk(doc, 'section', `d-sec${cls ? ` ${cls}` : ''}`);
    const h = mk(doc, 'h3', 'd-s');
    h.append(mk(doc, 'b', '', title));
    if (sub) h.append(numText(doc, mk(doc, 'span'), sub));
    s.append(h);
    return s;
  }
  function meta(pairs) {
    const dl = mk(doc, 'dl', 'j-meta');
    for (const [k, v] of pairs) { if (!v) continue; dl.append(mk(doc, 'dt', '', k), numText(doc, mk(doc, 'dd'), v)); }
    return dl;
  }
  function levelSec(d, fresh) {
    const L = d.level, top = topOf(L);
    const s = sec('lv-sec', T.lv);
    const lv = mk(doc, 'div', 'lv');
    lv.setAttribute('role', 'radiogroup');
    lv.setAttribute('aria-label', `${d.name} ${T.lv}`);
    lv.dataset.b = d.bot;
    lv.style.setProperty('--i', String(L.cur));
    if (L.locked) lv.classList.add('off');
    const kn = mk(doc, 'span', 'lv-knob');
    kn.setAttribute('aria-hidden', 'true');
    kn.append(mk(doc, 'i'));
    lv.append(kn);
    for (const c of L.cells) {
      const b = btn(`lv:${d.bot}:${c.v}`, c.can ? '' : 'locked', x => {
        x.append(mk(doc, 'b', '', c.name));
        // 칸마다 그 강도로 일하는 때. 막힌 칸도 때를 흐리게 보이고, 까닭은 누르면 아래 한 줄로 말한다.
        // 봇이 통째로 잠겼으면 칸은 비워 두고 까닭은 바로 아래 한 줄로만 말한다(흐린 손잡이 위에서 읽히지 않던 글을 되풀이하지 않는다)
        x.append(mk(doc, 'small', '', c.when || ''));
      });
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(c.v === L.cur));
      b.tabIndex = c.v === L.cur ? 0 : -1;
      if (!c.can && !L.locked) b.setAttribute('aria-description', c.why);
      if (L.locked) b.setAttribute('aria-disabled', 'true');
      lv.append(b);
    }
    s.append(lv);
    if (L.locked) {
      const p = mk(doc, 'p', 'lv-lock', L.locked.why);
      if (L.locked.act) p.append(doc.createTextNode(' '), btn(`lvgo:${L.locked.act.go}`, 'd-lnk', L.locked.act.label));
      s.append(p);
    } else if (L.bump != null && L.cells[L.bump] && !L.cells[L.bump].can) {
      const p = mk(doc, 'p', `lv-lock${fresh ? ' fresh' : ''}`, L.cells[L.bump].why);
      p.setAttribute('role', 'status');
      s.append(p);
    }
    if (L.note) s.append(mk(doc, 'p', 'lv-note', L.note));
    const cur = L.cells[L.cur];
    if (!L.locked && cur) s.append(meta([[T.when, cur.when], ...(cur.do ? [[T.does, cur.do]] : [])]));
    return s;
  }
  function listedSec(d) {
    const s = sec('', T.listed, `${d.listed.length}가지`);
    const q = mk(doc, 'div', 'd-q');
    for (const x of d.listed) q.append(btn(`torow:${x.id}`, 'd-qi', b => { b.append(mk(doc, 'span', '', x.title), icon(doc, 'right', 'ic chev')); }));
    s.append(q);
    return s;
  }
  function renderDetail(sc) {
    const d = sc.detail;
    const key = sig([d, sc.narrow, sc.open, sc.view]);
    if (key === lastDetail) return false;
    lastDetail = key;
    const same = d.bot === detailBot;
    const fresh = same && sayWas && sayWas !== d.say && !reduced();
    const bumpFresh = d.level.bump != null && bumpWas !== `${d.bot}:${d.level.bump}`;
    bumpWas = d.level.bump != null ? `${d.bot}:${d.level.bump}` : null;
    const lvFrom = same && lvWas != null && lvWas !== d.level.cur ? lvWas : null;
    detailBot = d.bot; sayWas = d.say; lvWas = d.level.cur;
    const out = [];
    if (sc.open) {
      const bar = mk(doc, 'div', 'sheet-top');
      bar.append(btn('back', 'back', x => { x.append(icon(doc, 'back', 'ic chev'), mk(doc, 'span', '', T.back)); }));
      out.push(bar);
    }
    const head = mk(doc, 'div', 'j-head');
    const id = mk(doc, 'div', 'j-txt');
    const name = mk(doc, 'h3', 'd-h', d.nick);
    name.append(mk(doc, 'span', 'j-role', d.name));
    const say = mk(doc, 'p', `say${fresh ? ' fresh' : ''}`, d.say);
    id.append(numText(doc, mk(doc, 'p', 'd-k'), d.stateLine), name, say);
    head.append(face(`j:${d.bot}`, sc.view === 'room' ? d.inRoom : d.full, 'pt', 0, d.faceWord), id);
    out.push(head, mk(doc, 'p', 'j-job', d.pub));
    // 3D 보기의 판은 볼 일이 먼저고 설정이 그다음이다. 몇 가지인지는 이름 아래와 목록 머리에 이미 있어 「지금」 줄은 볼 일이 없을 때만 둔다
    const first = sc.view === 'room' && d.listed.length > 0;
    const facts = meta([...(d.dev ? [[T.sees, d.dev.sees], [T.reads, d.dev.reads.length ? d.dev.reads.join(', ') : T.readsNone]] : []), [T.did, first ? '' : d.did]]);
    if (facts.childElementCount) out.push(facts);
    if (first) out.push(listedSec(d));
    out.push(levelSec(d, bumpFresh));
    if (d.dev && d.dev.caps.length) {
      const s = sec('caps', T.caps, T.capsSub);
      const capUl = mk(doc, 'ul', 'j-cap');
      for (const c of d.dev.caps) {
        const li = mk(doc, 'li');
        li.append(mk(doc, 'b', '', c.name));
        if (c.where) li.append(mk(doc, 'em', '', c.where));
        if (c.when) li.append(numText(doc, mk(doc, 'span'), c.when));
        capUl.append(li);
      }
      s.append(capUl);
      out.push(s);
    }
    if (d.now) { const s = sec('', T.nowSec); s.append(mk(doc, 'p', 'd-p', d.now)); out.push(s); }
    if (d.listed.length && !first) out.push(listedSec(d));
    const js = sec('', T.journal, T.journalSub);
    if (!d.journal.length) js.append(mk(doc, 'p', 'j-none', T.journalNone));
    for (const g of d.journal) {
      js.append(mk(doc, 'h4', 'j-day', g.day));
      const log = mk(doc, 'ul', 'j-log');
      for (const r of g.rows) {
        const li = mk(doc, 'li', r.fresh ? 'new' : '');
        const t = mk(doc, 'time', '', r.time);
        li.append(t, numText(doc, mk(doc, 'span'), r.text));
        log.append(li);
      }
      js.append(log);
    }
    out.push(js, mk(doc, 'p', 'd-note', T.note));
    pane.replaceChildren(...out);
    if (!same) pane.scrollTop = 0;
    return { lvFrom };
  }

  /* 업무 강도 손잡이: 앞쪽 끝부터 닿으며 옮겨 간다. 막힌 칸이면 튕겨 돌아온다 */
  function knobAt() { const kn = pane.querySelector('.lv-knob'); const w = kn?.offsetWidth || 0; return kn && w ? { kn, w } : null; }
  function knobRun(x0, x1) {
    const k = knobAt();
    if (!k || reduced() || Math.abs(x1 - x0) <= 0.5 || typeof k.kn.animate !== 'function') return;
    const { kn, w } = k, R = x1 > x0, mix = (a, b, t) => a + (b - a) * t;
    const l = R ? mix(x0, x1, 0.25) : mix(x0, x1, 0.7), rr = (R ? mix(x0, x1, 0.7) : mix(x0, x1, 0.25)) + w;
    kn.animate([{ transform: `translateX(${x0}px)`, width: `${w}px` }, { transform: `translateX(${l}px) scaleY(.9)`, width: `${rr - l}px`, offset: 0.45 },
      { transform: `translateX(${x1}px) scaleY(1.05)`, width: `${w}px`, offset: 0.78 }, { transform: `translateX(${x1}px)`, width: `${w}px` }], { duration: KNOB_MS, easing: 'cubic-bezier(.3,.7,.25,1)' });
  }
  function knobBack(x0, x1) {
    const k = knobAt();
    if (!k || reduced() || typeof k.kn.animate !== 'function') return;
    const { kn, w } = k, OUT = 'cubic-bezier(.2,.7,.3,1)';
    const at = (x, y, wd, o, ease) => ({ transform: `translateX(${x}px) scaleY(${y})`, width: `${wd}px`, offset: o, easing: ease || 'ease-in-out' });
    kn.animate(x0 - x1 > 0.5 ? [at(x0, 0.96, w, 0, OUT), at(x1 - 7, 1.04, w, 0.5), at(x1 + 2, 0.99, w, 0.78), at(x1, 1, w, 1)]
      : [at(x1, 1, w, 0, OUT), at(x1, 0.92, w * 1.24, 0.36), at(x1 - 5, 1.04, w, 0.68), at(x1 + 1, 1, w, 0.86), at(x1, 1, w, 1)], { duration: KNOB_MS });
  }

  /* ── 상태줄, 알림, 메뉴 ── */
  let lastFoot = '', lastToast = '', lastMenu = '', menuAt = null;
  function renderFoot(sc) {
    const big = sc.view === 'room' && !flat, key = !big ? 'keys' : room?.zoomed ? 'keysNear' : 'keysRoom';
    if (`${big}:${key}` === lastFoot) return;
    lastFoot = `${big}:${key}`;
    footEl.replaceChildren(mk(doc, 'span', 'of-keys', T[key]));
    // 방이 크게 서면 사무실 발치 줄(알림, 설정, 내 계정 같은 다른 자리)을 이 단추가 편다
    if (big && foot) { const b = btn('more', 'of-tools', T.more); b.setAttribute('aria-expanded', String(root.hasAttribute('data-more'))); footEl.append(b); }
  }
  function moreOpen(on) {
    if (root.hasAttribute('data-more') === on) return false;
    root.toggleAttribute('data-more', on);
    footEl.querySelector('.of-tools')?.setAttribute('aria-expanded', String(on));
    if (on) foot?.querySelector?.('button')?.focus?.({ preventScroll: true });
    return true;
  }

  /* ── 3D 사무실. 처음 고를 때 짓는다. 그 전에는 그림도 영상도 읽지 않는다 ── */
  let room = null, flat = false;
  /* 자세히는 친구에게 다가간 동안에만 방 위에 뜬다. 전체를 볼 때는 방만 보인다 */
  /* 낮은 창의 3D 보기: 제목이 친구 얼굴에 얹히지 않게 날짜와 보기 단추 옆 한 줄에 선다. 그 줄에서 마지막으로 보이는 것의 오른쪽 끝에 맞춘다 */
  const lineUp = low => {
    const last = devEl.hidden ? viewEl : devEl, x = (last.offsetLeft || 0) + (last.offsetWidth || 0);
    root.toggleAttribute('data-low', !!low);
    if (low) root.style.setProperty('--of-line-x', `${x + 22}px`);
  };
  const closeUp = () => root.toggleAttribute('data-near', !!room?.zoomed && !room.el.hidden && !flat);
  const pick = bot => { send({ act: 'c', id: `bot:${bot}` }); if (room?.near()) { closeUp(); renderFoot(scene); } };
  /* 방 전체로 물러난다. 눌렀던 단추가 사라지므로 초점은 고른 봇의 이름표로 간다 */
  function stepBack() {
    if (!room || room.el.hidden || !room.zoomed) return false;
    const held = room.el.contains(doc.activeElement) || pane.contains(doc.activeElement);
    room.far();
    closeUp();
    renderFoot(scene);
    if (held) byC(`bot:${scene.sel}`)?.focus({ preventScroll: true });
    return true;
  }
  function roomOn(sc) {
    const on = sc.view === 'room';
    root.dataset.view = on ? 'room' : 'brief';
    viewEl.style.setProperty('--i', on ? '1' : '0');
    for (const b of viewEl.querySelectorAll('[role="radio"]')) { const me = b.dataset.c === `view:${on ? 'room' : 'brief'}`; b.setAttribute('aria-checked', String(me)); b.tabIndex = me ? 0 : -1; }
    if (!on) { moreOpen(false); if (room && !room.el.hidden) { room.far(); room.el.hidden = true; room.run(); } ul.hidden = false; flat = false; root.removeAttribute('data-flat'); closeUp(); return; }
    if (!room) {
      room = createOfficeRoom(doc, { btn, reduced, onPick: pick, onTray: () => send({ act: 'c', id: 'today' }), onFar: stepBack, icon: k => icon(doc, k), aside: () => ASIDE, title: () => [headEl, viewEl], onLow: lineUp });
      room.el.setAttribute('role', 'group');
      room.el.setAttribute('aria-label', T.stage);
      ul.before(room.el);
      fro?.observe(body);
    }
    const back = room.el.hidden;
    room.el.hidden = false;
    flat = !!sc.narrow || flatNow();
    root.toggleAttribute('data-flat', flat);
    ul.hidden = !flat;
    if (flat) moreOpen(false);
    room.render(sc, { flat });
    closeUp();
    if (back) room.run();
  }
  function flatNow() {
    const w = body.clientWidth || 0, h = body.clientHeight || 0;
    return w > 0 && h > 0 ? w / h < FLAT : flat;
  }
  const fro = doc.defaultView?.ResizeObserver ? new doc.defaultView.ResizeObserver(() => { if (scene?.view === 'room' && body.clientWidth && (!!scene.narrow || flatNow()) !== flat) render(scene); }) : null;
  function renderToast(sc) {
    const key = sig(sc.toast);
    if (key === lastToast) return;
    lastToast = key;
    toastEl.replaceChildren();
    toastEl.hidden = !sc.toast;
    if (!sc.toast) return;
    toastEl.append(numText(doc, mk(doc, 'span'), sc.toast.text));
    if (sc.toast.undo) toastEl.append(btn('undo', 'of-undo', T.undo));
  }
  function renderMenu(sc) {
    const key = sig(sc.menu);
    if (key === lastMenu) return null;
    lastMenu = key;
    menuEl.replaceChildren();
    menuEl.hidden = !sc.menu;
    if (!sc.menu) { const at = menuAt; menuAt = null; return at ? `bot:${at.bot}` : null; }
    const { bot, level, first } = sc.menu;
    const who = Array.isArray(sc.rows) ? sc.rows.find(r => r.bot === bot) : null;
    menuEl.setAttribute('aria-label', who ? `${who.nick} ${who.name}` : T.lv);
    // 그 봇이 오늘 목록에 올린 일이 있으면 맨 위에 「오늘 목록에서 보기」를 둔다. 누르면 그 첫 줄로 간다(설계 4-1)
    if (first) {
      const go = btn(`torow:${first}`, 'of-mi of-go', T.toList);
      go.setAttribute('role', 'menuitem');
      const line = mk(doc, 'hr', 'of-sep');
      line.setAttribute('role', 'separator');
      menuEl.append(go, line);
    }
    menuEl.append(mk(doc, 'p', 'of-mh', T.lv));
    // 잠긴 봇은 칸마다 까닭이 같다. 칸에 되풀이하지 않고 메뉴 아래에 한 번만 보이며, 읽기 도우미에는 칸마다 설명으로 준다
    for (const c of level.cells) {
      const b = btn(`lv:${bot}:${c.v}`, 'of-mi', x => { x.append(mk(doc, 'b', '', c.name)); if (!level.locked) x.append(mk(doc, 'small', '', c.can ? c.when : c.why)); });
      b.setAttribute('role', 'menuitemradio');
      b.setAttribute('aria-checked', String(c.v === level.cur));
      if (level.locked) b.setAttribute('aria-description', level.locked.why);
      if (!c.can) b.disabled = true;
      menuEl.append(b);
    }
    if (level.locked) {
      const note = mk(doc, 'p', 'of-mn', level.locked.why);
      note.setAttribute('aria-hidden', 'true');
      menuEl.append(note);
    }
    // 오른쪽 클릭이면 누른 자리, 키로 열었으면 줄 아래에 연다
    const row = byC(`bot:${bot}`);
    const r = row?.getBoundingClientRect?.() || null, hr = root.getBoundingClientRect?.() || { left: 0, top: 0 };
    const pt = menuAt && menuAt.bot === bot && Number.isFinite(menuAt.x) && Number.isFinite(menuAt.y) ? { x: menuAt.x - hr.left, y: menuAt.y - hr.top } : null;
    let x = pt ? pt.x : r ? r.left - hr.left + 64 : 64;
    let y = pt ? pt.y : r ? r.bottom - hr.top : 64;
    // 오른쪽과 아래로도 넘치지 않게 한다. 아래가 모자라면 누른 자리나 줄의 위로 연다(카본 검수 E3)
    const W = root.clientWidth || 0, H = root.clientHeight || 0, mw = menuEl.offsetWidth || 0, mh = menuEl.offsetHeight || 0;
    if (H && mh && y + mh > H - 8) y = (pt ? pt.y : r ? r.top - hr.top : y) - mh;
    if (W && mw) x = Math.min(x, W - mw - 8);
    if (H && mh) y = Math.min(y, H - mh - 8);
    menuEl.style.left = `${Math.max(8, Math.round(x))}px`;
    menuEl.style.top = `${Math.max(8, Math.round(y))}px`;
    menuAt = { bot, x: pt ? menuAt.x : null, y: pt ? menuAt.y : null };
    // 초점은 메뉴의 칸을 요소로 넘긴다. 열쇠로 넘기면 같은 열쇠의 자세히 강도 칸이 먼저 잡힌다.
    // 고를 칸이 없는 잠긴 봇이면 메뉴가 초점을 받아 Esc와 Tab이 메뉴에서 닫힌다(카본 검수 E1)
    return menuEl.querySelector('[aria-checked="true"]:not([disabled])') || menuEl.querySelector('button:not([disabled])') || menuEl;
  }

  // lvWant: 화살표로 옮긴 강도 칸. 조정기가 그 칸을 고른 장면을 그리면 초점도 그 칸으로 옮긴다(라디오 묶음의 초점은 고른 칸을 따라간다)
  let wasOpen = false, follow = false, narrowSent = null, scene = null, lvWant = null;
  function render(sc) {
    if (!sc || typeof sc !== 'object') return;
    scene = sc;
    const fk = focusKey();
    root.toggleAttribute('data-narrow', !!sc.narrow);
    root.toggleAttribute('data-open', !!sc.open);
    root.toggleAttribute('data-release', !!sc.release);
    renderList(sc);
    list.hidden = !!sc.open;
    roomOn(sc);
    pane.hidden = !!sc.narrow && !sc.open;
    const got = renderDetail(sc);
    renderFoot(sc);
    renderToast(sc);
    const menuFocus = renderMenu(sc);
    // 초점: 메뉴가 열리면 고른 칸, 닫히면 그 줄. 좁은 판의 자세히가 열리면 「사무실」, 닫히면 고른 줄. 키로 고른 줄을 옮기면 그 줄. 그 밖에는 같은 열쇠에 그대로 둔다
    const sheetIn = !!sc.open && !wasOpen, sheetOut = !sc.open && wasOpen;
    wasOpen = !!sc.open;
    let want = menuFocus || (sheetIn ? 'back' : (sheetOut || follow) ? `bot:${sc.sel}` : fk);
    follow = false;
    if (lvWant) {
      // 기획 봇은 본체가 적은 뒤에야 칸이 옮겨진다. 그때까지 기다리고(서버의 답을 기다리는 잠깐의 잠금도 기다린다), 튕겼거나 다른 봇이나 메뉴로 갔으면 그만둔다.
      // 초점이 그 강도 칸들을 떠났으면 빼앗지 않는다
      const m = /^lv:([a-z]+):(\d)$/.exec(lvWant), L = sc.detail?.level;
      if (!m || !L || sc.detail.bot !== m[1] || menuFocus || sheetIn || sheetOut || (L.locked && !L.locked.wait) || L.bump != null) lvWant = null;
      else if (L.cur === Number(m[2])) { if (fk && fk.startsWith(`lv:${m[1]}:`)) want = lvWant; lvWant = null; }
    }
    refocus(want, want !== fk);
    if (got && got.lvFrom != null) {
      // 끌어 놓은 자리(dropX)나 앞 칸에서 새 칸으로
      const k = knobAt();
      if (k) knobRun(dropX != null ? dropX : got.lvFrom * k.w, sc.detail.level.cur * k.w);
    }
    dropX = null;
  }

  /* ── 입력 ── */
  /* 막힌 칸을 누르거나 그쪽으로 끌면 손잡이가 늘었다가 돌아온다. 무엇을 할지는 조정기가 정한다.
     조정기는 막힌 까닭을 띄우며 자세히를 손잡이까지 그 자리에서 새로 그리므로, 튕김은 보낸 뒤에 지금 화면의 손잡이에서 한다(카본 검수 E2) */
  const blockedAt = id => {
    const m = /^lv:([a-z]+):(\d)$/.exec(id);
    if (!m || !scene || scene.detail.bot !== m[1]) return null;
    const L = scene.detail.level, cell = L.cells[Number(m[2])];
    return cell && !cell.can && !L.locked ? m[1] : null;
  };
  function bounceOn(b, x0, x1) {
    if (!b || !scene || scene.detail.bot !== b) return;
    const k = knobAt();
    if (!k) return;
    const at = scene.detail.level.cur * k.w;
    knobBack(x0 ?? at, x1 ?? at);
  }
  const onClick = e => {
    const b = e.target?.closest?.('[data-c]');
    // 편 메뉴에서 하나를 고르면 메뉴를 접는다. 다녀온 자리가 초점을 돌려줄 곳은 「다른 메뉴」 단추다
    if (root.hasAttribute('data-more') && foot?.contains?.(e.target) && e.target.closest?.('button')) { footEl.querySelector('.of-tools')?.focus?.({ preventScroll: true }); moreOpen(false); }
    if (!b || !root.contains(b)) return;
    e.preventDefault();
    if (b.disabled) return;
    if (b.dataset.c === 'more') { moreOpen(!root.hasAttribute('data-more')); return; }
    if (b.dataset.c === 'far') { stepBack(); return; }
    // 방 안의 이름표를 누르면 고르고 그 친구에게 다가간다
    if (room?.el.contains(b) && b.dataset.c.startsWith('bot:')) { pick(b.dataset.c.slice(4)); return; }
    const hit = pane.contains(b) ? blockedAt(b.dataset.c) : null;
    send({ act: 'c', id: b.dataset.c });
    bounceOn(hit);
  };
  const onDown = e => {
    if (!menuEl.hidden && !menuEl.contains(e.target)) send({ act: 'key', key: 'esc' });
    if (root.hasAttribute('data-more') && !foot?.contains?.(e.target) && !e.target?.closest?.('.of-tools')) moreOpen(false);
  };
  const rowOf = t => { const b = t?.closest?.('[data-c^="bot:"]'); return b && root.contains(b) ? b : null; };
  const onContext = e => {
    const b = rowOf(e.target), bot = b ? b.dataset.c.slice(4) : room && !room.el.hidden && room.el.contains(e.target) ? room.hit(e) : null;
    if (!bot) return;
    e.preventDefault();
    menuAt = { bot, x: e.clientX, y: e.clientY };
    send({ act: 'key', key: 'menu', id: bot });
  };
  const inView = t => root.contains(t) || t === doc.body || t === doc.documentElement;
  const modalUp = () => [...doc.querySelectorAll('[aria-modal="true"]')].some(d => !root.contains(d) && !d.closest('[hidden]') && (typeof d.getClientRects !== 'function' || d.getClientRects().length > 0));
  const onKey = e => {
    if (e.defaultPrevented || e.isComposing || !root.isConnected || host.hidden || host.closest?.('[hidden]')) return;
    if (host.closest?.('[inert]') || modalUp()) return;
    const t = e.target;
    if (!inView(t)) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (!menuEl.hidden && menuEl.contains(t)) {
      const items = [...menuEl.querySelectorAll('button:not([disabled])')];
      const i = items.indexOf(t);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]; if (n) n.focus(); return; }
      if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); const n = e.key === 'Home' ? items[0] : items.at(-1); if (n) n.focus(); return; }
      if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); send({ act: 'key', key: 'esc' }); return; }
      return;
    }
    if (e.key === 'Escape') {
      if (typingIn(t)) return;
      if (!menuEl.hidden || root.hasAttribute('data-open')) { e.preventDefault(); send({ act: 'key', key: 'esc' }); return; }
      // 편 메뉴를 먼저 접고, 그다음 다가간 친구에게서 물러난다
      if (moreOpen(false)) { e.preventDefault(); footEl.querySelector('.of-tools')?.focus?.({ preventScroll: true }); return; }
      if (stepBack()) e.preventDefault();
      return;
    }
    if (typingIn(t)) return;
    // 편 메뉴 안에서는 위아래가 메뉴를 옮긴다. 뒤의 사무실은 움직이지 않는다
    if (root.hasAttribute('data-more') && foot?.contains?.(t) && !ctrl && !e.altKey) {
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0, items = [...foot.querySelectorAll('button:not([disabled])')];
      if (step && items.length) { e.preventDefault(); items[(items.indexOf(t) + step + items.length) % items.length]?.focus?.(); }
      return;
    }
    if (ctrl && !e.shiftKey && !e.altKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); send({ act: 'key', key: 'undo' }); return; }
    if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') {
      const b = rowOf(t);
      if (b) { e.preventDefault(); menuAt = null; send({ act: 'key', key: 'menu', id: b.dataset.c.slice(4) }); }
      return;
    }
    if (ctrl || e.altKey || e.shiftKey) return;
    // V와, 보기 고르기 위의 좌우 화살표: 두 보기를 바꾼다. 다시 그리며 되살릴 초점은 고른 칸으로 옮긴다
    const onSeg = viewEl.contains(t) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight');
    if ((e.key === 'v' || e.key === 'V') && !root.hasAttribute('data-open') || onSeg) {
      e.preventDefault();
      const to = onSeg ? (e.key === 'ArrowRight' ? 'room' : 'brief') : scene?.view === 'room' ? 'brief' : 'room';
      if (scene && to !== scene.view) { send({ act: 'c', id: `view:${to}` }); if (onSeg) refocus(`view:${to}`); }
      return;
    }
    // 줄에서 Enter: 그 봇을 고르고 초점을 자세히의 지금 업무 강도 칸으로 보낸다(설계 4-1).
    // 좁은 판은 단추에 맡긴다(줄을 누르면 자세히가 덮이며 「사무실」로 초점이 간다)
    if (e.key === 'Enter' && !root.hasAttribute('data-narrow')) {
      const b = rowOf(t);
      if (b && list.contains(b)) {
        e.preventDefault();
        if (room?.el.contains(b)) pick(b.dataset.c.slice(4)); else send({ act: 'c', id: b.dataset.c });
        if (scene?.detail?.bot === b.dataset.c.slice(4)) refocus(pane.querySelector('.lv [role="radio"][tabindex="0"]') || pane.querySelector('button:not([disabled])'), true);
        return;
      }
    }
    // 업무 강도 칸 위의 왼쪽, 오른쪽, Home, End: 고른 칸을 옮긴다. 막힌 칸이면 조정기가 튕긴다
    const radio = t?.closest?.('.lv [role="radio"]');
    if (radio && pane.contains(radio) && scene && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const L = scene.detail.level;
      if (L.locked) return;
      const top = topOf(L);
      const v = e.key === 'Home' ? 0 : e.key === 'End' ? Math.max(0, top) : Math.max(0, Math.min(2, L.cur + (e.key === 'ArrowRight' ? 1 : -1)));
      if (v === L.cur) return;
      const id = `lv:${scene.detail.bot}:${v}`;
      lvWant = id;
      const hit = blockedAt(id);
      send({ act: 'c', id });
      bounceOn(hit);
      return;
    }
    // 위아래와 J, K는 목록 칸이나 아무 데도 초점이 없을 때만 고른 봇을 옮긴다. 좁은 판에서는 스크롤에 맡긴다
    if (!(list.contains(t) || t === doc.body || t === doc.documentElement)) return;
    if (root.hasAttribute('data-narrow')) return;
    const k = e.key === 'ArrowDown' || e.key === 'j' || e.key === 'J' ? 'down' : e.key === 'ArrowUp' || e.key === 'k' || e.key === 'K' ? 'up' : '';
    if (!k) return;
    e.preventDefault();
    follow = true;
    const was = scene?.sel;
    send({ act: 'key', key: k });
    if (room && !room.el.hidden && scene && scene.sel !== was) room.say(scene.sel);
  };

  /* 손잡이 끌기: 누르면 들리고, 끄는 빠르기만큼 기울고, 놓은 자리에서 가까운 칸으로 간다. 요금제가 막은 칸으로는 뻑뻑하게 조금만 끌린다.
     그냥 누른 것은 click이 맡는다 */
  const onPointer = e => {
    const lv = e.target?.closest?.('.lv');
    if (!lv || !pane.contains(lv) || e.button > 0 || !scene || lv.classList.contains('off')) return;
    const L = scene.detail.level, b = lv.dataset.b, top = topOf(L);
    const kn = lv.querySelector('.lv-knob'), ki = kn?.firstElementChild;
    const w = kn?.offsetWidth || 0, rect = lv.getBoundingClientRect?.();
    if (!kn || !w || !rect || !rect.width || top < 0) return;
    const sc = rect.width / (lv.offsetWidth || rect.width), start = L.cur * w, max = top * w;
    const at = cx => (cx - rect.left) / sc - 5 - w / 2, grab = Math.abs(at(e.clientX) - start) <= w / 2;
    let x = start, moved = false, over = false, lx = e.clientX, lt = e.timeStamp;
    const near = () => Math.max(0, Math.min(top, Math.round(x / w)));
    const mark = () => lv.querySelectorAll('[role="radio"]').forEach((r, i) => r.classList.toggle('near', i === near()));
    lv.classList.add('hold');
    mark();
    const win = doc.defaultView;
    const mv = ev => {
      const dx = (ev.clientX - e.clientX) / sc;
      if (!moved && Math.abs(dx) < 5) return;
      if (!moved) lv.classList.add('drag');
      moved = true;
      const raw = grab ? start + dx : at(ev.clientX);
      over = top < 2 && raw > max + w * 0.3;
      x = Math.max(0, raw > max ? (top < 2 ? max + Math.min(w * 0.26, (raw - max) * 0.3) : max) : raw);
      const vel = (ev.clientX - lx) / Math.max(8, ev.timeStamp - lt), tilt = reduced() ? 0 : Math.max(-14, Math.min(14, vel * 22));
      lx = ev.clientX; lt = ev.timeStamp;
      kn.style.transform = `translateX(${x}px)`;
      ki?.style.setProperty('--tilt', `${tilt.toFixed(1)}deg`);
      ki?.style.setProperty('--sx', `${(-tilt * 0.6).toFixed(1)}px`);
      mark();
    };
    const up = ev => {
      win?.removeEventListener('pointermove', mv);
      win?.removeEventListener('pointerup', up);
      win?.removeEventListener('pointercancel', up);
      lv.classList.remove('hold', 'drag');
      lv.querySelectorAll('.near').forEach(n => n.classList.remove('near'));
      ki?.style.removeProperty('--tilt');
      ki?.style.removeProperty('--sx');
      if (!moved) return;
      kn.style.transform = '';
      // 끌기가 취소되면(손가락이 세로 스크롤로 넘어가는 등) 아무것도 바꾸지 않고 제자리로 돌아간다(카본 검수 E4)
      if (ev?.type === 'pointercancel') { knobRun(x, start); return; }
      // 끈 뒤에 따라오는 click은 받지 않는다
      const eat = ce => { ce.stopPropagation(); ce.preventDefault(); };
      root.addEventListener('click', eat, { capture: true, once: true });
      later(() => root.removeEventListener('click', eat, { capture: true }), 0);
      if (over) { send({ act: 'c', id: `lv:${b}:${top + 1}` }); bounceOn(b, x, start); return; }
      const v = near();
      if (v === L.cur) { knobRun(x, start); return; }
      dropX = x;
      send({ act: 'c', id: `lv:${b}:${v}` });
    };
    win?.addEventListener('pointermove', mv);
    win?.addEventListener('pointerup', up);
    win?.addEventListener('pointercancel', up);
  };

  root.addEventListener('click', onClick);
  root.addEventListener('contextmenu', onContext);
  root.addEventListener('pointerdown', onPointer);
  doc.addEventListener('keydown', onKey);
  doc.addEventListener('pointerdown', onDown, true);

  // 자리 폭: 860px을 넘나들 때만 알린다. 사무실이 가려지면(폭 0) 잰 폭을 잊어, 다시 설 때 그때의 폭을 한 번 알린다(Fable 검수 F5)
  const win = doc.defaultView;
  const measure = () => {
    const w = host.clientWidth || 0;
    if (!w) { narrowSent = null; return; }
    const narrow = w <= NARROW;
    if (narrow !== narrowSent) { narrowSent = narrow; send({ act: 'size', narrow }); }
  };
  const ro = win?.ResizeObserver ? new win.ResizeObserver(measure) : null;
  ro?.observe(host);

  return {
    render(sc) { render(sc); measure(); },
    /* 사무실이 가려졌다. 크기 알림은 한 박자 늦게 올 수 있어, 다시 설 때 그때의 폭을 꼭 한 번 알리도록 여기서 바로 잊는다 */
    away() { narrowSent = null; },
    focusHead() { headEl.focus?.(); },
    /* 사무실 장면이 걷히거나(로그아웃) 계정이 바뀌면 앞 계정의 글, 얼굴, 일지와 뷰 안의 기억을 모두 지운다(카본 검수 B1).
       발치 줄(foot)은 바깥이 다시 채우므로 자리만 둔다. 다음 장면이 오면 처음부터 다시 짓는다 */
    clear() {
      for (const t of timers) clearTimeout(t);
      timers.clear();
      faceWas.clear();
      rowEls.clear();
      ul.replaceChildren();
      dateEl.textContent = '';
      devEl.replaceChildren();
      devEl.hidden = true;
      headEl.textContent = '';
      sumEl.replaceChildren();
      pane.replaceChildren();
      footEl.replaceChildren();
      toastEl.replaceChildren();
      toastEl.hidden = true;
      menuEl.replaceChildren();
      menuEl.hidden = true;
      for (const a of ['data-narrow', 'data-open', 'data-release', 'data-flat', 'data-more', 'data-near']) root.removeAttribute(a);
      room?.clear();
      flat = false;
      list.hidden = false;
      pane.hidden = false;
      lastList = ''; lastDetail = ''; detailBot = ''; sayWas = ''; lvWas = null; bumpWas = null; dropX = null;
      lastFoot = ''; lastToast = ''; lastMenu = ''; menuAt = null;
      wasOpen = false; follow = false; scene = null; lvWant = null;
    },
    dispose() {
      root.removeEventListener('click', onClick);
      root.removeEventListener('contextmenu', onContext);
      root.removeEventListener('pointerdown', onPointer);
      doc.removeEventListener('keydown', onKey);
      doc.removeEventListener('pointerdown', onDown, true);
      ro?.disconnect();
      fro?.disconnect();
      room?.dispose();
      for (const t of timers) clearTimeout(t);
      timers.clear();
    },
  };
}
