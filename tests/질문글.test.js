'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 질 = require('../tools/질문글.cjs');

const 지시글 = (끝 = '\n') => ['# 지시', '```text', `작성 ${'가'.repeat(250)}`, '```', '# 검수', '```text', `검수 ${'나'.repeat(250)}`, '```', ''].join(끝);
const 줄 = { id: 'N9', 폴더: 'N9_시험', 질문: '시험 질문인가', 정본: ['/guides/a/', '/b/'], 무료: '/c/', 상태: '대기' };
const 원고 = (o = {}) => `**제목**\n${o.제목 ?? '어떻게 하면 될까요?'}\n---\n**본문**\n${o.첫 ?? '직답 문장입니다. 둘째 문장입니다.'}\n\n`
  + ['하나는 무엇인가요?', '둘은 무엇인가요?', o.셋 ?? '셋은 무엇인가요?'].map((h) => `## ${h}\n\n${'글을 이어 씁니다. '.repeat(45).trim()}`).join('\n\n')
  + `\n\n| 칸 | 값 |\n|---|---|\n| 가 | 1 |\n| 나 | 2 |\n| 다 | 3 |\n\n기준은 https://synk.im/guides/a/ 에 있습니다.\n\n${o.끝 ?? '자세한 내용은 https://synk.im/b/ 에서 보고, 먼저 https://synk.im/c/ 를 무료로 써 보세요.'}\n\n**태그**\n가, 나, 다, 라, 마\n`;

test('작성 지시는 줄끝이 CRLF여도 읽고, 비었으면 모델에 보내기 전에 멈춘다(12-16 첫 시험의 실패)', () => {
  for (const 끝 of ['\n', '\r\n']) {
    const j = 질.지시읽기(지시글(끝));
    assert.match(j.카본, /^작성 /);
    assert.match(j.네온, /^검수 /);
  }
  assert.throws(() => 질.지시읽기('# 지시가 없다'), /찾지 못했다/);
  assert.throws(() => 질.지시짜기({ 역할: '카본', 줄, 지시: {}, 근거: 'x' }), /역할은/);
});

test('지시문: 한 글로도, 웹용 두 글로도 같은 자료를 싣는다', () => {
  const 지시 = 질.지시읽기(지시글());
  const 하나 = 질.지시짜기({ 역할: '카본', 줄, 지시, 근거: '근거 본문', 앞글: ['앞 글 첫 문단'] });
  for (const x of ['작성 ', '시험 질문인가', 'https://synk.im/guides/a/', 'https://synk.im/c/', '근거 본문', '앞 글 첫 문단']) assert.ok(하나.includes(x), x);
  const 둘 = 질.지시짜기({ 역할: '네온', 줄, 지시, 근거: '근거 본문', 원고: '지금 글', 나눔: true });
  assert.ok(둘.지시문.startsWith('검수 ') && !둘.지시문.includes('근거 본문'));
  for (const x of ['근거 본문', '작성 ', '지금 글']) assert.ok(둘.근거.includes(x), x);
  const 고침 = 질.지시짜기({ 역할: '고침', 줄, 지시, 근거: 'ㄱ', 원고: '지금 글', 지적: '표를 줄인다' });
  assert.ok(고침.includes('표를 줄인다') && 고침.includes('지금 글'));
});

test('원고 틀 검사: 맞는 글은 통과하고, 벗어난 것은 까닭을 말한다', () => {
  assert.deepEqual(질.틀검사(원고(), 줄), []);
  assert.deepEqual(질.틀검사(원고().replace(/\n/g, '\r\n'), 줄), []);
  assert.match(질.틀검사('본문만 있는 글', 줄)[0], /틀이 다르다/);
  assert.match(질.틀검사(원고({ 제목: '   ' }), 줄)[0], /틀이 다르다/, '제목이 비었다');
  assert.deepEqual(질.틀검사(원고().replaceAll('/guides/a/', '/guides/a.html'), { ...줄, 정본: ['/guides/a.html', '/b/'] }), [], '.html 정본 주소도 센다');
  const 봄 = (o, re) => assert.ok(질.틀검사(원고(o), 줄).some((x) => re.test(x)), `${re}`);
  봄({ 첫: '가·나 — 다입니다.' }, /가운뎃점이나 줄표/);
  봄({ 첫: '좋습니다!' }, /느낌표/);
  봄({ 셋: '셋을 확인하는 기준' }, /질문형이 아닌/);
  봄({ 끝: '여기서 끝입니다.' }, /정본 주소.*두 번/);
  봄({ 끝: '여기서 끝입니다.' }, /무료로 먼저/);
  봄({ 끝: 'https://synk.im/b/ 와 https://synk.im/c/ 그리고 https://example.com/x 를 보세요.' }, /차례에 없는 주소.*example\.com/);
  봄({ 첫: '[가이드](https://synk.im/b/)를 봅니다.' }, /마크다운 링크/);
  const 붙음 = 질.틀검사(원고({ 끝: 'https://synk.im/b/에서 보고 https://synk.im/c/ 를 써 보세요.' }), 줄);
  assert.deepEqual(붙음, ['주소 바로 뒤에 글이 붙어 있다(한 칸 띄운다)']);
  for (const 낯선 of ['https://예시.한국/', 'https://synk.im/b/東京']) {
    봄({ 끝: `https://synk.im/b/ 와 https://synk.im/c/ 그리고 ${낯선} 를 보세요.` }, /차례에 없는 주소/);
  }
});

