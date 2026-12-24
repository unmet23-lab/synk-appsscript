// 검정 구 화면의 상수, 자리 계산 함수와 바탕 마크업.
import { easeIO, easeIOQ, easeOut } from '../orb-stage.mjs';

/* window로 보낸 합성 이벤트처럼 Node가 아닌 대상은 contains에 넘기지 않는다(Electron 화면 검수) */
export const isNode = n => !!n && typeof n.nodeType === 'number';

export const PORTAL_STATE_EVENT = 'synk:portal-state';
export const QA_GUEST_EVENT = 'synk:qa-guest-entry';

export const EASE = { io: easeIO, ioq: easeIOQ, out: easeOut };
/* 오프닝 셔터 아래쪽에 내려오는 공간 이름(2026-12-15 J 아키텍처 셔터) */
export const SPACE_SIG_LABEL = Object.freeze({ solio: 'SOLIO', workspace: 'WORKSPACE', pulse: 'PULSE' });
export const NON_HOST_TAGS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'LINK', 'META', 'NOSCRIPT']);
export const FOCUSABLE = 'button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])';
/* 연결한 구독이 없을 때 「구독 연결하기」 아래에 서는 예시 계정판(11-24 짜임 쌍 맹검에서 지금 판 · 빈 계정판을 모두 이김, 유호님 「둘 다 옮겨」,
   docs/디자인/솔리오_방짜임_20261124). 연결한 뒤의 계정 명단(구독비서 설계 11절)과 같은 꼴이고 값은 예시라 낭독하지 않는다 */
const PEEK_ACCT = (nm, v, when) => `<div class="peek-acct${v ? '' : ' used'}"><span class="peek-nm">${nm}</span><span class="peek-bar"><i style="width:${v}%"></i></span><span class="peek-pc">${v ? v + '%' : ''}</span><span class="peek-when">${when}</span></div>`;
const PEEK_COL = (svc, sub, open, total, accts) => `<div class="peek-col"><div class="peek-col-h"><span><b>${svc}</b><small>${sub}</small></span><span class="peek-num"><strong>${open}<em>/${total}</em></strong>지금 쓸 수 있는 계정</span></div>${accts}</div>`;
const SUB_PEEK = `<section class="sub-peek rise" style="--i:3" data-sub-peek hidden aria-label="연결하면 보이는 모습"><p class="peek-h"><span class="peek-tag">예시</span>연결하면 계정마다 이렇게 보입니다</p><div class="peek-cols" aria-hidden="true">${
  PEEK_COL('Claude', '구독 3개, 합쳐서 54% 남음', 2, 3, PEEK_ACCT('업무 계정', 100, '월요일 12:00 초기화') + PEEK_ACCT('개인 계정', 62, '일요일 19:59 초기화') + PEEK_ACCT('팀 계정', 0, '다 씀, 오늘 21:00 열림'))
}${PEEK_COL('Codex', 'ChatGPT 구독 2개', 1, 2, PEEK_ACCT('업무 계정', 81, '토요일 09:00 초기화') + PEEK_ACCT('개인 계정', 0, '다 씀, 내일 07:30 열림'))}</div></section>`;
/* 솔리오 안의 프로그램 오브제(시안 .rail의 그림). 이름은 컨트롤러가 장면으로 넘긴다. 백업은 방이 생길 때 구독 다음 자리에 넣는다 */
const PROGRAM_ICON = Object.freeze({
  subs: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="6.6" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M10 10V3.4A6.6 6.6 0 0 1 16.6 10Z" fill="currentColor"/></svg>',
  visits: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="6.6" fill="none" stroke="currentColor" stroke-width="1.1"/><circle cx="14.7" cy="5.3" r="1.9" fill="currentColor"/></svg>',
  /* 원클릭: 누르는 화살표 하나(11-23 원클릭 시안의 오브제. 그 전은 둘레 안에서 되돌아오는 화살이었다) */
  backup: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6.2 3.6v11l3-2.8 2 4.4 2-.9-2-4.3h4.1Z" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>',
  /* 계정 건강: 맥박 한 줄(솔리오 계정건강 시안의 오브제) */
  health: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2.5 10.5h3.2l1.8-4.5 3 8 2-5.5 1.2 2h3.8" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  /* 사무실: 방 하나와 점 눈 둘(솔리오 사무실 시안의 오브제) */
  office: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3.4" y="5" width="13.2" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="1.1"/><circle cx="7.6" cy="10" r="1.2" fill="currentColor"/><circle cx="12.4" cy="10" r="1.2" fill="currentColor"/></svg>',
  /* 워크플로우: 앞 칸에서 다음 칸으로 꺾여 내려가는 흐름 한 줄(12-02) */
  workflows: '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.6" y="3.4" width="5.8" height="4.4" rx="1" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="11.6" y="12.2" width="5.8" height="4.4" rx="1" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M8.4 5.6h4.1a2 2 0 0 1 2 2v4.2M12.9 10.4l1.6 1.6 1.6-1.6" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  /* 시스템 건강: 계기판 눈금과 바늘 하나(12-02) */
  rsi: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="6.6" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M10 10l3.2-3.2" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><circle cx="10" cy="10" r="1.1" fill="currentColor"/></svg>',
});
/* 다가가서 잠깐 머물러야 열리고, 벗어나서 잠깐 지나야 닫힌다(시안 NEAR). pad는 오브제 줄에 다가갔다고 보는 거리(px) */
export const NEAR = Object.freeze({ row: 120, prog: 180, close: 400, pad: 64, open: 150, fast: 260, orb: 18, name: 10, zone: 44 });
/* 오브제 이름이 다 펼쳐지는 데 걸리는 시간. 이름 하나가 0.46초에 펼쳐지고 보이는 오브제마다 70ms씩 늦게 시작한다(CSS .obj-n의 --k는 보이는 차례다).
 * 이름이 펼쳐지는 동안에는 그 위에 머물러도 프로그램을 열지 않는다. 셋이면 620ms(시안 railSettle), 둘이면 550ms, 넷이면 690ms다
 * (사이트방문 설계 6절, 맡긴 세션 11-18, 계정건강 PC앱_구현설계 10절) */
