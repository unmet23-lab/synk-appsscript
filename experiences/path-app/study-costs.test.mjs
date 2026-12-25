import test from 'node:test';
import assert from 'node:assert/strict';
import { annualizeWon, PROGRAMS, RULES, scholarshipAmount, validateStudyData } from './study-data.mjs';
import { programCost } from './match.mjs';
import { PROGRAM_DOCS } from './docs-data.mjs';

// 입학 요강에서 확인한 첫해 비용과 급수별 장학금. 비용 환산 구현과 독립된 기대값이다.
const realCosts = {
  'jbnu-ug': [4032000, 2754480, [0, 0, 0, 0, 0, 820500, 2016000]],
  'jbnu-lang': [5600000, null, [0, 0, 0, 0, 0, 0, 0]],
  'wku-ug': [6379000, 1666000, [0, 0, 0, 1624000, 1948800, 3248000, 3248000]],
  'wku-lang': [4400000, null, [0, 0, 0, 0, 0, 0, 0]],
  'jj-ug': [7330000, 1738000, [1466000, 1466000, 1466000, 1832500, 2565500, 3665000, 3665000]]
};
for (const [id, [tuition, dorm, awards]] of Object.entries(realCosts)) {
  const program = PROGRAMS.find(p => p.id === id);
  for (const topik of [null, -1, 0, 1, 2, 3, 4, 5, 6, 7, 5.5, '5']) {
    test(id + ' 첫해 비용과 학기 장학금, TOPIK 입력 ' + JSON.stringify(topik), () => {
      const level = Number.isInteger(topik) && topik >= 0 && topik <= 6 ? topik : 0;
      const result = programCost({ topik }, program);
      assert.equal(result.period, 'perYear');
      assert.equal(result.tuition, tuition);
      assert.equal(result.dorm, dorm);
      assert.equal(result.scholarship, awards[level]);
      assert.equal(result.total, tuition + (dorm ?? 0) - awards[level]);
      assert.deepEqual(result.missing, dorm === null ? ['dorm', 'living'] : ['living']);
      assert.equal(result.source.url, program.source.url);
      assert.equal(result.checkedAt, program.checkedAt);
    });
  }
}

for (const semestersPerYear of [2, 4]) {
  for (let paidSemesters = 1; paidSemesters <= semestersPerYear; paidSemesters++) {
    for (const won of [0, 1, 99999, 1400000]) {
      test('학기당 ' + won + '원, 연 ' + semestersPerYear + '학기 중 ' + paidSemesters + '학기 지급', () => {
        assert.equal(annualizeWon(won, 'perSemester', { semestersPerYear, paidSemesters }), won * paidSemesters);
        assert.equal(annualizeWon(won, 'perSemester', { semestersPerYear }), won * semestersPerYear);
        assert.equal(annualizeWon(won, 'oneTime', { semestersPerYear }), won);
        assert.equal(annualizeWon(won, 'perYear', { semestersPerYear }), won);
      });
    }
  }
}

test('원광대의 서로 다른 학기별 등록금에서 해당 학기에만 비율을 적용한다', () => {
  const wku = PROGRAMS.find(p => p.id === 'wku-ug');
  const fullTuition = { tuitionRate: 1, period: 'perSemester' };
  assert.equal(scholarshipAmount(wku, fullTuition), 3248000);
  assert.equal(scholarshipAmount({ ...wku, scholarshipTerms: 2 }, fullTuition), 6379000);
  assert.equal(scholarshipAmount(wku, { tuitionRate: 1, period: 'perYear' }), 6379000);
  assert.equal(scholarshipAmount(wku, { won: 100000, period: 'oneTime' }), 100000);
  assert.equal(scholarshipAmount({ ...wku, scholarshipTerms: 2 }, { won: 100000 }), 200000);
});

test('환산 함수는 단위가 빠지거나 지급 회차가 모호한 원자료를 거절한다', () => {
  for (const period of [null, undefined, 'year', 'perMonth']) assert.throws(() => annualizeWon(100, period));
  for (const won of [-1, 0.5, '100', NaN, Infinity]) assert.throws(() => annualizeWon(won, 'perYear'));
  for (const semestersPerYear of [undefined, null, 0, -1, 0.5, '2']) {
    assert.throws(() => annualizeWon(1, 'perSemester', { semestersPerYear }));
  }
  for (const paidSemesters of [0, 3, 1.1, null, '1']) {
    assert.throws(() => annualizeWon(1, 'perSemester', { semestersPerYear: 2, paidSemesters }));
  }
  assert.throws(() => annualizeWon(Number.MAX_SAFE_INTEGER, 'perSemester', { semestersPerYear: 2 }));
  assert.throws(() => annualizeWon(1, 'oneTime', { paidSemesters: 2 }));
});

