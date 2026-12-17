/* 솔리오 유료 3(12-04) 「직원 특징과 규칙」 화면의 상태와 동작. DOM이 없다.
   api: window.synkDesktop.officeRules(snapshot, saveDepartmentRules, saveMarkdown). 부서 번호, 역할 · 금지 사항 글, MD 이름과 내용 · 본 파일 확인 번호만 보낸다.
   방을 열고 닫거나 계정이 바뀔 때마다 세대(gen)가, 보낸 요청마다 요청 번호(reqSeq)가 올라 늦게 온 답이 다른 부서나 다른 계정의 화면을 덮지 못한다.
   쓰던 글(역할 · 금지 사항 · MD)은 손님이 저장하거나 「최신 내용 다시 불러오기」를 누르기 전까지 지킨다. MD는 처음 읽은 파일 확인 번호로 저장해 그사이 바뀐 파일을 덮지 않는다 */
import { RULES_KIND, RULES_MD_FILES, RULES_ROLE_MAX, RULES_BAN_MAX, rulesLayers, rulesHeadline, roleDirty, bansDirty, rulesCodeSay, addBan, mdFileOf, mdState, mdBlock, mdBytes, mdOver, roleOver, banOver, mergeBans, normText, eolOf, withEol, looksSecret, sizeWord } from './office-employee-rules-model.mjs';
import { safeCall } from './office-feature-kit.mjs';
import { composePreview, communitySay, fenceFor, charLength, COMMUNITY_BODY_MAX, PENDING_MESSAGE } from './solio-community-room.mjs';

/* 판을 다시 읽지 못했을 때, 앞 판을 계속 보이지 않고 곧바로 거두는 답 */
const REFUSED = ['NOT_FOUND'];
/* 로그인이나 권한이 거절된 답. 앞 회원의 지침을 화면에 남기지 않는다 */
const AUTH = ['AUTH_CHANGED', 'NOT_ALLOWED', 'SIGN_IN_REQUIRED', 'FORBIDDEN'];

/* 「커뮤니티에 공유」로 올릴 글(설계 커뮤니티_사람멘토_설계.md 1.1 · 1.2). 규칙 원문은 ``` 덩이에 넣어 읽는 분이 한 번에 복사하게 한다.
   원문 안에 백틱 줄이 있으면 그보다 하나 긴 펜스로 감싸 원문이 중간에 닫히지 않게 한다(fenceFor, 읽는 쪽 splitBody가 같은 길이에서 닫는다) */
