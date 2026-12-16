'use strict';

// 주간 AI 레이더 틀 · 모으기 · 초안(--답) · 굽기(--건너뜀굽기). AI를 부르지 않고 임시 폴더만 쓴다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 틀 = require('../tools/lib/주간AI레이더틀.js');
const 레이더 = require('../tools/주간AI레이더.js');

const 뿌리 = path.resolve(__dirname, '..');
const 일호폴더 = path.join(뿌리, 'docs', '마케팅', 'synkbrief_주간AI레이더_20261208');
const 일호 = () => JSON.parse(fs.readFileSync(path.join(일호폴더, '데이터.json'), 'utf8'));
const 임시 = (이름) => fs.mkdtempSync(path.join(os.tmpdir(), `radar-${이름}-`));
const 죽은PID = 2 ** 31 - 2; // 어느 운영체제에서도 쓰이지 않는 PID(process.kill → ESRCH)
const 지우기 = (d) => fs.rmSync(d, { recursive: true, force: true });
const 조용히 = async (fn) => {
  const 원래 = console.log;
  const 찍은 = [];
  console.log = (...a) => { 찍은.push(a.join(' ')); };
  try { return { 값: await fn(), 찍은 }; } finally { console.log = 원래; }
};

test('1호 데이터.json은 검증을 오류 없이 통과하고 8장 · 24종 · 해시태그 5개 이하로 그려진다', () => {
  const d = 일호();
  const v = 틀.검증(d);
  assert.deepEqual(v.오류, []);
  assert.equal(v.ok, true);
  const html = 틀.html렌더(d);
  assert.equal((html.match(/<section class="k-slide/g) || []).length, 8);
  assert.equal((html.match(/class="r-tag( on)?"/g) || []).length, 24);
  assert.equal((html.match(/class="r-tag on"/g) || []).length, 8);
  assert.equal((html.match(/<article class="r-m">/g) || []).length, 8);
  for (const k of ['--corner-inset:52px', '.k-field .k-logo-tag{box-shadow:none', 'grid-template-columns:352px 176px 1fr', '../../디자인/SNS키트/kit.css', '../../디자인/SNS키트/assets/logo-shift.webp']) assert.ok(html.includes(k), k);
  assert.match(html, /<span class="k-count">2026\.12 W1<\/span>/);
  assert.match(html, /<b>PNG <span class="r-arw">→<\/span> SVG<\/b>/);
  assert.match(html, /<b>전경 ↔ 배경<\/b>/);
  const md = 틀.문서렌더(d);
  const 태그줄 = md.split('\n').find((l) => l.startsWith('#AI'));
  assert.ok(태그줄 && 태그줄.split(' ').length <= 5);
  assert.match(md, /## 1\. 인스타그램 캡션 \(`@synkbrief`\)/);
  assert.match(md, /이번 주 꼭 볼 핵심 8종\n1\. Gemini 4 Live \(Google\) : /);
  assert.match(md, /## 2\. 스레드 요약 타래/);
  assert.match(md, /### 제목\n\[주간 AI 레이더 1호\] 지난주 새 AI 모델 24개 총정리/);
  assert.match(md, /\n24\. \*\*Holosoma Tracker /);
  assert.match(md, /공식 링크: https:\/\/huggingface\.co\/baidu\/Unlimited-SVG/);
  assert.match(md, /### 이번 주와 다음 주 체크포인트 \(2026년 12월 8일 기준\)/);
});

test('1호 확정 post.html과 같은 마크업을 낸다(주석 · 06장 제목 줄바꿈만 다를 수 있다)', () => {
  const 정본 = path.join(일호폴더, 'post.html');
  const 원본 = fs.existsSync(path.join(일호폴더, 'post.손본본.html')) ? path.join(일호폴더, 'post.손본본.html') : 정본;
  const 깨끗 = (s) => s.replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, '').replace(/<meta name="generator"[^>]*>\n/, '').split('\n').map((l) => l.trim()).filter(Boolean);
  const a = 깨끗(fs.readFileSync(원본, 'utf8'));
  const b = 깨끗(틀.html렌더(일호()));
  const 다름 = a.filter((l, i) => l !== b[i] && !/소리까지 한 번에 만드는/.test(l));
  assert.equal(a.length, b.length);
  assert.deepEqual(다름, []);
});

const 바꿈 = (fn) => { const d = 일호(); fn(d); return 틀.검증(d); };
const 핵심찾기 = (d, 이름) => d.mapSlide.categories.flatMap((c) => c.models).find((m) => m.name === 이름);

test('정합성: 전체 수 · 핵심 8개 · 상세 장과 지도의 핵심이 어긋나면 막는다', () => {
  let v = 바꿈((d) => { d.cover.totalCount = 25; });
  assert.equal(v.ok, false);
  assert.ok(v.오류.some((e) => /cover\.totalCount/.test(e)));
  v = 바꿈((d) => { 핵심찾기(d, 'Step 5').featured = true; });
  assert.equal(v.ok, false);
  assert.ok(v.오류.some((e) => /featured 모델 9개/.test(e)));
  v = 바꿈((d) => { d.detailSlides[0].models[1].name = 'Qwen4-35B-A3B'; });
  assert.equal(v.ok, false);
  assert.ok(v.오류.some((e) => /detailSlides에 없는 featured 모델: MiniMax M4/.test(e)));
  assert.ok(v.오류.some((e) => /featured가 아닌 detailSlides 모델: Qwen4-35B-A3B/.test(e)));
  v = 바꿈((d) => { d.detailSlides[1].models[0].name = 'Gemini 4 Live'; });
  assert.ok(v.오류.some((e) => /중복: Gemini 4 Live/.test(e)));
  v = 바꿈((d) => { d.detailSlides.pop(); });
  assert.ok(v.오류.some((e) => /정확히 4장/.test(e)));
  v = 바꿈((d) => { d.weeklyCheck.nextWeek.pop(); d.caption.hashtags.push('#하나', '#둘'); });
  assert.ok(v.오류.some((e) => /nextWeek: 정확히 2개/.test(e)));
  assert.ok(v.오류.some((e) => /hashtags: 1~5개/.test(e)));
  v = 바꿈((d) => { d.detailSlides[0].models[0].strip = { kind: 'diagram', diagramType: 'sparkle', headline: 'x', caption: 'y' }; });
  assert.ok(v.오류.some((e) => /diagramType/.test(e)));
  v = 바꿈((d) => { d.detailSlides[0].models[0].strip = { kind: 'metrics', left: { value: '1' } }; });
  assert.ok(v.오류.some((e) => /strip\.left\.label/.test(e)));
  assert.ok(v.오류.some((e) => /strip\.right/.test(e)));
  assert.throws(() => 틀.html렌더({ ...일호(), schema: 'x' }), /틀에 맞지 않는다/);
});

test('금칙어: 가운뎃점 · 줄표 · 이모지 · 과잉 해요체 · 억지 순우리말은 막고, 화살표 · 하이픈 · 물결 · URL은 지난다', () => {
  for (const [글, 이름] of [
    ['대화 · 업무', '가운뎃점'], ['빠르다 — 정말', '줄표'], ['출시 🚀', '이모지'],
    ['바로 써 볼 수 있어요. 정리해요.', '해요체'], ['매주 골라 드려요', '해요체'], ['둘을 견줘 봐요', '억지'],
  ]) {
    const v = 바꿈((d) => { d.detailSlides[0].models[0].summary = 글; });
    assert.equal(v.ok, false, 글);
    assert.ok(v.오류.some((e) => e.startsWith('detailSlides[0].models[0].summary') && e.includes(이름)), `${글} → ${v.오류.join(' | ')}`);
  }
  // 캡션 · 스레드 · 블로그 도입도 본다
  assert.equal(바꿈((d) => { d.threads[1] = '세 가지 · 정리'; }).ok, false);
  assert.equal(바꿈((d) => { d.blogIntro += ' 챙겨 드립니다.'; }).ok, false);
  for (const 글 of ['PNG → SVG', '전경 ↔ 배경', '← 앞 장', 'Qwen4-35B-A3B', '5~15초', 'BEN3™ ©2026', '정리해 드립니다.', '체험할 수 있습니다.']) {
    const v = 바꿈((d) => { d.detailSlides[0].models[0].strip = { kind: 'diagram', diagramType: 'speed-compare', headline: 글, caption: '물결 ~ 하이픈 -' }; });
    assert.deepEqual(v.오류, [], 글);
  }
  // url 칸은 보지 않는다
  assert.equal(바꿈((d) => { d.mapSlide.categories[0].models[0].url = 'https://example.com/a·b—c'; }).ok, true);
  assert.deepEqual(틀.금칙찾기('↔→←↑↓'), []);
  assert.deepEqual(틀.금칙찾기('😀'), ['이모지']);
});

test('HTML: 모든 글은 이스케이프하고 strip.headline의 →만 r-arw 자리로 바꾼다', () => {
  const d = 일호();
  d.detailSlides[0].models[0].summary = '<script>alert(1)</script> & "따옴표"';
  d.detailSlides[0].models[0].name = d.detailSlides[0].models[0].name; // 이름은 지도와 맞춰 둔다
  d.mapSlide.title = 'A&B <b>굵게</b>';
  d.detailSlides[0].models[1].strip = { kind: 'diagram', diagramType: 'speed-compare', headline: '<i>10분</i> → 1분', caption: '처리 시간 & 비용' };
  d.detailSlides[0].models[0].strip.left.value = '1 → 2'; // 수치 칸의 →는 그대로 글자로 둔다
  const html = 틀.html렌더(d);
  assert.ok(!html.includes('<script>alert'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;따옴표&quot;'));
  assert.ok(html.includes('A&amp;B &lt;b&gt;굵게&lt;/b&gt;'));
  assert.ok(html.includes('<b>&lt;i&gt;10분&lt;/i&gt; <span class="r-arw">→</span> 1분</b><span>처리 시간 &amp; 비용</span>'));
  assert.ok(html.includes('<b>1 → 2</b>'));
  assert.equal(틀.이스케이프(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
});

test('미니 도식 넷이 모두 글자 없는 SVG로 그려진다', () => {
  const d = 일호();
  const 자리 = [[1, 1], [2, 1], [0, 0], [3, 1]]; // 1호의 두 도식 자리를 덮어쓰고 둘을 더한다
  틀.도식종류.forEach((t, i) => {
    const [s, m] = 자리[i];
    d.detailSlides[s].models[m].strip = { kind: 'diagram', diagramType: t, headline: `도식 ${i}`, caption: t };
  });
  const html = 틀.html렌더(d);
  const svgs = [...html.matchAll(/<div class="r-strip dia">\s*<div>\s*(<svg[\s\S]*?<\/svg>)/g)].map((m) => m[1]);
  assert.equal(svgs.length, 4);
  for (const s of svgs) {
    assert.match(s, /aria-hidden="true"/);
    assert.ok(!/<text/.test(s), '글자 없음');
    assert.match(s, /#24448c/);
    const 색 = new Set(s.match(/#[0-9a-f]{3,6}\b/gi).map((x) => x.toLowerCase()));
    for (const c of 색) assert.ok(['#24448c', '#94a3b8', '#ebf1fc', '#fff'].includes(c), c);
  }
  assert.match(svgs[2], /stroke-width="2\.4"/);
  assert.match(svgs[3], /stroke-width="2\.4"/);
});

test('표지 숫자 자릿수가 바뀌어도 칸 폭은 그대로 두고 글자만 줄인다', () => {
  const html = 틀.html렌더(일호());
  assert.match(html, /<span class="n n24">24<\/span>/);
  assert.match(html, /<span class="n n8">8<\/span>/);
  assert.ok(html.includes('grid-template-columns:352px 176px 1fr'));
});

test('날짜: 발행 월요일과 주차', () => {
  const 서 = (s) => Date.parse(`${s}+09:00`);
  assert.equal(틀.발행월요일(서('2026-12-13T21:00:00')), '2026-12-14', '일요일 밤 → 다음 날 월요일');
  assert.equal(틀.발행월요일(서('2026-12-13T23:59:00')), '2026-12-14');
  assert.equal(틀.발행월요일(서('2026-12-14T00:10:00')), '2026-12-14', '월요일 → 당일');
  assert.equal(틀.발행월요일(서('2026-12-12T10:00:00')), '2026-12-14', '토요일 → 이틀 뒤');
  assert.equal(틀.발행월요일(서('2026-12-08T09:00:00')), '2026-12-14', '화요일 → 다가오는 월요일');
  assert.equal(틀.발행월요일(서('2026-11-29T21:00:00')), '2026-11-30');
  assert.equal(틀.발행월요일(서('2026-12-27T21:00:00')), '2026-12-28');
  assert.equal(틀.발행월요일(Date.parse('2026-12-13T15:30:00Z')), '2026-12-14', 'UTC로는 일요일 오후여도 한국 시각 월요일 00:30이면 당일');
  assert.deepEqual(틀.주차정보('2026-12-08'), { weekCode: '2026.12 W1', weekLabel: '2026년 12월 1주차', thisWeekRange: '12월 8일 ~ 14일', 월요일: '2026-12-07', 지난주: { 시작: '2026-11-30', 끝: '2026-12-06' } });
  const w2 = 틀.주차정보('2026-12-14');
  assert.equal(w2.weekCode, '2026.12 W2');
  assert.equal(w2.weekLabel, '2026년 12월 2주차');
  assert.equal(w2.thisWeekRange, '12월 14일 ~ 20일');
  assert.deepEqual(w2.지난주, { 시작: '2026-12-07', 끝: '2026-12-13' });
  const 끝 = 틀.주차정보('2026-12-28');
  assert.equal(끝.weekCode, '2026.12 W4');
  assert.equal(끝.thisWeekRange, '12월 28일 ~ 1월 3일', '달 경계');
  assert.equal(틀.주차정보('2027-01-04').weekCode, '2027.01 W1');
  assert.equal(틀.주차정보('2026-11-30').weekLabel, '2026년 11월 5주차');
  assert.throws(() => 틀.주차정보('2026-13-40'));
});

function 원천심기() {
  const 공 = 임시('shared');
  const 보관 = 임시('oss');
  const 쓰 = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v)); };
  쓰(path.join(공, '.tmp', '라디오소재', '2026-12-10', '서버_content-radio-gpt-0730.json'), { answer: { cards: [
    { title: '시험 모델 A 공개', officialUrl: 'https://example.org/a/', url: 'https://news.example/a', summary: 'A가 나왔다.',
      facts: [{ name: '갈래', value: '롱폼' }, { name: '라이선스', value: 'MIT' }, { name: '올린 날', value: '2026-12-09' }, { name: '기타', value: 'x' }] },
    { title: '시험 모델 B', url: 'https://example.org/b', summary: 'B 요약', facts: [] },
  ] } });
  쓰(path.join(공, '.tmp', '라디오소재', '2026-12-10', '서버_깨짐.json'), '{ 깨진');
  쓰(path.join(공, '.tmp', '라디오소재', '2026-11-01', '서버_옛날.json'), { answer: { cards: [{ title: '범위 밖', url: 'https://old.example' }] } });
  // 같은 A를 다른 날 · 다른 주소 꼴로
  쓰(path.join(공, '.tmp', '라디오소재', '2026-12-12', '서버_content-radio-muse-1600.json'), { answer: { cards: [
    { title: '시험 모델 A 공개', officialUrl: 'http://www.example.org/a', summary: '중복', facts: [{ name: '반응', value: '조회 1천' }] },
  ] } });
  쓰(path.join(보관, '2026-12-11', '후보.json'), { 후보: [
    { id: 'hf:model:org/모델C', 이름: 'org/모델C', 주소: 'https://huggingface.co/org/모델C', 라이선스: 'apache-2.0', 올린날: '2026-12-10', 좋아요: 300 },
    { id: 'gh:org/repoD', 이름: 'org/repoD', 주소: 'https://github.com/org/repoD', 별: 900, 오름주: 400 },
  ] });
  쓰(path.join(보관, '2026-12-11', '합침.json'), { hot: [{ id: 'hf:model:org/모델C', 말: { what: 'C는 그림 모델', why: '빠르다' } }], fit: [{ id: 'gh:org/repoD', 의견: [{ where: '영상 편집', gain: '시간 절약' }] }], extra: [] });
  쓰(path.join(공, '.tmp', '수요스캔', '2026-12-13', '도구인기.md'), [
    '# 도구 인기', '', '## 통과 위 10개(통과 2)', '',
    '| # | 곳 | 이름 | 주소 | 별 · 좋아요 | 최근 상승 | 라이선스 | 설치 길 | 전후 꼴 | 무거움 |',
    '|---|---|---|---|---|---|---|---|---|---|',
    '| 1 | 허깅페이스 모델 | org/모델C | https://huggingface.co/org/모델C | 좋아요 300 | 상승 50 | apache-2.0 | 웹 데모 | 글 → 그림 | — |',
    '| 2 | 깃허브 | org/repoE | https://github.com/org/repoE | 별 1천 | 하루 ★10 | MIT | 명령 | 사진 → 영상 | — |',
    '', '## 떨어진 것 1', '', '| 곳 | 이름 | 까닭 |', '|---|---|---|', '| 깃허브 | x/y | 전후 꼴을 못 붙임 |',
  ].join('\n'));
  쓰(path.join(공, '.tmp', '수요스캔', '2026-12-13', '서버_content-gemini-0600-0600.md'), [
    '# 서버 수집', '', '## 카드', '', '### 1. 시험 모델 B', '- 찾은 곳: https://example.org/b', '- 요약: 같은 B', '',
    '### 2. 새 도구 F 출시', '- 공식 원문: https://f.example/', '- 찾은 곳: https://blog.example/f', '- 요약: F가 나왔다.', '- 반응: 조회 10 — https://f.example/', '- 올린 날: 2026-12-12 — https://f.example/',
  ].join('\n'));
  return { 공, 보관 };
}

test('모으기: 라디오소재 · 오픈소스조사 · 수요스캔을 읽고 중복을 합치며 없는 폴더와 깨진 파일은 건너뛴다', () => {
  const { 공, 보관 } = 원천심기();
  try {
    const 묶음 = 레이더.모으기({ 기준일: '2026-12-13', 일수: 7, 공용: 공, 보관 });
    assert.deepEqual(묶음.범위, { 시작: '2026-12-07', 끝: '2026-12-13' });
    assert.deepEqual(묶음.원천수, { 라디오소재: 2, 오픈소스조사: 2, 수요스캔: 2 });
    const 이름 = 묶음.항목.map((x) => x.제목);
    assert.deepEqual(이름.sort(), ['org/repoD', 'org/repoE', 'org/모델C', '새 도구 F 출시', '시험 모델 A 공개', '시험 모델 B'].sort());
    assert.ok(!이름.includes('범위 밖'));
    const A = 묶음.항목.find((x) => x.제목 === '시험 모델 A 공개');
    assert.equal(A.주소, 'https://example.org/a/', 'officialUrl 먼저');
    assert.ok(A.사실.includes('라이선스: MIT') && A.사실.includes('올린 날: 2026-12-09') && A.사실.includes('반응: 조회 1천'));
    assert.ok(!A.사실.some((s) => s.startsWith('갈래')));
    const C = 묶음.항목.find((x) => x.제목 === 'org/모델C');
    assert.deepEqual(C.곳, ['오픈소스조사', '수요스캔']);
    assert.match(C.요약, /C는 그림 모델/);
    const B = 묶음.항목.find((x) => x.제목 === '시험 모델 B');
    assert.deepEqual(B.곳, ['라디오소재', '수요스캔']);
    const F = 묶음.항목.find((x) => x.제목 === '새 도구 F 출시');
    assert.equal(F.주소, 'https://f.example/');
    assert.ok(F.사실.includes('반응: 조회 10'));
    assert.equal(묶음.합친수, 3);
    const md = 레이더.원천요약글(묶음);
    assert.match(md, /## 라디오소재 \(2\)/);
    assert.match(md, /함께 본 곳 수요스캔/);
    // 아무것도 없는 곳
    const 빈 = 레이더.모으기({ 기준일: '2026-12-13', 일수: 7, 공용: path.join(공, '없음'), 보관: path.join(보관, '없음') });
    assert.equal(빈.항목수, 0);
    assert.match(레이더.원천요약글(빈), /웹 검색으로 채운다/);
  } finally { 지우기(공); 지우기(보관); }
});

test('프롬프트: 회차 기준을 맨 아래에 붙이고 24,000자 안으로 원천을 줄인다', () => {
  const r = 레이더.회차('2026-12-13');
  assert.equal(r.월요일, '2026-12-14');
  const 묶음 = { 범위: { 시작: '2026-12-07', 끝: '2026-12-13' }, 일수: 7, 원천수: { 라디오소재: 1, 오픈소스조사: 0, 수요스캔: 0 }, 합친수: 0, 항목수: 400,
    항목: Array.from({ length: 400 }, (_, i) => ({ 제목: `모델 ${i}`, 주소: `https://example.org/${i}`, 요약: '가'.repeat(300), 사실: ['라이선스: MIT'], 곳: ['라디오소재'], 날짜: '2026-12-10' })) };
  const p = 레이더.프롬프트({ 요청문: '# 요청문\n본문', 회차: r, 호수: 2, 묶음 });
  assert.ok(p.length <= 24_000, `길이 ${p.length}`);
  assert.match(p, /^# 요청문/);
  assert.match(p, /## 이번 회차 기준[\s\S]*대상 주간\(직전 주 월~일\): 2026-12-07 ~ 2026-12-13[\s\S]*발행 예정 월요일: 2026-12-14[\s\S]*"issue": 2[\s\S]*"weekCode": "2026\.12 W2"[\s\S]*이번 주 주목 \(12월 14일 ~ 20일\)/);
  assert.ok(p.trim().endsWith('싣는다.'), '회차 기준이 맨 아래');
  const 글로 = 레이더.프롬프트({ 요청문: '# 요청문', 회차: r, 호수: 2, 원천글: '줄\n'.repeat(20_000) });
  assert.ok(글로.length <= 24_000);
  assert.match(글로, /길이 한도로 줄임/);
  // 실제 요청문으로도 한도 안
  assert.ok(레이더.프롬프트({ 회차: r, 호수: 2, 묶음 }).length <= 24_000);
});

test('JSON꺼내기 · 인자 · 다음호수 · 알림문', () => {
  assert.deepEqual(레이더.JSON꺼내기('설명\n```json\n{"a":1}\n```\n끝'), { a: 1 });
  assert.deepEqual(레이더.JSON꺼내기('앞말 {"b":[1,2]} 뒷말'), { b: [1, 2] });
  assert.equal(레이더.JSON꺼내기('답 없음'), null);
  assert.equal(레이더.JSON꺼내기('```json\n{깨짐\n```'), null);
  assert.throws(() => 레이더.인자([]));
  assert.throws(() => 레이더.인자(['굽기']));
  assert.throws(() => 레이더.인자(['초안', '--날짜', '12/14']));
  assert.throws(() => 레이더.인자(['초안', '--모름']));
  const o = 레이더.인자(['전부', '--알림', '--시간분', '40', '--날짜', '2026-12-13']);
  assert.equal(o.명령, '전부'); assert.equal(o.알림, true); assert.equal(o.시간분, 40); assert.equal(o.날짜, '2026-12-13');
  assert.equal(레이더.인자(['초안']).시간분, 35);
  assert.equal(레이더.인자(['굽기', 'x', '--건너뜀굽기']).대상, 'x');
  const 바탕 = 임시('base');
  try {
    assert.equal(레이더.다음호수('2026-12-14', 바탕), 1);
    fs.mkdirSync(path.join(바탕, 'synkbrief_주간AI레이더_20261208'));
    fs.writeFileSync(path.join(바탕, 'synkbrief_주간AI레이더_20261208', '데이터.json'), JSON.stringify({ issue: 1 }));
    assert.equal(레이더.다음호수('2026-12-14', 바탕), 2);
    assert.equal(레이더.다음호수('2026-12-07', 바탕), 1, '더 이른 편만 센다');
  } finally { 지우기(바탕); }
  const 글 = 레이더.알림문(일호(), 'C:/편');
  assert.match(글, /^\[주간 AI 레이더 1호\] 2026년 12월 1주차 초안이 완성됐습니다\./);
  assert.match(글, /전체 24종 \/ 핵심 8종 \/ 8장 검사 통과/);
  assert.match(글, /핵심 8종: Gemini 4 Live, MiniMax M4, FLUX 3\.1/);
});

test('끝에서 끝: 모으기 → 초안 --답 → 굽기 --건너뜀굽기, 꼴 아닌 답은 1', async () => {
  const { 공, 보관 } = 원천심기();
  const 바탕 = 임시('market');
  const 답폴더 = 임시('answer');
  const 옛 = { ...process.env };
  Object.assign(process.env, { SYNK_RADAR_SHARED: 공, SYNK_RADAR_BASE: 바탕, SYNK_OSS_ARCHIVE_DIR: 보관 });
  try {
    // 모으기
    let r = await 조용히(() => 레이더.main(['모으기', '--날짜', '2026-12-13']));
    assert.equal(r.값, 0);
    const 모요약 = JSON.parse(r.찍은.at(-1));
    assert.equal(모요약.항목수, 6);
    assert.ok(fs.existsSync(path.join(공, '.tmp', '주간AI레이더', '2026-12-14', '원천요약.md')));

    // 지시문만
    r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13', '--지시문만']));
    assert.equal(r.값, 0);
    assert.match(r.찍은.join('\n'), /## 이번 회차 기준/);
    assert.ok(!fs.existsSync(path.join(바탕, 'synkbrief_주간AI레이더_20261214', '데이터.json')));

    // 꼴 아닌 답 → 1, 검증 탈락 → 1
    const 나쁜 = path.join(답폴더, '나쁜.txt');
    fs.writeFileSync(나쁜, '죄송합니다. JSON이 없습니다.');
    r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13', '--답', 나쁜]));
    assert.equal(r.값, 1);
    assert.equal(JSON.parse(r.찍은.at(-1)).결과, '꼴 아님');
    const 탈락 = 일호(); 탈락.cover.subLine1 = '대화 · 이미지';
    fs.writeFileSync(나쁜, `\`\`\`json\n${JSON.stringify(탈락)}\n\`\`\``);
    r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13', '--답', 나쁜]));
    assert.equal(r.값, 1);
    assert.match(JSON.parse(r.찍은.at(-1)).까닭, /가운뎃점/);

    // 좋은 답(1호 데이터) → 회차 고정값을 맞춰 데이터.json을 쓴다
    const 좋은 = path.join(답폴더, '좋은.txt');
    fs.writeFileSync(좋은, `여기 있습니다.\n\`\`\`json\n${JSON.stringify(일호(), null, 2)}\n\`\`\``);
    r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13', '--답', 좋은]));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    const 초요약 = JSON.parse(r.찍은.at(-1));
    assert.equal(초요약.결과, '받음');
    assert.equal(초요약.호수, 1);
    const 편 = path.join(바탕, 'synkbrief_주간AI레이더_20261214');
    const 저장 = JSON.parse(fs.readFileSync(path.join(편, '데이터.json'), 'utf8'));
    assert.equal(저장.weekCode, '2026.12 W2');
    assert.equal(저장.publishDate, '2026-12-14');
    assert.ok(fs.existsSync(path.join(편, '원천묶음.json')));

    // 이미 있으면 --다시 없이는 부르지 않는다(부르기를 넣으면 실패하게 해 둔다)
    const 안부름 = async () => { throw new Error('불렀다'); };
    r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13'], { 부르기: 안부름 }));
    assert.equal(r.값, 0);
    assert.match(JSON.parse(r.찍은.at(-1)).한줄, /이미 있다/);

    // 못 부름 → 3
    const 한도 = async () => ({ 막힘: '한도', 까닭: 'quota', 초: 1 });
    r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13', '--다시'], { 부르기: 한도 }));
    assert.equal(r.값, 3);
    assert.deepEqual([JSON.parse(r.찍은.at(-1)).결과, JSON.parse(r.찍은.at(-1)).막힘], ['못 부름', '한도']);

    // 굽기 --건너뜀굽기
    r = await 조용히(() => 레이더.main(['굽기', 편, '--건너뜀굽기']));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    const html = fs.readFileSync(path.join(편, 'post.html'), 'utf8');
    assert.equal((html.match(/<section class="k-slide/g) || []).length, 8);
    assert.match(html, /<span class="k-count">2026\.12 W2<\/span>/);
    const md = fs.readFileSync(path.join(편, '캡션과전체목록.md'), 'utf8');
    assert.match(md, /24개 전체 정리본/);

    // 손으로 쓴 파일은 덮어쓰기 전에 남긴다
    fs.writeFileSync(path.join(편, '캡션과전체목록.md'), '손으로 쓴 판');
    r = await 조용히(() => 레이더.main(['굽기', path.join(편, '데이터.json'), '--건너뜀굽기']));
    assert.equal(r.값, 0);
    assert.equal(fs.readFileSync(path.join(편, '캡션과전체목록.손본본.md'), 'utf8'), '손으로 쓴 판');

    // 전부 + 알림(보내기를 넣어 한 번만 보내는지 본다)
    let 보낸 = 0;
    const 보내기 = () => { 보낸 += 1; return { ok: true }; };
    for (let i = 0; i < 2; i += 1) {
      r = await 조용히(() => 레이더.main(['전부', '--날짜', '2026-12-13', '--알림', '--건너뜀굽기'], { 보내기 }));
      assert.equal(r.값, 0, r.찍은.join('\n'));
    }
    assert.equal(보낸, 1, '같은 편은 한 번만');
    const 끝 = JSON.parse(r.찍은.at(-1));
    assert.equal(끝.결과, '받음');
    assert.equal(끝.알림, '이미 보냄');
    assert.match(끝.한줄, /^1호 초안 완성 \(전체 24종 · 핵심 8종 · 굽기 건너뜀\)$/);
    assert.ok(fs.existsSync(path.join(편, '알림보냄.json')));
  } finally {
    for (const k of ['SYNK_RADAR_SHARED', 'SYNK_RADAR_BASE', 'SYNK_OSS_ARCHIVE_DIR']) { if (옛[k] === undefined) delete process.env[k]; else process.env[k] = 옛[k]; }
    지우기(공); 지우기(보관); 지우기(바탕); 지우기(답폴더);
  }
});

test('키트 경로: docs/마케팅/<편>이면 1호와 같은 상대 경로', () => {
  const k = 레이더.키트경로(일호폴더);
  assert.equal(k.kitCssPath, '../../디자인/SNS키트/kit.css');
  assert.equal(k.logoPath, '../../디자인/SNS키트/assets/logo-shift.webp');
});

/* ── GPT 교차 검수 GA1~GA14 회귀(2026-12-08) ─────────────────── */

const 환경 = (값들) => {
  const 옛 = {};
  for (const [k, v] of Object.entries(값들)) { 옛[k] = process.env[k]; process.env[k] = v; }
  return () => { for (const [k, v] of Object.entries(옛)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
};
/** 빈 공용 · 보관 · 마케팅 바탕을 잡고 fn(자리)을 돌린 뒤 치운다. */
async function 판에서(fn) {
  const 자리 = { 공: 임시('ga-shared'), 보관: 임시('ga-oss'), 바탕: 임시('ga-market'), 답: 임시('ga-answer') };
  const 되돌리기 = 환경({ SYNK_RADAR_SHARED: 자리.공, SYNK_RADAR_BASE: 자리.바탕, SYNK_OSS_ARCHIVE_DIR: 자리.보관 });
  try { return await fn(자리); } finally { 되돌리기(); for (const d of Object.values(자리)) 지우기(d); }
}
const 좋은답 = (d = 일호()) => `\`\`\`json\n${JSON.stringify(d, null, 2)}\n\`\`\``;
const 편14 = (바탕) => path.join(바탕, 'synkbrief_주간AI레이더_20261214');
const 끝요약 = (r) => JSON.parse(r.찍은.at(-1));

test('GA1: 검증에 떨어지거나 다른 회차인 기존 데이터.json은 덮어쓰지 않고 꼴 아님(1)으로 멈춘다', async () => {
  await 판에서(async ({ 바탕 }) => {
    const 편 = 편14(바탕);
    fs.mkdirSync(편, { recursive: true });
    const 파일 = path.join(편, '데이터.json');
    const 안부름 = async () => { throw new Error('불렀다'); };
    // 다른 회차(1호 publishDate 2026-12-08) — 검증은 통과하지만 이번 회차(12-14)가 아니다
    const 다른회차 = JSON.stringify(일호(), null, 2);
    fs.writeFileSync(파일, 다른회차);
    let r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13'], { 부르기: 안부름 }));
    assert.equal(r.값, 1);
    assert.equal(끝요약(r).결과, '꼴 아님');
    assert.match(끝요약(r).까닭, /다른 회차 파일이다 — 직접 고치거나 --다시로 덮는다/);
    assert.equal(fs.readFileSync(파일, 'utf8'), 다른회차, '그대로 둔다');
    // 깨진 파일도 덮지 않는다
    fs.writeFileSync(파일, '{ 손으로 고치다 만');
    r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13'], { 부르기: 안부름 }));
    assert.equal(r.값, 1);
    assert.equal(fs.readFileSync(파일, 'utf8'), '{ 손으로 고치다 만');
  });
});

test('GA1: 카본을 부르는 사이 다른 실행이 데이터.json을 썼으면 배타 쓰기로 멈추고, --다시는 덮는다', async () => {
  await 판에서(async ({ 바탕 }) => {
    const 파일 = path.join(편14(바탕), '데이터.json');
    const 끼어듦 = async () => {
      fs.mkdirSync(path.dirname(파일), { recursive: true });
      fs.writeFileSync(파일, '다른 실행이 쓴 정본');
      return { 답글: 좋은답(), 초: 1 };
    };
    let r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13'], { 부르기: 끼어듦 }));
    assert.equal(r.값, 1, r.찍은.join('\n'));
    assert.match(끝요약(r).까닭, /그사이 생겼다/);
    assert.equal(fs.readFileSync(파일, 'utf8'), '다른 실행이 쓴 정본');
    // --다시는 사람이 고른 덮어쓰기
    r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13', '--다시'], { 부르기: async () => ({ 답글: 좋은답(), 초: 1 }) }));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    assert.equal(JSON.parse(fs.readFileSync(파일, 'utf8')).publishDate, '2026-12-14');
    // 정상 첫 쓰기(파일 없음)는 배타 쓰기로 그대로 된다
    fs.rmSync(파일);
    r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13'], { 부르기: async () => ({ 답글: 좋은답(), 초: 1 }) }));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    assert.equal(JSON.parse(fs.readFileSync(파일, 'utf8')).weekCode, '2026.12 W2');
  });
});

test('GA2: 손본본은 내용이 같으면 그 백업을, 다르면 _2 · _3 … 새 이름에 남기고 실제 경로를 낸다', () => {
  const d = 임시('ga2');
  try {
    const f = path.join(d, 'post.html');
    const 첫 = path.join(d, 'post.손본본.html'), 둘 = path.join(d, 'post.손본본_2.html'), 셋 = path.join(d, 'post.손본본_3.html');
    fs.writeFileSync(f, '손으로 쓴 판 A');
    assert.equal(레이더.손본본남기기(f), 첫);
    assert.equal(레이더.손본본남기기(f), 첫, '같은 내용이면 새로 만들지 않는다');
    assert.ok(!fs.existsSync(둘));
    fs.writeFileSync(f, '손으로 고친 판 B');
    assert.equal(레이더.손본본남기기(f), 둘);
    assert.equal(fs.readFileSync(둘, 'utf8'), '손으로 고친 판 B');
    assert.equal(fs.readFileSync(첫, 'utf8'), '손으로 쓴 판 A', '앞 백업은 그대로');
    assert.equal(레이더.손본본남기기(f), 둘);
    fs.writeFileSync(f, '세 번째 판 C');
    assert.equal(레이더.손본본남기기(f), 셋);
    fs.writeFileSync(f, '손으로 쓴 판 A');
    assert.equal(레이더.손본본남기기(f), 첫, '예전 백업과 같으면 그것');
    // r3: 생성 표식이 아니라 맨 끝 자기 SHA-256으로 가른다
    const 생성 = 틀.html렌더(일호());
    fs.writeFileSync(f, 생성);
    assert.equal(레이더.손본본남기기(f), '', '굽기가 만든 그대로(자기 해시 일치)는 남기지 않는다');
    fs.writeFileSync(f, 생성.replace(/\n/g, '\r\n'));
    assert.equal(레이더.손본본남기기(f), '', 'CRLF 차이만으로는 고침이 아니다');
    fs.writeFileSync(f, `﻿${생성}`);
    assert.equal(레이더.손본본남기기(f), '', 'BOM 차이만으로는 고침이 아니다');
    const 고친 = 생성.replace('이번 주', '이번 쭈');
    assert.notEqual(고친, 생성);
    fs.writeFileSync(f, 고친);
    const 넷 = path.join(d, 'post.손본본_4.html');
    assert.equal(레이더.손본본남기기(f), 넷, '생성 표식이 남아 있어도 한 글자 고치면 남긴다');
    assert.equal(fs.readFileSync(넷, 'utf8'), 고친);
    fs.writeFileSync(f, `<meta name="generator" content="${틀.만든표식}">`);
    assert.match(레이더.손본본남기기(f), /post\.손본본_5\.html$/, '해시 주석 없는 생성 표식만으로는 생성본이 아니다');
    assert.equal(레이더.손본본남기기(path.join(d, '없음.html')), '');
  } finally { 지우기(d); }
});

/** 흉내 낸 굽기 오류를 시험 출력에 흘리지 않는다. */
const 오류숨겨 = async (fn) => {
  const 원래오류 = process.stderr.write;
  process.stderr.write = () => true;
  try { return await fn(); } finally { process.stderr.write = 원래오류; }
};
const 임시잔재 = (d) => fs.readdirSync(d).filter((x) => /^\.굽기임시-|^\.out이전-/.test(x));

test('GA3: SNS키트굽기가 실패하면 post.html · 캡션과전체목록.md를 처음부터 건드리지 않는다(임시 자리에서 굽는다)', async () => {
  const d = 임시('ga3');
  try {
    fs.writeFileSync(path.join(d, '데이터.json'), JSON.stringify(일호()));
    const 실패굽개 = () => ({ status: 1, stdout: '', stderr: '검사 실패: 3장 넘침' });
    let r;
    await 오류숨겨(async () => {
      // 원래 없던 두 파일은 만들지 않는다
      r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: 실패굽개 }));
      assert.equal(r.값, 1);
      assert.equal(끝요약(r).결과, '실패');
      assert.equal(끝요약(r).되돌림, true);
      assert.match(끝요약(r).까닭, /SNS키트굽기 종료 1: 검사 실패: 3장 넘침/);
      assert.ok(!fs.existsSync(path.join(d, 'post.html')));
      assert.ok(!fs.existsSync(path.join(d, '캡션과전체목록.md')));
      // 원래 있던 파일은 바이트 그대로, 손본본 백업도 만들지 않는다
      const 손html = Buffer.from('<p>손으로 쓴 post</p>\r\n', 'utf8');
      fs.writeFileSync(path.join(d, 'post.html'), 손html);
      fs.writeFileSync(path.join(d, '캡션과전체목록.md'), '손으로 쓴 캡션');
      r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: 실패굽개 }));
      assert.equal(r.값, 1);
      assert.ok(fs.readFileSync(path.join(d, 'post.html')).equals(손html));
      assert.equal(fs.readFileSync(path.join(d, '캡션과전체목록.md'), 'utf8'), '손으로 쓴 캡션');
      assert.deepEqual(fs.readdirSync(d).filter((x) => x.includes('손본본')), []);
      assert.deepEqual(임시잔재(d), []);
    });
    // 성공하면 임시 자리의 post.html과 out을 굽고, 그 뒤에야 편 폴더에 새 파일과 손본본이 남는다
    let 부른 = '', 부른out = '';
    r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: (h, out) => {
      부른 = h; 부른out = out;
      assert.ok(fs.readFileSync(h, 'utf8').includes(틀.만든표식), '임시 post.html');
      assert.ok(!fs.readFileSync(path.join(d, 'post.html'), 'utf8').includes(틀.만든표식), '굽는 동안 편의 post.html은 그대로');
      return { status: 0, stdout: '', stderr: '' };
    } }));
    assert.equal(r.값, 0);
    assert.match(path.relative(d, 부른), /^\.굽기임시-[^\\/]+[\\/]post\.html$/);
    assert.equal(부른out, path.join(path.dirname(부른), 'out'));
    assert.ok(fs.readFileSync(path.join(d, 'post.html'), 'utf8').includes(틀.만든표식));
    assert.ok(fs.existsSync(path.join(d, 'post.손본본.html')));
    assert.deepEqual(임시잔재(d), []);
  } finally { 지우기(d); }
});

test('GA4: 굽기를 건너뛴 알림은 「(굽기 건너뜀)」으로 쓰고 구움을 남겨, 구운 뒤에는 한 번 더 보낸다', async () => {
  const d = 일호();
  const 건너 = 레이더.알림문(d, 'C:/편', { 구움: false });
  assert.match(건너, /전체 24종 \/ 핵심 8종 \/ \(굽기 건너뜀\)/);
  assert.ok(!건너.includes('8장 검사 통과') && !건너.includes('_시트.png'));
  const 구운 = 레이더.알림문(d, 'C:/편');
  assert.match(구운, /8장 검사 통과/);
  assert.match(구운, /_시트\.png/);

  const 폴더 = 임시('ga4');
  try {
    const 글들 = [];
    const 보내기 = (f) => { 글들.push(fs.readFileSync(f, 'utf8')); return { ok: true }; };
    const 표식 = () => JSON.parse(fs.readFileSync(path.join(폴더, '알림보냄.json'), 'utf8'));
    assert.equal(레이더.알리기(d, 폴더, { 보내기, 구움: false }), '보냄');
    assert.equal(표식().구움, false);
    assert.match(글들[0], /\(굽기 건너뜀\)/);
    assert.equal(레이더.알리기(d, 폴더, { 보내기, 구움: false }), '이미 보냄');
    assert.equal(레이더.알리기(d, 폴더, { 보내기, 구움: true }), '보냄', '구운 뒤에는 다시 알린다');
    assert.equal(표식().구움, true);
    assert.match(글들[1], /8장 검사 통과/);
    assert.equal(레이더.알리기(d, 폴더, { 보내기, 구움: true }), '이미 보냄');
    assert.equal(레이더.알리기(d, 폴더, { 보내기, 구움: false }), '이미 보냄');
    assert.equal(글들.length, 2);
    // 구움 칸이 없는 옛 표식: 건너뜀 알림은 막고, 실제 구운 알림은 한 번 더 보낸다(r2 GA8)
    fs.writeFileSync(path.join(폴더, '알림보냄.json'), JSON.stringify({ 때: 'x', 호수: 1 }));
    assert.equal(레이더.알리기(d, 폴더, { 보내기, 구움: false }), '이미 보냄');
    assert.equal(레이더.알리기(d, 폴더, { 보내기 }), '보냄');
    assert.equal(표식().구움, true);
    assert.equal(글들.length, 3);
  } finally { 지우기(폴더); }

  // 전부: --건너뜀굽기로 한 번, 실제로 구운 전부로 한 번 더(굽개를 넣어 굽기만 흉내 낸다)
  await 판에서(async ({ 답 }) => {
    const 좋은 = path.join(답, '좋은.txt');
    fs.writeFileSync(좋은, 좋은답());
    let 보낸 = 0;
    const 딸린 = { 보내기: () => { 보낸 += 1; return { ok: true }; }, 굽개: () => ({ status: 0, stdout: '', stderr: '' }) };
    let r = await 조용히(() => 레이더.main(['전부', '--날짜', '2026-12-13', '--알림', '--건너뜀굽기', '--답', 좋은], 딸린));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    r = await 조용히(() => 레이더.main(['전부', '--날짜', '2026-12-13', '--알림'], 딸린));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    assert.equal(끝요약(r).알림, '보냄');
    assert.match(끝요약(r).한줄, /8장 검사 통과/);
    r = await 조용히(() => 레이더.main(['전부', '--날짜', '2026-12-13', '--알림'], 딸린));
    assert.equal(끝요약(r).알림, '이미 보냄');
    assert.equal(보낸, 2);
  });
});

test('GA5: 모으기 · 초안 자동 수집은 실행일이 아니라 대상 주간(직전 월~일)을 모은다', async () => {
  await 판에서(async ({ 공 }) => {
    const 카드 = (날, 제목) => {
      const p = path.join(공, '.tmp', '라디오소재', 날, '서버_content-radio.json');
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, JSON.stringify({ answer: { cards: [{ title: 제목, url: `https://example.org/${날}` }] } }));
    };
    카드('2026-12-07', '대상 주간 첫날');
    카드('2026-12-13', '대상 주간 끝날');
    카드('2026-12-14', '발행 당일(다음 주)');
    카드('2026-12-06', '지지난주');
    for (const 날짜 of ['2026-12-13', '2026-12-14']) { // 일요일 정기 · 월요일 보충
      const r = await 조용히(() => 레이더.main(['모으기', '--날짜', 날짜]));
      assert.equal(r.값, 0);
      const 요 = 끝요약(r);
      assert.deepEqual(요.기간, { 시작: '2026-12-07', 끝: '2026-12-13' }, 날짜);
      assert.equal(요.항목수, 2, 날짜);
      const 묶음 = JSON.parse(fs.readFileSync(path.join(공, '.tmp', '주간AI레이더', '2026-12-14', '원천묶음.json'), 'utf8'));
      assert.deepEqual(묶음.항목.map((x) => x.제목).sort(), ['대상 주간 끝날', '대상 주간 첫날']);
    }
    // 초안의 자동 수집(작업 폴더에 원천묶음이 없을 때)도 같은 기간
    fs.rmSync(path.join(공, '.tmp', '주간AI레이더'), { recursive: true, force: true });
    const r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-14', '--지시문만']));
    assert.equal(r.값, 0);
    const 지시문 = r.찍은.join('\n');
    assert.match(지시문, /- 기간: 2026-12-07 ~ 2026-12-13/);
    assert.ok(지시문.includes('대상 주간 첫날') && !지시문.includes('발행 당일(다음 주)'));
  });
  // 모으기 함수 자체는 받은 기준일을 그대로 쓴다
  const 빈 = 임시('ga5x');
  try {
    assert.deepEqual(레이더.모으기({ 기준일: '2026-12-10', 일수: 3, 공용: 빈, 보관: path.join(빈, '없음') }).범위, { 시작: '2026-12-08', 끝: '2026-12-10' });
  } finally { 지우기(빈); }
});

test('GA6: 메타맞추기는 checkedDate와 weeklyCheck.thisWeekHeading도 회차에 맞추고 고친 칸에 남긴다', () => {
  const r = 레이더.회차('2026-12-13');
  const d = 일호();
  const 고침 = 레이더.메타맞추기(d, r, 2);
  assert.equal(d.checkedDate, '2026.12.13');
  assert.equal(d.weeklyCheck.thisWeekHeading, '이번 주 주목 (12월 14일 ~ 20일)');
  assert.deepEqual(고침.sort(), ['checkedDate', 'issue', 'publishDate', 'weekCode', 'weekLabel', 'weeklyCheck.thisWeekHeading'].sort());
  assert.deepEqual(레이더.메타맞추기(d, r, 2), [], '이미 맞으면 고칠 칸이 없다');
  assert.deepEqual(틀.검증(d).오류, []);
  for (const wc of [null, '글', ['배열']]) {
    const e = { weeklyCheck: wc };
    const g = 레이더.메타맞추기(e, r, 2);
    assert.deepEqual(e.weeklyCheck, wc, '객체가 아니면 건드리지 않는다');
    assert.ok(!g.includes('weeklyCheck.thisWeekHeading'));
  }
});

test('GA7: 같은 공식 주소라도 제목이 다른 모델은 따로 두고, 꾸밈말만 다른 같은 모델만 합친다(단일 저장소도 제목으로 가른다, r2 GA11)', () => {
  const 공 = 임시('ga7');
  try {
    const p = path.join(공, '.tmp', '라디오소재', '2026-12-10', '서버_content-radio.json');
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const 블로그 = 'https://ai.example.com/blog/launch';
    fs.writeFileSync(p, JSON.stringify({ answer: { cards: [
      { title: 'Model A', officialUrl: 블로그, facts: [] },
      { title: 'Model A Mini', officialUrl: `${블로그}/`, facts: [] },
      { title: 'Beta Engine', officialUrl: 블로그, facts: [] },
      { title: 'Gemma Vision 공개', officialUrl: 'https://g.example/post', facts: [] },
      { title: 'Gemma Vision', officialUrl: 'https://www.g.example/post', facts: [] },
      { title: 'org/repoX', officialUrl: 'https://github.com/org/repoX', facts: [] },
      { title: 'RepoX 소개 글', officialUrl: 'https://github.com/Org/RepoX/', facts: [] },
      { title: 'Space 데모', officialUrl: 'https://huggingface.co/spaces/org/demo', facts: [] },
      { title: '다른 이름 데모', officialUrl: 'https://huggingface.co/spaces/org/demo', facts: [] },
    ] } }));
    const 묶음 = 레이더.모으기({ 기준일: '2026-12-13', 일수: 7, 공용: 공, 보관: path.join(공, '없음') });
    const 제목 = 묶음.항목.map((x) => x.제목);
    assert.ok(제목.includes('Model A') && 제목.includes('Model A Mini') && 제목.includes('Beta Engine'), 제목.join(' | '));
    assert.equal(제목.filter((t) => t === 'Gemma Vision 공개' || t === 'Gemma Vision').length, 1, '같은 모델(꾸밈말만 남는 포함)은 합친다');
    // 단일 저장소라는 까닭만으로는 합치지 않는다 — 한 저장소에 여러 모델이 있을 수 있다
    assert.ok(제목.includes('org/repoX') && 제목.includes('RepoX 소개 글'));
    assert.ok(제목.includes('Space 데모') && 제목.includes('다른 이름 데모'));
    assert.equal(묶음.항목수, 8);
    assert.equal(묶음.합친수, 1);
  } finally { 지우기(공); }
  assert.equal(레이더.제목같은모델('modela', 'modelamini'), false);
  assert.equal(레이더.제목같은모델('qwen4', 'qwen4공개'), false, '짧은 쪽이 6자 미만');
  assert.equal(레이더.제목같은모델('gemmavision', 'gemmavision공개'), true);
  assert.equal(레이더.단일저장소('github.com/org/repo'), true);
  assert.equal(레이더.단일저장소('github.com/org/repo/releases/tag/v1'), false);
  assert.equal(레이더.단일저장소('huggingface.co/org/model'), true);
  assert.equal(레이더.단일저장소('ai.example.com/blog/launch'), false);
});

test('GA8: 목록의 주간 AI 레이더는 웹 카본 최대 73분 + agy 카본 35분 + 굽기 15분 + 알림 4분이 돌리기 한도(시간분 + 5) 안에 든다', () => {
  const 일 = require('../tools/수집/돌리기.js').목록읽기().find((x) => x.id === '주간AI레이더');
  const i = 일.명령.indexOf('--시간분');
  assert.equal(일.명령[i + 1], '35');
  assert.equal(일.시간분, 130);
  // 12-16 「이것도 전부 옮겨」: 웹 카본이 먼저 받는다 — 웹이 끝까지 늦은 뒤 agy로 넘어가도 돌리기가 끊지 않는다
  assert.equal(레이더.웹최대ms, 73 * 60_000);
  assert.ok(일.시간분 + 5 > 레이더.웹최대ms / 60_000 + 35 + 15 + 4);
  assert.match(fs.readFileSync(path.join(뿌리, 'docs', '_ops', '관문_자동화.md'), 'utf8'), /주간 AI 레이더 초안 · 굽기/);
});

test('GA9: 돌리기는 청크 경계에서 잘린 한글도 깨뜨리지 않고, 꼬리 한도도 글자 경계로 자른다', async () => {
  const 자식 = [
    "const o = Buffer.from('가나다라마바사 한글 끝', 'utf8'), e = Buffer.from('오류 말', 'utf8');",
    'const 쪽 = (b, i, j) => b.subarray(i, j);',
    'process.stdout.write(쪽(o, 0, 1));',
    'setTimeout(() => { process.stdout.write(쪽(o, 1, 4)); process.stderr.write(쪽(e, 0, 2)); }, 60);',
    'setTimeout(() => { process.stdout.write(쪽(o, 4)); process.stderr.write(쪽(e, 2)); }, 120);',
  ].join('\n');
  const r = await 레이더.돌리기(process.execPath, ['-e', 자식], { cwd: os.tmpdir(), env: process.env, 시간ms: 20_000 });
  assert.equal(r.code, 0);
  assert.equal(r.out, '가나다라마바사 한글 끝');
  assert.equal(r.err, '오류 말');
  assert.ok(!r.out.includes('\uFFFD'));
  const 하나 = 레이더.바이트모음(5);
  하나.넣기(Buffer.from('가나다'));
  assert.equal(하나.글(), '다', '잘린 글자 앞부분은 버린다');
  const 여럿 = 레이더.바이트모음(6);
  for (const ch of '가나다라') 여럿.넣기(Buffer.from(ch));
  assert.equal(여럿.글(), '다라');
});

test('GA10: 국기 이모지(지역 지시자)도 금칙 이모지로 막는다', () => {
  assert.deepEqual(틀.금칙찾기('한국 🇰🇷 출시'), ['이모지']);
  assert.deepEqual(틀.금칙찾기('🇺🇸'), ['이모지']);
  assert.deepEqual(틀.금칙찾기('← 앞 장 → 뒤 장 BEN3™ ©2026 ®'), []);
  const v = 바꿈((d) => { d.detailSlides[0].models[0].summary = '미국 🇺🇸 공개 모델'; });
  assert.equal(v.ok, false);
  assert.ok(v.오류.some((e) => e.startsWith('detailSlides[0].models[0].summary') && e.includes('이모지')));
});

test('GA11: --알림을 못 보내면 전부가 실패(1)로 끝나고, 다시 돌면 카본을 부르지 않고 알림만 보낸다', async () => {
  await 판에서(async ({ 답 }) => {
    const 좋은 = path.join(답, '좋은.txt');
    fs.writeFileSync(좋은, 좋은답());
    const 안부름 = async () => { throw new Error('불렀다'); };
    let r = await 조용히(() => 레이더.main(['전부', '--날짜', '2026-12-13', '--알림', '--건너뜀굽기', '--답', 좋은], { 보내기: () => ({ ok: false, error: '망 끊김' }), 부르기: 안부름 }));
    assert.equal(r.값, 1);
    const 요 = 끝요약(r);
    assert.equal(요.결과, '실패');
    assert.equal(요.알림, '못 보냄: 망 끊김');
    assert.equal(요.까닭, '못 보냄: 망 끊김');
    assert.equal(요.호수, 1);
    let 보낸 = 0;
    r = await 조용히(() => 레이더.main(['전부', '--날짜', '2026-12-13', '--알림', '--건너뜀굽기'], { 보내기: () => { 보낸 += 1; return { ok: true }; }, 부르기: 안부름 }));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    assert.equal(끝요약(r).알림, '보냄');
    assert.equal(보낸, 1);
    // 알림을 켜지 않으면 실패로 치지 않는다
    r = await 조용히(() => 레이더.main(['전부', '--날짜', '2026-12-13', '--건너뜀굽기'], { 부르기: 안부름 }));
    assert.equal(r.값, 0);
    assert.equal(끝요약(r).알림, '안 함');
  });
});

test('GA12: 알림은 알림.lock으로 한 번에 하나만 보내고, 10분 지난 잠금은 치우며, 끝나면 푼다', () => {
  const 폴더 = 임시('ga12');
  try {
    const d = 일호();
    const 잠금 = path.join(폴더, '알림.lock');
    let 보낸 = 0, 안에서 = '';
    const 보내기 = () => {
      보낸 += 1;
      assert.ok(fs.existsSync(잠금), '보내는 동안 잠겨 있다');
      안에서 = 레이더.알리기(d, 폴더, { 보내기: () => { throw new Error('겹쳐 보냄'); } });
      return { ok: true };
    };
    assert.equal(레이더.알리기(d, 폴더, { 보내기 }), '보냄');
    assert.equal(안에서, '이미 보내는 중', '동시에 부르면 막는다');
    assert.equal(보낸, 1);
    assert.ok(!fs.existsSync(잠금), '보낸 뒤 푼다');
    // 살아 있는 잠금
    fs.rmSync(path.join(폴더, '알림보냄.json'));
    fs.writeFileSync(잠금, '{}');
    assert.equal(레이더.알리기(d, 폴더, { 보내기: () => { throw new Error('보내면 안 된다'); } }), '이미 보내는 중');
    assert.ok(fs.existsSync(잠금), '남의 잠금은 건드리지 않는다');
    // 10분 지난 낡은 잠금
    const 옛 = new Date(Date.now() - 11 * 60e3);
    fs.utimesSync(잠금, 옛, 옛);
    assert.equal(레이더.알리기(d, 폴더, { 보내기: () => ({ ok: true }) }), '보냄');
    assert.ok(!fs.existsSync(잠금));
    // 보내다 터져도 잠금은 푼다
    fs.rmSync(path.join(폴더, '알림보냄.json'));
    assert.throws(() => 레이더.알리기(d, 폴더, { 보내기: () => { throw new Error('터짐'); } }), /터짐/);
    assert.ok(!fs.existsSync(잠금));
  } finally { 지우기(폴더); }
});

test('GA14: 숫자모양은 자릿수가 기준보다 많을 때만 같은 칸 폭에 맞춰 글자를 줄인다', () => {
  assert.equal(틀.숫자모양(24, 2, 268), '');
  assert.equal(틀.숫자모양(8, 1, 440), '');
  assert.equal(틀.숫자모양(100, 2, 268), ' style="font-size:178px"'); // floor(268 × 2 / 3)
  assert.equal(틀.숫자모양(12, 1, 440), ' style="font-size:220px"'); // 440 × 1 / 2
  assert.equal(틀.숫자모양(1000, 2, 268), ' style="font-size:134px"');
});

/* ── GPT 2차 교차 검수 r2 GA1~GA12 회귀(2026-12-08) ─────────────── */

/** 한 파일에 카드들을 심고 모은다. */
function 카드로모으기(이름, 카드들) {
  const 공 = 임시(이름);
  try {
    const p = path.join(공, '.tmp', '라디오소재', '2026-12-10', '서버_content-radio.json');
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify({ answer: { cards: 카드들 } }));
    return 레이더.모으기({ 기준일: '2026-12-13', 일수: 7, 공용: 공, 보관: path.join(공, '없음') });
  } finally { 지우기(공); }
}

test('r2 GA1: 굽는 사이 사람이 고친 post.html은 굽기가 실패해도 덮이지 않는다', async () => {
  const d = 임시('r2ga1');
  try {
    fs.writeFileSync(path.join(d, '데이터.json'), JSON.stringify(일호()));
    fs.writeFileSync(path.join(d, 'post.html'), '<p>굽기 전 판</p>');
    fs.writeFileSync(path.join(d, '캡션과전체목록.md'), '굽기 전 캡션');
    const 고친판 = '<p>굽는 사이 새로 고친 판</p>\n';
    const r = await 오류숨겨(() => 조용히(() => 레이더.main(['굽기', d], { 굽개: () => {
      fs.writeFileSync(path.join(d, 'post.html'), 고친판);
      return { status: 1, stdout: '', stderr: '검사 실패' };
    } })));
    assert.equal(r.값, 1);
    assert.equal(끝요약(r).결과, '실패');
    assert.equal(fs.readFileSync(path.join(d, 'post.html'), 'utf8'), 고친판, '고친 판 그대로');
    assert.equal(fs.readFileSync(path.join(d, '캡션과전체목록.md'), 'utf8'), '굽기 전 캡션');
    assert.deepEqual(fs.readdirSync(d).filter((x) => x.includes('손본본')), []);
    assert.deepEqual(임시잔재(d), []);
  } finally { 지우기(d); }
});

test('r2 GA7: 굽기가 실패판 out을 써도 기존 편/out은 무손상, 성공하면 새 out으로 바꾼다', async () => {
  const d = 임시('r2ga7');
  try {
    fs.writeFileSync(path.join(d, '데이터.json'), JSON.stringify(일호()));
    const out = path.join(d, 'out');
    fs.mkdirSync(out);
    const 옛시트 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    fs.writeFileSync(path.join(out, '검사.json'), '{"ok":true,"판":"옛"}');
    fs.writeFileSync(path.join(out, '_시트.png'), 옛시트);
    const 굽개 = (status, 판) => (h, 임시out) => {
      assert.notEqual(임시out, out, '편/out에 바로 굽지 않는다');
      fs.mkdirSync(임시out, { recursive: true });
      fs.writeFileSync(path.join(임시out, '검사.json'), JSON.stringify({ 원고: h, ok: status === 0, 판 }));
      fs.writeFileSync(path.join(임시out, '_시트.png'), Buffer.from(판));
      return { status, stdout: '', stderr: status ? '검사 실패' : '' };
    };
    let r = await 오류숨겨(() => 조용히(() => 레이더.main(['굽기', d], { 굽개: 굽개(1, '실패판') })));
    assert.equal(r.값, 1);
    assert.equal(fs.readFileSync(path.join(out, '검사.json'), 'utf8'), '{"ok":true,"판":"옛"}');
    assert.ok(fs.readFileSync(path.join(out, '_시트.png')).equals(옛시트));
    assert.deepEqual(임시잔재(d), []);
    r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: 굽개(0, '새판') }));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    assert.equal(끝요약(r).out, out);
    const 원고해시 = { html: 틀.본문해시(fs.readFileSync(path.join(d, 'post.html'), 'utf8')), md: 틀.본문해시(fs.readFileSync(path.join(d, '캡션과전체목록.md'), 'utf8')) };
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, '검사.json'), 'utf8')), { 원고: path.join(d, 'post.html'), ok: true, 판: '새판', 원고해시, 호수: 1 }, '검사.json 원고는 지워진 임시 자리가 아니라 편의 post.html, 구운 원고 해시와 확정 호수도 적는다(r4 GA13)');
    assert.equal(fs.readFileSync(path.join(out, '_시트.png'), 'utf8'), '새판');
    assert.deepEqual(임시잔재(d), []);
    // out을 만들지 않은 성공(흉내 굽개)이면 기존 out을 그대로 둔다
    r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: () => ({ status: 0, stdout: '', stderr: '' }) }));
    assert.equal(r.값, 0);
    assert.equal(fs.readFileSync(path.join(out, '_시트.png'), 'utf8'), '새판');
  } finally { 지우기(d); }
});

