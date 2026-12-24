// 새 검수 도구(tools/검수.mjs)의 시험. 진짜 git 저장소를 임시로 만들고 검수자만 가짜로 끼운다.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const 뿌리 = path.join(import.meta.dirname, '..');
const 불러오기 = (p) => import(new URL(`../tools/${p}`, import.meta.url));
const { 갈래정하기, 결과읽기, 다른관문, 막는가, 제품줄, 판정하기, 한번더 } = await 불러오기('lib/검수판정.mjs');
const { 막힌까닭, 띄울인자 } = await 불러오기('lib/검수눈.mjs');
const { 눈고르기 } = await 불러오기('검수.mjs');
const { 나가기전, 본판과같은가, 열린흠글 } = await 불러오기('lib/검수기록.mjs');
const { 달라진답, 시험들, 표본답 } = await 불러오기('lib/검수돌리기.mjs');

test('바뀐 것의 성질로 깊이를 가른다', () => {
  const 갈래 = (...경로) => { const g = 갈래정하기(경로.map((p) => ({ 경로: p, 더함: 10, 뺌: 0 }))); return `${g.갈래}${g.화면 ? '+화면' : ''}`; };
  assert.equal(갈래('desktop/src/solio-daily-ledger.cjs'), '되돌릴수없음');
  assert.equal(갈래('tools/플로우영상.js', 'tools/메타댓글자동화.js'), '되돌릴수없음');
  assert.equal(갈래('desktop/renderer/solio-daily-ledger.mjs'), '쓰는것+화면');
  assert.equal(갈래('experiences/drama/pilot/story/views.mjs'), '쓰는것');
  assert.equal(갈래('tools/작업표.js', 'tests/작업표.test.js'), '안쪽');
  assert.equal(갈래('docs/_ops/트랙.md', 'tests/결제.test.js', 'docs/주문서.md'), '안쪽');
  assert.equal(갈래('docs/설계_새것_20261225.md', 'docs/_ops/결정.md'), '설계글');
  assert.equal(갈래('docs/마케팅/LAB_가_mn_20261225/게시/01/게시결과.json'), '안쪽', '게시 기록은 코드가 아니라 글이다');
  assert.equal(갈래정하기([{ 경로: 'docs/새 기능.md', 더함: 9, 뺌: 0 }]).글만, true);
  assert.equal(갈래('docs/영업/방송국_제안서.md'), '대외글');
  assert.equal(갈래('docs/SHIFT/회사_소개서.html'), '대외글+화면');
  assert.equal(갈래('docs/영업/방송국_제안서.md', 'desktop/src/main.cjs'), '쓰는것');
  assert.equal(갈래정하기([{ 경로: 'tools/새도구.mjs', 더함: 301, 뺌: 0 }]).갈래, '큰안쪽');
  assert.equal(제품줄([{ 경로: 'app/a.js', 더함: 3, 뺌: 2 }, { 경로: 'tests/a.test.js', 더함: 90, 뺌: 0 }, { 경로: 'docs/a.md', 더함: 90, 뺌: 0 }]), 5);
  assert.equal(다른관문([{ 경로: 'docs/마케팅/LAB_가_mn_20261225/게시/01/캡션_mn_facebook.txt' }, { 경로: 'docs/마케팅/광고/컷표.json' }]).length, 2);
  assert.equal(다른관문([{ 경로: 'desktop/src/main.cjs' }]).length, 0);
});

