'use strict';
// 매뉴얼-처리방침묶음.cjs의 patchPrivacyHtml · patchVisitScopeJson · createAtomicBundle 단위 시험.
// 공개본의 해당 절과 적용 목록 형식을 옮긴 픽스처와 임시 bare git 저장소로 환경 의존 없이 결정적으로 검증한다.
//   node --test experiences/synk-ai-manual/qa/매뉴얼-처리방침묶음.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path'), os = require('node:os'), fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { patchPrivacyHtml, syncPrivacyWebbookButtons, addPersonalCodeNotice, patchVisitScopeJson, ensureVisitScopeJson, createAtomicBundle, checkWebbookCounts, resolveWebBaseRef, parseCliArgs, buildAtomicInputs } = require('./매뉴얼-처리방침묶음.cjs');

const 날짜줄 = '<p class="doc-sub">적용일: 2026년 9월 15일 · 유입 경로 선택 항목 추가: 2026년 11월 30일</p>';
const 끝문단 = '<p>출시 소식 문의는 방문자가 요청한 후속 연락입니다. 이 양식의 제출을 유료 예약·수강 등록·계약 체결·정기 광고 수신 동의로 처리하지 않습니다.</p>';
const 방문통계 = '<p>사이트 방문 통계는 소개 쪽 18곳(<a href="/site-visit-scope.json">방문 통계 적용 목록</a>)에만 씁니다.</p>';
const 방문절 = '<p id="site-visits"><strong>사이트 방문 통계:</strong> 이름 · 이메일 없이 익명으로 셉니다.</p>';
const 방문절영 = '<p id="site-visits-en"><strong>Site visit statistics:</strong> counted anonymously.</p>';
const fixture = [
  '<main>',
  '  <section class="doc" id="website-contact" aria-labelledby="website-contact-title">',
  '    <h2 class="doc-title" id="website-contact-title">기업 홈페이지 웹 문의</h2>',
  '    ' + 날짜줄,
  '    <p>웹 문의는 공개 안내 질문창과 별개입니다.</p>',
  '    ' + 끝문단,
  '  </section>',
  '',
  '  <section class="doc" id="website-questions" aria-labelledby="website-privacy-title">',
  '    ' + 방문통계,
  '    ' + 방문절,
  '    ' + 방문절영,
  '  </section>',
  '</main>',
].join('\n');

const VISIT_KO = ' 이 쪽(synk.im/ai/manual/)도 아래 <a href=\"#site-visits\">사이트 방문 통계</a> 대상이며(<a href=\"/site-visit-scope.json\">방문 통계 적용 목록</a> 기준), 보내는 항목에 이름·이메일·IP 주소·쿠키를 넣지 않고 Google Forms로 익명 집계합니다. 브라우저의 전역 개인정보 신호(GPC)가 켜져 있거나 주소에 ?nocount=1을 붙여 연 브라우저에서는 보내지 않습니다.';
const KEYS = ['synk.ai-manual.reader.v1', 'synk.ai-manual.checklist.v1', 'synk.ai-manual.lab.v1'];
const contactSection = (html) => { const s = html.indexOf('id="website-contact"'); return html.slice(s, html.indexOf('</section>', s)); };

const KO_FROM = '을 방문자의 브라우저 로컬 저장소(localStorage)에만 저장합니다. 이 정보는 SYNK 서버나 외부로 전송되지 않습니다.';
const EN_FROM = 'This information is not sent to SYNK servers or anywhere else.';

test('정상 치환: 날짜 줄 뒤에 개정일이 붙고, 끝 문단 바로 뒤에 한국어 두 문단과 영문 details가 그 순서로 들어간다', () => {
  const out = patchPrivacyHtml(fixture, '2026-12-07');
  assert.ok(out.includes('<p class="doc-sub">적용일: 2026년 9월 15일 · 유입 경로 선택 항목 추가: 2026년 11월 30일 · AI 매뉴얼 시즌 1 사전예약 및 웹북 안내 추가: 2026년 12월 7일</p>'));
  const sec = contactSection(out);
  const at = (s) => { const i = sec.indexOf(s); assert.ok(i >= 0, s); return i; };
  const order = [끝문단, '<p id="ai-manual-preorder">', '<p id="ai-manual-webbook">', '<details lang="en"><summary>AI Manual pre-order &amp; reader webbook notice · English</summary>',
    '<p id="ai-manual-preorder-en">', '<p id="ai-manual-webbook-en">', '<p>Added 7 December 2026.</p>', '</details>'].map(at);
  assert.deepEqual([...order].sort((a, b) => a - b), order, '순서가 맞아야 한다');
  assert.ok(out.includes(끝문단 + '\n    <p id="ai-manual-preorder">'), '끝 문단 바로 뒤');
  assert.ok(/<\/details>\n  <\/section>/.test(out), 'details가 절 끝에서 닫힌다');
  // 다른 절과 앞뒤 글은 그대로다.
  assert.ok(out.includes(방문통계));
  assert.equal(out.replace(/ · AI 매뉴얼 시즌 1 사전예약 및 웹북 안내 추가: [^<]+/, '').replace(/\n    <p id="ai-manual-preorder">[\s\S]*?<\/details>/, ''), fixture);
});

