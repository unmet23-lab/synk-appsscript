/* 솔리오 「모은 자료」 구역의 장면(docs/SHIFT/솔리오_메뉴정리_2단계_구현설계_20261214.md 3-2, 3-7, 3-8절).
   본체 수집기 판(office.collectSnapshot)과 네 엔진의 solio 자리 판(office.featureSnapshot(feature, 'solio'))으로
   내 AI 세팅 정본 방 아래 구역을 짓는다. 글은 여기서 짓고, 보기(solio-design-view.mjs)는 그리기와 본체 부르기만 한다.
   엔진 판은 각 엔진 화면 모델(공모전, 경쟁사, 시장 수요)을 그대로 다시 쓴다 */
import { contestItems } from './office-contests-model.mjs';
import { cmpChangeItems, CMP_CODE_SAY } from './office-competitors-model.mjs';
import { marketGroups, marketOpenArgs, MARKET_CODE_SAY, MARKET_COUNTRIES } from './office-market-demand-model.mjs';
import { ossOpenable, OSS_CODE_SAY } from './office-oss-model.mjs';
import { clockWords } from './solio-today-schedule.mjs';
import { countWord } from './office-model.mjs';
import { SOLIO_SEAT, COLLECT_NAME } from './solio-places.mjs';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : '');
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/* 가상 자리(solio-places.mjs). 사람이 만든 부서 번호는 무작위 12자라 겹치지 않는다(설계 3-1) */
export { SOLIO_SEAT };
export const isSolioSeat = id => id === SOLIO_SEAT;
/* 네 줄의 차례와 간격(설계 3-3, 3-8) */
export const COLLECT_ROWS = Object.freeze([
  Object.freeze({ feature: 'contests', name: COLLECT_NAME.contests, every: 3 }),
  Object.freeze({ feature: 'competitors', name: COLLECT_NAME.competitors, every: 7 }),
  Object.freeze({ feature: 'market-demand', name: COLLECT_NAME['market-demand'], every: 30 }),
  Object.freeze({ feature: 'oss', name: COLLECT_NAME.oss, every: 7 }),
]);
export const COLLECT_FEATURES = Object.freeze(COLLECT_ROWS.map(r => r.feature));
/* 본 표시가 있는 엔진. 시장 수요는 본 표시가 없어 펼치기만 한다 */
export const COLLECT_SEEN = Object.freeze(['contests', 'competitors', 'oss']);
/* 접었을 때 줄마다 보이는 수(의미 있는 것 세 개)와 펼쳤을 때의 끝 */
export const COLLECT_SHOW = 3;
export const COLLECT_MAX = 10;

