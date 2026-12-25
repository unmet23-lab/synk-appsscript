import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import source from '../../tools/lib/몽골이름한글.js';
import copy from '../synk-reserve/src/copy.js';
import { build } from './build.mjs';

test('공개용 변환 결과는 댓글 정본과 일치하고 획과 펜은 원본 그대로다', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'mn-hangul-'));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const out = build(join(dir, 'site'));
  const { convert } = await import(pathToFileURL(join(out, 'engine.mjs')).href);
  const dictionary = Object.keys(source.정본사전);
  assert.ok(dictionary.length >= 134);
  const extra = ['Bat', 'Anujin', 'Saruul', 'Bolor', 'Tungalag', 'Дэлгэртуяа', 'Номинцэцэг', 'Мөнхгэрэлт', 'Батишиг', 'Gerelsuvd', 'Tsagaantsetseg', 'Батмөрөн', 'Мөнхнасанбаяржаргал', 'Бат-Эрдэнэ', 'Туул', 'Отгонбаясгалан', 'Наран'];
  for (const name of [...dictionary, ...extra]) {
    const expected = source.변환하기(name, { 이름게시물:true });
    assert.equal(expected.허용, true, name);
    const got = convert(name);
    assert.equal(got.후보[0], expected.한글, name);
    assert.deepEqual(got.후보, expected.후보, name);
  }
  assert.deepEqual(convert('Наран').후보, ['나란', '나랑']);
  assert.equal(convert('Bat').한글, '바트');
  assert.equal(convert('Бат-Эрдэнэ').한글, '바트에르데네');
  for (const name of ['Б.Анужин', 'Батболд Анужин', 'Bat Erdene']) {
    assert.match(convert(name).사유, /전체 이름/);
  }
  for (const name of ['', 'Г', '☀', '漢字', 'Чингис', 'Jennie', 'Бат'.repeat(1000)]) {
    const result = convert(name);
    assert.equal(result.허용, false, name);
    assert.doesNotMatch(result.사유, /전체 이름/);
  }
  for (const file of ['hangul-strokes.mjs', 'name-ink.mjs']) {
    assert.deepEqual(readFileSync(join(out, file)), readFileSync(join(import.meta.dirname, '../seoul-arrival', file)));
  }
  const preview = readFileSync(join(out, 'gift.webp'));
  assert.deepEqual(preview, readFileSync(join(import.meta.dirname, 'gift.webp')));
  assert.ok(preview.length>0 && preview.length<=300000);
  assert.throws(() => build(dir), /새 출력/);
  assert.throws(() => build(out), /새 출력/);
});

test('카드 자리는 그림이 오기 전부터 카드 크기만큼 비워 둔다', () => {
  // 크기가 없으면 화면을 옮긴 뒤에 그림이 펼쳐져 만든 카드가 화면 위로 밀려나고 선물 안내만 남는다.
  const html = readFileSync(join(import.meta.dirname,'index.html'),'utf8');
  const ink = readFileSync(join(import.meta.dirname,'ink.mjs'),'utf8');
  const size = name => ink.match(new RegExp('const ' + name + ' = (\\d+);'))[1];
  const card = html.match(/<img\b[^>]*\bid="card"[^>]*>/g);
  assert.equal(card?.length,1);
  assert.equal(card[0].match(/\bwidth="(\d+)"/)?.[1], size('CARD_WIDTH'));
  assert.equal(card[0].match(/\bheight="(\d+)"/)?.[1], size('CARD_HEIGHT'));
});

test('토픽 공부로 가는 길은 선물 견적과 사전예약 아래에 두고 몽골어로 연다', async () => {
  const { LANGS } = await import('../synk-level/copy.mjs');
  const html = readFileSync(join(import.meta.dirname,'index.html'),'utf8');
  const link = html.match(/<a\b[^>]*\bid="level"[^>]*>([^<]+)<\/a>/);
  const url = new URL(link[0].match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&'));
  assert.equal(url.origin + url.pathname, 'https://synk.im/level/');
  assert.deepEqual([...url.searchParams], [['lang','mn'],['from','name-hangul']]);
  assert.ok(LANGS.includes('mn'));
  assert.equal(link[1], 'TOPIK 4-р түвшний хичээлийг эхэлж үзэх →');
  const at = ['result','card','gift-quote','reserve','level'].map(id => html.indexOf('id="' + id + '"'));
  assert.ok(at.every((n,i) => n > (at[i-1] ?? 0)), at.join());
});

test('이름 선물 견적에는 문의 종류와 빈 조건만 싣는다', () => {
  const html = readFileSync(join(import.meta.dirname,'index.html'),'utf8');
  const link = html.match(/<a\b[^>]*\bid="gift-quote"[^>]*>/g);
  assert.equal(link?.length,1);
  assert.match(link[0],/target="_blank"/);
  assert.match(link[0],/rel="noopener noreferrer"/);
  const url = new URL(link[0].match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&'));
  const { FORM } = copy;
  assert.equal(url.origin + url.pathname, FORM.action.replace('/formResponse','/viewform'));
  assert.equal(url.hash + url.username + url.password, '');
  assert.deepEqual([...url.searchParams.keys()].sort(), ['usp', FORM.type, FORM.body].sort());
  assert.equal(url.searchParams.get('usp'),'pp_url');
  assert.equal(url.searchParams.get(FORM.type),'LAB · 한국어 교육');
  const message = url.searchParams.get(FORM.body);
  const lines = message.split('\n');
  assert.equal(lines.length, 6);
  assert.equal(lines[0], '[Hangul name gift quote]');
  for (const i of [1,2,4]) {
    assert.match(lines[i],/^[А-ЯЁӨҮа-яёөү]/);
    assert.doesNotMatch(lines[i],/Budget \(with currency\):|Purchase timing:/);
  }
  assert.match(lines[2],/MNT/);
  assert.match(lines[2],/₮/);
  assert.doesNotMatch(lines[2],/\d/);
  assert.equal(lines[3], 'Budget (with currency):');
  assert.match(lines[4],/\d{4}-\d\d-\d\d/);
  assert.equal(lines[5], 'Purchase timing:');
  assert.doesNotMatch(message, /Анужин|아누진|@|\d[\d,]*\s*(?:원|₮|KRW|MNT|USD)|[₩$₮]\s*\d/i);
});
