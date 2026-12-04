/* 「자동 답장 비서」(무료 1 · 2, 12-04) 작업 화면의 상태와 동작. DOM이 없다.
   api: window.synkDesktop.office(featureSnapshot, featureAction). 동작 이름과 값은 preload의 officeAutoReplyArgs와 같다.
   한 번에 한 동작만 보낸다. 방을 열고 닫을 때마다 세대(gen)가, 보낸 동작마다 요청 번호(reqSeq)가 올라 늦게 온 답이 지금 화면을 덮지 못한다.
   쓰던 글(초안 고치기 · 붙여 넣기 · 설정)은 누름마다 함께 온 칸 값을 이 방이 들고 있어, 다른 줄이나 탭에 다녀와도 남는다.
   메일 앱 · 보냄 · 확인함은 고친 글을 먼저 저장하고, 다시 읽은 초안이 그 글일 때만 이어 간다. 약속 경고(safetyWarning)가 새로 붙으면 거기서 멈춰 확인을 받는다.
   메일 앱은 본체가 저장된 초안으로 연다(draft-mailto). 화면은 초안 번호만 보낸다 */
import { REPLY_FEATURE, REPLY_CHANNELS, REPLY_PLATFORMS, REPLY_LIMIT, REPLY_SECRET, looksSecret, replyCodeSay, replyCount, replyEveryOf, replyHeadline, replyItems, replyPages, replyPending, replyRefused, replyStage, replySummary, replyTones, replyTooLong } from './office-auto-reply-model.mjs';
import { safeCall } from './office-feature-kit.mjs';

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CHANNELS = REPLY_CHANNELS.map(([k]) => k);
const FORM = ['sender', 'subject', 'page', 'incoming'];
async function copyDefault(text) { try { await globalThis.navigator.clipboard.writeText(text); return true; } catch { return false; } }
/* 본체가 저장하는 꼴(줄바꿈 하나로, 앞뒤 빈칸 없이) */
const norm = v => String(v ?? '').replace(/\r\n?/g, '\n').trim();

/* 다시 쓸 때의 보낸 사람. 답장 받을 주소가 따로 있으면 그 주소로 답하게 한다 */
function retrySender(it) {
  if (!it.replyTo) return it.sender;
  const name = it.sender.replace(/\s*<[^<>]*>\s*$/, '').trim(), full = `${name} <${it.replyTo}>`;
  return name && !name.includes('@') && replyCount(full) <= REPLY_LIMIT.sender ? full : it.replyTo;
}

