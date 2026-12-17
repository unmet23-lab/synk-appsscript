import { createMailCardDispatcher, createOfficeMailActions, defaultMailMode, mailCardRequest, mailCodeText } from './office-mail-model.mjs';
import { createMailReviewActions, isMailReviewTask } from './office-mail-review-actions.mjs';

const PROVIDERS = new Set(['claude', 'codex']);
const ACTIVE_STATUSES = new Set(['queued', 'paused', 'running', 'terminal']);
const RETRY_STATUSES = new Set(['interrupted', 'failed']);
const STORAGE_CODES = new Set(['STORAGE', 'WRITE']);

/* 업무 카드와 할 일의 부서 이름. 부서 없는 일은 이름을 바꾸기 전에 저장된 행에 「사무실」이 남아 있어도
   화면에서는 「AI 직원」으로 읽는다(메뉴 정리 2단계 설계 4-3절). 부서가 있는 일은 저장된 이름을 그대로 쓰고,
   이름이 없으면 받은 부서 목록(deptMap)에서 찾는다. 목록을 주지 않았거나 목록에 없는 부서(지운 부서, 아직 오지 않은 목록)도
   번호 대신 「AI 직원」이다. 두 길(업무 카드와 할 일)이 같은 일을 같은 이름으로 말한다(카본 화면 검수 dept2 C1) */
export function taskDeptLabel(task, deptMap = null) {
  const noDept = task?.departmentId == null || String(task.departmentId) === '';
  const saved = typeof task?.departmentName === 'string' ? task.departmentName.trim() : '';
  if (saved) return noDept && saved === '사무실' ? 'AI 직원' : saved;
  if (noDept || !(deptMap instanceof Map)) return 'AI 직원';
  const name = deptMap.get(String(task.departmentId));
  return typeof name === 'string' && name.trim() ? name.trim() : 'AI 직원';
}

/* 업무 카드 낭독 이름의 앞머리. 주체는 화면 글과 같다(솔리오가 맡긴 일은 「내가」로 읽지 않는다, 카본 화면 검수 A8).
   부서 없는 일의 「AI 직원」은 장소가 아니라 일을 맡은 쪽이라 「에게」로 읽고(GPT 화면 검수 GA2),
   견적 답장은 본체가 부서 이름을 「견적 담당」으로 저장하므로(office-quote-cards.cjs) 그 이름을 장소로 한 번 더 읽지 않는다(Fable 화면 검수 F2) */
export function taskSpokenSubject({ quote = false, copied = false, who = 'AI 직원', at = '' } = {}) {
  const staff = who === 'AI 직원', toWho = staff ? 'AI 직원에게' : `${who}에`;
  if (quote) return staff || who === '견적 담당' ? `견적 담당이 ${at}에 맡은 일` : `견적 담당이 ${at}에 ${who}에서 맡은 일`;
  return copied ? `솔리오가 ${at}에 앞의 일에 이어서 ${toWho} 맡긴 일` : `내가 ${at}에 ${toWho} 맡긴 일`;
}

const STORAGE_BLOCK_MSG = '작업 기록 저장소에 문제가 있어 새 작업을 보낼 수 없습니다.';
const IPC_ERROR_MSG = '요청 전달 중 통신 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
const EMPTY_PROMPT_MSG = '작업 내용을 입력해 주세요.';

const EMPTY_ANSWER_MSG = '보관할 답변 내용을 입력해 주세요.';
export const MAX_MANUAL_ANSWER_LENGTH = 524288;

export function classifyCodexTask(task) {
  if (task?.provider !== 'codex') {
    return { manualResult: false, memberResult: false, legacyViaTerminal: false, blockFollowUp: false };
  }
  const status = typeof task.status === 'string' ? task.status : '';
  const reason = typeof task.reason === 'string' ? task.reason.trim() : '';
  const viaTerminal = task.viaTerminal === true;
  const hasAnswer =
    reason !== 'MANUAL_RESULT' && typeof task.answer === 'string' && task.answer.trim().length > 0;
  const manualResult =
    (status === 'terminal' || status === 'interrupted') && reason === 'MANUAL_RESULT';
  const memberResult = viaTerminal && status === 'interrupted' && reason === 'MEMBER_RESULT';
  const legacyViaTerminal =
    viaTerminal &&
    !manualResult &&
    !memberResult &&
    (hasAnswer || status === 'completed' || reason === 'UNCONFIRMED');
  return {
    manualResult,
    memberResult,
    legacyViaTerminal,
    blockFollowUp:
      manualResult ||
      memberResult ||
      legacyViaTerminal ||
      reason === 'MANUAL_RESULT' ||
      reason === 'MEMBER_RESULT',
  };
}

