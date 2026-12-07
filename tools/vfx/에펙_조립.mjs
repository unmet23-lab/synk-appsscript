#!/usr/bin/env node
// 에펙 조립 — 블렌더 패스(beauty · depth · mask · camera.json)를 애프터이펙트 프로젝트로 자동 조립하고 백그라운드로 렌더한다.
//
//   node tools/vfx/에펙_조립.mjs --점검 [--json] [--실행확인]
//   node tools/vfx/에펙_조립.mjs --샘플계획 <vfx_계획.json> [--덮어쓰기]
//   node tools/vfx/에펙_조립.mjs --계획 <vfx_계획.json> --패스 <블렌더_출력폴더> --밖 <출력폴더> [--드라이런] [--프리뷰] [--프리뷰없음] [--제한 900] [--mfr 80] [--json]
//   node tools/vfx/에펙_조립.mjs --계획 <ai직결_계획.json> --밖 <출력폴더> [--모드 ai직결] [--드라이런] [--json]   (AI 영상 컷 직결 마감, 패스 불필요)
//   node tools/vfx/에펙_조립.mjs --샘플계획 <파일> --모드 ai직결
//
// AI 직결 원칙: 32bpc Float + Rec.709 선형 작업공간 · 효과는 matchName으로 추가 · Optical Flow는 컷별 opticalFlow: true일 때만 ·
//               AE에서는 최종 오디오를 섞지 않는다(referenceAudio는 가이드 레이어 · 음소거, 합본은 마감레일.mjs의 FFmpeg).
//
// 흐름: 계획 · manifest · camera.json 검증 → 조립.jsx(ExtendScript) 생성과 정적 검사
//       → (AE가 있고 드라이런이 아니면) AfterFX.exe -noui -r 조립.jsx 로 .aep를 짓고 aerender로 렌더
//       → (AE가 없거나 --프리뷰면) ffmpeg로 beauty + 배경 + 글로우 · 깊이 흐림 · 색수차 · 비네팅 · 3D 자막 대체 프리뷰
//
// 환경 변수: SYNK_AE_ROOT(“Adobe After Effects *” 폴더들이 있는 곳, 기본 C:\Program Files\Adobe),
//           SYNK_AE_DIR(AfterFX.exe가 있는 Support Files 폴더를 바로 지정), SYNK_FFMPEG_EXE
//
// 좌표 규칙은 tools/vfx/블렌더_패스내보내기.py와 같다: AE = (cx + Bx·s, cy − Bz·s, By·s), Orientation = Rx·Ry·Rz.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');

export class VfxError extends Error {
  constructor(problems, code = 2) {
    const list = Array.isArray(problems) ? problems : [problems];
    super(list.join('\n'));
    this.problems = list;
    this.exitCode = code;
  }
}

// ─────────────────────────────── 좌표 계산 ───────────────────────────────
const r6 = (x) => { const v = Math.round(Number(x) * 1e6) / 1e6; return Object.is(v, -0) ? 0 : v; };
const deg = (r) => (r * 180) / Math.PI;
const rad = (d) => (d * Math.PI) / 180;

/** 블렌더 방향 벡터 → AE 방향 벡터: (x, y, z) → (x, −z, y). 행렬식 +1인 회전이라 거울 뒤집기가 없다. */
export function blenderToAeVec(v) { return [Number(v[0]), -Number(v[2]), Number(v[1])]; }

/** 블렌더 월드 위치(미터) → AE 3D 위치(픽셀, 원점은 컴프 왼쪽 위). */
export function blenderToAePosition(loc, width, height, pxPerM = 100) {
  const [x, y, z] = blenderToAeVec(loc);
  return [width / 2 + x * pxPerM, height / 2 + y * pxPerM, z * pxPerM];
}

/** AE 월드에서 본 레이어 축(u, v, w)으로 Orientation [a, b, c](도)를 구한다. R = Rx(a)·Ry(b)·Rz(c). */
export function aeOrientationFromAxes(u, v, w) {
  const sinb = Math.max(-1, Math.min(1, w[0]));
  const b = Math.asin(sinb), cosb = Math.cos(b);
  let a, c;
  if (Math.abs(cosb) > 1e-6) { c = -Math.atan2(v[0], u[0]); a = -Math.atan2(w[1], w[2]); }
  else { a = (sinb < 0 ? -1 : 1) * Math.atan2(u[1], v[1]); c = 0; }
  return [r6(deg(a)), r6(deg(b)), r6(deg(c))];
}

/** 블렌더 카메라 월드 회전 3x3(열 = 로컬 축) → AE 카메라 Orientation. 블렌더는 −Z를 보고 +Y가 위, AE는 +Z를 보고 +Y가 아래. */
export function blenderCameraToAeOrientation(rot3) {
  const col = (j) => [rot3[0][j], rot3[1][j], rot3[2][j]];
  const neg = (a) => a.map((x) => -x);
  return aeOrientationFromAxes(blenderToAeVec(col(0)), blenderToAeVec(neg(col(1))), blenderToAeVec(neg(col(2))));
}

export function horizontalFilmMm(sensorW, sensorH, fit, width, height) {
  const f = String(fit || 'AUTO').toUpperCase();
  if (f === 'AUTO') return width >= height ? sensorW : (sensorW * width) / height;
  if (f === 'HORIZONTAL') return sensorW;
  return (sensorH * width) / height;
}
export const aeZoomPx = (focalMm, filmWmm, width) => r6((width * focalMm) / filmWmm);

const matMul = (A, B) => A.map((row, i) => B[0].map((_, j) => row.reduce((s, _x, k) => s + A[i][k] * B[k][j], 0)));
/** AE Orientation(도) → 회전 행렬(열 = 레이어 로컬 축, AE 월드). */
export function aeRotationMatrix([ax, ay, az]) {
  const [a, b, c] = [rad(ax), rad(ay), rad(az)];
  const Rx = [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
  const Ry = [[Math.cos(b), 0, Math.sin(b)], [0, 1, 0], [-Math.sin(b), 0, Math.cos(b)]];
  const Rz = [[Math.cos(c), -Math.sin(c), 0], [Math.sin(c), Math.cos(c), 0], [0, 0, 1]];
  return matMul(matMul(Rx, Ry), Rz);
}

/** AE 카메라(위치 · Orientation · Zoom)로 AE 3D 점을 화면 픽셀에 투영한다. 카메라 뒤면 null. */
export function projectAe(camFrame, aePos, width, height) {
  const R = aeRotationMatrix(camFrame.aeOrientation);
  const d = [0, 1, 2].map((i) => aePos[i] - camFrame.aePosition[i]);
  const l = [0, 1, 2].map((j) => R[0][j] * d[0] + R[1][j] * d[1] + R[2][j] * d[2]); // Rᵀ·d
  if (l[2] <= 1e-6) return null;
  return { x: width / 2 + (camFrame.aeZoomPx * l[0]) / l[2], y: height / 2 + (camFrame.aeZoomPx * l[1]) / l[2], depthPx: l[2] };
}

/** 블렌더 원래 투영(검증용): 카메라 위치 · 회전 · 초점거리 · 필름 폭으로 월드 점을 화면 픽셀에. */
export function projectBlender({ location, rot3, focalMm, filmWmm }, worldPos, width, height) {
  const d = [0, 1, 2].map((i) => worldPos[i] - location[i]);
  const l = [0, 1, 2].map((j) => rot3[0][j] * d[0] + rot3[1][j] * d[1] + rot3[2][j] * d[2]);
  const depth = -l[2];
  if (depth <= 1e-9) return null;
  const k = (focalMm / filmWmm) * width;
  return { x: width / 2 + (k * l[0]) / depth, y: height / 2 - (k * l[1]) / depth };
}

// ─────────────────────────────── 계획 ───────────────────────────────
/** 무인 렌더 PC에 동기화되지 않는 Adobe Fonts(Typekit) 계열. 걸리면 aerender가 대체 글꼴로 조용히 바꾼다. */
export const ADOBE_FONT_RE = /adobe|typekit|myriad|source\s*han|acumin|minion|garamond\s*premier|proxima\s*nova|futura\s*pt|din\s*2014|neue\s*haas/i;

export const EFFECT_KEYS = ['glow', 'depthBlur', 'chromaticAberration', 'vignette', 'motionBlur', 'speedRamp'];

export function samplePlan() {
  return {
    version: 1,
    title: 'PULSE 아티팩트 스펙터클 샘플',
    comp: { name: 'PULSE_VFX', bgColor: [0.02, 0.02, 0.035] },
    background: null,
    texts: [
      { anchor: 'AE_Title', text: 'PULSE', fontSize: 46, font: 'SUIT-Heavy', color: [1, 1, 1], tracking: 60, billboard: true, offsetPx: [0, 0, 0] },
      { anchor: 'AE_Logo', text: 'SYNK', fontSize: 16, font: 'SUIT-Heavy', color: [0.7, 0.95, 1], tracking: 200, billboard: true, offsetPx: [0, 0, 0] },
    ],
    effects: {
      glow: { enabled: true, threshold: 55, radius: 40, intensity: 1.1 },
      depthBlur: { enabled: true, radius: 12, focalDistance: 0.6, invert: false },
      chromaticAberration: { enabled: true, amountPx: 2.5 },
      vignette: { enabled: true, amount: 0.45, featherPx: 260 },
      motionBlur: { enabled: true, shutterAngle: 180, shutterPhase: -90 },
      speedRamp: { enabled: false, unit: 'ratio', keys: [{ at: 0, source: 0 }, { at: 0.35, source: 0.2 }, { at: 0.75, source: 0.45 }, { at: 1, source: 1 }] },
    },
    output: { file: 'PULSE_VFX.mov', renderSettingsTemplate: 'Best Settings', outputModuleTemplate: 'High Quality' },
    _설명: {
      background: '배경 영상이나 그림을 쓰려면 {"file": "bg.mp4"}처럼 적는다. 경로는 이 계획 파일 기준이다.',
      texts: 'anchor는 camera.json anchors의 이름(블렌더에서 AE_로 시작하는 빈 물체)이다. fontSize는 3D 공간의 픽셀이라 기본 단위(100px = 1m)에서 46이면 글자 높이가 약 0.46m다. billboard는 글자가 늘 카메라를 본다.',
      speedRamp: 'unit이 ratio면 at · source를 컴프 길이의 0~1 비율로, sec면 초로 적는다.',
      output: 'mp4로 받으려면 file을 .mp4로, outputModuleTemplate을 "H.264 - Match Render Settings - 15 Mbps"로 바꾼다.',
    },
  };
}

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isVec = (x, n) => Array.isArray(x) && x.length === n && x.every(isNum);
const inRange = (x, lo, hi) => isNum(x) && x >= lo && x <= hi;

/** 계획 파일 폴더 기준으로 자산 경로를 푼다(절대 경로면 그대로). */
export function resolveFile(baseDir, file) { return path.resolve(baseDir, String(file)); }

export function readJson(file, label) {
  if (!fs.existsSync(file)) throw new VfxError(`${label} 파일이 없습니다: ${file}`);
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) { throw new VfxError(`${label}을 JSON으로 읽지 못했습니다(${file}): ${e.message}`); }
}

/** 블렌더 패스 프레임 파일 이름: 8 · 16비트 PNG 또는 OpenEXR(32비트 Float). */
export const PASS_FILE_RE = /^frame_\d{4}\.(png|exr)$/i;
export const DEFAULT_WORKING_SPACE = 'Rec.709 Gamma 2.4';
export const AI_CLIP_RE = /\.(mp4|mov|mkv|webm|png|jpe?g)$/i;
const AI_IMAGE_RE = /\.(png|jpe?g)$/i;
const AUDIO_RE = /\.(wav|mp3|m4a)$/i;
const FINAL_AUDIO_RE = /\.(wav|mp3|m4a|aac|flac)$/i;
export const AI_CLIP_EXTS = ['.mp4', '.mov', '.mkv', '.webm', '.png', '.jpg', '.jpeg'];
export const OPTICAL_FLOW_WARNING = (id) => `opticalFlow 활성 컷(${id}): AI 경계 왜곡 여부를 반드시 육안 확인하세요`;

/** --모드 값 → 'ai-direct' | 'blender' | null(자동). */
export function normalizeMode(mode) {
  if (mode === undefined || mode === null || mode === '') return null;
  const m = String(mode).trim().toLowerCase();
  if (['ai-direct', 'ai직결', 'ai', 'aidirect', 'ai_direct'].includes(m)) return 'ai-direct';
  if (['blender', '블렌더'].includes(m)) return 'blender';
  throw new VfxError(`모르는 모드: ${mode}(ai직결 · ai-direct 또는 blender)`);
}

/** 계획 객체가 AI 직결 꼴인가(mode: 'ai-direct' · clips 배열 · cutSheet). */
export const isAiDirectPlan = (P) => !!(P && typeof P === 'object' && !Array.isArray(P) && (P.mode === 'ai-direct' || Array.isArray(P.clips) || P.cutSheet));

/** 계획 파일을 읽어 AI 직결 꼴인지 본다. 못 읽으면 false(원래 블렌더 검증이 정확한 오류를 낸다). */
export function isAiDirectPlanFile(planPath) {
  try { return isAiDirectPlan(JSON.parse(fs.readFileSync(path.resolve(planPath), 'utf8').replace(/^﻿/, ''))); } catch { return false; }
}

/** comp.bitsPerChannel(8 · 16 · 32) · workingSpace · linearizeWorkingSpace 검사(두 모드 공통). */
function checkCompColor(comp, problems) {
  if (comp.bitsPerChannel !== undefined && ![8, 16, 32].includes(comp.bitsPerChannel)) problems.push(`계획 comp.bitsPerChannel은 8 · 16 · 32 중 하나여야 합니다(지금: ${JSON.stringify(comp.bitsPerChannel)}).`);
  if (comp.workingSpace !== undefined && (typeof comp.workingSpace !== 'string' || !comp.workingSpace.trim() || comp.workingSpace.length > 200)) problems.push('계획 comp.workingSpace는 비어 있지 않은 문자열이어야 합니다(예: "Rec.709 Gamma 2.4").');
  if (comp.linearizeWorkingSpace !== undefined && typeof comp.linearizeWorkingSpace !== 'boolean') problems.push('계획 comp.linearizeWorkingSpace는 true 또는 false여야 합니다.');
}

export const PROBE_TIMEOUT_MS = 15_000;

/**
 * ffprobe로 영상 스트림 길이(초)를 읽는다. 컨테이너(format) 길이는 오디오가 더 길면 영상보다 길게 나오므로
 * 첫 영상 스트림(v:0) duration을 먼저 보고, 없을 때만 format=duration으로 폴백한다(12-07 GC2 · GC10). 못 읽으면 null.
 */
export function probeVideoDuration(file, { env = process.env, spawnImpl = spawnSync } = {}) {
  const bin = env.SYNK_FFPROBE_EXE || 'ffprobe';
  const read = (args) => {
    const r = spawnImpl(bin, ['-v', 'error', ...args, '-of', 'default=nw=1:nk=1', path.resolve(file)], { encoding: 'utf8', windowsHide: true, timeout: PROBE_TIMEOUT_MS });
    if (!r || r.error || r.status !== 0) return null;
    const v = Number(String(r.stdout || '').trim().split(/\r?\n/)[0]);
    return Number.isFinite(v) && v > 0 ? v : null;
  };
  return read(['-select_streams', 'v:0', '-show_entries', 'stream=duration']) ?? read(['-show_entries', 'format=duration']);
}
/** 예전 이름(같은 동작). */
export const probeDurationSec = probeVideoDuration;

/** 컷표(.json)에서 컷 줄을 뽑는다: detail[{cut, in, out, dur}] · cuts · clips · seq[[cut, t, …]] 순으로 찾는다. */
export function cutSheetRows(sheet) {
  if (!sheet || typeof sheet !== 'object') return [];
  const pick = Array.isArray(sheet) ? sheet : Array.isArray(sheet.detail) ? sheet.detail : Array.isArray(sheet.cuts) ? sheet.cuts : Array.isArray(sheet.clips) ? sheet.clips : null;
  if (pick) {
    return pick.filter((r) => r && typeof r === 'object').map((r) => ({
      id: r.cut ?? r.id ?? r.컷 ?? null,
      inSec: r.inSec ?? r.in, outSec: r.outSec ?? r.out, durationSec: r.durationSec ?? r.dur,
      opticalFlow: r.opticalFlow, speedRamp: r.speedRamp, file: r.file,
    }));
  }
  if (Array.isArray(sheet.seq)) return sheet.seq.filter((r) => Array.isArray(r) && r.length).map((r) => ({ id: r[0] }));
  return [];
}

function findClipFile(dir, id) {
  for (const ext of AI_CLIP_EXTS) { const f = path.join(dir, `${id}${ext}`); if (fs.existsSync(f)) return f; }
  return null;
}