export const COLLECT_TEXT = Object.freeze({
  title: '모은 자료',
  sub: '내 가게 정보를 바탕으로 솔리오가 지원사업과 공모전, 경쟁사 소식, 시장 수요, 쓸 만한 오픈소스를 알아서 모읍니다.',
  onLine: '켜져 있습니다. 내 가게 정보가 바뀔 때와 정해진 간격마다 모읍니다.',
  offLine: '꺼져 있습니다. 켜면 내 가게 정보가 바뀔 때와 정해진 간격마다 알아서 모읍니다.',
  turnOn: '켜기', turnOff: '끄기', confirm: '이대로 켜기', cancel: '닫기',
  consentHead: '켜면 솔리오가 내 가게 정보와 읽어 둔 사업계획서에서 아래 내용을 이 PC에 로그인된 Claude나 ChatGPT 구독으로 보내 지원사업과 공모전, 경쟁사 소식, 쓸 만한 오픈소스를 찾습니다. 사용량도 그 구독에서 나갑니다.',
  consentList: '보내는 내용',
  consentMarket: '시장 수요는 나라 이름만 세계은행 공개 통계에 묻습니다.',
  consentAgain: '보내는 내용이 바뀌어 다시 켜야 합니다.',
  more: '더 보기', less: '접기', openSource: '원문 열기',
  country: '살펴볼 나라', countryPick: '나라를 고르세요', countrySave: '넣기',
  empty: '아직 모은 것이 없습니다.', feedFailed: '모은 것을 읽지 못했습니다. 잠시 뒤 다시 열어 주세요.',
  loading: '모은 자료를 불러오는 중입니다.', failed: '모은 자료를 불러오지 못했습니다.', retry: '다시 불러오기',
  turnedOn: '켰습니다. 언제 모을지는 줄마다 적혀 있습니다.', turnedOnToday: '자료 모으기를 켰습니다.', turnedOff: '껐습니다. 이제 새로 모으지 않습니다.', countrySaved: '나라를 넣었습니다. 곧 시장 수요를 모읍니다.',
  actFailed: '하지 못했습니다. 잠시 뒤 다시 해 주세요.', accountChanged: '계정이 바뀌어 하지 않았습니다. 화면을 다시 불러와 주세요.',
  // 공고 원문 열기의 답(본체가 출처 목록의 도메인인지 보고 기본 브라우저로 연다)
  sourceOpened: '공고 원문을 브라우저에서 열었습니다.', sourceOff: '공고 출처 목록에 없는 사이트의 공고라 열지 않았습니다.',
  sourceGone: '그 공고를 찾지 못했습니다. 모은 자료를 다시 불러옵니다.', sourceFailed: '공고 원문을 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
  // 경쟁사, 시장 수요, 오픈소스 원문 열기의 답(본체가 그 기능이 주소를 얻은 출처의 도메인인지 보고 기본 브라우저로 연다).
  // 열지 않은 까닭은 그 기능 화면과 같은 글이다(collectSourceSay)
  openOpened: '원문을 브라우저에서 열었습니다.', openGone: '그 자료를 찾지 못했습니다. 모은 자료를 다시 불러옵니다.', openFailed: '원문을 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
});

/* 보내는 칸의 이름. 본체가 동의 때 남긴 칸 목록(consent.fields)을 이 이름으로 보인다. 모르는 칸도 숨기지 않는다 */
const SENT_LABEL = Object.freeze({
  oneLiner: '한 줄 소개', industry: '업종', targetCustomers: '핵심 고객', products: '상품', differentiators: '차별점',
  work: '하는 일', make: '만드는 것', tools: '쓰는 도구', competitors: '경쟁사 이름과 주소',
});
/* 본체가 칸 목록을 주지 않으면 설계 3-2의 목록을 보인다 */
export const SENT_DEFAULT = Object.freeze(['한 줄 소개', '업종', '핵심 고객', '상품', '차별점', '하는 일과 쓰는 도구', '경쟁사 이름과 주소']);
export function sentLabels(fields) {
  const list = Array.isArray(fields) ? fields.filter(f => typeof f === 'string' && f.trim()) : [];
  if (!list.length) return [...SENT_DEFAULT];
  const out = [];
  for (const f of list) {
    const key = f.trim().split('.').pop();
    const label = Object.hasOwn(SENT_LABEL, key) ? SENT_LABEL[key] : f.trim();
    if (!out.includes(label)) out.push(label);
  }
  return out;
}

/* 앞으로 올 때: 지났거나 곧이면 「곧」, 오늘이면 「오후 3:10에」, 내일이면 「내일 오전 9시에」, 그 뒤면 「12월 16일 오전 9시에」 */
const hm = d => {
  const h = d.getHours(), m = d.getMinutes();
  return `${h < 12 ? '오전' : '오후'} ${h % 12 === 0 ? 12 : h % 12}${m ? `:${String(m).padStart(2, '0')}` : '시'}`;
};
const dayStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export function aheadWords(at, now = Date.now()) {
  const t = num(at);
  if (t == null || t <= now) return '곧';
  const d = new Date(t), days = Math.round((dayStart(t) - dayStart(now)) / 864e5);
  if (days <= 0) return `${hm(d)}에`;
  // 자정(다음 날이 열리는 때)은 시각 없이 그날로 말한다. 본체는 그 뒤 첫 판정에서 연다(GPT 화면 검수 GC2)
  const midnight = d.getHours() === 0 && d.getMinutes() === 0;
  if (days === 1) return midnight ? '내일' : `내일 ${hm(d)}에`;
  return `${d.getMonth() + 1}월 ${d.getDate()}일` + (midnight ? '에' : ` ${hm(d)}에`);
}

