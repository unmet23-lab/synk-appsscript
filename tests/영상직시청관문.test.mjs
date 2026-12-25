// 네이티브 MP4 직시청 검수자(tools/영상직시청관문.mjs) 시험 — 시청자는 DI watchImpl로 바꿔 끼운다(모델 호출 없음, 건너뛰기 없음).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { watch } from './fixtures/astra-codex.cjs';
import { 아스트라영상묻기 } from '../tools/lib/아스트라영상눈.js';
import 구독 from '../tools/lib/제미나이구독호출.js';
import {
  runNativeWatch, runRegressionBenchmark, buildWatchPrompt, validateWatcherOutput, parseArgs, main, CATEGORIES,
  carbonWatchFiles, defaultWatchImpl, RESPONSE_SCHEMA, WATCH_TARGET, readCutTableCuts, sha256File, 영상줄이기,
} from '../tools/영상직시청관문.mjs';

const CLI = fileURLToPath(new URL('../tools/영상직시청관문.mjs', import.meta.url));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-native-watch-'));
process.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 남아도 무해 */ } });
const userName = path.basename(os.homedir());

function noPrivate(obj) {
  const s = JSON.stringify(obj);
  assert.ok(!s.includes(userName), '출력에 사용자 이름이 보인다');
  assert.ok(!/[A-Za-z]:[\\/]+Users[\\/]/i.test(s) && !/\/(home|Users)\//.test(s), '출력에 홈 경로가 보인다');
}

// 실제 선계측을 돌릴 초경량 MP4: 어두운 파랑 → 밝은 주황 컷 + 오디오(사인파).
const colorCut = path.join(dir, 'final.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-y',
  '-f', 'lavfi', '-i', 'color=c=0x102040:s=320x180:d=1.5:r=24', '-f', 'lavfi', '-i', 'color=c=0xFF9933:s=320x180:d=1.5:r=24',
  '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3',
  '-filter_complex', '[0][1]concat=n=2:v=1:a=0,format=yuv420p[v]', '-map', '[v]', '-map', '2:a',
  '-c:v', 'mpeg4', '-q:v', '2', '-c:a', 'aac', '-shortest', colorCut], { stdio: ['ignore', 'ignore', 'pipe'] });
// --모션색 결과는 대상 영상의 해시를 실어야 받는다(GD4 — 12-08 GPT 6.2 교차 검수) — 시험 모의 결과에도 실제 해시를 싣는다
const COLOR_SHA = sha256File(colorCut);

test('parseArgs는 직시청 · 회귀시험 인자를 읽고 모르는 인자를 막는다', () => {
  const o = parseArgs(['a.mp4', '--컷표', 'c.json', '--모션색', 'm.json', '--밖', 'out', '--집중만', '--드라이런', '--json']);
  assert.deepEqual([o.video, o.cutTable, o.motionColor, o.outDir, o.focusOnly, o.dryRun, o.json], ['a.mp4', 'c.json', 'm.json', 'out', true, true, true]);
  assert.equal(parseArgs(['--회귀시험', 'm.json']).regression, 'm.json');
  assert.throws(() => parseArgs(['a.mp4', '--모름']), /모르는 인자/);
  assert.throws(() => parseArgs(['a.mp4', '--회귀시험', 'm.json']), /함께/);
});

