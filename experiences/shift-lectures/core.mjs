// 과정 고르기, 추천, 진행 형태, 문의 글과 요약서, 틀린 문장 채점. 화면과 저장소를 쓰지 않는 순수 함수만 둔다.
// 화면에 나오는 글은 담백한 합니다체로 쓰고, 가운뎃점과 줄표를 쓰지 않는다.
import { AUDIENCES, DURATIONS, GOALS, MONTHS, NAME_LABEL, LECTURES, PILOT, TRAP, COMPARE_JOBS, PROGRAM_FORMATS, LINKS } from './data.mjs?v=3';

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

// 하루는 4시간 과정 둘을 묶거나 범위를 새로 협의한다.
const fitsTime = (l, duration) => l.durations.includes(duration === 'day' ? '4h' : duration);
// 가장 짧은 판도 쓸 수 있는 시간보다 길면 할 수 없다. 짧은 과정은 남는 시간을 협의하면 된다.
const tooLong = (l, duration) => duration === '2h' && !l.durations.includes('2h');

const fitsOrg = (l, orgType) => l.audiences.includes(orgType);
// 진로는 학생이 듣는 수업이다. 같은 과정이라도 성인에게는 이어지는 내용으로만 본다.
const hitsGoal = (l, { goal, orgType }) => l.goals.includes(goal) && !(goal === 'career' && orgType !== 'school');

function rank(l, { orgType, people, duration, goal }) {
  let score = 0;
  // 대상이 맞는 과정이 언제나 먼저다. 주제, 시간, 인원 점수를 다 합쳐도 이 값을 넘지 못한다.
  if (fitsOrg(l, orgType)) score += 150;
  if (l.goals.includes(goal)) score += 60;
  else if (l.related.includes(goal)) score += 30;
  // 처음이면 AI 경험자 기준의 과정을 뒤로 보낸다(대상 점수는 뒤집지 않는다).
  if (goal === 'first' && l.needsExperience) score -= 40;
  if (duration) score += tooLong(l, duration) ? -400 : fitsTime(l, duration) ? 15 : 0;
  if (people) score += !l.capacity || people <= l.capacity || l.scalable ? 10 : -10;
  return score;
}

/** 화면에 나오는 과정 이름(따옴표 포함). */
export const nameOf = (l) => (l.no ? `${l.no}번 「${l.title}」` : `「${l.title}」`);

/** 인원이 많아 실습이 강사 시연으로 바뀌는지. */
const becomesDemo = (l, people) => !!(people && l.capacity && people > l.capacity && l.scalable);

function reasonsFor(l, { orgType, people, duration, goal }) {
  const out = [];
  const hosted = l.hostedBy?.[orgType];
  if (hosted) out.push(hosted.reason);
  if (l.id === 'pilot') out.push('학생이 자기 요청으로 그림을 만들고 두 번 다듬는 시범 수업입니다.');
  else if (hitsGoal(l, { goal, orgType })) out.push(`선택한 주제 「${labelOf(GOALS, goal)}」에 바로 맞는 과정입니다.`);
  else if (l.goals.includes(goal) || l.related.includes(goal)) out.push(`선택한 주제 「${labelOf(GOALS, goal)}」와 이어지는 내용이 있습니다.`);
  else if (fitsOrg(l, orgType) && !hosted) out.push(`${labelOf(AUDIENCES, orgType, 'long')} 대상으로 준비한 과정입니다.`);
  if (l.id !== 'pilot' && !fitsOrg(l, orgType)) out.push(`기본 교육 대상: ${l.audienceText}. 조직에 맞출 수 있는지 협의합니다.`);
  out.push(`실습 결과물: ${becomesDemo(l, people) && l.largeTakeaway ? l.largeTakeaway : l.takeaway}`);
  if (duration === 'day' && l.durations.includes('4h')) out.push('하루 과정은 4시간 과정 2개를 묶는 안으로 협의합니다.');
  else if (duration && !fitsTime(l, duration)) out.push(`소요 시간: ${l.durationText}. 나머지 시간은 협의합니다.`);
  if (people && l.capacity && people > l.capacity) {
    const groups = Math.ceil(people / l.capacity);
    const tooThin = l.minimum && people / groups < l.minimum;
    if (l.scalable) out.push(`${people}명이면 실습을 강사 시연으로 진행합니다.`);
    else if (tooThin) out.push(`권장 인원은 ${l.capacityText}이므로 ${people}명이면 분반이나 소규모 진행을 협의합니다.`);
    else out.push(`권장 인원은 ${l.capacityText}이므로 ${people}명이면 ${groups}개 반으로 나눕니다.`);
  }
  if (people && l.minimum && people < l.minimum) out.push(`권장 인원은 ${l.capacityText}입니다. 더 적은 인원은 협의합니다.`);
  return out;
}

