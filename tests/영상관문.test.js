'use strict';
// 영상 관문(/굽기전검수 · /마감작업, 2026-11-12 유호님 「둘 다 세팅」) — 관문 워크플로 .claude/workflows/video-gate.js를
//   가짜 agent로 모의 실행해 본다: 검수자 하나가 여는 그림 30장 한도 · P0 · P1만 반박 · 「아님」을 두 번 들어야 기각 · 컷별 판정 순위 ·
//   Fable 5.2가 아닌 답이면 결과를 안 씀 · 결과 없는 관점은 빠짐에 남음 · 다시 검수는 고친 자리만 ·
//   다시 검수의 컷별 표는 지난 번호를 「지난 F12」로 가르고 지난 P0 · P1 「그대로」만 컷 판정에 넣음(11-17, 실제 사례 데이터로 표 셈만 떼어 돌린다).
//   그리고 스킬 두 장 · 판 도구 · synk-video 한 장 · 운영 원칙 · .gitignore가 서로를 가리키는지 본다.
//   판 도구(tools/영상관문판.py)의 마감 판은 ffmpeg가 있어야 돌아 여기서는 돌리지 않는다 — PC에서 실제 편으로 확인한다(11-12 yuhobuilds 55초).
//   굽기 전 판은 numpy · Pillow만 있으면 돌아, 끝 그림(11-30)의 판목록 모양은 작은 편을 지어 실제로 돌려 본다(없으면 건너뜀).
//   마감의 귀(12-05 오리진 장 261205-ALL-video-gate-hear-and-compare 2부)를 붙인 자리만은 ffmpeg가 있으면 소리 없는 작은 편으로 마감 판을 지어
//   고치기 전 판 도구(git blob)와 견준다 — 설정의 「마감관문에서돌림」이 거짓이면 글자까지 같고, 참이면 「도구」에 마감귀의 끝 코드와 수만 더한다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 뿌리 = path.join(__dirname, '..');
const 읽기 = rel => fs.readFileSync(path.join(뿌리, rel), 'utf8');
const 워크플로 = '.claude/workflows/video-gate.js';
// 판 도구가 판목록에 새로 싣는 칸(origin-261205-video-gate-d GA1 · GC6) — 고치기 전 판 도구와 견줄 때 뺀다
const 새판칸빼기 = j => { const o = { ...j }; for (const k of ['메모자리', '최종지문', '마감귀', '컷표지문']) delete o[k]; return o; };
const 소스 = 읽기(워크플로);

function 메타() {
  // 줄끝은 CRLF도 받는다 — core.autocrlf=true인 윈도 작업본은 따라가기 뒤 CRLF로 풀린다(11-12 이 PC에서만 깨졌다, CI 리눅스는 LF)
  const m = 소스.match(/^export const meta = (\{[\s\S]*?\r?\n\})\r?\n/m);
  assert.ok(m, 'meta 블록을 못 찾음');
  return new Function(`return ${m[1]}`)();
}

function 실행기() {
  const 몸 = 소스.replace(/^export const meta =/m, 'const meta =');
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  return new AsyncFunction('agent', 'parallel', 'pipeline', 'phase', 'log', 'args', 'budget', 'workflow', 몸);
}

function 가짜판(n) {
  const 컷 = Array.from({ length: n }, (_, i) => ({
    cut: `C${i + 1}`,
    장면: i < n / 2 ? '낮' : '밤',
    인물: i % 4 === 3 ? [] : ['수아'],
    그림: [`C:/편/검수/마감_1/판/띠_C${i + 1}.jpg`],
    움직임: '',
  }));
  const 판 = k => Array.from({ length: k }, (_, i) => i);
  return {
    끝코드: 0,
    컷,
    기준: [
      { 종류: '장면', 이름: '낮', 그림: 'C:/편/검수/마감_1/판/기준_장면_낮.jpg' },
      { 종류: '장면', 이름: '밤', 그림: 'C:/편/검수/마감_1/판/기준_장면_밤.jpg' },
      { 종류: '인물', 이름: '수아', 그림: 'C:/편/검수/마감_1/판/기준_인물_수아.jpg' },
    ],
    판: {
      전체: 판(Math.ceil(n / 8)).map(i => `C:/편/검수/마감_1/판/전체_${i + 1}.jpg`),
      장면: ['C:/편/검수/마감_1/판/장면_낮_1.jpg', 'C:/편/검수/마감_1/판/장면_밤_1.jpg'],
      얼굴: ['C:/편/검수/마감_1/판/얼굴_수아_1.jpg'],
      끝: 'C:/편/검수/마감_1/판/끝.jpg',
    },
    숫자: 'C:/편/검수/마감_1/판/숫자.json',
    살펴볼움직임: ['C3'],
    도구: [{ 이름: '컷연속성검사', 끝코드: 2, 요약: '걸림 0 · 확인 1' }],
    못함: [],
  };
}

const 지적들 = prompt => JSON.parse(prompt.slice(prompt.indexOf('지적:\n[') + 4));
const 그림수 = prompt => new Set(prompt.match(/[A-Za-z]:[\\/][^\s"'`]+?\.jpe?g/g) || []).size;

// 하네스가 실제로 돌려주는 꼴 — 영문 틀(칸 설명 맨 앞의 「한글」로 짝을 찾는다)대로 칸 이름을 영문으로 바꾼다(11-15 서울로 마감 관문 400)
function 영문으로(v, 틀) {
  if (v == null || !틀) return v;
  if (Array.isArray(v)) return v.map(x => 영문으로(x, 틀.items));
  if (typeof v !== 'object' || !틀.properties) return v;
  const 짝 = {};
  for (const [ek, pt] of Object.entries(틀.properties)) { const m = /^「(.+?)」 칸/.exec(pt.description || ''); 짝[m ? m[1] : ek] = [ek, pt]; }
  const out = {};
  for (const [k, x] of Object.entries(v)) { const [ek, pt] = 짝[k] || [k, null]; out[ek] = 영문으로(x, pt); }
  return out;
}

// 판 도구가 git으로 물은 메모 자리 판정(GA1 — origin-261205-video-gate-d) — 판이 「메모자리」를 따로 주지 않으면 args.출력이 무시되는 자리라고 답한다
// 판 도구는 워크플로가 쓸 메모 파일을 하나하나 물어 「확인한것」에 적는다(origin-261205-video-gate-e GA3)
// 견줌만 · 비공개 회차는 결과.json · 보고.md도 물어야 한다(origin-261205-…-close-r2 GA6) — 판 도구가 물은 것처럼 함께 적는다
const 쓸메모 = 판 => ['메모/이야기_맹검.md', '메모/관문메모.md', '판/판목록.json', '판/판_검사견본.png', '결과.json', '보고.md', ...(Array.isArray(판.견줌) ? 판.견줌 : []).flatMap(k => (k.차림 || []).flatMap(c => (c.묶음 || []).map(b => `메모/견줌_${String(k.칸).replace(/\s+/g, '')}_${c.차림}_${b.묶음}.txt`)))];
const 받는자리 = (판, 출력) => ('메모자리' in 판 ? 판 : { 메모자리: { 자리: 출력, 됨: true, 까닭: '', 확인한것: 쓸메모(판) }, ...판 });
// 기본 관점은 판의 컷을 모두 봤다고 답한다(GA2 — 본컷에 빠진 컷이 있으면 모델 확인이 맞음이 아니다)
const 모든컷 = 판 => () => (Array.isArray(판 && 판.컷) ? 판.컷.map(c => c.cut) : []);
async function 돌리기({ 판 = 가짜판(12), 훑기답 = () => [], 반박답 = () => ({}), 비평답 = () => [], 덧 = {}, 모델 = 'claude-fable-5-2', 빈관점 = null, 영문답 = false, 본컷답 = 모든컷(판), 훑기덧 = () => ({}), 비평덧 = {} } = {}) {
  const 부름 = [];
  const 로그 = [];
  const agent = async (prompt, opts = {}) => { const r = await 답하기(prompt, opts); return 영문답 ? 영문으로(r, opts.schema) : r; };
  const 답하기 = async (prompt, opts = {}) => {
    부름.push({ prompt, opts });
    if (opts.phase === '준비') return 받는자리(판, args.출력);
    if (opts.phase === '훑기') return 빈관점 && opts.label.startsWith(빈관점) ? null : { 모델, 본컷: 본컷답(opts.label), 지적: 훑기답(opts.label, prompt), ...훑기덧(opts.label) };
    if (opts.phase === '반박') {
      const 차례 = Number(opts.label.match(/반박 (\d)/)[1]);
      return { 모델, 판정: 지적들(prompt).map(f => ({ id: f.id, 까닭: '봄', ...반박답(f, 차례) })).filter(x => x.답) };
    }
    if (opts.phase === '빠진 것') return { 모델, 빠짐: [], 지적: 비평답(), ...비평덧 };
    if (opts.phase === '기록') {
      const j = JSON.parse(prompt.slice(prompt.lastIndexOf('JSON:\n') + 6));
      부름.at(-1).결과 = j;
      return { 결과파일: 'C:/편/검수/마감_1/결과.json', 보고파일: 'C:/편/검수/마감_1/보고.md', 지적수: j.지적.length, 컷수: j.컷별.length };
    }
    throw new Error(`모르는 phase ${opts.phase}`);
  };
  const parallel = thunks => Promise.all(thunks.map(t => t().catch(() => null)));
  const args = {
    관문: '마감', 편: 'C:/편', 컷표: 'C:/편/컷표.json', 출력: 'C:/편/검수/마감_1', 판폴더: 'C:/편/검수/마감_1/판', 최종: 'C:/편/최종.mp4', ...덧,
  };
  const 반환 = await 실행기()(agent, parallel, async () => [], () => {}, m => 로그.push(m), args, { total: null, spent: () => 0, remaining: () => Infinity }, async () => null);
  const 기록 = 부름.find(b => b.opts.phase === '기록');
  return { 반환, 부름, 로그, 결과: 기록 && 기록.결과 };
}

const 지적 = (컷, 등급, 고칠곳, 무엇 = '본 것') => ({ 컷, 등급, 무엇, 근거: [`C:/편/검수/마감_1/판/띠_${컷}.jpg`], 고칠곳, 고칠법: '다시' });

test('meta는 순수 리터럴이고, 스크립트의 phase 이름이 모두 meta에 있다', () => {
  const m = 메타();
  assert.equal(m.name, 'video-gate');
  const 이름 = new Set(m.phases.map(p => p.title));
  const 쓴 = [...소스.matchAll(/phase\('([^']+)'\)|phase: '([^']+)'/g)].map(x => x[1] || x[2]);
  assert.ok(쓴.length >= 5);
  for (const p of 쓴) assert.ok(이름.has(p), `meta.phases에 없는 phase: ${p}`);
});

test('다시 돌리기(resume)를 깨는 Date.now · Math.random · 인자 없는 new Date()를 쓰지 않는다', () => {
  assert.doesNotMatch(소스, /Date\.now\(|Math\.random\(|new Date\(\)/);
});

test('검수자 하나가 여는 그림은 30장을 넘지 않고, 컷 관점이 모든 컷을 덮는다', async () => {
  const 판 = 가짜판(70);
  const { 부름 } = await 돌리기({ 판 });
  const 훑기 = 부름.filter(b => b.opts.phase === '훑기');
  for (const b of 훑기) assert.ok(그림수(b.prompt) <= 30, `${b.opts.label}가 그림 ${그림수(b.prompt)}장을 연다`);
  const 컷관점 = 훑기.filter(b => b.opts.label.startsWith('컷 전수'));
  assert.ok(컷관점.length >= 3, '70컷인데 컷 관점이 셋보다 적다');
  const 덮음 = new Set(컷관점.flatMap(b => [...b.prompt.matchAll(/띠_(C\d+)\.jpg/g)].map(x => x[1])));
  assert.equal(덮음.size, 70);
  for (const 라벨 of ['컷 사이', '얼굴', '이야기']) assert.ok(훑기.some(b => b.opts.label.startsWith(라벨)), `${라벨} 관점이 없다`);
});

// 11-20 GPT 검수(영상감정앵글검사-20261120 GA8) — 컷 사이 관점이 판을 묶음으로 나눌 때 경계의 두 판이 서로 다른 검수자에게 갈라져,
//   그 자리의 이웃 컷(크기 · 높이 · 방향이 같은가)을 함께 보는 요청이 없었다. 뒤 묶음은 앞 묶음의 마지막 판부터 연다.
test('컷 사이 관점 — 묶음이 갈라지는 자리의 이웃 두 판은 한 검수자가 함께 연다(30장 한도는 그대로)', async () => {
  const 판 = 가짜판(12);
  판.판.장면 = Array.from({ length: 29 }, (_, i) => `C:/편/검수/마감_1/판/장면_${i + 1}.jpg`);
  const { 부름 } = await 돌리기({ 판 });
  const 사이 = 부름.filter(b => b.opts.phase === '훑기' && b.opts.label.startsWith('컷 사이'));
  assert.ok(사이.length >= 2, '29판인데 컷 사이 관점이 하나다');
  const 든판 = 사이.map(b => new Set([...b.prompt.matchAll(/장면_(\d+)\.jpg/g)].map(x => Number(x[1]))));
  for (let i = 1; i < 29; i++) assert.ok(든판.some(s => s.has(i) && s.has(i + 1)), `장면 판 ${i}과 ${i + 1}을 함께 여는 컷 사이 관점이 없다`);
  for (const b of 사이) assert.ok(그림수(b.prompt) <= 30, `${b.opts.label}가 그림 ${그림수(b.prompt)}장을 연다`);
  assert.equal(new Set(든판.flatMap(s => [...s])).size, 29, '모든 판이 든다');
});

test('준비 · 기록만 Sonnet이고, 검수자는 모델을 정하지 않아 세션 모델(Fable 5.2)을 물려받는다', async () => {
  const { 부름 } = await 돌리기({ 훑기답: l => (l.startsWith('컷 전수') ? [지적('C1', 'P1', '영상만')] : []), 반박답: () => ({ 답: '맞음' }) });
  for (const b of 부름) {
    if (b.opts.phase === '준비' || b.opts.phase === '기록') assert.equal(b.opts.model, 'sonnet', b.opts.label);
    else assert.equal(b.opts.model, undefined, `${b.opts.label}가 모델을 정했다 — 관문 검수자는 Fable 5.2 검수 세션의 모델을 그대로 물려받아야 한다`);
  }
  assert.ok(부름.some(b => b.opts.phase === '반박'));
});

test('P0 · P1만 반박하고, 「아님」은 두 번 들어야 기각된다 — 갈리면 확인', async () => {
  const 훑기답 = l => (l.startsWith('컷 전수 1')
    ? [지적('C1', 'P0', '시작 그림부터', '가'), 지적('C2', 'P1', '영상만', '나'), 지적('C3', 'P1', '편집', '다'), 지적('C4', 'P2', '편집', '라'), 지적('C5', 'P1', '영상만', '마')]
    : [])
  const 반박답 = (f, 차례) => {
    if (f.무엇 === '가') return { 답: '맞음' };
    if (f.무엇 === '나') return { 답: '아님' }; // 두 번 다 아님 → 기각
    if (f.무엇 === '다') return { 답: 차례 === 1 ? '아님' : '맞음' }; // 갈림 → 확인
    if (f.무엇 === '마') return { 답: '모름' }; // 모름 → 확인
    return {};
  };
  const { 부름, 결과 } = await 돌리기({ 훑기답, 반박답 });
  const 반박에간 = 부름.filter(b => b.opts.phase === '반박').flatMap(b => 지적들(b.prompt).map(f => f.무엇));
  assert.ok(!반박에간.includes('라'), 'P2를 반박에 보냈다');
  const 상태 = Object.fromEntries(결과.지적.map(f => [f.무엇, f.상태]));
  assert.deepEqual(상태, { 가: '유지', 나: '기각', 다: '확인', 라: '반박 안 함', 마: '확인' });
  assert.equal(결과.지적.find(f => f.무엇 === '나').반박.length, 2, '기각은 두 반박의 까닭을 남긴다');
});

test('컷별 판정은 유지 지적의 고칠곳 순위로 — 시작 그림부터 > 영상만 > 편집 > 확인 > 그대로', async () => {
  const 훑기답 = l => (l.startsWith('컷 전수')
    ? [지적('C1', 'P1', '영상만'), 지적('C1', 'P0', '시작 그림부터'), 지적('C2', 'P1', '편집'), 지적('C3', 'P1', '확인'), 지적('C4,C5', 'P1', '영상만')]
    : [])
  const { 반환, 결과 } = await 돌리기({ 훑기답, 반박답: () => ({ 답: '맞음' }) });
  const 판정 = Object.fromEntries(결과.컷별.map(c => [c.cut, c.판정]));
  assert.equal(판정.C1, '시작 그림부터');
  assert.equal(판정.C2, '편집');
  assert.equal(판정.C3, '확인');
  assert.equal(판정.C4, '영상만', '「C4,C5」 지적이 C4에 안 걸렸다');
  assert.equal(판정.C5, '영상만');
  assert.equal(판정.C6, '그대로');
  assert.ok(반환.컷별.every(c => c.판정 !== '그대로'), '반환에는 고칠 컷만 싣는다');
  assert.equal(반환.기록맞음, true);
});

test('Fable 5.2가 아닌 답이 섞이면 모델 확인이 거짓이고 알린다', async () => {
  const { 반환, 로그 } = await 돌리기({ 모델: 'claude-fable-5-1' });
  assert.equal(반환.모델확인.맞음, false);
  assert.ok(로그.some(l => /Fable 5\.2가 아닌 답/.test(l)));
  const 바름 = await 돌리기();
  assert.equal(바름.반환.모델확인.맞음, true);
  assert.equal(바름.반환.모델확인.대체, '');
});

test('Fable 한도 대체(11-14): 한도 근거를 준 판만 Opus 5.6 답을 받고, 실제로 Opus가 답했을 때만 「대체 검수」로 남긴다', async () => {
  // 근거 없이 Opus가 답하면 지금처럼 쓰지 않는다
  const 근거없음 = await 돌리기({ 모델: 'claude-opus-5-6' });
  assert.equal(근거없음.반환.모델확인.맞음, false);
  assert.equal(근거없음.반환.모델확인.대체, '');
  // 근거 + Opus 5.6 → 받고, 결과 · 로그에 대체 검수와 근거가 남는다
  const 대체 = await 돌리기({ 모델: 'claude-opus-5-6', 덧: { 한도대체: 'get_usage 주간 Fable 96% · 11-14 05:10' } });
  assert.equal(대체.반환.모델확인.맞음, true);
  assert.match(대체.반환.모델확인.대체, /^Opus 5\.6 대체 검수 — 한도 근거: get_usage 주간 Fable 96%/);
  assert.equal(대체.결과.모델확인.대체, 대체.반환.모델확인.대체, '기록에 넘긴 결과에도 같은 글이 있어야 보고.md에 적힌다');
  assert.ok(대체.로그.some(l => /Opus 5\.6 대체 검수\(Fable 한도\)/.test(l)));
  // 신규 실행은 공식 ID만 받는다 — 옛 Opus 5.5와 부분 문자열 오탐 모델은 근거가 있어도 거절한다(아스트라 GA1 · GA2)
  // Claude 5.x는 날짜 스냅샷 접미사가 없으므로 -YYYYMMDD가 붙은 ID도 거절한다(아스트라 GA1)
  for (const 모델 of ['claude-opus-5-5', 'claude-opus-5-60', 'claude-opus-5-6-20261332', 'claude-opus-5-6-20261222', 'claude-fable-5-20']) {
    const 거절 = await 돌리기({ 모델, 덧: { 한도대체: '근거' } });
    assert.equal(거절.반환.모델확인.맞음, false, 모델);
    assert.equal(거절.반환.모델확인.대체, '', 모델);
  }
  // Claude Code 1M 창 표기([1m])는 받는다
  const 일엠 = await 돌리기({ 모델: 'claude-opus-5-6[1m]', 덧: { 한도대체: '근거' } });
  assert.equal(일엠.반환.모델확인.맞음, true);
  assert.match(일엠.반환.모델확인.대체, /^Opus 5\.6 대체 검수 — 한도 근거: 근거/);
  // 근거를 줬어도 Fable이 다 답했으면 대체 검수가 아니다
  const 페이블 = await 돌리기({ 덧: { 한도대체: '옛 근거' } });
  assert.equal(페이블.반환.모델확인.맞음, true);
  assert.equal(페이블.반환.모델확인.대체, '');
  assert.ok(!페이블.로그.some(l => /대체 검수/.test(l)));
  // 근거를 줘도 그 밖의 모델(5.1 · Sonnet)은 받지 않고, 쓰지 않을 판에 대체 글을 남기지 않는다
  for (const 모델 of ['claude-fable-5-1', 'claude-sonnet-5-5']) {
    const 딴 = await 돌리기({ 모델, 덧: { 한도대체: '근거' } });
    assert.equal(딴.반환.모델확인.맞음, false, 모델);
    assert.equal(딴.반환.모델확인.대체, '', 모델);
  }
  // 빈 글 · 글이 아닌 값은 시작에서 멈춘다
  for (const 값 of ['  ', true, 3]) await assert.rejects(돌리기({ 덧: { 한도대체: 값 } }), /한도 근거/, String(값));
});

test('결과 없는 관점 · 그림 없는 컷 · 판 도구가 못 만든 것은 빠짐에 남는다(조용히 덮지 않는다)', async () => {
  const 판 = 가짜판(10);
  판.컷[9].그림 = [];
  판.못함 = ['C9: 시작 그림 없음'];
  const { 반환 } = await 돌리기({ 판, 빈관점: '얼굴' });
  assert.ok(반환.빠짐.includes('관점 결과 없음: 얼굴'));
  assert.ok(반환.빠짐.some(x => x.includes('C10')));
  assert.ok(반환.빠짐.some(x => x.includes('C9: 시작 그림 없음')));
});

test('빠진 것 찾기가 더 찾은 P0 · P1도 반박을 거친다', async () => {
  const { 부름, 결과 } = await 돌리기({ 비평답: () => [지적('C7', 'P1', '영상만', '새로 찾음')], 반박답: () => ({ 답: '맞음' }) });
  assert.ok(부름.filter(b => b.opts.phase === '반박').some(b => 지적들(b.prompt).some(f => f.무엇 === '새로 찾음')));
  assert.equal(결과.지적.find(f => f.무엇 === '새로 찾음').상태, '유지');
});

test('다시 검수는 고친 컷 · 앞결과가 있어야 하고, 고친 자리만 본다(이야기 · 빠진 것 없음)', async () => {
  await assert.rejects(() => 돌리기({ 덧: { 다시: true } }), /args\.컷/);
  const 훑기답 = l => (l.startsWith('고친 컷')
    ? [{ ...지적('C2', 'P1', '영상만', '아직'), 지난: 'F3', 상태: '그대로' }, { ...지적('C3', 'P1', '편집', '됨'), 지난: 'F4', 상태: '고쳐짐' }, { ...지적('C3', 'P1', '편집', '새것'), 상태: '새 문제' }]
    : []);
  const { 부름, 결과 } = await 돌리기({ 판: 가짜판(4), 덧: { 다시: true, 컷: ['C2', 'C3'], 앞결과: 'C:/편/검수/마감_0/결과.json' }, 훑기답, 반박답: () => ({ 답: '맞음' }) });
  const 라벨 = 부름.map(b => b.opts.label);
  assert.ok(라벨.some(l => l.startsWith('고친 컷')));
  assert.ok(!라벨.some(l => l.startsWith('이야기') || l === '빠진 것'));
  assert.deepEqual(결과.다시결과.map(f => f.상태).sort(), ['고쳐짐', '그대로']);
  assert.deepEqual(결과.지적.map(f => f.무엇), ['새것'], '「새 문제」만 새 지적이 된다');
  const 판정 = Object.fromEntries(결과.컷별.map(c => [c.cut, c.판정]));
  assert.equal(판정.C2, '영상만', '「그대로」인 지난 P1 지적은 판정에 남는다');
  assert.equal(판정.C3, '편집');
});

// 11-20 경산 「밥 뭇나」 A3 — 「밥 먹었냐」를 빈손 시늉에 맡긴 컷을 굽기 전 관문 세 번이 보고도 뜻이 읽히는지 묻지 않았다(유호님 「넣어」).
test('뜻을 전하는 박자 — 컷 전수 · 고친 컷 · 이야기 관점이 시늉에만 기댄 박자를 묻고, 굽기 전에는 이미 받은 영상도 보게 한다', async () => {
  const 글 = (부름, 머리) => 부름.filter(b => b.opts.phase === '훑기' && b.opts.label.startsWith(머리)).map(b => b.prompt).join('\n');
  const 굽기전 = await 돌리기({ 판: 가짜판(4), 덧: { 관문: '굽기전' } });
  const 컷글 = 글(굽기전.부름, '컷 전수');
  assert.match(컷글, /뜻을 전하는 박자/);
  assert.match(컷글, /손짓이나 시늉 하나로만/);
  assert.match(컷글, /C:\/편\) 받음\//, '이미 받은 영상을 찾을 편 폴더를 알려 준다');
  assert.match(글(굽기전.부름, '이야기'), /⑨ 이야기의 열쇠 박자/);
  const 다시 = await 돌리기({ 판: 가짜판(4), 덧: { 관문: '굽기전', 다시: true, 컷: ['C2'], 앞결과: 'C:/편/검수/굽기전_0/결과.json' } });
  assert.match(글(다시.부름, '고친 컷'), /③ 목록의 모든 컷\(고친 컷과 이웃 컷\)에서 뜻을 전하는 박자/);
  const 마감 = await 돌리기({ 판: 가짜판(4) });
  const 마감글 = 글(마감.부름, '컷 전수');
  assert.match(마감글, /⑧ 뜻을 전하는 박자/);
  assert.match(마감글, /띠에서 그 뜻으로 읽히나/);
});

// ── 다시 검수의 컷별 표(2026-11-17 전북 공모전 다시 검수) ──
// 보고서가 제작 세션을 잘못 이끌 뻔한 둘: ① 새 지적이 F1부터 다시 번호를 받아 지난 관문의 번호와 겹쳤고, 표가 둘을 한 목록에 섞어
// 보고서가 C27 줄(지난 F23)에 이번 F23(C24)의 고칠법을 붙였다. ② 지난 P2 · P3이 「그대로」라는 것만으로 컷이 「그림 다시」가 되어
// 진짜 P1은 세 컷인데 요약이 「그림 다시 10 · 그림 지시문 1」로 나왔다.
function 컷별표짓기() {
  // 워크플로에서 컷별 표를 만드는 구획만 떼어 돌린다 — 검수자를 띄우지 않고 사례 데이터로 표만 다시 셈한다
  const m = 소스.match(/\/\/ ── 컷별 표 셈 ──\r?\n([\s\S]*?)\/\/ ── 컷별 표 셈 끝 ──/);
  assert.ok(m, '워크플로에서 「컷별 표 셈」 구획을 못 찾음');
  return new Function(`${m[1]}\nreturn { 컷별표짓기, 지난이름 };`)();
}

test('다시 검수 사례(11-17 전북 공모전): 꼭 고칠 컷은 C11 · C21 · C23 셋이고, 지난 번호와 이번 번호가 섞이지 않는다', () => {
  const 사례 = JSON.parse(읽기('tests/fixtures/영상관문_다시사례_20261117.json'));
  // 고치기 전 표는 이 데이터로 「그림 다시 10 · 그림 지시문 1」을 냈다 — 자료가 그 사례가 맞는지부터 본다
  assert.deepEqual(사례.고치기전.판정, { '그림 다시': 10, 그대로: 12, '그림 지시문': 1 });
  const { 컷별, 셈판정, 지난셈 } = 컷별표짓기().컷별표짓기({ 컷목록: 사례.컷, 지적: 사례.지적, 다시결과: 사례.다시결과, 고칠곳: 사례.고칠곳, 다시: true });
  const 줄 = Object.fromEntries(컷별.map(c => [c.cut, c]));

  // ② 등급 — 컷 판정에는 이번에 유지한 P1과 지난 P0 · P1 「그대로」만 든다
  assert.deepEqual(컷별.filter(c => c.판정 !== '그대로').map(c => c.cut), ['C11', 'C21', 'C23']);
  assert.deepEqual(셈판정, { '그림 다시': 3, 그대로: 20 });
  assert.deepEqual(줄.C11.유지, ['F11']);
  assert.deepEqual(줄.C21.유지, ['F12']);
  assert.deepEqual(줄.C23.유지, ['F13', '지난 F65'], 'C23에는 이번 F13과 지난 관문의 F65(P1 그대로)가 함께 걸린다');
  // 지난 P2 · P3 「그대로」는 「가벼움」으로 — 고치기 전에는 이 컷들이 「그림 다시」 · 「그림 지시문」이었다
  for (const [cut, 번호] of [['C1', '지난 F68'], ['C7', '지난 F39'], ['C8', '지난 F39'], ['C19', '지난 F56'], ['C25', '지난 F70'], ['C26', '지난 F70'], ['C27', '지난 F23'], ['C27', '지난 F57'], ['C28', '지난 F66'], ['C28', '지난 F30']]) {
    assert.equal(줄[cut].판정, '그대로', `${cut}은 지난 P2 · P3만 남았다`);
    assert.ok(줄[cut].가벼움.includes(번호), `${cut}의 「가벼움」에 ${번호}가 없다`);
    assert.ok(!줄[cut].유지.includes(번호));
  }

  // ① 번호 — 지난 관문의 F23(C27)과 이번 F23(C24)은 다른 지적이다
  assert.ok(줄.C24.가벼움.includes('F23') && !줄.C24.가벼움.includes('지난 F23'));
  assert.ok(줄.C27.가벼움.includes('지난 F23') && !줄.C27.가벼움.includes('F23'));
  assert.deepEqual(줄.C27.할일, [], 'C27에는 할 일이 없다 — 이번 F23(C24)의 고칠법이 붙으면 안 된다');
  // 지난 지적의 고칠곳 · 고칠법은 다시 본 검수자가 「다시결과」에 적은 것을 그대로 싣는다
  assert.deepEqual(줄.C23.할일, [
    { 번호: 'F13', 등급: 'P1', 고칠곳: '그림 다시', 고칠법: '이번 F13(C23)의 고칠법' },
    { 번호: '지난 F65', 등급: 'P1', 고칠곳: '그림 다시', 고칠법: '지난 F65(C23)의 고칠법' },
  ]);
  // 모든 줄에서: 「지난 」이 붙지 않은 번호는 이번 지적 목록에, 붙은 번호는 다시결과에 있고, 그 컷에 걸린 것이다
  const 이번 = Object.fromEntries(사례.지적.map(f => [f.id, f]));
  const 지난 = new Set(사례.다시결과.filter(f => f.상태 === '그대로').map(f => `지난 ${f.지난}`));
  for (const c of 컷별) {
    for (const 번호 of [...c.유지, ...c.확인, ...c.가벼움]) {
      if (번호.startsWith('지난 ')) assert.ok(지난.has(번호), `${c.cut}: ${번호}가 다시결과의 「그대로」에 없다`);
      else assert.ok(이번[번호] && 이번[번호].컷.split(',').includes(c.cut), `${c.cut}: ${번호}가 이번 지적 목록의 그 컷 지적이 아니다`);
    }
    assert.deepEqual(c.할일.map(x => x.번호), c.유지, `${c.cut}: 「할일」과 「유지」의 번호가 다르다`);
    assert.equal(c.판정 === '그대로', c.유지.length === 0 && c.확인.length === 0, `${c.cut}: 판정과 할 일이 어긋난다`);
  }

  // 요약의 수가 표와 맞는다 — 이번 유지 3 + 지난 P1 그대로 1이 세 컷에 걸렸다
  // 다시결과는 34줄이지만 지난 F22 · F38을 두 관점이 함께 봐서 번호로는 32개다
  assert.deepEqual(지난셈, { 본것: 32, 고쳐짐: 23, '그대로 P0 · P1': 1, '그대로 P2 · P3': 8 });
  const 표번호 = new Set(컷별.flatMap(c => c.유지));
  assert.equal(표번호.size, 사례.지적.filter(f => f.상태 === '유지').length + 지난셈['그대로 P0 · P1']);
});

test('다시 검수: 지난 지적은 P0 · P1 「그대로」만 컷 판정에 들고, 번호가 겹쳐도 「지난」으로 갈리며, 고칠법은 다시결과의 것이다', async () => {
  const 다시본 = (컷, 등급, 고칠곳, 지난, 상태, 고칠법) => ({ ...지적(컷, 등급, 고칠곳, `${지난} ${상태}`), 지난, 상태, 고칠법 });
  const 훑기답 = l => {
    if (l.startsWith('고친 컷')) return [
      { ...지적('C1', 'P1', '편집', '새것'), 고칠법: '이번 F1 고칠법', 상태: '새 문제' }, // 이번 번호 F1 — 지난 F1(C2)과 겹친다
      다시본('C2', 'P1', '영상만', 'F1', '그대로', '지난 F1 고칠법'),
      다시본('C3', 'P2', '시작 그림부터', 'F7', '그대로', '지난 F7 고칠법'), // P2 — 컷 판정을 바꾸지 않는다
      다시본('C3', 'P3', '영상만', 'F8', '그대로', '지난 F8 고칠법'),
      다시본('C4', 'P0', '확인', 'F9', '그대로', '지난 F9 고칠법'), // 고칠곳 「확인」 — 판정도 확인
      다시본('C5', 'P1', '영상만', 'F2', '고쳐짐', ''),
      다시본('C6', 'P1', '영상만', 'F5', '고쳐짐', ''), // 얼굴 관점은 그대로라 한다 — 한 관점이라도 그대로면 남는다
    ];
    // 얼굴 관점은 지난 F5의 등급을 P2로 낮춰 적었다(11-17 유스업 편에서 실제로 있었다) — 다른 관점이 P1로 적었으니 무겁게 센다
    if (l.startsWith('얼굴')) return [다시본('C6', 'P2', '영상만', 'F5', '그대로', '지난 F5 고칠법'), 다시본('C2', 'P1', '영상만', 'F1', '그대로', '지난 F1 고칠법')];
    return [];
  };
  const { 반환, 부름, 결과 } = await 돌리기({ 판: 가짜판(6), 덧: { 다시: true, 컷: ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'], 앞결과: 'C:/편/검수/마감_0/결과.json' }, 훑기답, 반박답: () => ({ 답: '맞음' }) });
  const 줄 = Object.fromEntries(결과.컷별.map(c => [c.cut, c]));
  assert.deepEqual(결과.지적.map(f => f.id), ['F1']);
  assert.deepEqual(줄.C1, { cut: 'C1', 판정: '편집', 유지: ['F1'], 확인: [], 가벼움: [], 할일: [{ 번호: 'F1', 등급: 'P1', 고칠곳: '편집', 고칠법: '이번 F1 고칠법' }] });
  assert.deepEqual(줄.C2, { cut: 'C2', 판정: '영상만', 유지: ['지난 F1'], 확인: [], 가벼움: [], 할일: [{ 번호: '지난 F1', 등급: 'P1', 고칠곳: '영상만', 고칠법: '지난 F1 고칠법' }] }, '두 관점이 같은 지난 지적을 그대로라 해도 한 번만 적는다');
  assert.deepEqual(줄.C3, { cut: 'C3', 판정: '그대로', 유지: [], 확인: [], 가벼움: ['지난 F7', '지난 F8'], 할일: [] }, '지난 P2 · P3 「그대로」는 「가벼움」으로 가고 컷 판정을 바꾸지 않는다');
  assert.equal(줄.C4.판정, '확인');
  assert.deepEqual(줄.C4.유지, ['지난 F9']);
  // 등급을 못 읽은 지난 지적은 빠뜨리지 않고 컷 판정에 넣고, 다음 다시 검수가 넘겨받게 「들어감」으로 적는다
  const 등급없음 = 컷별표짓기().컷별표짓기({ 컷목록: ['C1'], 지적: [], 다시결과: [{ 지난: 'F4', 컷: 'C1', 등급: '', 상태: '그대로', 고칠곳: '영상만' }], 고칠곳: ['시작 그림부터', '영상만', '편집', '확인'], 다시: true });
  assert.equal(등급없음.컷별[0].판정, '영상만');
  assert.deepEqual(등급없음.무거운지난, { '지난 F4': 'P1' });
  assert.equal(줄.C5.판정, '그대로');
  assert.equal(줄.C6.판정, '영상만', '한 관점이라도 「그대로」라 하면 남은 것으로 센다');
  assert.deepEqual(줄.C6.할일, [{ 번호: '지난 F5', 등급: 'P1', 고칠곳: '영상만', 고칠법: '지난 F5 고칠법' }], '관점마다 옮겨 적은 등급이 다르면 가장 무거운 등급으로 센다 — 낮춰 적은 관점 때문에 P1이 「가벼움」으로 빠지면 안 된다');
  assert.deepEqual(결과.요약.지난, { 본것: 6, 고쳐짐: 1, '그대로 P0 · P1': 3, '그대로 P2 · P3': 2 });
  assert.deepEqual(결과.요약.판정, { 편집: 1, 영상만: 2, 그대로: 2, 확인: 1 });
  assert.ok(결과.다시결과.every(f => f.번호 === `지난 ${f.지난}`), '다시결과마다 표에 적는 이름(「지난 F1」)이 있다');
  // 보고서의 「지난 지적 가운데 남은 것」 절은 등급을 다시 따지지 않고 이 칸으로 고른다 — 낮춰 적힌 지난 F5(P2 그대로)도 「들어감」이다
  assert.deepEqual(결과.다시결과.map(f => [f.번호, f.상태, f.컷판정에]), [
    ['지난 F1', '그대로', '들어감'], ['지난 F7', '그대로', '안 들어감'], ['지난 F8', '그대로', '안 들어감'], ['지난 F9', '그대로', '들어감'],
    ['지난 F2', '고쳐짐', undefined], ['지난 F5', '고쳐짐', undefined], ['지난 F5', '그대로', '들어감'], ['지난 F1', '그대로', '들어감'],
  ]);
  // 낮춰 적힌 줄은 기록에도 센 등급으로 남긴다 — P2로 남기면 다음 다시 검수자가 그 P2를 옮겨 적어 아직 「그대로」인 지적이 가벼움으로 빠진다(GPT 검수)
  const 낮춰적힌 = 결과.다시결과.find(f => f.번호 === '지난 F5' && f.상태 === '그대로');
  assert.deepEqual([낮춰적힌.등급, 낮춰적힌.옮겨적은등급], ['P1', 'P2']);
  assert.ok(결과.다시결과.filter(f => f !== 낮춰적힌).every(f => !('옮겨적은등급' in f)), '등급을 바꿔 적은 줄은 그 한 줄뿐이다');
  // 다음 다시 검수: 검수자가 그 줄의 등급을 그대로 옮겨 적고 이번에는 한 관점만 봤다 — 여전히 컷 판정에 든다
  const 다음 = 컷별표짓기().컷별표짓기({ 컷목록: ['C6'], 지적: [], 다시결과: [{ 지난: 낮춰적힌.번호, 컷: 'C6', 등급: 낮춰적힌.등급, 상태: '그대로', 고칠곳: '영상만' }], 고칠곳: ['시작 그림부터', '영상만', '편집', '확인'], 다시: true });
  assert.deepEqual([다음.컷별[0].판정, 다음.컷별[0].유지], ['영상만', ['지난 지난 F5']]);
  assert.deepEqual(반환.컷별.map(c => c.cut), ['C1', 'C2', 'C4', 'C6']);
  // 보고서를 쓰는 에이전트는 「할일」을 그대로 옮기고, 번호로 지적을 다시 찾지 않는다
  const 기록 = 부름.find(b => b.opts.phase === '기록').prompt;
  for (const 낱말 of ['「할일」 목록을 차례대로 그대로 옮긴다', '번호가 같아도 서로 다른 지적이다', '## 지난 지적 가운데 남은 것 (P0 · P1)', '「컷판정에」 칸이 「들어감」인 줄마다', '「지난 F12」 꼴 그대로']) assert.ok(기록.includes(낱말), `다시 검수 기록 지시문에 「${낱말}」이 없다`);
  const 다시관점 = 부름.find(b => b.opts.label.startsWith('고친 컷')).prompt;
  assert.match(다시관점, /등급을 올리거나 내리지 않는다/, '다시 검수자는 지난 등급을 그대로 옮겨야 한다 — 컷 판정이 그 등급으로 갈린다');
});

test('다시 검수를 거듭해도 번호가 갈린다 — 지난 결과의 「다시결과」에서 넘어온 지적은 「지난 지난 F1」이고, 검수자가 그것도 다시 보게 시킨다', async () => {
  // 셋째 관문: 지난 결과(둘째 관문)의 새 지적 F1과, 그 결과의 다시결과에 「그대로」로 남아 있던 첫 관문의 F1(번호 「지난 F1」)이 같은 컷에 함께 남았다
  const 훑기답 = l => (l.startsWith('고친 컷') ? [
    { ...지적('C2', 'P1', '편집', '둘째 관문의 F1'), 지난: 'F1', 상태: '그대로', 고칠법: '둘째 관문 F1 고칠법' },
    { ...지적('C2', 'P1', '영상만', '첫 관문의 F1'), 지난: '지난 F1', 상태: '그대로', 고칠법: '첫 관문 F1 고칠법' },
    { ...지적('C2', 'P1', '편집', '이번 것'), 상태: '새 문제', 고칠법: '이번 F1 고칠법' },
  ] : []);
  const { 부름, 결과 } = await 돌리기({ 판: 가짜판(3), 덧: { 다시: true, 컷: ['C2'], 앞결과: 'C:/편/검수/마감_1/결과.json' }, 훑기답, 반박답: () => ({ 답: '맞음' }) });
  const C2 = 결과.컷별.find(c => c.cut === 'C2');
  assert.deepEqual(C2.유지, ['F1', '지난 F1', '지난 지난 F1']);
  assert.deepEqual(C2.할일.map(x => [x.번호, x.고칠법]), [['F1', '이번 F1 고칠법'], ['지난 F1', '둘째 관문 F1 고칠법'], ['지난 지난 F1', '첫 관문 F1 고칠법']]);
  assert.equal(C2.판정, '영상만');
  assert.deepEqual(결과.요약.지난, { 본것: 2, 고쳐짐: 0, '그대로 P0 · P1': 2, '그대로 P2 · P3': 0 });
  const 다시관점 = 부름.find(b => b.opts.label.startsWith('고친 컷')).prompt;
  // 다음 다시 검수가 넘겨받을 줄은 이번 표가 컷 판정에 넣은 줄과 같아야 한다(등급을 못 읽어 무겁게 센 줄 · 다른 관점 때문에 무겁게 센 줄까지) — 등급 글로 다시 고르면 그 줄이 빠진다(GPT 검수 GA1)
  for (const 낱말 of ['그 「다시결과」에서', '「컷판정에」 칸이 「들어감」인 것도 함께 읽는다', '등급이 P2 · P3이 아닌 줄을 읽는다', '그 줄의 「번호」를 그대로 적는다']) assert.ok(다시관점.includes(낱말), `다시 검수자 지시문에 「${낱말}」이 없다`);
  assert.ok(결과.다시결과.every(f => f.컷판정에 === '들어감'), '컷 판정에 넣은 지난 지적에는 다음 다시 검수가 넘겨받을 표시가 있다');
  assert.ok(부름.find(b => b.opts.phase === '기록').prompt.includes('「지난 지난 F12」는 그보다 한 번 더 앞 관문의 지적이다'));
});

test('첫 관문(다시 아님)의 결과 꼴은 그대로다 — 컷 줄에 「할일」이 없고 요약에 「지난」이 없다', async () => {
  const 훑기답 = l => (l.startsWith('컷 전수') ? [지적('C1', 'P1', '영상만'), 지적('C1', 'P2', '편집'), 지적('C2', 'P1', '확인')] : []);
  const { 부름, 결과 } = await 돌리기({ 훑기답, 반박답: () => ({ 답: '맞음' }) });
  assert.deepEqual(결과.컷별[0], { cut: 'C1', 판정: '영상만', 유지: ['F1'], 확인: [], 가벼움: ['F2'] });
  for (const c of 결과.컷별) assert.deepEqual(Object.keys(c), ['cut', '판정', '유지', '확인', '가벼움']);
  assert.deepEqual(Object.keys(결과.요약), ['컷', '관점', '지적', '상태', '판정']);
  assert.deepEqual(결과.다시결과, []);
  const 기록 = 부름.find(b => b.opts.phase === '기록').prompt;
  assert.ok(기록.includes('| 컷 | 판정 | 할 일(유지 지적 id · 고칠곳 · 고칠법) | 확인 | P2 · P3 |'));
  assert.ok(!기록.slice(0, 기록.lastIndexOf('JSON:\n')).includes('지난'), '첫 관문 기록 지시문에 다시 검수 글이 섞였다');
});

test('답 틀 칸 이름은 영문만 보낸다 — 한글 칸이면 API가 400으로 거절했다(11-15 서울로 마감 관문)', async () => {
  const { 부름 } = await 돌리기({ 훑기답: l => (l.startsWith('컷 전수') ? [지적('C1', 'P1', '영상만')] : []), 반박답: () => ({ 답: '맞음' }) });
  const 칸들 = (틀, 모음 = []) => {
    if (Array.isArray(틀)) { 틀.forEach(x => 칸들(x, 모음)); return 모음; }
    if (!틀 || typeof 틀 !== 'object') return 모음;
    for (const [k, v] of Object.entries(틀)) { if (k === 'properties') { 모음.push(...Object.keys(v)); Object.values(v).forEach(x => 칸들(x, 모음)); } else 칸들(v, 모음); }
    return 모음;
  };
  const 틀있는 = 부름.filter(b => b.opts.schema);
  assert.ok(틀있는.length >= 5, '준비 · 훑기 · 반박 · 빠진 것 · 기록이 모두 틀을 보낸다');
  for (const b of 틀있는) {
    for (const k of 칸들(b.opts.schema)) assert.match(k, /^[a-zA-Z0-9_.-]{1,64}$/, `${b.opts.label} 틀에 API가 거절하는 칸 이름 「${k}」`);
    for (const r of b.opts.schema.required || []) assert.ok(r in b.opts.schema.properties, `${b.opts.label} required 「${r}」가 칸에 없다`);
    assert.match(b.prompt, /^답 틀\(StructuredOutput\)의 칸 이름은 영문/, `${b.opts.label} 지시문 앞에 칸 안내가 없다`);
  }
});

test('영문 칸으로 받은 답도 한글 칸으로 되돌려 같은 판정을 낸다', async () => {
  const 훑기답 = l => (l.startsWith('컷 전수') ? [지적('C1', 'P1', '영상만'), 지적('C2', 'P0', '시작 그림부터'), 지적('C3', 'P2', '편집')] : []);
  const 한글 = await 돌리기({ 훑기답, 반박답: () => ({ 답: '맞음' }) });
  const 영문 = await 돌리기({ 훑기답, 반박답: () => ({ 답: '맞음' }), 영문답: true });
  assert.ok(영문.부름.filter(b => b.opts.phase === '반박').length > 0, '영문 답에서도 반박이 돌았다');
  assert.deepEqual(영문.결과.컷별, 한글.결과.컷별);
  assert.deepEqual(영문.결과.지적.map(f => [f.컷, f.등급, f.상태]), 한글.결과.지적.map(f => [f.컷, f.등급, f.상태]));
  assert.equal(영문.반환.모델확인.맞음, true, '영문 칸의 모델 답도 읽었다');
  const 훑기틀 = 영문.부름.find(b => b.opts.phase === '훑기').opts.schema;
  assert.deepEqual(영문으로({ 모델: 'm', 본컷: [], 지적: [{ 컷: 'C1', 등급: 'P1' }] }, 훑기틀), { k_model: 'm', k_seen_cuts: [], k_findings: [{ k_cut: 'C1', k_grade: 'P1' }] }, '모의 답이 정말 영문 칸으로 갔다');
});

// ── 끝 그림(2026-11-30 깨노니 CM 굽기전 다시 검수) ──
// 받은 뒤 「다시」 판은 끝 그림을 달아 시작 · 끝 그림 판으로 다시 굽는다(유호님 11-27). 판 도구가 굽기 전 판에 끝 그림을 싣지 않아
// 검수 세션이 판목록에 끝 그림 다섯 장과 시작 · 끝 맞댐 판 둘을 손으로 더했고, 같은 시각의 12컷 관문은 끝 그림 없이 돌았다.
function 끝그림판(n) {
  const 판 = 가짜판(n);
  판.컷 = 판.컷.map((c, i) => ({ ...c, 그림: [`C:/편/검수/굽기전_1/판/그림_${c.cut}.jpg`].concat(i % 2 === 0 ? [`C:/편/검수/굽기전_1/판/그림_${c.cut}_끝.jpg`] : []) }));
  판.판.끝 = '';
  return 판;
}

test('끝 그림 — 굽기 전 컷 전수 · 고친 컷 관점은 같은 판의 시작과 끝을 나란히 열어 카메라 칸만큼만 다른지 보고, 마감에는 그 줄이 없다', async () => {
  const 판 = 끝그림판(20);
  const 굽기전 = await 돌리기({ 판, 덧: { 관문: '굽기전' } });
  const 컷 = 굽기전.부름.filter(b => b.opts.phase === '훑기' && b.opts.label.startsWith('컷 전수'));
  assert.ok(컷.length >= 2, '끝 그림까지 30장이 넘어 컷 전수가 둘 이상으로 나뉜다');
  for (const b of 컷) {
    assert.ok(그림수(b.prompt) <= 30, `${b.opts.label}가 그림 ${그림수(b.prompt)}장을 연다`);
    assert.match(b.prompt, /시작 그림 바로 다음에 파일명 끝의 \.jpg 앞에 「_끝」을 붙인 그림/);
    assert.match(b.prompt, /두 장의 구도\(크기 · 높이 · 방향 · 자리\)가 컷표 「카메라」 칸이 적은 만큼만 다른지 본다/);
  }
  // 끝 그림은 그 컷의 시작 그림 바로 다음 줄이다 — 한 검수자가 두 장을 함께 연다
  for (const c of 판.컷.filter(x => x.그림.length === 2)) {
    const 든 = 컷.filter(b => b.prompt.includes(c.그림[0]));
    assert.equal(든.length, 1, `${c.cut} 시작 그림이 한 관점에만 든다`);
    const 줄들 = 든[0].prompt.split('\n').map(x => x.trim());
    assert.equal(줄들[줄들.indexOf(c.그림[0]) + 1], c.그림[1], `${c.cut} 끝 그림이 시작 그림 바로 뒤에 없다`);
  }
  const 사이 = 굽기전.부름.find(b => b.opts.label.startsWith('컷 사이')).prompt;
  assert.match(사이, /끝 그림이 있는 컷은 바로 뒤 「<컷> 끝」 칸/);
  const 다시 = await 돌리기({ 판: 끝그림판(4), 덧: { 관문: '굽기전', 다시: true, 컷: ['C1'], 앞결과: 'C:/편/검수/굽기전_0/결과.json' } });
  const 고친 = 다시.부름.find(b => b.opts.label.startsWith('고친 컷')).prompt;
  assert.match(고친, /시작 그림 바로 다음에 파일명 끝의 \.jpg 앞에 「_끝」을 붙인 그림/);
  assert.ok(고친.includes('C:/편/검수/굽기전_1/판/그림_C1_끝.jpg'));
  // 마감은 컷 그림이 띠 · 원본 · 흐름 판이다 — 끝 그림 줄을 붙이지 않는다
  const 마감 = await 돌리기({ 판: 가짜판(4) });
  for (const b of 마감.부름.filter(x => x.opts.phase === '훑기')) assert.doesNotMatch(b.prompt, /끝 그림이다|「<컷> 끝」/, b.opts.label);
});

const 그림라이브러리 = spawnSync('python', ['-I', '-X', 'utf8', '-c', 'import numpy, PIL'], { encoding: 'utf8' }).status === 0;

test('마감 판은 같은 MP4를 실제로 시청한 결과만 컷과 판목록에 합친다', { skip: !그림라이브러리 }, t => {
  const 편 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-watch-board-'));
  t.after(() => fs.rmSync(편, { recursive: true, force: true }));
  const 영상 = path.join(편, '최종.mp4');
  fs.writeFileSync(영상, 'mock MP4 bytes');
  const videoSha256 = require('node:crypto').createHash('sha256').update(fs.readFileSync(영상)).digest('hex');
  const 지적 = { cutId: '', category: 'walk_direction', severity: 'P1', startSec: 1.2, endSec: 2.5, observedEvidence: '발이 뒤로 움직인다' };
  const 정상 = { schema: 'synk-native-watch/v1', watched: true, dryRun: false, mode: 'cross', models: ['carbon', 'astra'],
    videoSha256, findings: [지적, { ...지적, cutId: 'C1', severity: 'P0' }, { ...지적, cutId: 'C3', severity: 'P2' }] };
  const 실패 = [{ videoSha256: videoSha256.toUpperCase() }, { watched: false }, { dryRun: true }, { invalidAnswer: true },
    { invalidResponse: true }, { schema: 'other' }, { findings: {} },
    ...[{ category: 'other' }, { severity: 'P3' }, { startSec: true }, { endSec: '3' }, { observedEvidence: ' ' }]
      .map(오류 => ({ findings: [지적, { ...지적, ...오류 }] }))].map(x => ({ ...정상, ...x }));
  const 사례 = [null, 정상, ...실패, '{', 'missing', { ...정상, findings: [] }];
  // 프레임 추출과 외부 검사만 대체한다. 실제 인자 파싱, 파일 해시, 컷 매핑과 JSON 쓰기를 거친다.
  const r = spawnSync('python', ['-I', '-X', 'utf8', '-c', String.raw`
import sys, json, os, types, subprocess
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import 영상관문판 as g
root = Path(sys.argv[2])
table = root / '컷표.json'
table.write_text(json.dumps({'편': {'비율': '9:16'}, '장면': {'방': {'시간대': '낮'}}, '인물': {},
    'detail': [dict(cut=f'C{i+1}', t=i*2, dur=2, 장면='방', 인물=[]) for i in range(3)], 'end': 6}))
g.영상정보 = lambda p: (90, 160, 24, 6)
g.한장 = lambda p,t,w,h: g.Image.new('RGB',(w,h))
g.얼굴찾개 = lambda: types.SimpleNamespace(cv2=None, 까닭='')
g.돌리기 = lambda *a, **kw: (0, '[]', '')
g.귀설정읽기 = lambda: (False, 0, None, None)
os.environ['SYNK_모션색'] = '끔'
실행 = subprocess.Popen
subprocess.Popen = lambda args, *a, **kw: None if str(g.최종본도구) in args else 실행(args, *a, **kw)
cases = json.loads(sys.stdin.buffer.read())
for i, case in enumerate(cases):
    out = root / str(i) / '판'
    file = out.parent / '직시청' / '직시청_결과.json'
    file.parent.mkdir(parents=True)
    args = [str(table), '--관문', '마감', '--최종', str(root / '최종.mp4'), '--출력', str(out)]
    if case == 'missing':
        args += ['--직시청', str(file)]
    elif case is not None:
        if i == len(cases)-1:
            file = out.parent / '직시청_결과.json'
        file.write_text(case if isinstance(case,str) else json.dumps(case), encoding='utf-8')
    g.main(args)
`, path.join(뿌리, 'tools'), 편], { input: JSON.stringify(사례), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  사례.forEach((_, i) => {
    const 읽음 = 이름 => JSON.parse(fs.readFileSync(path.join(편, String(i), '판', 이름 + '.json')));
    const 판 = 읽음('판목록'), 수 = 읽음('숫자').컷, 도구 = 판.도구.find(x => x.이름 === '직시청관문');
    if (i === 1) {
      assert.deepEqual(판.직시청, { 결과: path.join(편, '1', '직시청', '직시청_결과.json'), videoSha256,
        mode: 정상.mode, models: 정상.models, findingCount: 3, p0p1Count: 2,
        findings: 정상.findings.map((f, j) => ({ ...f, id: 'W' + (j + 1) })) });
      assert.deepEqual(판.살펴볼움직임, ['C1', 'C2']);
      assert.equal(수.C1.직시청.length, 2);
      assert.deepEqual(수.C2.직시청, ['W1 P1 walk_direction 1.20–2.50초 · 발이 뒤로 움직인다']);
      assert.equal(수.C3.직시청.length, 1);
      assert.equal(도구.끝코드, 1);
    } else if (i === 사례.length - 1) {
      assert.equal(판.직시청.findingCount, 0);
      assert.equal(도구.끝코드, 0);
    } else {
      assert.ok(!('직시청' in 판));
      assert.equal(수.C1.직시청, undefined);
      assert.equal(도구?.끝코드, i ? 2 : undefined);
      assert.equal(판.못함.some(x => x.includes('직시청')), !!i);
    }
  });
});
test('굽기 전 판은 같은 판의 시작과 끝을 짝짓고 시작을 못 연 판의 끝은 단독으로 검수한다', { skip: !그림라이브러리 && 'numpy · Pillow 없음', timeout: 600000 }, async () => {
  const 편 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-end-'));
  fs.mkdirSync(path.join(편, '정지'));
  // 한 색 그림 — 판의 칸 가운데 색으로 어느 그림이 어느 칸에 들었는지 가른다. C1 끝은 비율이 같고 더 크며, C4 끝은 정사각이다(시작 그림 크기로 맞춘다)
  const 색 = { C1: [200, 40, 40], C1_끝: [40, 200, 40], C2: [40, 40, 200], 가로: [230, 130, 40], C3: [200, 200, 40], C4: [40, 200, 200], C4_끝: [200, 40, 200], C5: [140, 50, 50] };
  const 크기 = { C1_끝: [180, 320], 가로: [160, 90], C4_끝: [160, 160] };
  const 지음 = spawnSync('python', ['-I', '-X', 'utf8', '-c', String.raw`
import sys, json, os
from PIL import Image
편, 색, 크기 = sys.argv[1], json.loads(sys.argv[2]), json.loads(sys.argv[3])
for 이름, c in 색.items():
    Image.new("RGB", tuple(크기.get(이름, [90, 160])), tuple(c)).save(os.path.join(편, "정지", 이름 + ".png"))
`, 편, JSON.stringify(색), JSON.stringify(크기)], { encoding: 'utf8' });
  assert.equal(지음.status, 0, 지음.stderr);
  fs.writeFileSync(path.join(편, '정지', '손상.png'), '그림이 아닌 파일');
  const 줄 = (cut, t, 장면, 더 = {}) => ({ cut, t, dur: 2, 장면, 인물: [], 시작그림: `정지/${cut}.png`, ...더 });
  const 표 = {
    편: { 비율: '9:16' }, 장면: { 방: { 시간대: '낮' }, 밖: { 시간대: '낮' } }, 인물: {},
    detail: [줄('C1', 0, '방', { 끝그림: '정지/C1_끝.png' }), 줄('C2', 2, '방'),
      줄('C2', 3, '방', { 판: '가로판_끝', 시작그림: '정지/C3.png' }),
      줄('C2', 4, '방', { 판: '가로판', 시작그림: '정지/가로.png', 끝그림: '정지/C1_끝.png' }),
      줄('C2', 6, '방', { 판: '다시세로', 끝그림: '정지/C1_끝.png' }),
      줄('C2', 7, '방', { 판: '누락판', 시작그림: '정지/없음.png', 끝그림: '정지/C1_끝.png' }),
      줄('C2', 8, '방', { 판: '손상판', 시작그림: '정지/손상.png', 끝그림: '정지/C1_끝.png' }),
      줄('C3', 9, '방', { 판: '첫판', 시작그림: '정지/없음.png', 끝그림: '정지/C1_끝.png' }),
      줄('C3', 10, '방', { 끝그림: '정지/없는_끝.png' }), 줄('C4', 12, '밖', { 끝그림: ['정지/C4_끝.png'] }),
      줄('C5', 14, '밖', { 판: 'C4', 끝그림: '정지/없는_끝.png' }),
      줄('C6', 16, '단독', { 시작그림: '정지/손상.png', 끝그림: '정지/C1_끝.png' })],
    end: 18,
  };
  fs.writeFileSync(path.join(편, '컷표.json'), JSON.stringify(표));
  const 출력 = path.join(편, '검수', '판');
  const 돎 = spawnSync('python', ['-I', '-X', 'utf8', path.join(뿌리, 'tools', '영상관문판.py'), path.join(편, '컷표.json'), '--관문', '굽기전', '--출력', 출력],
    { encoding: 'utf8', env: { ...process.env, SYNK_검사이력: '끔' }, maxBuffer: 1 << 26, timeout: 600000 });
  assert.ok(fs.existsSync(path.join(출력, '판목록.json')), `판목록을 못 냈다: ${돎.stderr.slice(-1500)}`);
  const 판목록 = JSON.parse(fs.readFileSync(path.join(출력, '판목록.json'), 'utf8'));
  const 이름 = p => path.basename(p);
  assert.deepEqual(Object.fromEntries(판목록.컷.map(c => [c.cut, c.그림.map(이름)])), {
    C1: ['그림_C1.jpg', '그림_C1_끝.jpg'],
    C2: ['그림_C2.jpg', '그림_C2__판가로판_끝.jpg', '그림_C2__판가로판~2.jpg', '그림_C2__판가로판~2_끝.jpg', '그림_C2__판다시세로.jpg', '그림_C2__판다시세로_끝.jpg', '끝그림만_C2__판누락판.jpg', '끝그림만_C2__판손상판.jpg'],
    C3: ['그림_C3.jpg', '끝그림만_C3__판첫판.jpg'], C4: ['그림_C4.jpg', '그림_C4_끝.jpg'], C5: ['그림_C5.jpg', '그림_C5_끝.jpg'],
    C6: ['끝그림만_C6__판C6.jpg'],
  });
  assert.ok(판목록.못함.includes('C3: 「끝그림」 칸의 파일이 없다 — 정지/없는_끝.png'), JSON.stringify(판목록.못함));
  assert.equal(판목록.끝코드, 2, '못함이 있으면 끝 코드 2');
  const 숫자 = JSON.parse(fs.readFileSync(path.join(출력, '숫자.json'), 'utf8')).컷;
  assert.equal(이름(숫자.C1.끝원본파일), 'C1_끝.png');
  assert.ok(!('끝원본파일' in 숫자.C2));
  assert.equal(이름(숫자.C2.판들.가로판.끝원본파일), 'C1_끝.png');
  assert.equal(이름(숫자.C2.판들.다시세로.끝원본파일), 'C1_끝.png');
  assert.equal(이름(숫자.C5.끝원본파일), 'C4_끝.png', '같은 판의 주인과 다른 컷이 서로 다른 끝을 적으면 주인 그림을 쓴다');
  const 단독 = [['C2', '누락판'], ['C2', '손상판'], ['C3', '첫판'], ['C6', 'C6']];
  for (const [컷, 판] of 단독) {
    const 자료 = 숫자[컷].판들[판];
    assert.equal(자료.원본지문, null);
    assert.equal(이름(자료.끝원본파일), 'C1_끝.png');
    assert.equal(자료.끝판파일, `끝그림만_${컷}__판${판}.jpg`);
    assert.ok(!('끝원본파일' in 숫자[컷]), '시작을 못 연 판의 끝은 컷의 대표 끝이 아니다');
  }
  assert.ok(!('원본파일' in 숫자.C6), '끝만 있는 컷에는 대표 시작 그림이 없다');
  assert.deepEqual(판목록.판.장면.map(이름), ['장면_방_1.jpg', '장면_밖_1.jpg']);
  // 판을 읽어 그림 크기와 칸마다 가운데 색을 낸다 — 칸 수 · 열은 판 도구의 판짜기와 같은 셈이다
  const 읽음 = spawnSync('python', ['-I', '-X', 'utf8', '-c', String.raw`
import sys, json, os
from PIL import Image
출력 = sys.argv[1]
def 칸색(파일, n):
    im = Image.open(os.path.join(출력, 파일)).convert("RGB"); W, H = im.size; a = 90 / 160
    열 = min(range(1, n + 1), key=lambda c: abs(c * a / ((n + c - 1) // c) - 1)); 행 = (n + 열 - 1) // 열
    return [list(im.getpixel((int((i % 열 + 0.5) * W / 열), int((i // 열 + 0.5) * H / 행)))) for i in range(n)]
print(json.dumps({
    "크기": {n: list(Image.open(os.path.join(출력, n)).size) for n in os.listdir(출력) if n.startswith(("그림_", "끝그림만_"))},
    "방": 칸색("장면_방_1.jpg", 4), "밖": 칸색("장면_밖_1.jpg", 4), "전체": 칸색("전체_1.jpg", 5),
}))
`, 출력], { encoding: 'utf8' });
  assert.equal(읽음.status, 0, 읽음.stderr);
  const 값 = JSON.parse(읽음.stdout);
  for (const [컷, 판] of 단독) assert.deepEqual(값.크기[숫자[컷].판들[판].끝판파일], 크기.C1_끝, '다른 판의 시작 크기로 자르지 않는다');
  for (const c of ['C1', 'C4']) assert.deepEqual(값.크기[`그림_${c}_끝.jpg`], 값.크기[`그림_${c}.jpg`], `${c} 끝 그림이 시작 그림과 같은 크기가 아니다`);
  for (const [판값, 예상] of [['가로판~2', [160, 90]], ['다시세로', [90, 160]]]) {
    assert.deepEqual(값.크기[`그림_C2__판${판값}.jpg`], 예상);
    assert.deepEqual(값.크기[`그림_C2__판${판값}_끝.jpg`], 예상);
  }
  const 같은색 = (받은, 이름들, 판) => 이름들.forEach((n, i) => assert.ok(받은[i].every((v, j) => Math.abs(v - 색[n][j]) <= 16), `${판} ${i + 1}째 칸이 ${n}이 아니다: ${받은[i]}`));
  같은색(값.방, ['C1', 'C1_끝', 'C2', 'C3'], '장면_방');
  같은색(값.밖, ['C4', 'C4_끝', 'C5', 'C4_끝'], '장면_밖');
  같은색(값.전체, ['C1', 'C2', 'C3', 'C4', 'C5'], '전체(시작 그림만)');
  // 판 도구가 git으로 물은 메모 자리(GA1 — origin-261205-video-gate-d) — 저장소 밖 임시 폴더라 됨이고, 워크플로는 그 자리를 args.출력으로 받아야 띄운다
  assert.equal(판목록.메모자리.됨, true, JSON.stringify(판목록.메모자리));
  const 검수 = await 돌리기({ 판: 판목록, 덧: { 관문: '굽기전', 출력: 판목록.메모자리.자리, 판폴더: `${판목록.메모자리.자리}/판` } });
  const 검수글 = 검수.부름.filter(b => b.opts.label.startsWith('컷 전수')).map(b => b.prompt).join('\n');
  for (const [컷, 판] of 단독) assert.ok(검수글.includes(숫자[컷].판들[판].끝판파일));
  assert.match(검수글, /「끝그림만_」.*끝 그림은 단독으로 보고 시작과의 대조는 「못본것」/);
  fs.rmSync(편, { recursive: true, force: true });
});

test('판목록을 못 받으면 검수자를 띄우지 않고 멈춘다', async () => {
  const 판 = { ...가짜판(3), 끝코드: -1, 컷: [], 못함: ['판목록.json 없음'] };
  await assert.rejects(() => 돌리기({ 판 }), /tools\/영상관문판\.py를 먼저 돌린다/);
});

test('스킬 두 장 · 판 도구 · synk-video 한 장 · 운영 원칙 · .gitignore가 서로를 가리킨다', () => {
  assert.ok(fs.existsSync(path.join(뿌리, 'tools', '영상관문판.py')));
  for (const [이름, 관문] of [['굽기전검수', '굽기전'], ['마감작업', '마감']]) {
    const 글 = 읽기(`.claude/skills/${이름}/SKILL.md`);
    assert.match(글.split('---')[1] || '', new RegExp(`name: ${이름}`));
    // 11-14: Fable 한도면 「초기화해 주세요」를 여쭙지 않고 Opus 5.6으로 같은 관문을 돈다(운영 원칙 「한도」) — 옛 문구가 되살아나면 막는다
    assert.ok(!글.includes('Fable 몫 초기화해 주세요'), `${이름} 스킬에 옛 「Fable 몫 초기화해 주세요」가 남았다`);
    for (const 낱말 of ['claude-fable-5-2', '.claude/workflows/video-gate.js', 'tools/영상관문판.py', `관문: '${관문}'`, 'claude-opus-5-6', '한도대체', '보고.md']) {
      assert.ok(글.includes(낱말), `${이름} 스킬에 「${낱말}」이 없다`);
    }
    // 12-07 공통 규칙 정리로 「10% 아래」가 「10% 미만」(울트라관문 공통규칙 단일 정본)으로 바뀌었다 — 둘 중 하나는 있어야 한다
    assert.ok(글.includes('10% 아래') || 글.includes('10% 미만'), `${이름} 스킬에 Fable 한도 문턱(10% 아래 · 미만)이 없다`);
  }
  const 한장 = 읽기('.claude/skills/synk-video/SKILL.md');
  for (const 낱말 of ['/굽기전검수', '/마감작업']) assert.ok(한장.includes(낱말), `synk-video 한 장에 ${낱말}이 없다`);
  const 원칙 = 읽기('docs/AI_운영원칙.md');
  for (const 낱말 of ['/굽기전검수', '/마감작업']) assert.ok(원칙.includes(낱말), `운영 원칙에 ${낱말}이 없다`);
  assert.match(읽기('.gitignore'), /검수\/\*\/판\//, '판 그림(다시 만들 수 있는 것)을 무시하는 줄이 없다');
});

// ── 마감의 귀(12-05) — 판 도구는 설정의 「마감관문에서돌림」이 참일 때만 마감귀를 최종본검사와 나란히 띄운다 ──
const ffmpeg있음 = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }).status === 0;
// tools/영상관문판.py를 마감귀에 잇기 직전의 blob(커밋 ce1e44b419). 뒤의 장이 판 도구의 출력을 일부러 바꾸면 그 장이 제 고치기 전 blob으로 바꿔 단다.
const 고치기전판도구 = 'aecf13498b55efb0e4225067611be086598c6178';
const 옛판실행 = String.raw`
import sys
소스, 진짜 = sys.argv[1], sys.argv[2]
sys.argv = [진짜] + sys.argv[3:]
exec(compile(open(소스, encoding="utf-8").read(), 진짜, "exec"), {"__name__": "__main__", "__file__": 진짜})
`;

function 귀설정쓰기(폴더, 켬) {
  const j = JSON.parse(읽기('docs/마케팅/제작양식/영상양식/관문귀견줌.json'));
  j.마감관문에서돌림 = 켬;
  // 견줌은 이 시험 밖이다 — 실제 설정에서 칸을 켜도 귀의 판이 고치기 전과 글자까지 같은지는 견줌을 끈 사본으로 본다
  if (j.견줌) for (const k of ['감정자리', '겉의결']) if (j.견줌[k]) j.견줌[k] = { ...j.견줌[k], 상태: '끔', 까닭: '시험 끔' };
  // 등급 본보기도 이 시험 밖이다 — 이 PC의 실제 창고에 본보기가 있어도 판이 고치기 전과 글자까지 같게 끈다
  if (j.등급본보기) j.등급본보기 = { ...j.등급본보기, 상태: '끔' };
  const p = path.join(폴더, `관문귀견줌_${켬 ? '참' : '거짓'}.json`);
  fs.writeFileSync(p, JSON.stringify(j, null, 1));
  return p;
}

function 판파일(출력) {
  const 모음 = {};
  const 걷기 = (d, 앞) => {
    for (const n of fs.readdirSync(d).sort()) {
      const p = path.join(d, n);
      const r = 앞 ? `${앞}/${n}` : n;
      if (fs.statSync(p).isDirectory()) 걷기(p, r);
      else if (!n.endsWith('.오류.txt')) 모음[r] = fs.readFileSync(p);   // 오류 글은 ffmpeg 끊긴 관 알림이 돌 때마다 다르다
    }
  };
  걷기(출력, '');
  return 모음;
}

test('마감의 귀 — 설정이 거짓이면 마감 판은 고치기 전 판 도구와 글자까지 같고, 참이면 「도구」에 마감귀의 끝 코드와 수만 더한다', { skip: !(그림라이브러리 && ffmpeg있음) && 'numpy · Pillow · ffmpeg 없음', timeout: 1800000 }, async (t) => {
  const 편 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-ear-'));
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-ear-set-'));
  const 영상 = path.join(편, '최종.mp4');
  const 지음 = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0xC83232:s=180x320:r=24:d=2', '-f', 'lavfi', '-i', 'color=c=0x3232C8:s=180x320:r=24:d=2',
    '-filter_complex', '[0][1]concat=n=2:v=1:a=0', '-pix_fmt', 'yuv420p', 영상], { encoding: 'utf8' });
  assert.equal(지음.status, 0, 지음.stderr);
  const 표 = { 편: { 비율: '9:16' }, 장면: { 방: { 시간대: '낮' } }, 인물: {}, detail: [{ cut: 'C1', t: 0, dur: 2, 장면: '방', 인물: [] }, { cut: 'C2', t: 2, dur: 2, 장면: '방', 인물: [] }], end: 4 };
  const 컷표 = path.join(편, '컷표.json');
  fs.writeFileSync(컷표, JSON.stringify(표));
  const 출력 = path.join(편, '검수', '판_마감');
  const 도구파일 = path.join(뿌리, 'tools', '영상관문판.py');
  const 인자 = [컷표, '--관문', '마감', '--최종', 영상, '--출력', 출력];
  const 환경 = {
    ...process.env, SYNK_검사이력: '끔', SYNK_최종본캐시: '끔', SYNK_말시각: '끔',
    SYNK_마감귀캐시: path.join(임시, '귀캐시'), SYNK_AGY_BIN: path.join(임시, '없는-agy.exe'),   // 실제 귀 캐시 · agy에 닿지 않는다
    SYNK_모션색: '끔',   // 역사적 귀 diff 계약 — 모션색연속성(마감 기본 켬)은 아래 별도 시험이 본다
  };
  const 돌림 = (명령, 덧 = {}) => {
    fs.rmSync(출력, { recursive: true, force: true });
    const r = spawnSync('python', 명령, { encoding: 'utf8', env: { ...환경, ...덧 }, maxBuffer: 1 << 26, timeout: 900000 });
    assert.ok(fs.existsSync(path.join(출력, '판목록.json')), `판목록을 못 냈다: ${String(r.stderr).slice(-1500)}`);
    return { 코드: r.status, 화면: String(r.stdout).replace(/^\d+초 · /m, '<초> · '), 파일: 판파일(출력) };
  };
  const 거짓 = 귀설정쓰기(임시, false);
  const 새것 = 돌림(['-I', '-X', 'utf8', 도구파일, ...인자], { SYNK_관문귀견줌: 거짓 });
  assert.ok(!('귀.json' in 새것.파일) && !fs.existsSync(path.join(출력, '마감귀.오류.txt')), '거짓이면 마감귀를 띄우지 않는다');
  assert.ok(!JSON.parse(새것.파일['판목록.json']).도구.some(d => d.이름 === '마감귀'));

  const 옛소스 = spawnSync('git', ['--no-optional-locks', '-C', 뿌리, 'cat-file', 'blob', 고치기전판도구], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (옛소스.status === 0 && 옛소스.stdout) {
    const 옛파일 = path.join(임시, '영상관문판_고치기전.py');
    fs.writeFileSync(옛파일, 옛소스.stdout);
    const 옛것 = 돌림(['-I', '-X', 'utf8', '-c', 옛판실행, 옛파일, 도구파일, ...인자], { SYNK_관문귀견줌: 거짓 });
    assert.equal(새것.코드, 옛것.코드, '끝 코드');
    assert.equal(새것.화면, 옛것.화면, '화면 글(걸린 초만 뺌)');
    assert.deepEqual(Object.keys(새것.파일), Object.keys(옛것.파일), '판 파일 목록');
    for (const [이름, 내용] of Object.entries(옛것.파일)) {
      if (이름 === '판목록.json') continue;
      assert.ok(내용.equals(새것.파일[이름]), `${이름}이 고치기 전과 다르다`);
    }
    // 판목록은 새 칸(메모자리 · 최종지문 · 마감귀 — origin-261205-video-gate-d GA1 · GC6)만 늘고 나머지는 같다
    assert.deepEqual(새판칸빼기(JSON.parse(새것.파일['판목록.json'])), JSON.parse(옛것.파일['판목록.json'].toString('utf8')), '판목록이 새 칸 말고는 고치기 전과 다르다');
  } else {
    t.diagnostic(`고치기 전 판 도구(blob ${고치기전판도구.slice(0, 10)})를 git에서 못 읽어 견주지 못했다 — 얕은 사본`);
  }

  const 참 = 귀설정쓰기(임시, true);
  const 켬 = 돌림(['-I', '-X', 'utf8', 도구파일, ...인자], { SYNK_관문귀견줌: 참 });
  assert.equal(켬.코드, 새것.코드);
  const 귀 = JSON.parse(켬.파일['귀.json']);
  assert.equal(귀.상태, '말 없음', '소리 줄기가 없는 편');
  const 판켬 = JSON.parse(켬.파일['판목록.json']);
  const 판끔 = JSON.parse(새것.파일['판목록.json']);
  assert.deepEqual(판켬.도구.at(-1), { 이름: '마감귀', 끝코드: 0, 요약: '줄 0 · 걸림 0 · 확인 0 · 참고 0 · 못 맞춤 0 · 못 들음 0' }, '끝 코드와 수만 — 글 · 경로 없음');
  판켬.도구.pop();
  assert.equal(판끔.마감귀.상태, '안 켬');
  assert.equal(판켬.마감귀.상태, '받음');
  delete 판켬.마감귀; delete 판끔.마감귀;
  assert.deepEqual(판켬, 판끔, '마감귀 줄 말고는 판목록이 같다');
  assert.deepEqual(Object.keys(켬.파일).filter(n => n !== '귀.json'), Object.keys(새것.파일));
  assert.ok(켬.파일['숫자.json'].equals(새것.파일['숫자.json']));
  assert.match(켬.화면, /마감귀 줄 0 · 걸림 0 · 확인 0 · 참고 0 · 못 맞춤 0 · 못 들음 0/);
  fs.rmSync(편, { recursive: true, force: true });
  fs.rmSync(임시, { recursive: true, force: true });
});

test('마감의 귀 — 설정 읽기 · 기한 넘김 · 결과 없음 · 옛 귀.json은 「못함」에 경로 없이 남고, 「도구」 줄에는 귀.json의 수만 싣는다', { skip: !그림라이브러리 && 'numpy · Pillow 없음', timeout: 600000 }, () => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-ear-fn-'));
  const 참 = 귀설정쓰기(임시, true);
  const r = spawnSync('python', ['-I', '-X', 'utf8', '-c', String.raw`
import sys, json, os, subprocess, importlib.util, pathlib
경로, 임시, 설정참 = sys.argv[1], pathlib.Path(sys.argv[2]), sys.argv[3]
spec = importlib.util.spec_from_file_location("관문판", 경로)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
나감 = {}
def 설정(이름, 글):
    p = 임시 / 이름
    if 글 is not None:
        p.write_text(글, encoding="utf-8")
    os.environ["SYNK_관문귀견줌"] = str(p)
    켬, 기한, 곳, 탈 = m.귀설정읽기()
    return [켬, 기한, 곳 == p, 탈]
나감["없음"] = 설정("없음.json", None)
나감["깨짐"] = 설정("깨짐.json", "{")
나감["거짓"] = 설정("거짓.json", json.dumps({"마감관문에서돌림": False, "기한초": 60}))
나감["글참"] = 설정("글참.json", json.dumps({"마감관문에서돌림": "true"}))
나감["참"] = 설정("참.json", json.dumps({"마감관문에서돌림": True, "기한초": 60}))
나감["기한틀림"] = 설정("기한틀림.json", json.dumps({"마감관문에서돌림": True, "기한초": "x"}))
class 가짜:
    def __init__(s, 코드=None, 넘김=False):
        s.코드, s.넘김, s.죽임 = 코드, 넘김, 0
    def wait(s, timeout=None):
        if s.넘김 and not s.죽임:
            raise subprocess.TimeoutExpired("node", timeout)
        return s.코드
    def kill(s):
        s.죽임 += 1
출력 = 임시 / "판"
출력.mkdir()
def 받기(일, 끝시각=1e18):
    도구, 못함 = [], []
    m.귀받기(일, 끝시각, 출력, 도구, 못함)
    return {"도구": 도구, "못함": 못함}
g = 가짜(넘김=True)
나감["넘김"] = {**받기(g, 0), "죽임": g.죽임}
나감["결과없음"] = 받기(가짜(3))
(출력 / "귀.json").write_text(json.dumps({"상태": "잼", "줄": [{"이름": "귀-C1-abcdef-1", "들은글": "제출 전 원고 한 줄", "모델의답": {"까닭": "모델이 적은 까닭 글"}}],
    "수": {"줄": 4, "걸림": 1, "다시재지못함": 1, "확인": 1, "다시듣지못함": 0, "참고": 2, "못맞춤": 1, "못들음": 0, "통과": 0, "일부러": 0}}, ensure_ascii=False), encoding="utf-8")
나감["받음"] = 받기(가짜(1))
# 진짜 마감귀를 띄운다 — ffmpeg를 못 찾아 끝 코드 3으로 끝나면, 앞 회차의 귀.json을 받지 않는다
os.environ["SYNK_관문귀견줌"] = 설정참
os.environ["SYNK_FFMPEG_EXE"] = str(임시 / "없는-ffmpeg.exe")
편 = 임시 / "편"
편.mkdir()
(편 / "최종.mp4").write_bytes(b"")
(출력 / "귀.json").write_text('{"수": {"줄": 9}}', encoding="utf-8")
못함 = []
일 = m.귀띄우기(편, 편 / "최종.mp4", 출력, pathlib.Path(설정참), 60.0, 못함)
나감["옛귀지움"] = not (출력 / "귀.json").exists()
나감["띄움"] = {**받기(*일), "띄움못함": 못함, "오류": (출력 / "마감귀.오류.txt").read_text(encoding="utf-8")}
# 판 도구가 읽은 컷표를 귀에도 넘긴다 — 이름이 컷표.json이 아닌 표로 돌려도 귀가 같은 표를 읽는다(못 읽는 표면 귀는 3으로 끝난다)
나감["컷표없이"] = [str(a) for a in 일[0].args]
일2 = m.귀띄우기(편, 편 / "최종.mp4", 출력, pathlib.Path(설정참), 60.0, 못함, 컷표=편 / "컷표_다른이름.json")
나감["컷표인자"] = [str(a) for a in 일2[0].args][-2:]
나감["컷표코드"] = 일2[0].wait(timeout=120)
나감["컷표오류"] = (출력 / "마감귀.오류.txt").read_text(encoding="utf-8")
나감["컷표경로"] = str(편 / "컷표_다른이름.json")
print(json.dumps(나감, ensure_ascii=False))
`, path.join(뿌리, 'tools', '영상관문판.py'), 임시, 참], {
    encoding: 'utf8', maxBuffer: 1 << 26, timeout: 600000,
    env: { ...process.env, SYNK_마감귀캐시: path.join(임시, '귀캐시'), SYNK_AGY_BIN: path.join(임시, '없는-agy.exe') },
  });
  assert.equal(r.status, 0, r.stderr);
  const 나감 = JSON.parse(r.stdout.trim().split('\n').at(-1));
  assert.deepEqual(나감.없음, [false, 0, true, null], '설정 파일이 없으면 끈 채로 아무것도 남기지 않는다');
  assert.equal(나감.깨짐[0], false);
  assert.match(나감.깨짐[3], /^마감귀 설정을 못 읽어 귀를 띄우지 않음/);
  assert.deepEqual(나감.거짓, [false, 0, true, null]);
  assert.deepEqual(나감.글참, [false, 0, true, null], '참(true)만 켠다 — 글 "true"는 켜지 않는다');
  assert.deepEqual(나감.참, [true, 60, true, null]);
  assert.deepEqual(나감.기한틀림, [true, 900, true, null], '기한이 수가 아니면 15분');
  assert.equal(나감.넘김.죽임, 1);
  assert.deepEqual(나감.넘김.도구, [{ 이름: '마감귀', 끝코드: null, 요약: '시간 넘김 — 못 받음' }]);
  assert.match(나감.넘김.못함.join('\n'), /기한과 여유를 넘겨 멈춤/);
  assert.deepEqual(나감.결과없음.도구, [{ 이름: '마감귀', 끝코드: 3, 요약: '결과 없음' }]);
  assert.match(나감.결과없음.못함.join('\n'), /끝 코드 3/);
  assert.deepEqual(나감.받음, { 도구: [{ 이름: '마감귀', 끝코드: 1, 요약: '줄 4 · 걸림 2 · 확인 1 · 참고 2 · 못 맞춤 1 · 못 들음 0' }], 못함: [] });
  assert.ok(나감.옛귀지움, '띄우기 전에 앞 회차의 귀.json을 지운다');
  assert.deepEqual(나감.띄움.도구, [{ 이름: '마감귀', 끝코드: 3, 요약: '결과 없음' }], '옛 귀.json의 「줄 9」를 받지 않는다');
  assert.deepEqual(나감.띄움.띄움못함, []);
  assert.match(나감.띄움.오류, /ffmpeg/);
  assert.ok(!나감.컷표없이.includes('--컷표'), '컷표를 주지 않으면 인자를 더하지 않는다');
  assert.deepEqual(나감.컷표인자, ['--컷표', 나감.컷표경로], '판 도구가 읽은 컷표를 귀에 넘긴다');
  assert.equal(나감.컷표코드, 3, '넘겨받은 컷표를 못 읽으면 다른 표로 재지 않고 3으로 끝난다');
  assert.match(나감.컷표오류, /--컷표로 준 컷표를 못 읽었다: 컷표_다른이름\.json/);
  delete 나감.컷표없이; delete 나감.컷표인자; delete 나감.컷표경로;   // 아래 경로 검사는 「도구」 · 「못함」 글만 본다
  const 글 = JSON.stringify(나감);
  for (const 낱말 of ['제출 전 원고', '모델이 적은 까닭']) assert.ok(!글.includes(낱말), `「도구」 · 「못함」에 ${낱말}이 실렸다`);
  for (const x of [나감.넘김, 나감.결과없음, 나감.띄움]) for (const m of x.못함) assert.ok(!/[A-Za-z]:[\\/]|\/tmp\//.test(m) && !m.includes(임시), `「못함」에 경로가 실렸다: ${m}`);
  fs.rmSync(임시, { recursive: true, force: true });
});

// ── 본보기 견줌 — 묻는 쪽(12-05 오리진 장 261205-ALL-video-gate-hear-and-compare 3부) ──
// 판 도구는 설정 「견줌」에서 켠 칸만 잴 장을 골라 창고 도구(관문본보기.js 뽑기)로 견줌 판을 떠 판목록 「견줌」에 싣고, 워크플로는 실린 차림 · 묶음마다
// 작은 검수자 하나에게 묻는다. 창고 도구는 시험의 가짜(환경 변수 SYNK_관문본보기도구)로 바꿔 끼워 실제 창고 · 본보기를 열지 않는다.
// 견줌을 잇기 직전의 워크플로 · 판 도구 blob(커밋 9df3633669). 뒤의 장이 출력을 일부러 바꾸면 그 장이 제 고치기 전 blob으로 바꿔 단다.
const 견줌전워크플로 = '865b9d563f9851f713956a166389c1e1aba7a728';
const 견줌전판도구 = '482213ce57e581ff7d48b70ee3ec4cf0d01cd65a';
const 지문셈 = require('node:crypto');
const 견줌판도구 = path.join(뿌리, 'tools', '영상관문판.py');
const 깃블롭 = 해시 => {
  const r = spawnSync('git', ['--no-optional-locks', '-C', 뿌리, 'cat-file', 'blob', 해시], { encoding: 'utf8', maxBuffer: 1 << 26 });
  return r.status === 0 && r.stdout ? r.stdout : null;
};
function 원천실행기(원천) {
  const 몸 = 원천.replace(/^export const meta =/m, 'const meta =');
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  return new AsyncFunction('agent', 'parallel', 'pipeline', 'phase', 'log', 'args', 'budget', 'workflow', 몸);
}

// 판목록 「견줌」 한 칸 — 판 도구가 뽑기의 답에서 옮겨 싣는 꼴(묶음마다 본보기 둘과 장: 잴 장 + 숨은 장 둘)
function 견줌칸(칸, { 묶음수 = 1, 잴수 = 4, 뿌리폴더 = 'C:/편/검수/마감_1/판/견줌', 단계 = '영상에서 뜬 장' } = {}) {
  const 붙 = 칸.replace(/\s+/g, '');
  return {
    칸, 단계, 물음: '판 도구가 적은 물음',
    차림: ['1', '2'].map(차림 => ({
      차림,
      묶음: Array.from({ length: 묶음수 }, (_, b) => {
        const 폴더 = `${뿌리폴더}/${붙}/${차림}/${b + 1}`;
        return { 묶음: b + 1, ㄱ: `${폴더}/ㄱ.png`, ㄴ: `${폴더}/ㄴ.png`, 장: Array.from({ length: 잴수 + 2 }, (_, i) => `${폴더}/장${String(i + 1).padStart(2, '0')}.png`), 답파일: `메모/견줌_${붙}_${차림}_${b + 1}.txt` };
      }),
    })),
    싣지않은컷: 0,
    이어간컷: 0,
  };
}
const 견줌실은판 = (n = 8) => ({ ...가짜판(n), 견줌: [견줌칸('감정 자리', { 묶음수: 2 }), 견줌칸('겉의 결', { 잴수: 3 })] });
const 견줌라벨 = /^견줌 (.+) ([12])-(\d+)$/;
const 견줌인가 = b => 견줌라벨.test(b.opts.label);

// 모의 실행 — 하네스처럼 늘 영문 칸으로 답한다. 원천을 바꿔 고치기 전 워크플로도 같은 가짜로 돌린다.
async function 견줌모의({ 원천 = 소스, 판 = 가짜판(8), 훑기답 = () => [], 반박답 = () => ({}), 비평답 = () => [], 덧 = {}, 인자 = null, 모델 = 'claude-fable-5-2', 견줌모델 = null, 빈 = null, 못연 = () => 0, 부름 = [], 본컷답 = 모든컷(판), 못본것답 = null } = {}) {
  const 로그 = [];
  const 답하기 = (prompt, opts) => {
    if (opts.phase === '준비') return JSON.parse(JSON.stringify(받는자리(판, args.출력)));
    if (opts.phase === '훑기') {
      if (빈 && (typeof 빈 === 'function' ? 빈(opts.label) : opts.label.startsWith(빈))) return null;
      const m = 견줌라벨.exec(opts.label);
      if (m) return { 모델: 견줌모델 || 모델, 칸: m[1], 차림: m[2], 묶음: Number(m[3]), 답한장수: 6, 못연그림수: 못연(opts.label) };
      return { 모델, 본컷: 본컷답(opts.label), ...(못본것답 ? { 못본것: 못본것답(opts.label) } : {}), 지적: 훑기답(opts.label, prompt) };
    }
    if (opts.phase === '반박') {
      const 차례 = Number(opts.label.match(/반박 (\d)/)[1]);
      return { 모델, 판정: 지적들(prompt).map(f => ({ id: f.id, 까닭: '봄', ...반박답(f, 차례) })).filter(x => x.답) };
    }
    if (opts.phase === '빠진 것') return { 모델, 빠짐: [], 지적: 비평답() };
    if (opts.phase === '기록') {
      const j = JSON.parse(prompt.slice(prompt.lastIndexOf('JSON:\n') + 6));
      부름.at(-1).결과 = j;
      if (j.견줌만) return { 결과파일: `${j.출력}/결과.json` };
      return { 결과파일: 'C:/편/검수/마감_1/결과.json', 보고파일: 'C:/편/검수/마감_1/보고.md', 지적수: j.지적.length, 컷수: j.컷별.length };
    }
    throw new Error(`모르는 phase ${opts.phase}`);
  };
  const agent = async (prompt, opts = {}) => { 부름.push({ prompt, opts }); return 영문으로(답하기(prompt, opts), opts.schema); };
  const parallel = thunks => Promise.all(thunks.map(t => t().catch(() => null)));
  const args = 인자 || { 관문: '마감', 편: 'C:/편', 컷표: 'C:/편/컷표.json', 출력: 'C:/편/검수/마감_1', 판폴더: 'C:/편/검수/마감_1/판', 최종: 'C:/편/최종.mp4', ...덧 };
  const 반환 = await 원천실행기(원천)(agent, parallel, async () => [], () => {}, m => 로그.push(m), args, { total: null, spent: () => 0, remaining: () => Infinity }, async () => null);
  const 기록 = 부름.find(b => b.opts.phase === '기록');
  return { 반환, 부름, 로그, 결과: 기록 && 기록.결과 };
}

const 견줌훑기답 = l => (l.startsWith('컷 전수 1')
  ? [지적('C1', 'P0', '확인', '가'), 지적('C2', 'P1', '확인', '나'), 지적('C3', 'P2', '확인', '다')]
  : l.startsWith('고친 컷')
    ? [{ ...지적('C2', 'P1', '확인', '아직'), 지난: 'F3', 상태: '그대로', 고칠법: '지난 고칠법' }, { ...지적('C2', 'P1', '확인', '새것'), 상태: '새 문제' }]
    : []);
const 견줌반박답 = (f, 차례) => (f.무엇 === '나' && 차례 === 1 ? { 답: '아님' } : { 답: '맞음' });
const 견줌갈래 = () => [
  ['마감 첫 회차', {}],
  ['굽기 전 첫 회차(끝 그림)', { 판: 끝그림판(6), 덧: { 관문: '굽기전' } }],
  ['마감 다시', { 판: 가짜판(4), 덧: { 다시: true, 컷: ['C2', 'C3'], 앞결과: 'C:/편/검수/마감_0/결과.json' } }],
  ['굽기 전 다시', { 판: 끝그림판(4), 덧: { 관문: '굽기전', 다시: true, 컷: ['C2'], 앞결과: 'C:/편/검수/굽기전_0/결과.json' } }],
  // 고치기 전 워크플로는 Opus 5.5만, 지금 워크플로는 Opus 5.6만 대체로 받는다(아스트라 GA1 · GA2) — 옛 판에는 옛모델을 넣고 모델 이름만 맞춰 견준다
  ['Fable 한도 대체', { 모델: 'claude-opus-5-6', 옛모델: 'claude-opus-5-5', 덧: { 한도대체: 'get_usage 주간 Fable 97%' } }],
  ['모델 어긋남', { 모델: 'claude-fable-5-1' }],
  ['결과 없는 관점 · 판 도구가 못 만든 것', { 판: { ...가짜판(8), 못함: ['C3: 시작 그림 없음'] }, 빈: '얼굴' }],
  ['빠진 것 찾기가 더 찾음', { 비평답: () => [지적('C5', 'P1', '확인', '새로 찾음')] }],
];

// 12-08 L1에 더한 것 — 원천의 상수 글을 그대로 읽어 새 지시문에서 걷어 낸다(옛 워크플로 대조가 그 밖의 글자는 그대로 본다)
const 원천상수 = 이름 => {
  const m = 소스.match(new RegExp(`^const ${이름} = ('[^'\\n]*')$`, 'm'));
  assert.ok(m, `워크플로에 상수 ${이름}이 없다`);
  return new Function(`return ${m[1]}`)();
};
const 결과새칸빼기 = j => {
  if (!j || typeof j !== 'object') return j;
  const o = { ...j };
  delete o.검수자; delete o.보호요약; delete o.모션색;
  if (Array.isArray(o.지적)) o.지적 = o.지적.map(({ 순번: _, ...f }) => f);
  return o;
};
function L1지시문빼기(prompt) {
  let 글 = prompt
    .split(`\n${원천상수('띠추측금지')}`).join('')
    .split(`\n3) ${원천상수('보호요약지시')}`).join('')
    .split(`\n④ ${원천상수('보호요약지시')}`).join('')
    .split(원천상수('보호요약절')).join('')
    .split(원천상수('모션색확인줄')).join('');
  const 끝 = 글.lastIndexOf('JSON:\n');
  if (끝 >= 0) { try { 글 = 글.slice(0, 끝 + 6) + JSON.stringify(결과새칸빼기(JSON.parse(글.slice(끝 + 6)))); } catch { /* 기록 지시문이 아니다 */ } }
  return 글;
}
function L1틀빼기(옵션) {
  const 칸 = 옵션.schema && 옵션.schema.properties;
  if (칸 && (옵션.phase === '훑기' || 옵션.phase === '빠진 것')) delete 칸.k_protection_summary;
  if (칸 && 옵션.phase === '준비') { delete 칸.k_motion_color; delete 칸.k_native_watch; }
  return 옵션;
}

test('견줌 — 견줌이 없는 옛 판목록으로 지은 모든 검수자 지시문 · 답 틀 · 로그 · 결과가 고치기 전 워크플로와 글자까지 같다(준비의 판목록 틀에 「견줌」 칸 하나만 는다)', async (t) => {
  const 옛원천 = 깃블롭(견줌전워크플로);
  if (!옛원천) { t.diagnostic(`고치기 전 워크플로(blob ${견줌전워크플로.slice(0, 10)})를 git에서 못 읽어 견주지 못했다 — 얕은 사본`); return; }
  for (const [이름, 갈래] of 견줌갈래()) {
    const 옛것 = await 견줌모의({ 원천: 옛원천, 훑기답: 견줌훑기답, 반박답: 견줌반박답, ...갈래, ...(갈래.옛모델 ? { 모델: 갈래.옛모델 } : {}) });
    const 새원본 = await 견줌모의({ 훑기답: 견줌훑기답, 반박답: 견줌반박답, ...갈래 });
    // 옛모델 갈래는 새 판의 대체 모델 이름(Opus 5.6)만 옛 이름(Opus 5.5)으로 바꿔 나머지가 글자까지 같은지 본다
    const 새것 = !갈래.옛모델 ? 새원본 : JSON.parse(JSON.stringify(새원본)
      .split('claude-opus-5-6').join(갈래.옛모델)
      .split('Opus 5.6 대체 검수').join('Opus 5.5 대체 검수'));
    assert.equal(새것.부름.length, 옛것.부름.length, `${이름}: 부른 수`);
    새것.부름.forEach((b, i) => {
      const 옛 = 옛것.부름[i];
      assert.equal(L1지시문빼기(b.prompt), 옛.prompt, `${이름}: ${b.opts.label} 지시문`);
      const 옵션 = L1틀빼기(JSON.parse(JSON.stringify(b.opts)));
      if (b.opts.phase === '준비') {
        assert.ok(옵션.schema.properties.k_compare, `${이름}: 준비의 판목록 틀에 「견줌」 칸이 없다`);
        assert.ok(옵션.schema.properties.k_memo_place, `${이름}: 준비의 판목록 틀에 「메모자리」 칸이 없다`);
        // 등급 본보기(12-06 회고 장부 15행)도 판목록 틀에 칸 하나만 는다 — 판에 없으면 지시문은 글자까지 같다
        assert.ok(옵션.schema.properties.k_grade_examples, `${이름}: 준비의 판목록 틀에 「등급본보기」 칸이 없다`);
        delete 옵션.schema.properties.k_compare;
        delete 옵션.schema.properties.k_memo_place;
        delete 옵션.schema.properties.k_grade_examples;
      }
      assert.deepEqual(옵션, JSON.parse(JSON.stringify(옛.opts)), `${이름}: ${b.opts.label} 옵션 · 답 틀`);
    });
    assert.ok(새것.부름.some(b => b.opts.phase === '반박') || 이름.includes('다시'), `${이름}: 반박까지 돌았다`);
    assert.deepEqual(새것.로그, 옛것.로그, `${이름}: 로그`);
    assert.deepEqual({ ...새것.반환, 결과: 결과새칸빼기(새것.반환.결과) }, { ...옛것.반환, 결과: 옛것.반환.결과 }, `${이름}: 반환`);
    assert.deepEqual(결과새칸빼기(새것.결과), 옛것.결과, `${이름}: 결과`);
    // 더한 것은 늘 있다 — 검수자 목록(순번 · 묶음)과 보호요약 세 칸
    assert.ok(Array.isArray(새것.결과.검수자) && 새것.결과.검수자.length > 0, `${이름}: 결과.검수자`);
    assert.deepEqual(Object.keys(새것.결과.보호요약), ['가장약한장면', '보존할강점', '다음수정하나'], `${이름}: 결과.보호요약`);
  }
});

test('견줌 — 견줌이 실려도 다른 검수자 · 반박 · 빠진 것 · 기록의 지시문과 답 틀은 글자까지 같고 견줌 검수자만 늘며, 결과 · 반환에는 「견줌」 칸 하나만 는다', async () => {
  for (const [이름, 갈래] of 견줌갈래()) {
    const 판 = 갈래.판 || 가짜판(8);
    const 없음 = await 견줌모의({ 훑기답: 견줌훑기답, 반박답: 견줌반박답, ...갈래, 판 });
    const 있음 = await 견줌모의({ 훑기답: 견줌훑기답, 반박답: 견줌반박답, ...갈래, 판: { ...판, 견줌: [견줌칸('감정 자리', { 묶음수: 2 }), 견줌칸('겉의 결', { 잴수: 3 })] } });
    assert.equal(있음.부름.filter(견줌인가).length, 6, `${이름}: 감정 자리 차림 둘 × 묶음 둘 + 겉의 결 차림 둘 × 묶음 하나`);
    const 나머지 = 있음.부름.filter(b => !견줌인가(b));
    assert.equal(나머지.length, 없음.부름.length, `${이름}: 견줌 검수자 말고는 부른 수가 같다`);
    const 틀글 = s => s.slice(0, s.lastIndexOf('JSON:\n'));
    나머지.forEach((b, i) => {
      const 앞 = 없음.부름[i];
      if (b.opts.phase === '기록') assert.equal(틀글(b.prompt), 틀글(앞.prompt), `${이름}: 기록 지시문의 틀`);
      else assert.equal(b.prompt, 앞.prompt, `${이름}: ${b.opts.label} 지시문`);
      assert.deepEqual(b.opts, 앞.opts, `${이름}: ${b.opts.label} 옵션 · 답 틀`);
    });
    const { 견줌, ...결과나머지 } = 있음.결과;
    assert.deepEqual(결과나머지, 없음.결과, `${이름}: 결과는 「견줌」 칸 말고 같다`);
    assert.equal(견줌.length, 6);
    for (const x of 견줌) assert.deepEqual(Object.keys(x), ['칸', '차림', '묶음', '모델', '답한장수', '못연그림수'], `${이름}: 검수자마다 수만 싣는다`);
    const { 견줌: 반환견줌, ...반환나머지 } = 있음.반환;
    assert.deepEqual(반환나머지, 없음.반환, `${이름}: 반환`);
    assert.deepEqual(반환견줌, 견줌);
    assert.deepEqual(있음.로그.filter(l => !/^견줌 검수자 \d+명/.test(l)), 없음.로그, `${이름}: 견줌 검수자를 알리는 한 줄 말고 로그가 같다`);
    assert.ok(!있음.결과.지적.some(f => /견줌/.test(f.관점 || '')), '견줌은 「지적」에 들지 않는다');
  }
});

test('견줌 — 견줌 검수자의 답 틀에는 모델 말고 글 칸이 없고(칸 · 차림 · 묶음은 그 검수자 값 하나만), 검수자는 모델을 정하지 않아 세션 모델을 물려받는다', async () => {
  const { 부름 } = await 견줌모의({ 판: 견줌실은판() });
  const 견줌부름 = 부름.filter(견줌인가);
  assert.equal(견줌부름.length, 6);
  for (const b of 견줌부름) {
    assert.equal(b.opts.model, undefined, `${b.opts.label}가 모델을 정했다`);
    assert.equal(b.opts.phase, '훑기');
    const 틀 = b.opts.schema;
    assert.deepEqual(Object.keys(틀.properties).sort(), ['k_answered_frames', 'k_arrangement', 'k_batch', 'k_model', 'k_slot', 'k_unopened_images']);
    assert.deepEqual([...틀.required].sort(), Object.keys(틀.properties).sort());
    for (const [k, v] of Object.entries(틀.properties)) {
      assert.match(k, /^[a-zA-Z0-9_.-]{1,64}$/);
      assert.ok(!v.properties && !v.items, `${k}는 홑 값이다`);
      if (k === 'k_model') assert.equal(v.type, 'string');
      else if (v.type === 'string') assert.equal((v.enum || []).length, 1, `${k}는 글 칸인데 값 하나로 묶이지 않았다`);
      else assert.equal(v.type, 'integer', `${k}`);
    }
    const [, 칸, 차림, 묶음] = 견줌라벨.exec(b.opts.label);
    assert.deepEqual([틀.properties.k_slot.enum, 틀.properties.k_arrangement.enum, 틀.properties.k_batch.enum], [[칸], [차림], [Number(묶음)]]);
  }
});

test('견줌 — 잴 장이 넷을 넘어 묶음이 둘로 실리면 검수자가 차림 · 묶음마다 서고, 답 파일 이름에 묶음 번호가 붙으며, 한 검수자는 제 묶음의 그림 여덟 장 안쪽만 받는다', async () => {
  const 판 = { ...가짜판(8), 견줌: [견줌칸('감정 자리', { 묶음수: 2 })] };
  const { 부름 } = await 견줌모의({ 판 });
  const 견줌부름 = 부름.filter(견줌인가);
  assert.deepEqual(견줌부름.map(b => b.opts.label), ['견줌 감정 자리 1-1', '견줌 감정 자리 1-2', '견줌 감정 자리 2-1', '견줌 감정 자리 2-2']);
  for (const b of 견줌부름) {
    const [, , 차림, 묶음] = 견줌라벨.exec(b.opts.label);
    assert.ok(b.prompt.includes(`답 파일: C:/편/검수/마감_1/메모/견줌_감정자리_${차림}_${묶음}.txt`), `${b.opts.label} 답 파일`);
    const 그림 = new Set(b.prompt.match(/[A-Za-z]:[\\/][^\s"'`]+?\.png/g) || []);
    assert.ok(그림.size <= 8, `${b.opts.label}가 그림 ${그림.size}장을 받는다`);
    const 폴더 = `C:/편/검수/마감_1/판/견줌/감정자리/${차림}/${묶음}`;
    assert.ok(그림.has(`${폴더}/ㄱ.png`) && 그림.has(`${폴더}/ㄴ.png`) && 그림.has(`${폴더}/장06.png`), `${b.opts.label}에 제 묶음 그림이 없다`);
    for (const p of 그림) assert.ok(p.startsWith(`${폴더}/`), `${b.opts.label}가 다른 묶음의 그림 ${p}를 받는다`);
  }
  // 판목록의 답 파일 이름이 정한 꼴과 다르면 알리고 정한 꼴로 묻는다 · 꼴이 다른 묶음은 묻지 않고 알린다
  const 틀린 = JSON.parse(JSON.stringify(판));
  틀린.견줌[0].차림[0].묶음[1].답파일 = '메모/다른이름.txt';
  틀린.견줌[0].차림[1].묶음[1].장 = [];
  틀린.견줌.push({ 칸: '말소리', 단계: '섞기 전 목소리', 차림: 판.견줌[0].차림 });
  const 다른 = await 견줌모의({ 판: 틀린 });
  assert.deepEqual(다른.부름.filter(견줌인가).map(b => b.opts.label), ['견줌 감정 자리 1-1', '견줌 감정 자리 1-2', '견줌 감정 자리 2-1']);
  assert.ok(다른.부름.find(b => b.opts.label === '견줌 감정 자리 1-2').prompt.includes('메모/견줌_감정자리_1_2.txt'));
  for (const 글 of [/답 파일 「메모\/다른이름\.txt」이 정한 꼴/, /견줌 감정 자리 차림 2 묶음 2의 꼴이 다르다/, /모르는 견줌 칸 「말소리」/]) assert.ok(다른.로그.some(l => 글.test(l)), String(글));
});

test('견줌 — 견줌만은 편 · 컷표 · 컷 없이 견줌 검수자만 세우고 결과에 「견줌」을 적으며, 편 폴더의 검수/ 아래 출력 · 판폴더와 다시를 받지 않는다', async () => {
  const 출력 = 'C:/창고/되돌려/감정자리_2';
  const 판 = { 견줌: [견줌칸('감정 자리', { 잴수: 2, 뿌리폴더: `${출력}/판/견줌` })] };
  const r = await 견줌모의({ 판, 인자: { 견줌만: true, 출력, 판폴더: `${출력}/판` } });
  assert.deepEqual(r.부름.map(b => [b.opts.phase, b.opts.label, b.opts.model]), [['준비', '판목록', 'sonnet'], ['훑기', '견줌 감정 자리 1-1', undefined], ['훑기', '견줌 감정 자리 2-1', undefined], ['기록', '기록', 'sonnet']]);
  for (const b of r.부름) assert.ok(!/undefined|null/.test(b.prompt.split('JSON:\n')[0]), `${b.opts.label}: 없는 인자가 지시문에 샜다`);
  const 견줌글 = r.부름[1].prompt;
  assert.ok(견줌글.includes(`답 파일: ${출력}/메모/견줌_감정자리_1_1.txt`));
  assert.match(견줌글, /되돌려 재는 회차/);
  assert.deepEqual(r.결과, {
    견줌만: true, 출력, 판폴더: `${출력}/판`, 모델확인: { 맞음: true, 본것: ['claude-fable-5-2'], 대체: '' },
    견줌: [{ 칸: '감정 자리', 차림: '1', 묶음: 1, 모델: 'claude-fable-5-2', 답한장수: 6, 못연그림수: 0 }, { 칸: '감정 자리', 차림: '2', 묶음: 1, 모델: 'claude-fable-5-2', 답한장수: 6, 못연그림수: 0 }],
  });
  assert.equal(r.반환.결과파일, `${출력}/결과.json`);
  assert.equal(r.반환.결과, undefined);
  // 한도 대체도 같은 길이다
  const 대체 = await 견줌모의({ 판, 인자: { 견줌만: true, 출력, 판폴더: `${출력}/판`, 한도대체: '근거' }, 모델: 'claude-opus-5-6' });
  assert.equal(대체.반환.모델확인.맞음, true);
  assert.match(대체.반환.모델확인.대체, /^Opus 5\.6 대체 검수/);
  const 근거없음 = await 견줌모의({ 판, 인자: { 견줌만: true, 출력, 판폴더: `${출력}/판` }, 모델: 'claude-opus-5-6' });
  assert.equal(근거없음.반환.모델확인.맞음, false);
  // 거절 — 검수자를 띄우지 않는다
  for (const [인자, 글] of [
    [{ 견줌만: true, 출력: 'C:/편/검수/되돌려_1', 판폴더: 'C:/창고/되돌려/1/판' }, /args\.출력가 편 폴더의 검수\/ 아래다/],
    [{ 견줌만: true, 출력: 'C:/창고/되돌려/1', 판폴더: 'C:\\편\\검수\\굽기전_1\\판' }, /args\.판폴더가 편 폴더의 검수\/ 아래다/],
    [{ 견줌만: true, 출력: 'C:/창고/되돌려/1', 판폴더: 'C:/창고/되돌려/1/판', 다시: true }, /args\.다시를 주지 않는다/],
    [{ 견줌만: true, 판폴더: 'C:/창고/되돌려/1/판' }, /args\.출력가 없다/],
  ]) {
    const 부름 = [];
    await assert.rejects(견줌모의({ 판, 인자, 부름 }), 글);
    assert.equal(부름.length, 0, `${JSON.stringify(인자)}: 거절하기 전에 에이전트를 띄웠다`);
  }
  await assert.rejects(견줌모의({ 판: { 견줌: [] }, 인자: { 견줌만: true, 출력, 판폴더: `${출력}/판` } }), /tools\/영상관문판\.py --견줌만을 먼저 돌린다/);
});

test('견줌 — 견줌이 실리지 않은 회차의 결과 · 반환에는 「견줌」 칸이 없고, 잇기만 한 칸(차림 없음)만 실렸으면 검수자 없이 빈 「견줌」을 둔다', async () => {
  for (const [이름, 갈래] of [['옛 판목록', {}], ['빈 견줌', { 판: { ...가짜판(6), 견줌: [] } }], ['굽기 전 다시', { 판: 끝그림판(4), 덧: { 관문: '굽기전', 다시: true, 컷: ['C2'], 앞결과: 'C:/편/검수/굽기전_0/결과.json' } }]]) {
    const r = await 견줌모의(갈래);
    assert.ok(!('견줌' in r.결과), `${이름}: 결과에 「견줌」 칸`);
    assert.ok(!('견줌' in r.반환), `${이름}: 반환에 「견줌」 칸`);
    assert.equal(r.부름.filter(견줌인가).length, 0);
  }
  const 잇기만 = await 견줌모의({ 판: { ...가짜판(6), 견줌: [{ 칸: '감정 자리', 단계: '영상에서 뜬 장', 물음: '', 차림: [], 싣지않은컷: 0, 이어간컷: 2 }] }, 덧: { 다시: true, 컷: ['C2'], 앞결과: 'C:/편/검수/마감_0/결과.json' } });
  assert.equal(잇기만.부름.filter(견줌인가).length, 0);
  assert.deepEqual(잇기만.결과.견줌, [], '견줌을 실은 회차라는 표식은 남는다');
});

test('견줌 — 견줌 검수자의 지시문은 머리를 쓰지 않고, 받은 그림만 열고 메모 아래에만 쓰며 자막 · 글자 · 화면 비율로 가르지 않게 한다', async () => {
  const { 부름 } = await 견줌모의({ 판: 견줌실은판(), 덧: { 관문: '굽기전' } });
  const 견줌부름 = 부름.filter(견줌인가);
  assert.equal(견줌부름.length, 6);
  for (const b of 견줌부름) {
    for (const 글 of [/받은 그림만 연다/, /쓰기는 메모 아래에만/, /자막.*글자.*화면 비율.*가르지 않는다/, /어느 쪽이 좋은 쪽인지는 알려 주지 않는다/, /가를 수 없음/, /「장01: ㄱ \| 까닭 한 줄」/]) assert.match(b.prompt, 글, b.opts.label);
    for (const 머리글 of ['검수자 가운데 하나다', '기준 원문', '편 폴더:', '컷표: ', 'P0', '판 도구가 적은 물음']) assert.ok(!b.prompt.includes(머리글), `${b.opts.label}에 「${머리글}」`);
    assert.ok(b.prompt.includes(b.opts.label.includes('감정 자리') ? '표정 · 눈 · 입 · 몸짓' : '색감, 질감, CG의 완성도'), `${b.opts.label}의 물음`);
  }
});

test('견줌 — 견줌 검수자도 같은 모델 확인 · 한도 대체를 지나고, 결과 없는 검수자는 모델이 빈 줄로 남아 빠진 것 찾기가 끝난 뒤 빠짐에 적힌다', async () => {
  const 어긋남 = await 견줌모의({ 판: 견줌실은판(), 견줌모델: 'claude-fable-5-1' });
  assert.equal(어긋남.반환.모델확인.맞음, false);
  assert.ok(어긋남.반환.모델확인.본것.includes('claude-fable-5-1'));
  const 대체 = await 견줌모의({ 판: 견줌실은판(), 견줌모델: 'claude-opus-5-6', 덧: { 한도대체: '근거' } });
  assert.equal(대체.반환.모델확인.맞음, true);
  assert.match(대체.반환.모델확인.대체, /^Opus 5\.6 대체 검수/);
  const 근거없음 = await 견줌모의({ 판: 견줌실은판(), 견줌모델: 'claude-opus-5-6' });
  assert.equal(근거없음.반환.모델확인.맞음, false);
  const 훑기답 = l => (l.startsWith('컷 전수 1') ? [지적('C1', 'P1', '확인', '가')] : []);
  const 없음 = await 견줌모의({ 판: 가짜판(8), 훑기답, 반박답: () => ({ 답: '맞음' }) });
  const 빠짐 = await 견줌모의({ 판: 견줌실은판(), 훑기답, 반박답: () => ({ 답: '맞음' }), 빈: '견줌 감정 자리 2-1' });
  assert.deepEqual(빠짐.결과.견줌.find(x => x.차림 === '2' && x.묶음 === 1 && x.칸 === '감정 자리'), { 칸: '감정 자리', 차림: '2', 묶음: 1, 모델: '', 답한장수: 0, 못연그림수: 1, 응답없음: true });
  assert.ok(빠짐.결과.빠짐.includes('견줌 검수자 결과 없음: 감정 자리 차림 2 묶음 1'));
  assert.equal(빠짐.부름.find(b => b.opts.phase === '빠진 것').prompt, 없음.부름.find(b => b.opts.phase === '빠진 것').prompt, '빠진 것 찾기의 지시문은 그대로다');
  // 답 틀을 돌려주지 못한 견줌 검수자는 못 연 그림 1장으로 적고 이 결과를 쓰지 않는다(origin-261205-video-gate-e GA4 — 예전에는 맞음이었다)
  assert.equal(빠짐.반환.모델확인.맞음, false, '결과 없는 견줌 검수자가 있으면 모델 확인이 맞음이 아니다');
  assert.deepEqual(빠짐.반환.모델확인.견줌응답없음, ['감정 자리 2-1']);
  assert.ok(빠짐.로그.some(l => /견줌 감정 자리 차림 2 묶음 1 결과 없음/.test(l)));
});

// ── 판 도구 쪽: 가짜 창고 도구를 끼워 지어낸 작은 편으로 돌린다 ──
const 가짜본보기글 = String.raw`'use strict';
// 시험용 가짜 관문본보기.js — 판 도구가 넘긴 요청을 기록에 남기고 약속 꼴의 답을 낸다(실제 창고 · 본보기는 열지 않는다)
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const 인자 = process.argv.slice(2);
const 남김 = (x) => fs.appendFileSync(process.env.SYNK_가짜본보기_기록, JSON.stringify(x) + '\n');
const 붙 = (s) => String(s).normalize('NFC').replace(/\s+/g, '');
const 방식 = process.env.SYNK_가짜뽑기 || '';
if (인자[0] === '열린줄') {
  남김({ 명령: '열린줄', 인자 });
  const 파일 = process.env.SYNK_가짜열린줄;
  process.stdout.write(파일 ? fs.readFileSync(파일, 'utf8') : JSON.stringify({ 관문: 인자[3], 회차: 0, 줄: [], 열린컷: [], 가린장: {} }));
  process.exit(0);
}
if (인자[0] === '등급본보기' && process.env.SYNK_가짜등급) {
  // 등급 본보기 — SYNK_가짜등급을 준 시험만 답한다(다른 시험에서는 아래 「모르는 명령」으로 끝나 판 도구가 조용히 건넌다)
  const 값 = (k) => 인자[인자.indexOf('--' + k) + 1];
  남김({ 명령: '등급본보기', 인자 });
  if (process.env.SYNK_가짜등급 === '없음') { fs.mkdirSync(값('판폴더'), { recursive: true }); process.stdout.write(JSON.stringify({ ok: false, 까닭: '창고가 없다(C:\\Users\\yuho\\창고)', 다시굽기: [], 그대로마감: [], 부족등급: ['다시 굽기', '그대로 마감'] })); process.exit(2); }
  const 판 = 값('판폴더');
  fs.mkdirSync(판, { recursive: true });
  const 뜸 = (이름) => { const p = path.join(판, 이름); fs.writeFileSync(p, '그림'); return p; };
  process.stdout.write(JSON.stringify({ ok: true, 단계: 값('단계'),
    다시굽기: [{ 칸: '감정 자리', 단계: 값('단계'), 그림: 뜸('등급_다시굽기_1.png'), 흠요약: '눈동자가 컷마다 다른 쪽을 본다', 출처: '지적열쇠-비밀', 편: '남의편' },
      { 칸: '겉의 결', 단계: 값('단계'), 그림: 'C:/창고/7.png', 흠요약: '창고 경로' }],
    그대로마감: [], 부족등급: ['그대로 마감'] }));
  process.exit(0);
}
if (인자[0] !== '뽑기') { process.stderr.write('모르는 명령\n'); process.exit(1); }
const 요청 = JSON.parse(fs.readFileSync(인자[인자.indexOf('--요청') + 1], 'utf8'));
const 장검사 = (요청.칸 || []).flatMap((k) => (k.잴장 || []).map((j) => {
  let 바이트 = null;
  try { 바이트 = fs.readFileSync(j.경로); } catch { 바이트 = null; }
  return { 칸: k.칸, 컷: j.컷, 있음: !!바이트, sha256: 바이트 ? crypto.createHash('sha256').update(바이트).digest('hex') : null,
    png: !!바이트 && 바이트.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) };
}));
남김({ 명령: '뽑기', 인자, 요청, 장검사 });
if (방식 === '실패') { process.stdout.write(JSON.stringify({ ok: false, 까닭: '창고가 없다' })); process.exit(1); }
if (방식 === '깨짐') { process.stdout.write('답이 아닌 글'); process.stderr.write('멈춤 C:\\창고\\열쇠\\비밀.json\n'); process.exit(1); }
const 견줌 = [], 못뜬칸 = [];
for (const [i, k] of 요청.칸.entries()) {
  if (방식 === '일부' && i > 0) { 못뜬칸.push({ 칸: k.칸, 단계: k.단계, 까닭: '본보기가 모자라다: 같은 단계에서 쓸 수 있는 좋음 1 · 나쁨 0' }); continue; }
  const 잴 = 요청.되돌려 ? ['되1', '되2'] : (k.잴장 || []).map((j) => j.컷);
  if (!잴.length) { 견줌.push({ 칸: k.칸, 단계: k.단계, 차림: [] }); continue; }
  const 차림 = ['1', '2'].map((c) => {
    const 폴더 = path.join(요청.판폴더, 붙(k.칸), c, '1');
    fs.mkdirSync(폴더, { recursive: true });
    const ㄱ = path.join(폴더, 'ㄱ.png'), ㄴ = path.join(폴더, 'ㄴ.png');
    const 장 = [...잴, '숨1', '숨2'].map((_, n) => path.join(폴더, '장' + String(n + 1).padStart(2, '0') + '.png'));
    for (const p of [ㄱ, ㄴ, ...장]) fs.writeFileSync(p, '그림');
    return { 차림: c, 본보기번호: [3, 4], 묶음: [{ 묶음: 1, ㄱ, ㄴ, 장, 답파일: '메모/견줌_' + 붙(k.칸) + '_' + c + '_1.txt', 열쇠: '숨은 장 답', 좋은쪽: 'ㄱ' }] };
  });
  견줌.push({ 칸: k.칸, 단계: k.단계, 출처: '본보기 출처 글', 쓴번호: [1, 2, 3, 4], 차림 });
}
if (견줌.length) fs.writeFileSync(요청.실림, JSON.stringify({ 칸: 견줌.map((x) => x.칸) }));
process.stdout.write(JSON.stringify({ ok: true, 실림: 견줌.length ? 요청.실림 : null, 견줌, 못뜬칸 }));
process.exit(못뜬칸.length ? 2 : 0);
`;
function 가짜창고(임시) {
  const 도구 = path.join(임시, '가짜관문본보기.js');
  fs.writeFileSync(도구, 가짜본보기글);
  const 기록파일 = path.join(임시, '가짜기록.jsonl');
  return {
    환경: { SYNK_관문본보기도구: 도구, SYNK_가짜본보기_기록: 기록파일, SYNK_관문본보기: path.join(임시, '창고없음'), SYNK_가짜열린줄: '', SYNK_가짜뽑기: '' },
    기록: () => (fs.existsSync(기록파일) ? fs.readFileSync(기록파일, 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x)) : []),
    비우기: () => fs.rmSync(기록파일, { force: true }),
  };
}

// 설정 사본 — 마감의 귀는 이 시험 밖이라 늘 끄고, 견줌 두 칸도 끈 데서 고침으로 켠다(실제 설정의 「단계」 · 「컨셉」 한정과 숫자는 옮기지 않는다 — 한정은 시험이 따로 건다)
function 견줌설정(폴더, 이름, 고침 = () => {}) {
  const j = JSON.parse(읽기('docs/마케팅/제작양식/영상양식/관문귀견줌.json'));
  j.마감관문에서돌림 = false;
  const 견 = j.견줌 || {};
  j.견줌 = { ...견, 감정자리: { 상태: '끔', 까닭: '시험 끔' }, 겉의결: { 상태: '끔', 까닭: '시험 끔' } };
  고침(j);
  const p = path.join(폴더, `견줌설정_${이름}.json`);
  fs.writeFileSync(p, JSON.stringify(j, null, 1));
  return p;
}
const 켜기 = (상한 = 12) => j => { j.견줌.감정자리.상태 = '켬'; j.견줌.겉의결.상태 = '켬'; j.견줌.잴장상한 = 상한; j.견줌.같은장거리 = 5; };

// 컷 일곱의 작은 편 — 컷마다 다른 시작 그림(파일 지문이 다르다). 사건 「감정」 C3 · C1(C9는 없는 컷), 「감정자리」 C1 · C5, 띠 기 C1-C2 · 승 C3-C5 · 전 C6 · 결 C7
function 견줌편(부모) {
  const 편 = fs.mkdtempSync(path.join(부모, '편-'));
  fs.mkdirSync(path.join(편, '정지'));
  const 지음 = spawnSync('python', ['-I', '-X', 'utf8', '-c', String.raw`
import sys, os
from PIL import Image, ImageDraw
편 = sys.argv[1]
for i in range(1, 8):
    im = Image.new("RGB", (90, 160), (30 * i, 200 - 20 * i, 60 + 15 * i))
    ImageDraw.Draw(im).rectangle([(9 * i) % 50, 20, (9 * i) % 50 + 30, 60 + 9 * i], fill=(240, 240, 235))
    im.save(os.path.join(편, "정지", f"C{i}.png"))
`, 편], { encoding: 'utf8' });
  assert.equal(지음.status, 0, 지음.stderr);
  const 줄 = (i, band, 더 = {}) => ({ cut: `C${i}`, t: (i - 1) * 2, dur: 2, 장면: '방', 인물: [], 시작그림: `정지/C${i}.png`, band, ...더 });
  const 표 = {
    컨셉: '코믹', 편: { 비율: '9:16' }, 장면: { 방: { 시간대: '낮' } }, 인물: {},
    사건: [{ 목적: '가', 감정: 'C3' }, { 목적: '나', 감정: 'C1' }, { 목적: '다', 감정: 'C9' }],
    detail: [줄(1, '기', { 감정자리: '수아 — 놀람' }), 줄(2, '기', { 감정자리: false }), 줄(3, '승'), 줄(4, '승'), 줄(5, '승', { 감정자리: '수아 — 웃음' }), 줄(6, '전'), 줄(7, '결')],
    end: 14,
  };
  fs.writeFileSync(path.join(편, '컷표.json'), JSON.stringify(표));
  return 편;
}
const 정지지문 = (편, 컷) => 지문셈.createHash('sha256').update(fs.readFileSync(path.join(편, '정지', `${컷}.png`))).digest('hex');

function 굽기전판(편, 출력, { 설정, 가짜, 덧 = [], 덧환경 = {}, 옛 = null }) {
  const 앞 = 옛 ? ['-I', '-X', 'utf8', '-c', 옛판실행, 옛, 견줌판도구] : ['-I', '-X', 'utf8', 견줌판도구];
  const r = spawnSync('python', [...앞, path.join(편, '컷표.json'), '--관문', '굽기전', '--출력', 출력, ...덧], {
    encoding: 'utf8', maxBuffer: 1 << 26, timeout: 900000,
    env: { ...process.env, ...가짜.환경, SYNK_검사이력: '끔', SYNK_관문귀견줌: 설정, ...덧환경 },
  });
  const 판목록파일 = path.join(출력, '판목록.json');
  assert.ok(fs.existsSync(판목록파일), `판목록을 못 냈다: ${String(r.stderr).slice(-1500)}`);
  return { 코드: r.status, 화면: String(r.stdout).replace(/^\d+초 · /m, '<초> · '), 오류: String(r.stderr), 판목록: JSON.parse(fs.readFileSync(판목록파일, 'utf8')) };
}
// 검수 폴더 전체(판 · 그림지문 · 표식) — 표식의 지은 시각만 뺀다
function 검수파일(검수폴더) {
  const 모음 = 판파일(검수폴더);
  const 표식 = JSON.parse(모음['판지음.json']);
  delete 표식.시각;
  모음['판지음.json'] = Buffer.from(JSON.stringify(표식));
  return 모음;
}
// 판목록에서 견줌 칸 둘을 빼고 검수 폴더 이름을 가린 글 — 견줌을 켠 판과 끈 판의 나머지가 같은지 본다
const 견줌뺀판목록 = (판목록, 검수폴더) => {
  const { 견줌, 견줌안실음, ...남 } = 판목록;
  // 메모자리 「확인한것」은 실린 견줌 답 파일만큼 는다(origin-261205-video-gate-e GA3) — 견줌 칸과 함께 뺀다
  if (남.메모자리 && Array.isArray(남.메모자리.확인한것)) 남.메모자리 = { ...남.메모자리, 확인한것: 남.메모자리.확인한것.filter(x => !/^메모\/견줌_/.test(x)) };
  return JSON.stringify(남).split(JSON.stringify(검수폴더).slice(1, -1)).join('<검수>');
};

test('견줌 — 두 칸이 모두 꺼졌으면(꺼 둠 · 「견줌」 절 없음 · 설정 파일 없음 · 켰지만 이 단계가 아님) 굽기 전 판은 고치기 전 판 도구와 글자까지 같고, 창고 도구를 부르지 않으며 오류 화면에 한 줄만 낸다', { skip: !그림라이브러리 && 'numpy · Pillow 없음', timeout: 1800000 }, async (t) => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-cmp-off-'));
  const 편 = 견줌편(임시);
  const 가짜 = 가짜창고(임시);
  const 검수폴더 = path.join(편, '검수', '굽기전_20261205-1200');
  const 돌림 = (설정, 옛 = null) => {
    fs.rmSync(path.join(편, '검수'), { recursive: true, force: true });
    return { ...굽기전판(편, path.join(검수폴더, '판'), { 설정, 가짜, 옛 }), 파일: 검수파일(검수폴더) };
  };
  const 같은판 = (가, 나, 이름) => {
    assert.equal(가.코드, 나.코드, `${이름}: 끝 코드`);
    assert.equal(가.화면, 나.화면, `${이름}: 화면 글(걸린 초만 뺌)`);
    assert.deepEqual(Object.keys(가.파일), Object.keys(나.파일), `${이름}: 파일 목록`);
    for (const [n, 내용] of Object.entries(나.파일)) {
      // 판목록은 새 칸(메모자리 — origin-261205-video-gate-d GA1)을 빼고 견준다
      if (/(^|[\\/])판목록\.json$/.test(n)) assert.deepEqual(새판칸빼기(JSON.parse(가.파일[n])), 새판칸빼기(JSON.parse(내용)), `${이름}: ${n}이 다르다`);
      else assert.ok(내용.equals(가.파일[n]), `${이름}: ${n}이 다르다`);
    }
  };
  const 꺼둠설정 = 견줌설정(임시, '꺼둠');
  const 꺼둠 = 돌림(꺼둠설정);
  assert.ok('그림지문.json' in 꺼둠.파일, '검수 폴더의 판이다(그림지문.json까지 견준다)');
  assert.ok(!('견줌' in 꺼둠.판목록) && !('견줌안실음' in 꺼둠.판목록), '꺼진 회차의 판목록에 견줌 칸');
  assert.ok(!꺼둠.판목록.못함.some(m => m.includes('견줌')));
  assert.ok(!꺼둠.화면.includes('견줌'), '화면(표준 출력)에 견줌 글');
  assert.equal(꺼둠.오류.split('\n').filter(l => l.includes('견줌')).length, 1, '오류 화면에 견줌 한 줄');
  assert.match(꺼둠.오류, /견줌: 켠 칸이 없어 견줌 판을 싣지 않았다\(설정 「견줌」\)/);
  const 단계밖 = 견줌설정(임시, '단계밖', j => { 켜기()(j); j.견줌.감정자리.단계 = ['영상에서 뜬 장']; j.견줌.겉의결.단계 = ['영상에서 뜬 장']; j.견줌.겉의결.컨셉 = ['뮤직']; });
  for (const [이름, 설정] of [['「견줌」 절 없음', 견줌설정(임시, '절없음', j => { delete j.견줌; })], ['설정 파일 없음', path.join(임시, '없는설정.json')], ['두 칸을 켰지만 이 단계(시작 그림)가 아님', 단계밖]]) {
    const 다른 = 돌림(설정);
    같은판(다른, 꺼둠, 이름);
    assert.match(다른.오류, /견줌: 켠 칸이 없어 견줌 판을 싣지 않았다/, 이름);
  }
  assert.deepEqual(가짜.기록(), [], '꺼진 회차는 창고 도구를 부르지 않는다');
  const 옛원천 = 깃블롭(견줌전판도구);
  if (옛원천) {
    const 옛파일 = path.join(임시, '영상관문판_견줌전.py');
    fs.writeFileSync(옛파일, 옛원천);
    같은판(꺼둠, 돌림(꺼둠설정, 옛파일), '고치기 전 판 도구');
  } else {
    t.diagnostic(`고치기 전 판 도구(blob ${견줌전판도구.slice(0, 10)})를 git에서 못 읽어 견주지 못했다 — 얕은 사본`);
  }
  fs.rmSync(임시, { recursive: true, force: true });
});

test('견줌 — 굽기 전 판: 켠 칸만 잴 장(사건 「감정」 컷 → 「감정자리」 컷, 상한)을 골라 뽑기에 넘기고 정한 칸만 판목록에 실으며, 다시 회차는 잴 컷이거나 열린 줄이 있는 고친 컷만 싣고 가린 장과 지문이 같으면 이어갈장으로 넘긴다', { skip: !그림라이브러리 && 'numpy · Pillow 없음', timeout: 1800000 }, () => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-cmp-on-'));
  const 편 = 견줌편(임시);
  const 가짜 = 가짜창고(임시);
  const 검수 = 이름 => path.join(편, '검수', `굽기전_20261205-${이름}`);
  const 꺼둠 = 굽기전판(편, path.join(검수('1300'), '판'), { 설정: 견줌설정(임시, '꺼둠'), 가짜 });

  // 첫 회차 — 감정 자리만 켜고 상한 2: 후보 C3 · C1(사건) · C5(감정자리)에서 사건 차례로 C3 · C1을 고르고 C5는 넘친다
  const 감정켬 = 견줌설정(임시, '감정켬', j => { j.견줌.감정자리.상태 = '켬'; j.견줌.잴장상한 = 2; });
  const 첫 = 굽기전판(편, path.join(검수('1310'), '판'), { 설정: 감정켬, 가짜 });
  const 기록 = 가짜.기록();
  assert.deepEqual(기록.map(x => x.명령), ['뽑기'], '첫 회차는 열린 줄을 묻지 않는다');
  const 요청 = 기록[0].요청;
  assert.deepEqual(Object.keys(요청), ['편', '컨셉', '소금', '판폴더', '실림', '칸']);
  assert.equal(path.relative(편, 요청.편), '');
  assert.deepEqual([요청.컨셉, 요청.소금], ['코믹', '굽기전_20261205-1310']);
  assert.equal(path.relative(path.join(검수('1310'), '판', '견줌'), 요청.판폴더), '');
  assert.equal(path.relative(path.join(검수('1310'), '견줌실림.json'), 요청.실림), '');
  assert.deepEqual(요청.칸.map(k => [k.칸, k.단계, k.잴장.map(j => j.컷), k.이어갈장]), [['감정 자리', '시작 그림', ['C1', 'C3'], undefined]]);
  for (const j of 요청.칸[0].잴장) {
    assert.equal(j.지문, 정지지문(편, j.컷), `${j.컷}: 지문은 판에 실은 시작 그림의 sha256`);
    const 본 = 기록[0].장검사.find(x => x.컷 === j.컷);
    assert.ok(본.있음 && 본.sha256 === j.지문, `${j.컷}: 뽑기를 부를 때 잴 장 파일이 있고 그 지문이다`);
  }
  const 판목록 = 첫.판목록;
  assert.deepEqual(판목록.견줌.map(x => Object.keys(x)), [['칸', '단계', '물음', '차림', '싣지않은컷', '이어간컷']]);
  assert.deepEqual(판목록.견줌.map(x => [x.칸, x.단계, x.싣지않은컷, x.이어간컷, x.차림.length]), [['감정 자리', '시작 그림', 1, 0, 2]]);
  for (const c of 판목록.견줌[0].차림) {
    assert.deepEqual(Object.keys(c), ['차림', '묶음']);
    for (const b of c.묶음) assert.deepEqual(Object.keys(b), ['묶음', 'ㄱ', 'ㄴ', '장', '답파일']);
  }
  for (const 낱말 of ['출처', '쓴번호', '열쇠', '좋은쪽', '본보기번호', '숨은 장 답', '본보기 출처 글']) assert.ok(!JSON.stringify(판목록).includes(낱말), `판목록에 「${낱말}」`);
  assert.deepEqual(판목록.견줌안실음, ['겉의 결: 설정에서 꺼 둠 — 시험 끔']);
  assert.equal(견줌뺀판목록(판목록, 검수('1310')), 견줌뺀판목록(꺼둠.판목록, 검수('1300')), '견줌 두 칸 말고는 끈 판과 같다(꺼 둔 칸은 「못함」 · 끝 코드에 들지 않는다)');
  assert.equal(첫.코드, 꺼둠.코드);
  assert.match(첫.화면, /견줌 감정 자리: 잴 장 상한 2을 넘어 1컷은 싣지 않음/);
  assert.match(첫.화면, /견줌 안 실음: 겉의 결: 설정에서 꺼 둠 — 시험 끔/);
  assert.ok(fs.existsSync(path.join(검수('1310'), '견줌실림.json')));

  // 다시 회차 — 두 칸을 켜고 고친 컷 C1 · C2 · C4 · C6. 감정 자리: 잴 컷 C1과 열린 줄이 있는 C2만(C1은 가린 장과 지문이 같아 잇는다, 닫힌 줄의 C4는 싣지 않는다).
  //   겉의 결: 띠 끝 컷 C1 · C2 · C6만(C6은 새것부터인 가린 장 목록의 둘째와 같아 잇는다). 칸 이름은 빈칸을 가리지 않고, 굽기 전 지문은 대소문자를 가리지 않는다.
  가짜.비우기();
  const 둘켬 = 견줌설정(임시, '둘켬', 켜기());
  const 열린줄 = path.join(임시, '열린줄.json');
  const 위 = 정지지문(편, 'C1').toUpperCase();
  fs.writeFileSync(열린줄, JSON.stringify({
    관문: '굽기전', 회차: 1,
    줄: [
      { 이름: '견줌-감정자리-C2', 칸: '감정 자리', 컷: 'C2', 상태: '확인', 열림: true, 폴더: '굽기전_20261205-1310' },
      { 이름: '견줌-감정자리-C4', 칸: '감정자리', 컷: 'C4', 상태: '기각', 열림: false, 폴더: '굽기전_20261205-1310' },
    ],
    열린컷: ['C2'],
    가린장: {
      '감정 자리': { C1: [{ 지문: 위, 가린쪽: '나쁜 쪽', 상태: '확인', 폴더: '굽기전_20261205-1310' }] },
      겉의결: { C1: [{ 지문: 'ab'.repeat(32), 가린쪽: '좋은 쪽', 폴더: '굽기전_20261205-1310' }], C6: [{ 지문: 'cd'.repeat(32), 폴더: '굽기전_20261205-1310' }, { 지문: 정지지문(편, 'C6'), 가린쪽: '나쁜 쪽', 폴더: '굽기전_20261205-1300' }] },
    },
  }));
  const 다시 = 굽기전판(편, path.join(검수('1320'), '판'), { 설정: 둘켬, 가짜, 덧: ['--컷', 'C1,C2,C4,C6'], 덧환경: { SYNK_가짜열린줄: 열린줄 } });
  const 기록2 = 가짜.기록();
  assert.deepEqual(기록2.map(x => x.명령), ['열린줄', '뽑기']);
  const 물음인자 = 기록2[0].인자;
  assert.deepEqual([물음인자[0], 물음인자[2], 물음인자[3], 물음인자[4], 물음인자[6]], ['열린줄', '--관문', '굽기전', '--컷표', '--json']);
  assert.equal(path.relative(편, 물음인자[1]), '');
  assert.equal(path.relative(path.join(편, '컷표.json'), 물음인자[5]), '');
  const 칸들 = 요청칸 => 요청칸.map(k => ({ 칸: k.칸, 잴: k.잴장.map(j => j.컷), 이어: k.이어갈장 }));
  assert.deepEqual(칸들(기록2[1].요청.칸), [
    { 칸: '감정 자리', 잴: ['C2'], 이어: [{ 컷: 'C1', 지문: 위 }] },
    { 칸: '겉의 결', 잴: ['C1', 'C2'], 이어: [{ 컷: 'C6', 지문: 정지지문(편, 'C6') }] },
  ]);
  assert.deepEqual(다시.판목록.견줌.map(x => [x.칸, x.싣지않은컷, x.이어간컷, x.차림.length]), [['감정 자리', 0, 1, 2], ['겉의 결', 0, 1, 2]]);
  assert.ok(!('견줌안실음' in 다시.판목록), '두 칸을 다 켜면 「견줌안실음」이 없다');
  assert.match(다시.화면, /견줌 감정 자리: 앞 회차에 가린 장과 같아 묻지 않고 잇는 컷 C1/);

  // 잇는 컷만 남은 칸도 보낸다(잴장 빔) — 채점이 실림의 이어감 컷에 앞 판정을 다시 적는다
  가짜.비우기();
  const 잇기 = 굽기전판(편, path.join(검수('1330'), '판'), { 설정: 둘켬, 가짜, 덧: ['--컷', 'C1'], 덧환경: { SYNK_가짜열린줄: 열린줄 } });
  const 뽑기3 = 가짜.기록().find(x => x.명령 === '뽑기');
  assert.deepEqual(칸들(뽑기3.요청.칸), [{ 칸: '감정 자리', 잴: [], 이어: [{ 컷: 'C1', 지문: 위 }] }, { 칸: '겉의 결', 잴: ['C1'], 이어: undefined }]);
  assert.deepEqual(잇기.판목록.견줌.map(x => [x.칸, x.차림.length, x.이어간컷]), [['감정 자리', 0, 1], ['겉의 결', 2, 0]]);
  assert.match(잇기.화면, /견줌 감정 자리: 물을 장이 없어 잇는 컷만 싣는다/);

  // 단계 · 컨셉 한정 — 감정 자리는 이 단계(시작 그림)에도 켜 두고 겉의 결은 뮤직 컨셉에만 켜 두면, 코믹 편에서는 감정 자리만 실리고 겉의 결은 꺼 둔 칸처럼 까닭만 남는다
  가짜.비우기();
  const 한정켬 = 견줌설정(임시, '한정켬', j => { 켜기()(j); j.견줌.감정자리.단계 = ['시작 그림', '영상에서 뜬 장']; j.견줌.겉의결.컨셉 = ['뮤직']; });
  const 한정판 = 굽기전판(편, path.join(검수('1340'), '판'), { 설정: 한정켬, 가짜 });
  assert.deepEqual(가짜.기록().filter(x => x.명령 === '뽑기').map(x => x.요청.칸.map(k => k.칸)), [['감정 자리']]);
  assert.deepEqual(한정판.판목록.견줌.map(x => x.칸), ['감정 자리']);
  assert.deepEqual(한정판.판목록.견줌안실음, ['겉의 결: 설정에서 꺼 둠 — 이 컨셉(코믹)에서는 켜지 않음(켠 컨셉: 뮤직)']);
  assert.equal(견줌뺀판목록(한정판.판목록, 검수('1340')), 견줌뺀판목록(꺼둠.판목록, 검수('1300')), '한정으로 빠진 칸도 「못함」 · 끝 코드에 들지 않는다');
  fs.rmSync(임시, { recursive: true, force: true });
});

test('견줌 — 출력이 검수 폴더의 판이 아니거나 판 폴더 · 메모가 저장소에 올라가는 자리이면 뽑기를 부르지 않고 까닭을 「못함」에 남긴다', { skip: !그림라이브러리 && 'numpy · Pillow 없음', timeout: 1800000 }, (t) => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-cmp-up-'));
  const 가짜 = 가짜창고(임시);
  const 감정켬 = 견줌설정(임시, '감정켬', j => { j.견줌.감정자리.상태 = '켬'; });
  const 편 = 견줌편(임시);
  const 밖 = 굽기전판(편, path.join(편, '검수', '판'), { 설정: 감정켬, 가짜 });
  assert.deepEqual(가짜.기록(), [], '검수 폴더가 아니면 뽑기를 부르지 않는다');
  assert.ok(밖.판목록.못함.includes('견줌: 출력이 검수 폴더의 판(<편>/검수/<관문>_<시각>/판)이 아니어서 견줌 판을 싣지 않음'), JSON.stringify(밖.판목록.못함));
  assert.ok(!('견줌' in 밖.판목록));
  assert.deepEqual(밖.판목록.견줌안실음, ['겉의 결: 설정에서 꺼 둠 — 시험 끔']);
  const 저장소 = path.join(임시, '저장소');
  fs.mkdirSync(저장소);
  const 깃 = spawnSync('git', ['init', '-q', 저장소], { encoding: 'utf8' });
  if (깃.status !== 0) { t.diagnostic(`git init을 못 해 올라가는 자리 갈래는 건너뛰었다: ${깃.stderr}`); return; }
  const 안편 = 견줌편(저장소);
  const 검수폴더 = path.join(안편, '검수', '굽기전_20261205-1400');
  const 안 = 굽기전판(안편, path.join(검수폴더, '판'), { 설정: 감정켬, 가짜 });
  assert.deepEqual(가짜.기록(), [], '올라가는 자리면 뽑기를 부르지 않는다');
  assert.ok(안.판목록.못함.some(m => /^견줌: 판 폴더나 메모 아래 파일 \d+개가 git 작업 폴더 안인데 무시 규칙에 걸리지 않아 공개 저장소에 올라갈 수 있음.* — 견줌 판을 싣지 않음$/.test(m)), JSON.stringify(안.판목록.못함));
  assert.ok(!('견줌' in 안.판목록));
  assert.ok(!fs.existsSync(path.join(검수폴더, '판', '견줌')) && !fs.existsSync(path.join(검수폴더, '견줌실림.json')), '아무것도 내려놓지 않는다');
  fs.rmSync(임시, { recursive: true, force: true });
});

test('마감 판은 0토큰 모션색연속성을 기본으로 돌려 판목록 「모션색」 · 도구 · 모션색/결과.json(videoSha256)을 남기고, 의심 구간이 숫자.json 컷에 닿는다(SYNK_모션색=끔이면 끈다)', { skip: !(그림라이브러리 && ffmpeg있음) && 'numpy · Pillow · ffmpeg 없음', timeout: 1800000 }, () => {
  const 편 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-motion-'));
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-motion-set-'));
  const 영상 = path.join(편, '최종.mp4');
  const 지음 = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0xC83232:s=180x320:r=24:d=2', '-f', 'lavfi', '-i', 'color=c=0x3232C8:s=180x320:r=24:d=2',
    '-filter_complex', '[0][1]concat=n=2:v=1:a=0', '-pix_fmt', 'yuv420p', 영상], { encoding: 'utf8' });
  assert.equal(지음.status, 0, 지음.stderr);
  const 컷표 = path.join(편, '컷표.json');
  fs.writeFileSync(컷표, JSON.stringify({ 편: { 비율: '9:16' }, 장면: { 방: { 시간대: '낮' } }, 인물: {}, detail: [{ cut: 'C1', t: 0, dur: 2, 장면: '방', 인물: [] }, { cut: 'C2', t: 2, dur: 2, 장면: '방', 인물: [] }], end: 4 }));
  const 출력 = path.join(편, '검수', '판_마감');
  const 환경 = {
    ...process.env, SYNK_검사이력: '끔', SYNK_최종본캐시: '끔', SYNK_말시각: '끔', SYNK_관문귀견줌: 귀설정쓰기(임시, false),
    SYNK_마감귀캐시: path.join(임시, '귀캐시'), SYNK_AGY_BIN: path.join(임시, '없는-agy.exe'),
  };
  delete 환경.SYNK_모션색;
  const 돌림 = (덧 = {}) => {
    fs.rmSync(출력, { recursive: true, force: true });
    const r = spawnSync('python', ['-I', '-X', 'utf8', path.join(뿌리, 'tools', '영상관문판.py'), 컷표, '--관문', '마감', '--최종', 영상, '--출력', 출력],
      { encoding: 'utf8', env: { ...환경, ...덧 }, maxBuffer: 1 << 26, timeout: 900000 });
    assert.ok(fs.existsSync(path.join(출력, '판목록.json')), `판목록을 못 냈다: ${String(r.stderr).slice(-1500)}`);
    return { r, 판: JSON.parse(fs.readFileSync(path.join(출력, '판목록.json'), 'utf8')), 숫자: JSON.parse(fs.readFileSync(path.join(출력, '숫자.json'), 'utf8')) };
  };
  const 해시 = 지문셈.createHash('sha256').update(fs.readFileSync(영상)).digest('hex');
  const { r, 판, 숫자 } = 돌림();
  const 결과 = JSON.parse(fs.readFileSync(path.join(출력, '모션색', '결과.json'), 'utf8'));
  assert.equal(결과.schema, 'synk-motion-color-gate/v1');
  assert.equal(결과.videoSha256, 해시);
  assert.equal(판.최종지문, 해시);
  const 줄 = 판.도구.find(d => d.이름 === '모션색연속성');
  assert.ok(줄, JSON.stringify(판.도구));
  assert.equal(줄.끝코드, 1, '빨강 → 파랑 컷 경계 색 튐은 의심(끝 코드 1)');
  assert.match(줄.요약, /^움직임 0 · 플리커 0 · 색 튐 1 · 의심구간 1 \((cv2-farneback|numpy-blockmatch)\)$/);
  assert.equal(path.resolve(줄.결과), path.resolve(출력, '모션색', '결과.json'));
  assert.ok(!판.못함.some(m => m.includes('모션색')), `의심 발견은 계측 실패가 아니다: ${JSON.stringify(판.못함)}`);
  const 칸 = 판.모션색;
  assert.deepEqual([칸.videoSha256, 칸.pass, 칸.motionCount, 칸.flickerCount, 칸.colorJumpCount], [해시, false, 0, 0, 1]);
  assert.equal(path.resolve(칸.결과), path.resolve(출력, '모션색', '결과.json'));
  assert.equal(칸.focusWindows.length, 1);
  const w = 칸.focusWindows[0];
  assert.ok(w.startSec < 2 && w.endSec > 2 && /color_jump/.test(w.reason), JSON.stringify(w));
  const 글 = `${w.startSec.toFixed(2)}–${w.endSec.toFixed(2)}초 · color_jump`;
  assert.deepEqual(숫자.컷.C1.모션색, [글], '경계 앞 컷');
  assert.deepEqual(숫자.컷.C2.모션색, [글], '경계 뒤 컷');
  assert.ok(!판.살펴볼움직임.includes('C1') && !판.살펴볼움직임.includes('C2'), '색 튐만으로는 살펴볼 움직임에 넣지 않는다');
  assert.ok(!fs.existsSync(path.join(출력, '모션색.stdout.txt')), 'stdout 사본은 지운다');
  assert.match(r.stdout, /모션색연속성 움직임 0 · 플리커 0 · 색 튐 1/);

  const 끔 = 돌림({ SYNK_모션색: '끔' });
  assert.ok(!('모션색' in 끔.판), '끄면 판목록 칸이 없다');
  assert.ok(!끔.판.도구.some(d => d.이름 === '모션색연속성'));
  assert.ok(!fs.existsSync(path.join(출력, '모션색')) && !fs.existsSync(path.join(출력, '모션색.오류.txt')));
  assert.ok(!('모션색' in 끔.숫자.컷.C1));
  fs.rmSync(편, { recursive: true, force: true });
  fs.rmSync(임시, { recursive: true, force: true });
});

test('견줌 — 마감 판: 최종본에서 잴 컷의 장을 떠 닮음 지문(16진 16자)과 함께 넘기고(겉의 결은 띠의 첫 컷과 끝 컷), 다시 회차는 닮음 거리 「같은장거리」 이하만 이어갈장으로 넘긴다', { skip: !(그림라이브러리 && ffmpeg있음) && 'numpy · Pillow · ffmpeg 없음', timeout: 1800000 }, () => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-cmp-fin-'));
  const 편 = path.join(임시, '편');
  fs.mkdirSync(편);
  const 영상 = path.join(편, '최종.mp4');
  const 지음 = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=180x320:r=24:d=2', '-f', 'lavfi', '-i', 'smptebars=s=180x320:r=24:d=2', '-f', 'lavfi', '-i', 'rgbtestsrc=s=180x320:r=24:d=2',
    '-filter_complex', '[0][1][2]concat=n=3:v=1:a=0', '-pix_fmt', 'yuv420p', 영상], { encoding: 'utf8' });
  assert.equal(지음.status, 0, 지음.stderr);
  const 줄 = (i, band, 더 = {}) => ({ cut: `C${i}`, t: (i - 1) * 2, dur: 2, 장면: '방', 인물: [], band, ...더 });
  fs.writeFileSync(path.join(편, '컷표.json'), JSON.stringify({
    컨셉: '스릴러', 편: { 비율: '9:16' }, 장면: { 방: { 시간대: '낮' } }, 인물: {}, 사건: [{ 목적: '가', 감정: 'C2' }],
    detail: [줄(1, '기', { 감정자리: '수아 — 놀람' }), 줄(2, '승'), 줄(3, '결')], end: 6,
  }));
  const 가짜 = 가짜창고(임시);
  const 설정 = 견줌설정(임시, '둘켬', 켜기());
  const 마감판 = (출력, 덧 = [], 덧환경 = {}) => {
    const r = spawnSync('python', ['-I', '-X', 'utf8', 견줌판도구, path.join(편, '컷표.json'), '--관문', '마감', '--최종', 영상, '--출력', 출력, ...덧], {
      encoding: 'utf8', maxBuffer: 1 << 26, timeout: 900000,
      env: {
        ...process.env, ...가짜.환경, SYNK_검사이력: '끔', SYNK_최종본캐시: '끔', SYNK_말시각: '끔', SYNK_관문귀견줌: 설정,
        SYNK_마감귀캐시: path.join(임시, '귀캐시'), SYNK_AGY_BIN: path.join(임시, '없는-agy.exe'), ...덧환경,
      },
    });
    assert.ok(fs.existsSync(path.join(출력, '판목록.json')), `판목록을 못 냈다: ${String(r.stderr).slice(-1500)}`);
    return { 코드: r.status, 화면: String(r.stdout), 판목록: JSON.parse(fs.readFileSync(path.join(출력, '판목록.json'), 'utf8')) };
  };
  const 첫 = 마감판(path.join(편, '검수', '마감_20261205-1500', '판'));
  const 뽑기 = 가짜.기록().find(x => x.명령 === '뽑기');
  assert.ok(뽑기, `뽑기를 부르지 않았다: ${JSON.stringify(첫.판목록.못함)}`);
  assert.deepEqual(뽑기.요청.칸.map(k => [k.칸, k.단계, k.잴장.map(j => j.컷)]), [['감정 자리', '영상에서 뜬 장', ['C1', 'C2']], ['겉의 결', '영상에서 뜬 장', ['C1', 'C2', 'C3']]]);
  assert.equal(뽑기.요청.컨셉, '스릴러');
  const 지문 = {};
  for (const k of 뽑기.요청.칸) {
    for (const j of k.잴장) {
      assert.match(j.지문, /^[0-9a-f]{16}$/, `${k.칸} ${j.컷}`);
      if (지문[j.컷]) assert.deepEqual([j.지문, j.경로], 지문[j.컷], '같은 컷은 칸이 달라도 한 번 뜬 한 장이다');
      지문[j.컷] = [j.지문, j.경로];
    }
  }
  for (const x of 뽑기.장검사) assert.ok(x.있음 && x.png, `${x.칸} ${x.컷}: 뽑기를 부를 때 잴 장이 png로 있다`);
  assert.equal(new Set(Object.values(지문).map(x => x[0])).size, 3, '컷마다 다른 장');
  assert.deepEqual(첫.판목록.견줌.map(x => [x.칸, x.단계]), [['감정 자리', '영상에서 뜬 장'], ['겉의 결', '영상에서 뜬 장']]);
  assert.ok(!첫.판목록.못함.some(m => m.includes('견줌')), JSON.stringify(첫.판목록.못함));

  // 다시 회차 — C1은 비트 다섯이 달라 잇고(거리 5 이하), C2는 여섯이 달라 다시 묻는다. C3은 감정 자리의 열린 줄로 감정 자리에도 실리고, 겉의 결은 같은 지문(대문자)이라 잇는다
  가짜.비우기();
  const 비트 = (h, n) => (BigInt(`0x${h}`) ^ ((1n << BigInt(n)) - 1n)).toString(16).padStart(16, '0');
  const 열린줄 = path.join(임시, '열린줄.json');
  fs.writeFileSync(열린줄, JSON.stringify({
    관문: '마감', 회차: 1,
    줄: [{ 이름: '견줌-감정자리-C3', 칸: '감정 자리', 컷: 'C3', 상태: '확인', 열림: true, 폴더: '마감_20261205-1500' }],
    열린컷: ['C3'],
    가린장: {
      감정자리: { C1: [{ 지문: 비트(지문.C1[0], 5), 가린쪽: '나쁜 쪽', 폴더: '마감_20261205-1500' }], C2: [{ 지문: 비트(지문.C2[0], 6), 가린쪽: '나쁜 쪽', 폴더: '마감_20261205-1500' }] },
      '겉의 결': { C3: [{ 지문: 지문.C3[0].toUpperCase(), 가린쪽: '좋은 쪽', 폴더: '마감_20261205-1500' }] },
    },
  }));
  마감판(path.join(편, '검수', '마감_20261205-1510', '판'), ['--컷', 'C1,C2,C3'], { SYNK_가짜열린줄: 열린줄 });
  const 기록2 = 가짜.기록();
  assert.deepEqual(기록2.map(x => x.명령), ['열린줄', '뽑기']);
  assert.deepEqual(기록2[0].인자.slice(2, 4), ['--관문', '마감']);
  assert.deepEqual(기록2[1].요청.칸.map(k => ({ 칸: k.칸, 잴: k.잴장.map(j => j.컷), 이어: k.이어갈장 })), [
    { 칸: '감정 자리', 잴: ['C2', 'C3'], 이어: [{ 컷: 'C1', 지문: 비트(지문.C1[0], 5) }] },
    { 칸: '겉의 결', 잴: ['C1', 'C2'], 이어: [{ 컷: 'C3', 지문: 지문.C3[0].toUpperCase() }] },
  ]);
  for (const k of 기록2[1].요청.칸) for (const j of k.잴장) assert.equal(j.지문, 지문[j.컷][0], `${j.컷}: 같은 최종본의 같은 자리에서 뜬 장은 지문이 같다`);
  fs.rmSync(임시, { recursive: true, force: true });
});

test('견줌 — --견줌만은 편 · 컷표 없이 되돌려 요청으로 뽑기를 부르고 「견줌」만 든 판목록을 놓으며, 설정을 보지 않고, 편 폴더의 검수/ 아래 · 이미 뜬 출력 · 틀린 인자는 거절한다', { skip: !그림라이브러리 && 'numpy · Pillow 없음', timeout: 900000 }, () => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-cmp-only-'));
  const 가짜 = 가짜창고(임시);
  const 깨진설정 = path.join(임시, '깨짐.json');
  fs.writeFileSync(깨진설정, '{');
  const 돌만 = (출력, 바꿈 = {}, 덧환경 = {}) => {
    const 값 = { '--칸': '감정자리', '--단계': '영상에서뜬 장', '--컨셉': '코믹', '--돌림': '2', '--소금': '되돌려-1', '--출력': 출력, ...바꿈 };
    const 인자 = Object.entries(값).filter(([, v]) => v !== null).flat();
    const r = spawnSync('python', ['-I', '-X', 'utf8', 견줌판도구, '--견줌만', ...인자], {
      encoding: 'utf8', maxBuffer: 1 << 26, timeout: 300000, env: { ...process.env, ...가짜.환경, SYNK_관문귀견줌: 깨진설정, ...덧환경 },
    });
    return { 코드: r.status, 화면: String(r.stdout), 오류: String(r.stderr) };
  };
  const 출력 = path.join(임시, '되돌려', '감정자리_2');
  const 됨 = 돌만(출력);
  assert.equal(됨.코드, 0, 됨.오류);
  const 기록 = 가짜.기록();
  assert.deepEqual(기록.map(x => x.명령), ['뽑기']);
  const 요청 = 기록[0].요청;
  assert.deepEqual(Object.keys(요청), ['되돌려', '컨셉', '소금', '판폴더', '실림', '칸'], '편과 잴장 없이 되돌려 요청이다');
  assert.deepEqual([요청.되돌려, 요청.컨셉, 요청.소금, 요청.칸], [{ 돌림: 2 }, '코믹', '되돌려-1', [{ 칸: '감정 자리', 단계: '영상에서 뜬 장' }]]);
  assert.equal(path.relative(path.join(출력, '판', '견줌'), 요청.판폴더), '');
  assert.equal(path.relative(path.join(출력, '견줌실림.json'), 요청.실림), '');
  const 판목록 = JSON.parse(fs.readFileSync(path.join(출력, '판', '판목록.json'), 'utf8'));
  assert.deepEqual(Object.keys(판목록), ['견줌', '메모자리']);
  assert.equal(판목록.메모자리.됨, true, '저장소 밖 임시 폴더는 받는 자리다');
  assert.deepEqual(판목록.견줌.map(x => Object.keys(x)), [['칸', '단계', '물음', '차림']]);
  assert.deepEqual(판목록.견줌[0].차림.map(c => [c.차림, c.묶음.map(b => [b.묶음, b.장.length, b.답파일])]), [['1', [[1, 4, '메모/견줌_감정자리_1_1.txt']]], ['2', [[1, 4, '메모/견줌_감정자리_2_1.txt']]]]);
  for (const 낱말 of ['출처', '쓴번호', '열쇠', '좋은쪽', '본보기번호']) assert.ok(!JSON.stringify(판목록).includes(낱말), `판목록에 「${낱말}」`);
  assert.ok(fs.existsSync(path.join(출력, '견줌실림.json')));
  assert.match(됨.화면, /견줌만 감정 자리 · 영상에서 뜬 장 · 돌림 2: 차림 2 · 검수자 2/);
  가짜.비우기();
  for (const [이름, 출, 바꿈, 글] of [
    ['이미 뜬 출력', 출력, {}, /이미 뜬 출력이다/],
    ['편 폴더의 검수/ 아래', path.join(임시, '편', '검수', '되돌려'), {}, /검수\/ 아래에 두지 않는다/],
    ['모르는 칸', path.join(임시, '되돌려', '말소리'), { '--칸': '말소리' }, /--칸은 감정 자리 · 겉의 결/],
    ['돌림 넷', path.join(임시, '되돌려', '넷'), { '--돌림': '4' }, /--돌림/],
    ['소금 없음', path.join(임시, '되돌려', '소금'), { '--소금': null }, /--소금/],
  ]) {
    const r = 돌만(출, 바꿈);
    assert.equal(r.코드, 1, `${이름}: 끝 코드 ${r.코드} — ${r.오류}`);
    assert.match(r.오류, 글, 이름);
  }
  assert.deepEqual(가짜.기록(), [], '거절한 실행은 뽑기를 부르지 않는다');
  const 못 = 돌만(path.join(임시, '되돌려', '못뜸'), {}, { SYNK_가짜뽑기: '실패' });
  assert.equal(못.코드, 2, 못.오류);
  assert.match(못.오류, /견줌만: 판을 못 뜸 — 창고가 없다/);
  assert.ok(!fs.existsSync(path.join(임시, '되돌려', '못뜸', '판', '판목록.json')));
  fs.rmSync(임시, { recursive: true, force: true });
});

test('견줌 — 판 도구의 잴 장 고르기 · 상한 차례 · 같은 장 · 설정 읽기 · 묶음 · 올라가는 자리 · 판목록 옮기기 · 뽑기 받기', { skip: !그림라이브러리 && 'numpy · Pillow 없음', timeout: 600000 }, (t) => {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-cmp-fn-'));
  const 가짜 = 가짜창고(임시);
  const r = spawnSync('python', ['-I', '-X', 'utf8', '-c', String.raw`
import sys, json, os, subprocess, importlib.util, pathlib
경로, 임시 = sys.argv[1], pathlib.Path(sys.argv[2])
spec = importlib.util.spec_from_file_location("관문판", 경로)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
나감 = {"물음": m.견줌물음}
컷들 = [f"C{i}" for i in range(1, 9)]
표 = {"사건": [{"감정": "C4"}, {"감정": "C2"}, {"감정": "C4"}, {"감정": "C9"}, {"감정": " C6 "}, "글", {"감정": 3}, {"목적": "감정 없음"}],
     "detail": [{"cut": "C1", "band": "기", "감정자리": "가 — 놀람"}, {"cut": "C2", "감정자리": ""}, {"cut": "C2", "band": "기"},
                {"cut": "C3", "감정자리": False}, {"cut": "C4", "band": "승"}, {"cut": "C5"}, {"cut": "C6", "band": "결", "감정자리": "나 — 울음"},
                {"cut": "C7", "band": "승"}, {"cut": "C8"}, "줄 아님"],
     "seq": [["C2", 2, "승", ""], ["C3", 4, "승", ""], ["C5", 8, "전", ""], ["C8"]]}
잴 = m.견줌잴컷(표, 컷들)
나감["잴"] = 잴
나감["고름"] = [m.감정고르기(["C1", "C2", "C4", "C6"], 잴["사건"], 잴["자리"], 잴["순"], 2, ["C6"]),
               m.감정고르기(["C1", "C2", "C4", "C6"], 잴["사건"], 잴["자리"], 잴["순"], 3),
               m.감정고르기(["C1", "C2", "C4", "C6"], 잴["사건"], 잴["자리"], 잴["순"], 12)]
sha, d = "ab" * 32, 0x0f0f0f0f0f0f0f0f
hx = lambda v: f"{v:016x}"
나감["같은장"] = {
    "굽기전같음": m.같은장("굽기전", sha, [{"지문": "cd" * 32}, {"지문": sha.upper()}], 5),
    "굽기전다름": m.같은장("굽기전", sha, [{"지문": "cd" * 32}], 5),
    "마감": m.같은장("마감", hx(d), [{"지문": "글"}, {"지문": hx(d ^ 0b111111)}, {"지문": hx(d ^ 0b11111)}, {"지문": hx(d)}], 5),
    "마감0": m.같은장("마감", hx(d), [{"지문": hx(d ^ 1)}, {"지문": hx(d).upper()}], 0),
    "마감멂": m.같은장("마감", hx(d), [{"지문": hx(d ^ 0b111111)}], 5),
    "목록아님": m.같은장("마감", hx(d), {"지문": hx(d)}, 5),
    "지문없음": m.같은장("굽기전", sha, [{"가린쪽": "ㄱ"}, None, {"지문": ""}], 5),
    "기대": [sha.upper(), hx(d ^ 0b11111), hx(d).upper()],
}
def 설정(이름, 글):
    p = 임시 / 이름
    if 글 is not None:
        p.write_text(글, encoding="utf-8")
    os.environ["SYNK_관문귀견줌"] = str(p)
    return list(m.견줌설정읽기())
나감["설정"] = {
    "없음": 설정("없음.json", None),
    "깨짐": 설정("깨짐.json", "{"),
    "절없음": 설정("절없음.json", json.dumps({"마감관문에서돌림": False})),
    "감정켬": 설정("감정켬.json", json.dumps({"견줌": {"감정자리": {"상태": "켬", "까닭": "잼"}, "겉의결": {"상태": "끔", "까닭": " 짓기 전 "}, "잴장상한": 3, "같은장거리": 0}})),
    "이상함": 설정("이상함.json", json.dumps({"견줌": {"감정자리": {"상태": "on"}, "겉의결": "켬", "잴장상한": True, "같은장거리": -1}})),
    "글수": 설정("글수.json", json.dumps({"견줌": {"감정자리": {"상태": "켬"}, "겉의결": {"상태": "켬"}, "잴장상한": "3", "같은장거리": 2.5}})),
}
def 한정(이름, 견줌, 단계, 컨셉):
    p = 임시 / 이름
    p.write_text(json.dumps({"견줌": 견줌}), encoding="utf-8")
    os.environ["SYNK_관문귀견줌"] = str(p)
    return list(m.견줌설정읽기(단계, 컨셉))[:2]
둘한정 = {"감정자리": {"상태": "켬", "단계": ["영상에서 뜬 장"]}, "겉의결": {"상태": "켬", "단계": ["영상에서 뜬 장"], "컨셉": ["뮤직"]}}
나감["한정"] = {
    "둘다": 한정("한정1.json", 둘한정, "영상에서 뜬 장", "뮤직"),
    "컨셉밖": 한정("한정2.json", 둘한정, "영상에서 뜬 장", "감동"),
    "단계밖": 한정("한정3.json", 둘한정, "시작 그림", "뮤직"),
    "붙여씀": 한정("한정4.json", 둘한정, "영상에서뜬장", None),
    "꼴": 한정("한정5.json", {"감정자리": {"상태": "켬", "단계": "영상에서 뜬 장"}, "겉의결": {"상태": "켬", "컨셉": []}}, "영상에서 뜬 장", "뮤직"),
    "비움": 한정("한정6.json", {"감정자리": {"상태": "켬", "단계": None, "컨셉": None}, "겉의결": {"상태": "끔", "까닭": "잼", "단계": ["시작 그림"]}}, "시작 그림", None),
}
나감["묶음"] = {n: m.묶음크기(n) for n in (0, 1, 4, 5, 8, 9, 12, 13)}
나감["놓일"] = [str(pathlib.Path(p).relative_to(임시)).replace(os.sep, "/") for p in m.견줌놓일파일(임시 / "판" / "견줌", 임시 / "검수폴더", "감정 자리", 5)]
나감["밖"] = list(m.안올라가는지([임시 / "밖" / "판" / "ㄱ.png"]))
저장소 = 임시 / "저장소"
저장소.mkdir()
나감["깃"] = subprocess.run(["git", "init", "-q", str(저장소)], capture_output=True).returncode == 0
if 나감["깃"]:
    검 = 저장소 / "편" / "검수" / "굽기전_20261205-1200"
    파일들 = [검 / "판" / "견줌" / "감정자리" / "1" / "1" / "ㄱ.png", 검 / "메모" / "견줌_감정자리_1_1.txt"]
    나감["무시없음"] = list(m.안올라가는지(파일들))
    (저장소 / ".gitignore").write_text("편/검수/*/판/\n", encoding="utf-8")
    나감["판만무시"] = list(m.안올라가는지(파일들))
    (저장소 / ".gitignore").write_text("편/검수/*/판/\n편/검수/*/메모/\n", encoding="utf-8")
    나감["둘다무시"] = list(m.안올라가는지(파일들))
나감["판목록"] = m.견줌판목록([{"칸": "감정자리", "단계": "시작 그림", "출처": "x", "쓴번호": [1], "차림": [{"차림": 1, "본보기번호": [3], "묶음": [
    {"묶음": 1, "ㄱ": "a", "ㄴ": "b", "장": ["c", "d"], "답파일": "메모/x.txt", "열쇠": "k", "좋은쪽": "ㄱ"}]}]}, "글"], {"감정 자리": 2}, {"감정 자리": 1})
from PIL import Image
그림 = 임시 / "장.png"
Image.new("RGB", (8, 8), (1, 2, 3)).save(그림)
(임시 / "뽑기검수").mkdir()
요청 = {"편": str(임시 / "편"), "컨셉": "공통", "소금": "s", "판폴더": str(임시 / "뽑기판" / "견줌"), "실림": str(임시 / "뽑기검수" / "견줌실림.json"),
       "칸": [{"칸": k, "단계": "시작 그림", "잴장": [{"컷": "C1", "경로": str(그림), "지문": "f"}]} for k in ("감정 자리", "겉의 결")]}
def 받기(방식):
    os.environ["SYNK_가짜뽑기"] = 방식
    못함 = []
    뜬 = m.뽑기받기(요청, 임시 / f"요청_{방식 or '됨'}.json", 못함)
    return {"뜬칸": [x.get("칸") for x in 뜬] if 뜬 else None, "못함": 못함}
나감["뽑기"] = {"됨": 받기(""), "일부": 받기("일부"), "실패": 받기("실패"), "깨짐": 받기("깨짐")}
나감["명령"] = m.본보기명령("뽑기")
print(json.dumps(나감, ensure_ascii=False))
`, 견줌판도구, 임시], { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 600000, env: { ...process.env, ...가짜.환경 } });
  assert.equal(r.status, 0, r.stderr);
  const 나감 = JSON.parse(r.stdout.trim().split('\n').at(-1));
  // 잴 장 고르기 — 띠는 detail 「band」가 먼저이고 없으면 seq 셋째 칸, 사건 「감정」은 있는 컷만 사건 차례로 한 번씩, 「감정자리」는 빈 글 · 거짓을 빼고
  assert.deepEqual(나감.잴, { 사건: ['C4', 'C2', 'C6'], 자리: ['C1', 'C6'], 겉: ['C1', 'C2', 'C3', 'C5', 'C6', 'C7'], 순: ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8'] });
  // 상한을 넘으면 ① 열린 줄이 있는 컷 ② 사건 「감정」 컷 ③ 「감정자리」 컷으로 고르고, 고른 컷은 컷 차례로 낸다
  assert.deepEqual(나감.고름, [[['C4', 'C6'], 2], [['C2', 'C4', 'C6'], 1], [['C1', 'C2', 'C4', 'C6'], 0]]);
  const 같 = 나감.같은장;
  assert.deepEqual([같.굽기전같음, 같.마감, 같.마감0], 같.기대, '받은 지문 글 그대로 돌려준다(새것부터 처음 맞는 것)');
  assert.deepEqual([같.굽기전다름, 같.마감멂, 같.목록아님, 같.지문없음], [null, null, null, null]);
  const 설 = 나감.설정;
  assert.deepEqual(설.없음, [[], [], 12, 5, null], '설정 파일이 없으면 모두 꺼진 것 — 아무것도 남기지 않는다');
  assert.deepEqual(설.깨짐.slice(0, 4), [[], [], 12, 5]);
  assert.match(설.깨짐[4], /^견줌 설정을 못 읽어 견줌을 싣지 않음: /);
  assert.deepEqual(설.절없음, [[], [], 12, 5, null], '「견줌」 절이 없으면 모두 꺼진 것');
  assert.deepEqual(설.감정켬, [['감정 자리'], [['겉의 결', '짓기 전']], 3, 0, null]);
  assert.deepEqual(설.이상함, [[], [['감정 자리', '설정에 켬이 없음'], ['겉의 결', '설정에 켬이 없음']], 12, 5, null], '「켬」 글만 켠다 · 수가 아닌 상한 · 음수 거리는 처음 값');
  assert.deepEqual(설.글수, [['감정 자리', '겉의 결'], [], 12, 5, null]);
  // 켠 칸의 「단계」 · 「컨셉」 한정 — 되돌려 잰 단계와 컨셉에서만 싣는다(이름은 빈칸을 가리지 않고, 비운 값은 한정이 아니며, 목록 꼴이 아니거나 편의 컨셉을 모르면 싣지 않는다)
  const 한 = 나감.한정;
  assert.deepEqual(한.둘다, [['감정 자리', '겉의 결'], []]);
  assert.deepEqual(한.컨셉밖, [['감정 자리'], [['겉의 결', '이 컨셉(감동)에서는 켜지 않음(켠 컨셉: 뮤직)']]]);
  assert.deepEqual(한.단계밖, [[], [['감정 자리', '이 단계(시작 그림)에서는 켜지 않음(켠 단계: 영상에서 뜬 장)'], ['겉의 결', '이 단계(시작 그림)에서는 켜지 않음(켠 단계: 영상에서 뜬 장)']]]);
  assert.deepEqual(한.붙여씀, [['감정 자리'], [['겉의 결', '이 편의 컨셉 값을 몰라 켜지 않음(켠 컨셉: 뮤직)']]]);
  assert.deepEqual(한.꼴, [[], [['감정 자리', '설정의 「단계」 값이 이름의 목록이 아님'], ['겉의 결', '이 컨셉(뮤직)에서는 켜지 않음(켠 컨셉: 없음)']]]);
  assert.deepEqual(한.비움, [['감정 자리'], [['겉의 결', '잼']]], '비운 값은 한정이 아니고, 꺼 둔 칸은 제 까닭 그대로다');
  // 묶음 — 관문본보기.js 묶음나누기와 같은 셈(넷까지 고르게)
  assert.equal(Number(/const 묶음상한 = (\d+)/.exec(fs.readFileSync(path.join(뿌리, 'tools', '관문본보기.js'), 'utf8'))[1]), 4, '창고 도구의 묶음 상한이 판 도구의 셈과 같다');
  assert.deepEqual(나감.묶음, { 0: [], 1: [1], 4: [4], 5: [3, 2], 8: [4, 4], 9: [3, 3, 3], 12: [4, 4, 4], 13: [4, 3, 3, 3] });
  assert.equal(나감.놓일.length, 30, '차림 둘 × (묶음 하나: ㄱ · ㄴ · 장 다섯 · 답 + 묶음 둘: ㄱ · ㄴ · 장 넷 · 답)');
  for (const p of ['판/견줌/감정자리/1/1/장05.png', '판/견줌/감정자리/2/2/장04.png', '검수폴더/메모/견줌_감정자리_2_2.txt']) assert.ok(나감.놓일.includes(p), p);
  assert.ok(!나감.놓일.includes('판/견줌/감정자리/2/2/장05.png'));
  assert.deepEqual(나감.밖, [true, null], '저장소 밖은 올라가지 않는 자리');
  if (나감.깃) {
    assert.equal(나감.무시없음[0], false);
    assert.match(나감.무시없음[1], /파일 2개가 git 작업 폴더 안인데 무시 규칙에 걸리지 않아/);
    assert.equal(나감.판만무시[0], false);
    assert.match(나감.판만무시[1], /파일 1개가 .*예: 편\/검수\/굽기전_20261205-1200\/메모\/견줌_감정자리_1_1\.txt/);
    assert.deepEqual(나감.둘다무시, [true, null], '아직 없는 폴더도 그 아래 파일 경로로 물어 「판/」 · 「메모/」 꼴 규칙에 걸린다');
  } else t.diagnostic('git init을 못 해 저장소 안 갈래는 건너뛰었다');
  assert.deepEqual(나감.판목록, [{ 칸: '감정 자리', 단계: '시작 그림', 물음: 나감.물음['감정 자리'], 차림: [{ 차림: '1', 묶음: [{ 묶음: 1, ㄱ: 'a', ㄴ: 'b', 장: ['c', 'd'], 답파일: '메모/x.txt' }] }], 싣지않은컷: 2, 이어간컷: 1 }], '판목록에는 정한 칸만 옮긴다');
  const 뽑 = 나감.뽑기;
  assert.deepEqual(뽑.됨, { 뜬칸: ['감정 자리', '겉의 결'], 못함: [] });
  assert.deepEqual(뽑.일부, { 뜬칸: ['감정 자리'], 못함: ['견줌 겉의 결 · 시작 그림: 못 뜸 — 본보기가 모자라다: 같은 단계에서 쓸 수 있는 좋음 1 · 나쁨 0'] });
  assert.deepEqual(뽑.실패, { 뜬칸: null, 못함: ['견줌: 판을 못 뜸 — 창고가 없다'] });
  assert.equal(뽑.깨짐.뜬칸, null);
  assert.match(뽑.깨짐.못함[0], /^견줌: 판 뜨기\(관문본보기\.js 뽑기\)의 답을 못 읽음\(끝 코드 1\) — /);
  assert.ok(!/[A-Za-z]:[\\/]/.test(뽑.깨짐.못함[0]) && !뽑.깨짐.못함[0].includes('창고\\열쇠'), `창고 도구의 오류 글에 든 경로는 가린다: ${뽑.깨짐.못함[0]}`);
  assert.deepEqual(나감.명령, ['node', 가짜.환경.SYNK_관문본보기도구, '뽑기'], '창고 도구는 환경 변수로 바꿔 끼운다');
  fs.rmSync(임시, { recursive: true, force: true });
});

// ── GPT 백엔드 검수(origin-261205-video-gate-b) 회귀 — GA1~GA3 · GE1 · GE2 ──

test('GA1 — 기본 관점이 모두 비고 견줌 검수자만 Fable로 답한 회차는 모델 확인이 맞음이 아니다(견줌 모델도 받는 모델로 본다)', async () => {
  const 빈관점 = l => !견줌라벨.test(l);
  const r = await 견줌모의({ 판: 견줌실은판(), 빈: 빈관점 });
  assert.ok(r.부름.some(견줌인가), '견줌 검수자는 답했다');
  assert.equal(r.결과.모델확인.맞음, false, '견줌 답만으로 「그대로」 결과를 쓰지 않는다');
  assert.deepEqual(r.결과.모델확인.본것, ['claude-fable-5-2']);
  assert.ok(r.로그.some(l => /기본 관점.*받는 모델로 답한 검수자가 없다/.test(l)), r.로그.join('\n'));
  assert.equal(r.반환.모델확인.맞음, false);
  // 기본 관점이 하나라도 Fable로 답하면 맞음이다
  const 하나 = await 견줌모의({ 판: 견줌실은판(), 빈: l => !견줌라벨.test(l) && !l.startsWith('얼굴') });
  assert.equal(하나.결과.모델확인.맞음, true);
  // 견줌 검수자가 받지 않는 모델이면 맞음이 아니다
  const 견줌틀림 = await 견줌모의({ 판: 견줌실은판(), 견줌모델: 'claude-sonnet-5-5' });
  assert.equal(견줌틀림.결과.모델확인.맞음, false);
  assert.ok(견줌틀림.결과.모델확인.본것.includes('claude-sonnet-5-5'));
});

test('GA2 — 견줌 검수자가 못 연 그림을 알리면 결과 「견줌」에 그 수가 남고 「빠짐」에 그 답은 채점에 쓰지 않는다고 적는다(채점이 그 답 파일을 버린다)', async () => {
  const r = await 견줌모의({ 판: 견줌실은판(), 못연: l => (l === '견줌 감정 자리 1-2' ? 3 : 0) });
  const 그것 = r.결과.견줌.find(x => x.칸 === '감정 자리' && x.차림 === '1' && x.묶음 === 2);
  assert.equal(그것.못연그림수, 3);
  assert.ok(r.결과.빠짐.some(x => /견줌 검수자가 그림 3장을 못 열었다\(그 답은 채점에 쓰지 않는다\): 감정 자리 차림 1 묶음 2/.test(x)), r.결과.빠짐.join('\n'));
  assert.ok(r.로그.some(l => /못 연 그림 3장 — 이 답 파일은 채점에 쓰지 않는다/.test(l)));
  // 채점 쪽 — 관문본보기.js가 결과.json 「견줌」의 못연그림수를 읽어 그 묶음 · 차림을 버린다
  const 원천 = fs.readFileSync(path.join(뿌리, 'tools', '관문본보기.js'), 'utf8');
  assert.match(원천, /못연그림수/);
  assert.match(원천, /'못 연 그림'/);
});

test('GA3 — 견줌만은 판폴더가 출력 아래의 판이 아니거나 출력이 저장소에 올라가는 자리(docs/ 따위)면 검수자를 띄우지 않고 거절한다', async () => {
  const 판 = { 견줌: [견줌칸('감정 자리', { 잴수: 2, 뿌리폴더: 'C:/창고/되돌려/1/판/견줌' })] };
  for (const [인자, 글] of [
    [{ 견줌만: true, 출력: 'C:/SYNK/docs/되돌려', 판폴더: 'C:/창고/되돌려/1/판' }, /args\.판폴더는 args\.출력 아래의 판이다/],
    [{ 견줌만: true, 출력: 'C:/SYNK/docs/되돌려', 판폴더: 'C:/SYNK/docs/되돌려/판' }, /저장소에 올라가는 자리 같다/],
    [{ 견줌만: true, 출력: 'D:\\SYNK\\tools\\되돌려', 판폴더: 'D:\\SYNK\\tools\\되돌려\\판' }, /저장소에 올라가는 자리 같다/],
  ]) {
    const 부름 = [];
    await assert.rejects(견줌모의({ 판, 인자, 부름 }), 글);
    assert.equal(부름.length, 0, `${JSON.stringify(인자)}: 거절하기 전에 에이전트를 띄웠다`);
  }
  // 경로 꼴(역슬래시 · 끝 빗금 · 드라이브 글자 크기)이 달라도 같은 자리면 받는다
  const 됨 = await 견줌모의({ 판, 인자: { 견줌만: true, 출력: 'c:\\창고\\되돌려\\1\\', 판폴더: 'C:/창고/되돌려/1/판' } });
  assert.equal(됨.결과.견줌만, true);
});

// 판 도구(파이썬)를 numpy · Pillow 없이 불러 견줌 · 귀 도우미만 돌린다 — 빈 꼴 모듈을 앞에 끼운다
const 파이썬 = spawnSync('python', ['-I', '-X', 'utf8', '-c', 'import sys'], { encoding: 'utf8' }).status === 0;
function 판도구돌리기(몸, 덧환경 = {}) {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), '판도구-'));
  for (const p of ['numpy/__init__.py', 'PIL/__init__.py', 'PIL/Image.py', 'PIL/ImageDraw.py', 'PIL/ImageFont.py']) {
    fs.mkdirSync(path.dirname(path.join(임시, '빈모듈', p)), { recursive: true });
    fs.writeFileSync(path.join(임시, '빈모듈', p), '');
  }
  const 머리 = ['import sys, json, os, pathlib, subprocess, importlib.util', 'sys.path.insert(0, sys.argv[2])',
    'spec = importlib.util.spec_from_file_location("판도구", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    '임시 = pathlib.Path(sys.argv[3])'].join('\n');
  const r = spawnSync('python', ['-I', '-X', 'utf8', '-c', `${머리}\n${몸}`, 견줌판도구, path.join(임시, '빈모듈'), 임시],
    { encoding: 'utf8', maxBuffer: 1 << 24, timeout: 120000, env: { ...process.env, ...덧환경 } });
  return { r, 임시 };
}

test('모션색받기 — 끝 코드 2 · 결과 없음 · 깨진 JSON · 다른 schema · 해시 불일치 · 못 띄움은 계측 실패로 「못함」(경로 가림), 의심 발견 · 의심 0건은 실패가 아니다', { skip: !파이썬 && '파이썬 없음' }, () => {
  const { r, 임시 } = 판도구돌리기(String.raw`
출력 = 임시 / "판"
(출력 / "모션색").mkdir(parents=True)
class 일:
    def __init__(self, 코드): self.코드 = 코드
    def wait(self, timeout=None): return self.코드
    def kill(self): pass
표 = {"detail": [{"cut": "C1", "t": 0, "dur": 2}, {"cut": "C2", "t": 2, "dur": 2}], "end": 4}
def 받기(코드, 결과=None, 오류=""):
    p = 출력 / "모션색" / "결과.json"
    if p.exists(): p.unlink()
    if 결과 is not None: p.write_text(결과 if isinstance(결과, str) else json.dumps(결과), encoding="utf-8")
    (출력 / "모션색.오류.txt").write_text(오류, encoding="utf-8")
    (출력 / "모션색.stdout.txt").write_text("{}", encoding="utf-8")
    숫자, 살펴볼, 도구, 못함 = {"C1": {}, "C2": {}}, [], [], []
    값 = m.모션색받기(일(코드), None, 출력, 표, ["C1", "C2"], "a" * 64, 숫자, 살펴볼, 도구, 못함)
    return {"값": 값, "숫자": 숫자, "살펴볼": 살펴볼, "도구": 도구, "못함": 못함, "남은": sorted(x.name for x in 출력.iterdir())}
좋은 = {"schema": "synk-motion-color-gate/v1", "videoSha256": "a" * 64, "engine": "numpy-blockmatch",
        "summary": {"pass": False, "motionCount": 1, "flickerCount": 0, "colorJumpCount": 0, "focusWindows": [{"startSec": 2.5, "endSec": 3.5, "reason": "direction_reversal"}]}}
없음 = dict(좋은, summary={"pass": True, "motionCount": 0, "flickerCount": 0, "colorJumpCount": 0, "focusWindows": []})
못띄움도구, 못띄움못함 = [], []
못띄움값 = m.모션색받기(None, "못 띄움 — OSError", 출력, 표, ["C1"], "a" * 64, {}, [], 못띄움도구, 못띄움못함)
print(json.dumps({
  "실패2": 받기(2, None, "확인 불가: ffprobe 실패 — C:\\Users\\kim\\고객\\a.mp4"),
  "결과없음": 받기(0),
  "깨짐": 받기(0, "{"),
  "스키마": 받기(1, dict(좋은, schema="x")),
  "해시": 받기(1, dict(좋은, videoSha256="b" * 64)),
  "못띄움": [못띄움값, 못띄움도구, 못띄움못함],
  "의심": 받기(1, 좋은),
  "없음": 받기(0, 없음),
}, ensure_ascii=False))
`);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout.trim().split('\n').pop());
  for (const k of ['실패2', '결과없음', '깨짐', '스키마', '해시']) {
    assert.equal(j[k].값, null, k);
    assert.equal(j[k].못함.length, 1, k);
    assert.match(j[k].못함[0], /^모션색연속성 계측 실패 — /, k);
    assert.equal(j[k].도구.length, 1, k);
    assert.equal(j[k].도구[0].이름, '모션색연속성');
    assert.match(j[k].도구[0].요약, /^계측 실패 — /, k);
    assert.ok(!j[k].남은.includes('모션색.stdout.txt'), k);
  }
  assert.match(j.실패2.못함[0], /끝 코드 2: 확인 불가: ffprobe 실패 — <경로>/);
  assert.ok(!/kim|고객/.test(JSON.stringify(j.실패2)), JSON.stringify(j.실패2));
  assert.equal(j.실패2.도구[0].끝코드, 2);
  assert.match(j.해시.못함[0], /영상 해시\(videoSha256\)가 이번 최종본과 다름/);
  assert.match(j.스키마.못함[0], /모양이 synk-motion-color-gate\/v1가 아님/);
  assert.equal(j.못띄움[0], null);
  assert.match(j.못띄움[2][0], /모션색연속성 계측 실패 — 못 띄움/);
  assert.equal(j.못띄움[1][0].끝코드, null);
  // 의심 발견(끝 코드 1)은 「못함」이 아니고, 움직임 의심 구간에 걸린 컷만 살펴볼에 든다
  assert.deepEqual(j.의심.못함, []);
  assert.deepEqual(j.의심.살펴볼, ['C2']);
  assert.deepEqual(j.의심.숫자, { C1: {}, C2: { 모션색: ['2.50–3.50초 · direction_reversal'] } });
  assert.equal(j.의심.도구[0].요약, '움직임 1 · 플리커 0 · 색 튐 0 · 의심구간 1 (numpy-blockmatch)');
  assert.deepEqual([j.의심.값.pass, j.의심.값.motionCount, j.의심.값.focusWindows.length, j.의심.값.videoSha256], [false, 1, 1, 'a'.repeat(64)]);
  assert.ok(!j.의심.남은.includes('모션색.stdout.txt') && !j.의심.남은.includes('모션색.오류.txt'), '빈 오류 글 · stdout 사본은 지운다');
  assert.deepEqual(j.없음.못함, []);
  assert.deepEqual([j.없음.값.pass, j.없음.값.focusWindows, j.없음.도구[0].끝코드], [true, [], 0]);
  fs.rmSync(임시, { recursive: true, force: true });
});

// ── GD1 · GD2(12-08 GPT 6.2 교차 검수): 모션색은 올라가는 자리에 원본 프레임(색경계_비교.jpg) · 결과.json을 쓰지 않고, 판과 같은 detail 컷 경계를 쓴다 ──
const 모션색판몸 = String.raw`
import hashlib
영상 = 임시 / "최종.mp4"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0xC83232:s=180x320:r=24:d=2", "-f", "lavfi", "-i", "color=c=0x3232C8:s=180x320:r=24:d=2",
                "-filter_complex", "[0][1]concat=n=2:v=1:a=0", "-pix_fmt", "yuv420p", str(영상)], check=True)
지문 = hashlib.sha256(영상.read_bytes()).hexdigest()
# seq에는 연출 시각(1초)이 들어 있고 실제 컷 경계는 detail의 2초다(태권고양이 꼴)
표 = {"seq": [["C1", 0], ["C2", 1.0]], "detail": [{"cut": "C1", "t": 0, "dur": 2}, {"cut": "C2", "t": 2, "dur": 2}], "end": 4}
def 돌려(출력, 사본):
    출력.mkdir(parents=True, exist_ok=True); 사본.mkdir(parents=True, exist_ok=True)
    일, 탈 = m.모션색띄우기(영상, 표, 출력, 사본)
    숫자, 살펴볼, 도구, 못함 = {"C1": {}, "C2": {}}, [], [], []
    값 = m.모션색받기(일, 탈, 출력, 표, ["C1", "C2"], 지문, 숫자, 살펴볼, 도구, 못함)
    남은 = sorted(str(x.relative_to(출력)).replace("\\", "/") for x in 출력.rglob("*"))
    컷표 = json.loads((사본 / "모션색_컷표.json").read_text(encoding="utf-8"))
    결과 = json.loads((출력 / "모션색" / "결과.json").read_text(encoding="utf-8")) if (출력 / "모션색" / "결과.json").exists() else None
    return {"값": 값, "도구": 도구, "못함": 못함, "숫자": 숫자, "남은": 남은, "컷표": 컷표, "결과": 결과, "밖있음": (출력 / "모션색").exists()}
밖 = 돌려(임시 / "밖" / "판", 임시 / "사본1")
저장소 = 임시 / "저장소"
저장소.mkdir()
subprocess.run(["git", "init", "-q", str(저장소)], check=True)
안 = 돌려(저장소 / "편" / "검수" / "판_마감", 임시 / "사본2")
print(json.dumps({"지문": 지문, "밖": 밖, "안": 안}, ensure_ascii=False))
`;

test('GD1 · GD2 — 모션색은 git이 무시하지 않는 출력에 색경계_비교.jpg · 결과.json · 로그를 한 바이트도 남기지 않고 stdout JSON만 받으며, 컷 경계는 seq가 아니라 판과 같은 detail을 따른다', { skip: !(파이썬 && 그림라이브러리 && ffmpeg있음) && 'numpy · Pillow · ffmpeg 없음', timeout: 600000 }, () => {
  const { r, 임시 } = 판도구돌리기(모션색판몸);
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout.trim().split('\n').pop());
  // GD2 — 사본 폴더의 정규화 컷표는 detail 기준이고, 계측기가 실제로 쓴 컷 경계도 2초다(seq의 1초가 아니다)
  for (const k of ['밖', '안']) assert.deepEqual(j[k].컷표, { cuts: [{ id: 'C1', startSec: 0 }, { id: 'C2', startSec: 2 }] }, k);
  assert.ok(j.밖.결과, '무시되는(저장소 밖) 자리에는 결과.json을 남긴다');
  assert.deepEqual(j.밖.결과.cuts.map(c => c.id), ['C1', 'C2']);
  assert.ok(Math.abs(j.밖.결과.cuts[1].startSec - 2) < 0.1, `detail 컷 경계(2초)를 따른다: ${JSON.stringify(j.밖.결과.cuts)}`);
  assert.deepEqual(j.밖.결과.suspectColorJumps.map(x => `${x.fromCut}>${x.toCut}`), ['C1>C2']);
  assert.ok(Math.abs(j.밖.결과.suspectColorJumps[0].boundarySec - 2) < 0.1);
  assert.ok(j.밖.남은.includes('모션색/색경계_비교.jpg') && j.밖.남은.includes('모션색/결과.json'), JSON.stringify(j.밖.남은));
  assert.ok(j.밖.값.결과.endsWith('결과.json'));
  // GD1 — 저장소 안 · 무시 규칙 밖(판_마감)에는 아무것도 쓰지 않는다 — 요약 · 해시 · 의심 구간은 판목록 칸으로 그대로 온다
  assert.equal(j.안.밖있음, false, '출력/모션색 폴더를 만들지 않는다');
  assert.deepEqual(j.안.남은, [], `공개 자리에 남은 파일: ${JSON.stringify(j.안.남은)}`);
  assert.equal(j.안.값.결과, '', '결과 경로는 비운다');
  assert.equal(j.안.도구[0].결과, '');
  assert.match(j.안.도구[0].요약, /^움직임 0 · 플리커 0 · 색 튐 1 · 의심구간 1 \(.+\) · 결과 파일은 올라가는 자리라 남기지 않음$/);
  assert.deepEqual(j.안.못함, []);
  assert.deepEqual([j.안.값.videoSha256, j.안.값.colorJumpCount, j.안.값.focusWindows.length], [j.지문, 1, 1]);
  assert.ok(j.안.숫자.C1.모션색 && j.안.숫자.C2.모션색, '의심 구간이 detail 경계 양쪽 컷에 닿는다');
  fs.rmSync(임시, { recursive: true, force: true });
});

test('GE1 — 마감귀는 출력(--출력을 빼면 기본 <편>/검수/판_마감)이 git 무시 규칙에 걸리지 않는 자리면 띄우지 않고 까닭만 남긴다', { skip: !파이썬 && '파이썬 없음' }, () => {
  const { r, 임시 } = 판도구돌리기(`
저장소 = 임시 / "저장소"
assert subprocess.run(["git", "init", "-q", str(저장소)]).returncode == 0
(저장소 / ".gitignore").write_text("편/검수/*/판/\\n", encoding="utf-8")
편 = 저장소 / "편"
출력 = 편 / "검수" / "판_마감"
출력.mkdir(parents=True)
(출력 / "귀.json").write_text("{}", encoding="utf-8")
못함 = []
일 = m.귀띄우기(편, 편 / "최종.mp4", 출력, 임시 / "설정.json", 5, 못함)
print(json.dumps({"일": 일 is None, "못함": 못함, "남은": sorted(p.name for p in 출력.iterdir())}, ensure_ascii=False))
`);
  try {
    assert.equal(r.status, 0, r.stderr);
    const 나감 = JSON.parse(r.stdout.trim().split('\n').at(-1));
    assert.equal(나감.일, true, '마감귀를 띄우지 않는다');
    assert.equal(나감.못함.length, 1);
    assert.match(나감.못함[0], /^마감귀를 띄우지 않음: .*무시 규칙에 걸리지 않아/);
    // 자리를 먼저 묻는다 — 올라가는 자리면 그곳의 파일(추적되는 파일일 수 있다)을 지우지 않고, 마감귀.오류.txt도 만들지 않는다(GPT 6.2 재검수 GC2)
    assert.deepEqual(나감.남은, ['귀.json'], '올라가는 자리의 옛 귀.json은 지우지 않고 마감귀.오류.txt도 만들지 않는다');
  } finally { fs.rmSync(임시, { recursive: true, force: true }); }
});

test('GE2 — 창고 도구의 실패 까닭을 「못함」에 옮길 때 이 PC 절대 경로(C:\\… · /Users/… · /opt/…)를 가린다', { skip: !파이썬 && '파이썬 없음' }, () => {
  const 가짜 = fs.mkdtempSync(path.join(os.tmpdir(), '가짜창고도구-'));
  const 도구 = path.join(가짜, '가짜.js');
  fs.writeFileSync(도구, `'use strict';
const 방식 = process.env.SYNK_가짜까닭;
if (방식 === '실패') { process.stdout.write(JSON.stringify({ ok: false, 까닭: '창고가 없다(C:\\\\Users\\\\yuho\\\\AppData\\\\Local\\\\synk\\\\관문본보기에 색인.json이 없다). 수확하는 세션이 더하기로 먼저 올린다' })); process.exit(1); }
process.stdout.write(JSON.stringify({ ok: true, 실림: null, 견줌: [], 못뜬칸: [{ 칸: '감정 자리', 단계: '시작 그림', 까닭: '장을 뜨지 못했다: ENOENT /opt/synk/창고/3.png 와 /Users/yuho/창고/4.png' }], 알림: [] }));
process.exit(2);
`);
  try {
    for (const 방식 of ['실패', '일부']) {
      const { r, 임시 } = 판도구돌리기(`
못함 = []
m.뽑기받기({"칸": []}, 임시 / "요청.json", 못함)
print(json.dumps(못함, ensure_ascii=False))
`, { SYNK_관문본보기도구: 도구, SYNK_가짜까닭: 방식 });
      try {
        assert.equal(r.status, 0, r.stderr);
        const 못함 = JSON.parse(r.stdout.trim().split('\n').at(-1));
        assert.equal(못함.length, 1, 방식);
        assert.match(못함[0], 방식 === '실패' ? /^견줌: 판을 못 뜸 — 창고가 없다\(/ : /^견줌 감정 자리 · 시작 그림: 못 뜸 — 장을 뜨지 못했다: /);
        for (const 샘 of [/[A-Za-z]:[\\/]/, /\/opt\//, /\/Users\//, /yuho/]) assert.ok(!샘.test(못함[0]), `${방식}: 경로가 샜다 — ${못함[0]}`);
      } finally { fs.rmSync(임시, { recursive: true, force: true }); }
    }
  } finally { fs.rmSync(가짜, { recursive: true, force: true }); }
});

/* ── GPT 6.2 재검수(origin-261205-video-gate-c) 회귀 — GA1 · GA2 ── */
test('GA1(재검수) — 일반 검수도 판폴더가 출력 아래의 판이 아니거나, 출력이 검수/ · .tmp/ 밖의 저장소 맨 위 폴더(Docs 같은 대소문자 섞임 포함)면 검수자를 띄우지 않는다', async () => {
  const 기본 = { 관문: '마감', 편: 'C:/편', 컷표: 'C:/편/컷표.json', 최종: 'C:/편/최종.mp4' };
  for (const [인자, 글] of [
    [{ ...기본, 출력: 'D:/SYNK/docs', 판폴더: 'C:/편/검수/마감_1/판' }, /args\.판폴더는 args\.출력 아래의 판이다/],
    [{ ...기본, 출력: 'D:/SYNK/Docs/메모자리', 판폴더: 'D:/SYNK/Docs/메모자리/판' }, /저장소에 올라가는 자리 같다/],
    [{ ...기본, 출력: 'D:\\SYNK\\TOOLS\\x', 판폴더: 'D:\\SYNK\\TOOLS\\x\\판' }, /저장소에 올라가는 자리 같다/],
  ]) {
    const 부름 = [];
    await assert.rejects(견줌모의({ 인자, 부름 }), 글);
    assert.equal(부름.length, 0, `${JSON.stringify(인자)}: 거절하기 전에 에이전트를 띄웠다`);
  }
  // 편 폴더의 검수/ 아래(공개 폴더 안의 편이라도)와 .tmp/ 아래는 받는다
  for (const 출력 of ['D:/SYNK/docs/편/검수/마감_1', 'D:/SYNK/.tmp/관문/마감_1', 'C:/편/검수/마감_1']) {
    const r = await 견줌모의({ 인자: { ...기본, 출력, 판폴더: `${출력}/판` } });
    assert.equal(r.결과.모델확인.맞음, true, 출력);
  }
  // 견줌만도 대소문자를 가리지 않는다
  const 판 = { 견줌: [견줌칸('감정 자리', { 잴수: 2, 뿌리폴더: 'C:/창고/되돌려/1/판/견줌' })] };
  await assert.rejects(견줌모의({ 판, 인자: { 견줌만: true, 출력: 'D:/SYNK/Docs/되돌려', 판폴더: 'D:/SYNK/Docs/되돌려/판' } }), /저장소에 올라가는 자리 같다/);
  await assert.rejects(견줌모의({ 판, 인자: { 견줌만: true, 출력: 'D:/SYNK/.Claude/되돌려', 판폴더: 'D:/SYNK/.Claude/되돌려/판' } }), /저장소에 올라가는 자리 같다/);
});

test('GA2(재검수) — 기본 관점이 본 컷이 하나도 없으면(얼굴만 본컷: []로 답하고 나머지가 빔) 모델 이름이 맞아도 모델 확인이 맞음이 아니다', async () => {
  const r = await 견줌모의({ 빈: l => !l.startsWith('얼굴'), 본컷답: () => [] });
  assert.equal(r.결과.모델확인.맞음, false);
  assert.ok(r.로그.some(l => /본컷.*적은 검수자가 없다/.test(l)), r.로그.join('\n'));
  assert.equal(r.반환.모델확인.맞음, false);
  // 모든 관점이 답했어도 본컷이 모두 비면 맞음이 아니다
  const 모두빈 = await 견줌모의({ 본컷답: () => ['', '  '] });
  assert.equal(모두빈.결과.모델확인.맞음, false);
  // 한 관점이라도 컷을 봤으면 본컷없음은 아니다 — 판의 컷을 모두 덮었으면 맞음이다(빠진 컷이 있으면 아래 GA2(d)처럼 맞음이 아니다)
  const 하나 = await 견줌모의({ 본컷답: l => (l.startsWith('얼굴') ? 가짜판(8).컷.map(c => c.cut) : []) });
  assert.equal(하나.결과.모델확인.맞음, true);
});

test('GC2(재검수) — 마감귀를 띄울 자리가 무시되는 자리면 그때만 앞에 남은 귀.json을 지운다', { skip: !파이썬 && '파이썬 없음' }, () => {
  const { r, 임시 } = 판도구돌리기(`
저장소 = 임시 / "저장소"
assert subprocess.run(["git", "init", "-q", str(저장소)]).returncode == 0
(저장소 / ".gitignore").write_text("편/검수/*/판/\\n", encoding="utf-8")
편 = 저장소 / "편"
출력 = 편 / "검수" / "마감_1" / "판"
출력.mkdir(parents=True)
(출력 / "귀.json").write_text('{"옛": true}', encoding="utf-8")
못함 = []
m.마감귀도구 = 임시 / "없는도구.js"
일 = m.귀띄우기(편, 편 / "최종.mp4", 출력, 임시 / "설정.json", 5, 못함)
if 일 is not None:
    일[0].wait(timeout=60)
print(json.dumps({"띄움": 일 is not None, "못함": 못함, "옛귀": (출력 / "귀.json").exists()}, ensure_ascii=False))
`);
  try {
    assert.equal(r.status, 0, r.stderr);
    const 나감 = JSON.parse(r.stdout.trim().split('\n').at(-1));
    assert.equal(나감.띄움, true, '무시되는 자리면 띄운다');
    assert.deepEqual(나감.못함, []);
    assert.equal(나감.옛귀, false, '받는 자리의 옛 귀.json은 지운다');
  } finally { fs.rmSync(임시, { recursive: true, force: true }); }
});

/* ── GPT 검수(origin-261205-video-gate-d) 회귀 — GA1 · GA2 ── */
test('GA1(d) — 판 도구가 git으로 물은 「메모자리」 판정이 없거나 · 자리가 args.출력과 다르거나 · 올라가는 자리(저장소 아래 review-output/ 같은 이름 목록 밖 폴더 포함)면 훑기 검수자를 띄우지 않는다', async () => {
  const 기본 = { 관문: '마감', 편: 'D:/SYNK/review-output/편', 컷표: 'D:/SYNK/review-output/편/컷표.json', 최종: 'D:/SYNK/review-output/편/최종.mp4', 출력: 'D:/SYNK/review-output', 판폴더: 'D:/SYNK/review-output/판' };
  const 판있음 = 덧 => ({ ...가짜판(4), ...덧 });
  for (const [이름, 판, 인자, 글] of [
    ['올라가는 자리(이름 목록 밖)', 판있음({ 메모자리: { 자리: 'D:/SYNK/review-output', 됨: false, 까닭: '판 폴더나 메모 아래 파일 3개가 git 작업 폴더 안인데 무시 규칙에 걸리지 않아' } }), 기본, /저장소에 올라가는 자리다\(D:\/SYNK\/review-output\) — 판 폴더나 메모 아래/],
    ['판정 불가', 판있음({ 메모자리: { 자리: 'D:/SYNK/review-output', 됨: false, 까닭: '' } }), 기본, /저장소에 올라가는 자리다.*git 판정 불가/],
    ['판정 없음(옛 판 도구)', 판있음({ 메모자리: undefined }), 기본, /「메모자리」 판정이 없다/],
    ['됨이 글', 판있음({ 메모자리: { 자리: 'D:/SYNK/review-output', 됨: 'true' } }), 기본, /「메모자리」 판정이 없다/],
    ['다른 출력의 판정', 판있음({ 메모자리: { 자리: 'C:/창고/다른', 됨: true } }), 기본, /자리\(C:\/창고\/다른\)가 args\.출력\(D:\/SYNK\/review-output\)과 다르다/],
  ]) {
    const 부름 = [];
    await assert.rejects(견줌모의({ 판, 인자, 부름 }), 글, 이름);
    assert.deepEqual(부름.map(b => b.opts.phase), ['준비'], `${이름}: 판목록을 받은 뒤 검수자를 띄웠다`);
  }
  // 견줌만도 같다 — 판 도구 --견줌만이 적은 판정을 강제한다
  const 견판 = 덧 => ({ 견줌: [견줌칸('감정 자리', { 잴수: 2, 뿌리폴더: 'C:/창고/되돌려/1/판/견줌' })], ...덧 });
  const 견인자 = { 견줌만: true, 출력: 'C:/창고/되돌려/1', 판폴더: 'C:/창고/되돌려/1/판' };
  for (const [판, 글] of [[견판({ 메모자리: { 자리: 'C:/창고/되돌려/1', 됨: false, 까닭: '올라감' } }), /저장소에 올라가는 자리다/], [견판({ 메모자리: undefined }), /「메모자리」 판정이 없다/]]) {
    const 부름 = [];
    await assert.rejects(견줌모의({ 판, 인자: 견인자, 부름 }), 글);
    assert.deepEqual(부름.map(b => b.opts.phase), ['준비']);
  }
  // 저장소 밖 · 무시되는 자리라는 판정이면 받는다 — 드라이브 글자 크기 · 빗금 꼴이 달라도 같은 자리다
  const 됨 = await 견줌모의({ 판: 판있음({ 메모자리: { 자리: 'd:\\SYNK\\review-output\\', 됨: true, 까닭: '', 확인한것: 쓸메모({}) } }), 인자: 기본 });
  assert.equal(됨.결과.모델확인.맞음, true);
  const 견됨 = await 견줌모의({ 판: 견판({ 메모자리: { 자리: 'C:/창고/되돌려/1', 됨: true, 까닭: '', 확인한것: 쓸메모(견판({})) } }), 인자: 견인자 });
  assert.equal(견됨.결과.견줌만, true);
  // 워크플로 원천 — 이름 목록은 첫 거름일 뿐이고 판정은 판목록의 메모자리로 한다
  assert.match(소스, /메모자리확인\(판\)/);
  assert.match(소스, /메모자리확인\(견판\)/);
});

test('GA2(d) — 기본 관점이 판의 컷을 다 보지 않았거나(C1 · C2 가운데 C2를 아무도 안 봄) 본컷에 컷 이름이 아닌 글만 적으면 모델 확인이 맞음이 아니고 빠진 컷을 남긴다', async () => {
  const 판 = 가짜판(2);
  const 덧 = { 다시: true, 컷: ['C1', 'C2'], 앞결과: 'C:/편/검수/마감_0/결과.json' };
  const 빠짐 = await 견줌모의({ 판, 덧, 본컷답: () => ['C1', '확인 못 함'] });
  assert.equal(빠짐.결과.모델확인.맞음, false);
  assert.deepEqual(빠짐.결과.모델확인.못본컷, ['C2']);
  assert.ok(빠짐.결과.빠짐.some(x => /기본 관점이 본 컷에 없음.*C2/.test(x)), 빠짐.결과.빠짐.join('\n'));
  assert.ok(빠짐.로그.some(l => /「본컷」에 적지 않은 컷이 있다\(C2\)/.test(l)), 빠짐.로그.join('\n'));
  assert.equal(빠짐.반환.모델확인.맞음, false);
  // 「확인 못 함」 같은 글만 적은 답은 본 컷으로 치지 않는다
  const 글만 = await 견줌모의({ 판, 덧, 본컷답: () => ['확인 못 함', 'C 둘'] });
  assert.equal(글만.결과.모델확인.맞음, false);
  // 받지 않는 모델이 본 컷은 덮은 것으로 치지 않는다 — 대체 근거 없이 Opus가 C2를 봤다고 해도 C2는 못 본 컷이다
  const 다른모델 = await 견줌모의({ 판, 덧, 모델: 'claude-opus-5-6' });
  assert.equal(다른모델.결과.모델확인.맞음, false);
  // 한 칸에 「C1,C2」로 적거나 관점마다 나눠 봐도 다 덮으면 맞음이다
  const 붙임 = await 견줌모의({ 판, 덧, 본컷답: () => ['C1,C2'] });
  assert.equal(붙임.결과.모델확인.맞음, true);
  assert.equal('못본컷' in 붙임.결과.모델확인, false);
  const 나눔 = await 견줌모의({ 판, 덧, 본컷답: l => (l.startsWith('얼굴') ? ['C2'] : ['C1']) }); // 설명이 붙은 「C2 (부분)」은 본 컷으로 치지 않는다(origin-261205-video-gate-e GA2)
  assert.equal(나눔.결과.모델확인.맞음, true);
});

/* ── GPT 검수(origin-261205-video-gate-e) 회귀 — GA1 · GA2 · GA3 (GA4는 위 「결과 없는 검수자」 시험) ── */
test('GA1 · GA2(e) — 「C2 (열지 못함)」처럼 설명이 붙은 본컷 · 못본것에 나온 컷은 본 컷으로 치지 않고, 아무도 보지 않은 컷은 「그대로」가 아니라 「확인」(미검수)이다', async () => {
  const 판 = 가짜판(2);
  const 괄호 = await 견줌모의({ 판, 본컷답: () => ['C1', 'C2 (열지 못함)'] });
  assert.equal(괄호.결과.모델확인.맞음, false);
  assert.deepEqual(괄호.결과.모델확인.못본컷, ['C2']);
  const 줄 = c => 괄호.결과.컷별.find(x => x.cut === c);
  assert.equal(줄('C2').판정, '확인');
  assert.ok(줄('C2').미검수);
  assert.equal(줄('C1').판정, '그대로');
  const 못본것 = await 견줌모의({ 판, 본컷답: () => ['C1 · C2'], 못본것답: () => ['C2 그림을 열지 못함'] });
  assert.deepEqual(못본것.결과.모델확인.못본컷, ['C2']);
  assert.equal(못본것.결과.컷별.find(x => x.cut === 'C2').판정, '확인');
  const 다봄 = await 견줌모의({ 판, 본컷답: () => ['C1 · C2'] });
  assert.equal(다봄.결과.모델확인.맞음, true);
});

test('GA3(e) — 판목록 「메모자리」가 이번에 쓸 메모 파일(이야기 맹검 · 관문 메모 · 견줌 답 파일)을 git에 묻지 않았으면 「됨」이어도 검수자를 띄우지 않는다', async () => {
  for (const [판, 글] of [
    [{ ...가짜판(4), 메모자리: { 자리: 'C:/편/검수/마감_1', 됨: true, 까닭: '' } }, /이야기_맹검\.md/],
    [{ ...가짜판(4), 메모자리: { 자리: 'C:/편/검수/마감_1', 됨: true, 까닭: '', 확인한것: ['메모/관문메모.md'] } }, /이야기_맹검\.md/],
    [{ ...견줌실은판(), 메모자리: { 자리: 'C:/편/검수/마감_1', 됨: true, 까닭: '', 확인한것: ['메모/이야기_맹검.md', '메모/관문메모.md'] } }, /메모\/견줌_감정자리_1_1\.txt/],
  ]) {
    const 부름 = [];
    await assert.rejects(견줌모의({ 판, 부름 }), 글);
    assert.deepEqual(부름.map(b => b.opts.phase), ['준비']);
  }
});

/* ── GPT 델타 검수(origin-261205-video-gate-e-r2) 회귀 — GA3 · GA7 · GA8 · GA9 · GA10 ── */
test('GA3 · GA9(e-r2) — 「C2 시작 그림과 대조하지 못함」은 C2를 못 본 것으로 치지 않고, 「C2를 열지 못함」은 조사를 떼어 C2를 못 본 컷으로 센다', async () => {
  const 판 = 가짜판(2);
  const 대조 = await 견줌모의({ 판, 본컷답: () => ['C1 · C2'], 못본것답: () => ['C2 시작 그림과 대조하지 못함'] });
  assert.equal(대조.결과.모델확인.맞음, true);
  assert.equal('못본컷' in 대조.결과.모델확인, false);
  for (const 글 of ['C2를 열지 못함', 'C2는 못 봄', 'C2']) {
    const 못 = await 견줌모의({ 판, 본컷답: () => ['C1 · C2'], 못본것답: () => [글] });
    assert.deepEqual(못.결과.모델확인.못본컷, ['C2'], 글);
    assert.equal(못.결과.컷별.find(x => x.cut === 'C2').판정, '확인', 글);
  }
});

test('GA8(e-r2) — 기본 관점이 한 컷도 보지 못한 회차는 모든 컷을 「그대로」가 아니라 「확인」(미검수)으로 적는다', async () => {
  const 판 = 가짜판(3);
  const 빈본컷 = await 견줌모의({ 판, 본컷답: () => [] });
  assert.equal(빈본컷.결과.모델확인.맞음, false);
  assert.deepEqual(빈본컷.결과.모델확인.못본컷, ['C1', 'C2', 'C3']);
  assert.ok(빈본컷.결과.컷별.every(x => x.판정 === '확인' && x.미검수), JSON.stringify(빈본컷.결과.컷별));
  const 관점없음 = await 견줌모의({ 판, 빈: () => true });
  assert.ok(관점없음.결과.컷별.every(x => x.판정 === '확인'), JSON.stringify(관점없음.결과.컷별));
});

test('GA10 · GA7(e-r2) — 판목록 「메모자리」가 판 폴더 그림(판/판_검사견본.png)을 묻지 않았으면 띄우지 않고, 견줌만은 이야기 맹검을 묻지 않아도 띄운다', async () => {
  const 판 = { ...가짜판(4), 메모자리: { 자리: 'C:/편/검수/마감_1', 됨: true, 까닭: '', 확인한것: ['메모/이야기_맹검.md', '메모/관문메모.md', '판/판목록.json'] } };
  const 부름 = [];
  await assert.rejects(견줌모의({ 판, 부름 }), /판\/판_검사견본\.png/);
  assert.deepEqual(부름.map(b => b.opts.phase), ['준비']);
  const 견판 = { 견줌: [견줌칸('감정 자리', { 잴수: 2, 뿌리폴더: 'C:/창고/되돌려/1/판/견줌' })] };
  견판.메모자리 = { 자리: 'C:/창고/되돌려/1', 됨: true, 까닭: '', 확인한것: 쓸메모(견판).filter(x => x !== '메모/이야기_맹검.md') };
  const 견됨 = await 견줌모의({ 판: 견판, 인자: { 견줌만: true, 출력: 'C:/창고/되돌려/1', 판폴더: 'C:/창고/되돌려/1/판' } });
  assert.equal(견됨.결과.견줌만, true);
});

/* ── 등급 본보기(12-06 회고 장부 15행) — 판 도구가 창고에서 뜬 다시 굽기 · 그대로 마감 기준 그림을 머리 · 반박 지시에만 붙인다 ── */

const 등급판 = (덧 = {}) => ({ ...가짜판(8), 등급본보기: { 다시굽기: [{ 칸: '감정 자리', 단계: '영상에서 뜬 장', 그림: 'C:/편/검수/마감_1/판/등급본보기/등급_다시굽기_1.png', 흠요약: '눈동자가 컷마다 다른 쪽을 본다' }], 그대로마감: [], 부족등급: ['그대로 마감'], ...덧 } });

test('등급 본보기 — 판목록에 실리면 훑기 검수자 머리(등급 줄 바로 아래)와 반박 지시에 붙고, 견줌 검수자 지시에는 붙지 않으며, 영문 틀로 받아도 같다', async () => {
  for (const 영문답 of [false, true]) {
    const { 부름 } = await 돌리기({ 판: { ...등급판(), 견줌: [견줌칸('감정 자리')] }, 영문답, 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C1', 'P1', '확인', '가')] : []), 반박답: () => ({ 답: '맞음' }) });
    const 훑기 = 부름.filter(b => b.opts.phase === '훑기' && !견줌인가(b));
    const 견줌 = 부름.filter(견줌인가);
    const 반박 = 부름.filter(b => b.opts.phase === '반박');
    assert.ok(훑기.length && 견줌.length && 반박.length, `${영문답}: 훑기 · 견줌 · 반박이 모두 섰다`);
    for (const b of [...훑기, ...반박]) {
      assert.match(b.prompt, /등급 기준 실제 본보기\(P1과 P2 경계가 애매할 때 Read로 열어 견준다\. 아래 경로는 본보기 창고 사본이며 이 편의 컷이 아니다\):/, b.opts.label);
      assert.ok(b.prompt.includes('- 다시 굽기 기준(P0 · P1 — 실제로 다시 굽기를 고르신 흠):\n  C:/편/검수/마감_1/판/등급본보기/등급_다시굽기_1.png | 눈동자가 컷마다 다른 쪽을 본다'), b.opts.label);
      assert.ok(b.prompt.includes('- 그대로 마감 기준(P2 — 그대로 마감하신 흠. 이 수준은 P1로 올려 다시 굽기 회차를 늘리지 않는다):\n  (아직 그림 본보기 없음 — 눈에 띄지 않는 작은 결함은 P2로 둔다)'), b.opts.label);
    }
    for (const b of 훑기) assert.ok(/P3 의심\.\n등급 기준 실제 본보기/.test(b.prompt), `${b.opts.label}: 등급 줄 바로 아래`);
    for (const b of 견줌) assert.ok(!b.prompt.includes('등급 기준 실제 본보기') && !b.prompt.includes('등급본보기'), `${b.opts.label}: 견줌 검수자에 붙었다`);
  }
});

test('등급 본보기 — 판목록에 없거나 두 등급이 모두 비면 모든 지시문 · 답 틀이 없는 판과 글자까지 같고, 준비의 판목록 틀에는 영문 칸이 있다', async () => {
  const 기준 = await 돌리기({ 판: 가짜판(8), 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C1', 'P1', '확인', '가')] : []), 반박답: () => ({ 답: '맞음' }) });
  const 빈것 = await 돌리기({ 판: { ...가짜판(8), 등급본보기: { 다시굽기: [], 그대로마감: [], 부족등급: ['다시 굽기', '그대로 마감'] } }, 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C1', 'P1', '확인', '가')] : []), 반박답: () => ({ 답: '맞음' }) });
  assert.equal(빈것.부름.length, 기준.부름.length);
  빈것.부름.forEach((b, i) => {
    if (b.opts.phase === '기록') return;   // 기록 JSON에는 판을 싣지 않지만 혹시 실어도 지시문 비교에서 뺀다
    assert.equal(b.prompt, 기준.부름[i].prompt, b.opts.label);
  });
  assert.deepEqual(빈것.결과, 기준.결과);
  const 준비 = 기준.부름.find(b => b.opts.phase === '준비');
  const 틀 = JSON.parse(JSON.stringify(준비.opts.schema));
  const 등급틀 = 틀.properties.k_grade_examples;
  assert.ok(등급틀, '준비의 판목록 틀에 「등급본보기」 영문 칸');
  assert.deepEqual(Object.keys(등급틀.properties), ['k_reencode', 'k_keep_finish', 'k_missing_grades']);
  assert.deepEqual(Object.keys(등급틀.properties.k_reencode.items.properties), ['k_slot', 'k_stage', 'k_images', 'k_flaw_summary']);
});

test('등급 본보기 — 영문 칸표에 등급본보기 · 다시굽기 · 그대로마감 · 흠요약 · 부족등급이 있다', () => {
  for (const [k, v] of [['등급본보기', 'k_grade_examples'], ['다시굽기', 'k_reencode'], ['그대로마감', 'k_keep_finish'], ['흠요약', 'k_flaw_summary'], ['부족등급', 'k_missing_grades']]) {
    assert.ok(소스.includes(`${k}: '${v}'`), `${k} → ${v}`);
  }
  // CRLF로 체크아웃된 사본에서도 찾게 줄끝을 맞추고, 찾았는지 먼저 단언한다(GA4)
  const m = /function 견줌글[\s\S]*?\n}\n/.exec(소스.replace(/\r\n/g, '\n'));
  assert.ok(m, '견줌글 함수를 찾았다');
  assert.ok(!m[0].includes('등급본보기'), '견줌글에는 등급 본보기를 붙이지 않는다');
});

test('등급 본보기 — 관문귀견줌.json의 「등급본보기」 절은 켬 · 등급별상한 2다', () => {
  const j = JSON.parse(읽기('docs/마케팅/제작양식/영상양식/관문귀견줌.json'));
  assert.equal(j.등급본보기.상태, '켬');
  assert.equal(j.등급본보기.등급별상한, 2);
  assert.match(j.등급본보기.까닭, /그대로 마감하신 흠\(P2\)/);
});

test('등급 본보기 — 판 도구: 설정 읽기(파일 · 절 없음은 꺼짐), 창고 도구 부름 인자, 판 폴더 밖 그림 · 출처를 버리고, 없으면 「못함」 없이 빈 폴더까지 걷으며, 메모자리가 뜬 그림을 묻는다', { skip: !파이썬 && '파이썬 없음' }, () => {
  const 가짜임시 = fs.mkdtempSync(path.join(os.tmpdir(), '등급가짜-'));
  const 가짜 = 가짜창고(가짜임시);
  const 몸 = `
from types import SimpleNamespace
def 설정(값):
    p = 임시 / "설정.json"
    if 값 is None:
        p.unlink(missing_ok=True)
    else:
        p.write_text(json.dumps(값, ensure_ascii=False), encoding="utf-8")
    os.environ["SYNK_관문귀견줌"] = str(p)
나감 = {}
설정(None); 나감["파일없음"] = m.등급본보기설정읽기()
설정({"견줌": {}}); 나감["절없음"] = m.등급본보기설정읽기()
설정({"등급본보기": {"상태": "끔"}}); 나감["끔"] = m.등급본보기설정읽기()
설정({"등급본보기": {"상태": "켬", "등급별상한": 3}}); 나감["켬"] = m.등급본보기설정읽기()
설정({"등급본보기": {"상태": "켬", "등급별상한": True}}); 나감["틀린상한"] = m.등급본보기설정읽기()
편 = 임시 / "편"
검수 = 편 / "검수" / "마감_20261206-1200"
출력 = 검수 / "판"
출력.mkdir(parents=True)
o = SimpleNamespace(관문="마감")
못함, 화면 = [], []
설정({"등급본보기": {"상태": "끔"}})
나감["끈판"] = m.등급본보기싣기(o, {"컨셉": "뮤직"}, 편, 출력, 검수, 못함, 화면)
설정({"등급본보기": {"상태": "켬", "등급별상한": 2}})
os.environ["SYNK_가짜등급"] = "있음"
등급 = m.등급본보기싣기(o, {"컨셉": "뮤직"}, 편, 출력, 검수, 못함, 화면)
나감["실림"] = 등급
나감["메모자리"] = m.메모자리(검수, 출력, None, 등급=등급)
나감["화면"] = list(화면)
os.environ["SYNK_가짜등급"] = "없음"
화면.clear()
import shutil; shutil.rmtree(출력 / "등급본보기")
나감["없음"] = m.등급본보기싣기(o, {}, 편, 출력, 검수, 못함, 화면)
나감["없음폴더"] = (출력 / "등급본보기").exists()
del os.environ["SYNK_가짜등급"]
나감["모르는명령"] = m.등급본보기싣기(SimpleNamespace(관문="굽기전"), {}, 편, 출력, 검수, 못함, 화면)
나감["못함"] = 못함
나감["없음화면"] = list(화면)
나감["출력"] = str(출력)
print(json.dumps(나감, ensure_ascii=False))
`;
  const { r, 임시 } = 판도구돌리기(몸, 가짜.환경);
  try {
    assert.equal(r.status, 0, r.stderr);
    const 나감 = JSON.parse(r.stdout.trim().split('\n').at(-1));
    assert.deepEqual(나감.파일없음, [false, 2]);
    assert.deepEqual(나감.절없음, [false, 2]);
    assert.deepEqual(나감.끔, [false, 2]);
    assert.deepEqual(나감.켬, [true, 3]);
    assert.deepEqual(나감.틀린상한, [true, 2]);
    assert.equal(나감.끈판, null);
    const 상위 = path.join(나감.출력, '등급본보기');
    const 판 = path.dirname(나감.실림.다시굽기[0].그림);
    assert.equal(path.dirname(판), 상위, '등급 그림은 판/등급본보기/ 아래 회차 폴더에 뜬다(GA1)');
    assert.match(path.basename(판), /^등급_[0-9a-f]{8}$/);
    assert.deepEqual(나감.실림, {
      다시굽기: [{ 칸: '감정 자리', 단계: '영상에서 뜬 장', 그림: path.join(판, '등급_다시굽기_1.png'), 흠요약: '눈동자가 컷마다 다른 쪽을 본다' }],
      그대로마감: [],
      부족등급: ['그대로 마감'],
    }, '판 폴더 밖 그림(창고 경로)과 출처 · 편 칸은 옮기지 않는다');
    assert.ok(!JSON.stringify(나감.실림).includes('지적열쇠') && !JSON.stringify(나감.실림).includes('남의편'));
    assert.ok(나감.메모자리.확인한것.includes(`판/등급본보기/${path.basename(판)}/등급_다시굽기_1.png`), '메모자리가 뜬 그림을 묻는다');
    assert.ok(나감.메모자리.확인한것.includes(`판/등급본보기/${path.basename(판)}/등급_검사견본.png`));
    assert.equal(나감.메모자리.됨, true);
    assert.deepEqual(나감.화면, ['  등급 본보기 영상에서 뜬 장: 다시 굽기 1 · 그대로 마감 0 — 없는 등급 그대로 마감']);
    assert.equal(나감.없음, null);
    assert.equal(나감.없음폴더, false, '창고가 없으면 이 실행이 만든 빈 폴더를 걷는다');
    assert.equal(나감.모르는명령, null);
    assert.deepEqual(나감.못함, [], '창고가 없거나 부름이 실패해도 「못함」에 넣지 않는다');
    assert.deepEqual(나감.없음화면, [], '빠질 때는 표준 출력 화면에 쓰지 않는다');
    assert.match(r.stderr, /등급 본보기: 싣지 않았다/);
    assert.ok(!/yuho/.test(r.stderr), '창고 도구의 까닭 속 경로를 가린다');
    const 부름 = 가짜.기록().filter(x => x.명령 === '등급본보기');
    assert.equal(부름.length, 2, '끈 설정 · 모르는 명령 부름은 기록에 없다');
    const 인자 = 부름[0].인자;
    const 값 = k => 인자[인자.indexOf(`--${k}`) + 1];
    assert.equal(값('단계'), '영상에서 뜬 장');
    assert.equal(값('컨셉'), '뮤직');
    assert.equal(값('소금'), '마감_20261206-1200');
    assert.equal(값('판폴더'), 판);
    assert.equal(값('상한'), '2');
    assert.ok(인자.includes('--json'));
    assert.equal(path.basename(값('편')), '편');
    assert.equal(부름[1].인자[부름[1].인자.indexOf('--컨셉') + 1], '공통', '컷표에 컨셉이 없으면 공통');
  } finally {
    fs.rmSync(임시, { recursive: true, force: true });
    fs.rmSync(가짜임시, { recursive: true, force: true });
  }
});

test('등급 본보기 — 판 도구: 출력이 공개 저장소에 올라가는 자리면 창고 도구를 부르지 않고 「못함」 없이 빠진다', { skip: !파이썬 && '파이썬 없음' }, () => {
  const 가짜임시 = fs.mkdtempSync(path.join(os.tmpdir(), '등급가짜-'));
  const 가짜 = 가짜창고(가짜임시);
  const { r, 임시 } = 판도구돌리기(`
from types import SimpleNamespace
저장소 = 임시 / "저장소"
assert subprocess.run(["git", "init", "-q", str(저장소)]).returncode == 0
설정 = 임시 / "설정.json"
설정.write_text(json.dumps({"등급본보기": {"상태": "켬"}}), encoding="utf-8")
os.environ["SYNK_관문귀견줌"] = str(설정)
출력 = 저장소 / "편" / "검수" / "마감_1" / "판"
출력.mkdir(parents=True)
못함, 화면 = [], []
값 = m.등급본보기싣기(SimpleNamespace(관문="마감"), {}, 저장소 / "편", 출력, 출력.parent, 못함, 화면)
print(json.dumps({"값": 값, "못함": 못함, "화면": 화면, "폴더": (출력 / "등급본보기").exists()}, ensure_ascii=False))
`, { ...가짜.환경, SYNK_가짜등급: '있음' });
  try {
    assert.equal(r.status, 0, r.stderr);
    const 나감 = JSON.parse(r.stdout.trim().split('\n').at(-1));
    assert.deepEqual(나감, { 값: null, 못함: [], 화면: [], 폴더: false });
    assert.match(r.stderr, /등급 본보기: 출력이 공개 저장소에 올라갈 수 있어 싣지 않았다/);
    assert.deepEqual(가짜.기록().filter(x => x.명령 === '등급본보기'), [], '창고 도구를 부르지 않는다');
  } finally {
    fs.rmSync(임시, { recursive: true, force: true });
    fs.rmSync(가짜임시, { recursive: true, force: true });
  }
});

test('GA2 — 등급 본보기 그림도 30장 한도와 그림 수 로그에 든다(컷 27 + 기준 3 + 등급 본보기 4에서 훑기 · 반박 모두 30장 이하)', async () => {
  const 등급 = (k, n) => Array.from({ length: n }, (_, i) => ({ 칸: '감정 자리', 단계: '영상에서 뜬 장', 그림: `C:/편/검수/마감_1/판/등급본보기/등급_${k}_${i + 1}.png`, 흠요약: `흠 ${k} ${i + 1}` }));
  const 판 = { ...가짜판(27), 등급본보기: { 다시굽기: 등급('다시굽기', 2), 그대로마감: 등급('그대로마감', 2), 부족등급: [] } };
  const 근거지적 = (컷, k) => ({ 컷, 등급: 'P1', 무엇: `본 것 ${k}`, 근거: [0, 1, 2, 3].map(j => `C:/편/검수/마감_1/판/근거_${컷}_${k}_${j}.jpg`), 고칠곳: '확인', 고칠법: '다시' });
  const { 부름, 로그 } = await 돌리기({ 판, 훑기답: l => (l.startsWith('컷 전수 1') ? Array.from({ length: 10 }, (_, k) => 근거지적('C1', k)) : []), 반박답: () => ({ 답: '맞음' }) });
  const 모든그림 = prompt => new Set(prompt.match(/[A-Za-z]:[\\/][^\s"'`|]+?\.(?:jpe?g|png|webp)/g) || []);
  const 훑기 = 부름.filter(b => b.opts.phase === '훑기');
  const 컷전수 = 훑기.filter(b => b.opts.label.startsWith('컷 전수'));
  assert.ok(컷전수.length >= 2, '컷 27 + 기준 3 + 본보기 4 = 34장이라 컷 전수를 둘 이상으로 나눈다');
  const 관점로그 = 로그.find(x => x.startsWith('관점 '));
  for (const b of 훑기) {
    const 그림 = 모든그림(b.prompt);
    assert.ok(그림.size <= 30, `${b.opts.label}: 그림 ${그림.size}장`);
    for (const x of 판.등급본보기.다시굽기) assert.ok(그림.has(x.그림), `${b.opts.label}: 등급 본보기가 붙었다`);
    if (b.opts.label.startsWith('컷 전수')) assert.ok(관점로그.includes(`${b.opts.label}(그림 ${그림.size})`), `${b.opts.label}: 로그 그림 수가 실제 ${그림.size}장과 같다 — ${관점로그}`);
  }
  const 반박 = 부름.filter(b => b.opts.phase === '반박');
  assert.ok(반박.length >= 2, '근거 40장 + 본보기 4장이라 반박을 둘 이상으로 나눈다');
  const 반박로그 = 로그.find(x => x.startsWith('반박 1: '));
  assert.ok(반박로그, '반박 묶음 로그');
  for (const b of 반박) {
    const 그림 = 모든그림(b.prompt);
    assert.ok(그림.size <= 30, `${b.opts.label}: 그림 ${그림.size}장`);
    for (const x of 판.등급본보기.그대로마감) assert.ok(그림.has(x.그림), `${b.opts.label}: 등급 본보기가 붙었다`);
    if (b.opts.label.startsWith('반박 1-')) assert.ok(반박로그.includes(`${b.opts.label.slice(3)}(지적 ${지적들(b.prompt).length} · 그림 ${그림.size})`), `${b.opts.label}: ${반박로그}`);
  }
});

test('GB2 — 그림은 무시되지만 판목록.json이 git에 올라갈 수 있는 출력이면 창고 도구를 부르지 않고 등급 본보기를 판목록에 싣지 않는다', { skip: !파이썬 && '파이썬 없음' }, () => {
  const 가짜임시 = fs.mkdtempSync(path.join(os.tmpdir(), '등급가짜-'));
  const 가짜 = 가짜창고(가짜임시);
  const { r, 임시 } = 판도구돌리기(`
from types import SimpleNamespace
저장소 = 임시 / "저장소"
assert subprocess.run(["git", "init", "-q", str(저장소)]).returncode == 0
설정 = 임시 / "설정.json"
설정.write_text(json.dumps({"등급본보기": {"상태": "켬"}}), encoding="utf-8")
os.environ["SYNK_관문본보기"] = str(임시 / "창고없음")
os.environ["SYNK_관문귀견줌"] = str(설정)
편 = 저장소 / "편"
출력 = 편 / "검수" / "판_굽기전"
출력.mkdir(parents=True)
나감 = {}
(저장소 / ".gitignore").write_text("*.png\\n", encoding="utf-8")
못함, 화면 = [], []
나감["png만"] = m.등급본보기싣기(SimpleNamespace(관문="굽기전"), {}, 편, 출력, None, 못함, 화면)
(저장소 / ".gitignore").write_text("*.png\\n판목록.json\\n", encoding="utf-8")
나감["둘다"] = m.등급본보기싣기(SimpleNamespace(관문="굽기전"), {}, 편, 출력, None, 못함, 화면)
나감["못함"] = 못함
print(json.dumps(나감, ensure_ascii=False))
`, { ...가짜.환경, SYNK_가짜등급: '있음' });
  try {
    assert.equal(r.status, 0, r.stderr);
    const 나감 = JSON.parse(r.stdout.trim().split('\n').at(-1));
    assert.equal(나감.png만, null, '판목록.json이 올라가는 자리면 싣지 않는다');
    assert.match(r.stderr, /등급 본보기: 출력이 공개 저장소에 올라갈 수 있어 싣지 않았다/);
    assert.match(r.stderr, /판목록\.json/);
    assert.deepEqual(나감.못함, []);
    const 부름 = 가짜.기록().filter(x => x.명령 === '등급본보기');
    assert.equal(부름.length, 1, '판목록.json까지 무시될 때만 창고 도구를 부른다');
    assert.ok(나감.둘다 && 나감.둘다.다시굽기.length === 1, '둘 다 무시되면 싣는다');
  } finally {
    fs.rmSync(임시, { recursive: true, force: true });
    fs.rmSync(가짜임시, { recursive: true, force: true });
  }
});

/* ── GPT 6.2 2차 검수(retro-compare-grade-20261207-r2) 회귀 — GA1 · GA10 ── */
test('GA1 · GA10(r2) — 같은 출력으로 판을 다시 지을 때 창고가 빈 답을 주거나 실패해도 앞 회차의 등급_다시굽기_1.png를 지우지 않고, 새 회차는 고유 하위 폴더로 뜬다', { skip: !파이썬 && '파이썬 없음' }, () => {
  const 가짜임시 = fs.mkdtempSync(path.join(os.tmpdir(), '등급가짜-'));
  const 가짜 = 가짜창고(가짜임시);
  const { r, 임시 } = 판도구돌리기(`
from types import SimpleNamespace
설정 = 임시 / "설정.json"
설정.write_text(json.dumps({"등급본보기": {"상태": "켬", "등급별상한": 2}}), encoding="utf-8")
os.environ["SYNK_관문귀견줌"] = str(설정)
편 = 임시 / "편"
출력 = 편 / "검수" / "판_굽기전"
앞 = 출력 / "등급본보기" / "등급_다시굽기_1.png"
앞.parent.mkdir(parents=True)
앞.write_text("앞 회차 그림", encoding="utf-8")
옛폴더 = 출력 / "등급본보기" / "등급_0000aaaa"
옛폴더.mkdir()
(옛폴더 / "등급_다시굽기_1.png").write_text("앞 회차 하위 그림", encoding="utf-8")
나감 = {}
for 답 in ("없음", "끈판"):
    os.environ["SYNK_가짜등급"] = 답 if 답 == "없음" else ""
    if 답 == "끈판":
        del os.environ["SYNK_가짜등급"]
    못함, 화면 = [], []
    나감[답] = m.등급본보기싣기(SimpleNamespace(관문="굽기전"), {}, 편, 출력, None, 못함, 화면)
os.environ["SYNK_가짜등급"] = "있음"
나감["있음"] = m.등급본보기싣기(SimpleNamespace(관문="굽기전"), {}, 편, 출력, None, [], [])
나감["앞"] = 앞.read_bytes().decode("utf-8") if 앞.exists() else None
나감["옛"] = (옛폴더 / "등급_다시굽기_1.png").read_bytes().decode("utf-8") if (옛폴더 / "등급_다시굽기_1.png").exists() else None
나감["폴더들"] = sorted(x.name for x in (출력 / "등급본보기").iterdir())
나감["상위"] = str((출력 / "등급본보기").resolve())
print(json.dumps(나감, ensure_ascii=False))
`, 가짜.환경);
  try {
    assert.equal(r.status, 0, r.stderr);
    const 나감 = JSON.parse(r.stdout.trim().split('\n').at(-1));
    assert.equal(나감.없음, null);
    assert.equal(나감.끈판, null);
    assert.equal(나감.앞, '앞 회차 그림', '창고가 실패해도 앞 회차의 등급_다시굽기_1.png는 그대로');
    assert.equal(나감.옛, '앞 회차 하위 그림', '앞 회차 하위 폴더도 그대로');
    const 새 = 나감.있음.다시굽기[0].그림;
    assert.equal(path.dirname(path.dirname(새)), 나감.상위);
    assert.notEqual(path.basename(path.dirname(새)), '등급_0000aaaa');
    assert.equal(나감.폴더들.length, 3, `빈 회차 폴더는 걷히고 앞 파일 · 앞 폴더 · 새 폴더만 남는다: ${나감.폴더들}`);
    assert.ok(나감.폴더들.includes('등급_다시굽기_1.png') && 나감.폴더들.includes('등급_0000aaaa'));
    const 부름 = 가짜.기록().filter(x => x.명령 === '등급본보기');
    const 판폴더들 = 부름.map(b => b.인자[b.인자.indexOf('--판폴더') + 1]);
    assert.equal(new Set(판폴더들).size, 판폴더들.length, '회차마다 다른 판폴더를 넘긴다');
  } finally {
    fs.rmSync(임시, { recursive: true, force: true });
    fs.rmSync(가짜임시, { recursive: true, force: true });
  }
});

test('GA2(r3) — 전체 판 26장 + 끝 판 1장 + 등급 본보기 4장이면 이야기 관점은 한 검수자가 27장을 다 보고 등급 본보기는 남은 3장만 붙어 그림 30장이다', async () => {
  const 등급 = (k, n) => Array.from({ length: n }, (_, i) => ({ 칸: '감정 자리', 단계: '영상에서 뜬 장', 그림: `C:/편/검수/마감_1/판/등급본보기/등급_ab12cd34/등급_${k}_${i + 1}.png`, 흠요약: `흠 ${k} ${i + 1}` }));
  const 바탕 = 가짜판(8);
  const 전체 = Array.from({ length: 26 }, (_, i) => `C:/편/검수/마감_1/판/전체_${i + 1}.jpg`);
  const 판 = { ...바탕, 판: { ...바탕.판, 전체 }, 등급본보기: { 다시굽기: 등급('다시굽기', 2), 그대로마감: 등급('그대로마감', 2), 부족등급: [] } };
  const 모든그림 = prompt => prompt.match(/[A-Za-z]:[\\/][^\s"'`|]+?\.(?:jpe?g|png|webp)/g) || [];
  const { 부름, 로그 } = await 돌리기({ 판 });
  const 이야기 = 부름.filter(b => b.opts.phase === '훑기' && b.opts.label.startsWith('이야기'));
  assert.equal(이야기.length, 1, `이야기 관점은 나누지 않는다: ${이야기.map(b => b.opts.label)}`);
  const 그림 = new Set(모든그림(이야기[0].prompt));
  assert.deepEqual(모든그림(이야기[0].prompt).filter(x => /전체_|끝\.jpg/.test(x)), [...전체, 판.판.끝], '판 27장이 시간 순서대로 모두 든다');
  const 붙은등급 = [...그림].filter(x => /등급본보기/.test(x));
  assert.equal(붙은등급.length, 3, `등급 본보기는 남은 자리 3장만: ${붙은등급}`);
  assert.deepEqual(붙은등급.sort(), [판.등급본보기.다시굽기[0].그림, 판.등급본보기.다시굽기[1].그림, 판.등급본보기.그대로마감[0].그림].sort(), '다시굽기 · 그대로마감을 번갈아 고른다');
  assert.equal(그림.size, 30, `그림수 30: ${그림.size}`);
  assert.ok(이야기[0].prompt.includes('이야기_맹검.md'));
  if (로그) assert.ok([].concat(로그).join('\n').includes('그림 30)'), '관점 로그의 그림수도 30이다');
  // 본보기가 없으면 그 전 동작 그대로 — 한 검수자가 27장을 다 본다
  const { 부름: 옛부름 } = await 돌리기({ 판: { ...판, 등급본보기: undefined } });
  const 옛이야기 = 옛부름.filter(b => b.opts.phase === '훑기' && b.opts.label.startsWith('이야기'));
  assert.equal(옛이야기.length, 1);
  assert.equal(옛이야기[0].opts.label.includes('1/'), false);
});

/* ── GPT 6.2 3차 교차 검수(retro-compare-grade-20261207-r3) 회귀 — GA6 ── */
test('GA6(r3) — 출력 폴더에 일반 파일 「등급본보기」가 있으면 등급 본보기만 건너뛰고 판 도구는 멈추지 않는다', { skip: !파이썬 && '파이썬 없음' }, () => {
  const 가짜임시 = fs.mkdtempSync(path.join(os.tmpdir(), '등급가짜-'));
  const 가짜 = 가짜창고(가짜임시);
  const { r, 임시 } = 판도구돌리기(`
from types import SimpleNamespace
설정 = 임시 / "설정.json"
설정.write_text(json.dumps({"등급본보기": {"상태": "켬", "등급별상한": 2}}), encoding="utf-8")
os.environ["SYNK_관문귀견줌"] = str(설정)
편 = 임시 / "편"
출력 = 편 / "검수" / "판_굽기전"
출력.mkdir(parents=True)
(출력 / "등급본보기").write_text("일반 파일", encoding="utf-8")
못함, 화면 = [], []
값 = m.등급본보기싣기(SimpleNamespace(관문="굽기전"), {}, 편, 출력, None, 못함, 화면)
print(json.dumps({"값": 값, "못함": 못함, "화면": 화면, "파일": (출력 / "등급본보기").read_text(encoding="utf-8")}, ensure_ascii=False))
`, { ...가짜.환경, SYNK_가짜등급: '있음' });
  try {
    assert.equal(r.status, 0, r.stderr);
    const 나감 = JSON.parse(r.stdout.trim().split('\n').at(-1));
    assert.deepEqual(나감, { 값: null, 못함: [], 화면: [], 파일: '일반 파일' });
    assert.match(r.stderr, /등급 본보기: 폴더를 만들지 못해 싣지 않았다/);
    assert.deepEqual(가짜.기록().filter(x => x.명령 === '등급본보기'), [], '창고 도구를 부르지 않는다');
  } finally {
    fs.rmSync(임시, { recursive: true, force: true });
    fs.rmSync(가짜임시, { recursive: true, force: true });
  }
});

test('GA6(r3) — 실제 명령: 저장소 밖 출력에 일반 파일 「등급본보기」가 있어도 굽기 전 판목록을 정상으로 낸다', { skip: !그림라이브러리 && 'numpy · Pillow 없음', timeout: 600000 }, () => {
  const 편 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-ga6-'));
  const 가짜임시 = fs.mkdtempSync(path.join(os.tmpdir(), '등급가짜-'));
  try {
    const 가짜 = 가짜창고(가짜임시);
    fs.mkdirSync(path.join(편, '정지'));
    const 지음 = spawnSync('python', ['-I', '-X', 'utf8', '-c', 'import sys; from PIL import Image; Image.new("RGB", (90, 160), (200, 40, 40)).save(sys.argv[1])', path.join(편, '정지', 'C1.png')], { encoding: 'utf8' });
    assert.equal(지음.status, 0, 지음.stderr);
    fs.writeFileSync(path.join(편, '컷표.json'), JSON.stringify({ 편: { 비율: '9:16' }, 장면: { 방: { 시간대: '낮' } }, 인물: {}, detail: [{ cut: 'C1', t: 0, dur: 2, 장면: '방', 인물: [], 시작그림: '정지/C1.png' }], end: 2 }));
    const 설정 = path.join(가짜임시, '설정.json');
    fs.writeFileSync(설정, JSON.stringify({ 등급본보기: { 상태: '켬', 등급별상한: 2 } }));
    const 출력 = path.join(편, '검수', '판');
    fs.mkdirSync(출력, { recursive: true });
    fs.writeFileSync(path.join(출력, '등급본보기'), '일반 파일');
    const 돎 = spawnSync('python', ['-I', '-X', 'utf8', path.join(뿌리, 'tools', '영상관문판.py'), path.join(편, '컷표.json'), '--관문', '굽기전', '--출력', 출력],
      { encoding: 'utf8', env: { ...process.env, ...가짜.환경, SYNK_가짜등급: '있음', SYNK_관문귀견줌: 설정, SYNK_검사이력: '끔' }, maxBuffer: 1 << 26, timeout: 600000 });
    assert.ok(fs.existsSync(path.join(출력, '판목록.json')), `판목록을 못 냈다: ${돎.stderr.slice(-1500)}`);
    const 판목록 = JSON.parse(fs.readFileSync(path.join(출력, '판목록.json'), 'utf8'));
    assert.deepEqual(판목록.컷.map(c => c.cut), ['C1']);
    assert.ok(!판목록.등급본보기, '등급 본보기만 빠진다');
    assert.ok(!/Traceback/.test(돎.stderr), 돎.stderr.slice(-1500));
    assert.match(돎.stderr, /등급 본보기: 폴더를 만들지 못해 싣지 않았다/, '등급 폴더 만들기에서 막힌 자리를 실제로 지났다');
    assert.equal(fs.readFileSync(path.join(출력, '등급본보기'), 'utf8'), '일반 파일');
  } finally {
    fs.rmSync(편, { recursive: true, force: true });
    fs.rmSync(가짜임시, { recursive: true, force: true });
  }
});

/* ── GPT 6.2 4차 교차 검수(retro-compare-grade-20261207-r4) 회귀 — GA3 ── */
test('GA3(r4) — 전체 판 30장 + 끝 판 1장 + 등급 본보기 4장(마감)이면 이야기 검수자 하나가 시간 순서 · 처음 · 끝 판을 지킨 30장만 열고 등급 본보기는 붙지 않으며, 굽기 전 35장도 30장으로 줄인다', async () => {
  const 등급 = (k, n) => Array.from({ length: n }, (_, i) => ({ 칸: '감정 자리', 단계: '영상에서 뜬 장', 그림: `C:/편/검수/마감_1/판/등급본보기/등급_ab12cd34/등급_${k}_${i + 1}.png`, 흠요약: `흠 ${k} ${i + 1}` }));
  const 모든그림 = prompt => prompt.match(/[A-Za-z]:[\\/][^\s"'`|]+?\.(?:jpe?g|png|webp)/g) || [];
  const 차례 = x => (/끝\.jpg$/.test(x) ? Infinity : Number(x.match(/전체_(\d+)\.jpg$/)[1]));
  const 바탕 = 가짜판(8);
  const 전체 = Array.from({ length: 30 }, (_, i) => `C:/편/검수/마감_1/판/전체_${String(i + 1).padStart(2, '0')}.jpg`);
  const 판 = { ...바탕, 판: { ...바탕.판, 전체 }, 등급본보기: { 다시굽기: 등급('다시굽기', 2), 그대로마감: 등급('그대로마감', 2), 부족등급: [] } };
  const { 부름, 로그, 결과 } = await 돌리기({ 판 });
  const 이야기 = 부름.filter(b => b.opts.phase === '훑기' && b.opts.label.startsWith('이야기'));
  assert.equal(이야기.length, 1, '이야기 검수자는 하나');
  const 그림 = new Set(모든그림(이야기[0].prompt));
  assert.ok(그림.size <= 30, `한 검수자가 30장 넘게 연다: ${그림.size}`);
  assert.equal(그림.size, 30);
  const 판그림 = 모든그림(이야기[0].prompt).filter(x => /전체_|끝\.jpg/.test(x));
  assert.equal(판그림.length, 30);
  assert.equal(판그림[0], 전체[0], '첫 판 전체_01');
  assert.equal(판그림[28], 전체[29], '마지막 전체 판 전체_30');
  assert.equal(판그림[29], 판.판.끝, '끝 판이 맨 뒤');
  for (let i = 1; i < 판그림.length; i += 1) assert.ok(차례(판그림[i - 1]) < 차례(판그림[i]), `시간 순서: ${판그림[i - 1]} → ${판그림[i]}`);
  assert.equal([...그림].filter(x => /등급본보기/.test(x)).length, 0, '등급 본보기는 자리가 없어 붙지 않는다');
  // 고른 전체 판 수(29)와 끝 판 1장을 따로 적는다 — 「전체 판 30장 가운데 … 30장으로 줄였다」 같은 모순 문구가 없다(GPT 6.2 5차 GA3)
  assert.match(이야기[0].prompt, /전체 판 30장 가운데/);
  assert.match(이야기[0].prompt, /29장을 고르고 끝 판 1장을 붙여 총 30장/);
  // 모순 꼴 — 전체 판 30장에서 「지켜 30장(으로 줄였다)」 · 끝 판 없이 바로 「30장으로 줄였다」
  assert.doesNotMatch(이야기[0].prompt, /전체 판 30장 가운데[^\n(]*?지켜 30장/);
  assert.doesNotMatch(이야기[0].prompt, /전체 판 30장 가운데[^\n(]*?판을 지켜 30장으로 줄였다/);
  assert.ok(결과.빠짐.some(x => /29장을 고름 \+ 끝 판 1장 = 총 30장/.test(x)), 결과.빠짐.join('\n'));
  assert.ok([].concat(로그).join('\n').includes('전체 판 29장 + 끝 판 1장 = 30장으로 줄였다'), '로그도 고른 전체 판 수와 끝 판을 나눠 적는다');
  assert.ok(결과.빠짐.some(x => /이야기 관점 · 판 1장을 그림 한도 30 안으로 줄여/.test(x)), 결과.빠짐.join('\n'));
  assert.ok([].concat(로그).join('\n').includes('그림 30)'), '관점 로그의 그림수도 30이다');
  // 굽기 전(끝 판 없음) · 전체 판 35장
  const 전체35 = Array.from({ length: 35 }, (_, i) => `C:/편/검수/마감_1/판/전체_${String(i + 1).padStart(2, '0')}.jpg`);
  const { 부름: 부름2, 결과: 결과2 } = await 돌리기({ 판: { ...바탕, 판: { ...바탕.판, 전체: 전체35 } }, 덧: { 관문: '굽기전' } });
  const 이야기2 = 부름2.filter(b => b.opts.phase === '훑기' && b.opts.label.startsWith('이야기'));
  assert.equal(이야기2.length, 1);
  const 판그림2 = 모든그림(이야기2[0].prompt).filter(x => /전체_|끝\.jpg/.test(x));
  assert.equal(new Set(모든그림(이야기2[0].prompt)).size, 30);
  assert.equal(판그림2.length, 30);
  assert.ok(!판그림2.some(x => /끝\.jpg$/.test(x)), '굽기 전에는 끝 판이 없다');
  assert.equal(판그림2[0], 전체35[0]);
  assert.equal(판그림2[29], 전체35[34]);
  for (let i = 1; i < 판그림2.length; i += 1) assert.ok(차례(판그림2[i - 1]) < 차례(판그림2[i]));
  assert.ok(결과2.빠짐.some(x => /이야기 관점 · 판 5장을/.test(x)), 결과2.빠짐.join('\n'));
  assert.match(이야기2[0].prompt, /전체 판 35장 가운데 시간 순서와 처음 · 끝 판을 지켜 30장으로 줄였다 — 사이 판 5장은 이 묶음에 없다/);
});

/* ── GPT 마감 검수(origin-261205-전체-video-gate-hear-and-compare-close) 회귀 — GA1 · GA2 · GA4 (GA3은 설계상 유지: 결과.json · 보고.md는 편과 함께 올라간다) ── */
test('GA1(close) — 다시 검수에서 고친 컷(args.컷)이 판목록에 없으면 빠짐에 적고 모델 확인이 맞음이 아니다', async () => {
  const 판 = 가짜판(2); // C1 · C2
  const 덧 = { 다시: true, 컷: ['C1', 'C5'], 앞결과: 'C:/편/검수/마감_0/결과.json' };
  const 빠진 = await 견줌모의({ 판, 덧 });
  assert.equal(빠진.결과.모델확인.맞음, false);
  assert.deepEqual(빠진.결과.모델확인.판에없는컷, ['C5']);
  assert.ok(빠진.결과.빠짐.some(x => /판목록에 없음.*C5/.test(x)), 빠진.결과.빠짐.join('\n'));
  const 한칸 = await 견줌모의({ 판, 덧: { ...덧, 컷: ['C1,C5'] } });
  assert.deepEqual(한칸.결과.모델확인.판에없는컷, ['C5']);
  const 다있음 = await 견줌모의({ 판, 덧: { ...덧, 컷: ['C1', 'C2'] } });
  assert.equal(다있음.결과.모델확인.맞음, true);
  assert.equal('판에없는컷' in 다있음.결과.모델확인, false);
});

test('GA2(close) — 마감을 막지 않는 겉의 결의 한 차림만 응답이 없으면 회차는 맞음이고 그 차림만 버린다(감정 자리는 그대로 엄격)', async () => {
  const 겉 = await 견줌모의({ 판: 견줌실은판(), 빈: '견줌 겉의 결 2-1' });
  assert.equal(겉.반환.모델확인.맞음, true);
  assert.deepEqual(겉.반환.모델확인.견줌버림, ['겉의 결 2-1']);
  assert.equal('견줌응답없음' in 겉.반환.모델확인, false);
  assert.deepEqual(겉.결과.견줌.find(x => x.칸 === '겉의 결' && x.차림 === '2'), { 칸: '겉의 결', 차림: '2', 묶음: 1, 모델: '', 답한장수: 0, 못연그림수: 1, 응답없음: true });
  const 감정 = await 견줌모의({ 판: 견줌실은판(), 빈: l => l === '견줌 감정 자리 1-1' || l === '견줌 겉의 결 1-1' });
  assert.equal(감정.반환.모델확인.맞음, false);
  assert.deepEqual(감정.반환.모델확인.견줌응답없음, ['감정 자리 1-1']);
  assert.deepEqual(감정.반환.모델확인.견줌버림, ['겉의 결 1-1']);
  const 기본빔 = await 견줌모의({ 판: 견줌실은판(), 빈: l => l.startsWith('견줌 겉의 결') || /^컷 전수|^컷 사이|^얼굴|^이야기/.test(l) });
  assert.equal(기본빔.반환.모델확인.맞음, false, '기본 관점이 비면 겉의 결만 빠졌어도 맞음이 아니다');
});

test('GA4(close) — 「C2 현재 그림을 열었음. 대조용 이전 판 없음.」은 C2를 못 본 것으로 치지 않고, 그림을 못 열었다는 문장은 그대로 못 본 컷이다', async () => {
  const 판 = 가짜판(2);
  for (const 글 of ['C2 현재 그림을 열었음. 대조용 이전 판 없음.', 'C2 대조용 이전 판 없음', 'C2 그림을 열었음; 앞 판과 비교할 판 누락']) {
    const r = await 견줌모의({ 판, 본컷답: () => ['C1 · C2'], 못본것답: () => [글] });
    assert.equal(r.결과.모델확인.맞음, true, 글);
    assert.equal('못본컷' in r.결과.모델확인, false, 글);
  }
  for (const 글 of ['C2 그림 없음', 'C2 그림을 열었음. C2 끝 그림은 열지 못함.', 'C2 그림 누락', 'C2를 열지 못함', 'C2']) {
    const r = await 견줌모의({ 판, 본컷답: () => ['C1 · C2'], 못본것답: () => [글] });
    assert.deepEqual(r.결과.모델확인.못본컷, ['C2'], 글);
    assert.equal(r.결과.컷별.find(x => x.cut === 'C2').판정, '확인', 글);
  }
});

/* ── GPT 재검수(origin-261205-전체-video-gate-hear-and-compare-close-r2) 회귀 — GA1 · GA7 · GA5 · GA6 ── */
test('GA1 · GA7(close-r2) — 「C2 그림은 열 수 없어 컷표만 확인함」은 C2를 못 본 컷으로 빼고, 「C2 현재 그림을 열었음. C2 대조용 이전 판을 열지 못함.」은 C2를 본 컷으로 둔다', async () => {
  const 판 = 가짜판(2);
  for (const 글 of ['C2 그림은 열 수 없어 컷표만 확인함', 'C2는 원고만 읽음', 'C2 현재 그림을 열지 못해 앞 판과 비교하지 못함', 'C2 그림을 보지 못함']) {
    const r = await 견줌모의({ 판, 본컷답: () => ['C1 · C2'], 못본것답: () => [글] });
    assert.equal(r.결과.모델확인.맞음, false, 글);
    assert.deepEqual(r.결과.모델확인.못본컷, ['C2'], 글);
    assert.equal(r.결과.컷별.find(x => x.cut === 'C2').판정, '확인', 글);
  }
  for (const 글 of ['C2 현재 그림을 열었음. C2 대조용 이전 판을 열지 못함.', 'C2 그림을 열어 확인함. 앞 판은 열 수 없음', 'C2 이미지 확인함']) {
    const r = await 견줌모의({ 판, 본컷답: () => ['C1 · C2'], 못본것답: () => [글] });
    assert.equal(r.결과.모델확인.맞음, true, 글);
    assert.equal('못본컷' in r.결과.모델확인, false, 글);
  }
});

test('GA5(close-r2) — 다시 검수에서 요청한 컷이 판목록에 없으면 컷별의 어떤 컷도 「그대로」가 아니고(무효(쓰지 않음)), 판에 없는 컷도 「무효(판에 없음)」 줄로 남는다', async () => {
  const 판 = 가짜판(2); // C1 · C2
  const 덧 = { 다시: true, 컷: ['C1', 'C5'], 앞결과: 'C:/편/검수/마감_0/결과.json' };
  const r = await 견줌모의({ 판, 덧 });
  assert.equal(r.결과.모델확인.맞음, false);
  assert.deepEqual(r.결과.모델확인.판에없는컷, ['C5']);
  assert.deepEqual(r.결과.컷별.map(x => [x.cut, x.판정]), [['C1', '무효(쓰지 않음)'], ['C2', '무효(쓰지 않음)'], ['C5', '무효(판에 없음)']]);
  assert.ok(!r.결과.컷별.some(x => x.판정 === '그대로'));
  assert.equal(r.결과.요약.판정.그대로, undefined);
  assert.deepEqual(r.결과.요약.판정, { '무효(쓰지 않음)': 2, '무효(판에 없음)': 1 });
  assert.deepEqual(r.반환.컷별.map(x => x.cut), ['C1', 'C2', 'C5'], '반환에도 모두 실린다(그대로가 아니다)');
  // 판목록에 다 있으면 그 전처럼 「그대로」
  const 다있음 = await 견줌모의({ 판, 덧: { ...덧, 컷: ['C1', 'C2'] } });
  assert.deepEqual(다있음.결과.컷별.map(x => x.판정), ['그대로', '그대로']);
});

test('GA6(close-r2) — 미공개 회차(견줌만 · args.비공개 · 판 도구가 비공개로 본 회차 · .tmp/ 출력)는 판목록 메모자리가 결과.json · 보고.md를 묻지 않았으면 띄우지 않는다', async () => {
  const 판 = 가짜판(4);
  const 결과뺌 = 판 => 쓸메모(판).filter(x => x !== '결과.json' && x !== '보고.md');
  const 자리 = (출력, 덧 = {}) => ({ 자리: 출력, 됨: true, 까닭: '', 확인한것: 결과뺌(판), ...덧 });
  // 정식 편 검수 회차는 결과.json · 보고.md를 편과 함께 올린다 — 묻지 않아도 띄운다
  const 정식 = await 견줌모의({ 판: { ...판, 메모자리: 자리('C:/편/검수/마감_1') } });
  assert.ok(정식.결과);
  for (const [이름, 모의] of [
    ['args.비공개', { 판: { ...판, 메모자리: 자리('C:/편/검수/마감_1') }, 덧: { 비공개: true } }],
    ['판 도구 비공개', { 판: { ...판, 메모자리: 자리('C:/편/검수/마감_1', { 비공개: true }) } }],
    ['.tmp 출력', { 판: { ...판, 메모자리: 자리('C:/SYNK/.tmp/편/검수/마감_1') }, 인자: { 관문: '마감', 편: 'C:/편', 컷표: 'C:/편/컷표.json', 출력: 'C:/SYNK/.tmp/편/검수/마감_1', 판폴더: 'C:/SYNK/.tmp/편/검수/마감_1/판', 최종: 'C:/편/최종.mp4' } }],
  ]) {
    const 부름 = [];
    await assert.rejects(견줌모의({ ...모의, 부름 }), /결과\.json, 보고\.md/, 이름);
    assert.deepEqual(부름.map(b => b.opts.phase), ['준비'], 이름);
    // 결과.json · 보고.md까지 물었으면 띄운다
    const 물음 = { ...모의, 판: { ...모의.판, 메모자리: { ...모의.판.메모자리, 확인한것: 쓸메모(판) } } };
    assert.ok((await 견줌모의(물음)).결과, 이름);
  }
  // 견줌만도 미공개 회차다(견줌만은 결과.json만 쓰므로 보고.md는 요구하지 않는다 — close-r3 GA5)
  const 견판 = { 견줌: [견줌칸('감정 자리', { 잴수: 2, 뿌리폴더: 'C:/창고/되돌려/1/판/견줌' })] };
  견판.메모자리 = { 자리: 'C:/창고/되돌려/1', 됨: true, 까닭: '', 확인한것: 결과뺌(견판).filter(x => x !== '메모/이야기_맹검.md') };
  await assert.rejects(견줌모의({ 판: 견판, 인자: { 견줌만: true, 출력: 'C:/창고/되돌려/1', 판폴더: 'C:/창고/되돌려/1/판' } }), /결과\.json/);
  견판.메모자리.확인한것.push('결과.json');
  assert.ok((await 견줌모의({ 판: 견판, 인자: { 견줌만: true, 출력: 'C:/창고/되돌려/1', 판폴더: 'C:/창고/되돌려/1/판' } })).결과, '견줌만은 결과.json만 물어도 통과');
});

// ── L1(12-08): 검수자 순번 · 묶음 기록 · 보호요약 3줄 · 정지 띠 움직임 추측 금지 ──
test('결과.검수자에 관점마다 순번 · 묶음(훑기 동시투입 · 빠진 것 뒤)이 남고, 지적에 순번이 붙어 관문효율분석이 순번별 표를 채운다(지적 0건 검수자 포함)', async () => {
  const 훑기답 = l => (l.startsWith('컷 전수 1') ? [지적('C1', 'P1', '확인', '손이 녹는다'), 지적('C2', 'P2', '영상만', '빛 튐')] : l.startsWith('얼굴') ? [지적('C4', 'P1', '그림 다시', '얼굴이 다르다')] : []);
  const { 결과 } = await 돌리기({ 판: 가짜판(8), 훑기답, 반박답: () => ({ 답: '맞음' }), 비평답: () => [지적('C6', 'P1', '확인', '컵이 사라진다')] });
  const 관점수 = 결과.요약.관점;
  assert.equal(결과.검수자.length, 관점수 + 1, '훑기 관점 + 빠진 것');
  결과.검수자.forEach((k, i) => assert.equal(k.순번, i + 1, k.이름));
  assert.ok(결과.검수자.slice(0, 관점수).every(k => k.묶음 === '훑기' && k.동시투입 === true && k.모델 === 'claude-fable-5-2' && k.본컷수 === 8), JSON.stringify(결과.검수자));
  assert.deepEqual(결과.검수자.at(-1), { 이름: '빠진 것', 순번: 관점수 + 1, 묶음: '빠진것', 동시투입: false, 모델: 'claude-fable-5-2' });
  for (const f of 결과.지적) {
    assert.ok(Number.isInteger(f.순번), `${f.id} 순번`);
    assert.equal(결과.검수자.find(k => k.이름 === f.관점).순번, f.순번, `${f.id}의 순번이 그 관점의 순번이다`);
  }
  assert.equal(결과.지적.find(f => f.관점 === '빠진 것').순번, 관점수 + 1);

  const { analyzeReviewResults } = await import('../tools/관문효율분석.mjs');
  const 잰것 = analyzeReviewResults([결과]);
  assert.equal(잰것.순번기록결과수, 1, '투입 순번이 기록된 결과로 센다');
  assert.equal(잰것.순번별.length, 관점수 + 1, '지적 0건 검수자도 순번별 표에 든다');
  assert.deepEqual(잰것.순번별.map(x => x.순번), Array.from({ length: 관점수 + 1 }, (_, i) => i + 1));
  assert.equal(잰것.순번별[0].지적, 2);
  assert.ok(잰것.검수자별.some(k => k.이름 === '컷 사이' && k.지적 === 0), '지적 0건 검수자는 감축 후보로 남는다');

  // 다시 검수는 빠진 것이 없다 — 검수자 목록도 훑기 관점만
  const 다시 = await 돌리기({ 판: 가짜판(4), 덧: { 다시: true, 컷: ['C2', 'C3'], 앞결과: 'C:/편/검수/마감_0/결과.json' }, 훑기답: l => (l.startsWith('고친 컷') ? [{ ...지적('C2', 'P1', '확인', '새것'), 상태: '새 문제' }] : []), 반박답: () => ({ 답: '맞음' }) });
  assert.ok(다시.결과.검수자.every(k => k.묶음 === '훑기'));
  assert.equal(다시.결과.지적[0].순번, 1);
});

test('보호요약 3줄 — 빠진 것 찾기 것이 먼저, 없으면 이야기 관점 것, 없으면 빈 세 칸이고, 영문 칸으로 받아도 같다. 보고.md 꼴에 「보호 요약 (3줄)」 절과 모션색 확인 줄이 있다', async () => {
  const 이야기보호 = { 가장약한장면: 'C5 — 표정이 안 읽힌다', 보존할강점: 'C8 끝 그림', 다음수정하나: 'C5를 가깝게' };
  const 비평보호 = { 가장약한장면: 'C3 — 이음새', 보존할강점: 'C1 첫 장', 다음수정하나: 'C3 다시' };
  const 이야기만 = l => (l.startsWith('이야기') ? { 보호요약: 이야기보호 } : {});
  for (const 영문답 of [false, true]) {
    const 둘 = await 돌리기({ 판: 가짜판(8), 영문답, 훑기덧: 이야기만, 비평덧: { 보호요약: 비평보호 } });
    assert.deepEqual(둘.결과.보호요약, 비평보호, `${영문답}: 빠진 것 찾기 것이 먼저`);
    const 하나 = await 돌리기({ 판: 가짜판(8), 영문답, 훑기덧: 이야기만 });
    assert.deepEqual(하나.결과.보호요약, 이야기보호, `${영문답}: 이야기 관점 것`);
    const 없음 = await 돌리기({ 판: 가짜판(8), 영문답 });
    assert.deepEqual(없음.결과.보호요약, { 가장약한장면: '', 보존할강점: '', 다음수정하나: '' });
    // 영문 틀: 보호요약은 없어도 되는 칸이고 칸표의 영문 이름으로 나간다
    const 훑기틀 = 둘.부름.find(b => b.opts.phase === '훑기').opts.schema;
    const 빠짐틀 = 둘.부름.find(b => b.opts.phase === '빠진 것').opts.schema;
    for (const 틀 of [훑기틀, 빠짐틀]) {
      const 칸 = 영문답 ? 틀.properties.k_protection_summary : null;
      if (영문답) {
        assert.ok(칸, '영문 틀에 k_protection_summary');
        assert.deepEqual(Object.keys(칸.properties), ['k_weakest_scene', 'k_preserve_strength', 'k_single_next_fix']);
        assert.ok(!(틀.required || []).includes('k_protection_summary'), '보호요약은 required 밖이다');
      }
    }
  }
  const { 부름 } = await 돌리기({ 판: 가짜판(8) });
  const 틀 = 부름.find(b => b.opts.phase === '훑기').opts.schema;
  assert.ok(JSON.stringify(틀).includes('k_protection_summary') && !JSON.stringify(틀).match(/"[가-힣]+":/), '보내는 틀에 한글 칸 이름이 없다');
  const 이야기 = 부름.find(b => b.opts.phase === '훑기' && b.opts.label.startsWith('이야기'));
  assert.match(이야기.prompt, /보호 요약 3줄 — 「보호요약」 칸에 가장약한장면\(가장 약한 장면 1곳/);
  assert.match(이야기.prompt, /절대 지우면 안 되는 강점 1곳/);
  assert.match(이야기.prompt, /다음 수정 1가지/);
  assert.match(부름.find(b => b.opts.phase === '빠진 것').prompt, /④ 보호 요약 3줄/);
  const 기록 = 부름.find(b => b.opts.phase === '기록').prompt;
  const 머리끝 = 기록.indexOf('## 보호 요약 (3줄)');
  assert.ok(머리끝 > 0 && 머리끝 < 기록.indexOf('## 컷별 표'), '보호 요약 절은 요약 바로 아래 · 컷별 표 위다');
  assert.match(기록.slice(기록.indexOf('## 확인할 것')), /^## 확인할 것\n[^\n]*\n「모션색」\(판\.모션색 — 0토큰 모션색연속성\)이 있으면 그 의심 구간\(focusWindows\)/);
  // 판목록에 「모션색」이 실리면 결과에도 옮겨 기록이 의심 구간을 보고서에 적을 수 있다(없으면 칸이 없다)
  const 모션색 = { 결과: 'C:/편/검수/마감_1/판/모션색/결과.json', videoSha256: 'a'.repeat(64), pass: false, engine: 'numpy-blockmatch', motionCount: 1, flickerCount: 0, colorJumpCount: 0, focusWindows: [{ startSec: 2.5, endSec: 3.5, reason: 'direction_reversal' }] };
  for (const 영문답 of [false, true]) {
    const 실음 = await 돌리기({ 판: { ...가짜판(8), 모션색 }, 영문답 });
    assert.deepEqual(실음.결과.모션색, 모션색, `${영문답}: 판목록 모션색이 결과로 온다`);
    if (영문답) assert.ok(실음.부름.find(b => b.opts.phase === '준비').opts.schema.properties.k_motion_color.properties.focusWindows);
  }
  assert.ok(!('모션색' in (await 돌리기({ 판: 가짜판(8) })).결과));
});

test('마감 컷 전수 관점은 정지 8장 띠로 움직임 · 플리커 · 걷기 방향 · 싱크를 추측하지 않고 도구 · 직시청 사실을 받아 쓴다(굽기 전 · 다시 지시문에는 없다)', async () => {
  const 문구 = '정지 8장 띠로 움직임 · 플리커 · 걷기 방향 · 싱크를 추측하지 않는다 — 움직임 · 플리커 · 색 급변은 판목록 도구(모션색연속성 · 최종본검사)와 네이티브 MP4 직시청 결과를 사실로 받아 쓰고, 여기서는 구도 · 인물 · 소품 · 글자 · 깨짐에 집중한다.';
  for (const 영문답 of [false, true]) {
    const { 부름 } = await 돌리기({ 판: 가짜판(16), 영문답 });
    const 컷전수 = 부름.filter(b => b.opts.phase === '훑기' && b.opts.label.startsWith('컷 전수'));
    assert.ok(컷전수.length >= 1);
    for (const b of 컷전수) assert.ok(b.prompt.includes(문구), b.opts.label);
    for (const b of 부름.filter(x => x.opts.phase === '훑기' && !x.opts.label.startsWith('컷 전수'))) assert.ok(!b.prompt.includes(문구), b.opts.label);
  }
  const 굽기 = await 돌리기({ 판: 끝그림판(6), 덧: { 관문: '굽기전' } });
  assert.ok(!굽기.부름.some(b => b.prompt.includes(문구)), '굽기 전에는 띠가 없다');
  // GB1(12-08 GPT 6.2 교차 검수) — 마감 다시 회차를 실제로 돌려 다시 관점 지시문에 정지 띠 문구가 섞이지 않았는지 본다
  for (const 영문답 of [false, true]) {
    const 다시 = await 돌리기({ 판: 가짜판(4), 영문답, 덧: { 다시: true, 컷: ['C2', 'C3'], 앞결과: 'C:/편/검수/마감_0/결과.json' }, 훑기답: () => [], 반박답: () => ({ 답: '맞음' }) });
    assert.equal(다시.결과.관문, '마감');
    assert.equal(다시.결과.다시, true);
    const 다시훑기 = 다시.부름.filter(b => b.opts.phase === '훑기');
    assert.ok(다시훑기.length >= 1, '다시 회차 훑기 관점을 실제로 불렀다');
    for (const b of 다시.부름) assert.ok(!b.prompt.includes(문구), `${영문답}: 다시 회차 ${b.opts.phase}/${b.opts.label}에 정지 띠 문구가 없다`);
  }
});

test('GA1(12-08 GPT 6.2 교차 검수) — 빠진 것 찾기가 빈 보호요약({} · 빈 칸)을 돌려줘도 이야기 관점이 채운 3줄을 덮지 않고, 칸마다 따로 합친다', async () => {
  const 이야기보호 = { 가장약한장면: 'C5 — 표정이 안 읽힌다', 보존할강점: 'C8 끝 그림', 다음수정하나: 'C5를 가깝게' };
  const 이야기만 = l => (l.startsWith('이야기') ? { 보호요약: 이야기보호 } : {});
  for (const 영문답 of [false, true]) {
    const 빈것 = await 돌리기({ 판: 가짜판(8), 영문답, 훑기덧: 이야기만, 비평덧: { 보호요약: {} } });
    assert.deepEqual(빈것.결과.보호요약, 이야기보호, `${영문답}: 빈 {}는 이야기 관점 3줄을 덮지 않는다`);
    const 빈칸 = await 돌리기({ 판: 가짜판(8), 영문답, 훑기덧: 이야기만, 비평덧: { 보호요약: { 가장약한장면: '', 보존할강점: '', 다음수정하나: '' } } });
    assert.deepEqual(빈칸.결과.보호요약, 이야기보호, `${영문답}: 빈 칸뿐인 보호요약도 덮지 않는다`);
    const 일부 = await 돌리기({ 판: 가짜판(8), 영문답, 훑기덧: 이야기만, 비평덧: { 보호요약: { 가장약한장면: 'C3 — 이음새', 보존할강점: '', 다음수정하나: '' } } });
    assert.deepEqual(일부.결과.보호요약, { 가장약한장면: 'C3 — 이음새', 보존할강점: 'C8 끝 그림', 다음수정하나: 'C5를 가깝게' }, `${영문답}: 칸마다 빠진 것 찾기 → 이야기 순`);
  }
});

// ── 네이티브 MP4 직시청 합류(판.직시청 — tools/영상관문판.py 직시청받기가 싣는 꼴) ──
const 직시청판값 = () => ({
  결과: 'C:/편/검수/직시청/직시청_결과.json', videoSha256: 'a'.repeat(64), mode: 'cross', models: ['carbon', 'astra-6.3'],
  findingCount: 3, p0p1Count: 2,
  findings: [
    { id: 'W1', cutId: 'C2', category: 'walk_direction', severity: 'P1', startSec: 3.5, endSec: 4.25, observedEvidence: '수아가 몸은 오른쪽을 향한 채 왼쪽으로 뒷걸음친다' },
    { id: 'W2', cutId: '', category: 'av_sync', severity: 'P0', startSec: 0, endSec: 12, observedEvidence: '대사 입 모양이 소리보다 0.4초 늦다' },
    { id: 'W3', cutId: 'C35', category: 'color_jump', severity: 'P2', startSec: 40, endSec: 40.5, observedEvidence: '밤 장면 색이 한 번 튄다' },
  ],
});
const 직시청갈래 = [
  ['마감 첫 회차', {}],
  ['마감 첫 회차 · 영문 답', { 영문답: true }],
];

test('직시청 — 판에 「직시청」이 없거나 꼴이 틀리면(배열 · 글 · null) 모든 지시문 · 답 틀 · 로그 · 결과 · 반환이 그 전과 글자까지 같다', async () => {
  const 짓기 = 판 => 돌리기({ 판, 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C2', 'P1', '영상만')] : []), 반박답: () => ({ 답: '맞음' }) });
  const 기준 = await 짓기(가짜판(12));
  for (const 틀린 of [[직시청판값()], '직시청', null, 7]) {
    const 다른 = await 짓기({ ...가짜판(12), 직시청: 틀린 });
    assert.equal(다른.부름.length, 기준.부름.length);
    다른.부름.forEach((b, i) => {
      assert.equal(b.prompt, 기준.부름[i].prompt, `${JSON.stringify(틀린)}: ${b.opts.label} 지시문`);
      assert.deepEqual(b.opts, 기준.부름[i].opts, `${JSON.stringify(틀린)}: ${b.opts.label} 답 틀`);
    });
    assert.deepEqual(다른.결과, 기준.결과);
    assert.deepEqual(다른.반환, 기준.반환);
    assert.deepEqual(다른.로그, 기준.로그);
    assert.ok(!('직시청' in 다른.결과), '틀린 꼴은 결과에 싣지 않는다');
  }
  const 기록 = 기준.부름.find(b => b.opts.phase === '기록').prompt;
  assert.ok(!기록.includes('--직시청확인') && !기록.includes('「직시청」'), '직시청 없는 회차의 보고 지시문에 직시청 줄이 없다');
  for (const b of 기준.부름) assert.ok(!b.prompt.includes('네이티브 MP4 직시청 관찰') && !b.prompt.includes('직시청 P0 · P1'), `${b.opts.label}: 직시청 글이 없다`);
});

test('직시청 — 판목록 틀의 「직시청」 칸은 영문 칸(k_native_watch)으로만 나가고 필수 칸이 아니다', async () => {
  const { 부름 } = await 돌리기({ 판: { ...가짜판(12), 직시청: 직시청판값() } });
  const 준비 = 부름.find(b => b.opts.phase === '준비');
  const 틀 = 준비.opts.schema;
  const 영문만 = v => {
    if (Array.isArray(v)) return v.forEach(영문만);
    if (!v || typeof v !== 'object') return;
    if (v.properties) for (const k of Object.keys(v.properties)) assert.match(k, /^[a-zA-Z0-9_.-]{1,64}$/, `한글 칸 ${k}`);
    if (v.required) for (const k of v.required) assert.match(k, /^[a-zA-Z0-9_.-]{1,64}$/, `한글 필수 칸 ${k}`);
    Object.values(v).forEach(영문만);
  };
  영문만(틀);
  const 칸 = 틀.properties.k_native_watch;
  assert.ok(칸, '판목록 틀에 k_native_watch 칸이 있다');
  assert.ok(!틀.required.includes('k_native_watch'), '옛 회차 하위 호환 — 필수 칸이 아니다');
  assert.match(칸.description, /^「직시청」 칸/);
  assert.deepEqual(Object.keys(칸.properties.findings.items.properties).sort(), ['category', 'cutId', 'endSec', 'id', 'observedEvidence', 'severity', 'startSec']);
  assert.ok(칸.properties.k_result, '직시청.결과도 영문 칸');
  for (const b of 부름) if (b.opts.schema) 영문만(b.opts.schema);
});

test('직시청 — 마감 회차는 컷 관점 · 빠진 것 찾기에 직시청 관찰 사실을 붙이고, 결과.json · 보고 지시문에 남긴다(그 밖의 지시문은 그대로)', async () => {
  for (const [이름, 갈래] of 직시청갈래) {
    // 컷 40개 — 컷 관점이 두 묶음(C1~ · 뒤 묶음)으로 갈린다
    const 없음 = await 돌리기({ ...갈래, 판: 가짜판(40) });
    const 있음 = await 돌리기({ ...갈래, 판: { ...가짜판(40), 직시청: 직시청판값() } });
    assert.equal(있음.부름.length, 없음.부름.length, `${이름}: 부른 수`);
    const 컷관점들 = 있음.부름.filter(b => b.opts.label.startsWith('컷 전수'));
    assert.ok(컷관점들.length >= 2, `${이름}: 컷 관점이 둘 넘게 선다`);
    for (const b of 컷관점들) {
      assert.match(b.prompt, /네이티브 MP4 직시청 관찰/, `${이름}: ${b.opts.label} 직시청 글`);
      assert.match(b.prompt, /W2 P0 av_sync 0\.00–12\.00초 · 컷 \(전체\) · 대사 입 모양이 소리보다 0\.4초 늦다/, `${이름}: ${b.opts.label} 전체 관찰은 모든 묶음에`);
      assert.match(b.prompt, /정지 띠로 추측하지 말고/);
    }
    const W1묶음 = 컷관점들.filter(b => b.prompt.includes('W1 P1 walk_direction 3.50–4.25초 · 컷 C2 · 수아가 몸은 오른쪽을 향한 채 왼쪽으로 뒷걸음친다'));
    assert.equal(W1묶음.length, 1, `${이름}: W1 관찰 근거는 C2를 맡은 컷 관점 하나에만`);
    assert.match(W1묶음[0].opts.label, /\(C1~/, `${이름}: C2를 맡은 첫 묶음`);
    const W3묶음 = 컷관점들.filter(b => b.prompt.includes('W3 P2 color_jump'));
    assert.equal(W3묶음.length, 1, `${이름}: W3(C35)도 그 컷 묶음 하나에만`);
    assert.notEqual(W3묶음[0], W1묶음[0]);

    const 빠진 = 있음.부름.find(b => b.opts.phase === '빠진 것').prompt;
    assert.match(빠진, /⑤ 네이티브 MP4 직시청 P0 · P1/);
    assert.ok(빠진.includes('W1 P1 walk_direction 3.50–4.25초 · 컷 C2 · 수아가 몸은 오른쪽을 향한 채 왼쪽으로 뒷걸음친다'), `${이름}: 빠진 것 찾기에 W1 근거`);
    assert.ok(빠진.includes('W2 P0 av_sync'), `${이름}: 빠진 것 찾기에 W2`);
    assert.ok(!빠진.includes('W3 '), `${이름}: P2는 빠진 것 찾기 목록에 싣지 않는다`);
    assert.match(빠진, /반영되지 않은 항목이 남아 있으면/);
    const 앞빠진 = 없음.부름.find(b => b.opts.phase === '빠진 것').prompt;
    const 오 = 빠진.indexOf('\n⑤ '), 오끝 = 빠진.indexOf('\n\n', 오);
    assert.equal(빠진.slice(0, 오) + 빠진.slice(오끝), 앞빠진, `${이름}: ⑤ 한 덩이 말고 글자까지 같다`);

    있음.부름.forEach((b, i) => {
      const 앞 = 없음.부름[i];
      assert.deepEqual(b.opts, 앞.opts, `${이름}: ${b.opts.label} 답 틀`);
      if (b.opts.label.startsWith('컷 전수') || b.opts.phase === '빠진 것' || b.opts.phase === '기록') return;
      assert.equal(b.prompt, 앞.prompt, `${이름}: ${b.opts.label} 지시문은 그대로`);
    });

    assert.deepEqual(있음.결과.직시청, 직시청판값(), `${이름}: 결과.json에 직시청`);
    // 검수자가 W1 · W2를 지적 · 빠짐에 모두 뺐으니(모의 훑기 지적 0건) 미반영 줄 · 「확인」 승격만 더 붙는다(r1 GA1)
    const { 직시청: _, 빠짐: 빠짐있음, 컷별: 컷별있음, 요약: 요약있음, ...결과나머지 } = 있음.결과;
    const { 빠짐: 빠짐없음, 컷별: 컷별없음, 요약: 요약없음, ...앞나머지 } = 없음.결과;
    assert.deepEqual(결과나머지, 앞나머지, `${이름}: 결과는 직시청 · 빠짐 · 컷별 · 요약 말고 같다`);
    assert.deepEqual(빠짐있음, [...빠짐없음, '직시청 P0·P1 미반영(확인 필요): W1 (C2 · P1 · walk_direction 3.50–4.25초)', '직시청 P0·P1 미반영(확인 필요): W2 (전체 · P0 · av_sync 0.00–12.00초)']);
    assert.ok(컷별있음.every(c => c.판정 === '확인'), `${이름}: 전체 관찰 W2가 미반영이라 모든 컷이 「확인」`);
    assert.deepEqual(컷별있음.find(c => c.cut === 'C2').미확인직시청, ['W1', 'W2']);
    assert.deepEqual(컷별있음.find(c => c.cut === 'C1').미확인직시청, ['W2']);
    assert.deepEqual(컷별없음.map(c => c.판정), 컷별없음.map(() => '그대로'));
    assert.deepEqual({ ...요약있음, 판정: 요약없음.판정 }, 요약없음);
    const 기록 = 있음.부름.find(b => b.opts.phase === '기록').prompt;
    const 확인 = 기록.slice(기록.indexOf('## 확인할 것'), 기록.indexOf('## 기각한 지적'));
    assert.match(확인, /「모션색」[^\n]*\n「직시청」\(판\.직시청/, `${이름}: 모션색 줄 바로 아래 직시청 줄`);
    assert.ok(확인.includes('node tools/영상관문대조.js "C:/편/검수/마감_1/결과.json" --직시청확인'), `${이름}: 대조 안내(경로는 큰따옴표)`);
    assert.match(확인, /P0 · P1 항목[^\n]*id · 시작–끝 초[^\n]*범주\(category\)[^\n]*관찰 사실\(observedEvidence\)/);
    const 틀글 = x => x.slice(0, x.lastIndexOf('JSON:\n'));
    const 직시청줄 = 확인.match(/「직시청」[^\n]*\n/)[0];
    assert.equal(틀글(기록).replace(직시청줄, ''), 틀글(없음.부름.find(b => b.opts.phase === '기록').prompt), `${이름}: 기록 지시문은 직시청 줄 하나만 는다`);
  }
});

test('직시청 — 해당 묶음에 걸린 항목이 없는 컷 관점은 그 전과 글자까지 같고, 굽기 전 관문은 직시청을 지시문에 쓰지 않는다', async () => {
  const 판값 = { ...직시청판값(), findings: [직시청판값().findings[0]], findingCount: 1, p0p1Count: 1 };
  const 없음 = await 돌리기({ 판: 가짜판(40) });
  const 있음 = await 돌리기({ 판: { ...가짜판(40), 직시청: 판값 } });
  const 컷 = 있음.부름.filter(b => b.opts.label.startsWith('컷 전수'));
  const 앞컷 = 없음.부름.filter(b => b.opts.label.startsWith('컷 전수'));
  assert.equal(컷.length, 앞컷.length);
  assert.ok(컷.length >= 2, '컷 관점이 둘 넘게 선다');
  let 그대로 = 0;
  컷.forEach((b, i) => {
    if (b.prompt.includes('W1 ')) assert.notEqual(b.prompt, 앞컷[i].prompt);
    else { 그대로 += 1; assert.equal(b.prompt, 앞컷[i].prompt, `${b.opts.label}: 걸린 항목이 없으면 그대로`); }
  });
  assert.ok(그대로 >= 1, 'C2를 맡지 않은 묶음은 그대로다');
  const 굽기전없음 = await 돌리기({ 덧: { 관문: '굽기전' } });
  const 굽기전있음 = await 돌리기({ 덧: { 관문: '굽기전' }, 판: { ...가짜판(12), 직시청: 판값 } });
  굽기전있음.부름.forEach((b, i) => {
    if (b.opts.phase === '기록' || b.opts.phase === '준비') return;
    assert.equal(b.prompt, 굽기전없음.부름[i].prompt, `굽기 전 ${b.opts.label}`);
  });
});

// ── r1 교차 검수(video-workflow-2-3-4-gate-20261217) — 직시청 엄격 검증 · 미반영 차단 · 다시 주입 · 근거 요약 · 따옴표 ──
test('직시청 r1 A1 · GA2 — 깨진 · 빈 객체({} · 수만 적힌 객체 · 꼴이 틀린 항목 · 셈이 어긋난 객체)는 버려 지시문 · 결과 · 반환 · 로그가 그 전과 글자까지 같다', async () => {
  const 짓기 = 판 => 돌리기({ 판, 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C2', 'P1', '영상만')] : []), 반박답: () => ({ 답: '맞음' }) });
  const 기준 = await 짓기(가짜판(12));
  const 바른 = 직시청판값();
  const 깨진들 = [
    {},
    { findingCount: 1, p0p1Count: 1 },
    { ...바른, videoSha256: 'abc' },
    { ...바른, videoSha256: undefined },
    { ...바른, findings: undefined },
    { ...바른, findingCount: 2 },
    { ...바른, findingCount: -1, findings: [] },
    { ...바른, p0p1Count: 5 },
    { ...바른, findings: [...바른.findings.slice(1), {}], findingCount: 3 },
    { ...바른, findings: [{ ...바른.findings[0], severity: 'P9' }, ...바른.findings.slice(1)] },
    { ...바른, findings: [{ ...바른.findings[0], startSec: '3.5' }, ...바른.findings.slice(1)] },
    { ...바른, findings: [{ ...바른.findings[0], observedEvidence: '' }, ...바른.findings.slice(1)] },
    { ...바른, findings: [{ ...바른.findings[0], id: undefined }, ...바른.findings.slice(1)] },
  ];
  for (const 깨진 of 깨진들) {
    const 다른 = await 짓기({ ...가짜판(12), 직시청: 깨진 });
    const 이름 = JSON.stringify(깨진).slice(0, 80);
    assert.equal(다른.부름.length, 기준.부름.length, 이름);
    다른.부름.forEach((b, i) => {
      if (b.opts.phase === '준비') return;
      assert.equal(b.prompt, 기준.부름[i].prompt, `${이름}: ${b.opts.label} 지시문`);
      assert.deepEqual(b.opts, 기준.부름[i].opts, `${이름}: ${b.opts.label} 답 틀`);
    });
    assert.deepEqual(다른.결과, 기준.결과, 이름);
    assert.deepEqual(다른.반환, 기준.반환, 이름);
    assert.deepEqual(다른.로그, 기준.로그, 이름);
    const 기록 = 다른.부름.find(b => b.opts.phase === '기록').prompt;
    assert.ok(!기록.includes('--직시청확인'), `${이름}: 보고 지시문에 직시청 줄이 없다`);
  }
  // 틀 — videoSha256 · findings와 항목의 여섯 칸은 필수
  const 준비 = 기준.부름.find(b => b.opts.phase === '준비').opts.schema.properties.k_native_watch;
  assert.deepEqual(준비.required, ['videoSha256', 'findings']);
  assert.deepEqual(준비.properties.findings.items.required, ['id', 'category', 'severity', 'startSec', 'endSec', 'observedEvidence']);
});

test('직시청 r1 A2 · GA5 — 굽기 전 관문은 바른 직시청이 실려도 기록까지 그 전과 같다(결과.json · 보고 지시문에 직시청 없음)', async () => {
  const 없음 = await 돌리기({ 덧: { 관문: '굽기전' } });
  const 있음 = await 돌리기({ 덧: { 관문: '굽기전' }, 판: { ...가짜판(12), 직시청: 직시청판값() } });
  assert.equal(있음.부름.length, 없음.부름.length);
  있음.부름.forEach((b, i) => { if (b.opts.phase !== '준비') assert.equal(b.prompt, 없음.부름[i].prompt, `굽기 전 ${b.opts.label}`); });
  assert.ok(있음.결과, '기록 단계까지 돈다');
  assert.ok(!('직시청' in 있음.결과), '굽기 전 결과.json에 직시청이 없다');
  assert.deepEqual(있음.결과, 없음.결과);
  assert.deepEqual(있음.반환, 없음.반환);
  const 기록 = 있음.부름.find(b => b.opts.phase === '기록').prompt;
  assert.ok(!기록.includes('--직시청확인') && !기록.includes('「직시청」'), '굽기 전 보고 지시문에 직시청 확인 줄이 없다');
});

test('직시청 r1 GA1 — 검수자가 직시청 P0 · P1을 지적 · 빠짐에서 모두 빼면 그 컷 · 전체가 「그대로」가 아니라 「확인」으로 오르고, 반영하면 경고가 없다', async () => {
  const 판 = { ...가짜판(12), 직시청: { ...직시청판값(), findings: 직시청판값().findings.slice(0, 2), findingCount: 2, p0p1Count: 2 } };
  // 빼먹은 회차
  const 뺌 = await 돌리기({ 판 });
  const 판정 = Object.fromEntries(뺌.결과.컷별.map(c => [c.cut, c]));
  assert.equal(판정.C2.판정, '확인');
  assert.deepEqual(판정.C2.미확인직시청, ['W1', 'W2']);
  for (const c of 뺌.결과.컷별) { assert.notEqual(c.판정, '그대로', `${c.cut}는 전체 관찰 W2 때문에 「그대로」가 아니다`); assert.ok(c.미확인직시청.includes('W2')); }
  assert.ok(뺌.결과.빠짐.includes('직시청 P0·P1 미반영(확인 필요): W1 (C2 · P1 · walk_direction 3.50–4.25초)'));
  assert.ok(뺌.결과.빠짐.includes('직시청 P0·P1 미반영(확인 필요): W2 (전체 · P0 · av_sync 0.00–12.00초)'));
  assert.ok(뺌.반환.컷별.length === 12, '반환에 「확인」 컷이 모두 실린다');
  assert.equal(뺌.결과.모델확인.맞음, true, '모델 확인은 깨지 않는다');
  // 기각만 있고 빠짐에 id가 없으면 여전히 미반영
  const 기각만 = await 돌리기({ 판, 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C2', 'P1', '영상만', 'W1 뒷걸음')] : []), 반박답: () => ({ 답: '아님' }) });
  assert.equal(기각만.결과.지적[0].상태, '기각');
  assert.equal(기각만.결과.컷별.find(c => c.cut === 'C2').판정, '확인');
  assert.deepEqual(기각만.결과.컷별.find(c => c.cut === 'C2').미확인직시청, ['W1', 'W2']);
  // 반영한 회차 — C2 유지 지적(W1 id 명시) · 전체 확인 지적(W2 id 명시) — r2부터 그 컷 · 그 id가 함께 적혀야 반영이다
  const 훑기답 = l => (l.startsWith('컷 전수 1')
    ? [지적('C2', 'P1', '영상만', 'W1 수아가 뒷걸음친다'), { ...지적('전체', 'P0', '편집', '입 모양이 늦다'), 근거: ['직시청 W2 0.00–12.00초'] }]
    : []);
  const 반박답 = f => ({ 답: f.컷 === '전체' ? '모름' : '맞음' });
  const 반영 = await 돌리기({ 판, 훑기답, 반박답 });
  assert.deepEqual(반영.결과.지적.map(f => f.상태), ['유지', '확인']);
  assert.ok(반영.결과.컷별.every(c => !('미확인직시청' in c)), '반영되면 미확인직시청 칸이 없다');
  assert.ok(!반영.결과.빠짐.some(x => x.includes('미반영')), '반영되면 빠짐에 미반영 줄이 없다');
  assert.ok(!반영.로그.some(l => l.includes('반영되지 않았다')));
  assert.equal(반영.결과.컷별.find(c => c.cut === 'C2').판정, '영상만');
  // 빠짐에 W2 id를 남긴 전체 관찰은 미반영 줄을 겹쳐 적지 않지만, 지적으로 풀리지 않았으니 「그대로」로 통과하지 않는다(r2 GA2)
  const 빠짐에둠 = await 돌리기({ 판, 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C2', 'P1', '영상만', 'W1 뒷걸음')] : []), 반박답: () => ({ 답: '맞음' }), 비평덧: { 빠짐: ['W2 싱크는 정지 띠로 확인 못 함'] } });
  assert.ok(!빠짐에둠.결과.빠짐.some(x => x.includes('미반영')));
  assert.equal(빠짐에둠.결과.컷별.find(c => c.cut === 'C1').판정, '확인');
  assert.deepEqual(빠짐에둠.결과.컷별.find(c => c.cut === 'C1').미확인직시청, ['W2']);
});

test('직시청 r1 GA1 — 컷별표짓기는 미확인직시청이 비어 있으면 그 전과 같고, 있으면 「그대로」만 「확인」으로 올린다(더 높은 판정은 그대로)', () => {
  const { 컷별표짓기: 짓 } = 컷별표짓기();
  const 고칠곳 = ['시작 그림부터', '영상만', '편집', '확인'];
  const 기본 = { 컷목록: ['C1', 'C2', 'C3'], 지적: [{ id: 'F1', 컷: 'C3', 등급: 'P1', 상태: '유지', 고칠곳: '영상만' }], 다시결과: [], 고칠곳, 다시: false };
  assert.deepEqual(짓({ ...기본, 미확인직시청: {}, 전체미확인직시청: [] }), 짓(기본));
  const 올림 = 짓({ ...기본, 미확인직시청: { C1: ['W1'], C3: ['W3'] } });
  assert.deepEqual(올림.컷별.map(c => [c.cut, c.판정, c.미확인직시청]), [['C1', '확인', ['W1']], ['C2', '그대로', undefined], ['C3', '영상만', ['W3']]]);
  const 전체 = 짓({ ...기본, 전체미확인직시청: ['W2'] });
  assert.deepEqual(전체.컷별.map(c => c.판정), ['확인', '확인', '영상만']);
});

test('직시청 r1 GA3 — 마감 다시 검수의 고친 컷 관점에도 직시청 관찰을 붙이고, 미반영이면 그 컷을 「확인」으로 올린다', async () => {
  const 판 = { ...가짜판(3), 직시청: { ...직시청판값(), findings: [직시청판값().findings[0], { ...직시청판값().findings[0], id: 'W9', cutId: 'C9' }], findingCount: 2, p0p1Count: 2 } };
  const 덧 = { 다시: true, 컷: ['C2'], 앞결과: 'C:/편/검수/마감_0/결과.json' };
  const 뺌 = await 돌리기({ 판, 덧 });
  const 고친 = 뺌.부름.filter(b => b.opts.label.startsWith('고친 컷'));
  assert.ok(고친.length >= 1);
  assert.ok(고친.every(b => b.prompt.includes('W1 P1 walk_direction 3.50–4.25초 · 컷 C2')), '다시관점에 W1 관찰');
  assert.ok(고친.every(b => /네이티브 MP4 직시청 관찰/.test(b.prompt)));
  assert.equal(뺌.결과.컷별.find(c => c.cut === 'C2').판정, '확인');
  assert.deepEqual(뺌.결과.컷별.find(c => c.cut === 'C2').미확인직시청, ['W1']);
  assert.equal(뺌.결과.컷별.find(c => c.cut === 'C1').판정, '그대로', '다시 검수는 판에 없는 컷(C9)의 항목을 전체로 보지 않는다');
  assert.ok(!뺌.결과.빠짐.some(x => x.includes('W9')));
  // 직시청 없는 마감 다시 · 굽기 전 다시는 그 전과 같다
  const 없음 = await 돌리기({ 판: 가짜판(3), 덧 });
  assert.ok(없음.부름.filter(b => b.opts.label.startsWith('고친 컷')).every(b => !b.prompt.includes('직시청 관찰')));
  const 굽 = await 돌리기({ 판, 덧: { ...덧, 관문: '굽기전' } });
  const 굽없음 = await 돌리기({ 판: 가짜판(3), 덧: { ...덧, 관문: '굽기전' } });
  굽.부름.forEach((b, i) => { if (b.opts.phase !== '준비') assert.equal(b.prompt, 굽없음.부름[i].prompt, `굽기 전 다시 ${b.opts.label}`); });
  // 반영하면 「확인」으로 올리지 않는다
  const 반영 = await 돌리기({ 판, 덧, 훑기답: l => (l.startsWith('고친 컷') ? [{ ...지적('C2', 'P1', '영상만', 'W1 여전히 뒷걸음'), 상태: '새 문제' }] : []), 반박답: () => ({ 답: '맞음' }) });
  assert.equal(반영.결과.컷별.find(c => c.cut === 'C2').판정, '영상만');
  assert.ok(반영.결과.컷별.every(c => !('미확인직시청' in c)));
});

test('직시청 r1 GA4 — 직시청이 실린 마감 회차의 빠진 것 찾기 남은 지적 요약에 근거가 실리고, 없는 회차는 그 전과 같다', async () => {
  const 판값 = { ...직시청판값(), findings: [직시청판값().findings[0], { ...직시청판값().findings[0], id: 'W2', startSec: 5, endSec: 5.5 }], findingCount: 2, p0p1Count: 2 };
  const 훑기답 = l => (l.startsWith('컷 전수 1') ? [{ ...지적('C2', 'P1', '영상만', '뒷걸음'), 근거: ['직시청 W1 3.50–4.25초', 'C:/편/검수/마감_1/판/띠_C2.jpg'] }] : []);
  const 있음 = await 돌리기({ 판: { ...가짜판(12), 직시청: 판값 }, 훑기답, 반박답: () => ({ 답: '맞음' }) });
  const 빠진 = 있음.부름.find(b => b.opts.phase === '빠진 것').prompt;
  const 줄 = 빠진.split('\n').find(x => x.startsWith('- F1 C2 P1'));
  assert.equal(줄, '- F1 C2 P1 [유지] 뒷걸음 · 근거: ' + '직시청 W1 3.50–4.25초, C:/편/검수/마감_1/판/띠_C2.jpg'.slice(0, 80));
  assert.match(줄, /W1 3\.50–4\.25초/);
  const 없음 = await 돌리기({ 훑기답, 반박답: () => ({ 답: '맞음' }) });
  assert.ok(없음.부름.find(b => b.opts.phase === '빠진 것').prompt.includes('\n- F1 C2 P1 [유지] 뒷걸음\n'), '직시청 없는 회차는 근거를 붙이지 않는다');
});

test('직시청 r1 GA6 — 보고 지시문의 대조 명령은 공백 든 출력 경로도 큰따옴표로 감싼다', async () => {
  const 출력 = 'C:/내 편/검수/마감 1';
  const { 부름 } = await 돌리기({ 판: { ...가짜판(12), 직시청: 직시청판값() }, 덧: { 출력, 판폴더: `${출력}/판` } });
  const 기록 = 부름.find(b => b.opts.phase === '기록').prompt;
  assert.ok(기록.includes(`「node tools/영상관문대조.js "${출력}/결과.json" --직시청확인」`));
});

// ── r2 교차 검수(video-workflow-2-3-4-gate-20261217-r2) — 직시청 id별 · 컷별 엄격 대조 · 다시결과 · 빠짐 중복 · 프로토타입 키 ──
const 직시청r2판 = findings => ({ ...가짜판(12), 직시청: { ...직시청판값(), findings, findingCount: findings.length, p0p1Count: findings.filter(f => f.severity !== 'P2').length } });
const W = (id, cutId, startSec, severity = 'P1') => ({ id, cutId, category: 'walk_direction', severity, startSec, endSec: startSec + 0.5, observedEvidence: `${id} 뒷걸음` });

test('직시청 r2 GA4 · A1 — 같은 컷 C2의 W1 · W2 가운데 지적에 W1만 적히면 W2만 미반영으로 남고, 둘 다 적히면 미반영이 없다', async () => {
  const 판 = 직시청r2판([W('W1', 'C2', 1), W('W2', 'C2', 5)]);
  const 하나 = await 돌리기({ 판, 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C2', 'P1', '영상만', 'W1 뒷걸음')] : []), 반박답: () => ({ 답: '맞음' }) });
  const C2 = 하나.결과.컷별.find(c => c.cut === 'C2');
  assert.equal(C2.판정, '영상만');
  assert.deepEqual(C2.미확인직시청, ['W2']);
  assert.deepEqual(하나.결과.빠짐.filter(x => x.includes('미반영')), ['직시청 P0·P1 미반영(확인 필요): W2 (C2 · P1 · walk_direction 5.00–5.50초)']);
  // W10은 W1과 섞이지 않는다
  const 열 = await 돌리기({ 판: 직시청r2판([W('W1', 'C2', 1)]), 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C2', 'P1', '영상만', 'W10 뒷걸음')] : []), 반박답: () => ({ 답: '맞음' }) });
  assert.deepEqual(열.결과.컷별.find(c => c.cut === 'C2').미확인직시청, ['W1']);
  const 둘 = await 돌리기({ 판, 훑기답: l => (l.startsWith('컷 전수 1') ? [{ ...지적('C2', 'P1', '영상만', 'W1 뒷걸음'), 근거: ['직시청 W2 5.00–5.50초'] }] : []), 반박답: () => ({ 답: '맞음' }) });
  assert.ok(둘.결과.컷별.every(c => !('미확인직시청' in c)));
  assert.ok(!둘.결과.빠짐.some(x => x.includes('미반영')));
});

test('직시청 r2 A4 — id 없는 「전체」 지적 하나로는 컷 항목 · 전체 항목 어느 것도 반영되지 않는다', async () => {
  const 판 = 직시청r2판([W('W1', 'C2', 1), W('W2', '', 0, 'P0')]);
  const r = await 돌리기({ 판, 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('전체', 'P1', '편집', '전반적으로 어색')] : []), 반박답: () => ({ 답: '모름' }) });
  assert.equal(r.결과.지적[0].상태, '확인');
  assert.deepEqual(r.결과.컷별.find(c => c.cut === 'C2').미확인직시청, ['W1', 'W2']);
  assert.deepEqual(r.결과.컷별.find(c => c.cut === 'C1').미확인직시청, ['W2']);
  assert.equal(r.결과.빠짐.filter(x => x.includes('미반영')).length, 2);
});

test('직시청 r2 A2 · GA1 → r3 GA2 — 컷 분리는 master 공식 규칙(쉼표 · 공백)만 쓴다: 붙여 쓴 가운뎃점(C1·C2)은 어느 컷에도 걸리지 않아 직시청 W1이 fail-closed로 막히고, 쉼표(C1, C2)는 두 컷 모두에 걸린다', async () => {
  // 직시청 없는 컷별표짓기 단독 — master와 같이 가운뎃점은 나누지 않는다(기존 회차 무변경)
  const { 컷별표짓기: 짓 } = 컷별표짓기();
  const 표 = 짓({ 컷목록: ['C1', 'C2'], 지적: [{ id: 'F1', 컷: 'C1·C2', 등급: 'P1', 상태: '유지', 고칠곳: '영상만' }], 다시결과: [], 고칠곳: ['시작 그림부터', '영상만', '편집', '확인'], 다시: false });
  assert.deepEqual(표.컷별.map(c => c.판정), ['그대로', '그대로']);
  const 판 = 직시청r2판([W('W1', 'C2', 1)]);
  // 직시청 회차의 가운뎃점 — 컷별 표 · 반영 대조 둘 다 C2에 걸지 않아 C2가 「확인」으로 막힌다
  const 점 = await 돌리기({ 판, 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C1·C2', 'P1', '영상만', 'W1 뒷걸음')] : []), 반박답: () => ({ 답: '맞음' }) });
  const 점C2 = 점.결과.컷별.find(c => c.cut === 'C2');
  assert.equal(점C2.판정, '확인');
  assert.deepEqual(점C2.미확인직시청, ['W1']);
  // 공식 쉼표 표기 — 두 컷 모두 영상만이고 C2 항목이 풀린다
  const 쉼표 = await 돌리기({ 판, 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C1, C2', 'P1', '영상만', 'W1 뒷걸음')] : []), 반박답: () => ({ 답: '맞음' }) });
  const 판정 = Object.fromEntries(쉼표.결과.컷별.map(c => [c.cut, c]));
  assert.equal(판정.C1.판정, '영상만');
  assert.equal(판정.C2.판정, '영상만');
  assert.deepEqual(판정.C2.유지, ['F1']);
  assert.ok(!('미확인직시청' in 판정.C2));
  // 이웃 컷 C1 단독 지적의 W1은 C2 항목을 풀지 않는다
  const 이웃 = await 돌리기({ 판, 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C1', 'P1', '영상만', 'W1 뒷걸음')] : []), 반박답: () => ({ 답: '맞음' }) });
  const C2 = 이웃.결과.컷별.find(c => c.cut === 'C2');
  assert.equal(C2.판정, '확인');
  assert.deepEqual(C2.미확인직시청, ['W1']);
});

test('직시청 r2 GA2 — 지적 없는 C2의 W1이 빠짐에 이미 적혀 있으면 「확인」으로 올리되 미반영 줄을 겹쳐 적지 않는다', async () => {
  const r = await 돌리기({ 판: 직시청r2판([W('W1', 'C2', 1)]), 비평덧: { 빠짐: ['W1 정지 띠로 확인 못 함'] } });
  const C2 = r.결과.컷별.find(c => c.cut === 'C2');
  assert.equal(C2.판정, '확인');
  assert.deepEqual(C2.미확인직시청, ['W1']);
  assert.ok(r.결과.빠짐.includes('빠진 것 찾기: W1 정지 띠로 확인 못 함'));
  assert.ok(!r.결과.빠짐.some(x => x.includes('미반영')), '중복 미반영 줄이 없다');
});

test('직시청 r2 GA3 — 컷 이름이 프로토타입 키(constructor)여도 컷별표짓기 · 워크플로가 TypeError 없이 돈다', async () => {
  const { 컷별표짓기: 짓 } = 컷별표짓기();
  const 고칠곳 = ['시작 그림부터', '영상만', '편집', '확인'];
  const 표 = 짓({ 컷목록: ['constructor', '__proto__'], 지적: [], 다시결과: [], 고칠곳, 다시: false });
  assert.deepEqual(표.컷별.map(c => [c.cut, c.판정, c.미확인직시청]), [['constructor', '그대로', undefined], ['__proto__', '그대로', undefined]]);
  const 기본값 = 짓({ 컷목록: ['constructor'], 지적: [], 다시결과: [], 고칠곳, 다시: false, 미확인직시청: {} });
  assert.equal(기본값.컷별[0].판정, '그대로');
  const 판 = 가짜판(2);
  판.컷[1].cut = 'constructor';
  판.직시청 = { ...직시청판값(), findings: [W('W1', 'constructor', 1)], findingCount: 1, p0p1Count: 1 };
  const r = await 돌리기({ 판 });
  const c = r.결과.컷별.find(x => x.cut === 'constructor');
  assert.equal(c.판정, '확인');
  assert.deepEqual(c.미확인직시청, ['W1']);
});

test('직시청 r2 A3 — 마감 다시 검수에서 「그대로」인 무거운 지난 지적(다시결과)에 W1이 적히면 반영이고, 「고쳐짐」 · P2뿐이면 미반영이다', async () => {
  const 판 = { ...가짜판(3), 직시청: { ...직시청판값(), findings: [W('W1', 'C2', 1)], findingCount: 1, p0p1Count: 1 } };
  const 덧 = { 다시: true, 컷: ['C2'], 앞결과: 'C:/편/검수/마감_0/결과.json' };
  const 지난 = (상태, 등급) => l => (l.startsWith('고친 컷') ? [{ ...지적('C2', 등급, '영상만', 'W1 동일 결함 유지'), 지난: 'F3', 상태 }] : []);
  const 그대로 = await 돌리기({ 판, 덧, 훑기답: 지난('그대로', 'P1') });
  assert.equal(그대로.결과.지적.length, 0, '새 지적은 없다');
  const C2 = 그대로.결과.컷별.find(c => c.cut === 'C2');
  assert.equal(C2.판정, '영상만');
  assert.ok(!('미확인직시청' in C2));
  assert.ok(!그대로.결과.빠짐.some(x => x.includes('미반영')));
  for (const [상태, 등급] of [['고쳐짐', 'P1'], ['그대로', 'P2']]) {
    const r = await 돌리기({ 판, 덧, 훑기답: 지난(상태, 등급) });
    const c = r.결과.컷별.find(x => x.cut === 'C2');
    assert.equal(c.판정, '확인', `${상태} ${등급}`);
    assert.deepEqual(c.미확인직시청, ['W1'], `${상태} ${등급}`);
    assert.ok(r.결과.빠짐.some(x => x.startsWith('직시청 P0·P1 미반영(확인 필요): W1')), `${상태} ${등급}`);
  }
});

// ── r3 교차 검수 + Fable 5.2 설계 검토(video-workflow-2-3-4-gate-20261217-r3) — 전체 관찰의 컷 지적 반영 · 유효 고칠곳 ──
test('직시청 r3 GA1 · GA3 · GA4 — 전체 관찰 W2는 판 안 유효 컷 지적(유지 · 확인 · 다시결과 그대로)에 id가 적히면 반영이고, 판 밖 유령 컷이면 미반영이다', async () => {
  const 판 = { ...가짜판(3), 직시청: { ...직시청판값(), findings: [W('W2', '', 0, 'P1')], findingCount: 1, p0p1Count: 1 } };
  const 이웃그대로 = (r, 경로) => {
    for (const cut of ['C1', 'C3']) assert.equal(r.결과.컷별.find(c => c.cut === cut).판정, '그대로', `${경로} ${cut}`);
    assert.ok(r.결과.컷별.every(c => !('미확인직시청' in c)), 경로);
    assert.ok(!r.결과.빠짐.some(x => x.includes('미반영')), 경로);
  };
  // 1) 첫 관문 · 유지
  const 유지 = await 돌리기({ 판, 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C2', 'P1', '영상만', 'W2 싱크 지연')] : []), 반박답: () => ({ 답: '맞음' }) });
  const 유C2 = 유지.결과.컷별.find(c => c.cut === 'C2');
  assert.equal(유C2.판정, '영상만');
  assert.deepEqual(유C2.유지, ['F1']);
  이웃그대로(유지, '유지');
  // 2) 첫 관문 · 확인
  const 확인 = await 돌리기({ 판, 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C2', 'P1', '확인', 'W2 확인 필요')] : []), 반박답: () => ({ 답: '모름' }) });
  assert.equal(확인.결과.지적[0].상태, '확인');
  const 확C2 = 확인.결과.컷별.find(c => c.cut === 'C2');
  assert.equal(확C2.판정, '확인');
  assert.deepEqual(확C2.확인, ['F1']);
  이웃그대로(확인, '확인');
  // 3) 마감 다시 검수 · 다시결과 「그대로」 P1
  const 덧 = { 다시: true, 컷: ['C2'], 앞결과: 'C:/편/검수/마감_0/결과.json' };
  const 다시 = await 돌리기({ 판, 덧, 훑기답: l => (l.startsWith('고친 컷') ? [{ ...지적('C2', 'P1', '편집', 'W2 싱크 지연'), 지난: 'F3', 상태: '그대로' }] : []) });
  const 다C2 = 다시.결과.컷별.find(c => c.cut === 'C2');
  assert.equal(다C2.판정, '편집');
  assert.deepEqual(다C2.유지, ['지난 F3']);
  이웃그대로(다시, '다시');
  // 4) 판 밖 유령 컷 C99 — 어느 컷에도 걸리지 않아 미반영으로 모든 컷이 막힌다
  const 유령 = await 돌리기({ 판, 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C99', 'P1', '영상만', 'W2 싱크 지연')] : []), 반박답: () => ({ 답: '맞음' }) });
  for (const c of 유령.결과.컷별) {
    assert.equal(c.판정, '확인', c.cut);
    assert.deepEqual(c.미확인직시청, ['W2'], c.cut);
  }
  assert.ok(유령.결과.빠짐.some(x => x.startsWith('직시청 P0·P1 미반영(확인 필요): W2')));
});

test('직시청 r3 Fable 보완 1 — 고칠곳이 비었거나 목록 밖인 유지 · 다시결과 지적은 반영으로 인정하지 않아 그 컷이 「확인」으로 막힌다', async () => {
  // 1) 마감 다시 검수 · 다시결과 「그대로」 P1인데 고칠곳이 비었거나 「없음」
  const 판2 = { ...가짜판(3), 직시청: { ...직시청판값(), findings: [W('W2', 'C2', 1)], findingCount: 1, p0p1Count: 1 } };
  const 덧 = { 다시: true, 컷: ['C2'], 앞결과: 'C:/편/검수/마감_0/결과.json' };
  for (const 값 of ['', '없음']) {
    const r = await 돌리기({ 판: 판2, 덧, 훑기답: l => (l.startsWith('고친 컷') ? [{ ...지적('C2', 'P1', 값, 'W2 동일 결함 유지'), 지난: 'F3', 상태: '그대로' }] : []) });
    const c = r.결과.컷별.find(x => x.cut === 'C2');
    assert.equal(c.판정, '확인', `고칠곳 「${값}」`);
    assert.deepEqual(c.미확인직시청, ['W2'], `고칠곳 「${값}」`);
  }
  // 2) 첫 관문 · 유지인데 고칠곳이 목록 밖
  const 판1 = { ...가짜판(3), 직시청: { ...직시청판값(), findings: [W('W1', 'C2', 1)], findingCount: 1, p0p1Count: 1 } };
  const r = await 돌리기({ 판: 판1, 훑기답: l => (l.startsWith('컷 전수 1') ? [지적('C2', 'P1', '목록밖', 'W1 뒷걸음')] : []), 반박답: () => ({ 답: '맞음' }) });
  assert.equal(r.결과.지적[0].상태, '유지');
  const c = r.결과.컷별.find(x => x.cut === 'C2');
  assert.equal(c.판정, '확인');
  assert.deepEqual(c.미확인직시청, ['W1']);
});