test('--드라이런은 모션색 선계측을 먼저 돌려 focusWindows를 실은 네이티브 MP4 요청을 낸다(8장 띠 미사용)', async () => {
  let called = 0;
  const out = path.join(dir, 'dry');
  const r = await runNativeWatch({ video: colorCut, dryRun: true, outDir: out, watchImpl: () => { called++; return { findings: [] }; } });
  assert.equal(called, 0, '드라이런은 시청자를 부르지 않는다');
  assert.equal(r.dryRun, true);
  assert.equal(r.preMeasure.source, 'analyzed');
  assert.equal(r.motionColor.schema, 'synk-motion-color-gate/v1');
  assert.ok(r.focusWindows.length >= 1, '색 튐 의심 구간이 있어야 한다');
  assert.ok(r.focusWindows.some((w) => w.startSec <= 1.5 && w.endSec >= 1.5 && /color_jump/.test(w.reason)));
  const q = r.request;
  assert.deepEqual(q.focusWindows, r.focusWindows);
  assert.equal(q.media.length, 1);
  assert.deepEqual([q.media[0].kind, q.media[0].mimeType, q.media[0].file, q.media[0].streams.video, q.media[0].streams.audio], ['video', 'video/mp4', 'final.mp4', true, true]);
  assert.ok(q.media[0].sizeBytes > 0);
  assert.ok(!q.media.some((m) => /^image\//.test(m.mimeType)), '정지 이미지(띠)를 넘기면 안 된다');
  assert.ok(!('frames' in q) && !('strip' in q) && !('images' in q));
  assert.match(q.prompt, /MP4 원본/);
  assert.match(q.prompt, /오디오/);
  assert.match(q.prompt, /정지 프레임 몇 장\(띠/);
  assert.ok(q.prompt.includes(`${r.focusWindows[0].startSec.toFixed(2)}–${r.focusWindows[0].endSec.toFixed(2)}초`));
  for (const c of CATEGORIES) assert.ok(q.prompt.includes(c));
  assert.match(q.prompt, /창작 수정 제안 금지/);
  assert.ok(fs.existsSync(path.join(out, '모션색', '결과.json')));
  assert.ok(fs.existsSync(path.join(out, '직시청_요청.json')));
  noPrivate(r);
  noPrivate(JSON.parse(fs.readFileSync(path.join(out, '직시청_요청.json'), 'utf8')));
});

test('CLI --드라이런 --json도 같은 요청을 찍고 0으로 끝난다', async () => {
  let text = '';
  const code = await main([colorCut, '--드라이런', '--json'], { stdout: (s) => { text += s; } });
  assert.equal(code, 0);
  const r = JSON.parse(text);
  assert.equal(r.request.media[0].mimeType, 'video/mp4');
  assert.ok(r.request.focusWindows.length >= 1);
  noPrivate(r);
});

test('buildWatchPrompt는 정답을 받지 않고 --집중만이면 의심 구간만 보게 한다', () => {
  const p = buildWatchPrompt({ videoName: path.join(os.homedir(), 'x', 'v.mp4'), durationSec: 3, focusWindows: [{ startSec: 1, endSec: 2, reason: 'freeze' }], focusOnly: true });
  assert.match(p, /의심 구간만 보고/);
  assert.match(p, /1\.00–2\.00초/);
  assert.ok(!p.includes(userName));
  assert.ok(!/expectedDefect|정답/.test(p));
});

test('validateWatcherOutput은 타임코드 누락 · 창작 수정 제안을 걸러 낸다', () => {
  const raw = '```json\n' + JSON.stringify({
    findings: [
      { startSec: 1.2, endSec: 1.9, cutId: 'c1', category: 'walk_direction', severity: 'P0', observedEvidence: '1.2초부터 인물이 몸은 오른쪽으로 가는데 발은 뒤로 미끄러진다', rewriteSuggestion: '발 동작을 다시 생성', creativeAdvice: '카메라를 따라가게' },
      { endSec: 2.0, category: 'av_sync', severity: 'P1', observedEvidence: '입모양이 늦다' },
      { startSec: 'x', endSec: 1, category: 'av_sync', severity: 'P1', observedEvidence: '입모양이 늦다' },
      { startSec: 2.0, endSec: 2.4, category: 'freeze_morph', severity: 'P1', observedEvidence: '손이 녹아 바뀐다 — 이 컷은 다시 찍는 게 좋다' },
      { startSec: 2.5, endSec: 2.6, category: 'color_jump', severity: 'P2', observedEvidence: '2.5초 한 프레임이 하얗게 번쩍인다', scriptChange: { line: 3, text: '대사를 바꾼다' }, meta: { suggestion: 'x', note: '관찰' } },
      { startSec: 0.5, endSec: 0.4, category: 'color_jump', severity: 'P2', observedEvidence: '거꾸로 된 구간' },
      { startSec: 0.1, endSec: 0.2, category: 'composition', severity: 'P2', observedEvidence: '구도' },
      { startSec: 0.1, endSec: 0.2, category: 'av_sync', severity: 'P9', observedEvidence: '효과음이 늦다' },
      { startSec: 0.1, endSec: 0.2, category: 'av_sync', severity: 'P2', observedEvidence: '' },
    ],
    creativeAdvice: '전체적으로 더 밝게',
  }) + '\n```';
  const v = validateWatcherOutput(raw, { durationSec: 3 });
  assert.equal(v.ok, true);
  assert.equal(v.findings.length, 2);
  assert.deepEqual(v.findings.map((f) => f.category), ['walk_direction', 'color_jump']);
  for (const f of v.findings) {
    assert.deepEqual(Object.keys(f).sort(), ['category', 'cutId', 'endSec', 'observedEvidence', 'severity', 'startSec']);
    assert.ok(Number.isFinite(f.startSec) && Number.isFinite(f.endSec));
  }
  const s = JSON.stringify(v.findings);
  assert.ok(!/rewriteSuggestion|creativeAdvice|scriptChange|다시 생성|대사를 바꾼다/.test(s));
  const reasons = Object.fromEntries(v.rejected.map((x) => [x.index, x.reason]));
  assert.deepEqual(reasons, { 1: 'missing_timecode', 2: 'missing_timecode', 3: 'creative_in_evidence', 5: 'bad_timecode', 6: 'bad_category', 7: 'bad_severity', 8: 'missing_evidence' });
  for (const k of ['$.creativeAdvice', 'findings[0].rewriteSuggestion', 'findings[0].creativeAdvice', 'findings[4].scriptChange', 'findings[4].meta.suggestion']) assert.ok(v.strippedFields.includes(k), k);
  assert.equal(validateWatcherOutput('그냥 글').ok, false);
  assert.equal(validateWatcherOutput({ foo: 1 }).ok, false);
});

test('직시청은 주입한 시청자 답을 검증해 결함 · 버림을 돌려준다(--모션색 결과 재사용)', async () => {
  const motion = { schema: 'synk-motion-color-gate/v1', videoSha256: COLOR_SHA, durationSec: 3, hasAudio: true, cuts: [{ id: 'c1', startSec: 0, endSec: 3 }], summary: { pass: false, focusWindows: [{ startSec: 1, endSec: 2, reason: 'freeze' }] } };
  const mfile = path.join(dir, 'motion.json');
  fs.writeFileSync(mfile, JSON.stringify(motion));
  let seen;
  const r = await runNativeWatch({
    video: colorCut, motionColor: mfile, outDir: path.join(dir, 'watch'),
    analyzeImpl: () => { throw new Error('--모션색이 있으면 다시 재지 않는다'); },
    watchImpl: ({ request, videoPath }) => {
      seen = { request, videoPath };
      return JSON.stringify({ findings: [{ startSec: 1.1, endSec: 1.8, cutId: 'c1', category: 'freeze', severity: 'P1', observedEvidence: '인물이 멈춘 채 발소리만 들린다', fix: '보간' }, { category: 'av_sync', severity: 'P1', observedEvidence: '늦다' }] });
    },
  });
  // GA10 — 시청자는 원본이 아니라 synk-watch-snap- 임시 폴더의 불변 스냅샷(같은 파일 이름)을 받는다
  assert.notEqual(path.resolve(seen.videoPath), path.resolve(colorCut));
  assert.equal(path.basename(seen.videoPath), path.basename(colorCut));
  assert.match(path.basename(path.dirname(seen.videoPath)), /^synk-watch-snap-/);
  assert.ok(!fs.existsSync(seen.videoPath), '스냅샷은 끝나면 지워진다');
  assert.equal(seen.request.media[0].mimeType, 'video/mp4');
  assert.equal(r.preMeasure.source, 'file');
  assert.equal(r.pass, false);
  assert.deepEqual(r.findings, [{ startSec: 1.1, endSec: 1.8, cutId: 'c1', category: 'freeze_morph', severity: 'P1', observedEvidence: '인물이 멈춘 채 발소리만 들린다' }]);
  assert.deepEqual(r.rejected, [{ index: 1, reason: 'missing_timecode' }]);
  assert.deepEqual(r.strippedFields, ['findings[0].fix']);
  noPrivate(JSON.parse(fs.readFileSync(path.join(dir, 'watch', '직시청_결과.json'), 'utf8')));

  // 집중만 + 의심 구간 없음 → 시청자를 부르지 않는다
  let calls = 0;
  const q = await runNativeWatch({ video: colorCut, focusOnly: true, motionColor: { ...motion, summary: { pass: true, focusWindows: [] } }, watchImpl: () => { calls++; return { findings: [] }; } });
  assert.equal(calls, 0);
  assert.equal(q.watched, false);
  assert.equal(q.pass, true);
});

// ── 기본 시청자(agy 구독 통로) — 실제 agy 대신 모의 runAgy만 탄다 ──
// 이 PC의 실제 계정 장부 · 설정을 읽지 않게: 단일 계정 + 시험용 빈 설정 파일.
process.env.SYNK_AGY_SINGLE_ACCOUNT = '1';
const settingsFile = path.join(dir, 'agy-settings.json');
fs.writeFileSync(settingsFile, '{}');
process.env.SYNK_AGY_SETTINGS = settingsFile;
const 기본계정 = { 이름: '기본', 집: null };

function fakeAgy(answer, seen, 연것 = ['target.mp4']) {
  return async ({ args, cwd, input, env, 제한Ms }) => {
    const sf = args[args.indexOf('--json-schema') + 1];
    seen.push({
      args, cwd, input, env, 제한Ms,
      files: fs.readdirSync(cwd).sort(),
      sameBytes: fs.readFileSync(path.join(cwd, 'target.mp4')).equals(fs.readFileSync(colorCut)),
      schema: JSON.parse(fs.readFileSync(sf, 'utf8')),
      schemaInRoom: path.dirname(sf) === cwd,
    });
    return {
      init: { model: args[args.indexOf('--model') + 1] },
      result: { status: 'SUCCESS', response: typeof answer === 'string' ? answer : JSON.stringify(answer) },
      연것,
      async 닫기() { seen.closed = (seen.closed || 0) + 1; return false; },
    };
  };
}

test('agy가 영상을 열지 않고 낸 답은 직시청으로 받지 않는다(12-25)', async () => {
  const seen = [];
  const request = { model: 'gemini-4-carbon', thinking: 'high', responseSchema: RESPONSE_SCHEMA, prompt: 'p' };
  await assert.rejects(defaultWatchImpl({ request, videoPath: colorCut, 계정: 기본계정, timeoutMs: 60_000, runAgy: fakeAgy({ findings: [] }, seen, []) }), /열지 않고 답했다\(target\.mp4\)/);
  assert.equal(fs.existsSync(seen[0].cwd), false, '방은 지운다');
});

test('한 번에 못 싣는 큰 영상은 눌러서 보내고, 계정은 누른 뒤에 고른다(12-25)', async (t) => {
  const 큰것 = path.join(dir, '큰영상.mp4'), 작은것 = path.join(dir, '작은영상.mp4');
  fs.writeFileSync(큰것, Buffer.alloc(구독.한번에바이트 + 1, 1));
  fs.writeFileSync(작은것, Buffer.alloc(구독.한번에바이트 / 2, 1));
  const request = { model: 'gemini-4-carbon', thinking: 'high', responseSchema: RESPONSE_SCHEMA, prompt: 'p' };
  const 보내기 = async (files) => {
    const 줄임 = [], 간것 = {};
    await carbonWatchFiles({ request, files, 계정: 기본계정, 줄이기: (f, 몫) => { 줄임.push([path.basename(f), 몫]); fs.writeFileSync(f, '줄인 판'); },
      runAgy: async ({ cwd, args }) => {
        for (const { name } of files) 간것[name] = fs.statSync(path.join(cwd, name)).size;
        return { init: { model: args[args.indexOf('--model') + 1] }, result: { status: 'SUCCESS', response: '{"findings":[]}' }, 연것: files.map((f) => f.name), async 닫기() { return false; } };
      } });
    return { 줄임, 간것 };
  };
  const 반 = 구독.한번에바이트 / 2, 줄인크기 = Buffer.byteLength('줄인 판');
  assert.deepEqual(await 보내기([{ videoPath: 큰것, name: 'target.mp4' }]), { 줄임: [['target.mp4', 구독.한번에바이트]], 간것: { 'target.mp4': 줄인크기 } });
  assert.deepEqual(await 보내기([{ videoPath: 작은것, name: '안A.mp4' }, { videoPath: 작은것, name: '안B.mp4' }]), { 줄임: [], 간것: { '안A.mp4': 반, '안B.mp4': 반 } }, '합쳐서 한도 안이면 그대로 보낸다');
  assert.deepEqual((await 보내기([{ videoPath: 작은것, name: '안A.mp4' }, { videoPath: 큰것, name: '안B.mp4' }])).줄임, [['안B.mp4', 반]], '넘으면 제 몫보다 큰 것만 누른다');
  assert.equal(fs.statSync(큰것).size, 구독.한번에바이트 + 1, '원본은 그대로다');

  // 누르는 몇 분 사이에 로그인 표가 새로 나오면, 먼저 고른 계정은 「확인한 뒤 바뀌었다」로 보내지 못한다
  const 한일 = [], 단일 = process.env.SYNK_AGY_SINGLE_ACCOUNT;
  delete process.env.SYNK_AGY_SINGLE_ACCOUNT; // 서버처럼 계정 하나만 쓰는 값이 있으면 고르기를 부르지 않는다
  t.after(() => { process.env.SYNK_AGY_SINGLE_ACCOUNT = 단일; });
  await carbonWatchFiles({ request, files: [{ videoPath: 큰것, name: 'target.mp4' }], 줄이기: (f) => { 한일.push('누르기'); fs.writeFileSync(f, '줄인 판'); }, 고르기: () => { 한일.push('계정'); return 기본계정; },
    runAgy: async ({ args }) => { 한일.push('부르기'); return { init: { model: args[args.indexOf('--model') + 1] }, result: { status: 'SUCCESS', response: '{"findings":[]}' }, 연것: ['target.mp4'], async 닫기() { return false; } }; } });
  assert.deepEqual(한일, ['누르기', '계정', '부르기']);

  const 진짜 = path.join(dir, '화소많은영상.mp4');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=gray:s=640x360:r=30:d=2,noise=alls=80:allf=t', '-f', 'lavfi', '-i', 'sine=d=2', '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '8', '-c:a', 'aac', '-shortest', 진짜], { windowsHide: true });
  const 셈 = () => spawnSync('ffprobe', ['-v', 'error', '-count_packets', '-show_entries', 'stream=codec_type,nb_read_packets', '-of', 'csv=p=0', 진짜], { encoding: 'utf8', windowsHide: true }).stdout.split(/\r?\n/).filter((l) => l.startsWith('video')).join();
  const 전 = 셈(), 몫 = 1_000_000;
  assert.ok(fs.statSync(진짜).size > 몫, '시험 영상이 몫보다 커야 한다');
  영상줄이기(진짜, 몫);
  assert.ok(fs.statSync(진짜).size <= 몫);
  assert.equal(셈(), 전, '프레임 수는 그대로다');
  assert.throws(() => 영상줄이기(진짜, 50_000), /너무 길다/);
});

test('carbonWatchFiles: 웹 통로가 답하면 agy를 부르지 않고, 웹이 막히면 agy로 넘긴다', async () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-watch-web-'));
  const 영상 = path.join(방, 'v.mp4');
  fs.writeFileSync(영상, Buffer.alloc(32, 7));
  const request = { prompt: '본문', responseSchema: { type: 'object' } };
  const files = [{ videoPath: 영상, name: 'target.mp4' }];
  let 웹받은 = null;
  const 답 = await carbonWatchFiles({ request, files, runWeb: async (a) => { 웹받은 = a; return '{"findings":[]}'; } });
  assert.equal(답, '{"findings":[]}');
  assert.equal(웹받은.files[0].name, 'target.mp4');
  await assert.rejects(carbonWatchFiles({ request, files, runWeb: async () => { throw new Error('웹 막힘'); } }), /웹 막힘/,
    '시험에서 agy를 주입하지 않았으면 웹 실패를 그대로 던진다(실제 agy를 부르지 않는다)');
  await assert.rejects(carbonWatchFiles({ request, files: [{ ...files[0], videoSha256: '0'.repeat(64) }], runWeb: async () => '{}' }), /바뀌었다/);
});

