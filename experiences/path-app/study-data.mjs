// PATH 유학 자료. 순수 자료와 검사만 둔다(창, DOM, 저장소를 쓰지 않는다).
// RULES는 공식 조건이다. 출처 · 기준일 · 확인한 날이 없으면 모듈을 읽을 때 던진다.
// inCurrentGuide는 「지금 쓰는 공식 안내에서 같은 값을 직접 읽었는가」다. false이면 대조를 「확인 필요」에 두고 기준일만 알린다.
// PROGRAMS는 과정이다. 예시(example: true)는 만든 값이고 실제 대학 이름을 쓰지 않는다.
// 실제 과정(example: false)은 대학이 공개한 모집 요강에서 옮긴 값이다. 출처와 확인한 날이 꼭 있어야 하고,
// 지어낸 건물 그림을 쓰지 않으며(image: null), 대학이 안내하지 않은 비용은 null로 둔다(만들지 않는다).
// 협약한 대학만 partner: true다. 공개 요강을 옮겼을 뿐인 대학은 partner: false이고 화면에 「협력」이라고 쓰지 않는다.

export const RULE_STATUS = Object.freeze(['in-force', 'announced']);
export const LEVELS = Object.freeze(['language', 'undergraduate']);
export const REGIONS = Object.freeze(['local', 'metro']);
export const VISAS = Object.freeze(['D-2', 'D-4']);
export const IMAGE_IDS = Object.freeze(['univ-a', 'univ-b', 'univ-c']);
export const TONES = Object.freeze(['lapis', 'meadow', 'ink', 'coral']);
import { isDay as isDate, MAX_TOPIK } from './study-shape.mjs';
export { MAX_TOPIK };

// 출처는 금액을 지금 직접 읽은 문서다(2026-11-21). 금액은 2023-07-03에 시행됐다(법무부 2023-06-23 보도자료).
// 학위 과정: 법무부 2026-10-07 보도자료 별첨의 「현행」 칸. 어학연수: 주몽골대사관 비자신청센터(KVAC) 안내(한국어 · 몽골어 쪽).
const MOJ_2026 = Object.freeze({
  title: Object.freeze({ ko: '법무부 2026-10-07 보도자료', en: 'Ministry of Justice press release, 2026-10-07' }),
  url: 'https://www.moj.go.kr/bbs/moj/182/611170/artclView.do'
});
const KVAC_D2 = Object.freeze({
  title: Object.freeze({ ko: '주몽골대사관 비자신청센터 유학(D-2) 안내', en: 'Korea Visa Application Center in Mongolia, Study (D-2) guide' }),
  url: 'https://www.visaforkorea.mn/ko/study-visa-d-2-1d-2-4'
});
const KVAC_D4 = Object.freeze({
  title: Object.freeze({ ko: '주몽골대사관 비자신청센터 어학연수(D-4-1) 안내', en: 'Korea Visa Application Center in Mongolia, Language trainee (D-4-1) guide' }),
  url: 'https://www.visaforkorea.mn/ko/korean-language-trainee-d-4-1'
});

export const RULES = Object.freeze([
  { id: 'finance-d2-local', kind: 'finance', visa: 'D-2', region: 'local', won: 16000000, status: 'in-force', basis: '2023-07-03', inCurrentGuide: true, source: MOJ_2026, checkedAt: '2026-12-25' },
  { id: 'finance-d2-metro', kind: 'finance', visa: 'D-2', region: 'metro', won: 20000000, status: 'in-force', basis: '2023-07-03', inCurrentGuide: true, source: MOJ_2026, checkedAt: '2026-12-25' },
  { id: 'finance-d4-local', kind: 'finance', visa: 'D-4', region: 'local', won: 8000000, status: 'in-force', basis: '2023-07-03', inCurrentGuide: true, source: KVAC_D4, checkedAt: '2026-12-25' },
  { id: 'finance-d4-metro', kind: 'finance', visa: 'D-4', region: 'metro', won: 10000000, status: 'in-force', basis: '2023-07-03', inCurrentGuide: true, source: KVAC_D4, checkedAt: '2026-12-25' },
  // 몽골에서 신청할 때 잔고 증명서를 내는 방법. 대조에는 쓰지 않고 재정 칸 아래 안내로 보인다.
  { id: 'finance-proof-mn-d2', kind: 'finance-proof', visa: 'D-2', issuedWithinDays: 14, heldDays: 30, status: 'in-force', basis: '2026-11-21', source: KVAC_D2, checkedAt: '2026-12-25' },
  { id: 'finance-proof-mn-d4', kind: 'finance-proof', visa: 'D-4', issuedWithinDays: 14, heldDays: 30, status: 'in-force', basis: '2026-11-21', source: KVAC_D4, checkedAt: '2026-12-25' },
  // 계획 발표: 대조에는 쓰지 않고 안내 글로만 보인다. 시행일이 정해지면 in-force 규칙으로 바꾼다.
  { id: 'finance-topik4-waiver', kind: 'finance-waiver', topik: 4, status: 'announced', basis: '2026-10-07', source: MOJ_2026, checkedAt: '2026-12-25' }
].map(Object.freeze));

const L = (ko, en) => Object.freeze({ ko, en });

// 교육국제화역량 인증: 교육부 · 법무부가 해마다 평가해 발표한다. 2025년 평가 결과는 2026-02-12에 발표됐다(붙임 4 명단).
// 학부 과정은 「학위과정」 명단에서, 어학당은 「어학연수과정」 명단에서 대학 이름을 직접 찾아 적는다.
// top: 우수 인증 대학(인증 대학 가운데 해마다 따로 고른다). KVAC 몽골 비자 서류 몇 개가 「우수 인증 대학은 해당되지 않음」이다.
// certified: 인증 대학. unlisted: 인증 명단에 없음(일반 · 컨설팅 대학은 명단을 공개하지 않는다).
// restricted: 비자정밀 심사대학(2026년 2학기부터 1년 동안 비자 발급이 원칙적으로 막힌다).
// 예시 과정과 아직 명단과 대조하지 않은 과정은 accreditation: null이다(화면에 인증 이야기를 하지 않는다).
export const ACCREDIT_STATUS = Object.freeze(['top', 'certified', 'unlisted', 'restricted']);
const ACCREDIT_2025 = Object.freeze({
  title: L('교육부 · 법무부 2026-02-12 보도자료(2025년 교육국제화역량 인증 결과)', 'Ministry of Education and Ministry of Justice press release, 2026-02-12 (2025 accreditation results)'),
  url: 'https://www.moj.go.kr/bbs/moj/182/603491/artclView.do'
});
// 이 확인일은 「2025년 결과가 아직 가장 새 결과인가」를 본 날이다. 다음 결과는 새 보도자료로 나와서 요강 대조가 이 날을 올리지 않는다.
// 오래되면 tools/path유학자료만료.mjs가 알리고, 90일이 넘으면 앱이 인증 줄과 인증으로 푼 비자 서류 문장에 다시 확인하라고 띄운다(accreditationStale). 새 결과가 나오면 id · round · 과정마다의 status를 함께 고친다.
const accredited = (status) => Object.freeze({ id: 'accreditation-2025', status, round: 2025, source: ACCREDIT_2025, checkedAt: '2026-12-04' });
const ACCREDIT_COURSE = Object.freeze({ language: L('어학연수과정', 'language program'), undergraduate: L('학위과정', 'degree program') });

