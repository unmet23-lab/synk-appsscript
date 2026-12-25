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
const P = require('./src/preorder.js');
const RESERVE = require('../synk-reserve/src/copy.js');
const FIX = JSON.parse(fs.readFileSync(path.join(HERE, 'test-fixtures/patchnotes.json'), 'utf8'));
const BOOK = JSON.parse(fs.readFileSync(path.join(HERE, 'test-fixtures/book.json'), 'utf8'));
const REAL_KIT_DIR = path.join(HERE, 'src/kit/하네스_스타터킷');
const { kitFiles } = require('./kit-files.cjs');
const clone = v => JSON.parse(JSON.stringify(v));
// 대외 글 확정 문구(12-09 네온 확정, 한 글자도 바꾸지 않는다)
const SOLIO_TIP_TEXT = '폴더를 직접 만들고 매번 복사하는 과정이 번거로우시다면, 책 부록 2의 열람 코드로 솔리오 PC 앱에 연결해 보세요. 작업 폴더 11종 자동 설치와 주간 레시피 바로 실행을 함께 쓰실 수 있습니다.';
const SOLIO_TIP = `<p>${SOLIO_TIP_TEXT}</p>\n          <a class="go arr" href="/reserve/solio/?lang=ko&amp;from=ai-manual-kit">솔리오 앱 안내 보기</a>`;
const SOLIO_BRIDGE = '<b class="arr">솔리오, 1인 기업 AI 업무 앱</b><span>책 열람 코드로 연결하면 작업 폴더 11종 자동 설치와 주간 레시피 바로 실행, 독자 전용 30일 체험 혜택을 함께 쓰실 수 있습니다.</span>';
const CHANNELS = path.join(HERE, 'src/data/channels.json');
const realChannels = () => realJSON('src/data/channels.json');
const 채널점검 = (args, file) => spawnSync(process.execPath, [path.join(HERE, 'qa/채널점검.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, ...(file ? { SYNK_CHANNELS_FILE: file } : {}) } });
const tmpChannels = (t, f = d => d) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-channels-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'channels.json');
  fs.writeFileSync(file, JSON.stringify(f(realChannels()), null, 2) + '\n');
  return file;
};
// 본편 자료는 커밋되어 있어야 한다. 없으면 건너뛰지 않고 실패한다(설계 E17).
const realJSON = rel => { const f = path.join(HERE, rel); assert.ok(fs.existsSync(f), `${rel}이 없다(본편 자료는 커밋되어 있어야 한다)`); return JSON.parse(fs.readFileSync(f, 'utf8')); };
const realBook = () => realJSON('src/data/book.json');
const realPatch = () => realJSON('src/data/patchnotes.json');
const realBookEn = () => realJSON('src/data/book.en.json');
const realPatchEn = () => realJSON('src/data/patchnotes.en.json');
const py = args => spawnSync('python', args, { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
const 파이썬 = (() => { try { return spawnSync('python', ['-c', '1'], { windowsHide: true }).status === 0; } catch { return false; } })();
// 글꼴 줄이기는 fontTools와 woff2용 brotli가 있어야 한다. 없는 서버에서는 빌드 시험을 건너뛴다(tests/글자검사.test.js와 같은 방식)
const 글꼴도구 = () => { try { return spawnSync("python", ["-c", "import fontTools, brotli"], { windowsHide: true }).status === 0; } catch { return false; } };
// 폴더 안 모든 파일을 하위 폴더까지: { rel, fsPath }. rel은 / 구분 상대 경로를 NFC로 맞춘 이름(보고 · 견주기용)이고,
// fsPath는 디스크가 돌려준 이름 그대로의 경로다. NFD로 저장하는 파일 체계(맥 등)에서도 다시 열 수 있게 fsPath로 읽는다(GA4). 킷은 폴더 넷과 맨 위 파일이다(책 8장 · 부록 2)
// 킷 원본의 CLAUDE.md · AGENTS.md · GEMINI.md는 .tmpl을 붙여 두므로, ZIP 항목과 견줄 때는 kitFiles(끝 .tmpl을 뗀 이름)를 쓴다.
const walkFiles = (dir, base = '') => fs.readdirSync(dir).flatMap(n => {
  const fsPath = path.join(dir, n), rel = (base ? `${base}/${n}` : n).normalize('NFC');
  return fs.statSync(fsPath).isDirectory() ? walkFiles(fsPath, rel) : [{ rel, fsPath }];
});
const fixKit = () => kitFiles(path.join(HERE, 'test-fixtures/kit')).map(f => ({ name: f.name, path: `하네스_스타터킷/${f.name}`, text: fs.readFileSync(f.fsPath, 'utf8') }));
// 실제 킷 ZIP은 커밋하지 않고 빌드처럼 원본 폴더로 그때그때 짓는다(저장 용량 규칙, 12-04). 시험이 끝나면 지운다.
const realZip = t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-realkit-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const zip = path.join(tmp, 'harness-starter-kit-v1.3.zip');
  const r = py([path.join(HERE, 'kit.py'), 'make', REAL_KIT_DIR, zip]);
  assert.equal(r.status, 0, r.stderr);
  return zip;
};

test('코드 바꾸기: 소문자 · 띄어쓰기 · 하이픈 · 전각 하이픈', () => {
  assert.equal(M.normalizeCode(' abcd-efgh jkmn '), 'ABCDEFGHJKMN');
  assert.equal(M.normalizeCode('ＡＢＣＤ－ＥＦＧＨ'), 'ABCDEFGH');
});

test('코드 꼴: 길이와 쓰지 않는 글자', () => {
  assert.deepEqual(M.codeProblem('AB'), { kind: 'length', n: 2 });
  assert.deepEqual(M.codeProblem('ABCD-EFGH-JKMO'), { kind: 'char', ch: 'O' });
  for (const ch of ['0', '1', 'I', 'L', 'O']) assert.equal(C.READER.alphabet.includes(ch), false, ch);
  assert.equal(M.codeProblem('ABCD-EFGH-JKMN'), null);
  // L은 개인 코드에 쓰인다. 앞의 SYNK를 잘못 적거나 빠뜨려도 없는 글자가 아니라 틀린 코드나 길이로 알린다
  for (const ok of ['SYNK-TLST-2345', '5YNK-TLST-2345', 'SYMK-TLST-2345']) assert.equal(M.codeProblem(ok), null, ok);
  assert.deepEqual(M.codeProblem('YNK-TLST-2345'), { kind: 'length', n: 11 });
  assert.deepEqual(M.codeProblem('SYNK-TLST-234I'), { kind: 'char', ch: 'I' });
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

// 이름은 tools/conditional-qa/cases.json S256에 등록되어 있다. 바꾸면 그 등록도 같은 커밋에서 바꿔야 한다. 평문 코드가 이 폴더 어디에도 없는지도 함께 본다.
test('보관함의 실제 코드가 copy.js 해시와 맞는다(보관함이 있는 PC에서만)', async t => {
  const vault = path.join(os.homedir(), 'Documents/SYNK-보관함/AI매뉴얼/열람코드.txt');
  if (!fs.existsSync(vault)) { t.skip('보관함 없음'); return; }
  const code = (/코드: ([2-9A-Z-]{14})/.exec(fs.readFileSync(vault, 'utf8')) || [])[1];
  assert.ok(code, '보관함 파일에 코드 줄이 없다');
  assert.ok(await M.checkCode(code), '해시가 맞지 않는다');
  const plain = M.normalizeCode(code);
  // 공개 저장소에 오를 이 폴더의 파일 모두(git이 추적하거나, 추적하지 않아도 무시하지 않는 것)를 본다. 그림 · 글꼴 같은 바이너리는 건너뛰고,
  // 독자가 받는 킷 ZIP은 빌드처럼 원본 폴더로 지어 풀어서 본다.
  const ls = spawnSync('git', ['ls-files', '-z', '-co', '--exclude-standard', '--', '.'], { cwd: HERE, encoding: 'utf8' });
  assert.equal(ls.status, 0, ls.stderr);
  // 지운 파일은 커밋 전까지 목록에 남으므로 지금 있는 파일만 읽는다
  const files = ls.stdout.split('\0').filter(Boolean).filter(f => fs.existsSync(path.join(HERE, f)));
  for (const must of ['src/manual.css', 'src/data/book.json', 'build.mjs']) assert.ok(files.includes(must), `파일 목록에 ${must}가 없다`);
  const texts = [];
  for (const f of files) {
    const buf = fs.readFileSync(path.join(HERE, f));
    if (!buf.subarray(0, 8000).includes(0)) texts.push([f, buf.toString('utf8')]);
  }
  if (파이썬) {
    const z = py([path.join(HERE, 'kit.py'), 'read', realZip(t)]);
    assert.equal(z.status, 0, z.stderr);
    for (const k of JSON.parse(z.stdout).files) texts.push([`ZIP ${k.path}`, k.text]);
  }
  for (const [f, text] of texts) assert.ok(!text.includes(code) && !M.normalizeCode(text).includes(plain), `${f}에 평문 코드가 있다`);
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

test('책 본문 꼴(판 2): 시험 자료는 통과', () => {
  assert.deepEqual(M.validateBook(BOOK), []);
});

test('책 본문 꼴(판 2): 틀린 것은 멈춘다(설계 E13)', () => {
  const bad = (f, re) => { const d = clone(BOOK); f(d); const e = M.validateBook(d); assert.ok(e.some(x => re.test(x)), `${re} 없음: ${e.join(' | ')}`); };
  bad(d => { d.version = 1; }, /^version: 2여야/);
  bad(d => { d.extra = 1; }, /^book\.extra: 모르는 칸/);
  // 요청문 열둘
  bad(d => { d.switches.pop(); }, /^switches: 12개여야 해요\(지금 11개\)/);
  bad(d => { d.switches[0].group = 'nope'; }, /없는 묶음이에요\(nope\)/);
  bad(d => { d.switches[0].ready = ' '; }, /^switches\[0\]\.ready: 비었어요/);
  bad(d => { delete d.switches[0].guard; }, /^switches\[0\]\.guard: 비었어요/);
  bad(d => { d.switches[1].id = 's01'; }, /겹쳐요\(s01\)/);
  bad(d => { d.switches[0].id = 'S01'; }, /영소문자/);
  bad(d => { d.switches[0].extra = 1; }, /^switches\[0\]\.extra: 모르는 칸/);
  bad(d => { d.groups.push({ id: 'empty', name: '빈 묶음', from: '책' }); }, /^groups\(empty\): 요청문이 하나도 없어요/);
  // 점검표 넷 × 네다섯 항목, 항목 id는 목록을 건너 겹치지 않는다
  bad(d => { d.checklists.pop(); }, /^checklists: 4개여야 해요/);
  bad(d => { d.checklists[3].items.push({ id: 'c6', text: '더' }); }, /^checklists\[3\]\.items: 4~5개여야 해요\(지금 6개\)/);
  bad(d => { d.checklists[0].items.pop(); }, /^checklists\[0\]\.items: 4~5개여야 해요\(지금 3개\)/);
  bad(d => { d.checklists[1].items[0].id = 'w1'; }, /겹쳐요\(w1\)/);
  bad(d => { delete d.checklists[0].from; }, /^checklists\[0\]\.from: 비었어요/);
  // 킷
  bad(d => { d.kit.files.pop(); }, /^kit\.files: 11개여야 해요\(지금 10개\)/);
  bad(d => { d.kit.files[1].name = d.kit.files[0].name.normalize('NFD'); }, /^kit\.files\[1\]\.name: 겹쳐요/);
  bad(d => { d.kit.howto = []; }, /^kit\.howto/);
  // 실습
  bad(d => { delete d.lab; }, /^lab: 객체여야 해요/);
  bad(d => { d.lab.frame.empty = '아직\n안 정함'; }, /^lab\.frame\.empty: \[ \] 괄호와 줄바꿈/);
  bad(d => { d.lab.frame.situation = '내\r상황'; }, /^lab\.frame\.situation: \[ \] 괄호와 줄바꿈/);   // CR 하나만 있어도(GPT C10)
  bad(d => { delete d.lab.frame.close; }, /^lab\.frame\.close: 비었어요/);
  bad(d => { d.lab.roles.pop(); }, /^lab\.roles: 4개여야 해요/);
  bad(d => { d.lab.roles.pop(); }, /없는 직무예요\(dev\)/);
  bad(d => { d.lab.tasks[4].role = 'shop'; }, /^lab\.roles\(shop\): 일이 넷이어야 해요\(지금 5\)/);
  bad(d => { d.lab.tasks[0].fields[1].key = 'item'; }, /겹쳐요\(item\)/);
  bad(d => { d.lab.tasks[0].fields[0].key = 'Item'; }, /영소문자와 숫자/);
  bad(d => { d.lab.tasks[0].fields[0].label = '파는 상품]'; }, /label: \[ \] 괄호와 줄바꿈/);
  bad(d => { d.lab.tasks[0].fields = []; }, /fields: 1~4개여야/);
  bad(d => { d.lab.tasks[0].fields.push({ key: 'a', label: '가', hint: '가' }, { key: 'b', label: '나', hint: '나' }); }, /fields: 1~4개여야 해요\(지금 5개\)/);
  bad(d => { d.lab.tasks[0].make = ['하나']; }, /make: 둘~다섯 줄/);
  bad(d => { d.lab.tasks[0].steps.length = 2; }, /steps: 3~6개여야/);
  bad(d => { d.lab.tasks[0].steps[1].see = 's99'; }, /없는 요청문이에요\(s99\)/);
  bad(d => { d.lab.tasks[0].steps[2].check = 'zz'; }, /없는 점검표예요\(zz\)/);
  bad(d => { d.lab.tasks[0].steps[1].check = 'ship'; }, /see와 check를 함께 두지 않아요/);
  bad(d => { d.lab.tasks[0].rules.push('nope'); }, /없는 규칙이에요\(nope\)/);
  bad(d => { d.lab.tasks[0].rules.push('secret'); }, /rules: 겹쳐요/);
  bad(d => { d.lab.rules[0].file = '.gitignore'; }, /CLAUDE\.md 또는 01_brand\/brand_voice\.md 또는 02_rules\/anti_patterns\.md 또는 02_rules\/workflow_rules\.md여야/);
  bad(d => { d.lab.rules[0].file = '규칙.md'; }, /^lab\.rules\[0\]\.file: CLAUDE\.md 또는/);   // 옛 평면 킷(v1.2)의 이름은 받지 않는다
  bad(d => { d.lab.tasks[0].ask = '{item}의 상세페이지를 써 줘.'; }, /\{열쇠\}는 쓰지 않아요/);
  bad(d => { d.lab.tasks[0].make[0] = '{tone} 말투로'; }, /\{열쇠\}는 쓰지 않아요/);
  bad(d => { d.lab.tasks[0].extra = 1; }, /모르는 칸/);
  bad(d => { d.lab.tasks[0].steps[0].note = '더'; }, /steps\[0\]\.note: 모르는 칸/);
  // 자리 글
  bad(d => { d.switches[0].prompt = 'TODO 채우기'; }, /자리 글/);
  bad(d => { d.lab.tasks[0].fields[0].hint = '여기에 적기'; }, /자리 글/);
});

test('킷 대조: 실습 규칙 글과 점검표 항목 글이 킷 파일에 글자 그대로 있다(설계 「스타터 킷」)', () => {
  assert.deepEqual(M.validateKit(BOOK, fixKit()), []);
  const bad = (f, re) => { const files = fixKit(); f(files); const e = M.validateKit(BOOK, files); assert.ok(e.some(x => re.test(x)), `${re} 없음: ${e.join(' | ')}`); };
  bad(fs_ => { const f = fs_.find(x => x.name === 'CLAUDE.md'); f.text = f.text.replace('지우기 전에 묻는다.', '지우기 전에 물어본다.'); }, /^규칙 noerase: CLAUDE\.md에 같은 글이 없어요/);
  bad(fs_ => { const f = fs_.find(x => x.name === '02_rules/anti_patterns.md'); f.text = ''; }, /^규칙 secret: 02_rules\/anti_patterns\.md에 같은 글이 없어요/);
  bad(fs_ => { const f = fs_.find(x => x.name === '02_rules/workflow_rules.md'); f.name = 'workflow_rules.md'; }, /^규칙 planfirst: 킷에 02_rules\/workflow_rules\.md이 없어요/);
  bad(fs_ => { const f = fs_.find(x => x.name === '점검표.md'); f.text = f.text.replace('휴대폰 화면으로', '폰으로'); }, /^점검표 c3: /);
  bad(fs_ => { fs_[0].text = fs_[0].text.replace(/\n/g, '\r\n'); }, /줄끝이 LF여야/);
  bad(fs_ => { fs_.push({ name: '더.md', path: '하네스_스타터킷/더.md', text: '' }); }, /^book\.json에 없는 파일: 더\.md/);
  bad(fs_ => { fs_.splice(fs_.findIndex(x => x.name === '.gitignore'), 1); }, /^ZIP에 없는 파일: \.gitignore/);
  // 맨 위 폴더는 하나: 하위 폴더(01_brand/…)는 되고, 맨 위에 놓인 파일 · 다른 맨 위 폴더 · 빈 조각은 막는다
  assert.ok(fixKit().some(f => f.path === '하네스_스타터킷/01_brand/brand_voice.md'), '하위 폴더 파일의 path는 맨 위 폴더부터');
  bad(fs_ => { fs_[0].path = fs_[0].name; }, /한 폴더 안에/);
  bad(fs_ => { const f = fs_.find(x => x.name === '02_rules/anti_patterns.md'); f.path = f.name; }, /한 폴더 안에 있어야 해요: .*02_rules/);
  bad(fs_ => { fs_[1].path = `다른폴더/${fs_[1].name}`; }, /한 폴더 안에 있어야 해요: .*다른폴더/);
  bad(fs_ => { fs_[1].path = `하네스_스타터킷//${fs_[1].name}`; }, /한 폴더 안에/);
  assert.deepEqual(M.validateKit(BOOK, 'x'), ['킷 파일 목록이 아니에요']);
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

test('채우기는 자기 열쇠만 쓴다(constructor 따위가 함수 글을 넣지 않는다, 설계 E13)', () => {
  assert.equal(M.fill('{constructor}{n}{toString}', { n: 1 }), '{constructor}1{toString}');
  assert.equal(M.fill('{a}', null), '{a}');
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

test('구역 주소 읽기: 구역 · 요청문 칸 · 점검표 탭(설계 E12)', () => {
  assert.deepEqual(M.parseRoute('#lab'), { section: 'lab' });
  assert.deepEqual(M.parseRoute('#week'), { section: 'week' });
  assert.deepEqual(M.parseRoute('#sw-s04'), { section: 'switches', sw: 's04' });
  assert.deepEqual(M.parseRoute('#check-ship'), { section: 'check', list: 'ship' });
  for (const h of ['', '#', '#k=ABCD', '#sw-', '#check-', '#Lab', '#nope', '#lab-x', 'lab', '#sw-s04 ']) assert.equal(M.parseRoute(h), null, h);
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

test('점검표 저장 값 읽기: 네 목록의 합집합으로 거른다(설계 E3)', () => {
  const all = BOOK.checklists.flatMap(c => c.items);
  assert.deepEqual([...M.readChecks('["c1","zz","w1","a3"]', all)], ['c1', 'w1', 'a3']);
  assert.deepEqual([...M.readChecks('깨짐', all)], []);
  assert.deepEqual([...M.readChecks('{"c1":true}', all)], []);
  // 한 목록만 고른 옛 저장 값(c1~c4)도 그대로 읽힌다
  assert.deepEqual([...M.readChecks('["c1","c2","c3","c4"]', all)], ['c1', 'c2', 'c3', 'c4']);
});

test('칸 값 다듬기: 줄바꿈 · 탭 · 제어 문자 · 120자(코드 포인트, 설계 E23)', () => {
  assert.equal(M.cleanValue('  딸기\n\n잼\t200g  '), '딸기 잼 200g');
  assert.equal(M.cleanValue('a\u0000b\u0007c\u001bd\u007f'), 'abcd');
  assert.equal(M.cleanValue(null), '');
  assert.equal(M.cleanValue(undefined), '');
  assert.equal(M.cleanValue(12), '12');
  assert.equal(Array.from(M.cleanValue('가'.repeat(130))).length, 120);
  const emo = M.cleanValue('a'.repeat(119) + '😀😀');
  assert.equal(emo, 'a'.repeat(119) + '😀', '이모지를 반으로 자르지 않는다');
  assert.doesNotMatch(emo, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  assert.equal(M.cleanValue('a'.repeat(119) + ' b'), 'a'.repeat(119), '자른 뒤 끝 빈칸을 지운다');
  assert.equal(M.clipRaw(' 앞뒤 '), ' 앞뒤 ');
  assert.equal(M.clipRaw(3), '');
  assert.equal(Array.from(M.clipRaw('😀'.repeat(130))).length, 120);
});

test('실습 요청문: [내 상황] 줄 · 빈 칸 표시 · 만들 것 · 지킬 것 · 닫는 글 · 굵게 볼 소제목 줄(설계 E2)', () => {
  const s = M.buildLab(BOOK, 'shop-detail', { item: '  딸기잼\n200g ', tone: '' });
  assert.equal(s, [
    '내 가게 상품의 상세페이지 글을 써 줘.',
    '',
    '[내 상황]',
    '- 파는 상품: 딸기잼 200g',
    '- 주로 사는 손님: [아직 안 정함]',
    '- 말투: [아직 안 정함]',
    '',
    '[만들어 줄 것]',
    '1. 손님이 멈추는 첫 줄 세 가지',
    '2. 사진마다 붙일 설명 다섯 줄',
    '',
    '[지킬 것]',
    '- 작업 폴더에 CLAUDE.md와 02_rules 폴더 규칙이 있으면 먼저 읽고 함께 지킨다.',
    '- 비밀값은 적지 않는다.',
    '- 끝나면 확인한다.',
    '',
    BOOK.lab.frame.close,
  ].join('\n'));
  // 칸 값은 글 속에 끼우지 않는다: {shop} 꼴 글이나 꺾쇠도 적은 그대로 한 줄에 들어간다
  const r = M.buildLab(BOOK, 'shop-review', { review: '{shop} 최고 <b>맛</b>', shop: '달빛잼' });
  assert.ok(r.includes('- 받은 리뷰: {shop} 최고 <b>맛</b>\n- 가게 이름: 달빛잼'), r);
  assert.equal(M.buildLab(BOOK, 'nope', {}), '');
  assert.equal(M.buildLab({}, 'shop-detail', {}), '');
  // 화면은 한 줄 전체가 [이름]인 소제목 줄만 굵게 본다. 적은 값이 [ ]만으로 되어 있어도 「- 라벨: 값」 줄 안이라 소제목이 되지 않는다
  const parts = M.promptParts(M.buildLab(BOOK, 'shop-detail', { item: '[내 상황]', tone: '[지킬 것] <b>x</b>' }));
  assert.deepEqual(parts.filter(p => p.head).map(p => p.text), ['[내 상황]', '[만들어 줄 것]', '[지킬 것]']);
  assert.equal(parts.map(p => p.text).join('\n'), M.buildLab(BOOK, 'shop-detail', { item: '[내 상황]', tone: '[지킬 것] <b>x</b>' }));
  assert.deepEqual(M.promptParts('[a]\n[a] b\n[[a]]\n - [a]\n'), [{ text: '[a]', head: true }, { text: '[a] b', head: false }, { text: '[[a]]', head: false }, { text: ' - [a]', head: false }, { text: '', head: false }]);
  assert.deepEqual(M.promptParts(null), [{ text: '', head: false }]);
});

test('실습: constructor 같은 열쇠가 함수 글을 넣지 않는다(설계 E13)', () => {
  const b = clone(BOOK);
  b.lab.tasks[0].fields[0].key = 'constructor';
  assert.deepEqual(M.validateBook(b), []);
  const s = M.buildLab(b, 'shop-detail', {});
  assert.match(s, /- 파는 상품: \[아직 안 정함\]/);
  assert.doesNotMatch(s, /function|native code/);
  const st = M.readLab(JSON.stringify({ drafts: { 'shop-detail': { constructor: 'x', toString: 'y' } } }), b);
  assert.deepEqual(st.drafts, { 'shop-detail': { constructor: 'x' } });
  assert.deepEqual(M.readLab(JSON.stringify({ drafts: { constructor: { item: 'x' } } }), BOOK).drafts, {});
});

test('실습 저장 값 읽기: 깨짐 · 모르는 일과 칸 · 서명 · 범위 · 여섯 개(설계 E19)', () => {
  const d = M.readLab(null, BOOK);
  assert.deepEqual(d, { role: 'shop', task: 'shop-detail', drafts: {}, done: {}, saved: [] });
  assert.deepEqual(M.readLab('{깨짐', BOOK), d);
  assert.deepEqual(M.readLab('[1,2]', BOOK), d);
  assert.deepEqual(M.readLab('"글"', BOOK), d);
  assert.equal(M.readLab(JSON.stringify({ cur: { role: 'shop', task: 'dev-bug' } }), BOOK).role, 'dev', '일이 맞으면 직무는 일을 따른다');
  const o = M.readLab(JSON.stringify({ cur: { role: 'office', task: 'nope' } }), BOOK);
  assert.deepEqual([o.role, o.task], ['office', 'office-sheet']);
  const t0 = BOOK.lab.tasks[0];
  const raw = {
    drafts: { 'shop-detail': { item: '가'.repeat(130), buyer: 3, tone: '   ', zz: 'x' }, nope: { item: 'x' } },
    done: { 'shop-detail': { sig: M.stepsSig(t0), steps: [2, 0, 0, 9, -1, 1.5, '1'] }, 'shop-review': { sig: 'deadbeef', steps: [0] } },
    saved: Array.from({ length: 8 }, (_, i) => ({ task: 'shop-detail', values: { item: `v${i}`, zz: 'x' }, at: '2026-12-04' })),
  };
  // 날짜가 글자가 아니면(한 칸짜리 배열처럼 정규식은 통과하는 꼴도) 버린다. 남기면 지우기 단추가 그 줄을 못 찾는다
  raw.saved.splice(1, 0, { task: 'shop-detail', values: {}, at: '12월 4일' }, { task: 'nope', values: {}, at: '2026-12-04' }, null, { task: 'shop-detail', values: { item: '배열 날짜' }, at: ['2026-12-04'] });
  const s = M.readLab(JSON.stringify(raw), BOOK);
  assert.deepEqual(s.drafts, { 'shop-detail': { item: '가'.repeat(120) } });
  assert.deepEqual(s.done, { 'shop-detail': { sig: M.stepsSig(t0), steps: [0, 2] } });
  assert.deepEqual(s.saved.map(e => e.values), ['v0', 'v1', 'v2', 'v3', 'v4', 'v5'].map(item => ({ item })));
  assert.deepEqual(M.readLab(M.labJSON(s), BOOK), s, '저장 꼴로 쓰고 다시 읽어도 같다');
  assert.equal(JSON.parse(M.labJSON(s)).v, 1);
});

test('실습 저장: 같은 값은 합쳐 앞으로, 일곱째는 가장 옛것을 버린다(설계 E11)', () => {
  const e = (item, at) => ({ task: 'shop-detail', values: { item }, at });
  let r = M.saveLab([], e('a', '2026-12-01'));
  assert.deepEqual(r, { saved: [e('a', '2026-12-01')], dropped: 0, merged: false });
  r = M.saveLab(r.saved, e('b', '2026-12-02'));
  r = M.saveLab(r.saved, e('a', '2026-12-03'));
  assert.equal(r.merged, true);
  assert.deepEqual(r.saved.map(x => x.values.item + x.at), ['a2026-12-03', 'b2026-12-02']);
  let s = r.saved;
  for (const x of ['c', 'd', 'e', 'f']) s = M.saveLab(s, e(x, '2026-12-04')).saved;
  assert.equal(s.length, 6);
  r = M.saveLab(s, e('g', '2026-12-05'));
  assert.equal(r.dropped, 1);
  assert.deepEqual(r.saved.map(x => x.values.item), ['g', 'f', 'e', 'd', 'c', 'a']);
  const v = { item: 'x' };
  const r2 = M.saveLab([], { task: 'shop-detail', values: v, at: '2026-12-05' });
  v.item = 'y';
  assert.equal(r2.saved[0].values.item, 'x', '값을 베껴 둔다');
  assert.equal(M.sameValues({ a: '1', b: '2' }, { b: '2', a: '1' }), true);
  assert.equal(M.sameValues({ a: '1' }, { a: '1', b: '' }), false);
});

test('실습: 저장한 요청문마다 체크를 따로 기억한다(GPT C4)', () => {
  const t0 = BOOK.lab.tasks[0], sig = M.stepsSig(t0), id = t0.id;
  // 읽기: 서명이 같은 체크만, 순서 수 안의 정수만 남긴다
  const raw = { saved: [
    { task: id, values: { item: 'a' }, at: '2026-12-04', done: { sig, steps: [2, 0, 0, 99, -1, 1.5] } },
    { task: id, values: { item: 'b' }, at: '2026-12-04', done: { sig: 'deadbeef', steps: [0] } },
    { task: id, values: { item: 'c' }, at: '2026-12-04', done: { sig, steps: [] } },
  ] };
  const s = M.readLab(JSON.stringify(raw), BOOK);
  assert.deepEqual(s.saved.map(x => x.done || null), [{ sig, steps: [0, 2] }, null, null]);
  assert.deepEqual(M.readLab(M.labJSON(s), BOOK), s, '저장 꼴로 쓰고 다시 읽어도 같다');
  // 저장: 지금 체크를 그 저장본에 함께 남기고(베껴 둔다), 같은 값을 다시 저장하면 새 체크로 바뀐다
  const done = { sig, steps: [1] };
  let r = M.saveLab([], { task: id, values: { item: 'a' }, at: '2026-12-04', done });
  done.steps.push(2);
  assert.deepEqual(r.saved[0].done, { sig, steps: [1] });
  r = M.saveLab(r.saved, { task: id, values: { item: 'a' }, at: '2026-12-05', done: null });
  assert.equal(r.merged, true);
  assert.equal('done' in r.saved[0], false, '체크가 없으면 done 칸을 두지 않는다');
  // 체크를 바꾸면 지금 값과 같은 저장본의 체크만 따라 바뀐다
  const st = { drafts: { [id]: { item: ' b ' } }, done: { [id]: { sig, steps: [3] } }, saved: s.saved };
  const synced = M.syncSavedDone(BOOK, st, id);
  assert.deepEqual(synced.map(x => x.done || null), [{ sig, steps: [0, 2] }, { sig, steps: [3] }, null]);
  assert.equal(s.saved[1].done, undefined, '받은 목록은 고치지 않는다');
  assert.deepEqual(M.syncSavedDone(BOOK, { drafts: { [id]: { item: 'a' } }, done: {}, saved: s.saved }, id)[0], { task: id, values: { item: 'a' }, at: '2026-12-04' }, '체크를 모두 풀면 그 저장본의 체크도 비운다');
});

test('실습: 저장하지 않은 값이나 체크가 있으면 불러오기 전에 한 번 더 묻는다(GPT C3)', () => {
  const t0 = BOOK.lab.tasks[0], sig = M.stepsSig(t0), id = t0.id;
  const A = { task: id, values: { item: 'a' }, at: '2026-12-04' };
  const B2 = { task: id, values: { item: 'b' }, at: '2026-12-04', done: { sig, steps: [0] } };
  const st = (item, steps) => ({ drafts: item ? { [id]: { item } } : {}, done: steps ? { [id]: { sig, steps } } : {}, saved: [A, B2] });
  assert.equal(M.labUnsaved(BOOK, st(null, null), id, A), false, '적은 것도 체크도 없으면 묻지 않는다');
  assert.equal(M.labUnsaved(BOOK, st('새 값', null), id, A), true, '저장 목록에 없는 값');
  assert.equal(M.labUnsaved(BOOK, st(null, [1]), id, A), true, '값은 비었어도 저장하지 않은 체크');
  assert.equal(M.labUnsaved(BOOK, st('  a ', null), id, A), false, '불러올 저장본과 같은 값(다듬으면 같다)');
  assert.equal(M.labUnsaved(BOOK, st('b', [0]), id, A), false, '다른 저장본에 값과 체크가 그대로 있다');
  assert.equal(M.labUnsaved(BOOK, st('b', [0, 1]), id, A), true, '값은 저장했지만 체크가 다르다');
  assert.equal(M.labUnsaved(BOOK, st('새 값', null), 'nope', A), false, '모르는 일');
});

test('실습: 저장 줄에는 적은 값을 칸 순서대로 모두 보여, 첫 칸이 같은 저장본도 가려진다(Fable F2)', () => {
  const t = clone(BOOK.lab.tasks[0]);
  const [k0, k1] = t.fields.map(f => f.key);
  assert.equal(M.savedText(t, { [k1]: '레몬청 500g', [k0]: '달빛 수제청' }), '달빛 수제청, 레몬청 500g', '칸 순서대로(저장 순서와 상관없이)');
  assert.notEqual(M.savedText(t, { [k0]: '달빛 수제청', [k1]: '레몬청' }), M.savedText(t, { [k0]: '달빛 수제청', [k1]: '자몽청' }));
  assert.equal(M.savedText(t, {}), '');
  assert.equal(M.savedText(t, { nope: '모르는 칸', [k0]: 'a' }), 'a', '모르는 칸은 빼고');
  assert.equal(M.savedText(t, JSON.parse(`{"constructor":"x","${k0}":"a"}`)), 'a');
  assert.equal(M.savedText(null, { [k0]: 'a' }), '');
});

test('킷 탭 순서: 책 자료의 순서(처음 펴는 파일이 먼저), 없는 파일은 ZIP 순서로 뒤에(Fable F3)', () => {
  const zip = ['.gitignore', '01_brand/brand_voice.md', '02_rules/anti_patterns.md', '02_rules/workflow_rules.md', '03_references/reference_guide.md', '04_memory/current_status.md', 'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '작업실안내.md', '점검표.md'].map(name => ({ name, text: name }));
  const book = BOOK.kit.files;
  assert.equal(book[0].name.normalize('NFC'), '작업실안내.md', '시험 자료도 처음 펴는 파일이 맨 앞');
  assert.deepEqual(M.kitOrder(book, zip).map(f => f.name), book.map(f => f.name.normalize('NFC')));
  // 이름의 꼴(NFD)이 달라도 같은 파일로 본다. 책 자료에 없는 파일은 ZIP 순서 그대로 맨 뒤
  const nfd = zip.map(f => ({ name: f.name.normalize('NFD'), text: f.text })).concat({ name: '덤.txt', text: '' }, { name: '덤2.txt', text: '' });
  const got = M.kitOrder([{ name: '작업실안내.md' }, { name: 'CLAUDE.md' }], nfd).map(f => f.name.normalize('NFC'));
  assert.deepEqual(got, ['작업실안내.md', 'CLAUDE.md', '.gitignore', '01_brand/brand_voice.md', '02_rules/anti_patterns.md', '02_rules/workflow_rules.md', '03_references/reference_guide.md', '04_memory/current_status.md', 'AGENTS.md', 'GEMINI.md', '점검표.md', '덤.txt', '덤2.txt']);
  assert.deepEqual(M.kitOrder(null, zip).map(f => f.name), zip.map(f => f.name), '책 자료가 없으면 ZIP 순서');
  assert.deepEqual(M.kitOrder(book, null), []);
  // 실제 자료도 처음 펴는 파일이 첫 탭이다
  assert.equal(M.kitOrder(realBook().kit.files, zip)[0].name, '작업실안내.md');
});

test('할 순서 서명 · 이 기기의 날짜(설계 E19)', () => {
  const t = clone(BOOK.lab.tasks[0]);
  const a = M.stepsSig(t);
  assert.match(a, /^[0-9a-f]{8}$/);
  assert.equal(M.stepsSig(clone(t)), a);
  t.steps[0].text += '!';
  assert.notEqual(M.stepsSig(t), a);
  const t2 = clone(BOOK.lab.tasks[0]);
  t2.steps[1].see = 's05';
  assert.notEqual(M.stepsSig(t2), a);
  assert.equal(M.localDay(new Date(2026, 11, 4, 0, 30)), '2026-12-04');
  assert.equal(M.localDay(new Date(2027, 0, 9, 23, 59)), '2027-01-09');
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

test('저장 열쇠 넷과 화면 글: 실습 열쇠가 있고, 화면이 쓰는 글은 copy.js에 모두 있다', () => {
  assert.deepEqual(Object.keys(C.STORE).sort(), ['checklist', 'lab', 'personal', 'reader']);
  assert.equal(new Set(Object.values(C.STORE)).size, 4);
  const js = fs.readFileSync(path.join(HERE, 'src/manual.js'), 'utf8');
  const used = new Set([...js.matchAll(/\bT\.([a-zA-Z0-9]+)/g)].map(m => m[1]));
  for (const k of used) assert.ok(typeof C.T[k] === 'string' && C.T[k].trim(), `copy.js T.${k}가 없다`);
});

test('킷 ZIP 읽기: CP949 한글 이름 · UTF-8 깃발 · CRLF · BOM(D10)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-kit-'));
  const zip = path.join(tmp, 'k.zip');
  const pyText = [
    'import zipfile,sys',
    'z=zipfile.ZipFile(sys.argv[1],"w")',
    // 윈도에서 만든 ZIP처럼 이름을 CP949 바이트로, UTF-8 깃발 없이 쓴다
    'class W(zipfile.ZipInfo):',
    '    def _encodeFilenameFlags(self): return self.filename.encode("cp949"), self.flag_bits & ~0x800',
    'z.writestr(W("하네스/규칙.md"), "줄1\\r\\n줄2\\r\\n".encode("utf-8"))',
    'z.writestr("하네스/안내.md", b"\\xef\\xbb\\xbf# \\xec\\x95\\x88\\xeb\\x82\\xb4\\n")',
    'z.writestr("하네스/.gitignore", b"node_modules/\\n")',
    'z.writestr("하네스/01_brand/brand_voice.md", b"x\\n")',
    'z.writestr("__MACOSX/x", b"x")',
    'z.writestr("하네스/.DS_Store", b"x")',
    'z.close()',
  ].join('\n');
  let r = spawnSync('python', ['-c', pyText, zip], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  r = py([path.join(HERE, 'kit.py'), 'read', zip]);
  assert.equal(r.status, 0, r.stderr);
  const files = JSON.parse(r.stdout).files;
  assert.deepEqual(files.map(f => f.path), ['하네스/규칙.md', '하네스/안내.md', '하네스/.gitignore', '하네스/01_brand/brand_voice.md']);
  assert.deepEqual(files.map(f => f.name), ['규칙.md', '안내.md', '.gitignore', '01_brand/brand_voice.md'], 'name은 맨 위 폴더를 뺀 상대 경로');
  assert.equal(files[0].text, '줄1\r\n줄2\r\n');
  assert.equal(files[1].text, '# 안내\n');
  assert.equal(files[0].utf8, false);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('kit.py make: 같은 폴더면 두 번 지어도 같은 바이트, 이름 순(설계 E16)', { skip: !파이썬 && 'python 없음' }, t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-kitmake-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const a = path.join(tmp, 'a.zip'), b = path.join(tmp, 'b.zip');
  for (const z of [a, b]) { const r = py([path.join(HERE, 'kit.py'), 'make', REAL_KIT_DIR, z]); assert.equal(r.status, 0, r.stderr); }
  assert.ok(fs.readFileSync(a).equals(fs.readFileSync(b)), '두 번 지은 ZIP이 같다');
  const r = py([path.join(HERE, 'kit.py'), 'read', a]);
  const names = JSON.parse(r.stdout).files.map(f => f.name);
  assert.deepEqual(names, [...names].sort());
});

test('킷 원본 목록(kitFiles): NFD 파일 이름도 실제 경로로 읽고, 끝 .tmpl은 뗀 NFC 이름으로 견준다', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-kitnfd-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const nfd = '작업실안내.md'.normalize('NFD');
  fs.mkdirSync(path.join(tmp, '01_brand'));
  fs.writeFileSync(path.join(tmp, nfd), '안내\n');
  fs.writeFileSync(path.join(tmp, 'CLAUDE.md.tmpl'), '헌법\n');
  fs.writeFileSync(path.join(tmp, '01_brand', 'brand_voice.md'), '말투\n');
  fs.writeFileSync(path.join(tmp, '.DS_Store'), 'x');
  const files = kitFiles(tmp).sort((a, b) => (a.name < b.name ? -1 : 1));
  assert.deepEqual(files.map(f => f.name), ['01_brand/brand_voice.md', 'CLAUDE.md', '작업실안내.md']);
  // 이름은 NFC로 견주되, 읽기는 디스크의 실제 경로로 해서 ENOENT가 나지 않는다
  assert.deepEqual(files.map(f => fs.readFileSync(f.fsPath, 'utf8')), ['말투\n', '헌법\n', '안내\n']);
  assert.equal(path.basename(files.find(f => f.name === 'CLAUDE.md').fsPath), 'CLAUDE.md.tmpl');
});

test('kit.py make: 원본의 .tmpl은 떼고 ZIP에 CLAUDE.md · AGENTS.md · GEMINI.md로 싣는다', { skip: !파이썬 && 'python 없음' }, t => {
  const zip = realZip(t);
  const r = py([path.join(HERE, 'kit.py'), 'read', zip]);
  assert.equal(r.status, 0, r.stderr);
  const names = JSON.parse(r.stdout).files.map(f => f.name);
  for (const n of ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md']) assert.ok(names.includes(n), n);
  assert.ok(!names.some(n => n.endsWith('.tmpl')), names.join(', '));
});

test('실제 스타터 킷: 원본 폴더로 지은 ZIP이 원본과 같고, 폴더 넷과 맨 위 파일(열하나) 모두 UTF-8 이름 · LF · BOM 없음(설계 E16 · E17)', { skip: !파이썬 && 'python 없음' }, t => {
  const zip = realZip(t);
  const book = realBook();
  const r = py([path.join(HERE, 'kit.py'), 'read', zip]);
  assert.equal(r.status, 0, r.stderr);
  const files = JSON.parse(r.stdout).files;
  assert.deepEqual(files.map(f => f.name).sort(), book.kit.files.map(f => f.name.normalize('NFC')).sort());
  assert.ok(files.every(f => f.path === `하네스_스타터킷/${f.name}`), files.map(f => f.path).join(', '));
  assert.ok(files.every(f => f.utf8), 'UTF-8 이름 깃발');
  const src = new Map(kitFiles(REAL_KIT_DIR).map(f => [f.name, f.fsPath]));
  assert.deepEqual([...src.keys()].sort(), files.map(f => f.name).sort(), '원본 폴더에 다른 파일이 없다(.tmpl을 뗀 이름으로 견준다)');
  for (const n of ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md']) {
    assert.equal(path.basename(src.get(n)), `${n}.tmpl`, `${n}: 원본은 .tmpl로 둔다(저장소 안 에이전트가 킷 규칙을 자기 규칙으로 읽지 않게)`);
    assert.ok(!fs.existsSync(path.join(REAL_KIT_DIR, n)), `${n}: 맨 이름 파일이 원본 폴더에 남았다`);
  }
  assert.deepEqual([...new Set(files.map(f => f.name.split('/')).filter(p => p.length > 1).map(p => p[0]))].sort(), ['01_brand', '02_rules', '03_references', '04_memory'], '책 8장의 폴더 넷');
  for (const f of files) {
    const raw = fs.readFileSync(src.get(f.name));
    assert.equal(raw.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])), false, `${f.name} 원본 BOM`);
    assert.equal(f.text, raw.toString('utf8'), `${f.name}: 지은 ZIP이 원본 폴더와 다르다(kit.py make를 본다)`);
    assert.doesNotMatch(f.text, /\r/, `${f.name} CR`);
  }
  assert.deepEqual(M.validateKit(book, files), []);
  const meta = py(['-c', 'import sys,zipfile,json\nz=zipfile.ZipFile(sys.argv[1])\nprint(json.dumps([[list(i.date_time),i.create_system,i.external_attr>>16,i.flag_bits&0x800,z.read(i)[:3]==b"\\xef\\xbb\\xbf",b"\\r" in z.read(i)] for i in z.infolist()]))', zip]);
  assert.equal(meta.status, 0, meta.stderr);
  const rows = JSON.parse(meta.stdout);
  assert.equal(rows.length, 11);
  for (const m of rows) assert.deepEqual(m, [[2026, 12, 4, 0, 0, 0], 3, 0o100644, 0x800, false, false]);
});

test('실제 자료: 책 본문 · 패치노트 꼴이 맞고, 실습은 직무 넷 × 일 넷', () => {
  const book = realBook(), patch = realPatch();
  assert.deepEqual(M.validateBook(book), []);
  assert.deepEqual(M.validatePatchnotes(patch), []);
  assert.equal(book.lab.tasks.length, 16);
  const empty = `[${book.lab.frame.empty}]`;
  const inClose = book.lab.frame.close.split(empty).length - 1;
  for (const t of book.lab.tasks) {
    const s = M.buildLab(book, t.id, {});
    assert.ok(s.startsWith(t.ask + '\n'), t.id);
    assert.equal(s.split(empty).length - 1, t.fields.length + inClose, `${t.id}: 빈 칸마다 [${book.lab.frame.empty}]`);
  }
  // 화면 제목과 안내 글에는 하네스 · 지휘 스위치를 쓰지 않는다(DESIGN 5). 받는 파일 이름은 copy.js KIT에만 있다.
  assert.doesNotMatch(JSON.stringify(book) + JSON.stringify(patch), /하네스|지휘 스위치/);
  const html = fs.readFileSync(path.join(HERE, 'src/index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  assert.doesNotMatch(html, /하네스|지휘 스위치/);
});

test('실제 자료: 첫 주 패치노트는 숫자 주장 없이 쓴다(뉴스 수집 없이 쓴 주, 설계 E20)', () => {
  const patch = realPatch();
  const first = patch.weeks[patch.weeks.length - 1];
  const text = [first.verdict.headline, first.verdict.body, first.waste.name, first.waste.why, first.waste.instead, first.recipe.title, first.recipe.when, first.recipe.prompt, ...first.summary].join('\n');
  assert.doesNotMatch(text, /[0-9%]/);
});

test('공개 저장소에 둘 수 없는 글이 없다: PC 경로 · 계정 이름 · 비밀값(설계 E17)', () => {
  const files = [
    'src/data/book.json', 'src/data/patchnotes.json', 'src/data/book.en.json', 'src/data/patchnotes.en.json', 'src/copy.en.json', 'src/index.en.html', 'src/copy.js', 'src/manual.js', 'src/index.html', 'src/manual.css',
    'README.md', '설계.md', 'build.mjs', 'kit.py', 'font.py', 'art.py', 'test-fixtures/book.json', 'test-fixtures/patchnotes.json',
    'qa/확인.mjs', 'qa/serve.mjs', 'qa/엿보기.mjs', 'src/preorder.js', 'src/data/channels.json', 'qa/채널점검.mjs',
  ].map(rel => ({ rel, fsPath: path.join(HERE, rel) })).concat(
    walkFiles(REAL_KIT_DIR).map(f => ({ rel: `src/kit/하네스_스타터킷/${f.rel}`, fsPath: f.fsPath })),
    walkFiles(path.join(HERE, 'src/kit/AI_Workspace_Kit_EN')).map(f => ({ rel: `src/kit/AI_Workspace_Kit_EN/${f.rel}`, fsPath: f.fsPath })),
    walkFiles(path.join(HERE, 'test-fixtures/kit')).map(f => ({ rel: `test-fixtures/kit/${f.rel}`, fsPath: f.fsPath })),
  );
  const bad = [
    [/[A-Za-z]:[\\/]+Users[\\/]/i, 'PC 경로'], [/q1212/i, '계정 이름'], [/Documents[\\/]+SYNK-appsscript/i, 'PC 경로'], [/SYNK-worktrees/i, 'PC 경로'],
    [/\bsk-[A-Za-z0-9_-]{20,}/, 'API 키'], [/\bAKIA[0-9A-Z]{16}\b/, 'AWS 키'], [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, '개인 키'],
    [/\bghp_[A-Za-z0-9]{30,}/, '깃허브 토큰'], [/\bAIza[0-9A-Za-z_-]{35}\b/, '구글 키'], [/\bxox[abprs]-[A-Za-z0-9-]{10,}/, '슬랙 토큰'],
  ];
  for (const { rel, fsPath } of files) {
    assert.ok(fs.existsSync(fsPath), `${rel}가 없다`);
    const text = fs.readFileSync(fsPath, 'utf8');
    for (const [re, what] of bad) assert.doesNotMatch(text, re, `${rel}: ${what}`);
  }
});

test('walkFiles: NFD로 저장된 이름도 rel은 NFC로 맞추고 fsPath로 그대로 다시 연다(GA4)', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-walk-nfd-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const nfd = '작업실안내.md'.normalize('NFD'), sub = '01_brand'.normalize('NFD');
  fs.writeFileSync(path.join(tmp, nfd), '안내\n');
  fs.mkdirSync(path.join(tmp, sub));
  fs.writeFileSync(path.join(tmp, sub, '말투.md'.normalize('NFD')), '말투\n');
  const got = walkFiles(tmp).sort((a, b) => a.rel.localeCompare(b.rel));
  assert.deepEqual(got.map(f => f.rel), ['01_brand/말투.md', '작업실안내.md'].map(s => s.normalize('NFC')).sort((a, b) => a.localeCompare(b)));
  for (const f of got) {
    assert.equal(f.rel, f.rel.normalize('NFC'), 'rel은 NFC');
    assert.ok(fs.existsSync(f.fsPath), f.fsPath);
    assert.match(fs.readFileSync(f.fsPath, 'utf8'), /^(안내|말투)\n$/);
  }
  // fsPath는 디스크가 돌려준 이름 그대로다(NFC로 다시 만든 경로가 아니다)
  const 안내 = got.find(f => f.rel === '작업실안내.md'.normalize('NFC'));
  assert.ok(fs.readdirSync(tmp).includes(path.basename(안내.fsPath)), '디스크 이름 그대로');
});

test('시험 자료 빌드: 폴백 · 토큰 · 글꼴 이름 · 보충 글꼴 · 실습 칸 · 킷 열하나', { skip: !글꼴도구() && 'python fontTools · brotli 없음' }, () => {
  const r = spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--시험자료'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const out = path.join(HERE, 'qa/build/ai/manual');
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.match(html, /<meta name="robots" content="noindex">/);
  for (const ref of ['manual.css?v=', 'copy.js?v=', 'manual.js?v=', 'manual-sans.woff2?v=', 'manual-sans-x.woff2?v=', 'data/patchnotes.json?v=', 'data/kit.json?v=', 'assets/hall.webp?v=']) assert.ok(html.includes(ref), ref);
  assert.match(html, /font-family:'SYNK Sans';src:url\(assets\/manual-sans-x\.woff2\?v=[0-9a-f]{12}\) format\('woff2'\);font-weight:100 900;font-display:swap;unicode-range:U\+[0-9A-F]{4}/, '보충 글꼴은 쓰일 때만 받는다(설계 E1)');
  assert.ok(html.indexOf('manual-sans-x.woff2') > html.indexOf('assets/manual-sans.woff2'), '보충 글꼴을 뒤에 둬 그 범위에서 먼저 고른다');
  assert.match(html, /<section id="lab" class="mn-sec mn-grid mn-lab"/);
  assert.ok(fs.existsSync(path.join(out, 'assets/hall.webp')), '강의장 그림을 이 쪽에 옮겼다');
  assert.equal(/\/assets\/v1[12]\//.test(html), false, '공용 v11 · v12 파일에 기대지 않는다(강의실 판)');
  const fb = /<script type="application\/json" id="pn-fallback">([^<]*)<\/script>/.exec(html);
  assert.ok(fb, '폴백 자리');
  assert.deepEqual(JSON.parse(fb[1]), FIX.weeks[0]);
  const bd = /<script type="application\/json" id="book-data">([^<]*)<\/script>/.exec(html);
  assert.ok(bd, '책 본문 자리');
  assert.deepEqual(JSON.parse(bd[1]), BOOK);
  assert.equal((html.match(/<\/script>/g) || []).length, (html.match(/<script/g) || []).length, '스크립트가 끊기지 않았다');
  assert.equal(html.includes('mailto:'), false, '메일 링크를 두지 않는다(D3)');
  assert.equal(html.includes('/en/'), false, '영어 링크를 두지 않는다(D11)');
  // 방문 측정(12-07): synk.im 표준 방문 태그 하나만 싣고, 측정 제외 표시는 두지 않는다(tools/lib/사이트방문범위.js counterInstallation)
  assert.equal((html.match(/visit-count/g) || []).length, 1, '방문 태그는 하나');
  assert.ok(html.includes('<script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script>'), '표준 방문 태그(type · src 말고 다른 속성 없이)');
  assert.doesNotMatch(html, /synk-visit-scope/, '방문 측정에서 빼지 않는다');
  assert.equal(/social-conversion/.test(html), false, '전환 기록 스크립트는 옮기지 않는다');
  assert.doesNotMatch(html, /<!--/, '원천 주석을 싣지 않는다');
  const css = fs.readFileSync(path.join(out, 'manual.css'), 'utf8');
  assert.match(css, /\.mn-labpanel\{/, '책판 CSS 묶음을 싣는다');
  assert.doesNotMatch(css, /\/\*/);
  const kit = JSON.parse(fs.readFileSync(path.join(out, 'data/kit.json'), 'utf8'));
  assert.equal(kit.files.length, 11);
  assert.ok(kit.files.some(f => f.name === '01_brand/brand_voice.md' && f.path === '하네스_스타터킷/01_brand/brand_voice.md'), '하위 폴더 파일');
  assert.ok(fs.existsSync(path.join(out, C.KIT.file)));
  for (const f of ['manual-sans.woff2', 'manual-sans-x.woff2']) {
    const names = py(['-c', 'import sys\nfrom fontTools.ttLib import TTFont\nprint("|".join(r.toUnicode() for r in TTFont(sys.argv[1])["name"].names if r.nameID in (1,4,6)))', path.join(out, 'assets', f)]);
    assert.equal(names.status, 0, names.stderr);
    assert.ok(!/SUIT/.test(names.stdout) && /SYNK Manual Sans/.test(names.stdout), `${f}: ${names.stdout}`);
  }
});

// 영어 쪽(12-19): 같은 열람 코드와 저장 열쇠, 영어 책 본문 · 패치노트 · 킷. 한국어 손님용 안내는 싣지 않는다. 사전예약 판과 책판이 함께 쓴다(Fable FA2)
function englishPage(dir) {
  const en = fs.readFileSync(path.join(dir, 'en/index.html'), 'utf8');
  assert.match(en, /<html lang="en">/);
  assert.match(en, /<meta name="synk-visit-scope" content="excluded">/);
  assert.doesNotMatch(en, /visit-count|<!--|\{\{|id="pre-|id="mail|솔리오|2027\.2/);
  assert.equal(en.replace(/<a class="lang"[^>]*>한국어판<\/a>/, '').match(/[가-힣]+/g), null, '언어 링크 말고는 한글이 없다');
  const shown = JSON.parse(/id="book-data">([^<]*)</.exec(en)[1]);
  // 체크 서명은 한국어 책 것이라 언어를 바꿔도 할 순서 체크가 남는다
  assert.deepEqual(shown.lab.tasks.map(x => [x.id, M.stepsSig(x)]).sort(), realBook().lab.tasks.map(x => [x.id, M.stepsSig(x)]).sort());
  for (const x of shown.lab.tasks) delete x.sig;
  assert.deepEqual(shown, realBookEn());
  assert.deepEqual(JSON.parse(/id="pn-fallback">([^<]*)</.exec(en)[1]), realPatchEn().weeks[0]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'en/data/patchnotes.json'), 'utf8')), realPatchEn());
  for (const ref of ['../manual.css', '../manual.js', '../assets/manual-sans.woff2', '../assets/hall.webp', 'copy.js']) assert.ok(new RegExp(`"${ref.replace(/[.]/g, '\\.')}\\?v=[0-9a-f]{12}"`).test(en), ref);
  const box = {};
  require('node:vm').runInNewContext(fs.readFileSync(path.join(dir, 'en/copy.js'), 'utf8'), box);
  const E = clone(box.SynkManualCopy);
  assert.equal(E.LANG, 'en');
  assert.deepEqual(E.READER, clone(C.READER), '책 두 언어판의 코드가 같다');
  assert.deepEqual(E.STORE, clone(C.STORE));
  assert.equal(E.MAIL.open, false);
  assert.equal(E.FORM, undefined, '접수 폼 값은 영어 쪽에 싣지 않는다');
  const zip = py([path.join(HERE, 'kit.py'), 'read', path.join(dir, 'en', E.KIT.file)]);
  assert.equal(zip.status, 0, zip.stderr);
  const files = JSON.parse(zip.stdout).files;
  assert.deepEqual(files.map(f => f.name).sort(), realBookEn().kit.files.map(f => f.name).sort());
  assert.deepEqual(M.validateKit(realBookEn(), files), []);
  assert.ok(files.every(f => f.path.startsWith('AI_Workspace_Kit_EN/')), '설치 안내가 말하는 폴더 이름');
}

// 배포 중인 판과 무관하게 별도 프로세스에서 사전예약 판을 짓는다. 원본 설정과 dist는 건드리지 않는다.
function buildPreorder(out, env = {}) {
  return spawnSync(process.execPath, ['--input-type=module', '-e', `
    import copy from './src/copy.js';
    copy.PREORDER.on = true;
    await import('./build.mjs');
  `], { cwd: HERE, encoding: 'utf8', env: { ...process.env, ...env, SYNK_MANUAL_OUT: out } });
}

test('사전예약 판(12-01, 12-19): 사전예약 안내와 「이미 구매하신 독자」 입구 · 책 본문 · 영어 쪽을 함께 짓는다', t => {
  if (!글꼴도구()) { t.skip('fontTools · brotli가 없다'); return; }
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-pre-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const r = buildPreorder(out);
  assert.equal(r.status, 0, r.stderr);
  const dir = path.join(out, 'ai', 'manual');
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  assert.match(html, /<span class="num">2027\.2<\/span> 출시/);
  assert.match(html, /현재 사전예약 중/);
  // 방문 측정(12-07): synk.im 표준 방문 태그 하나만 싣고, 측정 제외 표시는 두지 않는다(tools/lib/사이트방문범위.js counterInstallation)
  assert.equal((html.match(/visit-count/g) || []).length, 1, '방문 태그는 하나');
  assert.ok(html.includes('<script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script>'), '표준 방문 태그(type · src 말고 다른 속성 없이)');
  assert.doesNotMatch(html, /synk-visit-scope/, '방문 측정에서 빼지 않는다');
  assert.doesNotMatch(html, /<!--BUILD:|<!--\/?(FULL|PRE)-->|id="gate-note"|\{\{/);
  // 구매자 입구(12-19): 강의장 화면 바로 아래, 사전예약 안내보다 먼저. 열리면 숨기는 구역 셋(흐린 책 · 입구 · 사전예약 안내)에 data-locked가 있다
  const gate = html.slice(html.indexOf('<section id="gate"'), html.indexOf('</section>', html.indexOf('<section id="gate"')));
  for (const part of ['data-locked', 'id="gate-form"', 'id="code"', 'id="code-go"', 'id="code-err"', 'id="code-hint"', 'id="inapp"', '이미 책을 구매하셨다면', '『실전 AI &amp; 바이브 코딩 매뉴얼』 부록 2', '작업 폴더 ZIP (스타터 킷, 파일 11종)', 'hello@synk.im']) assert.ok(gate.includes(part), `입구에 ${part}`);
  assert.equal((gate.match(/<li>/g) || []).length, 4, '열리면 받는 것 넷');
  assert.ok(html.indexOf('<main') < html.indexOf('id="gate"') && html.indexOf('id="gate"') < html.indexOf('id="pre-say"'), '입구가 사전예약 안내보다 먼저');
  assert.equal((html.match(/ data-locked/g) || []).length, 3);
  assert.match(html, /<section class="mn-pre" data-locked /);
  assert.match(html, /<section class="mn-grid mn-gatenote mn-prenote" data-locked /);
  assert.equal((html.match(/id="gate"/g) || []).length, 1, '코드 칸은 하나');
  // 책 본문은 잠긴 채(hidden) 함께 싣는다. 구역과 자료 블록이 책판과 같다
  assert.match(html, /<div id="book" hidden>/);
  for (const id of ['week', 'lab', 'archive', 'kit', 'switches', 'check', 'mail', 'slides', 'slide-ctl', 'mn-live', 'pn-fallback', 'book-data', 'asset-info']) assert.equal(html.split(`id="${id}"`).length, 2, id);
  assert.deepEqual(JSON.parse(/id="book-data">([^<]*)</.exec(html)[1]), realBook());
  assert.match(html, /unicode-range:U\+[0-9A-F]{4}/, '실습 칸에 적는 글자를 위한 보충 글꼴');
  for (const f of ['copy.js', 'manual.js']) assert.match(html, new RegExp(`<script src="${f.replace('.', '\\.')}\\?v=[0-9a-f]{12}" defer></script>`), f);
  for (const f of ['hall.webp', 'book-blur.webp', 'peek-wide.webp', 'peek-tall.webp', 'manual-sans.woff2']) assert.match(html, new RegExp(`assets/${f.replace('.', '\\.')}\\?v=[0-9a-f]{12}`), f);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['assets', 'copy.js', 'data', 'en', 'index.html', 'manual.css', 'manual.js', 'personal.js', 'preorder.js']);
  assert.ok(fs.readFileSync(path.join(dir, C.KIT.file)).equals(fs.readFileSync(realZip(t))), '작업 폴더 ZIP');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'data/kit.json'), 'utf8')).files.length, 11);
  // 사전예약 접수: 폼 · 동의 · 단추가 있고, 폼 값은 copy.js FORM · PRE_FORM 그대로다
  assert.match(html, /<form id="pre-form" class="mn-mail mn-preform" novalidate hidden>/);
  assert.match(html, /<input id="pre-email" name="email" type="email"/);
  assert.match(html, /<input id="pre-consent" name="consent" type="checkbox" required>/);
  assert.match(html, />시즌 1 사전예약 신청하기<\/button>/);
  assert.match(html, /<script src="preorder\.js\?v=[0-9a-f]{12}" defer><\/script>/);
  const conf = /<script type="application\/json" id="pre-config">([^<]*)<\/script>/.exec(html);
  assert.ok(conf, '사전예약 폼 값 자리');
  const cfg = JSON.parse(conf[1]);
  for (const k of ['action', 'email', 'type', 'body', 'consent', 'typeValue', 'consentValue']) assert.equal(cfg.form[k], C.FORM[k], k);
  assert.equal(cfg.marker, '[AI 매뉴얼 시즌 1 사전예약]');
  assert.deepEqual(cfg.T, C.PRE_FORM.T);
  const pre = fs.readFileSync(path.join(dir, 'preorder.js'), 'utf8');
  for (const leak of [...C.READER.hashes, C.READER.salt, 'book-data', 'pn-fallback']) assert.ok(!pre.includes(leak), `사전예약 접수 글에 책 판 값이 새지 않는다: ${leak}`);
  assert.doesNotMatch(pre, /\/\*/, '원천 주석을 싣지 않는다');
  // 사전예약을 켠 시험 사본은 그 스위치 외에 원본 설정이 달라지면 안 된다.
  const expectedCopy = { ...C, PREORDER: { ...C.PREORDER, on: true } };
  for (const [file, want] of [['copy.js', expectedCopy], ['en/copy.js', null]]) {
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    const box = {};
    require('node:vm').runInNewContext(src, box);
    if (want) assert.deepEqual(clone(box.SynkManualCopy), clone(want), file);
    assert.doesNotMatch(src, /유호님|보관함/, file);
  }
  const js = fs.readFileSync(path.join(dir, 'manual.js'), 'utf8');
  assert.doesNotMatch(js, /^\s*\/\/|^\s*\/\*|유호님|설계 [A-Z]\d/m, 'manual.js 원천 주석');
  assert.equal(spawnSync(process.execPath, ['--check', path.join(dir, 'manual.js')]).status, 0, '주석을 뺀 manual.js도 바른 글');
  // 이번 주 실측 판결 샘플: 패치노트 맨 앞 주의 판결 · 헛돈 경보 · 레시피 맛보기를 정적으로, 자료 파일은 싣지 않는다
  const w = realPatch().weeks[0];
  assert.match(html, /<p class="mn-lbl">이번 주 실측 판결 샘플 미리보기<\/p>/);
  assert.ok(html.includes(`<span class="mn-signal is-${w.verdict.light}">${C.LIGHTS[w.verdict.light].label}</span>`));
  for (const t of [w.verdict.headline, w.waste.name, w.waste.why, w.recipe.title, w.recipe.when]) assert.ok(html.includes(t), t);
  // 샘플 카드 밖의 칸을 가리키는 말(「아래 레시피로…」 · 끊긴 「아래는…」)을 싣지 않는다
  const sample = html.slice(html.indexOf('mn-sample'), html.indexOf('mn-sample-foot'));
  assert.ok(!sample.includes(w.waste.instead), '헛돈 경보는 이유(why)만');
  assert.doesNotMatch(sample, /아래 레시피로|아래는/);
  assert.ok(!sample.includes(w.recipe.prompt.split('\n').at(-1)), '레시피는 한 줄 맛보기만 싣는다');
  assert.ok(html.indexOf('mn-sample') > html.indexOf('class="mn-peek"'), '샘플 카드는 흐린 예시 그림 아래');
  // 1년 업데이트 안내와 PULSE 다리
  assert.match(html, /출간 후 1년 동안/);
  assert.match(html, /자동으로 다시 결제되지 않습니다/);
  assert.match(html, /<a class="mn-bridge" href="\/studio\/fit\/"><b class="arr">SYNK PULSE 광고 영상 제작<\/b><span>직접 만들기 벅찬 신제품 메인 광고는 전문가에게 맡겨 보세요\. 60초 무료 광고 진단부터 시작합니다\.<\/span><\/a>/);
  assert.ok(html.includes(SOLIO_BRIDGE), '솔리오 다리 카드는 두 판 모두 확정 문구(12-09)');
  assert.ok(html.includes(SOLIO_TIP), '킷 아래 솔리오 안내');
  assert.doesNotMatch(html, /class="mn-buy"/, '구매처 줄은 책판에만');
  assert.doesNotMatch(html, /<!--/, '원천 주석(내부 메모)을 싣지 않는다');
  const css = fs.readFileSync(path.join(dir, 'manual.css'), 'utf8');
  assert.doesNotMatch(css, /\/\*/, 'CSS 주석도 싣지 않는다');
  for (const rule of ['.mn-labpanel{', '.mn-enter{', '.mn-coderow input{', '.is-opening [data-locked]']) assert.ok(css.includes(rule), rule);
  assert.ok(css.endsWith('}\n'));

  englishPage(dir);
});

test('영어 쪽(12-19): 화면 글 · 책 본문 · 뼈대가 한국어 쪽과 같은 자리와 같은 짜임이다', () => {
  const E = JSON.parse(fs.readFileSync(path.join(HERE, 'src/copy.en.json'), 'utf8'));
  // 화면 글: 메일 칸 글만 없고 열쇠가 같으며, {자리}도 같다
  const mailOnly = ['mailOff', 'mailLead', 'email', 'emailPlaceholder', 'mailPrivacy', 'privacyLink', 'consent', 'send', 'sending', 'errEmail', 'errConsent', 'errSend', 'done'];
  assert.deepEqual(Object.keys(C.T).filter(k => !(k in E.T)).sort(), [...mailOnly].sort());
  assert.deepEqual(Object.keys(E.T).filter(k => !(k in C.T)), []);
  const holes = x => (x.match(/\{\w+\}/g) || []).sort().join();
  for (const [k, v] of Object.entries(E.T)) { assert.equal(holes(v), holes(C.T[k]), k); assert.doesNotMatch(v, /[가-힣「」]/, k); }
  assert.deepEqual(Object.keys(E.LIGHTS), Object.keys(C.LIGHTS));
  // 책 본문: id · 순서 · 개수 · 이어 주는 자리(see · check)가 같다
  const ko = realBook(), en = realBookEn();
  assert.deepEqual(M.validateBook(en), []);
  const shape = b => ({
    groups: b.groups.map(g => g.id), switches: b.switches.map(s => [s.id, s.group]), checks: b.checklists.map(c => [c.id, c.items.map(i => i.id)]), howto: b.kit.howto.length, files: b.kit.files.length,
    rules: b.lab.rules.map(r => [r.id, r.file]), roles: b.lab.roles.map(r => r.id),
    tasks: b.lab.tasks.map(t => [t.id, t.role, t.fields.map(f => f.key), t.make.length, t.rules, t.steps.map(s => [s.see || '', s.check || ''])]),
  });
  assert.deepEqual(shape(en), shape(ko));
  assert.doesNotMatch(JSON.stringify(en) + JSON.stringify(E.T), /[가-힣]/);
  // 뼈대: 책 본문 구역의 id가 같다(주간 메일 · 솔리오 안내 · 사전예약 · 다른 서비스 칸만 한국어 쪽에 더 있다)
  const ids = f => [...new Set([...fs.readFileSync(path.join(HERE, 'src', f), 'utf8').replace(/<!--(?!\/?(?:FULL|PRE))[\s\S]*?-->/g, '').matchAll(/ id="([\w-]+)"/g)].map(m => m[1]))].sort();
  const koIds = ids('index.html'), enIds = ids('index.en.html');
  assert.deepEqual(enIds.filter(x => !koIds.includes(x)), []);
  assert.deepEqual(koIds.filter(x => !enIds.includes(x)), ['bridges-title', 'mail', 'mail-body', 'mail-title', 'pre', 'pre-consent', 'pre-done', 'pre-email', 'pre-err', 'pre-form', 'pre-form-title', 'pre-privacy', 'pre-say', 'pre-send', 'pre-title']);
});

test('영어 쪽(12-19): 날짜 · 주차 제목이 영어로 나오고, 한국어 쪽은 그대로다', () => {
  const T = JSON.parse(fs.readFileSync(path.join(HERE, 'src/copy.en.json'), 'utf8')).T;
  assert.equal(M.fmtDate('2026-12-07', 'en'), 'December 7');
  assert.equal(M.fmtDate('2026-12-07'), '12월 7일');
  assert.equal(M.weekTitle('2026-12-21', T, 'en'), 'December week 3 update');
  assert.equal(M.weekTitle('2026-12-21'), '12월 3주차 업데이트');
  assert.equal(M.fmtDate('', 'en'), '');
});

test('다시 온 독자와 언어 길(12-19): 쪽 머리의 짧은 글이 저장 열쇠를 맞게 보고, 코드가 붙은 주소 그대로 영어 쪽으로 보낸다', () => {
  const head = f => /<script>(\(?[\s\S]*?)<\/script>/.exec(fs.readFileSync(path.join(HERE, 'src', f), 'utf8').replace(/\r\n/g, '\n'))[1];
  const runHead = (f, { langs = ['ko-KR'], search = '', hash = '', referrer = '', saved = {}, blocked = false } = {}) => {
    const seen = { to: null, cls: [] };
    const box = {
      navigator: { languages: langs, language: langs[0] }, location: { search, hash, origin: 'https://synk.im', replace: u => { seen.to = u; } },
      document: { referrer, documentElement: { classList: { add: c => seen.cls.push(c) } } },
      localStorage: { getItem: k => { if (blocked) throw Error('막힘'); return saved[k] ?? null; } },
    };
    require('node:vm').runInNewContext(head(f), box);
    return seen;
  };
  const KO = 'index.html', EN = 'index.en.html';
  assert.deepEqual(runHead(KO), { to: null, cls: [] });
  assert.equal(runHead(KO, { langs: ['en-US', 'ko'] }).to, null, '한국어를 함께 쓰면 머문다');
  assert.equal(runHead(KO, { langs: ['en-US'], search: '?from=x', hash: '#k=ABCD' }).to, 'en/?from=x#k=ABCD');
  assert.equal(runHead(KO, { langs: ['mn-MN', 'en'] }).to, 'en/');
  assert.equal(runHead(KO, { langs: ['en-US'], search: '?lang=ko' }).to, null);
  assert.equal(runHead(KO, { langs: ['en-US'], referrer: 'https://synk.im/ai/book/' }).to, null, 'synk.im 안에서 눌러 왔으면 머문다');
  assert.equal(runHead(KO, { langs: ['en-US'], referrer: 'https://synk.im.evil.example/' }).to, 'en/');
  for (const f of [KO, EN]) {
    assert.deepEqual(runHead(f, { saved: { [C.STORE.reader]: '{}' } }).cls, ['is-opening'], `${f}: 저장 열쇠`);
    assert.deepEqual(runHead(f, { hash: '#k=ABCD' }).cls, ['is-opening']);
    assert.deepEqual(runHead(f, { blocked: true }).cls, [], `${f}: 저장소가 막혀도 멈추지 않는다`);
  }
});

test('책판 빌드(--책판): 실제 자료로 실습 칸과 보충 글꼴까지 짓고, 원본 폴더로 지은 ZIP을 싣는다(설계 E4)', { skip: !글꼴도구() && 'python fontTools · brotli 없음' }, t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-book-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const r = spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--책판'], { encoding: 'utf8', env: { ...process.env, SYNK_MANUAL_OUT: out } });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /책판/);
  const dir = path.join(out, 'ai', 'manual');
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  for (const ref of ['copy.js?v=', 'manual.js?v=', 'manual-sans.woff2?v=', 'manual-sans-x.woff2?v=', 'data/patchnotes.json?v=', 'data/kit.json?v=']) assert.ok(html.includes(ref), ref);
  assert.match(html, /unicode-range:U\+[0-9A-F]{4}/);
  assert.match(html, /<section id="lab"[^>]*>/);
  assert.match(html, /id="lab-body"/);
  assert.doesNotMatch(html, /<!--|id="pre-title"|2027\.2/);
  const bd = /<script type="application\/json" id="book-data">([^<]*)<\/script>/.exec(html);
  assert.ok(bd);
  assert.deepEqual(JSON.parse(bd[1]), realBook());
  const css = fs.readFileSync(path.join(dir, 'manual.css'), 'utf8');
  assert.match(css, /\.mn-labpanel\{/);
  assert.match(css, /\.mn-solio-tip\{/);
  assert.ok(html.includes(SOLIO_TIP) && html.includes(SOLIO_BRIDGE), '킷 아래 솔리오 안내 · 다리 카드 확정 문구');
  englishPage(dir);
  assert.doesNotMatch(html, /class="mn-buy"/, 'webbookBuyLinksOpen이 false면 구매처 줄을 싣지 않는다');
  assert.doesNotMatch(css, /\/\*/);
  assert.ok(fs.readFileSync(path.join(dir, C.KIT.file)).equals(fs.readFileSync(realZip(t))), '원본 폴더로 kit.py make가 지은 ZIP과 같은 바이트를 싣는다');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'data/kit.json'), 'utf8')).files.length, 11);
  assert.ok(html.includes('<script type="module" src="/assets/v10/visit-count.js?v=37cff7e301e4"></script>') && !/synk-visit-scope/.test(html), '책판도 방문 측정');
  assert.ok(fs.statSync(path.join(dir, 'assets/manual-sans-x.woff2')).size > 100 * 1024, '상용 한글 보충 글꼴');
});

test('사전예약 접수 연동(CA1): 실제로 만든 폼 값을 회사 서버의 등록 해석이 AI 매뉴얼 시즌 1 대기 등록으로 읽는다', async () => {
  const { pathToFileURL } = require('node:url');
  const mod = path.join(HERE, '../../docs/마케팅/온라인마케팅지도/engagement/company/website-inquiry-registration.mjs');
  const { websiteInquiryRegistration } = await import(pathToFileURL(mod).href);
  const cfg = { form: C.FORM, marker: C.PRE_FORM.marker, consentLine: C.PRE_FORM.consentLine };
  const p = P.buildPayload(cfg, 'reader@example.com', 'ai-manual');
  const r = websiteInquiryRegistration({ type: p.get(C.FORM.type), message: p.get(C.FORM.body) });
  assert.ok(r, '등록으로 읽혀야 한다');
  const { productId, waitlistOnly, manualReviewRequired, source, language } = r;
  assert.deepEqual({ productId, waitlistOnly, manualReviewRequired, source, language }, { productId: 'ai-manual-season1', waitlistOnly: true, manualReviewRequired: false, source: 'ai-manual', language: 'ko' });
  // 들어온 곳이 없으면 direct로 읽는다
  const d = websiteInquiryRegistration({ type: C.FORM.typeValue, message: P.buildPayload(cfg, 'reader@example.com', '').get(C.FORM.body) });
  assert.equal(d.productId, 'ai-manual-season1');
  assert.equal(d.source, 'direct');
});

test('사전예약 접수(12-07): 이메일 꼴 · 들어온 곳은 웹북과 같은 규칙, 폼 값은 웹북 폼과 같고 문의 내용 첫 줄만 사전예약 표시', () => {
  for (const e of ['a@b.co', ' reader@example.com ', '가@b.co', 'a@b', 'a..b@c.com', '.a@b.co', 'a@b.c', 'x'.repeat(65) + '@b.co', '']) assert.equal(P.validEmail(e), M.validEmail(e), e);
  for (const q of ['?from=Bad Key!', '?from=ai-manual', '', '?from=' + 'a'.repeat(41), '?from=-x']) assert.equal(P.fromKey(q), M.fromKey(q), q);
  const cfg = { form: C.FORM, marker: C.PRE_FORM.marker, consentLine: C.PRE_FORM.consentLine };
  const p = P.buildPayload(cfg, ' reader@example.com ', 'ai-manual');
  assert.equal(p.get(C.FORM.email), 'reader@example.com');
  assert.equal(p.get(C.FORM.type), '출시 소식 문의');
  assert.equal(p.get(C.FORM.consent), RESERVE.FORM.consentValue);
  assert.equal(p.get(C.FORM.body), '[AI 매뉴얼 시즌 1 사전예약]\n동의: 출시와 시즌 1 시작 안내 회신(사전예약 안내 v1)\n들어온 곳: ai-manual · 화면 언어 한국어');
  assert.equal(p.get('fvv'), '1');
  assert.equal(P.fill(C.PRE_FORM.T.done, { email: 'a@b.co' }), '신청했습니다. 출시와 시즌 1 시작 소식을 a@b.co 주소로 가장 먼저 보내 드립니다.');
  for (const k of ['sending', 'send', 'errEmail', 'errConsent', 'errSend', 'done']) assert.ok(C.PRE_FORM.T[k] && C.PRE_FORM.T[k].trim(), k);
  const src = fs.readFileSync(path.join(HERE, 'src/preorder.js'), 'utf8');
  assert.match(src, /mode: 'no-cors'/);
  assert.doesNotMatch(src, /localStorage|sessionStorage/, '이메일을 이 브라우저에 남기지 않는다');
});

test('실제 자료: 시즌 1은 1년(52회), 출시 전 판결은 시즌 회차로 세지 않는다(주간 글은 매주 맨 앞에 늘어난다)', () => {
  const patch = realPatch();
  assert.deepEqual(patch.season, { name: '시즌 1 (1년)', start: '2027-02-01', promised: 52 });
  assert.ok(patch.weeks[0].week >= '2026-12-14', patch.weeks[0].week);
  assert.ok(patch.weeks.some(w => w.week === '2026-12-07'), '지난 주 글은 남는다');
  assert.equal(M.weekTitle('2026-12-07'), '12월 1주차 업데이트');
  const before = patch.weeks.filter(w => w.week < patch.season.start);
  assert.equal(M.countLabel(before, patch.season), '시즌 1 (1년) 시작 전', '출시 전 판결은 시즌 회차로 세지 않는다');
});

test('GB1: 보낸 주소를 고정하고 보내는 동안 칸을 잠그며, 완료 문구는 보낸 주소로 쓴다(실패하면 잠금을 푼다)', async () => {
  const el = (extra = {}) => ({
    attrs: {}, textContent: '', hidden: false, disabled: false, readOnly: false, value: '', checked: false,
    setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, focus() {}, checkValidity: () => true, ...extra,
  });
  const make = () => {
    const parts = { email: el(), consent: el(), err: el(), send: el() };
    const handlers = {};
    const form = { ...el(), querySelector: sel => ({ '#pre-email': parts.email, '#pre-consent': parts.consent, '#pre-err': parts.err, '#pre-send': parts.send })[sel], addEventListener: (k, f) => { handlers[k] = f; } };
    const done = el({ hidden: true });
    const conf = { textContent: JSON.stringify({ form: C.FORM, marker: C.PRE_FORM.marker, consentLine: C.PRE_FORM.consentLine, T: C.PRE_FORM.T }) };
    const doc = { getElementById: id => ({ 'pre-config': conf, 'pre-form': form, 'pre-done': done })[id] };
    return { parts, handlers, form, done, doc };
  };
  // 보내는 사이 칸을 바꿔도 완료 문구와 보낸 값은 누른 순간의 주소다
  {
    const { parts, handlers, done, doc } = make();
    let seen = null; let release;
    const win = { location: { search: '?from=ai-manual' }, fetch: (url, opt) => { seen = { url, opt, locked: parts.email.readOnly && parts.consent.disabled && parts.send.disabled }; return new Promise(r => { release = r; }); } };
    P.mount(doc, win);
    parts.email.value = ' first@example.com '; parts.consent.checked = true;
    const run = handlers.submit({ preventDefault() {} });
    assert.equal(seen.locked, true, '보내는 동안 이메일 칸 · 동의 칸 · 단추를 잠근다');
    assert.equal(seen.opt.body.get(C.FORM.email), 'first@example.com');
    parts.email.value = 'second@example.com';
    release(); await run;
    assert.equal(done.textContent, '신청했습니다. 출시와 시즌 1 시작 소식을 first@example.com 주소로 가장 먼저 보내 드립니다.');
    assert.equal(done.hidden, false);
  }
  // 보내지 못하면 잠금을 풀고 다시 누를 수 있다
  {
    const { parts, handlers, doc } = make();
    const win = { location: { search: '' }, fetch: async () => { throw new Error('막힘'); } };
    P.mount(doc, win);
    parts.email.value = 'a@b.co'; parts.consent.checked = true;
    await handlers.submit({ preventDefault() {} });
    assert.equal(parts.err.textContent, C.PRE_FORM.T.errSend);
    assert.equal(parts.email.readOnly, false);
    assert.equal(parts.consent.disabled, false);
    assert.equal(parts.send.disabled, false);
  }
});

test('GB2 · CB1~CB10: 사전예약 동의 문구가 폼 항목과 맞고, 웹북 구조 · 용어 · 칸 모양이 한결같다', () => {
  const html = fs.readFileSync(path.join(HERE, 'src/index.html'), 'utf8');
  const at = html.indexOf('<section class="mn-grid mn-gatenote mn-prenote"');
  const pre = html.slice(at, html.indexOf('</section><!--/PRE-->', at));
  assert.ok(pre.length > 1000);
  const consent = 'SYNK 출시 소식 문의 양식(Google Forms)으로 접수되며, 출시와 시즌 1 시작 안내 회신을 위한 개인정보 수집과 이용에 동의합니다.';
  assert.ok(pre.includes(`<input id="pre-consent" name="consent" type="checkbox" required><span>${consent}</span>`));
  assert.match(pre, /<p id="pre-privacy" class="mn-privacy">[^<]*SYNK 출시 소식 문의 양식\(Google Forms\)[^<]*출시와 시즌 1 시작 안내를 회신/);
  assert.equal(C.PRE_FORM.consentLine, '동의: 출시와 시즌 1 시작 안내 회신(사전예약 안내 v1)');
  // 폼의 객관식 보기 글은 한 글자도 바꾸지 않는다(다르면 폼이 거절한다)
  assert.equal(C.FORM.consentValue, '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.');
  assert.equal(C.FORM.typeValue, '출시 소식 문의');
  assert.ok(pre.includes('<h2 id="pre-say" class="mn-say">출간 후 1년 동안<br>매주 월요일 웹북이 업데이트됩니다</h2>'));
  assert.ok(pre.includes('<li><b>1년, 52회</b><span>출간 후 매주 월요일, 실무 검증을 거친 도구 판결이 총 52회 웹북에 업데이트됩니다.</span></li>'));
  assert.doesNotMatch(pre, /세팅값|지시문|첫 시즌|개인정보 처리방침/);
  assert.doesNotMatch(html, /개인정보 처리방침/);
  assert.equal(C.T.privacyLink, '개인정보처리방침');
  for (const v of Object.values(C.PRE_FORM.T)) assert.doesNotMatch(v, /첫 시즌/, v);
  assert.match(C.PRE_FORM.T.done, /^신청했습니다\. .* \{email\} 주소로 /);
  const css = fs.readFileSync(path.join(HERE, 'src/manual.css'), 'utf8');
  assert.match(css, /\.mn-prebox \.mn-preform\{[^}]*max-width:none/);
  assert.match(css, /\.mn-prebox \.mn-preform input\[type=email\]\{background:#fff/);
  assert.match(css, /\.mn-prebox \.mn-preform input\[aria-invalid="true"\],\.mn-prebox \.mn-preform input\[aria-invalid="true"\]:focus\{box-shadow:inset 0 0 0 1\.5px var\(--red\)\}/);
  assert.doesNotMatch(css, /(^|\n)\.mn-preform/, '명시도를 올리지 않은 사전예약 규칙이 남지 않는다');
});

test('판매처 원장(12-09): 실제 원장은 꼴이 맞고, 채널 열하나 · 웹북 구매처 스위치는 꺼져 있다', () => {
  const d = realChannels();
  assert.deepEqual(M.validateChannels(d), []);
  assert.equal(d.version, 1);
  assert.equal(d.bookId, 'ai-manual-v1');
  assert.equal(d.webbookBuyLinksOpen, false, '승인 전에는 웹북 문턱 앞에 외부 구매처 링크를 열지 않는다');
  assert.deepEqual(d.channels.map(c => c.id), ['direct-ko', 'direct-en', 'direct-mn', 'kmong', 'taling', 'kdp', 'gumroad', 'whop', 'mbook', 'polar', 'ridi']);
  const by = Object.fromEntries(d.channels.map(c => [c.id, c]));
  assert.equal(by.kmong.submissionId, null, '공개 저장소 원장에는 내부 접수 번호를 남기지 않는다');
  assert.equal(by.kdp.submissionId, null, '공개 저장소 원장에는 외부 계정 식별자를 남기지 않는다');
  for (const c of d.channels) {
    if (c.status === 'approved') assert.match(c.url, /^https:\/\//, c.id);
    if (c.status === 'pending' || c.status === 'planned') assert.equal(c.url, null, c.id);
    assert.equal(c.externalMarket, !c.id.startsWith('direct-'), c.id);
  }
  assert.deepEqual(M.approvedChannels(d).map(c => c.id), ['kmong', 'kdp', 'gumroad', 'whop']);
  assert.deepEqual(M.approvedChannels(d, 'ko', { externalOnly: true }).map(c => c.id), ['kmong'], '한국어로 판매 중인 외부 판매처는 크몽 하나(12-15 승인)');
  // 자체결제가 approved여도 externalOnly: true는 외부 서점만 고른다(A1)
  const withDirect = clone(d);
  withDirect.channels.find(c => c.id === 'direct-ko').status = 'approved';
  assert.deepEqual(M.approvedChannels(withDirect, 'ko', { externalOnly: true }).map(c => c.id), ['kmong']);
});

test('판매처 원장 꼴: 틀린 것은 멈춘다(approved인데 https:// 주소가 없으면 실패)', () => {
  const bad = (f, re) => { const d = realChannels(); f(d); const e = M.validateChannels(d); assert.ok(e.some(x => re.test(x)), `${re} 없음: ${e.join(' | ')}`); };
  bad(d => { d.version = 2; }, /version/);
  bad(d => { d.channels = {}; }, /배열이 아니다/);
  bad(d => { d.channels[1].id = 'direct-ko'; }, /id가 겹친다/);
  bad(d => { d.channels[0].status = 'selling'; }, /status는/);
  bad(d => { d.channels[3].status = 'approved'; d.channels[3].url = null; }, /kmong.*approved인데 https:/);
  bad(d => { d.channels[3].status = 'approved'; d.channels[3].url = ''; }, /approved인데 https:/);
  bad(d => { d.channels[3].status = 'approved'; d.channels[3].url = 'http://kmong.com/gig/1'; }, /approved인데 https:/);
  bad(d => { d.channels[3].status = 'approved'; d.channels[3].url = 'javascript:alert(1)'; }, /approved인데 https:/);
  bad(d => { d.channels[4].url = 'taling.me'; }, /url은 https:/);
  bad(d => { d.webbookBuyLinksOpen = 'yes'; }, /webbookBuyLinksOpen/);
  assert.deepEqual(M.validateChannels({ version: 1, bookId: 'x', updatedAt: '2026-12-09', webbookBuyLinksOpen: false, channels: [] }), []);
  assert.equal(M.validateChannels(null).length, 1);
});

test('웹북 화면(12-09): 킷 아래 솔리오 독자 특전 안내와 솔리오 다리 카드가 확정 문구 그대로, 외부 결제 · 연락처 · 가입 강제 없이', () => {
  const html = fs.readFileSync(path.join(HERE, 'src/index.html'), 'utf8').replace(/\r\n/g, '\n');
  const kit = html.slice(html.indexOf('<section id="kit"'), html.indexOf('</section>', html.indexOf('<section id="kit"')));
  const zipEnd = kit.indexOf('<ol id="kit-howto" class="mn-howto"></ol>\n        </div>');
  assert.ok(zipEnd > 0);
  const tipAt = kit.indexOf('<div class="mn-solio-tip">');
  assert.ok(tipAt > zipEnd && tipAt < kit.indexOf('<div id="kit-body">'), '.mn-zip 바로 아래, 킷 본문 위');
  assert.ok(kit.includes(SOLIO_TIP), '확정 문구표 1번 그대로');
  const book = html.indexOf('<div id="book" hidden>');
  assert.ok(book > 0 && book < tipAt + html.indexOf('<section id="kit"') && !/<!--\/?(FULL|PRE)-->/.test(html.slice(book, html.indexOf('<section id="mail"'))), '킷 안내는 잠긴 책 본문 안이고, 책 본문은 두 판 모두 싣는다');
  assert.equal(html.split(SOLIO_BRIDGE).length, 2, '확정 문구표 2번 그대로, 한 번');
  assert.match(html, /<a class="mn-bridge" href="\/reserve\/solio\/\?lang=ko&amp;from=ai-manual"><b class="arr">솔리오, 1인 기업 AI 업무 앱<\/b>/);
  const solio = [kit.slice(tipAt, kit.indexOf('</div>', tipAt)), SOLIO_BRIDGE].join('\n');
  assert.doesNotMatch(solio, /tel:|mailto:|kakao|카톡|전화|이메일|결제|가입하|회원가입|https?:\/\//, '심사 규정: 외부 결제 · 연락처 · 가입 강제 없이 synk.im 안 주소만');
  assert.ok(html.includes('<!--BUILD:BUY-->'), '구매처 자리');
});

test('채널점검 CLI: 표 · 꼴 검사 종료 코드, --승인 <id> --주소 <https://...>로 한 줄 반영', t => {
  const r = 채널점검([]);
  assert.equal(r.status, 0, r.stderr);
  for (const w of ['판매중', '심사대기', '예약중', '예정', '꼴 검사: 통과', 'kmong', 'kdp']) assert.ok(r.stdout.includes(w), w);
  assert.match(r.stdout, /합계: 판매중 4, 심사대기 3, 예약중 3, 예정 1/);
  // 반영은 복사본에서. 실제 원장의 크몽은 이미 승인이라 복사본에서만 심사대기로 되돌려 놓고 시험한다
  const file = tmpChannels(t, d => { Object.assign(d.channels.find(c => c.id === 'kmong'), { status: 'pending', url: null }); return d; });
  const before = fs.readFileSync(file, 'utf8');
  for (const [args, re] of [
    [['--승인', 'kmong', '--주소', 'http://kmong.com/gig/1'], /https:\/\//],
    [['--승인', 'kmong', '--주소', 'javascript:alert(1)'], /https:\/\//],
    [['--승인', 'kmong'], /--주소/],
    [['--승인', 'nope', '--주소', 'https://example.com/x'], /없는 채널/],
    [['--주소', 'https://example.com/x'], /함께/],
    [['--지움', 'kmong'], /모르는 인자/],
    [['--승인', 'kmong', '--승인', 'taling', '--주소', 'https://example.com/x'], /한 번만/],
    [['--승인', '--주소', 'https://example.com/x'], /값을 적어 주세요/],
  ]) {
    const b = 채널점검(args, file);
    assert.equal(b.status, 1, args.join(' '));
    assert.match(b.stderr, re, args.join(' '));
    assert.equal(fs.readFileSync(file, 'utf8'), before, `실패하면 원장을 바꾸지 않는다: ${args.join(' ')}`);
  }
  const ok = 채널점검(['--승인', 'kmong', '--주소', 'https://kmong.com/gig/899460'], file);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /반영: kmong 심사대기 → 판매중/);
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  const k = d.channels.find(c => c.id === 'kmong');
  assert.equal(k.status, 'approved');
  assert.equal(k.url, 'https://kmong.com/gig/899460');
  assert.match(d.updatedAt, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(d.updatedAt >= realChannels().updatedAt, '갱신 날짜는 뒤로 가지 않는다');
  assert.deepEqual(M.validateChannels(d), []);
  assert.deepEqual(d.channels.filter(c => c.id !== 'kmong'), realChannels().channels.filter(c => c.id !== 'kmong'), '다른 채널은 그대로');
  // 꼴이 틀린 원장 · 최상위 null · channels null 원소도 TypeError 없이 꼴 오류로 종료 1(A3)
  const broken = tmpChannels(t, x => { x.channels[0].status = 'approved'; x.channels[0].url = null; return x; });
  const e = 채널점검([], broken);
  assert.equal(e.status, 1);
  assert.match(e.stderr, /꼴 오류/);
  const brokenNull = tmpChannels(t, () => null);
  const e2 = 채널점검([], brokenNull);
  assert.equal(e2.status, 1);
  assert.match(e2.stderr, /꼴 오류/);
  const brokenItem = tmpChannels(t, x => { x.channels.push(null); return x; });
  const e3 = 채널점검([], brokenItem);
  assert.equal(e3.status, 1);
  assert.match(e3.stderr, /꼴 오류/);
});

test('구매처 줄: 스위치를 켜고 사전예약 판이 아닐 때만, 판매 중인 한국어 판만 싣는다', { skip: !글꼴도구() && 'python fontTools · brotli 없음' }, t => {
  const file = tmpChannels(t, d => { d.webbookBuyLinksOpen = true; Object.assign(d.channels.find(c => c.id === 'kmong'), { status: 'approved', url: 'https://kmong.com/gig/899460' }); return d; });
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-buy-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const r = spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--책판'], { encoding: 'utf8', env: { ...process.env, SYNK_MANUAL_OUT: out, SYNK_CHANNELS_FILE: file } });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const html = fs.readFileSync(path.join(out, 'ai', 'manual', 'index.html'), 'utf8');
  assert.ok(html.includes('<a class="go arr" href="https://kmong.com/gig/899460" rel="noopener" data-channel="kmong">크몽</a>'));
  assert.doesNotMatch(html, /gumroad|whop\.com|BUILD:BUY/, '영문 판매처는 한국어 웹북에 싣지 않는다');
  assert.ok(html.indexOf('class="mn-buy"') < html.indexOf('id="book"'), '웹북 문턱 앞(열람 코드 안내 칸)');
  const pre = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-buypre-'));
  t.after(() => fs.rmSync(pre, { recursive: true, force: true }));
  const p = buildPreorder(pre, { SYNK_CHANNELS_FILE: file });
  assert.equal(p.status, 0, p.stderr);
  assert.doesNotMatch(fs.readFileSync(path.join(pre, 'ai', 'manual', 'index.html'), 'utf8'), /mn-buy|kmong\.com/, '사전예약 판에는 켜져 있어도 싣지 않는다');
  // 꼴이 틀린 원장이면 빌드가 멈춘다
  const bad = tmpChannels(t, d => { d.channels[3].status = 'approved'; d.channels[3].url = null; return d; });
  const b = spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--책판'], { encoding: 'utf8', env: { ...process.env, SYNK_MANUAL_OUT: out, SYNK_CHANNELS_FILE: bad } });
  assert.equal(b.status, 1);
  assert.match(b.stderr, /판매처 원장 꼴/);
});