test('기본 시청자는 빈 임시방에 target.mp4 · schema.json을 두고 sandbox agy로 직시청한 뒤 방을 지운다', async () => {
  const seen = [];
  const request = {
    model: 'gemini-4-carbon', thinking: 'high', responseSchema: RESPONSE_SCHEMA,
    prompt: buildWatchPrompt({ videoName: 'final.mp4', durationSec: 3, focusWindows: [{ startSec: 1, endSec: 2, reason: 'color_jump' }] }),
  };
  const text = await defaultWatchImpl({ request, videoPath: colorCut, 계정: 기본계정, timeoutMs: 60_000, runAgy: fakeAgy({ findings: [] }, seen) });
  assert.deepEqual(JSON.parse(text), { findings: [] });
  assert.equal(seen.length, 1);
  const c = seen[0];
  assert.deepEqual(c.files, ['schema.json', WATCH_TARGET], '방에는 블라인드 영상과 답틀만');
  assert.ok(c.sameBytes, 'target.mp4는 원본 MP4 그대로');
  assert.deepEqual(c.schema, JSON.parse(JSON.stringify(RESPONSE_SCHEMA)));
  assert.ok(c.schemaInRoom);
  for (const flag of ['--sandbox', '--disable-slash-commands', '--json-schema']) assert.ok(c.args.includes(flag), flag);
  assert.deepEqual(c.args.slice(0, 8), ['--input-format', 'stream-json', '--output-format', 'stream-json', '--model', 'gemini-4-carbon-high', '--print-timeout', '60s']);
  assert.ok(!c.args.includes('--log-file'), '기본 계정은 로그 대조를 하지 않는다');
  assert.equal(c.제한Ms, 90_000);
  assert.equal(c.env.AGY_CLI_DISABLE_AUTO_UPDATE, 'true');
  for (const k of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'OPENAI_API_KEY']) assert.ok(!(k in c.env), k);
  const content = JSON.parse(c.input).message.content;
  assert.ok(content.startsWith('현재 작업 폴더의 target.mp4 파일을 read_file 도구로 직접 열어'));
  assert.ok(!content.includes('final.mp4'), '원본 파일 이름이 새면 안 된다');
  assert.ok(!content.includes(path.dirname(colorCut)) && !content.includes(c.cwd), '호스트 경로가 프롬프트에 있으면 안 된다');
  assert.ok(!content.includes(userName));
  assert.ok(!/[A-Za-z]:[\\/]/.test(content), '절대 경로 없음');
  assert.equal(seen.closed, 1, '받음.닫기()를 부른다');
  assert.ok(!fs.existsSync(c.cwd), '임시방은 지워진다');
  assert.ok(path.resolve(c.cwd).startsWith(path.resolve(os.tmpdir())));

  // 실패해도 방은 지우고 에러를 던진다
  let room;
  await assert.rejects(defaultWatchImpl({ request, videoPath: colorCut, 계정: 기본계정, runAgy: async ({ cwd }) => { room = cwd; throw new Error('한도'); } }), /agy 직시청 실패: 한도/);
  assert.ok(room && !fs.existsSync(room), '실패해도 임시방은 지워진다');
  const failSeen = [];
  await assert.rejects(defaultWatchImpl({
    request, videoPath: colorCut, 계정: 기본계정,
    runAgy: async (a) => { failSeen.push(a.cwd); return { init: null, result: { status: 'ERROR', error: 'quota' }, async 닫기() { failSeen.closed = true; } }; },
  }), /agy 상태 ERROR/);
  assert.ok(failSeen.closed && !fs.existsSync(failSeen[0]));
});

test('직시청 → 모의 agy 결함 답이 validateWatcherOutput을 거쳐 파싱되고 창작 제안은 벗겨진다', async () => {
  const motion = { videoSha256: COLOR_SHA, durationSec: 3, hasAudio: true, cuts: [{ id: 'c1', startSec: 0, endSec: 3 }], summary: { pass: false, focusWindows: [{ startSec: 1.4, endSec: 1.6, reason: 'color_jump' }] } };
  const seen = [];
  const answer = {
    findings: [
      { startSec: 1.45, endSec: 1.55, cutId: 'c1', category: 'color_jump', severity: 'P0', observedEvidence: '1.5초에 파랑에서 주황으로 밝기가 튄다', suggestion: '디졸브' },
      { startSec: 2.0, endSec: 2.2, category: 'av_sync', severity: 'P2', observedEvidence: '소리가 늦다 — 다시 렌더하세요' },
    ],
    rewriteSuggestion: '컷을 바꾼다',
  };
  const out = path.join(dir, 'watch-agy');
  const r = await runNativeWatch({ video: colorCut, motionColor: motion, outDir: out, runAgy: fakeAgy(answer, seen), timeoutMs: 45_000 });
  assert.equal(seen.length, 1);
  assert.ok(seen[0].args.includes('45s'));
  assert.equal(r.watched, true);
  assert.equal(r.pass, false);
  assert.deepEqual(r.findings, [{ startSec: 1.45, endSec: 1.55, cutId: 'c1', category: 'color_jump', severity: 'P0', observedEvidence: '1.5초에 파랑에서 주황으로 밝기가 튄다' }]);
  assert.deepEqual(r.rejected, [{ index: 1, reason: 'creative_in_evidence' }]);
  assert.ok(r.strippedFields.includes('$.rewriteSuggestion') && r.strippedFields.includes('findings[0].suggestion'), JSON.stringify(r.strippedFields));
  assert.ok(!/디졸브|컷을 바꾼다|다시 렌더/.test(JSON.stringify(r)));
  assert.ok(!fs.existsSync(seen[0].cwd));
  noPrivate(JSON.parse(fs.readFileSync(path.join(out, '직시청_결과.json'), 'utf8')));
});