const REASON_MESSAGES = {
  STORAGE: STORAGE_BLOCK_MSG,
  STORAGE_FULL: '업무 기록의 저장 한도에 도달했습니다. 새 일을 저장할 수 없습니다.',
  VALUE: '담당자와 업무 내용을 확인해 주세요. 한 번에 8,000자까지 맡길 수 있습니다.',
  NOT_FOUND: '선택한 업무나 부서를 찾을 수 없습니다.',
  BUSY: '이 대화에서 먼저 맡긴 일이 아직 진행 중입니다. 끝난 뒤 이어서 맡겨 주세요.',
  ID_CONFLICT: '요청 번호가 이미 다른 일에 쓰였습니다. 내용을 확인하고 새 일로 맡겨 주세요.',
  NOT_ALLOWED: '이 로그인에서는 일을 맡길 수 없습니다.',
  WRITE: '작업 기록을 저장하지 못했습니다.',
  LOGIN: '도구 로그인이 필요합니다. 터미널에서 로그인한 뒤 다시 시도해 주세요.',
  AUTH_CHANGED: '인증 정보가 변경되었습니다. 터미널에서 다시 확인해 주세요.',
  LIMIT: '사용 한도에 도달하여 지금은 요청할 수 없습니다.',
  PROVIDER: '지원하지 않는 작업 도구입니다.',
  UNSUPPORTED: '지원하지 않는 작업 도구입니다.',
  NO_CLI: '선택한 작업 도구가 설치되어 있지 않습니다.',
  TERMINAL_CLOSED: '터미널이 닫혀 작업을 계속할 수 없습니다.',
  NO_ANSWER: '작업 응답을 받지 못했습니다.',
  FOLDER: '작업 폴더를 준비할 수 없습니다.',
  SESSION: '이전 작업 세션을 이어서 열 수 없습니다.',
  DEPARTMENT_GONE: '이 일의 부서를 뺐습니다. 새 일로 맡겨 주세요.',
  PERMISSION: '권한이 부족하여 작업을 실행할 수 없습니다.',
  NATIVE: '시스템 실행 중 오류가 발생했습니다.',
  RESTART: '프로그램이 다시 시작되어 작업이 중단되었습니다.',
  CANCELLED: '취소된 작업입니다.',
  RESULT_TOO_LARGE: '결과 크기가 너무 커서 처리할 수 없습니다.',
};

function isStorageCode(code) {
  return typeof code === 'string' && STORAGE_CODES.has(code.toUpperCase());
}

function extractCode(res) {
  if (!res || typeof res !== 'object') return null;
  for (const field of [res.code, res.reason, res.error]) {
    if (typeof field === 'string' && field) return field.toUpperCase();
  }
  return null;
}

