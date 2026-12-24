// 초점, 누름, 자판, 붙여 넣기와 크기 바뀜 처리.
// 조립: ../orb-face-view.mjs
import { isNode, FOCUSABLE, isVisible } from './view-markup.mjs';

export function installViewInput(core) {
  const { root, onAction, getMode, doc, win, $, stageEl, heading, layers, ask, sw, app, asideBoxes, readBoxes } = core;

  core.settleTimer = 0;

  /* ── 초점(설계 13절) ── */
  function focusEl(el, { select = false } = {}) {
    if (!el || doc?.hidden) return false;
    if (!isVisible(el)) return false;
    el.focus?.({ preventScroll: true });
    if (select && typeof el.select === 'function') el.select();
    return doc.activeElement === el;
  }
  function targetFor(key) {
    // 더 보기에서 연 곳에서 돌아오면 누른 그 줄로 간다
    if (typeof key === 'string' && key.startsWith('more-row:')) {
      if (core.moreRoom.hidden) return null;
      // 사무실을 3D로 볼 때는 그 줄이 「다른 메뉴」 안에 접혀 있다. 그때는 그 단추로 간다
      const row = core.moreRowEl(key.slice(9)), tools = core.moreRoom.querySelector?.('.of-tools');
      return isVisible(row) ? row : isVisible(tools) ? tools : row || $('#orb-more-h');
    }
    // 내 가게에서 연 방에서 돌아오면 눌렀던 단추로 간다
    if (typeof key === 'string' && key.startsWith('shop-arg:')) return core.shopRoom.hidden ? null : core.shopView.target(key.slice(9)) || $('#orb-shop-h');
    switch (key) {
      case 'wake': return $('.orb-wake');
      case 'signin': return isVisible(ask.signin) ? ask.signin : ask.input;
      case 'code': case 'code-select': return ask.input;
      case 'cancel': case 'retry': case 'back': case 'go-auth': case 'switch-account':
        return ask.actions.querySelector(`[data-orb-key="${key}"]`) || ask.actions.querySelector('button');
      case 'first-name': return sw.names.querySelector('button') || sw.foot.querySelector('button');
      case 'current-name': return sw.names.querySelector('[aria-current="true"]') || sw.names.querySelector('button');
      case 'here': return app.orbBtn;
      case 'oneclick': return core.ocEl.hidden ? null : core.dkView.head || core.ocEl.querySelector('[data-oc-title]');
      case 'custom': return core.cuEl.hidden ? null : core.cuView.title();
      case 'design': return core.dsEl.hidden ? null : core.ds?.title() || null;
      case 'share': return app.share?.querySelector('.share-tile') || app.share?.querySelector('.share-cancel') || null;
      // 방이 열리면 그 방의 맨 위 문장에 초점을 둔다. 낭독기는 결론 문장부터 읽는다(2단계 둘째 조각 설계 1.3절)
      case 'aside': return app.asides[core.scene?.aside]?.say || null;
      case 'aside-return': return asideReturnTarget();
      case 'legacy-return': return legacyReturnTarget();
      // 일감 겹창(처음 안내)이 서면 그 카드의 「이대로 시작」이다
      case 'todo': return (core.frView.shown() && core.frView.main()) || null;
      case 'firstrun': return (core.frView.shown() && core.frView.head()) || null;
      // 알림함이 열리면 맨 위 문장, 닫히면 연 단추다
      case 'inbox': return (core.ibView.shown() && core.ibView.head()) || null;
      case 'inbox-btn': return isVisible(core.ibBtn) ? core.ibBtn : core.placeHome();
      // 머리의 지금 탭과 더 보기 방의 제목(한 목록 설계 4절)
      case 'place': return core.placeHome();
      case 'more': return core.moreRoom.hidden ? null : $('#orb-more-h');
      case 'shop': return core.shopRoom.hidden ? null : $('#orb-shop-h');
      case 'ledger': return core.ledgerRoom.hidden ? null : core.ledgerView.title();
      case 'work': return core.workEl.hidden ? null : core.workRoom.entry() || $('#orb-work-h');
      case 'office-head': return isVisible(app.offHead) ? app.offHead : null;
      // 처음 안내로 돌아오면 그 머리 글. 사업계획서 방이 열리면 그 방의 맨 위 문장, 아직 읽는 중이면 「‹ 솔리오」 · 방 자체다
      case 'todo-head': return (core.frView.shown() && core.frView.head()) || null;
      case 'bizplan': return core.bizRoom.hidden ? null : core.bizHost.querySelector('.sbz-h') || core.bizHost.querySelector('.sbz-back') || null;
      default: return null;
    }
  }
  /* 방에서 연 옛 화면(마을 기록)을 닫을 때 초점을 돌려줄 자리. 연 단추가 보이면 그 단추, 아니면 그 방의 맨 위 문장이다 */
  function legacyReturnTarget() {
    const a = core.legacyReturn;
    core.legacyReturn = null;
    if (a && a.isConnected && root.contains(a) && isVisible(a) && !a.closest('[inert],[hidden]')) return a;
    return app.asides[core.scene?.aside]?.say || app.orbBtn;
  }
  /* 방을 닫을 때 초점을 돌려줄 자리. 연 단추가 접힌 줄 안쪽에 있으면 그 줄 단추로, 보이지 않으면 구 단추로 간다 */
  function asideReturnTarget() {
    const a = core.asideReturn;
    core.asideReturn = null;
    if (a && a.isConnected && root.contains(a)) {
      const more = a.closest?.('.more');
      if (more && !more.classList.contains('open')) { const b = more.previousElementSibling; if (b && isVisible(b) && !b.closest('[inert]')) return b; }
      if (isVisible(a) && !a.closest('[inert],[hidden]')) return a;
    }
    return app.orbBtn;
  }
  function applyFocus(s) {
    if (s.focusSeq === core.appliedFocusSeq || !s.focus) return;
    if (s.focus === 'legacy') { core.appliedFocusSeq = s.focusSeq; return; }
    if (s.focus === 'root') {
      core.appliedFocusSeq = s.focusSeq;
      const active = doc.activeElement;
      // 같은 그리기에서 inert로 바뀐 층의 단추에 초점이 남으면, 브라우저가 다음 프레임에 그 초점을 body로 옮겨 포털 밖으로 빠진다.
      // 그래서 inert 안의 초점도 지금 뿌리로 옮긴다(지금 얼굴의 「다시 시도」 초점 고침과 같은 약속, 11-16 토큰 세션 전달)
      if (!active || !root.contains(active) || !isVisible(active) || active.closest?.('[inert]')) { heading.focus?.({ preventScroll: true }); }
      return;
    }
    if (focusEl(targetFor(s.focus), { select: s.focus === 'code-select' })) core.appliedFocusSeq = s.focusSeq;
  }
  function focusables() {
    return [...root.querySelectorAll(FOCUSABLE)].filter(el => el !== heading && el.getAttribute('tabindex') !== '-1' && isVisible(el) && !el.closest('[inert]'));
  }
  function trapping() {
    const mode = getMode();
    return mode === 'portal' || mode === 'app';
  }
  function dialogOutside() {
    const open = doc.querySelector?.('dialog[open]');
    return Boolean(open && !root.contains(open));
  }

  /* ── 누름 · 자판 · 붙여 넣기 ── */
  const onClick = event => {
    if (core.disposed) return;
    const target = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
    if (!target) return;
    const name = target.closest?.('.sw[data-go],.fan-go[data-go]');
    if (name && root.contains(name)) { event.preventDefault(); onAction('go', name.dataset.go); return; }
    const visRowEl = target.closest?.('button.row[data-vis]');
    if (visRowEl && root.contains(visRowEl)) {
      event.preventDefault();
      clearTimeout(core.visTimer);
      if (visRowEl.classList.contains('pin')) core.setMore(visRowEl, false); else core.openVis(visRowEl, true);
      return;
    }
    // 계정판의 다 쓴 계정 접기는 그 자리에서 열고 닫는다(설계 11.3)
    const bf = target.closest?.('[data-board-fold]');
    if (bf && root.contains(bf)) { event.preventDefault(); core.toggleBoardFold(bf); return; }
    const det = target.closest?.('[data-details]');
    if (det && root.contains(det)) { event.preventDefault(); core.setDetails(!core.detailsOpen); return; }
    const obj = target.closest?.('.obj[data-orb-prog]');
    if (obj && root.contains(obj)) { event.preventDefault(); clearTimeout(core.progTimer); onAction('prog', obj.dataset.orbProg); return; }
    // 구독 줄을 누르면 안쪽을 고정하거나 푼다(설계 검토 1차 ③). 옛 판은 줄 안쪽의 「계정 관리」와 방 맨 아래의 「구독 관리 열기」로 연다
    const row = target.closest?.('button.row[data-svc]');
    if (row && root.contains(row)) {
      event.preventDefault();
      clearTimeout(core.subTimer);
      if (row.classList.contains('pin')) core.setMore(row, false); else core.openVis(row, true);
      return;
    }
    // 방의 줄(2단계 둘째 조각)도 누르면 고정과 풀기를 오간다. 눌러서 연 줄의 안쪽이 방 아래에 걸리면 올린다
    const keyed = target.closest?.('button.row[data-key]');
    if (keyed && root.contains(keyed) && keyed.classList.contains('fixed')) { event.preventDefault(); return; }
    if (keyed && root.contains(keyed)) {
      event.preventDefault();
      clearTimeout(core.subTimer);
      if (keyed.classList.contains('pin')) core.setMore(keyed, false); else { core.openVis(keyed, true); core.showRow(keyed); core.focusIntoPanel(keyed); }
      return;
    }
    const mx = target.closest?.('[data-more-close]');
    if (mx && root.contains(mx)) { event.preventDefault(); const rb = mx.closest('.more')?.previousElementSibling; if (rb) { core.setMore(rb, false); const back = core.moreHome(rb); try { back.focus({ preventScroll: true }); } catch {} } return; }
    // 숨은 줄(머리의 「계정 더하기」로 연 add 줄)의 칸을 닫으면 초점은 칸을 연 머리 단추로 돌아간다(GPT solio-subs-fix-20261203 GA3)
    const roomBtn = target.closest?.('[data-room-act]');
    if (roomBtn && root.contains(roomBtn)) {
      event.preventDefault();
      // 줄 끝 「지우기」로 물으면 다른 줄의 열린 칸을 접는다. 칸이 이 줄의 경고 줄을 덮지 않게 한다(설계 검토 solio-subs-fix-20261203)
      if (roomBtn.classList.contains('row-del') && roomBtn.parentElement) core.closeMores(true, roomBtn.parentElement);
      core.roomAct(roomBtn);
      return;
    }
    // 하나를 고르는 것은 그 자리에서 밝히고, 저장할 때 칸 값으로 보낸다
    const pv = target.closest?.('[data-pick] [data-pv]');
    if (pv && root.contains(pv)) { event.preventDefault(); core.setPick(pv.closest('[data-pick]'), pv.dataset.pv); return; }
    // 물음을 누르면 답이 바로 아래에 나온다(시안 qa)
    const qa = target.closest?.('button[data-qa]');
    if (qa && root.contains(qa)) { event.preventDefault(); const n = qa.parentElement?.nextElementSibling; if (n) { n.hidden = !n.hidden; qa.setAttribute('aria-expanded', String(!n.hidden)); } return; }
    // 원클릭 판의 묶음 머리와 접힌 한 줄은 그 자리에서 열고 닫는다(본체에 묻지 않는다)
    const bakG = target.closest?.('[data-bak-g]');
    if (bakG && root.contains(bakG)) { event.preventDefault(); core.toggleGroup(bakG.dataset.bakG); return; }
    if (target.closest?.('[data-bak-sum]') && root.contains(app.bakSum)) {
      event.preventDefault();
      core.board.unfold = core.board.unfold === core.board.key ? '' : core.board.key;
      core.applyFold();
      core.placeHelper(null);
      return;
    }
    // 테마 전환은 이 화면이 바로 칠하고 설정에 남긴다(컨트롤러에 묻지 않는다)
    const pkb = target.closest?.('[data-palette-btn]');
    if (pkb && root.contains(pkb)) { event.preventDefault(); if (!core.cmRoom.isImportBusy()) core.openPalette(); return; }
    if (core.pkEl.contains(target)) return;
    const thb = target.closest?.('[data-theme-toggle]');
    if (thb && root.contains(thb)) { event.preventDefault(); core.toggleTheme(); return; }
    // 「커뮤니티」 단추는 이 화면이 연다(방의 상태는 solio-community-room.mjs). 내 부서에 저장하는 동안은 닫지 않는다
    const cmb = target.closest?.('[data-community-btn]');
    if (cmb && root.contains(cmb)) { event.preventDefault(); if (core.cmRoom.isOpen()) core.closeCommunity({ focus: true, force: false }); else core.openCommunity(); return; }
    if (core.cmEl.contains(target)) return;
    const act = target.closest?.('[data-orb-act]');
    if (act && root.contains(act)) {
      if (act.disabled || act.getAttribute('aria-disabled') === 'true') return;
      if (core.cmRoom.isImportBusy()) { event.preventDefault(); core.cmRoom.close({ force: false }); return; }
      event.preventDefault();
      onAction(act.dataset.orbAct, act.dataset.foot ?? act.dataset.orbArg);
      return;
    }
    // 공간 고르기에서 빈 곳을 누르면 닫히고, 구 위의 별을 누르면 그 공간으로 간다
    if (core.scene?.layer === 'switch' && layers.switch.contains(target) && !target.closest('.sw,.back,.sw-foot,.sw-top')) {
      const r = stageEl.getBoundingClientRect();
      const place = core.stage.placeUnder(event.clientX - r.left, event.clientY - r.top);
      if (place && core.scene.places.includes(place)) onAction('go', place);
      else if (core.scene.switch?.kind === 'app') onAction('close-switch');
    }
  };
  const onSubmit = event => {
    if (!event.target?.closest?.('[data-portal-pane="invite"]')) return;
    event.preventDefault();
    onAction('invite-submit');
  };
  const onInput = event => { if (event.target === ask.input) onAction('invite-input'); };
  /* 구에 넘기는 손의 자리는 한 장에 한 번만 넘긴다(1초에 120번 오는 움직임을 화면 장 수로 묶는다). 가리킴 · 커서 판정은 잰 값으로 바로 한다 */
  let ptrRaf = 0, ptrWant = null;
  function flushPointer() { ptrRaf = 0; const p = ptrWant; ptrWant = null; if (p && !core.disposed) core.stage.setPointer(p[0], p[1]); }
  function stagePointer(x, y) {
    ptrWant = [x, y];
    if (ptrRaf) return;
    if (typeof win.requestAnimationFrame !== 'function') { flushPointer(); return; }
    ptrRaf = win.requestAnimationFrame(flushPointer);
  }
  function dropPointer() { if (ptrRaf) { try { win.cancelAnimationFrame?.(ptrRaf); } catch { /* 무시 */ } ptrRaf = 0; } ptrWant = null; }
  const onPointerMove = event => {
    // 착지 눈길 중에 손이 움직이면 눈길을 바로 거두고 손을 따라간다
    if (core.arriveGaze) core.cancelGaze();
    const r = core.rectOf('stage', stageEl);
    if (!r.width || !r.height) return;
    if (!core.reduced()) stagePointer((event.clientX - r.left) / r.width, (event.clientY - r.top) / r.height);
    if (core.scene?.layer === 'app') core.updateNear(event.clientX, event.clientY);
    if (core.scene?.layer === 'switch' && !event.target?.closest?.('.sw,.back,.sw-foot,.sw-top')) {
      const place = core.stage.placeUnder(event.clientX - r.left, event.clientY - r.top);
      const ok = place && core.scene.places.includes(place);
      layers.switch.style.cursor = ok ? 'pointer' : '';
      core.stage.setHot(ok ? place : null);
    }
  };
  /* 무대를 떠나 끌기 띠(뿌리 안) 위로 간 것이면 손의 자리를 가운데로 되돌리지 않는다(뿌리가 계속 듣는다) */
  /* 솔리오 오늘 화면의 주 단추에 손이 닿으면 구가 그 단추를 바라본다(펼침 · 방 · 대화상자가 열려 있지 않고 착지 눈길 중이 아닐 때) */
  const onMainEnter = event => {
    const b = event.target;
    if (core.disposed || core.arriveGaze || b?.nodeType !== 1 || !b.matches?.(core.LIST_GO) || core.reduced()) return;
    if (core.scene?.layer !== 'app' || core.fanShown() || core.lastAside) return;
    const r = b.getBoundingClientRect(), s = core.rectOf('stage', stageEl);
    if (!r.width || !s.width || !s.height) return;
    core.stage.setPointer((r.left + r.width / 2 - s.left) / s.width, (r.top + r.height / 2 - s.top) / s.height);
  };
  const onPointerLeave = event => {
    if (event?.relatedTarget && root.contains(event.relatedTarget)) { app.rail.classList.remove('near'); clearTimeout(core.progTimer); return; }
    dropPointer(); core.stage.setPointer(0.5, 0.5); app.rail.classList.remove('near'); clearTimeout(core.progTimer);
  };
  const onNameHover = event => {
    if (core.scene?.layer !== 'switch') return;
    const name = event.target?.closest?.('.sw[data-go]');
    const on = event.type === 'pointerover' || event.type === 'focusin';
    if (name && on) { if (!name.classList.contains('hot')) core.sound.key(); core.stage.setHot(name.dataset.go); core.stage.setFace(name.dataset.go); for (const b of sw.names.children) b.classList.toggle('hot', b === name); }
    // 이름 단추 안의 글 사이를 지날 때도 pointerout이 올라온다. 단추를 벗어난 때만 끈다(끄면 다시 들어올 때 톡 소리가 또 난다, Fable 최종 검수 F1)
    else if (!on && (!name || !name.contains(event.relatedTarget))) { core.stage.setHot(null); core.stage.setFace(null); for (const b of sw.names.children) b.classList.remove('hot'); }
  };
  const onKeyDown = event => {
    // 다음 키 누름은 앞 Enter의 되돌림 약속을 버린다. 이번 키가 Enter 저장이면 아래에서 다시 적는다(검토 D10)
    core.enterBack = null;
    if (core.disposed || event.defaultPrevented || event.isComposing) return;
    const mode = getMode();
    if (mode === 'off') return;
    const t = isNode(event.target) ? event.target : null;
    // 시스템 건강의 「되돌리기」에서 Enter나 Space를 꾹 눌러 생긴 자동 반복은 누름으로 치지 않는다. 그대로 두면 첫 누름이 확인으로 바뀐 단추를
    // 반복 키가 바로 한 번 더 눌러 확인 없이 되돌린다. 새로 누른 키(repeat 아님)만 받는다(GA5)
    // 계정 「지우기」도 같다: 꾹 누른 Enter의 되풀이가 0.6초 막이를 넘겨 두 번째 누름이 되지 않게 한다(설계 검토 solio-subs-fix-20261203)
    if (event.repeat === true && (event.key === 'Enter' || event.key === ' ') && t?.closest?.('[data-orb-act="rsi-revert"],[data-room-act="remove"]')) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const typing = Boolean(t?.closest?.('input,textarea,select,[contenteditable="true"]'));
    // 찾기 팔레트가 열려 있으면 Esc는 팔레트만 닫고 뒤의 펼침, 알림함, 커뮤니티는 건드리지 않는다(Electron 화면 검수)
    if (event.key === 'Escape' && core.pkView.isOpen()) { event.preventDefault(); event.stopPropagation(); core.pkView.close(); return; }
    if (event.key === 'Escape') {
      if (mode === 'legacy' && (dialogOutside() || typing || (isNode(t) && !root.contains(t) && t.closest?.('dialog')))) return;
      if (dialogOutside()) return;
      // 커뮤니티 방이 서 있으면 Esc는 그 방 안에서 한 걸음씩(모달 → 글 → 목록) 물러나고, 더 갈 곳이 없으면 방을 닫는다
      if ('community' in stageEl.dataset && core.cmRoom.isOpen()) {
        if (!core.cmRoom.escape()) core.closeCommunity({ focus: true, force: false }); else if (!core.cmEl.contains(doc.activeElement)) { try { core.cmView.focusHead(); } catch { /* 초점은 사람이 옮길 수 있다 */ } }
        event.preventDefault(); event.stopPropagation();
        return;
      }
      // 알림함이 방 위에 서 있으면 그 뒤에 가려진 방의 서랍과 펼친 줄은 건드리지 않고 알림함(또는 그 위의 펼침)부터 닫는다(알림함 최종 검수 F1)
      const behindInbox = 'inbox' in stageEl.dataset;
      // 사무실의 서랍이 열려 있으면 Esc는 서랍부터 닫는다. 초점이 서랍 밖에 있어도 같다(카본 화면 검수 A1)
      if (!behindInbox && mode === 'app' && !app.office.hidden && core.drawerOpen()) { core.setSide(false, { focus: !t || t === doc.body || (isNode(t) && app.offSide.contains(t)) }); event.preventDefault(); return; }
      // 펼친 줄이 있으면 Esc가 먼저 접는다(시안). 줄 안쪽에 있던 초점은 그 줄로 돌린다
      // 숨은 방에 남은 고정 줄은 보지 않는다. 보이는 방에 펼친 줄이 없으면 Esc는 원래 일을 한다(검수 A6)
      if (!behindInbox && mode === 'app' && core.scene?.layer === 'app' && !core.scene.fan?.open && [...root.querySelectorAll('.more.open:not(.fixed)')].some(m => !m.closest('[hidden]'))) {
        const inMore = t?.closest?.('.more');
        // 보이는 방의 줄만 접는다. 방이 열린 동안 가려진 구독 방의 고정한 줄은 그대로 두어, 방을 닫으면 연 자리로 초점이 돌아간다
        for (const box of [...readBoxes, app.rows, ...asideBoxes]) if (!box.closest('[hidden]')) core.closeMores(true, box);
        // 시스템 건강에서 한 번 누른 「되돌리기」도 Esc와 함께 거둔다. 접은 줄을 8초 안에 다시 열어도 한 번 누름으로 되돌리지 않는다(GA3)
        onAction('rsi-disarm');
        setTimeout(() => { if (!core.disposed && core.stale.size) core.flushStale(); }, 0);
        // 초점을 줄 머리로 돌리는 동안은 focusin이 방금 접은 줄을 다시 펼치지 않게 한다(자판으로 온 초점은 줄을 펼친다, GA8)
        if (inMore) { const rb = inMore.previousElementSibling; core.restoringVis = true; try { (rb ? core.moreHome(rb) : null)?.focus?.({ preventScroll: true }); } finally { core.restoringVis = false; } }
        event.preventDefault();
        return;
      }
      if (onAction('escape')) { event.preventDefault(); event.stopPropagation(); }
      else if (typing && isNode(t) && root.contains(t)) t.blur?.();
      return;
    }
    if (event.key === 'Tab' && trapping() && !dialogOutside()) {
      const items = focusables();
      if (!items.length) { event.preventDefault(); return; }
      const first = items[0], last = items[items.length - 1], active = doc.activeElement;
      // 제목(heading)처럼 Tab 목록 밖에 초점이 있어도 얼굴 안에서 돈다(0.4.95 원천 후보 검수)
      // 오브제 줄의 오브제는 Tab 차례(-1)에서 빠져 있어도 줄 안의 자리다. 자판 초점이 오브제에 있는 채로 마우스가 다른 오브제를 열면
      // 그 오브제가 -1이 되는데, 그때도 처음으로 건너뛰지 않고 브라우저의 차례대로 잇는다(0.4.97 최종 다시 검수 FA1)
      const outside = !items.includes(active) && !(active?.closest?.('.obj[data-orb-prog]') && root.contains(active));
      if (event.shiftKey) { if (outside || active === first) { event.preventDefault(); last.focus?.({ preventScroll: true }); } }
      else if (outside || active === last) { event.preventDefault(); first.focus?.({ preventScroll: true }); }
      return;
    }
    // 방 안쪽의 칸에서 Enter를 누르면 그 묶음의 저장(또는 연결)을 누른다
    if (event.key === 'Enter' && typing && mode === 'app' && isNode(t) && root.contains(t) && t.closest?.('.more-in')) {
      const scope = t.closest('.grp') || t.closest('.more-in');
      const go = [...scope.querySelectorAll('[data-enter]')].find(x => !x.closest('.grp[hidden]'));
      if (go) {
        event.preventDefault();
        const key = t.closest('.more')?.previousElementSibling?.dataset?.key;
        core.enterBack = key !== undefined && t.dataset?.f && go.dataset.roomAct ? { key, field: t.dataset.f, act: go.dataset.roomAct, arg: go.dataset.roomArg ?? '' } : null;
        go.focus?.({ preventScroll: true });
        go.click();
      }
      return;
    }
    // 전역 찾기(Ctrl+K, macOS는 Cmd+K): 솔리오 회원 화면이면 입력칸 안에서도 단축키로 연다
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && String(event.key || '').toLowerCase() === 'k' && mode === 'app' && core.pkShown && !dialogOutside()) {
      event.preventDefault();
      // 매출 관리처럼 화면 안에 뜬 창이 있으면 찾기를 그 뒤에서 열지 않는다
      if (core.pkView.isOpen()) core.pkView.close(); else if (!doc.querySelector?.('dialog[open]')) core.openPalette();
      return;
    }
    // 머리의 탭 셋(한 목록 설계 3-6): Ctrl 1 오늘, 2 내 가게, 3 더 보기. 대화 창이 서 있으면 그 뒤의 자리를 바꾸지 않는다
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && mode === 'app' && core.scene?.layer === 'app' && !core.placesEl.hidden && !dialogOutside() && !doc.querySelector?.('dialog[open]')) {
      const to = [...core.placeBtns.keys()][['1', '2', '3'].indexOf(String(event.key))];
      if (to) {
        event.preventDefault();
        if (core.cmRoom.isImportBusy()) return;
        if (core.pkView.isOpen()) core.pkView.close({ restore: false });
        onAction('place', to);
        return;
      }
    }
    if (mode === 'legacy' || typing || event.ctrlKey || event.metaKey || event.altKey) return;
    // 띠(창 안의 PULSE)에서 F6은 PULSE로 돌아간다. PULSE 안의 F6은 본체가 띠로 데려온다(3단계 구현 설계 2.2)
    if (event.key === 'F6' && !event.shiftKey && core.scene?.band && mode === 'app') { event.preventDefault(); onAction('band-f6'); return; }
    if ((event.key === 'Enter' || event.key === ' ') && core.scene?.boot) { event.preventDefault(); onAction('wake'); return; }
    if (event.key === 'Enter' && core.scene?.layer === 'ask' && !core.scene.ask.wait && !(t?.closest?.('button')) && core.scene.ask.showSignIn) { event.preventDefault(); onAction('signin'); return; }
    // 구 곁의 펼침: 구나 이름에서 아래 화살표를 누르면 고정해 연다. 초점만으로는 열지 않는다(설계 검토 1차 1). 열린 동안 위아래 화살표로 돈다
    if (core.scene?.layer === 'app' && mode === 'app') {
      const onOrb = t === app.orbBtn || t === app.nameBtn;
      if (!core.scene.fan?.open && onOrb && event.key === 'ArrowDown') { event.preventDefault(); onAction('open-switch'); return; }
      if (core.scene.fan?.open && (event.key === 'ArrowDown' || event.key === 'ArrowUp') && (onOrb || (isNode(t) && app.fan.contains(t)))) {
        const list = [...app.fan.querySelectorAll('button')].filter(b => !b.disabled);
        if (list.length) {
          event.preventDefault();
          const i = list.indexOf(doc.activeElement), down = event.key === 'ArrowDown';
          list[i < 0 ? (down ? 0 : list.length - 1) : (i + (down ? 1 : list.length - 1)) % list.length].focus?.({ preventScroll: true });
        }
        return;
      }
    }
    // 젤리 홈은 탭 줄이다. 좌우 화살표가 다른 칸을 고른다(시안과 같다)
    const tab = t?.closest?.('[data-orb-seg] [role="tab"]');
    if (tab && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      const list = app.segBtns.filter(b => !b.hidden), i = list.indexOf(tab);
      const other = i < 0 ? null : list[(i + (event.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length];
      if (other && other !== tab) { event.preventDefault(); other.focus?.({ preventScroll: true }); onAction('seg', other.dataset.orbArg); }
      return;
    }
    const obj = t?.closest?.('.obj[data-orb-prog]');
    if (obj && root.contains(obj) && core.scene?.layer === 'app' && ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      const list = app.objs.filter(o => !o.hidden), i = list.indexOf(obj);
      if (i < 0 || !list.length) return;
      event.preventDefault();
      const k = event.key === 'Home' ? 0 : event.key === 'End' ? list.length - 1 : (i + (event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length;
      // 초점이 옮겨 가면 focusin이 그 프로그램을 연다(여는 길 셋 가운데 자판 길)
      list[k].focus?.({ preventScroll: true });
      return;
    }
    if (core.scene?.layer === 'switch' && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      const list = [...sw.names.querySelectorAll('button')];
      if (!list.length) return;
      event.preventDefault();
      const i = Math.max(0, list.indexOf(doc.activeElement));
      list[(i + (event.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length].focus?.({ preventScroll: true });
    }
  };
  /* 화면 어디에서 붙여 넣어도 코드가 들어간다(설계 5절 auth 줄) */
  const onPaste = event => {
    if (core.disposed || core.scene?.layer !== 'ask' || event.target === ask.input) return;
    if (core.scene.ask.wait === 'wait' || core.scene.ask.wait === 'done' || !core.scene.ask.showInvite || core.scene.busy) return;
    if (dialogOutside()) return;
    const text = (event.clipboardData?.getData?.('text') || '').trim();
    if (!text) return;
    event.preventDefault();
    if (core.scene.ask.wait === 'error') onAction('close-invite');
    ask.input.value = text.slice(0, 200);
    ask.input.dispatchEvent(new win.Event('input', { bubbles: true }));
    if (typeof ask.form.requestSubmit === 'function') ask.form.requestSubmit();
    else ask.form.dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  };
  /* 새 얼굴이 보이는 동안 초점이 뿌리 밖으로 나가면 돌려놓는다. 뿌리 밖에 열린 대화상자와 legacy에서는 끌어오지 않는다(설계 검토 2차 3) */
  const onFocusIn = event => {
    if (core.disposed || !trapping()) return;
    const t = event.target && typeof event.target.nodeType === 'number' ? event.target : null;
    if (!t || root.contains(t) || t === doc.body) return;
    if (dialogOutside() || t.closest?.('dialog')) return;
    const items = focusables();
    if (items.length) items[0].focus?.({ preventScroll: true });
    else heading.focus?.({ preventScroll: true });
  };
  const onVisibility = () => {
    // 오프닝 도중에 창이 숨으면 셔터 · 소리 · 눈길을 바로 거둔다. 기다리던 arrive는 셔터 없는 길로 구를 세운다
    if (doc.hidden) { core.sig.stop(); core.clearArriveFx(); core.stage.pause(); onAction('hidden'); return; }
    core.stage.resume();
    onAction('visible');
  };
  const onPageShow = event => { onAction('pageshow', event?.persisted === true); };
  const onPageHide = () => { if (ask.input) ask.input.value = ''; core.stage.pause(); };
  const onQaGuest = () => { onAction('qa-guest'); };
  // 크기가 바뀌면 잰 자리를 버리고 작은 구를 단추의 새 자리로 옮긴다
  const onWinResize = () => { core.sizeGen++; core.dragGapKey = ''; core.invalidateRectCache(); core.stage.refreshHome(); if (core.scene?.mode === 'app' || core.scene?.mode === 'legacy') core.syncDragGap(core.scene.mode === 'legacy'); };

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    focusEl, targetFor, applyFocus, onClick, onSubmit, onInput, stagePointer, dropPointer, onPointerMove, onMainEnter, onPointerLeave, onNameHover,
    onKeyDown, onPaste, onFocusIn, onVisibility, onPageShow, onPageHide, onQaGuest, onWinResize,
  });

  // 다리를 잇고 하위 화면이나 조종기를 세우는 문장. 모든 조각의 이름이 실린 뒤 원래 차례로 돈다
  return function init() {
    core.rectWatch = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(onWinResize) : null;
    core.resizeObserver = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(() => { if (!app.seg.hidden && core.segOn != null) core.placeJelly(false); if (!app.backup.hidden) core.placeHelper(core.board.at); if (app.workflows && !app.workflows.hidden) onAction('workflow-board-place'); if (app.bakDoor && !app.backup.hidden && !app.bakDoor.hidden) onAction('backup-door-place'); core.placeWfTabs(); if (core.scene?.layer === 'switch') core.layoutSwitch(); if (core.fanShown()) core.layoutFan(); if (core.scene?.mode === 'app' || core.scene?.mode === 'legacy') core.syncDragGap(core.scene.mode === 'legacy'); }) : null;
  };
}