/** AI 직결 계획을 검증해 조립 문맥을 만든다(블렌더 manifest · camera.json 없이). */
export function loadAiDirectContext({ planPath, outDir, probeDuration = (f) => probeDurationSec(f) } = {}) {
  const problems = [];
  if (!planPath) problems.push('--계획 <vfx_계획.json>이 필요합니다.');
  if (!outDir) problems.push('--밖 <출력 폴더>가 필요합니다.');
  if (problems.length) throw new VfxError(problems);
  planPath = path.resolve(planPath); outDir = path.resolve(outDir);
  const plan = readJson(planPath, '계획(vfx_계획.json)');
  const P = plan && typeof plan === 'object' && !Array.isArray(plan) ? plan : null;
  if (!P) throw new VfxError('계획 파일의 최상위는 객체여야 합니다.');
  const planDir = path.dirname(planPath);
  const warnings = [];
  if (P.version !== 1) problems.push(`계획 version은 1이어야 합니다(지금: ${JSON.stringify(P.version)}).`);
  if (P.mode !== undefined && P.mode !== 'ai-direct') problems.push(`AI 직결 계획의 mode는 "ai-direct"여야 합니다(지금: ${JSON.stringify(P.mode)}).`);

  const comp = P.comp || {};
  if (typeof comp.name !== 'string' || !comp.name.trim()) problems.push('계획 comp.name(컴포지션 이름)이 필요합니다.');
  else if (comp.name.length > 100) problems.push('계획 comp.name은 100자 이하여야 합니다.');
  for (const k of ['width', 'height']) if (!(Number.isInteger(comp[k]) && comp[k] >= 16 && comp[k] <= 8192)) problems.push(`계획 comp.${k}는 16~8192 정수여야 합니다(AI 직결은 패스가 없어 직접 적습니다).`);
  if (!inRange(comp.fps, 1, 240)) problems.push('계획 comp.fps는 1~240 숫자여야 합니다.');
  if (comp.bgColor !== undefined && !(isVec(comp.bgColor, 3) && comp.bgColor.every((c) => inRange(c, 0, 1)))) problems.push('계획 comp.bgColor는 0~1 숫자 세 개여야 합니다.');
  checkCompColor(comp, problems);
  const fps = isNum(comp.fps) && comp.fps > 0 ? comp.fps : 24;

  // 선택 파일(계획 폴더 기준)
  const optFile = (value, label, re, extLabel) => {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string' || !value.trim()) { problems.push(`계획 ${label}는 파일 경로 문자열이어야 합니다.`); return null; }
    if (!re.test(value)) { problems.push(`계획 ${label} 확장자는 ${extLabel}여야 합니다: ${value}`); return null; }
    const abs = resolveFile(planDir, value);
    if (!fs.existsSync(abs)) { problems.push(`${label} 파일이 없습니다: ${abs}`); return null; }
    return abs;
  };
  const templateAep = optFile(P.templateAep, 'templateAep', /\.aep$/i, '.aep');
  const lookPresetFfx = optFile(P.lookPresetFfx, 'lookPresetFfx', /\.ffx$/i, '.ffx');
  const referenceAudio = optFile(P.referenceAudio, 'referenceAudio', AUDIO_RE, '.wav · .mp3 · .m4a');
  const finalAudio = optFile(P.finalAudio, 'finalAudio', FINAL_AUDIO_RE, '.wav · .mp3 · .m4a · .aac · .flac');
  // 템플릿 .aep가 출력 .aep(<밖>/<comp.name>.aep)와 같은 파일이면 원본 템플릿을 덮어쓰게 된다(12-07 GC1).
  if (templateAep && typeof comp.name === 'string' && comp.name.trim()) {
    const outAep = path.resolve(outDir, `${comp.name.trim()}.aep`);
    const norm = (p) => (process.platform === 'win32' || process.platform === 'darwin' ? path.resolve(p).toLowerCase() : path.resolve(p));
    if (norm(templateAep) === norm(outAep)) problems.push(`templateAep가 출력 .aep(${comp.name.trim()}.aep)와 같은 파일입니다. 원본 템플릿을 덮어쓰지 않도록 --밖 폴더나 comp.name을 바꿔 주세요.`);
  }

  // 컷: clips 배열 또는 컷표 + clipsDir
  let rawClips = [];
  let cutSheetFile = null;
  if (Array.isArray(P.clips)) rawClips = P.clips;
  else if (P.cutSheet) {
    if (typeof P.cutSheet !== 'string') problems.push('계획 cutSheet는 컷표 .json 경로여야 합니다.');
    else {
      cutSheetFile = resolveFile(planDir, P.cutSheet);
      if (!fs.existsSync(cutSheetFile)) problems.push(`컷표 파일이 없습니다: ${cutSheetFile}`);
      else {
        let sheet = null, sheetRead = false;
        try { sheet = readJson(cutSheetFile, '컷표'); sheetRead = true; } catch (e) { problems.push(...e.problems); }
        const clipsDir = typeof P.clipsDir === 'string' && P.clipsDir ? resolveFile(planDir, P.clipsDir) : path.dirname(cutSheetFile);
        const flowSet = new Set(Array.isArray(P.opticalFlowCuts) ? P.opticalFlowCuts.map(String) : []);
        const rows = cutSheetRows(sheet);
        // null · 숫자 · 문자열 컷표나 컷이 0개인 컷표는 조용히 0초 컴프가 되지 않게 막는다(12-07 GC6)
        if (sheetRead && (sheet === null || typeof sheet !== 'object')) problems.push(`컷표 JSON의 최상위는 객체나 배열이어야 합니다(지금: ${sheet === null ? 'null' : typeof sheet}).`);
        else if (sheetRead && !rows.length) problems.push('컷표에서 컷을 찾지 못했습니다(detail · cuts · clips · seq 중 하나가 필요합니다).');
        rawClips = rows.map((r) => {
          const id = r.id === null || r.id === undefined ? '' : String(r.id);
          const file = r.file ? resolveFile(clipsDir, r.file) : (id ? findClipFile(clipsDir, id) : null);
          return { id, file: file || path.join(clipsDir, `${id || '?'}.mp4`), inSec: r.inSec, outSec: r.outSec, durationSec: r.durationSec, speedRamp: r.speedRamp, opticalFlow: r.opticalFlow === true || flowSet.has(id) ? true : r.opticalFlow };
        });
      }
    }
  } else problems.push('AI 직결 계획에는 clips 배열 또는 cutSheet(컷표 .json)가 필요합니다.');
  if (Array.isArray(P.clips) && !P.clips.length) problems.push('계획 clips가 비어 있습니다.');
  if (rawClips.length > 500) problems.push(`컷은 최대 500개입니다(지금 ${rawClips.length}개).`);

  const clips = [];
  const ids = new Set();
  let t = 0;
  rawClips.slice(0, 500).forEach((c, i) => {
    const at = `계획 clips[${i}]`;
    if (!c || typeof c !== 'object' || Array.isArray(c)) { problems.push(`${at}: 객체여야 합니다.`); return; }
    const id = c.id === undefined || c.id === null ? `C${i + 1}` : String(c.id);
    if (!id.trim() || id.length > 60) problems.push(`${at}.id는 1~60자여야 합니다.`);
    if (ids.has(id)) problems.push(`${at}.id "${id}"가 겹칩니다.`);
    ids.add(id);
    let file = null;
    if (typeof c.file !== 'string' || !c.file.trim()) problems.push(`${at}.file(컷 영상 · 그림)이 필요합니다.`);
    else if (!AI_CLIP_RE.test(c.file)) problems.push(`${at}.file 확장자는 .mp4 · .mov · .mkv · .webm · .png · .jpg 중 하나여야 합니다: ${path.basename(c.file)}`);
    else {
      file = resolveFile(planDir, c.file);
      if (!fs.existsSync(file)) { problems.push(`컷 ${id} 파일이 없습니다: ${file}`); file = null; }
    }
    const isImage = !!(file && AI_IMAGE_RE.test(file));
    const inSec = c.inSec ?? 0;
    if (!isNum(inSec) || inSec < 0) problems.push(`${at}.inSec는 0 이상 숫자여야 합니다.`);
    if (c.outSec !== undefined && c.outSec !== null && !(isNum(c.outSec) && isNum(inSec) && c.outSec > inSec)) problems.push(`${at}.outSec는 inSec보다 큰 숫자여야 합니다.`);
    if (c.durationSec !== undefined && c.durationSec !== null && !(isNum(c.durationSec) && c.durationSec > 0 && c.durationSec <= 3600)) problems.push(`${at}.durationSec는 0 초과 3600 이하여야 합니다.`);
    if (c.opticalFlow !== undefined && c.opticalFlow !== null && typeof c.opticalFlow !== 'boolean') problems.push(`${at}.opticalFlow는 true 또는 false여야 합니다.`);
    let lenSec = null;
    const in0 = isNum(inSec) ? inSec : 0;
    // 영상 컷은 outSec · durationSec를 명시해도 원본 영상 스트림 길이를 읽어 원본 밖을 잘라 쓰지 않는지 본다(12-07 GC4)
    const sourceDuration = file && !isImage ? probeDuration(file) : null;
    if (isNum(c.durationSec) && c.durationSec > 0) lenSec = c.durationSec;
    else if (isNum(c.outSec) && isNum(inSec) && c.outSec > inSec) lenSec = c.outSec - inSec;
    else if (isImage) { lenSec = 2; warnings.push(`컷 ${id}는 그림이라 durationSec가 없어 2초로 둡니다.`); }
    else if (file) {
      if (isNum(sourceDuration) && sourceDuration > in0) lenSec = sourceDuration - in0;
      else problems.push(`${at}: 컷 길이를 알 수 없습니다(durationSec 또는 outSec를 적거나 ffprobe를 설치해 주세요).`);
    }
    if (file && !isImage && isNum(lenSec)) {
      if (isNum(sourceDuration)) {
        if (in0 + lenSec > sourceDuration + 0.05) problems.push(`${at}: inSec(${r6(in0)}초) + 길이(${r6(lenSec)}초) = ${r6(in0 + lenSec)}초가 원본 영상 길이(${r6(sourceDuration)}초)를 넘습니다(원본 밖은 빈 화면 · 마지막 프레임 정지가 됩니다).`);
      } else warnings.push(`컷 ${id}: 원본 영상 길이를 ffprobe로 읽지 못해 inSec · outSec · durationSec가 원본 안인지 확인하지 못했습니다.`);
    }
    // 컷 속도 램프: unit sec면 at은 컷 안 시각(초), source는 원본 영상 시각(초). ratio면 둘 다 0~1.
    let speedRamp = null;
    if (c.speedRamp !== undefined && c.speedRamp !== null && c.speedRamp.enabled !== false) {
      const s = c.speedRamp, unit = s.unit || 'sec';
      if (!['ratio', 'sec'].includes(unit)) problems.push(`${at}.speedRamp.unit은 ratio 또는 sec여야 합니다.`);
      const keys = Array.isArray(s.keys) ? s.keys : [];
      if (keys.length < 2) problems.push(`${at}.speedRamp.keys는 2개 이상이어야 합니다.`);
      const len = isNum(lenSec) ? lenSec : 0;
      const srcLen = isNum(c.outSec) && isNum(inSec) ? c.outSec - inSec : len;
      // sec 모드의 source는 원본 영상 시각이다: 원본 길이를 알면 [0, 원본 길이], 모르면 [0, inSec + 길이] 안이어야 한다(12-07 GC5)
      const srcMax = isNum(sourceDuration) ? sourceDuration : in0 + Math.max(len, srcLen);
      const ks = [];
      keys.forEach((k, j) => {
        if (!k || !isNum(k.at) || !isNum(k.source)) { problems.push(`${at}.speedRamp.keys[${j}]에 at · source 숫자가 필요합니다.`); return; }
        if (unit === 'ratio' && (k.source < 0 || k.source > 1)) problems.push(`${at}.speedRamp.keys[${j}].source는 ratio 모드에서 0~1이어야 합니다(지금: ${k.source}).`);
        const kat = unit === 'ratio' ? k.at * len : k.at;
        const ksrc = unit === 'ratio' ? in0 + k.source * srcLen : k.source;
        if (kat < -1e-9 || kat > len + 1e-6 || ksrc < -1e-9) problems.push(`${at}.speedRamp.keys[${j}]가 컷 길이(${r6(len)}초) 밖입니다.`);
        else if (unit === 'sec' && ksrc > srcMax + 1e-6) problems.push(`${at}.speedRamp.keys[${j}].source(${r6(ksrc)}초)가 원본 영상 범위(0~${r6(srcMax)}초) 밖입니다.`);
        if (ks.length && kat <= ks[ks.length - 1].atSec) problems.push(`${at}.speedRamp.keys[${j}].at은 앞 키보다 커야 합니다.`);
        ks.push({ atSec: r6(kat), sourceSec: r6(ksrc) });
      });
      speedRamp = { keys: ks };
      if (isImage) problems.push(`${at}: 그림 컷에는 speedRamp를 쓸 수 없습니다.`);
    }
    const opticalFlow = c.opticalFlow === true;
    if (opticalFlow) warnings.push(OPTICAL_FLOW_WARNING(id));
    clips.push({ id, file, isImage, inSec: isNum(inSec) ? r6(inSec) : 0, outSec: isNum(c.outSec) ? r6(c.outSec) : null, lenSec: isNum(lenSec) ? r6(lenSec) : 0, startSec: r6(t), speedRamp, opticalFlow });
    t += isNum(lenSec) ? lenSec : 0;
  });
  // 컴프 길이는 frameCount / fps 이상으로 올린다. 반올림으로 frameCount / fps보다 짧아지면 AE가 마지막 프레임을 잃는다(12-07 GC3).
  const frameCount = Math.max(1, Math.ceil(t * fps - 1e-6));
  const duration = Math.ceil(Math.max(t, frameCount / fps) * 1e6 - 1e-6) / 1e6;
  if (clips.length && !(t > 0)) problems.push('컷 길이의 합이 0초입니다.');
  if (!clips.length && !problems.length) problems.push('AI 직결 계획에서 컷을 하나도 찾지 못했습니다(clips 또는 cutSheet를 확인해 주세요).');

  // 룩(모두 matchName으로 붙인다): 노출(ADBE Exposure2) · 할레이션(2단 ADBE Glo2) · 그레인(ADBE Add Grain / ADBE Noise2)
  const L = P.look && typeof P.look === 'object' && !Array.isArray(P.look) ? P.look : {};
  if (P.look !== undefined && P.look !== null && L !== P.look) problems.push('계획 look은 객체여야 합니다.');
  for (const k of Object.keys(L)) if (!['exposure', 'halation', 'grain'].includes(k)) problems.push(`모르는 look "${k}"입니다(쓸 수 있는 것: exposure, halation, grain).`);
  const lon = (k) => L[k] && typeof L[k] === 'object' && L[k].enabled !== false;
  const look = {};
  if (lon('exposure')) {
    look.exposure = { stops: L.exposure.stops ?? 0 };
    if (!inRange(look.exposure.stops, -10, 10)) problems.push('look.exposure.stops는 -10~10이어야 합니다.');
  }
  if (lon('halation')) {
    const h = L.halation;
    look.halation = { threshold: h.threshold ?? 90, radius: h.radius ?? 24, intensity: h.intensity ?? 0.18 };
    if (!inRange(look.halation.threshold, 0, 100)) problems.push('look.halation.threshold는 0~100(%)이어야 합니다.');
    if (!inRange(look.halation.radius, 0, 1000)) problems.push('look.halation.radius는 0~1000이어야 합니다.');
    if (!inRange(look.halation.intensity, 0, 20)) problems.push('look.halation.intensity는 0~20이어야 합니다.');
  }
  let grainOverlay = null;
  if (lon('grain')) {
    const g = L.grain;
    look.grain = { intensity: g.intensity ?? 0.4, size: g.size ?? 1, overlayOpacity: g.overlayOpacity ?? 35, overEndcard: g.overEndcard === undefined ? false : g.overEndcard };
    // 기본(false)은 엔드카드 아래에 그레인을 깔아 벡터 로고 · 부제를 깨끗하게 둔다. true일 때만 그레인이 엔드카드까지 덮는다(12-07).
    if (typeof look.grain.overEndcard !== 'boolean') problems.push('look.grain.overEndcard는 true 또는 false여야 합니다.');
    if (!inRange(look.grain.intensity, 0, 10)) problems.push('look.grain.intensity는 0~10이어야 합니다.');
    if (!inRange(look.grain.size, 0.1, 10)) problems.push('look.grain.size는 0.1~10이어야 합니다.');
    if (!inRange(look.grain.overlayOpacity, 0, 100)) problems.push('look.grain.overlayOpacity는 0~100이어야 합니다.');
    grainOverlay = optFile(g.grainOverlayFile, 'look.grain.grainOverlayFile', /\.(mp4|mov|mkv|webm|png|jpe?g)$/i, '.mp4 · .mov · .mkv · .webm · .png · .jpg');
  }

  if (Array.isArray(P.texts) && P.texts.length) problems.push('AI 직결 모드에는 3D 카메라 앵커가 없어 texts를 쓸 수 없습니다(엔드카드 subtitle을 쓰세요).');
  if (P.effects && P.effects.chromaticAberration && P.effects.chromaticAberration.enabled !== false) problems.push('chromaticAberration은 블렌더 패스 모드 전용입니다(AI 직결에서는 끄세요).');
  if (P.background) warnings.push('AI 직결 모드는 background를 쓰지 않습니다(첫 컷이 바탕입니다).');
  const dims = { width: comp.width, height: comp.height, fps };
  const { effects, endcard, parallaxLayers, output, outFileName } = parsePlanCommon(P, { planDir, dims, duration, anchorNames: new Set(), hasDepth: false, depthMissingMsg: 'AI 직결 모드에는 depth 패스가 없어 depthBlur를 쓸 수 없습니다.', problems });
  if (problems.length) throw new VfxError(problems);
  if (/\.mp4$/i.test(outFileName) && !/h\.?264|h\.?265|hevc/i.test(output.outputModuleTemplate || '')) warnings.push('mp4로 받으려면 outputModuleTemplate을 H.264 템플릿으로 지정하세요(지정하지 않으면 aerender가 거부할 수 있습니다).');
  const opticalFlowCuts = clips.filter((c) => c.opticalFlow).map((c) => c.id);

  return {
    mode: 'ai-direct', planPath, passDir: null, outDir, plan: P, manifest: null, camera: null, warnings,
    comp: {
      name: comp.name.trim(), width: comp.width, height: comp.height, fps, frameCount, duration, bgColor: comp.bgColor || [0, 0, 0],
      bitsPerChannel: comp.bitsPerChannel ?? 32, workingSpace: comp.workingSpace ?? DEFAULT_WORKING_SPACE, linearizeWorkingSpace: comp.linearizeWorkingSpace ?? true,
    },
    passFiles: {}, background: null, texts: [], effects, endcard, parallaxLayers,
    clips, opticalFlowCuts, look, cutSheet: cutSheetFile,
    files: { templateAep, lookPresetFfx, referenceAudio, finalAudio, grainOverlay },
    output: { file: outFileName, renderSettingsTemplate: output.renderSettingsTemplate || null, outputModuleTemplate: output.outputModuleTemplate || null },
  };
}

/** AI 영상 직결 샘플 계획(컷 영상 → 32bpc 선형 룩 → 납품). */
export function sampleAiDirectPlan() {
  return {
    version: 1,
    mode: 'ai-direct',
    title: 'PULSE AI 직결 마감 샘플',
    comp: { name: 'PULSE_AI', width: 1920, height: 1080, fps: 24, bgColor: [0, 0, 0], bitsPerChannel: 32, workingSpace: DEFAULT_WORKING_SPACE, linearizeWorkingSpace: true },
    clips: [
      { id: 'C1', file: 'clips/C1.mp4', inSec: 0, outSec: 2.5 },
      { id: 'C2', file: 'clips/C2.mp4', inSec: 0.2, durationSec: 2, opticalFlow: false },
      { id: 'C3', file: 'clips/C3.mp4', inSec: 0, outSec: 3, speedRamp: { unit: 'ratio', keys: [{ at: 0, source: 0 }, { at: 0.5, source: 0.25 }, { at: 1, source: 1 }] } },
    ],
    templateAep: null,
    lookPresetFfx: null,
    referenceAudio: null,
    finalAudio: null,
    look: {
      exposure: { enabled: true, stops: 0.05 },
      halation: { enabled: true, threshold: 90, radius: 24, intensity: 0.18 },
      grain: { enabled: true, intensity: 0.4, size: 1, overlayOpacity: 25, grainOverlayFile: null },
    },
    effects: {
      glow: { enabled: false, threshold: 60, radius: 40, intensity: 1 },
      vignette: { enabled: true, amount: 0.35 },
      motionBlur: { enabled: false, shutterAngle: 180, shutterPhase: -90 },
      speedRamp: { enabled: false, unit: 'ratio', keys: [{ at: 0, source: 0 }, { at: 1, source: 1 }] },
    },
    endcard: null,
    parallaxLayers: [],
    output: { file: 'PULSE_AI.mov', renderSettingsTemplate: 'Best Settings', outputModuleTemplate: 'High Quality' },
    _설명: {
      clips: 'file은 이 계획 파일 기준 경로다. 컷표를 쓰려면 clips 대신 "cutSheet": "컷표.json", "clipsDir": "clips"로 적으면 컷 ID별 <컷>.mp4를 찾는다.',
      opticalFlow: 'AI 영상은 Optical Flow(픽셀 모션) 경계 왜곡이 잦아 기본은 끈다. 꼭 필요한 컷만 opticalFlow: true로 켜고 육안 확인한다.',
      templateAep: '사람이 다듬은 마스터 .aep를 주면 그 프로젝트를 열고 comp.name과 같은 컴프에 소재를 얹는다(원본 .aep는 덮어쓰지 않는다).',
      lookPresetFfx: '.ffx 룩 프리셋을 주면 LOOK_마스터 어저스트먼트 레이어에 applyPreset으로 넣는다(한국어 UI의 LUT 경로 문제를 피한다).',
      referenceAudio: '박자 확인용 가이드다. AE에서는 가이드 레이어 · 음소거로만 얹고 최종 오디오는 finalAudio로 FFmpeg가 합친다.',
      comp: 'AI 직결은 32bpc Float · Rec.709 Gamma 2.4 선형 작업공간이 기본이다.',
    },
  };
}

