// OpenAI 월 API 크레딧은 받아쓰기 몫이다(유호님 11-03 「여기에만 써」 · 11-05 「그거에 쓰기로하자」, docs/AI_계정과_크레딧.md 「GPT」).
// 실제 주소를 부르는 코드가 새로 생겨도 문을 지나는지, 옛 도구가 키를 읽기 전에 멈추는지 본다. 어느 시험도 실제 API를 부르지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const 저장소 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 문을 지났다는 표: 키 통로를 가져오거나, 그 자리에서 같은 말로 멈춘다.
const 문 = /받아 적기에만 쓴다|lib\/오픈AI키\.mjs|\.\/오픈AI키\.mjs/;
// 키를 환경 변수에서만 받아 스스로 돌지 못하는 길. 늘리려면 까닭을 적는다.
const 문밖 = new Map([
  ['tools/learning-blind/providers.mjs', '사람이 OPENAI_API_KEY를 직접 준 실행만 부른다 — 이 PC에 그 값을 두지 않는다'],
  ['desktop/src/solio-byok-providers.cjs', '솔리오 회원이 직접 입력해 금고에 저장한 본인 OpenAI API 키로만 부른다 — 사내 OpenAI 크레딧이나 환경 키를 읽지 않는다'],
  ['desktop/tests/byok-fallback-providers.test.cjs', '위 솔리오 자기 키 공급자의 단위 시험 — 모의 fetch만 쓰고 실제 OpenAI로 나가지 않는다'],
]);
const 남의코드 = /^\.claude\/skills\/last30days\//; // 내려받은 조사 스킬 — 키를 환경에서만 받는다
// 주소를 부르지 않고 codex 구독 로그인 토큰(JWT)의 클레임 이름으로만 그 글자를 쓰는 파일. 늘리려면 까닭을 적는다.
// 면제가 아니다: 클레임 자리(claims['https://api.openai.com/profile'])를 지운 뒤에도 api.openai.com이 한 글자라도 남으면 다시 걸린다.
const 클레임만 = new Map([
  ['tools/수집서버/설치.mjs', 'PC에서 받은 codex 기기 로그인 id_token의 메일 클레임만 읽고, OPENAI_API_KEY · CODEX_API_KEY는 지우거나 거부한다'],
]);
const 클레임자리 = /\bclaims\[\s*(['"])https:\/\/api\.openai\.com\/profile\1\s*\]/g;

function 클레임만쓴다(파일, 글) {
  if (!클레임만.has(파일)) return false;
  const 남은 = 글.replace(클레임자리, '');
  return 남은 !== 글 && !남은.includes('api.openai.com');
}

// 시험 안에서 문이 빠지면 실제 API로 나가지 않도록, 있지도 않은 키 파일을 물려 키 읽기에서 먼저 넘어지게 한다.
function 막는환경(더 = {}) {
  const env = { ...process.env, OPENAI_KEY_FILE: path.join(os.tmpdir(), '없는-오픈AI-키-파일'), ...더 };
  delete env.SYNK_OPENAI_BASE;
  delete env.SYNK_OPENAI_KEYLIST;
  delete env.SYNK_ALLOW_PAID_API;
  return env;
}

test('실제 OpenAI 주소를 적은 코드는 모두 크레딧 문을 지난다', () => {
  const 나옴 = execFileSync('git', ['-C', 저장소, '-c', 'core.quotepath=false', 'grep', '-l', '-F', 'api.openai.com', '--',
    '*.js', '*.mjs', '*.cjs', '*.ts', '*.py', ':!tests', ':!docs'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  const 파일들 = 나옴.split('\n').filter(Boolean);
  assert.ok(파일들.includes('tools/lib/오픈AI키.mjs'), '문 자체가 목록에 있어야 훑기가 돈 것이다');
  const 샌다 = 파일들.filter((f) => !문밖.has(f) && !남의코드.test(f))
    .filter((f) => {
      const 글 = fs.readFileSync(path.join(저장소, f), 'utf8');
      return !문.test(글) && !클레임만쓴다(f, 글);
    });
  assert.deepEqual(샌다, [], '이 파일들이 크레딧 문 없이 실제 OpenAI를 부른다 — tools/lib/오픈AI키.mjs를 거치거나 받아쓰기 용도인지 먼저 정한다');
});

test('JWT 클레임 이름만 쓰는 파일도 실제 OpenAI 주소가 하나라도 더 붙으면 다시 걸린다', () => {
  const 파일 = 'tools/수집서버/설치.mjs';
  const 글 = fs.readFileSync(path.join(저장소, 파일), 'utf8');
  if (글.includes('api.openai.com')) {
    assert.ok(클레임만쓴다(파일, 글), `${파일}은 지금 클레임 이름 말고는 api.openai.com을 쓰지 않는다`);
  }
  const 견본 = "const mail = claims.email || claims['https://api.openai.com/profile']?.email;\n";
  assert.equal(클레임만쓴다(파일, 견본), true, '클레임 자리만 있는 견본은 통과한다');
  assert.equal(클레임만쓴다(파일, `${견본}await fetch('https://api.openai.com/v1/responses', { method: 'POST' });\n`), false, '다른 경로를 부르면 걸린다');
  assert.equal(클레임만쓴다(파일, `${견본}const base = 'https://api.openai.com/profile';\n`), false, '같은 글자라도 클레임 자리 밖이면 걸린다');
  assert.equal(클레임만쓴다(파일, 견본.replace(클레임자리, "claims['https://api.openai.com/v1']")), false, '클레임 이름이 바뀌어도 걸린다');
  assert.equal(클레임만쓴다('tools/목록에없는.mjs', 견본), false, '목록에 없는 파일은 클레임만으로 지나지 못한다');
  assert.equal(클레임만쓴다(파일, 견본.replace(클레임자리, 'claims.profile')), false, '클레임 자리가 없어지면 이 목록으로 지나지 않는다');
});

for (const [도구, 인자] of [
  ['tools/펠트부품GPT굽기.js', ['--판', 'UI', '--유료-api']],
  ['experiences/entry-check/art-source/bake.mjs', ['--판', '도구', '--유료-api']],
]) {
  test(`${도구}: --유료-api를 줘도 키를 읽기 전에 멈춘다`, () => {
    const r = spawnSync(process.execPath, [path.join(저장소, 도구), ...인자], { env: 막는환경(), encoding: 'utf8', timeout: 60_000 });
    assert.notEqual(r.status, 0);
    assert.match(`${r.stdout}${r.stderr}`, /받아 적기에만/);
    assert.doesNotMatch(`${r.stdout}${r.stderr}`, /열쇠 파일이 없다/);
  });
}

test('듣기 시험 녹음: OpenAI 갈래는 키를 내주지 않고 코드 3으로 멈춘다', () => {
  const 작업 = fs.mkdtempSync(path.join(os.tmpdir(), '크레딧길-'));
  try {
    const 도구 = path.join(저장소, 'experiences/synk-world-app/qa/realtime-roleplay-20261029/듣기시험/녹음.mjs');
    const r = spawnSync(process.execPath, [도구, '학습자'], { env: 막는환경({ SYNK_ROLEPLAY_WORK: 작업 }), encoding: 'utf8', timeout: 60_000 });
    assert.equal(r.status, 3);
    assert.match(`${r.stdout}${r.stderr}`, /받아 적기에만/);
  } finally {
    fs.rmSync(작업, { recursive: true, force: true });
  }
});

// 2026-12-02 용도 「검수」(GPT 구독 몫이 다 찬 날의 GPT 검수)를 더해도 받아쓰기(말하기) · 사진의 키 차례와 OPENAI_KEY_FILE 동작은 그대로다.
// 검수 자체의 허용 목록 · 상한 · 장부는 tests/오픈AI검수몫.test.mjs가 본다.
test('검수 용도가 더해져도 받아쓰기(말하기) 키 차례 · 「안씀」 · 「까지」 · OPENAI_KEY_FILE은 그대로이고, 검수는 키 차례를 따로 내주지 않는다', async (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), '크레딧길-'));
  const 옛 = Object.fromEntries(['SYNK_OPENAI_BASE', 'SYNK_OPENAI_KEYLIST', 'OPENAI_KEY_FILE', 'SYNK_OPENAI_REVIEW_BUDGET', 'SYNK_OPENAI_REVIEW_LEDGER'].map((k) => [k, process.env[k]]));
  t.after(() => {
    fs.rmSync(폴더, { recursive: true, force: true });
    for (const [k, v] of Object.entries(옛)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  });
  for (const n of ['a', 'b', 'c', 'd']) fs.writeFileSync(path.join(폴더, `${n}.txt`), `sk-test-order-${n}-0123456789\n`);
  fs.writeFileSync(path.join(폴더, '목록.json'), JSON.stringify([
    { 이름: 'synk.yuh', 파일: 'a.txt' }, { 이름: 'q121235', 파일: 'b.txt' }, { 이름: '사진전용', 파일: 'c.txt', 안씀: ['말하기'] }, { 이름: '지난', 파일: 'd.txt', 까지: '2020-01-01' }]));
  const { 키차례, 차례로부르기, 부르기오류 } = await import(pathToFileURL(path.join(저장소, 'tools/lib/오픈AI키.mjs')).href);
  process.env.SYNK_OPENAI_BASE = 'http://127.0.0.1:9/v1';
  process.env.SYNK_OPENAI_KEYLIST = path.join(폴더, '목록.json');
  delete process.env.OPENAI_KEY_FILE;
  assert.deepEqual(키차례('말하기').map((k) => k.이름), ['synk.yuh', 'q121235'], '받아쓰기는 목록 차례 그대로 · 「안씀」 · 「까지」만 뺀다');
  assert.deepEqual(키차례('사진').map((k) => k.이름), ['synk.yuh', 'q121235', '사진전용']);
  process.env.OPENAI_KEY_FILE = path.join(폴더, 'c.txt');
  assert.deepEqual(키차례('말하기').map((k) => k.이름), ['c.txt'], 'OPENAI_KEY_FILE은 받아쓰기에서 전처럼 듣는다');
  assert.throws(() => 키차례('검수'), (e) => e instanceof 부르기오류 && e.코드 === 3, '검수는 키 차례를 따로 내주지 않는다(OPENAI_KEY_FILE이 있어도)');
  // 실제 자리(임시 허용 목록 · 장부를 주지 않음)에서는 시험 중 ~/SYNK_보안을 읽지 않고 닫힌다 — 만들기도 부르지 않는다
  await assert.rejects(차례로부르기(() => { throw new Error('부르면 안 된다'); }, { 용도: '검수' }), (e) => e instanceof 부르기오류 && e.코드 === 3 && e.보내기전 === true);
  // 임시 키 목록 없이 준 임시 허용 목록 · 장부 자리는 듣지 않는다
  delete process.env.SYNK_OPENAI_KEYLIST;
  process.env.SYNK_OPENAI_REVIEW_BUDGET = path.join(폴더, '몫.json');
  process.env.SYNK_OPENAI_REVIEW_LEDGER = path.join(폴더, '장부.jsonl');
  const { 검수몫파일, 검수장부파일 } = await import(pathToFileURL(path.join(저장소, 'tools/lib/오픈AI키.mjs')).href);
  assert.notEqual(검수몫파일(), path.join(폴더, '몫.json'));
  assert.notEqual(검수장부파일(), path.join(폴더, '장부.jsonl'));
});

test('상황극 키 통로: 키차례 + 키읽기로 바로 불러도 값을 내주지 않는다', async (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), '크레딧길-'));
  const 파일 = path.join(폴더, '키.txt');
  fs.writeFileSync(파일, `sk-${'x'.repeat(24)}\n`);
  const 원래 = process.env.SYNK_OPENAI_BASE;
  t.after(() => {
    fs.rmSync(폴더, { recursive: true, force: true });
    if (원래 === undefined) delete process.env.SYNK_OPENAI_BASE; else process.env.SYNK_OPENAI_BASE = 원래;
  });
  const { 키읽기 } = await import(pathToFileURL(path.join(저장소, 'experiences/realtime-roleplay/lib/오픈AI키.mjs')).href);
  delete process.env.SYNK_OPENAI_BASE;
  assert.throws(() => 키읽기({ 이름: '시험', 파일 }), /받아 적기에만/);
  process.env.SYNK_OPENAI_BASE = 'http://127.0.0.1:9/v1';
  assert.equal(키읽기({ 이름: '시험', 파일 }), `sk-${'x'.repeat(24)}`); // 가짜 서버 시험은 그대로 돈다
});
