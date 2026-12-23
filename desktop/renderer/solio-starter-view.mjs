import { createOpportunity } from './solio-opportunity-view.mjs';
import { createCare } from './solio-care-view.mjs';
import { createOutcome } from './solio-outcome-view.mjs';
import { createSetupImport, createEraseDesk } from './solio-practice-view.mjs';

const SURVEY_DAYS = [0, 7, 30, -1];

function parseSurveyDay(raw) {
  return typeof raw === 'number' && Number.isInteger(raw) && (raw === 0 || raw === 7 || raw === 30 || raw === -1) ? raw : null;
}

function parseSurveyAnswered(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  raw.forEach((item) => {
    const day = parseSurveyDay(item);
    if (day !== null) seen.add(day);
  });
  return SURVEY_DAYS.filter((day) => seen.has(day));
}

const COPY = {
  product: '솔리오 AI 업무 환경 세팅은 한 번 490,000원이며 월 결제가 없습니다. 로그인한 사업 정보 화면에서 바로 신청할 수 있습니다.',
  scope: '업종과 상품에 맞춘 5가지 사업 정보 초기 설정, 최근 공고 일부 확인과 손익 계산, 신청 초안과 기기 내 저장, 공고 검토용 맞춤 업무 지침과 준비 목록을 제공합니다. 다시 쓸 수 있는 업무 자료 복사와 첫날, 7일, 30일 방문 시 셀프 점검도 포함됩니다.',
  preserve: '지금 쓰는 무료 정보와 공고 대조, 독자 혜택은 그대로이고 입력한 정보도 덮어쓰지 않습니다.',
  account: '기기별 정보는 이 PC에만 두고 결제는 로그인한 계정에 연결됩니다.',
  excluded: '자동 접수, 심사 결과 보장, 외부 AI 사용료, 별도 연동 작업, 지속 대행은 제공하지 않습니다.',
  sales_closed: '담당자와 Windows PC 1대에서 주문 업무 하나를 맞춥니다. 유료 맞춤 설정은 1회 49만 원이며, 지금은 결제 없이 상담만 받습니다.',
  consult_opened: '인터넷 브라우저에 솔리오 홈페이지 상담 칸이 열렸으며, 아직 아무것도 전송되지 않았으니 열린 화면에서 내용을 직접 적어 신청해 주세요.',
  consult_failed: '인터넷 브라우저가 열리지 않았으니 잠시 뒤 다시 눌러 주세요.',
  test_only: '테스트 전용 화면입니다. 실제 결제는 이루어지지 않습니다.',
  consent: '결제 전 제공 범위와 이용, 취소, 환불 안내를 모두 확인했으며 이에 동의합니다.',
  delayed: '결제 연결이 지연되고 있습니다. 잠시 후 다시 확인해 주세요.',
  declined: '결제가 거절되었습니다. 결제 수단을 확인한 뒤 다시 시도해 주세요.',
  checked: '결제 상태 점검이 완료되었습니다. 화면 안내에 따라 진행해 주세요.',
  canceled_fact: '이미 취소된 결제입니다.',
  completed: '솔리오 AI 업무 환경 세팅 구입이 완료되었습니다. 사업 정보 화면에서 세팅 자료를 확인해 주세요.',
  requery: '결제 결과가 바로 보이지 않으면 재조회를 눌러 최신 상태를 확인해 주세요.',
  aftercare: '업무 지침과 준비 목록은 앱에서 텍스트로 복사해 다시 쓸 수 있습니다. 적용 후 첫날, 7일, 30일 셀프 점검으로 사후 관리를 이어가 주세요.',
  below: '무료 공고 대조와 사업 정보 편집은 바로 아래에서 그대로 씁니다.',
  practice_guide: '사기 전에 웹 계산기에서 업종 예시로 먼저 해 보세요. 넣은 값은 저장되지 않습니다.',
  flow_preview: '구매 뒤에는 내 조건과 원가를 넣고 첫 업무 한 건을 저장해 다음 날 이어 씁니다. 다시 설정해도 저장한 업무는 남습니다.',
  setup_intro: '결제 확인이 끝났습니다. 내 사업 조건과 원가를 먼저 설정해 주세요. 기존 사업 정보 편집기에서 언제든 고칠 수 있습니다.',
  reuse_flow: '첫 업무 한 건을 저장해 보세요. 다음 날 앱을 열면 저장한 업무를 그대로 이어 쓸 수 있습니다. 사업 정보를 다시 설정해도 이미 저장한 업무 목록은 그대로 남습니다.',
  refund_ask: '환불 신청을 접수할까요. 접수는 취소 처리, 결제사 확인, 카드 반영 단계와 구분되며 즉시 입금이 보장되지 않습니다. 자동 취소 지원이 열린 상태의 허용 거래는 전액 취소를 자동 요청하며 자동 취소가 닫혀 있거나 확인이 필요한 건은 검토 후 처리합니다. 진행 상태는 이 화면에서 확인할 수 있습니다.',
  refund_consent: '환불 신청이 접수되어도 취소 처리, 결제사 확인, 카드 반영을 거치므로 즉시 입금이 보장되지 않으며 허용되는 전액 취소 자동 요청 외에는 확인 후 처리된다는 안내에 동의합니다.',
  hold_detail: '전액 취소 자동 요청 대상이 아닌 부분취소나 확인이 필요한 내역이 있어 처리를 보류했습니다. 결제 기록 확인 후 처리 상태를 반영하므로 재조회로 확인해 주세요.',
  reorder_guide: '이미 취소된 결제입니다. 전액 취소가 확실히 확인된 건만 다시 주문할 수 있습니다. 이전 결제창은 쓸 수 없으며 새 약관과 안내에 따로 동의해야 새 주문을 엽니다.',
  reorder_consent: '이전 주문과 별도로 최신 제공 범위와 이용, 취소, 환불 안내를 모두 확인했으며 새 주문 결제에 동의합니다.',
  reorder_blocked: '부분취소이거나 전액 취소가 확인되지 않은 내역, 판매 중지 상태에서는 재결제를 진행할 수 없습니다. 최신 상태 확인이 필요하면 재조회를 눌러 주세요.',
};

