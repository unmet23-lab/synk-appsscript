// AI 영상 직결 AE 마감 · 32bpc 선형 · OpenEXR 패스 · MFR · BT.709 납품 프로파일 · 어도비 점검 시험. AE 없이 ffmpeg만으로 돈다.
//   node --test tests/vfx_ai직결.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  loadContext, buildJsx, buildJsxData, validateJsx, aerenderArgs, parseArgs, parseMfrPercent, sampleAiDirectPlan, samplePlan,
  isAiDirectPlan, cutSheetRows, buildPreviewArgs, renderPreview, VfxError, OPTICAL_FLOW_WARNING, REQUIRED_JSX, PASS_FILE_RE,
  stripComments, probeVideoDuration,
} from '../tools/vfx/에펙_조립.mjs';
import {
  encodeDeliveryMp4, buildEncodeArgs, targetSizeFor, runFinishingRail, parseRailArgs, PROFILES, COLOR_SPEC, MANIFEST_NAME, AB_SHEET_NAME, FRAMEIO_CHECKLIST, isBt709Probe,
  probeMedia, buildDeliveryManifest, frameIoChecklistFor, hdrWideGamutTags, displaySize, streamRotation, parseSar,
} from '../tools/vfx/마감레일.mjs';
import {
  detectAdobeApps, checkAePrefs, checkCacheAndSettings, colorRoundTrip, runAdobeCheck, countLineEndings, parseAePrefs, meanLumaY, BT709_GREEN_Y, CHECK_FILE,
  parseCheckArgs, COLOR_STEP_TIMEOUT_MS,
} from '../tools/vfx/어도비점검.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSEMBLE_CLI = path.join(HERE, '..', 'tools', 'vfx', '에펙_조립.mjs');
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `synk-aid-${name}-`));
const ff = (args) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-y', '-nostdin', '-loglevel', 'error', ...args], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
};
const probeV = (file) => {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,profile,pix_fmt,width,height,codec_tag_string,color_space,color_primaries,color_transfer,color_range', '-of', 'json', file], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout).streams[0];
};
const hasAudioStream = (file) => {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', file], { encoding: 'utf8', windowsHide: true });
  return r.status === 0 && r.stdout.trim().length > 0;
};
const PERSONAL = [/[A-Za-z]:\\\\?Users\\\\?/i, /[A-Za-z]:\/Users\//i, /\/home\//];
const assertNoPersonalPath = (text) => {
  for (const re of PERSONAL) assert.ok(!re.test(text), `개인 경로가 남음(${re}): ${text.slice(0, 300)}`);
  const home = os.homedir();
  assert.ok(!text.includes(home) && !text.includes(home.replace(/\\/g, '/')) && !text.includes(JSON.stringify(home).slice(1, -1)), '홈 폴더 경로가 남음');
};
/** 현재 환경의 ffprobe가 ProRes .mov에 color_range='tv'를 보고하는지 1프레임으로 실측한다(FFmpeg 7+ true, Ubuntu 24.04 FFmpeg 6.1 false). */
const PRORES_REPORTS_RANGE = (() => {
  const dir = tmp('prores-cap');
  try {
    const f = path.join(dir, 'p.mov');
    ff(['-f', 'lavfi', '-i', 'color=c=0x00FF00:s=32x32:r=24:d=0.05', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709', '-pix_fmt', 'yuv422p10le', '-c:v', 'prores_ks', '-profile:v', '3', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart+write_colr', f]);
    return probeV(f).color_range === 'tv';
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})();
const assertBt709 = (v, label) => {
  assert.equal(v.color_space, 'bt709', `${label} color_space`);
  assert.equal(v.color_primaries, 'bt709', `${label} color_primaries`);
  assert.equal(v.color_transfer, 'bt709', `${label} color_transfer`);
  if (v.codec_name === 'prores' && !PRORES_REPORTS_RANGE) {
    assert.ok(v.color_range === 'tv' || v.color_range === undefined || v.color_range === 'unknown', `${label} color_range: ${v.color_range}`);
  } else {
    assert.equal(v.color_range, 'tv', `${label} color_range`);
  }
};

// ── 작은 PNG 작성기(8비트 RGBA) ──
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, pixel) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const px = pixel(x, y); for (let c = 0; c < 4; c++) raw[y * (w * 4 + 1) + 1 + x * 4 + c] = px[c]; }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** AI 컷 영상(H.264, 색 태그 없음). */
function makeClip(file, { W = 64, H = 112, d = 1, src = 'testsrc2' } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  ff(['-f', 'lavfi', '-i', `${src}=s=${W}x${H}:r=24:d=${d}`, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', file]);
  return file;
}
/** 색 태그 없는 ProRes 마스터(AE aerender 출력 대역). */
function makeMaster(file, { W = 64, H = 112, d = 1, audio = false } = {}) {
  ff(['-f', 'lavfi', '-i', `testsrc2=s=${W}x${H}:r=24:d=${d}`, ...(audio ? ['-f', 'lavfi', '-i', `sine=frequency=330:duration=${d}`] : []),
    '-c:v', 'prores_ks', '-profile:v', '1', ...(audio ? ['-c:a', 'pcm_s16le', '-shortest'] : []), '-metadata', 'comment=C:/Users/someone/private', file]);
  return file;
}
function makeWav(file, d = 1.5) { ff(['-f', 'lavfi', '-i', `sine=frequency=440:duration=${d}`, '-c:a', 'pcm_s16le', file]); return file; }

/** AI 직결 작업 폴더: 컷 두 개(영상) + 그림 컷 하나 + 룩 프리셋 · 참고 오디오 · 템플릿 .aep · 그레인 오버레이. */
function makeAiProject(dir, mutate = (p) => p) {
  makeClip(path.join(dir, 'clips', 'C1.mp4'), { d: 1 });
  makeClip(path.join(dir, 'clips', 'C2.mp4'), { d: 1, src: 'testsrc' });
  fs.writeFileSync(path.join(dir, 'clips', 'C3.png'), png(64, 112, (x, y) => [(x * 4) & 255, (y * 2) & 255, 90, 255]));
  fs.writeFileSync(path.join(dir, 'look.ffx'), 'RIFX fake ffx preset');
  fs.writeFileSync(path.join(dir, 'master_template.aep'), 'RIFX fake aep');
  makeWav(path.join(dir, 'guide.wav'), 1);
  makeWav(path.join(dir, 'final_mix.wav'), 3);
  makeClip(path.join(dir, 'grain.mp4'), { d: 1, src: 'testsrc' });
  const plan = {
    version: 1, mode: 'ai-direct', title: 'AI 직결 시험',
    comp: { name: 'AI_PULSE', width: 64, height: 112, fps: 24 },
    clips: [
      { id: 'C1', file: 'clips/C1.mp4' },
      { id: 'C2', file: 'clips/C2.mp4', inSec: 0.25 },
      { id: 'C3', file: 'clips/C3.png', durationSec: 0.5 },
    ],
    lookPresetFfx: 'look.ffx',
    referenceAudio: 'guide.wav',
    finalAudio: 'final_mix.wav',
    look: {
      exposure: { enabled: true, stops: 0.2 },
      halation: { enabled: true, threshold: 70, radius: 20, intensity: 0.5 },
      grain: { enabled: true, intensity: 0.3, size: 1.2, grainOverlayFile: 'grain.mp4' },
    },
    effects: { glow: { enabled: true }, vignette: { enabled: true, amount: 0.3 }, motionBlur: { enabled: false } },
    output: { file: 'AI_PULSE.mov', renderSettingsTemplate: 'Best Settings', outputModuleTemplate: 'High Quality' },
  };
  const planPath = path.join(dir, 'ai_계획.json');
  fs.writeFileSync(planPath, JSON.stringify(mutate(plan) || plan));
  return planPath;
}

// ───────────────────────────── 1) AI 직결 계획 · JSX ─────────────────────────────
test('AI 직결: 패스 없이 계획을 검증하고 32bpc · Rec.709 선형 · applyPreset · 가이드 음소거 참고 오디오가 든 JSX를 만든다', () => {
  const dir = tmp('plan');
  const planPath = makeAiProject(dir);
  const ctx = loadContext({ planPath, outDir: path.join(dir, 'out') });
  assert.equal(ctx.mode, 'ai-direct');
  assert.equal(ctx.passDir, null);
  assert.deepEqual([ctx.comp.bitsPerChannel, ctx.comp.workingSpace, ctx.comp.linearizeWorkingSpace], [32, 'Rec.709 Gamma 2.4', true]);
  assert.deepEqual(ctx.clips.map((c) => [c.id, c.startSec, c.lenSec, c.isImage]), [['C1', 0, 1, false], ['C2', 1, 0.75, false], ['C3', 1.75, 0.5, true]], '영상 길이는 ffprobe로, 그림은 durationSec로');
  assert.equal(ctx.comp.duration, 2.25);
  assert.equal(ctx.comp.frameCount, 54);

  const jsx = buildJsx(ctx);
  const v = validateJsx(jsx, { mode: 'ai-direct' });
  assert.equal(v.ok, true, v.errors.join('\n'));
  assert.ok(v.checks.includes('AI 직결 DATA'));
  for (const needle of [
    'proj.bitsPerChannel = C.bitsPerChannel', 'proj.workingSpace = C.workingSpace', 'proj.linearizeWorkingSpace = !!C.linearizeWorkingSpace',
    'look.applyPreset(ffx)', 'ra.guideLayer = true', 'ra.audioEnabled = false', 'cl.audioEnabled = false',
    '"ADBE Exposure2"', '"ADBE Glo2"', 'BlendingMode.OVERLAY', 'look.adjustmentLayer = true', 'app.newProject()',
    // 12-07 GD3: 32bpc 컴프는 16bpc 효과 ADBE Add Grain(하이라이트 클리핑) 대신 32bpc 안전한 ADBE Noise2를 먼저 쓰고, 8/16bpc만 Add Grain 먼저
    'var grainOrder = C.bitsPerChannel === 32 ? ["ADBE Noise2", "ADBE Add Grain"] : ["ADBE Add Grain", "ADBE Noise2"];', 'addEffect(gr, grainOrder)',
    // 12-07 GD2: 템플릿 재생 헤드 위치와 무관하게 편집 레이어를 0초부터 놓는다
    'var editLayer = main.layers.add(edit);\n  editLayer.startTime = 0;',
  ]) assert.ok(jsx.includes(needle), `없음: ${needle}`);
  assert.ok(!jsx.includes('addEffect(gr, ["ADBE Add Grain", "ADBE Noise2"])'), '32bpc에서도 Add Grain을 먼저 거는 예전 고정 순서는 없다');
  const aiBody = jsx.slice(jsx.indexOf('var C = DATA.comp, E = DATA.effects, L = DATA.look'));
  assert.ok(!/addCamera\(|importFootage\([^)]*, true,|cPos\.setValuesAtTimes/.test(aiBody), 'AI 직결 본문은 시퀀스 임포트 · 카메라 단계를 쓰지 않는다');
  assert.ok(jsx.indexOf('proj.bitsPerChannel = C.bitsPerChannel') < jsx.indexOf('proj.workingSpace = C.workingSpace'), '색 깊이 다음에 작업공간');
  // 그레인은 비네팅보다 뒤(위)에 놓이고, 기본은 엔드카드보다 먼저 추가되어 엔드카드 아래에 깔린다(overEndcard: true일 때만 엔드카드 위)
  const grainDefault = jsx.indexOf('if (L.grain && L.grain.overEndcard !== true) { addGrainLook(); }');
  const grainOver = jsx.indexOf('if (L.grain && L.grain.overEndcard === true) { addGrainLook();');
  assert.ok(jsx.indexOf('"LOOK_그레인"') > jsx.indexOf('"비네팅"') && grainDefault > jsx.indexOf('"비네팅"'));
  assert.ok(grainDefault > 0 && grainDefault < jsx.indexOf('ENDCARD_벡터') && grainOver > jsx.indexOf('"ENDCARD_부제"'));
  assert.equal(jsx.split('"LOOK_그레인"').length - 1, 1, '그레인 블록은 한 번만 쓴다');
  assert.equal(d0(v).look.grain.overEndcard, false, 'overEndcard 기본값 false');
  // 룩 스택 화질 보정(AE 2027 한국어 실전 렌더 육안 검수): 로케일 불변 matchName · 그레인 최종 출력 · 폴백 단색 노이즈
  for (const needle of [
    'setParam(expo, ["ADBE Exposure2-0003", "Exposure", "노출"]',
    'setParam(hg, ["ADBE Glo2-0007", "Glow Colors", "광선 색상"], 2,',
    'setParam(hg, ["ADBE Glo2-0012", "Color A", "색상 A"]',
    'setParam(hg, ["ADBE Glo2-0013", "Color B", "색상 B"]',
    'setParam(gfx, ["ADBE Add Grain-0001", "Viewing Mode", "보기 모드"], 2,',
    'setParam(gfx, ["ADBE Noise2-0001", "Amount of Noise", "노이즈 양"], Math.min(25, L.grain.intensity * 3),',
    'setParam(gfx, ["ADBE Noise2-0002", "Use Color Noise", "노이즈 유형"], 0,',
  ]) assert.ok(jsx.includes(needle), `없음: ${needle}`);
  const grainIf = jsx.indexOf('if (gfx.matchName === "ADBE Add Grain") {');
  assert.ok(grainIf > 0 && jsx.indexOf('"ADBE Add Grain-0001"', grainIf) < jsx.indexOf('["Intensity", "강도"]', grainIf), '보기 모드를 강도 · 크기보다 먼저 최종 출력으로');
  assert.ok(jsx.indexOf('"ADBE Noise2-0002"') > jsx.indexOf('} else {', grainIf), '단색 노이즈는 Noise2 폴백 분기 안');

  const d = v.data;
  assert.equal(d.mode, 'ai-direct');
  assert.equal(d.comp.bitsPerChannel, 32);
  assert.ok(d.paths.lookPresetFfx.endsWith('/look.ffx'));
  assert.ok(d.paths.referenceAudio.endsWith('/guide.wav'));
  assert.ok(d.paths.grainOverlay.endsWith('/grain.mp4'));
  assert.equal(d.paths.templateAep, null);
  assert.deepEqual(d.look.exposure, { stops: 0.2 });
  {
    // halation 기본값: 32bpc 선형에서 햇빛 피부 · 벽이 붉게 날아가지 않도록 임계 90 · 반경 24 · 강도 0.18
    const p = JSON.parse(fs.readFileSync(planPath, 'utf8'));
    p.look.halation = { enabled: true };
    const p2 = path.join(dir, 'plan_halation_default.json');
    fs.writeFileSync(p2, JSON.stringify(p, null, 2));
    assert.deepEqual(loadContext({ planPath: p2, outDir: path.join(dir, 'out2') }).look.halation, { threshold: 90, radius: 24, intensity: 0.18 });
    const s = sampleAiDirectPlan().look;
    assert.deepEqual([s.exposure.stops, s.halation, s.grain.intensity, s.grain.size, s.grain.overlayOpacity], [0.05, { enabled: true, threshold: 90, radius: 24, intensity: 0.18 }, 0.4, 1, 25]);
  }
  assert.deepEqual(Object.keys(d.look).sort(), ['exposure', 'grain', 'halation']);
  assert.ok(!('finalAudio' in d.paths), '최종 오디오는 AE DATA에 싣지 않는다(FFmpeg 합본)');

  // 기본 검사(블렌더 모드)로 AI JSX를 보면 카메라 단계가 없다고 막는다 · 블렌더 JSX를 AI 모드로 보면 AI 단계가 없다고 막는다
  assert.equal(validateJsx(jsx).ok, false);
  assert.ok(validateJsx(jsx).errors.some((e) => e.includes('3D 카메라')));
  assert.ok(validateJsx(jsx.replace('ra.audioEnabled = false;', ''), { mode: 'ai-direct' }).errors.some((e) => e.includes('참고 오디오 음소거')));
  assert.ok(validateJsx(jsx.replace('var warnings = [];', 'let warnings = [];'), { mode: 'ai-direct' }).errors.some((e) => e.includes('let')), 'ES3 제약은 AI 직결에서도 그대로');
});

test('AI 직결: Optical Flow는 기본 OFF, opticalFlow: true인 컷만 PIXEL_MOTION을 켜고 경고 · 확인 목록에 남긴다', () => {
  const dir = tmp('flow');
  const off = loadContext({ planPath: makeAiProject(dir), outDir: path.join(dir, 'out') });
  const dOff = buildJsxData(off);
  assert.deepEqual(dOff.clips.map((c) => c.opticalFlow), [false, false, false], '아무것도 적지 않으면 모두 false');
  assert.deepEqual(dOff.opticalFlowCuts, []);
  assert.ok(!off.warnings.some((w) => /opticalFlow/.test(w)));

  const dir2 = tmp('flow2');
  const on = loadContext({ planPath: makeAiProject(dir2, (p) => { p.clips[1].opticalFlow = true; p.clips[0].opticalFlow = false; }), outDir: path.join(dir2, 'out') });
  assert.deepEqual(on.opticalFlowCuts, ['C2']);
  assert.ok(on.warnings.includes('opticalFlow 활성 컷(C2): AI 경계 왜곡 여부를 반드시 육안 확인하세요'));
  assert.equal(OPTICAL_FLOW_WARNING('C2'), 'opticalFlow 활성 컷(C2): AI 경계 왜곡 여부를 반드시 육안 확인하세요');
  const jsx = buildJsx(on);
  const v = validateJsx(jsx, { mode: 'ai-direct' });
  assert.equal(v.ok, true, v.errors.join('\n'));
  assert.deepEqual(v.data.clips.map((c) => c.opticalFlow), [false, true, false]);
  // PIXEL_MOTION 줄은 컷별 opticalFlow 조건 안에만 있다(프로젝트 전체 프레임 혼합을 켜지 않는다)
  assert.match(jsx, /if \(CL\.opticalFlow\) \{\s*cl\.frameBlendingType = FrameBlendingType\.PIXEL_MOTION;\s*edit\.frameBlending = true;\s*main\.frameBlending = true;/);
  assert.equal(jsx.split('FrameBlendingType.PIXEL_MOTION').length - 1, 1);
  assert.ok(!/main\.frameBlending = true/.test(jsx.replace(/if \(CL\.opticalFlow\) \{[\s\S]*?\n {4}\}/, '')), 'opticalFlow 조건 밖에서는 frameBlending을 켜지 않는다');
  // DATA와 표식이 어긋나면 정적 검사가 잡는다
  const tampered = jsx.replace('"opticalFlowCuts":["C2"]', '"opticalFlowCuts":[]');
  assert.ok(validateJsx(tampered, { mode: 'ai-direct' }).errors.some((e) => e.includes('opticalFlowCuts')));
  // opticalFlow는 true/false만
  assert.throws(() => loadContext({ planPath: makeAiProject(tmp('flow3'), (p) => { p.clips[0].opticalFlow = 'yes'; }), outDir: dir }), /opticalFlow는 true 또는 false/);
});

test('AI 직결: 템플릿 .aep · 컷표(컷 ID별 <컷>.mp4 자동 매칭) · 잘못된 계획 모아 알리기 · 샘플 계획 CLI', () => {
  const dir = tmp('sheet');
  makeAiProject(dir);
  // 실제 컷표 꼴(detail[{cut, in, out, dur}])
  const sheet = { 틀: 2, seq: [['C1', '0.00', '기', '첫 컷'], ['C2', '1.00', '승', '둘째 컷']], detail: [{ cut: 'C1', t: 0, dur: 0.5, in: 0, out: 0.5 }, { cut: 'C2', t: 0.5, dur: 0.5, in: 0.1, out: 0.6 }] };
  fs.writeFileSync(path.join(dir, '컷표.json'), JSON.stringify(sheet));
  assert.deepEqual(cutSheetRows(sheet).map((r) => r.id), ['C1', 'C2']);
  assert.deepEqual(cutSheetRows({ seq: sheet.seq }).map((r) => r.id), ['C1', 'C2']);
  const planPath = path.join(dir, 'sheet_plan.json');
  fs.writeFileSync(planPath, JSON.stringify({ version: 1, comp: { name: 'SHEET', width: 64, height: 112, fps: 24 }, cutSheet: '컷표.json', clipsDir: 'clips', opticalFlowCuts: ['C2'], templateAep: 'master_template.aep', output: { file: 'SHEET.mov' } }));
  assert.equal(isAiDirectPlan(JSON.parse(fs.readFileSync(planPath, 'utf8'))), true, 'cutSheet만 있어도 AI 직결');
  const ctx = loadContext({ planPath, outDir: path.join(dir, 'out') });
  assert.deepEqual(ctx.clips.map((c) => [c.id, path.basename(c.file), c.inSec, c.lenSec, c.opticalFlow]), [['C1', 'C1.mp4', 0, 0.5, false], ['C2', 'C2.mp4', 0.1, 0.5, true]]);
  const jsx = buildJsx(ctx);
  const v = validateJsx(jsx, { mode: 'ai-direct' });
  assert.equal(v.ok, true, v.errors.join('\n'));
  assert.ok(v.data.paths.templateAep.endsWith('/master_template.aep'));
  assert.ok(jsx.includes('app.open(tplFile)') && jsx.includes('proj.save(new File(DATA.paths.aep))'), '템플릿을 열고 출력 폴더에 새로 저장한다(원본 템플릿을 덮지 않는다)');
  assert.notEqual(v.data.paths.aep, v.data.paths.templateAep);

  // 잘못된 계획: 문제를 한꺼번에 모은다
  const bad = path.join(dir, 'bad.json');
  fs.writeFileSync(bad, JSON.stringify({ version: 1, mode: 'ai-direct', comp: { name: 'B', width: 64, height: 112, fps: 24, bitsPerChannel: 24, linearizeWorkingSpace: 'yes' }, clips: [{ id: 'X', file: 'clips/없음.mp4' }, { id: 'Y', file: 'clips/C1.gif' }], texts: [{ anchor: 'AE_Title', text: 'T' }], lookPresetFfx: 'look.cube', look: { bloom: {} }, effects: { depthBlur: { enabled: true } } }));
  try { loadContext({ planPath: bad, outDir: dir }); assert.fail('통과하면 안 됨'); }
  catch (e) {
    assert.ok(e instanceof VfxError);
    const msg = e.problems.join('\n');
    for (const want of ['bitsPerChannel은 8 · 16 · 32', 'linearizeWorkingSpace는 true 또는 false', '컷 X 파일이 없습니다', '.mp4 · .mov · .mkv · .webm · .png · .jpg', 'texts를 쓸 수 없습니다', 'lookPresetFfx 확장자는 .ffx', '모르는 look "bloom"', 'depth 패스가 없어 depthBlur']) assert.ok(msg.includes(want), `빠짐: ${want}\n${msg}`);
  }
  // --모드 ai직결을 주면 패스 없이 바로 AI 직결로 읽고, 블렌더 계획을 강제로 넣으면 clips가 없다고 말한다
  assert.throws(() => loadContext({ planPath: path.join(dir, 'x.json'), outDir: dir, mode: '모름' }), /모르는 모드/);
  const blenderPlan = path.join(dir, 'blender.json');
  fs.writeFileSync(blenderPlan, JSON.stringify(samplePlan()));
  assert.throws(() => loadContext({ planPath: blenderPlan, outDir: dir, mode: 'ai직결' }), /clips 배열 또는 cutSheet/);

  // 샘플 계획 CLI(--샘플계획 --모드 ai직결)와 드라이런 조립(AE 없음 · JSON 보고)
  const sample = path.join(dir, 'sample_ai.json');
  const r = spawnSync(process.execPath, [ASSEMBLE_CLI, '--샘플계획', sample, '--모드', 'ai직결', '--json'], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  const sp = JSON.parse(fs.readFileSync(sample, 'utf8'));
  assert.deepEqual(sp, JSON.parse(JSON.stringify(sampleAiDirectPlan())));
  assert.equal(sp.mode, 'ai-direct');
  assert.ok(sp.clips.every((c) => c.opticalFlow !== true), '샘플도 Optical Flow는 끈다');
  const noAe = tmp('noae');
  const dry = spawnSync(process.execPath, [ASSEMBLE_CLI, '--계획', makeAiProject(tmp('cli')), '--밖', path.join(dir, 'cli_out'), '--모드', 'ai직결', '--드라이런', '--프리뷰없음', '--json'], { encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_AE_ROOT: noAe, SYNK_AE_DIR: '' } });
  assert.equal(dry.status, 0, dry.stderr || dry.stdout);
  const rep = JSON.parse(dry.stdout);
  assert.equal(rep.mode, 'ai-direct');
  assert.equal(rep.comp.bitsPerChannel, 32);
  assert.equal(validateJsx(fs.readFileSync(path.join(dir, 'cli_out', '조립.jsx'), 'utf8'), { mode: 'ai-direct' }).ok, true);
});

test('AI 직결: AE가 없으면 ffmpeg 대체 프리뷰가 컷을 이어 붙여 컴프 길이만큼 나온다', async () => {
  const dir = tmp('preview');
  const ctx = loadContext({ planPath: makeAiProject(dir), outDir: path.join(dir, 'out') });
  fs.mkdirSync(ctx.outDir, { recursive: true });
  const p = await renderPreview(ctx, { ffmpeg: 'ffmpeg' });
  const v = probeV(p.file);
  assert.deepEqual([v.width, v.height], [64, 112]);
  const dur = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p.file], { encoding: 'utf8' }).stdout);
  assert.ok(Math.abs(dur - 2.25) < 0.1, `프리뷰 길이 ${dur}`);
  assert.equal(hasAudioStream(p.file), false, '프리뷰에도 오디오를 섞지 않는다');
});

// ───────────────────────────── 2) 블렌더 OpenEXR 패스 ─────────────────────────────
function makeExrPass(dir, { frames = 3, W = 64, H = 112, ext = 'exr', bitDepth = 32 } = {}) {
  const passes = {};
  for (const name of ['beauty', 'depth', 'mask']) {
    fs.mkdirSync(path.join(dir, name), { recursive: true });
    const files = [];
    if (ext === 'exr') {
      ff(['-f', 'lavfi', '-i', `${name === 'beauty' ? 'testsrc2' : 'gradients'}=s=${W}x${H}:r=24`, '-frames:v', String(frames), '-start_number', '1', '-vf', 'format=gbrpf32le', '-c:v', 'exr', path.join(dir, name, 'frame_%04d.exr')]);
      for (let f = 1; f <= frames; f++) files.push(`${name}/frame_${String(f).padStart(4, '0')}.exr`);
    } else {
      for (let f = 1; f <= frames; f++) {
        const rel = `${name}/frame_${String(f).padStart(4, '0')}.png`;
        fs.writeFileSync(path.join(dir, rel), png(W, H, (x) => [x * 3 & 255, 100, 50, 255]));
        files.push(rel);
      }
    }
    passes[name] = { dir: name, files, bitDepth };
  }
  const camFrames = Array.from({ length: frames }, (_, i) => ({ frame: i + 1, timeSec: i / 24, aePosition: [W / 2, H / 2, -500 - i], aeOrientation: [0, 0, 0], aeZoomPx: 200 }));
  fs.writeFileSync(path.join(dir, 'camera.json'), JSON.stringify({ version: 1, fps: 24, width: W, height: H, frameStart: 1, frameEnd: frames, frames: camFrames, anchors: [{ name: 'AE_Title', aePos: [W / 2, H / 2, 0] }, { name: 'AE_Logo', aePos: [W / 2, H / 2, 0] }] }));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ version: 1, width: W, height: H, fps: 24, frameStart: 1, frameEnd: frames, frameCount: frames, passes, camera: 'camera.json' }));
}
const blenderPlan = (dir, mutate = (p) => p) => {
  const p = samplePlan(); p.texts = [];
  const planPath = path.join(dir, 'vfx_계획.json');
  fs.writeFileSync(planPath, JSON.stringify(mutate(p) || p));
  return planPath;
};