/** 효과 · 엔드카드 · 패럴랙스 · 출력 검증(블렌더 · AI 직결 공통). problems에 문제를 쌓고 정돈된 값을 돌려준다. */
function parsePlanCommon(P, { planDir, dims, duration, anchorNames, hasDepth, depthMissingMsg, problems }) {
  const comp = P.comp || {};
  const E = P.effects && typeof P.effects === 'object' ? P.effects : {};
  for (const k of Object.keys(E)) if (!EFFECT_KEYS.includes(k)) problems.push(`모르는 효과 "${k}"입니다(쓸 수 있는 것: ${EFFECT_KEYS.join(', ')}).`);
  const on = (k) => E[k] && E[k].enabled !== false;
  const effects = {};
  if (on('glow')) {
    const g = E.glow;
    effects.glow = { threshold: g.threshold ?? 60, radius: g.radius ?? 40, intensity: g.intensity ?? 1 };
    if (!inRange(effects.glow.threshold, 0, 100)) problems.push('glow.threshold는 0~100(%)이어야 합니다.');
    if (!inRange(effects.glow.radius, 0, 1000)) problems.push('glow.radius는 0~1000이어야 합니다.');
    if (!inRange(effects.glow.intensity, 0, 20)) problems.push('glow.intensity는 0~20이어야 합니다.');
  }
  if (on('depthBlur')) {
    const d = E.depthBlur;
    effects.depthBlur = { radius: d.radius ?? 10, focalDistance: d.focalDistance ?? 0.5, invert: !!d.invert };
    if (!hasDepth) problems.push(depthMissingMsg);
    if (!inRange(effects.depthBlur.radius, 0, 500)) problems.push('depthBlur.radius는 0~500이어야 합니다.');
    if (!inRange(effects.depthBlur.focalDistance, 0, 1)) problems.push('depthBlur.focalDistance는 0(먼 곳)~1(가까운 곳)이어야 합니다.');
  }
  if (on('chromaticAberration')) {
    effects.chromaticAberration = { amountPx: E.chromaticAberration.amountPx ?? 2 };
    if (!inRange(effects.chromaticAberration.amountPx, 0, 100)) problems.push('chromaticAberration.amountPx는 0~100이어야 합니다.');
  }
  if (on('vignette')) {
    effects.vignette = { amount: E.vignette.amount ?? 0.4, featherPx: E.vignette.featherPx ?? Math.round(Math.min(dims.width || 1000, dims.height || 1000) * 0.25) };
    if (!inRange(effects.vignette.amount, 0, 1)) problems.push('vignette.amount는 0~1이어야 합니다.');
    if (!inRange(effects.vignette.featherPx, 0, 5000)) problems.push('vignette.featherPx는 0~5000이어야 합니다.');
  }
  if (on('motionBlur')) {
    effects.motionBlur = { shutterAngle: E.motionBlur.shutterAngle ?? 180, shutterPhase: E.motionBlur.shutterPhase ?? -90 };
    if (!inRange(effects.motionBlur.shutterAngle, 0, 720)) problems.push('motionBlur.shutterAngle은 0~720이어야 합니다.');
    if (!inRange(effects.motionBlur.shutterPhase, -360, 360)) problems.push('motionBlur.shutterPhase는 -360~360이어야 합니다.');
  }
  if (on('speedRamp')) {
    const s = E.speedRamp, unit = s.unit || 'ratio';
    if (!['ratio', 'sec'].includes(unit)) problems.push('speedRamp.unit은 ratio 또는 sec여야 합니다.');
    const keys = Array.isArray(s.keys) ? s.keys : [];
    if (keys.length < 2) problems.push('speedRamp.keys는 2개 이상이어야 합니다.');
    const last = Math.max(0, duration - 1 / (dims.fps || 24));
    const conv = (x) => (unit === 'ratio' ? x * last : x);
    const ks = [];
    keys.forEach((k, i) => {
      if (!k || !isNum(k.at) || !isNum(k.source)) { problems.push(`speedRamp.keys[${i}]에 at · source 숫자가 필요합니다.`); return; }
      const at = conv(k.at), src = conv(k.source);
      if (at < -1e-9 || at > last + 1e-6 || src < -1e-9 || src > last + 1e-6) problems.push(`speedRamp.keys[${i}]가 컴프 길이(${last.toFixed(3)}초) 밖입니다.`);
      if (ks.length && at <= ks[ks.length - 1].atSec) problems.push(`speedRamp.keys[${i}].at은 앞 키보다 커야 합니다.`);
      ks.push({ atSec: r6(at), sourceSec: r6(src) });
    });
    effects.speedRamp = { keys: ks };
  }

  const isColor = (c) => isVec(c, 3) && c.every((x) => inRange(x, 0, 1));
  const checkAnchor = (a, at) => {
    if (a === undefined || a === null) return null;
    if (typeof a !== 'string' || !anchorNames.has(a)) { problems.push(`${at}.anchor "${a}"가 camera.json anchors에 없습니다(있는 것: ${[...anchorNames].join(', ') || '없음'}).`); return null; }
    return a;
  };

  // 엔드카드: 3D 벡터(.svg · .ai) 로고. 연속 래스터화로 크게 키워도 가장자리가 깨지지 않는다.
  let endcard = null;
  if (P.endcard !== undefined && P.endcard !== null) {
    const ec = P.endcard, at = '계획 endcard';
    if (typeof ec !== 'object' || Array.isArray(ec)) problems.push(`${at}는 객체여야 합니다.`);
    else {
      let file = null;
      if (typeof ec.file !== 'string' || !ec.file.trim()) problems.push(`${at}.file(.svg 또는 .ai 벡터 파일)이 필요합니다.`);
      else if (!/\.(svg|ai)$/i.test(ec.file)) problems.push(`${at}.file 확장자는 .svg 또는 .ai여야 합니다: ${ec.file}`);
      else {
        file = resolveFile(planDir, ec.file);
        if (!fs.existsSync(file)) problems.push(`엔드카드 파일이 없습니다: ${file}`);
      }
      const startSec = ec.startSec ?? 0, fadeInSec = ec.fadeInSec ?? 0.3, scalePct = ec.scalePct ?? 100;
      const lastFrameSec = Math.max(0, duration - 1 / (dims.fps || 24));
      if (!isNum(startSec) || startSec < 0 || !(startSec < duration)) problems.push(`${at}.startSec는 0 이상, 컴프 길이(${r6(duration)}초) 미만이어야 합니다.`);
      else if (!(startSec <= lastFrameSec + 1e-6)) problems.push(`${at}.startSec(${startSec}초)가 마지막 프레임 시각(${r6(lastFrameSec)}초)보다 늦어 엔드카드가 한 프레임도 나오지 않습니다.`);
      // 마지막 프레임에서 페이드인을 시작하면 그 프레임의 불투명도가 0이라 한 프레임도 보이지 않는다
      else if (isNum(fadeInSec) && fadeInSec > 0 && !(startSec < lastFrameSec - 1e-6)) problems.push(`${at}.fadeInSec을 쓰려면 startSec이 마지막 프레임보다 앞이어야 합니다(startSec ${startSec}초 · 마지막 프레임 ${r6(lastFrameSec)}초). 마지막 프레임에서 시작하려면 fadeInSec을 0으로 두세요.`);
      if (!inRange(fadeInSec, 0, duration)) problems.push(`${at}.fadeInSec는 0~컴프 길이(${r6(duration)}초)여야 합니다.`);
      if (!isNum(scalePct) || scalePct <= 0 || scalePct > 1000) problems.push(`${at}.scalePct는 0 초과 1000 이하여야 합니다.`);
      for (const k of ['threeD', 'collapseTransformation']) if (ec[k] !== undefined && typeof ec[k] !== 'boolean') problems.push(`${at}.${k}는 true 또는 false여야 합니다.`);
      const anchor = checkAnchor(ec.anchor, at);
      if (ec.anchor !== undefined && ec.anchor !== null && ec.threeD === false) problems.push('endcard.anchor를 쓸 때는 threeD가 true여야 합니다.');
      let offsetPx = ec.offsetPx ?? [0, 0, 0];
      if (isVec(offsetPx, 2)) offsetPx = [offsetPx[0], offsetPx[1], 0];
      else if (!isVec(offsetPx, 3)) { problems.push(`${at}.offsetPx는 숫자 두 개 또는 세 개여야 합니다.`); offsetPx = [0, 0, 0]; }
      let glow = null;
      if (ec.glow !== undefined && ec.glow !== null) {
        if (typeof ec.glow !== 'object' || Array.isArray(ec.glow)) problems.push(`${at}.glow는 객체여야 합니다.`);
        else {
          glow = { threshold: ec.glow.threshold ?? 60, radius: ec.glow.radius ?? 40, intensity: ec.glow.intensity ?? 1 };
          if (!inRange(glow.threshold, 0, 100)) problems.push(`${at}.glow.threshold는 0~100(%)이어야 합니다.`);
          if (!inRange(glow.radius, 0, 1000)) problems.push(`${at}.glow.radius는 0~1000이어야 합니다.`);
          if (!inRange(glow.intensity, 0, 20)) problems.push(`${at}.glow.intensity는 0~20이어야 합니다.`);
        }
      }
      let subtitle = null;
      if (ec.subtitle !== undefined && ec.subtitle !== null) {
        if (typeof ec.subtitle !== 'string' || !ec.subtitle.length) problems.push(`${at}.subtitle은 비어 있지 않은 문자열이어야 합니다.`);
        else subtitle = ec.subtitle;
      }
      const subtitleSize = ec.subtitleSize ?? 40, subtitleColor = ec.subtitleColor ?? [1, 1, 1];
      if (!inRange(subtitleSize, 1, 1000)) problems.push(`${at}.subtitleSize는 1~1000이어야 합니다.`);
      if (!isColor(subtitleColor)) problems.push(`${at}.subtitleColor는 0~1 숫자 세 개여야 합니다.`);
      if (ec.subtitleFont !== undefined && ec.subtitleFont !== null && typeof ec.subtitleFont !== 'string') problems.push(`${at}.subtitleFont는 문자열이어야 합니다.`);
      else if (typeof ec.subtitleFont === 'string' && ADOBE_FONT_RE.test(ec.subtitleFont)) problems.push(`${at}.subtitleFont "${ec.subtitleFont}"는 Adobe Fonts 계열이라 무인 렌더에서 대체 글꼴로 바뀝니다. 저장소에 있는 글꼴(SUIT 등)을 쓰세요.`);
      endcard = {
        file, startSec, fadeInSec, scalePct, threeD: ec.threeD !== false, collapseTransformation: ec.collapseTransformation !== false,
        anchor, offsetPx, glow, subtitle, subtitleSize, subtitleColor, subtitleFont: ec.subtitleFont || null,
      };
    }
  }

  // 2.5D 패럴랙스: 누끼 딴 투명 PNG를 3D 공간 깊이별로 놓는다(포토샵 PSD 없이).
  const parallaxLayers = [];
  if (P.parallaxLayers !== undefined && P.parallaxLayers !== null) {
    if (!Array.isArray(P.parallaxLayers)) problems.push('계획 parallaxLayers는 배열이어야 합니다.');
    else if (P.parallaxLayers.length > 20) problems.push(`계획 parallaxLayers는 최대 20개입니다(지금 ${P.parallaxLayers.length}개).`);
    else P.parallaxLayers.forEach((L, i) => {
      const at = `계획 parallaxLayers[${i}]`;
      if (!L || typeof L !== 'object' || Array.isArray(L)) { problems.push(`${at}: 객체여야 합니다.`); return; }
      let file = null;
      if (typeof L.file !== 'string' || !L.file.trim()) problems.push(`${at}.file(투명 .png 또는 .webp)이 필요합니다.`);
      else if (!/\.(png|webp)$/i.test(L.file)) problems.push(`${at}.file 확장자는 .png 또는 .webp여야 합니다: ${L.file}`);
      else {
        file = resolveFile(planDir, L.file);
        if (!fs.existsSync(file)) problems.push(`패럴랙스 파일이 없습니다: ${file}`);
      }
      const zOffsetPx = L.zOffsetPx ?? 0, scalePct = L.scalePct ?? 100, opacity = L.opacity ?? 100, offsetPx = L.offsetPx ?? [0, 0];
      if (!inRange(zOffsetPx, -50000, 50000)) problems.push(`${at}.zOffsetPx는 -50000~50000이어야 합니다.`);
      if (!isNum(scalePct) || scalePct <= 0 || scalePct > 1000) problems.push(`${at}.scalePct는 0 초과 1000 이하여야 합니다.`);
      if (!inRange(opacity, 0, 100)) problems.push(`${at}.opacity는 0~100이어야 합니다.`);
      if (!isVec(offsetPx, 2)) problems.push(`${at}.offsetPx는 숫자 두 개 [x, y]여야 합니다.`);
      if (L.name !== undefined && L.name !== null && typeof L.name !== 'string') problems.push(`${at}.name은 문자열이어야 합니다.`);
      const anchor = checkAnchor(L.anchor, at);
      parallaxLayers.push({ name: L.name || `parallax_${i + 1}`, file, zOffsetPx, scalePct, opacity, offsetPx: isVec(offsetPx, 2) ? offsetPx : [0, 0], anchor, motionBlur: L.motionBlur !== false });
    });
  }

  const output = P.output || {};
  const outFileName = output.file || `${comp.name || 'VFX'}.mov`;
  if (!/\.(mov|mp4|avi)$/i.test(outFileName)) problems.push(`output.file 확장자는 .mov · .mp4 · .avi 중 하나여야 합니다: ${outFileName}`);
  if (/[\\/]/.test(outFileName)) problems.push('output.file에는 폴더 없이 파일 이름만 적습니다(출력 폴더는 --밖).');

  return { effects, endcard, parallaxLayers, output, outFileName, comp };
}

