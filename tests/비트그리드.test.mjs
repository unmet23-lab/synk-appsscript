// 오디오 선행 비트 그리드와 스틸 애니매틱(비트그리드), 80:20 탐색 슬롯(성과지문연결)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import * as 비트 from '../tools/비트그리드.mjs';

const require = createRequire(import.meta.url);
const 연결 = require('../tools/lib/성과지문연결.js');

function scratch(t, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// ── 비트그리드 ──────────────────────────────────────────────
/** 0.5초 간격 펄스(120 BPM), 넷째마다 강박. 16-bit 모노 WAV. */
function 펄스wav(file, { sec = 8, sr = 44100, period = 0.5 } = {}) {
  const n = sr * sec;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  let seed = 7;
  const noise = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 - 0.5; };
  for (let i = 0; i < n; i += 1) {
    const t = i / sr, k = Math.floor(t / period), ph = t - k * period;
    let v = noise() * 0.002;
    if (ph < 0.06) v += (k % 4 === 0 ? 0.9 : 0.35) * Math.sin(2 * Math.PI * 880 * ph) * Math.exp(-ph * 40);
    b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), 44 + i * 2);
  }
  fs.writeFileSync(file, b);
  return file;
}

test('비트그리드: 120 BPM 합성 펄스에서 BPM · 비트 · 강타점을 정확히 뽑고 beat_grid.json(v1)을 쓴다', (t) => {
  const dir = scratch(t, '비트');
  const wav = 펄스wav(path.join(dir, 'pulse.wav'));
  const outJson = path.join(dir, 'beat_grid.json');
  const g = 비트.extractBeatGrid(wav, { outJson });
  assert.equal(g.schema, 'synk-beat-grid/v1');
  assert.ok(Math.abs(g.bpm - 120) <= 1, `bpm ${g.bpm}`);
  assert.ok(Math.abs(g.durationSec - 8) < 0.05);
  assert.ok(g.beats.length >= 15 && g.beats.length <= 16, `비트 ${g.beats.length}개`);
  g.beats.forEach((b, i) => assert.ok(Math.abs(b - i * 0.5) <= 0.03, `비트 ${i}: ${b}`));
  assert.deepEqual(g.strongHits.map((x) => Math.round(x)), [0, 2, 4, 6], '넷째마다 오는 강박이 강타점');
  assert.deepEqual(JSON.parse(fs.readFileSync(outJson, 'utf8')).beats, g.beats);
  // CLI 분석 --json
  const logs = [];
  assert.equal(비트.main(['분석', wav, '--밖', path.join(dir, 'cli_grid.json'), '--json'], { log: (x) => logs.push(x) }), 0);
  assert.ok(Math.abs(JSON.parse(logs[0]).bpm - 120) <= 1);
});

test('비트그리드: snapCutsToBeats는 컷 경계를 가장 가까운 비트로 맞추고 상한 밖은 그대로 둔다', () => {
  const beats = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];
  const s = 비트.snapCutsToBeats([{ id: 'c1', durationSec: 1.9 }, { id: 'c2', durationSec: 0.72 }, { id: 'c3', durationSec: 0.38 }], beats);
  assert.deepEqual(s.rows.map((r) => [r.id, r.fromSec, r.toSec, r.snapped]), [['c1', 1.9, 2, true], ['c2', 2.62, 2.5, true], ['c3', 3, 3, true]]);
  assert.equal(s.rows[0].shiftSec, 0.1);
  const far = 비트.snapCutsToBeats([4.4, 6.2], beats, { maxShiftSec: 0.25 });
  assert.deepEqual(far.rows.map((r) => [r.fromSec, r.toSec, r.snapped]), [[4.4, 4.4, false], [6.2, 6.2, false]]);
  assert.match(far.rows[0].reason, /상한/);
  assert.equal(비트.snapCutsToBeats({ cuts: [{ startSec: 0, endSec: 1.1 }] }, beats).rows[0].toSec, 1);
});

