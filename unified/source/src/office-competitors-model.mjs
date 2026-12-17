// Pure Korean copy for the competitors feature. This module has no desktop or DOM dependencies.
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