export function railSettleMs(count) {
  return 460 + 70 * Math.max(0, count - 1) + 20;
}
/* 워크플로우 방 안 계기판 자리의 위아래(CSS px)를 화면 요소의 실제 자리에서 잰다(12-02, GPT 검수 GA5 · Claude 검수 CA3).
 * band는 솔리오 머리 줄(.here · .rail), bar는 머리 줄이나 창 아래에 서는 줄, height는 창 안의 높이(innerHeight)다.
 * 그런 줄이던 「다음 일」은 한 목록 판 2에서 걷어 화면은 지금 bar를 넘기지 않는다.
 * - top: 머리 줄 아래 12px(76~160). 머리 줄에 선 「다음 일」 줄도 머리 줄로 친다. 머리 줄을 잴 수 없으면 null이다
 * - bottom: 창 아래로 내려간 「다음 일」 줄(좁은 창, 760px 이하 · 150% 확대한 960px 창)의 위에서 12px 띄운 창 아래까지의 높이(0~160). 계기판 자리가 그만큼 짧아져 단추를 덮지 않는다
 * 방이 보이지 않으면 null이다 */
export function workflowBoardBounds({ room = null, band = [], bar = null, height = 0 } = {}) {
  if (!room || room.hidden) return null;
  const rectOf = el => {
    if (!el || el.hidden) return null;
    let r = null;
    try { r = el.getBoundingClientRect?.(); } catch { r = null; }
    return r && r.height > 0 && Number.isFinite(r.top) && Number.isFinite(r.bottom) ? r : null;
  };
  const under = y => Math.max(76, Math.min(160, Math.ceil(y + 12)));
  let head = 0;
  for (const el of band) { const r = rectOf(el); if (r) head = Math.max(head, r.bottom); }
  if (!(head > 0)) return null;
  let top = under(head);
  // 계기판 자리의 위끝보다 위에서 시작하는 「다음 일」 줄은 머리 줄에 선 것이다. 그 줄 아래로 자리를 내린다
  const b = rectOf(bar);
  if (b && b.top < top) top = under(Math.max(head, b.bottom));
  const low = !!b && b.top >= top && Number.isFinite(height) && height > b.top;
  return { top, bottom: low ? Math.max(0, Math.min(160, Math.ceil(height - b.top + 12))) : 0 };
}
export const BOARD_TOP_MAX = 160;
/* 협업 지도의 두 탭이 서 있으면 계기판의 위끝을 그 탭 줄의 실제 아래끝(tabsBottom, 없으면 0)까지 내린다. 본체가 받는 160px을 넘지 않는다 */
export function workflowBoardTopUnder(top, tabsBottom = 0) {
  if (!Number.isFinite(top)) return null;
  return Math.min(BOARD_TOP_MAX, Math.max(top, Number.isFinite(tabsBottom) ? Math.ceil(tabsBottom) : 0));
}
const CHEVRON = '<svg viewBox="0 0 8 5" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" d="M1 1l3 3 3-3"/></svg>';

