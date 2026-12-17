/* Solio Pick 1단계(WaveA_정밀계약_20261209.md 1.2 · 1.4절)의 DOM 없는 뷰 모델.
   - PICK_COPY: 1.4절 확정 문구표를 한 글자도 바꾸지 않고 둔다
   - 도메인별 후보 정규화(브랜딩 시안, 홈페이지 초안, 아이디어 띵킹, 자유 비교)와 닫힌 속성 추정
   - 대결 상태 전이(loading → match → completed | no_winner | error), AUTH_CHANGED 닫힘, 공동 1위 결승 표시
   - 기준표 동작은 연동 해제(unlinkMotifRule)와 규칙 삭제(deleteRubricRule)를 나눈다
   화면 글에는 가운뎃점, 줄표, 「Claude Code」를 쓰지 않는다 */

export const PICK_DOMAINS = Object.freeze(['design_visual', 'copy_tone', 'biz_strategy', 'reply_voice', 'shortform_hook']);
export const PICK_REASON_CHIPS = Object.freeze(['clean', 'impact', 'trust', 'voice']);
export const PICK_ATTR_WHITELIST = Object.freeze({
  surfaceTone: Object.freeze(['dark', 'light', 'warm', 'cool']),
  layoutStyle: Object.freeze(['minimal', 'editorial', 'dense', 'split']),
  copyTone: Object.freeze(['concise', 'warm', 'direct', 'formal']),
  contrastGrade: Object.freeze(['AAA', 'AA', 'warn']),
  charBucket: Object.freeze(['short', 'medium', 'long']),
  bulletBucket: Object.freeze(['none', 'few', 'many']),
  hasLeadingNumber: Object.freeze(['true', 'false']),
});

/* ── 1.4절 확정 문구표(변형 금지) ── */
export const PICK_COPY = Object.freeze({
  entry: '블라인드로 30초 만에 고르기',
  matchLead: '출처를 가렸습니다. 직관적으로 더 나은 쪽을 골라 주세요.',
  progressCurrent: '비교 {current}회',
  progressRemaining: '남은 비교 약 {remaining}회',
  progressTiebreak: '공동 1위 결승 비교',
  chooseLeft: '왼쪽이 더 좋음',
  chooseRight: '오른쪽이 더 좋음',
  chooseBothBad: '둘 다 아쉬움',
  reasonChips: Object.freeze({ clean: '군더더기 없음', impact: '눈에 확 들어옴', trust: '신뢰감 있음', voice: '내 말투와 닮음' }),
  doneTitle: '가장 마음에 드는 안을 찾았습니다.',
  doneSub: '가려 두었던 시안 이름과 최근 선택에서 드러난 취향 기준을 확인하세요.',
  noWinnerTitle: '선택할 만한 안을 찾지 못했습니다.',
  noWinnerSubCommon: '두 후보의 공통으로 아쉬운 특징만 기준표에 참고로 남겼습니다. 조건을 바꿔 다시 만들어 보세요.',
  noWinnerSubNone: '이번 비교에서는 선택한 안이 없습니다. 조건을 바꿔 다시 만들어 보세요.',
  unplayed: '아직 비교하지 않은 후보가 1개 남아 있습니다. 바로 확인해 보세요.',
  buttons: Object.freeze({
    applyRubric: '취향 기준표에 반영', onlyThisTime: '이번 선택만 쓰기', pin: '기준 고정', remove: '기준 삭제',
    linkMotif: '모티프에 함께 반영', unlinkMotif: '모티프 연동만 해제', confirm: '이 안으로 확정', close: '닫기',
  }),
  errors: Object.freeze({
    AUTH_CHANGED: '로그인 계정이 바뀌어 비교 화면을 닫았습니다.',
    ACCOUNT_CHANGED: '로그인 계정이 바뀌어 비교 화면을 닫았습니다.',
    TOO_FEW: '비교할 후보가 2개 이상 필요합니다.',
    TOO_MANY: '한 번에 16개까지 비교할 수 있습니다.',
    SECRET_DETECTED: 'API 키나 비밀번호 같은 비밀값이 감지되어 진행하지 않았습니다.',
    PROJECT_SCOPE_ISOLATED: '고객사 전용 프로젝트의 기준은 내 모티프에 섞지 않습니다.',
    SLOT_USER_CONTENT_FULL: '모티프에 직접 적어 두신 내용이 길어 덮어쓰지 않았습니다. Pick 기준표에는 정상 저장되었습니다.',
    SLOT_USER_MODIFIED: '모티프에서 직접 수정하신 내용이 있어 덮어쓰지 않고 그대로 두었습니다.',
    VALUE: '입력 형식을 확인한 뒤 다시 시도해 주세요.',
  }),
});

