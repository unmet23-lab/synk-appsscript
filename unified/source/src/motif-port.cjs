'use strict';
// 모티프 포트(솔리오 통합 합류 설계 4-1절). 제품은 solioMotif()를 직접 받지 않고 자기 이름의 포트만 받는다.
// 칸, 스코프, 등급은 제품의 말이 아니라 작업 표로 판정한다. 고객사 일(client)은 쓰기를 모두 거절하고(C1), 읽을 때는 형식 슬롯 다섯만 준다(C3).
const COMPANY_INTENTS = Object.freeze(['work_biz', 'writing_shortform', 'study']);
/* client 스코프에 내주는 형식 슬롯 다섯. 브리프 항목에는 슬롯 키가 없어 packages/motif의 coreDirectiveForSlot이 붙이는 머리말로 가른다 */
const FORM_SLOTS = Object.freeze({
  answer_length: '출력 길이 선호: ', answer_structure: '출력 구조 선호: ', conclusion_order: '결론 배치 선호: ', assertiveness: '표현 단정성 선호: ', honorific: '호칭 선호: ',
});
const FORM_HEADS = Object.freeze(Object.values(FORM_SLOTS));
const GOAL_LEVELS = Object.freeze(['daily_taste', 'work_strength']);
const DAY_MS = 24 * 60 * 60 * 1000;

const no = code => ({ok: false, code});
const isForm = item => item?.layer === 'universal_core' && typeof item.text === 'string' && FORM_HEADS.some(head => item.text.startsWith(head));

/* 고객사 일에 내주는 브리프. 항목과 카드 글을 같은 규칙으로 거른다 */
function formOnly(result) {
  if (result?.ok !== true || !result.brief) return result;
  const items = (Array.isArray(result.brief.items) ? result.brief.items : []).filter(isForm);
  const allowed = new Set(items.map(item => `- [공통] ${item.text}`));
  const card = typeof result.card_text === 'string' ? result.card_text.split('\n').filter(line => !line.startsWith('- [') || allowed.has(line)).join('\n') : '';
  const {total_tokens: _dropped, ...brief} = result.brief;
  return {...result, brief: {...brief, items}, card_text: card};
}

/* motif: 모티프 서비스를 주는 함수(지연). 제품에 허용된 것만 부른다
   grant: 명세의 motif 칸 {read:[intent], goals, overlay:{marker, slots:{<도메인>:{guideDomain, slotKey}}}, evidence:{slotKeys, perDay}}
   usable: 그 제품의 실행 표가 아직 살아 있는지(6번 마감을 넘겨 꺼진 제품은 거짓) */
