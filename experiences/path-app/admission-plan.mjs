// 목표 학기의 대학 요강에서 원서, 서류 도착, 해당자 원본 기한을 고른다.
// asOf는 한국 달력 날짜다. 준비 기간은 학생이 정하며 요강의 발급 유효기간과 다르다.
import { PROGRAMS, accreditationStale, programById } from './study-data.mjs';
import { PROGRAM_DOCS, isIntake, visaFor, visaDocsFor } from './docs-data.mjs';
import { dateStatus, dueDay, isStalePost, programDates } from './channel-data.mjs';
import { isDay } from './study-shape.mjs';
import { profileTarget, profileDocumentMarks } from './study-profile.mjs';

function daysBefore(day, days) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - days);
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 0) throw new RangeError('prepareDaysBefore');
  return date.toISOString().slice(0, 10);
}

// stale은 그 요강 자체의 확인일만 본다. 대학 인증 결과의 만료는 따로 accreditationStale에 둔다:
// 인증 값으로 KVAC 물음을 푼 비자 묶음(visaDocsFor가 accreditation을 싣는다)만 인증 만료를 알리고,
// 원서 · 서류 요강(과정에 인증 값이 있어도)은 인증 만료로 낡지 않는다.
function guideInfo(data, asOf, { accreditation = false } = {}) {
  return {
    source: data.source, checkedAt: data.checkedAt, stale: isStalePost(data, asOf),
    accreditationStale: accreditation ? accreditationStale(data.accreditation, asOf) : false,
    term: data.term ?? null, note: data.status ?? null, rules: data.rules ?? [],
    unclear: data.unclear ?? [], how: data.how ?? null, ask: data.ask ?? null
  };
}

/** 학생이 표시한 한국 날짜가 요강 조건의 변경일보다 앞서면 다시 확인한다. */
export function needsDocumentRecheck(selfMarkedAt, changedAt) {
  if (!selfMarkedAt || !changedAt) return false;
  return Date.parse(selfMarkedAt) < Date.parse(changedAt + 'T00:00:00+09:00');
}

function planDates(events, round, asOf, prepareDaysBefore, applicationGuide, documentGuide) {
  const official = [round, ...events.filter(d => d.docsDue && (d.anyRound || d.id.startsWith(round.id + '-')))];
  const timeline = [];
  for (const event of official) {
    const guide = event.docsDue ? documentGuide : applicationGuide;
    const status = event === round ? { ...round.status } : dateStatus(event, asOf);
    timeline.push({ ...event, basis: 'guide', source: guide.source, checkedAt: guide.checkedAt, status });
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
 * 이미 원서를 냈다면 그 차수의 시작일을 roundStart로 넘긴다. 다음 차수를 준비하는
 * 학생과 같은 날 조회해도, 그 학생이 서류를 보내야 할 기한은 제출한 차수에서 찾는다.
 * prepareDaysBefore를 주면 각 마감에서 그만큼 뺀 개인 준비일을 만든다.
 * visaApplicationCountry · nationality는 선택 ISO 국가 코드. 현 자료는 몽골에서 신청하는
 * 몽골 학생의 KVAC 서류만 연결한다. profile에는 화면의 studyProfile()이 반환한 v: 1 프로필을 넘긴다.
 */
export function buildAdmissionPlan({
  programId, targetTerm, asOf, roundStart = null, prepareDaysBefore = null,
  visaApplicationCountry = null, nationality = null, profile = null,
  // 화면이 이미 고른 과정 목록(path-ui pathTarget은 그 화면의 programs를 넘긴다). 주지 않으면 공개 자료 PROGRAMS.
  programs = PROGRAMS
} = {}) {
  if (!isDay(asOf)) throw new RangeError('asOf');
  if (roundStart !== null && !isDay(roundStart)) throw new RangeError('roundStart');
  if (prepareDaysBefore !== null && (!Number.isSafeInteger(prepareDaysBefore) || prepareDaysBefore < 0)) {
    throw new RangeError('prepareDaysBefore');
  }
  const id = programId ?? profileTarget(profile);
  const empty = {
    status: 'needs-confirmation', programId: id, targetTerm: targetTerm ?? null, round: null, rounds: [],
    checklist: [], timeline: [], applicationGuide: null, documentGuide: null, visaGuide: null, visa: null
  };
  const program = programById(programs, id);
  if (!program || program.example) return { ...empty, reason: 'no-published-program' };
  if (!targetTerm) return { ...empty, reason: 'target-term-required' };
  if (!isIntake(targetTerm)) throw new RangeError('targetTerm');
  if (targetTerm !== program.intake) return { ...empty, reason: 'no-guide-for-term' };
  const programDocs = PROGRAM_DOCS[id];
  if (programDocs?.intake !== targetTerm) return { ...empty, reason: 'no-documents-for-term' };
  const events = programDates(program);
  if (!events.length) return { ...empty, reason: 'no-application-dates' };

  const rounds = events.filter(d => d.kind === 'apply').map(d => ({ ...d, status: dateStatus(d, asOf) }));
  const round = roundStart === null
    ? rounds.find(d => d.status.state !== 'past') ?? rounds.at(-1)
    : rounds.find(d => d.start === roundStart);
  if (!round) return { ...empty, rounds, reason: 'round-not-in-guide' };

  const applicationGuide = guideInfo(program, asOf);
  const documentGuide = guideInfo(programDocs, asOf);
  const hasVisaGuide = visaApplicationCountry === 'MN' && nationality === 'MN';
  const visaType = visaFor(program);
  const visaDocs = hasVisaGuide ? visaDocsFor(program) : null;
  const visaGuide = visaDocs ? guideInfo(visaDocs, asOf, { accreditation: true }) : null;
  const docs = visaDocs ? [...programDocs.docs, ...visaDocs.docs] : programDocs.docs;
  const marked = profileDocumentMarks(profile, docs);
  const checklist = docs.map(d => {
    const selfMarkedAt = marked.get(d.id) ?? null;
    const guide = d.stage === 'visa' ? visaGuide : documentGuide;
    return { ...d, requirement: d.only ? 'conditional' : 'required', source: guide.source, checkedAt: guide.checkedAt, selfMarkedAt,
      needsRecheck: needsDocumentRecheck(selfMarkedAt, d.changedAt) };
  });
  return {
    status: 'available', programId: id, targetTerm, round, rounds, applicationGuide, documentGuide, visaGuide,
    visa: { type: visaType, status: visaGuide ? 'available' : 'needs-confirmation' },
    checklist, timeline: planDates(events, round, asOf, prepareDaysBefore, applicationGuide, documentGuide)
  };
}