/** 과정의 인증 한 줄(대학 화면과 상담 자료가 함께 쓴다). 인증 값이 없으면 null. */
export function accreditationLine(p) {
  const a = p && p.accreditation;
  if (!a) return null;
  const c = ACCREDIT_COURSE[p.level] || ACCREDIT_COURSE.undergraduate;
  if (a.status === 'top') return L(`교육부와 법무부의 ${a.round}년 평가에서 우수 인증 대학으로 뽑혔어요(${c.ko}).`, `Top-certified by the Ministries of Education and Justice in the ${a.round} review (${c.en}).`);
  if (a.status === 'certified') return L(`교육부와 법무부가 인증한 대학이에요(${a.round}년 평가, ${c.ko}). 우수 인증 대학은 아니에요.`, `Certified by the Ministries of Education and Justice (${a.round} review, ${c.en}). Not a top-certified university.`);
  if (a.status === 'restricted') return L(`${a.round}년 평가에서 비자정밀 심사대학으로 정해져 1년 동안 비자 발급이 원칙적으로 막혀요.`, `Named a visa-restricted university in the ${a.round} review: as a rule, no student visas are issued for one year.`);
  return L(`${a.round}년 인증 대학 명단(${c.ko})에 없어요. 비자 심사에서 대학의 관리 능력과 내 학력 · 재정을 더 따져요.`, `Not on the ${a.round} certified list (${c.en}). Visa screening looks more closely at the school and at your education and finances.`);
}

/**
 * 인증 결과를 확인한 지 days일이 넘었는가(한국 날짜로 센다. 글과 서류의 isStalePost와 같은 셈이라 확인일 + 90일째까지는 새것이다).
 * 인증 결과는 요강 대조가 확인일을 올리지 않으니, 넘으면 대학 화면 · 내 길 · 준비 탭 · 물어보기가 그 결과로 푼 문장을 믿지 않게 알린다.
 * 인증 값이 없으면 false.
 */
export const ACCREDIT_STALE_DAYS = 90;
export function accreditationStale(a, now = new Date(), days = ACCREDIT_STALE_DAYS) {
  if (!a || typeof a.checkedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(a.checkedAt)) return false;
  const t = now instanceof Date ? now.getTime() : new Date(now).getTime();
  return Math.floor((t + 9 * 3600000) / 86400000) - Date.parse(a.checkedAt + 'T00:00:00Z') / 86400000 > days;
}

/** 나란히 보기 칸에 쓰는 짧은 말. 인증 값이 없으면 null. */
export function accreditationShort(p) {
  const s = p && p.accreditation && p.accreditation.status;
  return s === 'top' ? L('우수 인증', 'Top-certified') : s === 'certified' ? L('인증', 'Certified')
    : s === 'restricted' ? L('비자정밀 심사', 'Visa-restricted') : s === 'unlisted' ? L('명단에 없음', 'Not listed') : null;
}

// afterApply: 원서를 낸 뒤의 일정(과정의 source와 같은 모집요강의 전형 일정). 준비 탭의 다섯 단계(prep-ui.mjs)와 물어보기 근거가 함께 읽는다.
//   rounds: 차수마다 한 줄. round는 applyRounds의 시작 날이라, 접수 날짜를 고치면 여기도 같은 판에서 고쳐야 검사를 지난다.
//     interview [첫날, 끝날](학생이 나가거나 받아야 하는 면접. 없으면 null) · result 합격 발표 · pay [첫날, 마감](요강에 날짜가 없으면 null) · letter 표준입학허가서(날짜가 없으면 null)
//   starts: 수업 시작. notes: 그 단계에서 꼭 알아야 할 한두 문장(interview · result · pay · letter · visa · start). 날짜를 글에 되풀이하지 않는다.
//   payAbout: 요강이 등록금 때를 「1월 중순」처럼만 적은 과정의 그때 마지막 날. 화면에 보이지 않고, 지나면 비자 신청이 「지금」 단계가 된다.
export const AFTER_NOTES = Object.freeze(['interview', 'result', 'pay', 'letter', 'visa', 'start']);
const after = (starts, rounds, notes = {}, payAbout = null) => Object.freeze({
  starts, payAbout, notes: Object.freeze(notes),
  rounds: Object.freeze(rounds.map(([round, interview, result, pay, letter = null]) => Object.freeze({
    round, interview: interview && Object.freeze(interview), result, pay: pay && Object.freeze(pay), letter
  })))
});

export const MONEY_PERIODS = Object.freeze(['perSemester', 'perYear', 'oneTime']);
// costs는 비교 화면과 상담 자료도 직접 읽는 연간 원화다. 원자료의 금액은 annualizeWon으로 환산한다.
// 출처와 확인일은 같은 과정의 source와 checkedAt을 공유한다.
const YEARLY_COSTS = Object.freeze({ tuition: 'perYear', dorm: 'perYear', living: 'perYear' });
const ENTRY_AWARDS = Object.freeze({ ...YEARLY_COSTS, won: 'perSemester', tuitionRate: 'perSemester' });
const EXAMPLE_AWARDS = Object.freeze({ ...YEARLY_COSTS, won: 'oneTime', tuitionRate: 'perSemester' });
const ONE_TIME_LABELS = Object.freeze({
  application: L('전형료', 'Application fee'),
  'application-and-books': L('전형료와 교재비', 'Application and textbooks'),
  insurance: L('보험료', 'Insurance')
});
// 전북대 어학당은 일반 과정 안내에 연결된 인상 공지에서 2027년 봄 금액을 확인했다.
const JBNU_LANGUAGE_FEE_NOTICE = Object.freeze({
  title: L('전북대학교 한국어 연수과정 등록금 및 전형료 인상 안내', 'Jeonbuk National University Korean language tuition and application fee increase'),
  url: 'https://wz3.jbnu.ac.kr/bbs/lec_korean/1603/400331/artclView.do'
});

/** 첫해에 해당하는 원화로 환산한다. 학기당 금액은 실제 학기 수가 필요하며, 한 번 내는 금액은 한 번만 센다. */
export function annualizeWon(won, period, { semestersPerYear, paidSemesters } = {}) {
  if (!Number.isSafeInteger(won) || won < 0 || !MONEY_PERIODS.includes(period)) {
    throw new TypeError('Invalid study data: amount or period');
  }
  if (period !== 'perSemester') {
    if (paidSemesters !== undefined) throw new TypeError('Invalid study data: paidSemesters for ' + period);
    return won;
  }
  const count = paidSemesters === undefined ? semestersPerYear : paidSemesters;
  if (!Number.isSafeInteger(semestersPerYear) || semestersPerYear < 1 ||
      !Number.isSafeInteger(count) || count < 1 || count > semestersPerYear || !Number.isSafeInteger(won * count)) {
    throw new TypeError('Invalid study data: semester count or amount');
  }
  return won * count;
}

// 투그릭 환산(대조표 다.5, 12-05). 몽골은행 공식 환율에서 1원이 몇 투그릭인지(perWon)와 그 환율이 쓰이는 날(rateDate)이다.
// 자료 회차가 하루 두 번 고친다: tools/path자료/원문대조.mjs 받기가 환율을 받고, 확정이 아래 한 줄의 두 값만 바꾼다.
// 이 줄의 꼴을 바꾸면 그 도구의 환율고친글도 함께 고친다. 환율이 MNT_STALE_DAYS보다 오래되면 화면은 투그릭을 감춘다.
export const MNT_RATE = Object.freeze({ perWon: 2.71, rateDate: '2026-12-24', source: Object.freeze({ title: L('몽골은행 공식 환율', 'Bank of Mongolia official exchange rate'), url: 'https://www.mongolbank.mn/en/currency-rates' }) });
export const MNT_STALE_DAYS = 14;
/** 원화 1원의 투그릭 값으로 받아들이는 범위. 벗어나면 화면도 도구도 그 값을 쓰지 않는다. */
export const MNT_PER_WON_RANGE = Object.freeze([1, 6]);

