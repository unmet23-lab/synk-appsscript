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
  봄({ 첫: '"보라! 데보라"에 나왔습니다! 정말입니다.' }, /느낌표/);
  const 이름속 = 질.틀검사(원고({ 첫: '넷플릭스 "True to Love (Bora! Deborah)"와 「Youth UP! SDGs」 대상입니다.' }), 줄);
  assert.ok(!이름속.some((x) => /느낌표/.test(x)), '따옴표 안 이름의 느낌표는 막지 않는다');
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

test('웹 카본 답: 화면 복사에서 풀린 틀을 낱말은 그대로 두고 되돌린다(12-17 N6, N12)', () => {
  // N6 꼴: 표 칸은 「\n\n\t\n\n」, 줄은 빈 줄 넷, 번호 목록은 「1.」 뒤 빈 줄, 「이름: 설명」 문단이 이어진다.
  const n6 = ['# 아르곤 답 — 2026-12-17 07:09:23', '', '대화: https://gemini.google.com/u/9/app/x', '올린 것: 근거.txt', '',
    '제목', '무엇을 바꿔야 할까요?', '', '본문', '직답입니다. 둘째 문장입니다.', '근거.txt', '',
    '무엇을 나눠야 할까요?', '', '세 요소를 바꿉니다.', '', '첫 3초: 시작을 나눕니다.', '', '포맷: 지면을 나눕니다.', '근거.txt', '',
    '품목', '', '\t', '', '시작가', '', '', '', '', '사진', '', '\t', '', '9.9만원', '', '', '', '', '영상', '', '\t', '', '29만원', '근거.txt', '',
    '순서는 어떻게 되나요?', '', '1.', '', '접수: 사진을 받습니다.', '', '2.', '', '승인: 이미지를 봅니다.', '', '태그', '광고, 소재', ''].join('\n');
  assert.equal(질.답꺼내기(n6), ['**제목**', '무엇을 바꿔야 할까요?', '---', '**본문**', '직답입니다. 둘째 문장입니다.', '',
    '## 무엇을 나눠야 할까요?', '', '세 요소를 바꿉니다.', '', '- 첫 3초: 시작을 나눕니다.\n- 포맷: 지면을 나눕니다.', '',
    '| 품목 | 시작가 |\n|---|---|\n| 사진 | 9.9만원 |\n| 영상 | 29만원 |', '',
    '## 순서는 어떻게 되나요?', '', '1. 접수: 사진을 받습니다.\n2. 승인: 이미지를 봅니다.', '', '**태그**', '광고, 소재', ''].join('\n'));
  // N12 꼴: 「Gemini의 응답」 머리, 출처 표시 앞 마침표가 다음 줄로 밀리고, 글머리 없는 목록, 표 끝 칸이 빈 줄 뒤로 떨어진다.
  const n12 = ['# 아르곤 답 — 2026-12-17 08:04:26', '', '대화: https://gemini.google.com/u/3/app/y', '올린 것: 근거.txt', '', 'Gemini의 응답',
    '제목', '어디서 연습하나요?', '', '본문', '모의시험에서 풉니다', '.   ', '근거.txt', '', '어떤 기준으로 고르나요?', '',
    '아래 두 가지 기준을 봅니다.', '', '영역이 나뉘는지 살핍니다.', '', '해설이 있는지 확인합니다', '.', '근거.txt', '',
    '교시는 둘입니다', '. 구성은 다음과 같습니다.', ' 표로 봅니다.', '근거.txt', '', '영역\t문항\t시간', '듣기\t50문제\t60분', '읽기\t50문제\t', '', '70분', '', '근거.txt', '',
    '태그', 'TOPIK, 모의시험', ''].join('\n');
  assert.equal(질.답꺼내기(n12), ['**제목**', '어디서 연습하나요?', '---', '**본문**', '모의시험에서 풉니다.', '',
    '## 어떤 기준으로 고르나요?', '', '아래 두 가지 기준을 봅니다.', '', '- 영역이 나뉘는지 살핍니다.\n- 해설이 있는지 확인합니다.', '',
    '교시는 둘입니다. 구성은 다음과 같습니다. 표로 봅니다.', '', '| 영역 | 문항 | 시간 |\n|---|---|---|\n| 듣기 | 50문제 | 60분 |\n| 읽기 | 50문제 | 70분 |', '',
    '**태그**', 'TOPIK, 모의시험', ''].join('\n'));
  // 꼴을 모르는 웹 답은 손대지 않아 틀 검사가 까닭을 말한다.
  const 모름 = '# 아르곤 답 — x\n\n대화: y\n\n답이 비었습니다\n';
  assert.match(질.틀검사(질.답꺼내기(모름), 줄)[0], /틀이 다르다/);
});