test('GE10 비트그리드: 0.9초 · 1.1초 경계가 같은 1.0초 비트로 몰려 0초 컷이 되지 않는다', () => {
  const beats = [0, 0.5, 1, 1.5, 2];
  const s = 비트.snapCutsToBeats([0.9, 1.1], beats);
  assert.deepEqual(s.rows.map((r) => [r.fromSec, r.toSec, r.snapped]), [[0.9, 1, true], [1.1, 1.1, false]]);
  assert.match(s.rows[1].reason, /겹쳐/);
  assert.equal(s.snappedCount, 1);
  const to = s.rows.map((r) => r.toSec);
  for (let i = 1; i < to.length; i += 1) assert.ok(to[i] > to[i - 1] + 0.05, `경계가 엄격히 증가: ${to}`);
  // 길이 꼴(0.9초 + 0.2초)도 같다
  assert.deepEqual(비트.snapCutsToBeats([{ id: 'a', durationSec: 0.9 }, { id: 'b', durationSec: 0.2 }], beats).rows.map((r) => r.toSec), [1, 1.1]);
  // 앞 경계가 뒤 경계를 넘어 맞춰지지도 않는다(0.8 → 1.0이면 0.9보다 뒤라 순서가 뒤집힌다)
  const cross = 비트.snapCutsToBeats([0.8, 0.9], [0.5, 1.0]);
  assert.deepEqual(cross.rows.map((r) => r.toSec), [0.8, 1]);
  // 첫 경계가 0초 비트로 당겨져 첫 컷이 0초가 되지 않는다
  assert.deepEqual(비트.snapCutsToBeats([0.1, 1.9], beats).rows.map((r) => r.toSec), [0.1, 2]);
});

test('GE9 비트그리드: SYNK seq 배열 컷표([컷id, 시작초, …])는 다음 줄 시작을 끝으로, 마지막 줄은 오디오 길이를 끝으로 본다', () => {
  // 실제 docs/마케팅/PATH_면접관PULSE_20261205/관문_컷표.json 꼴(시작초가 문자열, 끝이 없음, 맨 위 end는 다른 뜻의 숫자)
  const 컷표 = { 틀: 2, end: 44, seq: [['Q', '0.0', '기', '첫 질문'], ['숨꼬리1', '10.083', '승', '꼬리'], ['계획꼬리1', '12.333', '결', '꼬리'], ['L', '19.542', '승', '듣기']] };
  const b = 비트.cutBoundaries(컷표, { totalSec: 29.6 });
  assert.deepEqual(b.map((x) => [x.id, x.sec]), [['Q', 10.083], ['숨꼬리1', 12.333], ['계획꼬리1', 19.542], ['L', 29.6]]);
  // totalSec이 없으면 마지막 줄 끝을 모르니 마지막 경계는 빼고, 앞 경계는 그대로 뽑는다
  assert.deepEqual(비트.cutBoundaries(컷표).map((x) => x.sec), [10.083, 12.333, 19.542]);
  // 객체 줄도 시작만 있으면 다음 줄 시작이 끝
  assert.deepEqual(비트.cutBoundaries([{ id: 'a', startSec: 0 }, { id: 'b', startSec: 2.4 }], { totalSec: 5 }).map((x) => x.sec), [2.4, 5]);
  const beats = Array.from({ length: 60 }, (_, i) => i * 0.5);
  const s = 비트.snapCutsToBeats(컷표, beats, { totalSec: 29.6 });
  assert.equal(s.total, 4);
  assert.deepEqual(s.rows.map((r) => [r.id, r.fromSec, r.toSec]), [['Q', 10.083, 10], ['숨꼬리1', 12.333, 12.5], ['계획꼬리1', 19.542, 19.5], ['L', 29.6, 29.5]]);
});

test('GE11 비트그리드: 비트가 1개 이하로 남아도 bpm이 NaN이 아니다(격자 간격 대신, 그마저 없으면 null)', () => {
  assert.deepEqual(비트.bpmFromBeats([1.0], 0.5), { bpm: 120, periodSec: 0.5 });
  assert.deepEqual(비트.bpmFromBeats([], 0.5), { bpm: 120, periodSec: 0.5 });
  assert.deepEqual(비트.bpmFromBeats([1.0], null), { bpm: null, periodSec: null });
  assert.deepEqual(비트.bpmFromBeats([1.0], NaN), { bpm: null, periodSec: null });
  assert.deepEqual(비트.bpmFromBeats([0, 0.5, 1, 1.5], 0.5), { bpm: 120, periodSec: 0.5 });
  assert.deepEqual(비트.bpmFromBeats([0, 0.5, 1.0, 1.5, 2.0], 0.52), { bpm: 120, periodSec: 0.5 }, '짝수 간격 수의 중앙값');
  assert.deepEqual(비트.bpmFromBeats([0, 1], 0.5), { bpm: 120, periodSec: 0.5 }, '간격이 격자와 10% 넘게 어긋나면 격자');
  // 실제 분석에서도: 짧은 소리 한 번(무음 + 타격 1회)이면 bpm은 유한한 수이거나 null, NaN은 없다
  const sr = 16000, pcm = new Int16Array(sr * 3);
  for (let i = 0; i < 800; i += 1) pcm[sr + i] = Math.round(20000 * Math.sin(i / 3) * Math.exp(-i / 200));
  const g = 비트.analyzePcm(pcm);
  assert.ok(g.bpm === null || Number.isFinite(g.bpm), `bpm ${g.bpm}`);
  assert.ok(g.periodSec === null || Number.isFinite(g.periodSec), `periodSec ${g.periodSec}`);
  assert.doesNotMatch(JSON.stringify(g), /NaN/);
});

