// 미리 서울 문항 은행의 계열 줄(기록 약속 개정안 5-5): 앱이 화면과 같은 함수로 지은 모든 문항(experiences/mongle-app/lib/bank.mjs
// allItems)이 지도에 계열 줄로 있고, 앱이 받는 조각(map/items/mongle-app.json)으로 연 지도가 앱이 넘기는 문항을 하나도 null로 내지 않는가.
// null이면 그 판의 기록이 멈춘다(levels 밖 난도, 줄 없는 계열).
//   · 줄 수 = 은행 문항 수, 계열 = 문항 열쇠, levels = [난도], 능력 = 문항의 능력
//   · 단위 칸: 자모 단위(ko.hangul.*)만 든 문항은 규칙 단위(표지 rule), 나머지는 제품 단위(표지 product), 단위가 없으면 계열 단위
//   · 소리 표지 = 문항의 소리 필수. 읽기(read)는 소리 필수가 아니다
//   · 뜻 표시가 붙은 열쇠(개_1)는 표시 없는 열쇠(개)와 다른 계열이고 단위도 다르다
//   · 멈춤 셋: 지도에 없는 단위, 같은 열쇠의 두 단위, 같은 열쇠의 두 뜻풀이
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { FAMILY_UNIT, FLAGS, openMap } from '../../src/map/index.mjs';
import { MAP_DIR, mapFiles } from '../../tools/map-ship.mjs';
import { REPO_ROOT, TEMPLATE_BANKS } from '../../tools/map-sources.mjs';

const app = name => pathToFileURL(path.join(REPO_ROOT, 'experiences', 'mongle-app', name)).href;
const { allItems, settle, BankError } = await import(app('lib/bank.mjs'));
const { itemOf } = await import(app('lib/record.mjs'));
const { itemFor } = await import(app('street-steps.mjs'));
const readMap = name => JSON.parse(fs.readFileSync(path.join(MAP_DIR, name), 'utf8'));
const index = readMap('index.json');
const items = allItems();

const tAt = field => index.templateFields.indexOf(field);
const families = new Map(index.families.map(([n, key]) => [n, key]));
const rows = new Map(
  index.templates
    .filter(row => row[tAt('bank')] === 'mongle-app')
    .map(row => [families.get(row[tAt('f')]), row]),
);
const onlyHangul = units => units.length > 0 && units.every(unit => unit.startsWith('ko.hangul.'));

test('미리 서울 계열 줄 = 앱 은행의 문항 — 계열은 문항 열쇠, levels는 그 난도 하나, 능력 · 단위 · 표지가 문항과 같다', () => {
  assert.ok(items.length > 700, `은행 문항 ${items.length}`);
  assert.equal(rows.size, items.length);
  for (const item of items) {
    const row = rows.get(item.familyKey);
    assert.ok(row, `${item.itemKey}: 계열 줄이 있다`);
    assert.equal(item.familyKey, item.itemKey);
    assert.deepEqual(row[tAt('levels')], [item.difficulty], item.itemKey);
    assert.equal(row[tAt('skillId')], item.skillId, item.itemKey);
    assert.deepEqual(row[tAt('units')], item.units, item.itemKey);
    const flags = row[tAt('flags')];
    const rule = onlyHangul(item.units);
    assert.equal(!!(flags & FLAGS.rule), rule, `${item.itemKey}: 규칙 단위`);
    assert.equal(
      !!(flags & FLAGS.product),
      item.units.length > 0 && !rule,
      `${item.itemKey}: 제품 단위`,
    );
    assert.equal(!!(flags & FLAGS.audio), item.audioRequired, `${item.itemKey}: 소리 표지`);
    if (item.itemKey.startsWith('mongle-app.read.'))
      assert.equal(item.audioRequired, false, item.itemKey);
  }
});