test('기본 시청자는 시험 안 실제 agy · G1 크레딧 · 빈 영상 · 바뀐 로그인이면 부르지 않는다(fail-closed)', async () => {
  const motion = { videoSha256: COLOR_SHA, durationSec: 3, summary: { focusWindows: [] } };
  // runAgy 주입 없이 node --test 안에서는 실제 agy를 부르지 않는다
  await assert.rejects(runNativeWatch({ video: colorCut, motionColor: motion }), /실제 agy를 부르지 않는다/);
  const request = { model: 'gemini-4-carbon', thinking: 'high', prompt: 'p', responseSchema: RESPONSE_SCHEMA };
  let calls = 0;
  const never = async () => { calls++; throw new Error('불리면 안 된다'); };
  // G1 크레딧 · API 키 제공자 거절
  try {
    fs.writeFileSync(settingsFile, JSON.stringify({ useG1Credits: true }));
    await assert.rejects(defaultWatchImpl({ request, videoPath: colorCut, 계정: 기본계정, runAgy: never }), /G1 Credits/);
    fs.writeFileSync(settingsFile, JSON.stringify({ modelProvider: 'gemini-api-key' }));
    await assert.rejects(defaultWatchImpl({ request, videoPath: colorCut, 계정: 기본계정, runAgy: never }), /modelProvider/);
  } finally { fs.writeFileSync(settingsFile, '{}'); }
  // 지원하지 않는 모델은 다른 모델로 내리지 않는다
  await assert.rejects(defaultWatchImpl({ request: { ...request, model: 'gemini-0-none' }, videoPath: colorCut, 계정: 기본계정, runAgy: never }), /지원하지 않는/);
  // 빈 영상
  const empty = path.join(dir, 'empty.mp4');
  fs.writeFileSync(empty, '');
  await assert.rejects(defaultWatchImpl({ request, videoPath: empty, 계정: 기본계정, runAgy: never }), /비었다/);
  // 계정 폴더 로그인이 확인 뒤 바뀌었으면 보내지 않는다
  const home = fs.mkdtempSync(path.join(dir, 'acct-'));
  await assert.rejects(defaultWatchImpl({ request, videoPath: colorCut, 계정: { 이름: 'acct', 집: home, 메일: 'a@example.com', 확인토큰: 'old-stamp' }, runAgy: never }), /로그인이 확인한 뒤 바뀌었다/);
  assert.equal(calls, 0);
});

// ── 회귀 채용 벤치마크 ──
const benchDir = path.join(dir, 'bench');
fs.mkdirSync(benchDir, { recursive: true });
const cases = [
  { id: 'd1', video: 'd1.mp4', expectedDefect: true, expectedCategory: 'walk_direction', expectedWindow: [1.0, 2.0] },
  { id: 'd2', video: 'd2.mp4', expectedDefect: true, expectedCategory: 'av_sync' },
  { id: 'd3', video: 'd3.mp4', expectedDefect: true, expectedWindow: [0.5, 0.7] },
  { id: 'n1', video: 'n1.mp4', expectedDefect: false },
  { id: 'n2', video: 'n2.mp4', expectedDefect: false },
];
for (const c of cases) fs.writeFileSync(path.join(benchDir, c.video), 'stub');
const manifestPath = path.join(benchDir, 'manifest.json');
fs.writeFileSync(manifestPath, JSON.stringify({ cases }));
const stubAnalyze = () => ({ schema: 'synk-motion-color-gate/v1', durationSec: 3, hasAudio: true, cuts: [], summary: { pass: true, focusWindows: [] } });
const answers = {
  d1: { startSec: 1.2, endSec: 1.6, category: 'walk_direction', severity: 'P0', observedEvidence: '거꾸로 걷는다' },
  d2: { startSec: 0.3, endSec: 0.9, category: 'av_sync', severity: 'P1', observedEvidence: '입모양이 소리보다 늦다' },
  d3: { startSec: 0.55, endSec: 0.6, category: 'color_jump', severity: 'P2', observedEvidence: '한 프레임 번쩍임' },
};
function watcher(detect, falseAlarm = new Set()) {
  return ({ request, videoPath }) => {
    const id = path.basename(videoPath, '.mp4');
    assert.ok(!/expected|정답/.test(JSON.stringify(request)), '정답이 시청자에게 새면 안 된다');
    if (detect.has(id)) return { findings: [answers[id]] };
    if (falseAlarm.has(id)) return { findings: [{ startSec: 0.1, endSec: 0.3, category: 'freeze_morph', severity: 'P2', observedEvidence: '멈춘 듯 보인다' }] };
    return { findings: [] };
  };
}

test('회귀시험: 결함 3 · 정상 2에서 3/3 탐지 · 오탐 0이면 채용', async () => {
  const r = await runRegressionBenchmark({ manifestPath, analyzeImpl: stubAnalyze, watchImpl: watcher(new Set(['d1', 'd2', 'd3'])), outDir: path.join(dir, 'bench-out') });
  assert.deepEqual([r.TP, r.FN, r.FP, r.TN, r.totalDefect, r.totalNormal], [3, 0, 0, 2, 3, 2]);
  assert.equal(r.recall, 1);
  assert.equal(r.fpr, 0);
  assert.equal(r.adopted, true);
  assert.ok(fs.existsSync(path.join(dir, 'bench-out', '회귀시험_결과.json')));
  noPrivate(r);
});

test('회귀시험: 1/3 탐지면 불채용', async () => {
  const r = await runRegressionBenchmark({ manifestPath, analyzeImpl: stubAnalyze, watchImpl: watcher(new Set(['d1'])) });
  assert.deepEqual([r.TP, r.FN, r.FP, r.TN], [1, 2, 0, 2]);
  assert.ok(Math.abs(r.recall - 1 / 3) < 1e-3);
  assert.equal(r.adopted, false);
});

test('회귀시험: 3/3 탐지라도 정상 2/2 오탐이면 불채용', async () => {
  const r = await runRegressionBenchmark({ manifestPath, analyzeImpl: stubAnalyze, watchImpl: watcher(new Set(['d1', 'd2', 'd3']), new Set(['n1', 'n2'])) });
  assert.deepEqual([r.TP, r.FN, r.FP, r.TN], [3, 0, 2, 0]);
  assert.equal(r.fpr, 1);
  assert.equal(r.adopted, false);
});

test('회귀시험: 범주 · 구간이 어긋난 탐지는 TP가 아니고, 한쪽 사례만 있으면 채용하지 않는다', async () => {
  const wrong = ({ videoPath }) => ({ findings: [{ startSec: 2.5, endSec: 2.9, category: 'color_jump', severity: 'P2', observedEvidence: '번쩍임' }], _id: path.basename(videoPath) });
  const r = await runRegressionBenchmark({ manifestPath, analyzeImpl: stubAnalyze, watchImpl: wrong });
  assert.deepEqual([r.TP, r.FN], [0, 3]);
  const onlyDefects = await runRegressionBenchmark({ manifest: { cases: cases.slice(0, 3) }, baseDir: benchDir, analyzeImpl: stubAnalyze, watchImpl: watcher(new Set(['d1', 'd2', 'd3'])) });
  assert.equal(onlyDefects.recall, 1);
  assert.equal(onlyDefects.adopted, false);
});

test('회귀시험: 시청자를 못 부른 사례는 틀린 것이 아니라 못 잰 것이고, 다시 돌리면 그 사례부터 잇는다', async () => {
  const outDir = path.join(dir, 'bench-resume');
  const 본다 = watcher(new Set(['d1', 'd2', 'd3']));
  let 부름 = [];
  const 끊김 = (a) => { const id = path.basename(a.videoPath, '.mp4'); 부름.push(id); if (['d3', 'n1', 'n2'].includes(id)) throw new Error('쓸 수 있는 계정이 없다'); return 본다(a); };
  const 첫 = await runRegressionBenchmark({ manifestPath, analyzeImpl: stubAnalyze, watchImpl: 끊김, outDir });
  assert.deepEqual([첫.TP, 첫.FN, 첫.FP, 첫.TN, 첫.못잼], [2, 0, 0, 0, 3]);
  assert.equal(첫.adopted, false);
  assert.deepEqual(첫.cases.map((c) => c.outcome), ['TP', 'TP', '못잼', '못잼', '못잼']);
  부름 = [];
  const 이음 = await runRegressionBenchmark({ manifestPath, analyzeImpl: stubAnalyze, watchImpl: (a) => { 부름.push(path.basename(a.videoPath, '.mp4')); return 본다(a); }, outDir });
  assert.deepEqual(부름, ['d3', 'n1', 'n2']);
  assert.deepEqual([이음.TP, 이음.TN, 이음.못잼, 이음.adopted], [3, 2, 0, true]);
  // 다른 눈으로 재면 앞 결과를 쓰지 않는다
  부름 = [];
  await runRegressionBenchmark({ manifestPath, analyzeImpl: stubAnalyze, watchImpl: (a) => { 부름.push(1); return 본다(a); }, outDir, model: 'astra' });
  assert.equal(부름.length, 5);
});

test('CLI --회귀시험은 채용이면 0, 아니면 1', async () => {
  let text = '';
  assert.equal(await main(['--회귀시험', manifestPath, '--json'], { stdout: (s) => { text += s; }, analyzeImpl: stubAnalyze, watchImpl: watcher(new Set(['d1', 'd2', 'd3'])) }), 0);
  assert.equal(JSON.parse(text).adopted, true);
  assert.equal(await main(['--회귀시험', manifestPath], { stdout: () => {}, analyzeImpl: stubAnalyze, watchImpl: watcher(new Set(['d2'])) }), 1);
});

