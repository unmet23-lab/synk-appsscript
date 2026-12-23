// 솔리오 「사무실」 방의 대화 짜임 그리기.
// 조립: ../orb-face-view.mjs
import { createOfficeFloor, floorSeatCount, pickHandoff } from '../office-floor.mjs';
import { createIdeaView } from '../office-idea-view.mjs';
import { createOfficeTaskView } from '../office-task-view.mjs';
import { createBizplanView } from '../office-bizplan-view.mjs';
import { createOssView } from '../office-oss-view.mjs';
import { createCompetitorsView } from '../office-competitors-view.mjs';
import { createMarketDemandView } from '../office-market-demand-view.mjs';
import { createHarnessCleanView } from '../office-harness-clean-view.mjs';
import { createContestsView } from '../office-contests-view.mjs';
import { createAutoReplyView } from '../office-auto-reply-view.mjs';
import { createBrandingView } from '../office-branding-view.mjs';
import { createHomepageView } from '../office-homepage-view.mjs';
import { createEmployeeRulesView } from '../office-employee-rules-view.mjs';
import { mountFeatureTour } from '../solio-feature-tour.mjs';

export function installViewOffice(core) {
  const { onAction, doc, win, $, app } = core;

  /* ── 솔리오 「사무실」의 방: 대화 짜임(docs/디자인/솔리오_사무실대화_20261124/PC앱_옮기기.md, 2026-11-25).
     왼쪽은 대화 상대(사무실 · 부서 · 부서 없는 일), 가운데 위는 사무실 그림, 그 아래는 고른 상대의 대화와 입력칸, 오른쪽은 「이 부서」 칸이다.
     그림의 책상을 누르면 그 부서를, 직원을 누르면 그 부서와 그 도구로 입력칸을 고른다. 손을 올리면 밝아지기만 한다(설계 검토 10) ── */
  // inRoom: 좁은 폭(방 상자 640px 아래)에서 목록 대신 방을 보이는가. 처음은 고른 상대의 방이다(맡긴 일과 입력칸이 먼저 보인다).
  // 「목록으로」를 누르면 목록, 목록 줄을 누르거나 「한 번에 처리」에서 오면 다시 방이다
  // sideWant: 다음 그림에서 서랍을 연다(수용 인원 단추가 상대를 바꾸며 서랍을 열 때 상대 바꿈이 서랍을 도로 닫지 않게, 카본 화면 검수 A6).
  // officeShown: 앞 그림에서 사무실 방이 보였는가. 숨었다 보이는 첫 그림에서 대화를 끝으로 내린다(카본 화면 검수 A7)
  let assignmentFloor = null, chatSel = null, inRoom = true, sideWant = false, officeShown = false;
  const markOfficeStaff = id => { for (const box of [app.offRows, app.offCenter]) for (const r of box.querySelectorAll('.row.staff')) r.classList.toggle('hot', !!id && r.dataset.staff === id); };
  // 화면 연결 12-03: 경쟁사 · 시장 수요 · 안 쓰는 코드 정리(부서 기능). 오픈소스와 같이 제 자리에 그린다
  const fxHost = sel => { const h = $(sel); return { host: h, send: payload => onAction('room', { room: 'solio-office', key: 'd:' + (h.dataset.dept || ''), ...payload }) }; };
  let featureWas = '';
  const pickChat = (key, extra = {}) => onAction('room', { room: 'solio-office', act: 'chat-pick', arg: key, ...extra });
  /* ── 눌린 직원의 한마디와 방 옮기기(솔리오_사무실한마디_20261126) ──
     방을 옮길 때: 앞 대화가 0.12초 동안 흐려지고(leaving) 새 대화가 0.3초 동안 아래에서 8px 올라온다. 그림은 그 부서로 다가간다(office-floor의 lean).
     한마디: 그림에서 직원이나 책상을 누르면 그 직원이 일어서고 머리 위에 말풍선이 뜬다. 6.5초 뒤나 다른 곳을 누르면 앉는다 */
  const SWAP_MS = 120, TALK_MS = 6500, TALK_OVER = 30;
  let greets = null; core.talkTimer = 0; core.talkGone = 0; core.swapTimer = 0; let swapNow = null, talkTurn = new Map();
  const swapParts = () => [$('[data-off-head]'), app.offThread, app.offSide];
  function swapTo(key, go) {
    if (swapNow) { clearTimeout(core.swapTimer); swapNow = null; }
    if (core.reduced() || !key || key === chatSel) {
      app.ofc.classList.remove('leaving'); go();
      // 이미 고른 상대를 눌러도 그림이 전체이면 그 부서로 다가간다. 방을 다시 열면 급한 부서가 골라진 채 전체에서 시작한다(Fable 최종 F2)
      if (key && key === chatSel) core.officeFloor.lean(key !== 'all' ? key : null);
      return;
    }
    app.ofc.classList.add('leaving');
    swapNow = go;
    core.swapTimer = setTimeout(() => { const run = swapNow; swapNow = null; if (!core.disposed && run) run(); app.ofc.classList.remove('leaving'); }, SWAP_MS);
  }
  // 지금은 불리지 않는다. 한 파일이던 때부터 뒤에 선언된 구의 arrive(view-stage.mjs)가 같은 이름을 덮어, 아래 renderOffice도 그쪽을 부른다
  function arrive() {
    if (core.reduced()) return;
    swapParts().forEach((n, i) => n?.animate?.([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: i * 40, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' }));
  }
  function hush({ now = false } = {}) {
    clearTimeout(core.talkTimer); clearTimeout(core.talkGone);
    core.officeFloor.talk(null);
    core.bubble.classList.remove('on');
    if (now || core.reduced()) core.bubble.hidden = true; else core.talkGone = setTimeout(() => { core.bubble.hidden = true; }, 220);
  }
  function speak(id) {
    const g = id && greets?.by?.[id];
    if (!g) { hush(); return; }
    clearTimeout(core.talkTimer); clearTimeout(core.talkGone);
    const turn = talkTurn.get(id) || 0;
    talkTurn.set(id, turn + 1);
    core.setText(core.bubble.firstElementChild, g.name);
    core.setText(core.bubble.lastElementChild, g.lines[turn % g.lines.length]);
    core.bubble.classList.remove('on');
    core.bubble.hidden = false;
    core.officeFloor.talk(id);
    win.requestAnimationFrame?.(() => core.bubble.classList.add('on'));
    core.talkTimer = setTimeout(() => hush(), TALK_MS);
  }
  /* 말풍선은 말하는 직원의 머리 위에 선다. 그림 칸 위로 30px까지는 나가도 되고(그 자리는 방 머리 오른쪽의 빈 곳이다), 그래도 모자라면 아래에 선다 */
  function placeBubble(p) {
    if (core.bubble.hidden) return;
    if (!p) { hush(); return; }
    const W = app.offSlot.clientWidth, w = core.bubble.offsetWidth, h = core.bubble.offsetHeight, gap = 9;
    const x = Math.max(2, Math.min(W - w - 2, p.x - w / 2)), above = p.y - p.r - gap - h, low = p.endY - p.r - gap - h < -TALK_OVER;
    core.bubble.classList.toggle('low', low);
    core.bubble.style.transform = `translate(${Math.round(x)}px,${Math.round(low ? p.y + p.r + gap : above)}px)`;
    core.bubble.style.setProperty('--tail', Math.max(14, Math.min(w - 14, p.x - x)).toFixed(1) + 'px');
  }
  let handoffSaid = '';
  function placeHandoff(list) {
    let talking = null;
    try { talking = core.officeFloor.talking(); } catch { talking = null; }
    const p = pickHandoff(list, { talking, zone: chatSel });
    if (!p) { if (!core.handoffBubble.hidden) { core.handoffBubble.hidden = true; core.handoffBubble.classList.remove('on'); handoffSaid = ''; } return; }
    const said = p.id + '|' + p.say;
    if (said !== handoffSaid) { handoffSaid = said; core.setText(core.handoffBubble.lastElementChild, p.say); core.handoffBubble.dataset.phase = p.phase; }
    if (core.handoffBubble.hidden) { core.handoffBubble.hidden = false; core.handoffBubble.classList.add('on'); }
    const W = app.offSlot.clientWidth, w = core.handoffBubble.offsetWidth, h = core.handoffBubble.offsetHeight, gap = 9;
    const x = Math.max(2, Math.min(W - w - 2, p.x - w / 2)), above = p.y - p.r - gap - h, low = above < -TALK_OVER;
    core.handoffBubble.classList.toggle('low', low);
    core.handoffBubble.style.transform = `translate(${Math.round(x)}px,${Math.round(low ? p.y + p.r + gap : above)}px)`;
    core.handoffBubble.style.setProperty('--tail', Math.max(14, Math.min(w - 14, p.x - x)).toFixed(1) + 'px');
  }
  const onOfficeOver = event => {
    const t = event.target, s = t?.closest?.('.row.staff'), c = t?.closest?.('[data-chat]');
    const zone = c ? (c.dataset.chat === 'all' ? null : c.dataset.chat) : chatSel && chatSel !== 'all' ? chatSel : null;
    core.officeFloor.setHot({ zone, staff: s?.dataset?.staff || null });
    markOfficeStaff(s?.dataset?.staff || null);
  };
  const onOfficeLeave = () => { core.officeFloor.setHot(null); markOfficeStaff(null); };
  /* 목록 줄 하나: 작은 구 둘, 이름과 느낌표, 상태 낱말, 미리보기. 낭독 이름은 자료의 label이고 고른 줄은 aria-current다(설계 검토 17) */
  function chatButton(key) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'ofc-chat';
    b.dataset.chat = key;
    const av = core.el('span', 'ofc-av'), main = core.el('span', 'ofc-c-main'), top = core.el('span', 'ofc-c-top');
    av.setAttribute('aria-hidden', 'true');
    // 느낌표는 이름 글 밖의 따로 선 칸이다. 좁아도 이름 말줄임에 먹히지 않는다(Fable 최종 F3)
    const fl = core.el('i', 'flag ofc-c-flag', '!');
    fl.setAttribute('aria-hidden', 'true');
    fl.hidden = true;
    top.append(core.el('b', 'ofc-c-nm'), fl, core.el('span', 'ofc-c-word'));
    main.append(top, core.el('span', 'ofc-c-pre'));
    b.append(av, main);
    return b;
  }
  function fillChat(b, c, sel) {
    const ck = JSON.stringify([c.nm, c.flag, c.word, c.preview, c.orbs, c.label]);
    if (b.dataset.ck !== ck) {
      b.dataset.ck = ck;
      const av = b.querySelector('.ofc-av');
      if (c.key === 'all') av.replaceChildren(officeIcon());
      else av.replaceChildren(...(c.orbs.length ? c.orbs : [{ status: 'empty' }]).map(o => { const i = core.el('i', 'ofc-orb'); i.dataset.st = o.status || ''; if (o.provider) i.dataset.tool = o.provider; return i; }));
      core.setText(b.querySelector('.ofc-c-nm'), c.nm);
      b.querySelector('.ofc-c-flag').hidden = !c.flag;
      core.setText(b.querySelector('.ofc-c-word'), c.word);
      core.setText(b.querySelector('.ofc-c-pre'), c.preview);
      b.setAttribute('aria-label', c.label);
    }
    const cur = c.key === sel;
    if ((b.getAttribute('aria-current') === 'true') !== cur) { if (cur) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }
  }
  /* 「사무실」 줄의 그림: 오브제 줄의 사무실 그림과 같은 꼴(글로 넣지 않고 DOM으로 짓는다) */
  function officeIcon() {
    const NS = 'http://www.w3.org/2000/svg', svg = doc.createElementNS(NS, 'svg'), part = (tag, at) => { const n = doc.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) n.setAttribute(k, v); svg.append(n); };
    svg.setAttribute('viewBox', '0 0 20 20');
    part('rect', { x: '3.4', y: '5', width: '13.2', height: '10', rx: '1', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.1' });
    part('circle', { cx: '7.6', cy: '10', r: '1.2', fill: 'currentColor' });
    part('circle', { cx: '12.4', cy: '10', r: '1.2', fill: 'currentColor' });
    return svg;
  }
  function renderChats(list, sel) {
    const box = app.offChats, byKey = new Map([...box.querySelectorAll(':scope > [data-chat]')].map(n => [n.dataset.chat, n]));
    const want = new Set(list.map(c => c.key));
    const lost = doc.activeElement && box.contains(doc.activeElement) && !want.has(doc.activeElement.dataset?.chat);
    for (const [k, b] of byKey) if (!want.has(k)) { b.remove(); byKey.delete(k); }
    let slot = box.firstElementChild;
    for (const c of list) {
      let b = byKey.get(c.key);
      if (!b) b = chatButton(c.key);
      if (b === slot) slot = b.nextElementSibling; else box.insertBefore(b, slot);
      fillChat(b, c, sel);
    }
    if (lost) box.querySelector('[aria-current="true"]')?.focus?.({ preventScroll: true });
  }
  /* 좁은 창(방 상자 1100px 아래)에서 오른쪽 칸은 방 머리의 단추로 여는 서랍이다. 열면 초점을 안에 가두고 Esc로 닫는다(설계 검토 14) */
  const sideOpen = () => app.ofc.classList.contains('side-open');
  // 서랍으로 보이는 때(방 상자 1100px 아래)에만 「이 부서」 단추가 보인다
  const drawerOpen = () => sideOpen() && !!app.offSideBtn.offsetParent;
  function setSide(open, { focus = true } = {}) {
    app.ofc.classList.toggle('side-open', open);
    app.offSideBtn.setAttribute('aria-expanded', String(open));
    if (!focus) return;
    if (open) { const first = app.offSide.querySelector('button:not([tabindex="-1"]),input,[tabindex="0"]'); (first || app.offSide).focus?.({ preventScroll: true }); }
    else app.offSideBtn.focus?.({ preventScroll: true });
  }
  const sideFocusables = () => [...app.offSide.querySelectorAll('button,input,select,textarea,[tabindex]')].filter(n => n.tabIndex >= 0 && !n.closest('[hidden]') && !n.closest('[inert]') && !n.disabled);
  const onSideKey = event => {
    // 서랍으로 보일 때만 가둔다. 연 채 창을 넓혀 세 칸이 되면 오른쪽 칸은 보통 칸이다(Fable 최종 F7)
    if (!drawerOpen()) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setSide(false); return; }
    if (event.key !== 'Tab') return;
    const items = sideFocusables();
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && doc.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && doc.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  const threadAtEnd = () => app.offThread.scrollHeight - app.offThread.scrollTop - app.offThread.clientHeight < 24;
  const onThreadScroll = () => { if (!app.offNew.hidden && threadAtEnd()) app.offNew.hidden = true; };
  const onOfficeClick = event => {
    const t = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
    if (!t) return;
    // 그림 밖을 누르면 말하던 직원이 앉는다. 그림 안의 누름은 그림이 맡는다(카본 A2)
    if (!t.closest('[data-off-floor]')) hush();
    // 서랍 밖을 누르면 서랍을 닫고 그 누름은 그대로 한다. 서랍 안의 「닫기」는 닫고 단추로 초점을 돌린다(카본 화면 검수 A1)
    if (t.closest('[data-off-side-close]')) { event.preventDefault(); event.stopPropagation(); setSide(false); return; }
    if (drawerOpen() && !app.offSide.contains(t) && !t.closest('[data-off-side-btn]') && !t.closest('[data-off-cap]')) setSide(false, { focus: false });
    const c = t.closest('[data-chat]');
    if (c && app.offChats.contains(c)) {
      event.preventDefault(); event.stopPropagation(); inRoom = true; app.ofc.classList.add('in-room'); { const key = c.dataset.chat; swapTo(key, () => pickChat(key)); }
      // 좁은 방에서는 목록이 통째로 숨는다. 누른 줄에 있던 초점을 방 머리로 옮긴다(0.5.12 공개 후보 카본 B1)
      if (c.offsetParent === null) core.focusEl(app.offHead);
      return;
    }
    if (t.closest('[data-off-back]')) { event.preventDefault(); event.stopPropagation(); inRoom = false; app.ofc.classList.remove('in-room'); app.offChats.querySelector('[aria-current="true"]')?.focus?.({ preventScroll: true }); return; }
    if (t.closest('[data-off-add-btn]')) { event.preventDefault(); event.stopPropagation(); onAction('room', { room: 'solio-office', act: 'chat-add' }); return; }
    // 더하기 칸은 목록에 있다. 좁은 방에서는 목록부터 보인다(0.5.12 공개 후보 카본 B1)
    if (t.closest('[data-off-empty-add]')) { event.preventDefault(); event.stopPropagation(); inRoom = false; app.ofc.classList.remove('in-room'); onAction('room', { room: 'solio-office', act: 'chat-add', arg: 'open' }); return; }
    // 수용 인원: 「사무실」을 고르고(좁으면 방으로 넘어가) 오른쪽 칸의 수용 인원 줄을 펼쳐 초점을 둔다. 서랍이면 그림 안에서 서랍을 먼저 연다
    if (t.closest('[data-off-cap]')) { event.preventDefault(); event.stopPropagation(); inRoom = true; app.ofc.classList.add('in-room'); sideWant = true; pickChat('all', { focus: 'cap' }); return; }
    if (t.closest('[data-off-side-btn]')) { event.preventDefault(); event.stopPropagation(); setSide(!sideOpen()); return; }
    if (t.closest('[data-off-new]')) { event.preventDefault(); event.stopPropagation(); app.offNew.hidden = true; app.offThread.scrollTo?.({ top: app.offThread.scrollHeight, behavior: core.reduced() ? 'auto' : 'smooth' }); }
  };
  /* 목록 안에서는 위아래 화살표로 옮긴다(고르지는 않는다. Enter · Space로 고른다) */
  const onChatsKey = event => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = [...app.offChats.querySelectorAll(':scope > [data-chat]')], i = items.indexOf(doc.activeElement);
    if (i < 0) return;
    event.preventDefault();
    items[Math.max(0, Math.min(items.length - 1, i + (event.key === 'ArrowDown' ? 1 : -1)))].focus();
  };
  let ideaSeq = 0;
  function renderOffice(v, shown) {
    core.ideaView?.render(v, shown);
    // 원클릭 허브 · Ctrl+K에서 「아이디어 정리」를 눌렀으면 한 번 펼친다(office-room openIdea의 요청).
    // 좁은 방(390px)에서 목록이 서 있으면 아이디어 칸이 숨은 대화 쪽에 갇힌다. 먼저 대화 쪽을 보이고 연다. 기능 화면이 덮고 있으면 요청을 남겨 둔다(GPT 검수 GA2)
    if (shown && v?.idea?.seq && v.idea.seq !== ideaSeq && !v.feature) { ideaSeq = v.idea.seq; inRoom = true; app.ofc.classList.add('in-room'); core.ideaView?.open?.(); }
    const on = !!(v && v.visible);
    const feature = on && v.feature ? v.feature : null;
    // 기능 화면: 오픈소스(kind 'oss')와 화면 연결 12-03의 셋(경쟁사 · 시장 수요 · 안 쓰는 코드 정리)은 제 자리에, 그 밖은 사업계획서 자리에 그린다.
    // 하나가 열리면 사무실 방은 닫지 않고 가린다. 로그아웃 · 계정 바뀜 · 방 떠남은 office-room이 장면에서 기능을 빼므로 여기서 모두 비워진다
    const touring = !!feature?.tour;
    const isOss = !touring && feature?.kind === 'oss', fx = feature && !touring ? core.featureViews.find(f => f.kind === feature.kind) || null : null;
    const isBiz = !!feature && !touring && !isOss && !fx;
    core.tourHost.dataset.dept = touring ? feature.departmentId || '' : '';
    core.tourView.render(touring ? feature.tour : null);
    core.featureHost.dataset.dept = isBiz ? feature.departmentId || '' : '';
    core.ossHost.dataset.dept = isOss ? feature.departmentId || '' : '';
    for (const f of core.featureViews) f.host.dataset.dept = f === fx ? feature.departmentId || '' : '';
    if (app.ofc.hidden !== !!feature) app.ofc.hidden = !!feature;
    core.bizView.render(isBiz ? feature : null);
    core.ossView.render(isOss ? feature : null);
    for (const f of core.featureViews) f.view.render(f === fx ? feature : null);
    const fkey = feature ? (touring ? 'tour:' + feature.kind + ':' : isOss ? 'oss:' : fx ? fx.kind + ':' : 'biz:') + (feature.departmentId || '') : '';
    if (fkey !== featureWas) { featureWas = fkey; if (feature) (touring ? core.tourView : isOss ? core.ossView : fx ? fx.view : core.bizView).focusHead(); }
    greets = on ? v.greets || null : null;
    if (feature || !shown) hush({ now: true });
    if (feature) { core.officeFloor.show(false); placeHandoff([]); return; }
    const c = on && v.chat ? v.chat : null;
    const sel = c ? c.sel : null, selChanged = sel !== chatSel;
    chatSel = sel;
    if (selChanged && sideOpen() && !sideWant) setSide(false, { focus: false });
    // 초점을 방 안으로 보내는 새 요청이면 좁은 방에서도 방을 보인다. 요청은 다음 요청까지 남아 있으므로 새것만 본다(뒤로 간 목록을 다시 그리며 덮지 않게)
    if (on && (v.focus?.task || v.focus?.say) && core.applied.focus['solio-office'] !== v.focus.seq) inRoom = true;
    // 「부서 만들기」(office-room openAdd)의 더하기 칸은 목록에 있다. 좁은 방에서는 목록을 보인 뒤 그 칸에 초점을 둔다(GPT 검수 GA1)
    else if (on && v.focus?.key === 'add' && core.applied.focus['solio-office'] !== v.focus.seq) inRoom = false;
    app.ofc.classList.toggle('in-room', inRoom);
    assignmentFloor = shown && on && v.tasking ? v.floor : null;
    renderChats(c ? c.contacts : [], sel);
    core.setText(app.offNm, c ? c.head.nm : '');
    core.setText(app.offSay, c ? c.head.say : on ? v.say : '');
    core.setText(app.offThen, c ? c.head.then : on ? v.then : '');
    core.setText(app.offHint, on ? v.hint : '');
    app.offHint.hidden = !(on && v.hint);
    core.setText(app.offFoot, on ? v.foot : '');
    app.offCap.hidden = !(c && c.capLine);
    core.setText(app.offCap, c ? c.capLine : '');
    // 부서 더하기 칸(목록 머리의 「+」)
    const addRow = on ? (v.rows || []).find(r => r.key === 'add') : null, adding = !!(c && c.addOpen && addRow);
    app.offAddBtn.setAttribute('aria-expanded', String(adding));
    core.putRows(app.offAdd, adding ? [{ ...addRow, pin: true }] : [], 'solio-office');
    if (app.offAdd.hidden !== !adding) app.offAdd.hidden = !adding;
    // 그림. 세션도 부서도 없으면 빈 그림을 두지 않는다. 흐름 시험이 구역과 보기를 읽도록 자리에 적어 둔다
    const zones = on && v.floor ? v.floor.zones || [] : [];
    app.offSlot.hidden = !zones.length;
    const zoneKeys = zones.map(z => z.key).join(' '), viewName = on && v.floor ? v.floor.view : '';
    if (app.offSlot.dataset.zones !== zoneKeys) app.offSlot.dataset.zones = zoneKeys;
    if (app.offSlot.dataset.view !== viewName) app.offSlot.dataset.view = viewName;
    // 자리가 많으면 그림 칸을 높인다. 넓히는 문턱(18)과 좁히는 문턱(12)이 달라 직원 하나가 오갈 때 대화 칸이 들썩이지 않는다(책상 설계 검토 P1-2)
    const seatCount = on && v.floor ? floorSeatCount(v.floor) : 0, dense = app.offSlot.classList.contains('dense');
    if (dense ? seatCount <= 12 : seatCount > 18) app.offSlot.classList.toggle('dense', !dense);
    core.officeFloor.setScene(on ? v.floor : null);
    core.officeFloor.show(shown && zones.length > 0);
    if (!(shown && zones.length > 0)) placeHandoff([]);
    // 방이 보이는 동안 상대가 바뀌면 그 부서로 다가간다. 방을 처음 열거나 다시 열 때는 전체에서 시작한다
    if (shown && officeShown && selChanged && zones.length) { core.officeFloor.lean(sel && sel !== 'all' ? sel : null); core.arrive(); }
    // 고른 책상이 밝아진다. 움직임 줄이기에서는 그림이 저절로 다시 그려지지 않으므로 고른 상대가 바뀔 때 한 번 그린다(설계 검토 10)
    if (selChanged && core.reduced()) core.officeFloor.redraw();
    // 대화: 맡긴 일(고른 부서만 보이고 나머지는 숨긴다). 「부서 없는 일」과 맡기기가 꺼진 판은 가운데에 직원 줄을 세운다
    // 숨은 방에서는 스크롤 값을 읽지 않는다. 사무실을 못 보는 회원의 그림마다 배치를 다시 재지 않게 한다(0.5.12 공개 후보 Fable F3)
    const th = app.offThread, live = !!shown && on, atEnd = live && threadAtEnd(), h0 = live ? th.scrollHeight : 0;
    const tk = on && v.tasking ? { ...v.tasking, form: { ...(v.tasking.form || {}), deptPick: !!c?.composer?.deptPick }, view: !c || c.sel === 'all' || c.sel === 'lobby' ? {} : { departmentId: c.composer.departmentId } } : null;
    core.officeTasks.render(tk);
    const lobby = c?.sel === 'lobby';
    if (core.taskHost.hidden !== (!tk || lobby)) core.taskHost.hidden = !tk || lobby;
    const composing = !!(tk && c?.composer?.on);
    if (app.offCompose.hidden !== !composing) app.offCompose.hidden = !composing;
    const offSay = c && !c.composer.on ? c.composer.off || '' : '';
    core.setText(app.offOffSay, offSay);
    if (app.offOffSay.hidden !== !offSay) app.offOffSay.hidden = !offSay;
    const center = c && Array.isArray(c.center) ? c.center : [];
    core.putRows(app.offCenter, center, 'solio-office');
    if (app.offCenter.hidden !== !center.length) app.offCenter.hidden = !center.length;
    const empty = !!(c && c.empty);
    core.setText(app.offEmptySay, empty ? c.emptySay || '' : '');
    if (app.offEmpty.hidden !== !empty) app.offEmpty.hidden = !empty;
    // 오른쪽 칸
    const side = c ? c.side || [] : [];
    core.putRows(app.offRows, side, 'solio-office');
    app.ofc.classList.toggle('no-side', !side.length);
    if (app.offSideBtn.hidden !== !side.length) app.offSideBtn.hidden = !side.length;
    core.setText(app.offSideBtn, c && c.sel === 'all' ? 'AI 직원 설정' : '이 부서');
    for (const box of [app.offSide, app.offRows]) box.setAttribute('aria-label', c && c.sel === 'all' ? 'AI 직원 설정' : '이 부서');
    if (sideWant) { sideWant = false; if (side.length && app.offSideBtn.offsetParent && !sideOpen()) setSide(true, { focus: false }); }
    // 스크롤: 상대를 바꾸면 대화 끝으로. 바닥에 있을 때만 바닥을 따라가고, 위로 올려 읽는 중에 새 말이 오면 「새 답 보기」를 둔다(설계 검토 16)
    const reveal = !!shown && !officeShown;
    officeShown = !!shown;
    // 맡긴 일의 대화가 없으면(직원 줄만 설 때) 맨 위부터 보인다. 급한 직원이 맨 위에 선다(0.5.12 공개 후보 카본 B3)
    if (!live) { /* 다시 보일 때 맞춘다 */ }
    else if (core.taskHost.hidden) { if (selChanged || reveal) th.scrollTop = 0; app.offNew.hidden = true; }
    else if (selChanged || reveal) { th.scrollTop = th.scrollHeight; app.offNew.hidden = true; }
    else if (atEnd) th.scrollTop = th.scrollHeight;
    else if (th.scrollHeight > h0 + 4) app.offNew.hidden = false;
    // 숨긴 카드에 있던 초점은 고른 목록 줄로 옮긴다(설계 검토 2)
    if (core.officeTasks.takeFocusLost()) app.offChats.querySelector('[aria-current="true"]')?.focus?.({ preventScroll: true });
    if (!on) return;
    const f = v.focus;
    if (f && core.applied.focus['solio-office'] !== f.seq && (f.task || f.addBtn || f.say)) {
      core.applied.focus['solio-office'] = f.seq;
      if (f.task) setTimeout(() => { if (!core.disposed) core.officeTasks.focusTask(f.task); }, 0);
      else if (f.addBtn) core.focusEl(app.offAddBtn);
      else core.focusEl(app.offHead);
    }
    // 요청의 줄이 선 칸으로 보낸다: 「부서 없는 일」 줄은 가운데에 선다(Fable 최종 F5)
    // 요청마다 제 칸을 따로 고른다. 이미 따른 옛 초점 요청의 열쇠가 뒤에 온 여닫기 요청의 칸을 정하지 않게 한다
    const boxOf = key => (key === 'add' ? app.offAdd : key && core.rowByKey(app.offCenter, key) ? app.offCenter : app.offRows);
    for (const kind of ['closing', 'opening', 'focus']) {
      const req = v[kind];
      if (!req || (kind === 'focus' && (req.task || req.addBtn || req.say))) continue;
      core.applyRequests(boxOf(req.key), 'solio-office', { [kind]: req });
    }
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, { onOfficeOver, onOfficeLeave, drawerOpen, setSide, onSideKey, onThreadScroll, onOfficeClick, onChatsKey, renderOffice });

  // 다리를 잇고 하위 화면이나 조종기를 세우는 문장. 모든 조각의 이름이 실린 뒤 원래 차례로 돈다
  return function init() {
    core.taskHost = $('[data-off-tasks]');
    // 기획부 「사업계획서」 작업 화면(사업계획서_설계.md 6절). 열려 있는 동안 사무실의 다른 자리는 감춘다
    core.featureHost = $('[data-off-feature]');
    core.bizView = createBizplanView(core.featureHost, payload => onAction('room', { room: 'solio-office', key: 'd:' + (core.featureHost.dataset.dept || ''), ...payload }), doc);
    core.ossHost = $('[data-off-oss]');
    core.ossView = createOssView(core.ossHost, payload => onAction('room', { room: 'solio-office', key: 'd:' + (core.ossHost.dataset.dept || ''), ...payload }), doc);
    core.featureViews = [['competitors', '[data-off-cmp]', createCompetitorsView], ['market-demand', '[data-off-mkt]', createMarketDemandView],
      ['harness-clean', '[data-off-hcl]', createHarnessCleanView], ['contests', '[data-off-contests]', createContestsView], ['auto-reply', '[data-off-reply]', createAutoReplyView],
      ['branding', '[data-off-branding]', createBrandingView], ['homepage', '[data-off-homepage]', createHomepageView], ['employee-rules', '[data-off-rules]', createEmployeeRulesView]]
      .map(([kind, sel, make]) => { const { host, send } = fxHost(sel); return { kind, host, view: make(host, send, doc) }; });
    // 기능별 첫 진입 안내(solio-feature-tour.mjs): 처음 여는 기능이면 그 기능 화면 대신 이 자리에 안내 한 장이 선다
    core.tourHost = $('[data-off-tour]');
    core.tourView = mountFeatureTour(core.tourHost, { doc, send: payload => onAction('room', { room: 'solio-office', key: 'd:' + (core.tourHost.dataset.dept || ''), ...payload }) });
    core.ideaView = createIdeaView(core.taskHost, win);
    core.officeTasks = createOfficeTaskView(core.taskHost, payload => onAction('room', { room: 'solio-office', ...payload }), { formHost: app.offCompose });
    core.bubble = $('[data-off-bubble]');
    /* 책상 정리 말풍선(화면 연결 12-03): 작업 기억이 찬 직원의 머리 위에 단계 대사를 띄운다. 말하는 직원과 겹치면 말풍선이 먼저다.
       여럿이면 지금 인계할 직원과 고른 부서의 직원을 먼저 띄운다(pickHandoff).
       같은 직원 · 같은 대사면 자리만 옮긴다. 그림이 숨거나 정리할 직원이 없으면 내린다 */
    core.handoffBubble = $('[data-off-handoff]');
    core.officeFloor = createOfficeFloor(app.offFloor, {
      win,
      reduced: core.reduced,
      isOpen: key => !!key && key === chatSel,
      onHover: (zone, staff) => { markOfficeStaff(staff); },
      onTalk: placeBubble,
      onHandoff: placeHandoff,
      onPress: (zone, staff) => {
        speak(staff || (zone ? greets?.lead?.[zone] : null));
        if (staff && assignmentFloor) {
          for (const group of assignmentFloor.zones) {
            const worker = group.staff.find(person => person.id === staff);
            if (worker?.provider) {
              swapTo(worker.zone === 'lobby' ? 'all' : worker.zone, () => onAction('room', { room: 'solio-office', act: 'task-open', key: worker.zone, arg: worker.provider }));
              return;
            }
          }
        }
        if (!zone) return;
        // 「그 밖」(일곱째 부서부터)은 「사무실」을 고르고 목록을 일곱째 부서로 내린다
        if (zone === 'other') { pickChat('all'); const b = [...app.offChats.querySelectorAll('[data-chat^="d:"]')][6]; if (b) b.scrollIntoView?.({ block: 'nearest' }); return; }
        swapTo(zone, () => pickChat(zone));
      },
    });
  };
}