test('r2 GA2: 같은 일반 제목이 다른 주소에 있어도 사실이 다른 주소로 건너가지 않는다(r3: 일반 제목은 모델을 추정해 붙이지 않는다)', () => {
  const A = 'https://a.example/blog/model-a', B = 'https://b.example/news/launch';
  let 묶음 = 카드로모으기('r2ga2', [
    { title: 'Model A', officialUrl: A, facts: [] },
    { title: '새 모델 공개', officialUrl: B, facts: [] },
    { title: '새 모델 공개', officialUrl: A, facts: [{ name: '라이선스', value: 'Apache-2.0' }] },
  ]);
  const 찾 = (b, u, t) => b.항목.find((x) => x.주소 === u && (!t || x.제목 === t));
  assert.equal(묶음.항목수, 3, '일반 제목 카드는 같은 주소의 고유 모델에 추정으로 붙이지 않는다');
  assert.ok(!찾(묶음, A, 'Model A').사실.some((s) => /Apache/.test(s)));
  assert.ok(찾(묶음, A, '새 모델 공개').사실.includes('라이선스: Apache-2.0'), 'A 주소의 제 카드에 남는다');
  assert.ok(!찾(묶음, B).사실.some((s) => /Apache/.test(s)), 'B에는 붙지 않는다');
  // 제목에 (Apache-2.0)이 붙은 꼴도 B로 가지 않는다
  묶음 = 카드로모으기('r2ga2b', [
    { title: 'Model A', officialUrl: A, facts: [] },
    { title: '새 모델 공개', officialUrl: B, facts: [] },
    { title: '새 모델 공개 (Apache-2.0)', officialUrl: A, facts: [{ name: '라이선스', value: 'Apache-2.0' }] },
  ]);
  const Bs = 묶음.항목.filter((x) => x.주소 === B);
  assert.equal(Bs.length, 1);
  assert.ok(!Bs[0].사실.some((s) => /Apache/.test(s)));
  // 같은 고유 제목이라도 이미 다른 모델이 있는 다른 공식 주소면 합치지 않는다
  묶음 = 카드로모으기('r2ga2c', [
    { title: 'Nova Engine', officialUrl: A, facts: [] },
    { title: 'Other Thing', officialUrl: B, facts: [] },
    { title: 'Nova Engine', officialUrl: B, facts: [{ name: '라이선스', value: 'MIT' }] },
  ]);
  assert.ok(!찾(묶음, A).사실.includes('라이선스: MIT'));
  assert.equal(묶음.항목수, 3);
  assert.equal(레이더.일반제목('새모델공개'), true);
  assert.equal(레이더.일반제목('modela공개'), false);
});