// ── 교차 검수 video-p123-20261207 지적 반영(GF2 ~ GF11) ──
const ok1 = { startSec: 1.2, endSec: 1.4, cutId: 'c1', category: 'freeze_morph', severity: 'P1', observedEvidence: '손이 한 프레임 녹아 바뀐다' };

test('관찰 문장의 shoulder 같은 낱말은 처방으로 막지 않고, 진짜 처방 낱말만 막는다(GF4)', () => {
  const v = validateWatcherOutput({ findings: [
    { startSec: 1.0, endSec: 1.3, category: 'freeze_morph', severity: 'P1', observedEvidence: "the character's shoulder melts into the jacket for two frames" },
    { startSec: 1.5, endSec: 1.6, category: 'color_jump', severity: 'P2', observedEvidence: 'brightness jumps; you should re-render this cut' },
    { startSec: 2.0, endSec: 2.1, category: 'color_jump', severity: 'P2', observedEvidence: 'we recommended a dissolve' },
  ] }, { durationSec: 3 });
  assert.equal(v.ok, true);
  assert.deepEqual(v.findings.map((f) => f.startSec), [1.0]);
  assert.deepEqual(v.rejected, [{ index: 1, reason: 'creative_in_evidence' }, { index: 2, reason: 'creative_in_evidence' }]);
});

test('앞뒤에 자연어가 붙은 답은 {...}만 떼어 통과시키지 않는다 — 순수 JSON · 통째 코드펜스만(GF2)', () => {
  assert.equal(validateWatcherOutput('영상을 열지 못했다. {"findings":[]}').ok, false);
  assert.equal(validateWatcherOutput('{"findings":[]} 다만 소리는 못 들었다').ok, false);
  assert.equal(validateWatcherOutput('결과:\n```json\n{"findings":[]}\n```').ok, false);
  assert.equal(validateWatcherOutput('  {"findings":[]}\n').ok, true);
  assert.equal(validateWatcherOutput('```json\n{"findings":[]}\n```').ok, true);
  assert.equal(validateWatcherOutput('```\n{"findings":[]}\n```').ok, true);
});

test('영상 길이로 보정해도 거꾸로이거나 영상 밖에서 시작하는 타임코드는 bad_timecode(GF3)', () => {
  const v = validateWatcherOutput({ findings: [ok1, { ...ok1, startSec: 10.25, endSec: 10.4 }, { ...ok1, startSec: 9.8, endSec: 10.6 }] }, { durationSec: 10 });
  assert.equal(v.ok, true);
  assert.deepEqual(v.rejected, [{ index: 1, reason: 'bad_timecode' }]);
  assert.deepEqual(v.findings.map((f) => [f.startSec, f.endSec]), [[1.2, 1.4], [9.8, 10]]);
  for (const f of v.findings) assert.ok(f.endSec >= f.startSec && f.endSec <= 10);
});

test('항목을 냈는데 전부 버려지면 무결함 통과가 아니라 무효 답이다(GF8)', async () => {
  const v = validateWatcherOutput({ findings: [{ category: 'av_sync' }] }, { durationSec: 3 });
  assert.equal(v.ok, false);
  assert.equal(v.invalidResponse, true);
  assert.deepEqual(v.rejected, [{ index: 0, reason: 'missing_timecode' }]);
  // 빈 findings는 여전히 정상 무결함, 일부만 벗겨지고 남은 결함이 있으면 정상 집계
  assert.equal(validateWatcherOutput({ findings: [] }).ok, true);
  assert.equal(validateWatcherOutput({ findings: [{ ...ok1, fix: '보간' }, { category: 'av_sync' }] }, { durationSec: 3 }).ok, true);

  const motion = { schema: 'synk-motion-color-gate/v1', videoSha256: COLOR_SHA, durationSec: 3, hasAudio: true, cuts: [], summary: { pass: true, focusWindows: [] } };
  const out = path.join(dir, 'invalid');
  const r = await runNativeWatch({ video: colorCut, motionColor: motion, outDir: out, watchImpl: () => ({ findings: [{ category: 'av_sync' }] }) });
  assert.equal(r.pass, false);
  assert.equal(r.invalidResponse, true);
  assert.ok(fs.existsSync(path.join(out, '직시청_결과.json')));
  const mfile = path.join(dir, 'motion-ok.json');
  fs.writeFileSync(mfile, JSON.stringify(motion));
  assert.equal(await main([colorCut, '--모션색', mfile], { stdout: () => {}, watchImpl: () => ({ findings: [{ category: 'av_sync' }] }) }), 2);
  // 회귀시험: 정상 사례가 무효 답을 내면 TN이 아니라 FP, 결함 사례는 FN
  const b = await runRegressionBenchmark({ manifestPath, analyzeImpl: stubAnalyze, watchImpl: () => ({ findings: [{ category: 'av_sync' }] }) });
  assert.deepEqual([b.TP, b.FN, b.FP, b.TN], [0, 3, 2, 0]);
  assert.ok(b.cases.every((c) => /무효/.test(c.error)));
});

test('--모션색 JSON이 {} 같은 빈 · 깨진 모양이면 --집중만을 시청 없이 통과시키지 않는다(GF6)', async () => {
  let calls = 0;
  const w = () => { calls++; return { findings: [] }; };
  for (const [name, body] of [['empty.json', {}], ['noschema.json', { summary: { focusWindows: [] } }], ['nowin.json', { schema: 'synk-motion-color-gate/v1', durationSec: 3, summary: {} }], ['badwin.json', { durationSec: 3, summary: { focusWindows: [{ startSec: 'x' }] } }]]) {
    const f = path.join(dir, name);
    fs.writeFileSync(f, JSON.stringify(body));
    await assert.rejects(runNativeWatch({ video: colorCut, motionColor: f, focusOnly: true, watchImpl: w }), /모션색 결과/, name);
    assert.equal(await main([colorCut, '--모션색', f, '--집중만'], { stdout: () => {}, watchImpl: w }).catch(() => 2), 2);
  }
  assert.equal(calls, 0);
});

test('--집중만이면 의심 구간 밖 결함은 outside_focus_window로 버리고 프롬프트 첫 지시도 구간 집중이다(GF7)', async () => {
  const motion = { schema: 'synk-motion-color-gate/v1', videoSha256: COLOR_SHA, durationSec: 10, hasAudio: true, cuts: [], summary: { pass: false, focusWindows: [{ startSec: 1, endSec: 2, reason: 'freeze' }] } };
  let prompt = '';
  const r = await runNativeWatch({
    video: colorCut, motionColor: motion, focusOnly: true,
    watchImpl: ({ request }) => { prompt = request.prompt; return { findings: [ok1, { ...ok1, startSec: 7, endSec: 7.5 }] }; },
  });
  assert.deepEqual(r.findings.map((f) => f.startSec), [1.2]);
  assert.deepEqual(r.rejected, [{ index: 1, reason: 'outside_focus_window' }]);
  assert.match(prompt.split('\n')[0], /의심 구간만 집중해 보라/);
  assert.ok(!prompt.split('\n')[0].includes('처음부터 끝까지'));
  // --집중만이 아니면 구간 밖 결함도 그대로 받는다
  const all = await runNativeWatch({ video: colorCut, motionColor: motion, watchImpl: () => ({ findings: [ok1, { ...ok1, startSec: 7, endSec: 7.5 }] }) });
  assert.equal(all.findings.length, 2);
  assert.match(buildWatchPrompt({ videoName: 'v.mp4', focusWindows: [] }).split('\n')[0], /처음부터 끝까지/);
  // 기본 시청자의 머리 지시도 --집중만이면 구간 집중으로 맞춘다
  const seen = [];
  await defaultWatchImpl({ request: { model: 'gemini-4-carbon', thinking: 'high', focusOnly: true, prompt: 'p', responseSchema: RESPONSE_SCHEMA }, videoPath: colorCut, 계정: 기본계정, runAgy: fakeAgy({ findings: [] }, seen) });
  const content = JSON.parse(seen[0].input).message.content;
  assert.ok(content.startsWith('현재 작업 폴더의 target.mp4 파일을 read_file 도구로 직접 열어') && /의심 구간만 집중해/.test(content) && !/처음부터 끝까지/.test(content));
});

