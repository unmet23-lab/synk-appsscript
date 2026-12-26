'use strict';
// 홈택스 일괄발급에 올릴 엑셀(2026-12-24): 칸 차례, 글 다듬기, 50건마다 나누기, 다시 읽어 보기. 자료는 모두 지어낸 값이다
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../src/solio-bill-file.cjs');
const {readSheets} = require('../src/solio-tax-sheet.cjs');
const {readTable} = require('../src/solio-tax-read.cjs');
const {readZip} = require('../src/office-ooxml.cjs');
const {OWNER, MOON, noOf} = require('./helpers/solio-bill-book.cjs');

const one = (more = {}) => ({id: '1', no: MOON.no, name: MOON.name, boss: MOON.boss, mail: 'moon@example.com', date: '2026-12-03', item: '제품 촬영', supply: 500000, vat: 50000, claim: '02', ...more}), WHEN = new Date('2026-12-24T10:00:00Z');
const cells = r => Object.fromEntries(r.map((v, i) => [i, v]).filter(([, v]) => v !== ''));

test('한 장이 홈택스 양식의 59칸에 제자리로 들어간다', () => {
  assert.equal(X.HEAD.length, 59); assert.equal(X.HEAD_AT, 6);
  const at = Object.fromEntries([0, 1, 2, 4, 5, 10, 12, 13, 17, 19, 20, 22, 23, 27, 28, 58].map(i => [i, X.HEAD[i].replace(/\s+/g, ' ').trim()]));
  assert.deepEqual(at, {0: '전자(세금)계산서 종류 (01:일반, 02:영세율)', 1: '작성일자', 2: '공급자 등록번호 ("-" 없이 입력)', 4: '공급자 상호', 5: '공급자 성명', 10: '공급받는자 등록번호 ("-" 없이 입력)', 12: '공급받는자 상호', 13: '공급받는자 성명', 17: '공급받는자 이메일1',
    19: '공급가액 합계', 20: '세액 합계', 22: '일자1 (2자리, 작성년월 제외)', 23: '품목1', 27: '공급가액1', 28: '세액1', 58: '영수(01), 청구(02)'});
  assert.deepEqual(cells(X.row(one(), OWNER)), {0: '01', 1: '20261203', 2: OWNER.no, 4: '만든 사진관', 5: '김가상', 10: MOON.no, 12: '(주)달빛상사', 13: '홍길동', 17: 'moon@example.com', 19: '500000', 20: '50000', 22: '03', 23: '제품 촬영', 27: '500000', 28: '50000', 58: '02'});
  assert.equal(X.row(one({claim: '01'}), OWNER)[58], '01');
});

test('보이지 않는 글자와 그림 글자는 빼고, 부호로 시작하는 글은 그대로 글자로 담는다', () => {
  assert.equal(X.plain('촬영\u200b\u0000 📷 두\n번'), '촬영 두 번'); assert.equal(X.plain('가-나 & <다>'), '가-나 & <다>'); assert.equal(X.plain(null), '');
  assert.equal(X.widthOf('가a'), 3, '한글은 둘로 센다'); for (const s of ['-18도 냉동 보관', '=1+1', '+82 상사', '@상사']) { const xml = readZip(X.files([one({name: s, item: s})], OWNER, WHEN)[0].bytes); assert.equal(X.row(one({item: s}), OWNER)[23], s); assert.ok(xml.text('xl/sharedStrings.xml').includes(`<t xml:space="preserve">${s}</t>`), s); assert.doesNotMatch(xml.text('xl/worksheets/sheet1.xml'), /<f[ >]/); }
});

test('메일은 온전한 주소만 그대로 담고, 아니면 비워 둔다', () => {
  // 앞 글자를 떼거나 자르면 모르는 분의 주소가 될 수 있다
  const at = mail => X.row(one({mail}), OWNER)[17]; assert.equal(at('moon+tax@example.com'), 'moon+tax@example.com'); assert.equal(at('a'.repeat(28) + '@example.com'), 'a'.repeat(28) + '@example.com', '마흔 글자'); for (const v of ['_moon_@example.com', 'moon.kim-1@my-shop.example.co.kr', 'm@a--b.example.com']) assert.equal(at(v), v);
  for (const v of ['+sales@example.com', '=a@example.com', '-a@example.com', '.a@example.com', 'kim..min@example.com', 'kim.@example.com', 'kim@-example.com', 'kim@example-.com', 'kim@example..com', 'a@example', 'a b@example.com', 'a@example.com, b@example.com', '가@example.com', 'a'.repeat(29) + '@example.com', '', null, undefined]) { assert.equal(at(v), '', String(v)); assert.equal(X.goodMail(v), false, String(v)); }
});