/** 지금 화면에 쓸 환율. 꼴이 틀리거나, 한국 날짜로 MNT_STALE_DAYS보다 오래됐거나, 하루 넘게 앞선 날이면 null(투그릭을 감춘다). */
export function mntRateAt(rate, now = new Date()) {
  if (!rate || typeof rate !== 'object' || typeof rate.perWon !== 'number' || !(rate.perWon >= MNT_PER_WON_RANGE[0] && rate.perWon <= MNT_PER_WON_RANGE[1])) return null;
  if (!isDate(rate.rateDate) || !rate.source || !rate.source.url || !rate.source.title) return null;
  const t = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const age = Math.floor((t + 9 * 3600000) / 86400000) - Date.parse(rate.rateDate + 'T00:00:00Z') / 86400000;
  return age >= -1 && age <= MNT_STALE_DAYS ? rate : null;
}

/** 원화를 투그릭으로(반올림한 정수). 환율이 없으면 null. */
export const wonToMnt = (won, rate) => (rate && Number.isFinite(won) ? Math.round(won * rate.perWon) : null);

export const PROGRAMS = Object.freeze([
  {
    id: 'example-a-ug', example: true, name: L('예시대학 A', 'Example University A'), place: L('전북 전주', 'Jeonju, Jeonbuk'),
    region: 'local', level: 'undergraduate', visa: 'D-2', majors: L('경영 · 컴퓨터 · 간호', 'Business · Computing · Nursing'), image: 'univ-a',
    requires: { education: 'highschool', gradePct: 70, topik: 3 },
    periods: EXAMPLE_AWARDS, semestersPerYear: 2, tuitionBySemester: 'equal', scholarshipTerms: 2,
    costs: { tuition: 6400000, dorm: 1800000, living: 6000000 },
    scholarship: [{ topik: 3, tuitionRate: 0.3 }, { topik: 4, tuitionRate: 0.5 }],
    applyOpens: '2027-01-21', accreditation: null, source: null, checkedAt: null
  },
  {
    id: 'example-b-lang', example: true, name: L('예시대학 B 한국어교육원', 'Example University B Korean Language Institute'), place: L('전북 익산', 'Iksan, Jeonbuk'),
    region: 'local', level: 'language', visa: 'D-4', majors: L('한국어 과정 1년', 'One-year Korean language program'), image: 'univ-b',
    requires: { education: 'highschool', gradePct: 60, topik: 0 },
    periods: YEARLY_COSTS, costs: { tuition: 5200000, dorm: 1600000, living: 5400000 },
    scholarship: [],
    applyOpens: '2026-12-31', accreditation: null, source: null, checkedAt: null
  },
  {
    id: 'example-c-ug', example: true, name: L('예시대학 C', 'Example University C'), place: L('충남 천안', 'Cheonan, Chungnam'),
    region: 'local', level: 'undergraduate', visa: 'D-2', majors: L('기계 · 호텔 · 디자인', 'Mechanical · Hospitality · Design'), image: 'univ-c',
    requires: { education: 'highschool', gradePct: 75, topik: 4 },
    periods: EXAMPLE_AWARDS, semestersPerYear: 2, tuitionBySemester: 'equal', scholarshipTerms: 2,
    costs: { tuition: 6800000, dorm: 2000000, living: 6600000 },
    scholarship: [{ topik: 4, tuitionRate: 0.4 }, { topik: 5, tuitionRate: 0.6 }],
    applyOpens: '2027-02-04', accreditation: null, source: null, checkedAt: null
  },

  // ── 대학이 공개한 모집 요강에서 옮긴 실제 과정(2026-11-21 확인). 협약 대학이 아니다(partner: false). ──
  // 금액 · 일정 · 조건은 요강 원문에서 직접 읽은 값이다. 원문에 없는 값(생활비 등)은 null로 둔다.
  {
    id: 'jbnu-ug', example: false, partner: false, name: L('전북대학교', 'Jeonbuk National University'), place: L('전북 전주', 'Jeonju, Jeonbuk'),
    region: 'local', level: 'undergraduate', visa: 'D-2', majors: L('신입학 · 외국인 전형', 'Freshman · international admission'),
    intake: '2027-spring', term: L('2027년 3월 입학', 'March 2027 intake'), image: null, tone: 'lapis',
    requires: { education: 'highschool', gradePct: 0, topik: 2 },
    requiresNote: L('TOPIK 2급으로 입학하면 입학 직후 전북대 한국어연수과정 2개 학기를 꼭 들어야 해요. 국내 한국어학당 4급반 수료나 전북대 자체시험 2급으로도 지원할 수 있어요. 고교 성적의 최저 기준은 없고 서류와 면접 총점 60점 이상이 합격 기준이에요. 검정고시는 인정하지 않아요. 졸업하려면 TOPIK 4급이 필요해요.',
      'If you enter with TOPIK level 2, you must complete two terms of the university’s Korean language program right after admission. Completing level 4 at a Korean language institute in Korea, or level 2 on the university’s own test, also qualifies. There is no minimum school grade; you need 60 points or more across document review and interview. School-leaving equivalency exams are not accepted. TOPIK level 4 is required to graduate.'),
    periods: ENTRY_AWARDS, semestersPerYear: 2, tuitionBySemester: 'equal', scholarshipTerms: 1,
    costs: { tuition: annualizeWon(2016000, 'perSemester', { semestersPerYear: 2 }), dorm: annualizeWon(1377240, 'perSemester', { semestersPerYear: 2 }), living: null }, dormLabel: L('두 학기 · 3인실 · 평일 세 끼 포함', 'Two semesters · triple room · weekday meals included'),
    oneTimeCosts: [{ kind: 'application', won: 80000, period: 'oneTime' }],
    costsNote: L('등록금은 인문 · 사회과학 · 경상대학 기준이에요(한 학기 2,016,000원). 공과대학은 한 학기 2,704,000원, 예술대학은 2,779,000원이에요. 기숙사는 2027년 1학기 참빛관 3인실, 평일 세 끼 포함 한 학기 1,377,240원 기준이에요(관리비 661,200원, 식비 716,040원). 남학생은 식사 없는 대동관 2인실(한 학기 595,000원)도 신청할 수 있어요. 이 금액은 전북대 생활관 누리집(likehome.jbnu.ac.kr) 공지에 있고 학사일정에 따라 조금 바뀔 수 있어요. 등록금은 2026학년도 2학기 금액이라 2027년에는 달라질 수 있어요.',
      'Tuition is for humanities, social sciences and commerce (₩2,016,000 per semester). Engineering is ₩2,704,000 and arts ₩2,779,000 per semester. The dormitory figure is Chambit Hall for spring 2027, triple room with three weekday meals, ₩1,377,240 per semester (room ₩661,200, meals ₩716,040). Male students can also apply for a double room in Daedong Hall without meals (₩595,000 per semester). These fees are posted on the dormitory site (likehome.jbnu.ac.kr) and may shift slightly. Tuition is for the second semester of 2026 and may change in 2027.'),
    scholarship: [{ topik: 5, won: 820500 }, { topik: 6, won: 2016000 }],
    scholarshipNote: L('신입생 장학금은 첫 학기에만 줘요. TOPIK 5급은 수업료2의 50%(인문 계열 820,500원), 6급은 첫 학기 등록금 전액이에요. 그 밖의 급수는 예산 범위 안에서 수업료1(375,000원)을 면제받을 수 있어요. 3월 입학은 2026-12-23까지 성적표를 낸 학생만 받을 수 있고, 이 기한은 지났어요.',
      'Freshman scholarships apply to the first semester only. TOPIK level 5 waives 50% of Tuition 2 (₩820,500 for humanities); level 6 waives the full first-semester tuition. Other levels may have Tuition 1 (₩375,000) waived within the budget. For March entry, only students who submitted a score report by 2026-12-23 can receive it, and that deadline has passed.'),
    applyOpens: null, applyRounds: [['2026-09-21', '2026-10-02'], ['2026-11-09', '2026-11-20']],
    applyNote: L('2027년 3월 입학 접수는 2026-11-20에 끝났어요. 9월 입학 요강은 아직 나오지 않았어요.', 'Applications for March 2027 closed on 2026-11-20. The guide for September entry has not been published yet.'),
    afterApply: after('2027-03-02', [
      ['2026-09-21', ['2026-10-29', '2026-10-30'], '2026-11-13', null],
      ['2026-11-09', ['2026-12-17', '2026-12-18'], '2027-01-06', null]
    ], {
      interview: L('외국에 있으면 전화나 화상으로 봐요. 시간은 며칠 앞서 이메일과 전북대 누리집으로 알려 줘요.', 'If you are abroad, it is by phone or video call. The time is announced a few days earlier by email and on the university website.'),
      result: L('이메일과 전북대 누리집으로 알려 줘요.', 'Announced by email and on the university website.'),
      pay: L('1월 중순에 낼 예정이에요. 정확한 날짜는 대학이 12월에 알려 줘요.', 'Expected in mid-January. The university announces the exact dates in December.'),
      letter: L('등록금을 내고 원본 서류를 모두 낸 뒤에 받아요. 졸업예정자는 졸업증명서와 학력인증서를 낸 뒤에 받아요.', 'You get it after paying tuition and submitting every original document. If you are about to graduate, after submitting the graduation certificate and diploma verification.'),
      visa: L('외국에 있는 합격자는 1월에서 2월 사이에 신청해요.', 'Admitted students abroad apply between January and February.')
    }, '2027-01-20'),
    accreditation: accredited('certified'), checkedAt: '2026-12-25', postedAt: '2026-11-21',
    source: { title: L('전북대학교 2027학년도 전기 학부 외국인특별전형 모집요강', 'Jeonbuk National University, Spring 2027 undergraduate international admissions guide'), url: 'https://ioffice.jbnu.ac.kr/bbs/ioffice/5310/401304/artclView.do' }
  },
  {
    id: 'jbnu-lang', example: false, partner: false, name: L('전북대학교 한국어학당', 'Jeonbuk National University Korean Language Institute'), place: L('전북 전주', 'Jeonju, Jeonbuk'),
    region: 'local', level: 'language', visa: 'D-4', majors: L('한 학기 10주', '10 weeks per term'),
    intake: '2027-spring', term: L('2027년 봄학기', 'Spring term 2027'), image: null, tone: 'lapis',
    requires: { education: 'highschool', gradePct: 0, topik: 0 },
    requiresNote: L('한국어를 전혀 몰라도 지원할 수 있고 배치시험으로 반을 정해요. 고등학교 졸업(예정) 이상이면 돼요. 2개 학기 이상 등록하면 어학연수(D-4) 비자를 신청할 수 있어요.',
      'You can apply with no Korean at all; a placement test decides your class. A high school diploma (or expected graduation) is enough. Registering for two or more terms lets you apply for the language training (D-4) visa.'),
    periods: YEARLY_COSTS, semestersPerYear: 4,
    costs: { tuition: annualizeWon(1400000, 'perSemester', { semestersPerYear: 4 }), dorm: null, living: null },
    oneTimeCosts: [{ kind: 'application', won: 70000, period: 'oneTime', source: JBNU_LANGUAGE_FEE_NOTICE }],
    costsNote: L('수업료는 한 학기 1,400,000원이고 한 해 네 학기예요(2027년 봄학기부터 오른 금액). 전형료는 70,000원이에요. 기숙사비는 3인실, 평일 세 끼 포함 「1학기 약 100만 원」이라고만 안내해 한 해 금액을 알 수 없어서 합계에 넣지 않았어요.',
      'Tuition is ₩1,400,000 per term, four terms a year (raised from spring 2027). The application fee is ₩70,000. The institute only says the dormitory is “about ₩1,000,000 per term” for a triple room with three weekday meals, so the yearly cost is unknown and not included in the total.'),
    scholarship: [],
    applyOpens: null, applyRounds: [['2026-11-30', '2026-12-11'], ['2026-12-12', '2026-12-25']],
    applyNote: L('봄학기 접수는 2026-11-30부터 12-25까지예요. 수업은 2027-03-02에 시작해요. 이번 접수를 놓치면 여름학기(2027-06-02 개강) 접수가 2027-03-01부터 03-26까지예요. 일정은 바뀔 수 있어요.', 'Spring term applications opened on 2026-11-30, and the last deadline is 12-25. Classes start on 2027-03-02. If you miss it, the summer term (classes from 2027-06-02) takes applications from 2027-03-01 to 03-26. Dates may change.'),
    afterApply: after('2027-03-02', [
      ['2026-11-30', null, '2026-12-23', ['2026-12-23', '2026-12-30']],
      ['2026-12-12', null, '2027-01-06', ['2027-01-06', '2027-01-13']]
    ], {
      interview: L('면접 없이 서류로 뽑아요.', 'There is no interview; places are decided on documents.'),
      result: L('지원한 사람마다 따로 알려 줘요.', 'Each applicant is told individually.'),
      letter: L('등록금을 낸 것을 확인한 뒤에 줘요.', 'Issued after your tuition payment is confirmed.'),
      visa: L('이 비자는 나오는 데 한 달 넘게 걸려요. 여유를 두고 신청하세요.', 'This visa takes a month or more, so apply early.')
    }),
    accreditation: accredited('certified'), checkedAt: '2026-12-25', postedAt: '2026-11-21',
    source: { title: L('전북대학교 한국어학당 한국어 연수과정 안내', 'Jeonbuk National University Korean Language Institute program guide'), url: 'https://wz3.jbnu.ac.kr/lec_korean/10877/subview.do' }
  },
  {
    id: 'wku-ug', example: false, partner: false, name: L('원광대학교', 'Wonkwang University'), place: L('전북 익산', 'Iksan, Jeonbuk'),
    region: 'local', level: 'undergraduate', visa: 'D-2', majors: L('신입학 · 외국인 전형', 'Freshman · international admission'),
    intake: '2027-spring', term: L('2027년 3월 입학', 'March 2027 intake'), image: null, tone: 'meadow',
    requires: { education: 'highschool', gradePct: 0, topik: 0 },
    requiresNote: L('입학할 때 TOPIK은 필수가 아니에요(성적이 있는 사람만 내요). 졸업하려면 TOPIK 4급(예체능 3급) 이상이나 그에 맞는 조건 하나를 채워야 해요. 고교 성적의 최저 기준은 없고 서류와 면접 총점 60점 이상이 합격 기준이에요.',
      'TOPIK is not required for admission (submit a score only if you have one). To graduate you need TOPIK level 4 (level 3 for arts and sports) or one equivalent condition. There is no minimum school grade; you need 60 points or more across document review and interview.'),
    periods: ENTRY_AWARDS, semestersPerYear: 2, tuitionBySemester: Object.freeze([3248000, 3131000]), scholarshipTerms: 1,
    costs: { tuition: 6379000, dorm: annualizeWon(833000, 'perSemester', { semestersPerYear: 2 }), living: null }, dormLabel: L('두 학기 · 2인실 · 식비 별도', 'Two semesters · double room · meals extra'),
    oneTimeCosts: [{ kind: 'application', won: 100000, period: 'oneTime' }],
    costsNote: L('등록금은 인문 · 사회 계열 기준이에요(첫 학기 3,248,000원, 다음 학기 3,131,000원). 공학 · 예능 계열은 첫 학기 4,375,000원이에요. 기숙사는 2027년 1학기 학생생활관 2인실 관리비 한 학기 833,000원 기준이고 식비는 따로예요(하루 세 끼 한 학기 1,107,000원). 이 금액은 학생생활관 누리집(dorm.wku.ac.kr) 공지에 있어요. 등록금은 2026학년도 금액이라 2027년에는 오를 수 있어요.',
      'Tuition is for humanities and social sciences (₩3,248,000 for the first semester, ₩3,131,000 after). Engineering and arts are ₩4,375,000 for the first semester. The dormitory figure is the residence hall double room fee for spring 2027, ₩833,000 per semester; meals are extra (₩1,107,000 per semester for three meals a day). These fees are posted on the residence hall site (dorm.wku.ac.kr). Tuition is for 2026 and may rise in 2027.'),
    scholarship: [{ topik: 3, won: 1624000 }, { topik: 4, won: 1948800 }, { topik: 5, won: 3248000 }],
    scholarshipNote: L('4년제 신입학 기준이에요. TOPIK 3급 이상은 등록금의 50%, 4급 이상은 60%, 5급 이상은 100%를 깎아 줘요. 요강에 기간이 적혀 있지 않아 첫 학기 등록금으로만 계산했어요. 재학생 장학금은 직전 학기 성적과 TOPIK 기준이 따로 있어요.',
      'For four-year freshman admission. TOPIK level 3 or higher waives 50% of tuition, level 4 or higher 60%, level 5 or higher 100%. The guide does not state the period, so this is calculated on the first semester only. Scholarships for continuing students have separate grade and TOPIK criteria.'),
    applyOpens: null, applyRounds: [['2026-11-23', '2026-11-27'], ['2026-12-28', '2026-12-31']],
    applyNote: L('1차 접수(2026-11-23~11-27)는 끝났어요. 2차는 2026-12-28부터 12-31까지예요. 방문이나 우편으로 접수해요. 요강 파일 이름에 「(안)」이 붙어 있어 일정이 바뀔 수 있어요.',
      'Round 1 (2026-11-23 to 11-27) has closed. Round 2 runs 2026-12-28 to 12-31. Apply in person or by post. The guide file is marked as a draft, so dates may change.'),
    afterApply: after('2027-03-02', [
      ['2026-11-23', ['2026-12-04', '2026-12-04'], '2026-12-11', ['2027-01-25', '2027-01-27'], '2027-01-29'],
      ['2026-12-28', ['2027-01-08', '2027-01-08'], '2027-01-15', ['2027-01-25', '2027-01-27'], '2027-01-29']
    ], {
      interview: L('한국에 있으면 직접 가서, 외국에 있으면 전화나 화상으로 봐요. 시간과 장소는 따로 알려 주지 않고 원광대 누리집에 올려요.', 'In person if you are in Korea, by phone or video call if you are abroad. The time and place are posted on the university website; you are not contacted individually.'),
      result: L('따로 연락하지 않아요. 원광대 누리집(www.wku.ac.kr)에서 확인하세요.', 'You are not contacted individually. Check the university website (www.wku.ac.kr).'),
      pay: L('이 기간에 내지 않으면 합격이 취소돼요.', 'If you do not pay in this period, you lose your place.'),
      letter: L('대학이 잔고증명서를 확인한 뒤에 줘요.', 'Issued after the university checks your bank balance certificate.')
    }),
    accreditation: accredited('certified'), checkedAt: '2026-12-25', postedAt: '2026-11-21',
    source: { title: L('원광대학교 2027학년도 1학기(3월) 외국인 학부 신(편)입학 모집요강', 'Wonkwang University, Spring 2027 undergraduate international admissions guide'), url: 'https://ipsi.wku.ac.kr/detail.do?menuurl=qBExJT7yxTZkr1QAFxkj1g%3D%3D&board_seq=9786' }
  },
  {
    id: 'wku-lang', example: false, partner: false, name: L('원광대학교 한국문화교육센터', 'Wonkwang University Korean Culture Education Center'), place: L('전북 익산', 'Iksan, Jeonbuk'),
    region: 'local', level: 'language', visa: 'D-4', majors: L('한 학기 10주', '10 weeks per term'),
    intake: '2027-spring', term: L('2027년 봄학기', 'Spring term 2027'), image: null, tone: 'meadow',
    requires: { education: 'highschool', gradePct: 0, topik: 0 },
    requiresNote: L('고등학교 졸업 이상이면 지원할 수 있고 한국어 조건은 없어요. 어학연수(D-4-1) 비자를 받으려면 두 학기 이상 등록해야 해요.',
      'A high school diploma is enough and there is no Korean requirement. To get the language training (D-4-1) visa you must register for at least two terms.'),
    periods: YEARLY_COSTS, semestersPerYear: 4,
    costs: { tuition: annualizeWon(1100000, 'perSemester', { semestersPerYear: 4 }), dorm: null, living: null },
    oneTimeCosts: [
      { kind: 'application-and-books', won: 100000, period: 'oneTime' },
      { kind: 'insurance', won: 100000, period: 'oneTime' }
    ],
    costsNote: L('수강료는 한 학기 1,100,000원이고 한 해 네 학기예요. 처음 한 번 전형료 · 교재비 100,000원과 보험료 100,000원을 더 내요(요강의 한 해 합계 4,600,000원). 기숙사 2인실 관리비는 대학 정규 학기(방학 제외) 한 학기에 833,000원이고 식비는 따로예요(한 학기 하루 한 끼 491,000원, 세 끼 1,107,000원). 이 금액은 학생생활관 누리집(dorm.wku.ac.kr) 공지에 있어요. 연수는 방학에도 이어져 한 해 기숙사비를 알 수 없어서 합계에 넣지 않았어요.',
      'Tuition is ₩1,100,000 per term, four terms a year. You also pay a one-time ₩100,000 for application and textbooks and ₩100,000 for insurance (the guide’s yearly total is ₩4,600,000). The double-room dormitory fee is ₩833,000 per regular university semester (excluding vacations), with meals extra (₩491,000 per semester for one meal a day, ₩1,107,000 for three), as posted on the residence hall site (dorm.wku.ac.kr). Language terms continue through vacations, so the yearly dormitory cost is unknown and not included in the total.'),
    scholarship: [],
    scholarshipNote: L('연수 과정 자체의 장학금은 요강에 없어요. 두 학기 이상 수료하고 원광대 학부에 들어가면 첫 학기 등록금을 100% 깎아 줘요.',
      'The guide lists no scholarship for the language program itself. If you complete two or more terms and enter Wonkwang University as an undergraduate, the first semester’s tuition is fully waived.'),
    applyOpens: null, applyRounds: [['2026-12-01', '2026-12-28']],
    applyNote: L('봄학기 서류 접수는 2026-12-01부터 12-28까지예요. 수업은 2027-03-02에 시작해요. 이번 접수를 놓치면 여름학기(2027-06-02 개강) 접수가 2027-03-02부터 03-30까지예요. 일정은 바뀔 수 있어요.',
      'Documents for the spring term are accepted from 2026-12-01 to 12-28. Classes start on 2027-03-02. If you miss it, the summer term (classes from 2027-06-02) takes applications from 2027-03-02 to 03-30. Dates may change.'),
    afterApply: after('2027-03-02', [
      ['2026-12-01', ['2026-12-30', '2026-12-31'], '2027-01-05', ['2027-01-05', '2027-01-10']]
    ], {
      interview: L('서류평가(12-28~12-29) 다음에 봐요. 본인이 직접 봐야 하고, 대리 면접이나 유학원과 함께 본 것이 드러나면 합격이 취소돼요.', 'Held after document review (12-28 to 12-29). You must take it yourself; a stand-in or an agency sitting in cancels the admission.'),
      letter: L('등록금을 낸 뒤에 줘요.', 'Issued after you pay tuition.'),
      start: L('개강하고 7일 안에 한국에 들어오지 못하면 등록이 취소돼요(전쟁 같은 특별한 경우는 빼고).', 'If you cannot enter Korea within 7 days of the first class, your registration is cancelled (except in special cases such as war).')
    }),
    accreditation: accredited('certified'), checkedAt: '2026-12-25', postedAt: '2026-11-21',
    source: { title: L('2027학년도 원광대학교 한국문화교육센터 모집요강', 'Wonkwang University Korean Culture Education Center admissions guide, 2027'), url: 'https://kocult.wku.ac.kr/?page_id=842' }
  },
  {
    id: 'jj-ug', example: false, partner: false, name: L('전주대학교', 'Jeonju University'), place: L('전북 전주', 'Jeonju, Jeonbuk'),
    region: 'local', level: 'undergraduate', visa: 'D-2', majors: L('신입학 · 외국인 전형', 'Freshman · international admission'),
    intake: '2027-spring', term: L('2027년 3월 입학', 'March 2027 intake'), image: null, tone: 'ink',
    requires: { education: 'highschool', gradePct: 0, topik: 2 },
    requiresNote: L('TOPIK 2급이 없어도 세종학당 초급2 이상, 사회통합프로그램 2단계, 전주대 한국어학당 3급 이상 수료, 대학 자체 시험(JJ-TOPIK) 합격 같은 조건 가운데 하나로 지원할 수 있어요. TOPIK 2급 이하로 입학하면 두 학기, 3급이면 한 학기 동안 한국어 집중교육을 꼭 들어야 해요. 고교 성적의 최저 기준은 없고 서류평가 60점 이상이 합격 기준이에요. 졸업 전까지 TOPIK 4급을 따야 하고, 따지 못하면 국제처가 정한 기준을 채워야 졸업할 수 있어요.',
      'Without TOPIK level 2 you can still apply through one of several alternatives, such as King Sejong Institute Beginner 2 or higher, KIIP level 2, completing level 3 at the university’s Korean language institute, or passing the university’s own test (JJ-TOPIK). Entering with TOPIK level 2 or lower requires two semesters of intensive Korean; level 3 requires one. There is no minimum school grade; you need 60 points or more in document review. You need TOPIK level 4 before graduating; without it you can graduate only by meeting criteria set by the Office of International Affairs.'),
    periods: ENTRY_AWARDS, semestersPerYear: 2, tuitionBySemester: 'equal', scholarshipTerms: 1,
    costs: { tuition: annualizeWon(3665000, 'perSemester', { semestersPerYear: 2 }), dorm: annualizeWon(869000, 'perSemester', { semestersPerYear: 2 }), living: null }, dormLabel: L('두 학기 · 2인실 · 식비 별도', 'Two semesters · double room · meals extra'),
    oneTimeCosts: [{ kind: 'application', won: 120000, period: 'oneTime' }],
    costsNote: L('등록금은 인문 · 사회과학 · 경영 계열 기준이에요(한 학기 3,665,000원). 관광 · 의과학 · 체육 계열은 한 학기 4,302,000원, 공학 · 디자인 · 소프트웨어 계열은 4,788,000원이에요. 보험료와 기타경비는 들어 있지 않아요. 기숙사는 스타빌 2인실 한 학기(16주) 869,000원 기준이고 식비는 들어 있지 않아요. 모두 2026학년도 금액이라 달라질 수 있어요.',
      'Tuition is for humanities, social sciences and business (₩3,665,000 per semester). Tourism, medical sciences and sports are ₩4,302,000 and engineering, design and software ₩4,788,000 per semester. Insurance and other fees are not included. The dormitory figure is a Star Ville double room, ₩869,000 per 16-week semester, without meals. All amounts are for 2026 and may change.'),
    scholarship: [{ topik: 0, won: 1466000 }, { topik: 3, won: 1832500 }, { topik: 4, won: 2565500 }, { topik: 5, won: 3665000 }],
    scholarshipNote: L('입학하는 학기에만 주는 장학금이에요. 신입생은 모두 등록금의 40%를 깎아 주고, TOPIK 3급은 50%, 4급은 70%, 5급 이상은 100%예요. 다음 학기부터는 TOPIK 급수와 직전 학기 성적으로 25%에서 100%까지 정해요.',
      'These apply to the entry semester only. Every freshman gets 40% off tuition; TOPIK level 3 gets 50%, level 4 gets 70%, and level 5 or higher gets 100%. From the next semester, 25% to 100% is decided by TOPIK level and the previous semester’s grades.'),
    applyOpens: null, applyRounds: [['2026-10-12', '2026-10-21'], ['2026-12-01', '2026-12-11'], ['2027-01-04', '2027-01-13']],
    applyNote: L('1차 접수는 끝났어요. 2차는 2026-12-01부터 12-11까지, 3차는 2027-01-04부터 01-13까지예요. 서류는 기한까지 국제처에 도착해야 해요.', 'Round 1 has closed. Round 2 runs 2026-12-01 to 12-11 and round 3 runs 2027-01-04 to 01-13. Documents must arrive at the international office by the deadline.'),
    afterApply: after('2027-03-02', [
      ['2026-10-12', null, '2026-11-11', ['2026-11-16', '2026-11-20']],
      ['2026-12-01', null, '2027-01-06', ['2027-01-11', '2027-01-15']],
      ['2027-01-04', null, '2027-01-20', ['2027-01-21', '2027-01-25']]
    ], {
      interview: L('원서와 함께 올린 면접 동영상으로 봐요. 따로 나가지 않아요.', 'Based on the interview video you upload with the application. There is no separate interview.'),
      result: L('원서를 낸 사이트(oia.jj.ac.kr)에 로그인해서 확인하세요.', 'Log in to the application site (oia.jj.ac.kr) to check.'),
      pay: L('내는 방법은 같은 사이트의 공지에 올라와요.', 'How to pay is posted on the same site.'),
      letter: L('등록금과 재정 서류를 확인한 뒤 차례로 보내 줘요.', 'Sent in turn after your tuition and financial documents are checked.')
    }),
    accreditation: accredited('certified'), checkedAt: '2026-12-25', postedAt: '2026-11-21',
    source: { title: L('2027학년도 전주대학교 전기 외국인 신 · 편입학 특별전형 모집요강', 'Jeonju University, Spring 2027 international admissions guide'), url: 'https://www.jj.ac.kr/global/admission/guidelines.do' }
  }
].map(p => Object.freeze({
  ...p, requires: Object.freeze(p.requires), costs: Object.freeze(p.costs), scholarship: Object.freeze(p.scholarship.map(Object.freeze)),
  // 요강 하나의 수치를 옮긴 항목은 그 과정의 근거와 확인일을 함께 갱신한다.
  oneTimeCosts: Object.freeze((p.oneTimeCosts ?? []).map(item => Object.freeze({
    source: p.source, checkedAt: p.checkedAt, label: ONE_TIME_LABELS[item.kind], ...item
  })))
})));

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 200;
const isPair = (v) => isObj(v) && isText(v.ko) && isText(v.en);
const isLong = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 600;
const isNote = (v) => isObj(v) && isLong(v.ko) && isLong(v.en);
const isWon = (v) => Number.isSafeInteger(v) && v >= 0 && v <= 1000000000;
const isLevel = (v) => Number.isInteger(v) && v >= 0 && v <= MAX_TOPIK;
const isHttps = (v) => { try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; } };
const isSource = (v) => isObj(v) && isPair(v.title) && isHttps(v.url);
const isAccreditation = (a, example) => a === null || (!example && isObj(a) && isText(a.id) && ACCREDIT_STATUS.includes(a.status) &&
  Number.isInteger(a.round) && a.round >= 2012 && a.round <= 2100 && isSource(a.source) && isDate(a.checkedAt));
