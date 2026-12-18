// 솔리오 「피드백 · 문의」(docs/디자인/솔리오_피드백문의_20261202/README.md). DOM이 없다. 화면은 solio-feedback-view.mjs가 그린다.
// · 나가는 것은 손님이 적은 글, 종류, 앱 버전, 계정 번호, 고른 화면 사진뿐이고 보내기 전에 값 그대로 보인다. 앱 버전과 계정 번호는 본체(solio-feedback.cjs)가 붙인다.
// · 화면 사진(12-18 유호님 「피드백창에 사진 (스크린샷) 첨부할수있으면 … 특히 기능적인문제는 더 좋을것같아」): 창을 열기 직전의 이 앱 화면을 본체가 한 장 찍어 둔다.
//   「고장」일 때만 처음부터 함께 보내고, 의견과 문의는 손님이 켜야 간다. 손님이 한 번 켜거나 끄면 종류를 바꿔도 그대로 둔다.
//   다른 사진은 붙여 넣거나 끌어다 놓거나 골라서 붙인다. 지금 화면까지 세 장이고, 본체가 다시 그린 JPG만 보낸다.
// · 보내지 못하면 글이 그대로 남는다. 같은 글은 같은 번호로 다시 보내므로 서버에 한 번만 저장된다. 글, 종류, 사진을 고치면 새 번호다.
// · 안 보낸 글은 이 PC에 계정마다 적어 두고, 보내고 나면 지운다. 사진은 적어 두지 않는다(창을 다시 열면 그때 화면을 새로 찍는다).
// · 앱 안 답장 길은 아직 없다. 답장이 필요하면 계정 화면과 같은 메일 주소를 알린다. 없는 답장과 시간을 약속하지 않는다.
// 시험: desktop/tests/solio-feedback.test.mjs
export const FEEDBACK_KEY = 'synk.solio.feedback.';
export const FEEDBACK_MAX = 2000;
export const FEEDBACK_SHOTS = 3;
export const FEEDBACK_MAIL = 'hello@synk.im';
export const FEEDBACK_KINDS = Object.freeze([
  Object.freeze({ id: 'idea', label: '의견', hint: '이렇게 바뀌면 좋겠다 싶은 점을 적어 주세요.' }),
  Object.freeze({ id: 'bug', label: '고장', hint: '무엇을 눌렀고 어떻게 됐는지 적어 주세요.' }),
  Object.freeze({ id: 'question', label: '문의', hint: '궁금한 점을 적어 주세요.' }),
]);
const KEPT = '적은 글은 그대로 있습니다.';
const NOTICES = Object.freeze({
  EMPTY: '글을 먼저 적어 주세요.',
  NETWORK: `보내지 못했습니다. ${KEPT} 인터넷 연결을 확인하고 다시 보내 주세요.`,
  LOGIN: '로그인을 확인하지 못해 보내지 않았습니다. 창을 닫고 다시 로그인한 뒤 보내 주세요.',
  ACCOUNT_CHANGED: '로그인한 계정이 바뀌어 보내지 않았습니다. 이 창을 닫고 다시 열어 주세요.',
  DAILY_LIMIT: `하루에 열 번까지 보낼 수 있습니다. ${KEPT} 내일 다시 보내 주세요.`,
  TOO_LONG: `${FEEDBACK_MAX.toLocaleString('ko-KR')}자까지 보낼 수 있습니다. 글을 조금 줄여 주세요.`,
  VALUE: '이 글은 보내지 못했습니다. 글을 조금 고쳐 다시 보내 주세요.',
  CONFLICT: `보내지 못했습니다. ${KEPT} 「다시 보내기」를 눌러 주세요.`,
  FULL: `지금은 글을 더 받지 못합니다. ${KEPT} 급하시면 ${FEEDBACK_MAIL}으로 메일을 보내 주세요.`,
  BUSY: '앞서 보낸 글이 아직 가는 중입니다. 잠시 뒤 다시 눌러 주세요.',
  CLOSED: '이 창에서는 보낼 수 없습니다.',
  CHECKED: '앱 버전과 계정 번호를 확인했습니다. 보내는 것을 보시고 한 번 더 눌러 주세요.',
  SHOT: `사진을 보내지 못했습니다. ${KEPT} 사진을 빼고 다시 보내 주세요.`,
  SHOT_WAIT: '사진을 붙이는 중입니다. 잠시 뒤 다시 눌러 주세요.',
});
// 사진 칸 아래에 서는 알림. 보내기 알림과 따로 선다
const SHOT_NOTICES = Object.freeze({
  SHOT_MAX: `사진은 지금 화면까지 ${FEEDBACK_SHOTS}장을 보낼 수 있습니다.`,
  SHOT_TYPE: 'PNG나 JPG 사진만 붙일 수 있습니다.',
  SHOT_BIG: '사진이 너무 커서 붙이지 못했습니다. 화면 일부만 잘라 다시 붙여 주세요.',
  SHOT_FAIL: '사진을 붙이지 못했습니다. 한 번 더 해 주세요.',
});
const CODES = Object.freeze({ SIGN_IN_REQUIRED: 'LOGIN', LAUNCHER_ONLY: 'CLOSED' });
const REPLY = `앱 안에서는 답장을 드리지 못합니다. 답장이 필요하시면 ${FEEDBACK_MAIL}으로 메일을 보내 주세요.`;