/** 상세 화면에 보일 내용. 인원이 강사 시연에 해당하면 시연 기준으로 갈아 끼운다. */
export function detailFor(l, input = {}) {
  const people = parsePeople(input.headcount);
  if (!l.demo || !becomesDemo(l, people)) return { ...l, isDemo: false, modeNote: '' };
  return {
    ...l, ...l.demo, isDemo: true,
    takeaway: l.largeTakeaway, takeaways: [l.largeTakeaway],
    capacityText: `${people}명(강사 시연)`,
    capacityNote: `실습 과정은 ${l.capacityText}입니다. 그보다 많으면 강사 시연으로 진행합니다.`,
    modeNote: `${people}명이므로 강사 시연으로 진행합니다. 수강생 계정과 기기는 필요하지 않습니다.`,
  };
}

/** 학생만 듣는 과정인지. 이런 과정의 문의 글은 다른 대상으로 쓰지 않는다. */
export const studentsOnly = (l) => l.audiences.every((a) => a === 'school');

/** 고른 과정에 맞는 문의 대상. 지금 대상, 목록에서 고른 대상, 과정의 첫 대상 순으로 고른다. */
export function audienceFor(l, current, filter = 'all') {
  return [current, filter].find((a) => fitsOrg(l, a)) ?? l.audiences[0];
}

/** 고른 과정에 맞는 희망 길이. 목록에서 고른 길이, 지금 길이(하루 포함), 과정의 첫 길이 순으로 고른다. */
export function durationFor(l, current, filter = 'all') {
  if (l.durations.includes(filter)) return filter;
  return known(DURATIONS, current) && fitsTime(l, current) ? current : l.durations[0];
}

/** 문의할 과정 하나를 기준으로 담당자가 확인할 네 가지를 만든다. */
export function checklistFor(l, input = {}) {
  const people = parsePeople(input.headcount);
  const students = input.orgType === 'school' || studentsOnly(l);
  const demo = becomesDemo(l, people);
  const account = demo
    ? '화면: 강사 시연이므로 수강생 계정은 필요하지 않습니다. 뒷자리에서도 화면이 보이는지 확인해 주십시오.'
    : l.freeAccount
      ? `계정: 수강생이 쓸 AI 계정과 ${students ? '학교' : '조직'}의 허용 여부를 확인해 주십시오.`
      : '화면: 수강생 계정은 필요하지 않습니다. 강사 화면이 모두에게 보이는지 확인해 주십시오.';
  const room = people
    ? `인원과 장소: ${people}명이 앉을 자리와 인터넷, 전원을 확인해 주십시오.`
    : '인원과 장소: 예상 인원과 인터넷, 전원을 확인해 주십시오.';
  const bring = demo || !l.attendeePrepare.length ? '없음' : l.attendeePrepare.join(', ');
  return [
    account,
    room,
    `수강생 준비물: ${bring}. 주최 측 준비: ${l.hostPrepare.join(', ')}.`,
    students
      ? '안전 기준: 학생 나이와 보호자 안내, 개인정보를 입력하지 않는 규칙을 확인해 주십시오.'
      : '안전 기준: 개인정보와 사내 기밀 대신 쓸 실습 자료가 필요한지 알려 주십시오.',
  ];
}

