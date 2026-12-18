'use strict';
// Framework-neutral client: both SYNK products use this contract. No token storage here.
function fault(code, message, retryable = false, extra = {}) {
  return Object.assign(new Error(message), { code, retryable, ...extra });
}
const messages = {
  FEATURE_DISABLED: '기록 연결은 아직 준비 중이에요. 기본 연습은 계속 이용할 수 있어요.',
  REVISION_CONFLICT: '다른 기기에서 연결 설정이 바뀌었어요. 계정을 다시 확인해 주세요.',
  PROFILE_CONFLICT: '다른 기기에서 프로필이 바뀌었어요. 다시 확인해 주세요.',
  LEARNING_DISABLED: '학습 기록 연결이 꺼져 있어요. 내 SYNK 계정에서 확인해 주세요.',
  WRITES_DISABLED: '이 앱에서는 학습 기록을 아직 계정에 올리지 않아요. 기록은 이 기기에 남아 있어요.',
  HISTORY_CAPACITY: '기록 보관 한도에 도달했어요. 기존 기록은 보존되어 있으니 고객 지원에 문의해 주세요.',
  SESSION_REVOKED: '기기 연결이 해제됐어요. 다시 로그인해 주세요.',
  AUTH_REQUIRED: '다시 로그인해 주세요.', AUTH_SESSION_MISSING: '로그인 정보를 새로 확인해야 해요. 다시 로그인해 주세요.',
  EVENT_CONFLICT: '학습 기록을 대조하지 못했어요. 기존 기록은 보존하고 연결을 중단했어요.',
  INVALID_REASONS: '배우는 이유는 1~3개까지 고를 수 있어요. 다시 골라 주세요.',
  INVALID_EVALUATION: '답을 저장하지 못했어요. 보기에서 다시 골라 주세요.',
  EVALUATION_NOT_ASKED: '학원에 소속된 계정에는 이 질문을 하지 않아요.',
  ACCOUNT_UNAVAILABLE: '계정 삭제를 요청한 상태라 저장할 수 없어요. 요청을 취소하면 다시 쓸 수 있어요.',
  REQUEST_NOT_FOUND: '취소할 삭제 요청을 찾지 못했어요. 계정을 다시 확인해 주세요.',
  DELETION_NOT_CANCELLABLE: '삭제를 이미 처리하고 있어서 취소할 수 없어요. hello@synk.im으로 문의해 주세요.',
  MY_INFO_UNAVAILABLE: '내 정보는 아직 준비 중이에요. 연습은 그대로 이용할 수 있어요.',
  MEMORY_UNAVAILABLE: '고른 설정을 계정에 저장하는 기능은 아직 준비 중이에요. 이 기기에는 그대로 남아요.',
  MEMORY_CAPACITY: '계정에 저장할 수 있는 맞춤 기록이 가득 찼어요. 이 기기에는 그대로 남아요.',
  INVALID_MEMORY: '맞춤 기록을 계정에 저장하지 못했어요. 이 기기에는 그대로 남아요.',
  SUMMARY_UNAVAILABLE: '아틀라스 요약은 아직 준비 중이에요.',
  CODE_INVALID: '입력하신 코드를 찾지 못했어요. 글자를 다시 확인해 주세요.',
  CODE_EXPIRED: '만료된 이용권 코드예요.',
  CODE_REVOKED: '취소된 이용권 코드예요.',
  CODE_EXHAUSTED: '이미 사용 횟수가 모두 소진된 코드예요.',
  RATE_LIMITED: '잘못된 시도가 많아 잠시 제한됐어요. 10분 뒤 다시 시도해 주세요.',
};
function createAccountClient({ url, anonKey, product, appVersion = '0.2.0', getAccessToken, refresh, guard,
  fetch: fetcher = globalThis.fetch, timeoutMs = 12000 }) {
  if (!['world', 'platform'].includes(product) || typeof guard !== 'function' || typeof getAccessToken !== 'function') throw new TypeError('An authenticated product host is required');
  const configured = !!url && !!anonKey;
  async function request(path, body, { signal, keepalive } = {}) {
    const checkCancelled = () => { if (signal?.aborted) throw fault('NETWORK', '요청을 중단했어요.', true); };
    guard();
    checkCancelled();
    if (!configured) throw fault('CONFIG', '계정 연결 설정이 아직 준비되지 않았어요.');
    const send = async token => {
      guard();
      checkCancelled();
      if (!token) throw fault('AUTH_REQUIRED', '다시 로그인해 주세요.');
      const abort = new AbortController();
      const cancel = () => abort.abort();
      if (signal?.aborted) cancel();
      signal?.addEventListener('abort', cancel, { once: true });
      const timer = setTimeout(cancel, timeoutMs);
      try {
        const response = await fetcher(`${url.replace(/\/$/, '')}/functions/v1/${path}`, {
          method: body === undefined ? 'GET' : 'POST', signal: abort.signal, ...(keepalive === true ? { keepalive: true } : {}),
          headers: { apikey: anonKey, Authorization: `Bearer ${token}`, 'X-SYNK-Product': product, 'X-SYNK-Contract': '1', 'X-SYNK-App-Version': appVersion,
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        // The timeout also bounds response body consumption.
        const data = await response.json().catch(() => null);
        guard();
        checkCancelled();
        if (abort.signal.aborted) throw fault('NETWORK', '연결을 확인하지 못했어요. 다시 시도해 주세요.', true);
        return { response, data };
      } catch (error) {
        guard();
        // Native AbortError has numeric code 20; it is a retryable transport
        // interruption, not one of the account contract's named errors.
        if (error?.name !== 'AbortError' && error?.code) throw error;
        throw fault('NETWORK', '연결을 확인하지 못했어요. 기록은 이 기기에 남겨 두고 다시 시도해요.', true);
      } finally { clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
    };
    const token = getAccessToken();
    let result = await send(token);
    if (result.response.status === 401 && typeof refresh === 'function') {
      const renewed = await refresh(token); guard();
      if (renewed) result = await send(renewed);
    }
    const { response, data } = result;
    if (!response.ok || data?.ok !== true) {
      const code = data?.error?.code || (response.status === 401 ? 'AUTH_REQUIRED' : response.status === 429 || response.status >= 500 ? 'SERVICE_UNAVAILABLE' : 'ACCOUNT_UNAVAILABLE');
      throw fault(code,
        messages[code] || (data?.error?.message !== code && data?.error?.message) || '계정 정보를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.',
        response.status === 429 || response.status >= 500,
        // ids: 서버가 짚은 사건 번호(409 EVENT_REVISION · EVENT_CONFLICT — Atlas 새 기록 길의 기기가 그 번호만 버린다).
        // gen · version · doc: 앱 세대와 앱 문서(409 APP_GEN은 지금 세대, APP_STATE_VERSION은 지금 세대 · version · 문서 — 기기가 합쳐 다시 쓴다).
        { status: response.status, revision: data?.revision, ...(Array.isArray(data?.ids) ? { ids: data.ids } : {}),
          ...(Number.isSafeInteger(data?.gen) ? { gen: data.gen } : {}), ...(Number.isSafeInteger(data?.version) ? { version: data.version } : {}),
          ...(data !== null && typeof data === 'object' && Object.prototype.hasOwnProperty.call(data, 'doc') ? { doc: data.doc } : {}) });
    }
    return data;
  }
  const action = (action, values = {}, options) => request('synk-account', { action, ...values }, options);
  const play = async body => {
    if (product !== 'world') throw fault('PRODUCT_FORBIDDEN', 'WORLD 계정으로 게임 기록을 연결해 주세요.');
    const data = await request('synk-play', body);
    if (data.scope !== 'synk-play' || typeof data.accountId !== 'string' || !data.accountId || !Number.isSafeInteger(data.revision) || data.revision < 0
      || !data.state || typeof data.state !== 'object' || !data.state.wallet || typeof data.state.wallet !== 'object' || !data.state.records || typeof data.state.records !== 'object' || typeof data.state.imported !== 'boolean') throw fault('INVALID_RESPONSE', '게임 계정 기록을 확인하지 못했어요. 다시 연결해 주세요.');
    // The account host validates the owner and product schema. Expose only the
    // fixed response contract, never server-added credentials or transport data.
    return { ok: true, scope: data.scope, accountId: data.accountId, revision: data.revision, state: data.state,
      ...(Object.hasOwn(data, 'result') ? { result: data.result } : {}), ...(data.duplicate === true ? { duplicate: true } : {}),
      // The record keys the server accepts (4-7 GF1). The WORLD play host checks their form.
      ...(Array.isArray(data.recordKeys) ? { recordKeys: data.recordKeys } : {}),
      // Records the server sends outside state so hosts that do not know their keys never see them (12-05 campus cafe).
      // Only the WORLD bridge that owns such a key reads it and checks its form.
      ...(data.extraRecords && typeof data.extraRecords === 'object' && !Array.isArray(data.extraRecords) ? { extraRecords: data.extraRecords } : {}) };
  };
  return Object.freeze({
    configured, product,
    play: Object.freeze({ load: () => play(), mutate: body => {
      if (!body || typeof body !== 'object' || Array.isArray(body)) return Promise.reject(fault('INVALID_REQUEST', '게임 저장 요청을 확인해 주세요.'));
      return play(body);
    } }),
    load: () => request('synk-account'),
    wardrobeLoad: () => request('synk-wardrobe'),
    wardrobeSave: values => request('synk-wardrobe', { action: 'save', ...values }),
    platformLoad: () => request('synk-personal?resource=platform-library'),
    platformSave: ({state,expected_revision}) => request('synk-personal', {resource:'platform-library',action:'save',state,expected_revision}),
    platformDelete: ({expected_revision}) => request('synk-personal', {resource:'platform-library',action:'delete',expected_revision}),
    insightLoad: () => request('synk-personal?resource=member-insight'),
    insightSave: ({state,expected_revision}) => request('synk-personal', {resource:'member-insight',action:'save',state,expected_revision}),
    insightDelete: ({expected_revision}) => request('synk-personal', {resource:'member-insight',action:'delete',expected_revision}),
    understandingLoad: () => request('synk-personal?resource=member-understanding'),
    understandingSave: ({state,expected_revision}) => request('synk-personal', {resource:'member-understanding',action:'save',state,expected_revision}),
    understandingDelete: ({expected_revision,document_version}) => request('synk-personal', {resource:'member-understanding',action:'delete',expected_revision,...(document_version!==undefined?{document_version}:{})}),
    release: () => request(`release-policy?app_version=${encodeURIComponent(appVersion)}`),
    setLearning: (enabled, expected_revision) => action('learning-consent', { enabled, expected_revision }),
    updateProfile: (profile, expected_profile_revision) => action('profile-update', { profile, expected_profile_revision }),
    revokeSession: (session_id, options) => action('revoke-session', { session_id }, options),
    revokeAll: () => action('revoke-all-sessions'),
    requestDeletion: request_id => action('delete-request', { request_id }),
    // 7일 취소 유예 동안(요청이 아직 처리 전일 때) 같은 요청 번호로 취소한다.
    cancelDeletion: request_id => action('delete-cancel', { request_id }),
    redeemAccessCode: (code, options) => action('redeem-access-code', { code }, options),
    // 「방문 목적 안내」 완료(platform 전용, lib/synk-account-purpose-onboarding.js). outcome은 'chosen' · 'skipped' · 'not-asked' 가운데 하나이고,
    // 고른 목적은 보내지 않는다. 이미 닫혔거나 줄이 없어도 { ok:true, onboarding:{ purpose:'none' } }다. 대기 여부는 load()의 onboarding이 그대로 넘긴다.
    // options: { signal, keepalive }.
    completePurposeOnboarding: (outcome, options) => action('purpose-onboarding-complete', { outcome }, options),
    // 「나 > 내 정보」 — 배우는 이유(덧붙이기)와 평가 전용 선택 응답(맞춤의 입력이 아니다).
    saveReasons: (reasons, other = null) => action('learn-reasons', { reasons, other }),
    skipReasons: () => action('learn-reasons-skip'),
    answerEvaluation: ({ age_band, gender, consent_version }) => action('evaluation-answer', { age_band, gender, consent_version }),
    skipEvaluation: () => action('evaluation-skip'),
    deleteEvaluation: () => action('evaluation-delete'),
    exportPage: ({ after = 0, until } = {}) => request(`synk-account?view=export&after=${encodeURIComponent(after)}${until == null ? '' : `&until=${encodeURIComponent(until)}`}`),
    // Core's summary of this account for any SYNK product: chosen settings, declared reasons and
    // the stored practice (only while learning storage is on). Never evaluation answers.
    atlasSummary: options => request('synk-account?view=atlas', undefined, options),
    exportAiPage: ({ after = 0, until } = {}) => request(`synk-account?view=ai-export&after=${encodeURIComponent(after)}${until == null ? '' : `&until=${encodeURIComponent(until)}`}`),
    // The town part of the export pages on under its own cursors (the first export page carries its first page).
    townExportPage: ({ afterCommand = '', afterEvent = '', at = '' } = {}) => request(`synk-account?view=town-export&afterCommand=${encodeURIComponent(afterCommand)}&afterEvent=${encodeURIComponent(afterEvent)}&at=${encodeURIComponent(at)}`),
    // SYNK TOWN's 「마을 기록」 (SYNK-appsscript vertical slice design §20-5, W6c): the card of what the town keeps of the
    // person, and the person's own rights over it — only rights commands, sent at the card's revision.
    townRecords: options => request('synk-town/records', undefined, options),
    townRights: ({ id, type, payload = {}, expectedRevision }) => request('synk-town/records', { id, type, payload, expectedRevision }),
    learning: Object.freeze({
      get: ({ after, revision, signal }) => request(`synk-learning?after=${encodeURIComponent(after)}&revision=${encodeURIComponent(revision)}`, undefined, { signal }),
      post: ({ revision, events, signal }) => request('synk-learning', { revision, events }, { signal }),
    }),
    // Atlas 새 기록 길(재설계 단계 4 — SYNK-appsscript docs/_ops/qa/atlas-redesign-20261110/단계4_계획.md §18-2 4 · §18-5-2): 2판 사건 올리기 ·
    // 달라진 줄만 내려 주는 요약 · 연습 기록 비우기. since = { edition, seq, gen? }(기기 기록부의 since()). 서버 스위치(SYNK_ATLAS_TRAIL) 뒤라
    // 꺼진 서버는 403 FEATURE_DISABLED(GET) · WRITES_DISABLED(POST — 쓰기만 막힘)로 답한다.
    trail: Object.freeze({
      get: ({ revision, since = null, signal }) => request(`synk-learning?view=trail&revision=${encodeURIComponent(revision)}${since
        ? `&edition=${encodeURIComponent(since.edition)}&since=${encodeURIComponent(since.seq)}${since.gen ? `&gen=${encodeURIComponent(since.gen)}` : ''}` : ''}`,
        undefined, { signal }),
      // apps = { <앱>: 그 묶음의 이 앱 사건을 지은 세대 }(SYNK HANGUL 365 계정 잇기 D7) — 서버는 세대가 다르거나 없는 이 앱 사건을 appRejected로 돌려준다.
      post: ({ revision, events, since = null, apps = null, signal }) => request('synk-learning?view=trail', { revision, events, ...(since ? { since } : {}), ...(apps ? { apps } : {}) }, { signal }),
      clear: ({ revision, signal }) => request('synk-learning?view=trail-clear', { revision }, { signal }),
      // 30일째 문장의 돌아보기 읽기(단계4_계획 §21-22). offset = 기기의 현지 시각 − UTC(분, −720 ~ 840). 답은 complete · reason? · summaryAt ·
      // lookback({ windows, month? }) — 접기가 끝까지 갔을 때만 month가 있다.
      lookback: ({ revision, offset, signal }) => request(`synk-learning?view=trail-lookback&revision=${encodeURIComponent(revision)}&offset=${encodeURIComponent(offset)}`, undefined, { signal }),
      // 예상 급수의 근거 읽기(단계4_계획 §21-23의 2). game = 판 번호의 게임 이름, days = 1 ~ 365의 정수(제품은 90). 답은 complete · reason? ·
      // summaryAt · firstAnswers({ game, days, since, bySkill }) — 접기가 끝까지 갔을 때만 firstAnswers가 있다.
      firstAnswers: ({ revision, game, days, signal }) => request(`synk-learning?view=trail-first-answers&revision=${encodeURIComponent(revision)}&game=${encodeURIComponent(game)}&days=${encodeURIComponent(days)}`, undefined, { signal }),
      // 마지막 비우기 읽기(단계4_계획 §22-4) — 판을 묻지 않는다(비우기의 결과를 모르는 기기는 앞 판을 들고 있다). 답은 revision(지금 판) ·
      // lastClear({ revision, at } — 비운 뒤의 새 판과 그 시각, 비운 적이 없으면 null).
      lastClear: ({ signal } = {}) => request('synk-learning?view=trail-clear', undefined, { signal }),
      // 판 응답 읽기(단계4_계획 §22-5). 답은 serverTime · complete · since · seen(이번에 본 창 안 응답 번호 전부 — 기기는 여기 든 내 응답을 다시
      // 얹지 않는다) · seenFrom(줄 상한에서 멈췄으면 마지막으로 읽은 순번, 창 안을 다 읽었으면 null) · responses([{ id, at, value, completionId,
      // decisionId, experienceId, variant }] — 30일 안, 뺀 것 제외, 새것부터).
      responses: ({ revision, signal }) => request(`synk-learning?view=trail-responses&revision=${encodeURIComponent(revision)}`, undefined, { signal }),
      // SYNK HANGUL 365 계정 잇기(SYNK-appsscript docs/디자인/몽글앱_계정잇기_20261218 D6 · D7). app = 표시 앱 이름(지금 'mongle-app').
      // 앱 문서 받기 — 답은 app · gen(지금 세대) · version(없으면 0) · doc(없으면 null) · updatedAt.
      appState: ({ revision, app, signal }) => request(`synk-learning?view=app-state&revision=${encodeURIComponent(revision)}&app=${encodeURIComponent(app)}`, undefined, { signal }),
      // 앱 문서 쓰기 — 같은 세대 · 같은 version일 때만 받고 답의 version이 하나 오른다. 409 APP_GEN(오류의 gen) · APP_STATE_VERSION(gen · version · doc).
      saveAppState: ({ revision, app, gen, version, doc, signal }) => request('synk-learning?view=app-state', { revision, app, gen, version, doc }, { signal }),
      // 이 앱만 비우기 — 답은 gen(새 세대) · removed · kept · revision(그대로). 넘긴 세대가 낡았으면 409 APP_GEN(오류의 gen).
      clearApp: ({ revision, app, gen, signal }) => request('synk-learning?view=trail-clear-app', { revision, app, gen }, { signal }),
      // 마지막 이 앱 비우기 읽기 — 판을 묻지 않는다. 답은 gen(지금 세대) · lastClear({ gen, at } — 비운 적이 없으면 null).
      lastClearApp: ({ app, signal }) => request(`synk-learning?view=trail-clear-app&app=${encodeURIComponent(app)}`, undefined, { signal }),
    }),
    // Core memory (lib/atlas/memory-sync.js): chosen presentation, content memories, declined offers.
    memory: Object.freeze({
      get: ({ revision, signal }) => request(`synk-learning?view=memory&revision=${encodeURIComponent(revision)}`, undefined, { signal }),
      post: ({ revision, entries, signal }) => request('synk-learning', { revision, memory: entries }, { signal }),
    }),
  });
}
module.exports = { createAccountClient };
