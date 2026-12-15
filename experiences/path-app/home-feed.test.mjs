// 홈이 읽는 과정 자료 한 장(home-feed.json)의 시험. 지금 공개하는 실제 과정으로 짓고, 자료에 없는 값을 지어내지 않는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROGRAMS, programsFor } from './study-data.mjs';
import { FEED_VERSION, splitProgramName, firstTermFee, applyRoundsOf, feedPrograms, homeFeed } from './home-feed.mjs';

const shown = programsFor(PROGRAMS, true);

test('공개하는 과정마다 한 줄이고 예시 과정은 없다', () => {
  const feed = homeFeed(shown);
  assert.equal(feed.version, FEED_VERSION);
  assert.deepEqual(feed.programs.map((p) => p.id), shown.map((p) => p.id));
  assert.ok(PROGRAMS.some((p) => p.example), '자료에는 예시 과정이 있다');
  assert.ok(feed.programs.every((p) => !PROGRAMS.find((x) => x.id === p.id).example));
  // 글로 한 번 바꾼 것끼리 견주면 undefined나 NaN이 사라진 것을 못 본다. 읽은 값을 처음 값과 바로 견준다
  assert.deepStrictEqual(JSON.parse(JSON.stringify(feed)), feed, 'JSON으로 옮겨도 값이 그대로다');
});

test('대학과 과정 이름을 나눈다: 학부는 단계 이름, 기관 이름이 따로 있으면 그 이름', () => {
  const name = (level, ko, en) => splitProgramName({ level, name: { ko, en } });
  assert.deepEqual(name('undergraduate', '전주대학교', 'Jeonju University'), { uni: { ko: '전주대학교', en: 'Jeonju University' }, name: { ko: '학부 신입학', en: 'Undergraduate admission' } });
  assert.deepEqual(name('language', '전북대학교 한국어학당', 'Jeonbuk National University Korean Language Institute'),
    { uni: { ko: '전북대학교', en: 'Jeonbuk National University' }, name: { ko: '한국어학당', en: 'Korean Language Institute' } });
  assert.deepEqual(name('language', '서울 국제어학원', 'Seoul Language School'), { uni: { ko: '서울 국제어학원', en: 'Seoul Language School' }, name: { ko: '한국어 과정', en: 'Korean language program' } }, '대학교가 아닌 이름은 쪼개지 않는다');
  // University 뒤에 of가 오면 앞에서 자르지 않는다. 자르면 다른 대학(Seoul National University)이 된다
  for (const en of ['Hankuk University of Foreign Studies', 'Seoul National University of Science and Technology', 'Seoul National University  of Education', 'Seoul National University Of Science and Technology', 'Seoul National University OF Education'])
    assert.deepEqual(name('undergraduate', '시험대학교', en), { uni: { ko: '시험대학교', en }, name: { ko: '학부 신입학', en: 'Undergraduate admission' } }, en);
  assert.deepEqual(name('language', '시험대학교 한국어학당', 'Sample University Office of Korean Language').uni, { ko: '시험대학교', en: 'Sample University' }, '과정 이름 안의 of는 상관없다');
  for (const p of feedPrograms(shown)) for (const lang of ['ko', 'en']) { assert.ok(p.uni[lang] && p.name[lang], p.id); assert.doesNotMatch(p.name.en, /[가-힣]/); }
});

