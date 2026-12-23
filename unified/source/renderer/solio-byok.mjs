let activeDialog = null;
// While a question is out, the open dialog holds the only copy of a possibly paid answer.
let activeGuard = null;
const el = (tag, { style, ...rest } = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), rest);
  if (style) n.style.cssText = style;
  return (n.append(...kids.filter((k) => k != null)), n);
};
const fmtUsd = (micros) => { const n = Number(micros); return '$' + ((Number.isFinite(n) ? n : 0) / 1e6).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 }); };
const toMicros = (v) => { const s = String(v ?? '').trim(), n = Number(s); return s && Number.isFinite(n) && n >= 0 ? Math.round(n * 1e6) : null; };
const hasItem = (c, id) => (Array.isArray(c) ? c.includes(id) : Boolean(c?.has?.(id) ?? c?.[id]));
const isTripped = (c) => { const r = c && typeof c === 'object' ? c.circuit : c; return typeof r === 'string' && r.length > 0; };
const PAID_PENDING = '답을 받았지만 비용 기록을 아직 마치지 못했습니다. 같은 질문을 다시 보내면 요금이 두 번 나갈 수 있으니, 아래 미정산 요청을 먼저 정산해 주세요.';
const errorText = (code) => ({
  authentication_required: '솔리오에 로그인한 뒤 다시 열어 주세요.',
  authentication_unavailable: '로그인 정보를 확인하지 못했습니다. 솔리오를 다시 열어 주세요.',
  auth_changed: '로그인 상태가 바뀌었습니다. 창을 다시 열어 주세요.',
  key_verification_failed: '이 키로 공급자의 모델에 접근할 수 없습니다.',
  invalid_key_format: '선택한 공급자의 키 형식을 확인해 주세요.',
  account_changed: '로그인 상태가 바뀌었습니다. 창을 다시 열어 주세요.',
  invalid_policy: '자동 전환을 쓰려면 하루 예산과 한 달 예산을 모두 적어 주세요.',
  key_unavailable: '사용 가능한 키를 먼저 등록해 주세요.',
  subscription_auth: '구독 로그인이 만료되었습니다. 해당 계정에 다시 로그인해 주세요.',
  invalid_key: 'API 키가 올바르지 않거나 권한이 없습니다. 키를 다시 확인해 주세요.',
  quota: '공급자 계정의 한도나 잔액이 부족합니다. 결제 상태를 확인해 주세요.',
  insufficient_quota: '공급자 계정의 한도나 잔액이 부족합니다. 결제 상태를 확인해 주세요.',
  secure_storage_not_ready: '이 기기의 보안 저장소를 아직 사용할 수 없습니다. 앱을 다시 실행해 주세요.',
  opt_in_required: '구독을 쓸 수 없을 때 이 키를 쓰는 데 먼저 동의해 주세요.',
  consent_or_budget_missing: '구독을 쓸 수 없을 때 이 키를 쓰는 데 먼저 동의하고 예산을 정해 주세요.',
  circuit_open: '결제 또는 인증 문제로 내 API 키 사용이 일시 중지되었습니다.',
  payment_required: '공급자 결제 확인이 필요해 내 API 키 사용이 일시 중지되었습니다.',
  daily_budget: '오늘 설정한 사용 한도에 도달했습니다.',
  monthly_budget: '이번 달 설정한 사용 한도에 도달했습니다.',
  budget_exceeded: '설정한 사용 한도에 도달했습니다.',
  confirming_recovery: '구독이 돌아왔는지 확인하고 있습니다. 질문은 구독으로 보내며, 잠시 뒤 확인이 끝납니다.',
  awaiting_reset: '구독 한도가 다시 채워지기를 기다리고 있습니다. 구독 화면에서 남은 사용량을 확인한 뒤 다시 보내 주세요.',
  stale_observation: '구독 사용량 정보가 오래되었습니다. 계정을 다시 읽은 뒤 보내 주세요.',
  conflicting_observation: '구독 사용량 정보가 서로 맞지 않습니다. 잠시 뒤 계정을 다시 읽어 주세요.',
  subscription_transient: '구독 사용량을 잠시 읽지 못했습니다. 잠시 뒤 다시 보내 주세요.',
  subscription_unknown: '구독 사용량을 확인하지 못해 보내지 않았습니다. 계정을 다시 읽어 주세요.',
  clock_unavailable: '이 PC의 시계를 확인하지 못해 보내지 않았습니다. 시간 설정을 확인해 주세요.',
  settlement_pending: PAID_PENDING,
  settlement_pending_after_send: '질문은 공급자에 전달됐지만 답과 비용 기록을 확인하지 못했습니다. 요금이 두 번 나가지 않도록 같은 질문을 다시 보내지 마시고, 아래 미정산 요청을 먼저 정산해 주세요.',
  release_pending: '요금이 나가지 않은 요청의 예약을 아직 풀지 못했습니다. 다시 보내도 두 번 청구되지는 않지만, 예약된 금액이 한도에 잠시 남습니다.',
  duplicate_request: '이미 처리한 질문입니다. 같은 질문은 두 번 보내지 않습니다.',
  dispatch_in_progress: '이 요청을 아직 처리하고 있습니다. 끝난 뒤 정산해 주세요.',
  interrupted_dispatch: '앱이 중간에 닫혀 지난 요청의 결과를 모릅니다. 미정산 요청을 정산하고 차단을 해제해 주세요.',
  provider_failure: '공급자가 답하지 못했습니다. 요금이 나가지 않은 실패는 예약을 풀었고, 나갔는지 알 수 없는 실패는 예약액만큼 기록했습니다. 예산 표시를 확인한 뒤 다시 보내 주세요.',
  provider_outcome_unknown: '공급자에게서 결과를 받지 못했습니다. 요금이 나갔을 수 있어 예약액만큼 기록했습니다.',
  meter_overrun: '공급자가 약속한 사용량보다 많이 청구해 내 API 키 사용을 멈췄습니다. 공급자 청구 내역을 확인한 뒤 차단을 해제해 주세요.',
  reservation_unavailable: '이 요청의 예약이 이미 정산되어 보내지 않았습니다. 새로 질문해 주세요.',
  reservation_period_changed: '날짜가 바뀌어 지난 예약으로는 보내지 않았습니다. 다시 보내면 오늘 예산으로 예약합니다.',
  reservation_refused: '예산 예약을 하지 못했습니다. 예산 설정을 확인해 주세요.',
  policy_changed: '예산이나 동의가 바뀌어 보내지 않았습니다. 다시 보내 주세요.',
  unknown_request: '해당 요청을 찾지 못했습니다. 창을 다시 열어 주세요.',
  acknowledgement_refused: '차단을 해제하지 못했습니다. 키가 등록되어 있는지 확인해 주세요.',
  secure_storage_unavailable: '이 기기의 보안 저장소를 사용할 수 없어 키를 저장하지 않았습니다.',
  key_verification_unavailable: '지금은 이 공급자의 키를 확인할 수 없습니다.',
  registration_superseded: '다른 키 등록이 먼저 진행되었습니다. 상태를 다시 확인해 주세요.',
  invalid_request: '요청 내용을 확인해 주세요. 질문은 한 번에 8,000자까지 보낼 수 있습니다.',
  invalid_account_scope: '이 계정 행에서는 쓸 수 없습니다. 구독 화면을 다시 열어 주세요.',
  backend_unavailable: '내 API 키 기능을 잠시 쓸 수 없습니다. 앱을 다시 실행해 주세요.',
  byok_host_unavailable: '내 API 키 기능을 잠시 쓸 수 없습니다. 앱을 다시 실행해 주세요.',
  byok_unavailable: '내 API 키 기능을 잠시 쓸 수 없습니다. 앱을 다시 실행해 주세요.',
  unavailable: '이 앱에서는 내 API 키 기능을 쓸 수 없습니다.',
  login: '구독 계정에 다시 로그인해 주세요.',
  limit: '구독 한도에 도달했습니다. 자동 전환에 동의하면 내 API 키로 이어서 보낼 수 있습니다.',
  cancelled: '질문을 취소했습니다.',
  no_cli: '이 구독의 실행 도구를 찾지 못했습니다. 구독 화면에서 설치 상태를 확인해 주세요.',
  feature_extra_usage: '이 질문은 구독의 추가 사용량이 필요해 보내지 않았습니다.',
  subscription_failed: '구독으로 답을 받지 못했습니다. 잠시 뒤 다시 보내 주세요.',
  subscription_timeout: '구독 답이 너무 오래 걸려 멈췄습니다. 잠시 뒤 다시 보내 주세요.',
  subscription_billing_unverified: '추가 과금 없이 보낼 수 있는지 확인하지 못해 보내지 않았습니다.',
  subscription_unverified: '추가 과금 없이 이 구독으로 보낼 수 있는지 확인하지 못했습니다.' })[String(code?.code ?? code ?? '').trim().toLowerCase()] || '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
