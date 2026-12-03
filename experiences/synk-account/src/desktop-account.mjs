// Renderer adapter. Credentials remain inside the desktop main process.
// trail: the main process knows the Atlas record path (world-account.mjs reads it from the environment). Older PC apps do not, and keep the current path.
export function createDesktopAccountClient({ bridge, product, guard, trail = false }) {
  if (!['platform', 'world'].includes(product) || typeof guard !== 'function' || typeof bridge?.accountRequest !== 'function') throw new TypeError('Trusted desktop account bridge required');
  async function request(operation, params = {}, signal) {
    guard();
    if (signal?.aborted) throw Object.assign(new Error('요청을 취소했어요.'), { code: 'ABORTED' });
    const result = await bridge.accountRequest(operation, params);
    guard();
    if (signal?.aborted) throw Object.assign(new Error('요청을 취소했어요.'), { code: 'ABORTED' });
    if (result?.ok !== true) throw Object.assign(new Error(result?.error?.message || '계정 연결을 확인하지 못했어요.'), {
      code: result?.error?.code || 'ACCOUNT_UNAVAILABLE', retryable: result?.error?.retryable === true,
      status: result?.error?.status, revision: result?.revision, ...(Array.isArray(result?.ids) ? { ids: result.ids } : {}),
    });
    return result;
  }
  return Object.freeze({
    configured: true, product,
    play: Object.freeze({
      load: () => request('playLoad'),
      mutate: body => request('playMutate', body),
    }),
    load: () => request('load'), release: () => request('release'), atlasSummary: () => request('atlasSummary'),
    // 「내 성향」 answers (read only); WORLD reads them to choose practice.
    understandingLoad: () => request('understandingLoad'),
    setLearning: (enabled, expected_revision) => request('setLearning', { enabled, expected_revision }),
    updateProfile: (profile, expected_profile_revision) => request('updateProfile', { profile, expected_profile_revision }),
    revokeSession: session_id => request('revokeSession', { session_id }),
    revokeAll: () => request('revokeAll'), requestDeletion: request_id => request('requestDeletion', { request_id }),
    // The account screen offers this while a deletion is still inside its 7-day grace (account-view.mjs).
    cancelDeletion: request_id => request('cancelDeletion', { request_id }),
    exportPage: ({ after = 0, until } = {}) => request('exportPage', { after, ...(until == null ? {} : { until }) }),
    learning: Object.freeze({
      get: ({ after, revision, signal }) => request('learningGet', { after, revision }, signal),
      post: ({ revision, events, signal }) => request('learningPost', { revision, events }, signal),
    }),
    memory: Object.freeze({
      get: ({ revision, signal }) => request('memoryGet', { revision }, signal),
      post: ({ revision, entries, signal }) => request('memoryPost', { revision, entries }, signal),
    }),
    // The web client's `trail` (account-client.cjs): the same seven requests, named for the main process.
    ...(trail === true ? { trail: Object.freeze({
      get: ({ revision, since = null, signal }) => request('trailGet', { revision, ...(since ? { since } : {}) }, signal),
      post: ({ revision, events, since = null, signal }) => request('trailPost', { revision, events, ...(since ? { since } : {}) }, signal),
      clear: ({ revision, signal }) => request('trailClear', { revision }, signal),
      lookback: ({ revision, offset, signal }) => request('trailLookback', { revision, offset }, signal),
      firstAnswers: ({ revision, game, days, signal }) => request('trailFirstAnswers', { revision, game, days }, signal),
      lastClear: ({ signal } = {}) => request('trailLastClear', {}, signal),
      responses: ({ revision, signal }) => request('trailResponses', { revision }, signal),
    }) } : {}),
  });
}

// Same trusted IPC and main-process token store, with classroom-only operations.
export function createDesktopClassroomClient({bridge,product,guard}) {
  if(!['platform','world'].includes(product)||typeof guard!=='function'||typeof bridge?.accountRequest!=='function')throw new TypeError('Trusted desktop classroom bridge required');
  return async function request(operation,{classId,query,body}={}, {signal}={}) {
    guard();
    if(signal?.aborted)throw Object.assign(new Error('요청을 취소했어요.'),{code:'ABORTED'});
    const result=await bridge.accountRequest('classroom',{operation,...(classId===undefined?{}:{classId}),...(query===undefined?{}:{query}),...(body===undefined?{}:{body})});
    guard();
    if(signal?.aborted)throw Object.assign(new Error('요청을 취소했어요.'),{code:'ABORTED'});
    if(result?.ok!==true)throw Object.assign(new Error(result?.error?.message||'수업 연결을 확인하지 못했어요.'),{code:result?.error?.code||'CLASSROOM_UNAVAILABLE',retryable:result?.error?.retryable===true,status:result?.error?.status,revision:result?.revision});
    return result;
  };
}

export function authMessage(state) {
  if (!state?.configured) return '이 앱에는 SYNK ID 로그인 설정이 아직 없어요. 기본 학습은 로그인 없이 할 수 있어요.';
  if (state.error?.message) return state.error.message;
  return ({
    restoring: '저장된 로그인을 확인하고 있어요.',
    'signing-in': '브라우저에서 SYNK ID 로그인을 마치면 이 앱으로 연결돼요.',
    'signed-in': 'SYNK ID로 로그인했어요. 계정 정보를 불러오고 있어요.',
    'signed-out': 'SYNK ID로 로그인하면 휴대폰과 PC에서 같은 계정을 써요.',
    error: '로그인을 확인하지 못했어요. 다시 시도해 주세요.',
  })[state.status] || '로그인 상태를 확인하고 있어요.';
}