export function createAutoReplyRoom({ api = null, changed = () => {}, hidden = () => false, copy = copyDefault,
  setTimer = globalThis.setTimeout, clearTimer = globalThis.clearTimeout } = {}) {
  const fresh = () => ({ departmentId: null, snap: null, busy: null, live: '', tab: 'mail', cur: { mail: null, sns: null }, showHidden: { mail: false, sns: false }, hidFrom: new Map(), settings: false, set: {}, unsure: {}, compose: { mail: null, sns: null },
    form: { mail: {}, sns: {} }, edits: new Map(), page: {}, fieldSeq: 0, clearSeq: 0, clearNames: [], focusCurrent: false, misses: 0, stale: false });
  let st = fresh(), gen = 0, timer = null, loadSeq = 0, reqSeq = 0;
  const call = (name, ...a) => safeCall(api, name, ...a);
  const refused = res => !!res && res.ok === false && replyRefused(res.code);
  /* 로그인이나 권한이 거절됐다. 남의 문의와 쓰던 글을 곧바로 비우고, 세대를 올려 먼저 떠난 조회, 복사, 메일 앱 열기의 뒷일을 모두 버린다 */
  function refuse(code) { gen += 1; loadSeq += 1; reqSeq += 1; if (timer) clearTimer(timer); timer = null; st = { ...fresh(), departmentId: st.departmentId, snap: { ok: false, code }, fieldSeq: st.fieldSeq + 1 }; changed(); }

  async function load() {
    if (!st.departmentId) return;
    const my = gen, dept = st.departmentId, seq = ++loadSeq;
    const snap = await call('featureSnapshot', REPLY_FEATURE, dept);
    if (my !== gen || st.departmentId !== dept) return;
    const next = snap && typeof snap === 'object' ? snap : { ok: false };
    // 거절은 조회 차례와 상관없이 먼저 본다
    if (refused(next)) { refuse(next.code); return; }
    if (seq !== loadSeq) return;
    // 이미 읽은 판이 있으면 실패한 다시 읽기 두 번까지는 버린다(다른 조사관 방과 같다)
    if (next.ok === false && st.snap && st.snap.ok !== false && ++st.misses < 3) { changed(); return; }
    if (next.ok !== false) { st.misses = 0; st.stale = false; }
    st.snap = next;
    for (const c of Object.keys(st.unsure)) settle(c);
    changed();
  }
  /* 저장한 설정이 다시 읽은 판에 그대로 있으면, 더 고치지 않은 편집본을 걷는다 */
  function settle(ch) {
    const args = st.unsure[ch], s = st.set[ch], c = st.snap?.list?.[ch] || {};
    if (!args || !sameSetting(args, c)) return;
    delete st.unsure[ch];
    if (s && JSON.stringify(s) === args.draft) delete st.set[ch];
  }
  const sameSetting = (a, c) => c.on === a.on && c.intervalMinutes === a.intervalMinutes && c.tone === a.tone && (a.signature === undefined || norm(c.signature) === norm(a.signature)) && JSON.stringify(c.rules ?? []) === JSON.stringify(a.rules);
  /* 여러 동작을 한 잠금으로 묶는다(held). 그 안에서는 잠금을 풀지 않고 이어 보낸다 */
  const unlock = (name, my) => { if (my === gen && st.busy === name) { st.busy = null; changed(); } };
  async function act(action, args = {}, okText = '', held = null) {
    if (st.busy && st.busy !== held) { st.live = '앞의 일을 하는 중입니다.'; changed(); return null; }
    const my = gen, dept = st.departmentId, seq = ++reqSeq;
    st.busy = held ?? action; st.live = ''; changed();
    const res = await call('featureAction', REPLY_FEATURE, dept, action, args);
    if (my !== gen || st.departmentId !== dept || seq !== reqSeq) return null;
    if (refused(res)) { refuse(res.code); return res; }
    // 초안이 바뀌었다. 새 판을 읽지 못하면 화면의 초안은 옛것이다
    if (res?.ok === true && ['draft-edit', 'draft-status'].includes(action)) st.stale = true;
    // 새 판을 읽을 때까지 잠가 둔다. 그사이 새로 적은 글을 앞 동작의 뒷일이 지우지 않는다
    await load();
    if (my !== gen || st.departmentId !== dept || seq !== reqSeq) return null;
    st.busy = held;
    if (!res || res.ok === false) st.live = replyCodeSay(res?.code, action);
    else if (okText) st.live = typeof okText === 'function' ? okText(res) : okText;
    changed();
    return res || { ok: false };
  }
  const okNow = (res, my) => my === gen && !!res && res.ok === true;
  function schedule(running) {
    if (timer) { clearTimer(timer); timer = null; }
    if (!(running || st.stale) || !st.departmentId || hidden()) return;
    timer = setTimer(() => { timer = null; if (!hidden()) void load(); }, 1500);
  }
  const tell = text => { st.live = text; changed(); };
  const items = () => replyItems(st.snap, st.tab, st.showHidden[st.tab]);
  const pickOf = list => list.find(i => i.id === st.cur[st.tab]) || list[0] || null;
  const textOf = it => st.edits.get(it.id) ?? it.reply;
  const dirty = it => norm(textOf(it)) !== norm(it.reply);

  /* 누름에 함께 온 칸 값을 방이 든다 */
  function stash(f) {
    const ch = st.tab;
    for (const k of FORM) if (typeof f[`ar-${k}-${ch}`] === 'string') st.form[ch][k] = f[`ar-${k}-${ch}`];
    for (const [k, v] of Object.entries(f)) if (k.startsWith('ar-reply:') && typeof v === 'string') {
      const id = k.slice(9), d = items().find(i => i.id === id);
      if (d && v !== d.reply) st.edits.set(id, v); else st.edits.delete(id);
    }
    const s = st.set[ch];
    if (s) {
      if (typeof f[`ar-minutes-${ch}`] === 'string') s.minutes = f[`ar-minutes-${ch}`];
      if (typeof f['ar-signature'] === 'string') s.signature = f['ar-signature'];
      if (typeof f[`ar-rule-${ch}`] === 'string') s.rule = f[`ar-rule-${ch}`];
    }
    for (const k of ['platform', 'label', 'handle']) if (typeof f['ar-page-' + k] === 'string') st.page[k] = f['ar-page-' + k];
  }
  /* 고칠 설정의 사본. 저장 단추를 누를 때까지 보내지 않는다 */
  function setting(ch) {
    if (!st.set[ch]) {
      const c = st.snap?.list?.[ch] || {}, n = Number.isInteger(c.intervalMinutes) ? c.intervalMinutes : 60;
      st.set[ch] = { on: c.on === true, every: replyEveryOf(n), minutes: String(n), tone: replyTones(st.snap).some(t => t.id === c.tone) ? c.tone : 'polite_warm',
        signature: typeof c.signature === 'string' ? c.signature : '', rules: Array.isArray(c.rules) ? [...c.rules] : [], rule: '' };
    }
    return st.set[ch];
  }
  const clearFields = names => { st.clearSeq += 1; st.clearNames = names; };
  /* 옛 초안을 보고 있으면 최신 판을 먼저 읽는다. 화면의 글과 저장된 글이 같다고 확인한 초안을 주고, 다르거나 읽지 못하면 멈춘다(null) */
  async function verified(it, my) {
    if (!st.stale) return it;
    const shown = textOf(it);
    await load();
    if (my !== gen) return null;
    const now = st.stale ? null : replyItems(st.snap, it.channel, false).find(i => i.id === it.id) || null;
    if (!now) { tell('저장한 답장을 다시 확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'); return null; }
    if (norm(now.reply) === norm(shown)) {
      st.edits.delete(it.id);
      // 새 판에서 처음 보는 약속 경고는 손님이 본 뒤에 이어 간다
      if (now.warning && !it.warning) { tell('저장했습니다. 확인할 약속이 있으니 붉은 안내를 본 뒤 다시 눌러 주세요.'); return null; }
      return now;
    }
    // 화면에 보이던 글은 버리지 않고 고치던 글로 남긴다
    st.edits.set(it.id, shown);
    tell('저장된 답장과 화면의 글이 다릅니다. 글을 확인한 뒤 다시 눌러 주세요.');
    return null;
  }
  /* 고친 글이 있으면 먼저 저장한다. 저장된 초안의 화면 줄을 주고, 멈춰야 하면 null */
  async function saved(it, my, okText = '', held = null) {
    const text = textOf(it);
    if (looksSecret(text)) { tell(REPLY_SECRET); return null; }
    if (!text.trim()) { tell('답장 글을 적어 주세요.'); return null; }
    if (!dirty(it)) return it;
    if (replyCount(text) > REPLY_LIMIT.reply) { tell('답장은 2000자까지 쓸 수 있습니다.'); return null; }
    const res = await act('draft-edit', { draftId: it.id, replyText: text }, okText, held);
    if (!okNow(res, my)) return null;
    const now = replyItems(st.snap, it.channel, false).find(i => i.id === it.id) || null;
    // 다시 읽은 초안이 방금 저장한 글이 아니면 옛 답장이 나갈 수 있다. 쓰던 글을 남기고 멈춘다
    if (!now || norm(now.reply) !== norm(text)) { tell('저장한 답장을 다시 확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'); return null; }
    if (st.edits.get(it.id) === text) st.edits.delete(it.id);
    // 새로 저장한 글에 약속 경고가 있으면 다음 일(보냄 · 메일 앱)로 넘어가지 않는다
    if (now?.warning) { tell('저장했습니다. 확인할 약속이 있으니 붉은 안내를 본 뒤 다시 눌러 주세요.'); return null; }
    changed();
    return now;
  }
  async function create(input, my, done) {
    const long = replyTooLong([[input.sender, 'sender', '보낸 사람은'], [input.subject, 'subject', '제목은'], [input.incomingText, 'incoming', '받은 글은']]);
    if (long) { tell(long); return; }
    if ([input.sender, input.subject, input.incomingText].some(looksSecret)) { tell(replyCodeSay('SECRET_DETECTED')); return; }
    const res = await act('draft-create', input, r => (r.queued ? '답장 초안을 쓰고 있습니다. 다 쓰면 목록에 섭니다.' : '답장 초안을 썼습니다. 확인해 주세요.'));
    if (!okNow(res, my)) return;
    st.showHidden[input.channel] = false;
    if (UUID.test(res.draft?.id || '')) st.cur[input.channel] = res.draft.id;
    await done?.();
    if (my === gen) changed();
  }
  const close = () => { gen += 1; if (timer) clearTimer(timer); timer = null; st = fresh(); };

  return {
    get departmentId() { return st.departmentId; },
    open(departmentId) { close(); st.departmentId = departmentId; void load(); changed(); },
    close, reset: close, dispose: close,
    reload: () => load(),
    /* 화면이 보내는 동작. p.act는 'ar-'로 시작한다. 처리했으면 참 */
    async handle(p) {
      const a = String(p?.act || ''), arg = p?.arg == null ? '' : String(p.arg), f = p?.fields && typeof p.fields === 'object' ? p.fields : {};
      if (!st.departmentId) return false;
      const my = gen, ch = st.tab;
      stash(f);
      const it = items().find(i => i.id === arg) || null;
      switch (a) {
        case 'ar-tab': if (CHANNELS.includes(arg) && arg !== st.tab) { st.tab = arg; st.live = ''; changed(); } return true;
        case 'ar-pick': if (it) { st.cur[ch] = arg; st.live = ''; changed(); } return true;
        case 'ar-next': case 'ar-prev': {
          const list = items(), cur = pickOf(list), n = list[Math.max(0, Math.min(list.length - 1, list.indexOf(cur) + (a === 'ar-next' ? 1 : -1)))];
          if (n && n.id !== cur?.id) { st.cur[ch] = n.id; st.live = ''; st.focusCurrent = true; changed(); }
          return true;
        }
        case 'ar-hidden': st.showHidden[ch] = !st.showHidden[ch]; st.cur[ch] = null; st.live = ''; changed(); return true;
        case 'ar-compose': st.compose[ch] = arg === 'open'; st.live = ''; changed(); return true;
        case 'ar-settings': if (st.busy) return true; st.settings = !st.settings;
          // 저장했지만 다시 확인하지 못한 설정은 접었다 펴도 남긴다. 옛 설정이 되살아나 덮어쓰지 않게
          for (const c of CHANNELS) if (!st.unsure[c]) delete st.set[c];
          st.page = {}; st.fieldSeq += 1; st.live = ''; changed(); return true;
        case 'ar-check': await act('check-now', { channel: ch }, r => String(r.notice || '확인했습니다.')); return true;
        // 새 글 붙여 넣기
        case 'ar-create': {
          const v = st.form[ch], sender = String(v.sender || '').trim(), incoming = String(v.incoming || '').replace(/\r\n?/g, '\n').trim(), subject = ch === 'mail' ? String(v.subject || '').trim() : '';
          if (!sender) { tell(ch === 'mail' ? '보낸 사람을 적어 주세요.' : '댓글 작성자를 적어 주세요.'); return true; }
          if (!incoming) { tell('받은 글을 붙여 넣어 주세요.'); return true; }
          const input = { channel: ch, sender, incomingText: incoming, ...(subject ? { subject } : {}), ...(ch === 'sns' && UUID.test(v.page || '') ? { pageId: v.page } : {}) };
          // 보낸 때와 같은 칸만 비운다. 그사이 새로 적은 글이 있으면 펼친 채 둔다
          const was = { ...v };
          await create(input, my, () => {
            const done = FORM.filter(k => (st.form[ch][k] || '') === (was[k] || ''));
            for (const k of done) delete st.form[ch][k];
            if (done.length === FORM.length) st.compose[ch] = false;
            clearFields(done.map(k => `ar-${k}-${ch}`));
          });
          return true;
        }
        // 쓰지 못한 초안을 같은 글로 다시 쓰고 옛 줄은 뺀다
        case 'ar-retry':
          if (it?.status === 'failed') await create({ channel: ch, sender: retrySender(it), incomingText: it.incoming, ...(it.subject && ch === 'mail' ? { subject: it.subject } : {}), ...(UUID.test(it.pageId) ? { pageId: it.pageId } : {}) }, my,
            () => act('draft-remove', { draftId: it.id }, '답장 초안을 다시 씁니다.'));
          return true;
        // 초안
        case 'ar-save': if (it) { if (!dirty(it) && !looksSecret(textOf(it))) tell('바뀐 글이 없습니다.'); else await saved(it, my, '초안을 저장했습니다.'); } return true;
        case 'ar-copy': {
          if (!it) return true;
          if (st.busy) { tell('앞의 일을 하는 중입니다.'); return true; }
          const text = textOf(it);
          if (looksSecret(text)) { tell(REPLY_SECRET); return true; }
          if (!text.trim()) { tell('답장 글을 적어 주세요.'); return true; }
          st.busy = 'copy'; changed();
          const ok = await copy(text);
          unlock('copy', my);
          if (my === gen) tell(ok ? '답장을 복사했습니다. 붙여 넣어 보낸 뒤 보냄으로 표시해 주세요.' : '복사하지 못했습니다. 답장 글을 직접 골라 복사해 주세요.');
          return true;
        }
        case 'ar-mail': {
          if (!it?.mailto || st.busy) return true;
          // 저장, 복사, 메일 앱 열기를 한 잠금으로 묶는다. 사이에 같은 초안이 다시 저장되면 복사한 글과 메일 앱의 글이 어긋난다
          const lock = 'draft-mailto';
          st.busy = lock; changed();
          const fresh = await verified(it, my), now = fresh && await saved(fresh, my, '', lock);
          if (!now?.mailto || my !== gen) { unlock(lock, my); return true; }
          // 본체가 지금 로그인을 확인하고 메일 앱을 연다. 거절되면(세대가 오른다) 고객에게 보낼 글을 복사하지 않는다
          const res = await act('draft-mailto', { draftId: now.id }, '', lock);
          if (my !== gen || !res || refused(res)) { unlock(lock, my); return true; }
          // 메일 앱이 열리지 않거나 본문이 길어 빠져도 붙여 넣을 수 있게 복사해 둔다. 본체의 답을 받지 못했으면 로그인을 확인하지 못한 것이라 복사하지 않는다
          const ok = res.ok === true || !!res.code ? await copy(now.reply) : false;
          unlock(lock, my);
          if (my !== gen) return true;
          if (res.ok === true) {
            const first = res.body === false ? '답장이 길어 메일 앱에는 받는 사람과 제목만 넘겼습니다.' : '메일 앱에 답장을 넘겼습니다.';
            tell(`${first} ${ok ? '답장도 복사해 두었으니 메일 앱이 열리지 않거나 내용이 비어 있으면 붙여 넣어 주세요.' : '메일 앱이 열리지 않거나 내용이 비어 있으면 답장 글을 직접 골라 복사해 주세요.'}`);
          } else {
            const why = replyCodeSay(['NO_ADDRESS', 'NOT_FOUND', 'NOT_READY', 'BROKEN'].includes(res.code) ? res.code : 'OPEN_FAILED');
            tell(`${why} ${ok ? '답장은 복사해 두었으니 쓰시는 메일에 붙여 넣어 주세요.' : '답장 글을 직접 골라 복사해 주세요.'}`);
          }
          return true;
        }
        case 'ar-sent': case 'ar-ok': {
          if (!it || st.busy || !['pending', 'approved'].includes(it.status)) return true;
          const lock = 'draft-status';
          st.busy = lock; changed();
          const fresh = await verified(it, my), now = fresh && ['pending', 'approved'].includes(fresh.status) ? await saved(fresh, my, '', lock) : null;
          if (now && my === gen) await act('draft-status', { draftId: it.id, status: a === 'ar-sent' ? 'sent' : 'approved' }, a === 'ar-sent' ? '보냄으로 표시했습니다.' : '확인함으로 표시했습니다.', lock);
          unlock(lock, my);
          return true;
        }
        case 'ar-hide':
          if (it && it.status !== 'dismissed') {
            const res = await act('draft-status', { draftId: it.id, status: 'dismissed' }, '숨겼습니다. 목록 아래 숨긴 글 보기에서 다시 꺼낼 수 있습니다.');
            if (okNow(res, my)) { st.hidFrom.set(it.id, it.status); if (st.cur[ch] === it.id) st.cur[ch] = null; changed(); }
          }
          return true;
        // 다시 꺼내기: 본체가 숨기기 전 상태(prevStatus)를 주면 그 상태로 돌린다. 주지 않거나 본체가 그 길을 거절하면
        // 보낸 글은 보냄으로, 이 화면에서 확인함이던 글은 확인함으로, 답장이 없는 글은 쓰지 못함으로, 나머지는 같은 글을 다시 저장해(draft-edit) 확인 대기로 돌린다
        case 'ar-unhide':
          if (it?.status === 'dismissed') {
            const lock = 'draft-status', say = { sent: '보냄으로 표시한 글을 다시 꺼냈습니다.', approved: '확인한 글을 다시 꺼냈습니다.', pending: '확인을 기다리는 글로 다시 꺼냈습니다.', failed: '쓰지 못한 글을 다시 꺼냈습니다. 다시 쓰기를 누르면 답장 초안을 씁니다.' };
            if (st.busy) { tell('앞의 일을 하는 중입니다.'); return true; }
            st.busy = lock; changed();
            const back = it.wasSent ? 'sent' : !it.reply ? 'failed' : st.hidFrom.get(it.id) === 'approved' ? 'approved' : 'pending';
            const move = to => act('draft-status', { draftId: it.id, status: to }, say[to], lock);
            const edit = () => act('draft-edit', { draftId: it.id, replyText: it.reply }, say.pending, lock);
            let res = it.prevStatus ? await move(it.prevStatus) : null;
            // 답이 끊긴 것은 이미 옮겨졌을 수 있다. 그 길을 모르거나 받지 않는다고 답했을 때만 다른 길을 쓴다
            const denied = res && res.ok === false && ['VALUE', 'INVALID_TRANSITION', 'NOT_READY'].includes(res.code);
            if (my === gen && (!it.prevStatus || denied)) {
              if (back === 'pending') res = await edit();
              else if (back !== it.prevStatus) res = await move(back);
            }
            unlock(lock, my);
            if (okNow(res, my)) { st.hidFrom.delete(it.id); st.showHidden[ch] = false; st.cur[ch] = it.id; changed(); }
          }
          return true;
        case 'ar-remove':
          if (it?.status === 'dismissed') { const res = await act('draft-remove', { draftId: it.id }, '지웠습니다.'); if (okNow(res, my)) { st.edits.delete(it.id); changed(); } }
          return true;
        // 설정
        case 'ar-on': setting(ch).on = arg === 'on'; changed(); return true;
        case 'ar-every': if (['60', '30', '180', 'custom'].includes(arg)) { setting(ch).every = arg; changed(); } return true;
        case 'ar-tone': if (replyTones(st.snap).some(t => t.id === arg)) { setting(ch).tone = arg; changed(); } return true;
        case 'ar-rule-add': {
          const s = setting(ch), r = s.rule.trim();
          if (!r) { tell('지킬 점을 적어 주세요.'); return true; }
          if (s.rules.length >= REPLY_LIMIT.rules) { tell('지킬 점은 열 줄까지 넣을 수 있습니다.'); return true; }
          if (replyCount(r) > REPLY_LIMIT.rule) { tell('지킬 점 한 줄은 160자까지 쓸 수 있습니다.'); return true; }
          if (looksSecret(r)) { tell(replyCodeSay('SECRET_DETECTED')); return true; }
          if (!s.rules.includes(r)) s.rules.push(r);
          s.rule = ''; clearFields([`ar-rule-${ch}`]);
          tell('줄을 더했습니다. 저장을 누르면 적용됩니다.');
          return true;
        }
        case 'ar-rule-remove': { const s = setting(ch), i = Number(arg); if (Number.isInteger(i) && i >= 0 && i < s.rules.length) { s.rules.splice(i, 1); tell('줄을 뺐습니다. 저장을 누르면 적용됩니다.'); } return true; }
        case 'ar-set-save': {
          const s = setting(ch), n = s.every === 'custom' ? (/^\d{1,4}$/.test(s.minutes.trim()) ? Number(s.minutes) : 0) : Number(s.every);
          if (!(n >= REPLY_LIMIT.min && n <= REPLY_LIMIT.max)) { tell('확인 주기는 15분에서 1440분 사이로 적어 주세요.'); return true; }
          if (s.rule.trim()) { tell('적던 줄이 있습니다. 줄 더하기를 누르거나 지운 뒤 저장해 주세요.'); return true; }
          if ([s.signature, ...s.rules].some(looksSecret)) { tell(replyCodeSay('SECRET_DETECTED')); return true; }
          const sent = JSON.stringify(s);
          const long = replyTooLong([...(ch === 'mail' ? [[s.signature.trim(), 'signature', '끝맺음 서명은']] : []), ...s.rules.map(r => [r, 'rule', '지킬 점 한 줄은'])]);
          if (long) { tell(long); return true; }
          const args = { on: s.on, intervalMinutes: n, tone: s.tone, ...(ch === 'mail' ? { signature: s.signature.trim() } : {}), rules: [...s.rules] };
          const res = await act(ch === 'mail' ? 'mail-settings' : 'sns-settings', args, '설정을 저장했습니다. 다음 초안부터 따릅니다.');
          if (!okNow(res, my)) return true;
          // 답을 기다리는 동안 바꾼 값이 있거나 저장한 값을 다시 읽지 못했으면 고른 값을 지킨다
          const stored = sameSetting(args, st.snap?.list?.[ch] || {});
          if (!stored) st.unsure[ch] = { ...args, draft: sent }; else delete st.unsure[ch];
          if (st.set[ch] === s && JSON.stringify(s) !== sent) tell('설정을 저장했습니다. 그사이 바꾼 값은 남겨 두었으니 다시 저장해 주세요.');
          else if (!stored) tell('설정을 저장했지만 다시 확인하지 못했습니다. 적은 값은 남겨 두었습니다.');
          else if (st.set[ch] === s) delete st.set[ch];
          changed();
          return true;
        }
        case 'ar-page-add': {
          const platform = st.page.platform || 'instagram', label = String(st.page.label || '').trim(), handle = String(st.page.handle || '').trim();
          if (!label || !handle) { tell('페이지 이름과 계정을 모두 적어 주세요.'); return true; }
          if (!REPLY_PLATFORMS.some(([k]) => k === platform)) return true;
          const long = replyTooLong([[label, 'label', '페이지 이름은'], [handle, 'handle', '계정은']]);
          if (long) { tell(long); return true; }
          if (looksSecret(label) || looksSecret(handle)) { tell(replyCodeSay('SECRET_DETECTED')); return true; }
          const res = await act('sns-page-add', { platform, label, handle }, '페이지를 등록했습니다.');
          if (okNow(res, my)) {
            // 기다리는 동안 새로 적은 칸은 지우지 않는다
            const done = [['label', label], ['handle', handle]].filter(([k, v]) => String(st.page[k] || '').trim() === v).map(([k]) => k);
            for (const k of done) delete st.page[k];
            clearFields(done.map(k => 'ar-page-' + k)); changed();
          }
          return true;
        }
        case 'ar-page-toggle': { const pg = replyPages(st.snap).find(x => x.id === arg); if (pg) await act('sns-page-toggle', { pageId: arg, active: !pg.active }, pg.active ? '이 페이지를 껐습니다.' : '이 페이지를 켰습니다.'); return true; }
        case 'ar-page-remove': if (UUID.test(arg)) await act('sns-page-remove', { pageId: arg }, '페이지를 뺐습니다.'); return true;
        default: return false;
      }
    },
    /* 장면. task는 이 부서의 가장 새 답장 업무 */
    scene(task, { deptName = '' } = {}) {
      const s = st.snap, stage = replyStage(s), ch = st.tab;
      const base = { kind: REPLY_FEATURE, departmentId: st.departmentId, deptName, busy: st.busy, live: st.live, fieldSeq: st.fieldSeq, clear: { seq: st.clearSeq, names: st.clearNames }, stage, say: replyHeadline(s) };
      const focusCurrent = st.focusCurrent; st.focusCurrent = false;
      if (stage !== 'ready') { schedule(false); return base; }
      const list = items(), pick = pickOf(list), shown = replyItems(s, ch, false).length, pages = replyPages(s);
      const running = s.running === true || (!!task && ['queued', 'running'].includes(task.status));
      schedule(running);
      // 초안이 하나도 없으면 붙여 넣기가 펼쳐져 있다
      const showHidden = st.showHidden[ch], composeOpen = !showHidden && (st.compose[ch] ?? shown === 0);
      const out = { ...base, focusCurrent, tab: ch, running, settingsOpen: st.settings,
        tabs: REPLY_CHANNELS.map(([id, label]) => ({ id, label, count: replyPending(s, id) })), summary: replySummary(s, ch),
        showHidden, hiddenCount: replyItems(s, ch, true).length,
        compose: { open: composeOpen, ...Object.fromEntries(FORM.map(k => [k, st.form[ch][k] || ''])), pages: pages.filter(x => x.active).map(x => ({ id: x.id, label: `${x.platform} ${x.label}`.trim() })) },
        items: list.map(i => ({ id: i.id, sender: i.sender, where: i.where, line: i.subject || i.incoming.replace(/\s+/g, ' ').slice(0, 80), badge: i.badge, current: !!pick && pick.id === i.id })) };
      if (pick && !st.settings) out.detail = { ...pick, text: textOf(pick), editable: ['pending', 'approved'].includes(pick.status) };
      if (st.settings) {
        const v = setting(ch), tones = replyTones(s);
        out.settings = { ...v, rules: [...v.rules], tones: tones.map(t => ({ id: t.id, name: t.name })), toneDesc: tones.find(t => t.id === v.tone)?.description || '',
          pages: ch === 'sns' ? pages : [], page: { platform: 'instagram', label: '', handle: '', ...st.page } };
      }
      return out;
    },
    busy: () => st.busy,
  };
}