test('한 · 영 문단의 글이 정해진 문장과 한 글자도 다르지 않고, 세 저장 열쇠가 양쪽에 정확히 한 번씩 있다', () => {
  const out = patchPrivacyHtml(fixture, '2026-12-07');
  assert.ok(out.includes('<p id="ai-manual-preorder"><strong>AI 매뉴얼 시즌 1 사전예약(synk.im/ai/manual/):</strong> 출시 전 사전예약 양식은 위 SYNK 출시 소식 문의 양식(Google Forms)으로 접수합니다. 모으는 정보는 이메일, 사전예약 표시([AI 매뉴얼 시즌 1 사전예약]), 동의 기록, 이 쪽에 들어온 링크 표시(?from)와 제출 시각이며, 책 출시와 시즌 1(12주) 시작 소식을 회신하는 데만 씁니다. 광고 메일은 보내지 않으며, 이메일을 브라우저 저장소에 남기지 않습니다. 보관 기간, 열람·삭제·동의 철회 요청(hello@synk.im)과 Google Forms 이용 안내는 위 웹 문의 기준을 따릅니다.' + VISIT_KO + '</p>'));
  assert.ok(out.includes('<p id="ai-manual-webbook"><strong>AI 매뉴얼 독자 전용 웹북(synk.im/ai/manual/):</strong> 책 출시 후 독자 전용 웹북을 열면, 다시 묻지 않기 위한 열람 코드 해시(<code>synk.ai-manual.reader.v1</code>), 작업 전후 점검표 체크 상태(<code>synk.ai-manual.checklist.v1</code>), 「내 업무에 바로 적용하기」 실습 칸의 입력·저장본(<code>synk.ai-manual.lab.v1</code>, 최대 6건)을 방문자의 브라우저 로컬 저장소(localStorage)에만 저장합니다. 이 정보는 SYNK 서버나 외부로 전송되지 않습니다. 실습 입력과 저장본은 실습 칸의 「입력 내용과 저장한 프롬프트 모두 지우기」로, 점검표 체크는 「이 목록 초기화」로 지울 수 있으며, 열람 코드 해시를 포함한 세 항목 모두 브라우저의 사이트 데이터 삭제로 언제든 지울 수 있습니다.' + VISIT_KO + '</p>'));
  const ko = out.match(/<p id="ai-manual-webbook">.*?<\/p>/)[0], en = out.match(/<p id="ai-manual-webbook-en">.*?<\/p>/)[0];
  for (const key of KEYS) {
    assert.equal(ko.split(`<code>${key}</code>`).length - 1, 1, 'ko ' + key);
    assert.equal(en.split(`<code>${key}</code>`).length - 1, 1, 'en ' + key);
    assert.equal(out.split(key).length - 1, 2, '본문 전체에서 한 · 영 한 번씩 ' + key);
  }
  const preEn = out.match(/<p id="ai-manual-preorder-en">.*?<\/p>/)[0];
  for (const s of ['Google Forms', '?from', 'hello@synk.im', 'Season 1 (12 weeks)', 'do not send advertising emails']) assert.ok(preEn.includes(s), s);
  for (const s of ['localStorage', 'up to 6', 'not sent to SYNK servers']) assert.ok(en.includes(s), s);
  // 열쇠들이 실제 웹북 원천(copy.js STORE)과 같다.
  const copy = fs.readFileSync(path.join(__dirname, '..', 'src', 'copy.js'), 'utf8');
  for (const key of KEYS) assert.ok(copy.includes(`'${key}'`), 'copy.js에 ' + key);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'src', 'manual.js'), 'utf8'), /SAVED_MAX = 6;/, '최대 6건은 SAVED_MAX와 같다');
});

test('날짜는 받은 개정일로 한 · 영 모두 바뀐다', () => {
  const out = patchPrivacyHtml(fixture, '2027-01-03');
  assert.ok(out.includes('AI 매뉴얼 시즌 1 사전예약 및 웹북 안내 추가: 2027년 1월 3일</p>'));
  assert.ok(out.includes('<p>Added 3 January 2027.</p>'));
  for (const bad of ['2026-12-7', '20261207', '', undefined, '2026-13-01']) assert.throws(() => patchPrivacyHtml(fixture, bad), String(bad));
});

test('달력에 없는 날은 거부하고, 윤년의 2월 29일은 받는다(GA9)', () => {
  for (const bad of ['2027-02-29', '2026-02-30', '2026-04-31', '2026-06-31', '2026-00-10', '2026-12-00', '2026-12-32']) assert.throws(() => patchPrivacyHtml(fixture, bad), /개정일이 맞지 않다/, bad);
  assert.ok(patchPrivacyHtml(fixture, '2028-02-29').includes('<p>Added 29 February 2028.</p>'));
  assert.ok(patchPrivacyHtml(fixture, '2027-12-31').includes('웹북 안내 추가: 2027년 12월 31일</p>'));
});

test('사전예약 · 웹북 문단(한 · 영)마다 synk.im/ai/manual/이 익명 사이트 방문 통계 대상임을 적는다(GA3 · CA8)', () => {
  const out = patchPrivacyHtml(fixture, '2026-12-07');
  for (const id of ['ai-manual-preorder', 'ai-manual-webbook']) {
    const ko = out.match(new RegExp(`<p id="${id}">.*?</p>`))[0];
    for (const t of ['synk.im/ai/manual/', '아래 <a href="#site-visits">사이트 방문 통계</a>', '<a href="/site-visit-scope.json">방문 통계 적용 목록</a>', '이름·이메일·IP 주소·쿠키를 넣지 않고', 'Google Forms로 익명 집계', 'GPC', '?nocount=1']) assert.ok(ko.includes(t), `${id}: ${t}`);
    const en = out.match(new RegExp(`<p id="${id}-en">.*?</p>`))[0];
    for (const t of ['synk.im/ai/manual/', '<a href="#site-visits-en">site visit statistics</a> described below', '<a href="/site-visit-scope.json">list of measured pages</a>', 'no name, email, IP address or cookie', 'anonymously through Google Forms', 'Global Privacy Control (GPC)', '?nocount=1']) assert.ok(en.includes(t), `${id}-en: ${t}`);
  }
  // 웹북 쪽이 실제로 방문 통계 스크립트를 싣는다(고지와 동작이 맞는다)
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8'), /<script type="module" src="\/assets\/v10\/visit-count\.js/);
});

