// 정책 판 11(2026-12-09 개편: 일상/핵심 백엔드 이원화 · 일상 Opus 5.5 단발 교차 · 핵심 아스트라/Fable/카본 정면 교차 · 무검수 전면 차단 · 3줄 한계 잣대 · r2 누락/골대이동 방지) 종합 시험.
// 실제 모델 CLI · 네트워크 · 실계정 폴더를 부르지 않고 가짜 호출기 · 임시 git 저장소로만 끝까지 검증한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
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

function 답하기(findings = [], { selectedModel = null, 모델확인, 모델배너 } = {}) {
  const 자동배너 = selectedModel && /gpt-6\.3-astra/i.test(selectedModel) && !/API\s*크레딧/i.test(selectedModel) && 모델확인 === undefined;
  return async ({ prompt }) => {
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
      ...(자동배너 ? { 모델확인: 'cli-banner', 모델배너: 'model: gpt-6.3-astra\nreasoning effort: xhigh' } : {}),
      ...(모델확인 !== undefined ? { 모델확인 } : {}),
      ...(모델배너 !== undefined ? { 모델배너 } : {}),
      invocationStarted: true,
      usage: { input_tokens: 10 },
    };
  };
}

function 다시답하기({ findings = [], resolved = true, selectedModel = null, 모델확인, 모델배너 } = {}) {
  const 자동배너 = selectedModel && /gpt-6\.3-astra/i.test(selectedModel) && !/API\s*크레딧/i.test(selectedModel) && 모델확인 === undefined;
  return async ({ prompt }) => {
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
      ...(자동배너 ? { 모델확인: 'cli-banner', 모델배너: 'model: gpt-6.3-astra\nreasoning effort: xhigh' } : {}),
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

test('2) 일상 백엔드 GPT 작성: Claude(Opus 5.5) 단발 · Fable 미호출 · 한도 시 카본 대체 · 둘 다 막히면 무검수 차단', async t => {
  const api = await tool(), 증명 = await proofMod();
  const saved = process.env.SYNK_CLAUDE_REVIEW_MODEL;
  delete process.env.SYNK_CLAUDE_REVIEW_MODEL;
  t.after(() => { if (saved === undefined) delete process.env.SYNK_CLAUDE_REVIEW_MODEL; else process.env.SYNK_CLAUDE_REVIEW_MODEL = saved; });

  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');

  // 2a) GPT 작성 일상 백엔드 → Claude보내기가 Fable 5.2가 아니라 claude-opus-5-5를 기본 호출
  const gp = await api.준비하기({ 이름: 'v11-gpt-routine', 폴더: path.join(r.뿌리, 'v11-gpt-routine'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'GPT', 바탕: r.바탕 });
  let 부른모델 = null;
  await api.Claude보내기(gp.폴더, gp.목록, { call: async a => { 부른모델 = a.model; return 답하기()(a); } });
  assert.equal(부른모델, 'claude-opus-5-5', '일상 백엔드는 Fable 5.2 대신 Opus 5.5를 기본 호출');
  assert.deepEqual(api.검수확인(gp.폴더).사유, [], 'GPT 1차 중복 없이 Claude Opus 5.5 단발 통과');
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

test('4) 일상 백엔드 네온 작성: GPT+카본 2자(Fable 미사용) · GPT 막힘 시 같은 회사 카본 단독 차단 → 타사 Opus 5.5 필수', async t => {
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

  // 타사 Claude(Opus 5.5)가 읽으면 통과
  let 부른모델 = null;
  await api.Claude보내기(ne.폴더, ne.목록, { call: async a => { 부른모델 = a.model; return 답하기()(a); } });
  assert.equal(부른모델, 'claude-opus-5-5');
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
  const gpCore = await api.준비하기({ 이름: 'v11-gpt-core', 폴더: path.join(r.뿌리, 'v11-gpt-core'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'GPT', 등급: '핵심', 바탕: r.바탕 });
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
  const clCore = await api.준비하기({ 이름: 'v11-cl-core', 폴더: path.join(r.뿌리, 'v11-cl-core'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Claude', 등급: '핵심', 바탕: r.바탕 });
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
    assert.throws(() => api.CLAUDE검수설정('high', 'claude-opus-5-5', { 핵심백엔드: true }), /Opus 5\.5 직접 지정은 허용하지 않는다/);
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
    const core = await api.준비하기({ 이름: 'v11-core-ext', 폴더: path.join(r.뿌리, 'v11-core-ext'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'GPT', 등급: '핵심', 바탕: r.바탕 });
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