test('r2 GA11: 같은 저장소 · 같은 발표 주소의 Model A와 Mini · Edge는 따로 둔다', () => {
  let 묶음 = 카드로모으기('r2ga11a', [
    { title: 'Model A', officialUrl: 'https://github.com/org/model-a', facts: [] },
    { title: 'Model A Mini', officialUrl: 'https://github.com/Org/Model-A/', facts: [] },
  ]);
  assert.deepEqual(묶음.항목.map((x) => x.제목), ['Model A', 'Model A Mini']);
  assert.equal(묶음.합친수, 0);
  묶음 = 카드로모으기('r2ga11b', [
    { title: 'Model A', officialUrl: 'https://ai.example.com/blog/launch', facts: [] },
    { title: 'Model A Edge', officialUrl: 'https://www.ai.example.com/blog/launch#edge', facts: [] },
    { title: 'Model A 공식 발표', officialUrl: 'https://ai.example.com/blog/launch', facts: [{ name: '라이선스', value: 'MIT' }] },
  ]);
  assert.deepEqual(묶음.항목.map((x) => x.제목), ['Model A', 'Model A Edge']);
  assert.ok(묶음.항목[0].사실.includes('라이선스: MIT'), '꾸밈말만 다른 같은 모델은 합친다');
  for (const [a, b] of [['modela', 'modelamini'], ['modela', 'modelaedge'], ['modela', 'modelapro'], ['modela', 'modela2']]) assert.equal(레이더.제목같은모델(a, b), false, b);
  assert.equal(레이더.제목같은모델('modela', 'modelarelease'), true);
  assert.equal(레이더.제목같은모델('modela', 'introducingmodela'), true);
});