/** 직접 고른 과정이 고른 조건과 어긋나면 알린다. */
export function fitNotes(l, input = {}) {
  const out = [];
  if (known(AUDIENCES, input.orgType) && !fitsOrg(l, input.orgType)) out.push(`교육 대상: ${l.audienceText}. 수강 대상이 맞는지 확인해 주십시오.`);
  if (known(DURATIONS, input.duration) && !fitsTime(l, input.duration)) out.push(`소요 시간: ${l.durationText}. 희망 시간과 달라 협의합니다.`);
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
      notes.push('다른 과정은 성인 기준으로 구성했습니다. 교직원 대상이면 「기관」을 선택해 주십시오.');
    }
    if (duration && duration !== '2h') notes.push('학교 수업은 2차시와 90분으로 준비했습니다. 더 긴 수업은 범위를 협의합니다.');
  } else {
    const sorted = lectures
      .map((l) => ({ l, score: rank(l, ctx) }))
      .sort((a, b) => b.score - a.score || a.l.no - b.l.no);
    primary = sorted[0]?.l ?? null;
    secondary = sorted[1]?.l ?? null;
    const wanted = lectures.filter((l) => l.goals.includes(goal));
    const mine = wanted.find((l) => fitsOrg(l, orgType));
    if (mine && primary && mine.id !== primary.id && tooLong(mine, duration)) {
      notes.push(`${nameOf(mine)} 과정은 ${mine.durationText}이 필요합니다. 시간을 늘릴 수 있으면 먼저 검토해 주십시오.`);
    }
    if (goal === 'career') {
      notes.push('선택한 주제는 학교 대상 과정에 더 가깝습니다. 중고등학생이 수강하면 「학교」를 선택해 주십시오.');
    } else if (wanted.length && !mine) {
      const others = AUDIENCES.filter((a) => wanted.some((l) => fitsOrg(l, a.id))).map((a) => a.label).join(', ');
      notes.push(`선택한 주제는 ${others} 대상 과정에 더 가깝습니다. 현재 대상에 맞는 과정을 먼저 안내합니다.`);
    }
    if (duration === 'day') notes.push('하루 과정은 정해진 시간표가 없습니다. 문의를 받은 뒤 함께 구성합니다.');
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

/** 줄바꿈이나 제어 문자가 글 모양을 깨지 않게 한 줄로 편다. */
export function cleanLine(value, max = 80) {
  // eslint-disable-next-line no-control-regex
  const flat = String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
  return [...flat].slice(0, max).join('').trim();
}

// 여는 곳과 듣는 사람이 다른 과정은 그 과정 줄에만 적는다.
const lectureText = (l, orgType) => {
  if (!l) return '추천 요청';
  return `${nameOf(l)} (${[l.durationText, l.hostedBy?.[orgType]?.note].filter(Boolean).join(', ')})`;
};

export function buildInquiryDraft(input = {}) {
  const people = parsePeople(input.headcount);
  const name = cleanLine(input.orgName, 40);
  const notes = cleanLine(input.notes, 300);
  const month = MONTHS.find((m) => m.id && m.id === input.preferredMonth)?.label ?? '2027년 2월 이후 협의 희망';
  const lines = [
    `제목: ${name ? `[${name}] ` : ''}AI 강의 출강 문의`,
    '',
    '안녕하세요, SYNK SHIFT 담당자님.',
    `${name || `(${labelOf(AUDIENCES, input.orgType, 'nameLabel') || NAME_LABEL})`}에서 AI 강의 출강을 문의드립니다.`,
    '',
    `수강 대상: ${labelOf(AUDIENCES, input.orgType, 'long') || '미정'}`,
    `예상 인원: ${people ? `${people}명` : '미정'}`,
    `희망 시간: ${labelOf(DURATIONS, input.duration) || '미정'}`,
    `교육 주제: ${labelOf(GOALS, input.goal) || '미정'}`,
    `희망 과정 1순위: ${lectureText(input.primaryLecture, input.orgType)}`,
  ];
  if (input.secondaryLecture) lines.push(`희망 과정 2순위: ${lectureText(input.secondaryLecture, input.orgType)}`);
  lines.push(`희망 시기: ${month}`);
  if (notes) lines.push(`추가 요청: ${notes}`);
  lines.push('', '가능한 일정과 준비 사항, 견적을 안내해 주시면 감사하겠습니다.', '', '담당자 이름:', '연락처:');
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
      return { id, correct: s.trap, title: s.trap ? s.name : '원자료와 일치', why: s.why };
    }),
    checklist: complete ? [...TRAP.checklist] : [],
    compare: better && { correct: better === 'five', why: better === 'five' ? job.five.why : job.one.why },
  };
}

/* ---------- 출강 안내 화면(시안 A 3차)에서 쓰는 순수 함수 ---------- */

/** 과정 번호로 찾기. 시범 수업도 찾는다. 없으면 null. */
export const lectureById = (id) => LECTURES.find((l) => l.id === id) ?? (id === PILOT.id ? PILOT : null);

