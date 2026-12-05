/* 솔리오 「사람 멘토에게 받기」 1단계의 상태와 장면(정본 설계 docs/디자인/솔리오_추가기능_20261130/커뮤니티_사람멘토_설계.md 2.1 · 2.2). DOM이 없다.
   api: window.synkDesktop.solioMentor { snapshot(), act(action, args), onChanged(cb) }. 본체(main의 solio-mentor.cjs)가 저장 · 서버 길을 맡는다.
   다섯 걸음: 1 AI 사전 점검 → 2 의뢰서 → 3 익명화 미리보기와 가림 고르기 → 4 고칠 수 없는 최종 미리보기와 건별 외부 전송 동의 → 5 진행 상태와 받은 피드백.
   고칠 것은 모두 동의 앞(1~3)에서 끝낸다. 4에서 고치려면 「돌아가 고치기」로 3으로 간다. 동의 체크는 해시에 묶여 내용이 바뀌면 풀린다 */
import { PERSPECTIVES, MENTOR_PRICE, CONSENT_TEXT, PRECHECK_AI_NOTICE, PRECHECK_READ_NOTICE, LIMITS, buildRequest, checkRequestForm, consentStillValid, feedbackRows, statusText,
  dateText, FEEDBACK_DECISIONS, originalSection, APPLY_TEXT_MAX, isFinal } from './solio-mentor-model.mjs';

export { originalSection };

/* 걸음 번호: 3 익명화 미리보기, 4 최종 확인과 동의 */
const MASK_STEP = 3, FINAL_STEP = 4;
const won = n => `${Number(n).toLocaleString('ko-KR')}원`;
const FORM_TEXT = {
  TITLE_REQUIRED: '의뢰 제목을 적어 주세요. 낼 공모전이나 지원사업 이름이면 됩니다.',
  PERSPECTIVE_COUNT: '받고 싶은 관점을 하나에서 셋까지 골라 주세요.',
  TITLE_TOO_LONG: `의뢰 제목은 관점 괄호까지 ${LIMITS.title}자 안으로 줄여 주세요.`,
  QUESTION_REQUIRED: '멘토에게 묻고 싶은 것을 한 줄 이상 적어 주세요.',
  QUESTION_LINES: `질문은 ${LIMITS.questionLines}줄까지 받습니다.`,
  QUESTION_TOO_LONG: `질문 한 줄은 ${LIMITS.questionLine}자 안으로 적어 주세요.`,
};
export const DECISION_LABEL = Object.freeze({ apply: '반영', later: '나중에', disagree: '동의하지 않음' });
/* 본체 code → 손님에게 보일 한 줄. action은 그 code가 나온 동작이다(같은 EXPIRED라도 이의 마감과 예약 만료는 다르다) */
export function mentorCodeText(code, action = '') {
  if (code === 'EXPIRED' && action === 'dispute') return '피드백 제출 후 7일이 지나 이의를 제기할 수 없습니다.';
  if (code === 'NOT_ELIGIBLE' && action === 'dispute') return '서버에서 지운 의뢰이거나 이미 이의를 낸 의뢰라 이의를 제기할 수 없습니다.';
  switch (code) {
    case 'CONSENT_CHANGED': return '보낼 내용이 동의한 때와 달라졌습니다. 바뀐 익명화 미리보기부터 다시 보고 동의해 주세요.';
    case 'CONSENT_REQUIRED': return '동의 칸에 체크해야 보낼 수 있습니다.';
    case 'PLAN_MISSING': return '이 PC에 저장된 사업계획서 심사 결과가 없습니다. 사업계획서 방에서 계획서를 먼저 놓아 주세요.';
    case 'SIGN_IN_REQUIRED': case 'AUTH_CHANGED': return 'SYNK 로그인이 바뀌었습니다. 다시 로그인한 뒤 열어 주세요.';
    case 'NOT_CONFIGURED': return '사람 멘토 의뢰를 아직 열지 못했습니다. 준비되면 이 자리에서 바로 됩니다. 보낸 것은 없습니다.';
    case 'PAYMENT_FAILED': return '결제가 완료되지 않아 의뢰가 접수되지 않았습니다. 다시 시도해 주세요.';
    case 'NO_TICKET': return '쓸 수 있는 티켓이 없습니다.';
    case 'HASH_MISMATCH': return '서버가 받은 내용이 동의한 내용과 달라 접수하지 않았습니다. 다시 시도해 주세요.';
    case 'EXPIRED': return '예약 시간이 지났습니다. 결제 매입 여부와 파일 상태를 확인한 뒤 접수하거나 자동으로 되돌립니다.';
    case 'IN_PROGRESS': case 'UPLOAD_IN_PROGRESS': return '앞 요청이 아직 처리 중입니다. 잠시 뒤 상태를 다시 확인합니다.';
    case 'CANCELLED': return '취소된 의뢰입니다.';
    case 'ALREADY_SUBMITTED': return '멘토가 이미 피드백을 냈습니다. 취소 대신 7일 안에 이의를 낼 수 있습니다.';
    case 'NOT_ELIGIBLE': return '지금은 이 일을 할 수 없는 상태입니다.';
    case 'BUSY': return '이미 보내고 있습니다.';
    case 'NETWORK': return '서버에 닿지 못했습니다. 인터넷 연결을 본 뒤 다시 확인해 주세요. 결제나 접수를 짐작해 알려 드리지 않고, 다시 켤 때 서버에 물어 정확히 알려 드립니다.';
    default: return code ? '지금은 처리하지 못했습니다. 잠시 뒤 다시 해 주세요.' : '';
  }
}

