/* 솔리오 「오늘」 첫 화면의 그리기(2026-12-13 메뉴 정리 1단계, docs/SHIFT/솔리오_메뉴정리_구현설계_20261213.md 3-2절 · 3-3절).
   장면은 solio-today-oneclick.mjs의 buildTodayOneclick이 짓고, 이 모듈은 그리기와 누름만 맡는다.
   짜임은 승인 시안(docs/디자인/솔리오_오늘원클릭_20261212/_원고.html)을 그대로 옮긴다:
   왼쪽은 날짜, 가는 300과 굵은 700의 두 줄 문장, 한 줄 부연, 솔리오 노랑 주 단추 하나와 2px 진행 줄, 끝난 뒤에는 직접 챙길 것.
   오른쪽은 회색 작은 머리말, 한 줄 안내, 1px 선으로만 나뉜 네 묶음. 아래는 세 자리. 묶음을 누르면 그 묶음의 줄이 옆 시트로 열린다.
   노랑은 누르기 전에는 주 단추, 끝난 뒤에는 1순위의 첫 단추 하나에만 쓴다. 카드 상자, 알약, 글로우, 밑줄은 쓰지 않는다.
   send({ act: 'sweep' })은 오늘 회차, send({ act: 'run', run })은 그 줄이 여는 곳, send({ act: 'sheet', key })는 묶음 시트(같은 열쇠면 닫힘),
   send({ act: 'sheet', key: 'close' })는 시트 닫기다. 화면 글에는 가운뎃점, 줄표를 쓰지 않는다 */

function mk(doc, tag, cls, txt) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (txt !== undefined && txt !== null) n.textContent = txt;
  return n;
}
const setText = (n, t) => { const v = t || ''; if (n && n.textContent !== v) n.textContent = v; };
const setAttr = (n, k, v) => { if (n && n.getAttribute(k) !== v) n.setAttribute(k, v); };
const setHidden = (n, h) => { if (n && n.hidden !== h) n.hidden = h; };
/* 오른쪽 꺾쇠. 마크업 문자열 없이 요소로 짓는다(장면의 글이 마크업이 될 길을 두지 않는다) */
function chevNode(doc) {
  const s = mk(doc, 'span', 'td-chev');
  s.setAttribute('aria-hidden', 'true');
  if (typeof doc.createElementNS !== 'function') return s;
  const NS = 'http://www.w3.org/2000/svg', svg = doc.createElementNS(NS, 'svg'), path = doc.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 7 12'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  path.setAttribute('d', 'M1 1l5 5-5 5');
  svg.append(path);
  s.append(svg);
  return s;
}

/* sheetHost: 묶음 시트를 붙일 자리(앱 층). 오늘 방은 스크롤되는 칸이라 시트가 함께 밀리지 않게 바깥에 둔다. 없으면 오늘 방 안에 붙인다 */
/* 그 자리에서 끝내는 단추와 그 결과(메뉴 정리 2단계 4-1절). 카드와 묶음 시트의 줄이 같이 쓴다.
   btn: 단추(하는 중이면 누를 수 없음 표시), tail: 켜기 안내, 결과 한 줄, 실패 때 여는 곳 */