const CSS = `#solio-starter{--st-bg:transparent;--st-sub:rgba(255,255,255,.04);--st-bd:rgba(255,255,255,.16);--st-fg:#ffffff;--st-mu:#a8a8a8;--st-ac:#ffffff;--st-er:#ff8a80;--st-ok:#3fb950;--st-on:#0b0b0b;--st-hair:rgba(255,255,255,.09);--st-ring:rgba(255,255,255,.32);--st-hover:rgba(255,255,255,.035);--st-dot-warn:#d29922;--st-dot-bad:#ff5d4f;box-sizing:border-box;width:100%;margin:0 0 12px;border:1px solid var(--st-bd);border-radius:0;background:var(--st-bg);color:var(--st-fg);font-size:13px;line-height:1.55}
@media (prefers-color-scheme:dark){#solio-starter{--st-bg:transparent;--st-sub:rgba(255,255,255,.04);--st-bd:rgba(255,255,255,.16);--st-fg:#ffffff;--st-mu:#a8a8a8;--st-ac:#ffffff;--st-er:#ff8a80;--st-ok:#3fb950;--st-on:#0b0b0b;--st-hair:rgba(255,255,255,.09);--st-ring:rgba(255,255,255,.32);--st-hover:rgba(255,255,255,.035);--st-dot-warn:#d29922;--st-dot-bad:#ff5d4f}}
:is([data-theme="dark"],[data-color-mode="dark"],.dark,.theme-dark) #solio-starter{--st-bg:transparent;--st-sub:rgba(255,255,255,.04);--st-bd:rgba(255,255,255,.16);--st-fg:#ffffff;--st-mu:#a8a8a8;--st-ac:#ffffff;--st-er:#ff8a80;--st-ok:#3fb950;--st-on:#0b0b0b;--st-hair:rgba(255,255,255,.09);--st-ring:rgba(255,255,255,.32);--st-hover:rgba(255,255,255,.035);--st-dot-warn:#d29922;--st-dot-bad:#ff5d4f}
:is([data-theme="light"],[data-color-mode="light"],.light,.theme-light) #solio-starter{--st-bg:transparent;--st-sub:rgba(10,10,10,.035);--st-bd:rgba(10,10,10,.14);--st-fg:#0a0a0a;--st-mu:#6b6b6b;--st-ac:#0a0a0a;--st-er:#b53426;--st-ok:#1a7f37;--st-on:#ffffff;--st-hair:rgba(10,10,10,.08);--st-ring:rgba(10,10,10,.3);--st-hover:rgba(10,10,10,.035);--st-dot-warn:#bf8700;--st-dot-bad:#b53426}
#solio-starter *,#solio-starter *::before,#solio-starter *::after{box-sizing:border-box}
#solio-starter [hidden]{display:none!important}
#solio-starter>summary{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;cursor:pointer;user-select:none;font-weight:600;list-style:none}
#solio-starter>summary::-webkit-details-marker{display:none}
#solio-starter[open]>summary{border-bottom:1px solid var(--st-bd);background:var(--st-sub)}
#solio-starter .sst-badge{padding:2px 8px;border:1px solid var(--st-bd);font-size:12px;font-weight:500;color:var(--st-mu);background:var(--st-bg)}
#solio-starter .sst-body{display:flex;flex-direction:column;gap:10px;padding:12px}
#solio-starter .sst-box{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--st-bd);background:var(--st-sub)}
#solio-starter .sst-test{padding:8px 10px;border:1px solid var(--st-ac);font-weight:600}
#solio-starter .sst-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;width:100%}
#solio-starter .sst-field{display:flex;flex-direction:column;gap:4px;min-width:0}
#solio-starter .sst-guide{width:100%;min-height:132px;resize:vertical;font-family:inherit}
#solio-starter .sst-act{display:flex;flex-direction:column;gap:4px}
#solio-starter .sst-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
#solio-starter .sst-check{display:flex;align-items:flex-start;gap:8px;cursor:pointer}
#solio-starter .sst-fb{margin:0;font-size:12px;color:var(--st-mu)}
#solio-starter .sst-fb[data-tone="err"]{color:var(--st-er)}
#solio-starter .sst-fb[data-tone="ok"]{color:var(--st-ok)}
#solio-starter :is(.sst-body,.sst-box,.sst-act,.sst-row,.sdz-note){min-width:0;max-width:100%;word-break:keep-all;overflow-wrap:anywhere}
#solio-starter .sdz-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px;width:100%;min-width:0}
#solio-starter .sdz-btn{max-width:100%;white-space:normal;word-break:keep-all;overflow-wrap:anywhere}
#solio-starter :is(button,.sdz-btn,.sdz-input,.sdz-select,input,textarea):focus-visible{outline:2px solid var(--st-ac);outline-offset:1px}
#solio-starter>summary:focus-visible{outline:2px solid var(--st-ac);outline-offset:-2px}
#portal-entry .room-design #solio-starter{--st-bg:transparent;--st-sub:rgba(255,255,255,.04);--st-bd:rgba(255,255,255,.16);--st-fg:#ffffff;--st-mu:#a8a8a8;--st-ac:#ffffff;--st-er:#ff8a80;--st-ok:#3fb950;--st-on:#0b0b0b;--st-hair:rgba(255,255,255,.09);--st-ring:rgba(255,255,255,.32);--st-hover:rgba(255,255,255,.035);--st-dot-warn:#d29922;--st-dot-bad:#ff5d4f;color-scheme:dark;display:block;align-self:stretch;box-sizing:border-box;width:100%;max-width:100%;min-width:0;margin:0 0 12px;padding:0;border:1px solid var(--st-bd);border-radius:0;background:var(--st-bg);color:var(--st-fg);font-size:13px;line-height:1.55}
@media (prefers-color-scheme:dark){#portal-entry .room-design #solio-starter{--st-bg:transparent;--st-sub:rgba(255,255,255,.04);--st-bd:rgba(255,255,255,.16);--st-fg:#ffffff;--st-mu:#a8a8a8;--st-ac:#ffffff;--st-er:#ff8a80;--st-ok:#3fb950;--st-on:#0b0b0b;--st-hair:rgba(255,255,255,.09);--st-ring:rgba(255,255,255,.32);--st-hover:rgba(255,255,255,.035);--st-dot-warn:#d29922;--st-dot-bad:#ff5d4f;color-scheme:dark}}
#portal-entry .room-design #solio-starter:is([data-theme="dark"],[data-theme="dark"] *,[data-color-mode="dark"],[data-color-mode="dark"] *,.dark,.dark *,.theme-dark,.theme-dark *){--st-bg:transparent;--st-sub:rgba(255,255,255,.04);--st-bd:rgba(255,255,255,.16);--st-fg:#ffffff;--st-mu:#a8a8a8;--st-ac:#ffffff;--st-er:#ff8a80;--st-ok:#3fb950;--st-on:#0b0b0b;--st-hair:rgba(255,255,255,.09);--st-ring:rgba(255,255,255,.32);--st-hover:rgba(255,255,255,.035);--st-dot-warn:#d29922;--st-dot-bad:#ff5d4f;color-scheme:dark}
#portal-entry .room-design #solio-starter:is([data-theme="light"],[data-theme="light"] *,[data-color-mode="light"],[data-color-mode="light"] *,.light,.light *,.theme-light,.theme-light *){--st-bg:transparent;--st-sub:rgba(10,10,10,.035);--st-bd:rgba(10,10,10,.14);--st-fg:#0a0a0a;--st-mu:#6b6b6b;--st-ac:#0a0a0a;--st-er:#b53426;--st-ok:#1a7f37;--st-on:#ffffff;--st-hair:rgba(10,10,10,.08);--st-ring:rgba(10,10,10,.3);--st-hover:rgba(10,10,10,.035);--st-dot-warn:#bf8700;--st-dot-bad:#b53426;color-scheme:light}
#portal-entry .room-design #solio-starter *,#portal-entry .room-design #solio-starter *::before,#portal-entry .room-design #solio-starter *::after{box-sizing:border-box}
#portal-entry .room-design #solio-starter [hidden],#portal-entry .room-design #solio-starter:not([open])>:not(summary){display:none!important}
#portal-entry .room-design #solio-starter>summary{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;width:100%;min-width:0;margin:0;padding:10px 12px;border:0;background:var(--st-bg);color:var(--st-fg);font-size:13px;font-weight:600;line-height:1.45;cursor:pointer;user-select:none;list-style:none;word-break:keep-all;overflow-wrap:anywhere}
#portal-entry .room-design #solio-starter>summary::-webkit-details-marker{display:none}
#portal-entry .room-design #solio-starter>summary::marker{content:""}
#portal-entry .room-design #solio-starter>summary:hover{background:var(--st-sub)}
#portal-entry .room-design #solio-starter[open]>summary{border-bottom:1px solid var(--st-bd);background:var(--st-sub);color:var(--st-fg)}
#portal-entry .room-design #solio-starter .sst-badge{display:inline-flex;align-items:center;max-width:100%;margin:0;padding:2px 8px;border:1px solid var(--st-bd);background:var(--st-bg);color:var(--st-mu);font-size:12px;font-weight:500;line-height:1.4;word-break:keep-all;overflow-wrap:anywhere}
#portal-entry .room-design #solio-starter .sst-body{display:flex;flex-direction:column;align-items:stretch;gap:10px;width:100%;max-width:100%;min-width:0;margin:0;padding:12px;background:var(--st-bg);color:var(--st-fg)}
#portal-entry .room-design #solio-starter .sst-box{display:flex;flex-direction:column;gap:8px;width:100%;min-width:0;margin:0;padding:10px;border:1px solid var(--st-bd);background:var(--st-sub);color:var(--st-fg);overflow-wrap:anywhere}
#portal-entry .room-design #solio-starter .sst-test{width:100%;min-width:0;margin:0;padding:8px 10px;border:1px solid var(--st-ac);background:var(--st-sub);color:var(--st-fg);font-weight:600;overflow-wrap:anywhere}
#portal-entry .room-design #solio-starter .sst-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));gap:8px;width:100%;min-width:0}
#portal-entry .room-design #solio-starter .sst-field{display:flex;flex-direction:column;gap:4px;width:100%;min-width:0;margin:0;color:var(--st-fg)}
#portal-entry .room-design #solio-starter .sdz-label{margin:0;color:var(--st-mu);font-family:inherit;font-size:12px;font-weight:500;line-height:1.4}
#portal-entry .room-design #solio-starter .sdz-label.missing::after{background:var(--st-er);border-radius:0}
#portal-entry .room-design #solio-starter .sst-act{display:flex;flex-direction:column;gap:4px;width:100%;min-width:0;margin:0}
#portal-entry .room-design #solio-starter .sdz-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px;width:100%;min-width:0;margin:0}
#portal-entry .room-design #solio-starter .sst-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;width:100%;min-width:0;margin:0;color:var(--st-fg);overflow-wrap:anywhere}
#portal-entry .room-design #solio-starter .sst-check{display:flex;align-items:flex-start;gap:8px;width:100%;min-width:0;margin:0;color:var(--st-fg);cursor:pointer;overflow-wrap:anywhere}
#solio-starter :is(.sst-check,.sst-check *,.sst-test,.sst-test *),#portal-entry .room-design #solio-starter :is(.sst-check,.sst-check *,.sst-test,.sst-test *){word-break:keep-all;overflow-wrap:anywhere}
#portal-entry .room-design #solio-starter .sst-check input[type="checkbox"]{appearance:auto;display:inline-block;width:16px;height:16px;margin:2px 0 0;padding:0;flex:0 0 auto;accent-color:var(--st-ac);cursor:pointer}
#portal-entry .room-design #solio-starter .sst-check input[type="checkbox"]:disabled{cursor:not-allowed}
#portal-entry .room-design #solio-starter .sdz-note{margin:0;color:var(--st-fg);font-family:inherit;font-size:13px;font-weight:400;line-height:1.55;word-break:keep-all;overflow-wrap:anywhere}
#portal-entry .room-design #solio-starter .sdz-note.sdz-warn{color:var(--st-er)}
#portal-entry .room-design #solio-starter .sst-fb{margin:0;color:var(--st-mu);font-size:12px;line-height:1.5}
#portal-entry .room-design #solio-starter .sst-fb[data-tone="err"]{color:var(--st-er)}
#portal-entry .room-design #solio-starter .sst-fb[data-tone="ok"]{color:var(--st-ok)}
#portal-entry .room-design #solio-starter :is(.sdz-input,.sdz-select){display:block;width:100%;max-width:100%;min-width:0;margin:0;padding:8px 10px;border:1px solid var(--st-bd);border-radius:0;background:var(--st-bg);color:var(--st-fg);-webkit-text-fill-color:var(--st-fg);caret-color:var(--st-fg);font:inherit;font-size:13px;line-height:1.5}
#portal-entry .room-design #solio-starter .sdz-input::placeholder{color:var(--st-mu);-webkit-text-fill-color:var(--st-mu);opacity:1}
#portal-entry .room-design #solio-starter textarea.sdz-input{min-height:64px;resize:vertical}
#portal-entry .room-design #solio-starter .sst-guide{width:100%;min-height:132px;resize:vertical;font-family:inherit}
#portal-entry .room-design #solio-starter :is(.sdz-input,.sdz-select):hover:not(:disabled){border-color:var(--st-ac)}
#portal-entry .room-design #solio-starter .sdz-input[readonly]{background:var(--st-bg);color:var(--st-fg);-webkit-text-fill-color:var(--st-fg);border-color:var(--st-bd)}
#portal-entry .room-design #solio-starter :is(.sdz-input,.sdz-select)[aria-invalid="true"]{border-color:var(--st-er)}
#portal-entry .room-design #solio-starter :is(.sdz-input,.sdz-select):disabled{background:var(--st-sub);border-color:var(--st-bd);color:var(--st-mu);-webkit-text-fill-color:var(--st-mu);opacity:1;cursor:not-allowed}
#portal-entry .room-design #solio-starter .sdz-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;min-height:36px;height:auto;max-width:100%;margin:0;padding:8px 14px;border:1px solid var(--st-bd);border-radius:0;background:var(--st-bg);color:var(--st-fg);-webkit-text-fill-color:var(--st-fg);font:inherit;font-size:13px;font-weight:600;line-height:1.35;text-align:center;white-space:normal;word-break:keep-all;overflow-wrap:anywhere;cursor:pointer}
#portal-entry .room-design #solio-starter .sdz-btn:hover:not(:disabled),#portal-entry .room-design #solio-starter .sdz-btn:active:not(:disabled){background:var(--st-sub);border-color:var(--st-ac);color:var(--st-fg);-webkit-text-fill-color:var(--st-fg)}
#portal-entry .room-design #solio-starter .sdz-btn.sdz-main{min-height:38px;padding:8px 18px;background:var(--st-ac);border-color:var(--st-ac);color:var(--st-on);-webkit-text-fill-color:var(--st-on)}
#portal-entry .room-design #solio-starter .sdz-btn.sdz-main:hover:not(:disabled),#portal-entry .room-design #solio-starter .sdz-btn.sdz-main:active:not(:disabled){background:var(--st-fg);border-color:var(--st-fg);color:var(--st-on);-webkit-text-fill-color:var(--st-on)}
#portal-entry .room-design #solio-starter :is(.sdz-btn,.sdz-btn.sdz-main):disabled{background:var(--st-sub);border-color:var(--st-bd);color:var(--st-mu);-webkit-text-fill-color:var(--st-mu);opacity:1;cursor:not-allowed}
#portal-entry .room-design #solio-starter :is(button,.sdz-btn,.sdz-input,.sdz-select,input,textarea):focus-visible{outline:2px solid var(--st-ac);outline-offset:1px;border-color:var(--st-ac)}
#portal-entry .room-design #solio-starter>summary:focus-visible{outline:2px solid var(--st-ac);outline-offset:-2px}
/* 2026-12-16 앱 화면 값으로 다시 입힘: 흰 상자와 상자 안 상자를 걷고, 오늘 한 목록과 같은 바탕, 1px 선, 8px 단추를 쓴다 */
#portal-entry .orb-stage[data-lobby="oneclick"]:not([data-lobby-theme="dark"]) .room-design #solio-starter,#portal-entry .orb-stage[data-lobby="oneclick"]:not([data-lobby-theme="dark"]) .room-design #solio-starter #solio-opportunity{--st-bg:transparent;--st-sub:rgba(10,10,10,.035);--st-bd:rgba(10,10,10,.14);--st-fg:#0a0a0a;--st-mu:#6b6b6b;--st-ac:#0a0a0a;--st-er:#b53426;--st-ok:#1a7f37;--st-on:#ffffff;--st-hair:rgba(10,10,10,.08);--st-ring:rgba(10,10,10,.3);--st-hover:rgba(10,10,10,.035);--st-dot-warn:#bf8700;--st-dot-bad:#b53426;color-scheme:light}
#portal-entry .room-design #solio-starter#solio-starter{margin:0 0 28px;border:0;border-top:1px solid var(--st-bd);border-bottom:1px solid var(--st-bd);background:none;font-size:14px;line-height:1.6}
#portal-entry .room-design #solio-starter#solio-starter>summary{padding:18px 0;background:none;font-size:19px;font-weight:700;letter-spacing:-.035em;line-height:1.3}
#portal-entry .room-design #solio-starter#solio-starter>summary:hover{background:none}
#portal-entry .room-design #solio-starter#solio-starter>summary::before{content:"";display:inline-block;width:9px;height:9px;margin:0 12px 0 2px;border-right:1.5px solid var(--st-mu);border-bottom:1.5px solid var(--st-mu);transform:rotate(-45deg);transition:transform .15s ease}
#portal-entry .room-design #solio-starter#solio-starter[open]>summary::before{transform:rotate(45deg) translate(-2px,-2px)}
#portal-entry .room-design #solio-starter#solio-starter>summary{justify-content:flex-start}
#portal-entry .room-design #solio-starter#solio-starter[open]>summary{background:none;border-bottom:1px solid var(--st-hair)}
#portal-entry .room-design #solio-starter#solio-starter .sst-badge{margin-left:auto;padding:0;border:0;background:none;color:var(--st-mu);font-size:13px;font-weight:500;letter-spacing:0}
#portal-entry .room-design #solio-starter#solio-starter .sst-body{gap:22px;padding:22px 0 26px;background:none}
#portal-entry .room-design #solio-starter#solio-starter :is(.sst-box,.sst-task-card){gap:12px;padding:18px 0 0;border:0;border-top:1px solid var(--st-hair);background:none}
#portal-entry .room-design #solio-starter#solio-starter .sst-body>.sst-box:first-of-type{padding-top:0;border-top:0}
#portal-entry .room-design #solio-starter#solio-starter .sst-box .sst-box{padding:14px 0 0}
#portal-entry .room-design #solio-starter#solio-starter .sst-test{display:flex;align-items:baseline;gap:9px;padding:0;border:0;background:none;color:var(--st-fg);font-weight:600}
#portal-entry .room-design #solio-starter#solio-starter .sst-test::before{content:"";flex:none;width:7px;height:7px;border-radius:50%;background:var(--st-dot-warn);transform:translateY(-1px)}
#portal-entry .room-design #solio-starter#solio-starter .sst-pill{display:inline-flex;align-items:center;gap:6px;padding:0;border:0;background:none;color:var(--st-mu);font-size:12.5px;font-weight:600}
#portal-entry .room-design #solio-starter#solio-starter .sdz-note{max-width:72ch;color:var(--st-mu);font-size:14px;line-height:1.6}
#portal-entry .room-design #solio-starter#solio-starter .sdz-note:first-child,#portal-entry .room-design #solio-starter#solio-starter .sst-box>.sdz-note:first-child:not(.sdz-warn){color:var(--st-fg)}
#portal-entry .room-design #solio-starter#solio-starter .sdz-note.sdz-warn{color:var(--st-er)}
#portal-entry .room-design #solio-starter#solio-starter .sdz-label{color:var(--st-mu);font-size:12.5px;font-weight:500}
#portal-entry .room-design #solio-starter#solio-starter :is(.sdz-input,.sdz-select){min-height:40px;padding:9px 12px;border:1px solid var(--st-bd);border-radius:8px;background:var(--st-sub);font-size:14px}
#portal-entry .room-design #solio-starter#solio-starter textarea.sdz-input{min-height:88px;border-radius:10px}
#portal-entry .room-design #solio-starter#solio-starter :is(.sdz-input,.sdz-select):hover:not(:disabled){border-color:var(--st-ring)}
#portal-entry .room-design #solio-starter#solio-starter :is(.sdz-input,.sdz-select):disabled{background:none;border-style:dashed}
#portal-entry .room-design #solio-starter#solio-starter :is(.sdz-input,.sdz-select)[aria-invalid="true"]{border-color:var(--st-er)}
#portal-entry .room-design #solio-starter#solio-starter .sdz-btn{min-height:40px;padding:8px 16px;border:0;border-radius:8px;box-shadow:inset 0 0 0 1px var(--st-ring);background:transparent;font-size:14px;font-weight:700;letter-spacing:-.01em}
#portal-entry .room-design #solio-starter#solio-starter .sdz-btn:hover:not(:disabled),#portal-entry .room-design #solio-starter#solio-starter .sdz-btn:active:not(:disabled){background:var(--st-hover);box-shadow:inset 0 0 0 1px var(--st-ac)}
#portal-entry .room-design #solio-starter#solio-starter .sdz-btn.sdz-main{min-height:42px;padding:8px 20px;box-shadow:none;background:var(--st-ac);color:var(--st-on);-webkit-text-fill-color:var(--st-on)}
#portal-entry .room-design #solio-starter#solio-starter .sdz-btn.sdz-main:hover:not(:disabled),#portal-entry .room-design #solio-starter#solio-starter .sdz-btn.sdz-main:active:not(:disabled){background:var(--st-ac);opacity:.9;color:var(--st-on);-webkit-text-fill-color:var(--st-on)}
#portal-entry .room-design #solio-starter#solio-starter :is(.sdz-btn,.sdz-btn.sdz-main):disabled{box-shadow:inset 0 0 0 1px var(--st-hair);background:none;color:var(--st-mu);-webkit-text-fill-color:var(--st-mu)}
#portal-entry .room-design #solio-starter#solio-starter :is(button,.sdz-btn,.sdz-input,.sdz-select,input,textarea):focus-visible{outline:2px solid var(--st-ac);outline-offset:2px}
#portal-entry .room-design #solio-starter#solio-starter .sst-check{align-items:flex-start;gap:10px;font-size:14px}
#portal-entry .room-design #solio-starter#solio-starter .sst-grid{gap:12px 14px}
#portal-entry .room-design #solio-starter#solio-starter .sst-fb{font-size:13px}
#portal-entry .room-design #solio-starter#solio-starter details.sst-care{border:0;border-top:1px solid var(--st-hair);background:none}
#portal-entry .room-design #solio-starter#solio-starter #solio-opportunity{gap:14px;padding:18px 0 0;border:0;border-top:1px solid var(--st-hair);background:none;font-size:14px}
#portal-entry .room-design #solio-starter#solio-starter #solio-opportunity :is(.sst-box,.sop-card){padding:14px 0 0;border:0;border-top:1px solid var(--st-hair);background:none}
#portal-entry .room-design #solio-starter#solio-starter #solio-opportunity details.sop-fold{border:0;border-top:1px solid var(--st-hair);background:none}
#portal-entry .room-design #solio-starter#solio-starter .sst-hint{color:var(--st-mu);font-size:12px;font-weight:400;line-height:1.4}
#portal-entry .room-design #solio-starter#solio-starter .sst-field{gap:6px}
#portal-entry .room-design #solio-starter#solio-starter .sst-field>span:first-child{color:var(--st-fg);font-size:13px;font-weight:600}
#portal-entry .room-design #solio-starter#solio-starter details:is(.sst-desk-fold,.sst-care)>summary{min-height:48px;padding:12px 0;border:0;background:none;font-size:15px;font-weight:700}
#portal-entry .room-design #solio-starter#solio-starter details:is(.sst-desk-fold,.sst-care)[open]>summary{border-bottom:1px solid var(--st-hair)}
#portal-entry .room-design #solio-starter#solio-starter details:is(.sst-desk-fold,.sst-care)>summary .sst-pill{margin-left:auto}
#portal-entry .room-design #solio-starter#solio-starter details:is(.sst-desk-fold,.sst-care)>summary:hover{background:none;color:var(--st-fg)}
@media (max-width:640px){#portal-entry .room-design #solio-starter#solio-starter>summary{font-size:17px;padding:16px 0}#portal-entry .room-design #solio-starter#solio-starter .sst-body{gap:18px}}
`;

