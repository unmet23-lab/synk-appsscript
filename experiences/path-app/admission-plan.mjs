// 목표 학기의 대학 요강에서 원서, 서류 도착, 해당자 원본 기한을 고른다.
// asOf는 한국 달력 날짜다. 준비 기간은 학생이 정하며 요강의 발급 유효기간과 다르다.
import { PROGRAMS, programById } from './study-data.mjs';
import { docsFor, isIntake, visaFor } from './docs-data.mjs';
import { dateStatus, dueDay, isStalePost, univPosts } from './channel-data.mjs';
import { isDay } from './study-shape.mjs';
import { normalizeProfile } from './study-profile.mjs';

function daysBefore(day, days) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - days);
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 0) throw new RangeError('prepareDaysBefore');
  return date.toISOString().slice(0, 10);
}

function guideInfo(data, asOf) {
  return {
    source: data.source, checkedAt: data.checkedAt, stale: isStalePost(data, asOf),
    term: data.term ?? null, note: data.status ?? null, rules: data.rules ?? [],
    unclear: data.unclear ?? [], how: data.how ?? null, ask: data.ask ?? null
  };
}

function planDates(events, round, asOf, prepareDaysBefore, applicationGuide, documentGuide) {
  const official = [round, ...events.filter(d => d.docsDue && d.id.startsWith(round.id + '-'))];
  const timeline = [];
  for (const event of official) {
    const guide = event.docsDue ? documentGuide : applicationGuide;
    timeline.push({ ...event, basis: 'guide', source: guide.source, checkedAt: guide.checkedAt, status: dateStatus(event, asOf) });
    if (prepareDaysBefore === null) continue;
    const start = daysBefore(dueDay(event), prepareDaysBefore);
    const reminder = {
      id: event.id + '-prepare', kind: 'prepare', basis: 'personal', start,
      anchorId: event.id, anchorLabel: event.label, anchorDay: dueDay(event), daysBefore: prepareDaysBefore
    };
    timeline.push({ ...reminder, status: dateStatus(reminder, asOf) });
  }
  return timeline.sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * targetTerm은 '2027-spring' 같은 학기 키, roundStart는 요강 차수의 시작일이다.
 * 차수를 생략하면 접수 중 또는 다음 차수, 모두 마감됐으면 마지막 차수를 보인다.
 * prepareDaysBefore를 주면 각 마감에서 그만큼 뺀 개인 준비일을 만든다.
 * visaApplicationCountry · nationality는 선택 ISO 국가 코드. 현 자료는 몽골에서 신청하는
 * 몽골 학생의 KVAC 서류만 연결한다. 프로필은 기존 탭/계정의 profile을 그대로 넘길 수 있다.
 */
export function buildAdmissionPlan({
  programId, targetTerm, asOf, roundStart = null, prepareDaysBefore = null,
  visaApplicationCountry = null, nationality = null, profile = null
} = {}) {
  if (!isDay(asOf)) throw new RangeError('asOf');
  if (roundStart !== null && !isDay(roundStart)) throw new RangeError('roundStart');
  if (prepareDaysBefore !== null && (!Number.isSafeInteger(prepareDaysBefore) || prepareDaysBefore < 0)) {
    throw new RangeError('prepareDaysBefore');
  }
  const saved = normalizeProfile(profile);
  const id = programId ?? saved.target;
  const empty = {
    status: 'needs-confirmation', programId: id, targetTerm: targetTerm ?? null, round: null, rounds: [],
    checklist: [], timeline: [], applicationGuide: null, documentGuide: null, visaGuide: null, visa: null
  };
  const program = programById(PROGRAMS, id);
  if (!program || program.example) return { ...empty, reason: 'no-published-program' };
  if (!targetTerm) return { ...empty, reason: 'target-term-required' };
  if (!isIntake(targetTerm)) throw new RangeError('targetTerm');
  if (targetTerm !== program.intake) return { ...empty, reason: 'no-guide-for-term' };
  const set = docsFor(program);
  if (!set || set.program.intake !== targetTerm) return { ...empty, reason: 'no-documents-for-term' };
  const post = univPosts([program])[0];
  if (!post) return { ...empty, reason: 'no-application-dates' };

  const rounds = post.dates.filter(d => d.kind === 'apply').map(d => ({ ...d, status: dateStatus(d, asOf) }));
  const round = roundStart === null
    ? rounds.find(d => d.status.state !== 'past') ?? rounds.at(-1)
    : rounds.find(d => d.start === roundStart);
  if (!round) return { ...empty, rounds, reason: 'round-not-in-guide' };

  const applicationGuide = guideInfo(program, asOf);
  const documentGuide = guideInfo(set.program, asOf);
  const hasVisaGuide = visaApplicationCountry === 'MN' && nationality === 'MN';
  const visaGuide = hasVisaGuide ? guideInfo(set.visa, asOf) : null;
  const docs = hasVisaGuide ? set.all : set.program.docs;
  const marked = new Map(saved.docs.map(d => [d.id, d.doneAt]));
  const checklist = docs.map(d => {
    const selfMarkedAt = marked.get(d.id) ?? null;
    const guide = d.stage === 'visa' ? visaGuide : documentGuide;
    // doneAt은 UTC 시각, changedAt은 한국 날짜다.
    const markedDay = selfMarkedAt && new Date(Date.parse(selfMarkedAt) + 9 * 3_600_000).toISOString().slice(0, 10);
    return { ...d, requirement: d.only ? 'conditional' : 'required', source: guide.source, checkedAt: guide.checkedAt, selfMarkedAt,
      needsRecheck: !!(markedDay && d.changedAt && markedDay < d.changedAt) };
  });
  return {
    status: 'available', programId: id, targetTerm, round, rounds, applicationGuide, documentGuide, visaGuide,
    visa: { type: visaFor(program), status: hasVisaGuide ? 'available' : 'needs-confirmation' },
    checklist, timeline: planDates(post.dates, round, asOf, prepareDaysBefore, applicationGuide, documentGuide)
  };
}
