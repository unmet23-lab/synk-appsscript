// 새 검수 도구(tools/검수.mjs)의 시험. 진짜 git 저장소를 임시로 만들고 검수자만 가짜로 끼운다.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const 뿌리 = path.join(import.meta.dirname, '..');
const 가져오기 = createRequire(import.meta.url);
const 불러오기 = (p) => import(new URL(`../tools/${p}`, import.meta.url));
const { 갈래정하기, 결과읽기, 다른관문, 막는가, 제품줄, 짚은파일, 판정하기, 한번더 } = await 불러오기('lib/검수판정.mjs');
const { 눈띄우기, 막힌까닭, 띄울인자, 얼마나겪나 } = await 불러오기('lib/검수눈.mjs');
const { 눈고르기 } = await 불러오기('검수.mjs');
const { 기록쓰기, 기록읽기, 나가기전, 넘김적기, 배포전확인, 본판과같은가, 쉬게하기, 열린흠글, 지금기록, 차례로 } = await 불러오기('lib/검수기록.mjs');
const { 검수자환경, 달라진답, 시험들, 표본답 } = await 불러오기('lib/검수돌리기.mjs');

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
  assert.equal(고름({ 쓴이: 'gpt' }), 'opus 하루', '쓴 모델과 다른 회사가 먼저 본다');
  assert.equal(고름({ 갈래: '되돌릴수없음' }), 'gpt 하루, opus 상태표');
  assert.equal(고름({ 갈래: '되돌릴수없음', 다시: true }), 'gpt 상태표', '고친 뒤에는 한 눈이면 된다');
  assert.equal(고름({ 화면: true, 제품줄: 151 }), 'gpt 하루, opus 상태표', '화면도 쓴 모델과 다른 회사가 먼저 본다');
  assert.equal(고름({ 화면: true, 제품줄: 150 }), 'gpt 하루');
  assert.equal(고름({ 갈래: '큰안쪽', 제품줄: 900 }), 'gpt 하루');
  assert.equal(고름({ 갈래: '설계글' }), 'gpt 설계, opus 설계', '설계 글은 코드를 쓰기 전에 두 눈이 본다');
  assert.equal(고름({ 갈래: '대외글', 화면: true }), 'opus 글', '대외 글은 적지 않으면 GPT가 쓴 것으로 본다');
  assert.equal(고름({ 갈래: '대외글', 쓴이: 'claude' }), 'gpt 글');
  assert.equal(고름({ 갈래: '되돌릴수없음', 누가: 'opus' }), 'opus 하루');
  assert.equal(고름({ 갈래: '되돌릴수없음', 다시: true, 비었던관점: '하루' }), 'gpt 하루', '앞 회차에 비었던 관점부터 채운다');
});

test('결과 글이 깨져도 시험 파일이 있으면 지적으로 살린다', () => {
  const r = 결과읽기('{"findings":[{', ['재현/01-합계.test.cjs'], 'G');
  assert.deepEqual([r.끝남, r.지적.map((f) => [f.번호, f.시험, f.얼마나])], [false, [['G1', '재현/01-합계.test.cjs', '가끔']]], '끝까지 적지 못한 결과는 끝난 검수로 세지 않는다');
  const 얼마나 = (often) => 결과읽기(JSON.stringify({ findings: [{ title: '흠', often }] }), [], 'G').지적[0].얼마나;
  assert.deepEqual(['흔함', '가끔 (한 달에 한 번)', '드묾', '', undefined, '드묾은 아니고 흔함'].map(얼마나), ['흔함', '가끔', '드묾', '가끔', '가끔', '흔함'], '적지 않은 것을 드물다고 읽지 않는다');
  for (const repro of ['재현/01-합계.test.cjs', '01-합계', ' 「01-합계.test.cjs」 ']) assert.equal(결과읽기(JSON.stringify({ findings: [{ title: '흠', repro }] }), ['재현/01-합계.test.cjs'], 'G').지적.length, 1, repro);
  assert.equal(결과읽기('{"findings":[]}', [], 'G').끝남, true);
});

test('지적의 「곳」이 짚은 파일을 줄여 적은 것까지 알아본다', () => {
  const 파일들 = ['Code.js', 'Code.json', 'app/src/order.mjs', 'app/src/other/order.mjs', 'app/main.js', 'web/main.js', 'docs/주문 안내.md'];
  for (const [곳, 답] of [
    ['app/src/order.mjs:31', ['app/src/order.mjs']], ['src/order.mjs:31', ['app/src/order.mjs']], ['D:\\복사본\\app\\src\\order.mjs:3', ['app/src/order.mjs']],
    ['order.mjs:3', ['app/src/order.mjs', 'app/src/other/order.mjs']], ['Code.json 2줄', ['Code.json']], ['Code.js:2', ['Code.js']], ['./Code.js', ['Code.js']],
    ['main.js와 (web/main.js:4)', ['app/main.js', 'web/main.js']], ['lib/main.js', []], ['docs/주문 안내.md:7', ['docs/주문 안내.md']], ['주문하기 단추', []],
  ]) assert.deepEqual(짚은파일(곳, 파일들), 답, 곳);
});

const 짓기 = (자리, 파일들) => { for (const [p, 글] of Object.entries(파일들)) { fs.mkdirSync(path.dirname(path.join(자리, p)), { recursive: true }); fs.writeFileSync(path.join(자리, p), 글); } };