const FIELDS = [
  ['brand', '상호 또는 브랜드명', '1~64자 입력'],
  ['industry', '업종', '1~64자 입력'],
  ['product', '대표 상품 또는 서비스', '1~64자 입력'],
  ['price', '대표 가격(원)', '1~1000000000 정수'],
  ['target', '주요 고객층', '1~64자 입력'],
];

const BADGES = {
  closed: '상담 접수 중',
  offer: '신청 가능 490,000원',
  pending: '결제 확인 중',
  failed: '결제 재시도 가능',
  hold: '결제 확인 보류',
  cancelled: '결제 취소됨',
  paid: '구입 완료, 업무 지침 제공',
};

const TERMS_RE = /^starter-v[1-9][0-9]{0,5}$/;
const ORDER_REF_RE = /^[0-9a-f]{64}$/;
const RECEIPT_RE = /^[A-Za-z0-9]{1,128}$/;

function parseTermsVersion(raw) {
  return typeof raw === 'string' && TERMS_RE.test(raw) ? raw : '';
}

function parseOrderRef(raw) {
  return typeof raw === 'string' && ORDER_REF_RE.test(raw) ? raw : '';
}

const REFUND_STATUS_SET = new Set(['received', 'processing', 'review', 'partial', 'confirmed']);

function parseRefundReceipt(raw) {
  return typeof raw === 'string' && RECEIPT_RE.test(raw) ? raw : '';
}

function parseRefundStatus(raw) {
  return typeof raw === 'string' && REFUND_STATUS_SET.has(raw) ? raw : '';
}

function parseRequestedAt(raw) {
  const num = typeof raw === 'number' ? raw : (typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : NaN);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const ms = Math.trunc(num);
  return ms > 0 && !Number.isNaN(new Date(ms).getTime()) ? ms : 0;
}

