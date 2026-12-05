'use strict';
// ㉕ 오디오 청취(12-02, SCHEMA_VERSION 5) — 구독 통로 네온(agy gemini-4-neon-medium)에게 BGM 없는 순수 목소리 wav(없으면 최종본 mp4 소리)를
// 양극단 기준 3개(정상 둘 + 불량 하나)와 이름을 가려 블라인드로 섞어(한 번에 대상 3개 + 기준 3개, 대상과 바이트가 같은 기준은 뺀다) 빈 임시방에서
// 직접 듣게 해 파일마다 들린말 · 속도 · 음질 · 판정을 받는다. 정상 기준 불합격 · 불량 기준 통과/확인 · 빠짐이면 순서를 바꿔 한 번 더 듣고,
// 그래도 어긋나면 그 회차를 믿지 않는다. 기준이 맞을 때 대상이 불합격이면 그 대상 하나와 기준 셋만 순서를 바꿔 한 번 더 듣고(확인 청취),
// 둘 다 불합격이면 편 전체를 불합격으로, 판정이 갈리면 그 대상을 「확인」으로 둔다.
// 실제 agy · 로그인 · ffmpeg · 네트워크는 쓰지 않는다: 듣기(listen) · agy 실행(runAgy) · 소리 뽑기(extract)를 스텁으로 바꾸거나
// SYNK_AGY_BIN에 가짜 agy(.js)를 끼우고, 구독 설정과 계정 기억은 임시 파일만 읽고 쓴다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 정책 = require('../tools/모델정책.js');
const 호출 = require('../tools/lib/제미나이호출.js');
const 관문 = require('../tools/lib/오디오청취관문.js');

const flash = 'gemini-3.8-flash';
const codes = (list) => list.map((f) => `${f.level}:${f.code}`);
const 기본계정 = Object.freeze({ 이름: '기본', 집: null });

// 이 파일 동안 agy 설정 · 계정 기억 · 끄기 변수를 임시 자리로 돌린다(이 PC의 실제 설정과 기억을 읽거나 고치지 않는다)
const 바깥 = fs.mkdtempSync(path.join(os.tmpdir(), '오디오청취-환경-'));
const 환경이름 = ['SYNK_AGY_SETTINGS', 'SYNK_AGY_ACCOUNTS_CACHE', 'SYNK_AGY_BIN', 'SYNK_AGY_ACCOUNT', 'SYNK_AGY_ACCOUNTS_DIR', 'SYNK_오디오청취', 'GEMINI_API_KEY'];
const 옛환경 = Object.fromEntries(환경이름.map((k) => [k, process.env[k]]));
const 설정파일 = path.join(바깥, 'settings.json');
test.before(() => {
  fs.writeFileSync(설정파일, '{}');
  process.env.SYNK_AGY_SETTINGS = 설정파일;
  process.env.SYNK_AGY_ACCOUNTS_CACHE = path.join(바깥, 'accounts.json');
  for (const k of ['SYNK_AGY_BIN', 'SYNK_AGY_ACCOUNT', 'SYNK_AGY_ACCOUNTS_DIR']) delete process.env[k];
});
test.after(() => {
  for (const [k, v] of Object.entries(옛환경)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  fs.rmSync(바깥, { recursive: true, force: true });
});
test.beforeEach(() => { delete process.env.SYNK_오디오청취; fs.writeFileSync(설정파일, '{}'); });

// 편 폴더 하나를 임시로 만든다. vo를 주면 remotion/public/vo/<id>.wav로 순수 목소리를 깐다(값이 바이트).
function 편만들기(t, { name = 'LAB_시험_20261202', prep = { 브랜드: 'LAB' }, 영상 = '첫 판 영상 바이트', vo = null, 영상들 = null } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '오디오청취-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, name);
  fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
  const video = path.join(dir, '게시', 'final.mp4');
  fs.writeFileSync(video, 영상);
  const videos = [video];
  for (const [rel, bytes] of Object.entries(영상들 || {})) {
    const f = path.join(dir, '게시', rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, bytes);
    videos.push(f);
  }
  const voDir = path.join(dir, 'remotion', 'public', 'vo');
  const wavs = {};
  if (vo) {
    fs.mkdirSync(voDir, { recursive: true });
    for (const [id, bytes] of Object.entries(vo)) { wavs[id] = path.join(voDir, `${id}.wav`); fs.writeFileSync(wavs[id], bytes); }
    fs.writeFileSync(path.join(voDir, 'vo.json'), '{"lines":[]}');
  }
  return { bundle: { dir, name, prep: { ...prep }, repo: root }, video, videos, voDir, wavs, cache: path.join(dir, '게시', 관문.CACHE_NAME) };
}

// 부를 때마다 답을 돌려주고 받은 인자를 쌓는 가짜 듣기
function 가짜듣기(답) {
  const 받은 = [];
  const fn = async (arg) => { 받은.push(arg); if (답 instanceof Error) throw 답; return typeof 답 === 'function' ? 답(arg) : 답; };
  return { fn, 받은 };
}

// 파일 내용에 BROKEN이 있으면 불합격, SLOWISH면 확인, 그 밖은 통과로 답하는 파일별 판정(들린말은 파일 내용 그대로)
const 판정하기 = (names, 내용) => ({
  결과: names.map((n) => {
    const s = 내용[n] || '';
    const 들린말 = s.slice(0, 60);
    if (s.includes('BROKEN')) return { 파일: n, 들린말, 속도: '과도하게느림', 음질: '기계음왜곡또는깨짐', 자연스러움_10점: 2, 판정: '불합격', 이유: '물먹은 듯 울리고 부르르 떨리며 축 늘어진다' };
    if (s.includes('SLOWISH')) return { 파일: n, 들린말, 속도: '약간느림', 음질: '깨끗함', 자연스러움_10점: 7, 판정: '확인', 이유: '조금 느리다' };
    return { 파일: n, 들린말, 속도: '정상', 음질: '깨끗함', 자연스러움_10점: 9.5, 판정: '통과', 이유: '자연스럽다' };
  }),
});

/* agy받기와 같은 꼴의 가짜 runAgy — 임시방의 파일 · 스키마 · 지시문 · 환경을 기록하고 init/result/닫기를 돌려준다.
 * response를 주면 구조화 출력 대신 글 답을 돌려준다(함수면 (names, 내용) → 글). */
function 가짜실행({ 답 = 판정하기, status = 'SUCCESS', initModel = 'gemini-4-neon-medium', throws = null, response } = {}) {
  const 받은 = [];
  let 닫힘 = 0;
  const fn = async (arg) => {
    const names = fs.readdirSync(arg.cwd).filter((n) => n !== 'schema.json').sort();
    const 내용 = Object.fromEntries(names.map((n) => [n, fs.readFileSync(path.join(arg.cwd, n), 'utf8')]));
    const sf = arg.args[arg.args.indexOf('--json-schema') + 1];
    받은.push({ ...arg, names, 내용, 스키마: JSON.parse(fs.readFileSync(sf, 'utf8')), 지시: JSON.parse(arg.input).message.content });
    if (throws) throw throws;
    const 글답 = typeof response === 'function' ? response(names, 내용) : response;
    const result = { status, ...(status === 'SUCCESS' ? {} : { error: '가짜 몫 초과' }), ...(response !== undefined ? { response: 글답 } : { structured_output: 답(names, 내용) }) };
    return { init: { model: initModel }, result, 닫기: async () => { 닫힘 += 1; return false; } };
  };
  return { fn, 받은, 닫힘: () => 닫힘 };
}

// 시험용 양극단 기준 셋 — 실제 기준과 같은 이름에 글 바이트를 깐다(가짜 판정이 BROKEN · SLOWISH를 읽는다). 불량 기준은 BROKEN을 품어
// 가짜 판정이 불합격으로 답하므로 양방향 자가 검증을 통과한다. 내용으로 바꿔 끼운다.
const 기준기본 = Object.freeze({ ref_ok_female: 'REF 여자 정상', ref_ok_male: 'REF 남자 정상', ref_broken_slowdown: 'BROKEN REF 0.52배속' });
const 기준판정 = Object.freeze({ ref_ok_female: '통과', ref_ok_male: '통과', ref_broken_slowdown: '불합격' });
function 기준만들기(t, 내용 = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '오디오청취-기준-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return Object.entries({ ...기준기본, ...내용 }).map(([id, bytes]) => {
    const f = path.join(dir, `${id}.wav`);
    fs.writeFileSync(f, bytes);
    return f;
  });
}
const 클립들 = (n) => Array.from({ length: n }, (_, i) => `clip_${i + 1}.wav`);
const 판정표 = (결과) => Object.fromEntries((결과 || []).map((x) => [x.id, x.판정]));

const 통과 = { 판정: '통과', 기계음_왜곡: false, 과도한_감속: false, 발음_깨짐_잡음: false, 요약: '목소리가 자연스럽다.', 문제구간: [] };
const 불합격 = {
  판정: '불합격', 기계음_왜곡: true, 과도한_감속: true, 발음_깨짐_잡음: false,
  요약: '배우는 말 목소리가 물먹은 듯 울리고 0.6배속처럼 늘어진다.',
  문제구간: [
    { 시각: 'm1', 종류: '기계음_왜곡', 설명: '「감사합니다」가 떨린다' },
    { 시각: 'm2', 종류: '과도한_감속', 설명: '둘째 번이 축 늘어진다' },
    { 시각: 'm3', 종류: '기계음_왜곡', 설명: '금속성 울림' },
    { 시각: 'm4', 종류: '과도한_감속', 설명: '끝 줄도 느리다' },
  ],
};
const 확인 = { 판정: '확인', 기계음_왜곡: false, 과도한_감속: false, 발음_깨짐_잡음: false, 요약: '둘째 번이 조금 느리게 들린다.', 문제구간: [{ 시각: 'm2', 종류: '약간느림', 설명: '살짝 늘어짐' }] };

/* ── 제미나이호출.js opts.parts(무료 API 첨부) — 12-02 확장 유지 ── */

test('제미나이 호출 — opts.parts를 주면 지시문 뒤에 첨부(inlineData)를 함께 싣고, 없으면 예전처럼 글 한 조각만 보낸다', async (t) => {
  t.mock.method(정책, '제미나이헤더', async () => ({ 'content-type': 'application/json' }));
  const 받은 = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    받은.push(JSON.parse(init.body));
    return { ok: true, status: 200, json: async () => ({ modelVersion: flash, candidates: [{ content: { parts: [{ text: '{"결과":[]}' }] }, finishReason: 'STOP' }] }) };
  });
  const 소리 = { inlineData: { mimeType: 'audio/mp3', data: 'QUJD' } };
  const r = await 호출.제미나이(null, flash, '들어 보고 판정해', { parts: [소리], schema: 관문.RESPONSE_SCHEMA, thinking: 'low', 상세: true });
  assert.equal(r.text, '{"결과":[]}');
  assert.deepEqual(받은[0].contents, [{ role: 'user', parts: [{ text: '들어 보고 판정해' }, 소리] }]);
  assert.equal(받은[0].generationConfig.thinkingConfig.thinkingLevel, 'low');
  assert.deepEqual(받은[0].generationConfig.responseSchema.required, ['결과']);
  await 호출.제미나이(null, flash, '글만', {});
  await 호출.제미나이(null, flash, '빈 첨부', { parts: [] });
  assert.deepEqual(받은[1].contents, [{ role: 'user', parts: [{ text: '글만' }] }]);
  assert.deepEqual(받은[2].contents, [{ role: 'user', parts: [{ text: '빈 첨부' }] }], '빈 배열은 첨부 없음과 같다');
});

test('제미나이 호출 — 첨부가 있으면 무료 몫 429에서도 구독 통로(글만 넘김)로 넘기지 않고 무료 API 재시도까지만 한다', async (t) => {
  t.mock.method(정책, '제미나이헤더', async () => ({ 'content-type': 'application/json' }));
  const 하루몫 = { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded. Please retry in 23h7m.' } };
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 429, json: async () => 하루몫 }));
  let 구독 = 0;
  await assert.rejects(
    호출.제미나이(null, flash, '듣기', { parts: [{ inlineData: { mimeType: 'audio/mp3', data: 'QUJD' } }], 구독대체: true, 구독호출: async () => { 구독 += 1; return { text: '안 들은 답' }; }, 환경: {}, 재시도지연: [0, 0] }),
    /^Error: 429/,
  );
  assert.equal(구독, 0, '첨부 없이 지시문만 넘기면 듣지 않은 답이 돌아온다');
  assert.equal(fetch.mock.callCount(), 3, '무료 API 재시도(두 번)까지는 한다');
  assert.equal(호출.구독대체허용({ 구독대체: true, parts: [{ inlineData: {} }] }, '글', {}), false);
  assert.equal(호출.구독대체허용({ 구독대체: true, parts: [] }, '글', {}), true, '빈 첨부는 예전과 같다');
});

/* ── 들을 대상 모으기 ── */

test('대상 — vo/*.wav가 있으면 목소리 판 하나(빈 파일 · wav 아닌 파일 뺌), 없으면 최종본 영상마다 한 판', (t) => {
  const 편 = 편만들기(t, { vo: { m1: 'aaa', m2: 'bb', 빈: '' }, 영상들: { '01-youtube/video.mp4': '둘째 영상' } });
  const [vo, ...rest] = 관문.collectAudioTargets(편.bundle, 편.videos);
  assert.equal(rest.length, 0);
  assert.equal(vo.mode, 'vo');
  assert.deepEqual(vo.files.map((f) => [f.id, f.rel]), [['m1', 'remotion/public/vo/m1.wav'], ['m2', 'remotion/public/vo/m2.wav']]);
  assert.equal(vo.files[0].path, 편.wavs.m1);
  const 없음 = 편만들기(t);
  const extra = path.join(없음.bundle.dir, '게시', 'b.mp4');
  fs.writeFileSync(extra, 'b');
  assert.deepEqual(관문.collectAudioTargets(없음.bundle, [없음.video, extra, 없음.video, path.join(없음.bundle.dir, '없는.mp4')]),
    [{ mode: 'video', file: 없음.video, rel: '게시/final.mp4' }, { mode: 'video', file: extra, rel: '게시/b.mp4' }]);
});

test('대상 — 12개가 넘으면 큰 파일부터 12개를 고르고 순서는 원래대로, voiceList(문자열 · voiceFiles 객체)와 준비.json 「목소리」를 따른다', (t) => {
  const 크기 = [500, 100, 900, 50, 800, 700, 600, 400, 300, 200, 1000, 1100, 1200, 1300];
  const vo = Object.fromEntries(크기.map((n, i) => [`a${String(i + 1).padStart(2, '0')}`, 'x'.repeat(n)]));
  const 편 = 편만들기(t, { vo });
  const [tg] = 관문.collectAudioTargets(편.bundle, [편.video]);
  assert.equal(tg.files.length, 12);
  assert.equal(tg.뺀수, 2);
  assert.deepEqual(tg.files.map((f) => f.id), ['a01', 'a03', 'a05', 'a06', 'a07', 'a08', 'a09', 'a10', 'a11', 'a12', 'a13', 'a14'], '가장 작은 a02(100) · a04(50)를 뺀다');
  // voiceList를 주면 그 목록만(다른 폴더의 목소리도 받는다)
  const 음성 = path.join(편.bundle.dir, '음성');
  fs.mkdirSync(음성);
  fs.writeFileSync(path.join(음성, 'n1.wav'), 'n1');
  const [목록] = 관문.collectAudioTargets(편.bundle, [편.video], { voiceList: [{ wav: path.join(음성, 'n1.wav'), json: null, id: 'n1' }, 편.wavs.a02, path.join(음성, '없는.wav')] });
  assert.deepEqual(목록.files.map((f) => f.rel), ['음성/n1.wav', 'remotion/public/vo/a02.wav']);
  // 빈 voiceList는 스스로 찾는다 · 준비.json 「목소리」가 있으면 그것만
  assert.equal(관문.collectAudioTargets(편.bundle, [편.video], { voiceList: [] })[0].files.length, 12);
  편.bundle.prep.목소리 = ['음성'];
  assert.deepEqual(관문.collectAudioTargets(편.bundle, [편.video])[0].files.map((f) => f.id), ['n1']);
});

/* ── 파일별 판정 모으기 ── */

test('모으기 — 하나라도 불합격(또는 과도하게느림 · 기계음왜곡또는깨짐)이면 전체 불합격, 확인 하나면 확인, 빠진 파일은 확인, 빈 배열은 error', () => {
  const fileMap = { 'clip_01_m1.wav': { id: 'm1', rel: 'remotion/public/vo/m1.wav' }, 'clip_02_m2.wav': { id: 'm2', rel: 'remotion/public/vo/m2.wav' } };
  const 좋음 = (파일) => ({ 파일, 속도: '정상', 음질: '깨끗함', 자연스러움_10점: 9, 판정: '통과', 이유: '자연스럽다' });
  const 모두 = 관문.summarizeClipResults([좋음('clip_01_m1.wav'), 좋음('clip_02_m2.wav')], fileMap);
  assert.equal(모두.판정, '통과');
  assert.deepEqual(모두.문제구간, []);
  assert.match(모두.요약, /순수 목소리 2개를 들었다 — 불합격 0 · 확인 0 · 통과 2/);
  // 판정은 통과라 적었어도 속도가 과도하게느림이면 불합격
  const 느림 = 관문.summarizeClipResults([{ ...좋음('clip_01_m1.wav'), 속도: '과도하게느림', 이유: '축 늘어진다' }, 좋음('./clip_02_m2.wav')], fileMap);
  assert.equal(느림.판정, '불합격');
  assert.equal(느림.과도한_감속, true);
  assert.equal(느림.기계음_왜곡, false);
  assert.deepEqual(느림.문제구간, [{ 시각: 'm1', 종류: '과도한_감속', 설명: '축 늘어진다 자연스러움 9/10' }]);
  const 기계 = 관문.summarizeClipResults([{ ...좋음('clip_01_m1.wav'), 음질: '기계음왜곡또는깨짐', 판정: '불합격', 이유: '물먹은 위상 왜곡' }, { ...좋음('clip_02_m2.wav'), 음질: '기계음왜곡또는깨짐', 판정: '불합격', 이유: '지지직 찢어진다' }], fileMap);
  assert.deepEqual([기계.판정, 기계.기계음_왜곡, 기계.발음_깨짐_잡음], ['불합격', true, true]);
  // 확인 하나 + 빠진 파일 하나 → 확인, 빠진 파일은 「판정이 빠졌다」로 남는다
  const 빠짐 = 관문.summarizeClipResults([{ ...좋음('clip_01_m1.wav'), 판정: '확인', 속도: '약간느림', 이유: '조금 느리다' }], fileMap);
  assert.equal(빠짐.판정, '확인');
  assert.deepEqual(빠짐.문제구간.map((x) => [x.시각, x.종류]), [['m1', '약간느림'], ['m2', '확인']]);
  assert.match(빠짐.문제구간[1].설명, /판정이 빠졌다/);
  assert.equal(빠짐.결과[1].파일, 'remotion/public/vo/m2.wav');
  // 빈 배열 · 배열 아님은 error
  assert.match(관문.summarizeClipResults([], fileMap).error, /비었다/);
  assert.match(관문.summarizeClipResults(undefined, fileMap).error, /비었다/);
});

/* ── 목소리 판(vo) — 감사 흐름 ── */

