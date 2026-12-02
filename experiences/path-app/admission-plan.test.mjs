import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAdmissionPlan } from './admission-plan.mjs';
import { PROGRAM_DOCS, VISA_DOCS, validateDocsData } from './docs-data.mjs';
import { PROGRAMS } from './study-data.mjs';

// 공개 요강에서 옮긴 차수와 그 차수에 붙은 서류 기한. 엔진의 날짜 선택 로직을 사용하지 않는다.
const rounds = [
  ['jbnu-ug', '2026-09-21', '2026-10-02', []],
  ['jbnu-ug', '2026-11-09', '2026-11-20', ['2026-11-27', '2027-02-19']],
  ['jbnu-lang', '2026-11-30', '2026-12-11', []],
  ['jbnu-lang', '2026-12-12', '2026-12-25', []],
  ['wku-ug', '2026-11-23', '2026-11-27', []],
  ['wku-ug', '2026-12-28', '2026-12-31', []],
  ['wku-lang', '2026-12-01', '2026-12-24', []],
  ['jj-ug', '2026-10-12', '2026-10-21', []],
  ['jj-ug', '2026-12-01', '2026-12-11', ['2026-12-18']],
  ['jj-ug', '2027-01-04', '2027-01-13', ['2027-01-15']]
];

const request = { programId: 'jj-ug', targetTerm: '2027-spring', asOf: '2026-12-02' };
const DAY = 86_400_000;
const dayOffset = (date, days) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);

for (const [programId, opens, closes, docDeadlines] of rounds) {
  const edges = [
    [dayOffset(opens, -1), 'before'], [opens, 'open'],
    [closes, 'open'], [dayOffset(closes, 1), 'past']
  ];
  for (const [asOf, state] of edges) {
    for (const prepareDaysBefore of [null, 0, 14]) {
      for (const visaApplicationCountry of [null, 'MN', 'KR']) {
        test(`${programId} ${opens} / ${asOf} / 준비 ${prepareDaysBefore}일 / 비자 접수 ${visaApplicationCountry}`, () => {
          const plan = buildAdmissionPlan({ ...request, programId, roundStart: opens, asOf,
            prepareDaysBefore, visaApplicationCountry, nationality: 'MN' });
          assert.equal(plan.status, 'available');
          assert.equal(plan.round.start, opens);
          assert.equal(plan.round.end, closes);
          assert.equal(plan.round.status.state, state);
          const guideDates = plan.timeline.filter(d => d.basis === 'guide');
          assert.deepEqual(guideDates.filter(d => d.kind === 'deadline').map(d => d.start), docDeadlines);
          assert.deepEqual(guideDates.filter(d => d.kind === 'apply').map(d => d.id), [`univ-${programId}-${opens}`]);
          assert.ok(guideDates.every(d => d.source.url.startsWith('https:') && d.checkedAt));
          const expectedPersonal = prepareDaysBefore === null ? []
            : [closes, ...docDeadlines].map(d => dayOffset(d, -prepareDaysBefore));
          const personal = plan.timeline.filter(d => d.basis === 'personal');
          assert.deepEqual(personal.map(d => d.start), expectedPersonal);
          for (const d of personal) assert.ok(guideDates.some(g => g.id === d.anchorId));
          assert.deepEqual(plan.timeline.map(d => d.start), plan.timeline.map(d => d.start).sort());
          assert.ok(plan.checklist.some(d => d.stage === 'apply'));
          assert.equal(plan.checklist.some(d => d.stage === 'visa'), visaApplicationCountry === 'MN');
          assert.equal(plan.visa.status, visaApplicationCountry === 'MN' ? 'available' : 'needs-confirmation');
        });
      }
    }
  }
}