/* 오류 코드 → 사람 말. 모르는 코드는 VALUE 문구로 닫는다(ACCOUNT_CHANGED는 AUTH_CHANGED의 호환 별칭) */
export function pickErrorText(code) {
  const c = code === 'ACCOUNT_CHANGED' ? 'AUTH_CHANGED' : code;
  return PICK_COPY.errors[c] || PICK_COPY.errors.VALUE;
}
export const isAuthChange = code => code === 'AUTH_CHANGED' || code === 'ACCOUNT_CHANGED';
const fill = (tpl, map) => tpl.replace(/\{(\w+)\}/g, (_, k) => String(map[k] ?? ''));

/* 진행 표시 세 줄. 공동 1위 결승 중이면 결승 문구가 선다 */
export function pickProgressText(progress) {
  const p = progress && typeof progress === 'object' ? progress : {};
  const current = Number.isSafeInteger(p.current) && p.current > 0 ? p.current : 1;
  const remaining = Number.isSafeInteger(p.remainingEstimate) && p.remainingEstimate >= 0 ? p.remainingEstimate : 0;
  return {
    current: fill(PICK_COPY.progressCurrent, { current }),
    remaining: fill(PICK_COPY.progressRemaining, { remaining }),
    tiebreak: p.tiebreak === true ? PICK_COPY.progressTiebreak : '',
  };
}