const fail = (m) => { throw new TypeError('Invalid study data: ' + m); };
const isSpan = (v) => Array.isArray(v) && v.length === 2 && v.every(isDate) && v[0] <= v[1];
/** 원서를 낸 뒤의 일정: 차수가 요강의 접수 차수와 하나씩 맞고, 날이 접수 마감 → 면접 → 발표 → 등록금 → 입학허가서 → 수업 차례여야 한다. */
function isAfterApply(a, p) {
  if (!isObj(a) || !isDate(a.starts) || !isObj(a.notes) || !Array.isArray(a.rounds) || !Array.isArray(p.applyRounds)) return false;
  if (!Object.entries(a.notes).every(([k, v]) => AFTER_NOTES.includes(k) && isNote(v))) return false;
  if (a.rounds.length !== p.applyRounds.length) return false;
  if (a.payAbout !== null && !(isDate(a.payAbout) && a.payAbout < a.starts && a.rounds.every((r) => r && r.pay === null && r.result < a.payAbout))) return false;
  return a.rounds.every((r, i) => {
    const [opens, closes] = p.applyRounds[i];
    if (!isObj(r) || r.round !== opens || !isDate(r.result)) return false;
    if (!(r.interview === null || isSpan(r.interview)) || !(r.pay === null || isSpan(r.pay)) || !(r.letter === null || isDate(r.letter))) return false;
    const days = [closes, ...(r.interview || []), r.result, ...(r.pay || []), ...(r.letter ? [r.letter] : []), a.starts];
    return days.every((d, j) => j === 0 || days[j - 1] <= d);
  });
}