test('r2 GA3: 알림.lock이 잡혀 있어 「이미 보내는 중」이면 전부 --알림은 실패(1)로 끝난다', async () => {
  await 판에서(async ({ 바탕, 답 }) => {
    const 좋은 = path.join(답, '좋은.txt');
    fs.writeFileSync(좋은, 좋은답());
    const 편 = 편14(바탕);
    fs.mkdirSync(편, { recursive: true });
    fs.writeFileSync(path.join(편, '알림.lock'), JSON.stringify({ pid: 1, token: '남' }));
    const r = await 조용히(() => 레이더.main(['전부', '--날짜', '2026-12-13', '--알림', '--건너뜀굽기', '--답', 좋은], { 보내기: () => { throw new Error('보내면 안 된다'); } }));
    assert.equal(r.값, 1, r.찍은.join('\n'));
    const 요 = 끝요약(r);
    assert.equal(요.결과, '실패');
    assert.equal(요.알림, '이미 보내는 중');
    assert.equal(요.까닭, '이미 보내는 중');
    assert.ok(!fs.existsSync(path.join(편, '알림보냄.json')));
    assert.ok(fs.existsSync(path.join(편, '알림.lock')), '남의 잠금은 그대로');
  });
});

test('r2 GA4: 임시 파일 쓰기나 link · wx 쓰기가 터져도 빈 데이터.json을 남기지 않는다', async () => {
  const 원래 = { writeFileSync: fs.writeFileSync, linkSync: fs.linkSync, writeSync: fs.writeSync };
  const 되돌림 = () => Object.assign(fs, 원래);
  const 잔재 = (편) => (fs.existsSync(편) ? fs.readdirSync(편).filter((x) => x.startsWith('.데이터.tmp.')) : []);
  await 판에서(async ({ 바탕 }) => {
    const 편 = 편14(바탕), 파일 = path.join(편, '데이터.json');
    const 부르기 = async () => ({ 답글: 좋은답(), 초: 1 });
    // ① 임시 파일 쓰기 실패
    fs.writeFileSync = function (p, ...나머) { if (String(p).includes('.데이터.tmp.')) { const e = new Error('ENOSPC: 가득'); e.code = 'ENOSPC'; throw e; } return 원래.writeFileSync.call(this, p, ...나머); };
    try { await assert.rejects(조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13'], { 부르기 })), /ENOSPC/); } finally { 되돌림(); }
    assert.ok(!fs.existsSync(파일));
    assert.deepEqual(잔재(편), []);
    // ② link 실패(EIO) — 폴백 없이 그대로 오류
    fs.linkSync = () => { const e = new Error('EIO: 입출력'); e.code = 'EIO'; throw e; };
    try { await assert.rejects(조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13'], { 부르기 })), /EIO/); } finally { 되돌림(); }
    assert.ok(!fs.existsSync(파일));
    assert.deepEqual(잔재(편), []);
    // ③ link를 못 쓰는 파일시스템(EPERM) → wx 폴백이 쓰다 터지면 0바이트 파일을 치운다
    fs.linkSync = () => { const e = new Error('EPERM: 안 됨'); e.code = 'EPERM'; throw e; };
    fs.writeSync = () => { const e = new Error('EIO: 쓰다 터짐'); e.code = 'EIO'; throw e; };
    try { await assert.rejects(조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13'], { 부르기 })), /쓰다 터짐/); } finally { 되돌림(); }
    assert.ok(!fs.existsSync(파일), '0바이트 데이터.json이 남지 않는다');
    assert.deepEqual(잔재(편), []);
    // ④ 폴백이 정상이면 전체 본문을 쓴다
    fs.linkSync = () => { const e = new Error('EPERM'); e.code = 'EPERM'; throw e; };
    let r;
    try { r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13'], { 부르기 })); } finally { 되돌림(); }
    assert.equal(r.값, 0, r.찍은.join('\n'));
    assert.equal(JSON.parse(fs.readFileSync(파일, 'utf8')).weekCode, '2026.12 W2');
    assert.deepEqual(잔재(편), []);
  });
  // 배타쓰기 자체: link 성공 · 이미 있으면 false
  const d = 임시('r2ga4');
  try {
    const f = path.join(d, '데이터.json');
    assert.equal(레이더.배타쓰기(f, '첫 본문'), true);
    assert.equal(레이더.배타쓰기(f, '둘째 본문'), false);
    assert.equal(fs.readFileSync(f, 'utf8'), '첫 본문');
    assert.deepEqual(fs.readdirSync(d), ['데이터.json']);
  } finally { 지우기(d); }
});

test('r2 GA5: 낡은 잠금 회수 경쟁과 풀기는 다른 실행의 새 잠금을 지우지 못한다', () => {
  const 폴더 = 임시('r2ga5');
  const 잠금 = path.join(폴더, '알림.lock'), 회수 = path.join(폴더, '알림.reclaim.lock');
  const 낡게 = (f, 분) => { const t = new Date(Date.now() - 분 * 60e3); fs.utimesSync(f, t, t); };
  const 토큰 = () => JSON.parse(fs.readFileSync(잠금, 'utf8')).token;
  try {
    // ① 풀기: 제 잠금이 낡은 잠금으로 회수돼 다른 실행이 새로 잡았으면 지우지 않는다
    const 풀기 = 레이더.알림잠그기(폴더);
    assert.equal(typeof 풀기, 'function');
    assert.match(토큰(), /^\d+-\d+-[a-z0-9]+$/);
    fs.writeFileSync(잠금, JSON.stringify({ pid: 999, token: '다른-실행' }));
    풀기();
    assert.equal(토큰(), '다른-실행');
    // 제 잠금이면 지운다
    fs.rmSync(잠금);
    const 내풀기 = 레이더.알림잠그기(폴더);
    내풀기();
    assert.ok(!fs.existsSync(잠금));

    // ② 회수 경쟁: 낡은 잠금을 보고 회수 잠금을 잡는 사이 다른 실행이 먼저 회수해 새 잠금을 잡았다
    fs.writeFileSync(잠금, JSON.stringify({ pid: 죽은PID, token: '낡은' }));
    낡게(잠금, 11);
    const 원래열기 = fs.openSync;
    fs.openSync = function (p, flag, ...나머) {
      if (p === 회수 && flag === 'wx') {
        fs.openSync = 원래열기;
        fs.rmSync(잠금);
        fs.writeFileSync(잠금, JSON.stringify({ pid: 2, token: '새-주인' })); // 방금 잡힌 새 잠금(mtime 지금)
      }
      return 원래열기.call(this, p, flag, ...나머);
    };
    let 결과;
    try { 결과 = 레이더.알림잠그기(폴더); } finally { fs.openSync = 원래열기; }
    assert.equal(결과, null);
    assert.equal(토큰(), '새-주인', '새 잠금은 그대로');
    assert.ok(!fs.existsSync(회수), '회수 잠금은 푼다');

    // ③ 다른 실행이 회수 중(회수 잠금이 살아 있음)이면 낡은 잠금도 건드리지 않는다
    fs.writeFileSync(잠금, JSON.stringify({ pid: 죽은PID, token: '낡은' }));
    낡게(잠금, 11);
    fs.writeFileSync(회수, JSON.stringify({ pid: 죽은PID, token: '회수중' }));
    assert.equal(레이더.알림잠그기(폴더), null);
    assert.equal(토큰(), '낡은');
    assert.ok(fs.existsSync(회수));
    // ④ 회수 잠금이 30초 넘게 낡았으면(회수하다 죽음) 한 번 치우고 회수한다
    const t = new Date(Date.now() - 40e3); fs.utimesSync(회수, t, t);
    const 회수풀기 = 레이더.알림잠그기(폴더);
    assert.equal(typeof 회수풀기, 'function');
    assert.notEqual(토큰(), '낡은');
    assert.ok(!fs.existsSync(회수));
    회수풀기();
    assert.ok(!fs.existsSync(잠금));
  } finally { 지우기(폴더); }
});

test('r2 GA8: 구움 칸 없는 옛 알림보냄.json이 있어도 실제 구운 실행은 완료 알림을 다시 보내고 구움: true를 남긴다', async () => {
  await 판에서(async ({ 바탕, 답 }) => {
    const 좋은 = path.join(답, '좋은.txt');
    fs.writeFileSync(좋은, 좋은답());
    const 편 = 편14(바탕);
    fs.mkdirSync(편, { recursive: true });
    fs.writeFileSync(path.join(편, '알림보냄.json'), JSON.stringify({ 때: '2026-12-13T12:00:00Z', 호수: 1, note: '' }));
    const 글들 = [];
    const 딸린 = { 보내기: (f) => { 글들.push(fs.readFileSync(f, 'utf8')); return { ok: true }; }, 굽개: () => ({ status: 0, stdout: '', stderr: '' }) };
    let r = await 조용히(() => 레이더.main(['전부', '--날짜', '2026-12-13', '--알림', '--답', 좋은], 딸린));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    assert.equal(끝요약(r).알림, '보냄');
    assert.equal(JSON.parse(fs.readFileSync(path.join(편, '알림보냄.json'), 'utf8')).구움, true);
    assert.match(글들[0], /8장 검사 통과/);
    r = await 조용히(() => 레이더.main(['전부', '--날짜', '2026-12-13', '--알림'], 딸린));
    assert.equal(끝요약(r).알림, '이미 보냄');
    assert.equal(글들.length, 1);
  });
});

test('r2 GA9: 작업 폴더의 원천묶음 캐시가 대상 주간 · 일수와 다르면 쓰지 않고 다시 모은다', async () => {
  await 판에서(async ({ 공 }) => {
    const 카드 = path.join(공, '.tmp', '라디오소재', '2026-12-10', '서버_content-radio.json');
    fs.mkdirSync(path.dirname(카드), { recursive: true });
    fs.writeFileSync(카드, JSON.stringify({ answer: { cards: [{ title: '대상 주간 새 항목', url: 'https://example.org/new' }] } }));
    const 캐시파일 = path.join(공, '.tmp', '주간AI레이더', '2026-12-14', '원천묶음.json');
    fs.mkdirSync(path.dirname(캐시파일), { recursive: true });
    const 캐시 = (시작, 끝, 일수, 제목) => ({ schema: 'synk-weekly-ai-radar-sources/v1', 기준일: 끝, 일수, 범위: { 시작, 끝 }, 원천수: { 라디오소재: 1, 오픈소스조사: 0, 수요스캔: 0 }, 읽은항목: 1, 합친수: 0, 항목수: 1,
      항목: [{ 제목, 주소: 'https://example.org/cache', 요약: '', 사실: [], 곳: ['라디오소재'], 날짜: 끝 }] });
    // 12월 8~14일(실행일 기준으로 잘못 모은) 낡은 캐시
    fs.writeFileSync(캐시파일, JSON.stringify(캐시('2026-12-08', '2026-12-14', 7, '낡은 캐시 항목')));
    let r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-14', '--지시문만']));
    assert.equal(r.값, 0);
    let 지시문 = r.찍은.join('\n');
    assert.match(지시문, /- 기간: 2026-12-07 ~ 2026-12-13/);
    assert.ok(지시문.includes('대상 주간 새 항목') && !지시문.includes('낡은 캐시 항목'));
    // 끝날은 맞아도 일수가 다르면 다시 모은다
    fs.writeFileSync(캐시파일, JSON.stringify(캐시('2026-12-11', '2026-12-13', 3, '일수 다른 캐시')));
    r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-14', '--지시문만']));
    assert.ok(!r.찍은.join('\n').includes('일수 다른 캐시'));
    // 기간 · 일수가 맞는 캐시는 그대로 쓴다
    fs.writeFileSync(캐시파일, JSON.stringify(캐시('2026-12-07', '2026-12-13', 7, '맞는 캐시 항목')));
    r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-14', '--지시문만']));
    지시문 = r.찍은.join('\n');
    assert.ok(지시문.includes('맞는 캐시 항목') && !지시문.includes('대상 주간 새 항목'));
  });
});

test('r2 GA10: 발행일만 맞고 확인일 · 7번 장 머리 · 주차가 다른 정본은 거부하고, 12월 13일 생성본은 14일에도 다시 쓴다', async () => {
  await 판에서(async ({ 바탕 }) => {
    const 편 = 편14(바탕), 파일 = path.join(편, '데이터.json');
    fs.mkdirSync(편, { recursive: true });
    const 안부름 = async () => { throw new Error('불렀다'); };
    const 정상 = () => { const d = 일호(); 레이더.메타맞추기(d, 레이더.회차('2026-12-13'), 1); return d; };
    const 돌려 = () => 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-14'], { 부르기: 안부름 }));
    for (const [이름, 고치기] of [
      ['checkedDate 12월 8일', (d) => { d.checkedDate = '2026.12.08'; }],
      ['thisWeekHeading 12월 8일', (d) => { d.weeklyCheck.thisWeekHeading = '이번 주 주목 (12월 8일 ~ 14일)'; }],
      ['weekCode W1', (d) => { d.weekCode = '2026.12 W1'; }],
      ['weekLabel 1주차', (d) => { d.weekLabel = '2026년 12월 1주차'; }],
    ]) {
      const d = 정상(); 고치기(d);
      assert.equal(d.publishDate, '2026-12-14');
      const 본문 = JSON.stringify(d, null, 2);
      fs.writeFileSync(파일, 본문);
      const r = await 돌려();
      assert.equal(r.값, 1, 이름);
      assert.equal(끝요약(r).결과, '꼴 아님', 이름);
      assert.equal(fs.readFileSync(파일, 'utf8'), 본문, `${이름}: 덮지 않는다`);
    }
    // 정상 일요일(12-13) 생성본은 월요일(12-14) 보충 실행에서도 그대로 쓴다
    fs.writeFileSync(파일, JSON.stringify(정상(), null, 2));
    const r = await 돌려();
    assert.equal(r.값, 0, r.찍은.join('\n'));
    assert.match(끝요약(r).한줄, /이미 있다/);
  });
});

test('r2 GA12: 키캡 · 변형 선택자 · 태그 이모지도 막고, 순수 화살표와 ©®™는 지난다', () => {
  for (const 글 of ['한국 1️⃣ 공개', '#️⃣', '#⃣', '1⃣', '하트 ❤️', '별️', '\u{E0067}\u{E0062}']) assert.deepEqual(틀.금칙찾기(글), ['이모지'], JSON.stringify(글));
  for (const 글 of ['PNG → SVG', '← 앞 장', '©®™', 'BEN3™ ©2026 ®', '1위 #2']) assert.deepEqual(틀.금칙찾기(글), [], 글);
  const v = 바꿈((d) => { d.detailSlides[0].models[0].summary = '한국 1️⃣ 공개 모델'; });
  assert.equal(v.ok, false);
  assert.ok(v.오류.some((e) => e.startsWith('detailSlides[0].models[0].summary') && e.includes('이모지')));
});


/* ── GPT 3차 재검수 r3 GA1~GA15 + Fable 5.2 설계 검토 회귀(2026-12-08) ─────────────── */

const 성공굽개 = () => ({ status: 0, stdout: '', stderr: '' });
/** out을 실제로 만드는 흉내 굽개 — 판 이름을 시트에 적는다. */
const out굽개 = (판, 덧 = () => {}) => (h, 임시out) => {
  fs.mkdirSync(임시out, { recursive: true });
  fs.writeFileSync(path.join(임시out, '검사.json'), JSON.stringify({ 원고: h, ok: true, 판 }));
  fs.writeFileSync(path.join(임시out, '_시트.png'), 판);
  덧(h, 임시out);
  return { status: 0, stdout: '', stderr: '' };
};
const 잠금잔재 = (d) => fs.readdirSync(d).filter((x) => /\.lock$/.test(x));

test('r3 GA1 · GA8: 굽는 사이 생성본에 문장을 더하면 성공 굽기도 덮지 않고 실패(1), 굽기 전에 고친 생성본은 손본본으로 남긴다', async () => {
  const d = 임시('r3ga1');
  try {
    fs.writeFileSync(path.join(d, '데이터.json'), JSON.stringify(일호()));
    const post = path.join(d, 'post.html'), md = path.join(d, '캡션과전체목록.md');
    let r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: out굽개('첫판') }));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    const 생성 = fs.readFileSync(post, 'utf8');
    assert.ok(틀.생성본인가(생성) && 틀.생성본인가(fs.readFileSync(md, 'utf8')), '자기 해시 주석이 달린다');
    assert.match(생성, /\n<!-- synk-radar-sha256:[0-9a-f]{64} -->\n$/);
    assert.deepEqual(fs.readdirSync(d).filter((x) => x.includes('손본본')), []);
    // ① 굽는 도중 사람이 생성 표식이 남은 post.html에 문장을 더해 저장
    const 더한 = 생성.replace('</body>', '<p>사람이 굽는 사이 더한 문장</p>\n</body>');
    assert.ok(더한.includes(틀.만든표식) && !틀.생성본인가(더한));
    r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: out굽개('둘째판', () => fs.writeFileSync(post, 더한)) }));
    assert.equal(r.값, 1);
    assert.equal(끝요약(r).결과, '실패');
    assert.equal(끝요약(r).까닭, '굽는 사이 원고가 바뀌어 덮어쓰지 않았다 — 확인 후 다시 굽는다');
    assert.equal(fs.readFileSync(post, 'utf8'), 더한, '편집본 그대로');
    assert.equal(fs.readFileSync(path.join(d, 'out', '_시트.png'), 'utf8'), '첫판', 'out도 그대로');
    assert.deepEqual(임시잔재(d), []);
    assert.deepEqual(잠금잔재(d), []);
    // 캡션 쪽이 바뀌어도 같다
    const 캡션 = `${fs.readFileSync(md, 'utf8')}손으로 더한 줄\n`;
    r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: out굽개('셋째판', () => fs.writeFileSync(md, 캡션)) }));
    assert.equal(r.값, 1);
    assert.equal(fs.readFileSync(md, 'utf8'), 캡션);
    // ② 굽기 전에 이미 고쳐 둔 생성본(표식 · 해시 줄이 남은 채)은 성공 굽기에서 손본본으로 남긴 뒤 새로 쓴다
    r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: out굽개('넷째판') }));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    assert.equal(fs.readFileSync(path.join(d, 'post.손본본.html'), 'utf8'), 더한);
    assert.equal(fs.readFileSync(path.join(d, '캡션과전체목록.손본본.md'), 'utf8'), 캡션);
    assert.deepEqual(끝요약(r).손본본.map((x) => path.basename(x)).sort(), ['post.손본본.html', '캡션과전체목록.손본본.md'].sort());
    assert.ok(틀.생성본인가(fs.readFileSync(post, 'utf8')));
    assert.equal(fs.readFileSync(path.join(d, 'out', '_시트.png'), 'utf8'), '넷째판');
    // ③ 그대로 한 번 더 구우면 자기 해시가 맞아 손본본이 늘지 않는다
    const 전 = fs.readdirSync(d).sort();
    r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: out굽개('다섯째판') }));
    assert.equal(r.값, 0);
    assert.equal(끝요약(r).손본본, undefined);
    assert.deepEqual(fs.readdirSync(d).sort(), 전);
  } finally { 지우기(d); }
});