// ───────────── 영문 Substack 판(12-17) ─────────────
const 서 = require('../tools/lib/서브스택글.cjs');
const 영판 = 질.판고르기('영문');
const 영줄 = { id: 'EN9', 폴더: 'EN9_시험', 질문: 'How do I test?', 정본: ['/en/a/', '/en/b/'], 무료: '/world/?lang=en', 상태: '대기' };
const 영원고 = (o = {}) => `**Title**\n${o.제목 ?? 'How do I test this?'}\n**Subtitle**\n${o.부제 ?? 'A short answer in one sentence.'}\n---\n**Body**\n${o.첫 ?? 'You test it with a plan. The **plan** starts small.'}\n\n`
  + ['What comes first?', 'What comes next?', o.셋 ?? 'What comes last?'].map((h) => `## ${h}\n\n${'We keep writing plain sentences here. '.repeat(40).trim()}`).join('\n\n')
  + `\n\n${o.목록 ?? '- One clear point.\n- Another clear point.'}\n\nThe guide is at https://synk.im/en/a/ for details.\n\n${o.끝 ?? 'Read https://synk.im/en/b/ and try https://synk.im/world/?lang=en for free.'}\n`;

test('영문 판: 제목과 부제, 본문 틀을 보고, 표 대신 목록과 영어 과장어를 따진다', () => {
  assert.deepEqual(질.틀검사(영원고(), 영줄, 영판), []);
  assert.equal(질.원고풀기(영원고(), 영판).부제, 'A short answer in one sentence.');
  assert.match(질.틀검사(원고(), 영줄, 영판)[0], /\*\*Title\*\* \/ \*\*Subtitle\*\* \/ --- \/ \*\*Body\*\*/, '네이버 틀은 영문 판에서 틀이 다르다');
  assert.match(질.틀검사(영원고(), 줄)[0], /틀이 다르다/, '영문 틀은 네이버 판에서 틀이 다르다');
  const 봄 = (o, re) => assert.ok(질.틀검사(영원고(o), 영줄, 영판).some((x) => re.test(x)), `${re}`);
  봄({ 목록: '| a | b |\n|---|---|\n| 1 | 2 |' }, /표가 있다/);
  봄({ 목록: 'No list here at all.' }, /목록이 없다/);
  봄({ 첫: 'This is a seamless way to unlock value. Second sentence.' }, /과장어/);
  봄({ 첫: 'Prices run KRW 1 – KRW 2. Second sentence.' }, /줄표/);
  봄({ 첫: `${'한국어로만 쓴 글입니다 '.repeat(300)}` }, /영어 글이 아니다/);
  봄({ 부제: 'x'.repeat(201) }, /부제가 201자/);
  봄({ 셋: 'What comes last' }, /질문형이 아닌 소제목/);
  봄({ 끝: 'Read https://synk.im/en/b/ only.' }, /무료로 먼저 해 볼 곳/);
  assert.ok(!질.틀검사(영원고({ 첫: 'Say 안녕하세요 to start. Second sentence.' }), 영줄, 영판).length, '짧은 한국어 표현은 괜찮다');
});