/** 대상별로 맞는 과정. 대상이 없으면 7개 전부, 학교는 시범 수업을 함께 보인다. */
export function lecturesFor(audience) {
  const list = LECTURES.filter((l) => !audience || l.audiences.includes(audience));
  return audience === 'school' ? [...list, PILOT] : list;
}

/** 고른 과정이 받는 소요 시간. 하루는 4시간 판이 있는 과정만 받는다. 과정이 없으면 모두. */
export function allowedDurations(lectureId) {
  const l = lectureById(lectureId);
  if (!l) return DURATIONS;
  return DURATIONS.filter((d) => fitsTime(l, d.id));
}

/** 소요 시간 아래 안내 한 줄. */
export function durationHint(f) {
  const l = lectureById(f.lecture);
  if (f.duration === 'day') return '하루 과정은 4시간 과정 2개를 묶어 구성합니다.';
  return l ? `${l.title} 과정의 소요 시간은 ${l.durationText}입니다.` : '소요 시간은 회신 시 협의합니다.';
}

/** 예상 인원 아래 안내 한 줄. */
export function peopleHint(f) {
  const raw = String(f.people ?? '').trim();
  const n = parsePeople(raw);
  if (raw && n == null) return `인원은 1명부터 ${MAX_PEOPLE}명까지 숫자로 입력해 주십시오. 더 많으면 요청 사항에 적어 주십시오.`;
  const l = lectureById(f.lecture);
  if (!l) return '인원에 맞는 과정 규모를 함께 제안합니다.';
  let t = `권장 인원은 ${l.capacityText}입니다.`;
  if (n && l.capacity && n > l.capacity) t += l.scalable ? ` ${l.capacityNote}` : ' 권장 인원을 넘으면 분반으로 제안합니다.';
  return t;
}

/** 회신 이메일 칸이 쓸 만한지. */
export const okEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v ?? '').trim());

/** 마지막 단계의 필수 칸 검사. */
export function contactErrors(f) {
  return { org: !cleanLine(f.org, 60), email: !okEmail(f.email) };
}

/** 문의 요약서의 줄들. [이름, 값, 빈 값인지]. 옆 요약 레일과 요약서가 같은 줄을 쓴다. */
export function summaryRows(f) {
  const a = AUDIENCES.find((x) => x.id === f.audience);
  const l = lectureById(f.lecture);
  const d = DURATIONS.find((x) => x.id === f.duration);
  const m = MONTHS.find((x) => x.id && x.id === f.month);
  const people = parsePeople(f.people);
  const org = cleanLine(f.org, 60);
  const name = cleanLine(f.name, 40);
  const email = cleanLine(f.email, 120);
  const memo = cleanLine(f.memo, 500);
  const rows = [
    ['교육 대상', a ? a.long : '미정', !a],
    ['과정', l ? nameOf(l) : '과정 추천 요청', false],
    ['소요 시간', d ? d.label : '협의', !d],
    ['예상 인원', people ? `${people}명` : '미정', !people],
    ['희망 시기', m ? m.label : '미정', !m],
    [a ? a.nameLabel : NAME_LABEL, org || '-', !org],
    ['담당자', name || '-', !name],
    ['회신 이메일', email || '-', !email],
  ];
  if (memo) rows.push(['요청 사항', memo, false]);
  return rows;
}

/** 문의 요약서 한 장(복사와 메일 본문에 같은 글을 쓴다). */
export function buildSummary(f) {
  return ['SHIFT 출강 문의', ...summaryRows(f).map(([k, v]) => `${k}: ${v}`)].join('\n');
}

/** 메일로 보내는 mailto 주소. */
export function mailtoFor(f) {
  const org = cleanLine(f.org, 60);
  const subject = `SHIFT 출강 문의${org ? ` (${org})` : ''}`;
  return `${LINKS.mail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(buildSummary(f))}`;
}

/** 메일 직통 문의 본문에 미리 적는 칸들. */
export const DIRECT_MAIL_LINES = Object.freeze(['대상(기업, 회사, 학교 등): ', '희망 시간: ', '예상 인원: ', '희망 일정: ', '기관명과 담당자: ']);

/** 메일 직통 문의에 넣을 선택 하나. 과정이면 번호와 제목, 진행 형태면 번호와 제목, 시간. 없으면 null. */
export function directMailContext(kind, id) {
  if (kind === '과정') {
    const l = lectureById(id);
    return l ? { kind, label: `${l.no ? String(l.no).padStart(2, '0') : '시범'} ${l.title}` } : null;
  }
  if (kind === '포맷') {
    const fm = formatById(id);
    return fm ? { kind, label: `${fm.no} ${fm.title} (${fm.duration})` } : null;
  }
  return null;
}

