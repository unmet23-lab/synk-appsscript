'use strict';
// ㉗ 소리 박자 관문(12-07 Track D) — 2주 기록 전용 · 의도 연출 존중 · 큐 대비 오차 · 오마주 격차 · 문턱 보정기
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 관문 = require('../tools/lib/소리박자관문.js');

function 지문({ 단조 = 2.0, 밀도 = 10, 컷인근 = 0.6, 큐대조 = null, 사건 = [], 오디오 = true, 분석가능 = true } = {}) {
  return {
    판: 1,
    파일: { 경로: 'final.mp4', 바이트: 10, sha256: 'a'.repeat(64), 길이초: 24, 오디오있음: 오디오 },
    시각: { 컷: [0, 2.1], 박자: [0, 1.2], 컷수: 2, 컷간격중앙초: 2.3, 첫컷초: 2.1, 첫0_1초차이: 0.4, 첫0_2초차이: 0.5, 첫3초평균변화: 0.3 },
    음향: { 음량LUFS: -14, 봉우리dBFS: -1, 구간에너지1초: [], 무음구간: [], 무음비율: 0.04, 최장단조구간초: 단조, 단조구간: [] },
    효과음: { 분석가능, 보컬분리됨: false, 까닭: 분석가능 ? null : '소리 줄기 없음', 사건, 사건수: 사건.length, 분당밀도: 밀도, 첫3초소리사건있음: true, 음악비율: 0.4, BGM의존의심: false, 컷인근소리비율: 컷인근 },
    ...(큐대조 ? { 큐대조 } : {}),
  };
}