test('근거: 공개되지 않았거나 noindex인 쪽은 쓰지 않고, 본문 글만 남긴다', async () => {
  const 답 = (status, h) => async () => ({ status, text: async () => h });
  await assert.rejects(질.근거받기(줄, 답(404, '')), /404/);
  await assert.rejects(질.근거받기(줄, 답(200, '<meta name="robots" content="noindex"><body>x')), /noindex/);
  await assert.rejects(질.근거받기(줄, 답(200, '<meta content="noindex" name="robots"><body>x')), /noindex/);
  await assert.rejects(질.근거받기(줄, async () => ({ status: 200, headers: new Headers({ 'x-robots-tag': 'noindex' }), text: async () => '<body>x' })), /noindex/);
  for (const c of ['"none"', "'index, none'", 'noindex,nofollow']) await assert.rejects(질.근거받기(줄, 답(200, `<meta name="robots" content=${c}><body>x`)), /noindex/, c);
  await assert.rejects(질.근거받기(줄, async () => ({ status: 200, headers: new Headers({ 'x-robots-tag': 'none' }), text: async () => '<body>x' })), /noindex/);
  await 질.근거받기(줄, 답(200, '<meta name="robots" content="index, max-image-preview:none"><body>x'));
  const t = await 질.근거받기(줄, 답(200, '<head><title>t</title></head><body><nav>메뉴</nav><p>값은 29만원 &amp; 부가세</p><script>x()</script></body>'));
  assert.ok(t.includes('[https://synk.im/guides/a/]\n값은 29만원 & 부가세'));
  assert.ok(!/메뉴|x\(\)/.test(t));
});

test('받기: 나간 글과 있던 원고를 오류 답이나 틀을 벗어난 글로 덮지 않는다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-geo-qa-'));
  const f = path.join(방, 'N9_시험', '게시', 'blog', '원고.md');
  const 나쁜 = 원고({ 첫: '좋습니다!' });
  try {
    assert.equal(질.원고두기('{"error":"quota"}', 줄, f).둠, false);
    assert.equal(fs.existsSync(f), false, '풀리지 않는 답은 첫 원고로도 두지 않는다');
    assert.equal(질.원고두기(나쁜, 줄, f).둠, true, '첫 원고는 고침 지시가 읽게 둔다');
    assert.deepEqual(질.원고두기(원고(), 줄, f), { 둠: true, 문제: [] });
    assert.equal(질.원고두기(나쁜, 줄, f).둠, false);
    assert.equal(fs.readFileSync(f, 'utf8'), 원고());
    for (const 상태 of ['공개', '예약됨']) assert.throws(() => 질.원고두기(원고(), { ...줄, 상태 }, f), /이미/);
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});

test('지시 --나눔 뒤에 폴더가 없으면 지금 폴더에 쓰지 않고 멈춘다', () => {
  const r = require('node:child_process').spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '질문글.cjs'), '지시', '카본', 'N4', '--나눔'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /둘 폴더를 준다/);
});

test('모델 답: JSON의 text 칸이나 글 그대로에서 원고만 꺼낸다', () => {
  assert.equal(질.답꺼내기(JSON.stringify({ text: 원고() })), `${원고().trim()}\n`);
  assert.equal(질.답꺼내기(`\`\`\`markdown\n${원고()}\`\`\``), `${원고().trim()}\n`);
});