function fixNodes(doc, key, f, cls) {
  const out = { btn: null, tail: [] };
  if (!f) return out;
  if (f.label && !f.consent) {
    const b = mk(doc, 'button', cls + (f.busy ? ' busy' : ''), f.label);
    b.type = 'button';
    b.dataset.tdFix = key;
    if (f.busy) { b.setAttribute('aria-disabled', 'true'); b.setAttribute('aria-busy', 'true'); }
    out.btn = b;
  }
  if (f.consent) {
    const c = f.consent, box = mk(doc, 'div', 'td-consent');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', c.listTitle || c.head);
    if (c.again) box.append(mk(doc, 'p', 'c-again', c.again));
    box.append(mk(doc, 'p', 'c-head', c.head));
    if (c.list.length) {
      box.append(mk(doc, 'p', 'c-lt', c.listTitle));
      const ul = mk(doc, 'ul', 'c-list');
      for (const x of c.list) ul.append(mk(doc, 'li', '', x));
      box.append(ul);
    }
    if (c.market) box.append(mk(doc, 'p', 'c-market', c.market));
    const row = mk(doc, 'div', 'c-btns');
    const ok = mk(doc, 'button', 'c-ok', c.confirm);
    ok.type = 'button';
    ok.dataset.tdFixConfirm = key;
    row.append(ok);
    if (c.cancel) { const no = mk(doc, 'button', 'c-no', c.cancel); no.type = 'button'; no.dataset.tdFixCancel = key; row.append(no); }
    box.append(row);
    out.tail.push(box);
  }
  if (f.note) {
    const n = mk(doc, 'p', 'td-fix-note' + (f.fail ? ' fail' : ''), f.note);
    n.setAttribute('role', 'status');
    out.tail.push(n);
  }
  if (f.failOpen && f.failLabel) {
    const b = mk(doc, 'button', 'td-fix-open', f.failLabel);
    b.type = 'button';
    b.dataset.tdFixopen = key;
    out.tail.push(b);
  }
  return out;
}
const fixSig = f => (f ? [f.id, f.label, f.busy, f.note, f.fail, f.failOpen || null, f.failLabel, f.consent || null] : null);
/* 다시 그린 뒤 초점을 둘 곳. 켜기를 누르면 안내의 「이대로 켜기」로, 안내를 닫거나 켜면 그 줄의 단추로, 단추가 없어지면 그 줄의 여는 단추로 간다 */
function refocusOf(box, fa) {
  if (!fa || !box.contains(fa) || !fa.dataset) return null;
  const d = fa.dataset;
  const key = d.tdPick || d.tdRow || d.tdFix || d.tdFixConfirm || d.tdFixCancel || d.tdFixopen;
  if (!key) return null;
  const order = d.tdFix ? ['data-td-fix-confirm', 'data-td-fix', 'data-td-pick', 'data-td-row']
    // 안내가 그대로 남은 채 다시 그리면 누르던 단추에 그대로 둔다. 「닫기」에 있던 초점은 「이대로 켜기」로 옮기지 않는다(GPT 화면 검수 GE1)
    : d.tdFixCancel ? ['data-td-fix-cancel', 'data-td-fix', 'data-td-fixopen', 'data-td-pick', 'data-td-row']
      : d.tdFixConfirm ? ['data-td-fix-confirm', 'data-td-fix', 'data-td-fixopen', 'data-td-pick', 'data-td-row']
      : d.tdFixopen ? ['data-td-fixopen', 'data-td-fix', 'data-td-pick', 'data-td-row'] : d.tdPick ? ['data-td-pick'] : ['data-td-row'];
  return () => {
    for (const a of order) {
      const el = box.querySelector(`[${a}="${key}"]`);
      if (el) { try { el.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ } return; }
    }
  };
}

/* onSweepDone({ warnCount }): 회차가 실제로 끝난 순간(running에서 done으로 넘어간 한 번)에만 부른다. 첫 그리기가 이미 done이거나 같은 done을 다시 그릴 때는 부르지 않는다.
   움직임을 줄인 설정이어도 부른다(완료 소리는 소리 설정이 정하고, 눈길은 받는 쪽이 줄인 설정을 따른다) */
