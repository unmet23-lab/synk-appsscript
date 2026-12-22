// 정책 판 11(2026-12-09 개편: 일상/핵심 백엔드 이원화 · 일상 Opus 5.6 단발 교차 · 핵심 아스트라/Fable/카본 정면 교차 · 무검수 전면 차단 · 3줄 한계 잣대 · r2 누락/골대이동 방지) 종합 시험.
// 실제 모델 CLI · 네트워크 · 실계정 폴더를 부르지 않고 가짜 호출기 · 임시 git 저장소로만 끝까지 검증한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tool = () => import(pathToFileURL(path.join(root, 'tools/검수묶음.mjs')));
const proofMod = () => import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));

function 임시저장소(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-p11-'));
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
const GPT전원한도 = 증명 => async () => { throw Object.assign(new Error(증명.GPT한도생략문장), { invocationStarted: false, 몫: { 앞: null, 뒤: null } }); };
const Claude전원한도 = 증명 => async () => { throw Object.assign(new Error(`${증명.CLAUDE한도생략문장} — 모두 소진`), { invocationStarted: false }); };
const 카본전원0 = async () => ({ 등록수: 2, 계정들: [{ 이름: '기본', 응답: true, 주간: 0, 다섯시간: 0 }, { 이름: 'u2', 응답: true, 주간: 0, 다섯시간: 0 }], 확인때: new Date().toISOString() });

test('1) 정책 판 11 계약: 일상/핵심 백엔드 4작성자 표 · --등급 검증 · 아스트라 자동 봉인', async () => {
  const 증명 = await proofMod();
  assert.equal(증명.정책판, 11);

  // 잘못된 --등급 조합 거절
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 등급: '보통' }, []), /--등급은 일상\|핵심/);
  assert.throws(() => 증명.정책만들기({ 종류: '화면', 등급: '핵심' }, []), /백엔드 검수에만/);
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 등급: '일상', 아스트라: true }, []), /함께 쓸 수 없다/);
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 등급: '핵심' }, [], { 판: 10 }), /현재 판\(11\)/);
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 작성자: 'GPT', 아스트라: true }, []), /Fable 5\.2 \+ 카본/);
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude', 등급: '핵심', GPT구독: '종료', 사유: '시험' }, []), /구독 종료/);
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 작성자: 'GPT', 등급: '핵심', 예외: '아주작은수정', 대상: 'a.js', 사유: '시험' }, [{ 경로: 'a.js', 상태: 'M', 더함: 1, 뺌: 1 }]), /검수 예외/);

  // 일상 백엔드(기본) 4작성자
  const clR = 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude' }, []);
  assert.equal(clR.판, 11); assert.equal(clR.등급, '일상'); assert.equal(clR.아스트라, undefined);
  assert.deepEqual(clR.필수, ['GPT']);
  assert.deepEqual(증명.대체순서(clR), ['GPT', '아르곤']);

  const gpR = 증명.정책만들기({ 종류: '백엔드', 작성자: 'GPT' }, []);
  assert.equal(gpR.등급, '일상'); assert.equal(증명.끝판정책(gpR), false); assert.equal(증명.GPT자리대체정책(gpR), false);
  assert.deepEqual(gpR.필수, ['Claude']);
  assert.deepEqual(증명.대체순서(gpR), ['Claude', '아르곤']);

  const neR = 증명.정책만들기({ 종류: '백엔드', 작성자: '네온' }, []);
  assert.equal(neR.등급, '일상'); assert.deepEqual(neR.필수, ['GPT', '아르곤']);
  assert.equal(증명.대체순서(neR), null);
  assert.deepEqual(증명.대신할검수자(neR, 'GPT'), ['GPT', 'Claude']);

  const cbR = 증명.정책만들기({ 종류: '백엔드', 작성자: '카본' }, []);
  assert.equal(cbR.등급, '일상'); assert.deepEqual(cbR.필수, ['GPT', 'Claude']);
  assert.equal(증명.카본검수금지인가(cbR), true);

  // 핵심 백엔드(--등급 핵심 또는 --아스트라) 4작성자
  const clC = 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude', 등급: '핵심' }, []);
  assert.equal(clC.등급, '핵심'); assert.equal(clC.아스트라, true);
  assert.deepEqual(clC.필수, ['GPT', '아르곤']); assert.equal(증명.대체순서(clC), null);

  const clCAst = 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude', 아스트라: true }, []);
  assert.equal(clCAst.등급, '핵심'); assert.deepEqual(clCAst.필수, ['GPT', '아르곤']);

  const gpC = 증명.정책만들기({ 종류: '백엔드', 작성자: 'GPT', 등급: '핵심' }, []);
  assert.equal(gpC.등급, '핵심'); assert.equal(gpC.아스트라, undefined);
  assert.deepEqual(gpC.필수, ['Claude', '아르곤']);
  assert.deepEqual(증명.대신할검수자(gpC, '아르곤'), ['아르곤', 'Claude']);

  const neC = 증명.정책만들기({ 종류: '백엔드', 작성자: '네온', 등급: '핵심' }, []);
  assert.equal(neC.등급, '핵심'); assert.equal(neC.아스트라, true);
  assert.deepEqual(neC.필수, ['GPT', 'Claude', '아르곤']);

  const cbC = 증명.정책만들기({ 종류: '백엔드', 작성자: '카본', 등급: '핵심' }, []);
  assert.equal(cbC.등급, '핵심'); assert.equal(cbC.아스트라, true);
  assert.deepEqual(cbC.필수, ['GPT', 'Claude']);
});