test('블렌더 OpenEXR: frame_####.exr 패스를 읽고 32bpc · 선형 작업공간을 켜며 depth · mask는 AlphaMode.IGNORE로 색변환에서 뺀다', async () => {
  assert.ok(PASS_FILE_RE.test('frame_0001.exr') && PASS_FILE_RE.test('FRAME_0012.PNG') && !PASS_FILE_RE.test('frame_01.exr') && !PASS_FILE_RE.test('frame_0001.tif'));
  const dir = tmp('exr');
  makeExrPass(path.join(dir, 'pass'));
  const ctx = loadContext({ planPath: blenderPlan(dir), passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') });
  assert.equal(ctx.mode, 'blender');
  assert.equal(ctx.passFiles.beauty.ext, 'exr');
  assert.ok(ctx.passFiles.depth.pattern.endsWith(`frame_%04d.exr`));
  assert.deepEqual([ctx.comp.bitsPerChannel, ctx.comp.workingSpace, ctx.comp.linearizeWorkingSpace], [32, 'Rec.709 Gamma 2.4', true]);
  assert.ok(ctx.warnings.some((w) => w.includes('depth EXR은 데이터 패스라 색변환에서 제외')));
  assert.ok(ctx.warnings.some((w) => w.includes('mask EXR은 데이터 패스라 색변환에서 제외')));
  const jsx = buildJsx(ctx);
  const v = validateJsx(jsx);
  assert.equal(v.ok, true, v.errors.join('\n'));
  assert.deepEqual(v.data.passExt, { beauty: 'exr', depth: 'exr', mask: 'exr' });
  assert.ok(v.data.paths.beauty.endsWith('/beauty/frame_0001.exr'));
  for (const needle of ['importFootage(DATA.paths.depth, "depth", true, AlphaMode.IGNORE)', 'importFootage(DATA.paths.mask, "mask", true, AlphaMode.IGNORE)', '데이터 패스 depth(EXR): 색변환 제외', 'AlphaMode.PREMULTIPLIED', 'proj.linearizeWorkingSpace = !!C.linearizeWorkingSpace']) assert.ok(jsx.includes(needle), `없음: ${needle}`);
  // 대체 프리뷰도 EXR을 sRGB로 펴서 실제로 렌더된다.
  // 12-07 GD6: 8비트로 먼저 줄인 뒤 감마를 먹이지 않고 16비트(gbrap16le)에서 LUT를 먹인다(어두운 계조 보존)
  const { args } = buildPreviewArgs(ctx, { fontFile: 'x.ttf', workDir: dir });
  const pvGraph = args[args.indexOf('-filter_complex') + 1];
  assert.match(pvGraph, /\[1:v\]format=gbrap16le,lutrgb=r='65535\*pow\(val\/65535,0\.4545\)'/);
  assert.ok(!/\[1:v\]format=gbrap,lutrgb/.test(pvGraph), '8비트 양자화 뒤 LUT 금지');
  fs.mkdirSync(ctx.outDir, { recursive: true });
  const pv = await renderPreview(ctx, { ffmpeg: 'ffmpeg' });
  assert.deepEqual([probeV(pv.file).width, probeV(pv.file).height], [64, 112]);

  // PNG는 예전 그대로: 8비트면 8, 16비트면 16, 작업공간 칸을 만들지 않는다
  const p8 = tmp('png8'); makeExrPass(path.join(p8, 'pass'), { ext: 'png', bitDepth: 8 });
  const c8 = loadContext({ planPath: blenderPlan(p8), passDir: path.join(p8, 'pass'), outDir: path.join(p8, 'out') });
  assert.equal(c8.comp.bitsPerChannel, 8);
  assert.ok(!('workingSpace' in c8.comp) && !('linearizeWorkingSpace' in c8.comp));
  assert.deepEqual(buildJsxData(c8).passExt, { beauty: 'png', depth: 'png', mask: 'png' });
  const p16 = tmp('png16'); makeExrPass(path.join(p16, 'pass'), { ext: 'png', bitDepth: 16 });
  assert.equal(loadContext({ planPath: blenderPlan(p16), passDir: path.join(p16, 'pass'), outDir: path.join(p16, 'out') }).comp.bitsPerChannel, 16);
  // 계획에서 명시하면 따른다
  const c32 = loadContext({ planPath: blenderPlan(p16, (p) => { p.comp.bitsPerChannel = 32; p.comp.linearizeWorkingSpace = true; }), passDir: path.join(p16, 'pass'), outDir: path.join(p16, 'out') });
  assert.deepEqual([c32.comp.bitsPerChannel, c32.comp.workingSpace, c32.comp.linearizeWorkingSpace], [32, 'Rec.709 Gamma 2.4', true]);
  // 이름이 어긋난 EXR은 막는다
  const badDir = tmp('exrbad'); makeExrPass(path.join(badDir, 'pass'), { frames: 2 });
  const man = JSON.parse(fs.readFileSync(path.join(badDir, 'pass', 'manifest.json'), 'utf8'));
  fs.renameSync(path.join(badDir, 'pass', 'beauty', 'frame_0001.exr'), path.join(badDir, 'pass', 'beauty', 'f_1.exr'));
  man.passes.beauty.files[0] = 'beauty/f_1.exr';
  fs.writeFileSync(path.join(badDir, 'pass', 'manifest.json'), JSON.stringify(man));
  assert.throws(() => loadContext({ planPath: blenderPlan(badDir), passDir: path.join(badDir, 'pass'), outDir: badDir }), /frame_####\.png 또는 frame_####\.exr/);
  assert.deepEqual(REQUIRED_JSX.map((r) => r[0]).slice(0, 5), ['app.beginSuppressDialogs()', 'app.endSuppressDialogs(false)', 'CloseOptions.DO_NOT_SAVE_CHANGES', 'proj.items.addComp(', 'io.sequence = true'], '블렌더 필수 단계 목록은 예전 순서 그대로');
});

// ───────────────────────────── 3) aerender MFR ─────────────────────────────
test('aerender MFR: 기본 인자는 한 글자도 바뀌지 않고, mfrPercent 1~100을 명시할 때만 -mfr ON <퍼센트>를 붙인다', () => {
  const dir = tmp('mfr');
  makeExrPass(path.join(dir, 'pass'), { ext: 'png', bitDepth: 8, frames: 2 });
  const data = buildJsxData(loadContext({ planPath: blenderPlan(dir), passDir: path.join(dir, 'pass'), outDir: path.join(dir, 'out') }));
  const base = ['-project', data.paths.aep, '-comp', 'PULSE_VFX', '-output', data.paths.output, '-RStemplate', 'Best Settings', '-OMtemplate', 'High Quality'];
  assert.deepEqual(aerenderArgs(data), base);
  assert.deepEqual(aerenderArgs(data, {}), base);
  assert.deepEqual(aerenderArgs(data, { useQueued: true }), ['-project', data.paths.aep]);
  assert.deepEqual(aerenderArgs(data, { mfrPercent: 80 }), [...base, '-mfr', 'ON', '80']);
  assert.deepEqual(aerenderArgs(data, { useQueued: true, mfrPercent: 80 }), ['-project', data.paths.aep, '-mfr', 'ON', '80']);
  for (const bad of [0, 101, '80', NaN, null, undefined]) assert.deepEqual(aerenderArgs(data, { mfrPercent: bad }), base, `무시: ${bad}`);
  assert.equal(parseMfrPercent(undefined), null);
  assert.equal(parseMfrPercent('80'), 80);
  assert.throws(() => parseMfrPercent('150'), /1~100/);
  assert.throws(() => parseArgs(['--mfr', '0']), /1~100/);
  assert.equal(parseArgs(['--mfr', '60'])['--mfr'], '60');
  assert.equal(parseRailArgs(['p.json', '--mfr', '70', '--모드', 'ai직결'])['--mfr'], '70');
});

// ───────────────────────────── 4) BT.709 납품 프로파일 ─────────────────────────────
test('납품 프로파일: delivery · review(H.264) · master(ProRes 422 HQ .mov) · alpha(ProRes 4444 .mov) · youtube4k(10비트 HEVC 4K) 모두 ffprobe로 BT.709 · tv', () => {
  const dir = tmp('profiles');
  const master = makeMaster(path.join(dir, 'master.mov'), { audio: true });
  assert.deepEqual(Object.keys(PROFILES).sort(), ['alpha', 'delivery', 'master', 'review', 'youtube4k']);
  assert.deepEqual(COLOR_SPEC, { space: 'bt709', primaries: 'bt709', transfer: 'bt709', range: 'tv' });

  const del = encodeDeliveryMp4(master, path.join(dir, 'd.mp4'));
  let v = probeV(del.outPath);
  assertBt709(v, 'delivery');
  assert.deepEqual([v.codec_name, v.pix_fmt, v.width, v.height], ['h264', 'yuv420p', 64, 112]);
  assert.equal(del.colorVerified, true);
  assert.equal(isBt709Probe(del.probe), true);

  const rv = encodeDeliveryMp4(master, path.join(dir, 'r.mp4'), { profile: 'review' });
  assertBt709(probeV(rv.outPath), 'review');

  const hq = encodeDeliveryMp4(master, path.join(dir, 'm.mov'), { profile: 'master' });
  v = probeV(hq.outPath);
  assertBt709(v, 'master');
  assert.deepEqual([v.codec_name, v.profile, v.pix_fmt], ['prores', 'HQ', 'yuv422p10le']);
  assert.equal(hasAudioStream(hq.outPath), true, '마스터는 PCM 오디오를 그대로 싣는다');

  const al = encodeDeliveryMp4(master, path.join(dir, 'a.mov'), { profile: 'alpha' });
  v = probeV(al.outPath);
  assertBt709(v, 'alpha');
  assert.deepEqual([v.codec_name, v.profile], ['prores', '4444']);
  assert.match(v.pix_fmt, /^yuva444p1[02]le$/, '4444 알파 유지(디코더는 12비트로 보고할 수 있다)');
  assert.ok(buildEncodeArgs({ input: master, output: 'a.mov', src: { width: 64, height: 112, hasAudio: false }, profile: 'alpha' }).join(' ').includes('-pix_fmt yuva444p10le'));

  const yt = encodeDeliveryMp4(master, path.join(dir, 'y.mp4'), { profile: 'youtube4k', presetOverride: 'ultrafast' });
  v = probeV(yt.outPath);
  assertBt709(v, 'youtube4k');
  assert.deepEqual([v.codec_name, v.pix_fmt, v.codec_tag_string, v.width, v.height], ['hevc', 'yuv420p10le', 'hvc1', 2160, 3780]);

  // 4K 크기 규칙 · 확장자 규칙
  assert.deepEqual(targetSizeFor('youtube4k', 1920, 1080), [3840, 2160]);
  assert.deepEqual(targetSizeFor('youtube4k', 1080, 1920), [2160, 3840]);
  assert.deepEqual(targetSizeFor('youtube4k', 1000, 1000), [2160, 2160]);
  assert.deepEqual(targetSizeFor('youtube4k', 1440, 1080), [2880, 2160]);
  assert.equal(targetSizeFor('delivery', 1920, 1080), null);
  assert.throws(() => encodeDeliveryMp4(master, path.join(dir, 'x.mp4'), { profile: 'master' }), /\.mov로 받아야/);
  assert.throws(() => encodeDeliveryMp4(master, path.join(dir, 'x.mp4'), { profile: 'ultra' }), /delivery 또는 review/);
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.includes('.tmp')), []);

  // 인자: H.264는 h264_metadata VUI까지, 색 태그 없는 YUV 원본은 BT.709로 읽는다(BT.601 오변환 방지)
  const args = buildEncodeArgs({ input: master, output: path.join(dir, 'o.mp4'), src: { width: 64, height: 112, pixFmt: 'yuv422p10le', colorSpace: null, hasAudio: false } });
  const vf = args[args.indexOf('-vf') + 1];
  assert.match(vf, /^scale=trunc\(iw\/2\)\*2:trunc\(ih\/2\)\*2:flags=lanczos:in_color_matrix=bt709:out_color_matrix=bt709:out_range=tv,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709,setsar=1$/);
  for (const [k, val] of [['-colorspace', 'bt709'], ['-color_primaries', 'bt709'], ['-color_trc', 'bt709'], ['-color_range', 'tv'], ['-bsf:v', 'h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1']]) assert.equal(args[args.indexOf(k) + 1], val, k);
  const tagged = buildEncodeArgs({ input: master, output: path.join(dir, 'o.mp4'), src: { width: 64, height: 112, pixFmt: 'yuv420p', colorSpace: 'bt709', hasAudio: false } });
  assert.ok(!tagged[tagged.indexOf('-vf') + 1].includes('in_color_matrix'), '태그가 있는 원본은 원본 태그를 따른다');
  const yArgs = buildEncodeArgs({ input: master, output: path.join(dir, 'o.mp4'), src: { width: 1920, height: 1080, pixFmt: 'rgb24', hasAudio: false }, profile: 'youtube4k' });
  assert.match(yArgs[yArgs.indexOf('-vf') + 1], /^scale=3840:2160:flags=lanczos:out_color_matrix=bt709:out_range=tv,setparams=[^,]+,setsar=1$/);
  // QuickTime .mov(ProRes)는 +write_colr를 붙이고, isBt709Probe는 전 코덱 tv 필수(null·undefined·unknown·빈값·0·false·pc 모두 거부)
  const mArgs = buildEncodeArgs({ input: master, output: path.join(dir, 'o.mov'), src: { width: 64, height: 112, pixFmt: 'yuv422p10le', hasAudio: false }, profile: 'master' });
  assert.equal(mArgs[mArgs.indexOf('-movflags') + 1], '+faststart+write_colr');
  assert.equal(args[args.indexOf('-movflags') + 1], '+faststart');
  assert.equal(isBt709Probe({ videoCodec: 'prores', colorSpace: 'bt709', colorPrimaries: 'bt709', colorTransfer: 'bt709', colorRange: 'tv' }), true);
  for (const bad of [null, undefined, 'unknown', '', 0, false, 'pc']) {
    assert.equal(isBt709Probe({ videoCodec: 'prores', colorSpace: 'bt709', colorPrimaries: 'bt709', colorTransfer: 'bt709', colorRange: bad }), false, `prores colorRange=${String(bad)}`);
  }
  assert.equal(isBt709Probe({ videoCodec: 'h264', colorSpace: 'bt709', colorPrimaries: 'bt709', colorTransfer: 'bt709', colorRange: null }), false);
});

const d0 = (v) => v.data;

/**
 * 모의 AE: JSX_AI_BODY의 그레인 · 엔드카드 구간만 실제로 돌려 main 컴프 레이어 스택(위 → 아래 이름 목록)을 얻는다.
 * AE처럼 layers.add · addSolid · addText는 새 레이어를 맨 위(1번)에 놓는다.
 */
function simulateGrainEndcardStack(jsx, DATA) {
  const from = jsx.indexOf('  var addGrainLook = function () {');
  const marker = 'if (L.grain && L.grain.overEndcard === true) { addGrainLook();';
  const to = jsx.indexOf('\n', jsx.indexOf(marker));
  assert.ok(from > 0 && to > from, '그레인 · 엔드카드 구간을 찾지 못함');
  const any = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : any), apply: () => any, set: () => true });
  const stack = [];
  const layer = (name) => {
    const o = { name };
    const px = new Proxy(o, { get: (t, k) => (k in t ? t[k] : any), set: (t, k, val) => { t[k] = val; return true; } });
    stack.unshift(px);
    return px;
  };
  const main = { layers: { addSolid: (c, name) => layer(name), add: (item) => layer(item.name), addText: () => layer('텍스트') } };
  const ctx = {
    DATA, C: DATA.comp, E: DATA.effects || {}, L: DATA.look || {}, main, inner: main, folder: any, nulls: {},
    AlphaMode: any, BlendingMode: any, ParagraphJustification: any, Math,
    importFootage: (p, name) => new Proxy({ name }, { get: (t, k) => (k in t ? t[k] : any), set: () => true }),
    tr: () => any, addEffect: () => any, setParam: () => {}, say: () => {}, warn: () => {}, keysLinear: () => {},
  };
  vm.runInNewContext(jsx.slice(from, to), ctx);
  return stack.map((l) => l.name);
}

