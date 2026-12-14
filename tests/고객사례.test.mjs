import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { pulse초안읽기, shift후기묶음읽기, 사례점검, 사례읽기, 짓기, 목록반영, 내리기, 내린쪽인가, 가운뎃점풀기, 동의표기, PUBLIC_DIR, COPY_FILE } from '../tools/고객사례.mjs';
import { renderPublicReviewPackMd } from '../tools/shift-ops/lib/report.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { checkCandidate } = createRequire(import.meta.url)('../tools/lib/사이트방문범위.js');
const SAMPLES = path.join(ROOT, 'docs/마케팅/고객사례/가상예시');
const 문구 = JSON.parse(fs.readFileSync(COPY_FILE, 'utf8'));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), '고객사례-'));
const 실제처럼 = (c) => ({ ...c, 가상: false, id: c.id.replace(/^sample-/, 'case-') });

test('가운뎃점 이름표를 받침에 맞춰 풀어 쓴다', () => {
  assert.equal(가운뎃점풀기('화장품·뷰티'), '화장품과 뷰티');
  assert.equal(가운뎃점풀기('음료·식품'), '음료와 식품');
  assert.equal(가운뎃점풀기('홍길동 · 마케팅 팀장'), '홍길동, 마케팅 팀장');
  assert.equal(가운뎃점풀기('A·B'), 'A, B');
});

test('PULSE 직원 마감 카드의 후기 초안을 사례 뼈대로 옮긴다', () => {
  const draft = ['[화장품·뷰티 고객님 후기 초안]', '처음 걱정: 제품이 어색할까 봐요', '도움이 된 점: 장면을 먼저 봤어요', '달라진 점: 첫 광고를 걸었어요',
    '공개 동의: 업종·익명 공개 동의 (2027-02-20)', '※ 익명 공개 동의예요. 게시 전 본문에 상호나 개인정보가 남지 않았는지 한 번 더 확인해 주세요.'].join('\n');
  const c = pulse초안읽기(draft, { id: 'case-a' });
  assert.equal(c.팀, 'PULSE');
  assert.equal(c.공개범위, 'anonymous');
  assert.equal(c.고객, '화장품과 뷰티 업종 고객');
  assert.equal(c.공개동의일, '2027-02-20');
  assert.equal(c.날짜, '2027-02-20');
  assert.deepEqual(c.고객의말[0].답.map((a) => a.질문), ['처음 걱정', '도움이 된 점', '달라진 점']);
  assert.equal(c.확인.개인정보, '');
  assert.throws(() => pulse초안읽기('비공개 후기예요. 내부 참고로만 보고 외부에 공개하지 마세요.'), /첫 줄/);
  assert.throws(() => pulse초안읽기('[고객님 후기 초안]\n도움이 된 점: 좋았어요\n공개 동의: 비공개(내부 참고용) (2027-02-20)'), /비공개/);
});