test('㉕ vo — 순수 목소리를 들려 통과면 걸림 없고, 칸 「vo」에 결합 지문으로 남겨 그대로면 캐시, wav 하나만 바뀌어도 다시 듣는다', async (t) => {
  const 편 = 편만들기(t, { vo: { m1: '첫째', m2: '둘째' } });
  const 듣기 = 가짜듣기({ ...통과, 결과: [] });
  assert.deepEqual(await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 듣기.fn, scriptText: '감사합니다' }), []);
  assert.equal(듣기.받은.length, 1);
  assert.equal(듣기.받은[0].target.mode, 'vo');
  assert.deepEqual(듣기.받은[0].target.files.map((f) => f.id), ['m1', 'm2']);
  assert.equal(듣기.받은[0].videoPath, null);
  assert.equal(듣기.받은[0].scriptText, '감사합니다');
  assert.equal(듣기.받은[0].model, 'gemini-4-neon');
  assert.deepEqual(듣기.받은[0].refFiles.map((x) => x.path), 관문.defaultRefFiles(), 'refFiles가 없으면 기본 기준 셋을 넘긴다');
  assert.deepEqual(듣기.받은[0].refFiles.map((x) => x.expect), ['ok', 'ok', 'broken'], '정상 · 불량 구분도 함께 넘긴다');
  const 남김 = JSON.parse(fs.readFileSync(편.cache, 'utf8'));
  const 칸 = 남김.파일[관문.VO_KEY];
  assert.equal(칸.판정, '통과');
  assert.equal(칸.mode, 'vo');
  assert.equal(칸.model, 'gemini-4-neon');
  assert.equal(칸.schemaVersion, 5);
  assert.equal(칸.확인청취, undefined, '불합격이 없으면 확인 청취 칸이 없다');
  assert.deepEqual(칸.대상, ['remotion/public/vo/m1.wav', 'remotion/public/vo/m2.wav']);
  assert.deepEqual(칸.기준, ['ref_ok_female.wav', 'ref_ok_male.wav', 'ref_broken_slowdown.wav']);
  assert.equal(칸.기준지문, 관문.기준지문(관문.기준준비()));
  assert.match(칸.기준지문, /^[0-9a-f]{64}$/);
  assert.equal(칸.sha256, 관문.목소리지문(듣기.받은[0].target.files));
  assert.equal(남김.파일['게시/final.mp4'], undefined, '목소리가 있으면 최종본은 따로 듣지 않는다');
  // 그대로면 캐시 히트 — 최종본 영상만 다시 렌더해도 목소리가 같으면 다시 듣지 않는다
  fs.writeFileSync(편.video, '다시 렌더한 영상');
  assert.deepEqual(await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 듣기.fn }), []);
  assert.equal(듣기.받은.length, 1, '캐시 히트');
  // wav 하나만 바뀌어도 다시 듣는다
  fs.writeFileSync(편.wavs.m2, '둘째를 다시 구움');
  await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 듣기.fn });
  assert.equal(듣기.받은.length, 2);
  // wav가 하나 늘어도(목록이 바뀌면) 다시 듣는다
  fs.writeFileSync(path.join(편.voDir, 'm3.wav'), '셋째');
  await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 듣기.fn });
  assert.equal(듣기.받은.length, 3);
  await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 듣기.fn });
  assert.equal(듣기.받은.length, 3, '바뀐 뒤 다시 캐시 히트');
  // 스키마 판 4(불합격을 따로 다시 듣지 않던 시절)의 칸은 쓰지 않는다
  const 옛 = JSON.parse(fs.readFileSync(편.cache, 'utf8'));
  옛.파일.vo.schemaVersion = 4;
  fs.writeFileSync(편.cache, JSON.stringify(옛));
  await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 듣기.fn });
  assert.equal(듣기.받은.length, 4);
  // 기준 wav가 바뀌어도(기준지문이 다르면) 다시 듣는다
  const 새기준 = 기준만들기(t, { ref_ok_male: 'REF 남자 정상 다시 구움' });
  await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 듣기.fn, refFiles: 새기준 });
  assert.equal(듣기.받은.length, 5);
  assert.deepEqual(듣기.받은[4].refFiles, 새기준.map((p) => ({ path: p, expect: /broken/.test(path.basename(p)) ? 'broken' : 'ok' })));
  await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 듣기.fn, refFiles: 새기준 });
  assert.equal(듣기.받은.length, 5, '같은 기준이면 캐시 히트');
  // 같은 wav라도 정상 · 불량 구분이 바뀌면 기준지문이 달라 다시 듣는다
  await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 듣기.fn, refFiles: 새기준.map((p) => ({ path: p, expect: 'ok' })) });
  assert.equal(듣기.받은.length, 6);
  assert.deepEqual(fs.readdirSync(path.dirname(편.cache)).filter((n) => n.endsWith('.tmp')), [], '임시 파일이 남지 않는다');
});

test('㉕ vo — 여러 wav 가운데 하나만 깨져도 따로 다시 들어 확정되면 편 전체가 불합격(구독 경로 runAgy 주입, 12-02 편은 고칠 것), 깨진 파일 이름과 까닭을 보인다', async (t) => {
  const 편 = 편만들기(t, { name: 'LAB_연말인사_mn_20261202', vo: { g1: '정상 목소리', m1: 'BROKEN 0.495배속', m2: '정상 목소리 둘' } });
  const 기준 = 기준만들기(t);
  const 실행 = 가짜실행();
  const r = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual(codes(r), ['고칠 것:audio-audit']);
  assert.equal(r[0].where, '오디오 청취 순수 목소리 3개');
  assert.match(r[0].message, /AI가 순수 목소리 wav를 듣고 불합격으로 판정했다\(기계음 왜곡 · 과도한 감속\)/);
  assert.match(r[0].message, /순수 목소리 3개를 들었다 — 불합격 1 · 확인 0 · 통과 2\. 정상 기준 목소리 2개와 불량 기준 목소리 1개를 이름을 가려 섞어 들었고, 기준 자가 검증\(정상은 불합격이 아니고 불량은 불합격\)을 모두 통과했다/);
  assert.match(r[0].message, /문제 구간: m1 과도한_감속·기계음_왜곡\(물먹은 듯 울리고 부르르 떨리며 축 늘어진다 자연스러움 2\/10\)/);
  assert.match(r[0].message, /의도한 소리면 준비\.json 「오디오청취판단」에 까닭/);
  assert.match(r[0].message, /불합격으로 들린 1개는 따로 한 번 더 들었다\(확정 1 · 뒤집힘 0\)/);
  assert.equal(실행.받은.length, 2, '목소리 셋과 기준 셋을 한 번에 듣고, 불합격 m1만 기준 셋과 따로 한 번 더 듣는다');
  assert.deepEqual(Object.values(실행.받은[1].내용).sort(), ['BROKEN 0.495배속', ...Object.values(기준기본)].sort(), '확인 청취는 대상 하나 + 기준 셋');
  const 받은 = 실행.받은[0];
  assert.deepEqual(받은.names, 클립들(6), '대상 3 + 기준 3을 clip_1 … clip_6으로 이름을 가린다');
  assert.deepEqual(Object.values(받은.내용).sort(), ['정상 목소리', 'BROKEN 0.495배속', '정상 목소리 둘', ...Object.values(기준기본)].sort(), '원본 wav를 그대로 복사한다');
  assert.doesNotMatch(받은.지시, /g1|m1|m2|ref_|remotion/, '지시문에 원래 이름 · 기준 여부가 드러나지 않는다');
  const 칸 = JSON.parse(fs.readFileSync(편.cache, 'utf8')).파일.vo;
  assert.equal(칸.판정, '불합격');
  assert.equal(칸.modelVersion, 'gemini-4-neon-medium');
  assert.equal(칸.호출, 2, '묶음 판 + 확인 청취');
  assert.equal(칸.재시도, undefined, '기준이 한 번에 맞으면 다시 듣지 않는다');
  assert.deepEqual(칸.확인청취, { 확정: 1, 뒤집힘: 0 });
  const m1 = 칸.결과.find((x) => x.id === 'm1');
  assert.deepEqual(m1.확인청취, { 판정: '불합격', 자연스러움_10점: 2, 이유: '물먹은 듯 울리고 부르르 떨리며 축 늘어진다' });
  assert.deepEqual(m1.묶음판정, { 판정: '불합격', 자연스러움_10점: 2 });
  assert.deepEqual(칸.기준, ['ref_ok_female.wav', 'ref_ok_male.wav', 'ref_broken_slowdown.wav']);
  assert.deepEqual(판정표(칸.결과), { g1: '통과', m1: '불합격', m2: '통과' }, '편 판정에는 대상만 들어간다');
  assert.deepEqual(Object.fromEntries(칸.결과.map((x) => [x.id, x.파일])), { g1: 'remotion/public/vo/g1.wav', m1: 'remotion/public/vo/m1.wav', m2: 'remotion/public/vo/m2.wav' });
  assert.deepEqual(판정표(칸.기준결과), 기준판정, '불량 기준은 불합격으로 잡혀야 자가 검증을 통과한다');
  assert.ok(칸.기준결과.every((x) => x.ref === true));
  assert.deepEqual(Object.fromEntries(칸.기준결과.map((x) => [x.id, x.expect])), { ref_ok_female: 'ok', ref_ok_male: 'ok', ref_broken_slowdown: 'broken' });
  // 고친 wav로 다시 구우면 다시 듣고 통과
  fs.writeFileSync(편.wavs.m1, 'Typecast tempo 0.85로 다시 구움');
  assert.deepEqual(await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 }), []);
  assert.equal(실행.받은.length, 3, '불합격이 없으면 확인 청취도 없다');
  assert.deepEqual(실행.받은[2].names, 클립들(6));
});

test('㉕ 불합격 — 12-02 앞에 만든 편은 확인할 것, 「오디오청취판단」 까닭이 있으면 확인할 것으로 내리고 까닭을 글 끝에 붙인다', async (t) => {
  const 옛편 = 편만들기(t, { name: 'LAB_집에가고싶어_mn_20261201', vo: { m1: 'x' } });
  const r = await 관문.audioAuditFindings(옛편.bundle, [옛편.video], { listen: 가짜듣기(불합격).fn });
  assert.deepEqual(codes(r), ['확인할 것:audio-audit']);
  assert.match(r[0].message, /m1 기계음_왜곡\(「감사합니다」가 떨린다\) · m2 과도한_감속\(둘째 번이 축 늘어진다\) · m3 기계음_왜곡\(금속성 울림\) 외 1곳/);
  assert.doesNotMatch(r[0].message, /끝 줄도 느리다/);
  const 까닭편 = 편만들기(t, { prep: { 브랜드: 'LAB', 오디오청취판단: '로봇 역 목소리를 일부러 금속성으로 걸었다' }, vo: { m1: 'x' } });
  const 까닭 = await 관문.audioAuditFindings(까닭편.bundle, [까닭편.video], { listen: 가짜듣기(불합격).fn });
  assert.deepEqual(codes(까닭), ['확인할 것:audio-audit']);
  assert.match(까닭[0].message, / · 「오디오청취판단」: 로봇 역 목소리를 일부러 금속성으로 걸었다$/);
  assert.doesNotMatch(까닭[0].message, /의도한 소리면/);
});

test('㉕ 확인 — 확인할 것(audio-audit-warn)으로 요약과 문제 구간을 보인다', async (t) => {
  const 편 = 편만들기(t, { vo: { m2: 'x' } });
  const r = await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 가짜듣기(확인).fn });
  assert.deepEqual(codes(r), ['확인할 것:audio-audit-warn']);
  assert.match(r[0].message, /AI가 순수 목소리 wav에서 한 번 더 들어 볼 자리를 짚었다/);
  assert.match(r[0].message, /m2 약간느림\(살짝 늘어짐\)/);
});

/* ── 최종본 판(video) — 순수 목소리가 없는 편 ── */

test('㉕ video — vo가 없는 편(직접 녹음 synkbrief 등)은 최종본마다 한 판씩 듣고, 영상 상대 경로 칸에 영상 SHA-256으로 남긴다', async (t) => {
  const 편 = 편만들기(t, { name: 'synkbrief_시험_20261202', prep: { 브랜드: 'synkbrief' }, 영상들: { '01-youtube/video.mp4': '유튜브 판' } });
  const 듣기 = 가짜듣기((arg) => (arg.target.rel === '게시/final.mp4' ? 통과 : 불합격));
  const r = await 관문.audioAuditFindings(편.bundle, 편.videos, { listen: 듣기.fn });
  assert.deepEqual(듣기.받은.map((a) => [a.target.mode, a.target.rel, a.videoPath === a.target.file]), [['video', '게시/final.mp4', true], ['video', '게시/01-youtube/video.mp4', true]]);
  assert.deepEqual(codes(r), ['고칠 것:audio-audit']);
  assert.equal(r[0].where, '오디오 청취 01-youtube/video.mp4');
  assert.match(r[0].message, /AI가 최종본 소리를 듣고 불합격/);
  const 남김 = JSON.parse(fs.readFileSync(편.cache, 'utf8')).파일;
  assert.equal(남김['게시/final.mp4'].sha256, 관문.sha256(편.video));
  assert.equal(남김['게시/final.mp4'].mode, 'video');
  assert.equal(남김.vo, undefined);
  await 관문.audioAuditFindings(편.bundle, 편.videos, { listen: 듣기.fn });
  assert.equal(듣기.받은.length, 2, '같은 영상은 캐시');
  fs.writeFileSync(편.video, '고쳐 렌더한 영상');
  await 관문.audioAuditFindings(편.bundle, 편.videos, { listen: 듣기.fn });
  assert.equal(듣기.받은.length, 3, '바뀐 영상만 다시 듣는다');
});

