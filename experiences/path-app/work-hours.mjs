// 일반 유학생의 통상적인 시간제 취업 허가 기준. 개인 허가서의 시간이나 지역 특례는 별도다.
// 수치의 근거는 PATH의 jobs-parttime-d2-d4 글, 유학 앱 벤치마킹 「한국 유학 조건」,
// docs/PATH_일터체험_조사/C_비자경로_직업소개법.md 2-8의 하이코리아 매뉴얼 원문 표다.
// tools/path자료/원문장부.json의 jobs-parttime-d2-d4 첫 주소를 대조한 공용 작업본 원문은
// .tmp/path자료/원문/971040acce0d7009.확정.txt 이다. 「아르바이트 지원 허용범위 안내 테이블」
// 미달(X) 행에는 주중·주말/방학이 각각 10/10(어학·학부), 15/15(대학원)로 적혀 있다.
// 충족(O) 학위 행에는 주말/방학 「무제한」이 있지만 어학연수 행에는 없다.
import { MAX_TOPIK } from './study-shape.mjs';

const POLICY = Object.freeze({
  status: 'in-force', label: '시행 중', checkedAt: '2026-12-02',
  sources: Object.freeze([
    Object.freeze({ title: 'Study in Korea 시간제 취업 안내', url: 'https://www.studyinkorea.go.kr/ko/life/residenceAndStayInfo.do' }),
    Object.freeze({ title: '하이코리아 체류민원 자격별 안내 매뉴얼 2026-11-16판', url: 'https://www.hikorea.go.kr/board/BoardNtcDetailR.pt?BBS_SEQ=1&BBS_GB_CD=BS10&NTCCTT_SEQ=1062&page=1' }),
    // 법령 열람 기록 날짜는 docs/시즌1_이야기지도_20261104.md §11-4에 따른다.
    Object.freeze({ title: '출입국관리법 제20조 체류자격 외 활동', checkedAt: '2026-11-05', url: 'https://www.law.go.kr/lsLinkProc.do?joNo=002000&lsClsCd=L&lsNm=%EC%B6%9C%EC%9E%85%EA%B5%AD%EA%B4%80%EB%A6%AC%EB%B2%95&mode=11' })
  ])
});

const ANNOUNCEMENT = Object.freeze({
  status: 'announced', label: '계획 발표', title: '시간제 취업 허가 기준 개편',
  announcedOn: '2026-10-07', effectiveOn: null, checkedAt: '2026-12-02',
  url: 'https://www.moj.go.kr/bbs/moj/182/611170/artclView.do'
});

const CONDITIONS = Object.freeze([
  '근로계약서와 대학 담당자의 확인을 갖춰 해당 일자리의 허가를 먼저 받아야 합니다. 일터를 바꾸면 새 허가가 필요합니다.',
  '일반적인 아르바이트의 기준입니다. 실제 근무는 개인 허가서의 일터, 시간과 조건을 따라야 합니다.',
  '배달 라이더, 택배 기사, 대리운전은 허가되지 않습니다. 제조업은 한국어 4급 상당 이상의 증빙이 필요합니다.',
  '직전 학기 성적에 따라 허가가 제한될 수 있습니다. 표준 현장실습이나 지역 특례는 별도의 기준을 확인해야 합니다.'
]);

const COURSES = new Map([
  ['language',      { visas: ['D-4', 'D-4-1', 'D-4-7'], required: 2, below: 10, qualified: 20 }],
  ['associate',     { visas: ['D-2', 'D-2-1', 'D-2-7'], required: 3, below: 10, qualified: 25 }],
  ['undergraduate', { visas: ['D-2', 'D-2-2', 'D-2-7'], required: 3, below: 10, qualified: 25 }],
  ['graduate',      { visas: ['D-2', 'D-2-3', 'D-2-4', 'D-2-7'], required: 4, below: 15, qualified: 30 }]
]);