export function rulesShareDraft({ source = 'role', deptName = '', role = '', bans = [], fileName = '', text = '' } = {}) {
  const dept = String(deptName || '').trim() || '이 부서';
  if (source === 'md') {
    const body = String(text || '').trim();
    return { source, fileName, title: `${dept} ${fileName} 지침 파일`, body: body ? `쓰는 부서: ${dept}\n\n${fenceFor(body)}\n${body}\n${fenceFor(body)}\n\n쓰는 법: 부서 폴더의 ${fileName}에 붙여 넣어 쓰세요.` : '', empty: !body };
  }
  const r = String(role || '').trim(), list = (Array.isArray(bans) ? bans : []).map(b => String(b || '').trim()).filter(Boolean);
  // 역할 본문 안에 「# 금지 사항」 소제목이나 구분 표식 글자가 들어 있으면 금지 사항 유무와 무관하게 맨 뒤에 경계 표식을 둔다(GA3 · Fable 설계 검토)
  const needMark = Boolean(r && (/^#{1,2}[ \t]*(?:부서[ \t]*역할|금지[ \t]*사항)/m.test(r) || /<!--\s*synk-rule:bans\s*-->/.test(r)));
  const bansPart = list.length ? `${needMark ? '<!-- synk-rule:bans -->\n' : ''}# 금지 사항\n` + list.map(b => '- ' + b).join('\n') : (needMark ? '<!-- synk-rule:bans -->' : '');
  const rule = [r ? '# 부서 역할\n' + r : '', bansPart].filter(Boolean).join('\n\n');
  return { source, fileName: '', title: `${dept} 부서 규칙`, body: rule ? `쓰는 부서: ${dept}\n\n${fenceFor(rule)}\n${rule}\n${fenceFor(rule)}\n\n쓰는 법: 솔리오 직원 특징과 규칙 화면의 역할과 금지 사항 칸에 붙여 넣어 쓰세요.` : '', empty: !rule };
}

/* 공유할 글이 본문 한도를 넘을 때의 안내(미리 보기와 올리기 거절이 같은 글을 쓴다) */
export const shareTooLongSay = length => `올라갈 글이 ${Number(length).toLocaleString('ko-KR')}자로, 한 글에 올릴 수 있는 ${COMMUNITY_BODY_MAX.toLocaleString('ko-KR')}자를 넘습니다. 지침을 나눠 공유해 주세요.`;

export function createEmployeeRulesRoom({ api = null, community = null, openCommunity = () => false, changed = () => {}, departmentName = () => '' } = {}) {
  // errors: 칸마다의 오류('rules' 또는 파일 이름). banSrc: 쓰던 금지 사항 줄마다 출발한 글 { src }(새 줄이면 null)
  // draft: { role, bans } 쓰던 글. base: 그 글이 출발한 기준값. rulesRev: 손님이 고칠 때마다 오른다
  // md: 파일마다 { text, orig, eol, base(파일 확인 번호), token(폴더 확인 번호), rev, needBase }. 처음 읽은 때 기준을 고정하고, 손댄 파일의 기준은 다시 읽어도 바꾸지 않는다
  const fresh = () => ({ departmentId: null, snap: null, busy: null, live: '', tab: 'role', file: RULES_MD_FILES[0], draft: null, base: null, rulesBaseSha: null, needRulesSha: false, roleConflictRemote: null, banSrc: [], rulesRev: 0, roleRev: 0, newBan: '', md: new Map(), errors: new Map(), fieldSeq: 0, outside: false, share: null });
  let st = fresh(), gen = 0, loadSeq = 0, reqSeq = 0;
  const call = (name, ...a) => safeCall(api, name, ...a);

  const rulesOf = d => ({ role: normText(d?.role || ''), bans: Array.isArray(d?.prohibitions) ? [...d.prohibitions] : [] });
  const isDirty = e => e.text !== e.orig;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const setBans = list => { st.draft.bans = [...list]; st.banSrc = list.map(src => ({ src })); };
  /* 거절됐다. 앞 회원의 판과 쓰던 글을 모두 비우고, 먼저 떠난 조회의 늦은 답도 버린다 */
  function wipe(code) {
    loadSeq += 1;
    st.snap = { ok: false, code }; st.draft = null; st.base = null; st.rulesBaseSha = null; st.needRulesSha = false; st.roleConflictRemote = null; st.banSrc = []; st.newBan = ''; st.live = ''; st.outside = false;
    st.md.clear(); st.errors.clear();
    changed();
  }
  const RULES_CONFLICT_TEXT = '다른 곳에서 부서 규칙이 바뀌었습니다. 최신 내용을 다시 불러와 확인한 뒤 저장해 주세요.';
  const validSha = v => (typeof v === 'string' && /^[a-f0-9]{64}$/.test(v) ? v : null);
  /* 좋은 판을 받았다. 손대지 않은 칸은 새 값과 새 기준으로, 손댄 칸은 쓰던 글을 그대로 둔다.
     역할 충돌 상태(roleConflictRemote)는 화면 오류 칸(st.errors)과 분리해 관리하고, 밖의 역할이 원래 기준으로 돌아오면 충돌을 자동으로 푼다(CA2) */
  function adopt(snap, { keepDraft = true } = {}) {
    const next = rulesOf(snap.department), nextSha = validSha(snap.rulesSha256);
    const shown = () => JSON.stringify([st.draft, [...st.md].map(([n, e]) => [n, e.text])]), before = shown();
    let keepBaseRole = false;
    if (!st.draft || !st.base || !keepDraft) {
      st.draft = { role: next.role, bans: [] }; setBans(next.bans);
      st.base = next;
      st.rulesBaseSha = nextSha; st.needRulesSha = false; st.roleConflictRemote = null;
      st.errors.delete(RULES);
    } else {
      const rDirty = roleDirty(st.base.role, st.draft.role);
      const bDirty = bansDirty(st.base.bans, st.draft.bans);
      if (!rDirty) {
        st.draft.role = next.role;
        st.roleConflictRemote = null;
        if (st.errors.get(RULES)?.conflict) st.errors.delete(RULES);
      } else if (next.role === st.base.role || st.draft.role === next.role) {
        st.roleConflictRemote = null;
        if (st.errors.get(RULES)?.conflict) st.errors.delete(RULES);
      } else {
        keepBaseRole = true;
        st.roleConflictRemote = next.role;
        st.errors.set(RULES, { code: 'CONFLICT', text: RULES_CONFLICT_TEXT, conflict: true });
      }
      if (!same(st.base.bans, next.bans)) {
        if (!bDirty && same(st.base.bans, st.draft.bans)) setBans(next.bans);
        else {
          const rows = mergeBans(st.draft.bans.map((text, i) => ({ text, src: st.banSrc[i]?.src ?? null })), st.base.bans, next.bans);
          st.draft.bans = rows.map(r => r.text); st.banSrc = rows.map(r => ({ src: r.src })); st.rulesRev += 1;
          if (bDirty) st.live = '다른 곳에서 바뀐 금지 사항을 함께 반영했습니다. 확인한 뒤 저장해 주세요.';
        }
      }
      const nextBase = keepBaseRole ? { role: st.base.role, bans: next.bans } : next;
      // 역할 충돌이 없고(keepBaseRole=false) 밖의 금지 사항까지 병합을 마쳤으면 새 판의 지문을 기준으로 삼는다.
      // 아직 밖의 변경이 오기 전에는 이전 rulesBaseSha를 그대로 들고 있어 저장 시 본체가 CONFLICT로 막는다(GA2)
      if (!keepBaseRole && nextSha) {
        if (!st.needRulesSha || (next.role === st.base.role && same(next.bans, st.base.bans))) {
          st.rulesBaseSha = nextSha; st.needRulesSha = false;
        }
      }
      st.base = nextBase;
    }
    for (const name of RULES_MD_FILES) adoptFile(snap, name);
    if (shown() !== before) st.fieldSeq += 1;
  }
  function adoptFile(snap, name, { force = false } = {}) {
    const f = mdFileOf(snap, name), was = st.md.get(name), raw = f.readable ? String(f.content ?? '') : '', orig = normText(raw);
    if (was && !force && isDirty(was)) {
      // 방금 저장한 글 위에 더 쓴 경우: 파일이 내가 저장한 글 그대로일 때만 새 확인 번호를 기준으로 삼는다
      if (was.needBase && f.readable && orig === was.orig) { was.base = f.sha256; was.needBase = false; }
      return;
    }
    st.md.set(name, { text: orig, orig, eol: eolOf(raw), base: f.readable ? f.sha256 : null, token: snap.folderToken || null, rev: was ? was.rev : 0, needBase: false });
  }
  async function load({ keepDraft = true } = {}) {
    if (!st.departmentId) return null;
    const my = gen, dept = st.departmentId, seq = ++loadSeq;
    const res = await call('snapshot', dept);
    if (my !== gen || st.departmentId !== dept || seq !== loadSeq) return null;
    const next = res && typeof res === 'object' ? res : { ok: false };
    if (next.ok === false && AUTH.includes(next.code)) { wipe(next.code); return next; }
    // 저장하는 동안 온 판은 저장 전의 것일 수 있다. 쓰지 않고, 저장이 끝난 뒤 다시 읽는다
    if (st.busy) { st.outside = true; return null; }
    if (next.ok !== false) { st.snap = next; adopt(next, { keepDraft }); }
    // 잠깐의 실패로 쓰던 화면을 닫지 않는다. 부서가 없어졌으면 앞 판을 거둔다
    else if (!st.snap || st.snap.ok === false || REFUSED.includes(next.code)) st.snap = next;
    changed();
    return next;
  }
  /* 화면 칸에서 쓰던 글을 받아 둔다. 쓰는 동안(er-input)과 단추를 누를 때 함께 온다 */
  function takeFields(f, file = st.file) {
    if (!st.draft) return;
    let touched = false;
    if (typeof f['er-role'] === 'string') { const role = normText(f['er-role']); if (role !== st.draft.role) { st.draft.role = role; st.roleRev += 1; touched = true; } }
    const bans = Object.keys(f).filter(k => /^er-ban-\d+$/.test(k)).sort((a, b) => Number(a.slice(7)) - Number(b.slice(7))).map(k => String(f[k]));
    if (bans.length && !same(bans, st.draft.bans)) { st.draft.bans = bans; st.banSrc = bans.map((_, i) => st.banSrc[i] || { src: null }); touched = true; }
    if (touched) st.rulesRev += 1;
    if (typeof f['er-ban-new'] === 'string') st.newBan = f['er-ban-new'];
    if (typeof f['er-md'] === 'string' && file === st.file) mdTake(file, f['er-md']);
    if (st.share && !st.share.done && typeof f['er-share-title'] === 'string') st.share.title = f['er-share-title'].slice(0, 120);
  }
  const shareName = () => st.snap?.department?.name || departmentName(st.departmentId) || '';
  const shareMeta = sh => ({
    feature: '부서 규칙',
    ...(sh.dept ? { department: sh.dept.slice(0, 40) } : {}),
    ruleSource: sh.source === 'md' ? 'md' : 'role',
    ...(sh.source === 'md' && RULES_MD_FILES.includes(sh.fileName) ? { fileName: sh.fileName } : {}),
  });
  /* 올리기 전에 보일 글: 제목 · 본문 · 태그를 커뮤니티 공용 검사기로 보고, 가린 뒤의 글을 그대로 보인다 */
  const sharePreview = sh => composePreview({ title: sh.title.trim(), body: sh.body, meta: shareMeta(sh) });
  /* 안내문과 펜스까지 붙인 최종 글(가린 뒤)의 글자 수. 서버 본문 한도를 넘으면 올리기를 잠근다 */
  const shareLength = pv => charLength(String(pv.masked.body || '').trim());
  function mdTake(name, text) {
    const e = st.md.get(name), t = normText(text);
    if (!e || mdBlock(st.snap, mdFileOf(st.snap, name)) || e.text === t) return;
    e.text = t; e.rev += 1;
  }
  const RULES = 'rules';
  const errorKey = () => (st.tab === 'md' ? st.file : RULES);
  const setError = (key, code, conflict = false) => st.errors.set(key, { code, text: rulesCodeSay(code), conflict, ...(key === RULES ? {} : { file: key }) });
  const refuse = (key, code) => { setError(key, code); changed(); return true; };
  /* 다른 칸으로 옮긴다. 충돌은 풀 때까지 그 파일에 남고, 나머지 오류 글은 옮길 때 지운다 */
  const leave = () => { if (!st.errors.get(errorKey())?.conflict) st.errors.delete(errorKey()); st.live = ''; };
  async function request(name, input, okText, key) {
    if (st.busy) { st.live = '앞의 일을 하는 중입니다.'; changed(); return null; }
    const my = gen, dept = st.departmentId, seq = ++reqSeq;
    st.busy = name; st.live = ''; st.errors.delete(key); changed();
    const res = await call(name, input);
    if (my !== gen || st.departmentId !== dept || seq !== reqSeq) return null;
    st.busy = null;
    const outside = st.outside;
    st.outside = false;
    if (!res || res.ok === false) {
      const code = res?.code || 'STORAGE';
      if (AUTH.includes(code)) { wipe(code); return res; }
      if (code === 'CONFLICT' && key === RULES) {
        st.roleConflictRemote = st.roleConflictRemote ?? '';
        st.errors.set(RULES, { code: 'CONFLICT', text: RULES_CONFLICT_TEXT, conflict: true });
      } else setError(key, code, code === 'CONFLICT' && key !== RULES);
      changed();
      if (outside) void load();
      return res || { ok: false };
    }
    st.live = okText;
    return res;
  }
  const close = () => { gen += 1; st = fresh(); };
  function shareScene() {
    const sh = st.share;
    if (!sh) return null;
    const pv = sharePreview(sh), length = shareLength(pv);
    return { seq: sh.seq, source: sh.source, sourceName: sh.source === 'md' ? sh.fileName : '역할과 금지 사항', title: sh.title, body: sh.body, dept: sh.dept, busy: !!sh.busy, error: sh.error || '',
      done: sh.done ? { postId: sh.done.postId, masked: sh.done.masked, pending: !!sh.done.pending } : null, preview: pv, meta: shareMeta(sh),
      length, max: COMMUNITY_BODY_MAX, tooLong: length > COMMUNITY_BODY_MAX };
  }

  return {
    get departmentId() { return st.departmentId; },
    currentPlace: () => ({ departmentId: st.departmentId, tab: st.tab, file: st.file }),
    hasUnsavedDraft: () => Boolean(st.departmentId && st.snap?.ok !== false && st.draft && st.base && (roleDirty(st.base.role, st.draft.role) || bansDirty(st.base.bans, st.draft.bans) || Boolean(String(st.newBan || '').trim()) || [...st.md.values()].some(isDirty))),
    /* opts: { tab: 'role' | 'md', file: 'CLAUDE.md' | 'AGENTS.md', preserveDraft?: boolean } 커뮤니티의 「부서 규칙에서 확인하기」가 넣은 자리로 바로 연다 */
    open(departmentId, opts = null) {
      const tab = opts?.tab === 'md' ? 'md' : 'role';
      const file = RULES_MD_FILES.includes(opts?.file) ? opts.file : RULES_MD_FILES[0];
      // 같은 부서의 규칙 방이 이미 열려 있으면 쓰던 초안을 지키고 대상 탭과 파일만 옮긴 뒤 판을 새로 읽는다
      if (opts?.preserveDraft && st.departmentId === departmentId) {
        leave();
        st.tab = tab;
        st.file = file;
        st.fieldSeq += 1;
        void load({ keepDraft: true });
        changed();
        return;
      }
      gen += 1;
      st = { ...fresh(), departmentId, tab, file };
      void load({ keepDraft: false }); changed();
    },
    close, reset: close, dispose: close,
    reload: () => load(),
    /* 다른 곳에서 바뀌었다는 알림: 쓰던 글은 그대로 두고 판만 다시 읽는다. 저장하는 중이면 저장이 끝난 뒤에 읽는다 */
    changedOutside() { if (!st.departmentId) return; if (st.busy) st.outside = true; else void load(); },
    async handle(p) {
      const a = String(p?.act || ''), arg = p?.arg == null ? '' : String(p.arg), f = p?.fields && typeof p.fields === 'object' ? p.fields : {};
      if (!st.departmentId) return false;
      const my = gen;
      switch (a) {
        // 쓰는 동안: 글만 받아 두고 다시 그리지 않는다(입력 중 글자 자리를 지킨다). 그래서 바깥 변경이 와도 손댄 칸을 안다
        case 'er-input': takeFields(f, arg || st.file); return true;
        case 'er-tab': takeFields(f); if (arg === 'role' || arg === 'md') { leave(); st.tab = arg; st.fieldSeq += 1; changed(); } return true;
        case 'er-file': takeFields(f); if (RULES_MD_FILES.includes(arg) && arg !== st.file) { leave(); st.file = arg; st.fieldSeq += 1; changed(); } return true;
        // 앱 설정을 여는 단추는 얼굴 화면이 연다(data-orb-act). 이 방은 할 일이 없다
        case 'er-settings-go': return true;
        case 'er-ban-add': {
          if (!st.draft) return true;
          takeFields(f);
          const r = addBan(st.draft.bans, f['er-ban-new']);
          if (!r.ok) { st.live = rulesCodeSay(r.code); changed(); return true; }
          if (!r.same) st.rulesRev += 1;
          st.draft.bans = r.list; st.banSrc = r.list.map((_, i) => st.banSrc[i] || { src: null }); st.newBan = ''; st.live = r.same ? '이미 있는 금지 사항입니다.' : '금지 사항을 더했습니다. 「부서 규칙 저장」을 눌러야 적용됩니다.';
          st.fieldSeq += 1; changed();
          return true;
        }
        case 'er-ban-remove': {
          takeFields(f);
          const i = Number(arg);
          if (Number.isInteger(i) && i >= 0 && i < (st.draft?.bans.length || 0)) { st.draft.bans.splice(i, 1); st.banSrc.splice(i, 1); st.rulesRev += 1; st.live = '금지 사항을 뺐습니다. 「부서 규칙 저장」을 눌러야 적용됩니다.'; st.fieldSeq += 1; changed(); }
          return true;
        }
        case 'er-save-rules': {
          takeFields(f);
          if (!st.draft || !st.base) return true;
          // 고친 칸만 보낸다. 손대지 않은 칸은 그사이 다른 곳에서 바뀌었어도 덮지 않는다.
          // 역할 충돌 상태(roleConflictRemote)는 화면 오류 칸과 분리해 지키며, 저장 요청에도 초안이 출발한 규칙 지문(expectedRulesSha256)을 실어 보낸다(GA2 · CA2)
          const sendRole = roleDirty(st.base.role, st.draft.role), sendBans = bansDirty(st.base.bans, st.draft.bans);
          if (!sendRole && !sendBans) return true;
          if (sendRole && st.roleConflictRemote !== null) {
            st.errors.set(RULES, { code: 'CONFLICT', text: RULES_CONFLICT_TEXT, conflict: true });
            changed();
            return true;
          }
          const role = st.draft.role, rows = st.draft.bans.map((s, i) => ({ raw: s, text: s.trim(), meta: st.banSrc[i] })).filter(r => r.text), bans = rows.map(r => r.text);
          if (sendRole && roleOver(role)) return refuse(RULES, 'ROLE_TOO_LONG');
          if (sendBans && bans.length > RULES_BAN_MAX) return refuse(RULES, 'LIMIT');
          if (sendBans && bans.some(banOver)) return refuse(RULES, 'BAN_TOO_LONG');
          if ((sendRole && looksSecret(role)) || (sendBans && bans.some(looksSecret))) return refuse(RULES, 'SECRET_DETECTED');
          const sentRev = st.rulesRev, sentRoleRev = st.roleRev;
          const res = await request('saveDepartmentRules', { departmentId: st.departmentId, ...(sendRole ? { role } : {}), ...(sendBans ? { prohibitions: bans } : {}), ...(st.rulesBaseSha ? { expectedRulesSha256: st.rulesBaseSha } : {}) }, '부서 규칙을 저장했습니다. 다음 일부터 적용합니다.', RULES);
          if (my !== gen || !res || res.ok === false) return true;
          // 저장을 기다리는 동안 더 쓰지 않았을 때만 저장한 값으로 바꾼다. 본체가 NFC로 정규화한 값(res.department)을 기준과 출처(meta.src) · 미편집 초안에 함께 맞춘다(GA1)
          if (sendRole) {
            const savedRole = typeof res.department?.role === 'string' ? normText(res.department.role) : (!role.trim() ? '' : role.normalize('NFC'));
            st.base.role = savedRole; st.roleConflictRemote = null;
            if (st.roleRev === sentRoleRev && st.draft.role !== savedRole) { st.draft.role = savedRole; st.fieldSeq += 1; }
          }
          if (sendBans) {
            const savedBans = Array.isArray(res.department?.prohibitions) ? [...res.department.prohibitions] : bans.map(b => b.normalize('NFC'));
            st.base.bans = savedBans;
            if (st.rulesRev === sentRev) { setBans(savedBans); st.fieldSeq += 1; }
            else {
              let normChanged = false;
              for (const r of rows) {
                if (!r.meta) continue;
                const nfc = r.text.normalize('NFC');
                r.meta.src = nfc;
                const idx = st.banSrc.indexOf(r.meta);
                const nextVal = r.raw.normalize('NFC');
                if (idx >= 0 && st.draft.bans[idx] === r.raw && st.draft.bans[idx] !== nextVal) {
                  st.draft.bans[idx] = nextVal;
                  normChanged = true;
                }
              }
              if (normChanged) st.fieldSeq += 1;
            }
          }
          const nextSha = validSha(res.rulesSha256);
          if (nextSha) { st.rulesBaseSha = nextSha; st.needRulesSha = false; } else st.needRulesSha = true;
          if (st.rulesRev !== sentRev) st.live = '부서 규칙을 저장했습니다. 그 뒤에 고친 글은 아직 저장하지 않았습니다.';
          await load();
          if (my === gen) changed();
          return true;
        }
        case 'er-save-md': {
          takeFields(f);
          const name = st.file, e = st.md.get(name);
          if (!e) return true;
          const block = mdBlock(st.snap, mdFileOf(st.snap, name));
          if (block) return refuse(name, block);
          if (!isDirty(e)) return true;
          if (mdOver(e.text, e.eol)) return refuse(name, 'TOO_LARGE');
          if (looksSecret(e.text)) return refuse(name, 'SECRET_DETECTED');
          const sentRev = e.rev, sent = e.text;
          const res = await request('saveMarkdown', { departmentId: st.departmentId, fileName: name, content: withEol(sent, e.eol), expectedSha256: e.base ?? null, ...(e.token ? { expectedFolderToken: e.token } : {}) }, `${name}를 저장했습니다. 다음 일부터 적용합니다.`, name);
          if (my !== gen || !res || res.ok === false) return true;
          e.orig = sent;
          e.base = typeof res.file?.sha256 === 'string' ? res.file.sha256 : e.base;
          e.needBase = typeof res.file?.sha256 !== 'string';
          if (e.rev !== sentRev) st.live = `${name}를 저장했습니다. 그 뒤에 쓴 글은 아직 저장하지 않았습니다.`;
          await load();
          if (my === gen) changed();
          return true;
        }
        // 규칙 충돌 뒤: 조회 시작 시점의 역할 편집 번호(roleRev)를 먼저 기록하고, 응답을 adopt하기 전에 확인해
        // 조회 중 사용자가 역할을 고친 경우(원래 저장값으로 되돌린 경우 포함) adopt가 밖의 역할로 덮지 못하게 막는다(GA4)
        case 'er-reload-rules': {
          takeFields(f);
          if (st.busy) { st.live = '앞의 일을 하는 중입니다.'; changed(); return true; }
          if (st.roleConflictRemote === null && !st.errors.get(RULES)?.conflict) return true;
          const startRoleRev = st.roleRev, startReqSeq = reqSeq, seq = ++loadSeq, dept = st.departmentId;
          const res = await call('snapshot', dept);
          if (my !== gen || st.departmentId !== dept || seq !== loadSeq || reqSeq !== startReqSeq) return true;
          if (st.busy) { st.outside = true; return true; }
          const next = res && typeof res === 'object' ? res : { ok: false };
          if (next.ok === false && AUTH.includes(next.code)) { wipe(next.code); return true; }
          if (next.ok === false && REFUSED.includes(next.code)) {
            st.snap = next; st.errors.delete(RULES); st.roleConflictRemote = null;
            changed();
            return true;
          }
          if (next.ok !== true || !st.draft || !st.base) {
            setError(RULES, 'RELOAD', true);
            changed();
            return true;
          }
          if (st.roleRev !== startRoleRev) {
            setError(RULES, 'RELOAD', true);
            changed();
            return true;
          }
          st.snap = next;
          adopt(next, { keepDraft: true });
          if (st.roleConflictRemote === null) {
            st.errors.delete(RULES);
            st.live = '최신 부서 규칙을 반영했습니다. 확인한 뒤 다시 저장해 주세요.';
            changed();
            return true;
          }
          const freshRole = normText(next.department?.role || '');
          st.draft.role = freshRole; st.base.role = freshRole;
          st.rulesBaseSha = validSha(next.rulesSha256); st.needRulesSha = false;
          st.roleConflictRemote = null;
          st.fieldSeq += 1;
          st.errors.delete(RULES);
          st.live = '최신 부서 역할을 다시 불러왔습니다.';
          changed();
          return true;
        }
        // 충돌 뒤: 지금 파일을 먼저 읽고, 읽은 뒤에만 쓰던 글을 바꾼다. 읽지 못하면 쓰던 글을 그대로 둔다
        case 'er-reload-md': {
          takeFields(f);
          if (st.busy) { st.live = '앞의 일을 하는 중입니다.'; changed(); return true; }
          const name = RULES_MD_FILES.includes(arg) ? arg : st.file, rev = st.md.get(name)?.rev;
          // 충돌이 난 그 파일만 다시 불러온다
          if (!st.errors.get(name)?.conflict) return true;
          const res = await load({ keepDraft: true });
          if (my !== gen) return true;
          if (res && res.ok === false && AUTH.includes(res.code)) return true;
          const now = mdFileOf(res, name), e = st.md.get(name);
          if (res?.ok !== true || !e || e.rev !== rev) { setError(name, 'RELOAD', true); changed(); return true; }
          if (now.readable === true) {
            adoptFile(res, name, { force: true });
            st.errors.delete(name); st.live = name === st.file ? '최신 내용을 다시 불러왔습니다.' : `${name}의 최신 내용을 다시 불러왔습니다.`;
          } else {
            // 그사이 읽을 수 없게 됐다. 쓰던 글을 빈 글로 덮지 않고 까닭을 알린다
            const block = mdBlock(res, now);
            if (block) { setError(name, block, true); changed(); return true; }
            // 그사이 파일이 지워졌다. 쓰던 글을 두고, 저장하면 새 파일로 만든다
            Object.assign(e, { orig: '', base: null, token: res.folderToken || null, needBase: false });
            st.errors.delete(name); st.live = `${name} 파일이 지워졌습니다. 쓰던 글은 그대로이고, 저장하면 새 파일로 만듭니다.`;
          }
          st.fieldSeq += 1; changed();
          return true;
        }
        // 「커뮤니티에 공유」: 바로 올리지 않고 가림 처리 미리 보기를 연다. 올리기는 손님이 그 안의 「올리기」를 눌러야만 한다
        case 'er-share': {
          takeFields(f);
          if (!community || !st.draft) return true;
          const dept = shareName();
          const e = st.md.get(st.file);
          const d = st.tab === 'md' ? rulesShareDraft({ source: 'md', deptName: dept, fileName: st.file, text: e?.text || '' }) : rulesShareDraft({ source: 'role', deptName: dept, role: st.draft.role, bans: st.draft.bans });
          if (d.empty) { st.live = st.tab === 'md' ? '지침 파일에 공유할 내용이 없습니다.' : '공유할 역할이나 금지 사항이 없습니다.'; changed(); return true; }
          st.share = { ...d, dept, busy: false, error: null, done: null, seq: (st.share?.seq || 0) + 1 };
          st.fieldSeq += 1; changed();
          return true;
        }
        case 'er-share-close': if (st.share && !st.share.busy) { st.share = null; st.fieldSeq += 1; changed(); } return true;
        case 'er-share-send': {
          takeFields(f);
          const sh = st.share;
          if (!sh || sh.busy || sh.done || !community) return true;
          if (!sh.title.trim()) { sh.error = '제목을 적어 주세요.'; changed(); return true; }
          const pv = sharePreview(sh);
          // 비밀값이 하나라도 있으면 본체에도 보내지 않는다
          if (pv.blocked) { sh.error = communitySay('SECRET_DETECTED'); changed(); return true; }
          if (shareLength(pv) > COMMUNITY_BODY_MAX) { sh.error = shareTooLongSay(shareLength(pv)); changed(); return true; }
          sh.busy = true; sh.error = null; changed();
          const res = await safeCall(community, 'createPost', { board: 'rules', title: pv.masked.title, body: pv.masked.body, meta: pv.masked.meta });
          if (my !== gen || st.share !== sh) return true;
          sh.busy = false;
          if (!res || res.ok === false) { sh.error = communitySay(res?.code || 'UNKNOWN'); changed(); return true; }
          // 운영 확인을 기다리는 글은 아직 열 수 없으니 「커뮤니티에서 보기」를 내지 않는다
          const pending = res.pendingReview === true;
          sh.done = { postId: !pending && typeof res.id === 'string' ? res.id : null, masked: pv.maskTotal > 0 || res.masked === true, pending };
          st.live = pending ? PENDING_MESSAGE : '커뮤니티 규칙과 지시문 공유 게시판에 올렸습니다.';
          changed();
          return true;
        }
        case 'er-share-view': {
          const sh = st.share;
          if (!sh?.done) return true;
          const id = sh.done.postId;
          const pending = !!sh.done.pending;
          st.share = null; st.fieldSeq += 1; changed();
          // 운영 확인을 기다리는 글은 아직 열 수 없다. 창만 닫는다
          if (pending) return true;
          try { openCommunity(id); } catch { /* 방은 손님이 직접 열 수 있다 */ }
          return true;
        }
        default: return false;
      }
    },
    scene(_task, { deptName = '' } = {}) {
      const s = st.snap;
      const name = s?.department?.name || deptName || departmentName(st.departmentId) || '이 부서';
      const base = { kind: RULES_KIND, departmentId: st.departmentId, deptName: name, busy: st.busy, live: st.live, fieldSeq: st.fieldSeq };
      if (!s) return { ...base, stage: 'loading', say: rulesHeadline(null) };
      if (s.ok === false) return { ...base, stage: 'error', say: rulesHeadline(s) };
      const { draft, base: rules } = st;
      const files = RULES_MD_FILES.map(n => ({ name: n, ...mdState(mdFileOf(s, n)), on: n === st.file, edited: isDirty(st.md.get(n)) }));
      const f = mdFileOf(s, st.file), e = st.md.get(st.file), exists = !!f.exists || !!e.base, block = mdBlock(s, f), dirty = isDirty(e);
      return { ...base, stage: 'ready', say: rulesHeadline(s), folderName: s.department?.folderName || '', layers: rulesLayers(s), tab: st.tab,
        role: { value: draft.role, max: RULES_ROLE_MAX, base: rules.role, over: roleOver(draft.role) }, bans: draft.bans.slice(), baseBans: rules.bans.slice(), newBan: st.newBan,
        banMax: RULES_BAN_MAX, canAddBan: draft.bans.length < RULES_BAN_MAX, dirtyRules: roleDirty(rules.role, draft.role) || bansDirty(rules.bans, draft.bans),
        files, md: { name: st.file, text: e.text, orig: e.orig, eol: e.eol, dirty, sha8: e.base ? e.base.slice(0, 8) : '', exists, blocked: !!block, over: mdOver(e.text, e.eol),
          size: dirty ? sizeWord(mdBytes(e.text, e.eol)) : f.readable ? sizeWord(f.bytes) : '', cleanSize: f.readable ? sizeWord(f.bytes) : '',
          note: block ? (['FOLDER_MISSING', 'ENCODING_UNSUPPORTED'].includes(block) ? rulesCodeSay(block) : mdState(f).word + '. 이 화면에서는 고치지 않습니다.') : !exists ? '아직 없는 파일입니다. 적고 저장하면 부서 폴더에 새로 만듭니다.' : '' },
        error: st.errors.get(errorKey()) || null, canShare: !!community, share: shareScene() };
    },
    busy: () => st.busy,
  };
}