function formatRefusalError(res) {
  const code = extractCode(res);
  const mailMessage = mailCodeText(code);
  if (mailMessage) return mailMessage;
  if (code && REASON_MESSAGES[code]) return REASON_MESSAGES[code];
  for (const text of [res?.message, res?.error]) {
    if (typeof text === 'string' && /[가-힣]/.test(text)) return text;
  }
  return '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}

function toTimestamp(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function sortTasksNewestFirst(list) {
  return list
    .filter((task) => task && typeof task === 'object')
    .map((task, index) => ({
      task,
      index,
      created: toTimestamp(task.createdAt),
      updated: toTimestamp(task.updatedAt),
    }))
    .sort((a, b) => {
      const tA = a.created ?? a.updated;
      const tB = b.created ?? b.updated;
      if (tA !== null && tB !== null && tA !== tB) return tB - tA;
      if (tA !== null && tB === null) return -1;
      if (tA === null && tB !== null) return 1;
      if ((a.updated ?? 0) !== (b.updated ?? 0)) return (b.updated ?? 0) - (a.updated ?? 0);
      return a.index - b.index;
    })
    .map((entry) => entry.task);
}

const HEADLINE_STATES = {
  terminal: ['공식 터미널에서 확인을 기다립니다.', '아래에서 해당 업무의 공식 터미널을 열어 주세요.'],
  running: ['맡은 일을 진행하고 있습니다.', ''],
  queued: ['맡은 일의 차례를 기다리고 있습니다.', ''],
  paused: ['맡은 일을 잠시 멈췄습니다.', '준비되면 해당 업무에서 다시 시작할 수 있습니다.'],
};

export function officeTaskHeadline(head, sessions, tasking) {
  if (!Array.isArray(tasking?.tasks) || sessions.length) return head;
  const byTime = sortTasksNewestFirst(tasking.tasks);
  for (const [status, [say, then]] of Object.entries(HEADLINE_STATES)) {
    const task = byTime.find(item => item.status === status && PROVIDERS.has(item.provider));
    if (task) return { ...head, say: (task.provider === 'codex' ? 'GPT (Codex)' : 'Claude Code') + ' 직원이 ' + say, then };
  }
  return { ...head, say: isStorageCode(tasking.code)
    ? '업무 기록의 저장 상태를 확인해 주세요.'
    : '직원에게 새 일을 맡길 수 있습니다.', then: '' };
}

function normalizeDepartments(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((d) => d && typeof d.id === 'string' && d.id)
    .map((d) => ({ id: d.id, name: typeof d.name === 'string' && d.name ? d.name : d.id }));
}

function draftKey(provider, departmentId, previousId) {
  return JSON.stringify([provider, departmentId ?? null, previousId ?? null]);
}

function requestIdentityKey(provider, departmentId, previousId, prompt, mailSearch) {
  return JSON.stringify([
    provider,
    departmentId ?? null,
    previousId ?? null,
    prompt,
    mailSearch ?? null,
  ]);
}

const QUOTE_HANDOFF_MODE = 'quote';
const DEFAULT_QUOTE_PROMPT = '아직 답 안 한 견적 문의를 찾아 견적 담당에게 넘겨줘.';

function isValidMailMode(value) {
  return value === null || typeof value === 'boolean' || value === QUOTE_HANDOFF_MODE;
}

function canUseMailSearch(tasking, targetProvider) {
  return (
    targetProvider === 'codex' &&
    Array.isArray(tasking?.mail?.providers)
  );
}

export function createOfficeTaskRoom({
  api,
  changed,
  reread,
  makeId = () => crypto.randomUUID(),
} = {}) {
  let epoch = 0;
  let generation = 0;
  let stampSeq = 1;
  let focusCounter = 0;
  let hasFeature = false;
  let cachedTasking = null;
  let cachedTasks = [];
  let cachedDepartments = [];
  let provider = 'claude';
  let departmentId = null;
  let previousId = null;
  let stamp = stampSeq;
  let focusSeq = 0;
  let drafts = new Map();
  let mailModes = new Map();
  const unacknowledged = new Map();
  let submitting = false;
  let pendingActions = new Set();
  let error = null;
  let actionStorageError = false;
  let blockedBySnapStorage = false;

  const getDraft = (p, d, prev) => drafts.get(draftKey(p, d, prev)) ?? '';
  const setDraft = (p, d, prev, text) => drafts.set(draftKey(p, d, prev), text);
  const deleteDraft = (p, d, prev) => drafts.delete(draftKey(p, d, prev));
  const supportedMailMode = (p, enabled) => canUseMailSearch(cachedTasking, p) && isValidMailMode(enabled)
    ? enabled : null;
  const getMailMode = (p, d, prev) => supportedMailMode(p, mailModes.get(draftKey(p, d, prev)));
  const setMailMode = (p, d, prev, enabled) => {
    const key = draftKey(p, d, prev);
    const mode = supportedMailMode(p, enabled);
    if (mode === null) mailModes.delete(key);
    else mailModes.set(key, mode);
  };
  const deleteMailMode = (p, d, prev) => mailModes.delete(draftKey(p, d, prev));
  const mailActions = createOfficeMailActions({
    api, changed, reread,
    current: () => ({ mail: cachedTasking?.mail, tasks: cachedTasks, provider }),
  });
  const mailCards = createMailCardDispatcher({ api, makeId, reread, changed });
  const findTask = (id) => cachedTasks.find((t) => t.id === id) ?? null;
  const mailReviews = createMailReviewActions({
    api,
    findTask,
    enabled: () => Array.isArray(cachedTasking?.mail?.providers),
    storageCode: () => (isStorageCode(cachedTasking?.code) ? cachedTasking.code : null),
    reread,
    changed,
  });
  const resolveMailSearch = (p = provider, d = departmentId, prev = previousId) => getMailMode(p, d, prev);

  function clearTransientError() {
    error = null;
    actionStorageError = false;
    blockedBySnapStorage = false;
  }

  function clearSession(bumpEpoch) {
    mailActions.reset();
    mailCards.reset();
    mailReviews.reset();
    if (bumpEpoch) epoch += 1;
    generation += 1;
    hasFeature = false;
    cachedTasking = null;
    cachedTasks = [];
    cachedDepartments = [];
    provider = 'claude';
    departmentId = null;
    previousId = null;
    stamp = ++stampSeq;
    focusSeq = 0;
    drafts = new Map();
    mailModes = new Map();
    unacknowledged.clear();
    submitting = false;
    pendingActions = new Set();
    clearTransientError();
  }

  async function notifySettled(reqEpoch, reqGen) {
    if (typeof reread === 'function') {
      let pending;
      try {
        pending = reread();
      } catch {}
      if (pending && typeof pending.then === 'function') {
        changed?.();
        try {
          await pending;
        } catch {}
        if (reqEpoch !== epoch || reqGen !== generation) return;
      }
    }
    changed?.();
  }

  function openDraft(p) {
    if (p.arg !== undefined && p.arg !== null && p.arg !== '') {
      if (!PROVIDERS.has(p.arg)) {
        error = REASON_MESSAGES.PROVIDER;
        actionStorageError = false;
        changed?.();
        return;
      }
      provider = p.arg;
    }
    const rawKey = typeof p.key === 'string' ? p.key : '';
    departmentId = rawKey.startsWith('d:') ? rawKey.slice(2) || null : null;
    previousId = null;
    clearTransientError();
    stamp = ++stampSeq;
    focusSeq = ++focusCounter;
    changed?.();
  }

  function selectTaskForDraft(id, asFollow) {
    const task = findTask(id);
    if (!task) return;
    if (task.quoteHandoff === true || Boolean(task.quoteSource)) return;
    if (asFollow ? task.status !== 'completed' : !RETRY_STATUSES.has(task.status)) return;
    if (classifyCodexTask(task).blockFollowUp) return;
    if (!PROVIDERS.has(task.provider)) {
      error = REASON_MESSAGES.PROVIDER;
      actionStorageError = false;
      changed?.();
      return;
    }
    if (task.mailSearch === true && !canUseMailSearch(cachedTasking, task.provider)) return;
    // 뺀 부서의 일은 잇거나 다시 맡기지 않는다. 없는 부서로 보내지 않게 그 자리에서 말한다(사무실 대화 짜임 설계 검토 19)
    if (task.departmentId != null && !cachedDepartments.some((d) => d.id === task.departmentId)) {
      error = REASON_MESSAGES.DEPARTMENT_GONE;
      actionStorageError = false;
      changed?.();
      return;
    }
    provider = task.provider;
    departmentId = task.departmentId ?? null;
    previousId = asFollow ? task.id : null;
    if (asFollow) {
      if (getMailMode(provider, departmentId, previousId) === QUOTE_HANDOFF_MODE) {
        deleteMailMode(provider, departmentId, previousId);
      }
    } else {
      const isMailReview = isMailReviewTask(task);
      if (isMailReview && typeof task.previousId === 'string' && task.previousId && task.previousId !== task.id) {
        const previous = findTask(task.previousId);
        if (previous && previous.id === task.previousId && previous.id !== task.id &&
            previous.provider === 'codex' && (previous.departmentId ?? null) === departmentId &&
            previous.status === 'completed' && !previous.quoteHandoff && !previous.quoteSource &&
            previous.reason !== 'MAIL_CHOOSE' && previous.reason !== 'MAIL_REVIEW' &&
            !previous.viaTerminal && !classifyCodexTask(previous).blockFollowUp) {
          previousId = previous.id;
        }
      }
      const mailTask = supportedMailMode(provider, isMailReview ? true : defaultMailMode(task, asFollow));
      const original = typeof task.prompt === 'string' ? task.prompt : '';
      setDraft(provider, departmentId, previousId, original);
      setMailMode(provider, departmentId, previousId, mailTask);
      unacknowledged.delete(requestIdentityKey(provider, departmentId, previousId, original, mailTask));
      if (task.quoteHandoff === true) {
        unacknowledged.delete(requestIdentityKey(provider, departmentId, null, original, QUOTE_HANDOFF_MODE));
      }
    }
    clearTransientError();
    stamp = ++stampSeq;
    focusSeq = ++focusCounter;
    changed?.();
  }

  async function submitDraft(p) {
    if (submitting) return;
    if (typeof p.fields?.prompt === 'string') setDraft(provider, departmentId, previousId, p.fields.prompt);
    const promptText = getDraft(provider, departmentId, previousId);
    if (isStorageCode(cachedTasking?.code)) {
      error = STORAGE_BLOCK_MSG;
      blockedBySnapStorage = true;
      changed?.();
      return;
    }
    if (!PROVIDERS.has(provider)) {
      error = REASON_MESSAGES.PROVIDER;
      actionStorageError = false;
      changed?.();
      return;
    }
    const mailSearch = resolveMailSearch();
    const isQuoteHandoff = mailSearch === QUOTE_HANDOFF_MODE;
    if (previousId !== null && !isQuoteHandoff) {
      const prev = findTask(previousId);
      if (
        !prev ||
        prev.status !== 'completed' ||
        classifyCodexTask(prev).blockFollowUp ||
        prev.provider !== provider ||
        (prev.departmentId ?? null) !== departmentId ||
        (prev.mailSearch === true && !canUseMailSearch(cachedTasking, provider))
      ) {
        error = REASON_MESSAGES.SESSION;
        actionStorageError = false;
        changed?.();
        return;
      }
    }
    if (!isQuoteHandoff && !promptText.trim()) {
      error = EMPTY_PROMPT_MSG;
      actionStorageError = false;
      changed?.();
      return;
    }
    const outgoingPrompt = isQuoteHandoff
      ? (promptText.trim() ? promptText : DEFAULT_QUOTE_PROMPT)
      : promptText;
    const targetProvider = isQuoteHandoff ? 'codex' : provider;
    const targetPreviousId = isQuoteHandoff ? null : previousId;
    const requestKey = requestIdentityKey(targetProvider, departmentId, targetPreviousId, outgoingPrompt, mailSearch);
    const id = unacknowledged.get(requestKey)?.id ?? makeId();
    const sent = { provider, departmentId, previousId, mailSearch };
    const payload = targetPreviousId
      ? { id, provider: targetProvider, departmentId, prompt: outgoingPrompt, previousId: targetPreviousId }
      : { id, provider: targetProvider, departmentId, prompt: outgoingPrompt };
    if (isQuoteHandoff) {
      payload.mailSearch = true;
      payload.quoteHandoff = true;
    } else if (typeof mailSearch === 'boolean') {
      payload.mailSearch = mailSearch;
    }
    const reqEpoch = epoch;
    const reqGen = generation;
    clearTransientError();
    submitting = true;
    changed?.();
    let res;
    try {
      res = await api.submitTask(payload);
      if (res?.ok !== false && (res?.ok !== true || res.id !== id)) throw new Error('Missing submission acknowledgement');
    } catch {
      if (reqEpoch !== epoch || reqGen !== generation) return;
      unacknowledged.set(requestKey, { id, ...sent, prompt: promptText });
      submitting = false;
      error = IPC_ERROR_MSG;
      changed?.();
      return;
    }
    if (reqEpoch !== epoch || reqGen !== generation) return;
    if (res.ok === false) {
      submitting = false;
      actionStorageError = isStorageCode(res.code) ? res.code : false;
      error = formatRefusalError(res);
      changed?.();
      return;
    }
    unacknowledged.delete(requestKey);
    const liveDraft = getDraft(sent.provider, sent.departmentId, sent.previousId);
    const liveMode = resolveMailSearch(sent.provider, sent.departmentId, sent.previousId);
    const sentMode = supportedMailMode(sent.provider, sent.mailSearch);
    const edited = liveDraft !== promptText || liveMode !== sentMode;
    const sameCtx = provider === sent.provider && departmentId === sent.departmentId && previousId === sent.previousId;
    if (!edited) {
      deleteDraft(sent.provider, sent.departmentId, sent.previousId);
      deleteMailMode(sent.provider, sent.departmentId, sent.previousId);
    }
    if (sameCtx) {
      if (edited && sent.previousId !== null) {
        deleteDraft(sent.provider, sent.departmentId, sent.previousId);
        deleteMailMode(sent.provider, sent.departmentId, sent.previousId);
        previousId = null;
        setDraft(provider, departmentId, null, liveDraft);
        setMailMode(provider, departmentId, null, liveMode);
      } else if (!edited) {
        previousId = null;
        stamp = ++stampSeq;
      }
    }
    submitting = false;
    await notifySettled(reqEpoch, reqGen);
  }

  async function runTaskAction(id, kind, rawAnswer) {
    if (typeof id !== 'string' || !id || pendingActions.has(id)) return;
    const task = findTask(id);
    if (!task) return;
    const codexState = classifyCodexTask(task);
    if (kind === 'cancel') {
      if (!ACTIVE_STATUSES.has(task.status)) return;
    } else if (kind === 'resume') {
      const canRetryFailedCodexQuote =
        task.provider === 'codex' &&
        task.quoteSource !== null &&
        typeof task.quoteSource === 'object' &&
        !Array.isArray(task.quoteSource) &&
        task.status === 'failed' &&
        task.canRetry === true;
      if (task.status !== 'paused' && !canRetryFailedCodexQuote) return;
    } else if (kind === 'terminal') {
      if (task.canOpenTerminal !== true || codexState.memberResult || codexState.legacyViaTerminal) return;
    } else if (kind === 'saveAnswer') {
      if (!codexState.manualResult) return;
      if (typeof rawAnswer !== 'string' || !rawAnswer.trim()) {
        clearTransientError();
        error = EMPTY_ANSWER_MSG;
        changed?.();
        return;
      }
      if (rawAnswer.length > MAX_MANUAL_ANSWER_LENGTH) {
        clearTransientError();
        error = REASON_MESSAGES.RESULT_TOO_LARGE;
        changed?.();
        return;
      }
    } else {
      return;
    }
    const reqEpoch = epoch;
    const reqGen = generation;
    clearTransientError();
    pendingActions.add(id);
    changed?.();
    let res;
    try {
      res =
        kind === 'saveAnswer'
          ? await api.taskAction(id, 'saveAnswer', rawAnswer)
          : await api.taskAction(id, kind);
    } catch {
      if (reqEpoch !== epoch || reqGen !== generation) return;
      pendingActions.delete(id);
      error = IPC_ERROR_MSG;
      changed?.();
      return;
    }
    if (reqEpoch !== epoch || reqGen !== generation) return;
    pendingActions.delete(id);
    if (res?.ok !== true) {
      actionStorageError = isStorageCode(res?.code) ? res.code : false;
      error = formatRefusalError(res);
      changed?.();
      return;
    }
    await notifySettled(reqEpoch, reqGen);
  }

  function scene(tasking, departments) {
    if (!tasking || typeof tasking !== 'object' || !Array.isArray(tasking.tasks)) {
      if (hasFeature) clearSession(false);
      return null;
    }
    if (Array.isArray(cachedTasking?.mail?.providers) && !Array.isArray(tasking.mail?.providers)) {
      mailActions.reset();
      mailCards.reset();
      mailReviews.reset();
      mailModes.clear();
    }
    hasFeature = true;
    cachedTasking = tasking;
    cachedTasks = sortTasksNewestFirst(tasking.tasks);
    mailCards.sync(cachedTasks);
    mailReviews.sync(cachedTasks);
    cachedDepartments = normalizeDepartments(departments);
    for (const [key, uncertain] of unacknowledged) {
      if (!cachedTasks.some(t => t.id === uncertain.id)) continue;
      const {
        provider: sentProvider,
        departmentId: sentDepartment,
        previousId: sentPrevious,
        prompt: sentPrompt,
        mailSearch: sentMailSearch,
      } = uncertain;
      const sameContext = provider === sentProvider && departmentId === sentDepartment && previousId === sentPrevious;
      const liveMode = resolveMailSearch(sentProvider, sentDepartment, sentPrevious);
      const sentMode = supportedMailMode(sentProvider, sentMailSearch);
      if (getDraft(sentProvider, sentDepartment, sentPrevious) === sentPrompt &&
          liveMode === sentMode) {
        deleteDraft(sentProvider, sentDepartment, sentPrevious);
        deleteMailMode(sentProvider, sentDepartment, sentPrevious);
        if (sameContext) {
          previousId = null;
          stamp = ++stampSeq;
        }
      }
      if (sameContext) clearTransientError();
      unacknowledged.delete(key);
    }
    const snapStorageError = isStorageCode(tasking.code);
    if (!snapStorageError && blockedBySnapStorage) clearTransientError();
    const mailEnabled = Array.isArray(cachedTasking?.mail?.providers);
    const reviewByTask = mailReviews.ui();
    if (mailEnabled) {
      for (const task of cachedTasks) {
        if (!isMailReviewTask(task)) continue;
        const own = reviewByTask[task.id];
        const busy = Boolean(own?.busy || mailCards.blocksReview(task.id));
        const blockGeneral = mailReviews.blocksOther(task.id) || mailCards.inFlight(task.id);
        if (own || busy || blockGeneral) reviewByTask[task.id] = { ...own, busy, blockGeneral };
      }
    }
    return {
      tasks: cachedTasks,
      departments: cachedDepartments,
      mail: mailEnabled ? cachedTasking.mail : null,
      mailUI: { ...mailActions.ui(), cardNotes: mailCards.notes(), reviewByTask },
      form: {
        provider,
        departmentId,
        previousId,
        prompt: getDraft(provider, departmentId, previousId),
        mailSearch: resolveMailSearch(),
        stamp,
      },
      busy: submitting || pendingActions.size > 0,
      error: error ?? (snapStorageError ? STORAGE_BLOCK_MSG : null),
      storageError: Boolean(snapStorageError || actionStorageError),
      storageCode: snapStorageError ? tasking.code : actionStorageError || null,
      focusSeq,
      epoch,
    };
  }

  function handle(p) {
    if (!hasFeature || !p || typeof p !== 'object') return;
    if (p.act === 'task-mail-confirm' || p.act === 'task-mail-renew') {
      if (isMailReviewTask(findTask(p.arg)) && mailCards.blocksReview(p.arg)) return;
      return mailReviews.handle(p.act, p.arg, p.fields);
    }
    if (p.act === 'task-refresh') {
      clearTransientError();
      return notifySettled(epoch, generation);
    }
    if (p.act === 'task-open') return openDraft(p);
    if (p.act === 'task-mail-general' || p.act === 'task-mail-find' || p.act === 'task-mail-repeat') {
      if (!Array.isArray(cachedTasking?.mail?.providers)) return;
      const task = findTask(p.arg);
      if (!task) return;
      if (p.act === 'task-mail-general' && isMailReviewTask(task) && mailReviews.blocksOther(p.arg)) return;
      const fields = mailCardRequest(task, p.act, task.previousId ? findTask(task.previousId) : null);
      if (!fields) return;
      if (isStorageCode(cachedTasking.code)) {
        error = STORAGE_BLOCK_MSG;
        blockedBySnapStorage = true;
        changed?.();
        return;
      }
      return mailCards.send(p.act, task, fields);
    }
    if (p.act === 'task-mail-connect' || p.act === 'task-mail-disconnect' || p.act === 'task-mail-open' || p.act === 'task-mail-more') {
      return mailActions.handle(p);
    }
    if (p.act === 'task-edit') {
      setDraft(provider, departmentId, previousId, typeof p.fields?.prompt === 'string' ? p.fields.prompt : '');
      return;
    }
    if (p.act === 'task-mail-mode') {
      if (!canUseMailSearch(cachedTasking, provider)) return;
      const next = p.fields?.enabled;
      if (!isValidMailMode(next)) return;
      if (next !== getMailMode(provider, departmentId, previousId)) {
        setMailMode(provider, departmentId, previousId, next);
        clearTransientError();
        changed?.();
      }
      return;
    }
    if (p.act === 'task-provider') {
      if (previousId !== null) return;
      if (!PROVIDERS.has(p.arg)) {
        error = REASON_MESSAGES.PROVIDER;
        actionStorageError = false;
        changed?.();
        return;
      }
      if (p.arg !== provider) {
        provider = p.arg;
        clearTransientError();
        stamp = ++stampSeq;
        changed?.();
      }
      return;
    }
    if (p.act === 'task-department') {
      if (previousId !== null) return;
      const next = typeof p.arg === 'string' && p.arg ? p.arg : null;
      if (next !== departmentId) {
        // 「사무실」 대화의 부서 칸: 쓰던 글과 메일 처리 방식은 고른 부서의 초안으로 옮기고 입력칸에 초점을 둔다. 고른 대화도 그 부서로 간다
        // (office-room, Fable 최종 F1 · 다시 검수 FA2)
        const text = getDraft(provider, departmentId, null);
        if (text && !getDraft(provider, next, null)) { setDraft(provider, next, null, text); deleteDraft(provider, departmentId, null); }
        const mode = mailModes.get(draftKey(provider, departmentId, null));
        if (mode !== undefined && !mailModes.has(draftKey(provider, next, null))) { mailModes.set(draftKey(provider, next, null), mode); deleteMailMode(provider, departmentId, null); }
        departmentId = next;
        clearTransientError();
        stamp = ++stampSeq;
        focusSeq = ++focusCounter;
        changed?.();
      }
      return;
    }
    if (p.act === 'task-follow') return selectTaskForDraft(p.arg, true);
    if (p.act === 'task-retry') return selectTaskForDraft(p.arg, false);
    if (p.act === 'task-submit') return submitDraft(p);
    if (p.act === 'task-cancel') return runTaskAction(p.arg, 'cancel');
    if (p.act === 'task-resume') return runTaskAction(p.arg, 'resume');
    if (p.act === 'task-terminal') return runTaskAction(p.arg, 'terminal');
    if (p.act === 'task-save-answer') return runTaskAction(p.arg, 'saveAnswer', p.fields?.answer);
  }

  function reset() {
    clearSession(true);
  }

  /* 사무실 대화 짜임: 보낼 부서의 주인은 이 방이고, 고른 대화(office-room의 ui.chat)는 늘 이 값과 같다(설계 검토 1).
     다른 대화를 고르면 그 부서로 바꾸고 이어서 맡기기를 푼다. 초점 번호는 올리지 않는다(고르는 동안 초점은 목록에 남는다) */
  function pickDepartment(id) {
    const next = typeof id === 'string' && id ? id : null;
    if (next === departmentId && previousId === null) return false;
    departmentId = next;
    previousId = null;
    clearTransientError();
    stamp = ++stampSeq;
    return true;
  }
  const current = () => ({ departmentId, previousId, provider });

  /* 바깥(SYNK 서재의 「AI 직원에게 바로 실행」)이 건넨 요청문을 지금 고른 도구 · 부서의 새 초안에 채운다.
     이어서 맡기기는 풀고(새 일), 쓰던 초안이 있으면 지우지 않고 빈 줄을 두고 뒤에 붙인다. 8,000자에서 자르고 입력칸에 초점을 준다 */
  function prefillDraft(promptText) {
    if (typeof promptText !== 'string') return false;
    const text = promptText.trim().slice(0, 8000);
    if (!text) return false;
    previousId = null;
    const had = getDraft(provider, departmentId, null);
    const next = !had.trim() ? text : had.includes(text) ? had : had.replace(/\s+$/, '') + '\n\n' + text;
    setDraft(provider, departmentId, null, next);
    clearTransientError();
    stamp = ++stampSeq;
    focusSeq = ++focusCounter;
    changed?.();
    return true;
  }

  return { scene, handle, reset, pickDepartment, current, prefillDraft };
}