/**
 * @param {object} input  재학 중인 일반 과정. course는 language/associate/undergraduate/graduate.
 * @param {string} input.visa  D-2 또는 D-4는 과정과 함께 쓰는 앱의 대분류다. 세부 비자를 알면 그 값을 넘긴다.
 * @param {string} input.course
 * @param {number} [input.year]  학사 1~4학년. 그 밖의 과정은 학년을 쓰지 않는다.
 * @param {number} input.topik  현재 유효한 급수(0~6). 0은 급수가 없음을 확인한 경우다.
 * @param {boolean|null} [input.equivalentKorean]  해당 과정에서 대체 증빙 인정은 true, 확인 전은 null, 생략은 TOPIK만 대조.
 * @param {boolean} input.certified  이 과정에 적용되는 인증 대학 여부.
 * @param {boolean} [input.recognizedExcellence]  성적·한국어 우대 대상으로 확인됐으면 true.
 * @param {'semester'|'vacation'} input.period
 * @param {number} [input.monthsSinceStatus]  어학연수·방문학생은 자격변경일(사증 입국이면 입국일)부터 지난 온전한 달 수.
 * @param {boolean} input.permitGranted  현재 일자리의 유효한 허가가 있는지. 모르면 시간도 미확인.
 * @returns 결과 kind는 limited/uncapped/blocked/needs-check. weeklyHours는 일반 허용 기준의 상한,
 * 미허가·대기 중이면 0, 상한 없음 또는 확인 필요면 null. scope는 weekdays(학기 중 주중) 또는
 * whole-week(주말 포함)이며, 학기 중 주말 상한이 별도로 없는 경우 weekendUncapped가 true다.
 * weekdayBonusHours는 총 상한 중 주중 근무에만 덧붙는 시간이다.
 */
export function calculateWorkHours(input = {}) {
  const {
    visa, course, year, topik, equivalentKorean = false, certified, recognizedExcellence = false,
    period, monthsSinceStatus, permitGranted
  } = input ?? {};
  const row = COURSES.get(course);
  const result = (kind, reason, weeklyHours = null, scope = null, weekendUncapped = false, weekdayBonusHours = 0) => ({
    kind, reason, weeklyHours, scope, weekendUncapped, weekdayBonusHours,
    policy: POLICY, announcement: ANNOUNCEMENT, conditions: CONDITIONS
  });

  // Study in Korea 원문의 「대상」은 교환·방문학생의 신청 자격을 설명하지만
  // 바로 아래 시간표에는 두 자격에 적용할 과정 행이 지정돼 있지 않다.
  const visitingOrExchange = visa === 'D-2-6' || visa === 'D-2-8';
  if (!visitingOrExchange && !row?.visas.includes(visa)) return result('needs-check', 'unsupported-visa-course');
  if (permitGranted === false) return result('blocked', 'permit-required', 0, 'whole-week');
  if (visa === 'D-2-8' || (!visitingOrExchange && course === 'language')) {
    if (!Number.isSafeInteger(monthsSinceStatus) || monthsSinceStatus < 0) {
      return result('needs-check', 'months-since-status');
    }
    if (monthsSinceStatus < 6) return result('blocked', 'six-month-wait', 0, 'whole-week');
  }
  if (permitGranted !== true) return result('needs-check', 'permit-unknown');
  if (visitingOrExchange) return result('needs-check', 'exchange-visit-hour-table');
  if (!['semester', 'vacation'].includes(period)) return result('needs-check', 'period');
  if (course === 'undergraduate' && (!Number.isInteger(year) || year < 1 || year > 4)) {
    return result('needs-check', 'undergraduate-year');
  }
  if (equivalentKorean !== null && typeof equivalentKorean !== 'boolean') return result('needs-check', 'equivalent-korean');
  if (!equivalentKorean && (!Number.isInteger(topik) || topik < 0 || topik > MAX_TOPIK)) {
    return result('needs-check', 'topik');
  }

  const required = course === 'undergraduate' && year >= 3 ? 4 : row.required;
  if (!equivalentKorean && topik < required) {
    if (equivalentKorean === null) return result('needs-check', 'equivalent-korean');
    return result('limited', 'below-korean-standard', row.below, 'whole-week');
  }
  if (period === 'vacation' && course !== 'language') return result('uncapped', 'degree-vacation', null, 'whole-week');

  if (certified !== true && recognizedExcellence !== true &&
      (typeof certified !== 'boolean' || typeof recognizedExcellence !== 'boolean')) {
    return result('needs-check', 'preferential-status');
  }
  const bonus = certified === true || recognizedExcellence === true;
  const weekdayBonusHours = bonus ? 5 : 0;
  if (course === 'language') {
    // 저장된 공식 안내는 우대 5시간을 '주중'으로 한정한다. 방학 우대 시간을 전용하지 않는다.
    if (period === 'vacation' && bonus) return result('needs-check', 'language-vacation-bonus');
    return result('limited', bonus ? 'preferential' : 'standard', row.qualified + weekdayBonusHours, 'whole-week', false, weekdayBonusHours);
  }
  return result('limited', bonus ? 'preferential' : 'standard', row.qualified + weekdayBonusHours, 'weekdays', true, weekdayBonusHours);
}
