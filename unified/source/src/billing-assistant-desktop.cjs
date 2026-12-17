'use strict';

const path = require('node:path');
const {setTimeout:delay} = require('node:timers/promises');
const {createLocalBilling} = require('./billing-assistant-local.cjs');
const {openBillingReader} = require('./billing-assistant-reader.cjs');

const kinds = {
  receipt:'결제 영수증', renewal:'정기 결제 갱신 예고', trial_end:'무료 체험 종료 안내',
  price_increase:'가격 인상 안내', payment_failed:'결제 실패', refund:'환불 확인', cancellation:'구독 해지 확인'
};
const cycles = {monthly:'월간', yearly:'연간', quarterly:'분기', once:'1회성'};

function confirmationText(e) {
  const kind = e.partialRefund ? '부분 환불 확인' : kinds[e.kind];
  const lines = [e.service + ' / ' + kind, '메일 날짜  ' + e.occurredOn, '표시된 발신 도메인  ' + e.senderDomain];
  if (e.amountMinor != null && e.currency) {
    const divisor = ['USD','EUR'].includes(e.currency) ? 100 : 1;
    const price = new Intl.NumberFormat('ko-KR', {style:'currency',currency:e.currency,currencyDisplay:'code'});
    lines.push('금액  ' + price.format(e.amountMinor / divisor));
  }
  if (e.cycle) lines.push('결제 주기  ' + cycles[e.cycle]);
  if (e.nextBillingDate) lines.push((e.kind === 'trial_end' ? '체험 종료일  ' : '다음 결제일  ') + e.nextBillingDate);
  if (e.cardLast4) lines.push('카드 끝자리  ' + e.cardLast4);
  lines.push('', '가져온 파일은 발신자 인증을 확인할 수 없습니다. 원래 메일과 대조한 뒤 내 원장에 추가하세요.');
  return lines.join('\n');
}

function createDesktopBilling({userData, getAuthState, getWindow, dialog, onStoreChange, backgroundReads = false}) {
  const local = createLocalBilling({
    root:path.join(userData,'BillingAssistant'),
    onStoreChange,
    openReader:backgroundReads ? openBillingReader : undefined,
    current:() => {
      const auth = getAuthState();
      return auth?.signedIn === true && auth.account
        ? {synk_user_id:auth.account.synk_user_id, sessionGeneration:auth.sessionGeneration} : null;
    },
    async pick() {
      const owner = getWindow();
      if (!owner || owner.isDestroyed()) return null;
      const choice = await dialog.showOpenDialog(owner, {
        title:'결제 메일 가져오기', properties:['openFile'],
        filters:[{name:'메일 파일', extensions:['eml']}]
      });
      return !choice.canceled && choice.filePaths.length === 1 ? choice.filePaths[0] : null;
    },
    async confirm(event) {
      const owner = getWindow();
      if (!owner || owner.isDestroyed()) return false;
      const choice = await dialog.showMessageBox(owner, {
        type:'question', title:'결제 비서', message:'이 내역을 내 원장에 추가할까요?',
        detail:confirmationText(event), buttons:['취소','내역 추가'], defaultId:0, cancelId:0, noLink:true
      });
      return choice.response === 1;
    }
  });

  return {
    ...local,
    async checkChanges(cursor) {
      const deadline = performance.now() + 5000;
      for (;;) {
        const result = await local.checkChanges(cursor);
        if (result.code !== 'BILLING_READ_BUSY') return result;
        if (performance.now() >= deadline) return {ok:false,code:'BILLING_UNAVAILABLE'};
        await delay(50);
      }
    }
  };
}

module.exports = {createDesktopBilling};