export function financeRule(rules, visa, region) {
  return rules.find((r) => r.kind === 'finance' && r.status === 'in-force' && r.visa === visa && r.region === region) || null;
}
export function announcedRules(rules, kind) {
  return rules.filter((r) => r.status === 'announced' && r.kind === kind);
}
/** 단계에 따로 적힌 단위가 있으면 과정 공통 단위보다 먼저 적용한다. */
export function scholarshipPeriod(program, step) {
  return Object.hasOwn(step, 'period') ? step.period : program.periods?.[step.won !== undefined ? 'won' : 'tuitionRate'];
}
/** 첫해 장학금. 비율은 지급 대상 학기의 실제 등록금에만 적용하고, 학기별로 원 단위로 반올림한다. */
export function scholarshipAmount(program, step) {
  const { semestersPerYear, scholarshipTerms, tuitionBySemester, costs } = program;
  if (!isObj(step) || !isWon(costs?.tuition)) fail('scholarship amount ' + program.id);
  const fixed = step.won !== undefined;
  if (fixed) {
    if (!isWon(step.won) || step.won <= 0 || step.won > costs.tuition || step.tuitionRate !== undefined) {
      fail('scholarship amount ' + program.id);
    }
  } else if (typeof step.tuitionRate !== 'number' || !(step.tuitionRate > 0 && step.tuitionRate <= 1)) {
    fail('scholarship rate ' + program.id);
  }
  const period = scholarshipPeriod(program, step);
  if (period !== 'perSemester') {
    if (!fixed && period !== 'perYear') fail('scholarship rate period ' + program.id);
    return annualizeWon(fixed ? step.won : Math.round(costs.tuition * step.tuitionRate), period);
  }
  if (!Number.isSafeInteger(scholarshipTerms) || scholarshipTerms < 1 || scholarshipTerms > semestersPerYear) {
    fail('scholarship terms ' + program.id);
  }
  const atTuition = (tuition) => {
    if (!isWon(tuition) || (fixed && step.won > tuition)) fail('scholarship exceeds semester tuition ' + program.id);
    return fixed ? step.won : Math.round(tuition * step.tuitionRate);
  };
  if (tuitionBySemester === 'equal') {
    return annualizeWon(atTuition(costs.tuition / semestersPerYear), period, { semestersPerYear, paidSemesters: scholarshipTerms });
  }
  if (!Array.isArray(tuitionBySemester) || tuitionBySemester.length !== semestersPerYear) fail('tuition schedule ' + program.id);
  return tuitionBySemester.slice(0, scholarshipTerms).reduce((sum, tuition) => sum + atTuition(tuition), 0);
}
export function proofRule(rules, visa) {
  return rules.find((r) => r.kind === 'finance-proof' && r.status === 'in-force' && !r.stale && r.visa === visa) || null;
}
export function programById(programs, id) {
  return programs.find((p) => p.id === id) || null;
}