export function createTodayOneclickView(host, send, doc, { reduced = () => false, sheetHost = null, onSweepDone = null } = {}) {
  if (!host || !doc) return { render() {}, focusHead() {}, focusGroup() { return false; }, sheetHead() { return null; }, title() { return null; }, setSweepDone() {}, dispose() {} };
  let sweepDone = typeof onSweepDone === 'function' ? onSweepDone : null;
  host.replaceChildren();
  const td = mk(doc, 'div', 'td');
  td.dataset.td = '';

  /* ── 왼쪽 ── */
  const main = mk(doc, 'div', 'td-main');
  const left = mk(doc, 'section', 'td-left');
  left.setAttribute('aria-labelledby', 'orb-td-say');
  const date = mk(doc, 'p', 'td-date');
  const say = mk(doc, 'h1', 'td-say');
  say.id = 'orb-td-say';
  say.tabIndex = -1;
  // 컨트롤러의 focus('oneclick')는 이 제목으로 온다(orb-face-view targetFor)
  say.dataset.ocTitle = '';
  const l1 = mk(doc, 'span', 'l1'), l2 = mk(doc, 'span', 'l2');
  say.append(l1, l2);
  const sub = mk(doc, 'p', 'td-sub');
  const act = mk(doc, 'div', 'td-act');
  const go = mk(doc, 'button', 'td-go');
  go.type = 'button';
  go.dataset.tdGo = '';
  const goT = mk(doc, 'span', 'td-go-t'), goArrow = mk(doc, 'i', 'td-go-a', '→');
  goArrow.setAttribute('aria-hidden', 'true');
  go.append(goT, goArrow);
  const bar = mk(doc, 'div', 'td-bar');
  bar.setAttribute('aria-hidden', 'true');
  const barFill = mk(doc, 'i');
  bar.append(barFill);
  const first = mk(doc, 'button', 'td-first');
  first.type = 'button';
  first.dataset.tdFirstrun = '';
  const firstT = mk(doc, 'span');
  first.append(firstT, chevNode(doc));
  act.append(go, bar, first);
  // 매일 정한 시각 점검의 한 줄과 설정 곁방의 그 줄을 여는 글 단추(메뉴 정리 2단계 2절)
  const sched = mk(doc, 'p', 'td-sched');
  const schedT = mk(doc, 'span', 'td-sched-t');
  const schedB = mk(doc, 'button', 'td-sched-b', '시각 바꾸기');
  schedB.type = 'button';
  schedB.dataset.tdSched = '';
  sched.append(schedT, schedB);
  const note = mk(doc, 'p', 'td-note');
  note.setAttribute('role', 'status');
  const pick = mk(doc, 'div', 'td-pick');
  pick.setAttribute('role', 'region');
  pick.setAttribute('aria-label', '직접 챙길 것');
  const pickList = mk(doc, 'div', 'td-pick-list');
  const pickMore = mk(doc, 'p', 'td-pick-more');
  pick.append(pickList, pickMore);
  left.append(date, say, sub, act, sched, note, pick);

  /* ── 오른쪽 ── */
  const right = mk(doc, 'section', 'td-right');
  right.setAttribute('aria-labelledby', 'orb-td-rhead');
  const rhead = mk(doc, 'div', 'td-rhead');
  const rh = mk(doc, 'h2', '');
  rh.id = 'orb-td-rhead';
  const rn = mk(doc, 'span', 'td-n');
  const again = mk(doc, 'button', 'td-again');
  again.type = 'button';
  again.dataset.tdAgain = '';
  rhead.append(rh, rn, again);
  const chief = mk(doc, 'p', 'td-chief');
  chief.setAttribute('role', 'status');
  chief.setAttribute('aria-live', 'polite');
  const groups = mk(doc, 'ul', 'td-groups');
  groups.setAttribute('aria-label', '점검하는 묶음');
  const opsBtn = mk(doc, 'button', 'td-business');
  opsBtn.type = 'button';
  const opsTitle = mk(doc, 'span', 'td-business-title');
  setText(opsTitle, '사업 점검');
  const opsMeta = mk(doc, 'span', 'td-business-meta');
  const opsArrow = mk(doc, 'span', 'td-business-arrow');
  opsArrow.setAttribute?.('aria-hidden', 'true');
  setText(opsArrow, '›');
  opsBtn.append(opsTitle, opsMeta, opsArrow);
  setHidden(opsBtn, true);
  opsBtn.addEventListener('click', () => send({ act: 'ops' }));
  right.append(rhead, chief, opsBtn, groups);

  /* ── 아래 세 자리 ── */
  const spots = mk(doc, 'nav', 'td-spots');
  spots.setAttribute('aria-label', '내 AI 세팅과 만들기');
  const spotsL = mk(doc, 'div', 'td-spots-l'), spotsR = mk(doc, 'div', 'td-spots-r');
  spots.append(spotsL, spotsR);
  main.append(left, right, spots);

  /* ── 묶음 시트 ── */
  const sheet = mk(doc, 'aside', 'td-sheet');
  sheet.id = 'orb-td-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'false');
  sheet.setAttribute('aria-labelledby', 'orb-td-sheet-h');
  sheet.hidden = true;
  const sx = mk(doc, 'button', 's-x', '닫기');
  sx.type = 'button';
  sx.dataset.tdSheetClose = '';
  const sh = mk(doc, 'h3', '');
  sh.id = 'orb-td-sheet-h';
  sh.tabIndex = -1;
  const slead = mk(doc, 'p', 's-lead');
  const sh4 = mk(doc, 'h4', '');
  const srows = mk(doc, 'ul', 's-rows');
  sheet.append(sx, sh, slead, sh4, srows);

  td.append(main);
  host.append(td);
  (sheetHost || td).append(sheet);

  let scene = null, pickKey = '', groupKey = '', spotKey = '', sheetKey = '', lastPhase = null;
  const runs = new Map();
  const motionOff = () => { try { return reduced() === true; } catch { return false; } };
  /* 점검이 끝난 순간의 한 번짜리 전환(2026-12-15). data-just-done이 선 동안만 CSS가 움직이고, 시간이 지나면 지워 남는 모양이 없다 */
  const DONE_MS = 720, SHEET_ENTER_MS = 360;
  let doneAnimTimer = 0, sheetEnterTimer = 0;
  function clearDoneAnim() {
    if (doneAnimTimer) { clearTimeout(doneAnimTimer); doneAnimTimer = 0; }
    if (td.dataset.justDone !== undefined) delete td.dataset.justDone;
  }
  function playDoneAnim() {
    clearDoneAnim();
    void td.offsetWidth;
    td.dataset.justDone = '1';
    doneAnimTimer = setTimeout(() => { doneAnimTimer = 0; if (td.dataset.justDone !== undefined) delete td.dataset.justDone; }, DONE_MS);
  }
  /* 시트가 막 열렸을 때 줄들이 차례로 자리 잡게 data-sheet-enter를 잠깐 세운다. 닫히거나 거둘 때 바로 지운다 */
  function clearSheetEnter() {
    if (sheetEnterTimer) { clearTimeout(sheetEnterTimer); sheetEnterTimer = 0; }
    if (sheet.dataset.sheetEnter !== undefined) delete sheet.dataset.sheetEnter;
  }

  const fixRuns = (k, f) => {
    if (!f) return;
    if (f.label && !f.busy) runs.set('fix:' + k, f.id);
    if (f.consent) runs.set('fix:' + k, f.id);
    if (f.failOpen) runs.set('fixopen:' + k, f.failOpen);
  };
  function paintPicks(sc) {
    const list = sc.phase === 'done' ? sc.picks || [] : [];
    const key = JSON.stringify(list.map(p => [p.key, p.rank, p.word, p.count, p.title, p.line, p.label, p.open || null, p.group, fixSig(p.fix)]));
    for (const p of list) { runs.set('pick:' + p.key, p.open ? { kind: 'run', run: p.open } : { kind: 'sheet', key: p.group }); fixRuns(p.key, p.fix); }
    if (key === pickKey) return;
    const back = refocusOf(pickList, doc.activeElement);
    pickKey = key;
    pickList.replaceChildren(...list.map((p, i) => {
      const item = mk(doc, 'div', 'p-item' + (i === 0 ? ' first' : ''));
      const meta = mk(doc, 'p', 'p-meta');
      meta.append(mk(doc, 'b', '', p.rank), mk(doc, 'span', '', [p.word, p.count].filter(Boolean).join(', ')));
      const t = mk(doc, 'p', 'p-t', p.title);
      const d = mk(doc, 'p', 'p-d', p.line);
      if (!p.line) d.hidden = true;
      const btns = mk(doc, 'div', 'p-btns');
      // 그 자리에서 끝내는 단추가 있으면 그것이 먼저이고, 여는 단추는 테두리만 있는 둘째 단추가 된다
      const fx = fixNodes(doc, p.key, p.fix, 'p-fix');
      const b = mk(doc, 'button', 'p-main' + (fx.btn || p.fix?.consent ? ' sub' : ''), p.label);
      b.type = 'button';
      b.dataset.tdPick = p.key;
      if (fx.btn) btns.append(fx.btn);
      btns.append(b);
      if (p.setup) item.classList.add('setup');
      item.append(meta, t, d, btns, ...fx.tail);
      return item;
    }));
    back?.();
  }

  function paintGroups(sc) {
    const open = sc.sheet || null;
    // 시트를 여닫는 것은 목록을 다시 짓지 않는다. 같은 단추에 펼침 표시만 바꿔 초점과 낭독 위치가 그대로 남는다
    const expand = () => { for (const b of groups.querySelectorAll('[data-td-group]')) setAttr(b, 'aria-expanded', String(open === b.dataset.tdGroup)); };
    const key = JSON.stringify([sc.phase, (sc.groups || []).map(g => [g.key, g.name, g.state, g.st, g.line, g.warn])]);
    if (key === groupKey) { expand(); return; }
    const fa = doc.activeElement, had = fa && groups.contains(fa) ? fa.dataset.tdGroup : null;
    groupKey = key;
    groups.replaceChildren(...(sc.groups || []).map(g => {
      const li = mk(doc, 'li', '');
      const b = mk(doc, 'button', 'g-btn');
      b.type = 'button';
      b.dataset.tdGroup = g.key;
      b.dataset.state = g.state || '';
      b.setAttribute('aria-controls', 'orb-td-sheet');
      const top = mk(doc, 'span', 'g-top');
      const st = mk(doc, 'span', 'g-st' + (g.state === 'run' ? ' go' : g.state === 'done' && g.warn ? ' pick' : ''));
      if (g.st) st.append(mk(doc, 'span', '', g.st));
      st.append(chevNode(doc));
      top.append(mk(doc, 'b', '', g.name), st);
      b.append(top, mk(doc, 'span', 'g-line', g.line));
      b.setAttribute('aria-label', [g.name, g.st, g.line].filter(Boolean).join(', '));
      li.append(b);
      return li;
    }));
    expand();
    if (had) groups.querySelector(`[data-td-group="${had}"]`)?.focus?.({ preventScroll: true });
  }

  function paintSpots(sc) {
    const list = sc.spots || [];
    const key = JSON.stringify(list.map(s => [s.key, s.label, s.line, s.run]));
    for (const s of list) runs.set('spot:' + s.key, { kind: 'run', run: s.run });
    if (key === spotKey) return;
    spotKey = key;
    const node = s => {
      const b = mk(doc, 'button', 'td-spot');
      b.type = 'button';
      b.dataset.tdSpot = s.key;
      const t = mk(doc, 'b', '', s.label);
      t.append(chevNode(doc));
      b.append(t, mk(doc, 'span', '', s.line));
      return b;
    };
    // 왼쪽 단 아래에는 내 AI 세팅과 가게 숏폼, 오른쪽 단 아래에는 사업계획서(시안의 같은 축)
    spotsL.replaceChildren(...list.filter(s => s.key !== 'bizplan').map(node));
    spotsR.replaceChildren(...list.filter(s => s.key === 'bizplan').map(node));
    spots.classList.toggle('one', list.filter(s => s.key !== 'bizplan').length < 2);
  }

  function paintSheet(sc) {
    const g = sc.sheet ? (sc.groups || []).find(x => x.key === sc.sheet) : null;
    const key = g ? JSON.stringify([g.key, g.name, g.lead, sc.phase, g.rows.map(r => [r.key, r.name, r.word, r.value, r.unit, r.line, r.label, r.open || null, fixSig(r.fix)])]) : '';
    if (g) for (const r of g.rows) { if (r.open) runs.set('row:' + r.key, { kind: 'run', run: r.open }); fixRuns(r.key, r.fix); }
    const was = !sheet.hidden;
    setHidden(sheet, !g);
    td.classList.toggle('has-sheet', !!g);
    if (!g) { sheetKey = ''; clearSheetEnter(); return; }
    if (key !== sheetKey) {
      const back = refocusOf(srows, doc.activeElement);
      sheetKey = key;
      setText(sh, g.name);
      setText(slead, g.lead || '');
      setText(sh4, sc.phase === 'done' ? '점검한 것' : '점검할 것');
      srows.replaceChildren(...g.rows.map(r => {
        const li = mk(doc, 'li', 's-row');
        li.dataset.tone = r.tone || '';
        const top = mk(doc, 'div', 's-top');
        top.append(mk(doc, 'b', '', r.name), mk(doc, 'span', 's-word', r.word));
        li.append(top);
        if (r.value) li.append(mk(doc, 'p', 's-val', r.val || r.value));
        if (r.line) li.append(mk(doc, 'p', 's-line', r.line));
        const fx = fixNodes(doc, r.key, r.fix, 's-fix');
        const btns = mk(doc, 'div', 's-btns');
        if (fx.btn) btns.append(fx.btn);
        if (r.open && r.label) {
          const b = mk(doc, 'button', 's-open', r.label);
          b.type = 'button';
          b.dataset.tdRow = r.key;
          btns.append(b);
        }
        if (btns.childNodes.length) li.append(btns);
        li.append(...fx.tail);
        return li;
      }));
      back?.();
    }
    if (!was && !motionOff()) {
      try { sheet.animate?.([{ opacity: 0, transform: 'translateX(14px) scale(.992)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' }); } catch { /* 움직임 없이 선다 */ }
      clearSheetEnter();
      sheet.dataset.sheetEnter = '1';
      sheetEnterTimer = setTimeout(() => { sheetEnterTimer = 0; if (sheet.dataset.sheetEnter !== undefined) delete sheet.dataset.sheetEnter; }, SHEET_ENTER_MS);
    }
  }

  const onClick = event => {
    const t = event.target;
    if (!t || !(host.contains(t) || sheet.contains(t))) return;
    const hit = sel => t.closest?.(sel);
    const stop = () => { event.preventDefault(); event.stopPropagation(); };
    if (hit('[data-td-go]') || hit('[data-td-again]')) {
      stop();
      if (go.getAttribute('aria-disabled') === 'true' && hit('[data-td-go]')) return;
      send({ act: 'sweep' });
      return;
    }
    if (hit('[data-td-sched]')) { stop(); if (scene?.sched?.run) send({ act: 'run', run: scene.sched.run }); return; }
    const fr = hit('[data-td-firstrun]');
    if (fr) { stop(); if (scene?.firstrun?.run) send({ act: 'run', run: scene.firstrun.run }); return; }
    const fx = hit('[data-td-fix]');
    if (fx) {
      stop();
      if (fx.getAttribute('aria-disabled') === 'true') return;
      const id = runs.get('fix:' + fx.dataset.tdFix);
      if (id) send({ act: 'fix', key: fx.dataset.tdFix, id });
      return;
    }
    const fc = hit('[data-td-fix-confirm]') || hit('[data-td-fix-cancel]');
    if (fc) {
      stop();
      const k = fc.dataset.tdFixConfirm || fc.dataset.tdFixCancel, id = runs.get('fix:' + k);
      if (id) send({ act: 'fix', key: k, id, step: fc.dataset.tdFixConfirm ? 'confirm' : 'cancel' });
      return;
    }
    const fo = hit('[data-td-fixopen]');
    if (fo) { stop(); const r = runs.get('fixopen:' + fo.dataset.tdFixopen); if (r) send({ act: 'run', run: r }); return; }
    const pk = hit('[data-td-pick]');
    if (pk) {
      stop();
      const r = runs.get('pick:' + pk.dataset.tdPick);
      if (r?.kind === 'run') send({ act: 'run', run: r.run }); else if (r?.kind === 'sheet' && r.key) send({ act: 'sheet', key: r.key });
      return;
    }
    const gb = hit('[data-td-group]');
    if (gb) { stop(); send({ act: 'sheet', key: gb.dataset.tdGroup }); return; }
    const sp = hit('[data-td-spot]');
    if (sp) { stop(); const r = runs.get('spot:' + sp.dataset.tdSpot); if (r?.run) send({ act: 'run', run: r.run }); return; }
    const row = hit('[data-td-row]');
    if (row) { stop(); const r = runs.get('row:' + row.dataset.tdRow); if (r?.run) send({ act: 'run', run: r.run }); return; }
    if (hit('[data-td-sheet-close]')) { stop(); send({ act: 'sheet', key: 'close' }); return; }
    // 시트가 서 있을 때 시트 밖 빈 곳을 누르면 시트만 닫는다(시안과 같다)
    if (!sheet.hidden && !sheet.contains(t)) { stop(); send({ act: 'sheet', key: 'close' }); }
  };
  const onKey = event => {
    if (event.isComposing || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    const items = [...groups.querySelectorAll('[data-td-group]')];
    const i = items.indexOf(event.target);
    if (i < 0) return;
    event.preventDefault();
    const j = Math.max(0, Math.min(items.length - 1, i + (event.key === 'ArrowDown' ? 1 : -1)));
    items[j]?.focus?.();
  };
  host.addEventListener('click', onClick);
  host.addEventListener('keydown', onKey);
  if (sheetHost) sheet.addEventListener('click', onClick);

  return {
    render(next) {
      scene = next && next.visible ? next : null;
      // 오늘이 숨으면 앱 층에 붙인 시트도 함께 숨는다
      if (!scene) { lastPhase = null; clearDoneAnim(); clearSheetEnter(); setHidden(sheet, true); td.classList.remove('has-sheet'); sheetKey = ''; return; }
      runs.clear();
      const sc = scene;
      td.dataset.phase = sc.phase;
      setText(date, sc.date);
      setText(l1, sc.say?.[0] || '');
      setText(l2, sc.say?.[1] || '');
      setText(sub, sc.sub);
      setHidden(sub, !sc.sub);
      const done = sc.phase === 'done', running = sc.phase === 'running';
      // 끝난 뒤에는 주 단추 상자 대신 직접 챙길 것이 선다. 다시 점검은 오른쪽 머리의 작은 단추다(시안)
      setHidden(act, done);
      setText(goT, sc.cta?.label || '');
      setHidden(goArrow, running);
      setAttr(go, 'aria-disabled', sc.cta?.disabled ? 'true' : 'false');
      go.classList.toggle('busy', !!sc.cta?.busy);
      setHidden(bar, !running);
      barFill.style.width = `${Math.max(0, Math.min(100, Number(sc.percent) || 0))}%`;
      setHidden(first, !sc.firstrun || running);
      setText(firstT, sc.firstrun?.label || '');
      setText(schedT, sc.sched?.line || '');
      setHidden(sched, !sc.sched?.line);
      setHidden(schedB, !sc.sched?.run);
      setText(note, sc.note || '');
      setHidden(note, !sc.note);
      paintPicks(sc);
      setHidden(pick, !(done && (sc.picks || []).length));
      setText(pickMore, sc.moreLine || '');
      setHidden(pickMore, !sc.moreLine);
      setText(rh, sc.head?.title || '');
      setText(rn, sc.head?.count || '');
      setHidden(rn, !sc.head?.count);
      setHidden(again, !done);
      setText(again, done ? sc.cta?.label || '' : '');
      setText(chief, sc.chief);
      // 끝난 뒤 말할 것이 없으면(마지막 점검을 왼쪽 한 줄이 말할 때) 빈 띠로 두지 않는다. 도는 동안에는 자리를 지켜 흔들리지 않는다
      setHidden(chief, done && !sc.chief);
      const opsSummaryText = typeof sc?.ops === 'string' ? sc.ops.trim() : '';
      setHidden(opsBtn, !opsSummaryText);
      setText(opsMeta, opsSummaryText);
      paintGroups(sc);
      paintSpots(sc);
      paintSheet(sc);
      const justDone = lastPhase === 'running' && sc.phase === 'done';
      lastPhase = sc.phase;
      if (justDone) {
        if (!motionOff()) playDoneAnim();
        try { sweepDone?.({ warnCount: (sc.picks || []).length }); } catch { /* 받는 쪽의 일이다 */ }
      }
    },
    focusHead() { try { say.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ } },
    /* 묶음 시트를 닫은 뒤 누른 묶음 줄로 초점을 돌린다 */
    focusGroup(key) {
      const b = groups.querySelector(`[data-td-group="${key}"]`);
      if (!b) return false;
      try { b.focus({ preventScroll: true }); } catch { return false; }
      return doc.activeElement === b;
    },
    sheetHead() { return sheet.hidden ? null : sh; },
    title() { return say; },
    phase() { return lastPhase; },
    /* 만든 뒤에 점검 완료 알림을 붙이거나(함수) 떼는(null) 길. 옵션 onSweepDone과 같은 자리를 쓴다 */
    setSweepDone(fn) { sweepDone = typeof fn === 'function' ? fn : null; },
    dispose() {
      sweepDone = null;
      clearDoneAnim();
      clearSheetEnter();
      host.removeEventListener('click', onClick);
      host.removeEventListener('keydown', onKey);
      if (sheetHost) { sheet.removeEventListener('click', onClick); sheet.remove(); }
    },
  };
}