/** 계획 · manifest · camera.json을 함께 검증하고, 조립에 쓸 정돈된 문맥을 돌려준다. 문제가 있으면 모두 모아 VfxError. */
export function loadContext({ planPath, passDir, outDir, mode, probeDuration } = {}) {
  const wanted = normalizeMode(mode);
  // AI 직결: --모드 ai직결이거나 계획에 mode: 'ai-direct' · clips · cutSheet가 있으면 블렌더 패스 없이 조립한다
  if (wanted === 'ai-direct') return loadAiDirectContext({ planPath, outDir, probeDuration });
  // 자동 판별: 계획 JSON이 깨졌으면 '--패스 필요'로 가리지 않고 JSON 파싱 오류를 바로 알린다(12-07 GC9)
  if (wanted !== 'blender' && planPath && fs.existsSync(path.resolve(planPath))) {
    if (isAiDirectPlan(readJson(path.resolve(planPath), '계획(vfx_계획.json)'))) return loadAiDirectContext({ planPath, outDir, probeDuration });
  }
  const problems = [];
  if (!planPath) problems.push('--계획 <vfx_계획.json>이 필요합니다.');
  if (!passDir) problems.push('--패스 <블렌더 출력 폴더>가 필요합니다.');
  if (!outDir) problems.push('--밖 <출력 폴더>가 필요합니다.');
  if (problems.length) throw new VfxError(problems);
  planPath = path.resolve(planPath); passDir = path.resolve(passDir); outDir = path.resolve(outDir);
  if (!fs.existsSync(passDir)) throw new VfxError(`패스 폴더가 없습니다: ${passDir}`);
  const plan = readJson(planPath, '계획(vfx_계획.json)');
  const manifest = readJson(path.join(passDir, 'manifest.json'), 'manifest.json');
  const camFile = path.join(passDir, typeof manifest.camera === 'string' ? manifest.camera : 'camera.json');
  const camera = readJson(camFile, 'camera.json');

  // manifest
  for (const k of ['width', 'height', 'fps', 'frameCount', 'frameStart', 'frameEnd']) if (!isNum(manifest[k])) problems.push(`manifest.json: ${k} 숫자가 없습니다.`);
  const passes = manifest.passes || {};
  if (!passes.beauty || !Array.isArray(passes.beauty.files) || !passes.beauty.files.length) problems.push('manifest.json: beauty 패스 파일 목록이 없습니다.');
  const passFiles = {};
  for (const name of ['beauty', 'depth', 'mask']) {
    const p = passes[name];
    if (!p) continue;
    if (!Array.isArray(p.files)) { problems.push(`manifest.json: ${name}.files가 배열이 아닙니다.`); continue; }
    if (isNum(manifest.frameCount) && p.files.length !== manifest.frameCount) problems.push(`manifest.json: ${name} 프레임 수 ${p.files.length}개가 frameCount ${manifest.frameCount}와 다릅니다.`);
    const missing = p.files.filter((f) => !fs.existsSync(path.join(passDir, f)));
    if (missing.length) problems.push(`${name} 패스 파일 ${missing.length}개가 없습니다(첫째: ${missing[0]}).`);
    const first = p.files[0];
    // 첫 파일만이 아니라 모든 파일이 frame_####.(png|exr)이고 첫 파일과 확장자가 같아야 한다(12-07 GC7)
    const firstExt = first ? path.extname(String(first)).toLowerCase() : '';
    const badName = p.files.find((f) => typeof f !== 'string' || !PASS_FILE_RE.test(path.basename(f)));
    if (badName !== undefined) problems.push(`${name} 파일 이름은 frame_####.png 또는 frame_####.exr여야 합니다: ${badName}`);
    else {
      const mixed = p.files.find((f) => path.extname(f).toLowerCase() !== firstExt);
      if (mixed !== undefined) problems.push(`${name} 패스에 확장자가 섞여 있습니다(첫 파일 ${firstExt}, 다른 파일 ${path.extname(mixed)}): ${mixed}`);
    }
    const ext = first && /\.exr$/i.test(first) ? 'exr' : 'png';
    passFiles[name] = { ext, first: first ? path.join(passDir, first) : null, pattern: path.join(passDir, p.dir || name, `frame_%04d.${ext}`), count: p.files.length, files: p.files.map((rel) => path.join(passDir, rel)), dir: first ? path.dirname(path.join(passDir, first)) : path.join(passDir, p.dir || name) };
  }

  // camera
  for (const k of ['width', 'height', 'fps', 'frameStart', 'frameEnd']) {
    if (!isNum(camera[k])) problems.push(`camera.json: ${k} 숫자가 없습니다.`);
    else if (isNum(manifest[k]) && Math.abs(camera[k] - manifest[k]) > 1e-6) problems.push(`camera.json ${k}(${camera[k]})가 manifest.json(${manifest[k]})과 다릅니다.`);
  }
  const frames = Array.isArray(camera.frames) ? camera.frames : [];
  if (!frames.length) problems.push('camera.json: frames가 비어 있습니다.');
  if (isNum(manifest.frameCount) && frames.length && frames.length !== manifest.frameCount) problems.push(`camera.json 프레임 ${frames.length}개가 frameCount ${manifest.frameCount}와 다릅니다.`);
  frames.forEach((f, i) => {
    if (problems.length > 40) return;
    if (!isVec(f.aePosition, 3) || !isVec(f.aeOrientation, 3) || !isNum(f.aeZoomPx) || !isNum(f.timeSec)) problems.push(`camera.json frames[${i}]: aePosition · aeOrientation · aeZoomPx · timeSec 중 빠진 값이 있습니다.`);
  });
  const anchors = Array.isArray(camera.anchors) ? camera.anchors : [];
  const anchorNames = new Set(anchors.map((a) => a && a.name));
  anchors.forEach((a, i) => { if (!a || typeof a.name !== 'string' || !isVec(a.aePos, 3)) problems.push(`camera.json anchors[${i}]: name과 aePos[3]이 필요합니다.`); });

  // plan
  const P = plan && typeof plan === 'object' && !Array.isArray(plan) ? plan : null;
  if (!P) throw new VfxError([...problems, '계획 파일의 최상위는 객체여야 합니다.']);
  if (P.version !== 1) problems.push(`계획 version은 1이어야 합니다(지금: ${JSON.stringify(P.version)}).`);
  const comp = P.comp || {};
  if (typeof comp.name !== 'string' || !comp.name.trim()) problems.push('계획 comp.name(컴포지션 이름)이 필요합니다.');
  else if (comp.name.length > 100) problems.push('계획 comp.name은 100자 이하여야 합니다.');
  if (comp.width !== undefined && comp.width !== manifest.width) problems.push(`계획 comp.width(${comp.width})가 패스 해상도(${manifest.width})와 다릅니다.`);
  if (comp.height !== undefined && comp.height !== manifest.height) problems.push(`계획 comp.height(${comp.height})가 패스 해상도(${manifest.height})와 다릅니다.`);
  if (comp.fps !== undefined && Math.abs(comp.fps - manifest.fps) > 1e-6) problems.push(`계획 comp.fps(${comp.fps})가 패스 fps(${manifest.fps})와 다릅니다.`);
  if (comp.bgColor !== undefined && !(isVec(comp.bgColor, 3) && comp.bgColor.every((c) => inRange(c, 0, 1)))) problems.push('계획 comp.bgColor는 0~1 숫자 세 개여야 합니다.');
  checkCompColor(comp, problems);

  let background = null;
  if (P.background) {
    const f = P.background.file;
    if (typeof f !== 'string' || !f) problems.push('계획 background.file이 비어 있습니다.');
    else {
      const abs = path.resolve(path.dirname(planPath), f);
      if (!fs.existsSync(abs)) problems.push(`배경 파일이 없습니다: ${abs}`);
      background = { file: abs, isImage: /\.(png|jpe?g|tiff?|exr|psd|webp)$/i.test(abs), loop: P.background.loop !== false };
    }
  }

  const texts = [];
  if (P.texts !== undefined && !Array.isArray(P.texts)) problems.push('계획 texts는 배열이어야 합니다.');
  (Array.isArray(P.texts) ? P.texts : []).forEach((t, i) => {
    const at = `계획 texts[${i}]`;
    if (!t || typeof t !== 'object') { problems.push(`${at}: 객체여야 합니다.`); return; }
    if (typeof t.text !== 'string' || !t.text.length) problems.push(`${at}.text가 비어 있습니다.`);
    if (typeof t.anchor !== 'string' || !anchorNames.has(t.anchor)) problems.push(`${at}.anchor "${t.anchor}"가 camera.json anchors에 없습니다(있는 것: ${[...anchorNames].join(', ') || '없음'}).`);
    if (t.fontSize !== undefined && !inRange(t.fontSize, 1, 2000)) problems.push(`${at}.fontSize는 1~2000이어야 합니다.`);
    if (t.color !== undefined && !(isVec(t.color, 3) && t.color.every((c) => inRange(c, 0, 1)))) problems.push(`${at}.color는 0~1 숫자 세 개여야 합니다.`);
    if (t.offsetPx !== undefined && !isVec(t.offsetPx, 3)) problems.push(`${at}.offsetPx는 숫자 세 개여야 합니다.`);
    texts.push({ anchor: t.anchor, text: String(t.text ?? ''), fontSize: t.fontSize ?? 100, font: t.font || null, color: t.color || [1, 1, 1], tracking: isNum(t.tracking) ? t.tracking : 0, billboard: t.billboard !== false, offsetPx: t.offsetPx || [0, 0, 0] });
  });

  const duration = isNum(manifest.frameCount) && isNum(manifest.fps) ? manifest.frameCount / manifest.fps : 0;
  const planDir = path.dirname(planPath);
  const { effects, endcard, parallaxLayers, output, outFileName } = parsePlanCommon(P, { planDir, dims: manifest, duration, anchorNames, hasDepth: !!passes.depth, depthMissingMsg: 'depthBlur를 켰는데 패스에 depth가 없습니다(블렌더 내보내기 --패스에 depth를 넣어 주세요).', problems });
  if (problems.length) throw new VfxError(problems);
  const warnings = [];
  if (/\.mp4$/i.test(outFileName) && !/h\.?264|h\.?265|hevc/i.test(output.outputModuleTemplate || '')) warnings.push('mp4로 받으려면 outputModuleTemplate을 H.264 템플릿으로 지정하세요(지정하지 않으면 aerender가 거부할 수 있습니다).');
  const missingDepthMask = ['depth', 'mask'].filter((k) => !passes[k]);
  if (endcard && endcard.anchor && effects.speedRamp) warnings.push('엔드카드가 앵커(3D 컴프)에 붙어 있어 속도 램프의 시간 재배치를 함께 받습니다. startSec · fadeInSec가 원래 시간과 어긋날 수 있으니 확인하세요.');
  if (missingDepthMask.length) warnings.push(`패스에 ${missingDepthMask.join(' · ')}가 없어 해당 레이어를 빼고 조립합니다.`);
  // OpenEXR beauty면 32bpc Float + Rec.709 선형 작업공간이 기본이다. 8 · 16비트 PNG는 예전 그대로(작업공간을 건드리지 않는다).
  const beautyExr = !!(passFiles.beauty && passFiles.beauty.ext === 'exr');
  const pngBits = (passes.beauty && passes.beauty.bitDepth === 8) ? 8 : 16;
  const color = {};
  if (beautyExr || comp.workingSpace !== undefined || comp.linearizeWorkingSpace !== undefined) {
    color.workingSpace = comp.workingSpace ?? DEFAULT_WORKING_SPACE;
    color.linearizeWorkingSpace = comp.linearizeWorkingSpace ?? beautyExr;
  }
  if (beautyExr) warnings.push(...['depth', 'mask'].filter((k) => passFiles[k] && passFiles[k].ext === 'exr').map((k) => `${k} EXR은 데이터 패스라 색변환에서 제외합니다(AlphaMode.IGNORE).`));

  return {
    mode: 'blender', planPath, passDir, outDir, plan: P, manifest, camera, warnings,
    comp: {
      name: comp.name.trim(), width: manifest.width, height: manifest.height, fps: manifest.fps,
      // duration은 자르지 않는다: 0.208333처럼 줄이면 AE가 마지막 프레임을 잃는다
      frameCount: manifest.frameCount, duration, bgColor: comp.bgColor || [0, 0, 0],
      bitsPerChannel: comp.bitsPerChannel ?? (beautyExr ? 32 : pngBits), ...color,
    },
    passFiles, background, texts, effects, endcard, parallaxLayers,
    output: { file: outFileName, renderSettingsTemplate: output.renderSettingsTemplate || null, outputModuleTemplate: output.outputModuleTemplate || null },
  };
}

// ─────────────────────────────── ExtendScript 생성 ───────────────────────────────
const fwd = (p) => (p ? String(p).replace(/\\/g, '/') : null);

/** JS 값을 ExtendScript(ES3)에 안전한 리터럴로 쓴다. 비ASCII · 줄 구분자 · </script> 꼴까지 \u로 이스케이프한다. */
export function jsLiteral(value) {
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')).replace(/</g, '\\u003c').replace(/\//g, '\\/');
}

/** 영문 템플릿 이름 → 현지화된 AE(한국어 2027 등)의 실제 이름 후보. 조립.jsx가 target.templates에서 순서대로 찾는다. */
export const AE_TEMPLATE_ALIASES = {
  renderSettings: {
    'Best Settings': ['최고 설정', '최상 설정'],
    'Draft Settings': ['초안 설정'],
    'Current Settings': ['현재 설정'],
  },
  outputModule: {
    'High Quality': ['고품질'],
    'High Quality with Alpha': ['고품질(알파 포함)'],
    'Lossless': ['손실 없음'],
    'Lossless with Alpha': ['알파 포함 무손실'],
    'H.264 - Match Render Settings - 15 Mbps': ['H.264 - 렌더링 일치 설정 - 15Mbps'],
  },
};

const endcardData = (ctx) => (ctx.endcard ? {
  kind: /\.svg$/i.test(ctx.endcard.file || '') ? 'svg' : 'ai',
  startSec: ctx.endcard.startSec, fadeInSec: ctx.endcard.fadeInSec, scalePct: ctx.endcard.scalePct, threeD: ctx.endcard.threeD, collapseTransformation: ctx.endcard.collapseTransformation,
  anchor: ctx.endcard.anchor, offsetPx: ctx.endcard.offsetPx, glow: ctx.endcard.glow, subtitle: ctx.endcard.subtitle, subtitleSize: ctx.endcard.subtitleSize, subtitleColor: ctx.endcard.subtitleColor, subtitleFont: ctx.endcard.subtitleFont,
} : null);
const parallaxData = (ctx) => (ctx.parallaxLayers || []).map((p) => ({ name: p.name, file: fwd(p.file), zOffsetPx: p.zOffsetPx, scalePct: p.scalePct, opacity: p.opacity, offsetPx: p.offsetPx, anchor: p.anchor, motionBlur: p.motionBlur }));

/** AI 직결 조립.jsx DATA. 컷 · 룩 · 템플릿 · 참고 오디오 경로를 싣고, 블렌더 카메라 칸은 없다. */
function buildAiDirectJsxData(ctx) {
  const { comp } = ctx;
  const out = ctx.outDir;
  const F = ctx.files || {};
  return {
    tool: 'tools/vfx/에펙_조립.mjs',
    mode: 'ai-direct',
    title: ctx.plan.title || comp.name,
    comp,
    paths: {
      templateAep: fwd(F.templateAep), lookPresetFfx: fwd(F.lookPresetFfx), referenceAudio: fwd(F.referenceAudio), grainOverlay: fwd(F.grainOverlay),
      endcard: ctx.endcard ? fwd(ctx.endcard.file) : null,
      aep: fwd(path.join(out, `${comp.name}.aep`)),
      output: fwd(path.join(out, ctx.output.file)),
      log: fwd(path.join(out, '조립_로그.txt')),
      result: fwd(path.join(out, '조립_결과.json')),
    },
    clips: ctx.clips.map((c) => ({ id: c.id, file: fwd(c.file), isImage: c.isImage, inSec: c.inSec, lenSec: c.lenSec, startSec: c.startSec, speedRamp: c.speedRamp, opticalFlow: c.opticalFlow === true })),
    opticalFlowCuts: [...(ctx.opticalFlowCuts || [])],
    look: ctx.look || {},
    effects: ctx.effects,
    endcard: endcardData(ctx),
    parallax: parallaxData(ctx),
    output: ctx.output,
    templateAliases: AE_TEMPLATE_ALIASES,
    quitWhenDone: true,
  };
}

export function buildJsxData(ctx) {
  if (ctx.mode === 'ai-direct') return buildAiDirectJsxData(ctx);
  const { comp, camera, effects, texts } = ctx;
  const out = ctx.outDir;
  // 키 시간은 프레임 경계에 정확히 놓는다(반올림한 timeSec은 프레임 사이로 밀릴 수 있다)
  const times = camera.frames.map((f, i) => (isNum(f.frame) && isNum(camera.frameStart) ? (f.frame - camera.frameStart) / comp.fps : i / comp.fps));
  const animated = {};
  for (const a of camera.anchors) {
    if (!a.animated) continue;
    const vals = camera.frames.map((f) => (f.anchorsAePos && f.anchorsAePos[a.name]) || a.aePos);
    animated[a.name] = vals;
  }
  return {
    tool: 'tools/vfx/에펙_조립.mjs',
    title: ctx.plan.title || comp.name,
    comp,
    passExt: { beauty: ctx.passFiles.beauty ? ctx.passFiles.beauty.ext || 'png' : null, depth: ctx.passFiles.depth ? ctx.passFiles.depth.ext || 'png' : null, mask: ctx.passFiles.mask ? ctx.passFiles.mask.ext || 'png' : null },
    paths: {
      beauty: fwd(ctx.passFiles.beauty && ctx.passFiles.beauty.first),
      depth: fwd(ctx.passFiles.depth && ctx.passFiles.depth.first),
      mask: fwd(ctx.passFiles.mask && ctx.passFiles.mask.first),
      background: ctx.background ? fwd(ctx.background.file) : null,
      endcard: ctx.endcard ? fwd(ctx.endcard.file) : null,
      aep: fwd(path.join(out, `${comp.name}.aep`)),
      output: fwd(path.join(out, ctx.output.file)),
      log: fwd(path.join(out, '조립_로그.txt')),
      result: fwd(path.join(out, '조립_결과.json')),
    },
    background: ctx.background ? { isImage: ctx.background.isImage, loop: ctx.background.loop } : null,
    cam: { times, pos: camera.frames.map((f) => f.aePosition.map(r6)), ori: camera.frames.map((f) => f.aeOrientation.map(r6)), zoom: camera.frames.map((f) => r6(f.aeZoomPx)) },
    anchors: camera.anchors.map((a) => ({ name: a.name, pos: a.aePos.map(r6), keys: animated[a.name] || null })),
    texts,
    effects,
    endcard: endcardData(ctx),
    parallax: parallaxData(ctx),
    output: ctx.output,
    templateAliases: AE_TEMPLATE_ALIASES,
    quitWhenDone: true,
  };
}

// ─── 조립.jsx 조각: 블렌더 · AI 직결 본문이 같은 머리(도우미 함수)와 꼬리(저장 · 대기열)를 쓴다 ───
// 작업 색공간: 32bpc Float + Rec.709 선형화. 계획에 workingSpace · linearizeWorkingSpace가 있을 때만 건드린다(PNG 블렌더 계획은 예전 그대로).
const JSX_COLOR = `  if (C.workingSpace) { try { proj.workingSpace = C.workingSpace; say("작업 색공간: " + C.workingSpace); } catch (ews) { warn("작업 색공간 설정 실패: " + C.workingSpace); } }
  if (C.linearizeWorkingSpace !== undefined && C.linearizeWorkingSpace !== null) { try { proj.linearizeWorkingSpace = !!C.linearizeWorkingSpace; say("선형 작업공간: " + (C.linearizeWorkingSpace ? "켬" : "끔")); } catch (elw) { warn("선형 작업공간 설정 실패"); } }`;
const JSX_ENDCARD = `  // ── 엔드카드: 벡터 로고(.svg · .ai)를 연속 래스터화로 선명하게, 앵커가 있으면 3D 카메라를 따른다 ──
  if (DATA.endcard) {
    var EC = DATA.endcard;
    var ecItem = importFootage(DATA.paths.endcard, "ENDCARD_벡터", false, AlphaMode.STRAIGHT);
    ecItem.parentFolder = folder;
    var ecComp = EC.anchor ? inner : main;
    if (EC.kind === "svg") { say("엔드카드 SVG 벡터 임포트(AE 2025 이상 정상 지원)"); }
    var ecLayer = ecComp.layers.add(ecItem, C.duration);
    ecLayer.startTime = 0;
    ecLayer.name = "ENDCARD_로고";
    if (EC.collapseTransformation) { try { ecLayer.collapseTransformation = true; } catch (eCt) { warn("엔드카드 연속 래스터화 실패"); } }
    if (EC.threeD) { ecLayer.threeDLayer = true; }
    var eox = EC.offsetPx[0], eoy = EC.offsetPx[1], eoz = EC.offsetPx[2];
    var ecParent = null, ecPos;
    if (EC.anchor && nulls[EC.anchor]) {
      ecParent = nulls[EC.anchor];
      var ecBase = tr(ecParent, "ADBE Anchor Point").value;
      ecLayer.parent = ecParent;
      ecPos = EC.threeD ? [ecBase[0] + eox, ecBase[1] + eoy, ecBase[2] + eoz] : [ecBase[0] + eox, ecBase[1] + eoy];
    } else {
      ecPos = EC.threeD ? [C.width / 2 + eox, C.height / 2 + eoy, eoz] : [C.width / 2 + eox, C.height / 2 + eoy];
    }
    tr(ecLayer, "ADBE Position").setValue(ecPos);
    tr(ecLayer, "ADBE Scale").setValue(EC.threeD ? [EC.scalePct, EC.scalePct, EC.scalePct] : [EC.scalePct, EC.scalePct]);
    var ecFadeEnd = Math.min(C.duration, EC.startSec + EC.fadeInSec);
    if (EC.startSec > 0) { ecLayer.inPoint = EC.startSec; }
    if (EC.fadeInSec > 0) { var ecOp = tr(ecLayer, "ADBE Opacity"); ecOp.setValuesAtTimes([EC.startSec, ecFadeEnd], [0, 100]); keysLinear(ecOp); }
    if (EC.glow) {
      var ecGlow = addEffect(ecLayer, ["ADBE Glo2"]);
      if (ecGlow) {
        setParam(ecGlow, ["ADBE Glo2-0002", "Glow Threshold", "광선 임계값"], EC.glow.threshold, "Glow Threshold");
        setParam(ecGlow, ["ADBE Glo2-0003", "Glow Radius", "광선 반경"], EC.glow.radius, "Glow Radius");
        setParam(ecGlow, ["ADBE Glo2-0004", "Glow Intensity", "광선 강도"], EC.glow.intensity, "Glow Intensity");
      }
    }
    if (EC.subtitle) {
      var stl = ecComp.layers.addText(EC.subtitle);
      stl.name = "ENDCARD_부제";
      if (EC.threeD) { stl.threeDLayer = true; }
      var stProp = stl.property("ADBE Text Properties").property("ADBE Text Document");
      var stDoc = stProp.value;
      stDoc.fontSize = EC.subtitleSize;
      stDoc.fillColor = EC.subtitleColor;
      stDoc.applyFill = true;
      stDoc.applyStroke = false;
      stDoc.justification = ParagraphJustification.CENTER_JUSTIFY;
      if (EC.subtitleFont) { try { stDoc.font = EC.subtitleFont; } catch (eSf) { warn("글꼴 없음: " + EC.subtitleFont); } }
      stProp.setValue(stDoc);
      tr(stl, "ADBE Anchor Point").expression = "var r = sourceRectAtTime(time, false); [r.left + r.width / 2, r.top + r.height / 2, 0]";
      if (ecParent) { stl.parent = ecParent; }
      var stDrop = ecItem.height * EC.scalePct / 100 / 2 + EC.subtitleSize * 1.2;
      var stPos = [ecPos[0], ecPos[1] + stDrop];
      if (EC.threeD) { stPos.push(ecPos[2]); }
      tr(stl, "ADBE Position").setValue(stPos);
      if (EC.startSec > 0) { stl.inPoint = EC.startSec; }
      if (EC.fadeInSec > 0) { var stOp = tr(stl, "ADBE Opacity"); stOp.setValuesAtTimes([EC.startSec, ecFadeEnd], [0, 100]); keysLinear(stOp); }
    }
    say("엔드카드: " + (EC.anchor ? "3D 컴프 앵커 " + EC.anchor : "최종 컴프 중앙") + ", " + EC.startSec + "초부터");
  }
`;