/* 펼침이나 구독 방에서 여는 방(2단계 둘째 조각 설계 1.3절, 시안 data-room="manage" · "account" · "settings"). 맨 위 「돌아가기」, 결론 문장, 줄 묶음, 맨 아래 줄과 글 단추 하나다 */
export const ASIDE_NAMES = Object.freeze(['manage', 'account', 'settings', 'pc']);
const ASIDE_LABEL = Object.freeze({ manage: '연결한 계정', account: '내 계정', settings: '설정', pc: '내 PC 진단' });
function asideMarkup(name) {
  return `<div class="room room-top room-aside" data-room="${name}" hidden>
      <div class="aside-top"><button class="quiet up" type="button" data-orb-act="aside-back">돌아가기</button><button class="aside-go" type="button" data-room-act="" data-aside-go hidden></button></div>
      <p class="say" tabindex="-1" data-aside-say><span data-aside-text></span><span class="then" data-aside-then></span></p>
      <div class="rows vis" role="group" aria-label="${ASIDE_LABEL[name]}" data-aside-rows></div>
      <p class="read"><span role="status" aria-live="polite" data-aside-foot></span><button class="reread" type="button" data-room-act="" hidden></button></p>${name === 'pc' ? '<div class="ftour-host" data-pc-tour hidden></div><section data-pc-audit="pc" hidden></section>' : ''}
    </div>`;
}