/* 엔진이 쉬는 까닭(blocked)의 한 마디 */
const BLOCKED_SAY = Object.freeze({
  NO_CANON: '내 가게 정보가 비어 있어 쉽니다.',
  NO_INDUSTRY: '내 가게 정보에 업종이 없어 쉽니다.',
  NO_TARGET: '내 가게 정보에 핵심 고객이 없어 쉽니다.',
  NO_COMPETITOR_URL: '내 가게 정보에 경쟁사 주소가 없어 쉽니다.',
  NO_COUNTRY: '살펴볼 나라를 고르면 모읍니다.',
  NO_ABOUT: '내 가게 정보에 한 줄 소개나 상품이 없어 쉽니다.',
  NOT_CONFIGURED: '아직 준비하지 못해 쉽니다.',
});
/* 실패해 멈춘 까닭(다음 몫까지 다시 하지 않는 줄, 설계 3-5 실패 뒤 표 첫 줄) */
const STOP_SAY = Object.freeze({
  WRITE: '모은 것을 저장하지 못해 멈췄습니다.', STORAGE: '모은 것을 저장하지 못해 멈췄습니다.',
  STORAGE_FULL: '저장 공간이 가득 차 멈췄습니다.', BROKEN: '저장해 둔 기록을 읽지 못해 멈췄습니다.',
  FEATURE_EXTRA_USAGE: '구독 밖의 추가 사용량이 들 수 있어 멈췄습니다.',
});

/* 줄 하나의 상태 한 마디(설계 3-7 표, 3-8 예시) */
export function collectWord(engine, row, now = Date.now()) {
  const e = isObj(engine) ? engine : {};
  const r = row || COLLECT_ROWS.find(x => x.feature === e.feature) || { every: 7 };
  const next = num(e.nextAt), last = num(e.lastDoneAt), reason = str(e.reason);
  switch (e.state) {
    case 'off': return reason === 'CONSENT_CHANGED' ? COLLECT_TEXT.consentAgain : '꺼져 있습니다.';
    case 'blocked': return BLOCKED_SAY[reason] || '내 가게 정보에 모을 내용이 모자라 쉽니다.';
    case 'idle': return `${r.every}일마다 모읍니다.` + (last ? ` 마지막 ${clockWords(last, now)}` : '');
    case 'queued': return '곧 모읍니다.';
    case 'running': return '모으는 중입니다.';
    case 'waiting':
      if (reason === 'SETTLING') return `고친 내 가게 정보로 ${aheadWords(next, now)} 모읍니다.`;
      if (reason === 'LOW_QUOTA') return `구독 남은 양이 적어 ${aheadWords(next, now)} 다시 봅니다.`;
      if (reason === 'UNKNOWN') return '구독 남은 양을 확인하면 모읍니다.';
      if (reason === 'LOGIN') return 'AI 구독 도구에 로그인하면 모읍니다.';
      if (reason === 'NO_CLI') return '이 PC에 AI 구독 도구가 있어야 모읍니다.';
      if (reason === 'PROXY') return '프록시를 거치는 연결에서는 모으지 않습니다.';
      // 다른 업무, 가득 찬 업무 줄, 새 몫을 여는 차례가 모두 이 까닭이라 하나로 말한다. 다시 볼 때를 알면 그때를 말한다(GPT 화면 검수 GC4)
      if (reason === 'BUSY') return next != null && next > now ? `${aheadWords(next, now)} 다시 봅니다.` : '차례가 오면 모읍니다.';
      return '잠시 기다렸다가 모읍니다.';
    case 'failed':
      if (next != null) {
        if (reason === 'LIMIT') return `구독 사용량이 다 차서 ${aheadWords(next, now)} 다시 해 봅니다.`;
        if (reason === 'LOGIN') return `AI 구독 도구에 로그인되어 있지 않아 ${aheadWords(next, now)} 다시 해 봅니다.`;
        if (reason === 'NO_CLI') return `이 PC에서 AI 구독 도구를 찾지 못해 ${aheadWords(next, now)} 다시 해 봅니다.`;
        return `모으지 못해 ${aheadWords(next, now)} 다시 해 봅니다.`;
      }
      if (Object.hasOwn(STOP_SAY, reason)) return STOP_SAY[reason];
      return '세 번 실패해 멈췄습니다. 오늘 점검을 누르면 한 번 더 해 봅니다.';
    default: return '';
  }
}