test('출강 도구의 공개 후기 묶음을 그대로 읽는다', () => {
  const md = renderPublicReviewPackMd({
    org: 'OO물류', lectureName: '비개발자를 위한 실전 AI 업무 활용', date: '2027-03-02', reviewCount: 3,
    publicReviews: [
      { label: '사무직 (익명)', beforeWorry: '숫자를 지어낼까 봐', outputMade: '견적 비교표', helpfulAction: '' },
      { label: '김하늘 · 팀장', beforeWorry: '', outputMade: '', helpfulAction: '사실 확인 20분' },
    ],
  });
  const c = shift후기묶음읽기(md, { id: 'case-b', 고객: '직원 40명 규모 물류 회사' });
  assert.equal(c.팀, 'ACADEMY');
  assert.equal(c.날짜, '2027-03-02');
  assert.equal(c.공개범위, 'anonymous');
  assert.deepEqual(c.고객의말.map((p) => p.누구), ['사무직 수강생', '김하늘, 팀장']);
  assert.deepEqual(c.고객의말.map((p) => p.공개범위), ['anonymous', 'named'], '수강생마다 고른 공개 범위를 잃지 않는다');
  assert.deepEqual(c.고객의말[0].답, [{ 질문: '처음 걱정', 답: '숫자를 지어낼까 봐' }, { 질문: '직접 만든 결과물', 답: '견적 비교표' }]);
  assert.equal(동의표기(c), '답한 분마다 익명 또는 이름 공개');
  assert.throws(() => shift후기묶음읽기('> **가상 예시** · 실제 수강생의 후기가 아닙니다.\n\n# 공개 가능 후기 묶음: x'), /가상 예시/);
  const md2 = renderPublicReviewPackMd({ org: 'x', lectureName: 'y', date: '2027-03-02', reviewCount: 1,
    publicReviews: [{ label: '기획·마케팅 (익명)', beforeWorry: '어려울까 봐', outputMade: '', helpfulAction: '' }] });
  assert.equal(shift후기묶음읽기(md2, { id: 'case-c' }).고객의말[0].누구, '기획과 마케팅 수강생');
});

test('PULSE 초안의 여러 줄 답은 자르지 않고, 브랜드명 공개는 고객 이름에서 「고객님」을 뗀다', () => {
  const draft = ['[오로라뷰티 고객님 후기 초안]', '처음 걱정: 제품이 어색할까 봐요', '도움이 된 점: 장면을 먼저 봤어요', '특히 손 위치를 미리 고쳤어요', '달라진 점: 첫 광고를 걸었어요',
    '공개 동의: 브랜드명 공개 동의 (2027-02-20)', '※ 브랜드명 공개 동의예요.'].join('\n');
  const c = pulse초안읽기(draft, { id: 'case-d' });
  assert.equal(c.공개범위, 'named');
  assert.equal(c.고객, '오로라뷰티');
  assert.equal(c.고객의말[0].누구, '오로라뷰티 고객님');
  assert.equal(c.고객의말[0].답[1].답, '장면을 먼저 봤어요\n특히 손 위치를 미리 고쳤어요');
  assert.equal(c.고객의말[0].답[2].답, '첫 광고를 걸었어요');
});

test('가상 예시 두 건은 점검을 통과하고 가상이라는 경고만 남긴다', () => {
  const all = 사례읽기([SAMPLES]);
  assert.equal(all.length, 2);
  for (const { 사례 } of all) {
    const r = 사례점검(사례);
    assert.deepEqual(r.오류, [], 사례.id);
    assert.ok(r.경고.some((w) => /가상 예시/.test(w)));
  }
});

test('점검은 출처 없는 숫자, 확인 기록 빈칸, 우리 글의 가운뎃점과 과장어를 막는다', () => {
  const base = 실제처럼(사례읽기([SAMPLES])[0].사례);
  const errs = (patch) => 사례점검({ ...base, ...patch }).오류.join('\n');
  assert.match(errs({ 숫자: [{ 항목: '구매', 전: '0', 후: '12', 출처: '' }] }), /확인한 곳/);
  assert.match(errs({ 확인: { 개인정보: '', 원문대조: 'x' } }), /확인\.개인정보/);
  assert.match(errs({ 제목: '사진 한 장·광고 한 편' }), /가운뎃점/);
  assert.match(errs({ 요약: '최고의 결과입니다.' }), /과장어/);
  assert.match(errs({ 공개범위: 'private' }), /공개범위/);
  assert.match(errs({ 공개일: '2027-02-19' }), /공개 동의일보다/);
  // 고객이 남긴 말에는 가운뎃점이 있어도 받은 그대로 둔다.
  const voice = structuredClone(base.고객의말); voice[0].답[0].답 = '사진·로고만 보냈어요';
  assert.equal(errs({ 고객의말: voice }), '');
  // 답한 분 표기, 숫자의 전과 후, 결과물 이름, 부제는 화면에 나오는 우리 글이다.
  const who = structuredClone(base.고객의말); who[0].누구 = '기획·마케팅 수강생';
  assert.match(errs({ 고객의말: who }), /가운뎃점/);
  assert.match(errs({ 숫자: [{ 항목: '구매', 전: '0', 후: '최고 12명', 출처: '결과 세기' }] }), /과장어/);
  assert.match(errs({ 결과물: [{ 이름: '광고 영상!', 주소: '/x/' }] }), /느낌표/);
  assert.match(errs({ 부제: '화장품 — 광고' }), /줄표/);
  const bad = structuredClone(base.고객의말); bad[0].공개범위 = 'private';
  assert.match(errs({ 고객의말: bad }), /답한 분의 공개범위/);
});