test('기본 듣기 video — 최종본에서 final_mix.wav를 임시방에 뽑아 기준 셋과 섞어 들려주고, 소리 줄기가 없으면 { noAudio }로 agy를 부르지 않는다', async (t) => {
  // 불량 기준만 불합격, 나머지는 모두 「확인」으로 답한다 — 정상 기준의 「확인」은 자가 검증을 통과하고 편 판정에는 섞이지 않는다
  const 실행 = 가짜실행({ 답: (names, 내용) => ({ 결과: names.map((n) => (내용[n].includes('BROKEN') ? 판정하기([n], 내용).결과[0] : { 파일: n, 들린말: '음악 위 대사', 속도: '정상', 음질: '약간어색함', 자연스러움_10점: 7.5, 판정: '확인', 이유: '바탕 음악에 조금 묻힌다' })) }) });
  const 뽑은 = [];
  const 뽑기 = async (video, out) => { 뽑은.push([video, out]); fs.writeFileSync(out, '모노 24kHz'); return { path: out, bytes: 10 }; };
  const 기준 = 기준만들기(t);
  const r = await 관문.defaultListen({ target: { mode: 'video', file: 'C:/편/게시/video.mp4', rel: '게시/video.mp4' }, extract: 뽑기, runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(r.판정, '확인');
  assert.equal(r.unreliable, undefined, '기준의 「확인」은 믿을 수 없음이 아니다');
  assert.equal(뽑은[0][0], 'C:/편/게시/video.mp4');
  assert.equal(path.basename(뽑은[0][1]), 'final_mix.wav');
  assert.equal(fs.existsSync(path.dirname(뽑은[0][1])), false, '뽑은 소리를 둔 임시방도 지운다');
  assert.deepEqual(실행.받은[0].names, 클립들(4), '대상 1(final_mix.wav) + 기준 3');
  assert.ok(Object.values(실행.받은[0].내용).includes('모노 24kHz'), '뽑은 final_mix.wav를 섞어 넣는다');
  assert.match(실행.받은[0].지시, /오디오 파일\(clip_1\.wav, clip_2\.wav, clip_3\.wav, clip_4\.wav\)/);
  assert.doesNotMatch(실행.받은[0].지시, /final_mix/);
  assert.deepEqual(r.문제구간, [{ 시각: '최종본', 종류: '약간어색함', 설명: '바탕 음악에 조금 묻힌다 자연스러움 7.5/10' }], '문제 구간에는 대상만');
  assert.equal(r.결과.length, 1);
  assert.equal(r.결과[0].파일, '게시/video.mp4');
  assert.equal(r.결과[0].들린말, '음악 위 대사');
  assert.match(r.요약, /^최종본 소리를 들었다 — 불합격 0 · 확인 1 · 통과 0\. 정상 기준 목소리 2개와 불량 기준 목소리 1개를/);
  assert.deepEqual(판정표(r.기준결과), { ref_ok_female: '확인', ref_ok_male: '확인', ref_broken_slowdown: '불합격' });
  assert.equal(r.호출, 1);
  assert.equal(fs.existsSync(실행.받은[0].cwd), false, '임시방을 지운다');
  // 기준 없이(refFiles: []) — final_mix.wav 하나만 clip_1.wav로 듣고, 불량이 꼭 있다고 말하지 않는다
  const 홀로 = await 관문.defaultListen({ target: { mode: 'video', file: 'C:/편/게시/video.mp4', rel: '게시/video.mp4' }, extract: 뽑기, runAgy: 실행.fn, 계정: 기본계정, refFiles: [] });
  assert.equal(홀로.판정, '확인');
  assert.deepEqual(실행.받은[1].names, ['clip_1.wav']);
  assert.equal(실행.받은[1].내용['clip_1.wav'], '모노 24kHz');
  assert.match(실행.받은[1].지시, /오디오 파일\(clip_1\.wav\)/);
  assert.match(실행.받은[1].지시, /모두 정상일 수도 있다/);
  assert.doesNotMatch(실행.받은[1].지시, /1개일 수도, 여러 개일 수도/);
  assert.equal(홀로.기준결과, undefined);
  assert.doesNotMatch(홀로.요약, /기준 목소리/);
  // 옛 꼴(videoPath)도 받는다 · 소리 없는 영상
  const 없음 = await 관문.defaultListen({ videoPath: 'x.mp4', extract: async () => ({ noAudio: true }), runAgy: 실행.fn, 계정: 기본계정 });
  assert.deepEqual(없음, { noAudio: true });
  assert.equal(실행.받은.length, 2, '소리 없는 영상은 agy를 부르지 않는다');
  // 뽑기 실패 · 빈 소리는 error
  assert.match((await 관문.defaultListen({ videoPath: 'x.mp4', extract: async () => { throw new Error('ffmpeg 실패: 없음'); }, runAgy: 실행.fn, 계정: 기본계정 })).error, /ffmpeg 실패/);
  assert.match((await 관문.defaultListen({ videoPath: 'x.mp4', extract: async () => ({}), runAgy: 실행.fn, 계정: 기본계정 })).error, /소리를 뽑지 못했다/);
});

/* ── 구독 통로(agy 카본) 호출 ── */

test('기본 듣기 vo — agy를 gemini-4-neon-medium · --sandbox · --json-schema로 빈 임시방에서 부르고, 비밀 환경을 걷고 자동 업데이트를 끄며, 끝나면 닫고 방을 지운다', async (t) => {
  const 편 = 편만들기(t, { vo: { m1: 'BROKEN', 배우는말: '정상' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  const 기준 = 기준만들기(t);
  const 실행 = 가짜실행();
  process.env.GEMINI_API_KEY = 'AIza-test-fake';
  let r;
  try {
    r = await 관문.defaultListen({ target, scriptText: '가'.repeat(1500), runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
  } finally { delete process.env.GEMINI_API_KEY; }
  assert.equal(r.판정, '불합격');
  assert.equal(r.modelVersion, 'gemini-4-neon-medium');
  assert.equal(r.호출, 2, '묶음 판 + 불합격 m1의 확인 청취');
  const 받은 = 실행.받은[0];
  assert.deepEqual(받은.args, ['--input-format', 'stream-json', '--output-format', 'stream-json', '--model', 'gemini-4-neon-medium',
    '--print-timeout', '150s', '--sandbox', '--disable-slash-commands', '--json-schema', path.join(받은.cwd, 'schema.json')], '기본 계정은 --log-file을 붙이지 않는다');
  assert.equal(받은.args.includes('--effort'), false, '수준이 든 slug에는 --effort를 넘기지 않는다');
  assert.equal(받은.제한Ms, 180_000);
  assert.equal(받은.env.AGY_CLI_DISABLE_AUTO_UPDATE, 'true');
  assert.equal(받은.env.GEMINI_API_KEY, undefined, 'API 키를 agy에 넘기지 않는다');
  assert.match(path.basename(받은.cwd), /^synk-agy-review-/);
  assert.equal(path.dirname(받은.cwd), path.resolve(os.tmpdir()));
  assert.deepEqual(받은.names, 클립들(5), '블라인드 이름 — 대상 2 + 기준 3을 순번만 붙인 clip_N으로, 원래 id · 한글 이름은 싣지 않는다');
  assert.ok(Object.values(받은.내용).includes('BROKEN'), '원본 wav를 그대로 복사한다');
  assert.deepEqual(Object.values(받은.내용).sort(), ['BROKEN', '정상', ...Object.values(기준기본)].sort());
  assert.deepEqual(받은.스키마, JSON.parse(JSON.stringify(관문.RESPONSE_SCHEMA)));
  assert.match(받은.지시, /^\[블라인드 음성 품질 검수\] 현재 작업 폴더의 오디오 파일\(clip_1\.wav, clip_2\.wav, clip_3\.wav, clip_4\.wav, clip_5\.wav\)을 read_file 도구로 모두 직접 열어/);
  assert.match(받은.지시, /다른 도구\(명령 실행, 검색 등\)는 절대 쓰지 마라/);
  assert.match(받은.지시, /파일이 서로 뒤바뀌지 않도록, 반드시 각 파일에서 실제로 들린 대사나 소리를 「들린말」에 먼저 정확히 받아 적은 뒤 그 파일의 속도와 음질을 판정하라/);
  assert.match(받은.지시, /한국어 교육용 쇼츠의 캐릭터 대사와 감정 연기 클립이다/);
  assert.match(받은.지시, /정상 목소리와 함께 비정상적으로 늘리거나 기계음으로 망가진 불량 파일이 1개일 수도, 여러 개일 수도 있다/);
  assert.match(받은.지시, /짧은 감탄사·웃음소리·한숨·울먹임·당황한 신음 같은 감정 연기와, 학습용으로 0\.8~0\.95배 정도 또박또박 천천히 읽은 목소리는 정상이다\("통과"\)/);
  assert.match(받은.지시, /진짜 "불합격"은 오직 다음 두 경우다\. ① ffmpeg·타임스트레칭으로 0\.5~0\.65배처럼 심하게 축 늘어지고/);
  assert.match(받은.지시, /② 파일 손상·심한 지지직 노이즈·금속성 로봇 왜곡/);
  assert.match(받은.지시, /가장 심한 1개만 고르지 말고, 이 기준에 해당하는 파일은 빠짐없이 모두 "불합격"으로 판정하라/);
  assert.match(받은.지시, /0\.5~0\.65배처럼 축 늘어져 부자연스러우면 "과도하게느림"/);
  assert.match(받은.지시, /물먹은 듯 울리거나 부르르 떨리는 위상 왜곡/);
  assert.doesNotMatch(받은.지시, /도구 없이 답한다/, '듣기에는 read_file이 필요해 「도구 없이」 머리말을 붙이지 않는다');
  assert.doesNotMatch(받은.지시, /remotion|public[\\/]vo|m1|배우는말|ref_/, '원래 경로 · 이름 · 기준 여부를 보이지 않는다');
  assert.doesNotMatch(받은.지시, /대본 참고/, '기준을 섞으면 대본을 싣지 않는다 — 대본과 맞는 말을 하는 파일이 대상이라는 게 드러난다');
  assert.ok(!받은.지시.includes('가'.repeat(10)));
  assert.equal(JSON.parse(받은.input.trim()).event, 'user');
  assert.equal(실행.닫힘(), 2, '받은 agy 묶음을 판마다 닫는다');
  assert.ok(실행.받은.every((x) => !fs.existsSync(x.cwd)), '임시방을 판마다 지운다');
  assert.deepEqual(실행.받은[1].names, 클립들(4), '확인 청취 — m1 하나 + 기준 셋');
  assert.doesNotMatch(실행.받은[1].지시, /대본 참고/, '확인 청취도 기준을 섞으면 대본을 싣지 않는다');
  assert.deepEqual(판정표(r.결과), { m1: '불합격', 배우는말: '통과' });
  assert.equal(r.결과.length, 2, '편 판정에는 대상만');
  assert.deepEqual(판정표(r.기준결과), 기준판정);
  // 기준 없이(refFiles: []) 들을 때만 대본을 1,200자까지 참고로 싣는다
  const 홀로 = await 관문.defaultListen({ target, scriptText: '가'.repeat(1500), runAgy: 실행.fn, 계정: 기본계정, refFiles: [] });
  assert.equal(홀로.판정, '불합격');
  const 둘째 = 실행.받은[2];
  assert.deepEqual(둘째.names, 클립들(2));
  assert.match(둘째.지시, /대본 참고/);
  assert.ok(둘째.지시.includes('가'.repeat(1200)) && !둘째.지시.includes('가'.repeat(1201)), '대본은 1,200자까지만 참고로');
  assert.deepEqual(실행.받은[3].names, ['clip_1.wav'], '기준 없이 들을 때의 확인 청취는 대상 하나만');
  assert.match(실행.받은[3].지시, /대본 참고/);
  assert.equal(홀로.기준결과, undefined);
  assert.equal(실행.닫힘(), 4);
});

test('기본 듣기 — agy 실패(없음 · 한도 · 상태 · 모델 바뀜 · 답 꼴 · 빈 배열 · G1 크레딧 · 계정 고르기)는 던지지 않고 { error }, 방은 늘 지운다', async (t) => {
  const 편 = 편만들기(t, { vo: { m1: 'x' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  const 경우 = [
    ['agy 없음', 가짜실행({ throws: new Error('agy 실행 실패: spawn agy ENOENT') }), /ENOENT/],
    ['한도', 가짜실행({ throws: new Error('agy가 결과 없이 끝났다(종료 1): quota exhausted') }), /quota/],
    ['상태', 가짜실행({ status: 'ERROR' }), /agy 상태 ERROR/],
    ['모델 바뀜', 가짜실행({ initModel: 'gemini-3.8-flash-low' }), /고른 모델이 요청과 다르다/],
    ['답 꼴', 가짜실행({ response: '좋아요 다 괜찮네요' }), /JSON이 아니다/],
    ['빈 배열', 가짜실행({ 답: () => ({ 결과: [] }) }), /비었다/],
  ];
  for (const [이름, 실행, 꼴] of 경우) {
    const r = await 관문.defaultListen({ target, runAgy: 실행.fn, 계정: 기본계정 });
    assert.match(String(r.error), 꼴, 이름);
    assert.equal(r.판정, undefined, 이름);
    assert.equal(fs.existsSync(실행.받은[0].cwd), false, `${이름} — 임시방을 지운다`);
  }
  // 코드 울타리를 두른 글 답은 읽는다 — 기준 셋이 섞이면 clip_1 … clip_4 넷 모두 답에 있고 불량 기준은 불합격이어야 자가 검증을 통과한다
  const 줄 = (n) => `{"파일":"${n}","들린말":"좋은 말","속도":"정상","음질":"깨끗함","자연스러움_10점":9,"판정":"통과","이유":"좋다"}`;
  const 울타리 = 가짜실행({ response: (names, 내용) => `\`\`\`json\n${JSON.stringify(판정하기(names, 내용))}\n\`\`\`` });
  const 넷 = await 관문.defaultListen({ target, runAgy: 울타리.fn, 계정: 기본계정, refFiles: 기준만들기(t) });
  assert.equal(넷.판정, '통과');
  assert.deepEqual(울타리.받은[0].names, 클립들(4));
  assert.deepEqual(판정표(넷.결과), { m1: '통과' });
  assert.deepEqual(판정표(넷.기준결과), 기준판정);
  // 기준 없이(refFiles: [])는 clip_1.wav 하나만 답하면 된다
  const 하나 = 가짜실행({ response: `\`\`\`json\n{"결과":[${줄('clip_1.wav')}]}\n\`\`\`` });
  const 홀로 = await 관문.defaultListen({ target, runAgy: 하나.fn, 계정: 기본계정, refFiles: [] });
  assert.equal(홀로.판정, '통과');
  assert.equal(홀로.결과[0].들린말, '좋은 말');
  assert.deepEqual(하나.받은[0].names, ['clip_1.wav']);
  // 기준이 섞였는데 clip_1.wav 하나만 답하면 기준 판정이 빠져 믿을 수 없다 — 순서를 바꿔 한 번 더 들어도 같으면 { unreliable }
  const 한줄 = 가짜실행({ response: `\`\`\`json\n{"결과":[${줄('clip_1.wav')}]}\n\`\`\`` });
  const 빠진 = await 관문.defaultListen({ target, runAgy: 한줄.fn, 계정: 기본계정 });
  assert.equal(빠진.판정, undefined);
  assert.match(빠진.unreliable, /^섞는 순서를 바꿔 2번 들어도 .*기준 목소리 판정이 답에서 빠져 이 회차 청취를 믿을 수 없다/);
  assert.equal(빠진.호출, 2);
  assert.equal(한줄.받은.length, 2);
  // G1 크레딧이 켜져 있으면 부르지 않는다
  fs.writeFileSync(설정파일, JSON.stringify({ useG1Credits: true }));
  const 안부름 = 가짜실행();
  assert.match((await 관문.defaultListen({ target, runAgy: 안부름.fn, 계정: 기본계정 })).error, /G1 Credits/);
  assert.equal(안부름.받은.length, 0);
  fs.writeFileSync(설정파일, '{}');
  // 계정 고르기가 멈추면(기본 로그인 없음 등) error
  const 고르기실패 = await 관문.defaultListen({ target, runAgy: 안부름.fn, 고르기: () => { throw new Error('이 PC의 agy 기본 로그인이 없다'); } });
  assert.match(고르기실패.error, /기본 로그인이 없다/);
  assert.equal(안부름.받은.length, 0);
  // 지원하지 않는 모델은 대체하지 않고 error
  assert.match((await 관문.defaultListen({ target, runAgy: 안부름.fn, 계정: 기본계정, model: 'gemini-9-다른판' })).error, /지원하지 않는/);
  // 대상 없음
  assert.match((await 관문.defaultListen({})).error, /대상이 없다/);
  assert.match((await 관문.defaultListen({ target: { mode: 'vo', files: [] }, runAgy: 안부름.fn, 계정: 기본계정 })).error, /목소리 파일이 없다/);
});

test('㉕ 못 들음 — 실패 · 던짐 · 판정 값 이상은 audio-audit-failed, skipped는 audio-audit-skipped(모두 확인할 것), 캐시에 남기지 않는다', async (t) => {
  const 편 = 편만들기(t, { vo: { m1: 'x' } });
  const 실패 = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 가짜실행({ throws: new Error('agy 실행 실패: spawn agy ENOENT') }).fn, 계정: 기본계정 });
  assert.deepEqual(codes(실패), ['확인할 것:audio-audit-failed']);
  assert.match(실패[0].message, /ENOENT/);
  assert.match(실패[0].message, /node tools\/lib\/오디오청취관문\.js <편 폴더>로 다시 듣는다/);
  const 던짐 = await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 가짜듣기(new Error('네트워크/타임아웃')).fn });
  assert.deepEqual(codes(던짐), ['확인할 것:audio-audit-failed']);
  const 이상 = await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 가짜듣기({ 판정: '아마도' }).fn });
  assert.deepEqual(codes(이상), ['확인할 것:audio-audit-failed']);
  const 건너뜀 = await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 가짜듣기({ skipped: '구독 통로 끔' }).fn });
  assert.deepEqual(codes(건너뜀), ['확인할 것:audio-audit-skipped']);
  assert.equal(fs.existsSync(편.cache), false, '못 들은 판정은 남기지 않아 다음 검사에서 다시 듣는다');
});

test('기본 듣기 — 가짜 agy 실행 파일(SYNK_AGY_BIN)로 실제 agy받기 경로를 끝까지 돌린다(자동 업데이트 끔 · 인자 · 임시방 파일)', { timeout: 60_000 }, async (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agy-fake-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }));
  const bin = path.join(뿌리, 'fake-agy.js');
  const 로그 = path.join(뿌리, 'fake.log');
  // 가짜 agy는 BROKEN 글을 품은 파일과, 저장소의 실제 불량 기준 wav와 바이트가 같은 파일을 불합격으로 듣는다
  const 실제불량기준 = path.resolve(__dirname, '..', 'tools', 'lib', '오디오청취기준', 'ref_broken_slowdown.wav');
  fs.writeFileSync(bin, `
const fs = require('fs');
const path = require('path');
const 모델 = process.argv[process.argv.indexOf('--model') + 1];
const 불량기준 = fs.readFileSync(${JSON.stringify(실제불량기준)});
let 입력 = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { 입력 += d; });
process.stdin.on('end', () => {
  const names = fs.readdirSync(process.cwd()).filter((n) => /^clip_/.test(n)).sort();
  fs.appendFileSync(${JSON.stringify(로그)}, JSON.stringify({ cwd: process.cwd(), argv: process.argv.slice(2), 자동업데이트: process.env.AGY_CLI_DISABLE_AUTO_UPDATE ?? null, 키: process.env.GEMINI_API_KEY ?? null, names, 스키마있음: fs.existsSync(path.join(process.cwd(), 'schema.json')), 글: JSON.parse(입력).message.content }) + '\\n');
  const 결과 = names.map((n) => {
    const 바이트 = fs.readFileSync(path.join(process.cwd(), n));
    const 깨짐 = 바이트.includes('BROKEN') || 바이트.equals(불량기준);
    return { 파일: n, 들린말: 깨짐 ? '축 늘어진 말' : '또렷한 말', 속도: 깨짐 ? '과도하게느림' : '정상', 음질: 깨짐 ? '기계음왜곡또는깨짐' : '깨끗함', 자연스러움_10점: 깨짐 ? 2 : 9.5, 판정: 깨짐 ? '불합격' : '통과', 이유: 깨짐 ? '물먹은 위상 왜곡과 과감속' : '자연스럽다' };
  });
  process.stdout.write(JSON.stringify({ event: 'init', init: { model: 모델 } }) + '\\n');
  process.stdout.write(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', structured_output: { 결과 } } }) + '\\n');
});
`);
  const 편 = 편만들기(t, { vo: { g1: '정상', m1: 'BROKEN', m2: '정상' } });
  process.env.SYNK_AGY_BIN = bin;
  process.env.GEMINI_API_KEY = 'AIza-test-fake';
  let r;
  try {
    // 계정 · 기준을 주지 않는다 — 가짜 agy(.js)면 계정고르기가 기본 계정을 고르고(이 PC의 계정 폴더를 읽지 않는다),
    // 기준은 저장소의 실제 기준 wav 셋(tools/lib/오디오청취기준/)을 섞는다(정상 둘은 통과, 불량 하나는 바이트 대조로 불합격)
    r = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: undefined, allowInTest: true });
  } finally { delete process.env.SYNK_AGY_BIN; delete process.env.GEMINI_API_KEY; }
  assert.deepEqual(codes(r), ['고칠 것:audio-audit']);
  assert.match(r[0].message, /m1 과도한_감속·기계음_왜곡/);
  assert.match(r[0].message, /정상 기준 목소리 2개와 불량 기준 목소리 1개를 이름을 가려 섞어 들었고, 기준 자가 검증/);
  const 줄들 = fs.readFileSync(로그, 'utf8').split('\n').filter(Boolean).map((s) => JSON.parse(s));
  assert.equal(줄들.length, 2, '대상 셋 + 기준 셋을 한 번에 듣고, 불합격 m1은 기준 셋과 따로 한 번 더 듣는다');
  assert.deepEqual(줄들[1].names, 클립들(4), '확인 청취 — 대상 1 + 기준 3');
  const [줄] = 줄들;
  assert.equal(줄.자동업데이트, 'true');
  assert.equal(줄.키, null);
  assert.ok(줄.스키마있음);
  assert.deepEqual(줄.names, 클립들(6), '대상 3 + 기준 3');
  for (const 인자 of ['--sandbox', '--disable-slash-commands', '--json-schema', 'gemini-4-neon-medium']) assert.ok(줄.argv.includes(인자), 인자);
  assert.match(줄.글, /read_file/);
  assert.match(줄.글, /「들린말」에 먼저 정확히 받아 적은 뒤/);
  assert.doesNotMatch(줄.글, /ref_|g1|m1|m2/, '지시문에 원래 이름 · 기준 여부가 드러나지 않는다');
  assert.equal(fs.existsSync(줄.cwd), false, '임시방을 지운다');
  const 칸 = JSON.parse(fs.readFileSync(편.cache, 'utf8')).파일.vo;
  assert.deepEqual(판정표(칸.결과), { g1: '통과', m1: '불합격', m2: '통과' });
  assert.equal(칸.결과.find((x) => x.id === 'm1').들린말, '축 늘어진 말');
  assert.equal(칸.기준결과.length, 3);
  assert.deepEqual(판정표(칸.기준결과), 기준판정);
  assert.deepEqual(칸.기준결과.map((x) => x.파일).sort(), [...관문.REF_NAMES].sort());
});

/* ── 블라인드 기준 섞기 · 양방향 자가 검증 · 재시도 · 배치 ── */

test('블라인드 순서 — 파일 내용 지문으로 섞어 결정론이고, 넣은 순서 · 이름 · 기준 여부를 바꿔도 내용이 같으면 같은 순서, salt를 주면 다른 결정론 순서', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '오디오청취-순서-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const 내용들 = ['가 목소리', '나 목소리', '다 목소리', '라 목소리', '마 목소리', '바 목소리'];
  const 깔기 = (접두, 번호 = (i) => i) => 내용들.map((s, i) => {
    const f = path.join(dir, `${접두}_${번호(i)}.wav`);
    fs.writeFileSync(f, s);
    return { id: `${접두}${i}`, path: f, rel: path.basename(f), ...(i % 2 ? { ref: true } : {}) };
  });
  const 내용순 = (list) => list.map((x) => fs.readFileSync(x.path, 'utf8'));
  const 원래 = 깔기('a');
  const 첫 = 관문.블라인드순서(원래);
  assert.equal(첫.length, 6);
  assert.deepEqual(new Set(첫), new Set(원래), '빠지거나 겹치지 않고 같은 항목을 다시 늘어놓는다');
  assert.deepEqual(원래.map((x) => x.id), ['a0', 'a1', 'a2', 'a3', 'a4', 'a5'], '넣은 배열은 건드리지 않는다');
  assert.notDeepEqual(내용순(첫), 내용들, '이름 순 · 넣은 순서 그대로가 아니다');
  assert.deepEqual(내용순(관문.블라인드순서(원래)), 내용순(첫), '부를 때마다 같은 순서');
  assert.deepEqual(내용순(관문.블라인드순서([...원래].reverse())), 내용순(첫), '넣은 순서를 뒤집어도 같은 순서');
  assert.deepEqual(내용순(관문.블라인드순서([3, 0, 5, 1, 4, 2].map((i) => 원래[i]))), 내용순(첫), '넣은 순서를 섞어도 같은 순서');
  // 파일 이름 · id · 기준 여부를 모두 바꿔도 내용이 같으면 같은 순서
  const 딴이름 = 깔기('zz', (i) => 9 - i).map((x) => ({ ...x, ref: !x.ref }));
  assert.deepEqual(내용순(관문.블라인드순서(딴이름)), 내용순(첫));
  // 내용이 같은 파일끼리만 넣은 순서로 가른다
  const 같은1 = path.join(dir, 'same_1.wav');
  const 같은2 = path.join(dir, 'same_2.wav');
  fs.writeFileSync(같은1, '같은 소리');
  fs.writeFileSync(같은2, '같은 소리');
  const 쌍 = [{ id: 's1', path: 같은1 }, { id: 's2', path: 같은2 }];
  assert.deepEqual(관문.블라인드순서(쌍).map((x) => x.id), ['s1', 's2']);
  assert.deepEqual(관문.블라인드순서([...쌍].reverse()).map((x) => x.id), ['s2', 's1']);
  // salt — 빈 salt는 v3와 같은 기본 순서, 재시도 salt는 같은 항목을 다른 결정론 순서로
  assert.deepEqual(내용순(관문.블라인드순서(원래, '')), 내용순(첫), '빈 salt는 기본 순서 그대로');
  const 재 = 관문.블라인드순서(원래, 'retry-1');
  assert.deepEqual(new Set(재), new Set(원래));
  assert.notDeepEqual(내용순(재), 내용순(첫), '재시도는 다른 순서');
  assert.deepEqual(내용순(관문.블라인드순서([...원래].reverse(), 'retry-1')), 내용순(재), '재시도 순서도 결정론 — 넣은 순서와 상관없다');
  assert.deepEqual(내용순(관문.블라인드순서(딴이름, 'retry-1')), 내용순(재), '재시도 순서도 이름 · 기준 여부와 상관없다');
  // 두 개뿐이어도(우연히 같은 순서가 나와도) 재시도 순서는 기본과 반드시 다르다
  const 둘 = 원래.slice(0, 2);
  for (const salt of ['retry-1', 'retry-2', 'retry-3', 'retry-4']) {
    assert.notDeepEqual(관문.블라인드순서(둘, salt).map((x) => x.id), 관문.블라인드순서(둘).map((x) => x.id), salt);
  }
  assert.deepEqual(관문.블라인드순서(쌍, 'retry-1').map((x) => x.id), ['s2', 's1'], '내용이 같은 둘도 자리를 바꾼다');
  assert.deepEqual(관문.블라인드순서([원래[0]], 'retry-1'), [원래[0]], '하나는 그대로');
});

