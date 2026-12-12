// 정책 판 10(2026-12-07 개편: 네온→카본 검수 허용 · 카본 직접 작성 자기 검수 금지 · 카본 전 계정 0% 구조 검증 · GPT 아스트라 이원화) 종합 시험.
// 실제 모델 CLI · 네트워크 · 실계정 폴더를 부르지 않고 가짜 호출기 · 임시 git 저장소로만 끝까지 검증한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tool = () => import(pathToFileURL(path.join(root, 'tools/검수묶음.mjs')));
const proofMod = () => import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
const gptModelMod = () => require(path.join(root, 'tools/lib/GPT검수모델.js'));

function 임시저장소(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-p10-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const 저장소 = path.join(dir, 'repo'), 출력 = path.join(dir, 'out');
  fs.mkdirSync(저장소, { recursive: true });
  const git = (...a) => {
    const r = spawnSync('git', a, { cwd: 저장소, encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, `${a.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  git('init');
  git('config', 'user.email', 't@synk.test');
  git('config', 'user.name', 'Test');
  const 쓰기 = (rel, body) => {
    const f = path.join(저장소, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, body);
  };
  for (const [k, v] of Object.entries(files)) 쓰기(k, v);
  git('add', '.');
  git('commit', '-m', 'init');
  return { 뿌리: dir, 저장소, 출력, 바탕: git('rev-parse', 'HEAD'), 쓰기, git };
}

// GA2: 정본 아스트라(gpt-6.3-astra) 호출은 일상 · 봉인 모두 공식 CLI 배너(cli-banner)로 실제 모델을 증명한다.
// selectedModel이 정본이면(API 크레딧 제외) 그 추론을, 없으면 call이 받은 설정(모델 · 추론)이 정본일 때 그 추론을 배너에 싣는다(돌려주는 값: 배너 추론 또는 false).
function 자동배너인가(selectedModel, 모델확인, a = {}) {
  if (모델확인 !== undefined) return false;
  if (selectedModel) {
    if (!/gpt-6\.3-astra/i.test(selectedModel) || /API\s*크레딧/i.test(selectedModel)) return false;
    return /gpt-6\.3-astra-(xhigh|max|ultra)\b/i.exec(selectedModel)?.[1] || 'xhigh';
  }
  const m = a?.설정?.모델 || a?.model;
  return /^gpt-6\.3-astra$/i.test(String(m || '')) ? (a?.설정?.추론 || a?.thinking || 'high') : false;
}

function 답하기(findings = [], { selectedModel = null, 모델확인, 모델배너 } = {}) {
  return async a => {
    const { prompt } = a;
    const 자동배너 = 자동배너인가(selectedModel, 모델확인, a);
    const seen = [...prompt.matchAll(/^### \[([^\]\s]+)\]/gm)].map(m => m[1]);
    const 표식 = /자료 끝 표식: (END_OF_REVIEW_\S+)/.exec(prompt)[1];
    return {
      text: JSON.stringify({
        findings,
        seen,
        coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] },
        endMarker: 표식,
      }),
      ...(selectedModel ? { selectedModel } : {}),
      ...(자동배너 ? { 모델확인: 'cli-banner', 모델배너: `model: gpt-6.3-astra\nreasoning effort: ${자동배너}` } : {}),
      ...(모델확인 !== undefined ? { 모델확인 } : {}),
      ...(모델배너 !== undefined ? { 모델배너 } : {}),
      invocationStarted: true,
      usage: { input_tokens: 10 },
    };
  };
}

function 다시답하기({ findings = [], resolved = true, selectedModel = null, 모델확인, 모델배너 } = {}) {
  return async a => {
    const { prompt } = a;
    const 자동배너 = 자동배너인가(selectedModel, 모델확인, a);
    const seen = [...prompt.matchAll(/^### \[([^\]\s]+)\]/gm)].map(m => m[1]);
    const 표식 = /자료 끝 표식: (END_OF_REVIEW_\S+)/.exec(prompt)[1];
    const ids = [...prompt.matchAll(/^- \[(Q\d+)\]/gm)].map(m => m[1]);
    return {
      text: JSON.stringify({
        findings,
        targets: ids.map(id => ({ id, resolved, note: resolved ? 'a.js:1 고침 확인' : '아직 남음' })),
        seen,
        coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] },
        endMarker: 표식,
      }),
      ...(selectedModel ? { selectedModel } : {}),
      ...(자동배너 ? { 모델확인: 'cli-banner', 모델배너: `model: gpt-6.3-astra\nreasoning effort: ${자동배너}` } : {}),
      ...(모델확인 !== undefined ? { 모델확인 } : {}),
      ...(모델배너 !== undefined ? { 모델배너 } : {}),
      invocationStarted: true,
      usage: { input_tokens: 10 },
    };
  };
}

const 몫충분 = async () => ({ 때: new Date().toISOString(), 주간: 0.8, 다섯시간: 0.9, 주간초기화: null });
const 지적하나 = (loc = 'a.js:1', 문제 = '실제 오류') => ({ grade: 'P1', location: loc, quote: 'a=2', problem: 문제, fix: '고친다' });
const final답 = (증명, findings = []) => JSON.stringify({
  findings,
  argonReview: [],
  seen: 증명.항목 || [],
  coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] },
  reviewInputHash: 증명.검토입력해시,
  endMarker: 증명.표식,
});

test('1) GPT검수모델 이원화 · GPT검수설정 · 환경변수 충돌 차단 · GPT설정글 추론 표시', async t => {
  const api = await tool();
  const { GPT검수, GPT아스트라검수, 아스트라모델인가, 아스트라봉인충족인가 } = gptModelMod();
  const saved = process.env.SYNK_GPT_REVIEW_MODEL;
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  t.after(() => { if (saved === undefined) delete process.env.SYNK_GPT_REVIEW_MODEL; else process.env.SYNK_GPT_REVIEW_MODEL = saved; });

  assert.deepEqual(GPT검수, { 모델: 'gpt-6.3-astra', 추론: 'high' }, '2026-12-12 전면 6.3 아스트라 전환 — 일상은 gpt-6.3-astra · high');
  assert.deepEqual(GPT아스트라검수, { 모델: 'gpt-6.3-astra', 추론: 'xhigh' });
  assert.equal(아스트라모델인가('gpt-6.3-astra'), true);
  assert.equal(아스트라모델인가('gpt-6.3-astra-xhigh · 본 계정(~/.codex)'), true);
  assert.equal(아스트라모델인가('gpt-6.2-sol-max · 본 계정(~/.codex)'), false);
  assert.equal(아스트라모델인가('gpt-6.2-sol-max · astra-pro(~/.codex)'), false, '계정명 astra 스푸핑 차단');
  assert.equal(아스트라모델인가('gpt-6-astra-high · 본 계정(~/.codex)'), false, '옛 gpt-6-astra 모델 차단');
  assert.equal(아스트라모델인가(''), false);
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra-xhigh · 본 계정'), true);
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra-high · 본 계정'), false, '봉인 아스트라 추론 하향 차단');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra · 본 계정', 'xhigh'), true);
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra · 본 계정', 'high'), false);
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra · low', 'xhigh'), false, '공백·가운뎃점 구분 낮은 추론 표기 차단(GD5)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra low', 'xhigh'), false, '공백 구분 낮은 추론 표기 차단(GD5)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra-xhigh · low', 'xhigh'), false, '접미사와 가운뎃점 추론 충돌 차단(Q9)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra · max 계정', null), false, '계정 설명 첫 단어 max를 추론 수준으로 오인하지 않는다(r2 P1)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra low (본 계정)', 'xhigh'), false, '괄호 설명이 붙은 첫 칸 낮은 추론 차단(r3 GA4)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra (low)', 'xhigh'), false, '괄호 안 순수 추론 하향 차단(Fable 설계)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra-x(a)high', null), false, '괄호 제거 토큰 융합 차단(Fable 설계)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra-xhigh · gpt-6.2-sol', null), false, '후속 칸 다른 모델 표기 차단(Fable 설계)');
  assert.equal(아스트라봉인충족인가('· gpt-6.3-astra-xhigh', null), false, '빈 첫 칸 거절(r3 GA5)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra-xhigh · ', null), false, '빈 끝 칸 거절(Fable 설계)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra-xhigh (본 계정', null), false, '짝 안 맞는 괄호 거절(Fable 설계)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra (본 계정)', 'xhigh'), true, '정상 괄호 설명 허용');
  assert.equal(아스트라봉인충족인가('(gpt-6.2-sol) gpt-6.3-astra-xhigh', null), false, '괄호 선행 다른 모델 거절(r4 GA3)');
  assert.equal(아스트라봉인충족인가('gpt-6.³-astra-xhigh', null), false, '유니코드 위 첨자 모델명 거절(r4 GA3)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra · 본 계정 (max)', null), false, '후속 계정 설명 괄호 (max)를 추론 근거로 채택하지 않는다(r4 CA2/A2)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra · 계정명(max)', null), false, '계정명(max) 괄호를 추론 근거로 채택하지 않는다(r4 GA4)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra-xhigh (gpt-6.2-sol)', null), false, '첫 칸 괄호 안 다른 모델 표기 거절(r4 A2)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra (low, 본 계정)', 'xhigh'), false, '첫 칸 괄호 안 하향 추론 + 설명 거절(r4 A2)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra (effort: low)', 'xhigh'), false, '첫 칸 괄호 안 effort: low 거절(r4 A2)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra · 본 계정 (low)', 'xhigh'), false, '후속 칸 괄호 안 하향 추론 거절(r4 A2)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra-xhigh · ｌｏｗ', null), false, '후속 칸 전각 하향 수준 거절(r5 GA1)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra-xhigh · ｇｐｔ－６．２－ｓｏｌ', null), false, '후속 칸 전각 다른 모델 거절(r5 GA1)');
  assert.equal(아스트라봉인충족인가('gpt-6.3-astra-xhigh · effort: low', null), false, '후속 칸 혼합 하향 수준 서술 거절(r5 GA7)');
  assert.equal(api.아스트라지정인가('gpt-6.3-astra · gpt-6.2-sol'), true, '변조된 첫 토큰 아스트라 기록도 봉인 검사 대상으로 식별(r4 GA2)');
  assert.equal(아스트라모델인가('gpt-6.3-astra · gpt-6.2-sol'), false, '변조된 아스트라 기록은 유효 모델로는 거절(r4 GA2)');

  const 기본 = api.GPT검수설정();
  assert.equal(기본.모델, 'gpt-6.3-astra');
  assert.equal(기본.추론, 'high');
  assert.equal(기본.아스트라, undefined, '일상 검수는 같은 아스트라 모델이라도 핵심 봉인 표시를 붙이지 않는다');
  assert.equal(api.GPT검수설정('xhigh').아스트라, undefined, '일상 --수준 xhigh도 봉인 표시 없음');

  const 아스트라 = api.GPT검수설정(null, { 아스트라: true });
  assert.equal(아스트라.모델, 'gpt-6.3-astra');
  assert.equal(아스트라.추론, 'xhigh');
  assert.equal(아스트라.아스트라, true);
  assert.match(api.GPT설정글(아스트라), /gpt-6\.3-astra-xhigh.*Pro 구독 전용/);

  const 수준변경 = api.GPT검수설정('high', { 아스트라: true });
  assert.equal(수준변경.추론, 'high');
  assert.match(api.GPT설정글(수준변경), /^gpt-6\.3-astra-high/);

  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6.2-sol';
  assert.throws(() => api.GPT검수설정(null, { 아스트라: true }), /충돌/);

  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6.3-astra';
  const 환경아스트라 = api.GPT검수설정();
  assert.equal(환경아스트라.모델, 'gpt-6.3-astra');
  assert.equal(환경아스트라.추론, 'high', '환경변수 정본 아스트라도 일상이면 high');
  assert.equal(환경아스트라.아스트라, undefined, '환경변수만으로는 핵심 봉인이 켜지지 않는다');
  assert.equal(환경아스트라.환경바꿈, true);
  const 환경봉인 = api.GPT검수설정(null, { 아스트라: true });
  assert.equal(환경봉인.추론, 'xhigh');
  assert.equal(환경봉인.아스트라, true);
});

test('1-b) 아스트라 6.3 상향(2026-12-12): 옛 아스트라 차단 · 허용 추론 명시 집합(persistent 제외) · 무료 API 호출 전 차단', async t => {
  const api = await tool();
  const { 추론수준순, 아스트라허용추론, 아스트라추론허용인가, 아스트라지정인가, 아스트라계열인가, 아스트라모델인가, 아스트라봉인충족인가 } = gptModelMod();
  const saved = process.env.SYNK_GPT_REVIEW_MODEL;
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  t.after(() => { if (saved === undefined) delete process.env.SYNK_GPT_REVIEW_MODEL; else process.env.SYNK_GPT_REVIEW_MODEL = saved; });

  // a) 옛 6.2 아스트라는 모델 표시와 배너 어느 쪽에 있어도 거절한다
  const 옛 = 'gpt-6.2-astra-xhigh · 본 계정(~/.codex)', 새 = 'gpt-6.3-astra-xhigh · 본 계정(~/.codex)';
  const 배너 = 모델 => `model: ${모델}\nreasoning effort: xhigh`;
  for (const 모델 of ['gpt-6.2-astra', 옛]) {
    assert.equal(아스트라지정인가(모델), false, 모델);
    assert.equal(아스트라모델인가(모델), false, 모델);
    assert.equal(아스트라봉인충족인가(모델, 'xhigh'), false, 모델);
  }
  const 응답 = (모델, 배너모델) => api.아스트라응답위반사유({ 모델, 수준: 'xhigh', 모델확인: 'cli-banner', 모델배너: 배너(배너모델) });
  assert.equal(응답(새, 'gpt-6.3-astra'), null);
  // GA4: 응답 모델 자체가 옛 아스트라면 배너보다 먼저 비정본 기록으로 거절한다
  assert.match(응답(옛, 'gpt-6.2-astra'), /비정본 아스트라 응답 모델이 기록되었다/);
  assert.match(응답(새, 'gpt-6.2-astra'), /배너 원문이 아스트라/);
  assert.match(응답(옛, 'gpt-6.3-astra'), /비정본 아스트라 응답 모델이 기록되었다/);

  // a-2) 계열 판별은 판올림과 상관없이 첫 모델 토큰만 본다(계정명 스푸핑 제외)
  assert.equal(api.아스트라계열인가, 아스트라계열인가);
  for (const 모델 of ['gpt-6-astra', 'gpt-6.2-astra', 'gpt-6.3-astra', 'GPT-6.3-ASTRA', 'gpt-6.2-astra-xhigh', 'gpt-6.3-astra-persistent', 옛, 새, 'gpt-6.2-astra（본 계정）', 'ｇｐｔ－６．２－ａｓｔｒａ']) {
    assert.equal(아스트라계열인가(모델), true, 모델);
  }
  for (const 모델 of ['gpt-6.2-sol', 'gpt-6.2-sol-max · astra-pro', 'gpt-6.2-sol (gpt-6.2-astra)', 'astra-pro', '', null, undefined]) {
    assert.equal(아스트라계열인가(모델), false, String(모델));
  }

  // a-3) 환경변수의 옛·비정본 아스트라는 --아스트라 없이도 일반 모델로 빠지지 않고 멈춘다
  for (const 모델 of ['gpt-6.2-astra', 'gpt-6-astra', 'gpt-6.3-astra-xhigh']) {
    process.env.SYNK_GPT_REVIEW_MODEL = 모델;
    assert.throws(() => api.GPT검수설정(), e => e.message.startsWith(`옛·비정본 아스트라 모델(${모델})은 검수에 쓸 수 없다`) && /정본 아스트라 모델은 gpt-6\.3-astra이다 — 어느 모델도 부르지 않았다$/.test(e.message), 모델);
    assert.throws(() => api.GPT검수설정(null, { 아스트라: true }), /충돌/, 모델);
  }
  process.env.SYNK_GPT_REVIEW_MODEL = 'GPT-6.3-ASTRA';
  for (const 아스트라 of [false, true]) assert.throws(() => api.GPT검수설정(null, { 아스트라 }), /모델 이름 꼴이 아니다/, '대문자 모델명은 어느 길에서도 받지 않는다');
  delete process.env.SYNK_GPT_REVIEW_MODEL;

  // b) 허용 추론은 명시 집합이다 — persistent는 실행 방식이라 CLI 수준으로는 받되 아스트라 봉인은 채우지 못한다
  assert.deepEqual(추론수준순, ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent']);
  assert.deepEqual(아스트라허용추론, ['xhigh', 'max', 'ultra']);
  assert.doesNotThrow(() => api.검수자들.GPT.수준검사('persistent'));
  for (const 수준 of 추론수준순) {
    const 허용 = 아스트라허용추론.includes(수준);
    assert.equal(아스트라추론허용인가(수준), 허용, 수준);
    assert.equal(아스트라봉인충족인가(`gpt-6.3-astra-${수준} · 본 계정`), 허용, 수준);
    assert.equal(아스트라봉인충족인가('gpt-6.3-astra · 본 계정', 수준), 허용, 수준);
    assert.equal(아스트라봉인충족인가(`gpt-6.3-astra-xhigh · ${수준}`), 허용, 수준);
    assert.equal(아스트라봉인충족인가(`gpt-6.3-astra-xhigh · effort: ${수준}`), 허용, 수준);
  }

  // d) 무료 API 크레딧 길은 요청을 보내기 전에 닫힌다
  const 전원100 = async () => [{ 이름: null, home: null, 응답: true, 요금제: 'pro', 주간사용: 100, 다섯시간사용: 50, 주간초기화: null }];
  for (const 모델 of ['gpt-6.3-astra', 'gpt-6.2-astra', 'gpt-6-astra']) {
    const 설정 = { 모델, 추론: 'xhigh', 환경바꿈: false };
    await assert.rejects(() => api.GPT_API부르기({ prompt: 'p', schema: api.답꼴, 설정 }),
      e => e.message.includes(`GPT 아스트라(${모델})는 Pro 구독 전용`) && e.보내기전 === true && e.invocationStarted === false, 모델);
    let api호출 = 0;   // GA5: 무료 API 길 호출 0회를 명시적으로 센다
    await assert.rejects(() => api.GPT골라부르기({ prompt: 'p', schema: api.답꼴, 설정 }, { 읽기: 전원100, 부르기: async () => assert.fail('안 부름'), API길: { 실패: false, 까닭: null }, API부르기: async () => { api호출++; throw new Error('API 길을 타면 안 된다'); } }),
      /Pro 구독 전용/, 모델);
    assert.equal(api호출, 0, `${모델}: 무료 API 크레딧 길을 한 번도 부르지 않는다(GA5)`);
  }
});

test('2) 정책 판 10 계약 · 판 9/미지정 봉인 재생 · 카본검수금지인가 fail-closed 검증', async () => {
  const 증명 = await proofMod();
  assert.equal(증명.정책판, 11);

  // 네온 / Gemini 판 10 봉인 재생
  for (const 작성자 of ['네온', 'Gemini']) {
    const be = 증명.정책만들기({ 종류: '백엔드', 작성자 }, [], { 판: 10 });
    assert.equal(be.판, 10);
    assert.deepEqual(be.필수, ['GPT', 'Claude', '아르곤']);
    assert.equal(증명.네온작성정책(be), true);
    assert.equal(증명.카본검수금지인가(be), false);
    assert.equal(증명.대체순서(be), null);
    assert.deepEqual(증명.대신할검수자(be, '아르곤'), ['아르곤', 'GPT', 'Claude']);
    assert.deepEqual(증명.대신할검수자(be, 'GPT'), ['GPT']);
    assert.deepEqual(증명.대신할검수자(be, 'Claude'), ['Claude']);

    const ui = 증명.정책만들기({ 종류: '화면', 작성자 }, [], { 판: 10 });
    assert.deepEqual(ui.필수, ['아르곤', 'Fable']);
    const uiSkip = 증명.정책만들기({ 종류: '화면', 작성자, 페이블생략: '문구 오타' }, [], { 판: 10 });
    assert.deepEqual(uiSkip.필수, ['아르곤']);
    const uiAstra = 증명.정책만들기({ 종류: '화면', 작성자, 아스트라: true }, [], { 판: 10 });
    assert.deepEqual(uiAstra.필수, ['GPT', '아르곤', 'Fable']);
    assert.equal(uiAstra.아스트라, true);
  }
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 작성자: '네온' }, [], { 판: 9 }), /판 10부터/);

  // 카본 직접 작성 판 10 (화면 · 백엔드 모두 지원, 자기 검수 금지)
  const cbBe = 증명.정책만들기({ 종류: '백엔드', 작성자: '카본' }, [], { 판: 10 });
  assert.deepEqual(cbBe.필수, ['GPT', 'Claude']);
  assert.equal(증명.카본작성금지정책(cbBe), true);
  assert.equal(증명.카본검수금지인가(cbBe), true);
  assert.deepEqual(증명.대신할검수자(cbBe, 'GPT'), ['GPT']);

  const cbUi = 증명.정책만들기({ 종류: '화면', 작성자: '카본' }, [], { 판: 10 });
  assert.deepEqual(cbUi.필수, ['GPT', 'Fable']);
  assert.deepEqual(증명.대신할검수자(cbUi, 'GPT'), ['GPT', 'Fable']);
  const cbUiSkip = 증명.정책만들기({ 종류: '화면', 작성자: '카본', 페이블생략: '색상 미세 조정' }, [], { 판: 10 });
  assert.deepEqual(cbUiSkip.필수, ['GPT']);

  // 봉인된 판 9 및 판 누락(undefined) 안전성(GB5: 구판 예외는 종류 === '화면'만 허용)
  assert.equal(증명.카본검수금지인가({ 작성자: 'Gemini', 판: 9 }), true);
  assert.equal(증명.카본검수금지인가({ 작성자: 'Gemini' }), true, '판 누락 Gemini는 안전하게 옛 차단 유지');
  assert.equal(증명.카본검수금지인가({ 작성자: '카본', 종류: '화면', 판: 9 }), false, '판 6~9 봉인 카본 화면 사슬 재생');
  assert.equal(증명.카본검수금지인가({ 작성자: '카본', 종류: '백엔드', 판: 9 }), true, '판 9 카본 백엔드는 구판 예외 불가(GB5)');
  assert.equal(증명.카본검수금지인가({ 작성자: '카본', 판: 9 }), true, '종류 누락 판 9 카본도 차단(GB5)');
  assert.equal(증명.카본검수금지인가({ 작성자: '카본', 종류: '화면', 판: 10 }), true);
  assert.equal(증명.카본검수금지인가({ 작성자: '카본', 종류: '화면' }), true, '판 누락 카본도 fail-closed 차단');

  // --아스트라 계약(예외 · 대체 차단 · 빈 대상 다시검수자 보존)
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 아스트라: true }, [], { 판: 9 }), /판 10부터/);
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', GPT구독: '종료', 사유: '시험', 아스트라: true }, [], { 판: 10 }), /구독 종료/);
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 작성자: '네온', 아스트라: true, 예외: '아주작은수정', 대상: 'a.js', 사유: '시험' }, [{ 경로: 'a.js', 상태: 'M', 더함: 1, 뺌: 1 }], { 판: 10 }), /검수 예외/);
  const clAstra = 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude', 아스트라: true }, [], { 판: 10 });
  assert.equal(증명.대체순서(clAstra), null, '아스트라 필수 묶음은 대체순서 없음');
  assert.deepEqual(증명.대신할검수자(clAstra, 'GPT'), ['GPT']);
  const gptAstra = 증명.정책만들기({ 종류: '백엔드', 작성자: 'GPT', 아스트라: true }, [], { 판: 10 });
  assert.equal(증명.GPT자리대체정책(gptAstra), false, '아스트라 필수 묶음은 카본 대체 금지');
  assert.deepEqual(증명.대신할검수자(gptAstra, 'GPT'), ['GPT']);
  const neBe = 증명.정책만들기({ 종류: '백엔드', 작성자: '네온' }, [], { 판: 10 });
  assert.deepEqual(증명.다시검수자들(neBe, []), ['GPT', 'Claude', '아르곤'], '빈 대상 함께올림에서도 카본 누락 없음');
  const neUiAstra = 증명.정책만들기({ 종류: '화면', 작성자: '네온', 아스트라: true }, [], { 판: 10 });
  assert.deepEqual(증명.다시검수자들(neUiAstra, []), ['GPT', 'Fable']);
});

test('3) 판 10 네온 작성 백엔드(GPT+Claude+카본) · 화면(카본+Fable) · 카본 직접 작성 자기 검수 차단', async t => {
  const api = await tool();
  const savedModel = process.env.SYNK_GPT_REVIEW_MODEL;
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  t.after(() => { if (savedModel === undefined) delete process.env.SYNK_GPT_REVIEW_MODEL; else process.env.SYNK_GPT_REVIEW_MODEL = savedModel; });
  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n', 'ui.html': '<p>옛</p>\n' });
  r.쓰기('a.js', 'export const a = 2;\n');
  r.쓰기('ui.html', '<p>새</p>\n');

  // 3a) 네온 백엔드: GPT + Claude + 카본 셋 모두 통과해야 확인 통과
  const be = await api.준비하기({ 이름: 'neon-be', 폴더: path.join(r.뿌리, 'neon-be'), 저장소: r.저장소, 종류: '백엔드', 작성자: '네온', 바탕: r.바탕 });
  await api.GPT보내기(be.폴더, be.목록, { call: 답하기(), 몫: 몫충분 });
  await api.Claude보내기(be.폴더, be.목록, { call: 답하기() });
  assert.match(api.검수확인(be.폴더).사유.join(' / '), /필수 아르곤 검수 미완료/);
  // 초기 고리에서 카본 로그인 실패는 GPT/Claude로 덮이지 않는다
  await api.아르곤보내기(be.폴더, be.목록, { call: async () => { throw new Error('agy login required'); }, 몫: 몫충분 });
  assert.match(api.검수확인(be.폴더).사유.join(' / '), /필수 아르곤 검수 미완료/);
  // 카본 실제 통과 시 확인 통과
  await api.아르곤보내기(be.폴더, be.목록, { 다시: true, call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(be.폴더).사유, []);

  // 3b) 네온 화면(--페이블생략): 카본만으로 통과 · 카본 전 계정 0%여도 화면에서는 생략 불가(Fable 필수)
  const uiSkip = await api.준비하기({ 이름: 'neon-ui-skip', 폴더: path.join(r.뿌리, 'neon-ui-skip'), 저장소: r.저장소, 종류: '화면', 작성자: '네온', 바탕: r.바탕, 페이블생략: '문구 교정' });
  const 전원0 = async () => ({ 등록수: 2, 계정들: [{ 이름: '기본', 응답: true, 주간: 0, 다섯시간: 0.5 }, { 이름: 'u2', 응답: true, 주간: 0.3, 다섯시간: 0 }], 확인때: new Date().toISOString() });
  await api.아르곤보내기(uiSkip.폴더, uiSkip.목록, { call: async () => { throw new Error('RESOURCE_EXHAUSTED'); }, 몫: 몫충분, 전체몫읽기: 전원0 });
  assert.equal(api.검수확인(uiSkip.폴더).통과, false, '화면에서는 카본 전 계정 0%여도 Fable 없이 생략 통과 불가');
  assert.match(api.검수확인(uiSkip.폴더).사유.join(' / '), /Fable 검수로 대신/);
  await api.아르곤보내기(uiSkip.폴더, uiSkip.목록, { 다시: true, call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(uiSkip.폴더).사유, []);

  // 3c) 카본 직접 작성 백엔드 & 화면: 카본 보내기 · 검수받기 모두 자기 검수 차단
  const cbBe = await api.준비하기({ 이름: 'carbon-be', 폴더: path.join(r.뿌리, 'carbon-be'), 저장소: r.저장소, 종류: '백엔드', 작성자: '카본', 바탕: r.바탕 });
  await assert.rejects(() => api.아르곤보내기(cbBe.폴더, cbBe.목록, { call: 답하기(), 몫: 몫충분 }), /카본 직접 작성 묶음\(판 10\)/);
  assert.throws(() => api.검수받기(cbBe.폴더, '아르곤', 'A', '{}'), /카본 직접 작성 묶음\(판 10\)/);
  await api.GPT보내기(cbBe.폴더, cbBe.목록, { call: 답하기(), 몫: 몫충분 });
  await api.Claude보내기(cbBe.폴더, cbBe.목록, { call: 답하기() });
  assert.deepEqual(api.검수확인(cbBe.폴더).사유, []);

  const cbUi = await api.준비하기({ 이름: 'carbon-ui', 폴더: path.join(r.뿌리, 'carbon-ui'), 저장소: r.저장소, 종류: '화면', 작성자: '카본', 바탕: r.바탕 });
  await assert.rejects(() => api.아르곤보내기(cbUi.폴더, cbUi.목록, { call: 답하기(), 몫: 몫충분 }), /카본 직접 작성 묶음\(판 10\)/);
  await api.GPT보내기(cbUi.폴더, cbUi.목록, { call: 답하기(), 몫: 몫충분 });
  const proof = JSON.parse(fs.readFileSync(path.join(cbUi.폴더, '페이블자료.json'), 'utf8')).증명;
  api.페이블받기(cbUi.폴더, final답(proof));
  assert.deepEqual(api.검수확인(cbUi.폴더).사유, []);
});

test('4) 카본 전 계정 0% 한도 생략 구조 검증 · 수동 주입/빈목록/로그인실패/잔여계정 차단 · 실검수 0건 전면 차단', async t => {
  const api = await tool();
  const 증명 = await proofMod();
  const savedModel = process.env.SYNK_GPT_REVIEW_MODEL;
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  t.after(() => { if (savedModel === undefined) delete process.env.SYNK_GPT_REVIEW_MODEL; else process.env.SYNK_GPT_REVIEW_MODEL = savedModel; });
  const now = new Date().toISOString();

  // 구조 검증 단위 시험
  const 정상 = {
    종류: '한도', 도구: 'agy', 원문: `${증명.ARGON한도생략문장} (RESOURCE_EXHAUSTED)`,
    자동점검: true,
    계정점검: { 등록수: 2, 계정들: [{ 이름: '기본', 응답: true, 주간: 0, 다섯시간: 0.4 }, { 이름: 'unmet23', 응답: true, 주간: 0.2, 다섯시간: 0 }], 확인때: now },
  };
  assert.equal(증명.ARGON한도생략증거(정상), true);
  assert.equal(증명.ARGON한도생략증거({ ...정상, 자동점검: false }), false, '자동점검 false 거부');
  assert.equal(증명.ARGON한도생략증거({ 종류: '한도', 도구: 'agy', 원문: 증명.ARGON한도생략문장 }), false, '문자열 접두어 단독 거부');
  assert.equal(증명.ARGON한도생략증거({ ...정상, 계정점검: { 등록수: 0, 계정들: [], 확인때: now } }), false, '빈 계정 목록 거부');
  assert.equal(증명.ARGON한도생략증거({ ...정상, 계정점검: { 등록수: 2, 계정들: [{ 이름: '기본', 응답: true, 주간: 0, 다섯시간: 0 }, { 이름: 'u2', 응답: false, 주간: null, 다섯시간: null }], 확인때: now } }), false, '응답 실패 계정 포함 시 거부');
  assert.equal(증명.ARGON한도생략증거({ ...정상, 계정점검: { 등록수: 2, 계정들: [{ 이름: '기본', 응답: true, 주간: 0, 다섯시간: 0 }, { 이름: 'u2', 응답: true, 주간: 0.5, 다섯시간: 0.5 }], 확인때: now } }), false, '잔여 몫 계정 존재 시 거부');
  assert.equal(증명.ARGON한도생략증거({ ...정상, 계정점검: { 등록수: 2, 계정들: [{ 이름: '기본', 응답: true, 주간: 0, 다섯시간: 0 }, { 이름: '기본', 응답: true, 주간: 0, 다섯시간: 0 }], 확인때: now } }), false, '계정명 중복 거부');

  // SYNK_AGY_ACCOUNT · SYNK_AGY_SINGLE_ACCOUNT=1(다중 등록)은 전원 0% 가짜 agy에서도 전체 소진으로 판정하지 않음(주입 모의, 실계정 미접근)
  const 가짜Agy2 = {
    계정들: () => [{ 이름: '기본', 집: null }, { 이름: 'u2', 집: '/tmp/u2' }],
    단일계정: () => ({ 이름: '기본', 집: null }),
    몫읽기: async () => ({ 주간: 0, 다섯시간: 0 }),
  };
  const savedAcc = process.env.SYNK_AGY_ACCOUNT;
  const savedSingle = process.env.SYNK_AGY_SINGLE_ACCOUNT;
  try {
    delete process.env.SYNK_AGY_ACCOUNT;
    delete process.env.SYNK_AGY_SINGLE_ACCOUNT;
    const 정상2 = await api.아르곤전체몫읽기({ agy: 가짜Agy2 });
    assert.equal(api.아르곤전원한도인가(정상2), true, '모의 2계정 모두 0%면 전원 한도 참');
    process.env.SYNK_AGY_ACCOUNT = 'test-acc-1';
    const 단일점검 = await api.아르곤전체몫읽기({ agy: 가짜Agy2 });
    assert.equal(단일점검.단일지정, true);
    assert.equal(api.아르곤전원한도인가(단일점검), false);
    delete process.env.SYNK_AGY_ACCOUNT;
    process.env.SYNK_AGY_SINGLE_ACCOUNT = '1';
    const 단일모드점검 = await api.아르곤전체몫읽기({ agy: 가짜Agy2 });
    assert.equal(단일모드점검.단일모드, true);
    assert.equal(api.아르곤전원한도인가(단일모드점검), false, '다중 등록 환경에서 SYNK_AGY_SINGLE_ACCOUNT=1은 전 계정 소진 불가');
  } finally {
    if (savedAcc === undefined) delete process.env.SYNK_AGY_ACCOUNT; else process.env.SYNK_AGY_ACCOUNT = savedAcc;
    if (savedSingle === undefined) delete process.env.SYNK_AGY_SINGLE_ACCOUNT; else process.env.SYNK_AGY_SINGLE_ACCOUNT = savedSingle;
  }

  // 통합 흐름: 네온 백엔드에서 카본 전원 0% 생략 → GPT+Claude 읽으면 통과, 셋 다 생략(실검수 0건)이면 차단
  const r = 임시저장소(t, { 'a.js': 'a=1\n' });
  r.쓰기('a.js', 'a=2\n');
  const x = await api.준비하기({ 이름: 'neon-carbon-skip', 폴더: path.join(r.뿌리, 'neon-carbon-skip'), 저장소: r.저장소, 종류: '백엔드', 작성자: '네온', 바탕: r.바탕 });
  const 전원0 = async () => ({ 등록수: 2, 계정들: [{ 이름: '기본', 응답: true, 주간: 0, 다섯시간: 0 }, { 이름: 'u2', 응답: true, 주간: 0, 다섯시간: 0.2 }], 확인때: new Date().toISOString() });
  const 일부남음 = async () => ({ 등록수: 2, 계정들: [{ 이름: '기본', 응답: true, 주간: 0, 다섯시간: 0 }, { 이름: 'u2', 응답: true, 주간: 0.9, 다섯시간: 0.9 }], 확인때: new Date().toISOString() });

  await api.GPT보내기(x.폴더, x.목록, { 몫: async () => null, call: async () => { throw Object.assign(new Error(증명.GPT한도생략문장), { invocationStarted: false, 몫: { 앞: null, 뒤: null } }); } });
  await api.Claude보내기(x.폴더, x.목록, { call: async () => { throw Object.assign(new Error(`${증명.CLAUDE한도생략문장} — 모두 소진`), { invocationStarted: false }); } });
  // 일부 계정 잔여 몫이 있으면 생략으로 올리지 않음
  await api.아르곤보내기(x.폴더, x.목록, { call: async () => { throw new Error('RESOURCE_EXHAUSTED'); }, 몫: 몫충분, 전체몫읽기: 일부남음 });
  assert.equal(증명.ARGON한도생략증거(api.결과들읽기(x.폴더, x.목록, '아르곤')[0].차단증거), false);

  // 전원 0%여도 GPT·Claude·카본 모두 생략(실검수 0건)이면 검수확인 · 집계 모두 차단
  await api.아르곤보내기(x.폴더, x.목록, { 다시: true, call: async () => { throw new Error('RESOURCE_EXHAUSTED'); }, 몫: 몫충분, 전체몫읽기: 전원0 });
  const 아결과 = api.결과들읽기(x.폴더, x.목록, '아르곤');
  assert.equal(증명.ARGON한도생략증거(아결과[0].차단증거), true);
  const 확인0 = api.검수확인(x.폴더);
  assert.equal(확인0.통과, false);
  assert.ok(확인0.사유.includes(api.검수자없음사유), 확인0.사유.join(' / '));
  const 집계0 = api.집계하기(x.목록, 아결과, api.지적표읽기(x.폴더), api.결과들읽기(x.폴더, x.목록, 'GPT'), api.결과들읽기(x.폴더, x.목록, 'Claude'), []);
  assert.equal(집계0.배포조건충족, false);
  assert.ok(집계0.조건.includes(api.검수자없음사유), 집계0.조건.join(' / '));

  // GPT가 실제로 읽으면(실검수 1곳 이상 + 나머지 전 계정 한도 생략) 통과
  await api.GPT보내기(x.폴더, x.목록, { 다시: true, call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(x.폴더).사유, []);
  const 집계1 = api.집계하기(x.목록, 아결과, api.지적표읽기(x.폴더), api.결과들읽기(x.폴더, x.목록, 'GPT'), api.결과들읽기(x.폴더, x.목록, 'Claude'), []);
  assert.equal(집계1.배포조건충족, true, 집계1.조건.join(' / '));
});

test('5) 카본 단독 P1 다시 검수: 한도 생략 자동 닫힘 차단 · GPT/Claude 대리 재검증 닫힘 · 전원 막힘 차단', async t => {
  const api = await tool();
  const savedModel = process.env.SYNK_GPT_REVIEW_MODEL;
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  t.after(() => { if (savedModel === undefined) delete process.env.SYNK_GPT_REVIEW_MODEL; else process.env.SYNK_GPT_REVIEW_MODEL = savedModel; });
  const r = 임시저장소(t, { 'a.js': 'a=1\n' });
  r.쓰기('a.js', 'a=2\n');
  const 처음 = await api.준비하기({ 이름: 'neon-p1', 폴더: path.join(r.뿌리, 'neon-p1'), 저장소: r.저장소, 종류: '백엔드', 작성자: '네온', 바탕: r.바탕, 정책판: 10 });
  await api.GPT보내기(처음.폴더, 처음.목록, { call: 답하기(), 몫: 몫충분 });
  await api.Claude보내기(처음.폴더, 처음.목록, { call: 답하기() });
  await api.아르곤보내기(처음.폴더, 처음.목록, { call: 답하기([지적하나('a.js:1', '카본이 잡은 P1')]), 몫: 몫충분 });

  const 번호 = api.지적표읽기(처음.폴더).지적.find(x => x.출처 === '아르곤').번호;
  api.지적표고치기(처음.폴더, s => api.처리하기(s, [`${번호}=반영`]));
  r.쓰기('a.js', 'a=3\n');

  const 다시 = await api.다시하기({ 이름: 'neon-p1-r2', 폴더: path.join(r.뿌리, 'neon-p1-r2'), 앞: 처음.폴더 });
  assert.deepEqual(다시.목록.검수자들, ['아르곤']);

  // 카본 전원 0%여도 다시 검수에서 카본 P1은 한도 생략으로 자동 닫히지 않는다
  const 전원0 = async () => ({ 등록수: 1, 계정들: [{ 이름: '기본', 응답: true, 주간: 0, 다섯시간: 0 }], 확인때: new Date().toISOString() });
  await api.아르곤보내기(다시.폴더, 다시.목록, { call: async () => { throw new Error('RESOURCE_EXHAUSTED'); }, 몫: 몫충분, 전체몫읽기: 전원0 });
  const 확인막힘 = api.검수확인(다시.폴더);
  assert.equal(확인막힘.통과, false);
  assert.match(확인막힘.사유.join(' / '), /다시 검수 GPT 미완료/);

  // GPT · Claude까지 모두 막히면 집계 · 확인 모두 차단
  await api.GPT보내기(다시.폴더, 다시.목록, { call: async () => { throw new Error('GPT login 필요 — not logged in'); }, 몫: 몫충분 });
  await api.Claude보내기(다시.폴더, 다시.목록, { call: async () => { throw new Error('Claude login 필요 — not logged in'); } });
  const 집계전원막힘 = api.집계하기(
    다시.목록,
    api.결과들읽기(다시.폴더, 다시.목록, '아르곤'),
    api.지적표읽기(다시.폴더),
    api.결과들읽기(다시.폴더, 다시.목록, 'GPT'),
    api.결과들읽기(다시.폴더, 다시.목록, 'Claude'),
    [],
  );
  assert.equal(집계전원막힘.배포조건충족, false);
  assert.match(집계전원막힘.조건.join(' / '), /모두 한도·로그인으로 막혔다/);

  // GPT가 대리 재검증을 끝까지 읽고 resolved: true로 확인하면 통과
  await api.GPT보내기(다시.폴더, 다시.목록, { 다시: true, call: 다시답하기({ resolved: true }), 몫: 몫충분 });
  const 확인통과 = api.검수확인(다시.폴더);
  assert.deepEqual(확인통과.사유, []);
  const 대상 = 확인통과.다시.flatMap(g => g.대상).find(x => x.출처 === '아르곤');
  assert.equal(대상.풀림, true);
  assert.equal(대상.누구, 'GPT');
});

test('6) --아스트라 Pro 구독 전용(API 폴백 금지) · Sol 응답 거절 · 한도 생략 금지 · 다시 승계', async t => {
  const api = await tool();
  const 증명 = await proofMod();
  const saved = process.env.SYNK_GPT_REVIEW_MODEL;
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  t.after(() => { if (saved === undefined) delete process.env.SYNK_GPT_REVIEW_MODEL; else process.env.SYNK_GPT_REVIEW_MODEL = saved; });

  // 6a) GPT골라부르기: 아스트라 모델은 Pro 전 계정 100%여도 무료 API 크레딧(API부르기)을 부르지 않는다
  let api불림 = 0;
  const 전원100 = async () => [{ 이름: null, home: null, 응답: true, 요금제: 'pro', 주간사용: 100, 다섯시간사용: 50, 주간초기화: null }];
  await assert.rejects(
    () => api.GPT골라부르기(
      { prompt: 'test', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }) },
      { 읽기: 전원100, 부르기: async () => assert.fail('부르기 호출 안 됨'), API길: { 실패: false, 까닭: null }, API부르기: async () => { api불림++; return {}; } },
    ),
    /Pro 구독 전용이라 무료 API 크레딧을 쓰지 않/,
  );
  assert.equal(api불림, 0, '아스트라는 무료 API 폴백 금지');

  // 6b) 준비 --아스트라 봉인: Sol 응답 거부, Pro 전 계정 한도 생략 거부, Astra 응답 통과
  const r = 임시저장소(t, { 'a.js': 'a=1\n' });
  r.쓰기('a.js', 'a=2\n');
  const a = await api.준비하기({ 이름: 'astra-core', 폴더: path.join(r.뿌리, 'astra-core'), 저장소: r.저장소, 종류: '백엔드', 작성자: '네온', 바탕: r.바탕, 아스트라: true });
  assert.equal(a.목록.정책.아스트라, true);
  await api.Claude보내기(a.폴더, a.목록, { call: 답하기() });
  await api.아르곤보내기(a.폴더, a.목록, { call: 답하기(), 몫: 몫충분 });

  // Sol 모델로 응답이 들어오면 검수확인 거절
  await api.GPT보내기(a.폴더, a.목록, { call: 답하기([], { selectedModel: 'gpt-6.2-sol-max · 본 계정(~/.codex)', 모델확인: 'cli-banner', 모델배너: 'model: gpt-6.2-sol\nreasoning effort: max' }), 몫: 몫충분 });
  assert.match(api.검수확인(a.폴더).사유.join(' / '), /아스트라\(xhigh 이상\)가 아니다|아스트라 모델\(xhigh 이상\) 응답이 아니다/);

  // Pro 전원 100% 한도 생략 문장이 들어와도 아스트라 필수 묶음은 생략 통과 불가
  await api.GPT보내기(a.폴더, a.목록, { 다시: true, 몫: async () => null, call: async () => { throw Object.assign(new Error(증명.GPT한도생략문장), { invocationStarted: false, 몫: { 앞: null, 뒤: null } }); } });
  const 확인한도 = api.검수확인(a.폴더);
  assert.equal(확인한도.통과, false);
  assert.match(확인한도.사유.join(' / '), /아스트라 필수 검수는 Pro 한도 소진 시 생략으로 통과하지 않는다/);
  const 집계한도 = api.집계하기(a.목록, api.결과들읽기(a.폴더, a.목록, '아르곤'), api.지적표읽기(a.폴더), api.결과들읽기(a.폴더, a.목록, 'GPT'), api.결과들읽기(a.폴더, a.목록, 'Claude'), []);
  assert.equal(집계한도.배포조건충족, false);
  assert.equal(집계한도.검수자별.find(x => x.이름 === 'GPT').생략, false);

  // Astra 모델로 P1 지적을 받고 고쳐 다시 검수 → 정책.아스트라 자동 승계 검증
  await api.GPT보내기(a.폴더, a.목록, { 다시: true, call: 답하기([지적하나('a.js:1', '아스트라 설계 P1')], { selectedModel: 'gpt-6.3-astra-xhigh · 본 계정(~/.codex)' }), 몫: 몫충분 });
  const G번호 = api.지적표읽기(a.폴더).지적.find(x => x.출처 === 'GPT').번호;
  api.지적표고치기(a.폴더, s => api.처리하기(s, [`${G번호}=반영`]));
  r.쓰기('a.js', 'a=3\n');

  const 다시 = await api.다시하기({ 이름: 'astra-core-r2', 폴더: path.join(r.뿌리, 'astra-core-r2'), 앞: a.폴더 });
  assert.equal(다시.목록.정책.아스트라, true, '다시 검수 고리에도 정책.아스트라 자동 승계');
  // 다시 검수에서도 Sol 응답 · 한도 생략 모두 차단
  await api.GPT보내기(다시.폴더, 다시.목록, { call: 다시답하기({ selectedModel: 'gpt-6.2-sol-max · 본 계정(~/.codex)', 모델확인: 'cli-banner', 모델배너: 'model: gpt-6.2-sol\nreasoning effort: max' }), 몫: 몫충분 });
  assert.match(api.검수확인(다시.폴더).사유.join(' / '), /아스트라\(xhigh 이상\)가 아니다|아스트라 모델\(xhigh 이상\) 응답이 아니다/);
  await api.GPT보내기(다시.폴더, 다시.목록, { 다시: true, 몫: async () => null, call: async () => { throw Object.assign(new Error(증명.GPT한도생략문장), { invocationStarted: false, 몫: { 앞: null, 뒤: null } }); } });
  assert.match(api.검수확인(다시.폴더).사유.join(' / '), /아스트라 필수 다시 검수는 Pro 한도 소진 시 생략으로 통과하지 않는다/);
  // Astra 모델 응답으로 깔끔히 통과
  await api.GPT보내기(다시.폴더, 다시.목록, { 다시: true, call: 다시답하기({ selectedModel: 'gpt-6.3-astra-xhigh · 본 계정(~/.codex)' }), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(다시.폴더).사유, []);
});

test('7) CLI --검수자 카본 정규화 · 준비 --아스트라 화면 필수 GPT 확인', async t => {
  const api = await tool();
  const savedModel = process.env.SYNK_GPT_REVIEW_MODEL;
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  t.after(() => { if (savedModel === undefined) delete process.env.SYNK_GPT_REVIEW_MODEL; else process.env.SYNK_GPT_REVIEW_MODEL = savedModel; });
  const r = 임시저장소(t, { 'view.html': '<p>1</p>\n' });
  r.쓰기('view.html', '<p>2</p>\n');

  // 화면 --아스트라: GPT 아스트라 미실행이면 통과 불가
  const ui = await api.준비하기({ 이름: 'ui-astra', 폴더: path.join(r.뿌리, 'ui-astra'), 저장소: r.저장소, 종류: '화면', 작성자: '네온', 바탕: r.바탕, 아스트라: true });
  await api.아르곤보내기(ui.폴더, ui.목록, { call: 답하기(), 몫: 몫충분 });
  const proof = JSON.parse(fs.readFileSync(path.join(ui.폴더, '페이블자료.json'), 'utf8')).증명;
  api.페이블받기(ui.폴더, final답(proof));
  assert.match(api.검수확인(ui.폴더).사유.join(' / '), /아스트라 필수 GPT 검수 미완료/);
  await api.GPT보내기(ui.폴더, ui.목록, { call: 답하기([], { selectedModel: 'gpt-6.3-astra-xhigh · 본 계정(~/.codex)' }), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(ui.폴더).사유, []);

  // CLI 검수받기 --검수자 카본이 아르곤으로 정규화돼 네온 묶음을 수신한다
  const be = await api.준비하기({ 이름: 'cli-carbon', 폴더: path.join(r.뿌리, 'cli-carbon'), 저장소: r.저장소, 종류: '백엔드', 작성자: '네온', 바탕: r.바탕 });
  const b0 = be.목록.묶음[0];
  const 답파일 = path.join(r.뿌리, 'carbon-ans.json');
  fs.writeFileSync(답파일, JSON.stringify({
    findings: [],
    seen: b0.항목,
    coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] },
    endMarker: b0.표식,
  }));
  const p = spawnSync(process.execPath, [path.join(root, 'tools/검수묶음.mjs'), '검수받기', be.폴더, 답파일, '--검수자', '카본', '--묶음', 'A'], { encoding: 'utf8', windowsHide: true });
  assert.equal(p.status, 0, p.stderr);
  assert.ok(fs.existsSync(path.join(be.폴더, '아르곤-A.json')));
});

test('8) 사후 교차 검수 회귀: 아스트라 환경변수 폴백·selectedModel 누락·검수받기 차단·집계 불일치·GD4 무독 닫힘 차단·카본 화면 아스트라 강제', async t => {
  const api = await tool();
  const 증명 = await proofMod();
  const saved = process.env.SYNK_GPT_REVIEW_MODEL;
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  t.after(() => { if (saved === undefined) delete process.env.SYNK_GPT_REVIEW_MODEL; else process.env.SYNK_GPT_REVIEW_MODEL = saved; });

  // 8a) GD5: SYNK_GPT_REVIEW_MODEL=gpt-6.3-astra 환경변수만 있고 설정 인자가 비어도 GPT골라부르기 · GPT_API부르기 모두 무료 API 폴백 차단
  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6.3-astra';
  let api불림 = 0;
  const 전원100 = async () => [{ 이름: null, home: null, 응답: true, 요금제: 'pro', 주간사용: 100, 다섯시간사용: 50, 주간초기화: null }];
  await assert.rejects(
    () => api.GPT골라부르기({ prompt: 'p', schema: api.답꼴 }, { 읽기: 전원100, 부르기: async () => assert.fail('안 부름'), API길: { 실패: false, 까닭: null }, API부르기: async () => { api불림++; return {}; } }),
    /Pro 구독 전용/,
  );
  assert.equal(api불림, 0);
  await assert.rejects(() => api.GPT_API부르기({ prompt: 'p', schema: api.답꼴 }), /Pro 구독 전용/);

  // 8b) 2026-12-12: SYNK_GPT_REVIEW_MODEL=gpt-6.3-astra만 두고 수준 미지정 GPT보내기는 일상(high)으로, --아스트라는 xhigh로 호출
  const r = 임시저장소(t, { 'a.js': 'a=1\n', 'ui.html': '<p>1</p>\n' });
  r.쓰기('a.js', 'a=2\n'); r.쓰기('ui.html', '<p>2</p>\n');
  const envB = await api.준비하기({ 이름: 'env-astra-effort', 폴더: path.join(r.뿌리, 'env-astra-effort'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 바탕: r.바탕 });
  let 받은추론 = null;
  await api.GPT보내기(envB.폴더, envB.목록, { call: async a => { 받은추론 = a.thinking; return 답하기([], { selectedModel: 'gpt-6.3-astra-high · 본 계정' })(a); }, 몫: 몫충분 });
  assert.equal(받은추론, 'high');
  await api.GPT보내기(envB.폴더, envB.목록, { 다시: true, 아스트라: true, call: async a => { 받은추론 = a.thinking; return 답하기([], { selectedModel: 'gpt-6.3-astra-xhigh · 본 계정' })(a); }, 몫: 몫충분 });
  assert.equal(받은추론, 'xhigh');
  delete process.env.SYNK_GPT_REVIEW_MODEL;

  // 8c) GD6/GD7/GPT-C #4: selectedModel 누락 거절 · 검수받기 GPT 거절 · 디스크 Sol 위조 시 집계하기에서도 배포조건충족 false
  const ast = await api.준비하기({ 이름: 'astra-strict', 폴더: path.join(r.뿌리, 'astra-strict'), 저장소: r.저장소, 종류: '백엔드', 작성자: '네온', 바탕: r.바탕, 아스트라: true });
  await api.Claude보내기(ast.폴더, ast.목록, { call: 답하기() });
  await api.아르곤보내기(ast.폴더, ast.목록, { call: 답하기(), 몫: 몫충분 });
  await api.GPT보내기(ast.폴더, ast.목록, { call: 답하기([]), 몫: 몫충분 });
  assert.match(api.검수확인(ast.폴더).사유.join(' / '), /CLI 출력에서 실제 모델·추론이 확인되지 않았다|아스트라 모델\(xhigh 이상\) 응답이 아니다/, 'selectedModel·모델확인 미반환은 아스트라로 인정하지 않는다');
  assert.throws(() => api.검수받기(ast.폴더, 'GPT', 'A', '{}'), /외부 검수받기로 덮어쓸 수 없다/);
  // 디스크에 Sol 응답 상태 '읽음' 위조 시 집계하기도 차단
  const fA = path.join(ast.폴더, 'GPT-A.json');
  const fakeSol = JSON.parse(fs.readFileSync(fA, 'utf8'));
  fakeSol.상태 = '읽음'; fakeSol.모델 = 'gpt-6.2-sol-max · 본 계정';
  fs.writeFileSync(fA, JSON.stringify(fakeSol));
  const 집계위조 = api.집계하기(ast.목록, api.결과들읽기(ast.폴더, ast.목록, '아르곤'), api.지적표읽기(ast.폴더), api.결과들읽기(ast.폴더, ast.목록, 'GPT'), api.결과들읽기(ast.폴더, ast.목록, 'Claude'), []);
  assert.equal(집계위조.배포조건충족, false, 'Sol 위조 응답은 집계에서도 차단');

  // 8d) GD3/CD4/D1: 카본 직접 작성 화면 + --아스트라 + --페이블생략에서 GPT 한도 시 Fable 답이 있어도 통과 불가
  const cbUiAst = await api.준비하기({ 이름: 'cb-ui-ast-skip', 폴더: path.join(r.뿌리, 'cb-ui-ast-skip'), 저장소: r.저장소, 종류: '화면', 작성자: '카본', 바탕: r.바탕, 페이블생략: '오타', 아스트라: true });
  await api.GPT보내기(cbUiAst.폴더, cbUiAst.목록, { 몫: async () => null, call: async () => { throw Object.assign(new Error(증명.GPT한도생략문장), { invocationStarted: false, 몫: { 앞: null, 뒤: null } }); } });
  const proofCb = JSON.parse(fs.readFileSync(path.join(cbUiAst.폴더, '페이블자료.json'), 'utf8')).증명;
  api.페이블받기(cbUiAst.폴더, final답(proofCb));
  assert.equal(api.검수확인(cbUiAst.폴더).통과, false, '아스트라 필수 카본 화면은 Fable 답이 있어도 아스트라 완료 전 통과 불가');

  // 8e) GD4: 판 10 네온 백엔드에서 GPT 단독 P1 다시 검수 시 GPT 한도만으로 무독 자동 닫힘 불가 · Claude가 읽고 targets 확인 시 닫힘
  const r2 = 임시저장소(t, { 'a.js': 'a=1\n' }); r2.쓰기('a.js', 'a=2\n');
  const ne = await api.준비하기({ 이름: 'neon-gpt-p1', 폴더: path.join(r2.뿌리, 'neon-gpt-p1'), 저장소: r2.저장소, 종류: '백엔드', 작성자: '네온', 정책판: 10, 바탕: r2.바탕 });
  await api.GPT보내기(ne.폴더, ne.목록, { call: 답하기([지적하나('a.js:1', 'GPT P1')]), 몫: 몫충분 });
  await api.Claude보내기(ne.폴더, ne.목록, { call: 답하기() });
  await api.아르곤보내기(ne.폴더, ne.목록, { call: 답하기(), 몫: 몫충분 });
  const gId = api.지적표읽기(ne.폴더).지적.find(x => x.출처 === 'GPT').번호;
  api.지적표고치기(ne.폴더, s => api.처리하기(s, [`${gId}=반영`]));
  r2.쓰기('a.js', 'a=3\n');
  const neR2 = await api.다시하기({ 이름: 'neon-gpt-p1-r2', 폴더: path.join(r2.뿌리, 'neon-gpt-p1-r2'), 앞: ne.폴더 });
  assert.deepEqual(neR2.목록.검수자들, ['GPT']);
  await api.GPT보내기(neR2.폴더, neR2.목록, { 몫: async () => null, call: async () => { throw Object.assign(new Error(증명.GPT한도생략문장), { invocationStarted: false, 몫: { 앞: null, 뒤: null } }); } });
  const 확인무독 = api.검수확인(neR2.폴더);
  assert.equal(확인무독.통과, false, '네온 백엔드 GPT 단독 다시 검수는 GPT 한도 생략만으로 무독 통과 불가');
  assert.ok(확인무독.사유.some(s => s.includes(api.검수자없음사유)), 확인무독.사유.join(' / '));
  await api.Claude보내기(neR2.폴더, neR2.목록, { call: 다시답하기({ resolved: true }) });
  assert.deepEqual(api.검수확인(neR2.폴더).사유, [], 'Claude가 고친 diff와 targets를 검증하면 닫힌다');
});

test('9) 2차 교차 검수 회귀: 다시검수자들 아스트라 강제(CB1/GC1) · 단일모드 거부(CB4) · 확인시각(GC5/CC2/GC13) · API크레딧 차단(GC2) · 비봉인 Sol 미보존(GC4) · 막힘말(CC1/GC14) · 집계/페이블(GC12/GC15)', async t => {
  const api = await tool();
  const 증명 = await proofMod();
  const saved = process.env.SYNK_GPT_REVIEW_MODEL;
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  t.after(() => { if (saved === undefined) delete process.env.SYNK_GPT_REVIEW_MODEL; else process.env.SYNK_GPT_REVIEW_MODEL = saved; });

  // 9a) CB1/GB1/GC1: 다시검수자들 — 아스트라 봉인이면 카본 화면 빈 대상·네온 백엔드 Claude 단독 P1 모두 GPT 포함
  const 카본화면아스트라 = 증명.정책만들기({ 종류: '화면', 작성자: '카본', 아스트라: true }, []);
  assert.deepEqual(증명.다시검수자들(카본화면아스트라, []), ['GPT', 'Fable']);
  const 네온백엔드아스트라 = 증명.정책만들기({ 종류: '백엔드', 작성자: '네온', 아스트라: true }, []);
  assert.deepEqual(증명.다시검수자들(네온백엔드아스트라, [{ 출처: 'Claude' }]), ['GPT', 'Claude']);

  // 9b) CB4/GB6: ARGON한도생략증거 — 단일지정·단일모드·타 도구('codex')·도구 누락은 모두 거절
  const now = new Date().toISOString();
  const 단일기반 = { 종류: '한도', 도구: 'agy', 원문: 증명.ARGON한도생략문장, 자동점검: true, 계정점검: { 등록수: 1, 계정들: [{ 이름: '기본', 응답: true, 주간: 0, 다섯시간: 0 }], 확인때: now } };
  assert.equal(증명.ARGON한도생략증거(단일기반), true);
  assert.equal(증명.ARGON한도생략증거({ ...단일기반, 도구: 'codex' }), false, '도구 !== agy 거절(GB6)');
  assert.equal(증명.ARGON한도생략증거({ ...단일기반, 도구: '' }), false, '도구 누락 거절(GB6)');
  assert.equal(증명.ARGON한도생략증거({ ...단일기반, 계정점검: { ...단일기반.계정점검, 단일지정: true } }), false);
  assert.equal(증명.ARGON한도생략증거({ ...단일기반, 계정점검: { ...단일기반.계정점검, 단일모드: true } }), false);

  // 9c) GB3/GC5/CC2/GC13: 확인때 만료·미래·보낸때 누락은 검수확인·집계 모두 거절, 긴 호출 뒤(보낸때+초) 정상 확인때는 허용
  const r = 임시저장소(t, { 'a.js': 'a=1\n', 'ui.html': '<p>1</p>\n' });
  r.쓰기('a.js', 'a=2\n'); r.쓰기('ui.html', '<p>2</p>\n');
  const ne = await api.준비하기({ 이름: 'argon-time-check', 폴더: path.join(r.뿌리, 'argon-time-check'), 저장소: r.저장소, 종류: '백엔드', 작성자: '네온', 정책판: 10, 바탕: r.바탕 });
  await api.GPT보내기(ne.폴더, ne.목록, { call: 답하기(), 몫: 몫충분 });
  await api.Claude보내기(ne.폴더, ne.목록, { call: 답하기() });
  const 전원0 = async () => ({ 등록수: 2, 계정들: [{ 이름: '기본', 응답: true, 주간: 0, 다섯시간: 0 }, { 이름: 'u2', 응답: true, 주간: 0, 다섯시간: 0 }], 확인때: new Date().toISOString() });
  await api.아르곤보내기(ne.폴더, ne.목록, { call: async () => { throw new Error('RESOURCE_EXHAUSTED'); }, 몫: 몫충분, 전체몫읽기: 전원0 });
  const 아파일 = path.join(ne.폴더, '아르곤-A.json');
  const 원본아 = JSON.parse(fs.readFileSync(아파일, 'utf8'));
  const 오래된 = new Date(Date.parse(원본아.보낸때) - 24 * 3600_000).toISOString();
  const 미래 = new Date(Date.parse(원본아.보낸때) + 2 * 3600_000).toISOString();
  // 하루 전 확인때 → 확인·집계 모두 거절
  const 만료본 = { ...원본아, 계정점검: { ...원본아.계정점검, 확인때: 오래된 }, 차단증거: { ...원본아.차단증거, 계정점검: { ...원본아.차단증거.계정점검, 확인때: 오래된 } } };
  fs.writeFileSync(아파일, JSON.stringify(만료본));
  assert.equal(api.검수확인(ne.폴더).통과, false, '하루 전 확인때 거절');
  assert.equal(api.집계하기(ne.목록, api.결과들읽기(ne.폴더, ne.목록, '아르곤'), api.지적표읽기(ne.폴더), api.결과들읽기(ne.폴더, ne.목록, 'GPT'), api.결과들읽기(ne.폴더, ne.목록, 'Claude'), []).배포조건충족, false, '집계에서도 만료 확인때 거절');
  // 미래 확인때 → 거절
  const 미래본 = { ...원본아, 계정점검: { ...원본아.계정점검, 확인때: 미래 }, 차단증거: { ...원본아.차단증거, 계정점검: { ...원본아.차단증거.계정점검, 확인때: 미래 } } };
  fs.writeFileSync(아파일, JSON.stringify(미래본));
  assert.equal(api.검수확인(ne.폴더).통과, false, '미래 확인때 거절');
  // 보낸때 누락 → 거절(GC5)
  const 무보낸때 = { ...원본아, 보낸때: '' };
  fs.writeFileSync(아파일, JSON.stringify(무보낸때));
  assert.equal(api.검수확인(ne.폴더).통과, false, '보낸때 누락 거절');
  assert.equal(api.집계하기(ne.목록, api.결과들읽기(ne.폴더, ne.목록, '아르곤'), api.지적표읽기(ne.폴더), api.결과들읽기(ne.폴더, ne.목록, 'GPT'), api.결과들읽기(ne.폴더, ne.목록, 'Claude'), []).배포조건충족, false, '집계에서도 보낸때 누락 거절');
  // 저장된 초(1200/86400)로 보낸때 ±30분 한도를 늘릴 수 없으며, 실제 ±30분 이내 확인때만 허용
  const 현재시각 = new Date().toISOString();
  const 오십분전 = new Date(Date.now() - 50 * 60_000).toISOString();
  const 초연장50분 = { ...원본아, 보낸때: 오십분전, 초: 1200, 계정점검: { ...원본아.계정점검, 확인때: 현재시각 }, 차단증거: { ...원본아.차단증거, 계정점검: { ...원본아.차단증거.계정점검, 확인때: 현재시각 } } };
  fs.writeFileSync(아파일, JSON.stringify(초연장50분));
  assert.equal(api.검수확인(ne.폴더).통과, false, '미검증 초=1200으로 50분 떨어진 확인때 통과 차단');
  assert.equal(api.집계하기(ne.목록, api.결과들읽기(ne.폴더, ne.목록, '아르곤'), api.지적표읽기(ne.폴더), api.결과들읽기(ne.폴더, ne.목록, 'GPT'), api.결과들읽기(ne.폴더, ne.목록, 'Claude'), []).배포조건충족, false, '집계에서도 초=1200 50분 연장 차단');
  const 미래24h = new Date(Date.now() + 24 * 3600_000).toISOString();
  const 초늘림미래 = { ...원본아, 보낸때: 현재시각, 초: 86400, 계정점검: { ...원본아.계정점검, 확인때: 미래24h }, 차단증거: { ...원본아.차단증거, 계정점검: { ...원본아.차단증거.계정점검, 확인때: 미래24h } } };
  fs.writeFileSync(아파일, JSON.stringify(초늘림미래));
  assert.equal(api.검수확인(ne.폴더).통과, false, '저장된 초=86400으로 미래 24시간 뒤 확인때 통과 차단');
  assert.equal(api.집계하기(ne.목록, api.결과들읽기(ne.폴더, ne.목록, '아르곤'), api.지적표읽기(ne.폴더), api.결과들읽기(ne.폴더, ne.목록, 'GPT'), api.결과들읽기(ne.폴더, ne.목록, 'Claude'), []).배포조건충족, false, '집계에서도 초=86400 미래 확인때 차단');
  const 오분전 = new Date(Date.now() - 5 * 60_000).toISOString();
  const 정상오분 = { ...원본아, 보낸때: 오분전, 초: 3, 계정점검: { ...원본아.계정점검, 확인때: 현재시각 }, 차단증거: { ...원본아.차단증거, 계정점검: { ...원본아.차단증거.계정점검, 확인때: 현재시각 } } };
  fs.writeFileSync(아파일, JSON.stringify(정상오분));
  assert.deepEqual(api.검수확인(ne.폴더).사유, [], '보낸때 ±30분 이내 확인때 허용');
  // GB7: 보낸때=현재에서 4분 뒤는 허용, 6분 뒤(30분 제한 안이지만 현재+5분 초과)는 확인·집계 모두 거절
  const 사분뒤 = new Date(Date.now() + 4 * 60_000).toISOString();
  const 육분뒤 = new Date(Date.now() + 6 * 60_000).toISOString();
  const 허용4분 = { ...원본아, 보낸때: 현재시각, 초: 1, 계정점검: { ...원본아.계정점검, 확인때: 사분뒤 }, 차단증거: { ...원본아.차단증거, 계정점검: { ...원본아.차단증거.계정점검, 확인때: 사분뒤 } } };
  fs.writeFileSync(아파일, JSON.stringify(허용4분));
  assert.deepEqual(api.검수확인(ne.폴더).사유, [], '현재+4분 확인때는 허용(GB7)');
  const 거절6분 = { ...원본아, 보낸때: 현재시각, 초: 1, 계정점검: { ...원본아.계정점검, 확인때: 육분뒤 }, 차단증거: { ...원본아.차단증거, 계정점검: { ...원본아.차단증거.계정점검, 확인때: 육분뒤 } } };
  fs.writeFileSync(아파일, JSON.stringify(거절6분));
  assert.equal(api.검수확인(ne.폴더).통과, false, '현재+6분 미래 확인때 검수확인 거절(GB7)');
  assert.equal(api.집계하기(ne.목록, api.결과들읽기(ne.폴더, ne.목록, '아르곤'), api.지적표읽기(ne.폴더), api.결과들읽기(ne.폴더, ne.목록, 'GPT'), api.결과들읽기(ne.폴더, ne.목록, 'Claude'), []).배포조건충족, false, '현재+6분 미래 확인때 집계 거절(GB7)');

  // 9d) GC2: 아스트라 봉인 묶음에 API 크레딧 경로 응답은 검수확인·집계 모두 거절
  const ast = await api.준비하기({ 이름: 'astra-no-api', 폴더: path.join(r.뿌리, 'astra-no-api'), 저장소: r.저장소, 종류: '백엔드', 작성자: '네온', 바탕: r.바탕, 아스트라: true });
  await api.Claude보내기(ast.폴더, ast.목록, { call: 답하기() });
  await api.아르곤보내기(ast.폴더, ast.목록, { call: 답하기(), 몫: 몫충분 });
  await api.GPT보내기(ast.폴더, ast.목록, { call: async a => ({ ...(await 답하기([], { selectedModel: 'gpt-6.3-astra-xhigh · API 크레딧' })(a)), API크레딧: { 조직: 'fake-org', 어림USD: 1.5, 정산: true } }), 몫: 몫충분 });
  assert.match(api.검수확인(ast.폴더).사유.join(' / '), /API 크레딧 응답을 허용하지 않는다/);
  // 디스크에 상태 '읽음'으로 위조해도 확인·집계 모두 차단
  const gA = path.join(ast.폴더, 'GPT-A.json');
  const forged = JSON.parse(fs.readFileSync(gA, 'utf8'));
  forged.상태 = '읽음';
  fs.writeFileSync(gA, JSON.stringify(forged));
  assert.equal(api.검수확인(ast.폴더).통과, false, '아스트라 API 크레딧 위조 응답 확인 차단');
  assert.equal(api.집계하기(ast.목록, api.결과들읽기(ast.폴더, ast.목록, '아르곤'), api.지적표읽기(ast.폴더), api.결과들읽기(ast.폴더, ast.목록, 'GPT'), api.결과들읽기(ast.폴더, ast.목록, 'Claude'), []).배포조건충족, false, '아스트라 API 크레딧 위조 응답 집계 차단');

  // 9e) GC4/Q13/P1#4: 비봉인 일반 묶음에서 일상(gpt-6.3-astra · high) 읽음 뒤 --아스트라 --다시 실패·Sol 강등 응답 시 앞 원문·P1 지적 보존 및 실패들 증가
  // (2026-12-12 GA2: 일상 정본이 6.3 아스트라라 일상 묶음의 Sol 응답은 이제 저장 전에 막힌다 — 앞 답은 일상 정본 응답으로 둔다)
  const norm = await api.준비하기({ 이름: 'sol-then-astra', 폴더: path.join(r.뿌리, 'sol-then-astra'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 바탕: r.바탕 });
  await api.GPT보내기(norm.폴더, norm.목록, { call: 답하기([지적하나('a.js:1', 'Sol 지적')], { selectedModel: 'gpt-6.3-astra-high · 본 계정', 모델확인: 'cli-banner', 모델배너: 'model: gpt-6.3-astra\nreasoning effort: high' }), 몫: 몫충분 });
  const 앞실패수 = api.결과들읽기(norm.폴더, norm.목록, 'GPT')[0].실패들?.length || 0;
  await api.GPT보내기(norm.폴더, norm.목록, { 다시: true, 아스트라: true, call: async () => { throw new Error('GPT login 필요 — not logged in'); }, 몫: 몫충분 });
  const 보존된Sol = api.결과들읽기(norm.폴더, norm.목록, 'GPT')[0];
  assert.equal(보존된Sol.상태, '읽음', '비봉인 묶음의 앞 Sol 원문과 지적표 정합성을 보존한다');
  assert.equal(보존된Sol.실패들?.length, 앞실패수 + 1, '실패들 증가분으로 재시도 실패를 복사·직렬화 안전하게 추적한다');
  assert.equal(보존된Sol.실패들[0].상태, '막힘');
  assert.ok(보존된Sol.원문);
  // 비봉인 묶음에 --아스트라로 보냈는데 Sol 강등 빈 지적 답이 오면 저장 전 실패 처리해 기존 Sol P1 지적을 지우지 않는다
  await api.GPT보내기(norm.폴더, norm.목록, { 아스트라: true, call: 답하기([], { selectedModel: 'gpt-6.2-sol-max · 본 계정', 모델확인: 'cli-banner', 모델배너: 'model: gpt-6.2-sol\nreasoning effort: max' }), 몫: 몫충분 });
  const 강등뒤Sol = api.결과들읽기(norm.폴더, norm.목록, 'GPT')[0];
  assert.equal(강등뒤Sol.실패들?.length, 앞실패수 + 2);
  assert.equal(api.지적표읽기(norm.폴더).지적.filter(x => x.출처 === 'GPT').length, 1, '강등 응답이 기존 Sol P1 지적을 지우지 못한다');

  // 9i) Q11/Fable A1/r3 P1#1: 단일 허용 검증(아스트라응답위반사유) — 모델확인 누락·배너 원문 누락·위조 API·위조 배너·미지 태그 전부 거절
  assert.equal(api.묶음상태들(ast.폴더, ast.목록, 'GPT')[0].상태, '아스트라 API 위반');
  let 재호출됨 = 0;
  await api.GPT보내기(ast.폴더, ast.목록, { call: async a => { 재호출됨++; return 답하기([], { selectedModel: 'gpt-6.3-astra-xhigh · 본 계정(~/.codex)', 모델확인: 'cli-banner', 모델배너: 'model: gpt-6.3-astra\nreasoning effort: xhigh' })(a); }, 몫: 몫충분 });
  assert.equal(재호출됨, 1, 'API 크레딧 위조 답은 --다시 없이도 건너뛰지 않는다');
  assert.equal(api.묶음상태들(ast.폴더, ast.목록, 'GPT')[0].상태, '읽음');
  assert.ok(api.아스트라응답위반사유({ 모델: 'gpt-6.3-astra-xhigh', 수준: 'xhigh' }), '모델확인 칸 자체가 없으면 거절');
  assert.ok(api.아스트라응답위반사유({ 모델: 'gpt-6.3-astra-xhigh', 수준: 'xhigh', 모델확인: 'cli-banner' }), 'cli-banner인데 모델배너 원문이 없으면 거절');
  assert.ok(api.아스트라응답위반사유({ 모델: 'gpt-6.3-astra-xhigh', 수준: 'xhigh', 모델확인: 'cli-banner', 모델배너: 'model: gpt-6.2-sol\nreasoning effort: max' }), '저장된 배너 원문과 불일치 시 거절');
  assert.ok(api.아스트라응답위반사유({ 모델: 'gpt-6.3-astra-xhigh', 수준: 'xhigh', 모델확인: 'unknown-tag' }), '허용 목록 밖 모델확인 값 거절');

  // 9j) Q12/GB8/GC2/GC10: 아스트라 GPT부르기 실프로세스 모의 — 실제 argv(-m·model_reasoning_effort) 대조, stdout JSON 위조 무시, 프롬프트 배너·tokens used 오염 차단
  const fakeCodex = path.join(r.뿌리, 'fake-codex-astra.mjs');
  fs.writeFileSync(fakeCodex, `import fs from 'node:fs';
const args = process.argv.slice(2);
const outIdx = args.indexOf('-o');
const mIdx = args.indexOf('-m');
const gotModel = mIdx >= 0 ? args[mIdx + 1] : '';
const effArg = args.find(a => a.startsWith('model_reasoning_effort='));
const gotEff = effArg ? effArg.replace(/^model_reasoning_effort=["']?|["']?$/g, '') : '';
const mode = process.env.FAKE_ASTRA_MODE || 'ok';
if (args.includes('--json')) { process.stderr.write('ERROR: astra must not pass --json\\n'); process.exit(2); }
if (mode === 'ok') {
  if (!gotModel || !gotEff) { process.stderr.write('ERROR: missing -m or effort\\n'); process.exit(3); }
  process.stderr.write('Reading prompt from stdin...\\nOpenAI Codex v0.172.0\\n--------\\nworkdir: /tmp\\nmodel: ' + gotModel + '\\nreasoning effort: ' + gotEff + '\\n--------\\nuser\\nmodel: gpt-6.2-sol\\ntokens used\\n17\\n' + 'x'.repeat(1200) + '\\ncodex\\n{"findings":[]}\\ntokens used\\n1,234\\n');
} else if (mode === 'cli-0177' || mode === 'cli-0177-old-astra') {
  const 보고 = mode === 'cli-0177' ? gotModel : 'gpt-6.2-astra';
  process.stderr.write(['Reading prompt from stdin...',
    'WARNING: This thread is configured to ask a human for approval when needed,',
    'WARNING: but codex exec runs without a human to answer.',
    'WARNING: Approval requests will be declined automatically.',
    'WARNING: Change the approval policy to silence this message.',
    'OpenAI Codex v0.177.3', '--------', 'workdir: /tmp', 'model: ' + 보고, 'provider: openai', 'approval: on-request', 'sandbox: read-only',
    'reasoning effort: ' + gotEff, 'reasoning summaries: none', '--------', 'user', 'p', 'codex', '{"findings":[]}', 'tokens used', '2,345', ''].join('\\n'));
} else if (mode === 'ga1-two-banners') {
  process.stderr.write(['WARNING: a', 'WARNING: b', 'WARNING: c', 'WARNING: d',
    'OpenAI Codex v0.177.3', '--------', 'workdir: /tmp', 'model: gpt-6.2-astra', 'provider: openai', 'approval: on-request', 'reasoning effort: xhigh', '--------',
    'OpenAI Codex v0.177.3', '--------', 'model: ' + gotModel, 'reasoning effort: ' + gotEff, '--------',
    'user', 'p', 'codex', '{"findings":[]}', 'tokens used', '100', ''].join('\\n'));
} else if (mode === 'ga2-dup-effort' || mode === 'ga2-dup-model') {
  const 줄들 = mode === 'ga2-dup-effort' ? ['model: ' + gotModel, 'reasoning effort: ' + gotEff, 'reasoning effort: persistent'] : ['model: ' + gotModel, 'model: gpt-6.2-sol', 'reasoning effort: ' + gotEff];
  process.stderr.write(['OpenAI Codex v0.177.3', '--------', ...줄들, '--------', 'user', 'p', 'codex', '{"findings":[]}', 'tokens used', '100', ''].join('\\n'));
} else if (mode === 'ga2-dup-later') {
  process.stderr.write(['OpenAI Codex v0.177.3', '--------', 'model: ' + gotModel, 'reasoning effort: ' + gotEff, '--------', 'user', 'p',
    'OpenAI Codex v0.177.3', '--------', 'model: ' + gotModel, 'reasoning effort: ' + gotEff, 'reasoning effort: low', '--------', 'codex', '{"findings":[]}', 'tokens used', '100', ''].join('\\n'));
} else if (mode === 'ga1-unclosed-then-old') {
  process.stderr.write(['OpenAI Codex v0.177.3', '--------', 'model: ' + gotModel, 'reasoning effort: ' + gotEff,
    'OpenAI Codex v0.177.3', '--------', 'model: gpt-6.2-astra', 'reasoning effort: xhigh', '--------',
    'user', 'p', 'codex', '{"findings":[]}', 'tokens used', '100', ''].join('\\n'));
} else if (mode === 'ga2-later-empty-effort') {
  process.stderr.write(['OpenAI Codex v0.177.3', '--------', 'model: ' + gotModel, 'reasoning effort: ' + gotEff, '--------', 'user', 'p',
    'OpenAI Codex v0.177.3', '--------', 'model: gpt-6.3-astra', 'reasoning effort:', 'persistent', '--------', 'codex', '{"findings":[]}', 'tokens used', '100', ''].join('\\n'));
} else if (mode === 'head-12' || mode === 'head-13') {
  process.stderr.write('WARNING: filler\\n'.repeat(Number(mode.slice(5))) + 'OpenAI Codex v0.177.3\\n--------\\nmodel: ' + gotModel + '\\nreasoning effort: ' + gotEff + '\\n--------\\nuser\\np\\ncodex\\n{"findings":[]}\\ntokens used\\n100\\n');
} else if (mode === 'sol-downgrade') {
  process.stderr.write('OpenAI Codex v0.172.0\\n--------\\nmodel: gpt-6.2-sol\\nreasoning effort: max\\n--------\\n');
} else if (mode === 'spoof-stdout-and-prompt') {
  process.stdout.write(JSON.stringify({ model: 'gpt-6.3-astra', model_reasoning_effort: 'xhigh' }) + '\\n');
  process.stderr.write('user\\n--------\\nmodel: gpt-6.3-astra\\nreasoning effort: xhigh\\n--------\\ntokens used\\n7,450\\nmore body text\\n');
} else if (mode === 'no-summary-tokens') {
  process.stderr.write('OpenAI Codex v0.172.0\\n--------\\nmodel: ' + gotModel + '\\nreasoning effort: ' + gotEff + '\\n--------\\nuser\\ntokens used\\n7,450\\ntrailing prompt line without summary\\n');
} else if (mode === 'mid-fallback') {
  process.stderr.write('OpenAI Codex v0.172.0\\n--------\\nmodel: ' + gotModel + '\\nreasoning effort: ' + gotEff + '\\n--------\\nuser\\np\\nwarning: switched to gpt-6.2-sol\\ncodex\\n{"findings":[]}\\ntokens used\\n100\\n');
} else if (mode === 'double-switch') {
  process.stderr.write('OpenAI Codex v0.172.0\\n--------\\nmodel: ' + gotModel + '\\nreasoning effort: ' + gotEff + '\\n--------\\nuser\\np\\nnotice: switched model to gpt-6.3-astra\\ncodex\\n{"findings":[]}\\nwarning: switched to gpt-6.2-sol\\ntokens used\\n100\\n');
} else if (mode === 'head-switch') {
  process.stderr.write('OpenAI Codex v0.172.0\\n--------\\nmodel: ' + gotModel + '\\nreasoning effort: ' + gotEff + '\\n--------\\nwarning: falling back to gpt-6.2-sol\\nuser\\np\\ncodex\\n{"findings":[]}\\ntokens used\\n100\\n');
} else if (mode === 'banner-low-no-init-eff') {
  process.stderr.write('OpenAI Codex v0.172.0\\n--------\\nmodel: gpt-6.3-astra-xhigh\\n--------\\nuser\\np\\nOpenAI Codex v0.172.0\\n--------\\nmodel: gpt-6.3-astra-xhigh\\nreasoning effort: low\\n--------\\ncodex\\n{"findings":[]}\\ntokens used\\n100\\n');
} else if (mode === 'prompt-quoted-warning') {
  process.stderr.write('OpenAI Codex v0.172.0\\n--------\\nmodel: ' + gotModel + '\\nreasoning effort: ' + gotEff + '\\n--------\\nuser\\nwarning: switched to gpt-6.2-sol\\n(echo trimmed)\\ncodex\\n{"findings":[]}\\ntokens used\\n100\\n');
} else if (mode === 'truncated-echo-real-fallback') {
  process.stderr.write('OpenAI Codex v0.172.0\\n--------\\nmodel: ' + gotModel + '\\nreasoning effort: ' + gotEff + '\\n--------\\nuser\\nheader\\n(echo trimmed)\\nwarning: switched to gpt-6.2-sol\\ncodex\\n{"findings":[]}\\ntokens used\\n100\\n');
} else if (mode === 'prompt-codex-prefix') {
  process.stderr.write('OpenAI Codex v0.172.0\\n--------\\nmodel: ' + gotModel + '\\nreasoning effort: ' + gotEff + '\\n--------\\nuser\\ncodex: switched to gpt-6.2-sol\\n(echo trimmed)\\ncodex\\n{"findings":[]}\\ntokens used\\n100\\n');
}
fs.writeFileSync(args[outIdx + 1], JSON.stringify({ findings: [], seen: ['D01'], coverage: { reviewed: 'all', limitations: '', complete: true, missing: [] }, endMarker: 'END_X' }));
`);
  const savedBin = process.env.CODEX_BIN;
  const savedMode = process.env.FAKE_ASTRA_MODE;
  try {
    process.env.CODEX_BIN = fakeCodex;
    process.env.FAKE_ASTRA_MODE = 'ok';
    const okRes = await api.GPT부르기({ prompt: 'model: fake', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 });
    assert.equal(okRes.모델확인, 'cli-banner');
    assert.match(okRes.selectedModel, /^gpt-6\.3-astra-xhigh/);
    assert.equal(okRes.usage?.total_tokens, 1234);

    // 2026-12-12: codex-cli 0.177.3은 머리표 앞에 WARNING 네 줄을 붙인다
    process.env.FAKE_ASTRA_MODE = 'cli-0177';
    for (const 수준 of [null, 'max', 'ultra']) {
      const 새판 = await api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(수준, { 아스트라: true }), timeoutMs: 30_000 });
      const 추론 = 수준 || 'xhigh';
      assert.equal(새판.모델확인, 'cli-banner');
      assert.ok(새판.selectedModel.startsWith(`gpt-6.3-astra-${추론} · `), 새판.selectedModel);
      assert.equal(새판.수준, 추론);
      assert.equal(새판.usage?.total_tokens, 2345);
      assert.match(새판.모델배너, /^model: gpt-6\.3-astra$/m);
      assert.equal(api.아스트라응답위반사유({ ...새판, 모델: 새판.selectedModel }), null, 'WARNING 머리말 뒤 실기 배너는 봉인 검사를 통과한다');
    }
    const 지속 = await api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정('persistent', { 아스트라: true }), timeoutMs: 30_000 });
    assert.ok(api.아스트라응답위반사유({ ...지속, 모델: 지속.selectedModel }), 'persistent 배너는 봉인 검사에서 거절');

    // 머리표 앞 12줄까지 읽고, 넘으면 모델 미보고 오류에 단서를 붙인다
    process.env.FAKE_ASTRA_MODE = 'head-12';
    assert.equal((await api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 })).모델확인, 'cli-banner');
    process.env.FAKE_ASTRA_MODE = 'head-13';
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }), /보고하지 않았다.*머리표 앞 경고 줄이 허용치\(12줄\)를 넘었을 수 있다/);

    // GA1: 경고 4줄 + 본문 5줄짜리 6.2 배너(8줄) + 6.3 배너 + 6.3 배너면 탐욕 반복이 두 번째 배너를 고르던 틈 — 첫 배너(6.2)를 머리표로 잡아 후속 6.3 배너와의 전환으로 거절한다
    process.env.FAKE_ASTRA_MODE = 'ga1-two-banners';
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }), /모델 전환이 감지되었다\(시작: gpt-6\.2-astra, 후속: gpt-6\.3-astra\)/, '첫 6.2 배너를 건너뛰지 않는다(GA1)');
    // GA2: 한 배너 안의 reasoning effort · model 중복은 시작 · 후속 배너 모두 실행 시점에 거절한다
    process.env.FAKE_ASTRA_MODE = 'ga2-dup-effort';
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }), /시작 배너가 모순이다\(배너에 reasoning effort 필드가 중복되었다\)/, 'xhigh + persistent 중복 배너 거절(GA2)');
    process.env.FAKE_ASTRA_MODE = 'ga2-dup-model';
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }), /시작 배너가 모순이다\(배너에 model 필드가 중복되었다\)/, 'model 중복 배너 거절(GA2)');
    process.env.FAKE_ASTRA_MODE = 'ga2-dup-later';
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }), /후속 배너가 모순이다/, '후속 배너의 중복 필드 거절(GA2)');
    // r2 GA1: 닫는 구분선 없는 6.3 시작 배너 바로 뒤에 6.2 배너가 이어 붙으면 첫 매치가 둘째 배너의 여는 구분선을 삼킨다 — 중첩·미종결로 거절
    process.env.FAKE_ASTRA_MODE = 'ga1-unclosed-then-old';
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }), /중첩되거나 닫히지 않은 OpenAI Codex 배너가 감지되었다/, '미종결 6.3 배너 뒤 6.2 배너 거절(r2 GA1)');
    // r2 GA2: 후속 배너의 reasoning effort 값이 비고 다음 줄로 밀리면(누락) 건너뛰지 않고 거절
    process.env.FAKE_ASTRA_MODE = 'ga2-later-empty-effort';
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }), /후속 배너의 모델·추론 필드가 누락되거나 중복되었다\(모델: gpt-6\.3-astra, 추론: 없음\)/, '후속 배너 빈 추론 거절(r2 GA2)');

    process.env.FAKE_ASTRA_MODE = 'cli-0177-old-astra';
    // GA2(r2): 시작 배너의 실제 모델이 정본이 아니면(옛 6.2 아스트라) 결과를 돌려주지 않고 GPT부르기에서 바로 거절한다
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }),
      /시작 배너의 실제 모델\(gpt-6\.2-astra\)이 정본 아스트라\(gpt-6\.3-astra\)가 아니다 — 아스트라 봉인 확인 불가/, '실제 응답이 옛 6.2 아스트라면 즉시 거절');

    process.env.FAKE_ASTRA_MODE = 'no-banner';
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }), /실제 응답 모델·추론 수준을 보고하지 않았다/);

    process.env.FAKE_ASTRA_MODE = 'spoof-stdout-and-prompt';
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }), /실제 응답 모델·추론 수준을 보고하지 않았다/, '비--json stdout JSON·프롬프트 인용 배너 위조 차단(GC2)');

    process.env.FAKE_ASTRA_MODE = 'no-summary-tokens';
    const noSum = await api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 });
    assert.equal(noSum.usage, null, '종료 요약 없는 프롬프트 tokens used 오인 차단(GC10)');

    process.env.FAKE_ASTRA_MODE = 'sol-downgrade';
    // GA2(r2): 배너에 Sol 강등이 찍히면 요청 모델로 채우거나 돌려주지 않고 GPT부르기에서 바로 거절한다
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }),
      /시작 배너의 실제 모델\(gpt-6\.2-sol\)이 정본 아스트라\(gpt-6\.3-astra\)가 아니다 — 아스트라 봉인 확인 불가/, '배너 Sol 강등 즉시 거절');

    process.env.FAKE_ASTRA_MODE = 'mid-fallback';
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }), /모델 전환 알림이 감지되었다/, '실행 중(user~codex 사이) Sol 전환 알림 차단(Q13)');

    process.env.FAKE_ASTRA_MODE = 'double-switch';
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }), /모델 전환 알림이 감지되었다/, '앞선 Astra 알림 뒤의 Sol 강등 알림 차단(r3 GA1/A3)');

    process.env.FAKE_ASTRA_MODE = 'head-switch';
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }), /모델 전환 알림이 감지되었다/, '정상 응답 + 머리앞 Sol 전환 알림 차단(r3 CA3)');

    process.env.FAKE_ASTRA_MODE = 'banner-low-no-init-eff';
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }), /후속 배너의 추론 수준 변경/, '시작 보고추론 없을 때 후속 배너 low 차단(r3 CA3)');

    process.env.FAKE_ASTRA_MODE = 'prompt-quoted-warning';
    const quotedRes = await api.GPT부르기({ prompt: 'warning: switched to gpt-6.2-sol\n(unmatched echo)', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 });
    assert.equal(quotedRes.모델확인, 'cli-banner', '에코 불일치 시 프롬프트 안의 경고 예문 오탐 방지(r3 GA7/CA5)');

    process.env.FAKE_ASTRA_MODE = 'truncated-echo-real-fallback';
    await assert.rejects(() => api.GPT부르기({ prompt: 'header\n...\n  warning: switched to gpt-6.2-sol\nwarning: switched to gpt-6.2-sol', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 }), /모델 전환 알림이 감지되었다/, '축약 에코 미출력 뒷부분·들여쓰기 경고 문구가 있어도 실제 Sol 전환 경고 차단(r5 A1/GA8)');

    process.env.FAKE_ASTRA_MODE = 'prompt-codex-prefix';
    const codexPrefixRes = await api.GPT부르기({ prompt: 'codex: switched to gpt-6.2-sol\n(unmatched)', schema: api.답꼴, 설정: api.GPT검수설정(null, { 아스트라: true }), timeoutMs: 30_000 });
    assert.equal(codexPrefixRes.모델확인, 'cli-banner', '앞머리 에코가 codex:로 시작해도 원문 앞머리와 일치하면 오탐하지 않는다(r5 A2)');
  } finally {
    if (savedBin === undefined) delete process.env.CODEX_BIN; else process.env.CODEX_BIN = savedBin;
    if (savedMode === undefined) delete process.env.FAKE_ASTRA_MODE; else process.env.FAKE_ASTRA_MODE = savedMode;
  }
  assert.ok(api.아스트라응답위반사유({ 모델: 'gpt-6.3-astra-xhigh', 수준: 'xhigh', 모델확인: 'cli-event' }), 'cli-event인데 모델사건 원문 누락 시 거절(GC2)');
  // cli-args만 적힌 아스트라 결과는 검수확인·집계 모두 거절
  const cliArgsRec = JSON.parse(fs.readFileSync(gA, 'utf8'));
  cliArgsRec.모델확인 = 'cli-args';
  fs.writeFileSync(gA, JSON.stringify(cliArgsRec));
  assert.equal(api.검수확인(ast.폴더).통과, false, 'cli-args 미확인 아스트라 결과는 검수확인 거절');
  assert.equal(api.집계하기(ast.목록, api.결과들읽기(ast.폴더, ast.목록, '아르곤'), api.지적표읽기(ast.폴더), api.결과들읽기(ast.폴더, ast.목록, 'GPT'), api.결과들읽기(ast.폴더, ast.목록, 'Claude'), []).배포조건충족, false, 'cli-args 미확인 아스트라 결과는 집계 거절');

  // 9f) CC1/GC14: 막힘말 — 아스트라 로그인 막힘과 네온 백엔드 카본 로그인 막힘은 Fable 대체를 안내하지 않는다
  const cbAstUi = await api.준비하기({ 이름: 'cb-ast-msg', 폴더: path.join(r.뿌리, 'cb-ast-msg'), 저장소: r.저장소, 종류: '화면', 작성자: '카본', 바탕: r.바탕, 아스트라: true });
  const gptLoginMsg = api.검수자들.GPT.막힘말(cbAstUi.목록, { 차단증거: { 종류: '로그인' } });
  assert.doesNotMatch(gptLoginMsg, /Fable\(페이블 .*\)로 대신/);
  assert.match(gptLoginMsg, /Fable · 카본으로 대신하지 않는다/);
  const argonLoginMsg = api.검수자들.아르곤.막힘말(ne.목록, { 차단증거: { 종류: '로그인' } });
  assert.doesNotMatch(argonLoginMsg, /Fable 검수로 대신하고/);
  assert.match(argonLoginMsg, /Fable · GPT · Claude로 대신하지 않는다/);

  // 9g) GC12/GC15: 카본 작성 화면 --페이블생략 GPT 전 계정 한도 시 집계도 Fable 요구 · 페이블쓰기가 GPT지적표.md 안내
  const cbUiSkip = await api.준비하기({ 이름: 'cb-ui-skip-gc12', 폴더: path.join(r.뿌리, 'cb-ui-skip-gc12'), 저장소: r.저장소, 종류: '화면', 작성자: '카본', 바탕: r.바탕, 페이블생략: '오타' });
  await api.GPT보내기(cbUiSkip.폴더, cbUiSkip.목록, { 몫: async () => null, call: async () => { throw Object.assign(new Error(증명.GPT한도생략문장), { invocationStarted: false, 몫: { 앞: null, 뒤: null } }); } });
  const 집계카본생략 = api.집계하기(cbUiSkip.목록, [], api.지적표읽기(cbUiSkip.폴더), api.결과들읽기(cbUiSkip.폴더, cbUiSkip.목록, 'GPT'), [], []);
  assert.equal(집계카본생략.배포조건충족, false, '카본 화면 --페이블생략에서 GPT 한도 시 Fable 없이 배포조건충족 불가');
  assert.equal(집계카본생략.검수자별.find(x => x.이름 === 'GPT').생략, false);
  const cbUiNormal = await api.준비하기({ 이름: 'cb-ui-fable-md', 폴더: path.join(r.뿌리, 'cb-ui-fable-md'), 저장소: r.저장소, 종류: '화면', 작성자: '카본', 바탕: r.바탕 });
  const fableMd = fs.readFileSync(path.join(cbUiNormal.폴더, 'fable.md'), 'utf8');
  assert.match(fableMd, /GPT지적표\.md/);
  assert.doesNotMatch(fableMd, /아르곤지적표\.md/);

  // 9h) Carbon C3: 카본 작성 화면(--페이블생략)에서 GPT P1 → 다시 검수 시 GPT 한도 생략이어도 Fable이 targets resolved: true 답하면 닫힘
  const cbUiC3 = await api.준비하기({ 이름: 'cb-ui-c3', 폴더: path.join(r.뿌리, 'cb-ui-c3'), 저장소: r.저장소, 종류: '화면', 작성자: '카본', 바탕: r.바탕, 페이블생략: '문구 수정' });
  await api.GPT보내기(cbUiC3.폴더, cbUiC3.목록, { call: 답하기([지적하나('ui.html:1', '카본 화면 GPT P1')]), 몫: 몫충분 });
  const gUiId = api.지적표읽기(cbUiC3.폴더).지적.find(x => x.출처 === 'GPT').번호;
  api.지적표고치기(cbUiC3.폴더, s => api.처리하기(s, [`${gUiId}=반영`]));
  r.쓰기('ui.html', '<p>3</p>\n');
  const cbUiR2 = await api.다시하기({ 이름: 'cb-ui-c3-r2', 폴더: path.join(r.뿌리, 'cb-ui-c3-r2'), 앞: cbUiC3.폴더 });
  assert.deepEqual(cbUiR2.목록.검수자들, ['GPT', 'Fable']);
  await api.GPT보내기(cbUiR2.폴더, cbUiR2.목록, { 몫: async () => null, call: async () => { throw Object.assign(new Error(증명.GPT한도생략문장), { invocationStarted: false, 몫: { 앞: null, 뒤: null } }); } });
  const bUi0 = cbUiR2.목록.묶음[0];
  api.검수받기(cbUiR2.폴더, 'Fable', 'A', JSON.stringify({ findings: [], seen: bUi0.항목, targets: [{ id: bUi0.대상[0], resolved: true, note: 'Fable 확인' }], coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] }, endMarker: bUi0.표식 }));
  assert.deepEqual(api.검수확인(cbUiR2.폴더).사유, [], '카본 화면 다시 검수에서 GPT 한도 생략 시 Fable targets 확인으로 닫힌다(C3)');
});

test('10) v10pass 사후 교차 검수 회귀: 비봉인 아스트라 무생략(C1)·환경 아스트라 검증(GC3)·사전수준(CC3)·실패미재전송(CC4)·부분응답 보존(GC1)·유령지적 정리(CC5)·시도기록(GC4/GC8)·로그인 대체 차단(CC1)', async t => {
  const api = await tool();
  const 증명 = await proofMod();
  const saved = process.env.SYNK_GPT_REVIEW_MODEL;
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  t.after(() => { if (saved === undefined) delete process.env.SYNK_GPT_REVIEW_MODEL; else process.env.SYNK_GPT_REVIEW_MODEL = saved; });

  const r = 임시저장소(t, { 'a.js': 'a=1\n', 'b.js': 'b=1\n' });
  r.쓰기('a.js', 'a=2\n'); r.쓰기('b.js', 'b=2\n');

  // 10a) C1/CC2: 비봉인 묶음에 --아스트라로 보내 전 Pro 100% 막히면 한도생략증거(GPT생략)가 되지 않는다
  const unsealed = await api.준비하기({ 이름: 'unsealed-ast-quota', 폴더: path.join(r.뿌리, 'unsealed-ast-quota'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 바탕: r.바탕 });
  const 전원100 = async () => [{ 이름: null, home: null, 응답: true, 요금제: 'pro', 주간사용: 100, 다섯시간사용: 50, 주간초기화: null }];
  await api.GPT보내기(unsealed.폴더, unsealed.목록, {
    아스트라: true,
    몫: async () => null,
    call: a => api.GPT골라부르기(a, { 읽기: 전원100, 부르기: async () => assert.fail('안 부름'), API길: null }),
  });
  const unsealedRec = api.결과들읽기(unsealed.폴더, unsealed.목록, 'GPT')[0];
  assert.equal(unsealedRec.상태, '실패', '비봉인 아스트라 Pro 한도는 막힘이 아니라 실패로 기록한다(Q2)');
  assert.equal(증명.한도생략증거(unsealedRec.차단증거), false, '비봉인 아스트라 Pro 한도는 한도생략증거로 치지 않는다(C1)');
  assert.equal(api.검수확인(unsealed.폴더).통과, false, '비봉인 아스트라 Pro 한도만으로 무검수 통과 불가(C1)');
  // Q2: 비봉인 묶음에서 아스트라 Pro 한도 뒤 카본이 읽어도(그리고 옛 저장본에 상태 '막힘' + 차단증거가 남아 있어도) 카본 대체 통과 불가
  await api.아르곤보내기(unsealed.폴더, unsealed.목록, { call: 답하기(), 몫: 몫충분 });
  assert.equal(api.검수확인(unsealed.폴더).통과, false, '비봉인 아스트라 Pro 한도는 카본 대체로 통과하지 않는다(Q2)');
  assert.equal(api.집계하기(unsealed.목록, api.결과들읽기(unsealed.폴더, unsealed.목록, '아르곤'), api.지적표읽기(unsealed.폴더), api.결과들읽기(unsealed.폴더, unsealed.목록, 'GPT'), [], []).배포조건충족, false, '집계에서도 비봉인 아스트라 Pro 한도 카본 대체 차단(Q2)');
  const legacyAstraFile = path.join(unsealed.폴더, 'GPT-A.json');
  const legacyAstra = JSON.parse(fs.readFileSync(legacyAstraFile, 'utf8'));
  legacyAstra.상태 = '막힘';
  legacyAstra.차단증거 = { 종류: '한도', 도구: 'codex', 원문: legacyAstra.오류 };
  fs.writeFileSync(legacyAstraFile, JSON.stringify(legacyAstra));
  assert.equal(api.검수확인(unsealed.폴더).통과, false, '옛 저장본 아스트라 Pro 한도 막힘 기록도 카본 대체 차단(Q2)');
  assert.equal(api.집계하기(unsealed.목록, api.결과들읽기(unsealed.폴더, unsealed.목록, '아르곤'), api.지적표읽기(unsealed.폴더), api.결과들읽기(unsealed.폴더, unsealed.목록, 'GPT'), [], []).배포조건충족, false, '집계에서도 옛 저장본 아스트라 Pro 한도 막힘 차단(Q2)');

  // 10b) GC3/CC3/GC9/Q14(2026-12-12 갱신): 환경변수 정본 아스트라만으로는 일상(high)으로 정상 호출하고,
  //      --아스트라 봉인 요청은 비봉인 묶음에서도 사전 수준 검사 + 저장 전·판정·집계 아스트라 응답 검증을 적용한다
  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6.3-astra';
  const envDaily = await api.준비하기({ 이름: 'env-ast-daily', 폴더: path.join(r.뿌리, 'env-ast-daily'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 바탕: r.바탕 });
  let 일상호출 = 0;
  await api.GPT보내기(envDaily.폴더, envDaily.목록, { 수준: 'high', call: async a => { 일상호출++; assert.equal(a.thinking, 'high'); return 답하기([], { selectedModel: 'gpt-6.3-astra-high · 본 계정' })(a); }, 몫: 몫충분 });
  assert.equal(일상호출, 1, '환경변수 정본 아스트라의 일상 high는 봉인 검사 없이 호출된다');
  assert.equal(api.결과들읽기(envDaily.폴더, envDaily.목록, 'GPT')[0].상태, '읽음');
  assert.equal(api.묶음상태들(envDaily.폴더, envDaily.목록, 'GPT')[0].상태, '읽음', '일상 gpt-6.3-astra · high 답은 아스트라 불일치로 보지 않는다');
  const envAst = await api.준비하기({ 이름: 'env-ast-gc3', 폴더: path.join(r.뿌리, 'env-ast-gc3'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 바탕: r.바탕 });
  await assert.rejects(() => api.GPT보내기(envAst.폴더, envAst.목록, { 아스트라: true, 수준: 'high', call: async () => assert.fail('호출 전 차단'), 몫: 몫충분 }), /추론 xhigh 이상만 허용/);
  await api.GPT보내기(envAst.폴더, envAst.목록, { 아스트라: true, call: 답하기([], { selectedModel: 'gpt-6.2-sol-high · 본 계정', 모델확인: 'cli-banner', 모델배너: 'model: gpt-6.2-sol\nreasoning effort: high' }), 몫: 몫충분 });
  assert.equal(api.결과들읽기(envAst.폴더, envAst.목록, 'GPT')[0].상태, '실패', '--아스트라 봉인 요청 시 Sol 응답은 실패로 저장(GC3)');
  assert.equal(api.검수확인(envAst.폴더).통과, false, '--아스트라 Sol 강등 실패 기록은 검수확인에서도 통과하지 않는다(Q14)');
  const envAstFile = path.join(envAst.폴더, 'GPT-A.json');
  const envAstRaw = JSON.parse(fs.readFileSync(envAstFile, 'utf8'));
  fs.writeFileSync(envAstFile, JSON.stringify({ ...envAstRaw, 상태: '읽음' }));
  assert.equal(api.묶음상태들(envAst.폴더, envAst.목록, 'GPT')[0].상태, '아스트라 불일치', '--아스트라 Sol 위조는 묶음상태에서도 아스트라 불일치(Q14)');
  assert.equal(api.집계하기(envAst.목록, [], api.지적표읽기(envAst.폴더), api.결과들읽기(envAst.폴더, envAst.목록, 'GPT'), [], []).배포조건충족, false, '--아스트라 Sol 위조는 집계에서도 차단(Q14)');
  fs.writeFileSync(envAstFile, JSON.stringify(envAstRaw));
  delete process.env.SYNK_GPT_REVIEW_MODEL;

  // 10c) CC4: 아스트라 실패 묶음은 --다시/--묶음 없이 자동 재전송하지 않는다
  let 재호출수 = 0;
  await api.GPT보내기(envAst.폴더, envAst.목록, { 아스트라: true, call: async () => { 재호출수++; return {}; }, 몫: 몫충분 });
  assert.equal(재호출수, 0, '실패 상태 앞 결과는 --다시·--묶음 없이 자동 재전송하지 않는다(CC4)');

  // 10d) GC1/GC4/C3: 기존 '읽음' 답이 있을 때 '--다시'가 '덜 읽음'(부분 응답)을 반환하면 기존 읽음 원문·P1 지적을 보존하고 시도기록 실패로 보고
  const p1Keep = await api.준비하기({ 이름: 'keep-full-read', 폴더: path.join(r.뿌리, 'keep-full-read'), 저장소: r.저장소, 종류: '백엔드', 작성자: '네온', 바탕: r.바탕 });
  await api.GPT보내기(p1Keep.폴더, p1Keep.목록, { call: 답하기([지적하나('a.js:1', '보존 P1')]), 몫: 몫충분 });
  const 시도1 = [];
  await api.GPT보내기(p1Keep.폴더, p1Keep.목록, {
    다시: true,
    몫: 몫충분,
    시도기록: 시도1,
    call: async ({ prompt }) => {
      const 표식 = /자료 끝 표식: (END_OF_REVIEW_\S+)/.exec(prompt)[1];
      return { text: JSON.stringify({ findings: [], seen: ['D01-partial'], coverage: { reviewed: '일부', limitations: '', complete: true, missing: [] }, endMarker: 표식 }), selectedModel: 'gpt-6.2-sol-max · 본 계정', invocationStarted: true };
    },
  });
  const 보존결과 = api.결과들읽기(p1Keep.폴더, p1Keep.목록, 'GPT')[0];
  assert.equal(보존결과.상태, '읽음', '덜 읽음 재시도가 앞선 읽음 원문을 덮지 못한다(GC1)');
  assert.equal(보존결과.실패들?.length, 1, '덜 읽음 재시도는 실패들에 기록된다(GC1)');
  assert.ok(typeof 보존결과.실패들[0].원문 === 'string' && 보존결과.실패들[0].원문.includes('D01-partial'), '부분 응답 재시도 원문이 실패들에 보존된다(Q12)');
  assert.deepEqual(보존결과.실패들[0].답?.seen, ['D01-partial'], '부분 응답 재시도 파싱 답이 실패들에 보존된다(Q12)');
  assert.equal(api.지적표읽기(p1Keep.폴더).지적.filter(x => x.출처 === 'GPT').length, 1, '기존 P1 지적이 빈 목록으로 지워지지 않는다(GC1)');
  assert.deepEqual(시도1.map(x => ({ 묶음: x.묶음, 실패: x.실패, 보존됨: x.보존됨 })), [{ 묶음: 'A', 실패: true, 보존됨: true }], '시도기록이 보존된 재시도 실패를 명시적으로 반환한다(GC4/C3/GC8)');
  // Q13/GE6: cli-event는 정확한 소문자 공식 사건(프로토타입 키·대문자·충돌 수준 모두 거절)만 허용
  assert.ok(api.아스트라응답위반사유({ 모델: 'gpt-6.3-astra-xhigh', 수준: 'xhigh', 모델확인: 'cli-event', 모델사건: JSON.stringify({ model: 'gpt-6.3-astra', model_reasoning_effort: 'xhigh' }) }), '공식 type 없는 cli-event 거절(Q13)');
  assert.ok(api.아스트라응답위반사유({ 모델: 'gpt-6.3-astra-xhigh', 수준: 'xhigh', 모델확인: 'cli-event', 모델사건: JSON.stringify({ type: 'turn.unknown', model: 'gpt-6.3-astra', model_reasoning_effort: 'xhigh' }) }), '미정의 사건 type 거절(GE6)');
  assert.ok(api.아스트라응답위반사유({ 모델: 'gpt-6.3-astra-xhigh', 수준: 'xhigh', 모델확인: 'cli-event', 모델사건: JSON.stringify({ type: 'TURN.COMPLETED', model: 'gpt-6.3-astra', model_reasoning_effort: 'xhigh' }) }), '대문자 변형 사건 type 거절(Q14)');
  assert.ok(api.아스트라응답위반사유({ 모델: 'gpt-6.3-astra-xhigh', 수준: 'xhigh', 모델확인: 'cli-event', 모델사건: JSON.stringify({ type: ' turn.completed ', model: 'gpt-6.3-astra', model_reasoning_effort: 'xhigh' }) }), '공백 포함 사건 type 거절(r3 GA18)');
  assert.ok(api.아스트라응답위반사유({ 모델: 'gpt-6.3-astra-xhigh', 수준: 'xhigh', 모델확인: 'cli-event', 모델사건: JSON.stringify({ type: 'constructor', model: 'gpt-6.3-astra', model_reasoning_effort: 'xhigh' }) }), '프로토타입 키 constructor 거절(TypeError 없음)');
  assert.ok(api.아스트라응답위반사유({ 모델: 'gpt-6.3-astra-xhigh', 수준: 'xhigh', 모델확인: 'cli-event', 모델사건: JSON.stringify({ type: 'turn.completed', model_reasoning_effort: 'xhigh', turn: { model: 'gpt-6.3-astra', model_reasoning_effort: 'low' } }) }), '최상위 xhigh와 중첩 turn.low 충돌 거절(Q14)');
  assert.ok(api.아스트라응답위반사유({ 모델: 'gpt-6.3-astra-xhigh', 수준: 'xhigh', 모델확인: 'cli-event', 모델사건: JSON.stringify({ type: 'turn.completed', model_reasoning_effort: 'xhigh', turn: { model: 'gpt-6.3-astra' } }) }), '서로 다른 위치의 모델·추론 결합 거절(r3 GA13)');
  assert.equal(api.아스트라응답위반사유({ 모델: 'gpt-6.3-astra-xhigh', 수준: 'xhigh', 모델확인: 'cli-event', 모델사건: JSON.stringify({ type: 'session.configured', model: 'gpt-6.3-astra', model_reasoning_effort: 'xhigh' }) }), null, '공식 type 포함 cli-event 허용(Q13)');
  assert.equal(api.아스트라응답위반사유({ 모델: 'gpt-6.3-astra-xhigh', 수준: 'xhigh', 모델확인: 'cli-event', 모델사건: JSON.stringify({ type: 'turn.completed', turn: { model: 'gpt-6.3-astra', reasoning_effort: 'xhigh' } }) }), null, '같은 중첩 객체 한 쌍 cli-event 허용');
  // GE2: 읽음 → 다시(덜 읽음) → 다시(읽음) 순으로 덮어써도 앞선 실패들 이력이 유지된다
  await api.GPT보내기(p1Keep.폴더, p1Keep.목록, { 다시: true, call: 답하기([]), 몫: 몫충분 });
  const 덮은결과 = api.결과들읽기(p1Keep.폴더, p1Keep.목록, 'GPT')[0];
  assert.equal(덮은결과.상태, '읽음');
  assert.equal(덮은결과.실패들?.length, 1, '대표 결과 교체 후에도 앞선 실패들 이력을 승계한다(GE2)');
  // E2: 아스트라 Pro 한도로 실패한 묶음은 --다시 없이 재실행해도 건너뛰지 않고 재전송된다
  const astRetry = await api.준비하기({ 이름: 'ast-quota-retry', 폴더: path.join(r.뿌리, 'ast-quota-retry'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 바탕: r.바탕, 아스트라: true });
  await api.GPT보내기(astRetry.폴더, astRetry.목록, { 몫: async () => null, call: a => api.GPT골라부르기(a, { 읽기: 전원100, 부르기: async () => assert.fail('안 부름'), API길: null }) });
  assert.equal(api.결과들읽기(astRetry.폴더, astRetry.목록, 'GPT')[0].상태, '실패');
  let 한도뒤재전송 = 0;
  await api.GPT보내기(astRetry.폴더, astRetry.목록, { call: async a => { 한도뒤재전송++; return 답하기([], { selectedModel: 'gpt-6.3-astra-xhigh · 본 계정(~/.codex)' })(a); }, 몫: 몫충분 });
  assert.equal(한도뒤재전송, 1, '아스트라 Pro 한도 실패 묶음은 한도 복구 뒤 --다시 없이 재전송된다(E2)');
  // GE3/E1: 카본 작성 화면 --페이블생략에서 GPT 단일 계정 한도만 있으면 Fable 답이 있어도 통과 불가
  const cbSingleQuota = await api.준비하기({ 이름: 'cb-ui-single-quota', 폴더: path.join(r.뿌리, 'cb-ui-single-quota'), 저장소: r.저장소, 종류: '화면', 작성자: '카본', 바탕: r.바탕, 페이블생략: '문구 수정' });
  await api.GPT보내기(cbSingleQuota.폴더, cbSingleQuota.목록, { call: async () => { throw new Error('GPT 한도(quota) — hit your usage limit on account 1'); }, 몫: 몫충분 });
  const proofSq = JSON.parse(fs.readFileSync(path.join(cbSingleQuota.폴더, '페이블자료.json'), 'utf8')).증명;
  api.페이블받기(cbSingleQuota.폴더, final답(proofSq));
  assert.equal(api.검수확인(cbSingleQuota.폴더).통과, false, '카본 화면 페이블생략에서 GPT 단일 계정 한도는 Fable 대체 통과 불가(GE3/E1)');
  assert.equal(api.집계하기(cbSingleQuota.목록, [], api.지적표읽기(cbSingleQuota.폴더), api.결과들읽기(cbSingleQuota.폴더, cbSingleQuota.목록, 'GPT'), [], []).배포조건충족, false, '집계에서도 단일 계정 한도 차단(GE3/E1)');
  // r3 GA6/CA4: 판 9 구판 Gemini 화면 --페이블생략에서도 GPT 단일 계정 한도는 Fable 대체로 통과하지 못한다
  const legGemSingleQuota = await api.준비하기({ 이름: 'leg-gem-ui-single-quota', 폴더: path.join(r.뿌리, 'leg-gem-ui-single-quota'), 저장소: r.저장소, 종류: '화면', 작성자: 'Gemini', 정책판: 9, 바탕: r.바탕, 페이블생략: '문구 수정' });
  await api.GPT보내기(legGemSingleQuota.폴더, legGemSingleQuota.목록, { call: async () => { throw new Error('GPT 한도(quota) — hit your usage limit on account 1'); }, 몫: 몫충분 });
  const proofLegSq = JSON.parse(fs.readFileSync(path.join(legGemSingleQuota.폴더, '페이블자료.json'), 'utf8')).증명;
  api.페이블받기(legGemSingleQuota.폴더, final답(proofLegSq));
  assert.equal(api.집계하기(legGemSingleQuota.목록, [], api.지적표읽기(legGemSingleQuota.폴더), api.결과들읽기(legGemSingleQuota.폴더, legGemSingleQuota.목록, 'GPT'), [], []).배포조건충족, false, '구판(판 9) Gemini 화면 페이블생략도 GPT 단일 계정 한도면 집계 미완료(r3 GA6/CA4)');
  // GE4: 단일 모드(SYNK_AGY_SINGLE_ACCOUNT=1)에서 등록목록 1개와 단일계정()이 다르면 전원 소진 증거를 만들지 않는다
  const savedSingle = process.env.SYNK_AGY_SINGLE_ACCOUNT;
  try {
    process.env.SYNK_AGY_SINGLE_ACCOUNT = '1';
    const 불일치Agy = { 계정들: () => [{ 이름: 'B', 집: '/tmp/b' }], 단일계정: () => ({ 이름: 'A', 집: '/tmp/a' }), 몫읽기: async () => ({ 주간: 0, 다섯시간: 0 }) };
    const 점검불일치 = await api.아르곤전체몫읽기({ agy: 불일치Agy });
    assert.equal(점검불일치.단일모드, true);
    assert.equal(api.아르곤전원한도인가(점검불일치), false, '단일계정과 유일 등록계정이 다르면 전원 소진 증거 거절(GE4)');
  } finally {
    if (savedSingle === undefined) delete process.env.SYNK_AGY_SINGLE_ACCOUNT; else process.env.SYNK_AGY_SINGLE_ACCOUNT = savedSingle;
  }

  // 10e) CC5: 봉인 아스트라 묶음의 무효 Sol 앞 답을 재시도 실패로 덮어쓸 때 지적표의 유령 지적도 함께 비운다
  const ghost = await api.준비하기({ 이름: 'ghost-clear', 폴더: path.join(r.뿌리, 'ghost-clear'), 저장소: r.저장소, 종류: '백엔드', 작성자: '네온', 바탕: r.바탕, 아스트라: true });
  // 디스크에 Sol 읽음 + 지적표 유령 지적 주입
  const gA = path.join(ghost.폴더, 'GPT-A.json');
  const b0 = ghost.목록.묶음[0];
  const fakeSolAns = { findings: [지적하나('a.js:1', '유령 Sol 지적')], seen: b0.항목, coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] }, endMarker: b0.표식 };
  fs.writeFileSync(gA, JSON.stringify({ 묶음: 'A', 입력sha256: b0.sha256, 표식: b0.표식, 상태: '읽음', 수준: 'max', 모델: 'gpt-6.2-sol-max', 모델확인: 'cli-banner', 모델배너: 'model: gpt-6.2-sol\nreasoning effort: max', 원문: JSON.stringify(fakeSolAns), 답: fakeSolAns }));
  api.지적표고치기(ghost.폴더, 표 => { 표.지적.push({ 번호: 'GA1', 출처: 'GPT', 묶음: 'A', 등급: 'P1', 위치: 'a.js:1', 인용: 'a=2', 문제: '유령 Sol 지적', 방향: '고침', 처리: null, 이유: '' }); });
  await api.GPT보내기(ghost.폴더, ghost.목록, { 다시: true, call: async () => { throw new Error('network error'); }, 몫: 몫충분 });
  assert.equal(api.지적표읽기(ghost.폴더).지적.filter(x => x.출처 === 'GPT').length, 0, '폐기된 앞 답의 유령 지적이 지적표에서 비워진다(CC5)');

  // 10f) CC1: Claude 작성 백엔드 + --아스트라 봉인에서 GPT 로그인 막힘 + 카본 읽음으로도 통과 불가
  const clAst = await api.준비하기({ 이름: 'cl-ast-login', 폴더: path.join(r.뿌리, 'cl-ast-login'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 바탕: r.바탕, 아스트라: true });
  await api.GPT보내기(clAst.폴더, clAst.목록, { call: async () => { throw new Error('GPT login 필요 — not logged in'); }, 몫: 몫충분 });
  await api.아르곤보내기(clAst.폴더, clAst.목록, { call: 답하기(), 몫: 몫충분 });
  assert.equal(api.검수확인(clAst.폴더).통과, false, '아스트라 봉인 백엔드는 GPT 로그인 막힘 시 카본으로 대체 통과 불가(CC1)');
  assert.match(api.검수확인(clAst.폴더).사유.join(' / '), /아스트라 필수 GPT 검수 미완료/);
});

test('11) 아스트라 r1 교차 검수 회귀: 저장본 배너 중복 필드(GA2) · 구 6.2 아스트라 응답·처리 이력 보존(GA3) · 아스트라 표시 누락 저장본(GA4)', async t => {
  const api = await tool();
  const 증명 = await proofMod();
  const saved = process.env.SYNK_GPT_REVIEW_MODEL;
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  t.after(() => { if (saved === undefined) delete process.env.SYNK_GPT_REVIEW_MODEL; else process.env.SYNK_GPT_REVIEW_MODEL = saved; });
  const { 구아스트라봉인충족인가 } = gptModelMod();
  const r = 임시저장소(t, { 'a.js': 'a=1\n' });
  r.쓰기('a.js', 'a=2\n');
  const 전원100 = async () => [{ 이름: null, home: null, 응답: true, 요금제: 'pro', 주간사용: 100, 다섯시간사용: 50, 주간초기화: null }];
  const 집계 = 판 => api.집계하기(판.목록, api.결과들읽기(판.폴더, 판.목록, '아르곤'), api.지적표읽기(판.폴더), api.결과들읽기(판.폴더, 판.목록, 'GPT'), api.결과들읽기(판.폴더, 판.목록, 'Claude'), []);

  // GA2: 공용 배너 파서와 저장본 검사 — 한 배너 안의 model · reasoning effort 중복은 값과 상관없이 거절
  assert.deepEqual(api.공식CLI배너파싱('model: gpt-6.3-astra\nreasoning effort: xhigh'), { 모델: 'gpt-6.3-astra', 추론: 'xhigh', 충돌: false });
  assert.deepEqual(api.공식CLI배너파싱('model: gpt-6.3-astra\nreasoning effort: '), { 모델: 'gpt-6.3-astra', 추론: null, 충돌: false }, '빈 값 하나는 누락');
  assert.equal(api.공식CLI배너파싱('model: gpt-6.3-astra\nreasoning effort:\nreasoning effort: xhigh').충돌, true, '빈 값을 포함한 둘 이상은 충돌');
  assert.equal(api.공식CLI배너파싱('model: gpt-6.3-astra\nmodel: gpt-6.3-astra\nreasoning effort: xhigh').충돌, true, '같은 값의 model 중복도 충돌');
  const 저장 = 배너 => api.아스트라응답위반사유({ 모델: 'gpt-6.3-astra-xhigh · 본 계정(~/.codex)', 수준: 'xhigh', 모델확인: 'cli-banner', 모델배너: 배너 });
  assert.equal(저장('model: gpt-6.3-astra\nreasoning effort: xhigh'), null);
  assert.match(저장('model: gpt-6.3-astra\nreasoning effort: xhigh\nreasoning effort: persistent'), /배너 원문이 모순이다\(배너에 reasoning effort 필드가 중복되었다\)/);
  assert.match(저장('model: gpt-6.3-astra\nreasoning effort: xhigh\nmodel: gpt-6.2-sol'), /배너 원문이 모순이다\(배너에 model 필드가 중복되었다\)/);

  // GA3 바탕: 옛 아스트라 판별은 정본 문법 검사를 그대로 쓰고 정본·Sol·하향·persistent·후속 다른 모델은 거절한다
  for (const [모델, 수준] of [['gpt-6.2-astra', 'xhigh'], ['gpt-6.2-astra-xhigh · 본 계정(~/.codex)', 'xhigh'], ['gpt-6-astra-max', null]]) assert.equal(구아스트라봉인충족인가(모델, 수준), true, 모델);
  for (const [모델, 수준] of [['gpt-6.3-astra', 'xhigh'], ['gpt-6.2-sol', 'max'], ['gpt-6.2-astra', 'persistent'], ['gpt-6.2-astra', 'high'], ['gpt-6.2-astra (low)', 'xhigh'], ['gpt-6.2-astra · gpt-6.2-sol', 'xhigh'], ['gpt-6.2-astra', null]]) assert.equal(구아스트라봉인충족인가(모델, 수준), false, `${모델}/${수준}`);

  // GA3: 진행 중 봉인 묶음의 유효 6.2 아스트라 응답 + P1 처리 기록이 있을 때 6.3 재시도가 Pro 한도로 실패해도 원문·지적·처리 이력이 1바이트도 바뀌지 않는다
  const keep = await api.준비하기({ 이름: 'old-astra-keep', 폴더: path.join(r.뿌리, 'old-astra-keep'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 바탕: r.바탕, 아스트라: true });
  const kb = keep.목록.묶음[0];
  const kA = path.join(keep.폴더, 'GPT-A.json');
  const 옛답 = { findings: [지적하나('a.js:1', '옛 아스트라 P1')], seen: kb.항목, coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] }, endMarker: kb.표식 };
  fs.writeFileSync(kA, JSON.stringify({ 묶음: 'A', 입력sha256: kb.sha256, 표식: kb.표식, 상태: '읽음', 수준: 'xhigh', 모델: 'gpt-6.2-astra-xhigh · 본 계정(~/.codex)', 모델설정: { 모델: 'gpt-6.2-astra', 추론: 'xhigh', 아스트라: true }, 호출시작: true, 모델확인: 'cli-banner', 모델배너: 'workdir: /tmp\nmodel: gpt-6.2-astra\nreasoning effort: xhigh', 원문: JSON.stringify(옛답), 답: 옛답, 빠진항목: [], 표식맞음: true }));
  api.지적표고치기(keep.폴더, 표 => { api.검수자지적넣기(표, 'GPT', 'A', 옛답.findings); 표.지적[0].처리 = '반영'; 표.지적[0].이유 = '고침'; 표.지적[0].재확인 = { 묶음: 'r2', 닫힘: true }; 표.지적[0].승인 = { 누가: '유호님', 때: '2026-12-12' }; });
  const 앞원본 = JSON.parse(fs.readFileSync(kA, 'utf8'));
  const 앞지적표 = fs.readFileSync(path.join(keep.폴더, '지적표.json'), 'utf8');
  assert.ok(api.아스트라응답위반사유(앞원본), '옛 6.2 아스트라 응답은 정본 검사에서 위반이다');
  const 시도 = [];
  await api.GPT보내기(keep.폴더, keep.목록, { 몫: async () => null, 시도기록: 시도, call: a => api.GPT골라부르기(a, { 읽기: 전원100, 부르기: async () => assert.fail('안 부름'), API길: null }) });
  const 보존 = JSON.parse(fs.readFileSync(kA, 'utf8'));
  const { 실패들, ...보존본체 } = 보존;
  assert.deepEqual(보존본체, 앞원본, '6.2 응답 원문·답·배너가 그대로 남는다(GA3)');
  assert.equal(실패들?.length, 1, '이번 6.3 실패 시도만 실패들에 1건 덧붙는다(GA3)');
  assert.match(실패들[0].오류, /Pro 구독 전용/);
  assert.equal(fs.readFileSync(path.join(keep.폴더, '지적표.json'), 'utf8'), 앞지적표, '지적표의 P1 처리(반영 · 고침) · 재확인 · 승인 이력이 바이트 그대로 남는다(GA3)');
  assert.deepEqual(시도.map(x => ({ 보존됨: x.보존됨, 실패: x.실패 })), [{ 보존됨: true, 실패: true }]);
  await api.아르곤보내기(keep.폴더, keep.목록, { call: 답하기(), 몫: 몫충분 });
  assert.equal(api.묶음상태들(keep.폴더, keep.목록, 'GPT')[0].상태, '아스트라 불일치');
  assert.equal(api.검수확인(keep.폴더).통과, false, '보존한 6.2 응답으로는 검수확인을 통과하지 못한다(GA3)');
  assert.equal(집계(keep).배포조건충족, false, '보존한 6.2 응답으로는 집계도 배포 불가(GA3)');
  // 다음 실행은 --다시 없이 6.3을 다시 부르고, 성공하면 정상 통과한다
  let 재호출 = 0;
  await api.GPT보내기(keep.폴더, keep.목록, { call: async a => { 재호출++; return 답하기([], { selectedModel: 'gpt-6.3-astra-xhigh · 본 계정(~/.codex)' })(a); }, 몫: 몫충분 });
  assert.equal(재호출, 1, '보존된 6.2 묶음은 --다시 없이 6.3으로 다시 보낸다(GA3)');
  const 새 = api.결과들읽기(keep.폴더, keep.목록, 'GPT')[0];
  assert.equal(api.아스트라응답위반사유(새), null);
  assert.equal(새.실패들?.length, 1, '앞선 실패 이력은 승계한다');
  assert.equal(api.묶음상태들(keep.폴더, keep.목록, 'GPT')[0].상태, '읽음');
  assert.deepEqual(api.검수확인(keep.폴더).사유, [], '6.3 성공 뒤 정상 통과(GA3)');
  assert.equal(api.검수확인(keep.폴더).통과, true);
  assert.equal(집계(keep).배포조건충족, true);

  // r2 GA3: 같은 6.2 응답 + P1 처리 이력 묶음(모델설정에 아스트라 표시 없음)에서 6.3 재시도가 부분 응답(덜 읽음)이면 덮지 않고 보존한다
  const part = await api.준비하기({ 이름: 'old-astra-partial', 폴더: path.join(r.뿌리, 'old-astra-partial'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 바탕: r.바탕, 아스트라: true });
  const pb = part.목록.묶음[0];
  const pA = path.join(part.폴더, 'GPT-A.json');
  const 옛답P = { ...옛답, seen: pb.항목, endMarker: pb.표식 };
  fs.writeFileSync(pA, JSON.stringify({ 묶음: 'A', 입력sha256: pb.sha256, 표식: pb.표식, 상태: '읽음', 수준: 'xhigh', 모델: 'gpt-6.2-astra-xhigh · 본 계정(~/.codex)', 모델설정: { 모델: 'gpt-6.2-astra', 추론: 'xhigh' }, 호출시작: true, 모델확인: 'cli-banner', 모델배너: 'workdir: /tmp\nmodel: gpt-6.2-astra\nreasoning effort: xhigh', 원문: JSON.stringify(옛답P), 답: 옛답P, 빠진항목: [], 표식맞음: true }));
  api.지적표고치기(part.폴더, 표 => { api.검수자지적넣기(표, 'GPT', 'A', 옛답P.findings); 표.지적[0].처리 = '반영'; 표.지적[0].이유 = '고침'; 표.지적[0].재확인 = { 묶음: 'r2', 닫힘: true }; });
  const 앞원본P = JSON.parse(fs.readFileSync(pA, 'utf8'));
  const 앞지적표P = fs.readFileSync(path.join(part.폴더, '지적표.json'), 'utf8');
  const 시도P = [];
  await api.GPT보내기(part.폴더, part.목록, { 몫: 몫충분, 시도기록: 시도P, call: async ({ prompt }) => {
    const 표식 = /자료 끝 표식: (END_OF_REVIEW_\S+)/.exec(prompt)[1];
    return { text: JSON.stringify({ findings: [], seen: ['D01-partial'], coverage: { reviewed: '일부', limitations: '', complete: true, missing: [] }, endMarker: 표식 }), selectedModel: 'gpt-6.3-astra-xhigh · 본 계정(~/.codex)', 모델확인: 'cli-banner', 모델배너: 'model: gpt-6.3-astra\nreasoning effort: xhigh', invocationStarted: true };
  } });
  const 보존P = JSON.parse(fs.readFileSync(pA, 'utf8'));
  const { 실패들: 실패들P, ...보존본체P } = 보존P;
  assert.deepEqual(보존본체P, 앞원본P, '6.3 부분 응답이 6.2 응답 원문·답을 덮지 못한다(r2 GA3)');
  assert.equal(실패들P?.length, 1, '6.3 부분 응답 시도만 실패들에 기록된다(r2 GA3)');
  assert.equal(실패들P[0].상태, '덜 읽음');
  assert.deepEqual(실패들P[0].답?.seen, ['D01-partial']);
  assert.equal(fs.readFileSync(path.join(part.폴더, '지적표.json'), 'utf8'), 앞지적표P, 'P1 처리 · 재확인 이력이 그대로 남는다(r2 GA3)');
  assert.deepEqual(시도P.map(x => ({ 보존됨: x.보존됨, 실패: x.실패 })), [{ 보존됨: true, 실패: true }]);

  // GA3 경계: 배너가 위조(모델 줄 중복)이거나 API 크레딧인 옛 아스트라 응답은 보존하지 않고 기존처럼 덮고 지적을 비운다
  for (const [이름, 덧] of [['old-astra-dup', { 모델배너: 'model: gpt-6.2-astra\nmodel: gpt-6.3-astra\nreasoning effort: xhigh' }], ['old-astra-api', { API크레딧: { 조직: 'org-x' }, 검수자: 'GPT(API 크레딧 · org-x)' }], ['old-astra-nobanner', { 모델확인: 'cli-args', 모델배너: undefined }]]) {
    const g = await api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 바탕: r.바탕, 아스트라: true });
    const gb = g.목록.묶음[0];
    fs.writeFileSync(path.join(g.폴더, 'GPT-A.json'), JSON.stringify({ 묶음: 'A', 입력sha256: gb.sha256, 표식: gb.표식, 상태: '읽음', 수준: 'xhigh', 모델: 'gpt-6.2-astra-xhigh · 본 계정(~/.codex)', 모델확인: 'cli-banner', 모델배너: 'model: gpt-6.2-astra\nreasoning effort: xhigh', 원문: '{}', 답: { ...옛답, seen: gb.항목, endMarker: gb.표식 }, ...덧 }));
    api.지적표고치기(g.폴더, 표 => { api.검수자지적넣기(표, 'GPT', 'A', 옛답.findings); });
    await api.GPT보내기(g.폴더, g.목록, { call: async () => { throw new Error('network error'); }, 몫: 몫충분 });
    assert.equal(api.결과들읽기(g.폴더, g.목록, 'GPT')[0].상태, '실패', `${이름}: 보존하지 않고 실패로 덮는다`);
    assert.equal(api.지적표읽기(g.폴더).지적.filter(x => x.출처 === 'GPT').length, 0, `${이름}: 유령 지적을 비운다`);
  }

  // GA4: 비봉인 일상 묶음인데 모델설정이 옛 아스트라(아스트라 표시 누락)인 저장본 — 배너 누락 · API 크레딧 둘 다 아스트라 위반으로 거절
  const 일상 = await api.준비하기({ 이름: 'ga4-unsealed', 폴더: path.join(r.뿌리, 'ga4-unsealed'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 바탕: r.바탕 });
  // GA2(2026-12-12): 일상 정본(gpt-6.3-astra · high) 요청에 Sol 강등 응답이 오면 저장 전에 실패로 막는다
  await api.GPT보내기(일상.폴더, 일상.목록, { call: 답하기([], { selectedModel: 'gpt-6.2-sol-max · 본 계정(~/.codex)' }), 몫: 몫충분 });
  assert.equal(api.결과들읽기(일상.폴더, 일상.목록, 'GPT')[0].상태, '실패', '일상 아스트라 요청의 Sol 강등 응답 차단(GA2)');
  assert.equal(api.검수확인(일상.폴더).통과, false);
  await api.GPT보내기(일상.폴더, 일상.목록, { 다시: true, call: 답하기([], { selectedModel: 'gpt-6.3-astra-high · 본 계정(~/.codex)', 모델확인: 'cli-banner', 모델배너: 'model: gpt-6.3-astra\nreasoning effort: high' }), 몫: 몫충분 });
  await api.아르곤보내기(일상.폴더, 일상.목록, { call: 답하기(), 몫: 몫충분 });
  assert.equal(api.검수확인(일상.폴더).통과, true, '대조군: 정상 일상 gpt-6.3-astra · high 응답이면 통과');
  const uA = path.join(일상.폴더, 'GPT-A.json');
  const 정상 = JSON.parse(fs.readFileSync(uA, 'utf8'));
  for (const [뜻, 덧] of [['배너 누락', { 모델확인: 'cli-args' }], ['API 크레딧', { 모델확인: 'cli-args', API크레딧: { 조직: 'org-x' }, 검수자: 'GPT(API 크레딧 · org-x)' }]]) {
    fs.writeFileSync(uA, JSON.stringify({ ...정상, 모델: 'gpt-6.2-astra-xhigh · 본 계정(~/.codex)', 수준: 'xhigh', 모델설정: { 모델: 'gpt-6.2-astra', 추론: 'xhigh' }, 모델배너: undefined, ...덧 }));
    assert.notEqual(api.묶음상태들(일상.폴더, 일상.목록, 'GPT')[0].상태, '읽음', `${뜻}: 묶음상태 아스트라 위반(GA4)`);
    assert.equal(api.검수확인(일상.폴더).통과, false, `${뜻}: 검수확인 거절(GA4)`);
    assert.equal(집계(일상).배포조건충족, false, `${뜻}: 집계 거절(GA4)`);
  }
  // 모델설정 없이 응답 모델만 옛 아스트라여도 같은 검사를 탄다
  fs.writeFileSync(uA, JSON.stringify({ ...정상, 모델: 'gpt-6.2-astra-xhigh · 본 계정(~/.codex)', 수준: 'xhigh', 모델설정: undefined }));
  assert.equal(api.검수확인(일상.폴더).통과, false, '응답 모델만 옛 아스트라여도 거절(GA4)');
  void 증명;
});

test('12) all-astra63 배치1 GA5: GPT부르기에 옛·비정본 아스트라 설정을 직접 넘기면 codex를 띄우지 않고 바로 거절한다', async t => {
  const api = await tool();
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ga5-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 흔적 = path.join(방, 'codex-ran.txt');
  const 가짜 = path.join(방, 'fake-codex-ga5.mjs');
  fs.writeFileSync(가짜, `import fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(흔적)}, process.argv.slice(2).join(' '));\nprocess.exit(0);\n`);
  const savedBin = process.env.CODEX_BIN;
  process.env.CODEX_BIN = 가짜;
  t.after(() => { if (savedBin === undefined) delete process.env.CODEX_BIN; else process.env.CODEX_BIN = savedBin; });
  for (const 설정 of [{ 모델: 'gpt-6.2-astra', 추론: 'xhigh', 환경바꿈: false }, { 모델: 'gpt-6-astra', 추론: 'max', 환경바꿈: false }, { 모델: 'gpt-6.2-astra', 추론: 'xhigh', 환경바꿈: false, 아스트라: true }]) {
    await assert.rejects(() => api.GPT부르기({ prompt: 'p', schema: api.답꼴, 설정, timeoutMs: 30_000 }),
      e => /옛·비정본 아스트라 모델\(gpt-6(\.2)?-astra\)은 검수에 쓸 수 없다 — 정본 아스트라 모델은 gpt-6\.3-astra이다 — 어느 모델도 부르지 않았다/.test(e.message) && e.invocationStarted !== true, JSON.stringify(설정));
  }
  assert.equal(fs.existsSync(흔적), false, 'codex exec를 한 번도 띄우지 않았다');
});