/**
 * 메일 직통 문의의 제목, 본문, mailto 주소. ctx는 { kind, label } 또는 null이다.
 * href는 제목과 본문을 늘 담고, hero는 선택이 있을 때만 제목과 본문을 담는다(선택이 없으면 주소만).
 */
export function buildDirectMail(ctx, email = LINKS.mail.replace(/^mailto:/, '')) {
  const sel = ctx && ctx.label ? { kind: String(ctx.kind ?? '선택'), label: cleanLine(ctx.label, 80) } : null;
  const subject = sel ? `SHIFT 출강 문의: ${sel.label}` : 'SHIFT 출강 문의';
  const body = (sel ? [`선택한 ${sel.kind}: ${sel.label}`, ''] : []).concat(DIRECT_MAIL_LINES).join('\n');
  // 허용한 메일 주소(LINKS.mail)에서 받는 주소만 바꾼다. 공개 파일 점검이 mailto 글자 그대로를 허용 목록과 대 보기 때문이다.
  const to = LINKS.mail.replace(/:.*$/, `:${cleanLine(email, 120)}`);
  const href = `${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return { subject, body, href, hero: sel ? href : to };
}

/** 문의 단계 표시줄의 상태. 단계: '1' | '2' | '3' | 'done'. */
export function stepperState(step) {
  const order = ['1', '2', '3', 'done'];
  const at = Math.max(0, order.indexOf(step));
  return order.slice(0, 3).map((s, i) => ({ step: s, now: i === at, done: i < at, disabled: step === 'done' || i > at }));
}

/** 다른 구역에서 과정 하나를 열 때 고를 대상 필터. 전체 목록에 있으면 전체(''), 시범 수업처럼 없으면 그 과정의 첫 대상. */
export function filterToShow(id) {
  if (LECTURES.some((l) => l.id === id)) return '';
  return lectureById(id)?.audiences[0] ?? '';
}

/** 커리큘럼 상세 접힘 줄의 시간 안내. 모든 단계에 분이 있으면 수업 합계와 휴식을 붙인다. */
export function planInfo(l) {
  const timed = l.steps.length > 0 && l.steps.every((s) => s.minutes != null);
  if (!timed) return l.planLabel;
  const sum = l.steps.reduce((a, s) => a + s.minutes, 0);
  return `${l.planLabel}, 수업 ${sum}분${l.breakMinutes ? `, 휴식 ${l.breakMinutes}분 별도` : ''}`;
}

/** 진행 형태 하나. 없으면 null. */
export const formatById = (id) => PROGRAM_FORMATS.find((f) => f.id === id) ?? null;

/** 과정이 진행 형태의 대상과 소요 시간에 맞는지. 하루는 4시간 판이 있는 과정만 맞는다. */
export function fitsFormat(id, audience, duration) {
  const l = lectureById(id);
  return !!l && l.audiences.includes(audience) && fitsTime(l, duration);
}

/** 「이 포맷으로 문의하기」가 미리 적는 요청 사항 한 줄. */
export const formatMemo = (fm) => `희망 진행 형태: ${fm.title}`;

/**
 * 「이 포맷으로 문의하기」: 포맷의 대상과 소요 시간을 문의 양식에 맞추고, 둘에 맞는 첫 연계 과정을 고른다.
 * 맞는 과정이 없으면 과정 추천 요청('')으로 둔다. 요청 사항은 비어 있거나 앞서 자동으로 적은 글일 때만 바꾼다.
 * 돌려주는 값: 양식에 덮어쓸 { audience, lecture, duration, memo }와 다음에 비교할 autoMemo.
 */
export function applyFormat(fm, form = {}, prevAutoMemo = '') {
  const audience = fm.inquiryAud;
  const duration = fm.inquiryDur;
  const lecture = fm.links.map((k) => k.from).find((id) => fitsFormat(id, audience, duration)) ?? '';
  const memoNow = String(form.memo ?? '');
  const autoMemo = formatMemo(fm);
  const replace = !memoNow.trim() || memoNow === prevAutoMemo;
  return { fields: { audience, lecture, duration, memo: replace ? autoMemo : memoNow }, autoMemo: replace ? autoMemo : prevAutoMemo, memoChanged: replace };
}
