/* 솔리오 「커스텀」 축의 화면([data-room="solio-custom"], 2026-12-07). 장면은 solio-custom-menu.mjs의 buildCustomMenuScene이 짓고,
   이 모듈은 그리기와 자판 · 끌어 놓기만 맡는다. 솔리오 순흑 옵시디언 톤(#000, #F3F1EC, 1px 헤어라인, Inter Tight 숫자)을 따르고,
   카드 상자 중첩, 이중 테두리, 번지는 글로우, 색 배지 알약은 쓰지 않는다.
   보기: 고른 항목만 헤어라인 행으로 쭉 선다(번호, 이름과 실시간 한 줄, 그룹과 상태, ›). 누르면 바로 열고 ↑ · ↓로 행을 옮겨 다닌다.
   편집(또는 고른 항목이 없을 때): 위는 「선택한 목록」(손잡이로 끌거나 ↑ · ↓ 단추로 차례를 바꾸고 ×로 뺀다), 아래는 「항목 고르기」(찾기와 그룹별 목록, 눌러서 담고 빼기).
   send(payload)는 컨트롤러의 custom-menu로 간다:
     { act: 'open', key, keepFocus } { act: 'edit' } { act: 'done' } { act: 'toggle', key } { act: 'remove', key }
     { act: 'move', key, delta } { act: 'reorder', key, to } { act: 'clear' } { act: 'dept', id } { act: 'palette' }
   화면 글에는 가운뎃점, 줄표, 「Claude Code」를 쓰지 않는다 */
import { CUSTOM_MENU_TEXT as T, customMenuPicker } from './solio-custom-menu.mjs';

function mk(doc, tag, cls, txt) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (txt !== undefined && txt !== null && txt !== '') n.textContent = String(txt);
  return n;
}
function btn(doc, cls, txt, attrs = {}) {
  const b = mk(doc, 'button', cls, txt);
  b.setAttribute('type', 'button');
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) b.setAttribute(k, String(v));
  return b;
}
const setText = (n, t) => { if (n && n.textContent !== t) n.textContent = t; };
const setAttr = (n, k, v) => { if (n && n.getAttribute(k) !== v) n.setAttribute(k, v); };

