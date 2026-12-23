// 곁방과 줄 안쪽(칸, 단추, 계정 관리 오른쪽 칸) 그리기.
// 조립: ../orb-face-view.mjs
import { PLACE_LABEL } from '../solio-places.mjs';

export function installViewRooms(core) {
  const { root, onAction, doc, app, asideBoxes } = core;

  /* ── 방과 줄 안쪽(2단계 둘째 조각 설계 1.3절, 시안 putRows · nodesOf · showRow · holdBox · twice).
     자료 함수(solio-rooms.mjs)가 [종류, …]로 적은 안쪽을 그린다. 계정 이름과 본체 글이 섞이므로 글은 모두 textContent로만 넣는다 ── */
  const FIELD_TYPES = new Set(['password', 'date', 'time', 'email']);
  const cellKeys = new WeakMap(), acted = new WeakMap();
  const rowByKey = (box, key) => [...box.querySelectorAll(':scope > button.row[data-key]')].find(b => b.dataset.key === String(key)) || null;
  const flagsOf = fl => String(fl || '').split(' ').filter(Boolean);
  function renderAsides(name, roomsScene) {
    for (const [key, a] of Object.entries(app.asides)) if (a.room.hidden !== (key !== name)) a.room.hidden = key !== name;
    if (name !== core.lastAside) {
      // 방을 연 자리를 적어 둔다. 닫을 때 초점을 그리로 돌린다(설계 1.3절 「보기」)
      if (name && !core.lastAside) { const a = doc.activeElement; core.asideReturn = a && a !== doc.body && root.contains(a) ? a : null; }
      if (name) { core.closeMores(true, app.asides[name].rows); core.enterRoom(name); }
      else if (core.lastAside) { for (const b of asideBoxes) acted.delete(b); if (core.lastProg) core.enterRoom(core.lastProg); }
      core.lastAside = name;
    }
    if (!name) return;
    const a = app.asides[name], d = roomsScene?.[name];
    if (!d) return;
    core.setText(a.text, d.say);
    core.setText(a.then, d.then);
    putRows(a.rows, d.rows || [], name);
    core.setText(a.foot, d.foot);
    a.act.hidden = !d.act;
    if (d.act) { core.setText(a.act, d.act[0]); a.act.dataset.roomAct = d.act[1]; core.setUnavailable(a.act, flagsOf(d.act[2]).includes('off')); }
    // 머리의 종이색 단추(계정 관리의 「계정 더하기」, 12-02). 방이 내려가도 머리 줄에 붙어 늘 보인다
    if (a.go) { a.go.hidden = !d.go; if (d.go) { core.setText(a.go, d.go[0]); a.go.dataset.roomAct = d.go[1]; } }
    applyRequests(a.rows, name, d);
  }
  /* 컨트롤러의 요청(방을 열 때 열어 둘 줄, 끝난 뒤 접을 줄, 초점을 둘 단추)은 번호마다 한 번만 따른다.
     그 줄이 아직 서지 않았으면 번호를 적지 않는다. 줄이 선 다음 장면에서 따른다 */
  function applyRequests(box, room, d) {
    if (d.closing && core.applied.close[room] !== d.closing.seq) {
      const b = rowByKey(box, d.closing.key), inner = b?.nextElementSibling?.firstElementChild;
      if (b) core.applied.close[room] = d.closing.seq;
      if (inner && core.stale.has(inner)) buildInner(b, inner, core.stale.get(inner).items);
      if (b) core.setMore(b, false);
    }
    if (d.opening && core.applied.open[room] !== d.opening.seq) { const b = rowByKey(box, d.opening.key); if (b) { core.applied.open[room] = d.opening.seq; core.openVis(b, true); showRow(b); } }
    if (d.focus && core.applied.focus[room] !== d.focus.seq && (d.focus.say || rowByKey(box, d.focus.key))) { core.applied.focus[room] = d.focus.seq; focusInRoom(box, room, d.focus); }
  }
  function focusInRoom(box, room, f) {
    if (f.say) { core.focusEl(app.asides[room]?.say); return; }
    const b = rowByKey(box, f.key);
    if (!b) return;
    if (!b.classList.contains('opened')) core.openVis(b, true);
    const inner = b.nextElementSibling?.firstElementChild;
    let t = null;
    if (f.grp) { const g = [...(inner?.querySelectorAll('[data-grp]') || [])].find(x => x.dataset.grp === f.grp); t = g && !g.hidden ? g.querySelector('input,button') : null; }
    else if (f.ask) t = inner?.querySelector('[data-ask-q]') || null;
    else if (f.field) t = fieldEl(inner, f.field);
    else if (f.act) t = actEl(inner, f.act, f.arg);
    core.restoringVis = true;
    try { (t || b).focus?.({ preventScroll: true }); } catch {} finally { core.restoringVis = false; }
  }
  const actEl = (inner, act, arg) => [...(inner?.querySelectorAll('[data-room-act]') || [])].find(x => x.dataset.roomAct === act && (arg === undefined || arg === null || (x.dataset.roomArg || '') === String(arg))) || null;
  const fieldEl = (inner, name) => { const n = [...(inner?.querySelectorAll('[data-f]') || [])].find(x => x.dataset.f === name); return n?.matches?.('input') ? n : n?.querySelector('[aria-pressed="true"]') || n?.querySelector('button') || null; };
  /* 줄 열쇠로 줄을 그린다. 있던 줄은 그 자리에 두고(쓰던 칸과 초점이 남게) 글만 고쳐 쓰고, 없어진 줄은 빼고, 새 줄은 차례에 맞춰 넣는다 */
  function putRows(box, rows, room) {
    const byKey = new Map([...box.querySelectorAll(':scope > button.row[data-key]')].map(b => [b.dataset.key, b]));
    const fa = doc.activeElement, had = fa && box.contains(fa) ? focusInfo(fa) : null;
    const want = new Set(rows.map(r => String(r.key)));
    for (const [k, b] of byKey) if (!want.has(k)) { const m = b.nextElementSibling; if (m?.classList.contains('more')) { for (const t of delTail(m)) t.remove(); core.stale.delete(m.firstElementChild); m.remove(); } b.remove(); byKey.delete(k); }
    let slot = box.querySelector(':scope > button.row[data-key]');
    for (const r of rows) {
      let b = byKey.get(String(r.key)), m = b?.nextElementSibling;
      if (!b) [b, m] = keyRow(r);
      const tail = delTail(m);
      if (b === slot) slot = (tail[tail.length - 1] || m).nextElementSibling;
      else { box.insertBefore(b, slot); box.insertBefore(m, slot); for (const t of tail) box.insertBefore(t, slot); }
      fillKeyRow(b, r, room);
      putDel(b, m, r);
    }
    const now = doc.activeElement;
    if (had && (!now || now === doc.body || !box.contains(now))) restoreFocus(box, had);
    // 위쪽 줄의 높이나 개수가 바뀌면 열린 오른쪽 칸을 그 줄 높이에 다시 세운다(카본 solio-subs-fix-20261203 A4)
    if (room === 'manage') for (const m of box.querySelectorAll(':scope > .more.open')) placePanel(m.previousElementSibling);
  }
  /* 줄 끝 「지우기」(계정 관리, 12-02). 줄 단추 안에 단추를 둘 수 없어 줄 다음 칸에 따로 선다. 안쪽 지우기와 같은 물음(remove)을 보낸다 */
  /* 줄 안쪽(.more) 뒤에 붙은 줄 끝 「지우기」와 그 경고 줄. 줄을 옮기거나 지울 때 함께 다닌다 */
  function delTail(m) {
    const out = [];
    for (let t = m?.nextElementSibling; t && (t.classList.contains('row-del') || t.classList.contains('row-del-warn')); t = t.nextElementSibling) out.push(t);
    return out;
  }
  // 묻는 동안에도 단추는 같은 자리, 같은 글이다. 무엇이 지워지는지와 「한 번 더 누르면 지웁니다」는 그 줄 바로 아래의 보이는 경고 줄이 말한다.
  // 단추 이름은 「○○ 지우기」로 두고 경고 줄을 aria-describedby로 잇는다(설계 검토 solio-subs-fix-20261203 — 칸이 닫힌 채 물어도 경고가 보이게)
  function putDel(b, m, r) {
    let [d, w] = delTail(m);
    if (!r.del) { d?.remove(); w?.remove(); return; }
    if (!d) {
      d = core.el('button', 'quiet row-del');
      d.type = 'button';
      d.dataset.roomAct = 'remove';
      m.after(d);
    }
    if (!w) {
      w = core.el('p', 'row-del-warn');
      w.setAttribute('role', 'status');
      w.id = 'orb-del-' + (++core.liveSeq);
      d.after(w);
      d.setAttribute('aria-describedby', w.id);
    }
    d.dataset.rowKey = b.dataset.key;
    core.setText(d, r.del);
    // 단추를 밝히는 것은 지우기를 묻는 동안뿐이다. 경고 줄에는 줄의 일반 알림(저장했습니다 등)도 서지만 그때 단추는 평소대로 둔다(Fable F2)
    d.classList.toggle('warn', !!r.delArmed);
    core.setText(w, r.delWarn || '');
    const lab = r.delName || (r.nm || '') + ' 지우기';
    if (d.getAttribute('aria-label') !== lab) d.setAttribute('aria-label', lab);
  }
  function keyRow(r) {
    const b = core.el('button', 'row');
    b.type = 'button';
    b.dataset.key = String(r.key);
    b.setAttribute('aria-expanded', 'false');
    const m = core.el('div', 'more'), inner = core.el('div', 'more-in');
    m.setAttribute('aria-hidden', 'true');
    m.inert = true;
    inner.dataset.liveId = 'orb-live-' + (++core.liveSeq);
    // 계정 관리에서는 안쪽이 오른쪽 칸으로 뜬다. 그 칸의 「닫기」다(다른 방에서는 CSS가 숨긴다). 안쪽(.more-in)은 늘 첫째 자식이다
    const x = core.el('button', 'quiet more-x', '닫기');
    x.type = 'button';
    x.dataset.moreClose = '';
    m.append(inner, x);
    return [b, m];
  }
  function fillKeyRow(b, r, room) {
    // pin이면 「펼친 채 고정」: 머리는 누를 수 없는 제목이지만 data-key를 지닌다. 동작의 key 얻기 · 칸 값 모으기 · 초점 찾기가 그대로 돈다
    const fixed = !!r.pin;
    if (b.classList.contains('fixed') !== fixed) {
      b.classList.toggle('fixed', fixed);
      b.nextElementSibling?.classList.toggle('fixed', fixed);
      if (fixed) { b.tabIndex = -1; b.setAttribute('role', 'heading'); b.setAttribute('aria-level', '3'); b.removeAttribute('aria-expanded'); }
      else { b.removeAttribute('tabindex'); b.removeAttribute('role'); b.removeAttribute('aria-level'); b.setAttribute('aria-expanded', String(b.classList.contains('opened'))); }
    }
    b.classList.toggle('now', !!r.now);
    b.classList.toggle('fix', !!r.fix);
    b.classList.toggle('unread', !!r.unread);
    b.classList.toggle('gap', !!r.gap);
    // 서비스 머리(계정 관리, 12-02): 그 줄 위에 CSS가 그린다. 낭독은 줄의 aria-label이 맡는다
    if (r.head) { if (b.dataset.head !== r.head) b.dataset.head = r.head; } else if (b.dataset.head !== undefined) delete b.dataset.head;
    if (r.watch) b.dataset.watch = '1'; else delete b.dataset.watch;
    const label = r.label || [r.nm, r.sub, r.mid, r.val, r.when].filter(Boolean).join(', ');
    if (b.getAttribute('aria-label') !== label) b.setAttribute('aria-label', label);
    // flag가 참이면 이름 옆에 느낌표가 붙는다(사무실의 부서 줄, 구현설계 7절). 낭독 이름(label)이 「새 소식」을 읽는다
    const cells = [['nm', r.nm, r.sub, !!r.flag], ['mid', r.mid], ['val', r.val], ['when', r.when]], ck = JSON.stringify(cells);
    if (cellKeys.get(b) !== ck) {
      cellKeys.set(b, ck);
      b.replaceChildren(...cells.map(([cls, text, sub, flag]) => { const n = core.el('span', cls, text || ''); if (flag) { const f = core.el('i', 'flag', '!'); f.setAttribute('aria-hidden', 'true'); n.append(f); } if (sub) n.append(core.el('small', '', sub)); return n; }));
    }
    const inner = b.nextElementSibling?.firstElementChild;
    if (!inner) return;
    const items = Array.isArray(r.more) ? r.more : [];
    // 같은 글로 실패해 안쪽이 그대로여도 Enter로 누른 일의 끝을 본다
    if (core.moreKeys.get(inner) === JSON.stringify(items)) { if (core.stale.delete(inner)) syncKept(inner, items); queueSettle(b, inner); if (fixed && !b.classList.contains('opened')) core.setMore(b, true); return; }
    // 쓰던 칸에 초점이 있거나 그 안쪽을 누르는 중이면 지금은 다시 짓지 않는다. 1분 장면이 쓰던 글과 누르던 단추를 지우지 않게 한다(설계 1.3절).
    // 다만 칸의 글이 방금 저장되어 새 처음 값으로 돌아왔으면 쓰던 중이 아니다. 바로 다시 지어 저장 뒤의 문장을 보인다(초점은 같은 칸으로 돌아간다)
    const a = doc.activeElement;
    const typing = !!a && inner.contains(a) && !!a.matches?.('input,textarea,select');
    const def = typing && a.dataset?.f ? fieldDefault(items, a.dataset.f) : undefined;
    const savedBack = def === null || (def !== undefined && a.value !== (a.dataset.d ?? '') && def === a.value);
    if ((typing && !savedBack) || (core.pressing && core.pressing !== true && inner.contains(core.pressing))) {
      core.stale.set(inner, { b, items, room });
      syncKept(inner, items);
      return;
    }
    buildInner(b, inner, items);
    if (fixed && !b.classList.contains('opened')) core.setMore(b, true);
  }
  /* 다시 짓기를 미룬 안쪽을 지금 장면에 맞춘다. 칸과 초점은 그대로 두고 알림 줄의 글과 단추를 누를 수 있는지만 고쳐 쓴다.
     칸에서 Enter로 저장해도 「저장했습니다.」가 들리고, 같은 안쪽의 저장 단추가 옛 상태로 막히거나 눌리지 않는다.
     미루는 사이 장면이 처음 지은 것으로 돌아왔을 때도 부른다. 그때도 앞서 고쳐 쓴 글과 단추를 되돌려야 한다 */
  function syncKept(inner, items) {
    const live = items.find(x => Array.isArray(x) && x[0] === 'live'), node = inner.querySelector('.more-live');
    if (live && node) core.setText(node, live[1] || '');
    const buttons = list => list.flatMap(n => [...(n.matches('button') ? [n] : []), ...n.querySelectorAll('button')]).filter(q => q.dataset.roomAct !== undefined || q.dataset.orbAct !== undefined);
    // 같은 동작과 인자의 단추가 여럿이면 놓인 차례로 짝짓는다
    const want = new Map(), idOf = q => JSON.stringify([q.dataset.roomAct, q.dataset.orbAct, q.dataset.roomArg]);
    for (const q of buttons(nodesOf(items, inner.dataset.liveId || ''))) { const id = idOf(q); if (!want.has(id)) want.set(id, []); want.get(id).push(q); }
    for (const q of buttons([...inner.children])) {
      const next = want.get(idOf(q))?.shift();
      // 지금 장면에 없는 동작은 다시 지을 때까지 누를 수 없게 둔다. 앞서 켜 둔 단추로 사라진 동작을 보내지 않는다
      if (!next) { core.setUnavailable(q, true); continue; }
      core.setUnavailable(q, next.getAttribute('aria-disabled') === 'true');
      for (const cls of ['far', 'warn']) q.classList.toggle(cls, next.classList.contains(cls));
    }
  }
  const fieldValue = n => (n.matches?.('input') ? n.value : n.dataset.v ?? '');
  /* 장면 자료에서 그 이름의 칸이 가질 처음 값. 묶음 안까지 본다 */
  function fieldDefault(items, field) {
    for (const x of Array.isArray(items) ? items : []) {
      if (!Array.isArray(x)) continue;
      if (x[0] === 'fld' && x[4] === field) return String(x[2] || '');
      if (x[0] === 'grp') { const v = fieldDefault(x[2], field); if (v !== null) return v; }
    }
    return null;
  }
  function setPick(p, v) {
    p.dataset.v = String(v);
    for (const q of p.querySelectorAll('[data-pv]')) q.setAttribute('aria-pressed', String(q.dataset.pv === String(v)));
  }
  /* Enter로 누른 단추의 일이 끝났는지 다시 지은 뒤에 본다. 초점이 아직 그 단추에 있고 단추가 바쁘지 않으면 끝난 것이다.
   * 같은 이름의 칸이 보이면 그 칸의 글 끝으로 돌아간다. 묶음이 접혀 칸이 없거나 초점이 다른 곳으로 갔으면 그대로 둔다 */
  /* 저장 도중의 그리기(바쁨 표시 전, 값만 바뀐 판)에서 끝났다고 보고 칸으로 초점을 옮기면, 바로 뒤 묶음을 닫는 그리기가 「쓰는 중」으로 미뤄져
   * 묶음이 열린 채 남았다(흐름 시험 18-12 「Enter from the unchanged end time」). 그래서 마지막 그리기 뒤 한 번만 본다 */
  function queueSettle(b, inner) {
    if (!core.enterBack || b.dataset.key !== core.enterBack.key) return;
    clearTimeout(core.enterTimer);
    core.enterTimer = setTimeout(() => { core.enterTimer = 0; if (!core.disposed) settleEnter(b, inner); }, 0);
  }
  function settleEnter(b, inner) {
    const e = core.enterBack;
    if (!e || b.dataset.key !== e.key) return;
    const go = actEl(inner, e.act, e.arg);
    if (!go || doc.activeElement !== go) { core.enterBack = null; return; }
    if (go.getAttribute('aria-disabled') === 'true') return;
    core.enterBack = null;
    const field = [...inner.querySelectorAll('input[data-f]')].find(x => x.dataset.f === e.field && !x.closest('.grp[hidden]') && !x.disabled);
    if (!field) return;
    core.restoringVis = true;
    try { field.focus({ preventScroll: true }); const n = field.value.length; field.setSelectionRange?.(n, n); } catch {} finally { core.restoringVis = false; }
  }
  function buildInner(b, inner, items) {
    // 고쳐 쓰던 칸의 값은 그 칸의 처음 값이 그대로일 때만 새 칸에 옮긴다. 저장한 뒤 새 값이 왔으면 새 값을 쓴다
    const before = new Map([...inner.querySelectorAll('[data-f]')].map(n => [n.dataset.f, { v: fieldValue(n), d: n.dataset.d ?? '' }]));
    const fa = doc.activeElement, had = fa && inner.contains(fa) ? focusInfo(fa) : null;
    const liveId = inner.dataset.liveId || (inner.dataset.liveId = 'orb-live-' + (++core.liveSeq));
    inner.replaceChildren();
    let j = 0;
    for (const n of nodesOf(items, liveId)) { n.style.setProperty('--j', String(j++)); inner.append(n); }
    for (const n of inner.querySelectorAll('[data-f]')) {
      const o = before.get(n.dataset.f);
      if (!o || o.v === o.d || (n.dataset.d ?? '') !== o.d) continue;
      if (n.matches('input')) n.value = o.v; else setPick(n, o.v);
    }
    core.moreKeys.set(inner, JSON.stringify(items));
    core.stale.delete(inner);
    const box = b.parentElement;
    if (had && box) restoreFocus(box, had);
    queueSettle(b, inner);
    // 방금 안쪽을 누른 줄이 길어졌으면 지금 할 차례가 보이게 올린다. 그 줄이 화면에 걸쳐 있을 때만 한다(시안 putRows의 끝)
    const room = scrollBoxOf(b);
    // 걸쳐 있는지는 줄 머리와 그 아래 열린 안쪽(형제 칸)을 합쳐 본다. 긴 줄을 내려 머리가 위로 지나가도 안쪽을 누른 것은 따라간다(검수 A)
    const more = b.nextElementSibling, endAt = more?.classList?.contains('more') ? more.offsetTop + more.offsetHeight : b.offsetTop + b.offsetHeight;
    if (box && acted.get(box) === b.dataset.key && b.classList.contains('opened') && room && b.offsetTop < room.scrollTop + room.clientHeight && endAt > room.scrollTop) {
      // 누른 단추가 그 자리에 남아 있으면 그 단추와 알림 줄이 보이게 내린다. 줄이 방보다 길어도 지금 누를 단추가 방 안에 온다(설계 10.2절)
      const a = doc.activeElement;
      if (a && inner.contains(a)) keepInView(room, a, inner); else showRow(b);
    }
  }
  /* 잴 때의 초점을 따른다. 그리기 뒤 초점 요청(새로 펼친 묶음, 확인 물음)이 초점을 옮겼으면 그 칸을 보이게 하고, 확인 묶음이면 묶음 끝까지 보인다(검수 A) */
  function keepInView(room, a0, inner) {
    setTimeout(() => {
      const cur = doc.activeElement, a = cur && inner.contains(cur) ? cur : a0;
      if (core.disposed || !a.isConnected || room.hidden) return;
      const live = inner.querySelector('.more-live'), whole = a.closest?.('.confirm') || a, panel = inner.closest?.('.more'), rr = room.getBoundingClientRect();
      const need = (top, end) => {
        const ar = a.getBoundingClientRect(), wr = whole.getBoundingClientRect(), lr = live && live.textContent ? live.getBoundingClientRect() : ar;
        const over = Math.max(ar.bottom, wr.bottom, lr.bottom) - end, under = top - ar.top;
        return over > 0 ? Math.min(over, Math.max(0, -under)) : under > 0 ? -under : 0;
      };
      // 「연결한 계정」에서 열린 판은 방과 따로 굴러간다. 판 안에서 먼저 보이게 한 다음 방을 맞춘다
      if (panel && panel.scrollHeight > panel.clientHeight + 1) {
        const pr = panel.getBoundingClientRect(), by = need(Math.max(pr.top + 8, rr.top + 40), Math.min(pr.bottom - 14, rr.bottom - 34));
        if (by) panel.scrollTop += by;
      }
      const by = need(rr.top + 40, rr.bottom - 34);
      if (by) room.scrollTo?.({ top: Math.max(0, room.scrollTop + by), behavior: core.reduced() ? 'auto' : 'smooth' });
    }, 60);
  }
  function focusInfo(a) {
    const more = a.closest?.('.more'), row = a.matches?.('button.row[data-key]') ? a : more?.previousElementSibling;
    return { key: row?.dataset?.key, row: a === row, act: a.dataset?.roomAct, arg: a.dataset?.roomArg, field: a.dataset?.f || (a.dataset?.pv !== undefined ? a.closest('[data-pick]')?.dataset.f : undefined), pv: a.dataset?.pv, orbAct: a.dataset?.orbAct, qa: a.dataset?.qa !== undefined ? a.textContent : null, sel: typeof a.selectionStart === 'number' ? [a.selectionStart, a.selectionEnd] : null };
  }
  /* 다시 지은 뒤 초점을 같은 동작의 단추, 같은 이름의 칸으로 돌린다. 찾지 못하면 그 줄 단추다 */
  function restoreFocus(box, f) {
    const b = f.key === undefined ? null : rowByKey(box, f.key);
    if (!b) return;
    const inner = b.nextElementSibling?.firstElementChild, open = b.nextElementSibling && !b.nextElementSibling.inert;
    let t = null;
    if (!f.row && open && inner) {
      if (f.act) t = actEl(inner, f.act, f.pv !== undefined ? f.pv : f.arg);
      if (!t && f.field) { const n = [...inner.querySelectorAll('[data-f]')].find(x => x.dataset.f === f.field); t = n?.matches?.('input') ? n : f.pv !== undefined ? [...(n?.querySelectorAll('[data-pv]') || [])].find(q => q.dataset.pv === f.pv) || null : null; }
      if (!t && f.orbAct) t = [...inner.querySelectorAll('[data-orb-act]')].find(x => x.dataset.orbAct === f.orbAct) || null;
      if (!t && f.qa) t = [...inner.querySelectorAll('button[data-qa]')].find(x => x.textContent === f.qa) || null;
    }
    core.restoringVis = true;
    try {
      (t || b).focus?.({ preventScroll: true });
      if (t && f.sel && typeof t.setSelectionRange === 'function') t.setSelectionRange(...f.sel);
    } catch {} finally { core.restoringVis = false; }
  }
  /* 눌러서 연 줄의 안쪽이 방 아래에 걸리면 그 줄이 방 위쪽에서 44px 아래에 오게 내린다. 다가가서 연 줄과 1분 장면에서는 부르지 않는다(시안 showRow) */
  const scrollBoxOf = n => n.closest?.('.ofc-scroll') || n.closest?.('.room');
  function showRow(b) {
    const r = scrollBoxOf(b);
    if (!r) return;
    setTimeout(() => {
      if (core.disposed || !b.isConnected || r.hidden) return;
      const top = b.offsetTop, end = top + b.offsetHeight + (b.nextElementSibling?.firstElementChild?.scrollHeight || 0);
      if (top < r.scrollTop + 40 || end > r.scrollTop + r.clientHeight - 34) r.scrollTo?.({ top: Math.max(0, top - 44), behavior: core.reduced() ? 'auto' : 'smooth' });
    }, 60);
  }
  function actButton(spec, liveId) {
    const [text, act, arg, fl] = Array.isArray(spec) ? spec : [];
    const f = flagsOf(fl);
    const q = core.el('button', ['quiet', f.includes('far') ? 'far' : '', f.includes('warn') ? 'warn' : ''].filter(Boolean).join(' '), text);
    q.type = 'button';
    if (act === 'chatgpt-connect') q.setAttribute('data-oai-siwc-button', '');
    if (f.includes('top')) q.dataset.orbAct = act;
    else { q.dataset.roomAct = act || ''; q.dataset.roomArg = arg == null ? '' : String(arg); }
    if (f.includes('off')) q.setAttribute('aria-disabled', 'true');
    if (f.includes('enter')) q.dataset.enter = '';
    // 묶음을 여닫는 단추(grp, 확인 묶음을 펼치는 「지우기 요청」)는 펼쳤는지 낭독기에 알린다
    if (act === 'grp' || f.includes('toggle')) q.setAttribute('aria-expanded', String(f.includes('on')));
    // 묻는 동안 단추는 무엇이 지워지는지 쓴 알림 줄을 가리킨다(설계 8.2)
    if (f.includes('warn')) q.setAttribute('aria-describedby', liveId);
    return q;
  }
  function cellOf(cls, v, liveId) {
    if (Array.isArray(v)) { const s = core.el('span', cls); s.append(actButton(v, liveId)); return s; }
    if (v && typeof v === 'object') { const s = core.el('span', cls, v.text || ''); if (v.btn) { if (v.text) s.append(' '); s.append(actButton(v.btn, liveId)); } return s; }
    return core.el('span', cls, v || '');
  }
  function nodesOf(items, liveId) {
    const out = [];
    for (const item of items) {
      if (!Array.isArray(item)) continue;
      const [kind, a, b, c, d, e, g] = item;
      if (kind === 'say') out.push(core.el('p', b === 'fix' ? 'more-say fix' : 'more-say', a));
      else if (kind === 'head') out.push(core.el('h3','more-head',a));
      else if (kind === 'note') out.push(core.el('p', 'more-note', a));
      else if (kind === 'cmd') { const p = core.el('p', 'more-note more-cmd'); p.append(core.el('code', '', a)); out.push(p); }
      else if (kind === 'live') { const p = core.el('p', 'more-note more-live', a || ''); p.id = liveId; p.setAttribute('role', 'status'); p.setAttribute('aria-live', 'polite'); out.push(p); }
      else if (kind === 'row') { const r = core.el('div', 'row sub' + (e ? ' now' : '')); r.append(core.el('span', 'nm', a), cellOf('mid', b, liveId), cellOf('val', c, liveId), cellOf('when', d, liveId)); out.push(r); }
      else if (kind === 'gauge') {
        // 몫을 그은 선(모델별 토큰의 모델 줄). 선은 낭독하지 않고 이름, 값, 오른쪽 칸을 읽는다
        // 여섯째 칸 'hot': 작업 기억 80%를 넘긴 직원의 막대(금색), 'handoff': 이름 · 막대 · 퍼센트 · 단추를 고정 열에 세운다(화면 연결 12-03).
        // 오른쪽 칸(d)은 글이거나 단추 꼴([글, 동작, 인자, 표시])이다
        const fl = String(e || '').split(' ');
        const r = core.el('div', 'row sub' + (fl.includes('hot') ? ' hot' : '') + (fl.includes('handoff') ? ' handoff' : '')), g = core.el('span', 'gauge'), bar = core.el('i');
        g.setAttribute('aria-hidden', 'true');
        bar.style.setProperty('--v', Math.max(0, Math.min(100, Number(b) || 0)) + '%');
        g.append(bar);
        r.append(core.el('span', 'nm', a), g, cellOf('val', c, liveId), cellOf('when', d, liveId));
        out.push(r);
      } else if (kind === 'tog') {
        // 켜고 끄는 것(시안 tog). 누르면 동작만 보내고, 켜짐 표시는 답이 온 장면으로 바뀐다
        // 켜짐 단추는 같은 안쪽의 다른 글 단추(내려받기, 열기)처럼 오른쪽 끝 칸에 선다
        const r = core.el('div', 'row sub'), mid = core.el('span', 'mid', b || ''), s = core.el('span', 'when'), q = core.el('button', 'quiet', c ? '켜짐' : '꺼짐');
        mid.id = liveId + '-tog' + (++core.fldSeq);
        q.type = 'button';
        q.setAttribute('role', 'switch');
        q.setAttribute('aria-checked', String(!!c));
        q.setAttribute('aria-label', a);
        q.setAttribute('aria-describedby', mid.id);
        q.dataset.roomAct = d || '';
        // 같은 동작의 켜고 끄는 것이 여럿이면(설정 방의 칸 이름) 인자로 가른다. 다시 그린 뒤 초점도 그 인자의 단추로 돌아온다
        q.dataset.roomArg = g == null ? '' : String(g);
        if (flagsOf(e).includes('off')) q.setAttribute('aria-disabled', 'true');
        s.append(q);
        r.append(core.el('span', 'nm', a), mid, core.el('span', 'val', ''), s);
        out.push(r);
      } else if (kind === 'confirm') {
        // 줄 안에서 펼치는 확인 묶음(설계 8.3). 물음 줄이 묶음의 이름이고, 펼치면 초점이 물음 줄로 온다
        const g = core.el('div', 'confirm'), q = core.el('p', 'more-say', a), p = core.el('p', 'more-acts');
        q.id = liveId + '-ask';
        q.tabIndex = -1;
        q.dataset.askQ = '';
        g.setAttribute('role', 'group');
        g.setAttribute('aria-labelledby', q.id);
        g.append(q, ...(b || []).map(t => core.el('p', 'more-note', t)));
        for (const spec of c || []) p.append(actButton(spec, liveId));
        g.append(p);
        out.push(g);
      }
      else if (kind === 'acts') { const p = core.el('p', 'more-acts'); if (b) p.append(core.el('span', 'lab', b)); for (const spec of a || []) p.append(actButton(spec, liveId)); out.push(p); }
      else if (kind === 'pick') {
        const p = core.el('p', 'more-acts');
        p.setAttribute('role', 'group');
        p.setAttribute('aria-label', a);
        p.dataset.pick = '';
        if (d) { p.dataset.f = d; p.dataset.d = String(c ?? ''); p.dataset.v = String(c ?? ''); }
        p.append(core.el('span', 'lab', a));
        for (const [t, v] of b || []) {
          const q = core.el('button', 'quiet', t);
          q.type = 'button';
          q.dataset.pv = String(v);
          q.setAttribute('aria-pressed', String(String(v) === String(c ?? '')));
          if (e) { q.dataset.roomAct = e; q.dataset.roomArg = String(v); }
          p.append(q);
        }
        out.push(p);
      } else if (kind === 'fld') {
        const f = core.el('div', 'fld'), id = 'orb-fld-' + (++core.fldSeq), l = core.el('label', '', a), i = core.el('input'), h = core.el('span', 'hint', c || '');
        l.htmlFor = id;
        i.id = id;
        // 숫자 칸도 글 칸으로 둔다. 「290,000」처럼 쉼표를 넣어도 값이 비지 않게 한다(검사가 쉼표를 걷는다)
        i.type = FIELD_TYPES.has(e) ? e : 'text';
        if (e === 'number') i.inputMode = 'decimal';
        i.value = b || '';
        i.dataset.d = b || '';
        i.autocomplete = 'off';
        i.spellcheck = false;
        if (d) i.dataset.f = d;
        if (c) { h.id = id + '-h'; i.setAttribute('aria-describedby', h.id); }
        f.append(l, i, h);
        out.push(f);
      } else if (kind === 'qa') {
        const p = core.el('p', 'more-acts qa'), n = core.el('p', 'more-note', b), q = core.el('button', 'quiet', a);
        q.type = 'button';
        q.dataset.qa = '';
        q.setAttribute('aria-expanded', 'false');
        n.hidden = true;
        p.append(q);
        out.push(p, n);
      } else if (kind === 'grp') { const g = core.el('div', 'grp'); g.dataset.grp = a; g.hidden = !!c; g.append(...nodesOf(b || [], liveId)); out.push(g); }
      else if (kind === 'staff') {
        // 사무실의 직원 줄(office-room.mjs): 도구와 모델, 상태 문장과 하는 일. 그림에서 그 직원을 가리키면 이 줄이 밝아진다
        const fl = flagsOf(g), r = core.el('div', 'row sub staff' + (fl.includes('now') ? ' now' : '')), nm = core.el('span', 'nm', b || ''), mid = core.el('span', 'mid');
        r.dataset.staff = String(a ?? '');
        if (fl.includes('alert')) { const f = core.el('i', 'flag', '!'); f.setAttribute('aria-hidden', 'true'); nm.append(f, core.el('span', 'sr', ' 새 소식')); }
        if (c) nm.append(core.el('small', '', c));
        mid.append(core.el('b', '', d || ''));
        if (e) mid.append(core.el('small', '', e));
        r.append(nm, mid, core.el('span', 'val', ''));
        out.push(r);
      } else if (kind === 'item') {
        // 부서의 기능 줄(사무실 시안 「담은 것」 16): 누르면 바로 아래 묶음이 그 자리에서 열린다. 다가가기만 해서는 열리지 않는다
        const q = core.el('button', 'row sub item' + (c ? ' opened' : '') + (g === 'feature' ? ' feature' : ''));
        q.type = 'button';
        // 셋째 조각의 기능 줄(g 'feature')은 묶음 대신 그 기능의 작업 화면을 연다
        q.dataset.roomAct = g === 'feature' ? 'feature-open' : 'grp';
        q.dataset.roomArg = String(d ?? '');
        if (g !== 'feature') q.setAttribute('aria-expanded', String(!!c));
        q.append(core.el('span', 'nm', a || ''), core.el('span', 'mid', b || ''), core.el('span', 'val', e || ''));
        out.push(q);
      }
    }
    return out;
  }
  const fieldsOf = inner => Object.fromEntries([...(inner?.querySelectorAll('[data-f]') || [])].map(n => [n.dataset.f, fieldValue(n)]));
  /* 방 안쪽의 단추를 누르면 그 줄의 칸 값을 모아 컨트롤러에 보낸다. 고르는 단추는 먼저 그 자리에서 고른 것을 밝힌다 */
  function roomAct(btn) {
    if (btn.getAttribute('aria-disabled') === 'true') return;
    const more = btn.closest('.more'), b = more?.previousElementSibling, box = b?.parentElement;
    const pick = btn.closest('[data-pick]');
    if (pick && btn.dataset.pv !== undefined) setPick(pick, btn.dataset.pv);
    if (box && b) acted.set(box, b.dataset.key);
    // 구독 줄(data-svc)의 안쪽 단추(팁의 반응)는 「svc:서비스」를 열쇠로 보낸다. 알림 줄도 그 열쇠로 돌아온다
    const key = b?.dataset.key || btn.dataset.rowKey || (b?.dataset.svc ? 'svc:' + b.dataset.svc : '');
    onAction('room', { room: btn.closest('.room')?.dataset.room || '', key, act: btn.dataset.roomAct, arg: btn.dataset.roomArg || '', fields: more ? fieldsOf(more.firstElementChild) : {} });
  }
  /* 묻고 있던 줄에서 손이나 초점이 떠나면 물음을 거둔다. 그리는 중에 다시 그리지 않게 한 박자 뒤에 알린다 */
  function disarmRow(b) {
    if (!b?.dataset?.key) return;
    const room = b.closest('.room')?.dataset.room || '', key = b.dataset.key;
    setTimeout(() => { if (!core.disposed) onAction('room', { room, key, act: 'disarm' }); }, 0);
  }
  function flushStale() {
    for (const [inner, rec] of [...core.stale]) {
      if (!inner.isConnected) { core.stale.delete(inner); continue; }
      const a = doc.activeElement;
      if ((a && inner.contains(a) && a.matches?.('input,textarea,select')) || core.pressing) continue;
      buildInner(rec.b, inner, rec.items);
    }
  }
  /* 안쪽에서 무언가를 누르거나 칸에 들어가면 그 줄을 고정한다. 쓰던 칸이 저절로 접히지 않게 한다(시안 holdBox). 구독 줄(첫 조각)은 그대로 둔다 */
  /* 계정 관리의 오른쪽 칸을 그 줄 높이에 세운다. 서비스 머리 여백이 창 높이(vh)를 따르므로 창 크기가 바뀌면 다시 잰다(GPT solio-subs-fix-20261203 GA5) */
  function placePanel(b) {
    const m = b?.nextElementSibling;
    if (!m?.classList.contains('more')) return;
    let top = Math.max(0, b.offsetTop || 0);
    // 칸이 방의 보이는 자리 아래로 넘치지 않게 끌어올리고, 위로는 붙박이 머리 줄(.aside-top) 밑에서 멈춘다.
    // 높이를 잴 수 없는 자리(시험용 가짜 문서, 아직 그려지지 않은 방)에서는 줄 높이 그대로 둔다
    const box = b.parentElement, room = b.closest?.('.room');
    const h = m.offsetHeight || 0, view = room?.clientHeight || 0;
    if (box && room && h > 0 && view > 0 && box.getBoundingClientRect && room.getBoundingClientRect) {
      const shift = box.getBoundingClientRect().top - room.getBoundingClientRect().top; // 방의 보이는 위끝에서 줄 묶음 위끝까지
      const head = room.querySelector?.('.aside-top')?.offsetHeight || 0;
      const minTop = Math.max(0, head - shift + 8), maxTop = view - shift - h - 12;
      top = Math.max(minTop, Math.min(top, maxTop));
      top = Math.max(0, Math.round(top));
    }
    m.style.setProperty('--panel-top', top + 'px');
  }
  const onPanelResize = () => {
    if (core.disposed) return;
    for (const m of root.querySelectorAll('[data-room="manage"] .rows > .more.open')) placePanel(m.previousElementSibling);
  };
  /* 좁은 폭에서는 계정 관리 칸이 누른 줄 자신을 덮는다. 초점이 칸 뒤에 가려진 줄에 머물지 않게 칸의 「닫기」로 옮긴다(Fable F4) */
  function focusIntoPanel(b) {
    const m = b?.nextElementSibling;
    if (!m?.classList.contains('open') || !b.closest('[data-room="manage"]') || !core.narrowPanel()) return;
    const a = doc.activeElement;
    if (a && m.contains(a)) return;
    const x = m.querySelector(':scope > [data-more-close]');
    try { x?.focus({ preventScroll: true }); } catch {}
  }
  /* 계정 관리에서 열린 칸 밖의 다른 줄이나 단추로 초점이 가면(Tab) 칸을 접는다. 칸이 덮은 줄에 보이지 않는 초점이 가지 않게 한다(GPT solio-subs-fix-20261203 GA1) */
  const onManageFocus = event => {
    const t = event.target, box = event.currentTarget;
    if (!t || !box?.closest?.('[data-room="manage"]')) return;
    for (const m of box.querySelectorAll(':scope > .more.open')) {
      const b = m.previousElementSibling;
      // 좁은 폭에서 칸 첫 요소의 Shift+Tab으로 가려진 그 줄에 오면 칸을 접어 줄을 드러낸다(Fable F4)
      if (t === b && core.narrowPanel() && event.relatedTarget && m.contains(event.relatedTarget)) { core.setMore(b, false); continue; }
      if (m.contains(t) || t === b) continue;
      core.setMore(b, false);
    }
  };
  const onRowsHold = event => {
    const m = event.target?.closest?.('.more'), b = m?.previousElementSibling;
    if (m && m.classList.contains('open') && b?.matches?.('button.row[data-key]')) b.classList.add('pin');
  };
  const onRowsOut = event => {
    // 줄 끝 「지우기」에서 묻던 중에 손이 떠나면 물음을 거둔다(12-02)
    const rd = event.target?.closest?.('.row-del');
    if (rd && rd.classList.contains('warn') && !(event.relatedTarget && rd.contains(event.relatedTarget))) { disarmRow(rd.previousElementSibling?.previousElementSibling); return; }
    const m = event.target?.closest?.('.more');
    if (m && m.querySelector('.quiet.warn') && !(event.relatedTarget && m.contains(event.relatedTarget))) disarmRow(m.previousElementSibling);
  };
  const onRowsFocusOut = event => {
    // 줄 끝 「지우기」에서 묻던 중에 초점이 떠나면(Tab) 물음을 거둔다. 다시 그리는 동안의 잠깐 풀림은 한 박자 뒤에 다시 본다
    const rd = event.target?.closest?.('.row-del');
    if (rd) {
      if (event.relatedTarget === rd) return;
      setTimeout(() => { if (!core.disposed && rd.isConnected && rd.classList.contains('warn') && doc.activeElement !== rd) disarmRow(rd.previousElementSibling?.previousElementSibling); }, 0);
      return;
    }
    const m = event.target?.closest?.('.more');
    if (!m || (event.relatedTarget && m.contains(event.relatedTarget))) return;
    // 다시 짓는 동안 초점이 잠깐 풀리는 것은 떠난 것이 아니다. 한 박자 뒤에도 초점이 그 안쪽 밖에 있을 때만 거둔다
    setTimeout(() => {
      if (core.disposed) return;
      const a = doc.activeElement;
      if (m.isConnected && m.querySelector('.quiet.warn') && !(a && m.contains(a))) disarmRow(m.previousElementSibling);
      if (core.stale.has(m.firstElementChild)) flushStale();
    }, 0);
  };
  const onPressStart = event => { const t = event.target; core.pressing = t && t.nodeType === 1 && t.closest?.('.more') ? t : true; };
  const onPressEnd = () => { if (!core.pressing) return; core.pressing = false; if (core.stale.size) setTimeout(() => { if (!core.disposed) flushStale(); }, 0); };

  function headingFor(s) {
    if (s.layer === 'ask') return s.ask.unconfigured ? '로그인 설정 확인' : '로그인 방법';
    if (s.layer === 'switch') return '공간 고르기';
    if (s.layer === 'app' && s.room?.inbox?.open) return '알림';
    if (s.layer === 'app' && s.aside === 'manage') return '계정 관리';
    if (s.layer === 'app' && s.aside === 'account') return '내 계정';
    if (s.layer === 'app' && s.aside === 'settings') return '설정';
    // 단추와 방이 같은 이름을 쓴다. 맞춰 주는 기능이 없는 계정에도 맞는 유호님의 이름이다(Fable 다시 검수 r3 FA1)
    if (s.layer === 'app' && s.aside === 'pc') return '내 PC 진단';
    if (s.layer === 'app' && s.space === 'solio' && s.room?.prog === 'bizplan' && !s.aside && !s.room?.todo?.open) return 'AI 심사';
    // 사무실 자리는 옛 더 보기의 열쇠(more)를 그대로 쓴다. 머리말은 머리 탭과 같은 이름이다(사무실 설계 3절)
    if (s.layer === 'app' && s.space === 'solio' && s.room?.more?.open) return PLACE_LABEL.more;
    if (s.layer === 'app') return s.space === 'solio' ? '솔리오' : s.space === 'workspace' ? 'Workspace' : 'PULSE';
    if (s.phase === 'welcome') return 'SYNK Platform';
    return '';
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    rowByKey, renderAsides, applyRequests, putRows, setPick, showRow, actButton, roomAct, disarmRow, flushStale, placePanel, onPanelResize,
    focusIntoPanel, onManageFocus, onRowsHold, onRowsOut, onRowsFocusOut, onPressStart, onPressEnd, headingFor,
  });

  // 다리를 잇고 하위 화면이나 조종기를 세우는 문장. 모든 조각의 이름이 실린 뒤 원래 차례로 돈다
  return function init() {
    core.panelWin = doc?.defaultView || null;
    core.panelWin?.addEventListener?.('resize', onPanelResize);
  };
}
