import { createTrialDesk, createPaidDesk } from './solio-practice-view.mjs';

const OUTCOME_CSS = `#solio-starter [data-outcome],#solio-starter [data-survey],#solio-starter [data-job-result],#portal-entry .room-design #solio-starter [data-outcome],#portal-entry .room-design #solio-starter [data-survey],#portal-entry .room-design #solio-starter [data-job-result]{width:100%;max-width:100%;min-width:0;word-break:keep-all;overflow-wrap:anywhere}
#solio-starter .sst-grid,#portal-entry .room-design #solio-starter .sst-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr))}
#solio-starter .sst-line,#portal-entry .room-design #solio-starter .sst-line{display:flex;flex-direction:column;gap:6px;width:100%;min-width:0;padding:0 0 8px;border-bottom:1px solid var(--st-bd)}
#solio-starter .sst-draft,#portal-entry .room-design #solio-starter .sst-draft{display:flex;flex-direction:column;gap:6px;width:100%;min-width:0;padding:8px 0;border-bottom:1px solid var(--st-bd)}
#solio-starter .sst-draft:last-child,#portal-entry .room-design #solio-starter .sst-draft:last-child{padding-bottom:0;border-bottom:0}
#solio-starter [data-job-result],#solio-starter .sst-draft-body,#portal-entry .room-design #solio-starter [data-job-result],#portal-entry .room-design #solio-starter .sst-draft-body{user-select:text;-webkit-user-select:text}
#solio-starter textarea.sst-draft-body,#portal-entry .room-design #solio-starter textarea.sst-draft-body{display:block;width:100%;max-width:100%;min-width:0;margin:0;padding:0;border:0;background:transparent;color:inherit;font:inherit;line-height:inherit;resize:none;cursor:text}`;

const COPY = {
  trial_title: '솔리오 무료 견적 예시와 첫 업무 준비',
  trial_intro: '로그인한 회원은 상품, 단가, 수량, 선택 상호를 입력해 결제나 외부 발송 없이 견적 예시를 바로 확인할 수 있습니다. 일회성 설정 상품의 제안가는 49만원이며 별도 월 구독과는 구분됩니다.',
  prod_label: '상품명',
  prod_help: '견적에 담을 상품 이름을 입력해 주세요.',
  unit_label: '단가',
  unit_help: '1원부터 10억원까지 정수 금액을 입력해 주세요.',
  qty_label: '수량',
  qty_help: '1부터 1000까지 정수 수량을 입력해 주세요.',
  brand_label: '상호(선택)',
  brand_help: '필요할 때만 가게나 회사 이름을 입력해 주세요.',
  sum_note: '단가와 수량으로 계산한 참고 금액입니다. 세금이나 할인, 부대 비용과 일정 조건은 포함하지 않으며 임의로 확정하지 않습니다. 입력 내용은 이 기기 화면에만 남고 외부 전송이나 영업 연락으로 이어지지 않습니다.',
  range_err: '수량은 1부터 1000까지, 단가는 1원부터 10억원까지 정수만 계산할 수 있습니다.',
  paid_title: '내 사업 첫 업무 초안',
  paid_intro: '본인 주문과 이 PC에 저장된 사업 정보로 첫 견적, 고객 답장, 상품 소개 초안을 만듭니다. 저장된 사업 정보는 재방문 때도 반영되지만 임시 수량은 매번 입력해야 하며, 초안과 수정본은 자동 저장되지 않으니 직접 복사해 보관해 주세요.',
  paid_guard: '계정이나 주문이 바뀌면 본인 확인 전까지 이전 초안을 표시하지 않습니다.',
  paid_missing: '비어 있는 항목은 [확인 필요]로 표시합니다. 복사한 뒤 전달하기 전에 빠진 내용과 조건을 꼭 확인해 주세요.',
  sv_intro: '첫날, 7일, 30일 예정일 또는 환불 접수 후 앱에 다시 방문하시면 간단한 설문이 나타납니다. 원하지 않으시면 건너뛰실 수 있습니다.',
  sv_purpose: '응답은 본인 주문에 연계되며 서비스 개선 목적으로만 활용합니다.',
  sv_rating: '1점부터 5점까지 현재 만족도를 선택해 주세요.',
  sv_used: '초안을 실제 업무에 사용해 보셨는지 예 또는 아니요로 선택해 주세요.',
  sv_reason: '불편 없음, 가격, 초기 설정, 업무 적합성, 오류, 지원 안내, 기타 가운데 하나를 선택해 주세요.',
  sv_consent: '설문 정보를 본인 주문에 연결해 환불해도 최초 결제 시각부터 90일 동안 보관하고 이후 정기 정리하는 데 동의합니다. 거래 기록은 유지되며 백업은 별도 기존 보관 기준을 따릅니다.',
  sv_rule: '응답하지 않아도 이용과 환불에 제한이 없으며 회차별 1회만 기록됩니다. 환불해도 최초 결제 시각부터 90일 기준으로 현재 주문의 완료 회차(환불 후에는 환불 회차)만 표시하고, 만료 후에는 설문 입력과 응답 이력을 표시하지 않습니다.',
};

