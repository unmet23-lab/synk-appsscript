// 묻는 화면, 펼침, 구독 줄, 계정판, 비서 판, 바탕 테마와 일감 겹창 그리기.
// 조립: ../orb-face-view.mjs
import { switchGeom } from '../orb-stage.mjs';
import { THEME_EVENT, DARK_QUERY, applyTheme, readResolvedTheme, toggledTheme } from '../solio-theme.mjs';

export function installViewBrief(core) {
  const { options, doc, win, stageEl, ask, sw, app } = core;

  /* ── 그리기 ── */
  function setText(el, text) { if (el && el.textContent !== (text || '')) el.textContent = text || ''; }
  function button(cls, text, attrs = {}) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) b.setAttribute(k, v);
    return b;
  }
  function renderActions(container, actions, busy, busyAction) {
    const key = JSON.stringify(actions.map(a => [a.action, a.label, a.key]));
    if (container.dataset.key !== key) {
      container.dataset.key = key;
      container.replaceChildren(...actions.map(a => button('quiet', a.label, { 'data-orb-act': a.action, 'data-portal-action': a.action, 'data-orb-key': a.key || '' })));
    }
    for (const b of container.querySelectorAll('button')) {
      const isCancel = b.dataset.orbKey === 'cancel';
      b.disabled = busy && !(isCancel && (busyAction === 'invite' || busyAction === 'signin'));
    }
  }

  function renderAsk(s) {
    const a = s.ask;
    ask.unconf.hidden = !a.unconfigured;
    setText(ask.unconf, a.unconfigured ? `로그인 설정을 찾지 못했습니다. ${a.unconfiguredText}` : '');
    ask.ways.hidden = !a.showSignIn;
    ask.signin.hidden = !a.showSignIn;
    ask.signup.hidden = !a.showSignUp;
    ask.form.hidden = !a.showInvite;
    ask.feedback.hidden = !a.authFeedback;
    setText(ask.feedback, a.authFeedback);
    setText(ask.note, a.note);
    setText(ask.status, a.status);
    setText(ask.inviteError, a.inviteError);
    if (a.wait) stageEl.dataset.wait = a.wait; else delete stageEl.dataset.wait;
    // 기다리는 동안 사라지는 칸과, 기다리지 않을 때 숨은 상태 묶음은 inert로 둔다. CSS가 0.35초 뒤에 숨기는 동안에도 초점과 Tab이 밟지 않게 한다(0.4.95 원천 후보 검수)
    for (const el of [ask.ways, ask.signup, ask.form]) el.inert = Boolean(a.wait);
    ask.statusBox.inert = !a.wait;
    renderActions(ask.actions, a.actions, s.busy, s.busyAction);
    const busy = s.busy;
    ask.signin.disabled = busy;
    ask.signup.disabled = busy;
    ask.input.disabled = busy;
  }

  function renderSwitch(s) {
    const w = s.switch;
    if (!w) return;
    stageEl.dataset.switchKind = w.kind;
    setText(sw.lead, w.lead);
    setText(sw.error, w.error);
    const key = JSON.stringify(w.names.map(n => [n.space, n.current]));
    if (sw.names.dataset.key !== key) {
      sw.names.dataset.key = key;
      sw.names.replaceChildren(...w.names.map((n, i) => {
        const b = doc.createElement('button');
        b.type = 'button'; b.className = 'sw rise'; b.style.setProperty('--i', String(i));
        b.dataset.go = n.space;
        b.setAttribute('aria-current', String(n.current));
        const label = doc.createElement('span'); label.className = 'sw-n'; label.textContent = n.label;
        const desc = doc.createElement('span'); desc.className = 'sw-d'; desc.textContent = n.desc;
        const here = doc.createElement('span'); here.className = 'sw-now'; here.textContent = '지금 여기';
        b.append(label, desc, here);
        return b;
      }));
    }
    const footItems = w.kind === 'entry' ? w.actions.map(a => ({ ...a, kind: 'act' })) : w.foot.map(f => ({ ...f, kind: 'foot' }));
    const fkey = JSON.stringify(footItems.map(f => [f.kind, f.action, f.label]));
    if (sw.foot.dataset.key !== fkey) {
      sw.foot.dataset.key = fkey;
      sw.foot.replaceChildren(...footItems.map(f => (f.kind === 'foot'
        ? button('quiet', f.label, { 'data-orb-act': 'foot', 'data-foot': f.action })
        : button('quiet', f.label, { 'data-orb-act': f.action, 'data-portal-action': f.action }))));
    }
    sw.close.hidden = !w.showClose;
    for (const b of [...sw.names.querySelectorAll('button'), ...sw.foot.querySelectorAll('button'), sw.close]) b.disabled = s.busy;
    layoutSwitch();
  }
  function layoutSwitch() {
    const r = stageEl.getBoundingClientRect();
    const g = switchGeom(r.width || 1, r.height || 1);
    sw.names.style.top = Math.round(g.cy + g.r + (g.wide ? Math.max(40, (r.height || 1) * 0.075) : 22)) + 'px';
  }

  /* 구독 줄. 줄 안쪽(2단계 첫 조각 설계 2.4절)은 방문자 분석 줄과 같은 틀이다. 1분마다 오는 장면이 펼친 줄과 고정과 초점을 지우지 않게,
     줄의 차례가 같으면 그 자리의 글만 고쳐 쓰고, 차례가 달라 새로 지을 때는 서비스 이름으로 되살린다 */
  function renderRows(today) {
    const rows = today.rows || [];
    renderSubRows(rows);
    // 구독 줄 아래의 종류가 다른 줄(요금, 모델별 토큰)은 줄 열쇠(data-key)로 그린다(2단계 둘째 조각 설계 2.4절 · 3.4절).
    // 모델별 토큰 줄은 구독이 없어도 서므로 구독 줄 수와 상관없이 그린다
    core.putRows(app.rows, today.extra || [], 'solio');
  }
  function renderSubRows(rows) {
    const key = JSON.stringify(rows.map(r => [r.key, r.name, r.sub, r.gauge, r.val, r.when, r.urgent, r.label, r.more]));
    if (app.rows.dataset.key === key) return;
    app.rows.dataset.key = key;
    clearTimeout(core.subTimer);
    const old = [...app.rows.querySelectorAll('button.row[data-svc]')];
    if (rows.length && old.length === rows.length && old.every((b, i) => b.dataset.svc === String(rows[i].key))) { rows.forEach((r, i) => fillSubRow(old[i], r)); return; }
    const kept = new Map(rows.length ? old.filter(b => b.classList.contains('opened')).map(b => [b.dataset.svc, b.classList.contains('pin')]) : []);
    const focused = rows.length ? old.find(b => b === doc.activeElement)?.dataset.svc : undefined;
    // 줄 안쪽(계정 관리 단추)에 있던 초점도 줄과 동작으로 기억해 둔다(검수 A4)
    const fa = doc.activeElement, inMore = rows.length && fa && app.rows.contains(fa) ? fa.closest?.('.more') : null;
    // 팁 반응 단추는 방 동작(data-room-act · data-room-arg)이라 그것도 기억한다(검수 A)
    const innerAt = inMore ? { svc: inMore.previousElementSibling?.dataset.svc, act: fa.dataset?.orbAct || '', roomAct: fa.dataset?.roomAct, roomArg: fa.dataset?.roomArg } : null;
    // 구독 줄만 갈아 끼운다. 그 아래의 줄(data-key)은 그대로 두고 그 앞에 넣는다
    for (const b of old) { if (b.nextElementSibling?.classList.contains('more')) b.nextElementSibling.remove(); b.remove(); }
    const anchor = app.rows.querySelector(':scope > button.row[data-key]');
    for (const n of rows.flatMap(subRow)) app.rows.insertBefore(n, anchor);
    for (const b of app.rows.querySelectorAll('button.row[data-svc]')) if (kept.has(b.dataset.svc)) { core.setMore(b, true); if (kept.get(b.dataset.svc)) b.classList.add('pin'); }
    const again = focused === undefined ? null : [...app.rows.querySelectorAll('button.row[data-svc]')].find(b => b.dataset.svc === focused);
    if (again) { core.restoringVis = true; try { again.focus({ preventScroll: true }); } catch {} finally { core.restoringVis = false; } }
    const home = innerAt ? [...app.rows.querySelectorAll('button.row[data-svc]')].find(b => b.dataset.svc === innerAt.svc) : null;
    if (home) refocusIn(home, innerAt.act, innerAt);
  }
  function subRow(r) {
    const b = core.el('button', 'row');
    b.type = 'button';
    b.dataset.svc = String(r.key);
    b.setAttribute('aria-expanded', 'false');
    const more = core.el('div', 'more');
    more.setAttribute('aria-hidden', 'true');
    more.inert = true;
    more.append(core.el('div', 'more-in'));
    fillSubRow(b, r, more);
    return [b, more];
  }
  /* 줄 하나와 그 안쪽의 글을 쓴다. 펼침, 고정, 초점은 건드리지 않는다. 자료가 없는 줄은 자료 함수가 이미 뺐다(solio-today.mjs moreOf) */
  function fillSubRow(b, r, more = b.nextElementSibling) {
    b.classList.toggle('now', !!r.urgent);
    if (b.getAttribute('aria-label') !== r.label) b.setAttribute('aria-label', r.label);
    const nm = core.el('span', 'nm', r.name);
    if (r.sub) nm.append(core.el('small', '', r.sub));
    const gauge = core.el('span', 'gauge'); gauge.setAttribute('aria-hidden', 'true');
    const fill = core.el('i'); fill.style.setProperty('--v', (typeof r.gauge === 'number' ? Math.max(0, Math.min(100, r.gauge)) : 0) + '%');
    if (typeof r.gauge !== 'number') fill.hidden = true;
    gauge.append(fill);
    b.replaceChildren(nm, gauge, core.el('span', 'val', r.val || ''), core.el('span', 'when', r.when || ''));
    const inner = more?.firstElementChild;
    if (!inner) return;
    const m = r.more || {}, moreKey = JSON.stringify(m);
    if (core.moreKeys.get(inner) === moreKey) return;
    core.moreKeys.set(inner, moreKey);
    // 안쪽 단추에 있던 초점은 같은 동작의 새 단추로 옮긴다. 새로 지으면서 body로 풀리지 않게 한다(검수 A4)
    const fa = doc.activeElement, keepAct = fa && inner.contains(fa) ? fa.dataset?.orbAct || '' : null, keepRoom = keepAct !== null ? { roomAct: fa.dataset?.roomAct, roomArg: fa.dataset?.roomArg } : null;
    inner.replaceChildren();
    let j = 0;
    const put = n => { n.style.setProperty('--j', String(j++)); inner.append(n); };
    if (m.say) put(core.el('p', 'more-say', m.say));
    for (const f of m.fix || []) put(core.el('p', 'more-note more-fix', f));
    for (const a of m.accounts || []) {
      const row = core.el('div', a.fix ? 'row sub fix' : 'row sub'), name = core.el('span', 'nm', a.name);
      if (a.tag) name.append(core.el('small', '', a.tag));
      row.append(name, core.el('span', 'mid', ''), core.el('span', 'val', a.val), core.el('span', 'when', a.when));
      put(row);
    }
    if (m.week) {
      const row = core.el('div', 'row sub row-plain'), week = core.el('span', 'week');
      week.setAttribute('role', 'img');
      week.setAttribute('aria-label', '지난 7일의 하루 사용량' + (m.week.avg ? ', ' + m.week.avg : ''));
      m.week.bars.forEach((x, k) => { const i = core.el('i', [k === m.week.bars.length - 1 ? 'today' : '', x ? '' : 'none'].filter(Boolean).join(' ')); i.style.setProperty('--h', (x ? x.height : 0) + '%'); week.append(i); });
      row.append(core.el('span', 'nm', '지난 7일'), week, core.el('span', 'val', m.week.avg));
      put(row);
    }
    if (m.cost) {
      const row = core.el('div', 'row sub');
      row.append(core.el('span', 'nm', '요금'), core.el('span', 'mid', m.cost.note), core.el('span', 'val', m.cost.val), core.el('span', 'when', m.cost.bill));
      put(row);
    }
    if (m.empty) put(core.el('p', 'more-note', m.empty));
    // 팁 한 줄과 반응 단추 둘(설계 검토 D7). 반응한 뒤에는 단추 대신 알림 줄이 남는다
    if (m.tip) {
      put(core.el('p', 'more-note more-tip', m.tip.text));
      if (!m.tip.done) {
        const tipActs = core.el('p', 'more-acts');
        for (const [text, action] of [['도움 됐습니다', 'helpful'], ['이런 팁 그만', 'stop']]) tipActs.append(core.actButton([text, 'tip', m.tip.key + '|' + action, m.tip.busy ? 'off' : ''], ''));
        put(tipActs);
      }
      const live = core.el('p', 'more-note more-live', m.tip.live || '');
      live.setAttribute('role', 'status');
      live.setAttribute('aria-live', 'polite');
      put(live);
    }
    const acts = core.el('p', 'more-acts');
    // 어느 구독에서 눌렀는지 넘긴다. 계정 관리 방이 그 구독의 첫 계정 줄을 연 채 연다(2단계 둘째 조각 설계 9.3)
    acts.append(button('reread', '계정 관리', { 'data-orb-act': 'connect', 'data-orb-arg': String(r.key) }));
    put(acts);
    if (keepAct !== null) refocusIn(b, keepAct, keepRoom);
  }
  /* 줄 안쪽에 있던 초점을 되살린다. 그 동작의 단추가 열린 안쪽에 있으면 거기로, 없으면 줄 단추로 돌린다 */
  function refocusIn(b, act, at = null) {
    const more = b.nextElementSibling, open = more && !more.inert;
    const byRoom = open && at?.roomAct ? [...more.querySelectorAll('[data-room-act]')].find(x => x.dataset.roomAct === at.roomAct && (x.dataset.roomArg || '') === (at.roomArg || '')) : null;
    const t = byRoom || (act && open ? more.querySelector(`[data-orb-act="${act}"]`) : null);
    core.restoringVis = true;
    try { (t || b).focus?.({ preventScroll: true }); } catch {} finally { core.restoringVis = false; }
  }

  /* ── 비서 판(솔리오 구독 비서 설계 3절) ── 상세내역을 펼쳤는지는 화면이 앱을 켜 둔 동안 기억한다(설계 3.5) */
  core.detailsOpen = false;
  core.detailsClosedLabel = '상세내역';
  const soonItem = i => { const li = core.el('li'); li.append(core.el('span', 'w', i.when), core.el('span', 't', i.text)); return li; };
  function setDetails(open) {
    core.detailsOpen = open;
    app.details.setAttribute('aria-expanded', String(open));
    setText(app.details, open ? '상세내역 접기' : core.detailsClosedLabel);
    const fa = doc.activeElement;
    app.rows.hidden = !open || !app.rows.children.length;
    app.detailsTop.hidden = !open || !app.detailsTop.children.length;
    // 접을 때 초점이 안에 있었으면 상세내역 단추로 옮긴다. body로 빠지지 않게 한다(설계 검토 D9)
    if (!open && fa && (app.rows.contains(fa) || app.detailsTop.contains(fa))) { core.closeMores(true); try { app.details.focus({ preventScroll: true }); } catch {} }
    // 펼친 내역의 머리가 보이는 범위 밖이면 그 자리로 방을 옮긴다. 아래쪽에서 시작할 때도, 방이 이미 내려가 머리가 위로 넘어갔을 때도(Fable 최종 F2)
    if (open) {
      const r = app.solio, first = !app.detailsTop.hidden ? app.detailsTop : app.rows;
      if (r && first && !first.hidden && (first.offsetTop > r.scrollTop + r.clientHeight * 0.55 || first.offsetTop < r.scrollTop + 8)) r.scrollTo?.({ top: Math.max(0, first.offsetTop - 24), behavior: core.reduced() ? 'auto' : 'smooth' });
    }
  }
  /* ── 계정판(11-24 유호님 「어떤 계정이 남아있는지 먼저」, 솔리오 구독 비서 설계 11절) ──
     12-12부터 Claude 설정 → 사용량 화면의 짜임이다(유호님 「훨씬 시안성이랑 이해가 좋네」). 머리는 이름 · 요금제와 한 문장 요약,
     계정 줄은 왼쪽에 이름과 초기화 때, 가운데에 이번 주에 쓴 양의 막대와 「현재: 7일 중 n일째」 눈금, 오른쪽에 쓴 %다.
     다 쓴 계정은 한 줄로 접고 누르면 그 자리에서 가지 선으로 펼친다. 펼친 서비스는 앱을 켜 둔 동안 기억한다. 계정 이름과 글은 textContent로만 넣는다 */
  const boardOpen = new Set();
  let boardData = null;
  const boardKey = () => JSON.stringify([boardData, [...boardOpen]]);
  function boardRowEl(r) {
    const used = r.bar === null || r.bar === undefined ? null : Math.max(0, Math.min(100, Number(r.bar) || 0));
    // 이번 주를 거의 다 쓴 계정(90% 이상, 모델의 「주의」와 같은 기준)은 막대와 %를 붉게 쓴다
    const li = core.el('li', 'b-row b-' + r.tone + (r.first ? ' b-first' : '') + (r.tone === 'open' && used !== null && used >= 90 ? ' b-hot' : '') + (r.pace ? ' b-paced' : ''));
    const track = core.el('span', 'b-track');
    track.setAttribute('aria-hidden', 'true');
    const bar = core.el('span', 'b-bar');
    // 쓴 양이 조금이라도 있으면 둥근 끝이 보이게 6px은 채운다(Claude 막대와 같다)
    if (used !== null) { const f = core.el('i'); f.style.setProperty('--v', String(used / 100)); if (used > 0) f.classList.add('some'); bar.append(f); }
    track.append(bar);
    if (r.pace && used !== null) {
      const at = Math.max(0, Math.min(1, Number(r.pace.at) || 0));
      // 빈칸 비율은 0.5~99.5%로 묶는다. 정확히 0이나 100이면 한쪽 빈칸이 줄어들지 못해 글이 막대 끝을 넘었다(검수 P3)
      const pct = Math.max(0.5, Math.min(99.5, Math.round(at * 1e4) / 100));
      const now = core.el('span', 'b-now');
      now.style.setProperty('--at', String(at));
      // 「현재」 글은 눈금 바로 아래 가운데에 두되 막대 양 끝을 넘지 않는다. 양쪽 빈칸이 같은 만큼 줄어들도록 줄어드는 비율을 맞바꾼다
      const cap = core.el('span', 'b-pace'), lead = core.el('i'), tail = core.el('i');
      lead.style.flex = '0 ' + (100 - pct) + ' ' + pct + '%';
      tail.style.flex = '0 ' + pct + ' ' + (100 - pct) + '%';
      cap.append(lead, core.el('span', '', '현재: ' + r.pace.of + '일 중 ' + r.pace.day + '일째'), tail);
      track.append(now, cap);
    }
    const note = core.el('span', 'b-note', r.note);
    if (r.first) note.append(core.el('em', 'b-go', '먼저 쓰세요'));
    // 막대와 「현재」 글은 aria-hidden이라 화면 읽기에는 지금 자리를 따로 붙인다(검수 P3)
    if (r.pace && used !== null) note.append(core.el('span', 'sr', ', 7일 중 ' + r.pace.day + '일째'));
    li.append(core.el('span', 'b-name', r.name), note, track, core.el('span', 'b-pct', r.pct));
    return li;
  }
  function boardColEl(c) {
    const col = core.el('section', 'b-col' + (c.urgent ? ' b-urgent' : '') + (c.flow ? ' b-flow' : ''));
    col.setAttribute('aria-label', c.label);
    // 이름 옆의 작은 글이 요금제(「사용량 Ultra」처럼), 그 아래가 한 문장 요약이다. 요약이 이미 막혔다고 붉게 말하면 붉은 말을 겹쳐 쓰지 않는다
    const svc = core.el('p', 'b-svc', c.name);
    if (c.sub) svc.append(core.el('small', 'b-sub', c.sub));
    const say = core.el('p', 'b-say' + (c.hot ? ' b-hot' : ''), c.say || '');
    if (c.alarm && !c.hot) { if (c.say) say.append(' '); say.append(core.el('em', 'b-alarm', c.alarm)); }
    const head = core.el('div', 'b-head');
    head.setAttribute('aria-hidden', 'true');
    head.append(svc, say);
    // 제목(지금 사용량) 아래 약한 소제목: 무료 API 크레딧, Gemini는 Flow 크레딧(11-26 유호님, 설계 11.10)
    if (c.credit) head.append(core.el('p', 'b-credit', c.credit));
    const rows = core.el('ol', 'b-rows');
    rows.append(...c.rows.map(boardRowEl));
    col.append(head, rows);
    if (c.fold) {
      const open = boardOpen.has(c.key), id = 'orb-board-more-' + c.key;
      const btn = core.el('button', 'b-fold', c.fold.label);
      btn.type = 'button'; btn.dataset.boardFold = c.key;
      btn.setAttribute('aria-expanded', String(open)); btn.setAttribute('aria-controls', id);
      const more = core.el('ol', 'b-rows b-more');
      more.id = id; more.hidden = !open;
      more.append(...c.fold.rows.map(boardRowEl));
      col.append(btn, more);
    }
    return col;
  }
  /* 계정판 안의 초점이 갈 곳을 잃으면 상세내역(없으면 다시 읽기)으로 옮긴다. body로 빠지지 않게(카본 solio-subs-accounts-20261124 A1) */
  const boardFocusOut = () => { const to = !app.details.hidden ? app.details : app.reread; try { to.focus({ preventScroll: true }); } catch {} };
  function renderAccountBoard(bd) {
    // 다시 지을 때 접기 단추에 있던 초점은 같은 서비스의 단추로, 그 단추가 없어졌거나 계정판이 숨으면 상세내역으로
    const fa = doc.activeElement, inside = Boolean(fa && app.board.contains(fa)), again = inside ? fa.dataset?.boardFold || null : null;
    app.board.hidden = !bd;
    app.solio.classList.toggle('boarded', Boolean(bd));
    boardData = bd || null;
    if (!bd) { app.board.dataset.key = ''; if (inside) boardFocusOut(); return; }
    const key = boardKey();
    if (app.board.dataset.key === key) return;
    app.board.dataset.key = key;
    // 막대는 방에 들어올 때 한 번만 차오른다. 새 자료로 다시 지을 때는 차오르지 않는다(설계 11.5, 방에 들어오면 enterRoom이 푼다)
    const again2 = app.boardCols.children.length > 0;
    app.boardCols.replaceChildren(...bd.cols.map(boardColEl));
    if (again2) app.board.classList.add('still');
    if (inside) {
      const b = again ? [...app.boardCols.querySelectorAll('[data-board-fold]')].find(x => x.dataset.boardFold === again) : null;
      if (b) { try { b.focus({ preventScroll: true }); } catch {} } else boardFocusOut();
    }
  }
  function toggleBoardFold(btn) {
    const key = btn.dataset.boardFold;
    if (boardOpen.has(key)) boardOpen.delete(key); else boardOpen.add(key);
    const open = boardOpen.has(key), more = btn.nextElementSibling;
    btn.setAttribute('aria-expanded', String(open));
    if (more?.classList.contains('b-more')) more.hidden = !open;
    app.board.dataset.key = boardKey();
  }
  /* 솔리오 보고 한 줄: 꼬리표(지금 · 곧 · 오늘 · 때 · 진단)와 문장. 첫 줄(맨 위 한 가지)은 [data-say]가 맡는다 */
  function reportItem(i) {
    const li = core.el('li', 'r-item');
    li.dataset.tone = i.tone || 'info';
    const say = core.el('span', 'r-say');
    if (i.name) say.append(core.el('b', 'r-name', i.name), core.el('em', 'r-word', i.word || ''));
    if (i.say) say.append(core.el('span', '', i.say));
    if (i.then) say.append(core.el('span', 'r-then', i.then));
    li.append(core.el('span', 'r-tag', i.tag), say);
    return li;
  }
  function renderBrief(b, fold) {
    app.brief.hidden = !b;
    // 계정판은 줄을 접는 동안 맨 위에 선다(11-24, 설계 11절). 보고는 다 읽었을 때만이다
    const bd = b && fold ? b.board || null : null, rep = bd && b.report ? b.report : null;
    renderAccountBoard(bd);
    // 계정판이 있으면 상세내역 단추를 맨 아래 줄(계정 관리 · 다시 읽기 옆)로 옮겨 단추를 한 줄에 모은다(미학 맹검 11-24 C018). 옮기면 초점이 빠지니 되살린다
    const readLine = app.reread.closest('.read'), hadDetails = doc.activeElement === app.details;
    if (bd && app.details.parentElement !== readLine) readLine.insertBefore(app.details, app.subsManage);
    else if (!bd && app.details.parentElement !== app.brief) app.brief.append(app.details);
    if (hadDetails && doc.activeElement !== app.details) { try { app.details.focus({ preventScroll: true }); } catch {} }
    app.solio.classList.toggle('reported', Boolean(rep));
    app.repH.hidden = !rep;
    app.sayTag.hidden = !rep;
    setText(app.sayTag, rep ? rep.tag : '');
    if (rep) app.sayTag.dataset.tone = rep.tone || 'info';
    const shown = rep ? rep.shown : [], rkey = JSON.stringify(shown);
    if (app.report.dataset.key !== rkey) { app.report.dataset.key = rkey; app.report.replaceChildren(...shown.map(reportItem)); }
    app.report.hidden = !shown.length;
    // 첫 화면에 다 못 보인 보고는 몇 줄이 어디 있는지 한 줄로 알린다(Fable 최종 F3)
    setText(app.repMore, rep && rep.more ? '보고 ' + rep.more + '개가 상세내역에 더 있습니다.' : '');
    app.repMore.hidden = !rep || !rep.more;
    setText(app.repCost, rep ? b.diag?.cost || '' : '');
    app.repCost.hidden = !rep || !b.diag?.cost;
    if (!b) { app.detailsTop.hidden = true; return; }
    // 계정판이 있으면 다가오는 일과 진단은 보고 안에 있다. 따로 세우지 않는다
    const soon = bd ? [] : b.soon?.shown || [], key = JSON.stringify(soon);
    if (app.soon.dataset.key !== key) { app.soon.dataset.key = key; app.soon.replaceChildren(...soon.map(soonItem)); }
    app.soon.hidden = !soon.length;
    setText(app.soonMore, !bd && b.soon?.more ? '48시간 안에 ' + b.soon.more + '개가 더 있습니다. 상세내역에 있습니다.' : '');
    app.soonMore.hidden = Boolean(bd) || !b.soon?.more;
    // 오늘 진단: 첫 화면에는 가장 무거운 판정 한 줄과 구독료 한 줄(설계 검토 D11). 계정판이 있으면 보고의 「진단」 줄이 맡는다
    const d = b.diag, top = d?.items?.[0];
    app.diag.hidden = Boolean(bd) || !d || (!top && !d.cost && !d.manual);
    if (d) {
      setText(app.diagWhen, d.when || '');
      // 판정의 할 일과 근거의 범위(「Codex 한도 기준」)까지 함께 쓴다(화면 검수 A5)
      setText(app.diagName, top ? top.name : ''); setText(app.diagWord, top ? top.word : ''); setText(app.diagSay, top ? [top.line || top.say, top.scope ? '(' + top.scope + ')' : ''].filter(Boolean).join(' ') : '');
      app.diagName.parentElement.hidden = !top;
      // 자동으로 읽는 구독이 없고 직접 넣은 구독만 있으면 그 한 줄을 요금 줄 위에 둔다(화면 검수 A6)
      setText(app.diagCost, [!top && d.manual ? d.manual : '', d.cost || ''].filter(Boolean).join(' '));
    }
    renderDetailsTop(b, Boolean(bd));
    app.details.hidden = !fold;
    if (!fold) { app.detailsTop.hidden = true; return; }
    app.details.setAttribute('aria-expanded', String(core.detailsOpen));
    setText(app.details, core.detailsOpen ? '상세내역 접기' : core.detailsClosedLabel);
    app.detailsTop.hidden = !core.detailsOpen || !app.detailsTop.children.length;
  }
  /* 상세내역 맨 위: 보고의 나머지와 48시간 안의 일 모두(계정판이 있을 때), 다가오는 일 모두(첫 화면에 다 못 보였을 때), 진단 모두 */
  function renderDetailsTop(b, boarded = false) {
    const rest = boarded && b.report ? b.report.items.slice(b.report.shown.length) : [];
    const all = boarded ? b.soon?.all || [] : b.soon && b.soon.more ? b.soon.all : [], d = b.diag;
    const key = JSON.stringify([rest, all, d && d.items, d && d.manual]);
    if (app.detailsTop.dataset.key === key) return;
    app.detailsTop.dataset.key = key;
    const parts = [];
    if (rest.length) {
      parts.push(core.el('p', 'details-h', '나머지 보고'));
      const ol = core.el('ol', 'report'); ol.setAttribute('aria-label', '솔리오 보고 나머지'); ol.append(...rest.map(reportItem)); parts.push(ol);
    }
    if (all.length) {
      parts.push(core.el('p', 'details-h', '48시간 안에 다가오는 일'));
      const ol = core.el('ol', 'soon'); ol.setAttribute('aria-label', '48시간 안에 다가오는 일 모두'); ol.append(...all.map(soonItem)); parts.push(ol);
    }
    if (d && d.items && d.items.length) {
      parts.push(core.el('p', 'details-h', '구독마다 본 오늘 진단'));
      for (const i of d.items) {
        const p = core.el('p', 'diag-line');
        p.append(core.el('b', '', i.name), core.el('em', '', i.word), core.el('span', '', [i.say, i.more, i.scope ? '(' + i.scope + ')' : ''].filter(Boolean).join(' ')));
        parts.push(p);
      }
    }
    if (d && d.manual) parts.push(core.el('p', 'diag-cost', d.manual));
    app.detailsTop.replaceChildren(...parts);
  }

  /* ── 일감 겹창(한 목록 설계 3-7) ──
     겹창은 「처음 안내」의 그릇이다. 옛 일반 일감 카드, 그 뒤의 카드 더미, 머리 줄의 「다음 일」은 한 목록 판 2에서 걷었다.
     오늘 목록에서 누른 일이 줄에서 빠지면 왼쪽 위 구가 한 번 웃는다. 겹창이 서 있으면 true */
  let todoFlash = null;
  /* 로비: 로그인을 묻는 동안과 「한 번에 처리」 카드가 선 동안만 바탕이 로비 색이다(유호님 11-26 「두 화면만 바꿔」). 그 밖의 방은 검정 그대로다.
     12-06부터 원색 노랑 대신 라이트(시안 A 스튜디오 화이트 #F4F5F7)와 다크(시안 B 새틴 블랙 #0A0A0C) 두 테마다(솔리오_로비리디자인_20261206 설계 1절).
     어느 쪽인지는 html[data-theme](day · night · system)과 시스템 설정으로 정하고, .orb-stage[data-lobby-theme]에 light 또는 dark로 적는다 */
  const LOBBY_RGB_LIGHT = [244, 245, 247];
  // 다크 로비는 솔리오 무대와 끊김 없이 이어지는 순흑이다(2026-12-06 유호님 최종 「기존 솔리오 톤 유지」)
  const LOBBY_RGB_DARK = [0, 0, 0];
  let lobbyNow = null, lobbyThemeNow = null;
  const lobbyTheme = () => { try { return readResolvedTheme({ doc, win }); } catch { return 'dark'; } };
  function syncLobby() {
    const ui = stageEl.dataset.ui;
    // 공간 펼침이 열린 동안에는 로비를 끈다. 펼침 글자는 검정 바탕용이다(Fable F1)
    const theme = lobbyTheme();
    // 원클릭 콕핏은 다크(기본)에서 로비 덮개 없이 솔리오 순흑 무대 위에 바로 그린다. 라이트를 고른 사람에게만 로비(라이트) 바탕을 깐다
    // 커뮤니티 방은 어느 테마에서나 검정이라 그동안에도 끈다. 머리의 글과 구, 창 단추가 함께 밝은 글로 바뀐다
    const want = ui === 'ask' ? 'ask' : ui !== 'app' || stageEl.dataset.fan === '1' || 'community' in stageEl.dataset ? '' : 'todo' in stageEl.dataset ? 'todo' : ('oneclick' in stageEl.dataset || 'more' in stageEl.dataset || 'shop' in stageEl.dataset || 'ledger' in stageEl.dataset || 'work' in stageEl.dataset || 'custom' in stageEl.dataset || 'design' in stageEl.dataset || 'bizplan' in stageEl.dataset) && theme === 'light' ? 'oneclick' : '';
    if (want === lobbyNow && theme === lobbyThemeNow) return;
    lobbyNow = want; lobbyThemeNow = theme;
    if (stageEl.dataset.lobbyTheme !== theme) stageEl.dataset.lobbyTheme = theme;
    syncThemeBtn(theme);
    if (want) stageEl.dataset.lobby = want; else delete stageEl.dataset.lobby;
    core.stage.setBg?.(want ? (theme === 'dark' ? LOBBY_RGB_DARK : LOBBY_RGB_LIGHT) : [0, 0, 0]);
  }
  /* 머리 오른쪽의 조용한 테마 전환 단추. 밝으면 달, 어두우면 해가 보이고 누르면 반대 테마로 고정한다 */
  function syncThemeBtn(theme) {
    const label = theme === 'dark' ? '라이트 테마로 바꾸기' : '다크 테마로 바꾸기';
    if (app.themeBtn.getAttribute('aria-label') !== label) { app.themeBtn.setAttribute('aria-label', label); app.themeBtn.title = label; }
  }
  function toggleTheme() {
    const next = toggledTheme(lobbyTheme());
    let storage = null;
    try { storage = win.localStorage || null; } catch { storage = null; }
    applyTheme(next, { doc, storage });
    syncLobby();
    // PC 앱 설정 파일에도 남긴다. 받지 못하는 옛 본체여도 이 PC의 화면은 바뀐 채다
    const desk = options.rooms?.desktop;
    if (typeof desk?.update === 'function') { try { void Promise.resolve(desk.update({ theme: next })).catch(() => {}); } catch { /* 저장은 다음에 설정 방에서 할 수 있다 */ } }
  }
  const onThemeChange = () => { if (!core.disposed) syncLobby(); };
  function renderTodo(t) {
    const open = renderTodoCard(t);
    syncLobby();
    return open;
  }
  /* ── 머리의 「일감 · 사무실」 젤리 홈(솔리오_첫화면_20261201). 사무실을 볼 계정에만 선다. 회색 홈 안에 고른 칸만 흰 젤리 알약이고,
     칸을 옮기면 앞쪽 끝이 먼저 닿으며 옮겨 간다(유호님 11-27 젤리 알약). 움직임을 줄이면 바로 옮긴다 ── */
  let segAt = null; core.segOn = null;
  function placeJelly(move) {
    const b = app.segBtns.find(x => x.dataset.orbArg === core.segOn);
    if (!b || app.seg.hidden || !b.offsetWidth) return false;
    const to = { x: b.offsetLeft, w: b.offsetWidth }, j = app.segJelly;
    if (move && segAt && segAt.x !== to.x && !core.reduced() && typeof j.animate === 'function') {
      // 앞 움직임이 남아 있으면 끝으로 보낸다. 창이 가려져 시간이 멈춘 동안에도 알약이 옛 칸에 남지 않게, 조금 뒤 다시 끝으로 보낸다
      const settle = () => { try { for (const a of j.getAnimations?.() || []) a.finish(); } catch { /* 자리는 아래 style이 정한다 */ } };
      settle();
      win.setTimeout?.(settle, 520);
      const r = to.x > segAt.x, L = (a, c, k) => a + (c - a) * k;
      const l = r ? L(segAt.x, to.x, 0.22) : L(segAt.x, to.x, 0.78), rr = r ? L(segAt.x + segAt.w, to.x + to.w, 0.78) : L(segAt.x + segAt.w, to.x + to.w, 0.22);
      try {
        j.animate([{ transform: `translateX(${segAt.x}px) scaleY(1)`, width: segAt.w + 'px' }, { transform: `translateX(${l}px) scaleY(.88)`, width: (rr - l) + 'px', offset: 0.45 },
          { transform: `translateX(${to.x}px) scaleY(1.05)`, width: to.w + 'px', offset: 0.78 }, { transform: `translateX(${to.x}px) scaleY(1)`, width: to.w + 'px' }], { duration: 480, easing: 'cubic-bezier(.3,.7,.25,1)' });
      } catch { /* 움직임 없이 옮긴다 */ }
    }
    const tf = `translateX(${to.x}px)`, w = to.w + 'px';
    if (j.style.transform !== tf) j.style.transform = tf;
    if (j.style.width !== w) j.style.width = w;
    segAt = to;
    return true;
  }
  function renderSeg(s) {
    const g = s.mode === 'app' && s.room?.space === 'solio' ? s.room.seg || null : null;
    app.seg.hidden = !g;
    // 젤리 홈이 서 있는지 무대에 적는다. 좁은 창(760px 아래)에서는 홈이 머리 둘째 줄로 내려가고 본문이 그만큼 내려간다(solio-oneclick-hub.css, GPT 검수 GB2)
    if (g) { if (stageEl.dataset.seg !== '1') stageEl.dataset.seg = '1'; } else if ('seg' in stageEl.dataset) delete stageEl.dataset.seg;
    if (!g) { segAt = null; core.segOn = null; return; }
    const was = core.segOn;
    core.segOn = g.on;
    // 4축의 앞 셋(오늘 · 원클릭 · 사무실). 사무실 축을 볼 수 없는 계정에는 「사무실」 칸이 숨는다
    const tabs = Array.isArray(g.tabs) ? g.tabs : ['work', 'office'];
    for (const b of app.segBtns) { const show = tabs.includes(b.dataset.orbArg); if (b.hidden !== !show) b.hidden = !show; }
    // 어느 칸에도 속하지 않는 방(설정 · 내 계정 곁방, 사무실 축 없는 회원의 구독)이면 on이 null이다. 고른 칸 없이 젤리 알약을 숨기고,
    // 자판으로 탭 줄에 들어올 수 있게 보이는 첫 칸만 Tab 자리를 가진다. 칸을 누르면 바로 그 칸에 알약이 선다(Fable 검수 F4)
    const none = g.on == null, first = none ? app.segBtns.find(b => !b.hidden) : null;
    for (const b of app.segBtns) {
      const on = !none && b.dataset.orbArg === g.on;
      if (b.getAttribute('aria-selected') !== String(on)) b.setAttribute('aria-selected', String(on));
      b.tabIndex = on || b === first ? 0 : -1;
    }
    if (app.segJelly.hidden !== none) app.segJelly.hidden = none;
    if (none) { segAt = null; core.segOn = null; }
    // 사무실에 새 소식이 있으면 「사무실」 칸에 작은 점이 붙는다(옛 오브제 줄의 느낌표 자리, 사무실 구현설계 7절)
    app.segDot.hidden = !g.alert;
    const label = g.alert ? 'AI 직원, 새 소식' : 'AI 직원';
    const officeTab = app.segBtns.find(b => b.dataset.orbArg === 'office');
    if (officeTab && officeTab.getAttribute('aria-label') !== label) officeTab.setAttribute('aria-label', label);
    // 처음 그릴 때는 글꼴이 아직 자리를 잡지 않았을 수 있어 다음 장에서 한 번 더 놓는다
    if (!none && (!placeJelly(was !== null && was !== g.on) || was === null)) win.requestAnimationFrame?.(() => { if (!core.disposed) placeJelly(false); });
  }
  function renderTodoCard(t) {
    if (t) {
      if (todoFlash === null) todoFlash = t.flash;
      else if (t.flash > todoFlash) { todoFlash = t.flash; void core.stage.setMood?.('smile', 1100); core.sound.done?.(); }
    }
    const fr = t?.open && t.firstrun ? t.firstrun : null;
    // 처음 안내를 내려 읽다가 마치면 다음에 열 때 맨 위부터 보인다
    if (core.frView.shown() && !fr && core.todoWrap.scrollTop > 0) core.todoWrap.scrollTop = 0;
    core.frView.render(fr);
    if (fr) { if (stageEl.dataset.todo !== '1') stageEl.dataset.todo = '1'; } else if ('todo' in stageEl.dataset) delete stageEl.dataset.todo;
    return !!fr;
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    setText, button, renderAsk, renderSwitch, layoutSwitch, renderRows, setDetails, toggleBoardFold, renderBrief, lobbyTheme, syncLobby,
    toggleTheme, onThemeChange, renderTodo, placeJelly, renderSeg,
  });

  // 다리를 잇고 하위 화면이나 조종기를 세우는 문장. 모든 조각의 이름이 실린 뒤 원래 차례로 돈다
  return function init() {
    core.darkQuery = (() => { try { return win.matchMedia?.(DARK_QUERY) || null; } catch { return null; } })();
    try { core.darkQuery?.addEventListener?.('change', onThemeChange); } catch { /* 시스템 테마를 못 들으면 고른 값만 따른다 */ }
    doc.addEventListener?.(THEME_EVENT, onThemeChange);
    stageEl.dataset.lobbyTheme = lobbyTheme();
  };
}
