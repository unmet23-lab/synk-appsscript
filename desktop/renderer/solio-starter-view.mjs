import { createOpportunity } from './solio-opportunity-view.mjs';

const COPY = {
  product: '솔리오 AI 업무 환경 세팅은 한 번 490,000원이며 월 결제가 없습니다. 로그인한 사업 정보 화면에서 바로 신청할 수 있습니다.',
  scope: '업종과 상품에 맞춘 5가지 사업 정보 초기 설정, 최근 공고 일부 확인과 손익 계산, 신청 초안과 기기 내 저장, 공고 검토용 맞춤 업무 지침과 준비 목록을 제공합니다. 다시 쓸 수 있는 업무 자료 복사와 첫날, 7일, 30일 방문 시 셀프 점검도 포함됩니다.',
  preserve: '기존 무료 정보와 공고 대조 기능, 독자 혜택은 그대로 유지됩니다. 기존에 입력한 정보는 덮어쓰지 않습니다.',
  account: '기기별 정보는 이 PC에만 저장되고 결제는 로그인한 계정에 연결됩니다.',
  excluded: '자동 접수, 심사 결과 보장, 외부 AI 사용료, 별도 연동 작업, 지속 대행은 제공하지 않습니다.',
  sales_closed: '가맹 완료 전까지 실제 판매가 중지되어 있습니다. 정식 판매가 열리면 이 화면에서 결제할 수 있습니다.',
  test_only: '테스트 전용 화면입니다. 실제 결제는 이루어지지 않습니다.',
  consent: '결제 전 제공 범위와 이용, 취소, 환불 안내를 모두 확인했으며 이에 동의합니다.',
  delayed: '결제 연결이 지연되고 있습니다. 잠시 후 다시 확인해 주세요.',
  declined: '결제가 거절되었습니다. 결제 수단을 확인한 뒤 다시 시도해 주세요.',
  checked: '결제 상태 점검이 완료되었습니다. 화면 안내에 따라 진행해 주세요.',
  canceled_fact: '이미 취소된 결제입니다. 현재 화면에서는 취소 후 새 신청을 지원하지 않습니다.',
  completed: '솔리오 AI 업무 환경 세팅 구입이 완료되었습니다. 사업 정보 화면에서 세팅 자료를 확인해 주세요.',
  requery: '결제 결과가 바로 보이지 않으면 재조회를 눌러 최신 상태를 확인해 주세요.',
  aftercare: '업무 지침과 준비 목록은 앱에서 텍스트로 복사해 다시 쓸 수 있습니다. 적용 후 첫날, 7일, 30일 셀프 점검으로 사후 관리를 이어가 주세요.',
  below: '무료 공고 대조와 기존 사업 정보 편집 기능은 바로 아래에서 그대로 이용할 수 있습니다.',
};

