// 솔리오 멘토 피드백 화면(/mentor-review). 서버 몫은 solio-mentor-ops.mjs.
// - SYNK ID 고객 로그인 세션으로 들어온다. 의뢰 자료는 /api/mentor-portal/packet(서버가 get-mentor-packet 한 길로만 받아 줌)에서 글로만 받는다.
// - 다운로드 단추가 없다. 자료 칸은 고를 수 없고 복사 · 오른쪽 단추 · 끌기를 막는다(입력칸은 그대로). 인쇄하면 비어 나온다.
// - 화면 전체에 멘토 별칭과 열람 시각의 옅은 대각 워터마크를 깐다. 완벽한 막기가 아니라 재공유를 억제하고 추적하는 장치다.
// - 모든 글은 textContent와 만든 요소로만 넣는다(HTML 글을 그대로 끼우지 않는다).
const main = document.getElementById('mr-main'), who = document.getElementById('mr-who'), mark = document.getElementById('mr-mark');
let csrf = '', me = null;
// GA7 · CA11: 처음 로그인한 SYNK 계정. 토큰을 다시 받을 때 다른 계정의 토큰을 채택하지 않게 대 본다
let signedUserId = null;
// 열기 · 목록 요청의 차례 번호. 늦게 도착한 앞선 응답이 지금 화면(다른 의뢰와 작성 중인 피드백)을 덮지 않게 한다
let openSeq = 0;
// GF5: 지금 화면이 목록인지 의뢰 화면인지. 열기 · 목록을 누른 순간 바꾼다(응답을 기다리는 동안에도 사용자의 뜻을 따른다)
let mode = 'list';

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'value') e.value = v; else if (k === 'onclick') e.addEventListener('click', v); else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return e;
}
const show = (...nodes) => main.replaceChildren(...nodes.filter(Boolean));
const say = message => el('p', { class: 'mr-notice', role: 'status' }, message);

/* GF9: 응답이 영영 오지 않아도 30초 뒤 끊어 제출 단추 잠금이 풀리게 한다(지원하는 브라우저에서) */
const timeoutSignal = () => (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(30000) : undefined);
/* GF8: 200이어도 평범한 객체가 아니거나(null · [] · HTML) ok: false면 성공으로 보지 않는다 */
const plainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
async function api(path, { method = 'GET', body } = {}) {
  const signal = timeoutSignal();
  let res;
  try {
    res = await fetch(path, { method, credentials: 'same-origin', headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, ...(body ? { body: JSON.stringify(body) } : {}), ...(signal ? { signal } : {}) });
  } catch { throw Object.assign(new Error('NETWORK'), { code: 'NETWORK', status: 0 }); }
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) throw Object.assign(new Error(data?.code || 'NETWORK'), { code: data?.code || 'NETWORK', status: res.status });
  if (!plainObject(data) || data.ok === false) throw Object.assign(new Error((plainObject(data) && data.code) || 'BAD_REPLY'), { code: (plainObject(data) && data.code) || 'BAD_REPLY', status: res.status });
  return data;
}
/* GF3 · CF1 · GA7 · CA11: 쓰던 양식은 그대로 두고 /api/customer/me에서 새 토큰을 받는다.
   같은 SYNK 계정이고 /api/mentor-portal/me가 같은 활성 멘토(현재 서약 유지)일 때만 토큰을 채택한다.
   로그아웃은 SIGN_IN_REQUIRED, 다른 계정 · 다른 멘토는 ACCOUNT_CHANGED, 활동 꺼짐은 NOT_ACTIVE, 서약 만료는 NDA_REQUIRED.
   네트워크 등 잠깐의 실패는 CSRF_STALE(토큰은 그대로 두고 양식도 남긴다) */
