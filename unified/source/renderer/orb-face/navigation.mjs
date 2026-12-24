// 방과 자리로 옮겨 가기, 커스텀 축, 원클릭 허브의 실행.
// 조립: ../orb-face.mjs
import { PLACES, placeKey, AXIS_ALIAS, SETUP_ROOMS, SHOP, LEDGER, WORK } from '../solio-places.mjs';
import { CHECKUP_AXIS_PROGS, OFFICE_ROOM_PROGS, DESIGN_AXIS_PROGS, STATUS_ROOM, STATUS_CELLS } from '../solio-oneclick-hub.mjs';
import {
  customMenuItem, normalizeCustomMenu, toggleCustomMenuItem, moveCustomMenuItem, reorderCustomMenuItem, removeCustomMenuItem,
  clearCustomMenu, CUSTOM_MENU_ERROR,
} from '../solio-custom-menu.mjs';
import { consumeChiefAgendaOpen, requestChiefAgendaOpen } from '../solio-agenda-view.mjs';
import { READ_PROGRAMS, SOLIO_CUSTOM_MENU_KEY, readStorage, writeStorage } from './constants.mjs';

export function installNavigation(core) {
  const { view, options, now, storage, readApi } = core;

  core.navSeq = 0;
  /* 커스텀 밖에서 온 이동(팔레트, 펼침, 콕핏 줄, 일감 카드, 다른 젤리 탭)은 커스텀 축을 풀어 점검실 · 사무실 흐름을 그대로 둔다.
     커스텀이 방을 여는 동안(customNav)은 풀지 않는다. 이동이 받아들여지지 않으면(false) 축을 되돌린다 */
  function outsideCustom(fn) {
    if (core.customNav) return fn();
    const was = [core.customAxis, core.customActiveKey, core.customMenuEdit];
    core.customAxis = false; core.customActiveKey = 'custom'; core.customMenuEdit = false;
    const ok = fn();
    if (ok !== true) [core.customAxis, core.customActiveKey, core.customMenuEdit] = was;
    return ok;
  }
  function todoStart(opts) { return outsideCustom(() => todoStartHere(opts)); }
  /* 일감 겹창을 연다. 겹창은 「처음 안내」의 그릇이라(한 목록 설계 3-7) 처음 안내가 남았거나 설정에서 다시 열었을 때만 연다. 그 밖에는 false */
  function todoStartHere({ keepFocus = false } = {}) {
    const state = core.machine.read();
    if (core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state)) return false;
    if (!core.firstrunDue(state) && !core.fr.open) return false;
    core.navSeq += 1;
    core.inboxShut();
    if (core.switchOpen) { core.switchOpen = false; core.fanPin = false; core.feedback.switch = ''; }
    if (core.aside) { core.aside = null; core.rooms.close(); }
    core.asideBack = null;
    // 겹창 뒤에는 오늘이 있고, 「‹ 오늘」로 접으면 오늘로 돌아온다(설계 3-6절). AI 심사와 내 AI 세팅의 방은 겹창 뒤에 열린 채 남기지 않는다
    core.todayNote = '';
    if (core.prog === 'bizplan' || core.prog === 'more' || core.prog === SHOP || core.prog === 'office-oneclick' || core.prog === 'custom' || DESIGN_AXIS_PROGS.includes(core.prog)) core.prog = 'oneclick';
    core.todo.open = true;
    if (!keepFocus) core.focus('todo');
    core.render();
    return true;
  }
  /* 「SOLIO ⌄」 펼침의 방 목록과 머리의 「일감 · 사무실」 젤리 홈(솔리오_첫화면_20261201). 일감은 첫 화면(카드)이고,
     구독 · 원클릭 · 방문자 분석 · 계정 건강 · 사무실은 지금 그 방 그대로, 사업계획서는 모든 회원의 원클릭 방이다(12-02).
     그 방을 볼 수 없는 계정이면 false */
  function roomGo(key, opts) {
    // 설정 · 내 계정 · 커뮤니티 · 창(모티프 · 내보내기 · 서재)은 지금 방 위에 뜨는 덮개라 커스텀 축을 풀지 않는다
    if (['settings', 'account', 'community', 'motif', 'export', 'books', 'chief', 'shortform'].includes(key) || core.productRooms.has(key)) return roomGoHere(key, opts);
    return outsideCustom(() => roomGoHere(key, opts));
  }
  /* 「현황」의 세 칸 가운데 이 계정에 열린 것. 열림 조건은 예전 세 방 그대로다(방문자와 사이트는 생존 점검 다리가 있으면 모든 회원) */
  function statusCells(state, programs = core.programsFor(state, core.readScenes(state))) { return STATUS_CELLS.filter(k => programs.some(p => p.key === k) || (k === 'visits' && !!core.siteProbeApi)); }
  /* 현황 안에서 칸을 바꾼다. 커스텀에서 연 현황이면 커스텀 안에 남는다 */
  function statusGo(key) {
    if (!STATUS_CELLS.includes(key)) return false;
    if (!core.customAxis) return roomGo(key, { keepFocus: true });
    core.customNav = true;
    try { if (roomGo(key, { keepFocus: true }) !== true) return false; } finally { core.customNav = false; }
    // 커스텀 목록에 없는 칸이면 하위 탭에는 지금 칸이 없다. 앞 칸을 켜 둔 채로 두지 않는다
    core.customActiveKey = key;
    core.render();
    return true;
  }
  function roomGoHere(asked, { keepFocus = false, strict = false, checkup = false } = {}) {
    const state = core.machine.read();
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || core.busyAction !== null) return false;
    // 옛 열쇠(사무실 원클릭, 커스텀, 디자인 스튜디오와 브랜드 팩)는 여기서 한 번만 새 자리로 푼다(설계 4-2절)
    const key = placeKey(asked);
    core.navSeq += 1;
    core.todayNote = '';
    // 내 가게 판이 아닌 곳으로 가면 판에서 누른 단추의 기억을 버린다. 그 방에서 「‹ 내 가게」로 바로 돌아올 때만 쓴다(GPT 판 2 GB1)
    if (key !== 'setup' && key !== 'design') core.shopRoom = '';
    // 옛 일감 자리는 오늘의 목록이다(한 목록 설계 4-4). 일감 겹창은 처음 안내의 그릇으로만 남는다(3-7)
    if (key === 'todo') return roomGoHere('oneclick', { keepFocus });
    if (key === 'bizplan') return openBizplan({ keepFocus });
    // 내 가게(머리의 탭과 옛 축 이름 design): 요약 한 장. 여기서 연 방에서 돌아오면 초점이 눌렀던 단추로 간다(한 목록 설계 4-2 판 2)
    if (key === 'setup' || key === 'design') {
      if (!state.accountKey) return false;
      core.inboxShut();
      if (core.switchOpen) { core.switchOpen = false; core.fanPin = false; core.feedback.switch = ''; }
      core.todo.open = false;
      if (core.aside) { core.aside = null; core.rooms.close(); }
      core.asideBack = null;
      const back = (SETUP_ROOMS.includes(core.prog) || core.prog === LEDGER || core.prog === WORK) && core.prog === core.shopRoom ? core.shopArg : '';
      core.shopRoom = '';
      core.prog = SHOP;
      core.shopRead();
      if (!keepFocus) core.focus(back ? 'shop-arg:' + back : 'shop');
      core.render();
      return true;
    }
    // 장부: 달마다 손익과 거래 전부. 오늘의 줄에서 열었으면 오늘로, 내 가게에서 열었으면 내 가게로 돌아간다
    if (key === LEDGER) {
      if (!state.accountKey || !core.taxCtl.usable()) return false;
      core.inboxShut();
      if (core.switchOpen) { core.switchOpen = false; core.fanPin = false; core.feedback.switch = ''; }
      core.todo.open = false;
      if (core.aside) { core.aside = null; core.rooms.close(); }
      core.asideBack = null;
      if (core.prog !== LEDGER) core.ledgerFrom = core.workSeat();
      core.prog = LEDGER;
      if (!keepFocus) core.focus('ledger');
      core.render();
      return true;
    }
    if (DESIGN_AXIS_PROGS.includes(key)) return openDesign(key, { keepFocus });
    // 가게 업무(주문, 돈, 자주 하는 일, 자료). 오늘의 줄에서 열었으면 오늘로, 내 가게에서 열었으면 내 가게로 돌아간다
    if (key === WORK) {
      if (!state.accountKey || !core.opsUsable()) return false;
      core.inboxShut();
      if (core.switchOpen) { core.switchOpen = false; core.fanPin = false; core.feedback.switch = ''; }
      core.todo.open = false;
      if (core.aside) { core.aside = null; core.rooms.close(); }
      core.asideBack = null;
      if (core.prog !== WORK) core.workFrom = core.workSeat();
      core.prog = WORK;
      if (!keepFocus) core.focus(WORK);
      core.render();
      return true;
    }
    if (key === 'motif') { if (!core.motifable(state)) return false; core.openTalk('motif'); return true; }
    // 「솔리오 치프」: 사무실 하위 탭과 커스텀 목록이 같은 창을 연다
    if (key === 'chief') { if (!core.chiefable(state)) return false; core.openTalk('chief'); return true; }
    // 「Solio Pick」: 커스텀 목록의 실무 도구와 Ctrl+K가 같은 창을 연다
    if (key === 'pick') { if (!core.pickable(state)) return false; core.openTalk('pick'); return true; }
    // 「가게 숏폼 제작」: 사무실 하위 탭과 커스텀 목록이 같은 창을 연다
    if (key === 'shortform') { if (!core.shortformable(state)) return false; core.openTalk('shortform'); return true; }
    if (key === 'export') { if (!core.exportable(state)) return false; core.openTalk('export'); return true; }
    // 「SYNK 서재」: 펼침의 서재와 같은 창이다(커스텀 목록이 연다)
    if (key === 'books') { if (!core.shelfable(state)) return false; core.openTalk('books'); return true; }
    // 명세로 붙은 제품의 방(등록부)
    if (core.productRooms.has(key)) return core.openProduct(key);
    // 「현황」: 마지막으로 본 칸, 없으면 열려 있는 첫 칸을 연다. 세 칸은 예전 열쇠(health, visits, rsi) 그대로 아래에서 열린다
    if (key === STATUS_ROOM) { const cells = statusCells(state), cell = cells.includes(core.statusLast) ? core.statusLast : cells[0]; return cell ? roomGoHere(cell, { keepFocus, strict }) : false; }
    // 「내 PC 진단」: 이 PC 진단 곁방을 연다(진단 다리가 있는 PC에서만). 점검실(하위 탭 · 콕핏 01 줄 · 점검실의 방)에서 열면
    // 돌아올 곳을 남기지 않고 닫기와 Esc가 점검실 원클릭으로 돌아온다(설계 0절 P1-3). 일감 확인 카드에서 열었으면 예전처럼 카드로 돌아간다
    if (key === 'pc') {
      if (!core.pcBridge) return false;
      if (core.aside === 'pc') { if (!keepFocus) core.focus('aside'); core.render(); return true; }
      const fromCheckup = checkup || (!core.todo.open && !core.aside && CHECKUP_AXIS_PROGS.includes(core.prog));
      if (fromCheckup) { if (core.prog !== 'oneclick') core.prog = 'oneclick'; }
      core.openAside('pc');
      if (core.aside !== 'pc') return false;
      if (fromCheckup) { core.asideBack = null; core.asideParent = null; void core.extraRead('inspect'); core.render(); }
      return true;
    }
    // 「직원 특징과 규칙」의 「앱 설정에서 바꾸기」: 설정 방의 보고 스타일과 실행 권한 줄로 간다
    if (key === 'settings') { core.openAside('settings'); return true; }
    if (key === 'account') { if (!core.rooms.hasAccount()) return false; core.openAside('account'); return core.aside === 'account'; }
    // 4축의 넷째 칸 「커뮤니티」는 화면이 지금 방 위에 연다
    // 위에서 접은 시트와 안내 줄을 화면에도 맞춘 뒤 커뮤니티를 연다. 찾기에서 바로 와도 시트가 커뮤니티 위에 남지 않는다(카본 검수 A1)
    if (key === 'community') { if (!core.communityOn(state)) { core.render(); return false; } core.inboxShut(); if (core.switchOpen) core.closeSwitch({ focusHere: false }); core.render(); return view?.openCommunity?.() === true; }
    // 원클릭 통합 허브(solio-oneclick-hub.mjs): 첫 화면 카드와 곁방을 접고 허브 한 장을 세운다. 상태 문구가 지금 판을 말하게 판을 다시 읽는다
    // 「SOLIO ⌄」 펼침과 팔레트의 「사무실」은 사무실 원클릭으로 바로 간다(설계 1절, GPT 검수 GA9).
    // 머리 젤리 탭의 「사무실」(segGo)만 마지막으로 본 하위 탭으로 돌아간다. 하위 탭 줄의 「AI 직원」은 room-go 'office'로 그 방을 바로 연다
    // 펼침에서 키보드로 고르면 펼침이 닫히며 초점이 갈 곳을 잃는다. 그때는 연 콕핏의 머리로 초점을 넘긴다(GPT 3차 검수 GA7)
    // 오늘(첫 화면): 카드와 곁방을 접고 오늘 한 장을 세운다. 두 원클릭 콕핏의 줄을 합쳐 보이므로 두 갈래의 판을 모두 다시 읽는다.
    // 자세히에서 고치고 「‹ 오늘」로 오면 다시 읽어 챙길 것이 줄어든다(설계 3-2절 「읽기 길」)
    if (key === 'oneclick') {
      core.inboxShut();
      if (core.switchOpen) { core.switchOpen = false; core.fanPin = false; core.feedback.switch = ''; }
      core.todo.open = false;
      if (core.aside) { core.aside = null; core.rooms.close(); }
      core.asideBack = null;
      core.prog = 'oneclick';
      core.refreshAgendaToday();
      for (const k of ['office', 'backup', 'bizplan', 'health', 'rsi', 'visits']) if (readApi[k]) void Promise.resolve(core.syncRead(k, { again: true })).then(() => { if (k === 'office') void core.deskRead(); });
      for (const k of ['inspect', 'card', 'billing', 'site', 'canon', 'collect', 'money', 'bots', 'calls']) void core.extraRead(k);
      if (!keepFocus) core.focus('oneclick');
      core.render();
      return true;
    }
    // 더 보기: 줄 목록 한 장(한 목록 설계 4-3). 줄을 누르면 그곳이 지금 하던 그대로 열리고, 안쪽 방에서는 여기로 돌아온다
    if (key === 'more') {
      if (!state.accountKey) return false;
      core.inboxShut();
      if (core.switchOpen) { core.switchOpen = false; core.fanPin = false; core.feedback.switch = ''; }
      core.todo.open = false;
      if (core.aside) { core.aside = null; core.rooms.close(); }
      core.asideBack = null;
      const back = core.prog !== 'more' && fromHere() === 'more' ? core.moreRow : '';
      core.prog = 'more';
      if (!keepFocus) core.focus(back ? 'more-row:' + back : 'more');
      core.render();
      return true;
    }
    const progs = core.programsFor(state, core.readScenes(state));
    // 펼침과 팔레트의 「사무실」은 축이다. 사무실 방은 없고 그 축의 운영 방(시스템 건강 따위)만 있는 계정은 그 첫 방으로 간다
    // 운영 방도 없거나 아직 불러오는 중이면 머리의 「사무실」처럼 일감 확인을 연다(GPT 검수 GA3)
    if (key === 'office' && !progs.some(p => p.key === 'office')) {
      if (strict) return false;
      const first = OFFICE_ROOM_PROGS.find(k => progs.some(p => p.key === k)); return first ? roomGo(first, { keepFocus }) : roomGoHere('oneclick', { keepFocus });
    }
    // 방문자와 사이트: 사이트 생존 점검 다리가 있으면 방문자 분석을 볼 수 없는 회원에게도 열린다(설계 0절 P1-11)
    const siteOnly = key === 'visits' && !!core.siteProbeApi;
    if (key !== 'subs' && !siteOnly && !progs.some(p => p.key === key)) return false;
    core.inboxShut();
    if (core.switchOpen) { core.switchOpen = false; core.fanPin = false; core.feedback.switch = ''; }
    core.todo.open = false;
    if (core.aside) { core.aside = null; core.rooms.close(); }
    core.asideBack = null;
    core.roomFrom = fromHere();
    core.prog = key;
    if (READ_PROGRAMS.includes(key)) core.syncRead(key, { again: true });
    if (key === 'workflows') core.wfMap.reloadIfFailed?.();
    // 구독과 정산 · 협업 흐름 맨 위의 AI 도구 연결 상태 줄(설계 0절 P1-11). 처음 들어올 때 한 번 확인한다
    if (key === 'subs' || key === 'workflows') core.inspectRuntimeOnce();
    if (key === 'visits') void core.extraRead('site');
    if (!keepFocus) core.focus(key === 'office' ? 'office-head' : 'here');
    core.render();
    return true;
  }
  /* 「사업계획서」는 모든 회원의 원클릭 방이다(솔리오_사업계획서_원클릭_20261201 가 한 장, 유호님 12-01 「추천대로 가」). 사무실 기획부의 작업 화면은
     사무실 안에서 그대로 연다(office-room.mjs feature-open). 오늘 목록에서 왔으면 line(사람이 정할 곳의 열쇠)에 초점을 건다. 방이 서고 읽는 일은 화면이 한다 */
  function openBizplan(opts) { return outsideCustom(() => openBizplanHere(opts)); }
  function openBizplanHere({ line = null, keepFocus = false } = {}) {
    const state = core.machine.read();
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || !state.accountKey) return false;
    core.navSeq += 1;
    // 내 가게 판의 단추가 연 길이 아니면 판에서 누른 단추의 기억을 버린다(카본 판 2 후속 B1)
    if (!core.shopOpening) core.shopRoom = '';
    core.todayNote = '';
    core.inboxShut();
    if (core.switchOpen) { core.switchOpen = false; core.fanPin = false; core.feedback.switch = ''; }
    // 처음 안내(일감 겹창)에서 열었으면 「‹ 오늘」이 처음 안내로 돌아간다. 그 밖에서는 오늘로 돌아간다
    if (core.prog !== 'bizplan') core.bizFrom = core.todo.open && !core.aside ? 'todo' : 'oneclick';
    core.todo.open = false;
    if (core.aside) { core.aside = null; core.rooms.close(); }
    core.asideBack = null;
    // 방이 읽는 판과 같은 판을 다시 읽어 줄도 맞춘다(방 안에서 고친 것이 카드 수에 늦게 남지 않게). 계정이 처음 정해지는 읽기는 방 상태를 지우므로 먼저 부른다
    core.syncRead('bizplan', { again: true });
    core.prog = 'bizplan';
    core.bizFocus = typeof line === 'string' && line ? { key: line, seq: ++core.bizFocusSeq } : null;
    if (!keepFocus) core.focus('bizplan');
    core.render();
    return true;
  }
  /* 「디자인실」의 다섯 방(docs/디자인/솔리오_디자인실_사업계획서정본_20261208/설계.md 2.2절). 설치판 모든 회원(member && accountKey)에게 열린다.
     카드 · 곁방 · 알림함 · 펼침을 접고 그 방 한 장을 세운다. 방 안의 판은 화면(solio-design-view.mjs)이 본체에서 직접 읽는다 */
  function openDesign(key, { keepFocus = false } = {}) {
    const state = core.machine.read();
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || !state.accountKey || !DESIGN_AXIS_PROGS.includes(key)) return false;
    core.navSeq += 1;
    if (!core.shopOpening) core.shopRoom = '';
    core.todayNote = '';
    core.inboxShut();
    if (core.switchOpen) { core.switchOpen = false; core.fanPin = false; core.feedback.switch = ''; }
    core.todo.open = false;
    if (core.aside) { core.aside = null; core.rooms.close(); }
    core.asideBack = null;
    core.prog = key;
    if (!keepFocus) core.focus('design');
    core.render();
    return true;
  }
  /* 「‹ 오늘」: 오늘로 돌아간다(설계 3-3절). 처음 안내(일감 겹창)에서 열었으면 처음 안내로 돌아가고 초점은 그 머리 글에 둔다.
     그사이 처음 안내를 마쳤으면 오늘로 간다 */
  function bizplanBack() {
    if (core.prog !== 'bizplan') return false;
    if (core.bizFrom === 'todo') {
      core.bizFrom = 'oneclick';
      if (todoStart({ keepFocus: true })) { core.focus('todo-head'); core.render(); return true; }
    }
    return roomGo('oneclick');
  }

  /* 머리 젤리 탭(2축: 점검실 · 사무실). 점검실은 늘 점검실 원클릭으로 한 번에 돌아온다.
     사무실은 직전에 사무실에서 보던 하위 탭(처음은 사무실 원클릭, 설계 0절 P1-1)으로 간다.
     옛 「오늘」(work)은 사무실의 일감 확인이다. 그 하위 방을 이제 볼 수 없으면 사무실 원클릭으로 간다 */
  function segGo(key, opts = {}) {
    return outsideCustom(() => segGoHere(key, opts));
  }
  /* 옛 축 열쇠(머리 젤리 탭, 찾기의 nav, 커스텀 목록 따위)는 자리 셋으로 푼다(한 목록 설계 4-4): 점검실 · 사무실 · 커스텀 · 일감은 오늘, 디자인실은 내 가게다 */
  function segGoHere(key, { keepFocus = true } = {}) {
    const to = Object.prototype.hasOwnProperty.call(AXIS_ALIAS, key) ? AXIS_ALIAS[key] : '';
    return to ? roomGo(to, { keepFocus }) : false;
  }
  /* 머리의 탭과 Ctrl 1, 2, 3(한 목록 설계 3-6, 4-1). 커뮤니티가 덮고 있으면 먼저 닫고, 초점은 그 자리의 머리로 간다.
     오늘이면 바로 위아래 키로 줄을 옮길 수 있다 */
  function placeGo(key) {
    if (!PLACES.some(p => p.key === key)) return false;
    view?.closeCommunity?.();
    return roomGo(key);
  }
  /* 안쪽 방을 여는 지금 자리. 더 보기와 거기서 연 방이면 더 보기, 그 밖은 오늘이다 */
  function fromHere() {
    if (core.prog === 'more' || (core.prog === LEDGER && core.ledgerFrom === 'more')) return 'more';
    return core.prog === 'oneclick' || core.prog === SHOP || core.prog === LEDGER || core.prog === WORK || core.prog === 'bizplan' || DESIGN_AXIS_PROGS.includes(core.prog) ? 'oneclick' : core.roomFrom;
  }
  /* ── 셋째 축 「커스텀」(2026-12-07, solio-custom-menu.mjs) ── */
  /* 계정이 바뀌거나 로그아웃하면 앞 계정의 커스텀 목록, 편집 상태, 늦은 저장 답을 모두 버린다 */
  function customReset() {
    core.customAxis = false; core.customActiveKey = 'custom'; core.customMenuEdit = false; core.customMenuError = '';
    core.customMenuCache = core.freshCustomMenu();
    core.customVisible = new Set();
    if (core.prog === 'custom') core.prog = 'oneclick';
  }
  /* 이 계정의 고른 목록. 회원 설정(solioPrefs)의 customMenu가 배열이면 정본이고 이 PC 기록에도 옮긴다. 아직 null이면 이 PC 기록이다.
     저장을 기다리는 동안이나 받아들인 저장보다 옛 판(updatedAt이 작다)은 손님이 막 고친 목록을 덮지 않는다 */
  function customMenuSync(account) {
    if (core.customMenuCache.account !== account) {
      customReset();
      core.customMenuCache.account = account;
      if (account) {
        let saved = null;
        try { saved = JSON.parse(readStorage(storage, SOLIO_CUSTOM_MENU_KEY + account) || 'null'); } catch { saved = null; }
        core.customMenuCache.list = normalizeCustomMenu(saved) || [];
      }
    }
    if (!account) return [];
    const c = core.customMenuCache, p = core.tour.account() === account ? core.tour.prefs() : null;
    if (p && p !== c.prefsSeen) {
      c.prefsSeen = p;
      const at = Number.isSafeInteger(p.updatedAt) ? p.updatedAt : 0;
      if (core.CUSTOM_MENU_SHOWN && Array.isArray(p.customMenu) && c.pending === 0 && !c.failed && at >= c.savedAt) {
        const next = normalizeCustomMenu(p.customMenu) || [];
        if (JSON.stringify(next) !== JSON.stringify(c.list)) { c.list = next; writeStorage(storage, SOLIO_CUSTOM_MENU_KEY + account, JSON.stringify(next)); }
      }
    }
    return c.list || [];
  }
  /* 고친 목록을 곧바로 화면과 이 PC 기록에 두고, 회원 설정에도 보낸다. 뒤에 보낸 저장이 있으면 앞 저장의 늦은 답(실패 포함)은 버린다 */
  function customMenuSave(next) {
    const state = core.machine.read();
    const account = core.memberShown(state) && state.accountKey ? state.accountKey : null;
    if (!account) return false;
    customMenuSync(account);
    const c = core.customMenuCache, list = normalizeCustomMenu(next) || [];
    if (JSON.stringify(list) === JSON.stringify(c.list) && !c.failed) return true;
    c.list = list;
    c.failed = false;
    writeStorage(storage, SOLIO_CUSTOM_MENU_KEY + account, JSON.stringify(list));
    core.customMenuError = '';
    if (typeof core.prefsApi?.update === 'function') {
      const my = ++core.customSaveSeq;
      c.pending += 1;
      let ask;
      try { ask = Promise.resolve(core.prefsApi.update({ customMenu: list })); } catch { ask = Promise.resolve(null); }
      void ask.catch(() => null).then(res => {
        if (core.disposed || core.customMenuCache !== c) return;
        c.pending = Math.max(0, c.pending - 1);
        if (my !== core.customSaveSeq) return;
        if (res && res.ok === true) { const at = res.preferences?.updatedAt; if (Number.isSafeInteger(at) && at > c.savedAt) c.savedAt = at; c.failed = false; core.customMenuError = ''; }
        // 로그인이 바뀐 답은 이 계정의 실패가 아니다. 그 밖의 실패만 알리고(failed 유지) 서버 옛 판 덮어쓰기를 막으며 재시도를 연다(Fable CA5)
        else if (res?.code !== 'AUTH_CHANGED' && res?.code !== 'SIGN_IN_REQUIRED') { c.failed = true; core.customMenuError = CUSTOM_MENU_ERROR; }
        core.render();
      });
    }
    core.render();
    return true;
  }
  /* 머리의 「커스텀」: 카드 · 곁방 · 알림함 · 펼침을 접고 커스텀 목록 한 장을 세운다. 상태 줄이 지금 판을 말하게 두 원클릭의 판을 가볍게 다시 읽는다 */
  function customGo({ keepFocus = true } = {}) {
    const state = core.machine.read();
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || !state.accountKey || core.busyAction !== null) return false;
    core.navSeq += 1;
    core.inboxShut();
    if (core.switchOpen) { core.switchOpen = false; core.fanPin = false; core.feedback.switch = ''; }
    core.todo.open = false;
    if (core.aside) { core.aside = null; core.rooms.close(); }
    core.asideBack = null; core.asideParent = null;
    core.customAxis = true; core.customActiveKey = 'custom';
    core.prog = 'custom';
    for (const k of ['office', 'backup', 'bizplan']) if (readApi[k]) core.syncRead(k, { again: true });
    void core.extraRead('inspect');
    if (!keepFocus) core.focus('custom');
    core.render();
    return true;
  }
  /* 커스텀 목록 뒤로 돌아간다(그리지 않는다). 창 · 곁방을 커스텀 목록 위에 열 때 쓴다 */
  function customHome() {
    core.todo.open = false;
    core.prog = 'custom';
  }
  /* 커스텀 목록이나 커스텀 하위 탭에서 한 항목을 연다. 연 곳에서도 커스텀 탭이 남는다 */
  function customOpen(key, { keepFocus = false } = {}) {
    if (key === 'custom') return customGo({ keepFocus });
    const state = core.machine.read();
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || !state.accountKey || core.busyAction !== null) return false;
    const c = customMenuItem(key);
    if (!c || !customMenuSync(state.accountKey).includes(key) || !core.customVisible.has(key)) return false;
    const run = c.run;
    let ok = false, active = key;
    core.customNav = true;
    try {
      if (run.kind === 'product' || (run.kind === 'room' && ['motif', 'export', 'books', 'chief', 'shortform'].includes(run.key))) {
        // 창(모달)은 커스텀 목록 위에 연다. 닫으면 목록 그대로다
        if (core.aside) { core.aside = null; core.rooms.close(); core.asideBack = null; core.asideParent = null; }
        customHome();
        ok = roomGo(run.key, { keepFocus: true });
        active = 'custom';
      } else if (run.kind === 'nav' && run.target === 'community') {
        customHome();
        ok = roomGo('community');
        active = 'custom';
      } else if (run.kind === 'aside' && (run.key === 'settings' || run.key === 'account')) {
        // 설정 · 내 계정은 커스텀 목록 위의 곁방이다. 닫기 · Esc가 커스텀 목록으로 돌아온다
        if (core.aside) { core.aside = null; core.rooms.close(); core.asideBack = null; core.asideParent = null; }
        customHome();
        ok = roomGo(run.key);
        active = 'custom';
      } else if (run.kind === 'aside' && run.key === 'pc') {
        if (!core.pcBridge) return false;
        if (core.aside === 'pc') { ok = true; if (!keepFocus) core.focus('aside'); }
        else {
          if (core.aside) { core.aside = null; core.rooms.close(); core.asideBack = null; core.asideParent = null; }
          customHome();
          core.openAside('pc');
          ok = core.aside === 'pc';
          if (ok) { core.asideBack = null; core.asideParent = null; void core.extraRead('inspect'); }
        }
      } else if (run.kind === 'room') {
        // 부서 기능 화면을 연 뒤 커스텀 목록이나 다른 방을 거쳐 「AI 직원」을 눌러도 사무실 본 화면으로 돌아간다(카본 검수 A1)
        if (run.key === 'office') core.office.closeFeature?.();
        ok = roomGo(run.key, { keepFocus });
      } else if (run.kind === 'office-feature' || run.kind === 'office-idea') {
        ok = oneclickRun({ ...run, deptId: core.ocDept || null });
      } else if (run.kind === 'calm') {
        // Calm은 따로 뜨는 창이다. 지금 보이는 커스텀 목록이나 커스텀에서 연 방과 그 하위 탭 활성은 그대로 둔다(카본 검수 A1)
        ok = core.openCalm();
        active = core.customAxis ? core.customActiveKey : 'custom';
      }
    } finally { core.customNav = false; }
    if (ok !== true) { core.render(); return false; }
    core.customAxis = true; core.customActiveKey = active;
    core.render();
    return true;
  }
  /* 커스텀 목록 화면의 단추(solio-custom-menu-view.mjs). 편집은 지금 보이는 열쇠의 차례만 바꾸고 보이지 않는 열쇠는 제자리에 둔다.
     목록이 화면에 서지 않는 동안(1단계)에는 아무것도 하지 않는다. 열기는 목록 화면을 세우고, 편집은 두 기록을 고치기 때문이다 */
  function customMenuAct(p) {
    if (!core.CUSTOM_MENU_SHOWN || !p || typeof p !== 'object') return false;
    const state = core.machine.read();
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || !state.accountKey) return false;
    const list = customMenuSync(state.accountKey), key = typeof p.key === 'string' ? p.key : '';
    switch (p.act) {
      case 'open': return customOpen(key, { keepFocus: p.keepFocus === true });
      case 'edit': core.customMenuEdit = true; core.render(); return true;
      case 'done': core.customMenuEdit = false; if (core.customMenuCache.failed) customMenuSave(list); core.focus('custom'); core.render(); return true;
      case 'toggle': if (!core.customMenuEdit) core.customMenuEdit = true; return customMenuSave(toggleCustomMenuItem(list, key));
      case 'remove': return customMenuSave(removeCustomMenuItem(list, key));
      case 'move': return customMenuSave(moveCustomMenuItem(list, key, p.delta === -1 ? -1 : p.delta === 1 ? 1 : 0, core.customVisible));
      case 'reorder': return Number.isInteger(p.to) ? customMenuSave(reorderCustomMenuItem(list, key, p.to, core.customVisible)) : false;
      case 'clear': return customMenuSave(clearCustomMenu());
      case 'dept': { const id = typeof p.id === 'string' ? p.id : ''; if (core.ocDept !== id) { core.ocDept = id || null; core.render(); } return true; }
      case 'palette': return view?.openPalette?.() === true;
      default: return false;
    }
  }
  /* 아이디어 띵킹 다리(office.ideaSnapshot …)가 있는 PC인가. 없으면 허브에 「아이디어 띵킹」를 세우지 않는다 */
  function ideaOn() {
    const o = options.office;
    return !!o && ['ideaSnapshot', 'ideaStart', 'ideaCancel', 'ideaResume'].every(k => typeof o[k] === 'function');
  }
  /* 원클릭 허브와 Ctrl+K 팔레트의 실행(solio-oneclick-hub.mjs의 run). 연 곳이 있으면 true */
  function oneclickRun(run) {
    // Ctrl+K의 「SYNK Calm」은 따로 뜨는 창이라 커스텀 탭과 거기서 연 방의 자리를 그대로 둔다
    if (run?.kind === 'calm') return oneclickRunHere(run);
    return outsideCustom(() => oneclickRunHere(run));
  }
  function oneclickRunHere(run) {
    if (!run || typeof run !== 'object') return false;
    const state = core.machine.read();
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state)) return false;
    // 오늘이 여는 부서 기능은 그 부서에서만 연다. 부서가 사라졌으면 다른 부서로 대신 열지 않는다(아스트라 설계 검토).
    // 공용 허브의 부서 기능 분기는 원래대로 두고(치프 시험이 그 모양을 지킨다), 오늘이 붙인 표시만 여기서 먼저 가른다
    if (run.kind === 'office-feature' && run.strict === true) return openStrictFeature(run);
    switch (run.kind) {
      case 'room': {
        if (typeof run.key !== 'string' || !run.key) return false;
        if (run.key === 'chief' && run.agenda === true) {
          const eventId = typeof run.eventId === 'string' && run.eventId ? run.eventId : typeof run.agendaId === 'string' ? run.agendaId : '';
          const hadTalk = Boolean(core.talkAs);
          requestChiefAgendaOpen(options.solioChief, { compartment: 'company', eventId });
          let opened = false;
          let chiefOpened = false;
          try {
            opened = roomGo(run.key);
            chiefOpened = !hadTalk && opened && Boolean(core.talkAs);
          } finally {
            if (!chiefOpened) consumeChiefAgendaOpen(options.solioChief);
          }
          return opened;
        }
        // 점검실 04가 협업 흐름 지도 탭을 부탁하면 계기판 탭을 보던 중이어도 지도 탭으로 바꿔 「AI 도구 연결 상태」 줄이 바로 보이게 한다(GPT 검수 GA8 · GB13)
        if (run.key === 'workflows' && run.tab === 'map') core.wfTab = 'map';
        return roomGo(run.key);
      }
      case 'aside': {
        // 점검실 콕핏 01 줄(또는 점검실에서 찾기로 연 내 PC 진단)은 닫으면 점검실 원클릭으로 돌아온다(설계 0절 P1-3)
        if (run.key === 'pc') return roomGo('pc', { checkup: core.prog === 'oneclick' && !core.todo.open && !core.aside });
        // 콕핏 04 줄: 설정 곁방을 열고 업데이트 줄까지 내려 초점을 건다(알림함의 설정 열기와 같은 길)
        if (run.key === 'settings' && run.focus === 'update') return core.inboxSettings('update', { openRow: true });
        // 오늘의 「시각 바꾸기」: 설정 곁방을 열고 오늘 점검 줄을 펼친다(메뉴 정리 2단계 2절)
        if (run.key === 'settings' && run.focus === 'today') return core.inboxSettings('today', { openRow: true });
        if (run.key === 'settings' || run.key === 'account') return roomGo(run.key);
        return false;
      }
      case 'nav': {
        if (run.target === 'work') return roomGo('oneclick');
        if (run.target === 'community') return roomGo('community');
        // 자리로 갈 때 초점도 그 자리의 머리로 간다. 찾기가 닫히며 숨은 단추로 돌아가지 않는다
        return segGo(run.target, { keepFocus: false });
      }
      case 'theme-toggle': return view?.toggleTheme?.() === true;
      // Ctrl K의 「가게 업무」와 「새 견적」 같은 줄: 그 방의 그 탭과 줄을 바로 연다
      case 'work': return core.openWork(run.target || null);
      // 명세로 붙은 제품. 커스텀 목록과 Ctrl+K의 줄이 같은 방을 연다
      case 'product': return roomGo(run.key);
      // Ctrl+K의 「SYNK Calm」: 따로 뜨는 창이라 지금 방은 그대로다
      case 'calm': return core.openCalm();
      case 'estimate': return core.openEstimate();
      case 'revenue': return view.openRevenue?.() === true;
      // Ctrl K의 「더 보기」 구역(알림, 서재, 커뮤니티). 시트를 거치지 않고 그곳을 바로 연다
      case 'more': return typeof run.key === 'string' && core.moreTarget(run.key);
      // Ctrl K의 「봇」과 개발판의 「기능」: 사무실을 열고 그 봇을 고른다
      case 'office-bot': return core.officeOpenBot(run.bot);
      // 콕핏 아래 「모든 도구 찾기」: 전역 찾기(Ctrl+K)
      case 'palette': return view?.openPalette?.() === true;
      // 오늘의 주 단추. 무엇을 받든 오늘 회차를 돌린다(설계 3-2절)
      case 'sweep': return core.runTodaySweep();
      // 오늘의 사업 줄이 솔리오가 모은 것을 셌으면 그 자리는 정본 방의 「모은 자료」다(메뉴 정리 2단계 3-8절)
      case 'collect': return openCollect();
      // 오늘 목록의 돈 줄: 내 가게를 열고 요금제 구역을 펼쳐 맨 위로 올린 뒤 그 구역의 「접기」에 초점을 둔다(2단계 설계 10장)
      // 오늘 목록의 전화 문의 줄(점검 봇): 내 가게를 열고 전화 문의 구역을 맨 위로 올린 뒤 그 구역의 단추에 초점을 둔다(12-19)
      case 'shop-calls': {
        if (roomGo('setup', { keepFocus: true }) !== true) return false;
        void core.extraRead('calls');
        core.shopReveal = { key: 'calls', seq: (core.shopReveal?.seq || 0) + 1, at: now() };
        core.focus('shop-arg:calls:open');
        core.render();
        return true;
      }
      case 'shop-plan': {
        if (!core.planCtl.openCard() || roomGo('setup', { keepFocus: true }) !== true) return false;
        core.shopReveal = { key: 'plan', seq: (core.shopReveal?.seq || 0) + 1, at: now() };
        core.focus('shop-arg:plan:fold');
        core.render();
        return true;
      }
      // 오늘 목록의 맡기기 줄: 같은 꼴로 맡기기 구역을 펼쳐 올리고 그 구역의 「접기」에 초점을 둔다(3단계 설계 10장)
      case 'shop-hand': {
        if (!core.handCtl.openCard() || roomGo('setup', { keepFocus: true }) !== true) return false;
        core.shopReveal = { key: 'hand', seq: (core.shopReveal?.seq || 0) + 1, at: now() };
        core.focus('shop-arg:hand:fold');
        core.render();
        return true;
      }
      // 허브의 「부서 만들기」: 사무실을 열고 부서 더하기 칸을 연다(동기 불리언 유지; 커뮤니티 비동기 경로는 community-open-office)
      case 'office-add': {
        if (!officeStands()) return false;
        // 방이 실제로 섰을 때만 사무실 동작을 부른다
        if (!roomGo('office', { keepFocus: true }) || core.prog !== 'office') return false;
        core.office.openAdd();
        return true;
      }
      case 'office-feature': case 'office-idea': {
        if (!officeStands()) return false;
        if (!roomGo('office', { keepFocus: true })) return false;
        if (core.prog !== 'office') return false;
        const dept = typeof run.deptId === 'string' && run.deptId ? run.deptId : core.ocDept;
        // 커뮤니티의 「부서 규칙에서 확인하기」는 넣은 자리(탭 · 파일)로 바로 연다
        const at = run.tab || run.file ? { ...(run.tab ? { tab: String(run.tab) } : {}), ...(run.file ? { file: String(run.file) } : {}) } : null;
        const ok = run.kind === 'office-idea' ? core.office.openIdea(dept) : at ? core.office.openFeature(String(run.feature || ''), dept, at) : core.office.openFeature(String(run.feature || ''), dept);
        // 부서가 없으면 사무실의 부서 더하기 칸이 열려 있다(office-room openAdd). 초점은 그 칸이 가져간다
        if (!ok) core.render();
        return true;
      }
      default: return false;
    }
  }
  /* 이 계정에 지금 열 수 있는 사무실 방이 있는가. 없을 때 roomGo('office')를 부르면 다른 운영 방이나 오늘로 대신 옮기므로,
     사무실 안의 동작은 옮기기 전에 이것부터 본다. 없으면 있던 방에 그대로 둔다 */
  function officeStands() {
    const state = core.machine.read();
    return core.programsFor(state, core.readScenes(state)).some(p => p.key === 'office');
  }
  /* 오늘의 줄이 여는 부서 기능(설계 3-6절). 그 부서에 그 기능 방을 열 수 있을 때만 연다. 부서가 사라졌으면 다른 부서로 대신 열지 않고
     오늘에 이유 한 줄을 남긴다(아스트라 설계 검토, openChiefFeature와 같은 엄격한 길) */
  function openStrictFeature(run) {
    const cap = String(run.feature || ''), dept = typeof run.deptId === 'string' ? run.deptId : '';
    if (!cap || !dept || !core.office.canOpenFeature(cap, dept)) { core.todayNote = core.TODAY_NOTE.dept; core.render(); return false; }
    if (!roomGo('office', { keepFocus: true, strict: true })) return false;
    if (core.office.openFeature(cap, dept, { strictDept: true }) !== true) { core.todayNote = core.TODAY_NOTE.dept; core.render(); return false; }
    return true;
  }
  /* 「모은 자료」를 연다(메뉴 정리 2단계 3-8절). 오늘의 사업 줄, 할 일 카드, 알림함이 같은 길로 온다.
     내 가게의 「내 가게 정보」 방을 열고 이 계정의 새 표를 지어, 방이 그 구역으로 스크롤하고 초점을 옮기게 한다 */
  function openCollect() { return openCanonAt('collect'); }
  /* 내 가게 정보 방을 열고 그 자리(모은 자료나 정본의 한 칸)로 초점을 옮기게 한다. 번호가 붙어 같은 자리를 다시 눌러도 새 표다 */
  function openCanonAt(where) {
    const state = core.machine.read();
    if (core.disposed || !state.accountKey) return false;
    const was = core.designFocus;
    core.designFocus = { account: state.accountKey, token: (where === 'collect' ? 'collect:' : where + '#') + (++core.designFocusSeq) };
    if (roomGo('design-canon', { keepFocus: true }) === true) return true;
    core.designFocus = was;
    return false;
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    todoStart, todoStartHere, roomGo, statusCells, statusGo, openBizplan, bizplanBack, segGo, placeGo, fromHere, customReset, customMenuSync,
    customMenuAct, ideaOn, oneclickRun, openCollect, openCanonAt,
  });
}