const kindOf = id => FEEDBACK_KINDS.find(k => k.id === id) || FEEDBACK_KINDS[0];
const count = n => n.toLocaleString('ko-KR');
const kb = bytes => `${count(Math.max(1, Math.round(bytes / 1024)))}KB`;
export const feedbackNotice = code => NOTICES[CODES[code] || code] || NOTICES.NETWORK;
export const feedbackShotNotice = code => (code ? SHOT_NOTICES[code] || SHOT_NOTICES.SHOT_FAIL : '');
/* 본체가 돌려준 사진 한 장. 꼴이 맞지 않으면 null */
export function feedbackShot(v) {
  if (!v || typeof v !== 'object' || typeof v.data !== 'string' || !v.data) return null;
  const n = x => (Number.isFinite(x) && x > 0 ? Math.round(x) : 0);
  return n(v.width) && n(v.height) && n(v.bytes) ? { data: v.data, width: n(v.width), height: n(v.height), bytes: n(v.bytes) } : null;
}
/* 보낼 사진: 켠 지금 화면과 붙인 사진 */
const extrasOf = s => (Array.isArray(s.extras) ? s.extras : []);
const outShots = s => [...(s.screen && s.screenOn ? [s.screen] : []), ...extrasOf(s)];
/* 더 붙일 수 있는 장수. 찍어 둔 지금 화면은 끄더라도 한 칸을 쓴다 */
const roomOf = s => FEEDBACK_SHOTS - (s.screen ? 1 : 0) - extrasOf(s).length - (s.adding || 0);
export function feedbackWhen(at) {
  const d = new Date(at);
  if (!at || Number.isNaN(d.getTime())) return '';
  const h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0');
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${m}`;
}
/* 이 PC에 적어 둔 안 보낸 글. 꼴이 맞지 않으면 없는 것으로 친다 */
export function feedbackDraft(raw) {
  let v = null;
  try { v = JSON.parse(raw || 'null'); } catch { return null; }
  if (!v || typeof v !== 'object' || typeof v.text !== 'string' || !v.text.trim()) return null;
  // 사진과 함께 보내려던 글은 사진이 이 PC에 남지 않으므로 다시 열면 새 번호로 보낸다.
  // 그동안 보내던 번호들(sent)은 창을 닫은 뒤 늦게 온 답이 이 글을 알아보는 데만 쓴다(카본 화면 A1, Fable F1 · FA1 · FA3, 12-18)
  const id = sentList([v.requestId])[0] || null;
  const sent = sentList([...(Array.isArray(v.sent) ? v.sent : []), v.shots ? id : null]);
  return { kind: kindOf(v.kind).id, text: v.text.slice(0, FEEDBACK_MAX), requestId: v.shots ? null : id, ...(sent.length ? { sent } : {}) };
}
/* 보내던 번호 목록: 번호 꼴인 것만, 겹치지 않게, 나중 것 셋까지 */
const SENT_MAX = 3;
function sentList(xs) { return [...new Set(xs.filter(x => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)))].slice(-SENT_MAX); }

/* 장면. state는 아래 모델이 가진 값이다 */
export function feedbackScene(s) {
  const kind = kindOf(s.kind);
  if (s.phase === 'sent') return {
    phase: 'sent', meta: '피드백 · 문의', say: '잘 받았습니다.', then: 'SYNK 담당자가 읽습니다.',
    facts: [{ k: '받은 번호', v: s.receipt?.no || '' }, ...(feedbackWhen(s.receipt?.at) ? [{ k: '받은 때', v: feedbackWhen(s.receipt.at) }] : []), { k: '종류', v: kind.label },
      ...(s.receipt?.shots ? [{ k: '화면 사진', v: `${count(s.receipt.shots)}장` }] : [])],
    reply: `${REPLY} 메일에 받은 번호를 함께 적어 주시면 찾기 쉽습니다.`, main: { id: 'close', label: '닫기' }, alt: { id: 'again', label: '하나 더 보내기' },
  };
  const ready = s.snap?.ok === true, sending = s.phase === 'sending', typed = s.text.trim().length > 0;
  const out = outShots(s), room = roomOf(s), editing = s.phase === 'edit';
  return {
    phase: s.phase, meta: '피드백 · 문의', say: '솔리오에 하고 싶은 말을 적어 주세요.', then: '적은 글은 SYNK 담당자가 읽습니다.',
    kinds: FEEDBACK_KINDS.map(k => ({ id: k.id, label: k.label, on: k.id === kind.id })), hint: kind.hint, text: s.text, max: FEEDBACK_MAX,
    count: `${count(s.text.length)} / ${count(FEEDBACK_MAX)}자`, care: '비밀번호나 다른 사람의 연락처는 적지 말아 주세요.',
    // 화면 사진: 찍어 둔 지금 화면(켜고 끈다)과 붙인 사진(뺀다). data는 본체가 만든 JPG의 base64 그대로다(화면이 data: 주소로 그린다)
    shots: {
      title: '화면 사진',
      items: [...(s.screen ? [{ id: 'screen', data: s.screen.data, label: '지금 화면', on: s.screenOn, screen: true, size: kb(s.screen.bytes) }] : []),
        ...extrasOf(s).map((x, i) => ({ id: x.id, data: x.data, label: `붙인 사진 ${count(i + 1)}`, on: true, screen: false, size: kb(x.bytes) }))],
      taking: s.capture === 'taking', locked: !editing,
      add: room > 0 && editing ? { label: s.adding ? '사진을 붙이는 중' : '사진 붙이기', busy: s.adding > 0 } : null,
      hint: room > 0 ? '다른 사진은 붙여 넣거나 이 창에 끌어다 놓아도 됩니다.' : `사진은 지금 화면까지 ${count(FEEDBACK_SHOTS)}장을 보낼 수 있습니다.`,
      note: feedbackShotNotice(s.shotNote),
      care: out.length ? '사진에 다른 사람의 연락처나 비밀번호가 보이면 빼고 보내 주세요.' : '',
    },
    // 나가는 것: 누르기 전에 값 그대로 보인다(원클릭 기준 4)
    sends: {
      title: '보내는 것',
      rows: [{ k: '글', v: typed ? `위에 적은 그대로 ${count(s.text.trim().length)}자` : '위에 적은 그대로' }, { k: '종류', v: kind.label },
        { k: '앱 버전', v: ready ? s.snap.version : s.snap ? '확인하지 못함' : '확인하는 중' }, { k: '계정 번호', v: ready ? s.snap.account : s.snap ? '확인하지 못함' : '확인하는 중' },
        { k: '화면 사진', v: out.length ? `${count(out.length)}장, ${kb(out.reduce((n, x) => n + x.bytes, 0))}` : '없음' }],
      not: out.length ? '사진은 위에서 고른 것만 갑니다. 기록, 다른 파일, 이 PC의 정보는 보내지 않습니다.' : '화면 사진, 기록, 파일, 이 PC의 정보는 보내지 않습니다.',
    },
    notice: s.notice ? feedbackNotice(s.notice) : s.restored ? '지난번에 보내지 않은 글을 불러왔습니다.' : '',
    alert: !!s.notice && s.notice !== 'CHECKED', main: { id: 'send', label: sending ? '보내고 있습니다' : s.failed ? '다시 보내기' : '보내기', busy: sending }, alt: { id: 'close', label: '닫기' },
    // 남기지 못한다는 알림(lose)은 닫으면 글을 잃는다는 유일한 알림이라 늘 보이는 묶음에 선다(Fable FA2)
    reply: REPLY, kept: typed && ready ? '보내지 않고 닫으면 적은 글은 이 PC에 남습니다.' : '', lose: typed && !ready ? '아직 이 글을 이 PC에 남겨 두지 못합니다. 닫기 전에 복사해 두세요.' : '',
  };
}

/* api: 본체 다리 { snapshot(), send(input), capture(), shot({bytes}) }. storage: 이 PC 저장소. changed: 장면이 바뀌면 부른다.
   captureWait: 창을 열 때 화면 한 장을 기다리는 시간. 넘으면 사진 없이 연다(늦게 온 사진은 창이 함께 찍혔을 수 있어 버린다) */
export function createSolioFeedback({ api = null, storage = null, uuid = () => globalThis.crypto.randomUUID(), changed = () => {}, captureWait = 1200 } = {}) {
  const fresh = () => ({ phase: 'edit', kind: 'idea', text: '', requestId: null, notice: '', failed: false, restored: false, snap: null, receipt: null,
    screen: null, screenOn: false, screenSet: false, capture: 'idle', extras: [], adding: 0, shotNote: '', sent: [] });
  let s = fresh(), open = false, turn = 0, seq = 0;
  const read = key => { try { return storage?.getItem?.(key) ?? null; } catch { return null; } };
  const write = (key, value) => { try { if (value === null) storage?.removeItem?.(key); else storage?.setItem?.(key, value); } catch { /* 저장소가 막혀도 창은 그대로다 */ } };
  const account = () => (s.snap?.ok === true ? s.snap.account : null);
  /* 안 보낸 글을 이 PC에 적는다. 글이 비면 지운다. 사진은 적지 않고, 사진과 함께 보내려던 글이라는 표시만 둔다.
     이 글을 보내던 번호들(sent)도 함께 적는다. 글이나 종류를 고치면 지운다(Fable F1 · FA1 · FA3) */
  function keep() {
    const who = account();
    // 같은 글이 이미 받아졌으면(got) 다시 적지 않는다
    if (!who || s.phase === 'sent' || s.got) return;
    write(FEEDBACK_KEY + who, s.text.trim() ? JSON.stringify({ kind: s.kind, text: s.text, requestId: s.requestId, ...(outShots(s).length ? { shots: true } : {}), ...(s.sent?.length ? { sent: s.sent } : {}) }) : null);
  }
  /* 보낼 사진이 바뀌면 새 번호로 보낸다. 버리는 번호로 이미 보냈을 수 있으니(보내다 닫고 다시 연 창) 늦은 답이 알아보게 목록에 옮긴다(Fable FA1) */
  function retire() { if (s.requestId) s.sent = sentList([...(s.sent || []), s.requestId]); s.requestId = null; }
  function shotsChanged() { retire(); s.notice = ''; s.failed = false; keep(); changed(); }
  const usable = value => value && typeof value === 'object' && value.ok === true && typeof value.account === 'string' && value.account && typeof value.version === 'string' && value.version;
  async function loadSnap(my) {
    let value = null;
    try { value = typeof api?.snapshot === 'function' ? await api.snapshot() : { ok: false, code: 'LAUNCHER_ONLY' }; } catch { value = { ok: false, code: 'NETWORK' }; }
    if (my !== turn || !open) return;
    s.snap = usable(value) ? { ok: true, account: value.account, version: value.version } : { ok: false, code: String(value?.code || 'NETWORK') };
    const draft = s.snap.ok ? feedbackDraft(read(FEEDBACK_KEY + s.snap.account)) : null;
    // 계정을 읽는 사이 이미 적기 시작했으면 그 글이 먼저다(빈칸뿐이면 남은 글을 불러온다). 불러온 글이 「고장」이면 찍어 둔 화면도 함께 간다
    if (draft && !s.text.trim()) {
      s = { ...s, ...draft, restored: true };
      if (s.screen && !s.screenSet && s.screenOn !== (s.kind === 'bug')) { s.screenOn = s.kind === 'bug'; retire(); }
    } else keep();
    changed();
  }
  return {
    scene: () => feedbackScene(s),
    isOpen: () => open,
    /* 글과 사진을 고칠 수 있는 때(보내는 동안과 받은 뒤는 아니다) */
    editing: () => open && s.phase === 'edit',
    account,
    open() { turn += 1; s = fresh(); open = true; changed(); return loadSnap(turn); },
    close() { if (!open) return; if (s.phase !== 'sent') keep(); open = false; turn += 1; changed(); },
    setKind(id) {
      if (s.phase !== 'edit' || !FEEDBACK_KINDS.some(k => k.id === id) || id === s.kind) return;
      s.kind = id; s.requestId = null; s.sent = []; s.notice = ''; s.failed = false;
      // 지금 화면은 「고장」일 때 처음부터 함께 간다. 손님이 한 번 켜거나 껐으면 그대로 둔다
      if (s.screen && !s.screenSet) s.screenOn = id === 'bug';
      keep(); changed();
    },
    setText(value) {
      const text = String(value ?? '').slice(0, FEEDBACK_MAX);
      if (s.phase !== 'edit' || text === s.text) return;
      s.text = text; s.requestId = null; s.sent = []; s.notice = ''; s.failed = false; s.restored = false;
      keep(); changed();
    },
    /* 창을 열 때 한 번: 본체가 이 앱 화면을 찍는다. 화면은 그동안 창을 숨겨 둔다(solio-feedback-view.mjs) */
    async capture() {
      if (!open || s.phase !== 'edit' || s.capture !== 'idle' || typeof api?.capture !== 'function') return false;
      const my = turn;
      let timer = null, res = null;
      s.capture = 'taking'; changed();
      try {
        res = await Promise.race([Promise.resolve().then(() => api.capture()), new Promise(resolve => { timer = setTimeout(() => resolve(null), captureWait); })]);
      } catch { res = null; } finally { clearTimeout(timer); }
      if (my !== turn || !open) return false;
      const shot = res?.ok === true ? feedbackShot(res.shot) : null;
      s.capture = shot ? 'done' : 'none';
      if (!shot) { changed(); return false; }
      s.screen = shot;
      if (!s.screenSet) s.screenOn = s.kind === 'bug';
      if (s.screenOn && s.phase === 'edit') shotsChanged(); else changed();
      return true;
    },
    setScreen(on) {
      if (s.phase !== 'edit' || !s.screen || !!on === s.screenOn) return;
      s.screenOn = !!on; s.screenSet = true; s.shotNote = '';
      shotsChanged();
    },
    /* 더 붙일 수 있는 장수 */
    room: () => (s.phase === 'edit' ? Math.max(0, roomOf(s)) : 0),
    /* 사진 칸 알림(붙이지 못한 까닭). 빈 값이면 지운다 */
    noteShot(code) { const next = code ? String(code) : ''; if (!open || next === s.shotNote) return; s.shotNote = next; changed(); },
    /* 손님이 붙인 그림 한 장(PNG · JPG 바이트). 본체가 보낼 꼴로 다시 그린 것만 붙인다 */
    async addShot(bytes) {
      if (!open || s.phase !== 'edit') return false;
      if (roomOf(s) <= 0) { s.shotNote = 'SHOT_MAX'; changed(); return false; }
      const my = turn;
      s.adding += 1; changed();
      let res = null;
      try { res = typeof api?.shot === 'function' ? await api.shot({ bytes }) : { ok: false, code: 'SHOT_FAIL' }; } catch { res = { ok: false, code: 'SHOT_FAIL' }; }
      if (my !== turn || !open) return false;
      s.adding = Math.max(0, s.adding - 1);
      const shot = res?.ok === true ? feedbackShot(res.shot) : null;
      if (!shot || s.phase !== 'edit') { if (!shot) s.shotNote = ['SHOT_TYPE', 'SHOT_BIG'].includes(res?.code) ? res.code : 'SHOT_FAIL'; changed(); return false; }
      s.extras = [...s.extras, { id: `x${++seq}`, ...shot }];
      shotsChanged();
      return true;
    },
    dropShot(id) {
      if (s.phase !== 'edit' || !s.extras.some(x => x.id === id)) return;
      s.extras = s.extras.filter(x => x.id !== id); s.shotNote = '';
      shotsChanged();
    },
    /* 하나 더 보낼 때도 열 때 찍은 화면은 남긴다(같은 화면의 다른 말일 수 있다). 붙인 사진과 고른 값은 처음으로 */
    again() { if (s.phase !== 'sent') return; const { snap, screen, capture } = s; s = { ...fresh(), snap, screen, capture }; changed(); },
    async send() {
      if (!open || s.phase !== 'edit') return false;
      if (!s.text.trim()) { s.notice = 'EMPTY'; changed(); return false; }
      if (s.adding > 0 || s.capture === 'taking') { s.notice = 'SHOT_WAIT'; changed(); return false; }
      const my = turn;
      // 열 때 계정이나 판을 읽지 못했으면 누를 때 한 번 더 읽는다. 값을 보이지 못한 채 보내지 않는다
      if (!s.snap?.ok) {
        s.phase = 'sending'; changed();
        await loadSnap(my);
        if (my !== turn || !open) return false;
        s.phase = 'edit';
        if (!s.snap.ok) { s.notice = s.snap.code; s.failed = true; } else { s.notice = 'CHECKED'; s.failed = false; }
        changed();
        // 방금 읽은 값은 손님이 아직 보지 못했다. 다시 누르면 보낸다
        return false;
      }
      const who = s.snap.account;
      if (!s.requestId) s.requestId = uuid();
      keep();
      s.phase = 'sending'; s.notice = ''; s.restored = false; s.shotNote = '';
      // 사진은 있을 때만 싣는다(없으면 예전과 같은 네 칸이다)
      const pics = outShots(s).map(x => x.data);
      const asked = { requestId: s.requestId, kind: s.kind, text: s.text, account: who, ...(pics.length ? { shots: pics } : {}) };
      changed();
      let res = null;
      try { res = await api.send(asked); } catch { res = { ok: false, code: 'NETWORK' }; }
      const receipt = () => ({ no: String(res.no || ''), at: res.at || null, shots: pics.length });
      // 창을 닫았거나 계정이 바뀐 뒤에 온 답이다. 받은 글이면 이 PC에 남은 같은 글만 지우고, 다시 연 창에 그 글이 서 있으면 받았다고 알린다
      if (my !== turn || !open) {
        // 다시 연 창이 사진을 바꿨으면 보내던 번호는 남은 글과 창에 목록(sent)으로만 있다(같은 글을 다시 보내는 중이면 새 번호는 requestId에 있다).
        // 남은 글은 적힌 번호를 그대로 대 본다. 창에 선 글은 글과 종류까지 같아야 같은 글이다
        const left = (() => { try { return JSON.parse(read(FEEDBACK_KEY + who) || 'null'); } catch { return null; } })();
        const named = x => !!x && typeof x === 'object' && (x.requestId === asked.requestId || (Array.isArray(x.sent) && x.sent.includes(asked.requestId)));
        if (res?.ok === true && named(left)) write(FEEDBACK_KEY + who, null);
        const same = s.requestId === asked.requestId || ((s.sent || []).includes(asked.requestId) && s.text === asked.text && s.kind === asked.kind);
        if (res?.ok === true && open && account() === who && same) {
          // 받음으로 바꾸면 이 PC에 남은 글도 지운다(받은 뒤에는 닫아도 다시 적지 않는다).
          // 같은 글을 다시 보내는 중이면 그 답을 기다리되, 그 답이 못 보냈다고 와도 이 답으로 받았다고 알린다
          if (s.phase === 'edit') { write(FEEDBACK_KEY + who, null); s = { ...s, phase: 'sent', receipt: receipt() }; changed(); }
          else if (s.phase === 'sending') s.got = receipt();
        }
        return res?.ok === true;
      }
      if (res?.ok === true) {
        write(FEEDBACK_KEY + who, null);
        s = { ...s, phase: 'sent', receipt: receipt() };
        changed();
        return true;
      }
      // 같은 글을 앞 번호로 이미 받았으면 이 번호가 못 갔어도 받은 것이다
      if (s.got) { write(FEEDBACK_KEY + who, null); s = { ...s, phase: 'sent', receipt: s.got }; changed(); return true; }
      s.phase = 'edit'; s.notice = String(res?.code || 'NETWORK'); s.failed = true;
      if (s.notice === 'CONFLICT') { s.requestId = null; keep(); }
      changed();
      return false;
    },
  };
}
