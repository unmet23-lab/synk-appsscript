/* 기획부 「공모전 조사관」(유료 1, 12-04) 작업 화면의 줄 자료. DOM이 없다.
   본체(desktop/src/office-feature-contests.cjs snapshot)의 판을 화면이 쓸 꼴로 옮긴다: 단계 셋, 마감까지 남은 날, 적합 점수 차례, 숨김 거르기, 오류 문구, 큰 결론 문장.
   화면 글에는 가운뎃점과 줄표를 쓰지 않고, 개발자 말 대신 평범한 말을 쓴다. 시험: desktop/tests/office-contests-room.test.mjs */

export const CONTESTS_FEATURE = 'contests';
export const CONTESTS_NAME = '공모전 조사관';

/* 1 · 2 · 3단계. 본체 LEVEL_NAMES와 같은 이름에 무엇이 다른지 한 줄을 붙인다 */
export const CONTEST_LEVELS = Object.freeze([
  Object.freeze({ level: 1, name: '빠른 탐색', label: '1단계 빠른 탐색', desc: '가벼운 모델로 공고를 빠르게 훑어 우리 사업에 맞는 것만 추립니다.' }),
  Object.freeze({ level: 2, name: '꼼꼼히 비교', label: '2단계 꼼꼼히 비교', desc: '지원 자격과 우리 사업에 맞는 이유, 준비할 것까지 정리합니다.' }),
  Object.freeze({ level: 3, name: '심층 전략', label: '3단계 심층 전략', desc: '심사 기준별 공략과 마감까지의 준비 일정, 지원서 초안 요약까지 씁니다.' }),
]);
export const contestLevel = n => CONTEST_LEVELS.find(l => l.level === Number(n)) || CONTEST_LEVELS[1];

/* 맞는 공모전으로 세는 적합 점수 */
export const CONTEST_FIT_MIN = 60;

const CODE_SAY = Object.freeze({
  VALUE: '적은 값을 확인해 주세요.',
  LIMIT: '공고 출처는 열 곳까지 넣을 수 있습니다. 쓰지 않는 출처를 먼저 빼 주세요.',
  NOT_FOUND: '그 공고를 찾지 못했습니다. 화면을 다시 읽었습니다.',
  BUSY: '이미 공모전을 찾고 있습니다. 끝나면 결과가 여기에 섭니다.',
  NO_SOURCES: '공고 출처를 먼저 넣어 주세요.',
  ABOUT_EMPTY: '우리 사업 요약을 먼저 적어 주세요. 사업계획서를 넣으면 저절로 채워집니다.',
  HIDDEN_FULL: '숨긴 공고가 너무 많습니다. 숨긴 공고 몇 개를 다시 보이게 한 뒤 해 주세요.',
  NOT_AVAILABLE: '지금은 공고를 읽을 수 없습니다. 잠시 뒤 다시 해 주세요.',
  NOT_ALLOWED: '이 계정에서는 공모전 조사관을 쓸 수 없습니다.',
  SIGN_IN_REQUIRED: '로그인을 확인하는 중입니다. 잠시 뒤 다시 해 주세요.',
  AUTH_CHANGED: '로그인이 바뀌어 하지 않았습니다.',
  FORBIDDEN: '이 계정에서는 공모전 조사관을 쓸 수 없습니다.',
  SOURCES_FAILED: '등록한 공고 출처를 모두 읽지 못했습니다. 출처 주소나 인터넷 연결을 확인해 주세요.',
  COLLECT: '공고를 모으지 못했습니다. 출처 주소를 확인해 주세요.',
  AI: '조사관이 답하지 못했습니다. 잠시 뒤 다시 찾아봐 주세요.',
  STORAGE: '저장하지 못했습니다. 잠시 뒤 다시 해 주세요.',
  OFF_SOURCE: '공고 출처 목록에 없는 사이트의 공고라 열지 않았습니다. 공고 이름으로 찾아 주세요.',
  OPEN_FAILED: '공고 원문을 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
});
/* 공고 원문을 기본 브라우저로 넘겼을 때의 한 줄 */
export const CONTEST_OPENED = '공고 원문을 브라우저에서 열었습니다.';
export const contestsCodeSay = code => (code && Object.hasOwn(CODE_SAY, code) ? CODE_SAY[code] : '하지 못했습니다. 잠시 뒤 다시 해 주세요.');

