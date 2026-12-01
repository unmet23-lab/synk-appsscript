// AI 매뉴얼 웹북 시험: node --test experiences/synk-ai-manual/app.test.js (설계 「시험 계획」)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const HERE = __dirname;
const M = require('./src/manual.js');
const C = require('./src/copy.js');
const RESERVE = require('../synk-reserve/src/copy.js');
const FIX = JSON.parse(fs.readFileSync(path.join(HERE, 'test-fixtures/patchnotes.json'), 'utf8'));
const BOOK = JSON.parse(fs.readFileSync(path.join(HERE, 'test-fixtures/book.json'), 'utf8'));
const clone = v => JSON.parse(JSON.stringify(v));
// 글꼴 줄이기는 fontTools와 woff2용 brotli가 있어야 한다. 없는 서버에서는 빌드 시험을 건너뛴다(tests/글자검사.test.js와 같은 방식)
const 글꼴도구 = () => { try { return spawnSync("python", ["-c", "import fontTools, brotli"], { windowsHide: true }).status === 0; } catch { return false; } };

test('코드 바꾸기: 소문자 · 띄어쓰기 · 하이픈 · 전각 하이픈', () => {
  assert.equal(M.normalizeCode(' abcd-efgh jkmn '), 'ABCDEFGHJKMN');
  assert.equal(M.normalizeCode('ＡＢＣＤ－ＥＦＧＨ'), 'ABCDEFGH');
});

test('코드 꼴: 길이와 쓰지 않는 글자', () => {
  assert.deepEqual(M.codeProblem('AB'), { kind: 'length', n: 2 });
  assert.deepEqual(M.codeProblem('ABCD-EFGH-JKMO'), { kind: 'char', ch: 'O' });
  for (const ch of ['0', '1', 'I', 'L', 'O']) assert.equal(C.READER.alphabet.includes(ch), false, ch);
  assert.equal(M.codeProblem('ABCD-EFGH-JKMN'), null);
});

test('해시: 소금을 붙인 SHA-256, 목록에 없으면 null', async () => {
  const R = { ...C.READER, hashes: [] };
  const h = await M.hashCode('abcd efgh jkmn', R);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, require('node:crypto').createHash('sha256').update(C.READER.salt + 'ABCDEFGHJKMN').digest('hex'));
  assert.equal(await M.checkCode('ABCD-EFGH-JKMN', R), null);
  assert.equal(await M.checkCode('ABCD-EFGH-JKMN', { ...R, hashes: [h] }), h);
  assert.equal(await M.checkCode('ABCD', { ...R, hashes: [h] }), null);
});

test('보관함의 실제 코드가 copy.js 해시와 맞는다(보관함이 있는 PC에서만)', async t => {
  const vault = path.join(os.homedir(), 'Documents/SYNK-보관함/AI매뉴얼/열람코드.txt');
  if (!fs.existsSync(vault)) { t.skip('보관함 없음'); return; }
  const code = (/코드: ([2-9A-Z-]{14})/.exec(fs.readFileSync(vault, 'utf8')) || [])[1];
  assert.ok(code, '보관함 파일에 코드 줄이 없다');
  assert.ok(await M.checkCode(code), '해시가 맞지 않는다');
  assert.ok(!fs.readFileSync(path.join(HERE, 'src/copy.js'), 'utf8').includes(code), 'copy.js에 평문 코드가 있다');
});

test('패치노트 꼴: 시험 자료는 통과', () => {
  assert.deepEqual(M.validatePatchnotes(FIX), []);
});

test('패치노트 꼴: 틀린 것은 멈춘다', () => {
  const bad = (f, re) => { const d = clone(FIX); f(d); const e = M.validatePatchnotes(d); assert.ok(e.some(x => re.test(x)), `${re} 없음: ${e.join(' | ')}`); };
  bad(d => { d.weeks[0].week = '2026-12-22'; }, /월요일/);
  bad(d => { d.weeks[1].week = d.weeks[0].week; }, /겹쳐요/);
  bad(d => { d.weeks.reverse(); }, /맨 앞/);
  bad(d => { d.weeks[0].verdict.light = 'red'; }, /keep/);
  bad(d => { d.weeks[0].waste.why = ' '; }, /waste\.why/);
  bad(d => { d.weeks[0].summary.pop(); }, /세 줄/);
  bad(d => { d.weeks[0].recipe.prompt = 'TODO 나중에'; }, /자리 글/);
  bad(d => { d.weeks[0].extra = 1; }, /모르는 칸/);
  bad(d => { d.weeks[0].revised = { date: '2026-12-20', note: '앞' }; }, /올린 날보다 앞/);
  bad(d => { d.season = { name: '2027년 상반기', start: '2027-01-05', promised: 24 }; }, /season\.start/);
  bad(d => { d.weeks = []; }, /한 주 이상/);
});

