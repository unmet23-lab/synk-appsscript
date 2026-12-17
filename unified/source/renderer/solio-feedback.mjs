// 솔리오 「피드백 · 문의」(docs/디자인/솔리오_피드백문의_20261202/README.md). DOM이 없다. 화면은 solio-feedback-view.mjs가 그린다.
// · 나가는 것은 손님이 적은 글, 종류, 앱 버전, 계정 번호뿐이고 보내기 전에 값 그대로 보인다. 앱 버전과 계정 번호는 본체(solio-feedback.cjs)가 붙인다.
// · 보내지 못하면 글이 그대로 남는다. 같은 글은 같은 번호로 다시 보내므로 서버에 한 번만 저장된다. 글이나 종류를 고치면 새 번호다.
// · 안 보낸 글은 이 PC에 계정마다 적어 두고, 보내고 나면 지운다.
// · 앱 안 답장 길은 아직 없다. 답장이 필요하면 계정 화면과 같은 메일 주소를 알린다. 없는 답장과 시간을 약속하지 않는다.
// 시험: desktop/tests/solio-feedback.test.mjs
export const FEEDBACK_KEY = 'synk.solio.feedback.';
export const FEEDBACK_MAX = 2000;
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
});
const CODES = Object.freeze({ SIGN_IN_REQUIRED: 'LOGIN', LAUNCHER_ONLY: 'CLOSED' });
const REPLY = `앱 안에서는 답장을 드리지 못합니다. 답장이 필요하시면 ${FEEDBACK_MAIL}으로 메일을 보내 주세요.`;

const kindOf = id => FEEDBACK_KINDS.find(k => k.id === id) || FEEDBACK_KINDS[0];
const count = n => n.toLocaleString('ko-KR');
export const feedbackNotice = code => NOTICES[CODES[code] || code] || NOTICES.NETWORK;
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
  return { kind: kindOf(v.kind).id, text: v.text.slice(0, FEEDBACK_MAX), requestId: typeof v.requestId === 'string' && /^[0-9a-f-]{36}$/i.test(v.requestId) ? v.requestId : null };
}

/* 장면. state는 아래 모델이 가진 값이다 */
export function feedbackScene(s) {
  const kind = kindOf(s.kind);
  if (s.phase === 'sent') return {
    phase: 'sent', meta: '피드백 · 문의', say: '잘 받았습니다.', then: 'SYNK 담당자가 읽습니다.',
    facts: [{ k: '받은 번호', v: s.receipt?.no || '' }, ...(feedbackWhen(s.receipt?.at) ? [{ k: '받은 때', v: feedbackWhen(s.receipt.at) }] : []), { k: '종류', v: kind.label }],
    reply: `${REPLY} 메일에 받은 번호를 함께 적어 주시면 찾기 쉽습니다.`, main: { id: 'close', label: '닫기' }, alt: { id: 'again', label: '하나 더 보내기' },
  };
  const ready = s.snap?.ok === true, sending = s.phase === 'sending', typed = s.text.trim().length > 0;
  return {
    phase: s.phase, meta: '피드백 · 문의', say: '솔리오에 하고 싶은 말을 적어 주세요.', then: '적은 글은 SYNK 담당자가 읽습니다.',
    kinds: FEEDBACK_KINDS.map(k => ({ id: k.id, label: k.label, on: k.id === kind.id })), hint: kind.hint, text: s.text, max: FEEDBACK_MAX,
    count: `${count(s.text.length)} / ${count(FEEDBACK_MAX)}자`, care: '비밀번호나 다른 사람의 연락처는 적지 말아 주세요.',
    // 나가는 것: 누르기 전에 값 그대로 보인다(원클릭 기준 4)
    sends: {
      title: '보내는 것',
      rows: [{ k: '글', v: typed ? `위에 적은 그대로 ${count(s.text.trim().length)}자` : '위에 적은 그대로' }, { k: '종류', v: kind.label },
        { k: '앱 버전', v: ready ? s.snap.version : s.snap ? '확인하지 못함' : '확인하는 중' }, { k: '계정 번호', v: ready ? s.snap.account : s.snap ? '확인하지 못함' : '확인하는 중' }],
      not: '화면 사진, 기록, 파일, 이 PC의 정보는 보내지 않습니다.',
    },
    notice: s.notice ? feedbackNotice(s.notice) : s.restored ? '지난번에 보내지 않은 글을 불러왔습니다.' : '',
    alert: !!s.notice && s.notice !== 'CHECKED', main: { id: 'send', label: sending ? '보내고 있습니다' : s.failed ? '다시 보내기' : '보내기', busy: sending }, alt: { id: 'close', label: '닫기' },
    reply: REPLY, kept: !typed ? '' : ready ? '보내지 않고 닫으면 적은 글은 이 PC에 남습니다.' : '아직 이 글을 이 PC에 남겨 두지 못합니다. 닫기 전에 복사해 두세요.',
  };
}