const JSX_BLENDER_BODY = `  var C = DATA.comp, E = DATA.effects;
  say("SYNK VFX 조립 시작: " + DATA.title + " / " + C.width + "x" + C.height + " " + C.fps + "fps " + C.duration + "초");
  app.newProject();
  var proj = app.project;
  try { proj.bitsPerChannel = C.bitsPerChannel; } catch (eb) { warn("색 깊이 설정 실패"); }
${JSX_COLOR}
  var folder = proj.items.addFolder("SYNK_패스");

  // 3D 컴프(패스 · 카메라 · 널 · 자막)와 최종 컴프(배경 · 속도 램프 · 비네팅)를 나눈다.
  var inner = proj.items.addComp(C.name + "_3D", C.width, C.height, 1.0, C.duration, C.fps);
  var main = proj.items.addComp(C.name, C.width, C.height, 1.0, C.duration, C.fps);
  inner.bgColor = C.bgColor;
  main.bgColor = C.bgColor;

  // ── 시퀀스 임포트(블렌더 PNG 알파는 곧은 알파, OpenEXR 알파는 미리 곱한 알파) ──
  var PX = DATA.passExt || {};
  var beautyItem = importFootage(DATA.paths.beauty, "beauty", true, PX.beauty === "exr" ? AlphaMode.PREMULTIPLIED : AlphaMode.STRAIGHT);
  beautyItem.parentFolder = folder;
  if (PX.beauty === "exr") { say("beauty OpenEXR: 32bpc 선형 장면 값으로 임포트"); }
  var depthLayer = null, maskLayer = null;
  // depth · mask는 색이 아니라 데이터다: AlphaMode.IGNORE로 읽고, EXR이면 임포트가 성공한 뒤에 데이터 패스 색변환 제외(선형 값 그대로)를 로그에 남긴다.
  if (DATA.paths.depth) {
    var depthItem = importFootage(DATA.paths.depth, "depth", true, AlphaMode.IGNORE);
    if (PX.depth === "exr") { say("데이터 패스 depth(EXR): 색변환 제외 - AlphaMode.IGNORE, 선형 값 그대로"); }
    depthItem.parentFolder = folder;
    depthLayer = inner.layers.add(depthItem);
    depthLayer.name = "DEPTH_깊이맵";
    depthLayer.enabled = false;
    depthLayer.guideLayer = true;
  }
  if (DATA.paths.mask) {
    var maskItem = importFootage(DATA.paths.mask, "mask", true, AlphaMode.IGNORE);
    if (PX.mask === "exr") { say("데이터 패스 mask(EXR): 색변환 제외 - AlphaMode.IGNORE, 선형 값 그대로"); }
    maskItem.parentFolder = folder;
    maskLayer = inner.layers.add(maskItem);
    maskLayer.name = "MASK_주인공매트";
    maskLayer.enabled = false;
    maskLayer.guideLayer = true;
  }
  var beauty = inner.layers.add(beautyItem);
  beauty.name = "BEAUTY";

  // ── 효과 스택 ──
  if (E.glow) {
    var glow = addEffect(beauty, ["ADBE Glo2"]);
    if (glow) {
      setParam(glow, ["ADBE Glo2-0002", "Glow Threshold", "광선 임계값"], E.glow.threshold, "Glow Threshold");
      setParam(glow, ["ADBE Glo2-0003", "Glow Radius", "광선 반경"], E.glow.radius, "Glow Radius");
      setParam(glow, ["ADBE Glo2-0004", "Glow Intensity", "광선 강도"], E.glow.intensity, "Glow Intensity");
    }
  }
  if (E.depthBlur && depthLayer) {
    var lens = addEffect(beauty, ["ADBE Camera Lens Blur"]);
    if (lens) {
      setParam(lens, ["ADBE Camera Lens Blur-0001", "Blur Radius", "흐림 반경"], E.depthBlur.radius, "Blur Radius");
      setParam(lens, ["ADBE Camera Lens Blur-0010", "Layer", "레이어"], depthLayer.index, "Blur Map Layer");
      var focalProp = findProp(lens, ["ADBE Camera Lens Blur-0013", "Blur Focal Distance", "흐려진 피사체 거리", "흐림 초점 거리"]);
      if (focalProp) {
        var focalMax = (typeof focalProp.maxValue === "number" && focalProp.maxValue > 1.01) ? focalProp.maxValue : 1;
        var focalVal = focalMax > 1.01 ? Math.round(E.depthBlur.focalDistance * focalMax) : E.depthBlur.focalDistance;
        try { focalProp.setValue(focalVal); } catch (ef2) { warn(lens.name + ": 'Blur Focal Distance' 값 넣기 실패 - " + ef2.toString()); }
      } else {
        warn(lens.name + ": 'Blur Focal Distance' 칸을 찾지 못함");
      }
      setParam(lens, ["ADBE Camera Lens Blur-0014", "Invert Blur Map", "흐림 맵 반전"], E.depthBlur.invert ? 1 : 0, "Invert Blur Map");
    }
  }
  if (E.chromaticAberration) {
    // 색수차: 본판은 초록만, 빨강 판은 조금 크게, 파랑 판은 조금 작게 겹쳐 더한다(방사형 번짐).
    var amt = E.chromaticAberration.amountPx, grow = 100 * amt / (C.width / 2);
    var mixNames = ["ADBE CHANNEL MIXER", "ADBE Channel Mixer"];
    var RR = ["ADBE CHANNEL MIXER-0001", "Red-Red", 1], GG = ["ADBE CHANNEL MIXER-0006", "Green-Green", 6], BB = ["ADBE CHANNEL MIXER-0011", "Blue-Blue", 11];
    var cmG = addEffect(beauty, mixNames);
    if (cmG) {
      setParam(cmG, RR, 0, "Red-Red"); setParam(cmG, BB, 0, "Blue-Blue");
      var red = beauty.duplicate(); red.name = "BEAUTY_빨강";
      var blue = beauty.duplicate(); blue.name = "BEAUTY_파랑";
      var cmR = red.property("ADBE Effect Parade").property(red.property("ADBE Effect Parade").numProperties);
      setParam(cmR, RR, 100, "Red-Red"); setParam(cmR, GG, 0, "Green-Green");
      var cmB = blue.property("ADBE Effect Parade").property(blue.property("ADBE Effect Parade").numProperties);
      setParam(cmB, BB, 100, "Blue-Blue"); setParam(cmB, GG, 0, "Green-Green");
      red.blendingMode = BlendingMode.ADD; blue.blendingMode = BlendingMode.ADD;
      tr(red, "ADBE Scale").setValue([100 + grow, 100 + grow]);
      tr(blue, "ADBE Scale").setValue([100 - grow, 100 - grow]);
      red.moveBefore(beauty); blue.moveBefore(beauty);
    }
  }

  // ── 3D 카메라: camera.json 프레임별 Position · Orientation · Zoom 키 ──
  var cam = inner.layers.addCamera("SYNK_카메라", [C.width / 2, C.height / 2]);
  cam.autoOrient = AutoOrientType.NO_AUTO_ORIENT;
  var cPos = tr(cam, "ADBE Position"), cOri = tr(cam, "ADBE Orientation");
  var cZoom = cam.property("ADBE Camera Options Group").property("ADBE Camera Zoom");
  cPos.setValuesAtTimes(DATA.cam.times, DATA.cam.pos);
  cOri.setValuesAtTimes(DATA.cam.times, DATA.cam.ori);
  cZoom.setValuesAtTimes(DATA.cam.times, DATA.cam.zoom);
  keysLinear(cPos); keysLinear(cOri); keysLinear(cZoom);
  say("카메라 키 " + DATA.cam.times.length + "개 주입");

  // ── 앵커 널과 3D 자막(카메라 시차를 그대로 따른다) ──
  var nulls = {};
  for (var a = 0; a < DATA.anchors.length; a++) {
    var an = DATA.anchors[a];
    var nl = inner.layers.addNull(C.duration);
    nl.name = "널_" + an.name;
    nl.threeDLayer = true;
    nl.enabled = false;
    if (an.keys) { tr(nl, "ADBE Position").setValuesAtTimes(DATA.cam.times, an.keys); keysLinear(tr(nl, "ADBE Position")); }
    else { tr(nl, "ADBE Position").setValue(an.pos); }
    nulls[an.name] = nl;
  }
  for (var t = 0; t < DATA.texts.length; t++) {
    var T = DATA.texts[t];
    var tl = inner.layers.addText(T.text);
    tl.name = "자막_" + T.anchor + "_" + (t + 1);
    tl.threeDLayer = true;
    var docProp = tl.property("ADBE Text Properties").property("ADBE Text Document");
    var doc = docProp.value;
    doc.fontSize = T.fontSize;
    doc.fillColor = T.color;
    doc.applyFill = true;
    doc.applyStroke = false;
    doc.tracking = T.tracking;
    doc.justification = ParagraphJustification.CENTER_JUSTIFY;
    if (T.font) { try { doc.font = T.font; } catch (ef) { warn("글꼴 없음: " + T.font); } }
    docProp.setValue(doc);
    tr(tl, "ADBE Anchor Point").expression = "var r = sourceRectAtTime(time, false); [r.left + r.width / 2, r.top + r.height / 2, 0]";
    var parentNull = nulls[T.anchor];
    var base = tr(parentNull, "ADBE Anchor Point").value;
    tl.parent = parentNull;
    tr(tl, "ADBE Position").setValue([base[0] + T.offsetPx[0], base[1] + T.offsetPx[1], base[2] + T.offsetPx[2]]);
    if (T.billboard) { tl.autoOrient = AutoOrientType.CAMERA_OR_POINT_OF_INTEREST; }
    if (E.motionBlur) { tl.motionBlur = true; }
  }

  // ── 2.5D 패럴랙스: 투명 PNG를 3D 컴프 깊이(z)별로 놓아 카메라 시차를 받게 한다 ──
  // beauty는 2D 플레이트라 깊이 정렬에 끼지 않는다: 피사체 뒤(z > 0) 층은 beauty 아래, 앞(z <= 0) 층은 beauty 위에 둔다.
  for (var pi = 0; pi < DATA.parallax.length; pi++) {
    var PL = DATA.parallax[pi];
    var plItem = importFootage(PL.file, "parallax_" + (pi + 1), false, AlphaMode.STRAIGHT);
    plItem.parentFolder = folder;
    var plLayer = inner.layers.add(plItem, C.duration);
    plLayer.name = "PARALLAX_" + PL.name;
    plLayer.threeDLayer = true;
    if (PL.zOffsetPx > 0) { plLayer.moveAfter(beauty); }
    var pox = PL.offsetPx[0], poy = PL.offsetPx[1];
    if (PL.anchor && nulls[PL.anchor]) {
      var plParent = nulls[PL.anchor];
      var plBase = tr(plParent, "ADBE Anchor Point").value;
      plLayer.parent = plParent;
      tr(plLayer, "ADBE Position").setValue([plBase[0] + pox, plBase[1] + poy, plBase[2] + PL.zOffsetPx]);
    } else {
      tr(plLayer, "ADBE Position").setValue([C.width / 2 + pox, C.height / 2 + poy, PL.zOffsetPx]);
    }
    tr(plLayer, "ADBE Scale").setValue([PL.scalePct, PL.scalePct, PL.scalePct]);
    tr(plLayer, "ADBE Opacity").setValue(PL.opacity);
    if (PL.motionBlur) { plLayer.motionBlur = true; }
  }
  if (DATA.parallax.length) { say("패럴랙스 층 " + DATA.parallax.length + "개"); }
  if (E.motionBlur) {
    beauty.motionBlur = true;
    inner.motionBlur = true; main.motionBlur = true;
    inner.shutterAngle = E.motionBlur.shutterAngle; main.shutterAngle = E.motionBlur.shutterAngle;
    inner.shutterPhase = E.motionBlur.shutterPhase; main.shutterPhase = E.motionBlur.shutterPhase;
  }

  // ── 최종 컴프: 배경 → 3D 컴프(속도 램프) → 비네팅 ──
  if (DATA.paths.background) {
    var bgItem = importFootage(DATA.paths.background, "background", false, null);
    bgItem.parentFolder = folder;
    var bg = main.layers.add(bgItem);
    bg.name = "BACKGROUND";
    var sc = Math.max(C.width / bgItem.width, C.height / bgItem.height) * 100;
    tr(bg, "ADBE Scale").setValue([sc, sc]);
    if (!DATA.background.isImage && DATA.background.loop && bgItem.duration < C.duration) {
      bg.timeRemapEnabled = true;
      bg.property("ADBE Time Remapping").expression = "loopOut('cycle')";
      bg.outPoint = C.duration;
    }
  }
  var innerLayer = main.layers.add(inner);
  innerLayer.name = "VFX_3D";
  if (E.motionBlur) { innerLayer.motionBlur = true; }
  if (E.speedRamp) {
    innerLayer.timeRemapEnabled = true;
    var rmp = innerLayer.property("ADBE Time Remapping");
    var ks = E.speedRamp.keys, at = [], src = [];
    for (var s = 0; s < ks.length; s++) { at.push(ks[s].atSec); src.push(ks[s].sourceSec); }
    rmp.setValuesAtTimes(at, src);
    for (var kk = rmp.numKeys; kk >= 1; kk--) {
      var keep = false, kt = rmp.keyTime(kk);
      for (var s2 = 0; s2 < at.length; s2++) { if (Math.abs(at[s2] - kt) < 0.0005) { keep = true; } }
      if (!keep) { rmp.removeKey(kk); }
    }
    for (var k3 = 1; k3 <= rmp.numKeys; k3++) {
      try { rmp.setInterpolationTypeAtKey(k3, KeyframeInterpolationType.BEZIER); rmp.setTemporalAutoBezierAtKey(k3, true); } catch (er) {}
    }
    innerLayer.outPoint = C.duration;
    say("속도 램프 키 " + rmp.numKeys + "개");
  }
  if (E.vignette) {
    var vg = main.layers.addSolid([0, 0, 0], "비네팅", C.width, C.height, 1.0, C.duration);
    var m = vg.property("ADBE Mask Parade").addProperty("ADBE Mask Atom");
    m.property("ADBE Mask Shape").setValue(ellipseShape(C.width, C.height, -E.vignette.featherPx * 0.15));
    m.property("ADBE Mask Feather").setValue([E.vignette.featherPx, E.vignette.featherPx]);
    m.maskMode = MaskMode.SUBTRACT;
    tr(vg, "ADBE Opacity").setValue(Math.round(E.vignette.amount * 100));
  }

${JSX_ENDCARD}`;

const JSX_FOOTER = `  // ── 저장과 렌더 대기열 ──
  var rq = proj.renderQueue.items.add(main);
  var rsUsed = resolveTemplate(rq, DATA.output.renderSettingsTemplate, DATA.templateAliases.renderSettings);
  var om = rq.outputModule(1);
  var omUsed = resolveTemplate(om, DATA.output.outputModuleTemplate, DATA.templateAliases.outputModule);
  om.file = new File(DATA.paths.output);
  var outPath = DATA.paths.output;
  try { if (om.file) { outPath = om.file.fsName; } } catch (ef) {}
  queuedInfo = { outputPath: outPath, rsTemplate: rsUsed, omTemplate: omUsed };
  say("렌더 대기열: " + outPath + " (렌더 설정 " + rsUsed + ", 출력 모듈 " + omUsed + ")");
  proj.save(new File(DATA.paths.aep));
  say("저장: " + DATA.paths.aep);
  ok = true;
`;