test('지우는 길을 세 가지로 나눠 적고, 화면의 단추 이름과 같다(GA4 · CA9)', () => {
  const out = patchPrivacyHtml(fixture, '2026-12-07');
  const ko = out.match(/<p id="ai-manual-webbook">.*?<\/p>/)[0], en = out.match(/<p id="ai-manual-webbook-en">.*?<\/p>/)[0];
  assert.ok(ko.includes('이 정보는 SYNK 서버나 외부로 전송되지 않습니다. 실습 입력과 저장본은 실습 칸의 「입력 내용과 저장한 프롬프트 모두 지우기」로, 점검표 체크는 「이 목록 초기화」로 지울 수 있으며, 열람 코드 해시를 포함한 세 항목 모두 브라우저의 사이트 데이터 삭제로 언제든 지울 수 있습니다.'));
  assert.ok(en.includes('This information is not sent to SYNK servers or anywhere else. You can clear your practice entries and saved items with “Clear all inputs and saved prompts” in the practice area, clear checklist ticks with “Reset this list”, and remove all three items (including the saved access code hash) at any time by clearing site data in your browser.'));
  const C = require('../src/copy.js');
  const idxHtml = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8');
  const labTitle = (idxHtml.match(/<h2 id="lab-title"[^>]*>([^<]+)<\/h2>/) || [])[1];
  assert.ok(labTitle && ko.includes(`「${labTitle}」`), 'lab-title 구역 이름');
  assert.ok(ko.includes(`「${C.T.labWipe}」`), 'labWipe 단추 이름');
  assert.ok(ko.includes(`「${C.T.reset}」`), 'reset 단추 이름');
});

test('방문 통계 절은 「아래」 · 「below」로 가리키고, 「위」 · 「above」로 가리키지 않는다(아래 절)', () => {
  const out = patchPrivacyHtml(fixture, '2026-12-07');
  assert.equal(out.split('아래 <a href="#site-visits">사이트 방문 통계</a>').length - 1, 2);
  assert.equal(out.split('<a href="#site-visits-en">site visit statistics</a> described below').length - 1, 2);
  assert.doesNotMatch(out, /위 <a href="#site-visits">|site visit statistics<\/a> described above/);
  // 방문 통계 절이 website-contact 절보다 앞에 있으면 「아래」가 틀리므로 멈춘다
  const 앞에 = fixture.replace('    ' + 방문절 + '\n', '').replace('<main>\n', '<main>\n  ' + 방문절 + '\n');
  assert.throws(() => patchPrivacyHtml(앞에, '2026-12-07'), /아래에 있지 않다/);
});

test('공개본에 id="site-visits" · id="site-visits-en"이 없거나 두 번 이상이면 멈춘다(CA2)', () => {
  for (const [label, html] of [
    ['한국어 절 없음', fixture.replace(방문절, '<p>지운 절</p>')],
    ['영문 절 없음', fixture.replace(방문절영, '<p>지운 절</p>')],
    ['둘 다 없음', fixture.replace(방문절, '').replace(방문절영, '')],
    ['한국어 절 두 번', fixture.replace(방문절영, 방문절 + 방문절영)],
    ['영문 절 두 번', fixture.replace(방문절영, 방문절영 + '\n    ' + 방문절영)],
  ]) assert.throws(() => patchPrivacyHtml(html, '2026-12-07'), /정확히 한 번[\s\S]*site-visits/, label);
});

const scope = (o = {}) => JSON.stringify({ version: 1, measured: ['/', '/ai/'], excluded: ['/privacy/'], retiredMeasured: [{ path: '/lab/', until: '2026-11-30T07:50:51.000Z' }], ...o }, null, 2) + '\n';

test('patchVisitScopeJson: measured 끝에 /ai/manual/을 더하고 나머지는 그대로 둔다(GA1)', () => {
  const live = scope();
  const out = patchVisitScopeJson(live);
  const o = JSON.parse(out), before = JSON.parse(live);
  assert.deepEqual(o.measured, [...before.measured, '/ai/manual/']);
  assert.deepEqual({ ...o, measured: before.measured }, before, 'measured 밖은 그대로');
  assert.equal(out, JSON.stringify(o, null, 2) + '\n', '두 칸 들여쓰기와 끝 줄바꿈');
  assert.throws(() => patchVisitScopeJson(out), /이미 measured/, '두 번 더하지 않는다');
});

test('patchVisitScopeJson: 이미 excluded · retiredMeasured에 있으면 멈춘다(GA1)', () => {
  assert.throws(() => patchVisitScopeJson(scope({ measured: ['/', '/ai/manual/'] })), /이미 measured/);
  assert.throws(() => patchVisitScopeJson(scope({ excluded: ['/privacy/', '/ai/manual/'] })), /excluded/);
  assert.throws(() => patchVisitScopeJson(scope({ retiredMeasured: [{ path: '/ai/manual/', until: '2026-11-30T07:50:51.000Z' }] })), /retiredMeasured/);
});