const REFRESH_STOP = ['SIGN_IN_REQUIRED', 'CANCELLED', 'PURGED', 'NOT_ASSIGNED', 'NOT_FOUND', 'NOT_ACTIVE', 'NOT_MENTOR', 'NDA_REQUIRED', 'FORBIDDEN'];
async function refreshCsrf() {
  let c, m;
  // GA24: /api/customer/me가 직접 401 · SIGN_IN_REQUIRED로 거절하면 잠깐의 실패(CSRF_STALE)가 아니라 로그인 만료로 본다
  try { c = await api('/api/customer/me'); } catch (e) { return { ok: false, code: e?.code === 'SIGN_IN_REQUIRED' || e?.status === 401 ? 'SIGN_IN_REQUIRED' : 'CSRF_STALE' }; }
  if (!c?.authenticated) return { ok: false, code: 'SIGN_IN_REQUIRED' };
  try { m = await api('/api/mentor-portal/me'); } catch (e) { return { ok: false, code: REFRESH_STOP.includes(e?.code) ? e.code : 'CSRF_STALE' }; }
  if ((signedUserId && c?.user?.id !== signedUserId) || !m || m.mentorId !== me?.mentorId) return { ok: false, code: 'ACCOUNT_CHANGED' };
  if (m.active === false) return { ok: false, code: 'NOT_ACTIVE' };
  if (!m.ndaCurrent) return { ok: false, code: 'NDA_REQUIRED' };
  if (typeof c.csrfToken !== 'string' || !c.csrfToken) return { ok: false, code: 'CSRF_STALE' };
  csrf = c.csrfToken;
  return { ok: true };
}
const CODE_TEXT = {
  SIGN_IN_REQUIRED: 'SYNK ID로 로그인해 주세요.', NOT_MENTOR: '등록된 멘토 계정이 아닙니다. 운영자에게 문의해 주세요.', NDA_REQUIRED: '비밀유지 서약을 먼저 해 주세요.',
  NOT_ASSIGNED: '지금 배정된 의뢰가 아닙니다.', PURGED: '보관 기간(30일)이 지났거나 손님이 지운 의뢰라 열 수 없습니다.', CANCELLED: '취소된 의뢰입니다.', LATE: '제출 기한이 지났습니다.',
  STRENGTHS: '강점 세 칸을 모두 채워 주세요(칸마다 400자까지).', IMPROVEMENTS: '보완점 세 칸 모두 칸 이름과 고칠 방향을 채워 주세요.', JUDGE_VIEW: '예상 점수(0~100)와 까닭을 적어 주세요.',
  SUMMARY: '한 줄 총평을 120자 안의 한 줄로 적어 주세요.', NOT_CONFIGURED: '아직 의뢰 자료를 열 수 없습니다. 운영자에게 알려 주세요.',
  SCORE: '예상 점수는 0부터 100까지의 정수로만 적어 주세요(예: 72).', NOT_ACTIVE: '서약을 마쳤습니다. 운영자가 멘토 활동을 켜면 의뢰를 받을 수 있습니다.',
  NOT_FOUND: '이 의뢰를 더 이상 찾을 수 없습니다.', FORBIDDEN: '이 의뢰를 볼 권한이 없습니다.',
  CONTROL: '눈에 보이지 않는 특수 문자가 섞여 있습니다. 붙여 넣은 칸을 지우고 다시 적어 주세요.',
  CSRF: '보안 확인을 갱신했습니다. 다시 「피드백 내기」를 눌러 주세요.',
  CSRF_STALE: '보안 확인이 만료됐습니다. 쓰던 내용은 그대로 두었으니 잠시 뒤 다시 내 주세요.',
  ACCOUNT_CHANGED: '다른 계정으로 로그인이 바뀌어 의뢰 자료와 쓰던 양식을 닫았습니다. 원래 멘토 계정으로 다시 열어 주세요.',
  SIGNED_OUT: '세션이 만료돼 의뢰 자료를 숨겼습니다. 새 탭에서 같은 계정으로 로그인한 뒤 다시 제출해 주세요.',
};
const textOf = code => CODE_TEXT[code] || '지금은 처리하지 못했습니다. 잠시 뒤 다시 해 주세요.';

