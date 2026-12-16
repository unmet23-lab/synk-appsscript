/* 「홈페이지 제작」(유료 4, 12-04) 작업 화면의 줄 자료. DOM이 없다.
   본체(desktop/src/office-feature-homepage.cjs snapshot)의 판을 화면이 쓸 꼴로 옮긴다: 세 단계, 디자인부 공동 템플릿, 직접 넣은 참고 사이트, 읽은 결과, 초안 둘, 판 목록, 큰 결론 문장.
   공동 템플릿 화면 문구는 설계_솔리오_디자인부_공동템플릿_20261208.md 8.2절 확정 문구표(HOME_COPY)를 한 글자도 바꾸지 않고 쓴다.
   초안의 HTML은 글로만 들고 있다가 화면이 sandbox를 건 자리에만 넣는다. 화면 글에는 가운뎃점과 줄표, 개발자 말을 쓰지 않는다. 시험: desktop/tests/office-homepage-room.test.mjs */
import { MAKER_SAY, arr, makerRefused, makerStage, sayOf, str, texts } from './office-maker-kit.mjs';
import { linkOpenable } from './source-link-model.mjs';

export const HOMEPAGE_FEATURE = 'homepage';
export const HOMEPAGE_NAME = '홈페이지 제작';
export const HOME_LIMIT = Object.freeze({ selected: 4, sources: 5, goal: 400, pagesNote: 600, label: 80, instruction: 1000 });
export const HOME_STEPS = Object.freeze([['start', '참고 디자인과 목적'], ['choose', '초안 둘 비교와 선택'], ['revise', '같이 계속 만들기']]);
export const HOME_TYPES = Object.freeze([['brand', '브랜드 소개'], ['product', '제품과 앱'], ['service', '서비스와 예약'], ['portfolio', '포트폴리오']]);
export const HOME_DEVICES = Object.freeze([['desktop', '데스크톱 1440'], ['mobile', '모바일 390']]);
export const HOME_CHIPS = Object.freeze(['첫 화면 문구를 더 짧고 강렬하게', '가격표 3칸 섹션 추가', '문의하기 영역 강조']);
/* 8.2절 확정 문구표 */
export const HOME_COPY = Object.freeze({
  lead: '검증된 디자인 템플릿을 고르면 홈페이지 초안 2개를 만들어 드립니다.',
  leadSub: '고른 템플릿의 배치와 위계에 우리 회사의 사업계획서와 브랜드 색을 입힙니다.',
  section: '추천 디자인 템플릿',
  pinned: '추천',
  builtinSelected: '기본 제공 템플릿 (선택 중)',
  pendingCard: n => `불러오는 중인 템플릿 (${n}개)`,
  pendingClear: '선택 해제',
  emptyType: '이 성격의 추천 템플릿을 준비 중입니다. 기본 제공 템플릿을 먼저 써 보실 수 있습니다.',
  refresh: '최신 템플릿 불러오기',
  recommend: '이 성격의 추천 2개 고르기',
  auxTitle: '직접 참고 사이트 추가 (선택)',
  auxNote: '따로 참고하고 싶은 홈페이지 주소가 있을 때만 적어 주세요.',
  goTemplates: '고른 템플릿으로 초안 2개 만들기',
  goMixed: '고른 디자인으로 초안 2개 만들기',
  goPlain: '참고 디자인 없이 초안 2개 만들기',
  waitTemplates: '고른 템플릿 구조에 사업계획서와 브랜드 색을 입혀 초안 2개를 만들고 있습니다.',
  source: names => `참고한 디자인: ${names} (설계도와 색 구조 반영)`,
  cleaned: n => `제공이 끝난 템플릿 ${n}개를 선택 목록에서 정리했습니다.`,
  removed: n => `제공이 끝난 템플릿 ${n}개를 선택 목록에서 뺐습니다. 선택을 확인한 뒤 다시 눌러 주세요.`,
  cached: '최근에 받아 둔 템플릿 목록을 보여 드리고 있습니다.',
  pendingNote: '템플릿 목록을 불러오는 중입니다. 연결되면 고른 템플릿이 바로 이어집니다.',
});
/* 1단계 성격 필터 젤리 탭 다섯 */
export const HOME_FILTERS = Object.freeze([['all', '전체'], ['brand', '브랜드 소개'], ['product', '제품과 앱'], ['service', '서비스와 예약'], ['portfolio', '포트폴리오']]);
const TPL = /^tpl_[a-z0-9][a-z0-9_-]{3,47}$/, OWN = /^[a-f0-9]{12}$/;
export const homeIsTemplate = id => typeof id === 'string' && TPL.test(id);

