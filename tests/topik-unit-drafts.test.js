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

test('draft source: units come after U16, grammar from the 4급 layer, writing specs are complete', () => {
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
  assert.deepEqual(source.units.filter(unit => unit.dream).map(unit => [unit.id, unit.dream.beat]), [['U17', 'schedule'], ['U21', 'opinion'], ['U24', 'debut']]);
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
