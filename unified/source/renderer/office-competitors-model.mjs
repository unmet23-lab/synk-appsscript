/* 마케팅부 「경쟁사 조사관」 화면의 한국어 문구와 줄 자료. 위쪽 절반은 본체 문구(desktop/src/office-competitors-model.mjs)를 그대로 옮긴 것이다.
   렌더러는 desktop/src를 읽지 못하므로 같은 글을 여기에 둔다. 두 판이 같은 글을 내는지는 desktop/tests/office-competitors-room.test.mjs가 본다. DOM이 없다 */
import { linkOpenable, linkSameSite } from './source-link-model.mjs';
const days = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
const counts = ['영', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
export const count = n => counts[n] ?? String(n);
export const places = n => (['영', '한', '두', '세', '네'][n] ?? count(n)) + ' 곳';
export const won = n => n > 0 && n % 10000 === 0 ? (n / 10000).toLocaleString('ko-KR') + '만 원' : n.toLocaleString('ko-KR') + '원';

export function particle(word, consonant, vowel) {
  const last = String(word).trim().at(-1) || '', code = last.charCodeAt(0);
  const final = (code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0) || /^[013678]$/u.test(last);
  return word + (final ? consonant : vowel);
}

function labels(change, list) {
  const shop = change.owner === 'own' ? list?.own : list?.rivals?.find(r => r.id === change.owner);
  const page = shop?.pages?.find(p => p.id === change.page);
  return {shop: shop?.name || '경쟁 가게', label: page?.label || '상품'};
}

export function changeSentence(change, list, full = true) {
  const {shop, label} = labels(change, list), {was, now, field} = change;
  if (field === 'posts') return shop + '에 새 글이 ' + count(change.count) + ' 올라왔습니다.';
  const subject = particle(shop, '이', '가') + ' ';
  if (field === 'shipping.freeOver' && now === 0) return subject + '모든 주문을 무료로 보내기 시작했습니다.';
  const name = field === 'price' ? label + ' 값을 ' : field === 'shipping.fee' ? '배송비를 ' : '무료 배송 기준을 ';
  const verb = field === 'shipping.freeOver' ? (now < was ? '낮췄습니다.' : '높였습니다.') :
    (now < was ? '내렸습니다.' : '올렸습니다.');
  return subject + name + (full ? won(was) + '에서 ' + won(now) + '으로 ' : '') + verb;
}

export function statusText(status, department = '마케팅부') {
  return ({
    blocked: '이 사이트가 자동 읽기를 막았습니다', login: '로그인이 필요해 읽지 않았습니다',
    robots: '이 사이트가 자동 읽기를 허락하지 않은 페이지입니다',
    script_only: '화면을 그리는 데 스크립트가 필요한 페이지라 읽지 못했습니다',
    list_page: '상품이 여럿인 페이지입니다. 상품 하나의 페이지 주소를 넣어 주세요',
    too_big: '페이지가 너무 크거나 웹 페이지가 아닙니다', not_html: '페이지가 너무 크거나 웹 페이지가 아닙니다',
    proxy: '이 PC는 프록시를 거쳐 인터넷에 나가 읽지 못합니다', timeout: '15초 안에 열리지 않았습니다',
    error: '페이지를 열지 못했습니다', no_answer: department + ' 직원이 이 페이지에서 값을 찾지 못했습니다'
  })[status] || '';
}

function stage(view) {
  const {read, weekly = view.state?.weekly, task} = view;
  if (view.error === 'BROKEN' || view.code === 'BROKEN' || view.listError || view.broken) return 'broken';
  if (task?.status === 'running') return 'reading';
  if (task?.status === 'queued') return 'queued';
  if (weekly?.reason === 'FEATURE_EXTRA_USAGE' || read?.reason === 'FEATURE_EXTRA_USAGE' &&
      (!weekly?.slot || Date.parse(read.readAt) >= weekly.slot)) return 'extraUsage';
  if (weekly?.state === 'failed') return 'failed';
  if (weekly?.state === 'deferred') {
    if (['UNREAD','RESTART','NATIVE','PROVIDER','FEATURE_AI','FEATURE_TIMEOUT'].includes(weekly.reason)) return 'missed';
    return 'deferred';
  }
  if (!read) return 'start';
  if (read.reason === 'LOGIN' || read.reason === 'LIMIT') return 'providerStopped';
  if (!read.counted) return 'missed';
  if (read.changes?.length) return 'changed';
  if (!read.pages?.some(p => p.status === 'ok')) return 'unread';
  if (!read.pages.some(p => p.baseline)) return 'first';
  return 'same';
}

function scheduledRetry(view) {
  return view.list?.weekly?.on === true &&
    (view.state?.weekly?.state === 'deferred' || view.read?.retryPlanned === true);
}

function confirmedBeforeStop(read, reason, slot) {
  if (!reason || !read?.counted || !read.changes?.length || read.reason !== reason ||
      (slot && !(Date.parse(read.readAt) >= slot))) return '';
  return '읽은 페이지에서 바뀐 항목 ' + read.changes.length + '개를 확인했습니다. ';
}

function timeOf(value, day = true) {
  if (value === undefined || value === null) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const hh = String(date.getHours()).padStart(2, '0'), mm = String(date.getMinutes()).padStart(2, '0');
  return (day ? days[date.getDay()].slice(0, 1) + ' ' : '') + hh + ':' + mm;
}

function deferCopy(weekly, provider) {
  const percent = Number.isFinite(weekly.percent) ? weekly.percent + '%' : null;
  const time = timeOf(weekly.until, false), day = new Date(weekly.until);
  const at = time ? days[day.getDay()] + ' ' + time : '';
  switch (weekly.reason) {
    case 'LOW_WEEKLY': case 'LIMIT':
      return [percent ? '구독이 ' + percent + ' 남아 이번 주 읽기를 미뤘습니다' : '이번 주 구독을 다 써서 읽기를 미뤘습니다',
        (percent ? '구독이 ' + percent + ' 남았습니다. ' : '') + (at ? at + '에 다시 차면 읽습니다.' : '구독이 다시 차면 읽습니다.')];
    case 'LOW_SESSION': case 'LOW_WINDOW': case 'LOW_5H': case 'LOW_FIVE_HOUR':
      return ['구독의 5시간 몫이 ' + (percent || '조금') + ' 남아 미뤘습니다', time ? time + '에 다시 봅니다.' : '다음 읽기 때 다시 봅니다.'];
    case 'NO_CLI': case 'LOGIN':
      return [(provider === 'codex' ? 'Codex' : 'Claude Code') + '에 로그인하면 읽습니다', '로그인한 뒤 지금 읽기를 눌러 주세요.'];
    case 'PROXY': return [statusText('proxy'), '이 PC의 인터넷 연결을 확인해 주세요.'];
    case 'UNKNOWN': return ['구독 남은 양을 몰라 미뤘습니다', '구독 방에서 계정을 이으면 읽습니다.'];
    case 'FEATURE_FENCE': return ['직원의 실행 설정을 확인할 수 없어 읽기를 미뤘습니다', '안전하게 실행할 수 있는지 30분 뒤에 다시 확인합니다.'];
    default: return ['이번 주 읽기를 미뤘습니다', '다음 읽기 때 다시 확인합니다.'];
  }
}

function shortKind(change) {
  return change.field === 'price' ? '값' : change.field === 'posts' ? '새 글' : '배송';
}

function ownValue(view, change) {
  if (change.field === 'posts') return '';
  const rows = (view.read?.pages || []).filter(p => p.owner === 'own' && p.status === 'ok');
  if (change.field === 'price') {
    const row = rows.find(p => Number.isFinite(p.fields?.price?.value));
    if (!row) return '';
    return won(row.fields.price.value);
  }
  const row = rows.find(p => p.fields?.shipping?.[change.field.split('.')[1]] !== undefined);
  const shipping = row?.fields?.shipping;
  if (!shipping) return '';
  if (change.field === 'shipping.fee') return '배송비가 ' + won(shipping.fee);
  return shipping.freeOver === 0 ? '모든 주문이 무료' : won(shipping.freeOver) + ' 이상 무료';
}

export function line(view) {
  const n = view.list?.rivals?.length || 0, at = timeOf(view.read?.readAt), seenAt = at ? at + ' 읽음' : '';
  const weekly = view.state?.weekly || {}, changes = view.read?.changes || [], current = stage(view);
  switch (current) {
    case 'broken': return {text: '목록 파일을 읽지 못했습니다', when: ''};
    case 'start': return {text: '경쟁 가게 주소를 넣으면 매주 다시 읽고 바뀐 것만 알려 드립니다', when: '시작'};
    case 'first': return {text: '처음 읽었습니다. 다음부터 바뀐 것만 알려 드립니다', when: seenAt};
    case 'reading': {
      const p = view.progress || view.task?.progress || {};
      const counts = p.total ? ' ' + (p.current || p.index || 0) + '/' + p.total : '';
      return {text: places(n) + '을 읽고 있습니다', when: '읽는 중' + counts};
    }
    case 'queued': return {text: '자리가 비면 읽습니다', when: '기다림'};
    case 'extraUsage': return {text: confirmedBeforeStop(view.read, 'FEATURE_EXTRA_USAGE', weekly.slot) +
      'Claude 설정에서 추가 사용량을 끄면 읽을 수 있습니다', when: '지금 읽기'};
    case 'providerStopped': return {text: confirmedBeforeStop(view.read, view.read.reason) +
      (view.read.reason === 'LOGIN' ? deferCopy({reason:'LOGIN'},view.provider)[0] :
        '구독 한도에 닿아 읽기를 멈췄습니다'), when: ''};
    case 'changed': return {text: changes.length === 1 ? changeSentence(changes[0], view.list, false).slice(0, -1) :
      '바뀐 것이 ' + count(changes.length) + '입니다. ' + changes.map(c => labels(c, view.list).shop + ' ' + shortKind(c)).join(', '), when: seenAt};
    case 'deferred': return {text: confirmedBeforeStop(view.read, weekly.reason, weekly.slot) + deferCopy(weekly, view.provider)[0],
      when: timeOf(weekly.until) ? timeOf(weekly.until) + ' 다시' : ''};
    case 'missed': return {text: '이번에는 페이지를 읽지 못했습니다', when: scheduledRetry(view) ? '30분 뒤 다시' : '지금 읽기'};
    case 'unread': return {text: '등록한 페이지를 읽지 못했습니다', when: seenAt};
    case 'failed': return {text: ['WRITE', 'STORAGE', 'STORAGE_FULL'].includes(weekly.reason) ? '결과를 저장하지 못했습니다' : '이번 주에는 읽지 못했습니다', when: '지금 읽기'};
    default: {
      const rows=view.read.pages || [];
      const all=n>0 && view.list.rivals.every(r=>r.pages?.length && r.pages.every(p=>
        rows.some(row=>row.page===p.id && row.owner===r.id && row.status==='ok' && row.baseline && !row.partialComparison)));
      return {text:(view.read.summary || (all ? places(n)+' 모두 지난번과 같습니다' : '읽은 페이지에서 바뀐 값을 찾지 못했습니다')).replace(/\.$/u,''),when:seenAt};
    }
  }
}

export function headline(view) {
  const {list = {}, read} = view, weekly = list.weekly || {}, current = stage(view);
  const n = places(list.rivals?.length || 0), dept = view.departmentName || '마케팅부';
  const at = days[weekly.day] + ' ' + String(weekly.hour).padStart(2, '0') + ':00';
  switch (current) {
    case 'start': return ['경쟁 가게의 주소를 넣어 주세요.', '값, 배송 조건, 새 글 제목을 매주 다시 읽고 바뀐 것만 알려 드립니다.'];
    case 'reading': return [particle(dept, '이', '가') + ' ' + n + (read ? '을 다시 읽고 있습니다.' : '을 처음 읽고 있습니다.'), '오른쪽에서 어느 페이지까지 읽었는지 보입니다.'];
    case 'first': return [n + (list.own?.pages?.length ? '과 우리 가게' : '') + '의 지금 값을 적어 두었습니다.',
      weekly.on ? at + '부터 바뀐 것만 알려 드립니다.' : '매주 읽기를 켜면 다음 주부터 바뀐 것만 알려 드립니다.'];
    case 'extraUsage': return [confirmedBeforeStop(read, 'FEATURE_EXTRA_USAGE', view.state?.weekly?.slot) +
      'Claude의 추가 사용량이 켜져 있어 읽기를 멈췄습니다.', 'Claude 설정에서 추가 사용량을 끈 뒤 지금 읽기를 눌러 주세요.'];
    case 'providerStopped': return [line(view).text + '.', read.reason === 'LOGIN' ? '로그인한 뒤 지금 읽기를 눌러 주세요.' :
      '구독이 다시 차면 읽을 수 있습니다.'];
    case 'deferred': return [confirmedBeforeStop(read, view.state.weekly.reason, view.state.weekly.slot) +
      '이번 주 읽기를 미뤘습니다.', deferCopy(view.state.weekly, view.provider)[1]];
    case 'failed': return [line(view).text + '.', ['WRITE', 'STORAGE', 'STORAGE_FULL'].includes(view.state.weekly.reason) ?
      '저장 공간을 확인한 뒤 지금 읽기로 다시 할 수 있습니다.' : (view.state.weekly.tries >= 3 ? '세 번 읽어 보았지만 페이지가 열리지 않았습니다. ' : '') + '지금 읽기로 다시 할 수 있습니다.'];
    case 'changed': {
      const [one, two] = read.changes, own = ownValue(view, one);
      const second = two ? changeSentence(two, list, false) : (own ? '우리 가게는 ' + own + '입니다. ' : '') + '대응을 ' + dept + '에 맡길 수 있습니다.';
      return [changeSentence(one, list, false), second];
    }
    case 'same': return [line(view).text + '.', weekly.on ? '다음 읽기는 ' + at + '입니다.' : '매주 읽기는 꺼져 있습니다.'];
    case 'missed': return ['이번에는 페이지를 읽지 못했습니다.', scheduledRetry(view) ? '30분 뒤에 다시 읽습니다.' : '지금 읽기를 눌러 다시 읽을 수 있습니다.'];
    default: return [line(view).text + '.', ''];
  }
}

/* ── 아래는 렌더러에만 있는 줄 자료(검정 방 정본, 조사관_경쟁사 화면 연결 12-03) ── */
export const COMPETITORS_FEATURE = 'competitors';
/* 본체(office-feature-competitors.cjs attach)와 같은 조건: 이름이 「마케팅부」인 부서. 한 번 쓴 부서는 tasking.used가 줄을 남긴다 */
export const attachesCompetitors = dept => String(dept?.name || '') === '마케팅부';
export const competitorsStage = view => stage(view || {});
export const competitorsOwnValue = (view, change) => ownValue(view || {}, change || {});

export const CMP_CODE_SAY = Object.freeze({
  EMPTY: '경쟁 가게 주소를 하나 이상 넣어 주세요.', DUPLICATE: '이미 넣은 주소입니다.', LIMIT: '더 넣을 수 없습니다. 경쟁 가게는 다섯 곳, 가게마다 페이지 셋까지입니다.',
  BUSY: '이미 읽고 있습니다. 끝나면 다시 눌러 주세요.', NO_PLAN: '사업계획서를 먼저 넣어 주세요. 계획서에 적힌 경쟁사 주소를 찾아 드립니다.',
  NOT_FOUND: '그 항목을 찾지 못했습니다. 화면을 다시 읽었습니다.', AUTH_CHANGED: '계정이 바뀌어 멈췄습니다.', NOT_ALLOWED: '이 계정에서는 쓸 수 없습니다.',
  NOT_AVAILABLE: '이 판에서는 쓸 수 없습니다.', VALUE: '적은 값을 확인해 주세요.', BROKEN: '목록 파일을 읽지 못했습니다.',
  DRAFT_STALE: '그사이 사업계획서나 목록이 바뀌었습니다. 새로 찾은 경쟁사를 다시 확인해 주세요.',
  SECRET_DETECTED: '비밀번호나 로그인 키로 보이는 주소나 글자가 있어 저장하지 않았습니다. 그 부분을 지운 뒤 다시 해 주세요.',
  // 원문 열기(본체가 등록한 가게 페이지의 사이트인지 보고 기본 브라우저로 연다)
  OFF_SOURCE: '이 페이지는 열지 않았습니다. 앱에서는 https로 시작하는 일반 웹 주소만 브라우저로 엽니다.', OPEN_FAILED: '원문을 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
});
/* 조사 깊이 1 · 2 · 3단계(본체 LEVELS와 같은 이름). use는 AI 한도를 얼마나 쓰는지 한마디다 */
export const CMP_LEVELS = Object.freeze([
  Object.freeze({ level: 1, name: '빠른 확인', description: '가벼운 모델로 가격과 공지 변동을 빠르게 훑습니다.', use: 'AI 한도를 가장 아껴 씁니다.' }),
  Object.freeze({ level: 2, name: '표준 비교', description: '부서의 기본 모델로 가격, 배송 조건, 새 글을 비교합니다.', use: 'AI 한도를 균형 있게 씁니다.' }),
  Object.freeze({ level: 3, name: '심층 분석', description: '가장 깊은 모델로 변동을 꼼꼼히 읽고, 대응을 부탁할 때 전략의 근거까지 정리하게 합니다.', use: 'AI 한도를 가장 넉넉히 씁니다.' }),
]);
export function cmpLevels(snap) {
  const given = Array.isArray(snap?.levels) ? snap.levels : [];
  return CMP_LEVELS.map(l => {
    const g = given.find(x => x?.level === l.level), name = typeof g?.name === 'string' && g.name ? g.name : l.name;
    return { level: l.level, label: `${l.level}단계 ${name}`, desc: `${typeof g?.description === 'string' && g.description ? g.description : l.description} ${l.use}` };
  });
}
/* 자동 확인 주기. 새 판은 schedule을, 옛 판은 weekly만 준다 */
export function cmpSchedule(snap) {
  const w = { on: false, day: 1, hour: 9, ...(snap?.list?.weekly || {}) }, s = snap?.schedule;
  const ok = s && typeof s === 'object' && Number.isInteger(s.intervalDays) && s.intervalDays >= 1 && s.intervalDays <= 30;
  return { on: ok ? s.on === true : w.on === true, intervalDays: ok ? s.intervalDays : 7, hour: ok && Number.isInteger(s.hour) ? s.hour : w.hour, day: w.day };
}
export const cmpCycleOf = days => (days === 3 ? 'three' : days === 1 ? 'daily' : days === 7 ? 'weekly' : 'custom');
const clock = h => String(h).padStart(2, '0') + ':00';
export function cmpWhen({ intervalDays, hour, day }) {
  return (intervalDays === 7 ? `매주 ${days[day] || '월요일'}` : intervalDays === 1 ? '매일' : `${intervalDays}일마다`) + ' ' + clock(hour);
}
/* 매주가 아닌 주기에서는 본체 문구의 「매주」 · 요일을 지금 주기로 바꿔 말한다 */
function cmpCycleSay(view, say) {
  const s = cmpSchedule(view), now = stage(view);
  if (s.intervalDays === 7) return say;
  if (now === 'first') return [say[0], s.on ? `${cmpWhen(s)}에 읽고 바뀐 것만 알려 드립니다.` : '자동 확인을 켜면 다음부터 바뀐 것만 알려 드립니다.'];
  if (now === 'same') return [say[0], s.on ? `자동 확인은 ${cmpWhen(s)}입니다.` : '자동 확인은 꺼져 있습니다.'];
  if (now === 'start') return [say[0], '값, 배송 조건, 새 글 제목을 다시 읽고 바뀐 것만 알려 드립니다.'];
  return say.map(t => t.replace(/이번 주 읽기/g, '이번 읽기').replace(/이번 주에는/g, '이번에는'));
}
/* 첫 읽기 요약(B2-P2-4): 읽지 못한 가게를 읽은 것으로 세지 않는다. 페이지가 있는 가게마다 하나라도 읽었으면 적어 둔 것으로 친다 */
export function cmpFirstSummary(view) {
  const list = view?.list || {}, pages = Array.isArray(view?.read?.pages) ? view.read.pages : [];
  const shops = [...(list.own?.pages?.length ? [{ ...list.own, id: 'own' }] : []), ...(Array.isArray(list.rivals) ? list.rivals : []).filter(r => r.pages?.length)];
  const ok = shops.filter(s => pages.some(p => p.owner === s.id && p.status === 'ok')).length, miss = shops.length - ok;
  return { total: shops.length, ok, miss };
}
/* 화면 제목. 본체 문구(headline)를 쓰되, 첫 읽기는 읽은 가게와 확인하지 못한 가게를 나누어 말한다 */
export function cmpHeadline(view) {
  const say = cmpCycleSay(view, headline(view));
  if (stage(view) !== 'first') return say;
  const { total, ok, miss } = cmpFirstSummary(view);
  if (!miss || !total) return say;
  const first = ok ? `${total}곳 중 ${ok}곳의 지금 값을 적어 두었고 ${miss}곳은 확인하지 못했습니다.` : `${total}곳 모두 이번에는 확인하지 못했습니다.`;
  return [first, '전체 가게에서 읽지 못한 이유를 보고, 지금 읽기로 다시 읽을 수 있습니다.'];
}
/* 바뀐 항목의 안정 열쇠(B2-P1-6): 읽은 때 · 가게 · 페이지 · 항목 · 첫 글 주소나 제목. 배열 차례가 바뀌어도 같은 항목은 같은 열쇠다 */
export function cmpChangeKey(readAt, c) {
  const first = Array.isArray(c?.items) && c.items[0] ? String(c.items[0].url || c.items[0].id || c.items[0].title || '').slice(0, 120) : '';
  return ['c', String(readAt || ''), String(c?.owner || ''), String(c?.page || ''), String(c?.field || ''), first].join('|');
}
export const cmpCodeSay = code => (code && Object.hasOwn(CMP_CODE_SAY, code) ? CMP_CODE_SAY[code] : '하지 못했습니다. 잠시 뒤 다시 해 주세요.');

const FIELD_WORD = Object.freeze({ price: '값', 'price.value': '값', 'shipping.fee': '배송비', 'shipping.freeOver': '무료 배송 기준', posts: '새 글' });
export const cmpFieldWord = field => FIELD_WORD[field] || '바뀐 값';
/* 부서 줄의 기능 줄(업무 하나로 정한다. 사업계획서 · 오픈소스와 같은 꼴) */
export function cmpTaskLine(task) {
  if (!task) return { line: '경쟁 가게의 값과 새 글을 매주 읽고 바뀐 것만 알려 드립니다', when: '시작' };
  if (task.status === 'queued') return { line: '자리가 비면 읽습니다', when: '기다림' };
  if (task.status === 'running') return { line: '경쟁 가게를 읽는 중입니다', when: '읽는 중' };
  if (task.status === 'completed') return { line: String(task.answer || '').split(/(?<=\.)\s/)[0].replace(/\.$/, '') || '읽기를 마쳤습니다', when: '열어 보기', alert: !!task.featureAlert };
  if (task.reason === 'LOGIN') return { line: '로그인하면 읽습니다', when: '로그인 필요' };
  if (task.reason === 'LIMIT') return { line: '구독을 다 써서 다시 찰 때 읽습니다', when: '구독 한도' };
  return { line: '이번에는 읽지 못했습니다', when: '열어 보기' };
}

const pageOf = (list, owner, page) => {
  const shop = owner === 'own' ? list?.own : list?.rivals?.find(r => r.id === owner);
  return { shop, page: shop?.pages?.find(p => p.id === page) || null };
};
/* 「바뀐 것」 목록: 마지막 읽기의 바뀐 항목마다 한 줄. 지난 값 · 지금 값 · 근거 문구 · 원문 주소를 붙인다 */
export function cmpChangeItems(view) {
  const list = view?.list || {}, changes = Array.isArray(view?.read?.changes) ? view.read.changes : [];
  const used = new Set();
  return changes.map((c, index) => {
    const { shop, page } = pageOf(list, c.owner, c.page);
    let key = cmpChangeKey(view.read.readAt, c);
    if (used.has(key)) key += '|' + index;
    used.add(key);
    const money = c.field !== 'posts' && Number.isSafeInteger(c.was) && Number.isSafeInteger(c.now);
    const read = (view.read.pages || []).find(p => p.page === c.page && p.owner === c.owner);
    return { key, index, shop: shop?.name || '경쟁 가게', label: page?.label || '페이지', field: c.field, kind: cmpFieldWord(c.field),
      sentence: changeSentence(c, list, true), short: changeSentence(c, list, false),
      was: money ? won(c.was) : '', now: money ? won(c.now) : '', down: money ? c.now < c.was : null,
      posts: c.field === 'posts' ? (Array.isArray(c.items) ? c.items : []).slice(0, 3).map(p => String(p?.title || '').slice(0, 120)).filter(Boolean) : [],
      count: c.field === 'posts' ? c.count || 0 : 0,
      own: competitorsOwnValue(view, c), quote: typeof c.quote === 'string' ? c.quote.slice(0, 400) : '',
      url: read?.finalUrl || page?.url || '',
      // 원문 열기 단추: 목록에 남은 페이지이고, 본체 open이 고를 주소가 본체가 여는 꼴일 때만 선다
      canOpen: !!page && linkOpenable(cmpOpenUrl(read?.finalUrl, page?.url)) };
  });
}
/* 본체 open이 바뀐 것의 원문으로 고르는 주소(office-feature-competitors.cjs openTarget과 같은 규칙).
   마지막 주소(finalUrl)가 등록한 페이지와 같은 사이트이고 본체가 여는 꼴(source-link-model.mjs)이면 그것을, 아니면 등록한 주소를 연다 */
const cmpOpenUrl = (seen, url) => (linkOpenable(seen) && linkSameSite(seen, url) ? seen : url);
/* 「전체 가게」 목록: 우리 가게와 경쟁 가게마다 한 줄. 페이지마다 마지막 읽기 상태 */
export function cmpShopItems(view) {
  const list = view?.list || {}, pages = Array.isArray(view?.read?.pages) ? view.read.pages : [];
  const shops = [...(list.own ? [{ ...list.own, id: 'own', own: true }] : []), ...(Array.isArray(list.rivals) ? list.rivals : [])];
  return shops.map(s => ({ key: 's:' + s.id, owner: s.id, own: !!s.own, name: s.name || (s.own ? '우리 가게' : '경쟁 가게'),
    pages: (s.pages || []).map(p => {
      const r = pages.find(x => x.page === p.id && x.owner === s.id);
      const price = r?.status === 'ok' && Number.isFinite(r.fields?.price?.value) ? won(r.fields.price.value) : '';
      return { id: p.id, label: p.label || '페이지', url: p.url || '', canOpen: linkOpenable(p.url), ok: r?.status === 'ok', price,
        status: !r ? '아직 읽지 않았습니다' : r.status === 'ok' ? (price ? '지금 ' + price : '읽었습니다') : r.reason === 'SECRET_DETECTED' ? '비밀번호나 로그인 키로 보이는 글자가 있어 읽지 않았습니다' : statusText(r.status, view?.departmentName || '마케팅부') };
    }) }));
}
/* 「한 번에 처리」 카드(첫 화면). 바뀐 것을 아직 보지 않았거나 목록이 깨졌을 때 선다 */
export function competitorsTodoItems(snap, now = Date.now()) {
  if (!snap || snap.ok === false || typeof snap.departmentId !== 'string' || !snap.departmentId) return [];
  const dept = snap.departmentId, base = COMPETITORS_FEATURE + ':' + dept + ':';
  const open = label => ({ id: 'open', label, kind: 'go', run: { prog: 'office', office: { act: 'feature-open', key: 'd:' + dept, arg: COMPETITORS_FEATURE } } });
  if (snap.broken) return [{ key: base + 'broken', src: COMPETITORS_FEATURE, where: '경쟁사', since: null, say: '경쟁사 목록 파일을 읽지 못했습니다.', then: '경쟁사 화면에서 확인해 주세요.',
    todo: '경쟁사 목록 파일 확인하기', todoLine: '목록 파일을 읽지 못했습니다. 경쟁사 화면에서 확인해 주세요.', acts: [open('경쟁사에서 보기')] }];
  const r = snap.read, ref = Array.isArray(snap.reads) ? snap.reads[0] : null;
  const unseen = Array.isArray(snap.state?.unseen) && snap.state.unseen.length > 0;
  if (!r || !ref || !unseen || !Array.isArray(r.changes) || !r.changes.length) return [];
  const at = Date.parse(r.readAt), n = r.changes.length;
  return [{ key: base + 'read:' + ref, src: COMPETITORS_FEATURE, where: '경쟁사', since: Number.isFinite(at) && at <= now ? at : null,
    say: n === 1 ? changeSentence(r.changes[0], snap.list, false) : '경쟁 가게에서 바뀐 것이 ' + count(n) + ' 있습니다.',
    then: '바뀐 값을 보고 대응을 마케팅부에 맡길 수 있습니다.',
    todo: '경쟁 가게에서 바뀐 것 확인하기', todoLine: (n === 1 ? changeSentence(r.changes[0], snap.list, false) : '지난번에 읽은 뒤로 바뀐 것이 ' + (counts[n] ?? n + '개') + ' 있습니다.') + ' 대응은 마케팅부에 맡길 수 있습니다.', acts: [open('경쟁사에서 보기'), { id: 'done', label: '봤어요', kind: 'mark' }] }];
}