/** 자료의 약속을 검사한다. 어기면 던진다(틀린 자료로 화면을 그리지 않는다). */
export function validateStudyData(rules, programs) {
  if (!Array.isArray(rules) || !Array.isArray(programs)) fail('lists');
  const ruleIds = new Set();
  for (const r of rules) {
    if (!isObj(r) || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(r.id) || ruleIds.has(r.id)) fail('rule id');
    ruleIds.add(r.id);
    if (!RULE_STATUS.includes(r.status) || !isDate(r.basis) || !isDate(r.checkedAt) || !isSource(r.source)) fail('rule source ' + r.id);
    if (r.kind === 'finance') { if (!VISAS.includes(r.visa) || !REGIONS.includes(r.region) || !isWon(r.won) || typeof r.inCurrentGuide !== 'boolean') fail('finance rule ' + r.id); }
    else if (r.kind === 'finance-waiver') { if (!isLevel(r.topik)) fail('waiver rule ' + r.id); }
    else if (r.kind === 'finance-proof') { if (!VISAS.includes(r.visa) || ![r.issuedWithinDays, r.heldDays].every((d) => Number.isInteger(d) && d > 0 && d <= 366)) fail('proof rule ' + r.id); }
    else fail('rule kind ' + r.id);
  }
  const seenFinance = new Set();
  for (const r of rules) if (r.kind === 'finance' && r.status === 'in-force') {
    const key = r.visa + '/' + r.region;
    if (seenFinance.has(key)) fail('duplicate finance rule ' + key);
    seenFinance.add(key);
  }
  const ids = new Set();
  for (const p of programs) {
    if (!isObj(p) || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(p.id) || ids.has(p.id)) fail('program id');
    ids.add(p.id);
    if (typeof p.example !== 'boolean' || !isPair(p.name) || !isPair(p.place) || !isPair(p.majors)) fail('program text ' + p.id);
    if (!REGIONS.includes(p.region) || !LEVELS.includes(p.level) || !VISAS.includes(p.visa)) fail('program kind ' + p.id);
    if (p.example ? !IMAGE_IDS.includes(p.image) : !(p.image === null || IMAGE_IDS.includes(p.image))) fail('program image ' + p.id);
    if (!(p.tone === undefined || TONES.includes(p.tone))) fail('program tone ' + p.id);
    for (const key of ['term', 'requiresNote', 'costsNote', 'scholarshipNote', 'applyNote', 'dormLabel']) if (!(p[key] === undefined || p[key] === null || isNote(p[key]))) fail('program ' + key + ' ' + p.id);
    if (!(p.partner === undefined || typeof p.partner === 'boolean') || (p.example && p.partner)) fail('program partner ' + p.id);
    if (p.semestersPerYear !== undefined && !(Number.isSafeInteger(p.semestersPerYear) && p.semestersPerYear > 0)) fail('program semesters per year ' + p.id);
    if (p.scholarshipTerms !== undefined && !(Number.isSafeInteger(p.scholarshipTerms) && p.scholarshipTerms > 0 && p.scholarshipTerms <= p.semestersPerYear)) fail('program scholarship terms ' + p.id);
    if ((p.level === 'language') !== (p.visa === 'D-4')) fail('program visa ' + p.id);
    const q = p.requires;
    if (!isObj(q) || q.education !== 'highschool' || !Number.isInteger(q.gradePct) || q.gradePct < 0 || q.gradePct > 100 || !isLevel(q.topik)) fail('program requires ' + p.id);
    const c = p.costs;
    const known = (v) => isWon(v) || (!p.example && v === null);
    if (!isObj(c) || !isWon(c.tuition) || !known(c.dorm) || !known(c.living)) fail('program costs ' + p.id);
    if (!Array.isArray(p.oneTimeCosts)) fail('one-time costs ' + p.id);
    const chargeKinds = new Set();
    for (const item of p.oneTimeCosts) {
      if (!isObj(item) || !Object.hasOwn(ONE_TIME_LABELS, item.kind) || chargeKinds.has(item.kind) || !isPair(item.label) ||
          !isWon(item.won) || item.period !== 'oneTime' || !isSource(item.source) || !isDate(item.checkedAt)) {
        fail('one-time cost ' + p.id);
      }
      chargeKinds.add(item.kind);
    }
    if (chargeKinds.has('application') && chargeKinds.has('application-and-books')) fail('duplicate application fee ' + p.id);
    if (!isObj(p.periods) || Object.keys(YEARLY_COSTS).some(key => p.periods[key] !== 'perYear')) fail('annual cost period ' + p.id);
    for (const kind of ['won', 'tuitionRate']) {
      if (Object.hasOwn(p.periods, kind) && !MONEY_PERIODS.includes(p.periods[kind])) fail('scholarship period ' + p.id);
    }
    if (p.tuitionBySemester === 'equal') {
      if (!Number.isInteger(c.tuition / p.semestersPerYear)) fail('unequal semester tuition ' + p.id);
    } else if (p.tuitionBySemester !== undefined) {
      const fees = p.tuitionBySemester;
      if (!Array.isArray(fees) || fees.length !== p.semestersPerYear || !Array.from(fees).every(isWon) ||
          fees.reduce((sum, fee) => sum + fee, 0) !== c.tuition) fail('tuition schedule ' + p.id);
    }
    if (!Array.isArray(p.scholarship)) fail('program scholarship ' + p.id);
    // 정액과 비율 모두 periods에 기준 단위가 있어야 한다. 해당 단계에서 받는 첫해 금액끼리 비교한다.
    let last = -1, lastAmount = 0;
    for (const s of p.scholarship) {
      if (!isObj(s)) fail('scholarship steps ' + p.id);
      if (!isLevel(s.topik) || s.topik <= last || (s.topik !== 0 && s.topik < q.topik)) fail('scholarship steps ' + p.id);
      const amount = scholarshipAmount(p, s);
      if (!(amount > lastAmount && amount <= c.tuition)) fail('scholarship steps ' + p.id);
      last = s.topik; lastAmount = amount;
    }
    if (!(p.applyOpens === null || isDate(p.applyOpens))) fail('program dates ' + p.id);
    if (!isAccreditation(p.accreditation, p.example)) fail('program accreditation ' + p.id);
    if (!(p.applyCloses === undefined || p.applyCloses === null || (isDate(p.applyCloses) && (!p.applyOpens || p.applyCloses >= p.applyOpens)))) fail('program close date ' + p.id);
    // 접수 차수가 여럿이면 applyRounds에 [시작, 마감]을 이른 순서로 적는다(그때 applyOpens는 null).
    if (p.applyRounds !== undefined) {
      let prev = '';
      if (!Array.isArray(p.applyRounds) || !p.applyRounds.length || p.applyOpens !== null) fail('program rounds ' + p.id);
      for (const r of p.applyRounds) {
        if (!Array.isArray(r) || r.length !== 2 || !isDate(r[0]) || !isDate(r[1]) || r[1] < r[0] || r[0] <= prev) fail('program rounds ' + p.id);
        prev = r[1];
      }
    }
    if (p.afterApply !== undefined && (p.example || !isAfterApply(p.afterApply, p))) fail('program schedule after applying ' + p.id);
    if (!p.example && (!isSource(p.source) || !isDate(p.checkedAt))) fail('real program needs a source ' + p.id);
    // postedAt: 이 요강을 처음 실은 날(대학 소식 글의 「새 글」 기준). 확인일은 하루 두 번 오르므로 새 글 판단에 쓰지 않는다(2026-11-27 자료갱신 설계 검토 D3).
    if (!p.example && !isDate(p.postedAt)) fail('real program needs postedAt ' + p.id);
    if (p.example && p.postedAt !== undefined) fail('example program has postedAt ' + p.id);
    if (!seenFinance.has(p.visa + '/' + p.region)) fail('no finance rule for ' + p.id);
  }
  return true;
}