test('사례 폴더의 하위 폴더 사례.json을 읽고, 공개일이 빈 사례는 건너뛴다', () => {
  const dir = tmp();
  const [a, b] = 사례읽기([SAMPLES]).map((x) => 실제처럼(x.사례));
  for (const [c, 공개일] of [[a, a.공개일], [b, '']]) {
    fs.mkdirSync(path.join(dir, c.id));
    fs.writeFileSync(path.join(dir, c.id, '사례.json'), JSON.stringify({ ...c, 공개일 }));
    fs.writeFileSync(path.join(dir, c.id, '원본.json.txt'), 'x');
  }
  const cases = 사례읽기([dir]).map((x) => x.사례);
  assert.equal(cases.length, 2);
  const r = 짓기({ cases, out: tmp(), 문구 });
  assert.deepEqual(r.건너뜀, [b.id]);
  assert.equal(r.written.length, 2);
  assert.throws(() => 짓기({ cases: [{ ...a, 공개일: '' }], out: tmp(), 문구 }), /공개하지 않습니다/);
  assert.throws(() => 짓기({ cases: [a], out: tmp(), 문구: { ...문구, 쪽_밝힘: '직접 모아 올린 것입니다!' } }), /화면 문구/);
});

test('사례가 없거나 가상 예시를 공개 폴더에 지으려 하면 멈춘다', () => {
  const samples = 사례읽기([SAMPLES]).map((x) => x.사례);
  assert.throws(() => 짓기({ cases: [], out: tmp(), 문구 }), /첫 사례가 생기기 전/);
  assert.throws(() => 짓기({ cases: samples, out: PUBLIC_DIR, 시험: true, 문구 }), /가상 예시/);
  assert.throws(() => 짓기({ cases: samples, out: tmp(), 문구 }), /가상 예시/);
});