test('책 본문 꼴: 스위치 열둘 · 점검표 넷 · 킷 안내', () => {
  assert.deepEqual(M.validateBook(BOOK), []);
  const b = clone(BOOK); b.switches.pop(); b.checklist.push({ id: 'c5', text: '더' });
  const e = M.validateBook(b);
  assert.ok(e.some(x => /열두/.test(x)) && e.some(x => /네 개/.test(x)));
});

test('폴백 넣기: </script> · <!-- 로 끊기지 않는다(D7)', () => {
  const s = M.jsonForScript(FIX.weeks[1]);
  assert.equal(s.includes('<'), false);
  assert.deepEqual(JSON.parse(s), FIX.weeks[1]);
  const html = `<script type="application/json" id="x">${s}</script>`;
  assert.equal((html.match(/<\/script>/g) || []).length, 1);
});

test('보일 주: 실패 · 깨짐 · 옛 JSON(D7)', () => {
  const fb = FIX.weeks[0];
  assert.deepEqual(M.pickWeeks(null, fb), { weeks: [fb], season: null, stale: true });
  assert.equal(M.pickWeeks({ weeks: 'x' }, fb).stale, true);
  const old = { ...FIX, weeks: FIX.weeks.slice(1) };
  const r = M.pickWeeks(old, fb);
  assert.equal(r.stale, false);
  assert.deepEqual(r.weeks.map(w => w.week), FIX.weeks.map(w => w.week));
  assert.deepEqual(M.pickWeeks(FIX, fb).weeks.length, FIX.weeks.length);
});

test('회차 셈(D8)', () => {
  assert.equal(M.countLabel(FIX.weeks, null), '지금까지 3회');
  assert.equal(M.countLabel(FIX.weeks, { name: '2027년 상반기', start: '2027-01-04', promised: 24 }), '2027년 상반기 시작 전');
  const weeks = [{ week: '2027-01-11' }, { week: '2027-01-04' }, { week: '2026-12-28' }];
  assert.equal(M.countLabel(weeks, { name: '2027년 상반기', start: '2027-01-04', promised: 24 }), '2027년 상반기 24회 가운데 2회');
});

test('검색 거르기와 굵게 할 마디', () => {
  assert.equal(M.filterWeeks(FIX.weeks, '').length, 3);
  assert.deepEqual(M.filterWeeks(FIX.weeks, '래퍼').map(w => w.week), ['2026-12-21']);
  assert.deepEqual(M.filterWeeks(FIX.weeks, '규칙   파일').map(w => w.week), ['2026-12-14']);
  assert.equal(M.filterWeeks(FIX.weeks, '없는낱말').length, 0);
  assert.equal(M.filterWeeks(FIX.weeks, 'TODO').length, 0);
  const parts = M.splitHits('규칙 파일을 새 판으로', '파일');
  assert.deepEqual(parts, [{ text: '규칙 ', hit: false }, { text: '파일', hit: true }, { text: '을 새 판으로', hit: false }]);
  assert.equal(M.splitHits('<b>글</b>', '').map(p => p.text).join(''), '<b>글</b>');
});

test('날짜 · 용량 · 링크 코드', () => {
  assert.equal(M.fmtDate('2026-12-07'), '12월 7일');
  assert.deepEqual(M.dateParts('2027-01-04'), ['1월', '4일']);
  assert.equal(M.fmtBytes(1500), '1KB');
  assert.equal(M.fmtBytes(2.5 * 1024 * 1024), '2.5MB');
  assert.equal(M.codeFromHash('#k=ABCD-EFGH-JKMN'), 'ABCD-EFGH-JKMN');
  assert.equal(M.codeFromHash('#week'), null);
  assert.equal(M.codeFromHash('#x=1&k=AB%20CD'), 'AB CD');
});