test('--모션색에 컷이 없으면 함께 준 --컷표에서 컷 목록을 채워 프롬프트에 싣는다(GF5)', async () => {
  const motion = { schema: 'synk-motion-color-gate/v1', videoSha256: COLOR_SHA, durationSec: 3, hasAudio: true, cuts: [], summary: { pass: true, focusWindows: [] } };
  const mfile = path.join(dir, 'motion-nocuts.json');
  fs.writeFileSync(mfile, JSON.stringify(motion));
  const cfile = path.join(dir, 'cuts.json');
  fs.writeFileSync(cfile, JSON.stringify({ seq: [['s1', 0], ['s2', 1.5]] }));
  let text = '';
  assert.equal(await main([colorCut, '--모션색', mfile, '--컷표', cfile, '--드라이런', '--json'], { stdout: (s) => { text += s; } }), 0);
  const r = JSON.parse(text);
  assert.match(r.request.prompt, /컷: s1 0\.00–1\.50초, s2 1\.50–3\.00초/);
  assert.equal(r.request.cutsSource, 'cutTable');
  assert.deepEqual(readCutTableCuts(cfile, 3).map((c) => [c.id, c.startSec, c.endSec]), [['s1', 0, 1.5], ['s2', 1.5, 3]]);
  const bad = path.join(dir, 'cuts-bad.json');
  fs.writeFileSync(bad, JSON.stringify([{ id: 'a', startSec: 0 }, { id: 'b' }]));
  assert.throws(() => readCutTableCuts(bad, 3), /시작 시각이 없거나 숫자가 아니다/);
  // 모션색 결과에 컷이 있으면 그것을 쓴다
  const withCuts = await runNativeWatch({ video: colorCut, motionColor: { ...motion, cuts: [{ id: 'm1', startSec: 0, endSec: 3 }] }, cutTable: cfile, dryRun: true });
  assert.match(withCuts.request.prompt, /컷: m1 0\.00–3\.00초/);
});

test('--회귀시험과 --드라이런은 함께 쓸 수 없다(GF9)', async () => {
  assert.throws(() => parseArgs(['--회귀시험', 'm.json', '--드라이런']), /--회귀시험과 --드라이런은 함께 쓸 수 없다/);
  let calls = 0;
  assert.equal(await main(['--회귀시험', manifestPath, '--드라이런'], { stdout: () => {}, analyzeImpl: stubAnalyze, watchImpl: () => { calls++; return { findings: [] }; } }), 2);
  assert.equal(calls, 0);
  const cli = spawnSync(process.execPath, [CLI, '--회귀시험', manifestPath, '--드라이런'], { encoding: 'utf8' });
  assert.equal(cli.status, 2, cli.stderr);
  assert.match(cli.stderr, /함께 쓸 수 없다/);
  assert.equal(spawnSync(process.execPath, [CLI, colorCut, '--컷표'], { encoding: 'utf8' }).status, 2);
});

test('회귀시험 사례 폴더는 순번 접두사로 고유하고 결과 폴더 밖으로 나가지 않는다(GF10)', async () => {
  const ids = ['..', 'shot A', 'shot_A', '../../escape', '.'];
  const m = { cases: ids.map((id, i) => ({ id, video: cases[i % cases.length].video, expectedDefect: false })) };
  const out = path.join(dir, 'bench-ids');
  const r = await runRegressionBenchmark({ manifest: m, baseDir: benchDir, analyzeImpl: stubAnalyze, watchImpl: () => ({ findings: [] }), outDir: out });
  assert.deepEqual(r.cases.map((c) => c.caseDir), ['case_01', 'case_02_shot_A', 'case_03_shot_A', 'case_04_escape', 'case_05']);
  const made = fs.readdirSync(out).filter((x) => x.startsWith('case_')).sort();
  assert.deepEqual(made, ['case_01', 'case_02_shot_A', 'case_03_shot_A', 'case_04_escape', 'case_05']);
  for (const d of made) assert.ok(fs.existsSync(path.join(out, d, '직시청_결과.json')), d);
  assert.ok(!fs.existsSync(path.join(dir, 'escape')) && !fs.existsSync(path.join(path.dirname(dir), 'escape')));
});

test('매니페스트 expectedWindow는 [시작, 끝] 숫자 두 개만 받는다 — 객체 꼴은 즉시 거절(GF11)', async () => {
  for (const w of [{ startSec: 1, endSec: 2 }, [1], [2, 1], ['1', '2'], [1, 2, 3]]) {
    const m = { cases: [{ id: 'd1', video: 'd1.mp4', expectedDefect: true, expectedWindow: w }, { id: 'n1', video: 'n1.mp4', expectedDefect: false }] };
    let calls = 0;
    await assert.rejects(runRegressionBenchmark({ manifest: m, baseDir: benchDir, analyzeImpl: stubAnalyze, watchImpl: () => { calls++; return { findings: [] }; } }), /expectedWindow는 \[시작초, 끝초\]/, JSON.stringify(w));
    assert.equal(calls, 0, '매니페스트가 틀리면 한 사례도 돌리지 않는다');
  }
  await assert.rejects(runRegressionBenchmark({ manifest: { cases: [{ id: 'd1', video: 'd1.mp4', expectedDefect: true, expectedCategory: 'composition' }] }, baseDir: benchDir, analyzeImpl: stubAnalyze, watchImpl: () => ({ findings: [] }) }), /모르는 범주/);
});

// ── L1: 영상 해시 봉인 · detail 컷표 · stale 모션색 차단 · 범주별 회귀 집계 ──
test('직시청 결과 · 요청은 대상 MP4의 videoSha256을 싣고, 선계측 결과도 같은 해시를 싣는다', async () => {
  const want = crypto.createHash('sha256').update(fs.readFileSync(colorCut)).digest('hex');
  assert.equal(sha256File(colorCut), want);
  assert.match(want, /^[0-9a-f]{64}$/);
  const out = path.join(dir, 'sha-dry');
  const dry = await runNativeWatch({ video: colorCut, dryRun: true, outDir: out });
  assert.equal(dry.videoSha256, want);
  assert.equal(dry.motionColor.videoSha256, want, '모션색 계측기도 같은 해시를 봉인한다');
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, '직시청_요청.json'), 'utf8')).videoSha256, want);
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, '모션색', '결과.json'), 'utf8')).videoSha256, want);
  const out2 = path.join(dir, 'sha-watch');
  const r = await runNativeWatch({ video: colorCut, motionColor: dry.motionColor, outDir: out2, watchImpl: () => ({ findings: [] }) });
  assert.equal(r.videoSha256, want);
  assert.equal(JSON.parse(fs.readFileSync(path.join(out2, '직시청_결과.json'), 'utf8')).videoSha256, want);
});

test('--모션색 결과의 videoSha256이 현재 영상과 다르면 직시청을 막는다(stale 계측 거부)', async () => {
  const motion = { schema: 'synk-motion-color-gate/v1', videoSha256: 'a'.repeat(64), durationSec: 3, hasAudio: true, cuts: [], summary: { pass: true, focusWindows: [] } };
  let calls = 0;
  await assert.rejects(runNativeWatch({ video: colorCut, motionColor: motion, watchImpl: () => { calls++; return { findings: [] }; } }),
    /--모션색 결과의 영상 해시\(videoSha256\)가 현재 영상과 다르다 — 다시 계측한 뒤 직시청한다/);
  const mfile = path.join(dir, 'motion-stale.json');
  fs.writeFileSync(mfile, JSON.stringify(motion));
  await assert.rejects(runNativeWatch({ video: colorCut, motionColor: mfile, dryRun: true }), /영상 해시\(videoSha256\)가 현재 영상과 다르다/);
  assert.equal(calls, 0);
  // 해시가 맞으면 통과, 해시 칸이 없는 옛 결과는 받지 않는다(GD4 — 12-08 GPT 6.2 교차 검수, 예전의 하위 호환을 닫음)
  const ok = await runNativeWatch({ video: colorCut, motionColor: { ...motion, videoSha256: sha256File(colorCut) }, dryRun: true });
  assert.equal(ok.dryRun, true);
  const { videoSha256: _drop, ...legacy } = motion;
  await assert.rejects(runNativeWatch({ video: colorCut, motionColor: legacy, dryRun: true }), /영상 해시\(videoSha256\)가 없어/);
});

test('readCutTableCuts는 영상관문판 컷표 { detail: [{ cut, t, dur }] }도 읽는다', async () => {
  const f = path.join(dir, 'cuts-detail.json');
  fs.writeFileSync(f, JSON.stringify({ 총길이: 3, detail: [{ cut: 'C2', t: 1.5, dur: 1.5 }, { cut: 'C1', t: 0, dur: 1.5 }] }));
  assert.deepEqual(readCutTableCuts(f, 3).map((c) => [c.id, c.startSec, c.endSec]), [['C1', 0, 1.5], ['C2', 1.5, 3]]);
  const bad = path.join(dir, 'cuts-detail-bad.json');
  fs.writeFileSync(bad, JSON.stringify({ detail: [{ cut: 'C1', t: 0 }, { cut: 'C2', dur: 1 }] }));
  assert.throws(() => readCutTableCuts(bad, 3), /detail\[1\]의 시작 시각이 없거나 숫자가 아니다/);
  const motion = { schema: 'synk-motion-color-gate/v1', videoSha256: COLOR_SHA, durationSec: 3, hasAudio: true, cuts: [], summary: { pass: true, focusWindows: [] } };
  const r = await runNativeWatch({ video: colorCut, motionColor: motion, cutTable: f, dryRun: true });
  assert.match(r.request.prompt, /컷: C1 0\.00–1\.50초, C2 1\.50–3\.00초/);
});