test('r3 GA2 · GA11: 굽기.lock이 잡혀 있으면 이미 굽는 중(1)으로 막고, 원고 쓰기가 터지면 원고와 out을 모두 되돌린다', async () => {
  const d = 임시('r3ga2');
  const 원래 = fs.renameSync;
  try {
    fs.writeFileSync(path.join(d, '데이터.json'), JSON.stringify(일호()));
    const post = path.join(d, 'post.html'), md = path.join(d, '캡션과전체목록.md'), 잠금 = path.join(d, '굽기.lock');
    fs.mkdirSync(path.join(d, 'out'));
    fs.writeFileSync(path.join(d, 'out', '_시트.png'), '옛판');
    // ① 다른 실행(B)이 굽는 중
    fs.writeFileSync(잠금, JSON.stringify({ pid: process.ppid, token: '굽는-B', 때: new Date().toISOString() }));
    let 불림 = 0;
    for (const 덧 of [[], ['--건너뜀굽기']]) {
      const r = await 조용히(() => 레이더.main(['굽기', d, ...덧], { 굽개: out굽개('A판', () => { 불림 += 1; }) }));
      assert.equal(r.값, 1);
      assert.deepEqual([끝요약(r).결과, 끝요약(r).까닭], ['실패', '이미 굽는 중']);
    }
    assert.equal(불림, 0);
    assert.equal(fs.readFileSync(path.join(d, 'out', '_시트.png'), 'utf8'), '옛판', '기존 out 무손상');
    assert.ok(!fs.existsSync(post));
    assert.equal(JSON.parse(fs.readFileSync(잠금, 'utf8')).token, '굽는-B', '남의 잠금은 그대로');
    // ② 20분 넘은 잠금(15분 굽기 시간 넘김)이라도 주인이 살아 있으면 회수하지 않고(r4 GA2), 죽은 PID면 회수하고 굽는다
    const 옛 = new Date(Date.now() - 21 * 60e3);
    fs.utimesSync(잠금, 옛, 옛);
    assert.equal((await 조용히(() => 레이더.main(['굽기', d], { 굽개: out굽개('A판') }))).값, 1);
    assert.equal(JSON.parse(fs.readFileSync(잠금, 'utf8')).token, '굽는-B');
    fs.writeFileSync(잠금, JSON.stringify({ pid: 죽은PID, token: '죽은-B', 때: new Date().toISOString() }));
    fs.utimesSync(잠금, 옛, 옛);
    let r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: out굽개('새판') }));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    assert.equal(fs.readFileSync(path.join(d, 'out', '_시트.png'), 'utf8'), '새판');
    const 검사 = JSON.parse(fs.readFileSync(path.join(d, 'out', '검사.json'), 'utf8'));
    assert.equal(검사.원고, post);
    assert.deepEqual(검사.원고해시, { html: 틀.본문해시(fs.readFileSync(post, 'utf8')), md: 틀.본문해시(fs.readFileSync(md, 'utf8')) });
    assert.deepEqual(잠금잔재(d), []);
    // ③ out을 들인 뒤 캡션 원자 쓰기가 터지면 post.html · 캡션 · out 모두 굽기 전으로
    const 전post = fs.readFileSync(post), 전md = fs.readFileSync(md);
    fs.renameSync = function (a, b) { if (b === md) throw Object.assign(new Error('EIO: 캡션 쓰다 터짐'), { code: 'EIO' }); return 원래.call(this, a, b); };
    try {
      await assert.rejects(조용히(() => 레이더.main(['굽기', d], { 굽개: out굽개('터진판') })), /캡션 쓰다 터짐/);
    } finally { fs.renameSync = 원래; }
    assert.ok(fs.readFileSync(post).equals(전post), 'post.html 되돌림');
    assert.ok(fs.readFileSync(md).equals(전md), '캡션 되돌림');
    assert.equal(fs.readFileSync(path.join(d, 'out', '_시트.png'), 'utf8'), '새판', 'out 되돌림');
    assert.deepEqual(임시잔재(d), []);
    assert.deepEqual(잠금잔재(d), []);
    assert.deepEqual(fs.readdirSync(d).filter((x) => x.endsWith('.tmp')), []);
    // 처음 굽는 편(원고 · out 없음)에서 터지면 만든 것을 모두 치운다
    const e = 임시('r3ga2b');
    try {
      fs.writeFileSync(path.join(e, '데이터.json'), JSON.stringify(일호()));
      const emd = path.join(e, '캡션과전체목록.md');
      fs.renameSync = function (a, b) { if (b === emd) throw Object.assign(new Error('EIO: 첫 캡션'), { code: 'EIO' }); return 원래.call(this, a, b); };
      try { await assert.rejects(조용히(() => 레이더.main(['굽기', e], { 굽개: out굽개('첫판') })), /첫 캡션/); } finally { fs.renameSync = 원래; }
      assert.deepEqual(fs.readdirSync(e), ['데이터.json']);
    } finally { 지우기(e); }
  } finally { fs.renameSync = 원래; 지우기(d); }
});