test('강의장 화면: 주차 제목과 날짜 도장', () => {
  assert.equal(M.weekTitle('2026-12-07'), '12월 1주차 업데이트');
  assert.equal(M.weekTitle('2026-12-21'), '12월 3주차 업데이트');
  assert.equal(M.weekTitle('2026-11-30'), '11월 5주차 업데이트');
  assert.equal(M.weekTitle('2027-01-04'), '1월 1주차 업데이트');
  assert.equal(M.weekTitle('틀림'), '');
  assert.equal(M.stamp('2026-12-23'), '12.23');
  assert.equal(M.stamp('2027-01-04'), '1.4');
});

test('점검표 저장 값 읽기', () => {
  assert.deepEqual([...M.readChecks('["c1","zz","c3"]', BOOK.checklist)], ['c1', 'c3']);
  assert.deepEqual([...M.readChecks('깨짐', BOOK.checklist)], []);
});

test('메일 폼 값: 사전예약과 같은 폼 · 고정 문장 · 세 줄 꼴(D4)', () => {
  for (const k of ['action', 'email', 'type', 'body', 'consent', 'consentValue']) assert.equal(C.FORM[k], RESERVE.FORM[k], k);
  assert.equal(C.FORM.typeValue, RESERVE.FORM.typeValue);
  assert.equal(C.MAIL.open, false, 'Phase 1은 꺼서 낸다(D2)');
  const p = M.buildPayload(' reader@example.com ', 'ai-manual-qr');
  assert.equal(p.get(C.FORM.email), 'reader@example.com');
  assert.equal(p.get(C.FORM.body), '[AI 매뉴얼 주간 요약]\n동의: 주간 요약 메일 수신(웹북 안내 v1)\n들어온 곳: ai-manual-qr · 화면 언어 한국어');
  assert.equal(M.fromKey('?from=Bad Key!'), 'direct');
  assert.equal(M.fromKey('?from=ai-manual'), 'ai-manual');
  assert.equal(M.validEmail('a@b.co'), true);
  assert.equal(M.validEmail('가@b.co'), false);
});