test('AI 직결 엔드카드: 기본은 그레인 아래에 깔리지 않게 ENDCARD_로고 · ENDCARD_부제가 그레인 위에 얹히고, overEndcard: true일 때만 그레인이 최상단', () => {
  const dir = tmp('endcard-grain');
  fs.writeFileSync(path.join(dir, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
  const build = (over) => {
    const planPath = makeAiProject(dir, (p) => {
      p.endcard = { file: 'logo.svg', startSec: 0, fadeInSec: 0, subtitle: 'SYNK' };
      if (over !== undefined) p.look.grain.overEndcard = over;
      return p;
    });
    const jsx = buildJsx(loadContext({ planPath, outDir: path.join(dir, 'out') }));
    const v = validateJsx(jsx, { mode: 'ai-direct' });
    assert.equal(v.ok, true, v.errors.join('\n'));
    return { jsx, data: v.data };
  };

  const base = build(undefined);
  assert.equal(base.data.look.grain.overEndcard, false);
  const s0 = simulateGrainEndcardStack(base.jsx, base.data);
  assert.deepEqual(s0, ['ENDCARD_부제', 'ENDCARD_로고', 'LOOK_그레인_오버레이', 'LOOK_그레인'], '기본: 엔드카드가 그레인 위');
  const sFalse = simulateGrainEndcardStack(build(false).jsx, build(false).data);
  assert.deepEqual(sFalse, s0);

  const over = build(true);
  assert.equal(over.data.look.grain.overEndcard, true);
  const s1 = simulateGrainEndcardStack(over.jsx, over.data);
  assert.deepEqual(s1, ['LOOK_그레인_오버레이', 'LOOK_그레인', 'ENDCARD_부제', 'ENDCARD_로고'], 'overEndcard: 그레인이 엔드카드 위(최상단)');

  // 그레인이 꺼져 있으면 어느 쪽에도 그레인 레이어가 없다
  const off = build(undefined);
  off.data.look = { ...off.data.look }; delete off.data.look.grain;
  assert.deepEqual(simulateGrainEndcardStack(off.jsx, off.data), ['ENDCARD_부제', 'ENDCARD_로고']);

  // 불리언이 아니면 검증 오류
  for (const bad of ['true', 1, null]) {
    const planPath = makeAiProject(dir, (p) => { p.look.grain.overEndcard = bad; return p; });
    assert.throws(() => loadContext({ planPath, outDir: path.join(dir, 'out') }), (e) => e instanceof VfxError && /overEndcard는 true 또는 false/.test(String(e.message) + JSON.stringify(e.problems || [])), `overEndcard ${JSON.stringify(bad)}`);
  }
});

test('납품 5종 프로필 BT.709 정밀도: 순녹색 RGB(0,255,0)가 모두 colorVerified · Y≈173이고, 풀레인지(yuvj420p · pc) 입력도 tv · bt709로 정규화된다', () => {
  const dir = tmp('five');
  const green = path.join(dir, 'green.mov');
  ff(['-f', 'lavfi', '-i', 'color=c=0x00FF00:s=64x64:r=24:d=0.25', '-vf', 'format=rgb24', '-c:v', 'png', green]);
  const full = path.join(dir, 'full.mp4');
  ff(['-f', 'lavfi', '-i', 'color=c=0x00FF00:s=64x64:r=24:d=0.25', '-vf', 'format=yuvj420p', '-color_range', 'pc', '-c:v', 'libx264', '-preset', 'ultrafast', full]);
  const fullIn = probeV(full);
  assert.ok(fullIn.pix_fmt === 'yuvj420p' || fullIn.color_range === 'pc', `풀레인지 입력: ${JSON.stringify(fullIn)}`);
  const ext = (profile) => PROFILES[profile].ext;
  const opts = (profile) => (profile === 'youtube4k' ? { profile, presetOverride: 'ultrafast' } : { profile });
  assert.deepEqual(Object.keys(PROFILES).sort(), ['alpha', 'delivery', 'master', 'review', 'youtube4k']);
  for (const profile of Object.keys(PROFILES)) {
    const isProres = PROFILES[profile].codec === 'prores_ks';
    const expectVerified = !isProres || PRORES_REPORTS_RANGE;
    const g = encodeDeliveryMp4(green, path.join(dir, `g_${profile}${ext(profile)}`), opts(profile));
    assert.equal(g.colorVerified, expectVerified, `${profile} 순녹색 colorVerified`);
    assertBt709(probeV(g.outPath), `${profile} 순녹색`);
    const y = meanLumaY(g.outPath, g.probe.width, g.probe.height);
    assert.ok(y !== null && Math.abs(y - BT709_GREEN_Y) <= 3, `${profile} BT.709 Y ${y}(BT.601 오변환이면 ≈145)`);

    const f = encodeDeliveryMp4(full, path.join(dir, `f_${profile}${ext(profile)}`), opts(profile));
    assert.equal(f.colorVerified, expectVerified, `${profile} 풀레인지 colorVerified`);
    assertBt709(probeV(f.outPath), `${profile} 풀레인지 정규화`);
    assert.notEqual(f.probe.colorRange, 'pc', `${profile} 출력이 pc 풀레인지로 남지 않는다`);
    assert.ok(!/^yuvj/.test(f.probe.pixFmt || ''), `${profile} 출력에 yuvj 픽셀 형식이 남지 않는다: ${f.probe.pixFmt}`);
    const yf = meanLumaY(f.outPath, f.probe.width, f.probe.height);
    assert.ok(yf !== null && Math.abs(yf - BT709_GREEN_Y) <= 3, `${profile} 풀레인지 → tv 범위 Y ${yf}`);
  }
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.includes('.tmp')), []);
});