test('회귀시험은 기존 필드를 그대로 두고 perCategory 범주별 recall을 더한다', async () => {
  const r = await runRegressionBenchmark({ manifestPath, analyzeImpl: stubAnalyze, watchImpl: watcher(new Set(['d1'])) });
  assert.deepEqual([r.TP, r.FN, r.FP, r.TN, r.totalDefect, r.totalNormal, r.adopted], [1, 2, 0, 2, 3, 2, false]);
  assert.ok(Array.isArray(r.cases) && r.cases.length === 5 && 'recall' in r && 'fpr' in r && r.thresholds);
  assert.deepEqual(Object.keys(r.perCategory).sort(), [...CATEGORIES].sort());
  assert.deepEqual(r.perCategory.walk_direction, { TP: 1, FN: 0, total: 1, recall: 1 });
  assert.deepEqual(r.perCategory.av_sync, { TP: 0, FN: 1, total: 1, recall: 0 });
  assert.deepEqual(r.perCategory.freeze_morph, { TP: 0, FN: 0, total: 0, recall: null });
  assert.deepEqual(r.perCategory.color_jump, { TP: 0, FN: 0, total: 0, recall: null }, 'expectedCategory 없는 d3는 범주 집계에 넣지 않는다');
  const alias = await runRegressionBenchmark({
    manifest: { cases: [{ id: 'd1', video: 'd1.mp4', expectedDefect: true, expectedCategory: 'flicker' }, { id: 'n1', video: 'n1.mp4', expectedDefect: false }] },
    baseDir: benchDir, analyzeImpl: stubAnalyze,
    watchImpl: () => ({ findings: [{ startSec: 0.5, endSec: 0.6, category: 'color_jump', severity: 'P1', observedEvidence: '한 프레임 번쩍임' }] }),
  });
  assert.deepEqual(alias.perCategory.color_jump, { TP: 1, FN: 0, total: 1, recall: 1 }, '별칭 범주는 정식 범주로 센다');
});

// ── GD3 · GD4 · GD5(12-08 GPT 6.2 교차 검수) ──
test('GD4 — 영상 해시(videoSha256)가 없거나 64자리 hex가 아닌 --모션색 결과는 파일 · 객체 모두 거부하고 --집중만도 시청 없이 통과시키지 않는다', async () => {
  const base = { schema: 'synk-motion-color-gate/v1', durationSec: 3, hasAudio: true, cuts: [], summary: { pass: true, focusWindows: [] } };
  let calls = 0;
  const w = () => { calls++; return { findings: [] }; };
  for (const [name, motion] of [['none', base], ['short', { ...base, videoSha256: 'abc' }], ['nonhex', { ...base, videoSha256: 'z'.repeat(64) }], ['number', { ...base, videoSha256: 1 }]]) {
    await assert.rejects(runNativeWatch({ video: colorCut, motionColor: motion, focusOnly: true, watchImpl: w }),
      /--모션색 결과에 영상 해시\(videoSha256\)가 없어 현재 영상의 계측인지 확인할 수 없다 — 다시 계측한 뒤 직시청한다/, name);
    const f = path.join(dir, `gd4-${name}.json`);
    fs.writeFileSync(f, JSON.stringify(motion));
    await assert.rejects(runNativeWatch({ video: colorCut, motionColor: f, focusOnly: true, watchImpl: w }), /영상 해시\(videoSha256\)가 없어/, name);
    const out = path.join(dir, `gd4-out-${name}`);
    assert.equal(await main([colorCut, '--모션색', f, '--집중만', '--밖', out], { stdout: () => {}, watchImpl: w }).catch(() => 2), 2, name);
    assert.ok(!fs.existsSync(path.join(out, '직시청_결과.json')), `${name}: 통과 결과를 쓰지 않는다`);
  }
  assert.equal(calls, 0);
  // 대문자 hex라도 같은 해시면 받는다
  const ok = await runNativeWatch({ video: colorCut, motionColor: { ...base, videoSha256: COLOR_SHA.toUpperCase() }, focusOnly: true, watchImpl: w });
  assert.equal(ok.watched, false);
});

test('GD3 — 시청 도중 · 계측 도중 영상 파일이 바뀌면 바뀐 해시로 watched: true를 쓰지 않고 멈춘다', async () => {
  const other = path.join(dir, 'gd3-other.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', 'color=c=0x00FF00:s=320x180:d=3:r=24', '-c:v', 'mpeg4', '-q:v', '2', other], { stdio: ['ignore', 'ignore', 'pipe'] });
  const fresh = (name) => { const v = path.join(dir, name); fs.copyFileSync(colorCut, v); return v; };
  const motion = { schema: 'synk-motion-color-gate/v1', videoSha256: COLOR_SHA, durationSec: 3, hasAudio: true, cuts: [], summary: { pass: true, focusWindows: [] } };
  // ① 시청자를 부르는 사이 파일이 바뀐다
  const v1 = fresh('gd3-watch.mp4');
  const out1 = path.join(dir, 'gd3-watch-out');
  let seenSha = null;
  await assert.rejects(runNativeWatch({
    video: v1, motionColor: motion, outDir: out1,
    watchImpl: ({ videoSha256 }) => { seenSha = videoSha256; fs.copyFileSync(other, v1); return { findings: [] }; },
  }), /직시청 도중 원본 영상 파일이 바뀌었다/);
  assert.equal(seenSha, COLOR_SHA, '시청자에게 봉인할 해시를 넘긴다');
  assert.ok(!fs.existsSync(path.join(out1, '직시청_결과.json')), '바뀐 영상으로 결과를 쓰지 않는다');
  // ② 선계측이 끝난 뒤(시청 전) 파일이 바뀐다
  const v2 = fresh('gd3-analyze.mp4');
  let watched = 0;
  await assert.rejects(runNativeWatch({
    video: v2, outDir: path.join(dir, 'gd3-analyze-out'),
    analyzeImpl: () => { fs.copyFileSync(other, v2); return { ...motion }; },
    watchImpl: () => { watched++; return { findings: [] }; },
  }), /직시청 도중 영상 파일이 바뀌었다/);
  // ③ 선계측 결과의 해시가 시작 해시와 다르다(계측기가 다른 바이트를 봄)
  const v3 = fresh('gd3-analyze-sha.mp4');
  await assert.rejects(runNativeWatch({ video: v3, analyzeImpl: () => ({ ...motion, videoSha256: 'b'.repeat(64) }), watchImpl: () => { watched++; return { findings: [] }; } }),
    /직시청 도중 영상 파일이 바뀌었다/);
  assert.equal(watched, 0, '계측과 다른 바이트를 시청자에게 보내지 않는다');
  // ④ 기본 시청자 — 임시방에 복사한 target.mp4의 해시가 봉인할 해시와 다르면 agy를 부르지 않는다
  let agyCalls = 0;
  const request = { model: 'gemini-4-carbon', thinking: 'high', prompt: 'p', responseSchema: RESPONSE_SCHEMA };
  await assert.rejects(defaultWatchImpl({ request, videoPath: colorCut, videoSha256: 'c'.repeat(64), 계정: 기본계정, runAgy: async () => { agyCalls++; return {}; } }),
    /직시청 도중 영상 파일이 바뀌었다/);
  assert.equal(agyCalls, 0);
  // 바뀌지 않으면 그대로 통과하고 결과의 해시는 시작 해시다
  const v4 = fresh('gd3-ok.mp4');
  const ok = await runNativeWatch({ video: v4, motionColor: motion, watchImpl: () => ({ findings: [] }) });
  assert.deepEqual([ok.watched, ok.videoSha256], [true, COLOR_SHA]);
});

test('GD5 — readCutTableCuts는 detail 행의 양수 dur를 보존해 endSec = startSec + dur(영상 길이로 자름)이고, dur가 없을 때만 다음 컷 시작으로 채운다', () => {
  const f = path.join(dir, 'gd5-detail.json');
  fs.writeFileSync(f, JSON.stringify({ detail: [{ cut: 'C1', t: 0, dur: 1.0 }, { cut: 'C2', t: 1.5, dur: 5 }, { cut: 'C3', t: 2.5 }, { cut: 'C4', t: 2.8, dur: 0 }] }));
  assert.deepEqual(readCutTableCuts(f, 3).map((c) => [c.id, c.startSec, c.endSec]), [['C1', 0, 1], ['C2', 1.5, 3], ['C3', 2.5, 2.8], ['C4', 2.8, 3]]);
  assert.deepEqual(readCutTableCuts(f).map((c) => [c.id, c.endSec]), [['C1', 1], ['C2', 6.5], ['C3', 2.8], ['C4', 2.8]], '영상 길이를 모르면 dur 그대로');
  const s = path.join(dir, 'gd5-seq.json');
  fs.writeFileSync(s, JSON.stringify({ seq: [['s1', 0], ['s2', 1.5]] }));
  assert.deepEqual(readCutTableCuts(s, 3).map((c) => [c.id, c.endSec]), [['s1', 1.5], ['s2', 3]], 'seq는 예전처럼 다음 컷 시작');
});

