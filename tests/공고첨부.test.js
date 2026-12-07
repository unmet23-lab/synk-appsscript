'use strict';
// 공모 공고 첨부 · 본문 그림 읽기 시험(2026-11-20, 유호님 「다섯 개 다 해」 가운데 둘째).
const test = require('node:test');
const assert = require('node:assert');
const 첨부 = require('../tools/lib/공고첨부.cjs');

const 게시판 = `
<img src="/theme/wering/img/hdft/hd_logo_160.png">
<div id="bo_v_con"><img src="https://www.example.or.kr/data/editor/2609/poster_6827.png"></div>
<a href="https://www.example.or.kr/bbs/download.php?bo_table=w6_1&amp;wr_id=669&amp;no=1&amp;nonce=x">붙임2. 지원서식 일체.hwp</a>
<a href="https://www.example.or.kr/bbs/download.php?bo_table=w6_1&amp;wr_id=669&amp;no=0&amp;nonce=x">붙임1. 모집 공고.pdf</a>
<a href="/files/영상.zip">영상 자료.zip</a>
<a href="javascript:void(0)">인쇄</a>`;

test('첨부 링크와 본문 그림을 찾고, 공고를 서식보다 앞에, 틀 그림과 zip은 뺀다', () => {
  const xs = 첨부.첨부찾기(게시판, 'https://www.example.or.kr/bbs/board.php?bo_table=w6_1&wr_id=669');
  assert.deepStrictEqual(xs.map(x => [x.종류, x.이름]), [
    ['첨부', '붙임1. 모집 공고.pdf'], ['첨부', '붙임2. 지원서식 일체.hwp'], ['그림', 'poster_6827.png'],
  ]);
  assert.match(xs[0].url, /wr_id=669&no=0&nonce=x$/, '&amp;를 푼다');
});

test('파일 머리로 형식을 가린다', () => {
  assert.strictEqual(첨부.형식가리기(Buffer.from('%PDF-1.7')), 'pdf');
  assert.strictEqual(첨부.형식가리기(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0])), 'hwp');
  assert.strictEqual(첨부.형식가리기(Buffer.from([0x89, 0x50, 0x4e, 0x47])), '그림');
  assert.strictEqual(첨부.형식가리기(Buffer.from([0xff, 0xd8, 0xff])), '그림');
  assert.strictEqual(첨부.형식가리기(Buffer.from('<html>오류</html>')), '');
});

test('쪽의 쿠키와 주소를 붙여 받고, 고르는 글이 나오면 멈춘다', async () => {
  const 받은 = [];
  const fetchPage = async (url, 선택) => {
    받은.push({ url, 쿠키: 선택.쿠키, 참조: 선택.참조, 받을형식: 선택.받을형식 });
    return { 됨: true, 바이너리: true, 몸: Buffer.from('%PDF-1.7 ...'), 파일이름: '붙임1. 모집 공고.pdf' };
  };
  const 뽑기 = async () => '응모자격: 만 14세 이상 시민';
  const 쪽 = { 글: 게시판, 쿠키: { 'www.example.or.kr': 'PHPSESSID=abc' } };
  const r = await 첨부.첨부글읽기(쪽, 'https://www.example.or.kr/bbs/board.php?wr_id=669', { fetchPage, 뽑기, 고르기: t => t.includes('응모자격') });
  assert.strictEqual(받은.length, 1, '첫 첨부에서 찾으면 더 받지 않는다');
  assert.deepStrictEqual(받은[0].쿠키, { 'www.example.or.kr': 'PHPSESSID=abc' });
  assert.strictEqual(받은[0].참조, 'https://www.example.or.kr/bbs/board.php?wr_id=669');
  assert.deepStrictEqual(받은[0].받을형식, ['*/*']);
  assert.strictEqual(r.출처.이름, '붙임1. 모집 공고.pdf');
  assert.match(r.글, /만 14세/);
});

test('받지 못하거나 글을 뽑을 수 없는 첨부는 까닭을 남기고 다음으로 간다', async () => {
  let n = 0;
  const fetchPage = async () => (++n === 1 ? { 됨: false, 까닭: '쪽이 없거나 오류다(404)' } : { 됨: true, 바이너리: true, 몸: Buffer.from('<html>잘못된 접근</html>') });
  const r = await 첨부.첨부글읽기({ 글: 게시판 }, 'https://www.example.or.kr/bbs/board.php', { fetchPage, 뽑기: async () => '', platform: 'win32' });
  assert.strictEqual(r.글, '');
  assert.deepStrictEqual(r.본.map(x => x.까닭), ['쪽이 없거나 오류다(404)', '글을 뽑을 수 없는 형식', '글을 뽑을 수 없는 형식']);
});