test('GE3 비트그리드 CLI: --밖이 --컷표와 같은 파일이면 원본 컷표를 덮어쓰지 않고 종료 2로 막는다', (t) => {
  const dir = scratch(t, '비트덮어쓰기');
  const wav = 펄스wav(path.join(dir, 'pulse.wav'), { sec: 3 });
  const 컷표 = path.join(dir, '컷표.json');
  const body = JSON.stringify({ seq: [['A', '0.0'], ['B', '1.4']] });
  fs.writeFileSync(컷표, body);
  const errors = [], logs = [];
  const io = { log: (x) => logs.push(x), error: (x) => errors.push(x) };
  // 같은 경로를 다른 꼴(상대 · ./ · 대소문자 다른 Windows 경로)로 줘도 같은 파일로 본다
  const variants = [컷표, path.join(dir, '.', '컷표.json'), path.relative(process.cwd(), 컷표)];
  if (process.platform === 'win32') variants.push(컷표.toUpperCase());
  for (const v of variants) {
    assert.equal(비트.main(['분석', wav, '--밖', v, '--컷표', 컷표], io), 2, v);
    assert.equal(fs.readFileSync(컷표, 'utf8'), body, '원본 컷표 그대로');
  }
  // 컷맞춤 표가 컷표 이름과 겹쳐도 막는다(--밖 x.json → x.컷맞춤.json)
  const 맞춤 = path.join(dir, 'grid.컷맞춤.json');
  fs.writeFileSync(맞춤, body);
  assert.equal(비트.main(['분석', wav, '--밖', path.join(dir, 'grid.json'), '--컷표', 맞춤], io), 2);
  assert.equal(fs.readFileSync(맞춤, 'utf8'), body);
  assert.equal(fs.existsSync(path.join(dir, 'grid.json')), false, '막히면 비트 그리드도 쓰지 않는다');
  assert.ok(errors.every((e) => /--컷표/.test(e)), errors.join('\n'));
  assert.equal(logs.length, 0);
  // 다른 파일이면 그대로 분석하고, seq 컷표 마지막 줄은 오디오 길이로 끝난다
  assert.equal(비트.main(['분석', wav, '--밖', path.join(dir, 'beat_grid.json'), '--컷표', 컷표, '--json'], io), 0);
  const out = JSON.parse(logs.pop());
  assert.equal(out.snap.total, 2);
  assert.ok(Math.abs(out.snap.rows[1].fromSec - 3) < 0.05, JSON.stringify(out.snap.rows[1]));
  assert.equal(fs.readFileSync(컷표, 'utf8'), body);
});

