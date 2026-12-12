import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { anonymize as anonymizePackage } from '../packages/synk-pii-rules/index.mjs';
import { anonymize as anonymizeDesktop } from '../desktop/renderer/solio-mentor-model.mjs';

const source = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const dictionary = JSON.parse(source('packages/synk-pii-rules/dictionary.json'));

// 소스의 단어 선언만 읽는다. 문자열 펼침(SURNAME)과 앞서 정의한 집합의 펼침을 구분한다.
function stringList(body, prior = {}) {
  const words = [];
  let rest = body.replace(/\/\/[^\n]*/g, '').trim();
  while (rest) {
    const match = /^(\.\.\.)?(?:'([^'\\]*)'|([A-Z_]+))\s*(?:,|$)/.exec(rest);
    assert.ok(match, '사전 원문에서 해석하지 못한 구문이 있다');
    const [, spread, word, name] = match;
    if (name) {
      assert.ok(spread && Object.hasOwn(prior, name), name);
      words.push(...prior[name]);
    } else if (spread) words.push(...word);
    else words.push(word);
    rest = rest.slice(match[0].length).trim();
  }
  return words;
}

function jsDictionary(source) {
  const sets = {};
  for (const [, name, words] of source.matchAll(/^const (BANKS|SIDO) = '([^']+)';/gm)) {
    sets[name] = words.split('|');
  }
  const lists = /^const (?:([A-Z_]+) = new Set\(\[([\s\S]*?)\]\)|(ID_LABELS) = \[([\s\S]*?)\]);/gm;
  for (const [, name, words, idLabels, ids] of source.matchAll(lists)) {
    sets[name ?? idLabels] = [...new Set(stringList(words ?? ids, sets))];
  }
  const labels = source.match(/^const LABEL = (\{.*\});/m)[1];
  return { sets, labels: JSON.parse(labels.replace(/(\w+):/g, '"$1":').replaceAll("'", '"')) };
}

function rustDictionary(source) {
  const sets = {};
  for (const [, name, words] of source.matchAll(/^const (BANKS|SIDO): &str = "([^"]+)";/gm)) {
    sets[name] = words.split('|');
  }
  const body = source.match(/fn sets\(\)[\s\S]*?get_or_init\(\|\| Sets \{([\s\S]*?)\}\)/)[1];
  for (const [, name, words] of body.matchAll(/(\w+):\s*set\(&(\[[\s\S]*?\])\)/g)) {
    sets[name.toUpperCase() + '_STOP'] = JSON.parse(words);
  }
  const table = source.match(/pub fn label_of[\s\S]*?match kind \{([\s\S]*?)\}/)[1];
  const labels = {};
  for (const [, key, label] of table.matchAll(/(?:"(\w+)"|_)\s*=>\s*"([^"]+)"/g)) labels[key ?? 'extra'] = label;
  return { sets, labels };
}

function guardCases(source) {
  return stringList(source.match(/^const PII_CASES = \[([\s\S]*?)\];/m)[1]);
}

test('PII 정본은 패키지의 12개 단어 집합과 가림 이름을 펼친 값까지 보존한다', () => {
  assert.equal(dictionary.schema, 'synk-pii-dictionary/v1');
  assert.equal(Object.keys(dictionary.sets).length, 12);
  assert.deepEqual(jsDictionary(source('packages/synk-pii-rules/index.mjs')), {
    sets: dictionary.sets, labels: dictionary.labels,
  });
});

test('데스크톱과 Shield의 사전 전체를 대조하고 정본과의 기존 차이를 항목별로 검사한다', t => {
  const desktop = jsDictionary(source('desktop/renderer/solio-mentor-model.mjs'));
  const shield = rustDictionary(source('experiences/synk-shield/crates/shield-pii/src/anonymize.rs'));
  assert.deepEqual(desktop, shield);
  assert.deepEqual(desktop.labels, dictionary.labels);
  const { sets } = dictionary;
  if (isDeepStrictEqual(desktop.sets, sets)) return;

  // 기존 차이가 모두 해소되면 위의 전체 대조만으로 통과한다.
  const missing = Object.keys(sets).filter(name => !Object.hasOwn(desktop.sets, name));
  assert.deepEqual(missing, ['ID_LABELS', 'SURNAME', 'JOIN_NOT_NAME', 'PLAIN_PII', 'NOT_PERSON']);
  assert.deepEqual(sets.ID_LABELS, ['주민등록번호', '주민번호', '외국인등록번호', '외국인번호']);
  for (const [name, words] of Object.entries(desktop.sets)) {
    if (name === 'CLIENT_STOP' || name === 'COMPANY_STOP') {
      // 두 원문에는 패키지에서 추가한 ...ID_LABELS만 없다. 다른 누락이나 추가는 실패한다.
      assert.deepEqual([...sets.ID_LABELS, ...words], sets[name], name);
    } else assert.deepEqual(words, sets[name], name);
  }
  t.diagnostic('패키지 전용 집합 5개. 데스크톱과 Shield의 CLIENT_STOP 및 COMPANY_STOP에는 ID_LABELS 4개가 빠져 있다.');
});

test('기존 골든 20건과 추가 6건에서 두 JS 구현의 전체 익명화 결과가 바이트까지 같다', () => {
  const golden = guardCases(source('tests/synk-filter-guard.test.mjs'));
  assert.equal(golden.length, 20);
  assert.deepEqual(dictionary.goldenCases, golden);
  const extra = [
    '대표자: 홍길동 / 연락처: 010-0000-1111', '회사명: 주식회사 한빛', '고객사 후보 전체',
    '성명: Jane Doe', '대표자: 이민지, 김가람', '대표자: 홍길동 / 지분: 60%',
  ];
  for (const text of [...dictionary.goldenCases, ...extra]) {
    assert.equal(JSON.stringify(anonymizePackage({ text })), JSON.stringify(anonymizeDesktop({ text })), text);
  }
});