export function markup() {
  return `<div class="orb-stage" data-portal-stage data-ui="none" data-mode="portal">
  <canvas class="orb-canvas" aria-hidden="true"></canvas>
  <canvas class="orb-sig" aria-hidden="true"></canvas>
  <button class="orb-wake" type="button" data-orb-act="wake" aria-label="시작하기"></button>
  <h1 class="sr" data-orb-heading tabindex="-1"></h1>
  <section class="orb-layer" data-layer="ask" aria-label="로그인 방법">
    <p class="lobby-word" aria-hidden="true">Solio</p>
    <div class="ask-in">
      <div class="lanyard" aria-hidden="true"><i></i><i></i></div>
      <div class="badge rise" style="--i:1">
        <span class="clip" aria-hidden="true"></span>
        <div class="badge-h"><img class="badge-logo" src="/assets/launcher/synk.svg" alt="SYNK" width="88" height="22"><span class="badge-k">SOLIO</span></div>
        <div class="badge-id"><span class="badge-face" aria-hidden="true"></span><p class="badge-nm">아직 출근 전입니다<span>로그인하면 솔리오 사무실로 들어갑니다.</span></p></div>
        <p class="ask-unconf" data-ask-unconf hidden></p>
        <div class="ask-ways"><button class="way way-main" type="button" data-orb-act="signin" data-portal-action="signin">로그인</button></div>
        <p class="ask-feedback" role="alert" data-portal-auth-feedback hidden></p>
        <p class="ask-note" role="status" aria-live="polite" data-ask-note></p>
        <div class="status" data-ask-status-box>
          <p role="status" aria-live="polite" data-ask-status></p>
          <p id="portal-invite-error" role="alert" data-portal-invite-error></p>
          <div class="status-acts" data-ask-actions></div>
        </div>
        <p class="badge-f" aria-hidden="true"><span>SYNK</span><span>STAFF</span></p>
      </div>
      <div class="lobby-more rise" style="--i:2">
        <button class="quiet signup" type="button" data-orb-act="signup" data-portal-action="signup">처음이라면 가입하기</button>
        <p class="bak-alone" data-bak-alone hidden><span>업무 백업은 로그인하지 않아도 따로 열 수 있습니다.</span><button class="quiet" type="button" data-orb-act="backup-alone">백업 창 따로 열기</button></p>
        <form class="invite" data-portal-pane="invite" autocomplete="off" novalidate>
          <label for="portal-invite-input">초대받으셨다면</label>
          <input id="portal-invite-input" name="code" type="text" placeholder="여기에 코드를 붙여 넣으세요" spellcheck="false" autocapitalize="off" autocorrect="off" maxlength="200">
        </form>
      </div>
    </div>
  </section>
  <section class="orb-layer" data-layer="switch" aria-label="공간 고르기">
    <div class="sw-top"><p class="sw-lead" data-sw-lead></p><p class="sw-error" role="alert" data-sw-error></p></div>
    <div class="sw-names" data-sw-names></div>
    <p class="sw-foot rise" style="--i:4" data-sw-foot></p>
    <button class="back rise" style="--i:3" type="button" data-orb-act="close-switch">돌아가기<kbd>Esc</kbd></button>
  </section>
  <section class="orb-layer" data-layer="app" aria-label="솔리오">
    <div class="here">
      <button class="here-orb" type="button" data-orb-act="open-switch" aria-expanded="false" aria-label="다른 공간으로 가기"></button>
      <button class="here-name" type="button" data-orb-act="open-switch" aria-expanded="false" aria-label="다른 공간으로 가기"><span data-here-text data-name="SOLIO">SOLIO</span>${CHEVRON}</button>
      <div class="seg" role="tablist" aria-label="보기" data-orb-seg hidden><span class="jelly" aria-hidden="true" data-seg-jelly></span><button type="button" role="tab" aria-selected="true" data-orb-act="seg" data-orb-arg="oneclick">점검실</button><button type="button" role="tab" aria-selected="false" tabindex="-1" data-orb-act="seg" data-orb-arg="office">AI 직원<i class="seg-dot" aria-hidden="true" data-seg-dot hidden></i></button><button type="button" role="tab" aria-selected="false" tabindex="-1" data-orb-act="seg" data-orb-arg="design">디자인실</button><button type="button" role="tab" aria-selected="false" tabindex="-1" data-orb-act="seg" data-orb-arg="custom">커스텀</button></div>
      <!-- 솔리오의 자리 셋: 오늘, 내 가게, 더 보기(한 목록 설계 4-1). 단추는 장면의 places가 짓는다 -->
      <nav class="places" aria-label="솔리오의 자리" data-places-nav hidden></nav>
      <nav class="rail" aria-label="이 공간의 프로그램" data-orb-rail hidden>
        <button class="obj" type="button" data-orb-prog="subs" aria-current="false" style="--k:0">${PROGRAM_ICON.subs}<span class="obj-n"></span></button>
        <button class="obj" type="button" data-orb-prog="backup" aria-current="false" style="--k:1">${PROGRAM_ICON.backup}<span class="obj-n"></span></button>
        <button class="obj" type="button" data-orb-prog="visits" aria-current="false" style="--k:2">${PROGRAM_ICON.visits}<span class="obj-n"></span></button>
        <button class="obj" type="button" data-orb-prog="health" aria-current="false" style="--k:3">${PROGRAM_ICON.health}<span class="obj-n"></span></button>
        <button class="obj" type="button" data-orb-prog="office" aria-current="false" style="--k:4">${PROGRAM_ICON.office}<span class="obj-n"></span></button>
        <button class="obj" type="button" data-orb-prog="workflows" aria-current="false" style="--k:5">${PROGRAM_ICON.workflows}<span class="obj-n"></span></button>
        <button class="obj" type="button" data-orb-prog="rsi" aria-current="false" style="--k:6">${PROGRAM_ICON.rsi}<span class="obj-n"></span></button>
      </nav>
      <button class="quiet legacy-back" type="button" data-orb-act="legacy-back">돌아가기</button>
      <button class="quiet band-close" type="button" data-orb-act="band-close" hidden>PULSE 닫기</button>
    </div>
    <i class="place-line" aria-hidden="true"></i>
    <nav class="office-subnav" aria-label="내 가게의 방" data-office-subnav hidden></nav>
    <nav class="status-cells" aria-label="현황" data-status-cells hidden></nav>
    <section data-runtime-bar="subs" hidden></section>
    <!-- 머리 오른쪽 단추는 보이는 차례(찾기, 커뮤니티, 알림, 설정)대로 적어 Tab 초점이 앞뒤로 뛰지 않게 한다. 자리는 CSS가 정한다(GPT 2차 검수 GA8) -->
    <button class="palette-btn" type="button" data-orb-act="palette-open" data-palette-btn aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" aria-label="찾기" title="찾기 (Ctrl+K)" hidden><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5"/><path d="M11 11l3.5 3.5"/></svg><span>찾기</span><kbd>Ctrl K</kbd></button>
    <button class="community-btn" type="button" data-orb-act="community" data-orb-arg="toggle" data-community-btn aria-expanded="false" aria-controls="orb-community" hidden>커뮤니티</button>
    <button class="inbox-btn" type="button" data-orb-act="inbox" data-orb-arg="toggle" data-inbox-btn aria-expanded="false" aria-controls="orb-inbox" aria-label="알림" hidden><span>알림</span><b data-inbox-n hidden></b></button>
    <button class="settings-btn" type="button" data-orb-act="settings-toggle" data-settings-btn aria-expanded="false" aria-label="설정" title="설정" hidden><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="2.6"/><path d="M10 2.4v2.1M10 15.5v2.1M17.6 10h-2.1M4.5 10H2.4M15.37 4.63l-1.49 1.49M6.12 13.88l-1.49 1.49M15.37 15.37l-1.49-1.49M6.12 6.12 4.63 4.63"/><circle cx="10" cy="10" r="5.4"/></svg><span>설정</span></button>
    <button class="theme-btn" type="button" data-orb-act="toggle-theme" data-theme-toggle aria-label="다크 테마로 바꾸기" title="다크 테마로 바꾸기" hidden><svg class="i when-light" aria-hidden="true"><use href="#i-moon"/></svg><svg class="i when-dark" aria-hidden="true"><use href="#i-sun"/></svg></button>
    <p class="bak-alone bak-alone-app" data-bak-alone-app hidden><span>이 계정에서는 업무 백업 방을 열 수 없습니다.</span><button class="quiet" type="button" data-orb-act="backup-alone">백업 창 따로 열기</button></p>
    <div class="fan" role="group" aria-label="갈 수 있는 공간과 계정" data-orb-fan><p class="fan-error" role="alert" data-fan-error></p><p class="fan-lead" role="status" data-fan-lead></p></div>
    <div class="room room-top" data-room="solio">
      <p class="sr" role="status" aria-live="polite" data-solio-status></p>
      <section class="board rise" style="--i:1" aria-label="남은 사용량" data-board hidden><div class="b-cols" data-board-cols></div></section>
      <p class="rep-h rise" style="--i:2" data-rep-h hidden>솔리오 보고</p>
      <p class="say rise" style="--i:1"><em class="rep-tag" data-say-tag hidden></em><span data-say></span><span class="then" data-then></span></p>
      <p class="sub-start rise" style="--i:2" data-sub-start hidden><button class="sub-go" type="button" data-orb-act="connect">구독 연결하기</button><span>Claude와 Codex 계정을 연결할 수 있습니다.</span></p>
      ${SUB_PEEK}
      <div class="brief rise" style="--i:2" data-brief hidden>
        <ol class="report" aria-label="솔리오 보고" data-report hidden></ol>
        <p class="rep-more" data-rep-more hidden></p>
        <p class="rep-cost" data-rep-cost hidden></p>
        <ol class="soon" aria-label="다가오는 일" data-soon></ol>
        <p class="soon-more" data-soon-more hidden></p>
        <div class="diag" data-diag hidden>
          <p class="diag-h"><span>오늘 진단</span><small data-diag-when></small></p>
          <p class="diag-line"><b data-diag-name></b><em data-diag-word></em><span data-diag-say></span></p>
          <p class="diag-cost" data-diag-cost></p>
        </div>
        <button class="details" type="button" aria-expanded="false" aria-controls="orb-details-top orb-sub-rows" data-details>상세내역</button>
      </div>
      <div class="details-top" id="orb-details-top" data-details-top hidden></div>
      <div class="rows rise" id="orb-sub-rows" style="--i:3" role="group" aria-label="구독별 남은 양" data-rows></div>
      <p class="read rise" style="--i:5;flex-wrap:wrap"><span data-read style="flex-basis:auto"></span><button class="reread" type="button" data-orb-act="subs-manage" hidden>계정 관리</button><button class="reread" type="button" data-orb-act="reread">다시 읽기</button><button class="reread" type="button" data-orb-act="connect" hidden>구독 연결하기</button><button class="reread" type="button" data-orb-act="recheck-auth" hidden>다시 확인</button></p>
      <section data-billing-assistant hidden></section>
    </div>
    <div class="room room-top" data-room="solio-visits" hidden>
      <section data-site-probe hidden></section>
      <p class="say rise" style="--i:1"><span data-vis-say></span><span class="then" data-vis-then></span></p>
      <div class="rows vis rise" style="--i:3" role="group" aria-label="synk.im 방문자 분석" data-vis-rows></div>
      <p class="read rise" style="--i:5"><span data-vis-when></span><span data-vis-scope></span></p>
    </div>
    <div class="room room-top" data-room="solio-backup" hidden>
      <p class="bak-door-path" data-bak-door hidden><button class="bak-door-back" type="button" data-orb-act="backup-view-close">← 원클릭</button><span class="bak-door-sep" aria-hidden="true">›</span><span class="bak-door-nm" data-bak-door-nm></span></p>
      <p class="say rise" style="--i:1"><span data-bak-say></span><span class="then" data-bak-then></span></p>
      <p class="read acts rise" style="--i:2" role="group" aria-label="원클릭 할 일" data-bak-acts></p>
      <div class="one-board rise" style="--i:3" data-bak-board hidden>
        <section class="one-drive" aria-label="남은 공간" data-bak-drive></section>
        <section class="one-flow" aria-label="원클릭이 하는 일" data-bak-flow>
          <span class="one-helper" aria-hidden="true" data-bak-helper hidden><i></i><i></i></span>
          <button class="one-sum" type="button" aria-expanded="false" data-bak-sum hidden></button>
          <ol class="one-steps" data-bak-steps></ol>
          <div class="one-after" data-bak-groups></div>
        </section>
      </div>
      <div class="rows vis rise" style="--i:3" role="group" aria-label="업무 백업 상태" data-bak-rows></div>
      <p class="read rise" style="--i:5"><span data-bak-when></span><span data-bak-scope></span></p>
      <p class="read bak-foot rise" style="--i:6" data-bak-foot hidden><span data-bak-foot-say></span><button class="reread" type="button" data-orb-act="open-settings-update" data-bak-foot-go hidden>업데이트 보기</button></p>
      <section data-pc-audit="backup" hidden></section>
    </div>
    <div class="room room-top" data-room="solio-health" hidden>
      <p class="say rise" style="--i:1"><span data-hea-say></span><span class="then" data-hea-then></span></p>
      <div class="rows vis hea rise" style="--i:3" role="group" aria-label="SNS 계정 건강" data-hea-rows></div>
      <p class="read rise" style="--i:5"><span data-hea-when></span><span data-hea-scope></span></p>
    </div>
    <div class="room room-top" data-room="solio-workflows" hidden>
      <section data-runtime-bar="workflows" hidden></section>
      <section data-solio-workflow-map hidden></section>
      <p class="say rise" style="--i:1"><span data-wf-say></span><span class="then" data-wf-then></span></p>
      <div class="rows vis rise" style="--i:3" role="group" aria-label="워크플로우" data-wf-rows hidden></div>
      <p class="read rise" style="--i:5"><span data-wf-when></span><span data-wf-scope></span></p>
    </div>
    <div class="room room-top" data-room="solio-rsi" hidden>
      <p class="say rise" style="--i:1"><span data-rsi-say></span><span class="then" data-rsi-then></span></p>
      <p class="read acts rise" style="--i:2" role="group" aria-label="시스템 건강 할 일" data-rsi-acts hidden></p>
      <p class="read rsi-note" role="status" aria-live="polite" data-rsi-note></p>
      <div class="rows vis hea rsi rise" style="--i:3" role="group" aria-label="시스템 건강" data-rsi-rows></div>
      <p class="read rise" style="--i:5"><span data-rsi-when></span><span data-rsi-scope></span></p>
    </div>
    <div class="room room-top room-office" data-room="solio-office" hidden>
      <div class="ofc rise" style="--i:1" data-ofc>
        <aside class="ofc-list ofc-scroll" aria-label="AI 직원의 대화 상대">
          <div class="ofc-list-h"><h2 class="ofc-h">AI 직원</h2><button class="ofc-plus" type="button" data-off-add-btn aria-expanded="false" aria-label="부서 더하기"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1.5v11M1.5 7h11" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="round"/></svg></button></div>
          <div class="rows off ofc-addrows" role="group" aria-label="부서 더하기" data-off-add hidden></div>
          <nav class="ofc-chats" aria-label="대화 상대" data-off-chats></nav>
          <p class="ofc-foot" data-off-foot></p>
          <button class="ofc-cap" type="button" data-off-cap hidden></button>
        </aside>
        <div class="ofc-room">
          <div class="ofc-center">
            <div class="ofc-head">
              <button class="ofc-back" type="button" data-off-back aria-label="대화 상대 목록으로"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 2.5 4.5 8l5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
              <p class="say" tabindex="-1" data-off-head><span class="ofc-nm" data-off-nm></span><span data-off-say></span><span class="then" data-off-then></span></p>
              <button class="quiet ofc-side-btn" type="button" data-off-side-btn aria-expanded="false" aria-controls="ofc-side">이 부서</button>
            </div>
            <p class="more-note off-hint" data-off-hint hidden></p>
            <div class="off-slot" role="img" aria-label="부서마다 AI 직원이 앉아 있는 그림. 같은 내용이 왼쪽 목록과 오른쪽 칸에 글로 있습니다." data-off-slot hidden><canvas aria-hidden="true" data-off-floor></canvas><p class="off-bubble" aria-hidden="true" data-off-bubble hidden><b></b><span></span></p><p class="off-bubble off-handoff" aria-hidden="true" data-off-handoff hidden><b></b><span></span></p></div>
            <div class="ofc-thread ofc-scroll" data-off-thread>
              <div class="rows off ofc-now" role="group" aria-label="지금 선 직원" data-off-center hidden></div>
              <div data-off-tasks></div>
              <div class="ofc-empty" data-off-empty hidden><p data-off-empty-say></p><button class="ofc-pill" type="button" data-off-empty-add>부서 더하기</button></div>
            </div>
            <button class="ofc-new" type="button" data-off-new hidden>새 답 보기</button>
            <div class="ofc-compose" data-off-compose></div>
            <p class="ofc-offsay" data-off-offsay hidden></p>
          </div>
          <aside class="ofc-side ofc-scroll" id="ofc-side" aria-label="이 부서" tabindex="-1" data-off-side><button class="quiet ofc-side-close" type="button" data-off-side-close>닫기</button><div class="rows off" role="group" aria-label="이 부서" data-off-rows></div></aside>
        </div>
      </div>
      <div class="biz-host" data-off-feature hidden></div>
      <div class="biz-host oss-host" data-off-oss hidden></div>
      <div class="biz-host oss-host fx-host" data-off-cmp hidden></div>
      <div class="biz-host oss-host fx-host" data-off-mkt hidden></div>
      <div class="biz-host oss-host fx-host" data-off-hcl hidden></div>
      <div class="biz-host oss-host fx-host" data-off-contests hidden></div>
      <div class="biz-host oss-host fx-host" data-off-reply hidden></div>
      <div class="biz-host oss-host fx-host" data-off-branding hidden></div>
      <div class="biz-host oss-host fx-host" data-off-homepage hidden></div>
      <div class="biz-host oss-host fx-host" data-off-rules hidden></div>
      <div class="biz-host oss-host fx-host ftour-host" data-off-tour hidden></div>
    </div>
    <section class="room room-bizplan" data-room="solio-bizplan" aria-label="AI 심사" hidden><div data-bizplan-host></div></section>
    <section class="room room-oneclick room-today" data-room="solio-oneclick" aria-label="오늘" hidden></section>
    <section class="room room-custom" data-room="solio-custom" aria-label="커스텀 목록" hidden></section>
    <section class="room room-design" data-room="solio-design" aria-label="내 가게" hidden></section>
    <section class="room room-shop" data-room="solio-shop" aria-labelledby="orb-shop-h" hidden></section>
    <section class="room room-ledger" data-room="solio-ledger" aria-labelledby="orb-ledger-h" hidden></section>
    <section class="room room-work" data-room="solio-work" aria-labelledby="orb-work-h" hidden><h1 class="sr" id="orb-work-h" tabindex="-1">가게 업무</h1></section>
    <section class="room room-more" data-room="solio-more" aria-labelledby="orb-more-h" hidden><h1 class="sr" id="orb-more-h" tabindex="-1">사무실</h1><div class="of-host" data-office-host></div><ul class="mo-list" data-more-list></ul></section>
    <div class="todo-wrap" data-todo-wrap>
      <div class="todo-col">
        <section class="fr" data-firstrun aria-labelledby="orb-fr-say" hidden></section>
      </div>
    </div>
    <section class="room-inbox" id="orb-inbox" data-room="solio-inbox" aria-labelledby="orb-inbox-say" hidden></section>
    <section class="room-community oss-host fx-host" id="orb-community" data-room="solio-community" aria-label="솔리오 커뮤니티" hidden></section>
    <div class="cmdk" data-command-palette hidden></div>
    <div data-revenue-home></div>
    ${ASIDE_NAMES.map(asideMarkup).join('')}
    <div class="room" data-room="space">
      <p class="say rise" style="--i:1"><span data-space-say></span><span class="then" data-space-then></span></p>
      <p class="read rise" style="--i:3"><span data-space-error role="alert"></span><button class="reread" type="button" data-orb-act="reopen-space">다시 열기</button></p>
      <div class="share" role="group" aria-labelledby="orb-share-title" data-share hidden>
        <p class="share-title" id="orb-share-title">공유할 화면을 고르세요</p>
        <p class="share-h" data-share-screens-h>화면</p>
        <div class="share-grid" data-share-screens></div>
        <p class="share-h" data-share-windows-h>창</p>
        <div class="share-grid" data-share-windows></div>
        <button class="quiet share-cancel" type="button" data-orb-act="share-cancel">취소</button>
      </div>
    </div>
  </section>
</div>`;
}

export function isVisible(el) {
  if (!el || el.hidden || el.disabled) return false;
  if (typeof el.getClientRects === 'function' && el.getClientRects().length === 0) return false;
  const win = el.ownerDocument?.defaultView;
  const style = win?.getComputedStyle?.(el);
  return !(style && (style.visibility === 'hidden' || style.display === 'none'));
}
