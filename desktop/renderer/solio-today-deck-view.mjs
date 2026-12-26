/* 솔리오 「오늘」의 한 장씩 보기 그리기(2026-12-23). 장면은 solio-today-deck.mjs가 짓는다.
   오늘 목록의 뷰(solio-today-list-view.mjs)가 지은 판 위에 얹힌다: 목록 자리에는 사무실의 3D 방을 하나 더 지어 세우고, 자세히는 그대로 카드가 된다.
   카드의 글, 칸, 동작은 목록 뷰가 그린 것이고, 여기서는 큰 단추 하나를 골라 키우고 나머지를 「더 하기」에 접는다. 그래서 새로 생긴 일도 줄 하나로 들어오면 카드가 된다.
   이 모듈의 단추는 key(did, id) 하나로만 짓고, 누르면 send({ act: 'deck', do, id })를 보낸다. 무엇을 할지는 조정기가 정한다 */
import { createOfficeRoom, lowRoom } from './solio-office-room3d.mjs';
import { createTodayAskView } from './solio-today-ask-view.mjs';

const SVGNS = 'http://www.w3.org/2000/svg';
const PATHS = Object.freeze({ right: 'M4.5 2.5 8 6l-3.5 3.5', left: 'M7.5 2.5 4 6l3.5 3.5', down: 'M2.5 4.5 6 8l3.5-3.5', check: 'M2.4 6.4 5 9l4.8-5.6' });
/* 카드가 방의 오른쪽을 가리는 폭. 친구는 남은 자리의 한가운데에 선다. CSS의 카드 폭(--dk-w), 오른쪽 여백(--dk-r), 왼쪽 틈(16)이다 */
const paneOf = (w, vw) => Math.min(400, w * 0.52) + 16 + Math.max(16, Math.min((w - 860) * 0.236, Math.max(20, Math.min(vw * 0.095, 168))));
/* 두 번 누른 손이 방금 시작한 순간이나 막 나온 카드를 건너뛰지 않게 하는 때 */
const HOLD_MS = 450;
const COUNT_MS = 1100;
const LEAVE_MS = 360;
/* 제목이 뒷줄 친구나 선반에 닿는 낮은 창인지. 제목은 두 줄이고 가장 긴 줄이 글자의 12.6배쯤이다 */
const lowDeck = (w, h, vw) => lowRoom(w, h, vw, 12.6, 2, 0.0265);

/* 카드 안에서만 굴려 그 자리를 머리와 아래 단추 사이로 데려온다. 낮은 창에서는 적을 칸이나 막힌 까닭이 단추 뒤에 있을 수 있다. 긴 글 칸은 첫 두 줄이 보이면 된다 */
function reveal(box, head, bar, node) {
  const a = node?.getBoundingClientRect?.(), up = head?.getBoundingClientRect?.(), down = bar?.getBoundingClientRect?.();
  if (!a?.height || !up || !down) return;
  const over = Math.min(a.bottom, a.top + 84) + 14 - down.top, under = up.bottom + 6 - a.top;
  if (over > 0) box.scrollTop += over; else if (under > 0) box.scrollTop -= under;
}