const MISSING = '[확인 필요]';
const INVIS_RE = /[\u0000-\u001f\u007f-\u00a0\u00ad\u034f\u061c\u115f\u1160\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\uffff]/;
const INVIS_G = /[\u0000-\u001f\u007f-\u00a0\u00ad\u034f\u061c\u115f\u1160\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\uffff]/g;

const SURVEY_REASONS = [
  ['none', '불편 없음'],
  ['price', '가격'],
  ['setup', '초기 설정'],
  ['fit', '업무 적합성'],
  ['error', '오류'],
  ['support', '지원 안내'],
  ['other', '기타'],
];
const REASON_SET = new Set(SURVEY_REASONS.map((x) => x[0]));

function el(doc, tag, cls, text) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function clearNode(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

function detachNode(node) {
  if (node && node.parentNode && node.parentNode.removeChild) {
    node.parentNode.removeChild(node);
  }
}

function hasBadChars(s) {
  if (INVIS_RE.test(s)) return true;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = s.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      i += 1;
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function stripBrokenSurrogates(s) {
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = s.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += s[i] + s[i + 1];
        i += 1;
      }
    } else if (!(c >= 0xdc00 && c <= 0xdfff)) {
      out += s[i];
    }
  }
  return out;
}

function cleanServerText(raw) {
  if (typeof raw !== 'string') return '';
  const s = stripBrokenSurrogates(raw.replace(INVIS_G, ' ')).trim();
  if (s.length <= 64) return s;
  const end = s.charCodeAt(63) >= 0xd800 && s.charCodeAt(63) <= 0xdbff ? 63 : 64;
  return s.slice(0, end).trim();
}

function pickSafeText64(raw) {
  if (typeof raw !== 'string' || hasBadChars(raw)) return '';
  const t = raw.trim();
  return t.length >= 1 && t.length <= 64 ? t : '';
}

function checkNameInput(raw, allowEmpty) {
  const s = String(raw ?? '');
  if (hasBadChars(s)) {
    return { ok: false, val: '', msg: '상품명과 상호에는 보이지 않는 제어 문자를 사용할 수 없습니다. 일반 문자로 64자 이내로 입력해 주세요.' };
  }
  const t = s.trim();
  if (!t) {
    return allowEmpty
      ? { ok: true, val: '', msg: '' }
      : { ok: false, val: '', msg: '상품 이름을 1자부터 64자까지 입력해 주세요.' };
  }
  if (s.length > 64 || t.length > 64) {
    return { ok: false, val: '', msg: '이름 항목은 64자 이내로 입력해 주세요.' };
  }
  return { ok: true, val: t, msg: '' };
}