export function createCustomMenuView(host, send, doc, { reduced = () => false } = {}) {
  if (!host || !doc) return { render() {}, focusTitle() { return false; }, dispose() {} };
  host.replaceChildren();
  const root = mk(doc, 'div', 'cmenu');
  // 머리: 제목과 부제, 오른쪽 단추들
  const head = mk(doc, 'header', 'cmenu-head');
  const heading = mk(doc, 'div', 'cmenu-heading');
  const title = mk(doc, 'h1', 'cmenu-title', T.title);
  title.setAttribute('tabindex', '-1');
  title.id = 'solio-cmenu-title';
  const lead = mk(doc, 'p', 'cmenu-lead');
  heading.append(title, lead);
  const actions = mk(doc, 'div', 'cmenu-actions');
  head.append(heading, actions);
  const err = mk(doc, 'p', 'cmenu-error');
  err.setAttribute('role', 'alert');
  err.hidden = true;
  // 보기
  const viewBox = mk(doc, 'div', 'cmenu-view');
  const rows = mk(doc, 'ol', 'cmenu-rows');
  rows.setAttribute('aria-labelledby', title.id);
  const links = mk(doc, 'div', 'cmenu-links');
  links.append(btn(doc, 'cmenu-link', T.edit, { 'data-cmenu': 'edit', 'data-fid': 'link-edit' }));
  const all = btn(doc, 'cmenu-link', T.all, { 'data-cmenu': 'palette', 'data-fid': 'palette' });
  all.append(mk(doc, 'kbd', '', T.kbd));
  links.append(all);
  viewBox.append(rows, links);
  // 편집
  const editBox = mk(doc, 'div', 'cmenu-edit');
  const chosen = mk(doc, 'section', 'cmenu-sec cmenu-chosen');
  const chosenH = mk(doc, 'div', 'cmenu-sec-h');
  const chosenT = mk(doc, 'h2', '', T.chosen);
  chosenT.id = 'solio-cmenu-chosen';
  const chosenN = mk(doc, 'span', 'cmenu-sec-n');
  chosenH.append(chosenT, chosenN);
  const hint = mk(doc, 'p', 'cmenu-hint', T.emptyHint);
  const order = mk(doc, 'ol', 'cmenu-order');
  order.setAttribute('aria-labelledby', chosenT.id);
  chosen.append(chosenH, hint, order);
  const pick = mk(doc, 'section', 'cmenu-sec cmenu-pick');
  const pickH = mk(doc, 'div', 'cmenu-sec-h');
  const pickT = mk(doc, 'h2', '', T.pick);
  pickT.id = 'solio-cmenu-pick';
  pickH.append(pickT);
  const search = mk(doc, 'div', 'cmenu-search');
  const input = mk(doc, 'input', 'cmenu-q');
  input.setAttribute('type', 'search');
  input.setAttribute('placeholder', T.search);
  input.setAttribute('aria-label', T.search);
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('spellcheck', 'false');
  input.dataset.fid = 'search';
  search.append(input);
  const groups = mk(doc, 'div', 'cmenu-groups');
  const none = mk(doc, 'p', 'cmenu-none', T.noMatch);
  none.hidden = true;
  pick.append(pickH, search, groups, none);
  editBox.append(chosen, pick);
  root.append(head, err, viewBox, editBox);
  host.append(root);

  let scene = null, query = '', headKey = '', rowsKey = '', orderKey = '', pickKey = '';
  /* 다시 그린 뒤 같은 자리(data-fid)로 초점을 돌려준다. 그 자리가 사라졌거나 막혔으면 가까운 자리로 간다 */
  function keepFocus(box, draw, fallback = () => null) {
    const a = doc.activeElement, had = a && box.contains(a) ? a.dataset?.fid || null : null;
    draw();
    if (!had) return;
    let next = box.querySelector(`[data-fid="${had}"]`);
    if (next && next.disabled) next = next.parentNode?.querySelector('button:not([disabled])') || null;
    if (!next) next = fallback(had);
    try { next?.focus?.({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ }
  }

  function renderHead(sc) {
    const key = JSON.stringify([sc.lead, sc.edit, sc.editing, sc.count, sc.departments.map(d => [d.id, d.name]), sc.activeDeptId]);
    if (key === headKey) return;
    headKey = key;
    setText(lead, sc.lead);
    keepFocus(actions, () => {
      const kids = [];
      if (sc.departments.length >= 2) {
        const lab = mk(doc, 'label', 'cmenu-dept');
        lab.append(mk(doc, 'span', '', T.dept));
        const sel = mk(doc, 'select', 'cmenu-dept-sel');
        sel.dataset.fid = 'dept';
        for (const d of sc.departments) { const o = mk(doc, 'option', '', d.name); o.setAttribute('value', d.id); if (d.id === sc.activeDeptId) o.setAttribute('selected', ''); sel.append(o); }
        sel.value = sc.activeDeptId || '';
        lab.append(sel);
        kids.push(lab);
      }
      if (!sc.edit) kids.push(btn(doc, 'cmenu-btn', T.edit, { 'data-cmenu': 'edit', 'data-fid': 'edit' }));
      else if (sc.count > 0) {
        kids.push(btn(doc, 'cmenu-text', T.clear, { 'data-cmenu': 'clear', 'data-fid': 'clear' }));
        kids.push(btn(doc, 'cmenu-btn cmenu-primary', T.done, { 'data-cmenu': 'done', 'data-fid': 'done' }));
      } else kids.push(btn(doc, 'cmenu-btn', T.pick, { 'data-cmenu': 'pick', 'data-fid': 'pick' }));
      actions.replaceChildren(...kids);
    }, () => actions.querySelector('[data-fid="done"], [data-fid="edit"], [data-fid="pick"]') || input);
  }

  function renderRows(sc) {
    const key = JSON.stringify(sc.items.map(it => [it.key, it.no, it.label, it.line, it.word, it.tone, it.value, it.unit, it.groupLabel]));
    if (key === rowsKey) return;
    rowsKey = key;
    keepFocus(rows, () => {
      rows.replaceChildren(...sc.items.map(it => {
        const li = mk(doc, 'li', 'cmenu-li');
        const b = btn(doc, 'cmenu-row', null, { 'data-cmenu': 'open', 'data-key': it.key, 'data-fid': 'row:' + it.key, 'data-tone': it.tone });
        const no = mk(doc, 'span', 'cmenu-no', it.no);
        no.setAttribute('aria-hidden', 'true');
        const mid = mk(doc, 'span', 'cmenu-mid');
        mid.append(mk(doc, 'span', 'cmenu-t', it.label), mk(doc, 'span', 'cmenu-line', it.line));
        const end = mk(doc, 'span', 'cmenu-end');
        if (it.value) { const v = mk(doc, 'span', 'cmenu-val'); v.append(mk(doc, 'b', '', it.value), mk(doc, 'small', '', it.unit)); end.append(v); }
        const meta = mk(doc, 'span', 'cmenu-meta');
        meta.append(mk(doc, 'span', 'cmenu-group', it.groupLabel));
        if (it.word) meta.append(mk(doc, 'span', 'cmenu-word', it.word));
        end.append(meta);
        const chev = mk(doc, 'span', 'cmenu-chev', '›');
        chev.setAttribute('aria-hidden', 'true');
        b.append(no, mid, end, chev);
        // 낭독은 이름, 한 줄, 상태 차례다
        b.setAttribute('aria-label', [it.label, it.line, it.value ? it.value + it.unit : '', it.word].filter(Boolean).join(', '));
        li.append(b);
        return li;
      }));
    }, () => rows.querySelector('.cmenu-row') || title);
  }

  function renderOrder(sc) {
    setText(chosenN, `${sc.count}개`);
    hint.hidden = sc.count > 0;
    order.hidden = sc.count === 0;
    const key = JSON.stringify(sc.items.map(it => [it.key, it.label, it.groupLabel]));
    if (key === orderKey) return;
    orderKey = key;
    const last = sc.items.length - 1;
    // ×로 항목을 뺀 뒤 같은 자리(없으면 마지막) 항목의 ×로 초점을 옮기기 위해 다시 그리기 전 인덱스를 기억한다(Fable CA4)
    const rmBefore = [...order.querySelectorAll('.cmenu-rm')].indexOf(doc.activeElement);
    keepFocus(order, () => {
      order.replaceChildren(...sc.items.map((it, i) => {
        const li = mk(doc, 'li', 'cmenu-orow');
        li.dataset.key = it.key;
        li.setAttribute('draggable', 'true');
        const grip = mk(doc, 'span', 'cmenu-grip');
        grip.setAttribute('aria-hidden', 'true');
        grip.dataset.grip = it.key;
        const no = mk(doc, 'span', 'cmenu-no', String(i + 1).padStart(2, '0'));
        no.setAttribute('aria-hidden', 'true');
        const name = mk(doc, 'span', 'cmenu-t', it.label);
        const grp = mk(doc, 'span', 'cmenu-g', it.groupLabel);
        const ctl = mk(doc, 'span', 'cmenu-ctl');
        const up = btn(doc, 'cmenu-ic', '↑', { 'data-cmenu': 'up', 'data-key': it.key, 'data-fid': 'up:' + it.key, 'aria-label': T.up });
        const down = btn(doc, 'cmenu-ic', '↓', { 'data-cmenu': 'down', 'data-key': it.key, 'data-fid': 'down:' + it.key, 'aria-label': T.down });
        const rm = btn(doc, 'cmenu-ic cmenu-rm', '×', { 'data-cmenu': 'remove', 'data-key': it.key, 'data-fid': 'rm:' + it.key, 'aria-label': T.remove });
        up.disabled = i === 0;
        down.disabled = i === last;
        // 같은 이름의 단추가 여럿이라 어느 항목의 단추인지 함께 읽는다
        for (const b of [up, down, rm]) b.setAttribute('aria-describedby', 'solio-cmenu-o-' + it.key);
        name.id = 'solio-cmenu-o-' + it.key;
        ctl.append(up, down, rm);
        li.append(grip, no, name, grp, ctl);
        return li;
      }));
    }, had => {
      // 뺀 항목의 ×를 누른 뒤에는 같은 자리의 다음 항목 ×(끝이면 마지막 ×), 남은 항목이 없으면 찾기 칸으로 간다(Fable CA4)
      if (had.startsWith('rm:')) {
        const rms = [...order.querySelectorAll('.cmenu-rm')];
        return rms[Math.min(Math.max(0, rmBefore), rms.length - 1)] || input;
      }
      return order.querySelector('button:not([disabled])') || input;
    });
  }

  function renderPick(sc) {
    const p = customMenuPicker(sc.saved, sc.can, query);
    const key = JSON.stringify([query, p.groups.map(g => [g.key, g.items.map(i => [i.key, i.selected])])]);
    none.hidden = !p.empty;
    if (key === pickKey) return;
    pickKey = key;
    keepFocus(groups, () => {
      groups.replaceChildren(...p.groups.map(g => {
        const box = mk(doc, 'div', 'cmenu-group-box');
        const h = mk(doc, 'h3', 'cmenu-gh', g.label);
        h.id = 'solio-cmenu-g-' + g.key;
        const ul = mk(doc, 'ul', 'cmenu-plist');
        ul.setAttribute('aria-labelledby', h.id);
        ul.append(...g.items.map(i => {
          const li = mk(doc, 'li', 'cmenu-pli');
          const b = btn(doc, 'cmenu-prow' + (i.selected ? ' on' : ''), null, { 'data-cmenu': 'toggle', 'data-key': i.key, 'data-fid': 'pick:' + i.key, 'aria-pressed': String(i.selected) });
          const mid = mk(doc, 'span', 'cmenu-mid');
          mid.append(mk(doc, 'span', 'cmenu-t', i.label), mk(doc, 'span', 'cmenu-d', i.desc));
          const state = mk(doc, 'span', 'cmenu-state');
          const mark = mk(doc, 'span', 'cmenu-check', i.selected ? '✓' : '+');
          mark.setAttribute('aria-hidden', 'true');
          state.append(mark, mk(doc, 'span', 'cmenu-state-t', i.selected ? T.selected : T.add));
          b.append(mid, state);
          li.append(b);
          return li;
        }));
        box.append(h, ul);
        return box;
      }));
    }, () => input);
  }

  function render(sc) {
    scene = sc && sc.visible ? sc : null;
    if (!scene) {
      root.hidden = true;
      rowsKey = ''; orderKey = ''; pickKey = '';
      if (query || input.value) { query = ''; input.value = ''; }
      drag = null;
      return;
    }
    const wasEdit = root.dataset.mode === 'edit';
    const focusInView = !wasEdit && scene.edit && doc.activeElement && viewBox.contains(doc.activeElement);
    root.hidden = false;
    root.dataset.mode = scene.edit ? 'edit' : 'view';
    renderHead(scene);
    setText(err, scene.error || '');
    err.hidden = !scene.error;
    viewBox.hidden = scene.edit;
    editBox.hidden = !scene.edit;
    if (scene.edit) { renderOrder(scene); renderPick(scene); rowsKey = ''; }
    else { renderRows(scene); orderKey = ''; pickKey = ''; if (query) { query = ''; input.value = ''; } }
    // 목록 아래 「목록 편집」 링크(viewBox)로 편집에 들어가면 숨겨진 링크에서 초점이 빠지지 않게 안전한 단추로 옮긴다(Fable CA2)
    if (focusInView) {
      const next = actions.querySelector('[data-fid="done"], [data-fid="pick"]') || input;
      try { next?.focus?.({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ }
    }
  }

  /* ── 누르기 ── */
  const onClick = event => {
    const b = event.target?.closest?.('[data-cmenu]');
    if (!b || !root.contains(b) || b.disabled || !scene) return;
    const act = b.dataset.cmenu, key = b.dataset.key || '';
    switch (act) {
      case 'open': send({ act: 'open', key }); break;
      case 'edit': send({ act: 'edit' }); break;
      case 'done': send({ act: 'done' }); break;
      case 'clear': send({ act: 'clear' }); break;
      case 'palette': send({ act: 'palette' }); break;
      case 'pick': try { input.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ } break;
      case 'toggle': send({ act: 'toggle', key }); break;
      case 'remove': send({ act: 'remove', key }); break;
      case 'up': send({ act: 'move', key, delta: -1 }); break;
      case 'down': send({ act: 'move', key, delta: 1 }); break;
      default: return;
    }
  };
  const onChange = event => {
    const t = event.target;
    if (t?.classList?.contains('cmenu-dept-sel')) send({ act: 'dept', id: String(t.value || '') });
  };
  const onInput = event => {
    if (event.target !== input) return;
    query = String(input.value || '');
    if (scene?.edit) renderPick(scene);
  };
  /* 자판: 보기의 행은 ↑ · ↓로 옮겨 다니고 Home · End로 끝까지 간다. 찾기 칸의 Esc는 글을 비운다(비었으면 위로 넘긴다) */
  const onKey = event => {
    const t = event.target;
    if (t === input && event.key === 'Escape') {
      if (input.value) { input.value = ''; query = ''; if (scene?.edit) renderPick(scene); event.preventDefault(); event.stopPropagation(); }
      return;
    }
    const row = t?.closest?.('.cmenu-row');
    if (row && rows.contains(row) && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      const list = [...rows.querySelectorAll('.cmenu-row')], i = list.indexOf(row);
      const to = event.key === 'Home' ? 0 : event.key === 'End' ? list.length - 1 : Math.max(0, Math.min(list.length - 1, i + (event.key === 'ArrowDown' ? 1 : -1)));
      event.preventDefault();
      try { list[to]?.focus({ preventScroll: false }); } catch { /* 초점은 사람이 옮길 수 있다 */ }
      return;
    }
    // 편집 목록의 고르기 행도 ↑ · ↓로 옮겨 다닌다
    const prow = t?.closest?.('.cmenu-prow');
    if (prow && groups.contains(prow) && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      const list = [...groups.querySelectorAll('.cmenu-prow')], i = list.indexOf(prow);
      const to = Math.max(0, Math.min(list.length - 1, i + (event.key === 'ArrowDown' ? 1 : -1)));
      event.preventDefault();
      try { list[to]?.focus({ preventScroll: false }); } catch { /* 초점은 사람이 옮길 수 있다 */ }
    }
  };

  /* ── 끌어 놓기: 마우스는 HTML 끌어 놓기, 손가락과 펜은 손잡이의 포인터 끌기 ── */
  let drag = null;
  const orderRows = () => [...order.querySelectorAll('.cmenu-orow')];
  // 행 경계 슬롯(0 .. n): 행 i의 상단 절반이면 i 앞, 마지막 행 하단 절반이면 맨 끝(n)
  function dropSlot(y) {
    const list = orderRows();
    for (let i = 0; i < list.length; i++) { const r = list[i].getBoundingClientRect(); if (y < r.top + r.height / 2) return i; }
    return list.length;
  }
  function mark(slot) {
    const list = orderRows();
    const from = drag ? list.findIndex(li => li.dataset.key === drag.key) : -1;
    const same = !drag || from < 0 || !Number.isInteger(slot) || slot === from || slot === from + 1;
    for (const [i, li] of list.entries()) {
      li.classList.toggle('cmenu-drop', !same && slot < list.length && i === slot);
      li.classList.toggle('cmenu-drop-end', !same && slot === list.length && i === list.length - 1);
    }
  }
  function finish(slot) {
    const d = drag;
    drag = null;
    for (const li of orderRows()) li.classList.remove('cmenu-drop', 'cmenu-drop-end', 'cmenu-dragging');
    if (!d || !Number.isInteger(slot)) return;
    const list = orderRows(), from = list.findIndex(li => li.dataset.key === d.key);
    if (from < 0 || slot === from || slot === from + 1) return;
    const to = slot > from ? slot - 1 : slot;
    if (to < 0 || to >= list.length || to === from) return;
    send({ act: 'reorder', key: d.key, to });
  }
  const onDragStart = event => {
    const li = event.target?.closest?.('.cmenu-orow');
    if (!li || !order.contains(li)) return;
    drag = { key: li.dataset.key, slot: null };
    li.classList.add('cmenu-dragging');
    try { event.dataTransfer?.setData?.('text/plain', li.dataset.key); if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'; } catch { /* 고르기만 막힌다 */ }
  };
  const onDragOver = event => {
    if (!drag) return;
    event.preventDefault();
    drag.slot = dropSlot(event.clientY);
    mark(drag.slot);
  };
  const onDrop = event => { if (!drag) return; event.preventDefault(); finish(Number.isInteger(drag.slot) ? drag.slot : dropSlot(event.clientY)); };
  const onDragEnd = () => { if (drag) finish(null); };
  const onPointerDown = event => {
    const g = event.target?.closest?.('[data-grip]');
    if (!g || !order.contains(g) || event.pointerType === 'mouse') return;
    drag = { key: g.dataset.grip, slot: null, id: event.pointerId };
    g.closest('.cmenu-orow')?.classList.add('cmenu-dragging');
    try { g.setPointerCapture?.(event.pointerId); } catch { /* 잡지 못해도 움직임은 받는다 */ }
    event.preventDefault();
  };
  const onPointerMove = event => { if (!drag || drag.id !== event.pointerId) return; drag.slot = dropSlot(event.clientY); mark(drag.slot); };
  const onPointerUp = event => { if (!drag || drag.id !== event.pointerId) return; finish(drag.slot); };
  const onPointerCancel = event => { if (drag && drag.id === event.pointerId) finish(null); };

  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('input', onInput);
  root.addEventListener('keydown', onKey);
  order.addEventListener('dragstart', onDragStart);
  order.addEventListener('dragover', onDragOver);
  order.addEventListener('drop', onDrop);
  order.addEventListener('dragend', onDragEnd);
  order.addEventListener('pointerdown', onPointerDown);
  order.addEventListener('pointermove', onPointerMove);
  order.addEventListener('pointerup', onPointerUp);
  order.addEventListener('pointercancel', onPointerCancel);
  void reduced;

  return {
    render,
    /* 제목에 초점을 둔다(머리의 「커스텀」을 펼침이나 편집 완료로 열었을 때) */
    focusTitle() { if (root.hidden || host.hidden) return false; try { title.focus({ preventScroll: true }); } catch { return false; } return doc.activeElement === title; },
    title: () => title,
    dispose() {
      root.removeEventListener('click', onClick);
      root.removeEventListener('change', onChange);
      root.removeEventListener('input', onInput);
      root.removeEventListener('keydown', onKey);
      for (const [t, fn] of [['dragstart', onDragStart], ['dragover', onDragOver], ['drop', onDrop], ['dragend', onDragEnd], ['pointerdown', onPointerDown], ['pointermove', onPointerMove], ['pointerup', onPointerUp], ['pointercancel', onPointerCancel]]) order.removeEventListener(t, fn);
      host.replaceChildren();
    },
  };
}