/* 엔진 판에서 의미 있는 것. { items: [{ key, source, open, title, line, url }], total, unseen }
   source: 원문을 열 수 있는 줄의 번호(공고는 공고 번호, 경쟁사 m:, 시장 수요 d:, 오픈소스 o:). open: 그 기능의 open에 보낼 번호들(collectOpenArgs).
   주소(url)는 보내지 않는다. 본체가 자기 기록에서 주소를 다시 꺼낸다 */
export function collectItems(feature, snap, now = Date.now()) {
  const none = { items: [], total: 0, unseen: false };
  if (!isObj(snap) || snap.ok === false) return none;
  try {
    if (feature === 'contests') {
      // 맞는 공고 가운데 마감이 지나지 않은 것, 맞는 차례
      const live = contestItems(snap, 'fit', now).filter(i => !(Number.isInteger(i.dday?.days) && i.dday.days < 0));
      const left = i => (!Number.isInteger(i.dday?.days) ? '' : i.dday.days === 0 ? '오늘 마감' : `${i.dday.days}일 남음`);
      return {
        // source: 원문을 열 수 있는 공고면 그 번호(collectSourceArgs). 주소는 본체가 기록에서 꺼낸다
        items: live.map(i => ({ key: 'c:' + i.id, source: collectSourceArgs(snap, i.id) ? i.id : '', title: i.title, line: [i.organizer, i.deadline && i.dday?.days !== 0 ? `${i.deadlineText} 마감` : '', left(i)].filter(Boolean).join(', '), url: i.url })),
        total: live.length, unseen: snap.unseen === true,
      };
    }
    if (feature === 'competitors') {
      const list = cmpChangeItems(snap), ref = Array.isArray(snap.reads) ? str(snap.reads[0]) : '';
      return {
        // 바뀐 것의 원문은 읽기 번호와 차례만 보낸다(경쟁사 화면의 원문 열기와 같다)
        items: list.map(c => {
          const open = c.canOpen && READ_ID.test(ref) ? { ref, index: c.index } : null;
          return { key: 'm:' + c.key, source: open ? 'm:' + c.key : '', open, title: `${c.shop} ${c.label}`.trim(), line: c.short || c.sentence, url: c.url };
        }),
        total: list.length, unseen: Array.isArray(snap.state?.unseen) && snap.state.unseen.length > 0,
      };
    }
    if (feature === 'market-demand') {
      const groups = marketGroups(snap).filter(g => g.rows.some(r => r.status === 'accepted')), revision = snap.latest?.snapshot?.revision;
      return {
        items: groups.map(g => {
          const rows = g.rows.filter(r => r.status === 'accepted');
          // 원문은 줄에 적은 두 수치 가운데 세계은행 페이지에서 읽은 것의 출처다. 조사 판 번호와 나라, 지표만 보낸다(시장 수요 화면과 같다)
          const src = rows.slice(0, 2).find(r => r.canOpen), open = src ? marketOpenArgs(src.key, revision) : null;
          return { key: 'd:' + g.country, source: open ? 'd:' + src.key : '', open, title: g.name, line: rows.slice(0, 2).map(r => `${r.kind} ${r.value}${r.unit ? ' ' + r.unit : ''}${r.year ? `(${r.year}년)` : ''}`).join(', '), url: rows[0]?.url || '' };
        }),
        total: groups.length, unseen: false,
      };
    }
    if (feature === 'oss') {
      const hidden = new Set(Array.isArray(snap.list?.hidden) ? snap.list.hidden : []);
      const fit = (Array.isArray(snap.read?.fit) ? snap.read.fit : []).filter(c => isObj(c) && typeof c.id === 'string' && !hidden.has(c.id) && c.hidden !== true);
      const readId = str(snap.read?.id);
      return {
        // GitHub와 허깅페이스 카드의 원문은 결과 번호와 카드 번호만 보낸다(오픈소스 화면과 같다)
        items: fit.map(c => {
          const open = READ_ID.test(readId) && ossOpenable(str(c.url)) ? { id: readId, repo: c.id } : null;
          return { key: 'o:' + c.id, source: open ? 'o:' + c.id : '', open, title: str(c.name) || c.id.replace(/^(?:gh|hf:model|hf:space):/, ''), line: str(c.where) || str(c.reason), url: str(c.url) };
        }),
        total: fit.length, unseen: snap.unseen === true,
      };
    }
  } catch { return none; }
  return none;
}
/* 원문 주소는 https만 연다 */
const safeUrl = u => (/^https:\/\/[^\s]+$/i.test(str(u)) && str(u).length <= 2048 ? str(u) : '');