function 편(t, { prep = {}, 오마주 = null, 큐 = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '소리박자-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
  fs.writeFileSync(path.join(dir, '게시', 'final.mp4'), '영상 바이트');
  if (오마주) fs.writeFileSync(path.join(dir, '오마주.json'), JSON.stringify(오마주));
  if (큐) fs.writeFileSync(path.join(dir, 'sfx_큐.json'), JSON.stringify(큐));
  return { bundle: { dir, name: path.basename(dir), prep: { 브랜드: 'LAB', ...prep } }, file: path.join(dir, '게시', 'final.mp4') };
}

test('모드는 기록전용이고 어떤 관측도 고칠 것이 아니다', () => {
  assert.equal(관문.모드, '기록전용');
  assert.equal(관문.등급(), '기록');
  assert.equal(관문.등급('관찰'), '확인할 것');
  const r = 관문.관측(지문({ 단조: 9, 밀도: 1, 큐대조: { 대상큐수: 3, 중앙오차ms: 500 } }), { 큐: [1, 2, 3], 소리악보: { 분당밀도: 20 } });
  assert.deepEqual(r.관측.map((o) => o.code).sort(), ['sound-rhythm-cue-drift', 'sound-rhythm-homage-gap', 'sound-rhythm-monotone']);
  for (const o of r.관측) assert.equal(o.level, '기록');
});

test('단조 4초 문턱 · 의도 사유(의도적정적)는 존중한다', () => {
  assert.equal(관문.관측(지문({ 단조: 3.9 })).관측.length, 0);
  const 걸림 = 관문.관측(지문({ 단조: 4.0 })).관측;
  assert.equal(걸림.length, 1);
  assert.equal(걸림[0].의도, false);
  const 사유 = 관문.사유of({ 소리박자판단: '의도적정적 — 끝 반전 전 숨 고르기' });
  assert.deepEqual(사유.갈래, ['의도적정적']);
  const 존중 = 관문.관측(지문({ 단조: 6 }), { 사유 }).관측;
  assert.equal(존중[0].의도, true);
  assert.equal(관문.걸림인가(존중), false);
  // 통합 칸 「판단」.소리박자도 읽는다
  assert.deepEqual(관문.사유of({ 판단: { 소리박자: '음악전용' } }).갈래, ['음악전용']);
  assert.equal(관문.사유of({}), null);
});

test('큐가 있으면 의도 큐 대비 중앙 오차로 보고, 없으면 컷 인근 비율은 참고치일 뿐이다', () => {
  const 지문큐 = 지문({ 큐대조: { 대상큐수: 4, 일치수: 3, 중앙오차ms: 45 } });
  assert.equal(관문.관측(지문큐, { 큐: [1, 2] }).관측.length, 0);
  assert.equal(관문.관측(지문큐, { 큐: [1, 2] }).참고.큐중앙오차ms, 45);
  const 어긋남 = 관문.관측(지문({ 큐대조: { 대상큐수: 4, 중앙오차ms: 180 } }), { 큐: [1, 2] }).관측;
  assert.equal(어긋남[0].code, 'sound-rhythm-cue-drift');
  // 지문에 큐대조가 없으면 사건 시각으로 직접 잰다
  const 직접 = 관문.관측(지문({ 사건: [{ 시각: 1.3 }, { 시각: 2.3 }] }), { 큐: [1, 2] });
  assert.equal(직접.참고.큐중앙오차ms, 300);
  assert.equal(직접.관측[0].code, 'sound-rhythm-cue-drift');
  // tools/미디어지문.js 꼴: 큐대조.대상수 · 사건.시작초 · sfx_큐 events[].atSec(바탕 층 뺌)
  assert.deepEqual(관문.큐시각들({ events: [{ atSec: 2 }, { atSec: 0.5, layer: '바탕' }, { atSec: 1 }] }), [1, 2]);
  assert.equal(관문.관측(지문({ 큐대조: { 대상수: 3, 일치수: 2, 중앙오차ms: 150 } }), { 큐: [1, 2] }).관측[0].code, 'sound-rhythm-cue-drift');
  assert.equal(관문.관측(지문({ 사건: [{ 시작초: 1.05 }, { 시작초: 2.05 }] }), { 큐: [1, 2] }).참고.큐중앙오차ms, 50);
  // 큐 없음 — 컷 인근 비율이 낮아도 관측은 없다
  const 큐없음 = 관문.관측(지문({ 컷인근: 0.05 }));
  assert.equal(큐없음.관측.length, 0);
  assert.equal(큐없음.참고.컷인근소리비율, 0.05);
});

test('오마주 원본 밀도 6 이상에서 절반 미만일 때만 격차, 원본이 성기면 보지 않는다', () => {
  assert.equal(관문.관측(지문({ 밀도: 4 }), { 소리악보: { 분당밀도: 10 } }).관측[0].code, 'sound-rhythm-homage-gap');
  assert.equal(관문.관측(지문({ 밀도: 5 }), { 소리악보: { 분당밀도: 10 } }).관측.length, 0);
  assert.equal(관문.관측(지문({ 밀도: 1 }), { 소리악보: { 분당밀도: 5 } }).관측.length, 0);
  assert.equal(관문.관측(지문({ 밀도: 1 })).관측.length, 0, '원본 소리악보가 없으면 절대값만으로 보지 않는다');
});

test('오디오가 없거나 분석 불가면 실패하지 않고 분석불가만 적는다', () => {
  assert.equal(관문.관측(지문({ 오디오: false, 단조: 10 })).참고.분석불가, true);
  assert.equal(관문.관측(지문({ 분석가능: false })).관측.length, 0);
  assert.equal(관문.관측(null).참고.분석불가, true);
});

test('node --test 안에서는 분석기를 주입하지 않으면 바깥을 부르지 않는다 · 끄기 두 길', async (t) => {
  const { bundle, file } = 편(t);
  assert.ok(process.env.NODE_TEST_CONTEXT);
  assert.deepEqual(await 관문.soundRhythmFindings(bundle, [file]), []);
  let 불림 = 0;
  const 분석 = () => { 불림 += 1; return 지문(); };
  assert.deepEqual(await 관문.soundRhythmFindings(bundle, [file], { skipSoundRhythm: true, 분석 }), []);
  process.env.SYNK_소리박자 = '끔';
  try { assert.deepEqual(await 관문.soundRhythmFindings(bundle, [file], { 분석 }), []); } finally { delete process.env.SYNK_소리박자; }
  assert.equal(불림, 0);
});

test('파일당 한 번만 재고 게시/미디어지문.json에 SHA-256 열쇠로 남겨 다시 읽는다', async (t) => {
  const { bundle, file } = 편(t, { 오마주: { 소리악보: { 분당밀도: 12 } }, 큐: { 큐: [{ 시각: 1 }, { 시각: 2 }] } });
  let 불림 = 0;
  let 받은옵션 = null;
  const 분석 = async (f, o) => { 불림 += 1; 받은옵션 = o; return 지문({ 단조: 5, 밀도: 3, 큐대조: { 대상큐수: 2, 중앙오차ms: 200 } }); };
  const 첫 = await 관문.soundRhythmFindings(bundle, [file, file], { 분석 });
  assert.equal(불림, 1);
  assert.match(받은옵션.큐파일, /sfx_큐\.json$/);
  assert.equal(받은옵션.큐, 받은옵션.큐파일, 'tools/미디어지문.js 지문뽑기는 큐를 opts.큐로 받는다');
  assert.deepEqual(첫.map((f) => f.code).sort(), ['sound-rhythm-cue-drift', 'sound-rhythm-homage-gap', 'sound-rhythm-monotone']);
  for (const f of 첫) { assert.equal(f.level, '기록'); assert.notEqual(f.level, '고칠 것'); }
  const cache = JSON.parse(fs.readFileSync(path.join(bundle.dir, '게시', '미디어지문.json'), 'utf8'));
  const [key] = Object.keys(cache.항목);
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.equal(key, 관문.sha256File(file));
  assert.equal(cache.모드, '기록전용');
  assert.equal(cache.항목[key].경로, '게시/final.mp4');
  assert.equal(cache.항목[key].관문.관측.length, 3);
  const 둘째 = await 관문.soundRhythmFindings(bundle, [file], { 분석 });
  assert.equal(불림, 1, '같은 파일은 캐시에서 읽는다');
  assert.equal(둘째.length, 3);
  // 사유를 적으면 다시 재지 않고 관측만 새로 매긴다
  bundle.prep.소리박자판단 = '음악전용 · 의도적정적';
  const 셋째 = await 관문.soundRhythmFindings(bundle, [file], { 분석 });
  assert.equal(불림, 1);
  assert.ok(셋째.some((f) => f.code === 'sound-rhythm-monotone' && /소리박자판단/.test(f.message)));
});

test('save: false면 캐시를 쓰지 않는다 · 분석기가 던져도 기록 한 줄만 낸다', async (t) => {
  const { bundle, file } = 편(t);
  await 관문.soundRhythmFindings(bundle, [file], { save: false, 분석: () => 지문() });
  assert.equal(fs.existsSync(path.join(bundle.dir, '게시', '미디어지문.json')), false);
  const r = await 관문.soundRhythmFindings(bundle, [file], { 분석: () => { throw new Error('ffmpeg 없음'); } });
  assert.deepEqual(r.map((f) => [f.level, f.code]), [['기록', 'sound-rhythm-failed']]);
  const 무음 = await 관문.soundRhythmFindings(bundle, [file], { 분석: () => 지문({ 오디오: false }) });
  assert.deepEqual(무음.map((f) => [f.level, f.code]), [['기록', 'sound-rhythm-unmeasured']]);
});

test('문턱 보정기: TPR · FPR · 정확도 · 대조군 오탐과 승격 가능 여부', () => {
  const 지적 = (n) => Array.from({ length: n }, (_, i) => ({ 이름: `지적${i}`, 라벨: '지적', 지문: 지문({ 단조: 6 }) }));
  const 승인 = (n) => Array.from({ length: n }, (_, i) => ({ 이름: `승인${i}`, 라벨: '승인', 지문: 지문({ 단조: 2 }) }));
  const 좋음 = 관문.문턱보정([...지적(8), ...승인(10), { 갈래: '음악전용', 지문: 지문({ 단조: 3 }) }]);
  assert.equal(좋음.TPR, 1);
  assert.equal(좋음.FPR, 0);
  assert.equal(좋음.정확도, 1);
  assert.equal(좋음.대조군, 1);
  assert.equal(좋음.대조군오탐, 0);
  assert.equal(좋음.승격가능, true);

  // 의도적정적 대조군은 사유 존중 없이 문턱만으로 잰다 — 6초 단조면 대조군 오탐 1건이라 승격 불가
  const 대조오탐 = 관문.문턱보정([...지적(8), ...승인(10), { 갈래: '의도적정적', 지문: 지문({ 단조: 6 }) }]);
  assert.equal(대조오탐.대조군오탐, 1);
  assert.equal(대조오탐.승격가능, false);
  // 문턱을 올리면(단조 7초) 그 대조군은 통과하지만 지적 편도 놓친다
  const 높은문턱 = 관문.문턱보정([...지적(8), ...승인(10), { 갈래: '의도적정적', 지문: 지문({ 단조: 6 }) }], { 단조초: 7 });
  assert.equal(높은문턱.TPR, 0);
  assert.equal(높은문턱.승격가능, false);

  // 오탐율 0.15 초과면 승격 불가
  const 오탐 = 관문.문턱보정([...지적(10), ...승인(8), ...Array.from({ length: 2 }, () => ({ 라벨: '승인', 지문: 지문({ 단조: 5 }) }))]);
  assert.equal(오탐.FPR, 0.2);
  assert.equal(오탐.승격가능, false);
  // 승인 편에 실제로 적힌 사유는 존중한다
  const 사유있음 = 관문.문턱보정([{ 라벨: '승인', 사유: '의도적정적', 지문: 지문({ 단조: 6 }) }]);
  assert.equal(사유있음.FP, 0);
  // 빈 표본은 승격 불가
  assert.equal(관문.문턱보정([]).승격가능, false);
});

// ── 12-07 교차 검수(GPT 6.2 + Claude) 회귀 ──
test('교차 검수 P1: 크기를 못 재도(ENOENT) 예외를 던지지 않고 지문의 바이트를 쓴다', async (t) => {
  const { bundle, file } = 편(t);
  const 원래 = fs.statSync;
  t.after(() => { fs.statSync = 원래; });
  const 분석 = () => { fs.statSync = (f, ...r) => { if (path.resolve(String(f)) === path.resolve(file)) throw Object.assign(new Error('ENOENT 시험'), { code: 'ENOENT' }); return 원래(f, ...r); }; return 지문(); };
  const r = await 관문.soundRhythmFindings(bundle, [file], { 분석 });
  fs.statSync = 원래;
  assert.ok(Array.isArray(r));
  for (const f of r) assert.equal(f.level, '기록');
  const cache = JSON.parse(fs.readFileSync(path.join(bundle.dir, '게시', '미디어지문.json'), 'utf8'));
  assert.equal(Object.values(cache.항목)[0].바이트, 10);
});

test('교차 검수 P1: 내부에서 무엇이 던져도 기록 한 줄만 돌려준다', async (t) => {
  const { bundle, file } = 편(t);
  const 나쁜 = { get dir() { return bundle.dir; }, get prep() { throw new Error('준비 읽기 폭발'); } };
  const r = await 관문.soundRhythmFindings(나쁜, [file], { 분석: () => 지문() });
  assert.deepEqual(r.map((f) => [f.level, f.code]), [['기록', 'sound-rhythm-failed']]);
  assert.match(r[0].message, /준비 읽기 폭발/);
});

test('교차 검수 P1: 편 폴더 밖 영상은 캐시에 절대 경로 대신 파일 이름만 남긴다', async (t) => {
  const { bundle } = 편(t);
  const 밖 = fs.mkdtempSync(path.join(os.tmpdir(), '소리박자밖-'));
  t.after(() => fs.rmSync(밖, { recursive: true, force: true }));
  const file = path.join(밖, '바깥영상.mp4');
  fs.writeFileSync(file, '바깥 바이트');
  await 관문.soundRhythmFindings(bundle, [file], { 분석: () => 지문() });
  const 글 = fs.readFileSync(path.join(bundle.dir, '게시', '미디어지문.json'), 'utf8');
  assert.equal(Object.values(JSON.parse(글).항목)[0].경로, '바깥영상.mp4');
  assert.equal(글.includes(밖.split(path.sep).join('/')), false);
  assert.equal(글.includes(JSON.stringify(밖).slice(1, -1)), false);
  assert.equal(관문.캐시경로('/a/b', '/a/b/게시/x.mp4'), '게시/x.mp4');
  assert.equal(관문.캐시경로('/a/b', '/home/me/x.mp4'), 'x.mp4');
});

test('교차 검수 P1: 영상은 그대로 두고 sfx_큐.json만 고치면 옛 큐대조 대신 다시 잰다', async (t) => {
  const { bundle, file } = 편(t, { 큐: { events: [{ atSec: 1 }, { atSec: 2 }] } });
  let 불림 = 0;
  const 분석 = () => { 불림 += 1; return 지문({ 사건: [{ 시작초: 1.0 }, { 시작초: 2.0 }], 큐대조: { 대상수: 2, 일치수: 2, 중앙오차ms: 0 } }); };
  const 첫 = await 관문.soundRhythmFindings(bundle, [file], { 분석 });
  assert.equal(첫.some((f) => f.code === 'sound-rhythm-cue-drift'), false);
  const cache1 = JSON.parse(fs.readFileSync(path.join(bundle.dir, '게시', '미디어지문.json'), 'utf8'));
  const row1 = Object.values(cache1.항목)[0];
  assert.match(row1.큐해시, /^[0-9a-f]{64}$/);
  assert.equal(row1.지문.큐대조.큐해시, row1.큐해시);
  // 큐를 0.5초씩 미뤘다 — 영상은 그대로라 다시 재지 않지만 오차는 지금 큐로 다시 계산한다
  fs.writeFileSync(path.join(bundle.dir, 'sfx_큐.json'), JSON.stringify({ events: [{ atSec: 1.5 }, { atSec: 2.5 }] }));
  const 둘째 = await 관문.soundRhythmFindings(bundle, [file], { 분석 });
  assert.equal(불림, 1);
  const 어긋남 = 둘째.find((f) => f.code === 'sound-rhythm-cue-drift');
  assert.ok(어긋남, '옛 캐시 오차 0ms를 재사용하면 안 된다');
  assert.match(어긋남.message, /중앙 500ms/);
});

test('교차 검수: 관측 — 맥락.큐해시가 있으면 큐대조.큐해시가 같을 때만 쓴다(순수 호출은 그대로)', () => {
  // 사건이 없고 큐대조만 있을 때 — 큐해시가 맞을 때만 큐대조를 쓰고, 어긋나면 잴 사건이 없어 null
  const fp = 지문({ 큐대조: { 대상수: 2, 중앙오차ms: 10, 큐해시: 'a' } });
  assert.equal(관문.관측(fp, { 큐: [1, 2] }).참고.큐중앙오차ms, 10);
  assert.equal(관문.관측(fp, { 큐: [1, 2], 큐해시: 'a' }).참고.큐중앙오차ms, 10);
  assert.equal(관문.관측(fp, { 큐: [1, 2], 큐해시: 'b' }).참고.큐중앙오차ms, null);
  const 해시없음 = 지문({ 큐대조: { 대상수: 2, 중앙오차ms: 10 } });
  assert.equal(관문.관측(해시없음, { 큐: [1, 2], 큐해시: 'a' }).참고.큐중앙오차ms, null);
  // 사건이 있으면 큐해시와 상관없이 전체 큐로 직접 잰다(R2 P2)
  const 사건있음 = 지문({ 사건: [{ 시작초: 1.3 }, { 시작초: 2.3 }], 큐대조: { 대상수: 2, 중앙오차ms: 10, 큐해시: 'a' } });
  assert.equal(관문.관측(사건있음, { 큐: [1, 2], 큐해시: 'a' }).참고.큐중앙오차ms, 300);
  assert.equal(관문.관측(사건있음, { 큐: [1, 2], 큐해시: 'b' }).참고.큐중앙오차ms, 300);
});

test('교차 검수: 기본 분석기는 tools/미디어지문.js의 지문뽑기만 쓴다', () => {
  const b = 관문.기본분석기();
  assert.equal(b.fn, require('../tools/미디어지문.js').지문뽑기);
});

test('교차 검수 P2: BOM과 ```json 코드펜스가 붙은 sfx_큐.json · 오마주.json도 읽는다', async (t) => {
  const { bundle, file } = 편(t);
  fs.writeFileSync(path.join(bundle.dir, 'sfx_큐.json'), '﻿```json\r\n{ "events": [{ "atSec": 1 }, { "atSec": 2 }] }\r\n```\r\n');
  fs.writeFileSync(path.join(bundle.dir, '오마주.json'), '﻿{ "소리악보": { "분당밀도": 12 } }');
  assert.deepEqual(관문.큐시각들(관문.readJson(path.join(bundle.dir, 'sfx_큐.json'))), [1, 2]);
  assert.equal(관문.소리악보of(bundle.dir).분당밀도, 12);
  const r = await 관문.soundRhythmFindings(bundle, [file], { 분석: () => 지문({ 밀도: 2, 사건: [{ 시작초: 1.4 }, { 시작초: 2.4 }] }) });
  assert.ok(r.some((f) => f.code === 'sound-rhythm-homage-gap'));
  assert.ok(r.some((f) => f.code === 'sound-rhythm-cue-drift'));
});


// ── 12-07 R2 교차 검수(GPT 6.2) 회귀 ──
test('R2 P1: 해시 · 분석 실패 글에 개인 절대 경로를 남기지 않는다', async (t) => {
  const { bundle, file } = 편(t);
  const 개인 = process.platform === 'win32' ? 'C:\\Users\\someone\\Documents\\SYNK\\게시\\final.mp4' : '/home/someone/SYNK/게시/final.mp4';
  const sha = () => { throw Object.assign(new Error(`EACCES: permission denied, open '${file}'`), { code: 'EACCES' }); };
  const r1 = await 관문.soundRhythmFindings(bundle, [file], { 분석: () => 지문(), sha });
  assert.equal(r1[0].code, 'sound-rhythm-failed');
  assert.match(r1[0].message, /EACCES/);
  assert.equal(r1[0].message.includes(bundle.dir), false);
  const 분석 = () => { throw new Error(`ffprobe 실패: ${file} · ${개인} · C:/Users/other/x.mp4 · /home/other/y.wav`); };
  const r2 = await 관문.soundRhythmFindings(bundle, [file], { 분석, save: false });
  const 글 = r2[0].message;
  for (const 조각 of [bundle.dir, 'someone', 'other', 'Users', '/home/']) assert.equal(글.includes(조각), false, `${조각}이 남으면 안 된다`);
  assert.match(글, /final\.mp4/);
  assert.match(글, /x\.mp4/);
  // 바깥 catch도 경로를 벗긴다
  const 나쁜 = { get dir() { return bundle.dir; }, get prep() { throw new Error(`준비 읽기 폭발 ${path.join(bundle.dir, '게시', '준비.json')}`); } };
  const r3 = await 관문.soundRhythmFindings(나쁜, [file], { 분석: () => 지문() });
  assert.equal(r3[0].message.includes(bundle.dir), false);
  assert.match(r3[0].message, /준비\.json/);
  assert.equal(관문.경로가림("open 'C:\\Users\\a b\\c.mp4'", ['C:\\Users\\a b\\c.mp4']), "open 'c.mp4'");
  assert.equal(관문.경로가림('비율 1/2 · 12/07'), '비율 1/2 · 12/07');
});

test('R2 P2: 큐 파일은 한 번만 읽어 해시와 큐 시각이 같은 바이트에서 나온다', async (t) => {
  const { bundle, file } = 편(t, { 큐: { events: [{ atSec: 1 }, { atSec: 2 }] } });
  const 큐파일 = path.join(bundle.dir, 'sfx_큐.json');
  const 원래 = fs.readFileSync;
  let 큐읽기 = 0;
  t.after(() => { fs.readFileSync = 원래; });
  fs.readFileSync = function (f, ...rest) {
    if (typeof f === 'string' && path.resolve(f) === path.resolve(큐파일)) {
      큐읽기 += 1;
      // 첫 읽기 뒤에 큐가 바뀌는 경합 — 두 번째 읽기가 있으면 다른 큐가 나온다
      if (큐읽기 > 1) return Buffer.from(JSON.stringify({ events: [{ atSec: 9 }] }));
    }
    return 원래.call(this, f, ...rest);
  };
  const r = await 관문.soundRhythmFindings(bundle, [file], { 분석: () => 지문({ 사건: [{ 시작초: 1 }, { 시작초: 2 }] }) });
  fs.readFileSync = 원래;
  assert.equal(큐읽기, 1);
  assert.equal(r.some((f) => f.code === 'sound-rhythm-cue-drift'), false);
  const cache = JSON.parse(fs.readFileSync(path.join(bundle.dir, '게시', '미디어지문.json'), 'utf8'));
  const crypto = require('node:crypto');
  assert.equal(Object.values(cache.항목)[0].큐해시, crypto.createHash('sha256').update(fs.readFileSync(큐파일)).digest('hex'));
});

test('R2 P2: 사건이 있으면 큐대조의 「맞음만의 중앙」 대신 전체 큐 중앙 오차를 쓴다', () => {
  // 큐 5개 중 2개만 맞음(0ms) — 큐대조 중앙오차 0ms지만 전체로는 대부분 1초 어긋남
  const fp = 지문({ 사건: [{ 시작초: 1 }, { 시작초: 2 }], 큐대조: { 대상수: 5, 일치수: 2, 중앙오차ms: 0 } });
  const r = 관문.관측(fp, { 큐: [1, 2, 3, 4, 5] });
  assert.equal(r.참고.큐중앙오차ms, 1000);
  assert.equal(r.관측.some((o) => o.code === 'sound-rhythm-cue-drift'), true);
  // 사건이 비어 있고 큐대조만 있으면 큐대조 값으로 물러선다
  assert.equal(관문.관측(지문({ 큐대조: { 대상수: 5, 중앙오차ms: 40 } }), { 큐: [1, 2, 3, 4, 5] }).참고.큐중앙오차ms, 40);
});

test('R2 P2: 정상 표본(FP + TN)이 없으면 승격하지 않는다', () => {
  const 지적하나 = 관문.문턱보정([{ 라벨: '지적', 지문: 지문({ 단조: 6 }) }]);
  assert.equal(지적하나.정확도, 1);
  assert.equal(지적하나.오탐율, null);
  assert.equal(지적하나.승격가능, false);
  const 정상포함 = 관문.문턱보정([{ 라벨: '지적', 지문: 지문({ 단조: 6 }) }, { 라벨: '승인', 지문: 지문({ 단조: 2 }) }]);
  assert.equal(정상포함.오탐율, 0);
  assert.equal(정상포함.승격가능, true);
});

test('3차 P1: 효과음.까닭(분석 불가)의 개인 절대 경로는 기록 · 관측 · 미디어지문.json 캐시 어디에도 남지 않는다', async (t) => {
  const { bundle, file } = 편(t);
  const 까닭 = `demucs 실패: ${file} · C:\\Users\\someone\\AppData\\Local\\Temp\\stem.wav · /home/other/y.wav`;
  const 분석불가지문 = () => { const x = 지문({ 분석가능: false }); x.효과음.까닭 = 까닭; return x; };
  const r = await 관문.soundRhythmFindings(bundle, [file], { 분석: 분석불가지문 });
  assert.equal(r.length, 1);
  assert.equal(r[0].code, 'sound-rhythm-unmeasured');
  for (const 조각 of [bundle.dir, 'someone', 'other', 'Users', '/home/']) assert.equal(r[0].message.includes(조각), false, `기록에 ${조각}이 남으면 안 된다`);
  assert.match(r[0].message, /stem\.wav/);
  const 글 = fs.readFileSync(path.join(bundle.dir, '게시', '미디어지문.json'), 'utf8');
  for (const 조각 of ['someone', 'other', 'Users', '/home/', bundle.dir.replace(/\\/g, '\\\\')]) assert.equal(글.includes(조각), false, `캐시에 ${조각}이 남으면 안 된다`);
  const cache = JSON.parse(글);
  const row = Object.values(cache.항목)[0];
  assert.match(row.지문.효과음.까닭, /^demucs 실패: final\.mp4 · stem\.wav · y\.wav$/);
  assert.equal(row.관문.참고.까닭, row.지문.효과음.까닭);
  // 순수 관측도 경로를 가린다
  const 관 = 관문.관측(분석불가지문(), { 알려진경로: [bundle.dir] });
  assert.equal(관.참고.까닭.includes('someone'), false);
  assert.equal(관.참고.까닭.includes(bundle.dir), false);
});

test('3차 P1: 옛 캐시에 이미 남은 효과음.까닭의 개인 경로도 다시 읽을 때 가려 고쳐 쓴다', async (t) => {
  const { bundle, file } = 편(t);
  const key = 관문.sha256File(file);
  const 옛지문 = 지문({ 분석가능: false });
  옛지문.효과음.까닭 = 'ffmpeg 실패 C:\\Users\\someone\\x.wav';
  fs.writeFileSync(path.join(bundle.dir, '게시', '미디어지문.json'), JSON.stringify({ 판: 1, 항목: { [key]: { 경로: '게시/final.mp4', 바이트: 10, 지문: 옛지문 } } }));
  let 불림 = 0;
  const r = await 관문.soundRhythmFindings(bundle, [file], { 분석: () => { 불림 += 1; return 지문(); } });
  assert.equal(불림, 0, '캐시를 쓴다');
  assert.equal(r[0].message.includes('someone'), false);
  const 글 = fs.readFileSync(path.join(bundle.dir, '게시', '미디어지문.json'), 'utf8');
  assert.equal(글.includes('someone'), false);
  assert.match(JSON.parse(글).항목[key].지문.효과음.까닭, /x\.wav$/);
});