/* 복사 · 오른쪽 단추 · 끌기 억제(입력칸은 쓸 수 있게 둔다) */
const editable = t => t instanceof HTMLElement && (t.closest('textarea,input') !== null);
for (const type of ['copy', 'cut', 'contextmenu', 'dragstart', 'selectstart']) document.addEventListener(type, e => { if (!editable(e.target)) e.preventDefault(); });
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && ['p', 's'].includes(e.key.toLowerCase())) e.preventDefault(); });

function watermark(alias, at) {
  const label = `${alias} · ${new Date(at).toLocaleString('ko-KR')}`;
  // GF10: 큰 화면(4K)에서도 가운데가 비지 않게 창 넓이에 비례해 타일 수를 늘린다
  const w = Number(globalThis.innerWidth) || 0, h = Number(globalThis.innerHeight) || 0;
  const count = Math.max(120, Math.ceil((w * h) / 30000));
  mark.replaceChildren(...Array.from({ length: count }, () => el('span', {}, label)));
}

/* 점수는 입력 글 그대로 0~100 정수만 받는다(1e2 · 85.5 · 85abc · 빈칸 거절) */
const SCORE = /^(?:100|[1-9]?\d)$/;
const scoreOf = raw => (typeof raw === 'string' && SCORE.test(raw) ? Number(raw) : null);
/* 의뢰 권한이 끝났다는 응답: 자료를 화면에 더 남기지 않는다.
   상태 번호(403 · 404 · 409)가 아니라 코드로만 가른다(CE4). 403 CSRF처럼 다시 내면 되는 거절에 쓰던 양식이 날아가지 않게 한다 */
