'use strict';

// 자료PDF — 자료.json 검사(빠진 칸 · 프롬프트 길이 · 그림 경로)와 틀 채우기를 브라우저 없이 본다.
// 견본 자료(docs/마케팅/제작양식/자료PDF/견본_자료.json)가 통과하는지도 본다. 임시 폴더만 쓴다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 도구 = require('../tools/자료PDF.js');

const 견본폴더 = path.join(__dirname, '..', 'docs', '마케팅', '제작양식', '자료PDF');
const 견본 = () => JSON.parse(fs.readFileSync(path.join(견본폴더, '견본_자료.json'), 'utf8'));
const 오류에 = (결과, 낱말) => 결과.오류.some((m) => m.includes(낱말));

function 방만들기() {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '자료pdf-'));
  const png = (w, h) => { const b = Buffer.alloc(33); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(0x0d0a1a0a, 4); b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
  fs.writeFileSync(path.join(방, '세로.png'), png(390, 844));
  fs.writeFileSync(path.join(방, '가로.png'), png(1440, 900));
  fs.writeFileSync(path.join(방, '그림.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800"></svg>');
  return 방;
}
function 최소자료() {
  return {
    채널: 'yuhobuilds', 제목: '시험 제목',
    전후: { 입력: '같은 것', 전: { 그림: '그림.svg', 설명: '전' }, 후: { 그림: '세로.png', 설명: '후' }, 숫자: { 값: '3', 단위: '배', 설명: '빨라짐' } },
    단계: [{ 그림: '세로.png', 문장: '첫 단계예요.' }],
    프롬프트: [{ 본문: '첫 줄\n  둘째 줄 <b>그대로</b> & "따옴표"' }],
    시도: { 횟수: 3, 고른것: 2 },
  };
}

test('견본 자료는 오류 없이 통과한다', () => {
  const r = 도구.검사하기(견본(), 견본폴더);
  assert.deepEqual(r.오류, []);
});

test('빠진 칸을 오류로 낸다', () => {
  const 방 = 방만들기();
  const r = 도구.검사하기({ 채널: 'synkbrief' }, 방);
  for (const 칸 of ['제목', '전후', '단계', '프롬프트', '시도']) assert.ok(오류에(r, 칸), `${칸} 빠짐을 못 잡음: ${r.오류.join(' | ')}`);
  const 잘못채널 = 도구.검사하기({ ...최소자료(), 채널: 'synkworld' }, 방);
  assert.ok(오류에(잘못채널, '채널'));
  const 숫자없음 = 최소자료(); delete 숫자없음.전후.숫자;
  assert.ok(오류에(도구.검사하기(숫자없음, 방), '전후.숫자.값'));
  assert.deepEqual(도구.검사하기(최소자료(), 방).오류, []);
});

test('프롬프트 길이 · 줄 수 · 개수를 잰다', () => {
  const 방 = 방만들기();
  const 긴 = 최소자료(); 긴.프롬프트 = [{ 본문: '가'.repeat(701) }];
  assert.ok(오류에(도구.검사하기(긴, 방), '701자'));
  const 줄많은 = 최소자료(); 줄많은.프롬프트 = [{ 본문: Array.from({ length: 21 }, (_, i) => `줄 ${i}`).join('\n') }];
  assert.ok(오류에(도구.검사하기(줄많은, 방), '21줄'));
  const 합넘침 = 최소자료(); 합넘침.프롬프트 = [{ 본문: '가'.repeat(400) }, { 본문: '나'.repeat(400) }];
  assert.ok(오류에(도구.검사하기(합넘침, 방), '모두 800자'));
  const 넷 = 최소자료(); 넷.프롬프트 = [1, 2, 3, 4].map((n) => ({ 본문: `글 ${n}` }));
  assert.ok(오류에(도구.검사하기(넷, 방), '3개까지'));
  const 빈 = 최소자료(); 빈.프롬프트 = [{ 본문: '  ' }];
  assert.ok(오류에(도구.검사하기(빈, 방), '본문: 비었다'));
});

test('그림 경로가 없거나 그림이 아니면 오류다', () => {
  const 방 = 방만들기();
  const 없음 = 최소자료(); 없음.단계[0].그림 = '없는그림.png';
  assert.ok(오류에(도구.검사하기(없음, 방), '그림이 없다(없는그림.png)'));
  const 형식 = 최소자료(); 형식.전후.전.그림 = '메모.txt';
  assert.ok(오류에(도구.검사하기(형식, 방), '그림 형식이 아니다'));
  fs.writeFileSync(path.join(방, '깨짐.png'), 'not a png');
  const 깨짐 = 최소자료(); 깨짐.전후.후.그림 = '깨짐.png';
  assert.ok(오류에(도구.검사하기(깨짐, 방), '크기를 못 읽었다'));
});

test('누를 곳 표시는 상자 · 화살표만, 그림 안에서만', () => {
  const 방 = 방만들기();
  const 밑줄 = 최소자료(); 밑줄.단계[0].표시 = [{ 모양: '밑줄', x: 1, y: 1 }];
  assert.ok(오류에(도구.검사하기(밑줄, 방), '밑줄 · 형광펜은 쓰지 않는다'));
  const 밖 = 최소자료(); 밖.단계[0].표시 = [{ 모양: '상자', x: 80, y: 10, w: 30, h: 5 }];
  assert.ok(오류에(도구.검사하기(밖, 방), '그림 밖'));
  const 방향 = 최소자료(); 방향.단계[0].표시 = [{ 모양: '화살표', x: 10, y: 10, 방향: '대각' }];
  assert.ok(오류에(도구.검사하기(방향, 방), '화살표 방향'));
});

test('도구 칸: 명령은 세 줄까지, 주소는 http(s)', () => {
  const 방 = 방만들기();
  const d = 최소자료();
  d.도구 = { 설치: { 갈래: '명령', 명령: ['a', 'b', 'c', 'd'] }, 공식주소: 'example.com', 라이선스: 'MIT', 무거움: '메모리 8GB' };
  const r = 도구.검사하기(d, 방);
  assert.ok(오류에(r, '4줄(세 줄까지)'));
  assert.ok(오류에(r, '도구.공식주소'));
  d.도구.설치.명령 = ['a', 'b']; d.도구.공식주소 = 'https://example.com';
  assert.deepEqual(도구.검사하기(d, 방).오류, []);
  const 시도 = 최소자료(); 시도.시도 = { 횟수: 2, 고른것: 3 };
  assert.ok(오류에(도구.검사하기(시도, 방), '시도.고른것'));
});

test('그림 크기를 브라우저 없이 읽는다', () => {
  const 방 = 방만들기();
  assert.deepEqual(도구.그림크기(path.join(방, '세로.png')), { w: 390, h: 844 });
  assert.deepEqual(도구.그림크기(path.join(방, '그림.svg')), { w: 600, h: 800 });
  assert.deepEqual(도구.그림크기(path.join(견본폴더, '견본_그림', '단계1_더하기.svg')), { w: 390, h: 844 });
});

test('세로 캡처는 둘씩 나란히, 가로 그림은 위아래로 나눈다', () => {
  const 세 = { w: 390, h: 844 }, 가 = { w: 1440, h: 900 };
  const 쪽들 = 도구.쪽나누기([1, 2, 3, 4, 5, 6], [세, 세, 세, 가, 가, 가]);
  assert.deepEqual(쪽들.map((p) => [p.꼴, p.번호]), [['나란히', [0, 1]], ['옆글', [2]], ['위아래', [3, 4]], ['위아래', [5]]]);
});

test('편 이름과 기본 출력 경로', () => {
  const j = path.join('docs', '마케팅', 'synkbrief_교재퀴즈_20261128', '게시', '자료.json');
  assert.equal(도구.편이름(j), '교재퀴즈');
  assert.equal(path.basename(도구.기본출력(j, {})), '자료_교재퀴즈.pdf');
  assert.equal(path.dirname(도구.기본출력(j, {})), path.resolve(path.dirname(j)));
  assert.equal(도구.편이름(j, { 편이름: '다른이름' }), '다른이름');
});

test('틀을 채운다: 채널 · 쪽 · 진짜 글자 프롬프트 · 이스케이프', () => {
  const 방 = 방만들기();
  const d = 최소자료();
  d.단계.push({ 그림: '세로.png', 문장: '둘째 단계예요.', 표시: [{ 모양: '상자', x: 5, y: 90, w: 10, h: 5 }, { 모양: '화살표', x: 50, y: 50, 방향: '왼쪽' }] });
  const html = 도구.채우기(d, { 폴더: 방, 글꼴: '' });
  assert.match(html, /<body data-channel="yuhobuilds">/);
  assert.match(html, /<title>시험 제목<\/title>/);
  assert.equal((html.match(/<section class="pg /g) || []).length, 3, '표지 · 단계 한 쪽(나란히) · 프롬프트');
  assert.equal((html.match(/class="step"/g) || []).length, 2);
  // 프롬프트는 줄바꿈 · 앞 빈칸을 지킨 채 pre 안의 글자로, 꺾쇠 · & · 따옴표는 막아서
  assert.ok(html.includes('<pre class="prompt">첫 줄\n  둘째 줄 &lt;b&gt;그대로&lt;/b&gt; &amp; &quot;따옴표&quot;</pre>'));
  assert.ok(!/<img[^>]*prompt/.test(html), '프롬프트를 그림으로 굽지 않는다');
  assert.match(html, /class="mk-box" style="left:5%;top:90%;width:10%;height:5%"/);
  assert.match(html, /class="mk-arrow"/);
  assert.match(html, /이 결과는 <span class="n">3<\/span>번 돌려서 고른 두 번째 답이에요\./);
  assert.match(html, /synk\.im\/prompts/);
  assert.match(html, /logo-synk-paper\.webp/, 'yuhobuilds 끝 띠는 검정 면 위 흰 로고');
  assert.ok(!/<(u|mark)\b/.test(html), '밑줄 · 형광펜 태그 없음');
  assert.ok(!html.includes('<!--쪽들-->') && !html.includes('{{') && !html.includes('<!--글꼴-->'), '자리 표시가 남지 않음');
  assert.ok(!html.includes('data-틀-글꼴'), '틀의 상대 경로 글꼴은 굽기 글꼴로 바뀐다');
  assert.ok(!html.includes('tool-page'), '도구 칸이 없으면 도구 쪽도 없다');
});

test('프롬프트 속 $& · $\' 같은 글을 그대로 싣는다', () => {
  const 방 = 방만들기();
  const d = 최소자료(); d.프롬프트 = [{ 본문: "가격은 $& 그리고 $' 와 $1" }];
  const html = 도구.채우기(d, { 폴더: 방, 글꼴: '' });
  assert.ok(html.includes("<pre class=\"prompt\">가격은 $&amp; 그리고 $' 와 $1</pre>"));
});

test('도구 칸이 있으면 준비 쪽을 넣고, 견본 표시를 단다', () => {
  const 방 = 방만들기();
  const d = 최소자료();
  d.견본 = true;
  d.도구 = { 설치: { 갈래: '명령', 명령: ['pip install x', 'x --help'] }, 공식주소: 'https://example.com', 라이선스: 'MIT', 무거움: '메모리 8GB' };
  const html = 도구.채우기(d, { 폴더: 방, 글꼴: '' });
  assert.match(html, /class="pg paper tool-page"/);
  assert.ok(html.includes('<pre class="prompt">pip install x\nx --help</pre>'));
  for (const 말 of ['설치 길', '공식 주소', '라이선스', '필요한 컴퓨터']) assert.ok(html.includes(말), 말);
  assert.ok((html.match(/견본 · 실제 편 자료가 아님/g) || []).length >= 4, '모든 쪽에 견본 표시');
});

test('synkbrief 견본을 채우면 단계 넷이 두 쪽에 나란히 들어간다', () => {
  const html = 도구.채우기(견본(), { 폴더: 견본폴더, 글꼴: '' });
  assert.match(html, /data-channel="synkbrief"/);
  assert.equal((html.match(/class="pg paper steps-page"/g) || []).length, 2);
  assert.match(html, /logo-synk\.webp/);
  assert.match(html, /교재 사진 한 장으로 퀴즈 다섯 문제/);
});