test('실행기는 왜 빨간지까지 읽고, 안 끝나는 시험을 끊는다', async (t) => {
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-run-'));
  t.after(() => fs.rmSync(자리, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const 머리 = "const test=require('node:test');const assert=require('node:assert/strict');const m=require('../m.cjs');\n";
  짓기(자리, {
    'm.cjs': "module.exports={더하기:(a,b)=>a-b,죽기(){throw new Error('제품이 죽음')},바쁨(한번){const fs=require('node:fs');if(한번&&fs.existsSync('돌았다'))return;fs.writeFileSync('돌았다','');throw new Error('spawnSync git ETIMEDOUT')},"
      + "처음만느림(){const fs=require('node:fs');if(fs.existsSync('느렸다'))return;fs.writeFileSync('느렸다','');return new Promise((r)=>setTimeout(r,4000))}};",
    '재현/a.test.cjs': `${머리}test('t',()=>assert.equal(m.더하기(1,2),3));`,
    '재현/b.test.cjs': `${머리}test('t',()=>m.죽기());`,
    '재현/c.test.cjs': `${머리}test('t',()=>m.없는것());`,
    '재현/d.test.cjs': `${머리}test('t',()=>assert.equal(m.더하기(3,2),1));`,
    '재현/e.test.cjs': `${머리}test('t',()=>new Promise(()=>{setInterval(()=>{},50)}));`,
    '재현/g.test.cjs': `${머리}test('t',()=>m.바쁨(true));`,
    '재현/h.test.cjs': `${머리}test('t',()=>m.바쁨());`,
    '재현/i.test.cjs': `${머리}test('t',{timeout:3000},()=>m.처음만느림());`,
    '재현/f.test.cjs': "const test=require('node:test');const assert=require('node:assert/strict');test('t',()=>assert.ok(!process.env.SYNK_TEST_TOKEN&&require('node:os').homedir().includes('검수자료')));",
  });
  process.env.SYNK_TEST_TOKEN = '비밀';
  const r = await 시험들(자리, 'abcdefghi'.split('').map((x) => `재현/${x}.test.cjs`), { 제한ms: 8000, 동시: 9 });
  delete process.env.SYNK_TEST_TOKEN;
  assert.deepEqual([...r].sort().map(([, s]) => s.상태), ['어긋남', '죽음', '못부름', '초록', '안끝남', '초록', '초록', '못부름', '초록'], '컴퓨터가 바빠 못 돌거나 늦은 것은 다시 돌리고, 못 돈 것은 흠으로 세지 않는다. 혼자서도 안 끝나면 그대로 둔다');

  짓기(자리, { '재현/표본.mjs': "import m from '../m.cjs';export default { '더하기 1 2': () => m.더하기(1, 2), 죽기: () => m.죽기(), 없는것: () => m.없는것() };" });
  const 답 = 표본답(자리, '재현/표본.mjs');
  assert.deepEqual([답['더하기 1 2'], 답.죽기], ['-1', '오류: 제품이 죽음']);
  assert.deepEqual(달라진답(답, { ...답, '더하기 1 2': '3', 새것: '1' }), [{ 이름: '더하기 1 2', 전: '-1', 뒤: '3' }]);
  assert.equal(표본답(자리, '재현/없다.mjs'), null);
});

test('시험은 저마다 새 집에서 돌아 서로가 남긴 것에 걸리지 않고, 끝나면 집을 치운다', async (t) => {
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-home-'));
  t.after(() => fs.rmSync(자리, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const 글 = "const fs=require('node:fs'),os=require('node:os'),path=require('node:path');const 본것=fs.readdirSync(os.homedir());fs.writeFileSync(path.join(os.tmpdir(),'상태.json'),'1');";
  짓기(자리, Object.fromEntries(['a', 'b'].map((x) => [`재현/${x}.test.cjs`, `${글}require('node:test')('t',()=>require('node:assert/strict').deepEqual(본것,['AppData']));`])));
  짓기(자리, { '재현/표본.mjs': "import { createRequire } from 'node:module';const require=createRequire(import.meta.url);" + `${글}export default { 집: () => 본것.length };` });
  for (const 번 of [1, 2]) assert.deepEqual([...(await 시험들(자리, ['재현/a.test.cjs', '재현/b.test.cjs'])).values()].map((r) => r.상태), ['초록', '초록'], `${번}번째`);
  assert.deepEqual(표본답(자리, '재현/표본.mjs'), { 집: '1' });
  // 집 이름이 부를 때마다 달라도 두 판의 글은 견줄 수 있다(파일 주소로 바꿔 적은 것까지). 안 그러면 두 판이 똑같이 못 찾은 파일을 이번에 깨진 것으로 본다
  짓기(자리, { '재현/c.test.cjs': "require('node:test')('t',()=>require('node:fs').readFileSync(require('node:path').join(require('node:os').homedir(),'없는것.json')));",
    '재현/표본2.mjs': "import os from 'node:os';import { pathToFileURL } from 'node:url';export default { 자리: () => os.homedir(), 주소: () => pathToFileURL(os.homedir()).href };",
    '재현/d.test.cjs': "require('node:test')('t',()=>require('node:assert/strict').equal(process.env.LANG,'mn'));" });
  const 한번 = async () => (await 시험들(자리, ['재현/c.test.cjs'])).get('재현/c.test.cjs').글, 글들 = [await 한번(), await 한번()];
  assert.match(글들[0], /검수자료[\\/]+집[\\/]+없는것\.json/);
  assert.equal(글들[0], 글들[1]);
  assert.deepEqual(표본답(자리, '재현/표본2.mjs'), 표본답(자리, '재현/표본2.mjs'));
  assert.equal((await 시험들(자리, ['재현/d.test.cjs'], { env: { ...process.env, LANG: 'mn' } })).get('재현/d.test.cjs').상태, '초록', '부르는 쪽이 정한 환경도 그대로 쓴다');
  assert.deepEqual(fs.readdirSync(path.join(자리, '검수자료')), []);
});

test('남이 잠깐 쥔 것은 다시 하고, 앞에서 쓴 결과가 남으면 새로 본 것으로 치지 않는다', async (t) => {
  const { 베끼기, 비우기 } = await 불러오기('lib/검수사본.mjs'), 자리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-busy-'));
  process.env.SYNK_REVIEW_COPIES = path.dirname(자리);
  t.after(() => { t.mock.restoreAll(); delete process.env.SYNK_REVIEW_COPIES; fs.rmSync(자리, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
  const 막힘 = () => { throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); }, 원복사 = fs.cpSync, 원목록 = fs.readdirSync;
  짓기(자리, { '재현/결과.json': '{}' });
  t.mock.method(Atomics, 'wait', () => 'timed-out');
  let 번 = 0; t.mock.method(fs, 'cpSync', (...a) => ((번 += 1) < 3 ? 막힘() : 원복사(...a)));
  let 못읽음 = 1; t.mock.method(fs, 'readdirSync', (...a) => ((못읽음 -= 1) >= 0 ? 막힘() : 원목록(...a))); // 목록을 한 번 못 읽었다고 빈 폴더로 보면, 다음에 비울 때 하나뿐인 원본까지 지운다
  assert.deepEqual([베끼기(path.join(자리, '재현'), path.join(자리, '기록')), fs.readdirSync(path.join(자리, '기록'))], [[], ['결과.json']]);
  t.mock.method(fs, 'rmSync', 막힘); t.mock.method(fs, 'renameSync', 막힘);
  assert.throws(() => 비우기(자리, '재현'), /비우지 못했다/);
  process.env.SYNK_REVIEW_HOME = path.join(자리, '없는 폴더');
  try { 쉬게하기(자리, 'gpt', '쓸 수 있는 계정이 없다'); } finally { delete process.env.SYNK_REVIEW_HOME; } // 다음에 덜 부르려는 표시일 뿐이라 못 적어도 검수를 멈추지 않는다
});

test('다른 세션이 기록을 읽는 순간에 적어도 잃지 않는다', async (t) => {
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-record-')), 앞 = process.env.SYNK_REVIEW_HOME;
  process.env.SYNK_REVIEW_HOME = 집;
  t.after(() => { if (앞 === undefined) delete process.env.SYNK_REVIEW_HOME; else process.env.SYNK_REVIEW_HOME = 앞; fs.rmSync(집, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
  기록쓰기(집, { 이름: 'read', 판: 1, 지적: [{ 번호: 'G-1' }, { 번호: 'G-2' }] });
  const 읽는쪽 = spawn(process.execPath, ['-e', "const fs=require('fs'),h=fs.openSync(process.argv[1],'r');console.log('쥠');setTimeout(()=>fs.closeSync(h),400)", path.join(집, 'read/기록.json')], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  await new Promise((r) => 읽는쪽.stdout.once('data', r));
  const 도는것 = { ...기록읽기(집, 'read'), 판: 2 };
  기록쓰기(집, 도는것);
  assert.equal(기록읽기(집, 'read').판, 2);
  // 두 창이 저마다 넘기고, 그 전에 읽어 둔 검수가 끝나며 제 것을 적어도 넘긴 것은 모두 남는다
  넘김적기(집, 기록읽기(집, 'read'), ['G-1'], '이쪽 창에서 넘김'); 넘김적기(집, { 이름: 'read', 지적: [] }, ['G-2'], '저쪽 창에서 넘김'); 기록쓰기(집, 도는것);
  assert.deepEqual(기록읽기(집, 'read').지적.map((f) => `${f.상태} ${f.까닭}`), ['넘김 이쪽 창에서 넘김', '넘김 저쪽 창에서 넘김']);
});

test('검수자가 돌리는 것은 이 컴퓨터의 실제 기록에 남지 않는다', (t) => {
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-env-'));
  t.after(() => fs.rmSync(자리, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = 검수자환경(자리, { USERPROFILE: '집', SYNK_LEARNING_SPOOL_DIR: '실제스풀', SYNK_X_TOKEN: '비밀' });
  assert.equal(env.USERPROFILE, '집', '로그인은 집 폴더에 있어 그대로 둔다');
  assert.equal(env.SYNK_X_TOKEN, undefined);
  for (const k of ['SYNK_LEARNING_SPOOL_DIR', 'SYNK_CORTEX_TELEMETRY_DIR']) assert.ok(env[k].startsWith(path.join(자리, '검수자료')), k);

  짓기(자리, { '재현/본보기.mjs': "import os from 'node:os';console.log(os.homedir());process.exitCode=process.argv[2]==='셋'?3:1;" });
  const r = spawnSync(process.execPath, [path.join(뿌리, 'tools/lib/검수돌리기.mjs'), '--대본', '재현/본보기.mjs', '셋'], { cwd: 자리, encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 3, r.stderr);
  assert.equal(path.basename(r.stdout.trim()), '집', '시험이 아닌 대본도 사본 안의 집에서 돈다');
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
  const 확인 = (이름, 까닭) => 배포전확인(작업, [path.join(작업, 'experiences/shop/dist/index.html')], { 이름, 까닭 }); // 배포 도구의 --검수 <이름>과 --검수없이 "<까닭>"
  assert.deepEqual(나감('experiences/shop/dist/index.html'), { 열림: [], 줄: '깨 보지 않고 나감' });
  적기({ 이름: 'shop-pay' });
  const 걸림 = 나감('experiences/shop/dist/index.html');
  assert.deepEqual(걸림.열림, [{ 이름: 'shop-pay', 번호: 'G-1', 제목: '두 번 결제된다' }], '검수한 것은 원천이고 나가는 것은 dist여도 같은 제품이면 안다');
  assert.match(열린흠글(걸림.열림), /넘김 shop-pay G-1 --까닭/);
  for (const 답 of [확인(), 확인('shop-pay'), 확인('', '글자만 고침')]) assert.match(답.막힘, /두 번 결제된다/, '어느 깃발을 적어도 열린 흠이 그대로 나가면 멈춘다');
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
  적기({ 이름: 'other-fix', 파일들: ['experiences/other/index.html'], 지적: [], 닫음: { 때, 나무: git('rev-parse', 'HEAD^{tree}') } });
  for (const [이름, 까닭, 줄] of [
    ['', '', '깨보기 shop-pay 닫힘'], ['shop-pay', '', '깨보기 shop-pay 닫힘'],
    ['other-fix', '', '깨보기 shop-pay 닫힘(--검수 other-fix)'], // 이번에 나가는 파일을 본 기록이 아니면 그렇다는 것이 드러난다
    ['', '글자만 고침', '깨보기 shop-pay 닫힘. 글자만 고침'],
    ['', '깨보기 shop-pay 닫힘', '깨보기 shop-pay 닫힘'], // 미리 보기가 적어 준 줄을 그대로 옮긴 것
    ['shop-none', '그냥 나간다', '깨보기 shop-pay 닫힘. 그냥 나간다'], // 둘 다 주면 까닭만 본다
  ]) assert.deepEqual(확인(이름, 까닭), { 줄 });
  for (const 이름 of ['shop-none', 'Shop-Pay-r2', path.join(집, '검수', 'shop-pay')]) assert.match(확인(이름).막힘, /이라는 검수 기록이 없다.*검수\.mjs 보기.*이번에 나가는 파일을 본 것: shop-pay 닫힘.*--검수없이 "<까닭>"/);
  const 같나 = (이름, 커밋) => 본판과같은가(작업, 이름, 커밋, ['experiences/shop/src/a.mjs']);
  assert.deepEqual([같나('SHOP-pay', 'HEAD'), 같나('shop-pay', 'HEAD~1'), 같나('shop-none', 'HEAD')], [true, false, false], '닫힌 검수가 본 판이 정말 올라간 판인지 견준다');
  // 닫은 뒤 다시 바뀐 것, 옆에 있는 깨진 기록, 글로만 찾은 지적, 줄끝이 다른 작업본
  짓기(작업, { 'experiences/shop/src/a.mjs': 'export const a = 3;\n' });
  짓기(기록, { 'broken/기록.json': '{"이름":' });
  assert.equal(나감('experiences/shop/dist/index.html').줄, '깨보기 shop-pay 닫힌 뒤 또 바뀜');
  적기({ 이름: 'shop-pay--2', 지적: [{ ...흠, 판정: '읽어서찾음' }], 회차: [{ 때, 끝: git('rev-parse', 'HEAD~1'), 눈들: [] }] });
  assert.equal(나감('experiences/shop/dist/index.html').열림.length, 0, '배포는 깨지는 시험으로 확인한 흠만 멈춘다');
  assert.deepEqual(['shop-pay', 'shop-pay--2', 'shop-pay--3', 'shop-none', 'Shop-pay', '../shop-pay', undefined].map((이름) => 지금기록(작업, 이름)?.이름 ?? null),
    ['shop-pay--2', 'shop-pay--2', null, null, null, null, null], '이름만 적으면 이어진 것의 마지막이고, 이름이 될 수 없는 글은 없는 것이다');
  적기({ 이름: 'shop-pay--2', 회차: [{ 때, 끝: git('rev-parse', 'HEAD~1'), 눈들: [] }] });
  짓기(작업, { 'experiences/shop/src/a.mjs': 'export const a = 1;\r\n' });
  assert.deepEqual(나감('experiences/shop/src/a.mjs').열림.map((x) => x.이름), ['shop-pay--2'], '줄끝만 다른 것은 같은 글이다');
  if (process.platform === 'win32') assert.equal(나감('Experiences/Shop/src/A.mjs').열림.length, 1, '윈도는 대소문자를 달리 적어도 같은 파일이다');
  assert.equal(나가기전(작업, [{ 파일: path.join(작업, 'experiences/shop/src/a.mjs'), 내용: Buffer.from('export const a = 9;\n') }]).열림.length, 0, '나갈 글을 따로 주면 그 글로 견준다');
  fs.rmSync(path.join(기록, 'shop-pay--2'), { recursive: true });
  적기({ 이름: 'shop-pay', 만든때: '2020-01-01T00:00:00Z', 회차: [{ 때: '2020-01-01T00:00:00Z', 끝: git('rev-parse', 'HEAD'), 눈들: [] }] });
  assert.equal(나감('experiences/shop/dist/index.html').줄, '깨 보지 않고 나감', '두 주가 지난 기록은 보지 않는다');
  짓기(작업, { 'experiences/shop/src/a.mjs': 'export const a = 2;\n' });
  assert.match(확인('shop-pay').막힘, /두 번 결제된다/, '이름으로 짚은 검수는 두 주가 지났어도 열린 흠을 본다');
  짓기(기록, { 'shop-pay/기록.json': '{"이름":' });
  적기({ 이름: 'shop-pay--2' });
  assert.match(확인('shop-pay--2').막힘, /두 번 결제된다/, '앞 회차의 기록이 깨져 있어도 짚은 기록의 흠은 본다');
});

/** 임시 저장소와 그 작업 사본. 기록과 검수 사본도 임시 자리에 둔다. */
function 무대(t) {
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
  const 기록 = (이름) => JSON.parse(fs.readFileSync(path.join(집, `기록/${이름}/기록.json`), 'utf8'));
  return { 집, 저장소, 작업, g, 말, 기록 };
}

test('시험은 로그인 창을 여는 명령줄 도구를 찾지 못하고, 부르는 쪽이 건 훅을 물려받지 않는다', async (t) => {
  const { 시험환경 } = await 불러오기('lib/검수돌리기.mjs'), 집 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-path-'));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  짓기(집, { '구글/agy.exe': '', '다른 것/a.exe': '' });
  const 길 = (...이름) => 이름.map((d) => path.join(집, d)).join(path.delimiter);
  assert.equal(시험환경(집, { PATH: 길('다른 것', '구글', '없는 것') }).PATH, 길('다른 것', '없는 것'));
  assert.equal(시험환경(집, { NODE_OPTIONS: '--require 기록기.cjs' }).NODE_OPTIONS, undefined, '훅이 오류 자취에 끼면 없는 파일을 부른 시험을 제품이 죽은 것으로 읽는다');
});

test('문서는 바뀐 글이 든 폴더의 바로 아래만 펴고, 안쪽 그림과 영상은 펴지 않는다', async (t) => {
  const { 저장소, g } = 무대(t), { 사본닫기, 사본열기, 앱뿌리 } = await 불러오기('lib/검수사본.mjs');
  assert.deepEqual(['docs/안내.md', 'docs/시안.html', 'docs/화면/판.html', 'experiences/값.json'].map((p) => 앱뿌리([저장소], p)), ['docs/*', 'docs/*', 'docs/화면', 'experiences/*'], '화면은 곁의 그림까지 펴되, 갈래를 통째로 펴지는 않는다');
  짓기(저장소, Object.fromEntries(['tools/a.js', ...['안내.md', '옆 글.md', '그림/큰것.png', '_ops/결정.md', '_ops/보관/옛것.md', '화면/판.html', '화면/그림/곁.png', '편들/목록.md', '편들/이번/원고.md', '편들/이번/컷/1.png', '편들/남의 것/컷.png'].map((p) => `docs/${p}`)].map((p) => [p, p])));
  g(저장소, 'add', '-A'); g(저장소, 'commit', '-qm', '처음');
  const 커밋 = g(저장소, 'rev-parse', 'HEAD').trim();
  const 편것 = (파일들, 꺼냄) => {
    const 자리 = 사본열기({ 뿌리: 저장소, 이름: 'docs-1', 커밋, 꺼냄, 파일들: 파일들.map((p) => `docs/${p}`) }), 문서 = path.join(자리, 'docs');
    return fs.readdirSync(문서, { recursive: true, withFileTypes: true }).filter((x) => x.isFile()).map((x) => path.relative(문서, path.join(x.parentPath, x.name)).replaceAll('\\', '/')).sort();
  };
  const 처음 = ['안내.md', '옆 글.md', '_ops/결정.md', '화면/판.html', '화면/그림/곁.png', '편들/이번/원고.md', '편들/이번/컷/1.png'];
  assert.deepEqual(편것(['편들/이번/원고.md', '안내.md', '화면/판.html', '_ops/결정.md']), [...처음].sort(), '화면과 편 폴더는 곁의 그림까지 편다');
  assert.deepEqual(편것(['_ops/보관/옛것.md', '편들/목록.md']), [...처음, '_ops/보관/옛것.md', '편들/목록.md'].sort(), '같은 사본을 다시 열어 더 꺼내도 앞서 편 것이 남는다');
  const 자리 = path.join(process.env.SYNK_REVIEW_COPIES, 'docs-1');
  사본닫기(자리);
  assert.deepEqual(편것([], ['docs']), ['안내.md', '옆 글.md'], '예전 기록에 통째로 적힌 갈래도 바로 아래만 편다');
  사본닫기(자리);
});

test('깨 보고, 고치고, 닫는다', async (t) => {
  const { 집, 저장소, 작업, g, 말, 기록: 읽기 } = 무대(t);
  짓기(저장소, { 'app/price.cjs': 'exports.total=(n,p)=>n*p;\n', 'app/package.json': '{}', 'tools/a.js': '', 'docs/긴 문서.md': '합계는 수량과 값을 곱한다', 'tax/세금.cjs': 'exports.세금=(x)=>x/10;\n', '.gitignore': 'node_modules\nout\n', 'node_modules/pkg/index.js': 'module.exports=7;', 'node_modules/pkg/node_modules/dep/index.js': '1' });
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
    짓기(자리, { 'node_modules/.cache/낡은것': '1', 'app/out/낡은 빌드.js': '1' }); // 검수자가 남긴 캐시와 빌드
    const 꺼냄 = spawnSync(process.execPath, ['검수자료/돌리기.mjs', '--꺼내기', 'tax'], { cwd: 자리, encoding: 'utf8' });
    assert.match(꺼냄.stdout, /꺼냄 tax/, '.git에 쓰지 못하는 눈도 다른 폴더를 꺼낸다');
    fs.appendFileSync(path.join(자리, '재현/꺼낸폴더.txt'), 'node_modules/pkg\n'); // 원본으로 이어진 꾸러미 안쪽을 적어 놓아도
    짓기(자리, {
      'app/price.cjs': '// 검수자가 제품을 고쳐 놓아도 판정에는 남지 않는다\nexports.total=(n,p)=>n*p;exports.half=(x)=>x/2;',
      '재현/01-합계.test.cjs': `${머리}test('t',()=>assert.equal(m.total(3,24000),72000));`,
      '재현/02-헛것.test.cjs': `${머리}test('t',()=>assert.equal(m.half(4),2));`,
      '재현/03-새것.test.cjs': `${머리}test('t',()=>assert.equal(m.half(0),1));`,
      '재현/04-세금.test.cjs': `${머리}test('t',()=>assert.equal(require('../tax/세금.cjs').세금(m.total(5,20)),10));`,
      '재현/표본.mjs': "import m from '../app/price.cjs';export default { '3개 24000원': () => m.total(3, 24000), '2개 2원': () => m.total(2, 2) };",
      '재현/결과.json': JSON.stringify({ promise: '합계를 낸다', minor: ['작은 것'], findings: [
        { title: '글과 코드가 어긋난다', often: '가끔', quotes: [{ file: 'app/price.cjs', text: 'exports.total=(n,p)=>n+p;' }, { file: 'app/새 파일.cjs', text: "exports.x=require('./price.cjs').half(4);" }] },
        { title: '지어낸 인용', often: '흔함', quotes: [{ file: 'app/price.cjs', text: '이런 글은 어디에도 없다' }, { file: 'app/새 파일.cjs', text: 'half(4)' }] },
        { title: '합계가 틀린다', where: 'app/price.cjs:1', often: '흔함', repro: '01-합계.test.cjs' },
        { title: '헛지적', often: '흔함', repro: '02-헛것.test.cjs' },
        { title: '드문 새 흠', often: '드묾', repro: '03-새것.test.cjs' },
        { title: '꺼내지 않은 문서와 어긋난다', often: '드묾', quotes: [{ file: 'app/price.cjs', text: 'exports.total=(n,p)=>n+p;' }, { file: 'docs/긴 문서.md', text: '합계는 수량과 값을 곱한다' }] },
        ...['docs/긴 문서.md:1', './docs/긴 문서.md', 'docs\\긴 문서.md', 'docs/긴 문서.md (1줄)', 'docs/긴 문서.md:L1', 'b/docs/긴 문서.md#L1', 'HEAD:docs/긴 문서.md', `${자리}\\docs\\긴 문서.md:1`].map((file) => ({ title: '파일을 적는 꼴', often: '드묾', quotes: [{ file, text: '합계는 수량과 값을 곱한다' }, { file, text: '합계는 수량과 값을 곱한다' }] })),
        { title: '세금도 틀린다', often: '드묾', repro: '04-세금.test.cjs' }] }),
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
  assert.deepEqual([fs.readdirSync(path.join(저장소, 'node_modules')), fs.existsSync(path.join(집, '사본/one-1/node_modules/.cache')), fs.existsSync(path.join(집, '사본/one-1/app/out'))], [['pkg'], false, false], '검수자의 캐시가 원본 꾸러미에 닿거나 다음 판정에 섞이지 않는다');
  assert.equal(new Set(읽기('one').지적.map((f) => f.번호)).size, 16, '지적 번호는 겹치지 않는다');
  assert.deepEqual(읽기('one').지적.map((f) => f.판정), ['이번에깨짐', '읽어서찾음', '확인안됨', '이번에깨짐', '헛지적', '새기능의흠', ...Array(9).fill('읽어서찾음'), '이번에깨짐'], '막힌 눈이 써 둔 시험도 버리지 않고, 꺼내지 않은 폴더의 글과 코드도 견준다');
  assert.match(말.join('\n'), /답이 달라진 입력 1개[\s\S]*3개 24000원[\s\S]*전 72000[\s\S]*뒤 24003/, '앞 판과 답이 달라진 입력을 보여 준다');
  assert.equal(g(작업, 'status', '--porcelain'), 전상태, '작업본의 파일은 그대로다');
  assert.equal(g(작업, 'ls-files', '-s'), 전색인, '작업본의 색인도 그대로다');

  말.length = 0;
  const 막힘 = () => { throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); }, 원복사 = fs.cpSync;
  t.mock.method(fs, 'cpSync', (p, ...a) => (String(p).startsWith(path.join(집, '기록')) ? 막힘() : 원복사(p, ...a)));
  await assert.rejects(() => 치기('깨보기', 'one'), /EBUSY/, '쌓인 시험을 다 옮기지 못했으면 돌리지 않는다. 빠진 채로 돌리면 고친 것으로 닫힌다');
  t.mock.restoreAll();
  assert.equal(await 치기('깨보기', 'one'), 1, '고치지 않으면 그대로 남는다');
  assert.equal(부른것.length, 2, '고친 뒤 확인에는 모델을 부르지 않는다');
  assert.equal(await 치기('확인', 'one'), 2);
  assert.equal(await 치기('확인', 'app/price.cjs'), 2, '경로로도 찾는다');
  assert.equal(await 치기('확인', 'tools'), 0, '깨 본 적 없는 변경은 막지 않는다');

  짓기(작업, { 'app/price.cjs': 'exports.total=(n,p)=>n*p;\nexports.half=(x)=>x/2;\n' });
  짓기(집, { '기록/문제집.json': '[{"이름":"앞선"}]' });
  assert.equal(await 치기('깨보기', 'one'), 0);
  assert.equal(부른것.length, 2);
  assert.match(말.join('\n'), /닫힘: one/);
  assert.deepEqual([fs.readdirSync(path.join(집, '사본')), ['index.js', 'node_modules/dep/index.js'].map((p) => fs.existsSync(path.join(저장소, 'node_modules/pkg', p)))], [[], [true, true]], '닫히면 사본을 치우고, 이어 쓰던 원본 꾸러미는 그 안쪽까지 그대로 둔다');
  assert.equal(await 치기('확인', 'one'), 0);
  const 문제 = (await 불러오기('lib/검수채점.mjs')).문제들(path.join(집, '기록')).sort((a, b) => a.이름.localeCompare(b.이름, 'en'));
  assert.deepEqual([문제.map((x) => x.이름), 문제[0].정답.length > 0, g(작업, 'rev-parse', 'refs/synk/problem/one/b').trim() === 문제[0].흠판], [['one', '앞선'], true, true], '닫힌 검수는 문제집에 제 파일로 남는다');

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

test('사본에 없는 폴더를 부르다 깨진 시험만, 어떤 꼴로 적었든 그 폴더를 꺼내 다시 돌린다', async (t) => {
  const { 저장소, g } = 무대(t), { 사본맞추기, 사본열기, 우리사본인가 } = await 불러오기('lib/검수사본.mjs');
  const 표 = [ // [시험이 하는 일, 닿는 파일들, 상태, 돈 번]
    ["t('불러온 모듈이 또 다른 폴더를 부른다',()=>같다(createRequire(import.meta.url)(path.join('..','가','a'))));", { '가/a.js': "module.exports=require('../나/b');", '나/b.json': '5' }, '초록', 3],
    ["t('있나 보는 것이 먼저 깨진다',()=>assert.ok(fs.existsSync(\"다/one's.txt\")));t('읽는다',()=>같다(읽기(\"다/one's.txt\")));", { "다/one's.txt": '5' }, '초록', 2],
    ["t('문서 한 장',()=>같다(읽기('docs/표.html')));", { 'docs/표.html': '5', 'docs/마케팅/영상.mp4': '' }, '초록', 2],
    ["t('앱들 사이에 놓인 파일',()=>같다(읽기('experiences/값.json')));", { 'experiences/값.json': '5', 'experiences/딴앱/큰것.bin': '' }, '초록', 2],
    ["t('자리만 적고 깨진다',()=>assert.ok(fs.existsSync('라/표.json'),'라/표.json이 비었다'));", { '라/표.json': '5' }, '초록', 2],
    ["t('폴더만 적고 깨진다',()=>assert.ok(fs.existsSync('바/_원고'),'원고방(바/_원고)에 원고가 0벌이다'));", { '바/_원고/하나.md': '' }, '초록', 2],
    ["t('따옴표 없이 적은 빈칸 든 이름',()=>assert.ok(fs.existsSync('사/두 낱말, (새).txt'),'없는 파일: 사/두 낱말, (새).txt을 찾는다'));", { '사/두 낱말, (새).txt': '' }, '초록', 2],
    ["t('뿌리 바로 아래 폴더',()=>assert.deepEqual(fs.readdirSync(path.resolve('아')),['표.json']));", { '아/표.json': '5' }, '초록', 2],
    ["t('안쪽 폴더만 든 문서 폴더',()=>assert.deepEqual(fs.readdirSync('docs/편들'),['이번']));", { 'docs/편들/이번/글.md': '' }, '초록', 2],
    ["t('집은 저장소 밖이고, 크롬이 찾는 폴더가 있다',()=>{assert.ok(path.relative(process.cwd(),os.tmpdir()).startsWith('..'));assert.ok(fs.existsSync(path.join(os.homedir(),'AppData','Local')));});", {}, '초록', 1],
    ["t('제품이 지운 파일',()=>{fs.rmSync('마/표.json',{force:true});assert.ok(fs.existsSync('마/표.json'),'마/표.json을 지웠다');});", { '마/표.json': '5' }, '어긋남', 2],
    ["t('그 판에도 없는 파일',()=>읽기('산출물/a.json'));", {}, '못부름', 1],
    ["t('사본과 상관없이 깨진다',()=>같다(4));", {}, '어긋남', 1],
  ];
  const 머리 = "import t from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';\nconst 읽기=(p)=>Number(fs.readFileSync(path.join(import.meta.dirname,'..',p),'utf8')),같다=(x)=>assert.equal(x,5);fs.appendFileSync(import.meta.filename+'.돈번','1');\n";
  const 시험파일들 = 표.map((_, i) => `tests/${i}.test.mjs`);
  표.forEach(([할일, 파일들], i) => 짓기(저장소, { [시험파일들[i]]: 머리 + 할일, ...파일들 }));
  g(저장소, 'add', '-A'); g(저장소, 'commit', '-qm', '처음');
  const 커밋 = () => g(저장소, 'rev-parse', 'HEAD').trim(), 자리 = 사본열기({ 뿌리: 저장소, 이름: 'need-1', 커밋: 커밋(), 파일들: 시험파일들 }), 있나 = (p) => fs.existsSync(path.join(자리, p));
  const 나온 = await 시험들(자리, 시험파일들);
  assert.deepEqual(시험파일들.map((p) => [나온.get(p).상태, fs.statSync(path.join(자리, `${p}.돈번`)).size]), 표.map(([, , 상태, 번]) => [상태, 번]));
  assert.deepEqual(['docs/마케팅', 'experiences/딴앱', 'docs/편들/이번/글.md'].map(있나), [false, false, false], '파일 하나를 부른다고 큰 갈래를 통째로 펴지 않는다');
  assert.deepEqual(fs.readdirSync(path.dirname(자리)), ['need-1'], '쓰고 버린 집은 남지 않는다');
  const 짓기원래 = fs.mkdtempSync, 집시험 = 시험파일들[표.findIndex(([할일]) => 할일.includes('집은 저장소 밖'))];
  t.mock.method(fs, 'mkdtempSync', (p) => { if (path.dirname(p) === path.dirname(자리)) throw new Error('EPERM'); return 짓기원래(p); });
  assert.equal((await 시험들(자리, [집시험])).get(집시험).상태, '어긋남', '사본 밖에 못 쓰는 울타리에서는 사본 안의 집에서 돈다');
  t.mock.restoreAll();
  짓기(저장소, { '나/b.json': '6' }); fs.rmSync(path.join(저장소, '라'), { recursive: true }); g(저장소, 'commit', '-qam', '값이 바뀌고 표가 없어진 판');
  사본맞추기(자리, 커밋());
  짓기(path.dirname(자리), { '집-백업/메모.txt': '', '집-Ab3xYz/AppData/Local/x': '' });
  assert.deepEqual(['집-백업', '집-Ab3xYz'].map((d) => 우리사본인가(path.join(path.dirname(자리), d))), [false, true], '치우는 것은 시험이 끊겨 남은 집뿐이다');
  assert.deepEqual([...(await 시험들(자리, [0, 4].map((i) => 시험파일들[i]))).values()].map((r) => r.상태), ['어긋남', '어긋남'], '앞 판에서 꺼낸 것이 다음 판에 남지 않는다');
  fs.rmSync(path.join(저장소, '가'), { recursive: true });
  assert.equal((await 시험들(저장소, 시험파일들.slice(0, 1))).get(시험파일들[0]).상태, '못부름');
  assert.match(spawnSync(process.execPath, [path.join(뿌리, 'tools/lib/검수돌리기.mjs'), '--꺼내기', '가'], { cwd: 저장소, encoding: 'utf8', windowsHide: true }).stdout, /사본이 아닌 곳/);
  assert.ok(!fs.existsSync(path.join(저장소, '가')), '사본이 아닌 곳에는 아무것도 꺼내지 않는다');
});

test('작은 고침은 함께 낸 시험이 앞 판에서 깨지고 지금 통과할 때만 검수자 없이 닫고, 못 닫으면 까닭을 말한다', async (t) => {
  const { 저장소, 작업, g, 말, 기록 } = 무대(t);
  const 제품 = (철, 곱) => `import {readFileSync} from 'node:fs';import path from 'node:path';\nexport const 값=()=>Number(readFileSync(path.join(import.meta.dirname,'../${철}/값.json'),'utf8'))*${곱};\n`;
  짓기(저장소, { 'app/a.mjs': 제품('가을', 1), 'app/package.json': '{}', '가을/값.json': '5', '겨울/값.json': '5' });
  g(저장소, 'add', '-A'); g(저장소, 'commit', '-qm', '처음'); g(저장소, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
  g(저장소, 'worktree', 'add', '-q', '-b', 'fix', 작업);
  const { 실행 } = await 불러오기('검수.mjs'), 시험 = (바람) => `import t from 'node:test';import assert from 'node:assert/strict';import {값} from '${바람 === 5 ? '../app' : '.'}/a.mjs';\nt('값',()=>assert.equal(값(),${바람}));\n`;
  const 부른것 = [];
  const 치기 = (이름, 철, 곱, 바람) => {
    짓기(작업, { 'app/a.mjs': 제품(철, 곱), 'app/a.test.mjs': 시험(바람).replace('../app', '.') }); 말.length = 0;
    return 실행(['깨보기', 이름, '--배경', '값을 바꾼다'], { 띄우기: async (누가, { 자리 }) => { 부른것.push(이름); 짓기(자리, { '재현/01.test.mjs': 시험(5), '재현/결과.json': JSON.stringify({ promise: '값', findings: [{ title: '값이 달라졌다', often: '가끔', repro: '01.test.mjs' }] }) }); return { 됨: true, 까닭: '', 분: 1 }; } });
  };
  console.log = (x) => 말.push(String(x));
  process.chdir(작업);
  assert.deepEqual([await 치기('small', '겨울', 2, 10), 부른것], [0, []], 말.join('\n'));
  assert.match(말.join('\n'), /앞 판에서는 깨지고 지금은 통과한다: app\/a\.test\.mjs/);
  await 치기('same', '겨울', 1, 5);
  assert.match(말.join('\n'), /앞 판에서 깨지지 않아 .*app\/a\.test\.mjs 초록/, '앞 판이 읽는 폴더가 사본에 없어 깨진 것을 고친 것으로 세지 않는다');
  await 치기('bad', '겨울', 3, 10);
  assert.match(말.join('\n'), /통과하지 못해 검수자를 부른다: app\/a\.test\.mjs 어긋남\(/);
  assert.deepEqual([부른것, 기록('bad').지적.map((f) => f.판정)], [['same', 'bad'], ['이번에깨짐']], '앞 판에서 되던 일은 앞 판이 다른 폴더를 읽어도 이번에 깨뜨린 것이다');
});

test('얼마나 겪을지는 다른 눈이 한 번 더 매기고, 드물다고 하면 닫는 데 걸리지 않는다', async (t) => {
  const { 집, 저장소, 작업, g, 말, 기록 } = 무대(t);
  짓기(저장소, { 'app/a.cjs': 'exports.a=()=>1;\n', 'app/package.json': '{}' });
  g(저장소, 'add', '-A'); g(저장소, 'commit', '-qm', '처음'); g(저장소, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
  g(저장소, 'worktree', 'add', '-q', '-b', 'fix', 작업);
  짓기(작업, { 'app/a.cjs': 'exports.a=()=>2;\nexports.b=()=>0;\n' });
  const { 실행 } = await 불러오기('검수.mjs'), 물은것 = [];
  const 시험 = (글) => `const test=require('node:test');const assert=require('node:assert/strict');const m=require('../app/a.cjs');test('t',()=>assert.equal(${글}));`;
  const 띄우기 = async (누가, { 자리 }) => {
    const 것 = [['02-우연', 'm.b(),1', { title: '우연이 겹침', often: '가끔', scene: '전화가 오고 끊긴다' }]];
    if (!자리.includes('only')) 것.push(['01-깨짐', 'm.a(),1', { title: '되던 일이 깨짐', often: '가끔' }], ['03-돈', 'm.b(),2', { title: '돈이 틀림', often: '가끔', irreversible: true }]);
    짓기(자리, { ...Object.fromEntries(것.map(([이름, 글]) => [`재현/${이름}.test.cjs`, 시험(글)])), '재현/결과.json': JSON.stringify({ findings: 것.map(([repro, , f]) => ({ ...f, repro })) }) });
    return { 됨: true, 까닭: '', 분: 1 };
  };
  const 치기 = (매기기, ...a) => 실행(['깨보기', ...a, '--배경', '값을 바꾼다'], { 띄우기, 매기기 });
  console.log = (x) => 말.push(String(x));
  process.chdir(작업);
  assert.equal(await 치기(async (지적들) => { 물은것.push(...지적들.map((f) => f.제목)); return 지적들.map(() => '드묾'); }, 'rare'), 1);
  assert.deepEqual(물은것, ['우연이 겹침'], '되던 일이 깨진 것과 되돌릴 수 없는 것은 묻지 않고 막는다');
  assert.deepEqual([기록('rare').지적.map((f) => f.얼마나), 기록('rare').회차[0].막음], [['드묾', '가끔', '가끔'], 2]);
  assert.match(말.join('\n'), /고치면 좋은 것 1개[\s\S]*우연이 겹침 {2}\[새 기능의 흠, 드묾\(찾은 눈은 가끔\)\]/);
  assert.equal(await 치기(async () => [], 'silent'), 1);
  assert.equal(기록('silent').회차[0].막음, 3, '답이 없으면 찾은 눈이 적은 대로 둔다');
  말.length = 0;
  assert.equal(await 치기(async () => ['드묾'], 'only'), 0, '모두 드물면 그 자리에서 닫는다');
  assert.equal(await 실행(['확인', 'only']), 0);
  assert.match(말.at(-1), /only: 닫혔다\. 드물어서 적어만 둔 흠 1개는 그대로 있다/, '깨지는 시험이 남았는데 모두 초록이라고 하지 않는다');

  const 흠 = [{ 제목: '첫째', 장면: '비가 온다' }, { 제목: '둘째', 장면: '' }];
  const 묻기 = async (md) => { const 글 = fs.readFileSync(md, 'utf8'); assert.match(글, /값을 바꾼다[\s\S]*1\. 첫째\n {3}장면: 비가 온다\n\n2\. 둘째\n/); return '```json\n{"often":{"2":"드묾","1":"흔함"},"endMarker":"끝"}\n```'; };
  assert.deepEqual(await 얼마나겪나(흠, { 폴더: path.join(집, '물음'), 배경: '값을 바꾼다', 묻기 }), ['흔함', '드묾']);
  for (const often of [['흔함', '드묾'], { 0: '드묾', 1: '가끔' }, { 1: '드묾' }, { 1: '드묾', 2: '모름' }, null]) assert.deepEqual(await 얼마나겪나(흠, { 폴더: path.join(집, '물음'), 묻기: async () => `\`\`\`json\n${JSON.stringify({ often })}\n\`\`\`` }), [], '번호가 밀리거나 빠진 답은 쓰지 않는다');
  assert.deepEqual(await 얼마나겪나(흠, { 폴더: path.join(집, '물음'), 묻기: async () => { throw new Error('한도'); } }), []);
  assert.deepEqual(await 얼마나겪나(흠, { 폴더: path.join(집, '물음/얼마나.md'), 묻기 }), [], '물을 글을 쓰지 못해도 검수는 이어진다');
});

test('막힌 눈, 도는 사이의 넘김, 되돌린 변경, 닫힌 이름을 다시 쓰는 일을 잃지 않는다', async (t) => {
  const { 집, 저장소, 작업, g, 말, 기록 } = 무대(t), 바른글 = 'exports.total=(n,p)=>n*p;\n', 틀린글 = 'exports.total=(n,p)=>n+p;\n';
  짓기(저장소, { 'app/price.cjs': 바른글, 'app/package.json': '{}', 'web/title.cjs': '', 'web/package.json': '{}', 'tools/a.js': '' });
  g(저장소, 'add', '-A'); g(저장소, 'commit', '-qm', '처음'); g(저장소, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
  g(저장소, 'worktree', 'add', '-q', '-b', 'fix', 작업);
  짓기(작업, { 'app/price.cjs': 틀린글 });
  짓기(집, { '사본/남의것/중요.txt': '지우지 않는다' });
  const { 실행 } = await 불러오기('검수.mjs');
  let 막힘 = true, 부름 = 0;
  const 띄우기 = async (누가, { 자리 }) => {
    부름++;
    if (막힘) return { 됨: false, 까닭: '한도', 분: 0 };
    짓기(자리, { '재현/01.test.cjs': "const test=require('node:test');const assert=require('node:assert/strict');test('합계',()=>assert.equal(require('../app/price.cjs').total(3,4),12));",
      '재현/결과.json': JSON.stringify({ findings: [{ title: '합계가 틀린다', where: 'price.cjs:1', often: '흔함', repro: '01.test.cjs' }] }) });
    return { 됨: true, 까닭: '', 분: 1 };
  };
  const 치기 = (...a) => 실행(a, { 띄우기 });
  console.log = (x) => 말.push(String(x));
  process.chdir(저장소);
  await assert.rejects(() => 치기('깨보기', 'app/price.cjs', '--배경', '합계'), /검수 이름을 먼저 적는다/, '함께 쓰는 가지의 이름으로는 부르지 않는다');
  process.chdir(작업);
  await assert.rejects(() => 치기('깨보기', 'one', '--배경', '합계를 낸다'), (e) => e.종료 === 3 && /모두 막혔다/.test(e.message));
  assert.deepEqual([부름, 기록('one').회차, 기록('one').도는중], [3, [], undefined], '아무도 못 본 것은 회차로 세지 않는다');
  막힘 = false;
  assert.equal(await 치기('깨보기', 'one'), 1);
  assert.deepEqual([부름, 기록('one').회차.length], [4, 1]);
  process.chdir(저장소);
  await assert.rejects(() => 치기('깨보기', 'one', 'app', '--배경', '합계'), /다른 작업 사본에서 보고 있다/);
  process.chdir(작업);

  const 도는것 = 치기('깨보기', 'one'); // 시험을 다시 돌리는 사이 다른 세션이 넘긴다
  await assert.rejects(() => 치기('깨보기', 'one'), /이미 돌고 있다/);
  assert.equal(await 치기('넘김', 'one', 'G-1', '--까닭', '이번 판에서는 부르지 않는 함수다'), 0);
  assert.equal(await 도는것, 0);
  assert.deepEqual([기록('one').지적[0].상태, Boolean(기록('one').닫음), 부름], ['넘김', true, 4]);

  assert.equal(await 치기('깨보기', 'two', '--배경', '합계를 낸다'), 1);
  assert.equal(부름, 5);
  짓기(작업, { 'app/price.cjs': 바른글 });
  assert.equal(await 치기('깨보기', 'two'), 0, '바꾼 것을 모두 되돌리면 쌓인 시험으로 확인하고 닫는다');
  assert.match(말.join('\n'), /닫힘: two \(바꾼 것을 모두 되돌렸다\)/);
  assert.equal(await 치기('깨보기', 'two'), 0);
  assert.match(말.at(-1), /닫은 뒤로 바뀐 것이 없다/);
  짓기(작업, { 'app/price.cjs': 틀린글 });
  assert.equal(await 치기('깨보기', 'two'), 1, '고친 흠이 돌아오면 모델을 부르지 않고 알아챈다');
  assert.deepEqual([기록('two--2').이어온.map((f) => `${f.번호} ${f.상태}`), 부름, await 치기('확인', 'two')], [['앞-G-1 열림'], 5, 2]);
  짓기(작업, { 'app/price.cjs': 바른글 });
  assert.equal(await 치기('깨보기', 'two'), 0);
  assert.ok(기록('two--2').닫음);
  assert.equal(await 치기('치우기', 'two'), 0);
  assert.deepEqual([fs.readdirSync(path.join(집, '기록')).filter((x) => x.startsWith('two')), fs.readdirSync(path.join(집, '사본'))], [[], ['남의것']], '이어진 기록을 함께 치우고, 이 도구가 만들지 않은 폴더는 건드리지 않는다');

  막힘 = true;
  짓기(작업, { 'app/price.cjs': 틀린글 });
  await assert.rejects(() => 치기('깨보기', 'up', '--배경', '합계를 낸다'), /모두 막혔다/);
  짓기(작업, { 'app/price.cjs': 바른글 });
  await assert.rejects(() => 치기('깨보기', 'up'), /아직 아무도 보지 않았다/, '본 적 없는 검수를 닫힌 것으로 남기지 않는다');
  짓기(작업, { 'app/price.cjs': 틀린글 });
  막힘 = false;
  g(작업, 'commit', '-qam', '합계'); g(저장소, 'update-ref', 'refs/remotes/origin/master', g(작업, 'rev-parse', 'HEAD').trim());
  assert.equal(await 치기('깨보기', 'up'), 1, '아무도 못 본 채 본판에 올린 변경을 되돌린 것으로 여겨 닫지 않는다');
  짓기(작업, { 'app/price.cjs': 바른글 });
  assert.equal(await 치기('깨보기', 'up'), 0);
  짓기(작업, { 'web/title.cjs': 'exports.title=1;\n' });
  assert.equal(await 치기('깨보기', 'up', '--배경', '제목을 더한다'), 0);
  assert.deepEqual(기록('up--2').이어온.map((f) => `${f.상태} ${f.지금}`), ['고침 초록'], '이어 온 시험이 부르는 폴더는 이번에 바꾸지 않았어도 꺼낸다');
});

test('두 눈 가운데 하나가 막히면 그 관점을 채운 뒤에야 닫는다', async (t) => {
  const { 저장소, 작업, g, 말, 기록 } = 무대(t);
  짓기(저장소, { 'app/price.cjs': 'exports.total=(n,p)=>n*p;\n', 'app/package.json': '{}', 'tools/a.js': '' });
  g(저장소, 'add', '-A'); g(저장소, 'commit', '-qm', '처음'); g(저장소, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
  g(저장소, 'worktree', 'add', '-q', '-b', 'fix', 작업);
  짓기(작업, { 'app/price.cjs': 'exports.total=(n,p)=>p*n;\n' });
  const { 실행 } = await 불러오기('검수.mjs'), 본글 = [];
  let 막힌자리 = /-1$/, 멈춤 = true; // 두 눈은 사본 1과 2에서 본다. 1이 「하루」다
  const 원오류 = console.error; t.after(() => { console.error = 원오류; }); console.error = () => {};
  const 치기 = (...a) => 실행(a, { 띄우기: async (누가, { 자리, 지시문파일 }) => {
    if (막힌자리.test(자리) && 멈춤) { 멈춤 = false; throw new Error('EIO, Access is denied'); }
    if (막힌자리.test(자리)) return { 됨: false, 까닭: '다른 회차가 계정을 빌려 쓰는 중', 분: 0 };
    본글.push(fs.readFileSync(지시문파일, 'utf8'));
    짓기(자리, { '재현/결과.json': JSON.stringify({ promise: '합계', findings: [] }) });
    return { 됨: true, 까닭: '', 분: 1 };
  } });
  console.log = (x) => 말.push(String(x));
  process.chdir(작업);
  assert.equal(await 치기('깨보기', 'half', '--둘', '--배경', '합계를 낸다'), 1, '흠이 없어도 한 관점이 비었으면 닫지 않는다');
  assert.match(말.join('\n'), /「하루」 관점은 맡은 눈이 막혀 아직 아무도 보지 못했다\. 그래서 닫지 않았다/);
  assert.deepEqual([기록('half').회차.length, 기록('half').닫음], [1, undefined]);
  assert.match(기록('half').회차[0].눈들[0].막힘, /검수 도구가 멈췄다\. EIO/, '한 눈의 도구가 멈춰도 다른 눈이 본 것은 남는다');
  await 치기('보기');
  assert.match(말.at(-1), /half, 「하루」 관점을 볼 차례/);
  await assert.rejects(() => 치기('깨보기', 'half'), /모두 막혔다/, '또 막히면 빈 채로 두고 대신 볼 길을 알려 준다');
  막힌자리 = /없음/;
  assert.equal(await 치기('깨보기', 'half'), 0);
  assert.deepEqual([기록('half').회차.map((x) => x.눈들.map((y) => `${y.관점} ${y.누가 ? '봄' : '막힘'}`).join()), Boolean(기록('half').닫음)], [['하루 막힘,상태표 봄', '하루 봄'], true]);
  assert.match(본글.at(-1), /아직 아무도 보지 못했다\. 고친 곳에 머물지 말고 변경 전체를 본다/);
  assert.doesNotMatch(본글[0], /아직 아무도 보지 못했다/);
});

test('검수자의 계정만 열 수 있는 폴더가 끼어도 찾은 것을 잃지 않고 같은 사본을 다시 쓴다', async (t) => {
  const { 집, 저장소, g, 말 } = 무대(t), 윈도 = process.platform === 'win32', 사본들 = path.join(집, '사본'), 원로그 = console.log;
  const { 눈하나 } = await 불러오기('검수.mjs'), { 사본닫기, 사본맞추기, 사본열기 } = await 불러오기('lib/검수사본.mjs');
  const icacls = (...a) => spawnSync('icacls', a, { windowsHide: true });
  const 잠그기 = (곳) => { // 샌드박스 계정으로 돈 파이썬의 임시 폴더나, 제품이 저만 열게 잠근 폴더처럼 만든다
    짓기(곳, { '안.txt': '1' });
    if (윈도) icacls(곳, '/inheritance:r', '/grant:r', '*S-1-5-18:(F)'); else fs.chmodSync(곳, 0);
    try { fs.readdirSync(곳); return false; } catch { return true; }
  };
  const 풀기 = () => (윈도 ? icacls(집, '/reset', '/T', '/C', '/Q') : spawnSync('chmod', ['-R', 'u+rwX', 집]));
  if (!잠그기(path.join(집, '잠김'))) { 풀기(); return t.skip('잠근 폴더도 열리는 관리자 계정이다'); }
  풀기();
  짓기(저장소, { 'app/price.cjs': 'exports.total=(n,p)=>n*p;\n', 'app/package.json': '{}', 'tools/a.js': '' });
  g(저장소, 'add', '-A'); g(저장소, 'commit', '-qm', '처음'); const 바탕 = g(저장소, 'rev-parse', 'HEAD').trim();
  짓기(저장소, { 'app/price.cjs': 'exports.total=(n,p)=>n+p;\n' });
  g(저장소, 'commit', '-qam', '흠'); const 끝 = g(저장소, 'rev-parse', 'HEAD').trim();
  const 자리 = 사본열기({ 뿌리: 저장소, 이름: 'lock-1', 커밋: 끝, 파일들: ['app/price.cjs'] });
  const 보기 = (번) => 눈하나({ 뿌리: 저장소, 자리, 누가: 'gpt', 관점: '하루', 배경: '합계를 낸다', 변경: { 바탕, 끝, 파일들: [{ 경로: 'app/price.cjs', 더함: 1, 뺌: 1 }] }, 기록: path.join(집, `기록/lock/${번}`), 띄우기: async () => {
    assert.deepEqual(fs.readdirSync(path.join(자리, '재현')), [], `${번}: 앞에서 쓴 것이 남아 있지 않다`);
    for (const x of ['재현/tmp잠김', '검수자료/집/저만여는곳', `app/tmp${번}`]) 잠그기(path.join(자리, x));
    짓기(자리, { '재현/01-합계.test.cjs': "require('node:test')('t',()=>require('node:assert/strict').equal(require('../app/price.cjs').total(3,4),12));", '재현/하위/도움.cjs': '1',
      '재현/결과.json': JSON.stringify({ promise: '합계', findings: [{ title: '합계가 틀린다', often: '흔함', repro: '01-합계.test.cjs' }] }) });
    return { 됨: true, 까닭: '', 분: 1 };
  } });
  console.log = (x) => 말.push(String(x));
  try {
    for (const 번 of ['1-1G', '2-1G']) {
      assert.deepEqual((await 보기(번)).지적.map((f) => f.판정), ['이번에깨짐'], 번);
      assert.deepEqual(fs.readdirSync(path.join(집, `기록/lock/${번}/재현`)).sort(), ['01-합계.test.cjs', '결과.json', '하위'].sort());
      assert.match(말.pop(), /기록에 옮기지 못한 것 1개: 재현.tmp잠김$/);
      let 기다림 = 0; t.mock.method(Atomics, 'wait', () => { 기다림 += 1; return 'timed-out'; });
      사본맞추기(자리, 끝); t.mock.restoreAll();
      assert.equal(기다림, 0, '제품 폴더에 남은 못 지우는 폴더 때문에 사본을 맞출 때마다 다시 기다리지 않는다');
    }
    사본닫기(자리);
    const 남은것 = fs.readdirSync(사본들);
    assert.ok(남은것.length && 남은것.every((x) => /\.버림-\d+-\d+$/.test(x)), `치워 둔 것만 남는다: ${남은것}`);
    const 파일들 = (p) => { try { return fs.readdirSync(p, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? 파일들(path.join(p, x.name)) : [x.name])); } catch { return []; } };
    assert.deepEqual(파일들(사본들), [], '못 여는 폴더 말고는 모두 지운다');
  } finally { console.log = 원로그; 풀기(); }
});

test('가리다가 멈춰도 찾은 것은 남고, 다시 치면 눈을 부르지 않고 이어서 가린다', async (t) => {
  const { 저장소, 작업, g, 기록 } = 무대(t), 막힘 = () => { throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); };
  짓기(저장소, { 'app/a.cjs': 'exports.a=1;\n', 'app/package.json': '{}', 'tools/a.js': '' });
  g(저장소, 'add', '-A'); g(저장소, 'commit', '-qm', '처음'); g(저장소, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
  g(저장소, 'worktree', 'add', '-q', '-b', 'fix', 작업);
  짓기(작업, { 'app/a.cjs': 'exports.a=2;\n' });
  const { 실행 } = await 불러오기('검수.mjs'), 원지우기 = fs.rmSync, 원읽기 = fs.readFileSync, 원오류 = console.error;
  let 부름 = 0, 못읽음 = 1;
  const 치기 = () => 실행(['깨보기', 'stop', '--배경', '값은 1이다'], { 띄우기: async (누가, { 자리 }) => {
    부름 += 1;
    짓기(자리, { '재현/01.test.cjs': "require('node:test')('값',()=>require('node:assert/strict').equal(require('../app/a.cjs').a,1));", '재현/02.test.cjs': "require('node:test')('없음',()=>require('../app/없는것.cjs'));",
      '재현/결과.json': JSON.stringify({ findings: [{ title: '값이 바뀜', often: '흔함', repro: '01.test.cjs' }, { title: '부를 수 없는 시험', often: '흔함', repro: '02.test.cjs' }] }) });
    t.mock.method(fs, 'readFileSync', (p, ...a) => (path.basename(String(p)) === '결과.json' && (못읽음 -= 1) >= 0 ? 막힘() : 원읽기(p, ...a)));
    t.mock.method(fs, 'rmSync', (p, ...a) => (String(p).endsWith('index.lock') ? 막힘() : 원지우기(p, ...a))); // 검수자가 띄워 둔 프로그램이 사본을 쥐고 있다
    return { 됨: true, 까닭: '', 분: 1 };
  } });
  process.chdir(작업); console.error = () => {};
  try { assert.equal(await 치기(), 1); } finally { t.mock.restoreAll(); console.error = 원오류; }
  assert.deepEqual(기록('stop').지적.map((f) => `${f.제목} ${f.판정} ${f.상태}`), ['값이 바뀜 약속못지킴 열림', '부를 수 없는 시험 약속못지킴 열림'], '결과를 한 번 못 읽어도 다시 읽고, 가리지 못한 것은 고칠 것으로 둔다');
  assert.equal(await 치기(), 1);
  assert.deepEqual([기록('stop').지적.map((f) => `${f.판정} ${f.지금}`), 부름], [['새기능의흠 어긋남', '확인안됨 못부름'], 1]);
});

test('사본의 앱이 옆 사본으로 이어져 있으면 그 꾸러미는 치우지 않는다', async (t) => {
  const { 저장소, g } = 무대(t), { 더꺼내기, 사본열기 } = await 불러오기('lib/검수사본.mjs');
  짓기(저장소, { 'packages/ui/package.json': '{}', 'packages/ui/node_modules/pkg/index.js': '1', '.gitignore': 'node_modules\n' });
  g(저장소, 'add', '-A'); g(저장소, 'commit', '-qm', '처음'); const 커밋 = g(저장소, 'rev-parse', 'HEAD').trim();
  const [내것, 옆것] = ['side-1', 'side-2'].map((이름) => path.join(사본열기({ 뿌리: 저장소, 이름, 커밋, 파일들: ['packages/ui/package.json'] }), 'packages/ui'));
  짓기(옆것, { 'node_modules/.cache/쓰는 것': '1' });
  fs.rmSync(내것, { recursive: true }); fs.symlinkSync(옆것, 내것, 'junction');
  더꺼내기(path.join(내것, '../..'), []);
  assert.ok(fs.existsSync(path.join(옆것, 'node_modules/.cache/쓰는 것')));
});

test('계정이 하나도 없는 눈은 반 시간 동안 다시 부르지 않고 다음 눈이 바로 보되, 계정이 답을 늦게 한 것뿐이면 다음 검수가 다시 부른다', async (t) => {
  const { 저장소, 작업, g, 기록 } = 무대(t);
  const 이름들 = ['a', 'b', 'c', 'd'], 제품 = (값) => Object.fromEntries(이름들.map((x) => [`app/${x}.cjs`, `exports.${x}=${값};\n`]));
  짓기(저장소, { ...제품(1), 'app/package.json': '{}' });
  g(저장소, 'add', '-A'); g(저장소, 'commit', '-qm', '처음'); g(저장소, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
  g(저장소, 'worktree', 'add', '-q', '-b', 'fix', 작업);
  짓기(작업, 제품(2));
  const { 실행 } = await 불러오기('검수.mjs'), { 못고른까닭 } = await 불러오기('lib/검수눈.mjs'), 부른눈 = [];
  const 치기 = (...a) => 실행(a, { 띄우기: async (누가, { 자리 }) => {
    부른눈.push(누가);
    if (누가 === 'gpt') return { 됨: false, 까닭: 못고른까닭([{ 이름: 'bake1', 까닭: '한도 도달·조회 실패', 주간사용: 100 }, 부른눈.length > 1 ? { 이름: 'bake2', 까닭: '로그인 필요(장부 표시)' } : { 이름: 'bake2', 까닭: '제때 답하지 않음' }]), 분: 0 };
    짓기(자리, { '재현/결과.json': JSON.stringify({ promise: '값', findings: [] }) });
    return { 됨: true, 까닭: '', 분: 1 };
  } });
  process.chdir(작업);
  for (const x of 이름들) {
    if (x === 'd') 쉬게하기(작업, 'gpt', '쓸 수 있는 GPT 계정이 없다: bake1 로그인 필요·조회 실패, bake2 로그인 필요·조회 실패'); // 옛 도구를 쓰는 작업본은 하나도 못 읽은 것까지 이렇게 남긴다
    assert.equal(await 치기('깨보기', `skip-${x}`, `app/${x}.cjs`, '--쓴이', 'claude', '--배경', '값을 바꾼다'), 0);
  }
  assert.deepEqual(부른눈, ['gpt', 'opus', 'gpt', 'opus', 'opus', 'gpt', 'opus']);
  assert.match(기록('skip-a').회차[0].눈들[0].막힘, /시간을 넘겼다: bake1 .*100%\), bake2 제때 답하지 않음/);
  assert.match(기록('skip-c').회차[0].눈들[0].막힘, /GPT 계정이 없다/, '왜 다른 눈이 봤는지는 기록에 남는다');
});

test('한꺼번에 도는 수를 묶되, 기다리는 동안 다른 눈을 멈추지 않는다', async (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), '줄-')), 일 = [], 쉬기 = (ms) => new Promise((r) => setTimeout(r, ms));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 하나 = (이름, ms) => 차례로(폴더, 1, async () => { 일.push(`${이름} 시작`); await 쉬기(ms); 일.push(`${이름} 끝`); if (이름 === '가') throw new Error('깨짐'); }, 20);
  let 똑딱 = 0; const 시계 = setInterval(() => { 똑딱 += 1; }, 10);
  const 가 = 하나('가', 300), 나 = 하나('나', 1);
  await assert.rejects(가, /깨짐/); await 나; clearInterval(시계);
  assert.deepEqual(일, ['가 시작', '가 끝', '나 시작', '나 끝'], '앞 일이 던지고 끝나도 자리는 비운다');
  assert.ok(똑딱 > 5, `기다리는 동안 ${똑딱}번 움직였다`);
});

test('다른 구독이 모두 막혀도 이 세션의 하위 에이전트가 같은 관점으로 이어서 본다', async (t) => {
  const 고름 = (갈래) => 눈고르기({ 갈래, 제품줄: 100, 누가: '하위' }).map((x) => `${x.차례.join()} ${x.관점}`);
  assert.deepEqual([고름('쓰는것'), 고름('되돌릴수없음')], [['하위 하루'], ['하위 하루', '하위 상태표']], '되돌릴 수 없는 일은 하위 에이전트도 두 관점으로 나눠 본다');
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), '하위-')), 재현 = path.join(자리, '재현');
  t.after(() => fs.rmSync(자리, { recursive: true, force: true }));
  fs.mkdirSync(재현); fs.writeFileSync(path.join(재현, '결과.json'), '{}');
  let 끝남 = false; const 부름 = 눈띄우기('하위', { 자리, 지시문파일: path.join(자리, '지시문.md') }).then((r) => { 끝남 = true; return r; });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(끝남, false, '결과를 쓰는 중에는 거두지 않고 끝 표식을 기다린다');
  fs.writeFileSync(path.join(재현, '끝'), '');
  assert.equal((await 부름).됨, true);
});

test('검수 도구와 핵심 경로 목록은 워커와 무인 회차가 고칠 수 없고, 고치면 일꾼 시험을 거르지 않는다', async () => {
  const { 금지경로사유 } = 가져오기('../tools/GPT워커.js'), { 일꾼생략대상 } = 가져오기('../tools/lib/git-publish-core.cjs'), { 핵심승격경로인가 } = 가져오기('../tools/lib/핵심경로.cjs');
  const { isSanctuaryPath } = await import(new URL('../packages/origin-kernel/src/board-bridge.mjs', import.meta.url));
  const 부품 = fs.readdirSync(path.join(뿌리, 'tools/lib')).filter((x) => /^검수.*\.mjs$|^핵심경로\.cjs$/.test(x)).map((x) => `tools/lib/${x}`);
  assert.ok(부품.length >= 8, 부품.join(', '));
  for (const p of ['tools/검수.mjs', ...부품]) {
    assert.deepEqual([!!금지경로사유(p), isSanctuaryPath(p), 핵심승격경로인가(p), 일꾼생략대상([p])], [true, true, true, false], p);
  }
});

test('검수 도구는 비밀값이나 바깥 서비스를 스스로 부르지 않는다', () => {
  for (const p of ['검수.mjs', 'lib/검수사본.mjs', 'lib/검수판정.mjs', 'lib/검수돌리기.mjs', 'lib/검수눈.mjs']) {
    const 글 = fs.readFileSync(path.join(뿌리, 'tools', p), 'utf8');
    assert.doesNotMatch(글, /API_KEY|fetch\(|https?:\/\//, p);
  }
  assert.ok(띄울인자('fable', '사본', '글').includes('--구독만'), 'Claude 눈은 구독만 쓴다');
  assert.equal(막힌까닭('준비\n[워커] 주간 한도 100% 소진\n\nNode.js v26.13.0\n'), '[워커] 주간 한도 100% 소진', '막힌 까닭은 사람이 알아볼 줄로 남긴다');
});