function parseStrictInt(raw, max) {
  const s = String(raw ?? '');
  if (!/^[1-9]\d{0,9}$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n >= 1 && n <= max ? n : null;
}

function parseSingleWonPrice(raw) {
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw >= 1 && raw <= 1000000000 ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  if (raw.length > 64 || hasBadChars(raw)) return null;
  const s = raw.trim();
  if (!s) return null;
  const m = /^([1-9]\d{0,9}|[1-9]\d{0,2}(?:,\d{3})+)\s*원?$/.exec(s);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isSafeInteger(n) && n >= 1 && n <= 1000000000 ? n : null;
}

function fmtWon(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function setInvalid(inp, bad) {
  if (!inp) return;
  if (bad) inp.setAttribute('aria-invalid', 'true');
  else if (inp.removeAttribute) inp.removeAttribute('aria-invalid');
  else inp.setAttribute('aria-invalid', 'false');
}

const EXPIRED_SURVEY_NOTICE = '기간 만료 또는 주문 상태 변경으로 설문 응답이 기록되지 않았으며 설문과 이력을 닫았습니다. 다시 조회해 주세요.';

function treeHasText(node, needle) {
  if (!node) return false;
  if (typeof node.textContent === 'string' && node.textContent.includes(needle)) return true;
  const kids = node.childNodes || node.children || [];
  for (let i = 0; i < kids.length; i += 1) {
    if (treeHasText(kids[i], needle)) return true;
  }
  return false;
}

function formatReuseLine(days) {
  const list = Array.isArray(days) ? days : [];
  const d7 = list.find((d) => Number(d?.day) === 7);
  const d30 = list.find((d) => Number(d?.day) === 30);
  const dt7 = cleanServerText(d7?.date);
  const dt30 = cleanServerText(d30?.date);
  if (d7?.done && d30?.done) {
    const w7 = dt7 ? `7일 점검(${dt7})` : '7일 점검';
    const w30 = dt30 ? `30일 점검(${dt30})` : '30일 점검';
    return `${w7}과 ${w30} 제출이 확인되었습니다. 이후에도 저장된 사업 정보에 임시 수량을 입력해 초안을 다시 만들 수 있습니다.`;
  }
  if (d30?.done) {
    const w30 = dt30 ? `30일 점검(${dt30})` : '30일 점검';
    return `${w30} 제출이 확인되었습니다. 이후에도 저장된 사업 정보에 임시 수량을 입력해 초안을 다시 만들 수 있습니다.`;
  }
  if (d7?.done) {
    const w7 = dt7 ? `7일 점검(${dt7})` : '7일 점검';
    const next30 = dt30 ? `다음 30일 점검(${dt30})` : '다음 30일 점검';
    return `${w7} 제출이 확인되었습니다. ${next30} 재방문 때도 저장된 사업 정보에 임시 수량을 입력해 초안을 다시 만들 수 있습니다.`;
  }
  const parts = [];
  if (dt7) parts.push(`7일 점검 예정일(${dt7})`);
  if (dt30) parts.push(`30일 점검 예정일(${dt30})`);
  if (parts.length) {
    return `${parts.join(' 및 ')} 재방문 때도 저장된 사업 정보에 임시 수량을 입력해 초안을 다시 만들 수 있습니다.`;
  }
  return '7일과 30일 셀프 점검 재방문 때도 저장된 사업 정보에 임시 수량을 입력해 초안을 다시 만들 수 있습니다.';
}

const SURVEY_DAYS = [0, 7, 30, -1];

function validSurveyDay(raw) {
  return typeof raw === 'number' && Number.isInteger(raw) && (raw === 0 || raw === 7 || raw === 30 || raw === -1)
    ? raw
    : null;
}

export function createOutcome({ doc, api, get, onSurveyExpire } = {}) {
  const runner = typeof api?.run === 'function' ? (r) => api.run(r) : (typeof api?.solioStarter?.run === 'function' ? (r) => api.solioStarter.run(r) : null);
  if (!doc || !runner) {
    return {
      mountTrial() {},
      mountPaid() {},
      mountSurvey() {},
      sync() {},
      clearPaid() {},
      onErased() {},
      reset() {},
      dispose() {},
    };
  }

  let uid = 0;
  let trialStamp = '', trialRoot = null, trialInputs = null, trialRunBtn = null;
  let paidEpoch = 0, paidDraftSeq = 0, paidKey = '', paidRoot = null, paidReuseEl = null, paidControls = [], paidCopyBtns = [];
  let surveyEpoch = 0, surveyBusy = false, surveyKey = '', surveySubKey = '';
  let surveyRoot = null, surveyFormEl = null, surveyNoteEl = null;
  let ratingSel = null, usedSel = null, reasonSel = null, consentChk = null, submitBtn = null, skipBtn = null;
  const submittedMap = new Map();
  const skippedSet = new Set();
  const expiredMap = new Map();
  let expireNoticeEl = null, expireNoticeKey = '';

  const readState = () => (typeof get === 'function' ? get() || {} : {});
  const trialDesk = createTrialDesk({ doc, api, get: readState });
  const paidDesk = createPaidDesk({ doc, api, get: readState, formatReuseLine });
  const nextId = (prefix) => {
    uid += 1;
    return `sst-out-${prefix}-${uid}`;
  };

  function ensureStyle() {
    if (doc.getElementById?.('solio-outcome-style')) return;
    const target = doc.head || doc.documentElement;
    if (!target?.appendChild) return;
    const st = el(doc, 'style');
    st.id = 'solio-outcome-style';
    st.textContent = OUTCOME_CSS;
    target.appendChild(st);
  }

  function makeField(label, help, maxLen, numeric, attrName, initVal) {
    const id = nextId('f');
    const wrap = el(doc, 'label', 'sst-field');
    wrap.setAttribute('for', id);
    wrap.appendChild(el(doc, 'span', '', `${label} (${help})`));
    const inp = el(doc, 'input', 'sdz-input');
    inp.type = 'text';
    inp.id = id;
    inp.setAttribute('id', id);
    inp.setAttribute('aria-label', label);
    inp.placeholder = help;
    if (maxLen > 0) {
      inp.maxLength = maxLen;
      inp.setAttribute('maxlength', String(maxLen));
    }
    if (numeric) {
      inp.inputMode = 'numeric';
      inp.setAttribute('inputmode', 'numeric');
    }
    if (attrName) inp.setAttribute(attrName, '');
    inp.value = initVal;
    wrap.appendChild(inp);
    return { wrap, inp };
  }

  function makeSelectField(label, help, attrName, options) {
    const id = nextId('s');
    const wrap = el(doc, 'label', 'sst-field');
    wrap.setAttribute('for', id);
    wrap.appendChild(el(doc, 'span', '', label));
    const sel = el(doc, 'select', 'sdz-select');
    sel.id = id;
    sel.setAttribute('id', id);
    sel.setAttribute('aria-label', label);
    sel.setAttribute(attrName, '');
    options.forEach(([val, txt]) => {
      const opt = el(doc, 'option', '', txt);
      opt.value = val;
      opt.setAttribute('value', val);
      sel.appendChild(opt);
    });
    sel.value = '';
    wrap.appendChild(sel);
    return { wrap, sel };
  }

  function destroyTrial() {
    trialDesk.reset();
  }

  function destroyPaid() {
    paidDesk.clear();
  }

  function syncExpireNotice(st = readState()) {
    if (!expireNoticeEl) return;
    if (!st.stamp || !st.orderRef || `${st.stamp}|${st.orderRef}` !== expireNoticeKey) {
      detachNode(expireNoticeEl);
      expireNoticeEl = null;
      expireNoticeKey = '';
    }
  }

  function destroySurvey() {
    syncExpireNotice();
    surveyEpoch += 1;
    surveyBusy = false;
    detachNode(surveyRoot);
    surveyKey = '';
    surveySubKey = '';
    surveyRoot = null;
    surveyFormEl = null;
    surveyNoteEl = null;
    ratingSel = null;
    usedSel = null;
    reasonSel = null;
    consentChk = null;
    submitBtn = null;
    skipBtn = null;
  }

  function canShowTrial(st) {
    return Boolean(st.stamp && (st.phase === 'closed' || st.phase === 'offer'));
  }

  function canShowPaid(st) {
    return Boolean(
      st.stamp &&
      st.versionMatch &&
      !st.syncing &&
      st.canUseJob &&
      st.phase === 'paid' &&
      !st.needsSetup &&
      st.firstJob &&
      typeof st.firstJob === 'object',
    );
  }

  function canShowActiveSurvey(st) {
    const day = validSurveyDay(st.surveyDay);
    if (day === null || !st.stamp || !st.versionMatch || st.syncing || !st.orderRef) return false;
    const hasRefund = Boolean(st.refundReceipt || st.refundStatus);
    if (day === -1) {
      return Boolean(
        st.phase === 'cancelled' ||
        ((st.phase === 'paid' || st.phase === 'hold') && hasRefund),
      );
    }
    return st.phase === 'paid' && !hasRefund;
  }

  function pruneSubmitted(st) {
    const curAns = Array.isArray(st.surveyAnswered) ? st.surveyAnswered : null;
    for (const [k, meta] of submittedMap.entries()) {
      if (typeof meta.seq === 'number' || typeof st.surveySyncSeq === 'number') {
        if (st.surveySyncSeq !== meta.seq) submittedMap.delete(k);
        continue;
      }
      if (curAns && curAns.some((x) => validSurveyDay(x) === meta.day)) {
        submittedMap.delete(k);
        continue;
      }
      if (
        meta.hadArray &&
        (!curAns ||
          st.surveyDay !== meta.surveyDay ||
          st.phase !== meta.phase ||
          Boolean(st.refundReceipt || st.refundStatus) !== meta.hasRefund)
      ) {
        submittedMap.delete(k);
      }
    }
  }

  function isSurveyExpired(st) {
    if (!st.stamp || !st.orderRef) return false;
    const key = `${st.stamp}|${st.orderRef}`;
    const exp = expiredMap.get(key);
    if (!exp) return false;
    const seqTracked = typeof exp.seq === 'number' || typeof st.surveySyncSeq === 'number';
    if (
      String(st.version) !== exp.ver ||
      (seqTracked
        ? st.surveySyncSeq !== exp.seq
        : (st.surveyDay !== null && st.surveyDay !== exp.surveyDay) ||
          st.phase !== exp.phase ||
          Boolean(st.refundReceipt || st.refundStatus) !== exp.hasRefund)
    ) {
      expiredMap.delete(key);
      return false;
    }
    return true;
  }

  function getConfirmedSet(st) {
    pruneSubmitted(st);
    const set = new Set();
    if (!st.stamp || !st.versionMatch || st.syncing || !st.orderRef || isSurveyExpired(st)) return set;
    if (Array.isArray(st.surveyAnswered)) {
      st.surveyAnswered.forEach((raw) => {
        const d = validSurveyDay(raw);
        if (d !== null) set.add(d);
      });
    }
    SURVEY_DAYS.forEach((d) => {
      if (submittedMap.has(`${st.stamp}|${st.orderRef}|${String(d)}`)) set.add(d);
    });
    return set;
  }

  function getVisibleConfirmedDays(st) {
    const set = getConfirmedSet(st);
    if (!set.size) return [];
    const list = SURVEY_DAYS.filter((d) => set.has(d));
    if (st.phase === 'paid') {
      const hasRefund = Boolean(st.refundReceipt || st.refundStatus);
      return hasRefund ? list.filter((d) => d === -1) : list.filter((d) => d !== -1);
    }
    if (st.phase === 'cancelled' || (st.phase === 'hold' && (st.refundReceipt || st.refundStatus))) {
      return list.filter((d) => d === -1);
    }
    return [];
  }

  function canShowSurvey(st) {
    if (isSurveyExpired(st)) return false;
    return canShowActiveSurvey(st) || getVisibleConfirmedDays(st).length > 0;
  }

  function makePaidKey(st) {
    return `${st.stamp}|${String(st.version)}|${st.orderRef || ''}`;
  }

  function syncPaidControls(st = readState()) {
    syncExpireNotice(st);
    const dis = !st.active || !canShowPaid(st) || makePaidKey(st) !== paidKey;
    paidControls.forEach((c) => {
      if (c) c.disabled = dis;
    });
    paidCopyBtns.forEach((b) => {
      if (b) b.disabled = dis;
    });
  }

  function makeSurveyKey(st) {
    const activeDay = canShowActiveSurvey(st) ? validSurveyDay(st.surveyDay) : null;
    const confirmed = getVisibleConfirmedDays(st).join(',');
    return `${st.stamp}|${String(st.version)}|${st.orderRef}|${activeDay !== null ? String(activeDay) : 'none'}|${confirmed}`;
  }

  function syncTrialControls(st = readState()) {
    syncExpireNotice(st);
    const dis = !st.active || !canShowTrial(st);
    if (trialRunBtn) trialRunBtn.disabled = dis;
    if (trialInputs) {
      trialInputs.forEach((inp) => {
        if (inp) inp.disabled = dis;
      });
    }
  }

  function setSurveyNote(tone, text) {
    if (!surveyNoteEl) return;
    surveyNoteEl.hidden = !text;
    surveyNoteEl.textContent = text || '';
    if (tone) surveyNoteEl.setAttribute('data-tone', tone);
    else if (surveyNoteEl.removeAttribute) surveyNoteEl.removeAttribute('data-tone');
  }

  function syncSurveyControls(st = readState()) {
    const active = canShowActiveSurvey(st);
    const activeDay = active ? validSurveyDay(st.surveyDay) : null;
    const confirmed = getVisibleConfirmedDays(st);
    const isAnswered = Boolean((activeDay !== null && confirmed.includes(activeDay)) || (surveySubKey && submittedMap.has(surveySubKey)));
    const done = Boolean(!active || isAnswered || (surveySubKey && skippedSet.has(surveySubKey)));
    const dis = Boolean(surveyBusy || done || !st.active || !canShowSurvey(st) || makeSurveyKey(st) !== surveyKey);
    [ratingSel, usedSel, reasonSel, consentChk, submitBtn, skipBtn].forEach((ctrl) => {
      if (ctrl) ctrl.disabled = dis;
    });
    if (surveyFormEl) surveyFormEl.hidden = done;
  }

  function surveyTitleText(day) {
    if (day === -1) return '환불 사유 및 서비스 개선 선택 설문';
    if (day === 0) return '첫날 선택 만족도 설문';
    return `${day}일 선택 만족도 설문`;
  }

  function surveyRoundText(day) {
    if (day === -1) return '환불 회차';
    if (day === 0) return '첫날 회차';
    return `${day}일 회차`;
  }

  function buildSurveyPanel(st) {
    const activeDay = canShowActiveSurvey(st) ? validSurveyDay(st.surveyDay) : null;
    const confirmed = getVisibleConfirmedDays(st);
    const day = activeDay !== null ? activeDay : (confirmed.length ? confirmed[confirmed.length - 1] : 0);
    const myEpoch = ++surveyEpoch;
    const myKey = makeSurveyKey(st);
    const subKey = activeDay !== null ? `${st.stamp}|${st.orderRef}|${String(activeDay)}` : '';

    const box = el(doc, 'div', 'sst-box');
    box.setAttribute('data-survey', String(day));

    const head = el(doc, 'div', 'sst-line');
    const titleText = activeDay !== null || confirmed.length <= 1
      ? surveyTitleText(day)
      : '선택 만족도 설문 제출 완료 안내';
    head.appendChild(el(doc, 'strong', '', titleText));
    head.appendChild(el(doc, 'p', 'sdz-note', `${COPY.sv_intro} ${COPY.sv_purpose}`));
    head.appendChild(el(doc, 'p', 'sdz-note', COPY.sv_rule));
    const prevConfirmed = activeDay !== null ? confirmed.filter((d) => d !== activeDay) : [];
    if (prevConfirmed.length) {
      const confP = el(
        doc,
        'p',
        'sdz-note sst-fb',
        `현재 주문에서 확인된 제출 완료 회차: ${prevConfirmed.map(surveyRoundText).join(', ')}`,
      );
      confP.setAttribute('data-tone', 'ok');
      head.appendChild(confP);
    }
    box.appendChild(head);

    const form = el(doc, 'div', 'sst-act');
    const grid = el(doc, 'div', 'sst-grid');
    const fRating = makeSelectField(COPY.sv_rating, COPY.sv_rating, 'data-survey-rating', [
      ['', '만족도 선택'],
      ['5', '5점'],
      ['4', '4점'],
      ['3', '3점'],
      ['2', '2점'],
      ['1', '1점'],
    ]);
    const fUsed = makeSelectField(COPY.sv_used, COPY.sv_used, 'data-survey-used', [
      ['', '사용 여부 선택'],
      ['true', '예'],
      ['false', '아니요'],
    ]);
    const reasonLabel = day === -1 ? `환불 및 불편 원인 (${COPY.sv_reason})` : COPY.sv_reason;
    const fReason = makeSelectField(
      reasonLabel,
      reasonLabel,
      'data-survey-reason',
      [['', '원인 선택'], ...SURVEY_REASONS],
    );
    grid.appendChild(fRating.wrap);
    grid.appendChild(fUsed.wrap);
    grid.appendChild(fReason.wrap);
    form.appendChild(grid);

    const cId = nextId('c');
    const cLabel = el(doc, 'label', 'sst-check');
    cLabel.setAttribute('for', cId);
    const cBox = el(doc, 'input');
    cBox.type = 'checkbox';
    cBox.setAttribute('type', 'checkbox');
    cBox.id = cId;
    cBox.setAttribute('id', cId);
    cBox.checked = false;
    cBox.setAttribute('data-survey-consent', '');
    cLabel.appendChild(cBox);
    cLabel.appendChild(el(doc, 'span', '', COPY.sv_consent));
    form.appendChild(cLabel);

    const btnRow = el(doc, 'div', 'sdz-actions');
    const sBtn = el(doc, 'button', 'sdz-btn sdz-main', '설문 제출');
    sBtn.type = 'button';
    sBtn.setAttribute('type', 'button');
    sBtn.setAttribute('data-survey-submit', '');
    const kBtn = el(doc, 'button', 'sdz-btn', '건너뛰기');
    kBtn.type = 'button';
    kBtn.setAttribute('type', 'button');
    kBtn.setAttribute('data-survey-skip', '');
    btnRow.appendChild(sBtn);
    btnRow.appendChild(kBtn);
    form.appendChild(btnRow);
    box.appendChild(form);

    const note = el(doc, 'p', 'sdz-note sst-fb', '');
    note.hidden = true;
    note.setAttribute('role', 'status');
    note.setAttribute('aria-live', 'polite');
    note.setAttribute('data-survey-note', '');
    box.appendChild(note);

    surveyKey = myKey;
    surveySubKey = subKey;
    surveyRoot = box;
    surveyFormEl = form;
    surveyNoteEl = note;
    ratingSel = fRating.sel;
    usedSel = fUsed.sel;
    reasonSel = fReason.sel;
    consentChk = cBox;
    submitBtn = sBtn;
    skipBtn = kBtn;

    const clearErrOnEdit = () => {
      const cur = readState();
      if (subKey && !surveyBusy && !getVisibleConfirmedDays(cur).includes(day) && !submittedMap.has(subKey) && !skippedSet.has(subKey)) {
        setSurveyNote('', '');
      }
    };
    [ratingSel, usedSel, reasonSel, consentChk].forEach((ctrl) => {
      ctrl.addEventListener('change', clearErrOnEdit);
    });

    kBtn.addEventListener('click', () => {
      if (!subKey || surveyBusy || submittedMap.has(subKey) || skippedSet.has(subKey)) return;
      const cur = readState();
      if (!cur.active || !canShowActiveSurvey(cur) || getVisibleConfirmedDays(cur).includes(day) || makeSurveyKey(cur) !== myKey) {
        sync();
        return;
      }
      skippedSet.add(subKey);
      syncSurveyControls(cur);
      setSurveyNote('ok', `${surveyRoundText(day)} 설문을 건너뛰었습니다. 환불과 서비스 이용에는 아무 제한이 없습니다.`);
    });

    sBtn.addEventListener('click', async () => {
      if (myEpoch !== surveyEpoch || !subKey || surveyBusy || submittedMap.has(subKey) || skippedSet.has(subKey)) return;
      const cur = readState();
      if (!cur.active || !canShowActiveSurvey(cur) || getVisibleConfirmedDays(cur).includes(day) || makeSurveyKey(cur) !== myKey) {
        sync();
        return;
      }
      const rRaw = String(ratingSel.value ?? '');
      const rating = /^[1-5]$/.test(rRaw) ? Number(rRaw) : 0;
      if (!rating) {
        setSurveyNote('err', COPY.sv_rating);
        return;
      }
      const uRaw = String(usedSel.value ?? '');
      const used = uRaw === 'true' || uRaw === 'yes' || uRaw === '예'
        ? true
        : (uRaw === 'false' || uRaw === 'no' || uRaw === '아니요' || uRaw === '아니오' ? false : null);
      if (used === null) {
        setSurveyNote('err', COPY.sv_used);
        return;
      }
      const reason = String(reasonSel.value ?? '');
      if (!REASON_SET.has(reason)) {
        setSurveyNote('err', COPY.sv_reason);
        return;
      }
      if (!consentChk.checked) {
        setSurveyNote('err', '설문 정보 90일 보관 및 정기 정리 안내를 확인하고 동의란에 체크해 주세요.');
        return;
      }

      const reqEpoch = surveyEpoch;
      const reqStamp = cur.stamp;
      const reqVer = cur.version;
      const reqOrder = cur.orderRef;
      const reqDay = Number(day);
      const reqSeq = cur.surveySyncSeq;
      const reqBox = box;
      surveyBusy = true;
      setSurveyNote('', '설문 응답을 기록하고 있습니다.');
      syncSurveyControls(cur);

      let res;
      try {
        res = await runner({
          action: 'feedback',
          stamp: reqStamp,
          version: reqVer,
          orderRef: reqOrder,
          day: reqDay,
          rating: Number(rating),
          reason,
          used: Boolean(used),
          consent: true,
        });
      } catch {
        res = { ok: false, code: 'UNAVAILABLE' };
      }

      if (myEpoch !== surveyEpoch || surveyEpoch !== reqEpoch) {
        return;
      }
      surveyBusy = false;
      const after = readState();
      if (
        !canShowActiveSurvey(after) ||
        after.surveySyncSeq !== reqSeq ||
        after.stamp !== reqStamp ||
        String(after.version) !== String(reqVer) ||
        after.orderRef !== reqOrder ||
        validSurveyDay(after.surveyDay) !== reqDay
      ) {
        sync();
        const latest = readState();
        const mounted = Boolean(reqBox && reqBox === surveyRoot && reqBox.parentNode && reqBox.isConnected !== false);
        if (
          mounted &&
          myEpoch === surveyEpoch &&
          surveyKey === myKey &&
          latest.active &&
          latest.surveySyncSeq !== reqSeq &&
          canShowSurvey(latest) &&
          canShowActiveSurvey(latest) &&
          latest.stamp === reqStamp &&
          String(latest.version) === String(reqVer) &&
          latest.orderRef === reqOrder &&
          validSurveyDay(latest.surveyDay) === reqDay &&
          !getVisibleConfirmedDays(latest).includes(reqDay) &&
          !(subKey && submittedMap.has(subKey))
        ) {
          setSurveyNote('err', '제출 결과를 확인하지 못했습니다. 재조회로 확인해 주세요.');
        } else if (reqBox && reqBox === surveyRoot && !surveyBusy && surveyNoteEl?.textContent === '설문 응답을 기록하고 있습니다.') {
          setSurveyNote('', '');
        }
        return;
      }

      const code = String(res?.code || '').toUpperCase();
      const isMatchedOk = Boolean(res?.ok === true && validSurveyDay(res.day) === reqDay && res.orderRef === reqOrder);
      const isSubmitted = isMatchedOk && res.submitted === true;
      const isAlready = isMatchedOk && !isSubmitted;
      const mounted = Boolean(reqBox && reqBox === surveyRoot && reqBox.parentNode && reqBox.isConnected !== false);
      if (isMatchedOk && reqBox && reqBox === surveyRoot) {
        pruneSubmitted(after);
        skippedSet.delete(subKey);
        submittedMap.set(subKey, {
          day: reqDay,
          seq: reqSeq,
          hadArray: Array.isArray(after.surveyAnswered),
          surveyDay: after.surveyDay,
          phase: after.phase,
          hasRefund: Boolean(after.refundReceipt || after.refundStatus),
        });
        surveyKey = makeSurveyKey(after);
        syncSurveyControls(after);
        setSurveyNote(
          'ok',
          isSubmitted
            ? `${surveyRoundText(reqDay)} 제출 완료가 현재 주문에서 확인되어 응답이 기록되었습니다. 서비스 개선에 소중히 활용하겠습니다.`
            : `이미 제출 완료된 ${surveyRoundText(reqDay)} 응답이 현재 주문에서 확인되어 덮어쓰지 않고 기존 기록을 유지합니다.`,
        );
        if (!mounted || !after.active) {
          sync();
        }
        return;
      }
      const isExpired =
        !isMatchedOk &&
        res?.ok !== true &&
        !res?.cancelled &&
        !res?.canceled &&
        (!res?.stamp || res.stamp === reqStamp) &&
        (!res?.orderRef || res.orderRef === reqOrder) &&
        /(?:^|_)EXPIRED(?:_|$)/.test(code) &&
        !/CANCEL|AUTH|TOKEN|SESSION/.test(code);
      if (isExpired) {
        if (
          typeof onSurveyExpire === 'function' &&
          !onSurveyExpire({
            stamp: reqStamp,
            version: reqVer,
            orderRef: reqOrder,
            surveySyncSeq: reqSeq,
          })
        ) {
          if (reqBox && reqBox === surveyRoot && !surveyBusy && surveyNoteEl?.textContent === '설문 응답을 기록하고 있습니다.') {
            setSurveyNote('', '');
          }
          sync();
          return;
        }
        const prefix = `${reqStamp}|${reqOrder}|`;
        for (const k of [...submittedMap.keys()]) {
          if (k.startsWith(prefix)) submittedMap.delete(k);
        }
        for (const k of [...skippedSet]) {
          if (k.startsWith(prefix)) skippedSet.delete(k);
        }
        const hostEl = (reqBox || surveyRoot)?.parentNode || null;
        expiredMap.set(`${reqStamp}|${reqOrder}`, {
          ver: String(reqVer),
          seq: reqSeq,
          surveyDay: after.surveyDay,
          phase: after.phase,
          hasRefund: Boolean(after.refundReceipt || after.refundStatus),
        });
        destroySurvey();
        const curAfter = readState();
        if (
          hostEl?.appendChild &&
          reqStamp &&
          reqOrder &&
          curAfter.stamp === reqStamp &&
          curAfter.orderRef === reqOrder
        ) {
          detachNode(expireNoticeEl);
          const note = el(doc, 'p', 'sdz-note sst-fb', EXPIRED_SURVEY_NOTICE);
          note.setAttribute('role', 'status');
          note.setAttribute('aria-live', 'polite');
          hostEl.appendChild(note);
          expireNoticeEl = note;
          expireNoticeKey = `${reqStamp}|${reqOrder}`;
          if (mounted && curAfter.active) {
            const revealNote = () => {
              if (!mounted || expireNoticeEl !== note || note.isConnected === false) return;
              const live = readState();
              if (!live?.active || live.stamp !== reqStamp || live.orderRef !== reqOrder) return;
              if (typeof note.scrollIntoView !== 'function') return;
              try {
                note.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
              } catch {
                try {
                  note.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                } catch {}
              }
            };
            const win = doc?.defaultView;
            if (typeof win?.requestAnimationFrame === 'function') {
              win.requestAnimationFrame(revealNote);
            } else if (typeof requestAnimationFrame === 'function') {
              requestAnimationFrame(revealNote);
            } else {
              revealNote();
            }
          }
        }
        return;
      }
      if (!mounted || !after.active) {
        if (reqBox && reqBox === surveyRoot && !surveyBusy && surveyNoteEl?.textContent === '설문 응답을 기록하고 있습니다.') {
          setSurveyNote('', '');
        }
        sync();
        return;
      }

      if (isSubmitted) {
        syncSurveyControls(after);
        setSurveyNote('ok', `${surveyRoundText(reqDay)} 제출 완료가 현재 주문에서 확인되어 응답이 기록되었습니다. 서비스 개선에 소중히 활용하겠습니다.`);
        return;
      }
      if (isAlready) {
        syncSurveyControls(after);
        setSurveyNote('ok', `이미 제출 완료된 ${surveyRoundText(reqDay)} 응답이 현재 주문에서 확인되어 덮어쓰지 않고 기존 기록을 유지합니다.`);
        return;
      }
      syncSurveyControls(after);
      if (/RELOAD|UNAVAILABLE|STALE|VERSION|CONFLICT|ALREADY|DUP|EXIST/.test(code)) {
        setSurveyNote('err', '설문 상태가 변경되었거나 응답 가능 상태를 다시 확인해야 합니다. 재조회 단추로 최신 주문 상태를 확인해 주세요.');
        return;
      }
      setSurveyNote('err', '설문 응답을 기록하지 못했습니다. 잠시 후 재조회 단추로 최신 상태를 확인한 뒤 다시 시도해 주세요.');
    });

    if (activeDay === null) {
      const rounds = confirmed.map(surveyRoundText).join(', ');
      setSurveyNote(
        'ok',
        `현재 주문에서 확인된 제출 완료 회차는 ${rounds}입니다. 이미 응답한 회차는 다시 입력받거나 덮어쓰지 않으며 환불과 서비스 이용에는 아무 제한이 없습니다.`,
      );
    } else if (confirmed.includes(day) || (subKey && submittedMap.has(subKey))) {
      if (subKey) skippedSet.delete(subKey);
      setSurveyNote('ok', `${surveyRoundText(day)} 제출 완료가 현재 주문에서 확인되었습니다. 이미 응답한 회차는 다시 입력받거나 덮어쓰지 않으며 환불과 서비스 이용에는 아무 제한이 없습니다.`);
    } else if (subKey && skippedSet.has(subKey)) {
      setSurveyNote('ok', `${surveyRoundText(day)} 설문을 건너뛰었습니다. 환불과 서비스 이용에는 아무 제한이 없습니다.`);
    }
    syncSurveyControls(st);
  }

  function mountTrial(container) {
    ensureStyle();
    syncExpireNotice();
    trialDesk.mount(container);
  }

  function mountPaid(container) {
    ensureStyle();
    syncExpireNotice();
    paidDesk.mount(container);
  }

  function mountSurvey(container) {
    const st = readState();
    if (!container || !canShowSurvey(st)) {
      destroySurvey();
      return;
    }
    ensureStyle();
    const nextKey = makeSurveyKey(st);
    if (!surveyRoot || surveyKey !== nextKey) {
      destroySurvey();
      buildSurveyPanel(st);
    } else {
      if (!surveyBusy && surveyNoteEl?.textContent === '설문 응답을 기록하고 있습니다.') {
        setSurveyNote('', '');
      }
      syncSurveyControls(st);
    }
    detachNode(surveyRoot);
    container.appendChild(surveyRoot);
  }

  function sync() {
    const st = readState();
    if (!st.stamp) {
      reset();
      return;
    }
    syncExpireNotice(st);
    trialDesk.sync();
    paidDesk.sync();
    if (surveyRoot) {
      if (!canShowSurvey(st) || surveyKey !== makeSurveyKey(st)) {
        destroySurvey();
      } else {
        if (!surveyBusy && surveyNoteEl?.textContent === '설문 응답을 기록하고 있습니다.') {
          setSurveyNote('', '');
        }
        syncSurveyControls(st);
      }
    }
  }

  function reset() {
    trialDesk.reset();
    paidDesk.reset();
    destroySurvey();
    submittedMap.clear();
    skippedSet.clear();
    expiredMap.clear();
  }

  return {
    mountTrial,
    mountPaid,
    mountSurvey,
    sync,
    clearPaid: destroyPaid,
    onErased: () => paidDesk.onErased(),
    reset,
    dispose: reset,
  };
}