test('r3 GA3 · GA9 · GA14: 일반 제목 카드의 사실은 다른 모델 · 다른 주소로 건너가지 않고, 완전 중복만 합친다', () => {
  const A = 'https://ai.example.com/blog/launch', B = 'https://b.example/news/next';
  // ① 같은 주소의 Model A → 요약에 Mini가 적힌 「새 모델 공개」 → Model A Mini
  let 묶음 = 카드로모으기('r3ga3a', [
    { title: 'Model A', officialUrl: A, summary: 'Model A 본체', facts: [] },
    { title: '새 모델 공개', officialUrl: A, summary: 'Model A Mini 소형판', facts: [{ name: '라이선스', value: 'Apache-2.0' }] },
    { title: 'Model A Mini', officialUrl: A, summary: '', facts: [] },
  ]);
  assert.ok(!묶음.항목.find((x) => x.제목 === 'Model A').사실.some((s) => /Apache/.test(s)), 'Mini 사실이 Model A에 붙지 않는다');
  assert.equal(묶음.항목수, 3);
  // 같은 발표 주소의 요약이 다른 두 일반 제목 카드는 따로
  묶음 = 카드로모으기('r3ga3a2', [
    { title: '새 모델 공개', officialUrl: A, summary: 'Model A Mini 소형판', facts: [{ name: '라이선스', value: 'Apache-2.0' }] },
    { title: '새 모델 공개', officialUrl: A, summary: 'Model A 본체', facts: [{ name: '라이선스', value: 'MIT' }] },
  ]);
  assert.equal(묶음.항목수, 2);
  assert.equal(묶음.합친수, 0);
  // ② B와 A의 「차세대 AI 모델 공개」 → A의 Model A → A의 「차세대 AI 모델 공개 (Apache-2.0)」(순서를 뒤집어도 같다)
  const 카드들 = [
    { title: '차세대 AI 모델 공개', officialUrl: B, summary: 'B 발표', facts: [] },
    { title: '차세대 AI 모델 공개', officialUrl: A, summary: 'A 발표', facts: [] },
    { title: 'Model A', officialUrl: A, facts: [] },
    { title: '차세대 AI 모델 공개 (Apache-2.0)', officialUrl: A, facts: [{ name: '라이선스', value: 'Apache-2.0' }] },
  ];
  for (const 판 of [카드들, [...카드들].reverse()]) {
    묶음 = 카드로모으기('r3ga9', 판);
    const Bs = 묶음.항목.filter((x) => x.주소 === B);
    assert.equal(Bs.length, 1);
    assert.ok(!Bs[0].사실.some((s) => /Apache/.test(s)), 'A 사실이 B에 붙지 않는다');
    assert.ok(!묶음.항목.find((x) => x.제목 === 'Model A').사실.some((s) => /Apache/.test(s)));
    assert.equal(묶음.항목수, 4);
  }
  assert.equal(레이더.일반제목('차세대ai모델공개'), true);
  for (const kt of ['최신ai도구소식', '신규모델출시', '새ai업데이트', 'ai뉴스', '모델발표']) assert.equal(레이더.일반제목(kt), true, kt);
  // 모호한 고유 제목(두 주소에 나옴)은 주소 없는 카드가 어느 쪽에도 붙지 않는다
  묶음 = 카드로모으기('r3ga9b', [
    { title: 'Nova', officialUrl: A, facts: [] },
    { title: 'Nova', officialUrl: B, facts: [] },
    { title: 'Nova', summary: '주소 없음', facts: [{ name: '라이선스', value: 'MIT' }] },
  ]);
  assert.equal(묶음.항목수, 3);
  assert.ok(묶음.항목.filter((x) => x.주소).every((x) => !x.사실.length));
  // ③ 같은 주소 + 같은 제목 + 같은 요약은 수집기 두 곳의 완전 중복 — 합친다. 빈 요약 일반 제목 카드는 따로 둔다(r4 GA8 · GA14)
  묶음 = 카드로모으기('r3ga3c', [
    { title: '새 모델 공개', officialUrl: A, summary: '같은 글', facts: [{ name: '라이선스', value: 'MIT' }] },
    { title: '새 모델 공개', officialUrl: `${A}/`, summary: '같은 글', facts: [{ name: '반응', value: '조회 1천' }] },
    { title: '새 모델 공개', officialUrl: A, summary: '', facts: [] },
    { title: 'Model Z', officialUrl: B, summary: '', facts: [] },
    { title: 'Model Z', officialUrl: B, summary: 'Z 요약', facts: [{ name: '라이선스', value: 'MIT' }] },
  ]);
  assert.equal(묶음.항목수, 3);
  assert.equal(묶음.합친수, 2);
  assert.deepEqual(묶음.항목.find((x) => x.제목 === '새 모델 공개').사실.sort(), ['라이선스: MIT', '반응: 조회 1천']);
  // ④ Gemini 3과 Gemini 3.5 공개는 같은 주소여도 다른 모델
  묶음 = 카드로모으기('r3ga14', [
    { title: 'Gemini 3', officialUrl: A, facts: [] },
    { title: 'Gemini 3.5 공개', officialUrl: A, facts: [{ name: '라이선스', value: '상용' }] },
  ]);
  assert.equal(묶음.항목수, 2);
  assert.ok(!묶음.항목.find((x) => x.제목 === 'Gemini 3').사실.length);
  assert.equal(레이더.제목같은모델('gemini3', 'gemini35공개'), false);
  // 주소 없는 고유 제목 카드는 나중에 온 공식 주소 카드와 합친다(그 제목의 주소가 하나뿐일 때)
  묶음 = 카드로모으기('r3ga3d', [
    { title: 'Solo Engine', summary: '주소 없이 먼저', facts: [] },
    { title: 'Solo Engine', officialUrl: B, facts: [{ name: '라이선스', value: 'MIT' }] },
  ]);
  assert.equal(묶음.항목수, 1);
  assert.equal(묶음.항목[0].주소, B);
});