for (const [id, oneTimeWon] of Object.entries({
  'jbnu-ug': 80000, 'jbnu-lang': 70000, 'wku-ug': 100000, 'wku-lang': 200000, 'jj-ug': 120000
})) {
  test(id + ' 첫 지원 1회의 요금과 원화 단위, 근거, 확인일', () => {
    const program = PROGRAMS.find(p => p.id === id);
    for (const topik of [0, 3, 6]) {
      const result = programCost({ topik }, program);
      assert.equal(result.oneTimeWon, oneTimeWon);
      assert.equal(result.knownFirstYearWon, result.total + oneTimeWon);
      assert.deepEqual(result.oneTimeCosts.map(f => f.kind), id === 'wku-lang' ? ['application-and-books', 'insurance'] : ['application']);
      assert.match(PROGRAM_DOCS[id].how.ko, new RegExp(result.oneTimeCosts[0].won.toLocaleString('en-US') + '원'));
      for (const fee of result.oneTimeCosts) {
        assert.equal(fee.period, 'oneTime');
        assert.equal(fee.checkedAt, program.checkedAt);
        assert.equal(fee.source.url, id === 'jbnu-lang' ? 'https://wz3.jbnu.ac.kr/bbs/lec_korean/1603/400331/artclView.do' : program.source.url);
      }
      if (id === 'wku-lang') {
        assert.equal(result.total, 4400000);
        assert.equal(result.knownFirstYearWon, 4600000);
      }
    }
  });
}

test('기숙사비를 생활관 공지에서 읽은 과정은 비용 글이 그 생활관 누리집을 알려 준다', () => {
  // 요강에는 앞 학기 금액이 적혀 있어, 학생이 새 금액을 확인할 곳은 생활관 누리집이다(2026-12-25).
  const hosts = { 'jbnu-ug': 'likehome.jbnu.ac.kr', 'wku-ug': 'dorm.wku.ac.kr', 'wku-lang': 'dorm.wku.ac.kr' };
  for (const [id, host] of Object.entries(hosts)) {
    const p = PROGRAMS.find((x) => x.id === id);
    for (const lang of ['ko', 'en']) assert.ok(p.costsNote[lang].includes(host), id + ' ' + lang);
  }
  // 같은 생활관의 관리비와 세 끼 식비는 학부와 어학 과정에서 같은 금액이다.
  for (const won of ['833,000', '1,107,000']) for (const id of ['wku-ug', 'wku-lang']) assert.ok(PROGRAMS.find((x) => x.id === id).costsNote.ko.includes(won), id + ' ' + won);
});

test('빌드는 일회성 비용의 근거·단위 누락과 중복 전형료를 막는다', () => {
  const program = PROGRAMS.find(p => p.id === 'wku-lang');
  for (const mutate of [
    fees => { delete fees[0].source; }, fees => { delete fees[0].checkedAt; },
    fees => { fees[0].checkedAt = '2026-04-31'; }, fees => { delete fees[0].period; },
    fees => { fees[0].period = 'perSemester'; }, fees => { fees[1].won = -1; },
    fees => { fees.push(fees[0]); }, fees => { fees.push({ ...fees[0], kind: 'application' }); }
  ]) {
    const changed = structuredClone(program);
    mutate(changed.oneTimeCosts);
    assert.throws(() => validateStudyData(RULES, [changed]), /Invalid study data/, mutate.toString());
  }
});

test('빌드에서 비용과 장학금의 출처, 실제 달력 날짜, 단위와 지급 기간을 검사한다', () => {
  const program = PROGRAMS.find(p => p.id === 'wku-ug');
  for (const mutate of [
    p => { delete p.source; }, p => { p.source.url = 'http://example.org'; },
    p => { delete p.checkedAt; }, p => { p.checkedAt = '2026-02-30'; },
    p => { delete p.periods; }, p => { delete p.periods.tuition; },
    p => { delete p.periods.dorm; }, p => { delete p.periods.living; },
    p => { delete p.periods.won; }, p => { p.periods.won = 'perMonth'; },
    p => { p.periods.dorm = 'perSemester'; }, p => { p.scholarship[0].period = null; },
    p => { delete p.scholarshipTerms; }, p => { p.scholarshipTerms = 3; },
    p => { delete p.semestersPerYear; }, p => { delete p.tuitionBySemester; },
    p => { p.tuitionBySemester[1]++; }, p => { p.scholarship.at(-1).won++; }
  ]) {
    const changed = structuredClone(program);
    mutate(changed);
    assert.throws(() => validateStudyData(RULES, [changed]), /Invalid study data/, mutate.toString());
  }
});