test('두 판에서 돌린 결과로 지적을 가린다', () => {
  const 판 = (새, 바탕, 더 = {}) => 판정하기({ 새: 새.split(' '), 바탕: 바탕 ? 바탕.split(' ') : [], ...더 });
  assert.equal(판('어긋남 어긋남', '초록'), '이번에깨짐');
  assert.equal(판('죽음 죽음', '못부름'), '새기능의흠');
  assert.equal(판('어긋남 어긋남', '어긋남'), '약속못지킴');
  assert.equal(판('어긋남 어긋남', '어긋남', { 전부터: true }), '전부터있던흠');
  assert.equal(판('죽음 죽음', '죽음', { 자리탓: true }), '확인안됨');
  assert.equal(판('초록 초록', ''), '헛지적');
  assert.equal(판('초록 어긋남 초록 초록', '초록 초록 초록'), '이번에깨짐', '가끔만 깨지는 흠도 흠이다');
  assert.equal(판('초록 어긋남 초록 초록', '초록 어긋남 초록'), '전부터있던흠');
  assert.equal(판('못부름 못부름', ''), '확인안됨');
  assert.equal(판('안끝남 안끝남', '초록'), '이번에깨짐');
  const f = (판정, 얼마나, 되돌릴수없음 = false) => 막는가({ 판정, 얼마나, 되돌릴수없음 });
  assert.deepEqual([f('이번에깨짐', '가끔'), f('이번에깨짐', '드묾'), f('이번에깨짐', '드묾', true), f('전부터있던흠', '흔함', true), f('헛지적', '흔함')], [true, false, true, false, false]);
});

test('모델은 많아야 두 번, 되돌릴 수 없는 일만 세 번까지 부른다', () => {
  assert.equal(한번더({ 회차수: 0, 갈래: '쓰는것', 고친줄: 0 }), true);
  assert.equal(한번더({ 회차수: 1, 갈래: '쓰는것', 고친줄: 60 }), false);
  assert.equal(한번더({ 회차수: 1, 갈래: '쓰는것', 고친줄: 61 }), true);
  assert.equal(한번더({ 회차수: 1, 갈래: '되돌릴수없음', 고친줄: 1 }), true);
  assert.equal(한번더({ 회차수: 1, 갈래: '되돌릴수없음', 고친줄: 0 }), false);
  assert.equal(한번더({ 회차수: 2, 갈래: '쓰는것', 고친줄: 900, 앞회차막음: 3 }), false);
  assert.equal(한번더({ 회차수: 2, 갈래: '되돌릴수없음', 고친줄: 900, 앞회차막음: 0 }), false);
  assert.equal(한번더({ 회차수: 2, 갈래: '되돌릴수없음', 고친줄: 900, 앞회차막음: 2 }), true, '되돌릴 수 없는 일은 새 흠이 또 나왔으면 한 번 더');
  assert.equal(한번더({ 회차수: 3, 갈래: '되돌릴수없음', 고친줄: 900, 앞회차막음: 2 }), false);
});

test('바뀐 것의 성질과 쓴 모델로 볼 눈과 관점을 고른다', () => {
  const 고름 = (더) => 눈고르기({ 갈래: '쓰는것', 화면: false, 제품줄: 100, ...더 }).map((x) => `${x.차례[0]} ${x.관점}`).join(', ');
  assert.equal(고름({}), 'gpt 하루');
  assert.equal(고름({ 쓴이: 'gpt' }), 'fable 하루', '쓴 모델과 다른 회사가 먼저 본다');
  assert.equal(고름({ 갈래: '되돌릴수없음' }), 'gpt 하루, fable 상태표');
  assert.equal(고름({ 갈래: '되돌릴수없음', 다시: true }), 'gpt 상태표', '고친 뒤에는 한 눈이면 된다');
  assert.equal(고름({ 화면: true, 제품줄: 151 }), 'fable 하루, gpt 상태표');
  assert.equal(고름({ 화면: true, 제품줄: 150 }), 'fable 하루');
  assert.equal(고름({ 갈래: '큰안쪽', 제품줄: 900 }), 'gpt 하루');
  assert.equal(고름({ 갈래: '설계글' }), 'gpt 설계, fable 설계', '설계 글은 코드를 쓰기 전에 두 눈이 본다');
  assert.equal(고름({ 갈래: '대외글', 화면: true }), 'fable 글');
  assert.equal(고름({ 갈래: '되돌릴수없음', 누가: 'opus' }), 'opus 하루');
});

test('결과 글이 깨져도 시험 파일이 있으면 지적으로 살린다', () => {
  const r = 결과읽기('{"findings":[{', ['재현/01-합계.test.cjs'], 'G');
  assert.deepEqual(r.지적.map((f) => [f.번호, f.시험, f.얼마나]), [['G1', '재현/01-합계.test.cjs', '가끔']]);
});