test('윈도우가 아니면(리눅스 서버) 본문 그림은 받지 않고 PDF · HWP 첨부만 짧은 시한으로 시도하며, 뽑기 도구가 없어도(ENOENT · ModuleNotFoundError) 까닭만 남긴다', async () => {
  const 받은 = [];
  const fetchPage = async (url, 선택) => {
    받은.push({ url, 전체시한: 선택.전체시한, 시한: 선택.시한 });
    return url.includes('no=0')
      ? { 됨: true, 바이너리: true, 몸: Buffer.from('%PDF-1.7 ...'), 파일이름: '붙임1. 모집 공고.pdf' }
      : { 됨: true, 바이너리: true, 몸: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0]), 파일이름: '붙임2. 지원서식 일체.hwp' };
  };
  const 뽑은 = [];
  const 뽑기 = async (몸, 형식) => {
    뽑은.push(형식);
    if (형식 === 'pdf') throw Object.assign(Error('spawn python3 ENOENT'), { code: 'ENOENT' });
    throw Error("첨부 글 뽑기 실패: ModuleNotFoundError: No module named 'olefile'");
  };
  const r = await 첨부.첨부글읽기({ 글: 게시판 }, 'https://www.example.or.kr/bbs/board.php', { fetchPage, 뽑기, platform: 'linux' });
  assert.strictEqual(받은.length, 2, '그림(poster_6827.png)은 받지 않는다');
  assert.ok(받은.every(x => !/poster/.test(x.url)));
  assert.ok(받은.every(x => x.전체시한 === 18000 && x.시한 === 10000), '첨부 시한은 18초 · 10초');
  assert.deepStrictEqual(뽑은, ['pdf', 'hwp']);
  assert.strictEqual(r.글, '');
  assert.strictEqual(r.출처, null);
  assert.strictEqual(r.본.length, 2);
  assert.match(r.본[0].까닭, /글 뽑기 도구를 찾지 못했다.*ENOENT/);
  assert.match(r.본[1].까닭, /ModuleNotFoundError/);

  // 윈도우는 그림까지 받고, 최대그림을 주면 리눅스에서도 그것을 따른다
  받은.length = 0;
  await 첨부.첨부글읽기({ 글: 게시판 }, 'https://www.example.or.kr/bbs/board.php', { fetchPage, 뽑기: async () => '', platform: 'win32' });
  assert.strictEqual(받은.length, 3);
  받은.length = 0;
  await 첨부.첨부글읽기({ 글: 게시판 }, 'https://www.example.or.kr/bbs/board.php', { fetchPage, 뽑기: async () => '', platform: 'linux', 최대그림: 1 });
  assert.strictEqual(받은.length, 3);
});

test('리눅스에서는 링크(<a>)로 걸린 그림 파일도 받지 않고, 확장자 없는 링크가 그림을 돌려줘도 글자 인식을 하지 않는다(12-08 GA7)', async () => {
  const 쪽 = `<a href="/files/poster.png">공모 포스터</a>
<a href="/download?id=1">붙임 자료</a>
<a href="/files/공고.pdf">붙임1. 모집 공고.pdf</a>`;
  const 받은 = [], 뽑은 = [];
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const fetchPage = async (url) => {
    받은.push(url);
    if (url.includes('download?id=1')) return { 됨: true, 바이너리: true, 몸: PNG, 파일이름: '' };
    if (url.endsWith('.pdf')) return { 됨: true, 바이너리: true, 몸: Buffer.from('%PDF-1.7 ...'), 파일이름: '공고.pdf' };
    return { 됨: true, 바이너리: true, 몸: PNG, 파일이름: 'poster.png' };
  };
  const 뽑기 = async (몸, 형식) => { 뽑은.push(형식); return ''; };
  const r = await 첨부.첨부글읽기({ 글: 쪽 }, 'https://www.example.or.kr/bbs/view', { fetchPage, 뽑기, platform: 'linux' });
  assert.ok(!받은.some(u => /poster\.png/.test(u)), 'poster.png 링크는 받지 않는다');
  assert.ok(받은.some(u => u.includes('download?id=1')), '확장자 없는 링크는 받아 본다');
  assert.deepStrictEqual(뽑은, ['pdf'], '그림은 뽑기를 부르지 않는다');
  const 그림본 = r.본.filter(x => x.까닭 === '리눅스에서는 그림 글자 인식을 건너뜀');
  assert.strictEqual(그림본.length, 2, JSON.stringify(r.본));

  // 윈도우나 최대그림을 준 리눅스는 링크 그림도 읽는다
  for (const 선택 of [{ platform: 'win32' }, { platform: 'linux', 최대그림: 1 }]) {
    받은.length = 0; 뽑은.length = 0;
    await 첨부.첨부글읽기({ 글: 쪽 }, 'https://www.example.or.kr/bbs/view', { fetchPage, 뽑기, ...선택 });
    assert.ok(받은.some(u => /poster\.png/.test(u)), JSON.stringify(선택));
    assert.ok(뽑은.includes('그림'), JSON.stringify(선택));
  }
});

test('윈도우에서 최대그림: 0을 주면 그림을 건너뛴 까닭에 「리눅스」를 적지 않는다(12-08 GA3)', async () => {
  const 쪽 = `<a href="/files/poster.png">공모 포스터</a>
<a href="/files/공고.pdf">붙임1. 모집 공고.pdf</a>`;
  const 받은 = [];
  const fetchPage = async (url) => { 받은.push(url); return { 됨: true, 바이너리: true, 몸: Buffer.from('%PDF-1.7 ...'), 파일이름: '공고.pdf' }; };
  const r = await 첨부.첨부글읽기({ 글: 쪽 }, 'https://www.example.or.kr/bbs/view', { fetchPage, 뽑기: async () => '', platform: 'win32', 최대그림: 0 });
  assert.ok(!받은.some(u => /poster\.png/.test(u)), 'poster.png 링크는 받지 않는다');
  const 그림본 = r.본.filter(x => x.이름 && /포스터|poster/.test(x.이름) || /그림 글자 인식/.test(x.까닭 || ''));
  assert.strictEqual(그림본.length, 1, JSON.stringify(r.본));
  assert.strictEqual(그림본[0].까닭, '그림 글자 인식을 건너뜀');
  assert.ok(r.본.every(x => !String(x.까닭 || '').includes('리눅스')), JSON.stringify(r.본));
});
