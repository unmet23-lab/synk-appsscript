'use strict';
// 생성 도구(tools/topik-unit-draft.mjs)로 만든 TOPIK 단원 원고(U17부터)가 U14와 같은 기준을 지키는지 본다(2026-12-04).
// 단원 원천은 strata/topik-ii.units.draft.json이고, 그 가운데 원고 파일이 있는 단원만 본다. 점검 함수는 도구와 같다(tools/lib/topik-unit-check.mjs).
// 자료 합계 · 문형 배분 · 판정기 통과 · 쓰기 분량 · 문항 검사기 · 검수 표시의 지문을 모두 그 함수가 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const lib = () => import(pathToFileURL(path.join(root, 'tools/lib/topik-unit-check.mjs')).href);
const source = require('../strata/topik-ii.units.draft.json');
const present = source.units.filter(unit => fs.existsSync(path.join(root, 'experiences/topik-units', unit.id.toLowerCase() + '.json')));
const load = rel => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

test('draft source: units are not in topik-ii.units.json, grammar from the 3급 (spring) or 4급 (autumn) layer, writing specs are complete', () => {
  const layer = new Map(require('../strata/topik-ii.grammar.json').points.map(point => [point[0], point]));
  const done = new Set(require('../strata/topik-ii.units.json').units.map(unit => unit.id));
  for (const unit of source.units) {
    assert.equal(done.has(unit.id), false, `${unit.id} is already in topik-ii.units.json`);
    for (const g of unit.grammar) {
      assert.equal(layer.get(g.id)?.[1], g.form, `${unit.id} ${g.id}`);
      assert.ok(g.stems.length, `${unit.id} ${g.id} stems`);
    }
    for (const spec of unit.writing_spec) assert.ok(spec.min < spec.max && spec.topik.startsWith('TII-W-'), `${unit.id} writing`);
    assert.ok(unit.measure.B && unit.measure.C, unit.id);
    // 봄 학기(U01~U12)는 공식 3급 문형, 가을 학기(U17~)는 공식 4급 문형을 대표로 건다(뼈대 4-1 · 4-2).
    const n = Number(unit.id.slice(1));
    assert.equal(unit.semester, n <= 12 ? 'spring' : 'autumn', unit.id);
    assert.equal(unit.level, n <= 12 ? 3 : 4, unit.id);
    if (n <= 12) for (const g of unit.grammar) assert.equal(layer.get(g.id)[3], 3, `${unit.id} ${g.id} is not 3급`);
  }
});

test('the pilot units U17 and U18 exist', () => {
  assert.deepEqual(present.map(unit => unit.id).filter(id => ['U17', 'U18'].includes(id)), ['U17', 'U18']);
});

// 12-05: 4급 남은 여섯 단원(U19~U24)도 같은 생성 도구로 만들었다 — 원천과 원고가 모두 있어야 한다.
test('the rest of 4급 (U19-U24) has a source and a unit file', () => {
  const ids = ['U19', 'U20', 'U21', 'U22', 'U23', 'U24'];
  assert.deepEqual(source.units.map(unit => unit.id).filter(id => ids.includes(id)), ids);
  assert.deepEqual(present.map(unit => unit.id).filter(id => ids.includes(id)), ids);
  // 꿈 장면 단원(★)은 U21 의견 · U24 끝 무대다(뼈대 4-2).
  assert.deepEqual(source.units.filter(unit => unit.dream && Number(unit.id.slice(1)) > 12).map(unit => [unit.id, unit.dream.beat]), [['U17', 'schedule'], ['U21', 'opinion'], ['U24', 'debut']]);
});

// 12-05: 봄 학기 3급 전반 여섯 단원(U01~U06)도 같은 생성 도구로 만들었다 — 뼈대 4-1 표의 대표 문형 그대로다.
test('the first half of 3급 (U01-U06) has a source and a unit file, with the skeleton grammar', () => {
  const ids = ['U01', 'U02', 'U03', 'U04', 'U05', 'U06'];
  assert.deepEqual(source.units.map(unit => unit.id).filter(id => ids.includes(id)), ids);
  assert.deepEqual(present.map(unit => unit.id).filter(id => ids.includes(id)), ids);
  const grammar = Object.fromEntries(source.units.filter(unit => ids.includes(unit.id)).map(unit => [unit.id, unit.grammar.map(g => g.id)]));
  assert.ok(grammar.U01.includes('S354'), 'U01 keeps S354 -어 드리다 (뼈대 4-1)');
  assert.deepEqual(grammar.U02, ['S316', 'S314', 'S322']);
  assert.deepEqual(grammar.U03, ['S362', 'S328', 'S338']);
  assert.deepEqual(grammar.U04, ['S352', 'S353', 'S348', 'S364']);
  assert.deepEqual(grammar.U05, ['S332', 'S345', 'S349', 'S321']);
  assert.deepEqual(grammar.U06, ['S367', 'S358', 'S326']);
  // 꿈 장면 단원(★)은 U03 자기 PR · U06 일정 전하기다. 관용 표현 가로 줄기는 U05부터다(뼈대 4-3).
  assert.deepEqual(source.units.filter(unit => unit.dream && ids.includes(unit.id)).map(unit => [unit.id, unit.dream.beat]), [['U03', 'pr'], ['U06', 'relay']]);
  assert.deepEqual(source.units.filter(unit => ids.includes(unit.id) && unit.idioms_note).map(unit => unit.id), ['U05', 'U06']);
});