// AI 영상 직결: 컷 영상(.mp4 · .mov · …)을 편집 컴프에 이어 붙이고, 최종 컴프에서 룩 · 할레이션 · 그레인 · 엔드카드를 얹는다.
// 최종 오디오는 AE에서 섞지 않는다(컷 오디오 끔, 참고 오디오는 가이드 레이어 · 음소거). 합본은 마감레일.mjs의 FFmpeg가 한다.
// Optical Flow(PIXEL_MOTION)는 컷마다 opticalFlow: true일 때만 켠다.
const JSX_AI_BODY = `  var C = DATA.comp, E = DATA.effects, L = DATA.look || {};
  say("SYNK AI 직결 조립 시작: " + DATA.title + " / " + C.width + "x" + C.height + " " + C.fps + "fps " + C.duration + "초 · 컷 " + DATA.clips.length + "개");
  var proj = null, main = null, inner = null, nulls = {};
  if (DATA.paths.templateAep) {
    var tplFile = new File(DATA.paths.templateAep);
    if (!tplFile.exists) { throw new Error("템플릿 .aep 없음: " + DATA.paths.templateAep); }
    app.open(tplFile);
    proj = app.project;
    for (var ti = 1; ti <= proj.numItems; ti++) {
      var tItem = proj.item(ti);
      if ((tItem instanceof CompItem) && tItem.name === C.name) { main = tItem; break; }
    }
    say("템플릿 열기: " + tplFile.name + (main ? " (컴프 " + C.name + " 재사용)" : " (같은 이름 컴프 없음 - 새로 만든다)"));
  } else {
    app.newProject();
    proj = app.project;
  }
  try { proj.bitsPerChannel = C.bitsPerChannel; } catch (eb) { warn("색 깊이 설정 실패"); }
${JSX_COLOR}
  var folder = proj.items.addFolder("SYNK_AI소재");
  if (main) {
    try { main.width = C.width; main.height = C.height; main.frameRate = C.fps; main.duration = C.duration; } catch (eTc) { warn("템플릿 컴프 크기 · 길이 맞추기 실패: " + eTc.toString()); }
  } else {
    main = proj.items.addComp(C.name, C.width, C.height, 1.0, C.duration, C.fps);
  }
  main.bgColor = C.bgColor;
  var edit = proj.items.addComp(C.name + "_편집", C.width, C.height, 1.0, C.duration, C.fps);
  edit.bgColor = C.bgColor;
  edit.parentFolder = folder;

  // ── 컷 이어 붙이기(DATA.clips): 화면을 꽉 채우고, 컷 오디오는 끈다 ──
  for (var ci = 0; ci < DATA.clips.length; ci++) {
    var CL = DATA.clips[ci];
    var clItem = importFootage(CL.file, "cut_" + CL.id, false, null);
    clItem.parentFolder = folder;
    var cl = CL.isImage ? edit.layers.add(clItem, CL.lenSec) : edit.layers.add(clItem);
    cl.name = "CUT_" + CL.id;
    var csc = Math.max(C.width / clItem.width, C.height / clItem.height) * 100;
    tr(cl, "ADBE Scale").setValue([csc, csc]);
    if (CL.isImage || CL.speedRamp) { cl.startTime = CL.startSec; } else { cl.startTime = CL.startSec - CL.inSec; }
    if (CL.speedRamp) {
      cl.timeRemapEnabled = true;
      var crm = cl.property("ADBE Time Remapping");
      var cat = [], csrc = [];
      for (var ck = 0; ck < CL.speedRamp.keys.length; ck++) { cat.push(CL.startSec + CL.speedRamp.keys[ck].atSec); csrc.push(CL.speedRamp.keys[ck].sourceSec); }
      crm.setValuesAtTimes(cat, csrc);
      for (var ckk = crm.numKeys; ckk >= 1; ckk--) {
        var ckeep = false, ckt = crm.keyTime(ckk);
        for (var cs2 = 0; cs2 < cat.length; cs2++) { if (Math.abs(cat[cs2] - ckt) < 0.0005) { ckeep = true; } }
        if (!ckeep) { crm.removeKey(ckk); }
      }
      say("컷 " + CL.id + " 속도 램프 키 " + crm.numKeys + "개");
    }
    cl.inPoint = CL.startSec;
    cl.outPoint = CL.startSec + CL.lenSec;
    try { if (cl.hasAudio) { cl.audioEnabled = false; } } catch (eAu) {}
    if (CL.opticalFlow) {
      cl.frameBlendingType = FrameBlendingType.PIXEL_MOTION;
      edit.frameBlending = true;
      main.frameBlending = true;
      warn("opticalFlow 활성 컷(" + CL.id + "): AI 경계 왜곡 여부를 반드시 육안 확인하세요");
    }
  }
  say("컷 " + DATA.clips.length + "개 배치(오디오 끔 - 최종 오디오는 FFmpeg 합본)");

  // ── 최종 컴프: 편집 컴프(속도 램프 · 글로우) → 패럴랙스 → 룩 → 할레이션 → 비네팅 → 엔드카드 → 그레인(맨 위) ──
  // 템플릿 .aep의 재생 헤드가 어디에 있든 모든 레이어를 0초부터 놓는다(layers.add는 현재 시간에 놓을 수 있다)
  var editLayer = main.layers.add(edit);
  editLayer.startTime = 0;
  editLayer.name = "AI_편집";
  if (E.speedRamp) {
    editLayer.timeRemapEnabled = true;
    var rmp = editLayer.property("ADBE Time Remapping");
    var ks = E.speedRamp.keys, at = [], src = [];
    for (var s = 0; s < ks.length; s++) { at.push(ks[s].atSec); src.push(ks[s].sourceSec); }
    rmp.setValuesAtTimes(at, src);
    for (var kk = rmp.numKeys; kk >= 1; kk--) {
      var keep = false, kt = rmp.keyTime(kk);
      for (var s2 = 0; s2 < at.length; s2++) { if (Math.abs(at[s2] - kt) < 0.0005) { keep = true; } }
      if (!keep) { rmp.removeKey(kk); }
    }
    for (var k3 = 1; k3 <= rmp.numKeys; k3++) {
      try { rmp.setInterpolationTypeAtKey(k3, KeyframeInterpolationType.BEZIER); rmp.setTemporalAutoBezierAtKey(k3, true); } catch (er) {}
    }
    editLayer.outPoint = C.duration;
    say("속도 램프 키 " + rmp.numKeys + "개");
  }
  if (E.glow) {
    var glow = addEffect(editLayer, ["ADBE Glo2"]);
    if (glow) {
      setParam(glow, ["ADBE Glo2-0002", "Glow Threshold", "광선 임계값"], E.glow.threshold, "Glow Threshold");
      setParam(glow, ["ADBE Glo2-0003", "Glow Radius", "광선 반경"], E.glow.radius, "Glow Radius");
      setParam(glow, ["ADBE Glo2-0004", "Glow Intensity", "광선 강도"], E.glow.intensity, "Glow Intensity");
    }
  }
  for (var pi = 0; pi < DATA.parallax.length; pi++) {
    var PL = DATA.parallax[pi];
    var plItem = importFootage(PL.file, "parallax_" + (pi + 1), false, AlphaMode.STRAIGHT);
    plItem.parentFolder = folder;
    var plLayer = main.layers.add(plItem, C.duration);
    plLayer.startTime = 0;
    plLayer.name = "PARALLAX_" + PL.name;
    plLayer.threeDLayer = true;
    tr(plLayer, "ADBE Position").setValue([C.width / 2 + PL.offsetPx[0], C.height / 2 + PL.offsetPx[1], PL.zOffsetPx]);
    tr(plLayer, "ADBE Scale").setValue([PL.scalePct, PL.scalePct, PL.scalePct]);
    tr(plLayer, "ADBE Opacity").setValue(PL.opacity);
    if (PL.motionBlur) { plLayer.motionBlur = true; }
  }
  if (E.motionBlur) {
    main.motionBlur = true; edit.motionBlur = true;
    main.shutterAngle = E.motionBlur.shutterAngle; edit.shutterAngle = E.motionBlur.shutterAngle;
    main.shutterPhase = E.motionBlur.shutterPhase; edit.shutterPhase = E.motionBlur.shutterPhase;
  }
  // 룩: 마스터 어저스트먼트 레이어. .ffx 프리셋은 applyPreset으로 넣어 한국어 UI의 LUT 경로 꼬임을 피한다.
  if (L.exposure || DATA.paths.lookPresetFfx) {
    var look = main.layers.addSolid([1, 1, 1], "LOOK_마스터", C.width, C.height, 1.0, C.duration);
    look.startTime = 0;
    look.adjustmentLayer = true;
    if (L.exposure) {
      var expo = addEffect(look, ["ADBE Exposure2"]);
      if (expo) { setParam(expo, ["ADBE Exposure2-0003", "Exposure", "노출"], L.exposure.stops, "Exposure"); }
    }
    if (DATA.paths.lookPresetFfx) {
      var ffx = new File(DATA.paths.lookPresetFfx);
      if (!ffx.exists) { throw new Error("룩 프리셋(.ffx) 없음: " + DATA.paths.lookPresetFfx); }
      look.applyPreset(ffx);
      say("룩 프리셋 적용: " + ffx.name);
    }
  }
  // 할레이션: 32bpc 선형에서 하이라이트만 붉게 번지는 2단 글로우(좁고 진한 단 + 넓고 옅은 단).
  if (L.halation) {
    var hal = main.layers.addSolid([1, 1, 1], "LOOK_할레이션", C.width, C.height, 1.0, C.duration);
    hal.startTime = 0;
    hal.adjustmentLayer = true;
    var halStages = [[L.halation.radius, L.halation.intensity], [L.halation.radius * 3, L.halation.intensity * 0.5]];
    for (var hs = 0; hs < halStages.length; hs++) {
      var hg = addEffect(hal, ["ADBE Glo2"]);
      if (!hg) { continue; }
      setParam(hg, ["ADBE Glo2-0002", "Glow Threshold", "광선 임계값"], L.halation.threshold, "Glow Threshold");
      setParam(hg, ["ADBE Glo2-0003", "Glow Radius", "광선 반경"], halStages[hs][0], "Glow Radius");
      setParam(hg, ["ADBE Glo2-0004", "Glow Intensity", "광선 강도"], halStages[hs][1], "Glow Intensity");
      setParam(hg, ["ADBE Glo2-0007", "Glow Colors", "광선 색상"], 2, "Glow Colors(A & B)");
      setParam(hg, ["ADBE Glo2-0012", "Color A", "색상 A"], [1, 0.22, 0.08, 1], "Color A");
      setParam(hg, ["ADBE Glo2-0013", "Color B", "색상 B"], [1, 0.5, 0.3, 1], "Color B");
    }
    say("할레이션 2단 글로우");
  }
  if (E.vignette) {
    var vg = main.layers.addSolid([0, 0, 0], "비네팅", C.width, C.height, 1.0, C.duration);
    vg.startTime = 0;
    var m = vg.property("ADBE Mask Parade").addProperty("ADBE Mask Atom");
    m.property("ADBE Mask Shape").setValue(ellipseShape(C.width, C.height, -E.vignette.featherPx * 0.15));
    m.property("ADBE Mask Feather").setValue([E.vignette.featherPx, E.vignette.featherPx]);
    m.maskMode = MaskMode.SUBTRACT;
    tr(vg, "ADBE Opacity").setValue(Math.round(E.vignette.amount * 100));
  }

  // 그레인: 룩 · 비네팅 위에 까는 조정 레이어(선택적으로 실제 필름 그레인 영상을 OVERLAY로 얹는다).
  // 기본은 엔드카드보다 먼저 추가해 레이어 스택상 아래에 두어 ENDCARD_로고 · ENDCARD_부제가 깨끗하게 얹힌다.
  // look.grain.overEndcard가 true일 때만 엔드카드 뒤에 추가해 컴프 최상단(엔드카드 위)까지 덮는다.
  var addGrainLook = function () {
    var gr = main.layers.addSolid([0.5, 0.5, 0.5], "LOOK_그레인", C.width, C.height, 1.0, C.duration);
    gr.startTime = 0;
    gr.adjustmentLayer = true;
    // ADBE Add Grain은 16bpc 효과라 32bpc 컴프에서 하이라이트(1.0 초과)를 잘라 버린다 -> 32bpc면 32bpc 안전한 ADBE Noise2(단색)를 먼저 쓴다
    var grainOrder = C.bitsPerChannel === 32 ? ["ADBE Noise2", "ADBE Add Grain"] : ["ADBE Add Grain", "ADBE Noise2"];
    var gfx = addEffect(gr, grainOrder);
    if (gfx) {
      if (gfx.matchName === "ADBE Add Grain") {
        // 기본 보기 모드(1)는 가운데 사각형 프리뷰만 그레인을 그린다 -> 최종 출력(2)으로 전체 화면에 적용
        setParam(gfx, ["ADBE Add Grain-0001", "Viewing Mode", "보기 모드"], 2, "Viewing Mode(Final Output)");
        setParam(gfx, ["Intensity", "강도"], L.grain.intensity, "Intensity");
        setParam(gfx, ["Size", "크기"], L.grain.size, "Size");
      } else {
        // ADBE Noise2(32bpc 기본 · 8/16bpc 폴백): 32bpc 선형에서는 양을 낮게 잡고, 기본 컬러 노이즈(1)를 단색(0)으로 바꿔 RGB 무지개 노이즈를 막는다
        setParam(gfx, ["ADBE Noise2-0001", "Amount of Noise", "노이즈 양"], Math.min(25, L.grain.intensity * 3), "Amount of Noise");
        setParam(gfx, ["ADBE Noise2-0002", "Use Color Noise", "노이즈 유형"], 0, "Use Color Noise(Mono)");
      }
    }
    if (DATA.paths.grainOverlay) {
      var goItem = importFootage(DATA.paths.grainOverlay, "grain_overlay", false, null);
      goItem.parentFolder = folder;
      var go = main.layers.add(goItem, C.duration);
      go.startTime = 0;
      go.name = "LOOK_그레인_오버레이";
      go.blendingMode = BlendingMode.OVERLAY;
      var gsc = Math.max(C.width / goItem.width, C.height / goItem.height) * 100;
      tr(go, "ADBE Scale").setValue([gsc, gsc]);
      tr(go, "ADBE Opacity").setValue(L.grain.overlayOpacity);
      try { if (go.hasAudio) { go.audioEnabled = false; } } catch (eGa) {}
      if (goItem.duration > 0 && goItem.duration < C.duration && !goItem.mainSource.isStill) {
        // 시간 재배치를 켜면 AE가 끝 키를 goItem.duration(마지막 프레임 다음, 빈 프레임)에 찍는다.
        // 마지막 프레임 시각에 키를 새로 찍고 그 뒤 키를 지워야 loopOut 순환 이음매에서 빈 프레임이 깜빡이지 않는다.
        go.timeRemapEnabled = true;
        var goRm = go.property("ADBE Time Remapping");
        var goFd = (goItem.frameDuration > 0) ? goItem.frameDuration : (1 / C.fps);
        var goLast = Math.max(0, goItem.duration - goFd);
        goRm.setValueAtTime(goLast, goLast);
        for (var gk = goRm.numKeys; gk >= 1; gk--) { if (goRm.keyTime(gk) > goLast + 0.0005) { goRm.removeKey(gk); } }
        goRm.expression = "loopOut('cycle')";
        go.outPoint = C.duration;
      }
    }
  };
  if (L.grain && L.grain.overEndcard !== true) { addGrainLook(); }
${JSX_ENDCARD}
  if (L.grain && L.grain.overEndcard === true) { addGrainLook(); say("그레인을 엔드카드 위로(overEndcard)"); }
  // 참고 오디오: 박자 맞춤용 가이드만. 가이드 레이어 · 음소거라 렌더 결과 오디오를 오염시키지 않는다.
  if (DATA.paths.referenceAudio) {
    var raItem = importFootage(DATA.paths.referenceAudio, "reference_audio", false, null);
    raItem.parentFolder = folder;
    var ra = main.layers.add(raItem);
    ra.startTime = 0;
    ra.name = "GUIDE_박자참고";
    ra.guideLayer = true;
    ra.audioEnabled = false;
    say("참고 오디오: 가이드 레이어 · 음소거(최종 오디오는 FFmpeg 합본)");
  }
`;

/** 조립.jsx 전체를 만든다. ExtendScript는 ES3라 let · const · 화살표 · 템플릿 문자열 · 정규식 리터럴을 쓰지 않는다. */
export function buildJsx(ctx) {
  const data = buildJsxData(ctx);
  return `\uFEFF// SYNK VFX 조립 — tools/vfx/에펙_조립.mjs가 만든 파일입니다. 손으로 고치지 말고 vfx_계획.json을 고쳐 다시 만드세요.
// 실행: AfterFX.exe -noui -r 조립.jsx  (대화상자를 막고, 끝나면 프로젝트를 저장 없이 닫고 AE를 끝낸다)
(function () {
/*DATA*/var DATA = ${jsLiteral(data)};/*END DATA*/
var warnings = [];
var queuedInfo = null;
var logFile = new File(DATA.paths.log);
logFile.encoding = "UTF-8";
logFile.open("w");
function say(m) { try { logFile.writeln(String(m)); } catch (e) {} }
function warn(m) { warnings.push(String(m)); say("경고: " + m); }
function rep(s, a, b) { return String(s).split(a).join(b); }
function q(s) { return '"' + rep(rep(rep(rep(s, "\\\\", "\\\\\\\\"), '"', '\\\\"'), "\\n", "\\\\n"), "\\r", "\\\\r") + '"'; }
function writeResult(ok, err) {
  var f = new File(DATA.paths.result);
  f.encoding = "UTF-8";
  f.open("w");
  var w = [];
  for (var i = 0; i < warnings.length; i++) { w.push(q(warnings[i])); }
  var extra = "";
  if (queuedInfo) { extra = ',"queued":true,"outputPath":' + q(queuedInfo.outputPath) + ',"rsTemplate":' + (queuedInfo.rsTemplate ? q(queuedInfo.rsTemplate) : "null") + ',"omTemplate":' + (queuedInfo.omTemplate ? q(queuedInfo.omTemplate) : "null"); }
  f.write('{"ok":' + (ok ? "true" : "false") + ',"aep":' + q(DATA.paths.aep) + ',"comp":' + q(DATA.comp.name) + ',"error":' + (err ? q(err) : "null") + extra + ',"warnings":[' + w.join(",") + "]}");
  f.close();
}
// 렌더 설정 · 출력 모듈 템플릿을 정확한 이름, 현지화 별칭 순으로 찾아 적용하고 실제로 적용한 이름을 돌려준다.
function resolveTemplate(target, wanted, aliasTable) {
  if (!wanted) { return null; }
  var list = null, visible = [], i, j;
  try { list = target.templates; } catch (e) { list = null; }
  if (!list || !list.length) {
    try { target.applyTemplate(wanted); return wanted; } catch (e0) { warn("템플릿 없음: " + wanted); return null; }
  }
  for (i = 0; i < list.length; i++) { if (String(list[i]).indexOf("_HIDDEN") !== 0) { visible.push(String(list[i])); } }
  var cands = [wanted];
  var aliases = aliasTable && aliasTable.hasOwnProperty(wanted) ? aliasTable[wanted] : null;
  if (aliases) { for (j = 0; j < aliases.length; j++) { cands.push(aliases[j]); } }
  for (j = 0; j < cands.length; j++) {
    for (i = 0; i < visible.length; i++) {
      if (visible[i] === cands[j]) {
        try { target.applyTemplate(visible[i]); if (j > 0) { say("템플릿 별칭 적용: " + wanted + " -> " + visible[i]); } return visible[i]; }
        catch (e1) { warn("템플릿 적용 실패: " + visible[i] + " - " + e1.toString()); return null; }
      }
    }
  }
  warn("템플릿 없음: " + wanted);
  say("쓸 수 있는 템플릿: " + visible.join(" | "));
  return null;
}
// 효과 칸을 matchName · 영어 이름 · 한국어 이름 순으로 찾는다(하위 묶음까지). 숫자 열쇠는 순번.
function findProp(group, keys) {
  for (var k = 0; k < keys.length; k++) {
    var key = keys[k];
    if (typeof key === "number") { try { if (key <= group.numProperties) { return group.property(key); } } catch (e) {} continue; }
    var hit = findIn(group, key, 0);
    if (hit) { return hit; }
  }
  return null;
}
function findIn(group, key, depth) {
  if (depth > 3) { return null; }
  for (var i = 1; i <= group.numProperties; i++) {
    var p = group.property(i);
    if (p.matchName === key || p.name === key) { return p; }
    if (p.propertyType === PropertyType.INDEXED_GROUP || p.propertyType === PropertyType.NAMED_GROUP) {
      var sub = findIn(p, key, depth + 1);
      if (sub) { return sub; }
    }
  }
  return null;
}
function setParam(fx, keys, value, label) {
  var p = findProp(fx, keys);
  if (!p) { warn(fx.name + ": '" + label + "' 칸을 찾지 못함"); return false; }
  try { p.setValue(value); return true; } catch (e) { warn(fx.name + ": '" + label + "' 값 넣기 실패 - " + e.toString()); return false; }
}
function dumpEffect(fx) {
  var a = [];
  for (var i = 1; i <= fx.numProperties; i++) { var p = fx.property(i); a.push(i + ":" + p.matchName + "=" + p.name); }
  say("효과 칸 " + fx.matchName + " -> " + a.join(" | "));
}
function addEffect(layer, names) {
  var parade = layer.property("ADBE Effect Parade");
  for (var i = 0; i < names.length; i++) {
    if (parade.canAddProperty(names[i])) { var fx = parade.addProperty(names[i]); dumpEffect(fx); return fx; }
  }
  warn("효과를 쓸 수 없음: " + names.join(" / "));
  return null;
}
function importFootage(p, label, seq, alphaMode) {
  var f = new File(p);
  if (!f.exists) { throw new Error("파일 없음: " + p); }
  var io = new ImportOptions(f);
  if (seq) { io.sequence = true; io.forceAlphabetical = true; }
  var item = app.project.importFile(io);
  item.name = label;
  if (seq) { item.mainSource.conformFrameRate = DATA.comp.fps; }
  if (alphaMode) { try { item.mainSource.alphaMode = alphaMode; } catch (e) { warn("알파 해석 실패: " + label); } }
  return item;
}
function keysLinear(prop) {
  for (var k = 1; k <= prop.numKeys; k++) { try { prop.setInterpolationTypeAtKey(k, KeyframeInterpolationType.LINEAR); } catch (e) {} }
}
function tr(layer, name) { return layer.property("ADBE Transform Group").property(name); }
function ellipseShape(w, h, inset) {
  var cx = w / 2, cy = h / 2, rx = w / 2 - inset, ry = h / 2 - inset, k = 0.5523;
  var s = new Shape();
  s.vertices = [[cx, cy - ry], [cx + rx, cy], [cx, cy + ry], [cx - rx, cy]];
  s.inTangents = [[-rx * k, 0], [0, -ry * k], [rx * k, 0], [0, ry * k]];
  s.outTangents = [[rx * k, 0], [0, ry * k], [-rx * k, 0], [0, -ry * k]];
  s.closed = true;
  return s;
}

app.beginSuppressDialogs();
var ok = false, errText = null;
try {
${data.mode === 'ai-direct' ? JSX_AI_BODY : JSX_BLENDER_BODY}${JSX_FOOTER}} catch (e) {
  errText = e.toString() + (e.line ? " (줄 " + e.line + ")" : "");
  say("오류: " + errText);
}
try { writeResult(ok, errText); } catch (ew) {}
try { logFile.close(); } catch (ec) {}
try { if (app.project) { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } } catch (ex) {}
app.endSuppressDialogs(false);
if (DATA.quitWhenDone) { try { app.quit(); } catch (eq) {} }
})();
`;
}

