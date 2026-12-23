// 방문자 분석, 계정 건강, 원클릭 백업 판과 그 펼침 줄 그리기.
// 조립: ../orb-face-view.mjs
import { rowSpeech } from '../site-visits-model.mjs';
import { NEAR, workflowBoardBounds, workflowBoardTopUnder } from './view-markup.mjs';

export function installViewHealth(core) {
  const { onAction, doc, win, app, asideBoxes, readRooms, readBoxes } = core;

  /* ── 방문자 분석의 방(시안 buildVis)과 계정 건강의 방(계정건강 시안 build). 요약에서 온 글이 섞이므로 모두 textContent로만 넣는다
     (사이트방문 설계 6절, 검토 P2-5, 계정건강 PC앱_구현설계 4절) ── */
  function el(tag, cls, text) {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  /* 장면은 1분마다 새로 온다(상대 시각, 다시 읽은 요약). 줄의 차례가 같으면 그 자리의 줄을 고쳐 쓰고,
     차례가 달라 새로 지을 때도 펼친 줄, 눌러 고정한 줄, 자판 초점을 줄 이름(key)으로 되살린다(0.4.97 공개 후보 검수 A2) */
  function renderRead(box, v) {
    const key = v && v.visible ? JSON.stringify([v.say, v.then, v.when, v.scope, v.rows, v.acts || null, v.board || null, v.door || null, v.foot || null, v.note || null]) : '';
    if (key === box.key) return;
    box.key = key;
    if (box.acts) renderActs(box.acts, key && Array.isArray(v.acts) ? v.acts : [], key && v.board ? v.board.main : null);
    // 알림 줄은 숨기지 않고 글만 바꾼다(낭독기가 새 글을 놓치지 않게). 빈 줄은 CSS가 자리를 접는다
    if (box.note) core.setText(box.note, key ? v.note || '' : '');
    if (box === readRooms.backup) { renderBoard(key && v.board ? v.board : null); renderDoor(key && v.door ? v.door : null); renderFoot(key && v.foot ? v.foot : null); }
    clearTimeout(core.visTimer);
    if (!key) clearTimeout(core.visLeave);
    core.setText(box.say, key ? v.say : '');
    core.setText(box.then, key ? v.then : '');
    core.setText(box.when, key ? v.when : '');
    core.setText(box.scope, key ? v.scope : '');
    const rows = key && Array.isArray(v.rows) ? v.rows : [];
    const old = [...box.rows.querySelectorAll('button.row[data-vis]')];
    if (rows.length && old.length === rows.length && old.every((b, i) => b.dataset.vis === String(rows[i].key))) {
      rows.forEach((r, i) => fillVisRow(old[i], r));
    } else {
      const kept = new Map(rows.length ? old.filter(b => b.classList.contains('opened')).map(b => [b.dataset.vis, b.classList.contains('pin')]) : []);
      const focused = rows.length ? old.find(b => b === doc.activeElement)?.dataset.vis : undefined;
      box.rows.replaceChildren(...rows.flatMap(visRow));
      // 펼침을 먼저 되살린다. 초점을 옮기면 모양이 계산되어, 그 뒤에 붙인 펼침은 처음부터 다시 펼쳐진다
      for (const b of box.rows.querySelectorAll('button.row[data-vis]')) if (kept.has(b.dataset.vis)) { setMore(b, true); if (kept.get(b.dataset.vis)) b.classList.add('pin'); }
      const again = focused === undefined ? null : [...box.rows.querySelectorAll('button.row[data-vis]')].find(b => b.dataset.vis === focused);
      if (again) { core.restoringVis = true; try { again.focus({ preventScroll: true }); } catch {} finally { core.restoringVis = false; } }
    }
    box.rows.hidden = !rows.length;
  }
  /* 한 몸(11-26): 방 안에 엔진 화면을 열었으면 띠 아래에 「← 원클릭 › 이름」 길을 세운다. 그 아래를 본체의 엔진 화면 자리가 채운다 */
  function renderDoor(d) {
    app.bakDoor.hidden = !d;
    app.backup.classList.toggle('bak-in-door', !!d);
    core.setText(app.bakDoorNm, d ? d.name : '');
  }
  /* 원클릭 판 맨 아래 한 줄: 옛 판 안내 · 올리는 중 · 올림. 단추는 설정 → 업데이트로 간다(2026-12-07 통합 업데이트) */
  function renderFoot(f) {
    app.bakFoot.hidden = !f;
    app.bakFoot.classList.toggle('done', !!f?.done);
    core.setText(app.bakFootSay, f ? f.say : '');
    app.bakFootGo.hidden = !f?.act;
    if (f?.act) {
      core.setText(app.bakFootGo, f.act.label);
      app.bakFootGo.dataset.orbAct = f.act.act || 'open-settings-update';
      app.bakFootGo.dataset.orbArg = f.act.arg || '';
    }
  }
  /* 길 아래 높이(CSS px). 길이 서 있지 않으면 null이다. 본체는 이 아래에 엔진 화면을 붙인다 */
  function backupDoorTop() {
    if (!app.bakDoor || app.bakDoor.hidden || app.backup.hidden) return null;
    const r = app.bakDoor.getBoundingClientRect?.();
    return r && r.height > 0 ? Math.ceil(r.bottom + 10) : null;
  }
  /* 워크플로우 방에서 솔리오 머리 줄(작은 구 · 이름 · 오브제 줄) 아래 높이(CSS px, 76~160). 방이 보이지 않으면 null이다.
     본체는 이 아래에 계기판을 붙인다. 머리 줄의 구와 단추는 그대로 보이고 눌린다 */
  const boardBounds = () => workflowBoardBounds({ room: app.workflows, band: [app.here, app.seg, app.rail, core.subnavEl], height: win.innerHeight });
  // 협업 지도의 두 탭이 서 있으면 계기판은 그 탭 줄 아래에 선다(탭을 가리지 않는다)
  function workflowBoardTop() { core.placeWfTabs(); return workflowBoardTopUnder(boardBounds()?.top ?? null, core.wfMapView.tabsBottom()); }
  /* 계기판 자리 아래에 비워 둘 높이(CSS px, 0~160). 창 아래로 내려간 「다음 일」 줄이 있을 때만 0보다 크다(GPT 검수 GA5) */
  function workflowBoardBottom() { return boardBounds()?.bottom ?? 0; }
  /* 백업 방의 할 일 단추. 다시 그려도 누르던 단추(같은 동작과 낱말)에 초점을 되돌린다 */
  function renderActs(box, acts, main = null) {
    const fa = doc.activeElement, had = fa && box.contains(fa) ? `${fa.dataset.orbAct}|${fa.dataset.orbArg || ''}` : null;
    // 원클릭 판의 큰 단추(흰 알약)가 맨 앞이다. 엔진이 일하는 동안은 누를 수 없고 이름이 하는 일을 말한다
    const lead = main ? [core.button('go main', main.label, { 'data-orb-act': 'backup-oneclick', 'data-orb-arg': '', 'aria-disabled': main.disabled ? 'true' : null })] : [];
    box.replaceChildren(...lead, ...acts.slice(0, 4).map(a => {
      const b = core.button(a.primary ? 'reread lead' : 'reread', a.label, { 'data-orb-act': a.act, 'data-orb-arg': a.arg || '' });
      if (a.disabled) b.setAttribute('aria-disabled', 'true');
      return b;
    }));
    box.hidden = !acts.length && !main;
    if (had) { const again = [...box.children].find(b => `${b.dataset.orbAct}|${b.dataset.orbArg || ''}` === had); try { (again || box.children[0])?.focus({ preventScroll: true }); } catch {} }
  }
  /* ── 원클릭 판(11-23, docs/디자인/솔리오_원클릭_20261123). 왼쪽은 드라이브 하나, 오른쪽은 네 줄과 묶음 셋이다.
     부분마다 마지막으로 그린 글을 열쇠로 두어 2초마다 오는 판에서 바뀐 곳만 다시 그린다. 사람이 연 묶음과 다시 편 네 줄은 다시 그려도 지킨다 ── */
  const board = { keys: {}, open: new Set(), unfold: '', key: '', sum: false, at: null };
  function paintPart(name, value, paint) {
    const k = JSON.stringify(value ?? null);
    if (board.keys[name] === k) return;
    board.keys[name] = k;
    paint();
  }
  function renderBoard(v) {
    app.bakBoard.hidden = !v;
    if (!v) { board.keys = {}; app.bakHelper.hidden = true; return; }
    board.key = v.key || '';
    paintPart('drive', v.drive, () => paintDrive(v.drive || {}));
    paintPart('steps', v.steps, () => paintSteps(Array.isArray(v.steps) ? v.steps : []));
    paintPart('sum', v.sum, () => paintSum(v.sum));
    paintPart('groups', v.groups, () => paintGroups(Array.isArray(v.groups) ? v.groups : []));
    board.sum = !!v.sum;
    board.at = v.at || null;
    applyFold();
    placeHelper(board.at);
  }
  function paintDrive(d) {
    const box = app.bakDrive;
    if (d.empty) { box.replaceChildren(el('p', 'd-lab', '남은 공간'), el('p', 'd-empty', d.empty)); return; }
    const lab = el('p', 'd-lab', d.label);
    if (d.at) lab.append(el('span', '', d.at));
    const big = el('p', 'd-big');
    big.append(el('b', 'd-free', d.free), el('span', 'd-unit', d.unit));
    const bar = el('div', 'd-bar');
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', d.aria || '');
    const fill = el('i', 'd-fill');
    fill.style.width = `${Number(d.freePct) || 0}%`;
    bar.append(fill);
    const ticks = el('div', 'd-ticks');
    ticks.setAttribute('aria-hidden', 'true');
    ticks.append(el('span', 't0', '0'), el('span', 't2', d.max));
    if (Number.isFinite(d.linePct)) {
      const line = el('i', 'd-line');
      line.style.left = `${d.linePct}%`;
      bar.append(line);
      // 정한 선 글자는 막대 안쪽에 머물게 하고, 양 끝 글자와 겹치면 그 끝 글자를 뺀다(카본 A7)
      const tl = el('span', 'tl', d.lineLabel);
      tl.style.left = `${Math.max(8, Math.min(92, d.linePct))}%`;
      ticks.append(tl);
      if (d.linePct < 18) ticks.querySelector('.t0')?.remove();
      if (d.linePct > 82) ticks.querySelector('.t2')?.remove();
    }
    const parts = [lab, big, bar, ticks];
    if (d.pred) parts.push(el('p', d.below ? 'd-pred below' : 'd-pred', d.pred));
    if (d.pace) parts.push(el('p', 'd-pace', d.pace));
    // 둘째 드라이브부터는 한 줄 막대. 넷 이상이면 셋째부터 접는다(PC 진단 설계 5.1)
    const row = r => {
      const box2 = el('div', r.below ? 'd-row below' : 'd-row');
      const head = el('p', 'd-row-h');
      head.append(el('b', '', r.label), el('span', 'd-row-size', r.size), el('span', 'd-row-free', r.free));
      const mini = el('div', 'd-mini');
      mini.setAttribute('role', 'img');
      mini.setAttribute('aria-label', r.aria || '');
      const f = el('i', 'f');
      f.style.width = `${Number(r.freePct) || 0}%`;
      mini.append(f);
      if (Number.isFinite(r.linePct)) { const l = el('i', 'l'); l.style.left = `${r.linePct}%`; mini.append(l); }
      box2.append(head, mini);
      return box2;
    };
    if (d.rows?.length) {
      const rows = el('div', 'd-rows');
      rows.append(...d.rows.map(row));
      if (d.folded?.length) {
        // 다시 그려도 손님이 펼쳐 둔 목록은 펼친 채로 둔다(카본 A2)
        const wasOpen = !!box.querySelector('.d-more')?.open;
        const more = el('details', 'd-more');
        more.open = wasOpen;
        more.append(el('summary', '', d.foldLabel), ...d.folded.map(row));
        rows.append(more);
      }
      parts.push(rows);
    }
    if (d.hidden) parts.push(el('p', 'd-pace', d.hidden));
    box.replaceChildren(...parts);
  }
  function stepCells(r, sumRow = false) {
    const cells = [el('span', 's-no', sumRow ? '' : r.no), el('span', 's-nm', r.nm), el('span', 's-mid', r.mid), el('span', 's-val', r.val)];
    return cells;
  }
  function paintSteps(steps) {
    app.bakSteps.replaceChildren(...steps.map(r => {
      const li = el('li', `one-step${r.state ? ` ${r.state}` : ''}${r.can ? ' can' : ''}${r.ok ? ' ok' : ''}`);
      li.dataset.k = r.k;
      li.append(...stepCells(r));
      if (Number.isFinite(r.p)) { const bar = el('i', 's-bar'); bar.style.setProperty('--p', String(Math.max(0, Math.min(1, r.p)))); li.append(bar); }
      return li;
    }));
  }
  function paintSum(sum) {
    const b = app.bakSum;
    b.hidden = !sum;
    if (!sum) { b.replaceChildren(); return; }
    b.replaceChildren(...stepCells(sum, true), el('i', 'g-ch'));
  }
  /* 끝나면 네 줄을 한 줄로 접는다. 사람이 다시 펴면 그 누름(열쇠)이 바뀔 때까지 편 채로 둔다 */
  function applyFold() {
    const folded = board.sum && board.unfold !== board.key;
    app.bakFlow.classList.toggle('folded', folded);
    app.bakSum.setAttribute('aria-expanded', String(!folded));
  }
  function paintGroups(groups) {
    app.bakGroups.replaceChildren(...groups.map(g => {
      const wrap = el('div', `g${board.open.has(g.k) ? ' open' : ''}`);
      wrap.dataset.g = g.k;
      const head = el('button', 'g-h');
      head.type = 'button';
      head.dataset.bakG = g.k;
      head.setAttribute('aria-expanded', String(board.open.has(g.k)));
      head.append(el('span', 'g-nm', g.nm), el('span', 'g-mid', g.mid), el('span', `g-val gr-${g.k}`, g.val), el('i', 'g-ch'));
      const body = el('div', 'g-b'), inner = el('div', 'g-in');
      // 접힌 속은 화면 낭독기와 Tab이 지나간다(카본 A9)
      body.inert = !board.open.has(g.k);
      body.setAttribute('aria-hidden', String(!board.open.has(g.k)));
      (Array.isArray(g.items) ? g.items : []).forEach((it, j) => {
        const row = el('div', 'it');
        row.style.setProperty('--j', String(j));
        const t = el('p', 'it-t');
        t.append(el('b', '', it.nm));
        if (it.cnt) t.append(el('span', 'cnt', it.cnt));
        if (it.how) t.append(el('small', '', it.how));
        row.append(t, el('span', `it-v gr-${g.k}`, it.val));
        inner.append(row);
      });
      body.append(inner);
      wrap.append(head, body);
      return wrap;
    }));
  }
  function toggleGroup(k) {
    const on = !board.open.has(k);
    if (on) board.open.add(k); else board.open.delete(k);
    const g = app.bakGroups.querySelector(`.g[data-g="${k}"]`);
    g?.classList.toggle('open', on);
    g?.querySelector('.g-h')?.setAttribute('aria-expanded', String(on));
    const body = g?.querySelector('.g-b');
    if (body) { body.inert = !on; body.setAttribute('aria-hidden', String(!on)); }
  }
  /* 작은 구(솔리오의 분신)가 지금 일하는 줄의 번호 자리에 앉는다. 일하는 줄이 없으면 숨는다 */
  function placeHelper(at) {
    const h = app.bakHelper;
    const row = at && !app.bakFlow.classList.contains('folded') ? app.bakSteps.querySelector(`.one-step[data-k="${at}"]`) : null;
    for (const r of app.bakSteps.querySelectorAll('.one-step.at')) if (r !== row) r.classList.remove('at');
    if (!row) { h.hidden = true; return; }
    row.classList.add('at');
    h.hidden = false;
    h.style.transform = `translateY(${row.offsetTop + row.offsetHeight / 2 - 11}px)`;
  }
  function visRow(r) {
    const b = el('button', 'row');
    b.type = 'button';
    b.dataset.vis = String(r.key);
    b.setAttribute('aria-expanded', 'false');
    const more = el('div', 'more');
    more.setAttribute('aria-hidden', 'true');
    // 접힌 안쪽의 단추(시스템 건강의 결정 · 되돌리기)는 Tab 차례에서 빠진다. 펼치면 setMore가 푼다
    more.inert = true;
    more.append(el('div', 'more-in'));
    fillVisRow(b, r, more);
    return [b, more];
  }
  /* 줄 하나의 글을 쓴다. 펼침, 고정, 초점은 건드리지 않는다 */
  function fillVisRow(b, r, more = b.nextElementSibling) {
    b.classList.toggle('now', !!r.now);
    b.classList.toggle('fix', !!r.fix);
    b.classList.toggle('unread', !!r.unread);
    const label = rowSpeech(r);
    if (b.getAttribute('aria-label') !== label) b.setAttribute('aria-label', label);
    const parts = [['nm', r.nm], ['mid', r.mid], ['val', r.val], ['when', r.when]];
    if (b.children.length === parts.length && parts.every(([cls], k) => b.children[k].className === cls)) parts.forEach(([, text], k) => core.setText(b.children[k], text == null ? '' : String(text)));
    else b.replaceChildren(...parts.map(([cls, text]) => el('span', cls, text)));
    const inner = more?.firstElementChild;
    if (!inner) return;
    const moreKey = JSON.stringify(Array.isArray(r.more) ? r.more : []);
    if (core.moreKeys.get(inner) === moreKey) return;
    core.moreKeys.set(inner, moreKey);
    // 안쪽 단추에 초점이 있었으면 다시 지은 뒤 같은 동작과 인자의 단추로 돌린다(되돌리기의 두 번째 누름을 자판으로도 이어 누른다)
    const fa = doc.activeElement, had = fa && inner.contains(fa) && fa.dataset?.orbAct ? `${fa.dataset.orbAct}|${fa.dataset.orbArg || ''}` : null;
    inner.replaceChildren();
    let j = 0, firstDo = true;
    const put = n => { n.style.setProperty('--j', String(j++)); inner.append(n); };
    for (const item of Array.isArray(r.more) ? r.more : []) {
      const [kind, a, c, val, when, mark] = Array.isArray(item) ? item : [];
      if (kind === 'say') put(el('p', 'more-say', a));
      else if (kind === 'note') put(el('p', 'more-note', a));
      // 계정 건강(계정건강 PC앱_구현설계 10절 「그릴 것」): 구역 이름, 풀어 쓴 글, 이름과 밝은 글(잘하고 있는 것 · 다음 목표 · 할 일)
      else if (kind === 'head') put(el('p', 'more-head', a));
      else if (kind === 'text') put(el('p', 'more-text', a));
      else if (kind === 'good' || kind === 'goal' || kind === 'do') {
        // 할 일의 첫 줄 위에는 가는 줄을 긋는다(신호 줄과 틈을 둔다)
        const row = el('div', `row sub ${kind}${kind === 'do' && firstDo ? ' first' : ''}`);
        if (kind === 'do') firstDo = false;
        row.append(el('span', 'nm', a), el('span', 'mid', c));
        put(row);
      } else if (kind === 'flow') {
        // 조회 1,000번이 가는 길: 단계가 가로로 놓이고 새는 단계만 밝다. 맨 앞 「조회 1,000」은 모델이 세운다
        const flow = el('div', 'flow');
        flow.setAttribute('role', 'list');
        for (const step of Array.isArray(a) ? a : []) {
          if (!step || typeof step !== 'object') continue;
          const cell = el('div', step.leak ? 'step leak' : 'step');
          cell.setAttribute('role', 'listitem');
          const name = el('i', '', step.name);
          if (step.verdict) name.append(el('em', '', step.verdict));
          cell.append(el('b', '', step.big), name, el('span', '', step.text));
          flow.append(cell);
        }
        put(flow);
        if (c) put(el('p', 'more-text', c));
      }
      else if (kind === 'week') {
        const days = (Array.isArray(c) ? c : []).map(x => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, x) : 0));
        const top = Math.max(1, ...days);
        const row = el('div', 'row sub row-plain'), week = el('span', 'week');
        week.setAttribute('role', 'img');
        week.setAttribute('aria-label', `지난 7일의 하루 방문 수 ${days.join(', ')}`);
        days.forEach((x, k) => { const i = el('i', k === days.length - 1 ? 'today' : ''); i.style.setProperty('--h', Math.round((x / top) * 100) + '%'); week.append(i); });
        row.append(el('span', 'nm', a), week, el('span', 'val', val));
        put(row);
      } else if (kind === 'row') {
        // 여섯째 칸이 참이면 밝다(계정 건강의 나쁨 판정). 방문자 분석의 줄은 다섯 칸이다
        const row = el('div', mark ? 'row sub now' : 'row sub');
        row.append(el('span', 'nm', a), el('span', 'mid', c), el('span', 'val', val), el('span', 'when', when));
        put(row);
      } else if (kind === 'gauge') {
        // 시스템 건강(12-02): 몫을 그은 선(방의 gauge와 같다). 선은 낭독하지 않고 이름, 값, 오른쪽 칸을 읽는다
        const row = el('div', 'row sub'), g = el('span', 'gauge'), bar = el('i');
        g.setAttribute('aria-hidden', 'true');
        bar.style.setProperty('--v', Math.max(0, Math.min(100, Number(c) || 0)) + '%');
        g.append(bar);
        row.append(el('span', 'nm', a), g, el('span', 'val', val || ''), el('span', 'when', when || ''));
        put(row);
      } else if (kind === 'acts') {
        // 시스템 건강(12-02): 줄 안의 글 단추. 정해진 동작(data-orb-act)과 인자만 싣는다. 'warn'은 한 번 더 누르면 되는 단추, 'off'는 지금 누를 수 없는 단추다
        const p = el('p', 'more-acts');
        if (c) p.append(el('span', 'lab', c));
        for (const spec of Array.isArray(a) ? a : []) {
          const [label, act, arg, fl] = Array.isArray(spec) ? spec : [];
          if (typeof act !== 'string' || !act) continue;
          const f = String(fl || '').split(' ').filter(Boolean), q = core.button(['quiet', f.includes('warn') ? 'warn' : ''].filter(Boolean).join(' '), label, { 'data-orb-act': act, 'data-orb-arg': arg == null ? '' : String(arg) });
          if (f.includes('off')) q.setAttribute('aria-disabled', 'true');
          p.append(q);
        }
        put(p);
      }
    }
    if (had) { const again = [...inner.querySelectorAll('[data-orb-act]')].find(x => `${x.dataset.orbAct}|${x.dataset.orbArg || ''}` === had); core.restoringVis = true; try { (again || b).focus({ preventScroll: true }); } catch {} finally { core.restoringVis = false; } }
  }
  /* 칸을 닫은 뒤 초점이 돌아갈 곳: 칸을 연 줄. 줄이 화면에 없으면(머리의 「계정 더하기」로 연 숨은 add 줄) 방 머리 단추로 돌린다(GA3 · Fable F4) */
  function moreHome(rb) {
    let hid = !!rb.hidden;
    if (!hid && rb.offsetParent === null) { try { hid = win.getComputedStyle?.(rb)?.display === 'none'; } catch {} }
    return hid ? rb.closest('.room')?.querySelector('[data-aside-go]:not([hidden])') || rb : rb;
  }
  /* 줄 하나를 펼치거나 접는다. pin이면 눌러서 연 것이라 손이 떠나도 열려 있다. 접힌 안쪽의 단추는 Tab 차례에서 빠진다(inert) */
  function setMore(b, on) {
    const more = b.nextElementSibling;
    if (!more || !more.classList.contains('more')) return;
    // 펼친 채 고정한 줄(사무실 대화 짜임의 이 부서 칸 · 부서 없는 일 · 지금)은 접히지 않고 열고 닫는 알림도 보내지 않는다
    const fixed = b.classList.contains('fixed');
    if (fixed && !on) return;
    more.classList.toggle('open', on);
    more.inert = !on;
    if (on) more.removeAttribute('aria-hidden'); else more.setAttribute('aria-hidden', 'true');
    const was = b.classList.contains('opened');
    b.classList.toggle('opened', on);
    if (!fixed) b.setAttribute('aria-expanded', String(on));
    if (!on) b.classList.remove('pin');
    // 묻고 있던 줄을 접으면 물음을 거둔다(2단계 둘째 조각 설계 8.2)
    // 이미 접혀 있던 줄은 건드리지 않는다. 줄 끝 「지우기」를 빨리 두 번 누를 때 다른 칸을 접는 길이 방금 한 물음을 거두지 않게 한다(Fable F3)
    if (!on && was && more.querySelector('.quiet.warn')) core.disarmRow(b);
    // 지켜보는 줄(모델별 토큰, 계정 지우기)은 열고 접을 때 컨트롤러에 알린다. 그리는 중에 다시 그리지 않게 한 박자 뒤에 알린다
    if (was !== on && !fixed && b.dataset?.watch && b.dataset.key) {
      const room = b.closest('.room')?.dataset.room || '', key = b.dataset.key;
      setTimeout(() => { if (!core.disposed) onAction('room', { room, key, act: on ? 'row-open' : 'row-fold' }); }, 0);
    }
  }
  /* 한 줄을 펼치면 그 아래에 열려 있던 줄은 접는다. 위쪽 줄은 접지 않는다(접으면 손 밑의 줄이 위로 달아난다) */
  function openVis(b, pin = false) {
    if (b.classList.contains('fixed')) { setMore(b, true); return; }
    const box = b.parentElement, rows = box ? [...box.querySelectorAll(':scope > button.row')] : [], i = rows.indexOf(b);
    if (i < 0) return;
    rows.forEach((r, k) => { if (k > i && !r.classList.contains('pin')) setMore(r, false); });
    if (pin) b.classList.add('pin');
    // 계정 관리(12-02): 안쪽은 목록 위에 뜨는 오른쪽 칸 하나다. 다른 줄의 칸은 접고, 칸을 누른 줄 높이에 세운다
    if (box.closest('[data-room="manage"]')) {
      rows.forEach(r => { if (r !== b) setMore(r, false); });
      core.placePanel(b);
      setMore(b, true);
      // 열린 뒤의 높이로 다시 잰다. 닫힌 칸은 높이가 0이라 아래쪽 줄에서 칸 밑이 창 밖으로 나갔다(12-09 유호님 지적)
      core.placePanel(b);
      const w = doc?.defaultView;
      w?.requestAnimationFrame?.(() => { if (!core.disposed && b.nextElementSibling?.classList.contains('open')) core.placePanel(b); });
      return;
    }
    setMore(b, true);
  }
  /* box를 주면 그 줄 묶음만, 아니면 구독 줄, 방문자 분석과 계정 건강의 줄, 방의 줄을 모두 접는다 */
  function closeMores(all = false, box = null) {
    for (const c of box ? [box] : [...readBoxes, app.rows, ...asideBoxes]) for (const b of c.querySelectorAll(':scope > button.row')) if (all || !b.classList.contains('pin')) setMore(b, false);
  }
  // 줄은 마우스를 올리거나 Tab 초점이 지나가기만 해서는 열지 않는다. 누르거나 Enter, Space를 쳐야 열린다(12-03 유호님 「마우스오버하면 계속 자동으로 목록이 내려가져서 멀미나고 어지러워」).
  // 머물면 열던 때는 목록을 훑기만 해도 줄 안쪽이 펼쳐져 아래 줄이 밀려 내려갔다
  const onVisOut = event => {
    const b = event.target?.closest?.('button.row[data-vis]');
    if (b && !b.contains(event.relatedTarget)) clearTimeout(core.visTimer);
  };
  const onVisEnter = () => { clearTimeout(core.visLeave); };
  const onVisLeave = event => { const box = event?.currentTarget || app.visRows; clearTimeout(core.visTimer); clearTimeout(core.visLeave); core.visLeave = setTimeout(() => { if (!core.disposed) closeMores(false, box); }, NEAR.close); };
  /* 구독 줄과 방의 줄(data-key)도 같은 규칙이다: 누를 때만 열리고, 묶음을 벗어나 머물면 고정하지 않은 줄이 접힌다 */
  const ROW_SEL = 'button.row[data-svc],button.row[data-key]';
  const onSubOut = event => {
    const b = event.target?.closest?.(ROW_SEL);
    if (b && !b.contains(event.relatedTarget)) clearTimeout(core.subTimer);
  };
  const onSubEnter = () => { clearTimeout(core.subLeave); };
  const onSubLeave = event => { const box = event?.currentTarget || app.rows; clearTimeout(core.subTimer); clearTimeout(core.subLeave); core.subLeave = setTimeout(() => { if (!core.disposed) closeMores(false, box); }, NEAR.close); };

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    el, renderRead, backupDoorTop, boardBounds, workflowBoardTop, workflowBoardBottom, board, applyFold, toggleGroup, placeHelper, moreHome,
    setMore, openVis, closeMores, onVisOut, onVisEnter, onVisLeave, onSubOut, onSubEnter, onSubLeave,
  });
}