test('가이드 쪽 틀로 허브와 사례 쪽을 짓고 글을 안전하게 옮긴다', () => {
  const out = tmp();
  const cases = 사례읽기([SAMPLES]).map((x) => x.사례);
  const pi = cases.findIndex((c) => c.팀 === 'PULSE');
  cases[pi] = structuredClone(cases[pi]);
  cases[pi].고객의말[0].답[1].답 = '<script>alert(1)</script> 좋았어요';
  const r = 짓기({ cases, out, 시험: true, 문구 });
  assert.deepEqual(r.written.sort(), ['cases/index.html', 'cases/sample-academy-quote-compare/index.html', 'cases/sample-pulse-beauty-15s/index.html']);
  const page = fs.readFileSync(path.join(out, 'cases/sample-pulse-beauty-15s/index.html'), 'utf8');
  assert.match(page, /<link rel="canonical" href="https:\/\/synk\.im\/cases\/sample-pulse-beauty-15s\/">/);
  assert.doesNotMatch(page, /hreflang="en" href=/);
  assert.match(page, /<link rel="stylesheet" href="\/assets\/v13\/lando\.css/);
  assert.doesNotMatch(page, /<script>alert/);
  assert.match(page, /&lt;script&gt;alert\(1\)&lt;\/script&gt; 좋았어요/);
  assert.match(page, /href="\/en\/" hreflang="en"/);
  assert.match(page, /광고 영상 링크로 들어와 구매한 수/);
  const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(page)[1])['@graph'];
  assert.deepEqual(ld.map((n) => n['@type']), ['Organization', 'Article', 'Review', 'BreadcrumbList']);
  assert.equal(ld[2].itemReviewed.name, '광고 제작 PULSE');
  assert.ok(!('reviewRating' in ld[2]), '별점은 받지 않으므로 싣지 않는다');
  assert.ok(!('review' in ld[1]), '고객 후기는 서비스에 대한 것이라 사례 글(Article)의 리뷰로 걸지 않는다');
  assert.match(page, /업종과 익명 공개 동의를 받아/);
  const aca = fs.readFileSync(path.join(out, 'cases/sample-academy-quote-compare/index.html'), 'utf8');
  assert.match(aca, /직무만 밝히는 익명 공개 동의를 받아/);
  const hub = fs.readFileSync(path.join(out, 'cases/index.html'), 'utf8');
  assert.match(hub, /<link rel="canonical" href="https:\/\/synk\.im\/cases\/">/);
  assert.equal((hub.match(/<a href="\/cases\/[a-z0-9-]+\/"><span class="no">/g) || []).length, 2);
  assert.match(hub, /<p class="sub">광고 제작\(PULSE\), AI 실무 교육\(ACADEMY\) 고객이 남긴/, '허브 소개는 실린 팀만 밝힌다');
  assert.doesNotMatch(hub, /\(LIFE\)|\{팀목록\}/);
  const guide = 'guides/ai-video-ad-cost/index.html';
  const template = fs.readFileSync(path.join(PUBLIC_DIR, guide), 'utf8');
  const eol = template.includes('\r\n') ? '\r\n' : '\n';
  for (const html of [page, hub]) assert.equal(html, html.replace(/\r?\n/g, eol), '줄끝이 틀과 같다');
  for (const html of [page, hub]) assert.doesNotMatch(html.slice(html.indexOf('<main')), /[·—]/, '우리 화면 글에 가운뎃점과 줄표가 없다');
});

test('리눅스와 Windows 모두 LF와 CRLF 틀을 각각 섞임 없이 유지한다', () => {
  const guide = 'guides/ai-video-ad-cost/index.html';
  const template = fs.readFileSync(path.join(PUBLIC_DIR, guide), 'utf8');
  const cases = 사례읽기([SAMPLES]).map(x => x.사례);
  for (const eol of ['\n', '\r\n']) {
    const out = tmp(), publicDir = tmp();
    const file = path.join(publicDir, guide);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, template.replace(/\r?\n/g, eol));
    const r = 짓기({ cases, out, publicDir, 시험: true, 문구 });
    assert.equal(r.written.length, cases.length + 1);
    for (const rel of r.written) {
      const html = fs.readFileSync(path.join(out, rel), 'utf8');
      assert.ok(html.includes(eol));
      assert.equal(html, html.replace(/\r\n?|\n/g, eol), rel);
    }
  }
});

test('목록 반영은 사이트맵, llms.txt, 방문 측정에 한 번씩만 더한다', () => {
  const out = tmp();
  for (const f of ['sitemap.xml', 'llms.txt', 'site-visit-scope.json']) fs.copyFileSync(path.join(PUBLIC_DIR, f), path.join(out, f));
  const cases = 사례읽기([SAMPLES]).map((x) => 실제처럼(x.사례));
  목록반영(out, cases);
  목록반영(out, cases);
  const sm = fs.readFileSync(path.join(out, 'sitemap.xml'), 'utf8');
  assert.equal(sm.split('<loc>https://synk.im/cases/</loc>').length - 1, 1);
  assert.equal(sm.split('<loc>https://synk.im/cases/case-pulse-beauty-15s/</loc><lastmod>2027-02-24</lastmod>').length - 1, 1);
  const ll = fs.readFileSync(path.join(out, 'llms.txt'), 'utf8');
  assert.equal(ll.split('## 고객 사례 (SYNK Cases)').length - 1, 1);
  assert.ok(ll.indexOf('## 고객 사례 (SYNK Cases)') < ll.indexOf('## 실무 가이드 (SYNK Guides)'));
  const scope = JSON.parse(fs.readFileSync(path.join(out, 'site-visit-scope.json'), 'utf8'));
  assert.equal(scope.measured.filter((p) => p === '/cases/').length, 1);
  assert.ok(scope.measured.includes('/cases/case-academy-quote-compare/'));
});