test('patchVisitScopeJson: JSON이 아니거나 꼴이 다르면 멈춘다(GA1)', () => {
  for (const [label, text, re] of [
    ['JSON 아님', '{"version":1,', /JSON이 아니다/],
    ['배열', '[]', /객체가 아니다/],
    ['null', 'null', /객체가 아니다/],
    ['version 2', scope({ version: 2 }), /version/],
    ['version 없음', JSON.stringify({ measured: [], excluded: [], retiredMeasured: [] }), /version/],
    ['measured 없음', scope({ measured: undefined }), /measured가 배열이 아니다/],
    ['excluded 객체', scope({ excluded: {} }), /excluded가 배열이 아니다/],
    ['retiredMeasured 없음', scope({ retiredMeasured: null }), /retiredMeasured가 배열이 아니다/],
  ]) assert.throws(() => patchVisitScopeJson(text), re, label);
  assert.throws(() => patchVisitScopeJson(null), TypeError);
});

test('checkWebbookCounts: 방문 통계 스크립트가 있어야 하고 재지 않음 표시는 없어야 한다(GA1)', () => {
  const ok = '<head><script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script></head>';
  assert.doesNotThrow(() => checkWebbookCounts(ok));
  assert.throws(() => checkWebbookCounts('<head></head>'), /visit-count\.js 스크립트가 없다/);
  assert.throws(() => checkWebbookCounts(ok.replace('<head>', '<head><meta name="x" synk-visit-scope="excluded">')), /excluded/);
  // 실제 원천도 스크립트를 싣는다
  assert.doesNotThrow(() => checkWebbookCounts(fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8')));
});

test('checkWebbookCounts: 실제 메타 태그 꼴의 재지 않음 표시를 속성 순서 · 따옴표와 상관없이 거부한다(GA2)', () => {
  const ok = '<head><script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script></head>';
  const 거부 = [
    '<meta name="synk-visit-scope" content="excluded">',
    '<meta content="excluded" name="synk-visit-scope">',
    "<meta name='synk-visit-scope' content='excluded'>",
    '<meta name=synk-visit-scope content=excluded>',
    '<meta NAME=" Synk-Visit-Scope " Content=" EXCLUDED " />',
  ];
  for (const 표시 of 거부) assert.throws(() => checkWebbookCounts(ok.replace('<head>', '<head>' + 표시)), /excluded/, 표시);
  assert.throws(() => checkWebbookCounts('<html synk-visit-scope="excluded">' + ok + '</html>'), /excluded/);
  // 스크립트가 있고 제외 표시가 없으면 통과(다른 이름 · 다른 값의 메타는 상관없다)
  assert.doesNotThrow(() => checkWebbookCounts(ok.replace('<head>', '<head><meta name="synk-visit-scope" content="measured"><meta name="description" content="excluded">')));
  // 스크립트가 없으면 제외 표시가 없어도 거부
  assert.throws(() => checkWebbookCounts('<head><meta charset="utf-8"></head>'), /visit-count\.js 스크립트가 없다/);
});

test('parseCliArgs · resolveWebBaseRef: --웹북기준이 없거나 움직이는 ref 이름이면 멈춘다(GA1 · GA3)', () => {
  assert.throws(() => parseCliArgs(['2026-12-07'], '/d'), /--웹북기준 <공개본 커밋 SHA>가 필요하다/);
  assert.throws(() => parseCliArgs(['--웹북기준'], '/d'), /--웹북기준 뒤에/);
  for (const ref of ['FETCH_HEAD', 'HEAD', 'origin/main', 'main', 'abc12', 'FETCH_HEAD^{commit}', '010148aca1f8~1']) {
    assert.throws(() => parseCliArgs(['--웹북기준', ref], '/d'), /16진수 커밋 해시만/, ref);
    assert.throws(() => resolveWebBaseRef(() => { throw Error('git을 부르면 안 된다'); }, ref), /16진수 커밋 해시만/, ref);
  }
  assert.throws(() => resolveWebBaseRef(() => Buffer.from(''), ''), /--웹북기준 <공개본 커밋 SHA>가 필요하다/);
  assert.deepEqual(parseCliArgs(['2026-12-08', '--웹북기준', '010148aca1f8'], '/d'), { 날: '2026-12-08', 웹북: '/d', 웹북기준: '010148aca1f8' });
});

test('소스는 FETCH_HEAD:<경로>를 git show · ls-tree에 직접 넘기지 않고, fetch 직후 rev-parse로 고정한 SHA만 읽는다(GA3)', () => {
  const src = fs.readFileSync(path.join(__dirname, '매뉴얼-처리방침묶음.cjs'), 'utf8');
  assert.ok(!src.includes('FETCH_HEAD:'), 'FETCH_HEAD:<경로>가 남아 있다');
  assert.ok(!/'ls-tree'[^\n]*'FETCH_HEAD'/.test(src), 'ls-tree에 FETCH_HEAD를 넘긴다');
  assert.ok(!/'show'[^\n]*FETCH_HEAD/.test(src), 'show에 FETCH_HEAD를 넘긴다');
  assert.equal(src.match(/FETCH_HEAD\^\{commit\}/g)?.length, 1);
  assert.match(src, /'rev-parse', '--verify', 'FETCH_HEAD\^\{commit\}'/);
});

/** 임시 bare 공개본: C1(웹북 고치기 전) → C2(다른 작업이 preorder.js를 v2로 고치고 extra.webp를 더함). */
function 임시공개본(t) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-manual-3way-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const bare = path.join(뿌리, 'live.git'), work = path.join(뿌리, 'work');
  const g = (cwd, args) => execFileSync('git', ['-C', cwd, '-c', 'core.autocrlf=false', '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args]);
  execFileSync('git', ['init', '-q', '--bare', bare]);
  execFileSync('git', ['init', '-q', work]);
  const 쓰기 = (rel, body) => { const f = path.join(work, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
  쓰기('ai/manual/index.html', '<meta name="synk-visit-scope" content="excluded"><p>예약 판</p>');
  쓰기('ai/manual/preorder.js', 'v1');
  쓰기('privacy/index.html', '<p>옛 처리방침</p>');
  쓰기('site-visit-scope.json', '{"version":1,"measured":["/"],"excluded":[],"retiredMeasured":[]}\n');
  g(work, ['add', '-A']); g(work, ['commit', '-q', '-m', 'C1']);
  const C1 = g(work, ['rev-parse', 'HEAD']).toString().trim();
  쓰기('ai/manual/preorder.js', 'v2');
  쓰기('ai/manual/extra.webp', Buffer.from([1, 2, 3]));
  쓰기('privacy/index.html', fixture);
  쓰기('site-visit-scope.json', scope());
  g(work, ['add', '-A']); g(work, ['commit', '-q', '-m', 'C2']);
  const C2 = g(work, ['rev-parse', 'HEAD']).toString().trim();
  g(work, ['push', '-q', bare, 'HEAD:refs/heads/main']);
  const 부른것 = [];
  const git = (args, opt = {}) => { 부른것.push(args); return execFileSync('git', ['-C', bare, ...args], { maxBuffer: 1 << 28, ...opt }); };
  // 로컬 빌드(dist/ai/manual): preorder.js는 빌드 때 그대로 v1
  const dist = path.join(뿌리, 'dist', 'ai', 'manual');
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), '<head><script type="module" src="/assets/v10/visit-count.js?v=1"></script></head><p>웹북</p>');
  fs.writeFileSync(path.join(dist, 'preorder.js'), 'v1');
  return { C1, C2, git, 부른것, dist };
}

test('buildAtomicInputs: ai/manual의 base는 웹북기준(C1)에서, 처리방침 · 적용 목록은 공개본(C2)에서 읽어 남의 변경을 덮거나 지우지 않는다(GA1 · GA3)', (t) => {
  const { C1, C2, git, 부른것, dist } = 임시공개본(t);
  const webBaseRef = resolveWebBaseRef(git, C1.slice(0, 12));
  assert.equal(webBaseRef, C1);
  const { baseFiles, newFiles } = buildAtomicInputs({ git, liveRef: C2, webBaseRef, webbookDir: dist, dateStr: '2026-12-07' });
  // ai/manual: base는 C1. 남이 C2에서 고친 v2는 base(v1) == new(v1)라 공개.js가 건너뛰어 보존한다
  assert.equal(baseFiles['ai/manual/preorder.js'].toString(), 'v1');
  assert.equal(newFiles['ai/manual/preorder.js'].toString(), 'v1');
  assert.ok(Buffer.from(baseFiles['ai/manual/preorder.js']).equals(Buffer.from(newFiles['ai/manual/preorder.js'])));
  // 남이 C2에서 더한 extra.webp는 base에도 new에도 없으니 삭제 후보가 아니다
  assert.ok(!('ai/manual/extra.webp' in baseFiles));
  assert.ok(!('ai/manual/extra.webp' in newFiles));
  assert.match(baseFiles['ai/manual/index.html'].toString(), /excluded/);   // C1의 예약 판
  // 처리방침 · 적용 목록은 C2에서 읽은 한 쌍이고, new는 같은 C2 글을 바꾼 것이다
  assert.equal(baseFiles['privacy/index.html'], fixture);
  assert.equal(baseFiles['site-visit-scope.json'], scope());
  const 처리방침 = newFiles['privacy/index.html'];
  assert.equal(처리방침, addPersonalCodeNotice(patchPrivacyHtml(fixture, '2026-12-07'), '2026-12-07'));
  for (const 글 of ['synk.ai-manual.personal.v1', 'workspace.synk.im']) assert.equal(처리방침.split(글).length - 1, 2, `한 · 영 처리방침에 ${글}`);
  assert.equal(newFiles['site-visit-scope.json'], patchVisitScopeJson(scope()));
  // show · ls-tree는 고정된 40자 SHA만 읽는다
  for (const args of 부른것.filter((a) => a[0] === 'show' || a[0] === 'ls-tree')) {
    const ref = args[0] === 'show' ? args[1].split(':')[0] : args[4];
    assert.match(ref, /^[0-9a-f]{40}$/, args.join(' '));
  }
  assert.ok(부른것.some((a) => a[0] === 'ls-tree' && a.includes(C1)));
  assert.ok(부른것.filter((a) => a[0] === 'show' && /^(privacy|site-visit-scope)/.test(a[1].split(':')[1])).every((a) => a[1].startsWith(C2 + ':')));
});

test('buildAtomicInputs: 움직이는 ref나 공개본 역사 밖의 기준은 받지 않는다(GA3)', (t) => {
  const { C1, C2, git, dist } = 임시공개본(t);
  for (const ref of ['FETCH_HEAD', 'main', 'origin/main', C1.slice(0, 12)]) {
    assert.throws(() => buildAtomicInputs({ git, liveRef: C2, webBaseRef: ref, webbookDir: dist, dateStr: '2026-12-07' }), /불변 40자 커밋 SHA/, ref);
    assert.throws(() => buildAtomicInputs({ git, liveRef: ref, webBaseRef: C1, webbookDir: dist, dateStr: '2026-12-07' }), /불변 40자 커밋 SHA/, ref);
  }
  // C2를 기준, C1을 공개본으로 뒤집으면 기준이 공개본의 조상이 아니다
  assert.throws(() => buildAtomicInputs({ git, liveRef: C1, webBaseRef: C2, webbookDir: dist, dateStr: '2026-12-07' }), /조상이 아니다/);
  // 저장소에 없는 해시는 풀지 못한다
  assert.throws(() => resolveWebBaseRef(git, '0123456789ab'));
});

const 묶음재료 = () => {
  const html = patchPrivacyHtml(fixture, '2026-12-07'), live = scope();
  return {
    baseFiles: { 'privacy/index.html': fixture, 'site-visit-scope.json': live, 'ai/manual/index.html': '<p>앞 판</p>' },
    newFiles: { 'privacy/index.html': html, 'site-visit-scope.json': patchVisitScopeJson(live), 'ai/manual/index.html': '<p>새 판</p>', 'ai/manual/assets/a.webp': Buffer.from([0, 1, 2, 255]) },
  };
};
const 다읽기 = (뿌리) => {
  const out = {};
  const 걷기 = (d, r) => { for (const n of fs.readdirSync(d)) { const f = path.join(d, n), rr = r ? `${r}/${n}` : n; if (fs.statSync(f).isDirectory()) 걷기(f, rr); else out[rr] = fs.readFileSync(f); } };
  걷기(뿌리, '');
  return out;
};

test('createAtomicBundle: privacy · site-visit-scope.json · ai/manual 세 대상을 base · new에 함께 쓴다(GA1)', (t) => {
  const P = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-manual-bundle-'));
  t.after(() => fs.rmSync(P, { recursive: true, force: true }));
  const 재료 = 묶음재료();
  const out = createAtomicBundle(P, '20261207', 재료);
  assert.equal(path.dirname(out.dir), P);
  assert.match(path.basename(out.dir), /^ai-manual-live-20261207-.+/);
  assert.deepEqual(fs.readdirSync(out.dir).sort(), ['base', 'new']);
  for (const [뿌리, 묶음] of [[out.base, 재료.baseFiles], [out.new, 재료.newFiles]]) {
    const got = 다읽기(뿌리);
    assert.deepEqual(Object.keys(got).sort(), Object.keys(묶음).sort());
    for (const [rel, body] of Object.entries(묶음)) assert.ok(got[rel].equals(Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8')), rel);
  }
  const 새 = 다읽기(out.new);
  assert.ok(새['privacy/index.html'].toString('utf8').includes('<p id="ai-manual-webbook">'));
  assert.ok(JSON.parse(새['site-visit-scope.json']).measured.includes('/ai/manual/'));
  assert.ok(Object.keys(새).some((k) => k.startsWith('ai/manual/')));
});

test('createAtomicBundle: 같은 날 두 번 · 동시에 돌려도 서로 다른 고유 폴더에 쓰고 앞 실행의 base · new를 덮지 않는다(GA2)', async (t) => {
  const P = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-manual-bundle-'));
  t.after(() => fs.rmSync(P, { recursive: true, force: true }));
  const 첫 = createAtomicBundle(P, '20261207', 묶음재료());
  // 첫 실행 뒤 사람이 만든 후보 폴더와 표시를 남겨 둔다
  fs.mkdirSync(path.join(첫.dir, '후보'));
  fs.writeFileSync(path.join(첫.dir, '후보', '표시.txt'), '앞서 만든 후보');
  fs.writeFileSync(path.join(첫.new, 'privacy', 'index.html'), '첫 실행이 손본 글');
  const 다른재료 = { baseFiles: { 'privacy/index.html': 'B2' }, newFiles: { 'privacy/index.html': 'N2', 'site-visit-scope.json': '{}\n', 'ai/manual/index.html': 'M2' } };
  const 둘 = createAtomicBundle(P, '20261207', 다른재료);
  // 병렬 흉내: 같은 stamp로 여럿을 한꺼번에
  const 여럿 = await Promise.all(Array.from({ length: 8 }, () => Promise.resolve().then(() => createAtomicBundle(P, '20261207', 다른재료))));
  const 폴더들 = [첫.dir, 둘.dir, ...여럿.map((o) => o.dir)];
  assert.equal(new Set(폴더들).size, 폴더들.length, '모두 다른 폴더');
  assert.equal(fs.readFileSync(path.join(첫.new, 'privacy', 'index.html'), 'utf8'), '첫 실행이 손본 글', '앞 실행의 new를 덮지 않는다');
  assert.equal(fs.readFileSync(path.join(첫.base, 'privacy', 'index.html'), 'utf8'), fixture, '앞 실행의 base를 덮지 않는다');
  assert.equal(fs.readFileSync(path.join(첫.dir, '후보', '표시.txt'), 'utf8'), '앞서 만든 후보');
  assert.ok(fs.existsSync(path.join(첫.new, 'ai', 'manual', 'assets', 'a.webp')), '앞 실행의 파일이 지워지지 않는다');
  assert.equal(fs.readFileSync(path.join(둘.new, 'privacy', 'index.html'), 'utf8'), 'N2');
  assert.ok(!fs.existsSync(path.join(둘.new, 'ai', 'manual', 'assets')), '새 폴더에 앞 실행의 찌꺼기가 없다');
  // 코드가 어떤 폴더도 지우지 않고, 쓰기는 배타 생성(wx)이다
  const src = fs.readFileSync(path.join(__dirname, '매뉴얼-처리방침묶음.cjs'), 'utf8');
  assert.doesNotMatch(src, /\brmSync\b|\brmdirSync\b|\bunlinkSync\b/);
  assert.match(src, /mkdtempSync\(path\.join\(parentDir, `ai-manual-live-\$\{stamp\}-`\)\)/);
  assert.match(src, /flag: 'wx'/);
});

test('createAtomicBundle: 잘못된 경로 · stamp · 빈 묶음은 아무것도 만들기 전에 멈춘다', (t) => {
  const P = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-manual-bundle-'));
  t.after(() => fs.rmSync(P, { recursive: true, force: true }));
  const ok = { 'privacy/index.html': 'x' };
  for (const rel of ['../밖.html', '/privacy/index.html', 'a//b', 'a\\b', 'C:/x', './a']) assert.throws(() => createAtomicBundle(P, '20261207', { baseFiles: ok, newFiles: { [rel]: 'x' } }), /상대 경로/, rel);
  assert.throws(() => createAtomicBundle(P, '2026/12', { baseFiles: ok, newFiles: ok }), /stamp/);
  assert.throws(() => createAtomicBundle(P, '20261207', { baseFiles: {}, newFiles: ok }), /하나 이상/);
  assert.throws(() => createAtomicBundle(P, '20261207', { baseFiles: ok, newFiles: { 'a.txt': 3 } }), TypeError);
  assert.deepEqual(fs.readdirSync(P), [], '폴더를 만들지 않았다');
});

test('앵커가 없거나 두 번 이상이면 멈춘다', () => {
  for (const [label, html] of [
    ['날짜 줄 없음', fixture.replace(날짜줄, '<p class="doc-sub">적용일: 2026년 9월 15일</p>')],
    ['끝 문단 없음', fixture.replace(끝문단, '<p>바뀐 문단</p>')],
    ['절 머리 없음', fixture.replace('id="website-contact"', 'id="website-contact-old"')],
    ['날짜 줄 두 번', fixture.replace(방문통계, 날짜줄)],
    ['끝 문단 두 번', fixture.replace(방문통계, 끝문단)],
    ['절 두 번', fixture + '\n<section class="doc" id="website-contact" aria-labelledby="website-contact-title"></section>'],
    ['빈 글', ''],
  ]) assert.throws(() => patchPrivacyHtml(html, '2026-12-07'), /정확히 한 번/, label);
  // 앵커가 다른 절에 있으면 얹지 않는다.
  const moved = fixture.replace('    ' + 끝문단 + '\n', '').replace(방문통계, 끝문단);
  assert.throws(() => patchPrivacyHtml(moved, '2026-12-07'), /절 밖/);
  assert.throws(() => patchPrivacyHtml(null, '2026-12-07'), TypeError);
});

test('이미 얹은 판에 다시 걸면 멈춘다(두 번 얹지 않는다)', () => {
  const once = patchPrivacyHtml(fixture, '2026-12-07');
  assert.throws(() => patchPrivacyHtml(once, '2026-12-07'), /이미/);
  assert.throws(() => patchPrivacyHtml(once, '2026-12-08'), /이미/);
  assert.throws(() => patchPrivacyHtml(fixture.replace(방문통계, '<p id="ai-manual-webbook-en">x</p>'), '2026-12-07'), /이미/, '영문 문단만 있어도 멈춘다');
});

test('syncPrivacyWebbookButtons: 이미 공개된 처리방침의 옛 단추 이름을 최신 화면과 맞추고 멱등 동작한다', () => {
  const latest = patchPrivacyHtml(fixture, '2026-12-07');
  const legacy = latest
    .replace('「내 업무에 바로 적용하기」', '「내 일에 바로 써 보기」')
    .replace('「입력 내용과 저장한 프롬프트 모두 지우기」', '「적은 것 모두 지우기」')
    .replace('「이 목록 초기화」', '「이 목록 다시 하기」')
    .replace('“Apply directly to your work”', '“Try it on your own work”')
    .replace('“Clear all inputs and saved prompts”', '“Clear everything I wrote”');
  const synced = syncPrivacyWebbookButtons(legacy);
  assert.equal(synced, latest);
  assert.equal(syncPrivacyWebbookButtons(synced), latest, '이미 최신이면 그대로 통과');
  assert.throws(() => syncPrivacyWebbookButtons(fixture), /정확히 한 번/);
});

test('addPersonalCodeNotice: 한 · 영 문단에 서버로 가는 것과 네 번째 저장 열쇠를 한 번만 더하고 나머지는 그대로 둔다', () => {
  const live = `<p id="ai-manual-webbook">책 출시 후 독자 전용 웹북을 열면 앞 열쇠${KO_FROM} 세 항목 모두 뒤</p><p>다른 문단 ${EN_FROM}</p><p id="ai-manual-webbook-en">After the book launches, opening ${EN_FROM} all three items back</p>`;
  const 날짜 = '<p class="doc-sub">적용일: 2026년 9월 15일 · AI 매뉴얼 시즌 1 사전예약 및 웹북 안내 추가: 2026년 12월 7일</p><p>Added 7 December 2026.</p>';
  assert.throws(() => addPersonalCodeNotice(live, '2026-12-19'), /날짜 줄/);
  assert.throws(() => addPersonalCodeNotice(날짜 + live), /개정일/);
  const once = addPersonalCodeNotice(날짜 + live, '2026-12-19');
  assert.ok(once.includes('웹북 안내 추가: 2026년 12월 7일 · AI 매뉴얼 개인 코드 안내 추가: 2026년 12월 19일</p>') && once.includes('<p>Added 7 December 2026. Personal code notice added 19 December 2026.</p>'));
  assert.equal((once.match(/synk\.ai-manual\.personal\.v1/g) || []).length, 2);
  assert.ok(once.includes('workspace.synk.im)로 보내 확인합니다') && once.includes('(workspace.synk.im) for verification'));
  assert.ok(once.includes(`<p>다른 문단 ${EN_FROM}</p>`) && once.endsWith(' all four items back</p>') && once.includes(' 네 항목 모두 뒤</p>'));
  assert.ok(!once.includes('책 출시 후') && !once.includes('After the book launches'));
  assert.ok(once.includes('「이 브라우저에서 코드 지우기」') && once.includes('“Remove code from this browser”'));
  assert.equal(addPersonalCodeNotice(once, '2027-01-02'), once, '이미 있으면 날짜도 그대로');
  assert.throws(() => addPersonalCodeNotice('<p id="ai-manual-webbook">글</p>'), /더할 자리|정확히 한 번/);
  assert.throws(() => addPersonalCodeNotice(live + live), /정확히 한 번/);
});

test('FA1: 이미 웹북 문단과 measured가 올라간 공개본에서도 buildAtomicInputs가 자동 분기로 단추 이름을 맞추고 excluded · retiredMeasured는 여전히 거부한다', (t) => {
  const latest = patchPrivacyHtml(fixture, '2026-12-07');
  const legacy = latest
    .replace('「내 업무에 바로 적용하기」', '「내 일에 바로 써 보기」')
    .replace('「입력 내용과 저장한 프롬프트 모두 지우기」', '「적은 것 모두 지우기」')
    .replace('「이 목록 초기화」', '「이 목록 다시 하기」')
    .replace('“Apply directly to your work”', '“Try it on your own work”')
    .replace('“Clear all inputs and saved prompts”', '“Clear everything I wrote”');
  const measuredScope = patchVisitScopeJson(scope());
  assert.equal(ensureVisitScopeJson(measuredScope), measuredScope, '이미 measured에 있으면 바이트 그대로 유지');
  assert.throws(() => ensureVisitScopeJson(scope({ excluded: ['/privacy/', '/ai/manual/'] })), /excluded/);
  assert.throws(() => ensureVisitScopeJson(scope({ retiredMeasured: [{ path: '/ai/manual/', until: '2026-11-30T07:50:51.000Z' }] })), /retiredMeasured/);

  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-manual-fa1-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const bare = path.join(뿌리, 'live.git'), work = path.join(뿌리, 'work');
  const g = (cwd, args) => execFileSync('git', ['-C', cwd, '-c', 'core.autocrlf=false', '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args]);
  execFileSync('git', ['init', '-q', '--bare', bare]);
  execFileSync('git', ['init', '-q', work]);
  const 쓰기 = (rel, body) => { const f = path.join(work, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
  쓰기('ai/manual/index.html', '<head><script type="module" src="/assets/v10/visit-count.js?v=1"></script></head><p>옛 웹북</p>');
  쓰기('privacy/index.html', legacy);
  쓰기('site-visit-scope.json', measuredScope);
  g(work, ['add', '-A']); g(work, ['commit', '-q', '-m', 'C1-live']);
  const C1 = g(work, ['rev-parse', 'HEAD']).toString().trim();
  g(work, ['push', '-q', bare, 'HEAD:refs/heads/main']);
  const git = (args, opt = {}) => execFileSync('git', ['-C', bare, ...args], { maxBuffer: 1 << 28, ...opt });
  const dist = path.join(뿌리, 'dist', 'ai', 'manual');
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), '<head><script type="module" src="/assets/v10/visit-count.js?v=2"></script></head><p>새 웹북</p>');

  const { baseFiles, newFiles } = buildAtomicInputs({ git, liveRef: C1, webBaseRef: C1, webbookDir: dist, dateStr: '2026-12-09' });
  assert.equal(baseFiles['privacy/index.html'], legacy);
  const 최신 = addPersonalCodeNotice(latest, '2026-12-09');
  assert.equal(newFiles['privacy/index.html'], 최신, '이미 얹힌 공개본은 단추 이름을 맞추고 개인 코드 안내를 더한다');
  assert.equal(newFiles['site-visit-scope.json'], measuredScope, '이미 measured에 있으면 그대로 유지한다');
  // 이미 최신 문구로 올라간 뒤 재실행하면 멱등으로 통과한다
  쓰기('privacy/index.html', 최신);
  g(work, ['add', '-A']); g(work, ['commit', '-q', '-m', 'C2-synced']);
  const C2 = g(work, ['rev-parse', 'HEAD']).toString().trim();
  g(work, ['push', '-q', bare, 'HEAD:refs/heads/main']);
  const again = buildAtomicInputs({ git, liveRef: C2, webBaseRef: C1, webbookDir: dist, dateStr: '2026-12-09' });
  assert.equal(again.newFiles['privacy/index.html'], 최신);
  assert.equal(again.newFiles['site-visit-scope.json'], measuredScope);
});
