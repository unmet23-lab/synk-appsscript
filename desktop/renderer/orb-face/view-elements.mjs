// 바탕 마크업을 세우고 화면 조각들이 함께 쓰는 요소를 찾는 조각. 다른 조각보다 먼저 돈다.
// 조립: ../orb-face-view.mjs
import { mountRuntimeBar } from '../solio-workflow-map-view.mjs';
import { mountStdFace, SITE_FACE } from '../solio-std-face-view.mjs';
import { mountBillingAssistant } from '../billing-assistant-view.mjs';
import { mountPcAudit } from '../pc-audit-view.mjs';
import { mountRevenue } from '../revenue-view.mjs';
import { ASIDE_NAMES, markup } from './view-markup.mjs';

export function createViewElements(core) {
  const { root, options, onAction } = core;
  const doc = root.ownerDocument || globalThis.document;
  const win = doc?.defaultView || globalThis;
  root.id = root.id || 'portal-entry';
  root.classList.add('orb-face-root');
  root.innerHTML = markup();

  const $ = sel => root.querySelector(sel);
  const billingView = mountBillingAssistant($('[data-billing-assistant]'), options.billingAssistant);
  // 매출 관리는 방이 아니라 그 자리에 뜨는 창이다. 어느 방에서 열든 닫으면 보던 자리의 그 단추다. 그사이 화면이 다시 그려져 단추가 새것이면 같은 열쇠로 찾는다
  const sameSeat = el => { const k = ['c', 'sh'].find(x => el?.dataset?.[x]); return k ? [...root.querySelectorAll(`[data-${k}]`)].find(n => n.dataset[k] === el.dataset[k]) || null : null; };
  // 오늘의 줄은 누르는 순간 그 단추를 잠깐 쉬게 해 초점이 풀린다. 그래서 누른 단추를 따로 쥐어 두었다가 창이 닫힐 때 그 자리로 보낸다
  core.pressed = null; core.revenueFrom = null; core.revenueOwner = null;
  root.addEventListener('click', e => { core.pressed = e.target?.closest?.('button') || null; }, true);
  const revenueView = mountRevenue($('[data-revenue-home]'), options.billingAssistant, {
    onNotice: text => { onAction('say', text); },
    onClose: from => { if (!from?.isConnected || from === doc.body) (sameSeat(from) || sameSeat(core.revenueFrom))?.focus({ preventScroll: true }); core.revenueFrom = null; onAction('revenue-closed'); },
  });
  // 같은 구역이 두 방에 선다. 보이는 방의 것만 회원을 받고, 나머지는 비운다(render).
  // 내 PC 진단 곁방의 것에는 비밀키 유출 위생과 AI 캐시 구역이 더 선다(점검실 01, 2026-12-07)
  const auditViews = { backup: mountPcAudit($('[data-pc-audit="backup"]'), options.pcAudit), pc: mountPcAudit($('[data-pc-audit="pc"]'), options.pcAudit, { inspect: options.oneclickInspect || null }) };
  /* AI 도구 연결 상태 줄(구독과 정산 맨 위, 협업 흐름의 탭 줄 아래)과 「내 사이트」 판(방문자와 사이트 맨 위, 솔리오 표준). 설계 0절 P1-11 */
  const runtimeBars = { subs: mountRuntimeBar($('[data-runtime-bar="subs"]'), options.oneclickInspect || null, { doc }), workflows: mountRuntimeBar($('[data-runtime-bar="workflows"]'), options.oneclickInspect || null, { doc }) };
  const siteView = mountStdFace($('[data-std-face]'), options.std || null, { ...SITE_FACE, doc, onOpen: run => onAction('oneclick-run', run) });
  const stageEl = $('.orb-stage');
  /* 구독과 정산의 「AI 도구 연결 상태」 줄 높이를 무대의 --rt-h로 넘긴다. 좁은 창에서 줄이 두 줄이 되면 방이 그만큼 내려간다(GPT 검수 GB16) */
  const rtSubsBox = $('[data-runtime-bar="subs"]');
  let rtSubsOn = false;
  function syncRtHeight(on = rtSubsOn) {
    rtSubsOn = !!on;
    if (!stageEl?.style) return;
    let h = 0;
    if (rtSubsOn && rtSubsBox && !rtSubsBox.hidden) { try { h = Math.round(rtSubsBox.getBoundingClientRect?.().height || 0); } catch { h = 0; } }
    const v = h > 0 ? `${h}px` : '';
    if ((stageEl.style.getPropertyValue?.('--rt-h') || '') === v) return;
    if (v) stageEl.style.setProperty('--rt-h', v); else stageEl.style.removeProperty?.('--rt-h');
  }
  // 줄의 글이 늦게 와서(첫 확인) 높이가 바뀌어도 따라간다
  const rtSubsWatch = rtSubsBox && typeof win?.ResizeObserver === 'function' ? new win.ResizeObserver(() => syncRtHeight()) : null;
  try { if (rtSubsWatch && rtSubsBox) rtSubsWatch.observe(rtSubsBox); } catch { /* 관찰 없이도 그릴 때마다 맞춘다 */ }
  const heading = $('[data-orb-heading]');
  const layers = { ask: $('[data-layer="ask"]'), switch: $('[data-layer="switch"]'), app: $('[data-layer="app"]') };
  const ask = {
    unconf: $('[data-ask-unconf]'), signin: $('[data-orb-act="signin"]'), feedback: $('[data-portal-auth-feedback]'), signup: $('[data-orb-act="signup"]'),
    note: $('[data-ask-note]'), form: $('[data-portal-pane="invite"]'), input: $('#portal-invite-input'), status: $('[data-ask-status]'),
    inviteError: $('#portal-invite-error'), actions: $('[data-ask-actions]'), ways: $('.ask-ways'), statusBox: $('[data-ask-status-box]'),
  };
  const sw = { lead: $('[data-sw-lead]'), error: $('[data-sw-error]'), names: $('[data-sw-names]'), foot: $('[data-sw-foot]'), close: $('[data-orb-act="close-switch"]') };
  const app = {
    orbBtn: $('.here-orb'), nameBtn: $('.here-name'), name: $('[data-here-text]'), legacyBack: $('.legacy-back'), bandClose: $('.band-close'),
    solio: $('[data-room="solio"]'), say: $('[data-say]'), then: $('[data-then]'), rows: $('[data-rows]'), read: $('[data-read]'),
    brief: $('[data-brief]'), soon: $('[data-soon]'), soonMore: $('[data-soon-more]'),
    board: $('[data-board]'), boardCols: $('[data-board-cols]'), repH: $('[data-rep-h]'), sayTag: $('[data-say-tag]'), report: $('[data-report]'), repMore: $('[data-rep-more]'), repCost: $('[data-rep-cost]'),
    diag: $('[data-diag]'), diagWhen: $('[data-diag-when]'), diagName: $('[data-diag-name]'), diagWord: $('[data-diag-word]'), diagSay: $('[data-diag-say]'), diagCost: $('[data-diag-cost]'), details: $('[data-details]'), detailsTop: $('[data-details-top]'),
    reread: $('[data-orb-act="reread"]'), subsManage: $('[data-orb-act="subs-manage"]'), fan: $('[data-orb-fan]'), fanError: $('[data-fan-error]'), fanLead: $('[data-fan-lead]'), connect: $('.read [data-orb-act="connect"]'), subStart: $('[data-sub-start]'), subPeek: $('[data-sub-peek]'), recheck: $('[data-orb-act="recheck-auth"]'), solioStatus: $('[data-solio-status]'),
    space: $('[data-room="space"]'), spaceSay: $('[data-space-say]'), spaceThen: $('[data-space-then]'), spaceError: $('[data-space-error]'), reopen: $('[data-orb-act="reopen-space"]'),
    share: $('[data-share]'), shareScreens: $('[data-share-screens]'), shareWindows: $('[data-share-windows]'), shareScreensH: $('[data-share-screens-h]'), shareWindowsH: $('[data-share-windows-h]'),
    rail: $('[data-orb-rail]'), objs: [...root.querySelectorAll('[data-orb-prog]')],
    visits: $('[data-room="solio-visits"]'), visSay: $('[data-vis-say]'), visThen: $('[data-vis-then]'), visRows: $('[data-vis-rows]'), visWhen: $('[data-vis-when]'), visScope: $('[data-vis-scope]'),
    backup: $('[data-room="solio-backup"]'), bakSay: $('[data-bak-say]'), bakThen: $('[data-bak-then]'), bakActs: $('[data-bak-acts]'), bakRows: $('[data-bak-rows]'), bakWhen: $('[data-bak-when]'), bakScope: $('[data-bak-scope]'),
    bakBoard: $('[data-bak-board]'), bakDrive: $('[data-bak-drive]'), bakFlow: $('[data-bak-flow]'), bakHelper: $('[data-bak-helper]'), bakSum: $('[data-bak-sum]'), bakSteps: $('[data-bak-steps]'), bakGroups: $('[data-bak-groups]'),
    bakDoor: $('[data-bak-door]'), bakDoorNm: $('[data-bak-door-nm]'), bakDoorBack: $('[data-orb-act="backup-view-close"]'), bakFoot: $('[data-bak-foot]'), bakFootSay: $('[data-bak-foot-say]'), bakFootGo: $('[data-bak-foot-go]'),
    bakAloneAsk: $('[data-bak-alone]'), bakAloneApp: $('[data-bak-alone-app]'),
    health: $('[data-room="solio-health"]'), heaSay: $('[data-hea-say]'), heaThen: $('[data-hea-then]'), heaRows: $('[data-hea-rows]'), heaWhen: $('[data-hea-when]'), heaScope: $('[data-hea-scope]'),
    workflows: $('[data-room="solio-workflows"]'), wfSay: $('[data-wf-say]'), wfThen: $('[data-wf-then]'), wfRows: $('[data-wf-rows]'), wfWhen: $('[data-wf-when]'), wfScope: $('[data-wf-scope]'), here: $('.here'),
    rsi: $('[data-room="solio-rsi"]'), rsiSay: $('[data-rsi-say]'), rsiThen: $('[data-rsi-then]'), rsiActs: $('[data-rsi-acts]'), rsiNote: $('[data-rsi-note]'), rsiRows: $('[data-rsi-rows]'), rsiWhen: $('[data-rsi-when]'), rsiScope: $('[data-rsi-scope]'),
    office: $('[data-room="solio-office"]'), offHead: $('[data-off-head]'), offSay: $('[data-off-say]'), offThen: $('[data-off-then]'), offHint: $('[data-off-hint]'), offSlot: $('[data-off-slot]'), offFloor: $('[data-off-floor]'), offRows: $('[data-off-rows]'), offFoot: $('[data-off-foot]'),
    ofc: $('[data-ofc]'), offNm: $('[data-off-nm]'), offChats: $('[data-off-chats]'), offAddBtn: $('[data-off-add-btn]'), offAdd: $('[data-off-add]'), offCap: $('[data-off-cap]'), offCenter: $('[data-off-center]'), offThread: $('[data-off-thread]'),
    offCompose: $('[data-off-compose]'), offOffSay: $('[data-off-offsay]'), offEmpty: $('[data-off-empty]'), offEmptySay: $('[data-off-empty-say]'), offEmptyAdd: $('[data-off-empty-add]'), offSide: $('[data-off-side]'), offSideBtn: $('[data-off-side-btn]'), offNew: $('[data-off-new]'),
    themeBtn: $('[data-theme-toggle]'),
    seg: $('[data-orb-seg]'), segJelly: $('[data-seg-jelly]'), segBtns: [...root.querySelectorAll('[data-orb-seg] [role="tab"]')], segDot: $('[data-seg-dot]'),
    asides: Object.fromEntries(ASIDE_NAMES.map(name => {
      const r = $(`[data-room="${name}"]`);
      return [name, { room: r, say: r.querySelector('[data-aside-say]'), text: r.querySelector('[data-aside-text]'), then: r.querySelector('[data-aside-then]'), rows: r.querySelector('[data-aside-rows]'), foot: r.querySelector('[data-aside-foot]'), act: r.querySelector('.read [data-room-act]'), go: r.querySelector('[data-aside-go]') }];
    })),
  };
  // 사무실 방의 줄도 방의 줄(data-key)과 같은 규칙으로 열고 접는다(다가가면 열림 · 누르면 고정 · Esc로 접힘). 그래서 같은 묶음 목록에 둔다
  const asideBoxes = [...Object.values(app.asides).map(a => a.rows), app.offRows, app.offCenter, app.offAdd];
  /* 솔리오의 읽기 프로그램 방(방문자 분석, 계정 건강). 짜임이 같다: 결론, 줄, 잰 때와 범위. key는 마지막으로 그린 글이다 */
  const readRooms = {
    visits: { room: app.visits, say: app.visSay, then: app.visThen, rows: app.visRows, when: app.visWhen, scope: app.visScope, key: '' },
    health: { room: app.health, say: app.heaSay, then: app.heaThen, rows: app.heaRows, when: app.heaWhen, scope: app.heaScope, key: '' },
    // 워크플로우 방의 글은 계기판 자리가 뜨기 전과 뜨지 못했을 때만 보인다. 계기판은 본체가 방 위에 띄운다(workflow-board-view.cjs)
    workflows: { room: app.workflows, say: app.wfSay, then: app.wfThen, rows: app.wfRows, when: app.wfWhen, scope: app.wfScope, key: '' },
    // 백업 방은 할 일 단추 줄(acts)이 더 있다. 단추는 정해진 동작과 낱말만 넘긴다(src/solio-backup.cjs가 다시 확인한다)
    backup: { room: app.backup, say: app.bakSay, then: app.bakThen, rows: app.bakRows, when: app.bakWhen, scope: app.bakScope, acts: app.bakActs, key: '' },
    // 시스템 건강(12-02)도 위 단추 줄(acts)이 있고, 누른 뒤의 한 줄(note)을 낭독기에 알린다. 줄 안쪽의 단추는 정해진 동작과 인자만 넘긴다(src/rsi-health.cjs가 다시 확인한다)
    rsi: { room: app.rsi, say: app.rsiSay, then: app.rsiThen, rows: app.rsiRows, when: app.rsiWhen, scope: app.rsiScope, acts: app.rsiActs, note: app.rsiNote, key: '' },
  };
  const readBoxes = Object.values(readRooms).map(r => r.rows);

  return {
    doc, win, $, billingView, revenueView, auditViews, runtimeBars, siteView, stageEl, syncRtHeight, rtSubsWatch, heading, layers, ask, sw, app,
    asideBoxes, readRooms, readBoxes,
  };
}