/** 주석 · 문자열을 지운 코드만 남긴다(정적 검사용). */
function stripStringsAndComments(src) {
  let out = '', i = 0;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; out += ' '; continue; }
    if (c === '"' || c === "'") {
      i++;
      while (i < src.length && src[i] !== c) { if (src[i] === '\\') i++; i++; }
      i++; out += '""'; continue;
    }
    out += c; i++;
  }
  return out;
}

/** 주석(// · /* *\/)만 지우고 문자열은 그대로 둔 코드(필수 단계 검사용). 주석 속에 적어 둔 단계 이름으로 검사를 통과하지 못하게 한다. */
export function stripComments(src) {
  let out = '', i = 0;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; out += ' '; continue; }
    if (c === '"' || c === "'") {
      const s0 = i;
      i++;
      while (i < src.length && src[i] !== c && src[i] !== '\n') { if (src[i] === '\\') i++; i++; }
      i++; out += src.slice(s0, i); continue;
    }
    out += c; i++;
  }
  return out;
}

/** 두 모드 공통 필수 단계. */
export const REQUIRED_JSX_COMMON = [
  ['app.beginSuppressDialogs()', '대화상자 막기'],
  ['app.endSuppressDialogs(false)', '대화상자 막기 풀기'],
  ['CloseOptions.DO_NOT_SAVE_CHANGES', '저장 없이 닫기'],
  ['proj.items.addComp(', '컴포지션 생성'],
  ['proj.renderQueue.items.add(', '렌더 대기열'],
  ['proj.save(', '.aep 저장'],
];
/** 블렌더 패스 모드 필수 단계(시퀀스 · 카메라 키). */
export const REQUIRED_JSX_BLENDER = [
  ['io.sequence = true', '시퀀스 임포트'],
  ['addCamera(', '3D 카메라'],
  ['cPos.setValuesAtTimes(', '카메라 위치 키'],
  ['cOri.setValuesAtTimes(', '카메라 방향 키'],
  ['cZoom.setValuesAtTimes(', '카메라 줌 키'],
];
/** AI 직결 모드 필수 단계(32bpc 선형 · 컷 배치 · 오디오 차단 · 명시형 Optical Flow · 룩 프리셋 · 가이드 오디오). */
export const REQUIRED_JSX_AI_DIRECT = [
  ['proj.bitsPerChannel = C.bitsPerChannel', '색 깊이(32bpc)'],
  ['proj.workingSpace = C.workingSpace', '작업 색공간'],
  ['proj.linearizeWorkingSpace = !!C.linearizeWorkingSpace', '선형 작업공간'],
  ['DATA.clips', '컷 배치'],
  ['cl.audioEnabled = false', '컷 오디오 끔(최종 오디오는 FFmpeg)'],
  ['if (CL.opticalFlow) {', 'Optical Flow는 컷별 명시일 때만'],
  ['FrameBlendingType.PIXEL_MOTION', '픽셀 모션 프레임 혼합'],
  ['.applyPreset(', '룩 프리셋(.ffx)'],
  ['ra.guideLayer = true', '참고 오디오 가이드 레이어'],
  ['ra.audioEnabled = false', '참고 오디오 음소거'],
  ['"ADBE Exposure2"', '노출(matchName)'],
  ['"ADBE Add Grain"', '그레인(matchName)'],
];
/** 블렌더 모드 필수 단계 전체(예전 이름 · 순서 그대로). */
export const REQUIRED_JSX = [...REQUIRED_JSX_COMMON.slice(0, 4), ...REQUIRED_JSX_BLENDER, ...REQUIRED_JSX_COMMON.slice(4)];