test('BT.709 행렬 실측: RGB 순녹색이 납품 H.264에서 Y≈173(BT.709)이고, 행렬을 안 박은 기본 변환(BT.601 ≈145)과 구별된다', () => {
  const dir = tmp('matrix');
  const src = path.join(dir, 'green.mov');
  ff(['-f', 'lavfi', '-i', 'color=c=0x00FF00:s=64x64:r=24:d=0.25', '-vf', 'format=rgb24', '-c:v', 'png', src]);
  const out = encodeDeliveryMp4(src, path.join(dir, 'green.mp4'));
  assertBt709(probeV(out.outPath), 'green');
  const y709 = meanLumaY(out.outPath, 64, 64);
  assert.ok(Math.abs(y709 - BT709_GREEN_Y) <= 3, `BT.709 Y ${y709}`);
  const naive = path.join(dir, 'naive.mp4');
  ff(['-i', src, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', naive]);
  const y601 = meanLumaY(naive, 64, 64);
  assert.ok(Math.abs(y601 - 145) <= 3, `기본 변환 Y ${y601}`);
  assert.ok(Math.abs(y709 - y601) > 20, '두 행렬이 분명히 다르다');
});

test('레일 AI 직결(--건너뛰기-AE): 패스 없이 BT.709 납품 · A/B(첫 AI 컷 대 마감) · FFmpeg 최종 오디오 합본 · 매니페스트 봉인', async () => {
  const dir = tmp('rail');
  const planPath = makeAiProject(dir, (p) => { p.clips[1].opticalFlow = true; });
  const out = path.join(dir, '출력');
  fs.mkdirSync(out);
  makeMaster(path.join(out, 'AI_PULSE.mov'), { d: 2.25 });
  let called = false;
  const r = await runFinishingRail({ planPath, outDir: out, skipAe: true, assembleImpl: async () => { called = true; }, cacheGuardOpts: { tempDir: tmp('rail-cache') } });
  assert.equal(called, false);
  const text = fs.readFileSync(path.join(out, MANIFEST_NAME), 'utf8');
  assertNoPersonalPath(text);
  assert.ok(!text.includes(path.basename(dir)), '작업 폴더 이름도 남지 않는다');
  const m = JSON.parse(text);
  assert.equal(m.mode, 'ai-direct');
  assert.equal(m.profile, 'delivery');
  assert.deepEqual(m.colorSpec, { space: 'bt709', primaries: 'bt709', transfer: 'bt709', range: 'tv' });
  assert.equal(m.colorVerified, true);
  assert.deepEqual(m.opticalFlowCuts, ['C2']);
  assert.deepEqual(m.frameIoChecklist, [...FRAMEIO_CHECKLIST, 'Optical Flow 컷(C2) AI 경계 왜곡 육안 확인']);
  assert.equal(m.readyForReview, false, 'opticalFlow 컷이 있으면 육안 확인 전까지 검토 준비가 아니다');
  assert.ok(m.ae.warnings.includes('opticalFlow 활성 컷(C2): AI 경계 왜곡 여부를 반드시 육안 확인하세요'));
  assert.equal(m.files.deliveryMp4.file, 'AI_PULSE_납품.mp4');
  assert.deepEqual(m.files.deliveryMp4.color, { space: 'bt709', primaries: 'bt709', transfer: 'bt709', range: 'tv' });
  assert.equal(m.files.deliveryMp4.audioSource, 'final-audio');
  assert.equal(m.files.abSheet.file, AB_SHEET_NAME);
  assert.equal(r.abSheet.rawKind, 'video', '원판은 첫 AI 컷 영상');
  assertBt709(probeV(path.join(out, 'AI_PULSE_납품.mp4')), 'rail delivery');
  assert.equal(hasAudioStream(path.join(out, 'AI_PULSE_납품.mp4')), true, '최종 오디오는 FFmpeg가 합친다');
  const dDur = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(out, 'AI_PULSE_납품.mp4')], { encoding: 'utf8' }).stdout);
  assert.ok(Math.abs(dDur - 2.25) < 0.15, `최종 오디오(3초)가 영상(2.25초) 길이로 맞춰진다: ${dDur}`);

  // 같은 출력 폴더에 master 프로필(ProRes 422 HQ .mov) — FFmpeg 6.1처럼 ffprobe가 ProRes color_range를 비우면 엄격 검증이 거부함을 확인하고, FFmpeg 7+ tv 보고 경로까지 함께 검증한다
  const withProresTv = (bin, argv, opts) => {
    const r = spawnSync(bin, argv, opts);
    if (/ffprobe/i.test(path.basename(bin)) && r.status === 0 && r.stdout) {
      const j = JSON.parse(r.stdout);
      for (const s of j.streams || []) if (s.codec_name === 'prores' && !s.color_range) s.color_range = 'tv';
      return { ...r, stdout: JSON.stringify(j) };
    }
    return r;
  };
  if (!PRORES_REPORTS_RANGE) {
    await assert.rejects(
      runFinishingRail({ planPath, outDir: out, skipAe: true, profile: 'master', cacheGuardOpts: { tempDir: tmp('rail-cache2-strict') } }),
      (e) => e instanceof VfxError && /색 규격 검증 실패/.test(e.message),
    );
    assert.deepEqual(fs.readdirSync(out).filter((n) => n.includes('.stage') || n.includes('.tmp') || n.includes('.bak-')), []);
  }
  const rm = await runFinishingRail({ planPath, outDir: out, skipAe: true, profile: 'master', ...(PRORES_REPORTS_RANGE ? {} : { spawnImpl: withProresTv }), cacheGuardOpts: { tempDir: tmp('rail-cache2') } });
  assert.equal(path.basename(rm.delivery.outPath), 'AI_PULSE_마스터422HQ.mov');
  const mv = probeV(rm.delivery.outPath);
  assertBt709(mv, 'rail master');
  assert.equal(mv.profile, 'HQ');
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, MANIFEST_NAME), 'utf8')).profile, 'master');
  assert.deepEqual(fs.readdirSync(out).filter((n) => n.includes('.stage') || n.includes('.tmp') || n.includes('.bak-')), []);

  // AE를 건너뛰지 않으면 AI 직결 모드로 조립을 부르고(passDir 없음), MFR은 명시했을 때만 넘긴다
  let got = null;
  await assert.rejects(runFinishingRail({ planPath, outDir: path.join(dir, 'o2'), mfrPercent: 75, assembleImpl: async (o) => { got = o; return { ok: true, ae: null }; }, cacheGuardOpts: { tempDir: null } }), /After Effects가 준비되지 않아/);
  assert.equal(got.mode, 'ai-direct');
  assert.equal(got.passDir, null);
  assert.equal(got.mfrPercent, 75);
  let got2 = null;
  await assert.rejects(runFinishingRail({ planPath, outDir: path.join(dir, 'o3'), assembleImpl: async (o) => { got2 = o; return { ok: true, ae: null }; }, cacheGuardOpts: { tempDir: null } }), /After Effects가 준비되지 않아/);
  assert.equal('mfrPercent' in got2, false);
  assert.throws(() => parseRailArgs(['p', '--프로필', 'ultra']), /delivery 또는 review · master · alpha · youtube4k/);
  assert.equal(parseRailArgs(['p', '--프로필', 'youtube4k'])['--프로필'], 'youtube4k');
});