test('r3 GA4: wx 폴백이 쓰다 터져도 그사이 다른 실행이 바꿔 넣은 정본(다른 ino)은 지우지 않는다', () => {
  const d = 임시('r3ga4');
  const 원래 = { linkSync: fs.linkSync, writeSync: fs.writeSync };
  try {
    const f = path.join(d, '데이터.json');
    fs.linkSync = () => { throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); };
    fs.writeSync = () => {
      // B가 --다시로 원자 교체(임시 파일 → rename)한 뒤 A의 쓰기가 ENOSPC로 터진다
      const 임시파일 = `${f}.B.tmp`;
      fs.writeFileSync(임시파일, 'B가 쓴 정본');
      fs.renameSync(임시파일, f);
      throw Object.assign(new Error('ENOSPC: 가득'), { code: 'ENOSPC' });
    };
    assert.throws(() => 레이더.배타쓰기(f, 'A 본문'), /ENOSPC/);
    Object.assign(fs, 원래);
    assert.equal(fs.readFileSync(f, 'utf8'), 'B가 쓴 정본', 'B의 정본은 그대로');
    assert.deepEqual(fs.readdirSync(d), ['데이터.json']);
  } finally { Object.assign(fs, 원래); 지우기(d); }
});

test('r3 GA5 · GA10: 구움: true 표식이 있으면 알림.lock이 잡혀 있어도 「이미 보냄」(0)', async () => {
  await 판에서(async ({ 바탕, 답 }) => {
    const 좋은 = path.join(답, '좋은.txt');
    fs.writeFileSync(좋은, 좋은답());
    const 편 = 편14(바탕);
    fs.mkdirSync(편, { recursive: true });
    fs.writeFileSync(path.join(편, '알림보냄.json'), JSON.stringify({ 때: 'x', 호수: 1, 구움: true }));
    fs.writeFileSync(path.join(편, '알림.lock'), JSON.stringify({ pid: process.ppid, token: '남' }));
    const 딸린 = { 보내기: () => { throw new Error('보내면 안 된다'); }, 굽개: 성공굽개 };
    const r = await 조용히(() => 레이더.main(['전부', '--날짜', '2026-12-13', '--알림', '--답', 좋은], 딸린));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    assert.equal(끝요약(r).알림, '이미 보냄');
    assert.equal(JSON.parse(fs.readFileSync(path.join(편, '알림.lock'), 'utf8')).token, '남');
    assert.equal(레이더.알리기(일호(), 편, { 보내기: 딸린.보내기, 구움: false }), '이미 보냄');
  });
});

test('r3 GA6: 살아 있는 다른 PID의 회수 잠금은 30초가 지나도 지우지 않고, 죽은 PID면 회수한다', () => {
  const 폴더 = 임시('r3ga6');
  const 잠금 = path.join(폴더, '알림.lock'), 회수 = path.join(폴더, '알림.reclaim.lock');
  const 낡게 = (f, ms) => { const t = new Date(Date.now() - ms); fs.utimesSync(f, t, t); };
  try {
    assert.equal(레이더.살아있는PID(process.pid), true);
    assert.equal(레이더.살아있는PID(죽은PID), false);
    assert.equal(레이더.살아있는PID(0), false);
    assert.equal(레이더.살아있는PID('12'), false);
    fs.writeFileSync(잠금, JSON.stringify({ pid: 죽은PID, token: '낡은' }));
    낡게(잠금, 11 * 60e3);
    fs.writeFileSync(회수, JSON.stringify({ pid: process.ppid, token: '살아있는-회수' }));
    낡게(회수, 5 * 60e3);
    assert.equal(레이더.알림잠그기(폴더), null);
    assert.equal(JSON.parse(fs.readFileSync(회수, 'utf8')).token, '살아있는-회수', '살아 있는 회수 잠금은 그대로');
    assert.equal(JSON.parse(fs.readFileSync(잠금, 'utf8')).token, '낡은');
    fs.writeFileSync(회수, JSON.stringify({ pid: 죽은PID, token: '죽은-회수' }));
    낡게(회수, 5 * 60e3);
    const 풀기 = 레이더.알림잠그기(폴더);
    assert.equal(typeof 풀기, 'function');
    assert.ok(!fs.existsSync(회수));
    풀기();
    assert.ok(!fs.existsSync(잠금));
  } finally { 지우기(폴더); }
});

test('r3 GA7: 굽기 성공 출력의 시트 · PDF 경로는 .굽기임시-* 가 아니라 실제 편/out 경로로 보인다', async () => {
  const d = 임시('r3ga7');
  try {
    fs.writeFileSync(path.join(d, '데이터.json'), JSON.stringify(일호()));
    const 굽개 = (h, 임시out) => {
      fs.mkdirSync(임시out, { recursive: true });
      const 시트 = path.join(임시out, '_시트.png'), pdf = path.join(임시out, '링크드인_문서.pdf');
      return { status: 0, stdout: `시트: ${시트}\nPDF: ${pdf.split(path.sep).join('/')}\n${JSON.stringify({ 시트 })}\n`, stderr: '' };
    };
    const 원래 = process.stdout.write;
    let 출력 = '';
    process.stdout.write = (s) => { 출력 += String(s); return true; };
    let r;
    try { r = await 조용히(() => 레이더.main(['굽기', d], { 굽개 })); } finally { process.stdout.write = 원래; }
    assert.equal(r.값, 0, r.찍은.join('\n'));
    assert.ok(!출력.includes('.굽기임시-'), 출력);
    assert.ok(출력.includes(`시트: ${path.join(d, 'out', '_시트.png')}`), 출력);
    assert.ok(출력.includes(`PDF: ${path.join(d, 'out', '링크드인_문서.pdf').split(path.sep).join('/')}`), 출력);
    const 줄 = 출력.split('\n').find((l) => l.trim().startsWith('{'));
    assert.equal(JSON.parse(줄).시트, path.join(d, 'out', '_시트.png'), 'JSON 이중 역슬래시도 맞게 지운다');
  } finally { 지우기(d); }
});

test('r3 GA12: 시작일이 어긋난 원천묶음 캐시(12월 8~13일 · 일수 7)는 거르고 12월 7~13일로 다시 모은다', async () => {
  await 판에서(async ({ 공 }) => {
    const 카드 = path.join(공, '.tmp', '라디오소재', '2026-12-07', '서버_content-radio.json');
    fs.mkdirSync(path.dirname(카드), { recursive: true });
    fs.writeFileSync(카드, JSON.stringify({ answer: { cards: [{ title: '12월 7일 첫날 항목', url: 'https://example.org/d7' }] } }));
    const 캐시파일 = path.join(공, '.tmp', '주간AI레이더', '2026-12-14', '원천묶음.json');
    fs.mkdirSync(path.dirname(캐시파일), { recursive: true });
    fs.writeFileSync(캐시파일, JSON.stringify({ schema: 'synk-weekly-ai-radar-sources/v1', 기준일: '2026-12-13', 일수: 7, 범위: { 시작: '2026-12-08', 끝: '2026-12-13' },
      원천수: { 라디오소재: 1, 오픈소스조사: 0, 수요스캔: 0 }, 읽은항목: 1, 합친수: 0, 항목수: 1, 항목: [{ 제목: '어긋난 캐시 항목', 주소: '', 요약: '', 사실: [], 곳: ['라디오소재'], 날짜: '2026-12-08' }] }));
    const r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13', '--지시문만']));
    assert.equal(r.값, 0);
    const 지시문 = r.찍은.join('\n');
    assert.match(지시문, /- 기간: 2026-12-07 ~ 2026-12-13/);
    assert.ok(지시문.includes('12월 7일 첫날 항목') && !지시문.includes('어긋난 캐시 항목'));
  });
});

test('r3 GA13: 호수 · 확인일이 이번 회차와 다른 정본은 다시 쓰지 않고, 구웠거나 알린 편만 제 호수를 지킨다', async () => {
  await 판에서(async ({ 바탕 }) => {
    const 일호편 = path.join(바탕, 'synkbrief_주간AI레이더_20261208');
    fs.mkdirSync(일호편, { recursive: true });
    fs.writeFileSync(path.join(일호편, '데이터.json'), JSON.stringify({ issue: 1 }));
    const 편 = 편14(바탕), 파일 = path.join(편, '데이터.json');
    fs.mkdirSync(편, { recursive: true });
    const 안부름 = async () => { throw new Error('불렀다'); };
    const 판 = (호수, 날짜 = '2026-12-13') => { const d = 일호(); 레이더.메타맞추기(d, 레이더.회차(날짜), 호수); return JSON.stringify(d, null, 2); };
    // 기대 호수 2인데 9호 정본(--출력 · 기본 자리 모두)
    fs.writeFileSync(파일, 판(9));
    assert.equal(레이더.다음호수('2026-12-14', 바탕), 2, '초안만 있는 편의 호수는 믿지 않는다');
    for (const 덧 of [[], ['--출력', 편]]) {
      const r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13', ...덧], { 부르기: 안부름 }));
      assert.equal(r.값, 1, 덧.join(' '));
      assert.equal(끝요약(r).결과, '꼴 아님');
      assert.equal(fs.readFileSync(파일, 'utf8'), 판(9), '덮지 않는다');
    }
    // 2호면 그대로 쓴다
    fs.writeFileSync(파일, 판(2));
    let r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13', '--출력', 편], { 부르기: 안부름 }));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    // 일요일(12-13) 실행은 미래인 월요일(12.14) 확인일을 거부, 월요일(12-14) 실행은 12.13 · 12.14 모두 받는다
    fs.writeFileSync(파일, 판(2, '2026-12-14'));
    r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13'], { 부르기: 안부름 }));
    assert.equal(r.값, 1, '일요일 실행에 월요일 확인일');
    r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-14'], { 부르기: 안부름 }));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    fs.writeFileSync(파일, 판(2, '2026-12-13'));
    r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-14'], { 부르기: 안부름 }));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    // 이미 구운(out/검사.json) · 알린(알림보냄.json) 편은 표식에 적힌 확정 호수를 지킨다(r4 GA13: 데이터.json의 issue가 아니라 표식의 호수)
    fs.writeFileSync(파일, 판(9));
    fs.mkdirSync(path.join(편, 'out'));
    fs.writeFileSync(path.join(편, 'out', '검사.json'), '{}');
    assert.equal(레이더.다음호수('2026-12-14', 바탕), 2, '호수 칸 없는 옛 검사.json은 데이터.json의 9를 믿지 않는다');
    fs.writeFileSync(path.join(편, 'out', '검사.json'), JSON.stringify({ 호수: 2 }));
    assert.equal(레이더.다음호수('2026-12-14', 바탕), 2);
    fs.rmSync(path.join(편, 'out'), { recursive: true });
    fs.writeFileSync(path.join(편, '알림보냄.json'), '{}');
    assert.equal(레이더.다음호수('2026-12-14', 바탕), 2, '호수 칸 없는 옛 알림 표식도 같다');
  });
});

test('r3 GA15: 피부색 · 국기 · 키캡 · 변형 선택자 · ZWJ 이모지 시퀀스를 막고, 순수 화살표 · ©®™ · 숫자 · # · *는 지난다', () => {
  for (const 글 of ['한국 🏻 공개', '🇰🇷', '1️⃣', '©️', '™️', '👩‍💻', '😀', '⭐']) assert.deepEqual(틀.금칙찾기(글), ['이모지'], JSON.stringify(글));
  for (const 글 of ['→', 'PNG → SVG', '← 앞 장 ↔ 뒤', '©®™', 'BEN3™ ©2026 ®', '1위 #2 *3', '0123456789', 'Qwen4-35B-A3B']) assert.deepEqual(틀.금칙찾기(글), [], 글);
  const v = 바꿈((d) => { d.detailSlides[0].models[0].summary = '한국 🏻 공개 모델'; });
  assert.equal(v.ok, false);
  assert.ok(v.오류.some((e) => e.startsWith('detailSlides[0].models[0].summary') && e.includes('이모지')));
  assert.deepEqual(틀.검증(일호()).오류, [], '1호는 그대로 통과');
});

/* ── r4 (주간AI레이더_r4_20261208) ─────────────────────────── */

const 원고임시잔재 = (d) => fs.readdirSync(d).filter((x) => /^\.(post|md)\.tmp\.|\.restore\.|\.tmp$/.test(x));

test('r4 GA1 · GA12: 새 원고 임시 쓰기가 ENOSPC로 터지면 out · post.html · 캡션을 1바이트도 건드리지 않고, 바뀌지 않은 원고는 되살리기로 쓰지 않는다', async () => {
  const d = 임시('r4ga1');
  const 원래 = { writeFileSync: fs.writeFileSync, renameSync: fs.renameSync };
  try {
    fs.writeFileSync(path.join(d, '데이터.json'), JSON.stringify(일호()));
    const post = path.join(d, 'post.html'), md = path.join(d, '캡션과전체목록.md');
    let r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: out굽개('첫판') }));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    const 전post = fs.readFileSync(post), 전md = fs.readFileSync(md);
    // ① 새 원고 임시 파일을 쓰다 디스크가 찬다 — out 교체 전이므로 편은 그대로
    for (const 꼴 of [/^\.md\.tmp\./, /^\.post\.tmp\./]) {
      fs.writeFileSync = function (p, ...나머) {
        if (typeof p === 'string' && 꼴.test(path.basename(p))) { 원래.writeFileSync.call(this, p, ''); throw Object.assign(new Error('ENOSPC: 가득'), { code: 'ENOSPC' }); }
        return 원래.writeFileSync.call(this, p, ...나머);
      };
      try {
        await assert.rejects(조용히(() => 레이더.main(['굽기', d], { 굽개: out굽개('터진판') })), /ENOSPC/);
      } finally { fs.writeFileSync = 원래.writeFileSync; }
      assert.ok(fs.readFileSync(post).equals(전post), 'post.html 그대로');
      assert.ok(fs.readFileSync(md).equals(전md), '캡션이 0바이트로 잘리지 않는다');
      assert.equal(fs.readFileSync(path.join(d, 'out', '_시트.png'), 'utf8'), '첫판', 'out 그대로');
      assert.deepEqual(임시잔재(d), []);
      assert.deepEqual(원고임시잔재(d), []);
      assert.deepEqual(잠금잔재(d), []);
    }
    // ② post.html은 바뀌고 캡션 rename이 터지면 post.html만 되살리고, 정본에 직접 쓰기를 하지 않는다
    const 직접쓴 = [];
    fs.writeFileSync = function (p, ...나머) { if (p === md || p === post) 직접쓴.push(p); return 원래.writeFileSync.call(this, p, ...나머); };
    fs.renameSync = function (a, b) { if (b === md) throw Object.assign(new Error('EIO: 캡션 rename'), { code: 'EIO' }); return 원래.renameSync.call(this, a, b); };
    try {
      await assert.rejects(조용히(() => 레이더.main(['굽기', d], { 굽개: out굽개('둘째판') })), /캡션 rename/);
    } finally { Object.assign(fs, 원래); }
    assert.deepEqual(직접쓴, [], '정본에 직접 writeFileSync하지 않는다');
    assert.ok(fs.readFileSync(post).equals(전post));
    assert.ok(fs.readFileSync(md).equals(전md));
    assert.equal(fs.readFileSync(path.join(d, 'out', '_시트.png'), 'utf8'), '첫판');
    assert.deepEqual(원고임시잔재(d), []);
    assert.deepEqual(임시잔재(d), []);
    // ③ 정상 굽기는 임시 파일을 남기지 않는다
    r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: out굽개('셋째판') }));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    assert.deepEqual(fs.readdirSync(d).sort(), ['out', 'post.html', '데이터.json', '캡션과전체목록.md'].sort());
  } finally { Object.assign(fs, 원래); 지우기(d); }
});