/* api: 본체 다리 { snapshot(), send(input) }. storage: 이 PC 저장소. changed: 장면이 바뀌면 부른다 */
export function createSolioFeedback({ api = null, storage = null, uuid = () => globalThis.crypto.randomUUID(), changed = () => {} } = {}) {
  const fresh = () => ({ phase: 'edit', kind: 'idea', text: '', requestId: null, notice: '', failed: false, restored: false, snap: null, receipt: null });
  let s = fresh(), open = false, turn = 0;
  const read = key => { try { return storage?.getItem?.(key) ?? null; } catch { return null; } };
  const write = (key, value) => { try { if (value === null) storage?.removeItem?.(key); else storage?.setItem?.(key, value); } catch { /* 저장소가 막혀도 창은 그대로다 */ } };
  const account = () => (s.snap?.ok === true ? s.snap.account : null);
  /* 안 보낸 글을 이 PC에 적는다. 글이 비면 지운다 */
  function keep() {
    const who = account();
    if (!who || s.phase === 'sent') return;
    write(FEEDBACK_KEY + who, s.text.trim() ? JSON.stringify({ kind: s.kind, text: s.text, requestId: s.requestId }) : null);
  }
  const usable = value => value && typeof value === 'object' && value.ok === true && typeof value.account === 'string' && value.account && typeof value.version === 'string' && value.version;
  async function loadSnap(my) {
    let value = null;
    try { value = typeof api?.snapshot === 'function' ? await api.snapshot() : { ok: false, code: 'LAUNCHER_ONLY' }; } catch { value = { ok: false, code: 'NETWORK' }; }
    if (my !== turn || !open) return;
    s.snap = usable(value) ? { ok: true, account: value.account, version: value.version } : { ok: false, code: String(value?.code || 'NETWORK') };
    const draft = s.snap.ok ? feedbackDraft(read(FEEDBACK_KEY + s.snap.account)) : null;
    // 계정을 읽는 사이 이미 적기 시작했으면 그 글이 먼저다(빈칸뿐이면 남은 글을 불러온다)
    if (draft && !s.text.trim()) { s = { ...s, ...draft, restored: true }; } else keep();
    changed();
  }
  return {
    scene: () => feedbackScene(s),
    isOpen: () => open,
    account,
    open() { turn += 1; s = fresh(); open = true; changed(); return loadSnap(turn); },
    close() { if (!open) return; if (s.phase !== 'sent') keep(); open = false; turn += 1; changed(); },
    setKind(id) { if (s.phase !== 'edit' || !FEEDBACK_KINDS.some(k => k.id === id) || id === s.kind) return; s.kind = id; s.requestId = null; s.notice = ''; s.failed = false; keep(); changed(); },
    setText(value) {
      const text = String(value ?? '').slice(0, FEEDBACK_MAX);
      if (s.phase !== 'edit' || text === s.text) return;
      s.text = text; s.requestId = null; s.notice = ''; s.failed = false; s.restored = false;
      keep(); changed();
    },
    again() { if (s.phase !== 'sent') return; const snap = s.snap; s = { ...fresh(), snap }; changed(); },
    async send() {
      if (!open || s.phase !== 'edit') return false;
      if (!s.text.trim()) { s.notice = 'EMPTY'; changed(); return false; }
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
      s.phase = 'sending'; s.notice = ''; s.restored = false;
      const asked = { requestId: s.requestId, kind: s.kind, text: s.text, account: who };
      changed();
      let res = null;
      try { res = await api.send(asked); } catch { res = { ok: false, code: 'NETWORK' }; }
      // 창을 닫았거나 계정이 바뀐 뒤에 온 답이다. 받은 글이면 이 PC에 남은 같은 글만 지우고, 다시 연 창에 그 글이 서 있으면 받았다고 알린다
      if (my !== turn || !open) {
        const left = feedbackDraft(read(FEEDBACK_KEY + who));
        if (res?.ok === true && left && left.requestId === asked.requestId) write(FEEDBACK_KEY + who, null);
        if (res?.ok === true && open && account() === who && s.phase === 'edit' && s.requestId === asked.requestId) { s = { ...s, phase: 'sent', receipt: { no: String(res.no || ''), at: res.at || null } }; changed(); }
        return res?.ok === true;
      }
      if (res?.ok === true) {
        write(FEEDBACK_KEY + who, null);
        s = { ...s, phase: 'sent', receipt: { no: String(res.no || ''), at: res.at || null } };
        changed();
        return true;
      }
      s.phase = 'edit'; s.notice = String(res?.code || 'NETWORK'); s.failed = true;
      if (s.notice === 'CONFLICT') { s.requestId = null; keep(); }
      changed();
      return false;
    },
  };
}