test('2) 일상 백엔드 GPT 작성: Claude(Opus 5.6) 단발 · Fable 미호출 · 한도 시 카본 대체 · 둘 다 막히면 무검수 차단', async t => {
  const api = await tool(), 증명 = await proofMod();
  const saved = process.env.SYNK_CLAUDE_REVIEW_MODEL;
  delete process.env.SYNK_CLAUDE_REVIEW_MODEL;
  t.after(() => { if (saved === undefined) delete process.env.SYNK_CLAUDE_REVIEW_MODEL; else process.env.SYNK_CLAUDE_REVIEW_MODEL = saved; });

  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');

  // 2a) GPT 작성 일상 백엔드 → Claude보내기가 Fable 5.2가 아니라 claude-opus-5-6를 기본 호출
  const gp = await api.준비하기({ 이름: 'v11-gpt-routine', 폴더: path.join(r.뿌리, 'v11-gpt-routine'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'GPT', 바탕: r.바탕 });
  let 부른모델 = null;
  await api.Claude보내기(gp.폴더, gp.목록, { call: async a => { 부른모델 = a.model; return 답하기()(a); } });
  assert.equal(부른모델, 'claude-opus-5-6', '일상 백엔드는 Fable 5.2 대신 Opus 5.6을 기본 호출');
  assert.deepEqual(api.검수확인(gp.폴더).사유, [], 'GPT 1차 중복 없이 Claude Opus 5.6 단발 통과');
  const 집계1 = api.집계하기(gp.목록, [], api.지적표읽기(gp.폴더), [], api.결과들읽기(gp.폴더, gp.목록, 'Claude'), []);
  assert.equal(집계1.배포조건충족, true);

  // 2b) Claude 전 계정+무료API 소진 시 무검수 통과 차단 → 카본 대체 통과, 둘 다 막히면 차단
  const gpFb = await api.준비하기({ 이름: 'v11-gpt-routine-fb', 폴더: path.join(r.뿌리, 'v11-gpt-routine-fb'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'GPT', 바탕: r.바탕 });
  await api.Claude보내기(gpFb.폴더, gpFb.목록, { call: Claude전원한도(증명) });
  assert.equal(api.검수확인(gpFb.폴더).통과, false, 'Claude 소진만으로 무검수 통과 불가');
  assert.match(api.검수확인(gpFb.폴더).사유.join(' / '), /필수 아르곤 검수 미완료/);
  const 집계막힘 = api.집계하기(gpFb.목록, [], api.지적표읽기(gpFb.폴더), [], api.결과들읽기(gpFb.폴더, gpFb.목록, 'Claude'), []);
  assert.equal(집계막힘.배포조건충족, false);

  // 카본까지 막히면 검수확인 · 집계 모두 차단
  await api.아르곤보내기(gpFb.폴더, gpFb.목록, { call: async () => { throw new Error('RESOURCE_EXHAUSTED'); }, 몫: 몫충분, 전체몫읽기: 카본전원0 });
  assert.equal(api.검수확인(gpFb.폴더).통과, false, 'Claude·카본 모두 막히면 통과 불가');
  assert.match(api.검수확인(gpFb.폴더).사유.join(' / '), /모두 한도·로그인으로 막혀 실제로 읽은 검수자가 없다/);
  const 집계전원막힘 = api.집계하기(gpFb.목록, api.결과들읽기(gpFb.폴더, gpFb.목록, '아르곤'), api.지적표읽기(gpFb.폴더), [], api.결과들읽기(gpFb.폴더, gpFb.목록, 'Claude'), []);
  assert.equal(집계전원막힘.배포조건충족, false);

  // 카본이 끝까지 읽으면 대체 통과
  await api.아르곤보내기(gpFb.폴더, gpFb.목록, { 다시: true, call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(gpFb.폴더).사유, []);
  const 집계대체 = api.집계하기(gpFb.목록, api.결과들읽기(gpFb.폴더, gpFb.목록, '아르곤'), api.지적표읽기(gpFb.폴더), [], api.결과들읽기(gpFb.폴더, gpFb.목록, 'Claude'), []);
  assert.equal(집계대체.배포조건충족, true);
});

test('3) 일상 백엔드 Claude 작성: GPT 한도 시 무검수 차단 → 카본 대체 통과 · 다시 검수도 무검수 닫힘 차단', async t => {
  const api = await tool(), 증명 = await proofMod();
  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');

  const cl = await api.준비하기({ 이름: 'v11-cl-routine', 폴더: path.join(r.뿌리, 'v11-cl-routine'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 바탕: r.바탕 });
  await api.GPT보내기(cl.폴더, cl.목록, { 몫: async () => null, call: GPT전원한도(증명) });
  // 판 10에서는 GPT 전 계정 한도로 무검수 통과했으나 판 11은 카본 대체를 강제한다
  assert.equal(api.검수확인(cl.폴더).통과, false, '판 11 일상 Claude 백엔드는 GPT 한도 시 무검수 통과 불가');
  assert.match(api.검수확인(cl.폴더).사유.join(' / '), /필수 아르곤 검수 미완료/);
  const 집계1 = api.집계하기(cl.목록, [], api.지적표읽기(cl.폴더), api.결과들읽기(cl.폴더, cl.목록, 'GPT'), [], []);
  assert.equal(집계1.배포조건충족, false);

  await api.아르곤보내기(cl.폴더, cl.목록, { call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(cl.폴더).사유, []);
  const 집계2 = api.집계하기(cl.목록, api.결과들읽기(cl.폴더, cl.목록, '아르곤'), api.지적표읽기(cl.폴더), api.결과들읽기(cl.폴더, cl.목록, 'GPT'), [], []);
  assert.equal(집계2.배포조건충족, true);

  // 다시 검수에서도 GPT 한도만으로 자동 닫힘 불가 → 카본이 targets resolved: true 검증해야 닫힘
  const clP1 = await api.준비하기({ 이름: 'v11-cl-p1', 폴더: path.join(r.뿌리, 'v11-cl-p1'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 바탕: r.바탕 });
  await api.GPT보내기(clP1.폴더, clP1.목록, { call: 답하기([지적하나('a.js:1', 'GPT P1')]), 몫: 몫충분 });
  const gNo = api.지적표읽기(clP1.폴더).지적.find(x => x.출처 === 'GPT').번호;
  api.지적표고치기(clP1.폴더, s => api.처리하기(s, [`${gNo}=반영`]));
  r.쓰기('a.js', 'export const a = 3;\n');
  const clR2 = await api.다시하기({ 이름: 'v11-cl-p1-r2', 폴더: path.join(r.뿌리, 'v11-cl-p1-r2'), 앞: clP1.폴더 });
  await api.GPT보내기(clR2.폴더, clR2.목록, { 몫: async () => null, call: GPT전원한도(증명) });
  assert.equal(api.검수확인(clR2.폴더).통과, false, '판 11 다시 검수에서 GPT 한도만으로 자동 닫힘 불가');
  await api.아르곤보내기(clR2.폴더, clR2.목록, { call: 다시답하기({ resolved: true }), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(clR2.폴더).사유, []);
});

test('4) 일상 백엔드 네온 작성: GPT+카본 2자(Fable 미사용) · GPT 막힘 시 같은 회사 카본 단독 차단 → 타사 Opus 5.6 필수', async t => {
  const api = await tool(), 증명 = await proofMod();
  const saved = process.env.SYNK_CLAUDE_REVIEW_MODEL;
  delete process.env.SYNK_CLAUDE_REVIEW_MODEL;
  t.after(() => { if (saved === undefined) delete process.env.SYNK_CLAUDE_REVIEW_MODEL; else process.env.SYNK_CLAUDE_REVIEW_MODEL = saved; });

  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');

  const ne = await api.준비하기({ 이름: 'v11-neon-routine', 폴더: path.join(r.뿌리, 'v11-neon-routine'), 저장소: r.저장소, 종류: '백엔드', 작성자: '네온', 바탕: r.바탕 });
  assert.deepEqual(ne.목록.정책.필수, ['GPT', '아르곤']);

  // GPT가 전 계정 한도로 빠졌을 때 카본(같은 회사)만 읽어서는 통과 불가
  await api.GPT보내기(ne.폴더, ne.목록, { 몫: async () => null, call: GPT전원한도(증명) });
  await api.아르곤보내기(ne.폴더, ne.목록, { call: 답하기(), 몫: 몫충분 });
  const 확인같은회사 = api.검수확인(ne.폴더);
  assert.equal(확인같은회사.통과, false, '네온 일상 백엔드에서 같은 회사 카본 단독 통과 차단');
  assert.match(확인같은회사.사유.join(' / '), /같은 회사\(카본\) 단독 통과는 불가/);
  const 집계같은회사 = api.집계하기(ne.목록, api.결과들읽기(ne.폴더, ne.목록, '아르곤'), api.지적표읽기(ne.폴더), api.결과들읽기(ne.폴더, ne.목록, 'GPT'), [], []);
  assert.equal(집계같은회사.배포조건충족, false);

  // 타사 Claude(Opus 5.6)가 읽으면 통과
  let 부른모델 = null;
  await api.Claude보내기(ne.폴더, ne.목록, { call: async a => { 부른모델 = a.model; return 답하기()(a); } });
  assert.equal(부른모델, 'claude-opus-5-6');
  assert.deepEqual(api.검수확인(ne.폴더).사유, []);
  const 집계통과 = api.집계하기(ne.목록, api.결과들읽기(ne.폴더, ne.목록, '아르곤'), api.지적표읽기(ne.폴더), api.결과들읽기(ne.폴더, ne.목록, 'GPT'), api.결과들읽기(ne.폴더, ne.목록, 'Claude'), []);
  assert.equal(집계통과.배포조건충족, true);
});

test('5) 핵심 백엔드(--등급 핵심): GPT 작성 Fable 5.2+카본 · Claude 작성 아스트라+카본 · 한도 생략 전면 금지', async t => {
  const api = await tool(), 증명 = await proofMod();
  const savedCl = process.env.SYNK_CLAUDE_REVIEW_MODEL;
  const savedGpt = process.env.SYNK_GPT_REVIEW_MODEL;
  delete process.env.SYNK_CLAUDE_REVIEW_MODEL;
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  t.after(() => {
    if (savedCl === undefined) delete process.env.SYNK_CLAUDE_REVIEW_MODEL; else process.env.SYNK_CLAUDE_REVIEW_MODEL = savedCl;
    if (savedGpt === undefined) delete process.env.SYNK_GPT_REVIEW_MODEL; else process.env.SYNK_GPT_REVIEW_MODEL = savedGpt;
  });

  const r = 임시저장소(t, { 'auth.js': 'export const ok = true;\n' });
  r.쓰기('auth.js', 'export const ok = false;\n');

  // 5a) GPT 작성 핵심 백엔드: Claude(Fable 5.2 기본) + 카본 둘 다 필수, 카본 0% 생략 불가
  const gpCore = await api.준비하기({ 이름: 'v11-gpt-core', 폴더: path.join(r.뿌리, 'v11-gpt-core'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'GPT', 등급: '핵심', 핵심까닭: '외부발송: 시험용 핵심 묶음', 바탕: r.바탕 });
  let 부른클로드 = null;
  await api.Claude보내기(gpCore.폴더, gpCore.목록, { call: async a => { 부른클로드 = a.model; return 답하기()(a); } });
  assert.equal(부른클로드, 'claude-fable-5-2', '핵심 백엔드는 Fable 5.2를 기본 호출');
  await api.아르곤보내기(gpCore.폴더, gpCore.목록, { call: async () => { throw new Error('RESOURCE_EXHAUSTED'); }, 몫: 몫충분, 전체몫읽기: 카본전원0 });
  assert.equal(api.검수확인(gpCore.폴더).통과, false, '핵심 백엔드는 카본 0% 한도 생략 불가');
  const 집계핵심카본막힘 = api.집계하기(gpCore.목록, api.결과들읽기(gpCore.폴더, gpCore.목록, '아르곤'), api.지적표읽기(gpCore.폴더), [], api.결과들읽기(gpCore.폴더, gpCore.목록, 'Claude'), []);
  assert.equal(집계핵심카본막힘.배포조건충족, false);
  await api.아르곤보내기(gpCore.폴더, gpCore.목록, { 다시: true, call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(gpCore.폴더).사유, []);

  // 5b) Claude 작성 핵심 백엔드: 아스트라(Pro 전용) + 카본 둘 다 필수
  const clCore = await api.준비하기({ 이름: 'v11-cl-core', 폴더: path.join(r.뿌리, 'v11-cl-core'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 등급: '핵심', 핵심까닭: '외부발송: 시험용 핵심 묶음', 바탕: r.바탕 });
  assert.equal(clCore.목록.정책.아스트라, true);
  assert.deepEqual(clCore.목록.정책.필수, ['GPT', '아르곤']);
  await api.GPT보내기(clCore.폴더, clCore.목록, { call: 답하기([], { selectedModel: 'gpt-6.3-astra-xhigh · 본 계정(~/.codex)' }), 몫: 몫충분 });
  assert.equal(api.검수확인(clCore.폴더).통과, false, '핵심 백엔드는 아스트라 완료 후에도 카본 미완료 시 차단');
  await api.아르곤보내기(clCore.폴더, clCore.목록, { call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(clCore.폴더).사유, []);
});

test('6) 3줄 한계 잣대(--한계잣대글) 주입 · 일상 승격 1번 질문 · 정적 추적 근거 · r2 누락/골대이동 방지 프롬프트', async t => {
  const api = await tool();
  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');

  const 잣대 = '이것만 고침: 검색 결과 정렬 오류 / 출시 전 제외: 대용량 10만 건 페이징 / 잣대 밖: P2·P3 기록만';
  const b = await api.준비하기({ 이름: 'v11-scale', 폴더: path.join(r.뿌리, 'v11-scale'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'GPT', 바탕: r.바탕, 한계잣대글: 잣대 });
  const txt = fs.readFileSync(path.join(b.폴더, b.목록.묶음[0].파일), 'utf8');
  assert.match(txt, /## 한계 잣대 \(구현 전 합의\)/);
  assert.match(txt, /검색 결과 정렬 오류/);
  assert.match(txt, /① \[핵심 승격 판정 — 필수 1번 질문\]/);
  assert.match(txt, /파일 업로드·외부 웹훅 서명·다기기 동기화·암호화/);
  assert.match(txt, /정적 추적을 유효한 재현 근거로 인정한다/);
  assert.match(txt, /출시 전 제외 항목에 인증·권한\/RLS·결제\/돈·개인정보·사용자 데이터 유실이 들어 있으면 무효 제외/);

  // r2 다시 묶음에도 한계 잣대 승계 + r1 누락·골대이동 방지 규칙 포함
  await api.Claude보내기(b.폴더, b.목록, { call: 답하기([지적하나('a.js:1', '정렬 P1')]) });
  const cNo = api.지적표읽기(b.폴더).지적.find(x => x.출처 === 'Claude').번호;
  api.지적표고치기(b.폴더, s => api.처리하기(s, [`${cNo}=반영`]));
  // 판 11 백엔드 첫 고리에서 P1 반영 표시만으로는 통과하지 않고 다시 검수가 필요하다(아스트라 P1)
  assert.equal(api.검수확인(b.폴더).통과, false, '판 11 백엔드 첫 고리 P1 반영은 재검수 없이 닫히지 않는다');
  const 첫집계 = api.집계하기(b.목록, [], api.지적표읽기(b.폴더), [], api.결과들읽기(b.폴더, b.목록, 'Claude'), []);
  assert.equal(첫집계.배포조건충족, false, '집계하기도 판 11 첫 고리 미재검 P1 반영을 막는다');
  r.쓰기('a.js', 'export const a = 3;\n');
  const r2 = await api.다시하기({ 이름: 'v11-scale-r2', 폴더: path.join(r.뿌리, 'v11-scale-r2'), 앞: b.폴더 });
  const r2Txt = fs.readFileSync(path.join(r2.폴더, r2.목록.묶음[0].파일), 'utf8');
  assert.match(r2Txt, /## 한계 잣대 \(구현 전 합의\)/);
  assert.match(r2Txt, /검색 결과 정렬 오류/);
  assert.match(r2Txt, /r1 누락/);
  assert.match(r2Txt, /골대를 옮기지 않는다/);
});

test('7) 3자 검수 P1 회귀: 네온 r2 카본 단독 차단 · 네온/카본 r2 Claude 한도 데드락 해소 · 혼합 실패/한도 집계-확인 일치', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const savedClaude = process.env.SYNK_CLAUDE_REVIEW_MODEL;
  delete process.env.SYNK_CLAUDE_REVIEW_MODEL;
  t.after(() => { if (savedClaude !== undefined) process.env.SYNK_CLAUDE_REVIEW_MODEL = savedClaude; });

  // 7a) 대신할검수자: 카본 작성 일상 상호 대리 + Claude 작성 GPT구독 종료 시 종료된 GPT 제외
  const carbDaily = 증명.정책만들기({ 종류: '백엔드', 작성자: '카본' }, [{ 경로: 'a.js', 상태: 'M' }]);
  assert.deepEqual(증명.대신할검수자(carbDaily, 'GPT'), ['GPT', 'Claude']);
  assert.deepEqual(증명.대신할검수자(carbDaily, 'Claude'), ['Claude', 'GPT']);
  const clEnded = 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude', GPT구독: '종료', 사유: '구독 종료 시험' }, [{ 경로: 'a.js', 상태: 'M' }]);
  assert.deepEqual(증명.대신할검수자(clEnded, '아르곤'), ['아르곤'], 'GPT 구독 종료 시 종료된 GPT 대리를 요구하지 않는다');

  // 7b) 네온 작성 일상 백엔드 r1에서 GPT 막힘 → Opus+카본 읽음 → 카본만 P1 → r2에 타사(GPT)가 자동 포함돼 카본 단독 닫힘 차단!
  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');
  const n1 = await api.준비하기({ 이름: 'v11-neon-r2-cross', 폴더: path.join(r.뿌리, 'v11-neon-r2-cross'), 저장소: r.저장소, 종류: '백엔드', 작성자: '네온', 바탕: r.바탕 });
  await api.GPT보내기(n1.폴더, n1.목록, { call: async () => { throw Object.assign(new Error(증명.GPT한도생략문장), { invocationStarted: false }); }, 몫: 몫충분 });
  await api.Claude보내기(n1.폴더, n1.목록, { call: 답하기([지적하나('a.js:1', 'Claude P1')]) });
  await api.아르곤보내기(n1.폴더, n1.목록, { call: 답하기([지적하나('a.js:1', '카본 P1')]), 몫: 몫충분 });
  const cId = api.지적표읽기(n1.폴더).지적.find(x => x.출처 === 'Claude').번호;
  const aId = api.지적표읽기(n1.폴더).지적.find(x => x.출처 === '아르곤').번호;
  // 카본만 P1일 때의 다시검수자들 직접 검증
  assert.deepEqual(증명.다시검수자들(n1.목록.정책, [{ 출처: '아르곤' }]), ['GPT', '아르곤'], '네온 일상 r2는 카본 단독 닫힘 금지 → 타사 GPT 포함');

  // 7c) 네온 일상 r2에서 Claude 지적이 남았는데 Claude가 전 계정+API 한도로 막히면 → GPT 대리 재검증으로 데드락 없이 해결 통과!
  api.지적표고치기(n1.폴더, s => api.처리하기(s, [`${cId}=반영`, `${aId}=반영`]));
  r.쓰기('a.js', 'export const a = 3;\n');
  const n2 = await api.다시하기({ 이름: 'v11-neon-r2-deadlock', 폴더: path.join(r.뿌리, 'v11-neon-r2-deadlock'), 앞: n1.폴더 });
  await api.Claude보내기(n2.폴더, n2.목록, { call: async () => { throw Object.assign(new Error(`${api.CLAUDE한도생략문장} — 구독 소진`), { invocationStarted: false }); } });
  await api.아르곤보내기(n2.폴더, n2.목록, { call: 다시답하기(), 몫: 몫충분 });
  assert.equal(api.검수확인(n2.폴더).통과, false, 'Claude 막힘 상태에서 대리 GPT 없이 닫히지 않는다');
  await api.GPT보내기(n2.폴더, n2.목록, { call: 다시답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(n2.폴더).사유, [], 'Claude 한도 막힘 시 GPT 대리 재검증으로 데드락 없이 통과');
  const 집계n2 = api.집계하기(n2.목록, api.결과들읽기(n2.폴더, n2.목록, '아르곤'), api.지적표읽기(n2.폴더), api.결과들읽기(n2.폴더, n2.목록, 'GPT'), api.결과들읽기(n2.폴더, n2.목록, 'Claude'), []);
  assert.equal(집계n2.배포조건충족, true, `집계하기도 일치: ${집계n2.조건.join(' / ')}`);

  // 7d) 네온 일상 복수 묶음에서 GPT가 A 일반 실패 + B 한도 막힘일 때 집계하기와 검수확인이 모두 Opus 대체 불인정으로 일치
  const r2 = 임시저장소(t, { 'a.js': 'a=1\n', 'b.js': 'b=1\n' });
  r2.쓰기('a.js', `a=${JSON.stringify('가'.repeat(6000))}\n`);
  r2.쓰기('b.js', `b=${JSON.stringify('나'.repeat(6000))}\n`);
  const mix = await api.준비하기({ 이름: 'v11-neon-mixed', 폴더: path.join(r2.뿌리, 'v11-neon-mixed'), 저장소: r2.저장소, 종류: '백엔드', 작성자: '네온', 바탕: r2.바탕, 크기: 30000 });
  assert.deepEqual(mix.목록.묶음.map(b => b.이름), ['A', 'B']);
  await api.GPT보내기(mix.폴더, mix.목록, { 고른: ['A'], call: async () => { throw new Error('socket hang up'); }, 몫: 몫충분 });
  await api.GPT보내기(mix.폴더, mix.목록, { 고른: ['B'], call: async () => { throw Object.assign(new Error(증명.GPT한도생략문장), { invocationStarted: false }); }, 몫: 몫충분 });
  await api.아르곤보내기(mix.폴더, mix.목록, { call: 답하기(), 몫: 몫충분 });
  await api.Claude보내기(mix.폴더, mix.목록, { call: 답하기() });
  assert.equal(api.검수확인(mix.폴더).통과, false, '일반 실패가 섞이면 대체 불인정');
  const 집계혼합 = api.집계하기(mix.목록, api.결과들읽기(mix.폴더, mix.목록, '아르곤'), api.지적표읽기(mix.폴더), api.결과들읽기(mix.폴더, mix.목록, 'GPT'), api.결과들읽기(mix.폴더, mix.목록, 'Claude'), []);
  assert.equal(집계혼합.배포조건충족, false, '집계하기도 검수확인과 똑같이 일반 실패 섞임을 차단한다');
});

test('8) 핵심 경로 자동 승격 · 내부도구/아주작은수정/r2 침범/외부 검수받기 차단 · 모델 강제 · 혼합 실패 집계 일치', async (t) => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const savedClaude = process.env.SYNK_CLAUDE_REVIEW_MODEL;
  delete process.env.SYNK_CLAUDE_REVIEW_MODEL;
  try {
    // 8a) 핵심 경로는 등급 미지정 시 자동 핵심 승격, --등급 일상 거절, 내부도구·아주작은수정 거절(판 10 재생은 호환)
    assert.equal(증명.핵심승격경로인가('tools/검수묶음.mjs'), true);
    assert.equal(증명.핵심승격경로인가('src/auth/login.js'), true);
    assert.equal(증명.핵심승격경로인가('atlas/engine.js'), true);
    assert.equal(증명.핵심승격경로인가('tools/payment.js'), true);
    assert.equal(증명.핵심승격경로인가('tools/GPT워커.js'), true);
    assert.equal(증명.핵심승격경로인가('tests/auth.test.js'), false);

    const autoCore = 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude' }, [{ 경로: 'tools/검수묶음.mjs', 상태: 'M', 더함: 1, 뺌: 1 }]);
    assert.equal(autoCore.등급, '핵심');
    assert.equal(autoCore.아스트라, true);
    assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude', 등급: '일상' }, [{ 경로: 'src/auth/login.js', 상태: 'M' }]), /핵심 승격 대상 경로/);
    assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude', 예외: '내부도구', 대상: 'tools/payment.js', 사유: '시험' }, [{ 경로: 'tools/payment.js', 상태: 'M' }]), /내부도구 예외를 쓸 수 없는 경로/);
    assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude', 예외: '아주작은수정', 대상: 'src/auth/login.js', 사유: '오타' }, [{ 경로: 'src/auth/login.js', 상태: 'M', 더함: 1, 뺌: 1 }]), /아주 작은 수정 예외를 쓸 수 없다/);
    // 판 10 봉인 사슬 재생 호환: 판 10 아주작은수정 및 tools/lib/오픈AI키.mjs 내부도구 예외는 그대로 재생된다
    const leg10 = 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude', 예외: '아주작은수정', 대상: 'src/auth/login.js', 사유: '구판' }, [{ 경로: 'src/auth/login.js', 상태: 'M', 더함: 1, 뺌: 1 }], { 판: 10 });
    assert.equal(leg10.예외.종류, '아주작은수정');
    const leg10Key = 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude', 예외: '내부도구', 대상: 'tools/lib/오픈AI키.mjs', 사유: '구판' }, [{ 경로: 'tools/lib/오픈AI키.mjs', 상태: 'M' }], { 판: 10 });
    assert.equal(leg10Key.예외.종류, '내부도구');
    assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude', 예외: '내부도구', 대상: 'tools/lib/오픈AI키.mjs', 사유: '신판' }, [{ 경로: 'tools/lib/오픈AI키.mjs', 상태: 'M' }]), /내부도구 예외를 쓸 수 없는 경로/);
    // Git 이름 변경(옛경로 검사): 판 10 내부도구 봉인은 새 경로만 검사해 재생 보존, 판 11은 옛경로까지 검사해 거절
    const leg10Move = 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude', 예외: '내부도구', 대상: 'tools/report.js', 사유: '구판 이동' }, [{ 경로: 'tools/report.js', 옛경로: 'scripts/report.js', 상태: 'R' }], { 판: 10 });
    assert.equal(leg10Move.예외.종류, '내부도구');
    assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude', 예외: '내부도구', 대상: 'tools/report.js', 사유: '신판 이동' }, [{ 경로: 'tools/report.js', 옛경로: 'scripts/report.js', 상태: 'R' }]), /내부도구 예외를 쓸 수 없는 경로/);
    const renamedCore = 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude' }, [{ 경로: 'tools/plain.js', 옛경로: 'tools/검수묶음.mjs', 상태: 'R' }]);
    assert.equal(renamedCore.등급, '핵심');
    assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 작성자: 'Claude', 예외: '내부도구', 대상: 'tools/plain.js', 사유: '이동' }, [{ 경로: 'tools/plain.js', 옛경로: 'tools/검수묶음.mjs', 상태: 'R' }]), /내부도구 예외를 쓸 수 없는 경로/);

    // 8b) 일상 Fable 금지 · 핵심 Opus 직접 지정 금지(환경변수 포함)
    assert.throws(() => api.CLAUDE검수설정('high', 'claude-fable-5-2', { 일상백엔드: true }), /일상 백엔드 검수는 Fable 5\.2를 쓰지 않고/);
    assert.throws(() => api.CLAUDE검수설정('high', 'claude-opus-5-6', { 핵심백엔드: true }), /Opus 5\.6 직접 지정은 허용하지 않는다/);
    process.env.SYNK_CLAUDE_REVIEW_MODEL = 'claude-fable-5-2';
    assert.throws(() => api.CLAUDE검수설정('high', null, { 일상백엔드: true }), /Fable 5\.2를 쓰지 않고/);
    delete process.env.SYNK_CLAUDE_REVIEW_MODEL;

    // 8c) r3+ 프롬프트는 새 지적(r1 누락 포함) 금지 · 잔여 확인 전용
    const r3Rule = api.다시규칙글('백엔드', 'Claude', { 판: 11, 차수: 3 });
    assert.match(r3Rule, /3회차 이상\(r3\+\) 최종 잔여 확인/);
    assert.match(r3Rule, /새 지적\(「r1 누락」 포함\)이나 범위 확장은 열지 말고/);

    // 8d) 일상 사슬 r2에서 새로 핵심 경로(src/auth/login.js)를 건드리면 일상 다시하기 거절
    const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n', 'src/auth/login.js': 'export const ok = 1;\n' });
    r.쓰기('a.js', 'export const a = 2;\n');
    const daily = await api.준비하기({ 이름: 'v11-r2-esc', 폴더: path.join(r.뿌리, 'v11-r2-esc'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'GPT', 바탕: r.바탕 });
    await api.Claude보내기(daily.폴더, daily.목록, { call: 답하기([지적하나('a.js:1', '수정 필요')]) });
    const cNo = api.지적표읽기(daily.폴더).지적[0].번호;
    api.지적표고치기(daily.폴더, s => api.처리하기(s, [`${cNo}=반영`]));
    r.쓰기('a.js', 'export const a = 3;\n');
    r.쓰기('src/auth/login.js', 'export const ok = 2;\n');
    await assert.rejects(() => api.다시하기({ 이름: 'v11-r2-esc-2', 폴더: path.join(r.뿌리, 'v11-r2-esc-2'), 앞: daily.폴더 }), /핵심 승격 대상 경로.*--등급 핵심/);

    // 8e) 핵심 백엔드 Claude 검수는 외부 검수받기 차단
    const core = await api.준비하기({ 이름: 'v11-core-ext', 폴더: path.join(r.뿌리, 'v11-core-ext'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'GPT', 등급: '핵심', 핵심까닭: '외부발송: 시험용 핵심 묶음', 바탕: r.바탕 });
    assert.throws(() => api.검수받기(core.폴더, 'Claude', 'A', '{}'), /핵심 백엔드 Claude 검수는 외부 검수받기로 덮어쓸 수 없다/);

    // 8f) Claude 일상 단발 순서(GPT→아르곤)에서 GPT가 A 일반 실패 + B 한도 막힘일 때 집계하기와 검수확인이 모두 차단으로 일치
    const rMix = 임시저장소(t, { 'a.js': 'a=1\n', 'b.js': 'b=1\n' });
    rMix.쓰기('a.js', `a=${JSON.stringify('가'.repeat(6000))}\n`);
    rMix.쓰기('b.js', `b=${JSON.stringify('나'.repeat(6000))}\n`);
    const clMix = await api.준비하기({ 이름: 'v11-cl-mixed', 폴더: path.join(rMix.뿌리, 'v11-cl-mixed'), 저장소: rMix.저장소, 종류: '백엔드', 작성자: 'Claude', 바탕: rMix.바탕, 크기: 30000 });
    assert.deepEqual(clMix.목록.묶음.map(b => b.이름), ['A', 'B']);
    await api.GPT보내기(clMix.폴더, clMix.목록, { 고른: ['A'], call: async () => { throw new Error('socket hang up'); }, 몫: 몫충분 });
    await api.GPT보내기(clMix.폴더, clMix.목록, { 고른: ['B'], call: GPT전원한도(증명), 몫: 몫충분 });
    assert.equal(api.검수확인(clMix.폴더).통과, false);
    const aggClMix = api.집계하기(clMix.목록, [], api.지적표읽기(clMix.폴더), api.결과들읽기(clMix.폴더, clMix.목록, 'GPT'), [], []);
    assert.equal(aggClMix.배포조건충족, false, 'Claude 일상 혼합 실패+한도에서 집계하기도 차단');
  } finally {
    if (savedClaude === undefined) delete process.env.SYNK_CLAUDE_REVIEW_MODEL; else process.env.SYNK_CLAUDE_REVIEW_MODEL = savedClaude;
  }
});

test('9) 2026-12-12 전면 6.3 아스트라 전환: 일상(--등급 일상)은 gpt-6.3-astra · high로 정상 통과하고, 핵심 봉인(--등급 핵심 · --아스트라)은 high 하향을 막고 xhigh · max · ultra만 받는다', async t => {
  const api = await tool();
  const saved = process.env.SYNK_GPT_REVIEW_MODEL;
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  t.after(() => { if (saved === undefined) delete process.env.SYNK_GPT_REVIEW_MODEL; else process.env.SYNK_GPT_REVIEW_MODEL = saved; });
  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');
  const 배너 = 수준 => `model: gpt-6.3-astra\nreasoning effort: ${수준}`;

  // 9a) 일상: 수준을 안 주면 gpt-6.3-astra · high로 부르고, 봉인 표시 없이 읽음 · 카본과 함께 통과
  const daily = await api.준비하기({ 이름: 'v11-astra63-daily', 폴더: path.join(r.뿌리, 'v11-astra63-daily'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 등급: '일상', 바탕: r.바탕 });
  assert.equal(daily.목록.정책.아스트라, undefined, '일상 정책에는 아스트라 봉인이 없다');
  const 받은 = [];
  await api.GPT보내기(daily.폴더, daily.목록, { call: async a => { 받은.push(a); return 답하기([], { selectedModel: 'gpt-6.3-astra-high · 본 계정(~/.codex)', 모델확인: 'cli-banner', 모델배너: 배너('high') })(a); }, 몫: 몫충분 });
  assert.equal(받은[0].model, 'gpt-6.3-astra');
  assert.equal(받은[0].thinking, 'high');
  assert.equal(받은[0].설정.아스트라, undefined, '일상 설정에 봉인 표시를 억지로 붙이지 않는다');
  const 일상결과 = api.결과들읽기(daily.폴더, daily.목록, 'GPT')[0];
  assert.equal(일상결과.상태, '읽음');
  assert.equal(api.묶음상태들(daily.폴더, daily.목록, 'GPT')[0].상태, '읽음', '일상 gpt-6.3-astra · high는 아스트라 불일치가 아니다');
  await api.아르곤보내기(daily.폴더, daily.목록, { call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(daily.폴더).사유, [], '일상 gpt-6.3-astra · high + 카본으로 통과');
  assert.equal(api.집계하기(daily.목록, api.결과들읽기(daily.폴더, daily.목록, '아르곤'), api.지적표읽기(daily.폴더), api.결과들읽기(daily.폴더, daily.목록, 'GPT'), [], []).배포조건충족, true);
  // 일상 묶음이라도 옛·비정본 아스트라(gpt-6.2-astra) 기록이 몰래 섞이면 봉인 검사로 막는다(GA4 유지)
  const 일상파일 = path.join(daily.폴더, 'GPT-A.json');
  const 일상원본 = fs.readFileSync(일상파일, 'utf8');
  fs.writeFileSync(일상파일, JSON.stringify({ ...JSON.parse(일상원본), 모델: 'gpt-6.2-astra-xhigh · 본 계정(~/.codex)' }));
  assert.equal(api.묶음상태들(daily.폴더, daily.목록, 'GPT')[0].상태, '아스트라 불일치', '일상 묶음에 섞인 옛 아스트라 기록 차단');
  assert.equal(api.검수확인(daily.폴더).통과, false);
  fs.writeFileSync(일상파일, JSON.stringify({ ...JSON.parse(일상원본), 모델설정: { ...JSON.parse(일상원본).모델설정, 모델: 'gpt-6.3-astra · gpt-6.2-sol' } }));
  assert.equal(api.묶음상태들(daily.폴더, daily.목록, 'GPT')[0].상태, '아스트라 불일치', '첫 토큰만 정본인 변조 기록 차단');
  fs.writeFileSync(일상파일, 일상원본);

  // 9b) 핵심(--등급 핵심 → 정책.아스트라): high 하향은 호출 전에 막고, 수준을 안 주면 xhigh로 부른다
  const core = await api.준비하기({ 이름: 'v11-astra63-core', 폴더: path.join(r.뿌리, 'v11-astra63-core'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 등급: '핵심', 핵심까닭: '외부발송: 시험용 핵심 묶음', 바탕: r.바탕 });
  assert.equal(core.목록.정책.아스트라, true);
  await assert.rejects(() => api.GPT보내기(core.폴더, core.목록, { 수준: 'high', call: async () => assert.fail('호출 전 차단'), 몫: 몫충분 }), /추론 xhigh 이상만 허용/);
  const 핵심받은 = [];
  await api.GPT보내기(core.폴더, core.목록, { call: async a => { 핵심받은.push(a); return 답하기([], { selectedModel: 'gpt-6.3-astra-high · 본 계정(~/.codex)', 모델확인: 'cli-banner', 모델배너: 배너('high') })(a); }, 몫: 몫충분 });
  assert.equal(핵심받은[0].thinking, 'xhigh');
  assert.equal(핵심받은[0].설정.아스트라, true);
  assert.equal(api.결과들읽기(core.폴더, core.목록, 'GPT')[0].상태, '실패', '핵심 봉인에서 high로 응답한 배너는 저장 전 실패');
  assert.equal(api.검수확인(core.폴더).통과, false);
  // 9c) 핵심 봉인은 xhigh · max · ultra 배너만 받는다
  for (const 수준 of ['xhigh', 'max', 'ultra']) {
    await api.GPT보내기(core.폴더, core.목록, { 다시: true, 수준, call: 답하기([], { selectedModel: `gpt-6.3-astra-${수준} · 본 계정(~/.codex)`, 모델확인: 'cli-banner', 모델배너: 배너(수준) }), 몫: 몫충분 });
    assert.equal(api.묶음상태들(core.폴더, core.목록, 'GPT')[0].상태, '읽음', 수준);
    // GA4 보강: 앞 수준의 답이 보존돼 「읽음」으로 남는 회귀가 묻히지 않게, 이번 수준으로 새로 저장됐는지 직접 본다
    const 이번 = api.결과들읽기(core.폴더, core.목록, 'GPT')[0];
    assert.equal(이번.수준, 수준, `${수준}: 결과.수준`);
    assert.equal(이번.모델설정?.추론, 수준, `${수준}: 모델설정.추론`);
    assert.match(이번.모델, new RegExp(`^gpt-6\\.3-astra-${수준} · `), `${수준}: 결과.모델`);
    assert.equal(이번.실패들, undefined, `${수준}: 앞답 보존(실패들)으로 남지 않았다`);
  }
  await api.아르곤보내기(core.폴더, core.목록, { call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(core.폴더).사유, []);
  // 9d) 핵심 묶음의 저장본을 일상 high 배너로 바꿔치기하면 봉인 검사가 막는다
  const 핵심파일 = path.join(core.폴더, 'GPT-A.json');
  const 핵심원본 = JSON.parse(fs.readFileSync(핵심파일, 'utf8'));
  fs.writeFileSync(핵심파일, JSON.stringify({ ...핵심원본, 모델: 'gpt-6.3-astra-high · 본 계정(~/.codex)', 수준: 'high', 모델배너: 배너('high'), 모델설정: { 모델: 'gpt-6.3-astra', 추론: 'high', 환경바꿈: false } }));
  assert.equal(api.묶음상태들(core.폴더, core.목록, 'GPT')[0].상태, '아스트라 불일치', '핵심 묶음의 high 저장본은 정책.아스트라로 봉인 검사');
  assert.equal(api.검수확인(core.폴더).통과, false);
});

test('10) all-astra63 배치1 교차 검수 회귀: 변조 모델설정 거절(GA4) · 일상 아스트라 Sol 강등 · API 크레딧 응답 거절(GA2) · 일상 --다시 구 아스트라가 앞답 · P1 처리 이력을 덮지 못함(GA3)', async t => {
  const api = await tool();
  const saved = process.env.SYNK_GPT_REVIEW_MODEL;
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  t.after(() => { if (saved === undefined) delete process.env.SYNK_GPT_REVIEW_MODEL; else process.env.SYNK_GPT_REVIEW_MODEL = saved; });
  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');
  const 배너 = 수준 => `model: gpt-6.3-astra\nreasoning effort: ${수준}`;
  const 일상준비 = 이름 => api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 등급: '일상', 바탕: r.바탕 });
  const 집계 = g => api.집계하기(g.목록, api.결과들읽기(g.폴더, g.목록, '아르곤'), api.지적표읽기(g.폴더), api.결과들읽기(g.폴더, g.목록, 'GPT'), [], []);

  // GA4: 일상 수준 xhigh + 정상 gpt-6.3-astra-xhigh 배너 응답에서 모델설정.모델만 변조하면 거절
  const g4 = await 일상준비('v11-ga4-tamper');
  await api.GPT보내기(g4.폴더, g4.목록, { 수준: 'xhigh', call: 답하기([], { selectedModel: 'gpt-6.3-astra-xhigh · 본 계정(~/.codex)', 모델확인: 'cli-banner', 모델배너: 배너('xhigh') }), 몫: 몫충분 });
  await api.아르곤보내기(g4.폴더, g4.목록, { call: 답하기(), 몫: 몫충분 });
  assert.equal(api.묶음상태들(g4.폴더, g4.목록, 'GPT')[0].상태, '읽음', '대조군: 정상 xhigh 응답은 읽음');
  assert.deepEqual(api.검수확인(g4.폴더).사유, []);
  const g4파일 = path.join(g4.폴더, 'GPT-A.json');
  const g4원본 = JSON.parse(fs.readFileSync(g4파일, 'utf8'));
  fs.writeFileSync(g4파일, JSON.stringify({ ...g4원본, 모델설정: { ...g4원본.모델설정, 모델: 'gpt-6.3-astra · gpt-6.2-sol' } }));
  assert.match(api.아스트라응답위반사유(JSON.parse(fs.readFileSync(g4파일, 'utf8'))), /비정본 아스트라 모델설정이 기록되었다\(gpt-6\.3-astra · gpt-6\.2-sol\)/);
  assert.equal(api.묶음상태들(g4.폴더, g4.목록, 'GPT')[0].상태, '아스트라 불일치', '변조된 모델설정 차단(GA4)');
  assert.equal(api.검수확인(g4.폴더).통과, false);
  assert.equal(집계(g4).배포조건충족, false);

  // GA2: 일상 gpt-6.3-astra · high 묶음에 Sol 강등 응답이 오면 저장 전에 실패로 막고, 저장본 위조(Sol · API 크레딧)도 확인 · 집계가 거절한다
  const g2 = await 일상준비('v11-ga2-daily');
  await api.GPT보내기(g2.폴더, g2.목록, { call: 답하기([], { selectedModel: 'gpt-6.2-sol-high · 본 계정(~/.codex)' }), 몫: 몫충분 });
  const g2첫 = api.결과들읽기(g2.폴더, g2.목록, 'GPT')[0];
  assert.equal(g2첫.상태, '실패', 'Sol 강등 응답은 저장 전 실패(GA2)');
  assert.match(g2첫.오류, /일상 아스트라 요청\(gpt-6\.3-astra\)과 실제 응답 모델\(gpt-6\.2-sol-high/);
  await api.GPT보내기(g2.폴더, g2.목록, { 다시: true, call: 답하기([], { selectedModel: 'gpt-6.3-astra-high · 본 계정(~/.codex)' }), 몫: 몫충분 });
  await api.아르곤보내기(g2.폴더, g2.목록, { call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(g2.폴더).사유, [], '대조군: 일상 high · --json 경로(cli-banner 없음) 정상 응답은 통과');
  assert.equal(집계(g2).배포조건충족, true);
  const g2파일 = path.join(g2.폴더, 'GPT-A.json');
  const g2원본 = JSON.parse(fs.readFileSync(g2파일, 'utf8'));
  for (const [뜻, 덧, 상태] of [
    ['Sol 강등', { 모델: 'gpt-6.2-sol-high · 본 계정(~/.codex)' }, '아스트라 불일치'],
    ['Luna 위조', { 모델: 'gpt-6-luna-high · 본 계정(~/.codex)' }, '아스트라 불일치'],
    ['API 크레딧', { 모델: 'gpt-6.3-astra-high · API 크레딧 synk.yuh', API크레딧: true, 검수자: 'GPT(API 크레딧 · synk.yuh)' }, '아스트라 API 위반'],
  ]) {
    fs.writeFileSync(g2파일, JSON.stringify({ ...g2원본, ...덧 }));
    assert.equal(api.묶음상태들(g2.폴더, g2.목록, 'GPT')[0].상태, 상태, 뜻);
    assert.equal(api.검수확인(g2.폴더).통과, false, `${뜻}: 검수확인 거절(GA2)`);
    assert.equal(집계(g2).배포조건충족, false, `${뜻}: 집계 거절(GA2)`);
  }
  fs.writeFileSync(g2파일, JSON.stringify(g2원본));
  assert.equal(api.검수확인(g2.폴더).통과, true);

  // GA3: 일상 묶음의 정상 답 + 처리한 P1이 있을 때 --다시로 구형 gpt-6.2-astra(지적 0건) 응답이 와도 앞 답과 지적 · 처리 이력을 지킨다
  const g3 = await 일상준비('v11-ga3-keep');
  await api.GPT보내기(g3.폴더, g3.목록, { call: 답하기([지적하나('a.js:1', 'GPT P1')], { selectedModel: 'gpt-6.3-astra-high · 본 계정(~/.codex)' }), 몫: 몫충분 });
  const gNo = api.지적표읽기(g3.폴더).지적.find(x => x.출처 === 'GPT').번호;
  api.지적표고치기(g3.폴더, s => api.처리하기(s, [`${gNo}=반영`]));
  const g3파일 = path.join(g3.폴더, 'GPT-A.json');
  const 앞원본 = fs.readFileSync(g3파일, 'utf8');
  const 앞지적표 = fs.readFileSync(path.join(g3.폴더, '지적표.json'), 'utf8');
  await api.GPT보내기(g3.폴더, g3.목록, { 다시: true, call: 답하기([], { selectedModel: 'gpt-6.2-astra-xhigh · 본 계정(~/.codex)', 모델확인: 'cli-banner', 모델배너: 'model: gpt-6.2-astra\nreasoning effort: xhigh' }), 몫: 몫충분 });
  const { 실패들, ...보존본체 } = JSON.parse(fs.readFileSync(g3파일, 'utf8'));
  assert.deepEqual(보존본체, JSON.parse(앞원본), '구형 아스트라 응답이 앞 정상 답을 덮지 못한다(GA3)');
  assert.equal(실패들?.length, 1);
  assert.equal(실패들[0].상태, '실패');
  assert.equal(fs.readFileSync(path.join(g3.폴더, '지적표.json'), 'utf8'), 앞지적표, 'P1 지적 · 처리 이력이 그대로 남는다(GA3)');
  const 남은 = api.지적표읽기(g3.폴더).지적.find(x => x.번호 === gNo);
  assert.equal(남은.처리, '반영');
  assert.equal(api.묶음상태들(g3.폴더, g3.목록, 'GPT')[0].상태, '읽음');
});

// 일상(--json 사건) · 봉인(배너) 두 길과 계정 읽기(app-server)를 함께 흉내 내는 가짜 codex(GB1 · GB4)
const 가짜코덱스글 = `import fs from 'node:fs';
const a = process.argv.slice(2);
let 입력 = '';
process.stdin.setEncoding('utf8');
if (a[0] === 'app-server') {
  process.stdin.on('data', d => {
    입력 += d;
    for (let i; (i = 입력.indexOf('\\n')) >= 0;) {
      const 줄 = 입력.slice(0, i); 입력 = 입력.slice(i + 1);
      let m; try { m = JSON.parse(줄); } catch { continue; }
      if (m.id == null) continue;
      const result = m.method === 'account/read' ? { account: { planType: 'pro' } }
        : m.method === 'account/rateLimits/read' ? { rateLimits: { primary: { usedPercent: 10, windowDurationMins: 10080 } } } : {};
      process.stdout.write(JSON.stringify({ id: m.id, result }) + '\\n');
    }
  });
  process.stdin.on('end', () => process.exit(0));
} else {
  process.stdin.on('data', d => { 입력 += d; });
  process.stdin.on('end', () => setTimeout(() => {
    const 모델 = a[a.indexOf('-m') + 1];
    const 추론 = (a.find(x => x.startsWith('model_reasoning_effort=')) || '').replace(/^model_reasoning_effort=["']?|["']?$/g, '');
    const 표식 = (/자료 끝 표식: (\\S+)\\s*$/.exec(입력) || [])[1] || 'END_X';
    const seen = [...입력.matchAll(/^### \\[([^\\]]+)\\]/gm)].map(m => m[1]);
    const 답 = JSON.stringify({ findings: [], seen, coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] }, endMarker: 표식 });
    fs.writeFileSync(a[a.indexOf('-o') + 1], 답);
    const 꼴 = process.env.FAKE_P11_MODE || 'ok';
    if (a.includes('--json')) {
      if (꼴 === 'fallback') process.stderr.write('warning: falling back to gpt-6.2-sol\\n');
      else process.stdout.write(JSON.stringify({ type: 'turn.started', model: 모델, model_reasoning_effort: 추론 }) + '\\n');
      process.stdout.write(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 12, output_tokens: 3 } }) + '\\n');
    } else {
      // GA2: 정본 아스트라는 --json 없이 공식 배너로 실제 모델을 증명한다 — 배너 누락 · Sol 배너 · 실행 중 강등 경고 꼴을 흉내 낸다
      const 배너모델 = 꼴 === 'solbanner' ? 'gpt-6.2-sol' : 모델;
      const 머리 = 꼴 === 'nobanner' ? ['workdir: /tmp'] : ['OpenAI Codex v0.177.3', '--------', 'workdir: /tmp', 'model: ' + 배너모델, 'reasoning effort: ' + 추론, '--------'];
      process.stderr.write([...머리, 'user', 'p', ...(꼴 === 'fallback' ? ['warning: falling back to gpt-6.2-sol'] : []), 'codex', 답, 'tokens used', '100', ''].join('\\n'));
    }
  }, Number(process.env.FAKE_P11_DELAY || 0)));
}
`;

test('11) all-astra63 배치1 v2 교차 검수 회귀: 일상 stderr 강등(GB1) · 모델설정 없는 API 크레딧(GB2) · 빈 모델 · 사건 불일치(GB3/B2) · --아스트라 기준 강제(GB4/B1) · 건너뛴 묶음 지적표 보존(GB5) · 검증 거절은 한도가 아님(GB6)', async t => {
  const api = await tool();
  const 옛환경 = Object.fromEntries(['SYNK_GPT_REVIEW_MODEL', 'CODEX_BIN', 'CODEX_HOME', 'CODEX_BAKE_DIR', 'FAKE_P11_MODE'].map(k => [k, process.env[k]]));
  t.after(() => { for (const [k, v] of Object.entries(옛환경)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  const r = 임시저장소(t, { 'a.js': 'a=1\n', 'b.js': 'b=1\n' });
  r.쓰기('a.js', `a=${JSON.stringify('가'.repeat(6000))}\n`);
  r.쓰기('b.js', `b=${JSON.stringify('나'.repeat(6000))}\n`);
  const 가짜 = path.join(r.뿌리, 'fake-codex-p11.mjs');
  fs.writeFileSync(가짜, 가짜코덱스글);
  Object.assign(process.env, { CODEX_BIN: 가짜, CODEX_HOME: path.join(r.뿌리, '다른계정'), CODEX_BAKE_DIR: path.join(r.뿌리, '굽기장부없음') });
  const 일상준비 = (이름, 덧 = {}) => api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 등급: '일상', 바탕: r.바탕, 크기: 30000, ...덧 });
  const 배너 = 수준 => `model: gpt-6.3-astra\nreasoning effort: ${수준}`;

  // GB1: 일상 정본 아스트라 호출의 stderr 강등 경고는 시작 배너가 정본이어도 거절한다(GA2: 일상 정본도 --json 없이 공식 배너 경로)
  process.env.FAKE_P11_MODE = 'fallback';
  await assert.rejects(() => api.GPT부르기({ prompt: 'p\n자료 끝 표식: END_X\n', schema: api.답꼴, 설정: api.GPT검수설정(null), timeoutMs: 30_000 }),
    /모델 전환 알림이 감지되었다\(시작: gpt-6\.3-astra, 후속: gpt-6\.2-sol\) — 일상 아스트라 모델 확인 불가/);
  process.env.FAKE_P11_MODE = 'ok';
  const 정상 = await api.GPT부르기({ prompt: 'p\n자료 끝 표식: END_X\n', schema: api.답꼴, 설정: api.GPT검수설정(null), timeoutMs: 30_000 });
  assert.equal(정상.모델확인, 'cli-banner', '대조군: 경고 없는 일상 공식 배너는 받는다');
  assert.match(정상.모델배너, /^model: gpt-6\.3-astra$/m);
  assert.match(정상.selectedModel, /^gpt-6\.3-astra-high · /);
  assert.equal(정상.수준, 'high', '일상은 high 배너를 그대로 받는다(봉인 xhigh 기준 미적용)');
  // GB1 --다시: 정상 답을 받은 묶음을 강등 경고로 다시 보내면 앞 답을 지킨다
  const g1 = await 일상준비('v11-gb1');
  const 실제부르기 = a => api.GPT부르기({ ...a, timeoutMs: 30_000 });
  await api.GPT보내기(g1.폴더, g1.목록, { 고른: ['A'], call: 실제부르기, 몫: 몫충분 });
  const g1파일 = path.join(g1.폴더, 'GPT-A.json');
  const g1앞 = JSON.parse(fs.readFileSync(g1파일, 'utf8'));
  assert.equal(g1앞.상태, '읽음');
  assert.equal(api.일상아스트라위반사유(g1앞), null, '대조군: 사건 모델이 정본인 일상 저장본');
  process.env.FAKE_P11_MODE = 'fallback';
  await api.GPT보내기(g1.폴더, g1.목록, { 고른: ['A'], 다시: true, call: 실제부르기, 몫: 몫충분 });
  const { 실패들: g1실패들, ...g1본체 } = JSON.parse(fs.readFileSync(g1파일, 'utf8'));
  assert.deepEqual(g1본체, g1앞, '강등 경고 응답이 앞 정상 답을 덮지 못한다(GB1)');
  assert.equal(g1실패들?.length, 1);
  assert.match(g1실패들[0].오류, /모델 전환 알림이 감지되었다/);
  process.env.FAKE_P11_MODE = 'ok';

  // GB2: 모델설정이 빠진 판 11 일상 저장본에 API 크레딧 응답(gpt-6.3-astra-high · API 크레딧)이 있으면 거절한다
  const g2 = await 일상준비('v11-gb2');
  await api.GPT보내기(g2.폴더, g2.목록, { call: 답하기([], { selectedModel: 'gpt-6.3-astra-high · 본 계정(~/.codex)', 모델확인: 'cli-banner', 모델배너: 배너('high') }), 몫: 몫충분 });
  await api.아르곤보내기(g2.폴더, g2.목록, { call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(g2.폴더).사유, [], '대조군: 일상 high 두 묶음 + 카본은 통과');
  const g2파일 = path.join(g2.폴더, 'GPT-A.json');
  const g2원본 = JSON.parse(fs.readFileSync(g2파일, 'utf8'));
  const { 모델설정: _뺌, ...설정없음 } = g2원본;
  const API위조 = { ...설정없음, 모델: 'gpt-6.3-astra-high · API 크레딧', API크레딧: { 조직: 'synk.yuh', 어림USD: 0.1, 정산: true } };
  assert.match(api.일상아스트라위반사유(API위조), /무료 API 크레딧 경로를 허용하지 않는다/);
  fs.writeFileSync(g2파일, JSON.stringify(API위조));
  assert.equal(api.묶음상태들(g2.폴더, g2.목록, 'GPT')[0].상태, '아스트라 API 위반', 'GB2: 모델설정 없는 API 크레딧 저장본 차단');
  assert.equal(api.검수확인(g2.폴더).통과, false);

  // GB3 · B2: 답이 있는데 모델이 비었거나, 표시 모델은 정본인데 CLI 사건의 실제 모델이 Sol이면 거절한다
  for (const [뜻, 덧] of [
    ['모델 null', { 모델: null }],
    ['모델 빈 글', { 모델: '  ' }],
    ['사건 Sol', { 모델: 'gpt-6.3-astra-high · 본 계정(~/.codex)', 모델확인: 'cli-event', 모델사건: JSON.stringify({ type: 'turn.started', model: 'gpt-6.2-sol', model_reasoning_effort: 'high' }) }],
    ['사건 깨짐', { 모델: 'gpt-6.3-astra-high · 본 계정(~/.codex)', 모델확인: 'cli-event', 모델사건: '{not json' }],
  ]) {
    const 위조 = { ...g2원본, ...덧 };
    if (덧.모델확인) delete 위조.모델배너;
    assert.ok(api.일상아스트라위반사유(위조), `${뜻}: 위반 사유`);
    fs.writeFileSync(g2파일, JSON.stringify(위조));
    assert.equal(api.묶음상태들(g2.폴더, g2.목록, 'GPT')[0].상태, '아스트라 불일치', 뜻);
    assert.equal(api.검수확인(g2.폴더).통과, false, `${뜻}: 검수확인 거절`);
  }
  // 답을 받지 못한 한도 · 오류 기록(모델 · 사건 · 답 모두 없음)은 불일치로 오인하지 않는다
  assert.equal(api.일상아스트라위반사유({ 상태: '막힘', 모델: null, 모델설정: { 모델: 'gpt-6.3-astra', 추론: 'high' }, 오류: 'GPT quota' }), null);
  assert.equal(api.일상아스트라위반사유({ ...g2원본, 모델확인: 'cli-event', 모델사건: JSON.stringify({ type: 'turn.started', model: 'gpt-6.3-astra', model_reasoning_effort: 'high' }) }), null, '대조군: 정본 사건');
  fs.writeFileSync(g2파일, JSON.stringify(g2원본));

  // GB5: 이미 읽은 묶음을 건너뛰는 일반 실행은 지적표의 재확인 · 한계 승인 이력을 지우지 않는다
  const g5 = await 일상준비('v11-gb5');
  await api.GPT보내기(g5.폴더, g5.목록, { call: 답하기([지적하나('a.js:1', 'GPT P1')], { selectedModel: 'gpt-6.3-astra-high · 본 계정(~/.codex)', 모델확인: 'cli-banner', 모델배너: 배너('high') }), 몫: 몫충분 });
  api.지적표고치기(g5.폴더, 표 => { const x = 표.지적.find(y => y.출처 === 'GPT'); x.처리 = '한계'; x.이유 = '범위 밖'; x.재확인 = { 묶음: 'r2', 닫힘: true }; x.승인 = { 누가: '유호님', 때: '2026-12-12' }; });
  const g5앞 = fs.readFileSync(path.join(g5.폴더, '지적표.json'), 'utf8');
  let g5부름 = 0;
  await api.GPT보내기(g5.폴더, g5.목록, { call: async () => { g5부름++; throw new Error('안 부름'); }, 몫: 몫충분 });
  assert.equal(g5부름, 0, '이미 읽은 묶음은 건너뛴다');
  assert.equal(fs.readFileSync(path.join(g5.폴더, '지적표.json'), 'utf8'), g5앞, 'GB5: 재확인 · 승인 이력이 바이트 그대로 남는다');
  const g5지적 = api.지적표읽기(g5.폴더).지적.find(y => y.출처 === 'GPT');
  assert.deepEqual([g5지적.재확인, g5지적.승인], [{ 묶음: 'r2', 닫힘: true }, { 누가: '유호님', 때: '2026-12-12' }]);

  // GB6: 일상 API 경로 응답 검증 거절은 Pro 한도가 아니다 — 남은 묶음 전송을 멈추지 않는다
  const g6 = await 일상준비('v11-gb6');
  const g6부른 = [];
  await api.GPT보내기(g6.폴더, g6.목록, {
    call: async a => {
      const 묶음 = g6부른.length === 0 ? 'A' : 'B';
      g6부른.push(묶음);
      const 기록 = await 답하기([], { selectedModel: 묶음 === 'A' ? 'gpt-6.3-astra-high · API 크레딧 synk.yuh' : 'gpt-6.3-astra-high · 본 계정(~/.codex)', 모델확인: 'cli-banner', 모델배너: 배너('high') })(a);
      return 묶음 === 'A' ? { ...기록, API크레딧: { 조직: 'synk.yuh', 어림USD: 0.1, 정산: true } } : 기록;
    },
    몫: 몫충분,
  });
  assert.deepEqual(g6부른, ['A', 'B'], 'GB6: A의 검증 거절 뒤에도 B를 보낸다');
  const [g6A, g6B] = api.결과들읽기(g6.폴더, g6.목록, 'GPT');
  assert.equal(g6A.상태, '실패');
  assert.match(g6A.오류, /아스트라 응답은 무료 API 크레딧 경로를 허용하지 않는다/);
  assert.equal(g6B.상태, '읽음');

  // GB4 · B1: 비봉인 묶음에서 A가 다른 프로세스의 일상 high로 읽힌 채 GPT --아스트라를 돌리면 아스트라요청불일치로 종료 1
  const g4 = await 일상준비('v11-gb4');
  await api.GPT보내기(g4.폴더, g4.목록, { 고른: ['A'], call: 답하기([], { selectedModel: 'gpt-6.3-astra-high · 본 계정(~/.codex)', 모델확인: 'cli-banner', 모델배너: 배너('high') }), 몫: 몫충분 });
  assert.equal(api.묶음상태들(g4.폴더, g4.목록, 'GPT')[0].상태, '읽음', '일상 기준으로는 A가 읽음');
  assert.ok(api.아스트라응답위반사유(api.결과들읽기(g4.폴더, g4.목록, 'GPT')[0]), '--아스트라 기준으로는 A가 위반');
  // 다른 프로세스가 A를 보내는 중이라 이번 실행은 A를 건너뛰고, B를 보내는 사이에 그 프로세스가 A를 일상 high로 마치고 표시를 지운다
  const A표시 = path.join(g4.폴더, 'GPT-A.보내는중.json'), B표시 = path.join(g4.폴더, 'GPT-B.보내는중.json');
  const 남 = spawn(process.execPath, ['-e', "const fs=require('fs');const [a,b]=process.argv.slice(1);setInterval(()=>{if(fs.existsSync(b)){fs.rmSync(a,{force:true});process.exit(0);}},20);setTimeout(()=>process.exit(0),120000);", A표시, B표시], { windowsHide: true, stdio: 'ignore' });
  t.after(() => { try { 남.kill(); } catch { /* 이미 끝남 */ } });
  fs.writeFileSync(A표시, JSON.stringify({ 묶음: 'A', pid: 남.pid, 표: 'other', 보낸때: new Date().toISOString() }));
  const 명령 = await new Promise(resolve => {
    const c = spawn(process.execPath, [path.join(root, 'tools/검수묶음.mjs'), 'GPT', g4.폴더, '--아스트라'], { env: { ...process.env, FAKE_P11_DELAY: '1500' }, windowsHide: true });
    let 출력 = '', 알림 = '';
    c.stdout.on('data', d => { 출력 += d; });
    c.stderr.on('data', d => { 알림 += d; });
    const 시계 = setTimeout(() => c.kill(), 120_000);
    c.on('close', code => { clearTimeout(시계); resolve({ 종료: code, 출력, 알림 }); });
  });
  남.kill();
  const g4결과 = api.결과들읽기(g4.폴더, g4.목록, 'GPT');
  assert.equal(g4결과[1].상태, '읽음', `B는 --아스트라 xhigh로 읽힌다: ${명령.알림.slice(-600)}`);
  assert.equal(g4결과[1].수준, 'xhigh');
  assert.match(명령.알림, /묶음 A: 다른 프로세스/);
  assert.equal(fs.existsSync(A표시), false, '다른 프로세스는 B를 보내는 사이에 A를 마쳤다');
  assert.match(명령.출력, /GPT A 읽음 · B 읽음/, '묶음 상태만으로는 둘 다 읽음이다');
  assert.equal(명령.종료, 1, `GB4: 일상 high로 채운 A가 섞이면 --아스트라 실행은 비정상 종료한다\n${명령.출력}\n${명령.알림.slice(-800)}`);
});

test('12) all-astra63 배치1 v2 r2 회귀: 일상 정본도 공식 배너로 실제 모델 증명(GA2) · 일상 저장본 배너 · 사건 · 확인 증거 대조(GA3/A1) · 건너뛴 묶음의 빠진 지적표 복구(GA1)', async t => {
  const api = await tool();
  const 옛환경 = Object.fromEntries(['SYNK_GPT_REVIEW_MODEL', 'CODEX_BIN', 'CODEX_HOME', 'CODEX_BAKE_DIR', 'FAKE_P11_MODE'].map(k => [k, process.env[k]]));
  t.after(() => { for (const [k, v] of Object.entries(옛환경)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  const r = 임시저장소(t, { 'a.js': 'a=1\n', 'b.js': 'b=1\n' });
  r.쓰기('a.js', `a=${JSON.stringify('가'.repeat(6000))}\n`);
  r.쓰기('b.js', `b=${JSON.stringify('나'.repeat(6000))}\n`);
  const 가짜 = path.join(r.뿌리, 'fake-codex-p12.mjs');
  fs.writeFileSync(가짜, 가짜코덱스글);
  Object.assign(process.env, { CODEX_BIN: 가짜, CODEX_HOME: path.join(r.뿌리, '다른계정'), CODEX_BAKE_DIR: path.join(r.뿌리, '굽기장부없음') });
  const 일상준비 = 이름 => api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 등급: '일상', 바탕: r.바탕, 크기: 30000 });
  const 일상부르기 = () => api.GPT부르기({ prompt: 'p\n자료 끝 표식: END_X\n', schema: api.답꼴, 설정: api.GPT검수설정(null), timeoutMs: 30_000 });

  // GA2: 일상 gpt-6.3-astra · high 호출도 --json 대신 공식 CLI 배너로 실제 모델을 증명한다 — 배너 없음 · Sol 배너는 요청 모델로 채우지 않고 바로 거절
  assert.equal(api.GPT검수설정(null).아스트라 === true, false, '일상 설정은 봉인 호출이 아니다');
  process.env.FAKE_P11_MODE = 'nobanner';
  await assert.rejects(일상부르기, /실제 응답 모델·추론 수준을 보고하지 않았다\(모델: 없음[^)]*\) — 일상 아스트라 모델 확인 불가/, '배너 없는 일상 응답 거절');
  process.env.FAKE_P11_MODE = 'solbanner';
  await assert.rejects(일상부르기, /시작 배너의 실제 모델\(gpt-6\.2-sol\)이 정본 아스트라\(gpt-6\.3-astra\)가 아니다 — 일상 아스트라 모델 확인 불가/, 'Sol 배너 일상 응답 거절');
  process.env.FAKE_P11_MODE = 'ok';
  const 정상 = await 일상부르기();
  assert.equal(정상.모델확인, 'cli-banner');
  assert.equal(정상.모델배너, 'workdir: /tmp\nmodel: gpt-6.3-astra\nreasoning effort: high');
  assert.equal(정상.수준, 'high', '일상은 high를 그대로 받는다(봉인 xhigh 기준은 핵심 봉인 호출에만)');
  assert.match(정상.selectedModel, /^gpt-6\.3-astra-high · /);
  assert.equal(api.일상아스트라위반사유({ 상태: '읽음', 답: { findings: [] }, 모델: 정상.selectedModel, 수준: 정상.수준, 모델설정: api.GPT검수설정(null), 모델확인: 정상.모델확인, 모델배너: 정상.모델배너 }), null, '정상 배너 응답은 일상 저장 검증도 통과');

  // GA3 · A1: 일상 저장본은 표시 모델만이 아니라 배너 · 사건 · 확인 증거까지 대조한다
  const g = await 일상준비('v12-ga3');
  await api.GPT보내기(g.폴더, g.목록, { call: a => api.GPT부르기({ ...a, timeoutMs: 30_000 }), 몫: 몫충분 });
  await api.아르곤보내기(g.폴더, g.목록, { call: 답하기(), 몫: 몫충분 });
  const g파일 = path.join(g.폴더, 'GPT-A.json');
  const 원본 = JSON.parse(fs.readFileSync(g파일, 'utf8'));
  assert.equal(원본.상태, '읽음');
  assert.equal(원본.모델확인, 'cli-banner', '실제 GPT보내기 → GPT부르기 일상 저장본은 cli-banner 증거를 남긴다');
  assert.match(원본.모델배너, /^model: gpt-6\.3-astra$/m);
  assert.deepEqual(api.검수확인(g.폴더).사유, [], '대조군: 정상 일상 배너 저장본은 통과');
  const Sol배너 = 'model: gpt-6.2-sol\nreasoning effort: high';
  const { 모델설정: _설정, 모델: _모델, ...메타없음 } = 원본;
  for (const [뜻, 위조, 사유] of [
    ['① 표시는 6.3 high인데 배너는 Sol', { ...원본, 모델: 'gpt-6.3-astra-high · 본 계정(~/.codex)', 모델배너: Sol배너 }, /CLI 배너가 정본 아스트라가 아니다/],
    ['② 확인 · 배너 · 사건 증거 전무', (() => { const { 모델확인, 모델배너, 모델사건, ...x } = 원본; return { ...x, 모델: 'gpt-6.3-astra-high · 본 계정(~/.codex)' }; })(), /실제 모델 확인 증거\(cli-banner · cli-event\)가 없다/],
    ['②-1 모델확인 임의 글', { ...원본, 모델확인: 'cli-args' }, /실제 모델 확인 증거/],
    ['②-2 cli-banner인데 배너 원문 없음', (() => { const { 모델배너, ...x } = 원본; return x; })(), /CLI 배너 원문이 저장되지 않았다/],
    ['②-3 cli-event인데 사건 원문 없음', (() => { const { 모델배너, ...x } = 원본; return { ...x, 모델확인: 'cli-event' }; })(), /CLI 사건 원문이 저장되지 않았다/],
    ['②-4 배너는 정본인데 사건은 Sol', { ...원본, 모델사건: JSON.stringify({ type: 'turn.started', model: 'gpt-6.2-sol', model_reasoning_effort: 'high' }) }, /CLI 모델 사건이 정본 아스트라가 아니다/],
    ['③ 모델설정 · 모델 없이 Sol 배너만', { ...메타없음, 모델배너: 'model: gpt-6.2-sol' }, /실제 응답 모델이 기록되지 않았다/],
    ['③-1 모델설정 · 모델 · 확인 없이 Sol 배너만', (() => { const { 모델확인, ...x } = 메타없음; return { ...x, 모델배너: 'model: gpt-6.2-sol' }; })(), /실제 응답 모델이 기록되지 않았다/],
    ['③-2 GA1 · GA2 메타 · 배너 · 사건 없이 cli-banner 표시만 남은 읽음 응답', (() => { const { 모델배너, 모델사건, ...x } = 메타없음; return { ...x, 상태: '읽음', 모델확인: 'cli-banner' }; })(), /실제 응답 모델이 기록되지 않았다/],
    ['③-3 GA1 메타 · 배너 · 사건 없이 cli-event 표시만 남은 읽음 응답', (() => { const { 모델배너, 모델사건, ...x } = 메타없음; return { ...x, 상태: '읽음', 모델확인: 'cli-event' }; })(), /실제 응답 모델이 기록되지 않았다/],
    ['③-4 GA3 모델설정 · 모델 · 배너 · 사건 · 확인 전부 없는 읽음 응답', (() => { const { 모델배너, 모델사건, 모델확인, ...x } = 메타없음; return { ...x, 상태: '읽음' }; })(), /실제 응답 모델이 기록되지 않았다/],
  ]) {
    assert.match(api.일상아스트라위반사유(위조) || '', 사유, 뜻);
    assert.ok(api.GPT아스트라검증위반사유(g.목록, 위조), `${뜻}: 단일 검증 입구도 거절`);
    fs.writeFileSync(g파일, JSON.stringify(위조));
    assert.equal(api.묶음상태들(g.폴더, g.목록, 'GPT')[0].상태, '아스트라 불일치', 뜻);
    assert.equal(api.검수확인(g.폴더).통과, false, `${뜻}: 검수확인 거절`);
  }
  // 답 없는 한도 · 오류 기록은 증거가 없어도 불일치로 치지 않는다(정상 한도 기록 보존)
  assert.equal(api.일상아스트라위반사유({ 상태: '막힘', 모델: 'gpt-6.3-astra-high · 본 계정(~/.codex)', 모델설정: { 모델: 'gpt-6.3-astra', 추론: 'high' }, 오류: 'GPT 한도(quota)' }), null);
  // 비아스트라(luna --json 사건) 저장본은 일상 아스트라 검증에 들어가지 않는다
  assert.equal(api.일상아스트라위반사유({ 상태: '읽음', 답: { findings: [] }, 모델: 'gpt-6-luna-high · 본 계정', 모델설정: { 모델: 'gpt-6-luna', 추론: 'high' }, 모델확인: 'cli-event', 모델사건: JSON.stringify({ type: 'turn.started', model: 'gpt-6-luna', model_reasoning_effort: 'high' }) }), null);
  fs.writeFileSync(g파일, JSON.stringify(원본));
  assert.deepEqual(api.검수확인(g.폴더).사유, [], '원본으로 되돌리면 다시 통과');

  // GA1: GPT-A.json에 P1 지적이 저장된 뒤 지적표에 넣기 전에 끊긴 묶음은, 다음 일반 실행이 A를 다시 부르지 않고 지적표에 복구한다
  const f = await 일상준비('v12-ga1');
  await api.GPT보내기(f.폴더, f.목록, { call: 답하기([지적하나('a.js:1', 'GPT A P1')]), 몫: 몫충분 });
  // B 지적에는 처리 · 재확인 · 승인을 적어 둔다 — 복구 실행에서도 바이트 그대로 남아야 한다
  api.지적표고치기(f.폴더, 표 => {
    const b = 표.지적.find(y => y.출처 === 'GPT' && y.묶음 === 'B');
    b.처리 = '한계'; b.이유 = '범위 밖'; b.재확인 = { 묶음: 'r2', 닫힘: true }; b.승인 = { 누가: '유호님', 때: '2026-12-12' };
  });
  const B앞 = api.지적표읽기(f.폴더).지적.find(y => y.출처 === 'GPT' && y.묶음 === 'B');
  // 끊김 흉내: GPT-A.json은 그대로 두고 지적표에서 A의 GPT 지적만 뺀다
  api.지적표고치기(f.폴더, 표 => { 표.지적 = 표.지적.filter(y => !(y.출처 === 'GPT' && y.묶음 === 'A')); });
  assert.equal(api.지적표읽기(f.폴더).지적.some(y => y.출처 === 'GPT' && y.묶음 === 'A'), false);
  assert.doesNotMatch(fs.readFileSync(path.join(f.폴더, '지적표.md'), 'utf8'), /^\| GA1 \|/m);
  let 부름 = 0;
  const 알림 = [];
  await api.GPT보내기(f.폴더, f.목록, { call: async () => { 부름++; throw new Error('안 부름'); }, 몫: 몫충분, 알리기: m => 알림.push(m) });
  assert.equal(부름, 0, '이미 읽은 묶음은 다시 부르지 않는다');
  const A복구 = api.지적표읽기(f.폴더).지적.filter(y => y.출처 === 'GPT' && y.묶음 === 'A');
  assert.deepEqual(A복구.map(y => [y.번호, y.등급, y.위치, y.문제]), [['GA1', 'P1', 'a.js:1', 'GPT A P1']], 'GA1: 빠진 P1 지적이 지적표에 복구된다');
  assert.match(fs.readFileSync(path.join(f.폴더, '지적표.md'), 'utf8'), /^\| GA1 \| P1 \| a\.js:1 \| GPT A P1/m, 'GA1: 지적표.md에도 복구된다');
  assert.ok(알림.some(m => /묶음 A: 결과 파일의 지적이 지적표에 빠져 있어 다시 넣는다/.test(m)), 알림.join('\n'));
  assert.deepEqual(api.지적표읽기(f.폴더).지적.find(y => y.출처 === 'GPT' && y.묶음 === 'B'), B앞, '이미 반영된 B의 처리 · 재확인 · 승인은 그대로 보존된다');
  // 한 번 더 돌리면 모두 반영돼 있으니 지적표를 건드리지 않는다
  const 표앞 = fs.readFileSync(path.join(f.폴더, '지적표.json'), 'utf8');
  await api.GPT보내기(f.폴더, f.목록, { call: async () => { 부름++; throw new Error('안 부름'); }, 몫: 몫충분 });
  assert.equal(부름, 0);
  assert.equal(fs.readFileSync(path.join(f.폴더, '지적표.json'), 'utf8'), 표앞, '반영이 끝난 뒤의 일반 실행은 지적표를 바이트 그대로 둔다');
});