test('r4 GA2 · GA7: 알림 · 굽기 잠금은 시간이 지나도 주인 PID가 살아 있으면 회수하지 않고, 죽은 PID · PID 없는 잠금만 회수한다', async () => {
  const 폴더 = 임시('r4ga2');
  const 잠금 = path.join(폴더, '알림.lock'), 회수 = path.join(폴더, '알림.reclaim.lock');
  const 낡게 = (f, 분) => { const t = new Date(Date.now() - 분 * 60e3); fs.utimesSync(f, t, t); };
  const 원래열기 = fs.openSync;
  try {
    for (const pid of [process.pid, process.ppid]) {
      fs.writeFileSync(잠금, JSON.stringify({ pid, token: '살아있는' }));
      낡게(잠금, 60);
      assert.equal(레이더.알림잠그기(폴더), null, `pid ${pid}`);
      assert.equal(JSON.parse(fs.readFileSync(잠금, 'utf8')).token, '살아있는');
      assert.ok(!fs.existsSync(회수));
    }
    // 회수 잠금을 잡는 사이 살아 있는 실행이 (옛 mtime 그대로) 잠금을 다시 쥐었다 — 재확인에서 물러선다
    fs.writeFileSync(잠금, JSON.stringify({ pid: 죽은PID, token: '죽은' }));
    낡게(잠금, 60);
    fs.openSync = function (p, flag, ...나머) {
      if (p === 회수 && flag === 'wx') { fs.openSync = 원래열기; fs.writeFileSync(잠금, JSON.stringify({ pid: process.ppid, token: '되잡음' })); 낡게(잠금, 60); }
      return 원래열기.call(this, p, flag, ...나머);
    };
    try { assert.equal(레이더.알림잠그기(폴더), null); } finally { fs.openSync = 원래열기; }
    assert.equal(JSON.parse(fs.readFileSync(잠금, 'utf8')).token, '되잡음');
    assert.ok(!fs.existsSync(회수), '회수 잠금은 푼다');
    // 죽은 PID · PID 없는 잠금은 회수한다
    for (const 값 of [{ pid: 죽은PID, token: '죽은' }, {}]) {
      fs.writeFileSync(잠금, JSON.stringify(값));
      낡게(잠금, 11);
      const 풀기 = 레이더.알림잠그기(폴더);
      assert.equal(typeof 풀기, 'function', JSON.stringify(값));
      풀기();
      assert.ok(!fs.existsSync(잠금));
    }
  } finally { fs.openSync = 원래열기; 지우기(폴더); }
  // 굽기.lock: 25분 지났어도 살아 있는 주인이면 이미 굽는 중
  const d = 임시('r4ga2b');
  try {
    fs.writeFileSync(path.join(d, '데이터.json'), JSON.stringify(일호()));
    const 굽잠금 = path.join(d, '굽기.lock');
    fs.writeFileSync(굽잠금, JSON.stringify({ pid: process.ppid, token: '오래-굽는-B' }));
    낡게(굽잠금, 25);
    let 불림 = 0;
    const r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: out굽개('A판', () => { 불림 += 1; }) }));
    assert.equal(r.값, 1);
    assert.equal(끝요약(r).까닭, '이미 굽는 중');
    assert.equal(불림, 0);
    assert.equal(JSON.parse(fs.readFileSync(굽잠금, 'utf8')).token, '오래-굽는-B');
  } finally { 지우기(d); }
});

test('r4 GA3: 같은 발표 주소에 다른 모델이 먼저 있어도 무주소 고유 제목과 같은 제목의 공식 주소 카드는 합친다', () => {
  const A = 'https://ai.example.com/blog/launch';
  const 카드들 = [
    { title: 'Alpha Engine', officialUrl: A, summary: 'Alpha 소개', facts: [] },
    { title: 'Beta Engine', summary: '주소 없는 수집', facts: [{ name: '라이선스', value: 'Apache-2.0' }] },
    { title: 'Beta Engine', officialUrl: A, summary: 'Beta 공식', facts: [] },
  ];
  for (const 판 of [카드들, [...카드들].reverse()]) {
    const 묶음 = 카드로모으기('r4ga3', 판);
    assert.equal(묶음.항목수, 2);
    assert.equal(묶음.합친수, 1);
    const 베타 = 묶음.항목.find((x) => x.제목 === 'Beta Engine');
    assert.equal(베타.주소, A);
    assert.ok(베타.사실.some((s) => /Apache/.test(s)));
    assert.ok(!묶음.항목.find((x) => x.제목 === 'Alpha Engine').사실.length, 'Alpha에는 섞이지 않는다');
  }
});

test('r4 GA8 · GA14: 일반 제목은 두 요약이 모두 있고 같을 때만 합치고, 빈 요약 카드는 첫 후보에 붙지 않는다', () => {
  const A = 'https://ai.example.com/blog/launch';
  const 묶음 = 카드로모으기('r4ga8', [
    { title: '새 모델 공개', officialUrl: A, summary: 'Model A 본체', facts: [{ name: '크기', value: '400B' }] },
    { title: '새 모델 공개', officialUrl: A, summary: 'Model A Mini 소형판', facts: [] },
    { title: '새 모델 공개', officialUrl: A, summary: '', facts: [{ name: '라이선스', value: 'Apache-2.0' }] },
    { title: '새 모델 공개', officialUrl: A, summary: 'Model A 본체', facts: [{ name: '반응', value: '조회 1천' }] },
  ]);
  assert.equal(묶음.항목수, 3);
  assert.equal(묶음.합친수, 1, '같은 요약 둘만 합친다');
  const 본체 = 묶음.항목.find((x) => x.요약 === 'Model A 본체');
  assert.deepEqual(본체.사실.sort(), ['반응: 조회 1천', '크기: 400B']);
  assert.ok(!묶음.항목.find((x) => x.요약 === 'Model A Mini 소형판').사실.length);
  const 아파치 = 묶음.항목.filter((x) => x.사실.some((s) => /Apache/.test(s)));
  assert.equal(아파치.length, 1);
  assert.equal(아파치[0].요약, '', '빈 요약 카드는 따로');
});

test('r4 GA11: 잠금을 못 잡은 사이 다른 실행이 구움: true 표식을 썼으면 「이미 보내는 중」이 아니라 「이미 보냄」', () => {
  const 폴더 = 임시('r4ga11');
  const 잠금 = path.join(폴더, '알림.lock'), 표식 = path.join(폴더, '알림보냄.json');
  const 원래열기 = fs.openSync;
  const 안보냄 = () => { throw new Error('보내면 안 된다'); };
  try {
    fs.writeFileSync(잠금, JSON.stringify({ pid: process.ppid, token: '보내는-B' }));
    fs.openSync = function (p, flag, ...나머) {
      if (p === 잠금 && flag === 'wx') { fs.openSync = 원래열기; fs.writeFileSync(표식, JSON.stringify({ 호수: 1, 구움: true })); }
      return 원래열기.call(this, p, flag, ...나머);
    };
    try { assert.equal(레이더.알리기(일호(), 폴더, { 보내기: 안보냄 }), '이미 보냄'); } finally { fs.openSync = 원래열기; }
    assert.equal(JSON.parse(fs.readFileSync(잠금, 'utf8')).token, '보내는-B');
    // 표식이 없으면 그대로 「이미 보내는 중」
    fs.rmSync(표식);
    assert.equal(레이더.알리기(일호(), 폴더, { 보내기: 안보냄 }), '이미 보내는 중');
  } finally { fs.openSync = 원래열기; 지우기(폴더); }
});

test('r4 GA13: 다음호수는 알림보냄.json · out/검사.json에 적힌 확정 호수를 쓰고, 데이터.json의 조작된 issue를 믿지 않는다', async () => {
  await 판에서(async ({ 바탕 }) => {
    const 일호편 = path.join(바탕, 'synkbrief_주간AI레이더_20261208');
    fs.mkdirSync(일호편, { recursive: true });
    fs.writeFileSync(path.join(일호편, '데이터.json'), JSON.stringify({ issue: 1 }));
    const 편 = 편14(바탕), 파일 = path.join(편, '데이터.json');
    fs.mkdirSync(path.join(편, 'out'), { recursive: true });
    const 판 = (호수) => { const d = 일호(); 레이더.메타맞추기(d, 레이더.회차('2026-12-13'), 호수); return JSON.stringify(d, null, 2); };
    const 안부름 = async () => { throw new Error('불렀다'); };
    fs.writeFileSync(파일, 판(9));
    // 알림 표식은 2호인데 정본은 9호 → 기대 호수 2, 9호 정본은 꼴 아님
    fs.writeFileSync(path.join(편, '알림보냄.json'), JSON.stringify({ 때: 'x', 호수: 2, 구움: true }));
    fs.writeFileSync(path.join(편, 'out', '검사.json'), JSON.stringify({ 호수: 7 }));
    assert.equal(레이더.다음호수('2026-12-14', 바탕), 2, '알림 표식이 먼저');
    const r = await 조용히(() => 레이더.main(['초안', '--날짜', '2026-12-13'], { 부르기: 안부름 }));
    assert.equal(r.값, 1);
    assert.equal(끝요약(r).결과, '꼴 아님');
    assert.equal(fs.readFileSync(파일, 'utf8'), 판(9), '덮지 않는다');
    // 알림 표식이 없으면 검사.json의 호수
    fs.rmSync(path.join(편, '알림보냄.json'));
    assert.equal(레이더.다음호수('2026-12-14', 바탕), 7);
    // 호수 칸이 없거나 이상하면 이전 편 최대 + 1
    for (const 값 of [{ 호수: 0 }, { 호수: '9' }, { 호수: 2.5 }, {}]) {
      fs.writeFileSync(path.join(편, 'out', '검사.json'), JSON.stringify(값));
      assert.equal(레이더.다음호수('2026-12-14', 바탕), 2, JSON.stringify(값));
    }
  });
  // 굽기는 검사.json에 data.issue를 호수로 남긴다
  const d = 임시('r4ga13');
  try {
    fs.writeFileSync(path.join(d, '데이터.json'), JSON.stringify(일호()));
    const r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: out굽개('판') }));
    assert.equal(r.값, 0, r.찍은.join('\n'));
    assert.equal(JSON.parse(fs.readFileSync(path.join(d, 'out', '검사.json'), 'utf8')).호수, 1);
  } finally { 지우기(d); }
});

test('r4 GA4: 변경 감지로 멈춘 굽기는 최종 시트 경로를 출력하지 않고, 성공 굽기는 out · 원고 반영이 끝난 뒤에 출력한다', async () => {
  const d = 임시('r4ga4');
  const 원래 = process.stdout.write;
  try {
    fs.writeFileSync(path.join(d, '데이터.json'), JSON.stringify(일호()));
    const post = path.join(d, 'post.html');
    const 굽개 = (덧) => (h, 임시out) => {
      fs.mkdirSync(임시out, { recursive: true });
      fs.writeFileSync(path.join(임시out, '_시트.png'), '판');
      덧();
      return { status: 0, stdout: `시트: ${path.join(임시out, '_시트.png')}\n`, stderr: '' };
    };
    let 출력 = '', 찍을때 = null;
    const 가로채기 = () => {
      출력 = '';
      process.stdout.write = (s) => {
        출력 += String(s);
        if (String(s).includes('시트:')) 찍을때 = { post: fs.existsSync(post), 시트: fs.existsSync(path.join(d, 'out', '_시트.png')) };
        return true;
      };
    };
    // ① 굽는 사이 원고가 바뀜 → 실패(1), 시트 경로를 내지 않는다
    let r;
    가로채기();
    try { r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: 굽개(() => fs.writeFileSync(post, '사람 원고')) })); } finally { process.stdout.write = 원래; }
    assert.equal(r.값, 1);
    assert.equal(끝요약(r).까닭, '굽는 사이 원고가 바뀌어 덮어쓰지 않았다 — 확인 후 다시 굽는다');
    assert.ok(!출력.includes('_시트.png'), 출력);
    assert.equal(찍을때, null);
    // ② 성공 → 반영이 끝난 뒤(post.html · out/_시트.png가 자리에 있을 때) 실제 편 경로를 출력
    fs.rmSync(post);
    가로채기();
    try { r = await 조용히(() => 레이더.main(['굽기', d], { 굽개: 굽개(() => {}) })); } finally { process.stdout.write = 원래; }
    assert.equal(r.값, 0, r.찍은.join('\n'));
    assert.ok(출력.includes(`시트: ${path.join(d, 'out', '_시트.png')}`), 출력);
    assert.deepEqual(찍을때, { post: true, 시트: true });
  } finally { process.stdout.write = 원래; 지우기(d); }
});

test('r4 GA5: 싱할라어처럼 문자 결합에 쓰인 단독 ZWJ는 이모지로 막지 않고, ZWJ 이모지 시퀀스는 그대로 막는다', () => {
  const 싱할라 = 'ශ්‍රී ලංකා AI';
  for (const 글 of [싱할라, '가‍나']) assert.deepEqual(틀.금칙찾기(글), [], JSON.stringify(글));
  for (const 글 of ['👨‍👩‍👧‍👦', '👩‍💻', '🏳️‍🌈', `${싱할라} 👨‍👩‍👧`]) assert.deepEqual(틀.금칙찾기(글), ['이모지'], JSON.stringify(글));
});

// 12-16 유호님 「이것도 전부 옮겨」: 기본 카본은 웹 카본이 먼저 받고, 던지면 agy -p로 한 번 넘긴다. 진짜 웹 · agy는 부르지 않는다.
test('카본부르기: 기본 카본은 웹 카본이 먼저 받고(의뢰 전문은 글 파일, search_web은 Google 검색으로), 던지면 agy -p로 한 번 넘긴다(12-16)', async (t) => {
  const 받은 = [], 줄 = [], 띄움 = [];
  const 알리기 = (s) => 줄.push(s);
  const agy = async (파일, 인자들) => { 띄움.push(인자들); return { code: 0, out: JSON.stringify({ status: 'SUCCESS', response: '{"issue":2}' }), err: '', 초: 5 }; };
  const 웹묻기 = async (r) => { 받은.push(r); return { text: '{"issue":1}', 초: 12, selectedModel: 'gemini-4-carbon-web' }; };
  const r = await 레이더.카본부르기('웹 검색(`search_web`)만 쓴다', { 시간ms: 35 * 60_000, 실행: agy, 웹묻기, 통로: '웹', 알리기 });
  assert.deepEqual(r, { 답글: '{"issue":1}', 초: 12, 모델: 'gemini-4-carbon-web', 통로: '웹' });
  assert.equal(띄움.length, 0, '웹이 받으면 agy를 띄우지 않는다');
  const [q] = 받은;
  assert.deepEqual([q.받을꼴, q.역할, q.답분, q.제한ms], ['json', '기본', 20, 35 * 60_000]);
  assert.deepEqual(q.글자료, [{ 이름: '레이더의뢰', 글: '웹 검색(Google 검색)만 쓴다' }]);
  assert.ok(q.지시.length < 4000 && /Google 검색/.test(q.지시));
  assert.deepEqual(레이더.JSON꺼내기(r.답글), { issue: 1 }, '웹 답(JSON 글)도 예전 해석이 그대로 읽는다');
  // 웹이 던지면 까닭 한 줄을 남기고 예전 agy -p 인자(원래 지시문 그대로)로 한 번
  const 둘째 = await 레이더.카본부르기('웹 검색(`search_web`)만 쓴다', { 시간ms: 35 * 60_000, 실행: agy, 웹묻기: async () => { throw new Error('카본 웹으로 보내지 못했다'); }, 통로: '웹', 알리기 });
  assert.deepEqual(둘째, { 답글: '{"issue":2}', 초: 5, 모델: 'gemini-4-carbon-high' });
  assert.equal(띄움.length, 1);
  assert.deepEqual(띄움[0].slice(0, 4), ['-p', '웹 검색(`search_web`)만 쓴다', '--model', 'gemini-4-carbon-high']);
  assert.ok(줄.some((s) => s.includes('카본 웹 막힘 — 같은 요청을 agy로 한 번 넘긴다(카본 웹으로 보내지 못했다)')), 줄.join('\n'));
  // 다른 모델(--모델), 손 스위치(통로 agy), 실행만 바꿔 끼운 시험은 웹을 부르지 않는다
  const 안씀 = async () => assert.fail('웹을 부르면 안 된다');
  // 이 PC에서는 웹 통로가 기본으로 켜져 있으니, 바꿔 끼우지 않은 진짜 웹 함수를 가로채 부른 횟수를 센다(가드가 망가져도 진짜 웹에 가지 않게)
  const 진짜웹 = t.mock.method(require('../tools/lib/카본웹부르기.js'), '카본웹묻기', async () => { throw new Error('진짜 웹을 불렀다'); });
  await 레이더.카본부르기('의뢰', { 모델: 'gemini-4-neon', 시간ms: 60_000, 실행: agy, 웹묻기: 안씀, 통로: '웹' });
  await 레이더.카본부르기('의뢰', { 시간ms: 60_000, 실행: agy, 웹묻기: 안씀, 통로: 'agy' });
  await 레이더.카본부르기('의뢰', { 시간ms: 60_000, 실행: agy });
  assert.equal(띄움.length, 4);
  assert.equal(진짜웹.mock.callCount(), 0, '실행만 바꿔 끼운 시험은 진짜 웹(카본웹묻기)에 가지 않는다');
});