test('선택한 학기가 없거나 다음 학기 요강이 없으면 다른 학기의 일정과 서류를 가져오지 않는다', () => {
  for (const targetTerm of [undefined, '', '2027-fall', '2027-summer', '2028-spring']) {
    const plan = buildAdmissionPlan({ ...request, targetTerm });
    assert.equal(plan.status, 'needs-confirmation');
    assert.deepEqual(plan.checklist, []);
    assert.deepEqual(plan.timeline, []);
    assert.equal(plan.round, null);
  }
  for (const programId of [null, 'not-published', ...PROGRAMS.filter(p => p.example).map(p => p.id)]) {
    const plan = buildAdmissionPlan({ ...request, programId });
    assert.equal(plan.reason, 'no-published-program');
    assert.deepEqual(plan.timeline, []);
  }
});

test('마지막 마감 뒤의 서류 기한은 접수가 열린 것으로 해석하지 않고 해당 차수에만 표시한다', () => {
  const after = buildAdmissionPlan({ ...request, programId: 'jbnu-ug', asOf: '2026-11-26' });
  assert.equal(after.round.status.state, 'past');
  const due = after.timeline.find(d => d.start === '2026-11-27');
  assert.deepEqual(due.status, { state: 'soon', days: 1 });
  assert.match(due.label.ko, /2차 원서를 낸 사람만/);
  assert.match(after.timeline.find(d => d.start === '2027-02-19').label.ko, /사본을 냈거나 졸업예정자/);
});

test('자동으로 고른 차수는 마감 당일까지 열려 있고, 그 뒤에는 다음 실제 시작일로 넘어간다', () => {
  for (const [asOf, start] of [['2026-09-01', '2026-10-12'], ['2026-12-11', '2026-12-01'],
    ['2026-12-12', '2027-01-04'], ['2027-01-13', '2027-01-04'], ['2027-01-14', '2027-01-04']]) {
    assert.equal(buildAdmissionPlan({ ...request, asOf }).round.start, start);
  }
  const unknown = buildAdmissionPlan({ ...request, roundStart: '2026-12-11' });
  assert.equal(unknown.status, 'needs-confirmation');
  assert.equal(unknown.reason, 'round-not-in-guide');
  assert.equal(unknown.rounds.length, 3);
  assert.deepEqual(unknown.timeline, []);
});

test('연도 경계를 넘어 서류 도착 준비일을 역산하고 원서 마감과 구별한다', () => {
  const plan = buildAdmissionPlan({ ...request, roundStart: '2027-01-04', prepareDaysBefore: 20 });
  const prepare = plan.timeline.filter(d => d.basis === 'personal');
  assert.deepEqual(prepare.map(d => [d.start, d.anchorDay]), [
    ['2026-12-24', '2027-01-13'], ['2026-12-26', '2027-01-15']
  ]);
  assert.equal(prepare[1].anchorId, 'univ-jj-ug-2027-01-04-docs');
  assert.match(prepare[1].anchorLabel.ko, /대학 도착 기준/);
  assert.ok(prepare.every(d => !('source' in d)));
});

test('앱의 서류 표시와 조건부 항목, 확인이 필요한 내용, 자료 출처와 판 정보를 보존한다', () => {
  const doneAt = '2026-12-01T16:00:00Z';
  const saved = { v: 1, target: 'wku-ug', docs: [{ id: 'wku-ug-grad', doneAt }, { id: 'missing', doneAt }] };
  const original = structuredClone(saved);
  const plan = buildAdmissionPlan({ ...request, programId: undefined, profile: saved, visaApplicationCountry: 'MN', nationality: 'MN' });
  assert.deepEqual(saved, original);
  assert.match(plan.documentGuide.note.ko, /\(안\)/);
  const grad = plan.checklist.find(d => d.id === 'wku-ug-grad');
  assert.equal(grad.selfMarkedAt, doneAt);
  assert.equal(grad.requirement, 'required');
  assert.ok(grad.unclear.ko);
  assert.equal(grad.source, PROGRAM_DOCS['wku-ug'].source);
  assert.match(plan.checklist.find(d => d.id === 'wku-ug-language').only.cond.ko, /성적이 있는/);
  assert.equal(plan.checklist.find(d => d.id === 'wku-ug-language').requirement, 'conditional');
  assert.equal(plan.checklist.find(d => d.id === 'wku-ug-bank').stage, 'admitted');
  const visaBank = plan.checklist.find(d => d.id === 'visa-d2-deposit');
  assert.equal(visaBank.source, VISA_DOCS['D-2'].source);
  assert.ok(visaBank.when.ko);
  assert.ok(plan.visaGuide.rules.length);
  assert.ok(!plan.checklist.some(d => d.id === 'missing'));
  const old = buildAdmissionPlan({ ...request, profile: { v: 1, topik: 3 } });
  assert.ok(old.checklist.every(d => d.selfMarkedAt === null));
});