test('비트그리드: 2컷 이미지 + 가이드 오디오로 BT.709 태그 · 오디오 스트림이 든 스틸 애니매틱 MP4를 굽는다', (t) => {
  const dir = scratch(t, '애니매틱');
  const wav = 펄스wav(path.join(dir, 'guide.wav'), { sec: 7 });
  const img = (name, color, size) => { const f = path.join(dir, name); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=${size}`, '-frames:v', '1', f]); return f; };
  const plan = path.join(dir, '애니매틱.json');
  img('c1.png', 'red', '540x960'); img('c2.png', 'blue', '800x600');
  fs.writeFileSync(plan, JSON.stringify({ audio: 'guide.wav', width: 540, height: 960, fps: 24, cuts: [{ image: 'c1.png', durationSec: 3 }, { image: 'c2.png', durationSec: 3.5 }] }));
  const out = path.join(dir, 'animatic.mp4');
  const logs = [];
  assert.equal(비트.main(['애니매틱', '--계획', plan, '--밖', out, '--json'], { log: (x) => logs.push(x) }), 0);
  const r = JSON.parse(logs[0]);
  assert.deepEqual([r.durationSec, r.width, r.height, r.cuts, r.withAudio, r.color], [6.5, 540, 960, 2, true, 'bt709']);
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,pix_fmt,color_space,color_primaries,color_transfer,color_range:format=duration', '-of', 'json', out], { encoding: 'utf8' }));
  const v = probe.streams.find((s) => s.codec_type === 'video');
  const a = probe.streams.find((s) => s.codec_type === 'audio');
  assert.ok(a, '오디오 스트림이 있다');
  assert.equal(a.codec_name, 'aac');
  assert.deepEqual([v.codec_name, v.width, v.height, v.pix_fmt], ['h264', 540, 960, 'yuv420p']);
  assert.deepEqual([v.color_space, v.color_primaries, v.color_transfer, v.color_range], ['bt709', 'bt709', 'bt709', 'tv']);
  assert.ok(Math.abs(Number(probe.format.duration) - 6.5) < 0.15, `길이 ${probe.format.duration}`);
  // 오디오 없이도 무음 트랙으로 굽고, 빠진 그림은 거절
  const silent = 비트.buildStillAnimatic({ cuts: [{ image: path.join(dir, 'c1.png'), durationSec: 6 }], outMp4: path.join(dir, 'silent.mp4'), width: 360, height: 640 });
  assert.equal(silent.withAudio, false);
  assert.ok(fs.statSync(silent.outMp4).size > 0);
  assert.throws(() => 비트.buildStillAnimatic({ cuts: [{ image: path.join(dir, '없음.png'), durationSec: 2 }], outMp4: path.join(dir, 'x.mp4') }), /시작 그림이 없습니다/);
  assert.throws(() => 비트.buildStillAnimatic({ cuts: [{ image: path.join(dir, 'c1.png'), durationSec: 0 }], outMp4: path.join(dir, 'x.mp4') }), /durationSec/);
});

// ── 80:20 탐색 슬롯(성과지문연결) ───────────────────────────
test('성과지문연결: 준비.json "탐색": true 편은 탐색 슬롯, 나머지는 오마주 — 탐색비교 요약(기존 필드 불변)', (t) => {
  const root = scratch(t, '탐색슬롯');
  const 편 = (folder, prep) => { if (prep) { fs.mkdirSync(path.join(root, folder, '게시'), { recursive: true }); fs.writeFileSync(path.join(root, folder, '게시', '준비.json'), JSON.stringify(prep)); } };
  const rows = [];
  // 오마주 8편(유지율 10~45), 탐색 2편은 "탐색": true · 1편은 "형식갈래": "탐색"(유지율 50~70 — 탐색이 위)
  for (let i = 0; i < 8; i += 1) { 편(`hom_${i}`, i % 2 ? { 판: [] } : null); rows.push({ folder: `hom_${i}`, r3: 10 + i * 5 }); }
  편('exp_0', { 탐색: true }); rows.push({ folder: 'exp_0', r3: 50 });
  편('exp_1', { 탐색: true }); rows.push({ folder: 'exp_1', r3: 60 });
  편('exp_2', { 형식갈래: '탐색' }); rows.push({ folder: 'exp_2', r3: 70 });
  const ledger = rows.map((x, i) => ({ kind: '판정', post: `p${i}`, point: '72h', brand: 'synkbrief', format: 'instagram-reels', folder: x.folder,
    publishedAt: '2026-12-10T00:00:00Z', metrics: { earlyRetention3sPct: x.r3, views: 1000, saves: 5, shares: 5 } }));
  assert.equal(연결.편슬롯(path.join(root, 'exp_0')), '탐색');
  assert.equal(연결.편슬롯(path.join(root, 'exp_2')), '탐색');
  assert.equal(연결.편슬롯(path.join(root, 'hom_1')), '오마주');
  assert.equal(연결.편슬롯(path.join(root, '없는편')), '오마주');
  const r = 연결.분석하기(ledger, { 편뿌리: root });
  assert.equal(연결.분석하기, 연결.지문성과비교);
  assert.deepEqual(Object.keys(r), ['판', '기준', '개편전제외', '묶음', '마크다운', '탐색비교'], '기존 필드 뒤에 탐색비교만 더한다');
  const x = r.탐색비교;
  assert.deepEqual([x.오마주수, x.탐색수, x.탐색비율], [8, 3, 0.27]);
  assert.ok(x.탐색중앙성과 > x.오마주중앙성과, JSON.stringify(x));
  assert.equal(x.탐색중앙성과, 0.77, '주 백분위 0.9 · 보조(모두 같음) 0.5 → (0.9×2+0.5)/3');
  assert.equal(x.오마주중앙성과, 0.4);
  assert.equal(x.상태, '탐색 우세');
  // 기존 묶음 결과는 지문이 없으니 순위 표본 0 그대로
  assert.equal(r.묶음[0].지문있음, 0);
  // 탐색 편이 하나뿐이면 보류, 하나도 없으면 「탐색 없음」
  const one = 연결.분석하기(ledger.filter((l) => !['exp_1', 'exp_2'].includes(l.folder)), { 편뿌리: root }).탐색비교;
  assert.deepEqual([one.탐색수, one.상태], [1, '가설보류(표본 부족)']);
  const none = 연결.분석하기(ledger, { 편뿌리: null }).탐색비교;
  assert.deepEqual([none.탐색수, none.오마주수, none.탐색비율, none.탐색중앙성과, none.상태], [0, 11, 0, null, '탐색 없음']);
  // 장부 줄에 slot이 직접 적혀 있으면 그것을 쓴다
  const direct = 연결.분석하기(ledger.map((l) => ({ ...l, slot: l.folder.startsWith('exp') ? '탐색' : '오마주' })), { 편뿌리: null }).탐색비교;
  assert.equal(direct.탐색수, 3);
});

test('GA13 성과지문연결: 편 폴더 「ep01」 · 「./ep01」 · 「ep01/」 · 역슬래시 꼴은 언제나 같은 1편으로 센다', () => {
  assert.equal(연결.편키정규화('./ep01'), 'ep01');
  assert.equal(연결.편키정규화('ep01/'), 'ep01');
  assert.equal(연결.편키정규화('././ep01'), 'ep01');
  assert.equal(연결.편키정규화(String.raw`docs\마케팅\ep01`), 'docs/마케팅/ep01');
  assert.equal(연결.편키정규화(String.raw`.\ep01`), 'ep01');
  assert.equal(연결.편키정규화('docs/마케팅//x/../ep01'), 'docs/마케팅/ep01');
  assert.equal(연결.편키정규화(''), null);
  assert.equal(연결.편키정규화(undefined), null);
  // 탐색비교of: 같은 편을 다른 꼴로 적은 두 줄은 한 편(점수 평균)
  const 줄 = [
    { 편: 'ep01', 슬롯: '탐색', 점수: 0.8 }, { 편: './ep01', 슬롯: '탐색', 점수: 0.6 }, { 편: 'ep02', 슬롯: '탐색', 점수: 0.7 }, { 편: 'ep03/', 슬롯: '탐색', 점수: 0.7 },
    { 편: 'h1', 슬롯: '오마주', 점수: 0.2 }, { 편: './h1', 슬롯: '오마주', 점수: 0.2 }, { 편: 'h2', 슬롯: '오마주', 점수: 0.3 }, { 편: 'h3', 슬롯: '오마주', 점수: 0.4 },
  ];
  const x = 연결.탐색비교of(줄);
  assert.deepEqual([x.탐색수, x.오마주수], [3, 3], '「./ep01」 · 「./h1」은 따로 세지 않는다');
  assert.equal(x.탐색중앙성과, 0.7);
  // 장부 줄 folder가 ep01 · ./ep01로 섞여도 슬롯 비교는 한 편
  const ledger = ['ep01', './ep01', 'ep02', 'ep03', 'h1', 'h2', 'h3'].map((folder, i) => ({ kind: '판정', post: `p${i}`, point: '72h', brand: 'synkbrief', format: 'instagram-reels', folder,
    slot: folder.includes('ep') ? '탐색' : '오마주', publishedAt: '2026-12-10T00:00:00Z', metrics: { earlyRetention3sPct: 10 + i * 5, views: 1000, saves: 5, shares: 5 } }));
  const r = 연결.분석하기(ledger, { 편뿌리: null }).탐색비교;
  assert.deepEqual([r.탐색수, r.오마주수], [3, 3]);
});

test('GA14 성과지문연결: 중앙 성과 0.45 대 0.40은 정확히 5%p 차이라 「비슷함」이 아니라 「탐색 우세」', () => {
  assert.notEqual(0.45 - 0.40, 0.05, '소수 뺄셈 오차가 실제로 있다(0.04999…)');
  const 줄 = (슬롯, 점수, n) => Array.from({ length: n }, (_, i) => ({ 편: `${슬롯}_${i}`, 슬롯, 점수 }));
  const up = 연결.탐색비교of([...줄('탐색', 0.45, 3), ...줄('오마주', 0.40, 3)]);
  assert.deepEqual([up.탐색중앙성과, up.오마주중앙성과, up.상태], [0.45, 0.4, '탐색 우세']);
  const down = 연결.탐색비교of([...줄('탐색', 0.40, 3), ...줄('오마주', 0.45, 3)]);
  assert.equal(down.상태, '오마주 우세');
  const near = 연결.탐색비교of([...줄('탐색', 0.44, 3), ...줄('오마주', 0.40, 3)]);
  assert.equal(near.상태, '비슷함', '4%p는 비슷함');
});
