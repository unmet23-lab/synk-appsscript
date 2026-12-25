// 트랙 3B: 생성형 AI 과소비 나머지 6곳(#7~#12)의 L0 결정론 · L1 판단모델 교체.
//   node --test tests/판단모델_배치3B_교체.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AI재기 = require('../tools/사이트방문/AI재기.js');
const 현지어 = require('../tools/현지어대조.js');
const 선검사 = require('../tools/lib/현지어선검사.js');
const 뜻검사 = require('../tools/뜻검사.js');
const 뜻복구 = require('../tools/나라판본뜻복구.js');
const 관문 = require('../tools/lib/오디오청취관문.js');
const 대표 = await import(pathToFileURL(path.join(REPO, 'tools', '대표노트채점.mjs')).href);
const { judgeLine, jamo: jsJamo } = await import(pathToFileURL(path.join(REPO, 'tools', 'lib', '드라마판정.mjs')).href);

const 없는파일 = path.join(os.tmpdir(), 'synk-3b-없는-키.txt');
const 무료만 = Object.freeze({ SYNK_ENABLE_GEMINI_DECISION: '1', SYNK_GEMINI_FREE_API_KEY: 'test-key-gemini', SUBQ_API_KEY: 'test-key-subq', SYNK_SNAP_PROMOTION_EXPIRES_KST: '2099-12-31', GEMINI_KEY_PATH_FREE: 없는파일 });
const 유료비학습 = Object.freeze({ SYNK_SNAP_PAID_API_KEY: 'test-key-paid', SYNK_SNAP_NO_TRAINING_VERIFIED: '1', SYNK_SNAP_PAID_VERIFIED: '1', GEMINI_KEY_PATH_FREE: 없는파일 });
const 빈환경 = Object.freeze({ GEMINI_KEY_PATH_FREE: 없는파일 });

function 기록하는판단(답) {
  const 부름 = [];
  const fn = async (input) => { 부름.push(input); return typeof 답 === 'function' ? 답(input) : 답; };
  return { fn, 부름 };
}

// ---------------------------------------------------------------- #7 AI재기 정적 문항 TTL

test('#7 회차재기: 이전결과 없이 부르면 예전처럼 모든 질문을 묻고, 판정에 글해시 · 잰시각이 붙는다', async () => {
  const 질문들 = [{ id: 'K01', 묶음: 'PULSE', 글: '질문 하나', 정적: true }, { id: 'B01', 묶음: '브랜드', 글: '브랜드 질문' }];
  let 부름 = 0;
  const 긴답 = { 답: `${'답'.repeat(100)} synk`, 인용주소: ['https://synk.im/'], 검색주소: [] };
  const r = await AI재기.회차재기({ 날: '2026-12-05', 질문들, 쉬기: async () => {}, 현재시각: Date.parse('2026-12-05T00:00:00Z'), 묻기: { Claude: async () => { 부름 += 1; return 긴답; } } });
  assert.equal(부름, 2);
  const c = r.서비스[0];
  assert.equal(c.재사용, undefined, '이전결과가 없으면 재사용 칸을 붙이지 않는다');
  assert.deepEqual([c.답받음, c.언급, c.브랜드인용], [1, 1, 1]);
  assert.equal(c.판정들[0].글해시, AI재기.글해시('질문 하나'));
  assert.equal(c.판정들[0].잰시각, '2026-12-05T00:00:00.000Z');
});

test('#7 회차재기: 정적 문항은 TTL 안 · 같은 글 · 답받음일 때만 직전 판정을 재사용하고 API를 다시 부르지 않는다', async () => {
  const 질문들 = [
    { id: 'K01', 묶음: 'PULSE', 글: '정적 질문', 정적: true },
    { id: 'K02', 묶음: 'PULSE', 글: '변동 없음 질문', 변동없음: true },
    { id: 'K03', 묶음: 'PULSE', 글: '매번 묻는 질문' },
    { id: 'K04', 묶음: 'PULSE', 글: '글이 바뀐 정적 질문 v2', 정적: true },
    { id: 'K05', 묶음: 'PULSE', 글: '앞에서 답없음이던 정적 질문', 정적: true },
  ];
  const 앞시각 = Date.parse('2026-12-05T00:00:00Z');
  const 판 = (id, 글, 답없음 = false) => ({ 질문: id, 브랜드: false, 답없음, 언급: !답없음, 인용: false, 검색에걸림: false, 출처수: 1, 글해시: AI재기.글해시(글), 묶음: 'PULSE', 잰시각: new Date(앞시각).toISOString() });
  const 이전결과 = { 날: '2026-12-05', 서비스: [{ 이름: 'Claude', 판정들: [판('K01', '정적 질문'), 판('K02', '변동 없음 질문'), 판('K03', '매번 묻는 질문'), 판('K04', '글이 바뀐 정적 질문 v1'), 판('K05', '앞에서 답없음이던 정적 질문', true)] }] };
  const 물음 = [];
  const 묻기 = { Claude: async (q) => { 물음.push(q.id); return { 답: '짧음', 인용주소: [], 검색주소: [] }; } };
  const r = await AI재기.회차재기({ 날: '2026-12-10', 질문들, 묻기, 쉬기: async () => {}, 이전결과, 현재시각: 앞시각 + 5 * 864e5 });
  assert.deepEqual(물음, ['K03', 'K04', 'K05'], '정적 · 변동없음 문항만 건너뛴다');
  const c = r.서비스[0];
  assert.equal(c.재사용, 2);
  assert.deepEqual(c.판정들.filter((p) => p.재사용).map((p) => p.질문), ['K01', 'K02']);
  assert.equal(c.언급, 2, '이월한 판정도 셈에 들어간다');
  // TTL이 지나면 다시 묻는다
  물음.length = 0;
  await AI재기.회차재기({ 날: '2026-12-13', 질문들, 묻기, 쉬기: async () => {}, 이전결과, 현재시각: 앞시각 + 7 * 864e5 });
  assert.deepEqual(물음, ['K01', 'K02', 'K03', 'K04', 'K05']);
  // 정적문항스킵: true(기본)여도 표시 없는 문항은 이월하지 않고, false면 이월을 모두 끈다. 다른 서비스 이름의 판정은 쓰지 않는다
  물음.length = 0;
  await AI재기.회차재기({ 날: '2026-12-06', 질문들, 묻기, 쉬기: async () => {}, 이전결과, 현재시각: 앞시각 + 864e5, 정적문항스킵: true });
  assert.deepEqual(물음, ['K03', 'K04', 'K05']);
  물음.length = 0;
  await AI재기.회차재기({ 날: '2026-12-06', 질문들, 묻기, 쉬기: async () => {}, 이전결과, 현재시각: 앞시각 + 864e5, 정적문항스킵: false });
  assert.deepEqual(물음, ['K01', 'K02', 'K03', 'K04', 'K05']);
  물음.length = 0;
  await AI재기.회차재기({ 날: '2026-12-06', 질문들, 묻기: { Gemini: 묻기.Claude }, 쉬기: async () => {}, 이전결과, 현재시각: 앞시각 + 864e5, 정적문항스킵: true });
  assert.equal(물음.length, 5);
});

// ---------------------------------------------------------------- #8 현지어 · 몽골어 L0 · L1

test('#8 L0줄검사: 정상 현지어 문장은 막지 않는다', () => {
  const 정상 = [
    ['2027년 TOPIK 시험은 4월에 있어요.', '2027 оны TOPIK шалгалт 4-р сард болно.', 'mn'],
    ['합격률이 40% 올랐어요.', '合格率が40%上がりました。', 'ja'],
    ['2027년에 만나요!', 'พบกันในปี 2570 นะ!', 'th'],
    ['고마워요', 'Thank you', 'en'],
    ['안녕', 'Xin chào', 'vi'],
    ['감사합니다', 'شكرا', 'ar'],
    ['감사합니다', 'Спасибо', 'ru'],
    ['', 'Сайн байна уу', 'mn'],
    ['영상 100개를 만들었어요', 'Чи 100 видео хийсэн', '몽골어'],
    ['그 표현은 써도 돼요', 'Có thể dùng cách nói đó', 'vi-VN'],
  ];
  for (const [원, 옮김, 코드] of 정상) assert.deepEqual(현지어.L0줄검사(원, 옮김, 코드), { 통과: true, 사유: [] }, 옮김);
  // 모르는 언어 코드는 문자 체계를 보지 않는다
  assert.equal(현지어.L0줄검사('안녕하세요', '你好', 'xx').통과, true);
});

test('#8 L0줄검사: 빈 번역 · 제어문자 · 미치환 템플릿 · 핵심 숫자 누락 · 문자 체계 0자 · 길이 극단을 잡는다', () => {
  const 사유 = (...a) => 현지어.L0줄검사(...a).사유.join(' | ');
  assert.equal(현지어.L0줄검사('안녕하세요', '   ', 'mn').통과, false);
  assert.match(사유('안녕하세요', 'Сайн\u0007 байна уу', 'mn'), /제어문자/);
  assert.match(사유('{{이름}}님 안녕', '{{name}} сайн уу', 'mn'), /미치환/);
  assert.match(사유('2027년 4월 시험', '4-р сарын шалгалт', 'mn'), /핵심 숫자 누락\(2027\)/);
  assert.match(사유('합격률 40% 상승', 'Tỷ lệ đỗ tăng', 'vi'), /핵심 숫자 누락\(40\)/);
  assert.match(사유('잘 지냈어요?', 'How are you?', 'mn'), /문자 0자/);
  assert.match(사유('잘 지냈어요?', 'Сайн уу', 'ja'), /문자 0자/);
  assert.match(사유('잘 지냈어요?', 'Hello', 'th'), /문자 0자/);
  assert.match(사유('잘 지냈어요?', 'Привет', 'en'), /문자 0자/);
  assert.match(사유('오늘은 정말 좋은 날이에요', 'Ok', 'en'), /길이 극단/);
  assert.match(사유('오늘은 정말 좋은 날이에요', 'Yes '.repeat(30), 'en'), /길이 극단/);
  assert.equal(현지어.L0줄검사('네, 좋아요', 'Yes '.repeat(30), 'en').통과, true, '원문이 10자 아래면 길이를 보지 않는다');
});