const CSS = `#solio-starter{--st-bg:#ffffff;--st-sub:#f7f8fa;--st-bd:#d0d5dd;--st-fg:#111827;--st-mu:#4b5563;--st-ac:#0f172a;--st-er:#b42318;--st-ok:#067647;box-sizing:border-box;width:100%;margin:0 0 12px;border:1px solid var(--st-bd);border-radius:0;background:var(--st-bg);color:var(--st-fg);font-size:13px;line-height:1.55}
@media (prefers-color-scheme:dark){#solio-starter{--st-bg:#14171c;--st-sub:#1b2028;--st-bd:#2e3642;--st-fg:#f3f4f6;--st-mu:#9ca3af;--st-ac:#e5e7eb;--st-er:#f97066;--st-ok:#47cd89}}
:is([data-theme="dark"],[data-color-mode="dark"],.dark,.theme-dark) #solio-starter{--st-bg:#14171c;--st-sub:#1b2028;--st-bd:#2e3642;--st-fg:#f3f4f6;--st-mu:#9ca3af;--st-ac:#e5e7eb;--st-er:#f97066;--st-ok:#47cd89}
:is([data-theme="light"],[data-color-mode="light"],.light,.theme-light) #solio-starter{--st-bg:#ffffff;--st-sub:#f7f8fa;--st-bd:#d0d5dd;--st-fg:#111827;--st-mu:#4b5563;--st-ac:#0f172a;--st-er:#b42318;--st-ok:#067647}
#solio-starter *,#solio-starter *::before,#solio-starter *::after{box-sizing:border-box;border-radius:0}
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
#portal-entry .room-design #solio-starter{--st-bg:#ffffff;--st-sub:#f7f8fa;--st-bd:#d0d5dd;--st-fg:#111827;--st-mu:#4b5563;--st-ac:#0f172a;--st-er:#b42318;--st-ok:#067647;color-scheme:light;display:block;align-self:stretch;box-sizing:border-box;width:100%;max-width:100%;min-width:0;margin:0 0 12px;padding:0;border:1px solid var(--st-bd);border-radius:0;background:var(--st-bg);color:var(--st-fg);font-size:13px;line-height:1.55}
@media (prefers-color-scheme:dark){#portal-entry .room-design #solio-starter{--st-bg:#14171c;--st-sub:#1b2028;--st-bd:#2e3642;--st-fg:#f3f4f6;--st-mu:#9ca3af;--st-ac:#e5e7eb;--st-er:#f97066;--st-ok:#47cd89;color-scheme:dark}}
#portal-entry .room-design #solio-starter:is([data-theme="dark"],[data-theme="dark"] *,[data-color-mode="dark"],[data-color-mode="dark"] *,.dark,.dark *,.theme-dark,.theme-dark *){--st-bg:#14171c;--st-sub:#1b2028;--st-bd:#2e3642;--st-fg:#f3f4f6;--st-mu:#9ca3af;--st-ac:#e5e7eb;--st-er:#f97066;--st-ok:#47cd89;color-scheme:dark}
#portal-entry .room-design #solio-starter:is([data-theme="light"],[data-theme="light"] *,[data-color-mode="light"],[data-color-mode="light"] *,.light,.light *,.theme-light,.theme-light *){--st-bg:#ffffff;--st-sub:#f7f8fa;--st-bd:#d0d5dd;--st-fg:#111827;--st-mu:#4b5563;--st-ac:#0f172a;--st-er:#b42318;--st-ok:#067647;color-scheme:light}
#portal-entry .room-design #solio-starter *,#portal-entry .room-design #solio-starter *::before,#portal-entry .room-design #solio-starter *::after{box-sizing:border-box;border-radius:0}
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
#portal-entry .room-design #solio-starter .sdz-btn.sdz-main{min-height:38px;padding:8px 18px;background:var(--st-ac);border-color:var(--st-ac);color:var(--st-bg);-webkit-text-fill-color:var(--st-bg)}
#portal-entry .room-design #solio-starter .sdz-btn.sdz-main:hover:not(:disabled),#portal-entry .room-design #solio-starter .sdz-btn.sdz-main:active:not(:disabled){background:var(--st-fg);border-color:var(--st-fg);color:var(--st-bg);-webkit-text-fill-color:var(--st-bg)}
#portal-entry .room-design #solio-starter :is(.sdz-btn,.sdz-btn.sdz-main):disabled{background:var(--st-sub);border-color:var(--st-bd);color:var(--st-mu);-webkit-text-fill-color:var(--st-mu);opacity:1;cursor:not-allowed}
#portal-entry .room-design #solio-starter :is(button,.sdz-btn,.sdz-input,.sdz-select,input,textarea):focus-visible{outline:2px solid var(--st-ac);outline-offset:1px;border-color:var(--st-ac)}
#portal-entry .room-design #solio-starter>summary:focus-visible{outline:2px solid var(--st-ac);outline-offset:-2px}`;

const FIELDS = [
  ['brand', '상호 또는 브랜드명', '1~64자 입력'],
  ['industry', '업종', '1~64자 입력'],
  ['product', '대표 상품 또는 서비스', '1~64자 입력'],
  ['price', '대표 가격(원)', '1~1000000000 정수'],
  ['target', '주요 고객층', '1~64자 입력'],
];