// ── GA10(12-08 GPT 6.2 r2): A→B→A 교체 — 해시 · 계측 · 시청이 모두 불변 스냅샷 한 벌을 본다 ──
test('GA10 — 계측 · 시청 도중 원본이 A→B→A로 바뀌어도 계측 · 시청 · 해시는 같은 스냅샷 바이트이고, 결과 직전 원본이 바뀌어 있으면 결과를 쓰지 않는다', async () => {
  const other = path.join(dir, 'ga10-other.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', 'color=c=0x00FF00:s=320x180:d=3:r=24', '-c:v', 'mpeg4', '-q:v', '2', other], { stdio: ['ignore', 'ignore', 'pipe'] });
  const v = path.join(dir, 'ga10.mp4');
  fs.copyFileSync(colorCut, v);
  const motion = { schema: 'synk-motion-color-gate/v1', videoSha256: COLOR_SHA, durationSec: 3, hasAudio: true, cuts: [], summary: { pass: true, focusWindows: [] } };
  const seen = {};
  const out = path.join(dir, 'ga10-out');
  // A → B → A: 계측기 · 시청자가 불리는 동안 원본을 B로 바꿨다가 A로 되돌린다
  const r = await runNativeWatch({
    video: v, outDir: out,
    analyzeImpl: (p) => {
      fs.copyFileSync(other, v);
      seen.analyze = { path: p, sha: sha256File(p) };
      fs.copyFileSync(colorCut, v);
      return { ...motion };
    },
    watchImpl: ({ videoPath, videoSha256 }) => {
      fs.copyFileSync(other, v);
      seen.watch = { path: videoPath, sha: sha256File(videoPath), sealed: videoSha256 };
      fs.copyFileSync(colorCut, v);
      return { findings: [] };
    },
  });
  assert.equal(seen.analyze.path, seen.watch.path, '계측 · 시청이 같은 스냅샷 경로');
  assert.notEqual(path.resolve(seen.watch.path), path.resolve(v), '원본을 넘기지 않는다');
  assert.match(path.basename(path.dirname(seen.watch.path)), /^synk-watch-snap-/);
  assert.deepEqual([seen.analyze.sha, seen.watch.sha, seen.watch.sealed, r.videoSha256], [COLOR_SHA, COLOR_SHA, COLOR_SHA, COLOR_SHA], '계측 · 시청 · 해시가 같은 바이트');
  assert.equal(r.video, 'ga10.mp4');
  assert.ok(!fs.existsSync(path.dirname(seen.watch.path)), '스냅샷 임시 폴더는 지워진다');
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, '직시청_결과.json'), 'utf8')).videoSha256, COLOR_SHA);
  // 시청 뒤 B로 남겨 두면(A→B) 결과 직전 최종 확인에서 멈추고 결과를 쓰지 않는다 · 스냅샷도 지운다
  const v2 = path.join(dir, 'ga10-b.mp4');
  fs.copyFileSync(colorCut, v2);
  const out2 = path.join(dir, 'ga10-b-out');
  let snap;
  await assert.rejects(runNativeWatch({
    video: v2, motionColor: motion, outDir: out2,
    watchImpl: ({ videoPath }) => { snap = videoPath; fs.copyFileSync(other, v2); return { findings: [] }; },
  }), /직시청 도중 원본 영상 파일이 바뀌었다/);
  assert.ok(!fs.existsSync(path.join(out2, '직시청_결과.json')), '결과를 쓰지 않는다');
  assert.ok(!fs.existsSync(path.dirname(snap)), '실패해도 스냅샷 임시 폴더는 지워진다');
});


const crossModels = ['gemini-4-carbon', 'gpt-6.3-astra'];
const measured = { durationSec: 3, summary: { focusWindows: [] }, videoSha256: COLOR_SHA };
const issue = { startSec: 0.1, endSec: 1, cutId: 'C1', severity: 'P2', category: 'freeze_morph', observedEvidence: '손이 굳는다' };

test('아스트라 단독 라우팅, 프롬프트 익명화와 해시, 계정 막힘과 무주입 차단', async () => {
  assert.equal(parseArgs(['a.mp4', '--모델', 'astra']).model, crossModels[1]);
  assert.throws(() => parseArgs(['a.mp4', '--교차', '--모델', 'astra']), /함께/);
  const opts = { ...parseArgs([colorCut, '--모델', 'gpt-6.3-astra']), motionColor: measured };
  let q;
  const r = await runNativeWatch({ ...opts, runAstra: cfg => { q = cfg; return { 결과: '받음', 답: '{"findings":[]}' }; } });
  assert.equal(r.model, crossModels[1]);
  assert.equal(r.pass, true);
  assert.equal(q.영상들[0].이름, WATCH_TARGET);
  assert.equal(q.영상들[0].sha256, COLOR_SHA);
  assert.match(q.글, /target\.mp4/);
  assert.doesNotMatch(q.글, /final\.mp4/);
  assert.equal(q.오디오필수, true);
  assert.ok(q.스키마.properties.findings.items.required.includes('cutId'));
  assert.ok(!RESPONSE_SCHEMA.properties.findings.items.required.includes('cutId'));
  await assert.rejects(runNativeWatch(opts), /시험/);
  await assert.rejects(runNativeWatch({ ...opts, runAstra: () => ({ 결과: '막힘', 꼴: '계정 없음' }) }), /계정 없음/);
});

test('아스트라 직시청은 음성 스트림이 있으면 프레임만 본 답을 거부하고 무음이면 받는다', async () => {
  const run = hasAudio => runNativeWatch({
    video: colorCut, model: crossModels[1], motionColor: { ...measured, hasAudio },
    runAstra: cfg => 아스트라영상묻기({
      ...cfg, 실행기: () => ({ events: watch(WATCH_TARGET, ['frames']), 답: '{"findings":[]}' }),
    }),
  });
  await assert.rejects(run(true), /미시청/);
  assert.equal((await run(false)).watched, true);
});

test('교차 드라이런과 집중만에서 실제 시청 생략', async () => {
  const opts = { ...parseArgs([colorCut, '--교차']), motionColor: measured, watchImpl: () => assert.fail('시청자 호출') };
  const { request } = await runNativeWatch({ ...opts, dryRun: true });
  assert.deepEqual(request.crossModels, crossModels);
  assert.equal(request.model, crossModels.join('+'));
  const skipped = await runNativeWatch({ ...opts, focusOnly: true });
  assert.deepEqual([skipped.watched, skipped.pass], [false, true]);
});

test('교차는 한 번 계측한 사본을 병렬 시청하고 0.5초 중복만 합쳐 관문 대조의 W 지문 판정까지 잇는다', async () => {
  const outDir = path.join(dir, '검수', '마감_교차');
  const seen = [];
  let count = 0, snapshot;
  const r = await runNativeWatch({ video: colorCut, crossWatch: true, outDir,
    analyzeImpl: p => { count++; snapshot = p; return measured; },
    watchImpl: async ({ request, videoPath }) => {
      seen.push(request.model);
      assert.equal(videoPath, snapshot);
      await Promise.resolve();
      assert.equal(seen.length, 2);
      return { findings: request.model === crossModels[0] ? [issue] : [
        { ...issue, startSec: 1.5, endSec: 1.8, severity: 'P0', observedEvidence: '손가락이 합쳐진다' },
        { ...issue, startSec: 1.6, endSec: 1.9, cutId: 'C2' }, { ...issue, category: 'av_sync' },
        { ...issue, startSec: 2.31, endSec: 2.4 },
      ] };
    },
  });
  assert.equal(count, 1);
  assert.deepEqual(seen, crossModels);
  assert.equal(r.model, crossModels.join('+'));
  assert.equal(r.watched, true);
  assert.equal(r.pass, false);
  assert.deepEqual(r.perModel[crossModels[0]].findings, [issue]);
  assert.equal(r.perModel[crossModels[1]].findings.length, 4);
  assert.equal(r.findings.length, 4);
  assert.deepEqual(r.findings[0], { ...issue, endSec: 1.8, severity: 'P0', observedEvidence: '손이 굳는다\n손가락이 합쳐진다' });
  const { default: gate } = await import('../tools/영상관문대조.js');
  const file = path.join(outDir, '결과.json');
  fs.writeFileSync(file, JSON.stringify({ 관문: '마감', 최종: colorCut, 지적: [], 다시결과: [] }));
  const tag = 'W1@' + gate.직시청지문(r.findings[0]).slice(0, 8);
  assert.equal(gate.직시청적기(file, [tag + '=기각:원본 대조'])[0].번호, 'W1');
});

test('교차 한쪽이 예외, 형식 오류 또는 처방뿐인 무효 답을 내면 무결함이 될 수 없다', async () => {
  const opts = { video: colorCut, crossWatch: true, motionColor: measured, carbonWatchImpl: () => ({ findings: [] }) };
  for (const astraWatchImpl of [() => { throw new Error('막힘'); }, () => '오류', () => ({ findings: [{ ...issue, observedEvidence: '고쳐야 한다' }] })]) {
    await assert.rejects(runNativeWatch({ ...opts, astraWatchImpl }), /막힘|무효/);
  }
  assert.equal((await runNativeWatch({ ...opts, astraWatchImpl: () => ({ findings: [] }) })).pass, true);
});