test('#8 L1문법선필터: L0을 지난 줄만 score로 묻고, 확신 줄과 System 2 줄을 가르며, 원문은 보내지 않는다', async () => {
  const 줄들 = [
    { id: '1', 원문: '안녕하세요', 글: 'Сайн байна уу' },
    { id: '2', 원문: '감사합니다', 글: 'Баярлалаа' },
    { id: '3', 원문: '2027년에 봐요', 글: 'Дараа уулзъя' },
  ];
  const 판 = 기록하는판단({ ok: true, answers: { l0: { score: 3 }, l1: { score: 1 } } });
  const r = await 현지어.L1문법선필터(줄들, { 언어코드: 'mn', decide: 판.fn, env: 무료만 });
  assert.equal(판.부름.length, 1);
  const 보냄 = JSON.stringify(판.부름[0].questions);
  assert.ok(!보냄.includes('안녕하세요') && !보냄.includes('감사합니다'), '한국어 원문은 싣지 않는다');
  assert.equal(판.부름[0].dataClass, 'public_non_pii');
  assert.deepEqual(판.부름[0].questions.l0.criteria, ['파손/오역', '어색함', '대체로 자연스러움', '매우 자연스러움']);
  assert.deepEqual([r.ok, r.확신.map((z) => z.id), r.System2.map((z) => z.id).sort(), r.L0불합격.map((x) => x.줄.id)], [true, ['1'], ['2', '3'], ['3']]);
  assert.deepEqual(r.점수, { 1: 3, 2: 1 });
  // 판단모델이 없으면 전 줄을 System 2로
  const 빈 = await 현지어.L1문법선필터(줄들, { 언어코드: 'mn', decide: 판.fn, env: 빈환경 });
  assert.deepEqual([빈.ok, 빈.fallback, 빈.reason, 빈.System2.length, 빈.확신.length], [false, true, 'no_provider_configured', 3, 0]);
  assert.equal(판.부름.length, 1);
});

test('#8 몽골어대조: L0몽골어선검사 · L1몽골어문법필터를 내보내고, CLI는 SYNK_ENABLE_L1_LOCALCHECK=1일 때 L0 파손이면 LLM 없이 막는다(2)', async (t) => {
  const 몽골어 = require('../tools/몽골어대조.js');
  assert.equal(몽골어.L0몽골어선검사('안녕하세요', 'Сайн байна уу').통과, true);
  assert.match(몽골어.L0몽골어선검사('2027년 시험', 'Hello exam').사유.join(' '), /문자 0자.*핵심 숫자 누락|핵심 숫자 누락/);
  assert.equal(몽골어.L0몽골어선검사('', '').통과, false);
  const 판 = 기록하는판단({ ok: true, answers: { l0: { score: 2.7 } } });
  const r = await 몽골어.L1몽골어문법필터('안녕하세요', 'Сайн байна уу', { decide: 판.fn, env: 무료만 });
  assert.deepEqual([r.ok, r.확신, r.score, r.L0.통과], [true, true, 2.7, true]);

  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3b-mn-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 장부 = path.join(방, '장부.jsonl');
  // r3 GB11: 명백한 기계 파손(미치환 {{…}})만 LLM 없이 멈춘다.
  const 돌림 = spawnSync(process.execPath, [path.join(REPO, 'tools', '몽골어대조.js'), '{{이름}}님 4월 시험', '{{name}} 4-р сарын шалгалт'], {
    encoding: 'utf8', env: { ...process.env, SYNK_ENABLE_L1_LOCALCHECK: '1', SYNK_MN_LEDGER: 장부, GEMINI_KEY_PATH_FREE: 없는파일, SYNK_DECISION_MODEL: 'off' }, timeout: 60000,
  });
  assert.equal(돌림.status, 2, 돌림.stderr);
  assert.match(돌림.stdout, /L0 기계 파손: 미치환 템플릿 변수/);
  const 줄 = JSON.parse(fs.readFileSync(장부, 'utf8').trim());
  assert.deepEqual([줄.통과, 줄.칸], [false, { 뜻: null, 철자: 1, 오해: null, 말맛: null }]);
});

// ---------------------------------------------------------------- #9 퀴즈 보기 L1 choice

function 퀴즈재료(방) {
  const 글 = { 꼴: '판본글/1', 줄: [
    { id: 'k1', 칸: '한국어', 글: '배고파', 원문: '배고파' },
    { id: 'o1', 칸: '뜻', 글: 'I am hungry', 원문: '배고파' },
    { id: 'o2', 칸: '오답', 글: 'I am sleepy', 원문: '졸려' },
    { id: 'o3', 칸: '오답', 글: 'I am angry', 원문: '화나' },
  ] };
  const 글파일 = path.join(방, '글.json');
  fs.writeFileSync(글파일, JSON.stringify(글));
  return { 글: 글파일, 줄: 글.줄.map((z, i) => ({ 번호: i + 1, id: z.id, 칸: z.칸 })),
    퀴즈: [{ 문제: 1, 보기: [2, 3, 4], 보기id: ['o1', 'o2', 'o3'], 정답: 1, 정답원문: '배고파' }, { 문제: 2, 보기: [3, 2], 보기id: ['o2', 'o1'], 정답: 2 }] };
}

test('#9 L1퀴즈보기판정: 퀴즈를 한 번의 choice 묶음으로 풀고 정답과 견주며, 한국어 원문은 보내지 않는다', async (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3b-quiz-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 재료 = 퀴즈재료(방);
  const 판 = 기록하는판단({ ok: true, answers: { q1: { choice: 'A', confidence: 0.9 }, q2: { choice: 'A', confidence: 0.6 } } });
  const r = await 뜻검사.L1퀴즈보기판정(재료, { decide: 판.fn, env: 무료만 });
  assert.equal(판.부름.length, 1, '단일 배치 호출');
  const 보냄 = 판.부름[0];
  assert.equal(보냄.dataClass, 'public_non_pii');
  assert.deepEqual(보냄.questions.q1.criteria, { A: 'I am hungry', B: 'I am sleepy', C: 'I am angry' });
  assert.ok(!JSON.stringify(보냄).includes('배고파'), '한국어 글 · 원문 · 정답 원문은 싣지 않는다');
  assert.deepEqual(r, { ok: true, fallback: false, provider: 'snap', items: [
    { 문제: 1, 고른보기: 1, 정답: 1, 일치: true, confidence: 0.9 },
    { 문제: 2, 고른보기: 1, 정답: 2, 일치: false, confidence: 0.6 },
  ] });
  // 미가용 · 퀴즈 없음은 fallback
  assert.deepEqual(await 뜻검사.L1퀴즈보기판정(재료, { decide: 판.fn, env: 빈환경 }), { ok: false, fallback: true, reason: 'no_provider_configured' });
  assert.equal((await 뜻검사.L1퀴즈보기판정({ 퀴즈: [] }, { decide: 판.fn, env: 무료만 })).reason, 'no_quiz');
  assert.equal(판.부름.length, 1);
});

test('#9 한국어 원문이나 게시글이 보기로 섞이면 사전 판정에 보내지 않는다', async (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-quiz-omit-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 재료 = 퀴즈재료(방);
  const 판 = 기록하는판단({});
  for (const id of ['k1', '게시글.1']) {
    재료.줄.push({ id: '게시글.1', 글: '미공개 글' });
    재료.퀴즈[0].보기id[0] = id;
    const r = await 뜻검사.L1퀴즈보기판정(재료, { decide: 판.fn, env: 무료만 });
    assert.equal(r.reason, 'quiz_option_text_missing');
  }
  assert.equal(판.부름.length, 0);
});