test('비어 있거나 칸보다 길어서 담을 수 없는 것을 먼저 안다', () => {
  assert.deepEqual(X.lacks(one(), OWNER), []); assert.deepEqual(X.lacks(one({boss: ' ', item: '📷'}), OWNER), ['boss', 'item']); assert.deepEqual(X.lacks(one({no: '1234567890', name: ''}), OWNER), ['no', 'name']);
  assert.deepEqual(X.lacks(one({no: OWNER.no}), OWNER), ['same']); assert.deepEqual(X.lacks(one(), {no: '', name: '', boss: ''}), ['myNo', 'myName', 'myBoss']);
  // 넘치는 글은 자르지 않는다. 상호가 다른 세금계산서가 끊기지 않게 다시 적어 주시기를 청한다
  const long = {name: '가'.repeat(35), boss: '나'.repeat(15), item: '다'.repeat(50)}, more = Object.fromEntries(Object.entries(long).map(([k, v]) => [k, v + 'a'])), me = {...OWNER, name: long.name, boss: long.boss}; assert.deepEqual(X.lacks(one(long), me), []); assert.deepEqual([12, 13, 23, 4, 5].map(i => X.row(one(long), me)[i]), [long.name, long.boss, long.item, long.name, long.boss]);
  assert.deepEqual(X.lacks(one(more), {...OWNER, name: more.name, boss: more.boss}), ['myName', 'myBoss', 'name', 'boss', 'item']);
});

test('만든 엑셀을 다시 열면 여섯째 줄이 머리글이고 일곱째 줄부터 적은 그대로다', () => {
  const [f] = X.files([one({name: '가 & 나 <다> "라"'}), one({id: '2', no: noOf(2), date: '2026-12-30', supply: 100, vat: 10})], OWNER, WHEN); assert.deepEqual([f.name, f.n], ['세금계산서_2026-12_2건', 2]);
  // 읽을 때 빈 줄은 빠지고 줄바꿈은 빈칸이 된다. 줄 번호는 아래에서 시트의 원문으로 본다
  const [rows, ...rest] = readSheets(f.bytes), text = r => Array.from({length: 59}, (_, i) => String(r?.[i] ?? '')); assert.deepEqual([rest.length, rows.length], [0, 4]);
  assert.equal(rows[0][0], X.TITLE); assert.deepEqual(text(rows[1]), X.HEAD.map(h => h.replace(/\s+/g, ' ').trim())); assert.deepEqual(text(rows[2]), X.row(one({name: '가 & 나 <다> "라"'}), OWNER)); assert.deepEqual([1, 10, 22].map(i => rows[3][i]), ['20261230', noOf(2), '30']);
  // 번호와 날짜, 금액이 모두 글자로 적혀 0으로 시작하는 값이 바뀌지 않고, 계산식이 없다
  const xml = readZip(f.bytes).text('xl/worksheets/sheet1.xml'); assert.deepEqual([...xml.matchAll(/<row r="(\d+)">/g)].map(m => m[1]), ['1', '6', '7', '8']); assert.doesNotMatch(xml, /<f>/); assert.ok([...xml.matchAll(/<c [^>]*>/g)].every(m => /s="1" t="s"/.test(m[0]))); assert.match(xml, /<dimension ref="A1:BG8"\/>/);
  // 올리실 엑셀을 장부에 잘못 넣으셔도 이미 끊은 매출로 읽지 않는다
  assert.equal(readTable(readSheets(f.bytes), {file: 'f', name: f.name + '.xlsx', my: OWNER.no}).ok, false);
});

test('한 번 서명해 끊을 수 있는 50건마다 파일을 나누고, 여러 달이면 이름에 적는다', () => {
  const list = Array.from({length: 51}, (_, i) => one({id: String(i), date: i ? '2026-12-03' : '2026-11-30'})), fs = X.files(list, OWNER, WHEN);
  assert.deepEqual(fs.map(f => [f.name, f.n]), [['세금계산서_2026-11부터_50건_1번째', 50], ['세금계산서_2026-11부터_1건_2번째', 1]]); assert.ok(fs.every(f => f.bytes.length < 1048576), '홈택스는 1MB까지 받는다');
});