// Exported for tests: every refusal the main process can send has its own Korean guidance.
export const byokErrorText = errorText;
// The label in front of an answer says which route answered and what the key owner paid.
export function answerLabel(res = {}) {
  if (res.route !== 'byok') return '구독';
  if (res.settlementPending) return '내 API 키, 비용 기록 대기';
  const parts = ['내 API 키', (res.estimatedAtCeiling ? '최대 추정 ' : '추정 ') + fmtUsd(res.chargedMicros)];
  if (res.meterOverrun) parts.push('약속한 사용량 초과');
  return parts.join(', ');
}
// force: account changes always close. Otherwise a dialog waiting for an answer stays open.
export function closeByok({ force = false } = {}) {
  if (!force && activeGuard?.holding()) return false;
  const d = activeDialog; activeDialog = null; activeGuard = null;
  if (d?.open) d.close?.(); d?.remove();
  return true;
}
const PROVIDER = { claude: 'Claude', openai: 'OpenAI', gemini: 'Gemini' };
const dayWords = (day) => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(day || ''); return m ? `${Number(m[1])}월 ${Number(m[2])}일` : String(day || ''); };
/* 「내 API 키」 창. 앱의 다른 창(피드백, dialog.sf)과 같은 카드이고, 위에서부터 지금 상태, 키, 동의와 예산, 한 번 시험해 보기다.
   누를 곳은 한 번에 하나만 채운다: 키가 없으면 「키 등록」, 키가 있고 동의나 예산이 비었으면 「설정 저장」 */