/* 펼칠 때 보낼 본 표시의 인자. 보낼 것이 없으면 null(설계 3-8 「펼치면 그 엔진의 본 표시를 부른다」) */
/* 공고 원문 열기(공모전 조사관의 open) 인자. 창은 SYNK 주소만 열어 공고 링크가 듣지 않으므로, 번호 둘만 보내고
   본체가 기록의 주소를 출처 목록의 도메인인지 본 뒤 기본 브라우저로 연다(desktop/src/notice-link.cjs). 맞지 않으면 null */
/* 회차 번호의 꼴은 네 기능이 같다(본체가 짓는 꼴, 다리가 받는 꼴) */
const CONTEST_ID = /^[a-f0-9]{16}$/, READ_ID = /^\d{8}T\d{6}Z-[0-9a-f-]{36}$/;
export function collectSourceArgs(snap, contestId) {
  if (!isObj(snap) || snap.ok === false || !READ_ID.test(str(snap.read?.id)) || !CONTEST_ID.test(str(contestId))) return null;
  // 기록에 그 공고가 있고 주소가 https일 때만(다리와 본체가 받는 번호의 꼴과 같다)
  const pick = Array.isArray(snap.read.picks) ? snap.read.picks.find(p => isObj(p) && p.id === contestId) : null;
  return pick && safeUrl(pick.url) ? { readId: snap.read.id, contestId } : null;
}
/* 줄의 원문 열기: { feature, args }. 공고는 공고 번호(collectSourceArgs), 다른 줄은 source로 그 기능의 판에서 줄을 다시 찾아 그 번호들만 보낸다.
   본체가 기록에서 주소를 다시 꺼내 그 기능이 주소를 얻은 출처의 도메인일 때만 기본 브라우저로 연다(desktop/src/notice-link.cjs). 맞지 않으면 null */