// 12-05: 봄 학기 3급 후반 여섯 단원(U07~U12)도 같은 생성 도구로 만들었다 — 뼈대 4-1 표의 대표 문형 그대로다.
test('the second half of 3급 (U07-U12) has a source and a unit file, with the skeleton grammar and cross threads', () => {
  const ids = ['U07', 'U08', 'U09', 'U10', 'U11', 'U12'];
  assert.deepEqual(source.units.map(unit => unit.id).filter(id => ids.includes(id)), ids);
  assert.deepEqual(present.map(unit => unit.id).filter(id => ids.includes(id)), ids);
  const units = Object.fromEntries(source.units.filter(unit => ids.includes(unit.id)).map(unit => [unit.id, unit]));
  const grammar = id => units[id].grammar.map(g => g.id);
  assert.deepEqual(grammar('U07'), ['S366', 'S336', 'S320', 'S361']);
  assert.deepEqual(grammar('U08'), ['S324', 'S323', 'S340', 'S350']);
  assert.deepEqual(grammar('U09'), ['S356', 'S351', 'S359']);
  assert.deepEqual(grammar('U10'), ['S335', 'S317', 'S346', 'S341']);
  assert.deepEqual(grammar('U11'), ['S319', 'S357', 'S315', 'S347']);
  assert.deepEqual(grammar('U12'), ['S327', 'S337', 'S311', 'S329']);
  // 꿈 장면(★)은 U10 의견 내기 하나. 관용 표현은 모든 단원, 한국 문화 가로 줄기는 U09부터다(뼈대 4-3).
  assert.deepEqual(ids.filter(id => units[id].dream).map(id => [id, units[id].dream.beat]), [['U10', 'opinion']]);
  assert.deepEqual(ids.filter(id => /관용 표현.*「[^」]+」를 손님/.test(units[id].idioms_note || '')), ids);
  assert.deepEqual(ids.filter(id => units[id].culture_note), ['U09', 'U10']);
  // U11은 실제 법령 · 허용 시간 · 최저임금을 쓰지 않고 교내 가상 규정만 쓴다(고증 제약).
  assert.match(units.U11.fact_note, /가상/);
  assert.match(units.U11.fact_note, /최저임금/);
  // 생성된 U11 원고 · 문항도 실제 출입국 규정 이름을 쓰지 않고, 화면 자료는 모두 가상 자료로 표시한다.
  const u11 = load('experiences/topik-units/u11.json');
  assert.doesNotMatch(JSON.stringify(u11) + JSON.stringify(load('experiences/topik-items/items/tii-u11.json')), /하이코리아|출입국/);
  for (const [name, data] of Object.entries(u11.data)) if (data.title) assert.match(data.title, /\(가상 자료\)$/, `U11 data ${name}`);
});

// 12-05: 24단원 전체 — 봄 학기 U01~U12와 가을 학기 U17~U24는 생성 원고, U13~U16은 손으로 쓴 원고다. 모든 단원 파일이 있고 대사 검수 도구가 모두 읽는다.
// 문항 묶음은 생성 단원 20개와 손으로 쓴 U14에 있다(U13 · U15 · U16은 원고만 있다).
test('all 24 units (U01-U24) have a unit file, generated units have an item batch, and the review tool reads every unit', async () => {
  const ids = Array.from({ length: 24 }, (_, i) => 'u' + String(i + 1).padStart(2, '0'));
  for (const id of ids) {
    assert.ok(fs.existsSync(path.join(root, 'experiences/topik-units', id + '.json')), `${id} unit file`);
    assert.equal(fs.existsSync(path.join(root, 'experiences/topik-items/items', `tii-${id}.json`)), !['u13', 'u15', 'u16'].includes(id), `tii-${id} item batch`);
  }
  const { UNIT_LINE_FILES } = await import(pathToFileURL(path.join(root, 'tools/lib/topik-unit-lines.mjs')).href);
  assert.deepEqual(UNIT_LINE_FILES.map(file => path.basename(file, '.json')), ids);
  assert.deepEqual(present.map(unit => unit.id), [...ids.slice(0, 12), ...ids.slice(16)].map(id => id.toUpperCase()));
});

for (const unit of present) {
  const id = unit.id.toLowerCase();
  test(`${unit.id}: unit content passes the U14 checks (data sums, three lines per grammar point, speaking judge, writing length)`, async () => {
    const { checkUnitContent } = await lib();
    assert.deepEqual(await checkUnitContent(load(`experiences/topik-units/${id}.json`), unit), []);
  });

  test(`${unit.id}: item batch passes the item validator and matches the unit's list`, async () => {
    const { checkUnitItems } = await lib();
    assert.deepEqual(await checkUnitItems(load(`experiences/topik-items/items/tii-${id}.json`), load(`experiences/topik-units/${id}.json`)), []);
  });

  test(`${unit.id}: review marks match the current review unit, and the review tool reads this unit`, async () => {
    const { unitEpisode, UNIT_LINE_FILES } = await import(pathToFileURL(path.join(root, 'tools/lib/topik-unit-lines.mjs')).href);
    const { dramaReviewRows, dramaReviewStatus } = await import(pathToFileURL(path.join(root, 'tools/lib/drama-spec-review-unit.mjs')).href);
    assert.ok(UNIT_LINE_FILES.some(file => path.basename(file) === id + '.json'), `${id} is not in UNIT_LINE_FILES`);
    const content = load(`experiences/topik-units/${id}.json`);
    const ep = unitEpisode(content);
    const rows = dramaReviewRows(ep);
    assert.deepEqual(rows.map(row => row.row.id), [...content.cafe.frames, content.measure.B, content.measure.C].map(row => row.id));
    for (const entry of rows) assert.equal(dramaReviewStatus(entry, ep.id).stale, false, `${entry.row.id}: 검수 뒤 바뀜 — node tools/topik-review.mjs 준비 <이름> --드라마 ${entry.row.id}`);
  });
}
