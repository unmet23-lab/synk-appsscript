'use strict';
// 공개 도구(tools/공개.js)가 올린 뒤 공개 주소의 바이트를 대조하는 길이다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 도구, 속, 글, 새공개본, 공개서버 } = require('./lib/공개판.cjs');

test('바이트 대조 실패: 공개 주소가 옛 바이트를 주면 「올림·확인 덜 됨」과 다른 파일을 알린다', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '옛\n', 'b.txt': 'b\n' });
  const 서버 = await 공개서버(t);
  서버.파일.set('a.txt', 글('옛\n')); // Pages가 아직 옛 판을 내준다
  const 로컬 = 공.로컬('빌드', { 'a.txt': '새\n' });
  const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'] }));
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 계획: 미리.계획, 메시지: 'Publish a', 주소: 서버.주소, 기다림: 0.02, 간격: 0.3 }));
  assert.equal(r.결과, '올림·확인 덜 됨');
  assert.equal(공.머리(), r.커밋, 'push는 됐다');
  assert.equal(r.확인.대조.통과, false);
  assert.deepEqual(r.확인.대조.다름.map((x) => [x.경로, x.상태]), [['a.txt', 200]]);
  assert.match(속.올리기글(r, []), /바이트 대조 실패 0\/1[\s\S]*다름 a\.txt/);
});

test('확인: 올라간 커밋을 다시 대조하고(남의 공개도) 지운 파일은 404를 기다린다', async (t) => {
  const 공 = 새공개본(t, { 'keep.txt': 'k\n', 'gone.txt': 'g\n', 'pic.webp': Buffer.from([1, 2, 3]) });
  const 커밋 = 공.올림({ 'keep.txt': 'k2\n', 'pic.webp': Buffer.from([4, 5, 6, 7]), 'README.md': '# x\n', 'feed.xml': '---\nlayout: x\n---\n<rss/>\n' }, ['gone.txt']);
  const 서버 = await 공개서버(t);
  서버.파일.set('keep.txt', 글('k2\n'));
  서버.파일.set('pic.webp', Buffer.from([4, 5, 6, 7]));
  서버.파일.set('README.md', 글('# x\n')); // 머리말 없는 .md는 그대로 나간다
  서버.파일.set('gone.txt', 글('g\n')); // 아직 안 지워짐
  const 반쯤 = await 도구.확인(공.옵션({ 커밋, 주소: 서버.주소, 기다림: 0.01, 간격: 0.2 }));
  assert.equal(반쯤.결과, '확인 덜 됨');
  assert.deepEqual(반쯤.대조.다름.map((x) => x.경로), ['gone.txt']);
  assert.deepEqual(반쯤.빠짐.map((x) => x.경로), ['feed.xml'], 'Jekyll 머리말 파일만 뺀다');
  서버.파일.delete('gone.txt');
  const 됨 = await 도구.확인(공.옵션({ 커밋, 주소: 서버.주소, 기다림: 0.01, 간격: 0.2 }));
  assert.equal(됨.결과, '확인함');
  assert.equal(됨.대조.같음, 4);
  // --부터: 여러 커밋에 걸친 공개도 한 번에 본다
  const 앞 = 공.올림({ 'a.txt': 'a\n' });
  const 끝 = 공.올림({ 'b.txt': 'b\n' });
  서버.파일.set('a.txt', 글('a\n'));
  서버.파일.set('b.txt', 글('b\n'));
  const 범위 = await 도구.확인(공.옵션({ 커밋: 끝, 부터: `${앞}^`, 주소: 서버.주소, 기다림: 0.01, 간격: 0.2 }));
  assert.equal(범위.결과, '확인함');
  assert.equal(범위.대조.전체, 2);
  // 뒤 공개가 같은 파일을 다시 바꾸면 그 경로는 지금 main 판으로 대조한다(Pages는 main 머리를 내준다)
  공.올림({ 'keep.txt': 'k3 — 뒤 공개\n' });
  서버.파일.set('keep.txt', 글('k3 — 뒤 공개\n'));
  const 뒤 = await 도구.확인(공.옵션({ 커밋, 주소: 서버.주소, 기다림: 0.01, 간격: 0.2 }));
  assert.equal(뒤.결과, '확인함', JSON.stringify(뒤.대조));
  assert.deepEqual(뒤.대조.뒤바뀜, ['keep.txt']);
  assert.match(속.확인결과글(뒤), /지금 main\([0-9a-f]{7}\) 판으로 대조: keep\.txt/);
});

test('바이트 대조: 8MB 넘는 파일은 HEAD 크기가 다르면 몸을 받지 않는다', async (t) => {
  const 큰 = Buffer.alloc(9 * 1024 * 1024, 3);
  const 공 = 새공개본(t, { 'big.bin': Buffer.alloc(10, 1) });
  const 서버 = await 공개서버(t);
  서버.파일.set('big.bin', Buffer.alloc(10, 1)); // 아직 옛 판(크기부터 다름)
  const 로컬 = 공.로컬('빌드', { 'big.bin': 큰 });
  const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['big.bin'] }));
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['big.bin'], 실행: true, 계획: 미리.계획, 메시지: 'x', 주소: 서버.주소, 기다림: 0.01, 간격: 0.2 }));
  assert.equal(r.결과, '올림·확인 덜 됨');
  assert.ok(서버.요청.includes('HEAD big.bin'));
  assert.ok(!서버.요청.includes('GET big.bin'), '크기가 다르면 9MB를 받지 않는다');
  서버.파일.set('big.bin', 큰);
  const 됨 = await 도구.확인(공.옵션({ 커밋: r.커밋, 주소: 서버.주소, 기다림: 0.01, 간격: 0.2 }));
  assert.equal(됨.결과, '확인함');
});