/** 생성된 JSX의 구문 · ES3 제약 · 필수 단계 · 데이터 리터럴을 정적으로 검사한다(실행하지 않는다). mode를 주지 않으면 블렌더 모드다. */
export function validateJsx(src, { mode } = {}) {
  const aiDirect = normalizeMode(mode) === 'ai-direct';
  const required = aiDirect ? [...REQUIRED_JSX_COMMON, ...REQUIRED_JSX_AI_DIRECT] : REQUIRED_JSX;
  const errors = [], checks = [];
  const body = src.replace(/^\uFEFF/, '');
  try { new vm.Script(body, { filename: '조립.jsx' }); checks.push('구문 해석'); }
  catch (e) { errors.push(`구문 오류: ${e.message}`); }
  const code = stripStringsAndComments(body);
  for (const [re, label] of [[/\blet\s/, 'let'], [/\bconst\s/, 'const'], [/=>/, '화살표 함수'], [/`/, '템플릿 문자열'], [/\bclass\s/, 'class'], [/\.\.\.[A-Za-z_]/, '펼침 연산자']]) {
    if (re.test(code)) errors.push(`ExtendScript(ES3)에서 못 쓰는 문법: ${label}`);
  }
  checks.push('ES3 문법 제약');
  let depth = 0;
  for (const ch of code) { if ('({['.includes(ch)) depth++; else if (')}]'.includes(ch)) depth--; if (depth < 0) break; }
  if (depth !== 0) errors.push('괄호 짝이 맞지 않습니다.'); else checks.push('괄호 짝');
  // 필수 단계는 주석을 벗긴 코드 본문에서 찾는다(주석에만 적힌 단계는 실행되지 않는다, 12-07 GD5)
  const live = stripComments(body);
  for (const [needle, label] of required) { if (!live.includes(needle)) errors.push(`필수 단계 없음: ${label}(${needle})`); }
  if (aiDirect) {
    // PIXEL_MOTION은 실제 코드의 if (CL.opticalFlow) { ... } 가드 바로 안에서만 켠다
    const guarded = (live.match(/if \(CL\.opticalFlow\) \{\s*cl\.frameBlendingType = FrameBlendingType\.PIXEL_MOTION;/g) || []).length;
    const total = live.split('FrameBlendingType.PIXEL_MOTION').length - 1;
    if (!guarded || guarded !== total) errors.push('Optical Flow(PIXEL_MOTION)가 실제 코드의 if (CL.opticalFlow) 가드 안에만 있어야 합니다.');
  }
  checks.push('필수 단계');
  const m = /\/\*DATA\*\/var DATA = ([\s\S]*?);\/\*END DATA\*\//.exec(body);
  let data = null;
  if (!m) errors.push('DATA 블록을 찾지 못했습니다.');
  else {
    // 다른 영역(vm)에서 만든 객체를 이 영역의 평범한 객체로 옮긴다
    try { data = JSON.parse(JSON.stringify(vm.runInNewContext(`(${m[1]})`, Object.create(null), { timeout: 1000 }))); checks.push('DATA 리터럴'); }
    catch (e) { errors.push(`DATA 리터럴 해석 실패: ${e.message}`); }
    if (/[^\x00-\x7e]/.test(m[1])) errors.push('DATA 리터럴에 ASCII 밖 문자가 그대로 있습니다.');
  }
  if (data && aiDirect) {
    if (data.mode !== 'ai-direct') errors.push('DATA.mode가 ai-direct가 아닙니다.');
    const clips = Array.isArray(data.clips) ? data.clips : [];
    if (!clips.length) errors.push('DATA.clips가 비어 있습니다.');
    for (let i = 0; i < clips.length; i++) {
      const c = clips[i];
      if (typeof c.opticalFlow !== 'boolean') { errors.push(`컷 ${c.id}: opticalFlow가 true/false가 아닙니다.`); break; }
      if (i && !(c.startSec >= clips[i - 1].startSec + clips[i - 1].lenSec - 1e-6)) { errors.push(`컷 ${c.id}: 앞 컷과 겹칩니다.`); break; }
      if (!(c.lenSec > 0)) { errors.push(`컷 ${c.id}: 길이가 0입니다.`); break; }
    }
    const flowIds = clips.filter((c) => c.opticalFlow === true).map((c) => c.id);
    if (JSON.stringify(flowIds) !== JSON.stringify(data.opticalFlowCuts || [])) errors.push('opticalFlowCuts가 컷별 opticalFlow 표시와 다릅니다.');
    if (![8, 16, 32].includes(data.comp && data.comp.bitsPerChannel)) errors.push('comp.bitsPerChannel이 8 · 16 · 32가 아닙니다.');
    checks.push('AI 직결 DATA');
  } else if (data && !data.cam) {
    errors.push('DATA.cam(카메라 키)이 없습니다. AI 직결 JSX면 validateJsx(src, { mode: "ai-direct" })로 검사하세요.');
  } else if (data) {
    const n = data.cam.times.length;
    if (data.cam.pos.length !== n || data.cam.ori.length !== n || data.cam.zoom.length !== n) errors.push('카메라 키 배열 길이가 서로 다릅니다.');
    for (let i = 1; i < n; i++) if (!(data.cam.times[i] > data.cam.times[i - 1])) { errors.push('카메라 키 시간이 늘어나지 않습니다.'); break; }
  }
  return { ok: errors.length === 0, errors, checks, data };
}

// ─────────────────────────────── 설치 점검 ───────────────────────────────
function versionKey(name) {
  const m = /(\d{4})(?:\.(\d+))?/.exec(name) || /(\d+)(?:\.(\d+))?/.exec(name);
  const beta = /beta/i.test(name) ? 0 : 1;
  return m ? Number(m[1]) * 1000 + Number(m[2] || 0) + beta * 0.5 : -1;
}

/** AE 설치를 찾는다. 테스트와 다른 PC를 위해 roots · platform · env를 바꿀 수 있다. */
export function detectAfterEffects({ platform = process.platform, env = process.env, roots } = {}) {
  const found = [];
  const pushWin = (dir, label) => {
    const afterfx = path.join(dir, 'AfterFX.exe'), aerender = path.join(dir, 'aerender.exe');
    if (fs.existsSync(afterfx) || fs.existsSync(aerender)) found.push({ name: label, dir, afterfx: fs.existsSync(afterfx) ? afterfx : null, aerender: fs.existsSync(aerender) ? aerender : null, runMode: 'afterfx-r' });
  };
  if (env.SYNK_AE_DIR) {
    if (platform === 'win32') pushWin(env.SYNK_AE_DIR, path.basename(path.dirname(env.SYNK_AE_DIR)) || 'SYNK_AE_DIR');
    else {
      const aer = path.join(env.SYNK_AE_DIR, 'aerender');
      if (fs.existsSync(aer)) found.push({ name: path.basename(env.SYNK_AE_DIR), dir: env.SYNK_AE_DIR, afterfx: null, aerender: aer, runMode: 'osascript' });
    }
  }
  const scanRoots = roots || (env.SYNK_AE_ROOT ? [env.SYNK_AE_ROOT] : platform === 'win32' ? ['C:/Program Files/Adobe'] : platform === 'darwin' ? ['/Applications'] : []);
  for (const root of scanRoots) {
    let names = [];
    try { names = fs.readdirSync(root); } catch { continue; }
    for (const nm of names.filter((n) => /^Adobe After Effects/i.test(n))) {
      const dir = path.join(root, nm);
      if (platform === 'win32') pushWin(path.join(dir, 'Support Files'), nm);
      else {
        const aer = path.join(dir, 'aerender');
        let app = null;
        try { app = fs.readdirSync(dir).find((n) => /^Adobe After Effects.*\.app$/i.test(n)); } catch {}
        if (fs.existsSync(aer) || app) found.push({ name: nm, dir, afterfx: app ? path.join(dir, app) : null, aerender: fs.existsSync(aer) ? aer : null, runMode: 'osascript' });
      }
    }
  }
  found.sort((a, b) => versionKey(b.name) - versionKey(a.name));
  const best = found[0] || null;
  const version = best ? (/After Effects\s*(.*)$/i.exec(best.name)?.[1] || '').trim() || null : null;
  return {
    installed: !!best,
    ready: !!(best && best.afterfx && best.aerender),
    version,
    afterfx: best?.afterfx || null,
    aerender: best?.aerender || null,
    runMode: best?.runMode || null,
    candidates: found.map((f) => ({ name: f.name, afterfx: f.afterfx, aerender: f.aerender })),
    searched: env.SYNK_AE_DIR ? [env.SYNK_AE_DIR, ...scanRoots] : scanRoots,
    platform,
  };
}

export function findFfmpeg(env = process.env) {
  const cand = env.SYNK_FFMPEG_EXE || 'ffmpeg';
  const r = spawnSync(cand, ['-hide_banner', '-version'], { encoding: 'utf8', windowsHide: true });
  if (r.status === 0) return { path: cand, version: (/ffmpeg version (\S+)/.exec(r.stdout) || [])[1] || '?' };
  return null;
}

function probeAerender(aerender) {
  const r = spawnSync(aerender, ['-version'], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  const text = `${r.stdout || ''}${r.stderr || ''}`;
  return { ok: !r.error && (r.status === 0 || /aerender version/i.test(text)), text: (/aerender version\s*([^\r\n]+)/i.exec(text) || [])[1] || text.trim().split(/\r?\n/)[0] || String(r.error || '') };
}

export function checkInstall({ env = process.env, probe = false } = {}) {
  const ae = detectAfterEffects({ env });
  const ff = findFfmpeg(env);
  const blender = [env.SYNK_BLENDER_EXE, 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe'].find((p) => p && fs.existsSync(p)) || null;
  const report = { afterEffects: ae, ffmpeg: ff, blender, probe: null };
  if (probe && ae.aerender) report.probe = probeAerender(ae.aerender);
  report.summary = ae.ready
    ? `After Effects ${ae.version || ''} 준비됨: 백그라운드 조립과 aerender 렌더를 쓸 수 있습니다.`
    : ae.installed
      ? 'After Effects 폴더는 있지만 AfterFX.exe와 aerender.exe 중 하나가 없습니다. 설치를 다시 확인해 주세요.'
      : 'After Effects가 설치되어 있지 않습니다. --드라이런으로 JSX 생성 · 검증과 ffmpeg 프리뷰까지는 쓸 수 있습니다.';
  return report;
}

function printCheck(rep) {
  const ae = rep.afterEffects;
  const rows = [
    ['After Effects', ae.installed ? `있음 (${ae.version || '버전 모름'})` : '없음'],
    ['AfterFX.exe', ae.afterfx || '없음'],
    ['aerender', ae.aerender || '없음'],
    ['백그라운드 실행', ae.ready ? '가능' : '불가'],
    ['ffmpeg(대체 프리뷰)', rep.ffmpeg ? `${rep.ffmpeg.version}` : '없음'],
    ['Blender', rep.blender || '없음'],
  ];
  if (rep.probe) rows.push(['aerender -version', rep.probe.ok ? rep.probe.text : `실패: ${rep.probe.text}`]);
  // 한글은 터미널에서 두 칸을 차지하니 표시 폭으로 맞춘다
  const cols = (s) => [...s].reduce((n, c) => n + (/[ᄀ-ᇿ㄰-㆏가-힣]/.test(c) ? 2 : 1), 0);
  const w = Math.max(...rows.map((r) => cols(r[0])));
  console.log('VFX 파이프라인 점검');
  for (const [k, v] of rows) console.log(`  ${k}${' '.repeat(w - cols(k))}  ${v}`);
  console.log(`  찾아본 곳: ${ae.searched.join(', ') || '없음'}`);
  console.log(`\n${rep.summary}`);
}

// ─────────────────────────────── ffmpeg 대체 프리뷰 ───────────────────────────────
const FONT_CANDIDATES = [
  path.join(REPO, 'docs', '브랜드_폰트', 'SUIT', 'SUIT-Heavy.otf'),
  'C:/Windows/Fonts/malgunbd.ttf',
  '/System/Library/Fonts/AppleSDGothicNeo.ttc',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
];

/** 자막 앵커를 AE 카메라로 프레임마다 투영해, 몇 구간으로 나눈 선형 보간 식(x, y)과 평균 글자 크기를 낸다. */
export function anchorTrack(ctx, anchorName, fontSize) {
  const { camera, comp } = ctx;
  const anchor = camera.anchors.find((a) => a.name === anchorName);
  const pts = camera.frames.map((f) => {
    const pos = (f.anchorsAePos && f.anchorsAePos[anchorName]) || anchor.aePos;
    return projectAe(f, pos, comp.width, comp.height);
  });
  const n = pts.length;
  const seg = Math.max(1, Math.min(12, n - 1));
  const idx = [...new Set(Array.from({ length: seg + 1 }, (_, i) => Math.round((i * (n - 1)) / seg)))];
  const val = (i, k) => (pts[i] ? pts[i][k] : -10000);
  const expr = (k) => {
    if (n === 1) return val(0, k).toFixed(2);
    let e = val(idx[idx.length - 1], k).toFixed(2);
    for (let s = idx.length - 2; s >= 0; s--) {
      const a = idx[s], b = idx[s + 1], va = val(a, k), vb = val(b, k);
      e = `if(lt(n,${b}),${va.toFixed(2)}+(${(vb - va).toFixed(4)})*(n-${a})/${b - a},${e})`;
    }
    return e;
  };
  // 3D 자막은 카메라와 멀어질수록 작아진다: 화면 크기 = 글자 크기 × Zoom ÷ 카메라 깊이. 프리뷰는 그 평균을 쓴다.
  const visible = pts.map((p, i) => (p ? (fontSize * camera.frames[i].aeZoomPx) / p.depthPx : null)).filter((x) => x !== null);
  const size = visible.length ? visible.reduce((s, x) => s + x, 0) / visible.length : fontSize;
  return { x: expr('x'), y: expr('y'), size: Math.max(8, Math.min(600, Math.round(size))), points: pts };
}

export function buildPreviewArgs(ctx, { fontFile, workDir }) {
  const { comp, effects, passFiles, manifest } = ctx;
  const W = comp.width, H = comp.height, fps = comp.fps, N = comp.frameCount, dur = comp.duration;
  const args = ['-hide_banner', '-y', '-nostdin', '-loglevel', 'error'];
  if (ctx.background) {
    if (ctx.background.isImage) args.push('-loop', '1', '-framerate', String(fps), '-t', String(dur), '-i', ctx.background.file);
    else args.push('-stream_loop', '-1', '-t', String(dur), '-i', ctx.background.file);
  } else {
    const [r, g, b] = comp.bgColor.map((c) => Math.round(c * 255));
    const hex = (x) => x.toString(16).padStart(2, '0');
    const c0 = `0x${hex(Math.min(255, r + 26))}${hex(Math.min(255, g + 22))}${hex(Math.min(255, b + 46))}`;
    const gx = Math.max(0, Math.min(W - 1, Math.floor(W / 2)));
    const gy0 = Math.max(0, Math.min(Math.max(0, H - 2), Math.round(H * 0.35)));
    const gy1 = Math.max(0, H - 1);
    args.push('-f', 'lavfi', '-i', `gradients=s=${W}x${H}:r=${fps}:d=${dur}:c0=${c0}:c1=0x${hex(r)}${hex(g)}${hex(b)}:x0=${gx}:y0=${gy0}:x1=${gx}:y1=${gy1}:speed=0.00001`);
  }
  args.push('-framerate', String(fps), '-start_number', String(manifest.frameStart), '-i', passFiles.beauty.pattern);
  const useDepth = !!(effects.depthBlur && passFiles.depth);
  if (useDepth) args.push('-framerate', String(fps), '-start_number', String(manifest.frameStart), '-i', passFiles.depth.pattern);

  const f = [];
  f.push(`[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=${fps},format=gbrap[bg]`);
  // OpenEXR beauty는 선형 값이라 프리뷰에서만 감마 1/2.2로 펴서 본다(AE 본 렌더는 32bpc 선형 작업공간이 처리한다).
  // 8비트로 먼저 줄인 뒤 감마를 먹이면 어두운 계조가 뭉개지므로 16비트(gbrap16le)에서 LUT를 먹이고 합성 때 8비트로 내린다(12-07 GD6).
  const lin2disp = "'65535*pow(val/65535,0.4545)'";
  f.push(passFiles.beauty.ext === 'exr' ? `[1:v]format=gbrap16le,lutrgb=r=${lin2disp}:g=${lin2disp}:b=${lin2disp}[fg]` : `[1:v]format=gbrap[fg]`);
  f.push(`[bg][fg]overlay=format=gbrp:shortest=1,format=gbrp[c0]`);
  let cur = 'c0';
  if (useDepth) {
    const focal = Math.round(effects.depthBlur.focalDistance * 255);
    const k = (255 / 64).toFixed(3);
    f.push(`[2:v]scale=${W}:${H},format=gray,lut=y='clip(abs(val-${focal})*${k},0,255)',format=gbrp[dm]`);
    f.push(`[${cur}]split[db0][db1]`);
    f.push(`[db1]gblur=sigma=${Math.max(0.5, effects.depthBlur.radius / 2)}[dbb]`);
    f.push(`[db0][dbb][dm]maskedmerge[c1]`);
    cur = 'c1';
  }
  if (effects.glow) {
    const lo = Math.max(0, Math.min(0.95, effects.glow.threshold / 100)).toFixed(3);
    const op = Math.max(0, Math.min(1, effects.glow.intensity * 0.6)).toFixed(3);
    f.push(`[${cur}]split[g0][g1]`);
    f.push(`[g1]colorlevels=rimin=${lo}:gimin=${lo}:bimin=${lo},gblur=sigma=${Math.max(1, effects.glow.radius / 2)}[gb]`);
    f.push(`[g0][gb]blend=all_mode=screen:all_opacity=${op}[c2]`);
    cur = 'c2';
  }
  if (effects.chromaticAberration) {
    const a = Math.max(1, Math.round(effects.chromaticAberration.amountPx));
    f.push(`[${cur}]rgbashift=rh=${a}:bh=-${a}:edge=smear[c3]`);
    cur = 'c3';
  }
  if (effects.vignette) {
    const ang = (0.25 + effects.vignette.amount * 0.6).toFixed(3);
    f.push(`[${cur}]vignette=angle=${ang}[c4]`);
    cur = 'c4';
  }
  const textFiles = [];
  ctx.texts.forEach((t, i) => {
    const tf = path.join(workDir, `text_${i}.txt`);
    textFiles.push({ file: tf, text: t.text });
    const tr = anchorTrack(ctx, t.anchor, t.fontSize);
    const col = t.color.map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('');
    const ox = t.offsetPx[0], oy = t.offsetPx[1];
    f.push(`[${cur}]drawtext=fontfile=font${path.extname(fontFile)}:textfile=text_${i}.txt:fontsize=${tr.size}:fontcolor=0x${col}:shadowcolor=0x000000@0.55:shadowx=0:shadowy=${Math.max(2, Math.round(tr.size / 18))}:x='(${tr.x})+${ox}-text_w/2':y='(${tr.y})+${oy}-text_h/2'[t${i}]`);
    cur = `t${i}`;
  });
  f.push(`[${cur}]format=yuv420p[out]`);
  args.push('-filter_complex', f.join(';'), '-map', '[out]', '-frames:v', String(N), '-r', String(fps), '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-movflags', '+faststart');
  return { args, textFiles };
}

/** AI 직결 대체 프리뷰: 컷을 잘라 화면에 꽉 채워 이어 붙이고(오디오 없음) 비네팅만 근사한다. */
export function buildAiPreviewArgs(ctx) {
  const { comp, clips, effects } = ctx;
  const W = comp.width, H = comp.height, fps = comp.fps;
  const args = ['-hide_banner', '-y', '-nostdin', '-loglevel', 'error'];
  for (const c of clips) {
    if (c.isImage) args.push('-loop', '1', '-framerate', String(fps), '-t', String(c.lenSec), '-i', c.file);
    else args.push('-ss', String(c.inSec), '-t', String(c.lenSec), '-i', c.file);
  }
  const f = clips.map((c, i) => `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=${fps},trim=duration=${c.lenSec},setpts=PTS-STARTPTS,format=yuv420p[v${i}]`);
  f.push(`${clips.map((_, i) => `[v${i}]`).join('')}concat=n=${clips.length}:v=1:a=0[c0]`);
  let cur = 'c0';
  if (effects.vignette) { f.push(`[${cur}]vignette=angle=${(0.25 + effects.vignette.amount * 0.6).toFixed(3)}[c1]`); cur = 'c1'; }
  f.push(`[${cur}]format=yuv420p[out]`);
  args.push('-filter_complex', f.join(';'), '-map', '[out]', '-an', '-r', String(fps), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-movflags', '+faststart');
  return { args, textFiles: [] };
}

export async function renderPreview(ctx, { ffmpeg = 'ffmpeg', outFile } = {}) {
  if (ctx.mode === 'ai-direct') {
    const target = outFile || path.join(ctx.outDir, 'preview_fallback.mp4');
    const t0 = Date.now();
    await runProc(ffmpeg, [...buildAiPreviewArgs(ctx).args, target], { quiet: true });
    return { file: target, seconds: Math.round((Date.now() - t0) / 100) / 10 };
  }
  const fontFile = FONT_CANDIDATES.find((p) => fs.existsSync(p));
  if (ctx.texts.length && !fontFile) throw new VfxError('프리뷰 자막용 글꼴을 찾지 못했습니다.', 1);
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-vfx-preview-'));
  try {
    const { args, textFiles } = buildPreviewArgs(ctx, { fontFile: fontFile || 'x.ttf', workDir });
    for (const t of textFiles) fs.writeFileSync(t.file, t.text, 'utf8');
    if (fontFile) fs.copyFileSync(fontFile, path.join(workDir, `font${path.extname(fontFile)}`));
    const target = outFile || path.join(ctx.outDir, 'preview_fallback.mp4');
    const t0 = Date.now();
    await runProc(ffmpeg, [...args, target], { cwd: workDir, quiet: true });
    return { file: target, seconds: Math.round((Date.now() - t0) / 100) / 10 };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

// ─────────────────────────────── AE 실행 ───────────────────────────────
function runProc(cmd, args, { cwd, quiet = false, timeoutSec = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; if (!quiet) process.stdout.write(d); });
    child.stderr.on('data', (d) => { err += d; if (!quiet) process.stderr.write(d); });
    let timer = null;
    if (timeoutSec > 0) timer = setTimeout(() => { child.kill(); reject(new VfxError(`${path.basename(cmd)}이 ${timeoutSec}초 안에 끝나지 않아 멈췄습니다.`, 1)); }, timeoutSec * 1000);
    child.on('error', (e) => { clearTimeout(timer); reject(new VfxError(`${cmd} 실행 실패: ${e.message}`, 1)); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ out, err });
      else reject(new VfxError(`${path.basename(cmd)} 종료 코드 ${code}\n${(err || out).trim().split(/\r?\n/).slice(-8).join('\n')}`, 1));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** aerender 인자. useQueued면 조립.jsx가 .aep 렌더 대기열에 적용한 템플릿과 출력 경로를 그대로 렌더한다(한국어 템플릿 이름을 CLI로 넘기지 않는다). */
// opts.mfrPercent(1~100)를 숫자로 줄 때만 -mfr ON <퍼센트>를 붙인다(노트북 발열 때문에 기본은 AE 설정 그대로).
export function aerenderArgs(data, opts) {
  const mfr = opts && isNum(opts.mfrPercent) && opts.mfrPercent >= 1 && opts.mfrPercent <= 100 ? ['-mfr', 'ON', String(opts.mfrPercent)] : [];
  if (opts && opts.useQueued) return ['-project', data.paths.aep, ...mfr];
  const a = ['-project', data.paths.aep, '-comp', data.comp.name, '-output', data.paths.output];
  if (data.output.renderSettingsTemplate) a.push('-RStemplate', data.output.renderSettingsTemplate);
  if (data.output.outputModuleTemplate) a.push('-OMtemplate', data.output.outputModuleTemplate);
  a.push(...mfr);
  return a;
}

/** --mfr 값 검사: 1~100 정수. 없으면 null(기본 동작 유지). */
export function parseMfrPercent(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 100) throw new VfxError(`--mfr은 1~100 정수여야 합니다: ${v}`);
  return n;
}

async function runAfterEffects(ae, jsxPath, data, timeoutSec, quiet, { useQueued = true } = {}) {
  const mfrPercent = isNum(data.mfrPercent) ? data.mfrPercent : null;
  const resultPath = data.paths.result;
  fs.rmSync(resultPath, { force: true });
  const t0 = Date.now();
  if (ae.runMode === 'osascript') {
    await runProc('osascript', ['-e', `tell application "${ae.afterfx}" to DoScriptFile "${jsxPath}"`], { quiet, timeoutSec });
  } else {
    await runProc(ae.afterfx, ['-noui', '-r', jsxPath], { quiet, timeoutSec }).catch((e) => { if (!fs.existsSync(resultPath)) throw e; });
  }
  // AfterFX가 먼저 돌아오고 스크립트가 뒤에 끝나는 경우가 있어 결과 파일을 기다린다
  const until = Date.now() + Math.max(30, timeoutSec) * 1000;
  while (!fs.existsSync(resultPath) && Date.now() < until) await sleep(1000);
  if (!fs.existsSync(resultPath)) throw new VfxError(`AE 조립 결과 파일이 생기지 않았습니다: ${resultPath}\n로그: ${data.paths.log}`, 1);
  const res = JSON.parse(fs.readFileSync(resultPath, 'utf8').replace(/^\uFEFF/, ''));
  if (!res.ok) throw new VfxError(`AE 조립 실패: ${res.error}\n로그: ${data.paths.log}`, 1);
  const buildSec = Math.round((Date.now() - t0) / 100) / 10;
  const t1 = Date.now();
  await runProc(ae.aerender, aerenderArgs(data, { useQueued: useQueued !== false && !!res.queued, ...(mfrPercent ? { mfrPercent } : {}) }), { quiet, timeoutSec });
  const output = [data.paths.output, res.outputPath].find((p) => p && fs.existsSync(p));
  if (!output) throw new VfxError(`aerender가 끝났지만 출력 파일이 없습니다: ${[data.paths.output, res.outputPath].filter(Boolean).join(' 또는 ')}`, 1);
  return { aep: data.paths.aep, output, rsTemplate: res.rsTemplate || null, omTemplate: res.omTemplate || null, warnings: res.warnings || [], buildSec, renderSec: Math.round((Date.now() - t1) / 100) / 10 };
}

// ─────────────────────────────── CLI ───────────────────────────────
export function parseArgs(argv) {
  const flags = new Set(['--점검', '--json', '--드라이런', '--프리뷰', '--프리뷰없음', '--덮어쓰기', '--실행확인', '--도움말', '-h', '--help']);
  const valued = new Set(['--계획', '--패스', '--밖', '--샘플계획', '--제한', '--모드', '--mfr']);
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (flags.has(a)) o[a] = true;
    else if (valued.has(a)) {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new VfxError(`${a} 뒤에 값이 필요합니다.`);
      o[a] = argv[++i];
    } else if (a.startsWith('--')) throw new VfxError(`모르는 옵션: ${a}`);
    else o._.push(a);
  }
  if (o['--모드'] !== undefined) normalizeMode(o['--모드']);
  if (o['--mfr'] !== undefined) parseMfrPercent(o['--mfr']);
  return o;
}

const HELP = `에펙 조립 — 블렌더 패스를 After Effects로 자동 조립합니다.
  --점검 [--json] [--실행확인]          AE · ffmpeg · Blender 설치 상태
  --샘플계획 <파일> [--덮어쓰기] [--모드 ai직결]   표준 vfx_계획.json 템플릿 만들기(AI 직결 샘플 포함)
  --계획 <계획> --패스 <폴더> --밖 <폴더> [--드라이런] [--프리뷰] [--프리뷰없음] [--제한 초] [--mfr 1~100] [--json]
  --계획 <AI직결계획> --밖 <폴더> [--모드 ai직결] [--드라이런] [--mfr 1~100] [--json]   AI 영상 컷 직결 마감(패스 불필요)`;

/** 마감 레일처럼 객체({ planPath, passDir, outDir, run, aeBin, ... })로 부를 때 CLI 옵션 꼴로 바꾼다. */
export function normalizeAssembleOpts(opts, env, log) {
  if (!opts || typeof opts !== 'object' || !('planPath' in opts)) return { opts, env, log };
  const o = { '--계획': opts.planPath, '--패스': opts.passDir, '--밖': opts.outDir, '--json': true };
  if (opts.run === false || opts.render === false) o['--드라이런'] = true;
  if (opts.preview === true) o['--프리뷰'] = true; else o['--프리뷰없음'] = true;
  if (isNum(opts.timeoutSec) && opts.timeoutSec > 0) o['--제한'] = String(opts.timeoutSec);
  if (typeof opts.useQueued === 'boolean') o.useQueued = opts.useQueued;
  if (opts.mode) o['--모드'] = opts.mode;
  if (opts.mfrPercent !== undefined && opts.mfrPercent !== null) o['--mfr'] = String(opts.mfrPercent);
  return { opts: o, env: opts.aeBin ? { ...env, SYNK_AE_DIR: opts.aeBin } : env, log: typeof opts.log === 'function' ? opts.log : () => {} };
}

export async function assemble(rawOpts, { env: rawEnv = process.env, log: rawLog = console.log } = {}) {
  const { opts, env, log } = normalizeAssembleOpts(rawOpts, rawEnv, rawLog);
  const mfrPercent = parseMfrPercent(opts['--mfr']);
  const ctx = loadContext({ planPath: opts['--계획'], passDir: opts['--패스'], outDir: opts['--밖'], mode: opts['--모드'] });
  fs.mkdirSync(ctx.outDir, { recursive: true });
  const jsx = buildJsx(ctx);
  const check = validateJsx(jsx, { mode: ctx.mode });
  const jsxPath = path.join(ctx.outDir, '조립.jsx');
  fs.writeFileSync(jsxPath, jsx, 'utf8');
  if (!check.ok) throw new VfxError(['생성한 조립.jsx가 정적 검사를 통과하지 못했습니다.', ...check.errors], 3);
  log(`조립.jsx 생성 · 정적 검사 통과(${check.checks.join(', ')}): ${jsxPath}`);
  for (const w of ctx.warnings) log(`  참고: ${w}`);

  const ae = detectAfterEffects({ env });
  const report = {
    ok: true, mode: ctx.mode, jsx: jsxPath, comp: ctx.comp, opticalFlowCuts: [...(ctx.opticalFlowCuts || [])], aeInstalled: ae.installed, aeReady: ae.ready, dryRun: !!opts['--드라이런'],
    ae: null, preview: null, warnings: [...ctx.warnings], notes: [],
  };
  const timeoutSec = Number(opts['--제한'] || 900);
  if (!opts['--드라이런'] && ae.ready) {
    log(`After Effects ${ae.version || ''}로 백그라운드 조립과 렌더를 시작합니다.`);
    // --mfr은 렌더 인자에만 쓴다(조립.jsx DATA에는 싣지 않는다)
    if (mfrPercent) check.data.mfrPercent = mfrPercent;
    report.ae = await runAfterEffects(ae, jsxPath, check.data, timeoutSec, !!opts['--json'], { useQueued: opts.useQueued !== false });
    log(`AE 렌더 완료: ${report.ae.output} (조립 ${report.ae.buildSec}초 · 렌더 ${report.ae.renderSec}초)`);
    for (const w of report.ae.warnings) log(`  AE 경고: ${w}`);
  } else if (opts['--드라이런']) {
    report.notes.push('드라이런이라 AE를 실행하지 않았습니다.');
  }
  const wantPreview = !opts['--프리뷰없음'] && (opts['--프리뷰'] || !ae.ready);
  if (wantPreview) {
    const ff = findFfmpeg(env);
    if (!ff) report.notes.push('ffmpeg를 찾지 못해 대체 프리뷰를 건너뛰었습니다(SYNK_FFMPEG_EXE로 지정 가능).');
    else {
      report.preview = await renderPreview(ctx, { ffmpeg: ff.path });
      log(`대체 프리뷰: ${report.preview.file} (${report.preview.seconds}초)`);
      report.notes.push('프리뷰는 ffmpeg 근사판입니다. 속도 램프와 AE 효과의 정확한 모습은 aerender 결과로 확인합니다.');
    }
  }
  if (!ae.ready) report.notes.unshift(report.preview ? 'AE 미설치로 JSX 생성 · 검증 및 ffmpeg 프리뷰까지 완료했습니다.' : 'AE 미설치로 JSX 생성 · 검증까지 완료했습니다.');
  fs.writeFileSync(path.join(ctx.outDir, '조립_보고.json'), JSON.stringify(report, null, 1), 'utf8');
  for (const n of report.notes) log(n);
  return report;
}

export async function main(argv = process.argv.slice(2), { env = process.env } = {}) {
  let opts;
  try { opts = parseArgs(argv); } catch (e) { console.error(e.message); return 2; }
  const json = !!opts['--json'];
  try {
    if (opts['--도움말'] || opts['-h'] || opts['--help'] || argv.length === 0) { console.log(HELP); return 0; }
    if (opts['--점검']) {
      const rep = checkInstall({ env, probe: !!opts['--실행확인'] });
      if (json) console.log(JSON.stringify(rep, null, 1)); else printCheck(rep);
      return 0;
    }
    if (opts['--샘플계획']) {
      const target = path.resolve(opts['--샘플계획']);
      if (fs.existsSync(target) && !opts['--덮어쓰기']) throw new VfxError(`이미 있는 파일은 --덮어쓰기 없이 덮지 않습니다: ${target}`);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, JSON.stringify(normalizeMode(opts['--모드']) === 'ai-direct' ? sampleAiDirectPlan() : samplePlan(), null, 2) + '\n', 'utf8');
      if (json) console.log(JSON.stringify({ ok: true, file: target })); else console.log(`샘플 계획을 만들었습니다: ${target}`);
      return 0;
    }
    if (opts['--계획'] || opts['--패스'] || opts['--밖']) {
      const rep = await assemble(opts, { env, log: json ? () => {} : console.log });
      if (json) console.log(JSON.stringify(rep, null, 1));
      return 0;
    }
    console.error(HELP);
    return 2;
  } catch (e) {
    if (e instanceof VfxError) {
      if (json) console.log(JSON.stringify({ ok: false, exitCode: e.exitCode, problems: e.problems }, null, 1));
      else { console.error('멈췄습니다:'); for (const p of e.problems) console.error(`  - ${p}`); }
      return e.exitCode;
    }
    console.error(e && e.stack ? e.stack : String(e));
    return 1;
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().then((code) => { process.exitCode = code; });
}