// ───────────────────────────── 5) 어도비 점검 ─────────────────────────────
const CRLF = '\r\n';
function prefsText({ lineEnd = CRLF, folder7 = 'D:\\AdobeCache\\AE', scripting = '1', gpu = true } = {}) {
  return [
    '# Text File Version 1.1', '# After Effects Preferences', '',
    '["Disk Cache Controls"]', `\t"Folder 7" = "${folder7}"`, '\t"Max Disk Cache Size" = "100"', '',
    '["Main Pref Section v2"]', `\t"Pref_SCRIPTING_FILE_NETWORK_SECURITY" = "${scripting}"`, '',
    ...(gpu ? ['["GPU"]', '\t"Mercury GPU Accelerator GUID" = "7ee0ab59-822d-44cc-ac10-16279d041016"', ''] : []),
  ].join(lineEnd);
}
/** 가짜 Adobe 설치 · Roaming · LocalTemp. */
function makeFakeAdobe(dir, { prefs = {}, mixedSecondFile = false, premiereEmpty = true, cacheBytes = 1200 * 1024 } = {}) {
  const root = path.join(dir, 'Program Files', 'Adobe');
  for (const n of ['Adobe After Effects 2027', 'Adobe Premiere Pro 2027', 'Adobe Photoshop 2026', 'Adobe Media Encoder 2027', 'Acrobat DC']) fs.mkdirSync(path.join(root, n), { recursive: true });
  const roaming = path.join(dir, 'Roaming', 'Adobe');
  const ae = path.join(roaming, 'After Effects', '27.0');
  fs.mkdirSync(ae, { recursive: true });
  fs.writeFileSync(path.join(ae, 'Adobe After Effects 27.0 환경 설정.txt'), prefsText(prefs));
  fs.writeFileSync(path.join(ae, 'Adobe After Effects 27.0 환경 설정-indep-general.txt'), mixedSecondFile ? `["A"]${CRLF}\t"x" = "1"\n\t"y" = "2"${CRLF}` : `["A"]${CRLF}\t"x" = "1"${CRLF}`);
  fs.writeFileSync(path.join(ae, 'Debug Database.txt'), 'not a pref\rfile\n');
  fs.mkdirSync(path.join(roaming, 'Premiere Pro', '27.0'), { recursive: true });
  if (!premiereEmpty) fs.writeFileSync(path.join(roaming, 'Premiere Pro', '27.0', 'Profile.xml'), '<x/>');
  fs.mkdirSync(path.join(roaming, 'Adobe Photoshop 2027', 'Adobe Photoshop 2027 Settings'), { recursive: true });
  fs.mkdirSync(path.join(roaming, 'Common', 'Media Cache', 'sub'), { recursive: true });
  fs.writeFileSync(path.join(roaming, 'Common', 'Media Cache', 'sub', 'a.cfa'), Buffer.alloc(cacheBytes));
  const localTemp = path.join(dir, 'Local', 'Temp');
  fs.mkdirSync(path.join(localTemp, 'Adobe'), { recursive: true });
  fs.writeFileSync(path.join(localTemp, 'Adobe', 'b.tmp'), Buffer.alloc(100 * 1024));
  return { root, roaming, localTemp, aePrefsDir: ae };
}