// GF2: 서약 · 권한이 끝난 응답(NDA_REQUIRED · FORBIDDEN)과 다른 계정으로 바뀜(ACCOUNT_CHANGED)은 자료와 양식을 바로 걷는다.
// GA28: 로그인 만료(SIGN_IN_REQUIRED)는 여기 넣지 않는다. 가림을 푼 자료만 걷고 쓰던 양식은 남긴다(form의 signedOut)
const REVOKED = ['CANCELLED', 'PURGED', 'NOT_ASSIGNED', 'NOT_FOUND', 'NOT_ACTIVE', 'NOT_MENTOR', 'NDA_REQUIRED', 'FORBIDDEN', 'ACCOUNT_CHANGED'];
const revoked = code => REVOKED.includes(code);
/* 서버(CONTROL)와 같은 제어 문자: 줄바꿈 · 탭은 여기서 보지 않고 칸마다 따로 본다 */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/* 로그인 시작이 실패해도 버튼은 그대로 두고 카드 안 안내 칸만 바꾼다(바로 다시 누를 수 있게) */
async function login(slot) {
  try {
    const r = await api('/api/customer/synk-id/start', { method: 'POST', body: {} });
    if (typeof r?.authorizationUrl === 'string' && r.authorizationUrl.startsWith('https://')) { location.href = r.authorizationUrl; return; }
    slot.replaceChildren(say(textOf('')));
  } catch (e) { slot.replaceChildren(say(textOf(e.code))); }
}
function loginCard() {
  const slot = el('div', { class: 'mr-slot', 'aria-live': 'polite' });
  return show(el('h1', { class: 'mr-h' }, 'SYNK ID로 로그인해 주세요.'), el('p', { class: 'mr-sub' }, '로그인한 뒤 이 주소(/mentor-review)로 다시 와 주세요.'),
    el('section', { class: 'mr-card mr-login' }, el('div', { class: 'mr-row' }, el('button', { class: 'mr-pill', type: 'button', onclick: () => login(slot) }, 'SYNK ID로 로그인')), slot));
}
/* 신규 멘토: 서약은 마쳤지만 운영자가 아직 활동을 켜지 않았을 때 */
function waiting() {
  return show(el('h1', { class: 'mr-h' }, '활성화를 기다리고 있습니다'), el('p', { class: 'mr-sub' }, textOf('NOT_ACTIVE')));
}
async function boot() {
  try {
    const c = await api('/api/customer/me'); csrf = c?.csrfToken || '';
    if (!c?.authenticated) return loginCard();
    signedUserId = typeof c.user?.id === 'string' && c.user.id ? c.user.id : null;
  }
  catch { return show(say('로그인 상태를 확인하지 못했습니다. 잠시 뒤 다시 열어 주세요.')); }
  try { me = await api('/api/mentor-portal/me'); } catch (e) { return show(say(textOf(e.code))); }
  who.textContent = `${me.alias} 멘토`;
  watermark(me.alias, Date.now());
  if (!me.ndaCurrent) return nda();
  if (me.active === false) return waiting();
  return list();
}
function nda() {
  const box = el('input', { type: 'checkbox', id: 'mr-nda' });
  show(el('h1', { class: 'mr-h' }, '비밀유지 서약'),
    el('section', { class: 'mr-card' }, ...[
      '열람한 의뢰서의 내용을 외부에 쓰거나 AI 학습에 넣지 않습니다.', '손님을 따로 찾거나 연락하지 않습니다.',
      '의뢰 자료를 저장 · 촬영 · 복사해 다른 사람에게 주지 않습니다.', '위반하면 정산이 보류되고 등록이 해지됩니다.'].map(t => el('p', { class: 'mr-detail' }, t))),
    el('label', { class: 'mr-label', for: 'mr-nda' }, box, ' 위 내용을 읽었고 지키겠습니다.'),
    el('div', { class: 'mr-row' }, el('button', { class: 'mr-pill', type: 'button', onclick: async () => {
      if (!box.checked) return main.append(say('서약 칸에 체크해 주세요.'));
      try { await api('/api/mentor-portal/nda', { method: 'POST', body: { version: me.ndaVersion, agree: true } }); me.ndaCurrent = true; if (me.active === false) waiting(); else list(); } catch (e) { main.append(say(textOf(e.code))); }
    } }, '서약하기')));
}
async function list() {
  const seq = ++openSeq;
  mode = 'list';
  let rows = [];
  try { rows = (await api('/api/mentor-portal/assignments')).assignments || []; } catch (e) { if (seq === openSeq) show(say(textOf(e.code))); return; }
  if (seq !== openSeq) return;
  show(el('h1', { class: 'mr-h' }, '맡은 의뢰'), el('p', { class: 'mr-sub' }, '수락하면 72시간 안에 피드백을 내 주세요.'),
    rows.length ? el('ul', { class: 'mr-list' }, ...rows.map(a => el('li', {}, el('span', {}, `${a.state === 'offered' ? '수락 대기' : '진행 중'} · ${a.dueAt ? '마감 ' + new Date(a.dueAt).toLocaleString('ko-KR') : ''}`),
      a.state === 'offered' ? el('button', { class: 'mr-ghost', type: 'button', onclick: () => accept(a.requestId) }, '수락하기')
        : el('button', { class: 'mr-pill', type: 'button', onclick: () => open(a.requestId) }, '열기')))) : el('p', { class: 'mr-detail' }, '지금 맡은 의뢰가 없습니다.'));
}
/* 수락 응답도 차례 번호로 지킨다(GE8): 그 사이 다른 의뢰를 열었으면 늦은 응답이 그 화면을 목록으로 덮지 않는다 */
async function accept(requestId) {
  const seq = openSeq;
  try { await api('/api/mentor-portal/accept', { method: 'POST', body: { requestId } }); }
  catch (e) { if (seq === openSeq) main.append(say(textOf(e.code))); return; }
  // GF5: 목록 화면이면(다른 수락이 그 사이 목록을 한 번 갱신해 차례 번호가 바뀌었어도) 최신 목록을 다시 받는다
  if (seq === openSeq || mode === 'list') list();
}
async function open(requestId) {
  const seq = ++openSeq;
  mode = 'detail';
  let p;
  try { p = await api('/api/mentor-portal/packet', { method: 'POST', body: { requestId } }); } catch (e) { if (seq === openSeq) main.append(say(textOf(e.code))); return; }
  if (seq !== openSeq) return;
  watermark(p.watermark?.alias || me.alias, Date.parse(p.watermark?.viewedAt) || Date.now());
  const packet = el('section', { class: 'mr-card mr-packet', 'aria-label': '의뢰 자료' },
    el('p', { class: 'mr-label' }, '의뢰 제목'), el('p', {}, p.title),
    el('p', { class: 'mr-label' }, '손님 질문'), ...p.question.split('\n').map(l => el('p', {}, l)),
    p.unmasked_fields.length ? [el('p', { class: 'mr-label' }, '손님이 가림을 푼 칸'), el('div', { class: 'mr-grid' }, ...p.unmasked_fields.flatMap(f => [el('span', {}, f.field), el('span', {}, f.value)]))] : null,
    el('p', { class: 'mr-label' }, '익명화 요약'), el('div', { class: 'mr-serif' }, ...p.packet.split('\n').map(l => el('p', {}, l || ' '))));
  // GF4: 이 화면의 차례 번호를 양식에 고정한다. 「목록으로」를 누르면 제출 단추를 바로 잠근다
  // GA7: 상단 제목(비공개 사업명)도 양식에 넘겨 로그인 만료 때 함께 가린다
  const titleEl = el('h1', { class: 'mr-h' }, p.title);
  const f = form(requestId, seq, packet, titleEl);
  const back = () => { f.send.disabled = true; return list(); };
  show(el('div', { class: 'mr-row' }, el('button', { class: 'mr-ghost', type: 'button', onclick: back }, '목록으로')), titleEl, packet, f.box);
}
function form(requestId, viewSeq, packet, titleEl) {
  const ta = (id, label, max) => [el('label', { class: 'mr-label', for: id }, label), el('textarea', { id, class: 'mr-input', maxlength: max, rows: 3 })];
  const inp = (id, label, max, type = 'text', inputmode = null) => [el('label', { class: 'mr-label', for: id }, label), el('input', { id, class: 'mr-input', type, maxlength: max, inputmode })];
  const send = el('button', { class: 'mr-pill', type: 'submit' }, '피드백 내기');
  const box = el('form', { class: 'mr-card', 'aria-label': '피드백 양식' },
    el('p', { class: 'mr-label' }, '강점 세 가지'), ...[0, 1, 2].flatMap(i => ta('mr-s' + i, `강점 ${i + 1}`, 400)),
    el('p', { class: 'mr-label' }, '보완점 세 가지 (어느 칸을 어떻게)'), ...[0, 1, 2].flatMap(i => [...inp('mr-is' + i, `보완점 ${i + 1} · 칸 이름`, 60), ...ta('mr-id' + i, `보완점 ${i + 1} · 고칠 방향`, 600)]),
    ...inp('mr-score', '심사위원이라면: 예상 점수 (0~100 정수)', 3, 'text', 'numeric'), ...ta('mr-reason', '그 점수의 까닭', 600),
    ...inp('mr-sum', '한 줄 총평', 120),
    el('div', { class: 'mr-row' }, send));
  let busy = false;
  // GA28: 로그인이 만료된 뒤에는 다음 제출 전에 refreshCsrf()로 같은 계정 · 같은 활성 멘토인지 먼저 확인한다
  let recheck = false;
  const toList = () => el('div', { class: 'mr-row' }, el('button', { class: 'mr-ghost', type: 'button', onclick: list }, '목록으로'));
  // 손님이 지웠거나 배정 · 권한이 끝났거나 계정이 바뀌었다: 자료와 작성칸을 즉시 통째로 걷고 안내와 「목록으로」만 남긴다
  const closeAll = code => { openSeq += 1; mode = 'done'; show(say(textOf(code)), toList()); };
  // GA28: 로그인 만료는 가림을 푼 의뢰 자료만 걷고, 쓰던 양식은 남겨 새 탭에서 다시 로그인한 뒤 낼 수 있게 한다
  const signedOut = () => {
    if (titleEl) titleEl.textContent = '세션 만료';
    packet?.replaceChildren(say(textOf('SIGNED_OUT')),
      el('div', { class: 'mr-row' }, el('a', { class: 'mr-pill', href: '/mentor-review', target: '_blank', rel: 'noopener' }, '새 탭에서 로그인하기')));
    recheck = true; busy = false; send.disabled = false;
  };
  const stop = code => {
    if (code === 'SIGN_IN_REQUIRED') return signedOut();
    if (revoked(code)) return closeAll(code);
    busy = false; send.disabled = false;
    box.append(say(textOf(code)));
  };
  box.addEventListener('submit', async e => {
    e.preventDefault();
    // CE7: 내는 중에는 단추를 잠그고 두 번째 제출을 받지 않는다
    if (busy) return;
    // GF4: 이 양식을 연 화면이 더 이상 지금 화면이 아니면 내지 않는다
    if (viewSeq !== openSeq) return;
    const v = id => document.getElementById(id).value;
    const raw = ['mr-s0', 'mr-s1', 'mr-s2', 'mr-is0', 'mr-is1', 'mr-is2', 'mr-id0', 'mr-id1', 'mr-id2', 'mr-score', 'mr-reason', 'mr-sum'].map(v);
    if (raw.some(x => CONTROL.test(x))) return box.append(say(textOf('CONTROL')));
    const score = scoreOf(v('mr-score'));
    if (score === null) return box.append(say(textOf('SCORE')));
    const feedback = { strengths: [0, 1, 2].map(i => v('mr-s' + i).trim()), improvements: [0, 1, 2].map(i => ({ section: v('mr-is' + i).trim(), direction: v('mr-id' + i).trim() })),
      judgeView: { score, reason: v('mr-reason').trim() }, summary: v('mr-sum').trim() };
    const problem = check(feedback);
    if (problem) return box.append(say(textOf(problem)));
    // GE8 · GF4: 이 양식을 연 화면의 차례 번호(viewSeq). 응답이 오기 전에 목록으로 가거나 다른 의뢰를 열었으면 늦은 응답으로 그 화면을 바꾸지 않는다
    const seq = viewSeq;
    busy = true; send.disabled = true;
    if (recheck) {
      const r = await refreshCsrf();
      if (seq !== openSeq) return;
      if (!r.ok) return stop(r.code);
      recheck = false;
    }
    try {
      await api('/api/mentor-portal/submit', { method: 'POST', body: { requestId, feedback } });
      if (seq !== openSeq) return;
      openSeq += 1; mode = 'done';
      show(el('h1', { class: 'mr-h' }, '피드백을 냈습니다.'), el('p', { class: 'mr-sub' }, '손님 앱에 바로 전해집니다. 고맙습니다.'), el('div', { class: 'mr-row' }, el('button', { class: 'mr-ghost', type: 'button', onclick: list }, '목록으로')));
    } catch (err) {
      if (seq !== openSeq) return;
      if (err.code === 'CSRF') {
        // GF3 · CF1 · GA7: 같은 계정 · 같은 활성 멘토일 때만 새 토큰을 받아 두고 다시 누르면 바로 통하게 한다.
        // 로그아웃이면 자료만 걷고, 다른 계정 · 권한 종료면 자료와 양식을 모두 걷는다
        const r = await refreshCsrf();
        if (seq !== openSeq) return;
        if (!r.ok) return stop(r.code);
        busy = false; send.disabled = false;
        return box.append(say(textOf('CSRF')));
      }
      stop(err.code);
    }
  });
  return { box, send };
}
/* 서버(checkMentorFeedback)와 같은 규칙 */
function check(f) {
  const ok = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max;
  if (!f.strengths.every(s => ok(s, 400))) return 'STRENGTHS';
  if (!f.improvements.every(i => ok(i.section, 60) && ok(i.direction, 600))) return 'IMPROVEMENTS';
  if (!Number.isInteger(f.judgeView.score) || f.judgeView.score < 0 || f.judgeView.score > 100 || !ok(f.judgeView.reason, 600)) return 'JUDGE_VIEW';
  if (!f.improvements.every(i => !/\r|\n/.test(i.section))) return 'IMPROVEMENTS';
  if (!ok(f.summary, 120) || /\r|\n/.test(f.summary)) return 'SUMMARY';
  return null;
}
void boot();