function formatRequestedAt(raw) {
  const ms = parseRequestedAt(raw);
  if (!ms) return '';
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}년 ${pad(d.getMonth() + 1)}월 ${pad(d.getDate())}일 ${pad(d.getHours())}시 ${pad(d.getMinutes())}분 ${pad(d.getSeconds())}초`;
}

function mapErr(kind, raw) {
  const c = String(raw || '').toLowerCase();
  if (kind === 'consult') return COPY.consult_failed;
  if (kind !== 'practice' && kind !== 'refund' && /closed|disabled/.test(c)) return COPY.sales_closed;
  if (kind === 'refund' && /confirm|consent/.test(c)) return '환불 신청 전 확인 안내에 먼저 체크한 뒤 다시 진행해 주세요.';
  if (kind !== 'terms' && kind !== 'practice' && kind !== 'refund' && /consent|terms/.test(c)) {
    return kind === 'reorder'
      ? '새 약관과 재구매 안내 확인 및 별도 동의가 필요합니다. 동의란에 다시 체크한 뒤 진행해 주세요.'
      : '결제 전 안내 확인과 동의가 필요합니다. 동의란에 체크한 뒤 다시 진행해 주세요.';
  }
  if ((kind === 'order' || kind === 'reorder' || kind === 'state') && /declin|reject|card|fail/.test(c)) return COPY.declined;
  if (kind !== 'refund' && /cancel/.test(c)) {
    return kind === 'reorder'
      ? '전액 취소 확인이 끝나지 않았거나 재구매 대상이 아니어서 새 주문을 열 수 없습니다. 재조회로 상태를 확인해 주세요.'
      : COPY.canceled_fact;
  }
  if (/hold|block|review/.test(c)) return '결제 확인이 보류되었습니다. 추가 결제를 멈추고 잠시 후 재조회로 상태를 확인해 주세요.';
  if (/version|conflict|stale|exist|already/.test(c)) return '화면 정보가 갱신되었습니다. 재조회를 눌러 최신 상태를 불러온 뒤 다시 진행해 주세요.';
  if (/auth|login|session|stamp/.test(c)) return '로그인 연결을 다시 확인해야 합니다. 사업 정보 화면을 새로 불러온 뒤 다시 시도해 주세요.';
  if (/delay|timeout|net/.test(c)) return COPY.delayed;
  if (kind === 'practice') return '웹 계산기를 열지 못했습니다. 잠시 후 구매 전 체험 단추를 다시 눌러 주세요.';
  if (kind === 'refund') return '환불 신청을 접수하지 못했습니다. 잠시 후 재조회로 상태를 확인한 뒤 다시 시도해 주세요.';
  if (kind === 'reorder') return '재구매 결제창을 열지 못했습니다. 잠시 후 재조회로 상태를 확인한 뒤 다시 시도해 주세요.';
  if (kind === 'terms') return '이용, 취소, 환불 안내를 열지 못했습니다. 잠시 후 안내 단추를 다시 눌러 주세요.';
  if (kind === 'order') return '결제창을 열지 못했습니다. 잠시 후 다시 시도하거나 재조회로 상태를 확인해 주세요.';
  if (kind === 'setup') return '초기 사업 정보를 저장하지 못했습니다. 입력 항목을 확인한 뒤 다시 확정을 눌러 주세요.';
  if (kind === 'check') return '셀프 점검을 기록하지 못했습니다. 잠시 후 점검 완료 단추를 다시 눌러 주세요.';
  return '상태 조회에 실패했습니다. 잠시 후 재조회를 눌러 다시 확인해 주세요.';
}

function el(doc, tag, cls, text) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function clearNode(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function createStarter({ doc, api, get, reload } = {}) {
  if (!doc || typeof api?.run !== 'function') {
    return { render: () => null, sync() {}, reset() {}, dispose() {} };
  }

  let root = null, titleEl = null, badgeEl = null, bodyEl = null, consentRow = null, consentBox = null;
  let refundConsentRow = null, refundConsentBox = null, reorderConsentRow = null, reorderConsentBox = null;
  let setupBox = null, setupLockNote = null, guideArea = null, pendingNoteEl = null;
  let curStamp = '', dataVersion = undefined, attemptedVersion = undefined, data = null, loadErr = '';
  let epoch = 0, reqSeq = 0, busyAction = '', polling = false, pollTimer = null, pollCount = 0, pollHalted = false;
  let fetched = false, syncingReload = false, retryPending = false, busySyncQueued = false, consent = false, termsVersion = '', termsNotice = '';
  let refundConsent = false, reorderConsent = false;
  let paintedPhase = '', paintedTest = false, paintedReceipt = '', paintedRequestedAt = 0, paintedRefundStatus = '', oppMounted = false, painting = false;
  let notes = {}, btns = {}, fbs = {}, inputs = {}, lastErrKey = '';
  // 상담 화면을 열지 못한 것은 단추 아래 글로 끝난다. 아래 도움말의 결제 오류 안내로 넘기지 않는다
  const isPayErr = (x) => x !== 'consult' && notes[x]?.tone === 'err' && Boolean(notes[x]?.text);
  const pickErr = () => {
    if (loadErr) return { key: 'state', text: loadErr };
    const k = isPayErr(lastErrKey) ? lastErrKey : Object.keys(notes).find(isPayErr);
    return k ? { key: k, text: notes[k].text } : { key: '', text: '' };
  };

  const WORK_MUTATION_OPS = new Set(['save', 'remove', 'delete', 'import', 'restore', 'recover']);
  const readInfo = () => (typeof get === 'function' ? get() || {} : {});
  let surveySyncSeq = 0;
  const ACCOUNT_LOSS_CODES = new Set([
    'SIGN_IN_REQUIRED',
    'LOGIN',
    'ACCOUNT_CHANGED',
    'ACCOUNT_MISMATCH',
    'ACCOUNT_REQUIRED',
    'ACCOUNT_INVALID',
    'ACCOUNT_EXPIRED',
    'ACCOUNT_NOT_FOUND',
    'NO_ACCOUNT',
    'GENERATION_CHANGED',
    'GENERATION_MISMATCH',
    'UNAUTHENTICATED',
    'UNAUTHORIZED',
    'NOT_AUTHENTICATED',
    'LOGIN_REQUIRED',
    'INVALID_SESSION',
    'INVALID_STAMP',
    'USER_CHANGED',
    'USER_MISMATCH',
  ]);
  const PERM_LOSS_CODES = new Set([
    'NOT_READY',
    'FORBIDDEN',
    'PERMISSION_DENIED',
    'ACCESS_DENIED',
    'NOT_AUTHORIZED',
    'NOT_PAID',
    'PAID_REQUIRED',
    'PAYMENT_REQUIRED',
    'UNPAID',
    'PLAN_REQUIRED',
    'PLAN_CHANGED',
    'PLAN_MISMATCH',
    'NO_ENTITLEMENT',
    'SETUP_REQUIRED',
    'NEEDS_SETUP',
    'NOT_SETUP',
    'SETUP_INCOMPLETE',
    'PHASE_CHANGED',
    'PHASE_MISMATCH',
    'INVALID_PHASE',
  ]);
  const VERSION_LOSS_CODES = new Set([
    'VERSION_MISMATCH',
    'VERSION_CHANGED',
    'VERSION_CONFLICT',
    'VERSION_EXPIRED',
    'VERSION_INVALID',
    'INVALID_VERSION',
    'STALE_VERSION',
    'OUTDATED_VERSION',
    'PROFILE_CHANGED',
    'PROFILE_MISMATCH',
    'BUSINESS_INFO_CHANGED',
    'BUSINESS_CHANGED',
  ]);
  let invalidGen = null;
  const isInvalidSession = (info = readInfo()) => {
    if (!invalidGen) return false;
    if (!info.stamp || !curStamp || curStamp !== invalidGen.stamp || info.stamp !== invalidGen.stamp || data !== null) {
      invalidGen = null;
      return false;
    }
    if (!invalidGen.account && info.version !== invalidGen.version) {
      invalidGen = null;
      return false;
    }
    return true;
  };
  const isAuthed = (info = readInfo()) => Boolean(info.stamp && info.stamp === curStamp && !isInvalidSession(info));
  const readLossKind = (res) => {
    if (!res || res.ok) return '';
    const raw = typeof res.code === 'string'
      ? res.code
      : typeof res.errorCode === 'string'
        ? res.errorCode
        : typeof res.reason === 'string'
          ? res.reason
          : typeof res.error?.code === 'string'
            ? res.error.code
            : typeof res.error === 'string' && /^[A-Za-z0-9_:-]+$/.test(res.error.trim())
              ? res.error
              : '';
    const code = raw.trim().toUpperCase();
    if (
      res.status === 401 ||
      ACCOUNT_LOSS_CODES.has(code) ||
      /^(ACCOUNT|AUTH|SESSION|STAMP)(_[A-Z0-9]+)*_(CHANGED|MISMATCH|EXPIRED|INVALID|REQUIRED|LOST)$/.test(code)
    ) {
      return 'account';
    }
    if (
      res.status === 403 ||
      PERM_LOSS_CODES.has(code) ||
      /^(ENTITLEMENT|PERMISSION|SUBSCRIPTION)(_[A-Z0-9]+)*_(REQUIRED|DENIED|LOST|EXPIRED|INVALID|CHANGED|MISMATCH)$/.test(code)
    ) {
      return 'perm';
    }
    if (
      !code.startsWith('TERMS_') &&
      (VERSION_LOSS_CODES.has(code) || /(^|_)VERSION_(MISMATCH|CHANGED|CONFLICT|EXPIRED|INVALID|OUTDATED|STALE)$/.test(code))
    ) {
      return 'version';
    }
    return '';
  };
  const dropInvalidGeneration = (res, lossKind, callEpoch, callData, reqStamp, reqVersion) => {
    if (!lossKind || !curStamp || !reqStamp || curStamp !== reqStamp) return;
    if (epoch !== callEpoch && (data === null || data !== callData)) return;
    const info = readInfo();
    if (
      lossKind === 'version' &&
      info?.stamp === curStamp &&
      Number.isSafeInteger(info.version) &&
      Number.isSafeInteger(reqVersion) &&
      info.version > reqVersion
    ) {
      return;
    }
    if (
      lossKind === 'version' &&
      data !== null &&
      dataVersion !== undefined &&
      info.stamp === curStamp &&
      info.version === dataVersion &&
      (reqVersion === undefined ? data !== callData : dataVersion !== reqVersion)
    ) {
      return;
    }
    if (
      lossKind === 'perm' &&
      data !== null &&
      data !== callData &&
      data.phase === 'paid' &&
      !data.needsSetup &&
      info.stamp === curStamp &&
      info.version === dataVersion
    ) {
      return;
    }
    const keepStamp = curStamp;
    const targetVer = reqVersion !== undefined ? reqVersion : info.version;
    wipeSession();
    curStamp = keepStamp;
    const blockAll = lossKind === 'account' || lossKind === 'perm';
    invalidGen = { stamp: keepStamp, account: blockAll, version: targetVer };
    if (info.stamp === keepStamp && (blockAll || info.version === targetVer)) {
      fetched = true;
      attemptedVersion = info.version;
    }
    const msg = typeof res?.message === 'string'
      ? res.message.trim()
      : typeof res?.error?.message === 'string'
        ? res.error.message.trim()
        : '';
    loadErr = msg || '계정 또는 사업 정보가 변경되었습니다. 다시 확인해 주세요.';
    btns = {};
    fbs = {};
    if (bodyEl) clearNode(bodyEl);
    if (root) paint();
  };
  const childApi = {
    ...api,
    async run(req) {
      const callStamp = curStamp;
      const callEpoch = epoch;
      const callVersion = dataVersion;
      const callData = data;
      let parsedPayload = null;
      if (typeof req?.payload === 'string') {
        try {
          parsedPayload = JSON.parse(req.payload);
        } catch {
          parsedPayload = null;
        }
      } else if (req?.payload && typeof req.payload === 'object') {
        parsedPayload = req.payload;
      }
      const reqStamp = typeof req?.stamp === 'string'
        ? req.stamp
        : typeof parsedPayload?.stamp === 'string'
          ? parsedPayload.stamp
          : callStamp;
      const reqVersion = req?.version !== undefined
        ? req.version
        : parsedPayload?.version !== undefined
          ? parsedPayload.version
          : callVersion;
      try {
        const res = await api.run(req);
        const lossKind = readLossKind(res);
        if (lossKind) {
          dropInvalidGeneration(res, lossKind, callEpoch, callData, reqStamp, reqVersion);
        }
        return res;
      } catch (err) {
        const lossKind = readLossKind(err);
        if (lossKind) {
          dropInvalidGeneration(err, lossKind, callEpoch, callData, reqStamp, reqVersion);
        }
        throw err;
      }
    },
  };
  const canUseOpp = (info = readInfo()) => Boolean(isAuthed(info) && !syncingReload && data?.phase === 'paid' && !data?.needsSetup && info.version === dataVersion);
  const care = createCare({
    doc,
    api: childApi,
    get: () => {
      const info = readInfo();
      const authed = isAuthed(info);
      const versionMatch = Boolean(authed && !syncingReload && info.version === dataVersion);
      const canReport = canUseOpp(info);
      const jobReady = Boolean(versionMatch && canReport && data?.firstJob && data?.firstJobVersion === info.version);
      return {
        stamp: authed ? info.stamp : '',
        version: info.version,
        active: Boolean(authed && info.active),
        canReport,
        canUseJob: jobReady,
        firstJob: jobReady ? data.firstJob : null,
        syncing: Boolean(syncingReload || busyAction === 'state'),
        orderRef: authed ? parseOrderRef(data?.orderRef) : '',
        phase: authed && data ? data.phase : '',
        needsSetup: Boolean(authed && data?.phase === 'paid' && data?.needsSetup),
        refundReceipt: authed && data ? (data.refundReceipt || '') : '',
        refundStatus: authed && data ? (data.refundStatus || '') : '',
        canReorder: Boolean(authed && canReorderNow(data)),
        termsReady: Boolean(authed && parseTermsVersion(termsVersion)),
        editing: Boolean(authed && (info.dirty || info.busy)),
        errKey: authed ? pickErr().key : '',
        errText: authed ? pickErr().text : '',
      };
    },
  });
  const outcome = createOutcome({
    doc,
    api: childApi,
    get: () => {
      const info = readInfo();
      const authed = isAuthed(info);
      const versionMatch = Boolean(authed && !syncingReload && info.version === dataVersion);
      const jobReady = Boolean(versionMatch && canUseOpp(info) && data?.firstJob && data?.firstJobVersion === info.version);
      return {
        stamp: authed ? info.stamp : '',
        version: info.version,
        active: Boolean(authed && info.active),
        syncing: Boolean(syncingReload),
        versionMatch,
        phase: authed && data ? data.phase : '',
        needsSetup: Boolean(authed && data?.needsSetup),
        orderRef: authed ? parseOrderRef(data?.orderRef) : '',
        refundReceipt: authed && data ? (data.refundReceipt || '') : '',
        refundStatus: authed && data ? (data.refundStatus || '') : '',
        days: authed && Array.isArray(data?.days) ? data.days : [],
        canUseJob: jobReady,
        firstJob: jobReady ? data.firstJob : null,
        surveyDay: versionMatch && data ? data.surveyDay : null,
        surveyAnswered: versionMatch && data && Array.isArray(data.surveyAnswered) ? data.surveyAnswered : [],
        surveySyncSeq,
      };
    },
    onSurveyExpire: ({ stamp, version, orderRef, surveySyncSeq: seq } = {}) => {
      const info = readInfo();
      const authed = Boolean(info.stamp && info.stamp === curStamp);
      const versionMatch = Boolean(authed && !syncingReload && info.version === dataVersion);
      if (
        !versionMatch ||
        !data ||
        !stamp ||
        info.stamp !== stamp ||
        info.version !== version ||
        !orderRef ||
        parseOrderRef(data.orderRef) !== orderRef ||
        surveySyncSeq !== seq
      ) {
        return false;
      }
      data.surveyDay = null;
      data.surveyAnswered = [];
      surveySyncSeq += 1;
      setNote('state', 'info', '기간 만료 또는 주문 상태 변경으로 설문 응답이 기록되지 않았으며 설문과 이력을 닫았습니다. 다시 조회해 주세요.');
      return true;
    },
  });
  const setupImport = createSetupImport({
    doc,
    api: childApi,
    get: () => {
      const info = readInfo();
      const authed = isAuthed(info);
      return {
        stamp: authed ? info.stamp : '',
        orderRef: authed ? parseOrderRef(data?.orderRef) || '' : '',
        version: info.version,
        active: Boolean(authed && info.active),
        needsSetup: Boolean(authed && data?.phase === 'paid' && data?.needsSetup),
        locked: Boolean(busyAction || syncingReload || info.dirty || info.busy),
      };
    },
    getInputs: () => inputs,
  });
  const eraseDesk = createEraseDesk({
    doc,
    api: childApi,
    get: () => {
      const info = readInfo();
      const authed = isAuthed(info);
      const phase = authed && data ? data.phase : '';
      const allowed = Boolean(
        authed &&
        !syncingReload,
      );
      return {
        stamp: allowed ? info.stamp : '',
        version: info.version,
        active: Boolean(allowed && info.active),
        visible: allowed,
        locked: Boolean(busyAction || polling || syncingReload),
      };
    },
    onErased: () => {
      outcome.onErased?.();
    },
  });
  const oppApi = {
    ...childApi,
    async run(req) {
      const res = await childApi.run(req);
      if (res?.ok && req?.action === 'work') {
        let op = '';
        if (typeof req.payload === 'string') {
          try {
            op = JSON.parse(req.payload)?.op || '';
          } catch {
            op = '';
          }
        } else if (req.payload && typeof req.payload === 'object') {
          op = req.payload.op || '';
        }
        if (WORK_MUTATION_OPS.has(op) && req.stamp && req.stamp === curStamp) {
          care.invalidateReport();
          care.sync();
        }
      }
      return res;
    },
  };
  const opp = createOpportunity({
    doc,
    api: oppApi,
    get: () => {
      const info = readInfo();
      const ok = canUseOpp(info);
      return {
        stamp: ok ? info.stamp : '',
        version: info.version,
        active: Boolean(ok && info.active),
        dirty: Boolean(info.dirty),
        busy: Boolean(info.busy || busyAction || polling || syncingReload),
      };
    },
  });

  function ensureStyle() {
    if (doc.getElementById?.('solio-starter-style')) return;
    const target = doc.head || doc.documentElement;
    if (!target?.appendChild) return;
    const st = el(doc, 'style');
    st.id = 'solio-starter-style';
    st.textContent = CSS;
    target.appendChild(st);
  }

  function stopPoll() {
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  }

  function setNote(key, tone, text) {
    const prevErr = lastErrKey;
    if (!text) { delete notes[key]; if (lastErrKey === key) lastErrKey = ''; }
    else { notes[key] = { tone, text }; if (tone === 'err') lastErrKey = key; else if (lastErrKey === key) lastErrKey = ''; }
    if (!painting && root && (tone === 'err' || prevErr === key || !text)) care.sync();
    if (text) notes[key] = { tone, text };
    else delete notes[key];
    const fb = fbs[key];
    if (fb) {
      fb.hidden = !text;
      fb.textContent = text || '';
      if (tone) fb.setAttribute('data-tone', tone);
    }
  }

  function syncFeedbacks() {
    Object.keys(fbs).forEach((k) => {
      const fb = fbs[k];
      if (!fb) return;
      const cur = notes[k];
      fb.hidden = !cur?.text;
      fb.textContent = cur?.text || '';
      if (cur?.tone) fb.setAttribute('data-tone', cur.tone);
      else fb.removeAttribute?.('data-tone');
    });
  }

  function canReorderNow(d = data) {
    return Boolean(
      d &&
      d.phase === 'cancelled' &&
      d.canReorder === true &&
      parseOrderRef(d.orderRef) &&
      parseTermsVersion(termsVersion),
    );
  }

  function clearOrderConsent() {
    consent = false;
    if (consentBox) consentBox.checked = false;
  }

  function clearRefundConsent(clearMsg = false) {
    refundConsent = false;
    if (refundConsentBox) refundConsentBox.checked = false;
    if (clearMsg) delete notes.refund;
  }

  function clearReorderConsent(clearMsg = false) {
    reorderConsent = false;
    if (reorderConsentBox) reorderConsentBox.checked = false;
    if (clearMsg) delete notes.reorder;
  }

  function syncControls(info = readInfo()) {
    const locked = Boolean(busyAction);
    const orderLocked = locked || !parseTermsVersion(termsVersion);
    const reorderLocked = locked || !canReorderNow();
    Object.keys(btns).forEach((k) => {
      if (btns[k]) btns[k].disabled = k === 'order' ? orderLocked : k === 'reorder' ? reorderLocked : locked;
    });
    if (consentBox) consentBox.disabled = locked;
    if (refundConsentBox) refundConsentBox.disabled = locked;
    if (reorderConsentBox) reorderConsentBox.disabled = reorderLocked;
    const editing = Boolean(info.dirty || info.busy);
    const inputLocked = editing || busyAction === 'setup';
    Object.values(inputs).forEach((inp) => {
      if (inp) inp.disabled = inputLocked;
    });
    if (setupLockNote) {
      setupLockNote.hidden = !editing;
      setupLockNote.textContent = editing
        ? '아래 사업 정보 화면에서 수정 또는 불러오기 중입니다. 먼저 저장이나 취소를 마친 뒤 확정해 주세요.'
        : '';
    }
    if (!canUseOpp(info)) {
      opp.dispose();
      oppMounted = false;
    } else if (!oppMounted && !painting && info.active && root && bodyEl && !busyAction) {
      paint();
      return;
    } else {
      opp.sync();
    }
    setupImport.sync();
    eraseDesk.sync();
    care.sync();
    outcome.sync();
    if (info.busy) queueBusyCheck();
  }

  function queueBusyCheck(hops = 8) {
    if (busySyncQueued) return;
    busySyncQueued = true;
    Promise.resolve().then(() => {
      busySyncQueued = false;
      if (!root) return;
      const next = readInfo();
      if (!next.busy) syncControls(next);
      else if (hops > 1) queueBusyCheck(hops - 1);
    });
  }

  function makeAction(name, label, primary, handler) {
    const wrap = el(doc, 'div', 'sst-act');
    const row = el(doc, 'div', 'sdz-actions');
    const btn = el(doc, 'button', primary ? 'sdz-btn sdz-main' : 'sdz-btn', label);
    btn.type = 'button';
    btn.setAttribute('data-starter', name);
    btn.addEventListener('click', () => handler());
    row.appendChild(btn);
    const fb = el(doc, 'p', 'sdz-note sst-fb');
    fb.setAttribute?.('aria-live', 'polite');
    const cur = notes[name];
    fb.hidden = !cur?.text;
    fb.textContent = cur?.text || '';
    if (cur?.tone) fb.setAttribute('data-tone', cur.tone);
    wrap.appendChild(row);
    wrap.appendChild(fb);
    btns[name] = btn;
    fbs[name] = fb;
    return wrap;
  }

  function ensurePersistentControls() {
    if (!consentRow) {
      consentRow = el(doc, 'label', 'sst-check');
      consentBox = el(doc, 'input');
      consentBox.type = 'checkbox';
      consentBox.setAttribute('data-starter', 'consent');
      consentBox.addEventListener('change', () => {
        consent = Boolean(consentBox.checked);
        if (consent && parseTermsVersion(termsVersion)) {
          termsNotice = '';
          setNote('order', '', '');
        }
      });
      consentRow.appendChild(consentBox);
      consentRow.appendChild(el(doc, 'span', '', COPY.consent));
    }
    if (!refundConsentRow) {
      refundConsentRow = el(doc, 'label', 'sst-check');
      refundConsentBox = el(doc, 'input');
      refundConsentBox.type = 'checkbox';
      refundConsentBox.setAttribute('data-starter', 'refund-consent');
      refundConsentBox.addEventListener('change', () => {
        refundConsent = Boolean(refundConsentBox.checked);
        if (refundConsent) setNote('refund', '', '');
      });
      refundConsentRow.appendChild(refundConsentBox);
      refundConsentRow.appendChild(el(doc, 'span', '', COPY.refund_consent));
    }
    if (!reorderConsentRow) {
      reorderConsentRow = el(doc, 'label', 'sst-check');
      reorderConsentBox = el(doc, 'input');
      reorderConsentBox.type = 'checkbox';
      reorderConsentBox.setAttribute('data-starter', 'reorder-consent');
      reorderConsentBox.addEventListener('change', () => {
        reorderConsent = Boolean(reorderConsentBox.checked);
        if (reorderConsent && parseTermsVersion(termsVersion)) {
          termsNotice = '';
          setNote('reorder', '', '');
        }
      });
      reorderConsentRow.appendChild(reorderConsentBox);
      reorderConsentRow.appendChild(el(doc, 'span', '', COPY.reorder_consent));
    }
    if (!setupBox) {
      setupBox = el(doc, 'div', 'sst-box');
      setupBox.appendChild(el(doc, 'strong', '', '초기 5가지 사업 정보 설정'));
      setupBox.appendChild(el(doc, 'p', 'sdz-note', '기존 자료가 없는 경우에만 한 번 등록합니다. 가격은 1~1,000,000,000원 정수, 나머지 항목은 1~64자로 입력해 주세요.'));
      const grid = el(doc, 'div', 'sst-grid');
      FIELDS.forEach(([key, title, ph]) => {
        const cell = el(doc, 'label', 'sst-field');
        cell.appendChild(el(doc, 'span', '', title));
        const inp = el(doc, 'input', 'sdz-input');
        inp.type = 'text';
        inp.name = key;
        inp.placeholder = ph;
        inp.maxLength = key === 'price' ? 10 : 64;
        if (key === 'price') inp.inputMode = 'numeric';
        cell.appendChild(inp);
        inputs[key] = inp;
        grid.appendChild(cell);
      });
      setupLockNote = el(doc, 'p', 'sdz-note sst-fb');
      setupLockNote.setAttribute('data-tone', 'err');
      setupLockNote.hidden = true;
      setupBox.addEventListener?.('click', () => {
        if (!busyAction) syncControls();
      });
      setupBox.appendChild(grid);
      setupBox.appendChild(setupLockNote);
    }
  }

  function schedulePoll() {
    stopPoll();
    const cur = readInfo();
    if (!cur.active || !cur.stamp || cur.stamp !== curStamp || data?.phase !== 'pending' || pollHalted) return;
    if (pollCount >= 30) {
      pollHalted = true;
      paint();
      return;
    }
    const myEpoch = epoch;
    const myStamp = curStamp;
    pollTimer = setTimeout(async () => {
      pollTimer = null;
      if (myEpoch !== epoch) return;
      const now = readInfo();
      if (!now.active || !now.stamp || now.stamp !== myStamp || data?.phase !== 'pending' || pollHalted) {
        stopPoll();
        return;
      }
      if (busyAction || polling) {
        schedulePoll();
        return;
      }
      pollCount += 1;
      const reqVersion = now.version;
      const mySeq = ++reqSeq;
      polling = true;
      let res;
      try {
        res = await api.run({ action: 'state', stamp: now.stamp, version: reqVersion });
      } catch {
        res = { ok: false, code: 'POLL_ERR' };
      } finally {
        if (myEpoch === epoch) polling = false;
      }
      if (myEpoch !== epoch) return;
      if (mySeq !== reqSeq) {
        if (data?.phase === 'pending' && pollTimer === null && !pollHalted && !busyAction) schedulePoll();
        return;
      }
      const after = readInfo();
      if (!after.active || after.stamp !== myStamp) {
        stopPoll();
        return;
      }
      if (!res?.ok) {
        if (/^busy$/i.test(String(res?.code || ''))) {
          pollCount = Math.max(0, pollCount - 1);
          schedulePoll();
          return;
        }
        stopPoll();
        pollHalted = true;
        if (data && after.version !== dataVersion) invalidateGuide();
        setNote('state', 'err', mapErr('state', res?.code));
        paint();
        return;
      }
      applyState(res, after, reqVersion, false, true);
      if (data?.phase === 'pending') {
        if (pollCount >= 30) {
          stopPoll();
          pollHalted = true;
          paint();
        } else {
          schedulePoll();
        }
      }
    }, 4000);
  }

  function invalidateGuide() {
    outcome.clearPaid();
    opp.dispose();
    care.invalidateReport();
    oppMounted = false;
    if (data) data.guide = '';
    if (guideArea) {
      guideArea.value = '';
      guideArea.textContent = '';
    }
    delete notes.copy;
    if (fbs.copy) {
      fbs.copy.hidden = true;
      fbs.copy.textContent = '';
    }
  }

  function updateTermsVersion(raw, phaseHint, reorderable = false) {
    const next = parseTermsVersion(raw);
    const prev = termsVersion;
    const orderable = ['offer', 'pending', 'failed'].includes(phaseHint);
    termsVersion = next;
    if (!next) {
      clearOrderConsent();
      clearReorderConsent();
      if (orderable) {
        termsNotice = 'missing';
        notes.order = {
          tone: 'err',
          text: '결제 전 안내 기준을 확인하지 못해 신청이 잠겼습니다. 재조회를 눌러 최신 상태를 불러와 주세요.',
        };
      }
      return;
    }
    if (!prev) {
      clearOrderConsent();
      clearReorderConsent();
      if (termsNotice === 'missing') {
        delete notes.order;
        delete notes.reorder;
        termsNotice = '';
      }
      return;
    }
    if (prev !== next) {
      clearOrderConsent();
      clearReorderConsent();
      if (orderable) {
        termsNotice = 'changed';
        notes.order = {
          tone: 'err',
          text: '이용, 취소, 환불 안내 기준이 변경되어 동의가 해제되었습니다. 최신 안내를 확인한 뒤 다시 동의해 주세요.',
        };
      } else if (phaseHint === 'cancelled' && reorderable) {
        termsNotice = 'changed';
        notes.reorder = {
          tone: 'err',
          text: '이용, 취소, 환불 안내 기준이 변경되어 동의가 해제되었습니다. 최신 안내를 확인한 뒤 다시 동의해 주세요.',
        };
      }
    }
  }

  function applyState(res, info, reqVersion = info.version, keepRetry = false, isFullState = false, isSetupState = false) {
    const prevPhase = data?.phase;
    const prevOrderRef = data?.orderRef || '';
    const staleVersion = reqVersion !== info.version;
    const holdFailed = res.phase === 'failed' && retryPending && (!pollHalted || pollCount < 30);
    if (!keepRetry && !holdFailed) retryPending = false;
    const nextPhase = holdFailed ? 'pending' : res.phase;
    const nextOrderRef = isFullState || res.orderRef !== undefined
      ? parseOrderRef(res.orderRef)
      : (nextPhase === 'closed' || nextPhase === 'offer' ? '' : prevOrderRef);
    const txChanged = Boolean(prevOrderRef && nextOrderRef !== prevOrderRef);
    const prevRefundReceipt = data?.refundReceipt || '';
    const nextRefundReceipt = isFullState || res.refundReceipt !== undefined
      ? parseRefundReceipt(res.refundReceipt)
      : (txChanged || nextPhase === 'closed' || nextPhase === 'offer' ? '' : prevRefundReceipt);
    const receiptChanged = Boolean(prevRefundReceipt && nextRefundReceipt !== prevRefundReceipt);
    const nextRequestedAt = !nextRefundReceipt
      ? 0
      : (isFullState || res.requestedAt !== undefined
          ? parseRequestedAt(res.requestedAt)
          : (txChanged || receiptChanged || nextPhase === 'closed' || nextPhase === 'offer' ? 0 : parseRequestedAt(data?.requestedAt)));
    const clearPrevOrder = txChanged || (prevPhase === 'cancelled' && nextPhase === 'pending');
    const nextRefundStatus = nextPhase === 'closed' || nextPhase === 'offer'
      ? ''
      : (isFullState || res.refundStatus !== undefined
          ? parseRefundStatus(res.refundStatus)
          : (clearPrevOrder || receiptChanged ? '' : parseRefundStatus(data?.refundStatus)));
    const nextCanReorder = nextPhase === 'cancelled' && (
      isFullState || res.canReorder !== undefined
        ? res.canReorder === true
        : (!txChanged && prevPhase === 'cancelled' && data?.canReorder === true)
    );
    updateTermsVersion(res.termsVersion, nextPhase, Boolean(nextCanReorder && nextOrderRef));
    if (txChanged) {
      clearOrderConsent();
      clearRefundConsent(true);
      clearReorderConsent(true);
      delete notes.order;
    }
    if (!['offer', 'pending', 'failed'].includes(nextPhase)) {
      clearOrderConsent();
      delete notes.order;
    }
    if (txChanged || nextPhase !== 'paid' || !res.needsSetup) {
      delete notes.setup;
      if (lastErrKey === 'setup') lastErrKey = '';
    }
    if (prevPhase !== nextPhase || nextPhase !== 'paid' || !nextOrderRef || Boolean(nextRefundReceipt)) {
      clearRefundConsent(nextPhase !== 'paid' || Boolean(nextRefundReceipt));
    }
    if (prevPhase !== nextPhase || nextPhase !== 'cancelled' || !nextCanReorder || !nextOrderRef || !parseTermsVersion(termsVersion)) {
      clearReorderConsent(nextPhase !== 'cancelled');
    }
    data = {
      phase: nextPhase,
      test: Boolean(res.test),
      days: Array.isArray(res.days) ? res.days : [],
      guide: !staleVersion && typeof res.guide === 'string' ? res.guide : '',
      needsSetup: Boolean(res.needsSetup),
      orderRef: nextOrderRef,
      refundReceipt: nextRefundReceipt,
      requestedAt: nextRequestedAt,
      refundStatus: nextRefundStatus,
      canReorder: nextCanReorder,
      firstJob: !staleVersion && nextPhase === 'paid' && !res.needsSetup
        ? (res.firstJob && typeof res.firstJob === 'object' && !Array.isArray(res.firstJob)
            ? { ...res.firstJob }
            : (!isFullState && !txChanged && res.firstJob === undefined && data?.firstJob && data?.firstJobVersion === reqVersion ? data.firstJob : null))
        : null,
      firstJobVersion: !staleVersion && nextPhase === 'paid' && !res.needsSetup && (
        (res.firstJob && typeof res.firstJob === 'object' && !Array.isArray(res.firstJob)) ||
        (!isFullState && !txChanged && res.firstJob === undefined && data?.firstJob && data?.firstJobVersion === reqVersion)
      ) ? reqVersion : undefined,
      surveyDay: !staleVersion
        ? (res.surveyDay !== undefined ? parseSurveyDay(res.surveyDay) : (isFullState || txChanged || prevPhase !== nextPhase || res.refundReceipt !== undefined || res.refundStatus !== undefined ? null : (data?.surveyDay ?? null)))
        : null,
      surveyAnswered: !staleVersion && nextOrderRef && ['paid', 'hold', 'cancelled'].includes(nextPhase)
        ? (isFullState || isSetupState || res.surveyAnswered !== undefined
            ? parseSurveyAnswered(res.surveyAnswered)
            : (txChanged || clearPrevOrder ? [] : (Array.isArray(data?.surveyAnswered) ? data.surveyAnswered : [])))
        : [],
    };
    if (staleVersion || isFullState || isSetupState || res.surveyAnswered !== undefined || txChanged || clearPrevOrder || !nextOrderRef || !['paid', 'hold', 'cancelled'].includes(nextPhase)) {
      surveySyncSeq += 1;
    }
    dataVersion = reqVersion;
    if (!staleVersion) attemptedVersion = info.version;
    loadErr = '';
    if (data.phase !== 'pending') {
      stopPoll();
      pollCount = 0;
      pollHalted = false;
    }
    if (data.phase !== 'paid' || data.needsSetup || staleVersion) opp.dispose();
    // 결제를 받지 않는 동안은 접힌 한 줄로 두고, 살 수 있게 되거나 주문이 생기면 편다
    const shut = (phase) => !phase || phase === 'closed';
    if (root && ((shut(prevPhase) && !shut(data.phase)) || (data.phase === 'paid' && prevPhase !== 'paid'))) root.open = true;
    paint();
  }

  async function fetchState(manual) {
    if (busyAction || polling) return;
    const cur = readInfo();
    if (!cur.active || !cur.stamp) return;
    const myEpoch = epoch;
    const myStamp = cur.stamp;
    const reqVersion = cur.version;
    const mySeq = ++reqSeq;
    fetched = true;
    attemptedVersion = reqVersion;
    if (data && reqVersion !== dataVersion) invalidateGuide();
    busyAction = 'state';
    if (!data && !manual) paint();
    else syncControls(cur);
    let res;
    try {
      res = await api.run({ action: 'state', stamp: cur.stamp, version: reqVersion });
    } catch {
      res = { ok: false, code: 'STATE_ERR' };
    }
    if (myEpoch !== epoch || mySeq !== reqSeq) return;
    busyAction = '';
    const after = readInfo();
    if (!after.active || after.stamp !== myStamp) {
      stopPoll();
      return;
    }
    if (!res?.ok) {
      if (data && /^busy$/i.test(String(res?.code || ''))) {
        syncControls(after);
        if (data.phase === 'pending' && pollTimer === null && !pollHalted) schedulePoll();
        return;
      }
      stopPoll();
      pollHalted = true;
      if (data && after.version !== dataVersion) invalidateGuide();
      const msg = mapErr('state', res?.code);
      if (!data) loadErr = msg;
      if (data?.phase !== 'closed') setNote('state', 'err', msg); // 결제를 받지 않는 화면에는 재조회할 주문이 없다
      paint();
      return;
    }
    if (manual) notes.state = { tone: 'ok', text: COPY.checked };
    else delete notes.state;
    applyState(res, after, reqVersion, false, true);
    if (data?.phase === 'pending') {
      if (!retryPending) pollCount = 0;
      pollHalted = false;
      schedulePoll();
    }
  }

  async function onTerms() {
    if (busyAction) return;
    const cur = readInfo();
    if (!cur.active || !cur.stamp || cur.stamp !== curStamp) return;
    const myEpoch = epoch, myStamp = cur.stamp, reqVersion = cur.version;
    ++reqSeq;
    busyAction = 'terms';
    syncControls(cur);
    let res;
    try {
      res = await api.run({ action: 'terms', stamp: cur.stamp, version: reqVersion });
    } catch {
      res = { ok: false, code: 'TERMS_ERR' };
    }
    if (myEpoch !== epoch) return;
    busyAction = '';
    const after = readInfo();
    if (!after.active || after.stamp !== myStamp) return;
    if (!res?.ok) {
      setNote('terms', 'err', mapErr('terms', res?.code));
      syncControls(after);
      return;
    }
    const prevTerms = termsVersion;
    const nextPhase = typeof res.phase === 'string' ? res.phase : data?.phase;
    const nextCanReorder = nextPhase === 'cancelled'
      && (res.canReorder !== undefined ? res.canReorder === true : data?.canReorder === true)
      && Boolean(parseOrderRef(res.orderRef !== undefined ? res.orderRef : data?.orderRef));
    const canOrder = ['offer', 'pending', 'failed'].includes(nextPhase) || nextCanReorder;
    const nextTerms = parseTermsVersion(res.termsVersion);
    const changed = Boolean(prevTerms && nextTerms && prevTerms !== nextTerms);
    notes.terms = {
      tone: 'ok',
      text: changed && canOrder
        ? '변경된 이용, 취소, 환불 안내를 열었습니다. 내용을 확인한 뒤 동의란에 다시 체크해 주세요.'
        : canOrder
          ? '이용, 취소, 환불 안내를 열었습니다. 확인 후 동의란에 체크해 진행해 주세요.'
          : '이용, 취소, 환불 안내를 열었습니다. 안내된 기준을 확인해 주세요.',
    };
    if (typeof res.phase === 'string') applyState({ ...res, surveyDay: res.surveyDay ?? null, surveyAnswered: res.surveyAnswered ?? [] }, after, reqVersion);
    else {
      updateTermsVersion(res.termsVersion, nextPhase, nextCanReorder);
      paint();
    }
  }

  // 홈페이지를 브라우저로 연다: practice는 웹 계산기, consult는 유료 맞춤 설정 상담
  function switchAccount(next) {
    wipeSession();
    curStamp = next.stamp;
    if (root) root.open = false; // 앞 계정이 펴 둔 채로 넘기지 않는다
    paint();
    if (next.active) fetchState(false);
  }

  async function openWeb(kind) {
    if (busyAction) return;
    const cur = readInfo();
    if (!cur.active || !cur.stamp || cur.stamp !== curStamp) return;
    const myEpoch = epoch, myStamp = cur.stamp, reqVersion = cur.version;
    ++reqSeq;
    busyAction = kind;
    syncControls(cur);
    let res;
    try {
      res = await api.run({ action: kind, stamp: cur.stamp, version: reqVersion });
    } catch {
      res = { ok: false, code: 'OPEN_ERR' };
    }
    if (myEpoch !== epoch) return;
    busyAction = '';
    const after = readInfo();
    if (!after.active || after.stamp !== myStamp) return;
    if (!res?.ok) {
      setNote(kind, 'err', mapErr(kind, res?.code));
      syncControls(after);
      return;
    }
    setNote(kind, 'ok', kind === 'consult' ? COPY.consult_opened : '공식 홈페이지 웹 계산기를 시스템 브라우저로 열었습니다. 업종 예시로 먼저 체험해 보세요.');
    syncControls(after);
  }

  async function onRefund() {
    if (busyAction) return;
    const cur = readInfo();
    if (!cur.active || !cur.stamp || cur.stamp !== curStamp) return;
    const activeOrderRef = parseOrderRef(data?.orderRef);
    if (!data || data.phase !== 'paid' || !activeOrderRef || data.refundReceipt) return;
    const agreed = Boolean(refundConsentBox ? refundConsentBox.checked : refundConsent);
    if (!agreed) {
      setNote('refund', 'err', '환불 신청 전 확인 안내를 읽고 동의란에 먼저 체크한 뒤 다시 눌러 주세요.');
      return;
    }
    const myEpoch = epoch, myStamp = cur.stamp, reqVersion = cur.version;
    ++reqSeq;
    busyAction = 'refund';
    syncControls(cur);
    let res;
    try {
      res = await api.run({
        action: 'refund',
        stamp: cur.stamp,
        version: reqVersion,
        orderRef: activeOrderRef,
        confirm: true,
      });
    } catch {
      res = { ok: false, code: 'REFUND_ERR' };
    }
    if (myEpoch !== epoch) return;
    busyAction = '';
    const after = readInfo();
    if (!after.active || after.stamp !== myStamp) return;
    if (!res?.ok) {
      setNote('refund', 'err', mapErr('refund', res?.code));
      syncControls(after);
      return;
    }
    clearRefundConsent(true);
    if (typeof res.phase === 'string') {
      applyState(res, after, reqVersion);
      if (data?.phase === 'pending') {
        pollCount = 0;
        pollHalted = false;
        schedulePoll();
      }
    } else {
      if (res.termsVersion !== undefined) updateTermsVersion(res.termsVersion, data?.phase);
      if (data) {
        const prevReceipt = data.refundReceipt || '';
        const prevOrder = data.orderRef || '';
        if (res.orderRef !== undefined) data.orderRef = parseOrderRef(res.orderRef);
        const orderChanged = Boolean(prevOrder && data.orderRef !== prevOrder);
        if (res.refundReceipt !== undefined) data.refundReceipt = parseRefundReceipt(res.refundReceipt);
        else if (orderChanged) data.refundReceipt = '';
        if (!data.refundReceipt) data.requestedAt = 0;
        else if (res.requestedAt !== undefined) data.requestedAt = parseRequestedAt(res.requestedAt);
        else if (orderChanged || (prevReceipt && data.refundReceipt !== prevReceipt)) data.requestedAt = 0;
        if (res.refundStatus !== undefined) data.refundStatus = parseRefundStatus(res.refundStatus);
        else if (orderChanged || (prevReceipt && data.refundReceipt !== prevReceipt)) data.refundStatus = '';
        if (res.canReorder !== undefined) data.canReorder = data.phase === 'cancelled' && res.canReorder === true;
        if (orderChanged || !data.orderRef) {
          data.surveyAnswered = [];
          surveySyncSeq += 1;
        } else if (res.surveyAnswered !== undefined) {
          data.surveyAnswered = parseSurveyAnswered(res.surveyAnswered);
          surveySyncSeq += 1;
        }
        data.surveyDay = parseSurveyDay(res.surveyDay);
        if (!data.refundReceipt) {
          notes.refund = {
            tone: 'ok',
            text: '환불 신청 접수를 요청했습니다. 재조회를 눌러 접수번호와 현재 상태를 확인해 주세요.',
          };
        }
        paint();
      }
    }
  }

  async function onOrder(isReorder = false) {
    if (busyAction) return;
    const cur = readInfo();
    if (!cur.active || !cur.stamp || cur.stamp !== curStamp) return;
    const actionKey = isReorder ? 'reorder' : 'order';
    let activeOrderRef = '';
    if (isReorder) {
      activeOrderRef = parseOrderRef(data?.orderRef);
      if (!data || data.phase !== 'cancelled' || data.canReorder !== true || !activeOrderRef) return;
    } else {
      if (!data || !['offer', 'pending', 'failed'].includes(data.phase)) return;
    }
    const activeTerms = parseTermsVersion(termsVersion);
    if (!activeTerms) {
      termsNotice = 'missing';
      setNote(actionKey, 'err', '결제 전 안내 기준을 확인하지 못해 신청이 잠겼습니다. 최신 상태를 다시 조회합니다.');
      syncControls(cur);
      await fetchState(false);
      return;
    }
    const agreed = isReorder
      ? Boolean(reorderConsentBox ? reorderConsentBox.checked : reorderConsent)
      : Boolean(consentBox ? consentBox.checked : consent);
    if (!agreed) {
      setNote(
        actionKey,
        'err',
        isReorder
          ? '새 약관과 이용, 취소, 환불 안내 동의란에 먼저 체크한 뒤 다시 눌러 주세요.'
          : '결제 전 제공 범위와 이용, 취소, 환불 안내 동의란에 먼저 체크한 뒤 다시 눌러 주세요.',
      );
      return;
    }
    const myEpoch = epoch, myStamp = cur.stamp, reqVersion = cur.version;
    ++reqSeq;
    busyAction = actionKey;
    syncControls(cur);
    const payload = isReorder
      ? {
          action: 'reorder',
          stamp: cur.stamp,
          version: reqVersion,
          termsVersion: activeTerms,
          consent: true,
          orderRef: activeOrderRef,
        }
      : {
          action: 'order',
          stamp: cur.stamp,
          version: reqVersion,
          consent: true,
          termsVersion: activeTerms,
        };
    let res;
    try {
      res = await api.run(payload);
    } catch {
      res = { ok: false, code: isReorder ? 'REORDER_ERR' : 'ORDER_ERR' };
    }
    if (myEpoch !== epoch) return;
    busyAction = '';
    const after = readInfo();
    if (after.stamp !== myStamp || curStamp !== myStamp) {
      stopPoll();
      return;
    }
    if (!after.active) {
      if (!res?.ok && (/consent|terms/i.test(String(res?.code || '')) || (res?.termsVersion !== undefined && !parseTermsVersion(res?.termsVersion)))) {
        clearOrderConsent();
        clearReorderConsent();
        termsVersion = '';
        termsNotice = 'missing';
        fetched = false;
        paint();
      }
      stopPoll();
      return;
    }
    if (!res?.ok) {
      const prevTerms = termsVersion;
      const errTerms = parseTermsVersion(res?.termsVersion);
      const isConsentErr = /consent|terms/i.test(String(res?.code || ''));
      const missingTermsErr = isConsentErr || (res?.termsVersion !== undefined && !errTerms);
      if (isReorder && res?.canReorder === false && data) {
        data.canReorder = false;
        clearReorderConsent();
      }
      if (missingTermsErr) {
        clearOrderConsent();
        clearReorderConsent();
        termsVersion = '';
        termsNotice = '';
        stopPoll();
        polling = false;
        const fallbackMsg = mapErr(actionKey, res?.code);
        setNote(actionKey, 'err', fallbackMsg);
        syncControls(after);
        const now = readInfo();
        if (myEpoch !== epoch || !now.active || now.stamp !== myStamp || curStamp !== myStamp) {
          stopPoll();
          return;
        }
        await fetchState(false);
        if (myEpoch !== epoch) return;
        const post = readInfo();
        if (post.stamp !== myStamp || curStamp !== myStamp) return;
        if (!post.active) {
          stopPoll();
          paint();
          return;
        }
        const nextTerms = parseTermsVersion(termsVersion);
        const canOrderAfter = isReorder
          ? canReorderNow(data)
          : Boolean(data && ['offer', 'pending', 'failed'].includes(data.phase) && nextTerms);
        if (!nextTerms) {
          termsNotice = 'missing';
          if (!isReorder && data && ['offer', 'pending', 'failed'].includes(data.phase)) {
            setNote('order', 'err', '결제 전 안내 기준을 확인하지 못해 신청이 잠겼습니다. 재조회를 눌러 최신 상태를 불러와 주세요.');
          }
          paint();
          syncControls(post);
          return;
        }
        if (canOrderAfter) {
          if (prevTerms && prevTerms !== nextTerms) {
            termsNotice = 'changed';
            setNote(actionKey, 'err', '이용, 취소, 환불 안내 기준이 변경되어 동의가 해제되었습니다. 최신 안내를 확인한 뒤 다시 동의해 주세요.');
          } else {
            setNote(actionKey, 'err', fallbackMsg);
          }
        } else if (isReorder && !notes.state) {
          setNote('state', 'err', fallbackMsg);
        }
        syncControls(post);
        return;
      }
      if (errTerms) {
        updateTermsVersion(errTerms, data?.phase, Boolean(data?.canReorder && parseOrderRef(data?.orderRef)));
      }
      if (isReorder && !canReorderNow(data)) {
        setNote('state', 'err', mapErr('reorder', res?.code));
        paint();
        syncControls(after);
        return;
      }
      if (!(errTerms && prevTerms && prevTerms !== errTerms)) {
        setNote(actionKey, 'err', mapErr(actionKey, res?.code));
      } else {
        paint();
      }
      syncControls(after);
      return;
    }
    clearOrderConsent();
    clearReorderConsent(true);
    termsNotice = '';
    delete notes.order;
    const prevPhase = data?.phase;
    const rawPhase = typeof res.phase === 'string' ? res.phase : prevPhase;
    const reopened = !rawPhase || ['offer', 'pending', 'failed'].includes(rawPhase) || (isReorder && rawPhase === 'cancelled');
    if (reopened) {
      retryPending = Boolean(!isReorder && (retryPending || prevPhase === 'failed' || res.phase === 'failed'));
      pollCount = 0;
      pollHalted = false;
      if (typeof res.phase === 'string') {
        const nextRes = isReorder
          ? {
              ...res,
              phase: 'pending',
              canReorder: false,
              orderRef: res.orderRef !== undefined ? res.orderRef : '',
              refundReceipt: res.refundReceipt !== undefined ? res.refundReceipt : '',
              requestedAt: res.requestedAt !== undefined ? res.requestedAt : 0,
              refundStatus: res.refundStatus !== undefined ? res.refundStatus : '',
            }
          : { ...res, phase: 'pending' };
        applyState(nextRes, after, reqVersion, retryPending);
      } else if (isReorder) {
        applyState(
          {
            test: Boolean(data?.test),
            ...res,
            phase: 'pending',
            termsVersion: res.termsVersion !== undefined ? res.termsVersion : activeTerms,
            canReorder: false,
            orderRef: res.orderRef !== undefined ? res.orderRef : '',
            refundReceipt: res.refundReceipt !== undefined ? res.refundReceipt : '',
            requestedAt: res.requestedAt !== undefined ? res.requestedAt : 0,
            refundStatus: res.refundStatus !== undefined ? res.refundStatus : '',
          },
          after,
          reqVersion,
          false,
        );
      } else {
        updateTermsVersion(res.termsVersion, 'pending');
        if (data) data.phase = 'pending';
        paint();
      }
      schedulePoll();
    } else {
      retryPending = false;
      applyState(res, after, reqVersion);
    }
  }

  async function onCopy() {
    if (busyAction) return;
    const cur = readInfo();
    if (!cur.active || !cur.stamp || cur.stamp !== curStamp || data?.phase !== 'paid') {
      setNote('copy', 'err', '현재 화면 연결 상태가 바뀌어 복사를 중단했습니다. 상태를 다시 확인해 주세요.');
      return;
    }
    if (cur.version !== dataVersion) {
      setNote('copy', 'err', '사업 정보가 변경되었습니다. 재조회로 최신 업무 지침을 확인한 뒤 다시 복사해 주세요.');
      return;
    }
    const text = typeof data.guide === 'string' ? data.guide : '';
    if (!text) {
      setNote('copy', 'err', '복사할 업무 지침이 아직 없습니다. 초기 설정 완료 또는 재조회 후 다시 시도해 주세요.');
      return;
    }
    const clip = globalThis.navigator?.clipboard?.writeText
      ? globalThis.navigator.clipboard
      : doc.defaultView?.navigator?.clipboard?.writeText
        ? doc.defaultView.navigator.clipboard
        : null;
    if (!clip) {
      setNote('copy', 'err', '클립보드 기능을 사용할 수 없습니다. 위 업무 지침 칸을 선택해 직접 복사(Ctrl+C)해 주세요.');
      return;
    }
    const myEpoch = epoch, myStamp = cur.stamp, reqVersion = cur.version;
    busyAction = 'copy';
    syncControls(cur);
    const checkAfterCopy = () => {
      if (myEpoch !== epoch) return false;
      const after = readInfo();
      if (!after.stamp) {
        curStamp = '';
        wipeSession();
        paint();
        return false;
      }
      if (after.stamp !== myStamp) {
        switchAccount(after);
        return false;
      }
      if (!after.active || data?.phase !== 'paid') return false;
      if (after.version !== reqVersion || after.version !== dataVersion) {
        invalidateGuide();
        setNote('copy', 'err', '복사 중 사업 정보가 변경되었습니다. 재조회로 최신 업무 지침을 확인한 뒤 다시 복사해 주세요.');
        return false;
      }
      return true;
    };
    try {
      await clip.writeText(text);
      if (!checkAfterCopy()) return;
      setNote('copy', 'ok', '업무 지침 텍스트를 복사했습니다. 원하는 곳에 붙여넣어 다시 쓸 수 있습니다.');
    } catch {
      if (!checkAfterCopy()) return;
      setNote('copy', 'err', '클립보드 복사에 실패했습니다. 위 업무 지침 칸을 선택한 뒤 직접 복사(Ctrl+C)해 주세요.');
    } finally {
      if (myEpoch === epoch) {
        busyAction = '';
        const fin = readInfo();
        if (!fin.stamp && curStamp) {
          curStamp = '';
          wipeSession();
          paint();
        } else if (fin.stamp && fin.stamp !== curStamp) {
          switchAccount(fin);
        } else {
          syncControls(fin);
        }
      }
    }
  }

  async function onSetup() {
    if (busyAction) return;
    const cur = readInfo();
    if (!cur.active || !cur.stamp || cur.stamp !== curStamp || !data?.needsSetup) return;
    if (cur.dirty || cur.busy) {
      setNote('setup', 'err', '아래 사업 정보 화면이 수정 또는 불러오기 중입니다. 먼저 저장이나 취소를 마친 뒤 확정해 주세요.');
      syncControls(cur);
      return;
    }
    const profile = {};
    for (const [key, title] of FIELDS) {
      const raw = String(inputs[key]?.value || '').trim();
      if (key === 'price') {
        const num = /^[1-9]\d*$/.test(raw) ? Number(raw) : NaN;
        if (!Number.isSafeInteger(num) || num < 1 || num > 1000000000) {
          setNote('setup', 'err', '대표 가격(원)은 1원부터 1,000,000,000원 사이의 정수로 입력한 뒤 다시 확정해 주세요.');
          return;
        }
        profile.price = num;
      } else {
        if (raw.length < 1 || raw.length > 64) {
          setNote('setup', 'err', `${title} 항목을 1~64자로 입력한 뒤 다시 확정해 주세요.`);
          return;
        }
        profile[key] = raw;
      }
    }
    const myEpoch = epoch, myStamp = cur.stamp, reqVersion = cur.version, reqOrderRef = parseOrderRef(data?.orderRef);
    if (reqVersion !== 0) {
      if (data && reqVersion !== dataVersion) invalidateGuide();
      setNote('setup', 'err', mapErr('setup', 'VERSION'));
      syncControls(cur);
      return;
    }
    const mySeq = ++reqSeq;
    busyAction = 'setup';
    syncControls(cur);
    let res;
    try {
      res = await api.run({ action: 'setup', stamp: cur.stamp, version: reqVersion, profile });
    } catch {
      res = { ok: false, code: 'SETUP_ERR' };
    }
    if (myEpoch !== epoch || mySeq !== reqSeq) return;
    busyAction = '';
    const after = readInfo();
    if (!after.active || after.stamp !== myStamp) return;
    if (!res?.ok) {
      setNote('setup', 'err', mapErr('setup', res?.code));
      syncControls(after);
      return;
    }
    delete notes.setup;
    setupImport.reset();
    syncingReload = true;
    const setupJob = res.firstJob && typeof res.firstJob === 'object' && !Array.isArray(res.firstJob) ? { ...res.firstJob } : { ...profile };
    Object.values(inputs).forEach((inp) => { inp.value = ''; });
    if (typeof res.phase === 'string') applyState({ ...res, needsSetup: Boolean(res.needsSetup), surveyDay: res.surveyDay ?? null, surveyAnswered: res.surveyAnswered ?? [] }, after, reqVersion, false, false, true);
    else {
      if (res.termsVersion !== undefined) updateTermsVersion(res.termsVersion, data?.phase);
      if (data) {
        const prevReceipt = data.refundReceipt || '';
        const prevOrder = data.orderRef || '';
        if (res.orderRef !== undefined) data.orderRef = parseOrderRef(res.orderRef);
        const orderChanged = Boolean(prevOrder && data.orderRef !== prevOrder);
        if (res.refundReceipt !== undefined) data.refundReceipt = parseRefundReceipt(res.refundReceipt);
        else if (orderChanged) data.refundReceipt = '';
        if (!data.refundReceipt) data.requestedAt = 0;
        else if (res.requestedAt !== undefined) data.requestedAt = parseRequestedAt(res.requestedAt);
        else if (orderChanged || (prevReceipt && data.refundReceipt !== prevReceipt)) data.requestedAt = 0;
        if (res.refundStatus !== undefined) data.refundStatus = parseRefundStatus(res.refundStatus);
        else if (orderChanged || (prevReceipt && data.refundReceipt !== prevReceipt)) data.refundStatus = '';
        if (res.surveyDay !== undefined) data.surveyDay = parseSurveyDay(res.surveyDay);
        else if (orderChanged) data.surveyDay = null;
        data.surveyAnswered = data.orderRef ? parseSurveyAnswered(res.surveyAnswered) : [];
        surveySyncSeq += 1;
        data.needsSetup = false;
        paint();
      }
    }
    if (data) {
      data.firstJob = null;
      data.firstJobVersion = undefined;
    }
    const setupOrderRef = data?.orderRef || '';
    const sameOrderOnSave = !reqOrderRef || setupOrderRef === reqOrderRef;
    syncingReload = true;
    try {
      await reload?.();
    } catch {} finally {
      if (myEpoch === epoch) {
        syncingReload = false;
        const synced = readInfo();
        if (!synced.stamp && curStamp) {
          curStamp = '';
          wipeSession();
          if (root) paint();
        } else if (synced.stamp && synced.stamp !== myStamp) {
          switchAccount(synced);
        } else if (synced.stamp === myStamp && mySeq === reqSeq) {
          const validSetupSync = Boolean(
            reqVersion === 0 &&
            sameOrderOnSave &&
            synced.version === 1 &&
            data &&
            data.phase === 'paid' &&
            !data.needsSetup &&
            (data.orderRef || '') === setupOrderRef,
          );
          if (validSetupSync) {
            dataVersion = 1;
            attemptedVersion = 1;
            data.firstJob = setupJob;
            data.firstJobVersion = 1;
          } else {
            dataVersion = undefined;
            attemptedVersion = reqVersion;
            if (data) {
              data.firstJob = null;
              data.firstJobVersion = undefined;
              data.surveyDay = null;
              data.surveyAnswered = [];
            }
            surveySyncSeq += 1;
            invalidateGuide();
          }
          if (root) paint();
        } else if (synced.stamp === myStamp && root) {
          paint();
        }
      }
    }
  }

  async function onCheck(day) {
    if (busyAction) return;
    const cur = readInfo();
    if (!cur.active || !cur.stamp || cur.stamp !== curStamp) return;
    const item = data?.days?.find((d) => Number(d.day) === day);
    if (!item || !item.due || item.done) return;
    const key = `check-${day}`, myEpoch = epoch, myStamp = cur.stamp, reqVersion = cur.version;
    ++reqSeq;
    busyAction = key;
    syncControls(cur);
    let res;
    try {
      res = await api.run({ action: 'check', stamp: cur.stamp, version: reqVersion, day: Number(day) });
    } catch {
      res = { ok: false, code: 'CHECK_ERR' };
    }
    if (myEpoch !== epoch) return;
    busyAction = '';
    const after = readInfo();
    if (!after.active || after.stamp !== myStamp) return;
    if (!res?.ok) {
      setNote(key, 'err', mapErr('check', res?.code));
      syncControls(after);
      return;
    }
    delete notes[key];
    if (typeof res.phase === 'string') applyState({ ...res, surveyDay: res.surveyDay ?? null, surveyAnswered: res.surveyAnswered ?? [] }, after, reqVersion);
    else {
      if (res.termsVersion !== undefined) updateTermsVersion(res.termsVersion, data?.phase);
      if (res.surveyDay !== undefined && data) data.surveyDay = parseSurveyDay(res.surveyDay);
      if (res.surveyAnswered !== undefined && data) {
        data.surveyAnswered = data.orderRef ? parseSurveyAnswered(res.surveyAnswered) : [];
        surveySyncSeq += 1;
      }
      item.done = true;
      paint();
    }
  }

  function appendPracticeBox() {
    const pBox = el(doc, 'div', 'sst-box');
    pBox.appendChild(el(doc, 'strong', '', '구매 전 웹 계산기 체험'));
    pBox.appendChild(el(doc, 'p', 'sdz-note', COPY.practice_guide));
    pBox.appendChild(el(doc, 'p', 'sdz-note', COPY.flow_preview));
    pBox.appendChild(makeAction('practice', '구매 전 체험', false, () => openWeb('practice')));
    bodyEl.appendChild(pBox);
  }

  function formatRefundStatusLine(status, phase, standalone) {
    if (!status) return '';
    let step = '';
    if (status === 'received') step = '환불 진행 단계는 접수 상태입니다.';
    else if (status === 'processing') step = '환불 진행 단계는 결제사 확인 중입니다.';
    else if (status === 'review') step = '환불 진행 단계는 확인 필요 상태입니다.';
    else if (status === 'partial') step = '환불 진행 단계는 부분 취소 확인 상태입니다.';
    else if (status === 'confirmed') {
      step = phase === 'cancelled'
        ? '환불 진행 단계는 전액 취소 확인 상태입니다.'
        : '환불 진행 단계는 결제사 확인 중이며 최종 취소 상태 반영 전입니다. 재조회로 확인해 주세요.';
    }
    if (!step) return '';
    return standalone ? `${step} 실제 취소 범위와 환급 일정은 이용한 결제 수단에서 직접 확인해 주세요.` : step;
  }

  function appendReceiptBox() {
    const hasReceipt = Boolean(data?.refundReceipt);
    const statusLine = formatRefundStatusLine(data?.refundStatus, data?.phase, !hasReceipt);
    if (!hasReceipt && !statusLine) return;
    const rBox = el(doc, 'div', 'sst-box');
    if (hasReceipt) {
      rBox.appendChild(el(doc, 'strong', '', '환불 신청 접수 내역'));
      const isPartial = data.refundStatus === 'partial';
      const isHoldOrReview = data.phase !== 'cancelled' && (data.phase === 'hold' || data.refundStatus === 'review');
      const statusFact = isPartial
        ? (data.phase === 'hold'
          ? '현재 부분 취소 내역 확인이 필요해 처리가 보류되어 있습니다.'
          : '현재 일부 금액만 취소된 부분 취소 상태입니다.')
        : data.phase === 'cancelled'
          ? '현재 결제 취소가 반영되어 있습니다.'
          : data.phase === 'hold'
            ? '현재 확인이 필요해 처리가 보류되어 있습니다.'
            : data.phase === 'paid'
              ? '현재 결제 취소 반영 전입니다.'
              : '현재 결제 상태를 확인 중입니다.';
      const requestedAtText = formatRequestedAt(data.requestedAt);
      const receiptGuide = requestedAtText
        ? `접수번호 ${data.refundReceipt}, 접수 시각 ${requestedAtText} 내역을 남겨 두세요.`
        : `접수번호 ${data.refundReceipt} 내역을 남겨 두세요.`;
      let tail = '';
      if (isPartial) {
        tail = '전액 취소로 처리되지 않은 건이므로 실제 취소 범위와 환급 일정은 카드사나 이용한 결제 수단에서 직접 확인해 주세요.';
      } else if (isHoldOrReview) {
        tail = '환불 신청이 접수되어 결제 내역 확인이 필요한 상태이므로 반영 상태는 잠시 후 재조회로 확인해 주세요.';
      } else if (data.phase === 'cancelled') {
        tail = data.refundStatus === 'review'
          ? '환불 신청이 접수되어 결제 내역 확인이 필요한 상태이며 실제 취소 범위와 환불이나 입금 여부는 카드사나 이용한 결제 수단에서 직접 확인해 주세요.'
          : '실제 취소 범위와 환불이나 입금 여부는 카드사나 이용한 결제 수단에서 직접 확인해 주세요.';
      } else if (data.refundStatus === 'received') {
        tail = '신청만 접수된 단계로 아직 결제 취소가 실행되지 않았으며 확인 후 처리 상태를 반영하니 재조회로 확인해 주세요.';
      } else if (data.refundStatus === 'processing' || data.refundStatus === 'confirmed') {
        tail = '결제사 취소 확인 결과를 화면에 반영하는 중이며 카드 반영에 따른 실제 취소나 입금 여부는 카드사나 이용한 결제 수단에서 직접 확인해 주세요.';
      } else {
        tail = '결제 내역 확인 결과에 따라 취소 처리 상태를 반영하며 실제 취소나 입금 여부는 카드사나 이용한 결제 수단에서 직접 확인해 주세요.';
      }
      rBox.appendChild(
        el(
          doc,
          'p',
          'sdz-note',
          `환불 신청이 접수되었습니다. ${receiptGuide} ${statusFact} ${tail}`,
        ),
      );
    } else {
      rBox.appendChild(el(doc, 'strong', '', '환불 진행 상태'));
    }
    if (statusLine) {
      const stLine = el(doc, 'p', 'sdz-note', statusLine);
      stLine.setAttribute('data-refund-status', data.refundStatus);
      rBox.appendChild(stLine);
    }
    bodyEl.appendChild(rBox);
  }

  function finishPaint(info) {
    outcome.mountSurvey(bodyEl);
    eraseDesk.mount(bodyEl);
    care.mount(bodyEl);
    syncControls(info);
  }

  function paint() {
    if (!root || !bodyEl) return;
    ensurePersistentControls();
    const info = readInfo();
    if (
      info.stamp &&
      data &&
      data.phase === 'pending' &&
      paintedPhase === 'pending' &&
      paintedTest === Boolean(data.test) &&
      paintedReceipt === (data.refundReceipt || '') &&
      paintedRequestedAt === (data.requestedAt || 0) &&
      paintedRefundStatus === (data.refundStatus || '') &&
      pendingNoteEl &&
      btns.state &&
      btns.terms &&
      btns.order
    ) {
      badgeEl.textContent = BADGES.pending;
      pendingNoteEl.textContent = pollHalted ? '자동 확인을 멈췄습니다. 직접 재조회를 눌러 상태를 확인해 주세요.' : COPY.requery;
      consentBox.checked = consent;
      syncFeedbacks();
      syncControls(info);
      return;
    }
    paintedPhase = '';
    paintedTest = false;
    paintedReceipt = '';
    paintedRequestedAt = 0;
    paintedRefundStatus = '';
    oppMounted = false;
    pendingNoteEl = null;
    guideArea = null;
    btns = {};
    fbs = {};
    clearNode(bodyEl);
    titleEl.textContent = data && data.phase !== 'closed' ? '솔리오 AI 업무 환경 세팅' : '유료 맞춤 설정';

    if (!info.stamp) {
      setupImport.reset();
      eraseDesk.reset();
      opp.dispose();
      care.reset();
      outcome.reset();
      badgeEl.textContent = '연결 대기';
      bodyEl.appendChild(el(doc, 'p', 'sdz-note', `로그인한 사업 정보 연결 후 세팅 상태를 확인합니다. ${COPY.below}`));
      return;
    }

    if (data?.test) bodyEl.appendChild(el(doc, 'div', 'sst-test', COPY.test_only));

    if (!data) {
      badgeEl.textContent = loadErr ? '조회 필요' : '상태 확인 중';
      bodyEl.appendChild(loadErr
        ? makeAction('state', '재조회', true, () => fetchState(true))
        : el(doc, 'p', 'sdz-note', '맞춤 설정 상태를 확인하고 있습니다.'));
      bodyEl.appendChild(el(doc, 'p', 'sdz-note', `${COPY.preserve} ${COPY.below}`));
      bodyEl.appendChild(makeAction('consult', '유료 맞춤 설정 상담', false, () => openWeb('consult')));
      finishPaint(info);
      return;
    }

    const p = data.phase;
    badgeEl.textContent = p === 'paid' && data.needsSetup
      ? '구입 완료, 초기 설정 필요'
      : p === 'cancelled' && data.refundStatus === 'partial'
        ? '부분 취소됨'
        : (BADGES[p] || '상태 확인');
    appendReceiptBox();

    if (p === 'closed') {
      bodyEl.appendChild(el(doc, 'p', 'sdz-note', COPY.sales_closed));
      bodyEl.appendChild(makeAction('consult', '유료 맞춤 설정 상담', true, () => openWeb('consult')));
      outcome.mountTrial(bodyEl);
      finishPaint(info);
      return;
    }

    if (p === 'offer' || p === 'pending' || p === 'failed') {
      if (p === 'offer') {
        outcome.mountTrial(bodyEl);
        appendPracticeBox();
      }
      if (p === 'pending') {
        const pBox = el(doc, 'div', 'sst-box');
        pendingNoteEl = el(doc, 'p', 'sdz-note', pollHalted ? '자동 확인을 멈췄습니다. 직접 재조회를 눌러 상태를 확인해 주세요.' : COPY.requery);
        pBox.appendChild(pendingNoteEl);
        pBox.appendChild(makeAction('state', '재조회', true, () => fetchState(true)));
        bodyEl.appendChild(pBox);
      } else if (p === 'failed') {
        bodyEl.appendChild(el(doc, 'div', 'sst-box', COPY.declined));
      }
      const spec = el(doc, 'div', 'sst-box');
      spec.appendChild(el(doc, 'p', 'sdz-note', COPY.product));
      spec.appendChild(el(doc, 'p', 'sdz-note', `제공 범위: ${COPY.scope}`));
      spec.appendChild(el(doc, 'p', 'sdz-note', `제외 항목: ${COPY.excluded}`));
      spec.appendChild(el(doc, 'p', 'sdz-note', `${COPY.preserve} ${COPY.below} ${COPY.account}`));
      spec.appendChild(makeAction('terms', '이용, 취소, 환불 안내', false, onTerms));
      bodyEl.appendChild(spec);

      const ord = el(doc, 'div', 'sst-box');
      consentBox.checked = consent;
      ord.appendChild(consentRow);
      const ordLabel = p === 'pending' ? '결제창 다시 열기' : p === 'failed' ? '결제 다시 시도' : '490,000원 결제 신청';
      ord.appendChild(makeAction('order', ordLabel, p !== 'pending', () => onOrder(false)));
      if (p !== 'pending') {
        ord.appendChild(makeAction('state', '재조회', false, () => fetchState(true)));
      }
      bodyEl.appendChild(ord);
      paintedPhase = p;
      paintedTest = Boolean(data.test);
      paintedReceipt = data.refundReceipt || '';
      paintedRequestedAt = data.requestedAt || 0;
      paintedRefundStatus = data.refundStatus || '';
      finishPaint(info);
      return;
    }

    if (p === 'hold') {
      const box = el(doc, 'div', 'sst-box');
      box.appendChild(el(doc, 'p', 'sdz-note', `${COPY.delayed} 보류 상태에서는 재결제를 지원하지 않으므로 재조회로 상태를 확인해 주세요.`));
      box.appendChild(el(doc, 'p', 'sdz-note', COPY.hold_detail));
      box.appendChild(makeAction('state', '재조회', true, () => fetchState(true)));
      box.appendChild(makeAction('terms', '이용, 취소, 환불 안내', false, onTerms));
      bodyEl.appendChild(box);
      bodyEl.appendChild(el(doc, 'p', 'sdz-note', `${COPY.preserve} ${COPY.below}`));
      finishPaint(info);
      return;
    }

    if (p === 'cancelled') {
      const allowReorder = data.refundStatus !== 'partial' && canReorderNow(data);
      const box = el(doc, 'div', 'sst-box');
      if (allowReorder) {
        box.appendChild(el(doc, 'p', 'sdz-note', COPY.reorder_guide));
      } else {
        box.appendChild(
          el(
            doc,
            'p',
            'sdz-note',
            data.refundStatus === 'partial'
              ? '일부 금액만 취소된 부분 취소 상태입니다.'
              : COPY.canceled_fact,
          ),
        );
        const hasFullCancelRef = Boolean(data.refundStatus !== 'partial' && data.canReorder === true && parseOrderRef(data.orderRef));
        box.appendChild(
          el(
            doc,
            'p',
            'sdz-note',
            hasFullCancelRef
              ? '현재 판매가 닫혀 있거나 최신 약관 기준을 확인하지 못해 재구매가 잠겨 있습니다. 재조회로 최신 상태를 확인해 주세요.'
              : COPY.reorder_blocked,
          ),
        );
      }
      box.appendChild(makeAction('terms', '이용, 취소, 환불 안내', false, onTerms));
      box.appendChild(makeAction('state', '재조회', !allowReorder, () => fetchState(true)));
      bodyEl.appendChild(box);
      if (allowReorder) {
        const rOrd = el(doc, 'div', 'sst-box');
        reorderConsentBox.checked = reorderConsent;
        rOrd.appendChild(reorderConsentRow);
        rOrd.appendChild(makeAction('reorder', '490,000원 재구매', true, () => onOrder(true)));
        bodyEl.appendChild(rOrd);
      }
      bodyEl.appendChild(el(doc, 'p', 'sdz-note', `${COPY.preserve} ${COPY.below}`));
      finishPaint(info);
      return;
    }

    if (p === 'paid') {
      bodyEl.appendChild(el(doc, 'p', 'sdz-note', COPY.completed));
      outcome.mountPaid(bodyEl);
      if (!data.needsSetup && canUseOpp(info)) {
        painting = true;
        const oppNode = opp.render();
        painting = false;
        if (oppNode) {
          bodyEl.appendChild(oppNode);
          oppMounted = true;
        }
      } else {
        opp.dispose();
        oppMounted = false;
      }
      const gBox = el(doc, 'div', 'sst-box');
      gBox.appendChild(el(doc, 'strong', '', '맞춤 업무 지침 및 준비 목록'));
      gBox.appendChild(el(doc, 'p', 'sdz-note', COPY.aftercare));
      guideArea = el(doc, 'textarea', 'sdz-input sst-guide');
      guideArea.setAttribute?.('aria-label', '맞춤 업무 지침 및 준비 목록');
      guideArea.readOnly = true;
      guideArea.rows = 7;
      guideArea.placeholder = '초기 설정 완료 또는 재조회 후 맞춤 업무 지침이 표시됩니다.';
      guideArea.textContent = data.guide;
      guideArea.value = data.guide;
      gBox.appendChild(guideArea);
      gBox.appendChild(makeAction('copy', '업무 지침 복사', false, onCopy));
      gBox.appendChild(
        makeAction('state', '재조회', false, () => {
          const canStart = !busyAction && !polling && !syncingReload;
          const res = fetchState(true);
          if (canStart) {
            care.invalidateReport();
            Promise.resolve(res).finally(() => care.sync());
          }
          return res;
        }),
      );
      gBox.appendChild(makeAction('terms', '이용, 취소, 환불 안내', false, onTerms));
      bodyEl.appendChild(gBox);

      if (data.needsSetup) {
        const sIntro = el(doc, 'div', 'sst-box');
        sIntro.appendChild(el(doc, 'p', 'sdz-note', `${COPY.setup_intro} ${COPY.reuse_flow}`));
        bodyEl.appendChild(sIntro);
        setupImport.mount(bodyEl);
        const oldAct = setupBox.querySelector?.('.sst-setup-act');
        if (oldAct) setupBox.removeChild(oldAct);
        const act = makeAction('setup', '초기 사업 정보 확정', true, onSetup);
        act.className = 'sst-act sst-setup-act';
        setupBox.appendChild(act);
        bodyEl.appendChild(setupBox);
      } else {
        setupImport.detach();
        const pInfo = el(doc, 'div', 'sst-box');
        pInfo.appendChild(el(doc, 'p', 'sdz-note', `${COPY.preserve} 기존 사업 정보를 그대로 사용하며, 정보 수정은 바로 아래 원래 편집 화면에서 진행해 주세요. ${COPY.below}`));
        pInfo.appendChild(el(doc, 'p', 'sdz-note', COPY.reuse_flow));
        bodyEl.appendChild(pInfo);
      }

      const dBox = el(doc, 'div', 'sst-box');
      dBox.appendChild(el(doc, 'strong', '', '첫날, 7일, 30일 셀프 점검'));
      data.days.forEach((d) => {
        const num = Number(d.day);
        const label = num === 0 ? '첫날' : `${num}일`;
        const row = el(doc, 'div', 'sst-row');
        const status = d.done ? '점검 완료' : d.due ? '점검 가능' : '예정일 대기';
        const when = d.date ? ` (${d.date})` : '';
        row.appendChild(el(doc, 'span', '', `${label} 점검${when} ${status}`));
        dBox.appendChild(row);
        if (d.due && !d.done) {
          dBox.appendChild(makeAction(`check-${num}`, `${label} 점검 완료`, false, () => onCheck(num)));
        }
      });
      bodyEl.appendChild(dBox);

      if (!data.refundReceipt && parseOrderRef(data.orderRef)) {
        const rfBox = el(doc, 'div', 'sst-box');
        rfBox.appendChild(el(doc, 'strong', '', '환불 신청 접수'));
        rfBox.appendChild(el(doc, 'p', 'sdz-note', COPY.refund_ask));
        refundConsentBox.checked = refundConsent;
        rfBox.appendChild(refundConsentRow);
        rfBox.appendChild(makeAction('refund', '환불 신청 접수', false, onRefund));
        bodyEl.appendChild(rfBox);
      }

      bodyEl.appendChild(el(doc, 'p', 'sdz-note', `${COPY.account} ${COPY.below}`));
      finishPaint(info);
    }
  }

  function wipeSession() {
    lastErrKey = '';
    surveySyncSeq += 1;
    setupImport.reset();
    eraseDesk.reset();
    outcome.reset();
    opp.dispose();
    care.reset();
    oppMounted = false;
    stopPoll();
    epoch += 1;
    reqSeq += 1;
    busyAction = '';
    polling = false;
    pollCount = 0;
    pollHalted = false;
    fetched = false;
    syncingReload = false;
    retryPending = false;
    data = null;
    dataVersion = undefined;
    attemptedVersion = undefined;
    loadErr = '';
    clearOrderConsent();
    clearRefundConsent(true);
    clearReorderConsent(true);
    termsVersion = '';
    termsNotice = '';
    paintedPhase = '';
    paintedTest = false;
    paintedReceipt = '';
    paintedRequestedAt = 0;
    paintedRefundStatus = '';
    pendingNoteEl = null;
    notes = {};
    if (consentBox) consentBox.disabled = false;
    if (refundConsentBox) refundConsentBox.disabled = false;
    if (reorderConsentBox) reorderConsentBox.disabled = false;
    Object.values(inputs).forEach((inp) => {
      inp.value = '';
      inp.disabled = false;
    });
    if (guideArea) {
      guideArea.value = '';
      guideArea.textContent = '';
      guideArea = null;
    }
  }

  function reset() {
    curStamp = '';
    wipeSession();
    if (bodyEl) clearNode(bodyEl);
    root = null;
    titleEl = null;
    badgeEl = null;
    bodyEl = null;
    btns = {};
    fbs = {};
  }

  function render() {
    ensureStyle();
    if (!root) {
      root = el(doc, 'details', 'sdz-tool');
      root.id = 'solio-starter';
      ['click', 'input', 'change'].forEach((ev) => {
        root.addEventListener(ev, (e) => e.stopPropagation());
      });
      const sum = el(doc, 'summary');
      titleEl = el(doc, 'span', '', '유료 맞춤 설정');
      sum.appendChild(titleEl);
      badgeEl = el(doc, 'span', 'sst-badge', '상태 확인 중');
      sum.appendChild(badgeEl);
      bodyEl = el(doc, 'div', 'sst-body');
      root.appendChild(sum);
      root.appendChild(bodyEl);
    }

    const info = readInfo();
    if (!info.stamp) {
      if (curStamp || busyAction || pollTimer !== null) {
        curStamp = '';
        wipeSession();
      }
      paint();
      return root;
    }

    if (info.stamp !== curStamp) {
      switchAccount(info);
      return root;
    }

    if (!info.active) {
      stopPoll();
      syncControls(info);
      return root;
    }

    if (syncingReload) {
      syncControls(info);
      return root;
    }
    if (!fetched) {
      fetchState(false);
    } else if (data && info.version !== dataVersion) {
      invalidateGuide();
      if (!busyAction && !polling && info.version !== attemptedVersion) {
        fetchState(false);
      }
    } else if (data?.phase === 'pending' && pollTimer === null && !pollHalted && !busyAction && !polling) {
      schedulePoll();
    }

    syncControls(info);
    return root;
  }

  function sync() {
    if (!root) return;
    const info = readInfo();
    if (!info.stamp) {
      if (curStamp || busyAction || pollTimer !== null) {
        curStamp = '';
        wipeSession();
        paint();
      }
      return;
    }
    if (info.stamp !== curStamp) {
      switchAccount(info);
      return;
    }
    if (!info.active) {
      stopPoll();
      syncControls(info);
      return;
    }
    if (!syncingReload) {
      if (!fetched) {
        if (!busyAction && !polling) fetchState(false);
      } else if (data && info.version !== dataVersion) {
        invalidateGuide();
        if (!busyAction && !polling && info.version !== attemptedVersion) {
          fetchState(false);
        }
      } else if (data?.phase === 'pending' && pollTimer === null && !pollHalted && !busyAction && !polling) {
        schedulePoll();
      }
    }
    syncControls(info);
  }

  return { render, sync, reset, dispose: reset, hasUnsaved: () => Boolean(opp?.hasUnsaved?.()) };
}
