// 강의 고르기, 추천, 문의 초안, 미니 수업 채점. 화면과 저장소를 쓰지 않는 순수 함수만 둔다.
import { AUDIENCES, DURATIONS, GOALS, MONTHS, NAME_LABEL, PILOT, TRAP, COMPARE_JOBS } from './data.mjs?v=1';

export const MAX_PEOPLE = 500;
const labelOf = (list, id, key = 'label') => list.find((x) => x.id === id)?.[key] ?? '';
const known = (list, id) => list.some((x) => x.id === id);

export function filterLectures(lectures, { audience = 'all', duration = 'all' } = {}) {
  return lectures.filter((l) =>
    (audience === 'all' || l.audiences.includes(audience)) &&
    (duration === 'all' || l.durations.includes(duration)));
}

/** 1~500 사이 정수만 받는다. 아니면 null(아직 모름)이다. */
export function parsePeople(value) {
  const text = String(value ?? '').trim();
  if (!/^\d{1,3}$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= MAX_PEOPLE ? n : null;
}

// 하루는 4시간 강의 둘을 묶거나 범위를 새로 의논한다.
const fitsTime = (l, duration) => l.durations.includes(duration === 'day' ? '4h' : duration);
// 가장 짧은 판도 쓸 수 있는 시간보다 길면 할 수 없다. 짧은 강의는 남는 시간을 의논하면 된다.
const tooLong = (l, duration) => duration === '2h' && !l.durations.includes('2h');

const fitsOrg = (l, orgType) => l.audiences.includes(orgType);
// 진로는 학생이 하는 수업이다. 같은 강의라도 어른에게는 이어지는 내용으로만 본다.
const hitsGoal = (l, { goal, orgType }) => l.goals.includes(goal) && !(goal === 'career' && orgType !== 'school');

function rank(l, { orgType, people, duration, goal }) {
  let score = 0;
  // 대상이 맞는 강의가 언제나 먼저다. 주제 · 시간 · 인원 점수를 다 합쳐도 이 값을 넘지 못한다.
  if (fitsOrg(l, orgType)) score += 150;
  if (l.goals.includes(goal)) score += 60;
  else if (l.related.includes(goal)) score += 30;
  // 처음이면 AI를 써 본 사람 기준의 강의를 뒤로 보낸다(대상 점수는 뒤집지 않는다).
  if (goal === 'first' && l.needsExperience) score -= 40;
  if (duration) score += tooLong(l, duration) ? -400 : fitsTime(l, duration) ? 15 : 0;
  if (people) score += !l.capacity || people <= l.capacity || l.scalable ? 10 : -10;
  return score;
}

/** 화면에 나오는 강의 이름(따옴표 포함). */
export const nameOf = (l) => (l.no ? `${l.no}번 「${l.title}」` : `「${l.title}」`);

/** 인원이 많아 실습이 강사 시연으로 바뀌는지. */
const becomesDemo = (l, people) => !!(people && l.capacity && people > l.capacity && l.scalable);

function reasonsFor(l, { orgType, people, duration, goal }) {
  const out = [];
  const hosted = l.hostedBy?.[orgType];
  if (hosted) out.push(hosted.reason);
  if (l.id === 'pilot') out.push('학생이 자기 요청으로 그림을 만들고 두 번 고쳐 보는 시범 수업이에요.');
  else if (hitsGoal(l, { goal, orgType })) out.push(`고른 주제 「${labelOf(GOALS, goal)}」에 바로 맞는 강의예요.`);
  else if (l.goals.includes(goal) || l.related.includes(goal)) out.push(`고른 주제 「${labelOf(GOALS, goal)}」와 이어지는 내용이 있어요.`);
  else if (fitsOrg(l, orgType) && !hosted) out.push(`${labelOf(AUDIENCES, orgType, 'long')}에게 맞춰 준비한 강의예요.`);
  if (l.id !== 'pilot' && !fitsOrg(l, orgType)) out.push(`원래 듣는 사람: ${l.audienceText}. 우리 조직에 맞출 수 있는지 의논해요.`);
  out.push(`가져가는 것: ${becomesDemo(l, people) && l.largeTakeaway ? l.largeTakeaway : l.takeaway}`);
  if (duration === 'day' && l.durations.includes('4h')) out.push('하루 과정은 4시간 강의 둘을 묶는 안으로 의논해요.');
  else if (duration && !fitsTime(l, duration)) out.push(`길이: ${l.durationText}. 나머지 시간은 함께 의논해요.`);
  if (people && l.capacity && people > l.capacity) {
    const groups = Math.ceil(people / l.capacity);
    const tooThin = l.minimum && people / groups < l.minimum;
    if (l.scalable) out.push(`${people}명이면 실습을 강사 시연으로 바꿔 진행해요.`);
    else if (tooThin) out.push(`권하는 인원은 ${l.capacityText}이라 ${people}명이면 반 나누기나 소규모 진행을 함께 협의해요.`);
    else out.push(`권하는 인원은 ${l.capacityText}이라 ${people}명이면 ${groups}반으로 나눠요.`);
  }
  if (people && l.minimum && people < l.minimum) out.push(`권하는 인원은 ${l.capacityText}이에요. 더 적어도 되는지 의논해요.`);
  return out;
}

/** 상세 화면에 보일 내용. 적은 인원이 강사 시연에 해당하면 시연 기준으로 갈아 끼운다. */
export function detailFor(l, input = {}) {
  const people = parsePeople(input.headcount);
  if (!l.demo || !becomesDemo(l, people)) return { ...l, isDemo: false, modeNote: '' };
  return {
    ...l, ...l.demo, isDemo: true,
    takeaway: l.largeTakeaway, takeaways: [l.largeTakeaway],
    capacityText: `${people}명(강사 시연)`,
    capacityNote: `실습 수업은 ${l.capacityText}이에요. 그보다 많으면 강사 시연으로 바꿔요.`,
    modeNote: `${people}명이라 강사 시연으로 진행해요. 수강생 계정과 기기는 필요 없어요.`,
  };
}

/** 학생만 듣는 강의인지. 이런 강의의 문의 글은 다른 대상으로 쓰지 않는다. */
export const studentsOnly = (l) => l.audiences.every((a) => a === 'school');

/** 고른 강의에 맞는 문의 대상. 지금 대상, 목록에서 고른 대상, 강의의 첫 대상 순으로 고른다. */
export function audienceFor(l, current, filter = 'all') {
  return [current, filter].find((a) => fitsOrg(l, a)) ?? l.audiences[0];
}

/** 고른 강의에 맞는 희망 길이. 목록에서 고른 길이, 지금 길이(하루 포함), 강의의 첫 길이 순으로 고른다. */
export function durationFor(l, current, filter = 'all') {
  if (l.durations.includes(filter)) return filter;
  return known(DURATIONS, current) && fitsTime(l, current) ? current : l.durations[0];
}

/** 문의할 강의 하나를 기준으로 담당자가 확인할 네 가지를 만든다. */
export function checklistFor(l, input = {}) {
  const people = parsePeople(input.headcount);
  const students = input.orgType === 'school' || studentsOnly(l);
  const demo = becomesDemo(l, people);
  const account = demo
    ? '화면: 강사 시연이라 수강생 계정은 필요 없어요. 뒷자리에서도 화면이 보이는지 확인해 주세요.'
    : l.freeAccount
      ? `계정: 수강생이 쓸 AI 계정과 ${students ? '학교' : '조직'}의 허용 여부를 확인해 주세요.`
      : '화면: 수강생 계정은 필요 없어요. 강사 화면이 모두에게 보이는지 확인해 주세요.';
  const room = people
    ? `인원과 장소: ${people}명이 앉을 자리와 인터넷, 전원을 확인해 주세요.`
    : '인원과 장소: 예상 인원과 인터넷, 전원을 확인해 주세요.';
  const bring = demo || !l.attendeePrepare.length ? '따로 없어요' : l.attendeePrepare.join(', ');
  return [
    account,
    room,
    `수강생 준비물: ${bring}. 주최 측 준비: ${l.hostPrepare.join(', ')}.`,
    students
      ? '지키는 선: 학생 나이와 보호자 안내, 개인정보를 넣지 않는 규칙을 확인해 주세요.'
      : '지키는 선: 개인정보와 사내 비밀 대신 쓸 연습 자료가 필요한지 알려 주세요.',
  ];
}

/** 직접 고른 강의가 고른 조건과 어긋나면 알린다. */
export function fitNotes(l, input = {}) {
  const out = [];
  if (known(AUDIENCES, input.orgType) && !fitsOrg(l, input.orgType)) out.push(`강의 대상: ${l.audienceText}. 듣는 사람이 맞는지 확인해 주세요.`);
  if (known(DURATIONS, input.duration) && !fitsTime(l, input.duration)) out.push(`강의 길이: ${l.durationText}. 희망 길이와 달라 함께 의논해요.`);
  return out;
}

export function recommendLectures(lectures, input = {}) {
  const orgType = known(AUDIENCES, input.orgType) ? input.orgType : 'company';
  const duration = known(DURATIONS, input.duration) ? input.duration : null;
  const goal = known(GOALS, input.goal) ? input.goal : 'first';
  const people = parsePeople(input.headcount);
  const ctx = { orgType, duration, goal, people };
  const notes = [];
  let primary;
  let secondary;
  if (orgType === 'school') {
    primary = lectures.find((l) => l.audiences.includes('school')) ?? null;
    secondary = PILOT;
    if (!['career', 'rules'].includes(goal)) {
      notes.push('다른 강의는 어른을 기준으로 만들었어요. 교직원 대상이면 「기관」을 골라 주세요.');
    }
    if (duration && duration !== '2h') notes.push('학교 수업은 2차시와 90분으로 준비했어요. 더 길면 범위를 의논해요.');
  } else {
    const sorted = lectures
      .map((l) => ({ l, score: rank(l, ctx) }))
      .sort((a, b) => b.score - a.score || a.l.no - b.l.no);
    primary = sorted[0]?.l ?? null;
    secondary = sorted[1]?.l ?? null;
    const wanted = lectures.filter((l) => l.goals.includes(goal));
    const mine = wanted.find((l) => fitsOrg(l, orgType));
    if (mine && primary && mine.id !== primary.id && tooLong(mine, duration)) {
      notes.push(`${nameOf(mine)} 수업은 ${mine.durationText}이 필요해요. 시간을 늘릴 수 있으면 먼저 살펴보세요.`);
    }
    if (goal === 'career') {
      notes.push('고른 주제는 학교 대상 강의에 더 가까워요. 중·고등학생이 들으면 「학교」를 골라 주세요.');
    } else if (wanted.length && !mine) {
      const others = AUDIENCES.filter((a) => wanted.some((l) => fitsOrg(l, a.id))).map((a) => a.label).join('·');
      notes.push(`고른 주제는 ${others} 대상 강의에 더 가까워요. 지금 대상에 맞는 강의를 먼저 보여 드려요.`);
    }
    if (duration === 'day') notes.push('하루 과정은 정해진 시간표가 없어요. 문의를 받고 함께 짜요.');
  }
  const pack = (l) => l && { lecture: l, reasons: reasonsFor(l, ctx) };
  return {
    primary: pack(primary),
    secondary: pack(secondary),
    notes,
    checklist: primary ? checklistFor(primary, { orgType, headcount: people }) : [],
    people,
  };
}

/** 줄바꿈이나 제어 문자가 초안 모양을 깨지 않게 한 줄로 편다. */
export function cleanLine(value, max = 80) {
  // eslint-disable-next-line no-control-regex
  const flat = String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
  return [...flat].slice(0, max).join('').trim();
}

// 여는 곳과 듣는 사람이 다른 강의는 그 강의 줄에만 적는다.
const lectureText = (l, orgType) => {
  if (!l) return '추천해 주세요';
  return `${nameOf(l)} (${[l.durationText, l.hostedBy?.[orgType]?.note].filter(Boolean).join(' · ')})`;
};

export function buildInquiryDraft(input = {}) {
  const people = parsePeople(input.headcount);
  const name = cleanLine(input.orgName, 40);
  const notes = cleanLine(input.notes, 300);
  const month = MONTHS.find((m) => m.id && m.id === input.preferredMonth)?.label ?? '2027년 1월 이후로 협의하고 싶습니다';
  const lines = [
    `제목: ${name ? `[${name}] ` : ''}AI 강의 출강 문의`,
    '',
    '안녕하세요, SYNK SHIFT 담당자님.',
    `${name || `(${labelOf(AUDIENCES, input.orgType, 'nameLabel') || NAME_LABEL})`}에서 AI 강의 출강을 문의드립니다.`,
    '',
    `수강 대상: ${labelOf(AUDIENCES, input.orgType, 'long') || '미정'}`,
    `예상 인원: ${people ? `${people}명` : '미정'}`,
    `희망 길이: ${labelOf(DURATIONS, input.duration) || '미정'}`,
    `배우려는 주제: ${labelOf(GOALS, input.goal) || '미정'}`,
    `희망 강의 1순위: ${lectureText(input.primaryLecture, input.orgType)}`,
  ];
  if (input.secondaryLecture) lines.push(`희망 강의 2순위: ${lectureText(input.secondaryLecture, input.orgType)}`);
  lines.push(`희망 시기: ${month}`);
  if (notes) lines.push(`덧붙일 내용: ${notes}`);
  lines.push('', '가능한 일정과 준비할 것, 견적을 안내해 주시면 감사하겠습니다.', '', '담당자 이름:', '연락처:');
  return lines.join('\n');
}

/** answers = { picked: 고른 문장 id 배열, better: 'one' | 'five', job: 직무 id } */
export function evaluateTrapQuiz(answers = {}) {
  const ids = new Set(TRAP.sentences.map((s) => s.id));
  const picked = [...new Set(Array.isArray(answers?.picked) ? answers.picked : [])].filter((id) => ids.has(id));
  const traps = TRAP.sentences.filter((s) => s.trap).map((s) => s.id);
  const found = traps.filter((id) => picked.includes(id));
  const missed = traps.filter((id) => !picked.includes(id));
  const falseAlarms = picked.filter((id) => !traps.includes(id));
  const complete = missed.length === 0;
  const job = COMPARE_JOBS.find((j) => j.id === answers?.job) ?? COMPARE_JOBS[0];
  const better = ['one', 'five'].includes(answers?.better) ? answers.better : null;
  return {
    total: traps.length,
    score: found.length,
    found, missed, falseAlarms, complete,
    explanations: picked.map((id) => {
      const s = TRAP.sentences.find((x) => x.id === id);
      return { id, correct: s.trap, title: s.trap ? s.name : '맞는 문장이에요', why: s.why };
    }),
    checklist: complete ? [...TRAP.checklist] : [],
    compare: better && { correct: better === 'five', why: better === 'five' ? job.five.why : job.one.why },
  };
}