export function createTodayDeckView(host, send, doc, { reduced = () => false } = {}) {
  const root = host?.querySelector?.('[data-tl]'), body = root?.querySelector('.tl-body'), list = root?.querySelector('.tl-list'), pane = root?.querySelector('.tl-detail');
  if (!pane || !doc) return { before() {}, render() {}, head: null, get on() { return false; }, dispose() {} };
  const win = doc.defaultView;
  const mk = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null && text !== '') n.textContent = String(text); return n; };
  function icon(kind) {
    const svg = doc.createElementNS(SVGNS, 'svg'), p = doc.createElementNS(SVGNS, 'path');
    svg.setAttribute('viewBox', '0 0 12 12'); svg.setAttribute('class', `ic i-${kind}`); svg.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', PATHS[kind]);
    svg.append(p);
    return svg;
  }
  /* 숫자 덩이는 숫자 글꼴로 감싼다. 글자 자체는 그대로다 */
  function num(n, text) {
    n.replaceChildren();
    for (const part of String(text ?? '').split(/(\d[\d,.:/]*)/)) if (part) n.append(/^\d/.test(part) ? mk('span', 'tl-nm', part) : doc.createTextNode(part));
    return n;
  }
  function key(did, id = '', cls = '') {
    const b = mk('button', cls);
    b.type = 'button';
    b.dataset.dk = did;
    if (id) b.dataset.id = id;
    return b;
  }
  const ask = (did, id = '') => send({ act: 'deck', do: did, id });
  const setText = (n, t) => { if (n.textContent !== t) n.textContent = t; };
  const clock = () => (typeof win?.performance?.now === 'function' ? win.performance.now() : Date.now());
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); t?.unref?.(); return t; };

  /* ── 보기 고르기(한 장씩, 목록). 두 보기에서 같은 자리에 서도록 하나씩 짓는다 ── */
  function seg() {
    const box = mk('div', 'td-seg'), pill = mk('i', 'td-pill'), cells = [];
    box.setAttribute('role', 'radiogroup');
    box.setAttribute('aria-label', '오늘을 보는 방법');
    pill.setAttribute('aria-hidden', 'true');
    box.append(pill);
    box.addEventListener('keydown', e => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step || !cells.length) return;
      e.preventDefault(); e.stopPropagation();
      const i = cells.findIndex(c => c.getAttribute('aria-checked') === 'true');
      ask('look', cells[(i + step + cells.length) % cells.length].dataset.id);
    });
    return { el: box, set(d) {
      if (!cells.length) for (const s of d.seg) { const b = key('look', s.id); b.setAttribute('role', 'radio'); b.textContent = s.name; cells.push(b); box.append(b); }
      cells.forEach((b, i) => { const on = b.dataset.id === d.look; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; if (on) pill.style.setProperty('--i', String(i)); });
    }, focus() { cells.find(c => c.tabIndex === 0)?.focus(); } };
  }

  /* ── 방과 그 위에 얹히는 것 ── */
  const el = mk('section', 'td');
  el.setAttribute('aria-label', '한 장씩 보기');
  el.hidden = true;
  const top = mk('div', 'td-top'), date = mk('p', 'td-date'), pick = seg(), pickList = seg();
  top.append(date, pick.el);
  const head = mk('div', 'td-head'), h1 = mk('h1', 'td-say'), l1 = mk('span', 'td-l1'), l2 = mk('span', 'td-l2'), sub = mk('p', 'td-sub');
  h1.tabIndex = -1;
  h1.append(l1, doc.createTextNode(' '), l2);
  head.append(h1, sub);
  const lines = mk('ul', 'td-lines');
  lines.setAttribute('aria-live', 'polite');
  const go = key('start', '', 'btn go td-go');
  const slip = mk('div', 'td-slip');
  slip.setAttribute('role', 'status');
  const end = mk('div', 'td-end');
  const far = key('keep', '', 'td-far');
  far.append(icon('left'), mk('span', '', '전체 보기'));
  far.hidden = true;
  el.append(top, head, lines, go, slip, end, far);
  body.prepend(el);
  /* 카드의 머리: 누가 준비했는지, 몇 번째인지, 앞뒤로 넘기기 */
  const cardTop = mk('div', 'dk-top'), who = mk('b', 'dk-who'), at = mk('span', 'dk-at'), prev = key('prev', '', 'dk-nav'), next = key('next', '', 'dk-nav');
  prev.setAttribute('aria-label', '앞 카드'); next.setAttribute('aria-label', '다음 카드');
  prev.append(icon('left')); next.append(icon('right'));
  cardTop.append(who, at, prev, next);
  const more = key('more', '', 'dk-more');
  more.append(mk('span', '', '더 하기'), icon('down'));
  const askCard = createTodayAskView(body, send, doc, { mk, num, icon, reduced, reveal });

  let room = null, deck = null, sc = null, gen = 0, cheerAt = 0, cheerKey = 0, cardAt = 0, cardId = '', cardNo = 0, askKey = '', opened = false, failed = '', heard = '', dressed = null, raf = 0, slipKey = '', endKey = '', linesKey = '', ghost = null, lost = false, owed = false, held = '', mainKey = '';
  const phaseOf = () => deck?.phase || '';
  /* 방이 위의 띠가 되고 카드가 그 아래에 서는 판인지. 좁아도 가로로 긴 창(화면 크기를 키운 노트북)에서는 카드가 그대로 방의 오른쪽에 뜬다(solio-today-deck.css의 좁고 세로로 긴 판과 같은 셈) */
  const stacked = () => { const w = root.clientWidth || 0, h = root.clientHeight || 0; return !!sc?.narrow && (!w || !h || w <= h); };
  let piled = false;
  /* 한 친구에게 다가가 카드나 쪽지를 보는 때 */
  const NEAR = ['card', 'cheer', 'ask'], isNear = p => NEAR.includes(p);
  function build() {
    if (room) return room;
    room = createOfficeRoom(doc, {
      bare: true, reduced, low: lowDeck,
      btn: (id, cls, fill) => { const b = id.startsWith('bot:') ? key('friend', id.slice(4), cls) : key(id === 'today' ? 'start' : 'keep', '', cls); fill?.(b); return b; },
      onPick: b => tap(b), onTray: () => ask('start'), onFar: () => tap(null), onKeep: id => { if (phaseOf() === 'cheer') tap(null); else ask('keep', id); },
      aside: () => (stacked() ? 0 : paneOf(el.clientWidth || 0, win?.innerWidth || el.clientWidth || 0)),
      title: () => (isNear(phaseOf()) ? [date, pick.el] : [l1, l2, sub]).filter(n => n.getClientRects?.().length),
      onLow: v => { el.toggleAttribute('data-low', !!v); },
      onFit: v => { for (const [k, x] of [['x', v.x], ['y', v.y], ['w', v.w], ['h', v.h]]) el.style.setProperty(`--r${k}`, `${x}px`); },
    });
    el.prepend(room.el);
    return room;
  }
  /* 방을 눌렀다. 친구면 그 친구의 카드로 가고, 끝낸 순간이면 다음으로 넘어가고, 물건을 보던 중이면 물러난다 */
  function tap(b) {
    if (!deck) return;
    if (deck.phase === 'cheer') { if (clock() - cheerAt > HOLD_MS) ask('skip'); return; }
    if (deck.keep) { ask('keep', ''); return; }
    if (b) ask('friend', b);
  }

  /* ── 끝낸 순간의 쪽지: 끝낸 일과 확인 표시. 받은 돈이 늘었으면 이번 달 금액이 그만큼 올라간다 ── */
  const won = n => n.toLocaleString('ko-KR');
  function count(node, from, to) {
    if (raf) win?.cancelAnimationFrame?.(raf);
    raf = 0;
    if (reduced() || typeof win?.requestAnimationFrame !== 'function') { node.textContent = won(to); return; }
    const start = clock() + 260;
    node.textContent = won(from);
    const step = () => {
      const u = Math.max(0, Math.min(1, (clock() - start) / COUNT_MS)), e = 1 - (1 - u) ** 4;
      node.textContent = won(Math.round(from + (to - from) * e));
      raf = u < 1 ? win.requestAnimationFrame(step) : 0;
    };
    raf = win.requestAnimationFrame(step);
  }
  function drawSlip(c) {
    const k = c ? `${c.key}|${c.title}|${c.money ? c.money.to : ''}|${c.keep ? 1 : 0}` : '';
    if (k === slipKey) return;
    slipKey = k;
    slip.classList.toggle('on', !!c && !c.keep);
    if (!c || c.keep) return;
    const row = mk('div', 'td-row'), mark = mk('span', 'td-ok');
    mark.append(icon('check'));
    row.append(mark, mk('p', 'td-did', c.title));
    slip.replaceChildren(row);
    if (c.money) {
      const box = mk('div', 'td-money'), n = mk('span', 'tl-nm'), big = mk('p', 'td-won');
      big.append(n, mk('small', '', '원'));
      box.append(num(mk('p', 'td-ml'), c.money.label), big, num(mk('p', 'td-add'), `+${won(c.money.add)}원`));
      slip.append(box);
      count(n, c.money.from, c.money.to);
    }
  }

  /* ── 다 끝낸 저녁과 할 일이 없는 낮: 해낸 일, 이번 주 일로 가는 길, 다음에 놓일 물건, 다시 점검하기 ── */
  function drawEnd() {
    const d = deck, sweep = d.phase === 'night' || d.phase === 'day' ? sc.controls.find(c => c.id === 'sweep') : null;
    const k = JSON.stringify([d.phase, d.end, sweep, d.end ? d.nextKeep : '']);
    if (k === endKey) return;
    endKey = k;
    end.replaceChildren();
    if (!d.end) return;
    if (d.end.rows.length) {
      const ul = mk('ul', 'td-done');
      ul.setAttribute('aria-label', '오늘 해낸 일');
      for (const r of d.end.rows) {
        const li = mk('li'), tx = mk('span', 'tx');
        tx.append(mk('b', '', r.nick), num(mk('span'), r.text));
        li.append(icon('check'), tx);
        ul.append(li);
      }
      if (d.end.more) { const li = mk('li', 'td-rest'); li.append(num(mk('span', 'tx'), d.end.more)); ul.append(li); }
      end.append(ul);
    }
    const foot = mk('div', 'td-foot');
    if (d.end.ask) { const b = key('ask', '', 'td-link'); b.append(mk('span', '', '받은 문의로 답장 만들기'), icon('right')); foot.append(b); }
    if (d.end.week > 0) { const b = key('week', '', 'td-link'); b.append(num(mk('span'), `이번 주 안에 할 일 ${d.end.week}가지`), icon('right')); foot.append(b); }
    if (d.nextKeep) foot.append(mk('p', 'td-hint', d.nextKeep));
    if (sweep) { const b = key('sweep', '', 'td-link sweep'); b.disabled = !!sweep.off; b.append(mk('span', '', sweep.label)); foot.append(b); }
    if (foot.childElementCount) end.append(foot);
  }

  /* 친구들이 내민 카드의 말. 넓은 판에서는 말풍선이 하고 읽어 주는 도구에만 남으며, 좁은 판에서는 방 아래에 줄로 선다 */
  function drawLines(h) {
    const k = h ? h.lines.map(x => `${x.bot}:${x.say}`).join('|') : '';
    if (k === linesKey) return;
    linesKey = k;
    const had = new Set([...lines.children].map(n => n.dataset.b));
    lines.replaceChildren(...(h?.lines || []).map(x => {
      const li = mk('li', had.has(x.bot) ? '' : 'in'), im = mk('img'), tx = mk('span', 'tx');
      li.dataset.b = x.bot;
      im.src = x.face; im.alt = ''; im.width = 36; im.height = 36; im.decoding = 'async'; im.draggable = false;
      tx.append(mk('b', '', x.nick), num(mk('span'), x.say));
      li.append(im, tx);
      return li;
    }));
  }

  /* 목록에서 따로 세운 단추(.d-aside)도 카드에서는 한 줄에 모은다. 목록으로 바꾸면 제자리로 돌려보낸다. 자리를 옮겨도 초점은 그 단추에 남는다 */
  let apart = null;
  function gather(wrap, btns) {
    const box = wrap?.querySelector('.d-aside'), list = box && btns && box !== btns ? [...box.children] : [], a = doc.activeElement;
    if (!list.length) return;
    btns.append(...list);
    apart = { box, list };
    if (list.includes(a)) a.focus({ preventScroll: true });
  }
  function scatter() { if (apart) apart.box.append(...apart.list); apart = null; }

  /* ── 카드: 목록 뷰가 방금 그린 자세히에서 큰 단추 하나를 고르고 나머지를 접는다. 목록 뷰가 다시 그리면 다시 입힌다 ── */
  function dressCard() {
    const c = deck.card, d = sc.detail;
    if (pane.firstElementChild !== cardTop) pane.prepend(cardTop);
    setText(who, c.nick);
    const pos = `${c.at} / ${c.total}`;
    if (at.dataset.n !== pos) { at.dataset.n = pos; num(at, pos); at.setAttribute('aria-label', `${c.total}가지 가운데 ${c.at}번째`); }
    prev.disabled = !c.prev; next.disabled = !c.next;
    // 한 장뿐이면 차례를 세지 않는다. 문의 묶음은 여러 건이어도 카드 한 장이라 「1 / 1」이 한 건으로 읽힌다
    at.hidden = c.total < 2;
    prev.hidden = next.hidden = !c.prev && !c.next;
    pane.dataset.left = String(Math.min(2, c.left));
    const cur = d?.kind === 'reply' ? d.cur : '', fresh = cardId !== c.id || cur !== askKey;
    if (cardId !== c.id) { handOver(pane, !!cardId && c.at < cardNo); cardId = c.id; cardNo = c.at; opened = false; cardAt = clock(); }
    // 문의 묶음에서 다른 손님의 문의로 옮겨 가면 펼쳤던 것을 접는다. 펼친 단추 줄이 새로 온 글을 가리지 않는다
    if (cur !== askKey) { askKey = cur; opened = false; }
    const wrap = pane.querySelector('.d-wrap'), btns = wrap && [...wrap.querySelectorAll('.d-btns')].find(n => !n.closest('.d-consent'));
    gather(wrap, btns);
    const kinds = new Map((d?.acts || []).map(a => [`act:${a.id}`, a.kind]));
    const all = btns ? [...btns.querySelectorAll('.btn')] : [], consent = wrap?.querySelector('.d-consent') || null;
    // 답을 하나씩 고르는 카드(모르는 거래)는 고르는 것이 할 일이다. 다 고르기 전에는 다른 단추를 키우지 않는다
    const picks = !!wrap?.querySelector('.w-picks');
    const big = consent ? null : all.find(b => b.classList.contains('go')) || (picks ? null : all.find(b => kinds.get(b.dataset.c) !== 'skip')) || null;
    for (const b of all) b.classList.toggle('big', b === big);
    btns?.classList.add('dk-bar');
    wrap?.querySelector('.d-note')?.classList.toggle('tip', !!c.tip);
    // 누른 일이 막혔으면 다른 길도 함께 펼쳐 보인다
    const no = d?.fail ? `${c.id}|${d.note}` : '', stuck = !!no && no !== failed;
    if (stuck) opened = true;
    failed = no;
    // 잘된 답(복사했습니다)도 낮은 창에서는 단추 뒤에 선다. 넘겨 본 카드에 남아 있던 답으로는 굴리지 않는다
    // 0.6초 뒤 단추가 「보냈어요」로 바뀔 때 목록 뷰가 카드를 새로 놓아 굴린 자리가 풀린다. 그때 한 번 더 데려온다
    const said = d?.told ? d.note : '', told = !fresh && !!said && (said !== heard || wrap !== dressed);
    heard = said; dressed = wrap;
    const extra = all.length > (big ? 1 : 0) || !!wrap?.querySelector('.d-facts, .d-q, .d-note.tip');
    // 동의를 여쭙는 카드와 단추가 없는 카드에는 「더 하기」가 서지 않는다. 그때는 다 펴 둔다
    const wide = extra && (opened || !btns || !!consent);
    if (extra && btns) { if (more.parentNode !== btns) btns.append(more); } else more.remove();
    root.toggleAttribute('data-more', wide);
    more.setAttribute('aria-expanded', String(wide));
    // 큰 단추가 그 자리에서 다른 일로 바뀌면(초안 복사 뒤의 보냈어요) 잠깐 받지 않는다. 두 번 누른 손이 다음 일까지 끝내지 않게 한다
    const main = (big || consent?.querySelector('.btn'))?.dataset.c || '';
    if (main !== mainKey) { if (mainKey) cardAt = clock(); mainKey = main; }
    // 자판으로 옮긴 초점이 펴진 단추 줄 뒤에 가리지 않게, 그 줄의 높이를 카드에 알려 둔다
    if (btns?.offsetHeight) pane.style.setProperty('--dk-foot', `${btns.offsetHeight}px`);
    if (stuck || told) reveal(pane, cardTop, btns, wrap?.querySelector(stuck ? '.d-note.fail' : '.d-note'));
    return big;
  }

  /* 새 카드는 건넨 친구 쪽에서 들어오고, 앞으로 넘겨 본 카드는 오른쪽에서 돌아온다. 좁은 판에서는 방이 위에 있어 위에서 내려온다 */
  function handOver(card, back = false) {
    if (reduced() || typeof card.animate !== 'function') return;
    const up = stacked(), from = up ? '0 -14px' : back ? '44px 0' : '-58px 20px';
    card.animate([{ opacity: 0, translate: from, scale: up || back ? 1 : 0.94 }, { opacity: 1, translate: '0 0', scale: 1 }], { duration: back ? 340 : 480, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }

  /* 목록 뷰가 자세히를 다음 일로 바꾸기 바로 앞에 부른다. 끝낸 카드는 그 모습 그대로 걷힌다. 보고 있지 않던 카드가 끝났으면 걷을 것이 없다 */
  function before(nextDeck) {
    const asking = phaseOf() === 'ask', from = asking ? askCard.el : pane, a = doc.activeElement;
    lost = !!deck && from.contains(a);
    if (lost) held = a === prev ? 'prev' : a === next ? 'next' : a === more ? 'more' : a.classList.contains('d-draft') ? 'draft' : 'act';
    if (ghost || !(asking || phaseOf() === 'card') || nextDeck?.phase !== 'cheer' || (!asking && nextDeck.cheer?.item !== cardId) || reduced()) return;
    ghost = from.cloneNode(true);
    ghost.classList.add('ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    for (const n of ghost.querySelectorAll('[id]')) n.removeAttribute('id');
    const mine = ghost, gone = () => { mine.remove(); if (ghost === mine) ghost = null; };
    body.append(mine);
    mine.scrollTop = from.scrollTop;
    later(gone, LEAVE_MS);
  }

  /* 방을 그린다. 위아래로 쌓은 판에서 여럿이 함께 서는 때에는 방 전체를 띠로 두고, 한 친구나 선반의 물건 하나를 볼 때만 다가간다 */
  function drawRoom() {
    piled = stacked();
    room.render({ ...deck.room, keeps: deck.keeps, keep: deck.keep }, { flat: piled && !isNear(deck.phase) && !deck.keep });
  }
  // 창의 꼴이 바뀌어 쌓은 판과 나란한 판을 오가면 방도 그 판에 맞게 다시 선다
  const shape = win?.ResizeObserver ? new win.ResizeObserver(() => { if (deck && room && stacked() !== piled) drawRoom(); }) : null;
  shape?.observe(root);

  function render(nextDeck, scene) {
    const had = deck, on = !!nextDeck && nextDeck.phase !== 'list' && !!scene, picked = on && !had && pickList.el.contains(doc.activeElement);
    if (nextDeck) { pickList.set(nextDeck); if (pickList.el.parentNode !== list) list.querySelector('.t-date')?.after(pickList.el); }
    root.dataset.look = on ? 'deck' : 'list';
    el.hidden = !on;
    if (!on) {
      deck = null; sc = null;
      delete root.dataset.deck;
      root.removeAttribute('data-more'); root.removeAttribute('data-foot');
      cardTop.remove(); more.remove(); scatter(); ghost?.remove(); ghost = null; askCard.render(null);
      if (had) { room?.run(); if (nextDeck && el.contains(doc.activeElement) || (nextDeck && doc.activeElement === doc.body)) pickList.focus(); }
      return;
    }
    deck = nextDeck; sc = scene;
    const r = build(), { phase } = deck, was = had?.phase || '', closeup = isNear(phase), f = scene.foot || {};
    if (gen !== deck.gen) {
      if (gen) { r.clear(); ghost?.remove(); ghost = null; slip.replaceChildren(); lines.replaceChildren(); if (raf) win?.cancelAnimationFrame?.(raf); raf = 0; }
      gen = deck.gen; slipKey = endKey = linesKey = cardId = ''; cheerKey = 0; slip.classList.remove('on');
    }
    root.dataset.deck = phase;
    // 상태줄은 말할 것이 있을 때만 선다: 점검하는 중, 읽지 못함, 시각 묻기, 저장하지 못함
    root.toggleAttribute('data-foot', !!(f.progress || f.failLine || f.ask || f.store));
    el.toggleAttribute('data-keep', !!deck.keep);
    setText(date, deck.date);
    pick.set(deck);
    const hd = deck.head || (phase === 'card' ? { l1: `${deck.card.total}가지 가운데`, l2: `${deck.card.at}번째 일입니다.` } : phase === 'ask' ? { l1: '받은 문의로', l2: '답장을 만듭니다.' } : { l1: '하나를', l2: '끝냈습니다.' });
    setText(l1, hd.l1); setText(l2, hd.l2);
    setText(sub, hd.sub || ''); sub.hidden = !hd.sub;
    head.classList.toggle('vh', closeup);
    go.hidden = phase !== 'hello';
    if (deck.hello) { setText(go, deck.hello.go); go.classList.toggle('ready', deck.hello.ready); }
    drawLines(deck.hello);
    if (deck.cheer && cheerKey !== deck.cheer.key) { cheerKey = deck.cheer.key; cheerAt = clock(); }
    drawSlip(deck.cheer);
    drawEnd();
    far.hidden = !deck.keep || phase === 'cheer';
    if (phase === 'card') { if (was !== 'card') cardAt = clock(); dressCard(); } else { cardId = mainKey = ''; opened = false; root.removeAttribute('data-more'); }
    askCard.render(phase === 'ask' ? deck.ask : null, { enter: phase === 'ask' && was !== 'ask' });
    if (phase === 'ask' && was !== 'ask' && had) handOver(askCard.el);
    drawRoom();
    if (!had) r.run();
    // 초점: 카드가 나오면 카드의 큰 단추로, 다 끝나거나 보던 물건에서 물러나면 제목으로. 제목에 있었거나 보고 있던 자리가 화면에서 사라졌을 때만 옮긴다.
    // 카드 안에서 누른 것이 넘기기나 「더 하기」였으면 새로 그린 카드에서도 그 단추에 둔다. 이어서 누를 수 있다
    // 목록 뷰는 같은 단추에 초점을 돌려놓는데, 그 일이 「더 하기」 안으로 접혔으면(복사한 뒤의 초안 복사) 보이지 않는다. 그때도 새 큰 단추로 옮긴다
    const a = doc.activeElement, folded = phase === 'card' && !!a?.classList?.contains('btn') && !a.classList.contains('big') && !root.hasAttribute('data-more') && !!a.closest('.dk-bar');
    const off = !a || a === doc.body || a === h1 || folded || (lost && !pane.contains(a)) || (root.contains(a) && a.closest('[hidden]'));
    const again = phase === 'card' && was === 'card' && (lost || owed);
    owed = false;
    if (picked) pick.focus();
    else if (had && off && (phase !== was || again || (had.keep && !deck.keep))) {
      const b = again ? { prev, next, more, draft: pane.querySelector('.d-draft') }[held] : null;
      if (phase === 'card') {
        const n = [b, pane.querySelector('.btn.big'), pane.querySelector('.d-consent .btn')].find(x => x && pane.contains(x) && !x.hidden && !x.disabled);
        if (n) n.focus({ preventScroll: true }); else owed = true;   // 누른 일을 하는 동안에는 단추가 쉰다. 다시 눌리게 될 때 돌려준다
      } else if (phase !== 'cheer' && phase !== 'ask') h1.focus({ preventScroll: true });
    }
    lost = false;
  }

  /* ── 누름과 키 ── */
  const onClick = e => {
    const b = e.target?.closest?.('[data-dk]');
    if (!b) { if (phaseOf() === 'cheer' && el.contains(e.target) && !e.target.closest('.or-world')) tap(null); return; }
    e.preventDefault();
    if (b.disabled) return;
    const did = b.dataset.dk;
    if (did === 'friend') tap(b.dataset.id);
    else if (did === 'more') {
      opened = !opened; dressCard();
      // 펴면 다음 문의의 줄이 단추 줄 위로 올라온다. 접힌 자리에 있어 보이지 않던 것이다
      const rows = opened ? pane.querySelectorAll('.d-qi') : [], bar = pane.querySelector('.dk-bar');
      for (const row of [rows[rows.length - 1], rows[0]]) reveal(pane, cardTop, bar, row);
    }
    else if (did === 'sweep') send({ act: 'c', id: 'sweep' });
    else ask(did, b.dataset.id || '');
  };
  // 막 나온 카드의 단추는 잠깐 받지 않는다. 앞 카드에서 두 번 누른 손이 다음 카드의 일까지 끝내지 않게 한다
  const guard = e => { if (deck?.phase === 'card' && clock() - cardAt < HOLD_MS && pane.contains(e.target) && e.target.closest?.('.btn')) { e.preventDefault(); e.stopPropagation(); } };
  const modalUp = () => [...doc.querySelectorAll('[aria-modal="true"]')].some(d => !root.contains(d) && !d.closest('[hidden]') && (typeof d.getClientRects !== 'function' || d.getClientRects().length > 0));
  const onKey = e => {
    if (!deck || e.defaultPrevented || e.isComposing || root.hidden || host.hidden || !root.isConnected || host.closest('[inert]') || modalUp()) return;
    const t = e.target, { phase } = deck;
    if (!(root.contains(t) || t === doc.body || t === doc.documentElement)) return;
    if (t?.matches?.('input, textarea, select, [contenteditable="true"]')) return;
    const enter = e.key === 'Enter', ctrl = e.ctrlKey || e.metaKey;
    // 첫 문의 카드의 Enter는 그 카드의 큰 단추다. 뒤에 가려진 목록의 단추로 넘어가지 않게 한다
    if (phase === 'ask') { if (enter && (ctrl || !t?.closest?.('button, a'))) { e.preventDefault(); if (!e.repeat) askCard.go?.click(); } return; }
    // 꾹 누른 Enter가 카드를 잇달아 끝내지 않게 한다
    if (enter && e.repeat && pane.contains(t)) { e.preventDefault(); return; }
    if ((enter || (e.key === ' ' && !ctrl)) && phase !== 'card') {
      if (!ctrl && t?.closest?.('button, a')) return;
      if (phase === 'hello' && !deck.keep) { e.preventDefault(); if (!e.repeat) ask('start'); } else if (phase === 'cheer') { e.preventDefault(); if (!e.repeat && clock() - cheerAt > HOLD_MS) ask('skip'); } else if (ctrl) e.preventDefault();
      return;
    }
    if (enter && ctrl && phase === 'card') { const b = pane.querySelector('.btn.big'); if (b && !b.classList.contains('go')) { e.preventDefault(); if (!b.disabled) b.click(); } return; }
    if (e.key === 'Escape') {
      if (deck.keep && phase !== 'cheer') { e.preventDefault(); ask('keep', ''); } else if (phase === 'card' && opened) { e.preventDefault(); opened = false; dressCard(); more.focus(); }
      return;
    }
    if (phase === 'card' && !ctrl && !e.altKey && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !t?.closest?.('[role="radiogroup"]')) { e.preventDefault(); ask(e.key === 'ArrowLeft' ? 'prev' : 'next'); }
  };
  root.addEventListener('click', guard, true);
  root.addEventListener('click', onClick);
  doc.addEventListener('keydown', onKey, true);

  return {
    before, render,
    /* 오늘에 들어설 때의 초점 자리 */
    get head() { return deck ? h1 : null; },
    get on() { return !!deck; },
    dispose() {
      if (raf) win?.cancelAnimationFrame?.(raf);
      for (const t of timers) clearTimeout(t);
      timers.clear();
      root.removeEventListener('click', guard, true);
      root.removeEventListener('click', onClick);
      doc.removeEventListener('keydown', onKey, true);
      shape?.disconnect();
      room?.dispose();
      room = null; deck = null;
      askCard.dispose();
      ghost?.remove(); cardTop.remove(); more.remove(); pickList.el.remove(); el.remove();
    },
  };
}