test('앱이 받는 조각으로 연 지도는 은행 문항을 모두 받는다 — 단위 이름이 있고, 단위 없는 문항은 계열 단위, levels 밖 난도는 받지 않는다', () => {
  // 판 폴더로 나가는 바이트 그대로(빌드가 map/ 아래로 내는 mapFiles — 조각은 커밋하지 않고 빌드가 색인에서 짓는다)
  const shipped = mapFiles(MAP_DIR)?.files;
  assert.ok(shipped?.['items/mongle-app.json'], '빌드가 미리 서울 조각을 낸다');
  const map = openMap({
    index: [JSON.parse(shipped['items/mongle-app.json'].toString('utf8'))],
    units: JSON.parse(shipped['units.json'].toString('utf8')),
  });
  for (const item of items) {
    const got = map.item(item);
    assert.ok(got, `${item.itemKey}: 지도가 받는다`);
    assert.deepEqual(
      got.units,
      item.units.length ? item.units : [`${FAMILY_UNIT}${item.familyKey}`],
      item.itemKey,
    );
    assert.equal(got.audioRequired ?? false, item.audioRequired, item.itemKey);
    for (const unit of got.units) assert.ok(map.unit(unit), `${item.itemKey}: 단위 ${unit}의 이름`);
    const off = [1, 2, 3].find(level => level !== item.difficulty);
    assert.equal(map.item({ ...item, difficulty: off }), null, `${item.itemKey}: 난도 ${off}`);
  }
});

test('뜻 표시가 붙은 열쇠(첫 주의 개)는 표시 없는 열쇠(거리의 세는 말 개)와 다른 계열 · 다른 단위다', () => {
  const marked = itemFor('word', '개', 'single-choice', '1');
  const plain = itemFor('word', '개', 'single-choice');
  assert.equal(marked.itemKey, `${plain.itemKey}_1`);
  assert.notDeepEqual(marked.units, plain.units);
  assert.ok(rows.has(marked.familyKey), '뜻 표시 열쇠의 계열 줄');
  assert.deepEqual(rows.get(marked.familyKey)[tAt('units')], marked.units);
  const counted = items.find(
    item => item.units.includes('ko.word.w2001') && item.itemKey.startsWith('mongle-app.said.'),
  );
  assert.ok(counted, '세는 말 개가 든 문항이 은행에 있다');
  assert.ok(
    !marked.units.some(unit => counted.units.includes(unit)),
    '첫 주의 개는 세는 말 개의 단위를 받지 않는다',
  );
});

const fake = (key, units) => ({
  item: itemOf({ kind: 'word', text: key, units }),
  calc: 'street',
  lang: 'mn',
  where: key,
  gloss: null,
});
const read = bank => TEMPLATE_BANKS['mongle-app'](REPO_ROOT, bank);

test('은행 짓기는 지도에 없는 단위 · 같은 열쇠의 두 단위 · 같은 열쇠의 두 뜻풀이에서 멈춘다', async () => {
  const unknown = { allItems: () => settle([fake('가', ['ko.word.w9999'])]) };
  await assert.rejects(read(unknown), /지도에 없는 단위 ko\.word\.w9999/);
  const mixed = { allItems: () => settle([fake('가', ['ko.hangul.c-g', 'ko.word.w0041'])]) };
  await assert.rejects(read(mixed), /자모 단위와 다른 단위/);
  const twoUnits = {
    allItems: () =>
      settle([fake('가', ['ko.word.w0041']), { ...fake('가', ['ko.word.w2001']), where: '둘째' }]),
  };
  await assert.rejects(read(twoUnits), BankError);
  assert.throws(twoUnits.allItems, /단위가 다르다/);
  const twoGlosses = {
    allItems: () =>
      settle([
        { ...fake('가', []), gloss: 'нохой' },
        { ...fake('가', []), gloss: 'ширхэг', where: '둘째' },
      ]),
  };
  await assert.rejects(read(twoGlosses), BankError);
  assert.throws(twoGlosses.allItems, /뜻풀이가 둘/);
  // 말이 다르면 뜻풀이가 둘이 아니다
  const twoLangs = settle([
    { ...fake('가', []), gloss: 'нохой' },
    { ...fake('가', []), gloss: 'dog', lang: 'en' },
  ]);
  assert.equal(twoLangs.length, 1);
  assert.equal((await read({ allItems: () => twoLangs })).length, 1);
});
