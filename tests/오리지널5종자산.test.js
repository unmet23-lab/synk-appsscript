'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const 자산 = require('../tools/lib/마스코트자산');

const 루트 = path.join(__dirname, '..');
const 기대6종 = ['mongle', 'solio', 'noya', 'yuzu', 'bito', 'moru'];

function 보유자산() {
  return 자산.오리지널목록().flatMap((c) => c.종류.map((종류) => ({ id: c.id, 종류 })));
}

test('오리지널6종은 정해진 여섯이고 순서도 고정이다(카피바라 없음)', () => {
  assert.deepEqual([...자산.오리지널6종], 기대6종);
  assert.ok(!자산.오리지널6종.includes('capybara'));
  assert.equal(자산.오리지널폴더, 'docs/캐릭터/오리지널5종_화보_20261208');
  assert.equal(자산.오리지널가이드, 'docs/캐릭터/오리지널5종_화보_20261208/가이드.md');
  assert.deepEqual(자산.오리지널목록().map((c) => c.id), 기대6종);
  for (const c of 자산.오리지널목록()) {
    assert.deepEqual(c.종류, ['화보', '누끼', '턴어라운드', '표정시트']);
    assert.equal(c.영문명, c.id.toUpperCase());
  }
});

test('가이드와 6종 보유 자산이 모두 디스크에 있고 비어 있지 않다', () => {
  const 가이드 = fs.statSync(path.join(루트, 자산.오리지널가이드));
  assert.ok(가이드.isFile() && 가이드.size > 0);
  const 목록 = 보유자산();
  assert.equal(목록.length, 6 * 4);
  for (const { id, 종류 } of 목록) {
    const 절대 = 자산.오리지널절대경로(id, 종류);
    assert.equal(절대, path.join(루트, 자산.오리지널경로(id, 종류)));
    const s = fs.statSync(절대);
    assert.ok(s.isFile() && s.size > 0, `${id} ${종류}: ${절대}`);
  }
});

test('한글명 · 대소문자 · 앞뒤 공백을 같은 캐릭터로 읽는다', () => {
  const 한글 = { 몽글: 'mongle', 솔리오: 'solio', 노야: 'noya', 유주: 'yuzu', 비토: 'bito', 모루: 'moru' };
  for (const [이름, id] of Object.entries(한글)) {
    assert.equal(자산.오리지널경로(이름), 자산.오리지널경로(id));
    assert.equal(자산.오리지널경로(이름, '누끼'), 자산.오리지널경로(id, '누끼'));
  }
  assert.equal(자산.오리지널경로('몽글', '턴어라운드'), 'docs/캐릭터/오리지널5종_화보_20261208/기준시트/mongle-turnaround.webp');
  assert.equal(자산.오리지널경로('MONGLE', '표정시트'), 'docs/캐릭터/오리지널5종_화보_20261208/기준시트/mongle-expressions.webp');
  assert.equal(자산.오리지널경로('SOLIO', '턴어라운드'), 'docs/캐릭터/오리지널5종_화보_20261208/기준시트/solio-turnaround.webp');
  assert.equal(자산.오리지널경로('bito', '표정시트'), 'docs/캐릭터/오리지널5종_화보_20261208/기준시트/bito-expressions.webp');
  assert.equal(자산.오리지널경로('  noya  '), 'docs/캐릭터/오리지널5종_화보_20261208/noya-studio-169.webp');
  assert.equal(자산.오리지널경로(' 유주 ', '누끼'), 'docs/캐릭터/오리지널5종_화보_20261208/누끼/yuzu-cutout.webp');
  assert.equal(자산.오리지널경로('모루', '누끼'), 'docs/캐릭터/오리지널5종_화보_20261208/누끼/moru-cutout.webp');
  assert.equal(자산.오리지널경로('MONGLE'), 'docs/캐릭터/오리지널5종_화보_20261208/mongle-studio-169.webp');
  for (const { id, 종류 } of 보유자산()) assert.ok(!자산.오리지널경로(id, 종류).includes('\\'));
});

test('몽글 누끼는 기존 4K 정본 본체 누끼와 같다', () => {
  assert.equal(자산.오리지널경로('몽글', '누끼'), 자산.경로('본체', { 누끼: true }));
  assert.equal(자산.오리지널절대경로('mongle', '누끼'), 자산.절대경로('본체', { 누끼: true }));
});