const SAY = Object.freeze({ ...MAKER_SAY,
  DUPLICATE: '이미 있는 참고 사이트입니다.',
  // 참고 사이트 열기(본체가 등록한 참고 사이트인지 보고 기본 브라우저로 연다)
  OFF_SOURCE: '이 참고 사이트는 열지 않았습니다. 앱에서는 https로 시작하는 일반 웹 주소만 브라우저로 엽니다.', OPEN_FAILED: '참고 사이트를 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
  ABOUT_EMPTY: '홈페이지의 목적을 먼저 적어 주세요. 사업계획서나 확정한 브랜드가 있으면 저절로 이어집니다.',
  NO_REFERENCES: '템플릿이나 참고 사이트를 하나 이상 골라 주세요. 참고 디자인 없이 만들 수도 있습니다.',
  REFERENCES_FAILED: '참고 사이트를 한 곳도 읽지 못했습니다. 다른 곳을 고르거나 참고 사이트 없이 만들 수 있습니다.',
  NO_DRAFT: '먼저 초안 하나를 골라 주세요.',
  CHANGED: '그사이 다른 판으로 바뀌어 고치지 않았습니다. 다시 눌러 주세요.',
  SELECTION_CHANGED: '선택한 템플릿 목록이 방금 바뀌었습니다. 최신 선택을 확인한 뒤 다시 눌러 주세요.',
  LIMIT_EXCEEDED: '이미 4개를 골라 새 템플릿을 넣을 자리가 없습니다. 선택 중인 항목을 하나 해제한 뒤 다시 눌러 주세요.',
  ROLLBACK_LIMIT_EXCEEDED: '선택한 디자인이 4개를 넘습니다. 4개 이하로 줄이거나 최신 템플릿을 불러온 뒤 다시 눌러 주세요.',
  CATALOG_OFFLINE: '고른 템플릿을 아직 불러오지 못했습니다. 인터넷에 연결하거나 불러오는 중인 템플릿의 선택을 해제한 뒤 다시 눌러 주세요.',
  ENTITLEMENT_REQUIRED: '이 공동 템플릿을 사용하려면 이용권 확인이 필요합니다. 기본 제공 템플릿을 고르거나 이용권을 확인해 주세요.',
});
/* 솔리오 계정 로그인 거절(최신 템플릿 불러오기, 서버 템플릿 확인). 이 부서의 AI 도구 로그인(LOGIN 기본 문구)과 나눠 말한다 */
export const HOME_SOLIO_LOGIN = '솔리오 계정 로그인 상태를 확인한 뒤 다시 눌러 주세요.';
export const homeCodeSay = (code, action = '', res = null) => (code === 'LIMIT' && action === 'source-add' ? '직접 넣는 참고 사이트는 다섯 곳까지입니다. 쓰지 않는 곳을 먼저 빼 주세요.'
  : code === 'LOGIN' && (action === 'catalog-refresh' || res?.source === 'solio') ? HOME_SOLIO_LOGIN
  : code === 'TEMPLATES_REMOVED' ? HOME_COPY.removed(Math.max(1, Number(res?.removedSelectedCount) || 0)) : sayOf(SAY, code));
