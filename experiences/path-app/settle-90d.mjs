// PATH 정착 동행 「입국 첫 90일」의 자료와 셈. 순수 자료만 둔다: 창 · DOM을 쓰지 않는다(저장소는 넘겨받는다).
// 입국일에서 날을 세기만 한다. 누구에게 어떤 절차가 필요한지는 판정하지 않는다.
import { GUEST_OWNER, ARRIVAL_ORIGIN, isDay, addDays, daysLeft, ownerOf, cleanText } from './settle-shape.mjs';

export const ARRIVAL_KEY = 'synk-path-arrival-v1';
export const ARRIVAL_VERSION = 1;
export const ARRIVAL_CHECKED = '2026-12-04';
/** 표시 기준(규칙이 아니다): 이 날 수 안으로 다가오면 「곧」으로 보인다. */
export const ARRIVAL_URGENT_DAYS = 14;
/** 받는 입국일 범위(오늘에서 앞뒤로 며칠). 잘못 넣은 해를 막는 울타리다. */
export const ARRIVAL_PAST_DAYS = 365 * 2;
export const ARRIVAL_FUTURE_DAYS = 365;

const HIKOREA = { ko: '하이코리아', en: 'HiKorea', url: 'https://www.hikorea.go.kr/' };
const STUDY = { ko: 'Study in Korea', en: 'Study in Korea', url: 'https://www.studyinkorea.go.kr/' };
const NHIS = { ko: '국민건강보험공단', en: 'National Health Insurance Service', url: 'https://www.nhis.or.kr/' };
const TOPIK = { ko: '한국어능력시험(TOPIK)', en: 'TOPIK (Test of Proficiency in Korean)', url: 'https://www.topik.go.kr/' };

// kind: legal = 법에 기한이 있는 절차, advice = 앱이 권하는 때, check = 본인 상황을 확인할 일, event = 일이 생긴 날부터 세는 의무. offset: 입국일에서 며칠 뒤(null이면 입국일로 세지 않는다).
const deepFreeze = (v) => { if (v && typeof v === 'object') { Object.values(v).forEach(deepFreeze); Object.freeze(v); } return v; };
export const ARRIVAL_MILESTONES = deepFreeze([
  { id: 'sim-bank-prep', kind: 'advice', offset: 7, title: { ko: '유심 개통과 사는 곳 서류 챙기기', en: 'Get a SIM and proof of address' },
    prep: { ko: '여권, 거주지 계약서나 기숙사 확인서', en: 'Passport, plus a lease or dormitory certificate' },
    note: { ko: '휴대폰 번호와 사는 곳 서류는 뒤의 절차에서 자주 쓰여요.', en: 'You will often need a phone number and proof of address for the next steps.' }, source: STUDY },
  { id: 'address-report', kind: 'event', offset: null, when: { ko: '이사한 날부터 15일 이내', en: 'Within 15 days of moving' }, title: { ko: '이사하면 체류지 변경 신고하기', en: 'Report your new address after you move' },
    prep: { ko: '여권, 외국인등록증(있으면), 새 거주지 계약서', en: 'Passport, residence card if you have one, and the new lease' },
    note: { ko: '입국일로 세지 않아요. 외국인등록을 한 뒤 새 주소로 이사하면 그날부터 15일 이내에 신고해요(출입국관리법 제36조). 14일로 적은 안내도 있으니 서둘러 신고하세요. 이사해서 신고를 마쳤으면 완료로 표시하세요.', en: 'This does not count from entry. If you move after registering, report your new address within 15 days of moving (Immigration Act, Article 36). Some guides say 14 days, so report early. Mark it done once you have reported a move.' }, source: HIKOREA },
  { id: 'bank-account', kind: 'advice', offset: 21, title: { ko: '한국 은행 계좌 만들기', en: 'Open a Korean bank account' },
    prep: { ko: '여권, 재학증명서, 외국인등록증(나온 뒤)', en: 'Passport, enrollment certificate, residence card once issued' },
    note: { ko: '처음에는 이체 한도가 낮을 수 있어요. 외국인등록증이 나오면 은행에 한도 해제 조건을 물어보세요.', en: 'Your transfer limit may be low at first. Once you have your residence card, ask the bank how to raise it.' }, source: STUDY },
  { id: 'arc-apply', kind: 'legal', offset: 90, title: { ko: '외국인등록증 신청하기 (90일 넘게 머물 때)', en: 'Apply for a residence card (stays over 90 days)' },
    prep: { ko: '여권, 사진, 신청서, 재학증명서, 사는 곳 서류', en: 'Passport, photo, application form, enrollment certificate and proof of address' },
    note: { ko: '90일을 넘게 머문다면 입국일부터 90일 안에 신청해야 해요(출입국관리법 제31조). 다만 입국 뒤 체류자격 변경·부여 허가를 받아 90일을 넘겨 머무는 경우는 허가를 받는 때 등록해요. 90일 이하로 머물면 대상이 아니에요. 방문예약 자리가 늦게 날 수 있으니 하이코리아에서 먼저 예약하세요.', en: 'If you stay over 90 days, apply within 90 days of entry (Immigration Act Art. 31). If you receive permission to change or be granted a stay status over 90 days after entry, register when that permission is granted. Stays of 90 days or less do not require it. Visit slots can fill up, so book early on HiKorea.' }, source: HIKOREA },
  { id: 'nhis-check', kind: 'check', offset: null, refMonths: 6, title: { ko: '국민건강보험 가입 확인하기', en: 'Check your health insurance enrollment' },
    prep: { ko: '외국인등록증, 공단에서 온 안내문', en: 'Residence card and any notice from the NHIS' },
    note: { ko: '처음 입국한 유학(D-2)과 초·중·고 유학(D-4-3)은 외국인등록일부터 따로 신청하지 않아도 자동으로 가입돼요. 어학연수(D-4) 등 그 밖의 장기체류는 입국 뒤 6개월이 지나면 가입돼요. 내 경우는 공단에서 확인하세요.', en: 'On first entry, degree students (D-2) and school students (D-4-3) are enrolled automatically from their residence card registration date, with no separate application. Language study (D-4) and other long stays are enrolled after six months. Confirm your own case with the NHIS.' }, source: NHIS },
  { id: 'part-time-permit', kind: 'check', offset: null, title: { ko: '일하기 전에 시간제 취업 허가 받기', en: 'Get a part-time work permit before working' },
    prep: { ko: '근로계약서, 학교 확인서, 한국어 성적', en: 'Work contract, school confirmation and Korean score' },
    note: { ko: '어학연수(D-4)는 6개월이 지난 뒤 신청할 수 있고, 유학(D-2)도 허가를 받은 뒤에 시작해요.', en: 'Language students (D-4) can apply after six months. Degree students (D-2) also need the permit before starting.' }, source: HIKOREA },
  { id: 'topik-validity', kind: 'check', offset: null, title: { ko: '한국어능력시험(TOPIK) 성적 유효기간 확인하기', en: 'Check your TOPIK (Korean test) score validity' },
    prep: { ko: '성적증명서의 발표일과 유효기간', en: 'Result date and validity on your score report' },
    note: { ko: '성적은 발표일부터 2년 동안 유효해요. 졸업과 비자에 쓸 때까지 남는지 보세요.', en: 'Scores are valid for two years from the result date. Check that yours lasts until graduation or your visa application.' }, source: TOPIK }
].map((m) => ({ ...m, checkedAt: '2026-12-04' })));
const IDS = ARRIVAL_MILESTONES.map((m) => m.id);