function createMotifPort({product, grant = {}, motif, workTable, usable = () => true, holder = 'main', now = Date.now}) {
  const sent = new Map(); // sourceEventId → 보낸 시각. 같은 결과를 다시 보내도 한 번이다
  const read = workId => workTable.get(workId, {holder, product});
  const guarded = work => async (...args) => {
    if (!usable()) return no('NOT_AVAILABLE');
    try { return await work(...args); } catch (error) { return no(typeof error?.code === 'string' ? error.code : 'NOT_AVAILABLE'); }
  };
  /* 쓰기 판정(C1): self 작업 표이고, 지금 세대이고, 원사실이 아닐 때만. 앞 세대의 표는 workTable.get이 이미 거른다 */
  function writable(workId) {
    const work = read(workId);
    if (work.scopeKind !== 'self') throw Object.assign(Error('PROJECT_SCOPE_ISOLATED'), {code: 'PROJECT_SCOPE_ISOLATED'});
    if (work.sensitivity === 'sensitive_raw') throw Object.assign(Error('SENSITIVE_RAW'), {code: 'SENSITIVE_RAW'});
    return work;
  }
  const overlayGrant = grant.overlay || null;
  const marked = value => {
    const open = `[${overlayGrant.marker}]`, close = `[/${overlayGrant.marker}]`, at = value.indexOf(open), end = value.indexOf(close);
    return at >= 0 && end > at && value.split(open).length === 2 && value.split(close).length === 2;
  };
  const overlayInput = input => {
    const {value, expectedWipeEpoch, expectedValue} = input, {guideDomain, slotKey} = overlayGrant.slots[input.domain];
    return {guideDomain, slotKey, ...(value === undefined ? {} : {value}), ...(expectedWipeEpoch === undefined ? {} : {expectedWipeEpoch}), ...(expectedValue === undefined ? {} : {expectedValue})};
  };

  const port = {
    readBrief: guarded(async ({workId, intentEnum, taskSummary = ''} = {}) => {
      if (!(grant.read || []).includes(intentEnum)) return no('NOT_ALLOWED');
      const work = read(workId);
      if (work.compartmentId === 'company' && !COMPANY_INTENTS.includes(intentEnum)) return no('COMPARTMENT_FORBIDDEN');
      const result = await motif().previewBrief({intentEnum, taskSummary: String(taskSummary), compartmentId: work.compartmentId, destinationId: 'card_copy'});
      read(workId); // 읽는 사이 계정이 바뀌었으면 주지 않는다
      return work.scopeKind === 'client' ? formOnly(result) : result;
    }),
    readGoals: guarded(async ({workId} = {}) => {
      if (grant.goals !== true) return no('NOT_ALLOWED');
      const work = read(workId);
      if (work.compartmentId !== 'personal' || work.scopeKind !== 'self') return no('COMPARTMENT_FORBIDDEN');
      const service = motif();
      if (typeof service.readGoals !== 'function') return no('NOT_AVAILABLE');
      const result = await service.readGoals({compartmentId: 'personal'});
      read(workId);
      if (result?.ok !== true) return result;
      return {ok: true, goals: (result.goals || []).filter(g => GOAL_LEVELS.includes(g?.sensitivity)).slice(0, 3)};
    }),
    overlay: Object.freeze({
      upsert: guarded(async (input = {}) => {
        if (!overlayGrant || !Object.hasOwn(overlayGrant.slots || {}, input.domain)) return no('NOT_ALLOWED');
        const work = writable(input.workId);
        if (typeof input.value !== 'string' || !marked(input.value)) return no('VALUE');
        return motif().upsertOverlay({...overlayInput(input), compartmentId: work.compartmentId});
      }),
      remove: guarded(async (input = {}) => {
        if (!overlayGrant || !Object.hasOwn(overlayGrant.slots || {}, input.domain)) return no('NOT_ALLOWED');
        const work = writable(input.workId);
        // 자기 마커가 든 줄만 지운다. 무엇을 지우는지는 지금 값(expectedValue)으로 짚어야 하고, 그 값이 그사이 바뀌었으면 모티프가 거절한다
        if (typeof input.expectedValue !== 'string' || !marked(input.expectedValue)) return no('VALUE');
        return motif().deleteOverlay({...overlayInput(input), compartmentId: work.compartmentId});
      }),
    }),
    recordEvidence: guarded(async ({workId, kind, slotKey, adopted = null, editCount = 0, sourceEventId} = {}) => {
      const rule = grant.evidence;
      if (!rule?.slotKeys?.includes(slotKey)) return no('NOT_ALLOWED');
      const work = writable(workId);
      if (typeof kind !== 'string' || !/^[a-z_]{1,40}$/.test(kind) || typeof sourceEventId !== 'string' || !sourceEventId || sourceEventId.length > 120 ||
        ![null, true, false].includes(adopted) || !Number.isSafeInteger(editCount) || editCount < 0) return no('VALUE');
      const at = now(), mine = `${work.account.memberHash}:${work.compartmentId}:`, id = mine + sourceEventId;
      for (const [key, when] of sent) if (at - when > DAY_MS) sent.delete(key);
      if (sent.has(id)) return {ok: true, duplicate: true};
      // 하루 몫은 회원과 칸마다 따로 센다
      if ([...sent.keys()].filter(key => key.startsWith(mine)).length >= (rule.perDay ?? 20)) return no('DAILY_LIMIT');
      const service = motif();
      if (typeof service.recordEvidence !== 'function') return no('NOT_AVAILABLE');
      sent.set(id, at);
      let result = null;
      try { result = await service.recordEvidence({product, kind, slotKey, adopted, editCount, sourceEventId, compartmentId: work.compartmentId}); }
      finally { if (result?.ok !== true) sent.delete(id); }
      return result;
    }),
    forget: guarded(async ({subject} = {}) => {
      const service = motif();
      if (typeof service.forgetProduct !== 'function') return no('NOT_AVAILABLE');
      return service.forgetProduct({product, marker: overlayGrant?.marker ?? null, subject});
    }),
  };
  return Object.freeze(port);
}

module.exports = {createMotifPort, FORM_SLOTS, COMPANY_INTENTS};