test('킷 ZIP 읽기: CP949 한글 이름 · UTF-8 깃발 · CRLF · BOM(D10)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-kit-'));
  const zip = path.join(tmp, 'k.zip');
  const py = [
    'import zipfile,sys',
    'z=zipfile.ZipFile(sys.argv[1],"w")',
    // 윈도에서 만든 ZIP처럼 이름을 CP949 바이트로, UTF-8 깃발 없이 쓴다
    'class W(zipfile.ZipInfo):',
    '    def _encodeFilenameFlags(self): return self.filename.encode("cp949"), self.flag_bits & ~0x800',
    'z.writestr(W("하네스/규칙.md"), "줄1\\r\\n줄2\\r\\n".encode("utf-8"))',
    'z.writestr("하네스/안내.md", b"\\xef\\xbb\\xbf# \\xec\\x95\\x88\\xeb\\x82\\xb4\\n")',
    'z.writestr("하네스/.gitignore", b"node_modules/\\n")',
    'z.writestr("__MACOSX/x", b"x")',
    'z.writestr("하네스/.DS_Store", b"x")',
    'z.close()',
  ].join('\n');
  let r = spawnSync('python', ['-c', py, zip], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  r = spawnSync('python', [path.join(HERE, 'kit.py'), 'read', zip], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  assert.equal(r.status, 0, r.stderr);
  const files = JSON.parse(r.stdout).files;
  assert.deepEqual(files.map(f => f.path), ['하네스/규칙.md', '하네스/안내.md', '하네스/.gitignore']);
  assert.equal(files[0].text, '줄1\r\n줄2\r\n');
  assert.equal(files[1].text, '# 안내\n');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('시험 자료 빌드: 폴백 · 토큰 · 글꼴 이름 · 킷 여섯', { skip: !글꼴도구() && 'python fontTools · brotli 없음' }, () => {
  const r = spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--시험자료'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const out = path.join(HERE, 'qa/build/ai/manual');
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.match(html, /<meta name="robots" content="noindex">/);
  for (const ref of ['manual.css?v=', 'copy.js?v=', 'manual.js?v=', 'manual-sans.woff2?v=', 'data/patchnotes.json?v=', 'data/kit.json?v=', 'assets/hall.webp?v=']) assert.ok(html.includes(ref), ref);
  assert.ok(fs.existsSync(path.join(out, 'assets/hall.webp')), '강의장 그림을 이 쪽에 옮겼다');
  assert.equal(/\/assets\/v1[12]\//.test(html), false, '공용 v11 · v12 파일에 기대지 않는다(강의실 판)');
  const fb = /<script type="application\/json" id="pn-fallback">([^<]*)<\/script>/.exec(html);
  assert.ok(fb, '폴백 자리');
  assert.deepEqual(JSON.parse(fb[1]), FIX.weeks[0]);
  assert.equal((html.match(/<\/script>/g) || []).length, (html.match(/<script/g) || []).length, '스크립트가 끊기지 않았다');
  assert.equal(html.includes('mailto:'), false, '메일 링크를 두지 않는다(D3)');
  assert.equal(html.includes('/en/'), false, '영어 링크를 두지 않는다(D11)');
  assert.equal(/visit-count|social-conversion/.test(html), false, '방문 기록 스크립트를 옮기지 않는다');
  const kit = JSON.parse(fs.readFileSync(path.join(out, 'data/kit.json'), 'utf8'));
  assert.equal(kit.files.length, 6);
  assert.ok(fs.existsSync(path.join(out, C.KIT.file)));
  const names = spawnSync('python', ['-c', 'import sys\nfrom fontTools.ttLib import TTFont\nprint("|".join(r.toUnicode() for r in TTFont(sys.argv[1])["name"].names if r.nameID in (1,4,6)))', path.join(out, 'assets/manual-sans.woff2')], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  assert.equal(names.status, 0, names.stderr);
  assert.ok(!/SUIT/.test(names.stdout) && /SYNK Manual Sans/.test(names.stdout), names.stdout);
});

test('사전예약 판(12-01): 자료 없이 정적 쪽을 짓고 책 판의 자리 · 자료 · 스크립트를 싣지 않는다', t => {
  if (!C.PREORDER.on) { t.skip('사전예약 판이 꺼져 있다'); return; }
  if (!글꼴도구()) { t.skip('fontTools · brotli가 없다'); return; }
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-pre-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const r = spawnSync(process.execPath, [path.join(HERE, 'build.mjs')], { encoding: 'utf8', env: { ...process.env, SYNK_MANUAL_OUT: out } });
  assert.equal(r.status, 0, r.stderr);
  const dir = path.join(out, 'ai', 'manual');
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  assert.match(html, /<span class="num">2027\.2<\/span> 출시/);
  assert.match(html, /현재 사전예약 중/);
  assert.match(html, /<meta name="synk-visit-scope" content="excluded">/, '방문 기록 스크립트를 싣지 않는 독립 쪽(설계 D3)이라 방문 측정에서 뺀다');
  assert.doesNotMatch(html, /id="gate"|src="(copy|manual)\.js|<!--BUILD:DATA-->|pn-fallback|<!--\/?(FULL|PRE)-->/);
  for (const f of ['hall.webp', 'book-blur.webp', 'peek-wide.webp', 'peek-tall.webp', 'manual-sans.woff2']) assert.match(html, new RegExp(`assets/${f.replace('.', '\\.')}\\?v=[0-9a-f]{12}`), f);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['assets', 'index.html', 'manual.css'], '자료 · 킷 · 스크립트를 싣지 않는다');
  assert.doesNotMatch(html, /<!--/, '원천 주석(내부 메모)을 싣지 않는다');
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'manual.css'), 'utf8'), /\/\*/, 'CSS 주석도 싣지 않는다');
});

test('책 판 실제 빌드는 실제 자료가 없으면 멈춘다', t => {
  if (fs.existsSync(path.join(HERE, 'src/data/patchnotes.json'))) { t.skip('실제 자료가 있다'); return; }
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-full-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const r = spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--책판'], { encoding: 'utf8', env: { ...process.env, SYNK_MANUAL_OUT: out } });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /패치노트 파일이 없어요/);
});