/** 확인한 날이 한국 날짜로 days보다 오래된 규칙, 실제 과정과 그 과정의 인증 결과. 예시 과정은 세지 않는다(글 · 서류 · 인증의 한국 날짜 셈과 같다). */
export function staleItems(rules, programs, now = new Date(), days = 90) {
  const t = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const old = (d) => accreditationStale({ checkedAt: d }, t, days);
  return [
    ...rules.filter((r) => old(r.checkedAt)).map((r) => ({ type: 'rule', id: r.id, checkedAt: r.checkedAt })),
    ...programs.filter((p) => !p.example && old(p.checkedAt)).map((p) => ({ type: 'program', id: p.id, checkedAt: p.checkedAt })),
    // 인증 결과는 과정의 확인일과 따로 낡는다(같은 결과를 쓰는 과정이 여럿이라 결과마다 한 줄). 화면과 같은 셈(accreditationStale, 한국 날짜)이다.
    ...new Map(programs.filter((p) => !p.example && p.accreditation && accreditationStale(p.accreditation, t, days))
      .map(({ accreditation: a }) => [a.id, { type: 'accreditation', id: a.id, checkedAt: a.checkedAt }])).values()
  ];
}

/** 지금 쓸 규칙 목록. 확인한 날이 days보다 오래된 규칙에는 stale 표시를 붙인다(대조는 「확인 필요」로 내려간다). */
export function rulesAt(rules, now = new Date(), days = 90) {
  const old = new Set(staleItems(rules, [], now, days).map((x) => x.id));
  return rules.map((r) => (old.has(r.id) ? { ...r, stale: true } : r));
}

