(() => {
  'use strict';

  // @include chat/composer.js
  // @include chat/replies-and-rules.js
  // @include chat/order-actions.js

  function createShopBook(host) {
    // @include shop/book.js
    // @include shop/orders.js
    // @include shop/imports.js
    // @include shop/pricing.js
    // @include shop/day-and-backup.js
    // @include shop/replies-and-confirmation.js
    // @include shop/production.js
    // @include shop/reports-and-practice.js
    // @include shop/follow-up.js
    // @include shop/payments-and-costs.js
    // @include shop/daily-close.js
    // @include shop/book-events.js
    // @include shop/time-slots.js
    // @include shop/stock.js

    const priceDesk = createPriceDesk();
    const dayDesk = createDayDesk();
    const moneyDesk = createMoneyDesk();
    const closeDesk = createCloseDesk();
    const workDesk = createWorkDesk();
    const learnDesk = createLearnDesk();
    const growDesks = [createFollowDesk(),createIntakeDesk(),createWebDesk(),createVoiceDesk(),createSlotDesk(),createStockDesk(),createConfirmDesk()];
    // 자정을 넘기거나 창으로 돌아오면 기준 날짜와 시각을 확인하고, 작업 중이 아닐 때만 조용히 다시 읽는다.
    let autoAt = 0, autoDay = '', backTimer = 0;
    // 손으로 바꾼 칸은 같은 장부 기준에서 값이 남아 있는 동안 자동으로 다시 읽지 않는다.
    const typed = new Map();
    const onTyped = (e) => { const t = e.target; if (view && e.isTrusted && t && t.matches && t.matches('input:not([type="date"]):not([type="radio"]), textarea')) typed.set(t, view.revision); };
    on(root, 'input', onTyped); on(root, 'change', onTyped);
    const onBack = () => {
      if (document.visibilityState !== 'visible') return;
      clearTimeout(backTimer);
      backTimer = setTimeout(() => { backTimer = 0; tick(true); }, 450);
    };
    const clockTimer = setInterval(() => tick(false), 30000);
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    void linkId;
    renderAll();
    return { reset, invalidate, offer };
  }
/* 누락 보고
 - 확정 문구에 없는 표시는 확정 문구의 일부만 다시 썼습니다: 목록 '제작 번호 N', 수정 전후 항목명(픽업 날짜·픽업 시각·맛·크기·수량·준비 시간·레터링), 값 단위 'N개'·'N분'·'N초', 레터링 '있음/없음', 상태 '완료/미완료', 페이지 번호 숫자 버튼.
 - 수정 미리보기의 바뀐 항목 줄은 '변경 비교 항목 표시' 형식을 그대로 다시 썼습니다.
 - '검토 마친 값 제작표에 채우기' 버튼은 정리 화면(동료 담당)에 있고 offer()만 부르는 것으로 보고, 이 함수에는 넣지 않았습니다.
 - 기존 코드 연결은 완료된 이전 사양이 1건 이상 조회되어야 '같은 손님 확인'을 체크할 수 있습니다. 미완료 주문만 걸린 코드는 연결할 수 없습니다.
 - 수정 내용이 없을 때, 동기화 실패 뒤 다시 읽는 중일 때를 따로 알리는 확정 문구가 없어 저장 버튼을 끄는 것으로만 처리했습니다. */

  function mount() {
    if (R) return;
    const a = window.solioEstimate;
    if (!a || typeof a.action !== 'function' || a.demo === true || a.isDemo === true || a.mode === 'demo') return;
    const root = document.getElementById('estimate-root');
    if (!root) return;
    api = a;
    R = build();
    wire();
    place(root);
    observer = new MutationObserver(() => {
      if (!disposed && !R.root.isConnected) place(root);
    });
    observer.observe(root, { childList: true, subtree: true });
    window.addEventListener('pagehide', dispose, { once: true });
    updateCount();
    explain();
    sync();
    loadRules().catch(oops);
  }

  function start() {
    try {
      mount();
    } catch (e) {
      if (R && R.root) R.root.remove();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