const OPEN_FEATURE = Object.freeze({ 'm:': 'competitors', 'd:': 'market-demand', 'o:': 'oss' });
export function collectOpenArgs(feeds, source) {
  const s = str(source);
  if (CONTEST_ID.test(s)) { const args = collectSourceArgs(feeds?.contests, s); return args ? { feature: 'contests', args } : null; }
  const feature = Object.hasOwn(OPEN_FEATURE, s.slice(0, 2)) ? OPEN_FEATURE[s.slice(0, 2)] : '';
  const it = feature ? collectItems(feature, feeds?.[feature]).items.find(i => i.source === s) : null;
  return it?.open ? { feature, args: { ...it.open } } : null;
}
/* 원문 열기의 답을 한 줄로. 열지 않은 까닭은 그 기능 화면과 같은 글이다 */
const OPEN_OFF = Object.freeze({ competitors: CMP_CODE_SAY.OFF_SOURCE, 'market-demand': MARKET_CODE_SAY.OFF_SOURCE, oss: OSS_CODE_SAY.OFF_SOURCE });
export function collectSourceSay(r, feature = 'contests') {
  const code = isObj(r) ? r.code : '';
  if (feature !== 'contests') {
    if (isObj(r) && r.ok === true) return COLLECT_TEXT.openOpened;
    return code === 'AUTH_CHANGED' ? COLLECT_TEXT.accountChanged : code === 'OFF_SOURCE' && Object.hasOwn(OPEN_OFF, feature) ? OPEN_OFF[feature]
      : code === 'NOT_FOUND' ? COLLECT_TEXT.openGone : COLLECT_TEXT.openFailed;
  }
  if (isObj(r) && r.ok === true) return COLLECT_TEXT.sourceOpened;
  return code === 'AUTH_CHANGED' ? COLLECT_TEXT.accountChanged : code === 'OFF_SOURCE' ? COLLECT_TEXT.sourceOff
    : code === 'NOT_FOUND' ? COLLECT_TEXT.sourceGone : COLLECT_TEXT.sourceFailed;
}

export function collectSeenArgs(feature, snap) {
  if (!COLLECT_SEEN.includes(feature) || !isObj(snap) || snap.ok === false) return null;
  if (feature === 'contests') return snap.unseen === true && typeof snap.read?.id === 'string' ? { readId: snap.read.id } : null;
  if (feature === 'oss') return snap.unseen === true && typeof snap.read?.id === 'string' ? { id: snap.read.id } : null;
  return Array.isArray(snap.state?.unseen) && snap.state.unseen.length > 0 ? {} : null;
}

/* 할 일 카드(설계 3-8, 5절 할 일의 solio 업무 처리). 솔리오 자리에 모은 결과 가운데 사람이 읽을 새것만 세운다.
   실제 부서의 카드(ossTodoItems, competitorsTodoItems)와 열쇠 꼴이 같아(기능:자리:read:번호) 할 일 줄의 셈을 그대로 쓰고,
   자리 이름은 「솔리오」, 단추는 모은 자료를 연다. 실패와 설정은 카드로 세우지 않는다(모은 자료의 줄이 말하고 수집기가 스스로 다시 한다) */
const howMany = n => (n >= 1 && n <= 10 ? countWord(n) : `${n}개`);
export function collectTodoItems(feature, snap, now = Date.now()) {
  if (!isObj(snap) || snap.ok === false || snap.broken) return [];
  const open = { id: 'open', label: '모은 자료에서 보기', kind: 'go', run: { collect: true } };
  const seen = { id: 'done', label: '봤어요', kind: 'mark' };
  const since = v => { const t = typeof v === 'number' ? v : Date.parse(str(v)); return Number.isFinite(t) && t <= now ? t : null; };
  if (feature === 'oss') {
    const r = snap.read;
    if (!isObj(r) || snap.unseen !== true || typeof r.id !== 'string') return [];
    const n = collectItems('oss', snap, now).total;
    if (!n) return [];
    return [{ key: `oss:${SOLIO_SEAT}:read:${r.id}`, src: 'oss', where: '솔리오', since: since(r.at),
      say: n === 1 ? '솔리오가 우리 일에 쓸 만한 오픈소스를 하나 모았습니다.' : `솔리오가 우리 일에 쓸 만한 오픈소스를 ${howMany(n)} 모았습니다.`,
      then: n === 1 ? '모은 자료에서 읽어 보세요.' : '모은 자료에서 맨 위 것부터 읽어 보세요.',
      todo: '쓸 만한 오픈소스 읽어 보기', todoLine: `우리 일에 쓸 만한 것을 솔리오가 ${howMany(n)} 모았습니다.`, acts: [open, seen] }];
  }
  if (feature === 'competitors') {
    const r = snap.read, ref = Array.isArray(snap.reads) ? snap.reads[0] : null;
    const unseen = Array.isArray(snap.state?.unseen) && snap.state.unseen.length > 0;
    if (!isObj(r) || typeof ref !== 'string' || !ref || !unseen || !Array.isArray(r.changes) || !r.changes.length) return [];
    const n = r.changes.length;
    return [{ key: `competitors:${SOLIO_SEAT}:read:${ref}`, src: 'competitors', where: '솔리오', since: since(r.readAt),
      say: n === 1 ? '경쟁 가게에서 바뀐 것이 하나 있습니다.' : `경쟁 가게에서 바뀐 것이 ${howMany(n)} 있습니다.`,
      then: '모은 자료에서 바뀐 값을 확인하세요.',
      todo: '경쟁 가게에서 바뀐 것 확인하기', todoLine: `지난번에 읽은 뒤로 바뀐 것이 ${howMany(n)} 있습니다.`, acts: [open, seen] }];
  }
  return [];
}

