import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateWorkHours } from './work-hours.mjs';

// jobs-parttime-d2-d4의 공식 출처에서 대조한 표(급수 0~6 순).
// 주중 / 주말·방학 / 우대(주중) 열의 학위 충족 행은 25/무제한/30 또는 30/무제한/35이고,
// 미달 행은 두 기간에 같은 값이다. 어학 충족 행은 평문화한 공식 표에서 셀 병합을 판독할 수 없어
// '주중' 우대를 방학까지 연장하지 않는다. 공용 사본의 대조 원문 경로는 work-hours.mjs에 있다.
const language = [10, 10, 20, 20, 20, 20, 20];
const junior = [10, 10, 10, 25, 25, 25, 25];
const senior = [10, 10, 10, 10, 25, 25, 25];
const graduate = [15, 15, 15, 15, 30, 30, 30];
const profiles = [
  { course: 'language', visa: 'D-4-1', hours: language },
  { course: 'associate', visa: 'D-2-1', hours: junior },
  { course: 'undergraduate', visa: 'D-2-2', year: 1, hours: junior },
  { course: 'undergraduate', visa: 'D-2-2', year: 2, hours: junior },
  { course: 'undergraduate', visa: 'D-2-2', year: 3, hours: senior },
  { course: 'undergraduate', visa: 'D-2-2', year: 4, hours: senior },
  { course: 'graduate', visa: 'D-2-3', hours: graduate },
  { course: 'graduate', visa: 'D-2-4', hours: graduate }
];

const base = Object.freeze({
  course: 'undergraduate', year: 2, visa: 'D-2', topik: 3, certified: false, period: 'semester', permitGranted: true
});

// 한 시험마다 대체 한국어 증빙, 추가 우대와 현재 일자리 허가도 조합한다.
for (const { course, visa, year, hours } of profiles) {
  for (const topik of hours.keys()) {
    for (const period of ['semester', 'vacation']) {
      for (const certified of [false, true]) {
        test(`${visa} ${year ?? course} / TOPIK ${topik} / ${period} / 인증 ${certified}`, () => {
          for (const equivalentKorean of [false, true]) {
            const ordinary = hours[equivalentKorean ? 6 : topik];
            for (const recognizedExcellence of [false, true]) {
              const input = { course, visa, year, topik, period, certified, recognizedExcellence, equivalentKorean, monthsSinceStatus: 6 };
              const blocked = calculateWorkHours({ ...input, permitGranted: false });
              assert.deepEqual([blocked.kind, blocked.weeklyHours], ['blocked', 0]);
              const permitUnknown = calculateWorkHours(input);
              assert.deepEqual([permitUnknown.kind, permitUnknown.weeklyHours], ['needs-check', null]);

              const actual = calculateWorkHours({ ...input, permitGranted: true });
              const extra = certified || recognizedExcellence ? 5 : 0;
              let expected;
              if (ordinary === 10 || ordinary === 15) {
                expected = ['limited', ordinary, 'whole-week', false, 0];
              } else if (course === 'language') {
                expected = period === 'vacation' && extra
                  ? ['needs-check', null, null, false, 0]
                  : ['limited', ordinary + extra, 'whole-week', false, extra];
              } else if (period === 'vacation') {
                expected = ['uncapped', null, 'whole-week', false, 0];
              } else {
                expected = ['limited', ordinary + extra, 'weekdays', true, extra];
              }
              assert.deepEqual([actual.kind, actual.weeklyHours, actual.scope, actual.weekendUncapped, actual.weekdayBonusHours], expected);
            }
          }
        });
      }
    }
  }
}

test('비자 대분류와 과정이 맞아야 하며 세부 자격을 접두사로 뭉뚱그리지 않는다', () => {
  for (const [course, visa, accepted] of [
    ['language', 'D-4', true], ['language', 'D-4-7', true], ['associate', 'D-2', true],
    ['undergraduate', 'D-2-2', true], ['graduate', 'D-2-7', true],
    ['undergraduate', 'D-2-5', false], ['language', 'D-4-3', false], ['language', 'D-2', false],
    ['graduate', 'D-2-2', false], ['associate', 'D-4', false], ['graduate', 'D-10', false],
    ['toString', 'D-2', false], [null, 'D-2-3', false], ['undergraduate', null, false]
  ]) {
    const input = { ...base, course, visa, monthsSinceStatus: 6 };
    const result = calculateWorkHours(input);
    if (accepted) assert.equal(result.kind, 'limited');
    else assert.deepEqual([result.kind, result.reason, result.weeklyHours], ['needs-check', 'unsupported-visa-course', null]);
  }
});

test('어학연수와 방문학생의 6개월 경계는 두 기간과 실제 허가에 모두 적용된다', () => {
  for (const visa of ['D-4', 'D-4-1', 'D-4-7', 'D-2-8']) {
    const course = visa === 'D-2-8' ? 'undergraduate' : 'language';
    for (const period of ['semester', 'vacation']) {
      for (const monthsSinceStatus of [0, 1, 5, 6, 7, undefined, -1, 6.5, '6', NaN, Infinity]) {
        const result = calculateWorkHours({ ...base, course, visa, period, monthsSinceStatus });
        if (!Number.isSafeInteger(monthsSinceStatus) || monthsSinceStatus < 0) {
          assert.deepEqual([result.kind, result.weeklyHours], ['needs-check', null]);
        } else if (monthsSinceStatus < 6) {
          assert.deepEqual([result.kind, result.weeklyHours, result.reason], ['blocked', 0, 'six-month-wait']);
        } else {
          assert.equal(result.kind, visa === 'D-2-8' ? 'needs-check' : 'limited');
        }
      }
    }
  }
  assert.equal(calculateWorkHours({ ...base, monthsSinceStatus: 0 }).weeklyHours, 25);
});