test('한 학기 등록금: 학기마다 다르면 첫 학기, 같으면 한 해를 학기 수로 나눈 값, 모르면 null', () => {
  assert.equal(firstTermFee({ tuitionBySemester: [3248000, 3131000], semestersPerYear: 2, costs: { tuition: 6379000 } }), 3248000);
  assert.equal(firstTermFee({ tuitionBySemester: 'equal', semestersPerYear: 2, costs: { tuition: 7330000 } }), 3665000);
  assert.equal(firstTermFee({ semestersPerYear: 4, costs: { tuition: 5600000 } }), 1400000);
  assert.equal(firstTermFee({ costs: { tuition: 5600000 } }), null);
  // 학기 목록이 비었으면 첫 학기 값을 모른다. JSON에서 칸이 빠지지 않게 null이다(4차 교차 검수 GA4)
  for (const tuitionBySemester of [[], [null, 3131000], ['3248000']]) assert.equal(firstTermFee({ tuitionBySemester, semestersPerYear: 2, costs: { tuition: 6379000 } }), null, JSON.stringify(tuitionBySemester));
  // 한 해 등록금을 모르면 0원도 NaN도 아닌 null이다(5차 교차 검수 카본 A1, GA1)
  for (const costs of [{ tuition: null }, { tuition: '6379000' }, { tuition: Infinity }, {}, undefined]) assert.equal(firstTermFee({ tuitionBySemester: 'equal', semestersPerYear: 2, costs }), null, JSON.stringify(costs));
  // 실제 과정도 같은 약속을 지킨다. 자료 회차가 아직 금액을 모르는 과정을 더해도 깨지지 않고, 아는 과정은 0원이 아니다(5차 교차 검수 GA3)
  const fees = feedPrograms(shown).map((p) => [p.id, p.fee]);
  for (const [id, fee] of fees) assert.ok(fee === null || (Number.isInteger(fee) && fee > 0), id);
  assert.ok(fees.some(([, fee]) => fee > 0), '금액을 아는 과정이 있다');
});

test('TOPIK 급수와 학기 이름은 과정 자료 그대로다(5차 교차 검수 GA4)', () => {
  const feed = feedPrograms(shown);
  assert.ok(feed.length && feed.some((p) => p.korean > 0) && feed.some((p) => p.term), '급수와 학기를 적은 과정이 있다');
  for (const p of feed) {
    const raw = PROGRAMS.find((x) => x.id === p.id);
    assert.equal(p.korean, raw.requires.topik, p.id);
    assert.deepEqual(p.term, raw.term ? { ko: raw.term.ko, en: raw.term.en } : null, p.id);
  }
});

test('접수 차수는 자료의 날짜 그대로이고, 날짜가 없으면 빈 목록이다', () => {
  assert.deepEqual(applyRoundsOf({ applyRounds: [['2026-12-01', '2026-12-28']] }), [['2026-12-01', '2026-12-28']]);
  assert.deepEqual(applyRoundsOf({ applyOpens: '2026-12-01' }), [['2026-12-01', null]]);
  assert.deepEqual(applyRoundsOf({ applyOpens: null }), []);
  // 실제 과정: 차수가 여럿이면 자료의 목록 그대로, 한 번만 받으면 그 한 쌍, 아직 날짜가 없으면 빈 목록. 자료 회차가 어느 꼴로 적어도 통과한다
  for (const p of feedPrograms(shown)) {
    const { applyRounds, applyOpens = null, applyCloses = null } = PROGRAMS.find((x) => x.id === p.id);
    assert.deepEqual(p.rounds, applyRounds ?? (applyOpens || applyCloses ? [[applyOpens, applyCloses]] : []), p.id);
  }
});

test('확인일: 가장 먼저 확인한 날과 모두 같은 날인지', () => {
  const at = (checkedAt, id) => ({ ...shown[0], id, checkedAt });
  assert.deepEqual((({ oldest, same }) => ({ oldest, same }))(homeFeed([at('2026-12-15', 'a'), at('2026-12-09', 'b')])), { oldest: '2026-12-09', same: false });
  assert.deepEqual((({ oldest, same }) => ({ oldest, same }))(homeFeed([at('2026-12-15', 'a'), at('2026-12-15', 'b')])), { oldest: '2026-12-15', same: true });
  assert.deepEqual(homeFeed([]), { version: FEED_VERSION, oldest: null, same: false, programs: [] });
});

test('과정마다 대학 원문 주소가 있다(확인한 지 오래되면 홈이 그 주소로 보낸다)', () => {
  for (const p of feedPrograms(shown)) {
    assert.match(p.source.url, /^https:\/\//, p.id);
    assert.ok(p.source.title.ko && p.source.title.en, p.id);
    assert.match(p.checkedAt, /^\d{4}-\d{2}-\d{2}$/, p.id);
  }
});
