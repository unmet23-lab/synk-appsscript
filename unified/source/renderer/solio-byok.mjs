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
  invalid_policy: '자동 전환을 사용하려면 일별·월별 예산을 모두 입력해 주세요.',
  key_unavailable: '사용 가능한 키를 먼저 등록해 주세요.',
  subscription_auth: '구독 로그인이 만료되었습니다. 해당 계정에 다시 로그인해 주세요.',
  invalid_key: 'API 키가 올바르지 않거나 권한이 없습니다. 키를 다시 확인해 주세요.',
  quota: '공급자 계정의 한도나 잔액이 부족합니다. 결제 상태를 확인해 주세요.',
  insufficient_quota: '공급자 계정의 한도나 잔액이 부족합니다. 결제 상태를 확인해 주세요.',
  secure_storage_not_ready: '이 기기의 보안 저장소를 아직 사용할 수 없습니다. 앱을 다시 실행해 주세요.',
  opt_in_required: '구독 한도 소진 시 내 API 키 사용에 먼저 동의해 주세요.',
  consent_or_budget_missing: '구독 한도 소진 시 내 API 키 사용에 먼저 동의해 주세요.',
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
  if (res.settlementPending) return '내 API 키 · 비용 기록 대기';
  const parts = ['내 API 키', (res.estimatedAtCeiling ? '최대 추정 ' : '추정 ') + fmtUsd(res.chargedMicros)];
  if (res.meterOverrun) parts.push('약속한 사용량 초과');
  return parts.join(' · ');
}
// force: account changes always close. Otherwise a dialog waiting for an answer stays open.
export function closeByok({ force = false } = {}) {
  if (!force && activeGuard?.holding()) return false;
  const d = activeDialog; activeDialog = null; activeGuard = null;
  if (d?.open) d.close?.(); d?.remove();
  return true;
}
export async function openByok({ subs, row, isCurrent } = {}) {
  if (!closeByok() || !subs?.byok || !row) return;
  const provider = row.service === 'gpt' ? 'openai' : row.service; let stamp, busy = false, asking = false;
  const dlg = el('dialog', { style: 'padding:16px;width:420px;max-width:calc(100vw - 24px);max-height:90vh;box-sizing:border-box;overflow:auto;font:14px/1.5 system-ui,sans-serif;border:1px solid #888;border-radius:8px' });
  dlg.setAttribute('aria-label', '질문과 내 API 키 설정');
  const alive = () => dlg.isConnected && (typeof isCurrent === 'function' ? Boolean(isCurrent()) : isCurrent !== false);
  const closeBtn = el('button', { type: 'button', textContent: '닫기', onclick: () => closeByok() });
  const info = el('p', { style: 'margin:0 0 4px', textContent: `${provider} (${row.id})` }), notice = el('p', { style: 'margin:0 0 6px;font-weight:600', textContent: '상태 불러오는 중...' });
  const scopeNote = el('p', {textContent:'키와 동의는 이 PC에서 같은 공급자의 구독 계정들이 공유합니다. 일별·월별 예산은 이 회원의 세 공급자가 함께 쓰며 UTC 기준으로 갱신됩니다.'});
  const warning = el('p', {style:'margin:0'});
  warning.setAttribute('role','status');
  notice.setAttribute('role','status');
  const ansOut = el('p', { style: 'margin:4px 0 0;white-space:pre-wrap;word-break:break-word' }), pendingBox = el('div', { style: 'display:flex;gap:4px;flex-wrap:wrap' });
  const pwIn = el('input', { type: 'password', autocomplete: 'off', style: 'width:130px' }), optIn = el('input', { type: 'checkbox' });
  const dailyIn = el('input', { type: 'number', min: '0', step: 'any', style: 'width:68px' }), monthlyIn = el('input', { type: 'number', min: '0', step: 'any', style: 'width:68px' });
  const askIn = el('textarea', { rows: 2, maxLength: 8000, style: 'width:100%;box-sizing:border-box;margin-top:2px' });
  // A question in flight may already be billed; closing now would lose the answer.
  const setBusy = (v) => {
    busy = v;
    for (const b of dlg.querySelectorAll('button')) b.disabled = v && (b !== closeBtn || asking);
    closeBtn.title = v && asking ? '답을 받을 때까지 닫을 수 없습니다.' : '';
  };
  const applyState = (st = {}) => {
    if (stamp === undefined) stamp = st.stamp;
    const pol = st.policy || {}, lim = pol.limits || {}, bud = st.budget || {};
    optIn.checked = hasItem(pol.enabledProviders, provider);
    ackButton.hidden = !isTripped(st.circuit);
    dailyIn.value = String(Number(lim.dailyMicros || 0) / 1e6); monthlyIn.value = String(Number(lim.monthlyMicros || 0) / 1e6);
    const name = {claude:'Claude',openai:'OpenAI',gemini:'Gemini'}[provider];
    info.textContent = `${name} · 키 ${hasItem(pol.registeredProviders,provider) ? '등록됨' : '미등록'} · ${isTripped(st.circuit) ? '유료 요청 차단됨' : '정상'}`;
    const totals = [['오늘', bud.daily, lim.dailyMicros], ['이번 달', bud.monthly, lim.monthlyMicros]];
    for (const [period, amount, limit] of totals) {
      info.append(el('span', {style:'display:block',textContent:`${period} 사용 ${fmtUsd(amount?.spentMicros)}, 예약 ${fmtUsd(amount?.reservedMicros)}, 한도 ${fmtUsd(limit)}`}));
    }
    pendingBox.replaceChildren();
    if(st.pending?.length)pendingBox.append(el('span',{textContent:'이 회원의 미정산 요청 (모든 공급자)'}));
    for(const p of st.pending || []) {
      const label=`${p.day} · ${p.receiptId.slice(-8)} · ${fmtUsd(p.reservedMicros)}`;
      pendingBox.append(el('button',{type:'button',disabled:busy,textContent:'예약 정산 '+label,
        onclick:()=>!busy && confirm(label+' 요청의 사용량을 확인할 수 없어 예약액 전부를 추정 정산합니다. 진행할까요?') &&
          run('reconcile',{receiptId:p.receiptId,confirmed:true},'예약액을 정산했습니다.')}));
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
            notice.textContent = '답변을 받았습니다. 예산 표시를 갱신하지 못했습니다.';
            return res;
          }
          notice.textContent=errorText(st?.code); return null;
        }
        applyState(st);
      }
      if (okMsg) notice.textContent = okMsg; return res;
    } catch {
      if (alive()) notice.textContent = errorText(); return null;
    } finally { asking = false; if (alive()) setBusy(false); }
  };
  const saveKey = () => {
    if (busy) return;
    const key = pwIn.value.trim(); pwIn.value = '';
    return key ? run('register', { key }, '키 등록 완료') : (notice.textContent = '실패: API 키를 입력하세요.');
  };
  pwIn.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); saveKey(); } };
  const ackButton=el('button',{type:'button',hidden:true,textContent:'차단 해제',
    onclick:()=>!busy && confirm('공급자 계정의 문제를 해결하고 미결 금액을 확인했습니까? 내 API 키 요청을 다시 허용합니다.') &&
      run('ack',{confirmed:true},'차단을 해제했습니다.')});
  const cfgForm = el('form', { style: 'display:grid;gap:4px;margin-bottom:6px', onsubmit: (e) => {
    e.preventDefault();
    const dailyMicros = toMicros(dailyIn.value), monthlyMicros = toMicros(monthlyIn.value);
    return dailyMicros === null || monthlyMicros === null ? (notice.textContent = '실패: 예산을 올바르게 입력하세요.') : run('policy', { enabled: optIn.checked, dailyMicros, monthlyMicros }, '정책 저장 완료');
  } },
    el('div', { style: 'display:flex;gap:4px;align-items:center;flex-wrap:wrap' }, el('label', {}, 'API 키 ', pwIn), el('button', { type: 'button', textContent: '키 등록', onclick: saveKey }), el('button', { type: 'button', textContent: '키 삭제', onclick: () => !busy && confirm('저장된 내 API 키를 삭제할까요?') && run('remove', {}, '키를 삭제했습니다.') })),
    el('div', { style: 'display:flex;gap:6px;align-items:center;flex-wrap:wrap' }, el('label', {}, optIn, ' 이 구독의 한도가 소진되면 내 API 키로 자동 전환하고 사용료를 공급자에 직접 냅니다.'), el('label', {}, '일($) ', dailyIn), el('label', {}, '월($) ', monthlyIn), el('button', { type: 'submit', textContent: '예산과 동의 저장' }), ackButton),
    pendingBox);
  const askForm = el('form', { style: 'display:grid;gap:4px', onsubmit: async (e) => {
    e.preventDefault();
    if (busy) return;
    ansOut.textContent = '';
    const text = askIn.value.trim();
    if (!text) return void (notice.textContent = '실패: 질문을 입력하세요.');
    const res = await run('ask', { text, requestId: crypto.randomUUID() }, '응답 완료');
    if (res && alive()) {
      ansOut.textContent = `[${answerLabel(res)}] ${res.value ?? ''}`;
      if (res.settlementPending) notice.textContent = PAID_PENDING;
      if (res.meterOverrun) warning.textContent = errorText('meter_overrun');
    }
  } }, el('label', {}, '질문 ', askIn), el('div', { style: 'display:flex;gap:4px' }, el('button', { type: 'submit', textContent: '질문 보내기' }), closeBtn), ansOut);
  const offByok=subs.onByokEvent?.(event=>{
    if(!alive() || !dlg.open)return;
    if(event?.type==='budget_warning')warning.textContent=(event.period==='day'?'일':'월')+' 예산의 80%에 도달했습니다. 예약된 금액도 포함합니다.';
    if(event?.type==='circuit_opened' && event.provider===provider)warning.textContent=errorText(event.reason);
  });
  dlg.addEventListener('cancel', (e) => { if (asking) e.preventDefault(); });
  dlg.addEventListener('close',()=>offByok?.(),{once:true});
  dlg.addEventListener('close', () => { if (activeDialog === dlg) { activeDialog = null; activeGuard = null; } dlg.remove(); });
  dlg.append(el('strong',{textContent:'질문과 내 API 키'}), info, scopeNote, notice, warning, cfgForm, askForm); document.body.append(activeDialog = dlg);
  activeGuard = { holding: () => asking && alive() };
  if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  await run('state', {}, '상태 확인 완료');
}