/* 공개 HTTPS 주소 모양(본체가 사설 주소까지 다시 거른다) */
export const homeSourceOk = url => typeof url === 'string' && url.length <= 2048 && /^https:\/\/[^\s/@]+\.[^\s/@]+(?:[/?#]\S*)?$/i.test(url);

/* 지금 고른 참고 번호(템플릿과 직접 넣은 주소, 대기 번호 포함). 처음 회원이면 본체가 보인 추천 2개다. 본체에 다시 보낼 수 있는 꼴만, 8개까지 */
export const homeSelected = snap => [...new Set(texts(snap?.list?.referenceIds).filter(k => TPL.test(k) || OWN.test(k)))].slice(0, 8);
export function homeSources(snap) {
  const on = new Set(homeSelected(snap));
  // canOpen: 본체 source-open이 같은 번호의 주소를 다시 꺼내 여는 꼴(source-link-model.mjs)일 때만 주소를 단추로 둔다.
  // IP 주소로 넣은 곳처럼 본체 notice-link.cjs가 열지 않는 곳은 단추 대신 글로 둔다
  const own = arr(snap?.list?.sources).filter(s => s && typeof s.id === 'string').map(s => ({ key: s.id, label: str(s.label), url: str(s.url), on: on.has(s.id),
    canOpen: OWN.test(s.id) && linkOpenable(str(s.url)) }));
  return { own, count: on.size, templates: [...on].filter(k => TPL.test(k)).length, owned: own.filter(s => s.on).length };
}
const card = t => ({ id: str(t.id), title: str(t.title), summary: str(t.summary), tags: texts(t.moodTags).slice(0, 6), siteTypes: texts(t.siteTypes), pinned: t.pinned === true, builtin: t.builtin === true,
  colors: ['surface', 'ink', 'accent'].map(k => str(t.paletteHint?.[k])).filter(c => /^#[0-9a-f]{6}$/i.test(c)) });
const cards = v => arr(v).filter(t => t && TPL.test(str(t.id)) && str(t.title)).map(card);
/* 1단계 「추천 디자인 템플릿」 구역. filter: HOME_FILTERS의 열쇠 */
export function homeCatalog(snap, filter = 'all') {
  const state = ['live', 'cached', 'fallback'].includes(snap?.catalogState) ? snap.catalogState : 'fallback';
  const shown = cards(snap?.templates), builtins = cards(snap?.builtins), on = new Set(homeSelected(snap));
  const pending = [...new Set(texts(snap?.pendingServerTemplateIds).filter(k => TPL.test(k) && on.has(k)))];
  const server = shown.some(t => !t.builtin), type = HOME_FILTERS.some(([k]) => k === filter) ? filter : 'all';
  const fits = t => type === 'all' || t.siteTypes.includes(type);
  let list = shown.filter(fits), empty = false;
  // 서버 카탈로그에 이 성격이 없으면 빈 화면 대신 같은 성격의 기본 제공 템플릿을 보인다
  if (server && type !== 'all' && !list.length) { list = builtins.filter(fits); empty = true; }
  // 서버 목록이 보이는 동안 고른 기본 제공 템플릿은 위에 따로 보여 해제하거나 바꿀 수 있게 한다(보이지 않는 선택이 없게)
  const kept = server ? builtins.filter(t => on.has(t.id) && !list.some(x => x.id === t.id)) : [];
  const mark = t => ({ ...t, on: on.has(t.id) });
  return { state, filter: type, cards: list.map(mark), kept: kept.map(mark), empty, pending, count: on.size,
    note: pending.length ? HOME_COPY.pendingNote : state === 'cached' ? HOME_COPY.cached : '' };
}
/* 실행 단추 글: 템플릿만 · 직접 주소 포함 · 참고 없음 */
export function homeGoLabel(snap) {
  const s = homeSources(snap);
  return !s.count ? HOME_COPY.goPlain : s.owned ? HOME_COPY.goMixed : HOME_COPY.goTemplates;
}
/* 참고 사이트 읽기 결과를 이름과 까닭으로 */
export function homeCrawl(crawled) {
  const rows = arr(crawled).filter(c => c && typeof c.label === 'string');
  return { ok: rows.filter(c => c.ok).map(c => c.label), failed: rows.filter(c => !c.ok).map(c => ({ label: c.label, why: str(c.message) || '읽지 못했습니다.' })) };
}
/* basis: 본체가 적은 그 초안의 재료. templates: 그 초안에 넣은 공동 템플릿({id, title}). 실제로 쓴 자료만 말한다 */
export function homeCrawlLine(c, basis, templates = []) {
  const names = arr(templates).map(t => str(t?.title)).filter(Boolean);
  if (names.length) return HOME_COPY.source([...names, ...c.ok].join(', '));
  if (c.ok.length) return `참고한 디자인: ${c.ok.join(', ')} (레이아웃과 색 구조 반영)`;
  const used = [basis?.plan === true && '사업계획서', basis?.brand && '브랜드 정보'].filter(Boolean);
  return used.length ? `참고 사이트 없이 ${used.join('와 ')}로 만들었습니다.` : '참고 사이트 없이 입력하신 목적을 바탕으로 만들었습니다.';
}
const design = d => ({ name: str(d.name), concept: str(d.concept), layout: str(d.layoutStyle), inspired: texts(d.inspiredBy), strengths: texts(d.strengths).slice(0, 3), sections: texts(d.sections), html: str(d.html) });
export const homeDrafts = snap => arr(snap?.draftRun?.drafts).filter(d => d && ['A', 'B'].includes(d.id) && str(d.html)).map(d => ({ id: d.id, ...design(d) }));
export function homeRevision(snap) {
  const r = snap?.revision;
  return r && str(r.html) ? { id: str(r.id), n: Number(r.n) || 1, instruction: str(r.instruction), summary: str(r.changeSummary), ...design(r) } : null;
}
export const homeRevisions = snap => arr(snap?.revisions).filter(r => r && typeof r.id === 'string').map(r => ({ id: r.id, n: Number(r.n) || 1 })).sort((a, b) => a.n - b.n);

/* 처음 열 때의 단계. 고친 판보다 새 초안이 나중에 만들어졌으면 초안 비교부터 보인다 */
export function homeFirstView(snap) {
  const rev = homeRevision(snap), drafts = homeDrafts(snap);
  if (!rev) return drafts.length === 2 ? 'choose' : 'start';
  const last = Math.max(0, ...arr(snap.revisions).map(r => Number(r?.at) || 0), Number(snap.revision?.at) || 0);
  return drafts.length === 2 && snap.draftRun.id !== snap.list?.chosen?.runId && Number(snap.draftRun.at) > last ? 'choose' : 'revise';
}
export const homeViewOk = (snap, view) => view === 'start' || (view === 'choose' && homeDrafts(snap).length === 2) || (view === 'revise' && !!homeRevision(snap));
/* 지금 하는 일: 'generate' · 'revise' · '' */
export const homeRunning = (snap, task) => snap?.running === true || (!!task && ['queued', 'running'].includes(task.status));
export const homeDoing = (snap, task, busy) => (busy === 'generate' || busy === 'revise' ? busy : homeRunning(snap, task) ? (snap?.pendingKind === 'revise' ? 'revise' : 'generate') : '');

export function homeHeadline(snap, { view = 'start', doing = '', plain = false } = {}) {
  const stage = makerStage(snap);
  if (stage === 'loading') return ['홈페이지 제작을 여는 중입니다.', ''];
  if (stage === 'error') return ['홈페이지 제작을 읽지 못했습니다.', makerRefused(snap?.code) ? homeCodeSay(snap.code) : '잠시 뒤 다시 열어 주세요.'];
  if (doing === 'generate') { const s = homeSources(snap); return [plain || !s.count ? '입력하신 목적을 바탕으로 초안 2개를 만들고 있습니다.' : !s.owned ? HOME_COPY.waitTemplates : '참고 사이트를 읽고 초안 2개를 만들고 있습니다.', '다른 화면에 다녀와도 이어집니다.']; }
  if (doing === 'revise') return ['요청하신 대로 홈페이지를 고치고 있습니다.', '지금 판은 그대로 두고 새 판으로 만듭니다.'];
  if (view === 'choose') return ['서로 다른 홈페이지 초안 2개를 만들었습니다.', '나란히 보고 마음에 드는 쪽으로 계속 만들어 주세요.'];
  if (view === 'revise') { const rev = homeRevision(snap); return [`지금 홈페이지는 「${rev.name}」 ${rev.n}판입니다.`, '고치고 싶은 점을 말로 적으면 새 판을 만들어 드립니다.']; }
  return [HOME_COPY.lead, HOME_COPY.leadSub];
}

/* 본체 attach와 같은 부서에 선다 */
export const attachesHomepage = d => ['디자인부', '개발부', '기획부'].includes(d?.name);
export function homeTaskLine(task) {
  return { line: task && ['queued', 'running'].includes(task.status) ? '홈페이지를 만들고 있습니다' : '참고 디자인을 읽고 초안 2개를 만들어 함께 고칩니다', when: '' };
}