test('어도비 점검: 2027 앱 탐지 · CRLF 깨짐 · C드라이브 디스크 캐시 · 스크립트 보안값 0 · GPU GUID 없음 · 설정 미초기화를 잡는다', () => {
  assert.deepEqual(countLineEndings(`a${CRLF}b${CRLF}`), { crlf: 2, lf: 0, cr: 0, pure: true });
  assert.deepEqual(countLineEndings(`a${CRLF}b\nc\r`), { crlf: 1, lf: 1, cr: 1, pure: false });
  const kv = parseAePrefs(prefsText());
  assert.equal(kv['[Disk Cache Controls]Folder 7'], 'D:\\AdobeCache\\AE');
  assert.equal(kv.Pref_SCRIPTING_FILE_NETWORK_SECURITY, '1');

  const dir = tmp('adobe-bad');
  const F = makeFakeAdobe(dir, { prefs: { folder7: 'C:\\Users\\someone\\AppData\\Roaming\\Adobe\\Cache', scripting: '0', gpu: false }, mixedSecondFile: true });
  const apps = detectAdobeApps({ roots: [F.root] }).apps;
  const by = Object.fromEntries(apps.map((a) => [a.key, a]));
  assert.equal(by.afterEffects.is2027, true);
  assert.deepEqual(by.photoshop.years, ['2026']);
  assert.equal(by.photoshop.is2027, false);
  assert.equal(by.illustrator.installed, false);
  assert.equal(by.acrobat.installed, true);

  const p = checkAePrefs({ roaming: F.roaming });
  assert.equal(p.found, true);
  assert.equal(p.crlfPure, false);
  assert.deepEqual(p.brokenFiles, ['Adobe After Effects 27.0 환경 설정-indep-general.txt'], 'AE 환경설정 파일만 보고, Debug Database는 보지 않는다');
  assert.equal(p.diskCacheDrive, 'C');
  assert.equal(p.diskCacheOk, false);
  assert.equal(p.scriptingNetworkSecurity, '0');
  assert.equal(p.scriptingOk, false);
  assert.equal(p.gpuGuidPresent, false);
  assert.equal(p.status, 'fail');
  assert.ok(p.issues.some((i) => i.includes('Folder 7')) && p.issues.some((i) => i.includes('"1"')) && p.issues.some((i) => i.includes('Mercury GPU')));

  const c = checkCacheAndSettings({ roaming: F.roaming, localTemp: F.localTemp, warnMb: 1, installed: { premiere: true, mediaEncoder: true, photoshop: true } });
  assert.equal(c.status, 'warn');
  assert.ok(c.totalMb >= 1.2, `캐시 ${c.totalMb}MB`);
  assert.deepEqual(c.locations.map((l) => l.label), ['Roaming/Adobe/Common/Media Cache', 'Roaming/Adobe/Common/Media Cache Files', 'Local/Temp/Adobe']);
  const st = Object.fromEntries(c.settings.map((s) => [s.key, s]));
  assert.equal(st.premiere.uninitialized, true, 'Premiere 27.0 설정 폴더가 비어 있음([])');
  assert.equal(st.photoshop.uninitialized, true);
  assert.equal(st.mediaEncoder.uninitialized, true, '설치됐는데 설정 폴더가 없으면 미초기화');
  assert.equal(checkCacheAndSettings({ roaming: F.roaming, localTemp: F.localTemp, installed: { mediaEncoder: false } }).settings.find((s) => s.key === 'mediaEncoder').uninitialized, false);
  assert.ok(c.issues.some((i) => i.includes('Premiere Pro 설정 폴더가 비어 있습니다([])') && i.includes('D 드라이브')));

  // 묶음 보고(환경 변수로 가짜 폴더를 가리킨다): 경로 없이 라벨만, 홈 · 사용자 이름이 남지 않는다
  const env = { ...process.env, SYNK_ADOBE_ROOT: F.root, SYNK_ADOBE_ROAMING: F.roaming, SYNK_ADOBE_LOCAL_TEMP: F.localTemp };
  const rep = runAdobeCheck({ env, color: false });
  assert.equal(rep.status, 'fail');
  assert.ok(rep.issues.some((i) => i.includes('2027 판이 없는 앱') && i.includes('Photoshop') && i.includes('Illustrator')));
  const text = JSON.stringify(rep);
  assertNoPersonalPath(text);
  assert.ok(!text.includes('someone') && !text.includes(path.basename(dir)), '사용자 이름 · 작업 폴더 이름이 남지 않는다');
});

test('어도비 점검: 정상 환경설정은 통과하고, 실제 FFmpeg --색검증이 BT.709 태그와 행렬을 1초 안팎에 확인하며 CLI --json이 경로를 가린다', () => {
  const dir = tmp('adobe-good');
  const F = makeFakeAdobe(dir, { premiereEmpty: false, cacheBytes: 1024 });
  const p = checkAePrefs({ roaming: F.roaming });
  assert.deepEqual([p.crlfPure, p.diskCacheDrive, p.diskCacheOk, p.scriptingOk, p.gpuGuidPresent, p.status], [true, 'D', true, true, true, 'ok']);
  assert.equal(checkAePrefs({ roaming: path.join(dir, '없음') }).found, false);

  const color = colorRoundTrip();
  assert.equal(color.ran, true, color.message);
  assert.equal(color.ok, true, color.message);
  assert.deepEqual([color.colorSpace, color.colorPrimaries, color.colorTransfer, color.colorRange], ['bt709', 'bt709', 'bt709', 'tv']);
  assert.ok(Math.abs(color.greenY - BT709_GREEN_Y) <= 3, `Y ${color.greenY}`);
  assert.ok(color.ms < 15000, `색 검증 ${color.ms}ms`);

  const env = { ...process.env, SYNK_ADOBE_ROOT: F.root, SYNK_ADOBE_ROAMING: F.roaming, SYNK_ADOBE_LOCAL_TEMP: F.localTemp };
  const r = spawnSync(process.execPath, [CHECK_FILE, '--json', '--색검증'], { encoding: 'utf8', windowsHide: true, env });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assertNoPersonalPath(r.stdout);
  assert.ok(!r.stdout.includes(path.basename(dir)));
  const j = JSON.parse(r.stdout);
  assert.equal(j.color.ok, true);
  assert.equal(j.aePrefs.status, 'ok');
  assert.notEqual(j.status, 'fail');
  assert.deepEqual(j.colorSpec, COLOR_SPEC);
  // 사람용 출력도 경로를 가린다
  const human = spawnSync(process.execPath, [CHECK_FILE, '--색검증없음'], { encoding: 'utf8', windowsHide: true, env });
  assert.equal(human.status, 0, human.stderr);
  assert.match(human.stdout, /AE 27\.0 환경설정: 정상/);
  assertNoPersonalPath(human.stdout);
  // 환경설정이 깨지면 CLI가 1로 끝난다
  fs.writeFileSync(path.join(F.aePrefsDir, 'Adobe After Effects 27.0 환경 설정.txt'), prefsText({ lineEnd: '\n', scripting: '0' }));
  const failed = spawnSync(process.execPath, [CHECK_FILE, '--json', '--색검증없음'], { encoding: 'utf8', windowsHide: true, env });
  assert.equal(failed.status, 1);
  assert.equal(JSON.parse(failed.stdout).aePrefs.crlfPure, false);
  assert.equal(spawnSync(process.execPath, [CHECK_FILE, '--모름'], { encoding: 'utf8' }).status, 2);
});

// ───────────────────────────── 6) 12-07 교차 검수(video-p123-20261207) 방어선 ─────────────────────────────
test('12-07 GA6 · GA7: HDR · 광색역 입력은 인코딩 전에 막고, 납품 색 규격 검증이 실패하면 최종 경로에 쓰지 않으며 검토 준비가 아니다', async () => {
  const dir = tmp('hdr');
  const hdr = path.join(dir, 'hdr.mov');
  ff(['-f', 'lavfi', '-i', 'testsrc2=s=64x64:r=24:d=0.25', '-vf', 'setparams=color_primaries=bt2020:color_trc=smpte2084:colorspace=bt2020nc', '-c:v', 'prores_ks', '-profile:v', '1', hdr]);
  assert.deepEqual(hdrWideGamutTags(probeMedia(hdr)), ['color_primaries=bt2020', 'color_transfer=smpte2084', 'color_space=bt2020nc']);
  let encodeCalls = 0;
  const spy = (cmd, args, opts) => { if (!/ffprobe/i.test(path.basename(cmd))) encodeCalls++; return spawnSync(cmd, args, opts); };
  assert.throws(() => encodeDeliveryMp4(hdr, path.join(dir, 'x.mp4'), { spawnImpl: spy }), (e) => e instanceof VfxError && /HDR · 광색역/.test(e.message) && /smpte2084/.test(e.message));
  assert.equal(encodeCalls, 0, 'ffmpeg 인코딩을 시작하기 전에 멈춘다');
  assert.ok(!fs.existsSync(path.join(dir, 'x.mp4')));
  for (const t of [{ colorTransfer: 'arib-std-b67' }, { colorSpace: 'bt2020c' }, { colorTransfer: 'bt2020-10' }, { colorTransfer: 'bt2020-12' }, { colorPrimaries: 'BT2020' }]) assert.equal(hdrWideGamutTags(t).length, 1, JSON.stringify(t));
  assert.deepEqual(hdrWideGamutTags({ colorSpace: 'bt709', colorPrimaries: 'bt709', colorTransfer: 'bt709' }), [], 'SDR BT.709는 통과');
  assert.deepEqual(hdrWideGamutTags({ colorSpace: null, colorPrimaries: 'unknown', colorTransfer: null }), [], '미태깅은 통과(BT.709로 읽는다)');

  // 매니페스트: colorVerified가 false면 다른 조건이 다 좋아도 검토 준비가 아니다
  const base = { plan: { title: 'T' }, comp: null, masterPath: null, abSheet: null, aeResult: { skipped: true, warnings: [] }, cacheReport: { status: 'ok' }, profile: 'delivery', timings: {} };
  const okProbe = { width: 2, height: 2, durationSec: 1, videoCodec: 'h264', colorSpace: 'bt709', colorPrimaries: 'bt709', colorTransfer: 'bt709', colorRange: 'tv' };
  const good = buildDeliveryManifest({ ...base, delivery: { outPath: 'd.mp4', bytes: 10, sha256: 'a', probe: okProbe } });
  assert.deepEqual([good.colorVerified, good.readyForReview], [true, true]);
  const badM = buildDeliveryManifest({ ...base, delivery: { outPath: 'd.mp4', bytes: 10, sha256: 'a', probe: { ...okProbe, colorRange: 'pc' } } });
  assert.deepEqual([badM.colorVerified, badM.readyForReview], [false, false]);

  // 레일: 납품 스테이징 파일의 ffprobe가 BT.709가 아니라고 하면 최종 경로 · 매니페스트에 커밋하지 않는다
  const planPath = makeAiProject(dir);
  const out = path.join(dir, '출력');
  fs.mkdirSync(out);
  makeMaster(path.join(out, 'AI_PULSE.mov'), { d: 2.25 });
  const tamper = (cmd, args, opts) => {
    const r = spawnSync(cmd, args, opts);
    if (/ffprobe/i.test(path.basename(cmd)) && args.some((a) => /\.stage\.mp4$/.test(a))) return { ...r, stdout: String(r.stdout).replace(/"color_primaries": "bt709"/, '"color_primaries": "smpte170m"') };
    return r;
  };
  await assert.rejects(runFinishingRail({ planPath, outDir: out, skipAe: true, spawnImpl: tamper, cacheGuardOpts: { tempDir: tmp('hdr-cache') } }), (e) => e instanceof VfxError && /색 규격 검증 실패/.test(e.message) && /smpte170m/.test(e.message));
  assert.ok(!fs.existsSync(path.join(out, 'AI_PULSE_납품.mp4')), '색 검증이 실패한 납품 파일은 최종 경로에 쓰지 않는다');
  assert.ok(!fs.existsSync(path.join(out, MANIFEST_NAME)) && !fs.existsSync(path.join(out, AB_SHEET_NAME)));
  assert.deepEqual(fs.readdirSync(out).filter((n) => n.includes('.stage') || n.includes('.tmp')), [], '스테이징을 남기지 않는다');
  assert.ok(fs.existsSync(path.join(out, 'AI_PULSE.mov')), '마스터는 그대로');
});

