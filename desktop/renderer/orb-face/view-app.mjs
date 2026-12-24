// 앱 층, 화면 공유 고르기와 오브제 줄 그리기.
// 조립: ../orb-face-view.mjs
import { DESIGN_AXIS_PROGS } from '../solio-oneclick-hub.mjs';
import { NEAR, railSettleMs } from './view-markup.mjs';

export function installViewApp(core) {
  const { onAction, doc, stageEl, layers, app, readRooms } = core;

  function renderApp(s) {
    const room = s.room;
    core.setText(app.name, s.spaceLabel);
    // 구에 키보드 초점이 오면 이름이 굵어진다. 굵은 글자 폭을 미리 잡아 두는 글(orb-face.css [data-here-text]::after)을 같은 이름으로 맞춘다(PC 0.6.5 검수 F2)
    if (app.name?.dataset && app.name.dataset.name !== (s.spaceLabel || '')) app.name.dataset.name = s.spaceLabel || '';
    // 보이는 공간 이름이 낭독 이름에도 들어가게 한다(검수 A6, WCAG 2.5.3)
    const nameLabel = s.spaceLabel ? `${s.spaceLabel}, 다른 공간으로 가기` : '다른 공간으로 가기';
    if (app.nameBtn?.getAttribute?.('aria-label') !== nameLabel) app.nameBtn?.setAttribute?.('aria-label', nameLabel);
    app.orbBtn.setAttribute('aria-label', `지금 ${s.spaceLabel}. 다른 공간으로 가기`);
    app.legacyBack.hidden = s.mode !== 'legacy';
    // 창 안의 공간(PULSE, Workspace)을 닫는 자리(3단계 설계 검토 R6). 쓰던 글이 있으면 본체가 묻는다. 글은 공간마다다(4단계 6.1)
    if (app.bandClose) { app.bandClose.hidden = !s.bandClose; if (s.bandCloseLabel) core.setText(app.bandClose, s.bandCloseLabel); }
    renderShare(s.share || null);
    if (!room) {
      core.renderPlaces(null);
      core.renderMore(null);
      core.renderShop(null);
      core.renderLedger(null);
      core.renderWork(null, null);
      core.renderInbox(null);
      core.renderTodo(null);
      renderRail(s, [], null);
      core.renderSeg(s);
      core.lastProg = null;
      core.renderAsides(null, null);
      core.renderOffice(null, false);
      core.renderBizplan(null, false);
      core.renderOneclick(null, false);
      core.renderCustom(null, false);
      core.renderDesign(null, false);
      core.navNow = null; core.navUnder = '';
      core.syncSubnav();
      return;
    }
    const solio = room.space === 'solio';
    const prog = solio ? (room.prog || 'subs') : null;
    // 방이 열려 있으면 그 방 하나만 보인다(시안 #stage[data-aside])
    const asideName = s.aside && app.asides[s.aside] ? s.aside : null;
    app.solio.hidden = !solio || prog !== 'subs' || !!asideName;
    for (const [name, r] of Object.entries(readRooms)) r.room.hidden = prog !== name || !!asideName;
    app.office.hidden = prog !== 'office' || !!asideName;
    app.space.hidden = solio || !!asideName;
    // 「한 번에 처리」 카드가 서 있으면 그 한 장만 보인다(방은 그 뒤에 그대로 있다)
    // 곁방(계정 관리 따위)이 열려 있어도 머리 줄의 「다음 일」은 남는다. 그 방에서 끝낸 뒤 한 번 눌러 줄을 잇는다
    // 자리 셋이 선 회원 화면에서 이 겹창은 처음 안내의 그릇이다. 오른쪽 옛 요약(끝낸 일, 팀, 자주 쓰는 원클릭)은 세우지 않는다(한 목록 설계 4-5)
    const todoCard = solio && s.layer === 'app' && s.mode === 'app' && room.todo ? { ...room.todo, ...(asideName ? { open: false } : {}) } : null;
    const todoOpen = core.renderTodo(todoCard);
    if (todoOpen) { app.solio.hidden = true; for (const r of Object.values(readRooms)) r.room.hidden = true; app.office.hidden = true; }
    // 원클릭 허브와 사무실 하위 탭 줄(4축, 솔리오_로비리디자인_20261206 설계 3절 · 4절)
    core.renderOneclick(solio ? room : null, solio && s.layer === 'app' && s.mode === 'app' && prog === 'oneclick' && !!room.today?.visible && !asideName && !todoOpen);
    // 셋째 축 커스텀 목록(prog custom). 곁방이나 카드가 서면 숨는다
    core.renderCustom(solio ? room : null, solio && s.layer === 'app' && s.mode === 'app' && prog === 'custom' && !!room.custom && !asideName && !todoOpen);
    // 디자인실의 다섯 방(prog design-*). 곁방이나 카드가 서면 숨는다
    core.renderDesign(solio ? room.design || null : undefined, solio && s.layer === 'app' && s.mode === 'app' && DESIGN_AXIS_PROGS.includes(prog) && !!room.design?.open && !asideName && !todoOpen);
    // 머리의 탭 셋과 더 보기 방(한 목록 설계 4절)
    core.renderPlaces(solio && s.layer === 'app' && s.mode === 'app' ? room.places || null : null);
    core.renderMore(solio && s.layer === 'app' && s.mode === 'app' ? room.more || null : null, solio ? room.account || null : null);
    core.renderShop(solio && s.layer === 'app' && s.mode === 'app' && !asideName && !todoOpen ? room.shop || null : null, solio ? room.account || null : null);
    core.renderLedger(solio && s.layer === 'app' && s.mode === 'app' && !asideName && !todoOpen ? room.ledger || null : null, solio ? room.account || null : null);
    core.renderWork(solio && s.layer === 'app' && s.mode === 'app' && !asideName && !todoOpen ? room.work || null : null, solio ? room.account || null : undefined);
    // 사업계획서 방은 열린 동안 그 한 방만 보인다. 곁방이나 카드가 서면 숨기고 닫는다(다시 보이면 연다)
    core.renderBizplan(solio ? room.bizplan || null : undefined, solio && s.mode === 'app' && prog === 'bizplan' && !!room.bizplan?.open && !asideName && !todoOpen);
    core.syncLobby();
    // 머리 아래 한 줄은 어느 방에서나 돌아갈 곳과 지금 방을 말한다(처음 안내, 설정, 내 계정, 연결한 계정, 알림, 커뮤니티까지, 한 목록 설계 4-3 판 2)
    core.navNow = solio && s.layer === 'app' && s.mode === 'app' ? room.subnav || null : null;
    core.navUnder = solio && s.layer === 'app' && s.mode === 'app' ? room.places?.find(p => p.current)?.label || '' : '';
    core.syncSubnav();
    core.renderStatus(solio && s.layer === 'app' && s.mode === 'app' && !asideName && !todoOpen ? room.status || null : null);
    // 방문자 분석을 볼 수 없는 회원의 방문자와 사이트 방: 방문자 글자리를 접고 사이트 생존 점검 패널만 선다(설계 0절 P1-11)
    app.visits.classList.toggle('vis-off', solio && !room.visits?.visible);
    // 방은 「SOLIO ⌄」 펼침의 방 목록으로 옮겼고 사무실은 머리의 젤리 홈이다(솔리오_첫화면_20261201, 결정 12-01 「첫 화면 가」). 오브제 줄은 세우지 않는다
    renderRail(s, [], prog);
    core.renderSeg(s);
    core.setOn = asideName === 'settings';
    core.renderInbox(solio && s.layer === 'app' && s.mode === 'app' ? room.inbox || null : null);
    for (const [name, r] of Object.entries(readRooms)) core.renderRead(r, solio ? room[name] : null);
    core.renderWorkflowMap(solio ? room.workflows : null);
    // 가려진 방에서 그린 판은 줄 위치가 0이다. 원클릭 방이 보이면 작은 구를 그 자리에서 다시 놓는다(Fable F3)
    if (!app.backup.hidden) core.placeHelper(core.board.at);
    core.renderOffice(solio ? room.office : null, solio && prog === 'office' && !asideName && !todoOpen && s.layer === 'app' && s.mode === 'app');
    if (prog !== core.lastProg) {
      // 방을 옮기면 점검 완료 눈길을 바로 거둔다
      core.cancelSweepGaze();
      core.closeMores(true);
      if (core.lastProg !== null && prog && !asideName) enterRoom(prog);
      core.lastProg = prog;
    }
    core.renderAsides(asideName, s.rooms);
    // 알림함에서 연 설정은 그 줄(알림 · 업데이트)까지 한 번 내린다. 줄이 창 아래에 있으면 초점만으로는 보이지 않는다
    const look = solio && asideName === 'settings' ? room.inbox?.look || null : null;
    if (look && look.seq !== core.ibLook) { core.ibLook = look.seq; core.lookAtRow(core.rowByKey(app.asides.settings.rows, look.key)); }
    // 방이 가려진 동안(옛 화면, 다른 공간) 스크롤은 사건 없이 0으로 돌아온다. 그릴 때마다 위쪽 흐림 표시를 지금 스크롤에 맞춘다(0.4.97 검수 A3)
    for (const r of [app.solio, app.backup, app.visits, app.health, app.workflows, app.rsi, app.office, core.moreRoom, core.shopRoom, core.todoWrap, ...Object.values(app.asides).map(a => a.room)]) if (r.classList.contains('scrolled') && !(r.scrollTop > 0)) r.classList.remove('scrolled');
    if (core.ocEl.classList.contains('scrolled') && !(core.ocEl.scrollTop > 4)) core.ocEl.classList.remove('scrolled');
    if (core.cuEl.classList.contains('scrolled') && !(core.cuEl.scrollTop > 4)) core.cuEl.classList.remove('scrolled');
    if (core.dsEl.classList.contains('scrolled') && !(core.dsEl.scrollTop > 4)) core.dsEl.classList.remove('scrolled');
    layers.app.setAttribute('aria-label', solio ? '솔리오' : room.space === 'workspace' ? 'Workspace' : 'PULSE');
    if (solio) {
      const t = room.solio;
      core.setText(app.say, t.say);
      core.setText(app.then, t.then);
      core.renderRows(t);
      app.rows.classList.toggle('dim', Boolean(t.dim));
      // 비서 판(솔리오 구독 비서 설계 3절). 줄은 상세내역 안에 접혀 있다가 단추를 누르면 펼쳐진다(설계 3.5, 설계 검토 D9)
      const hasRows = Boolean((t.rows && t.rows.length) || (t.extra && t.extra.length)), fold = Boolean(t.brief?.fold) && hasRows;
      const fa = doc.activeElement, wasIn = fa && (app.rows.contains(fa) || app.detailsTop.contains(fa));
      const cardFeatureName = t.extra?.find(row => row?.cardFeatureName)?.cardFeatureName;
      core.detailsClosedLabel = cardFeatureName ? "상세내역과 " + cardFeatureName : "상세내역";
      core.renderBrief(t.brief || null, fold);
      app.rows.hidden = !hasRows || (fold && !core.detailsOpen);
      // 상태가 바뀌어(check → ready) 줄이 접히면 줄 안의 초점은 상세내역 단추로 옮긴다(화면 검수 A8)
      if (wasIn && app.rows.hidden && !app.details.hidden) { core.closeMores(true); try { app.details.focus({ preventScroll: true }); } catch {} }
      core.setText(app.read, t.read);
      app.reread.hidden = t.action !== 'reread';
      // 「구독 관리 열기」는 구독 줄이 있어 「다시 읽기」가 보일 때만 그 옆에 둔다(설계 검토 2차 4)
      app.subsManage.hidden = t.action !== 'reread' || !(t.rows && t.rows.length);
      // 연결한 구독이 없으면 먼저 할 일 하나(「구독 연결하기」)를 문장 바로 아래 꽉 찬 단추로 둔다. 맨 아래의 글 단추는 그동안 숨긴다(11-23 맹검)
      const start = t.state === 'none' && t.action === 'connect';
      app.subStart.hidden = !start;
      // 예시 계정판도 같은 때만 선다. 그동안 맨 위 문장을 한 단계 줄여 예시까지 한 화면에 든다
      app.subPeek.hidden = !start;
      app.solio.classList.toggle('peeking', start);
      app.connect.hidden = t.action !== 'connect' || start;
      app.recheck.hidden = t.action !== 'recheck-auth';
      // 계정 확인을 기다리는 문장은 낭독기에도 알린다(단추가 「사용할 수 없음」으로 바뀐 것만 읽히지 않게, 다시 검수 -e)
      // 앱 층이 보일 때에만 넣는다. 들어가는 움직임 동안(층이 inert) 먼저 넣으면 층이 보인 뒤 알릴 변화가 없다(다시 검수 -f)
      core.setText(app.solioStatus, s.layer === 'app' && t.state === 'waiting' ? [t.say, t.then].filter(Boolean).join(' ') : '');
      // 누를 수 없는 동안에도 disabled를 쓰지 않는다. 눌러 둔 단추가 disabled가 되면 브라우저가 초점을 body로 옮긴다(다시 검수 -d)
      core.setUnavailable(app.reread, Boolean(t.rereading) || s.busy);
      core.setUnavailable(app.recheck, Boolean(t.checking) || s.busy);
      app.reread.closest('.read').hidden = !t.read && (!t.action || start);
    } else {
      core.setText(app.spaceSay, room.say);
      core.setText(app.spaceThen, room.then);
      core.setText(app.spaceError, room.error);
      app.reopen.hidden = !room.action;
      // 배정이 걷힌 방은 같은 단추를 「솔리오로」로 쓴다(fix-all 화면 Fable F1)
      if (room.action) { core.setText(app.reopen, room.action.label); if (app.reopen.dataset.orbAct !== room.action.action) app.reopen.dataset.orbAct = room.action.action; }
      app.reopen.disabled = s.busy;
    }
  }

  /* ── Workspace 화면 공유 고르기(4단계 6.4). 화면과 창을 작은 그림과 이름으로 둔다. 움직임은 없다. 같은 물음은 다시 그리지 않는다 ── */
  let shareShown = null;
  function renderShare(share) {
    if (!app.share) return;
    if (!share) { if (!app.share.hidden) app.share.hidden = true; shareShown = null; return; }
    app.share.hidden = false;
    if (shareShown === share.id) return;
    shareShown = share.id;
    const tile = (item, index) => {
      const btn = doc.createElement('button');
      btn.type = 'button'; btn.className = 'share-tile'; btn.dataset.orbAct = 'share-pick'; btn.dataset.orbArg = String(index);
      const pic = doc.createElement('span'); pic.className = 'share-pic';
      if (item.thumb) { const img = doc.createElement('img'); img.alt = ''; img.src = item.thumb; img.draggable = false; pic.append(img); }
      const name = doc.createElement('span'); name.className = 'share-name'; name.textContent = item.name;
      btn.append(pic, name);
      btn.setAttribute('aria-label', `${item.kind === 'screen' ? '화면' : '창'} ${item.name} 공유하기`);
      return btn;
    };
    const screens = [], windows = [];
    share.items.forEach((item, index) => (item.kind === 'screen' ? screens : windows).push(tile(item, index)));
    app.shareScreens.replaceChildren(...screens);
    app.shareWindows.replaceChildren(...windows);
    app.shareScreensH.hidden = app.shareScreens.hidden = screens.length === 0;
    app.shareWindowsH.hidden = app.shareWindows.hidden = windows.length === 0;
  }

  /* ── 솔리오 안의 프로그램(시안 .rail) ── */
  function renderRail(s, programs, prog) {
    const on = s.mode === 'app' && programs.length > 0;
    app.rail.hidden = !on;
    // 같은 값은 다시 쓰지 않는다(장면은 1분마다 다시 그린다)
    if (on && stageEl.dataset.rail !== '1') stageEl.dataset.rail = '1'; else if (!on && 'rail' in stageEl.dataset) delete stageEl.dataset.rail;
    if (prog && stageEl.dataset.prog !== prog) stageEl.dataset.prog = prog; else if (!prog && 'prog' in stageEl.dataset) delete stageEl.dataset.prog;
    if (!on) { app.rail.classList.remove('near'); clearTimeout(core.progTimer); }
    let k = 0;
    for (const o of app.objs) {
      const p = programs.find(x => x.key === o.dataset.orbProg);
      o.hidden = !p;
      // 알림이 있는 프로그램(사무실)은 오브제에 느낌표가 붙는다. 다른 프로그램을 보고 있어도 붙는다(사무실 구현설계 7절)
      o.classList.toggle('news', !!p?.alert);
      if (!p) continue;
      // 이름이 펼쳐지는 늦춤(--k)은 보이는 차례로 준다. 가운데 오브제가 빠져도 펼치는 시간이 railSettleMs와 맞는다
      const at = String(k++);
      if (o.style.getPropertyValue('--k') !== at) o.style.setProperty('--k', at);
      const label = (p.note ? `${p.label}, ${p.note}` : p.label) + (p.alert ? ', 새 소식' : '');
      if (o.getAttribute('aria-label') !== label) {
        o.setAttribute('aria-label', label);
        const name = o.querySelector('.obj-n');
        const parts = [doc.createTextNode(p.label)];
        if (p.note) { const small = doc.createElement('small'); small.textContent = p.note; parts.push(small); }
        name.replaceChildren(...parts);
      }
      o.setAttribute('aria-current', String(o.dataset.orbProg === prog));
    }
    // 오브제 줄은 Tab 한 자리다. 연 오브제만 Tab 차례에 두고 줄 안은 좌우 화살표로 옮긴다.
    // 그래야 Tab이 연 프로그램의 방 안으로 바로 내려간다(0.4.97 최종 검수 F1: 구독 방에 Tab으로 들어가지 못했다)
    const shown = app.objs.filter(o => !o.hidden), current = shown.find(o => o.dataset.orbProg === prog) || shown[0];
    for (const o of shown) { const want = o === current ? '0' : '-1'; if (o.getAttribute('tabindex') !== want) o.setAttribute('tabindex', want); }
  }
  /* 다른 프로그램의 방이 뜰 때 안의 것들이 차례로 떠오른다(시안 flashRoom) */
  function enterRoom(prog) {
    const el = app.asides[prog]?.room || readRooms[prog]?.room || (prog === 'office' ? app.office : prog === 'bizplan' ? core.bizRoom : prog === 'oneclick' ? core.ocEl : prog === 'more' ? core.moreRoom : prog === 'shop' ? core.shopRoom : prog === 'ledger' ? core.ledgerRoom : prog === 'work' ? core.workEl : prog === 'custom' ? core.cuEl : DESIGN_AXIS_PROGS.includes(prog) ? core.dsEl : null) || app.solio;
    el.scrollTop = 0;
    el.classList.remove('scrolled');
    // 사업계획서 방은 안쪽(방 화면)이 스크롤하고 그 자리를 지킨다(카드에서 온 줄). 위 끝 흐림은 안쪽 자리에 다시 맞춘다(검수 A1)
    if (el === core.bizRoom && core.bizHost.scrollTop > 0) el.classList.add('scrolled');
    el.classList.remove('enter');
    if (el === app.solio) app.board.classList.remove('still');
    void el.offsetWidth;
    el.classList.add('enter');
  }
  /* 포인터가 오브제 줄 가까이 오면 이름이 차례로 펼쳐진다. 펼쳐지기 시작한 때를 적어 둔다 */
  function updateNear(x, y) {
    if (app.rail.hidden || core.scene?.layer !== 'app') { app.rail.classList.remove('near'); return; }
    const r = core.rectOf('rail', app.rail);
    const near = x > r.left - NEAR.pad && x < r.right + NEAR.pad && y > r.top - NEAR.pad && y < r.bottom + NEAR.pad;
    if (near === app.rail.classList.contains('near')) return;
    // 이름이 펼쳐지거나 접히면 줄의 폭이 바뀐다
    core.rectCache.delete('rail');
    app.rail.classList.toggle('near', near);
    if (near) core.railSince = core.clock();
  }
  const onRailOver = event => {
    const o = event.target?.closest?.('.obj[data-orb-prog]');
    if (!o || event.pointerType !== 'mouse' || o.contains(event.relatedTarget)) return;
    updateNear(event.clientX, event.clientY);
    clearTimeout(core.progTimer);
    // 이름이 다 펼쳐지기 전에는 열지 않는다. 펼쳐지는 동안 이름 밑으로 지나가던 오브제가 열리지 않게 한다
    const settle = railSettleMs(app.objs.filter(x => !x.hidden).length);
    core.progTimer = setTimeout(() => { if (!core.disposed && !o.hidden && core.scene?.layer === 'app') onAction('prog', o.dataset.orbProg); }, Math.max(NEAR.prog, core.railSince + settle - core.clock()));
  };
  const onRailOut = event => {
    const o = event.target?.closest?.('.obj[data-orb-prog]');
    if (o && !o.contains(event.relatedTarget)) clearTimeout(core.progTimer);
  };
  /* 방이 조금이라도 내려가 있으면 위쪽 끝도 흐린다. 맨 위로 돌아오면(줄을 접어 스크롤이 0이 된 때 포함) 뗀다(시안 세션 11-18) */
  const onRoomScroll = event => {
    const r = event.target;
    // 첫 화면 판(카드와 끝낸 일)도 같다. 좁은 창에서 내리면 머리(SOLIO · 젤리 홈) 밑으로 지나는 글을 흐려 겹쳐 보이지 않게 한다
    // 원클릭 허브는 조금(4px 넘게) 내려야 위 끝을 흐린다. 머리(SOLIO · 젤리 홈 · 오른쪽 단추) 밑으로 지나는 카드를 가린다(GPT 검수 GB7)
    if (r === core.ocEl) { const down = r.scrollTop > 4; if (r.classList.contains('scrolled') !== down) r.classList.toggle('scrolled', down); }
    // 커스텀 목록도 콕핏처럼 조금 내려야 위 끝을 흐린다
    else if (r === core.cuEl || r === core.dsEl) { const down = r.scrollTop > 4; if (r.classList.contains('scrolled') !== down) r.classList.toggle('scrolled', down); }
    else if (r && r.nodeType === 1 && (r.classList.contains('room') || r.classList.contains('todo-wrap'))) r.classList.toggle('scrolled', r.scrollTop > 0);
    // 사업계획서 방은 안쪽(방 화면)이 스크롤한다. 방에 표시를 붙여 위 끝을 흐린다
    else if (r === core.bizHost) core.bizRoom.classList.toggle('scrolled', r.scrollTop > 0);
  };
  const onRailFocus = event => {
    const o = event.target?.closest?.('.obj[data-orb-prog]');
    if (o && core.focusVisible(o)) onAction('prog', o.dataset.orbProg);
  };

  // 다른 조각이 부르는 이름
  Object.assign(core, { renderApp, enterRoom, updateNear, onRailOver, onRailOut, onRoomScroll, onRailFocus });
}