test('#9 뜻복구는 새 시험 첫 회만 보조 판정을 시도하고 실패해도 독립 시험관으로 이어간다', async t => {
  const { sha256 } = require('../tools/lib/판본글.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-meaning-precheck-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const 편폴더 = path.join(root, 'docs', '마케팅', 'LAB_시험'), folder = path.join(root, 'exam');
  fs.mkdirSync(편폴더, { recursive: true });
  fs.mkdirSync(folder);
  const q = path.join(folder, '질문.md'), m = 퀴즈재료(편폴더);
  fs.writeFileSync(q, '문제');
  fs.writeFileSync(path.join(folder, '재료.json'), JSON.stringify({
    ...m, 편: 'LAB_시험', 판본: 'EN', 만든곳: root, 편폴더, 지문: sha256(m.글), 시험관: ['gpt'], 시험지: { 질문지문: sha256(q) },
  }));
  const 판 = 기록하는판단(() => { throw Error('응답 없음'); });
  for (const only of ['gpt', null, null]) {
    let checks = 0;
    const check = () => { if (++checks === 2) throw Error('독립 시험관 진입'); };
    await assert.rejects(뜻복구.examine(root, folder, {}, only, check, folder, { decide: 판.fn, env: 무료만 }), /독립 시험관 진입/);
    assert.equal(판.부름.length, only ? 0 : 1);
  }
});

test('#9 l1QuizPrecheck: 재료.json의 퀴즈를 미리 풀어 어긋난 문제를 의심으로 돌리고, 퀴즈가 없으면 건너뛴다', async (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3b-pre-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  fs.writeFileSync(path.join(방, '재료.json'), JSON.stringify(퀴즈재료(방)));
  const 판 = 기록하는판단({ ok: true, answers: { q1: { choice: 'B' }, q2: { choice: 'B' } } });
  const r = await 뜻복구.l1QuizPrecheck(방, { decide: 판.fn, env: 무료만 });
  assert.deepEqual([r.ok, r.의심], [true, [1]]);
  fs.writeFileSync(path.join(방, '재료.json'), JSON.stringify({ 퀴즈: [] }));
  assert.deepEqual(await 뜻복구.l1QuizPrecheck(방, { decide: 판.fn, env: 무료만 }), { ok: true, skipped: true, items: [], 의심: [] });
  assert.equal((await 뜻복구.l1QuizPrecheck(path.join(방, '없음'))).reason, 'material_unreadable');
});

// ---------------------------------------------------------------- #10 오디오 L0 음향 신호 · LLM 귀 기본 OFF

function 가짜spawn(답) {
  const 부름 = [];
  const fn = (bin, args) => { 부름.push({ bin, args }); return typeof 답 === 'function' ? 답(bin, args) : 답; };
  return { fn, 부름 };
}

test('#10 resolveMediaGateBin: SYNK_MEDIA_GATE_BIN이 먼저, 없으면 설치 자리', () => {
  assert.equal(관문.resolveMediaGateBin({ SYNK_MEDIA_GATE_BIN: 'x/gate.exe' }), path.resolve('x/gate.exe'));
  if (process.platform === 'win32') assert.equal(관문.resolveMediaGateBin({ LOCALAPPDATA: 'C:\\L' }), path.join('C:\\L', 'SYNK', 'media-gate-rs', 'synk-media-gate.exe'));
  else assert.equal(관문.resolveMediaGateBin({ XDG_DATA_HOME: '/d' }), path.join('/d', 'synk', 'media-gate-rs', 'synk-media-gate'));
});

test('#10 L0음향신호판정: vo는 voice-check, video는 audio-rms로 재고 무음 · 엉킴이면 불합격', () => {
  const vo = { mode: 'vo', files: [{ id: 'a1', path: '/v/a1.wav', rel: 'vo/a1.wav' }, { id: 'b1', path: '/v/b1.wav', rel: 'vo/b1.wav' }] };
  const 정상 = 가짜spawn({ status: 0, stdout: JSON.stringify([
    { 파일: '/v/a1.wav', 프레임: 60, 엉킨비율: 3.1, 최악3: 0.2, 중앙: 0.05, 중앙기본음: 230, 최고음높이: 400 },
    { 파일: '/v/b1.wav', 프레임: 50, 엉킨비율: 40, 최악3: 0.5, 중앙: 0.1, 중앙기본음: 120, 최고음높이: 300 }]) });
  const r = 관문.L0음향신호판정(vo, { gateBin: '/bin/gate', spawnFn: 정상.fn });
  assert.deepEqual(정상.부름[0].args, ['voice-check', '--문턱', '0.35', '--', '/v/a1.wav', '/v/b1.wav']);
  assert.deepEqual([r.available, r.판정], [true, '통과'], '낮은 남자 목소리의 엉킴은 세지 않는다');
  const 엉킴 = 가짜spawn({ status: 0, stdout: JSON.stringify([
    { 파일: '/v/a1.wav', 프레임: 60, 엉킨비율: 22, 최악3: 0.5, 중앙: 0.2, 중앙기본음: 240, 최고음높이: 500 }, { 파일: '/v/b1.wav', 모음없음: true }]) });
  const 나쁨 = 관문.L0음향신호판정(vo, { gateBin: '/bin/gate', spawnFn: 엉킴.fn });
  assert.deepEqual([나쁨.판정, 나쁨.결과.map((x) => x.판정)], ['불합격', ['불합격', '불합격']]);
  assert.match(나쁨.요약, /a1 엉킨 프레임 22%.*b1 말소리/);

  const video = { mode: 'video', file: '/v/video.mp4', rel: '게시/video.mp4' };
  const 조용 = 가짜spawn({ status: 0, stdout: JSON.stringify({ db: Array(40).fill(-80).concat([-20, -20]) }) });
  const 무음 = 관문.L0음향신호판정(video, { gateBin: '/bin/gate', spawnFn: 조용.fn });
  assert.deepEqual(조용.부름[0].args, ['audio-rms', '--', '/v/video.mp4']);
  assert.equal(무음.판정, '불합격');
  const 소리 = 관문.L0음향신호판정(video, { gateBin: '/bin/gate', spawnFn: 가짜spawn({ status: 0, stdout: '{"db":[-20,-18,-60,-22]}' }).fn });
  assert.equal(소리.판정, '통과');
});

test('#10 L0음향신호판정: 미설치 · 실행 실패 · 비정상 종료 · 형식 오류는 통과가 아니라 { available: false, fallback: true }', () => {
  const vo = { mode: 'vo', files: [{ id: 'a1', path: '/v/a1.wav' }] };
  const 미설치 = 관문.L0음향신호판정(vo, { env: { SYNK_MEDIA_GATE_BIN: path.join(os.tmpdir(), 'synk-없는-gate.exe') } });
  assert.deepEqual([미설치.available, 미설치.fallback, 미설치.reason], [false, true, 'media_gate_not_installed']);
  for (const 답 of [{ error: Object.assign(new Error('x'), { code: 'ENOENT' }) }, { status: 2, stdout: '' }, { status: 0, stdout: 'not json' }, { status: 0, stdout: '[]' },
    { status: 0, stdout: JSON.stringify([{ 파일: '/다른.wav', 모음없음: true }]) }]) {
    const r = 관문.L0음향신호판정(vo, { gateBin: '/bin/gate', spawnFn: () => 답 });
    assert.deepEqual([r.available, r.fallback, r.판정], [false, true, undefined], JSON.stringify(답));
  }
  assert.equal(관문.L0음향신호판정(vo, { gateBin: '/bin/gate', spawnFn: () => { throw new Error('터짐'); } }).available, false);
});

test('#10 LLM 귀 기본 OFF: 켜는 길이 아니면 네온을 부르지 않고 L0 판정 + llmEarSkipped, L0을 못 쓰면 통과가 아닌 건너뜀', async () => {
  assert.equal(관문.LLM귀켜짐({ env: {} }), false);
  assert.equal(관문.LLM귀켜짐({ env: { SYNK_AUDIO_LLM_EAR: '1' } }), true);
  assert.equal(관문.LLM귀켜짐({ env: {}, useLlmEar: true }), true);
  assert.equal(관문.LLM귀켜짐({ env: {}, runAgy: async () => ({}) }), true);
  // r3 A3: 시험 환경 여부를 바깥 process.env에 기대지 않고 env에 명시한다.
  assert.equal(관문.LLM귀켜짐({ env: { SYNK_AGY_BIN: 'C:/fake/agy.js', NODE_TEST_CONTEXT: 'child' } }), true, '시험의 가짜 agy');
  assert.equal(관문.LLM귀켜짐({ env: { SYNK_AGY_BIN: 'C:/bin/agy.exe' } }), false, '서버의 실제 agy 자리는 켜는 길이 아니다');

  const target = { mode: 'vo', files: [{ id: 'a1', path: '/v/a1.wav', rel: 'vo/a1.wav' }] };
  const 게이트 = 가짜spawn({ status: 0, stdout: JSON.stringify([{ 파일: '/v/a1.wav', 프레임: 60, 엉킨비율: 2, 최악3: 0.1, 중앙: 0.02, 중앙기본음: 230, 최고음높이: 400 }]) });
  const r = await 관문.defaultListen({ target, env: {}, gateBin: '/bin/gate', spawnFn: 게이트.fn });
  assert.deepEqual([r.판정, r.llmEarSkipped, r.reason, r.L0.available], ['통과', true, 'llm_ear_off_by_default', true]);
  assert.equal(게이트.부름.length, 1);
  const 못씀 = await 관문.defaultListen({ target, env: { SYNK_MEDIA_GATE_BIN: path.join(os.tmpdir(), 'synk-없는-gate.exe') } });
  assert.equal(못씀.판정, undefined, '실행기가 없으면 통과로 꾸미지 않는다');
  assert.match(못씀.skipped, /media_gate_not_installed/);
  assert.equal(못씀.llmEarSkipped, true);
  // 대상 없음은 예전 오류 그대로
  assert.match((await 관문.defaultListen({ env: {} })).error, /대상이 없다/);
});

test('#10 audioAuditFindings: L0 판정(LLM 귀 꺼짐)은 캐시에 남기지 않고, 실행기가 없으면 건너뜀(확인할 것) 한 줄', async (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3b-audio-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 편 = path.join(방, 'LAB_시험_20261212');
  const vo = path.join(편, 'remotion', 'public', 'vo');
  fs.mkdirSync(vo, { recursive: true });
  fs.mkdirSync(path.join(편, '게시'), { recursive: true });
  fs.writeFileSync(path.join(vo, 'a1.wav'), Buffer.alloc(64, 1));
  const video = path.join(편, '게시', 'video.mp4');
  fs.writeFileSync(video, 'mp4');
  const bundle = { dir: 편, name: 'LAB_시험_20261212', prep: { 브랜드: 'LAB' } };
  const 기준 = 관문.REF_SPECS.map((s) => { const p = path.join(방, s.name); fs.writeFileSync(p, s.name); return { path: p, expect: s.expect }; });
  const listen = (opts) => 관문.defaultListen({ ...opts, env: { SYNK_MEDIA_GATE_BIN: path.join(방, '없는-gate.exe') } });
  const r = await 관문.audioAuditFindings(bundle, [video], { listen, refFiles: 기준 });
  assert.deepEqual(r.map((f) => `${f.level}:${f.code}`), ['확인할 것:audio-audit-skipped']);
  assert.match(r[0].message, /LLM 귀는 기본으로 꺼져/);
  assert.equal(fs.existsSync(path.join(편, '게시', 관문.CACHE_NAME)), false);
});

// ---------------------------------------------------------------- #11 노래검수.py

const 파이썬 = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
// 노래검수.py는 맨 위에서 numpy · scipy를 들인다 — 그 둘이 없는 러너(넓은 시험 등)에서는 py_compile만 보고 나머지는 건너뜀으로 보고한다.
const 과학있음 = spawnSync(파이썬, ['-c', 'import numpy, scipy'], { encoding: 'utf8' }).status === 0;
const 과학없음 = 과학있음 ? false : 'numpy · scipy가 없는 파이썬이라 노래검수.py를 들이지 못한다';

test('#11 노래검수.py: py_compile 통과', () => {
  const 컴파일 = spawnSync(파이썬, ['-m', 'py_compile', path.join(REPO, 'tools', '노래검수.py')], { encoding: 'utf8' });
  assert.equal(컴파일.status, 0, 컴파일.stderr);
});

test('#11 노래검수.py: decompose_jamo는 드라마판정.mjs jamo와 같고, jamo_similarity는 0~1, 기본 귀는 scribe 하나', { skip: 과학없음 }, () => {
  const 글들 = ['있어서 값 Hi 2027', '괜찮아요 됐네', '도서관에 가요', '이써서', ''];
  const 코드 = `
import importlib.util, inspect, json, sys
spec = importlib.util.spec_from_file_location('song', sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
글들 = json.loads(sys.argv[2])
print(json.dumps({
  'jamo': [m.decompose_jamo(g) for g in 글들],
  'sim': [m.jamo_similarity('있어서', '이써서'), m.jamo_similarity('안녕하세요', '안녕하새요'), m.jamo_similarity('사랑해요', '바다'), m.jamo_similarity('', ''), m.jamo_similarity('가', ''), m.jamo_similarity('도서관에 가요', '도서과네 가요')],
  'ears': list(inspect.signature(m.measure).parameters['ears'].default),
  'cli': open(sys.argv[1], encoding='utf-8').read().count("p.add_argument('--귀', default='scribe')"),
  'cli_old': open(sys.argv[1], encoding='utf-8').read().count("default='scribe,gemini'"),
}, ensure_ascii=False))`;
  const 돌림 = spawnSync(파이썬, ['-X', 'utf8', '-c', 코드, path.join(REPO, 'tools', '노래검수.py'), JSON.stringify(글들)], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  assert.equal(돌림.status, 0, 돌림.stderr);
  const 답 = JSON.parse(돌림.stdout.trim().split('\n').pop());
  assert.deepEqual(답.jamo, 글들.map((g) => jsJamo(g)), '드라마판정.mjs와 같은 자모 분해');
  const [같음, 비슷, 다름, 빈둘, 한쪽빔, 소리대로] = 답.sim;
  assert.equal(같음, 1.0, '「있어서」 = 「이써서」');
  assert.equal(빈둘, 1.0); assert.equal(한쪽빔, 0.0); assert.equal(소리대로, 1.0);
  assert.ok(비슷 >= 0.9 && 비슷 <= 1, String(비슷));
  assert.ok(다름 >= 0 && 다름 < 0.5, String(다름));
  assert.deepEqual(답.ears, ['scribe'], 'measure 기본 귀에서 gemini를 뺐다');
  assert.equal(답.cli, 2, '재기 · 맞혀보기 둘 다 --귀 기본값이 scribe');
  assert.equal(답.cli_old, 0);
});

test('#11 노래검수.py: measure 결과에 jamo_pronunciation_score를 낸다(Scribe 귀만, Gemini 호출 0회)', { skip: 과학없음 }, () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3b-song-'));
  try {
    const 코드 = `
import importlib.util, json, sys
import numpy as np
spec = importlib.util.spec_from_file_location('song', sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
out = sys.argv[2]
sr = m.SR
t = np.arange(int(sr * 3.0)) / sr
v = (0.3 * np.sin(2 * np.pi * 220 * t) * (np.sin(2 * np.pi * 2 * t) > 0)).astype(np.float32)
a = (0.1 * np.sin(2 * np.pi * 110 * t)).astype(np.float32)
import pathlib
pathlib.Path(out, 'v.wav').write_bytes(m.wav_bytes(v)); pathlib.Path(out, 'a.wav').write_bytes(m.wav_bytes(a))
불림 = {'scribe': 0, 'gemini': 0}
def 귀(e):
    def f(data, cache_dir):
        불림[e] += 1
        return {'글': '안녕하새요'}
    return f
m.EARS['scribe'] = 귀('scribe'); m.EARS['gemini'] = 귀('gemini')
res = m.measure(str(pathlib.Path(out, 'v.wav')), {'prompt': '안녕하세요'}, out, voc=str(pathlib.Path(out, 'v.wav')), acc=str(pathlib.Path(out, 'a.wav')))
print(json.dumps({'score': res['jamo_pronunciation_score'], 'sum': res['요약']['자모 발음 일치율'], 'ears': res['요약']['귀'], '불림': 불림, 'single': res['single_ear_default'], 'single2': res['요약']['단일 귀 기본']}, ensure_ascii=False))`;
    const 돌림 = spawnSync(파이썬, ['-X', 'utf8', '-c', 코드, path.join(REPO, 'tools', '노래검수.py'), 방], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' }, timeout: 120000 });
    assert.equal(돌림.status, 0, 돌림.stderr);
    const 답 = JSON.parse(돌림.stdout.trim().split('\n').pop());
    assert.equal(답.불림.gemini, 0, 'Gemini 귀를 부르지 않는다');
    assert.ok(답.불림.scribe >= 1);
    assert.deepEqual(답.ears, ['scribe']);
    assert.deepEqual([답.single, 답.single2], [true, true], '기본 단일 귀(scribe 하나)임을 결과에 밝힌다(A5)');
    assert.equal(typeof 답.score, 'number');
    assert.ok(답.score > 0 && 답.score <= 100, String(답.score));
    assert.equal(답.score, 답.sum);
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- #12 대표노트채점 L0 · L1

const 합성원문 = fs.readFileSync(path.join(REPO, 'tests', 'fixtures', '대표노트_합성50.jsonl'), 'utf8');
const 합성 = 대표.입력읽기(합성원문);
const 합성은행 = await 대표.은행읽기(합성원문);
const 합성줄들 = 합성.항목.map((h) => {
  const 줄 = 대표.채점할대사(합성은행.은행, h);
  return { h, spec: 줄.spec, 맥: 합성은행.맥락.get(h.줄) ?? {}, 판정: judgeLine(줄.spec, { transcript: h.받아적은글, seconds: h.초, speechSeconds: h.말한초 }) };
});
const 확실줄 = 합성줄들.find((x) => x.판정.status === 'ok' && x.판정.sure === true);
const 경계줄 = 합성줄들.find((x) => x.판정.status === 'ok' && x.판정.sure === false && x.판정.verdict === 'note' && x.판정.note?.kind === 'length')
  ?? 합성줄들.find((x) => x.판정.status === 'ok' && x.판정.sure === false);

test('#12 L0L1채점보조: 코치 sure: true면 Claude · 판단모델 없이 L0 답꼴로 바로 확정한다', async () => {
  assert.ok(확실줄, '합성 50줄에 확실한 통과가 있다');
  const 판 = 기록하는판단({ ok: true, choice: '끝맺음', answers: { decision: { choice: '끝맺음', confidence: 1 } } });
  const r = await 대표.L0L1채점보조(확실줄.h, 확실줄.spec, 확실줄.맥, { 코치결과: 확실줄.판정, 메타: 합성.메타, decide: 판.fn, env: 무료만 });
  assert.equal(판.부름.length, 0);
  assert.deepEqual([r.resolved, r.by], [true, 'L0_드라마판정']);
  assert.deepEqual(Object.keys(r.답).sort(), [...대표.답꼴.required].sort());
  assert.deepEqual([r.답.노트, r.답.확신, r.답.끝맺음_바랄것, r.답.빠진말, r.답.기준밖], ['없음', '높음', '해당없음', '', '']);
  // 코치결과를 주지 않아도 judgeLine을 스스로 돌린다
  assert.equal((await 대표.L0L1채점보조(확실줄.h, 확실줄.spec, 확실줄.맥, { 메타: 합성.메타, decide: 판.fn, env: 무료만 })).by, 'L0_드라마판정');
  assert.deepEqual(await 대표.L0L1채점보조(확실줄.h, 확실줄.spec, 확실줄.맥, { 코치결과: { status: 'no_speech', sure: false }, 메타: 합성.메타 }), { resolved: false, fallback: false, reason: 'gate' });
});

test('#12 L0L1채점보조: sure: false 경계 줄만 L1 4분류 choice를 묻고, 확신이 모자라거나 미가용이면 Claude로 폴백', async () => {
  assert.ok(경계줄, '합성 50줄에 경계 줄이 있다');
  const 판 = 기록하는판단({ ok: true, choice: '길이', answers: { decision: { choice: '길이', confidence: 0.93 } } });
  const r = await 대표.L0L1채점보조(경계줄.h, 경계줄.spec, 경계줄.맥, { 코치결과: 경계줄.판정, 메타: 합성.메타, decide: 판.fn, env: 무료만 });
  assert.equal(판.부름.length, 1);
  assert.equal(판.부름[0].dataClass, 'public_non_pii', '합성 출처만 공개 자료');
  assert.deepEqual(Object.keys(판.부름[0].choices), ['없음', '끝맺음', '길이', '빠진말']);
  assert.ok(판.부름[0].state.includes(경계줄.h.받아적은글));
  assert.deepEqual([r.resolved, r.by, r.답.노트, r.답.확신], [true, 'L1_판단모델', '길이', '높음']);
  const 낮음 = await 대표.L0L1채점보조(경계줄.h, 경계줄.spec, 경계줄.맥, { 코치결과: 경계줄.판정, 메타: 합성.메타,
    decide: async () => ({ ok: true, choice: '없음', answers: { decision: { choice: '없음', confidence: 0.5 } } }), env: 무료만 });
  assert.deepEqual([낮음.resolved, 낮음.fallback, 낮음.reason], [false, true, 'low_confidence']);
  const 미가용 = await 대표.L0L1채점보조(경계줄.h, 경계줄.spec, 경계줄.맥, { 코치결과: 경계줄.판정, 메타: 합성.메타, decide: 판.fn, env: 빈환경 });
  assert.deepEqual([미가용.resolved, 미가용.fallback], [false, true]);
  // 빠진말은 코치와 같은 갈래가 아니면 대상 낱말을 모르니 확정하지 않는다
  const 빠진 = await 대표.L0L1채점보조(경계줄.h, 경계줄.spec, 경계줄.맥, { 코치결과: { ...경계줄.판정, verdict: 'pass', note: null }, 메타: 합성.메타,
    decide: async () => ({ ok: true, choice: '빠진말', answers: { decision: { choice: '빠진말', confidence: 0.99 } } }), env: 무료만 });
  assert.deepEqual([빠진.resolved, 빠진.reason], [false, 'details_unknown']);
  assert.equal(판.부름.length, 1);
});

test('#12 개인정보 가드: 동의녹음은 user_or_sensitive로만 보내 무료 티어(gemini-decision · 무료 snap)로 절대 가지 않는다', async () => {
  const 동의메타 = { 출처: '동의녹음', 동의확인: '동의서 v1 2026-12-01', 국외처리동의: ['Anthropic', 'Google'] };
  const 판 = 기록하는판단({ ok: true, choice: '없음', answers: { decision: { choice: '없음', confidence: 0.99 } } });
  // 무료 티어만 있으면 판단모델을 부르지 않는다
  for (const env of [무료만, { SYNK_ENABLE_GEMINI_DECISION: '1', GEMINI_API_KEY: 'k', GEMINI_KEY_PATH_FREE: 없는파일 }, { ...무료만, SYNK_DECISION_PROVIDER: 'gemini-decision' }]) {
    const r = await 대표.L0L1채점보조(경계줄.h, 경계줄.spec, 경계줄.맥, { 코치결과: 경계줄.판정, 메타: 동의메타, decide: 판.fn, env });
    assert.deepEqual([r.resolved, r.fallback, r.reason, r.dataClass], [false, true, 'sensitive_requires_paid_no_training', 'user_or_sensitive']);
  }
  // 유료 · 비학습 snap이 있어도 국외처리동의에 그 공급자가 없으면 부르지 않는다
  const 동의밖 = await 대표.L0L1채점보조(경계줄.h, 경계줄.spec, 경계줄.맥, { 코치결과: 경계줄.판정, 메타: 동의메타, decide: 판.fn, env: { ...무료만, ...유료비학습 } });
  assert.deepEqual([동의밖.resolved, 동의밖.reason], [false, 'consent_not_verified']);
  assert.equal(판.부름.length, 0, '동의녹음 발화는 한 번도 나가지 않았다');
  // 동의가 있고 유료 · 비학습 snap일 때만, user_or_sensitive로 그리로만 간다
  const r = await 대표.L0L1채점보조(경계줄.h, 경계줄.spec, 경계줄.맥, { 코치결과: 경계줄.판정, 메타: { ...동의메타, 국외처리동의: ['Anthropic', 'snap'] }, decide: 판.fn, env: { ...무료만, ...유료비학습 } });
  assert.equal(판.부름.length, 1);
  assert.deepEqual([판.부름[0].dataClass, 판.부름[0].provider, 판.부름[0].apiKey, 판.부름[0].providerMeta.paid], ['user_or_sensitive', 'snap', 'test-key-paid', true]);
  assert.deepEqual([r.resolved, r.dataClass], [true, 'user_or_sensitive']);
  // 출처를 모르는 메타도 닫힌 쪽(민감)으로 본다
  const 판2 = 기록하는판단({ ok: true, choice: '없음', answers: { decision: { choice: '없음', confidence: 0.99 } } });
  await 대표.L0L1채점보조(경계줄.h, 경계줄.spec, 경계줄.맥, { 코치결과: 경계줄.판정, 메타: null, decide: 판2.fn, env: 무료만 });
  assert.equal(판2.부름.length, 0);
  // L0 확정은 로컬이라 동의녹음도 그대로 쓴다
  assert.equal((await 대표.L0L1채점보조(확실줄.h, 확실줄.spec, 확실줄.맥, { 코치결과: 확실줄.판정, 메타: 동의메타, decide: 판2.fn, env: 무료만 })).by, 'L0_드라마판정');
});

test('#12 CLI: --전체LLM 인자를 받고, 보고글은 선확정 수와 일치율이 부푼다는 말을 함께 적는다', () => {
  const 도움 = spawnSync(process.execPath, [path.join(REPO, 'tools', '대표노트채점.mjs'), '--전체LLM'], { encoding: 'utf8' });
  assert.equal(도움.status, 1);
  assert.match(도움.stderr, /--전체LLM/, '모르는 인자가 아니라 입력 없음 안내로 끝난다');
  assert.doesNotMatch(도움.stderr, /모르는 인자/);
  const 셈 = { 표본: 2, 센표본: 2, 관문: 0, 채점없음: 0, 일치: 2, 일치율: 1, 둘다없음: 2, 노트일치: 0, 채점노트수: 0, 채점노트중코치같음: null, 코치노트수: 0, 코치노트중일치: null, 오노트: 0, 오노트율: null, 애매: 0, 확인못함: 0, 순서만다름: 0, 채점이놓침: 0, 노트안준비율: 1, 놓침: 0, 놓침율: 0 };
  const 결과 = { 메타: { 출처: '합성' }, 셈, 합격선: { 일치: true, 오노트: null, 표본모자람: true }, 만든때: 'x', 판: { 채점모델: 'm', 노력: 'high', 둘째: '없음', 판정판: 'v', 대사판: 'h' },
    토큰: { 호출: 0, 다시씀: 0, 입력: 0, 캐시읽기: 0, 캐시쓰기: 0, 출력: 0 }, 어림USD: 0, 줄들: [], 선확정: { L0: 1, L1: 1, LLM: 0 } };
  assert.match(대표.보고글(결과), /선확정: 코치가 확실히 통과시킨 줄 1개\(L0\).*판단모델이 확신한 경계 줄 1개\(L1\).*--전체LLM/);
  assert.doesNotMatch(대표.보고글({ ...결과, 선확정: null }), /선확정/);
});

// ---------------------------------------------------------------- r2 회귀(아스트라 · 카본 교차 검수 지적)

test('r2 B8 · GB17 회차재기: 동적 문항(정적: false)은 이월하지 않고, 이월은 처음 잰 시각을 지녀 연쇄 이월로 TTL이 늘지 않는다', async () => {
  const 앞시각 = Date.parse('2026-12-01T00:00:00Z');
  const 질문들 = [{ id: 'S', 묶음: 'PULSE', 글: '정적', 정적: true }, { id: 'D', 묶음: 'PULSE', 글: '동적', 정적: false, 변동없음: true }];
  // 잰시각이 없는 옛 판정은 이전결과.날로 잰 때를 잡는다.
  const 판 = (id, 글) => ({ 질문: id, 브랜드: false, 답없음: false, 언급: true, 인용: false, 검색에걸림: false, 출처수: 1, 글해시: AI재기.글해시(글), 묶음: 'PULSE' });
  const 이전결과 = { 날: '2026-12-01', 서비스: [{ 이름: 'Claude', 판정들: [판('S', '정적'), 판('D', '동적')] }] };
  const 물음 = [];
  const 묻기 = { Claude: async (q) => { 물음.push(q.id); return { 답: '짧음', 인용주소: [], 검색주소: [] }; } };
  const 하루 = await AI재기.회차재기({ 날: '2026-12-04', 질문들, 묻기, 쉬기: async () => {}, 이전결과, 현재시각: 앞시각 + 3 * 864e5 });
  assert.deepEqual(물음, ['D'], '정적: false는 변동없음 표시가 있어도 묻는다');
  const 이월 = 하루.서비스[0].판정들.find((p) => p.질문 === 'S');
  assert.deepEqual([이월.재사용, 이월.잰시각], [true, '2026-12-01T00:00:00.000Z']);
  // 이월된 결과를 다음 이전결과로 써도 처음 잰 때부터 7일이 지나면 다시 묻는다.
  물음.length = 0;
  await AI재기.회차재기({ 날: '2026-12-08', 질문들, 묻기, 쉬기: async () => {}, 이전결과: { ...하루, 날: '2026-12-07' }, 현재시각: 앞시각 + 7 * 864e5 });
  assert.deepEqual(물음, ['S', 'D']);
});

test('r2 A3 · A4 · GA10 · GA11 L0줄검사: 한글 없는 원문은 문자 체계 면제, 연도 맥락 · % 숫자만 보고 천 단위를 붙이며 140%는 40%가 아니다', () => {
  for (const 원 of ['TOPIK II', 'K-POP', '40%', 'BTS 2026']) assert.deepEqual(선검사.L0줄검사(원, 원, 'mn'), { 통과: true, 사유: [] }, 원);
  assert.match(선검사.L0줄검사('토픽 시험', 'TOPIK exam', 'mn').사유.join(' '), /문자 0자/, '한글이 있는 원문은 그대로 본다');
  assert.equal(선검사.L0줄검사('참가자 2000명', 'Оролцогч олон', 'mn').통과, true, '2000명은 연도가 아니다');
  assert.equal(선검사.L0줄검사('2,000명이 2026년에', '2 000 хүн 2026 онд', 'mn').통과, true);
  assert.equal(선검사.L0줄검사('할인 2,500%', 'хямдрал 2 500%', 'mn').통과, true, '천 단위 구분을 붙여 견준다');
  assert.deepEqual(선검사.L0줄검사('할인 40%', 'хямдрал 140%', 'mn').사유, ['핵심 숫자 누락(40)']);
  assert.deepEqual(선검사.L0줄검사('2026년 행사', '12026 оны арга хэмжээ', 'mn').사유, ['핵심 숫자 누락(2026)']);
  assert.equal(선검사.L0줄검사('할인 5%', 'хямдрал 5%', 'mn').통과, true);
  // 문자 체계 정규식은 \uXXXX 이스케이프만 쓴다(소스에 날 유니코드 범위가 없다).
  const 소스 = fs.readFileSync(path.join(REPO, 'tools', 'lib', '현지어선검사.js'), 'utf8');
  // r3 A2: 표지가 없으면 indexOf가 -1을 돌려 엉뚱한 조각을 검사하게 되므로 자리부터 확인한다.
  const 시작 = 소스.indexOf('const 키릴'), 끝 = 소스.indexOf('const 이름코드');
  assert.ok(시작 >= 0 && 끝 >= 0, '문자체계 블록 표지를 찾는다');
  assert.ok(시작 < 끝, '블록 시작이 끝보다 앞이다');
  const 블록 = 소스.slice(시작, 끝);
  assert.ok(!/[^\x00-\x7F가-힣]/.test(블록.replace(/\/\/.*$/gm, '')), '문자체계 정규식에 날 유니코드 문자가 없다');
  for (const [코드, 글] of [['ja', 'こんにちは'], ['zh', '你好'], ['th', 'สวัสดี'], ['ar', 'مرحبا'], ['my', 'မင်္ဂလာပါ'], ['ru', 'Привет'], ['vi', 'Xin chào']]) {
    assert.equal(선검사.L0줄검사('안녕', 글, 코드).통과, true, 코드);
  }
  assert.match(선검사.L0줄검사('안녕', 'ー', 'ja').사유.join(' '), /문자 0자/, '장음 기호만으로는 일본어 글자가 아니다');
});

test('r2 B9 · GB16 몽골어대조 CLI: 인자 충돌(--구독 --돈)이면 L0 선검사보다 먼저 실행 오류로 끝나고 장부를 쓰지 않는다', (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3b-mn2-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 장부 = path.join(방, '장부.jsonl');
  const 돌림 = spawnSync(process.execPath, [path.join(REPO, 'tools', '몽골어대조.js'), '2027년 4월 시험', 'Hello exam in April', '--구독', '--돈'], {
    encoding: 'utf8', env: { ...process.env, SYNK_ENABLE_L1_LOCALCHECK: '1', SYNK_MN_LEDGER: 장부, GEMINI_KEY_PATH_FREE: 없는파일, SYNK_DECISION_MODEL: 'off' }, timeout: 60000,
  });
  assert.equal(돌림.status, 1, 돌림.stdout + 돌림.stderr);
  assert.match(돌림.stderr, /--구독 은 --돈·--글 과 함께 줄 수 없다/);
  assert.doesNotMatch(돌림.stdout, /L0 기계 파손/);
  assert.equal(fs.existsSync(장부), false);
});

test('r2 B11 · GB15 L1퀴즈보기판정: 메모리의 재료.줄 글이 디스크 판본 글보다 먼저이고, id 없는 보기는 찾지 않는다', async (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3b-quiz2-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 재료 = 퀴즈재료(방);
  재료.줄 = 재료.줄.map((z) => (z.id === 'o1' ? { ...z, 글: 'I am starving (고친 글)' } : z));
  const 판 = 기록하는판단({ ok: true, answers: { q1: { choice: 'A', confidence: 0.9 }, q2: { choice: 'B', confidence: 0.9 } } });
  await 뜻검사.L1퀴즈보기판정(재료, { decide: 판.fn, env: 무료만 });
  assert.equal(판.부름[0].questions.q1.criteria.A, 'I am starving (고친 글)');
  assert.equal(판.부름[0].questions.q2.criteria.B, 'I am starving (고친 글)');
  // 보기id에 null/undefined가 있으면 「null」 id 줄과 엮지 않고 보기 글 없음으로 물러난다.
  const 판2 = 기록하는판단({ ok: true, answers: {} });
  const 널 = { ...재료, 줄: [...재료.줄, { 번호: 9, id: 'null', 칸: '오답', 글: '엉뚱한 줄' }], 퀴즈: [{ 문제: 1, 보기: [2, 3], 보기id: ['o1', null], 정답: 1 }] };
  const r = await 뜻검사.L1퀴즈보기판정(널, { decide: 판2.fn, env: 무료만 });
  assert.deepEqual([r.ok, r.reason, 판2.부름.length], [false, 'quiz_option_text_missing', 0]);
});

test('r2 GA7 · GA8 · GA16 L0음향신호판정: 목소리상한을 넘는 파일은 묶음으로 끝까지 재고, 깨진 지표는 못 씀, 제한 시간을 실행기에 넘긴다', () => {
  const files = Array.from({ length: 14 }, (_, i) => ({ id: `v${i}`, path: `/v/v${i}.wav`, rel: `vo/v${i}.wav` }));
  const 정상줄 = (p) => ({ 파일: p, 프레임: 60, 엉킨비율: 2, 최악3: 0.1, 중앙: 0.02, 중앙기본음: 230, 최고음높이: 400 });
  const 부름 = [];
  const spawnFn = (bin, args, opts) => {
    부름.push({ args, timeout: opts.timeout });
    const 경로들 = args.slice(args.indexOf('--') + 1);
    return { status: 0, stdout: JSON.stringify(경로들.map((p) => (p === '/v/v13.wav' ? { 파일: p, 프레임: 60, 엉킨비율: 40, 최악3: 0.5, 중앙: 0.2, 중앙기본음: 240, 최고음높이: 500 } : 정상줄(p)))) };
  };
  const r = 관문.L0음향신호판정({ mode: 'vo', files }, { gateBin: '/bin/gate', spawnFn, timeoutMs: 45000 });
  assert.equal(부름.length, 2, '12개 + 2개 두 묶음');
  assert.deepEqual(부름.map((x) => x.args.length - 4), [12, 2]);
  assert.deepEqual(부름.map((x) => x.timeout), [45000, 45000]);
  assert.deepEqual([r.판정, r.결과.length, r.결과.at(-1).판정], ['불합격', 14, '불합격'], '뒤 묶음의 불합격도 반영한다');
  // 뒤 묶음이 실패하면 전체를 못 쓴 것으로 본다.
  let n = 0;
  const 뒤실패 = 관문.L0음향신호판정({ mode: 'vo', files }, { gateBin: '/bin/gate', spawnFn: (b, args) => (++n === 2 ? { status: 3, stdout: '' } : spawnFn(b, args, {})) });
  assert.deepEqual([뒤실패.available, 뒤실패.판정], [false, undefined]);
  // 물리 범위를 벗어난 지표는 통과가 아니라 못 씀이다.
  const vo = { mode: 'vo', files: [{ id: 'a1', path: '/v/a1.wav' }] };
  for (const 깨짐 of [{ 프레임: 0, 엉킨비율: 2, 중앙기본음: 230 }, { 프레임: 60, 엉킨비율: -1, 중앙기본음: 230 }, { 프레임: 60, 엉킨비율: 101, 중앙기본음: 230 },
    { 프레임: 60, 엉킨비율: 2, 중앙기본음: -1 }, { 프레임: 60, 엉킨비율: 2, 중앙기본음: 0 }, { 프레임: 1.5, 엉킨비율: 2, 중앙기본음: 230 }, { 엉킨비율: 2, 중앙기본음: 230 }]) {
    const 결과 = 관문.L0음향신호판정(vo, { gateBin: '/bin/gate', spawnFn: () => ({ status: 0, stdout: JSON.stringify([{ 파일: '/v/a1.wav', ...깨짐 }]) }) });
    assert.deepEqual([결과.available, 결과.reason], [false, 'media_gate_bad_output'], JSON.stringify(깨짐));
  }
});

test('r2 GA9 LLM귀켜짐: 가짜 agy(.js)는 node --test 안에서만 켜고, 운영(.js 래퍼) · SYNK_AUDIO_LLM_EAR=0이면 켜지 않는다', (t) => {
  assert.equal(관문.LLM귀켜짐({ env: { SYNK_AGY_BIN: 'C:/fake/agy.js', NODE_TEST_CONTEXT: 'child' } }), true);
  assert.equal(관문.LLM귀켜짐({ env: { SYNK_AGY_BIN: 'C:/fake/agy.js', SYNK_AUDIO_LLM_EAR: '0' } }), false);
  const 옛 = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  t.after(() => { if (옛 !== undefined) process.env.NODE_TEST_CONTEXT = 옛; });
  try {
    assert.equal(관문.LLM귀켜짐({ env: { SYNK_AGY_BIN: 'C:/bin/agy.js' } }), false, '운영의 .js 래퍼는 켜는 길이 아니다');
    assert.equal(관문.LLM귀켜짐({ env: { SYNK_AGY_BIN: 'C:/bin/agy.js', SYNK_AUDIO_LLM_EAR: '1' } }), true);
    assert.equal(관문.LLM귀켜짐({ env: {}, useLlmEar: true }), true);
  } finally { if (옛 !== undefined) process.env.NODE_TEST_CONTEXT = 옛; }
});

test('r2 GA6 L0만 듣기: 감속 · 왜곡은 재지 않았으니 false가 아니라 null(미검사)로 적고 요약에 밝힌다 · 제한 시간을 넘긴다', async () => {
  const 부름 = [];
  const spawnFn = (bin, args, opts) => { 부름.push(opts.timeout); return { status: 0, stdout: '{"db":[-20,-18,-22]}' }; };
  const r = await 관문.defaultListen({ target: { mode: 'video', file: '/v/x.mp4', rel: 'x.mp4' }, env: {}, gateBin: '/bin/gate', spawnFn, timeoutMs: 33000 });
  assert.deepEqual([r.판정, r.과도한_감속, r.기계음_왜곡, r.llmEarSkipped, r.감속왜곡미검사], ['통과', null, null, true, true]);
  assert.match(r.요약, /L0 음량·무음만 확인\(감속·왜곡은 LLM 귀 꺼짐으로 미검사\)/);
  assert.deepEqual(부름, [33000]);
  const vo = await 관문.defaultListen({ target: { mode: 'vo', files: [{ id: 'a1', path: '/v/a1.wav' }] }, env: {}, gateBin: '/bin/gate',
    spawnFn: () => ({ status: 0, stdout: JSON.stringify([{ 파일: '/v/a1.wav', 프레임: 60, 엉킨비율: 2, 중앙기본음: 230 }]) }) });
  assert.deepEqual([vo.과도한_감속, vo.기계음_왜곡, vo.감속왜곡미검사], [null, null, true]);
  assert.match(vo.요약, /감속·왜곡은 LLM 귀 꺼짐으로 미검사/);
});

test('r2 GA17 audioAuditFindings: L0 성공 판정이 캐시 저장 분기에 닿아도 캐시에 남기지 않는다(성공 mock spawn)', async (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3b-audio2-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 편 = path.join(방, 'LAB_시험_20261212');
  const vo = path.join(편, 'remotion', 'public', 'vo');
  fs.mkdirSync(vo, { recursive: true });
  fs.mkdirSync(path.join(편, '게시'), { recursive: true });
  const wav = path.join(vo, 'a1.wav');
  fs.writeFileSync(wav, Buffer.alloc(64, 1));
  const video = path.join(편, '게시', 'video.mp4');
  fs.writeFileSync(video, 'mp4');
  const bundle = { dir: 편, name: 'LAB_시험_20261212', prep: { 브랜드: 'LAB' } };
  const 기준 = 관문.REF_SPECS.map((s) => { const p = path.join(방, s.name); fs.writeFileSync(p, s.name); return { path: p, expect: s.expect }; });
  let 불림 = 0;
  const spawnFn = (bin, args) => { 불림 += 1; const 경로들 = args.slice(args.indexOf('--') + 1); return { status: 0, stdout: JSON.stringify(경로들.map((p) => ({ 파일: p, 프레임: 60, 엉킨비율: 2, 최악3: 0.1, 중앙: 0.02, 중앙기본음: 230, 최고음높이: 400 }))) }; };
  let 받은 = null;
  const listen = async (opts) => { 받은 = await 관문.defaultListen({ ...opts, env: {}, gateBin: '/bin/gate', spawnFn }); return 받은; };
  const r = await 관문.audioAuditFindings(bundle, [video], { listen, refFiles: 기준 });
  assert.equal(불림, 1, 'L0 실행기를 실제로 불렀다');
  assert.deepEqual([받은.판정, 받은.llmEarSkipped], ['통과', true], 'L0 성공 판정까지 갔다');
  assert.deepEqual(r, [], '통과는 걸림이 없다');
  assert.equal(fs.existsSync(path.join(편, '게시', 관문.CACHE_NAME)), false, 'L0 판정은 캐시에 남기지 않는다');
});

test('r2 B3 · GB4 L0L1채점보조: 합성이 아니면(메타 없음 · 출처 모름 포함) 국외처리동의에 공급자가 있을 때만 consentVerified로 부른다', async () => {
  const 판 = 기록하는판단({ ok: true, choice: '없음', answers: { decision: { choice: '없음', confidence: 0.99 } } });
  const 유료 = { ...무료만, ...유료비학습 };
  for (const 메타 of [null, undefined, {}, { 출처: '모름' }, { 출처: '동의녹음', 국외처리동의: ['Anthropic'] }, { 출처: '모름', 국외처리동의: 'snap' }]) {
    const r = await 대표.L0L1채점보조(경계줄.h, 경계줄.spec, 경계줄.맥, { 코치결과: 경계줄.판정, 메타, decide: 판.fn, env: 유료 });
    assert.deepEqual([r.resolved, r.fallback, r.reason, r.dataClass], [false, true, 'consent_not_verified', 'user_or_sensitive'], JSON.stringify(메타));
  }
  assert.equal(판.부름.length, 0);
  const r = await 대표.L0L1채점보조(경계줄.h, 경계줄.spec, 경계줄.맥, { 코치결과: 경계줄.판정, 메타: { 출처: '모름', 국외처리동의: ['SNAP'] }, decide: 판.fn, env: 유료 });
  assert.deepEqual([r.resolved, 판.부름.length, 판.부름[0].dataClass, 판.부름[0].consentVerified], [true, 1, 'user_or_sensitive', true]);
});

test('r2 GB13 L0L1채점보조: L1이 끝맺음을 골랐는데 코치가 끝맺음을 짚지 않고 바랄 끝맺음이 여럿이면 짐작하지 않고 넘긴다', async () => {
  const { allowedEndings } = await import(pathToFileURL(path.join(REPO, 'tools', 'lib', '드라마판정.mjs')).href);
  const 여럿 = 합성줄들.find((x) => x.판정.status === 'ok' && x.판정.sure === false && allowedEndings(x.spec).length > 1);
  assert.ok(여럿, '합성 50줄에 바랄 끝맺음이 여럿인 경계 줄이 있다');
  const r = await 대표.L0L1채점보조(여럿.h, 여럿.spec, 여럿.맥, { 코치결과: { ...여럿.판정, verdict: 'pass', note: null }, 메타: 합성.메타,
    decide: async () => ({ ok: true, choice: '끝맺음', answers: { decision: { choice: '끝맺음', confidence: 0.99 } } }), env: 무료만 });
  assert.deepEqual([r.resolved, r.fallback, r.reason], [false, true, 'ambiguous_ending']);
});

test('r2 GB1 결과셈: 합격선은 Claude 독립 채점 줄만으로 보고, 선확정 줄이 일치율을 부풀리지 못한다', () => {
  const 줄 = (맞댐, 더 = {}) => ({ 맞댐, 코치노트: '없음', 채점노트: '없음', ...더 });
  const 줄들 = [
    ...Array.from({ length: 8 }, () => 줄('일치', { 채점출처: 'L0_드라마판정' })),
    줄('일치'), 줄('놓침', { 채점노트: '길이' }), 줄('놓침', { 채점노트: '길이' }),
  ];
  const { 셈, 독립셈, 합격선 } = 대표.결과셈(줄들);
  assert.deepEqual([셈.센표본, 셈.일치], [11, 9]);
  assert.ok(셈.일치율 >= 0.8, '선확정까지 세면 80%를 넘는다');
  assert.deepEqual([독립셈.센표본, 독립셈.일치], [3, 1]);
  assert.equal(합격선.일치, false, '독립 줄만 보면 넘지 못한다');
  const 전부 = 대표.결과셈(줄들.map(({ 채점출처, ...r }) => r));
  assert.equal(전부.독립셈.센표본, 11, '--전체LLM이면 모든 줄이 독립 채점');
});

test('r2 GB14 채점돌리기: 재개 때 중간장부에 Claude 채점이 있으면 L0 · L1 선확정보다 먼저 그 답을 쓴다', async (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3b-note-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 장부 = 대표.중간장부(방);
  const o = { 모델: 'm', 노력: 'high', 동시: 1, 전체LLM: false };
  const 행 = (id, 글) => ({ id, 글, spec: 경계줄.spec, 맥: 경계줄.맥, 코치판정: 경계줄.판정, 코치: { 갈래: '없음', 노트: '없음' }, 코치노트: '없음' });
  const 저장 = 행('a', '저장된 글'), 새 = 행('b', '새 글');
  const 저장답 = { 노트: '길이', 끝맺음_바랄것: '해당없음', 빠진말: '', 확신: '높음', 까닭: '저장된 Claude 채점', 기준밖: '' };
  장부.남기기(장부.열쇠(o, '대표노트-채점', 대표.답꼴, 저장.글), 저장답);
  const 보조부름 = [];
  const 보조함수 = async (r) => { 보조부름.push(r.id); return { resolved: true, by: 'L1_판단모델', 답: { 노트: '없음', 끝맺음_바랄것: '해당없음', 빠진말: '', 확신: '높음', 까닭: 'L1', 기준밖: '' } }; };
  const 묻은 = [];
  const 묻기함수 = async (oo, 장, 글, 꼴, 용도) => { 묻은.push(글); return { 답: 장.찾기(장.열쇠(oo, 용도, 꼴, 글)) }; };
  const 선확정 = await 대표.채점돌리기([저장, 새], { o, 장부, 메타: 합성.메타, 보조함수, 묻기함수 });
  assert.deepEqual(보조부름, ['b'], '저장된 줄은 L1을 부르지 않는다');
  assert.deepEqual(묻은, ['저장된 글']);
  assert.deepEqual([저장.채점.노트, 저장.채점출처, 새.채점출처], ['길이', undefined, 'L1_판단모델']);
  assert.deepEqual(선확정, { L0: 0, L1: 1, LLM: 1 });
});

// ---------------------------------------------------------------- r3

test('r3 GB11 몽골어대조 CLI: 문자 체계 · 숫자 경고(케이팝 → K-POP, 2027 누락)는 멈추지 않고 경고만 남긴 뒤 LLM 정밀 검수 경로로 간다', (t) => {
  const 선검사 = require('../tools/lib/현지어선검사.js');
  assert.deepEqual(선검사.L0기계파손(['빈 번역']), ['빈 번역']);
  assert.deepEqual(선검사.L0기계파손(['대상 언어(mn) 문자 0자', '핵심 숫자 누락(50)', '제어문자', '미치환 템플릿 변수']), ['제어문자', '미치환 템플릿 변수']);
  assert.deepEqual(선검사.L0기계파손(['길이 극단(원문 12자 · 번역 2자)']), []);
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3b-mn3-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  for (const [ko, mn] of [['케이팝 공연', 'K-POP'], ['50% 할인 행사', 'Тал үнээр хямдарна'], ['2027년 4월 시험', 'Hello exam in April']]) {
    const 장부 = path.join(방, `장부-${ko.length}.jsonl`);
    const 돌림 = spawnSync(process.execPath, [path.join(REPO, 'tools', '몽골어대조.js'), ko, mn], {
      encoding: 'utf8', env: { ...process.env, SYNK_ENABLE_L1_LOCALCHECK: '1', SYNK_MN_LEDGER: 장부, GEMINI_KEY_PATH_FREE: 없는파일, SYNK_DECISION_MODEL: 'off' }, timeout: 60000,
    });
    assert.doesNotMatch(돌림.stdout, /L0 기계 파손/, ko);
    assert.notEqual(돌림.status, 2, ko);
    // 정밀 검수 경로까지 갔다: 이 시험 환경에는 키 파일이 없어 그 단계의 실행 오류로 끝난다.
    assert.match(돌림.stderr, /글 API 키 파일이 없다/, ko);
    assert.equal(fs.existsSync(장부), false, 'L0 경고만으로 장부에 검수 필요를 남기지 않는다');
  }
  const 경고 = spawnSync(process.execPath, [path.join(REPO, 'tools', '몽골어대조.js'), '케이팝 공연', 'K-POP'], {
    encoding: 'utf8', env: { ...process.env, SYNK_ENABLE_L1_LOCALCHECK: '1', SYNK_MN_LEDGER: path.join(방, 'x.jsonl'), GEMINI_KEY_PATH_FREE: 없는파일, SYNK_DECISION_MODEL: 'off' }, timeout: 60000,
  });
  assert.match(경고.stdout, /L0 경고\(멈추지 않음\)/);
});

test('r3 GB4 몽골어대조: --구독 회차는 L1몽골어문법필터에 allowPaid: false를 넘겨 유료 API 키를 고르지 않는다', async () => {
  const 선검사 = require('../tools/lib/현지어선검사.js');
  const 유료만 = { ...유료비학습 };
  const 판 = 기록하는판단({ ok: true, answers: { l0: { score: 3 } } });
  const 막힘 = await 선검사.L1몽골어문법필터('안녕하세요', 'Сайн байна уу', { decide: 판.fn, env: 유료만, allowPaid: false });
  assert.deepEqual([막힘.ok, 막힘.reason, 판.부름.length], [false, 'no_provider_configured', 0]);
  const 열림 = await 선검사.L1몽골어문법필터('안녕하세요', 'Сайн байна уу', { decide: 판.fn, env: 유료만 });
  assert.deepEqual([열림.ok, 판.부름[0].apiKey], [true, 'test-key-paid']);
  // CLI 소스: --구독 회차에서 allowPaid: false를 넘긴다.
  const 소스 = fs.readFileSync(path.join(REPO, 'tools', '몽골어대조.js'), 'utf8');
  assert.match(소스, /L1몽골어문법필터\(ko, mn, 구독문 \? \{ allowPaid: false \} : \{\}\)/);
});

test('r3 B1 현지어 핵심숫자: 뒤에 수량 단위가 붙은 4자리 수(2,000만 원 · 2000달러 · 1999km)는 연도로 보지 않는다', () => {
  const 선검사 = require('../tools/lib/현지어선검사.js');
  for (const 글 of ['상금 2,000만 원', '2000억 규모', '2000달러', '1999km 달리기', '2000 kg', '2010점 만점', '2000일 기념', '2000세', '2000층', '2024호']) {
    assert.deepEqual(선검사.핵심숫자(글), [], 글);
  }
  assert.deepEqual(선검사.핵심숫자('2027년 4월 시험'), ['2027']);
  assert.deepEqual(선검사.핵심숫자('2026 일정 안내'), ['2026'], '띄어 쓴 한 글자 낱말은 단위로 보지 않는다');
  assert.deepEqual(선검사.핵심숫자('2026 marathon'), ['2026']);
  assert.equal(선검사.L0줄검사('상금 2,000만 원', 'Шагнал 20 сая вон', 'mn').통과, true);
});

test('r3 B5 · GB17 L1퀴즈보기판정: 판단모델.js 실제 계약(criteria)으로 통과하고, 한국어 관용구 원문은 싣지 않는다', async (t) => {
  const 판단모델 = require('../tools/lib/판단모델.js');
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3b-quiz3-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 재료 = 퀴즈재료(방);
  재료.퀴즈 = 재료.퀴즈.map((q) => ({ ...q, 관용구: '배꼽시계가 울린다' }));
  const 지금 = Date.parse('2026-12-12T03:00:00Z');
  const 받은 = [];
  // 브리지를 지난 입력을 실제 판단모델.decideChoice의 prepare로 보내 본다(외부 호출 없이 인프로세스 러너로 받는다).
  const decide = (input) => 판단모델.decideChoice({ ...input, provider: 'synk-sovereign', role: '안전게이트', apiKey: undefined, providerMeta: undefined,
    nowMs: 지금, manifest: { syncedAt: 지금, model: { model_id: 'SYNK-Test-1', artifact_sha256: 'a'.repeat(64), effective_retrain_due_at: null } },
    inProcessRunner: async ({ questions }) => { 받은.push(questions); return { answers: { q1: { choice: 'A', confidence: 0.9 }, q2: { choice: 'B', confidence: 0.8 } } }; } });
  const r = await 뜻검사.L1퀴즈보기판정(재료, { decide, env: 무료만 });
  assert.equal(받은.length, 1, r.reason);
  assert.deepEqual(받은[0].q1, { type: 'choice', instructions: 받은[0].q1.instructions, criteria: { A: 'I am hungry', B: 'I am sleepy', C: 'I am angry' } });
  assert.ok(!JSON.stringify(받은[0]).includes('배꼽시계'), '관용구 원문은 L1에 가지 않는다');
  assert.deepEqual(r.items.map((x) => [x.문제, x.고른보기, x.일치]), [[1, 1, true], [2, 2, true]]);
});

test('r3 GB24 L0음향신호판정: 소리 줄기 없는 MP4의 audio-rms {"db": null}은 오류가 아니라 noAudio(정상 통과)다', async (t) => {
  const video = { mode: 'video', file: '/v/silent.mp4', rel: 'silent.mp4' };
  const r = 관문.L0음향신호판정(video, { gateBin: '/bin/gate', spawnFn: () => ({ status: 0, stdout: '{"db":null}' }) });
  assert.deepEqual([r.available, r.noAudio, r.판정], [true, true, '통과']);
  for (const 깨짐 of ['{}', '{"db":[]}', '{"db":"x"}', '{"db":[-20,null]}']) {
    assert.deepEqual(관문.L0음향신호판정(video, { gateBin: '/bin/gate', spawnFn: () => ({ status: 0, stdout: 깨짐 }) }).reason, 'media_gate_bad_output', 깨짐);
  }
  const 들음 = await 관문.defaultListen({ target: video, env: {}, gateBin: '/bin/gate', spawnFn: () => ({ status: 0, stdout: '{"db":null}' }) });
  assert.equal(들음.noAudio, true);
  // audioAuditFindings에서도 걸림 없이 넘어가고, CLI는 종료 0이다.
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3b-audio3-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 편 = path.join(방, 'LAB_시험_20261212');
  fs.mkdirSync(path.join(편, '게시'), { recursive: true });
  const mp4 = path.join(편, '게시', 'video.mp4');
  fs.writeFileSync(mp4, 'mp4');
  const 기준 = 관문.REF_SPECS.map((s) => { const p = path.join(방, s.name); fs.writeFileSync(p, s.name); return { path: p, expect: s.expect }; });
  const listen = (opts) => 관문.defaultListen({ ...opts, env: {}, gateBin: '/bin/gate', spawnFn: () => ({ status: 0, stdout: '{"db":null}' }) });
  const f = await 관문.audioAuditFindings({ dir: 편, name: 'LAB_시험_20261212', prep: { 브랜드: 'LAB' } }, [mp4], { listen, refFiles: 기준 });
  assert.deepEqual(f, []);
  const gate = path.join(방, 'gate.cjs');
  fs.writeFileSync(gate, "#!/usr/bin/env node\nprocess.stdout.write('{\"db\":null}');\n");
  fs.chmodSync(gate, 0o755);
  if (process.platform !== 'win32') {
    const 돌림 = spawnSync(process.execPath, [path.join(REPO, 'tools', 'lib', '오디오청취관문.js'), mp4], {
      encoding: 'utf8', env: { ...process.env, SYNK_MEDIA_GATE_BIN: gate, SYNK_AUDIO_LLM_EAR: '0', SYNK_AGY_BIN: '' }, timeout: 60000 });
    assert.equal(돌림.status, 0, 돌림.stdout + 돌림.stderr);
    assert.match(돌림.stdout, /소리 줄기가 없다/);
  }
});

test('r3 GB9 audioAuditFindings: opts.useLlmEar를 듣기에 그대로 넘긴다', async (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-3b-audio4-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 편 = path.join(방, 'LAB_시험_20261212');
  fs.mkdirSync(path.join(편, '게시'), { recursive: true });
  const mp4 = path.join(편, '게시', 'video.mp4');
  fs.writeFileSync(mp4, 'mp4');
  const bundle = { dir: 편, name: 'LAB_시험_20261212', prep: { 브랜드: 'LAB' } };
  const 기준 = 관문.REF_SPECS.map((s) => { const p = path.join(방, s.name); fs.writeFileSync(p, s.name); return { path: p, expect: s.expect }; });
  const 받은 = [];
  const listen = async (opts) => { 받은.push(opts.useLlmEar); return { noAudio: true }; };
  await 관문.audioAuditFindings(bundle, [mp4], { listen, refFiles: 기준, useLlmEar: true });
  await 관문.audioAuditFindings(bundle, [mp4], { listen, refFiles: 기준 });
  assert.deepEqual(받은, [true, false]);
});

test('r3 GB19 보고글: 선확정이 있으면 합격선 옆에 판단에 쓴 독립셈 일치율 · 표본 수를 적어 전체 일치율과 모순되지 않는다', () => {
  const 줄 = (맞댐, 더 = {}) => ({ 맞댐, 코치노트: '없음', 채점노트: '없음', ...더 });
  const 줄들 = [...Array.from({ length: 8 }, () => 줄('일치', { 채점출처: 'L0_드라마판정' })), 줄('일치'), 줄('놓침', { 채점노트: '길이' }), 줄('놓침', { 채점노트: '길이' })];
  const { 셈, 독립셈, 합격선 } = 대표.결과셈(줄들);
  const 결과 = { 메타: { 출처: '합성' }, 셈, 독립셈, 합격선, 만든때: 'x', 판: { 채점모델: 'm', 노력: 'high', 둘째: '없음', 판정판: 'v', 대사판: 'h' },
    토큰: { 호출: 0, 다시씀: 0, 입력: 0, 캐시읽기: 0, 캐시쓰기: 0, 출력: 0 }, 어림USD: 0, 줄들: [], 선확정: { L0: 8, L1: 0, LLM: 3 } };
  const 글 = 대표.보고글(결과);
  const 일치줄 = 글.split('\n').find((x) => x.startsWith('- 일치:'));
  assert.match(일치줄, /9개\(81\.8%, 선확정 줄 포함 전체\)/);
  assert.match(일치줄, /Claude 독립 채점 3개 중 1개\(33\.3%\) 기준으로 넘지 못했다/);
  // 선확정이 없으면 예전 문장 그대로다.
  const 전부 = 대표.결과셈(줄들.map(({ 채점출처, ...r }) => r));
  const 글2 = 대표.보고글({ ...결과, ...전부, 선확정: null });
  assert.doesNotMatch(글2, /독립 채점 .* 기준으로/);
});

test('r3 GB20 · GB21 회차재기: 이월한 판정의 사용량은 0이고, 브랜드 여부나 묶음이 바뀐 문항은 이월하지 않는다', async () => {
  const 앞시각 = Date.parse('2026-12-05T00:00:00Z');
  const 판 = (id, 글, 더 = {}) => ({ 질문: id, 브랜드: false, 답없음: false, 언급: true, 인용: false, 검색에걸림: false, 출처수: 1, 글해시: AI재기.글해시(글), 묶음: 'PULSE',
    잰시각: new Date(앞시각).toISOString(), 사용: { 입력: 900, 출력: 400, 검색: 3 }, ...더 });
  const 질문들 = [
    { id: 'K01', 묶음: 'PULSE', 글: '그대로', 정적: true },
    { id: 'K02', 묶음: '마린', 글: '묶음이 바뀜', 정적: true },
    { id: 'B03', 묶음: '브랜드', 글: '브랜드가 됨', 정적: true },
    { id: 'K04', 묶음: 'PULSE', 글: '묶음 칸 없는 옛 판정', 정적: true },
  ];
  const 이전결과 = { 날: '2026-12-05', 서비스: [{ 이름: 'Claude', 판정들: [판('K01', '그대로'), 판('K02', '묶음이 바뀜'), 판('B03', '브랜드가 됨'), 판('K04', '묶음 칸 없는 옛 판정', { 묶음: undefined })] }] };
  const 물음 = [];
  const 묻기 = { Claude: async (q) => { 물음.push(q.id); return { 답: '짧음', 인용주소: [], 검색주소: [], 사용: { 입력: 10, 출력: 5, 검색: 1 } }; } };
  const r = await AI재기.회차재기({ 날: '2026-12-06', 질문들, 묻기, 쉬기: async () => {}, 이전결과, 현재시각: 앞시각 + 864e5 });
  assert.deepEqual(물음, ['K02', 'B03', 'K04']);
  const c = r.서비스[0];
  const 이월 = c.판정들.find((p) => p.재사용);
  assert.deepEqual([이월.질문, 이월.사용], ['K01', { 입력: 0, 출력: 0, 검색: 0 }]);
  assert.deepEqual(c.사용, { 입력: 30, 출력: 15, 검색: 3 }, '이번 회차 실제 호출 셋의 사용량만 더한다');
  assert.equal(c.판정들.find((p) => p.질문 === 'K02').묶음, '마린', '새 판정에는 묶음을 남긴다');
});