const BADGES = {
  closed: '판매 준비 중',
  offer: '신청 가능 490,000원',
  pending: '결제 확인 중',
  failed: '결제 재시도 가능',
  hold: '결제 확인 보류',
  cancelled: '결제 취소됨',
  paid: '구입 완료, 업무 지침 제공',
};

const TERMS_RE = /^starter-v[1-9][0-9]{0,5}$/;

function parseTermsVersion(raw) {
  return typeof raw === 'string' && TERMS_RE.test(raw) ? raw : '';
}

function mapErr(kind, raw) {
  const c = String(raw || '').toLowerCase();
  if (/closed|disabled/.test(c)) return COPY.sales_closed;
  if (kind !== 'terms' && /consent|terms/.test(c)) return '결제 전 안내 확인과 동의가 필요합니다. 동의란에 체크한 뒤 다시 진행해 주세요.';
  if (kind !== 'terms' && kind !== 'setup' && kind !== 'check' && /declin|reject|card|fail/.test(c)) return COPY.declined;
  if (/cancel/.test(c)) return COPY.canceled_fact;
  if (/hold|block|review/.test(c)) return '결제 확인이 보류되었습니다. 추가 결제를 멈추고 잠시 후 재조회로 상태를 확인해 주세요.';
  if (/version|conflict|stale|exist|already/.test(c)) return '화면 정보가 갱신되었습니다. 재조회를 눌러 최신 상태를 불러온 뒤 다시 진행해 주세요.';
  if (/auth|login|session|stamp/.test(c)) return '로그인 연결을 다시 확인해야 합니다. 사업 정보 화면을 새로 불러온 뒤 다시 시도해 주세요.';
  if (/delay|timeout|net/.test(c)) return COPY.delayed;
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

  let root = null, badgeEl = null, bodyEl = null, consentRow = null, consentBox = null;
  let setupBox = null, setupLockNote = null, guideArea = null, pendingNoteEl = null;
  let curStamp = '', dataVersion = undefined, attemptedVersion = undefined, data = null, loadErr = '';
  let epoch = 0, reqSeq = 0, busyAction = '', polling = false, pollTimer = null, pollCount = 0, pollHalted = false;
  let fetched = false, syncingReload = false, retryPending = false, busySyncQueued = false, consent = false, termsVersion = '', termsNotice = '';
  let paintedPhase = '', paintedTest = false, oppMounted = false, painting = false;
  let notes = {}, btns = {}, fbs = {}, inputs = {};

  const readInfo = () => (typeof get === 'function' ? get() || {} : {});
  const canUseOpp = (info = readInfo()) => Boolean(info.stamp && info.stamp === curStamp && data?.phase === 'paid' && !data?.needsSetup && (syncingReload || info.version === dataVersion));
  const opp = createOpportunity({
    doc,
    api,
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

  function syncControls(info = readInfo()) {
    const locked = Boolean(busyAction);
    const orderLocked = locked || !parseTermsVersion(termsVersion);
    Object.keys(btns).forEach((k) => {
      if (btns[k]) btns[k].disabled = k === 'order' ? orderLocked : locked;
    });
    if (consentBox) consentBox.disabled = locked;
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
      applyState(res, after, reqVersion);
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
    opp.dispose();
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

  function updateTermsVersion(raw, phaseHint) {
    const next = parseTermsVersion(raw);
    const prev = termsVersion;
    const orderable = ['offer', 'pending', 'failed'].includes(phaseHint);
    termsVersion = next;
    if (!next) {
      consent = false;
      if (consentBox) consentBox.checked = false;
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
      consent = false;
      if (consentBox) consentBox.checked = false;
      if (termsNotice === 'missing') {
        delete notes.order;
        termsNotice = '';
      }
      return;
    }
    if (prev !== next) {
      consent = false;
      if (consentBox) consentBox.checked = false;
      if (orderable) {
        termsNotice = 'changed';
        notes.order = {
          tone: 'err',
          text: '이용, 취소, 환불 안내 기준이 변경되어 동의가 해제되었습니다. 최신 안내를 확인한 뒤 다시 동의해 주세요.',
        };
      }
    }
  }

  function applyState(res, info, reqVersion = info.version, keepRetry = false) {
    const prevPhase = data?.phase;
    const staleVersion = reqVersion !== info.version;
    const holdFailed = res.phase === 'failed' && retryPending && (!pollHalted || pollCount < 30);
    if (!keepRetry && !holdFailed) retryPending = false;
    const nextPhase = holdFailed ? 'pending' : res.phase;
    updateTermsVersion(res.termsVersion, nextPhase);
    data = {
      phase: nextPhase,
      test: Boolean(res.test),
      days: Array.isArray(res.days) ? res.days : [],
      guide: !staleVersion && typeof res.guide === 'string' ? res.guide : '',
      needsSetup: Boolean(res.needsSetup),
    };
    dataVersion = reqVersion;
    if (!staleVersion) attemptedVersion = info.version;
    loadErr = '';
    if (data.phase !== 'pending') {
      stopPoll();
      pollCount = 0;
      pollHalted = false;
    }
    if (data.phase !== 'paid' || data.needsSetup || staleVersion) opp.dispose();
    if (root && data.phase === 'paid' && prevPhase !== 'paid') root.open = true;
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
      setNote('state', 'err', msg);
      paint();
      return;
    }
    if (manual) notes.state = { tone: 'ok', text: COPY.checked };
    else delete notes.state;
    applyState(res, after, reqVersion);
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
    const canOrder = ['offer', 'pending', 'failed'].includes(nextPhase);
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
    if (typeof res.phase === 'string') applyState(res, after, reqVersion);
    else {
      updateTermsVersion(res.termsVersion, nextPhase);
      paint();
    }
  }

  async function onOrder() {
    if (busyAction) return;
    const cur = readInfo();
    if (!cur.active || !cur.stamp || cur.stamp !== curStamp) return;
    if (!data || !['offer', 'pending', 'failed'].includes(data.phase)) return;
    const activeTerms = parseTermsVersion(termsVersion);
    if (!activeTerms) {
      termsNotice = 'missing';
      setNote('order', 'err', '결제 전 안내 기준을 확인하지 못해 신청이 잠겼습니다. 최신 상태를 다시 조회합니다.');
      syncControls(cur);
      await fetchState(false);
      return;
    }
    const agreed = Boolean(consentBox ? consentBox.checked : consent);
    if (!agreed) {
      setNote('order', 'err', '결제 전 제공 범위와 이용, 취소, 환불 안내 동의란에 먼저 체크한 뒤 다시 눌러 주세요.');
      return;
    }
    const myEpoch = epoch, myStamp = cur.stamp, reqVersion = cur.version;
    ++reqSeq;
    busyAction = 'order';
    syncControls(cur);
    let res;
    try {
      res = await api.run({
        action: 'order',
        stamp: cur.stamp,
        version: reqVersion,
        consent: true,
        termsVersion: activeTerms,
      });
    } catch {
      res = { ok: false, code: 'ORDER_ERR' };
    }
    if (myEpoch !== epoch) return;
    busyAction = '';
    const after = readInfo();
    if (!after.active || after.stamp !== myStamp) {
      stopPoll();
      return;
    }
    if (!res?.ok) {
      const prevTerms = termsVersion;
      const errTerms = parseTermsVersion(res?.termsVersion);
      if (errTerms) updateTermsVersion(errTerms, data?.phase);
      if (!(errTerms && prevTerms && prevTerms !== errTerms)) {
        setNote('order', 'err', mapErr('order', res?.code));
      } else {
        paint();
      }
      syncControls(after);
      return;
    }
    consent = false;
    if (consentBox) consentBox.checked = false;
    termsNotice = '';
    delete notes.order;
    const prevPhase = data?.phase;
    const rawPhase = typeof res.phase === 'string' ? res.phase : prevPhase;
    const reopened = !rawPhase || ['offer', 'pending', 'failed'].includes(rawPhase);
    if (reopened) {
      retryPending = Boolean(retryPending || prevPhase === 'failed' || res.phase === 'failed');
      pollCount = 0;
      pollHalted = false;
      if (typeof res.phase === 'string') {
        applyState({ ...res, phase: 'pending' }, after, reqVersion, retryPending);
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
        wipeSession();
        curStamp = after.stamp;
        paint();
        if (after.active) fetchState(false);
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
          wipeSession();
          curStamp = fin.stamp;
          paint();
          if (fin.active) fetchState(false);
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
    const myEpoch = epoch, myStamp = cur.stamp, reqVersion = cur.version;
    ++reqSeq;
    busyAction = 'setup';
    syncControls(cur);
    let res;
    try {
      res = await api.run({ action: 'setup', stamp: cur.stamp, version: reqVersion, profile });
    } catch {
      res = { ok: false, code: 'SETUP_ERR' };
    }
    if (myEpoch !== epoch) return;
    busyAction = '';
    const after = readInfo();
    if (!after.active || after.stamp !== myStamp) return;
    if (!res?.ok) {
      setNote('setup', 'err', mapErr('setup', res?.code));
      syncControls(after);
      return;
    }
    delete notes.setup;
    syncingReload = true;
    Object.values(inputs).forEach((inp) => { inp.value = ''; });
    if (typeof res.phase === 'string') applyState({ ...res, needsSetup: Boolean(res.needsSetup) }, after, reqVersion);
    else {
      updateTermsVersion(res.termsVersion, data?.phase);
      if (data) {
        data.needsSetup = false;
        paint();
      }
    }
    syncingReload = true;
    try {
      await reload?.();
    } catch {} finally {
      if (myEpoch === epoch) {
        syncingReload = false;
        const synced = readInfo();
        if (synced.stamp === myStamp) {
          if (dataVersion !== synced.version) opp.dispose();
          dataVersion = synced.version;
          attemptedVersion = synced.version;
          if (root && data?.phase === 'paid' && !data.needsSetup) paint();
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
    if (typeof res.phase === 'string') applyState(res, after, reqVersion);
    else {
      updateTermsVersion(res.termsVersion, data?.phase);
      item.done = true;
      paint();
    }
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
    oppMounted = false;
    pendingNoteEl = null;
    guideArea = null;
    btns = {};
    fbs = {};
    clearNode(bodyEl);

    if (!info.stamp) {
      opp.dispose();
      badgeEl.textContent = '연결 대기';
      bodyEl.appendChild(el(doc, 'p', 'sdz-note', `로그인한 사업 정보 연결 후 세팅 상태를 확인합니다. ${COPY.below}`));
      return;
    }

    if (data?.test) bodyEl.appendChild(el(doc, 'div', 'sst-test', COPY.test_only));

    if (!data) {
      badgeEl.textContent = loadErr ? '조회 필요' : '상태 확인 중';
      bodyEl.appendChild(el(doc, 'p', 'sdz-note', loadErr || '솔리오 AI 업무 환경 세팅 상태를 확인하고 있습니다.'));
      bodyEl.appendChild(el(doc, 'p', 'sdz-note', `${COPY.preserve} ${COPY.below}`));
      if (loadErr) bodyEl.appendChild(makeAction('state', '재조회', true, () => fetchState(true)));
      syncControls(info);
      return;
    }

    const p = data.phase;
    badgeEl.textContent = p === 'paid' && data.needsSetup ? '구입 완료, 초기 설정 필요' : (BADGES[p] || '상태 확인');

    if (p === 'closed') {
      bodyEl.appendChild(el(doc, 'p', 'sdz-note', COPY.sales_closed));
      bodyEl.appendChild(el(doc, 'p', 'sdz-note', `${COPY.preserve} ${COPY.below}`));
      return;
    }

    if (p === 'offer' || p === 'pending' || p === 'failed') {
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
      ord.appendChild(makeAction('order', ordLabel, p !== 'pending', onOrder));
      if (p !== 'pending') {
        ord.appendChild(makeAction('state', '재조회', false, () => fetchState(true)));
      }
      bodyEl.appendChild(ord);
      paintedPhase = p;
      paintedTest = Boolean(data.test);
      syncControls(info);
      return;
    }

    if (p === 'hold') {
      const box = el(doc, 'div', 'sst-box');
      box.appendChild(el(doc, 'p', 'sdz-note', `${COPY.delayed} 보류 상태에서는 재결제를 지원하지 않으므로 재조회로 상태를 확인해 주세요.`));
      box.appendChild(makeAction('state', '재조회', true, () => fetchState(true)));
      box.appendChild(makeAction('terms', '이용, 취소, 환불 안내', false, onTerms));
      bodyEl.appendChild(box);
      bodyEl.appendChild(el(doc, 'p', 'sdz-note', `${COPY.preserve} ${COPY.below}`));
      syncControls(info);
      return;
    }

    if (p === 'cancelled') {
      const box = el(doc, 'div', 'sst-box');
      box.appendChild(el(doc, 'p', 'sdz-note', COPY.canceled_fact));
      box.appendChild(makeAction('terms', '이용, 취소, 환불 안내', false, onTerms));
      bodyEl.appendChild(box);
      bodyEl.appendChild(el(doc, 'p', 'sdz-note', `${COPY.preserve} ${COPY.below}`));
      syncControls(info);
      return;
    }

    if (p === 'paid') {
      bodyEl.appendChild(el(doc, 'p', 'sdz-note', COPY.completed));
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
      guideArea.readOnly = true;
      guideArea.rows = 7;
      guideArea.placeholder = '초기 설정 완료 또는 재조회 후 맞춤 업무 지침이 표시됩니다.';
      guideArea.textContent = data.guide;
      guideArea.value = data.guide;
      gBox.appendChild(guideArea);
      gBox.appendChild(makeAction('copy', '업무 지침 복사', false, onCopy));
      gBox.appendChild(makeAction('state', '재조회', false, () => fetchState(true)));
      gBox.appendChild(makeAction('terms', '이용, 취소, 환불 안내', false, onTerms));
      bodyEl.appendChild(gBox);

      if (data.needsSetup) {
        const oldAct = setupBox.querySelector?.('.sst-setup-act');
        if (oldAct) setupBox.removeChild(oldAct);
        const act = makeAction('setup', '초기 사업 정보 확정', true, onSetup);
        act.className = 'sst-act sst-setup-act';
        setupBox.appendChild(act);
        bodyEl.appendChild(setupBox);
      } else {
        bodyEl.appendChild(el(doc, 'div', 'sst-box', `${COPY.preserve} 기존 사업 정보를 그대로 사용하며, 정보 수정은 바로 아래 원래 편집 화면에서 진행해 주세요. ${COPY.below}`));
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
      bodyEl.appendChild(el(doc, 'p', 'sdz-note', `${COPY.account} ${COPY.below}`));
      syncControls(info);
    }
  }

  function wipeSession() {
    opp.dispose();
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
    consent = false;
    termsVersion = '';
    termsNotice = '';
    paintedPhase = '';
    paintedTest = false;
    pendingNoteEl = null;
    notes = {};
    if (consentBox) consentBox.checked = false;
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
      root.open = true;
      ['click', 'input', 'change'].forEach((ev) => {
        root.addEventListener(ev, (e) => e.stopPropagation());
      });
      const sum = el(doc, 'summary');
      sum.appendChild(el(doc, 'span', '', '솔리오 AI 업무 환경 세팅'));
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
      wipeSession();
      curStamp = info.stamp;
      paint();
      if (info.active) fetchState(false);
      return root;
    }

    if (!info.active) {
      stopPoll();
      syncControls(info);
      return root;
    }

    if (syncingReload) {
      dataVersion = info.version;
      attemptedVersion = info.version;
    } else if (!fetched) {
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
      wipeSession();
      curStamp = info.stamp;
      paint();
      if (info.active) fetchState(false);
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