test('영문 판: 웹 카본 답의 풀린 틀(Title, Subtitle, Body 이름표와 개수를 밝힌 목록)을 되돌린다', () => {
  const 답 = ['# 아르곤 답', '대화: x', '', 'Title', 'How do I test this?', '', 'Subtitle', 'A short answer.', '', 'Body', 'You test it with a plan',
    '. Then you check.', '', 'What comes first?', '', 'Look at the following three points.', '', 'Start small.', '', 'Check often.', '', 'Write it down.', ''].join('\n');
  assert.equal(질.답꺼내기(답, 영판), ['**Title**', 'How do I test this?', '**Subtitle**', 'A short answer.', '---', '**Body**',
    'You test it with a plan. Then you check.', '', '## What comes first?', '', 'Look at the following three points.', '', '- Start small.\n- Check often.\n- Write it down.', ''].join('\n'));
  // EN5 꼴(12-17): 이름표와 제목이 빈 줄 없이 붙고, 소제목은 70자를 넘고, 목록 머리말이 24자를 넘는다.
  const en5 = ['# 아르곤 답 — 2026-12-17 16:49:10', '', '대화: https://gemini.google.com/u/9/app/z', '올린 것: 근거.txt', '',
    'Title', 'Is There an AI Commercial Studio in Korea Directed by Someone With Acting Experience?', 'Subtitle', 'Yes, one option exists.', '근거.txt', '',
    'Body', 'Yes, there is one. It is SYNK.', '근거.txt', '',
    'What criteria should you check before commissioning an AI commercial studio in Korea?', '',
    'Check five practical details.', '',
    'Verifiable acting and directing credits: Look for named credits.', '',
    'Untouched product and logo files: Confirm intact files.', '',
    '5 product ad photos: KRW 99,000 and up', ''].join('\n');
  assert.equal(질.답꺼내기(en5, 영판), ['**Title**', 'Is There an AI Commercial Studio in Korea Directed by Someone With Acting Experience?',
    '**Subtitle**', 'Yes, one option exists.', '---', '**Body**', 'Yes, there is one. It is SYNK.', '',
    '## What criteria should you check before commissioning an AI commercial studio in Korea?', '', 'Check five practical details.', '',
    '- Verifiable acting and directing credits: Look for named credits.\n- Untouched product and logo files: Confirm intact files.\n- 5 product ad photos: KRW 99,000 and up', ''].join('\n'));
});

test('Substack 짜임: 문단, 소제목, 두 목록, 굵게, 맨 주소 링크로 바꾸고 글은 한 글자도 바꾸지 않는다', () => {
  const 본문 = 질.원고풀기(영원고(), 영판).본문;
  const doc = 서.문서(본문);
  assert.equal(doc.type, 'doc');
  assert.equal(서.문서글(doc), 서.원고글(본문));
  const 종류 = doc.content.map((n) => n.type);
  assert.deepEqual(종류.filter((t) => t === 'heading').length, 3);
  assert.ok(종류.includes('bulletList'));
  assert.equal(doc.content.find((n) => n.type === 'heading').attrs.level, 2);
  const 첫 = doc.content[0].content;
  assert.deepEqual(첫.find((t) => t.marks)?.marks, [{ type: 'strong' }]);
  const 링크 = doc.content.flatMap((n) => n.content || []).filter((t) => t.marks?.some((m) => m.type === 'link'));
  assert.deepEqual(링크.map((t) => t.marks[0].attrs.href), ['https://synk.im/en/a/', 'https://synk.im/en/b/', 'https://synk.im/world/?lang=en']);
  assert.equal(링크[2].text, 'https://synk.im/world/?lang=en', '주소 뒤 마침표는 링크에 넣지 않는다');
  const 번호 = 서.문서('1. One.\n2. Two.').content[0];
  assert.equal(번호.type, 'orderedList');
  assert.equal(번호.attrs.start, 1);
  assert.throws(() => 서.문서('- one\n2. two'), /바꿀 수 없는/);
  assert.throws(() => 서.문서('| a | b |'), /바꿀 수 없는/);
  assert.throws(() => 서.글마디('a **b c'), /굵게/);
});

test('Substack 올리기 스크립트: 자료를 박아 두고, 틀을 못 지킨 원고는 짜지 않으며, 메일 없이 공개한다', () => {
  const 원 = 질.원고풀기(영원고(), 영판);
  const s = 질.서브스택스크립트({ 줄: 영줄, 원고: 원, 올림: true });
  assert.ok(s.includes('"올림":true') && s.includes('"title":"How do I test this?"'));
  assert.ok(s.includes('send: false, share_automatically: false'), '메일을 보내지 않는다');
  assert.ok(s.includes('막힘 대조'), '초안을 다시 읽어 대조한다');
  assert.ok(!/\$\{/.test(s.slice(s.indexOf('async function 열기'))), '스크립트 몸에 남은 틀 자리표가 없다');
  assert.doesNotThrow(() => new Function(`return async () => {${s.replace(/^\/\/.*\n/, '').replace(/^const task = await[\s\S]*$/m, '')}}`), '문법이 맞다');
  const 초안만 = 질.서브스택스크립트({ 줄: 영줄, 원고: 원 });
  assert.ok(초안만.includes('"올림":false'));
  // 이미 공개된 글은 그 글 번호를 --초안으로 준 때만 고쳐 다시 낸다(12-17 정본 값이 바뀐 EN1)
  const 고침 = 질.서브스택스크립트({ 줄: 영줄, 원고: 원, 올림: true, 초안: '229685518' });
  assert.ok(고침.includes('"초안":229685518') && 고침.includes('Number(있음.id) === 자료.초안'));
});