test('교환·방문학생은 허가가 있어도 일반 학위과정의 주중·방학 상한을 적용하지 않는다', () => {
  for (const visa of ['D-2-6', 'D-2-8']) {
    for (const course of ['language', 'associate', 'undergraduate', 'graduate', null]) {
      for (const period of ['semester', 'vacation']) {
        const input = { ...base, course, visa, period, monthsSinceStatus: 6, topik: 6, certified: true };
        const checked = calculateWorkHours(input);
        assert.deepEqual([checked.kind, checked.reason, checked.weeklyHours], ['needs-check', 'exchange-visit-hour-table', null]);
        const noPermit = calculateWorkHours({ ...input, permitGranted: false });
        assert.deepEqual([noPermit.kind, noPermit.weeklyHours], ['blocked', 0]);
      }
    }
  }
  assert.equal(calculateWorkHours({ ...base, visa: 'D-2-6', monthsSinceStatus: 1 }).reason, 'exchange-visit-hour-table');
  assert.equal(calculateWorkHours({ ...base, visa: 'D-2-8', course: null, monthsSinceStatus: 5 }).reason, 'six-month-wait');
});

test('한국어 대체 증빙 미확인은 TOPIK만으로 답할 수 없는 경우에만 판정에 영향을 준다', () => {
  for (const { course, visa, year, hours } of profiles) {
    for (const topik of hours.keys()) {
      const input = { ...base, course, visa, year, topik, monthsSinceStatus: 6, certified: true };
      const result = calculateWorkHours({ ...input, equivalentKorean: null });
      if (hours[topik] === 10 || hours[topik] === 15) {
        assert.deepEqual([result.kind, result.reason, result.weeklyHours], ['needs-check', 'equivalent-korean', null]);
        assert.equal(calculateWorkHours(input).weeklyHours, hours[topik]); // 대체 증빙 생략
      } else {
        assert.equal(result.weeklyHours, hours[topik] + 5);
      }
    }
  }
});

test('모르는 값은 0급이나 우대로 바뀌지 않으며 해당 판정에 필요한 칸만 요구한다', () => {
  for (const [key, invalid] of [
    ['year', [null, 0, 5, '3', 2.5]], ['topik', [null, -1, 7, '4', NaN, Infinity, 1.5]],
    ['period', [null, 'winter']], ['permitGranted', [null, 'true', 1]],
    ['certified', [null, 'false', 0]], ['recognizedExcellence', [null, 'yes']],
    ['equivalentKorean', ['yes']]
  ]) {
    for (const value of invalid) {
      const result = calculateWorkHours({ ...base, [key]: value });
      assert.equal(result.kind, 'needs-check', key);
      assert.equal(result.weeklyHours, null, key);
    }
  }
  assert.equal(calculateWorkHours().kind, 'needs-check');
  assert.equal(calculateWorkHours(null).kind, 'needs-check');
  assert.equal(calculateWorkHours({ ...base, topik: null, equivalentKorean: true }).weeklyHours, 25);
  assert.equal(calculateWorkHours({ ...base, certified: null, recognizedExcellence: true }).weeklyHours, 30);
  assert.equal(calculateWorkHours({ ...base, certified: null, topik: 1 }).weeklyHours, 10);
  assert.equal(calculateWorkHours({ ...base, certified: null, period: 'vacation' }).kind, 'uncapped');
  assert.equal(calculateWorkHours({ ...base, course: 'language', visa: 'D-4', permitGranted: false }).weeklyHours, 0);
});

test('허가가 있어도 시간은 개인 허가서와 업종의 적용을 받으며 발표된 개편 수치가 계산에 끼지 않는다', () => {
  const input = Object.freeze({ ...base, topik: 0 });
  const result = calculateWorkHours(input);
  assert.equal(result.weeklyHours, 10);
  assert.equal(result.policy.label, '시행 중');
  assert.equal(result.policy.status, 'in-force');
  assert.match(result.policy.checkedAt, /^\d{4}-\d\d-\d\d$/);
  assert.deepEqual(result.policy.sources.map(s => new URL(s.url).hostname), ['www.studyinkorea.go.kr', 'www.hikorea.go.kr', 'www.law.go.kr']);
  assert.equal(result.announcement.label, '계획 발표');
  assert.equal(result.announcement.status, 'announced');
  assert.equal(result.announcement.announcedOn, '2026-10-07');
  assert.equal(result.announcement.effectiveOn, null);
  assert.equal(new URL(result.announcement.url).hostname, 'www.moj.go.kr');
  assert.ok(result.conditions.some(c => c.includes('제조업')));
  assert.ok(result.conditions.some(c => c.includes('개인 허가서')));
  assert.deepEqual(calculateWorkHours(input), result);
});