/* 오늘 화면의 처음 설정 줄(메뉴 정리 2단계 4-2절)이 쓰는 수집기 판의 세 가지. 판을 읽지 못했거나 이 판에 수집이 없으면 null이다.
   off: 꺼져 있거나 동의를 다시 받아야 한다. needed: 보내는 내용이 바뀌어 다시 켜야 한다. noCountry: 켜져 있는데 시장 수요를 볼 나라가 없다 */
export function collectSetup(snap) {
  if (!isObj(snap) || snap.ok === false) return null;
  const engines = Array.isArray(snap.engines) ? snap.engines.filter(isObj) : [];
  // 본체의 consent.needed는 아직 한 번도 켜지 않은 사람에게도 참이다. 「다시」는 전에 동의한 목록이 바뀐 때(CONSENT_CHANGED)만 말한다
  const needed = engines.some(e => e.reason === 'CONSENT_CHANGED');
  return {
    off: snap.on !== true, needed,
    noCountry: snap.on === true && engines.some(e => e.feature === 'market-demand' && e.state === 'blocked' && e.reason === 'NO_COUNTRY'),
    fields: Array.isArray(snap.consent?.fields) ? snap.consent.fields.filter(f => typeof f === 'string') : [],
  };
}
/* 켜기 안내(3-2절). 오늘 화면의 「켜기」가 그 자리에서 펼친다. 다시 켜야 하면 그 까닭 한 줄을 앞에 둔다 */
export function collectConsent(fields, needed = false) {
  return { again: needed ? COLLECT_TEXT.consentAgain : '', head: COLLECT_TEXT.consentHead, listTitle: COLLECT_TEXT.consentList, list: sentLabels(fields),
    market: COLLECT_TEXT.consentMarket, confirm: COLLECT_TEXT.confirm, cancel: COLLECT_TEXT.cancel };
}

/* 본체가 이 구역을 열지 않는 판인지(개발판이 아니면 수집 IPC가 NOT_AVAILABLE이다) */
export const collectHidden = snap => !isObj(snap) ? false : snap.ok === false && ['NOT_AVAILABLE', 'UNAVAILABLE', 'LAUNCHER_ONLY', 'NOT_ALLOWED'].includes(snap.code);

/* 구역 장면.
   snap: 수집기 판(없으면 불러오는 중). feeds: { [feature]: 엔진 판 }. ui: { consentOpen, open: { [feature]: true }, note, noteAt, busy }
   noteAt: 결과 글을 붙일 줄의 source(원문 열기). 그 줄이 보이면 줄 아래(say)에, 아니면 구역 위(note)에 둔다 */