export async function openByok({ subs, row, isCurrent } = {}) {
  if (!closeByok() || !subs?.byok || !row) return;
  const provider = row.service === 'gpt' ? 'openai' : row.service, name = PROVIDER[provider] || provider; let stamp, busy = false, asking = false;
  const dlg = el('dialog', { className: 'sf ky' });
  dlg.setAttribute('aria-labelledby', 'ky-say');
  const alive = () => dlg.isConnected && (typeof isCurrent === 'function' ? Boolean(isCurrent()) : isCurrent !== false);
  const say = (text = '') => { const p = el('p', { className: 'sf-notice', textContent: text }); p.setAttribute('role', 'status'); return p; };
  const btn = (textContent, rest = {}) => el('button', { type: 'button', className: 'ky-btn', textContent, ...rest });
  const field = (label, input) => el('label', { className: 'ky-num' }, el('span', { textContent: label }), input);
  const fact = (k, v) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }));
  const closeBtn = btn('닫기', { className: 'sf-alt', onclick: () => closeByok() });
  const notice = say('상태를 불러오는 중입니다.'), warning = say(), facts = el('dl', { className: 'sf-rows ky-facts' });
  const ansOut = el('p', { className: 'ky-ans' }), pendingBox = el('div', { className: 'ky-line' });
  const pwIn = el('input', { type: 'password', autocomplete: 'off', className: 'ky-key' }), optIn = el('input', { type: 'checkbox' });
  const dailyIn = el('input', { type: 'number', min: '0', step: 'any' }), monthlyIn = el('input', { type: 'number', min: '0', step: 'any' });
  const askIn = el('textarea', { rows: 2, maxLength: 8000 });
  pwIn.setAttribute('aria-label', 'API 키');
  const STOPPED = `결제나 인증 문제로 이 키를 멈췄습니다. ${name}에서 확인한 뒤 「차단 해제」를 눌러 주세요.`;
  // A question in flight may already be billed; closing now would lose the answer.
  const setBusy = (v) => {
    busy = v;
    for (const b of dlg.querySelectorAll('button')) b.disabled = v && (b !== closeBtn || asking);
    closeBtn.title = v && asking ? '답을 받을 때까지 닫을 수 없습니다.' : '';
  };
  const applyState = (st = {}) => {
    if (stamp === undefined) stamp = st.stamp;
    const pol = st.policy || {}, lim = pol.limits || {}, bud = st.budget || {};
    const has = hasItem(pol.registeredProviders, provider), stopped = isTripped(st.circuit), agreed = hasItem(pol.enabledProviders, provider);
    const ready = agreed && Number(lim.dailyMicros) > 0 && Number(lim.monthlyMicros) > 0;
    optIn.checked = agreed;
    ackButton.hidden = !stopped; removeBtn.hidden = !has; askForm.hidden = !has;
    if (stopped && !warning.textContent) warning.textContent = STOPPED;
    else if (!stopped && warning.textContent === STOPPED) warning.textContent = '';
    saveBtn.className = has ? 'ky-btn' : 'ky-btn go'; policyBtn.className = has && !ready ? 'ky-btn go' : 'ky-btn';
    dailyIn.value = String(Number(lim.dailyMicros || 0) / 1e6); monthlyIn.value = String(Number(lim.monthlyMicros || 0) / 1e6);
    const spent = (a, limit) => `${fmtUsd(a?.spentMicros)} / ${fmtUsd(limit)}${Number(a?.reservedMicros) > 0 ? `, 잡아 둔 돈 ${fmtUsd(a.reservedMicros)}` : ''}`;
    facts.replaceChildren(fact('키', has ? '등록됨' : '아직 없음'),
      fact('상태', stopped ? '멈춤' : !has ? '키를 등록하면 쓸 수 있음' : ready ? '쓸 수 있음' : '동의와 예산을 정하면 쓸 수 있음'),
      fact('오늘 쓴 돈', spent(bud.daily, lim.dailyMicros)), fact('이번 달 쓴 돈', spent(bud.monthly, lim.monthlyMicros)));
    pendingBox.replaceChildren();
    if (st.pending?.length) pendingBox.append(el('span', { className: 'ky-note', textContent: '미정산 요청입니다. 키를 쓰는 모든 곳의 것이 함께 보입니다.' }));
    for (const p of st.pending || []) {
      const label = `${dayWords(p.day)} ${fmtUsd(p.reservedMicros)} 요청`;
      pendingBox.append(btn(`${label} 정산하기`, { disabled: busy, title: `번호 끝자리 ${p.receiptId.slice(-8)}`,
        onclick: () => !busy && confirm(`${label}은 실제로 얼마를 썼는지 확인할 수 없습니다. 잡아 둔 금액을 모두 쓴 것으로 적을까요?`) &&
          run('reconcile', { receiptId: p.receiptId, confirmed: true }, '정산했습니다.') }));
    }
  };
  const run = async (action, fields, okMsg) => {
    if (busy || !alive()) return null;
    asking = action === 'ask';
    setBusy(true);
    try {
      const res = await subs.byok(action, { provider, accountId: row.id, stamp, ...fields });
      if (!alive()) return null;
      if (['account_changed','authentication_required'].includes(res?.code) || (stamp !== undefined && res?.stamp !== undefined && res.stamp !== stamp)) {
        closeByok({ force: true }); return null;
      }
      if (!res?.ok) { notice.textContent = errorText(res?.code); return null; }
      if (action === 'state' || res.policy || res.budget) applyState(res);
      else {
        const st = await subs.byok('state', { provider, accountId: row.id, stamp }).catch(() => null);
        if (!alive()) return null;
        if (['account_changed','authentication_required'].includes(st?.code) || (st?.ok && st.stamp !== stamp)) { closeByok({ force: true }); return null; }
        if (!st?.ok) {
          if (action === 'ask') {
            notice.textContent = '답을 받았습니다. 예산 표시를 갱신하지 못했습니다.';
            return res;
          }
          notice.textContent = errorText(st?.code); return null;
        }
        applyState(st);
      }
      notice.textContent = okMsg; return res;
    } catch {
      if (alive()) notice.textContent = errorText(); return null;
    } finally { asking = false; if (alive()) setBusy(false); }
  };
  const saveKey = () => {
    if (busy) return;
    const key = pwIn.value.trim(); pwIn.value = '';
    return key ? run('register', { key }, '키를 등록했습니다.') : (notice.textContent = 'API 키를 먼저 붙여 넣어 주세요.');
  };
  pwIn.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); saveKey(); } };
  const saveBtn = btn('키 등록', { onclick: saveKey }), policyBtn = btn('설정 저장', { type: 'submit' });
  const removeBtn = btn('키 지우기', { className: 'ky-btn out', hidden: true, onclick: () => !busy && confirm(`이 PC에 저장한 ${name} 키를 지울까요?`) && run('remove', {}, '키를 지웠습니다.') });
  const ackButton = btn('차단 해제', { hidden: true,
    onclick: () => !busy && confirm(`${name} 계정의 결제나 인증 문제를 해결하고 미정산 금액을 확인하셨나요? 확인을 누르면 이 키를 다시 씁니다.`) &&
      run('ack', { confirmed: true }, '차단을 해제했습니다.') });
  const keyBox = el('section', { className: 'ky-sec' }, el('h3', { textContent: 'API 키' }),
    el('p', { className: 'ky-note', textContent: `${name}에서 만든 키를 붙여 넣습니다. 키는 이 PC에 암호로 잠가 두고, 이 PC의 ${name} 계정들이 함께 씁니다.` }),
    el('div', { className: 'ky-line' }, pwIn, saveBtn, removeBtn, ackButton));
  const cfgForm = el('form', { className: 'ky-sec', onsubmit: (e) => {
    e.preventDefault();
    const dailyMicros = toMicros(dailyIn.value), monthlyMicros = toMicros(monthlyIn.value);
    return dailyMicros === null || monthlyMicros === null ? (notice.textContent = '하루 예산과 한 달 예산을 숫자로 적어 주세요.') : run('policy', { enabled: optIn.checked, dailyMicros, monthlyMicros }, '저장했습니다.');
  } }, el('h3', { textContent: '동의와 예산' }),
    el('label', { className: 'ky-agree' }, optIn, el('span', { textContent: `구독을 쓸 수 없을 때 이 키로 이어서 일합니다. 사용료는 ${name}에 직접 냅니다.` })),
    el('div', { className: 'ky-line' }, field('하루 예산($)', dailyIn), field('한 달 예산($)', monthlyIn), policyBtn),
    el('p', { className: 'ky-note', textContent: '예산은 Claude, OpenAI, Gemini 키가 함께 씁니다. 하루는 오전 9시에, 한 달은 1일 오전 9시에 새로 셉니다.' }),
    pendingBox);
  const askForm = el('form', { className: 'ky-sec', hidden: true, onsubmit: async (e) => {
    e.preventDefault();
    if (busy) return;
    ansOut.textContent = '';
    const text = askIn.value.trim();
    if (!text) return void (notice.textContent = '물어볼 말을 먼저 적어 주세요.');
    const res = await run('ask', { text, requestId: crypto.randomUUID() }, '답을 받았습니다.');
    if (res && alive()) {
      ansOut.textContent = `[${answerLabel(res)}] ${res.value ?? ''}`;
      if (res.settlementPending) notice.textContent = PAID_PENDING;
      if (res.meterOverrun) warning.textContent = errorText('meter_overrun');
    }
  } }, el('h3', { textContent: '한 번 시험해 보기' }),
    el('label', { className: 'ky-ask' }, el('span', { className: 'ky-note', textContent: '구독이 먼저 답하고, 한도를 다 썼을 때만 이 키가 답합니다. 답 앞에 어느 쪽인지 적힙니다.' }), askIn),
    el('div', { className: 'ky-line' }, btn('질문 보내기', { type: 'submit' })), ansOut);
  const offByok = subs.onByokEvent?.(event => {
    if (!alive() || !dlg.open) return;
    if (event?.type === 'budget_warning') warning.textContent = (event.period === 'day' ? '하루' : '한 달') + ' 예산의 80%를 썼습니다. 잡아 둔 금액도 함께 센 값입니다.';
    if (event?.type === 'circuit_opened' && event.provider === provider) warning.textContent = errorText(event.reason);
  });
  dlg.addEventListener('cancel', (e) => { if (asking) e.preventDefault(); });
  dlg.addEventListener('close',()=>offByok?.(),{once:true});
  dlg.addEventListener('close', () => { if (activeDialog === dlg) { activeDialog = null; activeGuard = null; } dlg.remove(); });
  const head = el('h2', { className: 'sf-say', id: 'ky-say', tabIndex: -1, textContent: `구독을 쓸 수 없을 때 대신 쓸 ${name} 키입니다.` });
  dlg.append(el('div', { className: 'sf-card' }, el('p', { className: 'sf-meta', textContent: '내 API 키' }), head,
    facts, keyBox, cfgForm, askForm, el('div', { className: 'sf-acts' }, notice, warning, el('p', { className: 'sf-btns' }, closeBtn))));
  document.body.append(activeDialog = dlg);
  activeGuard = { holding: () => asking && alive() };
  if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  head.focus?.();
  // 등록한 키가 없으면 바로 붙여 넣게 키 칸에서 시작한다
  if (await run('state', {}, '') && removeBtn.hidden && alive()) pwIn.focus?.();
}