test('작업본의 CRLF 목록 파일에서도 사례 칸을 한 번만 두고 줄끝을 섞지 않는다', () => {
  const out = tmp();
  for (const f of ['sitemap.xml', 'llms.txt', 'site-visit-scope.json']) {
    fs.writeFileSync(path.join(out, f), fs.readFileSync(path.join(PUBLIC_DIR, f), 'utf8').replace(/\r\n/g, '\n').replace(/\n/g, '\r\n'));
  }
  const [a, b] = 사례읽기([SAMPLES]).map((x) => 실제처럼(x.사례));
  목록반영(out, [a]);
  목록반영(out, [a, b]);
  for (const f of ['sitemap.xml', 'llms.txt', 'site-visit-scope.json']) {
    const t = fs.readFileSync(path.join(out, f), 'utf8');
    assert.equal(t.replace(/\r\n/g, '').includes('\n'), false, `${f} 줄끝이 CRLF 하나로 같다`);
  }
  const ll = fs.readFileSync(path.join(out, 'llms.txt'), 'utf8');
  assert.equal(ll.split('## 고객 사례 (SYNK Cases)').length - 1, 1);
  assert.ok(ll.includes(`- ${b.제목}: https://synk.im/cases/${b.id}/`));
});

test('사례를 내리면 쪽은 고객 내용 없는 넘김 쪽이 되고, 목록에서 빠지고, 방문 측정은 공개 관문 규칙대로 종료된다', () => {
  const out = tmp();
  for (const f of ['sitemap.xml', 'llms.txt', 'site-visit-scope.json']) fs.copyFileSync(path.join(PUBLIC_DIR, f), path.join(out, f));
  const [a, b] = 사례읽기([SAMPLES]).map((x) => 실제처럼(x.사례));
  const 때 = '2027-04-01T00:00:00.000Z';
  짓기({ cases: [a, b], out, publicDir: PUBLIC_DIR, 목록: true, 문구, 때 });
  // 공개 관문이 보는 앞 판(사례 두 건이 공개된 상태)
  const 앞판 = new Map(['sitemap.xml', 'llms.txt', 'site-visit-scope.json', 'cases/index.html', `cases/${a.id}/index.html`, `cases/${b.id}/index.html`]
    .map((f) => [f, fs.readFileSync(path.join(out, f), 'utf8')]));
  const 관문 = (바뀐) => checkCandidate({
    changed: new Map(바뀐.map((f) => [f, { 후: true }])),
    read: (f) => (f === 'assets/v10/visit-count.js' ? 'x' : fs.existsSync(path.join(out, f)) ? fs.readFileSync(path.join(out, f), 'utf8') : (fs.existsSync(path.join(PUBLIC_DIR, f)) ? fs.readFileSync(path.join(PUBLIC_DIR, f), 'utf8') : null)),
    previous: (f) => 앞판.get(f) ?? null,
  }).filter((e) => !/^방문 측정 범위의 \/(?!cases\/)\S+ 공개 파일이 없습니다\.$/.test(e.이유)); // 다른 체험 폴더에서 끼워 오는 쪽은 이 시험의 읽기 밖이다
  // 확인 깃발 없이 빠진 사례가 있으면 아무것도 바꾸지 않고 멈춘다. 내릴 때는 --목록도 요구한다.
  assert.throws(() => 짓기({ cases: [a], out, publicDir: PUBLIC_DIR, 목록: true, 문구 }), /아무것도 바꾸지 않았습니다/);
  assert.throws(() => 짓기({ cases: [a], out, publicDir: PUBLIC_DIR, 내림: true, 문구 }), /--목록도 함께/);
  assert.equal(fs.readFileSync(path.join(out, 'sitemap.xml'), 'utf8'), 앞판.get('sitemap.xml'));
  assert.equal(fs.readFileSync(path.join(out, 'cases', b.id, 'index.html'), 'utf8'), 앞판.get(`cases/${b.id}/index.html`));

  const r = 짓기({ cases: [a, { ...b, 공개일: '' }], out, publicDir: PUBLIC_DIR, 목록: true, 내림: true, 문구, 때 });
  assert.deepEqual(r.내림, [b.id]);
  const 넘김 = fs.readFileSync(path.join(out, 'cases', b.id, 'index.html'), 'utf8');
  assert.ok(내린쪽인가(넘김));
  assert.match(넘김, /<meta name="robots" content="noindex">/);
  assert.match(넘김, /<meta http-equiv="refresh" content="0; url=\/cases\/">/);
  for (const s of [b.제목, b.한줄, b.고객, ...b.고객의말.flatMap((p) => [p.누구, ...p.답.map((x) => x.답)])]) assert.ok(!넘김.includes(s), `넘김 쪽에 고객 내용이 없다: ${s}`);
  const sm = fs.readFileSync(path.join(out, 'sitemap.xml'), 'utf8');
  assert.ok(sm.includes(`/cases/${a.id}/</loc>`) && !sm.includes(`/cases/${b.id}/</loc>`));
  assert.ok(!fs.readFileSync(path.join(out, 'llms.txt'), 'utf8').includes(`/cases/${b.id}/`));
  const scope = JSON.parse(fs.readFileSync(path.join(out, 'site-visit-scope.json'), 'utf8'));
  assert.ok(scope.measured.includes(`/cases/${a.id}/`) && !scope.measured.includes(`/cases/${b.id}/`));
  assert.ok(scope.excluded.includes(`/cases/${b.id}/`));
  assert.deepEqual(scope.retiredMeasured.find((x) => x.path === `/cases/${b.id}/`), { path: `/cases/${b.id}/`, until: 때 });
  assert.deepEqual(관문(['sitemap.xml', 'llms.txt', 'site-visit-scope.json', 'cases/index.html', `cases/${b.id}/index.html`]), [], '공개 관문이 받아들인다');
  // 이미 넘김 쪽인 사례는 다시 내릴 것으로 보지 않는다.
  assert.deepEqual(짓기({ cases: [a], out, publicDir: PUBLIC_DIR, 목록: true, 문구, 때 }).내림, []);

  // 고객이 다시 동의하면 같은 id로 되살아나고 측정도 다시 켜진다.
  짓기({ cases: [a, b], out, publicDir: PUBLIC_DIR, 목록: true, 문구, 때 });
  assert.ok(!내린쪽인가(fs.readFileSync(path.join(out, 'cases', b.id, 'index.html'), 'utf8')));
  const scope2 = JSON.parse(fs.readFileSync(path.join(out, 'site-visit-scope.json'), 'utf8'));
  assert.ok(scope2.measured.includes(`/cases/${b.id}/`) && !scope2.excluded.includes(`/cases/${b.id}/`) && !scope2.retiredMeasured.some((x) => x.path === `/cases/${b.id}/`));

  // 마지막 한 건까지 내리면 짓기는 멈추고 내리기가 허브와 사례를 모두 넘김 쪽으로 바꾼다.
  assert.throws(() => 짓기({ cases: [{ ...a, 공개일: '' }], out, publicDir: PUBLIC_DIR, 문구 }), /내리기를 씁니다/);
  const 걷음 = 내리기({ out, 문구, 때 });
  assert.deepEqual(걷음, ['cases/', `cases/${b.id}/`, `cases/${a.id}/`].sort((x, y) => (x === 'cases/' ? -1 : y === 'cases/' ? 1 : x.localeCompare(y))).concat(['sitemap.xml', 'llms.txt', 'site-visit-scope.json']));
  assert.match(fs.readFileSync(path.join(out, 'cases/index.html'), 'utf8'), /url=\/">/);
  for (const f of ['sitemap.xml', 'llms.txt']) {
    assert.equal(fs.readFileSync(path.join(out, f), 'utf8').replace(/\r\n/g, '\n'), fs.readFileSync(path.join(PUBLIC_DIR, f), 'utf8').replace(/\r\n/g, '\n'), `${f}가 처음과 같아진다`);
  }
  const scope3 = JSON.parse(fs.readFileSync(path.join(out, 'site-visit-scope.json'), 'utf8'));
  assert.ok(!scope3.measured.some((m) => m.startsWith('/cases/')));
  assert.deepEqual(관문(['sitemap.xml', 'llms.txt', 'site-visit-scope.json', 'cases/index.html', `cases/${a.id}/index.html`, `cases/${b.id}/index.html`]), [], '모두 내린 뒤에도 공개 관문이 받아들인다');
  assert.deepEqual(내리기({ out, 문구, 때 }), [], '두 번 내려도 더 바꿀 것이 없다');
});

test('고객 원문을 그대로 옮긴다: 꺾쇠와 화살표, 여러 줄 강의 답, 답 안의 ※ 줄, 달러 기호', () => {
  const md = renderPublicReviewPackMd({ org: 'x', lectureName: 'y', date: '2027-03-02', reviewCount: 1,
    publicReviews: [{ label: '사무직 (익명)', beforeWorry: '2시간 -> 20분, <표> 걱정', outputMade: '첫 줄\n둘째 줄 *강조*', helpfulAction: '' }] });
  const s = shift후기묶음읽기(md, { id: 'case-e' });
  assert.equal(s.고객의말[0].답[0].답, '2시간 -> 20분, <표> 걱정');
  assert.equal(s.고객의말[0].답[1].답, '첫 줄\n둘째 줄 *강조*');
  const p = pulse초안읽기(['[화장품·뷰티 고객님 후기 초안]', '도움이 된 점: 좋았어요', '※ 표시한 부분이 특히요', '그리고 빨랐어요',
    '공개 동의: 업종·익명 공개 동의 (2027-02-20)', '※ 익명 공개 동의예요.'].join('\n'), { id: 'case-f' });
  assert.equal(p.고객의말[0].답[0].답, '좋았어요\n※ 표시한 부분이 특히요\n그리고 빨랐어요');
  assert.deepEqual(사례점검({ ...p, 고객의말: [{ 누구: 'a' }] }).오류.some((e) => /고객의말/.test(e)), true, '답 칸이 없으면 죽지 않고 오류로 알린다');
  const out = tmp();
  const base = 실제처럼(사례읽기([SAMPLES]).map((x) => x.사례).find((c) => c.팀 === 'PULSE'));
  const c = structuredClone(base);
  c.고객의말[0].답[0].답 = "값이 '$'였고 $$10, $& 였어요 -> 좋아요";
  c.제목 = '달러 $& 제목';
  짓기({ cases: [c], out, 문구 });
  const page = fs.readFileSync(path.join(out, 'cases', c.id, 'index.html'), 'utf8');
  const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(page)[1])['@graph'];
  assert.ok(ld.find((n) => n['@type'] === 'Review').reviewBody.includes("값이 '$'였고 $$10, $& 였어요 -> 좋아요"));
  assert.match(page, /<title>달러 \$&amp; 제목 \|/);
  assert.match(page, /-&gt; 좋아요/, '화면에는 꺾쇠가 한 번만 감싸진다');
  assert.doesNotMatch(page, /&amp;gt;/);
});
