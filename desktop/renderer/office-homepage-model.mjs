/* 「홈페이지 제작」(유료 4, 12-04) 작업 화면의 줄 자료. DOM이 없다.
   본체(desktop/src/office-feature-homepage.cjs snapshot)의 판을 화면이 쓸 꼴로 옮긴다: 세 단계, 참고 사이트 꾸러미, 읽은 결과, 초안 둘, 판 목록, 큰 결론 문장.
   초안의 HTML은 글로만 들고 있다가 화면이 sandbox를 건 자리에만 넣는다. 화면 글에는 가운뎃점과 줄표, 개발자 말을 쓰지 않는다. 시험: desktop/tests/office-homepage-room.test.mjs */
import { MAKER_SAY, arr, makerRefused, makerStage, sayOf, str, texts } from './office-maker-kit.mjs';

export const HOMEPAGE_FEATURE = 'homepage';
export const HOMEPAGE_NAME = '홈페이지 제작';
export const HOME_LIMIT = Object.freeze({ selected: 4, sources: 5, goal: 400, pagesNote: 600, label: 80, instruction: 1000 });
export const HOME_STEPS = Object.freeze([['start', '참고 디자인과 목적'], ['choose', '초안 둘 비교와 선택'], ['revise', '같이 계속 만들기']]);
export const HOME_TYPES = Object.freeze([['brand', '브랜드 소개'], ['product', '제품과 앱'], ['service', '서비스와 예약'], ['portfolio', '포트폴리오']]);
export const HOME_DEVICES = Object.freeze([['desktop', '데스크톱 1440'], ['mobile', '모바일 390']]);
export const HOME_CHIPS = Object.freeze(['첫 화면 문구를 더 짧고 강렬하게', '가격표 3칸 섹션 추가', '문의하기 영역 강조']);

const SAY = Object.freeze({ ...MAKER_SAY,
  DUPLICATE: '이미 있는 참고 사이트입니다.',
  ABOUT_EMPTY: '홈페이지의 목적을 먼저 적어 주세요. 사업계획서나 확정한 브랜드가 있으면 저절로 이어집니다.',
  NO_REFERENCES: '참고 사이트를 한 곳 이상 골라 주세요. 참고 사이트 없이 만들 수도 있습니다.',
  REFERENCES_FAILED: '참고 사이트를 한 곳도 읽지 못했습니다. 다른 곳을 고르거나 참고 사이트 없이 만들 수 있습니다.',
  NO_DRAFT: '먼저 초안 하나를 골라 주세요.',
  CHANGED: '그사이 다른 판으로 바뀌어 고치지 않았습니다. 다시 눌러 주세요.',
});
export const homeCodeSay = (code, action = '') => (code === 'LIMIT' && action === 'source-add' ? '직접 넣는 참고 사이트는 다섯 곳까지입니다. 쓰지 않는 곳을 먼저 빼 주세요.' : sayOf(SAY, code));
/* 공개 HTTPS 주소 모양(본체가 사설 주소까지 다시 거른다) */
export const homeSourceOk = url => typeof url === 'string' && url.length <= 2048 && /^https:\/\/[^\s/@]+\.[^\s/@]+(?:[/?#]\S*)?$/i.test(url);

export const homeSelected = snap => texts(snap?.list?.selected);
export function homeSources(snap) {
  const on = new Set(homeSelected(snap));
  const presets = arr(snap?.presets).filter(p => p && typeof p.id === 'string').map(p => {
    const sources = arr(p.sources).map(s => ({ key: str(s.key), label: str(s.label), on: on.has(s.key) }));
    return { id: p.id, name: str(p.name), description: str(p.description), sources, on: sources.length > 0 && sources.every(s => s.on) };
  });
  const own = arr(snap?.list?.sources).filter(s => s && typeof s.id === 'string').map(s => ({ key: s.id, label: str(s.label), url: str(s.url), on: on.has(s.id) }));
  return { presets, own, count: on.size };
}
/* 참고 사이트 읽기 결과를 이름과 까닭으로 */
export function homeCrawl(crawled) {
  const rows = arr(crawled).filter(c => c && typeof c.label === 'string');
  return { ok: rows.filter(c => c.ok).map(c => c.label), failed: rows.filter(c => !c.ok).map(c => ({ label: c.label, why: str(c.message) || '읽지 못했습니다.' })) };
}
/* basis: 본체가 적은 그 초안의 재료. 실제로 쓴 자료만 말한다 */
export function homeCrawlLine(c, basis) {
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
  if (doing === 'generate') return [plain || !homeSelected(snap).length ? '입력하신 목적을 바탕으로 초안 2개를 만들고 있습니다.' : '참고 사이트를 읽고 초안 2개를 만들고 있습니다.', '다른 화면에 다녀와도 이어집니다.'];
  if (doing === 'revise') return ['요청하신 대로 홈페이지를 고치고 있습니다.', '지금 판은 그대로 두고 새 판으로 만듭니다.'];
  if (view === 'choose') return ['서로 다른 홈페이지 초안 2개를 만들었습니다.', '나란히 보고 마음에 드는 쪽으로 계속 만들어 주세요.'];
  if (view === 'revise') { const rev = homeRevision(snap); return [`지금 홈페이지는 「${rev.name}」 ${rev.n}판입니다.`, '고치고 싶은 점을 말로 적으면 새 판을 만들어 드립니다.']; }
  return ['마음에 드는 디자인을 고르면 홈페이지 초안 2개를 만들어 드립니다.', '고른 사이트를 실제로 읽어 구성과 색의 쓰임을 배웁니다.'];
}

/* 본체 attach와 같은 부서에 선다 */
export const attachesHomepage = d => ['개발부', '기획부'].includes(d?.name);
export function homeTaskLine(task) {
  return { line: task && ['queued', 'running'].includes(task.status) ? '홈페이지를 만들고 있습니다' : '참고 디자인을 읽고 초안 2개를 만들어 함께 고칩니다', when: '' };
}