export function collectScene({ snap = null, feeds = {}, ui = {}, now = Date.now() } = {}) {
  if (collectHidden(snap)) return { visible: false };
  const base = { visible: true, title: COLLECT_TEXT.title, sub: COLLECT_TEXT.sub };
  if (!isObj(snap)) return { ...base, state: 'loading', line: COLLECT_TEXT.loading };
  if (snap.ok === false) return { ...base, state: 'error', line: COLLECT_TEXT.failed, retry: COLLECT_TEXT.retry, note: str(ui.note) };
  const on = snap.on === true;
  // 본체의 consent.needed는 처음 켜는 사람에게도 참이라, 「다시 켜야 함」은 엔진 까닭으로만 정한다
  const needed = Array.isArray(snap.engines) && snap.engines.some(e => isObj(e) && e.reason === 'CONSENT_CHANGED');
  const consentOpen = !on && (ui.consentOpen === true || needed);
  const engines = new Map((Array.isArray(snap.engines) ? snap.engines : []).filter(e => isObj(e) && typeof e.feature === 'string').map(e => [e.feature, e]));
  const open = isObj(ui.open) ? ui.open : {};
  const rows = COLLECT_ROWS.map(r => {
    const e = engines.get(r.feature) || { feature: r.feature, state: on ? 'idle' : 'off' };
    const feed = feeds?.[r.feature], got = collectItems(r.feature, feed, now);
    const opened = open[r.feature] === true;
    const shown = got.items.slice(0, opened ? COLLECT_MAX : COLLECT_SHOW).map(i => ({ ...i, url: safeUrl(i.url) }));
    const country = r.feature === 'market-demand' && e.state === 'blocked' && e.reason === 'NO_COUNTRY'
      ? { label: COLLECT_TEXT.country, pick: COLLECT_TEXT.countryPick, save: COLLECT_TEXT.countrySave, options: MARKET_COUNTRIES.map(([name, code]) => ({ code, name })) } : null;
    return {
      feature: r.feature, name: r.name,
      // 꺼져 있으면 줄마다 「꺼져 있습니다」를 되풀이하지 않는다. 머리 한 줄이 말한다
      word: on || e.state !== 'off' ? collectWord(e, r, now) : '',
      tone: e.state === 'failed' ? 'warn' : e.state === 'blocked' ? 'idle' : e.state === 'running' || e.state === 'queued' ? 'run' : 'ok',
      note: str(e.note),
      // 판을 읽지 못한 것과 정말 빈 결과를 가른다(GPT 화면 검수 GC6)
      items: shown, empty: on && !got.total && ['idle', 'queued', 'running', 'waiting'].includes(e.state) ? (isObj(feed) && feed.ok === false ? COLLECT_TEXT.feedFailed : COLLECT_TEXT.empty) : '', unseen: got.unseen,
      more: got.total > COLLECT_SHOW ? { label: opened ? COLLECT_TEXT.less : COLLECT_TEXT.more, open: opened } : null,
      country,
    };
  }).filter(r => on || r.items.length || r.word);
  // 원문 열기의 결과 글은 누른 공고 줄 아래에 둔다. 구역 위에만 서면 아래쪽 공고를 눌렀을 때 까닭이 화면 밖에 남는다(판 2 최종 검수 F2)
  const say = str(ui.note), at = str(ui.noteAt);
  const under = say && at ? rows.flatMap(r => r.items).find(i => i.source === at) : null;
  if (under) under.say = say;
  return {
    ...base, state: 'ready', on, needed,
    line: on ? COLLECT_TEXT.onLine : needed ? COLLECT_TEXT.consentAgain : COLLECT_TEXT.offLine,
    toggle: on ? { label: COLLECT_TEXT.turnOff, act: 'collect-off' } : consentOpen ? null : { label: COLLECT_TEXT.turnOn, act: 'collect-on' },
    consent: consentOpen ? {
      head: COLLECT_TEXT.consentHead, listTitle: COLLECT_TEXT.consentList, list: sentLabels(snap.consent?.fields), market: COLLECT_TEXT.consentMarket,
      confirm: COLLECT_TEXT.confirm, cancel: needed ? null : COLLECT_TEXT.cancel,
    } : null,
    busy: ui.busy === true, note: under ? '' : say, rows,
  };
}