test('자가 검증(과민 · 빠짐) — 정상 기준이 불합격 · 과도하게느림 · 기계음왜곡또는깨짐이거나 기준이 답에서 빠지면 다시 들어도 같을 때 { unreliable, 기준결과 }, 정상 기준의 「확인」은 괜찮고 편 판정에 섞지 않는다', async (t) => {
  const 편 = 편만들기(t, { vo: { m1: '정상 목소리', m2: 'BROKEN' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  // 정상 기준 하나가 불합격으로 들리면 편 대상의 불합격도 믿지 않는다(가짜 판정은 내용으로만 답해 순서를 바꿔도 같다)
  const 오판 = await 관문.defaultListen({ target, runAgy: 가짜실행().fn, 계정: 기본계정, refFiles: 기준만들기(t, { ref_ok_male: 'REF BROKEN 오판' }) });
  assert.equal(오판.판정, undefined, '편 판정을 내지 않는다');
  assert.equal(오판.결과, undefined);
  assert.match(오판.unreliable, /^섞는 순서를 바꿔 2번 들어도 기준 정상 목소리\(ref_ok\)가 불합격으로 나와 이 회차 청취를 믿을 수 없다: ref_ok_male: 불합격이 아니어야 하는데 불합격\(과도하게느림 · 기계음왜곡또는깨짐 · 2\/10\)/);
  assert.deepEqual(판정표(오판.기준결과), { ...기준판정, ref_ok_male: '불합격' });
  assert.equal(오판.호출, 2, '순서를 바꿔 한 번 더 듣는다');
  assert.equal(오판.재시도, 1);
  assert.equal(오판.modelVersion, 'gemini-4-neon-medium');
  // 판정을 「통과」라 적었어도 속도 과도하게느림 · 음질 기계음왜곡또는깨짐이면 불량으로 들은 것이다
  const 표식답 = (표식, 덮기) => 가짜실행({ 답: (names, 내용) => ({ 결과: 판정하기(names, 내용).결과.map((x) => (내용[x.파일].includes(표식) ? { ...x, ...덮기 } : x)) }) });
  for (const [표식, 덮기] of [['SLOWREF', { 속도: '과도하게느림' }], ['GLITCHREF', { 음질: '기계음왜곡또는깨짐' }]]) {
    const r = await 관문.defaultListen({ target, runAgy: 표식답(표식, 덮기).fn, 계정: 기본계정, refFiles: 기준만들기(t, { ref_ok_male: `REF 남자 ${표식}` }) });
    assert.match(String(r.unreliable), /불합격으로 나와 .*ref_ok_male: 불합격이 아니어야 하는데 불합격/, 표식);
    assert.equal(판정표(r.기준결과).ref_ok_male, '불합격', 표식);
    assert.equal(r.판정, undefined, 표식);
  }
  // 기준 판정이 답에서 빠지면 믿을 수 없다
  const 빠뜨림 = 가짜실행({ 답: (names, 내용) => ({ 결과: 판정하기(names, 내용).결과.filter((x) => 내용[x.파일] !== 기준기본.ref_ok_female) }) });
  const 빠짐 = await 관문.defaultListen({ target, runAgy: 빠뜨림.fn, 계정: 기본계정, refFiles: 기준만들기(t) });
  assert.match(빠짐.unreliable, /^섞는 순서를 바꿔 2번 들어도 기준 목소리 판정이 답에서 빠져 이 회차 청취를 믿을 수 없다: ref_ok_female 판정 빠짐$/);
  assert.equal(빠짐.기준결과.find((x) => x.id === 'ref_ok_female').빠짐, true);
  assert.equal(빠짐.기준결과.find((x) => x.id === 'ref_ok_female').들린말, '', '빠진 기준은 들린말도 빈 글');
  // 정상 기준이 「확인」(조금 느림)이면 괜찮고, 편 판정은 대상만 센다 — 대상이 모두 통과면 편도 통과
  const 정상만 = { mode: 'vo', files: target.files.filter((f) => f.id === 'm1') };
  const 느긋실행 = 가짜실행();
  const 느긋 = await 관문.defaultListen({ target: 정상만, runAgy: 느긋실행.fn, 계정: 기본계정, refFiles: 기준만들기(t, { ref_ok_female: 'REF SLOWISH 0.85' }) });
  assert.equal(느긋.unreliable, undefined);
  assert.equal(느긋.판정, '통과');
  assert.equal(느긋.호출, 1, '기준이 맞으면 다시 듣지 않는다');
  assert.equal(느긋실행.받은.length, 1);
  assert.deepEqual(느긋.문제구간, []);
  assert.deepEqual(판정표(느긋.결과), { m1: '통과' });
  assert.deepEqual(판정표(느긋.기준결과), { ...기준판정, ref_ok_female: '확인' });
  assert.match(느긋.요약, /불합격 0 · 확인 0 · 통과 1/);
  // summarizeClipResults도 같은 양방향 자가 검증을 한다(fileMap의 expect, 없으면 정상 기준)
  const fileMap = {
    'clip_1.wav': { id: 'm1', rel: 'vo/m1.wav' },
    'clip_2.wav': { id: 'ref_ok_female', rel: 'ref_ok_female.wav', ref: true, expect: 'ok' },
    'clip_3.wav': { id: 'ref_broken_slowdown', rel: 'ref_broken_slowdown.wav', ref: true, expect: 'broken' },
  };
  const 좋음 = (파일) => ({ 파일, 들린말: '안녕하세요', 속도: '정상', 음질: '깨끗함', 자연스러움_10점: 9, 판정: '통과', 이유: '자연스럽다' });
  const 나쁨 = (파일) => ({ 파일, 들린말: '안 녕 하 세 요', 속도: '과도하게느림', 음질: '기계음왜곡또는깨짐', 자연스러움_10점: 2, 판정: '불합격', 이유: '축 늘어진다' });
  assert.match(관문.summarizeClipResults([좋음('clip_1.wav'), { ...좋음('clip_2.wav'), 음질: '기계음왜곡또는깨짐' }, 나쁨('clip_3.wav')], fileMap).unreliable, /^기준 정상 목소리\(ref_ok\)가 불합격으로 나와 .*ref_ok_female: 불합격이 아니어야 하는데 불합격/);
  const 요약 = 관문.summarizeClipResults([좋음('clip_1.wav'), { ...좋음('clip_2.wav'), 판정: '확인' }, 나쁨('clip_3.wav')], fileMap);
  assert.equal(요약.판정, '통과');
  assert.deepEqual(판정표(요약.기준결과), { ref_ok_female: '확인', ref_broken_slowdown: '불합격' });
  assert.match(요약.요약, /정상 기준 목소리 1개와 불량 기준 목소리 1개를 이름을 가려 섞어 들었고/);
  const 옛꼴 = { 'clip_1.wav': fileMap['clip_1.wav'], 'clip_2.wav': { id: 'r1', rel: 'r1.wav', ref: true } };
  assert.match(관문.summarizeClipResults([좋음('clip_1.wav'), 나쁨('clip_2.wav')], 옛꼴).unreliable, /r1: 불합격이 아니어야 하는데 불합격/, 'expect가 없는 기준은 정상 기준으로 본다');
});

test('자가 검증(둔감) — 불량 기준을 통과 · 확인으로 들은 회차는 { unreliable }, audio-audit-unreliable(확인할 것)로 떨어지고 캐시에 남기지 않는다', async (t) => {
  // 12-02 편이라 대상 불합격이면 고칠 것이지만, 불량 기준을 놓친 귀의 판정은 믿지 않는다
  const 편 = 편만들기(t, { name: 'LAB_키읔_mn_20261202', vo: { f3: 'BROKEN 1.4초로 늘어짐', m1: '정상 대사' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  for (const [불량기준글, 들은판정] of [['REF 늘어진 소리', '통과'], ['REF SLOWISH 늘어진 소리', '확인']]) {
    const 기준 = 기준만들기(t, { ref_broken_slowdown: 불량기준글 });
    const 실행 = 가짜실행();
    const r = await 관문.defaultListen({ target, runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
    assert.equal(r.판정, undefined, 들은판정);
    assert.equal(r.결과, undefined, 들은판정);
    assert.match(r.unreliable, new RegExp(`^섞는 순서를 바꿔 2번 들어도 기준 불량 목소리\\(ref_broken\\)를 불합격으로 잡지 못해 이 회차 청취를 믿을 수 없다: ref_broken_slowdown: 불합격이어야 하는데 ${들은판정}\\(`), 들은판정);
    assert.equal(판정표(r.기준결과).ref_broken_slowdown, 들은판정);
    assert.equal(r.기준결과.find((x) => x.id === 'ref_broken_slowdown').expect, 'broken');
    assert.equal(r.호출, 2, '순서를 바꿔 한 번 더 들은 뒤에 멈춘다');
    assert.equal(실행.받은.length, 2);
    const 걸림 = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 가짜실행().fn, 계정: 기본계정, refFiles: 기준 });
    assert.deepEqual(codes(걸림), ['확인할 것:audio-audit-unreliable'], `${들은판정} — 대상 f3 불합격을 고칠 것으로 올리지 않는다`);
    assert.match(걸림[0].message, /^AI 오디오 청취를 믿을 수 없다\(섞는 순서를 바꿔 2번 들어도 기준 불량 목소리\(ref_broken\)를 불합격으로 잡지 못해/);
    assert.equal(fs.existsSync(편.cache), false, '믿을 수 없는 판정은 남기지 않는다');
  }
  // 과민과 둔감이 함께 나오면 둘 다 적는다
  const 둘다 = await 관문.defaultListen({ target, runAgy: 가짜실행().fn, 계정: 기본계정, refFiles: 기준만들기(t, { ref_ok_female: 'REF BROKEN 과민', ref_broken_slowdown: 'REF 놓침' }), unreliableRetries: 0 });
  assert.match(둘다.unreliable, /^기준 정상 목소리\(ref_ok\)가 불합격으로 나와 · 기준 불량 목소리\(ref_broken\)를 불합격으로 잡지 못해 이 회차 청취를 믿을 수 없다: ref_ok_female: .* · ref_broken_slowdown: 불합격이어야 하는데 통과/);
  // { path, expect }로 주면 파일 이름과 상관없이 그 구분을 따른다 — 이름에 broken이 없어도 불량 기준
  const [여자, 남자] = 기준만들기(t);
  const 이름없는 = path.join(path.dirname(여자), 'anchor_c.wav');
  fs.writeFileSync(이름없는, 'REF 이름 없는 늘어진 소리');
  const 객체 = await 관문.defaultListen({ target, runAgy: 가짜실행().fn, 계정: 기본계정, refFiles: [여자, 남자, { path: 이름없는, expect: 'broken' }], unreliableRetries: 0 });
  assert.match(객체.unreliable, /anchor_c: 불합격이어야 하는데 통과/);
  // 문자열 경로는 이름에 broken(대소문자 무관)이 들면 불량, 그 밖은 정상 — { path, expect }의 expect가 이름보다 앞선다
  const 큰글 = path.join(path.dirname(여자), 'Ref_BROKEN_x.wav');
  fs.writeFileSync(큰글, 'BROKEN 큰 글자');
  assert.deepEqual(관문.기준준비([여자, 큰글, { path: 이름없는, expect: 'broken' }, { path: 큰글, expect: 'ok' }, { path: 남자 }]).map((x) => [x.id, x.expect]),
    [['ref_ok_female', 'ok'], ['Ref_BROKEN_x', 'broken'], ['anchor_c', 'broken'], ['Ref_BROKEN_x', 'ok'], ['ref_ok_male', 'ok']]);
});

test('1회 자동 재시도 — 첫 회차 기준 검증이 어긋나도 순서를 바꾼 둘째 회차(retry-1)가 맞으면 그 판정을 쓰고, 두 번 연속 어긋날 때만 { unreliable }', async (t) => {
  const 편 = 편만들기(t, { name: 'LAB_재시도_20261202', vo: { m1: 'BROKEN 0.6배속', m2: '정상 둘' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  const 기준 = 기준만들기(t);
  // 앞 n회차는 불량 기준을 통과로(둔감) 답하고, 그 뒤로는 제대로 답한다
  const 앞만둔감 = (n) => {
    let 회차 = 0;
    return 가짜실행({ 답: (names, 내용) => {
      회차 += 1;
      const j = 판정하기(names, 내용);
      return 회차 > n ? j : { 결과: j.결과.map((x) => (내용[x.파일] === 기준기본.ref_broken_slowdown ? { ...x, 속도: '정상', 음질: '깨끗함', 자연스러움_10점: 9, 판정: '통과' } : x)) };
    } });
  };
  const 실행 = 앞만둔감(1);
  const r = await 관문.defaultListen({ target, runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(r.unreliable, undefined);
  assert.equal(r.판정, '불합격');
  assert.equal(r.호출, 3, '첫 회차 + 재시도 한 번 + 불합격 m1의 확인 청취');
  assert.equal(r.재시도, 1);
  assert.deepEqual(판정표(r.결과), { m1: '불합격', m2: '통과' });
  assert.equal(r.기준결과.length, 3, '어긋난 첫 회차의 기준 판정은 버리고 둘째 회차 것만 남긴다');
  assert.deepEqual(판정표(r.기준결과), 기준판정);
  assert.match(r.요약, /기준 판정이 한 번 어긋난 배치는 섞는 순서를 바꿔 다시 들었다\(1번\)/);
  // 둘째 회차는 같은 파일 묶음을 다른 순서로 섞는다 — clip 번호에 붙은 소리가 다르다
  const 순서 = (x) => x.names.map((n) => x.내용[n]);
  assert.deepEqual([...순서(실행.받은[1])].sort(), [...순서(실행.받은[0])].sort());
  assert.notDeepEqual(순서(실행.받은[1]), 순서(실행.받은[0]));
  // 정상 편도 둘째 회차에서 기준이 맞으면 통과
  const 정상만 = { mode: 'vo', files: target.files.filter((f) => f.id === 'm2') };
  const 통과편 = await 관문.defaultListen({ target: 정상만, runAgy: 앞만둔감(1).fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual([통과편.판정, 통과편.호출, 통과편.재시도], ['통과', 2, 1]);
  // 감사 흐름에서도 복구된 판정이 걸림(12-02 편이라 고칠 것)과 캐시(호출 2 · 재시도 1)에 남는다
  const 걸림 = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 앞만둔감(1).fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual(codes(걸림), ['고칠 것:audio-audit']);
  assert.match(걸림[0].message, /섞는 순서를 바꿔 다시 들었다\(1번\)/);
  const 칸 = JSON.parse(fs.readFileSync(편.cache, 'utf8')).파일.vo;
  assert.deepEqual([칸.판정, 칸.호출, 칸.재시도], ['불합격', 3, 1]);
  // 두 번 연속 어긋나면 { unreliable }(호출 2)
  const 두번 = await 관문.defaultListen({ target, runAgy: 앞만둔감(2).fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(두번.판정, undefined);
  assert.match(두번.unreliable, /^섞는 순서를 바꿔 2번 들어도 기준 불량 목소리\(ref_broken\)를 불합격으로 잡지 못해/);
  assert.deepEqual([두번.호출, 두번.재시도], [2, 1]);
  // unreliableRetries: 0이면 다시 듣지 않고, 2면 셋째 회차까지 듣는다
  const 영 = await 관문.defaultListen({ target, runAgy: 앞만둔감(1).fn, 계정: 기본계정, refFiles: 기준, unreliableRetries: 0 });
  assert.match(영.unreliable, /^기준 불량 목소리\(ref_broken\)를 불합격으로 잡지 못해/);
  assert.equal(영.호출, 1);
  assert.equal(영.재시도, undefined);
  const 셋째 = 앞만둔감(2);
  const 둘까지 = await 관문.defaultListen({ target, runAgy: 셋째.fn, 계정: 기본계정, refFiles: 기준, unreliableRetries: 2 });
  assert.deepEqual([둘까지.판정, 둘까지.호출, 둘까지.재시도], ['불합격', 4, 2], '세 회차 + 확인 청취');
  assert.notDeepEqual(순서(셋째.받은[2]), 순서(셋째.받은[0]), 'retry-2도 기본과 다른 순서');
  // agy 실패(error)는 다시 듣지 않는다
  const 실패 = 가짜실행({ throws: new Error('quota exhausted') });
  assert.equal((await 관문.defaultListen({ target, runAgy: 실패.fn, 계정: 기본계정, refFiles: 기준 })).error, 'quota exhausted');
  assert.equal(실패.받은.length, 1);
});

test('중복 기준 회피 — 대상 wav와 SHA-256이 같은 기준은 그 배치의 임시방에 다시 넣지 않되(A/B 환각 방지) 대상 판정으로 그 기준도 대조하고, 다른 배치에는 그대로 섞는다', async (t) => {
  const 기준 = 기준만들기(t);
  // 기준 정상 남자 목소리의 원본 편(LAB_종점_mn_20261127처럼) — 대상 a2가 기준과 바이트가 같다. 4개라 [a1 a2 a3] · [a4] 두 배치
  const 편 = 편만들기(t, { name: 'LAB_종점_mn_20261127', vo: { a1: '정상 a1', a2: 기준기본.ref_ok_male, a3: '정상 a3', a4: '정상 a4' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  const 실행 = 가짜실행();
  const r = await 관문.defaultListen({ target, runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(r.판정, '통과');
  assert.equal(r.unreliable, undefined);
  assert.equal(r.호출, 2);
  assert.deepEqual(실행.받은[0].names, 클립들(5), '1차 배치 — 대상 3 + 같은 소리를 뺀 기준 2');
  assert.deepEqual(Object.values(실행.받은[0].내용).sort(), ['정상 a1', 기준기본.ref_ok_male, '정상 a3', 기준기본.ref_ok_female, 기준기본.ref_broken_slowdown].sort());
  assert.equal(Object.values(실행.받은[0].내용).filter((s) => s === 기준기본.ref_ok_male).length, 1, '같은 소리가 두 번 들어가지 않는다');
  assert.deepEqual(실행.받은[1].names, 클립들(4), '2차 배치 — 대상 1 + 기준 3(겹치는 대상이 없다)');
  assert.deepEqual(Object.values(실행.받은[1].내용).sort(), ['정상 a4', ...Object.values(기준기본)].sort());
  assert.deepEqual(판정표(r.결과), { a1: '통과', a2: '통과', a3: '통과', a4: '통과' });
  assert.deepEqual(r.기준결과.map((x) => x.id).sort(), ['ref_broken_slowdown', 'ref_broken_slowdown', 'ref_ok_female', 'ref_ok_female', 'ref_ok_male', 'ref_ok_male'].sort(),
    '1차 배치의 ref_ok_male은 같은 소리인 대상 a2의 판정으로 대조한다');
  const 겹친남자 = r.기준결과.filter((x) => x.id === 'ref_ok_male');
  assert.ok(겹친남자.every((x) => x.ref === true && x.expect === 'ok' && x.파일 === 'ref_ok_male.wav'));
  assert.match(r.요약, /정상 기준 목소리 2개와 불량 기준 목소리 1개를 이름을 가려 섞어 들었고/);
  // 정상 기준과 같은 대상을 불합격으로 들으면 과민 — 그 기준을 임시방에서 뺐어도 자가 검증이 잡는다
  const 과민 = 가짜실행({ 답: (names, 내용) => ({ 결과: 판정하기(names, 내용).결과.map((x) => (내용[x.파일] === 기준기본.ref_ok_male ? { ...x, 속도: '과도하게느림', 판정: '불합격' } : x)) }) });
  const 과민r = await 관문.defaultListen({ target, runAgy: 과민.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(과민r.판정, undefined);
  assert.match(과민r.unreliable, /^1\/2번째 배치 — 섞는 순서를 바꿔 2번 들어도 기준 정상 목소리\(ref_ok\)가 불합격으로 나와 .*ref_ok_male: 불합격이 아니어야 하는데 불합격/);
});

test('중복 기준 기대 판정 — 대상이 불량 기준(ref_broken_slowdown)과 바이트가 같으면 임시방에 한 번만 넣고, 통과로 들으면 둔감(unreliable), 불합격으로 들으면 대상 불합격 + 기준 검증 통과', async (t) => {
  const 기준 = 기준만들기(t);
  const 편 = 편만들기(t, { name: 'LAB_불량원본_20261202', vo: { b1: 기준기본.ref_broken_slowdown, b2: '정상 b2' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  const 불량글 = 기준기본.ref_broken_slowdown;
  // ① 불량 기준과 같은 대상을 「통과」로 듣는 둔감한 귀 — 불량 기준을 임시방에서 뺐어도 대상 판정으로 대조해 믿지 않는다
  const 둔감 = 가짜실행({ 답: (names, 내용) => ({ 결과: 판정하기(names, 내용).결과.map((x) => (내용[x.파일] === 불량글 ? { ...x, 속도: '정상', 음질: '깨끗함', 자연스러움_10점: 9, 판정: '통과', 이유: '자연스럽다' } : x)) }) });
  const r = await 관문.defaultListen({ target, runAgy: 둔감.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(r.판정, undefined, '편 판정을 내지 않는다');
  assert.equal(r.결과, undefined);
  assert.match(r.unreliable, /^섞는 순서를 바꿔 2번 들어도 기준 불량 목소리\(ref_broken\)를 불합격으로 잡지 못해 이 회차 청취를 믿을 수 없다: ref_broken_slowdown: 불합격이어야 하는데 통과/);
  assert.equal(r.호출, 2, '순서를 바꿔 한 번 더 듣는다');
  for (const 받은 of 둔감.받은) {
    assert.deepEqual(받은.names, 클립들(4), '대상 2 + 겹치지 않은 기준 2');
    assert.equal(Object.values(받은.내용).filter((s) => s === 불량글).length, 1, '같은 소리를 두 번 넣지 않는다');
  }
  const 겹친 = r.기준결과.find((x) => x.id === 'ref_broken_slowdown');
  assert.deepEqual([겹친.ref, 겹친.expect, 겹친.파일, 겹친.판정], [true, 'broken', 'ref_broken_slowdown.wav', '통과']);
  // 감사 흐름에서도 audio-audit-unreliable(확인할 것)로 떨어지고 남기지 않는다
  const 걸림 = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 둔감.fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual(codes(걸림), ['확인할 것:audio-audit-unreliable']);
  assert.equal(fs.existsSync(편.cache), false);
  // ② 「불합격」으로 들으면 대상 b1은 불합격, 겹친 불량 기준도 불합격이라 자가 검증을 통과한다
  const 바른 = 가짜실행();
  const r2 = await 관문.defaultListen({ target, runAgy: 바른.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(r2.unreliable, undefined);
  assert.equal(r2.판정, '불합격');
  assert.equal(r2.호출, 2, '묶음 판 + 불합격 b1의 확인 청취');
  assert.deepEqual(r2.확인청취, { 확정: 1, 뒤집힘: 0 });
  assert.deepEqual(바른.받은[0].names, 클립들(4));
  assert.equal(Object.values(바른.받은[0].내용).filter((s) => s === 불량글).length, 1);
  // 확인 청취도 같은 규칙 — b1과 같은 불량 기준은 빼고(정상 기준 둘만 섞는다) b1 판정으로 그 기준을 대조한다
  assert.deepEqual(바른.받은[1].names, 클립들(3));
  assert.deepEqual(Object.values(바른.받은[1].내용).sort(), [불량글, 기준기본.ref_ok_female, 기준기본.ref_ok_male].sort());
  assert.deepEqual(판정표(r2.결과), { b1: '불합격', b2: '통과' });
  assert.deepEqual(판정표(r2.기준결과), 기준판정, '빠진 불량 기준도 대상 판정으로 기준결과에 들어간다');
  const 겹친2 = r2.기준결과.find((x) => x.id === 'ref_broken_slowdown');
  assert.deepEqual([겹친2.ref, 겹친2.expect, 겹친2.파일], [true, 'broken', 'ref_broken_slowdown.wav']);
  assert.equal(겹친2.들린말, r2.결과.find((x) => x.id === 'b1').들린말, '같은 clip의 판정을 쓴다');
  assert.match(r2.요약, /정상 기준 목소리 2개와 불량 기준 목소리 1개를 이름을 가려 섞어 들었고, 기준 자가 검증/);
  // summarizeClipResults에서도 matchedRefs가 같은 대조를 한다
  const fileMap = {
    'clip_1.wav': { id: 'b1', rel: 'vo/b1.wav', matchedRefs: [{ id: 'ref_broken_slowdown', rel: 'ref_broken_slowdown.wav', expect: 'broken' }] },
    'clip_2.wav': { id: 'ref_ok_female', rel: 'ref_ok_female.wav', ref: true, expect: 'ok' },
  };
  const 좋음 = (파일) => ({ 파일, 들린말: '말', 속도: '정상', 음질: '깨끗함', 자연스러움_10점: 9, 판정: '통과', 이유: '좋다' });
  assert.match(관문.summarizeClipResults([좋음('clip_1.wav'), 좋음('clip_2.wav')], fileMap).unreliable, /ref_broken_slowdown: 불합격이어야 하는데 통과/);
  const 맞음 = 관문.summarizeClipResults([{ ...좋음('clip_1.wav'), 속도: '과도하게느림' }, 좋음('clip_2.wav')], fileMap);
  assert.equal(맞음.판정, '불합격');
  assert.deepEqual(판정표(맞음.결과), { b1: '불합격' });
  assert.deepEqual(판정표(맞음.기준결과), { ref_broken_slowdown: '불합격', ref_ok_female: '통과' });
  // 겹친 대상이 답에서 빠지면 겹친 기준도 빠짐 — 못 들은 것으로 본다
  assert.match(관문.summarizeClipResults([좋음('clip_2.wav')], fileMap).unreliable, /기준 목소리 판정이 답에서 빠져 .*ref_broken_slowdown 판정 빠짐/);
});

test('답 오염 — 요청하지 않은 파일(clip_99.wav)이나 같은 파일(clip_1.wav 두 번)의 판정이 섞이면 { error }로 멈추고 다시 듣지 않으며, 캐시에 남기지 않는다', async (t) => {
  const 기준 = 기준만들기(t);
  const 편 = 편만들기(t, { name: 'LAB_오염_20261202', vo: { m1: '정상 m1', m2: '정상 m2' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  const 덧붙인답 = (덧) => 가짜실행({ 답: (names, 내용) => { const j = 판정하기(names, 내용); return { 결과: [...j.결과, 덧(j.결과)] }; } });
  const 경우 = [
    ['미등록 파일', () => 덧붙인답((결과) => ({ ...결과[0], 파일: 'clip_99.wav', 판정: '불합격', 속도: '과도하게느림' })), /^AI 답에 요청하지 않은 파일 판정이 들어 있다: clip_99\.wav$/],
    ['중복 파일', () => 덧붙인답((결과) => ({ ...결과.find((x) => x.파일 === 'clip_1.wav'), 판정: '불합격', 속도: '과도하게느림' })), /^AI 답에 같은 파일 판정이 중복되었다: clip_1\.wav$/],
  ];
  for (const [이름, 만들기, 꼴] of 경우) {
    const 실행 = 만들기();
    const r = await 관문.defaultListen({ target, runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
    assert.match(String(r.error), 꼴, 이름);
    assert.equal(r.판정, undefined, 이름);
    assert.equal(실행.받은.length, 1, `${이름} — 다시 듣지 않는다`);
    const 감사실행 = 만들기();
    const 걸림 = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 감사실행.fn, 계정: 기본계정, refFiles: 기준 });
    assert.deepEqual(codes(걸림), ['확인할 것:audio-audit-failed'], 이름);
    assert.match(걸림[0].message, 이름 === '미등록 파일' ? /요청하지 않은 파일 판정/ : /같은 파일 판정이 중복/, 이름);
    assert.equal(fs.existsSync(편.cache), false, `${이름} — 남기지 않는다`);
  }
  // summarizeClipResults도 같다 — 경로를 붙인 같은 이름(./clip_1.wav)도 중복이다
  const fileMap = { 'clip_1.wav': { id: 'm1', rel: 'vo/m1.wav' }, 'clip_2.wav': { id: 'm2', rel: 'vo/m2.wav' } };
  const 좋음 = (파일) => ({ 파일, 들린말: '말', 속도: '정상', 음질: '깨끗함', 자연스러움_10점: 9, 판정: '통과', 이유: '좋다' });
  assert.match(관문.summarizeClipResults([좋음('clip_1.wav'), 좋음('clip_2.wav'), 좋음('clip_99.wav')], fileMap).error, /요청하지 않은 파일 판정이 들어 있다: clip_99\.wav/);
  assert.match(관문.summarizeClipResults([좋음('clip_1.wav'), 좋음('./clip_1.wav')], fileMap).error, /같은 파일 판정이 중복되었다: clip_1\.wav/);
  assert.match(관문.summarizeClipResults([좋음('clip_1.wav'), { ...좋음('x'), 파일: undefined }], fileMap).error, /요청하지 않은 파일 판정/, '파일 이름이 없는 판정도 믿지 않는다');
});

test('대상 빠짐 — 기준은 모두 맞고 대상 하나가 답에서 빠지면 audio-audit-warn(확인할 것)은 내리되 캐시에 남기지 않아 다음 검사에서 다시 듣는다', async (t) => {
  const 기준 = 기준만들기(t);
  const 편 = 편만들기(t, { name: 'LAB_빠짐_20261202', vo: { m1: '정상 m1', m2: '정상 m2 MISSING' } });
  const 빠뜨림 = () => 가짜실행({ 답: (names, 내용) => ({ 결과: 판정하기(names, 내용).결과.filter((x) => !내용[x.파일].includes('MISSING')) }) });
  const 실행 = 빠뜨림();
  const r = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual(codes(r), ['확인할 것:audio-audit-warn']);
  assert.match(r[0].message, /m2 확인\(AI 답에 이 파일 판정이 빠졌다\)/);
  assert.equal(실행.받은.length, 1, '기준이 모두 맞아 다시 듣지 않는다');
  assert.equal(fs.existsSync(편.cache), false, '빠진 대상이 있는 판정은 남기지 않는다');
  // 다음 검사에서 다시 듣는다
  const 둘째 = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual(codes(둘째), ['확인할 것:audio-audit-warn']);
  assert.equal(실행.받은.length, 2, '캐시가 없어 다시 들었다');
  assert.equal(fs.existsSync(편.cache), false);
  // 빠짐 없이 다 들으면 그때 남기고, 그 뒤로는 캐시를 쓴다
  const 온전 = 가짜실행();
  assert.deepEqual(await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 온전.fn, 계정: 기본계정, refFiles: 기준 }), []);
  assert.equal(JSON.parse(fs.readFileSync(편.cache, 'utf8')).파일.vo.판정, '통과');
  await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 온전.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(온전.받은.length, 1, '캐시 히트');
  // listen을 주입한 결과에 빠짐이 있어도 남기지 않는다
  const 편2 = 편만들기(t, { vo: { m1: 'x' } });
  const 주입 = 가짜듣기({ ...확인, 결과: [{ id: 'm1', 파일: 'remotion/public/vo/m1.wav', 판정: '확인', 이유: 'AI 답에 이 파일 판정이 빠졌다', 빠짐: true }] });
  assert.deepEqual(codes(await 관문.audioAuditFindings(편2.bundle, [편2.video], { listen: 주입.fn })), ['확인할 것:audio-audit-warn']);
  assert.equal(fs.existsSync(편2.cache), false);
});

test('들린말 그라운딩 — 스키마가 파일 바로 다음에 들린말을 요구하고, 결과 · 기준결과 · 캐시에 들린말을 공백을 줄여 120자까지 남긴다(빠진 파일은 빈 글)', async (t) => {
  const 항목 = 관문.RESPONSE_SCHEMA.properties.결과.items;
  assert.deepEqual(Object.keys(항목.properties).slice(0, 2), ['파일', '들린말']);
  assert.deepEqual(항목.properties.들린말, { type: 'string' });
  assert.deepEqual(항목.required, ['파일', '들린말', '속도', '음질', '자연스러움_10점', '판정', '이유']);
  // 결과 · 기준결과 · 캐시에 남는다 — 가짜 판정은 파일 내용을 들린말로 돌려준다
  const 편 = 편만들기(t, { vo: { m1: '안녕하세요 반갑습니다', m2: 'BROKEN 감사합니다' } });
  const 실행 = 가짜실행();
  assert.deepEqual(codes(await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준만들기(t) })), ['고칠 것:audio-audit']);
  assert.ok(실행.받은[0].스키마.properties.결과.items.required.includes('들린말'), 'agy에 넘기는 스키마에도 들린말이 필수다');
  const 칸 = JSON.parse(fs.readFileSync(편.cache, 'utf8')).파일.vo;
  assert.deepEqual(Object.fromEntries(칸.결과.map((x) => [x.id, x.들린말])), { m1: '안녕하세요 반갑습니다', m2: 'BROKEN 감사합니다' });
  assert.deepEqual(Object.fromEntries(칸.기준결과.map((x) => [x.id, x.들린말])), { ...기준기본 });
  // 공백 줄이기 · 120자 자르기 · 빠진 파일 · 들린말이 없는 답
  const fileMap = { 'clip_1.wav': { id: 'm1', rel: 'vo/m1.wav' }, 'clip_2.wav': { id: 'm2', rel: 'vo/m2.wav' }, 'clip_3.wav': { id: 'm3', rel: 'vo/m3.wav' } };
  const 줄 = (파일, 들린말) => ({ 파일, ...(들린말 === undefined ? {} : { 들린말 }), 속도: '정상', 음질: '깨끗함', 자연스러움_10점: 9, 판정: '통과', 이유: '좋다' });
  const 요약 = 관문.summarizeClipResults([줄('clip_1.wav', `  안녕\n\n하세요  ${'가'.repeat(200)}`), 줄('clip_3.wav')], fileMap);
  const 들림 = Object.fromEntries(요약.결과.map((x) => [x.id, x.들린말]));
  assert.ok(들림.m1.startsWith('안녕 하세요 가'));
  assert.equal(들림.m1.length, 120);
  assert.equal(들림.m2, '', '답에서 빠진 파일');
  assert.equal(요약.결과.find((x) => x.id === 'm2').빠짐, true);
  assert.equal(들림.m3, '', '들린말 없이 온 답도 읽는다');
});

test('㉕ 믿을 수 없음 — 다시 들어도 정상 기준이 불합격으로 들린 회차는 확인할 것(audio-audit-unreliable)으로 내리고 캐시에 남기지 않아 다음 검사에서 다시 듣는다', async (t) => {
  const 편 = 편만들기(t, { name: 'LAB_연말인사_mn_20261202', vo: { m1: 'BROKEN', m2: '정상' } });
  const 실행 = 가짜실행();
  const r = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준만들기(t, { ref_ok_male: 'REF BROKEN 과민' }) });
  assert.deepEqual(codes(r), ['확인할 것:audio-audit-unreliable'], '12-02 편이라도 대상 불합격을 고칠 것으로 올리지 않는다');
  assert.equal(r[0].where, '오디오 청취 순수 목소리 2개');
  assert.match(r[0].message, /^AI 오디오 청취를 믿을 수 없다\(섞는 순서를 바꿔 2번 들어도 기준 정상 목소리\(ref_ok\)가 불합격으로 나와 이 회차 청취를 믿을 수 없다: ref_ok_male: 불합격이 아니어야 하는데 불합격/);
  assert.match(r[0].message, /node tools\/lib\/오디오청취관문\.js <편 폴더>로 다시 듣는다$/);
  assert.equal(실행.받은.length, 2, '순서를 바꿔 한 번 더 들었다');
  assert.equal(fs.existsSync(편.cache), false, '믿을 수 없는 판정은 남기지 않는다');
  // listen을 주입해도 { unreliable }은 같은 걸림이고 남기지 않는다
  const 주입 = await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 가짜듣기({ unreliable: '기준 목소리 판정이 답에서 빠져', 기준결과: [] }).fn });
  assert.deepEqual(codes(주입), ['확인할 것:audio-audit-unreliable']);
  assert.equal(fs.existsSync(편.cache), false);
  // 기준이 맞게 들리는 회차에서는 다시 듣고 편 판정(불합격)을 남긴다
  const 다시 = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준만들기(t) });
  assert.deepEqual(codes(다시), ['고칠 것:audio-audit']);
  assert.equal(실행.받은.length, 4, '묶음 판 + 불합격 m1의 확인 청취');
  assert.equal(JSON.parse(fs.readFileSync(편.cache, 'utf8')).파일.vo.판정, '불합격');
  // 정상 기준의 「확인」은 편을 확인할 것으로 만들지 않는다
  const 정상편 = 편만들기(t, { vo: { m1: '정상' } });
  const 확인기준 = await 관문.audioAuditFindings(정상편.bundle, [정상편.video], { runAgy: 가짜실행().fn, 계정: 기본계정, refFiles: 기준만들기(t, { ref_ok_female: 'REF SLOWISH 0.85' }) });
  assert.deepEqual(확인기준, []);
  const 칸 = JSON.parse(fs.readFileSync(정상편.cache, 'utf8')).파일.vo;
  assert.equal(칸.판정, '통과');
  assert.equal(판정표(칸.기준결과).ref_ok_female, '확인');
});

test('단독 진단 — 다시 들어도 기준 판정이 어긋나 믿을 수 없으면 종료 코드 2를 내고 기준 판정과 들린말을 보인다', async (t) => {
  const 찍힘 = [];
  t.mock.method(console, 'log', (...a) => 찍힘.push(a.join(' ')));
  t.mock.method(console, 'error', (...a) => 찍힘.push(a.join(' ')));
  const 편 = 편만들기(t, { vo: { m1: 'BROKEN', m2: '정상' } });
  const 실행 = 가짜실행();
  const 과민기준 = 기준만들기(t, { ref_ok_male: 'REF BROKEN 오판' });
  const 듣기 = (arg) => 관문.defaultListen({ ...arg, runAgy: 실행.fn, 계정: 기본계정, refFiles: 과민기준 });
  assert.equal(await 관문.main([편.bundle.dir], { listen: 듣기 }), 2, '대상이 불합격으로 들렸어도 믿을 수 없는 회차라 1이 아니라 2');
  assert.equal(실행.받은.length, 2, '순서를 바꿔 한 번 더 들었다');
  assert.ok(찍힘.some((s) => /^믿을 수 없음 · 순수 목소리 2개: 섞는 순서를 바꿔 2번 들어도 기준 정상 목소리\(ref_ok\)가 불합격으로 나와/.test(s)), 찍힘.join('\n'));
  assert.ok(찍힘.some((s) => /\[기준\] ref_ok_male 불합격 「REF BROKEN 오판」 — 물먹은 듯 울리고/.test(s)), 찍힘.join('\n'));
  assert.ok(찍힘.some((s) => /\[불량 기준\] ref_broken_slowdown 불합격 「BROKEN REF 0\.52배속」/.test(s)), 찍힘.join('\n'));
  assert.ok(!찍힘.some((s) => /오디오 청취 · 순수 목소리 2개 · 불합격/.test(s)), '편 판정을 찍지 않는다');
  // --json도 2이고 답에 unreliable · 기준결과를 싣는다
  찍힘.length = 0;
  assert.equal(await 관문.main([편.wavs.m2, '--json'], { listen: 듣기 }), 2);
  const j = JSON.parse(찍힘.join('\n'));
  assert.match(j.unreliable, /믿을 수 없다/);
  assert.equal(j.기준결과.length, 3);
  // 기준이 정상이면 같은 편이 불합격(1)
  assert.equal(await 관문.main([편.bundle.dir], { listen: (arg) => 관문.defaultListen({ ...arg, runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준만들기(t) }) }), 1);
});

test('배치 — 대상 6개는 3개씩 나눠(대상 3 + 기준 3 두 번) 부르고, 앞 배치에서 불합격이 확인 청취까지 확정되면 뒤 배치는 부르지 않으며, 재시도는 어긋난 배치에서만 한다', async (t) => {
  const 아이디 = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'];
  const 목소리 = (깨진 = null) => Object.fromEntries(아이디.map((id) => [id, id === 깨진 ? `BROKEN ${id}` : `정상 ${id}`]));
  const 대상 = (vo) => { const 편 = 편만들기(t, { vo }); return { 편, target: 관문.collectAudioTargets(편.bundle, [편.video])[0] }; };
  const 기준 = 기준만들기(t);
  const 기준글 = Object.values(기준기본);
  // 모두 통과 — 두 배치 모두 듣는다
  const { target } = 대상(목소리());
  assert.equal(target.files.length, 6);
  const 실행 = 가짜실행();
  const r = await 관문.defaultListen({ target, runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(r.판정, '통과');
  assert.equal(r.호출, 2);
  assert.deepEqual(실행.받은.map((x) => x.names), [클립들(6), 클립들(6)]);
  assert.deepEqual(Object.values(실행.받은[0].내용).sort(), ['정상 a1', '정상 a2', '정상 a3', ...기준글].sort(), '1차 배치 — 앞 대상 3 + 기준 3');
  assert.deepEqual(Object.values(실행.받은[1].내용).sort(), ['정상 a4', '정상 a5', '정상 a6', ...기준글].sort(), '2차 배치 — 남은 대상 3 + 기준 3');
  assert.equal(실행.닫힘(), 2);
  assert.ok(실행.받은.every((x) => !fs.existsSync(x.cwd)), '배치마다 임시방을 지운다');
  assert.deepEqual(Object.keys(판정표(r.결과)).sort(), 아이디);
  assert.equal(r.기준결과.length, 6, '배치마다 기준 셋을 섞는다');
  assert.match(r.요약, /^순수 목소리 6개를 들었다 — 불합격 0 · 확인 0 · 통과 6\. 정상 기준 목소리 2개와 불량 기준 목소리 1개를 이름을 가려 섞어 들었고/);
  assert.doesNotMatch(r.요약, /듣지 않았다|다시 들었다/);
  // 1차 배치에서 불합격 — 확인 청취에서도 불합격이라 편 불합격이 확정되어 2차 배치를 부르지 않는다
  const 앞 = 대상(목소리('a2'));
  const 실행2 = 가짜실행();
  const r2 = await 관문.defaultListen({ target: 앞.target, runAgy: 실행2.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(r2.판정, '불합격');
  assert.equal(r2.호출, 2, '1차 배치 + a2의 확인 청취');
  assert.equal(실행2.받은.length, 2);
  assert.deepEqual(실행2.받은.map((x) => x.names), [클립들(6), 클립들(4)]);
  assert.deepEqual(판정표(r2.결과), { a1: '통과', a2: '불합격', a3: '통과' });
  assert.match(r2.요약, /^순수 목소리 3개를 들었다 — 불합격 1 · 확인 0 · 통과 2\..* 앞 배치에서 불합격이 나와 남은 3개는 듣지 않았다\.$/);
  // 감사 흐름에서도 같은 조기 중단이 캐시와 걸림 글에 남는다
  const 걸림 = await 관문.audioAuditFindings(앞.편.bundle, [앞.편.video], { runAgy: 가짜실행().fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual(codes(걸림), ['고칠 것:audio-audit']);
  assert.match(걸림[0].message, /남은 3개는 듣지 않았다/);
  assert.equal(JSON.parse(fs.readFileSync(앞.편.cache, 'utf8')).파일.vo.호출, 2);
  // 2차 배치에서 불합격 — 두 배치를 다 듣고 a6을 따로 한 번 더 들어 편 불합격
  const 뒤 = 대상(목소리('a6'));
  const 실행3 = 가짜실행();
  const r3 = await 관문.defaultListen({ target: 뒤.target, runAgy: 실행3.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(r3.판정, '불합격');
  assert.equal(r3.호출, 3);
  assert.equal(판정표(r3.결과).a6, '불합격');
  // 2차 배치부터 정상 기준을 계속 불합격으로 들으면 재시도까지 하고 앞 배치 통과까지 버려 { unreliable } — 어느 배치인지 앞에 붙인다
  const 회차부터과민 = (부터, 까지 = Infinity) => {
    let 회차 = 0;
    return 가짜실행({ 답: (names, 내용) => { 회차 += 1; const j = 판정하기(names, 내용); return 회차 >= 부터 && 회차 <= 까지 ? { 결과: j.결과.map((x) => (내용[x.파일] === 기준기본.ref_ok_male ? { ...x, 속도: '과도하게느림' } : x)) } : j; } });
  };
  const r4 = await 관문.defaultListen({ target, runAgy: 회차부터과민(2).fn, 계정: 기본계정, refFiles: 기준 });
  assert.match(r4.unreliable, /^2\/2번째 배치 — 섞는 순서를 바꿔 2번 들어도 기준 정상 목소리\(ref_ok\)가 불합격으로 나와 .*ref_ok_male: 불합격이 아니어야 하는데 불합격/);
  assert.equal(r4.호출, 3, '1차 배치 1번 + 2차 배치 2번');
  assert.equal(r4.판정, undefined);
  // 2차 배치 첫 회차만 어긋나면 그 배치만 다시 듣고 편 판정을 낸다
  const r4b = await 관문.defaultListen({ target, runAgy: 회차부터과민(2, 2).fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual([r4b.판정, r4b.호출, r4b.재시도], ['통과', 3, 1]);
  assert.equal(r4b.기준결과.length, 6, '배치마다 채택한 회차의 기준 셋만 남긴다');
  // 2차 배치의 agy 실패도 어느 배치인지 붙여 { error }
  let 번 = 0;
  const 둘째실패 = async (arg) => { 번 += 1; if (번 === 2) throw new Error('quota exhausted'); return 가짜실행().fn(arg); };
  const r5 = await 관문.defaultListen({ target, runAgy: 둘째실패, 계정: 기본계정, refFiles: 기준 });
  assert.match(r5.error, /^2\/2번째 배치 — quota exhausted/);
  // 대상이 3개 이하면 배치 말머리 없이 한 번
  const 셋 = { mode: 'vo', files: target.files.slice(0, 관문.BATCH_SIZE) };
  const 실행6 = 가짜실행({ throws: new Error('quota exhausted') });
  assert.equal((await 관문.defaultListen({ target: 셋, runAgy: 실행6.fn, 계정: 기본계정, refFiles: 기준 })).error, 'quota exhausted');
});

/* ── 확인 청취(v5) — 묶어 들은 판의 불합격은 그 대상 하나와 기준 셋만 순서를 바꿔 한 번 더 듣고, 둘 다 불합격일 때만 불합격으로 친다 ── */

// 회차마다 답을 바꾸는 가짜 판정 — 바꾸기(회차, 결과 줄, 파일 내용)가 돌려준 줄로 갈아 끼운다(undefined면 내용대로 답한다)
const 회차답 = (바꾸기) => {
  let 회차 = 0;
  return (names, 내용) => { 회차 += 1; return { 결과: 판정하기(names, 내용).결과.map((x) => 바꾸기(회차, x, 내용[x.파일]) || x) }; };
};
// 12-02 사진부탁 m1b처럼 같은 판 불량 기준의 설명이 정상 대상에 옮겨 붙은 오판
const 오판값 = Object.freeze({ 속도: '과도하게느림', 음질: '기계음왜곡또는깨짐', 자연스러움_10점: 2, 판정: '불합격', 이유: '불량 기준처럼 물먹은 듯 울리고 축 늘어진다' });
const 둔감값 = Object.freeze({ 속도: '정상', 음질: '깨끗함', 자연스러움_10점: 9, 판정: '통과' });
// 앞 n회차에서만 FLIP이 든 정상 대상을 오판하고, 그 뒤 회차는 내용대로 듣는 귀
const 앞만오판 = (n = 1) => 회차답((회, x, s) => (회 <= n && s.includes('FLIP') ? { ...x, ...오판값 } : undefined));
const 소리순서 = (x) => x.names.map((n) => x.내용[n]);

test('확인 청취 뒤집힘 — 묶어 들은 판의 불합격이 따로 들은 판에서 통과면 그 대상은 「확인」(이유에 두 판의 판정과 점수)이 되고 뒤 배치도 끝까지 들으며, 12-02 편도 확인할 것(audio-audit-warn)', async (t) => {
  const 기준 = 기준만들기(t);
  const 기준글 = Object.values(기준기본);
  const 편 = 편만들기(t, { name: 'LAB_사진부탁_mn_20261202', vo: { a1: '정상 a1', a2: '정상 a2 FLIP', a3: '정상 a3', a4: '정상 a4', a5: '정상 a5', a6: '정상 a6' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  const 실행 = 가짜실행({ 답: 앞만오판(1) });
  const r = await 관문.defaultListen({ target, runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(r.unreliable, undefined);
  assert.equal(r.판정, '확인');
  assert.equal(r.호출, 3, '1차 배치 + a2 확인 청취 + 2차 배치');
  assert.deepEqual(실행.받은.map((x) => x.names), [클립들(6), 클립들(4), 클립들(6)]);
  assert.deepEqual(Object.values(실행.받은[1].내용).sort(), ['정상 a2 FLIP', ...기준글].sort(), '확인 청취는 a2 하나 + 기준 셋');
  assert.deepEqual(Object.values(실행.받은[2].내용).sort(), ['정상 a4', '정상 a5', '정상 a6', ...기준글].sort(), '뒤집힌 뒤에도 2차 배치를 듣는다');
  assert.deepEqual(판정표(r.결과), { a1: '통과', a2: '확인', a3: '통과', a4: '통과', a5: '통과', a6: '통과' });
  const a2 = r.결과.find((x) => x.id === 'a2');
  assert.equal(a2.이유, '묶어 들은 판은 불합격 2/10, 따로 들은 판은 통과 9.5/10 — 판정이 갈려 확인으로 둔다. 불량 기준처럼 물먹은 듯 울리고 축 늘어진다');
  assert.deepEqual([a2.속도, a2.음질, a2.자연스러움_10점], ['정상', '깨끗함', 9.5], '속도 · 음질 · 점수는 따로 들은 판의 값');
  assert.deepEqual(a2.확인청취, { 판정: '통과', 자연스러움_10점: 9.5, 이유: '자연스럽다' });
  assert.deepEqual(a2.묶음판정, { 판정: '불합격', 자연스러움_10점: 2 });
  assert.deepEqual(r.확인청취, { 확정: 0, 뒤집힘: 1 });
  assert.deepEqual([r.과도한_감속, r.기계음_왜곡, r.발음_깨짐_잡음], [false, false, false], '뒤집힌 줄은 불합격 표시로 세지 않는다');
  assert.match(r.요약, /^순수 목소리 6개를 들었다 — 불합격 0 · 확인 1 · 통과 5\..* 불합격으로 들린 1개는 따로 한 번 더 들었다\(확정 0 · 뒤집힘 1\)\.$/);
  assert.doesNotMatch(r.요약, /듣지 않았다/);
  // 감사 흐름 — 12-02 편이라도 확인할 것이고, 걸림 글에 두 판의 판정이 보이며, 캐시에 확인 청취 칸이 남는다
  const 걸림 = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 가짜실행({ 답: 앞만오판(1) }).fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual(codes(걸림), ['확인할 것:audio-audit-warn']);
  assert.match(걸림[0].message, /a2 확인\(묶어 들은 판은 불합격 2\/10, 따로 들은 판은 통과 9\.5\/10 — 판정이 갈려 확인으로 둔다/);
  const 칸 = JSON.parse(fs.readFileSync(편.cache, 'utf8')).파일.vo;
  assert.deepEqual([칸.schemaVersion, 칸.판정, 칸.호출], [5, '확인', 3]);
  assert.deepEqual(칸.확인청취, { 확정: 0, 뒤집힘: 1 });
  assert.deepEqual(칸.결과.find((x) => x.id === 'a2').묶음판정, { 판정: '불합격', 자연스러움_10점: 2 });
  assert.equal(칸.결과.find((x) => x.id === 'a2').확인청취.판정, '통과');
});

test('확인 청취 확정 — 따로 들어도 불합격이면 확정이라 편은 불합격이고 뒤 배치는 부르지 않으며, 12-02 편은 고칠 것', async (t) => {
  const 기준 = 기준만들기(t);
  const 편 = 편만들기(t, { name: 'LAB_병원에서_mn_20261202', vo: { a1: '정상 a1', a2: 'BROKEN a2', a3: '정상 a3', a4: '정상 a4', a5: '정상 a5', a6: '정상 a6' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  const 실행 = 가짜실행();
  const r = await 관문.defaultListen({ target, runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(r.판정, '불합격');
  assert.equal(r.호출, 2, '1차 배치 + a2 확인 청취 — 2차 배치는 부르지 않는다');
  assert.equal(실행.받은.length, 2);
  assert.deepEqual(Object.values(실행.받은[1].내용).sort(), ['BROKEN a2', ...Object.values(기준기본)].sort());
  assert.deepEqual(판정표(r.결과), { a1: '통과', a2: '불합격', a3: '통과' });
  const a2 = r.결과.find((x) => x.id === 'a2');
  assert.equal(a2.이유, '물먹은 듯 울리고 부르르 떨리며 축 늘어진다', '확정된 줄의 이유는 묶음 판 그대로');
  assert.deepEqual(a2.확인청취, { 판정: '불합격', 자연스러움_10점: 2, 이유: '물먹은 듯 울리고 부르르 떨리며 축 늘어진다' });
  assert.deepEqual(a2.묶음판정, { 판정: '불합격', 자연스러움_10점: 2 });
  assert.deepEqual(r.확인청취, { 확정: 1, 뒤집힘: 0 });
  assert.match(r.요약, / 불합격으로 들린 1개는 따로 한 번 더 들었다\(확정 1 · 뒤집힘 0\)\. 앞 배치에서 불합격이 나와 남은 3개는 듣지 않았다\.$/);
  const 걸림 = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 가짜실행().fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual(codes(걸림), ['고칠 것:audio-audit']);
  assert.deepEqual(JSON.parse(fs.readFileSync(편.cache, 'utf8')).파일.vo.확인청취, { 확정: 1, 뒤집힘: 0 });
});

test('확인 청취 실패 — 확인 청취가 error이거나 다시 들어도 기준이 어긋나거나 답에서 그 대상이 빠지면 { unreliable }(audio-audit-unreliable, 확인할 것)이고 캐시에 남기지 않는다', async (t) => {
  const 기준 = 기준만들기(t);
  const 편 = 편만들기(t, { name: 'LAB_확인실패_20261202', vo: { m1: 'BROKEN m1', m2: '정상 m2' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  // ① 확인 청취(둘째 부름)가 몫에 걸린다
  const 둘째부터실패 = () => { let 번 = 0; const 바른 = 가짜실행(); return async (arg) => { 번 += 1; if (번 >= 2) throw new Error('quota exhausted'); return 바른.fn(arg); }; };
  const 실패 = await 관문.defaultListen({ target, runAgy: 둘째부터실패(), 계정: 기본계정, refFiles: 기준 });
  assert.equal(실패.판정, undefined);
  assert.equal(실패.결과, undefined);
  assert.equal(실패.unreliable, '불합격으로 들린 m1를 따로 다시 들어 확인하지 못했다(quota exhausted)');
  assert.equal(실패.호출, 2);
  assert.equal(실패.기준결과, undefined, '확인 청취에서 아무것도 못 들었다');
  // ② 확인 청취에서 불량 기준을 계속 놓친다 — 보통 배치처럼 순서를 바꿔 한 번 더 듣고, 그래도 어긋나면 멈춘다
  const 뒤로둔감 = (부터, 까지 = Infinity) => 가짜실행({ 답: 회차답((회, x, s) => (회 >= 부터 && 회 <= 까지 && s === 기준기본.ref_broken_slowdown ? { ...x, ...둔감값 } : undefined)) });
  const 둔감 = await 관문.defaultListen({ target, runAgy: 뒤로둔감(2).fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(둔감.판정, undefined);
  assert.match(둔감.unreliable, /^불합격으로 들린 m1를 따로 다시 들어 확인하지 못했다\(섞는 순서를 바꿔 2번 들어도 기준 불량 목소리\(ref_broken\)를 불합격으로 잡지 못해 이 회차 청취를 믿을 수 없다: ref_broken_slowdown: 불합격이어야 하는데 통과/);
  assert.deepEqual([둔감.호출, 둔감.재시도], [3, 1], '묶음 판 1번 + 확인 청취 2번');
  assert.equal(판정표(둔감.기준결과).ref_broken_slowdown, '통과', '확인 청취의 기준 판정을 보인다');
  // 확인 청취의 첫 회차만 어긋나면 순서를 바꾼 둘째 회차로 확정한다
  const 한번만 = await 관문.defaultListen({ target, runAgy: 뒤로둔감(2, 2).fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual([한번만.판정, 한번만.호출, 한번만.재시도], ['불합격', 3, 1]);
  assert.deepEqual(한번만.확인청취, { 확정: 1, 뒤집힘: 0 });
  // ③ 확인 청취 답에서 그 대상이 빠졌다
  let 회 = 0;
  const 빠뜨림 = 가짜실행({ 답: (names, 내용) => { 회 += 1; const j = 판정하기(names, 내용); return 회 === 1 ? j : { 결과: j.결과.filter((x) => 내용[x.파일] !== 'BROKEN m1') }; } });
  const 빠짐 = await 관문.defaultListen({ target, runAgy: 빠뜨림.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(빠짐.판정, undefined);
  assert.equal(빠짐.unreliable, '불합격으로 들린 m1를 따로 다시 들어 확인하지 못했다(확인 청취 답에 이 파일 판정이 빠졌다)');
  // 감사 흐름 — 확인할 것(audio-audit-unreliable)으로 내리고 남기지 않는다(12-02 편이라도 m1 불합격을 고칠 것으로 올리지 않는다)
  for (const runAgy of [둘째부터실패(), 뒤로둔감(2).fn]) {
    const 걸림 = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy, 계정: 기본계정, refFiles: 기준 });
    assert.deepEqual(codes(걸림), ['확인할 것:audio-audit-unreliable']);
    assert.match(걸림[0].message, /^AI 오디오 청취를 믿을 수 없다\(불합격으로 들린 m1를 따로 다시 들어 확인하지 못했다\(/);
    assert.equal(fs.existsSync(편.cache), false);
  }
});

test('확인 청취 둘 — 한 배치에 불합격이 둘이고 하나만 확정되면 편은 불합격, 뒤집힌 하나는 「확인」으로 남는다', async (t) => {
  const 기준 = 기준만들기(t);
  const 기준글 = Object.values(기준기본);
  const 편 = 편만들기(t, { name: 'LAB_둘중하나_20261202', vo: { m1: 'BROKEN m1', m2: '정상 m2 FLIP', m3: '정상 m3' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  const 실행 = 가짜실행({ 답: 앞만오판(1) });
  const r = await 관문.defaultListen({ target, runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(r.판정, '불합격');
  assert.equal(r.호출, 3, '묶음 판 + 불합격 둘의 확인 청취');
  assert.deepEqual(실행.받은.slice(1).map((x) => Object.values(x.내용).find((s) => !기준글.includes(s))).sort(), ['BROKEN m1', '정상 m2 FLIP'], '불합격마다 따로 듣는다');
  assert.deepEqual(판정표(r.결과), { m1: '불합격', m2: '확인', m3: '통과' });
  assert.deepEqual(r.확인청취, { 확정: 1, 뒤집힘: 1 });
  assert.match(r.요약, /^순수 목소리 3개를 들었다 — 불합격 1 · 확인 1 · 통과 1\..* 불합격으로 들린 2개는 따로 한 번 더 들었다\(확정 1 · 뒤집힘 1\)\.$/);
  const 걸림 = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 가짜실행({ 답: 앞만오판(1) }).fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual(codes(걸림), ['고칠 것:audio-audit']);
  assert.match(걸림[0].message, /m1 과도한_감속·기계음_왜곡/);
  assert.match(걸림[0].message, /m2 확인\(묶어 들은 판은 불합격 2\/10, 따로 들은 판은 통과 9\.5\/10/);
});

test('확인 청취 단독 — 대상이 하나뿐인 판(wav 하나 · 최종본 mp4)도 불합격이면 순서를 바꿔 한 번 더 듣고, 따로 들은 판이 통과면 종료 코드가 1이 아니다', async (t) => {
  const 찍힘 = [];
  t.mock.method(console, 'log', (...a) => 찍힘.push(a.join(' ')));
  t.mock.method(console, 'error', (...a) => 찍힘.push(a.join(' ')));
  const 기준 = 기준만들기(t);
  const 편 = 편만들기(t, { vo: { m1b: '정상 m1b FLIP' } });
  // 가짜 listen을 쓰지 않고 실제 defaultListen에 가짜 runAgy만 끼운다
  const 실행 = 가짜실행({ 답: 앞만오판(1) });
  const 듣기 = (arg) => 관문.defaultListen({ ...arg, runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(await 관문.main([편.wavs.m1b], { listen: 듣기 }), 0, '판정이 갈려 확인 — 1이 아니다');
  assert.deepEqual(실행.받은.map((x) => x.names), [클립들(4), 클립들(4)], '같은 네 파일을 두 번 듣는다');
  assert.ok(찍힘.some((s) => /^오디오 청취 · 순수 목소리 1개 · 확인 · /.test(s)), 찍힘.join('\n'));
  assert.ok(찍힘.some((s) => /불합격으로 들린 1개는 따로 한 번 더 들었다\(확정 0 · 뒤집힘 1\)/.test(s)), 찍힘.join('\n'));
  assert.ok(찍힘.some((s) => s.includes('· m1b 확인 (정상 · 깨끗함 · 9.5/10) 「정상 m1b FLIP」 — 묶어 들은 판은 불합격 2/10, 따로 들은 판은 통과 9.5/10 — 판정이 갈려 확인으로 둔다.')), 찍힘.join('\n'));
  // 따로 들어도 불합격이면 확정이라 1
  assert.equal(await 관문.main([편.wavs.m1b], { listen: (arg) => 관문.defaultListen({ ...arg, runAgy: 가짜실행({ 답: 앞만오판(2) }).fn, 계정: 기본계정, refFiles: 기준 }) }), 1);
  // 최종본 mp4 판(대상 final_mix.wav 하나)도 같다
  const 뽑기 = async (_video, out) => { fs.writeFileSync(out, '모노 FLIP'); return { path: out, bytes: 9 }; };
  const 영상실행 = 가짜실행({ 답: 앞만오판(1) });
  const v = await 관문.defaultListen({ target: { mode: 'video', file: 'C:/편/게시/video.mp4', rel: '게시/video.mp4' }, extract: 뽑기, runAgy: 영상실행.fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual([v.판정, v.호출], ['확인', 2]);
  assert.deepEqual(영상실행.받은.map((x) => x.names), [클립들(4), 클립들(4)]);
  assert.deepEqual(v.확인청취, { 확정: 0, 뒤집힘: 1 });
});

test('확인 청취 순서 — 같은 파일 묶음(대상 하나 + 기준 셋)을 다시 들어도 섞는 순서는 처음 판과 다르고, 처음 판이 재시도 순서였어도 겹치지 않는다', async (t) => {
  const 기준 = 기준만들기(t);
  const 편 = 편만들기(t, { vo: { m1: '정상 m1 FLIP' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  // ① 처음 판이 기본 순서 — 확인 청취는 같은 네 파일을 다른 순서로 듣는다
  const 실행 = 가짜실행({ 답: 앞만오판(1) });
  const r = await 관문.defaultListen({ target, runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
  assert.equal(r.판정, '확인');
  assert.deepEqual([...소리순서(실행.받은[1])].sort(), [...소리순서(실행.받은[0])].sort(), '같은 파일 묶음');
  assert.notDeepEqual(소리순서(실행.받은[1]), 소리순서(실행.받은[0]), '섞는 순서가 다르다');
  // ② 'confirm-m1'로 섞은 순서가 마침 처음 판의 재시도(retry-1) 순서와 같아지는 내용을 찾아 깐다 — 그래도 확인 청취는 다른 순서로 듣는다
  const 기준items = 관문.기준준비(기준);
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '오디오청취-겹침-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  let 겹친 = null;
  for (let i = 0; i < 2000 && 겹친 === null; i += 1) {
    const f = path.join(방, `m1_${i}.wav`);
    fs.writeFileSync(f, `정상 m1 FLIP ${i}`);
    const items = [{ id: 'm1', path: f }, ...기준items];
    const 섞음 = (salt) => 관문.블라인드순서(items, salt).map((x) => x.path).join('\n');
    if (섞음('confirm-m1') === 섞음('retry-1')) 겹친 = fs.readFileSync(f, 'utf8');
  }
  assert.ok(겹친, 'confirm-m1 순서가 retry-1 순서와 같아지는 내용을 찾았다');
  fs.writeFileSync(편.wavs.m1, 겹친);
  // 첫 회차는 불량 기준을 놓쳐 retry-1로 다시 듣고, 그 판에서 m1을 오판하고, 확인 청취에서는 제대로 듣는다
  const 첫회차둔감 = 가짜실행({ 답: 회차답((회, x, s) => (회 === 1 && s === 기준기본.ref_broken_slowdown ? { ...x, ...둔감값 } : 회 <= 2 && s.includes('FLIP') ? { ...x, ...오판값 } : undefined)) });
  const r2 = await 관문.defaultListen({ target, runAgy: 첫회차둔감.fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual([r2.판정, r2.호출, r2.재시도], ['확인', 3, 1], '기본 순서(기준 어긋남) · retry-1(m1 불합격) · 확인 청취(통과)');
  const [기본, 재시도, 확인] = 첫회차둔감.받은.map(소리순서);
  assert.notDeepEqual(재시도, 기본);
  assert.notDeepEqual(확인, 재시도, '처음 판이 쓴 재시도 순서와 다르다');
  assert.notDeepEqual(확인, 기본, '기본 순서와도 다르다');
});

// 묶음 판(파일 다섯 이상)에서는 오판 표식이 든 대상을 불합격으로 잘못 듣고, 확인 청취 방(파일 넷)에 실패 표식이 든 대상이 있으면 불량 기준을 계속 놓친다.
// 묶음 판 답은 앞 표식이 든 줄을 맨 앞에 둬서, 어느 불합격을 먼저 다시 듣는지 정한다.
const 확인갈림답 = ({ 오판 = ['FLIP'], 실패 = 'FLIP', 앞 = '' } = {}) => (names, 내용) => {
  const 묶음 = names.length > 4;
  const 실패방 = !묶음 && Object.values(내용).some((s) => s.includes(실패));
  const 결과 = 판정하기(names, 내용).결과.map((x) => {
    const s = 내용[x.파일];
    if (묶음 && 오판.some((m) => s.includes(m))) return { ...x, ...오판값 };
    if (실패방 && s === 기준기본.ref_broken_slowdown) return { ...x, ...둔감값 };
    return x;
  });
  const 먼저 = 앞 ? 결과.filter((x) => 내용[x.파일].includes(앞)) : [];
  return { 결과: [...먼저, ...결과.filter((x) => !먼저.includes(x))] };
};
const 대상글 = (받은) => Object.values(받은.내용).find((s) => !Object.values(기준기본).includes(s));

test('확인 청취 미확정 — 한 배치에서 하나는 확정되고 다른 하나는 다시 듣지 못하면(어느 쪽을 먼저 듣든) 편은 불합격 · 고칠 것 · 캐시에 남고, 못 들은 쪽은 「확인」에 못 했다는 표시가 남는다', async (t) => {
  const 기준 = 기준만들기(t);
  const 편 = 편만들기(t, { name: 'LAB_미확정_20261202', vo: { m1: 'BROKEN m1', m2: '정상 m2 FLIP' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  // ⓐ 확정(m1)을 먼저, 실패(m2)를 나중에 ⓑ 실패(m2)를 먼저, 확정(m1)을 나중에 — 실패에서 멈추지 않고 나머지도 다시 듣는다
  for (const [먼저, 차례] of [['BROKEN m1', ['BROKEN m1', '정상 m2 FLIP', '정상 m2 FLIP']], ['FLIP', ['정상 m2 FLIP', '정상 m2 FLIP', 'BROKEN m1']]]) {
    const 실행 = 가짜실행({ 답: 확인갈림답({ 앞: 먼저 }) });
    const r = await 관문.defaultListen({ target, runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
    assert.equal(r.unreliable, undefined, 먼저);
    assert.equal(r.판정, '불합격', 먼저);
    assert.deepEqual(실행.받은.slice(1).map(대상글), 차례, 먼저);
    assert.deepEqual([r.호출, r.재시도], [4, 1], `${먼저} — 묶음 판 1번 + m1 확인 1번 + m2 확인 2번(재시도)`);
    assert.deepEqual(판정표(r.결과), { m1: '불합격', m2: '확인' }, 먼저);
    const m2 = r.결과.find((x) => x.id === 'm2');
    assert.match(m2.이유, /^묶어 들은 판은 불합격 2\/10, 따로 다시 들어 확인하지 못했다\(섞는 순서를 바꿔 2번 들어도 기준 불량 목소리\(ref_broken\)를 불합격으로 잡지 못해/, 먼저);
    assert.equal(m2.확인청취.판정, null, 먼저);
    assert.match(m2.확인청취.못함, /^섞는 순서를 바꿔 2번 들어도 기준 불량 목소리/, 먼저);
    assert.deepEqual(m2.묶음판정, { 판정: '불합격', 자연스러움_10점: 2 }, 먼저);
    assert.deepEqual([m2.속도, m2.음질, m2.자연스러움_10점], ['', '', 2], `${먼저} — 묶음 판의 불량 값은 지우고(다시 불합격으로 세지 않게) 점수는 남긴다`);
    assert.deepEqual(r.확인청취, { 확정: 1, 뒤집힘: 0, 미확정: 1 }, 먼저);
    assert.match(r.요약, /불합격 1 · 확인 1 · 통과 0\..* 불합격으로 들린 1개는 따로 한 번 더 들었다\(확정 1 · 뒤집힘 0\)\. 불합격으로 들린 1개는 따로 다시 듣지 못해 확인으로 남겼다\.$/, 먼저);
  }
  // 감사 흐름 — 12-02 편이라 고칠 것이고 캐시에 남는다
  const 걸림 = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 가짜실행({ 답: 확인갈림답({ 앞: 'FLIP' }) }).fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual(codes(걸림), ['고칠 것:audio-audit']);
  assert.match(걸림[0].message, /m2 확인\(묶어 들은 판은 불합격 2\/10, 따로 다시 들어 확인하지 못했다/);
  const 칸 = JSON.parse(fs.readFileSync(편.cache, 'utf8')).파일.vo;
  assert.equal(칸.판정, '불합격');
  assert.deepEqual(칸.확인청취, { 확정: 1, 뒤집힘: 0, 미확정: 1 });
  assert.equal(칸.결과.find((x) => x.id === 'm2').확인청취.판정, null);
  assert.match(칸.결과.find((x) => x.id === 'm2').확인청취.못함, /섞는 순서를 바꿔 2번 들어도/);
});

test('확인 청취 미확정만 — 확정 없이 다시 듣지 못한 불합격이 있으면 배치의 나머지 불합격까지 다시 들어 본 뒤 지금처럼 { unreliable }(캐시 없음)이고, 못 들은 대상을 모두 적는다', async (t) => {
  const 기준 = 기준만들기(t);
  // ⓒ m1은 따로 들으니 통과(뒤집힘), m2는 다시 듣지 못함 — 어느 쪽을 먼저 듣든 둘 다 다시 들어 본 뒤에 멈춘다
  const 편 = 편만들기(t, { name: 'LAB_미확정만_20261202', vo: { m1: '정상 m1 FLOP', m2: '정상 m2 FLIP' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  for (const 먼저 of ['FLOP', 'FLIP']) {
    const r = await 관문.defaultListen({ target, runAgy: 가짜실행({ 답: 확인갈림답({ 오판: ['FLIP', 'FLOP'], 앞: 먼저 }) }).fn, 계정: 기본계정, refFiles: 기준 });
    assert.equal(r.판정, undefined, 먼저);
    assert.equal(r.결과, undefined, 먼저);
    assert.match(r.unreliable, /^불합격으로 들린 m2를 따로 다시 들어 확인하지 못했다\(섞는 순서를 바꿔 2번 들어도 기준 불량 목소리/, 먼저);
    assert.equal(r.호출, 4, `${먼저} — 묶음 판 1번 + m1 확인 1번 + m2 확인 2번`);
    assert.equal(판정표(r.기준결과).ref_broken_slowdown, '통과', `${먼저} — 다시 듣지 못한 확인 판의 기준 판정을 보인다`);
  }
  const 걸림 = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 가짜실행({ 답: 확인갈림답({ 오판: ['FLIP', 'FLOP'] }) }).fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual(codes(걸림), ['확인할 것:audio-audit-unreliable']);
  assert.equal(fs.existsSync(편.cache), false);
  // 둘 다 몫에 걸려 다시 듣지 못하면 두 이름을 함께 적고 첫 까닭을 붙인다
  const 둘편 = 편만들기(t, { name: 'LAB_둘다못들음_20261202', vo: { m1: 'BROKEN m1', m2: 'BROKEN m2' } });
  const [둘target] = 관문.collectAudioTargets(둘편.bundle, [둘편.video]);
  let 번 = 0;
  const 바른 = 가짜실행();
  const 둘째부터실패 = async (arg) => { 번 += 1; if (번 >= 2) throw new Error('quota exhausted'); return 바른.fn(arg); };
  const 둘 = await 관문.defaultListen({ target: 둘target, runAgy: 둘째부터실패, 계정: 기본계정, refFiles: 기준 });
  assert.match(둘.unreliable, /^불합격으로 들린 (m1, m2|m2, m1)를 따로 다시 들어 확인하지 못했다\(quota exhausted\)$/);
  assert.equal(둘.호출, 3, '두 대상 모두 다시 들어 보려 했다');
  assert.equal(둘.기준결과, undefined);
});

test('확인 청취 재시도 순서 — 확인 청취가 기준이 어긋나 재시도해도 묶음 판에서 받아들인 순서(retry-1)나 같은 확인 청취의 앞 판 순서로는 다시 듣지 않는다', async (t) => {
  const 기준 = 기준만들기(t);
  const 편 = 편만들기(t, { vo: { m1: '정상 m1 FLIP' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  // 보통 salt라면 확인 청취의 재시도(confirm-m1-retry-1)가 묶음 판의 받아들인 판(retry-1)과 똑같이 섞이는 내용을 찾아 깐다
  // (확인 청취의 첫 판 confirm-m1은 겹치지 않는 것으로 골라, 재시도에서만 피하기가 일하게 한다)
  const 기준items = 관문.기준준비(기준);
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '오디오청취-재시도겹침-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  let 찾은 = null;
  for (let i = 0; i < 5000 && 찾은 === null; i += 1) {
    const f = path.join(방, `m1_${i}.wav`);
    fs.writeFileSync(f, `정상 m1 FLIP ${i}`);
    const items = [{ id: 'm1', path: f }, ...기준items];
    const 섞음 = (salt) => 관문.블라인드순서(items, salt).map((x) => x.path).join('\n');
    if (섞음('confirm-m1-retry-1') === 섞음('retry-1') && 섞음('confirm-m1') !== 섞음('retry-1')) 찾은 = items;
  }
  assert.ok(찾은, 'confirm-m1-retry-1 순서가 retry-1 순서와 같아지는 내용을 찾았다');
  fs.writeFileSync(편.wavs.m1, fs.readFileSync(찾은[0].path));
  const 내용순 = (salt) => 관문.블라인드순서(찾은, salt).map((x) => fs.readFileSync(x.path, 'utf8'));
  // 1회: 묶음 판 기본 순서에서 불량 기준을 놓침 → 2회: retry-1에서 m1 오판(받아들인 판) → 3회: 확인 청취 첫 판에서 불량 기준을 놓침 → 4회: 확인 청취 재시도에서 통과
  const 실행 = 가짜실행({ 답: 회차답((회, x, s) => ((회 === 1 || 회 === 3) && s === 기준기본.ref_broken_slowdown ? { ...x, ...둔감값 } : 회 === 2 && s.includes('FLIP') ? { ...x, ...오판값 } : undefined)) });
  const r = await 관문.defaultListen({ target, runAgy: 실행.fn, 계정: 기본계정, refFiles: 기준 });
  assert.deepEqual([r.판정, r.호출, r.재시도], ['확인', 4, 2]);
  const [기본, 받아들인, 확인첫, 확인재시도] = 실행.받은.map(소리순서);
  assert.deepEqual([기본, 받아들인, 확인첫], [내용순(''), 내용순('retry-1'), 내용순('confirm-m1')], '겹치지 않는 판의 salt 이름은 예전 그대로다');
  assert.notDeepEqual(확인재시도, 받아들인, '묶음 판에서 받아들인 순서와 다르다');
  assert.notDeepEqual(확인재시도, 확인첫, '같은 확인 청취의 앞 판과도 다르다');
  assert.notDeepEqual(확인재시도, 내용순('confirm-m1-retry-1'), '보통 salt 대신 번호를 붙인 salt로 섞었다');
});

test('기준 누락 — 없는 · 빈 기준 wav를 주면 agy를 부르지 않고 audio-audit-failed(확인할 것) · { error }', async (t) => {
  const 편 = 편만들기(t, { vo: { m1: 'BROKEN' } });
  const 실행 = 가짜실행();
  const [있는] = 기준만들기(t);
  const 없는 = path.join(path.dirname(있는), 'ref_없음.wav');
  const r = await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 실행.fn, 계정: 기본계정, refFiles: [있는, 없는] });
  assert.deepEqual(codes(r), ['확인할 것:audio-audit-failed']);
  assert.match(r[0].message, /기준 목소리를 못 읽어 소리를 못 들었다\(기준 목소리 wav가 없다: .*ref_없음\.wav/);
  assert.equal(실행.받은.length, 0, 'agy를 부르지 않는다');
  assert.equal(fs.existsSync(편.cache), false);
  // listen을 주입해도 기준을 못 읽으면 듣지 않는다
  const 듣기 = 가짜듣기(통과);
  assert.deepEqual(codes(await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 듣기.fn, refFiles: [없는] })), ['확인할 것:audio-audit-failed']);
  assert.equal(듣기.받은.length, 0);
  // 빈 기준 wav도 없는 것과 같다
  const 빈 = path.join(path.dirname(있는), 'ref_빈.wav');
  fs.writeFileSync(빈, '');
  assert.deepEqual(codes(await 관문.audioAuditFindings(편.bundle, [편.video], { runAgy: 실행.fn, 계정: 기본계정, refFiles: [빈] })), ['확인할 것:audio-audit-failed']);
  // defaultListen을 바로 불러도 { error }이고 agy를 부르지 않는다
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  const d = await 관문.defaultListen({ target, runAgy: 실행.fn, 계정: 기본계정, refFiles: [없는] });
  assert.match(d.error, /기준 목소리 wav가 없다/);
  assert.equal(d.판정, undefined);
  assert.equal(실행.받은.length, 0);
});

test('기준 wav — 양극단 기준 세 파일(ref_ok_female · ref_ok_male · ref_broken_slowdown)이 저장소 tools/lib/오디오청취기준/에 실제로 있고 비지 않은 RIFF/WAVE이며, 이름으로 정상 · 불량을 가른다', () => {
  const files = 관문.defaultRefFiles();
  assert.equal(files.length, 3);
  assert.deepEqual(files.map((f) => path.basename(f)), ['ref_ok_female.wav', 'ref_ok_male.wav', 'ref_broken_slowdown.wav']);
  assert.deepEqual(files.map((f) => path.basename(f)), [...관문.REF_NAMES]);
  assert.deepEqual(관문.REF_SPECS.map((s) => [s.name, s.expect]), [['ref_ok_female.wav', 'ok'], ['ref_ok_male.wav', 'ok'], ['ref_broken_slowdown.wav', 'broken']]);
  for (const f of files) {
    assert.equal(path.dirname(f), path.resolve(__dirname, '..', 'tools', 'lib', '오디오청취기준'), f);
    const st = fs.statSync(f);
    assert.ok(st.isFile() && st.size > 44, `${f} — 머리만 있는 빈 wav가 아니다`);
    const 머리 = Buffer.alloc(12);
    const fd = fs.openSync(f, 'r');
    try { fs.readSync(fd, 머리, 0, 12, 0); } finally { fs.closeSync(fd); }
    assert.equal(머리.toString('latin1', 0, 4), 'RIFF', f);
    assert.equal(머리.toString('latin1', 8, 12), 'WAVE', f);
  }
  assert.equal(new Set(files.map((f) => 관문.sha256(f))).size, 3, '세 기준은 서로 다른 소리다');
  // 기본 기준을 준비하면 정상 둘 · 불량 하나로 갈리고, 중복 회피에 쓸 SHA-256을 함께 든다
  const refs = 관문.기준준비();
  assert.deepEqual(refs.map((x) => [x.rel, x.expect, x.ref]), [['ref_ok_female.wav', 'ok', true], ['ref_ok_male.wav', 'ok', true], ['ref_broken_slowdown.wav', 'broken', true]]);
  assert.ok(refs.every((x) => x.sha256 === 관문.sha256(x.path)));
  assert.match(관문.기준지문(refs), /^[0-9a-f]{64}$/);
  assert.equal(관문.기준지문(files.map((p) => ({ path: p, rel: path.basename(p) }))), 관문.기준지문(refs), '경로만 줘도 이름으로 가른 같은 지문');
  assert.equal(관문.기준지문([]), '', '기준 없이 들으면 빈 지문');
});

/* ── 그 밖의 흐름 ── */

test('㉕ 소리 없는 영상 · 없는 파일 · 다른 브랜드는 말없이 넘긴다', async (t) => {
  const { bundle, video, cache } = 편만들기(t);
  assert.deepEqual(await 관문.audioAuditFindings(bundle, [video], { listen: 가짜듣기({ noAudio: true }).fn }), []);
  assert.equal(fs.existsSync(cache), false);
  const 듣기 = 가짜듣기(불합격);
  assert.deepEqual(await 관문.audioAuditFindings(bundle, [path.join(bundle.dir, '게시', '없는.mp4')], { listen: 듣기.fn }), []);
  const 다른 = 편만들기(t, { name: 'B_가짜쇼핑몰_20261202', prep: { 브랜드: 'synk' }, vo: { m1: 'x' } });
  assert.deepEqual(await 관문.audioAuditFindings(다른.bundle, [다른.video], { listen: 듣기.fn }), []);
  for (const 브랜드 of ['synkbrief', 'yuhobuilds']) {
    const 편 = 편만들기(t, { name: `${브랜드}_시험_20261202`, prep: { 브랜드 } });
    assert.deepEqual(codes(await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 듣기.fn })), ['고칠 것:audio-audit']);
  }
  assert.equal(듣기.받은.length, 2, '없는 파일과 다른 브랜드는 듣지 않았다');
});

test('㉕ 저장 안 함 · 끄기 — save:false면 게시/오디오청취.json을 만들지 않고, skipAudioAudit · SYNK_오디오청취=끔이면 듣지 않는다', async (t) => {
  const 편 = 편만들기(t, { vo: { m1: 'x' } });
  assert.deepEqual(await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 가짜듣기(통과).fn, save: false }), []);
  assert.equal(fs.existsSync(편.cache), false);
  const 듣기 = 가짜듣기(불합격);
  assert.deepEqual(await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 듣기.fn, skipAudioAudit: true }), []);
  process.env.SYNK_오디오청취 = '끔';
  try {
    assert.deepEqual(await 관문.audioAuditFindings(편.bundle, [편.video], { listen: 듣기.fn }), []);
  } finally { delete process.env.SYNK_오디오청취; }
  assert.equal(듣기.받은.length, 0);
});

test('㉕ 시험 격리 — node --test 안에서 listen · runAgy를 주입하지 않으면 ffmpeg · agy를 부르지 않고 빈 목록(기존 올리기 전 검사 시험 무네트워크)', async (t) => {
  const 편 = 편만들기(t, { vo: { m1: 'x' } });
  const 전 = process.env.NODE_TEST_CONTEXT;
  process.env.NODE_TEST_CONTEXT = 전 || 'child';
  // 혹시 바깥을 부르면 흔적이 남도록 가짜 agy를 끼워 둔다
  const 표시 = path.join(바깥, 'agy-불림.txt');
  const bin = path.join(바깥, 'marker-agy.js');
  fs.writeFileSync(bin, `require('fs').writeFileSync(${JSON.stringify(표시)}, 'x');`);
  process.env.SYNK_AGY_BIN = bin;
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('바깥 호출 금지'); });
  try {
    assert.deepEqual(await 관문.audioAuditFindings(편.bundle, [편.video]), []);
    assert.deepEqual(await 관문.audioAuditFindings(편.bundle, [편.video], { scriptText: '대본', voiceList: [편.wavs.m1] }), []);
  } finally {
    delete process.env.SYNK_AGY_BIN;
    if (전 === undefined) delete process.env.NODE_TEST_CONTEXT; else process.env.NODE_TEST_CONTEXT = 전;
  }
  assert.equal(fs.existsSync(표시), false, 'agy를 띄우지 않았다');
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(fs.existsSync(편.cache), false);
});

test('㉕ 판정 변환 — 통과는 걸림이 없고, 이력 글이 까닭을 앞으로 옮길 수 있게 「…판단」: 꼬리를 「 · 」로 붙인다', () => {
  const bundle = { dir: os.tmpdir(), name: 'LAB_시험_20261203', prep: {} };
  assert.equal(관문.findingFromAudit(bundle, 통과), null);
  assert.equal(관문.findingFromAudit(bundle, null), null);
  const 까닭 = 관문.findingFromAudit({ ...bundle, prep: { 오디오청취판단: '일부러' } }, 불합격, { where: '오디오 청취 x' });
  assert.match(까닭.message, /^(.*?) · (「[^」]*판단」: .*)$/, 'tools/올리기전검사.js 이력남기기의 까닭 꼴');
  assert.equal(관문.FIX_FROM, '20261202');
  assert.equal(관문.SCHEMA_VERSION, 5);
  assert.equal(관문.BATCH_SIZE, 3);
  assert.deepEqual([...관문.REF_NAMES], ['ref_ok_female.wav', 'ref_ok_male.wav', 'ref_broken_slowdown.wav']);
  assert.ok(Object.isFrozen(관문.REF_NAMES));
  assert.ok(Object.isFrozen(관문.REF_SPECS) && 관문.REF_SPECS.every(Object.isFrozen));
  assert.equal(관문.기본모델(), 'gemini-4-neon');
  assert.deepEqual([...관문.BRANDS].sort(), ['LAB', 'synkbrief', 'yuhobuilds']);
});

/* ── 단독 진단 ── */

test('단독 진단 — 편 폴더는 vo를(없으면 게시/**/video.mp4를), 파일은 그 하나를 듣고 종료 코드 0 · 1 · 2를 낸다', async (t) => {
  const 찍힘 = [];
  t.mock.method(console, 'log', (...a) => 찍힘.push(a.join(' ')));
  t.mock.method(console, 'error', (...a) => 찍힘.push(a.join(' ')));
  const 편 = 편만들기(t, { vo: { m1: 'x', m2: 'y' } });
  const 듣기 = 가짜듣기(() => ({
    ...불합격,
    결과: [
      { id: 'm1', 들린말: '감사합니다아아', 판정: '불합격', 속도: '과도하게느림', 음질: '기계음왜곡또는깨짐', 자연스러움_10점: 2, 이유: '물먹음' },
      { id: 'm2', 들린말: '가'.repeat(50), 판정: '통과', 속도: '정상', 음질: '깨끗함', 자연스러움_10점: 9, 이유: '좋다' },
    ],
    기준결과: [{ id: 'ref_broken_slowdown', expect: 'broken', ref: true, 들린말: '느린 소리', 판정: '불합격', 속도: '과도하게느림', 음질: '기계음왜곡또는깨짐', 자연스러움_10점: 2, 이유: '늘어짐' }],
  }));
  assert.equal(await 관문.main([편.bundle.dir], { listen: 듣기.fn }), 1);
  assert.equal(듣기.받은[0].target.mode, 'vo');
  assert.deepEqual(듣기.받은[0].target.files.map((f) => f.id), ['m1', 'm2']);
  assert.ok(찍힘.some((s) => /오디오 청취 · 순수 목소리 2개 · 불합격 \(기계음 왜곡 · 과도한 감속\) · gemini-4-neon-medium/.test(s)), 찍힘.join('\n'));
  assert.ok(찍힘.some((s) => /m1 불합격 \(과도하게느림 · 기계음왜곡또는깨짐 · 2\/10\) 「감사합니다아아」 — 물먹음/.test(s)), '들린말을 함께 보인다');
  assert.ok(찍힘.some((s) => s.includes(`m2 통과 (정상 · 깨끗함 · 9/10) 「${'가'.repeat(40)}…」 — 좋다`)), '긴 들린말은 40자로 줄인다');
  assert.ok(찍힘.some((s) => /\[불량 기준\] ref_broken_slowdown 불합격 .*「느린 소리」 — 늘어짐/.test(s)));
  // vo 없는 편 → 게시/**/video.mp4
  const 영상편 = 편만들기(t, { 영상들: { '01-ig/video.mp4': 'ig', '02-yt/video.mp4': 'yt' } });
  const 통과듣기 = 가짜듣기(통과);
  assert.equal(await 관문.main([영상편.bundle.dir], { listen: 통과듣기.fn }), 0);
  assert.deepEqual(통과듣기.받은.map((a) => [a.target.mode, a.target.rel]), [['video', '게시/01-ig/video.mp4'], ['video', '게시/02-yt/video.mp4']]);
  // 파일 하나 — wav는 목소리 판, mp4는 최종본 판
  const 하나 = 가짜듣기(통과);
  assert.equal(await 관문.main([편.wavs.m1], { listen: 하나.fn }), 0);
  assert.deepEqual(하나.받은[0].target, { mode: 'vo', files: [{ id: 'm1', path: 편.wavs.m1, rel: 'm1.wav' }] });
  assert.equal(await 관문.main([편.video, '--json'], { listen: 하나.fn }), 0);
  assert.equal(하나.받은[1].target.mode, 'video');
  // 못 들음은 2, 사용법 오류도 2
  assert.equal(await 관문.main([편.wavs.m1], { listen: 가짜듣기({ error: '한도' }).fn }), 2);
  assert.equal(await 관문.main([], { listen: 하나.fn }), 2);
  assert.equal(await 관문.main([path.join(편.bundle.dir, '없음.wav')], { listen: 하나.fn }), 2);
  const txt = path.join(편.bundle.dir, '메모.txt');
  fs.writeFileSync(txt, 'x');
  assert.equal(await 관문.main([txt], { listen: 하나.fn }), 2);
});

/* ── 12-05 마감귀와 함께 쓰는 청취준비 · 한판듣기 — 매일 판 관문의 지시문 · 답 틀 · 호출 순서는 바꾸지 않는다 ── */
// 고치기 전(ce1e44b419) 지시문 두 갈래와 RESPONSE_SCHEMA를 글자 그대로 박아 둔다. 바뀌면 매일 판 게시를 막는 관문의 판정이 달라진다.
const 옛지시문_기준섞임 = "[블라인드 음성 품질 검수] 현재 작업 폴더의 오디오 파일(clip_1.wav, clip_2.wav, clip_3.wav)을 read_file 도구로 모두 직접 열어 귀로 듣고, 각 파일의 음질과 속도를 편견 없이 평가해라. 다른 도구(명령 실행, 검색 등)는 절대 쓰지 마라.\n파일이 서로 뒤바뀌지 않도록, 반드시 각 파일에서 실제로 들린 대사나 소리를 「들린말」에 먼저 정확히 받아 적은 뒤 그 파일의 속도와 음질을 판정하라.\n이 파일들은 한국어 교육용 쇼츠의 캐릭터 대사와 감정 연기 클립이다. 이 중에는 정상 목소리와 함께 비정상적으로 늘리거나 기계음으로 망가진 불량 파일이 1개일 수도, 여러 개일 수도 있다.\n짧은 감탄사·웃음소리·한숨·울먹임·당황한 신음 같은 감정 연기와, 학습용으로 0.8~0.95배 정도 또박또박 천천히 읽은 목소리는 정상이다(\"통과\").\n진짜 \"불합격\"은 오직 다음 두 경우다. ① ffmpeg·타임스트레칭으로 0.5~0.65배처럼 심하게 축 늘어지고 물먹은 듯 울리거나 부르르 떨리는 위상 왜곡·기계음, ② 파일 손상·심한 지지직 노이즈·금속성 로봇 왜곡 같은 명백한 기술적 음질 파손. 가장 심한 1개만 고르지 말고, 이 기준에 해당하는 파일은 빠짐없이 모두 \"불합격\"으로 판정하라.\n각 파일마다 독립적으로 판정하라:\n- 들린말: 그 파일에서 실제로 들린 대사나 소리를 그대로 받아 적는다.\n- 속도: 자연스러운 대화·학습 속도는 \"정상\", 조금 천천히 또박또박 읽었지만 자연스러우면 \"약간느림\", 0.5~0.65배처럼 축 늘어져 부자연스러우면 \"과도하게느림\".\n- 음질: 깨끗하면 \"깨끗함\", 약간 어색하면 \"약간어색함\", 물먹은 듯 울리거나 부르르 떨리는 위상 왜곡·기계음·찢어짐·잡음이 뚜렷하면 \"기계음왜곡또는깨짐\".\n- 판정: 속도=\"과도하게느림\"이거나 음질=\"기계음왜곡또는깨짐\"이면 \"불합격\", 경미한 의심은 \"확인\", 자연스럽고 깨끗하면 \"통과\".\n결과에는 파일마다 한 칸씩 넣고, 「파일」에는 위 파일 이름을 그대로 적고, 「이유」는 한국어 한 문장으로 쓴다.";
const 옛지시문_대본참고 = "[블라인드 음성 품질 검수] 현재 작업 폴더의 오디오 파일(clip_1.wav)을 read_file 도구로 모두 직접 열어 귀로 듣고, 각 파일의 음질과 속도를 편견 없이 평가해라. 다른 도구(명령 실행, 검색 등)는 절대 쓰지 마라.\n파일이 서로 뒤바뀌지 않도록, 반드시 각 파일에서 실제로 들린 대사나 소리를 「들린말」에 먼저 정확히 받아 적은 뒤 그 파일의 속도와 음질을 판정하라.\n이 파일들은 한국어 교육용 쇼츠의 캐릭터 대사와 감정 연기 클립이다. 비정상적으로 늘리거나 기계음으로 망가진 불량 파일이 섞여 있을 수도 있고, 모두 정상일 수도 있다.\n짧은 감탄사·웃음소리·한숨·울먹임·당황한 신음 같은 감정 연기와, 학습용으로 0.8~0.95배 정도 또박또박 천천히 읽은 목소리는 정상이다(\"통과\").\n진짜 \"불합격\"은 오직 다음 두 경우다. ① ffmpeg·타임스트레칭으로 0.5~0.65배처럼 심하게 축 늘어지고 물먹은 듯 울리거나 부르르 떨리는 위상 왜곡·기계음, ② 파일 손상·심한 지지직 노이즈·금속성 로봇 왜곡 같은 명백한 기술적 음질 파손. 가장 심한 1개만 고르지 말고, 이 기준에 해당하는 파일은 빠짐없이 모두 \"불합격\"으로 판정하라.\n각 파일마다 독립적으로 판정하라:\n- 들린말: 그 파일에서 실제로 들린 대사나 소리를 그대로 받아 적는다.\n- 속도: 자연스러운 대화·학습 속도는 \"정상\", 조금 천천히 또박또박 읽었지만 자연스러우면 \"약간느림\", 0.5~0.65배처럼 축 늘어져 부자연스러우면 \"과도하게느림\".\n- 음질: 깨끗하면 \"깨끗함\", 약간 어색하면 \"약간어색함\", 물먹은 듯 울리거나 부르르 떨리는 위상 왜곡·기계음·찢어짐·잡음이 뚜렷하면 \"기계음왜곡또는깨짐\".\n- 판정: 속도=\"과도하게느림\"이거나 음질=\"기계음왜곡또는깨짐\"이면 \"불합격\", 경미한 의심은 \"확인\", 자연스럽고 깨끗하면 \"통과\".\n결과에는 파일마다 한 칸씩 넣고, 「파일」에는 위 파일 이름을 그대로 적고, 「이유」는 한국어 한 문장으로 쓴다.\n\n[대본 참고 — 화면 글 · 나레이션 원고라 실제 소리와 다를 수 있다]\n첫 줄 둘째 줄";
const 옛답틀 = "{\"type\":\"object\",\"properties\":{\"결과\":{\"type\":\"array\",\"items\":{\"type\":\"object\",\"properties\":{\"파일\":{\"type\":\"string\"},\"들린말\":{\"type\":\"string\"},\"속도\":{\"type\":\"string\",\"enum\":[\"정상\",\"약간느림\",\"과도하게느림\"]},\"음질\":{\"type\":\"string\",\"enum\":[\"깨끗함\",\"약간어색함\",\"기계음왜곡또는깨짐\"]},\"자연스러움_10점\":{\"type\":\"number\"},\"판정\":{\"type\":\"string\",\"enum\":[\"통과\",\"확인\",\"불합격\"]},\"이유\":{\"type\":\"string\"}},\"required\":[\"파일\",\"들린말\",\"속도\",\"음질\",\"자연스러움_10점\",\"판정\",\"이유\"]}}},\"required\":[\"결과\"]}";

test('청취준비 · 한판듣기 — 매일 판 지시문 두 갈래와 답 틀이 고치기 전과 글자까지 같고, 기본값으로 부르면 그 글과 틀이 agy에 그대로 간다', async (t) => {
  assert.equal(관문.지시문({ names: 클립들(3), scriptText: '', 기준섞임: true }), 옛지시문_기준섞임);
  assert.equal(관문.지시문({ names: ['clip_1.wav'], scriptText: '  첫 줄\n 둘째   줄 ', 기준섞임: false }), 옛지시문_대본참고);
  assert.equal(JSON.stringify(관문.RESPONSE_SCHEMA), 옛답틀);
  // 한판듣기를 바로 부르면(지시문짓기 · 답틀 생략) 매일 판의 글과 틀이 간다 — 대상 하나 + 기준 둘이면 clip_1 … clip_3
  const 준비 = 관문.청취준비({ 계정: 기본계정 });
  assert.equal(준비.selectedModel, 'gemini-4-neon-medium');
  const 기준 = 기준만들기(t);
  const 대상 = path.join(path.dirname(기준[0]), '대상.wav');
  fs.writeFileSync(대상, '정상 대상');
  const 실행 = 가짜실행();
  const r = await 관문.한판듣기({ ...준비, model: 관문.기본모델, thinking: 'medium', timeoutMs: 120_000, runAgy: 실행.fn,
    items: [{ id: 'm1', path: 대상 }, { id: 'ref_ok_female', path: 기준[0], ref: true, expect: 'ok' }, { id: 'ref_broken_slowdown', path: 기준[2], ref: true, expect: 'broken' }] });
  assert.equal(r.error, undefined, r.error);
  assert.equal(실행.받은[0].지시, 옛지시문_기준섞임);
  assert.equal(JSON.stringify(실행.받은[0].스키마), 옛답틀);
  assert.deepEqual(Object.keys(r.fileMap).sort(), 클립들(3));
  // defaultListen의 대본 참고 판(기준 없이 목소리 하나)도 고치기 전 글 그대로
  const 편 = 편만들기(t, { vo: { m1: '정상 목소리' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  const 홀로 = 가짜실행();
  const 판 = await 관문.defaultListen({ target, scriptText: '  첫 줄\n 둘째   줄 ', runAgy: 홀로.fn, 계정: 기본계정, refFiles: [] });
  assert.equal(판.판정, '통과');
  assert.equal(홀로.받은[0].지시, 옛지시문_대본참고);
  assert.equal(JSON.stringify(홀로.받은[0].스키마), 옛답틀);
});

test('청취준비 — defaultListen은 준비 함수를 거쳐 고치기 전과 같은 순서(계정 고르기 → 설정 파일 → 구독 설정 확인 → 구독 모델 → agy)로 부르고, 막히면 agy를 부르지 않는다', async (t) => {
  const 구독 = require('../tools/lib/제미나이구독호출.js');
  const 차례 = [];
  const 옛 = {};
  for (const 이름 of ['계정고르기', '설정파일', '구독설정확인', '구독모델']) {
    옛[이름] = 구독[이름];
    구독[이름] = (...a) => { 차례.push(이름); return 옛[이름](...a); };
  }
  t.after(() => { for (const [k, v] of Object.entries(옛)) 구독[k] = v; });
  assert.match(관문.defaultListen.toString(), /청취준비\(/, 'defaultListen이 준비 함수를 부른다');
  assert.doesNotMatch(관문.defaultListen.toString(), /구독설정확인\(|구독모델\(|계정고르기\(/, '준비를 따로 되풀이하지 않는다');
  const 편 = 편만들기(t, { vo: { m1: '정상 목소리' } });
  const [target] = 관문.collectAudioTargets(편.bundle, [편.video]);
  const 실행 = 가짜실행();
  const 기록실행 = { fn: async (arg) => { 차례.push('agy'); return 실행.fn(arg); } };
  const r = await 관문.defaultListen({ target, runAgy: 기록실행.fn, 고르기: () => 기본계정, refFiles: [] });
  assert.equal(r.판정, '통과');
  assert.deepEqual(차례, ['계정고르기', '설정파일', '구독설정확인', '구독모델', 'agy'], '고치기 전 defaultListen 첫머리의 순서');
  // 준비 함수를 바로 불러도 같은 순서 — 마감귀가 같은 길을 쓴다
  차례.length = 0;
  const 준비 = 관문.청취준비({ 고르기: () => 기본계정 });
  assert.deepEqual(차례, ['계정고르기', '설정파일', '구독설정확인', '구독모델']);
  assert.equal(준비.고른, 기본계정);
  assert.equal(준비.구독, 구독);
  // 계정을 주면 고르지 않는다
  차례.length = 0;
  관문.청취준비({ 계정: 기본계정 });
  assert.deepEqual(차례, ['설정파일', '구독설정확인', '구독모델']);
  // G1 크레딧이 켜져 있으면 준비가 던지고, defaultListen은 agy를 부르지 않는다
  fs.writeFileSync(설정파일, JSON.stringify({ useG1Credits: true }));
  assert.throws(() => 관문.청취준비({ 계정: 기본계정 }), /G1 Credits/);
  차례.length = 0;
  assert.match((await 관문.defaultListen({ target, runAgy: 기록실행.fn, 계정: 기본계정, refFiles: [] })).error, /G1 Credits/);
  assert.equal(차례.includes('agy'), false);
  assert.equal(차례.includes('구독모델'), false, '설정 확인에서 멈춘다');
});

test('한판듣기 — 지시문짓기와 답틀을 주면 그 글과 틀로 부르고(맨 위 칸 「결과」를 돌려준다), 블라인드 이름 · 방 지우기는 그대로다', async (t) => {
  const 기준 = 기준만들기(t);
  const 받은짓기 = [];
  const 틀 = { type: 'object', properties: { 결과: { type: 'array', items: { type: 'object', properties: { 파일: { type: 'string' }, 말투: { type: 'string', enum: ['평서', '물음'] } }, required: ['파일', '말투'] } } }, required: ['결과'] };
  const 실행 = 가짜실행({ 답: (names) => ({ 결과: names.map((n) => ({ 파일: n, 말투: '평서' })) }) });
  const r = await 관문.한판듣기({ ...관문.청취준비({ 계정: 기본계정 }), model: 관문.기본모델, thinking: 'medium', timeoutMs: 60_000, runAgy: 실행.fn,
    items: [{ id: 'a', path: 기준[0] }, { id: 'b', path: 기준[1], ref: true, expect: 'ok' }], salt: '시험',
    지시문짓기: (arg) => { 받은짓기.push(arg); return `다른 지시 ${arg.names.join(',')}`; }, 답틀: 틀 });
  assert.deepEqual(받은짓기, [{ names: 클립들(2), scriptText: undefined, 기준섞임: true }]);
  assert.equal(실행.받은[0].지시, '다른 지시 clip_1.wav,clip_2.wav');
  assert.deepEqual(실행.받은[0].스키마, 틀);
  assert.deepEqual(r.결과, [{ 파일: 'clip_1.wav', 말투: '평서' }, { 파일: 'clip_2.wav', 말투: '평서' }]);
  assert.equal(r.fileMap['clip_1.wav'].id === 'b' ? r.fileMap['clip_1.wav'].ref : r.fileMap['clip_2.wav'].ref, true);
  assert.equal(fs.existsSync(실행.받은[0].cwd), false, '방을 지운다');
});