/**
 * 화면에 낼 과정. 실제 과정이 하나라도 있으면 실제 과정만 낸다(미리보기와 공개판이 같다).
 * 실제 과정이 없으면 미리보기에서만 예시를 낸다. 공개판에는 예시를 싣지 않는다(예시의 금액 · 일정은 만든 값이다).
 */
export function programsFor(programs, publicWeb) {
  const real = programs.filter((p) => !p.example);
  return real.length ? real : publicWeb ? [] : [...programs];
}

/** 원서 접수의 지금 상태. before(시작 전) · open(접수 중) · closed(마감이 지남) · unknown(날짜를 모름). days는 시작 또는 마감까지 남은 날. */
export function applyWindow(program, now = new Date()) {
  const rounds = Array.isArray(program.applyRounds) ? program.applyRounds : [[program.applyOpens ?? null, program.applyCloses ?? null]];
  // 접수가 여러 차수면 몇 차인지와 다음 차수가 열리는 날을 붙인다(1차 마감이 접수 끝으로 읽히지 않게).
  const at = (w, i) => (rounds.length > 1 ? { ...w, round: i + 1, nextOpens: isDate(rounds[i + 1]?.[0]) ? rounds[i + 1][0] : null } : w);
  let sawClose = false;
  for (const [i, [opens, closes]] of rounds.entries()) {
    const toOpen = daysUntil(opens, now);
    if (toOpen !== null && toOpen > 0) return at({ state: 'before', days: toOpen }, i);
    const toClose = daysUntil(closes, now);
    if (toClose !== null) return at({ state: 'open', days: toClose }, i);
    if (toOpen === 0) return at({ state: 'open', days: null }, i);
    if (isDate(closes)) sawClose = true;
  }
  return { state: sawClose ? 'closed' : 'unknown', days: null };
}

/** 접수 시작까지 남은 날. 날짜가 없거나 지났으면 null(화면은 「일정 확인 필요」로 쓴다). */
export function daysUntil(dateText, now = new Date()) {
  if (!isDate(dateText)) return null;
  const t = now instanceof Date ? now.getTime() : new Date(now).getTime();
  // 한국 대학의 접수일은 한국 날짜다. 기기 시간대(몽골 UTC+8 등)와 상관없이 한국 시간(UTC+9)의 오늘로 센다.
  const todayKst = Math.floor((t + 9 * 3600000) / 86400000);
  const d = Date.parse(dateText + 'T00:00:00Z') / 86400000 - todayKst;
  return d >= 0 ? d : null;
}

validateStudyData(RULES, PROGRAMS);