/** 화면의 묶음 셋(보이는 순서). */
export const ARRIVAL_GROUPS = deepFreeze([
  { id: 'legal', ids: ['arc-apply', 'address-report'], ko: '법정 기한과 신고', en: 'Legal deadlines and reports' },
  { id: 'life', ids: ['sim-bank-prep', 'bank-account', 'nhis-check'], ko: '도착 뒤 생활 준비', en: 'Settling in' },
  { id: 'study', ids: ['part-time-permit', 'topik-validity'], ko: '학업과 취업 확인', en: 'Study and work checks' }
]);

/** 달력으로 n달 뒤(음수면 앞). 그 달에 없는 날이면 말일로 맞춘다. */
export function addCalendarMonths(day, n) {
  if (!isDay(day) || !Number.isInteger(n)) throw new RangeError('day');
  const [y, m, d] = day.split('-').map(Number), last = new Date(Date.UTC(y, m + n, 0));
  last.setUTCDate(Math.min(d, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}
export const subCalendarMonths = (day, n) => addCalendarMonths(day, -n);

export const arrivalInRange = (day, today) => isDay(day) && isDay(today) && daysLeft(day, today) >= -ARRIVAL_PAST_DAYS && daysLeft(day, today) <= ARRIVAL_FUTURE_DAYS;

/** 입국일에서 항목마다 목표일과 남은 날을 센다. 입국일이 없거나 없는 날이면 valid가 false이고 모든 날짜가 비어 있다. */
export function createArrivalPlan({ arrivalDate = null, completedIds = [], today } = {}) {
  if (!isDay(today)) throw new RangeError('today');
  const valid = isDay(arrivalDate), done = new Set(Array.isArray(completedIds) ? completedIds : []);
  const items = ARRIVAL_MILESTONES.map((m) => {
    const dueDate = valid && m.offset !== null ? addDays(arrivalDate, m.offset) : null;
    const left = dueDate ? daysLeft(dueDate, today) : null;
    const status = done.has(m.id) ? 'done' : !dueDate ? 'unscheduled' : left < 0 ? 'overdue' : left <= ARRIVAL_URGENT_DAYS ? 'urgent' : 'upcoming';
    return { ...m, dueDate, refDate: valid && m.refMonths ? addCalendarMonths(arrivalDate, m.refMonths) : null, daysLeft: left, status, done: done.has(m.id) };
  });
  const nextLegal = items.filter((i) => i.kind === 'legal' && !i.done && i.dueDate).sort((a, b) => a.daysLeft - b.daysLeft)[0] ?? null;
  return { valid, error: arrivalDate && !valid ? 'arrivalDate' : null, arrivalDate: valid ? arrivalDate : null, today, items, doneCount: items.filter((i) => i.done).length, totalCount: items.length, nextLegal };
}

export const createArrival = () => ({ v: ARRIVAL_VERSION, arrivalDate: null, done: [] });
/** 저장값을 고쳐 읽는다. 틀린 칸은 비우고 던지지 않는다. */
export function normalizeArrival(raw) {
  const out = createArrival();
  if (raw === null || typeof raw !== 'object' || raw.v !== ARRIVAL_VERSION) return out;
  if (isDay(raw.arrivalDate)) out.arrivalDate = raw.arrivalDate;
  if (Array.isArray(raw.done)) out.done = IDS.filter((id) => raw.done.includes(id));
  return out;
}
export const isEmptyArrival = (a) => { const n = normalizeArrival(a); return n.arrivalDate === null && n.done.length === 0; };
export function setArrivalDate(a, day, today) {
  if (!(day === null || arrivalInRange(day, today))) throw new RangeError('day');
  return { ...normalizeArrival(a), arrivalDate: day };
}
export function toggleArrival(a, id) {
  if (!IDS.includes(id)) throw new RangeError('id');
  const n = normalizeArrival(a);
  return normalizeArrival({ ...n, done: n.done.includes(id) ? n.done.filter((x) => x !== id) : [...n.done, id] });
}
/** 이 화면이 넣은 할 일. 표시(origin · itemId)로만 찾는다: 제목이 같아도 사용자가 직접 적은 것은 아니다. */
export function arrivalTaskOwn(item, tasks) {
  const own = tasks.filter((t) => t.origin === ARRIVAL_ORIGIN && t.itemId === item.id);
  return (item.dueDate && own.find((t) => t.day === item.dueDate)) || own.find((t) => !t.done) || own[0] || null;
}
/** 사용자가 직접 적은 같은 제목의 할 일(두 말을 다 견준다). 날짜까지 같은 것, 안 끝낸 것이 먼저다. */
export function arrivalTaskUser(item, tasks) {
  const same = tasks.filter((t) => t.origin !== ARRIVAL_ORIGIN && (t.text === cleanText(item.title.ko) || t.text === cleanText(item.title.en)));
  return (item.dueDate && same.find((t) => t.day === item.dueDate)) || same.find((t) => !t.done) || same[0] || null;
}
/**
 * 할 일 단추가 할 일. add: 넣는다, in: 이미 있다, update: 이 화면이 넣은 할 일(task)의 날짜를 맞춘다.
 * clash: 사용자가 직접 적은 같은 제목의 할 일이 다른 날짜에 있다. 그 할 일은 두고 새로 넣는다.
 * 계산한 날이 없는 항목은 견줄 날짜가 없어 update와 clash가 되지 않는다.
 */
export function arrivalTaskState(item, tasks) {
  const own = arrivalTaskOwn(item, tasks);
  if (own) return { act: item.dueDate && own.day !== item.dueDate ? 'update' : 'in', task: own, clash: false };
  const user = arrivalTaskUser(item, tasks);
  if (!user) return { act: 'add', task: null, clash: false };
  return item.dueDate && user.day !== item.dueDate ? { act: 'add', task: user, clash: true } : { act: 'in', task: user, clash: false };
}

/** 탭 저장소. createSettleStore와 같은 규칙: 주인(손님 또는 계정 ID)을 함께 적고, 주인 표시가 깨졌으면 값을 버린다. */
export function createArrivalChecklistStore(storage) {
  let value = createArrival(), persisted = true, owner = GUEST_OWNER;
  try {
    const raw = storage.getItem(ARRIVAL_KEY);
    if (raw) {
      const saved = JSON.parse(raw), o = saved && typeof saved === 'object' ? ownerOf(saved.owner) : null;
      if (o) { owner = o; value = normalizeArrival(saved); }
    }
  } catch { persisted = false; }
  const write = () => {
    try { const raw = JSON.stringify({ ...value, owner }); storage.setItem(ARRIVAL_KEY, raw); persisted = storage.getItem(ARRIVAL_KEY) === raw; } catch { persisted = false; }
    return persisted;
  };
  return {
    get: () => normalizeArrival(value), persisted: () => persisted, owner: () => owner, hasData: () => !isEmptyArrival(value),
    set(next) { value = normalizeArrival(next); write(); return normalizeArrival(value); },
    setOwner(next) { const o = ownerOf(next); if (!o || o === owner) return; owner = o; if (!isEmptyArrival(value)) write(); },
    clear() {
      value = createArrival(); owner = GUEST_OWNER;
      try { storage.removeItem(ARRIVAL_KEY); persisted = storage.getItem(ARRIVAL_KEY) === null; } catch { persisted = false; }
      return persisted;
    }
  };
}