export function createSolioMentorRoom({ api = null, changed = () => {}, now = () => Date.now() } = {}) {
  // snapGen: 화면 상태(snap)를 채운 load의 세대
  let snap = null, snapGen = 0, opened = false, off = null, gen = 0, memo = { key: '', value: null };
  const draft = { loaded: false, code: null, precheck: null, planText: '', titleBase: '', perspectives: ['사업성'], question: '', extraMasks: [], unmask: [], allowReassign: true, maskInput: '' };
  // 이의 사유는 의뢰마다 따로 둔다(A에 쓰던 사유가 B의 칸에 채워져 B로 나가지 않게)
  const ui = { step: 1, agreedHash: '', acting: null, said: '', formCode: null, selected: null, disputeById: {}, live: '', preparing: false, confirmDelete: null, suggest: null };
  const call = (name, ...a) => { try { return typeof api?.[name] === 'function' ? Promise.resolve(api[name](...a)).catch(() => ({ ok: false, code: 'NETWORK' })) : Promise.resolve({ ok: false, code: 'NOT_AVAILABLE' }); } catch { return Promise.resolve({ ok: false, code: 'NOT_AVAILABLE' }); } };
  const request = () => {
    // 계획서 글 전체로 가린다(앞 64자만 보면 뒤의 금액 한 글자가 바뀐 계획서에 옛 가린 글과 동의 해시를 다시 쓴다)
    const key = JSON.stringify([draft.planText, draft.titleBase, draft.perspectives, draft.question, draft.extraMasks, draft.unmask, draft.allowReassign]);
    if (memo.key !== key || !memo.value) memo = { key, value: buildRequest(draft) };
    return memo.value;
  };
  /* 받은 스냅샷을 돌려준다. 그사이 더 새 load가 시작됐으면 화면 상태(snap)는 그쪽이 바꾸지만, 부른 쪽에는 이번에 받은 것을 그대로 돌려준다 */
  // 진행 중인 조회(inFlightRefresh)와 차례(refreshSeq). 끝난 조회 가운데 가장 새것(done)을 open이 대조 판단에 쓴다(r4 GA13)
  let inFlightRefresh = null, refreshSeq = 0, done = { seq: 0, value: null };
  function load() {
    const my = ++gen, seq = ++refreshSeq;
    const p = (async () => {
      const next = await call('snapshot');
      if (seq > done.seq) done = { seq, value: next };
      if (!opened) return next;
      if (my === gen) { snap = next; snapGen = my; changed(); }
      return next;
    })();
    const entry = { seq, p };
    inFlightRefresh = entry;
    const clear = () => { if (inFlightRefresh === entry) inFlightRefresh = null; };
    p.then(clear, clear);
    return p;
  }
  async function prepare() {
    ui.preparing = true;
    let r;
    try { r = await call('act', 'prepare', {}); } finally { ui.preparing = false; }
    draft.loaded = true; draft.code = r?.ok ? null : r?.code || 'NETWORK'; draft.precheck = r?.precheck || null;
    draft.planText = r?.ok ? r.planText || '' : '';
    if (r?.ok && !draft.titleBase) draft.titleBase = r.titleBase || '';
    if (opened) changed();
  }
  function allRequests() { return snap?.ok ? snap.requests || [] : []; }
  function selectedRequest() { return allRequests().find(r => r.requestId === ui.selected) || null; }
  /* 지금 화면이 보이는 의뢰: 고른 것, 없으면 맨 위 것(5걸음 화면과 같은 규칙) */
  function shownRequest(requestId) { const list = allRequests(); return list.find(x => x.requestId === requestId) || selectedRequest() || list[0] || null; }
  /* 1걸음에서 의뢰서로 넘어가도 되는지: 준비가 끝났고 계획서가 있고 막힘이 없어야 한다 */
  const precheckReady = () => draft.loaded && !ui.preparing && !!draft.planText && !draft.code;

  function scene() {
    if (!snap) return { kind: 'loading' };
    if (snap.ok === false) return { kind: 'closed', head: '사람 멘토에게 받기', say: mentorCodeText(snap.code) };
    const requests = snap.requests || [];
    const base = { step: ui.step, steps: ['AI 사전 점검', '의뢰서', '익명화 미리보기', '최종 확인과 동의', '진행과 피드백'], acting: ui.acting, said: ui.said, live: ui.live,
      history: requests.length ? { label: `보낸 의뢰 ${requests.length}건 보기`, act: 'goto', arg: '5' } : null };
    if (ui.step === 1) {
      const p = draft.precheck;
      return { ...base, kind: 'precheck', head: '보내기 전에 AI 심사 결과로 먼저 살펴봅니다.',
        sub: PRECHECK_READ_NOTICE + ' 이 걸음에서는 아무것도 밖으로 보내지 않습니다.',
        lines: !draft.loaded || ui.preparing ? ['불러오는 중입니다.'] : p?.hasResult ? p.lines : ['저장된 AI 심사 결과가 없습니다.'],
        warn: p?.warn || '', notice: PRECHECK_AI_NOTICE,
        fine: '새 AI 심사가 필요하면 사업계획서 방에서 따로 동의받고 돌립니다. 사람 멘토 전송 동의와는 별개입니다.',
        blocked: draft.code ? mentorCodeText(draft.code) : '',
        next: precheckReady() ? { label: p?.warn ? '빈칸은 두고 의뢰서 쓰기' : '의뢰서 쓰기', act: 'next' } : null };
    }
    if (ui.step === 2) {
      return { ...base, kind: 'form', head: '멘토에게 무엇을 물을지 적어 주세요.',
        sub: `한 건에 ${won(MENTOR_PRICE.amountKrw)}입니다. 서버로 나가는 자유 입력은 의뢰 제목과 질문 두 가지뿐입니다.`,
        title: { value: draft.titleBase, label: '의뢰 제목', hint: '낼 공모전이나 지원사업 이름. 고른 관점은 제목 끝 괄호로 붙습니다.' },
        perspectives: PERSPECTIVES.map(p => ({ label: p, on: draft.perspectives.includes(p), disabled: !draft.perspectives.includes(p) && draft.perspectives.length >= 3 })),
        question: { value: draft.question, label: '멘토에게 묻고 싶은 것 (세 줄까지)', rows: 3 },
        // 나갈 제목은 실제로 보낼 가린 제목이다(원문 제목이 아니다)
        preview: request().title, error: ui.formCode ? FORM_TEXT[ui.formCode] || '' : '',
        back: { label: '앞으로', act: 'prev' }, next: { label: '익명화 미리보기', act: 'next' } };
    }
    if (ui.step === 3) {
      const r = request();
      return { ...base, kind: 'mask', head: '멘토에게 갈 글을 가렸습니다. 나란히 보고 고르세요.',
        sub: '회사 이름, 사람 이름, 메일, 전화, 주소, 사업자 번호, 계좌, 고객사 이름을 찾아 바꿨습니다. 더 가릴 말을 넣거나 필요한 가림만 풀 수 있습니다.',
        original: r.original.text, masked: r.packet,
        items: [...r.detections.map(d => ({ id: d.id, label: d.label, original: d.original, token: d.token, masked: d.masked, count: d.count, warn: d.warn, extra: d.kind === 'extra',
          act: d.kind === 'extra' ? { label: '추가 가림 빼기', act: 'unextra', arg: d.original } : d.locked ? null : d.masked ? { label: '가림 풀기', act: 'unmask', arg: d.id } : { label: '다시 가리기', act: 'remask', arg: d.id } })),
          // 목록에 따로 서지 않은 추가 가림(본문에서 못 찾음 · 자동 검출이나 다른 추가 가림과 겹쳐 함께 가림)도 까닭과 함께 보이고 뺄 수 있게 한다
          ...draft.extraMasks.filter(x => !r.detections.some(d => d.kind === 'extra' && d.original === x)).map(x => {
            const info = (r.extraMasks || []).find(e => e.phrase === x.trim()) || { matched: false, overlapped: false };
            const why = !info.matched ? '본문에서 찾지 못했습니다(띄어쓰기·대소문자 확인)' : info.overlapped ? '자동 검출과 함께 가렸습니다' : '다른 더 가릴 말과 함께 가렸습니다';
            return { id: 'extra:' + x, label: '가림', original: x, token: info.matched ? '함께 가림' : '찾지 못함', masked: info.matched, count: 0, matched: info.matched, overlapped: info.overlapped,
              warn: why, extra: true, act: { label: '추가 가림 빼기', act: 'unextra', arg: x } };
          })],
        free: [{ name: '의뢰 제목', from: r.original.title, to: r.title }, { name: '질문', from: r.original.question, to: r.question }],
        maskInput: { value: draft.maskInput, label: '더 가릴 말', add: { label: '가리기', act: 'mask-add' } },
        back: { label: '의뢰서 고치기', act: 'prev' }, next: { label: '최종 미리보기', act: 'next' } };
    }
    if (ui.step === 4) {
      const r = request(), agreed = consentStillValid(ui.agreedHash, r);
      return { ...base, kind: 'final', head: '서버로 나가는 것은 아래 다섯 가지가 전부입니다.', sub: '이 화면에서는 고칠 수 없습니다. 고치려면 「돌아가 고치기」를 누르세요.',
        sends: [
          { n: '①', name: '익명화 요약 본문', value: r.packet, long: true },
          { n: '②', name: '가림을 푼 칸', value: r.unmaskedFields.length ? r.unmaskedFields.map(f => `${f.field}: ${f.value}`).join('\n') : '없음' },
          { n: '③', name: '의뢰 제목', value: r.title },
          { n: '④', name: '질문', value: r.question },
          { n: '⑤', name: '다시 배정', value: r.allowReassign ? '첫 멘토가 맡지 못하면 다른 멘토에게 다시 배정' : '다시 배정하지 않고 취소 · 전액 환불' },
        ],
        edit: { label: '돌아가 고치기', act: 'prev' },
        consent: { lines: [CONSENT_TEXT.sends, CONSENT_TEXT.notSent, CONSENT_TEXT.retention, CONSENT_TEXT.reassign, CONSENT_TEXT.price, CONSENT_TEXT.once],
          // 보내는 중에는 고름을 잠근다(보낸 해시와 화면의 고름이 어긋나지 않게)
          reassign: [{ label: '다른 멘토에게 다시 배정해도 됩니다', value: 'yes', on: r.allowReassign, disabled: !!ui.acting }, { label: '다시 배정하지 않고 취소', value: 'no', on: !r.allowReassign, disabled: !!ui.acting }],
          check: { label: CONSENT_TEXT.check, on: agreed, disabled: !!ui.acting }, send: { label: CONSENT_TEXT.button, act: 'send', disabled: !agreed || !!ui.acting },
          unmaskWarn: r.unmaskedFields.length ? `가림을 푼 ${r.unmaskedFields.length}칸은 멘토가 그대로 봅니다.` : '' } };
    }
    // 5: 진행과 피드백
    const sel = shownRequest();
    const sayOf = r => (r.state === 'reserved' && r.expired ? statusText(r.state, r.payment, { expired: true }) : r.notice || statusText(r.state, r.payment, { expired: r.expired === true }));
    return { ...base, kind: 'status', head: sel ? sel.title : '보낸 의뢰가 없습니다.', sub: sel ? sayOf(sel) : '',
      list: requests.map(r => ({ id: r.requestId, title: r.title, on: sel?.requestId === r.requestId, when: dateText(r.consentedAt), say: sayOf(r) })),
      detail: sel ? detailOf(sel) : null,
      fresh: { label: '새 의뢰 쓰기', act: 'restart' }, refresh: { label: '상태 다시 확인', act: 'reconcile' } };
  }
  function detailOf(r) {
    const canCancel = ['reserved', 'open', 'assigned'].includes(r.state) && !r.purged && !r.deleting;
    // 환불 · 만료 · 취소된 의뢰도 서버 행이 자동 파기되기 전이면 손님이 바로 지울 수 있다
    const canDelete = !r.purged && !r.deleting && !r.gone;
    const resume = r.step !== 'done' && r.step !== 'failed' && r.state === 'reserved' && !r.deleting && !r.expired;
    const originals = r.originals && typeof r.originals === 'object' ? r.originals : {}, applied = r.applied && typeof r.applied === 'object' ? r.applied : {};
    const sug = ui.suggest && ui.suggest.requestId === r.requestId ? ui.suggest : null;
    const rows = feedbackRows(r.feedback, r.decisions).map(row => ({ ...row,
      // 비교할 원문은 그 의뢰를 보낼 때의 계획서에서 본체가 찾아 준 것이다(지금 새로 연 다른 계획서가 아니다)
      original: typeof originals[row.key] === 'string' ? originals[row.key] : '',
      applied: typeof applied[row.key]?.text === 'string' ? applied[row.key].text : '',
      suggest: sug && sug.itemKey === row.key ? { original: sug.original, value: sug.text, loading: !!sug.loading,
        apply: { label: '이대로 적용', act: 'apply-confirm', arg: `${r.requestId}|${row.key}`, disabled: !!sug.loading || !String(sug.text || '').trim() },
        cancel: { label: '취소', act: 'apply-cancel' } } : null,
      choices: row.decidable ? FEEDBACK_DECISIONS.map(d => ({ label: d === 'apply' && row.decision === 'apply' ? '반영 거두기' : DECISION_LABEL[d], act: 'decide', arg: `${r.requestId}|${row.key}|${d}`, on: row.decision === d })) : [] }));
    return {
      id: r.requestId, sent: [{ name: '의뢰 제목', value: r.title }, { name: '질문', value: r.question }],
      purge: r.purgeAt ? `서버 파기 예정: ${dateText(r.purgeAt)} (동의 시각부터 30일을 넘기지 않습니다)` : '',
      rows, hasFeedback: rows.length > 0,
      stars: r.feedback ? [1, 2, 3, 4, 5].map(n => ({ n, on: (r.stars || 0) >= n, act: 'rate', arg: `${r.requestId}|${n}`, label: `별 ${n}개` })) : null,
      dispute: r.disputeOpen ? { label: '이의 제기', act: 'dispute', arg: r.requestId, value: ui.disputeById[r.requestId] || '', hint: '멘토가 피드백을 제출한 시각부터 7일 안에 한 번 낼 수 있습니다.' } : null,
      disputed: r.disputedAt ? `이의를 ${dateText(r.disputedAt)}에 냈습니다.` : '',
      acts: [resume ? { label: '이어서 올리기', act: 'resume', arg: r.requestId, main: true } : null,
        canCancel ? { label: '의뢰 취소', act: 'cancel', arg: r.requestId } : null,
        canDelete && ui.confirmDelete !== r.requestId ? { label: '지금 지우기', act: 'delete', arg: r.requestId } : null,
        r.state === 'submitted' && !r.feedback ? { label: '피드백 받기', act: 'fetch', arg: r.requestId, main: true } : null].filter(Boolean),
      deleting: r.deleting ? statusText('deleting') : '',
      // 「지금 지우기」는 한 번 더 확인한다. 서버 의뢰 기록이 없어지면 이의 제기도 할 수 없다
      // 멘토가 이미 피드백을 냈는데 아직 받지 않았으면 환불되지 않고 받지 않은 피드백까지 지워진다고 정직하게 알린다
      deleteConfirm: canDelete && ui.confirmDelete === r.requestId ? { say: '서버에서 바로 지우면 멘토가 더는 볼 수 없고, 이의 제기를 할 수 없습니다.' + (r.feedback ? ' 받은 피드백 사본은 이 PC에 그대로 남습니다.'
        : r.state === 'submitted' ? ' 멘토가 이미 피드백을 제출했습니다. 지금 지우면 받지 않은 피드백까지 서버에서 바로 지워지며 환불되지 않습니다.' : ' 피드백 전이면 결제나 이용권은 돌려드립니다.'),
        yes: { label: '서버에서 지우기', act: 'delete-confirm', arg: r.requestId }, no: { label: '그대로 두기', act: 'delete-cancel' } } : null,
    };
  }

  /* 입력칸: 글은 그리지 않고 바로 담는다(초점 · 커서를 지킨다). 고름(체크 · 라디오)은 다시 그린다 */
  function input(field, value) {
    const v = typeof value === 'string' ? value : '';
    // 보내는 중에는 다시 배정 · 동의 고름을 받지 않는다(이미 보낸 해시의 고름을 바꾸거나 동의를 풀지 않게)
    if (ui.acting === 'send' && (field === 'reassign' || field === 'agree')) return;
    if (field === 'title') draft.titleBase = v.slice(0, 200);
    else if (field === 'question') draft.question = v.slice(0, 1000);
    else if (field === 'mask') draft.maskInput = v.slice(0, LIMITS.extraMask);
    else if (field === 'dispute') { const id = shownRequest()?.requestId; if (id) ui.disputeById = { ...ui.disputeById, [id]: v.slice(0, LIMITS.disputeReason) }; }
    else if (field === 'perspective') {
      const has = draft.perspectives.includes(v);
      if (PERSPECTIVES.includes(v)) draft.perspectives = has ? draft.perspectives.filter(p => p !== v) : draft.perspectives.length < 3 ? [...draft.perspectives, v] : draft.perspectives;
      changed();
    } else if (field === 'reassign') { draft.allowReassign = v !== 'no'; ui.agreedHash = ''; changed(); } // 고름을 바꾸면 처음 고름으로 돌아와도 다시 동의해야 한다
    else if (field === 'suggest') { if (ui.suggest) ui.suggest = { ...ui.suggest, text: v.slice(0, APPLY_TEXT_MAX) }; }
    // 동의 체크는 최종 확인(4걸음) 화면에서만 받는다. 익명화 미리보기를 거치지 않고 체크해 두는 길을 막는다(r4 GA12)
    else if (field === 'agree') { if (ui.step !== FINAL_STEP) return; const r = request(); ui.agreedHash = value === true ? r.consentHash : ''; changed(); }
  }

  async function act(action, arg) {
    if (ui.acting) return;
    ui.said = '';
    switch (action) {
      case 'next': {
        if (ui.step === 1 && !precheckReady()) { changed(); return; }
        if (ui.step === 2) { ui.formCode = checkRequestForm(draft); if (ui.formCode) { changed(); return; } }
        if (ui.step === 3) ui.agreedHash = '';
        ui.step = Math.min(4, ui.step + 1); changed(); return;
      }
      case 'prev': ui.agreedHash = ''; ui.step = Math.max(1, ui.step === 4 ? 3 : ui.step - 1); changed(); return;
      case 'goto': ui.step = Math.min(5, Math.max(1, Number(arg) || 1)); changed(); return;
      case 'restart': ui.step = 1; ui.agreedHash = ''; ui.formCode = ''; draft.question = ''; draft.extraMasks = []; draft.unmask = []; draft.allowReassign = true; draft.loaded = false; draft.planText = ''; void prepare(); changed(); return;
      case 'unmask': if (typeof arg === 'string' && !draft.unmask.includes(arg)) draft.unmask = [...draft.unmask, arg]; ui.agreedHash = ''; changed(); return;
      case 'remask': draft.unmask = draft.unmask.filter(x => x !== arg); ui.agreedHash = ''; changed(); return;
      case 'mask-add': {
        const phrase = draft.maskInput.trim();
        if (!phrase) { changed(); return; }
        if (draft.extraMasks.includes(phrase)) { ui.said = '이미 더 가린 말입니다.'; draft.maskInput = ''; changed(); return; }
        // 한도에 찼으면 입력을 비우지 않고 알린다(가렸다고 여긴 말이 그대로 나가지 않게)
        if (draft.extraMasks.length >= LIMITS.extraMasks) { ui.said = '추가 가림은 최대 ' + LIMITS.extraMasks + '개까지 넣을 수 있습니다.'; changed(); return; }
        draft.extraMasks = [...draft.extraMasks, phrase];
        draft.maskInput = ''; ui.agreedHash = ''; changed(); return;
      }
      case 'unextra': draft.extraMasks = draft.extraMasks.filter(x => x !== arg); ui.agreedHash = ''; changed(); return;
      case 'select': ui.selected = typeof arg === 'string' ? arg : null; ui.confirmDelete = null; ui.suggest = null; changed(); return;
      case 'delete': ui.confirmDelete = typeof arg === 'string' ? arg : null; changed(); return;
      case 'delete-cancel': ui.confirmDelete = null; changed(); return;
      case 'apply-cancel': ui.suggest = null; changed(); return;
      default: break;
    }
    ui.acting = action; changed();
    let res = null, hadFeedback = false;
    try {
      if (action === 'send') {
        const r = request();
        if (!consentStillValid(ui.agreedHash, r)) { res = { ok: false, code: 'CONSENT_REQUIRED' }; return; }
        res = await call('act', 'submit', { titleBase: draft.titleBase, perspectives: draft.perspectives, question: draft.question, extraMasks: draft.extraMasks, unmask: draft.unmask,
          allowReassign: draft.allowReassign, agreed: true, consentHash: r.consentHash });
        // 본체가 본 계획서가 바뀌었다: 동의를 풀고 최신 계획서로 미리보기와 해시를 다시 짓는다(옛 planText로 다시 동의하면 또 거절된다)
        // 바뀐 익명화 미리보기(3걸음)로 되돌려, 손님이 새 가림을 보지 않고 최종 화면에서 곧장 다시 체크하지 못하게 한다(r4 GA12)
        if (res?.code === 'CONSENT_CHANGED') { ui.agreedHash = ''; ui.step = MASK_STEP; await prepare(); ui.agreedHash = ''; }
        if (res?.requestId) { ui.selected = res.requestId; ui.step = 5; ui.agreedHash = ''; }
        if (res?.ok) ui.live = '의뢰를 보냈습니다.';
      } else if (action === 'reconcile') res = await call('act', 'reconcile', {});
      else if (['resume', 'cancel', 'fetch'].includes(action)) res = await call('act', action, { requestId: arg });
      else if (action === 'delete-confirm') { ui.confirmDelete = null; hadFeedback = !!shownRequest(arg)?.feedback; res = await call('act', 'delete', { requestId: arg }); }
      else if (action === 'decide') {
        const [requestId, itemKey, decision] = String(arg || '').split('|');
        const cur = shownRequest(requestId), was = cur?.decisions?.[itemKey] || null;
        if (decision === 'apply' && was !== 'apply') {
          // 「반영」은 바로 정하지 않는다: 수정안을 열어 손님이 확인 · 고친 뒤 「이대로 적용」을 눌러야 바뀐다
          ui.suggest = { requestId, itemKey, original: '', text: '', loading: true };
          changed();
          res = await call('act', 'suggest', { requestId, itemKey });
          if (res?.ok && ui.suggest?.requestId === requestId && ui.suggest?.itemKey === itemKey) ui.suggest = { requestId, itemKey, original: res.original || '', text: res.applied || res.suggestion || '', loading: false };
          else if (!res?.ok) ui.suggest = null;
        } else if (decision === 'apply') { ui.suggest = null; res = await call('act', 'apply', { requestId, itemKey, text: null }); }
        else { if (ui.suggest?.itemKey === itemKey) ui.suggest = null; res = await call('act', 'decide', { requestId, itemKey, decision: was === decision ? null : decision }); }
      } else if (action === 'apply-confirm') {
        const [requestId, itemKey] = String(arg || '').split('|');
        const text = ui.suggest && ui.suggest.requestId === requestId && ui.suggest.itemKey === itemKey ? String(ui.suggest.text || '') : '';
        if (!text.trim()) { res = { ok: false, code: 'APPLY_EMPTY' }; return; }
        res = await call('act', 'apply', { requestId, itemKey, text });
        if (res?.ok) { ui.suggest = null; ui.live = '수정문을 반영했습니다.'; }
      }
      else if (action === 'rate') { const [requestId, n] = String(arg || '').split('|'); res = await call('act', 'rate', { requestId, stars: Number(n) }); }
      else if (action === 'dispute') {
        res = await call('act', 'dispute', { requestId: arg, reason: ui.disputeById[arg] || '' });
        if (res?.ok) { const { [arg]: _sent, ...rest } = ui.disputeById; ui.disputeById = rest; }
      }
      else return;
    } finally {
      ui.acting = null;
      if (res && res.ok === false) ui.said = res.code === 'APPLY_EMPTY' ? '적용할 수정문을 적어 주세요.' : mentorCodeText(res.code, action);
      // 받은 피드백 사본이 이 PC에 있는 건에만 그 말을 붙인다(피드백 전 의뢰에는 남을 사본이 없다)
      if (action === 'delete-confirm' && res?.ok) ui.said = res.purged ? (hadFeedback ? '서버에서 바로 지웠습니다. 받은 피드백 사본은 이 PC에 그대로 있습니다.' : '서버에서 바로 지웠습니다.') : statusText('deleting');
      if (opened) await load();
    }
  }
  return {
    async open() {
      if (opened) return; opened = true;
      if (typeof api?.onChanged === 'function') { try { off = api.onChanged(() => { void load(); }); } catch { off = null; } }
      await load();
      // 첫 조회가 끝난 뒤에도 onChanged가 시작한 더 새 조회가 남아 있으면 그것이 끝날 때까지 기다린다(r4 GA13).
      // 기다리는 사이 또 새 조회가 시작되면 그것까지 기다린다
      while (opened && inFlightRefresh) { const cur = inFlightRefresh; await cur.p.catch(() => null); if (inFlightRefresh === cur) break; }
      // 다시 켰을 때 끝나지 않은 의뢰는 서버 답으로 맞춘다. 끝난 조회 가운데 가장 새것으로 판단해 꼭 한 번 대조한다
      // (뒤늦은 첫 load의 빈 목록이나, 아직 도는 더 새 조회를 두고 내린 판단이 대조를 건너뛰게 하지 않는다)
      const latest = done.value;
      const seen = latest?.ok ? latest.requests || [] : snap?.ok ? snap.requests || [] : [];
      if (opened && seen.some(r => r && !isFinal(r.state, r.payment))) { await call('act', 'reconcile', {}); await load(); }
      await prepare();
    },
    close() { opened = false; gen++; try { off?.(); } catch {} off = null; },
    get opened() { return opened; },
    scene, act, input, refresh: load,
    get draft() { return { ...draft }; },
    get ui() { return { ...ui }; },
    request,
    /* 2걸음 「나갈 제목」: 제목을 칠 때 다시 그리지 않고 이 값으로 그 자리만 바꾼다 */
    titlePreview() { return request().title; },
  };
}