const 짓기 = (자리, 파일들) => { for (const [p, 글] of Object.entries(파일들)) { fs.mkdirSync(path.dirname(path.join(자리, p)), { recursive: true }); fs.writeFileSync(path.join(자리, p), 글); } };

test('실행기는 왜 빨간지까지 읽고, 안 끝나는 시험을 끊는다', async (t) => {
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-run-'));
  t.after(() => fs.rmSync(자리, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const 머리 = "const test=require('node:test');const assert=require('node:assert/strict');const m=require('../m.cjs');\n";
  짓기(자리, {
    'm.cjs': "module.exports={더하기:(a,b)=>a-b,죽기(){throw new Error('제품이 죽음')}};",
    '재현/a.test.cjs': `${머리}test('t',()=>assert.equal(m.더하기(1,2),3));`,
    '재현/b.test.cjs': `${머리}test('t',()=>m.죽기());`,
    '재현/c.test.cjs': `${머리}test('t',()=>m.없는것());`,
    '재현/d.test.cjs': `${머리}test('t',()=>assert.equal(m.더하기(3,2),1));`,
    '재현/e.test.cjs': `${머리}test('t',()=>new Promise(()=>{setInterval(()=>{},50)}));`,
    '재현/f.test.cjs': "const test=require('node:test');const assert=require('node:assert/strict');test('t',()=>assert.ok(!process.env.SYNK_TEST_TOKEN&&require('node:os').homedir().includes('검수자료')));",
  });
  process.env.SYNK_TEST_TOKEN = '비밀';
  const r = await 시험들(자리, 'abcdef'.split('').map((x) => `재현/${x}.test.cjs`), { 제한ms: 8000, 동시: 6 });
  delete process.env.SYNK_TEST_TOKEN;
  assert.deepEqual([...r].sort().map(([, s]) => s.상태), ['어긋남', '죽음', '못부름', '초록', '안끝남', '초록']);

  짓기(자리, { '재현/표본.mjs': "import m from '../m.cjs';export default { '더하기 1 2': () => m.더하기(1, 2), 죽기: () => m.죽기(), 없는것: () => m.없는것() };" });
  const 답 = 표본답(자리, '재현/표본.mjs');
  assert.deepEqual([답['더하기 1 2'], 답.죽기], ['-1', '오류: 제품이 죽음']);
  assert.deepEqual(달라진답(답, { ...답, '더하기 1 2': '3', 새것: '1' }), [{ 이름: '더하기 1 2', 전: '-1', 뒤: '3' }]);
  assert.equal(표본답(자리, '재현/없다.mjs'), null);
});

test('배포 도구는 확인된 흠이 그대로 나갈 때만 멈추고, 아니면 어떤 검수를 거쳤는지 한 줄로 받는다', (t) => {
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-')), 작업 = path.join(집, '작업'), 기록 = path.join(집, '기록'), 앞 = process.env.SYNK_REVIEW_HOME;
  t.after(() => { if (앞 === undefined) delete process.env.SYNK_REVIEW_HOME; else process.env.SYNK_REVIEW_HOME = 앞; fs.rmSync(집, { recursive: true, force: true }); });
  process.env.SYNK_REVIEW_HOME = 기록;
  const git = (...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.autocrlf=false', ...a], { cwd: 작업, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  짓기(작업, { 'experiences/shop/src/a.mjs': 'export const a = 1;\n', 'experiences/shop/src/b.mjs': 'export const b = 1;\n', 'experiences/shop/dist/index.html': '<p>1</p>\n', 'experiences/other/index.html': '<p>2</p>\n' });
  git('init', '-q'); git('add', '-A'); git('commit', '-qm', '판');
  const 때 = new Date().toISOString(), 흠 = { 번호: 'G-1', 제목: '두 번 결제된다', 곳: 'experiences/shop/src/a.mjs:1', 판정: '이번에깨짐', 얼마나: '가끔', 상태: '열림' };
  const 적기 = (g) => 짓기(기록, { [`${g.이름}/기록.json`]: JSON.stringify({ 만든때: 때, 파일들: ['experiences/shop/src/a.mjs', 'experiences/shop/src/b.mjs'], 회차: [{ 때, 끝: git('rev-parse', 'HEAD'), 눈들: [] }], 지적: [흠], ...g }) });
  const 나감 = (...p) => 나가기전(작업, p.map((x) => path.join(작업, x)));
  assert.deepEqual(나감('experiences/shop/dist/index.html'), { 열림: [], 줄: '깨 보지 않고 나감' });
  적기({ 이름: 'shop-pay' });
  const 걸림 = 나감('experiences/shop/dist/index.html');
  assert.deepEqual(걸림.열림, [{ 이름: 'shop-pay', 번호: 'G-1', 제목: '두 번 결제된다' }], '검수한 것은 원천이고 나가는 것은 dist여도 같은 제품이면 안다');
  assert.match(열린흠글(걸림.열림), /넘김 shop-pay G-1 --까닭/);
  assert.equal(나감('experiences/other/index.html').열림.length, 0, '다른 제품은 상관없다');
  // 깨끗한 사본에서 지어 저장소 밖 폴더에 둔 것도 폴더 이름으로 알아본다
  짓기(집, { '꺼낸판/experiences/shop/src/a.mjs': 'export const a = 1;\n', '꺼낸판/experiences/shop/src/b.mjs': 'export const b = 1;\n', '꺼낸판/experiences/shop/dist/index.html': '<p>1</p>\n' });
  assert.equal(나가기전(작업, [path.join(집, '꺼낸판/experiences/shop/dist/index.html')]).열림.length, 1);
  짓기(작업, { 'experiences/shop/src/b.mjs': 'export const b = 2;\n' });
  assert.equal(나감('experiences/shop/dist/index.html').열림.length, 1, '흠이 짚은 파일이 그대로면 다른 파일을 고쳐도 그대로 나가는 것이다');
  짓기(작업, { 'experiences/shop/src/a.mjs': 'export const a = 2;\n' });
  assert.equal(나감('experiences/shop/dist/index.html').열림.length, 0, '그 파일을 고쳤으면 막지 않는다');
  git('commit', '-qam', '고침');
  적기({ 이름: 'shop-pay', 지적: [{ ...흠, 상태: '고침' }], 닫음: { 때, 나무: git('rev-parse', 'HEAD^{tree}') } });
  assert.deepEqual(나감('experiences/shop/dist/index.html'), { 열림: [], 줄: '깨보기 shop-pay 닫힘' });
  const 같나 = (이름, 커밋) => 본판과같은가(작업, 이름, 커밋, ['experiences/shop/src/a.mjs']);
  assert.deepEqual([같나('SHOP-pay', 'HEAD'), 같나('shop-pay', 'HEAD~1'), 같나('shop-none', 'HEAD')], [true, false, false], '닫힌 검수가 본 판이 정말 올라간 판인지 견준다');
  적기({ 이름: 'shop-pay', 만든때: '2020-01-01T00:00:00Z', 회차: [{ 때: '2020-01-01T00:00:00Z', 끝: git('rev-parse', 'HEAD'), 눈들: [] }] });
  assert.equal(나감('experiences/shop/dist/index.html').줄, '깨 보지 않고 나감', '두 주가 지난 기록은 보지 않는다');
});

test('깨 보고, 고치고, 닫는다', async (t) => {
  const 집 = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-flow-')));
  const 저장소 = path.join(집, 'repo'), 작업 = path.join(집, 'work');
  const 원래 = process.cwd(), 말 = [], 원로그 = console.log;
  Object.assign(process.env, { SYNK_REVIEW_HOME: path.join(집, '기록'), SYNK_REVIEW_COPIES: path.join(집, '사본') });
  const g = (자리, ...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...a], { cwd: 자리, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  t.after(() => {
    process.chdir(원래); console.log = 원로그;
    delete process.env.SYNK_REVIEW_HOME; delete process.env.SYNK_REVIEW_COPIES;
    fs.rmSync(집, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });
  fs.mkdirSync(저장소);
  g(저장소, 'init', '-q', '-b', 'master');
  짓기(저장소, { 'app/price.cjs': 'exports.total=(n,p)=>n*p;\n', 'app/package.json': '{}', 'tools/a.js': '', 'docs/긴 문서.md': '글', '.gitignore': 'node_modules\n' });
  g(저장소, 'add', '-A'); g(저장소, 'commit', '-qm', '처음'); g(저장소, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
  g(저장소, 'worktree', 'add', '-q', '-b', 'fix', 작업);
  짓기(작업, { 'app/price.cjs': 'exports.total=(n,p)=>n+p;\nexports.half=(x)=>x/2;\n', 'app/새 파일.cjs': "exports.x=require('./price.cjs').half(4);\n" });
  const 전상태 = g(작업, 'status', '--porcelain'), 전색인 = g(작업, 'ls-files', '-s');

  const { 실행 } = await 불러오기('검수.mjs');
  const 부른것 = [];
  const 머리 = "const test=require('node:test');const assert=require('node:assert/strict');const m=require('../app/price.cjs');\n";
  const 띄우기 = async (누가, { 자리, 지시문파일 }) => {
    부른것.push(누가);
    if (누가 === 'gpt') { 짓기(자리, { '재현/01-먼저쓴것.test.cjs': `${머리}test('t',()=>assert.equal(m.total(2,5),10));` }); return { 됨: false, 까닭: '한도', 분: 0 }; }
    const 지시문 = fs.readFileSync(지시문파일, 'utf8');
    assert.match(지시문, /app\/새 파일\.cjs/);
    assert.match(fs.readFileSync(path.join(자리, '검수자료/변경.diff'), 'utf8'), /n\+p/);
    assert.ok(!fs.existsSync(path.join(자리, 'docs')), '바뀌지 않은 문서는 꺼내지 않는다');
    짓기(자리, {
      'app/price.cjs': '// 검수자가 제품을 고쳐 놓아도 판정에는 남지 않는다\nexports.total=(n,p)=>n*p;exports.half=(x)=>x/2;',
      '재현/01-합계.test.cjs': `${머리}test('t',()=>assert.equal(m.total(3,24000),72000));`,
      '재현/02-헛것.test.cjs': `${머리}test('t',()=>assert.equal(m.half(4),2));`,
      '재현/03-새것.test.cjs': `${머리}test('t',()=>assert.equal(m.half(0),1));`,
      '재현/표본.mjs': "import m from '../app/price.cjs';export default { '3개 24000원': () => m.total(3, 24000), '2개 2원': () => m.total(2, 2) };",
      '재현/결과.json': JSON.stringify({ promise: '합계를 낸다', minor: ['작은 것'], findings: [
        { title: '글과 코드가 어긋난다', often: '가끔', quotes: [{ file: 'app/price.cjs', text: 'exports.total=(n,p)=>n+p;' }, { file: 'app/새 파일.cjs', text: "exports.x=require('./price.cjs').half(4);" }] },
        { title: '지어낸 인용', often: '흔함', quotes: [{ file: 'app/price.cjs', text: '이런 글은 어디에도 없다' }, { file: 'app/새 파일.cjs', text: 'half(4)' }] },
        { title: '합계가 틀린다', where: 'app/price.cjs:1', often: '흔함', repro: '01-합계.test.cjs' },
        { title: '헛지적', often: '흔함', repro: '02-헛것.test.cjs' },
        { title: '드문 새 흠', often: '드묾', repro: '03-새것.test.cjs' }] }),
    });
    return { 됨: true, 까닭: '', 분: 1 };
  };
  const 치기 = (...a) => 실행(a, { 띄우기 });
  console.log = (x) => 말.push(String(x));
  process.chdir(저장소);
  await assert.rejects(() => 치기(), /여러 세션이 함께 쓰는 작업본/);
  process.chdir(작업);
  assert.equal(await 치기(), 0);
  assert.match(말.join('\n'), /다른 회사의 한 눈/);
  await assert.rejects(() => 치기('깨보기', 'one'), /--배경/);

  assert.equal(await 치기('깨보기', 'one', '--배경', '수량과 값을 곱한 합계'), 1);
  assert.deepEqual(부른것, ['gpt', 'opus'], 'GPT가 막히면 다음 눈이 이어서 본다');
  const 기록 = () => JSON.parse(fs.readFileSync(path.join(집, '기록/one/기록.json'), 'utf8'));
  assert.deepEqual(기록().지적.map((f) => f.판정), ['이번에깨짐', '읽어서찾음', '확인안됨', '이번에깨짐', '헛지적', '새기능의흠'], '막힌 눈이 써 둔 시험도 버리지 않는다');
  assert.match(말.join('\n'), /답이 달라진 입력 1개[\s\S]*3개 24000원[\s\S]*전 72000[\s\S]*뒤 24003/, '앞 판과 답이 달라진 입력을 보여 준다');
  assert.equal(g(작업, 'status', '--porcelain'), 전상태, '작업본의 파일은 그대로다');
  assert.equal(g(작업, 'ls-files', '-s'), 전색인, '작업본의 색인도 그대로다');

  말.length = 0;
  assert.equal(await 치기('깨보기', 'one'), 1, '고치지 않으면 그대로 남는다');
  assert.equal(부른것.length, 2, '고친 뒤 확인에는 모델을 부르지 않는다');
  assert.equal(await 치기('확인', 'one'), 2);
  assert.equal(await 치기('확인', 'app/price.cjs'), 2, '경로로도 찾는다');
  assert.equal(await 치기('확인', 'tools'), 0, '깨 본 적 없는 변경은 막지 않는다');

  짓기(작업, { 'app/price.cjs': 'exports.total=(n,p)=>n*p;\nexports.half=(x)=>x/2;\n' });
  assert.equal(await 치기('깨보기', 'one'), 0);
  assert.equal(부른것.length, 2);
  assert.match(말.join('\n'), /닫힘: one/);
  assert.deepEqual(fs.readdirSync(path.join(집, '사본')), [], '닫히면 사본을 치운다');
  assert.equal(await 치기('확인', 'one'), 0);
  const 문제 = JSON.parse(fs.readFileSync(path.join(집, '기록/문제집.json'), 'utf8'));
  assert.deepEqual([문제.length, 문제[0].이름, 문제[0].정답.length > 0, g(작업, 'rev-parse', 'refs/synk/problem/one/b').trim() === 문제[0].흠판], [1, 'one', true, true], '닫힌 검수는 문제집에 남는다');

  짓기(작업, { 'app/price.cjs': 'exports.total=(n,p)=>n+p;\nexports.half=(x)=>x/2;\n' });
  assert.equal(await 치기('확인', 'one'), 2, '닫은 뒤 같은 흠이 돌아오면 알아챈다');
  g(작업, 'add', '-A'); g(작업, 'commit', '-qm', '되돌아간 판'); g(저장소, 'update-ref', 'refs/remotes/origin/master', g(작업, 'rev-parse', 'HEAD').trim());
  말.length = 0;
  짓기(작업, { 'app/price.cjs': 'exports.total=(n,p)=>n*p;\nexports.half=(x)=>x/2;\n', 'app/price.test.cjs': "const test=require('node:test');const assert=require('node:assert/strict');test('합계',()=>assert.equal(require('./price.cjs').total(3,4),12));" });
  assert.equal(await 치기('깨보기', 'two', '--배경', '합계를 바로잡는다'), 0);
  assert.equal(부른것.length, 2, '작은 고침은 함께 낸 시험으로 닫는다');
  assert.match(말.join('\n'), /앞 판에서는 깨지고 지금은 통과/);
  assert.equal(await 치기('치우기', 'one'), 0);
  assert.ok(!fs.existsSync(path.join(집, '기록/one')));
});

test('검수 도구는 비밀값이나 바깥 서비스를 스스로 부르지 않는다', () => {
  for (const p of ['검수.mjs', 'lib/검수사본.mjs', 'lib/검수판정.mjs', 'lib/검수돌리기.mjs', 'lib/검수눈.mjs']) {
    const 글 = fs.readFileSync(path.join(뿌리, 'tools', p), 'utf8');
    assert.doesNotMatch(글, /API_KEY|fetch\(|https?:\/\//, p);
  }
  assert.ok(띄울인자('fable', '사본', '글').includes('--구독만'), 'Claude 눈은 구독만 쓴다');
  assert.equal(막힌까닭('준비\n[워커] 주간 한도 100% 소진\n\nNode.js v26.13.0\n'), '[워커] 주간 한도 100% 소진', '막힌 까닭은 사람이 알아볼 줄로 남긴다');
});