function webp청크읽기(buf, 파일표시) {
  assert.ok(buf.length >= 12, `${파일표시}: WebP 헤더가 짧다`);
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `${파일표시}: RIFF 헤더 아님`);
  assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', `${파일표시}: WEBP 헤더 아님`);
  const 청크들 = [];
  let off = 12;
  while (off + 8 <= buf.length) {
    const fourcc = buf.subarray(off, off + 4).toString('ascii');
    const size = buf.readUInt32LE(off + 4);
    const start = off + 8;
    const end = start + size;
    assert.ok(end <= buf.length, `${파일표시}: ${fourcc} 청크 길이가 파일 끝을 넘는다`);
    청크들.push({ fourcc, data: buf.subarray(start, end) });
    off = end + (size % 2);
  }
  assert.equal(off, buf.length, `${파일표시}: RIFF 끝 뒤에 알 수 없는 꼬리 바이트가 남았다`);
  return 청크들;
}

test('공개 WebP 자산에 EXIF · XMP · C2PA · 도구 메타데이터 청크가 없다', () => {
  const 허용청크 = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH']);
  const 기본웹피 = 보유자산()
    .map(({ id, 종류 }) => ({ id, 종류, 파일: 자산.오리지널절대경로(id, 종류) }))
    .filter(({ 파일 }) => 파일.endsWith('.webp'));
  const 표정컷웹피 = 기대6종.flatMap((id) =>
    자산.오리지널표정컷(id).map((e) => ({ id, 종류: '표정컷', 파일: e.absPath })),
  );
  const 웹피 = [...기본웹피, ...표정컷웹피];
  assert.equal(기본웹피.length, 6 + 6 + 6 + 5);   // 화보 6 · 턴어라운드 6 · 표정시트 6 · 누끼 5(몽글은 4K 정본 PNG)
  assert.equal(표정컷웹피.length, 6 * 6);          // 개별 6표정 컷 36종
  for (const { 종류, 파일 } of 웹피) {
    const 표시 = path.relative(루트, 파일);
    const 청크들 = webp청크읽기(fs.readFileSync(파일), 표시);
    const 이름들 = 청크들.map((c) => c.fourcc);
    const 미허용 = 이름들.filter((name) => !허용청크.has(name));
    assert.deepEqual(미허용, [], `${표시}: 허용 외 청크 발견 (${미허용.join(', ')})`);
    const vp8x = 청크들.find((c) => c.fourcc === 'VP8X');
    if (vp8x) {
      const flags = vp8x.data[0];
      assert.equal(flags & 0x20, 0, `${표시}: ICCP 메타데이터 플래그가 켜져 있다`);
      assert.equal(flags & 0x08, 0, `${표시}: EXIF 메타데이터 플래그가 켜져 있다`);
      assert.equal(flags & 0x04, 0, `${표시}: XMP 메타데이터 플래그가 켜져 있다`);
    }
    if (종류 === '누끼') {
      const vp8l = 청크들.find((c) => c.fourcc === 'VP8L');
      const vp8l알파 = Boolean(vp8l && vp8l.data.length >= 5 && vp8l.data[0] === 0x2f && ((vp8l.data.readUInt32LE(1) >>> 28) & 1) === 1);
      const 알파있음 = 이름들.includes('ALPH') || vp8l알파 || Boolean(vp8x && (vp8x.data[0] & 0x10));
      assert.ok(알파있음, `${표시}: 투명 누끼에 알파 채널이 없다`);
    }
  }
});

test('없는 캐릭터 · 모르는 종류는 조용히 물러서지 않고 던진다', () => {
  for (const 틀림 of ['카피바라', 'capybara', '', '   ', null, undefined]) {
    assert.throws(() => 자산.오리지널경로(틀림), (e) => e instanceof Error && /정본에 없다/.test(e.message) && /솔리오/.test(e.message));
  }
  assert.throws(() => 자산.오리지널경로('solio', '영상'), (e) => e instanceof Error && /종류/.test(e.message) && /표정시트/.test(e.message));
  assert.throws(() => 자산.오리지널절대경로('카피바라'), Error);
  assert.throws(() => 자산.오리지널표정컷('카피바라'), Error);
});

test('오리지널목록 결과를 고쳐도 모듈 안은 그대로다', () => {
  const 첫 = 자산.오리지널목록();
  첫.push({ id: 'capybara' });
  첫[0].이름 = '바뀜';
  첫[1].종류.push('영상');
  첫[1].종류.length = 0;
  const 다시 = 자산.오리지널목록();
  assert.notEqual(다시, 첫);
  assert.equal(다시.length, 6);
  assert.equal(다시[0].이름, '몽글');
  assert.deepEqual(다시[1].종류, ['화보', '누끼', '턴어라운드', '표정시트']);
  assert.equal(자산.오리지널경로('solio', '턴어라운드'), 'docs/캐릭터/오리지널5종_화보_20261208/기준시트/solio-turnaround.webp');
  assert.throws(() => { 자산.오리지널6종.push('capybara'); }, TypeError);
  assert.deepEqual([...자산.오리지널6종], 기대6종);
});