/* ── 닫힌 속성 추정(원문은 저장하지 않고 이 일곱 칸만 남는다) ── */
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : '');
export function sanitizePickAttrs(attrs) {
  const out = {};
  if (!isObj(attrs)) return out;
  for (const [k, v] of Object.entries(attrs)) {
    const value = typeof v === 'boolean' ? String(v) : v;
    // 직접 가진 키만 본다(toString · constructor 같은 프로토타입 키는 조용히 버린다)
    if (Object.prototype.hasOwnProperty.call(PICK_ATTR_WHITELIST, k) && PICK_ATTR_WHITELIST[k].includes(value)) out[k] = value;
  }
  return out;
}
export function textAttrs(text) {
  const t = str(text).trim(), n = [...t].length;
  const bullets = t.split(/\r?\n/).filter(l => /^\s*(?:[-*•]|\d+[.)])\s+/.test(l)).length;
  return { charBucket: n < 120 ? 'short' : n < 600 ? 'medium' : 'long', bulletBucket: bullets === 0 ? 'none' : bullets <= 3 ? 'few' : 'many', hasLeadingNumber: /^\p{N}/u.test(t) ? 'true' : 'false' };
}
const HEX = /^#[0-9a-f]{6}$/i;
function lum(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function surfaceToneOf(hex) {
  if (!HEX.test(str(hex))) return null;
  const l = lum(hex);
  if (l < 0.2) return 'dark';
  const r = parseInt(hex.slice(1, 3), 16), b = parseInt(hex.slice(5, 7), 16);
  if (r - b > 24) return 'warm';
  if (b - r > 24) return 'cool';
  return 'light';
}
const gradeOf = g => (g === 'AAA' ? 'AAA' : g === 'AA' ? 'AA' : g ? 'warn' : null);

/* ── 도메인별 후보 정규화 ──
   각 후보: { id, title, revealLabel, kind, content, attrs } (본체 startSession 꼴). 2개 미만이면 빈 배열이다 */
const cid = (prefix, i) => `${prefix}${i + 1}`;
/* 브랜딩 시안(brandTabs의 탭) → design_visual. 블라인드 무대는 색 다섯과 첫 화면 문구만 보인다 */
export function candidatesFromBranding(tabs) {
  const list = (Array.isArray(tabs) ? tabs : []).filter(t => isObj(t) && isObj(t.palette) && typeof t.key === 'string');
  const out = list.map((t, i) => {
    const inkGrade = Array.isArray(t.contrast) ? t.contrast.find(c => c?.key === 'inkOnSurface')?.grade : null;
    const attrs = sanitizePickAttrs({ surfaceTone: surfaceToneOf(t.palette.surface), contrastGrade: gradeOf(inkGrade), ...textAttrs([t.hero?.headline, t.hero?.subline, t.tagline].filter(Boolean).join('\n')) });
    const content = JSON.stringify({ palette: t.palette, headline: str(t.hero?.headline), subline: str(t.hero?.subline), tagline: str(t.tagline) });
    return { id: cid('b', i), sourceKey: t.key, title: str(t.label) || `시안 ${i + 1}`, revealLabel: str(t.name), kind: 'palette', content, attrs };
  });
  return out.length >= 2 ? out : [];
}
/* 홈페이지 초안(homeDrafts) → design_visual. 블라인드 무대는 보안 파이프라인을 거친 iframe이다 */
export function candidatesFromHomepage(drafts) {
  const list = (Array.isArray(drafts) ? drafts : []).filter(d => isObj(d) && typeof d.id === 'string' && str(d.html).trim());
  const out = list.map((d, i) => {
    const layout = /grid|split|columns/i.test(str(d.concept)) ? 'split' : (Array.isArray(d.sections) && d.sections.length >= 6 ? 'dense' : 'minimal');
    return { id: cid('h', i), sourceKey: d.id, title: `초안 ${d.id}`, revealLabel: str(d.name), kind: 'html', content: str(d.html), attrs: sanitizePickAttrs({ layoutStyle: layout }) };
  });
  return out.length >= 2 ? out : [];
}
/* 아이디어 띵킹 후보 → biz_strategy. 출처(직원 이름과 모델)는 블라인드 동안 보이지 않는다 */
export function candidatesFromIdea(cands) {
  const list = (Array.isArray(cands) ? cands : []).filter(c => isObj(c) && str(c.text).trim());
  const out = list.slice(0, 16).map((c, i) => ({ id: cid('i', i), sourceKey: str(c.label) || String(i), title: str(c.label) || `후보 ${i + 1}`, revealLabel: Array.isArray(c.sources) ? c.sources.map(s => str(s?.name)).filter(Boolean).join(', ') : '', kind: 'text', content: str(c.text), attrs: sanitizePickAttrs(textAttrs(c.text)) }));
  return out.length >= 2 ? out : [];
}
/* 자유 비교실: 적은 글 여러 개 → 고른 도메인. 빈 칸을 걸러도 이름은 적은 칸 번호(1번 · 3번 칸이면 후보 1 · 후보 3)를 따른다 */
export function candidatesFromTexts(texts) {
  const list = (Array.isArray(texts) ? texts : []).map((t, idx) => ({ t: str(t).trim(), idx })).filter(x => x.t);
  return list.map(({ t, idx }, i) => ({ id: cid('t', i), sourceKey: String(idx), title: `후보 ${idx + 1}`, revealLabel: '', kind: 'text', content: t, attrs: sanitizePickAttrs(textAttrs(t)) }));
}
/* 본체로 넘기는 꼴(sourceKey는 화면에만 남는다) */
export const toWireCandidates = list => list.map(({ id, title, revealLabel, kind, content, attrs }) => ({ id, title, revealLabel, kind, content, attrs }));

/* ── 스코프 ── */
const PROJECT_ID = /^[a-z0-9][a-z0-9_-]{0,47}$/;
export function pickScope({ compartmentId = 'personal', scopeKind = 'self', projectId } = {}) {
  if (!['personal', 'company'].includes(compartmentId)) return null;
  if (scopeKind === 'self') return { compartmentId, scopeKind: 'self' };
  if (scopeKind === 'client' && typeof projectId === 'string' && PROJECT_ID.test(projectId) && !['self', 'default', 'global'].includes(projectId)) return { compartmentId, scopeKind: 'client', projectId };
  return null;
}

/* ── 대결 상태 전이 ──
   phase: idle | loading | match | completed | no_winner | error | closed */
export function initialArenaState() {
  return { phase: 'idle', sessionId: null, match: null, progress: null, chip: null, result: null, error: '', errorCode: '', closedByAuth: false, busy: false };
}
export function arenaReduce(state, ev) {
  const s = { ...state };
  switch (ev?.type) {
    case 'start': return { ...initialArenaState(), phase: 'loading', busy: true };
    case 'chip': if (s.phase !== 'match') return s; s.chip = PICK_REASON_CHIPS.includes(ev.chip) && s.chip !== ev.chip ? ev.chip : null; return s;
    case 'voting': if (s.phase !== 'match') return s; s.busy = true; return s;
    case 'response': {
      const r = ev.res;
      if (!r || r.ok === false) {
        const code = typeof r?.code === 'string' ? r.code : 'VALUE';
        if (isAuthChange(code)) return { ...initialArenaState(), phase: 'closed', closedByAuth: true, error: pickErrorText(code), errorCode: 'AUTH_CHANGED' };
        // 앞 비교가 늦게 온 답이면 지금 대결을 그대로 둔다
        if (code === 'STALE_MATCH' && s.phase === 'match') return { ...s, busy: false };
        return { ...s, phase: 'error', busy: false, error: pickErrorText(code), errorCode: code };
      }
      if (r.status === 'running') return { ...s, phase: 'match', busy: false, sessionId: r.sessionId || s.sessionId, match: r.match, progress: r.progress, chip: null };
      if (r.status === 'completed' && r.winnerId) return { ...s, phase: 'completed', busy: false, match: null, progress: r.progress, result: r };
      return { ...s, phase: 'no_winner', busy: false, match: null, progress: r.progress, result: r };
    }
    case 'auth': return { ...initialArenaState(), phase: 'closed', closedByAuth: true, error: pickErrorText('AUTH_CHANGED'), errorCode: 'AUTH_CHANGED' };
    case 'close': return { ...initialArenaState(), phase: 'closed' };
    default: return s;
  }
}
/* 끝난 대결의 화면 문구. 방 확정(br-select · hp-select)은 completed && winnerId일 때만 허락한다 */
export function arenaOutcome(state) {
  if (state.phase === 'completed' && state.result?.winnerId) {
    return { title: PICK_COPY.doneTitle, sub: PICK_COPY.doneSub, winnerId: state.result.winnerId, canConfirm: true, unplayedId: null };
  }
  if (state.phase === 'no_winner') {
    const r = state.result || {};
    return { title: PICK_COPY.noWinnerTitle, sub: r.commonBothBad ? PICK_COPY.noWinnerSubCommon : PICK_COPY.noWinnerSubNone, winnerId: null, canConfirm: false,
      unplayedId: typeof r.unplayedCandidateId === 'string' ? r.unplayedCandidateId : null, unplayedText: typeof r.unplayedCandidateId === 'string' ? PICK_COPY.unplayed : '' };
  }
  return null;
}
export const canConfirmWinner = res => !!res && res.ok !== false && res.status === 'completed' && typeof res.winnerId === 'string' && !!res.winnerId;

/* ── 기준표 동작 ──
   제안(아직 기준표에 없는 것): 반영, 반영과 모티프 함께, 이번 선택만 쓰기(아무것도 저장하지 않음)
   규칙: 고정/해제, 삭제(deleteRubricRule), 모티프 연동(applyRubricRule motif)과 연동만 해제(unlinkMotifRule) */
export function suggestionActions(sug, { motifAvailable = false } = {}) {
  const base = { domain: sug.domain, attrKey: sug.attrKey, attrValue: sug.attrValue, polarity: sug.polarity };
  const out = [{ label: PICK_COPY.buttons.applyRubric, action: 'applyRubricRule', input: { ...base } }];
  if (motifAvailable) out.push({ label: PICK_COPY.buttons.linkMotif, action: 'applyRubricRule', input: { ...base, motif: true } });
  out.push({ label: PICK_COPY.buttons.onlyThisTime, action: null, input: null });
  return out;
}
export function ruleActions(rule, { motifAvailable = false } = {}) {
  const out = [{ label: PICK_COPY.buttons.pin, action: 'toggleRubricPin', input: { key: rule.key, pinned: !rule.pinned }, pressed: rule.pinned === true }];
  if (motifAvailable) {
    if (rule.motifLinked) out.push({ label: PICK_COPY.buttons.unlinkMotif, action: 'unlinkMotifRule', input: { key: rule.key } });
    else out.push({ label: PICK_COPY.buttons.linkMotif, action: 'applyRubricRule', input: { domain: rule.domain, attrKey: rule.attrKey, attrValue: rule.attrValue, polarity: rule.polarity, motif: true } });
  }
  out.push({ label: PICK_COPY.buttons.remove, action: 'deleteRubricRule', input: { key: rule.key } });
  return out;
}
/* 모티프 결과 코드 → 알림 한 줄(성공과 재시도 대기는 조용히 둔다) */
export function motifNotice(code) {
  if (!code || code === 'OK' || code === 'PENDING' || code === 'WIPED') return '';
  return pickErrorText(code);
}