/* 로그인이나 권한이 거절됐다는 답. 앞 결과를 곧바로 비운다 */
export const contestsRefused = code => ['NOT_ALLOWED', 'AUTH_CHANGED', 'SIGN_IN_REQUIRED', 'FORBIDDEN'].includes(code);

/* 앞 결과를 보이는 동안 최근의 다시 찾기가 실패했으면 그 까닭과 지금 결과를 찾은 때. 없으면 빈 글 */
const FAIL_WHY = Object.freeze({ SOURCES_FAILED: '등록한 공고 출처를 모두 읽지 못해', COLLECT: '공고를 읽지 못해', AI: '조사관이 답하지 못해', STORAGE: '결과를 저장하지 못해' });
export function contestsRecentFail(snap) {
  if (!snap?.read || snap.last?.status !== 'failed') return '';
  const reason = snap.last.reason;
  const why = Object.hasOwn(FAIL_WHY, reason ?? '') ? FAIL_WHY[reason] : '끝까지 하지 못해';
  const fix = reason === 'SOURCES_FAILED' || reason === 'COLLECT' ? ' 출처 주소나 인터넷 연결을 확인해 주세요.' : '';
  const when = contestWhen(snap.read.at);
  return `최근 다시 찾기는 ${why} 지난 결과를 보여 드립니다.${when ? ` ${when}에 찾은 결과입니다.` : ''}${fix}`;
}
/* 서울 시각으로 「12월 4일 오후 3시 5분」 */
export function contestWhen(t) {
  if (!Number.isFinite(t)) return '';
  const d = new Date(t + 9 * 3600e3), h = d.getUTCHours(), m = d.getUTCMinutes();
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시${m ? ` ${m}분` : ''}`;
}

const str = v => (typeof v === 'string' ? v : '');
const arr = v => (Array.isArray(v) ? v : []);
/* 서울 날짜(YYYY-MM-DD) */
export const seoulDay = t => new Date(Number(t) + 9 * 3600e3).toISOString().slice(0, 10);
const dayNo = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400e3 : null; };

/* 마감까지 남은 날. 7일 이하 block(붉음), 21일 이하 gold(금빛). 마감일을 모르면 빈 꼬리표다 */
export function contestDday(deadline, now = Date.now()) {
  const end = dayNo(deadline), today = dayNo(seoulDay(now));
  if (end == null || today == null) return { days: null, label: '', tone: '', sort: Infinity };
  const days = Math.round(end - today);
  if (days < 0) return { days, label: '마감', tone: '', sort: 100000 - days };
  return { days, label: days === 0 ? '오늘 마감' : 'D-' + days, tone: days <= 7 ? 'block' : days <= 21 ? 'gold' : '', sort: days };
}
const md = d => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(d || '')); return m ? `${+m[1]}월 ${+m[2]}일` : ''; };

/* 한 공고의 화면 자료 */
export function contestItem(p, now = Date.now()) {
  const dd = contestDday(p.deadline, now);
  return {
    id: str(p.id), title: str(p.title) || '제목 없는 공고', url: str(p.url), fit: Number.isInteger(p.fit) ? p.fit : 0,
    deadline: str(p.deadline), deadlineText: p.deadline ? md(p.deadline) : '공고 원문에서 확인', dday: dd,
    organizer: str(p.organizer), scale: str(p.scale) || str(p.amount), why: str(p.why), hidden: p.hidden === true,
    eligibility: arr(p.eligibility).map(str).filter(Boolean), checklist: arr(p.checklist).map(str).filter(Boolean),
    pros: arr(p.pros).map(str).filter(Boolean), cons: arr(p.cons).map(str).filter(Boolean),
    criteria: arr(p.criteria).filter(k => k && k.name && k.tip).map(k => ({ name: str(k.name), tip: str(k.tip) })),
    strategy: str(p.strategy), schedule: arr(p.schedule).filter(k => k && k.when && k.task).map(k => ({ when: str(k.when), task: str(k.task) })),
    draft: str(p.draft),
  };
}
/* 적합 점수가 높은 차례, 같으면 마감이 가까운 차례. 이미 마감한 공고는 뒤로 가고, 그 안에서는 최근 마감한 것부터다 */
export function contestSort(items) {
  return [...items].sort((a, b) => b.fit - a.fit || a.dday.sort - b.dday.sort || a.title.localeCompare(b.title, 'ko'));
}
/* 탭: fit(맞는 공모전, 숨기지 않은 60점 이상), all(숨기지 않은 모든 결과), hidden(숨긴 공고) */
export function contestItems(snap, tab = 'fit', now = Date.now()) {
  const all = arr(snap?.read?.picks).filter(p => p && typeof p.id === 'string').map(p => contestItem(p, now));
  const pick = tab === 'hidden' ? all.filter(i => i.hidden) : tab === 'all' ? all.filter(i => !i.hidden) : all.filter(i => !i.hidden && i.fit >= CONTEST_FIT_MIN);
  return contestSort(pick);
}
export function contestCounts(snap, now = Date.now()) {
  return { fit: contestItems(snap, 'fit', now).length, all: contestItems(snap, 'all', now).length, hidden: contestItems(snap, 'hidden', now).length };
}

/* 사업계획서나 직접 적은 사업 요약이 하나라도 있는가 */
export const contestHasAbout = snap => ['work', 'target', 'strength'].some(k => str(snap?.list?.effective?.[k]).trim());

/* 화면의 단계. loading · error · broken · start(출처 없음) · about(사업 요약 없음) · running · ready(아직 찾지 않음) · failed · empty · list */
export function contestsStage(snap, task = null) {
  if (!snap) return 'loading';
  if (snap.ok === false) return 'error';
  if (snap.broken) return 'broken';
  if (snap.running || (task && ['queued', 'running'].includes(task.status))) return 'running';
  if (!snap.sourcesReady) return 'start';
  if (!contestHasAbout(snap)) return 'about';
  if (!snap.read) return snap.last?.status === 'failed' ? 'failed' : 'ready';
  if (!arr(snap.read.picks).length) return 'empty';
  return 'list';
}

/* 큰 결론 문장 두 줄 */
export function contestsHeadline(snap, { stage = contestsStage(snap), now = Date.now(), level = snap?.list?.level } = {}) {
  const lv = contestLevel(level);
  switch (stage) {
    case 'loading': return ['공모전 조사관을 여는 중입니다.', ''];
    case 'error': return ['공모전 조사관을 읽지 못했습니다.', contestsRefused(snap?.code) ? contestsCodeSay(snap.code) : '잠시 뒤 다시 열어 주세요.'];
    case 'broken': return ['저장해 둔 출처 목록을 읽지 못했습니다.', '출처와 사업 요약 설정에서 출처를 다시 넣으면 처음부터 찾습니다.'];
    case 'start': if (!contestHasAbout(snap)) return contestPresets(snap).length ? ['추천 출처 꾸러미를 고르고 사업 요약을 적으면 맞는 공모전을 찾아 드립니다.', '']
      : ['공고 출처를 연결하고 사업 요약을 적으면 맞는 공모전을 찾아 드립니다.', '출처 설정에서 공고 게시판 주소를 넣어 주세요.'];
      return contestPresets(snap).length ? ['추천 출처 꾸러미를 고르면 우리 사업에 맞는 공모전을 바로 찾아 드립니다.', '']
      : ['공고 출처를 연결하면 사업계획서에 맞는 공모전을 찾아 드립니다.', '출처 설정에서 공고 게시판 주소를 넣으면 바로 찾아 드립니다.'];
    case 'about': return ['우리 사업 요약이 비어 있어 아직 찾지 못합니다.', '사업계획서를 넣거나 업종과 목표 고객을 직접 적어 주세요.'];
    case 'running': return [`${lv.label}로 공모전을 찾고 있습니다.`, '끝나면 맞는 공모전과 마감일을 여기에 세웁니다.'];
    case 'ready': return ['공고 출처를 연결했습니다. 이제 공모전을 찾아볼 수 있습니다.', `지금 고른 단계는 ${lv.label}입니다.`];
    case 'failed': return ['지난번에는 공모전을 찾지 못했습니다.', contestsCodeSay(snap?.last?.reason)];
    case 'empty': return ['이번 공고 가운데 우리 사업에 맞는 공모전은 없었습니다.', '출처를 더 넣거나 단계를 바꿔 다시 찾아볼 수 있습니다.'];
    default: {
      const c = contestCounts(snap, now), soon = contestItems(snap, 'fit', now).filter(i => i.dday.days != null && i.dday.days >= 0 && i.dday.days <= 7).length;
      // 살핀 공고 수에는 숨긴 공고도 든다
      const total = c.all + c.hidden, hidFit = contestItems(snap, 'hidden', now).some(i => i.fit >= CONTEST_FIT_MIN);
      const say = c.fit ? `우리 사업에 맞는 공모전 ${c.fit}건을 찾았습니다.`
        : c.hidden && !c.all ? `공고 ${total}건을 살폈고, 모두 숨겨 두었습니다.`
        : hidFit ? `공고 ${total}건을 살폈고, 맞는 공모전은 모두 숨겨 두었습니다.`
        : `공고 ${total}건을 살폈지만 적합 ${CONTEST_FIT_MIN}점을 넘는 공모전은 없었습니다.`;
      return [say, soon ? `이 가운데 ${soon}건은 일주일 안에 마감합니다.` : `${contestLevel(snap?.read?.level).label}로 찾은 결과입니다.`];
    }
  }
}

/* 사무실 부서 줄의 「공모전 조사관」 기능 줄 */
export const attachesContests = d => d?.name === '기획부';
export function contestsTaskLine(task) {
  if (task && ['queued', 'running'].includes(task.status)) return { line: '공모전을 찾고 있습니다', when: '' };
  if (task?.status === 'done' && task.summary) return { line: String(task.summary).slice(0, 60), when: '' };
  return { line: '사업에 맞는 공모전과 지원사업을 찾습니다', when: '' };
}

/* 추천 공고 출처 꾸러미(본체 snap.presets). 목록에 쓸 이름과 들어 있는지만 옮긴다 */
const PACK_FIELD = Object.freeze({ gov_startup: '지원사업', korea_contests: '국내 공모전', ai_global: '해외 AI' });
export function contestPresets(snap) {
  return arr(snap?.presets).filter(p => p && typeof p.id === 'string' && Array.isArray(p.sources)).map(p => {
    const sources = p.sources.filter(s => s && typeof s.key === 'string').map(s => ({ key: s.key, label: str(s.label) || '공고 출처', added: s.added === true }));
    return { id: p.id, field: Object.hasOwn(PACK_FIELD, p.id) ? PACK_FIELD[p.id] : '', name: str(p.name), description: str(p.description), sources, total: sources.length, addedCount: sources.filter(s => s.added).length, full: sources.length > 0 && sources.every(s => s.added) };
  });
}
/* 꾸러미를 넣은 뒤의 알림 */
export function contestPresetSay(res) {
  const n = Number.isInteger(res?.added) ? res.added : 0;
  if (res?.limitReached) return n ? `${n}개 공고 출처를 넣었습니다. 10개 한도까지 넣었습니다.` : '10개 한도까지 넣었습니다. 쓰지 않는 출처를 빼면 더 넣을 수 있습니다.';
  return n ? `${n}개 공고 출처를 넣었습니다.` : '이미 모두 들어 있습니다.';
}

/* 출처 주소: https로 시작하는 공개 주소만 받는다(본체가 사설 주소와 비밀 물음 값을 다시 거른다) */
export const contestSourceOk = url => /^https:\/\/[^\s/@]+(?:[/?#]\S*)?$/i.test(String(url || '').trim()) && String(url).length <= 2048;