test('몽골 KVAC의 확인 범위와 대학 서류 출처는 따로 유지한다', () => {
  for (const nationality of [null, 'VN']) {
    const plan = buildAdmissionPlan({ ...request, nationality, visaApplicationCountry: 'MN' });
    assert.equal(plan.visaGuide, null);
    assert.equal(plan.visa.status, 'needs-confirmation');
    assert.ok(plan.documentGuide.source.url);
  }
  const language = buildAdmissionPlan({ ...request, programId: 'jbnu-lang', visaApplicationCountry: 'MN', nationality: 'MN' });
  assert.equal(language.visa.type, 'D-4-1');
  assert.notEqual(language.documentGuide.source.url, language.applicationGuide.source.url);
  assert.equal(language.visaGuide.source, VISA_DOCS['D-4-1'].source);
});

test('유효하지 않은 달력 날짜, 학기 키, 준비 기간은 계산하지 않는다', () => {
  for (const asOf of [undefined, '2027-02-29', '2026-12-02T00:00:00Z']) {
    assert.throws(() => buildAdmissionPlan({ ...request, asOf }), /asOf/);
  }
  assert.doesNotThrow(() => buildAdmissionPlan({ ...request, asOf: '2028-02-29' }));
  assert.throws(() => buildAdmissionPlan({ ...request, roundStart: '2026-11-31' }), /roundStart/);
  assert.throws(() => buildAdmissionPlan({ ...request, targetTerm: 'spring' }), /targetTerm/);
  for (const prepareDaysBefore of [-1, 1.5, '7', Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => buildAdmissionPlan({ ...request, prepareDaysBefore }), /prepareDaysBefore/);
  }
});

test('실제 과정과 대학 서류는 같은 학기의 행과 실재하는 차수만 가리킨다', () => {
  const actual = PROGRAMS.filter(p => !p.example);
  assert.deepEqual(Object.keys(PROGRAM_DOCS).sort(), actual.map(p => p.id).sort());
  for (const p of actual) {
    const guide = PROGRAM_DOCS[p.id];
    assert.equal(guide.intake, p.intake);
    assert.ok(guide.deadlines.every(d => p.applyRounds.some(([opens]) => opens === d.round)));
  }
  const jj = PROGRAM_DOCS['jj-ug'];
  for (const patch of [{ intake: undefined }, { intake: '2027' }, { intake: '2027-fall' }, { checkedAt: '2026-02-30' }]) {
    assert.throws(() => validateDocsData({ ...PROGRAM_DOCS, 'jj-ug': { ...jj, ...patch } }), /intake|source/);
  }
  const wrongRound = { ...jj, deadlines: [{ ...jj.deadlines[0], round: '2026-12-02' }] };
  assert.throws(() => validateDocsData({ ...PROGRAM_DOCS, 'jj-ug': wrongRound }), /deadline round/);
  const published = actual.map(p => p.id);
  for (const intake of [undefined, '2028-spring']) {
    const modified = actual.map(p => p.id === 'jj-ug' ? { ...p, intake } : p);
    assert.throws(() => validateDocsData(PROGRAM_DOCS, VISA_DOCS, published, modified), /intake/);
  }
});