test('12-07 GA8 · GA15: SAR 4:3 · 회전 입력은 표시 크기로 youtube4k 크기를 정하고, 확인 목록 첫 항목은 프로필의 실제 코덱 · 픽셀 형식이다', () => {
  assert.equal(parseSar('4:3'), 4 / 3);
  assert.equal(parseSar('0:1'), 1);
  assert.equal(parseSar(undefined), 1);
  assert.equal(streamRotation({ tags: { rotate: '270' } }), 270);
  assert.equal(streamRotation({ side_data_list: [{ side_data_type: 'Display Matrix', rotation: -90 }] }), -90);
  assert.deepEqual(displaySize(1440, 1080, 4 / 3, 0), { displayWidth: 1920, displayHeight: 1080 });
  assert.deepEqual(displaySize(1440, 1080, 4 / 3, -90), { displayWidth: 1080, displayHeight: 1920 });
  assert.deepEqual(displaySize(1920, 1080, 1, 180), { displayWidth: 1920, displayHeight: 1080 });

  const dir = tmp('sar');
  const sar = path.join(dir, 'sar.mp4');
  ff(['-f', 'lavfi', '-i', 'testsrc2=s=48x64:r=24:d=0.25', '-vf', 'setsar=4/3', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', sar]);
  const p = probeMedia(sar);
  assert.deepEqual([p.width, p.height, p.displayWidth, p.displayHeight], [48, 64, 64, 64], '저장 48x64 · SAR 4:3 → 표시 64x64');
  assert.ok(Math.abs(p.sar - 4 / 3) < 1e-6);
  const yArgs = buildEncodeArgs({ input: sar, output: path.join(dir, 'y.mp4'), src: p, profile: 'youtube4k' });
  assert.match(yArgs[yArgs.indexOf('-vf') + 1], /^scale=2160:2160:flags=lanczos/, '저장 픽셀 기준(2160x2880)이 아니라 표시 종횡비 1:1 기준');
  assert.deepEqual(targetSizeFor('youtube4k', p.width, p.height), [2160, 2880], '참고: 저장 픽셀로 재면 세로로 늘어난다');
  const dArgs = buildEncodeArgs({ input: sar, output: path.join(dir, 'd.mp4'), src: p });
  assert.match(dArgs[dArgs.indexOf('-vf') + 1], /^scale=64:64:flags=lanczos.*,setsar=1$/, 'delivery도 아나모픽을 표시 크기로 펴서 정사각 화소로 낸다');
  const enc = encodeDeliveryMp4(sar, path.join(dir, 'd.mp4'));
  assert.deepEqual([enc.probe.width, enc.probe.height, enc.probe.sar], [64, 64, 1]);

  // 회전(Display Matrix): 64x112 세로 영상을 90도 돌리면 표시 112x64(가로) → youtube4k 3780x2160
  const raw = makeClip(path.join(dir, 'raw.mp4'), { d: 0.25 });
  const rot = path.join(dir, 'rot.mp4');
  ff(['-display_rotation', '90', '-i', raw, '-c', 'copy', rot]);
  const pr = probeMedia(rot);
  assert.equal(Math.abs(pr.rotation), 90);
  assert.deepEqual([pr.width, pr.height, pr.displayWidth, pr.displayHeight], [64, 112, 112, 64]);
  const rArgs = buildEncodeArgs({ input: rot, output: path.join(dir, 'r.mp4'), src: pr, profile: 'youtube4k' });
  assert.match(rArgs[rArgs.indexOf('-vf') + 1], /^scale=3780:2160:/);

  // 프로필별 Frame.io 확인 목록
  assert.deepEqual(frameIoChecklistFor('delivery'), FRAMEIO_CHECKLIST, 'delivery는 예전 목록 그대로');
  assert.equal(frameIoChecklistFor('review')[0], 'H.264 yuv420p faststart 인코딩 확인');
  assert.match(frameIoChecklistFor('master')[0], /^ProRes 422 HQ yuv422p10le /);
  assert.match(frameIoChecklistFor('alpha')[0], /^ProRes 4444 yuva444p10le\(알파\) /);
  assert.match(frameIoChecklistFor('youtube4k')[0], /^HEVC 10비트 yuv420p10le\(hvc1\) /);
  for (const k of Object.keys(PROFILES)) assert.deepEqual(frameIoChecklistFor(k).slice(1), FRAMEIO_CHECKLIST.slice(1), k);
  const mm = buildDeliveryManifest({ plan: { title: 'T' }, comp: null, masterPath: null, delivery: null, abSheet: null, aeResult: null, cacheReport: { status: 'ok' }, profile: 'master', timings: {}, opticalFlowCuts: ['C2'] });
  assert.equal(mm.frameIoChecklist[0], frameIoChecklistFor('master')[0]);
  assert.ok(!mm.frameIoChecklist.some((x) => /H\.264/.test(x)), 'master 매니페스트에 H.264 항목이 없다');
  assert.equal(mm.frameIoChecklist.at(-1), 'Optical Flow 컷(C2) AI 경계 왜곡 육안 확인');
});

test('12-07 GB1~GB10: AE 환경설정 누락 fail · 읽기 실패 기록 · 경로 가림 · --색검증 충돌 · env ffmpeg · 30초 제한 · 폴더만 앱 · 권한 오류 · C드라이브 분리', () => {
  // GB1: AE가 설치됐는데 환경설정 파일이 없으면 scriptingOk가 null → fail(종료 코드 1)
  const dir = tmp('adobe-noprefs');
  const F = makeFakeAdobe(dir, { premiereEmpty: false, cacheBytes: 1024 });
  for (const n of fs.readdirSync(F.aePrefsDir)) fs.rmSync(path.join(F.aePrefsDir, n));
  // GB7: 설치 폴더 옆 같은 이름의 일반 파일(.zip)은 설치 앱으로 치지 않는다
  fs.writeFileSync(path.join(F.root, 'Adobe Illustrator 2027.zip'), 'zip');
  const env = { ...process.env, SYNK_ADOBE_ROOT: F.root, SYNK_ADOBE_ROAMING: F.roaming, SYNK_ADOBE_LOCAL_TEMP: F.localTemp };
  const rep = runAdobeCheck({ env, color: false });
  assert.deepEqual([rep.aePrefs.found, rep.aePrefs.scriptingOk, rep.aePrefs.status, rep.status], [false, null, 'fail', 'fail']);
  assert.ok(rep.issues.some((i) => i.includes('스크립트 파일 · 네트워크 쓰기 허용')));
  assert.equal(rep.apps.find((a) => a.key === 'illustrator').installed, false, '.zip 파일은 설치 앱이 아니다');
  const cli = spawnSync(process.execPath, [CHECK_FILE, '--json', '--색검증없음'], { encoding: 'utf8', windowsHide: true, env });
  assert.equal(cli.status, 1, '스크립트 쓰기 권한 미확인은 0으로 통과하지 않는다');
  assertNoPersonalPath(cli.stdout);
  fs.rmSync(path.join(F.root, 'Adobe After Effects 2027'), { recursive: true });
  assert.notEqual(runAdobeCheck({ env, color: false }).status, 'fail', 'AE가 없으면 환경설정 누락만으로 실패하지 않는다');

  // GB2: 주 환경설정을 다시 읽다 실패(EISDIR)해도 던지지 않고 fail로 기록한다
  const d2 = tmp('adobe-eisdir');
  const F2 = makeFakeAdobe(d2);
  const mainPref = path.join(F2.aePrefsDir, 'Adobe After Effects 27.0 환경 설정.txt');
  fs.rmSync(mainPref);
  fs.mkdirSync(mainPref);
  let p2;
  assert.doesNotThrow(() => { p2 = checkAePrefs({ roaming: F2.roaming }); });
  assert.equal(p2.status, 'fail');
  assert.ok(p2.issues.some((i) => i.includes('읽지 못했습니다')));
  assertNoPersonalPath(JSON.stringify(p2));

  // GB3: 임시 폴더를 못 만들어도 던지지 않고, 메시지의 홈 경로를 가린다
  const noTmp = path.join(os.homedir(), `synk-없는폴더-${process.pid}`, 'deeper');
  const c3 = colorRoundTrip({ tmpRoot: noTmp });
  assert.equal(c3.ran, false);
  assert.match(c3.message, /임시 폴더를 만들지 못했습니다/);
  assertNoPersonalPath(c3.message);

  // GB4: CLI 인자 오류도 stderr에 개인 경로 · 사용자 이름을 내지 않는다
  for (const argv of [['--AE버전', 'C:\\Users\\someone\\secret'], [path.join(os.homedir(), 'secret.txt')]]) {
    const r = spawnSync(process.execPath, [CHECK_FILE, ...argv], { encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 2);
    assert.ok(!r.stderr.includes('someone'), r.stderr);
    assertNoPersonalPath(r.stderr);
  }

  // GB5: --색검증과 --색검증없음을 함께 주면 충돌 오류(종료 코드 2)
  assert.throws(() => parseCheckArgs(['--색검증', '--색검증없음']), /함께 쓸 수 없습니다/);
  assert.throws(() => parseCheckArgs(['--색검증없음', '--json', '--색검증']), /함께 쓸 수 없습니다/);
  const both = spawnSync(process.execPath, [CHECK_FILE, '--색검증', '--색검증없음'], { encoding: 'utf8', windowsHide: true, env });
  assert.equal(both.status, 2);
  assert.match(both.stderr, /함께 쓸 수 없습니다/);

  // GB6 · GB10: 넘긴 env의 SYNK_FFMPEG_EXE를 쓰고, 모든 ffmpeg · ffprobe 동기 호출에 30초 제한을 건다
  const calls = [];
  const spy = (cmd, args, opts) => { calls.push({ bin: cmd, timeout: opts && opts.timeout }); return spawnSync(cmd, args, opts); };
  const fake = path.join(dir, 'no-such-ffmpeg.exe');
  const c6 = colorRoundTrip({ spawnImpl: spy, env: { ...process.env, SYNK_FFMPEG_EXE: fake } });
  assert.equal(c6.ran, false);
  assert.equal(calls[0].bin, fake, 'process.env가 아니라 넘긴 env의 ffmpeg를 쓴다');
  calls.length = 0;
  const c10 = colorRoundTrip({ spawnImpl: spy });
  assert.equal(c10.ok, true, c10.message);
  assert.ok(calls.length >= 4, `호출 ${calls.length}번`);
  assert.equal(COLOR_STEP_TIMEOUT_MS, 30_000);
  assert.ok(calls.every((c) => c.timeout === 30_000), JSON.stringify(calls.map((c) => c.timeout)));

  // GB8: statSync가 ENOENT · ENOTDIR 말고 권한 오류(EACCES)를 내면 '없음'이 아니라 exists: true · unreadable: 1 · 읽기 실패 경고
  const eacces = (p) => { if (p.includes('Media Cache Files')) { const e = new Error(`EACCES: permission denied, stat '${p}'`); e.code = 'EACCES'; throw e; } return fs.statSync(p); };
  const c8 = checkCacheAndSettings({ roaming: F.roaming, localTemp: F.localTemp, statImpl: eacces });
  const locked = c8.locations.find((l) => l.label.endsWith('Media Cache Files'));
  assert.deepEqual([locked.exists, locked.unreadable], [true, 1]);
  assert.equal(c8.status, 'warn');
  assert.ok(c8.issues.some((i) => i.includes('읽기 실패')));
  const enotdir = (p) => { if (p.includes('Media Cache Files')) { const e = new Error('ENOTDIR'); e.code = 'ENOTDIR'; throw e; } return fs.statSync(p); };
  const cNot = checkCacheAndSettings({ roaming: F.roaming, localTemp: F.localTemp, statImpl: enotdir }).locations.find((l) => l.label.endsWith('Media Cache Files'));
  assert.deepEqual([cNot.exists, cNot.unreadable], [false, 0]);

  // GB9: D 드라이브 캐시는 C드라이브 합계에서 빼고, C드라이브 캐시가 기준을 넘을 때만 'C드라이브 캐시 초과'
  const dirStat = () => ({ isDirectory: () => true });
  const big = () => ({ bytes: 500 * 1024 * 1024, files: 1, unreadable: 0 });
  const onD = checkCacheAndSettings({ roaming: 'D:\\AdobeCache\\Roaming\\Adobe', localTemp: 'D:\\AdobeCache\\Temp', warnMb: 200, statImpl: dirStat, sizeImpl: big });
  assert.deepEqual([onD.cDriveMb, onD.otherDriveMb], [0, 1500]);
  assert.ok(!onD.issues.some((i) => i.includes('C드라이브 캐시 초과')), 'D 드라이브 캐시만 크면 C드라이브 초과가 아니다');
  const onC = checkCacheAndSettings({ roaming: 'D:\\AdobeCache\\Roaming\\Adobe', localTemp: 'C:\\Temp', warnMb: 200, statImpl: dirStat, sizeImpl: big });
  assert.deepEqual([onC.cDriveMb, onC.otherDriveMb], [500, 1000]);
  assert.ok(onC.issues.some((i) => i.includes('C드라이브 캐시 초과') && i.includes('500MB')));
  assert.equal(onC.locations.find((l) => l.label === 'Local/Temp/Adobe').drive, 'C');
});

test('12-07 GC1~GC10 · GD2~GD6: 템플릿 덮어쓰기 · 원본 밖 컷 · 마지막 프레임 · 램프 범위 · 컷표 · 패스 확장자 · JSON 오류 · 0초 배치 · 32bpc 그레인 · 그레인 루프 · 주석 위장', () => {
  const dir = tmp('gc');
  const basePlan = makeAiProject(dir);
  const variant = (name, mutate) => { const p = JSON.parse(fs.readFileSync(basePlan, 'utf8')); mutate(p); const f = path.join(dir, name); fs.writeFileSync(f, JSON.stringify(p)); return f; };
  const outDir = path.join(dir, 'out');

  // GC1: templateAep가 출력 .aep(<밖>/<comp.name>.aep)와 같으면 막는다(Windows는 대소문자 무시)
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'AI_PULSE.aep'), 'RIFX tpl');
  const selfTpl = variant('self_tpl.json', (p) => { p.templateAep = 'out/AI_PULSE.aep'; });
  assert.throws(() => loadContext({ planPath: selfTpl, outDir }), /templateAep가 출력 \.aep\(AI_PULSE\.aep\)와 같은 파일/);
  if (process.platform === 'win32') assert.throws(() => loadContext({ planPath: selfTpl, outDir: path.join(dir, 'OUT') }), /templateAep가 출력 \.aep/);
  assert.equal(loadContext({ planPath: selfTpl, outDir: path.join(dir, 'out_other') }).mode, 'ai-direct', '다른 출력 폴더면 통과');

  // GC2 · GC10: 컨테이너가 아니라 영상 스트림 길이를 15초 제한으로 읽는다(오디오 3초 · 영상 1초)
  const longAudio = path.join(dir, 'clips', 'LA.mp4');
  ff(['-f', 'lavfi', '-i', 'testsrc2=s=64x112:r=24:d=1', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', longAudio]);
  const seen = [];
  const vd = probeVideoDuration(longAudio, { spawnImpl: (c, a, o) => { seen.push({ args: a, timeout: o.timeout }); return spawnSync(c, a, o); } });
  assert.ok(Math.abs(vd - 1) < 0.1, `영상 스트림 길이 ${vd}`);
  assert.ok(seen[0].args.includes('v:0') && seen[0].args.includes('stream=duration') && seen.every((s) => s.timeout === 15_000));
  const la = loadContext({ planPath: variant('la.json', (p) => { p.clips = [{ id: 'LA', file: 'clips/LA.mp4' }]; delete p.finalAudio; }), outDir });
  assert.ok(Math.abs(la.clips[0].lenSec - 1) < 0.1, `오디오가 길어도 컷 길이는 영상 길이: ${la.clips[0].lenSec}`);

  // GC4: outSec · durationSec를 명시해도 원본 영상 길이(1초) 밖이면 막는다(0.05초 허용)
  assert.throws(() => loadContext({ planPath: variant('over_out.json', (p) => { p.clips[0].outSec = 1.5; }), outDir }), /원본 영상 길이/);
  assert.throws(() => loadContext({ planPath: variant('over_dur.json', (p) => { p.clips[1].durationSec = 0.9; }), outDir }), /0\.25초\) \+ 길이\(0\.9초\)/);
  assert.equal(loadContext({ planPath: variant('edge.json', (p) => { p.clips[0].outSec = 1.0; }), outDir }).clips[0].lenSec, 1);

  // GC3: 컴프 길이는 frameCount / fps 이상(5프레임 = 0.208333…초를 반올림으로 자르지 않는다)
  const five = loadContext({ planPath: variant('five.json', (p) => { p.clips = [{ id: 'P', file: 'clips/C3.png', durationSec: 5 / 24 }]; }), outDir });
  assert.equal(five.comp.frameCount, 5);
  assert.ok(five.comp.duration >= 5 / 24 && five.comp.duration - 5 / 24 < 2e-6, `duration ${five.comp.duration}`);
  const part = loadContext({ planPath: variant('part.json', (p) => { p.clips = [{ id: 'P', file: 'clips/C3.png', durationSec: 0.21 }]; }), outDir });
  assert.equal(part.comp.frameCount, 6, '프레임 일부도 한 프레임으로 센다');
  assert.ok(part.comp.duration >= part.comp.frameCount / 24 - 1e-9);

  // GC5: 램프 source 범위(ratio는 0~1, sec는 원본 영상 길이 안)
  assert.throws(() => loadContext({ planPath: variant('r_ratio.json', (p) => { p.clips[0].speedRamp = { unit: 'ratio', keys: [{ at: 0, source: 0 }, { at: 1, source: 1.5 }] }; }), outDir }), /ratio 모드에서 0~1/);
  assert.throws(() => loadContext({ planPath: variant('r_sec.json', (p) => { p.clips[0].speedRamp = { unit: 'sec', keys: [{ at: 0, source: 0 }, { at: 1, source: 2 }] }; }), outDir }), /원본 영상 범위\(0~1초\) 밖/);
  assert.equal(loadContext({ planPath: variant('r_ok.json', (p) => { p.clips[0].speedRamp = { unit: 'sec', keys: [{ at: 0, source: 0 }, { at: 1, source: 1 }] }; }), outDir }).clips[0].speedRamp.keys.length, 2);

  // GC6: 컷표가 null · 숫자거나 컷이 없으면 막고, 최상위 배열 컷표는 받는다
  const sheetPlan = (name, sheet) => { fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(sheet)); return variant(`plan_${name}.json`, (p) => { delete p.clips; p.cutSheet = `${name}.json`; p.clipsDir = 'clips'; }); };
  assert.throws(() => loadContext({ planPath: sheetPlan('sheet_null', null), outDir }), /최상위는 객체나 배열/);
  assert.throws(() => loadContext({ planPath: sheetPlan('sheet_num', 7), outDir }), /최상위는 객체나 배열/);
  assert.throws(() => loadContext({ planPath: sheetPlan('sheet_empty', {}), outDir }), /컷을 찾지 못했습니다/);
  assert.deepEqual(loadContext({ planPath: sheetPlan('sheet_arr', [{ cut: 'C1', in: 0, out: 0.5 }]), outDir }).clips.map((c) => c.id), ['C1']);

  // GC9: 자동 모드 판별에서 깨진 계획 JSON을 '--패스 필요'로 가리지 않는다
  const broken = path.join(dir, 'broken.json');
  fs.writeFileSync(broken, '{ "version": 1, "clips": [');
  assert.throws(() => loadContext({ planPath: broken, outDir }), (e) => /JSON으로 읽지 못했습니다/.test(e.message) && !/--패스/.test(e.message));

  // GC7: 블렌더 패스의 모든 파일 이름 · 확장자를 전수 검사한다
  const bp = tmp('gc7');
  makeExrPass(path.join(bp, 'pass'), { ext: 'png', bitDepth: 8, frames: 3 });
  const manPath = path.join(bp, 'pass', 'manifest.json');
  const man = JSON.parse(fs.readFileSync(manPath, 'utf8'));
  fs.copyFileSync(path.join(bp, 'pass', 'beauty', 'frame_0002.png'), path.join(bp, 'pass', 'beauty', 'frame_0002.exr'));
  fs.writeFileSync(manPath, JSON.stringify({ ...man, passes: { ...man.passes, beauty: { ...man.passes.beauty, files: ['beauty/frame_0001.png', 'beauty/frame_0002.exr', 'beauty/frame_0003.png'] } } }));
  assert.throws(() => loadContext({ planPath: blenderPlan(bp), passDir: path.join(bp, 'pass'), outDir: bp }), /beauty 패스에 확장자가 섞여/);
  fs.copyFileSync(path.join(bp, 'pass', 'beauty', 'frame_0003.png'), path.join(bp, 'pass', 'beauty', 'f_3.png'));
  fs.writeFileSync(manPath, JSON.stringify({ ...man, passes: { ...man.passes, beauty: { ...man.passes.beauty, files: ['beauty/frame_0001.png', 'beauty/frame_0002.png', 'beauty/f_3.png'] } } }));
  assert.throws(() => loadContext({ planPath: blenderPlan(bp), passDir: path.join(bp, 'pass'), outDir: bp }), /frame_####\.png 또는 frame_####\.exr여야 합니다: beauty\/f_3\.png/);
  fs.writeFileSync(manPath, JSON.stringify(man));
  const bjsx = buildJsx(loadContext({ planPath: blenderPlan(bp), passDir: path.join(bp, 'pass'), outDir: bp }));
  // GC8: EXR 데이터 패스 로그는 importFootage가 성공한 뒤에 남긴다
  assert.ok(bjsx.indexOf('importFootage(DATA.paths.depth, "depth", true, AlphaMode.IGNORE)') < bjsx.indexOf('데이터 패스 depth(EXR)'));
  assert.ok(bjsx.indexOf('importFootage(DATA.paths.mask, "mask", true, AlphaMode.IGNORE)') < bjsx.indexOf('데이터 패스 mask(EXR)'));

  // GD2: 편집 · 룩 · 할레이션 · 비네팅 · 그레인 · 오버레이 · 패럴랙스 · 가이드 오디오 레이어를 모두 0초에 놓는다
  const ctx = loadContext({ planPath: basePlan, outDir });
  const jsx = buildJsx(ctx);
  assert.equal(validateJsx(jsx, { mode: 'ai-direct' }).ok, true);
  const aiBody = jsx.slice(jsx.indexOf('var C = DATA.comp, E = DATA.effects, L = DATA.look'));
  for (const v of ['editLayer', 'plLayer', 'look', 'hal', 'vg', 'gr', 'go', 'ra']) {
    const made = new RegExp(`var ${v} = main\\.layers\\.(add|addSolid)\\([^\\n]*\\);\\n\\s*${v}\\.startTime = 0;`);
    assert.match(aiBody, made, `${v}.startTime = 0이 레이어를 만든 바로 다음 줄에 없다`);
  }

  // GD3: 32bpc면 ADBE Noise2가 먼저, 8/16bpc면 ADBE Add Grain이 먼저
  const orderLine = /var grainOrder = [^\n]*;/.exec(jsx)[0];
  for (const [bpc, first] of [[32, 'ADBE Noise2'], [16, 'ADBE Add Grain'], [8, 'ADBE Add Grain']]) assert.equal(vm.runInNewContext(`${orderLine} grainOrder[0]`, { C: { bitsPerChannel: bpc } }), first, `${bpc}bpc`);

  // GD4: 그레인 오버레이 시간 재배치는 마지막 프레임에 키를 찍고 그 뒤(빈 프레임) 키를 지운 뒤 loopOut
  const loopSrc = /go\.timeRemapEnabled = true;[\s\S]*?go\.outPoint = C\.duration;/.exec(jsx)[0];
  const keys = [0, 1];
  const rm = { get numKeys() { return keys.length; }, keyTime: (k) => keys[k - 1], removeKey: (k) => { keys.splice(k - 1, 1); }, setValueAtTime: (t) => { if (!keys.some((x) => Math.abs(x - t) < 1e-9)) { keys.push(t); keys.sort((a, b) => a - b); } }, expression: '' };
  const go = { property: () => rm };
  vm.runInNewContext(loopSrc, { go, goItem: { duration: 1, frameDuration: 1 / 24 }, C: { fps: 24, duration: 3 }, Math });
  assert.deepEqual(keys, [0, 1 - 1 / 24], '끝 키는 마지막 프레임(빈 프레임 아님)');
  assert.equal(rm.expression, "loopOut('cycle')");
  assert.equal(go.outPoint, 3);

  // GD5: 주석으로 위장한 필수 단계 · opticalFlow 가드는 통과하지 못한다(문자열 속 // 는 그대로 둔다)
  assert.equal(stripComments('var a = "// x"; // y\nb(); /* c */'), 'var a = "// x"; \nb();  ');
  const fakeGuard = jsx.replace('if (CL.opticalFlow) {', '// if (CL.opticalFlow) {\n    if (true) {');
  const vg = validateJsx(fakeGuard, { mode: 'ai-direct' });
  assert.equal(vg.ok, false);
  assert.ok(vg.errors.some((e) => e.includes('if (CL.opticalFlow)')), vg.errors.join('\n'));
  const fakeMute = jsx.replace('ra.audioEnabled = false;', '// ra.audioEnabled = false;');
  assert.ok(validateJsx(fakeMute, { mode: 'ai-direct' }).errors.some((e) => e.includes('참고 오디오 음소거')));
  const unguarded = jsx.replace('    warn("opticalFlow 활성 컷(', '    cl.frameBlendingType = FrameBlendingType.PIXEL_MOTION;\n    warn("opticalFlow 활성 컷(');
  assert.ok(validateJsx(unguarded, { mode: 'ai-direct' }).errors.some((e) => e.includes('가드 안에만')), '가드 밖 PIXEL_MOTION도 잡는다');
});
